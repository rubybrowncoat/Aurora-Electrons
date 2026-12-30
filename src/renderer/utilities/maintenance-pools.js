// The maintenance pools of the Logistics page: where ships are maintained, which sources give a location its capacity and its stock, and in what order the stock is drawn. A location is a cluster of sources (colonies with maintenance facilities and ships with undamaged maintenance modules) the way the game groups them, not a body or a rounded spot. The rules and what the saves hold: docs/plans/backlog/evidence/AE-097-01.md.

import { clockStep } from './design-rules'
import { registerRule } from './provenance'

// DIM_ComponentType: Maintenance Module, and Transfer - Cargo / MSP (the cargo shuttle bay).
export const MAINTENANCE_MODULE = 48
export const CARGO_SHUTTLE_BAY = 14
// FCT_Ship.MaintenanceState of a ship in ordinary upkeep and of one under overhaul.
export const ORDINARY_STATE = 0
export const OVERHAUL_STATE = 2
// The clock modes (utilities/ship-runtime.js) whose age follows the support at the location: the ships the comparison of ordinary upkeep and overhaul puts into a state and steps.
export const STEPPED_MODES = Object.freeze(['support', 'supply'])
// The share of its cost a ship needs a year in ordinary upkeep; an overhaul needs the whole cost.
export const ORDINARY_SHARE = 0.25
export const DAYS_PER_YEAR = 365
const SECONDS_PER_YEAR = DAYS_PER_YEAR * 86400
// A source or ship joins a location when both coordinates differ from the anchor's by less than this many units.
export const CLUSTER_UNITS = 1

const POOL_VERSIONS = ['3.3.x']

registerRule({
  id: 'logistics.maintenancePool',
  versions: POOL_VERSIONS,
  units: 't, MSP',
  verification: 'estimated',
  structure: ['FCT_Population.MaintenanceFacilities and its body\'s FCT_SystemBody.Xcor, Ycor', 'FCT_Ship, FCT_Fleet.Xcor, Ycor, SystemID, AssignedPopulationID', 'FCT_ClassComponent and FCT_DamagedComponent (the undamaged maintenance modules and cargo shuttle bays)', 'FCT_ShipClass.Commercial, Size, Cost, SupplyShip, MinimumSupplies, MaintPriority', 'FCT_Ship.CurrentMaintSupplies, MaintenanceState, LastOverhaul'],
  note: 'The first colony with maintenance facilities or ship with a maintenance module anchors a location, and a later one joins it when it is less than one unit away on both axes, whatever its system. A location maintains the ships, and draws on the supply ships, that are less than one unit from it in its own system. The grouping, the cut of each source\'s capacity to whole tons, the draw order and the cargo shuttle bay rule are the game\'s; locations near the one-unit boundary depend on source ordering.',
  assumptions: ['Sources are met colonies first, then ships, each by ID', 'Positions are the saved ones: moving bodies and ships shift the groups'],
})

registerRule({
  id: 'logistics.poolDraw',
  versions: POOL_VERSIONS,
  units: 'MSP',
  verification: 'estimated',
  structure: ['logistics.maintenancePool', 'FCT_ShipClass.Cost, MaintPriority', 'FCT_Ship.MaintenanceState, LastOverhaul, CurrentMaintSupplies'],
  note: 'Simulates, day by day over the chosen period, the maintenance supplies the ships draw. Ships are served by class priority, then overhaul before ordinary upkeep, then the oldest maintenance clock. Each ship draws from fullest colony stocks first, then fullest supply ship (when either ship has an undamaged cargo shuttle bay), then own stock.',
  assumptions: ['No colony makes or receives supplies over the period', 'A ship stays in its state, at its place and in its class order', 'Steps use whole days while the game advances in variable increments'],
})

registerRule({
  id: 'logistics.clockScenarios',
  versions: POOL_VERSIONS,
  units: 'years, MSP',
  verification: 'estimated',
  structure: ['logistics.poolDraw', 'design.maintenanceClock', 'design.maintenanceClockRecovery', 'FCT_Game.GameTime', 'FCT_Ship.LastOverhaul'],
  note: 'Runs the location\'s daily draw twice over the chosen period: once with every ship in ordinary upkeep and once with every ship put into overhaul on the first day. After each ship\'s draw its maintenance clock moves by the share of its need it drew, and an overhaul ends the day the age reaches 0, after which the ship draws ordinary upkeep. Ships are served again in the game\'s order every day.',
  assumptions: ['Every ship of the location starts the period in the state of the scenario', 'No colony makes or receives supplies over the period, and no ship arrives or leaves', 'A ship taken out of overhaul for the ordinary run keeps its overhaul factor'],
})

const isNumber = (value) => typeof value === 'number' && Number.isFinite(value)

// ---- The ships maintenance leaves out ------------------------------------------------------------------------------------

// FCT_Race.SpecialNPRID of the Swarm.
const SWARM = 2

// Whether the maintenance pass leaves the ships of a class out, as a column of a query over the classes (`table` is its name or alias): 1 when the class was copied from one of a Swarm race (`OtherRaceClassID`), else 0. Only the race of the original class counts: a further copy of the copy is an ordinary class.
export const skippedColumn = (table = 'FCT_ShipClass') => `exists (select 1 from FCT_ShipClass as VIR_Original inner join FCT_Race as VIR_OriginalRace on VIR_OriginalRace.RaceID = VIR_Original.RaceID and VIR_OriginalRace.GameID = VIR_Original.GameID where VIR_Original.ShipClassID = ${table}.OtherRaceClassID and VIR_Original.GameID = ${table}.GameID and VIR_OriginalRace.SpecialNPRID = ${SWARM}) as MaintenanceSkipped`

// What the pages call such a ship, and why it is one.
export const EXEMPT = 'Exempt from maintenance'
export const SKIPPED_REASON = 'the class was copied from a Swarm class, so the clock runs on, no upkeep is drawn, no failure is tested for, and neither a hangar nor an overhaul takes the clock back'

// Whether maintenance leaves a ship out. A planned ship has no such column, because its class is no copy.
export const isSkipped = ({ MaintenanceSkipped }) => MaintenanceSkipped === 1

// A class component's count less the ship's damaged ones, for the components of `type` (a ship with no damage row has every one).
const classRows = (type) => `from FCT_ClassComponent inner join FCT_ShipDesignComponents on FCT_ShipDesignComponents.SDComponentID = FCT_ClassComponent.ComponentID where FCT_ClassComponent.ClassID = FCT_ShipClass.ShipClassID and FCT_ShipDesignComponents.ComponentTypeID = ${type}`
const damageRows = 'from FCT_DamagedComponent where FCT_DamagedComponent.ShipID = FCT_Ship.ShipID and FCT_DamagedComponent.GameID = FCT_Ship.GameID and FCT_DamagedComponent.ComponentID = FCT_ClassComponent.ComponentID'
export const undamagedCount = (type) => `coalesce((select sum(max(cast(FCT_ClassComponent.NumComponent as integer) - coalesce((select FCT_DamagedComponent.Number ${damageRows}), 0), 0)) ${classRows(type)}), 0)`

// Every ship of the race with what the maintenance step reads of it: where its fleet is and the colony the fleet is assigned to, its class (size, cost, designations, minimum, priority), its state and clock, its own stock, the undamaged maintenance modules and cargo shuttle bays, and the class of the ship that carries it. One row per ship, the race's own ships only (never a shipping line's). A figure the save does not give reads as null.
export const loadMaintenanceShips = async (database, { GameID, RaceID }) => {
  const sql = `select FCT_Ship.ShipID, FCT_Ship.ShipName, FCT_Ship.FleetID, FCT_Fleet.FleetName, FCT_Fleet.SystemID, FCT_RaceSysSurvey.Name as SystemName, FCT_Fleet.OrbitBodyID, FCT_Fleet.Xcor, FCT_Fleet.Ycor, FCT_Fleet.AssignedPopulationID, FCT_Ship.ShipClassID, FCT_ShipClass.ClassName, FCT_ShipClass.Size, FCT_ShipClass.Cost, FCT_ShipClass.Commercial, FCT_ShipClass.SupplyShip, ${skippedColumn()}, FCT_ShipClass.MinimumSupplies, FCT_ShipClass.MaintSupplies as ClassSupplies, FCT_ShipClass.MaintPriority, FCT_Ship.CurrentMaintSupplies, FCT_Ship.MaintenanceState, FCT_Ship.LastOverhaul, FCT_Ship.MothershipID, VIR_Mothership.CommercialHangar as CarrierCommercialHangar, ${undamagedCount(MAINTENANCE_MODULE)} as Modules, ${undamagedCount(CARGO_SHUTTLE_BAY)} as Bays from FCT_Ship inner join FCT_ShipClass on FCT_ShipClass.ShipClassID = FCT_Ship.ShipClassID inner join FCT_Fleet on FCT_Fleet.FleetID = FCT_Ship.FleetID left join (select FCT_Ship.ShipID, FCT_ShipClass.CommercialHangar from FCT_Ship inner join FCT_ShipClass on FCT_ShipClass.ShipClassID = FCT_Ship.ShipClassID where FCT_Ship.GameID = ${GameID} and FCT_Ship.RaceID = ${RaceID}) as VIR_Mothership on VIR_Mothership.ShipID = FCT_Ship.MothershipID left join FCT_RaceSysSurvey on FCT_RaceSysSurvey.SystemID = FCT_Fleet.SystemID and FCT_RaceSysSurvey.RaceID = FCT_Fleet.RaceID and FCT_RaceSysSurvey.GameID = FCT_Fleet.GameID where FCT_Ship.GameID = ${GameID} and FCT_Ship.RaceID = ${RaceID} and FCT_Ship.ShippingLineID = 0 order by FCT_Ship.ShipID`
  const [rows] = await database.query(sql)

  return Object.freeze(rows)
}

// What a ship means to the maintenance step, as the columns the location figures sum: whether it is maintained (its tonnage must be covered), its tonnage and yearly cost, the supply stock it holds when it is designated a supply ship. A supply ship is tried for a location before any other test and is maintained unless its class is commercial; any other ship is maintained when it is not commercial and not carried by a military hangar. A ship that maintenance leaves out (`skipped`) is never maintained, whatever its class, and joins no location with its tonnage or its stock. What a supply ship of such a class holds is still there to be transferred.
export const shipFigures = (ship) => {
  const designated = ship.SupplyShip === 1
  const commercial = ship.Commercial === 1
  const skipped = isSkipped(ship)
  const maintained = skipped || commercial ? false : designated || !ship.MothershipID ? true : ship.CarrierCommercialHangar === null ? null : ship.CarrierCommercialHangar !== 0

  return {
    skipped,
    designated,
    commercial,
    maintained,
    MaintainedShips: maintained === true ? 1 : 0,
    MaintainedTons: maintained === true ? ship.Size * 50 : 0,
    AnnualMSP: maintained === true ? (ship.MaintenanceState === OVERHAUL_STATE ? ship.Cost : ship.Cost * ORDINARY_SHARE) : 0,
    SupplyMSP: designated ? Math.max(0, ship.CurrentMaintSupplies) : 0,
    SupplyAboveMinimum: designated ? Math.max(0, ship.CurrentMaintSupplies - ship.MinimumSupplies) : 0,
    MaintainedUnknown: maintained === null ? 1 : 0,
  }
}

// A coordinate pair the save gives.
const placed = (item) => isNumber(item.Xcor) && isNumber(item.Ycor)

// Whether `item` lies within the units of an anchor on both axes: a difference of `CLUSTER_UNITS` or more on either axis is outside, and a position the save does not give is nowhere.
export const withinUnits = (anchor, item) => placed(anchor) && placed(item) && Math.abs(anchor.Xcor - item.Xcor) < CLUSTER_UNITS && Math.abs(anchor.Ycor - item.Ycor) < CLUSTER_UNITS

// A capacity cut to a whole number of tons (the game cuts each source before adding them); the small guard keeps a product that floats just under a whole number from losing a ton.
export const wholeTons = (value) => Math.floor(value + 1e-9)

const byId = (key) => (a, b) => a[key] - b[key]

// The locations of a race, built the game's way. `colonies`: the race's colonies with `SystemID`, `Xcor`, `Ycor` of their body and `MaintenanceFacilities`; `ships`: the rows of `loadMaintenanceShips`; `capacityOf(colony)`: the colony's tons of capacity, null where its figures are not in the save; `racialCapacity`: the race's tons for one maintenance module, null when not in the save.
// Colonies with maintenance facilities are met first (by ID), then ships with an undamaged maintenance module (by ID). The first source of a location anchors it; a later source joins the first location whose anchor it is within one unit of on both axes, in whatever system (as the game does), else it anchors another. A module ship's assigned colony also supports the location, wherever it is. Every ship the game tries for a location (supply ships, and ships that are not commercial or carried by a military hangar, all but those maintenance leaves out) joins the first location in its own system within one unit of its fleet. What joins no location is `places`: the colonies without facilities that support no location, and the ships left with no location, grouped the same way, with no capacity. A ship the save does not describe, or one with no position, is kept with the ships left over and counted unknown.
// A location: { key, anchor, SystemID, Xcor, Ycor, sources: [{ kind: 'colony' | 'module', id, colony | ship, tons (null when not known) }], colonies (the supporting colonies in the order the game drains them), located (those among them at the location), missingColonies (assigned colony IDs not among `colonies`), moduleShips, assigned, supplyShips, ships (every ship of the location, once) }.
export const maintenanceClusters = ({ colonies, ships, capacityOf, racialCapacity }) => {
  const clusters = []
  const colonyById = new Map(colonies.map((colony) => [colony.PopulationID, colony]))
  const open = (key, anchor, at) => {
    const cluster = { key, anchor, SystemID: at.SystemID, Xcor: at.Xcor, Ycor: at.Ycor, sources: [], colonies: [], located: [], missingColonies: [], moduleShips: [], assigned: [], supplyShips: [], ships: [] }

    clusters.push(cluster)

    return cluster
  }
  const joined = (key, anchor, at) => clusters.find((cluster) => withinUnits(cluster, at)) || open(key, anchor, at)
  const support = (cluster, colony) => {
    if (!cluster.colonies.includes(colony)) {
      cluster.colonies.push(colony)
    }
  }

  colonies.filter((colony) => colony.MaintenanceFacilities > 0).sort(byId('PopulationID')).forEach((colony) => {
    const at = { SystemID: colony.SystemID, Xcor: colony.Xcor, Ycor: colony.Ycor }
    const cluster = joined(`pool-colony-${colony.PopulationID}`, { kind: 'colony', id: colony.PopulationID }, at)
    const tons = capacityOf(colony)

    cluster.sources.push({ kind: 'colony', id: colony.PopulationID, colony, tons: tons === null ? null : wholeTons(tons) })
    support(cluster, colony)
    cluster.located.push(colony)
  })

  ships.filter((ship) => ship.Modules > 0).sort(byId('ShipID')).forEach((ship) => {
    const cluster = joined(`pool-ship-${ship.ShipID}`, { kind: 'module', id: ship.ShipID }, ship)
    const known = isNumber(racialCapacity)

    cluster.sources.push({ kind: 'module', id: ship.ShipID, ship, tons: known ? wholeTons(Number(ship.Modules) * racialCapacity) : null })
    cluster.moduleShips.push(ship)

    if (Number(ship.AssignedPopulationID) > 0) {
      const colony = colonyById.get(ship.AssignedPopulationID)

      if (colony) {
        support(cluster, colony)
      } else if (!cluster.missingColonies.includes(ship.AssignedPopulationID)) {
        cluster.missingColonies.push(ship.AssignedPopulationID)
      }
    }
  })

  const places = []
  const supporting = new Set(clusters.flatMap((cluster) => cluster.colonies))
  const placeFor = (item, key) => places.find((place) => place.SystemID === item.SystemID && withinUnits(place, item)) || (places.push({ key, SystemID: item.SystemID, Xcor: item.Xcor, Ycor: item.Ycor, colonies: [], ships: [] }), places[places.length - 1])

  colonies.filter((colony) => !(colony.MaintenanceFacilities > 0) && !supporting.has(colony)).sort(byId('PopulationID')).forEach((colony) => {
    placeFor({ SystemID: colony.SystemID, Xcor: colony.Xcor, Ycor: colony.Ycor }, `place-colony-${colony.PopulationID}`).colonies.push(colony)
  })

  ships.slice().sort(byId('ShipID')).forEach((ship) => {
    const figures = shipFigures(ship)
    const tried = !figures.skipped && (figures.designated || figures.maintained !== false)

    if (!tried) {
      return
    }

    const cluster = clusters.find((candidate) => candidate.SystemID === ship.SystemID && withinUnits(candidate, ship))

    if (!cluster) {
      placeFor(ship, `place-ship-${ship.ShipID}`).ships.push(ship)

      return
    }

    cluster.ships.push(ship)

    if (figures.designated) {
      cluster.supplyShips.push(ship)
    }

    if (figures.maintained !== false) {
      cluster.assigned.push(ship)
    }
  })

  clusters.forEach((cluster) => {
    cluster.moduleShips.forEach((ship) => {
      if (!cluster.ships.includes(ship)) {
        cluster.ships.push(ship)
      }
    })
  })

  return { clusters, places }
}

// The order the game serves the ships of a location: class maintenance priority (lowest first), overhaul before ordinary upkeep, the oldest clock first. A figure the save does not give sorts last.
export const serviceOrder = (ships) => ships.slice().sort((a, b) => {
  const last = (value) => (isNumber(value) ? value : Infinity)

  return last(a.MaintPriority) - last(b.MaintPriority) || (isNumber(b.MaintenanceState) ? b.MaintenanceState : -Infinity) - (isNumber(a.MaintenanceState) ? a.MaintenanceState : -Infinity) || last(a.LastOverhaul) - last(b.LastOverhaul) || a.ShipID - b.ShipID
})

// What each rule of the grouping says, with the point it settles: shown on the drill-down and the foot of the maintenance panel.
export const SETTLED_POINTS = Object.freeze([
  { key: 'grouping', title: 'Grouping', text: 'A colony with maintenance facilities or a ship with an undamaged maintenance module anchors a location; a later one joins the first location it lies less than 1 unit from on both axes, a difference of 1 unit or more on either axis starting another. Ships join a location in their own system only. The orbited body plays no part, and a location near the 1 unit edge depends on the order the game meets its sources.' },
  { key: 'bay', title: 'Cargo shuttle bay', text: 'A supply ship\'s stock serves a ship only when the supply ship or the ship has an undamaged cargo shuttle bay.' },
  { key: 'minimum', title: 'Class minimum', text: 'The maintenance step draws a supply ship\'s whole stock: the class minimum holds stock back from transfers and damage control only, so the minimum is shown beside the stock and not taken off it.' },
  { key: 'cut', title: 'Whole tons', text: 'Each source\'s capacity is cut to a whole number of tons before the sources are added: a colony\'s facilities, and each module ship by itself.' },
  { key: 'assigned', title: 'Assigned colony', text: 'The colony a module ship\'s fleet is assigned to supports the location the ship is in, wherever that colony is. One colony can support several locations and the earliest location drains it first; each location\'s draw here is worked out on its own, as if no other location drew from the colony.' },
])

// The words of a location's coverage, for a screen: the capacity of the sources over the tonnage assigned, times the economic modifier, held at 1 at most.
export const COVERAGE_FORMULA = 'Coverage is the capacity over the tonnage of the assigned ships, times the race\'s economic modifier, at most 100%.'

// One day of upkeep for a ship of class cost `cost` in maintenance state `state`, as the full MSP that state needs in a day (ordinary upkeep a quarter of the yearly cost, overhaul the whole cost).
const dailyNeed = (cost, state) => (state === OVERHAUL_STATE ? cost : cost * ORDINARY_SHARE) / DAYS_PER_YEAR

const bayless = (ship) => Number(ship.Bays) === 0

// The stock a location's ships draw over `days` at their present states, in daily steps, drawn in the game's order. `pool`: a location of `maintenanceClusters`; `coverage`: the share of every ship's need that is requested (capacity over tonnage times the modifier, at most 1; null when not known).
// A scenario: `state` puts every ship whose clock follows its support (mode 'support' or 'supply' in `modes`) in that maintenance state on day 1 (ORDINARY_STATE or OVERHAUL_STATE; null keeps the saved states); any other ship keeps its saved state, as the game neither starts nor ends an overhaul for a ship in a shipyard task or with a clock set to now. `clock`, the game time in seconds, steps each ship's maintenance clock after its draw every day by the maintenance clock rule (utilities/design-rules.js `clockStep`) at the share it drew of its need at full support and at its clock mode in `modes` (a Map of ShipID to the runtime record's clock mode; a ship it does not hold is 'unknown', whose age is not known from then on): an overhaul that brings the age to 0 ends and the ship draws ordinary upkeep from the next day, and the ships are served again in the game's order every day (class priority, overhaul first, the oldest clock first, a clock not known last).
// The result: { available, missing, days, providers: [{ kind: 'colony' | 'supply' | 'own', id, name, start, used, left, depletedDay (the day its stock ran out, null when it did not) }], ships: [{ ShipID, need (MSP over the period at full support), requested, fromColonies, fromSupply, fromOwn, drawn, shortfall, support (drawn over need), full (every request paid) }], totals: { need, requested, fromColonies, fromSupply, fromOwn, shortfall, full, short } }. With a clock each ship also has { ageStart, ageEnd (years, null when not known), completedDay (the day its overhaul ended, null when it did not), drawnOrdinary, drawnOverhaul (MSP drawn in each state), lastSupport (the share it drew on the last day), ages (its age at the end of each day, null where not known) }.
// `stepDays` is the length of a step in days for a run that does not go by the day, and `days` are then the steps. `trace` adds the supplies each ship has given from its own store after every step, as `trace`, a Map of ShipID to a list.
export const simulatePool = (pool, { days, coverage, state = null, clock = null, modes = new Map(), stepDays = 1, trace = false }) => {
  const maintained = pool.assigned
  const missing = []

  if (!isNumber(coverage)) {
    missing.push('the capacity coverage')
  }

  if (maintained.some((ship) => shipFigures(ship).maintained === null)) {
    missing.push('the carrier hangar type of a maintained ship')
  }

  if (pool.colonies.some((colony) => !isNumber(colony.MaintenanceStockpile))) {
    missing.push('a colony\'s maintenance stockpile')
  }

  if (missing.length) {
    return { available: false, missing, days, providers: [], ships: [], totals: null }
  }

  const colonies = pool.colonies.map((colony) => ({ kind: 'colony', id: colony.PopulationID, name: colony.PopName, start: colony.MaintenanceStockpile, stock: colony.MaintenanceStockpile, used: 0, depletedDay: null }))
  const supply = pool.supplyShips.slice().sort(byId('ShipID')).map((ship) => ({ kind: 'supply', id: ship.ShipID, ship, name: ship.ShipName, start: ship.CurrentMaintSupplies, stock: ship.CurrentMaintSupplies, used: 0, depletedDay: null }))
  const supplyById = new Map(supply.map((provider) => [provider.id, provider]))
  const forced = (ship) => state !== null && STEPPED_MODES.includes(modes.get(ship.ShipID))
  const owners = serviceOrder(maintained).map((ship) => ({ ship, own: supplyById.get(ship.ShipID) || { stock: ship.CurrentMaintSupplies, used: 0, start: ship.CurrentMaintSupplies, depletedDay: null }, need: 0, requested: 0, fromColonies: 0, fromSupply: 0, fromOwn: 0, full: true, state: forced(ship) ? state : ship.MaintenanceState, age: clock === null ? null : (clock - ship.LastOverhaul) / SECONDS_PER_YEAR, ageStart: clock === null ? null : (clock - ship.LastOverhaul) / SECONDS_PER_YEAR, completedDay: null, drawnOrdinary: 0, drawnOverhaul: 0, lastSupport: null, ages: [] }))
  const own = { kind: 'own', start: 0, used: 0 }

  owners.forEach((owner) => {
    own.start += supplyById.has(owner.ship.ShipID) ? 0 : owner.ship.CurrentMaintSupplies
  })

  const mark = (provider, day) => {
    if (provider.depletedDay === null && provider.stock <= 0 && provider.start > 0) {
      provider.depletedDay = day
    }
  }

  const stores = new Map(trace ? [...owners.map(({ ship, own: store }) => [ship.ShipID, { store, used: [] }]), ...supply.map((store) => [store.id, { store, used: [] }])] : [])

  // The game's order of service with the states and clocks of the run: class priority, overhaul first, the oldest clock first.
  const byClock = (a, b) => (isNumber(a.ship.MaintPriority) ? a.ship.MaintPriority : Infinity) - (isNumber(b.ship.MaintPriority) ? b.ship.MaintPriority : Infinity) || b.state - a.state || (b.age === null ? -Infinity : b.age) - (a.age === null ? -Infinity : a.age) || a.ship.ShipID - b.ship.ShipID

  for (let day = 1; day <= days; day++) {
    if (clock !== null) {
      owners.sort(byClock)
    }

    owners.forEach((owner) => {
      const { ship } = owner
      const full = dailyNeed(ship.Cost, owner.state) * stepDays
      const request = full * coverage
      let remaining = request
      let paid = false

      owner.need += full
      owner.requested += request

      colonies.sort((a, b) => b.stock - a.stock)

      for (const colony of colonies) {
        if (colony.stock >= remaining) {
          colony.stock -= remaining
          colony.used += remaining
          owner.fromColonies += remaining
          mark(colony, day)
          paid = true
          remaining = 0
          break
        }

        if (colony.stock > 0) {
          remaining -= colony.stock
          colony.used += colony.stock
          owner.fromColonies += colony.stock
          colony.stock = 0
          mark(colony, day)
        }
      }

      if (!paid) {
        supply.sort((a, b) => b.stock - a.stock)

        for (const donor of supply) {
          if (bayless(ship) && bayless(donor.ship)) {
            continue
          }

          if (donor.stock >= remaining) {
            donor.stock -= remaining
            donor.used += remaining
            owner.fromSupply += remaining
            mark(donor, day)
            paid = true
            remaining = 0
            break
          }

          if (donor.stock > 0) {
            remaining -= donor.stock
            donor.used += donor.stock
            owner.fromSupply += donor.stock
            donor.stock = 0
            mark(donor, day)
          }
        }
      }

      if (!paid) {
        const source = owner.own

        if (source.stock >= remaining) {
          source.stock -= remaining
          source.used += remaining
          mark(source, day)
          owner.fromOwn += remaining
          remaining = 0
        } else if (source.stock > 0) {
          remaining -= source.stock
          source.used += source.stock
          owner.fromOwn += source.stock
          source.stock = 0
          mark(source, day)
        }
      }

      if (remaining > 1e-9) {
        owner.full = false
      }

      if (clock !== null) {
        const drawn = remaining > 1e-9 ? request - remaining : request
        const support = full > 0 ? Math.min(1, drawn / full) : 1
        const overhaul = owner.state === OVERHAUL_STATE
        const step = owner.age === null ? null : clockStep({ mode: modes.get(ship.ShipID) || 'unknown', overhaul, ageYears: owner.age, elapsedYears: stepDays / DAYS_PER_YEAR, support })

        owner[overhaul ? 'drawnOverhaul' : 'drawnOrdinary'] += drawn
        owner.age = step === null ? null : step.ageYears
        owner.lastSupport = support
        owner.ages.push(owner.age)

        if (overhaul && step !== null && step.completed) {
          owner.state = ORDINARY_STATE
          owner.completedDay = day
        }
      }
    })
    stores.forEach(({ store, used }) => used.push(store.used))
  }

  owners.forEach((owner) => {
    if (!supplyById.has(owner.ship.ShipID)) {
      own.used += owner.own.used
    }
  })

  const rows = owners.map((owner) => {
    const drawn = owner.fromColonies + owner.fromSupply + owner.fromOwn

    const row = { ShipID: owner.ship.ShipID, need: owner.need, requested: owner.requested, fromColonies: owner.fromColonies, fromSupply: owner.fromSupply, fromOwn: owner.fromOwn, drawn, shortfall: Math.max(0, owner.requested - drawn), support: owner.need > 0 ? drawn / owner.need : 1, full: owner.full }

    return clock === null ? row : { ...row, ageStart: owner.ageStart, ageEnd: owner.age, completedDay: owner.completedDay, drawnOrdinary: owner.drawnOrdinary, drawnOverhaul: owner.drawnOverhaul, lastSupport: owner.lastSupport, ages: owner.ages }
  })
  const sum = (key) => rows.reduce((total, row) => total + row[key], 0)
  const providers = [
    ...colonies.sort((a, b) => b.start - a.start).map(({ stock, ...provider }) => ({ ...provider, left: stock })),
    ...supply.sort((a, b) => b.start - a.start || a.id - b.id).map((provider) => ({ kind: provider.kind, id: provider.id, name: provider.name, start: provider.start, used: provider.used, depletedDay: provider.depletedDay, left: provider.stock })),
    { kind: 'own', id: null, name: null, start: own.start, used: own.used, left: own.start - own.used, depletedDay: null },
  ]

  return {
    available: true,
    missing: [],
    days,
    providers,
    ships: rows,
    ...(trace ? { trace: new Map([...stores].map(([id, { used }]) => [id, used])) } : {}),
    totals: { need: sum('need'), requested: sum('requested'), fromColonies: sum('fromColonies'), fromSupply: sum('fromSupply'), fromOwn: sum('fromOwn'), shortfall: sum('shortfall'), full: rows.filter((row) => row.full).length, short: rows.filter((row) => !row.full).length },
  }
}

// The days of a period given in years, as the simulation steps them.
export const periodDays = (years) => Math.round(years * DAYS_PER_YEAR)

// Clock ages closer than this many years are the same age.
const CLOCK_EPSILON = 1e-12

// The first day the overhaul run stops being ahead of the ordinary run on clock age (`overhaul` and `ordinary`: the ages at the end of each day, from day 1). The overhaul run is ahead on a day its age is lower; the switch is the first day, after a day it was ahead, on which it is no longer. Null when it stays ahead to the end or is never ahead.
export const switchDay = (overhaul, ordinary) => {
  let ahead = false

  for (let index = 0; index < overhaul.length; index++) {
    if (overhaul[index] < ordinary[index] - CLOCK_EPSILON) {
      ahead = true
    } else if (ahead) {
      return index + 1
    }
  }

  return null
}

// Ordinary upkeep against overhaul at a location over the same `days`: two runs of `simulatePool` with a clock, from the game time `gameTime` (seconds) at the location's `coverage` and with the ships' clock modes `modes` (a Map of ShipID to the runtime record's clock mode; a ship it does not hold is 'unknown'), one with every ship whose clock follows its support in ordinary upkeep and one with each of them put into overhaul (each overhaul ending when the ship's age reaches 0); any other ship keeps its saved state in both. Returns { available, missing, days, ordinary, overhaul (the two runs), ships: [{ ShipID, switchDay }], switchDay (the same of the stepped ships' ages added up), completedDay (the day the last overhaul of a stepped ship ended; null when one did not end within the days or no ship is stepped), unknownShips (the ShipIDs whose age at the end of either run is not known: a clock not known, a ship carried in a military hangar; while there is one, the location's switchDay and completedDay are null and not known) }. Only ships whose clock follows their support (modes 'support' and 'supply') count for the location; a ship in a shipyard task or with a clock set to now does not. What the draw lacks, or a game time not read, leaves it unavailable with `missing` naming it.
export const clockScenarios = (pool, { days, coverage, gameTime, modes = new Map() }) => {
  const none = { days, ordinary: null, overhaul: null, ships: [], switchDay: null, completedDay: null, unknownShips: [] }

  if (!isNumber(gameTime)) {
    return { ...none, available: false, missing: ['the game time'] }
  }

  const ordinary = simulatePool(pool, { days, coverage, state: ORDINARY_STATE, clock: gameTime, modes })

  if (!ordinary.available) {
    return { ...none, available: false, missing: ordinary.missing }
  }

  const overhaul = simulatePool(pool, { days, coverage, state: OVERHAUL_STATE, clock: gameTime, modes })
  const ordinaryOf = new Map(ordinary.ships.map((row) => [row.ShipID, row]))
  const known = (row) => row.ageEnd !== null && ordinaryOf.get(row.ShipID).ageEnd !== null
  const modeOf = (row) => modes.get(row.ShipID) || 'unknown'
  const stepped = overhaul.ships.filter((row) => STEPPED_MODES.includes(modeOf(row)))
  const unknownShips = overhaul.ships.filter((row) => !known(row)).map((row) => row.ShipID)
  const summed = (rows) => Array.from({ length: days }, (_, index) => rows.reduce((total, row) => total + row.ages[index], 0))
  const settled = unknownShips.length === 0

  return {
    available: true,
    missing: [],
    days,
    ordinary,
    overhaul,
    ships: overhaul.ships.map((row) => ({ ShipID: row.ShipID, switchDay: known(row) ? switchDay(row.ages, ordinaryOf.get(row.ShipID).ages) : null })),
    switchDay: settled ? switchDay(summed(stepped), summed(stepped.map((row) => ordinaryOf.get(row.ShipID)))) : null,
    completedDay: settled && stepped.length > 0 && stepped.every((row) => row.completedDay !== null) ? Math.max(...stepped.map((row) => row.completedDay)) : null,
    unknownShips,
  }
}

// The words a screen uses for the kinds, states and results of a location's drill-down (reviewed prose: the wording is not asserted by any check, only which word stands for which kind).
export const POOL_WORDS = Object.freeze({
  sources: { colony: 'Colony', module: 'Module ship' },
  providers: { colony: 'Colony', supply: 'Supply ship', own: 'Ships\' own stock' },
  states: { ordinary: 'Ordinary upkeep', overhaul: 'Overhaul' },
  support: { full: 'Stock covers its need', short: 'Short of stock', unknown: 'Not worked out', ruled: 'No upkeep: overhauls are off' },
  bay: { yes: 'Yes', no: 'No', unknown: 'Not known' },
  where: { located: 'At the location', assigned: 'Assigned colony, elsewhere' },
  location: { supply: 'on supply ships', unmaintained: 'Not maintained' },
  place: { ships: 'No maintenance location lies within the grouping distance of these ships in their system, so they are not maintained and use no supplies.', colonies: 'No maintenance location counts the colonies here: none has maintenance facilities and no ship with an undamaged maintenance module is assigned to any of them.' },
})

// The words of the comparison of ordinary upkeep against overhaul (reviewed prose, not asserted by any check).
export const CLOCK_WORDS = Object.freeze({
  ordinary: 'Ordinary upkeep',
  overhaul: 'Overhaul',
  untested: 'Not tested',
  notWithin: 'Not within the period',
  noSwitch: 'No switch within the period: the overhaul run is never ahead on clock age, or stays ahead to the end.',
  notApplicable: 'Overhauls are switched off in this game: no ship here ages, draws upkeep or overhauls, so ordinary upkeep and overhaul are not compared.',
})
