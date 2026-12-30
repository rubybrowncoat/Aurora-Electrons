// What the Sensor Planner shows of the results of utilities/sensor-planner.js: the sizing table by resolution, the beam fire control axes and multiplier table, and the tiles, each figure a provenance result of its own so that every cell can carry its mark. A part of a result keeps the status, rule, inputs and assumptions of the whole, and a part the result does not have (a size where no legal size reaches the range) is unavailable, never 0. `format(value, decimals)` writes a number.
import { SENSOR_COMPONENT_TYPES } from './design-data'
import { SENSOR_RULES } from './design-rules'
import { entered } from './missile-hit'
import { STATUS, combine, envelope, isAvailable, ofRule, unavailable } from './provenance'
import { CONDITIONS, EFFECTS } from './sensor-redundancy'

// A sensitivity, range, resolution or signature as typed: blank or not above 0 is null (unknown), anything else an assumed result that the reach rules lend their provenance from.
export const typedFigure = (value, name, units) => {
  const number = entered(value)

  if (number === null || !(number > 0)) {
    return null
  }

  return envelope({ value: number, status: STATUS.ASSUMED, rule: SENSOR_RULES.detection, units, inputs: { present: [name] }, assumptions: [`${name} is typed, not read from the save`] })
}

// The mode of the Sensor Planner that shows a component design of `typeId` (the component type of the save): active for an active sensor or a missile fire control, passive for a thermal or EM sensor, beam for a beam fire control, null for any other component.
export const sensorModeOf = (typeId) => {
  if (typeId === SENSOR_COMPONENT_TYPES.active || typeId === SENSOR_COMPONENT_TYPES.missileFireControl) {
    return 'active'
  }

  if (typeId === SENSOR_COMPONENT_TYPES.thermal || typeId === SENSOR_COMPONENT_TYPES.em) {
    return 'passive'
  }

  return typeId === SENSOR_COMPONENT_TYPES.beamFireControl ? 'beam' : null
}

const UNKNOWN = 'Unknown'

// The part `select` takes of a result's value as a result of its own: unavailable when the result is, or when the part is not a number.
export const part = (result, select, { units, missing = 'the figure' } = {}) => {
  if (!result || !isAvailable(result)) {
    return result || unavailable({ rule: SENSOR_RULES.sizing, missing: [missing], units })
  }

  const value = select(result.value)

  if (!Number.isFinite(value)) {
    return unavailable({ rule: result.rule.id, present: result.inputs.present, missing: [missing], units, assumptions: result.assumptions })
  }

  return envelope({ value, status: result.status, rule: result.rule.id, inputs: result.inputs, units, assumptions: result.assumptions })
}

// The sum of the search sensor's and the fire control's part as a result: unavailable when either is.
const total = (search, fireControl, units) => combine({ rule: SENSOR_RULES.active, parts: { search, fireControl }, compute: (values) => values.search + values.fireControl, units })

// What a row of the sizing table says about itself: the verdict in words, never a figure.
const rowVerdict = (row) => {
  if (!isAvailable(row.search.sizing) && !isAvailable(row.fireControl.sizing)) {
    return UNKNOWN
  }

  if (row.feasible) {
    return 'Meets the range'
  }

  const failing = row.failing || []

  if (failing.length === 2) {
    return 'No legal search sensor or fire control size reaches the range'
  }

  return failing[0] === 'fireControl' ? 'No legal fire control size reaches the range' : 'No legal search sensor size reaches the range'
}

// One member of a pair, the search sensor or the fire control, as results of its own.
const memberOf = (member) => ({
  size: member.size,
  reach: member.reach,
  cost: member.cost,
  uridium: part(member.design, (value) => value.uridium, { units: 'Uridium', missing: 'a design at a legal size' }),
  corbomite: part(member.design, (value) => value.corbomite, { units: 'Corbomite', missing: 'a design at a legal size' }),
  crew: part(member.design, (value) => value.crew, { units: 'crew', missing: 'a design at a legal size' }),
})

// What the sizing still needs typed, as one line in place of a table of Unknown rows (`request` of `activeSizing`; none for a sizing that is only rows): empty once the target's signature and the wanted range are both known.
export const sizingEmpty = (request) => {
  if (!request) {
    return ''
  }

  const missing = [isAvailable(request.signature) ? null : 'the target size', request.wantedRangeKm === null ? 'the wanted range' : null].filter(Boolean)

  return missing.length ? `Type ${missing.join(' and ')} to size a pair.` : ''
}

// The rows of the sizing table, one for each legal resolution: the pair that reaches the wanted range at it.
export const sizingRows = (sizing) => sizing.rows.map((row) => {
  const search = memberOf(row.search)
  const fireControl = memberOf(row.fireControl)

  return {
    key: String(row.resolution),
    resolution: row.resolution,
    resolutionResult: part(row.search.sizing, () => row.resolution, { units: 'HS', missing: 'the target and the range' }),
    search,
    fireControl,
    totalHS: row.totalHS,
    totalCost: row.totalCost,
    uridium: total(search.uridium, fireControl.uridium, 'Uridium'),
    corbomite: total(search.corbomite, fireControl.corbomite, 'Corbomite'),
    crew: total(search.crew, fireControl.crew, 'crew'),
    reach: row.reach,
    feasible: row.feasible === true,
    best: row.best === true,
    selected: row.selected === true,
    limiting: row.limiting,
    failing: row.failing || [],
    verdict: rowVerdict(row),
  }
})

const million = (result, format, decimals) => (isAvailable(result) ? `${format(result.value / 1e6, decimals)} million km` : UNKNOWN)

// The tiles of the active mode: the range reached, the size needed, the best resolution and the cost, each with its mark. An input the planner could not use is named in the note of the first tile.
export const sizingTiles = (sizing, format) => {
  const { rangeReached, sizeNeeded, bestResolution, cost } = sizing.tiles
  const blank = sizing.problems.length ? sizing.problems.join(' ') : ''
  const text = (result, decimals, unit) => (isAvailable(result) ? `${format(result.value, decimals)} ${unit}` : UNKNOWN)

  return [
    { label: 'Range reached', hook: 'range-reached', value: million(rangeReached, format, 2), note: blank || 'The shorter of the search and fire control ranges against the target at the chosen resolution', result: rangeReached },
    { label: 'Size needed', hook: 'size-needed', value: text(sizeNeeded, 2, 'HS'), note: 'The search sensor and the fire control together', result: sizeNeeded },
    { label: 'Best resolution', hook: 'best-resolution', value: text(bestResolution, 0, 'HS'), note: sizing.bestBasis === 'size' ? 'The smallest pair, as none of them has a cost' : 'The pair with the lowest cost', result: bestResolution },
    { label: 'Cost', hook: 'pair-cost', value: text(cost, 1, 'BP'), note: 'The pair at the chosen resolution, with the hardening and ECCM levels in use', result: cost },
  ]
}

// A beam fire control axis in words: whether a multiplier reaches what is wanted, and the cap. `format(value, decimals)` writes a number.
const axisVerdict = (axis, noun, format) => {
  if (axis.status === 'unavailable') {
    return `Unknown: the ${noun} wanted is not typed`
  }

  if (axis.beyondCap) {
    return `Beyond the cap: a range above ${format(axis.capKm, 0)} km cannot be reached`
  }

  if (axis.status === 'beyond-largest') {
    return `No legal ${noun} multiplier reaches it`
  }

  return axis.status === 'minimum-bound' ? `Even the smallest ${noun} multiplier reaches it` : `Reached with a ${noun} multiplier of ${axis.multiplier}`
}

// One requirement of a beam fire control as a table row: what is wanted, the multiplier that reaches it and what that multiplier reaches, each a result, and the verdict in words.
const axisRow = ({ key, label, unit, noun, axis, format }) => ({
  key,
  label,
  unit,
  axis,
  wanted: part(axis.result, () => axis.wanted, { units: unit, missing: `the ${noun} wanted` }),
  multiplier: part(axis.result, () => axis.multiplier, { missing: `a ${noun} multiplier that reaches it` }),
  reach: part(axis.result, () => axis.reachKm, { units: unit, missing: `a ${noun} multiplier that reaches it` }),
  verdict: axisVerdict(axis, noun, format),
})

// The two requirements of a beam fire control as table rows: the range and the tracking speed.
export const axisRows = (beam, format) => [
  axisRow({ key: 'range', label: 'Range', unit: 'km', noun: 'range', axis: beam.range, format }),
  axisRow({ key: 'tracking', label: 'Tracking speed', unit: 'km/s', noun: 'tracking', axis: beam.tracking, format }),
]

// The multiplier table of a beam fire control, one row for each pair of multipliers, each figure a part of the design.
export const multiplierRows = (beam) => beam.table.rows.map((row, index) => ({
  key: `${row.rangeMultiplier}-${row.trackingMultiplier}-${index}`,
  rangeMultiplier: row.rangeMultiplier,
  trackingMultiplier: row.trackingMultiplier,
  proposed: row.proposed === true,
  capped: row.rangeCapped === true,
  wasted: row.wastedMultiplier === true,
  range: part(row.design, (value) => value.rangeKm, { units: 'km', missing: 'a design at these multipliers' }),
  tracking: part(row.design, (value) => value.trackingKmS, { units: 'km/s', missing: 'a design at these multipliers' }),
  size: part(row.design, (value) => value.sizeHS, { units: 'HS', missing: 'a design at these multipliers' }),
  cost: part(row.design, (value) => value.cost, { units: 'BP', missing: 'a design at these multipliers' }),
  crew: part(row.design, (value) => value.crew, { units: 'crew', missing: 'a design at these multipliers' }),
  uridium: part(row.design, (value) => value.uridium, { units: 'Uridium', missing: 'a design at these multipliers' }),
  corbomite: part(row.design, (value) => value.corbomite, { units: 'Corbomite', missing: 'a design at these multipliers' }),
}))

// The tiles of the beam mode: the range, the tracking speed, the size and the cost of the fire control that meets the request.
export const beamTiles = (beam, format) => {
  const { range, tracking, size, cost } = beam.tiles
  const text = (result, decimals, unit) => (isAvailable(result) ? `${format(result.value, decimals)} ${unit}` : UNKNOWN)

  return [
    { label: 'Range', hook: 'beam-range', value: text(range, 0, 'km'), note: 'Never above the cap of 1,400,000 km', result: range },
    { label: 'Tracking speed', hook: 'beam-tracking', value: text(tracking, 0, 'km/s'), note: 'The tracking multiplier times the speed rating', result: tracking },
    { label: 'Size', hook: 'beam-size', value: text(size, 2, 'HS'), note: beam.restriction.label, result: size },
    { label: 'Cost', hook: 'beam-cost', value: text(cost, 1, 'BP'), note: 'With the hardening and ECCM levels in use', result: cost },
  ]
}

// ---------- what a fleet still detects after a loss ----------

// The five kinds of utilities/sensor-redundancy.js as they are named, and what is said when nothing of one is left.
export const FLEET_KINDS = Object.freeze({
  active: Object.freeze({ label: 'Active detection', lost: 'No active detection left' }),
  thermal: Object.freeze({ label: 'Thermal awareness', lost: 'No thermal awareness left' }),
  em: Object.freeze({ label: 'EM awareness', lost: 'No EM awareness left' }),
  missileFireControl: Object.freeze({ label: 'Missile fire control', lost: 'No missile fire control left' }),
  beamFireControl: Object.freeze({ label: 'Beam fire control', lost: 'No beam fire control left' }),
})

// The state of a sensor in words, and in the words a count of sensors takes.
export const SENSOR_STATES = Object.freeze({
  [CONDITIONS.working]: Object.freeze({ label: 'Working', counted: 'working' }),
  [CONDITIONS.damaged]: Object.freeze({ label: 'Damaged', counted: 'damaged' }),
  [CONDITIONS.carried]: Object.freeze({ label: 'In a hangar', counted: 'in a hangar' }),
  [CONDITIONS.off]: Object.freeze({ label: 'Switched off', counted: 'switched off' }),
  [CONDITIONS.limit]: Object.freeze({ label: 'Above resolution limit', counted: 'above the resolution limit' }),
  [CONDITIONS.weak]: Object.freeze({ label: 'Rated below 1', counted: 'rated below 1' }),
  [CONDITIONS.unknown]: Object.freeze({ label: 'Unknown', counted: 'of unknown state' }),
})

const HELD_LABELS = Object.freeze({ covers: 'Reaches the target', short: 'Falls short', none: 'Nothing to reach it with', unknown: UNKNOWN })

const MILLION = 1e6

// Short ranges to the thousand km, those of 100 million km and more to a tenth of a million.
const millionKm = (km, format) => `${format(km / MILLION, km < 100 * MILLION ? 3 : 1)} million km`

// The longest range of a standing as text with the result behind it: none, unknown (with what is missing), or the range, a lower bound while a sensor of unknown state could reach further. Never 0 for none or unknown.
export const standingView = (standing, format) => {
  if (!standing.any) {
    return { text: 'None', result: null }
  }

  if (!standing.best) {
    const { range } = standing.openEntry

    return { text: UNKNOWN, result: isAvailable(range) ? unavailable({ rule: range.rule.id, missing: ['whether the sensor works, which the save does not say'], units: 'km' }) : range }
  }

  return { text: `${standing.open ? 'At least ' : ''}${millionKm(standing.km, format)}`, result: standing.best.range }
}

// What a loss leaves, as `{ text, detail, result, tone }`: `detail` how much shorter the range gets, `tone` a theme colour name or ''; `idle` marks a loss of nothing that counts.
export const lossView = (loss, kind, format) => {
  switch (loss.effect) {
    case EFFECTS.idle: return { text: 'Not counted', detail: '', result: null, tone: '', idle: true }
    case EFFECTS.none: return { text: 'No change', detail: '', result: null, tone: '' }
    case EFFECTS.lost: return { text: FLEET_KINDS[kind].lost, detail: '', result: null, tone: 'error' }
    case EFFECTS.unknown: return { text: UNKNOWN, detail: '', result: null, tone: '' }
    default: return { text: `${millionKm(loss.after.km, format)} left`, detail: `${millionKm(loss.byKm.value, format)} shorter`, result: loss.byKm, tone: 'warning' }
  }
}

// Whether a kind reaches the stated distance, in words; empty while no distance is stated.
export const heldText = (held) => (held === null ? '' : HELD_LABELS[held])

// The coverage of a fleet as table rows, one for each kind: how many sensors count, why the others do not, the range, and the gravest loss of one sensor.
export const coverageRows = (redundancy, format) => redundancy.kinds.map((kind) => {
  const others = Object.entries(kind.conditions).filter(([condition, number]) => condition !== CONDITIONS.working && number > 0).map(([condition, number]) => `${format(number, 0)} ${SENSOR_STATES[condition].counted}`)
  const { worst, worstEntry, backing } = kind
  const unreadText = (number) => `${format(number, 0)} ${number === 1 ? 'ship' : 'ships'} with unknown components`

  return {
    key: kind.key,
    label: FLEET_KINDS[kind.key].label,
    // What the Working column says: how many of how many, none, or unknown where only ships that cannot be read could carry one.
    workingText: kind.mounted ? `${format(kind.conditions.working, 0)} of ${format(kind.mounted, 0)}` : kind.unread ? UNKNOWN : 'None aboard',
    counted: kind.mounted > 0,
    others: [...others, ...(kind.unread ? [unreadText(kind.unread)] : []), ...(backing.unknown ? [`${format(backing.unknown, 0)} of unknown state in the counted fleets`] : []), ...(backing.unread ? [`${unreadText(backing.unread)} in the counted fleets`] : [])].join(', '),
    range: standingView(kind.standing, format),
    held: kind.held,
    heldText: heldText(kind.held),
    worst: worst ? lossView(worst, kind.key, format) : null,
    worstName: worst && worst.effect !== EFFECTS.none ? [worstEntry.name, worstEntry.shipName].filter(Boolean).join(', ') : '',
    dropped: Boolean(worst) && worst.dropped,
  }
})

const stored = (value, name, rule, units) => ofRule({ rule, value, units, inputs: { present: [name] } })

// The state of a sensor aboard a ship in words, with how many copies work where some do not.
const stateText = (sensor) => (sensor.condition === CONDITIONS.working && sensor.working < sensor.mounted ? `${sensor.working} of ${sensor.mounted} working` : SENSOR_STATES[sensor.condition].label)

// The sensors of a fleet as table rows, in the order of the redundancy (gravest loss first).
export const sensorRows = (redundancy, format) => redundancy.sensors.map((sensor, order) => {
  const counted = sensor.condition === CONDITIONS.working || sensor.condition === CONDITIONS.unknown
  const passive = sensor.kind === 'thermal' || sensor.kind === 'em'
  const rule = passive ? SENSOR_RULES.passive : sensor.kind === 'beamFireControl' ? SENSOR_RULES.beam : SENSOR_RULES.active
  const sensitivity = passive && sensor.sensitivity === null

  return {
    key: sensor.key,
    order,
    shipName: sensor.shipName,
    className: sensor.className,
    componentId: sensor.elint ? null : sensor.componentId,
    name: sensor.name,
    // The last word apart, so that what follows the name stays on its line.
    nameStart: sensor.name.slice(0, sensor.name.lastIndexOf(' ') + 1),
    nameEnd: sensor.name.slice(sensor.name.lastIndexOf(' ') + 1),
    copies: sensor.mounted,
    kind: sensor.kind,
    kindLabel: FLEET_KINDS[sensor.kind].label,
    condition: sensor.condition,
    state: stateText(sensor),
    ratingText: sensitivity ? 'Sensitivity unknown' : passive ? `Sensitivity ${format(sensor.sensitivity, 2)}` : millionKm(sensor.rangeKm, format),
    ratingResult: sensitivity ? unavailable({ rule, missing: ['how many modules are undamaged'] }) : stored(passive ? sensor.sensitivity : sensor.rangeKm, passive ? 'the stored sensitivity' : 'the stored range', rule, passive ? '' : 'km'),
    resolution: sensor.resolution,
    eccm: sensor.eccm,
    km: sensor.km,
    rangeText: isAvailable(sensor.range) ? millionKm(sensor.km, format) : UNKNOWN,
    range: sensor.range,
    counted,
    loss: lossView(sensor.loss, sensor.kind, format),
    effect: sensor.loss.effect,
    dropped: sensor.loss.dropped,
  }
})

// The ships of a fleet that carry a sensor that counts, as table rows: what is left of each kind aboard when the whole ship is lost, and of a kind that does not count why it does not.
export const shipLossRows = (redundancy, format) => redundancy.ships.map((ship) => ({
  key: String(ship.shipId),
  shipName: ship.shipName,
  className: ship.className || 'Unknown class',
  losses: Object.fromEntries(Object.entries(ship.losses).map(([kind, loss]) => {
    const view = lossView(loss, kind, format)

    return [kind, { ...view, detail: loss.effect === EFFECTS.idle ? ship.conditions[kind].map((condition) => SENSOR_STATES[condition].label).join(', ') : view.detail, dropped: loss.dropped }]
  })),
}))

const PLACES = Object.freeze({ fleet: 'Fleet', colony: 'Colony', missile: 'Missile in flight' })
const SHARED = Object.freeze({ active: 'Active', thermal: 'Thermal', em: 'EM' })

// The other sources of the race in the system as table rows, with the kinds each shares in words.
export const sourceRows = (sources, format) => sources.map((source) => ({
  ...source,
  placeText: PLACES[source.place],
  shares: Object.entries(SHARED).filter(([kind]) => source[kind] || source.open.includes(kind)).map(([kind, label]) => (source[kind] ? label : `${label} (state unknown)`)).join(', '),
  activeText: source.activeRangeKm !== null ? millionKm(source.activeRangeKm, format) : source.open.includes('active') ? UNKNOWN : 'None',
  distanceText: millionKm(source.distanceKm, format),
}))
