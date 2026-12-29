// The Class Planner's local records: a base class (or a blank hull) and one to three plans of it, each in the shape of class-plan.js, with the roster of craft they are to carry (bay-packing.js) where there is one. A record holds inputs only, so every figure is worked out again from the save that is open. The save itself is never written.
//
// The base class, the classes on the roster and every component the plans name are links fingerprinted by name and figures. In another save, or after a rewind, a link reads as missing or changed and is never pointed at something else. The records are of the branch, because a rewound game gives the same IDs to other designs.

import { rosterProblems } from './bay-packing'
import { planProblems } from './class-plan'
import { COMPONENT_TYPES, componentTypeLabel } from './design-data'

export const CLASS_PLAN_KIND = 'planner.classPlan'
export const MAX_PLANS = 3
export const PLAN_NAME_LENGTH = 80

const CLASS_LINK = 'class'
const COMPONENT_LINK = 'component'

const isObject = (value) => value !== null && typeof value === 'object' && !Array.isArray(value)
const isId = (value) => Number.isInteger(value) && value > 0

// What is wrong with a payload { name, baseId, alternatives, roster? }, as texts; none when a record can keep it. A plan without craft has no `roster`, like every one saved before it could have them.
export const classPlanProblems = (payload) => {
  if (!isObject(payload)) return ['Provide a class plan.']
  const { name, baseId, alternatives, roster } = payload
  const problems = []

  if (typeof name !== 'string' || !name.trim() || name.length > PLAN_NAME_LENGTH) problems.push(`Enter a name of 1 to ${PLAN_NAME_LENGTH} characters.`)
  if (baseId !== null && !isId(baseId)) problems.push('Select a base class or a blank hull.')

  if (!Array.isArray(alternatives) || !alternatives.length || alternatives.length > MAX_PLANS) {
    problems.push(`Provide 1 to ${MAX_PLANS} alternatives.`)
  } else {
    alternatives.forEach((plan, index) => {
      problems.push(...planProblems(plan).map((problem) => `Alternative ${index + 1}: ${problem}`))
      if (isObject(plan) && plan.baseId !== baseId) problems.push(`Alternative ${index + 1} starts from another base than the record.`)
    })
    if (roster !== undefined) problems.push(...rosterProblems(roster, alternatives.length))
  }

  return problems
}

// The game keeps 15 digits of a figure when it saves a design again, so 341.9048462013568 comes back as 341.904846201357. Nine digits tell two designs apart without the last ones deciding.
const steady = (value) => (typeof value === 'number' ? Number(value.toPrecision(9)) : value)

// The name comes first, so that a link whose object is gone can still be named. A typed figure of 0 or none is left out: a figure the app learns to read later then changes only the components that carry it.
const fingerprintOf = (type, object) => {
  if (type === CLASS_LINK) return JSON.stringify([object.name, ...[object.sizeHS, object.cost, object.crew, object.plannedDeployment, object.armourThickness].map(steady), object.entries.map(({ componentId, count }) => `${componentId}x${steady(count)}`).sort()])

  return JSON.stringify([object.name, object.type.id, ...[object.size.value, object.cost, object.crew, object.powerDemand, object.htk].map(steady), Object.entries(object.quantities).filter(([, value]) => value).map(([key, value]) => `${key}:${steady(value)}`).sort()])
}

// The alternative that was called `kept` at `position` (from 1) among those a plan has now: { position, name, shared }, or null when neither the name nor the position is there. An alternative has no ID, so its name tells it. The one alternative with the name comes first. When several share it, the one at the position is taken if it is among them, else the first, and `shared` says so. When none has it, the one at the position is given under its own name, which no longer matches.
export const alternativeNamed = (alternatives, position, kept) => {
  const names = alternatives.map(({ name }) => name)
  const there = names[position - 1]
  const matches = names.filter((name) => name === kept).length

  if (!matches) return there === undefined ? null : { position, name: there, shared: false }

  return { position: there === kept && matches > 1 ? position : names.indexOf(kept) + 1, name: kept, shared: matches > 1 }
}

const objectOf = (context, type, id) => (type === CLASS_LINK ? context.classById : context.components).get(id) || null

const registered = new WeakSet()

// Registers the adapter with a repository's `registerAdapter`, once per function.
export const registerClassPlans = (register) => {
  if (registered.has(register)) return
  register({ kind: CLASS_PLAN_KIND, schema: 1, validate: classPlanProblems, fingerprint: fingerprintOf, resolve: (links, { plan }) => links.map(({ type, id }) => objectOf(plan, type, id)) })
  registered.add(register)
}

const readFingerprint = (fingerprint) => {
  try {
    const read = JSON.parse(fingerprint)

    return Array.isArray(read) ? read : null
  } catch (error) {
    return null
  }
}

const nameIn = (read) => (read ? String(read[0]) : null)

const CLASS_FIGURES = [[1, 'size', 'HS'], [2, 'cost', 'BP'], [3, 'crew', ''], [4, 'deployment', 'months'], [5, 'armour layers', '']]
const COMPONENT_FIGURES = [[2, 'size', 'HS'], [3, 'cost', 'BP'], [4, 'crew', ''], [5, 'power per shot', ''], [6, 'HTK', '']]

// What two fingerprints of one object tell apart, as "size 40 to 45 HS, cost 300 to 320 BP", empty when neither can be read.
const changesOf = (type, before, after) => {
  if (!before || !after) return ''
  const isClass = type === CLASS_LINK
  const told = (label, from, to, unit) => `${label} ${from ?? 'unknown'} to ${to ?? 'unknown'}${unit ? ` ${unit}` : ''}`
  const changes = (isClass ? CLASS_FIGURES : COMPONENT_FIGURES).filter(([at]) => before[at] !== after[at]).map(([at, label, unit]) => told(label, before[at], after[at], unit))

  if (isClass) return [...changes, ...(JSON.stringify(before[6]) === JSON.stringify(after[6]) ? [] : ['fittings'])].join(', ')
  if (before[1] !== after[1]) return [`type ${[before[1], after[1]].map((id) => (COMPONENT_TYPES[id] ? componentTypeLabel(COMPONENT_TYPES[id].key).toLowerCase() : 'unknown')).join(' to ')}`, ...changes].join(', ')
  const quantities = (read) => Object.fromEntries((read[7] || []).map((item) => item.split(':')))
  const [from, to] = [quantities(before), quantities(after)]
  const known = COMPONENT_TYPES[after[1]] ? COMPONENT_TYPES[after[1]].quantities : []

  return [...changes, ...[...new Set([...Object.keys(from), ...Object.keys(to)])].filter((key) => from[key] !== to[key]).map((key) => {
    const { label, units } = known.find(({ name }) => name === key) || { label: key, units: '' }

    return told(label, from[key] ?? 0, to[key] ?? 0, units)
  })].join(', ')
}

// The links of a record that the open save does not bear out, with the name the object had when the record was saved.
const issueOf = ({ type, id, status, fingerprint, current }) => {
  const isClass = type === CLASS_LINK
  const before = readFingerprint(fingerprint)
  const after = status === 'changed' ? readFingerprint(current) : null
  const name = nameIn(before) || `${isClass ? 'Class' : 'Component'} ${id}`
  const now = nameIn(after)
  const changes = changesOf(type, before, after)
  const told = changes ? `: ${changes}.` : '.'
  const text = status === 'missing' ? `${name} is not ${isClass ? 'a class of the race' : 'researched or fitted to a class'} in this save.` : now === name ? `${name} has changed since the plan was saved${told}` : `${name} has been replaced by ${now} under the same ID${told}`

  return { type, id, name, status, text }
}

const UNREADABLE = ['newer-schema', 'no-adapter', 'invalid-payload']

// The records of the race on the branch: { entries, notes, error }. `context` is the plan context of the open save (loadPlanContext). An entry is { uuid, name, payload, revision, ahead, gameTime, links, issues }, where `issues` names the classes and components that are missing or changed in this save. A record this version cannot read is a note.
export const readClassPlans = (repository, scope, context) => {
  if (!repository || !scope || !context) return { entries: [], notes: [], error: null }
  let listed

  try {
    listed = repository.list(scope, { kind: CLASS_PLAN_KIND, context: { plan: context } })
  } catch (error) {
    if (error.name !== 'RecordsRefused') throw error
    return { entries: [], notes: [], error: error.message }
  }

  const entries = []
  const notes = []

  for (const { record, payload, status, flags, links } of listed) {
    if (flags.some((flag) => UNREADABLE.includes(flag))) notes.push('A saved class plan has a format this version cannot read.')
    else entries.push({ uuid: record.uuid, name: payload.name, payload, revision: record.revision, ahead: status === 'ahead', gameTime: record.base.gameTime, links, issues: links.filter((link) => link.status === 'missing' || link.status === 'changed').map(issueOf) })
  }

  return { entries, notes, error: null }
}

const refused = (code, message) => ({ ok: false, code, message })

// Runs one write once this window may make it. A refusal of the repository is an answer { ok: false, code, message }, never a throw.
const write = async (repository, scope, action) => {
  if (!repository) return refused('no-repository', 'The local records are not available in this window.')
  if (!scope) return refused('no-scope', 'The campaign of this save is not settled yet.')

  try {
    if (!await repository.writable(scope.campaignId)) return refused('not-owner', 'Another tab holds the local records of this campaign.')

    return { ok: true, record: action() }
  } catch (error) {
    if (error.name === 'RevisionConflict') return { ...refused(error.code, 'The saved plan has changed since it was opened.'), stored: error.stored.payload, revision: error.stored.revision }
    if (error.name === 'RecordsRefused') return refused(error.code, error.message)
    throw error
  }
}

const linksOf = ({ baseId, alternatives, roster }, context, carry) => {
  const components = new Set(alternatives.flatMap(({ armourId, parts }) => [armourId, ...parts.map(({ id }) => id)]).filter((id) => id !== null))
  const classes = new Set([baseId, ...(roster ? roster.craft.filter(({ type }) => type === 'class').map(({ id }) => id) : [])].filter((id) => id !== null))
  const named = [...[...classes].map((id) => ({ type: CLASS_LINK, id })), ...[...components].map((id) => ({ type: COMPONENT_LINK, id }))]
  const links = []
  const unknown = []

  for (const { type, id } of named) {
    const kept = carry.find((link) => link.type === type && link.id === id)
    const object = kept ? null : objectOf(context, type, id)

    if (kept || object) links.push({ type, id, fingerprint: kept ? kept.fingerprint : fingerprintOf(type, object) })
    else unknown.push(`${type} ${id}`)
  }

  return { links, unknown }
}

// Keeps { name, baseId, alternatives, roster? }: a new record without `entry`, else an edit over the revision the entry was read at. Answers { ok: true, record } or { ok: false, code, message }; 'revision-conflict' adds the `stored` payload and its `revision`, and nothing is written unless `overwrite` is set.
// `carry` is the links the plans were read with. Their fingerprints are kept as stored, so a missing or changed component stays reported after a save; for a copy of a record pass the `links` of the entry it came from, and pass [] once the player accepts the objects of this save. A class or component that is neither in this save nor carried is refused.
export const saveClassPlans = async (repository, scope, context, { entry = null, payload, carry = entry ? entry.links : [], overwrite = false }) => {
  const problems = classPlanProblems(payload)

  if (problems.length) return refused('invalid-plan', problems.join(' '))
  const { links, unknown } = linksOf(payload, context, carry)

  if (unknown.length) return refused('unknown-part', `The plan names what this save does not hold: ${unknown.join(', ')}.`)
  // The page can go on editing while write access is granted.
  const patch = { payload: JSON.parse(JSON.stringify(payload)), links }

  return write(repository, scope, () => {
    if (!entry) return repository.create(scope, { kind: CLASS_PLAN_KIND, policy: 'branch', ...patch })

    try {
      return repository.update(scope, entry.uuid, entry.revision, patch)
    } catch (error) {
      if (!overwrite || error.name !== 'RevisionConflict') throw error
      return repository.reconcile(scope, error, patch)
    }
  })
}

// Brings a record saved at a later game time to the open save. Its plans and links stay as they were.
export const moveClassPlans = (repository, scope, { uuid, revision }) => write(repository, scope, () => repository.update(scope, uuid, revision, { rebase: true }))

export const deleteClassPlans = (repository, scope, { uuid, revision }) => write(repository, scope, () => repository.delete(scope, uuid, revision))
