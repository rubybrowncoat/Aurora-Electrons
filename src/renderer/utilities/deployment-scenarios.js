// The Deployment Planner's local records: what flies, where to or for how long, at which share of its top speed, how it comes back, and the limits it must keep. A record holds inputs only, so every figure is worked out again from the save that is open. The save itself is never written.
//
// The fleet, class or class plan and the places a mission names are links. In another save, or after a rewind, a link reads as missing or changed and is never pointed at something else. `names` is what they were called when the record was kept, so that one that is gone can still be named. The records are of the branch, because a rewound game gives the same IDs to other fleets and classes.
//
// An alternative of a class plan has no ID, so it is known by its name. An edit under the same name is followed, and so is a move to another place in the plan (`alternativeNamed` of class-plans.js). Any other change is reported, as is a name that several alternatives share, because then nothing tells which of them was meant.

import { alternativeNamed } from './class-plans'
import { DEPLOYMENT_ALTERNATIVES, queryPlace } from './deep-links'
import { loadClasses } from './design-data'
import { NOTE_TARGETS } from './economy-notes'
import { failure, mayWrite } from './history-milestones'

export const DEPLOYMENT_KIND = 'planner.deployment'
export const DEPLOYMENT_NAME_LENGTH = 80
export const DEPLOYMENT_STOPS = 20
// What a fleet can be ordered to do at a stop (utilities/deployment-stops.js). Shore leave and upkeep come with the place and are no order.
export const STOP_ORDERS = Object.freeze(['refuel', 'resupply', 'overhaul'])

const KEYS = ['name', 'subject', 'cruise', 'from', 'to', 'days', 'returnTo', 'limits', 'state', 'names']
const SUBJECT_KEYS = { fleet: ['type', 'id'], class: ['type', 'id'], plan: ['type', 'uuid', 'alternative'] }
const LIMIT_KEYS = ['fuelReserve', 'supplyReserve', 'deploymentShare']
const STATE_KEYS = ['clockYears', 'deploymentMonths', 'fuelShare', 'supplyShare']
const NAME_KEYS = ['subject', 'alternative', 'from', 'to', 'returnTo']
const PLACE_KEYS = ['from', 'to', 'returnTo']
const STOP_KEYS = ['place', 'phase', 'orders', 'days', 'rest']

const isObject = (value) => value !== null && typeof value === 'object' && !Array.isArray(value)
const hasKeys = (value, keys) => isObject(value) && Object.keys(value).length === keys.length && keys.every((key) => Object.hasOwn(value, key))
const isId = (value) => Number.isSafeInteger(value) && value > 0
const isAmount = (value) => Number.isFinite(value) && value >= 0
const isShare = (value) => isAmount(value) && value <= 1
const isPlace = (value) => {
  const found = typeof value === 'string' ? queryPlace(value) : null

  return found !== null && value === `${found.kind}:${found.id}`
}

const subjectOk = (subject) => {
  if (!isObject(subject) || !Object.hasOwn(SUBJECT_KEYS, subject.type) || !hasKeys(subject, SUBJECT_KEYS[subject.type])) return false

  return subject.type === 'plan' ? typeof subject.uuid === 'string' && subject.uuid !== '' && isId(subject.alternative) && subject.alternative <= DEPLOYMENT_ALTERNATIVES : isId(subject.id)
}

const stopOk = (stop) => hasKeys(stop, STOP_KEYS) && isPlace(stop.place) && ['out', 'back'].includes(stop.phase) && Array.isArray(stop.orders) && new Set(stop.orders).size === stop.orders.length && stop.orders.every((key) => STOP_ORDERS.includes(key)) && (stop.days === null || (isAmount(stop.days) && stop.days > 0)) && typeof stop.rest === 'boolean'

// What is wrong with the stops of a mission, as texts. A record made before missions had stops has no list.
const stopProblems = (stops, to, names) => {
  if (stops === undefined) return []
  if (!Array.isArray(stops) || stops.length > DEPLOYMENT_STOPS || !stops.every(stopOk)) return [`Give each of at most ${DEPLOYMENT_STOPS} stops a place, its orders and a stay above 0 days or none.`]

  return [
    ...(stops.length && to === null ? ['A mission with stops needs a destination.'] : []),
    ...(stops.some(({ orders, days, rest }) => !orders.length && days === null && !rest) ? ['Give every stop an order, its days, or a stay until the crews are rested.'] : []),
    ...(isObject(names) && Array.isArray(names.stops) && names.stops.length === stops.length && names.stops.every((name) => name === null || typeof name === 'string') ? [] : ['Provide the names of the stops.']),
  ]
}

// What is wrong with a payload { name, subject, cruise, from, to, days, returnTo, limits, state, names } with or without `stops` [{ place, phase, orders, days, rest }], as texts; none when a record can keep it.
export const deploymentProblems = (payload) => {
  const listed = isObject(payload) && Object.hasOwn(payload, 'stops') ? ['stops'] : []

  if (!hasKeys(payload, [...KEYS, ...listed])) return ['Provide the fields of a deployment only.']
  const { name, subject, cruise, from, to, days, returnTo, limits, state, names, stops } = payload
  const problems = stopProblems(stops, to, names)
  const own = isObject(subject) && subject.type !== 'fleet'

  if (typeof name !== 'string' || !name.trim() || name.length > DEPLOYMENT_NAME_LENGTH) problems.push(`Enter a name of 1 to ${DEPLOYMENT_NAME_LENGTH} characters.`)
  if (!subjectOk(subject)) problems.push('Select a fleet, a class or an alternative of a saved class plan.')
  if (!isShare(cruise) || cruise === 0) problems.push('Enter a cruise share above 0 and up to 100%.')
  if (from !== null && !(own && isPlace(from))) problems.push(own ? 'Select where the mission starts.' : 'A fleet starts where it is.')
  if (to !== null && !isPlace(to)) problems.push('Select a destination.')
  if (days !== null && !(isAmount(days) && days > 0)) problems.push('Enter a duration above 0 days.')
  if (to !== null && days !== null) problems.push('Select a destination or a duration, not both.')
  if (returnTo !== 'none' && returnTo !== 'origin' && !(isPlace(returnTo) && days === null)) problems.push(days === null ? 'Select how the mission returns.' : 'A mission of a set duration returns to its start or not at all.')
  if (!hasKeys(limits, LIMIT_KEYS) || !isShare(limits.fuelReserve) || !isShare(limits.supplyReserve) || !isAmount(limits.deploymentShare) || limits.deploymentShare === 0) problems.push('Enter reserves from 0 to 100% and a deployment limit above 0%.')
  if (state !== null && !(own && hasKeys(state, STATE_KEYS) && STATE_KEYS.every((key) => state[key] === null || (key.endsWith('Share') ? isShare(state[key]) : isAmount(state[key]))))) problems.push(own ? 'Enter a clock and deployment of 0 or more, and stocks from 0 to 100%.' : 'The clocks and stocks of a fleet come from the save.')
  if (!hasKeys(names, [...NAME_KEYS, ...listed]) || NAME_KEYS.some((key) => names[key] !== null && typeof names[key] !== 'string')) problems.push('Provide the names of what the mission is about.')

  return problems
}

// ---- Links -------------------------------------------------------------------------------------------------------------

// The game keeps 15 digits of a figure when it saves a design again. Nine tell two designs apart without the last ones deciding.
const steady = (value) => (typeof value === 'number' ? Number(value.toPrecision(9)) : value)

const FINGERPRINTS = {
  fleet: NOTE_TARGETS.fleet.fingerprint,
  class: ({ sizeHS, cost, crew, enginePower, fuel }) => JSON.stringify(['class', ...[sizeHS, cost, crew, enginePower, fuel].map(steady)]),
  plan: ({ name, shared, ahead }) => JSON.stringify(['alternative', name, ...(ahead ? ['ahead'] : shared ? ['shared'] : [])]),
  // A fleet or colony is the same place while it is the same fleet or colony, wherever the fleet is now. A contact moves too, and only its ID is its own. Any other place is known by its system.
  place: ({ kind, SystemID, object }) => JSON.stringify(['place', object ? NOTE_TARGETS[object.type].fingerprint(object) : kind === 'contact' ? kind : SystemID]),
}

const PLAN_ID = /^(.*)#(\d+)$/
const nameOfFingerprint = (fingerprint) => JSON.parse(fingerprint)[1]
const idOf = (subject) => (subject.type === 'plan' ? `${subject.uuid}#${subject.alternative}` : subject.id)
const stopsOf = (payload) => payload.stops || []
const placesOf = (payload) => [...new Set([...PLACE_KEYS.map((key) => payload[key]).filter(isPlace), ...stopsOf(payload).map((stop) => stop.place)])]
// What the place with the key `id` was called when the payload was kept.
const placeNameOf = (payload, id) => {
  const slot = PLACE_KEYS.find((key) => payload[key] === id)

  return slot ? payload.names[slot] : payload.names.stops[stopsOf(payload).findIndex((stop) => stop.place === id)]
}
const linkIdsOf = (payload) => [{ type: payload.subject.type, id: idOf(payload.subject) }, ...placesOf(payload).map((id) => ({ type: 'place', id }))]
// The object a link is of now. The link of a plan names its record and the position of its alternative, and one that is kept already has the alternative's name in its fingerprint.
const objectOf = (objects, { type, id, fingerprint }) => {
  if (type !== 'plan') return objects[type].get(id) || null
  const [, uuid, position] = PLAN_ID.exec(id)
  const entry = objects.plan.get(uuid)
  const found = entry ? alternativeNamed(entry.payload.alternatives, Number(position), fingerprint ? nameOfFingerprint(fingerprint) : entry.payload.alternatives[position - 1]?.name) : null

  return found ? (entry.ahead ? { ...found, ahead: true } : found) : null
}

const registered = new WeakSet()

// Registers the adapter with a repository's `registerAdapter`, once per function.
export const registerDeployments = (register) => {
  if (registered.has(register)) return
  register({ kind: DEPLOYMENT_KIND, schema: 1, validate: deploymentProblems, fingerprint: (type, row) => FINGERPRINTS[type](row), resolve: (links, { objects }) => links.map((link) => objectOf(objects, link)) })
  registered.add(register)
}

// What the links are checked against: { fleet, class, plan, place }, each a Map by ID. `planEntries` are the entries of readClassPlans and `places` every place the page offers or has looked up. One that is a fleet or colony carries its row as `object`, and is left out when the race has none with the ID.
export const loadDeploymentObjects = async (database, scope, { planEntries, places }) => {
  const rowsOf = async (type) => {
    const [rows] = await database.query(NOTE_TARGETS[type].sql, { replacements: { GameID: scope.GameID, RaceID: scope.RaceID } })

    return new Map(rows.map((source) => NOTE_TARGETS[type].row(source)).map((row) => [row.id, row]))
  }
  const [fleet, colony, classes] = await Promise.all([rowsOf('fleet'), rowsOf('colony'), loadClasses(database, scope)])
  const own = { fleet, colony }
  const placed = (item) => {
    const { kind, id } = queryPlace(item.key)

    if (!own[kind]) return [item]
    const object = own[kind].get(id)

    return object ? [{ ...item, object }] : []
  }

  return Object.freeze({
    fleet,
    class: new Map(classes.map((shipClass) => [shipClass.id, shipClass])),
    plan: new Map(planEntries.map((entry) => [entry.uuid, entry])),
    place: new Map(places.filter(({ unavailable }) => !unavailable).flatMap(placed).map((item) => [item.key, item])),
  })
}

const WORDS = { fleet: 'a fleet of the race', class: 'a class of the race', place: 'a place the race knows' }

const reasonOfPlan = ({ status, current }) => {
  if (status === 'missing') return 'missing'
  const tag = JSON.parse(current)[2]

  return tag === 'ahead' ? 'ahead' : tag === 'shared' ? 'shared' : 'renamed'
}

const planIssue = ({ subject, alternative }, { status, current }) => {
  const reason = reasonOfPlan({ status, current })

  if (reason === 'missing') return `The alternative ${alternative} of the class plan ${subject} is no longer saved.`
  if (reason === 'ahead') return `The class plan ${subject} was saved at a later game time than this save.`
  const now = nameOfFingerprint(current)

  return reason === 'shared' ? `Several alternatives of ${subject} are called ${alternative}, so the one meant cannot be told.` : `${subject} no longer has the alternative ${alternative}. ${now} is in its place.`
}

const issueOf = (names, payload) => ({ type, id, status, current }) => {
  if (type === 'plan') return { type, id, name: names.alternative, status, reason: reasonOfPlan({ status, current }), text: planIssue(names, { status, current }) }
  const name = (type === 'place' ? placeNameOf(payload, id) : names.subject) || `${type} ${id}`
  const text = status === 'missing' ? `${name} is not ${WORDS[type]} in this save.` : type === 'class' ? `${name} has changed since the deployment was saved.` : `Another ${type} has the ID of ${name} in this save.`

  return { type, id, name, status, text }
}

const UNREADABLE = ['newer-schema', 'no-adapter', 'invalid-payload']

// The records of the race on the branch: { entries, notes, error }. `objects` is that of `loadDeploymentObjects`, or null while it is not read, which leaves the links unchecked. An entry is { uuid, name, payload, stops, subject, revision, ahead, gameTime, links, checked, issues }. `stops` is that of the payload, none for a record without them. `subject` is what to fly: the payload's own, with the position its alternative has now. `issues` names the links that are missing or changed in this save. A record this version cannot read is a note.
export const readDeployments = (repository, scope, objects) => {
  if (!repository || !scope) return { entries: [], notes: [], error: null }
  let listed

  try {
    listed = repository.list(scope, { kind: DEPLOYMENT_KIND, context: objects && { objects } })
  } catch (error) {
    if (error.name !== 'RecordsRefused') throw error
    return { entries: [], notes: [], error: error.message }
  }

  const subjectOf = ({ subject }, links) => {
    const link = subject.type === 'plan' && objects ? links.find(({ type }) => type === 'plan') : null
    const found = link ? objectOf(objects, link) : null

    return found ? { ...subject, alternative: found.position } : subject
  }
  const readable = listed.filter(({ flags }) => !flags.some((flag) => UNREADABLE.includes(flag)))

  return {
    entries: readable.map(({ record, payload, status, links }) => ({ uuid: record.uuid, name: payload.name, payload, stops: stopsOf(payload), subject: subjectOf(payload, links), revision: record.revision, ahead: status === 'ahead', gameTime: record.base.gameTime, links, checked: links.every((link) => link.status !== 'unknown'), issues: links.filter((link) => link.status === 'missing' || link.status === 'changed').map(issueOf(payload.names, payload)) })),
    notes: listed.length > readable.length ? ['A saved deployment has a format this version cannot read.'] : [],
    error: null,
  }
}

const refused = (code, message) => ({ ok: false, code, message })

const write = async (repository, scope, action) => {
  const allowed = await mayWrite(repository, scope, 'deployment')

  if (!allowed.ok) return allowed

  try {
    return { ok: true, record: action() }
  } catch (error) {
    if (error.name === 'RevisionConflict') return { ...refused(error.code, 'The saved deployment has changed since it was opened.'), stored: error.stored.payload, revision: error.stored.revision }
    if (error.name === 'RecordsRefused') return failure(error)
    throw error
  }
}

// Keeps a payload without its `names`, which are read from `objects`: a new record without `entry`, else an edit over the revision the entry was read at. Answers { ok: true, record } or { ok: false, code, message }; 'revision-conflict' adds the `stored` payload and its `revision`, and nothing is written unless `overwrite` is set.
// A link of `entry` that the edit still names keeps its fingerprint and name, so one that is missing or changed stays reported after a save. The link of a plan is kept only while the edit flies the alternative the entry was read with (`entry.subject`); another one is linked under its own name. `accept` takes the objects of this save instead, and `acceptPlan` rebinds only the plan link. A fleet, class, plan or place that is neither in this save nor carried is refused, as is a new link to a class plan saved at a later game time.
export const saveDeployment = async (repository, scope, objects, { entry = null, payload, alternativeName = null, accept = false, acceptPlan = false, overwrite = false }) => {
  const draft = { ...payload, names: { subject: null, alternative: null, from: null, to: null, returnTo: null, ...(payload.stops ? { stops: payload.stops.map(() => null) } : {}) } }
  const problems = deploymentProblems(draft)

  if (problems.length) return refused('invalid-deployment', problems.join(' '))
  const links = []
  const names = new Map()
  const unknown = []

  for (const { type, id } of linkIdsOf(draft)) {
    const same = type === 'plan' ? ({ type: linked }) => linked === type && id === idOf(entry.subject) : (link) => link.type === type && link.id === id
    const kept = accept || (type === 'plan' && acceptPlan) || !entry ? null : entry.links.find(same)
    const object = objectOf(objects, { type, id })

    if (kept) {
      const { payload: before } = entry

      names.set(id, type === 'place' ? placeNameOf(before, id) : before.names[type === 'plan' ? 'alternative' : 'subject'])
      links.push({ type, id, fingerprint: kept.fingerprint })
    } else if (object && !object.ahead) {
      if (type === 'plan' && alternativeName !== null && (object.name !== alternativeName || object.shared)) return refused('unresolved-plan', 'The class alternative has changed or its name is shared. Select an alternative with a unique name before saving.')
      names.set(id, object.name)
      // A shared name is kept as the plain one, so that the record reports it whenever it is read.
      links.push({ type, id, fingerprint: FINGERPRINTS[type](type === 'plan' ? { name: object.name } : object) })
    } else {
      unknown.push(`${type} ${id}`)
    }
  }

  if (unknown.length) return refused('unknown-part', `The deployment names what this save does not hold: ${unknown.join(', ')}.`)
  const own = names.get(idOf(draft.subject))
  const called = draft.subject.type === 'plan' ? { subject: objects.plan.get(draft.subject.uuid)?.name ?? entry.payload.names.subject, alternative: own } : { subject: own, alternative: null }
  // The page can go on editing while write access is granted.
  const patch = { payload: JSON.parse(JSON.stringify({ ...draft, names: { ...called, ...Object.fromEntries(PLACE_KEYS.map((key) => [key, names.get(draft[key]) ?? null])), ...(draft.stops ? { stops: draft.stops.map((stop) => names.get(stop.place) ?? null) } : {}) } })), links }

  return write(repository, scope, () => {
    if (!entry) return repository.create(scope, { kind: DEPLOYMENT_KIND, policy: 'branch', ...patch })

    try {
      return repository.update(scope, entry.uuid, entry.revision, patch)
    } catch (error) {
      if (!overwrite || error.name !== 'RevisionConflict') throw error
      return repository.reconcile(scope, error, patch)
    }
  })
}

// Brings a record saved at a later game time to the open save. Its inputs and links stay as they were.
export const moveDeployment = (repository, scope, { uuid, revision }) => write(repository, scope, () => repository.update(scope, uuid, revision, { rebase: true }))

export const deleteDeployment = (repository, scope, { uuid, revision }) => write(repository, scope, () => repository.delete(scope, uuid, revision))
