// What the Class Planner page draws from the plans and evaluations of utilities/class-plan.js: the rows of the parts list, the named groups of figures, the differences between two fits, and the edits of a plan. A plan is never changed in place: each edit returns a new one, so an evaluation can be kept by the plan it was made from.

import { COMPONENT_TYPES, componentTypeLabel } from './design-data'
import { TONS_PER_HS } from './design-rules'
import { roundToDecimal } from './math'
import { KM_PER_BN } from './mission-briefs'
import { isAvailable } from './provenance'

const figure = (label, unit = '', digits = 0, { key = null, scale = 1, stored = unit, short = label, note = '' } = {}) => ({ key, label, short, unit, digits, scale, stored, note })

// Every figure of a planned class by name: `key` is the figure of an evaluation, shown over `scale` in `unit` with at most `digits` decimals. `short` heads a column of a table, `stored` is the unit before the scale, in which a comparison is exported, and `note` says what kind of figure it is where a column has no room for it.
export const FIGURES = Object.freeze(Object.fromEntries(Object.entries({
  tons: figure('Size', 't', 0, { key: 'sizeHS', scale: 1 / TONS_PER_HS, stored: 't' }),
  sizeHS: figure('Hull space', 'HS', 2),
  costBP: figure('Cost', 'BP', 1),
  armourWidth: figure('Armour width', 'columns'),
  armourHS: figure('Armour', 'HS', 2),
  armourBP: figure('Armour cost', 'BP', 1),
  shieldStrength: figure('Shield strength'),
  htk: figure('HTK'),
  enginePower: figure('Engine power', 'EP', 1),
  speedKmS: figure('Speed', 'km/s'),
  fuelLitres: figure('Fuel', 'L'),
  burnPerHour: figure('Burn at full power', 'L/h', 1),
  rangeKm: figure('Range', 'bn km', 2, { scale: KM_PER_BN, stored: 'km' }),
  enduranceHours: figure('Endurance at full power', 'days', 1, { scale: 24, stored: 'hours', short: 'Endurance' }),
  crew: figure('Crew'),
  deploymentMonths: figure('Planned deployment', 'months', 2),
  quartersDemand: figure('Housing needed', 't', 1),
  quartersCapacity: figure('Housing fitted', 't', 1),
  failureRate: figure('Annual failure rate', '%', 1, { short: 'Failure rate' }),
  msp: figure('Maintenance supplies', 'MSP', 0, { short: 'Supplies' }),
  repairCost: figure('Average repair', 'MSP', 1),
  maintenanceLife: figure('Expected maintenance life, supply series', 'years', 2, { short: 'Expected life', note: 'supply series' }),
  powerDemand: figure('Weapon demand', 'per 5 s', 2),
  powerOutput: figure('Reactor output', 'per 5 s', 2),
  crossSectionHS: figure('Cross-section', 'HS', 2),
  thermal: figure('Thermal at full power', '', 1, { short: 'Thermal' }),
  em: figure('EM of the shields', '', 1, { short: 'EM of shields' }),
  payloadHS: figure('Space beside propulsion', 'HS', 2),
  cargoTons: figure('Cargo', 't'),
  hangarHS: figure('Hangar', 'HS', 2),
  jumpCapacityHS: figure('Jump drive capacity', 'HS', 1),
  squadronSize: figure('Jump squadron', 'ships'),
  jumpRadiusKm: figure('Jump radius', 'km'),
}).map(([name, given]) => [name, Object.freeze({ ...given, name, key: given.key || name })])))

const group = (key, title, names) => Object.freeze({ key, title, rows: Object.freeze(names.map((name) => FIGURES[name])) })

export const FIGURE_GROUPS = Object.freeze([
  group('hull', 'Hull', ['tons', 'sizeHS', 'costBP', 'armourWidth', 'armourHS', 'armourBP', 'shieldStrength', 'htk']),
  group('propulsion', 'Propulsion', ['enginePower', 'speedKmS', 'fuelLitres', 'burnPerHour', 'rangeKm', 'enduranceHours']),
  group('crew', 'Crew', ['crew', 'deploymentMonths', 'quartersDemand', 'quartersCapacity']),
  group('maintenance', 'Maintenance', ['failureRate', 'msp', 'repairCost', 'maintenanceLife']),
  group('power', 'Weapon power', ['powerDemand', 'powerOutput']),
  group('signatures', 'Signatures', ['crossSectionHS', 'thermal', 'em']),
  group('capacity', 'Capacity', ['payloadHS', 'cargoTons', 'hangarHS', 'jumpCapacityHS', 'squadronSize', 'jumpRadiusKm']),
])

// The figures as the columns of a table, under their short labels.
export const SWEEP_COLUMNS = Object.freeze(Object.fromEntries(Object.values(FIGURES).map((given) => [given.name, Object.freeze({ ...given, label: given.short })])))

// What a table with the expected life says under it.
export const LIFE_NOTE = 'Expected life is a supply series: how long the full supplies should cover the expected failures without an overhaul.'

// The fewest decimals, `most` at the highest, that show every known value of a column as `most` would, so that its digits line up.
export const decimalsOf = (values, most) => {
  const known = values.filter(Number.isFinite)
  let digits = 0

  while (digits < most && known.some((value) => roundToDecimal(value, digits) !== roundToDecimal(value, most))) digits++

  return digits
}

// The figure a row shows, or null when it is not known.
export const shownFigure = (evaluation, { key, scale }) => {
  const result = evaluation && evaluation.figures[key]

  return isAvailable(result) && typeof result.value === 'number' ? result.value / scale : null
}

// The change from one shown figure to another, null when either is unknown or both read the same at `digits` decimals.
export const changeOf = (value, from, digits = 0) => {
  if (value === null || from === null || value === undefined || from === undefined) return null
  const change = Number((value - from).toFixed(digits))

  return change === 0 ? null : change
}

// Entries of { component, count } as "2 × name, 1 × name", empty for none.
export const countedNames = (entries, format = String) => entries.map(({ component, count }) => `${format(count)} × ${component.name}`).join(', ')

export const TYPE_WORDS = Object.freeze({ military: 'Military', commercial: 'Commercial', unavailable: 'Unknown' })

// ---- Edits -----------------------------------------------------------------------------------------------------------

export const withCount = (plan, id, count) => {
  const fitted = plan.parts.some((part) => part.id === id)

  if (!count) return { ...plan, parts: plan.parts.filter((part) => part.id !== id) }

  return { ...plan, parts: fitted ? plan.parts.map((part) => (part.id === id ? { id, count } : part)) : [...plan.parts, { id, count }] }
}

// A new part joins the fit once; one already fitted gains one more.
export const withPart = (plan, id) => {
  const fitted = plan.parts.find((part) => part.id === id)

  return withCount(plan, id, fitted ? fitted.count + 1 : 1)
}

export const withManual = (plan, given) => ({ ...plan, manual: plan.manual.some(({ id }) => id === given.id) ? plan.manual.map((item) => (item.id === given.id ? given : item)) : [...plan.manual, given] })

export const withoutManual = (plan, id) => ({ ...plan, manual: plan.manual.filter((item) => item.id !== id) })

// The name of an alternative that a propulsion set makes (class-links.js `propulsionPayload`).
export const PROPULSION_NAME = 'New propulsion'

// The first name of the form "Alternative n" no plan has, or of the form "New propulsion n" for a copy of one called that.
export const freeName = (names, source = '') => {
  const stem = new RegExp(`^${PROPULSION_NAME}( \\d+)?$`).test(source) ? PROPULSION_NAME : 'Alternative'
  let number = 1

  while (names.includes(`${stem} ${number}`) || (number === 1 && names.includes(stem))) number++

  return `${stem} ${number}`
}

// What a plan says, whatever order its parts were added in: two plans with the same text are the same fit under the same name.
export const planText = (plan) => {
  const ordered = (list) => [...list].sort((a, b) => String(a.id).localeCompare(String(b.id)))

  return JSON.stringify([plan.name, plan.baseId, plan.noArmour, plan.armourId, plan.layers, plan.months, ordered(plan.parts), ordered(plan.manual), plan.jump, plan.cloak])
}

// ---- The parts list ----------------------------------------------------------------------------------------------------

const GAME_FITTED = Object.freeze({ armour: 'Layers, heavier on a larger hull', quarters: 'Follows the crew and deployment', bridge: 'Added above 22 HS' })
const SIZED = Object.freeze({ jump: 'New drive, sized for the hull', cloak: 'New cloak, sized for the hull' })
const FIRST = Object.freeze(['armour', 'quarters', 'bridge', 'jump', 'cloak'])

const isSized = (plan, role) => Boolean(SIZED[role]) && plan[role].mode === 'sized'
// The rows the game or the planner sizes are not the plan's own: no control edits them.
const isFixed = (plan, { role }) => Boolean(GAME_FITTED[role]) || isSized(plan, role)

// Why a part of the plan is not in the finished fit.
const leftOut = (plan, component) => {
  if (component && component.type.key === 'jumpDrive' && isSized(plan, 'jump')) return 'Replaced by the new jump drive'
  if (component && component.type.key === 'cloakingDevice' && isSized(plan, 'cloak')) return 'Replaced by the new cloak'

  return plan.noArmour ? 'Left out: the hull has no armour' : 'Not in the finished fit'
}

const times = (value, count) => (Number.isFinite(value) && Number.isFinite(count) ? value * count : null)

// Power added by a reactor, or drawn each 5 s by a weapon as a negative figure. Null for a part that does neither, undefined for one whose figure is not known.
const powerOf = (component, count) => {
  const { powerOutput, rechargeRate } = component.quantities
  const reactor = component.type.key === 'reactor'
  const figure = reactor ? powerOutput : rechargeRate

  if (!reactor && !(component.type.key && COMPONENT_TYPES[component.type.id].quantities.some(({ name }) => name === 'rechargeRate'))) return null
  if (!Number.isFinite(figure)) return undefined

  return (reactor ? 1 : -1) * figure * count
}

const describe = (component, count) => (component ? { name: component.name, type: component.type.key ? componentTypeLabel(component.type.key) : 'Unspecified type', sizeHS: times(component.size.family === 'hs' ? component.size.value : null, count), cost: times(component.cost, count), crew: times(component.crew, count), power: powerOf(component, count), obsolete: Boolean(component.tech && component.tech.obsolete) } : { type: 'Unknown', sizeHS: null, cost: null, crew: null, power: undefined, obsolete: false })

// The rows of a fit in an order that an edit of a count does not change: what the game fits, then the parts by type and name, then the manual ones. A part of the saved class or one listed in `kept` stays as a row with a count of 0 once it is removed, so it can be put back and the keyboard keeps its place.
//
// `marks` gives what the open save has changed since the plan was saved, by component id as { name, text }. A row it names says so.
export const fittingRows = ({ plan, evaluation, base = null, baseEvaluation = null, components, kept = [], marks = {} }) => {
  const rows = new Map()
  const place = (key, given) => rows.set(key, { key, saved: 0, note: '', editable: false, ...given, mark: marks[given.id] ? marks[given.id].text : '' })
  // The game counts armour in fractions of a component, which says less than its layers.
  const layersOf = ({ noArmour, layers }) => (noArmour ? 1 : layers)
  const fitted = new Map(evaluation.entries.map((entry) => [`${entry.role}:${entry.component.id}`, entry]))

  for (const entry of evaluation.entries) {
    if (isFixed(plan, entry)) {
      const { component, count, role } = entry

      place(`${role}:${component.id}`, { role, id: component.id, count: role === 'armour' ? layersOf(plan) : count, note: GAME_FITTED[role] || SIZED[role], ...describe(component, count) })
    }
  }

  const counts = new Map(plan.parts.map(({ id, count }) => [id, count]))
  const baseCounts = new Map(base ? base.parts.map(({ id, count }) => [id, count]) : [])

  for (const id of new Set([...counts.keys(), ...baseCounts.keys(), ...kept])) {
    const component = components.get(id) || null
    const count = counts.get(id) || 0
    const entry = component && ['part', 'jump', 'cloak'].some((role) => fitted.has(`${role}:${id}`))
    const note = !component ? 'Not in this save' : count && !entry ? leftOut(plan, component) : ''

    place(`part:${id}`, { role: 'part', id, count, saved: baseCounts.get(id) || 0, note, left: Boolean(note), editable: true, ...describe(component, note ? 0 : count), ...(component ? {} : { name: marks[id] ? marks[id].name : `Component ${id}` }) })
  }

  for (const item of plan.manual) {
    const entry = fitted.get(`manual:${item.id}`)

    place(`manual:${item.id}`, { role: 'manual', id: item.id, count: item.count, manual: item, editable: true, note: 'Manual, hypothetical', ...(entry ? describe(entry.component, item.count) : describe(null, item.count)), name: item.name })
  }

  if (base && baseEvaluation) {
    // What the game fits to a hull that is not worked out is unknown, not none.
    const unsized = evaluation.status === 'resolved' ? 0 : null

    for (const entry of baseEvaluation.entries) {
      if (!isFixed(base, entry)) continue
      const { component, count, role } = entry
      const key = `${role}:${component.id}`
      const known = rows.get(key)

      const saved = role === 'armour' ? layersOf(base) : count

      if (known) known.saved = saved
      else place(key, { role, id: component.id, count: unsized, saved, note: GAME_FITTED[role] || SIZED[role], ...describe(component, unsized) })
    }
    for (const item of base.manual) {
      const known = rows.get(`manual:${item.id}`)

      if (known) known.saved = item.count
    }
  }

  const placeOf = ({ role }) => (role === 'manual' ? FIRST.length + 1 : FIRST.includes(role) ? FIRST.indexOf(role) : FIRST.length)

  return Object.freeze([...rows.values()].sort((a, b) => placeOf(a) - placeOf(b) || a.type.localeCompare(b.type) || a.name.localeCompare(b.name) || String(a.id).localeCompare(String(b.id))))
}

// ---- What the save stores -----------------------------------------------------------------------------------------------

const STORED = Object.freeze({ sizeHS: 'Size', costBP: 'Cost', crew: 'Crew', armourWidth: 'ArmourWidth', enginePower: 'EnginePower', speedKmS: 'MaxSpeed', fuelLitres: 'FuelCapacity', failureRate: 'BaseFailureChance', msp: 'MaintSupplies', powerDemand: 'RequiredPower', powerOutput: 'ReactorPower', crossSectionHS: 'ClassCrossSection', cargoTons: 'CargoCapacity', hangarHS: 'ParasiteCapacity', deploymentMonths: 'PlannedDeployment' })

// The figures the save stores for each class of the race, by class id and figure key, and whether the class is marked obsolete.
export const loadStoredFigures = async (database, { GameID, RaceID }) => {
  const [rows] = await database.query(`select ShipClassID, Obsolete, ${Object.values(STORED).join(', ')} from FCT_ShipClass where GameID = :GameID and RaceID = :RaceID`, { replacements: { GameID, RaceID } })

  return Object.freeze(Object.fromEntries(rows.map((item) => [item.ShipClassID, Object.freeze({ obsolete: item.Obsolete === 1, ...Object.fromEntries(Object.entries(STORED).map(([key, column]) => [key, item[column]])) })])))
}

// Whether a figure of the saved class reads otherwise than the save stores it. The save cuts engine power and reactor output to whole numbers, and its hull and BP carry the rounding of a long sum.
export const disagrees = (result, stored) => {
  if (!isAvailable(result) || typeof result.value !== 'number' || !Number.isFinite(stored)) return false

  return Math.abs(result.value - stored) > 1e-4 * Math.max(1, Math.abs(stored)) && Math.trunc(result.value) !== stored
}

// ---- Tables of one swept input --------------------------------------------------------------------------------------------

const ROWS_BELOW = 3
const ROWS_ABOVE = 6

// The whole numbers around `value` a table tries, never below `least`: every one near a small count, wider steps around a large one.
export const around = (value, least) => {
  const step = Math.max(1, Math.round(value / 10))

  return [...new Set(Array.from({ length: ROWS_BELOW + ROWS_ABOVE + 1 }, (_item, index) => Math.max(least, value + (index - ROWS_BELOW) * step)))]
}
