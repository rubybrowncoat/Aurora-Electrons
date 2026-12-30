import { planProblems } from './class-plan'
import { FIGURES as SHOWN } from './class-plan-view'
import { MINERALS } from './design-data'
import { makeReport, stat } from './design-export'
import { TONS_PER_HS } from './design-rules'
import { valueOrNull } from './provenance'

const OWN = Object.freeze({ commercial: { label: 'Commercial (1 if commercial, 0 if military)', unit: '' }, armourLayers: { label: 'Armour layers', unit: '' } })
const FIGURES = Object.freeze(['tons', 'sizeHS', 'costBP', 'commercial', 'crew', 'deploymentMonths', 'armourLayers', 'armourWidth', 'speedKmS', 'rangeKm', 'enduranceHours', 'fuelLitres', 'enginePower', 'powerDemand', 'powerOutput', 'maintenanceLife', 'failureRate', 'msp', 'crossSectionHS', 'thermal', 'em', 'jumpCapacityHS', 'cargoTons', 'hangarHS'].map((key) => Object.freeze({ key, label: (OWN[key] || SHOWN[key]).label, unit: OWN[key] ? OWN[key].unit : SHOWN[key].stored })))

export const CLASS_COLUMNS = Object.freeze([...FIGURES, ...MINERALS.map((key) => ({ key, label: key, unit: 'units' }))])

const read = (result, compute = (value) => value) => {
  const value = valueOrNull(result)

  return stat(value === null ? null : compute(value), result)
}

// A figure read out of another result keeps the basis of that result. A hull that does not settle has no results but its size, which names what is missing.
const fieldsOf = ({ figures, hull, classification, maintenance }) => {
  const { sizeHS } = figures
  const derived = {
    tons: read(sizeHS, (value) => value * TONS_PER_HS),
    armourLayers: read(hull?.result ?? sizeHS, ({ layers }) => layers),
    commercial: read(classification?.result ?? sizeHS, (value) => Number(value === 'commercial')),
  }
  const minerals = maintenance?.totals.results.minerals ?? sizeHS

  return {
    ...Object.fromEntries(FIGURES.map(({ key }) => [key, derived[key] || read(figures[key])])),
    ...Object.fromEntries(MINERALS.map((name) => [name, read(minerals, (amounts) => amounts[name])])),
  }
}

const originOf = ({ saved, plan }) => (saved ? 'Saved class' : `${plan.baseId === null ? 'Blank hull' : 'Alternative'}${plan.manual.length ? ' with manual parts' : ''}`)

const rowOf = ({ id, name, saved = false, plan, evaluation }) => ({
  id: String(id),
  name,
  origin: originOf({ saved, plan }),
  inputs: { plan, fittings: evaluation.entries.map(({ component, count, role }) => ({ id: component.id, name: component.name, count, role })), warnings: evaluation.warnings.map(({ text }) => text) },
  fields: fieldsOf(evaluation),
})

// The comparison of [{ id, name, saved, plan, evaluation }], the baseline first, or null for none. The fittings are those of the finished ship, with the crew quarters, armour and any Bridge or sized drive the plan does not list itself.
export const classReport = ({ designs, scenario = {}, assumptions = [] }) => {
  if (!designs.length) return null
  const [baseline, ...rows] = designs.map((design) => rowOf(design))

  return makeReport({ kind: 'class', scenario, columns: CLASS_COLUMNS, baseline, rows, assumptions })
}

const text = (value) => typeof value === 'string' && value.trim() !== ''

// The figures of a file are those of the save it was made from, so only its inputs can be checked.
export const checkClassRow = ({ inputs: { plan, fittings, warnings } }) => {
  if (planProblems(plan).length || !Array.isArray(fittings) || !fittings.every((fitting) => text(fitting?.name) && fitting.count > 0) || !Array.isArray(warnings) || !warnings.every(text)) throw new Error('The file does not hold the fittings of a class design.')
}

export const classSummaryLines = ({ fields, inputs: { plan, fittings, warnings } }, format) => {
  const part = (key, suffix = '', prefix = '') => {
    const value = fields[key].value

    return value === null ? '' : `${prefix}${format(Number(value.toPrecision(8)))}${suffix}`
  }
  const fitted = (key, suffix, prefix) => fields[key].value > 0 && part(key, suffix, prefix)
  const line = (...parts) => parts.filter(Boolean).join('    ')
  const type = fields.commercial.value

  return [
    fields.tons.value === null ? `Not worked out, missing: ${fields.tons.missing.join('; ')}` : '',
    line(type === null ? '' : type ? 'Commercial' : 'Military', part('tons', ' tons'), part('crew', ' crew'), part('costBP', ' BP'), part('speedKmS', ' km/s')),
    line(part('armourLayers', '', 'Armour layers '), part('armourWidth', '', 'Armour width '), fitted('jumpCapacityHS', ' HS', 'Jump capacity '), fitted('cargoTons', ' tons', 'Cargo '), fitted('hangarHS', ' HS', 'Hangar ')),
    line(part('fuelLitres', ' L', 'Fuel '), part('rangeKm', ' km', 'Range '), part('enduranceHours', ' hours at full power', 'Endurance ')),
    line(part('maintenanceLife', ' years (supply series)', 'Expected maintenance life '), part('failureRate', '%', 'AFR '), part('msp', '', 'MSP '), part('deploymentMonths', ' months', 'Planned deployment ')),
    line(part('crossSectionHS', ' HS', 'Cross-section '), part('thermal', '', 'Thermal '), part('em', '', 'EM ')),
    // The game counts armour in fractions of a component, which says less than its layers.
    ...fittings.map(({ name, count, role }) => role === 'armour' ? `${name}${plan.noArmour ? '' : `, layers: ${format(plan.layers)}`}` : `${format(count)} × ${name}${role === 'manual' ? ' (manual)' : ''}`),
    ...warnings,
  ].filter(Boolean)
}
