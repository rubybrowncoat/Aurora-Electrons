// Modernization batches that wait for research: a local record of the technologies a refit waits for, the class to refit from, the class to refit to and how many ships are meant to go. A record holds inputs only and the save is never written, so research, components, refit, yards and fleet are read again from the open save each time.
//
// Four states are kept apart, because each can be met while another is not: the technology (researched, not merely running or queued), the components (whether a design uses each technology), the refit (whether the game allows it and what it costs) and the yard (when one can take the class). Nothing here says how long research takes: a queue does not fix which scientists and labs each technology gets.
//
// The records are of the branch, because a rewound game gives the same IDs to other designs. In another save, or after a rewind, a link reads as missing or changed and is never pointed at something else.

import { COMPONENT_TYPES, MISSILE_TECH, MISSILE_TECH_TYPES, loadOwnComponents } from './design-data'
import { NO_SHIELD_TECHNOLOGY, loadGameOption } from './game-options'
import { failure, mayWrite } from './history-milestones'
import { admissionOf } from './platform-paths'
import { combine, isAvailable, unavailable, valueOrNull } from './provenance'
import { classChanges, refitTotal, yardEligibility } from './refits'
import { ACTIVE, AVAILABLE, BLOCKED, DONE, LOCKED, QUEUED, buildTechGraph, evaluateResearch, researchState } from './research'
import { researchWorksheet } from './research-worksheet'
import { CAPACITY_STEPS, CONTINUAL_ACTIVITY, RETOOL_ACTIVITY, SLIPWAY_ACTIVITY, activityFinish } from './shipyard-growth'
import { capacityFor, classReadiness } from './shipyard-readiness'
import { SHIPYARD_TYPE, growsInCapacity } from './shipyard-types'
import { TECH_LINK_TYPE, loadResearchRows, techScenarioAdapter } from './tech-scenarios'

export const RELEASE_BATCH_KIND = 'planner.releaseBatch'
export const BATCH_NAME_LENGTH = 80
export const MAX_BATCH_TECHS = 40
export const MAX_BATCH_SHIPS = 9999

const CLASS_LINK_TYPE = 'class'
const KEYS = ['name', 'techs', 'source', 'target', 'ships']

const isObject = (value) => value !== null && typeof value === 'object' && !Array.isArray(value)
const isId = (value) => Number.isSafeInteger(value) && value > 0
const isNamed = (value) => isObject(value) && Object.keys(value).length === 2 && isId(value.id) && typeof value.name === 'string' && value.name !== ''

// ---- The record ----------------------------------------------------------------------------------------------------

// What is wrong with a payload { name, techs, source, target, ships }, as texts; none when a record can keep it. A technology and a class are { id, name }, and `target` is null while the class to refit to is not designed yet.
export const batchProblems = (payload) => {
  if (!isObject(payload) || Object.keys(payload).length !== KEYS.length || !KEYS.every((key) => Object.hasOwn(payload, key))) return ['Provide the fields of a batch only.']
  const { name, techs, source, target, ships } = payload
  const problems = []

  if (typeof name !== 'string' || !name.trim() || name.length > BATCH_NAME_LENGTH) problems.push(`Enter a name of 1 to ${BATCH_NAME_LENGTH} characters.`)
  if (!Array.isArray(techs) || !techs.length || techs.length > MAX_BATCH_TECHS || !techs.every(isNamed) || new Set(techs.map(({ id }) => id)).size !== techs.length) problems.push(`Select 1 to ${MAX_BATCH_TECHS} technologies to wait for.`)
  if (!isNamed(source)) problems.push('Select the class to refit from.')
  if (target !== null && !isNamed(target)) problems.push('Select the class to refit to, or leave it empty.')
  if (isNamed(source) && isNamed(target) && source.id === target.id) problems.push('Select two different classes.')
  if (!Number.isInteger(ships) || ships < 1 || ships > MAX_BATCH_SHIPS) problems.push(`Enter 1 to ${MAX_BATCH_SHIPS} ships.`)

  return problems
}

// The campaign, branch and race of a scope as one key, null without a scope.
export const batchScopeKey = (scope) => (scope ? `${scope.campaignId}/${scope.branchId}/${scope.RaceID}` : null)

// A draft of the form as the page keeps it between visits, { scopeKey (batchScopeKey of the scope it was made for), record ({ uuid, revision }, null for a new batch), name, techIds, sourceId, targetId, ships (as typed) }; undefined for anything else.
const readBatchDraft = (value) => {
  if (!isObject(value)) return undefined
  const { scopeKey, record, name, techIds, sourceId, targetId, ships } = value
  const whole = [scopeKey, name, ships].every((text) => typeof text === 'string') && Array.isArray(techIds) && techIds.every(isId) && [sourceId, targetId].every((id) => id === null || isId(id)) && (record === null || (isObject(record) && typeof record.uuid === 'string' && Number.isInteger(record.revision)))

  return whole ? Object.freeze(value) : undefined
}

// The stored drafts by their scope key, one for each branch: whatever is no draft, or is kept under another key, is dropped.
export const readBatchDrafts = (value) => (isObject(value) ? Object.freeze(Object.fromEntries(Object.entries(value).filter(([key, draft]) => readBatchDraft(draft) && draft.scopeKey === key))) : undefined)

// A class is known by its name alone. Its design is expected to change while the batch waits, and every state is worked out from the design as it is now.
const FINGERPRINTS = {
  [TECH_LINK_TYPE]: (row) => techScenarioAdapter.fingerprint(TECH_LINK_TYPE, row),
  [CLASS_LINK_TYPE]: ({ name }) => JSON.stringify([CLASS_LINK_TYPE, name]),
}
const objectOf = ({ techs, classes }, { type, id }) => (type === TECH_LINK_TYPE ? techs : classes).get(id) || null

const registered = new WeakSet()

// Registers the adapter with a repository's `registerAdapter`, once per function.
export const registerReleaseBatches = (register) => {
  if (registered.has(register)) return
  register({ kind: RELEASE_BATCH_KIND, schema: 1, validate: batchProblems, fingerprint: (type, row) => FINGERPRINTS[type](row), resolve: (links, { objects }) => links.map((link) => objectOf(objects, link)) })
  registered.add(register)
}

const partsOf = ({ techs, source, target }) => [...techs.map(({ id, name }) => ({ type: TECH_LINK_TYPE, id, name })), ...[source, target].filter(Boolean).map(({ id, name }) => ({ type: CLASS_LINK_TYPE, id, name }))]

const UNREADABLE = ['newer-schema', 'no-adapter', 'invalid-payload']

// The batches of the race on the branch: { entries, notes, error }. `objects` is { techs, classes }, each a Map by ID of what the open save holds. An entry is { uuid, name, techs, source, target, ships, revision, ahead, gameTime, links, issues }: each technology and class also has the `link` status the save gives it, and `issues` lists those that are missing or changed as { type, id, name, status, now }, `now` being what the ID names in this save. A record this version cannot read is a note.
export const readBatches = (repository, scope, objects) => {
  if (!repository || !scope || !objects) return { entries: [], notes: [], error: null }
  let listed

  try {
    listed = repository.list(scope, { kind: RELEASE_BATCH_KIND, context: { objects } })
  } catch (error) {
    if (error.name !== 'RecordsRefused') throw error
    return { entries: [], notes: [], error: error.message }
  }

  const readable = listed.filter(({ flags }) => !flags.some((flag) => UNREADABLE.includes(flag)))

  return {
    entries: readable.map(({ record, payload, status, links }) => {
      const statusOf = (type, id) => (links.find((link) => link.type === type && link.id === id) || { status: 'unknown' }).status
      const withLink = (type, item) => item && { ...item, link: statusOf(type, item.id) }
      const issues = partsOf(payload).map((part) => ({ ...part, status: statusOf(part.type, part.id) })).filter(({ status: link }) => link === 'missing' || link === 'changed').map((part) => ({ ...part, now: part.status === 'changed' ? objectOf(objects, part).name : null }))

      return { uuid: record.uuid, name: payload.name, techs: payload.techs.map((tech) => withLink(TECH_LINK_TYPE, tech)), source: withLink(CLASS_LINK_TYPE, payload.source), target: withLink(CLASS_LINK_TYPE, payload.target), ships: payload.ships, revision: record.revision, ahead: status === 'ahead', gameTime: record.base.gameTime, links, issues }
    }),
    notes: listed.length > readable.length ? ['A saved batch has a format this version cannot read.'] : [],
    error: null,
  }
}

const refused = (code, message) => ({ ok: false, code, message })

const write = async (repository, scope, action) => {
  const allowed = await mayWrite(repository, scope, 'batch')

  if (!allowed.ok) return allowed

  try {
    return { ok: true, record: action() }
  } catch (error) {
    if (error.name === 'RevisionConflict') return refused(error.code, 'The saved batch has changed since it was opened.')
    if (error.name === 'RecordsRefused') return failure(error)
    throw error
  }
}

// Keeps { name, techIds, sourceId, targetId, ships }: a new record without `entry`, else an edit over the revision the entry was read at. Answers { ok: true, record } or { ok: false, code, message }, and nothing is written unless it is ok; `overwrite` writes over a revision made elsewhere meanwhile.
// A technology or class the entry already names keeps its fingerprint and name, so one that is missing or changed stays reported after a save; `accept` takes what the save holds now instead. One that is neither in this save nor kept is refused.
export const saveBatch = async (repository, scope, objects, { entry = null, payload, accept = false, overwrite = false }) => {
  const links = []
  const unknown = []
  const take = (type, id) => {
    const kept = accept || !entry ? null : entry.links.find((link) => link.type === type && link.id === id)
    const object = objectOf(objects, { type, id })

    if (!kept && !object) {
      unknown.push(`${type} ${id}`)
      return { id, name: `${type} ${id}` }
    }

    links.push({ type, id, fingerprint: kept ? kept.fingerprint : FINGERPRINTS[type](object) })

    return { id, name: kept ? (type === TECH_LINK_TYPE ? entry.techs : [entry.source, entry.target]).find((item) => item && item.id === id).name : object.name }
  }
  const classOf = (id) => (id === null ? null : take(CLASS_LINK_TYPE, id))
  const next = { name: payload.name.trim(), techs: payload.techIds.map((id) => take(TECH_LINK_TYPE, id)), source: classOf(payload.sourceId), target: classOf(payload.targetId), ships: payload.ships }
  const problems = batchProblems(next)

  if (problems.length) return refused('invalid-batch', problems.join(' '))
  if (unknown.length) return refused('unknown-part', `The batch names what this save does not hold: ${unknown.join(', ')}.`)

  const patch = { payload: next, links }

  return write(repository, scope, () => {
    if (!entry) return repository.create(scope, { kind: RELEASE_BATCH_KIND, policy: 'branch', ...patch })

    try {
      return repository.update(scope, entry.uuid, entry.revision, patch)
    } catch (error) {
      if (!overwrite || error.name !== 'RevisionConflict') throw error
      return repository.reconcile(scope, error, patch)
    }
  })
}

// Brings a batch saved at a later game time to the open save. Its inputs and links stay as they were.
export const moveBatch = (repository, scope, { uuid, revision }) => write(repository, scope, () => repository.update(scope, uuid, revision, { rebase: true }))

export const deleteBatch = (repository, scope, { uuid, revision }) => write(repository, scope, () => repository.delete(scope, uuid, revision))

// ---- What the save holds -------------------------------------------------------------------------------------------

// The tech types whose completion sets a figure of the race itself (a production, research or shipyard rate, colonisation cost, the crew quarters design and the like), so no component carries them.
const RACE_TYPES = new Set([25, 26, 27, 28, 29, 30, 31, 32, 57, 64, 103, 158, 209, 210, 211, 212, 217, 225, 226, 245, 284, 285])
// What only a missile is designed from, and the missiles themselves (type 122). The thrust limit is left out: ship engines are designed under it too.
const ORDNANCE_TYPES = new Set([122, ...MISSILE_TECH_TYPES.filter((type) => type !== MISSILE_TECH.maxThrust)])
// DIM_ResearchField: Biology / Genetics and Ground Combat.
const PEOPLE_AND_GROUND_FIELDS = new Set([8, 9])

const TECH_SLOTS = ['BGTech1', 'BGTech2', 'BGTech3', 'BGTech4', 'BGTech5', 'BGTech6', 'BGTech7']
const SLOT_LIST = TECH_SLOTS.map((slot) => `c.${slot}`).join(', ')
const SOURCE_COLUMNS = ['SourceTechType0', 'SecondPrimaryTech', 'SourceTechType1', 'SourceTechType2', 'SourceTechType3', 'SourceTechType4', 'SourceTechType5', 'SourceTechType6', 'SourceTechType7']

const COMPONENT_IDS_SQL = 'select SDComponentID from FCT_ShipDesignComponents where GameID in (0, :GameID)'
// The tech types the save's component design categories are designed from, and those any stored component names beside itself.
const CATEGORY_SQL = `select ${SOURCE_COLUMNS.join(', ')} from DIM_ResearchCategories where Components = 1`
const NAMED_TYPES_SQL = `select distinct t.TechTypeID from FCT_ShipDesignComponents c inner join FCT_TechSystem t on t.TechSystemID in (${SLOT_LIST}) and t.TechSystemID <> c.SDComponentID`
// The components beside those the race can fit: its designs that are not developed yet or are prototypes, and parts its classes mount that it never researched.
const OTHER_COMPONENTS_SQL = `select c.SDComponentID, c.Name, c.ComponentTypeID, c.Prototype, ${SLOT_LIST}, exists(select 1 from FCT_RaceTech r where r.GameID = :GameID and r.RaceID = :RaceID and r.TechID = c.SDComponentID) as Held, exists(select 1 from FCT_TechSystem t where t.TechSystemID = c.SDComponentID and t.GameID = :GameID and t.RaceID = :RaceID) as Own from FCT_ShipDesignComponents c where c.GameID in (0, :GameID) and (c.SDComponentID in (select TechSystemID from FCT_TechSystem where GameID = :GameID and RaceID = :RaceID) or c.SDComponentID in (select p.ComponentID from FCT_ClassComponent p inner join FCT_ShipClass s on s.ShipClassID = p.ClassID and s.GameID = p.GameID where s.GameID = :GameID and s.RaceID = :RaceID))`

// How the race can use a component: 'ready' to fit, a 'prototype', still in 'development', or 'captured' (mounted by one of its classes, never researched).
const useOf = ({ Held, Own, Prototype }) => (Held ? (Prototype ? 'prototype' : 'ready') : Own ? 'development' : 'captured')
const isShipPart = ({ typeId }) => !COMPONENT_TYPES[typeId] || COMPONENT_TYPES[typeId].sizeFamily !== 'msp'

// What the batches read of the open save beside the page's own reads: { research, usersOf, prototypes, roleOf }. `research` is { graph, state, info } with the race's own designs in the catalogue. `usersOf` is a Map from a tech ID to the ship components designed from it, a fixed or designed component counting under its own ID too, each { id, name, use, obsolete }. `roleOf(tech)` is 'component' (the technology is itself a ship component), 'input' (components are designed from its line), 'none' (no ship component uses it) or 'unknown' (the save does not say, as for a limit on what the designer offers).
export const loadBatchData = async (database, { GameID, RaceID }) => {
  const options = { replacements: { GameID, RaceID } }
  const [rows, noShield, own, [other], [ids], [categories], [named]] = await Promise.all([
    loadResearchRows(database, { GameID, RaceID }, { designs: true }),
    loadGameOption(database, { GameID }, NO_SHIELD_TECHNOLOGY),
    loadOwnComponents(database, { GameID, RaceID }, { identify: false }),
    database.query(OTHER_COMPONENTS_SQL, options),
    database.query(COMPONENT_IDS_SQL, options),
    database.query(CATEGORY_SQL),
    database.query(NAMED_TYPES_SQL),
  ])
  const graph = buildTechGraph(rows.catalogue)
  const state = researchState({ raceId: RaceID, ...rows, noShieldTechnology: noShield === true })
  const others = other.map((row) => ({ id: row.SDComponentID, name: row.Name, typeId: row.ComponentTypeID, use: useOf(row), techs: TECH_SLOTS.map((slot) => row[slot]).filter((id) => id > 0) })).filter(({ use }) => use !== 'ready')
  const taken = new Set(others.map(({ id }) => id))
  const parts = [...own.filter(({ id }) => !taken.has(id)).map((part) => ({ id: part.id, name: part.name, typeId: part.typeId, use: 'ready', obsolete: part.tech.obsolete === true, techs: part.tech.designedFrom })), ...others.map((part) => ({ ...part, obsolete: false }))].filter(isShipPart)
  const usersOf = new Map()

  for (const { id, name, use, obsolete, techs } of parts) {
    const user = Object.freeze({ id, name, use, obsolete })

    for (const tech of new Set([id, ...techs])) {
      if (usersOf.has(tech)) usersOf.get(tech).push(user)
      else usersOf.set(tech, [user])
    }
  }

  const componentIds = new Set(ids.map((row) => row.SDComponentID))
  const inputTypes = new Set([...categories.flatMap((row) => SOURCE_COLUMNS.map((column) => Number(row[column]))), ...named.map((row) => row.TechTypeID)])
  // What the save says of a type decides before the lists above.
  const roleOf = ({ id, typeId, fieldId }) => (componentIds.has(id) ? 'component' : inputTypes.has(typeId) ? 'input' : RACE_TYPES.has(typeId) ? 'none' : ORDNANCE_TYPES.has(typeId) || PEOPLE_AND_GROUND_FIELDS.has(fieldId) ? 'none' : 'unknown')

  return Object.freeze({ research: Object.freeze({ graph, state, info: evaluateResearch(graph, state) }), usersOf, prototypes: new Set(others.filter(({ use }) => use === 'prototype').map(({ id }) => id)), roleOf })
}

// ---- The four states -----------------------------------------------------------------------------------------------

export const PROTOTYPE = 'prototype'
export const UNRESOLVED = 'unresolved'
const UNSET = { state: 'unset', cost: null, yard: null, start: null, alternative: null, step: null, waits: false, busy: false, reasons: [], missing: [] }

// The order in which open technologies are named: what can never land first, then what is nearest to landing.
const TECH_ORDER = [UNRESOLVED, BLOCKED, ACTIVE, QUEUED, PROTOTYPE, AVAILABLE, LOCKED]
// The states of the components of a batch from the one that needs work first.
const COMPONENT_ORDER = ['pending', 'development', 'unknown', 'designed', 'fitted']
const TIME_GAP = 'a schedule that fixes the scientists and labs of each technology: the queue alone does not'

// Whether a ship component uses the technology, and whether the target class mounts one: { state, parts }. 'fitted' (the target mounts one the race can build), 'designed' (one exists, not on the target), 'development' (the only ones are prototypes or not researched themselves), 'pending' (none exists), 'unneeded' (no ship component uses such a technology) or 'unknown', as for a target whose count of such a component the save does not give.
const componentOf = (tech, target, { usersOf, roleOf }) => {
  const role = roleOf(tech)
  const users = usersOf.get(tech.id) || []
  const mounted = target ? users.filter(({ id }) => target.counts[id] > 0) : []
  const fitted = mounted.filter(({ use }) => use === 'ready' || use === 'captured')
  const ready = users.filter(({ use }) => use === 'ready')
  const open = users.filter(({ use }) => use === 'prototype' || use === 'development')

  if (fitted.length) return { state: 'fitted', parts: fitted }
  if (target && users.some(({ id }) => id in target.counts && target.counts[id] === null)) return { state: 'unknown', parts: [] }
  if (ready.length) return { state: 'designed', parts: ready }
  if (open.length) return { state: 'development', parts: open }

  return { state: role === 'none' ? 'unneeded' : role === 'unknown' ? 'unknown' : 'pending', parts: [] }
}

const technologyOf = (items, sheet) => {
  const open = items.filter(({ status }) => status !== DONE).sort((a, b) => TECH_ORDER.indexOf(a.status) - TECH_ORDER.indexOf(b.status))
  const has = (status) => open.some((item) => item.status === status)

  return {
    state: !open.length ? 'ready' : has(UNRESOLVED) ? UNRESOLVED : has(BLOCKED) ? 'blocked' : 'waiting',
    open,
    done: items.length - open.length,
    total: items.length,
    // The research left, prerequisites included, each technology once. The conversion of a prototype is not in the worksheet until its project runs.
    remaining: open.some(({ prototype, status }) => prototype && status !== ACTIVE) ? null : sheet.remaining,
    time: open.length ? unavailable({ rule: 'research.landing', missing: [TIME_GAP] }) : null,
  }
}

const componentsOf = (items) => {
  const known = items.filter(({ component }) => component)
  const state = known.length < items.length ? 'unknown' : COMPONENT_ORDER.find((wanted) => known.some(({ component }) => component.state === wanted)) || 'unneeded'

  return { state, open: known.filter(({ component }) => COMPONENT_ORDER.includes(component.state) && component.state !== 'fitted').sort((a, b) => COMPONENT_ORDER.indexOf(a.component.state) - COMPONENT_ORDER.indexOf(b.component.state)) }
}

// The capacity the yard's running upgrade leaves it with, null for an activity that adds none.
const upgradedTo = ({ taskType, capacity, capacityTarget }) => {
  const step = CAPACITY_STEPS.find((candidate) => candidate.taskType === taskType)

  return step ? capacity + step.tons : taskType === CONTINUAL_ACTIVITY ? Math.max(capacity, capacityTarget) : null
}

// The yard with the capacity its running upgrade leaves it, and with room for the target where it can grow: whether it takes the refit is then up to the two classes, its kind and its tooling. A Light yard and a ship-based one keep the room they have.
const grownFor = (yard, target) => ({ ...yard, capacity: Math.max(yard.capacity, upgradedTo(yard) ?? 0, growsInCapacity(yard.type) && !yard.shipBased ? capacityFor(target) : 0) })
// The activities whose end the rules give, 0 being none.
const isKnownActivity = (taskType) => [0, SLIPWAY_ACTIVITY, RETOOL_ACTIVITY, CONTINUAL_ACTIVITY].includes(taskType) || CAPACITY_STEPS.some((step) => step.taskType === taskType)

// The alternatives of a yard that raise its capacity to the target's size first.
const GROWING = ['steps', 'continual']

const listsClass = ({ state }) => state === 'capable' || state === 'busy'

// Why a yard does not take the refit even with room for the target, as texts: empty when it can. Those that hold today are worded with the capacity it has.
const refusalsOf = ({ today, grown }) => {
  const now = today.blockers.filter((text) => text !== today.capacityBlocker)

  return grown.blockers.length && now.length ? now : grown.blockers
}

// Why a yard that takes the target as it stands has no room for the source, as texts: a target the yard is tooled for is taken whatever its size, a source never is.
const noRoomFor = (today) => today.blockers.filter((text) => text !== today.capacityBlocker && today.yardBlockers.includes(text))

// When the yard's running upgrade has made room for the source, as days from now: unavailable while it is paused or its rate is not known.
const roomFrom = (yard, source, modifiers) => {
  if (yard.paused) return unavailable({ rule: 'shipyardReadiness.start', missing: ['when the paused capacity upgrade goes on'] })

  return activityFinish(modifiers, yard.taskType === CONTINUAL_ACTIVITY ? { ...yard, capacityTarget: Math.min(yard.capacityTarget, capacityFor(source)) } : yard).result
}

// The reasons of a refit with the class each is about: those of an eligibility say "the class" for the target. One that holds for both classes is said once.
const TARGET = 'The target class '
const SOURCE = 'The source class '
const namingClasses = (texts) => {
  const named = texts.map((text) => text.replace(/^The class /, TARGET))
  const both = new Set(named.filter((text) => text.startsWith(`${TARGET}is not `)).map((text) => text.slice(TARGET.length)).filter((rest) => named.includes(`${SOURCE}${rest}`)))

  return [...new Set(named.flatMap((text) => {
    const rest = text.startsWith(TARGET) ? text.slice(TARGET.length) : text.startsWith(SOURCE) ? text.slice(SOURCE.length) : null

    if (!both.has(rest)) return [text]
    return text.startsWith(TARGET) ? [`Neither class is ${rest.slice('is not '.length)}`] : []
  }))]
}

// Whether the game allows the refit and what one ship costs: { state, cost, reasons, missing }. 'legal' while the two classes pass at one yard or more, whatever that yard lacks and can be given, 'illegal' when they fail at every yard that refits, with the reasons shared by them all or else every reason. A yard that can never hold them, such as a small Light yard, says nothing either way.
const refitOfPair = (source, target, verdicts, components) => {
  const cost = refitTotal(source, target, components).total
  const none = { cost, reasons: [], missing: [] }

  if (valueOrNull(cost) === 0) return { ...none, state: 'illegal', reasons: ['A refit that costs nothing is not created'] }
  const yards = verdicts.filter(({ yard, grown }) => yard.type !== SHIPYARD_TYPE.REPAIR && ((growsInCapacity(yard.type) && !yard.shipBased) || !grown.yardBlockers.length)).map(({ grown }) => ({ grown, refusals: grown.blockers.filter((text) => !grown.yardBlockers.includes(text)) }))

  if (!yards.length) return { ...none, state: 'unknown', missing: ['a shipyard that refits and can hold both classes, to test them at', ...cost.inputs.missing] }
  if (isAvailable(cost) && yards.some(({ grown, refusals }) => !refusals.length && grown.state !== 'unknown' && grown.state !== 'unsupported')) return { ...none, state: 'legal' }
  const gaps = [...new Set(yards.filter(({ refusals }) => !refusals.length).flatMap(({ grown }) => grown.result.inputs.missing))]

  if (gaps.length || !isAvailable(cost)) return { ...none, state: 'unknown', missing: [...new Set([...cost.inputs.missing, ...gaps])] }
  // The yard with the fewest reasons comes first: another kind of yard adds its own to the ones that count.
  const all = [...new Set([...yards].sort((a, b) => a.refusals.length - b.refusals.length).flatMap(({ refusals }) => namingClasses(refusals)))]
  const shared = all.filter((text) => yards.every(({ refusals }) => namingClasses(refusals).includes(text)))

  return { ...none, state: 'illegal', reasons: shared.length ? shared : all }
}

// The parts the refit adds, as the counts of a class: what the colony's stock must hold of those the race has not researched. A refit takes nothing for a part the source already mounts.
const additionsOf = (source, target, components) => ({ counts: Object.fromEntries(classChanges(source, target, components).filter(({ added }) => added !== 0).map(({ id, added }) => [id, added])) })
const alienPart = (name, held, needed) => `The race has not researched ${name}: the colony holds ${held} of the ${needed} a ship needs`

// The yard that can first start the refit among those that take it: { state, yard, start, alternative, step, waits, busy, reasons, missing }. 'now' or 'dated' with `start` in days from now, 'undated' when no yard has a known day, 'blocked' when none can take it and 'none' without a shipyard. `step` is the kind of the first yard work the player has to order for it ('assign', 'retool', 'capacity', 'continual' or 'slipway'), null when the yard needs none, and the start then counts from an order given today. `waits` is whether a running upgrade has to make room for the source first, and `busy` whether the yard's activity has no known rules. `admission(yard)` is what the colony's stock lacks of the parts the refit adds, { blockers, missing }.
const yardOf = (chains, verdicts, source, { admission, modifiersOf }) => {
  const none = UNSET

  if (!chains.length) return { ...none, state: 'none' }
  const byYard = new Map(verdicts.map((verdict) => [verdict.yard.id, verdict]))
  const dated = []
  const undated = []
  const reasons = []
  const refuse = (yard, texts) => reasons.push(...namingClasses(texts).map((text) => ({ yard, text })))

  for (const { yard, best, alternatives, blockers } of chains) {
    const verdict = byYard.get(yard.id)
    const { today, grown, building } = verdict
    const refusals = refusalsOf(verdict)
    const noRoom = best && !GROWING.includes(best.key) ? noRoomFor(today) : []
    const waits = noRoom.length > 0 && (upgradedTo(yard) ?? 0) >= capacityFor(source)
    const parts = admission(yard)

    if (refusals.length || parts.blockers.length || (noRoom.length && !waits)) {
      refuse(yard, [...refusals, ...parts.blockers, ...(refusals.length || waits ? [] : noRoom)])
    } else if (grown.state === 'unknown' || grown.state === 'unsupported') {
      undated.push({ yard, missing: grown.result.inputs.missing })
    } else if (parts.missing.length) {
      undated.push({ yard, missing: parts.missing })
    } else if (grown.state === 'retool' && listsClass(building)) {
      // The yard builds the target as it is tooled, but the source fits only once it is tooled for the target. The chains date no such retool.
      undated.push({ yard, missing: ['when a retool the source class needs is done'] })
    } else if (best) {
      const step = best.steps.length ? best.steps[0].kind : null
      const start = waits ? combine({ rule: 'shipyardReadiness.start', parts: { 'the yard\'s first free slipway': best.start, 'the running capacity upgrade': roomFrom(yard, source, modifiersOf[yard.populationId]) }, compute: (days) => Math.max(...Object.values(days)), units: 'days' }) : best.start

      if (isAvailable(start)) dated.push({ ...none, state: start.value === 0 ? 'now' : 'dated', yard, start, alternative: best.key, step, waits })
      else undated.push({ yard, missing: start.inputs.missing })
    } else {
      const open = alternatives.find(({ state }) => state === 'undated')

      if (open) undated.push({ yard, missing: open.start.inputs.missing, busy: !isKnownActivity(yard.taskType) })
      else refuse(yard, blockers.map(({ text }) => text))
    }
  }

  // The chains come by their own start. One that waits for room may come after a later chain, and on the same day a yard with nothing to order comes first.
  if (dated.length) return dated.reduce((first, option) => (option.start.value < first.start.value || (option.start.value === first.start.value && first.step && !option.step) ? option : first))

  return undated.length ? { ...none, state: 'undated', ...undated[0] } : { ...none, state: 'blocked', reasons }
}

// What the batch waits for next, as { kind, item, more }: the first open step on the way to an order at a yard. `item` is the technology it is about and `more` how many others are open beside it. 'check' is a component state the save cannot tell, which comes before anything is ordered at a yard.
const nextOf = ({ issues, target, technology, components, refit, fleet, yard }) => {
  const step = (kind, open = []) => ({ kind, item: open[0] || null, more: Math.max(0, open.length - 1) })
  const inState = (...states) => components.open.filter(({ component }) => states.includes(component.state))
  const missing = inState('pending', 'development')
  const unknown = inState('unknown')

  if (issues.length) return step('review')
  if (technology.open.length) return step('technology', technology.open)
  if (missing.length) return step('component', missing)
  if (!target) return step('target')
  if (inState('designed').length) return step('fit', inState('designed'))
  if (refit.state !== 'legal' && !(yard.state === 'none' && refit.state === 'unknown')) return step('refit')
  if (fleet.now === 0) return step('ships')
  if (yard.state !== 'now' && !yard.step) return step('yard')
  if (unknown.length) return step('check', unknown)

  return step(yard.step ? 'yard' : 'order')
}

// Whose turn a batch is, from its states: 'act' for a step the player can take now, 'waiting' for one that comes by itself, 'blocked' for one that cannot come as things stand and 'unknown' for one the save does not settle. A technology that needs others first waits for them.
export const TURNS = Object.freeze(['act', 'waiting', 'blocked', 'unknown'])
const YARD_TURNS = { now: 'act', undated: 'unknown', blocked: 'blocked', none: 'blocked' }
const turnOf = ({ next: { kind, item }, refit, yard }) => {
  if (kind === 'technology') return item.status === UNRESOLVED ? 'unknown' : item.status === BLOCKED ? 'blocked' : (item.status === ACTIVE && !item.paused) || item.status === QUEUED || item.status === LOCKED ? 'waiting' : 'act'
  if (kind === 'component') return item.component.state === 'pending' ? 'act' : 'waiting'
  if (kind === 'refit') return refit.state === 'illegal' ? 'blocked' : 'unknown'
  if (kind === 'yard') return yard.step ? 'act' : YARD_TURNS[yard.state] || 'waiting'

  return kind === 'ships' ? 'blocked' : kind === 'check' ? 'unknown' : 'act'
}

// How far the research of a technology is, by its ID: a design the race holds as a prototype only is not researched, whatever its project says. `data` is loadBatchData's.
export const techStatusOf = ({ research, prototypes }, id) => {
  const { status } = research.info.get(id)

  return status === DONE && prototypes.has(id) ? (research.state.queued.has(id) ? QUEUED : PROTOTYPE) : status
}

// The states of the batches over one read of the save, as a function of an entry of `readBatches`: { items, technology, components, refit, yard, fleet, next, turn }. `data` is loadBatchData's, `shipCounts` loadShipCounts's, and the rest is what `classReadiness` takes. `items` are the technologies with { id, name, status, prototype (the race holds it as a prototype only), paused, missing (the names it needs first), component }. A class that is missing or changed in the save leaves its refit, yard and ship count unresolved. The yards are judged once for each pair of classes.
export const batchEvaluator = ({ data, shipCounts, yards, components, context, colonies, researched = null, modifiersOf, ...inputs }) => {
  const { research, prototypes } = data
  const chains = new Map()
  const pairs = new Map()

  const chainsOf = (target) => {
    // The stock of the parts is asked for the additions of each refit, not for a whole ship, so the chains take every part as held.
    if (!chains.has(target.id)) chains.set(target.id, classReadiness({ ...inputs, yards, components, context, colonies, modifiersOf, researched: Object.fromEntries(Object.keys(target.counts).map((id) => [id, 1])), shipClass: target }))

    return chains.get(target.id)
  }

  const pairOf = (source, target) => {
    const key = `${source.id}>${target.id}`

    if (!pairs.has(key)) {
      const verdicts = yards.map((yard) => {
        const grown = grownFor(yard, target)

        return { yard, today: yardEligibility(yard, target, 'refit', context, source), grown: yardEligibility(grown, target, 'refit', context, source), building: yardEligibility(grown, target, 'build', context) }
      })

      const added = additionsOf(source, target, components)
      const admission = ({ populationId }) => admissionOf({ shipClass: added, components, researched, stock: colonies[populationId]?.stock, hulls: 1, wording: alienPart })

      pairs.set(key, { refit: refitOfPair(source, target, verdicts, components), yard: yardOf(chainsOf(target), verdicts, source, { admission, modifiersOf }) })
    }

    return pairs.get(key)
  }

  const itemOf = ({ id, name, link }, target) => {
    const tech = research.graph.techs.get(id)

    if (link !== 'linked' || !tech) return { id, name, status: UNRESOLVED, prototype: false, paused: false, missing: [], component: null }
    const { status, missing } = research.info.get(id)

    return { id, name: tech.name, status: techStatusOf(data, id), prototype: prototypes.has(id), paused: status === ACTIVE && research.state.pausedProjects.has(id), missing: missing.map((need) => research.graph.techs.get(need).name), component: componentOf(tech, target, data) }
  }

  const classIn = (part) => (part && part.link === 'linked' ? context.classesById[part.id] || null : null)

  return ({ techs, source: from, target: to, ships, issues }) => {
    const source = classIn(from)
    const target = classIn(to)
    const items = techs.map((tech) => itemOf(tech, target))
    const technology = technologyOf(items, researchWorksheet(research, techs))
    const { refit, yard } = !to ? { refit: UNSET, yard: UNSET } : source && target ? pairOf(source, target) : { refit: { ...UNSET, state: UNRESOLVED }, yard: { ...UNSET, state: UNRESOLVED } }
    const now = source ? shipCounts[source.id] || 0 : null
    const states = { items, technology, components: componentsOf(items), refit, yard, fleet: { wanted: ships, now, short: now !== null && ships > now } }

    const next = nextOf({ ...states, issues, target: to })

    return { ...states, next, turn: turnOf({ ...states, next }) }
  }
}
