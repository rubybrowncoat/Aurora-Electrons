import { makeReport, stat } from './design-export'
import { MISSILE_RULES, SENSOR_RULES } from './design-rules'
import { DESIGN_LINES, rowOf } from './missile-designer'
import { GOALS, matchSummary, resultsOf, usedTechLines } from './missile-optimizer'
import { STATUS, combine, getRule, ofRule, registerRule, unavailable } from './provenance'
import { markHypothetical } from './tech-scenarios'

const accounting = getRule(MISSILE_RULES.accounting)
const deviation = registerRule({
  id: 'missileDesigner.deviation',
  versions: accounting.versions,
  units: '%',
  verification: STATUS.ASSUMED,
  note: 'The greatest percentage difference from the reference missile in speed, range or damage. The search compares only positive reference figures.',
})

const column = (key, label = rowOf(key).label, unit = rowOf(key).unit) => Object.freeze({ key, label, unit })
const components = ['engines', 'engineMsp', 'thrust', 'fuelMsp', 'warheadMsp', 'eccm', 'terminal']
const performance = ['size', 'speed', 'maxRange', 'damage', 'hitChance', 'cost', 'planner', 'endurance', 'signature', 'sensorRange', 'reach']

export const MISSILE_COLUMNS = Object.freeze([
  column('size'),
  column('speed'),
  column('maxRange'),
  column('damage', 'Total warhead damage', ''),
  column('warheads', 'Warheads carried'),
  column('hitChance'),
  column('cost'),
  column('costPerWarhead', 'Cost per warhead', 'BP'),
  column('deviation', 'Deviation', '%'),
  column('planner'),
  column('endurance'),
  column('signature'),
  column('sensorRange'),
  column('reach'),
  ...components.map((key) => column(key)),
  column('laser', 'Laser warhead (1 if fitted)'),
])

// Keep the levels and pinned design of the run. Two different saved missiles can seed exactly the same search.
export const missileContext = (baseline, resolution, fields, baseDraft) => {
  const levels = []

  for (const line of usedTechLines({ fields, baseDraft })) {
    const type = DESIGN_LINES[line]
    const resolved = resolution[type]

    if (resolved && resolved.level) {
      levels.push({ line, type, id: resolved.level.id, name: resolved.level.name, kind: resolved.hypothetical ? 'hypothetical' : 'researched' })
    }
  }

  return Object.freeze({ baseline, levels })
}

const figure = (result) => stat(result.value, result)

// A swept quantity is an input to the accounting, not an estimate of its output.
const component = (key, value, assumptions, missing) => {
  const rule = key === 'thrust' ? getRule(MISSILE_RULES.engine) : accounting

  return stat(value, { rule: rule.id, versions: rule.versions, status: value === null ? STATUS.UNAVAILABLE : assumptions.length ? STATUS.ASSUMED : STATUS.CONFIRMED, assumptions, missing: value === null ? [missing] : [] })
}

const sensorFields = ({ rangeKm, reason, reachKm, reachReason }, notes) => {
  const sensor = (value, missing, rule) => figure(markHypothetical(value === null ? unavailable({ rule, missing: [missing] }) : ofRule({ value, rule }), notes))

  return { sensorRange: sensor(rangeKm, reason, accounting.id), reach: sensor(reachKm, reachReason, SENSOR_RULES.detection) }
}

const candidateRow = (input, entry, index, sensors) => {
  const { values, figures } = entry
  const results = resultsOf(input, entry)
  const { arrivalGap } = results
  const fields = {}

  for (const [key, result] of Object.entries(results)) {
    if (key !== 'arrivalGap') fields[key] = figure(result)
  }

  // Endurance and range share the same staged-flight qualification.
  fields.endurance = stat(figures.endurance, results.maxRange)
  fields.signature = figure(markHypothetical(ofRule({ rule: SENSOR_RULES.detection, value: figures.signature, units: 'HS' }), input.techNotes))
  fields.deviation = figure(figures.deviation ? combine({ rule: deviation.id, parts: Object.fromEntries(Object.keys(figures.deviation.parts).map((key) => [key, results[key]])), compute: () => figures.deviation.greatest * 100 }) : unavailable({ rule: deviation.id, missing: ['The search did not match a reference missile.'] }))
  Object.assign(fields, sensors)

  for (const key of components) {
    fields[key] = component(key, values[key], input.techNotes)
  }

  fields.warheads = component('warheads', figures.warheadsCarried, input.techNotes)
  fields.laser = component('laser', Number(values.laser), input.techNotes)

  // Keep the goal-specific timing beside the candidate without changing the columns of saved comparisons.
  const inputs = arrivalGap ? { ...values, arrivalGapSeconds: figure(arrivalGap) } : values
  const name = `${GOALS[input.goal].label} ${index + 1}${arrivalGap ? ` (${Number(arrivalGap.value.toPrecision(6))} s)` : ''}`

  return { id: entry.id, name, origin: input.techNotes.length ? 'Next tech' : 'Researched tech', inputs, fields }
}

// Use the same rebuilt figures as referenceOfColumn. A stored number is not a substitute for one the rules cannot calculate.
const savedRow = (baseline) => {
  const { savedId, name, inputs, figures, evaluation } = baseline
  const candidate = evaluation.candidate
  const fields = {}

  for (const key of performance) {
    const { result, verdict, reason } = figures[key]
    const unsupported = verdict === 'unsupported' || (key === 'planner' && figures.damage.verdict === 'unsupported') || (candidate.groundPod && ['signature', 'hitChance'].includes(key))

    fields[key] = unsupported || (result.value === null && !result.inputs.missing.length) ? figure(unavailable({ rule: result.rule.id, missing: [reason || `The saved missile's ${rowOf(key).label.toLowerCase()} is not supported.`], assumptions: result.assumptions })) : figure(result)
  }

  for (const key of components) {
    const cell = inputs[key]
    const value = key === 'engines' ? candidate.engines : cell.value

    fields[key] = component(key, value, key === 'thrust' && value !== null ? [cell.basis] : [], cell.note || `The saved missile has no known ${rowOf(key).label.toLowerCase()}.`)
  }

  const carried = candidate.warheadMsp > 0 ? candidate.warheads : 0

  fields.warheads = component('warheads', carried, [])
  fields.laser = component('laser', Number(candidate.options.laser), [])
  fields.costPerWarhead = figure(carried && fields.cost.value !== null ? combine({ rule: accounting.id, parts: { cost: figures.cost.result }, compute: ({ cost }) => cost / carried }) : unavailable({ rule: accounting.id, missing: carried ? fields.cost.missing : ['A missile with no warhead has no cost per warhead.'] }))
  fields.deviation = figure(unavailable({ rule: deviation.id, missing: ['The saved missile is not a search candidate.'] }))

  return { id: `saved:${savedId}`, name: name || `Missile ${savedId}`, origin: 'Saved missile', inputs: { savedId, candidate }, fields }
}

export const missileReport = ({ outcome, baseline = null, levels = [] }) => {
  const { result, descriptor: { input } } = outcome
  const { targetSpeed, jammer, modifier, pd, targetSignature } = input.scenario
  const target = [targetSpeed === null ? '' : `Target speed ${targetSpeed} km/s`, jammer === null ? '' : `Missile jammer ${jammer}`, modifier === null ? '' : `Tactical modifier ${modifier}`, pd === null ? '' : `Point defence ${pd} km/s`, targetSignature === null ? '' : `Target signature ${targetSignature} HS`].filter(Boolean).join('; ')
  const pinned = baseline && baseline.valid ? savedRow(baseline) : null
  const sensors = result && result.entries.length ? sensorFields(result.sensor, input.techNotes) : null
  const rows = result ? result.entries.map((entry, index) => candidateRow(input, entry, index, sensors)) : []
  const assumptions = [target, ...input.techNotes, ...(pinned ? baseline.assumptions : [])].filter(Boolean)

  if (input.match) assumptions.push(matchSummary(input), GOALS.decoy.objective, GOALS.decoy.ties)

  return makeReport({ kind: 'missile', outcome, scenario: { levels }, brief: null, columns: MISSILE_COLUMNS, baseline: pinned, rows, assumptions })
}

export const missileSummaryLines = ({ fields }, format) => {
  const part = (key, label, suffix = '') => {
    const value = fields[key].value

    return Number.isFinite(value) ? `${label}${format(Number(value.toPrecision(10)))}${suffix}` : ''
  }
  const line = (...parts) => parts.filter(Boolean).join('    ')

  return [
    line(part('size', 'Size ', ' MSP'), part('speed', 'Speed ', ' km/s'), part('cost', 'Cost ', ' BP')),
    line(part('maxRange', 'Range ', ' km'), part('endurance', 'Endurance ', ' s'), part('fuelMsp', 'Fuel ', ' MSP')),
    line(part('engines', 'Engines '), part('engineMsp', 'Engine size ', ' MSP'), part('thrust', 'Thrust ', '×')),
    line(part('warheads', fields.laser.value === 1 ? 'Laser warheads ' : 'Warheads '), part('damage', 'Total warhead damage '), part('hitChance', 'Estimated hit chance ', '%')),
    line(part('eccm', 'ECCM '), part('terminal', 'Terminal guidance ', '×'), part('signature', 'Signature ', ' HS')),
    line(part('sensorRange', 'Active sensor ', ' km'), part('reach', 'Against target ', ' km')),
  ].filter(Boolean)
}
