// Where a calculated figure stands: the envelope every calculation's result travels in, and the registry of the rules that produce them. A rule is registered once, by the module that holds its helper; a result names its rule by id, so a table, a comparison and an export carry the same status, versions, inputs and assumptions without each page restating them.
//
// The envelope is { value, status, rule: { id, versions, note }, inputs: { present, missing, hidden }, units, assumptions }.
// - `status`: confirmed, estimated or assumed for figures. Both unlearnt (hidden from the race) and unavailable (a needed input is missing) have a null value, never 0.
// - `rule`: `id` is `<area>.<name>`, `versions` the game versions the rule is known to hold for, `note` a neutral verification note or public source.
// - `inputs`: what was read (`present`), what could not be determined (`missing`) and what the race has not learnt, with what reveals it (`hidden`).
// Three things stay apart: structural support (`structure` on the rule: the tables and columns it reads), formula verification (`verification` on the rule) and scenario assumptions (`assumptions`, on the rule as its standing ones and on the result for the ones this run made).
// A registered note or standing assumption may name a visible label as `[[ui:…]]`. The registry and every result hold its plain words, so a field read directly never shows the markup; only the projections at the end of this file render the label. An assumption list carries its labels by identity: a list made by registerRule, envelope or joinAssumptions from registered text, or from lists that carry labels, keeps them, while a spread or filtered copy and any string passed loose are data.

import { FEATURES } from './features'
import { labelRefWords, parseLabelRefs, stripLabelRefs } from './label-ref'

export const STATUS = Object.freeze({
  CONFIRMED: 'confirmed',
  ESTIMATED: 'estimated',
  ASSUMED: 'assumed',
  UNLEARNT: 'unlearnt',
  UNAVAILABLE: 'unavailable',
})

export const STATUSES = Object.freeze(Object.values(STATUS))

// Distinct shapes keep the marks legible without colour.
export const STATUS_MARKS = Object.freeze({
  confirmed: Object.freeze({ label: 'Confirmed', icon: 'mdi-check-circle-outline', meaning: 'Observed in the save, or reproduced exactly by a rule checked against saved data.' }),
  estimated: Object.freeze({ label: 'Estimated', icon: 'mdi-approximately-equal', meaning: 'Worked out by a rule that is approximate or not yet checked against saved data.' }),
  assumed: Object.freeze({ label: 'Assumed', icon: 'mdi-tune-variant', meaning: 'Rests on a figure entered or chosen here rather than one the save holds.' }),
  unlearnt: Object.freeze({ label: 'Not learnt', icon: 'mdi-eye-off-outline', meaning: 'A survey, identification or further intelligence can reveal this figure to the race.' }),
  unavailable: Object.freeze({ label: 'Unavailable', icon: 'mdi-minus-circle-outline', meaning: 'A needed input is missing, so no value is given. Unknown is not zero.' }),
})

// The weaker a status, the less a result built on it can be trusted: a figure resting on an assumption is exact given it, an estimate is not exact even then, and an unavailable input leaves nothing to compute.
const WEAKNESS = Object.freeze({ confirmed: 0, assumed: 1, estimated: 2, unlearnt: 3, unavailable: 4 })

const VERIFICATIONS = Object.freeze([STATUS.CONFIRMED, STATUS.ESTIMATED, STATUS.ASSUMED])

const registry = new Map()
// The note of each rule as registered, label references included.
const noteSources = new Map()
// A list's registered sources by entry words, with null for a conflict that must survive later joins.
const origins = new WeakMap()

const EMPTY = Object.freeze([])
const listOf = (value) => (Array.isArray(value) && value.length ? Object.freeze(value.map(String)) : EMPTY)

// Adds a label source for `words`; words given two different sources stay plain.
const lend = (merged, words, source) => {
  merged.set(words, merged.has(words) && merged.get(words) !== source ? null : source)
}

// The labels `lists` lend to the list made from them.
const originsOf = (lists) => {
  const merged = new Map()

  for (const list of lists) {
    const lent = Array.isArray(list) ? origins.get(list) : null

    if (lent) lent.forEach((source, words) => lend(merged, words, source))
  }

  return merged
}

const withOrigins = (list, lent) => {
  const frozen = Object.freeze(list)

  if (lent.size) origins.set(frozen, Object.freeze(lent))

  return frozen
}

// One assumption list from several (lists or single strings), deduped in order, keeping the labels of the lists that carry them. The list is frozen: join again to add to it.
export const joinAssumptions = (...lists) => withOrigins([...new Set(lists.flatMap((list) => (Array.isArray(list) ? list : [list]).map(String)))], originsOf(lists))

const requireText = (value, name) => {
  if (typeof value !== 'string' || !value.trim()) {
    throw new Error(`A rule needs ${name}`)
  }
}

// Registers a rule: { id, versions, note, units, verification, structure, assumptions }. `verification` is how far the formula is checked ('confirmed', 'estimated', or 'assumed' for a planner's own policy that is no game rule); `structure` the tables and columns it reads; `assumptions` the standing ones it always makes. Registering an id again replaces it, so a hot reload keeps one entry.
export const registerRule = ({ id, versions, note, units = '', verification, structure = [], assumptions = [] }) => {
  requireText(id, 'an id')
  requireText(note, 'a verification note')

  if (!/^[a-z][a-zA-Z0-9]*\.[a-zA-Z][a-zA-Z0-9]*$/.test(id)) {
    throw new Error(`Rule id ${id} is not <area>.<name>`)
  }

  if (!Array.isArray(versions) || !versions.length) {
    throw new Error(`Rule ${id} needs the versions it supports`)
  }

  if (!VERIFICATIONS.includes(verification)) {
    throw new Error(`Rule ${id} needs a verification of ${VERIFICATIONS.join(', ')}`)
  }

  // An origin-bearing list lends its labels and conflicts; other entries are this rule's own text.
  const lent = Array.isArray(assumptions) ? origins.get(assumptions) : null
  const entries = Array.isArray(assumptions) ? assumptions : []
  const own = new Map()
  const wordsList = entries.map((entry) => {
    const text = String(entry)
    const origin = lent?.get(text)

    if (origin === null) {
      own.set(text, null)
      return text
    }

    const source = origin ?? text
    const words = stripLabelRefs(source)

    if (words !== source) lend(own, words, source)

    return words
  })

  const rule = Object.freeze({ id, versions: listOf(versions), note: stripLabelRefs(note), units, verification, structure: listOf(structure), assumptions: withOrigins(wordsList, own) })

  registry.set(id, rule)
  noteSources.set(id, note)

  return rule
}

export const getRule = (id) => registry.get(id) || null

export const listRules = () => [...registry.values()].sort((a, b) => a.id.localeCompare(b.id))

const requireRule = (id) => {
  const rule = registry.get(id)

  if (!rule) {
    throw new Error(`Rule ${id} is not registered`)
  }

  return rule
}

// Whether a rule holds for a game version ('3.3.0'): true or false, or null when the version is not known. A pattern's segments match the version's one for one, 'x' matching any, and a version longer than the pattern still matches it.
export const ruleSupports = (id, gameVersion) => {
  const rule = requireRule(id)

  if (typeof gameVersion !== 'string' || !gameVersion.trim()) {
    return null
  }

  const parts = gameVersion.trim().split('.')

  return rule.versions.some((pattern) => pattern.split('.').every((segment, index) => segment === 'x' || segment === parts[index]))
}

const inputsOf = ({ present, missing, hidden } = {}) => Object.freeze({ present: listOf(present), missing: listOf(missing), hidden: listOf(hidden) })
const hasValue = (status) => status !== STATUS.UNAVAILABLE && status !== STATUS.UNLEARNT

// A confirmed subtotal may have hidden terms, but cannot have missing inputs.
export const envelope = ({ value = null, status, rule, inputs, units, assumptions = [] }) => {
  const registered = requireRule(rule)

  if (!STATUSES.includes(status)) {
    throw new Error(`Unknown status ${status} for rule ${rule}`)
  }

  const available = hasValue(status)

  if (available && (value === null || value === undefined || Number.isNaN(value))) {
    throw new Error(`A ${status} result of ${rule} needs a value; use unavailable() when an input is missing`)
  }

  const kept = inputsOf(inputs)

  if (status === STATUS.CONFIRMED && kept.missing.length) {
    throw new Error(`A confirmed result of ${rule} cannot have missing inputs (${kept.missing.join(', ')})`)
  }

  return Object.freeze({
    value: available ? value : null,
    status,
    rule: Object.freeze({ id: registered.id, versions: registered.versions, note: registered.note }),
    inputs: kept,
    units: units === undefined ? registered.units : units,
    assumptions: withOrigins([...new Set([...registered.assumptions, ...listOf(assumptions)])], originsOf([registered.assumptions, assumptions])),
  })
}

// A result with no value, naming what is missing.
export const unavailable = ({ rule, missing = [], present = [], units, assumptions = [] }) => envelope({ status: STATUS.UNAVAILABLE, rule, inputs: { present, missing }, units, assumptions })

// `reveal` is the clause after "until", common to the hidden inputs of this observation.
export const unlearnt = ({ rule, hidden = EMPTY, reveal, present, units, assumptions }) => {
  const names = Array.isArray(hidden) ? hidden : [hidden]
  const reasons = reveal ? names.map((name) => `${name}, until ${reveal}`) : names

  return envelope({ status: STATUS.UNLEARNT, rule, inputs: { present, hidden: reasons }, units, assumptions })
}

// A result at the rule's own verification: confirmed or estimated as registered, and assumed for a planner policy.
export const ofRule = ({ rule, value, inputs, units, assumptions = [] }) => envelope({ value, status: requireRule(rule).verification, rule, inputs, units, assumptions })

export const isUnlearnt = (result) => result?.status === STATUS.UNLEARNT

export const isAvailable = (result) => Boolean(result) && hasValue(result.status)

// The value, or null when the result is unavailable. Never 0 for a missing one.
export const valueOrNull = (result) => (isAvailable(result) ? result.value : null)

export const weakestStatus = (statuses) => statuses.reduce((weakest, status) => (WEAKNESS[status] > WEAKNESS[weakest] ? status : weakest), STATUS.CONFIRMED)

// Only a lower-bound sum may omit hidden parts. A missing part always wins, even if learning the rest would otherwise settle the result.
// A result with a value carries the assumptions and the missing inputs of every part, since it rests on all of them. One without a value names only what it lacks: the missing inputs and assumptions of its unknown parts, never the notes of a part that is known.
const combined = ({ rule, parts, results, compute, units, inputs: own = {}, assumptions = [] }, learntOnly) => {
  const registered = requireRule(rule)
  const names = results ? null : Object.keys(parts)
  const count = results ? results.length : names.length
  const present = new Set()
  // Each missing input, with whether an unknown part (or the calculation itself) lacks it.
  const missing = new Map()
  const hidden = []
  const carried = []
  const values = results ? null : []
  let status = registered.verification
  let learnt = 0
  let total = 0

  for (let index = 0; index < count; index++) {
    const name = results ? `term ${index + 1}` : names[index]
    const part = results ? results[index] : parts[name]
    const inputs = part?.inputs
    const available = isAvailable(part)
    const unobserved = isUnlearnt(part)

    if (available) {
      learnt++
      if (results) total += part.value
      else values.push([name, part.value])
    }
    if (part) carried.push(part)
    if (inputs?.present.length) inputs.present.forEach((input) => present.add(input))
    else if (available) present.add(name)
    if (inputs?.missing.length) inputs.missing.forEach((input) => missing.set(input, !available || missing.get(input) === true))
    else if (!available && !unobserved) missing.set(name, true)
    if (inputs?.hidden?.length) hidden.push(...inputs.hidden)
    else if (unobserved) hidden.push(name)

    if (learntOnly && unobserved) continue
    const next = part ? part.status : STATUS.UNAVAILABLE
    if (WEAKNESS[next] > WEAKNESS[status]) status = next
  }

  if (own.present) own.present.forEach((input) => present.add(input))
  if (own.missing) own.missing.forEach((input) => missing.set(input, true))
  if (own.hidden) hidden.push(...own.hidden)

  // A subtotal can feed another lower-bound sum, but an arbitrary calculation cannot treat it as exact.
  if (status !== STATUS.UNAVAILABLE && hidden.length && (!learntOnly || !learnt)) status = STATUS.UNLEARNT

  const known = hasValue(status)
  const value = known ? (results ? total : compute(Object.fromEntries(values))) : null
  const lacking = [...missing.keys()].filter((input) => known || missing.get(input))
  const bearing = known ? carried : carried.filter((part) => !isAvailable(part))

  return envelope({ value, status, rule, inputs: { present: [...present], missing: lacking, hidden }, units, assumptions: joinAssumptions(...bearing.map((part) => part.assumptions), assumptions) })
}

// A strict calculation needs every named part. Only call compute with the complete set of values.
export const combine = ({ rule, parts, compute, units, inputs, assumptions }) => combined({ rule, parts, compute, units, inputs, assumptions }, false)

export const sumResults = ({ rule, results, units, assumptions }) => combined({ rule, results, units, assumptions }, false)

// For non-negative figures only. A value with hidden inputs is a lower bound; repeated hidden terms count separately.
export const sumLearnt = ({ rule, results, units, assumptions }) => combined({ rule, results, units, assumptions }, true)

// Whether a result meets a test: true or false, or null when the result is unavailable. A condition passes only on `true`, so an unknown result cannot satisfy it.
export const satisfies = (result, test) => (isAvailable(result) ? Boolean(test(result.value)) : null)

export const atLeast = (result, minimum) => satisfies(result, (value) => value >= minimum)

export const atMost = (result, maximum) => satisfies(result, (value) => value <= maximum)

export const passes = (verdict) => verdict === true

// A saved table or column in words for a note: `FCT_ShipClass` and `MaxSpeed` read as the max speed of ship class. Code names never reach the screen.
const spaced = (name) => name.replace(/^(FCT|DIM|VIR)_/, '').replace(/([a-z0-9])([A-Z])/g, '$1 $2').replace(/([A-Z]+)([A-Z][a-z])/g, '$1 $2').toLowerCase()

export const inputWords = (table, column) => (column ? `the ${spaced(column)} of ${spaced(table)}` : `the ${spaced(table)} data`)

// A capability field ('Table.Column', 'Table.*' or 'Table (table)', see utilities/capabilities.js) in words, for a missing input that a note shows.
export const fieldWords = (field) => {
  const [table, column] = field.replace(/ \(table\)$/, '.*').split('.')

  return inputWords(table, column === '*' ? '' : column)
}

// Capability fields in words, as one list for a notice.
export const fieldList = (fields) => fields.map(fieldWords).join(', ')

const named = (name) => (name.includes('.') || /^(?:FCT|DIM|VIR)_/.test(name) ? fieldWords(name) : `the ${spaced(name)}`)

const namedList = (names) => names.split(', ').map(named).join(', ')

// Why a read of the save is refused as a write in the default build, which opens the save read-only (utilities/database.js) and never writes to it: a journal beside the save (`AuroraDB.db-journal`) must be rolled back before it can be read, which only a writer may do. The game leaves one while it saves, and a game that stopped mid-save leaves it there until the game opens the save again. The automatic retries read the save once the journal is gone.
export const SAVE_JOURNAL_WORDS = 'the game is saving it, or a game that stopped mid-save left its journal beside it'

// The messages SQLite gives, with what each names: a read or a write that the save cannot take.
const DATABASE_FORMS = [
  [/^no such (?:column|table): (\S+)(?: - should this be a string literal in single-quotes\?)?$/, (_found, name) => `the save lacks ${named(name)}`],
  [/^ambiguous column name: (\S+)$/, (_found, name) => `the read names ${named(name)} ambiguously`],
  [/^table (\S+) has no column named (\S+)$/, (_found, table, column) => `the save lacks ${inputWords(table, column)}`],
  [/^NOT NULL constraint failed: ([^\s,]+(?:, [^\s,]+)*)$/, (_found, names) => `the save requires ${namedList(names)}`],
  [/^UNIQUE constraint failed: ([^\s,]+(?:, [^\s,]+)*)$/, (_found, names) => `the save already holds a row with ${namedList(names)}`],
  [/^foreign key mismatch - "([^"]*)" referencing "([^"]*)"$/, (_found, child, parent) => `the link of ${named(child)} to ${named(parent)} does not match`],
  [/^no such function: (\S+)$/, () => 'the read uses a function the save lacks'],
  [/^table (\S+) already exists$/, (_found, name) => `the save already holds ${named(name)}`],
  [/^cannot (?:UPDATE|INSERT into) generated column "([^"]*)"$/, (_found, name) => `the save does not allow writing ${named(name)}`],
  [/^cannot modify (\S+) because it is a view$/, (_found, name) => `the save does not allow writing ${named(name)}`],
  [/^cannot store \w+ value in \w+ column (\S+)$/, (_found, name) => `the save does not take that value for ${named(name)}`],
  [/^CHECK constraint failed: .*$/, () => 'a value breaks a rule of the save'],
  [/^near "[^"]*": syntax error$/, () => 'the read is malformed'],
  [/^FOREIGN KEY constraint failed$/, () => 'a link to another row of the save fails'],
  [/^datatype mismatch$/, () => 'a value is of the wrong type for the save'],
  [/^database is locked$/, () => 'the save is locked by another program'],
  [/^database table is locked$/, () => 'a table of the save is locked by a read that has not ended'],
  [/^attempt to write a readonly database$/, () => (FEATURES.positionsAsSqlFile ? SAVE_JOURNAL_WORDS : 'the save is read-only')],
  [/^unable to open database file$/, () => 'the save file cannot be opened'],
  [/^database disk image is malformed$/, () => 'the save file is damaged'],
  [/^database or disk is full$/, () => 'the save or its disk is full'],
  [/^disk I\/O error$/, () => 'the save file could not be read or written because of a disk error'],
  [/^out of memory$/, () => 'the app ran out of memory for the read'],
  [/^interrupted$/, () => 'the read was stopped'],
  [/^file is not a database$/, () => 'the file is not a database'],
]

// What a database error of a form not listed above says: a fixed sentence with nothing of the message in it, since such a message can name a column or a table in any way. The message goes to the console, once.
const UNKNOWN_DATABASE_ERROR = 'the save gave an error the app does not recognise'
const logged = new Set()

// The codes an error carries, its own and those of the error it wraps (Sequelize keeps the cause as `parent` and `original`).
const codesOf = (error) => (error && typeof error === 'object' ? [error.code, error.parent && error.parent.code, error.original && error.original.code].filter((code) => (typeof code === 'string' && code) || typeof code === 'number').map(String) : [])

// Whether an error comes from the database: SQLite's own code on it or on the error it wraps, a Sequelize error, or the text of one kept before (`SQLITE_ERROR: …`).
const fromDatabase = (error, text) => /^SQLITE_[A-Z_]+: /.test(text) || codesOf(error).some((code) => /^SQLITE/.test(code)) || Boolean(error && typeof error === 'object' && /^Sequelize/.test(error.name || ''))

// What a failed read or write says on screen: the first line of the error. An error whose cause has a code that is not SQLite's (a file that cannot be opened, wrapped or not) is shown as it is. A database message of a listed form has its SQLite code dropped and the table or column it names put in words (`no such column: FCT_Ship.CurrentCrew` reads as the save lacking the current crew of ship). A database error of any other form is a fixed sentence, and its message goes to the console. Any other text stays as it is.
export const failureWords = (error) => {
  const raw = String(error && error.message !== undefined ? error.message : error).split('\n')[0]

  if (codesOf(error).some((code) => !/^SQLITE/.test(code))) {
    return raw
  }

  // The web mode puts where the call went before the message (scripts/web/shims/web-error.js); a reason kept from there has it too.
  const stated = raw.replace(/^\[web\] \S+: /, '')
  const text = stated.replace(/^SQLITE_[A-Z_]+: /, '')
  const form = DATABASE_FORMS.find(([pattern]) => pattern.test(text))

  if (form) {
    return text.replace(form[0], form[1])
  }

  if (fromDatabase(error, stated)) {
    if (!logged.has(raw)) {
      logged.add(raw)
      console.error('A database error the app does not word', error)
    }

    return UNKNOWN_DATABASE_ERROR
  }

  return raw
}

// One entry of an assumption list or a list of missing inputs as runs: from its registered text when the list lends it a label, otherwise as literal text.
const entryRuns = (text, lent) => {
  const source = lent && lent.get(text)

  return source ? parseLabelRefs(source) : [{ text }]
}

const listRuns = (list, separator) => {
  const lent = origins.get(list)

  return list.flatMap((text, index) => [...(index ? [{ text: separator }] : []), ...entryRuns(text, lent)])
}

// The runs of a rule's note: from its registered text while the rule is still registered with that note, otherwise the plain note a result holds, as literal text.
const noteRuns = (rule) => {
  const registered = registry.get(rule.id)

  if (registered && registered.note === rule.note) return parseLabelRefs(noteSources.get(rule.id))

  return rule.note ? [{ text: rule.note }] : []
}

// A result or a rule as runs for a rich surface, each list joined.
// resultDescription(null) returns null; ruleDescription requires a registered id, and assumptionRuns requires a non-null result.
export const resultDescription = (result) => result && {
  status: STATUS_MARKS[result.status].label,
  note: noteRuns(result.rule),
  assumptions: listRuns(result.assumptions, '; '),
  missing: listRuns(result.inputs.missing, ', '),
  hidden: listRuns(result.inputs.hidden, '; '),
}

export const ruleDescription = (id) => {
  const rule = requireRule(id)

  return {
    status: STATUS_MARKS[rule.verification].label,
    note: noteRuns(rule),
    assumptions: listRuns(rule.assumptions, '; '),
    missing: [],
    hidden: [],
  }
}

// Each assumption of a result as runs, for a sink that lists them one by one.
export const assumptionRuns = (result) => result.assumptions.map((text) => entryRuns(text, origins.get(result.assumptions)))

// The parts of a description in a sentence: the status and note, or the status alone, then the assumptions and the missing inputs.
const partsOf = (description, showNote, showStatusLabel = false) => {
  if (!description) return []

  const parts = showNote ? [[{ text: `${description.status}: ` }, ...description.note]] : showStatusLabel ? [[{ text: description.status }]] : []

  if (description.assumptions.length) parts.push([{ text: 'Assumes ' }, ...description.assumptions])
  if (description.missing.length) parts.push([{ text: 'Missing ' }, ...description.missing])
  if (description.hidden.length) parts.push([{ text: 'Not learnt: ' }, ...description.hidden])

  return parts
}

// Parts joined as sentences, each without the full stop its text ends with; a label keeps its own.
const sentenceRuns = (parts) => parts.flatMap((part, index) => {
  const last = part[part.length - 1]
  const stopped = last.label === undefined && last.text.endsWith('.')

  return [...(index ? [{ text: '. ' }] : []), ...(stopped ? [...part.slice(0, -1), { text: last.text.slice(0, -1) }] : part)]
})

export const describeResultRuns = (result) => sentenceRuns(partsOf(resultDescription(result), true))

// A result in words for a tooltip or a screen reader: its status and rule note, then the assumptions and missing inputs. Neither rule ids nor game versions are shown.
export const describeResult = (result) => labelRefWords(describeResultRuns(result))

// Results shown together need each figure's assumptions and missing inputs, but the note for a shared rule only once. A later result of that rule whose status differs from the one shown just before it for that rule keeps its status label, so a change of status is not lost; a later result with the same status as that one keeps no label.
export const describeResultsRuns = (results) => {
  const lastStatus = new Map()

  return sentenceRuns(results.filter(Boolean).flatMap((result) => {
    const ruleId = result.rule.id
    const noteShown = lastStatus.has(ruleId)
    const parts = partsOf(resultDescription(result), !noteShown, noteShown && result.status !== lastStatus.get(ruleId))

    lastStatus.set(ruleId, result.status)

    return parts
  }))
}

export const describeResults = (results) => labelRefWords(describeResultsRuns(results))

// A copy keeps the reasons for a blank or partial figure. Neither kind of blank exports as 0.
export const exportFields = (result) => ({
  value: isAvailable(result) ? result.value : '',
  status: result ? result.status : '',
  rule: result ? result.rule.id : '',
  assumptions: result ? result.assumptions.join('; ') : '',
  missing: result ? result.inputs.missing.join(', ') : '',
  hidden: result ? result.inputs.hidden.join('; ') : '',
})

// A registered rule in words, for a mark that stands for the rule rather than one result: its verification and note, then its standing assumptions.
export const describeRuleRuns = (id) => sentenceRuns(partsOf(ruleDescription(id), true))

export const describeRule = (id) => labelRefWords(describeRuleRuns(id))
