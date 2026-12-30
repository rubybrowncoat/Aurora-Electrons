// What a place does to a fleet that stays there: the orders it carries out (fuel, supplies, an overhaul), the shore leave and upkeep that come with the place, and how long the stay is. `loadMissionServices` reads what the save holds of every place, `serveStop` works out one stop from the state the ships arrive in, `coverFlight` what a fleet with modules of its own gets under way, and `flyLeg` times a flight with the waits at its jump points. utilities/deployment-plan.js runs them one after the other.
//
// No rule is worked out here. A refill is that of utilities/fuel-ledger.js, supplies are those of utilities/replenishment-sources.js, the coverage and the draw of a maintenance location those of utilities/logistics.js and utilities/maintenance-pools.js, the recovery on shore leave that of utilities/ship-runtime.js, the cycles those of utilities/cycle-clock.js, and the waits those of utilities/route-time.js.
//
// - An order is 'allowed', 'blocked' (the place does not carry it out, or no ship takes it) or 'unknown'. After an unknown one nothing is known of the mission, because neither the length of the stay nor the state of the ships is. Supplies are the exception: when they cannot be told, only they are unknown afterwards, and the stay is as long as the transfer can take at most.
// - Shore leave and upkeep need no order. Where nothing tells whether the place gives them, only the clocks they move are unknown afterwards.
// - They move the clocks once a construction cycle. The cycles in a stay are counted at the shortest length of the game, as if one had just ended when the fleet arrived. The supplies that upkeep draws are counted with one more where the stay is no whole number of them. Real cycles are a little longer and nothing bounds by how much, so what rests on these counts is an estimate. An overhaul gets a cycle of margin for it.
// - All orders of a stop run side by side, so the stay is as long as the longest of them, and never shorter than the days the player gives it.
// - Tankers and supply ships give only the least time a transfer takes. A stay behind them is known once the player states one that is at least as long, and what they gave is then the most it can be.
// - A place is taken as the save has it now: its stocks, its capacity and the ships that are there. What this fleet draws is taken off once, for the stops after it too.
// - A fleet with maintenance or recreational modules is such a place itself, wherever it is.

import { SHORE_LEAVE_POPULATION, loadRecreation, poolAt } from './base-checklist'
import { populationGivesLeave } from './crew-recovery'
import { cycleCourse, cycleEnds, leftAt } from './cycle-clock'
import { classLifeSpend, clockStep } from './design-rules'
import { SERVICE_REASONS, entryOf, fleetsAt, levelsOf, loadFuelSites, serviceAt } from './fuel-ledger'
import { NO_OVERHAULS, loadGameOption } from './game-options'
import { CAPACITY_MODIFIER, loadMspFacilities, maintenanceLocations } from './logistics'
import { ORDINARY_STATE, OVERHAUL_STATE, STEPPED_MODES, loadMaintenanceShips, shipFigures, simulatePool, withinUnits } from './maintenance-pools'
import { loadOrbitalCensus } from './orbital-census'
import { SOURCE_REASONS, colonyResupply, demandOf, loadReplenishmentSources, supplyShipService } from './replenishment-sources'
import { flyFoundRoute, statesArrival } from './route-plan'
import { CONDITIONS, positionName } from './route-position'
import { carriedDelay, fleetTimingOf, handleEvent, nebulaGapOf, rangeWalk, routeEvents, speedIn, timingGaps, walkEvents } from './route-time'
import { clockModeOf } from './ship-runtime'
import { SECONDS_PER_YEAR } from './transport'

const SECONDS_PER_HOUR = 3600
const SECONDS_PER_DAY = 86400
const SECONDS_PER_MONTH = 2592000
const TOLERANCE = 1e-9
// Longer than any overhaul worth planning. It bounds the days that are stepped through.
const OVERHAUL_YEARS = 50

const known = (value) => Number.isFinite(value)
const allowed = (key, more = {}) => ({ key, permission: 'allowed', reason: null, ...more })
const blocked = (key, reason, more = {}) => ({ key, permission: 'blocked', reason, ...more })
const unknown = (key, reason, more = {}) => ({ key, permission: 'unknown', reason, ...more })
// A stay stated in days would settle it, one of at least `atLeast` days where a least is known.
const needsDays = (seconds = null) => ({ atLeast: seconds === null ? null : seconds / SECONDS_PER_DAY })
const figure = (seconds) => Number((seconds / SECONDS_PER_DAY).toFixed(1))

// What the stops of a mission need of the save: { gameTime, sites, sources, colonies, ships, modes, maintenanceCapacity, economicModifier, noOverhauls, census, recreation }.
export const loadMissionServices = async (database, { GameID, RaceID }) => {
  const scope = { GameID, RaceID }
  const [sources, sites, [rows], [[race]], ships, noOverhauls, census, recreation] = await Promise.all([
    loadReplenishmentSources(database, scope),
    loadFuelSites(database, scope),
    database.query(`select FCT_Population.PopulationID, FCT_Population.PopName, FCT_Population.SystemID, FCT_SystemBody.Xcor, FCT_SystemBody.Ycor, FCT_Population.Efficiency, FCT_Population.MaintenanceStockpile, FCT_Race.MaintenanceCapacity, ${CAPACITY_MODIFIER} as CapacityModifier from FCT_Population inner join FCT_Race on FCT_Race.RaceID = FCT_Population.RaceID and FCT_Race.GameID = FCT_Population.GameID left join FCT_SystemBody on FCT_SystemBody.SystemBodyID = FCT_Population.SystemBodyID left join DIM_PopPoliticalStatus on DIM_PopPoliticalStatus.StatusID = FCT_Population.PoliticalStatus where FCT_Population.GameID = ${GameID} and FCT_Population.RaceID = ${RaceID}`),
    database.query(`select FCT_Race.NPR, FCT_Race.MaintenanceCapacity, FCT_Race.EconomicProdModifier from FCT_Race where FCT_Race.GameID = ${GameID} and FCT_Race.RaceID = ${RaceID}`),
    loadMaintenanceShips(database, scope),
    loadGameOption(database, { GameID }, NO_OVERHAULS),
    loadOrbitalCensus(database, scope),
    loadRecreation(database, scope),
  ])
  const colonies = await loadMspFacilities(database, { ...scope, colonies: rows })
  const context = { noOverhauls, npr: race.NPR === null ? null : race.NPR === 1 }

  return Object.freeze({
    gameTime: sites.gameTime,
    sites,
    sources,
    colonies,
    ships,
    // A ship in a shipyard task keeps its clock, which is not read for the ships already there.
    modes: new Map(ships.map((ship) => [ship.ShipID, clockModeOf(ship, ship.MothershipID > 0, 'none', context).mode])),
    maintenanceCapacity: race.MaintenanceCapacity,
    economicModifier: race.EconomicProdModifier,
    noOverhauls,
    census,
    recreation,
  })
}

// ---- Flights -----------------------------------------------------------------------------------------------------------

// The conditions of a place that leave where it will be unknown.
const ELSEWHERE = ['contact-motion', 'stale-contact', 'fleet-orders', 'fleet-anchored', 'fleet-state-unread', 'drift-unobserved', 'salvo-unanchored', 'position-unread', 'family-unknown']

// Why nothing tells when the fleet meets `record`, the position record of a place it flies to, or null.
const movingReason = (record) => {
  const code = record && ELSEWHERE.find((condition) => record.conditions.includes(condition))

  return code ? `${positionName(record.identity)}: ${CONDITIONS[code]}` : null
}

// What the fleet starts its flights with, for `flyLeg`. `holdsSpeed` is a fleet that is not set to its maximum speed, which a nebula leaves at the lower speed for good.
export const startTiming = (participants, { dust, cruise, holdsSpeed }) => {
  const timing = fleetTimingOf(participants, dust, { holdsSpeed })

  return { timing, speed: cruise, delay: timing.startDelay, slow: [] }
}

const eventsOf = (steps, { timing, speed }) => {
  if (!timing.holdsSpeed) return { events: routeEvents(steps, { speed, speedIn: speedIn({ ...timing, speed }) }), speed }
  let held = speed
  const events = steps.flatMap((step) => {
    const capped = speedIn({ ...timing, speed: held })

    if (step.kind !== 'jump' && held !== null) held = capped(step.SystemID)

    return routeEvents([step], { speed: held, speedIn: () => held, holdsSpeed: true })
  })

  return { events, speed: held }
}

// Stretches without a wait between them that are flown at the cruise speed are one, so a flight without waits or caps is a single stretch.
const joined = (moves) => moves.reduce((list, move) => {
  const last = list[list.length - 1]
  const plain = ({ startSeconds, endSeconds, flown }) => Math.abs(flown - (endSeconds - startSeconds)) <= TOLERANCE * flown

  return last && last.endSeconds === move.startSeconds && plain(last) && plain(move) ? [...list.slice(0, -1), { startSeconds: last.startSeconds, endSeconds: move.endSeconds, flown: move.endSeconds - last.startSeconds }] : [...list, plain(move) ? { ...move, flown: move.endSeconds - move.startSeconds } : move]
}, [])

// One flight of the mission from `state` (`startTiming`, or the `state` an earlier flight or stay left): { reason, seconds, shortest, waiting, moves, state }. The times are the longest case, `shortest` the shortest. `moves` are the stretches under way, { startSeconds, endSeconds, flown } from the start of the flight, with the seconds each would take at `cruise`. A flight nothing can time has its `reason` and no times.
// With a `motion` ({ flight, from, depart, lagrangePoints }, as `flyFoundRoute` of utilities/route-plan.js takes them, and `rests`, whether where it sets out from rests on an arrival) the places that move are where they are when the fleet reaches them, and `run` is that flight, null where nothing on it rests on an arrival. A wait makes the arrival a range, whose two ends meet them elsewhere: the times are those of each end, and the fuel is that of the end that flies farther.
export const flyLeg = (segment, state, { cruise, motion = null }) => {
  const { records } = segment.positions
  const moving = movingReason(records.find(({ identity }) => identity.key === segment.to.key))

  if (moving && !segment.home) return { reason: moving }
  const { timing } = state
  const walkOf = (steps) => {
    const { events, speed } = eventsOf(steps, state)

    return { ...walkEvents(events, timing.shock, { startDelay: state.delay, retry: timing.retry, slow: state.slow }), speed }
  }
  const saved = walkOf(segment.steps)

  if (!saved.total) {
    const gaps = saved.flightHi === null ? [nebulaGapOf(timing)] : timingGaps({ ...timing, speed: cruise })

    return { reason: `the flight to ${segment.to.name} cannot be timed. Missing: ${gaps.join('; ')}` }
  }

  const capped = (speed) => speedIn({ ...timing, speed })
  const flown = motion && flyFoundRoute(segment.steps, { ...motion, timing: { speed: state.speed, shock: timing.shock, retry: timing.retry, ...(timing.holdsSpeed ? { holdsSpeed: true, hold: (speed, systemId) => capped(speed)(systemId) } : { speedIn: capped(state.speed) }) }, startDelay: state.delay, slow: state.slow })
  const run = flown && (motion.rests || flown.records.some(statesArrival)) ? flown : null
  const longest = run ? walkOf(run.steps) : saved
  const walk = run && run.low ? { ...rangeWalk(walkOf(run.low.steps), longest), speed: longest.speed } : longest
  const farther = run && run.low && run.km > 0 && run.low.km > run.km ? run.low.km / run.km : 1
  let clock = 0
  const moves = walk.events.flatMap((event) => {
    if (event.kind === 'jump') {
      clock += event.wait.hi

      return []
    }

    const startSeconds = clock

    clock += event.secondsHi

    return [{ startSeconds, endSeconds: clock, flown: event.km * farther / cruise }]
  })

  return { reason: null, run, seconds: clock, shortest: walk.total.lo, waiting: walk.wait.hi, moves: joined(moves), state: { timing, speed: walk.speed, delay: carriedDelay(walk), slow: walk.slow } }
}

// The state of the flights after the fleet has stayed `seconds` at a place: the shock of the last transit runs down.
export const stayStill = (state, name, seconds) => {
  const walk = walkEvents([handleEvent(name, seconds)], state.timing.shock, { startDelay: state.delay, retry: state.timing.retry, slow: state.slow })

  return { ...state, delay: carriedDelay(walk), slow: walk.slow }
}

// ---- Services ----------------------------------------------------------------------------------------------------------

// The supplies the fleet has drawn from each source, null for a draw that is not known.
const supplyLevels = () => {
  const taken = new Map()

  return {
    left: (key, saved) => (!known(saved) || taken.get(key) === null ? null : saved - (taken.get(key) || 0)),
    take: (key, amount) => taken.set(key, taken.get(key) === null || amount === null ? null : (taken.get(key) || 0) + amount),
  }
}

// What the sources have left as the mission goes on: fuel for the present tanks, fuel for full ones, and supplies.
export const startLevels = () => ({ present: levelsOf(new Map()), full: levelsOf(new Map()), supplies: supplyLevels() })

const colonyStock = (id) => `colony:${id}`
const shipStock = (id) => `ship:${id}`

const PLACE_ID = { colony: 'PopulationID', fleet: 'FleetID' }

const pointOf = ({ key, kind, name, SystemID, Xcor, Ycor }) => ({ name, PopulationID: null, FleetID: null, SystemID, Xcor: kind === 'system' ? 0 : Xcor, Ycor: kind === 'system' ? 0 : Ycor, ...(PLACE_ID[kind] ? { [PLACE_ID[kind]]: Number(key.split(':')[1]) } : {}) })

// Fills every tank. `tank` names which fuel of the ships' state is meant, `fuel` or `fuelFull`, and the sources keep what each of the two takes apart.
const fill = (point, ships, tank, levels, { services, reserves, fleetId }) => {
  const entries = ships.map(({ participant }) => entryOf(participant))
  const fuel = new Map(ships.map(({ key, state }) => [key, state[tank]]))
  const wants = new Map(entries.filter((entry) => entry.tank && known(fuel.get(entry.id))).map((entry) => [entry.id, Math.max(0, entry.capacity - fuel.get(entry.id))]))
  const service = serviceAt(point, { ships: entries, fuel, sites: services.sites, reserves, gameTime: services.gameTime, levels, ownFleetId: fleetId }, wants)
  const doubt = service.services.find(({ permission }) => permission === 'unknown')

  if (!doubt) levels.apply(service.after)

  return { service, doubt, short: entries.filter((entry) => wants.get(entry.id) - (service.received.get(entry.id) || 0) > TOLERANCE * Math.max(1, entry.capacity)).map(({ name }) => name) }
}

const refuel = (point, ships, levels, options) => {
  const { service, doubt, short } = fill(point, ships, 'fuel', levels.present, options)
  const unread = (reason) => unknown('refuel', reason, { left: { value: null, reserve: null, reason } })

  if (doubt) return unread(SERVICE_REASONS[doubt.reason])
  const reserves = service.services.map(({ reserve }) => reserve).filter(known)
  const left = { value: service.services.reduce((total, { residual }) => total + (residual ?? 0), 0), reserve: reserves.length ? reserves.reduce((total, litres) => total + litres, 0) : null, reason: null }

  if (service.permission === 'blocked') return blocked('refuel', SERVICE_REASONS[service.services[0].reason], { short, left })
  const full = fill(point, ships, 'fuelFull', levels.full, options)

  if (full.doubt) return unread(SERVICE_REASONS[full.doubt.reason])
  const received = [...service.received.values()].reduce((total, litres) => total + litres, 0)

  return allowed('refuel', { received: service.received, receivedFull: full.service.received, litres: received, short, seconds: received > 0 ? service.hours * SECONDS_PER_HOUR : 0, bound: service.bound, left, assumptions: service.services.flatMap(({ assumptions }) => assumptions) })
}

// The supplies the fleet takes aboard, from the colony and then from the stationary supply ships there. `lost` is why nothing is told of the supplies afterwards: a stock, a reserve or a store that is not known. `leftNow` gives what the place has left whenever it is asked, because upkeep draws on the same stock. `seconds` is then the longest the transfer can take, with `open` where nothing bounds it.
const resupply = (point, ships, { supplies: levels }, { services: { sources, gameTime }, reserves, fleetId }) => {
  const unread = ships.find(({ row, state }) => state.supplies === null || !known(row.MaintSupplies))
  const colony = point.PopulationID === null ? null : sources.colonies.find(({ PopulationID }) => PopulationID === point.PopulationID) || null
  const fleets = fleetsAt(point, colony, sources, fleetId).filter((fleet) => fleet.ships.length)
  const { recipients } = demandOf('msp', ships.map(({ row, state }) => ({ ...row, CurrentMaintSupplies: state.supplies ?? 0 })))
  const reserve = colony && reserves ? reserves.supplies(colony.PopulationID) ?? 0 : null
  // What is left here for the taking. A supply ship keeps the minimum of its class.
  const leftNow = () => {
    const stock = colony ? levels.left(colonyStock(colony.PopulationID), colony.MaintenanceStockpile) : 0
    const aboard = fleets.flatMap((fleet) => fleet.ships).filter(({ SupplyShip, ShuttleStrength }) => SupplyShip === 1 && ShuttleStrength > 0).map((ship) => ({ ship, stock: levels.left(shipStock(ship.ShipID), ship.CurrentMaintSupplies) }))
    const reason = colony && stock === null ? 'the maintenance supplies of the colony are not known' : colony && stock > 0 && reserve === null ? SOURCE_REASONS['msp-reserve-unread'] : aboard.some((item) => item.stock === null) ? 'the supplies of a supply ship are not known' : null

    return { value: reason ? null : Math.max(0, stock - (reserve ?? 0)) + aboard.reduce((total, item) => total + Math.max(0, Math.floor(item.stock) - item.ship.MinimumSupplies), 0), reserve, reason }
  }

  if (!colony && !fleets.length) return blocked('resupply', 'No colony and no supply ship is here', { leftNow })
  const received = new Map()
  const wanting = () => recipients.map((recipient) => ({ ...recipient, want: recipient.want - (received.get(recipient.id) || 0) }))
  const parts = []
  const draws = []
  let doubt = unread ? `the supplies or the store of ${unread.name} are not known` : null
  let seconds = 0

  if (colony) {
    const stock = levels.left(colonyStock(colony.PopulationID), colony.MaintenanceStockpile)
    const part = colonyResupply({ ...colony, MaintenanceStockpile: stock ?? 0 }, recipients, { reserve })
    const unknownStock = stock === null ? 'the maintenance supplies of the colony are not known' : part.permission === 'unknown' ? SOURCE_REASONS[part.reason] : null

    parts.push(part)
    if (unknownStock) doubt = doubt || unknownStock
    if (unknownStock || (doubt && part.permission === 'allowed')) {
      // What each ship lacks at its own rate bounds the transfer, whatever the colony holds.
      seconds += Math.max(0, ...recipients.filter(({ id }) => part.rates.get(id) > 0).map(({ id, want }) => want / part.rates.get(id))) * SECONDS_PER_HOUR
      draws.push([colonyStock(colony.PopulationID), null])
    } else if (part.permission === 'allowed') {
      part.perShip.forEach((given, id) => received.set(id, given))
      seconds += part.hours * SECONDS_PER_HOUR
      draws.push([colonyStock(colony.PopulationID), part.received])
    }
  }

  let bound = 'exact'
  let open = false

  for (const fleet of fleets) {
    if (wanting().every(({ want }) => want <= 0)) break
    const stocks = fleet.ships.map((ship) => ({ ...ship, CurrentMaintSupplies: levels.left(shipStock(ship.ShipID), ship.CurrentMaintSupplies) }))
    const part = supplyShipService({ ...fleet, ships: stocks.map((ship) => ({ ...ship, CurrentMaintSupplies: ship.CurrentMaintSupplies ?? 0 })) }, wanting(), { gameTime })
    const unknownStock = part.permission === 'unknown' ? SOURCE_REASONS[part.reason] : stocks.some((ship) => ship.CurrentMaintSupplies === null) ? 'the supplies of a supply ship are not known' : null

    parts.push(part)
    if (part.permission === 'blocked' && !(unknownStock && part.reason === 'no-msp-surplus')) continue
    if (unknownStock) doubt = doubt || unknownStock
    if (doubt) {
      open = true
      stocks.forEach(({ ShipID }) => draws.push([shipStock(ShipID), null]))
      continue
    }

    part.perShip.forEach((given, id) => received.set(id, (received.get(id) || 0) + given))
    seconds += part.hours * SECONDS_PER_HOUR
    bound = part.hours > 0 ? 'at-least' : bound
    // Which of several supply ships gives is not told, so the draw is taken off the first that has it.
    stocks.filter(({ SupplyShip, ShuttleStrength }) => SupplyShip === 1 && ShuttleStrength > 0).reduce((left, ship) => {
      const given = Math.min(left, Math.max(0, Math.floor(ship.CurrentMaintSupplies) - ship.MinimumSupplies))

      draws.push([shipStock(ship.ShipID), given])

      return left - given
    }, part.received)
  }

  // Only supply ships are here and no ship is known to lack anything.
  if (!parts.length) return doubt ? unknown('resupply', doubt, { lost: doubt, seconds: 0, open: true, leftNow }) : allowed('resupply', { received, supplies: 0, short: [], seconds: 0, bound, leftNow })
  const gives = parts.some(({ permission }) => permission === 'allowed')

  if (doubt && (gives || open || parts.some(({ permission }) => permission === 'unknown') || draws.length)) {
    draws.forEach(([key, amount]) => levels.take(key, amount))

    return unknown('resupply', doubt, { lost: doubt, seconds, open, leftNow })
  }

  if (!gives) return blocked('resupply', SOURCE_REASONS[parts[0].reason], { leftNow })

  draws.forEach(([key, amount]) => levels.take(key, amount))

  return allowed('resupply', { received, supplies: [...received.values()].reduce((total, given) => total + given, 0), short: wanting().filter(({ want }) => want > TOLERANCE).map(({ name }) => name), seconds, bound, leftNow })
}

// ---- What comes with a place -------------------------------------------------------------------------------------------

// Far from every colony, so that a fleet under way is at no location but its own.
const UNDER_WAY = Object.freeze({ name: '', SystemID: 0, Xcor: 1e15, Ycor: 1e15 })
const NO_LOSS = Object.freeze({ clock: null, months: null, supplies: null })

const recordOf = (services, key) => services.ships.find(({ ShipID }) => ShipID === key)

// The working modules that travel with a fleet, { recreation, maintenance }: true, false or null. A class has them by its design.
export const modulesOf = (ships, services, { fleetId, ownModules }) => {
  const own = services.recreation.find(({ FleetID }) => FleetID === fleetId)
  const counts = ships.map(({ key, maintenance }) => Number((recordOf(services, key) || maintenance || { Modules: 0 }).Modules))

  return { recreation: ownModules || (own ? (own.modules === null ? null : own.modules > 0) : false), maintenance: counts.some((count) => count > 0) }
}

// Whether crews get shore leave at `point` (null under way): { gives, reason }. A colony with the people for it does, and a working recreational module of the race, the fleet's own included. A Training command keeps its fleets from it.
export const leaveAt = (point, { colonies, census, recreation }, { fleetId, modules, training }) => {
  if (training) return { gives: false, reason: 'A fleet under a Training command gets no shore leave' }
  const near = (item) => point !== null && item.SystemID === point.SystemID && withinUnits(point, item)
  const answers = [
    training === null ? null : false,
    modules.recreation,
    ...colonies.filter(near).map(({ PopulationID }) => populationGivesLeave(census.get(PopulationID))),
    ...recreation.filter((fleet) => fleet.FleetID !== fleetId && near(fleet)).map(({ modules: count }) => (count === null ? null : count > 0)),
  ]

  if (training === false && answers.includes(true)) return { gives: true, reason: null }

  return answers.includes(null) ? { gives: null, reason: training === null ? 'the command of the fleet is not in the save' : 'whether the place has the people or a recreational module for shore leave is not in the save' } : { gives: false, reason: `No colony of ${SHORE_LEAVE_POPULATION * 1e6} people or more and no recreational module is here` }
}

// The row of a planned ship as it stands at the place, in the shape of `loadMaintenanceShips`.
const rowAt = ({ key, name, row, state, maintenance }, point, overhauled, services) => ({
  ...(recordOf(services, key) || { ShipID: key, ShipName: name, MothershipID: 0, AssignedPopulationID: 0, ...maintenance }),
  SystemID: point.SystemID,
  Xcor: point.Xcor,
  Ycor: point.Ycor,
  MaintenanceState: overhauled || row.MaintenanceState === OVERHAUL_STATE ? OVERHAUL_STATE : ORDINARY_STATE,
  CurrentMaintSupplies: state.supplies ?? 0,
})

// The supplies failures are expected to cost while a clock runs from one age to another.
const failuresOf = ({ untested, firstYear }, from, to) => (untested ? 0 : firstYear === null || from === null ? null : classLifeSpend({ firstYear, ageYears: to }) - classLifeSpend({ firstYear, ageYears: from }))

// The upkeep at `point` (null under way) with `overhauled`, the keys of the ships put into overhaul: { gives, reason, capacity, tons, coverage, ships } and, where it is given, `run(seconds)` and `finish()`. `schedule` is that of the cycles at the place.
const upkeepAt = (point, ships, { supplies: levels }, { services, modules, training, cycle, schedule }, overhauled = new Set()) => {
  const at = point || UNDER_WAY
  const none = (gives, reason, figures = {}) => ({ gives, reason, capacity: null, tons: null, coverage: null, ships: 0, ...figures })

  if (point === null && !modules.maintenance) return none(false, 'No maintenance module travels with the fleet')
  if (services.noOverhauls === true) return none(false, 'The game has overhauls switched off, so no ship ages')
  if (training) return none(false, 'A fleet under a Training command gets no upkeep')
  const own = new Map(ships.map((ship) => [ship.key, ship]))
  const others = point === null ? [] : services.ships.filter(({ ShipID }) => !own.has(ShipID)).map((ship) => ({ ...ship, CurrentMaintSupplies: levels.left(shipStock(ship.ShipID), ship.CurrentMaintSupplies) ?? 0 }))
  // An age that is not known is not told afterwards either, and only the order in which the ships are served rests on this one. Between two cycles the age has the time since the last one in it, which the step to the next counts whole.
  const rows = ships.map((ship) => ({ ...rowAt(ship, at, overhauled.has(ship.key), services), LastOverhaul: services.gameTime - Math.max(0, (ship.state.age ?? 0) * SECONDS_PER_YEAR - schedule.since) }))
  // A supply ship with an unread stock counts as empty in a run, and what the ships then pay themselves is not known.
  const openStock = point !== null && services.ships.some((ship) => ship.SupplyShip === 1 && !shipFigures(ship).skipped && !own.has(ship.ShipID) && ship.SystemID === at.SystemID && withinUnits(at, ship) && levels.left(shipStock(ship.ShipID), ship.CurrentMaintSupplies) === null)
  const colonies = services.colonies.map((colony) => ({ ...colony, MaintenanceStockpile: levels.left(colonyStock(colony.PopulationID), colony.MaintenanceStockpile) }))
  const locations = maintenanceLocations({ colonies, ships: [...others, ...rows], modifierOf: () => null, maintenanceCapacity: services.maintenanceCapacity, economicModifier: services.economicModifier, noOverhauls: services.noOverhauls })
  const location = poolAt({ systemId: at.SystemID, x: at.Xcor, y: at.Ycor }, locations)

  if (!location) return none(false, 'No maintenance facility or module is here')
  const { capacity, tons, rate: coverage, pool } = location
  const served = new Set(pool.assigned.map(({ ShipID }) => ShipID).filter((id) => own.has(id)))
  const figures = { capacity, tons, coverage, ships: served.size }

  if (capacity === 0) return none(false, 'The place has no maintenance capacity', figures)
  if (coverage === null || services.noOverhauls === null || training === null) return none(null, training === null ? 'the command of the fleet is not in the save' : services.noOverhauls === null ? 'whether overhauls are switched off is not in the save' : 'the maintenance capacity or the tonnage of the ships at the place is not in the save', figures)
  if (coverage === 0) return none(false, 'The place has no maintenance capacity', figures)
  const modes = new Map([...services.modes, ...ships.map(({ key, flow }) => [key, flow.clockStop ? 'unknown' : flow.mode])])
  const simulate = (steps) => simulatePool(pool, { days: steps, coverage, clock: services.gameTime, modes, stepDays: cycle / SECONDS_PER_DAY, trace: true })
  const first = simulate(1)

  if (!first.available) return none(null, `Not in the save: ${first.missing.join(', ')}`, figures)

  return {
    ...none(true, null, figures),
    served,
    // The seconds until the last overhaul of the fleet has ended at the shortest cycles, null when one never does.
    finish: () => {
      const oldest = Math.max(...[...overhauled].map((key) => own.get(key).state.age))
      const probe = clockStep({ mode: 'support', overhaul: true, ageYears: OVERHAUL_YEARS, elapsedYears: 1, support: coverage })
      const recovery = OVERHAUL_YEARS - probe.ageYears

      if (!(recovery > 0) || oldest / recovery > OVERHAUL_YEARS) return null
      const step = cycle / SECONDS_PER_YEAR
      const ends = new Map(simulate(Math.ceil(oldest / recovery / step) + 1).ships.map(({ ShipID, completedDay }) => [ShipID, completedDay]))
      const steps = [...overhauled].map((key) => ends.get(key))

      return steps.includes(null) ? null : Math.max(0, cycle - schedule.since) + (Math.max(...steps) - 1) * cycle
    },
    // What a stay of `seconds` does to each ship of the fleet that is served or gives supplies: { ages (points at every cycle, in years), used (the supplies it has lost, in MSP), support, lost }.
    run: (seconds) => {
      const ends = cycleEnds(schedule, seconds)
      // A fleet that is its own location is there for every cycle, so its count follows from the last one of the save. At any other place the time of the last one before the stay is not known, and one more can end.
      const most = modules.maintenance ? ends.length : Math.ceil(seconds / cycle - TOLERANCE)
      const [low, high] = [simulate(ends.length), most === ends.length ? null : simulate(most)]

      for (const { kind, id, used } of (high || low).providers) if (kind === 'colony' || (kind === 'supply' && !own.has(id))) levels.take(kind === 'colony' ? colonyStock(id) : shipStock(id), used)
      const costOf = ({ ships: entries, trace }, { key, state, flow }) => {
        const entry = entries.find(({ ShipID }) => ShipID === key)
        const drawn = trace.get(key) || []

        if (!entry) return { spent: drawn, ages: null, support: null, full: true }
        const uncovered = 1 - entry.support > TOLERANCE ? 1 - entry.support : 0
        const step = cycle / SECONDS_PER_YEAR
        let failures = 0
        // The part of the need the place leaves open is open to failures, which follow the same yearly series as under way.
        const spent = drawn.map((amount, index) => {
          const from = index ? entry.ages[index - 1] : state.age === null ? null : Math.max(0, state.age - schedule.since / SECONDS_PER_YEAR)
          const cost = uncovered ? failuresOf({ untested: null, firstYear: flow.firstYear }, from, from + uncovered * step) : 0

          failures = failures === null || cost === null ? null : failures + cost

          return failures === null ? null : amount + failures
        })

        return { spent, ages: entry.ages, support: entry.support, full: entry.full, paid: entry.fromOwn > 0 }
      }

      return new Map(ships.filter(({ key }) => low.trace.has(key)).map((ship) => {
        const { key, state, flow } = ship
        const [least, more] = [costOf(low, ship), high && costOf(high, ship)]
        const lastly = (list) => (list.length ? list[list.length - 1] : 0)
        // Whether its own store pays for the upkeep decides how far the clock is held.
        const full = least.full && (!more || more.full)
        const blind = !full && (state.supplies === null || ship.storeOpen || openStock) ? (openStock ? 'the supplies of a supply ship there are not known' : `whether ${ship.name} has the supplies for its own upkeep is not known`) : null
        const unpaid = openStock && (least.paid || (more && more.paid)) ? 'the supplies of a supply ship there are not known' : null
        const served = least.ages !== null
        const ages = !served || state.age === null ? null : [{ at: 0, value: state.age }, ...ends.map((end, index) => ({ at: end, value: least.ages[index] }))]
        const last = ages && ages[ages.length - 1]
        // After the last cycle here the next one finds the fleet gone, and counts the time as spent under way.
        const open = modules.maintenance || !served ? 0 : last ? failuresOf(flow, last.value, last.value + (seconds - last.at) / SECONDS_PER_YEAR) : flow.untested ? 0 : null
        const total = lastly(least.spent) === null || open === null ? null : Math.max(lastly(least.spent) + open, more ? lastly(more.spent) ?? Infinity : 0)

        return [key, { ages, used: total === null || total === Infinity ? null : [{ at: 0, value: 0 }, ...ends.map((end, index) => ({ at: end, value: Math.min(least.spent[index], total) })), { at: seconds, value: total }], support: served && ends.length ? least.support : null, lost: { ...NO_LOSS, clock: blind, supplies: blind || unpaid } }]
      }))
    },
  }
}

// ---- A stay ------------------------------------------------------------------------------------------------------------

const limitedOf = (ships) => ships.filter(({ flow }) => flow.deploymentLimited)

// The course of the months of a ship on shore leave, in seconds, or null when nothing tells it.
const restCourse = ({ flow, state }, schedule, horizon) => (state.months === null || flow.recovery === null ? null : cycleCourse(Math.max(0, state.months * SECONDS_PER_MONTH - schedule.since), schedule, horizon, () => ({ rate: flow.recovery })))

// What leave and upkeep do to each ship over `seconds`: a Map by key of { ages, used, months, support, lost }, each a list of points { at, value } or null for what runs on by itself. `lost` says why a clock or the supplies are not known afterwards.
const effectsOf = (ships, seconds, leave, upkeep, schedules) => {
  const kept = seconds > 0 && upkeep.gives ? upkeep.run(seconds) : new Map()

  return new Map(ships.map((ship) => {
    const { key, flow, state } = ship
    const base = kept.get(key) || { ages: null, used: null, support: null, lost: NO_LOSS }
    const lost = { ...base.lost }
    let months = null

    // Where no cycle is counted, a clock is one that got nothing back, whatever the place gives. The supplies can still have paid for one.
    const ends = (schedule) => cycleEnds(schedule, seconds).length > 0

    if (seconds > 0 && upkeep.gives === null && STEPPED_MODES.includes(flow.mode)) Object.assign(lost, { clock: ends(schedules.upkeep) ? upkeep.reason : null, supplies: upkeep.reason })
    if (seconds > 0 && flow.deploymentLimited && !flow.deploymentStop && state.months !== null) {
      if (leave.gives === null) lost.months = ends(schedules.leave) ? leave.reason : null
      else if (leave.gives) {
        const course = restCourse(ship, schedules.leave, seconds)

        if (course) months = [{ at: 0, value: state.months }, ...cycleEnds(schedules.leave, seconds).map((at) => ({ at, value: leftAt(course, at) / SECONDS_PER_MONTH }))]
        else if (ends(schedules.leave)) lost.months = 'the crew of the ship is not in the save'
      }
    }

    return [key, { ...base, months, lost }]
  }))
}

// The cycles at a place: those of the game where a module of the fleet gives the service all the way, else as if one had just ended when the fleet came.
const schedulesOf = (modules, { cycle, since }) => ({ leave: { cycle, since: modules.recreation ? since : 0 }, upkeep: { cycle, since: modules.maintenance ? since : 0 } })

// What the modules of a fleet do for its ships over a flight of `seconds`, as `effectsOf`, with `rests` and `maintained` for the ships they serve. `options` are those of `serveStop`.
export const coverFlight = (ships, seconds, levels, options) => {
  const schedules = schedulesOf(options.modules, options)
  const leave = leaveAt(null, options.services, options)
  const upkeep = upkeepAt(null, ships, levels, { ...options, schedule: schedules.upkeep })

  return { effects: effectsOf(ships, seconds, leave, upkeep, schedules), rests: leave.gives === true, maintained: upkeep.served || new Set() }
}

// Whether `place` gives a fleet leave and upkeep by itself: { leave, upkeep }, each { gives, reason }.
export const placeGives = (place, ships, options) => {
  const point = pointOf(place)
  const { gives, reason } = upkeepAt(point, ships, startLevels(), { ...options, schedule: { cycle: options.cycle, since: 0 } })

  return { leave: leaveAt(point, options.services, options), upkeep: { gives, reason } }
}

// How long the crews need to be rested: { seconds }, or { reason } where nothing tells.
const restOf = (ships, leave, schedule) => {
  const checked = limitedOf(ships)

  if (!checked.length || leave.gives === false) return { seconds: 0 }
  if (leave.gives === null) return { seconds: 0, reason: leave.reason }
  const unread = checked.filter(({ flow, state }) => state.months === null || flow.recovery === null)
  const tired = checked.find(({ flow, state }) => state.months > 0 && flow.recovery !== null && !(flow.recovery > 0))
  const seconds = Math.max(0, ...checked.filter((ship) => !unread.includes(ship) && ship.flow.recovery > 0).map((ship) => restCourse(ship, schedule, Infinity).clearAt))

  if (unread.length) return { seconds, reason: `how long the crew of ${unread[0].name}${unread.length > 1 ? ` and ${unread.length - 1} more` : ''} needs to rest is not known` }

  return tired ? { seconds, reason: `${tired.name} has too few crew to recover, so its rest does not end` } : { seconds }
}

// The order to overhaul, with the `upkeep` it runs on and the `seconds` it needs: those at the shortest cycles and one cycle of margin, because real ones are longer. `earliest` is without the margin.
const overhaulAt = (point, ships, levels, options, schedule) => {
  const { noOverhauls } = options.services
  const takers = ships.filter(({ key, row, flow, maintenance }) => STEPPED_MODES.includes(flow.mode) && !flow.clockStop && !(row.MothershipID > 0) && shipFigures(recordOf(options.services, key) || { MothershipID: 0, ...maintenance }).maintained === true)

  // The order puts every ship under overhaul that is neither carried nor commercial, and for a ship that maintenance leaves out nothing ends it.
  const stuck = ships.filter(({ key, row, flow, maintenance }) => flow.mode === 'skipped' && !(row.MothershipID > 0) && !shipFigures(recordOf(options.services, key) || maintenance).commercial)

  if (!takers.length && !stuck.length) return { order: blocked('overhaul', noOverhauls === true ? 'The game has overhauls switched off, so no ship ages' : 'No ship of the fleet takes an overhaul') }
  // A Training command ends the upkeep, not the order, so only the place can keep such a ship out of the overhaul.
  const upkeep = upkeepAt(point, ships, levels, { ...options, training: stuck.length ? null : options.training, schedule }, new Set(takers.map(({ key }) => key)))
  const figures = { capacity: upkeep.capacity, tons: upkeep.tons, coverage: upkeep.coverage, ships: takers.length + stuck.length }

  if (upkeep.gives === false) return { order: blocked('overhaul', upkeep.reason, figures) }
  if (stuck.length) return { order: unknown('overhaul', `the overhaul of ${stuck[0].name}${stuck.length > 1 ? ` and ${stuck.length - 1} more` : ''} never ends, because ${stuck.length > 1 ? 'they are' : 'it is'} exempt from maintenance: the class was copied from a Swarm class. A fleet with a ship under overhaul has almost no speed`, figures) }
  const unread = takers.find(({ state }) => state.age === null)
  const reason = upkeep.gives === null ? upkeep.reason : unread ? `how long the overhaul of ${unread.name} takes is not known, because its maintenance clock is not` : null

  if (reason) return { order: unknown('overhaul', reason, figures) }
  const earliest = upkeep.finish()

  return earliest === null ? { order: unknown('overhaul', `the overhaul does not end: the place covers ${Number((upkeep.coverage * 100).toFixed(1))}% of the ships there, or its supplies run out`, figures) } : { order: allowed('overhaul', { ...figures, earliest, seconds: earliest + options.cycle }), upkeep, takers }
}

// What the parts of a stop hand to each other and no page needs.
const INNER = ['received', 'receivedFull', 'assumptions', 'lost', 'open', 'leftNow', 'earliest']

// One stop of the mission. `ships` are { key, name, row, participant, maintenance, flow, state }, with the `state` they arrive in ({ fuel, fuelFull, supplies, age, months }), `levels` what the sources have left (`startLevels`), which a refill lowers, and `options` { services, reserves, fleetId, modules, training, cycle, since }, the last being the seconds since a construction cycle ended.
// The result: { services (one an order), leave, upkeep, reason (why nothing is known after the stop, or null) and needsDays, seconds, transfer, waiting, recovery, fuelling, supplying, received, receivedFull, supplied, lost (why the supplies are not known), fuelBound and suppliesBound (why a transfer stands for the most), effects, cycles }. The three parts of the stay add up to `seconds`: the transfer of fuel and supplies, then recovery when the place serves a ship of the fleet, else waiting.
export const serveStop = ({ place, orders, days, rest }, ships, levels, options) => {
  const point = pointOf(place)
  const { cycle, modules } = options
  const schedules = schedulesOf(modules, options)
  const fuel = orders.includes('refuel') ? refuel(point, ships, levels, options) : null
  // Supplies come first, because the upkeep of the same stop can draw on those aboard and on what the place has left.
  const stores = orders.includes('resupply') ? resupply(point, ships, levels, options) : null
  // Supplies that cannot be told leave at least those the ship came with to pay for its upkeep.
  const stocked = stores ? ships.map((ship) => ({ ...ship, storeOpen: Boolean(stores.lost), state: { ...ship.state, supplies: ship.state.supplies === null ? null : ship.state.supplies + (stores.received ? stores.received.get(ship.key) || 0 : 0) } })) : ships
  const work = orders.includes('overhaul') ? overhaulAt(point, stocked, levels, options, schedules.upkeep) : null
  const upkeep = (work && work.upkeep) || upkeepAt(point, stocked, levels, { ...options, schedule: schedules.upkeep })
  const leave = leaveAt(point, options.services, options)
  const resting = rest ? restOf(ships, leave, schedules.leave) : { seconds: 0 }
  const declared = days === null ? 0 : days * SECONDS_PER_DAY
  const transfers = [{ service: fuel, givers: 'tankers' }, { service: stores, givers: 'supply ships' }].map(({ service, givers }) => ({ service, givers, seconds: (service && service.seconds) || 0, least: Boolean(service) && service.bound === 'at-least' && service.seconds > 0 }))
  const [fuelling, supplying] = transfers.map(({ seconds }) => seconds)
  const transfer = Math.max(fuelling, supplying)
  const overhaul = work && work.order.permission === 'allowed' ? work.order : null
  const settle = new Map(transfers.filter(({ least }) => least).map(({ service, seconds }) => [service.key, needsDays(seconds)]))

  if (stores && stores.open) settle.set('resupply', needsDays())
  if (overhaul) settle.set('overhaul', needsDays(overhaul.seconds))
  const orderOf = { refuel: fuel, resupply: stores, overhaul: work && work.order }
  const listed = (stay) => orders.map((key) => ({ ...Object.fromEntries(Object.entries(orderOf[key]).filter(([name]) => !INNER.includes(name))), ...(key === 'resupply' ? { left: stay && !orderOf[key].lost ? orderOf[key].leftNow() : { ...orderOf[key].leftNow(), ...(orderOf[key].lost ? { value: null, reason: orderOf[key].lost } : {}) } } : {}), needsDays: settle.get(key) || null }))
  const { gives, reason: without, capacity, tons, coverage, ships: count } = upkeep
  const given = { leave, upkeep: { gives, reason: without, capacity, tons, coverage, ships: count } }
  const end = (reason, need = null) => ({ services: listed(false), ...given, reason: `${place.name}: ${reason}`, needsDays: need, seconds: null })
  if (!orders.length && days === null && !rest) return end('how long the fleet stays is not stated', needsDays())
  const doubt = [fuel, work && work.order].find((order) => order && order.permission === 'unknown')

  if (doubt) return end(doubt.reason)
  if (stores && stores.open && days === null) return end(`${stores.lost}, so nothing tells how long the supply ships take. State the days of the stop`, needsDays())
  const slow = transfers.find(({ least, seconds }) => least && declared < seconds * (1 - TOLERANCE))

  if (slow) return end(`the ${slow.givers} take ${Number((slow.seconds / SECONDS_PER_HOUR).toFixed(1))} hours or more, and nothing tells how much more. State a stop of at least that length`, needsDays(slow.seconds))
  if (overhaul && days !== null && declared < overhaul.seconds * (1 - TOLERANCE)) return end(`${declared < overhaul.earliest * (1 - TOLERANCE) ? `the overhaul takes ${figure(overhaul.seconds)} days` : `the overhaul may not be done by then, because it ends with a construction cycle and those can be longer than the shortest. It is given ${figure(overhaul.seconds)} days`}, and a ship that leaves it early has almost no speed for a month`, needsDays(overhaul.seconds))
  if (resting.reason && days === null) return end(`${resting.reason}. State the days of the stop`, needsDays())
  const seconds = Math.max(declared, transfer, resting.seconds, overhaul ? overhaul.seconds : 0)
  const effects = effectsOf(stocked, seconds, leave, upkeep, schedules)
  const broken = overhaul && work.takers.find(({ key }) => effects.get(key).lost.clock)

  if (broken) return end(effects.get(broken.key).lost.clock)
  const remainder = seconds - transfer
  const recovers = [...effects.values()].some(({ months, support }) => (months !== null && months.length > 1) || support !== null)
  const boundOf = ({ least, givers, seconds: hours }) => (least ? `${place.name}: the ${givers} take at least ${Number((hours / SECONDS_PER_HOUR).toFixed(1))} hours, and nothing tells that they are done within the stay. The figures count what they give in full` : null)

  return { services: listed(true), ...given, reason: null, needsDays: null, seconds, transfer, fuelling, supplying, supplied: stores && stores.received ? stores.received : new Map(), lost: stores ? stores.lost || null : null, waiting: recovers ? 0 : remainder, recovery: recovers ? remainder : 0, received: fuel && fuel.received ? fuel.received : new Map(), receivedFull: fuel && fuel.receivedFull ? fuel.receivedFull : new Map(), fuelBound: boundOf(transfers[0]), suppliesBound: boundOf(transfers[1]), effects, cycles: cycleEnds({ cycle, since: 0 }, seconds).length, assumptions: (fuel && fuel.assumptions) || [] }
}
