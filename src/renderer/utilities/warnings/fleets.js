import { linkTo, place } from '../deep-links'
import { isKnownNumber } from '../math'
import { TRAINING_COMMAND, TRAINING_JOINS, allOf, amount, anyOf, bodyText, checksOf, figure, hiddenNeed, needInputs, needsCell, needsSignature, needWords, readMiningSites, rowsOf, systemText, verdictRows } from './common'

export const group = { key: 'fleets', title: 'Fleets', summary: 'Review fleets that sit idle, carry cargo with no orders or hold orders they cannot carry out.' }

export const IDLE_FLEETS_KEY = 'idle-fleets'

// The words that open the line under an idle fleet, before the name of the place.
export const LOCATION_WORDS = Object.freeze({ parked: 'At', orbiting: 'Orbiting', jumpPoint: 'At a jump point in', deepSpace: 'Deep space in' })

// The places whose parked fleets the warning leaves out: the title and the option name them.
export const PARKED_PLACES = 'colonies and anchorages'

const idleFleetLocation = (fleet) => {
  if (fleet.ParkedName) {
    return `${LOCATION_WORDS.parked} ${fleet.ParkedName}`
  } else if (fleet.OrbitBodyID > 0) {
    return `${LOCATION_WORDS.orbiting} ${bodyText(fleet)}`
  } else if (fleet.JumpPointID) {
    return `${LOCATION_WORDS.jumpPoint} ${systemText(fleet)}`
  }

  return `${LOCATION_WORDS.deepSpace} ${systemText(fleet)}`
}

const idleFleetOrders = (fleet) => [fleet.StandingOrders ? 'Standing orders' : null, fleet.ConditionalOrders ? 'Conditional orders' : null].filter(Boolean).join(', ') || '—'

const cargoLabel = (ship, count) => [
  ship.Colonists ? `${count(ship.Colonists)} colonists` : null,
  ship.Installations ? `${count(ship.Installations, 2)} installations` : null,
  ship.Minerals ? `${count(ship.Minerals)} t of minerals` : null,
  ship.Other ? `${count(ship.Other, 2)} other cargo` : null,
].filter(Boolean).join(', ')

// The input a fleet's military verdict waits on besides its flags: whether a ship of the fleet is of a class the game does not mark commercial.
const MILITARY_GAP = 'whether a ship of the fleet is of a class that is not commercial'

// A known military class decides the fleet; a missing class matters only if no known class qualifies.
const MILITARY_SHIPS = '(case when exists (select 1 from FCT_Ship VIR_MilitaryShip inner join FCT_ShipClass VIR_MilitaryClass on VIR_MilitaryClass.ShipClassID = VIR_MilitaryShip.ShipClassID where VIR_MilitaryShip.FleetID = FCT_Fleet.FleetID and VIR_MilitaryShip.GameID = FCT_Fleet.GameID and VIR_MilitaryShip.RaceID = FCT_Fleet.RaceID and VIR_MilitaryClass.Commercial = 0) then 1 when exists (select 1 from FCT_Ship VIR_UnknownShip left join FCT_ShipClass VIR_UnknownClass on VIR_UnknownClass.ShipClassID = VIR_UnknownShip.ShipClassID where VIR_UnknownShip.FleetID = FCT_Fleet.FleetID and VIR_UnknownShip.GameID = FCT_Fleet.GameID and VIR_UnknownShip.RaceID = FCT_Fleet.RaceID and VIR_UnknownClass.ShipClassID is null) then null else 0 end)'

// Mobile military fleet, or null until its classes can be identified.
const MILITARY_FLEET = `(FCT_Fleet.ShippingLine = 0 and FCT_Fleet.CivilianFunction = 0 and FCT_Fleet.Speed > 1 and ${MILITARY_SHIPS})`

const IDLE_FLEET = `(${MILITARY_FLEET} and FCT_Fleet.AnchorFleetID = 0)`

const ORPHANED = '((FCT_Fleet.AssignedPopulationID <> 0) and FCT_Population.PopulationID is null)'

// The component types of a station: a Maintenance Module and a Recreational Module.
const MAINTENANCE_MODULE = 48
const RECREATIONAL_MODULE = 57

// The game's own distance of a ship at a colony or at a fleet with recreational modules: the same system and less than this many km apart on each axis.
const NEAR = 1
const AXES = ['Xcor', 'Ycor']

const UNNAMED = { colony: 'an unnamed colony', fleet: 'an unnamed fleet' }

export const PARKED_GAPS = {
  colony: 'the system and position of the body of a colony',
  componentType: 'the type of a component a ship of a fleet that may hold recreational or maintenance modules carries',
  shipClass: 'the class of a ship of a fleet that may hold recreational or maintenance modules',
  command: 'the type of the naval administration the fleet sits under',
  military: MILITARY_GAP,
}

// The populations of the race with the position of their bodies.
const populationsQuery = ({ GameID, RaceID }) => `select FCT_Population.PopulationID, FCT_Population.PopName, FCT_Population.Population, FCT_Population.SystemID, FCT_Population.SystemBodyID, FCT_SystemBody.Xcor, FCT_SystemBody.Ycor from FCT_Population left join FCT_SystemBody on FCT_SystemBody.SystemBodyID = FCT_Population.SystemBodyID where FCT_Population.GameID = ${GameID} and FCT_Population.RaceID = ${RaceID} order by FCT_Population.PopulationID`

// No damage rows means no damage to this component.
const DAMAGED_MODULES = 'coalesce((select sum(FCT_DamagedComponent.Number) from FCT_DamagedComponent where FCT_DamagedComponent.ShipID = FCT_Ship.ShipID and FCT_DamagedComponent.GameID = FCT_Ship.GameID and FCT_DamagedComponent.ComponentID = FCT_ClassComponent.ComponentID), 0)'

// The component count less its damage, floored at zero.
const UNDAMAGED_MODULES = `max(FCT_ClassComponent.NumComponent - ${DAMAGED_MODULES}, 0)`

// The ships that count for a station: those not carried in a hangar.
const UNDOCKED = 'FCT_Ship.MothershipID = 0'

// Track unmatched classes and component definitions separately; a class with no components is not an unmatched component.
const SHIP_CLASS_UNKNOWN = 'FCT_ShipClass.ShipClassID is null'

const COMPONENT_TYPE_UNKNOWN = '(FCT_ClassComponent.ClassID is not null and FCT_ShipDesignComponents.ComponentTypeID is null)'

// Undamaged modules of this type on undocked ships.
const moduleColumns = (type, name) => `sum(case when FCT_ShipDesignComponents.ComponentTypeID = ${type} then ${UNDAMAGED_MODULES} end) as ${name}Working`

// Undocked station modules and the ships whose class or component definition is missing.
const stationsQuery = ({ GameID, RaceID }) => `select FCT_Fleet.FleetID, FCT_Fleet.FleetName, FCT_Fleet.SystemID, FCT_Fleet.Xcor, FCT_Fleet.Ycor, ${moduleColumns(MAINTENANCE_MODULE, 'Maintenance')}, ${moduleColumns(RECREATIONAL_MODULE, 'Recreational')}, count(distinct case when ${COMPONENT_TYPE_UNKNOWN} then FCT_Ship.ShipID end) as Untyped, count(distinct case when ${SHIP_CLASS_UNKNOWN} then FCT_Ship.ShipID end) as Unclassed from FCT_Fleet inner join FCT_Ship on FCT_Ship.FleetID = FCT_Fleet.FleetID left join FCT_ShipClass on FCT_ShipClass.ShipClassID = FCT_Ship.ShipClassID left join FCT_ClassComponent on FCT_ClassComponent.ClassID = FCT_Ship.ShipClassID left join FCT_ShipDesignComponents on FCT_ShipDesignComponents.SDComponentID = FCT_ClassComponent.ComponentID where FCT_Fleet.GameID = ${GameID} and FCT_Fleet.RaceID = ${RaceID} and ${UNDOCKED} and (FCT_ShipDesignComponents.ComponentTypeID in (${MAINTENANCE_MODULE}, ${RECREATIONAL_MODULE}) or ${SHIP_CLASS_UNKNOWN} or ${COMPONENT_TYPE_UNKNOWN}) group by FCT_Fleet.FleetID order by FCT_Fleet.FleetName, FCT_Fleet.FleetID`

// The fleets of those rows, each with its modules by type, in the order of the rows.
const stationsOf = (rows) => rows.map((row) => ({ FleetID: row.FleetID, FleetName: row.FleetName, SystemID: row.SystemID, Xcor: row.Xcor, Ycor: row.Ycor, Modules: { [MAINTENANCE_MODULE]: row.MaintenanceWorking, [RECREATIONAL_MODULE]: row.RecreationalWorking }, Untyped: row.Untyped, Unclassed: row.Unclassed }))

// Whether `other` lies at the fleet's place by the game's test: the same system and within 1 km on both axes (1, 0, or null while a position it needs is not stored; one axis that settles it is enough).
const atPlace = (fleet, other) => allOf(fleet.SystemID === other.SystemID, ...AXES.map((axis) => (isKnownNumber(other[axis]) ? Math.abs(fleet[axis] - other[axis]) < NEAR : null)))

// A working module proves support. Otherwise an unidentified component or class can leave it unknown.
const holds = (station, type) => station.Modules[type] > 0 ? 1 : station.Untyped > 0 || station.Unclassed > 0 ? null : 0

// Whether a station can support the fleet: a maintenance module any fleet takes, a recreational one every fleet but one under a Training command, which the game gives no shore leave.
const supports = (station, fleet) => anyOf(holds(station, MAINTENANCE_MODULE), allOf(holds(station, RECREATIONAL_MODULE), isKnownNumber(fleet.Training) ? Number(!fleet.Training) : null))

const stationGaps = (fleet, station) => [
  ...(supports(station, fleet) === null && station.Untyped > 0 ? [PARKED_GAPS.componentType] : []),
  ...(supports(station, fleet) === null && station.Unclassed > 0 ? [PARKED_GAPS.shipClass] : []),
  ...(supports(station, fleet) === null && !isKnownNumber(fleet.Training) && holds(station, RECREATIONAL_MODULE) !== 0 ? [PARKED_GAPS.command] : []),
]

// A missing colony body, station component or class, or command type can leave the parking decision open.
const parkedAt = (fleet, populations, stations) => {
  const colonies = populations.map((population) => ({ population, verdict: atPlace(fleet, population) }))
  const anchorages = stations.filter((station) => station.FleetID !== fleet.FleetID).map((station) => ({ station, verdict: allOf(atPlace(fleet, station), supports(station, fleet)) }))
  const colony = colonies.filter((entry) => entry.verdict === 1).map((entry) => entry.population).sort((a, b) => Number(b.SystemBodyID === fleet.OrbitBodyID) - Number(a.SystemBodyID === fleet.OrbitBodyID) || (b.Population || 0) - (a.Population || 0))[0]
  const anchorage = anchorages.find((entry) => entry.verdict === 1)

  return {
    Parked: anyOf(...colonies.map((entry) => entry.verdict), ...anchorages.map((entry) => entry.verdict)),
    ParkedName: colony ? colony.PopName || UNNAMED.colony : anchorage ? anchorage.station.FleetName || UNNAMED.fleet : null,
    ParkedGaps: [...new Set([...(colonies.some((entry) => entry.verdict === null) ? [PARKED_GAPS.colony] : []), ...anchorages.filter((entry) => entry.verdict === null).flatMap((entry) => stationGaps(fleet, entry.station))])],
  }
}

export const checks = checksOf([
  {
    key: IDLE_FLEETS_KEY,
    group: group.key,
    severity: 'attention',
    title: (count, options = {}) => `${amount(count, 'idle fleet')}${options.idleFleetsAtColonies ? '' : ` away from the ${PARKED_PLACES}`}`,
    rule: 'A military fleet is one that is not a shipping line or a civilian fleet, is faster than 1 and holds a ship of a class that is not commercial; the warning lists it when it has no orders and a ship that is neither overhauling nor docked, and a fleet whose ships are all of commercial classes is left out. Fleets following another fleet are left out, and so are fleets parked at a colony or an anchorage unless the option is on. A fleet is parked when it lies within 1 km, on both axes, of a colony (a deep space population included) or of another fleet with an undamaged recreational or maintenance module aboard a ship that is not docked in a hangar; a fleet under a Training command counts only at a colony or at a maintenance module.',
    evidence: {
      verification: 'confirmed',
      versions: ['3.3.x'],
      structure: ['FCT_Fleet.ShippingLine, CivilianFunction, Speed, AnchorFleetID, SystemID, Xcor, Ycor, ParentCommandID', 'FCT_Ship.MaintenanceState, MothershipID, ShipClassID', 'FCT_ShipClass.ShipClassID, Commercial', 'FCT_MoveOrders', 'FCT_Population.SystemID, SystemBodyID, Population', 'FCT_SystemBody.Xcor, Ycor', 'FCT_ClassComponent.NumComponent', 'FCT_ShipDesignComponents.ComponentTypeID', 'FCT_DamagedComponent.Number', 'FCT_NavalAdminCommand.AdminCommandTypeID', 'DIM_NavalAdminCommandType.Description'],
      note: 'Flags mobile military fleets (not shipping lines or civilian fleets, faster than 1, and carrying at least one non-commercial ship class) with no move orders and at least one active ship neither in maintenance nor docked in a mothership. Fleets parked within 1 km of a friendly colony or an active friendly recreational or maintenance module (or only a colony or maintenance module for fleets under a Training command) are excluded unless the option includes parked fleets. Fleets whose colony position, ship class, component type or command cannot be resolved are listed separately as not evaluated.',
    },
    columns: [
      { key: 'fleet', text: 'Fleet' },
      { key: 'ships', text: 'Ships', align: 'end' },
      { key: 'orders', text: 'Orders' },
    ],
    options: ['idleFleetsAtColonies'],
    async read(ctx) {
      const { GameID, RaceID } = ctx

      const [fleets, populations, stations] = await Promise.all([
        rowsOf(ctx, `select FCT_Fleet.FleetID, FCT_Fleet.FleetName, FCT_Fleet.SystemID, FCT_Fleet.Xcor, FCT_Fleet.Ycor, FCT_Fleet.ParentCommandID, FCT_Fleet.ShippingLine, FCT_Fleet.CivilianFunction, FCT_Fleet.Speed, FCT_Fleet.AnchorFleetID, FCT_RaceSysSurvey.Name as SystemName, FCT_Fleet.OrbitBodyID, FCT_SystemBody.BodyClass, FCT_SystemBody.PlanetNumber, FCT_SystemBody.OrbitNumber, FCT_SystemBodyName.Name as SystemBodyName, FCT_Star.ComponentNumber, VIR_Ships.Ships, ${MILITARY_SHIPS} as Military, ${IDLE_FLEET} as Verdict, ${TRAINING_COMMAND} as Training, (select FCT_JumpPoint.WarpPointID from FCT_JumpPoint where FCT_JumpPoint.SystemID = FCT_Fleet.SystemID and FCT_JumpPoint.GameID = FCT_Fleet.GameID and FCT_JumpPoint.Xcor = FCT_Fleet.Xcor and FCT_JumpPoint.Ycor = FCT_Fleet.Ycor limit 1) as JumpPointID, (select count(*) from FCT_FleetStandingOrder where FCT_FleetStandingOrder.FleetID = FCT_Fleet.FleetID) as StandingOrders, (select count(*) from FCT_FleetConditionalOrder where FCT_FleetConditionalOrder.FleetID = FCT_Fleet.FleetID and FCT_FleetConditionalOrder.GameID = FCT_Fleet.GameID) as ConditionalOrders from FCT_Fleet inner join (select FCT_Ship.FleetID, count(*) as Ships, sum(case when FCT_Ship.MaintenanceState <> 2 and FCT_Ship.MothershipID = 0 then 1 else 0 end) as Available from FCT_Ship where FCT_Ship.GameID = ${GameID} and FCT_Ship.RaceID = ${RaceID} group by FCT_Ship.FleetID) as VIR_Ships on VIR_Ships.FleetID = FCT_Fleet.FleetID and VIR_Ships.Available > 0 left join FCT_RaceSysSurvey on FCT_RaceSysSurvey.SystemID = FCT_Fleet.SystemID and FCT_RaceSysSurvey.RaceID = FCT_Fleet.RaceID and FCT_RaceSysSurvey.GameID = FCT_Fleet.GameID left join FCT_SystemBody on FCT_SystemBody.SystemBodyID = FCT_Fleet.OrbitBodyID left join FCT_SystemBodyName on FCT_SystemBodyName.SystemBodyID = FCT_Fleet.OrbitBodyID and FCT_SystemBodyName.RaceID = FCT_Fleet.RaceID left join FCT_Star on FCT_Star.StarID = FCT_SystemBody.StarID ${TRAINING_JOINS} where FCT_Fleet.GameID = ${GameID} and FCT_Fleet.RaceID = ${RaceID} and ${IDLE_FLEET} is not 0 and not exists (select 1 from FCT_MoveOrders where FCT_MoveOrders.FleetID = FCT_Fleet.FleetID) order by FCT_Fleet.FleetName`),
        rowsOf(ctx, populationsQuery(ctx)),
        rowsOf(ctx, stationsQuery(ctx)),
      ])

      const anchorages = stationsOf(stations)
      const parked = fleets.map((fleet) => ({ ...fleet, ...parkedAt(fleet, populations, anchorages) }))

      return verdictRows(ctx, parked, {
        verdict: (fleet) => (ctx.options.idleFleetsAtColonies ? fleet.Verdict : allOf(fleet.Verdict, fleet.Parked === null ? null : Number(!fleet.Parked))),
        missing: (fleet) => [...(fleet.Military === null ? [PARKED_GAPS.military] : []), ...(ctx.options.idleFleetsAtColonies || fleet.Parked !== null ? [] : fleet.ParkedGaps)],
        build: (fleet) => ({
          id: `fleet:${fleet.FleetID}`,
          cells: { fleet: fleet.FleetName, ships: ctx.count(fleet.Ships), orders: idleFleetOrders(fleet) },
          caption: idleFleetLocation(fleet),
          link: linkTo.routes({ from: place.fleet(fleet.FleetID) }),
        }),
      })
    },
  },
  {
    key: 'idle-cargo-ships',
    group: group.key,
    severity: 'attention',
    title: (count) => `${amount(count, 'ship')} carrying cargo with no orders`,
    rule: 'A ship of a mobile military fleet with no orders still holds colonists, installations, minerals or other cargo; shipping lines and civilian fleets are left out, and so are fleets whose ships are all of commercial classes.',
    evidence: {
      verification: 'confirmed',
      structure: ['FCT_Fleet.ShippingLine, CivilianFunction, Speed', 'FCT_Ship.ShipClassID', 'FCT_ShipClass.ShipClassID, Commercial', 'FCT_MoveOrders', 'FCT_ShipCargo.Amount'],
      note: 'A ship carrying cargo qualifies when its mobile fleet is military and has no move orders. One non-commercial class proves the fleet is military; a missing class leaves the verdict unknown if every matched class is commercial.',
    },
    columns: [
      { key: 'ship', text: 'Ship' },
      { key: 'cargo', text: 'Cargo' },
    ],
    async read(ctx) {
      const { GameID, RaceID } = ctx

      const ships = await rowsOf(ctx, `select FCT_Fleet.FleetID, FCT_Fleet.FleetName, FCT_Fleet.ShippingLine, FCT_Fleet.CivilianFunction, FCT_Fleet.Speed, FCT_Ship.ShipID, FCT_Ship.ShipName, FCT_ShipClass.ClassName, FCT_RaceSysSurvey.Name as SystemName, sum(case when FCT_ShipCargo.CargoTypeID = 1 then FCT_ShipCargo.Amount else 0 end) as Colonists, sum(case when FCT_ShipCargo.CargoTypeID = 2 then FCT_ShipCargo.Amount else 0 end) as Installations, sum(case when FCT_ShipCargo.CargoTypeID = 3 then FCT_ShipCargo.Amount else 0 end) as Minerals, sum(case when FCT_ShipCargo.CargoTypeID not in (1, 2, 3) then FCT_ShipCargo.Amount else 0 end) as Other, ${MILITARY_FLEET} as Verdict from FCT_Fleet inner join FCT_Ship on FCT_Ship.FleetID = FCT_Fleet.FleetID left join FCT_ShipClass on FCT_ShipClass.ShipClassID = FCT_Ship.ShipClassID inner join FCT_ShipCargo on FCT_ShipCargo.ShipID = FCT_Ship.ShipID and FCT_ShipCargo.Amount > 0 left join FCT_RaceSysSurvey on FCT_RaceSysSurvey.SystemID = FCT_Fleet.SystemID and FCT_RaceSysSurvey.RaceID = FCT_Fleet.RaceID and FCT_RaceSysSurvey.GameID = FCT_Fleet.GameID where FCT_Fleet.GameID = ${GameID} and FCT_Fleet.RaceID = ${RaceID} and ${MILITARY_FLEET} is not 0 and not exists (select 1 from FCT_MoveOrders where FCT_MoveOrders.FleetID = FCT_Fleet.FleetID) group by FCT_Ship.ShipID order by FCT_Fleet.FleetName, FCT_Ship.ShipName`)

      return verdictRows(ctx, ships, {
        missing: () => [PARKED_GAPS.military],
        build: (ship) => ({
          id: `ship:${ship.ShipID}`,
          cells: { ship: ship.ShipName, cargo: `${cargoLabel(ship, ctx.count)} in ${systemText(ship)}` },
          caption: ship.FleetName,
          link: linkTo.routes({ from: place.fleet(ship.FleetID) }),
        }),
      })
    },
  },
  {
    key: 'blind-survey-orders',
    group: group.key,
    severity: 'needs-action',
    title: (count) => `${amount(count, 'survey order')} without the sensors for them`,
    rule: 'A fleet has a geological or gravitational survey order and none of its ships carries that sensor.',
    evidence: {
      verification: 'confirmed',
      structure: ['FCT_MoveOrders.MoveActionID', 'FCT_ShipClass.GeoSurvey, GravSurvey'],
      note: 'A presence check on stored class values: a survey order whose fleet has no ship of a class with that sensor.',
    },
    columns: [
      { key: 'fleet', text: 'Fleet' },
      { key: 'order', text: 'Order' },
    ],
    async read(ctx) {
      const { GameID, RaceID } = ctx

      const orders = await rowsOf(ctx, `select VIR_Orders.*, (case when VIR_Orders.MoveActionID = 9 then (VIR_Orders.GeoShips = 0) when VIR_Orders.MoveActionID = 12 then (VIR_Orders.GravShips = 0) else 0 end) as Verdict from (select FCT_Fleet.FleetID, FCT_Fleet.FleetName, FCT_MoveOrders.MoveOrderID, FCT_MoveOrders.MoveOrder, FCT_MoveOrders.MoveActionID, FCT_MoveOrders.Description, sum(case when FCT_ShipClass.GeoSurvey > 0 then 1 else 0 end) as GeoShips, sum(case when FCT_ShipClass.GravSurvey > 0 then 1 else 0 end) as GravShips from FCT_MoveOrders inner join FCT_Fleet on FCT_Fleet.FleetID = FCT_MoveOrders.FleetID inner join FCT_Ship on FCT_Ship.FleetID = FCT_Fleet.FleetID inner join FCT_ShipClass on FCT_ShipClass.ShipClassID = FCT_Ship.ShipClassID where FCT_Fleet.GameID = ${GameID} and FCT_Fleet.RaceID = ${RaceID} and FCT_MoveOrders.MoveActionID in (9, 12) group by FCT_MoveOrders.MoveOrderID) as VIR_Orders where Verdict is not 0 order by VIR_Orders.FleetName, VIR_Orders.MoveOrder`)

      return verdictRows(ctx, orders, {
        build: (order) => ({
          id: `order:${order.MoveOrderID}`,
          cells: { fleet: order.FleetName, order: order.Description },
          caption: `No ship in the fleet has a ${order.MoveActionID === 9 ? 'geological' : 'gravitational'} survey sensor`,
          link: linkTo.routes({ from: place.fleet(order.FleetID) }),
        }),
      })
    },
  },
  {
    key: 'stranded-miners',
    group: group.key,
    severity: 'needs-action',
    material: 'another prerequisite of mining being missing',
    captured: [needWords],
    title: (count) => `${amount(count, 'orbital mining fleet')} that can't mine where they are`,
    rule: 'A fleet with mining modules and no orders orbits a body where it can\'t mine: no colony of the race there to take the output, a body wider than the orbital mining limit, no mineral deposit, no mine production, no working module or no crew. Each missing prerequisite is named. A geological survey reveals whether the body has deposits.',
    evidence: {
      verification: 'estimated',
      versions: ['3.3.x'],
      structure: ['FCT_Fleet.Xcor, Ycor, AssignedPopulationID, MothershipID', 'FCT_Population.SystemBodyID', 'FCT_ShipClass.Crew', 'FCT_Ship.CurrentCrew', 'FCT_ClassComponent.NumComponent', 'FCT_DamagedComponent.Number', 'FCT_SystemBodySurveys', 'FCT_MineralDeposit.Amount', 'FCT_SystemBody.Radius', 'FCT_Race.MaximumOrbitalMiningDiameter, MineProduction'],
      note: 'The surveyed state, the deposits, the body\'s diameter against the race\'s orbital mining limit, the working modules and the crew aboard are stored facts; a surveyed body with no deposit left (empty or exhausted: the save does not tell them apart) is confirmed, while a geological survey is needed to tell whether an unsurveyed body holds deposits. That the output goes to the race\'s colony on the body, or to the colony the fleet is assigned to, is read from the game\'s rules and applies only to a save whose game rules are known. A fleet with a deposit amount, a diameter, the limit, a class\'s modules or the crew not stored is listed apart, as not evaluated.',
      assumptions: ['Orbital mining works on a body up to the race\'s stored maximum diameter, the body\'s diameter being twice its radius.', 'A fleet not assigned to a colony, or assigned to one that is gone, is assigned to the colony on its body.', 'A fleet crewed in part still mines; only a fleet with no crew aboard is listed.'],
    },
    columns: [
      { key: 'fleet', text: 'Fleet' },
      { key: 'reason', text: 'Missing' },
      { key: 'modules', text: 'Modules', align: 'end' },
    ],
    async read(ctx) {
      const { fleets } = await readMiningSites(ctx)

      const sites = fleets.map((site) => ({ ...site, Verdict: site.producing === null ? null : 1 - site.producing }))

      return verdictRows(ctx, sites, {
        missing: (site) => needInputs(site),
        build: (site) => ({
          id: `fleet:${site.id}`,
          cells: { fleet: site.row.FleetName, reason: needsCell(ctx, site), modules: figure(ctx, site.modules, 'the mining modules of a ship class') },
          caption: bodyText(site.row),
          link: linkTo.routes({ from: place.fleet(site.id) }),
          ...(site.Verdict === null ? { unevaluated: hiddenNeed(site) } : {}),
          signature: needsSignature(site),
        }),
      })
    },
  },
  {
    key: 'orphaned-fleets',
    group: group.key,
    severity: 'needs-action',
    title: (count) => `${amount(count, 'fleet')} assigned to a colony that no longer exists`,
    rule: 'A fleet is assigned to a population that is no longer in the save, so it can\'t be supplied or reassigned until it is assigned to a colony again.',
    evidence: {
      verification: 'confirmed',
      structure: ['FCT_Fleet.AssignedPopulationID', 'FCT_Population.PopulationID'],
      note: 'A presence check on stored rows: a fleet assigned to a population id with no population row.',
    },
    columns: [
      { key: 'fleet', text: 'Fleet' },
      { key: 'system', text: 'System' },
    ],
    async read(ctx) {
      const { GameID, RaceID } = ctx

      const fleets = await rowsOf(ctx, `select FCT_Fleet.FleetID, FCT_Fleet.FleetName, FCT_Fleet.AssignedPopulationID, ${ORPHANED} as Verdict, FCT_RaceSysSurvey.Name as SystemName from FCT_Fleet left join FCT_Population on FCT_Population.PopulationID = FCT_Fleet.AssignedPopulationID left join FCT_RaceSysSurvey on FCT_RaceSysSurvey.SystemID = FCT_Fleet.SystemID and FCT_RaceSysSurvey.RaceID = FCT_Fleet.RaceID and FCT_RaceSysSurvey.GameID = FCT_Fleet.GameID where FCT_Fleet.GameID = ${GameID} and FCT_Fleet.RaceID = ${RaceID} and ${ORPHANED} is not 0 order by FCT_Fleet.FleetName`)

      return verdictRows(ctx, fleets, {
        build: (fleet) => ({
          id: `fleet:${fleet.FleetID}`,
          cells: { fleet: fleet.FleetName, system: fleet.SystemName || 'An unknown system' },
          link: linkTo.routes({ from: place.fleet(fleet.FleetID) }),
        }),
      })
    },
  },
])
