// A planned ship class: plain data in, every figure of the finished class out. The hull settles once with all the parts the game or the planner sizes, and each figure is then read from that one fit. Works on what `loadPlanContext` read, without the database.

import { classifyClass } from './class-classification'
import { hullSignatures, hypotheticalCloak } from './class-cloak'
import { classCrew } from './class-crew'
import { sizeClassHull } from './class-hull'
import { classJumpOptions, coverOf, jumpDriveKind, jumpDriveProvider, militaryEngined } from './class-jump'
import { classMaintenance, engineeringRun, largestFirstRun } from './class-maintenance'
import { classPower } from './class-power'
import { ZERO, add, floor, fromDouble, multiply, subtract, toNumber } from './decimal'
import { COMPONENT_TYPES, loadClassDesigns, loadComponentSource, loadComponentsById, loadDesignRace, loadFixedParts, loadOwnComponents, loadQuartersDesigns, quantityOf } from './design-data'
import { ARMOUR_COMPONENT_TYPE, ENGINEERING_COMPONENT_TYPE, MAINTENANCE_STORAGE_COMPONENT_TYPE, burnPerHour, classSpeed, enduranceHours, fullPowerRangeKm } from './design-rules'
import { manualEntries, manualProblems } from './manual-components'
import { cargoTonsOfCapacity, hangarHSOfCapacity } from './mission-briefs'
import { STATUS, combine, envelope, registerRule, unavailable } from './provenance'
import { describeQuarters, quartersProvider } from './quarters-packages'
import { reactorRun } from './reactor-packages'
import { TERMINATION, createRun, packageCount } from './search-run'
import { loadTechChoices, markAllHypothetical, markHypothetical, selectionOf } from './tech-scenarios'

const HULL = 'design.classHull'
const FIT = 'design.classFit'
const MOVEMENT = 'design.classMovement'
const CAPACITY = 'design.classCapacity'

const BRIDGE = 18
const STRUCTURAL_SHELL = 65275
const QUARTERS_COMPONENT_TYPE = 2
const REACTOR_COMPONENT_TYPE = 18
const SWARM = 2
const BRIDGE_NEEDED_HS = 22
const BRIDGE_WARNING_HS = 20
const SPEED_WITHOUT_ENGINES = 1
const CARGO_WITHOUT_SHUTTLES_TONS = 25000
const COLONISTS_WITHOUT_SHUTTLES = 10000
const TROOPS_WITHOUT_SHUTTLES = 5000
const SMALL_CRAFT_REFUELLING_LIMIT_LPH = 20000
const SMALL_CRAFT_REFUELLING_MAX_HS = 20
const TROOP_BAY_FAMILIES = Object.freeze({ 91: 'standard troop transport', 170: 'drop ship troop transport', 207: 'boarding troop transport' })
const HOURS_PER_DAY = 24
const MAX_NAME = 80
const MAX_LAYERS = 2147483647
const MAX_PASSES = 12
// The most packages the engineering search tries one by one. A larger domain is searched by mixes of the largest designs.
const EXACT_PACKAGES = 20000
const BLANK_MONTHS = 12

registerRule({
  id: FIT,
  versions: ['3.3.x'],
  verification: 'confirmed',
  structure: ['FCT_ClassComponent.NumComponent', 'FCT_ShipDesignComponents'],
  note: 'A class update refits the crew quarters, sizes the armour and adds a Bridge above 22 HS. A class without armour takes the structural shell and loses its engines and military components.',
})

registerRule({
  id: MOVEMENT,
  versions: ['3.3.x'],
  verification: 'confirmed',
  structure: ['FCT_ShipClass.EnginePower, MaxSpeed, FuelEfficiency, FuelCapacity', 'FCT_ShipDesignComponents.ComponentValue, FuelEfficiency'],
  note: 'Speed is the total engine power over the size times 1,000, cut to a whole number. A class without engines has a speed of 1. The game refuses a second engine design, so fuel consumption is not worked out for a class with several.',
})

registerRule({
  id: CAPACITY,
  versions: ['3.3.x'],
  verification: 'confirmed',
  structure: ['FCT_ShipClass.CargoCapacity, ParasiteCapacity, ShieldStrength, JumpRating, JumpDistance', 'FCT_ShipDesignComponents.ComponentValue, HTK, JumpRating, JumpDistance'],
  note: 'Fuel, cargo, shield strength and HTK drop the fraction of each component row before they are added. Hangar space keeps it. A jump drive gives its own figures, not a total.',
})

// ---- Plans -----------------------------------------------------------------------------------------------------------

const PLAN_KEYS = ['name', 'baseId', 'noArmour', 'armourId', 'layers', 'months', 'parts', 'manual', 'jump', 'cloak']
const FITTED = Object.freeze({ mode: 'fitted' })

const isObject = (value) => value !== null && typeof value === 'object' && !Array.isArray(value)
const hasKeys = (value, keys) => isObject(value) && Object.keys(value).length === keys.length && keys.every((key) => Object.hasOwn(value, key))
const isId = (value) => Number.isSafeInteger(value) && value > 0
const isArmour = (component) => component?.type.id === ARMOUR_COMPONENT_TYPE
const isQuarters = (component) => component?.type.id === QUARTERS_COMPONENT_TYPE
const typeOf = (key) => ({ component }) => component.type.key === key

const fittedChoice = (choice) => hasKeys(choice, ['mode']) && choice.mode === 'fitted'

// What keeps a plan from being kept or evaluated, as texts. Component ids are not checked against a save.
export const planProblems = (plan) => {
  if (!hasKeys(plan, PLAN_KEYS)) return ['Provide the fields of a class plan only.']

  const { name, baseId, noArmour, armourId, layers, months, parts, manual, jump, cloak } = plan
  const problems = []

  if (typeof name !== 'string' || !name.trim() || name.length > MAX_NAME) problems.push(`Enter a name of 1 to ${MAX_NAME} characters.`)
  if (baseId !== null && !isId(baseId)) problems.push('Select a base class or a blank hull.')
  if (typeof noArmour !== 'boolean') problems.push('Select armour or a structural shell.')
  if (armourId !== null && !isId(armourId)) problems.push('Select an armour design.')
  if (!Number.isInteger(layers) || layers < 1 || layers > MAX_LAYERS) problems.push('Enter a whole number of armour layers of 1 or more.')
  if (!Number.isFinite(months) || months <= 0) problems.push('Enter a deployment above 0 months.')
  if (!Array.isArray(parts) || parts.some((part) => !hasKeys(part, ['id', 'count']) || !isId(part.id) || !isId(part.count))) problems.push('Each component needs an ID and a whole count of 1 or more.')
  else if (new Set(parts.map(({ id }) => id)).size !== parts.length) problems.push('List each component once.')
  if (!Array.isArray(manual)) problems.push('Provide a list of manual components.')
  else if (manual.length) {
    const rows = manualProblems({ name: 'Plan', rows: manual })

    problems.push(...rows)
    if (!rows.length && manual.some(({ unit }) => unit !== 'hs')) problems.push('A ship component has its size in HS.')
    if (!rows.length && manual.some(({ typeId }) => typeId === ARMOUR_COMPONENT_TYPE || typeId === QUARTERS_COMPONENT_TYPE)) problems.push('Armour and crew quarters are fitted from the plan and cannot be manual components.')
  }
  if (!fittedChoice(jump) && !(hasKeys(jump, ['mode', 'kind']) && jump.mode === 'sized' && ['military', 'commercial'].includes(jump.kind))) problems.push('Select the fitted jump drive or a new military or commercial one.')
  if (!fittedChoice(cloak) && !(hasKeys(cloak, ['mode']) && cloak.mode === 'sized')) problems.push('Select the fitted cloak or a new one.')

  return problems
}

export const planOf = (shipClass) => {
  const fitted = shipClass.entries.filter(({ count }) => count !== 0)

  return {
    name: shipClass.name,
    baseId: shipClass.id,
    noArmour: shipClass.noArmour === true,
    armourId: fitted.find(({ component }) => isArmour(component))?.componentId ?? null,
    layers: Math.max(1, shipClass.armourThickness ?? 1),
    months: shipClass.plannedDeployment,
    parts: fitted.filter(({ component }) => !isArmour(component) && !isQuarters(component)).map(({ componentId, count }) => ({ id: componentId, count })),
    manual: [],
    jump: FITTED,
    cloak: FITTED,
  }
}

const bySizeDown = (a, b) => b.size.value - a.size.value || a.id - b.id
export const researched = (context, types) => context.choices.filter((component) => types.includes(component.type.id) && component.tech?.obsolete !== true)

// The engineering design whose count the table varies: the largest one fitted, else the largest one researched, or null.
export const mainEngineering = (plan, context) => {
  const fitted = plan.parts.map(({ id }) => context.components.get(id)).filter((component) => component?.type.id === ENGINEERING_COMPONENT_TYPE)

  return (fitted.length ? fitted : researched(context, [ENGINEERING_COMPONENT_TYPE])).sort(bySizeDown)[0] || null
}

export const blankPlan = (context) => {
  const engineering = researched(context, [ENGINEERING_COMPONENT_TYPE]).filter(({ size, quantities }) => size.value === 1 && quantities.engineeringHS >= 1).sort((a, b) => b.quantities.engineeringHS - a.quantities.engineeringHS)[0]

  return { name: 'New class', baseId: null, noArmour: false, armourId: null, layers: 1, months: BLANK_MONTHS, parts: engineering ? [{ id: engineering.id, count: 1 }] : [], manual: [], jump: FITTED, cloak: FITTED }
}

const sameChoice = (a, b) => a.mode === b.mode && a.kind === b.kind

// The saved class decides the order of its parts, so a plan which lists them in another order is still the saved class.
const isSaved = (plan, shipClass) => {
  const saved = planOf(shipClass)
  const counts = new Map(saved.parts.map(({ id, count }) => [id, count]))

  return !plan.manual.length && sameChoice(plan.jump, FITTED) && sameChoice(plan.cloak, FITTED) && ['noArmour', 'armourId', 'layers', 'months'].every((key) => plan[key] === saved[key]) && plan.parts.length === saved.parts.length && plan.parts.every(({ id, count }) => counts.get(id) === count)
}

// ---- Context ---------------------------------------------------------------------------------------------------------

export const loadPlanContext = async (database, scope) => {
  const source = await loadComponentSource(database, scope)
  const [classes, own, fixed, quarters, automatic, techs, race] = await Promise.all([
    loadClassDesigns(database, scope, { source }),
    loadOwnComponents(database, scope, { source }),
    loadFixedParts(database, scope, { source }),
    loadQuartersDesigns(database, scope, { source }),
    loadComponentsById(database, scope, [BRIDGE, STRUCTURAL_SHELL], source),
    loadTechChoices(database, scope),
    loadDesignRace(database, scope),
  ])
  const components = new Map()

  for (const { entries } of classes) {
    for (const { component } of entries) if (component) components.set(component.id, component)
  }
  for (const component of [...automatic, ...own]) components.set(component.id, component)

  const isObsolete = ({ tech }) => tech.obsolete === true
  const mounted = own.filter(({ size, type }) => size.family === 'hs' && type.id !== ARMOUR_COMPONENT_TYPE && type.id !== QUARTERS_COMPONENT_TYPE)

  return Object.freeze({
    source,
    classes,
    classById: new Map(classes.map((shipClass) => [shipClass.id, shipClass])),
    components,
    choices: Object.freeze([...mounted.filter((component) => !isObsolete(component)), ...mounted.filter(isObsolete)]),
    // A class update takes the researched design with the highest cost, obsolete or not.
    armours: Object.freeze(own.filter((component) => isArmour(component) && component.id !== STRUCTURAL_SHELL).sort((a, b) => b.cost - a.cost || a.id - b.id)),
    fixed,
    quarters,
    techs,
    selection: selectionOf(),
    race,
    blank: Object.freeze({ id: null, name: 'New class', source, sizeHS: null, cost: null, crew: null, commercial: null, plannedDeployment: null, crewDesignEfficiency: race.crewDesignEfficiency, raceCrewDesignEfficiency: race.crewDesignEfficiency, specialNprId: race.specialNprId, requiredPower: null, reactorPower: null, armourThickness: 1, armourWidth: null, noArmour: false, maxDacRoll: null, fuelTanker: false, minimumFuel: 0, ordnance: Object.freeze([]), entries: Object.freeze([]) }),
  })
}

// ---- The finished fit --------------------------------------------------------------------------------------------------

const armourOf = ({ noArmour, armourId }, { components, armours }) => (noArmour ? components.get(STRUCTURAL_SHELL) : armourId === null ? armours[0] : components.get(armourId)) || null

// Whether a hull without armour loses an entry.
export const leftOffShell = ({ component }) => component.type.key === 'engine' || component.flags.military === true

const unknownPart = ({ name, size, cost }) => {
  if (size.family !== 'hs' || size.value === null) return `size of ${name} in HS`
  return cost === null ? `cost of ${name}` : null
}

// The options every sizing of the planned hull shares. A drive is left to the caller.
const sizingOf = (plan, ship, context, cloakChoice) => ({
  armour: armourOf(plan, context),
  layers: plan.noArmour ? 1 : plan.layers,
  ...(ship.specialNprId === SWARM ? {} : { quarters: quartersProvider(ship, { catalogue: context.quarters, plannedDeployment: plan.months }) }),
  ...(cloakChoice ? { cloak: cloakChoice.provider } : {}),
})

const withBridge = (entries, { components }) => [...entries, { componentId: BRIDGE, component: components.get(BRIDGE), count: 1 }]
const lacksBridge = (entries, hull) => hull?.status === 'resolved' && hull.result.value.sizeHS > BRIDGE_NEEDED_HS && !entries.some(({ component }) => component.id === BRIDGE)

// { ship, saved, missing, leftOut, entries, hull, bridge, cloakChoice, jumpChoice }. `missing` is empty once the hull has settled.
const settle = (plan, context) => {
  const ship = plan.baseId === null ? context.blank : context.classById.get(plan.baseId)

  if (!ship) return { ship: context.blank, saved: false, missing: [`base class ${plan.baseId}`], leftOut: [], entries: [], hull: null, bridge: false }
  if (plan.baseId !== null && isSaved(plan, ship)) {
    const hull = sizeClassHull(ship)

    return { ship, saved: true, missing: hull.status === 'resolved' ? [] : hull.result.inputs.missing, leftOut: [], entries: ship.entries, hull, bridge: false }
  }

  const listed = plan.parts.map(({ id, count }) => ({ componentId: id, component: context.components.get(id) || null, count }))
  const chosen = [...listed.filter(({ component }) => component), ...manualEntries(plan.manual).map(({ component, count }) => ({ componentId: component.id, component, count }))]
  const removed = plan.noArmour ? chosen.filter(leftOffShell) : []
  const leftOut = removed.map(({ component }) => component.name)
  const swarm = ship.specialNprId === SWARM
  // The Swarm keeps the quarters it has. Every other race has them refitted.
  let entries = [...chosen.filter((entry) => !removed.includes(entry)), ...(swarm ? ship.entries.filter(({ component }) => isQuarters(component)) : [])]
  const armour = armourOf(plan, context)
  const sizedCloak = plan.cloak.mode === 'sized' && !plan.noArmour
  const cloakChoice = sizedCloak ? hypotheticalCloak(context.techs, { source: context.source }) : null

  if (plan.noArmour && plan.cloak.mode === 'sized') leftOut.push('New cloaking device')
  const jumpChoice = plan.jump.mode === 'sized' ? jumpDriveProvider(ship, { tech: context.techs, selection: context.selection, kind: plan.jump.kind }) : null
  const missing = [...listed.filter(({ component }) => !component).map(({ componentId }) => `component ${componentId}`), ...entries.map(({ component }) => unknownPart(component)).filter(Boolean)]

  // Whether the shell carries the part depends on the flag.
  if (plan.noArmour) missing.push(...entries.filter(({ component }) => component.flags.military === null).map(({ component }) => `military flag of ${component.name}`))

  if (!armour) missing.push(plan.noArmour ? 'the structural shell' : plan.armourId === null ? 'a researched armour design' : `armour ${plan.armourId}`)
  if (!entries.length && !missing.length) missing.push('a fitted component')
  if (cloakChoice) missing.push(...cloakChoice.missing)
  if (jumpChoice) missing.push(...jumpChoice.missing)

  const base = { ship, saved: false, leftOut, cloakChoice, jumpChoice }

  if (missing.length) return { ...base, missing, entries, hull: null, bridge: false }

  const sizing = { ...sizingOf(plan, ship, context, cloakChoice), ...(jumpChoice ? { jumpDrive: jumpChoice.provider } : {}) }
  let hull = sizeClassHull(ship, { ...sizing, entries })
  const bridge = lacksBridge(entries, hull)

  if (bridge) {
    entries = withBridge(entries, context)
    hull = sizeClassHull(ship, { ...sizing, entries })
  }
  if (hull.status === 'resolved') return { ...base, missing, entries: hull.result.value.entries, hull, bridge }

  // The sizing only knows that no quarters came back. The crew rule names the figure behind it.
  const housing = swarm ? [] : classCrew(ship, { entries, plannedDeployment: plan.months }).quarters.inputs.missing

  return { ...base, missing: housing.length ? housing : hull.result.inputs.missing, entries, hull, bridge }
}

// Prepares the fixed non-service hull inputs once so package search can screen candidates with cached settled-hull sizing before finalizing kept results through evaluatePlan.
export const screeningBase = (plan, context) => {
  const ship = plan.baseId === null ? context.blank : context.classById.get(plan.baseId)

  if (!ship || plan.noArmour || ship.specialNprId === SWARM || context.race.bioShips) return null
  const listed = plan.parts.map(({ id, count }) => ({ componentId: id, component: context.components.get(id) || null, count }))

  if (listed.some(({ component }) => !component)) return null
  const coreEntries = [...listed.filter(({ component }) => !SERVICE_TYPES.includes(component.type.id)), ...manualEntries(plan.manual).map(({ component, count }) => ({ componentId: component.id, component, count }))].filter(({ count }) => count !== 0)
  const armour = armourOf(plan, context)
  const cloakChoice = plan.cloak.mode === 'sized' ? hypotheticalCloak(context.techs, { source: context.source }) : null
  const jumpChoice = plan.jump.mode === 'sized' ? jumpDriveProvider(ship, { tech: context.techs, selection: context.selection, kind: plan.jump.kind }) : null

  if (!armour || coreEntries.some(({ component }) => unknownPart(component) || !Number.isFinite(component.crew) || !Number.isFinite(component.cost) || component.flags.noMaintFailure === null || component.flags.military === null)) return null
  if (cloakChoice?.missing.length || jumpChoice?.missing.length) return null
  const sizing = { ...sizingOf(plan, ship, context, cloakChoice), ...(jumpChoice ? { jumpDrive: jumpChoice.provider } : {}) }
  const settleWith = (addedEntries) => {
    const baseEntries = [...coreEntries, ...addedEntries]

    if (!baseEntries.length) return null
    let hull = sizeClassHull(ship, { ...sizing, entries: baseEntries })
    const bridge = lacksBridge(baseEntries, hull)

    if (bridge) hull = sizeClassHull(ship, { ...sizing, entries: withBridge(baseEntries, context) })
    if (hull.status !== 'resolved') return null
    return { hull: hull.result.value, bridge }
  }
  const coreCrew = coreEntries.reduce((sum, { component, count }) => sum + component.crew * count, 0)
  const coreMilitary = coreEntries.some(({ component }) => component.flags.military === true)
  const coreBigSensor = coreEntries.some(({ component }) => [8, 24, 41].includes(component.type.id) && component.size.value > 1)
  const coreManual = coreEntries.some(({ component }) => component.source.origin === 'manual')

  if (coreManual) return null
  return { ship, armour, coreEntries, coreCrew, coreMilitary, coreBigSensor, settleWith, commercialEligible: plan.months >= 3 && !coreMilitary && !coreBigSensor && !cloakChoice }
}

const roleOf = (component, plan, { saved, bridge }) => {
  if (isArmour(component)) return 'armour'
  if (isQuarters(component)) return 'quarters'
  if (component.source.origin === 'manual') return 'manual'
  if (saved) return 'part'
  if (bridge && component.id === BRIDGE) return 'bridge'
  if (plan.jump.mode === 'sized' && component.type.key === 'jumpDrive') return 'jump'
  if (plan.cloak.mode === 'sized' && component.type.key === 'cloakingDevice') return 'cloak'
  return 'part'
}

// ---- Figures ---------------------------------------------------------------------------------------------------------

const UNITS = Object.freeze({ sizeHS: 'HS', armourHS: 'HS', armourBP: 'BP', armourWidth: '', costBP: 'BP', crew: 'crew', quartersDemand: 't', quartersCapacity: 't', deploymentMonths: 'months', enginePower: 'EP', speedKmS: 'km/s', fuelLitres: 'L', burnPerHour: 'L', rangeKm: 'km', enduranceHours: 'hours', powerDemand: 'power per 5 s', powerOutput: 'power per 5 s', failureRate: '%', msp: 'MSP', repairCost: 'MSP', maintenanceLife: 'years', crossSectionHS: 'HS', thermal: '', em: '', shieldStrength: '', jumpCapacityHS: 'HS', squadronSize: '', jumpRadiusKm: 'km', cargoTons: 'tons', hangarHS: 'HS', payloadHS: 'HS', htk: 'HTK' })

export const PLAN_FIGURES = Object.freeze(Object.keys(UNITS))

const product = (value, count) => multiply(fromDouble(value), fromDouble(count))

// The total of one quantity over some rows as { parts, read }. `whole` cuts each row to a whole number first.
const totalOf = (rows, name, whole = false) => {
  const results = rows.map(({ component }) => quantityOf(component, name))

  return {
    parts: Object.fromEntries(rows.map(({ component }, index) => [`${name} of ${component.name} (${component.id})`, results[index]])),
    read: () => rows.reduce((sum, { count }, index) => {
      const total = product(results[index].value, count)

      return add(sum, whole ? floor(total) : total)
    }, ZERO),
  }
}

const describeJump = (component, choice, ship, rows, sizeHS) => {
  const kind = choice ? choice.kind : jumpDriveKind(component)

  return { component, kind, ...coverOf(component, kind, sizeHS, militaryEngined(ship, rows)) }
}

const WARNED_DESIGNS = Object.freeze({ engine: 'engine', shield: 'shield generator', jumpDrive: 'jump drive', jumpPointStabilisation: 'jump point stabilisation module', fuelTransfer: 'refuelling system' })

const shellWarnings = (leftOut) => (leftOut.length ? [{ key: 'shellParts', text: `A structural shell carries no engines or military components. Left out: ${leftOut.join(', ')}.` }] : [])

// The type tells a beam weapon, because a manual one carries no recharge figure.
const isBeam = ({ component }) => COMPONENT_TYPES[component.type.id].quantities.some(({ name }) => name === 'rechargeRate')

const qtyValue = (component, name) => {
  const result = quantityOf(component, name)

  return result.value === null ? null : result.value
}
const namesOf = (rows) => [...new Set(rows.map(({ component }) => component.name))].join(', ')
const sumKnown = (rows, name, whole = false) => rows.reduce((sum, { component, count }) => {
  const total = product(qtyValue(component, name), count)

  return add(sum, whole ? floor(total) : total)
}, ZERO)
const formatCount = (value) => (Number.isInteger(value) ? value.toLocaleString('en-GB') : Number(value).toLocaleString('en-GB', { maximumFractionDigits: 6 }))
const troopFamilyLabel = (typeId) => TROOP_BAY_FAMILIES[typeId] || `type ${typeId}`

const fitChecksOf = ({ leftOut, bridge, ship }, rows, { sizeHS, power, jump, cloak }) => {
  const warnings = shellWarnings(leftOut)
  const unchecked = []
  const warn = (key, text, detail) => warnings.push(detail ? { key, text, figures: detail } : { key, text })
  const markUnchecked = (key, text, parts, missing) => unchecked.push({ key, text, parts, missing })
  const has = (key) => rows.some(typeOf(key))
  const beams = rows.some(isBeam)

  if (bridge) warn('bridgeAdded', `The class is above ${BRIDGE_NEEDED_HS} HS, so the game adds a Bridge.`, { sizeHS })
  if (sizeHS > BRIDGE_WARNING_HS && !rows.some(({ component }) => component.id === BRIDGE)) warn('noBridge', `The class is above ${BRIDGE_WARNING_HS} HS and has no Bridge.`, { sizeHS })

  const manualJumps = rows.filter((row) => row.component.type.key === 'jumpDrive' && qtyValue(row.component, 'jumpCapacityHS') === null)

  if (jump?.fits.value === false) warn('jumpCapacity', 'The jump drive is too small for the class.', { capacityHS: jump.component.quantities.jumpCapacityHS, sizeHS })
  else if (manualJumps.length) markUnchecked('jumpCapacity', `Jump drive capacity cannot be checked: missing jump capacity for ${namesOf(manualJumps)}.`, manualJumps.map(({ component }) => component.name), ['jump capacity'])

  const manualEngineFlags = rows.filter((row) => row.component.type.key === 'engine' && row.component.flags.military === null)

  if (jump?.accepts.value === false) warn('jumpKind', 'A commercial jump drive cannot move a class with military engines.')
  else if (jump?.accepts.value === null && (manualJumps.length || manualEngineFlags.length)) {
    const parts = [...manualJumps, ...manualEngineFlags]

    markUnchecked('jumpKind', `Jump drive compatibility cannot be checked: missing drive or engine classification for ${namesOf(parts)}.`, parts.map(({ component }) => component.name), ['engine or jump drive classification'])
  }

  const manualCloaks = rows.filter((row) => row.component.type.key === 'cloakingDevice' && qtyValue(row.component, 'cloakCapacityHS') === null)

  if (cloak?.covers.value === false) warn('cloakCapacity', 'The cloaking device is too small for the class, so the class shows its full size.', { capacityHS: cloak.component.quantities.cloakCapacityHS, sizeHS })
  else if (manualCloaks.length) markUnchecked('cloakCapacity', `Cloaking coverage cannot be checked: missing cloak capacity for ${namesOf(manualCloaks)}.`, manualCloaks.map(({ component }) => component.name), ['cloak capacity'])

  const manualBeams = rows.filter((row) => isBeam(row) && qtyValue(row.component, 'rechargeRate') === null)
  const manualReactors = rows.filter((row) => row.component.type.key === 'reactor' && qtyValue(row.component, 'powerOutput') === null)

  if (power.shortfall) warn('power', 'The reactors give less power than the weapons need to recharge.', { output: power.output.value, demand: power.demand.value })
  else if ((manualBeams.length || manualReactors.length) && power.shortfall === null) {
    const parts = [...manualBeams, ...manualReactors]
    const missing = [...(manualBeams.length ? ['weapon recharge rate'] : []), ...(manualReactors.length ? ['reactor power output'] : [])]

    markUnchecked('power', `Weapon power balance cannot be checked: missing ${missing.join(' and ')} for ${namesOf(parts)}.`, parts.map(({ component }) => component.name), missing)
  }

  if (beams && !has('beamFireControl')) warn('beamsWithoutControl', 'The class has beam weapons but no beam fire control.')
  if (!beams && has('beamFireControl')) warn('controlWithoutBeams', 'The class has a beam fire control but no beam weapons.')
  if (has('missileLauncher') && !has('missileFireControl')) warn('launchersWithoutControl', 'The class has missile launchers but no missile fire control.')
  if (!has('missileLauncher') && has('missileFireControl')) warn('controlWithoutLaunchers', 'The class has a missile fire control but no missile launchers.')

  const shuttleRows = rows.filter(typeOf('cargoTransfer'))
  const knownShuttles = shuttleRows.filter(({ component }) => qtyValue(component, 'cargoShuttleStrength') !== null)
  const manualShuttles = shuttleRows.filter(({ component }) => qtyValue(component, 'cargoShuttleStrength') === null)
  const shuttleStrength = knownShuttles.length ? toNumber(floor(product(qtyValue(knownShuttles.at(-1).component, 'cargoShuttleStrength'), knownShuttles.at(-1).count))) : 0
  const shuttlePresent = shuttleStrength > 0
  const shuttleUnknown = !shuttlePresent && manualShuttles.length > 0

  const cargoRows = rows.filter(typeOf('cargoHold'))
  const knownCargoRows = cargoRows.filter(({ component }) => qtyValue(component, 'cargoPoints') !== null)
  const manualCargoRows = cargoRows.filter(({ component }) => qtyValue(component, 'cargoPoints') === null)
  const knownCargoTons = cargoTonsOfCapacity(toNumber(sumKnown(knownCargoRows, 'cargoPoints', true)))

  if (!shuttlePresent && knownCargoTons >= CARGO_WITHOUT_SHUTTLES_TONS && !shuttleUnknown) warn('cargoShuttles', `The class has ${formatCount(knownCargoTons)} t of cargo capacity (${namesOf(knownCargoRows)}) but no cargo shuttles (threshold: ${formatCount(CARGO_WITHOUT_SHUTTLES_TONS)} t).`, { cargoTons: knownCargoTons, threshold: CARGO_WITHOUT_SHUTTLES_TONS, parts: knownCargoRows.map(({ component }) => component.name) })
  else if (!shuttlePresent && ((shuttleUnknown && (knownCargoTons >= CARGO_WITHOUT_SHUTTLES_TONS || manualCargoRows.length)) || (!shuttleUnknown && manualCargoRows.length))) {
    const parts = [...(manualCargoRows.length ? manualCargoRows : []), ...(shuttleUnknown ? manualShuttles : [])]
    const missing = [...(manualCargoRows.length ? ['cargo capacity'] : []), ...(shuttleUnknown ? ['cargo shuttle strength'] : [])]

    markUnchecked('cargoShuttles', `Cargo shuttle requirement cannot be checked: missing ${missing.join(' and ')} for ${namesOf(parts)}.`, parts.map(({ component }) => component.name), missing)
  }

  // Passenger modules add to stored colonist capacity only after the shuttle check runs, so only colonist transport modules trigger this warning.
  const colonistRows = rows.filter(typeOf('colonistTransport'))
  const knownColonistRows = colonistRows.filter(({ component }) => qtyValue(component, 'colonistCapacity') !== null)
  const manualColonistRows = colonistRows.filter(({ component }) => qtyValue(component, 'colonistCapacity') === null)
  const knownColonists = toNumber(sumKnown(knownColonistRows, 'colonistCapacity', true))

  if (!shuttlePresent && knownColonists >= COLONISTS_WITHOUT_SHUTTLES && !shuttleUnknown) warn('colonistShuttles', `The class has ${formatCount(knownColonists)} colonist capacity (${namesOf(knownColonistRows)}) but no cargo shuttles (threshold: ${formatCount(COLONISTS_WITHOUT_SHUTTLES)}).`, { colonistCapacity: knownColonists, threshold: COLONISTS_WITHOUT_SHUTTLES, parts: knownColonistRows.map(({ component }) => component.name) })
  else if (!shuttlePresent && ((shuttleUnknown && (knownColonists >= COLONISTS_WITHOUT_SHUTTLES || manualColonistRows.length)) || (!shuttleUnknown && manualColonistRows.length))) {
    const parts = [...(manualColonistRows.length ? manualColonistRows : []), ...(shuttleUnknown ? manualShuttles : [])]
    const missing = [...(manualColonistRows.length ? ['colonist capacity'] : []), ...(shuttleUnknown ? ['cargo shuttle strength'] : [])]

    markUnchecked('colonistShuttles', `Colonist shuttle requirement cannot be checked: missing ${missing.join(' and ')} for ${namesOf(parts)}.`, parts.map(({ component }) => component.name), missing)
  }

  const troopRows = rows.filter(typeOf('troopTransport'))
  const knownFamilyRows = troopRows.filter(({ component }) => Number.isInteger(component.tech?.typeId))
  const unknownFamilyRows = troopRows.filter(({ component }) => !Number.isInteger(component.tech?.typeId))
  const families = [...new Set(knownFamilyRows.map(({ component }) => component.tech.typeId))]

  if (families.length > 1) {
    const summary = families.map((typeId) => `${troopFamilyLabel(typeId)} (${namesOf(knownFamilyRows.filter(({ component }) => component.tech.typeId === typeId))})`).join('; ')

    warn('mixedTroopBays', `Different troop transport bay types cannot be fitted on the same class: ${summary}.`, { families, parts: knownFamilyRows.map(({ component }) => component.name) })
  } else if (unknownFamilyRows.length && troopRows.length >= 2) {
    markUnchecked('mixedTroopBays', `Troop transport bay compatibility cannot be checked: missing troop transport bay type for ${namesOf(unknownFamilyRows)}.`, unknownFamilyRows.map(({ component }) => component.name), ['troop transport bay type'])
  }

  const knownTroopRows = troopRows.filter(({ component }) => qtyValue(component, 'troopCapacity') !== null)
  const manualTroopRows = troopRows.filter(({ component }) => qtyValue(component, 'troopCapacity') === null)
  const primaryTroopRows = families.length ? knownTroopRows.filter(({ component }) => component.tech?.typeId === families[0]) : knownTroopRows
  const knownTroops = toNumber(sumKnown(primaryTroopRows, 'troopCapacity', true))
  const allKnownTroops = toNumber(sumKnown(knownTroopRows, 'troopCapacity', true))

  if (!shuttlePresent && knownTroops >= TROOPS_WITHOUT_SHUTTLES && !shuttleUnknown) warn('troopShuttles', `The class has ${formatCount(knownTroops)} t of troop capacity (${namesOf(primaryTroopRows)}) but no cargo shuttles (threshold: ${formatCount(TROOPS_WITHOUT_SHUTTLES)} t).`, { troopCapacity: knownTroops, threshold: TROOPS_WITHOUT_SHUTTLES, parts: primaryTroopRows.map(({ component }) => component.name) })
  else if (!shuttlePresent && families.length > 1 && allKnownTroops >= TROOPS_WITHOUT_SHUTTLES) {
    const parts = [...knownTroopRows, ...(manualTroopRows.length ? manualTroopRows : []), ...(shuttleUnknown ? manualShuttles : [])]
    const missing = ['compatible troop bay type', ...(manualTroopRows.length ? ['troop capacity'] : []), ...(shuttleUnknown ? ['cargo shuttle strength'] : [])]

    markUnchecked('troopShuttles', `Troop shuttle requirement cannot be settled while mixed troop bay types are fitted (${formatCount(allKnownTroops)} t combined; threshold: ${formatCount(TROOPS_WITHOUT_SHUTTLES)} t).`, parts.map(({ component }) => component.name), missing)
  } else if (!shuttlePresent && ((shuttleUnknown && (knownTroops >= TROOPS_WITHOUT_SHUTTLES || manualTroopRows.length)) || (!shuttleUnknown && manualTroopRows.length))) {
    const parts = [...(manualTroopRows.length ? manualTroopRows : []), ...(shuttleUnknown ? manualShuttles : [])]
    const missing = [...(manualTroopRows.length ? ['troop capacity'] : []), ...(shuttleUnknown ? ['cargo shuttle strength'] : [])]

    markUnchecked('troopShuttles', `Troop shuttle requirement cannot be checked: missing ${missing.join(' and ')} for ${namesOf(parts)}.`, parts.map(({ component }) => component.name), missing)
  }

  const refuelRows = rows.filter(typeOf('fuelTransfer'))
  const knownRefuelRows = refuelRows.filter(({ component }) => qtyValue(component, 'refuellingRate') !== null)
  const manualRefuelRows = refuelRows.filter(({ component }) => qtyValue(component, 'refuellingRate') === null)
  const refuellingRate = knownRefuelRows.length ? toNumber(floor(product(qtyValue(knownRefuelRows.at(-1).component, 'refuellingRate'), knownRefuelRows.at(-1).count))) : 0

  if (sizeHS > SMALL_CRAFT_REFUELLING_MAX_HS) {
    if (refuellingRate > 0 && refuellingRate < SMALL_CRAFT_REFUELLING_LIMIT_LPH) warn('smallCraftRefuelling', `Small craft refuelling (${namesOf([knownRefuelRows.at(-1)])}, ${formatCount(refuellingRate)} L/h) cannot be used above ${SMALL_CRAFT_REFUELLING_MAX_HS} HS (1,000 t); this hull settles at ${sizeHS.toFixed(2)} HS, so effective refuelling rate drops to 0 L/h.`, { refuellingRate, limitLph: SMALL_CRAFT_REFUELLING_LIMIT_LPH, sizeHS, maxSizeHS: SMALL_CRAFT_REFUELLING_MAX_HS, parts: [knownRefuelRows.at(-1).component.name] })
    else if (manualRefuelRows.length) markUnchecked('smallCraftRefuelling', `Small craft refuelling limit cannot be checked above ${SMALL_CRAFT_REFUELLING_MAX_HS} HS: missing refuelling rate for ${namesOf(manualRefuelRows)}.`, manualRefuelRows.map(({ component }) => component.name), ['refuelling rate'])
  }

  const ordnanceRows = ship.ordnance || []
  const badOrdnance = ordnanceRows.filter((item) => item.amount === null || item.size === null || item.shipDecoy === null)
  const nonDecoyOrdnance = ordnanceRows.reduce((sum, item) => (item.shipDecoy === false && item.amount !== null && item.size !== null ? add(sum, product(item.size, item.amount)) : sum), ZERO)
  const nonDecoyMsp = toNumber(nonDecoyOrdnance)
  const magRows = rows.filter(({ component }) => component.type.key === 'magazine' || component.type.key === 'missileLauncher')
  const knownMagRows = magRows.filter(({ component }) => qtyValue(component, 'magazineCapacity') !== null)
  const manualMagRows = magRows.filter(({ component }) => qtyValue(component, 'magazineCapacity') === null)
  const knownMagMsp = toNumber(sumKnown(knownMagRows, 'magazineCapacity', false))

  if (badOrdnance.length) markUnchecked('excessOrdnance', `Ordnance template capacity cannot be checked: missing missile data for ${badOrdnance.map((item) => item.name).join(', ')}.`, badOrdnance.map((item) => item.name), ['missile size or decoy flag'])
  else if (nonDecoyMsp > knownMagMsp) {
    if (manualMagRows.length) markUnchecked('excessOrdnance', `Ordnance capacity cannot be checked against ${formatCount(nonDecoyMsp)} MSP of saved ordnance: missing magazine or launcher capacity for ${namesOf(manualMagRows)}.`, manualMagRows.map(({ component }) => component.name), ['magazine or launcher capacity'])
    else {
      const shortfall = toNumber(subtract(nonDecoyOrdnance, sumKnown(knownMagRows, 'magazineCapacity', false)))
      const magDetail = knownMagRows.length ? namesOf(knownMagRows) : 'no magazine or missile launcher fitted'

      warn('excessOrdnance', `Saved ordnance totals ${formatCount(nonDecoyMsp)} MSP against ${formatCount(knownMagMsp)} MSP of magazine and launcher capacity (${formatCount(shortfall)} MSP short; ${magDetail}).`, { ordnanceMsp: nonDecoyMsp, magazineMsp: knownMagMsp, shortfallMsp: shortfall, parts: knownMagRows.map(({ component }) => component.name) })
    }
  }

  if (ship.fuelTanker === true && ship.minimumFuel === 0) {
    const engineRows = rows.filter(typeOf('engine'))
    const knownEngineRows = engineRows.filter(({ component }) => qtyValue(component, 'enginePower') !== null)
    const manualEngineRows = engineRows.filter(({ component }) => qtyValue(component, 'enginePower') === null)
    const knownEnginePower = toNumber(sumKnown(knownEngineRows, 'enginePower', false))

    if (knownEnginePower > 0) warn('tankerNoReserve', `The tanker has a minimum fuel reserve of 0 L with ${formatCount(knownEnginePower)} EP of engines (${namesOf(knownEngineRows)}).`, { enginePower: knownEnginePower, minimumFuel: 0, parts: knownEngineRows.map(({ component }) => component.name) })
    else if (manualEngineRows.length) markUnchecked('tankerNoReserve', `Tanker minimum fuel check cannot be completed: missing engine power for ${namesOf(manualEngineRows)}.`, manualEngineRows.map(({ component }) => component.name), ['engine power'])
  }

  if (rows.filter(typeOf('tractorBeam')).reduce((sum, { count }) => sum + count, 0) > 1) warn('tractorBeams', 'A ship can have only one tractor beam.')
  for (const [key, name] of Object.entries(WARNED_DESIGNS)) if (rows.filter(typeOf(key)).length > 1) warn('oneDesign', `The game accepts only one ${name} design on a class.`)

  return { warnings, unchecked }
}

const unresolvedFigures = (missing, months) => Object.fromEntries(Object.entries(UNITS).map(([key, units]) => [key, key === 'deploymentMonths' ? envelope({ rule: FIT, value: months, units, status: STATUS.ASSUMED }) : unavailable({ rule: FIT, units, missing })]))

// The evaluation of a class whose figures cannot be worked out, naming what is missing.
export const unresolvedEvaluation = (missing, { months }, { entries = [], hull = null, warnings = [], unchecked = [] } = {}) => ({ status: 'unresolved', missing, entries, figures: unresolvedFigures(missing, months), minerals: null, classification: null, crew: null, quarters: null, power: null, maintenance: null, signatures: null, hull, jump: null, cloak: null, warnings, unchecked })

// Every figure of the class a plan makes. The plan has no `planProblems`. An unedited saved class goes to the shared rules with its own entries, so its figures keep their standing.
export const evaluatePlan = (plan, context) => {
  const settled = settle(plan, context)
  const { ship, saved, missing, leftOut, cloakChoice, jumpChoice } = settled

  if (missing.length) {
    return unresolvedEvaluation(missing, plan, { entries: settled.entries.filter(({ component }) => component).map(({ component, count }) => ({ component, count, role: roleOf(component, plan, settled) })), hull: settled.hull, warnings: shellWarnings(leftOut) })
  }

  // A level still to be researched weakens every figure of the hull it was sized with.
  const assumptions = jumpChoice?.assumptions || []
  const hull = { ...settled.hull, result: markHypothetical(settled.hull.result, assumptions) }
  const { value } = hull.result
  const { sizeHS } = value
  const fitted = settled.entries
  const rows = fitted.filter(({ count }) => count !== 0)
  const maintenance = saved ? classMaintenance(ship) : classMaintenance(ship, fitted, { plannedDeployment: plan.months })
  const classification = saved ? classifyClass(ship) : maintenance.classification
  const quarters = describeQuarters(ship, { catalogue: context.quarters, entries: fitted, plannedDeployment: plan.months })
  const crew = quarters.people
  const power = classPower(ship, saved ? undefined : fitted)
  const signatures = hullSignatures(hull)
  const thresholds = maintenance.allocation.value?.chanceToHit

  const fit = envelope({ rule: FIT, value: true, status: hull.result.status, assumptions: hull.result.assumptions, inputs: { present: ['component counts'] } })
  const read = (key, rule, parts, compute) => combine({ rule, units: UNITS[key], parts: { fit, ...parts }, compute })
  const total = (key, rule, wanted, name, whole) => {
    const { parts, read: sum } = totalOf(wanted, name, whole)

    return read(key, rule, parts, () => toNumber(sum()))
  }
  const ofType = (type) => rows.filter(typeOf(type))

  const engines = ofType('engine')
  const engine = engines.at(-1)?.component
  const drive = ofType('jumpDrive').at(-1)?.component
  const tanks = ofType('fuelStorage')
  const engineSize = totalOf(engines, 'sizeHS')
  const tankSize = totalOf(tanks, 'sizeHS')
  const powerRows = totalOf(engines, 'enginePower')
  const enginePower = read('enginePower', MOVEMENT, powerRows.parts, () => toNumber(powerRows.read()))
  const payloadHS = read('payloadHS', FIT, { ...engineSize.parts, ...tankSize.parts }, () => toNumber(subtract(fromDouble(sizeHS), add(engineSize.read(), tankSize.read()))))
  const fuelLitres = total('fuelLitres', CAPACITY, tanks, 'fuelLitres', true)
  const shields = ofType('shield')
  const shieldRows = totalOf(shields, 'shieldStrength', true)
  // The game refuses a second design, so no rule says which one counts. The missing part names the reason.
  const single = (designs, name) => (designs.length > 1 ? { [`a single ${name} design`]: null } : {})
  const oneEngine = single(engines, 'engine')
  const speedKmS = read('speedKmS', MOVEMENT, { enginePower }, (values) => (engine ? classSpeed({ enginePower: values.enginePower, sizeHS }) : SPEED_WITHOUT_ENGINES))
  const consumption = engine ? { ...oneEngine, enginePower, fuelPerEph: quantityOf(engine, 'fuelPerEph') } : { enginePower }
  const movement = (key, parts, compute) => read(key, MOVEMENT, { ...consumption, ...parts }, (values) => (engine ? compute(values) : 0))
  const jumpFigure = (key, name, scale = 1) => read(key, CAPACITY, drive ? { drive: quantityOf(drive, name) } : {}, (values) => (drive ? values.drive * scale : 0))
  const ofHull = (key, figure) => read(key, HULL, {}, () => figure)
  const carried = (key, result, compute = (figure) => figure, parts = {}) => combine({ rule: result.rule.id, units: UNITS[key], parts: { result, ...parts }, compute: (values) => compute(values.result) })

  const figures = markAllHypothetical({
    sizeHS: ofHull('sizeHS', sizeHS),
    armourHS: ofHull('armourHS', value.armourHS),
    armourBP: ofHull('armourBP', value.armourCost),
    armourWidth: ofHull('armourWidth', value.armourWidth),
    costBP: ofHull('costBP', value.cost),
    // The class update counts the crew of a living ship for its quarters and then sets it to none.
    crew: context.race.bioShips ? carried('crew', crew.crew, () => 0) : crew.crew,
    quartersDemand: quarters.demand,
    quartersCapacity: carried('quartersCapacity', quarters.fitted, ({ tons }) => tons),
    deploymentMonths: read('deploymentMonths', FIT, {}, () => plan.months),
    enginePower,
    speedKmS,
    fuelLitres,
    burnPerHour: movement('burnPerHour', {}, burnPerHour),
    rangeKm: movement('rangeKm', { fuel: fuelLitres, speed: speedKmS }, fullPowerRangeKm),
    enduranceHours: movement('enduranceHours', { fuel: fuelLitres }, enduranceHours),
    powerDemand: power.demand,
    powerOutput: power.output,
    failureRate: maintenance.afr,
    msp: maintenance.supplies,
    repairCost: maintenance.repair,
    maintenanceLife: carried('maintenanceLife', maintenance.life, ({ life }) => life),
    crossSectionHS: signatures.crossSection,
    thermal: carried('thermal', signatures.thermal.full, undefined, oneEngine),
    em: carried('em', signatures.em.shields, undefined, single(shields, 'shield')),
    shieldStrength: read('shieldStrength', CAPACITY, { ...shieldRows.parts, ...single(shields, 'shield') }, () => toNumber(shieldRows.read())),
    jumpCapacityHS: jumpFigure('jumpCapacityHS', 'jumpCapacityHS'),
    squadronSize: jumpFigure('squadronSize', 'jumpSquadronSize'),
    jumpRadiusKm: jumpFigure('jumpRadiusKm', 'jumpRadius', 1000),
    cargoTons: carried('cargoTons', total('cargoTons', CAPACITY, ofType('cargoHold'), 'cargoPoints', true), cargoTonsOfCapacity),
    hangarHS: carried('hangarHS', total('hangarHS', CAPACITY, rows.filter(({ component }) => component.type.key === 'militaryHangar' || component.type.key === 'commercialHangar'), 'hangarHS'), hangarHSOfCapacity),
    payloadHS,
    htk: total('htk', CAPACITY, rows, 'htk', true),
  }, assumptions)
  const cloaking = ofType('cloakingDevice').at(-1)?.component
  const jump = drive ? describeJump(drive, jumpChoice, ship, rows, figures.sizeHS) : null
  const cloak = cloaking ? { component: cloaking, choice: cloakChoice, covers: combine({ rule: 'design.cloakCover', parts: { fit, capacity: quantityOf(cloaking, 'cloakCapacityHS') }, compute: ({ capacity }) => capacity >= sizeHS }) } : null

  const checks = fitChecksOf(settled, rows, { sizeHS, power, jump, cloak })

  return {
    status: 'resolved',
    missing,
    entries: rows.map(({ component, count }, index) => ({ component, count, chanceToHit: saved ? rows[index].chanceToHit : thresholds?.[index] ?? null, role: roleOf(component, plan, settled) })),
    figures,
    minerals: maintenance.totals.results.minerals.value,
    classification,
    crew,
    quarters,
    power,
    maintenance,
    signatures,
    hull,
    jump,
    cloak,
    warnings: checks.warnings,
    unchecked: checks.unchecked,
  }
}

// The jump drives the finished fit can carry, as `classJumpOptions` gives them, or null when the hull does not settle. `largest` is a class of the context for a tender to serve.
export const jumpOptions = (plan, context, { largest = null, tenderStays = false } = {}) => {
  const { ship, missing, entries: fitted, cloakChoice } = settle(plan, context)

  if (missing.length) return null
  // The class lends its own drive to the saved option, so the entries here carry the other parts.
  const optionsFor = (entries) => classJumpOptions(ship, { ...sizingOf(plan, ship, context, cloakChoice), entries, tech: context.techs, selection: context.selection, largest, tenderStays })
  const options = optionsFor(fitted)
  const every = [options.saved, ...Object.values(options.self), ...Object.values(options.tender || {})]

  if (!every.some((option) => lacksBridge(fitted, option?.hull))) return options
  const bridged = optionsFor(withBridge(fitted, context))
  const pick = (option, other) => (lacksBridge(fitted, option?.hull) ? other : option)
  const both = (kinds, others) => kinds && { military: pick(kinds.military, others.military), commercial: pick(kinds.commercial, others.commercial) }

  return { saved: pick(options.saved, bridged.saved), self: both(options.self, bridged.self), tender: both(options.tender, bridged.tender) }
}

// ---- Tables ----------------------------------------------------------------------------------------------------------

const tableOf = (plan, context, inputs, change) => inputs.map((input) => ({ input, evaluation: evaluatePlan({ ...plan, ...change(input) }, context) }))

export const armourTable = (plan, context, layersList) => tableOf(plan, context, layersList, (layers) => ({ layers }))

export const deploymentTable = (plan, context, monthsList) => tableOf(plan, context, monthsList, (months) => ({ months }))

// The parts with `counts` of [id, count], in place where the design is fitted already and at the end where it is new. A count of 0 takes a design off.
const withCounts = (parts, counts) => {
  const wanted = new Map(counts)
  const kept = parts.map(({ id, count }) => ({ id, count: wanted.has(id) ? wanted.get(id) : count }))
  const added = counts.filter(([id]) => !parts.some((part) => part.id === id)).map(([id, count]) => ({ id, count }))

  return [...kept, ...added].filter(({ count }) => count > 0)
}

// Without an engineering design there is nothing to vary, so the table is empty.
export const engineeringTable = (plan, context, counts) => {
  const main = mainEngineering(plan, context)

  return main ? tableOf(plan, context, counts, (count) => ({ parts: withCounts(plan.parts, [[main.id, count]]) })) : []
}

// ---- Package searches --------------------------------------------------------------------------------------------------

const DEFAULT_BUDGET = Object.freeze({ candidates: 50000, ms: 10000 })
// Engineering spaces and maintenance storage, and the designs of them a search may fit.
export const SERVICE_TYPES = Object.freeze([ENGINEERING_COMPONENT_TYPE, MAINTENANCE_STORAGE_COMPONENT_TYPE])
export const serviceDesigns = ({ fixed }) => fixed.filter(({ type, tech }) => SERVICE_TYPES.includes(type.id) && tech.obsolete !== true)

// The plan with every part of some types replaced by `picks` of { component, count }.
export const partsWith = (plan, context, types, picks) => {
  const replaced = plan.parts.filter(({ id }) => types.includes(context.components.get(id)?.type.id)).map(({ id }) => [id, 0])

  return { ...plan, parts: withCounts(plan.parts, [...new Map([...replaced, ...picks.map(({ component, count }) => [component.id, count])])]) }
}

// The engineering and storage a plan has fitted, as { component, count }.
export const fittedPackage = (plan, { components }) => plan.parts.map(({ id, count }) => ({ component: components.get(id), count })).filter(({ component }) => SERVICE_TYPES.includes(component?.type.id))

const packageKey = (picks) => picks.map(({ component, count }) => `${component.id}x${count}`).sort().join()

const addCounts = (sum, counts) => ({ total: null, evaluated: sum.evaluated + counts.evaluated, pruned: null, unexplored: null, feasible: sum.feasible + counts.feasible, retained: 0, prunedBy: null })
const NO_COUNTS = Object.freeze({ total: null, evaluated: 0, pruned: null, unexplored: null, feasible: 0, retained: 0, prunedBy: null })

// Hands the turn back after each slice of the inner search, then returns its outcome.
export function* drive(run, step) {
  while (run.running) {
    run.advance()
    if (run.running) yield step(run.outcome())
  }

  const outcome = run.outcome()

  if (outcome.error) throw new Error(outcome.error)
  return outcome
}

function* searchEngineering(plan, context, { targetYears, maxParts }, candidates) {
  const catalogue = serviceDesigns(context)
  const packages = packageCount(maxParts, catalogue.length)
  const shipClass = plan.baseId === null ? context.blank : context.classById.get(plan.baseId)
  const met = []
  let counts = NO_COUNTS
  let considered = null
  const planWith = (picks) => partsWith(plan, context, SERVICE_TYPES, picks)
  const apply = (found) => {
    const next = planWith(found.picks)

    return { plan: next, package: found, evaluation: evaluatePlan(next, context) }
  }
  const reaches = ({ evaluation }) => evaluation.figures.maintenanceLife.value >= targetYears
  // The best complete fit so far. More engineering grows the armour, so only a finished evaluation proves the life.
  const answer = (outcome, reason, termination, found = met.reduce((best, item) => (!best || item.evaluation.figures.sizeHS.value < best.evaluation.figures.sizeHS.value ? item : best), null)) => ({ plan: found?.plan ?? null, package: found?.package ?? null, evaluation: found?.evaluation ?? null, life: found?.evaluation.figures.maintenanceLife ?? null, outcome, reason, missing: [], counts: { ...counts, retained: found ? 1 : 0 }, termination })
  // A package found so far is evaluated here, once, so that reading the outcome of a running search costs nothing.
  const step = ({ counts: inner, result }) => {
    if (result?.package && result.package !== considered) {
      considered = result.package
      const fitted = apply(considered)

      if (reaches(fitted)) met.push(fitted)
    }

    return { progress: 0, counts: addCounts(counts, inner), snapshot: () => answer('incomplete', null, null) }
  }
  const seen = new Set()
  let current = { plan, package: null, evaluation: evaluatePlan(plan, context) }
  const left = () => ({ candidates: candidates === null ? null : candidates - counts.evaluated, ms: null })

  if (current.evaluation.status !== 'resolved') return { ...answer('unresolved', null, TERMINATION.EXHAUSTED), missing: current.evaluation.missing }

  const passes = packages !== null && packages <= EXACT_PACKAGES ? MAX_PASSES : 0

  for (let pass = 0; pass < passes; pass++) {
    const { evaluation } = current

    if (evaluation.status !== 'resolved') return { ...answer('unresolved', null, TERMINATION.EXHAUSTED), missing: evaluation.missing }
    const inner = yield * drive(engineeringRun({ shipClass, entries: evaluation.entries, plannedDeployment: plan.months, catalogue, maxParts, targetYears }, { budget: left() }), step)
    const { package: found, status, reason, missing } = inner.result

    counts = addCounts(counts, inner.counts)
    if (!found) return { ...answer(status, reason, inner.termination), missing }
    const key = packageKey(found.picks)

    if (current.package && key === packageKey(current.package.picks) && reaches(current)) return answer(status, null, inner.termination, current)
    if (seen.has(key)) break
    seen.add(key)

    current = apply(found)
    if (reaches(current)) met.push(current)
    if (inner.termination !== TERMINATION.EXHAUSTED) return answer('incomplete', null, inner.termination)
    yield step({ counts: NO_COUNTS })
  }
  // The packages kept changing the hull, but one of them reached the target on its own hull.
  if (met.length) return answer('incomplete', 'unsettled', TERMINATION.EXHAUSTED)

  const fitOf = (picks) => {
    const { ship, entries, missing } = settle(planWith(picks), context)

    return missing.length ? { missing } : { maintenance: classMaintenance(ship, entries, { plannedDeployment: plan.months }) }
  }
  const inner = yield * drive(largestFirstRun({ shipClass, entries: current.evaluation.entries, plannedDeployment: plan.months, catalogue, maxParts, targetYears }, { budget: left(), fitOf }), step)
  const { package: found, status, reason, missing } = inner.result

  counts = addCounts(counts, inner.counts)
  return { ...answer(status, reason, inner.termination, found && apply(found)), missing }
}

const planRun = (kind, plan, context, options, budget, now, search) => createRun({ kind, input: { plan, ...options, selection: context.selection, componentState: context.source.componentState }, domain: { signature: `${kind}:${JSON.stringify(options)}`, total: null, ...options }, budget, now, search })

// A run whose result is { plan, package, evaluation, life, outcome, reason, missing }. `package` is the engineering and maintenance storage that reaches the target on the settled hull. 'optimal' means that no lighter package reaches the target on that finished hull. `reason` is an ENGINEERING_REASON, or 'unsettled' when the package keeps changing the hull it was sized for.
export const planEngineering = (plan, context, { targetYears, maxParts, budget = DEFAULT_BUDGET, now }) => planRun('planEngineering', plan, context, { targetYears, maxParts }, budget, now, () => searchEngineering(plan, context, { targetYears, maxParts }, budget.candidates ?? null))

function* searchReactors(plan, context, { maxParts, reserve }, candidates) {
  const evaluation = evaluatePlan(plan, context)
  const nothing = { plan: null, package: null, evaluation: null, reason: null }

  if (evaluation.status !== 'resolved') return { ...nothing, outcome: 'unresolved', missing: evaluation.missing, counts: NO_COUNTS, termination: TERMINATION.EXHAUSTED }
  const shipClass = plan.baseId === null ? context.blank : context.classById.get(plan.baseId)
  const catalogue = { source: context.source, reactors: researched(context, [REACTOR_COMPONENT_TYPE]) }
  let fitted = nothing
  // Evaluates a package once, when it is first seen, so that reading the outcome of a running search costs nothing.
  const finish = ({ result, counts, termination }) => {
    const found = result?.lightest

    if (found && found !== fitted.package) {
      const next = partsWith(plan, context, [REACTOR_COMPONENT_TYPE], found.entries)

      fitted = { ...nothing, plan: next, package: found, evaluation: evaluatePlan(next, context) }
    }

    return { ...(found ? fitted : nothing), outcome: result?.status ?? 'incomplete', missing: result?.request.demand.inputs.missing ?? [], counts, termination }
  }

  // Reactors do not change what the weapons draw, so one pass settles the package and the hull.
  return finish(yield * drive(reactorRun({ shipClass, entries: evaluation.entries, catalogue, maxCount: maxParts, reserve }, { budget: { candidates, ms: null } }), (outcome) => {
    const held = finish(outcome)

    return { progress: outcome.progress, counts: outcome.counts, snapshot: () => held }
  }))
}

// A run whose result is { plan, package, evaluation, outcome, reason, missing }. `reserve` is a share of the peak demand.
export const planReactors = (plan, context, { maxParts = 10, reserve = 0, budget = DEFAULT_BUDGET, now } = {}) => planRun('planReactors', plan, context, { maxParts, reserve }, budget, now, () => searchReactors(plan, context, { maxParts, reserve }, budget.candidates ?? null))

// ---- Briefs and comparisons --------------------------------------------------------------------------------------------

export const briefAlternative = (id, name, { figures, classification }) => {
  const { sizeHS, speedKmS, rangeKm, payloadHS, costBP, cargoTons, hangarHS, deploymentMonths } = figures

  return {
    id,
    name,
    figures: {
      sizeHS,
      speedKmS,
      rangeKm,
      payloadHS,
      costBP,
      cargoTons,
      hangarHS,
      deploymentMonths,
      classification: classification?.result ?? unavailable({ rule: FIT, missing: sizeHS.inputs.missing }),
      enduranceDays: ({ cruiseShare }) => (cruiseShare === null || cruiseShare === undefined ? unavailable({ rule: 'brief.cruiseEndurance', units: 'days', missing: ['the cruise power the brief measures endurance at'] }) : combine({ rule: 'brief.cruiseEndurance', units: 'days', parts: { hours: figures.enduranceHours }, compute: ({ hours }) => hours / cruiseShare / HOURS_PER_DAY })),
    },
  }
}

// What a plan changes, as [{ key, component?, from, to }]. A 'part' and a 'manual' row carry counts with 0 for not fitted, 'armour' the two components, and every other key the value of that field.
export const planChanges = (plan, basePlan, context) => {
  const changes = []
  const compare = (key, before, after, identify, show) => {
    const from = new Map(before.map((row) => [identify(row), row]))
    const to = new Map(after.map((row) => [identify(row), row]))

    for (const id of new Set([...from.keys(), ...to.keys()])) {
      const counts = { from: from.get(id)?.count ?? 0, to: to.get(id)?.count ?? 0 }

      if (counts.from !== counts.to) changes.push({ key, component: show(to.get(id) || from.get(id)), ...counts })
    }
  }

  compare('part', basePlan.parts, plan.parts, ({ id }) => id, ({ id }) => context.components.get(id) || { id, name: `Component ${id}` })
  compare('manual', basePlan.manual, plan.manual, (row) => JSON.stringify({ ...row, count: null }), (row) => manualEntries([row])[0].component)

  const armour = { from: armourOf(basePlan, context), to: armourOf(plan, context) }

  if (armour.from?.id !== armour.to?.id) changes.push({ key: 'armour', ...armour })
  for (const key of ['layers', 'months']) if (basePlan[key] !== plan[key]) changes.push({ key, from: basePlan[key], to: plan[key] })
  for (const key of ['jump', 'cloak']) if (!sameChoice(basePlan[key], plan[key])) changes.push({ key, from: basePlan[key], to: plan[key] })

  return changes
}
