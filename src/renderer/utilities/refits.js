// What refitting a ship from one class to another costs, which yards can take the work and what retooling a yard to a class costs: directional (A to B is not B to A), with every figure a result of a registered rule (utilities/provenance.js), so an input the save lacks gives an unavailable result that names it, never a cost of 0. The arithmetic is pure and takes plain class records; the loaders read them from an opened save. The Shipyards page shows them, and the class-to-yard eligibility builds on them.

import { roundHalfEven } from './design-rules'
import { MINERALS } from './minerals'
import { commercialSizeFactor, finishDays, flagOf, shipRate, shipyardFinish, shipyardUpgradeRate } from './production'
import { combine, ofRule, registerRule, unavailable, valueOrNull } from './provenance'
import { SHIPYARD_TYPE } from './shipyard-types'
import { markHypothetical } from './tech-scenarios'

const REFIT_VERSIONS = ['3.3.x']
// A refit adds 20% for the yard work, and the size change adds its own share of the added cost.
const REFIT_OVERHEAD = 0.2
// A target within the size window still has to meet the cost limit for the yard's current tooling.
export const SIZE_BAND = 0.2
export const toolingLimit = (tooling) => (Number.isFinite(tooling.cost) && tooling.cost >= 0 ? tooling.cost / 5 : null)
// The size band a yard with a tooled class admits a refit's source class by: the tooled class's size lies between 80% and 120% of the source's, the game's own ends of the band.
const SOURCE_BAND_LOW = 0.8
const SOURCE_BAND_HIGH = 1.2
// Retooling costs a half plus a quarter per slipway of the cheaper of the refit and the target class, times the race's shipyard operations.
const RETOOL_BASE = 0.5
const RETOOL_PER_SLIPWAY = 0.25
// A class's size is in hull spaces of 50 tons; a yard's capacity is in tons.
const TONS_PER_HS = 50

// FCT_ShipyardTask.TaskTypeID of a refit and of an automatic refit; FCT_Shipyard.TaskType of a retool.
export const REFIT_TASK_TYPES = Object.freeze([2, 4])
const RETOOL_TASK_TYPE = 7

registerRule({
  id: 'refit.cost',
  versions: REFIT_VERSIONS,
  units: 'BP',
  verification: 'confirmed',
  structure: ['FCT_ClassComponent.ClassID, ComponentID, NumComponent', 'FCT_ShipDesignComponents.Cost', 'FCT_ShipClass.Size'],
  note: 'The cost of refitting a ship from class A to class B: for each component of B, the count B has above A\'s (all of it when A lacks the component) times the component\'s cost. These are added up, and the sum is multiplied by a factor of 1.2 plus the absolute size difference over A\'s size. Components B has fewer of, or lacks, earn no credit. A to B and B to A are two figures.',
})

registerRule({
  id: 'refit.minerals',
  versions: REFIT_VERSIONS,
  units: 'units',
  verification: 'confirmed',
  structure: ['FCT_ClassComponent.NumComponent', 'FCT_ShipDesignComponents.Duranium, Neutronium, Corbomite, Tritanium, Boronide, Mercassium, Vendarite, Sorium, Uridium, Corundium, Gallicite'],
  note: 'The minerals of a refit: each component\'s added count, rounded to one decimal (a midpoint to the even neighbour), times its mineral cost, summed over the added components. The 20% overhead and the size surcharge add no minerals. Reproduced from the minerals of the stored refit tasks of saves.',
})

registerRule({
  id: 'refit.share',
  versions: REFIT_VERSIONS,
  units: '%',
  verification: 'confirmed',
  structure: ['refit.cost', 'FCT_ShipClass.Cost'],
  note: 'A refit\'s cost over the cost of a class, as a percentage: over the source class\'s cost (what the refit is of the ship\'s own price) or the target class\'s cost (what it is of a new build). The class named as the denominator is the one whose stored cost is used.',
})

registerRule({
  id: 'refit.noRetool',
  versions: REFIT_VERSIONS,
  units: 'yes or no',
  verification: 'estimated',
  structure: ['FCT_ShipClass.Size, Cost', 'refit.cost'],
  note: 'A yard also lists eligible targets from 80% to 120% of the tooled class\'s size if the refit from that class costs at most a fifth of its cost. A light yard has no tooling and lists eligible classes within capacity without either test. Obsolete classes, shipping line classes and captured designs not yet copied are excluded from these alternatives.',
})

registerRule({
  id: 'refit.retool',
  versions: REFIT_VERSIONS,
  units: 'BP',
  verification: 'estimated',
  structure: ['FCT_Shipyard.Slipways, BuildClassID', 'FCT_Race.ShipyardOperations', 'refit.cost', 'FCT_ShipClass.Cost'],
  note: 'The cost of retooling a yard tooled for class A to class B: the lesser of the refit from A to B and B\'s own cost, times 0.5 plus 0.25 per slipway, times the race\'s shipyard operations. An untooled yard takes B at once and free, and so does a yard whose refit from A to B costs nothing.',
})

registerRule({
  id: 'refit.yardEligibility',
  versions: REFIT_VERSIONS,
  units: '',
  verification: 'estimated',
  structure: ['FCT_Shipyard.SYType, Slipways, Capacity, BuildClassID, RetoolClassID, TaskType', 'FCT_ShipyardTask.ShipyardID', 'FCT_ShipClass.Size, Cost, Commercial, Obsolete, ClassShippingLineID, OtherRaceClassID', 'refit.noRetool'],
  note: 'Naval and commercial yards list the tooled class even when obsolete, over capacity, owned by a shipping line or non-commercial at a commercial yard. These restrictions apply to alternative classes, which need a retool if outside the size or cost limit. Prototype components block construction and refits. A refit needs a non-zero cost and a source that fits the yard and its type. The class tooled at the time of refit must be 80% to 120% of the source size. Light yards skip both tooling tests and cannot expand in capacity. Repair requires capacity and a commercial class at a commercial yard. Every task needs a free slipway.',
})

registerRule({
  id: 'refit.time',
  versions: REFIT_VERSIONS,
  units: 'days',
  verification: 'estimated',
  structure: ['refit.cost', 'production.shipRate'],
  note: 'The days a refit takes: its cost over the build rate of one slipway at a yard that takes the target class (the colony\'s shipyard build rate times a factor for the target\'s size, the size counted at a quarter for a commercial class). Minerals are not simulated. The rate is not compared with a saved figure of the job.',
  assumptions: ['one slipway works on the refit', 'the minerals are in stock'],
})

const isNumber = (value) => typeof value === 'number' && Number.isFinite(value)

const numberOf = (value) => (isNumber(value) ? value : null)

// Keep inclusive decimal endpoints inclusive after binary multiplication (for example 0.1 HS times 0.8).
const atMost = (value, limit) => value <= limit || value - limit <= Number.EPSILON * limit * 2

// A target is compared with the tooling, not with the source of a refit task.
export const inBand = (source, target) => (isNumber(source.sizeHS) && isNumber(target.sizeHS) ? atMost(source.sizeHS * (1 - SIZE_BAND), target.sizeHS) && atMost(target.sizeHS, source.sizeHS * (1 + SIZE_BAND)) : null)

// Whether a yard tooled for `tooled` lists `source` as the class a refit is from: the tooled class's size lies between 80% and 120% of the source's (the candidate class's own size against the class the yard is tooled for), so a source far smaller or larger than the tooled class is left out; true or false, or null when either size is not known.
export const sourceWithinBand = (tooled, source) => (isNumber(tooled.sizeHS) && isNumber(source.sizeHS) ? atMost(source.sizeHS * SOURCE_BAND_LOW, tooled.sizeHS) && atMost(tooled.sizeHS, source.sizeHS * SOURCE_BAND_HIGH) : null)

export const figure = ({ rule, value, present = [], units, assumptions }) => ofRule({ value, rule, inputs: { present }, units, assumptions })

// What a result over the classes rests on: nothing for saved ones, the class plan for an alternative (class-links.js `loadVariant`), whose figures the save does not hold.
const PLANNED = 'The parts and figures of '
export const planned = (...classes) => classes.filter((shipClass) => shipClass?.hypothetical).map(({ name }) => `${PLANNED}${name} are those of its class plan`)

// A result worked out from the result `source`, resting on the class plan the source rests on.
const carried = (result, source) => markHypothetical(result, source.assumptions.filter((text) => text.startsWith(PLANNED)))

// What must happen in the game to the hypothetical class among the two before a yard can do the work: { source (whether it is the class refitted from), words }, null when neither is hypothetical.
export const awaitedOf = (operation, target, source = null) => {
  const shipClass = [target, source].find((item) => item?.hypothetical)

  if (!shipClass) return null
  const built = shipClass !== target || operation === 'repair'
  const words = ['designed', ...(shipClass.undesigned.length ? ['researched'] : []), ...(built ? ['built'] : [])]

  return { source: shipClass !== target, words: words.length === 3 ? 'designed, researched and built' : words.join(' and ') }
}

const classLabel = (shipClass, role) => `the ${role} class${shipClass && shipClass.name ? ` ${shipClass.name}` : ''}`

// What a class is, for the arithmetic: { id, name, sizeHS, cost, commercial, obsolete, shippingLine, otherRace, prototype, crew, counts } with `counts` the component count by component id (null where the save gives none), and null for what the save does not give. A class that only the app holds (an alternative of a class plan, utilities/class-links.js) also has `hypothetical: true`: no yard can be assigned it until it is designed in the game.
const classOf = (row, counts, prototype) => Object.freeze({
  id: row.ShipClassID,
  name: row.ClassName,
  sizeHS: numberOf(row.Size),
  cost: row.Cost,
  commercial: row.Commercial === 1 ? true : row.Commercial === 0 ? false : null,
  obsolete: row.Obsolete === 1 ? true : row.Obsolete === 0 ? false : null,
  shippingLine: isNumber(row.ClassShippingLineID) ? row.ClassShippingLineID > 0 : null,
  otherRace: isNumber(row.OtherRaceClassID) ? row.OtherRaceClassID > 0 : null,
  prototype,
  crew: numberOf(row.Crew),
  counts: Object.freeze(counts),
})

const CLASS_SQL = 'select FCT_ShipClass.ShipClassID, FCT_ShipClass.ClassName, FCT_ShipClass.Size, FCT_ShipClass.Cost, FCT_ShipClass.Crew, FCT_ShipClass.Commercial, FCT_ShipClass.Obsolete, FCT_ShipClass.ClassShippingLineID, FCT_ShipClass.OtherRaceClassID from FCT_ShipClass where FCT_ShipClass.GameID = :GameID and FCT_ShipClass.RaceID = :RaceID order by FCT_ShipClass.ClassName'

const COMPONENT_SQL = `select FCT_ClassComponent.ClassID, FCT_ClassComponent.ComponentID, FCT_ClassComponent.NumComponent, FCT_ShipDesignComponents.Name, FCT_ShipDesignComponents.ComponentTypeID, FCT_ShipDesignComponents.Cost, FCT_ShipDesignComponents.Prototype, ${MINERALS.map(({ name }) => `FCT_ShipDesignComponents.${name}`).join(', ')} from FCT_ClassComponent inner join FCT_ShipClass on FCT_ShipClass.ShipClassID = FCT_ClassComponent.ClassID left join FCT_ShipDesignComponents on FCT_ShipDesignComponents.SDComponentID = FCT_ClassComponent.ComponentID where FCT_ShipClass.GameID = :GameID and FCT_ShipClass.RaceID = :RaceID`

const componentOf = (id, row) => Object.freeze({
  id,
  name: row.Name || null,
  typeId: numberOf(row.ComponentTypeID),
  cost: numberOf(row.Cost),
  minerals: Object.freeze(Object.fromEntries(MINERALS.map(({ name }) => [name, numberOf(row[name])]))),
})

const prototypeOf = (row) => (isNumber(row.Prototype) ? row.Prototype > 0 : null)

// Some components by ID, fitted to a class of the race or not: { components (as loadRefitClasses gives them), prototypes ({ [id]: true, false or null }), researched ({ [id]: 1 when the race has researched it, else 0 }) }. An ID the save does not hold has no entry.
export const loadRefitComponents = async (database, { GameID, RaceID }, ids) => {
  const [rows] = await database.query(`select FCT_ShipDesignComponents.SDComponentID, FCT_ShipDesignComponents.Name, FCT_ShipDesignComponents.ComponentTypeID, FCT_ShipDesignComponents.Cost, FCT_ShipDesignComponents.Prototype, ${MINERALS.map(({ name }) => `FCT_ShipDesignComponents.${name}`).join(', ')}, exists (select 1 from FCT_RaceTech where FCT_RaceTech.GameID = :GameID and FCT_RaceTech.RaceID = :RaceID and FCT_RaceTech.TechID = FCT_ShipDesignComponents.SDComponentID) as Researched from FCT_ShipDesignComponents where FCT_ShipDesignComponents.GameID in (0, :GameID) and FCT_ShipDesignComponents.SDComponentID in (${ids.map(Number).join(', ')})`, { replacements: { GameID, RaceID } })
  const byId = (read) => Object.freeze(Object.fromEntries(rows.map((row) => [row.SDComponentID, read(row)])))

  return Object.freeze({ components: byId((row) => componentOf(row.SDComponentID, row)), prototypes: byId(prototypeOf), researched: byId((row) => row.Researched) })
}

// The race's ship classes with the components each mounts, and the catalogue of those components: { classes, components }. `components` is by component id, each { id, name, typeId, cost, minerals }, a figure the save lacks null. A class's `counts` hold a number for each component it mounts, null for one whose count the save does not give, and no entry for one it does not mount; its `prototype` is true, false or null when a component's prototype flag is not in the save.
export const loadRefitClasses = async (database, { GameID, RaceID }) => {
  const [[classRows], [partRows]] = await Promise.all([database.query(CLASS_SQL, { replacements: { GameID, RaceID } }), database.query(COMPONENT_SQL, { replacements: { GameID, RaceID } })])
  const counts = {}
  const prototypes = {}
  const components = {}

  partRows.forEach((row) => {
    const own = (counts[row.ClassID] = counts[row.ClassID] || {})
    const flag = prototypeOf(row)
    const previous = row.ClassID in prototypes ? prototypes[row.ClassID] : false

    own[row.ComponentID] = isNumber(row.NumComponent) && own[row.ComponentID] !== null ? (own[row.ComponentID] || 0) + row.NumComponent : null
    prototypes[row.ClassID] = previous === true || flag === true ? true : previous === null || flag === null ? null : false

    if (!components[row.ComponentID]) {
      components[row.ComponentID] = componentOf(row.ComponentID, row)
    }
  })

  return Object.freeze({
    classes: Object.freeze(classRows.map((row) => classOf(row, counts[row.ShipClassID] || {}, row.ShipClassID in prototypes ? prototypes[row.ShipClassID] : false))),
    components: Object.freeze(components),
  })
}

// The race's ships by class: { [ShipClassID]: count }, the ships not destroyed.
export const loadShipCounts = async (database, { GameID, RaceID }) => {
  const [rows] = await database.query('select FCT_Ship.ShipClassID, count(*) as Ships from FCT_Ship where FCT_Ship.GameID = :GameID and FCT_Ship.RaceID = :RaceID and FCT_Ship.Destroyed = 0 group by FCT_Ship.ShipClassID', { replacements: { GameID, RaceID } })

  return Object.freeze(Object.fromEntries(rows.map((row) => [row.ShipClassID, row.Ships])))
}

const TASK_SQL = 'select FCT_ShipyardTask.TaskID, FCT_ShipyardTask.ShipyardID, FCT_ShipyardTask.TaskTypeID, FCT_ShipyardTask.ClassID, FCT_ShipyardTask.RefitID, FCT_ShipyardTask.UnitName, FCT_ShipyardTask.TotalBP, FCT_ShipyardTask.CompletedBP, FCT_ShipyardTask.Paused, FCT_ShipyardTask.NumShips, TaskClass.ClassName, TaskClass.Size, TaskClass.Commercial, TargetClass.Size as TargetSize, TargetClass.Commercial as TargetCommercial from FCT_ShipyardTask left join FCT_ShipClass TaskClass on TaskClass.ShipClassID = FCT_ShipyardTask.ClassID and TaskClass.GameID = FCT_ShipyardTask.GameID left join FCT_ShipClass TargetClass on TargetClass.ShipClassID = FCT_ShipyardTask.RefitID and TargetClass.GameID = FCT_ShipyardTask.GameID where FCT_ShipyardTask.GameID = :GameID and FCT_ShipyardTask.RaceID = :RaceID order by FCT_ShipyardTask.TaskID'

const taskOf = (row) => Object.freeze({
  id: row.TaskID,
  taskType: numberOf(row.TaskTypeID),
  classId: numberOf(row.ClassID),
  className: row.ClassName || null,
  refitId: isNumber(row.RefitID) && row.RefitID > 0 ? row.RefitID : null,
  name: row.UnitName || null,
  totalBP: numberOf(row.TotalBP),
  completedBP: numberOf(row.CompletedBP),
  remaining: isNumber(row.TotalBP) && isNumber(row.CompletedBP) ? row.TotalBP - row.CompletedBP : null,
  hulls: numberOf(row.NumShips),
  paused: Boolean(row.Paused),
  size: numberOf(row.Size),
  commercial: flagOf(row.Commercial),
  targetSize: numberOf(row.TargetSize),
  targetCommercial: flagOf(row.TargetCommercial),
})

// The race's shipyards as { id, populationId, colony, name, type, slipways, capacity, tooledId (the class it is tooled for, null for none, undefined when the save does not say), retoolId (the class a retool in progress is for, null for none), taskType (what the yard is modifying, 0 for nothing), requiredBP, completedBP, paused (true, false or null) and capacityTarget (the yard's own activity, null where the save has no figure), tasks (the tasks at the yard, a real 0 for none), taskRows (those tasks as the Production Recap reads one: { id, taskType, classId, className, refitId, name, totalBP (the current hull's), completedBP, remaining (the current hull's balance), hulls (the ships the task still builds, the current one and the later ones; null where the save does not say), paused, size and commercial (the class the task builds), targetSize and targetCommercial (the class a refit is to; null for a task that is not a refit) }, a real [] for none), shipBased }.
export const loadYards = async (database, { GameID, RaceID }) => {
  const [rows] = await database.query('select FCT_Shipyard.ShipyardID, FCT_Shipyard.PopulationID, FCT_Population.PopName, FCT_Shipyard.ShipyardName, FCT_Shipyard.SYType, FCT_Shipyard.Slipways, FCT_Shipyard.Capacity, FCT_Shipyard.BuildClassID, FCT_Shipyard.RetoolClassID, FCT_Shipyard.TaskType, FCT_Shipyard.RequiredBP, FCT_Shipyard.CompletedBP, FCT_Shipyard.PauseActivity, FCT_Shipyard.CapacityTarget, (select count(*) from FCT_ShipyardTask where FCT_ShipyardTask.ShipyardID = FCT_Shipyard.ShipyardID) as Tasks, FCT_Shipyard.ParentShipID from FCT_Shipyard left join FCT_Population on FCT_Population.PopulationID = FCT_Shipyard.PopulationID where FCT_Shipyard.GameID = :GameID and FCT_Shipyard.RaceID = :RaceID order by FCT_Shipyard.ShipyardName', { replacements: { GameID, RaceID } })
  const taskRows = {}

  const [stored] = await database.query(TASK_SQL, { replacements: { GameID, RaceID } })

  stored.forEach((row) => (taskRows[row.ShipyardID] = taskRows[row.ShipyardID] || []).push(taskOf(row)))

  return Object.freeze(rows.map((row) => Object.freeze({
    id: row.ShipyardID,
    populationId: row.PopulationID,
    colony: row.PopName || null,
    name: row.ShipyardName,
    type: row.SYType,
    slipways: row.Slipways,
    capacity: numberOf(row.Capacity),
    tooledId: isNumber(row.BuildClassID) ? (row.BuildClassID > 0 ? row.BuildClassID : null) : undefined,
    retoolId: isNumber(row.RetoolClassID) && row.RetoolClassID > 0 ? row.RetoolClassID : null,
    taskType: numberOf(row.TaskType),
    requiredBP: numberOf(row.RequiredBP),
    completedBP: numberOf(row.CompletedBP),
    paused: Boolean(row.PauseActivity),
    capacityTarget: numberOf(row.CapacityTarget),
    tasks: row.Tasks,
    taskRows: Object.freeze(taskRows[row.ShipyardID] || []),
    shipBased: row.ParentShipID > 0,
  })))
}

const MINERAL_COLUMNS = MINERALS.map(({ name }) => `FCT_ShipyardTask.${name}`).join(', ')

// The running refits (refit and automatic refit tasks) of the race, one row each as stored: { ID, ShipyardTaskType, PopulationID, Name, ShipyardName, SourceClassID, TargetClassID, TotalBP (the current hull's), CompletedBP, RemainingProduction (the current hull's balance), Hulls (the ships the task still builds, the current one and the later ones; null where the save does not say), Paused, Size, CommercialModifier, ...the minerals }. `RemainingProduction`, `Hulls`, `Paused`, `Size` and `CommercialModifier` are what the Production Recap reads for any shipyard task, so a refit's time left is the same figure there; `Size` and `CommercialModifier` are the target class's, its size and the factor of its `Commercial` flag, as the game dates a refit task (by the class a refit is to).
export const loadRefitTasks = async (database, { GameID, RaceID }) => {
  const [rows] = await database.query(`select FCT_ShipyardTask.TaskID as ID, FCT_ShipyardTask.TaskTypeID as ShipyardTaskType, FCT_ShipyardTask.PopulationID, FCT_ShipyardTask.UnitName as Name, FCT_ShipyardTask.ShipyardID, FCT_Shipyard.ShipyardName, FCT_ShipyardTask.ClassID as SourceClassID, FCT_ShipyardTask.RefitID as TargetClassID, FCT_ShipyardTask.TotalBP, FCT_ShipyardTask.CompletedBP, FCT_ShipyardTask.TotalBP - FCT_ShipyardTask.CompletedBP as RemainingProduction, FCT_ShipyardTask.NumShips as Hulls, FCT_ShipyardTask.Paused, TargetClass.Size, (case when TargetClass.Commercial = 0 then 1.0 when TargetClass.Commercial is null then null else 0.25 end) as CommercialModifier, ${MINERAL_COLUMNS} from FCT_ShipyardTask left join FCT_Shipyard on FCT_Shipyard.ShipyardID = FCT_ShipyardTask.ShipyardID left join FCT_ShipClass TargetClass on TargetClass.ShipClassID = FCT_ShipyardTask.RefitID and TargetClass.GameID = FCT_ShipyardTask.GameID where FCT_ShipyardTask.GameID = :GameID and FCT_ShipyardTask.RaceID = :RaceID and FCT_ShipyardTask.TaskTypeID in (${REFIT_TASK_TYPES.join(', ')}) order by FCT_ShipyardTask.TaskID`, { replacements: { GameID, RaceID } })

  return Object.freeze(rows.map((row) => Object.freeze(row)))
}

// The yards' retool activities as the Production Recap reads a shipyard activity, plus the classes involved: { ID, PopulationID, ShipyardName, SYType, Slipways, Capacity, SourceClassID, TargetClassID, UpgradeTaskType, RequiredBP, CompletedBP, RemainingProduction, Paused }.
export const loadRetoolTasks = async (database, { GameID, RaceID }) => {
  const [rows] = await database.query(`select FCT_Shipyard.ShipyardID as ID, FCT_Shipyard.PopulationID, FCT_Shipyard.ShipyardName, FCT_Shipyard.SYType, FCT_Shipyard.Slipways, FCT_Shipyard.Capacity, FCT_Shipyard.BuildClassID as SourceClassID, FCT_Shipyard.RetoolClassID as TargetClassID, FCT_Shipyard.TaskType as UpgradeTaskType, FCT_Shipyard.RequiredBP, FCT_Shipyard.CompletedBP, FCT_Shipyard.RequiredBP - FCT_Shipyard.CompletedBP as RemainingProduction, FCT_Shipyard.PauseActivity as Paused from FCT_Shipyard where FCT_Shipyard.TaskType = ${RETOOL_TASK_TYPE} and FCT_Shipyard.GameID = :GameID and FCT_Shipyard.RaceID = :RaceID order by FCT_Shipyard.ShipyardName`, { replacements: { GameID, RaceID } })

  return Object.freeze(rows.map((row) => Object.freeze(row)))
}

// The component differences of a refit from `source` to `target`, one row for each component whose count differs or is not known: { id, name, typeId, from, to, added, removed, cost, addedBP, unknown } with `from` and `to` the counts on the two classes (null where the save gives no count, 0 where a class does not mount the component), `added` what the target has above the source (all of it for a component the source lacks), `removed` what it has fewer of, `cost` the component's cost, `addedBP` added times cost (null when a cost or a count is unknown, 0 for nothing added) and `unknown` the roles ('source', 'target') whose count is not known, which leaves `added` and `removed` null. The added components come first, the dearest first, then the removed, which earn no credit.
export const classChanges = (source, target, components) => {
  const ids = [...new Set([...Object.keys(source.counts), ...Object.keys(target.counts)])]
  const rows = []
  const countOf = (shipClass, id) => (id in shipClass.counts ? shipClass.counts[id] : 0)

  ids.forEach((id) => {
    const from = countOf(source, id)
    const to = countOf(target, id)
    const unknown = [...(from === null ? ['source'] : []), ...(to === null ? ['target'] : [])]

    if (!unknown.length && from === to) {
      return
    }

    const component = components[id] || null
    const cost = component ? component.cost : null
    const added = unknown.length ? null : to > from ? to - from : 0

    rows.push({ id: component ? component.id : Number(id), name: component && component.name ? component.name : `component ${id}`, typeId: component ? component.typeId : null, from, to, added, removed: unknown.length ? null : from > to ? from - to : 0, cost, addedBP: unknown.length ? null : added === 0 ? 0 : cost === null ? null : added * cost, unknown })
  })

  return rows.sort((a, b) => (b.added > 0) - (a.added > 0) || (b.addedBP || 0) - (a.addedBP || 0) || a.name.localeCompare(b.name))
}

// What a changed component lacks in its counts: one entry for each class whose count of it the save does not give.
const countGaps = (change) => change.unknown.map((role) => `the count of ${change.name} on the ${role} class`)

const gaps = (source, target, changes) => {
  const missing = []

  if (!(isNumber(source.sizeHS) && source.sizeHS > 0)) {
    missing.push(`the size of ${classLabel(source, 'source')} above 0`)
  }

  if (!isNumber(target.sizeHS)) {
    missing.push(`the size of ${classLabel(target, 'target')}`)
  }

  changes.forEach((change) => (change.unknown.length ? missing.push(...countGaps(change)) : change.addedBP === null && missing.push(`the cost of ${change.name}`)))

  return missing
}

// The minerals of the added components as a result whose value is the amount of each mineral; each component's added count is rounded to one decimal, as the game does when it totals a refit's minerals.
const refitMinerals = (changes, components) => {
  const rule = 'refit.minerals'
  const missing = []
  const totals = Object.fromEntries(MINERALS.map(({ name }) => [name, 0]))

  changes.filter((change) => change.unknown.length).forEach((change) => missing.push(...countGaps(change)))
  changes.filter((change) => change.added > 0).forEach((change) => {
    const component = components[change.id]
    const count = roundHalfEven(change.added, 1)

    MINERALS.forEach(({ name }) => {
      const amount = component ? component.minerals[name] : null

      if (amount === null) {
        missing.push(`${name} of ${change.name}`)
      } else {
        totals[name] += count * amount
      }
    })
  })

  return missing.length ? unavailable({ rule, missing: [...new Set(missing)], units: 'units' }) : figure({ rule, value: totals, present: ['the added components\' counts and mineral costs'], units: 'units' })
}

// A refit from `source` to `target` without its minerals: { changes, added, overhead, surcharge, total }, `changes` the component differences (`classChanges`) and every other member a result: `added` the cost of the added components, `overhead` 20% of it, `surcharge` its share for the size change and `total` the refit's cost (the sum of the three). The classes are { sizeHS, counts, name } records and `components` the catalogue of `loadRefitClasses`.
export const refitTotal = (source, target, components) => {
  const rule = 'refit.cost'
  const changes = classChanges(source, target, components)
  const missing = gaps(source, target, changes)

  if (missing.length) {
    const none = unavailable({ rule, missing, units: 'BP' })

    return { changes, added: none, overhead: none, surcharge: none, total: none }
  }

  const addedBP = changes.reduce((total, change) => total + change.addedBP, 0)
  const surchargeShare = Math.abs(target.sizeHS - source.sizeHS) / source.sizeHS
  const present = ['the added components\' counts and costs', 'the two classes\' sizes']
  const make = (value) => markHypothetical(figure({ rule, value, present, units: 'BP' }), planned(source, target))

  return { changes, added: make(addedBP), overhead: make(addedBP * REFIT_OVERHEAD), surcharge: make(addedBP * surchargeShare), total: make(addedBP * (1 + REFIT_OVERHEAD + surchargeShare)) }
}

// A refit from `source` to `target`: `refitTotal`'s members and `minerals`, a result whose value is the amount of each mineral by name.
export const refitCost = (source, target, components) => {
  const refit = refitTotal(source, target, components)

  return { ...refit, minerals: carried(refitMinerals(refit.changes, components), refit.total) }
}

// A refit's cost as a percentage of a class's cost: `base` is { name, cost } of the class named as the denominator. Unavailable while the refit's cost or the class's cost is unknown or the cost is not above 0.
export const costShare = (total, base) => {
  const rule = 'refit.share'
  const missing = base.cost > 0 ? [] : [`the cost of ${base.name} above 0`]

  if (missing.length) {
    return unavailable({ rule, missing, present: total.inputs.present, units: '%' })
  }

  return combine({ rule, parts: { 'the refit\'s cost': total }, compute: (values) => values['the refit\'s cost'] / base.cost * 100, units: '%', inputs: { present: [`the cost of ${base.name}`] } })
}

// The yard lists its own tooling unconditionally. For another eligible target, the refit and both denominators run from the tooling, never from a ship picked for a refit.
export const noRetoolCheck = (tooling, target, refit) => {
  const rule = 'refit.noRetool'
  const units = 'yes or no'
  const same = tooling.id === target.id
  const withinSize = same ? null : inBand(tooling, target)
  const limit = same ? null : toolingLimit(tooling)
  const cost = valueOrNull(refit)
  const affordable = limit === null || cost === null ? null : atMost(cost, limit)
  const ok = same || (withinSize === false || affordable === false ? false : withinSize && affordable)
  const missing = []

  if (ok === null) {
    if (withinSize === null) {
      missing.push('the sizes of the tooled and target classes')
    }

    if (limit === null) {
      missing.push('the cost of the tooled class')
    }

    if (cost === null) {
      missing.push(...refit.inputs.missing)
    }
  }

  return { ok, withinSize, affordable, limit, result: missing.length ? unavailable({ rule, missing, units }) : markHypothetical(figure({ rule, value: ok, present: same ? ['the class the yard is tooled for'] : ['the directional size and refit cost tests'], units }), planned(tooling, target)) }
}

// The no-retool verdict of a class a Light yard lists, as `noRetoolCheck`'s members: true, with no size window and no cost test (`withinSize`, `affordable` and `limit` are null: a Light yard asks neither, and lists every class of the race within the yard's capacity). The caller has established that the class passes the yard's list (its race's, not obsolete, not a shipping line's or another race's, within the capacity); a refit to it is still priced by `refitTotal`, size-change surcharge and all.
export const listedNoRetool = () => {
  const rule = 'refit.noRetool'

  return { ok: true, withinSize: null, affordable: null, limit: null, result: ofRule({ value: true, rule, inputs: { present: ['the yard lists the class'] }, units: 'yes or no' }) }
}

// What retooling a yard to `target` costs, as { kind, cost }: `kind` 'immediate' for a yard with no class (it takes the target at once) or a refit that costs nothing, 'priced' otherwise, and `cost` a result of 'refit.retool' (0 for an immediate retool). `tooling` the class the yard is tooled for, null for none; `refit` the total result of the refit from the tooling to the target; `slipways` the yard's; `operations` the race's shipyard operations.
export const retoolCost = ({ tooling, target, refit, slipways, operations }) => {
  const rule = 'refit.retool'
  const marked = (result) => markHypothetical(result, planned(tooling, target))

  if (tooling === null) {
    return { kind: 'immediate', cost: marked(figure({ rule, value: 0, present: ['the yard has no class'], units: 'BP' })) }
  }

  const refitValue = valueOrNull(refit)

  if (refitValue === 0) {
    return { kind: 'immediate', cost: marked(figure({ rule, value: 0, present: ['the refit costs nothing'], units: 'BP' })) }
  }

  const missing = [...(refitValue === null ? refit.inputs.missing : []), ...(isNumber(operations) ? [] : ['the race\'s shipyard operations']), ...(isNumber(target.cost) ? [] : ['the target class cost']), ...(isNumber(slipways) ? [] : ['the yard\'s slipways'])]

  if (missing.length) {
    return { kind: 'priced', cost: unavailable({ rule, missing: [...new Set(missing)], units: 'BP' }) }
  }

  const value = Math.min(refitValue, target.cost) * (RETOOL_BASE + RETOOL_PER_SLIPWAY * slipways) * operations

  return { kind: 'priced', cost: marked(figure({ rule, value, present: ['the refit from the tooled class', 'the target\'s cost', 'the yard\'s slipways', 'the race\'s shipyard operations'], units: 'BP' })) }
}

export const YARD_OPERATIONS = Object.freeze(['build', 'refit', 'repair'])
// What a yard can do for a class: take it now, take it as soon as it is designed in the game (a hypothetical class only, which is never `capable`), take it once a slipway is free, take it after a retool, not take it, be of a type the rules do not cover, or not be decidable from the save.
export const YARD_STATES = Object.freeze(['capable', 'design', 'busy', 'retool', 'ineligible', 'unsupported', 'unknown'])
// The states of a yard that lists the class as it is tooled now, with a slipway free or not.
export const takesClass = ({ state }) => state === 'capable' || state === 'design' || state === 'busy'

// The class a yard is tooled for: the class record, null for none, undefined when the save does not say or the class is not in `classesById`.
export const tooledClassOf = (yard, classesById) => (yard.tooledId === null ? null : yard.tooledId === undefined ? undefined : classesById[yard.tooledId] || undefined)

const flagged = (blockers, gaps, value, blocker, gap) => {
  if (value === true) {
    blockers.push(blocker)
  } else if (value === null) {
    gaps.push(gap)
  }
}

export const refitOf = (from, to, { components, cache }) => {
  const key = `${from.id}>${to.id}`

  if (cache && cache.has(key)) {
    return cache.get(key)
  }

  const total = refitTotal(from, to, components).total

  if (cache) {
    cache.set(key, total)
  }

  return total
}

// Marks a blocker as the yard's own (its capacity or its kind) rather than the class's, and returns its text.
const yardBlocker = (assessment, text) => {
  assessment.yardBlockers.add(text)

  return text
}

// A capacity comparison is unknown if either measurement is missing.
const yardCapacityFit = (capacity, sizeHS) => (isNumber(capacity) && isNumber(sizeHS) ? sizeHS <= capacity / TONS_PER_HS : null)

// Only commercial yards restrict the class's commercial flag.
const yardCommercialFit = (yard, shipClass) => (yard.type === SHIPYARD_TYPE.COMMERCIAL ? shipClass.commercial : true)

// Record size and type separately so a known blocker still counts alongside a gap. A capacity too small is the yard's blocker, a commercial flag the class's.
const recordSizeAndType = (yard, shipClass, role, blockers, gaps, assessment) => {
  const { capacity } = yard
  const { sizeHS } = shipClass
  const subject = role === 'source' ? 'The source class' : 'The class'
  const fits = yardCapacityFit(capacity, sizeHS)

  if (fits === null) {
    if (!isNumber(capacity)) {
      gaps.push('the yard\'s capacity')
    }

    if (!isNumber(sizeHS)) {
      gaps.push(`the size of ${classLabel(shipClass, role)}`)
    }
  } else if (fits === false) {
    const text = `${subject} (${Math.ceil(sizeHS * TONS_PER_HS)} t) is larger than the yard's capacity (${Math.round(capacity)} t)`

    blockers.push(yardBlocker(assessment, text))

    if (role !== 'source') {
      assessment.capacityBlocker = text
    }
  }

  const commercial = yardCommercialFit(yard, shipClass)

  if (commercial === null) {
    gaps.push(`the commercial flag of ${classLabel(shipClass, role)}`)
  } else if (commercial === false) {
    blockers.push(`${subject} is not commercial and a commercial yard takes commercial classes only`)
  }

  return fits
}

// Light yards list classes instead of using tooling. Already-tooled targets bypass the restrictions for new tooling.
const targetToolingMode = (yard, target, restricted) => {
  const light = yard.type === SHIPYARD_TYPE.LIGHT

  if (light) {
    return 'light'
  }

  if (yard.tooledId === target.id) {
    return 'current'
  }

  if (restricted) {
    return 'blocked'
  }

  return yard.tooledId === null ? 'unassigned' : 'different'
}

// Light yards cannot grow or retool to take an oversized class.
const recordLightTooling = (fits, gaps, assessment) => {
  const { blockers, info } = assessment

  if (fits === false) {
    blockers.push(yardBlocker(assessment, 'A light yard can be neither retooled nor given more capacity'))
  }

  if (blockers.length || gaps.length) {
    return
  }

  assessment.tooling = { kind: 'listed', tooled: null, refit: null, check: listedNoRetool(), failed: [] }
  info.push('A light yard lists the class without tooling, of any size within its capacity')
}

// These reasons explain the need for a retool, not a refusal by the yard.
const retoolReasons = (tooled, otherRace, check) => {
  const failed = []

  if (check.withinSize === false) {
    failed.push(`The target is outside 80% to 120% of the size of ${tooled.name}`)
  }

  if (check.affordable === false) {
    failed.push(`The refit from ${tooled.name} exceeds a fifth of that class's cost`)
  }

  if (otherRace === true) {
    failed.push('The class is another race\'s')
  }

  return failed
}

// A retool from an unknown class cannot supply a refit cost.
const recordRetool = (tooled, target, label, context, assessment) => {
  const { missing, info } = assessment

  if (tooled === undefined) {
    missing.push('the class the yard is tooled for')
    assessment.tooling = { kind: 'unknown', tooled: undefined, refit: null, check: null, failed: [] }
    return
  }

  const refit = refitOf(tooled, target, context)
  const check = noRetoolCheck(tooled, target, refit)
  const otherRace = target.otherRace
  const failed = retoolReasons(tooled, otherRace, check)

  if (!failed.length) {
    if (otherRace === null) {
      missing.push(`whether ${label} is another race's`)
    }

    if (check.ok === null) {
      missing.push(...check.result.inputs.missing)
    }

    assessment.tooling = { kind: missing.length ? 'unknown' : 'compatible', tooled, refit, check, failed }
    info.push(`The target is within the size and refit cost limits of ${tooled.name}`)
    return
  }

  assessment.state = 'retool'
  info.push(...failed)
  assessment.tooling = { kind: 'retool', tooled, refit, check, failed }
}

// Size, type, obsolete and shipping-line restrictions become notes for an already-tooled target; the prototype restriction still applies.
const recordTargetTooling = (yard, target, context, classesById, assessment) => {
  const { blockers, missing, info, notes } = assessment
  const label = classLabel(target, 'target')
  const hard = []
  const gaps = []

  flagged(blockers, missing, target.prototype, 'The class has prototype components', `whether ${label} has prototype components`)
  const fits = recordSizeAndType(yard, target, 'target', hard, gaps, assessment)
  flagged(hard, gaps, target.obsolete, 'The class is obsolete', `whether ${label} is obsolete`)
  flagged(hard, gaps, target.shippingLine, 'The class belongs to a shipping line', `whether ${label} belongs to a shipping line`)

  if (yard.taskType === RETOOL_TASK_TYPE) {
    const retooling = classesById[yard.retoolId]

    notes.push(`The yard is being retooled${retooling ? ` for ${retooling.name}` : ''}; it keeps its tooled class until that completes`)
  }

  // Missing yard type or prototype data still goes into the verdict, but does not suppress a tooling assessment.
  const mode = targetToolingMode(yard, target, blockers.length || hard.length || gaps.length)

  if (mode === 'current') {
    assessment.tooling = { kind: 'tooled', tooled: target, refit: null, check: null, failed: [] }
    info.push('The yard is tooled for the class')

    if (hard.length) {
      notes.push(`The class is offered because the yard is tooled for it, whatever its other flags: ${hard.map((reason) => reason.charAt(0).toLowerCase() + reason.slice(1)).join('; ')}`)
    }

    return
  }

  if (mode === 'light') {
    flagged(hard, gaps, target.otherRace, 'The class is another race\'s, which a light yard does not list', `whether ${label} is another race's`)
  }

  blockers.push(...hard)
  missing.push(...gaps)

  if (mode === 'light') {
    recordLightTooling(fits, gaps, assessment)
  } else if (mode === 'unassigned') {
    assessment.state = 'retool'
    assessment.tooling = { kind: 'unassigned', tooled: null, refit: null, check: null, failed: [] }
    info.push('The yard has no tooled class: assigning one is free and immediate')
  } else if (mode === 'different') {
    recordRetool(tooledClassOf(yard, classesById), target, label, context, assessment)
  }
}

// Judge the source against the class that will be tooled at the time of the refit, not necessarily the current one.
const recordSourceBand = (yard, target, source, own, classesById, assessment) => {
  const { blockers, missing, info } = assessment
  const compatible = assessment.tooling?.kind === 'compatible'
  const afterRetool = assessment.state === 'retool' || (compatible && sourceWithinBand(assessment.tooling.tooled, source) === false && sourceWithinBand(target, source) === true)
  const tooled = afterRetool ? target : tooledClassOf(yard, classesById)
  const role = afterRetool ? 'target' : 'tooled'

  if (tooled === undefined) {
    missing.push('the class the yard is tooled for')
    return
  }

  const within = sourceWithinBand(tooled, source)

  if (within === null) {
    missing.push(afterRetool ? `the size of ${own} or of the class the yard would be tooled for after the retool` : `the size of ${own} or of the class the yard is tooled for`)
    return
  }

  const label = classLabel(tooled, role)
  const suffix = afterRetool ? ', the class the yard would be tooled for after the retool' : ''

  if (within) {
    if (compatible && afterRetool) {
      assessment.state = 'retool'
      const failed = ['The source class fits the target tooling but not the current tooling']

      assessment.tooling = { ...assessment.tooling, kind: 'retool', failed }
      info.push(...failed)
    }

    info.push(`The source class is within the size band of ${label}${suffix}`)
    return
  }

  blockers.push(`The source class (${Math.ceil(source.sizeHS * TONS_PER_HS)} t) is outside the size band of ${label} (${Math.ceil(tooled.sizeHS * TONS_PER_HS)} t)${suffix}, whose size must lie between 80% and 120% of the source's`)
}

// Source checks do not depend on whether the target already supplied a blocker or a gap.
const recordRefitSource = (yard, target, source, context, classesById, assessment) => {
  const { blockers, missing, notes } = assessment
  const own = classLabel(source, 'source')

  if (source.id === target.id) {
    blockers.push('A refit needs a source class other than its target')
  }

  recordSizeAndType(yard, source, 'source', blockers, missing, assessment)
  flagged(blockers, missing, source.shippingLine, 'The source class belongs to a shipping line', `whether ${own} belongs to a shipping line`)

  if (yard.type !== null && yard.type !== SHIPYARD_TYPE.LIGHT) {
    if (assessment.tooling && assessment.tooling.kind !== 'unknown') {
      recordSourceBand(yard, target, source, own, classesById, assessment)
    }
  }

  if (source.id !== target.id) {
    const cost = refitOf(source, target, context)

    if (valueOrNull(cost) === 0) {
      blockers.push('A refit that costs nothing is not created')
    } else if (valueOrNull(cost) === null) {
      missing.push(...cost.inputs.missing)
    }
  }

  if (source.commercial !== null && target.commercial !== null && source.commercial !== target.commercial) {
    notes.push('The two classes differ in their commercial flag. A commercial yard requires a commercial source and target.')
  }
}

// Whether `yard` can do `operation` ('build', 'refit' or 'repair') on `target`, with `source` the class being refitted from (only a refit has one): { operation, state (one of YARD_STATES), reasons (every blocker, every gap and the facts that decided it, as sentences), blockers, yardBlockers (the blockers that are the yard's own, its capacity or its kind, the others being the class's), capacityBlocker (the one that says the target is too large for the yard, null for none), missing, notes (what does not change the state), slipways { total, tasks, free }, tooling, result }. `tooling` is { kind ('tooled', 'retool', 'unassigned', 'listed' (a Light yard's, which needs no tooling) or 'unknown'), tooled (the class record, null for none), refit (the total result of tooled to target), check (the no-retool check), failed (why a retool is needed) }, null for a repair or a class that cannot be taken. `result` is a result of 'refit.yardEligibility' whose value is the state, unavailable for 'unknown' (naming the gaps) and for 'unsupported'. A figure the save lacks never reads as a pass: it leaves the state unknown unless a known blocker decides it. A refit's source class is judged by its own selector: the yard's capacity, the class's flags and, at a yard with a tooled class, the size band of the tooled class (`sourceWithinBand`), which a Light yard does not ask. `context` is { classesById, components, cache (an optional Map for the refits between classes) }.
export const yardEligibility = (yard, target, operation, context = {}, source = null) => {
  if (!YARD_OPERATIONS.includes(operation)) {
    throw new Error(`Unknown yard operation ${operation}`)
  }

  const rule = 'refit.yardEligibility'
  const { classesById = {} } = context
  const total = numberOf(yard.slipways)
  const tasks = yard.tasks
  const slipways = { total, tasks, free: total !== null ? total - tasks : null }
  const assessment = { blockers: [], yardBlockers: new Set(), capacityBlocker: null, missing: [], info: [], notes: [], tooling: null, state: 'capable' }
  const awaited = awaitedOf(operation, target, source)
  const { blockers, missing, info, notes } = assessment

  const finish = (final) => Object.freeze({
    operation,
    state: final,
    reasons: Object.freeze([...blockers, ...[...new Set(missing)].map((item) => `Not known: ${item}`), ...(final === 'unknown' || final === 'ineligible' ? [] : info)]),
    blockers: Object.freeze(blockers),
    yardBlockers: Object.freeze(blockers.filter((blocker) => assessment.yardBlockers.has(blocker))),
    capacityBlocker: assessment.capacityBlocker,
    missing: Object.freeze([...new Set(missing)]),
    notes: Object.freeze(notes),
    slipways: Object.freeze(slipways),
    tooling: assessment.tooling && Object.freeze(assessment.tooling),
    result: final === 'unknown' ? unavailable({ rule, missing: [...new Set(missing)], units: '' }) : final === 'unsupported' ? unavailable({ rule, missing: [`the rules for yard type ${yard.type}`], units: '' }) : markHypothetical(figure({ rule, value: final, present: ['the yard\'s type, slipways, tasks and capacity', 'the class\'s size and flags'], units: '' }), planned(target, source)),
  })

  if (yard.type !== null && !Object.values(SHIPYARD_TYPE).includes(yard.type)) {
    info.push(`Yard type ${yard.type} is not covered by the rules`)

    return finish('unsupported')
  }

  if (yard.type === SHIPYARD_TYPE.REPAIR && operation !== 'repair') {
    blockers.push(yardBlocker(assessment, 'A repair yard neither builds nor refits ships'))

    return finish('ineligible')
  }

  if (yard.type === null) {
    missing.push('the yard\'s type')
  }

  if (operation === 'repair') {
    recordSizeAndType(yard, target, 'target', blockers, missing, assessment)
  } else {
    recordTargetTooling(yard, target, context, classesById, assessment)

    if (operation === 'refit' && source) {
      recordRefitSource(yard, target, source, context, classesById, assessment)
    }
  }

  if (awaited) {
    notes.push(`The ${awaited.source ? 'source ' : ''}class must first be ${awaited.words} in the game`)
  }

  // The chosen source can force a retool even for an otherwise compatible target.
  if (yard.shipBased === true && assessment.state === 'retool') {
    blockers.push(yardBlocker(assessment, 'A ship-based yard cannot change its tooling'))
  }

  let final = blockers.length ? 'ineligible' : missing.length ? 'unknown' : assessment.state

  if (final === 'capable') {
    if (slipways.free === null) {
      missing.push('the yard\'s slipways')
      final = 'unknown'
    } else if (slipways.free <= 0) {
      final = 'busy'
      info.push(`All ${total} slipway${total === 1 ? ' is' : 's are'} working`)
    } else if (awaited) {
      final = 'design'
    }
  } else if (final === 'retool' && slipways.free !== null && slipways.free <= 0) {
    notes.push(`All ${total} slipway${total === 1 ? ' is' : 's are'} working`)
  }

  return finish(final)
}

// A yard's rate on a refit to `target`, a result of 'production.shipRate': the colony's build rate times a factor for the target's size, the size counted at a quarter for a commercial class (`commercialSizeFactor` of the class's `Commercial` flag). `modifiers` the colony's production modifiers row (undefined when the colony has none read).
export const refitRate = (modifiers, target) => shipRate(modifiers, { Size: target.sizeHS, CommercialModifier: commercialSizeFactor(target.commercial) })

// The days a refit takes at `rate` (`refitRate`'s result): a result of 'refit.time', unavailable while the cost or the rate is unknown or the rate is not above 0. A refit that costs nothing takes 0 days.
export const refitTime = (total, rate) => {
  const rule = 'refit.time'

  if (!(total && total.status !== 'unavailable')) {
    return unavailable({ rule, missing: total ? total.inputs.missing : ['the refit\'s cost'] })
  }

  return carried(finishDays({ rule, rate, remaining: total.value, remainingName: 'the refit\'s cost' }).result, total)
}

// The days a retool takes at `yard` ({ type, capacity, slipways }): its cost (a result of 'refit.retool') over the yard's activity rate, shared among the yard's slipways, as the Production Recap times a retool in progress; a result of 'production.shipyardUpgradeFinish'. `modifiers` the colony's production modifiers row.
export const retoolTime = (modifiers, yard, cost) => {
  const shipyard = { SYType: yard.type, Capacity: yard.capacity, Slipways: yard.slipways, UpgradeTaskType: RETOOL_TASK_TYPE, Paused: 0, RemainingProduction: valueOrNull(cost) }

  return carried(shipyardFinish(modifiers, shipyard, shipyardUpgradeRate(modifiers, shipyard)).result, cost)
}

const SAME_BP = 1e-6

// A stored refit task against the rule: { source, target, expected (the rule's total, null when unknown), stored, matches (true, false, null) } where the classes are looked up by id in `classesById`; `matches` compares the stored TotalBP with the rule within a millionth, and is null when a class is not in the save or the rule is unavailable.
export const checkRefitTask = (task, classesById, components) => {
  const source = classesById[task.SourceClassID] || null
  const target = classesById[task.TargetClassID] || null
  const refit = source && target ? refitCost(source, target, components) : null
  const expected = refit ? valueOrNull(refit.total) : null
  const stored = numberOf(task.TotalBP)

  return { source, target, refit, expected, stored, matches: expected === null || stored === null ? null : Math.abs(expected - stored) <= SAME_BP * Math.max(1, Math.abs(stored)) }
}

// A stored retool activity against the rule, with the same members: `expected` the rule's retool cost from the yard's tooled class to the retool class, `stored` its RequiredBP. A yard with no class has nothing to price.
export const checkRetoolTask = (task, classesById, components, operations) => {
  const source = classesById[task.SourceClassID] || null
  const target = classesById[task.TargetClassID] || null
  const refit = source && target ? refitCost(source, target, components) : null
  const priced = target && refit ? retoolCost({ tooling: source, target, refit: refit.total, slipways: task.Slipways, operations }) : null
  const expected = priced ? valueOrNull(priced.cost) : null
  const stored = numberOf(task.RequiredBP)

  return { source, target, refit, priced, expected, stored, matches: expected === null || stored === null ? null : Math.abs(expected - stored) <= SAME_BP * Math.max(1, Math.abs(stored)) }
}
