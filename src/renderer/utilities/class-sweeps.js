// Sweeps of one component family on a planned class (utilities/class-plan.js): the fuel it carries, or the copies of one sensor design. Every point replaces that family in the plan and is evaluated as a whole class, so armour, quarters and speed follow. Nothing here compares points or looks for a best one.

import { briefAlternative, evaluatePlan, leftOffShell, partsWith, researched, unresolvedEvaluation } from './class-plan'
import { SWEEP_COLUMNS, countedNames, shownFigure, withCount } from './class-plan-view'
import { csvLine } from './csv-cell'
import { COMPONENT_FUEL_TANK, SENSOR_COMPONENT_TYPES } from './design-data'
import { tankPackageResult } from './design-rules'
import { VERDICT_WORDS, describeVerdict, evaluateBrief } from './mission-briefs'
import { TERMINATION, createRun } from './search-run'
import { sweepDomain } from './sweep-domain'
import { PACKAGE_STATUS, createTankPacker } from './tank-packing'

export const SWEEP_FAMILY = Object.freeze({ FUEL: 'fuel', SENSORS: 'sensors' })

export const MAX_SWEEP_POINTS = 200

const SENSOR_TYPES = Object.freeze([SENSOR_COMPONENT_TYPES.active, SENSOR_COMPONENT_TYPES.thermal, SENSOR_COMPONENT_TYPES.em])
const BUDGET = Object.freeze({ candidates: null, ms: 30000 })
const LIMITS = Object.freeze({ fuel: Object.freeze({ max: 1e10 }), sensors: Object.freeze({ max: 100000 }) })
const KINDS = Object.freeze({ fuel: 'fuel', sensors: 'sensorCount' })
const POINTS_EITHER_SIDE = 5

// ---- What can be swept -------------------------------------------------------------------------------------------------

const tanksOf = (context) => researched(context, [COMPONENT_FUEL_TANK]).map(({ id, name, size, quantities, cost, crew }) => ({ id, name, sizeHS: size.value, litres: quantities.fuelLitres, cost, crew }))

// The sensor designs a plan can be swept over: those it mounts first, then the researched ones in the order of the context.
export const sweepSensors = (plan, { components, choices }) => {
  const mounted = plan.parts.map(({ id }) => components.get(id)).filter(Boolean)

  return [...new Set([...mounted, ...choices])].filter(({ type }) => SENSOR_TYPES.includes(type.id))
}

// Why a family cannot be swept on this plan, or an empty text.
export const sweepProblem = ({ family, plan, context, sensor }) => {
  if (family === SWEEP_FAMILY.FUEL) return tanksOf(context).length ? '' : 'The race has no fuel tank design to fit.'
  if (!sensor) return 'The class mounts no sensor and the race has researched none.'

  return plan.noArmour && leftOffShell({ component: sensor }) ? 'A hull without armour carries no military parts, so this sensor cannot be fitted.' : ''
}

// The largest of 1, 2 and 5 times a power of ten that is not above `value`.
const roundStep = (value) => {
  const power = 10 ** Math.floor(Math.log10(value))

  return power * [5, 2, 1].find((factor) => factor * power <= value)
}

// The range around what the plan carries now, as the text of the three fields.
export const suggestedRange = ({ family, plan, context, sensor }) => {
  const texts = (min, max, step) => ({ min: String(min), max: String(max), step: String(step) })

  if (family === SWEEP_FAMILY.SENSORS) {
    const fitted = plan.parts.find(({ id }) => sensor && id === sensor.id)?.count ?? 0

    return texts(1, Math.max(6, fitted + 3), 1)
  }

  const litres = plan.parts.reduce((sum, { id, count }) => sum + (context.components.get(id)?.quantities.fuelLitres ?? 0) * count, 0)

  if (!(litres >= 1)) return texts(100000, 1000000, 100000)
  const step = Math.max(1, roundStep(litres / POINTS_EITHER_SIDE))
  const at = Math.floor(litres / step)

  return texts(Math.max(1, at - POINTS_EITHER_SIDE) * step, (at + POINTS_EITHER_SIDE) * step, step)
}

// The points of a family from the text of its fields, as a domain of utilities/sweep-domain.js. A range of more than MAX_SWEEP_POINTS is refused.
export const classSweepDomain = (family, { min, max, step }) => {
  const domain = sweepDomain({ kind: KINDS[family], min, max, step, limits: LIMITS[family] })

  if (!domain.ok || domain.count <= MAX_SWEEP_POINTS) return domain
  const problem = `More than ${MAX_SWEEP_POINTS} points. Use a larger step or a narrower range.`

  return Object.freeze({ ...domain, ok: false, errors: Object.freeze({ step: problem }), problems: Object.freeze([problem]) })
}

// ---- The run -------------------------------------------------------------------------------------------------------------

function* packed(packing, step) {
  for (;;) {
    const { done, value } = packing.next()

    if (done) return value
    yield step()
  }
}

function* searchPoints({ family, plan, context, sensor, domain }, pace) {
  const points = []
  const counts = () => ({ total: domain.count, evaluated: points.length, pruned: 0, unexplored: domain.count - points.length, feasible: points.filter(({ evaluation }) => evaluation.status === 'resolved').length, retained: points.length, prunedBy: {} })
  const answer = (termination) => ({ points: Object.freeze([...points]), counts: counts(), termination })
  const step = () => ({ progress: points.length / domain.count, counts: counts(), snapshot: () => answer(null) })
  const packer = family === SWEEP_FAMILY.FUEL ? createTankPacker(tanksOf(context)) : null

  for (const input of domain.values()) {
    const pack = packer && (yield * packed(packer.packing(input, 'lightest', pace), step))

    if (pack && !pack.feasible) {
      points.push(Object.freeze({ input, picks: [], proved: false, plan: null, evaluation: unresolvedEvaluation(tankPackageResult(pack).inputs.missing, plan) }))
    } else {
      const picks = pack ? pack.picks.map(({ id, count }) => ({ component: context.components.get(id), count })) : input ? [{ component: sensor, count: input }] : []
      const next = pack ? partsWith(plan, context, [COMPONENT_FUEL_TANK], picks) : withCount(plan, sensor.id, input)

      points.push(Object.freeze({ input, picks, proved: !pack || pack.status === PACKAGE_STATUS.OPTIMAL, plan: next, evaluation: evaluatePlan(next, context) }))
    }
    yield step()
  }

  return answer(TERMINATION.EXHAUSTED)
}

// A run (utilities/search-run.js) whose result is { points, counts, termination }. A point is { input, picks, proved, plan, evaluation }: the litres asked for or the copies, the components of the family, whether the tanks are proved the lightest that hold the litres, the whole plan and its evaluation. A point whose hull does not settle stays in the list with an unresolved evaluation, and so does a fuel load no tanks were found for, whose plan is null.
export const classSweepRun = ({ family, plan, context, sensor = null, domain }, { budget = BUDGET, now } = {}) => createRun({
  kind: 'classSweep',
  input: { family, plan, sensorId: sensor && sensor.id, componentState: context.source.componentState },
  domain: { signature: domain.signature, total: domain.count },
  budget,
  now,
  search: (pace) => searchPoints({ family, plan, context, sensor, domain }, pace),
})

// How much of its range a finished or stopped run covered. An incomplete run always says so first.
export const sweepLine = ({ counts, incomplete, termination, descriptor }, format = String) => {
  const { total, evaluated, feasible } = counts
  const unsettled = evaluated > feasible ? ` ${format(evaluated - feasible)} without figures.` : ''

  if (!incomplete) return `Complete: ${format(total)} of ${format(total)} points worked out.${unsettled}`

  return `Incomplete: ${format(evaluated)} of ${format(total)} points worked out before ${termination === TERMINATION.TIME_BUDGET ? `the limit of ${format(descriptor.budget.ms / 1000)} seconds` : 'the sweep was stopped'}.${unsettled}`
}

// ---- What stays fixed ------------------------------------------------------------------------------------------------------

// Everything outside the swept family, as [{ key, label, value, text }]. `value` is the same as data: the parts as [{ id, count }], the armour as { id, layers }, the months, and a drive or cloak as the plan's choice, with the id of the fitted one. A part the save does not have is named by its id. What depends on a hull that is not worked out is null and reads "Unknown".
export const sweepContext = ({ family, plan, evaluation, context, sensor }, format = String) => {
  const swept = ({ component }) => (family === SWEEP_FAMILY.FUEL ? component.type.id === COMPONENT_FUEL_TANK : Boolean(sensor) && component.id === sensor.id)
  const absent = plan.parts.filter(({ id }) => !context.components.has(id)).map(({ id, count }) => ({ component: { id, name: `Component ${id} (not in this save)` }, count }))
  const kept = evaluation.entries.filter((entry) => entry.role === 'manual' || (entry.role === 'part' && !swept(entry)))
  const parts = [...kept.map(({ component, count, role }) => ({ component: role === 'manual' ? { id: component.id, name: `${component.name} (manual)` } : component, count })), ...absent]
  const armour = evaluation.entries.find(({ role }) => role === 'armour')
  const settled = evaluation.status === 'resolved' && armour ? { id: armour.component.id, layers: evaluation.hull.result.value.layers } : null
  const drive = (key, label, choice, type, sized) => {
    if (choice.mode === 'sized') return { key, label, value: choice, text: `${sized}, resized at every point` }
    const fitted = kept.find(({ component }) => component.type.key === type)

    return { key, label, value: { ...choice, id: fitted ? fitted.component.id : null }, text: fitted ? 'As fitted, not resized' : absent.length ? 'Unknown' : 'None' }
  }

  return [
    { key: 'parts', label: 'Other parts', value: parts.map(({ component, count }) => ({ id: component.id, count })), text: countedNames(parts, format) || 'None' },
    { key: 'armour', label: 'Armour', value: settled, text: settled ? `${armour.component.name}, ${format(settled.layers)} ${settled.layers === 1 ? 'layer' : 'layers'}` : 'Unknown' },
    { key: 'deployment', label: 'Deployment', value: plan.months, text: `${format(plan.months)} months` },
    drive('jump', 'Jump drive', plan.jump, 'jumpDrive', `New ${plan.jump.kind} drive`),
    drive('cloak', 'Cloak', plan.cloak, 'cloakingDevice', 'New cloak'),
  ]
}

// ---- The table and its export ------------------------------------------------------------------------------------------------

const tanksText = (format) => ({ missing }, { picks, proved, plan }) => {
  if (!plan) return `Unknown, missing ${missing.join('; ')}`

  return `${countedNames(picks, format) || 'None'}${proved ? '' : ' (not proved the lightest)'}`
}

// A quantity of all copies together, null when the design does not give it.
const ofCopies = (label, unit, digits, quantity) => {
  const read = (_evaluation, { picks: [copy] }) => {
    if (!copy) return 0
    const each = quantity(copy.component)

    return each === null ? null : each * copy.count
  }

  return { label, unit, digits, read }
}

const SENSOR_COLUMNS = Object.freeze([
  ofCopies('Copies size', 'HS', 2, ({ size }) => size.value),
  ofCopies('Copies cost', 'BP', 1, ({ cost }) => cost),
  ofCopies('Copies crew', '', 0, ({ crew }) => crew),
  ofCopies('Copies HTK', '', 0, ({ htk }) => htk),
  ...['tons', 'costBP', 'crew', 'speedKmS', 'rangeKm', 'maintenanceLife'].map((key) => SWEEP_COLUMNS[key]),
])

// The columns of a family: a figure of the class by `key`, a number by `read(evaluation, point)` or words by `text(evaluation, point)`.
export const sweepColumns = (family, format = String) => {
  if (family === SWEEP_FAMILY.SENSORS) return SENSOR_COLUMNS

  return [{ ...SWEEP_COLUMNS.fuelLitres, label: 'Fuel fitted' }, { label: 'Tanks', wide: true, text: tanksText(format) }, ...['tons', 'costBP', 'speedKmS', 'rangeKm', 'enduranceHours', 'maintenanceLife'].map((key) => SWEEP_COLUMNS[key])]
}

const TEXT_KEYED_WARNINGS = new Set(['oneDesign', 'shellParts'])

// The warnings of a point that the fit it was swept from does not have. Keyed warnings match by key so a changing hull size or quantity keeps the same warning identified.
export const addedWarnings = (evaluation, base) => evaluation.warnings.filter((warning) => (TEXT_KEYED_WARNINGS.has(warning.key) ? !base.warnings.some((other) => other.text === warning.text) : !base.warnings.some((other) => other.key === warning.key)))

// The same as a text.
export const newWarnings = (evaluation, base) => addedWarnings(evaluation, base).map(({ text }) => text).join(' ')

// The verdict of a mission brief on every point, in the order of the points, as { verdict, text }. Null when the brief requires nothing.
export const judgeSweep = (brief, points) => {
  const { required, alternatives } = evaluateBrief(brief, points.map(({ input, evaluation }, index) => briefAlternative(index, String(input), evaluation)))

  if (!required.length) return null
  const judged = []

  for (const alternative of alternatives) judged[alternative.id] = { verdict: alternative.verdict, text: describeVerdict(alternative) }

  return judged
}

const unique = (lists) => [...new Set(lists.flat())].join('; ')

// The points of a finished or stopped run as CSV. Each row carries the design names, the fixed context, the standing of its figures and whether the run covered its whole range. An unknown figure is an empty cell.
export const sweepCsv = ({ family, name, sensor = null, outcome, fixed, brief }) => {
  const { points } = outcome.result
  const columns = sweepColumns(family)
  const judged = judgeSweep(brief, points)
  const inputLabel = family === SWEEP_FAMILY.FUEL ? 'Fuel asked for (L)' : 'Copies'
  const header = ['Fit', inputLabel, ...(sensor ? ['Sensor'] : []), ...columns.flatMap(({ label, unit, key, note }) => [`${label}${note ? `, ${note}` : ''}${unit ? ` (${unit})` : ''}`, ...(key ? [`${label} status`] : [])]), 'Mission brief', 'Brief details', 'Warnings', ...fixed.map(({ label }) => `Fixed: ${label}`), 'Assumptions', 'Missing', 'Sweep complete', 'Sweep']
  const rows = points.map((point, index) => {
    const { evaluation, input } = point
    const figures = columns.filter(({ key }) => key).map(({ key }) => evaluation.figures[key])
    const cells = columns.flatMap((column) => (column.key ? [shownFigure(evaluation, column), evaluation.figures[column.key].status] : [(column.read || column.text)(evaluation, point)]))

    return [name, input, ...(sensor ? [sensor.name] : []), ...cells, VERDICT_WORDS[judged ? judged[index].verdict : 'none'], judged ? judged[index].text : '', evaluation.warnings.map(({ text }) => text).join(' '), ...fixed.map(({ text }) => text), unique(figures.map(({ assumptions }) => assumptions)), unique([evaluation.missing, ...figures.map(({ inputs }) => inputs.missing)]), outcome.incomplete ? 'no' : 'yes', sweepLine(outcome)]
  })

  return [header, ...rows].map((row) => csvLine(row)).join('\n')
}
