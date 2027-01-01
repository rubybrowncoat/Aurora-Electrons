import { capacityTerms } from './mining-data'
import { navalReview, REVIEW_BONUSES } from './naval-review'
import { scenarioProblem } from './naval-scenario-records'
import { postOf } from './post-holders'

// Only the scenario needs the list of possible hosts. An installed flag bridge (component 225) must still work.
export const loadNavalHosts = async (database, { GameID, RaceID }) => {
  const [populations] = await database.query(`select FCT_Population.PopulationID as id, FCT_Population.PopName as name, FCT_Population.SystemID, ${capacityTerms('DIM_PlanetaryInstallation.NavalHeadquartersValue')} as HeadquartersTerms from FCT_Population inner join FCT_PopulationInstallations on FCT_PopulationInstallations.PopID = FCT_Population.PopulationID and FCT_PopulationInstallations.GameID = FCT_Population.GameID inner join DIM_PlanetaryInstallation on DIM_PlanetaryInstallation.PlanetaryInstallationID = FCT_PopulationInstallations.PlanetaryInstallationID where FCT_Population.GameID = :GameID and FCT_Population.RaceID = :RaceID and DIM_PlanetaryInstallation.NavalHeadquartersValue > 0 and FCT_PopulationInstallations.Amount > 0 group by FCT_Population.PopulationID order by FCT_Population.PopName`, { replacements: { GameID, RaceID } })
  const [ships] = await database.query('select FCT_Ship.ShipID as id, FCT_Ship.ShipName as name, FCT_Fleet.SystemID from FCT_Ship inner join FCT_ShipClass on FCT_ShipClass.ShipClassID = FCT_Ship.ShipClassID inner join FCT_Fleet on FCT_Fleet.FleetID = FCT_Ship.FleetID inner join FCT_ClassComponent on FCT_ClassComponent.ClassID = FCT_Ship.ShipClassID and FCT_ClassComponent.GameID = FCT_Ship.GameID and FCT_ClassComponent.ComponentID = 225 where FCT_Ship.GameID = :GameID and FCT_Ship.RaceID = :RaceID and FCT_ShipClass.FlagBridge = 1 and cast(FCT_ClassComponent.NumComponent as integer) > coalesce((select FCT_DamagedComponent.Number from FCT_DamagedComponent where FCT_DamagedComponent.ShipID = FCT_Ship.ShipID and FCT_DamagedComponent.GameID = FCT_Ship.GameID and FCT_DamagedComponent.ComponentID = 225), 0) order by FCT_Ship.ShipName', { replacements: { GameID, RaceID } })

  return { populations, ships }
}

export const navalObjects = (review, { populations, ships }) => {
  const objects = new Map()
  const add = (kind, rows) => rows.forEach((row) => objects.set(`${kind}:${row.id}`, row))

  add('command', review.commands)
  add('fleet', review.fleets)
  add('officer', review.inputs.rows.officers.filter((row) => row.CommanderType === 0))
  add('population', populations)
  add('ship', ships)

  return objects
}

// Keep one final choice per field, including the vacancy left when an officer moves twice.
export const changeNavalScenario = (edits, change, current) => {
  const next = edits.filter((edit) => edit.op !== change.op || edit.id !== change.id)

  if (change.op === 'parent' && change.id < 0) return next.map((edit) => edit.op === 'create' && edit.id === change.id ? { ...edit, to: change.to } : edit)
  if (change.op === 'holder' && change.to !== null) {
    const previous = [...current.commands.values()].find((command) => command.holder.id === change.to && command.id !== change.id)

    if (previous) {
      const at = next.findIndex((edit) => edit.op === 'holder' && edit.id === previous.id)
      const vacant = { op: 'holder', id: previous.id, to: null }

      if (at < 0) next.push(vacant)
      else next[at] = vacant
    }
  }
  next.push(change)

  return next
}

const hostFields = (key, host) => key.startsWith('ship:') ? { PopulationID: 0, PopulationFound: 0, ShipID: host.id, ShipFound: 1, ShipSystemID: host.SystemID, ShipName: host.name } : { ShipID: 0, ShipFound: 0, PopulationID: host.id, PopulationFound: 1, PopulationSystemID: host.SystemID, PopName: host.name, HeadquartersTerms: host.HeadquartersTerms }
const hostKey = (row) => row.ShipID > 0 ? `ship:${row.ShipID}` : `population:${row.PopulationID}`
const findingKey = (item) => `${item.kind}:${item.commandId}:${item.fleetId}:${item.data.work || ''}:${item.data.parentId ?? ''}`

const compare = (saved, proposed) => {
  const old = new Map(saved.findings.map((item) => [findingKey(item), item]))
  const findings = proposed.findings.map((item) => {
    const key = findingKey(item)
    const before = old.get(key)

    old.delete(key)

    return { key, before, after: item, state: before ? 'Remaining' : 'New' }
  })

  old.forEach((before, key) => findings.push({ key, before, state: 'Gone' }))
  findings.sort((a, b) => Number(a.state === 'Remaining') - Number(b.state === 'Remaining'))
  const fleets = []
  const previous = new Map(saved.fleets.map((fleet) => [fleet.id, fleet.chain]))

  for (const { id, name, chain } of proposed.fleets) {
    const before = previous.get(id)

    if (!before || before.missing !== chain.missing || before.stop?.reason !== chain.stop?.reason || before.stop?.commandId !== chain.stop?.commandId || before.links.length !== chain.links.length || before.links.some((link, index) => link !== chain.links[index] || saved.commands.get(link).holder.id !== proposed.commands.get(link).holder.id) || REVIEW_BONUSES.some(({ key }) => before.multipliers[key] !== chain.multipliers[key])) fleets.push({ id, name, before, after: chain })
  }

  return { findings, fleets }
}

// Resolve the final tree before placing officers. This also orders a reversal of two commands so the new parent leaves its old position first.
export const planNavalScenario = (saved, edits, objects) => {
  const problem = scenarioProblem({ edits })

  if (problem) return { problem }
  const { rows, links } = saved.inputs
  const commands = new Map(rows.commands.map((row) => [row.id, row]))
  const names = new Set(rows.commands.map(({ name }) => name?.toLowerCase()))
  const posts = new Map()
  const moves = new Map()
  const hosts = new Map()
  const assigned = new Map()

  for (const { op, id, name, typeId, to } of edits) {
    if (op !== 'create') continue
    if (!rows.types.some((type) => type.id === typeId)) return { problem: 'Choose a command type from this save.' }
    if (names.has(name.toLowerCase())) return { problem: 'A command already has that name.' }
    names.add(name.toLowerCase())
    commands.set(id, { id, name, typeId, parent: to, MinimumRankPriority: 10, AutoAssign: 0 })
    posts.set(id, null)
  }

  for (const { op, id, to } of edits) {
    if (op !== 'fleet' && !commands.has(id)) return { problem: 'The command is no longer available.' }
    if (op === 'holder') {
      const officer = to === null ? null : objects.get(`officer:${to}`)

      if (to !== null && !officer) return { problem: 'Select a serving naval officer.' }
      if (officer) assigned.set(to, id)
      posts.set(id, officer)
    } else if (op === 'hq') {
      const host = objects.get(to)

      if (!host) return { problem: 'Choose an available headquarters.' }
      hosts.set(id, to)
      commands.set(id, { ...commands.get(id), ...hostFields(to, host) })
    } else {
      if (!commands.has(to)) return { problem: 'The destination command is not available.' }
      if (op === 'fleet') {
        if (!objects.has(`fleet:${id}`)) return { problem: 'Choose a naval fleet from this save.' }
        moves.set(id, to)
      } else if (op === 'parent') {
        if (saved.summary.root?.id === id) return { problem: 'The top command cannot be moved.' }
        commands.set(id, { ...commands.get(id), parent: to })
      }
    }
  }

  const byKey = new Map()
  const ordered = []
  const done = new Set()
  const parents = new Set()

  for (const row of commands.values()) {
    const path = []
    let at = row

    while (at && !done.has(at.id)) {
      if (path.includes(at)) return { problem: 'A command cannot report to itself or to one of its subordinates.' }
      path.push(at)
      at = at.parent === at.id && saved.commands.get(at.id)?.row.parent === at.id ? null : commands.get(at.parent)
      if (at) parents.add(at.id)
    }
    while (path.length) {
      const node = path.pop()

      done.add(node.id)
      ordered.push(node)
    }
  }

  const actions = []
  const finalHosts = []
  const remaining = new Map()
  const add = (op, id, text) => actions.push({ op, id, text })
  const commandName = (id) => commands.get(id).name

  for (const row of ordered) {
    const { id, name, parent } = row
    const original = saved.commands.get(id)
    const host = hosts.get(id)
    const parentRow = commands.get(parent)

    if (row.ShipID > 0 && parents.has(id) && (host || !original || !original.children.length)) return { problem: 'A flag bridge cannot host a command with subordinate commands.' }
    if (!original) {
      const type = rows.types.find((item) => item.id === row.typeId)

      add('create', id, `Create ${type.name} command ${name} under ${parentRow.name}.`)
      if (!host) {
        const { PopulationID, PopulationFound, PopName, PopulationSystemID, HeadquartersTerms } = parentRow

        Object.assign(row, { PopulationID, PopulationFound, PopName, PopulationSystemID, HeadquartersTerms, ShipID: 0 })
      }
    } else if (row.parent !== original.row.parent) add('parent', id, `Drag command ${name} under ${parentRow.name}.`)
    // Creation inherits the parent's population after its planned move, never its flag bridge.
    const inherited = original ? hostKey(original.row) : `population:${parentRow.PopulationID}`

    if (host && (host !== inherited || (original?.row.ShipID > 0 && original.row.PopulationID > 0))) {
      const target = objects.get(host)
      const action = { op: 'hq', id, text: `Move ${name} headquarters to ${row.ShipID ? 'the flag bridge of ' : ''}${target.name} (${saved.systemName(target.SystemID)}).` }

      if (row.ShipID) finalHosts.push(action)
      else actions.push(action)
    }
    // A transfer can settle a shared post. Never copy a departing officer back into the proposed hierarchy.
    if (original?.holder.state === 'shared') {
      const holders = original.entry.post.holders.filter((holder) => !assigned.has(holder.id))

      if (posts.has(id) && (posts.get(id) || holders.length)) return { problem: `The save does not identify a single holder for ${name}.` }
      remaining.set(id, holders)
      byKey.set(original.key, { post: postOf(remaining, id) })
      continue
    }
    if (original?.holder.id && assigned.has(original.holder.id) && !posts.has(id)) posts.set(id, null)
    if (!posts.has(id)) {
      byKey.set(original.key, original.entry)
      continue
    }
    if (original?.holder.missing && original.holder.id === null) return { problem: `The save does not identify a single holder for ${name}.` }
    const officer = posts.get(id)

    byKey.set(`command:${id}`, { post: officer ? { state: 'held', holders: [officer] } : { state: 'vacant', holders: [] } })
    if (officer && officer.id !== original?.holder.id) add('holder', id, `Assign ${saved.rankName(officer.Priority)} ${officer.name} (#${officer.id}) to ${name}.`)
    else if (!officer && original?.holder.id && !assigned.has(original.holder.id)) add('vacate', id, `Relieve ${original.holder.name} of command of ${name}.`)
  }
  actions.push(...finalHosts)
  const fleets = rows.fleets.map((row) => {
    if (!moves.has(row.id) || moves.get(row.id) === row.parent) return row
    const parent = moves.get(row.id)

    add('fleet', row.id, `Move fleet ${row.name} (#${row.id}) under ${commandName(parent)}.`)

    return { ...row, parent }
  })
  const officers = rows.officers.map((row) => {
    if (assigned.has(row.id)) return { ...row, CommandType: 12, CommandID: assigned.get(row.id) }
    if (row.CommandType === 12 && posts.has(row.CommandID)) return { ...row, CommandType: 0, CommandID: 0 }

    return row
  })
  const captains = rows.captains.filter((row) => !assigned.has(row.id))
  const review = navalReview({ byKey }, { ...rows, commands: [...commands.values()], officers, captains, fleets }, links)

  // Only persist the remaining differences. A transferred officer can leave a real vacancy without needing a separate instruction to relieve that officer.
  const changed = new Set(actions.map(({ op, id }) => `${op}:${id}`))
  const changes = edits.filter(({ op, id, to }) => op === 'holder' && to === null ? Boolean(saved.commands.get(id)?.holder.id) : changed.has(`${op}:${id}`))

  return { review, actions, edits: changes, ...compare(saved, review) }
}

export const navalChecklist = (actions) => actions.map(({ text }) => `[ ] ${text.replace(/[\r\n]+/g, ' ')}\n`).join('')
