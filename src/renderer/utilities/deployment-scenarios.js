// The Deployment Planner's local records: what flies, where to or for how long, at which share of its top speed, how it comes back, and the limits it must keep. A record holds inputs only, so every figure is worked out again from the save that is open. The save itself is never written.
//
// The fleet, class or class plan and the places a mission names are links. In another save, or after a rewind, a link reads as missing or changed and is never pointed at something else. `names` is what they were called when the record was kept, so that one that is gone can still be named. The records are of the branch, because a rewound game gives the same IDs to other fleets and classes.
//
// An alternative of a class plan has no ID, so it is known by its name. An edit under the same name is followed, and so is a move to another place in the plan (`alternativeOf`). Any other change is reported, as is a name that several alternatives share, because then nothing tells which of them was meant.

import { DEPLOYMENT_ALTERNATIVES, queryPlace } from './deep-links'
import { loadClasses } from './design-data'
import { NOTE_TARGETS } from './economy-notes'
import { failure, mayWrite } from './history-milestones'

export const DEPLOYMENT_KIND = 'planner.deployment'
export const DEPLOYMENT_NAME_LENGTH = 80

const KEYS = ['name', 'subject', 'cruise', 'from', 'to', 'days', 'returnTo', 'limits', 'state', 'names']
const SUBJECT_KEYS = { fleet: ['type', 'id'], class: ['type', 'id'], plan: ['type', 'uuid', 'alternative'] }
const LIMIT_KEYS = ['fuelReserve', 'supplyReserve', 'deploymentShare']
const STATE_KEYS = ['clockYears', 'deploymentMonths', 'fuelShare', 'supplyShare']
const NAME_KEYS = ['subject', 'alternative', 'from', 'to', 'returnTo']
const PLACE_KEYS = ['from', 'to', 'returnTo']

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

// What is wrong with a payload { name, subject, cruise, from, to, days, returnTo, limits, state, names }, as texts; none when a record can keep it.
export const deploymentProblems = (payload) => {
  if (!hasKeys(payload, KEYS)) return ['Provide the fields of a deployment only.']
  const { name, subject, cruise, from, to, days, returnTo, limits, state, names } = payload
  const problems = []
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
  if (!hasKeys(names, NAME_KEYS) || NAME_KEYS.some((key) => names[key] !== null && typeof names[key] !== 'string')) problems.push('Provide the names of what the mission is about.')

  return problems
}

// ---- Links -------------------------------------------------------------------------------------------------------------

// The game keeps 15 digits of a figure when it saves a design again. Nine tell two designs apart without the last ones deciding.
const steady = (value) => (typeof value === 'number' ? Number(value.toPrecision(9)) : value)

const FINGERPRINTS = {
  fleet: NOTE_TARGETS.fleet.fingerprint,
  class: ({ sizeHS, cost, crew, enginePower, fuel }) => JSON.stringify(['class', ...[sizeHS, cost, crew, enginePower, fuel].map(steady)]),
  plan: ({ name, shared }) => JSON.stringify(['alternative', name, ...(shared ? ['shared'] : [])]),
  // A fleet or colony is the same place while it is the same fleet or colony, wherever the fleet is now. Any other place is known by its system.
  place: ({ SystemID, object }) => JSON.stringify(['place', object ? NOTE_TARGETS[object.type].fingerprint(object) : SystemID]),
}

// The alternative a deployment kept as `kept` at `position` (from 1) is of a plan now: { position, name, shared }, or null when neither the name nor the position is there. The one alternative with the name comes first. When several share it, the one at the position is taken if it is among them, else the first, and `shared` says so. When none has it, the one at the position is given under its own name, which no longer matches.
const alternativeOf = (entry, position, kept) => {
  const names = entry.payload.alternatives.map(({ name }) => name)
  const there = names[position - 1]
  const matches = names.filter((name) => name === kept).length

  if (!matches) return there === undefined ? null : { position, name: there, shared: false }

  return { position: there === kept && matches > 1 ? position : names.indexOf(kept) + 1, name: kept, shared: matches > 1 }
}

const PLAN_ID = /^(.*)#(\d+)$/
const nameOfFingerprint = (fingerprint) => JSON.parse(fingerprint)[1]
const idOf = (subject) => (subject.type === 'plan' ? `${subject.uuid}#${subject.alternative}` : subject.id)
const placesOf = (payload) => [...new Set(PLACE_KEYS.map((key) => payload[key]).filter(isPlace))]
const linkIdsOf = (payload) => [{ type: payload.subject.type, id: idOf(payload.subject) }, ...placesOf(payload).map((id) => ({ type: 'place', id }))]
// The object a link is of now. The link of a plan names its record and the position of its alternative, and one that is kept already has the alternative's name in its fingerprint.
const objectOf = (objects, { type, id, fingerprint }) => {
  if (type !== 'plan') return objects[type].get(id) || null
  const [, uuid, position] = PLAN_ID.exec(id)
  const entry = objects.plan.get(uuid)

  return entry ? alternativeOf(entry, Number(position), fingerprint ? nameOfFingerprint(fingerprint) : entry.payload.alternatives[position - 1]?.name) : null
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

const planIssue = ({ subject, alternative }, { status, current }) => {
  if (status === 'missing') return `The alternative ${alternative} of the class plan ${subject} is no longer saved.`
  const now = nameOfFingerprint(current)

  return now === alternative ? `Several alternatives of ${subject} are called ${alternative}, so the one meant cannot be told.` : `${subject} no longer has the alternative ${alternative}. ${now} is in its place.`
}

const issueOf = (names, payload) => ({ type, id, status, current }) => {
  if (type === 'plan') return { type, id, name: names.alternative, status, text: planIssue(names, { status, current }) }
  const name = (type === 'place' ? names[PLACE_KEYS.find((key) => payload[key] === id)] : names.subject) || `${type} ${id}`
  const text = status === 'missing' ? `${name} is not ${WORDS[type]} in this save.` : type === 'class' ? `${name} has changed since the deployment was saved.` : `Another ${type} has the ID of ${name} in this save.`

  return { type, id, name, status, text }
}

const UNREADABLE = ['newer-schema', 'no-adapter', 'invalid-payload']

// The records of the race on the branch: { entries, notes, error }. `objects` is that of `loadDeploymentObjects`, or null while it is not read, which leaves the links unchecked. An entry is { uuid, name, payload, subject, revision, ahead, gameTime, links, checked, issues }. `subject` is what to fly: the payload's own, with the position its alternative has now. `issues` names the links that are missing or changed in this save. A record this version cannot read is a note.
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
    entries: readable.map(({ record, payload, status, links }) => ({ uuid: record.uuid, name: payload.name, payload, subject: subjectOf(payload, links), revision: record.revision, ahead: status === 'ahead', gameTime: record.base.gameTime, links, checked: links.every((link) => link.status !== 'unknown'), issues: links.filter((link) => link.status === 'missing' || link.status === 'changed').map(issueOf(payload.names, payload)) })),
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
// A link of `entry` that the edit still names keeps its fingerprint and name, so one that is missing or changed stays reported after a save. The link of a plan is kept only while the edit flies the alternative the entry was read with (`entry.subject`); another one is linked under its own name. `accept` takes the objects of this save instead. A fleet, class, plan or place that is neither in this save nor carried is refused.
export const saveDeployment = async (repository, scope, objects, { entry = null, payload, accept = false, overwrite = false }) => {
  const draft = { ...payload, names: { subject: null, alternative: null, from: null, to: null, returnTo: null } }
  const problems = deploymentProblems(draft)

  if (problems.length) return refused('invalid-deployment', problems.join(' '))
  const links = []
  const names = new Map()
  const unknown = []

  for (const { type, id } of linkIdsOf(draft)) {
    const same = type === 'plan' ? ({ type: linked }) => linked === type && id === idOf(entry.subject) : (link) => link.type === type && link.id === id
    const kept = accept || !entry ? null : entry.links.find(same)
    const object = objectOf(objects, { type, id })

    if (kept) {
      const { payload: before } = entry
      const slot = type === 'place' ? PLACE_KEYS.find((key) => before[key] === id) : 'subject'

      names.set(id, before.names[type === 'plan' ? 'alternative' : slot])
      links.push({ type, id, fingerprint: kept.fingerprint })
    } else if (object) {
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
  const patch = { payload: JSON.parse(JSON.stringify({ ...draft, names: { ...called, ...Object.fromEntries(PLACE_KEYS.map((key) => [key, names.get(draft[key]) ?? null])) } })), links }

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
