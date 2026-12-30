// Where a chosen fleet can take on fuel or maintenance supplies: every known source of the race (a colony, a stationary tanker fleet or a stationary fleet of supply ships) judged for that fleet and ranked by the time it takes to reach it and be served there, the sources nearer than the best one that cannot serve kept with the reason. A stock-rich colony close by can rank below a farther one or be rejected: what decides is whether the route reaches it under the danger preferences, whether the fleet's fuel gets it there, whether the source may serve this fleet and how long the transfer takes. Fuel and maintenance supplies are judged apart: fuel by the refuelling point of a colony and the donor gates of a tanker (utilities/fuel-donors.js, through the services of utilities/fuel-ledger.js), maintenance supplies by the colony's support and the cargo shuttle bays of the ships. The rules and what the saves hold: docs/plans/backlog/evidence/AE-094-01.md.
//
// The module is pure apart from its loaders, `loadReplenishmentSources` and `loadResupplyPriorities`: the ranking takes the fleet, the sources, the jump points, the avoid rules and the position facts a page read and searches nothing else.

import { MAINTENANCE_MODULE, undamagedCount } from './maintenance-pools'
import { colonyService, fuelLedger, stationaryOf, tankerService } from './fuel-ledger'
import { fleetProfile } from './fleet-profile'
import { planRun } from './safe-routes'
import { routeLegs } from './jump-graph'
import { SECONDS_PER_YEAR, SHUTTLE_SERVICE_COLUMNS, SHUTTLE_STRENGTH_COLUMNS, fleetCanTransit, shuttleServiceJoin, transitRule } from './transport'
import { flightOf, flownPositionsOf, flyFoundRoute, retarget } from './route-plan'
import { ADAPTERS, POSITION_BASIS, colonyPlaceEndpoint, positionRecord, routePositions, withPositions, withSavedComparison } from './route-position'
import { place } from './deep-links'
import { isUnlearnt, ofRule, registerRule, unavailable } from './provenance'

const VERSIONS = ['3.3.x']
const SECONDS_PER_HOUR = 3600
// The maintenance supplies a shuttle multiplier of 1 moves in an hour, per ship.
export const MSP_RATE_PER_HOUR = 10
// A class of this size or less (hull spaces) moves supplies at the race's shuttle rate without a cargo shuttle bay.
export const SMALL_CRAFT_HS = 10
// How many rejected sources a ranking keeps when none can serve.
const NEARBY = 10
// The share of the saved distance a flight to where the source will be must differ by before the saved figure is shown beside it.
const COMPARED_SHARE = 0.01

registerRule({
  id: 'replenish.elapsed',
  versions: VERSIONS,
  units: 's',
  verification: 'estimated',
  structure: ['FCT_JumpPoint.Xcor, Ycor', 'FCT_Fleet.Xcor, Ycor, Speed', 'FCT_ShipClass.MaxSpeed, EnginePower', 'FCT_Race.MaxRefuellingRate', 'FCT_ShipClass.RefuellingRate'],
  note: 'The time from now until the fleet is served at a source: the route\'s distance at the fleet\'s speed, then the hours of the transfer the source gives. The route is the one the danger preferences allow, flown to where the source will be when the fleet arrives where its orbit is known, and to its saved position otherwise; the transfer fills each ship as the game does at the source.',
  assumptions: ['the fleet sails at its maximum speed', 'jump shock waits and nebula speed caps on the way are not counted'],
})

registerRule({
  id: 'replenish.mspColony',
  versions: VERSIONS,
  units: 'MSP',
  verification: 'estimated',
  structure: ['FCT_Population.MaintenanceStockpile', 'DIM_PlanetaryInstallation.CargoShuttleValue, MaintenanceValue', 'FCT_Fleet.AssignedPopulationID', 'FCT_ShipClass.Size, MaintSupplies', 'FCT_Ship.CurrentMaintSupplies', 'FCT_Race.CargoShuttleLoadModifier'],
  note: 'A colony with supplies in stock fills each ship of the fleet towards its supply capacity at 10 MSP an hour times the ship\'s shuttle multiplier: the race\'s shuttle rate for a class of 10 hull spaces or less, else its undamaged cargo shuttle bays times that rate, plus the rate once more where the colony has a cargo shuttle station or spaceport, a maintenance facility or a fleet with maintenance modules assigned to it. A ship whose multiplier is 0 takes nothing. Each ship has its own hourly allowance while the stock is shared. The officers\' Logistics bonuses that multiply the rate are not read.',
  assumptions: ['the officers\' Logistics bonuses are taken as none'],
})

registerRule({
  id: 'replenish.mspSupplyShips',
  versions: VERSIONS,
  units: 'MSP',
  verification: 'estimated',
  structure: ['FCT_ShipClass.SupplyShip, MinimumSupplies, Size', 'FCT_Ship.CurrentMaintSupplies', 'FCT_Fleet.LastMoveTime', 'FCT_MoveOrders', 'DIM_MoveAction.StationaryAction', 'FCT_Race.CargoShuttleLoadModifier'],
  note: 'A stationary fleet gives supplies from its supply ships that have an undamaged cargo shuttle bay, when the fleet did not move in the last pulse and has no orders or a stationary first order. Each gives its whole stock above its class minimum, at 10 MSP an hour times its shuttle multiplier, to the ships of the visiting fleet in the order of their resupply priority, the class\'s, then the smallest supply capacity. The officers\' Logistics bonuses that multiply the rate are not read.',
  assumptions: ['the officers\' Logistics bonuses are taken as none'],
})

registerRule({
  id: 'replenish.mspUpkeep',
  versions: VERSIONS,
  units: 'MSP',
  verification: 'estimated',
  structure: ['shipRuntime.supplyDraw', 'shipRuntime.maintenanceAgeRate'],
  note: 'The supplies a ship\'s failures draw on the way to a source: its yearly draw at its present clock over the years the trip takes. Not applicable where the ship\'s clock is reset (overhauls switched off, a commercial class): no upkeep is drawn and no failure is tested.',
  assumptions: ['the clock does not age on the way'],
})

export const SERVICES = Object.freeze({ fuel: 'Fuel', msp: 'Maintenance supplies' })

// The kinds of source and what they are called.
export const SOURCE_KINDS = Object.freeze({ colony: 'Colony', tankers: 'Stationary tankers', 'supply-ships': 'Stationary supply ships' })

// What each reason a source is rejected or not known says, by its code: these and the reasons of the fuel services (utilities/fuel-ledger.js SERVICE_REASONS).
export const SOURCE_REASONS = Object.freeze({
  'no-position': 'The position of the source is not in the save',
  'no-route': 'No explored route reaches the source',
  'route-unavailable': 'The route lacks a recorded position or link, or the fleet cannot take it',
  'cut-off': 'The avoid settings cut the source off',
  'out-of-range': 'The fuel aboard does not reach the source',
  'travel-unknown': 'Whether the fuel aboard reaches the source is not known',
  'msp-stock-empty': 'The colony holds no maintenance supplies',
  'msp-held-by-reserve': 'The maintenance supplies are no more than the reserve kept',
  'msp-reserve-unread': 'The reserve records are not read',
  'no-resupply-support': 'No ship of the fleet can take supplies here: a ship over 10 hull spaces needs a cargo shuttle bay or the colony a cargo shuttle station, spaceport, maintenance facility or assigned maintenance modules',
  'no-supply-ship': 'No supply ship of the fleet has an undamaged cargo shuttle bay',
  'no-msp-surplus': 'The supply ships hold nothing above their class minimum',
  'moved-this-pulse': 'The fleet moved in the last pulse',
  'first-order-not-stationary': 'The first order of the fleet is not a stationary one',
  'orders-unknown': 'The first order of the fleet is not in the save',
  'nothing-taken': 'No ship of the fleet can take what it wants here',
  'nothing-wanted': 'Every ship of the fleet arrives full, so the fleet wants nothing here',
})

// The conditions that keep a ranked source from being a guaranteed closest feasible one, by code.
export const CONDITIONS = Object.freeze({
  'source-moves': 'The source moves: the time is to its saved position',
  'source-motion-unknown': 'Whether the source moves, or where it is now, is not known',
  'unvalidated-rate': 'The transfer rate is not validated against the game: the officers\' Logistics bonuses are not read',
  'upkeep-unknown': 'The supplies a ship draws on the way are not known',
})

const isNumber = (value) => typeof value === 'number' && Number.isFinite(value)
const sum = (values) => values.reduce((total, value) => total + value, 0)
const rank = (value) => (isNumber(value) ? value : Infinity)

// A ship's shuttle multiplier for maintenance supplies: the race's rate for a class of 10 hull spaces or less, else its undamaged bays times the rate, plus the rate once more where `supported` (a colony with shuttle or maintenance support).
export const shuttleMultiplier = (ship, supported = false) => {
  const technology = ship.ShuttleTechnology

  return (ship.Size <= SMALL_CRAFT_HS ? technology : ship.ShuttleStrength * technology) + (supported ? technology : 0)
}

// Whether a colony supports the resupply of a ship that has no bay: a cargo shuttle station or spaceport, a maintenance facility, or a fleet with maintenance modules assigned to it.
export const colonySupports = (colony) => colony.ShuttleCapacity >= 1 || colony.MaintenanceFacilities > 0 || colony.AssignedModules > 0

const pass = (gate) => ({ gate, status: 'pass', reason: null })
const fail = (gate, reason) => ({ gate, status: 'fail', reason })
const unknown = (gate, reason) => ({ gate, status: 'unknown', reason })

const decide = (gates) => {
  const failed = gates.find((gate) => gate.status === 'fail')
  const open = gates.find((gate) => gate.status === 'unknown')
  const first = failed || open

  return { permission: failed ? 'blocked' : open ? 'unknown' : 'allowed', gate: first ? first.gate : null, reason: first ? first.reason : null, gates }
}

// A colony's maintenance supplies to the recipients, each { id, name, ship, msp, capacity, want }. `reserve` the supplies the player keeps there (0 when the records are read and hold none, null while they are not read). Each ship takes what it wants at 10 MSP an hour times its multiplier, in the order of its ID, from the stock above the reserve, which is drawn once for every ship together. Returns the shape of the fuel services: `permission`, `gate`, `reason`, `stock`, `reserve`, `available`, `perShip`, `received`, `residual`, `hours`, `exhausted`, `rates` (Map of ShipID to MSP an hour).
export const colonyResupply = (colony, recipients, { reserve = null } = {}) => {
  const stock = colony.MaintenanceStockpile
  const supported = colonySupports(colony)
  const rates = new Map(recipients.map((recipient) => [recipient.id, MSP_RATE_PER_HOUR * (shuttleMultiplier(recipient.ship, supported) || 0)]))
  const wanting = recipients.filter((recipient) => recipient.want > 0)
  const takers = wanting.filter((recipient) => rates.get(recipient.id) > 0)
  const gates = [
    stock > 0 ? pass('stock') : fail('stock', 'msp-stock-empty'),
    !(stock > 0) ? pass('reserve') : !isNumber(reserve) ? unknown('reserve', 'msp-reserve-unread') : stock > reserve ? pass('reserve') : fail('reserve', 'msp-held-by-reserve'),
    !wanting.length || takers.length ? pass('support') : fail('support', 'no-resupply-support'),
  ]
  const decided = decide(gates)
  const serves = decided.permission === 'allowed'
  const available = serves ? stock - reserve : null
  const perShip = new Map()
  let left = serves ? available : 0

  if (serves) {
    [...takers].sort((a, b) => a.id - b.id).forEach((recipient) => {
      const give = Math.min(recipient.want, left)

      left -= give
      perShip.set(recipient.id, give)
    })
  }

  const received = sum([...perShip.values()])
  const hours = serves ? Math.max(0, ...[...perShip.entries()].map(([id, given]) => given / rates.get(id))) : null

  return { kind: 'colony', ...decided, stock, reserve: isNumber(reserve) ? reserve : null, available, perShip, received, residual: serves ? left : null, hours, bound: 'exact', exhausted: serves && takers.some((recipient) => perShip.get(recipient.id) < recipient.want), rates }
}

// A stationary fleet's supply ships to the recipients, each { id, name, ship, msp, capacity, want, priority, classPriority }. `fleet` is a fleet of `loadReplenishmentSources` ({ FleetID, LastMoveTime, FirstOrderStationary, ships }); `gameTime` the save's. The donors are the ships designated supply ships with an undamaged cargo shuttle bay; each gives its whole stock above the class minimum (whole supplies) at 10 MSP an hour times its multiplier, to the recipients in their resupply order. The hours are a lower bound: the game serves each recipient once a pulse.
export const supplyShipService = (fleet, recipients, { gameTime = null } = {}) => {
  const donors = fleet.ships.filter((ship) => ship.SupplyShip === 1 && ship.ShuttleStrength > 0).map((ship) => ({ ship, surplus: Math.max(0, Math.floor(ship.CurrentMaintSupplies) - ship.MinimumSupplies), rate: MSP_RATE_PER_HOUR * shuttleMultiplier(ship) })).sort((a, b) => a.ship.ShipID - b.ship.ShipID)
  const surplus = sum(donors.map((donor) => donor.surplus))
  const orders = fleet.FirstOrderStationary
  const gates = [
    fleet.LastMoveTime === gameTime ? fail('moved', 'moved-this-pulse') : pass('moved'),
    orders === null || orders === undefined ? unknown('stationary', 'orders-unknown') : Number(orders) === 1 ? pass('stationary') : fail('stationary', 'first-order-not-stationary'),
    donors.length ? pass('donors') : fail('donors', 'no-supply-ship'),
    !donors.length || surplus > 0 ? pass('surplus') : fail('surplus', 'no-msp-surplus'),
  ]
  const decided = decide(gates)
  const serves = decided.permission === 'allowed'
  const order = recipients.filter((recipient) => recipient.want > 0).sort((a, b) => rank(a.priority) - rank(b.priority) || rank(a.classPriority) - rank(b.classPriority) || rank(a.capacity) - rank(b.capacity) || a.id - b.id)
  const left = new Map(donors.map((donor) => [donor.ship.ShipID, donor.surplus]))
  const perShip = new Map()

  if (serves) {
    order.forEach((recipient) => {
      let need = recipient.want

      donors.forEach((donor) => {
        const give = Math.min(need, left.get(donor.ship.ShipID))

        if (give > 0) {
          need -= give
          left.set(donor.ship.ShipID, left.get(donor.ship.ShipID) - give)
          perShip.set(recipient.id, (perShip.get(recipient.id) || 0) + give)
        }
      })
    })
  }

  const received = sum([...perShip.values()])
  const pooled = sum(donors.filter((donor) => donor.surplus > 0).map((donor) => donor.rate))
  const top = Math.max(0, ...donors.filter((donor) => donor.surplus > 0).map((donor) => donor.rate))
  const largest = Math.max(0, ...perShip.values())

  return { kind: 'supply-ships', ...decided, stock: surplus, reserve: null, available: serves ? surplus : null, perShip, received, residual: serves ? surplus - received : null, hours: serves ? (received > 0 && pooled > 0 ? Math.max(received / pooled, largest / top) : 0) : null, bound: 'at-least', exhausted: serves && order.some((recipient) => (perShip.get(recipient.id) || 0) < recipient.want) }
}

// The supplies a ship draws on the way to a source, from its runtime record (utilities/ship-runtime.js): 0 and not applicable where its clock is reset (overhauls switched off, a commercial class) or where maintenance leaves it out, its yearly draw over the trip's years where its clock follows its support, and null (not known) otherwise. Returns { msp, applicable, reason }.
export const upkeepOnTheWay = (runtime, seconds) => {
  if (!runtime) {
    return { msp: null, applicable: true, reason: 'the ship\'s maintenance clock is not read' }
  }

  const { clockMode, clockReason, supplyDraw } = runtime.maintenance

  if (clockMode === 'reset' || clockMode === 'skipped') {
    return { msp: 0, applicable: false, reason: clockReason }
  } else if (clockMode === 'support' && supplyDraw && isNumber(supplyDraw.value) && isNumber(seconds)) {
    return { msp: supplyDraw.value * (seconds / SECONDS_PER_YEAR), applicable: true, reason: '' }
  }

  return { msp: null, applicable: true, reason: clockReason || 'the ship\'s yearly draw is not known' }
}

// What each ship of the fleet wants at a source. Fuel: the tank less what it holds on arrival (`arrival`, Map of ShipID to litres). Supplies: the supply capacity less the stock it holds on arrival, the upkeep on the way taken off (`runtime`, Map of ShipID to its runtime record; `seconds` the trip). Returns the recipients ({ id, name, ship, capacity, held, upkeep, want, priority, classPriority, fuel, size }) of the ships that hold the service at all, `requested` (their sum) and `upkeepUnknown` (the ships whose upkeep on the way is not known: their want is a lower bound) and `upkeepRuled` (the ships whose upkeep is not applicable, each { name, reason }).
export const demandOf = (service, ships, { arrival = new Map(), runtime = new Map(), seconds = null } = {}) => {
  if (service === 'fuel') {
    const recipients = ships.filter((ship) => ship.FuelCapacity > 0).map((ship) => {
      const held = arrival.has(ship.ShipID) ? arrival.get(ship.ShipID) : ship.Fuel

      return { id: ship.ShipID, name: ship.ShipName, ship, capacity: ship.FuelCapacity, size: ship.Size, held, fuel: held, want: Math.max(0, ship.FuelCapacity - held) }
    })

    return { recipients, requested: sum(recipients.map((recipient) => recipient.want)), upkeepUnknown: [], upkeepRuled: [] }
  }

  const recipients = ships.filter((ship) => ship.MaintSupplies > 0).map((ship) => {
    const upkeep = upkeepOnTheWay(runtime.get(ship.ShipID) || null, seconds)
    const held = Math.max(0, ship.CurrentMaintSupplies - (upkeep.msp || 0))

    return { id: ship.ShipID, name: ship.ShipName, ship, capacity: ship.MaintSupplies, held, upkeep, want: Math.max(0, ship.MaintSupplies - held), priority: ship.ResupplyPriority, classPriority: ship.ClassResupplyPriority }
  })

  return { recipients, requested: sum(recipients.map((recipient) => recipient.want)), upkeepUnknown: recipients.filter((recipient) => recipient.upkeep.msp === null).map((recipient) => recipient.name), upkeepRuled: recipients.filter((recipient) => !recipient.upkeep.applicable).map((recipient) => ({ name: recipient.name, reason: recipient.upkeep.reason })) }
}

// The sources of a service the race knows, as candidates { kind, key, id, name, SystemID, SystemName, Xcor, Ycor, endpoint, site }: for fuel every colony that holds fuel or has a refuelling point and every stationary tanker fleet of the sites; for supplies every colony that holds supplies and every fleet with a supply ship. The fleet being served is never its own source.
export const candidatesOf = (service, { sites, sources, fleetId }) => {
  const colonyById = new Map(sources.colonies.map((colony) => [colony.PopulationID, colony]))
  const colonyCandidate = (colony, site) => ({ kind: 'colony', key: place.colony(colony.PopulationID), id: colony.PopulationID, name: colony.PopName, SystemID: colony.SystemID, SystemName: colony.SystemName, Xcor: colony.Xcor, Ycor: colony.Ycor, endpoint: colonyPlaceEndpoint(colony), site })
  const fleetCandidate = (kind, fleet) => ({ kind, key: place.fleet(fleet.FleetID), id: fleet.FleetID, name: fleet.FleetName, SystemID: fleet.SystemID, SystemName: fleet.SystemName, Xcor: fleet.Xcor, Ycor: fleet.Ycor, endpoint: { family: 'fleet', key: place.fleet(fleet.FleetID), id: fleet.FleetID, name: fleet.FleetName, SystemID: fleet.SystemID, Xcor: fleet.Xcor, Ycor: fleet.Ycor }, site: fleet })

  if (service === 'fuel') {
    const systemOf = new Map(sources.fleets.map((fleet) => [fleet.FleetID, fleet.SystemName]))

    return [
      ...sites.colonies.filter((site) => colonyById.has(site.PopulationID) && (site.FuelStockpile > 0 || site.RefuellingPoints > 0)).map((site) => colonyCandidate(colonyById.get(site.PopulationID), site)),
      ...sites.fleets.filter((fleet) => fleet.FleetID !== fleetId && fleet.ships.some((ship) => ship.FuelTanker || ship.RefuellingRate > 0 || ship.TransferSystems > 0)).map((fleet) => fleetCandidate('tankers', { ...fleet, SystemName: systemOf.get(fleet.FleetID) || null })),
    ]
  }

  return [
    ...sources.colonies.filter((colony) => colony.MaintenanceStockpile > 0).map((colony) => colonyCandidate(colony, colony)),
    ...sources.fleets.filter((fleet) => fleet.FleetID !== fleetId && fleet.ships.length > 0).map((fleet) => fleetCandidate('supply-ships', fleet)),
  ]
}

// The conditions of a source's position (`record` of utilities/route-position.js): a source that moves and is held at its saved position, or whose motion or position is not known, which is every source while the position facts are not read. One flown to where it will be has none.
const positionConditions = (record) => (record.basis === POSITION_BASIS.PROPAGATED ? [] : record.moves === true ? ['source-moves'] : record.moves === null || record.unknown ? ['source-motion-unknown'] : [])

// Why a source that moves keeps its saved position, as the condition codes of utilities/route-position.js; none for one flown to where it will be or never worked out.
const keptReasons = (record) => (record.conditions.includes('propagation-unavailable') ? record.conditions.filter((code) => code !== 'propagation-unavailable') : [])

// What each ship is to take when the fleet needs less than every ship lacks: each ship's want cut in the same proportion, `needed` (at most the sum of the wants) over that sum, so the ships end with the same share of what they lack filled.
export const spreadNeed = (recipients, needed) => {
  const total = sum(recipients.map((recipient) => recipient.want))
  const share = total > 0 ? needed / total : 0

  return share === 1 ? recipients : recipients.map((recipient) => ({ ...recipient, want: recipient.want * share }))
}

const serviceOf = (service, candidate, recipients, { sites, reserves }) => {
  if (service === 'fuel') {
    if (candidate.kind === 'colony') {
      const reserve = reserves ? reserves.colony(candidate.id) ?? 0 : null
      const saved = isNumber(reserve) ? Math.max(0, candidate.site.FuelStockpile - reserve) : null

      return colonyService(candidate.site, [...recipients].sort((a, b) => a.id - b.id), { rate: sites.rates.MaxRefuellingRate, reserve, saved, now: saved, entry: saved })
    }

    return tankerService(candidate.site, recipients, { gameTime: sites.gameTime, reserves, reserveRead: reserves !== null })
  }

  return candidate.kind === 'colony' ? colonyResupply(candidate.site, recipients, { reserve: reserves ? reserves.supplies(candidate.id) ?? 0 : null }) : supplyShipService(candidate.site, recipients, { gameTime: sites.gameTime })
}

// The ranking of the sources of `service` ('fuel' or 'msp') for one fleet. `fleet`: { FleetID, FleetName, SystemID, Xcor, Ycor }; `ships`: its ships as `loadFleetShips` (utilities/fleet-profile.js) gives them, each with its `ResupplyPriority` and `ClassResupplyPriority` (`loadResupplyPriorities`); `runtime`: Map of ShipID to the ship's runtime record (utilities/ship-runtime.js); `amount`: the amount the fleet asks for (null: what every ship lacks of a full tank or store); `sites`: `loadFuelSites`; `sources`: `loadReplenishmentSources`; `jumpPoints`, `avoid` (`avoidRules`, or null), `facts` (`loadPositionFacts`, null while not read), `reserves` (the reserve reader: { colony, ship, supplies }, null while the records are not read). The fleet is the race's own, never a shipping line's, so the systems the race restricts to military ships do not bar its routes.
// Returns { status ('ok'; 'nothing-wanted' when the fleet asks for nothing; the profile's status when the fleet cannot be planned), profile, reasons, asked (what the fleet asks for now: the amount set, else what every ship lacks of a full tank or store), excess (what a set amount asks for beyond what the ships lack now, which no tank or store can hold and no source is ranked for; 0 without an amount), ranked, rejected, nearby, nearbyLeft, best, firstFirm, upkeepRuled }. Each source is flown to once from the game time (`flyFoundRoute` of utilities/route-plan.js), and the distance, the fuel on arrival, the upkeep on the way and the times are all of that flight. A ranked row can serve: { …candidate, km, jumps, detour, saved ({ km, seconds } of the flight to the saved position, null where the two differ by less than `COMPARED_SHARE` of it), reasons (why a source that moves keeps its saved position), travelSeconds, transferHours, bound, elapsedSeconds, result, received, perShip (Map of ShipID to what the ship takes), requested (what the fleet needs at the source: what it asks for and what the trip burns or draws, at most what every ship lacks there; each ship takes its share of it, `spreadNeed`), fulfilment ('full' or 'partial'), shortfall, stock, reserve, available, residual, conditions, position, rank }, full fulfilment before partial, then by elapsed time, distance and key. A rejected row has `permission` ('blocked' or 'unknown'), `reason` and the figures known of it. `nearby`: the rejected sources no farther than the best ranked one and up to ten of those whose distance is not known (all of them up to ten, nearest first, when none ranks); `nearbyLeft` the number of the sources of that kind left out. `best` the first ranked row and `firstFirm` the first that is not conditional.
export const rankSources = ({ service, fleet, ships, runtime = new Map(), amount = null, sites, sources, jumpPoints, avoid = null, facts = null, reserves = null }) => {
  const profile = fleetProfile(ships, { FleetID: fleet.FleetID, FleetName: fleet.FleetName }, { basis: 'maximum' })

  const now = demandOf(service, ships, { runtime, seconds: 0 })
  const asked = isNumber(amount) ? amount : now.requested
  const excess = Math.max(0, asked - now.requested)
  const empty = { profile, reasons: profile.reasons, asked, excess, ranked: [], rejected: [], nearby: [], nearbyLeft: 0, best: null, firstFirm: null, upkeepRuled: now.upkeepRuled }

  if (profile.status !== 'ok') {
    return { ...empty, status: profile.status }
  } else if (!(asked > 0)) {
    return { ...empty, status: 'nothing-wanted' }
  }

  const origin = { SystemID: fleet.SystemID, Xcor: fleet.Xcor, Ycor: fleet.Ycor }
  const own = { family: 'fleet', key: place.fleet(fleet.FleetID), id: fleet.FleetID, name: fleet.FleetName, ...origin }
  const jumpPointById = Object.fromEntries(jumpPoints.map((jumpPoint) => [jumpPoint.WarpPointID, jumpPoint]))
  const transit = transitRule({ gates: !fleetCanTransit(ships), civilian: false }, jumpPointById)
  const flight = flightOf({ facts, adapters: ADAPTERS, speed: profile.cruise })
  const departed = flight ? positionRecord(own, { facts, adapters: ADAPTERS, at: flight.gameTime }) : null
  // A route found on the saved positions as it is flown to a source: { km, saved, records }. One that does not move is where the save has it.
  const flownOver = (route, { endpoint }, moves) => {
    const run = moves === false ? null : flyFoundRoute(retarget(routeLegs(route), endpoint), { flight, from: origin, depart: flight && flight.gameTime })

    if (!run) {
      return { km: route.km, saved: null, records: null }
    }

    return { km: run.km, saved: Math.abs(run.km - run.savedKm) > run.savedKm * COMPARED_SHARE ? { km: run.savedKm, seconds: run.savedKm / profile.cruise } : null, records: run.records }
  }
  const ranked = []
  const rejected = []
  const { upkeepRuled } = now

  candidatesOf(service, { sites, sources, fleetId: fleet.FleetID }).forEach((candidate) => {
    const reject = (permission, reason, figures = {}) => rejected.push({ ...candidate, permission, reason, km: null, ...figures })

    if (!isNumber(candidate.Xcor) || !isNumber(candidate.Ycor)) {
      reject('unknown', 'no-position')
      return
    }

    const held = routePositions([own, candidate.endpoint], { facts })
    const { moves } = held.records.find((one) => one.identity.key === candidate.key)
    const run = planRun({ jumpPoints, origin, destination: candidate, order: 'jumps', transit, avoid })

    if (run.status === 'unreached') {
      reject('blocked', isUnlearnt(run.gap) ? 'no-route' : 'route-unavailable', { gap: run.gap })
      return
    } else if (run.status === 'blocked') {
      const { km, saved } = flownOver(run.baseline, candidate, moves)

      reject('blocked', 'cut-off', { km, saved, cutOff: run.cutOff })
      return
    }

    const { jumps } = run.route
    const { km, saved, records } = flownOver(run.route, candidate, moves)
    const stops = [{ name: fleet.FleetName, PopulationID: null, SystemID: origin.SystemID, Xcor: origin.Xcor, Ycor: origin.Ycor, service: false }, { name: candidate.name, PopulationID: null, SystemID: candidate.SystemID, Xcor: candidate.Xcor, Ycor: candidate.Ycor, service: false }]
    const ledger = fuelLedger({ profile, legs: [km], stops, sites, reserves })
    const figures = { km, saved, jumps, detour: run.detour }

    if (ledger.status === 'range') {
      reject('blocked', 'out-of-range', { ...figures, dry: ledger.legs[0].ships.filter((row) => row.status === 'dry').map((row) => row.name) })
      return
    } else if (ledger.status !== 'ok') {
      reject('unknown', 'travel-unknown', { ...figures, missing: ledger.missing })
      return
    }

    const travelSeconds = km / profile.cruise
    const arrival = new Map(ledger.legs.length ? ledger.legs[0].ships.map((row) => [row.id, row.arrival]) : [])
    const demand = demandOf(service, ships, { arrival, runtime, seconds: travelSeconds })
    // What the fleet needs at the source: what it asks for now and what the trip burns or draws on the way, held to what the ships lack there.
    const requested = Math.min(demand.requested, asked + Math.max(0, demand.requested - now.requested))
    const part = serviceOf(service, candidate, spreadNeed(demand.recipients, requested), { sites, reserves })
    const flown = records ? flownPositionsOf(departed, records, candidate.endpoint, facts) : held
    const positions = saved ? withSavedComparison(flown.records, held.records) : flown
    const record = flown.records.find((one) => one.identity.key === candidate.key)
    const reasons = keptReasons(record)
    const conditions = [...positionConditions(record), ...(service === 'msp' ? ['unvalidated-rate'] : []), ...(demand.upkeepUnknown.length ? ['upkeep-unknown'] : [])]
    const stocks = { stock: part.stock, reserve: part.reserve, available: part.available, residual: part.residual }

    if (part.permission !== 'allowed') {
      reject(part.permission, part.reason, { ...figures, ...stocks, requested, travelSeconds, conditions })
      return
    } else if (!(part.received > 0)) {
      reject('blocked', demand.requested > 0 ? 'nothing-taken' : 'nothing-wanted', { ...figures, ...stocks, requested, travelSeconds, conditions })
      return
    }

    const transferHours = part.hours
    const elapsedSeconds = travelSeconds + transferHours * SECONDS_PER_HOUR
    const result = withPositions(ofRule({ rule: 'replenish.elapsed', value: elapsedSeconds, inputs: { present: ['the route', 'the fleet\'s speed', 'the transfer rate'] }, assumptions: part.bound === 'at-least' ? ['the transfer hours are a lower bound'] : [] }), positions)
    const full = part.received >= requested * (1 - 1e-9) - 1e-9

    ranked.push({ ...candidate, ...figures, ...stocks, travelSeconds, transferHours, bound: part.bound, elapsedSeconds, result, received: part.received, perShip: part.perShip, requested, fulfilment: full ? 'full' : 'partial', shortfall: full ? 0 : requested - part.received, conditions, reasons, onArrival: record.basis === POSITION_BASIS.PROPAGATED, position: record })
  })

  ranked.sort((a, b) => (a.fulfilment === b.fulfilment ? 0 : a.fulfilment === 'full' ? -1 : 1) || a.elapsedSeconds - b.elapsedSeconds || a.km - b.km || a.key.localeCompare(b.key))
  ranked.forEach((row, index) => {
    row.rank = index + 1
  })

  const best = ranked[0] || null
  const byDistance = [...rejected].sort((a, b) => rank(a.km) - rank(b.km) || a.key.localeCompare(b.key))
  // With a source that serves, the rejected ones no farther than it, and the first of those whose distance is not known, which may be nearer.
  const unplaced = best ? byDistance.filter((row) => !isNumber(row.km)) : []
  const listed = best ? [...byDistance.filter((row) => isNumber(row.km) && row.km <= best.km), ...unplaced.slice(0, NEARBY)] : byDistance.slice(0, NEARBY)
  const nearbyLeft = best ? Math.max(0, unplaced.length - NEARBY) : byDistance.length - listed.length

  return { status: 'ok', profile, reasons: [], asked, excess, ranked, rejected: byDistance, nearby: listed, nearbyLeft, best, firstFirm: ranked.find((row) => !row.conditions.length) || null, upkeepRuled }
}

// The elapsed time of a row as a result, unavailable for a rejected one.
export const elapsedResult = (row) => row.result || unavailable({ rule: 'replenish.elapsed', missing: ['a source that can serve the fleet'] })

const FIRST_ORDER = 'select DIM_MoveAction.StationaryAction from FCT_MoveOrders inner join DIM_MoveAction on DIM_MoveAction.MoveActionID = FCT_MoveOrders.MoveActionID where FCT_MoveOrders.FleetID = FCT_Fleet.FleetID and FCT_MoveOrders.GameID = FCT_Fleet.GameID order by FCT_MoveOrders.MoveOrder, FCT_MoveOrders.MoveOrderID limit 1'
const ORDER_COUNT = 'select count(*) from FCT_MoveOrders where FCT_MoveOrders.FleetID = FCT_Fleet.FleetID and FCT_MoveOrders.GameID = FCT_Fleet.GameID'
const INSTALLATIONS = 'from FCT_PopulationInstallations inner join DIM_PlanetaryInstallation on DIM_PlanetaryInstallation.PlanetaryInstallationID = FCT_PopulationInstallations.PlanetaryInstallationID where FCT_PopulationInstallations.PopID = FCT_Population.PopulationID and FCT_PopulationInstallations.GameID = FCT_Population.GameID'

// What the sources of the race hold for a ranking beside the fuel sites: `colonies` (every colony with its body's position, its system's name, its fuel and supplies, its cargo shuttle capacity, its maintenance facilities and the undamaged maintenance modules of the fleets assigned to it) and `fleets` (every fleet of the race with a ship, with its position, system name, last move, whether its first order is stationary, and the supply ships among its ships with their stock, class minimum, size and undamaged cargo shuttle bays). The race's own ships only.
export const loadReplenishmentSources = async (database, { GameID, RaceID }) => {
  const [[colonies], [fleets], [ships]] = await Promise.all([
    database.query(`select FCT_Population.PopulationID, FCT_Population.PopName, FCT_Population.SystemID, FCT_Population.SystemBodyID, FCT_SystemBody.Xcor, FCT_SystemBody.Ycor, FCT_RaceSysSurvey.Name as SystemName, FCT_Population.FuelStockpile, FCT_Population.MaintenanceStockpile, ${SHUTTLE_SERVICE_COLUMNS}, (select coalesce(sum(DIM_PlanetaryInstallation.MaintenanceValue * FCT_PopulationInstallations.Amount), 0) ${INSTALLATIONS}) as MaintenanceFacilities, (select coalesce(sum(${undamagedCount(MAINTENANCE_MODULE)}), 0) from FCT_Ship inner join FCT_ShipClass on FCT_ShipClass.ShipClassID = FCT_Ship.ShipClassID inner join FCT_Fleet on FCT_Fleet.FleetID = FCT_Ship.FleetID where FCT_Fleet.AssignedPopulationID = FCT_Population.PopulationID and FCT_Fleet.GameID = FCT_Population.GameID) as AssignedModules from FCT_Population left join FCT_SystemBody on FCT_SystemBody.SystemBodyID = FCT_Population.SystemBodyID left join FCT_RaceSysSurvey on FCT_RaceSysSurvey.SystemID = FCT_Population.SystemID and FCT_RaceSysSurvey.RaceID = FCT_Population.RaceID and FCT_RaceSysSurvey.GameID = FCT_Population.GameID ${shuttleServiceJoin(Number(GameID), 'FCT_Population.PopulationID')} where FCT_Population.GameID = ${Number(GameID)} and FCT_Population.RaceID = ${Number(RaceID)} order by FCT_Population.PopulationID`),
    database.query(`select FCT_Fleet.FleetID, FCT_Fleet.FleetName, FCT_Fleet.SystemID, FCT_RaceSysSurvey.Name as SystemName, FCT_Fleet.OrbitBodyID, FCT_Fleet.Xcor, FCT_Fleet.Ycor, FCT_Fleet.LastMoveTime, (${ORDER_COUNT}) as OrderCount, (${FIRST_ORDER}) as FirstAction from FCT_Fleet left join FCT_RaceSysSurvey on FCT_RaceSysSurvey.SystemID = FCT_Fleet.SystemID and FCT_RaceSysSurvey.RaceID = FCT_Fleet.RaceID and FCT_RaceSysSurvey.GameID = FCT_Fleet.GameID where FCT_Fleet.GameID = ${Number(GameID)} and FCT_Fleet.RaceID = ${Number(RaceID)} and FCT_Fleet.ShippingLine = 0 and exists (select 1 from FCT_Ship where FCT_Ship.FleetID = FCT_Fleet.FleetID) order by FCT_Fleet.FleetID`),
    database.query(`select FCT_Ship.ShipID, FCT_Ship.ShipName, FCT_Ship.FleetID, FCT_ShipClass.SupplyShip, FCT_Ship.CurrentMaintSupplies, FCT_ShipClass.MinimumSupplies, FCT_ShipClass.Size, FCT_Race.CargoShuttleLoadModifier as ShuttleTechnology, ${SHUTTLE_STRENGTH_COLUMNS} from FCT_Ship inner join FCT_ShipClass on FCT_ShipClass.ShipClassID = FCT_Ship.ShipClassID inner join FCT_Race on FCT_Race.RaceID = FCT_Ship.RaceID and FCT_Race.GameID = FCT_Ship.GameID where FCT_Ship.GameID = ${Number(GameID)} and FCT_Ship.RaceID = ${Number(RaceID)} and FCT_Ship.ShippingLineID = 0 and FCT_ShipClass.SupplyShip = 1 order by FCT_Ship.ShipID`),
  ])
  const byFleet = ships.reduce((total, ship) => total.set(ship.FleetID, [...(total.get(ship.FleetID) || []), Object.freeze(ship)]), new Map())

  return Object.freeze({
    colonies: Object.freeze(colonies.map((colony) => Object.freeze(colony))),
    fleets: Object.freeze(fleets.map(({ OrderCount, FirstAction, ...fleet }) => Object.freeze({ ...fleet, FirstOrderStationary: OrderCount === 0 ? 1 : stationaryOf(FirstAction) === null ? null : stationaryOf(FirstAction) ? 1 : 0, ships: Object.freeze(byFleet.get(fleet.FleetID) || []) }))),
  })
}

// The resupply priorities of the ships of one fleet, the ship's and its class's, by ShipID: what puts the ships in order where a stationary fleet's supply ships serve them.
export const loadResupplyPriorities = async (database, { GameID, RaceID, FleetID }) => {
  const [rows] = await database.query(`select FCT_Ship.ShipID, FCT_Ship.ResupplyPriority, FCT_ShipClass.ResupplyPriority as ClassResupplyPriority from FCT_Ship inner join FCT_ShipClass on FCT_ShipClass.ShipClassID = FCT_Ship.ShipClassID where FCT_Ship.GameID = ${Number(GameID)} and FCT_Ship.RaceID = ${Number(RaceID)} and FCT_Ship.FleetID = ${Number(FleetID)}`)

  return new Map(rows.map((row) => [row.ShipID, row]))
}
