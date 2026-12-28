// Requirements are priorities (1 is most senior), not rank IDs or grades. Keep every incumbent in place and recalculate both hierarchies even for officers whose own rank hasn't changed.
import { captainRank, SERVING_COMMANDER } from './commanders'
import { ZERO, add, floor, fromDouble, multiply, toInteger } from './decimal'
import { navalAdminRequiredRanks } from './minerals'

// Ship post: [class component, steps junior to the unflagged class rank].
const SECONDARY = new Map([[8, [65736, 1]], [9, [65737, 2]], [10, [65739, 1]], [11, [65738, 2]], [15, [65740, 1]]])
const postKey = (person) => `${person.CommandType}:${person.CommandID}`
const unknown = (issue, exact = false) => ({ before: null, after: null, exact, fixed: false, issue })
const fixed = (priority, exact = false) => ({ before: priority, after: priority, exact, fixed: true, issue: null })
const dynamic = (before, after) => ({ before, after, exact: false, fixed: false, issue: before === null || after === null ? 'Unresolved subordinate rank' : null })
const priorityOf = (grade, count) => Number.isInteger(grade) && grade > 0 && grade <= count ? count + 1 - grade : null

// Only formations without a stored requirement need their actual elements. Sum first, then truncate; above grade three only the largest HQ sets the grade.
const formationGrade = ({ size, hq }) => {
  const mass = toInteger(floor(size))
  const both = Math.max(mass, hq)

  return both <= 5000 ? 1 : both <= 12500 ? 2 : both <= 25000 ? 3 : hq <= 125000 ? 4 : hq <= 500000 ? 5 : hq <= 2500000 ? 6 : 7
}

const groundData = async (rows, own) => {
  const formations = new Map()
  const totals = new Map()

  for (const row of await rows(`select FCT_GroundUnitFormation.FormationID, FCT_GroundUnitFormation.ParentFormationID, FCT_GroundUnitFormation.RequiredRank from FCT_GroundUnitFormation where ${own('FCT_GroundUnitFormation')}`)) {
    formations.set(row.FormationID, row)
    if (row.RequiredRank === 0) {
      totals.set(row.FormationID, { size: ZERO, hq: 0 })
    }
  }
  if (totals.size) {
    const elements = await rows(`select FCT_GroundUnitFormationElement.FormationID, FCT_GroundUnitFormationElement.Units, FCT_GroundUnitClass.Size, FCT_GroundUnitClass.HQCapacity from FCT_GroundUnitFormationElement inner join FCT_GroundUnitFormation on FCT_GroundUnitFormation.FormationID = FCT_GroundUnitFormationElement.FormationID and FCT_GroundUnitFormationElement.GameID = FCT_GroundUnitFormation.GameID left join FCT_GroundUnitClass on FCT_GroundUnitClass.GroundUnitClassID = FCT_GroundUnitFormationElement.ClassID and FCT_GroundUnitClass.GameID = FCT_GroundUnitFormation.GameID where ${own('FCT_GroundUnitFormation')} and FCT_GroundUnitFormation.RequiredRank = 0`)

    for (const { FormationID, Units, Size, HQCapacity } of elements) {
      const total = totals.get(FormationID)

      if (!Number.isInteger(Units) || Units < 0 || !Number.isFinite(Size) || Size < 0 || !Number.isInteger(HQCapacity) || HQCapacity < 0) {
        totals.delete(FormationID)
      } else if (total) {
        total.size = add(total.size, multiply(fromDouble(Size), fromDouble(Units)))
        total.hq = Math.max(total.hq, HQCapacity)
      }
    }
    totals.forEach((total, id) => { formations.get(id).grade = formationGrade(total) })
  }

  return { formations }
}

const navalData = async (rows, own) => {
  const [ships, commands, components, filters] = await Promise.all([
    rows(`select FCT_Ship.ShipID, FCT_Ship.ShipSeniorCO, FCT_Ship.ShippingLineID, FCT_Ship.ShipClassID, FCT_ShipClass.NoOfficers, FCT_ShipClass.RankRequired, FCT_Fleet.FleetID, FCT_Fleet.ParentCommandID from FCT_Ship left join FCT_ShipClass on FCT_ShipClass.ShipClassID = FCT_Ship.ShipClassID and ${own('FCT_ShipClass')} left join FCT_Fleet on FCT_Fleet.FleetID = FCT_Ship.FleetID and ${own('FCT_Fleet')} where ${own('FCT_Ship')}`),
    rows(`select FCT_NavalAdminCommand.NavalAdminCommandID, FCT_NavalAdminCommand.ParentAdminCommandID as ParentCommandID, FCT_NavalAdminCommand.MinimumRankPriority from FCT_NavalAdminCommand where ${own('FCT_NavalAdminCommand')}`),
    rows(`select FCT_ClassComponent.ClassID, FCT_ClassComponent.ComponentID from FCT_ClassComponent inner join FCT_ShipClass on FCT_ShipClass.ShipClassID = FCT_ClassComponent.ClassID and FCT_ClassComponent.GameID = FCT_ShipClass.GameID where ${own('FCT_ShipClass')} and FCT_ClassComponent.ComponentID in (65736,65737,65738,65739,65740)`),
    rows('select DIM_AssignmentTypeFilter.ShipCommandType, DIM_AssignmentTypeFilter.RankPriorityModifier from DIM_AssignmentTypeFilter where DIM_AssignmentTypeFilter.LeaderType = 0 and DIM_AssignmentTypeFilter.Ship = 1'),
  ])
  const offsets = new Map()

  for (const { ShipCommandType, RankPriorityModifier } of filters) {
    const conflict = offsets.has(ShipCommandType) && offsets.get(ShipCommandType) !== RankPriorityModifier

    offsets.set(ShipCommandType, conflict ? null : RankPriorityModifier)
  }

  return { ships: new Map(ships.map((ship) => [ship.ShipID, ship])), commands, components: new Set(components.map((row) => `${row.ClassID}:${row.ComponentID}`)), offsets }
}

export const loadRankPosts = async (database, { GameID, RaceID }, type) => {
  if (!Number.isInteger(GameID) || !Number.isInteger(RaceID) || (type !== 0 && type !== 1)) {
    throw new TypeError('Rank posts need a game, race and officer service')
  }
  const own = (table) => `${table}.GameID = ${GameID} and ${table}.RaceID = ${RaceID}`
  const rows = async (sql) => (await database.query(sql))[0]
  const [data, academies, shared] = await Promise.all([
    type === 0 ? navalData(rows, own) : groundData(rows, own),
    rows(`select FCT_Population.PopulationID, FCT_PopulationInstallations.Amount from FCT_Population inner join FCT_PopulationInstallations on FCT_PopulationInstallations.PopID = FCT_Population.PopulationID and FCT_PopulationInstallations.GameID = FCT_Population.GameID where ${own('FCT_Population')} and FCT_PopulationInstallations.PlanetaryInstallationID = 14`),
    rows(`select FCT_Commander.CommandType, FCT_Commander.CommandID from FCT_Commander where ${own('FCT_Commander')} and ${SERVING_COMMANDER} and FCT_Commander.CommandType <> 0 group by FCT_Commander.CommandType, FCT_Commander.CommandID having count(*) > 1`),
  ])
  const grades = new Map()

  for (const { PopulationID, Amount } of academies) {
    grades.set(PopulationID, grades.has(PopulationID) || !Number.isFinite(Amount) ? null : toInteger(floor(fromDouble(Amount))))
  }

  return { ...data, grades, shared: new Set(shared.map(postKey)) }
}

const shipPost = (data, person, count) => {
  const { CommandType, CommandID } = person
  const ship = data.ships.get(CommandID)
  const exact = CommandType !== 1

  if (!ship || ship.ShippingLineID !== 0 || ship.NoOfficers !== 0 || priorityOf(ship.RankRequired, count) === null) {
    return unknown('Ship or class rank unavailable', exact)
  }
  if (!exact) {
    if (ship.FleetID == null) return unknown('Fleet not found for this captain')
    const { level } = captainRank({ ...ship, NavalRanks: count })

    return level === null || ![0, 1].includes(ship.ShipSeniorCO) ? unknown('Senior CO rank unavailable') : fixed(priorityOf(level, count))
  }
  const [component, steps] = SECONDARY.get(CommandType)

  if (data.offsets.get(CommandType) !== steps || !data.components.has(`${ship.ShipClassID}:${component}`)) {
    return unknown('Ship assignment filter or command module unavailable', true)
  }
  const priority = priorityOf(ship.RankRequired - steps, count)

  return priority === null ? unknown('No matching ship officer rank', true) : fixed(priority, true)
}

// Only the actual ranks of direct child holders affect a calculated ground requirement, never the children's own requirements.
const above = (need, rank) => need === null || !rank ? null : Math.max(1, Math.min(need, rank.Priority - 1))

const groundPosts = ({ formations, shared }, ranks, assignments) => {
  const stored = new Map(ranks.map((rank) => [rank.RankID, rank.Priority]))
  const requirements = new Map()

  formations.forEach(({ RequiredRank, grade }, id) => {
    if (stored.has(RequiredRank)) {
      requirements.set(id, fixed(stored.get(RequiredRank)))
    } else if (grade) {
      const priority = Math.max(1, ranks.length + 1 - grade)

      requirements.set(id, dynamic(priority, priority))
    } else {
      requirements.set(id, unknown('Formation rank or elements unavailable'))
    }
  })
  for (const { person, current, target } of assignments) {
    if (person.CommandType !== 5) { continue }
    const parent = formations.get(person.CommandID)?.ParentFormationID
    const post = requirements.get(parent)

    if (!post || post.fixed || post.after === null) { continue }
    if (shared.has(postKey(person)) || parent === person.CommandID) {
      requirements.set(parent, unknown('Ambiguous subordinate formation'))
    } else {
      requirements.set(parent, dynamic(above(post.before, current), above(post.after, target)))
    }
  }

  return requirements
}

// Include vacant commands in the calculation. An unknown captain or child holder taints its command and ancestors, but not unrelated branches or the other snapshot.
const adminRanks = ({ ships, commands, shared }, ladder, assignments, field) => {
  const admins = Object.fromEntries(commands.map((row) => [row.NavalAdminCommandID, { ...row, RankPriority: null }]))
  const roots = commands.filter((row) => row.ParentCommandID === 0)
  const captains = {}
  const unresolved = new Set()
  const mark = (id) => {
    while (admins[id] && !unresolved.has(id)) {
      unresolved.add(id)
      id = admins[id].ParentCommandID
    }
  }

  for (const { NavalAdminCommandID, ParentCommandID, MinimumRankPriority } of commands) {
    if (!Number.isInteger(MinimumRankPriority) || (ParentCommandID !== 0 && !admins[ParentCommandID])) {
      mark(NavalAdminCommandID)
    }
  }
  for (const assignment of assignments) {
    const { person } = assignment
    const { CommandType, CommandID } = person

    if (CommandType !== 1 && CommandType !== 12) { continue }
    const priority = shared.has(postKey(person)) ? null : assignment[field]?.Priority

    if (CommandType === 12) {
      const admin = admins[CommandID]

      if (admin) {
        if (priority) {
          admin.RankPriority = priority
        } else {
          mark(admin.ParentCommandID)
        }
      }
    } else {
      const ship = ships.get(CommandID)

      // Only a resolved fleet can be unattached and count at the root.
      if (ship?.FleetID == null) { continue }
      let id = ship.ParentCommandID

      if (!admins[id]) {
        if (roots.length !== 1) {
          roots.forEach((root) => mark(root.NavalAdminCommandID))
          continue
        }
        id = roots[0].NavalAdminCommandID
      }
      if (!priority) {
        mark(id)
      } else if (!captains[id] || priority < captains[id]) {
        captains[id] = priority
      }
    }
  }
  const priorities = navalAdminRequiredRanks(admins, captains, ladder)

  unresolved.forEach((id) => { priorities[id] = null })

  return priorities
}

export const rankPosts = (data, type, ranks, assignments) => {
  const posts = new Map()
  const ground = type === 1 ? groundPosts(data, ranks, assignments) : null
  const ladder = type === 0 ? ranks.map((rank) => rank.Priority) : null
  const before = ladder && adminRanks(data, ladder, assignments, 'current')
  const after = ladder && adminRanks(data, ladder, assignments, 'target')

  for (const { person } of assignments) {
    const { CommanderID, CommandType, CommandID } = person

    if (CommandType === 0) { continue }
    let post

    if (data.shared.has(postKey(person))) {
      post = unknown('Several serving holders', SECONDARY.has(CommandType))
    } else if (CommandType === 17) {
      const priority = priorityOf(data.grades.get(CommandID), ranks.length)

      post = priority === null ? unknown('Academy count or matching grade unavailable') : fixed(priority)
    } else if (ground && CommandType === 5) {
      post = ground.get(CommandID) || unknown('Formation not found')
    } else if (ladder && CommandType === 12) {
      post = before[CommandID] === undefined ? unknown('Naval admin command not found') : dynamic(before[CommandID], after[CommandID])
    } else if (ladder && (CommandType === 1 || SECONDARY.has(CommandType))) {
      post = shipPost(data, person, ranks.length)
    } else {
      post = unknown('Unsupported post for this service')
    }
    posts.set(CommanderID, post)
  }

  return posts
}
