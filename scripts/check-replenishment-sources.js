/*
  Checks the ranking of replenishment sources (src/renderer/utilities/replenishment-sources.js) and the Replenishment view of Logistics that shows it (src/renderer/components/logistics/ReplenishmentSources.vue): for a chosen fleet and amount, the known sources ranked by travel plus transfer time, fuel and maintenance supplies judged apart, the reserve of a colony kept back once for every ship together, the sources nearer than the fastest one that cannot serve kept with their reason, and a moving source or an unvalidated rate stated as conditional.

  Run: bun scripts/check-replenishment-sources.js [--no-mutations] [--detail] [--only=<text>[|<text>...]] [--variants=<key>[,<key>...]]

  Two parts, each with a head and planted faults (scripts/lib/suite-runner.js):
  - `pure`: the ranking over constructed fleets, sources and routes, every expected figure worked by hand here from the rules (a ship of 100 L that burns 10 L each 3.6 M km at 1,000 km/s, a colony rate of 100 L an hour).
  - `page`: the panel loaded in-process (scripts/lib/page-loader.js) over a copy of the fixture save of scripts/lib/fixtures.js in which two colonies and a fleet are planted in a system the race knows and holds nothing in and the No Overhauls option is planted on (scripts/lib/option-specimens.js does not hold that switch, so the copy sets FCT_Game.NoOverhauls itself), its template drawn by scripts/lib/vue-render.js and set against SQL over the copy.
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
const MODULE = 'replenishment-sources'
const MODULE_FILE = 'src/renderer/utilities/replenishment-sources.js'

const swap = (from, to) => (text) => {
  const changed = text.replace(from, to)

  if (changed === text) {
    throw new HarnessError(`the planted change found nothing to change: ${String(from).slice(0, 80)}`)
  }

  return changed
}

// ---------- constructed fleets, sources and routes ----------

// A leg of 3.6 M km takes an hour at 1,000 km/s, and a ship of the base burns 10 L on it.
const KM = 3.6e6
const HOUR = 3600
const GAME_TIME = 1000
// The race's colony refuelling rate, small so that the hours of a fill show beside the travel.
const RATE = 100

const BASE_SHIP = { ShipID: 1, ShipName: 'Ship 1', FleetID: 5, FleetName: 'Convoy', ShipClassID: 1, ClassName: 'Freighter', Size: 20, ShuttleStrength: 0, DesignedShuttleStrength: 0, CurrentCrew: 100, ClassCrew: 100, CargoCapacity: 1000, ColonistCapacity: 200, NavalAdminCommandID: 10, MaxSpeed: 1000, EnginePower: 20, UndamagedEnginePower: 20, OverhaulFactor: 1, GradePoints: 100, CrewMorale: 1, SensorDelay: 0, FuelEfficiency: 0.5, FuelCapacity: 100, Fuel: 50, MaintenanceState: 0, MothershipID: 0, TractorTargetShipID: 0, TractorParentShipID: 0, TractorTargetShipyardID: 0, TowedSize: null, TowedTargetShipID: null, CarrierMothershipID: null, CarrierFleetID: null, ShuttleTechnology: 1.5, MilitaryEngines: 0, Drive: 0, AnyDrive: 0, FleetSpeed: 1000, UseMaximumSpeed: 1, RefuelPriority: 5, ClassRefuelPriority: 5, FuelTanker: 0, MinimumFuel: 0, RefuelStatus: 0, SubFleetID: 0, MaintSupplies: 100, CurrentMaintSupplies: 40, SupplyShip: 0, ResupplyPriority: 5, ClassResupplyPriority: 5 }
const ship = (id, changes = {}) => ({ ...BASE_SHIP, ShipID: id, ShipName: `Ship ${id}`, ...changes })
const FLEET = { FleetID: 5, FleetName: 'Convoy', SystemID: 1, Xcor: 0, Ycor: 0 }

const TANKER = { ShipID: 501, ShipName: 'Tanker', FleetID: 900, FleetName: 'Tanks', SystemID: 1, ShipClassID: 2, ClassName: 'Tanker class', Fuel: 5000000, FuelCapacity: 5000000, FuelTanker: 1, MinimumFuel: 100000, RefuellingRate: 450000, EnginePower: 100, Harvesters: 0, Size: 100, TransferSystems: 1, UndamagedTransfer: 1, Harvester: 0 }
const tankerFleet = (id, x, ships, changes = {}) => ({ FleetID: id, FleetName: `Depot ${id}`, SystemID: 1, OrbitBodyID: 0, Xcor: x, Ycor: 0, LastMoveTime: 0, FirstOrderStationary: 1, ships: ships.map((one) => ({ ...TANKER, ...one, FleetID: id })), ...changes })
const supplyShip = (id, changes = {}) => ({ ShipID: id, ShipName: `Supply ${id}`, FleetID: 0, SupplyShip: 1, CurrentMaintSupplies: 1000, MinimumSupplies: 100, Size: 100, ShuttleTechnology: 1.5, ShuttleStrength: 1, ...changes })
const supplyFleet = (id, x, ships, changes = {}) => ({ FleetID: id, FleetName: `Supply group ${id}`, SystemID: 1, SystemName: 'One', OrbitBodyID: 0, Xcor: x, Ycor: 0, LastMoveTime: 0, FirstOrderStationary: 1, ships: ships.map((one) => ({ ...one, FleetID: id })), ...changes })

// A colony as both reads give it: the fuel site (`loadFuelSites`) and the source (`loadReplenishmentSources`).
const colony = (id, x, changes = {}) => ({ PopulationID: id, PopName: `Colony ${id}`, SystemID: 1, SystemName: 'One', SystemBodyID: id * 10, Xcor: x, Ycor: 0, Population: 5, FuelStockpile: 1000, FuelProdStatus: 0, RefuellingPoints: 1, Refineries: 0, MaintenanceStockpile: 0, ShuttleCapacity: 0, MaintenanceFacilities: 0, AssignedModules: 0, ...changes })
const worldOf = (colonies = [], tankers = [], supplies = []) => ({
  sites: { gameTime: GAME_TIME, rates: { MaxRefuellingRate: RATE, UnderwayReplenishmentRate: 1 }, colonies, fleets: tankers },
  sources: { colonies, fleets: [...tankers.map((fleet) => ({ ...fleet, SystemName: 'One', ships: [] })), ...supplies] },
})
// The facts of a game whose planets do not move and whose fleets have no orders: every source is firm unless a check says otherwise.
const factsOf = (fleets = {}, clock = {}) => ({ clock: { gameTime: GAME_TIME, lastGrowthTime: GAME_TIME, orbitalMotion: 0, orbitalMovementInSubPulse: 0, ...clock }, fleets: { 5: { lastMoveTime: 0, following: false, orders: 0, anchor: 0 }, ...fleets }, waypoints: {}, wrecks: {}, lifepods: {}, salvos: {}, problems: [] })
const NO_RESERVES = { colony: () => null, ship: () => null, supplies: () => null }

// A runtime record as utilities/ship-runtime.js gives it, the part the ranking reads.
const runtimeOf = (entries) => new Map(entries.map(([id, clockMode, draw = null]) => [id, { ShipID: id, maintenance: { clockMode, clockReason: `clock ${clockMode}`, supplyDraw: { value: draw } } }]))

const rankOf = ({ mod }, { service = 'fuel', ships = [ship(1)], world, amount = null, jumpPoints = [], avoid = null, facts = factsOf(), reserves = NO_RESERVES, runtime = new Map() }) => mod.rankSources({ service, fleet: FLEET, ships, runtime, amount, sites: world.sites, sources: world.sources, jumpPoints, avoid, facts, reserves })

const close = (a, b) => typeof a === 'number' && Math.abs(a - b) <= 1e-6 * Math.max(1, Math.abs(b))
const near = (a, b, what) => assert.equal(close(a, b), true, `${what}: ${a} is not ${b}`)
const keysOf = (rows) => rows.map((row) => row.key)
const reasonsOf = (rows) => rows.map((row) => [row.key, row.reason])

const closerRejectedChecks = {
  id: 'closer-rejected',
  name: 'fuel: a closer colony that holds fuel and has no refuelling point is rejected for it, a closer one that can give only part ranks below a farther one that fills the fleet, and the need at a source is the amount asked for plus the trip\'s burn',
  run: (ctx) => {
    const world = worldOf([colony(1, KM, { RefuellingPoints: 0 }), colony(2, 2 * KM), colony(3, 0.5 * KM, { FuelStockpile: 10 })])
    const ranking = rankOf(ctx, { world })

    assert.equal(ranking.status, 'ok', 'the fleet can be planned')
    near(ranking.asked, 50, 'the fleet asks for what its tank lacks now: 100 L less 50 L')
    assert.deepEqual(keysOf(ranking.ranked), ['colony:2', 'colony:3'], 'the colony that fills the fleet first, the closer one that gives only part after it')
    assert.deepEqual(reasonsOf(ranking.nearby), [['colony:1', 'no-refuelling-point']], 'the colony nearer than the fastest one is rejected for its refuelling point')

    const [full, part] = ranking.ranked

    near(full.travelSeconds, 2 * HOUR, 'two legs of an hour')
    near(full.requested, 70, 'the need at the colony: 50 L asked for and 20 L burned on the way')
    near(full.received, 70, 'the colony fills the tank from the 30 L that arrive')
    near(full.transferHours, 0.7, '70 L at 100 L an hour')
    near(full.elapsedSeconds, 2.7 * HOUR, 'travel and transfer')
    near(full.residual, 930, 'the colony keeps 1,000 L less 70 L')
    assert.equal(full.fulfilment, 'full', 'the fill is whole')
    assert.deepEqual([part.fulfilment, part.received], ['partial', 10], 'the closer colony gives its 10 L')
    near(part.shortfall, 45, 'it leaves 50 L and 5 L burned, less 10 L, short')
  },
}

const slowerCloserChecks = {
  id: 'slower-closer',
  name: 'fuel: a closer stock-rich tanker fleet whose low rate takes longer ranks below a farther colony, the transfer hours of the tankers a lower bound',
  run: (ctx) => {
    const world = worldOf([colony(2, 2 * KM)], [tankerFleet(900, KM, [{ ShipID: 501, RefuellingRate: 10 }])])
    const ranking = rankOf(ctx, { world, facts: factsOf({ 900: { lastMoveTime: 0, following: false, orders: 0, anchor: 0 } }) })

    assert.deepEqual(keysOf(ranking.ranked), ['colony:2', 'fleet:900'], 'the farther colony first')

    const tanker = ranking.ranked[1]

    near(tanker.received, 60, 'the tanker fills the tank from the 40 L that arrive')
    near(tanker.transferHours, 6, '60 L at 10 L an hour')
    near(tanker.elapsedSeconds, 7 * HOUR, 'an hour of travel and six of transfer')
    assert.equal(tanker.bound, 'at-least', 'the tanker hours are a lower bound')
    assert.deepEqual(ranking.nearby, [], 'nothing nearer than the colony is rejected')
  },
}

const eligibilityChecks = {
  id: 'eligibility-apart',
  name: 'fuel and supplies are judged apart: a colony with fuel and supplies and no refuelling point serves supplies only where it supports the ship, a tanker fleet is no source of supplies and a supply fleet whose ship has no shuttle bay cannot give',
  run: (ctx) => {
    const colonies = [colony(1, KM, { FuelStockpile: 0, RefuellingPoints: 0, MaintenanceStockpile: 500 }), colony(2, 2 * KM, { RefuellingPoints: 0, MaintenanceStockpile: 500, MaintenanceFacilities: 1 })]
    const world = worldOf(colonies, [tankerFleet(900, 0.5 * KM, [{ ShipID: 501 }])], [supplyFleet(800, 0.25 * KM, [supplyShip(601, { ShuttleStrength: 0 })])])
    const runtime = runtimeOf([[1, 'reset']])
    const facts = factsOf({ 900: { lastMoveTime: 0, following: false, orders: 0, anchor: 0 }, 800: { lastMoveTime: 0, following: false, orders: 0, anchor: 0 } })
    const fuel = rankOf(ctx, { world, facts, runtime })
    const msp = rankOf(ctx, { world, facts, runtime, service: 'msp' })

    assert.deepEqual(keysOf(fuel.ranked), ['fleet:900'], 'fuel: only the tanker fleet serves')
    assert.deepEqual(reasonsOf(fuel.rejected), [['colony:2', 'no-refuelling-point']], 'fuel: the colony with fuel and no point is rejected; the one with neither fuel nor a point is no fuel source')
    assert.deepEqual(keysOf(msp.ranked), ['colony:2'], 'supplies: the colony with a maintenance facility serves')
    assert.deepEqual(reasonsOf(msp.rejected), [['fleet:800', 'no-supply-ship'], ['colony:1', 'no-resupply-support']], 'supplies: the supply fleet without a bay and the colony without support are rejected; the tanker fleet is no source of supplies')

    const served = msp.ranked[0]

    near(served.requested, 60, 'the store lacks 60 MSP and no upkeep is drawn on the way')
    near(served.transferHours, 4, '60 MSP at 10 an hour times the multiplier: the race\'s 1.5 for the colony\'s support')
    near(served.residual, 440, 'the colony keeps 500 MSP less 60')

    const small = ctx.mod.colonyResupply(colonies[0], [{ id: 7, name: 'Fighter', ship: ship(7, { Size: 10 }), want: 30 }], { reserve: 0 })

    assert.deepEqual([small.permission, small.received], ['allowed', 30], 'a craft of 10 hull spaces takes supplies at a colony with no support')
    near(small.hours, 2, '30 MSP at 10 an hour times 1.5')
  },
}

const reserveChecks = {
  id: 'reserve-once',
  name: 'the reserve of a colony is kept back once for every ship of the fleet together, for fuel and for supplies, and a reserve not read leaves the colony not known',
  run: (ctx) => {
    const ships = [ship(1), ship(2)]
    const world = worldOf([colony(1, KM, { FuelStockpile: 150, MaintenanceStockpile: 150, MaintenanceFacilities: 1 })])
    const reserves = { colony: () => 50, ship: () => null, supplies: () => 50 }
    const fuel = rankOf(ctx, { world, ships, reserves })
    const [row] = fuel.ranked

    assert.deepEqual(keysOf(fuel.ranked), ['colony:1'], 'the colony serves')
    near(row.received, 100, 'the two ships share the 100 L above the reserve of 50 L')
    near(row.residual, 0, 'the stock above the reserve is drawn out')
    assert.equal(row.fulfilment, 'partial', 'the two ships want 120 L')
    near(row.shortfall, 20, '100 L asked for and 20 L burned, less 100 L')

    const msp = rankOf(ctx, { world, ships, reserves, service: 'msp', runtime: runtimeOf([[1, 'reset'], [2, 'reset']]) })

    near(msp.ranked[0].received, 100, 'supplies: 60 MSP and 40 MSP from the 100 above the reserve')
    near(msp.ranked[0].reserve, 50, 'the reserve is the colony\'s, kept once')

    const unread = rankOf(ctx, { world, ships, reserves: null })

    assert.deepEqual(unread.rejected.map((one) => [one.key, one.permission, one.reason]), [['colony:1', 'unknown', 'reserve-unread']], 'with the records not read the colony is not known')
  },
}

const conditionalChecks = {
  id: 'conditional',
  name: 'a source that moves, or whose motion is not known, and every supply rate are conditional, and the fastest firm source is named apart',
  run: (ctx) => {
    const tankers = [tankerFleet(900, 0.5 * KM, [{ ShipID: 501 }]), tankerFleet(901, KM, [{ ShipID: 502 }]), tankerFleet(902, 2 * KM, [{ ShipID: 503 }])]
    const facts = factsOf({ 900: { lastMoveTime: 0, following: false, orders: 2, anchor: 0 }, 901: { lastMoveTime: 0, following: true, orders: 0, anchor: 0, group: 'moving' }, 902: { lastMoveTime: 0, following: false, orders: 0, anchor: 0 } }, { orbitalMotion: 1 })
    const ranking = rankOf(ctx, { world: worldOf([], tankers), facts })

    assert.deepEqual(ranking.ranked.map((row) => [row.key, row.conditions]), [['fleet:900', ['source-motion-unknown']], ['fleet:901', ['source-moves']], ['fleet:902', []]], 'a fleet with orders may move, a fleet following a moving body moves, an idle fleet does not')
    assert.equal(ranking.firstFirm.key, 'fleet:902', 'the fastest firm source is the idle fleet, behind two conditional ones')
    assert.equal(ranking.ranked[0].result.status, 'estimated', 'the time of a source that may move is an estimate')

    const msp = rankOf(ctx, { world: worldOf([colony(1, KM, { FuelStockpile: 0, MaintenanceStockpile: 500, MaintenanceFacilities: 1 })]), service: 'msp', runtime: runtimeOf([[1, 'reset']]) })

    assert.deepEqual(msp.ranked.map((row) => [row.key, row.conditions]), [['colony:1', ['unvalidated-rate']]], 'a colony that does not move gives supplies at a rate that is not validated')
    assert.equal(msp.firstFirm, null, 'no supply source is firm')
  },
}

const upkeepChecks = {
  id: 'no-overhauls',
  name: 'supplies: where the clock is reset (overhauls switched off) no upkeep is drawn on the way and the ships are named; where it follows its support the trip draws its share of the yearly draw; where it is not known the need is a lower bound',
  run: (ctx) => {
    const world = worldOf([colony(1, 2 * KM, { FuelStockpile: 0, MaintenanceStockpile: 500, MaintenanceFacilities: 1 })])
    const ruled = rankOf(ctx, { world, service: 'msp', runtime: runtimeOf([[1, 'reset']]) })

    assert.deepEqual(ruled.upkeepRuled, [{ name: 'Ship 1', reason: 'clock reset' }], 'the ship whose clock is reset draws no upkeep')
    near(ruled.ranked[0].requested, 60, 'the store\'s 60 MSP and nothing more')

    // 8,760 MSP a year is 1 MSP an hour, so the two hours of the trip draw 2 MSP.
    const drawn = rankOf(ctx, { world, service: 'msp', runtime: runtimeOf([[1, 'support', 8760]]) })

    assert.deepEqual(drawn.upkeepRuled, [], 'the upkeep applies')
    near(drawn.ranked[0].requested, 62, 'the store\'s 60 MSP and the 2 MSP drawn on the way')
    assert.deepEqual(drawn.ranked[0].conditions, ['unvalidated-rate'], 'the upkeep is known')

    const open = rankOf(ctx, { world, service: 'msp', runtime: runtimeOf([[1, 'unknown']]) })

    assert.deepEqual(open.ranked[0].conditions, ['unvalidated-rate', 'upkeep-unknown'], 'an upkeep that is not known makes the need a lower bound')
  },
}

// Systems 1 and 2 joined by an explored jump point 3.6 M km from the centre of system 1; system 3 joined to nothing.
const JUMPS = [{ WarpPointID: 10, SystemID: 1, WPLink: 11, Xcor: KM, Ycor: 0, JumpGateStrength: 1, Explored: 1, MilitaryRestricted: 0 }, { WarpPointID: 11, SystemID: 2, WPLink: 10, Xcor: 0, Ycor: 0, JumpGateStrength: 1, Explored: 1, MilitaryRestricted: 0 }]
const BAR_TWO = { active: true, details: { 2: { reason: 'danger', assumed: false, option: 'avoidDanger', basis: 'observed' } }, names: { 2: 'Two' }, assumed: 0, canEnter: (systemId) => systemId !== 2 }

const routeChecks = {
  id: 'route-gates',
  name: 'a source the avoid settings cut off, one beyond the fuel aboard and one no explored route reaches are rejected with the reason, and the first ranks once the settings are off',
  run: (ctx) => {
    const world = worldOf([colony(1, KM, { SystemID: 2 }), colony(2, 10 * KM), colony(3, KM, { SystemID: 3 })])
    const barred = rankOf(ctx, { world, jumpPoints: JUMPS, avoid: BAR_TWO })

    assert.deepEqual(barred.rejected.map((row) => [row.key, row.reason]), [['colony:1', 'cut-off'], ['colony:2', 'out-of-range'], ['colony:3', 'no-route']], 'nearest first, the unreached last')
    assert.equal(barred.rejected[2].gap.status, 'unlearnt')
    const broken = rankOf(ctx, { world, jumpPoints: JUMPS.slice(0, 1) }).rejected.find((row) => row.key === 'colony:1')

    assert.deepEqual([broken.reason, broken.gap.status, broken.km], ['route-unavailable', 'unavailable', null])
    assert.deepEqual(barred.rejected[0].cutOff.map((entry) => entry.SystemID), [2], 'the barred system is named')
    near(barred.rejected[0].km, 2 * KM, 'the distance of the route the settings bar')
    assert.deepEqual(barred.rejected[1].dry, ['Ship 1'], 'the ship that runs dry is named')

    const open = rankOf(ctx, { world, jumpPoints: JUMPS })

    assert.deepEqual([keysOf(open.ranked), open.ranked[0].jumps], [['colony:1'], 1], 'with the settings off the colony beyond the jump ranks')
    near(open.ranked[0].km, 2 * KM, 'to the jump point and on to the colony')
  },
}

const amountChecks = {
  id: 'amount',
  name: 'an amount below what the ships lack is spread over them in proportion to what each lacks, and an amount above the fleet\'s room is held to the room at the source, the part beyond it named once and short at no source',
  run: (ctx) => {
    const world = worldOf([colony(2, 2 * KM)])
    const below = rankOf(ctx, { world, ships: [ship(1), ship(2, { Fuel: 80 })], amount: 20 })
    const [row] = below.ranked

    // Ship 1 arrives with 30 L and ship 2 with 60 L: they lack 70 L and 40 L. The need is the 20 L asked for and the 40 L burned, 60 L of the 110 L they lack.
    near(row.requested, 60, 'the 20 L asked for and 20 L burned by each ship')
    near(row.received, 60, 'the ships take the need and no more')
    near(row.perShip.get(1), 60 * 70 / 110, 'ship 1 takes its share of the need: what it lacks over what both lack')
    near(row.perShip.get(2), 60 * 40 / 110, 'ship 2 takes its share')
    near(row.residual, 940, 'the colony keeps 1,000 L less 60 L')
    assert.equal(row.fulfilment, 'full', 'the need is met')
    assert.equal(below.excess, 0, 'nothing asked for is beyond the room')

    const above = rankOf(ctx, { world, amount: 500 })
    const [over] = above.ranked

    near(above.excess, 450, 'the 500 L asked for less the 50 L the tank lacks now')
    near(over.requested, 70, 'the need is held to what the tank lacks on arrival: 50 L and the 20 L burned')
    near(over.received, 70, 'the ship takes what its tank lacks on arrival and no more')
    near(over.transferHours, 0.7, '70 L at 100 L an hour')
    assert.deepEqual([over.fulfilment, over.shortfall], ['full', 0], 'the tank is filled, nothing short')
  },
}

const unknownDistanceChecks = {
  id: 'unknown-distance',
  name: 'a source no explored route reaches is kept among the rejected sources shown beside the ranked ones, its distance not known, up to ten of them with the number left out, and with the position facts not read every source\'s motion is not known',
  run: (ctx) => {
    const world = worldOf([colony(1, KM), colony(2, 10 * KM), colony(3, KM, { SystemID: 3 })])
    const ranking = rankOf(ctx, { world, jumpPoints: JUMPS })

    assert.deepEqual(keysOf(ranking.ranked), ['colony:1'], 'the near colony serves')
    assert.deepEqual(ranking.nearby.map((row) => [row.key, row.reason, row.km]), [['colony:3', 'no-route', null]], 'the unreached colony is shown with its reason; the one beyond the fuel aboard, farther than the served one, is not')
    assert.equal(ranking.nearbyLeft, 0, 'none is left out')

    const many = rankOf(ctx, { world: worldOf([colony(1, KM), ...Array.from({ length: 12 }, (_, index) => colony(101 + index, KM, { SystemID: 3 }))]), jumpPoints: JUMPS })

    assert.deepEqual([many.nearby.length, many.nearby.every((row) => row.reason === 'no-route'), many.nearbyLeft], [10, true, 2], 'ten of the twelve unreached colonies are shown, two left out')

    const unread = rankOf(ctx, { world: worldOf([colony(1, KM)], [tankerFleet(900, 2 * KM, [{ ShipID: 501 }])]), facts: null })

    assert.deepEqual(unread.ranked.map((row) => [row.key, row.conditions]), [['colony:1', ['source-motion-unknown']], ['fleet:900', ['source-motion-unknown']]], 'neither the colony nor the fleet is firm')
    assert.equal(unread.firstFirm, null, 'no source is firm')
  },
}

// Two colonies on circular bodies: 1 turns away from the fleet as it flies and 2 towards it, and 2 is the farther one where the save has them. Where a body is at a time and when the fleet meets it are worked out from the circle here, a body's bearing falling with time.
const AU = 149600000
const DEPART = { Xcor: AU, Ycor: 2.1e8 }
const turning = (id, distance, bearing, year) => ({ id, systemId: 1, starId: 1, bodyClass: 3, trojan: 0, distance, bearing, year, eccentricity: 0, direction: 0, parentId: 0, parentType: 0, fixed: 0, xcor: distance * AU * Math.cos(((bearing - 90) * Math.PI) / 180), ycor: distance * AU * Math.sin(((bearing - 90) * Math.PI) / 180) })
const RECEDING = turning(10, 1, 90, 8760)
const CLOSING = turning(20, 3, 90 + (Math.acos(1 / 3) * 180) / Math.PI, 40000)
const kmTo = (body, seconds) => {
  const angle = ((body.bearing - 90 - (360 * seconds) / (body.year * 3600)) * Math.PI) / 180

  return Math.hypot(body.distance * AU * Math.cos(angle) - DEPART.Xcor, body.distance * AU * Math.sin(angle) - DEPART.Ycor)
}
const metAfter = (body) => {
  let seconds = 0

  for (let round = 0; round < 60; round += 1) {
    seconds = kmTo(body, seconds) / 1000
  }

  return seconds
}

const arrivalChecks = {
  id: 'arrival',
  name: 'a source on a known orbit is reached where it will be: the distance, the time, the fuel burned and the order are all of that flight, the saved figure stands beside one that differs by more than 1%, and an orbit that is not read keeps the saved position with its reason',
  run: ({ mod }) => {
    const colonies = [RECEDING, CLOSING].map((body, index) => colony(index + 1, body.xcor, { Ycor: body.ycor, FuelStockpile: 1e6 }))
    const world = worldOf(colonies)
    const rank = (bodies) => mod.rankSources({ service: 'fuel', fleet: { ...FLEET, ...DEPART }, ships: [ship(1, { Fuel: 5000, FuelCapacity: 10000 })], runtime: new Map(), amount: null, sites: { ...world.sites, rates: { MaxRefuellingRate: 1e9, UnderwayReplenishmentRate: 1 } }, sources: world.sources, jumpPoints: [], avoid: null, reserves: NO_RESERVES, facts: { ...factsOf({}, { orbitalMotion: 1, orbitalMovementInSubPulse: 1 }), orbits: { bodies: Object.fromEntries(bodies.map((body) => [body.id, body])), stars: { 1: { id: 1, component: 1, xcor: 0, ycor: 0 } }, points: {}, hidden: {}, hiddenPoints: {}, bodyOf: { 1: 10, 2: 20 } } } })
    // Within the 30 minutes of a fixed step of the orbits, at most 60,000 km.
    const reaches = (row, body) => {
      const km = metAfter(body) * 1000

      assert.ok(Math.abs(row.km - km) <= 60000, `${row.key}: ${row.km} km, expected ${km}`)
      near(row.travelSeconds, row.km / 1000, `${row.key}: the time of that flight`)
      near(row.requested, 5000 + row.km / 360000, `${row.key}: the fuel burned on it`)
    }

    assert.ok(kmTo(RECEDING, 0) < kmTo(CLOSING, 0) && metAfter(RECEDING) > metAfter(CLOSING), 'the nearer one at the save is the farther one on arrival')

    const both = rank([RECEDING, CLOSING])

    assert.deepEqual(keysOf(both.ranked), ['colony:2', 'colony:1'], 'the one met first comes first')
    reaches(both.ranked[0], CLOSING)
    reaches(both.ranked[1], RECEDING)
    assert.equal(both.ranked[0].saved, null, 'a flight within 1% of the saved one has no second figure')
    near(both.ranked[1].saved.km, kmTo(RECEDING, 0), 'the saved distance beside the one that differs')
    near(both.ranked[1].saved.seconds, kmTo(RECEDING, 0) / 1000, 'and its time')
    assert.deepEqual(both.ranked.map((row) => [row.conditions, row.reasons]), [[[], []], [[], []]], 'both are firm')

    // A tanker fleet that rides a Lagrange point is met where the point will be. The point belongs to a planet, whose orbit is only worked out with an eccentricity, here one too small to leave the circle, and leads it by 60 degrees.
    const OWNER = { ...turning(30, 1, 60, 8760), bodyClass: 1, eccentricity: 1e-9 }
    const POINT = turning(91, 1, 120, 8760)
    const tankers = tankerFleet(900, POINT.xcor, [{ ShipID: 501 }], { Ycor: POINT.ycor })
    const ridden = worldOf([], [tankers])
    const facts = factsOf({ 900: { lastMoveTime: 0, following: true, riding: true, group: 'moving', point: 91, mode: 'plotted', orders: 0, anchor: 0 } }, { orbitalMotion: 1, orbitalMovementInSubPulse: 1 })
    const [tanker] = mod.rankSources({ service: 'fuel', fleet: { ...FLEET, ...DEPART }, ships: [ship(1, { Fuel: 5000, FuelCapacity: 10000 })], runtime: new Map(), amount: null, sites: ridden.sites, sources: ridden.sources, jumpPoints: [], avoid: null, reserves: NO_RESERVES, facts: { ...facts, orbits: { bodies: { 30: OWNER }, stars: { 1: { id: 1, component: 1, xcor: 0, ycor: 0 } }, points: { 91: { id: 91, systemId: 1, planetId: 30, distance: 1, bearing: 120, xcor: POINT.xcor, ycor: POINT.ycor } }, hidden: {}, hiddenPoints: {}, bodyOf: {} } } }).ranked

    reaches(tanker, POINT)
    assert.ok(Math.abs(metAfter(POINT) * 1000 - kmTo(POINT, 0)) > 1e6, 'which is not where it is now')
    assert.deepEqual([tanker.onArrival, tanker.conditions], [true, []], 'and it is firm, at its position on arrival')

    const kept = rank([CLOSING])

    assert.deepEqual(keysOf(kept.ranked), ['colony:1', 'colony:2'], 'the change of one orbit changes the order')
    near(kept.ranked[0].km, kmTo(RECEDING, 0), 'an orbit that is not read keeps the saved position')
    assert.ok(kept.ranked[0].reasons.includes('orbit-missing'), 'and says why')
    assert.deepEqual([kept.ranked[0].conditions, kept.ranked[0].saved], [['source-motion-unknown'], null], 'it is not firm, and has no second figure')
    reaches(kept.ranked[1], CLOSING)
  },
}

const PURE_CHECKS = [closerRejectedChecks, slowerCloserChecks, eligibilityChecks, reserveChecks, conditionalChecks, upkeepChecks, routeChecks, amountChecks, unknownDistanceChecks, arrivalChecks]

const PURE_FAULTS = [
  { name: 'a source that gives only part ranks by its time alone', change: swap("ranked.sort((a, b) => (a.fulfilment === b.fulfilment ? 0 : a.fulfilment === 'full' ? -1 : 1) || ", 'ranked.sort((a, b) => '), fails: ['closer-rejected'] },
  { name: 'the trip\'s burn left out of the need at a source', change: swap('asked + Math.max(0, demand.requested - now.requested))', 'asked)'), fails: ['closer-rejected'] },
  { name: 'the transfer time left out of the ranking', change: swap('const elapsedSeconds = travelSeconds + transferHours * SECONDS_PER_HOUR', 'const elapsedSeconds = travelSeconds'), fails: ['slower-closer'] },
  { name: 'a colony serves supplies to every ship whatever its support', change: swap('MSP_RATE_PER_HOUR * (shuttleMultiplier(recipient.ship, supported) || 0)', 'MSP_RATE_PER_HOUR * (shuttleMultiplier(recipient.ship, true) || 0)'), fails: ['eligibility-apart'] },
  { name: 'the reserve kept back for each ship', change: swap('      left -= give\n      perShip.set(recipient.id, give)\n    })\n  }\n\n  const received = sum([...perShip.values()])\n  const hours = serves', '      left -= give + reserve\n      perShip.set(recipient.id, give)\n    })\n  }\n\n  const received = sum([...perShip.values()])\n  const hours = serves'), fails: ['reserve-once'] },
  { name: 'a source whose motion is not known is firm', change: swap("record.moves === null || record.unknown ? ['source-motion-unknown'] : []", '[]'), fails: ['conditional', 'unknown-distance'] },
  { name: 'the supply rate stated as validated', change: swap("...(service === 'msp' ? ['unvalidated-rate'] : []), ", ''), fails: ['conditional', 'no-overhauls'] },
  { name: 'upkeep drawn where the clock is reset', change: swap("if (clockMode === 'reset') {", "if (clockMode === 'never') {"), fails: ['no-overhauls'] },
  { name: 'the avoid settings left out of the routes', change: swap("order: 'jumps', transit, avoid })", "order: 'jumps', transit, avoid: null })"), fails: ['route-gates'] },
  { name: 'a source beyond the fuel aboard ranked', change: swap("if (ledger.status === 'range') {", "if (ledger.status === 'never') {"), fails: ['route-gates'] },
  { name: 'every tank filled whatever the amount', change: swap('serviceOf(service, candidate, spreadNeed(demand.recipients, requested), ', 'serviceOf(service, candidate, demand.recipients, '), fails: ['amount'] },
  { name: 'a need above the room not held to it', change: swap('Math.min(demand.requested, asked + Math.max(0, demand.requested - now.requested))', 'asked + Math.max(0, demand.requested - now.requested)'), fails: ['amount'] },
  { name: 'the part of an amount beyond the room not named', change: swap('const excess = Math.max(0, asked - now.requested)', 'const excess = 0'), fails: ['amount'] },
  { name: 'a source at an unknown distance left out of those shown', change: swap('...unplaced.slice(0, NEARBY)]', ']'), fails: ['unknown-distance'] },
  { name: 'every source at an unknown distance shown', change: swap('...unplaced.slice(0, NEARBY)]', '...unplaced]'), fails: ['unknown-distance'] },
  { name: 'the sources left out not counted', change: swap('best ? Math.max(0, unplaced.length - NEARBY) :', 'best ? 0 :'), fails: ['unknown-distance'] },
]

// ---------- the panel over a planted copy ----------

const SAVE = FIXTURE.file
const GAME = FIXTURE.gameId
const RACE = FIXTURE.raceId
const IDS = { population: 990700, fleet: 990800, ship: 990900 }
// The cargo ship and the colony row the planted ones are cloned from (those check-route-fuel.js plants from), and the spaceport.
const CARGO_SHIP = 196088
const COLONY_ROW = 48980
const SPACEPORT = 33
let FOLDER = null
let WORLD = null

const clone = (db, table, key, from, changes) => {
  const temp = `temp_${table}`

  db.run(`create temp table ${temp} as select * from ${table} where ${key} = ${from}`)
  db.run(`update ${temp} set ${Object.entries(changes).map(([column, value]) => `${column} = ${typeof value === 'string' ? `'${value.replace(/'/g, "''")}'` : value === null ? 'null' : value}`).join(', ')}`)
  db.run(`insert into ${table} select * from ${temp}`)
  db.run(`drop table ${temp}`)
}

// The copy: in a system the race knows and holds nothing in (S), colony N on the body nearest the star with fuel and no spaceport, colony F on a body farther out with fuel and a spaceport, and fleet P of one cargo ship at the star with half its tank and a third of its supplies; the game's No Overhauls option on.
const plant = () => {
  FOLDER = fs.mkdtempSync(path.join(os.tmpdir(), 'ae-replenish-'))

  const file = path.join(FOLDER, 'world.db')

  fs.copyFileSync(path.join(root, SAVE), file)

  const db = new Database(file)
  const [empty] = db.query(`select r.SystemID from FCT_RaceSysSurvey r where r.GameID = ${GAME} and r.RaceID = ${RACE} and not exists (select 1 from FCT_Population p where p.SystemID = r.SystemID and p.GameID = ${GAME}) and not exists (select 1 from FCT_Fleet f where f.SystemID = r.SystemID and f.GameID = ${GAME}) and (select count(*) from FCT_SystemBody b where b.SystemID = r.SystemID and b.Xcor * b.Xcor + b.Ycor * b.Ycor > 0) >= 10 order by r.SystemID limit 1`).all()

  if (!empty) {
    throw new HarnessError('the save holds no system the race knows and holds nothing in')
  }

  const S = empty.SystemID
  const bodies = db.query(`select SystemBodyID, Xcor, Ycor, sqrt(Xcor * Xcor + Ycor * Ycor) as r from FCT_SystemBody where SystemID = ${S} and Xcor * Xcor + Ycor * Ycor > 0 order by r`).all()
  const colonies = { N: { id: IDS.population, body: bodies[0], port: 0 }, F: { id: IDS.population + 1, body: bodies[Math.floor(bodies.length / 2)], port: 1 } }

  Object.entries(colonies).forEach(([name, one]) => {
    clone(db, 'FCT_Population', 'PopulationID', COLONY_ROW, { PopulationID: one.id, PopName: `Planted ${name}`, SystemID: S, SystemBodyID: one.body.SystemBodyID, FuelStockpile: 5000000, MaintenanceStockpile: 0, Capital: 0 })

    if (one.port) {
      db.run(`insert into FCT_PopulationInstallations (GameID, PopID, PlanetaryInstallationID, Amount) values (${GAME}, ${one.id}, ${SPACEPORT}, 1)`)
    }
  })

  const [cargo] = db.query(`select c.FuelCapacity, c.MaintSupplies, s.FleetID from FCT_Ship s join FCT_ShipClass c on c.ShipClassID = s.ShipClassID where s.ShipID = ${CARGO_SHIP}`).all()

  clone(db, 'FCT_Fleet', 'FleetID', cargo.FleetID, { FleetID: IDS.fleet, FleetName: 'Planted P', SystemID: S, Xcor: 0, Ycor: 0, OrbitBodyID: 0, LastMoveTime: 0 })
  clone(db, 'FCT_Ship', 'ShipID', CARGO_SHIP, { ShipID: IDS.ship, FleetID: IDS.fleet, ShipName: 'Planted P cargo', Fuel: cargo.FuelCapacity / 2, CurrentMaintSupplies: Math.floor(cargo.MaintSupplies / 3), OverhaulFactor: 1, RefuelStatus: 0, SubFleetID: 0 })
  db.run(`update FCT_Game set NoOverhauls = 1 where GameID = ${GAME}`)
  db.close()

  WORLD = { file, S, colonies }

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

const PAGE_FILES = { panel: 'src/renderer/components/logistics/ReplenishmentSources.vue', module: MODULE_FILE }
const STORE = { getters: { config: { get: (_key, fallback) => fallback } }, state: {}, dispatch: async () => {} }
const READS = ['replenishSources', 'fuelSites', 'jumpPoints', 'positionFacts', 'avoidSystems', 'fleetShips']
// The reserve reader's report once the records are read and hold no reserve.
const NO_RESERVE_READ = { ready: true, loading: false, failed: false, error: '', retry: () => {}, reader: NO_RESERVES }

const textOf = (node) => (typeof node === 'string' ? node : !node || typeof node !== 'object' ? '' : Array.isArray(node) ? node.map(textOf).join('') : textOf(node.children))
const figureIn = (text) => Number(String(text).replace(/[^0-9.-]/g, ''))

// The panel over the copy: its reads run against it through a read-only connection whose every statement is kept, the fleet and the service set as a pick would set them, and its template drawn.
const panelOf = async (texts, { service }) => {
  const W = world()
  const db = new Database(W.file, { readonly: true })
  const statements = []
  const database = { query: async (sql) => { statements.push(sql); return [db.query(sql).all()] } }
  const page = await loadPage('components/logistics/ReplenishmentSources', { sources: { 'components/logistics/ReplenishmentSources': texts.panel, 'utilities/replenishment-sources': texts.module } })
  const vm = instantiate(page, { $store: STORE, database, GameID: GAME, RaceID: RACE, nested: true, boundary, data: { loadErrors: {}, fleetId: IDS.fleet, service, amountText: null, reserveRead: NO_RESERVE_READ, orbitFacts: null } })

  for (const name of READS) {
    await vm.runAsync(name)
  }

  vm.loadErrors.orbitFacts = null
  const errors = Object.entries(vm.loadErrors).filter(([, error]) => error !== null && error !== undefined)

  if (errors.length) {
    db.close()
    throw new HarnessError(`the panel's reads failed over the copy: ${errors.map(([key, error]) => `${key}: ${error}`).join('; ')}`)
  }

  const { tree } = renderTree(texts.panel, vm)
  const nodes = treeOf(tree)
  const table = nodes.find((node) => node.tag === 'v-data-table' && 'data-replenish-ranked' in attrsOf(node))
  const rows = vm.ranking && vm.ranking.ranked ? vm.ranking.ranked : []
  const cells = (name) => (table ? rows.map((item) => treeOf(table.data.scopedSlots[`item.${name}`]({ item }))) : [])

  return { vm, db, statements, nodes, rows, cells, find: (name) => nodes.filter((node) => name in attrsOf(node)) }
}

const statementsAreReads = (statements) => assert.deepEqual(statements.filter((sql) => !/^\s*(select|with|pragma)\b/i.test(sql)), [], 'every statement the panel sends is a read')

const pageFuelChecks = {
  id: 'page-fuel',
  name: 'the panel, fuel: the planted colony nearer the fleet with no spaceport is listed as unable to serve for it, the farther one with a spaceport ranks and fills the tank less what the trip burns, as the copy\'s rows give',
  run: async ({ texts }) => {
    const W = world()
    const panel = await panelOf(texts, { service: 'fuel' })

    try {
      const { db } = panel
      const [ship] = db.query(`select s.Fuel, c.FuelCapacity, c.EnginePower, c.FuelEfficiency, c.MaxSpeed from FCT_Ship s join FCT_ShipClass c on c.ShipClassID = s.ShipClassID where s.ShipID = ${IDS.ship}`).all()
      const [far] = db.query(`select b.Xcor, b.Ycor from FCT_Population p join FCT_SystemBody b on b.SystemBodyID = p.SystemBodyID where p.PopulationID = ${W.colonies.F.id}`).all()
      // Litres a kilometre of the ship at its full speed, the fleet's.
      const perKm = (ship.EnginePower * ship.FuelEfficiency) / (ship.MaxSpeed * 3600)
      const fill = ship.FuelCapacity - (ship.Fuel - perKm * Math.hypot(far.Xcor, far.Ycor))
      const keys = panel.cells('rank').map((nodes) => nodes.map((node) => attrsOf(node)['data-replenish-row']).find(Boolean))
      const rejected = panel.find('data-replenish-rejected').map((node) => [attrsOf(node)['data-replenish-rejected'], attrsOf(node)['data-replenish-reason']])
      const farRow = panel.rows.findIndex((row) => row.key === `colony:${W.colonies.F.id}`)
      const received = panel.cells('received')[farRow].find((node) => attrsOf(node)['data-replenish-figure'] === 'received')

      assert.ok(keys.includes(`colony:${W.colonies.F.id}`), `the farther colony is drawn among the ranked: ${keys.join(', ')}`)
      assert.equal(keys.includes(`colony:${W.colonies.N.id}`), false, 'the nearer colony is not ranked')
      assert.deepEqual(rejected.filter(([key]) => key === `colony:${W.colonies.N.id}`), [[`colony:${W.colonies.N.id}`, 'no-refuelling-point']], 'the nearer colony is drawn as unable to serve for its spaceport')
      assert.equal(Math.abs(figureIn(textOf(received)) - fill) <= 1, true, `the farther colony fills the tank less the trip's burn: ${textOf(received)} against ${fill}`)
      statementsAreReads(panel.statements)
    } finally {
      panel.db.close()
    }
  },
}

const pageUpkeepChecks = {
  id: 'page-no-overhauls',
  name: 'the panel, supplies, with the No Overhauls option on: every ship of the fleet with a supply store draws no upkeep on the way, as the copy\'s rows give',
  run: async ({ texts }) => {
    const panel = await panelOf(texts, { service: 'msp' })

    try {
      const expected = panel.db.query(`select s.ShipName from FCT_Ship s join FCT_ShipClass c on c.ShipClassID = s.ShipClassID where s.FleetID = ${IDS.fleet} and c.MaintSupplies > 0 order by s.ShipID`).all().map((row) => row.ShipName)
      const [{ NoOverhauls }] = panel.db.query(`select NoOverhauls from FCT_Game where GameID = ${GAME}`).all()

      assert.equal(NoOverhauls, 1, 'the option is on in the copy')
      assert.ok(expected.length > 0, 'the planted ship has a supply store')
      assert.ok(panel.vm.ranking, 'the panel ranks the sources')
      assert.deepEqual(panel.vm.ranking.upkeepRuled.map((one) => one.name), expected, 'the ships whose upkeep is not applicable')
      assert.equal(panel.find('data-replenish-upkeep-ruled').length, 1, 'the panel draws that the upkeep is not applicable')
      statementsAreReads(panel.statements)
    } finally {
      panel.db.close()
    }
  },
}

const PAGE_CHECKS = [pageFuelChecks, pageUpkeepChecks]

const PAGE_FAULTS = [
  { name: 'the panel ranks without the ships\' runtime records', file: 'panel', change: swap('runtime: fleetShips.runtime, amount', 'runtime: new Map(), amount'), fails: ['page-no-overhauls'] },
  { name: 'the panel draws the need where it draws what the fleet takes', file: 'panel', change: swap('<span data-replenish-figure="received">{{ amount(item.received) }}</span>', '<span data-replenish-figure="received">{{ amount(item.requested + 1000) }}</span>'), fails: ['page-fuel'] },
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
  const sources = change ? { [MODULE]: change(fs.readFileSync(path.join(root, MODULE_FILE), 'utf8')) } : {}
  const loaded = await loadUtilities([MODULE], { sources })

  return await runChecks(PURE_CHECKS.filter(({ id }) => !ids || ids.includes(id)), { mod: subjectModule(loaded[MODULE], 'module') })
}

const pageResults = async (fault, ids) => {
  const texts = Object.fromEntries(Object.entries(PAGE_FILES).map(([key, file]) => [key, fs.readFileSync(path.join(root, file), 'utf8')]))

  if (fault) {
    texts[fault.file] = fault.change(texts[fault.file])
  }

  return await runChecks(PAGE_CHECKS.filter(({ id }) => !ids || ids.includes(id)), { texts })
}

const head = (results) => async () => {
  const found = await results(null, null)

  judged(found, 'the sources as they are')
  found.forEach((result) => report(result.name, result.ok, result.detail))
}

const faulted = (results) => (fault) => async () => {
  refusePlanting(fault.name)
  const found = await results(fault.change ? fault : null, fault.fails)

  judged(found, fault.name)
  reportFault(fault, found)
}

const pureFault = (fault) => async () => {
  refusePlanting(fault.name)
  const found = await moduleResults(fault.change, fault.fails)

  judged(found, fault.name)
  reportFault(fault, found)
}

const DEADLINES = { pure: 120, page: 300 }

const variantsOf = (mutating) => [
  { key: 'pure', name: 'the head: the ranking over constructed fleets, sources and routes', head: true, heading: 'The ranking of replenishment sources (utilities/replenishment-sources.js)', deadline: DEADLINES.pure, run: head(moduleResults) },
  ...(mutating ? PURE_FAULTS.map((fault, index) => ({ key: `pure-fault:${index}`, name: `fault caught: ${fault.name}`, heading: '\nplanted faults of the ranking', deadline: DEADLINES.pure, run: pureFault(fault) })) : []),
  { key: 'page', name: 'the head: the Replenishment panel over a planted copy of the save', head: true, heading: '\nThe Replenishment panel (components/logistics/ReplenishmentSources.vue, in-process over a planted copy)', deadline: DEADLINES.page, run: head(pageResults) },
  ...(mutating ? PAGE_FAULTS.map((fault, index) => ({ key: `page-fault:${index}`, name: `fault caught: ${fault.name}`, heading: '\nplanted faults of the panel', deadline: DEADLINES.page, run: faulted(pageResults)(fault) })) : []),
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
