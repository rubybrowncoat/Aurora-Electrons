// Whether a ship class is military or commercial, with every reason and the rows behind it. The component flags are read as stored, never worked out from the component family, because a modified save can flag a part against its family. A row with a count of 0 is not fitted and decides nothing.

import { ZERO, add, compare, fromDouble, multiply, toNumber } from './decimal'
import { SENSOR_COMPONENT_TYPES, compareSources, quantityOf } from './design-data'
import { ENGINEERING_COMPONENT_TYPE } from './design-rules'
import { STATUS, envelope, registerRule, unavailable } from './provenance'

const CLASSIFICATION = 'design.classification'
const SAVED = 'design.savedClassification'

const MIN_DEPLOYMENT = 3
const MAX_SENSOR_HS = 1
const MIN_ENGINEERING_HS = 1
const decimalOf = { deployment: fromDouble(MIN_DEPLOYMENT), sensor: fromDouble(MAX_SENSOR_HS), engineering: fromDouble(MIN_ENGINEERING_HS) }

// Missile fire controls are absent: only their own military flag counts, not their size.
const SIZED_SENSOR_TYPES = Object.freeze([SENSOR_COMPONENT_TYPES.thermal, SENSOR_COMPONENT_TYPES.em, SENSOR_COMPONENT_TYPES.active])

export const CLASSIFICATION_CLAUSE = Object.freeze({ COMPONENT: 'militaryComponent', DEPLOYMENT: 'deployment', SENSOR: 'sensorSize', ENGINEERING: 'engineering' })

registerRule({
  id: CLASSIFICATION,
  versions: ['3.3.x'],
  verification: 'confirmed',
  structure: ['FCT_ShipClass.PlannedDeployment', 'FCT_ClassComponent.NumComponent', 'FCT_ShipDesignComponents.MilitarySystem, ComponentTypeID, Size, ComponentValue'],
  note: 'A class is commercial unless one of four conditions makes it military: any component flagged military, a planned deployment under 3 months, any thermal, EM or active search sensor larger than 1 HS, or less than 1 HS of engineering in total. A commercial engine alone does not make a class commercial.',
})

registerRule({
  id: SAVED,
  versions: ['3.3.x'],
  verification: 'confirmed',
  structure: ['FCT_ShipClass.Commercial'],
  note: 'The type of the saved class as stored, before any edit.',
})

// A value the decimal type can hold, or null.
const decimalFrom = (value) => (Number.isFinite(value) && value >= 0 && value < 2 ** 96 ? fromDouble(value) : null)

const NOTHING = Object.freeze({ fitted: 0, military: [], militaryCount: ZERO, sensors: [], largestSensor: ZERO, engineeringRows: [], engineering: ZERO, missing: [], engineeringGaps: [] })

// The tally of `base` with `entries` added, so a search inspects the fixed rows once. `missing` could each hide a further reason. `engineeringGaps` matter only while the known engineering is short.
const tally = (base, entries, source) => {
  const sum = { ...base, military: [...base.military], sensors: [...base.sensors], engineeringRows: [...base.engineeringRows], missing: [...base.missing], engineeringGaps: [...base.engineeringGaps] }

  for (const row of entries) {
    const { component, componentId, count } = row

    if (count === 0) continue

    const fittings = decimalFrom(count)
    const fault = !component ? (componentId === undefined || componentId === null ? 'a component with no record' : `component ${componentId}`) : fittings === null ? `count of ${component.name}` : source && component.source.pinned && compareSources(source, component.source) !== 'same' ? `a matching race and save for ${component.name}` : null

    sum.fitted++
    if (fault) {
      sum.missing.push(fault)
      sum.engineeringGaps.push(fault)
      continue
    }

    const type = component.type.id

    if (component.flags.military === null) {
      sum.missing.push(`military flag of ${component.name}`)
    } else if (component.flags.military) {
      sum.military.push(row)
      sum.militaryCount = add(sum.militaryCount, fittings)
    }

    // A part of undeclared type may be a sensor or an engineering space.
    if (type === null || SIZED_SENSOR_TYPES.includes(type)) {
      const size = decimalFrom(quantityOf(component, 'sizeHS').value)

      if (size === null) {
        sum.missing.push(`size of ${component.name}`)
      } else if (compare(size, decimalOf.sensor) > 0) {
        if (type === null) {
          sum.missing.push(`component type of ${component.name}`)
        } else {
          sum.sensors.push(row)
          if (compare(size, sum.largestSensor) > 0) sum.largestSensor = size
        }
      }
    }

    if (type === null) {
      sum.engineeringGaps.push(`component type of ${component.name}`)
    } else if (type === ENGINEERING_COMPONENT_TYPE) {
      const value = decimalFrom(component.quantities.engineeringHS)

      sum.engineeringRows.push(row)
      if (value === null) sum.engineeringGaps.push(`engineering space of ${component.name}`)
      else sum.engineering = add(sum.engineering, multiply(value, fittings))
    }
  }

  return sum
}

const judge = ({ fitted, military, militaryCount, sensors, largestSensor, engineeringRows, engineering, missing: unread, engineeringGaps }, plannedDeployment) => {
  if (!fitted) return { reasons: [], missing: ['class components'] }

  const reasons = []
  const missing = [...unread]
  const deployment = decimalFrom(plannedDeployment)

  if (military.length) reasons.push({ clause: CLASSIFICATION_CLAUSE.COMPONENT, label: 'Military components', figure: toNumber(militaryCount), limit: 0, bound: 'max', units: 'components', entries: military })

  if (deployment === null) missing.push('planned deployment in months')
  else if (compare(deployment, decimalOf.deployment) < 0) reasons.push({ clause: CLASSIFICATION_CLAUSE.DEPLOYMENT, label: 'Planned deployment', figure: toNumber(deployment), limit: MIN_DEPLOYMENT, bound: 'min', units: 'months', entries: [] })

  if (sensors.length) reasons.push({ clause: CLASSIFICATION_CLAUSE.SENSOR, label: 'Largest thermal, EM or active sensor', figure: toNumber(largestSensor), limit: MAX_SENSOR_HS, bound: 'max', units: 'HS', entries: sensors })

  if (compare(engineering, decimalOf.engineering) < 0) {
    if (engineeringGaps.length) missing.push(...engineeringGaps)
    else reasons.push({ clause: CLASSIFICATION_CLAUSE.ENGINEERING, label: 'Engineering space', figure: toNumber(engineering), limit: MIN_ENGINEERING_HS, bound: 'min', units: 'HS', entries: engineeringRows })
  }

  return { reasons, missing: missing.length ? [...new Set(missing)] : missing }
}

// What a package makes of a hull. SHORTFALL is a fit that is military only because its engineering is under the limit.
export const PACKAGE_CLASS = Object.freeze({ MILITARY: 'military', COMMERCIAL: 'commercial', SHORTFALL: 'engineeringShortfall', UNKNOWN: 'unknown' })

const isOther = ({ clause }) => clause !== CLASSIFICATION_CLAUSE.ENGINEERING

// Judges many packages on one set of fixed rows. `classOf(picks)` gives a PACKAGE_CLASS. `neverMilitary` is true when no mix of the catalogue can make the hull military except by a shortfall.
export const packageClassifier = (shipClass, { entries, plannedDeployment, catalogue }) => {
  const held = tally(NOTHING, entries, shipClass.source)

  if (judge(held, plannedDeployment).reasons.some(isOther)) return { classOf: () => PACKAGE_CLASS.MILITARY, neverMilitary: false }

  const every = tally(held, catalogue.map((component) => ({ component, count: 1 })), shipClass.source)
  const verdict = judge(every, plannedDeployment)

  return {
    neverMilitary: !every.engineeringGaps.length && !verdict.missing.length && !verdict.reasons.some(isOther),
    classOf: (picks) => {
      const { reasons, missing } = judge(tally(held, picks, shipClass.source), plannedDeployment)

      if (reasons.some(isOther)) return PACKAGE_CLASS.MILITARY
      if (missing.length) return PACKAGE_CLASS.UNKNOWN

      return reasons.length ? PACKAGE_CLASS.SHORTFALL : PACKAGE_CLASS.COMMERCIAL
    },
  }
}

// Returns { status ('military', 'commercial' or 'unavailable'), commercial (true, false or null), result, reasons, missing, stored, differs }.
// `commercial` is what a class record carries under that name, so it goes as it is to `yardEligibility` and `refitRate` (refits.js). `classMaintenance` works it out itself for an edited fit.
// A reason is { clause, label, figure, limit, bound ('max': over the limit is military, 'min': under it is), units, entries }, with `entries` the rows given here that cause it. An engineering shortfall lists the engineering fitted, possibly none.
// One known reason settles a military class. `missing` then names what could add another reason.
export const classifyClass = (shipClass, { entries = shipClass.entries, plannedDeployment = shipClass.plannedDeployment } = {}) => {
  const edited = entries !== shipClass.entries || plannedDeployment !== shipClass.plannedDeployment
  const { reasons, missing } = judge(tally(NOTHING, entries, shipClass.source), plannedDeployment)
  const status = reasons.length ? 'military' : missing.length ? STATUS.UNAVAILABLE : 'commercial'
  const commercial = status === STATUS.UNAVAILABLE ? null : status === 'commercial'
  const assumptions = edited ? ['The specified fit and deployment are hypothetical'] : []
  const assumed = edited || entries.some(({ component, count }) => count !== 0 && component && component.source.origin !== 'imported')
  const known = typeof shipClass.commercial === 'boolean'

  return {
    status,
    commercial,
    result: commercial === null ? unavailable({ rule: CLASSIFICATION, missing, assumptions }) : envelope({ rule: CLASSIFICATION, value: status, status: assumed ? STATUS.ASSUMED : STATUS.CONFIRMED, inputs: { present: ['component flags, types and sizes', 'planned deployment in months'].slice(0, decimalFrom(plannedDeployment) === null ? 1 : 2) }, assumptions }),
    reasons,
    missing,
    stored: known ? envelope({ rule: SAVED, value: shipClass.commercial ? 'commercial' : 'military', status: STATUS.CONFIRMED, inputs: { present: ['stored commercial flag'] } }) : unavailable({ rule: SAVED, missing: ['stored commercial flag'] }),
    differs: known && commercial !== null ? commercial !== shipClass.commercial : null,
  }
}
