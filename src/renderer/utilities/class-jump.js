import { sizeClassHull } from './class-hull'
import { COMPONENT_CLOAK, MINERALS, flagOf, quantityOf, recomputedComponent } from './design-data'
import { COMMERCIAL_JUMP_DRIVE_TECH, COMMERCIAL_JUMP_MULTIPLIER, MILITARY_JUMP_DRIVE_TECH, TONS_PER_HS, jumpDriveDesign, listedJumpCapacityHS, roundHalfEven } from './design-rules'
import { STATUS, combine, envelope, ofRule, registerRule, unavailable } from './provenance'
import { JUMP_DRIVE_TECH_TYPES, JUMP_EFFICIENCY_TECH_TYPE, SQUADRON_RADIUS_TECH_TYPE, SQUADRON_SIZE_TECH_TYPE } from './race-tech'
import { hypotheticalOf, markAllHypothetical, markHypothetical, resolveChoices } from './tech-scenarios'

const COVER = 'design.jumpCover'
const FIGURES = 'design.jumpFigures'
const PROPOSAL = 'design.jumpDriveProposal'
const HULL = 'design.classHull'
const JUMP_DRIVE_COMPONENT_TYPE = 16
const SWARM = 2
const SWARM_EXTRA_SHIPS = 3
const LINES = { efficiency: JUMP_EFFICIENCY_TECH_TYPE, squadronSize: SQUADRON_SIZE_TECH_TYPE, radius: SQUADRON_RADIUS_TECH_TYPE }
const LINE_NAMES = { efficiency: 'jump drive efficiency level', squadronSize: 'jump squadron size level', radius: 'squadron jump radius level' }

registerRule({
  id: COVER,
  versions: ['3.3.x'],
  verification: 'estimated',
  structure: ['FCT_ShipDesignComponents.ComponentValue, BGTech4', 'FCT_ShipDesignComponents.MilitarySystem of the engines', 'FCT_ShipClass.Size'],
  note: 'The capacity limits the size of each ship, not a total. In a standard transit any number of ships can use one drive, and ships with military engines and ships with commercial engines each need a drive that holds the largest of them. A military drive serves both. A commercial drive serves only ships with commercial engines or none. A squadron transit needs one drive for the largest ship of the whole fleet and no more ships than the squadron size, the ship with the drive included. A tender that stays at the jump point can be larger than its own drive allows. The saves store no transit results to compare with.',
})

registerRule({
  id: FIGURES,
  versions: ['3.3.x'],
  verification: 'confirmed',
  structure: ['FCT_ShipDesignComponents.Size, JumpDistance', 'FCT_ShipClass.Size'],
  note: 'The share is the HS of the drive over the HS of the finished hull. The radius is stored in thousands of km. A squadron arrives together at a random distance from the jump point, up to the radius.',
})

registerRule({
  id: PROPOSAL,
  versions: ['3.3.x'],
  verification: 'assumed',
  structure: ['design.jumpDriveDesign', 'FCT_RaceTech.TechID', 'FCT_TechSystem.AdditionalInfo, AdditionalInfo2'],
  note: 'A proposed jump drive has the smallest capacity listed in the design window that covers the ships it is for.',
  assumptions: ['The proposed drive has not been designed or researched.'],
})

const isJumpDrive = ({ component }) => component?.type.id === JUMP_DRIVE_COMPONENT_TYPE

// The kind of a saved drive: 'military', 'commercial' or null when the design does not say. Its military flag is clear on both kinds, so only the type tech tells them apart. A proposed drive names no techs, so its kind comes from the choice that sized it.
export const jumpDriveKind = (component) => {
  const techs = component.tech?.designedFrom || []

  return techs.includes(COMMERCIAL_JUMP_DRIVE_TECH) ? 'commercial' : techs.includes(MILITARY_JUMP_DRIVE_TECH) ? 'military' : null
}

const multiplierOf = (kind) => kind === 'commercial' ? COMMERCIAL_JUMP_MULTIPLIER : 1

const chooseLevels = (tech, selection) => {
  const resolution = resolveChoices(tech, selection)
  const levels = {}
  const techs = {}
  const missing = []

  for (const [key, typeId] of Object.entries(LINES)) {
    const { level, hypothetical, unresolved } = resolution[typeId]

    // The efficiency line has no cost factor.
    if (level?.info > 0 && (key === 'efficiency' || level.info2 > 0)) levels[key] = level
    else missing.push(LINE_NAMES[key])
    techs[key] = level && { id: level.id, name: level.name, hypothetical, unresolved: unresolved?.reason || null }
  }

  return { levels, techs, missing, assumptions: hypotheticalOf(resolution, JUMP_DRIVE_TECH_TYPES).assumptions }
}

// Returns the drive for a needed size in HS. One capacity always gives the same record, so the hull loop can see that the fit has stopped changing.
const driveDesigner = ({ source, specialNprId }, { efficiency, squadronSize, radius }, kind) => {
  const made = new Map()
  const multiplier = multiplierOf(kind)
  const ships = Number.isInteger(specialNprId) ? Math.trunc(squadronSize.info) + (specialNprId === SWARM ? SWARM_EXTRA_SHIPS : 0) : null
  const distance = Math.trunc(radius.info)

  return (neededHS) => {
    const capacityHS = listedJumpCapacityHS(neededHS)

    if (capacityHS === null) return null
    if (!made.has(capacityHS)) {
      const design = jumpDriveDesign({ shipSizeHS: capacityHS / multiplier, efficiency: efficiency.info, squadronSizeCost: squadronSize.info2, squadronRadiusCost: radius.info2, commercial: kind === 'commercial' })
      const component = recomputedComponent({
        id: `jump:${kind}:${efficiency.id}:${squadronSize.id}:${radius.id}:${capacityHS}`,
        name: kind === 'commercial' ? `JC${roundHalfEven(capacityHS / 20, 2)}K Commercial Jump Drive` : `J${Math.round(capacityHS * TONS_PER_HS)}(${ships ?? '?'}-${distance}) Military Jump Drive`,
        typeId: JUMP_DRIVE_COMPONENT_TYPE,
        sizeHS: design.sizeHS,
        cost: design.cost,
        crew: design.crew,
        htk: design.htk,
        powerDemand: 0,
        minerals: { ...Object.fromEntries(MINERALS.map((mineral) => [mineral, 0])), ...design.minerals },
        flags: { military: false, shippingLine: false, noMaintFailure: false, singleSystemOnly: false, shipyardRepairOnly: false },
        quantities: { jumpCapacityHS: capacityHS, jumpSquadronSize: ships, jumpRadius: distance },
      }, { source, rule: PROPOSAL })

      made.set(capacityHS, component)
    }

    return made.get(capacityHS)
  }
}

const providerOf = (design, { atLeastHS = 0, coversHull = true }) => ({ sizeHS }) => {
  const component = design(Math.max(atLeastHS, coversHull ? sizeHS : 0))

  return component && [{ component, componentId: component.id, count: 1 }]
}

// A drive sized with the hull, as `{ kind, provider, techs, missing, assumptions }`. `provider` is the `jumpDrive` option of sizeClassHull, or null when `missing` names a level the race lacks. `techs` has the level used on each line, with the reason when a chosen one was refused. `assumptions` name the levels still to be researched and belong on every figure of the fit. `atLeastHS` is the largest other ship to cover. `coversHull: false` leaves the ship itself out, for a tender that stays at the jump point.
export const jumpDriveProvider = (shipClass, { tech, selection, kind = 'military', atLeastHS, coversHull }) => {
  const { levels, techs, missing, assumptions } = chooseLevels(tech, selection)

  return Object.freeze({ kind, provider: missing.length ? null : providerOf(driveDesigner(shipClass, levels, kind), { atLeastHS, coversHull }), techs, missing, assumptions })
}

// Whether the ship counts as military-engined in a transit. A class with no engine moves with the commercial-engined ships.
export const militaryEngined = ({ name }, entries) => {
  const broken = entries.filter(({ component }) => !component)
  const flags = entries.filter(({ component, count }) => count !== 0 && component?.type.key === 'engine').map(({ component }) => flagOf(component, 'military'))

  if (broken.length) return unavailable({ rule: COVER, missing: broken.map(({ componentId }) => `component ${componentId} of ${name}`) })
  if (new Set(flags.map(({ value }) => value)).size > 1) return unavailable({ rule: COVER, missing: [`a single kind of engine on ${name}`] })

  return combine({ rule: COVER, parts: Object.fromEntries(flags.map((flag, index) => [`engine ${index + 1}`, flag])), inputs: { present: [`components of ${name}`] }, compute: (values) => Object.values(values).some(Boolean) })
}

// `fits` compares the sizes, `accepts` the kind of drive with the kind of engine, and `covers` needs both.
export const coverOf = (component, kind, sizeHS, engines) => {
  const type = kind ? ofRule({ rule: COVER, value: kind, inputs: { present: [`type of ${component.name}`] } }) : unavailable({ rule: COVER, missing: [`type of ${component.name}`] })
  const fits = combine({ rule: COVER, parts: { capacity: quantityOf(component, 'jumpCapacityHS'), size: sizeHS }, compute: ({ capacity, size }) => capacity >= size })
  const accepts = combine({ rule: COVER, parts: { type, military: engines }, compute: ({ type, military }) => type === 'military' || !military })

  return { fits, accepts, covers: combine({ rule: COVER, parts: { fits, accepts }, compute: ({ fits, accepts }) => fits && accepts }) }
}

const unresolved = (kind, missing, techs, hull = null) => ({ status: 'unresolved', kind, capacityMultiplier: kind && multiplierOf(kind), component: null, techs, hull, figures: null, ship: null, largest: null, missing })

const describe = ({ component, kind, techs, hull, engines, largest, assumptions }) => {
  if (hull.status !== 'resolved') return unresolved(kind, hull.result.inputs.missing, techs, hull)
  const hullHS = combine({ rule: HULL, parts: { hull: hull.result }, units: 'HS', compute: ({ hull }) => hull.sizeHS })
  const sizeHS = quantityOf(component, 'sizeHS')
  const capacityHS = quantityOf(component, 'jumpCapacityHS')
  const figures = {
    sizeHS,
    capacityHS,
    hullHS,
    share: combine({ rule: FIGURES, parts: { drive: sizeHS, hull: hullHS }, compute: ({ drive, hull }) => drive / hull }),
    cost: quantityOf(component, 'cost'),
    crew: quantityOf(component, 'crew'),
    htk: quantityOf(component, 'htk'),
    minerals: quantityOf(component, 'minerals'),
    squadronSize: quantityOf(component, 'jumpSquadronSize'),
    radiusKm: combine({ rule: FIGURES, parts: { radius: quantityOf(component, 'jumpRadius') }, units: 'km', compute: ({ radius }) => radius * 1000 }),
  }
  const mark = (results) => markAllHypothetical(results, assumptions)
  const largestHS = largest && (largest.sizeHS > 0 ? envelope({ rule: COVER, value: largest.sizeHS, status: STATUS.CONFIRMED, units: 'HS', inputs: { present: [`size of ${largest.name}`] } }) : unavailable({ rule: COVER, missing: [`size of ${largest.name}`], units: 'HS' }))

  return {
    status: 'resolved',
    kind,
    capacityMultiplier: kind && multiplierOf(kind),
    component,
    techs,
    hull: { ...hull, result: markHypothetical(hull.result, assumptions) },
    figures: mark(figures),
    ship: mark(coverOf(component, kind, hullHS, engines)),
    largest: largest && mark(coverOf(component, kind, largestHS, militaryEngined(largest, largest.entries))),
    missing: [],
  }
}

const savedOption = (shipClass, { entries, tech, largest, sizing }) => {
  const mounted = shipClass.entries.filter((entry) => isJumpDrive(entry) && entry.count !== 0)

  if (!mounted.length) return shipClass.entries.some(({ component }) => !component) ? unresolved(null, ['every saved component'], null) : null
  if (mounted.length > 1 || mounted[0].count !== 1) return unresolved(null, ['a single saved jump drive'], null)
  const fit = entries === shipClass.entries ? entries : [...entries.filter((entry) => !isJumpDrive(entry)), ...mounted]
  const [{ component }] = mounted
  const techs = Object.fromEntries(Object.entries(LINES).map(([key, typeId]) => {
    const known = (component.tech?.designedFrom || []).map((id) => tech.known[id]).find((item) => item?.typeId === typeId)

    return [key, known ? { id: known.id, name: known.name, hypothetical: false, unresolved: null } : null]
  }))

  return describe({ component, kind: jumpDriveKind(component), techs, hull: sizeClassHull(shipClass, { ...sizing, entries: fit }), engines: militaryEngined(shipClass, fit), largest, assumptions: [] })
}

const proposedOption = (shipClass, { entries, largest, sizing }, choice) => {
  const { kind, provider, techs, missing } = choice

  if (missing.length) return unresolved(kind, missing, techs)
  let listed = true
  const jumpDrive = (state) => {
    const rows = provider(state)

    listed = rows !== null
    return rows
  }
  const hull = sizeClassHull(shipClass, { ...sizing, entries, jumpDrive })
  const component = hull.result.value?.entries.find(isJumpDrive).component

  if (!component) return unresolved(kind, listed ? hull.result.inputs.missing : ['a listed jump drive capacity large enough for the ship'], techs, hull)
  const assumptions = [...choice.assumptions]

  if (!sizing.quarters) assumptions.push('The crew quarters stay as fitted.')
  if (!sizing.cloak && entries.some((entry) => entry.component?.type.id === COMPONENT_CLOAK && entry.count !== 0)) assumptions.push('The cloaking device stays as fitted.')

  return describe({ component, kind, techs, hull, engines: militaryEngined(shipClass, entries), largest, assumptions })
}

const bothKinds = (option) => ({ military: option('military'), commercial: option('commercial') })

// The jump drives a class can carry, each with its own finished hull: `saved` the one it mounts (null for none), `self` a replacement of each kind for the class alone, and `tender` one of each kind that also covers `largest`, another class. `tech` is a loadTechChoices result and `selection` a selectionOf result. `tenderStays` leaves the tender's own size out of its drive, for one that never makes the transit. The remaining options go to sizeClassHull. A commercial drive on a military-engined class is still worked out, with `ship.accepts` false.
export const classJumpOptions = (shipClass, { entries = shipClass.entries, tech, selection, largest = null, tenderStays = false, ...sizing }) => {
  const base = { entries, tech, largest, sizing }
  const tender = (kind) => {
    const choice = jumpDriveProvider(shipClass, { tech, selection, kind, atLeastHS: largest.sizeHS, coversHull: !tenderStays })

    return largest.sizeHS > 0 ? proposedOption(shipClass, base, choice) : unresolved(kind, [`size of ${largest.name}`], choice.techs)
  }

  return {
    saved: savedOption(shipClass, base),
    self: bothKinds((kind) => proposedOption(shipClass, base, jumpDriveProvider(shipClass, { tech, selection, kind }))),
    tender: largest && bothKinds(tender),
  }
}
