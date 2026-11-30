/*
  Checks the fuel of a route in Route Finder (src/renderer/pages/routes.vue, src/renderer/components/routes/RouteFuel.vue) and the parts of the fuel ledger it rests on (src/renderer/utilities/fuel-ledger.js): the refuelling stops of a planned route, the fuel sites offered on a leg that runs dry and the Insert that puts one in the stops, and the fleet's own tankers that pass fuel to the ships their refuel status serves as the fleet sails.

  Run: bun scripts/check-route-fuel.js [--no-mutations] [--detail] [--only=<text>[|<text>...]] [--variants=<key>[,<key>...]]

  Two parts, each with a head and planted faults (scripts/lib/suite-runner.js):
  - `pure`: the ledger over constructed ships and sites, every expected figure written here from the rules and worked by hand: a cycle of a fleet, a colony with no stock and a colony with stock; a tanker fleet as a stop; the fuel sites of a dry leg and the stop put in from them; a tanker of the fleet in each refuel mode, and the gates of the transfer as the fleet sails.
  - `page`: Route Finder loaded in-process (scripts/lib/page-loader.js) over a copy of the fixture save of scripts/lib/fixtures.js in which colonies and fleets are planted in two systems the race knows and holds nothing in, its fuel panel drawn by scripts/lib/vue-render.js, set against SQL over the copy: the three-stop cycle, the fuel sites of a dry leg, the Insert, a planted tanker in Fleet mode, and every statement the page sends being a read.
  Every planted fault must fail the checks it names by an assertion.

  Prints `N of N checks passed`; any failed check sets exit code 1, a defect of the harness 2.
*/
const fs = require('fs')
const os = require('os')
const path = require('path')
const { Database } = require('bun:sqlite')
const { runSuite } = require('./lib/suite-runner')
const { mutating: mayMutate, refusePlanting } = require('./lib/no-mutations')
const { HarnessError } = require('./lib/browser-observe')
const { assert, boundary, subjectModule, runChecks, judged, caughtAll, notCaught } = require('./lib/fault-credit')
const { loadUtilities } = require('./lib/utilities')
const { loadPage, instantiate } = require('./lib/page-loader')
const { renderTree, treeOf, attrsOf } = require('./lib/vue-render')
const { FIXTURE } = require('./lib/fixtures')

const root = path.resolve(__dirname, '..')
const DETAIL = process.argv.includes('--detail')
const MODULE = 'fuel-ledger'

const swap = (from, to) => (text) => {
  const changed = text.replace(from, to)

  if (changed === text) {
    throw new HarnessError(`the planted change found nothing to change: ${String(from).slice(0, 80)}`)
  }

  return changed
}

// ---------- constructed ships and sites ----------

// A leg of 3.6 M km takes an hour at 1,000 km/s, and a ship of the base burns 10 L on it.
const KM = 3.6e6
const GAME_TIME = 1000
const VERSION = '2.7.1'

const BASE_SHIP = { ShipID: 1, ShipName: 'Hauler', FleetID: 5, FleetName: 'Convoy', ClassName: 'Freighter', Size: 20, ShuttleStrength: 2, DesignedShuttleStrength: 2, CurrentCrew: 100, ClassCrew: 100, CargoCapacity: 1000, ColonistCapacity: 200, NavalAdminCommandID: 10, MaxSpeed: 1000, EnginePower: 20, UndamagedEnginePower: 20, OverhaulFactor: 1, GradePoints: 100, CrewMorale: 1, SensorDelay: 0, FuelEfficiency: 0.5, FuelCapacity: 100, Fuel: 50, MaintenanceState: 0, MothershipID: 0, TractorTargetShipID: 0, TractorParentShipID: 0, TractorTargetShipyardID: 0, TowedSize: null, TowedTargetShipID: null, CarrierMothershipID: null, CarrierFleetID: null, ShuttleTechnology: 1.5, MilitaryEngines: 0, Drive: 0, AnyDrive: 0, FleetSpeed: 1000, UseMaximumSpeed: 1, RefuelPriority: 5, ClassRefuelPriority: 5, FuelTanker: 0, MinimumFuel: 0, RefuelStatus: 0, SubFleetID: 0 }
const hauler = (id, fuel, changes = {}) => ({ ...BASE_SHIP, ShipID: id, ShipName: `Ship ${id}`, Fuel: fuel, ...changes })
// A tanker that sails with the fleet: 1,000 L of tank, a class minimum of 10 L, and the refuel status given; it burns 10 L a leg like the others.
const ownTanker = (id, fuel, status, changes = {}) => hauler(id, fuel, { FuelTanker: 1, MinimumFuel: 10, FuelCapacity: 1000, RefuelStatus: status, ...changes })
// The row `loadFuelDonors` gives for a ship of the fleet that is a tanker: one undamaged Transfer - Fuel system and the class rate.
const donorRow = (ship, rate = 450000) => ({ ShipID: ship.ShipID, ShipName: ship.ShipName, FleetID: ship.FleetID, FuelTanker: ship.FuelTanker, MinimumFuel: ship.MinimumFuel, Fuel: ship.Fuel, FuelCapacity: ship.FuelCapacity, RefuellingRate: rate, TransferSystems: 1, UndamagedTransfer: 1, Size: ship.Size, Harvester: 0 })
// The fleet itself as a fleet of the sites, so that its tankers' systems and rates are read.
const ownFleet = (ships, rate) => ({ FleetID: 5, FleetName: 'Convoy', SystemID: 1, OrbitBodyID: 0, Xcor: 0, Ycor: 0, LastMoveTime: GAME_TIME, FirstOrderStationary: 1, ships: ships.filter((ship) => ship.FuelTanker).map((ship) => donorRow(ship, rate)) })

const TANKER = { ShipID: 501, ShipName: 'Tanker', FleetID: 900, FleetName: 'Tanks', SystemID: 1, ShipClassID: 1, ClassName: 'Tanker class', Fuel: 5000000, FuelCapacity: 5000000, FuelTanker: 1, MinimumFuel: 100000, RefuellingRate: 450000, EnginePower: 100, Harvesters: 0, Size: 100, TransferSystems: 1, UndamagedTransfer: 1, Harvester: 0 }
const tanker = (id, changes = {}) => ({ ...TANKER, ShipID: id, ShipName: `Tanker ${id}`, ...changes })
const depotFleet = (id, ships, changes = {}) => ({ FleetID: id, FleetName: `Depot ${id}`, SystemID: 1, OrbitBodyID: 0, Xcor: 0, Ycor: 0, LastMoveTime: 0, FirstOrderStationary: 1, ships: ships.map((ship) => ({ ...ship, FleetID: id })), ...changes })

const colonyRow = (id, changes = {}) => ({ PopulationID: id, PopName: `Colony ${id}`, SystemID: 1, SystemBodyID: id * 10, Population: 5, FuelStockpile: 1000, FuelProdStatus: 0, RefuellingPoints: 1, Refineries: 0, ...changes })
const sitesOf = (colonies = [], fleets = [], rates = {}) => ({ gameTime: GAME_TIME, rates: { MaxRefuellingRate: 80000, UnderwayReplenishmentRate: 1, ...rates }, colonies, fleets })
const at = (id, name) => ({ name, PopulationID: id, SystemID: 1, Xcor: 0, Ycor: 0 })
// The fleet's own place: a stop where no service is sought.
const HERE = { name: 'Fleet', PopulationID: null, SystemID: 1, Xcor: 0, Ycor: 0, service: false }
const FAR = { name: 'Far', PopulationID: null, SystemID: 1, Xcor: 9, Ycor: 9, service: false }
const READ = { ship: () => null, colony: () => null }

const ledgerOf = ({ mod, fp }, { ships, legs, stops, sites = sitesOf(), reserves = READ, target, cycle = false }) => mod.fuelLedger({ profile: fp.fleetProfile(ships, { FleetID: 5, FleetName: 'Convoy' }, { basis: 'maximum' }), legs, stops, sites, reserves, version: VERSION, target, cycle })

const close = (a, b) => typeof a === 'number' && Math.abs(a - b) <= 1e-6 * Math.max(1, Math.abs(b))
const near = (a, b, what) => assert.equal(close(a, b), true, `${what}: ${a} is not ${b}`)
const rowsOf = (ledger, leg) => ledger.legs[leg].ships.map((row) => [row.id, row.status, Math.round(row.arrival * 1e6) / 1e6, Math.round(row.shortfall * 1e6) / 1e6])
const rejectedOf = (ledger) => ledger.rejected.map((entry) => [entry.stop, entry.reason])

// ---------- the checks over constructed ships: the refuelling stops of a route ----------

const serviceStopChecks = {
  id: 'service-stops',
  name: 'a cycle of the fleet, a colony with no stock and a colony with stock: the first colony is rejected as holding no fuel, the second fills the ship, the fleet\'s own place is no refuelling stop',
  run: (ctx) => {
    const stops = [HERE, at(1, 'Dry'), at(2, 'Stocked'), HERE]
    const sites = sitesOf([colonyRow(1, { FuelStockpile: 0 }), colonyRow(2)])
    const ledger = ledgerOf(ctx, { ships: [hauler(1, 25)], legs: [KM, KM, KM], stops, sites, cycle: true })

    assert.equal(ledger.status, 'ok', 'the fill at the stocked colony carries the closing leg')
    assert.deepEqual(rejectedOf(ledger), [[1, 'stock-empty']], 'only the colony with no stock is rejected, for its stock; the fleet\'s own place is never a refuelling stop')
    assert.deepEqual(ledger.stops.map((stop) => [stop.serving, stop.permission]), [[false, null], [true, 'blocked'], [true, 'allowed'], [false, null]], 'the colonies are the refuelling stops')
    assert.deepEqual(rowsOf(ledger, 0), [[1, 'ok', 15, 0]], 'leg 1: 25 L less 10 L')
    assert.deepEqual(rowsOf(ledger, 1), [[1, 'ok', 5, 0]], 'leg 2: nothing received at the dry colony, 15 L less 10 L')
    near(ledger.stops[2].received.get(1), 95, 'the stocked colony fills the tank: 100 L less the 5 L aboard')
    assert.deepEqual(rowsOf(ledger, 2), [[1, 'ok', 90, 0]], 'the closing leg leaves with a full tank')

    const dry = ledgerOf(ctx, { ships: [hauler(1, 25)], legs: [KM, KM, KM], stops, sites: sitesOf([colonyRow(1, { FuelStockpile: 0 }), colonyRow(2, { FuelStockpile: 0 })]), cycle: true })

    assert.deepEqual([dry.status, dry.dryLeg, rejectedOf(dry)], ['range', 2, [[1, 'stock-empty'], [2, 'stock-empty']]], 'with both colonies dry the closing leg runs dry, 5 L short')

    const unread = ledgerOf(ctx, { ships: [hauler(1, 25)], legs: [KM], stops: [HERE, FAR], sites: null })

    assert.deepEqual([unread.status, unread.unknownAt], ['ok', null], 'a run with no refuelling stop needs no sites read')
  },
}

const fleetStopChecks = {
  id: 'fleet-stop',
  name: 'a tanker fleet taken as a stop serves wherever it stands, in orbit or not',
  run: (ctx) => {
    const depot = depotFleet(900, [tanker(501)], { OrbitBodyID: 77, Xcor: 99, Ycor: 99 })
    const stop = { name: 'Depot', PopulationID: null, FleetID: 900, SystemID: 1, Xcor: 5, Ycor: 5 }
    const ledger = ledgerOf(ctx, { ships: [hauler(1, 25)], legs: [KM, KM], stops: [HERE, stop, HERE], sites: sitesOf([], [depot]), cycle: true })
    const part = ledger.stops[1].service.services

    assert.deepEqual(part.map((one) => [one.key, one.permission]), [['fleet:900', 'allowed']], 'the stop is the tanker fleet and no colony')
    near(ledger.stops[1].received.get(1), 85, 'the tanker fills the tank: 100 L less 15 L')
    assert.equal(ledger.status, 'ok', 'the run completes')

    const bare = ledgerOf(ctx, { ships: [hauler(1, 25)], legs: [KM, KM], stops: [HERE, { ...stop, FleetID: 950 }, HERE], sites: sitesOf([], [depot]), cycle: true })

    assert.deepEqual(bare.stops[1].service.services.map((one) => [one.key, one.permission, one.reason]), [['fleet:950', 'blocked', 'no-eligible-tanker']], 'a fleet the sites do not list is a stop that cannot serve, for its tankers, not one passed through')
    assert.deepEqual([bare.status, bare.rejected.map((entry) => [entry.stop, entry.reason])], ['ok', [[1, 'no-eligible-tanker']]], 'the run goes on past it on its own fuel')
  },
}

// The sites of the dry leg: a ship of 25 L that burns 10 L each 3.6 M km reaches 9 M km. Colonies 1 to 7 and tanker fleets 900 and 901 stand at the kilometres given from the leg's start.
const CANDIDATE_KM = { 'colony:1': 2 * KM, 'colony:2': KM, 'colony:3': 0.5 * KM, 'colony:4': 3 * KM, 'colony:5': 1.5 * KM, 'colony:6': 0.2 * KM, 'colony:7': 2.5 * KM, 'tankers:900': 2 * KM, 'tankers:901': 0.3 * KM }
const CANDIDATE_SITES = sitesOf([colonyRow(1), colonyRow(2), colonyRow(3, { FuelStockpile: 0 }), colonyRow(4), colonyRow(5, { RefuellingPoints: 0 }), colonyRow(6, { SystemID: 2 }), colonyRow(7)], [depotFleet(900, [tanker(501)]), depotFleet(901, [tanker(502)], { LastMoveTime: GAME_TIME })])
const candidatesOf = (ctx, ledger) => ctx.mod.fuelSiteCandidates(ledger, { sites: CANDIDATE_SITES, reserves: READ, version: VERSION, systems: [1], distanceOf: (site) => CANDIDATE_KM[`${site.kind}:${site.id}`] ?? null })

const candidateChecks = {
  id: 'candidates',
  name: 'the fuel sites of a dry leg: the colonies with a refuelling point and stock and the tanker fleets that pass their gates, in the systems the leg crosses, that the fuel aboard reaches, nearest first and colonies before fleets',
  run: (ctx) => {
    const ledger = ledgerOf(ctx, { ships: [hauler(1, 25)], legs: [5 * KM], stops: [HERE, FAR], sites: CANDIDATE_SITES })

    assert.deepEqual([ledger.status, ledger.dryLeg], ['range', 0], 'the leg of 18 M km runs dry')

    const found = candidatesOf(ctx, ledger)

    near(found.reach, 9e6, 'the fuel aboard reaches 25 / 10 of 3.6 M km')
    assert.deepEqual(found.map((site) => [site.kind, site.id, site.km]), [['colony', 2, KM], ['colony', 1, 2 * KM], ['tankers', 900, 2 * KM], ['colony', 7, 2.5 * KM]], 'the eligible sites within reach, the one at the edge of the reach included; not the colony with no stock (3), the one beyond reach (4), the one with no point (5), the one in another system (6) or the fleet that moved (901)')
    assert.deepEqual(found.map((site) => site.litres), [75, 75, 75, 75], 'each would fill the tank: 100 L less the 25 L aboard')

    const fits = ledgerOf(ctx, { ships: [hauler(1, 25)], legs: [KM], stops: [HERE, FAR], sites: CANDIDATE_SITES })

    assert.deepEqual([fits.status, candidatesOf(ctx, fits).length], ['ok', 0], 'a run that does not run dry offers no site')
  },
}

const insertChecks = {
  id: 'insert',
  name: 'the nearest site put in before the end of the dry leg is read as a refuelling stop, and the run then completes',
  run: (ctx) => {
    const ledger = ledgerOf(ctx, { ships: [hauler(1, 25)], legs: [KM, 4 * KM], stops: [HERE, at(2, 'Colony 2'), FAR], sites: CANDIDATE_SITES })

    assert.deepEqual([ledger.stops[1].serving, ledger.stops[1].permission], [true, 'allowed'], 'the colony put in serves')
    near(ledger.stops[1].received.get(1), 85, 'it fills the tank: 100 L less the 15 L left after the first leg')
    assert.deepEqual([ledger.status, ...rowsOf(ledger, 1)[0].slice(1, 3)], ['ok', 'ok', 60], 'the rest of the leg, 40 L, is flown on the full tank')
  },
}

// ---------- the checks over constructed ships: the fleet's own tankers ----------

const ownLedger = (ctx, ships, { rate = 450000, underway = 1, legs = [KM] } = {}) => ledgerOf(ctx, { ships, legs, stops: [HERE, FAR], sites: sitesOf([], [ownFleet(ships, rate)], { UnderwayReplenishmentRate: underway }) })

const fleetModeChecks = {
  id: 'fleet-mode',
  name: 'a tanker in Fleet mode tops up the ships of classes that are not tankers as the fleet sails, keeping its class minimum',
  run: (ctx) => {
    const ledger = ownLedger(ctx, [hauler(1, 5), ownTanker(2, 500, 1)])

    assert.equal(ledger.status, 'ok', 'the ship that holds 5 L of a 10 L leg completes it')
    assert.deepEqual(rowsOf(ledger, 0), [[1, 'ok', 90, 0], [2, 'ok', 395, 0]], 'the tanker passes 95 L before the burn, so the ship arrives with 100 L less 10 L and the tanker with 500 L less 95 L and its own 10 L')
    assert.deepEqual(ledger.legs[0].ships.map((row) => row.underway), [95, -95], 'what each ship took or gave under way')

    const none = ownLedger(ctx, [hauler(1, 5), ownTanker(2, 500, 0)])

    assert.deepEqual([none.status, rowsOf(none, 0)[0]], ['range', [1, 'dry', 0, 5]], 'with the status None nothing passes and the ship is 5 L short')

    const low = ownLedger(ctx, [hauler(1, 5), ownTanker(2, 60, 1)])

    assert.deepEqual(rowsOf(low, 0), [[1, 'ok', 45, 0], [2, 'ok', 0, 0]], 'a tanker with 60 L gives the 50 L above its minimum of 10 L, then burns its own 10 L')
  },
}

const subfleetModeChecks = {
  id: 'subfleet-mode',
  name: 'a tanker in Subfleet mode tops up only the ships that are not tankers in its own subfleet',
  run: (ctx) => {
    const ledger = ownLedger(ctx, [hauler(1, 5, { SubFleetID: 1 }), ownTanker(2, 500, 2, { SubFleetID: 1 }), hauler(3, 5, { SubFleetID: 2 })])

    assert.deepEqual([ledger.status, ...rowsOf(ledger, 0)], ['range', [1, 'ok', 90, 0], [2, 'ok', 395, 0], [3, 'dry', 0, 5]], 'the ship of its subfleet is served, the ship of the other subfleet runs dry 5 L short')
  },
}

const tankersModeChecks = {
  id: 'tankers-mode',
  name: 'a tanker in Fleet Tankers mode tops up the other tankers of the fleet only',
  run: (ctx) => {
    const ledger = ownLedger(ctx, [hauler(1, 5), ownTanker(2, 500, 3), ownTanker(4, 5, 0, { FuelCapacity: 100 })])

    assert.deepEqual([ledger.status, ...rowsOf(ledger, 0)], ['range', [1, 'dry', 0, 5], [2, 'ok', 395, 0], [4, 'ok', 90, 0]], 'the other tanker is served, the ship that is not a tanker runs dry 5 L short')
  },
}

const ownGateChecks = {
  id: 'own-gates',
  name: 'the gates of the transfer as the fleet sails: a fleet of status tankers alone, the race\'s underway rate, the class rate, the 20 HS limit of a low rate, one tanker for a ship each step',
  run: (ctx) => {
    const alone = ownLedger(ctx, [ownTanker(2, 500, 3), ownTanker(5, 5, 3, { FuelCapacity: 100 })])

    assert.deepEqual(rowsOf(alone, 0)[1], [5, 'dry', 0, 5], 'no transfer runs in a fleet whose every ship is a tanker with a refuel status')
    assert.deepEqual(rowsOf(ownLedger(ctx, [hauler(1, 5), ownTanker(2, 500, 1)], { underway: 0 }), 0)[0], [1, 'dry', 0, 5], 'an underway replenishment rate of 0 passes nothing')
    assert.deepEqual(rowsOf(ownLedger(ctx, [hauler(1, 5), ownTanker(2, 500, 1)], { rate: 50, underway: 0.5 }), 0), [[1, 'ok', 20, 0], [2, 'ok', 465, 0]], 'a class rate of 50 L/h at half the rate under way passes 25 L in the hour')
    assert.deepEqual(rowsOf(ownLedger(ctx, [hauler(1, 5, { Size: 25, EnginePower: 25, UndamagedEnginePower: 25 }), ownTanker(2, 500, 1)], { rate: 15000 }), 0)[0], [1, 'dry', 0, 7.5], 'a rate under 20,000 L/h does not serve a ship of 25 HS (its engines sized to keep 1,000 km/s, so it burns 12.5 L)')
    assert.deepEqual(rowsOf(ownLedger(ctx, [hauler(1, 5, { Size: 20 }), ownTanker(2, 500, 1)], { rate: 15000 }), 0)[0], [1, 'ok', 90, 0], 'it serves a ship of 20 HS')
    assert.deepEqual(rowsOf(ownLedger(ctx, [hauler(1, 5), ownTanker(2, 500, 1), ownTanker(3, 500, 1)], { rate: 50 }), 0), [[1, 'ok', 45, 0], [2, 'ok', 440, 0], [3, 'ok', 490, 0]], 'two tankers of 50 L/h: the first gives 50 L and the second none, as a ship takes from one tanker a step')
  },
}

const ownUnknownChecks = {
  id: 'own-unknown',
  name: 'a transfer the save does not decide leaves the run not known, never dry and never fed',
  run: (ctx) => {
    assert.equal(ownLedger(ctx, [hauler(1, 5), ownTanker(2, 500, null)]).status, 'unknown', 'a tanker whose refuel status is not in the save')
    assert.equal(ownLedger(ctx, [hauler(1, 5, { SubFleetID: null }), ownTanker(2, 500, 2, { SubFleetID: 1 })]).status, 'unknown', 'a ship whose subfleet is not in the save beside a tanker in Subfleet mode')
    assert.equal(ownLedger(ctx, [hauler(1, 5), ownTanker(2, 500, 1)], { underway: null }).status, 'unknown', 'the underway replenishment rate not in the save')
    assert.equal(ledgerOf(ctx, { ships: [hauler(1, 5), ownTanker(2, 500, 1)], legs: [KM], stops: [HERE, FAR], sites: null }).status, 'unknown', 'the transfer systems of the tanker not read')
    assert.equal(ledgerOf(ctx, { ships: [hauler(1, 5), ownTanker(2, 500, 1)], legs: [KM], stops: [HERE, FAR], sites: sitesOf() }).status, 'unknown', 'a tanker with a refuel status whose fleet the sites do not list')
  },
}

const PURE_CHECKS = [serviceStopChecks, fleetStopChecks, candidateChecks, insertChecks, fleetModeChecks, subfleetModeChecks, tankersModeChecks, ownGateChecks, ownUnknownChecks]

/* eslint-disable no-template-curly-in-string */
const PURE_FAULTS = [
  { name: 'every stop is a refuelling stop, the fleet\'s own place included', change: swap(' && stops[index].service !== false', ''), fails: ['service-stops'] },
  { name: 'a tanker fleet taken as a stop is looked for by position alone', change: swap('isNumber(stop.FleetID) ? fleet.FleetID === stop.FleetID : ', ''), fails: ['fleet-stop'] },
  { name: 'the fuel sites are not held to the reach of the fuel aboard', change: swap('isNumber(km) && km <= reach ?', 'isNumber(km) ?'), fails: ['candidates'] },
  { name: 'the fuel sites in the order of their IDs, not of their distance', change: swap('.sort((a, b) => a.km - b.km || ', '.sort((a, b) => '), fails: ['candidates'] },
  { name: 'a site that cannot serve is offered', change: swap("if (!part || part.permission !== 'allowed' || !(part.received > 0)) {", 'if (!part) {'), fails: ['candidates'] },
  { name: 'the sites of every system are offered, not those the leg crosses', change: swap('sites.colonies.filter((colony) => crossed.has(colony.SystemID))', 'sites.colonies'), fails: ['candidates'] },
  { name: 'the tankers of every refuel mode pooled for every ship of the fleet', change: swap('takesFrom(donor, status, other.ship) }))', 'REFUEL_MODES.some((mode) => takesFrom(donor, mode, other.ship) === true) ? true : takesFrom(donor, status, other.ship) }))'), fails: ['subfleet-mode', 'tankers-mode'] },
  { name: 'a tanker gives down past its class minimum', change: swap('Math.floor(now.get(id)) - donor.minimum)', 'Math.floor(now.get(id)))'), fails: ['fleet-mode'] },
  { name: 'the race\'s underway replenishment rate left out', change: swap('donor.rate * own.rate * span', 'donor.rate * span'), fails: ['own-gates'] },
  { name: 'a fleet of status tankers alone transfers', change: swap("} else if (!holders.includes(false)) {\n    return none(holders.includes(null) ? ['whether every ship of the fleet is a tanker with a refuel status'] : [])\n  } else if", '} else if'), fails: ['own-gates'] },
  { name: 'a ship takes from every tanker each step', change: swap('budget > 0 && !served.has(recipient.id) && room > 0', 'budget > 0 && room > 0'), fails: ['own-gates'] },
  { name: 'a refuel status not in the save read as None', change: swap('holders[at] === false ||', 'holders[at] !== true ||'), fails: ['own-unknown'] },
  { name: 'a tanker with a refuel status missing from the sites read as giving nothing', change: swap('holders[at] === false || (gates', 'holders[at] === false || row === null || (gates'), fails: ['own-unknown'] },
]
/* eslint-enable no-template-curly-in-string */

// ---------- the planted copy of the save ----------

const SAVE = FIXTURE.file
const GAME = FIXTURE.gameId
const RACE = FIXTURE.raceId
// The ids the copy gains, far above the save's own.
const IDS = { population: 990100, fleet: 990200, ship: 990300 }
// The class of the cargo ships (C125K Rahanas) and of the tanker (L19M Dram) the planted fleets are made of, and the ship and colony rows they are cloned from.
const CARGO_SHIP = 196088
const TANKER_SHIP = 195870
const COLONY_ROW = 48980
const SPACEPORT = 33
// The fuel of the planted ships as a share of what their legs take, so that each run is the case it is planted for.
let FOLDER = null
let WORLD = null

const pick = (bodies, share, taken) => {
  const far = bodies[bodies.length - 1].r
  const found = bodies.filter((body) => !taken.has(body.SystemBodyID)).sort((a, b) => Math.abs(a.r - share * far) - Math.abs(b.r - share * far))[0]

  taken.add(found.SystemBodyID)

  return found
}

const clone = (db, table, key, from, changes) => {
  const temp = `temp_${table}`

  db.run(`create temp table ${temp} as select * from ${table} where ${key} = ${from}`)
  db.run(`update ${temp} set ${Object.entries(changes).map(([column, value]) => `${column} = ${typeof value === 'string' ? `'${value.replace(/'/g, "''")}'` : value === null ? 'null' : value}`).join(', ')}`)
  db.run(`insert into ${table} select * from ${temp}`)
  db.run(`drop table ${temp}`)
}

// The copy: in a system the race knows and holds nothing in (S), colonies on bodies chosen by their distance from the star, where the cargo fleets stand: A (a spaceport, no stock), B, C1, C4 (a spaceport and stock), C5 (stock, no spaceport) and the destination T (neither); fleet F1 of one cargo ship for the cycle F1, A, B, F1, with the fuel for the first two legs and half the third; fleet F2 of one cargo ship with six tenths of the fuel to T, which runs dry. In a second empty system (S2), colony T2 and fleets F3 (a cargo ship with 1 L aboard and a tanker in Fleet mode) and F4 (the same, the tanker's status None).
const plant = () => {
  FOLDER = fs.mkdtempSync(path.join(os.tmpdir(), 'ae-route-fuel-'))

  const file = path.join(FOLDER, 'world.db')

  fs.copyFileSync(path.join(root, SAVE), file)

  const db = new Database(file)
  const empty = db.query(`select r.SystemID from FCT_RaceSysSurvey r where r.GameID = ${GAME} and r.RaceID = ${RACE} and not exists (select 1 from FCT_Population p where p.SystemID = r.SystemID and p.GameID = ${GAME}) and not exists (select 1 from FCT_Fleet f where f.SystemID = r.SystemID and f.GameID = ${GAME}) and (select count(*) from FCT_SystemBody b where b.SystemID = r.SystemID and b.Xcor * b.Xcor + b.Ycor * b.Ycor > 0) >= 40 order by r.SystemID limit 2`).all()

  if (empty.length < 2) {
    throw new HarnessError('the save holds no two systems the race knows and holds nothing in')
  }

  const [S, S2] = empty.map((row) => row.SystemID)
  const bodiesOf = (system) => db.query(`select SystemBodyID, Xcor, Ycor, sqrt(Xcor * Xcor + Ycor * Ycor) as r from FCT_SystemBody where SystemID = ${system} and Xcor * Xcor + Ycor * Ycor > 0 order by r`).all()
  const bodies = bodiesOf(S)
  const taken = new Set()
  const T = bodies[bodies.length - 1]
  taken.add(T.SystemBodyID)
  const chosen = { C1: pick(bodies, 0.15, taken), A: pick(bodies, 0.3, taken), B: pick(bodies, 0.45, taken), C5: pick(bodies, 0.5, taken), C4: pick(bodies, 0.8, taken), T }
  const T2 = bodiesOf(S2).slice(-1)[0]
  const colonies = { ...Object.fromEntries(Object.entries(chosen).map(([name, body], index) => [name, { id: IDS.population + index, name: `Planted ${name}`, body, system: S }])), T2: { id: IDS.population + 10, name: 'Planted T2', body: T2, system: S2 } }
  const STOCK = { A: 0, B: 5000000, C1: 5000000, C4: 5000000, C5: 5000000, T: 0, T2: 0 }
  const PORT = { A: 1, B: 1, C1: 1, C4: 1, C5: 0, T: 0, T2: 0 }

  Object.entries(colonies).forEach(([name, colony]) => {
    clone(db, 'FCT_Population', 'PopulationID', COLONY_ROW, { PopulationID: colony.id, PopName: colony.name, SystemID: colony.system, SystemBodyID: colony.body.SystemBodyID, FuelStockpile: STOCK[name], Capital: 0 })

    if (PORT[name]) {
      db.run(`insert into FCT_PopulationInstallations (GameID, PopID, PlanetaryInstallationID, Amount) values (${GAME}, ${colony.id}, ${SPACEPORT}, 1)`)
    }
  })

  const [cargoClass] = db.query(`select c.EnginePower, c.FuelEfficiency, c.MaxSpeed, c.FuelCapacity from FCT_ShipClass c join FCT_Ship s on s.ShipClassID = c.ShipClassID where s.ShipID = ${CARGO_SHIP}`).all()
  const [tankerClass] = db.query(`select c.EnginePower, c.FuelEfficiency, c.MaxSpeed, c.FuelCapacity, c.MinimumFuel from FCT_ShipClass c join FCT_Ship s on s.ShipClassID = c.ShipClassID where s.ShipID = ${TANKER_SHIP}`).all()
  const [{ cargoFleet }] = db.query(`select FleetID as cargoFleet from FCT_Ship where ShipID = ${CARGO_SHIP}`).all()
  const [{ GameTime }] = db.query(`select GameTime from FCT_Game where GameID = ${GAME}`).all()
  // Litres a kilometre of the cargo ship at its full speed (the fleet's speed, which the tanker outruns).
  const perKm = (cargoClass.EnginePower * cargoClass.FuelEfficiency) / (cargoClass.MaxSpeed * 3600)
  const distance = (a, b) => Math.hypot(a.Xcor - b.Xcor, a.Ycor - b.Ycor)
  const origin = { Xcor: 0, Ycor: 0 }
  const legs1 = [distance(origin, chosen.A), distance(chosen.A, chosen.B), distance(chosen.B, origin)]
  const fuel = { F1: perKm * (legs1[0] + legs1[1] + 0.5 * legs1[2]), F2: perKm * 0.6 * T.r, F3: 1, F4: 1 }
  const fleets = { F1: S, F2: S, F3: S2, F4: S2 }

  Object.entries(fleets).forEach(([name, system], index) => {
    const FleetID = IDS.fleet + index

    clone(db, 'FCT_Fleet', 'FleetID', cargoFleet, { FleetID, FleetName: `Planted ${name}`, SystemID: system, Xcor: 0, Ycor: 0, OrbitBodyID: 0, Speed: cargoClass.MaxSpeed, UseMaximumSpeed: 1, LastMoveTime: 0 })
    clone(db, 'FCT_Ship', 'ShipID', CARGO_SHIP, { ShipID: IDS.ship + index * 2, FleetID, ShipName: `Planted ${name} cargo`, Fuel: fuel[name], OverhaulFactor: 1, RefuelStatus: 0, SubFleetID: 0 })

    if (name === 'F3' || name === 'F4') {
      clone(db, 'FCT_Ship', 'ShipID', TANKER_SHIP, { ShipID: IDS.ship + index * 2 + 1, FleetID, ShipName: `Planted ${name} tanker`, Fuel: tankerClass.FuelCapacity, OverhaulFactor: 1, RefuelStatus: name === 'F3' ? 1 : 0, SubFleetID: 0 })
    }
  })

  db.close()

  WORLD = { file, S, S2, colonies, chosen, T2, perKm, cargoClass, tankerClass, fuel, gameTime: GameTime, fleetIds: Object.fromEntries(Object.keys(fleets).map((name, index) => [name, IDS.fleet + index])), shipIds: Object.fromEntries(Object.keys(fleets).map((name, index) => [name, IDS.ship + index * 2])), legs1 }

  return WORLD
}

const world = () => WORLD || plant()

const cleanUp = () => {
  if (FOLDER) {
    fs.rmSync(FOLDER, { recursive: true, force: true })
    FOLDER = null
    WORLD = null
  }
}

// ---------- the page, in-process ----------

const PAGE_FILES = { routes: 'src/renderer/pages/routes.vue', panel: 'src/renderer/components/routes/RouteFuel.vue', ledger: 'src/renderer/utilities/fuel-ledger.js', profile: 'src/renderer/utilities/fleet-profile.js' }
const LOAD_STATE = 'export default (labels) => ({ computed: { inputLabels: () => labels } })'
const STORE = { getters: {}, state: {}, dispatch: async () => {} }
const READS = ['systems', 'jumpPoints', 'colonies', 'fleets', 'classes', 'lagrangePoints', 'systemDust', 'formulaVersion']
// The reserve reader's report once the records are read and hold no reserve.
const NO_RESERVES = { ready: true, loading: false, failed: false, error: '', retry: () => {}, reader: { colony: () => null, ship: () => null } }

const textOf = (node) => (typeof node === 'string' ? node : !node || typeof node !== 'object' ? '' : Array.isArray(node) ? node.map(textOf).join('') : textOf(node.children))
const litresIn = (text) => Number(String(text).replace(/[^0-9.-]/g, ''))

// The page over the copy: the page's reads run against it through a read-only connection whose every statement is kept, then the stops, the cycle and the route's fleet set as a link would set them.
const pageOf = async (texts, { stops, cycle, fleet }) => {
  const W = world()
  const db = new Database(W.file, { readonly: true })
  const statements = []
  const database = { query: async (sql) => { statements.push(sql); return [db.query(sql).all()] } }
  const sources = { 'pages/routes': texts.routes, 'utilities/fuel-ledger': texts.ledger, 'utilities/fleet-profile': texts.profile }
  const page = await loadPage('pages/routes', { sources, modules: { 'mixins/load-state': LOAD_STATE } })
  const vm = instantiate(page, { $store: STORE, database, GameID: GAME, RaceID: RACE, nested: true, boundary, data: { loadErrors: {}, positionRead: null, useLagrange: false, order: 'km', stopKeys: stops, cycle, routeFleet: `fleet:${fleet}`, fuelReserveRead: NO_RESERVES } })

  for (const name of READS) {
    await vm.runAsync(name)
  }

  await vm.runAsync('routeFleetShips')
  await vm.runAsync('fuelSites')

  const errors = Object.entries(vm.loadErrors).filter(([, error]) => error !== null && error !== undefined)

  if (errors.length) {
    db.close()
    throw new HarnessError(`the page's reads failed over the copy: ${errors.map(([key, error]) => `${key}: ${error}`).join('; ')}`)
  }

  return { vm, db, statements }
}

// The fuel panel as the page draws it: RouteFuel.vue rendered with the view the page gives it, and the page's own binding of the panel's Insert.
const panelOf = (texts, vm) => {
  const view = vm.routeFuelView
  const emitted = []
  const { tree } = renderTree(texts.panel, { view, $emit: (...args) => emitted.push(args) })
  const nodes = treeOf(tree)
  // The page's own element of the panel, drawn alone over the page: the rest of the page reads the app around it (the theme, the appearance), which the in-process page does not have.
  const element = (texts.routes.match(/^\s*<route-fuel\b[^\n]*$/m) || [''])[0].trim()
  const host = treeOf(renderTree(`<template><div>${element}</div></template>`, vm).tree).find((node) => node.tag === 'route-fuel')

  return { view, nodes, emitted, host, find: (name) => nodes.filter((node) => name in attrsOf(node)) }
}

const partsOf = (panel) => panel.find('data-fuel-part').map((node) => ({ stop: Number(attrsOf(panel.nodes.find((one) => 'data-fuel-stop' in attrsOf(one) && treeOf(one).includes(node)))['data-fuel-stop']), key: attrsOf(node)['data-fuel-part'], permission: attrsOf(node)['data-fuel-permission'], reason: attrsOf(node)['data-fuel-reason'], received: (treeOf(node).find((one) => attrsOf(one)['data-fuel-figure'] === 'received') || null) }))

// What the save says of the sites of the dry leg F2 to T, from SQL over the copy: the race's colonies in S with a refuelling point and stock above 0 (no reserve is kept), within the reach of the fuel of F2's cargo ship, nearest first, and the race's fleets in S that hold a ship of a tanker class (none is planted there, so every candidate is a colony).
const candidateOracle = (db) => {
  const W = world()
  const reach = W.fuel.F2 / W.perKm
  const rows = db.query(`select p.PopulationID, b.Xcor, b.Ycor, p.FuelStockpile, (select coalesce(sum(i.MassRefuelling * a.Amount), 0) from FCT_PopulationInstallations a join DIM_PlanetaryInstallation i on i.PlanetaryInstallationID = a.PlanetaryInstallationID where a.PopID = p.PopulationID and a.GameID = p.GameID) as Points from FCT_Population p join FCT_SystemBody b on b.SystemBodyID = p.SystemBodyID where p.GameID = ${GAME} and p.RaceID = ${RACE} and p.SystemID = ${W.S}`).all()
  const tankers = db.query(`select count(*) as n from FCT_Ship s join FCT_ShipClass c on c.ShipClassID = s.ShipClassID join FCT_Fleet f on f.FleetID = s.FleetID where f.GameID = ${GAME} and f.RaceID = ${RACE} and f.SystemID = ${W.S} and c.FuelTanker = 1`).get()

  if (tankers.n !== 0) {
    throw new HarnessError('a tanker stands in the planted system, which the oracle does not cover')
  }

  return rows.filter((row) => row.Points > 0 && row.FuelStockpile > 0).map((row) => ({ key: `colony:${row.PopulationID}`, km: Math.hypot(row.Xcor, row.Ycor) })).filter((row) => row.km <= reach).sort((a, b) => a.km - b.km)
}

const statementsAreReads = (statements) => assert.deepEqual(statements.filter((sql) => !/^\s*(select|with|pragma)\b/i.test(sql)), [], 'every statement the page sends is a read')

const pageCycleChecks = {
  id: 'page-cycle',
  name: 'Route Finder, the cycle of a fleet, a colony with no stock and a colony with stock: the panel rejects the first colony for its stock and fills at the second, as the copy\'s rows give',
  run: async ({ texts }) => {
    const W = world()
    const { vm, db, statements } = await pageOf(texts, { stops: [`fleet:${W.fleetIds.F1}`, `colony:${W.colonies.A.id}`, `colony:${W.colonies.B.id}`], cycle: true, fleet: W.fleetIds.F1 })

    try {
      const panel = panelOf(texts, vm)
      const parts = partsOf(panel)
      const [status] = panel.find('data-fuel-status')
      const arrival = W.fuel.F1 - W.perKm * (W.legs1[0] + W.legs1[1])
      const filled = parts.find((part) => part.stop === 2 && part.permission === 'allowed')

      assert.equal(attrsOf(status)['data-fuel-status'], 'ok', 'the run completes with the fill at the second colony')
      assert.deepEqual(parts.filter((part) => part.permission !== 'allowed').map((part) => [part.stop, part.key, part.reason]), [[1, `1-colony:${W.colonies.A.id}`, 'stock-empty']], 'only the colony with no stock is rejected, for its stock; the fleet is no refuelling stop')
      assert.ok(filled && filled.key === `2-colony:${W.colonies.B.id}`, 'the second colony serves')
      assert.equal(Math.abs(litresIn(textOf(filled.received)) - (W.cargoClass.FuelCapacity - arrival)) <= 1, true, `the fill is the tank less the fuel left after two legs: ${textOf(filled.received)} against ${W.cargoClass.FuelCapacity - arrival}`)
      statementsAreReads(statements)
    } finally {
      db.close()
    }
  },
}

const pageCandidateChecks = {
  id: 'page-candidates',
  name: 'Route Finder, a leg that runs dry: the fuel sites on the way equal the copy\'s colonies with a refuelling point and stock that the fuel aboard reaches, nearest first',
  run: async ({ texts }) => {
    const W = world()
    const { vm, db, statements } = await pageOf(texts, { stops: [`fleet:${W.fleetIds.F2}`, `colony:${W.colonies.T.id}`], cycle: false, fleet: W.fleetIds.F2 })

    try {
      const panel = panelOf(texts, vm)
      const [status] = panel.find('data-fuel-status')
      const expected = candidateOracle(db)

      assert.equal(attrsOf(status)['data-fuel-status'], 'range', 'the leg runs dry')
      assert.ok(expected.length >= 2, `the copy offers at least two sites: ${expected.length}`)
      assert.deepEqual(panel.find('data-fuel-site').map((node) => attrsOf(node)['data-fuel-site']), expected.map((row) => row.key), 'the sites and their order')
      statementsAreReads(statements)
    } finally {
      db.close()
    }
  },
}

const pageInsertChecks = {
  id: 'page-insert',
  name: 'Route Finder, Insert on the nearest fuel site: the stops gain it before the end of the dry leg and the next ledger reads it as a refuelling stop',
  run: async ({ texts }) => {
    const W = world()
    const { vm, db, statements } = await pageOf(texts, { stops: [`fleet:${W.fleetIds.F2}`, `colony:${W.colonies.T.id}`], cycle: false, fleet: W.fleetIds.F2 })

    try {
      const panel = panelOf(texts, vm)
      const [nearest] = candidateOracle(db)
      const [button] = panel.find('data-fuel-insert')

      assert.ok(button && panel.host && panel.host.data.on && typeof panel.host.data.on.insert === 'function', 'the panel offers Insert and the page binds it')
      button.data.on.click()
      assert.equal(panel.emitted.length, 1, 'Insert emits the site')
      panel.host.data.on.insert(...panel.emitted[0].slice(1))
      assert.deepEqual(vm.stopKeys, [`fleet:${W.fleetIds.F2}`, nearest.key, `colony:${W.colonies.T.id}`], 'the site stands before the end of the dry leg')

      const after = partsOf(panelOf(texts, vm))
      const served = after.find((part) => part.stop === 1)
      const arrival = W.fuel.F2 - W.perKm * nearest.km

      assert.deepEqual(served && [served.key, served.permission], [`1-${nearest.key}`, 'allowed'], 'the next ledger reads the new stop as a refuelling stop that serves')
      assert.equal(Math.abs(litresIn(textOf(served.received)) - (W.cargoClass.FuelCapacity - arrival)) <= 1, true, `it fills the tank: ${textOf(served.received)} against ${W.cargoClass.FuelCapacity - arrival}`)
      statementsAreReads(statements)
    } finally {
      db.close()
    }
  },
}

const pageTankerChecks = {
  id: 'page-fleet-tanker',
  name: 'Route Finder, a planted tanker in Fleet mode sailing with a cargo ship that holds 1 L: the leg that runs dry without it completes, the litres of the two ships adding up',
  run: async ({ texts }) => {
    const W = world()
    const run = async (name) => {
      const { vm, db, statements } = await pageOf(texts, { stops: [`fleet:${W.fleetIds[name]}`, `colony:${W.colonies.T2.id}`], cycle: false, fleet: W.fleetIds[name] })

      try {
        statementsAreReads(statements)

        return { panel: panelOf(texts, vm), ledger: vm.routeFuel }
      } finally {
        db.close()
      }
    }
    const withTanker = await run('F3')
    const without = await run('F4')
    const statusOf = (panel) => attrsOf(panel.find('data-fuel-status')[0])['data-fuel-status']

    assert.equal(statusOf(without.panel), 'range', 'with the tanker\'s status None the cargo ship runs dry')
    assert.equal(statusOf(withTanker.panel), 'ok', 'with the tanker in Fleet mode the leg completes')

    const km = Math.hypot(W.T2.Xcor, W.T2.Ycor)
    const cargoLitres = W.perKm * km
    const tankerLitres = (W.tankerClass.EnginePower * (W.cargoClass.MaxSpeed / W.tankerClass.MaxSpeed) * W.tankerClass.FuelEfficiency * km) / (W.cargoClass.MaxSpeed * 3600)
    const cells = withTanker.panel.find('data-fuel-ship').map((row) => [Number(attrsOf(row)['data-fuel-ship']), litresIn(textOf(treeOf(row).find((one) => attrsOf(one)['data-fuel-value'] === 'arrival')))])
    const cargo = cells.find(([id]) => id === W.shipIds.F3)
    const tankerRow = cells.find(([id]) => id === W.shipIds.F3 + 1)

    assert.ok(cargo && tankerRow, 'both ships are listed')
    assert.equal(cargo[1] >= W.cargoClass.FuelCapacity - cargoLitres - 1 && cargo[1] <= W.cargoClass.FuelCapacity + 1, true, `the cargo ship is kept topped up: ${cargo[1]} within a leg's burn of ${W.cargoClass.FuelCapacity}`)
    assert.equal(Math.abs(cargo[1] + tankerRow[1] - (W.fuel.F3 + W.tankerClass.FuelCapacity - cargoLitres - tankerLitres)) <= 2, true, `the fuel of the two ships on arrival is what they left with less what both burn: ${cargo[1] + tankerRow[1]} against ${W.fuel.F3 + W.tankerClass.FuelCapacity - cargoLitres - tankerLitres}`)
  },
}

const pageTankerStopChecks = {
  id: 'page-tanker-stop',
  name: 'Route Finder, a stationary tanker fleet as a stop: the refuelling there is a lower bound, and the travel time\'s note and the panel both say "at least"',
  run: async ({ texts }) => {
    const W = world()
    const { vm, db, statements } = await pageOf(texts, { stops: [`fleet:${W.fleetIds.F3}`, `fleet:${W.fleetIds.F4}`], cycle: true, fleet: W.fleetIds.F3 })

    try {
      const ledger = vm.routeFuel
      const panel = panelOf(texts, vm)
      const refuel = vm.timeNote(vm.plan).find((piece) => piece.part === 'refuel')
      const shown = textOf(panel.find('data-fuel-hours-value')[0])

      assert.deepEqual([ledger.status, ledger.stops[1].permission, ledger.stops[1].bound], ['ok', 'allowed', 'at-least'], 'the tanker fleet serves, and its hours are a lower bound')
      assert.ok(refuel, 'the travel time\'s note gives the refuelling')
      assert.equal(refuel.text.startsWith('at least '), true, `the note's refuelling is a lower bound: ${refuel.text}`)
      assert.equal(refuel.text, shown, `the note and the panel give the same hours: ${refuel.text} against ${shown}`)
      statementsAreReads(statements)
    } finally {
      db.close()
    }
  },
}

const PAGE_CHECKS = [pageCycleChecks, pageCandidateChecks, pageInsertChecks, pageTankerChecks, pageTankerStopChecks]

const PAGE_FAULTS = [
  { name: 'every stop of the route is a refuelling stop', file: 'routes', change: swap('service: colony !== null || fleet !== null }', 'service: true }'), fails: ['page-cycle'] },
  { name: 'Insert puts the site before the start of the dry leg', file: 'routes', change: swap('this.stopKeys.length : leg.to.stopIndex', 'this.stopKeys.length : leg.from.stopIndex'), fails: ['page-insert'] },
  { name: 'the refuel status of the ships not read', file: 'profile', change: swap("'RefuelPriority', 'RefuelStatus', 'SubFleetID',", "'RefuelPriority', 'SubFleetID',"), fails: ['page-fleet-tanker'] },
  { name: 'the panel draws the sites by name, not as the ledger orders them', file: 'routes', change: swap('rows: found.sites.map((site) =>', 'rows: [...found.sites].sort((a, b) => a.name.localeCompare(b.name)).map((site) =>'), fails: ['page-candidates'] },
  { name: 'the travel time\'s note drops the lower bound of the refuelling', file: 'routes', change: swap("groups.push([{ text: this.routeFuelHours, part: 'refuel' }", "groups.push([{ text: this.span(this.routeFuel.hours * 3600), part: 'refuel' }"), fails: ['page-tanker-stop'] },
]

// ---------- the run ----------

let checks = 0
let failures = 0

const report = (name, ok, detail = '') => {
  checks++

  if (!ok) {
    failures++
  }

  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${ok ? '' : `\n         ${detail || 'false'}`}`)
}

const reportFault = (fault, results) => {
  report(`fault caught: ${fault.name}`, caughtAll(results, { name: fault.name }), notCaught(results))

  if (DETAIL) {
    results.forEach((result) => console.log(`         ${result.id}: ${result.ok ? 'holds' : result.detail}`))
  }
}

const moduleResults = async (change, ids) => {
  const sources = change ? { [MODULE]: change(fs.readFileSync(path.join(root, PAGE_FILES.ledger), 'utf8')) } : {}
  const loaded = await loadUtilities([MODULE, 'fleet-profile'], { sources })
  const mod = subjectModule(loaded[MODULE], 'module')

  return await runChecks(PURE_CHECKS.filter(({ id }) => !ids || ids.includes(id)), { mod, fp: loaded['fleet-profile'] })
}

const pageResults = async (fault, ids) => {
  const texts = Object.fromEntries(Object.entries(PAGE_FILES).map(([key, file]) => [key, fs.readFileSync(path.join(root, file), 'utf8')]))

  if (fault) {
    texts[fault.file] = fault.change(texts[fault.file])
  }

  return await runChecks(PAGE_CHECKS.filter(({ id }) => !ids || ids.includes(id)), { texts })
}

const pureHead = async () => {
  const results = await moduleResults(null, null)

  judged(results, 'the module')
  results.forEach((result) => report(result.name, result.ok, result.detail))
}

const pureFault = (fault) => async () => {
  refusePlanting(fault.name)
  const results = await moduleResults(fault.change, fault.fails)

  judged(results, fault.name)
  reportFault(fault, results)
}

const pageHead = async () => {
  const results = await pageResults(null, null)

  judged(results, 'the page')
  results.forEach((result) => report(result.name, result.ok, result.detail))
}

const pageFault = (fault) => async () => {
  refusePlanting(fault.name)
  const results = await pageResults(fault, fault.fails)

  judged(results, fault.name)
  reportFault(fault, results)
}

const DEADLINES = { pure: 120, page: 300 }

const variantsOf = (mutating) => [
  { key: 'pure', name: 'the head: the ledger of a route over constructed ships and sites', head: true, heading: 'The fuel of a route (utilities/fuel-ledger.js)', deadline: DEADLINES.pure, run: pureHead },
  ...(mutating ? PURE_FAULTS.map((fault, index) => ({ key: `pure-fault:${index}`, name: `fault caught: ${fault.name}`, heading: '\nplanted faults of the ledger', deadline: DEADLINES.pure, run: pureFault(fault) })) : []),
  { key: 'page', name: 'the head: the fuel panel of Route Finder over a planted copy of the save', head: true, heading: '\nThe fuel panel of Route Finder (pages/routes.vue, components/routes/RouteFuel.vue, in-process over a planted copy)', deadline: DEADLINES.page, run: pageHead },
  ...(mutating ? PAGE_FAULTS.map((fault, index) => ({ key: `page-fault:${index}`, name: `fault caught: ${fault.name}`, heading: '\nplanted faults of the page', deadline: DEADLINES.page, run: pageFault(fault) })) : []),
]

const main = async () => {
  const totals = await runSuite({
    script: __filename,
    inputs: [SAVE],
    variants: variantsOf(mayMutate()),
    counts: () => ({ checks, failures }),
    close: async () => cleanUp(),
    control: null,
    setup: DEADLINES.page,
  })

  console.log(`\n${totals.checks - totals.failures} of ${totals.checks} checks passed`)
  process.exit(totals.harness.length ? 2 : totals.failures ? 1 : 0)
}

main().catch((error) => {
  console.error(error)
  cleanUp()
  process.exit(2)
})
