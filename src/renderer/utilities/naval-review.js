// The review of a race's naval administration by the game's rules: for every admin command, the rank its commander must hold and whether the holder meets it, the systems its headquarters reaches, and whether it has anything under it; for every fleet, how far up the chain of commands its bonuses reach and where the chain breaks; and the action in the game that fixes each finding. Read only: nothing is written to the save.
//
// The rules (docs/DATABASE.md § Commander bonus rules):
// - Required rank: `navalAdminRequiredRanks` of utilities/minerals.js, the one implementation, over the race's naval ladder.
// - A command passes its bonuses, and asks its parent for theirs, only when its range holds the system asked about, it has a commander, and the commander is not junior to the required rank (the game's strict preparation, the one its strategic update runs). Any of these failing gives a factor of 1 without asking the parent, so every command above is lost for the fleets below that link.
// - Range: a population headquarters reaches `int((1 + floor(log2(level))) × type radius)` jumps over the race's explored links, level being the whole naval headquarters capacity (0 reaches its own system); a flag bridge reaches only the system its ship is in, whatever the type's radius; a command with neither reaches nothing.
// - The parent is asked at the child's headquarters system, the population's first and the flag bridge's ship otherwise, never at the fleet's, so each link needs its own coverage. A command whose population and ship are both set reaches only its ship's system, and is asked about at its population's.
// - A fleet with no command answers to the race's root command (the first with no parent), as the game attaches it at the start of each increment.
// - Unknown stays unknown: a rank, system, headquarters level, bonus or share the save lacks makes that command or fleet not evaluated, listed apart with the missing input, never a finding and never a clean pass.

import { SERVING_COMMANDER } from './commanders'
import { csvCell } from './csv-cell'
import { fileSlug } from './file-slug'
import { markdownText } from './hierarchy-export'
import { loadJumpLinks } from './jump-graph'
import { navalAdminRadius, navalAdminRequiredRanks, systemsWithinJumps } from './minerals'
import { capacityTerms } from './mining-data'
import { headquartersLevel } from './naval-admins'

// The bonuses a chain passes down, each with the commander bonus row its value is read from and the command-type share that scales it.
export const REVIEW_BONUSES = Object.freeze([
  Object.freeze({ key: 'survey', label: 'Survey', bonusId: 2, share: 'Survey' }),
  Object.freeze({ key: 'logistics', label: 'Logistics', bonusId: 24, share: 'Logistics' }),
  Object.freeze({ key: 'mining', label: 'Mining', bonusId: 6, share: 'Industrial' }),
  Object.freeze({ key: 'crewTraining', label: 'Crew training', bonusId: 1, share: 'CrewTraining' }),
  Object.freeze({ key: 'fleetTraining', label: 'Fleet training', bonusId: 1, share: 'FleetTraining' }),
  Object.freeze({ key: 'reaction', label: 'Reaction', bonusId: 13, share: 'Reaction' }),
  Object.freeze({ key: 'engineering', label: 'Engineering', bonusId: 28, share: 'Engineering' }),
  Object.freeze({ key: 'tactical', label: 'Tactical', bonusId: 21, share: 'Tactical' }),
])

// The work of a fleet that a command type's share decides, from the classes of its ships: survey sensors, fuel, cargo, supplies or colonists carried, and harvesting, mining or terraforming modules. A fleet does a work when most of its ships do.
export const FLEET_WORK = Object.freeze([
  Object.freeze({ key: 'survey', label: 'survey', share: 'Survey' }),
  Object.freeze({ key: 'logistics', label: 'tankers and cargo', share: 'Logistics' }),
  Object.freeze({ key: 'industrial', label: 'mining and terraforming', share: 'Industrial' }),
])

// The findings, in the order the panel and the exports list them, with the label each row carries.
export const FINDING_KINDS = Object.freeze([
  Object.freeze({ kind: 'vacant', label: 'Vacant command' }),
  Object.freeze({ kind: 'junior', label: 'Holder junior to the required rank' }),
  Object.freeze({ kind: 'link-range', label: 'Command outside its parent\'s range' }),
  Object.freeze({ kind: 'fleet-range', label: 'Fleet outside its command\'s range' }),
  Object.freeze({ kind: 'no-location', label: 'Command with no headquarters' }),
  Object.freeze({ kind: 'loop', label: 'Commands in a loop of parents' }),
  Object.freeze({ kind: 'empty', label: 'Empty command' }),
  Object.freeze({ kind: 'type-fit', label: 'Command type passes nothing to the fleet\'s work' }),
])

const FINDING_LABELS = Object.fromEntries(FINDING_KINDS.map((item) => [item.kind, item.label]))
const FINDING_ORDER = Object.fromEntries(FINDING_KINDS.map((item, at) => [item.kind, at]))

// The most candidates a finding names; the rest are counted.
const CANDIDATES_NAMED = 5
// The most fleets a finding names; the rest are counted.
export const FLEETS_NAMED = 5

const requireIds = ({ GameID, RaceID }) => {
  if (!Number.isInteger(GameID) || !Number.isInteger(RaceID)) {
    throw new TypeError('The naval review is read for a game and a race given as whole numbers')
  }
}

// The statements the review reads, each a SELECT, by name.
export const navalReviewSql = ({ GameID, RaceID }) => {
  requireIds({ GameID, RaceID })

  const own = (table) => `${table}.GameID = ${GameID} and ${table}.RaceID = ${RaceID}`

  return {
    commands: `select FCT_NavalAdminCommand.NavalAdminCommandID as id, FCT_NavalAdminCommand.AdminCommandName as name, FCT_NavalAdminCommand.ParentAdminCommandID as parent, FCT_NavalAdminCommand.PopulationID, FCT_NavalAdminCommand.ShipID, FCT_NavalAdminCommand.AdminCommandTypeID as typeId, FCT_NavalAdminCommand.MinimumRankPriority, FCT_NavalAdminCommand.AutoAssign, FCT_Population.PopulationID is not null as PopulationFound, FCT_Population.PopName, FCT_Population.SystemID as PopulationSystemID, VIR_Headquarters.Terms as HeadquartersTerms, VIR_Flagship.ShipID is not null as ShipFound, VIR_Flagship.ShipName, VIR_Flagship.SystemID as ShipSystemID from FCT_NavalAdminCommand left join FCT_Population on FCT_Population.PopulationID = FCT_NavalAdminCommand.PopulationID and FCT_NavalAdminCommand.PopulationID > 0 left join (select FCT_PopulationInstallations.PopID, ${capacityTerms('DIM_PlanetaryInstallation.NavalHeadquartersValue')} as Terms from FCT_PopulationInstallations inner join DIM_PlanetaryInstallation on DIM_PlanetaryInstallation.PlanetaryInstallationID = FCT_PopulationInstallations.PlanetaryInstallationID where FCT_PopulationInstallations.GameID = ${GameID} and DIM_PlanetaryInstallation.NavalHeadquartersValue > 0 group by FCT_PopulationInstallations.PopID) as VIR_Headquarters on VIR_Headquarters.PopID = FCT_NavalAdminCommand.PopulationID left join (select FCT_Ship.ShipID, FCT_Ship.ShipName, FCT_Fleet.SystemID from FCT_Ship left join FCT_Fleet on FCT_Fleet.FleetID = FCT_Ship.FleetID where ${own('FCT_Ship')}) as VIR_Flagship on VIR_Flagship.ShipID = FCT_NavalAdminCommand.ShipID and FCT_NavalAdminCommand.ShipID > 0 where ${own('FCT_NavalAdminCommand')} order by FCT_NavalAdminCommand.NavalAdminCommandID`,
    types: 'select DIM_NavalAdminCommandType.CommandTypeID as id, DIM_NavalAdminCommandType.Description as name, DIM_NavalAdminCommandType.Radius, DIM_NavalAdminCommandType.Survey, DIM_NavalAdminCommandType.Logistics, DIM_NavalAdminCommandType.Industrial, DIM_NavalAdminCommandType.CrewTraining, DIM_NavalAdminCommandType.FleetTraining, DIM_NavalAdminCommandType.Engineering, DIM_NavalAdminCommandType.Tactical, DIM_NavalAdminCommandType.Reaction from DIM_NavalAdminCommandType order by DIM_NavalAdminCommandType.CommandTypeID',
    fleets: `select FCT_Fleet.FleetID as id, FCT_Fleet.FleetName as name, FCT_Fleet.ParentCommandID as parent, FCT_Fleet.SystemID, FCT_Fleet.ShippingLine from FCT_Fleet where ${own('FCT_Fleet')} order by FCT_Fleet.FleetID`,
    work: `select FCT_Ship.FleetID, count(*) as Ships, sum(FCT_ShipClass.GeoSurvey > 0 or FCT_ShipClass.GravSurvey > 0) as survey, sum(FCT_ShipClass.FuelTanker > 0 or FCT_ShipClass.CargoCapacity > 0 or FCT_ShipClass.Collier > 0 or FCT_ShipClass.SupplyShip > 0 or FCT_ShipClass.ColonistCapacity > 0) as logistics, sum(FCT_ShipClass.Harvesters > 0 or FCT_ShipClass.MiningModules > 0 or FCT_ShipClass.Terraformers > 0) as industrial from FCT_Ship left join FCT_ShipClass on FCT_ShipClass.ShipClassID = FCT_Ship.ShipClassID where ${own('FCT_Ship')} group by FCT_Ship.FleetID`,
    captains: `select FCT_Ship.FleetID, FCT_Commander.CommanderID as id, FCT_Commander.Name as name, FCT_Ranks.Priority from FCT_Ship inner join FCT_Commander on FCT_Commander.CommandID = FCT_Ship.ShipID and FCT_Commander.CommandType = 1 and FCT_Commander.RaceID = FCT_Ship.RaceID left join FCT_Ranks on FCT_Ranks.RankID = FCT_Commander.RankID where ${own('FCT_Ship')} order by FCT_Commander.CommanderID`,
    officers: `select FCT_Commander.CommanderID as id, FCT_Commander.Name as name, FCT_Commander.CommanderType, FCT_Commander.CommandType, FCT_Commander.CommandID, FCT_Ranks.Priority, ${SERVING_COMMANDER} as Serving from FCT_Commander left join FCT_Ranks on FCT_Ranks.RankID = FCT_Commander.RankID where ${own('FCT_Commander')} and (FCT_Commander.CommanderType = 0 or FCT_Commander.CommandType = 12) and (${SERVING_COMMANDER}) is not 0 order by FCT_Commander.CommanderID`,
    bonuses: `select FCT_CommanderBonuses.CommanderID, FCT_CommanderBonuses.BonusID, FCT_CommanderBonuses.BonusValue from FCT_CommanderBonuses inner join FCT_Commander on FCT_Commander.CommanderID = FCT_CommanderBonuses.CommanderID where ${own('FCT_Commander')} and FCT_Commander.CommandType = 12 and FCT_CommanderBonuses.BonusID in (${[...new Set(REVIEW_BONUSES.map((bonus) => bonus.bonusId))].join(', ')})`,
    ladder: `select FCT_Ranks.Priority, FCT_Ranks.RankName from FCT_Ranks where FCT_Ranks.RaceID = ${RaceID} and FCT_Ranks.RankType = 0 and FCT_Ranks.Priority is not null order by FCT_Ranks.Priority`,
    systems: `select FCT_RaceSysSurvey.SystemID, FCT_RaceSysSurvey.Name from FCT_RaceSysSurvey where ${own('FCT_RaceSysSurvey')}`,
  }
}

const isPositive = (value) => typeof value === 'number' && value > 0
const known = (value) => typeof value === 'number' && Number.isFinite(value)

// The jumps from `from` to `to` over a { SystemID: Set(neighbours) } graph, or null when no explored route joins them.
export const jumpDistance = (graph, from, to) => {
  if (from === to) {
    return 0
  }

  const seen = new Set([from])
  let frontier = [from]

  for (let step = 1; frontier.length; step++) {
    const next = []

    for (const id of frontier) {
      for (const neighbour of graph[id] || []) {
        if (neighbour === to) {
          return step
        }

        if (!seen.has(neighbour)) {
          seen.add(neighbour)
          next.push(neighbour)
        }
      }
    }

    frontier = next
  }

  return null
}

// The smallest whole naval headquarters capacity whose reach, for a command type of radius `radius`, is at least `jumps`: 0 for the own system, else 2^(b-1) for the first base radius b with int(b × radius) >= jumps. Null when no capacity reaches (a radius of 0 or less).
export const coveringCapacity = (jumps, radius) => {
  if (jumps === 0) {
    return 0
  }

  if (!(radius > 0)) {
    return null
  }

  let base = 1

  while (Math.trunc(base * radius) < jumps) {
    base++
  }

  return 2 ** (base - 1)
}

// The review of a race's naval administration from its reads: `model` is the naval hierarchy (utilities/naval-hierarchy.js, supported, its posts read or not), the other members the rows of `navalReviewSql` by name and `links` the race's jump links ({ SystemID, DestinationID }). Gives { supported: true, ladder, commands, fleets, findings, notEvaluated, summary }; see the comments of each part.
export const navalReview = (model, rows, links) => {
  const ladder = rows.ladder.filter((rank) => known(rank.Priority)).map((rank) => ({ priority: rank.Priority, name: rank.RankName ?? `rank ${rank.Priority}` }))
  const rankNames = new Map(ladder.map((rank) => [rank.priority, rank.name]))
  const rankName = (priority) => (priority === null ? 'unknown' : rankNames.get(priority) || `rank ${priority}`)
  const top = ladder.length ? ladder[0].priority : null
  const types = new Map(rows.types.map((type) => [type.id, type]))
  const systemNames = new Map(rows.systems.map((system) => [system.SystemID, system.Name]))
  const systemName = (id) => (id === null || id === undefined ? 'unknown' : systemNames.get(id) || `system ${id}`)
  const graph = {}

  links.forEach((link) => {
    ;(graph[link.SystemID] = graph[link.SystemID] || new Set()).add(link.DestinationID)
    ;(graph[link.DestinationID] = graph[link.DestinationID] || new Set()).add(link.SystemID)
  })

  // The commands, each with its parent among the race's commands (null when the stored parent names none) and the entry of the hierarchy model, which holds the post.
  const commands = new Map(rows.commands.map((row) => [row.id, { row, id: row.id, key: `command:${row.id}`, name: row.name ?? `command ${row.id}`, children: [], fleets: [] }]))
  const sortedIds = [...commands.keys()].sort((a, b) => a - b)

  commands.forEach((command) => {
    command.parentId = commands.has(command.row.parent) && command.row.parent !== command.id ? command.row.parent : null
    command.type = types.get(command.row.typeId) || null
    command.entry = model.byKey.get(command.key) || null
  })
  commands.forEach((command) => {
    if (command.parentId !== null) {
      commands.get(command.parentId).children.push(command.id)
    }
  })

  const rootId = sortedIds.find((id) => commands.get(id).parentId === null) ?? null
  const loopMembers = new Set()

  commands.forEach((command) => {
    const path = []

    for (let at = command.id; at !== null; at = commands.get(at).parentId) {
      if (path.includes(at)) {
        path.slice(path.indexOf(at)).forEach((id) => loopMembers.add(id))
        break
      }

      path.push(at)
    }
  })

  // The officers: serving naval officers and the holders of admin commands, with their rank; `Serving` is 1, or null for one whose status is not stored.
  const officers = new Map(rows.officers.map((officer) => [officer.id, officer]))
  const holderOf = (command) => {
    const post = command.entry ? command.entry.post : { state: 'unread', holders: [], unsettled: [] }

    if (post.state === 'held') {
      const officer = officers.get(post.holders[0].id)
      const priority = officer && known(officer.Priority) ? officer.Priority : null

      return { state: 'held', id: post.holders[0].id, name: post.holders[0].name, priority, missing: priority === null ? `the rank of ${post.holders[0].name || `commander ${post.holders[0].id}`}` : null }
    }

    if (post.state === 'vacant') {
      return { state: 'vacant', id: null, name: null, priority: null, missing: null }
    }

    const missing = post.state === 'shared' ? 'which of its several serving holders commands it' : post.state === 'unknown' ? 'whether its holder serves (no stored retirement or prisoner flag)' : 'its holder (the commanders are not read)'

    return { state: post.state, id: null, name: null, priority: null, missing }
  }

  commands.forEach((command) => {
    command.holder = holderOf(command)
  })

  // The fleets of the navy (a shipping line's are civilian and left out of the findings, though their captains count toward the rank, as the game counts every fleet of the command), each with the command it answers to.
  const work = new Map(rows.work.map((item) => [item.FleetID, item]))
  const fleets = rows.fleets.map((row) => {
    const direct = commands.has(row.parent) ? row.parent : null

    return { row, id: row.id, name: row.name ?? `fleet ${row.id}`, civilian: isPositive(row.ShippingLine), directId: direct, commandId: direct ?? rootId, viaRoot: direct === null, systemId: known(row.SystemID) ? row.SystemID : null, work: work.get(row.id) || null }
  })
  const fleetById = new Map(fleets.map((fleet) => [fleet.id, fleet]))

  fleets.forEach((fleet) => {
    if (fleet.directId !== null) {
      commands.get(fleet.directId).fleets.push(fleet.id)
    }
  })

  // The most senior captain of each command's direct fleets, and the commands whose direct fleets hold a captain of no known rank. A fleet with no command counts at the root, where the game attaches it before it prepares the commands.
  const captainOf = new Map()
  const captainUnknown = new Set()

  rows.captains.forEach((captain) => {
    const fleet = fleetById.get(captain.FleetID)

    if (!fleet || fleet.commandId === null) {
      return
    }

    if (!known(captain.Priority)) {
      captainUnknown.add(fleet.commandId)
      return
    }

    const best = captainOf.get(fleet.commandId)

    if (!best || captain.Priority < best.priority) {
      captainOf.set(fleet.commandId, { priority: captain.Priority, id: captain.id, name: captain.name ?? `commander ${captain.id}`, fleetId: fleet.id, fleetName: fleet.name })
    }
  })

  // The required ranks by the game's rule, over every command, then those whose inputs the save lacks marked unknown with every command above them.
  const admins = Object.fromEntries([...commands.values()].map((command) => [command.id, { NavalAdminCommandID: command.id, ParentCommandID: command.parentId ?? 0, RankPriority: command.holder.priority, MinimumRankPriority: command.row.MinimumRankPriority }]))
  const required = navalAdminRequiredRanks(admins, Object.fromEntries([...captainOf.entries()].map(([id, captain]) => [id, captain.priority])), ladder.map((rank) => rank.priority))
  const requiredMissing = new Map()
  const markUp = (id, missing) => {
    for (let at = id, steps = 0; at !== null && steps <= commands.size; at = commands.get(at).parentId, steps++) {
      if (!requiredMissing.has(at)) {
        requiredMissing.set(at, missing)
      }
    }
  }

  if (!ladder.length) {
    commands.forEach((command) => requiredMissing.set(command.id, 'the race\'s naval ranks'))
  }

  commands.forEach((command) => {
    if (captainUnknown.has(command.id)) {
      markUp(command.id, 'the rank of a captain in one of its fleets')
    }

    if (command.holder.missing && command.parentId !== null) {
      markUp(command.parentId, `the rank of the holder of ${command.name}, a command under it`)
    }
  })

  // What sets each known requirement: the captain or the default below it, the minimum, or the child that raised it.
  const lowest = ladder.length ? ladder[ladder.length - 1].priority : null
  const higher = (priority) => (rankNames.has(priority - 1) ? priority - 1 : priority)
  const reasonOf = (command, value) => {
    const captain = captainOf.get(command.id)
    const own = higher(captain ? captain.priority : lowest)
    const minimum = command.row.MinimumRankPriority
    const base = own > minimum && rankNames.has(minimum) ? minimum : own

    if (value < base) {
      const child = command.children.map((id) => commands.get(id)).find((item) => higher(required[item.id]) === value || (item.holder.priority !== null && higher(item.holder.priority) === value))

      if (child) {
        return higher(required[child.id]) === value ? { kind: 'child-required', text: `${child.name}, under it, requires ${rankName(required[child.id])}`, commandId: child.id } : { kind: 'child-holder', text: `${child.holder.name || 'the holder'} of ${child.name}, under it, is ${rankName(child.holder.priority)}`, commandId: child.id }
      }
    }

    if (base === minimum && own !== minimum) {
      return { kind: 'minimum', text: `its minimum rank is ${rankName(minimum)}` }
    }

    return captain ? { kind: 'captain', text: `${captain.name}, captain in ${captain.fleetName}, is ${rankName(captain.priority)}`, fleetId: captain.fleetId } : { kind: 'default', text: `no fleet of its own has a captain, so one rank above ${rankName(lowest)}` }
  }

  commands.forEach((command) => {
    const missing = loopMembers.has(command.id) ? null : requiredMissing.get(command.id)

    command.required = missing ? { priority: null, missing } : { priority: required[command.id], missing: null, reason: reasonOf(command, required[command.id]) }

    // The holder's standing under the strict rule: 'vacant', 'effective', 'junior' or 'unknown'.
    if (command.holder.state === 'vacant') {
      command.standing = 'vacant'
    } else if (command.holder.missing || command.required.priority === null) {
      command.standing = 'unknown'
    } else {
      command.standing = command.holder.priority <= command.required.priority ? 'effective' : 'junior'
    }

    // The range: the systems reached and where the parent is asked about it, or what the save lacks.
    const { row } = command
    const onShip = isPositive(row.ShipID) && row.ShipFound === 1
    const onPopulation = isPositive(row.PopulationID) && row.PopulationFound === 1
    const level = onPopulation ? headquartersLevel(row.HeadquartersTerms) : null
    const radius = command.type ? command.type.Radius : null
    const range = { kind: onShip ? 'ship' : onPopulation ? 'population' : 'none', level, typeRadius: radius, reach: null, originId: null, locationId: null, systems: null, missing: null, place: onShip ? row.ShipName : onPopulation ? row.PopName : null }

    if (onShip) {
      range.originId = known(row.ShipSystemID) ? row.ShipSystemID : null
      range.reach = 0
      range.missing = range.originId === null ? 'the system of its flag bridge\'s ship' : null
    } else if (onPopulation) {
      range.originId = known(row.PopulationSystemID) ? row.PopulationSystemID : null
      range.missing = range.originId === null ? 'the system of its population' : level === null ? 'the naval headquarters capacity of its population' : !known(radius) ? 'the radius of its command type' : null
      range.reach = range.missing ? null : navalAdminRadius({ ShipID: 0, HeadquartersLevel: level, Radius: radius })
    }

    range.systems = range.missing ? null : range.kind === 'none' ? new Set() : systemsWithinJumps(graph, range.originId, range.reach)
    range.locationId = onPopulation ? (known(row.PopulationSystemID) ? row.PopulationSystemID : null) : onShip ? range.originId : null
    range.locationMissing = onPopulation && range.locationId === null ? 'the system of its population' : onShip && range.locationId === null ? 'the system of its flag bridge\'s ship' : null
    command.range = range
  })

  // The bonus each holder passes on, by bonus: 1 with no bonus row (the game reads a missing bonus as 1), null for a row with no value.
  const bonusValues = new Map()

  rows.bonuses.forEach((bonus) => {
    const values = bonusValues.get(bonus.CommanderID) || {}

    values[bonus.BonusID] = known(bonus.BonusValue) ? bonus.BonusValue : null
    bonusValues.set(bonus.CommanderID, values)
  })

  // The chain of a fleet: from its command up, each link passing when the command's range holds the system asked about, it has a commander and that commander is not junior; the first that fails ends the chain. Gives { links (the commands passed), stop: { commandId, reason, systemId } or null, missing (an input the save lacks, which leaves the chain not evaluated), multipliers ({ [bonus key]: factor or null }) }.
  const chainOf = (fleet) => {
    const passed = []
    let location = fleet.systemId
    let at = fleet.commandId
    let stop = null
    let missing = location === null ? 'the system the fleet is in' : null

    for (const seen = new Set(); !missing && at !== null; at = commands.get(at).parentId) {
      const command = commands.get(at)

      if (seen.has(at) || loopMembers.has(at)) {
        missing = `the chain above ${command.name}, whose parents form a loop`
        break
      }

      seen.add(at)

      if (command.range.missing) {
        missing = `${command.range.missing} (${command.name})`
        break
      }

      if (!command.range.systems.has(location)) {
        stop = { commandId: at, reason: command.range.kind === 'none' ? 'no-location' : 'out-of-range', systemId: location }
        break
      }

      if (command.standing === 'unknown') {
        missing = command.holder.missing ? `${command.holder.missing} (${command.name})` : `${command.required.missing} (${command.name}'s required rank)`
        break
      }

      if (command.standing !== 'effective') {
        stop = { commandId: at, reason: command.standing, systemId: location }
        break
      }

      passed.push(at)

      if (command.parentId !== null && command.range.locationId === null) {
        missing = command.range.locationMissing
        break
      }

      location = command.range.locationId
    }

    const multipliers = Object.fromEntries(REVIEW_BONUSES.map((bonus) => {
      if (missing) {
        return [bonus.key, null]
      }

      const factor = passed.reduce((product, id) => {
        const command = commands.get(id)
        const value = (bonusValues.get(command.holder.id) || {})[bonus.bonusId]
        const share = command.type ? command.type[bonus.share] : null

        if (product === null || value === null || (value !== undefined && !known(share))) {
          return null
        }

        return value === undefined ? product : product * (1 + (value - 1) * share)
      }, 1)

      return [bonus.key, factor]
    }))

    return { links: passed, stop, missing, multipliers }
  }

  const navy = fleets.filter((fleet) => !fleet.civilian && fleet.commandId !== null)

  navy.forEach((fleet) => {
    fleet.chain = chainOf(fleet)
  })

  // The findings, each { kind, label, estimated, commandId, command, fleetId, fleet, figures, action }, and what could not be evaluated, each { subject, id, name, check, missing }.
  const findings = []
  const notEvaluated = []
  const add = (kind, item) => findings.push({ kind, label: FINDING_LABELS[kind], estimated: false, commandId: null, command: '', fleetId: null, fleet: '', data: {}, ...item })
  const unsettled = (subject, id, name, check, missing) => notEvaluated.push({ subject, id, name, check, missing })
  const listed = (names, limit, noun) => (names.length > limit ? `${names.slice(0, limit).join(', ')} and ${names.length - limit} more ${noun}` : names.join(', '))
  const brokenHere = (id) => navy.filter((fleet) => fleet.chain.stop && fleet.chain.stop.commandId === id && (fleet.chain.stop.reason === 'vacant' || fleet.chain.stop.reason === 'junior'))
  const fleetText = (list) => (list.length ? `${list.length} ${list.length === 1 ? 'fleet loses' : 'fleets lose'} the bonuses of this command and every one above it: ${listed(list.map((fleet) => fleet.name), FLEETS_NAMED, 'fleets')}` : 'no fleet\'s chain reaches this command')
  const available = (priority) => [...officers.values()].filter((officer) => officer.Serving === 1 && officer.CommanderType === 0 && officer.CommandType === 0 && known(officer.Priority) && officer.Priority <= priority).sort((a, b) => a.Priority - b.Priority || a.id - b.id)
  const candidateText = (priority) => {
    const list = available(priority)

    return list.length ? `${list.length} serving ${list.length === 1 ? 'officer' : 'officers'} of ${rankName(priority)} or above with no command: ${listed(list.map((officer) => `${officer.name ?? `commander ${officer.id}`} (${rankName(officer.Priority)})`), CANDIDATES_NAMED, 'officers')}` : `no serving officer of ${rankName(priority)} or above is without a command`
  }
  const coverText = (command, systemId, what) => {
    const range = command.range

    if (range.kind === 'ship') {
      return { figures: `${what} is in ${systemName(systemId)}; ${command.name} is on the flag bridge of ${range.place || 'its ship'} in ${systemName(range.originId)}, and a flag bridge reaches only its own system`, action: `Move ${command.name} to a population with a naval headquarters (Naval Organization, Update Admin), or bring ${what} to ${systemName(range.originId)}`, data: { flagBridge: true, systemId, originId: range.originId, reach: 0, jumps: jumpDistance(graph, range.originId, systemId), capacity: null } }
    }

    const jumps = jumpDistance(graph, range.originId, systemId)
    const capacity = jumps === null ? null : coveringCapacity(jumps, range.typeRadius)
    const figures = `${what} is in ${systemName(systemId)}, ${jumps === null ? 'with no explored jump route' : `${jumps} ${jumps === 1 ? 'jump' : 'jumps'}`} from the headquarters at ${range.place || 'its population'} in ${systemName(range.originId)}, which reaches ${range.reach} ${range.reach === 1 ? 'jump' : 'jumps'} (naval headquarters capacity ${range.level}, type radius ${range.typeRadius})`
    const action = capacity === null ? `Move ${command.name}'s headquarters to a population joined to ${systemName(systemId)} by explored jumps, or move ${what} under a command whose headquarters reaches it` : `Raise the naval headquarters capacity at ${range.place || 'its population'} to ${capacity}, move the headquarters closer, or move ${what} under a command whose headquarters reaches ${systemName(systemId)}`

    return { figures, action, data: { flagBridge: false, systemId, originId: range.originId, reach: range.reach, jumps, capacity } }
  }

  sortedIds.forEach((id) => {
    const command = commands.get(id)
    const base = { commandId: id, command: command.name }

    if (loopMembers.has(id)) {
      add('loop', { ...base, figures: 'its parents lead back to it; the game raises every command of such a loop to the top rank and cannot pass a bonus up it', action: `Drag ${command.name} under a command outside the loop (Naval Organization)` })
      unsettled('command', id, command.name, 'chain', 'its parents form a loop')
      return
    }

    if (command.required.priority === null) {
      unsettled('command', id, command.name, 'required rank', command.required.missing)
    } else if (command.holder.missing) {
      unsettled('command', id, command.name, 'holder', command.holder.missing)
    }

    if (command.standing === 'vacant') {
      const auto = command.row.AutoAssign === 1 ? 'auto-assign is on, so the game\'s vacancy fill takes an officer of the required rank first, then promotes one of the rank below' : command.row.AutoAssign === 0 ? 'auto-assign is off, so the game\'s vacancy fill passes it by' : 'whether auto-assign is on is not stored'
      const need = command.required.priority === null ? 'a rank not known' : rankName(command.required.priority)

      add('vacant', { ...base, data: { autoAssign: command.row.AutoAssign === 1 ? true : command.row.AutoAssign === 0 ? false : null, required: command.required.priority, lostFleets: brokenHere(id).map((fleet) => fleet.id), candidates: command.required.priority === null ? [] : available(command.required.priority).map((officer) => officer.id) }, figures: `requires ${need}; ${auto}; ${fleetText(brokenHere(id))}${command.required.priority === null ? '' : `; ${candidateText(command.required.priority)}`}`, action: command.row.AutoAssign === 0 ? `Assign an officer of ${need} or above, or turn on Auto-Assign for the command (Naval Organization)` : `Assign an officer of ${need} or above (Naval Organization), or run the vacancy auto-assign` })
    }

    if (command.standing === 'junior') {
      add('junior', { ...base, data: { required: command.required.priority, holder: command.holder.priority, holderId: command.holder.id, reason: command.required.reason.kind, reasonCommandId: command.required.reason.commandId ?? null, reasonFleetId: command.required.reason.fleetId ?? null, lostFleets: brokenHere(id).map((fleet) => fleet.id), candidates: available(command.required.priority).map((officer) => officer.id) }, figures: `requires ${rankName(command.required.priority)} because ${command.required.reason.text}; held by ${command.holder.name || `commander ${command.holder.id}`}, ${rankName(command.holder.priority)}; ${fleetText(brokenHere(id))}; ${candidateText(command.required.priority)}`, action: `Replace the holder with an officer of ${rankName(command.required.priority)} or above (auto-assign never replaces a holder), or lower the requirement where ${command.required.reason.text}` })
    }

    if (command.range.kind === 'none') {
      add('no-location', { ...base, figures: 'neither a population nor a flag bridge ship of the race is its headquarters, so it reaches no system and cannot ask its parent', action: 'Set a population with a naval headquarters as its location (Naval Organization, Update Admin)' })
    } else if (command.range.missing) {
      unsettled('command', id, command.name, 'range', command.range.missing)
    }

    if (command.parentId !== null && !loopMembers.has(command.parentId)) {
      const parent = commands.get(command.parentId)

      if (command.range.kind !== 'none' && command.range.locationId === null) {
        unsettled('command', id, command.name, 'link to its parent', command.range.locationMissing)
      } else if (command.range.kind !== 'none' && parent.range.missing) {
        unsettled('command', id, command.name, 'link to its parent', `${parent.range.missing} (${parent.name})`)
      } else if (command.range.kind !== 'none' && !parent.range.systems.has(command.range.locationId)) {
        const cover = coverText(parent, command.range.locationId, `the headquarters of ${command.name}`)

        add('link-range', { ...base, data: { ...cover.data, parentId: parent.id }, figures: `its parent ${parent.name} is asked at ${command.name}'s headquarters: ${cover.figures}; every fleet under ${command.name} loses ${parent.name} and every command above it`, action: cover.action })
      }
    }

    if (!command.children.length && !command.fleets.length && !(id === rootId && fleets.some((fleet) => fleet.viaRoot && !fleet.civilian))) {
      add('empty', { ...base, figures: 'no fleet and no command is under it', action: `Drag fleets or commands under ${command.name}, or remove it (Naval Organization)` })
    }
  })

  navy.forEach((fleet) => {
    const base = { commandId: fleet.commandId, command: commands.get(fleet.commandId).name, fleetId: fleet.id, fleet: fleet.name }
    const command = commands.get(fleet.commandId)

    if (fleet.chain.missing) {
      unsettled('fleet', fleet.id, fleet.name, 'chain', fleet.chain.missing)
    }

    if (fleet.systemId !== null && !command.range.missing && command.range.kind !== 'none' && !command.range.systems.has(fleet.systemId) && !loopMembers.has(command.id)) {
      const cover = coverText(command, fleet.systemId, fleet.name)

      add('fleet-range', { ...base, data: { ...cover.data, viaRoot: fleet.viaRoot }, figures: `${cover.figures}${fleet.viaRoot ? `; the fleet has no command and answers to the root, ${command.name}` : ''}; the fleet gains no naval admin bonus`, action: cover.action })
    }

    if (fleet.work && command.type) {
      FLEET_WORK.filter((item) => fleet.work[item.key] * 2 > fleet.work.Ships && command.type[item.share] === 0).forEach((item) => {
        const fitting = [...types.values()].filter((type) => type[item.share] > 0).map((type) => type.name)

        add('type-fit', { ...base, estimated: true, data: { work: item.key, share: item.share, ships: fleet.work[item.key], of: fleet.work.Ships }, figures: `${fleet.work[item.key]} of its ${fleet.work.Ships} ships work at ${item.label}, and the ${item.share} share of a ${command.type.name} command is 0, so the officer of ${command.name} adds nothing to that work (the commands above may still pass theirs)`, action: `Move the fleet under a command of type ${fitting.join(', ') || 'none in the save'}, or change the type of ${command.name}` })
      })
    }
  })

  findings.sort((a, b) => FINDING_ORDER[a.kind] - FINDING_ORDER[b.kind])

  // The summary: the depth of the tree in levels, the rank the root requires against the top of the ladder, the posts by required rank against the serving officers by rank, and the counts.
  const depthOf = (id) => {
    let depth = 1

    for (let at = commands.get(id).parentId; at !== null && depth <= commands.size; at = commands.get(at).parentId) {
      depth++
    }

    return depth
  }
  const serving = [...officers.values()].filter((officer) => officer.Serving === 1 && officer.CommanderType === 0)
  const byRank = ladder.map((rank) => ({ priority: rank.priority, name: rank.name, posts: [...commands.values()].filter((command) => command.required.priority === rank.priority && !loopMembers.has(command.id)).length, officers: serving.filter((officer) => officer.Priority === rank.priority).length, unassigned: serving.filter((officer) => officer.Priority === rank.priority && officer.CommandType === 0).length }))
  const root = rootId === null ? null : commands.get(rootId)
  const counts = Object.fromEntries(FINDING_KINDS.map((item) => [item.kind, findings.filter((finding) => finding.kind === item.kind).length]))

  return {
    supported: true,
    ladder,
    commands,
    fleets: navy,
    findings,
    notEvaluated,
    rankName,
    systemName,
    summary: {
      commands: commands.size,
      fleets: navy.length,
      depth: commands.size ? Math.max(...[...commands.keys()].filter((id) => !loopMembers.has(id)).map(depthOf), 0) : 0,
      root: root ? { id: root.id, name: root.name, required: root.required.priority } : null,
      top: top === null ? null : { priority: top, name: rankName(top) },
      byRank,
      unknownRequired: [...commands.values()].filter((command) => command.required.priority === null).length,
      counts,
      viaRoot: navy.filter((fleet) => fleet.viaRoot).length,
      notEvaluated: notEvaluated.length,
    },
  }
}

// Reads and reviews a race's naval administration from the open save, with SELECT statements only. `model` is the race's naval hierarchy (`loadNavalHierarchy`); a model that is not supported gives { supported: false, missing } and no figures.
export const loadNavalReview = async (database, { GameID, RaceID }, model) => {
  requireIds({ GameID, RaceID })

  if (!model || !model.supported) {
    return { supported: false, missing: (model && model.missing) || [] }
  }

  const rows = {}

  for (const [name, sql] of Object.entries(navalReviewSql({ GameID, RaceID }))) {
    ;[rows[name]] = await database.query(sql)
  }

  return { ...navalReview(model, rows, await loadJumpLinks(database, { GameID, RaceID })), GameID, RaceID }
}

// The columns of the exports, in order.
export const REVIEW_COLUMNS = ['Finding', 'Estimated', 'Command ID', 'Command', 'Fleet ID', 'Fleet', 'Figures', 'Action']
const REVIEW_NUMBERS = new Set(['Command ID', 'Fleet ID'])

// The rows of the exports: one per finding, then one per check that could not be evaluated, marked 'Not evaluated' with the missing input as its figures.
export const reviewRows = (review) => [
  ...review.findings.map((finding) => ({ Finding: finding.label, Estimated: finding.estimated ? 'yes' : '', 'Command ID': finding.commandId ?? '', Command: finding.command, 'Fleet ID': finding.fleetId ?? '', Fleet: finding.fleet, Figures: finding.figures, Action: finding.action })),
  ...review.notEvaluated.map((item) => ({ Finding: 'Not evaluated', Estimated: '', 'Command ID': item.subject === 'command' ? item.id : '', Command: item.subject === 'command' ? item.name : '', 'Fleet ID': item.subject === 'fleet' ? item.id : '', Fleet: item.subject === 'fleet' ? item.name : '', Figures: `${item.check}: the save lacks ${item.missing}`, Action: '' })),
]

// One line on what the review found: depth, the root's requirement against the top of the ladder, and the counts.
export const reviewSummaryText = (review) => {
  const { summary } = review
  const root = summary.root ? `${summary.root.name} requires ${review.rankName(summary.root.required)}${summary.top ? `, the top of the ladder being ${summary.top.name}` : ''}` : 'no command is without a parent'
  const counted = FINDING_KINDS.filter((item) => summary.counts[item.kind]).map((item) => `${item.label}: ${summary.counts[item.kind]}`)

  return `${summary.commands} ${summary.commands === 1 ? 'command' : 'commands'} in ${summary.depth} ${summary.depth === 1 ? 'level' : 'levels'}, ${summary.fleets} ${summary.fleets === 1 ? 'fleet' : 'fleets'}; ${root}; ${counted.length ? counted.join(', ') : 'no finding'}; ${summary.notEvaluated} not evaluated`
}

// The CSV of a review: the header, then one line per row of `reviewRows`, lines ending in a line feed.
export const reviewCsv = (review) => `${[REVIEW_COLUMNS.join(','), ...reviewRows(review).map((row) => REVIEW_COLUMNS.map((column) => csvCell(row[column], { guard: !REVIEW_NUMBERS.has(column) })).join(','))].join('\n')}\n`

const cell = (value) => markdownText(value === '' || value === null || value === undefined ? '' : String(value))

// The Markdown of a review: the summary, the posts by required rank against the officers by rank, then the findings and the rows not evaluated as tables of the export's columns.
export const reviewMarkdown = (review, empire = '') => {
  const name = String(empire ?? '').trim()
  const rows = reviewRows(review)
  const table = (list) => [`| ${REVIEW_COLUMNS.join(' | ')} |`, `| ${REVIEW_COLUMNS.map(() => '---').join(' | ')} |`, ...list.map((row) => `| ${REVIEW_COLUMNS.map((column) => cell(row[column])).join(' | ')} |`)]
  const findings = rows.filter((row) => row.Finding !== 'Not evaluated')
  const unsettledRows = rows.filter((row) => row.Finding === 'Not evaluated')

  return `${[
    name ? `# ${markdownText(name)}: naval command review` : '# Naval command review',
    '',
    `${name ? '' : `Game ${review.GameID}, race ${review.RaceID}: `}${markdownText(reviewSummaryText(review))}.`,
    '',
    '## Posts by required rank and serving officers by rank',
    '',
    '| Rank | Commands requiring it | Serving officers | Of them without a command |',
    '| --- | ---: | ---: | ---: |',
    ...review.summary.byRank.map((rank) => `| ${cell(rank.name)} | ${rank.posts} | ${rank.officers} | ${rank.unassigned} |`),
    ...(review.summary.unknownRequired ? ['', `${review.summary.unknownRequired} ${review.summary.unknownRequired === 1 ? 'command has' : 'commands have'} a required rank the save cannot settle.`] : []),
    '',
    '## Findings',
    '',
    ...(findings.length ? table(findings) : ['None.']),
    '',
    '## Not evaluated',
    '',
    ...(unsettledRows.length ? table(unsettledRows) : ['None.']),
  ].join('\n')}\n`
}

// The text, file name and type of an export of a review: `format` is 'csv' or 'markdown'; named for the empire, or for the game and the race by id when there is no name to use.
export const reviewExport = (review, format, empire = '') => {
  const csv = format === 'csv'
  const slug = fileSlug(empire)

  return { text: csv ? reviewCsv(review) : reviewMarkdown(review, empire), fileName: `${slug ? `${slug}-naval-review` : `naval-review-g${review.GameID}-r${review.RaceID}`}.${csv ? 'csv' : 'md'}`, type: csv ? 'text/csv' : 'text/markdown' }
}
