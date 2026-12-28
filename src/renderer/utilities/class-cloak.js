// The cloak of a planned class: a saved design swapped in unchanged, or one worked out from the cloak tech lines and sized with the hull it hides, and the signatures of the finished hull. Detection stays with signatures.js.
//
// - `importedCloak(component)`, `hypotheticalCloak(raceTech, { source })` and `NO_CLOAK` are choices: `{ kind, missing, provider }`. `provider` is the `cloak` option of `sizeClassHull`. `missing` names what keeps a choice from being worked out, and its provider is then not to be called.
// - `fitCloak(shipClass, choice, options)` gives `{ hull, cloak, covers, signatures }`: the outcome of `sizeClassHull`, the fitted component or null, whether it covers the settled hull (a result, null without a cloak) and `hullSignatures`. The other options of `sizeClassHull` pass through.

import { sizeClassHull } from './class-hull'
import { add, divide, floor, fromDouble, multiply, round, toDouble, toInteger, toNumber } from './decimal'
import { COMPONENT_CLOAK, COMPONENT_TYPES, MINERALS, quantityOf, recomputedComponent } from './design-data'
import { classCrossSection, classThermal, cloakReduction } from './design-rules'
import { combine, ofRule, registerRule, unavailable } from './provenance'
import { CLOAK_TECH_TYPES } from './race-tech'
import { classSignatures } from './signatures'

const DESIGN = 'design.cloakDesign'
const PROPOSAL = 'design.cloakProposal'
const COVER = 'design.cloakCover'
const HULL = 'design.classHull'
const CLOAK_KEY = COMPONENT_TYPES[COMPONENT_CLOAK].key
const DEFAULT_MINIMUM_HS = 30
const SIZE_LIMIT_HS = 101
const TWO = fromDouble(2)
const HTK_HS = fromDouble(5)

registerRule({
  id: DESIGN,
  versions: ['3.3.x'],
  verification: 'confirmed',
  structure: ['FCT_ShipDesignComponents.Size, ComponentValue, CloakRating, Cost, Crew, HTK, Corbomite', 'FCT_TechSystem.AdditionalInfo'],
  note: 'A cloak covers its size times the efficiency level. It costs half the square of its size in BP, to one decimal place, all in Corbomite. It needs two crew per HS, to the nearest whole number, and has one HTK per full 5 HS. A tie rounds to the even digit.',
})

registerRule({
  id: PROPOSAL,
  versions: ['3.3.x'],
  verification: 'assumed',
  structure: ['design.cloakDesign', 'FCT_RaceTech.TechID', 'FCT_TechSystem.AdditionalInfo'],
  note: 'Sizes run in steps of 1 HS from the minimum cloak size of the race and stay below 101 HS. The minimum is 30 HS before any level of that line is researched.',
  assumptions: ['The proposed cloak has not been designed or researched.'],
})

registerRule({
  id: COVER,
  versions: ['3.3.x'],
  verification: 'confirmed',
  structure: ['FCT_ShipClass.Size', 'FCT_ShipDesignComponents.ComponentValue'],
  note: 'A cloak works only on a class no larger than the largest hull it covers. The size of the class includes the cloak.',
})

const atLeastZero = (value) => Number.isFinite(value) && value >= 0
const aboveZero = (value) => Number.isFinite(value) && value > 0

// The figures of a cloak of `sizeHS` at the `info` of an efficiency and a sensor reduction level.
export const cloakDesign = ({ sizeHS, efficiency, reduction }) => {
  const missing = []

  if (!atLeastZero(sizeHS)) missing.push('cloak size')
  if (!aboveZero(efficiency)) missing.push('cloaking efficiency level')
  if (!atLeastZero(reduction)) missing.push('cloak sensor reduction level')
  if (missing.length) return unavailable({ rule: DESIGN, missing })

  const size = fromDouble(sizeHS)
  const cost = toNumber(round(divide(fromDouble(toDouble(size) ** 2), TWO), 1))

  return ofRule({
    rule: DESIGN,
    value: {
      sizeHS: toNumber(size),
      capacityHS: toNumber(multiply(size, fromDouble(efficiency))),
      rating: reduction,
      cost,
      crew: toInteger(round(multiply(size, TWO), 0)),
      htk: toInteger(floor(divide(size, HTK_HS))),
      minerals: Object.fromEntries(MINERALS.map((mineral) => [mineral, mineral === 'Corbomite' ? cost : 0])),
    },
    inputs: { present: ['cloak size', 'cloaking efficiency level', 'cloak sensor reduction level'] },
  })
}

export const NO_CLOAK = Object.freeze({ kind: 'none', missing: Object.freeze([]), provider: () => [] })

export const importedCloak = (component) => {
  const rows = Object.freeze([Object.freeze({ component, componentId: component.id, count: 1 })])

  return Object.freeze({ kind: 'imported', missing: Object.freeze([]), provider: () => rows })
}

// Built from the researched picks of the race. The provider takes the smallest size that covers the previous pass, or the largest when none does, so that the hull still settles and `covers` is false.
export const hypotheticalCloak = (raceTech, { source }) => {
  const [efficiency, reduction, minimum] = CLOAK_TECH_TYPES.map((type) => raceTech.lines[type].pick)
  // A race without a level on the minimum line has the standard minimum.
  const minimumHS = minimum ? minimum.info : DEFAULT_MINIMUM_HS
  const missing = []

  if (!source) missing.push('class race and save')
  if (!aboveZero(efficiency?.info)) missing.push('cloaking efficiency level')
  if (!atLeastZero(reduction?.info)) missing.push('cloak sensor reduction level')
  if (!atLeastZero(minimumHS)) missing.push('minimum cloak size')

  const steps = missing.length ? null : Math.ceil(SIZE_LIMIT_HS - minimumHS) - 1
  const sizeAt = (step) => toNumber(add(fromDouble(minimumHS), fromDouble(step)))

  if (steps < 0) missing.push(`cloak size below ${SIZE_LIMIT_HS} HS`)

  const fitted = new Map()
  const rowsAt = (step) => {
    if (!fitted.has(step)) {
      const { sizeHS: size, capacityHS, rating, cost, crew, htk, minerals } = cloakDesign({ sizeHS: sizeAt(step), efficiency: efficiency.info, reduction: reduction.info }).value
      const component = recomputedComponent({
        id: `cloak:${efficiency.id}:${reduction.id}:${size}`,
        name: `Cloaking device · ${size} HS · covers ${capacityHS} HS · ×${rating}`,
        typeId: COMPONENT_CLOAK,
        sizeHS: size,
        cost,
        crew,
        htk,
        minerals,
        powerDemand: 0,
        flags: { military: true, shippingLine: false, noMaintFailure: false, singleSystemOnly: false, shipyardRepairOnly: false },
        quantities: { cloakCapacityHS: capacityHS, cloakRating: rating },
      }, { source, rule: PROPOSAL })

      fitted.set(step, Object.freeze([Object.freeze({ component, componentId: component.id, count: 1 })]))
    }

    return fitted.get(step)
  }
  const provider = ({ sizeHS: hullHS }) => {
    // One step below the floating point estimate, so that its rounding cannot skip a size that covers.
    let step = Math.min(steps, Math.max(0, Math.ceil(hullHS / efficiency.info - minimumHS) - 1))

    while (step < steps && rowsAt(step)[0].component.quantities.cloakCapacityHS < hullHS) step++

    return rowsAt(step)
  }

  return Object.freeze({
    kind: 'hypothetical',
    missing: Object.freeze(missing),
    levels: Object.freeze({ efficiency, reduction, minimum }),
    minimumHS: missing.length ? null : minimumHS,
    maximumHS: missing.length ? null : sizeAt(steps),
    provider,
  })
}

const FIGURES = Object.freeze({
  engine: { power: 'enginePower', thermalRating: 'thermalRating' },
  cloakingDevice: { maxShipHS: 'cloakCapacityHS', rating: 'cloakRating' },
  activeSensor: { strength: 'sensorStrength', resolution: 'sensorResolution' },
  shield: { strength: 'shieldStrength' },
})

const partsOf = (entries, key) => {
  const missing = []
  const parts = entries.filter(({ component }) => component.type.key === key).map(({ component, count }) => {
    const part = { id: component.id, name: component.name, count }

    for (const [field, quantity] of Object.entries(FIGURES[key])) {
      const result = quantityOf(component, quantity)

      part[field] = result.value
      missing.push(...result.inputs.missing)
    }

    return part
  })

  return { parts, missing }
}

// What the hull of a `sizeClassHull` outcome shows: `{ crossSection, uncloaked, cloaked, thermal: { full, byFraction }, em: { shields, activeSensors, strongestActive } }`, each figure a result with the standing of the hull. `cloaked` is null when unknown. `fractions` are the shares of top speed.
export const hullSignatures = ({ result: hull }, { fractions } = {}) => {
  const { sizeHS, entries } = hull.value || { sizeHS: 0, entries: [] }
  const engines = partsOf(entries, 'engine')
  const cloaks = partsOf(entries, CLOAK_KEY)
  const sensors = partsOf(entries, 'activeSensor')
  const shields = partsOf(entries, 'shield')
  const untyped = entries.filter(({ component }) => component.type.key === null).map(({ component }) => `component type of ${component.name}`)

  // Among cloaks that all cover the hull the last one mounted counts, and a planned fit has no mounting order.
  if (new Set(cloaks.parts.filter(({ maxShipHS }) => maxShipHS >= sizeHS).map(({ rating }) => rating)).size > 1) cloaks.missing.push('mounting order of the cloaks')
  if (shields.parts.length > 1) shields.missing.push('a single shield design')
  // A part of unknown type could be any of these. The size of the hull does not depend on it.
  for (const { missing } of [engines, cloaks, sensors, shields]) missing.push(...untyped)

  // An unknown rating is no reduction to multiply by. The figures that need it are withheld below.
  const rated = cloaks.missing.length ? [] : cloaks.parts
  const sensorReduction = cloakReduction({ sizeHS, cloaks: rated })
  const figures = classSignatures({
    sizeHS,
    engines: engines.parts,
    cloaks: rated,
    activeSensors: sensors.parts,
    stored: { crossSection: classCrossSection({ sizeHS, sensorReduction }), sensorReduction, thermal: classThermal({ engines: engines.parts }), shieldStrength: shields.parts.reduce((total, { strength, count }) => total + Math.trunc(toNumber(multiply(fromDouble(strength ?? 0), fromDouble(count)))), 0) },
  }, { fractions })
  const onHull = (figure, missing = []) => {
    const rule = figure.rule.id

    if (hull.value && missing.length) return unavailable({ rule, units: figure.units, missing })

    return combine({ rule, units: figure.units, parts: hull.value ? { hull, figure } : { hull }, compute: (values) => values.figure })
  }

  return {
    crossSection: onHull(figures.crossSection.rebuilt, cloaks.missing),
    uncloaked: onHull(figures.crossSection.uncloaked),
    cloaked: hull.value && !cloaks.missing.length ? figures.crossSection.cloaked : null,
    thermal: { full: onHull(figures.thermal.aggregate, engines.missing), byFraction: figures.thermal.byFraction.map(({ fraction, result }) => ({ fraction, result: onHull(result, engines.missing) })) },
    em: { shields: onHull(figures.em.shields, shields.missing), activeSensors: figures.em.activeSensors.map(({ sensor, result }) => ({ sensor, result: onHull(result, sensors.missing) })), strongestActive: onHull(figures.em.strongestActive, sensors.missing) },
  }
}

export const fitCloak = (shipClass, choice, { fractions, ...options } = {}) => {
  const hull = choice.missing.length ? { status: 'unresolved', iterations: 0, result: unavailable({ rule: HULL, missing: choice.missing }) } : sizeClassHull(shipClass, { ...options, cloak: choice.provider })
  const { result } = hull
  const cloak = result.value?.entries.find(({ component }) => component.type.key === CLOAK_KEY)?.component || null
  const covers = choice.kind === 'none' ? null : combine({
    rule: COVER,
    parts: cloak ? { hull: result, capacity: quantityOf(cloak, 'cloakCapacityHS') } : { hull: result },
    compute: ({ capacity }) => capacity >= result.value.sizeHS,
  })

  return { hull, cloak, covers, signatures: hullSignatures(hull, { fractions }) }
}
