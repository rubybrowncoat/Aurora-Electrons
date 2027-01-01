/*
  Checks the calculation of the Deployment Planner (utilities/deployment-plan.js), its records (utilities/deployment-scenarios.js) and its links (utilities/deep-links.js).

  bun scripts/check-deployment.js

  The oracle is SQL on two played saves and the arithmetic below, never the module:
  - Burn is engine power x litres per EP-hour x the share of the ship's own top speed, and only for a ship that moves itself.
  - A route from Earth to Epsilon Eridani III goes through one jump point, so its length is two straight lines between stored positions.
  - The expected supplies are walked year by year: in year n of the clock a ship spends n times the first year's draw, which is the average repair cost times the annual failure rate over 100. The average repair cost comes from the stored damage thresholds.
  - The failure chance of one construction cycle is cycle years x annual rate x clock x (2 - crew performance).
  - The fleet covers no more distance once the first ship that burns runs dry, and no ship burns after that.
  - A damaged ship is crowded when its crew and 20 berths a working hangar, times the cube root of the planned months and the crew design efficiency, need more tons than its working quarters have.
  - A colony with a refuelling point fills the ships in the order of their IDs, each at the rate of the race, so a refill takes the largest receipt over that rate.
  - Maintenance covers capacity over tonnage, at most 1. Ordinary upkeep holds that share of the clock and an overhaul takes five times it off. The rest is open to failures. A year of upkeep costs a quarter of the price of the ship, by the share covered.
  - Shore leave needs a colony of 0.05 million people and moves the date forward by 10 times the crew share of the time.
  - Leave, upkeep, overhaul and hangar act when a construction cycle ends. A stay of d days counts floor(d / c) of the shortest cycles of c days for the clocks and ceil(d / c) for the supplies upkeep draws. An overhaul gets one cycle more than it needs.
  - Supplies are filled by ID at 10 MSP an hour times the shuttle strength of the ship, with one more where the colony has facilities.
  - A ship whose class was copied from a class of the Swarm is left out of maintenance: its clock runs with time, it draws and fails nothing, and its tonnage takes no capacity.
  - A transit holds the fleet for (120 + 1 to 60) seconds times (2 - crew performance), and at the longest for two subpulses of 6 hours more.
  - A year is 365 days, a month of deployment 30 days.

  Every planted row is written to a copy of a save in the temp folder and rolled back after its check. A save that is not there is reported as skipped. Prints `N of N deployment checks passed`; exit code 1 when a check fails.
*/
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { Database } from 'bun:sqlite'
import { loadPlanContext, planOf } from '../src/renderer/utilities/class-plan'
import { linkTo, queryDeployment } from '../src/renderer/utilities/deep-links'
import { deploymentSeries, evaluateDeployment, loadDeploymentBasis, missionRoute } from '../src/renderer/utilities/deployment-plan'
import { loadMissionServices, serveStop, startLevels } from '../src/renderer/utilities/deployment-stops'
import { missionTimes, stopRows } from '../src/renderer/utilities/deployment-stop-view'
import { maintenanceLocations } from '../src/renderer/utilities/logistics'
import { upkeepOnTheWay } from '../src/renderer/utilities/replenishment-sources'
import { loadShipRuntime } from '../src/renderer/utilities/ship-runtime'
import { checklistCause, checklistRows, clockNotes, deploymentTiles, highestClock, isExempt, timelineOf, toldSeries, withDoubt } from '../src/renderer/utilities/deployment-view'
import { deleteDeployment, deploymentProblems, loadDeploymentObjects, moveDeployment, readDeployments, registerDeployments, saveDeployment } from '../src/renderer/utilities/deployment-scenarios'
import { fullPowerRangeKm } from '../src/renderer/utilities/design-rules'
import { fuelLedger, loadFuelSites } from '../src/renderer/utilities/fuel-ledger'
import { fleetProfile, loadFleetShips } from '../src/renderer/utilities/fleet-profile'
import { loadJumpPoints } from '../src/renderer/utilities/jump-graph'
import { loadPositionFacts } from '../src/renderer/utilities/route-position'
import { createAdapterRegistry, createRepository } from '../src/renderer/utilities/scenario-records'
import assert from './lib/bounded-assert'
import { PLAYED } from './lib/fixtures'

const YEAR = 31536000
const MONTH = 2592000
const DAY = 86400
const HOUR = 3600
const DAYS_PER_YEAR = 365

const SCOPE = { GameID: PLAYED.gameId, RaceID: PLAYED.raceId }
const OTHER_RACE = 910
// Sol Defence, twelve military ships at Earth: four Czech Republic (76214) and eight Gabon (76212), all 4,000 km/s and planned for 12 months.
const FLEET = 624416
const [FIRST, SECOND, THIRD] = [274857, 274859, 274860]
const CZECH = 76214
// Geo 1 is the single ship Germany, 1,666 km/s and planned for 60 months.
const GEO = 624422
const GERMANY = 274879
// Tug 1 is the commercial tug Belgium 001 with the commercial station Malta 004 in tow.
const TUG = 624418
const BELGIUM = 274889
const MALTA = 274899
const EARTH = 52443
const EPSILON = 52577
const SOL_POINT = 75270
const EPSILON_POINT = 76420
const TRAINING_TYPE = 5

// The save with a carrier group: five Icarus carriers with 25 Tartarus fighters in their military hangars.
const CARRIERS = { file: 'saves/AuroraDB-320-marchioness-borked.db', scope: { GameID: 163, RaceID: 909 }, fleet: 624104 }

const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'ae-deployment-'))
const copies = []

const openCopy = (file) => {
  const source = path.resolve(import.meta.dir, '..', file)

  if (!fs.existsSync(source)) return null
  const target = path.join(folder, path.basename(file))

  fs.copyFileSync(source, target)
  const db = new Database(target)

  copies.push(db)

  return { db, database: { query: async (sql, { replacements = {} } = {}) => [db.query(sql).all(Object.fromEntries(Object.entries(replacements).map(([name, value]) => [`:${name}`, value])))] } }
}

let checks = 0
let passed = 0
const check = async (name, test) => {
  checks++
  try {
    await test()
    passed++
  } catch (error) {
    console.error(`FAIL ${name}`, error)
    process.exitCode = 1
  }
}

// A check on planted rows, which are gone when it ends.
const planted = (name, { db }, edits, test) => check(name, async () => {
  db.run('begin')
  try {
    edits.forEach((sql) => {
      assert.ok(db.query(sql).run().changes > 0, `nothing was planted by: ${sql}`)
    })
    await test()
  } finally {
    db.run('rollback')
  }
})

const closeTo = (actual, expected, what = '') => assert.ok(typeof actual === 'number' && Math.abs(actual - expected) <= 1e-9 * Math.max(1, Math.abs(expected)), `${what} ${actual} is not ${expected}`)
const holds = (result, expected, what) => closeTo(result.value, expected, what)
const isUnknown = (result, what = '') => {
  assert.equal(result.value, null, what)
  assert.equal(result.status, 'unavailable', what)
  assert.ok(result.inputs.missing.length > 0, `${what} names no reason`)
}
const sum = (list, read) => list.reduce((total, item) => total + read(item), 0)
const shipIn = (evaluation, key) => evaluation.ships.find((ship) => ship.key === key)
const checkFor = (evaluation, key) => evaluation.checklist.find((item) => item.key === key)

// The stored rows of a fleet's ships, by ship.
const storedShips = (db, fleet) => new Map(db.query('select s.*, c.EnginePower, c.FuelEfficiency, c.FuelCapacity, c.MaxSpeed, c.BaseFailureChance, c.MaintSupplies, c.PlannedDeployment, c.Commercial, c.MaxDACRoll, g.GameTime, g.MinConstructionPeriod from FCT_Ship s join FCT_ShipClass c on c.ShipClassID = s.ShipClassID join FCT_Game g on g.GameID = s.GameID where s.FleetID = ?').all(fleet).map((row) => [row.ShipID, row]))

const hourly = (row, cruise) => row.EnginePower * row.FuelEfficiency * cruise / row.MaxSpeed

const repairCost = (db, shipClass) => {
  let before = 0
  let cost = 0
  let width = 0

  for (const row of db.query('select p.ChanceToHit, c.Cost, c.NoMaintFailure from FCT_ClassComponent p join FCT_ShipDesignComponents c on c.SDComponentID = p.ComponentID where p.ClassID = ? order by p.ChanceToHit').all(shipClass)) {
    if (!row.NoMaintFailure) {
      cost += row.Cost * (row.ChanceToHit - before)
      width += row.ChanceToHit - before
    }
    before = row.ChanceToHit
  }

  return cost / width
}

const firstYear = (db, row) => repairCost(db, row.ShipClassID) * row.BaseFailureChance / 100

// The supplies spent while the clock runs from `from` to `to` years.
const spent = (first, from, to) => {
  let total = 0

  for (let year = 1; year - 1 < to; year++) total += first * year * Math.max(0, Math.min(year, to) - Math.max(year - 1, from))

  return total
}

// The clock at which a fresh ship has spent `supplies`, by halving. The game's own figure is rounded to a hundredth of a year.
const lifeOf = (first, supplies) => {
  let [low, high] = [0, 1000]

  for (let step = 0; step < 100; step++) {
    const middle = (low + high) / 2

    if (spent(first, 0, middle) < supplies) low = middle
    else high = middle
  }

  return low
}
const nearLife = (life, expected, what) => assert.ok(Math.abs(life - expected) <= 0.005 + 1e-9, `${what}: ${life} against ${expected} years`)

const performance = (row) => (1 + Math.round(Math.sqrt(row.GradePoints) - 10) / 100) * row.CrewMorale * row.OverhaulFactor

const played = openCopy(PLAYED.file)
const carriers = openCopy(CARRIERS.file)

const load = (save, scope, subject, options) => loadDeploymentBasis(save.database, scope, subject, options)
const fleetOf = (id, save = played, scope = SCOPE) => load(save, scope, { type: 'fleet', id })

const placeOf = (db, id) => {
  const row = db.query('select p.PopulationID, p.PopName, p.SystemID, b.Xcor, b.Ycor from FCT_Population p join FCT_SystemBody b on b.SystemBodyID = p.SystemBodyID where p.PopulationID = ?').get(id)

  return { key: `colony:${id}`, kind: 'colony', group: 'colony', name: row.PopName, SystemID: row.SystemID, Xcor: row.Xcor, Ycor: row.Ycor }
}

const agedBy = (years) => `update FCT_Ship set LastOverhaul = (select GameTime from FCT_Game where GameID = ${SCOPE.GameID}) - ${years * YEAR}`
const awayFor = (months) => `update FCT_Ship set LastShoreLeave = (select GameTime from FCT_Game where GameID = ${SCOPE.GameID}) - ${months * MONTH}`

const onPlayed = async () => {
  const { db, database } = played
  const jumpPoints = await loadJumpPoints(database, SCOPE)
  const facts = await loadPositionFacts(database, SCOPE)
  const earth = placeOf(db, EARTH)
  const epsilon = placeOf(db, EPSILON)
  const point = (id) => db.query('select Xcor, Ycor from FCT_JumpPoint where WarpPointID = ?').get(id)
  const away = (a, b) => Math.hypot(a.Xcor - b.Xcor, a.Ycor - b.Ycor)
  const oneWay = away(earth, point(SOL_POINT)) + away(point(EPSILON_POINT), epsilon)
  const routeOf = (basis, options) => missionRoute(basis, { destination: epsilon, jumpPoints, facts, ...options })

  // ---- Speed and fuel ------------------------------------------------------------------------------------------------

  await check('speed: half the cruise speed halves the burn, doubles the endurance and leaves the range of the propulsion helpers', async () => {
    const basis = await fleetOf(FLEET)
    const stored = storedShips(db, FLEET)
    const [full, half] = [1, 0.5].map((cruise) => evaluateDeployment(basis, { cruise, days: 10 }))

    assert.deepEqual([full.speed.top, full.speed.cruise.value, half.speed.cruise.value], [4000, 4000, 2000])
    for (const row of stored.values()) {
      const [fast, slow] = [full, half].map((evaluation) => shipIn(evaluation, row.ShipID))
      const engines = { enginePower: row.EnginePower, fuelPerEph: row.FuelEfficiency }

      holds(fast.fuel.burn, row.EnginePower * row.FuelEfficiency * 24)
      holds(slow.fuel.burn, row.EnginePower * row.FuelEfficiency * 12)
      holds(slow.budgets.fuel.lasts, row.Fuel / (row.EnginePower * row.FuelEfficiency / 2) / 24)
      holds(slow.budgets.fuel.lasts, fast.budgets.fuel.lasts.value * 2)
      for (const ship of [fast, slow]) {
        holds(ship.fuel.full.range, fullPowerRangeKm({ ...engines, fuel: row.FuelCapacity, speed: row.MaxSpeed }))
        holds(ship.fuel.full.range, row.FuelCapacity / (row.EnginePower * row.FuelEfficiency) * HOUR * 4000)
      }
    }
  })

  await planted('fuel: every ship of a mixed fleet burns at its own share of its own speed, and the fleet is their sum there and back', played, [`update FCT_Ship set FleetID = ${FLEET} where ShipID = ${GERMANY}`], async () => {
    const basis = await fleetOf(FLEET)
    const route = routeOf(basis, { returnTo: 'origin' })
    const evaluation = evaluateDeployment(basis, { cruise: 0.7, route })
    const stored = storedShips(db, FLEET)
    // 70% of 1,666 km/s is 1,166.2, and a fleet is set to whole km/s.
    const cruise = 1166
    const hours = oneWay / cruise / HOUR

    assert.equal(evaluation.status, 'ok')
    assert.equal(evaluation.speed.limiting.key, GERMANY)
    assert.equal(evaluation.speed.cruise.value, cruise)
    assert.equal(evaluation.ships.length, 13)
    holds(evaluation.mission.km, oneWay * 2, 'the route')
    holds(evaluation.mission.jumps, 2)
    holds(evaluation.mission.destinationDays, hours / 24, 'the arrival')
    holds(evaluation.mission.days, hours / 12, 'the way home')
    for (const [id, row] of stored) {
      const { fuel } = shipIn(evaluation, id)

      holds(fuel.now, row.Fuel)
      holds(fuel.destination, row.Fuel - hourly(row, cruise) * hours, row.ShipName)
      holds(fuel.home, row.Fuel - hourly(row, cruise) * hours * 2, row.ShipName)
      holds(fuel.full.home, row.FuelCapacity - hourly(row, cruise) * hours * 2, row.ShipName)
    }
    const rows = [...stored.values()]

    holds(evaluation.fleet.fuel.burn, sum(rows, (row) => hourly(row, cruise)) * 24)
    holds(evaluation.fleet.fuel.now, sum(rows, ({ Fuel }) => Fuel))
    holds(evaluation.fleet.fuel.destination, sum(rows, (row) => row.Fuel - hourly(row, cruise) * hours))
    holds(evaluation.fleet.fuel.home, sum(rows, (row) => row.Fuel - hourly(row, cruise) * hours * 2))
    holds(evaluation.fleet.fuel.used, evaluation.fleet.fuel.now.value - evaluation.fleet.fuel.home.value)
  })

  await check('route: the mission rests on saved positions, says so, and a one-way trip has no fuel at home', async () => {
    const basis = await fleetOf(FLEET)
    const evaluation = evaluateDeployment(basis, { route: routeOf(basis) })

    assert.equal(evaluation.mission.positions.mode, 'static')
    assert.ok(evaluation.mission.positions.moving > 0)
    assert.equal(evaluation.mission.age.value, 0)
    assert.equal(evaluation.mission.days.status, 'estimated')
    assert.equal(evaluation.fleet.fuel.home, null)
    assert.equal(evaluation.reaches.home, null)
    holds(evaluation.mission.days, oneWay / 4000 / DAY)
    // Lists of what is held at a saved position travel with a figure that rests on it.
    for (const text of evaluation.mission.positions.assumptions) assert.ok(evaluation.fleet.fuel.end.assumptions.includes(text))
  })

  await check('tow: the tug carries the mass of its tow, and only the tug burns', async () => {
    const basis = await fleetOf(TUG)
    const evaluation = evaluateDeployment(basis, { days: 20 })
    const stored = storedShips(db, TUG)
    const [tug, tow] = [BELGIUM, MALTA].map((id) => shipIn(evaluation, id))
    const [tugRow, towRow] = [BELGIUM, MALTA].map((id) => stored.get(id))

    // 9,200 EP over 1,999.99 + 2,163.61 HS is 2,209.6 km/s, cut to 2,209.
    assert.equal(evaluation.speed.top, 2209)
    assert.equal(tow.role, 'towed')
    holds(tug.fuel.burn, tugRow.EnginePower * tugRow.FuelEfficiency * 24)
    holds(tug.fuel.end, tugRow.Fuel - tugRow.EnginePower * tugRow.FuelEfficiency * 24 * 20)
    assert.equal(tow.fuel.burn.value, 0)
    assert.equal(tow.fuel.end.value, towRow.Fuel)
    assert.equal(tow.budgets.fuel.status, 'none')
    holds(evaluation.fleet.fuel.end, tug.fuel.end.value + towRow.Fuel)
  })

  await check('commercial: the clock stays at now, no failure is tested, no supplies are spent and no deployment is checked', async () => {
    const evaluation = evaluateDeployment(await fleetOf(TUG), { days: 20 })
    const stored = storedShips(db, TUG)

    for (const ship of evaluation.ships) {
      assert.equal(stored.get(ship.key).Commercial, 1)
      assert.equal(ship.clock.end.value, 0)
      assert.equal(ship.failure.state, 'untested')
      assert.equal(ship.supplies.use.value, 0)
      assert.equal(ship.supplies.end.value, stored.get(ship.key).CurrentMaintSupplies)
      for (const key of ['supplies', 'deployment', 'classLife']) assert.deepEqual([ship.budgets[key].state, ship.budgets[key].status], ['unlimited', 'none'])
      isUnknown(ship.failure.chanceEnd)
    }
    assert.equal(evaluation.verdict, 'met')
    assert.equal(evaluation.limiting.supplies.state, 'unlimited')
  })

  await planted('tow: a military ship under tow burns nothing and still ages', played, [`${agedBy(0.5)} where FleetID = ${FLEET}`, `update FCT_Ship set TractorTargetShipID = ${SECOND} where ShipID = ${FIRST}`, `update FCT_Ship set TractorParentShipID = ${FIRST} where ShipID = ${SECOND}`], async () => {
    const evaluation = evaluateDeployment(await fleetOf(FLEET), { days: 36.5 })
    const tow = shipIn(evaluation, SECOND)
    const row = storedShips(db, FLEET).get(SECOND)

    assert.equal(tow.role, 'towed')
    assert.equal(tow.fuel.end.value, row.Fuel)
    holds(tow.clock.end, 0.6)
    holds(tow.supplies.use, spent(firstYear(db, row), 0.5, 0.6))
    assert.equal(tow.budgets.supplies.state, 'limited')
  })

  await planted('tanks: a ship short of fuel now is not short with full tanks, and full tanks do not change the verdict', played, [`update FCT_Ship set Fuel = 500000 where ShipID = ${FIRST}`], async () => {
    const evaluation = evaluateDeployment(await fleetOf(FLEET), { days: 20 })
    const ship = shipIn(evaluation, FIRST)
    const row = storedShips(db, FLEET).get(FIRST)
    const need = hourly(row, 4000) * 24 * 20

    assert.ok(need > 500000 && need < row.FuelCapacity)
    assert.equal(ship.fuel.end.value, 0)
    assert.equal(evaluation.stopFull, null)
    holds(ship.fuel.full.end, row.FuelCapacity - need)
    holds(ship.budgets.fuel.required, need)
    assert.deepEqual([ship.budgets.fuel.status, ship.budgets.fuelFull.status], ['not-met', 'met'])
    assert.deepEqual(checkFor(evaluation, 'fuel').short, [row.ShipName])
    assert.equal(checkFor(evaluation, 'fuelFull').status, 'met')
    assert.equal(evaluation.verdict, 'not-met')
    assert.equal(evaluation.reaches.destination, false)
  })

  await planted('stop: in a duration the whole fleet stops burning when the first ship runs dry, and its clocks run on', played, [`update FCT_Ship set Fuel = 500000 where ShipID = ${FIRST}`, `${agedBy(0.5)}, LastShoreLeave = (select GameTime from FCT_Game where GameID = ${SCOPE.GameID}) - ${MONTH} where FleetID = ${FLEET}`], async () => {
    const evaluation = evaluateDeployment(await fleetOf(FLEET), { days: 20 })
    const stored = storedShips(db, FLEET)
    const hours = 500000 / hourly(stored.get(FIRST), 4000)
    const { stop, fleet, mission } = evaluation

    assert.ok(hours < 20 * 24)
    assert.deepEqual([stop.ship.key, stop.leg, stop.phase], [FIRST, 0, 'out'])
    holds(stop.days, hours / 24)
    holds(mission.km, 4000 * hours * HOUR)
    holds(mission.days, 20)
    for (const [id, row] of stored) {
      const { fuel, clock, deployment, supplies } = shipIn(evaluation, id)

      holds(fuel.end, Math.max(0, row.Fuel - hourly(row, 4000) * hours), row.ShipName)
      holds(fuel.used, hourly(row, 4000) * hours, row.ShipName)
      holds(clock.end, 0.5 + 20 / DAYS_PER_YEAR)
      holds(deployment.end, 1 + 20 / 30)
      holds(supplies.use, spent(firstYear(db, row), 0.5, 0.5 + 20 / DAYS_PER_YEAR))
    }
    const left = sum([...stored.values()], (row) => row.Fuel - hourly(row, 4000) * hours)

    holds(fleet.fuel.end, left)
    holds({ value: fleet.fuel.now.value - fleet.fuel.used.value }, left)
    const series = deploymentSeries(evaluation)

    series.days.forEach((day, index) => {
      closeTo(series.fleet.fuel[index], sum([...stored.values()], (row) => Math.max(0, row.Fuel - hourly(row, 4000) * Math.min(day * 24, hours))), `day ${day}`)
    })
    assert.deepEqual(series.marks.map(({ key }) => key), ['destination', 'stop'])
  })

  await planted('stop: a route the fleet does not finish has no figures at its end, and those at the destination it did reach', played, [`update FCT_Ship set Fuel = 1900000 where ShipID = ${FIRST}`], async () => {
    const basis = await fleetOf(FLEET)
    const evaluation = evaluateDeployment(basis, { route: routeOf(basis, { returnTo: 'origin' }) })
    const stored = storedShips(db, FLEET)
    const there = oneWay / 4000 / HOUR
    const hours = 1900000 / hourly(stored.get(FIRST), 4000)
    const { stop, fleet } = evaluation

    assert.ok(hours > there && hours < there * 2)
    assert.deepEqual([stop.ship.key, stop.leg, stop.phase, stop.to], [FIRST, 1, 'back', 'Sol Defence'])
    holds(stop.days, hours / 24)
    assert.deepEqual([evaluation.verdict, evaluation.reaches], ['not-met', { destination: true, home: false }])
    for (const [id, row] of stored) {
      const { fuel, clock, failure, supplies, deployment, budgets } = shipIn(evaluation, id)

      holds(fuel.destination, row.Fuel - hourly(row, 4000) * there, row.ShipName)
      for (const result of [fuel.home, fuel.end, fuel.used, clock.end, clock.lifeShare, failure.rateEnd, failure.chanceEnd, supplies.use, supplies.end, deployment.end, deployment.shareEnd]) {
        isUnknown(result, row.ShipName)
        assert.ok(result.inputs.missing.includes(stop.reason))
      }
      holds(fuel.full.end, row.FuelCapacity - hourly(row, 4000) * there * 2)
      // The rest of the checklist is still about the whole mission.
      holds(budgets.deployment.required, (row.GameTime - row.LastShoreLeave) / MONTH + there / 12 / 30)
      assert.equal(budgets.deployment.status, 'met')
    }
    holds(fleet.fuel.destination, sum([...stored.values()], (row) => row.Fuel - hourly(row, 4000) * there))
    for (const result of [fleet.fuel.end, fleet.fuel.home, fleet.fuel.used, fleet.supplies.use, fleet.supplies.end]) isUnknown(result)
    const series = deploymentSeries(evaluation)
    const [line] = series.ships.filter(({ key }) => key === FIRST)

    series.days.forEach((day, index) => {
      const sailing = day * 24 <= hours + 1e-6

      for (const list of [series.fleet.fuel, series.fleet.supplies, line.fuel, line.clock, line.share]) assert.equal(list[index] !== null, sailing, `day ${day}`)
      assert.ok(series.fleet.fuelFull[index] !== null)
    })
    assert.ok(Math.abs(line.fuel[series.days.findIndex((day) => Math.abs(day * 24 - hours) < 1e-6)]) < 1e-3)
    assert.deepEqual(series.marks.map(({ key }) => key), ['destination', 'stop'])
  })

  await planted('stop: a fleet that runs dry on the way out has no figures at the destination either, and a reserve is reached before', played, [`update FCT_Ship set Fuel = 500000 where ShipID = ${FIRST}`], async () => {
    const basis = await fleetOf(FLEET)
    const evaluation = evaluateDeployment(basis, { route: routeOf(basis), limits: { fuelReserve: 0.05 } })
    const row = storedShips(db, FLEET).get(FIRST)
    const marks = deploymentSeries(evaluation).marks

    assert.deepEqual([evaluation.stop.leg, evaluation.stop.to, evaluation.reaches.destination], [0, 'Epsilon Eridani III', false])
    for (const ship of evaluation.ships) isUnknown(ship.fuel.destination, ship.name)
    isUnknown(evaluation.fleet.fuel.destination)
    assert.deepEqual(marks.map(({ key }) => key), ['stop', 'fuel'])
    closeTo(marks[1].days, (500000 - row.FuelCapacity * 0.05) / hourly(row, 4000) / 24)
  })

  await planted('duration: a mission that returns turns back at half of its time, and one that runs dry before does not', played, [`update FCT_Ship set Fuel = 700000 where ShipID = ${FIRST}`], async () => {
    const basis = await fleetOf(FLEET)
    const [home, dry] = [10, 30].map((days) => evaluateDeployment(basis, { days, returnTo: 'origin' }))
    const row = storedShips(db, FLEET).get(SECOND)
    const { fuel } = shipIn(home, SECOND)

    assert.deepEqual(home.mission.segments.map(({ phase }) => phase), ['out', 'back'])
    holds(home.mission.destinationDays, 5)
    holds(home.mission.km, 4000 * 10 * DAY)
    holds(fuel.destination, row.Fuel - hourly(row, 4000) * 5 * 24)
    holds(fuel.home, row.Fuel - hourly(row, 4000) * 10 * 24)
    assert.deepEqual([home.reaches, home.stop], [{ destination: true, home: true }, null])
    // 700,000 L last 11 days, and the fleet would turn back after 15.
    assert.deepEqual([dry.reaches, dry.stop.leg], [{ destination: false, home: false }, 0])
    assert.deepEqual(deploymentSeries(dry).marks.map(({ key }) => key), ['stop'])
  })

  await check('limits: a fuel reserve is part of what is required and not of what is burnt', async () => {
    const basis = await fleetOf(FLEET)
    const evaluation = evaluateDeployment(basis, { days: 40, limits: { fuelReserve: 0.5 } })
    const ship = shipIn(evaluation, FIRST)
    const row = storedShips(db, FLEET).get(FIRST)
    const need = hourly(row, 4000) * 24 * 40

    holds(ship.budgets.fuel.required, need + row.FuelCapacity / 2)
    holds(ship.budgets.fuel.lasts, (row.Fuel - row.FuelCapacity / 2) / hourly(row, 4000) / 24)
    holds(ship.fuel.end, row.Fuel - need)
    assert.equal(ship.budgets.fuel.status, 'not-met')
    assert.equal(evaluation.reaches.destination, true)
  })

  // ---- Clocks, failures and supplies ---------------------------------------------------------------------------------

  await planted('clock: the age, the failure rate, the chance of one cycle and the expected supplies at both ends of 73 days', played, [`${agedBy(0.9)} where FleetID = ${FLEET}`], async () => {
    const evaluation = evaluateDeployment(await fleetOf(FLEET), { days: 73, cruise: 0.25 })

    holds(evaluation.cycle, 430000 / DAY)
    for (const [id, row] of storedShips(db, FLEET)) {
      const { clock, failure, supplies, budgets } = shipIn(evaluation, id)
      const first = firstYear(db, row)
      const use = spent(first, 0.9, 1.1)
      const chance = (age) => row.MinConstructionPeriod / YEAR * row.BaseFailureChance * age * (2 - performance(row))

      holds(clock.now, 0.9)
      holds(clock.end, 1.1)
      nearLife(1.1 / clock.lifeShare.value, lifeOf(first, row.MaintSupplies), row.ShipName)
      holds(failure.rateNow, row.BaseFailureChance * 0.9)
      holds(failure.rateEnd, row.BaseFailureChance * 1.1)
      holds(failure.chanceNow, chance(0.9), row.ShipName)
      holds(failure.chanceEnd, chance(1.1), row.ShipName)
      holds(supplies.use, use, row.ShipName)
      holds(supplies.end, Math.max(0, row.CurrentMaintSupplies - use), row.ShipName)
      assert.equal(budgets.supplies.status, use <= row.CurrentMaintSupplies ? 'met' : 'not-met')
      holds({ value: spent(first, 0.9, 0.9 + budgets.supplies.lasts.value / DAYS_PER_YEAR) }, row.CurrentMaintSupplies, `${row.ShipName} runs out`)
    }
  })

  await planted('class life: a ship with a fresh clock and the supplies of its class runs out at the class life', played, [`${agedBy(0)}, CurrentMaintSupplies = (select MaintSupplies from FCT_ShipClass c where c.ShipClassID = FCT_Ship.ShipClassID) where FleetID in (${FLEET}, ${GEO})`], async () => {
    for (const id of [FLEET, GEO]) {
      const stored = storedShips(db, id)

      for (const ship of evaluateDeployment(await fleetOf(id), { days: 1 }).ships) {
        const row = stored.get(ship.key)
        const life = lifeOf(firstYear(db, row), row.MaintSupplies)

        holds(ship.budgets.supplies.lasts, life * DAYS_PER_YEAR, ship.name)
        nearLife(ship.clock.life.value, life, ship.name)
      }
    }
  })

  await planted('overhauls off: no ship ages, is tested or spends supplies', played, [`update FCT_Game set NoOverhauls = 1 where GameID = ${SCOPE.GameID}`], async () => {
    for (const ship of evaluateDeployment(await fleetOf(FLEET), { days: 300, cruise: 0.05 }).ships) assert.deepEqual([ship.clock.end.value, ship.supplies.use.value, ship.failure.state], [0, 0, 'untested'])
  })

  // ---- Deployment ----------------------------------------------------------------------------------------------------

  await planted('deployment: the share at both ends and the day it passes the plan', played, [`${awayFor(11.5)} where ShipID = ${FIRST}`, `${awayFor(13)} where ShipID = ${SECOND}`, `${awayFor(6)} where ShipID = ${THIRD}`, `${agedBy(0.5)} where FleetID = ${FLEET}`], async () => {
    const evaluation = evaluateDeployment(await fleetOf(FLEET), { days: 30, cruise: 0.5 })
    const [near, past, early] = [FIRST, SECOND, THIRD].map((id) => shipIn(evaluation, id))

    holds(near.deployment.shareNow, 11.5 / 12)
    holds(near.deployment.shareEnd, 12.5 / 12)
    holds(near.deployment.crossing, 15)
    assert.equal(near.budgets.deployment.status, 'not-met')
    holds(past.deployment.shareNow, 13 / 12)
    assert.equal(past.deployment.crossing.value, 0)
    holds(early.deployment.shareEnd, 7 / 12)
    assert.equal(early.budgets.deployment.status, 'met')
    assert.equal(evaluation.limiting.deployment.ship.key, SECOND)
    // Morale falls past the planned deployment, and with it the crew performance the chance counts.
    for (const [ship, share] of [[near, 12.5 / 12], [past, 14 / 12]]) {
      holds(ship.deployment.shareEnd, share)
      assert.ok(ship.failure.chanceNow.value > 0 && ship.failure.rateEnd.value > 0)
      isUnknown(ship.failure.chanceEnd)
      assert.equal(ship.failure.chanceEnd.inputs.missing.length, 1)
    }
    const row = storedShips(db, FLEET).get(THIRD)

    holds(early.failure.chanceEnd, row.MinConstructionPeriod / YEAR * row.BaseFailureChance * (0.5 + 30 / DAYS_PER_YEAR) * (2 - performance(row)))
    const strict = evaluateDeployment(await fleetOf(FLEET), { days: 30, cruise: 0.5, limits: { deploymentShare: 0.5 } })

    assert.equal(shipIn(strict, THIRD).budgets.deployment.status, 'not-met')
    holds(shipIn(strict, THIRD).deployment.crossing, 180)
  })

  // ---- Limits, checklist and charts ----------------------------------------------------------------------------------

  const threeLimits = [`${agedBy(0.1)}, LastShoreLeave = (select GameTime from FCT_Game where GameID = ${SCOPE.GameID}) - ${MONTH} where FleetID = ${FLEET}`, `update FCT_Ship set Fuel = 3000000 where ShipID = ${FIRST}`, `update FCT_Ship set CurrentMaintSupplies = 40 where ShipID = ${SECOND}`, `${awayFor(11.8)} where ShipID = ${THIRD}`]

  await planted('limiting: a different ship limits fuel, supplies and deployment, and the checklist and the charts agree with it', played, threeLimits, async () => {
    const basis = await fleetOf(FLEET)
    const evaluation = evaluateDeployment(basis, { cruise: 0.5, route: routeOf(basis, { returnTo: 'origin' }) })
    const series = deploymentSeries(evaluation)
    const stored = storedShips(db, FLEET)
    const soonest = (read) => [...stored.values()].reduce((worst, row) => (read(row) < read(worst) ? row : worst)).ShipID

    assert.equal(evaluation.limiting.fuel.ship.key, FIRST)
    assert.equal(soonest((row) => row.Fuel / hourly(row, 2000)), FIRST)
    assert.equal(evaluation.limiting.supplies.ship.key, SECOND)
    assert.equal(evaluation.limiting.deployment.ship.key, THIRD)
    const hours = oneWay * 2 / 2000 / HOUR
    const years = hours / 24 / DAYS_PER_YEAR
    const [first, second] = [FIRST, SECOND].map((id) => stored.get(id))
    const wanted = [['fuel', FIRST, hourly(first, 2000) * hours, 3000000, 'met'], ['fuelFull', null, hourly(second, 2000) * hours, second.FuelCapacity, 'met'], ['supplies', SECOND, spent(firstYear(db, second), 0.1, 0.1 + years), 40, 'not-met'], ['deployment', THIRD, 11.8 + hours / 24 / 30, 12, 'not-met']]

    evaluation.checklist.forEach(({ key, ship, required, actual, status }, index) => {
      const [budget, id, need, have, answer] = wanted[index]

      assert.deepEqual([key, status], [budget, answer])
      // The eight ships of one class last equally long on full tanks, so any of them can be named.
      if (id === null) assert.equal(stored.get(ship.key).ShipClassID, second.ShipClassID)
      else assert.equal(ship.key, id)
      holds(required, need, key)
      holds(actual, have, key)
    })

    const at = (days) => series.days.findIndex((day) => Math.abs(day - days) < 1e-9)
    const there = at(evaluation.mission.destinationDays.value)
    const home = series.days.length - 1

    assert.ok(there > 0)
    closeTo(series.days[home], evaluation.mission.days.value)
    const rows = [...stored.values()]

    closeTo(series.fleet.fuel[there], sum(rows, (row) => row.Fuel - hourly(row, 2000) * hours / 2))
    closeTo(series.fleet.fuel[home], sum(rows, (row) => row.Fuel - hourly(row, 2000) * hours))
    closeTo(series.fleet.fuelFull[home], sum(rows, (row) => row.FuelCapacity - hourly(row, 2000) * hours))
    closeTo(series.fleet.supplies[home], sum(rows, (row) => Math.max(0, row.CurrentMaintSupplies - spent(firstYear(db, row), 0.1, 0.1 + years))))
    for (const line of series.ships) {
      const row = stored.get(line.key)

      closeTo(line.fuel[0], row.Fuel)
      closeTo(line.fuel[there], row.Fuel - hourly(row, 2000) * hours / 2)
      closeTo(line.fuel[home], row.Fuel - hourly(row, 2000) * hours)
      closeTo(line.supplies[home], Math.max(0, row.CurrentMaintSupplies - spent(firstYear(db, row), 0.1, 0.1 + years)))
      closeTo(line.clock[home], 0.1 + years)
      closeTo(line.share[home], ((row.GameTime - row.LastShoreLeave) / MONTH + hours / 24 / 30) / row.PlannedDeployment)
    }
    // Two of the limits fall inside the mission, and the lines reach them on the day the table gives.
    const lineOf = (key) => series.ships.find((line) => line.key === key)
    const mark = (key) => series.marks.find((item) => item.key === key).days

    closeTo(mark('deployment'), 6)
    closeTo(lineOf(THIRD).share[at(6)], 1)
    assert.ok(Math.abs(lineOf(SECOND).supplies[at(mark('supplies'))]) < 1e-6)
    assert.ok(lineOf(SECOND).supplies[at(mark('supplies')) - 1] > 0)
  })

  // ---- What cannot be told -------------------------------------------------------------------------------------------

  const unsure = async (name, edits, keys, id = FIRST) => planted(`unknown: ${name}`, played, edits, async () => {
    const evaluation = evaluateDeployment(await fleetOf(FLEET), { days: 5 })
    const ship = shipIn(evaluation, id)

    assert.equal(evaluation.verdict, 'unknown')
    for (const key of ['fuel', 'supplies', 'deployment']) assert.equal(ship.budgets[key].status, keys.includes(key) ? 'unknown' : 'met', key)
    for (const key of keys) {
      assert.equal(checkFor(evaluation, key).status, 'unknown', key)
      assert.equal(evaluation.limiting[key].complete, false, key)
      assert.ok(checkFor(evaluation, key).unknown.some(({ name: shipName, reason }) => shipName === ship.name && reason), key)
    }
    if (keys.includes('fuel')) isUnknown(evaluation.fleet.fuel.end)
    if (keys.includes('supplies')) [ship.supplies.use, ship.supplies.end, evaluation.fleet.supplies.end, ship.failure.chanceEnd].forEach((result) => isUnknown(result))
    if (keys.includes('deployment')) [ship.deployment.end, ship.deployment.shareEnd, ship.failure.chanceEnd].forEach((result) => isUnknown(result))
  })
  const engineering = db.query('select p.ComponentID from FCT_ClassComponent p join FCT_ShipDesignComponents c on c.SDComponentID = p.ComponentID where p.ClassID = ? and c.ComponentTypeID = 31').get(CZECH).ComponentID

  await unsure('a ship under overhaul has no clock to leave with', [`update FCT_Ship set MaintenanceState = 2 where ShipID = ${FIRST}`], ['supplies'])
  await unsure('damaged engineering hides the failure rate', [`insert into FCT_DamagedComponent (GameID, ShipID, ComponentID, Number) values (${SCOPE.GameID}, ${FIRST}, ${engineering}, 1)`, `${agedBy(0.2)} where ShipID = ${FIRST}`], ['supplies'])
  await unsure('survivors aboard hide the deployment', [`insert into FCT_Survivors (GameID, RaceID, SpeciesID, ShipID, Crew) values (${SCOPE.GameID}, ${OTHER_RACE}, 1, ${FIRST}, 50)`], ['deployment'])
  const damage = (component) => `insert into FCT_DamagedComponent (GameID, ShipID, ComponentID, Number) values (${SCOPE.GameID}, ${FIRST}, ${component}, 1)`
  const czechPart = (type) => db.query('select p.ComponentID from FCT_ClassComponent p join FCT_ShipDesignComponents c on c.SDComponentID = p.ComponentID where p.ClassID = ? and c.ComponentTypeID = ? order by c.ComponentValue').get(CZECH, type).ComponentID
  // One boat bay holds 5 HS, and a class has quarters for 5 people for it. The game counts 20 once the ship is damaged.
  const boatBay = `insert into FCT_ClassComponent (GameID, ClassID, ComponentID, NumComponent, ChanceToHit) select GameID, ClassID, 33433, 1, ChanceToHit from FCT_ClassComponent where ClassID = ${CZECH} and ComponentID = ${engineering}`

  // 912 people for 12 months at 0.9 need 1,879 t, and the undamaged quarters have 1,880.
  await unsure('damaged quarters that no longer hold the crew hide the deployment', [damage(czechPart(2))], ['deployment'])
  await unsure('a damaged ship with a boat bay is crowded whatever part is damaged', [boatBay, damage(czechPart(15))], ['deployment'])
  for (const [name, edits] of [['damage that leaves the quarters whole', [damage(czechPart(15))]], ['a boat bay without any damage', [boatBay]]]) {
    await planted(`crowding: ${name} does not hide the deployment`, played, edits, async () => {
      const ship = shipIn(evaluateDeployment(await fleetOf(FLEET), { days: 5 }), FIRST)
      const row = storedShips(db, FLEET).get(FIRST)

      holds(ship.deployment.end, (row.GameTime - row.LastShoreLeave) / MONTH + 5 / 30)
      assert.equal(ship.budgets.deployment.status, 'met')
    })
  }
  await unsure('a Training command hides everything ahead', [`update FCT_NavalAdminCommand set AdminCommandTypeID = ${TRAINING_TYPE} where NavalAdminCommandID = (select ParentCommandID from FCT_Fleet where FleetID = ${FLEET})`], ['fuel', 'supplies', 'deployment'])

  await planted('unknown: a fleet that cannot move has no route, and its clocks still run through a duration', played, [`update FCT_Ship set OverhaulFactor = 0, CurrentMaintSupplies = 1 where ShipID = ${FIRST}`, `${agedBy(0.5)} where FleetID = ${FLEET}`], async () => {
    const basis = await fleetOf(FLEET)
    const [flown, waited] = [evaluateDeployment(basis, { route: routeOf(basis) }), evaluateDeployment(basis, { days: 73 })]

    assert.deepEqual([flown.status, waited.status, flown.verdict, waited.verdict], ['immobile', 'immobile', 'unknown', 'unknown'])
    // Supplies run short in the 73 days, and the fleet still has no verdict.
    assert.equal(checkFor(waited, 'supplies').status, 'not-met')
    assert.deepEqual(waited.reaches, { destination: null, home: null })
    isUnknown(flown.mission.days)
    isUnknown(flown.fleet.fuel.burn)
    isUnknown(waited.fleet.fuel.end)
    assert.equal(deploymentSeries(flown), null)
    holds(shipIn(waited, SECOND).clock.end, 0.7)
  })

  await check('unknown: no destination, a place that is gone and a place no route reaches give no figures ahead', async () => {
    const basis = await fleetOf(FLEET)
    const far = { ...epsilon, key: 'system:1', SystemID: 1 }
    const cases = [[undefined, 'incomplete'], [{ key: 'colony:1', name: 'Gone', unavailable: true }, 'unavailable'], [far, 'noroute']]

    for (const [destination, status] of cases) {
      const evaluation = evaluateDeployment(basis, { route: missionRoute(basis, { destination, jumpPoints, facts }) })

      assert.equal(evaluation.status, status)
      assert.equal(evaluation.verdict, 'unknown')
      assert.ok(evaluation.reasons.length > 0)
      isUnknown(evaluation.mission.days)
      isUnknown(evaluation.fleet.fuel.end)
      holds(evaluation.fleet.fuel.now, sum([...storedShips(db, FLEET).values()], ({ Fuel }) => Fuel))
    }
    const idle = evaluateDeployment(basis, {})

    assert.deepEqual([idle.status, idle.verdict], ['incomplete', 'unknown'])
  })

  // ---- Classes and plans ---------------------------------------------------------------------------------------------

  const planContext = await loadPlanContext(database, SCOPE)
  const uuid = '11111111-2222-4333-8444-555555555555'
  const longer = { ...planOf(planContext.classById.get(CZECH)), name: 'Longer', months: 24 }
  const planned = planOf(planContext.classById.get(CZECH))
  const planEntries = [{ uuid, name: 'Refit', payload: { alternatives: [planned, longer] }, issues: [] }]
  const classRow = db.query('select * from FCT_ShipClass where ShipClassID = ?').get(CZECH)

  await check('class: it has no clock, stock or shore leave of its own, and full tanks are still worked out', async () => {
    const evaluation = evaluateDeployment(await load(played, SCOPE, { type: 'class', id: CZECH }, { planContext }), { days: 20 })
    const [ship] = evaluation.ships
    const need = classRow.EnginePower * classRow.FuelEfficiency * 24 * 20

    for (const result of [ship.fuel.now, ship.fuel.end, ship.clock.now, ship.clock.end, ship.supplies.now, ship.supplies.use, ship.deployment.now, ship.deployment.shareEnd, ship.failure.chanceNow]) isUnknown(result)
    assert.equal(evaluation.speed.top, classRow.MaxSpeed)
    holds(ship.fuel.full.end, classRow.FuelCapacity - need)
    holds(ship.budgets.fuelFull.lasts, classRow.FuelCapacity / (need / 20))
    assert.deepEqual(evaluation.checklist.map(({ status }) => status), ['unknown', 'met', 'unknown', 'unknown'])
    assert.equal(evaluation.verdict, 'unknown')
  })

  await check('class: what the scenario states is used and stays an assumption', async () => {
    const state = { clockYears: 0.5, deploymentMonths: 3, fuelShare: 0.5, supplyShare: 1 }
    const evaluation = evaluateDeployment(await load(played, SCOPE, { type: 'class', id: CZECH }, { planContext, state }), { days: 36.5, cruise: 0.25 })
    const [ship] = evaluation.ships
    const first = repairCost(db, CZECH) * classRow.BaseFailureChance / 100

    holds(ship.fuel.now, classRow.FuelCapacity / 2)
    assert.equal(ship.fuel.now.status, 'assumed')
    holds(ship.clock.end, 0.6)
    holds(ship.supplies.end, classRow.MaintSupplies - spent(first, 0.5, 0.6))
    holds(ship.deployment.shareEnd, (3 + 36.5 / 30) / 12)
    holds(ship.failure.chanceEnd, 430000 / YEAR * classRow.BaseFailureChance * 0.6)
    assert.equal(evaluation.verdict, 'met')
  })

  await check('class: with its fuel not stated, an arrival that full tanks do not reach has no clock, supplies or deployment', async () => {
    const state = { clockYears: 0.1, deploymentMonths: 1, supplyShare: 1 }
    const basis = await load(played, SCOPE, { type: 'class', id: CZECH }, { planContext, state })
    const rate = classRow.EnginePower * classRow.FuelEfficiency
    // There and back again are 40 days at full speed. Full tanks last 62 days, and a tank cut to 30 days ends on the way back.
    const short = { ...basis, ships: basis.ships.map((ship) => ({ ...ship, fuelCapacity: { ...ship.fuelCapacity, value: rate * 24 * 30 } })) }
    const [enough, dry] = [basis, short].map((flown) => evaluateDeployment(flown, { route: routeOf(flown, { origin: earth, returnTo: 'origin' }) }))
    const ends = ({ clock, supplies, deployment }) => [clock.end, supplies.use, supplies.end, deployment.end, deployment.shareEnd]

    assert.deepEqual([enough.stop, enough.stopFull, dry.stop], [null, null, null])
    holds(enough.ships[0].clock.end, 0.1 + oneWay * 2 / 4000 / YEAR)
    ends(enough.ships[0]).forEach((result) => assert.ok(result.value !== null))
    holds(dry.stopFull.days, 30)
    assert.equal(dry.stopFull.leg, 1)
    for (const result of ends(dry.ships[0])) {
      isUnknown(result)
      assert.ok(result.inputs.missing.includes(dry.stopFull.reason))
    }
    assert.equal(dry.verdict, 'unknown')
    const series = deploymentSeries(dry, { keys: [0] })

    series.days.forEach((day, index) => assert.equal(series.ships[0].clock[index] !== null, day <= 30 + 1e-6, `day ${day}`))
    assert.deepEqual(series.marks.map(({ key }) => key), ['destination', 'fuelFull'])
  })

  await check('plan: an alternative of a saved plan is flown, and one that is not there is missing', async () => {
    const state = { deploymentMonths: 6 }
    const flown = await load(played, SCOPE, { type: 'plan', uuid, alternative: 2 }, { planContext, planEntries, state })

    holds(evaluateDeployment(flown, { days: 30 }).ships[0].deployment.shareEnd, 7 / 24)
    for (const subject of [{ type: 'plan', uuid, alternative: 3 }, { type: 'plan', uuid: uuid.replace('1', '2'), alternative: 1 }]) {
      const evaluation = evaluateDeployment(await load(played, SCOPE, subject, { planContext, planEntries }), { days: 30 })

      assert.deepEqual([evaluation.status, evaluation.verdict, evaluation.ships.length, evaluation.reasons.length], ['missing', 'unknown', 0, 1])
    }
  })

  await check('class: a mission of a class needs a start, and flies from it', async () => {
    const basis = await load(played, SCOPE, { type: 'class', id: CZECH }, { planContext })

    assert.equal(routeOf(basis).status, 'incomplete')
    holds(routeOf(basis, { origin: earth }).km, oneWay)
  })

  await check('class: the deployment check of every class is the one the game stored', async () => {
    const wanted = db.query('select ShipClassID, MoraleCheckRequired from FCT_ShipClass where GameID = ? and RaceID = ? and PlannedDeployment > 0').all(SCOPE.GameID, SCOPE.RaceID)

    assert.ok(wanted.some(({ MoraleCheckRequired }) => MoraleCheckRequired) && wanted.some(({ MoraleCheckRequired }) => !MoraleCheckRequired))
    for (const { ShipClassID, MoraleCheckRequired } of wanted) {
      const [ship] = (await load(played, SCOPE, { type: 'class', id: ShipClassID }, { planContext })).ships

      assert.equal(ship.deployment.mode, MoraleCheckRequired ? 'checked' : 'exempt', `class ${ShipClassID}`)
    }
  })

  // ---- Fleets and classes that are not there -------------------------------------------------------------------------

  const foreignFleet = db.query('select f.FleetID from FCT_Fleet f join FCT_Ship s on s.FleetID = f.FleetID where f.GameID = ? and f.RaceID = ? limit 1').get(SCOPE.GameID, OTHER_RACE).FleetID
  const foreignClass = db.query('select ShipClassID from FCT_ShipClass where GameID = ? and RaceID = ? limit 1').get(SCOPE.GameID, OTHER_RACE).ShipClassID
  const missing = async (subject, status = 'missing') => {
    const evaluation = evaluateDeployment(await load(played, SCOPE, subject, { planContext }), { days: 10 })

    assert.deepEqual([evaluation.status, evaluation.verdict, evaluation.ships.length], [status, 'unknown', 0])
    assert.equal(deploymentSeries(evaluation), null)
  }

  await check('missing: another race\'s fleet and class are not found', async () => {
    await missing({ type: 'fleet', id: foreignFleet })
    await missing({ type: 'class', id: foreignClass })
  })
  await planted('missing: a deleted fleet is missing', played, [`delete from FCT_Ship where FleetID = ${FLEET}`, `delete from FCT_Fleet where FleetID = ${FLEET}`], () => missing({ type: 'fleet', id: FLEET }))
  await planted('missing: a fleet with no ships is empty', played, [`delete from FCT_Ship where FleetID = ${FLEET}`], () => missing({ type: 'fleet', id: FLEET }, 'empty'))

  // ---- Records -------------------------------------------------------------------------------------------------------

  const files = new Map()
  const storage = {
    open: (campaignId) => ({
      get store() {
        return JSON.parse(files.get(campaignId) || '{}')
      },
      update(change) {
        files.set(campaignId, JSON.stringify(change(this.store)))
      },
    }),
    registry: () => ({}),
    writable: async () => true,
  }
  const registry = createAdapterRegistry()

  registerDeployments(registry.register)
  // The repository lists records by the time they were made and, within one millisecond, by their random uuid. The checks below name records by their place in the list, so each write gets its own moment.
  let moment = 0
  const repository = createRepository({ storage, adapters: registry, now: () => ++moment })
  const here = { campaignId: 'c1', branchId: 'b1', RaceID: SCOPE.RaceID, gameTime: 100 }
  const places = [earth, epsilon]
  const objects = await loadDeploymentObjects(database, SCOPE, { planEntries, places })
  const limits = { fuelReserve: 0.1, supplyReserve: 0, deploymentShare: 1 }
  const payload = { name: 'Picket', subject: { type: 'fleet', id: FLEET }, cruise: 0.5, from: null, to: epsilon.key, days: null, returnTo: 'origin', limits, state: null }
  const ofClass = { ...payload, name: 'Czech patrol', subject: { type: 'class', id: CZECH }, from: earth.key, returnTo: epsilon.key, state: { clockYears: 0, deploymentMonths: null, fuelShare: 1, supplyShare: null } }
  const ofPlan = { ...payload, name: 'Refit patrol', subject: { type: 'plan', uuid, alternative: 2 }, to: null, days: 90 }
  const read = (scope = here, found = objects) => readDeployments(repository, scope, found)

  await check('records: a fleet, a class and a plan are kept with their inputs and names, and read back linked', async () => {
    for (const item of [payload, ofClass, ofPlan]) assert.equal((await saveDeployment(repository, here, objects, { payload: item })).ok, true, item.name)
    const { entries, notes } = read()
    const [fleet, shipClass] = entries

    assert.deepEqual(notes, [])
    assert.deepEqual(entries.map(({ name, checked, issues }) => [name, checked, issues.length]), [['Picket', true, 0], ['Czech patrol', true, 0], ['Refit patrol', true, 0]])
    assert.deepEqual({ ...fleet.payload, names: undefined }, { ...payload, names: undefined })
    assert.deepEqual(fleet.payload.names, { subject: 'Sol Defence', alternative: null, from: null, to: 'Epsilon Eridani III', returnTo: null })
    assert.deepEqual(entries[2].payload.names, { subject: 'Refit', alternative: 'Longer', from: null, to: null, returnTo: null })
    assert.deepEqual(shipClass.payload.names, { subject: 'Czech Republic', alternative: null, from: 'Earth', to: 'Epsilon Eridani III', returnTo: 'Epsilon Eridani III' })
    assert.ok(read(here, null).entries.every(({ checked }) => !checked))
  })

  await check('records: stops are kept with the names of their places, and a record without them reads as it was', async () => {
    const stops = [{ place: earth.key, phase: 'out', orders: ['refuel'], days: null, rest: true }, { place: epsilon.key, phase: 'back', orders: ['resupply', 'overhaul'], days: 12.5, rest: false }]
    const kept = await saveDeployment(repository, here, objects, { payload: { ...payload, name: 'With stops', stops } })
    const entries = read().entries
    const entry = entries.find(({ name }) => name === 'With stops')
    const old = entries.find(({ name }) => name === 'Picket')

    assert.equal(kept.ok, true, kept.message)
    assert.deepEqual([entry.stops, entry.payload.names.stops, entry.issues, entry.checked], [stops, ['Earth', 'Epsilon Eridani III'], [], true])
    assert.deepEqual([old.stops, Object.hasOwn(old.payload, 'stops'), old.issues], [[], false, []])
    const lost = { ...objects, place: new Map([...objects.place].filter(([key]) => key !== earth.key)) }

    assert.deepEqual(read(here, lost).entries.find(({ name }) => name === 'With stops').issues.map(({ name, status }) => [name, status]), [['Earth', 'missing']])
    // A contact that moved to another system is the same one. A place of another kind under its key is not.
    const seen = (item) => ({ ...objects, place: new Map([...objects.place, ['contact:1', { key: 'contact:1', kind: 'contact', name: 'Unknown ship', SystemID: 1, ...item }]]) })

    assert.equal((await saveDeployment(repository, here, seen({}), { payload: { ...payload, name: 'Contact', stops: [{ ...stops[0], place: 'contact:1' }] } })).ok, true)
    const issuesOf = (item) => read(here, seen(item)).entries.find(({ name }) => name === 'Contact').issues.map(({ status }) => status)

    assert.deepEqual([issuesOf({ SystemID: 2 }), issuesOf({ kind: 'system' })], [[], ['changed']])
    assert.equal((await deleteDeployment(repository, here, read(here, seen({})).entries.find(({ name }) => name === 'Contact'))).ok, true)
    const named = { ...payload, names: { subject: null, alternative: null, from: null, to: null, returnTo: null, stops: [null] } }
    const [good] = stops
    const bad = [{ stops: [{ ...good, orders: [], rest: false }] }, { stops: [{ ...good, orders: ['refuel', 'refuel'] }] }, { stops: [{ ...good, orders: ['shoreLeave'] }] }, { stops: [{ ...good, rest: null }] }, { stops: [{ ...good, phase: 'there' }] }, { stops: [{ ...good, place: 'nowhere:1' }] }, { stops: [{ ...good, days: 0 }] }, { stops: [{ place: earth.key, phase: 'out', services: ['refuel'], days: null }] }, { stops: [good], to: null, days: 5 }, { stops: [good, good] }, { stops: null }]

    assert.deepEqual(deploymentProblems({ ...named, stops: [good] }), [])
    for (const change of bad) assert.ok(deploymentProblems({ ...named, ...change }).length > 0, JSON.stringify(change))
    assert.equal((await deleteDeployment(repository, here, entry)).ok, true)
  })

  await check('records: another race, campaign or branch neither lists nor changes a record', async () => {
    const [entry] = read().entries

    for (const change of [{ RaceID: OTHER_RACE }, { campaignId: 'c2' }, { branchId: 'b2' }]) {
      const scope = { ...here, ...change }

      assert.deepEqual(read(scope).entries, [])
      assert.equal((await deleteDeployment(repository, scope, entry)).code, 'not-found')
      assert.equal((await saveDeployment(repository, scope, objects, { entry, payload })).code, 'not-found')
    }
    assert.equal(read().entries.length, 3)
  })

  await planted('records: a fleet that is gone, a class that changed and a place that is gone are named, and stay named after a save', played, [`delete from FCT_Fleet where FleetID = ${FLEET}`, `update FCT_ShipClass set FuelCapacity = FuelCapacity + 1000 where ShipClassID = ${CZECH}`], async () => {
    const found = await loadDeploymentObjects(database, SCOPE, { planEntries: [], places: [earth] })
    const told = () => read(here, found).entries.map(({ issues }) => issues.map(({ type, name, status }) => `${type} ${name} ${status}`))
    const wanted = [['fleet Sol Defence missing', 'place Epsilon Eridani III missing'], ['class Czech Republic changed', 'place Epsilon Eridani III missing'], ['plan Longer missing']]

    assert.deepEqual(told(), wanted)
    const [entry, shipClass] = read(here, found).entries

    assert.equal((await saveDeployment(repository, here, found, { entry, payload: { ...payload, cruise: 0.6 } })).ok, true)
    assert.deepEqual(told(), wanted)
    assert.equal((await saveDeployment(repository, here, found, { payload })).code, 'unknown-part')
    assert.equal((await saveDeployment(repository, here, found, { entry: shipClass, payload: { ...ofClass, to: earth.key, returnTo: 'none' }, accept: true })).ok, true)
    assert.deepEqual(told()[1], [])
  })

  await check('records: an alternative is found again by its name, and any other alternative in its place is reported', async () => {
    const named = (name, months = 12) => ({ ...planned, name, months })
    // The record is of the second alternative, Longer. Each case gives the plan as it is now, then the position to fly and the status of the link.
    const cases = [
      ['nothing changed', [named('First'), named('Longer', 24)], 2, null],
      ['edited under its name', [named('First'), named('Longer', 36)], 2, null],
      ['the one before it removed', [named('Longer', 24)], 1, null],
      ['reordered', [named('Longer', 24), named('First'), named('Third')], 1, null],
      ['renamed', [named('First'), named('Longest', 24)], 2, 'changed'],
      ['removed, with another moved up', [named('First'), named('Third')], 2, 'changed'],
      ['removed, with nothing in its place', [named('First')], 2, 'missing'],
      ['its name shared', [named('Longer'), named('Longer', 24)], 2, 'changed'],
      ['its name shared elsewhere', [named('Longer'), named('First'), named('Longer', 24)], 1, 'changed'],
    ]

    for (const [what, alternatives, position, status] of cases) {
      const found = await loadDeploymentObjects(database, SCOPE, { planEntries: [{ ...planEntries[0], payload: { alternatives } }], places })
      const entry = read(here, found).entries.find(({ name }) => name === 'Refit patrol')

      assert.equal(entry.subject.alternative, position, what)
      assert.deepEqual(entry.issues.map((issue) => [issue.name, issue.status]), status ? [['Longer', status]] : [], what)
    }
  })

  await check('records: a plan whose alternatives share a name is reported from its first save, and a move is kept by the next one', async () => {
    const withPlans = (alternatives) => loadDeploymentObjects(database, SCOPE, { planEntries: [{ ...planEntries[0], payload: { alternatives } }], places })
    const twins = await withPlans([longer, longer])
    const kept = async (found, options) => {
      const saved = await saveDeployment(repository, here, found, options)

      assert.equal(saved.ok, true, saved.message)
      return read(here, found).entries.find(({ uuid: id }) => id === saved.record.uuid)
    }
    const twin = await kept(twins, { payload: { ...ofPlan, name: 'Twin' } })

    assert.deepEqual(twin.issues.map(({ status }) => status), ['changed'])
    assert.equal((await deleteDeployment(repository, here, twin)).ok, true)
    const swapped = await withPlans([longer, planned])
    const entry = read(here, swapped).entries.find(({ name }) => name === 'Refit patrol')
    const moved = await kept(swapped, { entry, payload: { ...ofPlan, subject: entry.subject } })

    assert.deepEqual([moved.payload.subject.alternative, moved.payload.names.alternative, moved.issues], [1, 'Longer', []])
  })

  await check('records: picking another alternative writes its position and its name, and a notice outlives an edit that picks none', async () => {
    const withPlans = (alternatives) => loadDeploymentObjects(database, SCOPE, { planEntries: [{ ...planEntries[0], payload: { alternatives } }], places })
    const other = { ...planned, name: 'Other' }
    const reordered = await withPlans([longer, other])
    const entryIn = (found, id) => read(here, found).entries.find((entry) => entry.uuid === id)
    const made = await saveDeployment(repository, here, objects, { payload: { ...ofPlan, name: 'Picked' } })
    const { uuid: id } = made.record
    const before = entryIn(reordered, id)

    assert.deepEqual([before.payload.subject.alternative, before.subject.alternative], [2, 1])
    assert.equal((await saveDeployment(repository, here, reordered, { entry: before, payload: { ...ofPlan, name: 'Picked' } })).ok, true)
    const after = entryIn(reordered, id)

    assert.deepEqual([after.subject.alternative, after.payload.subject.alternative, after.payload.names.alternative, after.issues], [2, 2, 'Other', []])
    const renamed = await withPlans([longer, { ...other, name: 'Another' }])
    const told = entryIn(renamed, id)

    assert.equal((await saveDeployment(repository, here, renamed, { entry: told, payload: { ...ofPlan, name: 'Picked', days: 30, subject: told.subject } })).ok, true)
    assert.deepEqual(entryIn(renamed, id).issues.map(({ name, status }) => [name, status]), [['Other', 'changed']])
    assert.equal((await deleteDeployment(repository, here, entryIn(renamed, id))).ok, true)
  })

  const geo = { key: `fleet:${GEO}`, kind: 'fleet', group: 'fleet', name: 'Geo 1', SystemID: 27902, Xcor: 0, Ycor: 0 }

  await check('records: a fleet or colony as a place is the same while it is the same fleet or colony, wherever the fleet is', async () => {
    const found = await loadDeploymentObjects(database, SCOPE, { planEntries, places: [...places, geo] })
    const { record } = await saveDeployment(repository, here, found, { payload: { ...payload, name: 'Meeting', to: geo.key, returnTo: epsilon.key } })
    const statusAfter = async (edits, moved = geo) => {
      db.run('begin')
      try {
        edits.forEach((sql) => assert.ok(db.query(sql).run().changes > 0, sql))
        const now = await loadDeploymentObjects(database, SCOPE, { planEntries, places: [...places, moved] })

        return read(here, now).entries.find(({ uuid: id }) => id === record.uuid).issues.map(({ name, status }) => `${name} ${status}`)
      } finally {
        db.run('rollback')
      }
    }

    assert.deepEqual(await statusAfter([`update FCT_Fleet set SystemID = 27445 where FleetID = ${GEO}`], { ...geo, SystemID: 27445 }), [])
    assert.deepEqual(await statusAfter([`update FCT_FleetHistory set GameTime = GameTime + 5 where FleetID = ${GEO} and Description like 'Created on%'`]), ['Geo 1 changed'])
    // The ID is now that of a colony on another body of the same system.
    assert.deepEqual(await statusAfter([`update FCT_Population set SystemBodyID = SystemBodyID + 1 where PopulationID = ${EPSILON}`]), ['Epsilon Eridani III changed'])
    assert.deepEqual(await statusAfter([`delete from FCT_Fleet where FleetID = ${GEO}`]), ['Geo 1 missing'])
    const entry = read(here, found).entries.find(({ uuid: id }) => id === record.uuid)

    assert.equal((await deleteDeployment(repository, here, entry)).ok, true)
  })

  await check('records: a stale edit is refused, a later record is marked and moved, and a deleted one is gone', async () => {
    const [entry] = read().entries

    assert.equal((await saveDeployment(repository, here, objects, { entry, payload: { ...payload, cruise: 0.7 } })).ok, true)
    const stale = await saveDeployment(repository, here, objects, { entry, payload: { ...payload, cruise: 0.8 } })

    assert.deepEqual([stale.code, stale.stored.cruise], ['revision-conflict', 0.7])
    const earlier = { ...here, gameTime: 50 }
    const [ahead] = read(earlier).entries

    assert.equal(ahead.ahead, true)
    assert.equal((await moveDeployment(repository, earlier, ahead)).ok, true)
    assert.equal(read(earlier).entries.find(({ uuid: id }) => id === ahead.uuid).ahead, false)
    const [last] = read().entries

    assert.equal((await deleteDeployment(repository, here, last)).ok, true)
    assert.ok(!read().entries.some(({ uuid: id }) => id === last.uuid))
  })

  await check('records: a payload that mixes or misses its parts is refused', () => {
    const names = { subject: null, alternative: null, from: null, to: null, returnTo: null }
    const bad = [{ name: ' ' }, { subject: { type: 'scenario', uuid } }, { subject: { type: 'plan', uuid, alternative: 4 } }, { cruise: 0 }, { cruise: 1.1 }, { from: earth.key }, { days: 5 }, { to: 'colony:x' }, { returnTo: null }, { limits: { ...limits, fuelReserve: 2 } }, { limits: { ...limits, deploymentShare: 0 } }, { state: ofClass.state }, { extra: 1 }, { to: null, days: 5, returnTo: earth.key }]

    assert.deepEqual(deploymentProblems({ ...payload, names }), [])
    for (const change of bad) assert.ok(deploymentProblems({ ...payload, names, ...change }).length > 0, JSON.stringify(change))
  })
}

// ---- Stops -------------------------------------------------------------------------------------------------------------

const LUNA = 52548
const CETI = 52587
const SOL = 27445
const ERIDANI = 27881
// The jump point pair from Epsilon Eridani to YZ Ceti.
const [CETI_POINT, ERIDANI_POINT] = [76419, 76450]
// The tanker Maldives 001 stands in orbit of Earth with no more than the minimum of its class.
const TANKER = 624566
const RATE = 50000
const NOTHING_KEPT = { colony: () => null, ship: () => null, supplies: () => null }

// For a 1,000-tonne ship under full cover a five-day cycle costs 1.25 MSP in ordinary upkeep or 5 in overhaul. The transfer-only case has a spaceport but no maintenance.
const berth = (orders, { age = 10, months = 2, supplies = 60, stock = 100, fuelHours = 2, tanker = false, supplyShip = false, maintenance = true, days = null, levels = startLevels(), stayChain = null } = {}) => {
  const place = { key: 'colony:1', kind: 'colony', name: 'Port', SystemID: 1, Xcor: 0, Ycor: 0 }
  const colony = { ...place, PopulationID: 1, SystemBodyID: 1, MaintenanceStockpile: stock, MaintenanceFacilities: maintenance ? 1 : 0, ShuttleCapacity: 1, MaintenanceCapacity: 1000, Efficiency: 1, CapacityModifier: 1, RefuellingPoints: 1, FuelStockpile: tanker ? 0 : 1e7 }
  const donor = { FleetID: 2, OrbitBodyID: 1, LastMoveTime: 0, FirstOrderStationary: 1 }
  const tankers = { ...donor, ships: [{ ShipID: 2, FuelTanker: 1, TransferSystems: 1, UndamagedTransfer: 1, RefuellingRate: RATE, MinimumFuel: 0, Fuel: 1e7, FuelCapacity: 1e7 }] }
  const stores = { ...donor, ships: [{ ShipID: 3, SupplyShip: 1, ShuttleStrength: 1, ShuttleTechnology: 1, MinimumSupplies: 0, CurrentMaintSupplies: 100, Size: 20 }] }
  const sites = { colonies: [colony], rates: { MaxRefuellingRate: RATE }, fleets: tanker ? [tankers] : [] }
  const sources = { colonies: [colony], fleets: supplyShip ? [stores] : [] }
  const services = { sites, sources, gameTime: YEAR, colonies: [colony], census: new Map(), recreation: [{ ...place, FleetID: 3, modules: 1 }], ships: [], modes: new Map(), maintenanceCapacity: 1000, economicModifier: 1, noOverhauls: false }
  const row = { ShipID: 1, Size: 20, Cost: 365, Commercial: 0, MaintSupplies: 100, FuelCapacity: RATE * fuelHours, ShuttleStrength: 0, ShuttleTechnology: 1 }
  const ship = { key: 1, name: 'Ship', row, participant: { ship: row }, maintenance: row, flow: { mode: 'support', firstYear: 0, deploymentLimited: true, recovery: 9 }, state: { fuel: 0, fuelFull: row.FuelCapacity, age: age / 365, months, supplies } }

  return serveStop({ place, orders, days, rest: false }, [ship], levels, { services, reserves: NOTHING_KEPT, fleetId: 1, modules: { maintenance: false, recreation: false }, training: false, cycle: 5 * DAY, since: 0, stayChain })
}

await check('stops: a five-day transfer spends ordinary upkeep before the overhaul takes its first cycle', () => {
  for (const stock of [0, 5]) {
    const short = berth(['refuel', 'overhaul'], { fuelHours: 120, age: 20, supplies: 5 - stock, stock })
    const enough = berth(['refuel', 'overhaul'], { fuelHours: 120, age: 20, supplies: 6.25 - stock, stock })

    assert.deepEqual([short.seconds, short.services[1].permission], [null, 'unknown'])
    assert.deepEqual([enough.seconds, enough.services[1].permission], [15 * DAY, 'allowed'])
    closeTo(enough.services[1].needsDays.atLeast, 15)
    closeTo(enough.effects.get(1).used.at(-1).value, 6.25 - stock)
  }
})

await check('stops: a blocked resupply after overhaul preserves the clock reset, shore leave and MSP draw', () => {
  for (const orders of [['overhaul'], ['overhaul', 'resupply']]) {
    const stay = berth(orders, { stock: 0 })
    const { ages, months, used } = stay.effects.get(1)

    assert.equal(stay.seconds, 10 * DAY)
    if (orders.length === 2) assert.equal(stay.services[1].permission, 'blocked')
    assert.ok(ages && months && used, 'the completed cycles must still count after the last order')
    closeTo(ages[1].value, 0)
    closeTo(ages.at(-1).value, 0)
    closeTo(months[1].value, 15 / 30)
    closeTo(months.at(-1).value, 0)
    closeTo(used.at(-1).value, 6.25)
  }
})

await check('stops: two three-day stays recover one cycle of leave and upkeep and charge two cycles at most', () => {
  const levels = startLevels()
  const first = berth([], { days: 3, stock: 0, levels })
  const second = berth([], { days: 3, stock: 0, age: 13, months: 63 / 30, supplies: 58.75, levels, stayChain: { elapsed: 3 * DAY, charged: 1 } })
  const whole = berth([], { days: 6, stock: 0 })

  assert.deepEqual([first.cycles, first.cyclesCharged, second.cycles, second.cyclesCharged], [0, 1, 1, 1])
  for (const [stay, at] of [[whole, 5 * DAY], [second, 2 * DAY]]) {
    const { ages, months, used } = stay.effects.get(1)

    assert.deepEqual([ages[1].at, months[1].at], [at, at])
    closeTo(ages[1].value, 10 / 365)
    closeTo(months[1].value, 15 / 30)
    closeTo(used.at(-1).value, stay === whole ? 2.5 : 1.25)
  }
  const exact = berth([], { days: 4, stock: 0, age: 11, months: 16 / 30, supplies: 57.5, levels, stayChain: { elapsed: 6 * DAY, charged: 2 } })

  assert.deepEqual([exact.cycles, exact.cyclesCharged, exact.effects.get(1).used.at(-1).value], [1, 0, 0])
  closeTo(exact.effects.get(1).ages[1].value, 10 / 365)
})

await check('stops: a four-hour resupply and two-hour refuel overlap only at a colony, in either order', () => {
  for (const orders of [['refuel', 'resupply'], ['resupply', 'refuel']]) {
    const together = berth(orders, { maintenance: false })

    assert.deepEqual([together.transfer, together.fuelStart, together.supplyStart, together.fuelling, together.supplying], [4 * HOUR, 0, 0, 2 * HOUR, 4 * HOUR])
    for (const source of [{ tanker: true }, { supplyShip: true, stock: 0 }, { tanker: true, supplyShip: true, stock: 0 }]) {
      const sequential = berth(orders, { ...source, days: 1, maintenance: false })

      assert.deepEqual([sequential.transfer, sequential.fuelStart, sequential.supplyStart], [6 * HOUR, orders[0] === 'refuel' ? 0 : 4 * HOUR, orders[0] === 'resupply' ? 0 : 2 * HOUR])
      assert.deepEqual([Boolean(sequential.fuelBound), Boolean(sequential.suppliesBound)], [Boolean(source.tanker), Boolean(source.supplyShip)])
    }
  }
})

await check('stops: all six service sequences place the overhaul between the right transfer windows', () => {
  // At age ten days one full cycle clears the clock, then one is kept for the margin.
  const work = 10 * DAY
  const fuel = 2 * HOUR
  const stores = 4 * HOUR

  for (const [orders, fuelStart, supplyStart, seconds] of [
    [['refuel', 'resupply', 'overhaul'], 0, 0, stores + work],
    [['resupply', 'refuel', 'overhaul'], 0, 0, stores + work],
    [['overhaul', 'refuel', 'resupply'], work, work, work + stores],
    [['overhaul', 'resupply', 'refuel'], work, work, work + stores],
    [['refuel', 'overhaul', 'resupply'], 0, fuel + work, fuel + work + stores],
    [['resupply', 'overhaul', 'refuel'], stores + work, 0, stores + work + fuel],
  ]) {
    const stay = berth(orders)

    assert.deepEqual([stay.fuelStart, stay.supplyStart, stay.seconds], [fuelStart, supplyStart, seconds], orders.join())
  }
  const later = berth(['refuel', 'overhaul', 'resupply'], { supplyShip: true, stock: 0, days: 12 })
  const earlier = berth(['resupply', 'overhaul', 'refuel'], { supplyShip: true, stock: 0, days: 12 })

  assert.deepEqual([later.seconds, later.supplyStart, later.services[1].permission], [12 * DAY, fuel + work, 'allowed'])
  closeTo(later.supplied.get(1), 40 + 1.25 + 5 + 1.25)
  assert.deepEqual([earlier.seconds, earlier.needsDays.kind], [null, 'overhaul'])
})

const onStops = async () => {
  const { db, database } = played
  const [earth, luna, epsilon, ceti] = [EARTH, LUNA, EPSILON, CETI].map((id) => placeOf(db, id))
  const point = (id) => db.query('select Xcor, Ycor from FCT_JumpPoint where WarpPointID = ?').get(id)
  const away = (a, b) => Math.hypot(a.Xcor - b.Xcor, a.Ycor - b.Ycor)
  const earthToEpsilon = () => away(earth, point(SOL_POINT)) + away(point(EPSILON_POINT), epsilon)
  const epsilonToCeti = () => away(epsilon, point(CETI_POINT)) + away(point(ERIDANI_POINT), ceti)
  const out = (at, orders, days = null, rest = false) => ({ place: at, phase: 'out', orders, days, rest })
  const back = (at, orders, days = null, rest = false) => ({ place: at, phase: 'back', orders, days, rest })
  // The shortest construction cycle in days, and the cycles a stay counts for the clocks and for the supplies.
  const cycle = db.query('select MinConstructionPeriod as seconds from FCT_Game where GameID = ?').get(SCOPE.GameID).seconds / DAY
  const counted = (days) => Math.floor(days / cycle)
  const most = (days) => Math.ceil(days / cycle)
  // A mission flown on what the save, with its planted rows, holds.
  const fly = async (route, { subject = { type: 'fleet', id: FLEET }, state = null, reserves = NOTHING_KEPT, ...options } = {}) => {
    const [basis, jumpPoints, facts, services] = await Promise.all([load(played, SCOPE, subject, { state, planContext: subject.type === 'class' ? await loadPlanContext(database, { ...SCOPE, generation: 1 }) : null }), loadJumpPoints(database, SCOPE), loadPositionFacts(database, SCOPE), loadMissionServices(database, SCOPE)])

    return evaluateDeployment(basis, { route: missionRoute(basis, { jumpPoints, facts, ...route }), services, reserves, ...options })
  }
  const plain = (value) => JSON.parse(JSON.stringify(value))
  const partsAddUp = ({ mission: { time } }) => holds(time.total, time.sea.value + time.transfer.value + time.waiting.value + time.recovery.value, 'the parts of the time')
  const stagesOf = (ship, leg) => ship.stops.find((stop) => stop.leg === leg)
  const serviceOf = (evaluation, leg, key) => evaluation.mission.segments[leg].services.find((service) => service.key === key)
  const drive = earthToEpsilon() / 4000 / DAY
  const reasonIn = (result, text) => assert.ok(result.inputs.missing.some((reason) => reason.includes(text)), `${result.inputs.missing} does not name ${text}`)

  await check('stops: a mission with an empty list of stops gives what one without a list gives', async () => {
    for (const returnTo of ['none', 'origin']) {
      const [without, empty] = [await fly({ destination: epsilon, returnTo }), await fly({ destination: epsilon, returnTo, stops: [] })]

      assert.deepEqual(plain(empty), plain(without))
      assert.deepEqual(deploymentSeries(empty), deploymentSeries(without))
      assert.deepEqual([empty.blind, empty.ships[0].stops.length], [null, 0])
      holds(empty.mission.time.waiting, 0)
      holds(empty.mission.time.total, empty.mission.time.nominal.value)
      holds(empty.mission.days, drive * (returnTo === 'origin' ? 2 : 1))
    }
  })

  await planted('stops: a refill fills the tanks once, moves the later arrivals once and changes the ship that limits the fuel', played, [`update FCT_Ship set Fuel = 2700000 where ShipID = ${FIRST}`], async () => {
    const stored = storedShips(db, FLEET)
    const evaluation = await fly({ destination: epsilon, returnTo: epsilon, stops: [back(earth, ['refuel'])] })
    const used = (row, days) => row.EnginePower * row.FuelEfficiency * 24 * days
    const received = new Map([...stored.values()].map((row) => [row.ShipID, row.FuelCapacity - (row.Fuel - used(row, 2 * drive))]))
    const transfer = Math.max(...received.values()) / RATE / 24
    const [there, home, stop, again] = evaluation.mission.segments
    const left = 2 * drive + transfer

    assert.deepEqual([evaluation.status, evaluation.verdict, evaluation.stop, evaluation.blind], ['ok', 'met', null, null])
    assert.deepEqual([there.kind, home.kind, stop.kind, again.kind, evaluation.mission.destinationLeg], ['flight', 'flight', 'stop', 'flight', 0])
    holds(there.arrival, drive)
    holds(stop.arrival, 2 * drive)
    holds(stop.departure, left)
    holds(again.arrival, left + drive)
    holds(evaluation.mission.time.nominal, 3 * drive)
    holds(evaluation.mission.time.transfer, transfer)
    partsAddUp(evaluation)
    for (const row of stored.values()) {
      const ship = shipIn(evaluation, row.ShipID)

      holds(stagesOf(ship, 2).fuel.arrival, row.Fuel - used(row, 2 * drive), ship.name)
      holds(stagesOf(ship, 2).fuel.received, received.get(row.ShipID), ship.name)
      holds(stagesOf(ship, 2).fuel.departure, row.FuelCapacity, ship.name)
      holds(ship.fuel.end, row.FuelCapacity - used(row, drive), ship.name)
      holds(ship.fuel.end, ship.fuel.now.value - ship.fuel.used.value + ship.fuel.received.value, ship.name)
      holds(ship.budgets.fuel.lasts, left + row.FuelCapacity / used(row, 1), ship.name)
    }
    holds(evaluation.fleet.fuel.received, sum([...received.values()], (litres) => litres))
    // Until the refill the ship with 2,700,000 L would run dry first, and behind it any of the Gabon class would.
    const least = [...stored.values()].reduce((a, b) => (a.Fuel / used(a, 1) <= b.Fuel / used(b, 1) ? a : b))

    assert.equal(least.ShipID, FIRST)
    assert.notEqual(stored.get(stop.limiting.fuel.ship.key).ShipClassID, CZECH)
    assert.equal(evaluation.limiting.fuel.ship.key, stop.limiting.fuel.ship.key)
    // The tightest stretch of the short ship is the one before the refill.
    holds(shipIn(evaluation, FIRST).budgets.fuel.required, used(stored.get(FIRST), 2 * drive))
    holds(shipIn(evaluation, FIRST).budgets.fuel.actual, 2700000)

    const profile = fleetProfile(await loadFleetShips(database, { ...SCOPE, fleetWhere: `FCT_Fleet.FleetID = ${FLEET}` }), { FleetID: FLEET, FleetName: 'Sol Defence', Speed: 4000, UseMaximumSpeed: 1 })
    const spot = (at, id) => ({ name: at.name, PopulationID: id, SystemID: at.SystemID, Xcor: at.Xcor, Ycor: at.Ycor, service: id !== null })
    const ledger = fuelLedger({ profile, legs: [2 * earthToEpsilon(), earthToEpsilon()], stops: [spot(earth, null), spot(earth, EARTH), spot(epsilon, null)], sites: await loadFuelSites(database, SCOPE), reserves: NOTHING_KEPT })

    for (const [id, litres] of ledger.returnFuel) holds(shipIn(evaluation, id).fuel.end, litres, 'the ledger of Route Finder')
    const series = deploymentSeries(evaluation, { keys: [FIRST] })
    const at = series.days.findIndex((day) => Math.abs(day - left) < 1e-9)

    closeTo(series.ships[0].fuel[at], stored.get(FIRST).FuelCapacity)
    assert.deepEqual(series.marks.filter(({ key }) => key === 'visit').map(({ leg }) => leg), [2])
  })

  await planted('stops: a colony without fuel for all fills the ships by ID, and the first one left short stops the fleet', played, [`update FCT_Population set FuelStockpile = 14000000 where PopulationID = ${EARTH}`], async () => {
    const stored = [...storedShips(db, FLEET).values()].sort((a, b) => a.ShipID - b.ShipID)
    const evaluation = await fly({ destination: epsilon, returnTo: 'origin', stops: [back(earth, ['refuel']), back(epsilon, [], 1)] })
    let stock = 14000000
    const short = []

    for (const row of stored) {
      const arrival = row.Fuel - row.EnginePower * row.FuelEfficiency * 24 * 2 * drive
      const given = Math.min(stock, row.FuelCapacity - arrival)

      stock -= given
      holds(stagesOf(shipIn(evaluation, row.ShipID), 2).fuel.received, given, row.ShipName)
      if (given < row.FuelCapacity - arrival) short.push(row.ShipName)
    }

    assert.ok(short.length > 0 && short.length < stored.length)
    assert.deepEqual([...serviceOf(evaluation, 2, 'refuel').short].sort(), short.sort())
    assert.deepEqual([evaluation.verdict, evaluation.reaches, checkFor(evaluation, 'fuel').status], ['not-met', { destination: true, home: false }, 'not-met'])
    assert.ok(evaluation.stop && evaluation.stop.leg === 3)
    // The stop after the fleet has run dry is not reached, so nothing is told of it.
    assert.equal(evaluation.mission.segments[4].reached, false)
    isUnknown(stagesOf(shipIn(evaluation, FIRST), 4).fuel.arrival)
    isUnknown(shipIn(evaluation, FIRST).fuel.end)
  })

  await check('stops: fuel the player keeps at a colony is not taken, and unread reserves leave the refill unknown', async () => {
    const mission = { destination: epsilon, stops: [back(earth, ['refuel'])] }
    const kept = await fly(mission, { reserves: { ...NOTHING_KEPT, colony: () => 1e12 } })
    const unread = await fly(mission, { reserves: null })

    assert.equal(serviceOf(kept, 2, 'refuel').permission, 'blocked')
    assert.equal(kept.blind, null)
    holds(kept.mission.time.transfer, 0)
    assert.deepEqual([serviceOf(kept, 2, 'refuel').left.value, serviceOf(kept, 2, 'refuel').left.reserve, serviceOf(unread, 2, 'refuel').left.value], [0, 1e12, null])
    for (const ship of kept.ships) holds(ship.fuel.received, 0)
    assert.equal(serviceOf(unread, 2, 'refuel').permission, 'unknown')
    assert.deepEqual([unread.blind.leg, unread.verdict, unread.reaches], [2, 'unknown', { destination: true, home: null }])
    holds(kept.mission.days, 2 * drive)
    isUnknown(unread.mission.time.total)
    isUnknown(unread.mission.days)
    isUnknown(unread.ships[0].fuel.end)
    isUnknown(unread.ships[0].clock.end)
    assert.equal(unread.limiting.fuel.state, 'unknown')
    holds(unread.mission.time.nominal, 2 * drive)
    holds(unread.mission.destinationDays, drive)
    // What is known before the stop stays.
    holds(unread.ships[0].fuel.destination, kept.ships[0].fuel.destination.value)
    holds(stagesOf(unread.ships[0], 2).fuel.arrival, stagesOf(kept.ships[0], 2).fuel.arrival.value)
  })

  await planted('stops: a refuelling rate that is not in the save is no delay of zero', played, [`update FCT_Race set MaxRefuellingRate = null where RaceID = ${SCOPE.RaceID} and GameID = ${SCOPE.GameID}`], async () => {
    const evaluation = await fly({ destination: epsilon, returnTo: epsilon, stops: [back(earth, ['refuel'], 30)] })

    assert.equal(evaluation.blind.leg, 2)
    isUnknown(evaluation.mission.days)
    isUnknown(evaluation.mission.segments[3].arrival)
    assert.equal(deploymentSeries(evaluation).marks.at(-1).days, deploymentSeries(evaluation).days.at(-1))
  })

  await planted('stops: tankers give only the least time of a transfer, so the player has to state a stay', played, [`update FCT_Ship set Fuel = 20000000 where FleetID = ${TANKER}`, `update FCT_Population set FuelStockpile = 0 where PopulationID = ${EARTH}`], async () => {
    const mission = (days) => ({ destination: epsilon, returnTo: epsilon, stops: [back(earth, ['refuel'], days)] })
    const [open, brief, long] = [await fly(mission(null)), await fly(mission(1)), await fly(mission(60))]
    const litres = sum([...storedShips(db, FLEET).values()], (row) => row.EnginePower * row.FuelEfficiency * 24 * 2 * drive)
    const given = Math.min(litres, 19000000)

    for (const evaluation of [open, brief]) {
      assert.equal(evaluation.blind.leg, 2)
      isUnknown(evaluation.mission.days)
    }
    assert.equal(long.blind, null)
    holds(long.fleet.fuel.received, given)
    holds(long.mission.time.transfer, given / 20000 / 24)
    holds(long.mission.days, 3 * drive + 60)
    partsAddUp(long)
  })

  const covered = (facilities) => facilities * 1000 / db.query('select sum(c.Size * 50) as tons from FCT_Ship s join FCT_ShipClass c on c.ShipClassID = s.ShipClassID join FCT_Fleet f on f.FleetID = s.FleetID where f.RaceID = ? and f.GameID = ? and f.OrbitBodyID = (select SystemBodyID from FCT_Population where PopulationID = ?) and c.Commercial = 0').get(SCOPE.RaceID, SCOPE.GameID, EARTH).tons
  const facilities = (count) => `update FCT_PopulationInstallations set Amount = ${count} where PopID = ${EARTH} and PlanetaryInstallationID in (select PlanetaryInstallationID from DIM_PlanetaryInstallation where MaintenanceValue > 0)`

  await planted('stops: maintenance at a place that covers half of the ships holds half of the clock and spends for the rest', played, [`${agedBy(0.4)} where FleetID = ${FLEET}`, facilities(126)], async () => {
    const evaluation = await fly({ destination: epsilon, returnTo: epsilon, stops: [back(earth, ['refuel'], 30)] })
    const cover = covered(126)
    const row = storedShips(db, FLEET).get(FIRST)
    const ship = shipIn(evaluation, FIRST)
    const arrival = 0.4 + 2 * drive / 365
    const departure = arrival + (30 - cover * counted(30) * cycle) / 365
    const first = firstYear(db, row)
    // One cycle more than is counted for the clocks costs more failures than the days it leaves over.
    const failures = Math.max(spent(first, arrival, departure), spent(first, arrival, arrival + (1 - cover) * most(30) * cycle / 365))

    assert.ok(cover > 0.49 && cover < 0.51)
    holds({ value: evaluation.mission.segments[2].upkeep.coverage }, cover)
    assert.deepEqual([evaluation.mission.segments[2].upkeep.gives, evaluation.mission.segments[2].leave.gives, evaluation.mission.segments[2].cycles], [true, true, counted(30)])
    holds(stagesOf(ship, 2).clock.arrival, arrival)
    holds(stagesOf(ship, 2).clock.departure, departure)
    holds(ship.clock.end, departure + drive / 365)
    holds(ship.supplies.use, spent(first, 0.4, arrival) + failures + spent(first, departure, departure + drive / 365))
    holds(evaluation.mission.days, 3 * drive + 30)
    const transfer = Math.max(...[...storedShips(db, FLEET).values()].map((item) => item.FuelCapacity - item.Fuel + item.EnginePower * item.FuelEfficiency * 24 * 2 * drive)) / RATE / 24

    holds(evaluation.mission.time.transfer, transfer)
    holds(evaluation.mission.time.recovery, 30 - transfer)
    assert.ok(evaluation.cycleNote.includes(String(Number(cycle.toFixed(2)))))
    partsAddUp(evaluation)
  })

  await planted('a class that carries no supplies has a life of 0, no share of it, and does not stop the fleet from being worked out', played, [`update FCT_ShipClass set MaintSupplies = 0 where ShipClassID = ${CZECH}`], async () => {
    const evaluation = evaluateDeployment(await fleetOf(FLEET), { days: 30 })
    const stored = storedShips(db, FLEET)

    for (const [id, row] of stored) {
      const { clock, budgets } = shipIn(evaluation, id)

      if (row.ShipClassID !== CZECH) {
        nearLife(clock.life.value, lifeOf(firstYear(db, row), row.MaintSupplies), row.ShipName)
        assert.equal(clock.lifeShare.status === 'unavailable', false)
      } else {
        assert.equal(clock.life.value, 0)
        isUnknown(clock.lifeShare)
        // The supplies the save has aboard still count.
        holds(budgets.supplies.actual, row.CurrentMaintSupplies)
        assert.deepEqual([budgets.classLife.state, budgets.classLife.status], ['limited', 'not-met'])
        holds(budgets.classLife.lasts, 0)
      }
    }
  })

  await planted('a class that never fails uses no supplies, and does not stop the fleet from being worked out', played, [`update FCT_ShipClass set BaseFailureChance = 0 where ShipClassID = ${CZECH}`, `${agedBy(0.4)} where FleetID = ${FLEET}`], async () => {
    const evaluation = evaluateDeployment(await fleetOf(FLEET), { days: 30 })
    const { budgets, supplies } = shipIn(evaluation, FIRST)

    holds(supplies.use, 0)
    assert.equal(budgets.supplies.state, 'unlimited')
    assert.notEqual(storedShips(db, FLEET).get(evaluation.limiting.supplies.ship.key).ShipClassID, CZECH)
  })

  // The Czech class as a copy of a class of the other race, which becomes the Swarm.
  const swarmCopy = [`update FCT_Race set SpecialNPRID = 2 where RaceID = ${OTHER_RACE} and GameID = ${SCOPE.GameID}`, `update FCT_ShipClass set OtherRaceClassID = (select min(ShipClassID) from FCT_ShipClass where RaceID = ${OTHER_RACE} and GameID = ${SCOPE.GameID}) where ShipClassID = ${CZECH}`]

  await planted('stops: a ship copied from the Swarm ages on, draws nothing and limits nothing, and the others get the capacity it leaves', played, [...swarmCopy, `${agedBy(0.4)} where FleetID = ${FLEET}`, facilities(126)], async () => {
    const tons = db.query('select sum(c.Size * 50) as tons from FCT_Ship s join FCT_ShipClass c on c.ShipClassID = s.ShipClassID join FCT_Fleet f on f.FleetID = s.FleetID where f.RaceID = ? and f.GameID = ? and f.OrbitBodyID = (select SystemBodyID from FCT_Population where PopulationID = ?) and c.Commercial = 0 and c.ShipClassID <> ?').get(SCOPE.RaceID, SCOPE.GameID, EARTH, CZECH).tons
    const cover = 126000 / tons
    const evaluation = await fly({ destination: epsilon, returnTo: epsilon, stops: [back(earth, ['refuel'], 30)] })
    const worked = await fly({ destination: epsilon, returnTo: epsilon, stops: [back(earth, ['refuel', 'overhaul'])] })
    const stored = storedShips(db, FLEET)
    const copied = [...stored.values()].filter(({ ShipClassID }) => ShipClassID === CZECH)
    const ordinary = [...stored.values()].find(({ ShipClassID }) => ShipClassID !== CZECH)
    const services = await loadMissionServices(database, SCOPE)
    const records = new Map((await loadShipRuntime(database, { ...SCOPE, fleetIds: [FLEET] })).ships.map((ship) => [ship.ShipID, ship]))
    const location = maintenanceLocations({ ...services, modifierOf: () => null }).find(({ pool }) => pool && pool.colonies.some(({ PopulationID }) => PopulationID === EARTH))

    assert.ok(cover > covered(126) && cover < 1 && copied.length === 4)
    holds({ value: location.rate }, cover, 'the coverage of the location')
    holds({ value: location.tons }, tons, 'its tonnage')
    holds({ value: evaluation.mission.segments[2].upkeep.coverage }, cover, 'the coverage of the stop')
    // The overhaul of the four never ends, so nothing is known of the fleet behind that stop.
    assert.deepEqual([worked.blind.leg, serviceOf(worked, 2, 'overhaul').permission], [2, 'unknown'])
    holds({ value: worked.blind.seconds }, 2 * drive * DAY)
    // The checklist tells the reason once and not again under a budget.
    assert.deepEqual([checklistCause(worked).reason, checklistCause(worked).names.length, checklistCause(worked).all], [worked.blind.reason, stored.size, true])
    assert.deepEqual(checklistRows(worked).map(({ status, reasons }) => [status, reasons.length]), Array(4).fill(['unknown', 0]))
    assert.equal(checklistCause(evaluation), null)
    isUnknown(shipIn(worked, ordinary.ShipID).clock.end)
    isUnknown(worked.mission.days)
    holds(evaluation.mission.days, 3 * drive + 30)
    // The clocks of the four are older by a year than the others, and the page still leaves them out of the highest one.
    db.run(`${agedBy(1.4)} where ShipClassID = ${CZECH} and FleetID = ${FLEET}`)
    const older = evaluateDeployment(await fleetOf(FLEET), { days: 30 })
    const [note] = clockNotes(older)
    const all = older.ships.filter(({ key }) => stored.get(key).ShipClassID === CZECH)

    db.run(`${agedBy(0.4)} where FleetID = ${FLEET}`)
    assert.notEqual(stored.get(highestClock(older.ships).ship.key).ShipClassID, CZECH)
    assert.notEqual(stored.get(timelineOf(older, toldSeries(older)).clockHolder.key).ShipClassID, CZECH)
    assert.equal(stored.get(highestClock(all).ship.key).ShipClassID, CZECH)
    assert.deepEqual([note.key, note.groups.length, [...note.groups[0].names].sort()], ['exempt', 1, copied.map(({ ShipName }) => ShipName).sort()])
    assert.deepEqual(checklistRows(older).map(({ key, exempt }) => [key, exempt]), [['fuel', 0], ['supplies', 4], ['deployment', 0], ['fuelFull', 0]])
    for (const { ShipID } of copied) {
      const ship = shipIn(evaluation, ShipID)

      holds(ship.clock.end, 0.4 + (3 * drive + 30) / 365, ship.name)
      holds(ship.supplies.use, 0, ship.name)
      isUnknown(ship.clock.lifeShare, ship.name)
      assert.deepEqual([ship.failure.state, ship.failure.chanceEnd.value, ship.budgets.supplies.state, ship.budgets.classLife.state], ['untested', null, 'unlimited', 'unlimited'])
      const way = upkeepOnTheWay(records.get(ShipID), 86400)

      assert.deepEqual([way.msp, way.applicable], [0, false])
    }
    for (const key of ['supplies', 'classLife']) assert.notEqual(stored.get(evaluation.limiting[key].ship.key).ShipClassID, CZECH, key)
    const arrival = 0.4 + 2 * drive / 365

    holds(stagesOf(shipIn(evaluation, ordinary.ShipID), 2).clock.departure, arrival + (30 - cover * counted(30) * cycle) / 365, 'an ordinary ship of the fleet')
  })

  await planted('stops: a ship of the saved class that was copied from the Swarm ages on too', played, swarmCopy, async () => {
    const stated = { clockYears: 1, deploymentMonths: 0, fuelShare: 1, supplyShare: 1 }
    const ship = (await fly({ origin: earth, destination: earth, returnTo: earth, stops: [back(earth, [], 30)] }, { subject: { type: 'class', id: CZECH }, state: stated })).ships[0]

    holds(ship.clock.end, 1 + 30 / 365)
    assert.deepEqual([ship.failure.state, ship.budgets.classLife.state], ['untested', 'unlimited'])
    const alone = evaluateDeployment(await load(played, SCOPE, { type: 'class', id: CZECH }, { planContext: await loadPlanContext(database, { ...SCOPE, generation: 1 }), state: stated }), { days: 30 })

    assert.equal(isExempt(timelineOf(alone, toldSeries(alone)).clockHolder), true)
    // A plan that starts from the class is a class of its own, and no copy.
    const uuid = '22222222-2222-4222-8222-222222222222'
    const context = await loadPlanContext(database, { ...SCOPE, generation: 1 })
    const plan = evaluateDeployment(await load(played, SCOPE, { type: 'plan', uuid, alternative: 1 }, { planContext: context, planEntries: [{ uuid, name: 'Copy', payload: { alternatives: [planOf(context.classById.get(CZECH))] }, issues: [] }], state: stated }), { days: 30 }).ships[0]

    assert.equal(context.classById.get(CZECH).skipped, true)
    assert.deepEqual([plan.clock.mode, plan.failure.state === 'untested', plan.budgets.classLife.state], ['support', false, 'limited'])
  })

  await planted('stops: under a Training command only the clocks of ships copied from the Swarm are known, no figure is taken from them, and their overhaul does not end', played, [...swarmCopy, `update FCT_NavalAdminCommand set AdminCommandTypeID = ${TRAINING_TYPE} where NavalAdminCommandID = (select ParentCommandID from FCT_Fleet where FleetID = ${FLEET})`], async () => {
    const evaluation = evaluateDeployment(await fleetOf(FLEET), { days: 30 })
    const { result } = deploymentTiles(evaluation, { count: String, duration: String, stock: String }).find(({ hook }) => hook === 'clock')

    for (const ship of evaluation.ships) assert.equal(ship.clock.end.value !== null, isExempt(ship), ship.name)
    // The first ship of the fleet is one of them.
    assert.deepEqual([isExempt(evaluation.ships[0]), highestClock(evaluation.ships).ship], [true, null])
    isUnknown(result)
    const worked = await fly({ destination: epsilon, returnTo: epsilon, stops: [back(earth, ['overhaul'], 5)] })

    assert.deepEqual([serviceOf(worked, 2, 'overhaul').permission, worked.blind.leg], ['unknown', 2])
    db.run(facilities(0))
    assert.equal(serviceOf(await fly({ destination: epsilon, returnTo: epsilon, stops: [back(earth, ['overhaul'], 5)] }), 2, 'overhaul').permission, 'blocked')
  })

  for (const [name, edit] of [['commercial', `update FCT_ShipClass set Commercial = 1 where ShipClassID = ${CZECH}`], ['carried', `update FCT_Ship set MothershipID = (select min(ShipID) from FCT_Ship where FleetID = ${FLEET} and ShipClassID <> ${CZECH}) where FleetID = ${FLEET} and ShipClassID = ${CZECH}`]]) {
    await planted(`stops: a ${name} ship copied from the Swarm is not put into the overhaul, which ends for the others`, played, [...swarmCopy, edit, `${agedBy(0.1)} where FleetID = ${FLEET}`], async () => {
      const evaluation = await fly({ destination: epsilon, returnTo: epsilon, stops: [back(earth, ['overhaul'])] })
      const order = serviceOf(evaluation, 2, 'overhaul')

      assert.equal(evaluation.ships.filter(isExempt).length, 4)
      assert.deepEqual([order.permission, order.ships, evaluation.blind], ['allowed', evaluation.ships.length - 4, null])
    })
  }

  await planted('stops: a supply ship copied from the Swarm pays for no upkeep, so its unread stock hides nothing', played, [...swarmCopy, `${agedBy(0.4)} where FleetID = ${FLEET}`, facilities(5000), 'update FCT_ShipClass set SupplyShip = 1 where ShipClassID in (select ShipClassID from FCT_Ship where FleetID = 624419)', 'update FCT_Ship set CurrentMaintSupplies = null where FleetID = 624419', `update FCT_Population set MaintenanceStockpile = 0 where PopulationID = ${EARTH}`], async () => {
    const mission = { destination: epsilon, returnTo: epsilon, stops: [back(earth, [], 30)] }

    assert.ok((await fly(mission)).suppliesBlind)
    db.run(`update FCT_ShipClass set OtherRaceClassID = (select OtherRaceClassID from FCT_ShipClass where ShipClassID = ${CZECH}) where ShipClassID in (select ShipClassID from FCT_Ship where FleetID = 624419)`)
    assert.equal((await fly(mission)).suppliesBlind, null)
  })

  await planted('stops: a fleet of nothing but ships copied from the Swarm never leaves an overhaul', played, [...swarmCopy, `update FCT_ShipClass set OtherRaceClassID = (select OtherRaceClassID from FCT_ShipClass where ShipClassID = ${CZECH}) where ShipClassID in (select ShipClassID from FCT_Ship where FleetID = ${FLEET})`], async () => {
    for (const days of [null, 5]) {
      const { blind, mission } = await fly({ destination: epsilon, returnTo: epsilon, stops: [back(earth, ['overhaul'], days)] })
      const [order] = mission.segments[2].services

      assert.deepEqual([order.permission, order.ships, blind.leg], ['unknown', 12, 2])
    }
    // Where nothing can be overhauled the order is not carried out, and the fleet flies on.
    db.run(facilities(0))
    const none = await fly({ destination: epsilon, returnTo: epsilon, stops: [back(earth, ['overhaul'], 5)] })

    assert.deepEqual([none.mission.segments[2].services[0].permission, none.blind], ['blocked', null])
  })

  await planted('stops: an overhaul lasts until the last clock is at 0, by the capacity of the place', played, [`${agedBy(0.4)} where FleetID = ${FLEET}`, `${agedBy(0.6)} where ShipID = ${FIRST}`, facilities(126)], async () => {
    const mission = (days) => ({ destination: epsilon, returnTo: epsilon, stops: [back(earth, ['refuel', 'overhaul'], days)] })
    const evaluation = await fly(mission(null))
    const stored = [...storedShips(db, FLEET).values()]
    const refuelRate = db.query('select MaxRefuellingRate from FCT_Race where GameID = ? and RaceID = ?').get(SCOPE.GameID, SCOPE.RaceID).MaxRefuellingRate
    const refuelDays = Math.max(...stored.map((row) => row.EnginePower * row.FuelEfficiency * 24 * 2 * drive)) / refuelRate / 24
    // The other ships of the location stay under way through their own upkeep, at the same share.
    const days = Math.ceil((0.6 + 2 * drive / 365) * 365 / (5 * covered(126) - 1) / cycle) * cycle + cycle
    const ship = shipIn(evaluation, FIRST)

    holds(evaluation.mission.days, 3 * drive + refuelDays + days)
    // Done one cycle before the end of the stay, which is its margin, and in ordinary upkeep for that one.
    holds(stagesOf(ship, 2).clock.departure, (1 - covered(126)) * cycle / 365)
    holds(ship.clock.end, ((1 - covered(126)) * cycle + drive) / 365)
    holds(ship.budgets.classLife.required, 0.6 + 2 * drive / 365)
    // The rate at the end is that of a fresh clock. The worst of the mission is at the end of the first cycle of the overhaul.
    const { BaseFailureChance: afr } = storedShips(db, FLEET).get(FIRST)

    holds(ship.failure.rateEnd, afr * ((1 - covered(126)) * cycle + drive) / 365)
    holds(ship.failure.rateWorst, afr * (0.6 + (2 * drive + refuelDays + cycle) / 365))
    holds({ value: ship.failure.worstDay }, 2 * drive + refuelDays + cycle)
    holds(serviceOf(evaluation, 2, 'overhaul').needsDays && { value: serviceOf(evaluation, 2, 'overhaul').needsDays.atLeast }, refuelDays + days)
    assert.equal(serviceOf(evaluation, 2, 'overhaul').needsDays.kind, 'overhaul')
    // Leaving it early takes the speed of the ship, so a shorter stay leaves the rest unknown.
    const [early, close] = [await fly(mission(refuelDays + days - cycle - 1)), await fly(mission(refuelDays + days - 1))]

    // Inside the margin nothing tells whether it is done.
    assert.equal(close.blind.leg, 2)
    holds({ value: close.blind.needsDays.atLeast }, refuelDays + days)
    assert.equal(close.blind.needsDays.kind, 'overhaul')
    assert.notEqual(close.blind.reason, early.blind.reason)

    assert.equal(early.blind.leg, 2)
    holds({ value: early.blind.needsDays.atLeast }, refuelDays + days)
    assert.equal(early.blind.needsDays.kind, 'overhaul')
    isUnknown(early.mission.days)
    const longer = await fly(mission(refuelDays + days + 10))

    holds(longer.mission.days, 3 * drive + refuelDays + days + 10)
    holds(stagesOf(shipIn(longer, FIRST), 2).clock.departure, (cycle + 10 - covered(126) * (counted(10) + 1) * cycle) / 365)
  })

  await planted('stops: a place without capacity holds no clock and ends no overhaul, and one with too little never ends it', played, [`${agedBy(0.4)} where FleetID = ${FLEET}`], async () => {
    const bare = await fly({ destination: epsilon, stops: [back(luna, [], 30)], returnTo: 'none' })
    const small = await fly({ destination: epsilon, stops: [back(epsilon, ['overhaul'])] })

    assert.deepEqual([bare.mission.segments[2].upkeep.gives, bare.blind], [false, null])
    const flown = drive + (away(epsilon, point(EPSILON_POINT)) + away(point(SOL_POINT), luna)) / 4000 / DAY
    const people = db.query('select Population from FCT_Population where PopulationID = ?').get(LUNA).Population >= 0.05

    holds(shipIn(bare, FIRST).clock.end, 0.4 + (flown + 30) / 365)
    holds(bare.mission.time[people ? 'recovery' : 'waiting'], 30)
    assert.deepEqual([serviceOf(small, 1, 'overhaul').permission, small.blind.leg], ['unknown', 1])
    isUnknown(shipIn(small, FIRST).clock.end)
  })

  await planted('stops: the checklist tells what nothing is known after once, and a budget keeps every other reason', played, [`${agedBy(0.4)} where FleetID = ${FLEET}`, facilities(1), `update FCT_Population set MaintenanceStockpile = null where PopulationID = ${LUNA}`, `update FCT_Ship set Fuel = (select EnginePower * FuelEfficiency from FCT_ShipClass where FCT_ShipClass.ShipClassID = FCT_Ship.ShipClassID) * ${2.01 * 24 * drive} where ShipID = ${FIRST}`], async () => {
    const evaluation = await fly({ destination: epsilon, returnTo: epsilon, stops: [back(luna, ['resupply'], 2), back(earth, ['overhaul'])] }, { limits: { fuelReserve: 0.02 } })
    const { blind, suppliesBlind, ships, stop } = evaluation
    const { reason, names, all } = checklistCause(evaluation)
    const rows = checklistRows(evaluation)
    const [fuel, supplies] = rows
    const dry = storedShips(db, FLEET).get(FIRST).ShipName

    assert.deepEqual([ships.some(isExempt), blind.leg, stop, reason, names.length, all], [false, 4, null, blind.reason, ships.length, true])
    // The ship that ran dry before is still named, and the others are not told for.
    assert.deepEqual([fuel.key, fuel.status, fuel.failing, fuel.reasons.flatMap(({ names: others }) => others).includes(dry)], ['fuel', 'not-met', [dry], false])
    for (const row of rows.filter(({ status }) => status === 'unknown')) assert.equal(row.reasons.some((group) => group.reason === blind.reason), false, row.key)
    // The supplies were lost sight of at an earlier stop, for a reason of their own.
    assert.notEqual(suppliesBlind.reason, blind.reason)
    assert.deepEqual([supplies.key, supplies.status, supplies.reasons.map((group) => [group.reason, group.names.length])], ['supplies', 'unknown', [[suppliesBlind.reason, ships.length]]])
  })

  await planted('stops: two refills at one colony draw on one stock', played, [`update FCT_Population set FuelStockpile = 0 where PopulationID = ${EARTH}`], async () => {
    const stored = [...storedShips(db, FLEET).values()]
    const need = sum(stored, (row) => row.EnginePower * row.FuelEfficiency * 24 * 2 * drive)

    db.run(`update FCT_Population set FuelStockpile = ${need + 500} where PopulationID = ${EARTH}`)
    const evaluation = await fly({ destination: epsilon, stops: [back(earth, ['refuel']), back(luna, [], 1), back(earth, ['refuel'])] })
    const [first, second] = [2, 6].map((leg) => sum(evaluation.ships, (ship) => stagesOf(ship, leg).fuel.received.value))

    holds({ value: first }, need)
    assert.ok(Math.abs(second - 500) < 1e-3, `${second} litres of the 500 left`)
    assert.ok(serviceOf(evaluation, 6, 'refuel').short.length > 0)
  })

  await planted('stops: a plain wait at a place with facilities and an empty stock costs the ships their own supplies', played, [`update FCT_Population set MaintenanceStockpile = 0 where PopulationID = ${EPSILON}`], async () => {
    const stored = storedShips(db, FLEET)
    const { cost, efficiency } = db.query('select c.Cost as cost, (select Efficiency from FCT_Population where PopulationID = ?) as efficiency from FCT_ShipClass c where c.ShipClassID = ?').get(EPSILON, CZECH)
    const tons = db.query('select sum(c.Size * 50) as tons from FCT_Ship s join FCT_ShipClass c on c.ShipClassID = s.ShipClassID where s.FleetID = ?').get(FLEET).tons
    const cover = Math.trunc(10 * 1000 * efficiency) / tons
    const evaluation = await fly({ destination: epsilon, stops: [back(epsilon, [], 30)] })
    const ship = shipIn(evaluation, FIRST)
    const row = stored.get(FIRST)
    const now = (row.GameTime - row.LastOverhaul) / YEAR
    const first = firstYear(db, row)
    const arrival = now + drive / 365
    const upkeep = (count) => count * cycle / 365 * cost / 4 * cover
    const use = spent(first, now, arrival) + Math.max(upkeep(most(30)) + spent(first, arrival, arrival + (1 - cover) * most(30) * cycle / 365), upkeep(counted(30)) + spent(first, arrival, arrival + (30 - cover * counted(30) * cycle) / 365))

    assert.ok(cover > 0.01 && upkeep(1) > 0.1)
    holds(ship.supplies.use, use)
    holds(ship.supplies.end, row.CurrentMaintSupplies - use)
    holds(ship.clock.end, arrival + (30 - cover * counted(30) * cycle) / 365)
    assert.deepEqual([evaluation.mission.destinationUpkeep, evaluation.mission.destinationLeave], [{ gives: true, reason: null }, { gives: true, reason: null }])
    assert.deepEqual(evaluation.mission.segments[1].services, [])
    // A stay shorter than a cycle brings no clock back, but can cost a cycle of upkeep. Its time is no recovery.
    const brief = await fly({ destination: epsilon, stops: [back(epsilon, [], 1)] })

    holds(brief.mission.time.recovery, 0)
    holds(brief.mission.time.waiting, 1)
    assert.equal(stagesOf(shipIn(brief, FIRST), 1).support, null)

    holds(shipIn(brief, FIRST).clock.end, arrival + 1 / 365)
    holds(shipIn(brief, FIRST).supplies.use, spent(first, now, arrival) + Math.max(upkeep(1) + spent(first, arrival, arrival + (1 - cover) * cycle / 365), spent(first, arrival, arrival + 1 / 365)))
    holds(shipIn(brief, FIRST).deployment.end, shipIn(brief, FIRST).deployment.now.value + (drive + 1) / 30)
  })

  await check('stops: a commercial ship takes fuel, no maintenance and no shore leave', async () => {
    const evaluation = await fly({ destination: epsilon, stops: [out(earth, ['refuel', 'overhaul'])] }, { subject: { type: 'fleet', id: TUG } })
    const ship = shipIn(evaluation, BELGIUM)
    const row = storedShips(db, TUG).get(BELGIUM)

    assert.deepEqual(evaluation.mission.segments[1].services.map(({ permission }) => permission), ['allowed', 'blocked'])
    holds(stagesOf(ship, 1).fuel.departure, row.FuelCapacity)
    holds(ship.clock.end, 0)
    assert.equal(ship.budgets.deployment.state, 'unlimited')
    holds(evaluation.mission.time.recovery, 0)
    assert.ok(evaluation.mission.time.transfer.value > 0)
  })

  await planted('stops: a place with people rests the crews without an order, and a rest lasts until the last crew is rested', played, [`${awayFor(6)} where FleetID = ${FLEET}`, `${awayFor(7.5)} where ShipID = ${SECOND}`], async () => {
    const evaluation = await fly({ destination: epsilon, returnTo: 'origin', stops: [back(epsilon, [], null, true)] })
    const brief = await fly({ destination: epsilon, returnTo: 'origin', stops: [back(epsilon, [], 6)] })
    const arrival = 7.5 + drive / 30
    // Each cycle takes ten times its length off, and lets its own length pass.
    const stay = Math.ceil(arrival * 30 / (9 * cycle)) * cycle

    holds(evaluation.mission.time.recovery, stay)
    holds(evaluation.mission.days, 2 * drive + stay)
    holds(shipIn(evaluation, SECOND).deployment.end, drive / 30)
    holds(shipIn(evaluation, FIRST).deployment.end, drive / 30)
    holds(shipIn(evaluation, SECOND).budgets.deployment.required, arrival)
    holds(shipIn(evaluation, SECOND).budgets.deployment.lasts, drive + stay + 12 * 30)
    // The planned deployment is passed that much later too, whatever share of it is the limit.
    const strict = await fly({ destination: epsilon, returnTo: 'origin', stops: [back(epsilon, [], null, true)] }, { limits: { deploymentShare: 0.5 } })

    holds(shipIn(evaluation, SECOND).deployment.crossing, drive + stay + 12 * 30)
    holds(shipIn(strict, SECOND).deployment.crossing, drive + stay + 12 * 30)
    holds(shipIn(strict, SECOND).budgets.deployment.lasts, 0)
    assert.equal(counted(6), 1)
    holds(stagesOf(shipIn(brief, SECOND), 1).deployment.departure, arrival - 9 * cycle / 30 + (6 - cycle) / 30)
  })

  await planted('stops: the day the planned deployment is passed counts only the rest a fleet gets before it runs dry', played, [`${awayFor(6)} where FleetID = ${FLEET}`, `update FCT_Ship set Fuel = 500000 where ShipID = ${FIRST}`], async () => {
    const stranded = await fly({ destination: epsilon, returnTo: 'origin', stops: [back(epsilon, [], null, true)] })

    assert.deepEqual([stranded.stop.leg, stranded.reaches.destination], [0, false])
    for (const ship of stranded.ships) holds(ship.deployment.crossing, (12 - 6) * 30)
    // With fuel for one way and a half, the rest at the destination counts and the one behind the run-dry does not.
    db.run(`update FCT_Ship set Fuel = (select 1.5 * ${24 * drive} * EnginePower * FuelEfficiency from FCT_ShipClass where FCT_ShipClass.ShipClassID = FCT_Ship.ShipClassID) where ShipID = ${FIRST}`)
    const once = await fly({ destination: epsilon, returnTo: 'origin', stops: [back(epsilon, [], null, true), back(earth, [], null, true)] })
    const stay = Math.ceil((6 * 30 + drive) / (9 * cycle)) * cycle

    assert.deepEqual(once.mission.segments.filter(({ kind }) => kind === 'stop').map(({ reached }) => reached), [true, false])
    for (const ship of once.ships) holds(ship.deployment.crossing, drive + stay + 12 * 30)
  })

  await planted('stops: shore leave passes the limit of a ship before it reaches the place, and that is not undone', played, [`${awayFor(11.8)} where ShipID = ${SECOND}`], async () => {
    const evaluation = await fly({ destination: epsilon, returnTo: 'origin', stops: [back(epsilon, [], null, true)] })

    assert.deepEqual([checkFor(evaluation, 'deployment').status, evaluation.verdict, evaluation.limiting.deployment.ship.key], ['not-met', 'not-met', SECOND])
    holds(evaluation.limiting.deployment.lasts, 0.2 * 30)
    assert.notEqual(evaluation.mission.segments[1].limiting.deployment.lasts.value, evaluation.limiting.deployment.lasts.value)
  })

  await planted('stops: a colony of too few people gives no shore leave', played, [`update FCT_Population set Population = 0.04 where PopulationID = ${EPSILON}`, `${awayFor(6)} where FleetID = ${FLEET}`], async () => {
    const evaluation = await fly({ destination: epsilon, stops: [back(epsilon, [], 6)] })

    assert.deepEqual([evaluation.mission.segments[1].leave.gives, evaluation.mission.destinationLeave.gives], [false, false])
    holds(shipIn(evaluation, FIRST).deployment.end, 6 + (drive + 6) / 30)
    holds(evaluation.mission.days, drive + 6)
  })

  await planted('stops: nothing is told of a stop the fleet runs dry before', played, [`update FCT_Ship set Fuel = 500000 where ShipID = ${FIRST}`], async () => {
    const evaluation = await fly({ destination: epsilon, returnTo: 'origin', stops: [back(epsilon, [], 3), back(earth, ['refuel'])] })

    assert.deepEqual([evaluation.stop.leg, evaluation.reaches, evaluation.verdict], [0, { destination: false, home: false }, 'not-met'])
    assert.deepEqual(evaluation.mission.segments.filter(({ kind }) => kind === 'stop').map(({ reached }) => reached), [false, false])
    for (const ship of evaluation.ships) {
      for (const stage of ship.stops) for (const figure of [stage.fuel.arrival, stage.fuel.received, stage.fuel.departure, stage.clock.departure, stage.deployment.departure]) reasonIn(figure, 'runs out of fuel')
      reasonIn(ship.fuel.received, 'runs out of fuel')
    }
    assert.deepEqual(deploymentSeries(evaluation).marks.map(({ key }) => key).filter((key) => ['visit', 'home', 'destination'].includes(key)), [])
  })

  const contactAt = (name) => ({ key: 'contact:1', kind: 'contact', group: 'contact', name, SystemID: SOL, Xcor: 5e8, Ycor: 5e8, lastUpdate: db.query('select GameTime from FCT_Game where GameID = ?').get(SCOPE.GameID).GameTime })

  await check('route: a contact or a fleet with orders as the destination has no arrival, without stops too', async () => {
    const tug = db.query('select FleetName as name, SystemID, Xcor, Ycor from FCT_Fleet where FleetID = ?').get(TUG)

    assert.ok(db.query('select count(*) as orders from FCT_MoveOrders where FleetID = ?').get(TUG).orders > 0)
    for (const destination of [contactAt('Unknown ship'), { key: `fleet:${TUG}`, kind: 'fleet', group: 'fleet', ...tug }]) {
      const evaluation = await fly({ destination, returnTo: 'origin' })

      assert.deepEqual([evaluation.blind.leg, evaluation.blind.seconds, evaluation.verdict, evaluation.reaches], [0, 0, 'unknown', { destination: null, home: null }])
      reasonIn(evaluation.mission.destinationDays, destination.name)
      for (const result of [evaluation.mission.days, evaluation.ships[0].fuel.end, evaluation.ships[0].clock.end, evaluation.ships[0].supplies.end]) isUnknown(result)
      assert.equal(deploymentSeries(evaluation), null)
      assert.ok(evaluation.mission.time.nominal.value > 0)
    }
  })

  await planted('route: a shock timer that is not in the save leaves the arrival unknown', played, [`update FCT_Ship set SensorDelay = null where ShipID = ${FIRST}`], async () => {
    const evaluation = await fly({ destination: epsilon })

    assert.equal(evaluation.blind.leg, 0)
    reasonIn(evaluation.mission.destinationDays, 'the delay the fleet starts with')
    isUnknown(evaluation.ships[0].clock.end)
  })

  const strength = (id) => db.query('select coalesce(sum(p.NumComponent * d.ComponentValue), 0) as value from FCT_ClassComponent p join FCT_ShipDesignComponents d on d.SDComponentID = p.ComponentID where p.ClassID = ? and d.ComponentTypeID = 14').get(id).value
  // The supplies each ship has left after two flights between Earth and Epsilon Eridani III.
  const leftAfter = (stored, days) => new Map([...stored.values()].map((row) => {
    const now = (row.GameTime - row.LastOverhaul) / YEAR

    return [row.ShipID, row.CurrentMaintSupplies - spent(firstYear(db, row), now, now + days / 365)]
  }))

  await planted('stops: supplies fill the stores once, from one stock, and take the longest of the ships', played, [`${agedBy(0.5)} where FleetID = ${FLEET}`], async () => {
    const stored = storedShips(db, FLEET)
    const arrival = leftAfter(stored, 2 * drive)
    const wants = [...stored.values()].map((row) => ({ id: row.ShipID, want: row.MaintSupplies - arrival.get(row.ShipID), rate: 10 * (strength(row.ShipClassID) + 1) }))
    const hours = Math.max(...wants.map(({ want, rate }) => want / rate))
    const evaluation = await fly({ destination: epsilon, stops: [back(earth, ['resupply'])] })
    const ship = shipIn(evaluation, FIRST)

    holds(evaluation.mission.time.transfer, hours / 24)
    holds(evaluation.fleet.supplies.received, sum(wants, ({ want }) => want))
    holds(stagesOf(ship, 2).supplies.arrival, arrival.get(FIRST))
    holds(ship.supplies.received, wants[0].want)
    const clock = 0.5 + 2 * drive / 365

    holds(ship.supplies.end, stored.get(FIRST).MaintSupplies - spent(firstYear(db, stored.get(FIRST)), clock, clock + hours / 24 / 365))
    holds(ship.supplies.end, ship.supplies.now.value - ship.supplies.use.value + ship.supplies.received.value)

    // With a stock short by half and a reserve, the ships are served by ID until it is gone, and a second stop finds nothing.
    db.run(`update FCT_Population set MaintenanceStockpile = 700 where PopulationID = ${EARTH}`)
    const short = await fly({ destination: epsilon, stops: [back(earth, ['resupply']), back(luna, [], 1), back(earth, ['resupply'])] }, { reserves: { ...NOTHING_KEPT, supplies: () => 200 } })
    let stock = 500

    for (const { id, want } of wants.sort((a, b) => a.id - b.id)) {
      const given = Math.min(want, stock)

      stock -= given
      holds(stagesOf(shipIn(short, id), 2).supplies.received, given, `ship ${id}`)
    }
    assert.equal(stock, 0)
    assert.equal(serviceOf(short, 6, 'resupply').permission, 'blocked')
    assert.equal(short.suppliesBlind, null)
    assert.deepEqual(serviceOf(short, 6, 'resupply').left, { value: 0, reserve: 200, reason: null })
    for (const item of short.ships) holds(stagesOf(item, 6).supplies.received, 0)
  })

  await planted('stops: the maintenance of a place takes from what a refill of supplies left there', played, [`${agedBy(0.5)} where FleetID = ${FLEET}`], async () => {
    const stored = storedShips(db, FLEET)
    const arrival = leftAfter(stored, 2 * drive)
    const taken = sum([...stored.values()], (item) => item.MaintSupplies - arrival.get(item.ShipID))

    // Just the supplies the stores lack: nothing is left for the maintenance, which then comes from aboard.
    db.run(`update FCT_Population set MaintenanceStockpile = ${taken} where PopulationID = ${EARTH}`)
    const row = stored.get(FIRST)
    const cost = db.query('select Cost from FCT_ShipClass where ShipClassID = ?').get(row.ShipClassID).Cost
    const evaluation = await fly({ destination: epsilon, stops: [back(earth, ['resupply'], 30)] })
    const ship = shipIn(evaluation, FIRST)

    holds(evaluation.fleet.supplies.received, taken)
    assert.ok(Math.abs(stagesOf(ship, 2).supplies.departure.value - (row.MaintSupplies - cost / 4 * most(30) * cycle / 365)) < 1e-6)
    assert.deepEqual(serviceOf(evaluation, 2, 'resupply').left, { value: 0, reserve: 0, reason: null })
  })

  const onlySupplies = (evaluation, leg) => {
    assert.deepEqual([evaluation.blind, evaluation.suppliesBlind.leg, evaluation.limiting.supplies.state, checkFor(evaluation, 'supplies').status], [null, leg, 'unknown', 'unknown'])
    for (const ship of evaluation.ships) {
      for (const result of [ship.supplies.end, ship.supplies.received, stagesOf(ship, leg).supplies.departure]) isUnknown(result, ship.name)
      for (const result of [ship.fuel.end, ship.clock.end, ship.deployment.end, stagesOf(ship, leg).supplies.arrival]) assert.ok(result.value !== null, ship.name)
    }
    assert.deepEqual([checkFor(evaluation, 'fuel').status, checkFor(evaluation, 'deployment').status, evaluation.verdict], ['met', 'met', 'unknown'])
    assert.equal(deploymentSeries(evaluation).fleet.supplies.at(-1), null)
    assert.ok(deploymentSeries(evaluation).fleet.fuel.at(-1) > 0)
  }

  await planted('stops: supplies the save cannot tell leave only the supplies unknown, and the stay as long as it can take', played, [`update FCT_Population set MaintenanceStockpile = null where PopulationID = ${EARTH}`], async () => {
    const stored = storedShips(db, FLEET)
    const arrival = leftAfter(stored, 2 * drive)
    const evaluation = await fly({ destination: epsilon, stops: [back(earth, ['resupply'])] })

    onlySupplies(evaluation, 2)
    holds(evaluation.mission.time.transfer, Math.max(...[...stored.values()].map((row) => (row.MaintSupplies - arrival.get(row.ShipID)) / (10 * (strength(row.ShipClassID) + 1)))) / 24)
  })

  await planted('stops: an order for supplies nothing can tell of leaves them unknown where the place gives no upkeep', played, [`update FCT_Population set MaintenanceStockpile = null where PopulationID = ${LUNA}`], async () => {
    const evaluation = await fly({ destination: epsilon, stops: [back(luna, ['resupply'], 2)] })
    const { left } = serviceOf(evaluation, 2, 'resupply')

    onlySupplies(evaluation, 2)
    assert.equal(evaluation.mission.segments[2].upkeep.gives, false)
    assert.ok(left.value === null && left.reason)
  })

  await planted('stops: a place that can give no ship supplies is known to give none', played, [`update FCT_Population set MaintenanceStockpile = 5000 where PopulationID = ${LUNA}`], async () => {
    const stored = storedShips(db, FLEET)

    assert.ok([...stored.values()].every((row) => strength(row.ShipClassID) === 0))
    const evaluation = await fly({ destination: epsilon, stops: [back(luna, ['resupply'])] })
    const left = leftAfter(stored, drive + (away(epsilon, point(EPSILON_POINT)) + away(point(SOL_POINT), luna)) / 4000 / DAY)

    assert.deepEqual([evaluation.suppliesBlind, serviceOf(evaluation, 2, 'resupply').permission], [null, 'blocked'])
    holds(evaluation.mission.time.transfer, 0)
    for (const ship of evaluation.ships) {
      holds(ship.supplies.received, 0)
      holds(ship.supplies.end, left.get(ship.key))
    }
  })

  const COLONISTS = 624419
  const donors = `(select ShipClassID from FCT_Ship where FleetID = ${COLONISTS})`

  await planted('stops: supply ships give only the least time of a transfer, and what is above the minimum of their class', played, [`update FCT_ShipClass set SupplyShip = 1, MinimumSupplies = 100 where ShipClassID in ${donors}`, `update FCT_Ship set CurrentMaintSupplies = 100 where FleetID = ${COLONISTS}`, `update FCT_Ship set CurrentMaintSupplies = 400 where ShipID = (select min(ShipID) from FCT_Ship where FleetID = ${COLONISTS})`, `update FCT_Population set MaintenanceStockpile = 0 where PopulationID = ${EARTH}`], async () => {
    assert.ok(strength(db.query('select min(ShipClassID) as id from FCT_Ship where FleetID = ?').get(COLONISTS).id) > 0)
    const mission = (days) => ({ destination: epsilon, stops: [back(earth, ['resupply'], days)] })
    const [open, stated] = [await fly(mission(null)), await fly(mission(20))]

    assert.equal(open.blind.leg, 2)
    holds(stated.fleet.supplies.received, Math.min(300, sum([...storedShips(db, FLEET).values()], (row) => row.MaintSupplies) - sum([...leftAfter(storedShips(db, FLEET), 2 * drive).values()], (value) => value)))
    holds(stated.mission.days, 2 * drive + 20)

    // Supplies of theirs that are not known: nothing bounds the time, so the days must be stated, and then only the supplies are unknown.
    db.run(`update FCT_Ship set CurrentMaintSupplies = null where FleetID = ${COLONISTS}`)
    const [endless, waited] = [await fly(mission(null)), await fly(mission(20))]

    assert.equal(endless.blind.leg, 2)
    onlySupplies(waited, 2)
    holds(waited.mission.days, 2 * drive + 20)

    // Ships without a store want nothing, which is an answer and takes no time.
    db.run(`update FCT_ShipClass set MaintSupplies = 0 where ShipClassID in (select ShipClassID from FCT_Ship where FleetID = ${FLEET})`)
    db.run(`update FCT_Ship set CurrentMaintSupplies = 0 where FleetID = ${FLEET}`)
    const donor = db.query('select FleetName as name, SystemID, Xcor, Ycor from FCT_Fleet where FleetID = ?').get(COLONISTS)
    const none = await fly({ destination: epsilon, stops: [back({ key: `fleet:${COLONISTS}`, kind: 'fleet', group: 'fleet', ...donor }, ['resupply'])] })

    assert.deepEqual([none.blind, none.suppliesBlind, serviceOf(none, 2, 'resupply').permission], [null, null, 'allowed'])
    holds(none.fleet.supplies.received, 0)
  })

  const GABON = db.query('select distinct ShipClassID as id from FCT_Ship where FleetID = ? and ShipClassID <> ?').get(FLEET, CZECH).id
  const partOf = (type) => db.query('select SDComponentID as id from FCT_ShipDesignComponents where ComponentTypeID = ? order by SDComponentID limit 1').get(type).id
  const fitted = (classId, type, count = 1) => `insert into FCT_ClassComponent (GameID, ClassID, ComponentID, NumComponent) values (${SCOPE.GameID}, ${classId}, ${partOf(type)}, ${count})`
  const priceOf = (id) => db.query('select Cost as cost, Size * 50 as tons from FCT_ShipClass where ShipClassID = ?').get(id)
  const facilityTons = () => { const { count, efficiency } = db.query('select (select sum(Amount) from FCT_PopulationInstallations i join DIM_PlanetaryInstallation d on d.PlanetaryInstallationID = i.PlanetaryInstallationID where i.PopID = p.PopulationID and d.MaintenanceValue > 0) as count, Efficiency as efficiency from FCT_Population p where p.PopulationID = ?').get(EPSILON); return Math.trunc(count * 1000 * efficiency) }

  await planted('stops: a commercial supply ship in the fleet gives its supplies to the upkeep and takes none, and no overhaul', played, [`update FCT_Population set MaintenanceStockpile = 0 where PopulationID = ${EPSILON}`, `update FCT_ShipClass set Commercial = 1, SupplyShip = 1 where ShipClassID = ${GABON}`, fitted(GABON, 14), `${agedBy(0.4)} where FleetID = ${FLEET}`, `update FCT_PopulationInstallations set Amount = 1000 where PopID = ${EPSILON} and PlanetaryInstallationID in (select PlanetaryInstallationID from DIM_PlanetaryInstallation where MaintenanceValue > 0)`], async () => {
    const stored = [...storedShips(db, FLEET).values()]
    const [czech, gabon] = [CZECH, GABON].map((id) => stored.filter((row) => row.ShipClassID === id))
    const price = priceOf(CZECH)

    assert.ok(facilityTons() > czech.length * price.tons)
    const evaluation = await fly({ destination: epsilon, stops: [back(epsilon, [], 30)] })
    const drawn = czech.length * price.cost / 4 * most(30) * cycle / 365

    assert.ok(drawn < sum(gabon, (row) => row.CurrentMaintSupplies))
    assert.equal(evaluation.mission.segments[1].upkeep.ships, czech.length)
    holds({ value: sum(gabon, (row) => shipIn(evaluation, row.ShipID).supplies.use.value) }, drawn)
    holds({ value: sum(gabon, (row) => stagesOf(shipIn(evaluation, row.ShipID), 1).supplies.departure.value) }, sum(gabon, (row) => row.CurrentMaintSupplies) - drawn)
    for (const row of czech) {
      const first = firstYear(db, row)
      const ship = shipIn(evaluation, row.ShipID)

      // Full cover holds the clock, and only the days after the last cycle can cost a failure.
      holds(ship.clock.end, 0.4 + (drive + 30 - counted(30) * cycle) / 365)
      holds(ship.supplies.use, spent(first, 0.4, 0.4 + drive / 365) + spent(first, 0.4 + drive / 365, 0.4 + (drive + 30 - counted(30) * cycle) / 365))
    }
    const whole = await fly({ destination: epsilon, stops: [back(epsilon, ['overhaul'])] })
    const days = Math.ceil((0.4 * 365 + drive) / (4 * cycle)) * cycle + cycle

    assert.deepEqual([whole.blind, serviceOf(whole, 1, 'overhaul').permission, serviceOf(whole, 1, 'overhaul').ships], [null, 'allowed', czech.length])
    holds(whole.mission.days, drive + days)
    holds(shipIn(whole, czech[0].ShipID).clock.end, 0)
    holds(shipIn(whole, gabon[0].ShipID).clock.end, 0.4 + (drive + days) / 365)
    db.run(`update FCT_Population set MaintenanceStockpile = 100000 where PopulationID = ${EPSILON}`)
    const filled = await fly({ destination: epsilon, stops: [back(epsilon, ['resupply'])] })

    assert.equal(serviceOf(filled, 1, 'resupply').permission, 'allowed')
    for (const row of stored) holds(shipIn(filled, row.ShipID).stops[0].supplies.received, row.MaintSupplies - (row.ShipClassID === GABON ? row.CurrentMaintSupplies : leftAfter(new Map([[row.ShipID, row]]), drive).get(row.ShipID)))
  })

  await planted('stops: a place that nothing tells of leaves the clocks it would move unknown, and the stay and the fuel known', played, [`update FCT_Race set MaintenanceCapacity = null where RaceID = ${SCOPE.RaceID} and GameID = ${SCOPE.GameID}`, `update FCT_Population set Population = null where PopulationID = ${EPSILON}`], async () => {
    const [long, brief] = [await fly({ destination: epsilon, returnTo: 'origin', stops: [back(epsilon, [], 30)] }), await fly({ destination: epsilon, returnTo: 'origin', stops: [back(epsilon, [], 1)] })]
    const [{ leave, upkeep }] = [long.mission.segments[1]]

    assert.deepEqual([leave.gives, upkeep.gives, long.blind, long.verdict], [null, null, null, 'unknown'])
    assert.deepEqual([long.clockBlind.leg, long.monthsBlind.leg, long.suppliesBlind.leg], [1, 1, 1])
    holds(long.mission.days, 2 * drive + 30)
    const ship = long.ships[0]

    for (const result of [ship.clock.end, ship.deployment.end, ship.supplies.end, ship.failure.rateEnd, ship.failure.rateWorst]) isUnknown(result)
    assert.ok(ship.fuel.end.value > 0)
    assert.deepEqual([checkFor(long, 'fuel').status, checkFor(long, 'supplies').status, checkFor(long, 'deployment').status], ['met', 'unknown', 'unknown'])
    // No cycle has to end in a day, so the clocks are those of a fleet that got nothing.
    assert.deepEqual([brief.clockBlind, brief.monthsBlind, brief.suppliesBlind.leg], [null, null, 1])
    holds(brief.ships[0].clock.end, brief.ships[0].clock.now.value + (2 * drive + 1) / 365)
  })

  await planted('stops: a budget that only a tanker carries is never met, and every figure after it says so', played, [`update FCT_Ship set Fuel = 80000000 where FleetID = ${TANKER}`, `update FCT_Population set FuelStockpile = 0 where PopulationID = ${EARTH}`, `update FCT_Ship set Fuel = (select 2.5 * ${24 * drive} * EnginePower * FuelEfficiency from FCT_ShipClass where FCT_ShipClass.ShipClassID = FCT_Ship.ShipClassID) where FleetID = ${FLEET}`], async () => {
    const evaluation = await fly({ destination: epsilon, returnTo: epsilon, stops: [back(earth, ['refuel'], 60)] })
    const said = ({ assumptions }) => assumptions.includes(evaluation.fuelBound.reason)

    assert.deepEqual([evaluation.stop, evaluation.fuelBound.leg, evaluation.verdict, checkFor(evaluation, 'fuel').status], [null, 2, 'unknown', 'unknown'])
    // The checklist tells the doubt once too.
    const doubted = withDoubt(evaluation)
    const unsure = checklistRows(doubted).filter(({ status }) => status === 'unknown')

    assert.equal(checklistCause(doubted).reason, doubted.doubt.reason)
    assert.ok(unsure.length > 1 && unsure.every(({ reasons }) => reasons.every(({ reason }) => reason !== doubted.doubt.reason)))
    assert.equal(evaluation.reaches.home, null)
    for (const { fuel, budgets, stops } of evaluation.ships) {
      assert.deepEqual([said(fuel.end), said(stops[0].fuel.departure), said(fuel.destination), said(stops[0].fuel.arrival)], [true, true, false, false])
      assert.equal(budgets.fuel.status, 'unknown')
    }
    // Under a reserve the ships cannot keep, the budget is not met, and whether they get there still hangs on the tanker.
    const kept = await fly({ destination: epsilon, returnTo: epsilon, stops: [back(earth, ['refuel'], 60)] }, { limits: { fuelReserve: 1 } })

    assert.deepEqual([kept.stop, checkFor(kept, 'fuel').status, kept.reaches], [null, 'not-met', { destination: true, home: null }])
    // With the fuel for the whole way aboard, the transfer decides nothing.
    db.run(`update FCT_Ship set Fuel = (select 3.5 * ${24 * drive} * EnginePower * FuelEfficiency from FCT_ShipClass where FCT_ShipClass.ShipClassID = FCT_Ship.ShipClassID) where FleetID = ${FLEET}`)
    assert.equal(checkFor(await fly({ destination: epsilon, returnTo: epsilon, stops: [back(earth, ['refuel'], 60)] }), 'fuel').status, 'met')
  })

  await check('route: a class that starts at a fleet with orders has no way home', async () => {
    const tug = { key: `fleet:${TUG}`, kind: 'fleet', group: 'fleet', ...db.query('select FleetName as name, SystemID, Xcor, Ycor from FCT_Fleet where FleetID = ?').get(TUG) }
    const evaluation = await fly({ origin: tug, destination: epsilon, returnTo: 'origin' }, { subject: { type: 'class', id: CZECH }, state: { clockYears: 0.5, deploymentMonths: 1, fuelShare: 1, supplyShare: 1 } })

    assert.deepEqual([evaluation.blind.leg, evaluation.reaches], [1, { destination: true, home: null }])
  })

  await check('stops: two stops in one second have figures of their own', async () => {
    const evaluation = await fly({ destination: epsilon, stops: [back(luna, ['refuel']), back(luna, [], 3)] })
    const [first, second] = evaluation.ships[0].stops

    assert.equal(serviceOf(evaluation, 2, 'refuel').permission, 'blocked')
    assert.deepEqual([first.leg, second.leg], [2, 3])
    holds(first.clock.departure, first.clock.arrival.value)
    holds(second.clock.departure, second.clock.arrival.value + 3 / 365)
    holds(first.deployment.departure, second.deployment.arrival.value)
  })

  await check('stops: a stop with no order, no days and no rest leaves the mission unknown from there', async () => {
    const evaluation = await fly({ destination: epsilon, returnTo: 'origin', stops: [back(epsilon, [])] })

    assert.deepEqual([evaluation.blind.leg, evaluation.blind.needsDays, evaluation.verdict, evaluation.reaches.destination], [1, { atLeast: null, kind: 'open' }, 'unknown', true])
    assert.equal(evaluation.mission.segments[1].leave.gives, true)
    isUnknown(evaluation.mission.days)
  })

  await check('route: a destination where the fleet is already takes no time and has its chart', async () => {
    const evaluation = await fly({ destination: earth })

    holds(evaluation.mission.days, 0)
    assert.deepEqual(deploymentSeries(evaluation).days, [0])
  })

  await planted('modules: a recreational module rests the crews under way, on the cycles of the game', played, [fitted(CZECH, 57), `${awayFor(6)} where FleetID = ${FLEET}`], async () => {
    const { GameTime, LastGrowthTime } = db.query('select GameTime, LastGrowthTime from FCT_Game where GameID = ?').get(SCOPE.GameID)
    const first = cycle - (GameTime - LastGrowthTime) / DAY
    const basis = await load(played, SCOPE, { type: 'fleet', id: FLEET })
    const [brief, long] = [first + cycle + 1, 120].map((days) => evaluateDeployment(basis, { days }))

    assert.deepEqual(brief.modules, { recreation: true, maintenance: false })
    // Two cycles end on the way, and each takes ten times its length off.
    for (const ship of brief.ships) holds(ship.deployment.end, 6 + (first + cycle + 1 - 20 * cycle) / 30)
    for (const ship of long.ships) {
      holds(ship.deployment.end, ((120 - first) % cycle) / 30)
      assert.equal(ship.budgets.deployment.state, 'unlimited')
    }
    const route = await fly({ destination: epsilon, returnTo: 'origin' })

    holds(route.ships[0].deployment.end, Math.max(0, 6 * 30 + first + cycle * Math.floor((2 * drive - first) / cycle) - 10 * cycle * (Math.floor((2 * drive - first) / cycle) + 1)) / 30 + ((2 * drive - first) % cycle) / 30)
  })

  await planted('modules: maintenance modules hold the clocks under way, for supplies of the ships themselves', played, [fitted(CZECH, 48, 5000), `${agedBy(0.4)} where FleetID = ${FLEET}`, `update FCT_Fleet set AssignedPopulationID = 0 where FleetID = ${FLEET}`], async () => {
    const { GameTime, LastGrowthTime } = db.query('select GameTime, LastGrowthTime from FCT_Game where GameID = ?').get(SCOPE.GameID)
    const first = cycle - (GameTime - LastGrowthTime) / DAY
    const stored = [...storedShips(db, FLEET).values()]
    const { capacity, modifier } = db.query('select MaintenanceCapacity as capacity, EconomicProdModifier as modifier from FCT_Race where RaceID = ? and GameID = ?').get(SCOPE.RaceID, SCOPE.GameID)
    const count = stored.filter((row) => row.ShipClassID === CZECH).length

    assert.ok(count * 5000 * capacity * modifier > sum(stored, (row) => priceOf(row.ShipClassID).tons))
    const evaluation = evaluateDeployment(await load(played, SCOPE, { type: 'fleet', id: FLEET }), { days: 60 })
    const ends = Math.floor((60 - first) / cycle) + 1

    for (const row of stored) {
      const ship = shipIn(evaluation, row.ShipID)

      // The first cycle counts the time before the start too, so the clock is held at the age it had when the last one ended.
      holds(ship.clock.end, 0.4 - (cycle - first) / 365 + ((60 - first) % cycle) / 365)
      holds(ship.supplies.use, ends * cycle / 365 * priceOf(row.ShipClassID).cost / 4)
      assert.deepEqual([ship.budgets.supplies.status, ship.budgets.supplies.state], ['met', 'unknown'])
    }
    assert.deepEqual(evaluation.modules, { recreation: false, maintenance: true })
    const route = await fly({ destination: epsilon })

    holds(shipIn(route, FIRST).supplies.use, (Math.floor((drive - first) / cycle) + 1) * cycle / 365 * priceOf(CZECH).cost / 4)
  })

  await check('stops: a detour adds its distance, and the destination is where the detour ends', async () => {
    const evaluation = await fly({ destination: epsilon, stops: [out(ceti, [], 5)] })
    const far = earthToEpsilon() - away(point(EPSILON_POINT), epsilon) + away(point(EPSILON_POINT), point(CETI_POINT)) + away(point(ERIDANI_POINT), ceti)
    const days = (far + epsilonToCeti()) / 4000 / DAY

    assert.equal(evaluation.mission.destinationLeg, 2)
    holds(evaluation.mission.km, far + epsilonToCeti())
    holds(evaluation.mission.time.nominal, days)
    holds(evaluation.mission.destinationDays, days + 5)
    holds(evaluation.ships[0].fuel.destination, evaluation.ships[0].fuel.end.value)
    assert.deepEqual(evaluation.mission.positions.mode, 'static')
    partsAddUp(evaluation)
  })

  // ---- Places that move ----------------------------------------------------------------------------------------------

  // Epsilon's body on a circle through its saved position, once in 400 days. Its bearing falls with time.
  const AU = 149600000
  const radius = Math.hypot(epsilon.Xcor, epsilon.Ycor)
  const phase = Math.atan2(epsilon.Ycor, epsilon.Xcor)
  const circling = { id: 1, systemId: epsilon.SystemID, starId: 1, bodyClass: 3, trojan: 0, distance: radius / AU, bearing: (phase * 180 / Math.PI + 450) % 360, year: 9600, eccentricity: 0, direction: 0, parentId: 0, parentType: 0, fixed: 0, xcor: epsilon.Xcor, ycor: epsilon.Ycor }
  const epsilonAt = (days) => ({ Xcor: radius * Math.cos(phase - 2 * Math.PI * days / 400), Ycor: radius * Math.sin(phase - 2 * Math.PI * days / 400) })
  const orbitsOf = (bodies) => ({ bodies: Object.fromEntries(bodies.map((body) => [body.id, body])), stars: { 1: { id: 1, component: 1, xcor: 0, ycor: 0 } }, points: {}, hidden: {}, hiddenPoints: {}, bodyOf: { [EPSILON]: 1 } })
  const flyMoving = async (route, bodies, options = {}) => {
    const [basis, jumpPoints, facts, services] = await Promise.all([fleetOf(FLEET), loadJumpPoints(database, SCOPE), loadPositionFacts(database, SCOPE), loadMissionServices(database, SCOPE)])

    return evaluateDeployment(basis, { route: missionRoute(basis, { jumpPoints, facts: { ...facts, clock: { ...facts.clock, orbitalMotion: 1 }, orbits: orbitsOf(bodies) }, ...route }), services, reserves: NOTHING_KEPT, ...options })
  }
  const toSol = away(earth, point(SOL_POINT))
  // Days from Earth to where the body is met, by going round until the time no longer changes.
  const meets = () => {
    let days = drive

    for (let round = 0; round < 50; round++) days = (toSol + away(point(EPSILON_POINT), epsilonAt(days))) / 4000 / DAY

    return days
  }
  const nearKm = (actual, expected, what) => assert.ok(Math.abs(actual - expected) <= 60000, `${what}: ${actual} km against ${expected}`)

  await check('moving: a stop is reached where its body will be, the way back leaves from where the stay has taken it, and the place gives what it gives at its saved position', async () => {
    const route = { destination: epsilon, returnTo: earth, stops: [back(epsilon, ['refuel'], 40)] }
    const [evaluation, held] = [await flyMoving(route, [circling]), await fly(route)]
    const [there, stay, home] = evaluation.mission.segments
    const arrives = meets()
    const homeward = away(epsilonAt(arrives + 40), point(EPSILON_POINT)) + toSol

    // Within the 30 minutes of a fixed step of the orbits.
    assert.equal(evaluation.mission.positions.mode, 'mixed')
    nearKm(there.km, arrives * 4000 * DAY, 'the way there')
    nearKm(home.km, homeward, 'the way back, forty days on')
    holds(evaluation.mission.km, there.km + home.km)
    holds(evaluation.mission.time.nominal, (there.km + home.km) / 4000 / DAY)
    holds(evaluation.mission.days, (there.km + home.km) / 4000 / DAY + 40)
    closeTo(there.savedKm, earthToEpsilon())
    holds(evaluation.mission.saved.km, held.mission.km.value)
    assert.ok(Math.abs(home.km - home.savedKm) > 1e6, 'forty days take the body away')
    assert.deepEqual(stay.services.map(({ key, permission }) => [key, permission]), held.mission.segments[1].services.map(({ key, permission }) => [key, permission]))
    assert.deepEqual([stay.place.Xcor, stay.place.Ycor], [epsilon.Xcor, epsilon.Ycor])
    for (const ship of evaluation.ships) holds(ship.fuel.used, ship.fuel.burn.value * (there.km + home.km) / 4000 / DAY)
  })

  await check('moving: a change of the orbit moves every figure that rests on it, and one that is not read leaves the figures of the saved positions with the reason', async () => {
    const route = { destination: epsilon, returnTo: 'origin' }
    const [slow, fast, unread, held] = [await flyMoving(route, [circling]), await flyMoving(route, [{ ...circling, year: 4800 }]), await flyMoving(route, []), await fly(route)]
    const figures = ({ mission, ships, fleet }) => [mission.km, mission.days, mission.destinationDays, mission.time.sea, ships[0].fuel.end, ships[0].clock.end, ships[0].deployment.end, fleet.fuel.end].map(({ value }) => value)

    figures(fast).forEach((value, index) => assert.notEqual(value, figures(slow)[index], `figure ${index}`))
    assert.deepEqual(figures(unread), figures(held))
    assert.equal(unread.mission.positions.mode, 'static')
    assert.equal(unread.mission.saved, null)
    assert.ok(unread.mission.positions.conditions.some(({ code }) => code === 'orbit-missing'))
  })

  await check('moving: with the departure not known a leg has no arrival, and a fleet that cannot be flown has none either', async () => {
    const evaluation = await flyMoving({ destination: earth, returnTo: epsilon, stops: [out(contactAt('Unknown ship'), [], 2)] }, [circling])
    const last = evaluation.mission.segments[evaluation.mission.segments.length - 1]

    assert.equal(last.to.key, epsilon.key)
    isUnknown(last.arrival)
    assert.ok(last.positions.conditions.some(({ code }) => code === 'arrival-unknown'))
    assert.ok(evaluation.mission.positions.conditions.some(({ code }) => code === 'arrival-unknown'))
    const basis = await fleetOf(FLEET)
    const facts = { ...(await loadPositionFacts(database, SCOPE)), orbits: orbitsOf([circling]) }
    const grounded = { ...basis, ships: basis.ships.map((ship) => ({ ...ship, row: { ...ship.row, EnginePower: 0, UndamagedEnginePower: 0, MaxSpeed: 0 } })) }
    const still = evaluateDeployment(grounded, { route: missionRoute(grounded, { destination: epsilon, jumpPoints: await loadJumpPoints(database, SCOPE), facts }) })

    assert.equal(still.mission.segments, null)
    assert.equal(still.mission.positions.mode, 'static')
    assert.ok(still.mission.positions.conditions.some(({ code }) => code === 'speed-unknown'))
  })

  await check('moving: a stop at the place the fleet starts from adds no flight, however far its body goes', async () => {
    const evaluation = await flyMoving({ origin: epsilon, destination: earth, stops: [out(epsilon, [], 20)] }, [circling])

    assert.deepEqual(evaluation.mission.segments.map(({ kind }) => kind), ['stop', 'flight'])
    nearKm(evaluation.mission.segments[1].km, away(epsilonAt(20), point(EPSILON_POINT)) + toSol, 'the flight from where the body is after twenty days')
  })

  await check('stops: where a contact is met is not known, so nothing is told from the flight to it on', async () => {
    const contact = contactAt('Unknown ship')
    const evaluation = await fly({ destination: epsilon, returnTo: 'origin', stops: [back(contact, [], 2)] })

    assert.deepEqual([evaluation.blind.leg, evaluation.verdict, evaluation.reaches], [1, 'unknown', { destination: true, home: null }])
    holds(evaluation.mission.destinationDays, drive)
    for (const result of [evaluation.mission.days, evaluation.mission.time.total, evaluation.mission.time.waiting, evaluation.mission.segments[2].arrival, evaluation.ships[0].fuel.home, evaluation.ships[0].clock.end, evaluation.ships[0].supplies.end, evaluation.ships[0].deployment.end, evaluation.fleet.fuel.end]) isUnknown(result)
    assert.deepEqual([evaluation.limiting.fuel.state, evaluation.limiting.fuel.complete], ['unknown', false])
  })

  const near = [`update FCT_JumpPoint set Xcor = (select Xcor + 4000 from FCT_JumpPoint p where p.WarpPointID = ${EPSILON_POINT}), Ycor = (select Ycor from FCT_JumpPoint p where p.WarpPointID = ${EPSILON_POINT}) where WarpPointID = ${CETI_POINT}`]

  await planted('stops: the shock of a transit holds the next one, counts as waiting, burns nothing and runs down during a stop', played, near, async () => {
    const stored = [...storedShips(db, FLEET).values()]
    const shock = (seconds) => Math.max(...stored.map((row) => Math.trunc(seconds * (2 - performance(row)))))
    // The second jump point is one second of flight from the first.
    const [longest, shortest] = [shock(180) + 2 * 21600 - 1, shock(121) - 1]
    const km = away(earth, point(SOL_POINT)) + 4000 + away(point(ERIDANI_POINT), ceti)
    const held = await fly({ destination: ceti, stops: [back(ceti, [], 1)] })
    const between = { key: `jump:${EPSILON_POINT}`, kind: 'jump', group: 'jump', name: 'Jump point', SystemID: ERIDANI, ...point(EPSILON_POINT) }
    const [rested, hasty] = [await fly({ destination: ceti, stops: [out(between, [], 1)] }), await fly({ destination: ceti, stops: [out(between, [], 0.1)] })]
    const without = await fly({ destination: ceti })

    holds(held.mission.time.nominal, km / 4000 / DAY)
    holds(held.mission.time.sea, km / 4000 / DAY)
    holds(held.mission.time.waiting, 1 + longest / DAY)
    holds(held.mission.time.shortest, km / 4000 / DAY + 1 + shortest / DAY)
    holds(held.mission.destinationDays, (km / 4000 + longest) / DAY)
    holds(held.ships[0].fuel.used, hourly(stored[0], 4000) * km / 4000 / HOUR)
    holds(held.ships[0].clock.end, held.ships[0].clock.now.value + held.mission.days.value / 365)
    partsAddUp(held)
    // A day at the first jump point outlasts the shock, and a tenth of one shortens the wait at the second by as much.
    holds(rested.mission.time.waiting, 1)
    holds(hasty.mission.time.waiting, longest / DAY)
    holds(hasty.mission.segments[2].arrival, held.mission.destinationDays.value)
    holds(without.mission.days, (km / 4000 + longest) / DAY)
    // A day of waiting at the destination makes the mission a day longer and changes nothing else.
    holds(held.mission.days, without.mission.days.value + 1)
    holds(held.mission.destinationDays, without.mission.destinationDays.value)
    for (const key of ['nominal', 'sea', 'transfer', 'recovery']) holds(held.mission.time[key], without.mission.time[key].value, key)
    for (const [index, ship] of held.ships.entries()) {
      const plainShip = without.ships[index]
      const row = stored.find(({ ShipID }) => ShipID === ship.key)
      const now = (row.GameTime - row.LastOverhaul) / YEAR

      for (const read of [({ fuel }) => fuel.end, ({ fuel }) => fuel.used, ({ budgets }) => budgets.fuel.required, ({ budgets }) => budgets.deployment.lasts, ({ budgets }) => budgets.supplies.lasts, ({ fuel }) => fuel.destination]) holds(read(ship), read(plainShip).value, ship.name)
      holds(ship.clock.end, plainShip.clock.end.value + 1 / 365)
      holds(ship.deployment.end, plainShip.deployment.end.value + 1 / 30)
      holds(ship.supplies.use, spent(firstYear(db, row), now, now + without.mission.days.value / 365 + 1 / 365))
      // The budgets take the longest wait, and the result says that it is one.
      holds(plainShip.budgets.deployment.required, (row.GameTime - row.LastShoreLeave) / MONTH + without.mission.days.value / 30)
      assert.ok(plainShip.budgets.deployment.required.assumptions.some((text) => without.mission.days.assumptions.includes(text) && text.includes('at their longest')))
    }
    holds(without.mission.time.shortest, (km / 4000 + shortest) / DAY)
  })

  await planted('stops: a nebula whose cap is no speed at all leaves the flight through it unknown', played, [`update FCT_System set DustDensity = 1000000000 where SystemID = ${ERIDANI}`], async () => {
    const evaluation = await fly({ destination: epsilon, returnTo: 'origin', stops: [out(luna, [], 1)] })

    assert.deepEqual([evaluation.blind.leg, evaluation.reaches.destination], [2, null])
    isUnknown(evaluation.mission.destinationDays)
    holds(evaluation.mission.segments[1].departure, away(earth, luna) / 4000 / DAY + 1)
  })

  await planted('route: a nebula slows a flight without stops to its cap, for the same fuel', played, [`update FCT_System set DustDensity = 2.5 * (select min(ArmourThickness) from FCT_ShipClass where ShipClassID in (select ShipClassID from FCT_Ship where FleetID = ${FLEET})) where SystemID = ${SOL}`], async () => {
    const evaluation = await fly({ destination: luna })
    const km = away(earth, luna)
    const ship = shipIn(evaluation, FIRST)

    holds(evaluation.mission.days, km / 1000 / DAY)
    holds(evaluation.mission.time.nominal, km / 4000 / DAY)
    holds(ship.fuel.used, ship.fuel.burn.value * km / 4000 / DAY)
  })

  await check('stops: a class takes part with what is stated of it, and an overhaul needs its clock', async () => {
    const mission = { origin: luna, destination: epsilon, stops: [out(earth, ['refuel', 'overhaul'])] }
    const stateless = await fly(mission, { subject: { type: 'class', id: CZECH }, state: { clockYears: null, deploymentMonths: 1, fuelShare: 0.5, supplyShare: 1 } })
    const whole = await fly(mission, { subject: { type: 'class', id: CZECH }, state: { clockYears: 0.5, deploymentMonths: 1, fuelShare: 0.5, supplyShare: 1 } })

    assert.equal(stateless.blind.leg, 1)
    assert.equal(whole.blind, null)
    // The class adds its tons to those the 280 facilities of Earth cover, and has the margin cycle in ordinary upkeep.
    const share = Math.min(1, 280000 / (280000 / covered(280) + priceOf(CZECH).tons))

    holds(whole.ships[0].clock.end, ((1 - share) * cycle + drive) / 365)
    holds(whole.ships[0].stops[0].fuel.departure, 3922000)
  })

  // ---------- DEP-LEGS reconciliation checks ----------

  await planted('DEP-LEGS: combined Refuel + Resupply + Overhaul respects order and split consecutive stops avoid double-charging cycles', played, [`${agedBy(0.4)} where FleetID = ${FLEET}`, 'update FCT_Ship set CurrentMaintSupplies = (select MaintSupplies from FCT_ShipClass where FCT_ShipClass.ShipClassID = FCT_Ship.ShipClassID) * 0.5 where FleetID = ' + FLEET, `update FCT_Population set MaintenanceStockpile = 20000 where PopulationID = ${EARTH}`, facilities(126)], async () => {
    const afterFirst = await fly({ destination: epsilon, returnTo: epsilon, stops: [back(earth, ['refuel', 'resupply', 'overhaul'])] })
    const overhaulFirst = await fly({ destination: epsilon, returnTo: epsilon, stops: [back(earth, ['overhaul', 'refuel', 'resupply'])] })
    const stopAfter = afterFirst.mission.segments[2]
    const stopFirst = overhaulFirst.mission.segments[2]

    assert.deepEqual([afterFirst.blind, overhaulFirst.blind], [null, null])
    // Colony refuel and resupply run in parallel, and overhaul runs sequentially beside them.
    assert.ok(stopAfter.transfer > 0 && stopFirst.transfer > 0)
    const stored = storedShips(db, FLEET)
    const arrival = leftAfter(stored, 2 * drive)
    const rate = db.query('select MaxRefuellingRate from FCT_Race where GameID = ? and RaceID = ?').get(SCOPE.GameID, SCOPE.RaceID).MaxRefuellingRate
    const transfer = Math.max(...[...stored.values()].map((row) => Math.max(hourly(row, 4000) * 24 * 2 * drive / rate, (row.MaintSupplies - arrival.get(row.ShipID)) / (10 * (strength(row.ShipClassID) + 1))))) / 24
    const recovery = Math.ceil((0.4 * 365 + 2 * drive + transfer) / (5 * covered(126) - 1) / cycle) * cycle + cycle

    assert.ok(transfer < cycle)
    closeTo(stopAfter.transfer / DAY, transfer)
    closeTo((stopAfter.endSeconds - stopAfter.startSeconds) / DAY, transfer + recovery)
    assert.ok(stopFirst.turns[0] > 0 && stopFirst.turns[2] === stopFirst.turns[0])
    assert.ok(stopAfter.turns[0] === 0 && stopAfter.turns[2] === 0)
    // Consecutive stops at Earth charge the same worst-case cycle count as one combined stay of the same length.
    const resupplyOnly = await fly({ destination: epsilon, returnTo: epsilon, stops: [back(earth, ['resupply'], 1)] })
    const split = await fly({ destination: epsilon, returnTo: epsilon, stops: [back(earth, ['resupply'], 1), back(earth, ['overhaul'])] })
    const single = await fly({ destination: epsilon, returnTo: epsilon, stops: [back(earth, ['resupply', 'overhaul'], (split.mission.segments[3].endSeconds - split.mission.segments[2].startSeconds) / DAY)] })

    assert.equal(resupplyOnly.blind, null)
    assert.deepEqual([split.blind, single.blind], [null, null])
    const splitEnd = shipIn(split, FIRST).supplies.use.value
    const singleEnd = shipIn(single, FIRST).supplies.use.value

    assert.ok(Math.abs(splitEnd - singleEnd) < 1, `split ${splitEnd} vs single ${singleEnd} double-charged a cycle`)
    // Interrupted overhaul marks the order 'open', never green 'given', with kind 'overhaul'.
    const cut = await fly({ destination: epsilon, returnTo: epsilon, stops: [back(earth, ['refuel', 'resupply', 'overhaul'], 1)] })
    const [cutRow] = stopRows(cut)

    assert.equal(cut.blind.needsDays.kind, 'overhaul')
    assert.equal(cutRow.orders.find(({ key }) => key === 'overhaul').state, 'open')
    assert.equal(cutRow.needsDays.kind, 'overhaul')
  })

  await planted('DEP-LEGS: stationary tanker and supply ship transfers run sequentially and gate a following overhaul', played, [`update FCT_Ship set Fuel = 80000000 where FleetID = ${TANKER}`, `update FCT_Population set FuelStockpile = 0, MaintenanceStockpile = 0 where PopulationID = ${EARTH}`, `update FCT_Ship set Fuel = (select 2.5 * ${24 * drive} * EnginePower * FuelEfficiency from FCT_ShipClass where FCT_ShipClass.ShipClassID = FCT_Ship.ShipClassID) where FleetID = ${FLEET}`, `${agedBy(0.4)} where FleetID = ${FLEET}`, `update FCT_Ship set CurrentMaintSupplies = (select MaintSupplies from FCT_ShipClass where FCT_ShipClass.ShipClassID = FCT_Ship.ShipClassID) * 0.5 where FleetID = ${FLEET}`, `update FCT_ShipClass set SupplyShip = 1, MinimumSupplies = 0 where ShipClassID in ${donors}`, `update FCT_Ship set CurrentMaintSupplies = 50000 where FleetID = ${COLONISTS}`], async () => {
    const blocked = await fly({ destination: epsilon, returnTo: epsilon, stops: [back(earth, ['refuel', 'resupply', 'overhaul'], 60)] })

    assert.equal(blocked.blind.leg, 2)
    assert.equal(blocked.blind.needsDays.kind, 'overhaul')
    // Overhaul first with 60 days still stops on the tanker transfer after overhaul; 120 days clears both sequentially.
    const shortAfter = await fly({ destination: epsilon, returnTo: epsilon, stops: [back(earth, ['overhaul', 'refuel', 'resupply'], 60)] })

    assert.equal(shortAfter.blind.leg, 2)
    assert.equal(shortAfter.blind.needsDays.kind, 'transfer')
    const first = await fly({ destination: epsilon, returnTo: epsilon, stops: [back(earth, ['overhaul', 'refuel', 'resupply'], 120)] })

    assert.equal(first.blind, null)
    const seg = first.mission.segments[2]
    const fuelLen = seg.turns[1] - seg.turns[0]
    const supplyLen = seg.turns[3] - seg.turns[2]
    const workDays = (Math.ceil((0.4 * 365 + 2 * drive) / 4 / cycle) + 1) * cycle
    const tankerDays = sum([...storedShips(db, FLEET).values()], (row) => row.FuelCapacity - hourly(row, 4000) * 24 * 0.5 * drive) / 20000 / 24
    const timeline = timelineOf(first, toldSeries(first))

    closeTo(first.fuelBound.seconds / DAY, 2 * drive + workDays)
    closeTo(first.fuelFullBound.seconds / DAY, 2 * drive + workDays)
    closeTo(first.suppliesBound.seconds / DAY, 2 * drive + workDays + tankerDays)
    closeTo(timeline.charts.find(({ key }) => key === 'fuel').mostFrom, 2 * drive + workDays)
    closeTo(timeline.charts.find(({ key }) => key === 'supplies').mostFrom, 2 * drive + workDays + tankerDays)
    assert.ok(seg.turns[0] > 0 && Math.abs(seg.turns[2] - seg.turns[1]) < 1e-6)
    assert.ok(Math.abs(seg.transfer - (fuelLen + supplyLen)) < 1e-6)
    assert.ok(fuelLen > 0 && supplyLen > 0)
    const between = (seg.turns[0] + Math.max(fuelLen, supplyLen) + Math.min(fuelLen, supplyLen) / 2) / DAY
    const midCut = await fly({ destination: epsilon, returnTo: epsilon, stops: [back(earth, ['overhaul', 'refuel', 'resupply'], between)] })

    assert.equal(midCut.blind.leg, 2)
    assert.equal(midCut.blind.needsDays.kind, 'transfer')
  })

  await planted('DEP-LEGS: cruise share holds nebula speed cap permanently without changing fuel per km or tainting jump waits', played, [`update FCT_System set DustDensity = 10 where SystemID = ${SOL}`], async () => {
    const slow = await fly({ destination: epsilon }, { cruise: 0.5 })
    const fast = await fly({ destination: epsilon }, { cruise: 1 })
    const times = missionTimes(slow)

    assert.equal(slow.blind, null)
    assert.ok(slow.mission.days.value > fast.mission.days.value)
    holds(shipIn(slow, FIRST).fuel.used, shipIn(fast, FIRST).fuel.used.value)
    // Pure jump shock wait has no open-ended transfer bound.
    assert.equal(times.parts.find(({ key }) => key === 'waiting').bound, null)
  })

  await planted('DEP-LEGS: exact colony fuel boundary flips the limiting ship', played, [`update FCT_Population set FuelStockpile = 0 where PopulationID = ${EARTH}`], async () => {
    const stored = [...storedShips(db, FLEET).values()].sort((a, b) => a.ShipID - b.ShipID)
    const firstNeed = stored[0].EnginePower * stored[0].FuelEfficiency * 24 * 2 * drive

    db.run(`update FCT_Ship set Fuel = (select FuelCapacity from FCT_ShipClass where FCT_ShipClass.ShipClassID = FCT_Ship.ShipClassID) where FleetID = ${FLEET}`)
    db.run(`update FCT_Ship set Fuel = ${firstNeed} where ShipID = ${stored[0].ShipID}`)
    const fullNeed = stored[0].FuelCapacity

    db.run(`update FCT_Population set FuelStockpile = ${fullNeed} where PopulationID = ${EARTH}`)
    const exact = await fly({ destination: epsilon, returnTo: epsilon, stops: [back(earth, ['refuel'])] })

    assert.ok(Math.abs(stagesOf(shipIn(exact, stored[0].ShipID), 2).fuel.departure.value - stored[0].FuelCapacity) < 1)
    assert.equal(stagesOf(shipIn(exact, stored[1].ShipID), 2).fuel.received.value, 0)
    db.run(`update FCT_Ship set Fuel = ${stored[1].EnginePower * stored[1].FuelEfficiency * 24 * 2.5 * drive} where ShipID = ${stored[1].ShipID}`)
    const exactFlip = await fly({ destination: epsilon, returnTo: epsilon, stops: [back(earth, ['refuel'])] })

    assert.equal(checkFor(exactFlip, 'fuel').ship.key, stored[1].ShipID)
    db.run(`update FCT_Population set FuelStockpile = ${fullNeed - 10} where PopulationID = ${EARTH}`)
    const short = await fly({ destination: epsilon, returnTo: epsilon, stops: [back(earth, ['refuel'])] })

    assert.ok(stagesOf(shipIn(short, stored[0].ShipID), 2).fuel.departure.value < stored[0].FuelCapacity - 5)
    assert.ok(stagesOf(shipIn(short, stored[0].ShipID), 2).fuel.departure.value < stagesOf(shipIn(exact, stored[0].ShipID), 2).fuel.departure.value - 5)
    db.run(`update FCT_Population set FuelStockpile = ${firstNeed * 0.1} where PopulationID = ${EARTH}`)
    const shortFlip = await fly({ destination: epsilon, returnTo: epsilon, stops: [back(earth, ['refuel'])] })

    assert.equal(checkFor(shortFlip, 'fuel').ship.key, stored[0].ShipID)
  })

  await planted('DEP-LEGS: two ships competing for one tanker, supply ship or maintenance pool follow game priorities and recompute the limiting ship', played, [`update FCT_Population set FuelStockpile = 0, MaintenanceStockpile = 0 where PopulationID = ${EARTH}`, `update FCT_ShipClass set MinimumFuel = 0, MinimumSupplies = 0 where ShipClassID in (select ShipClassID from FCT_Ship where FleetID in (${TANKER}, ${COLONISTS}))`, `update FCT_Ship set Fuel = 0 where FleetID = ${TANKER}`], async () => {
    const stored = [...storedShips(db, FLEET).values()].sort((a, b) => a.ShipID - b.ShipID)
    const [a, b] = [stored[0], stored[1]]
    const g = stored.find((row) => row.ShipClassID !== a.ShipClassID)
    const legBurn = (row) => row.EnginePower * row.FuelEfficiency * 24 * 2 * drive
    const tankerShip = db.query(`select min(ShipID) as id from FCT_Ship where FleetID = ${TANKER}`).get().id
    const supplyShip = db.query(`select min(ShipID) as id from FCT_Ship where FleetID = ${COLONISTS}`).get().id

    // Tanker competition by RefuelPriority.
    const startA = legBurn(a) * 1.1
    const startB = legBurn(b) * 1.1
    const oneNeed = Math.floor(a.FuelCapacity - (startA - legBurn(a)))

    db.run(`update FCT_Ship set Fuel = (select FuelCapacity from FCT_ShipClass where FCT_ShipClass.ShipClassID = FCT_Ship.ShipClassID) where FleetID = ${FLEET}`)
    db.run(`update FCT_Ship set Fuel = ${startA} where ShipID = ${a.ShipID}`)
    db.run(`update FCT_Ship set Fuel = ${startB} where ShipID = ${b.ShipID}`)
    db.run(`update FCT_Ship set Fuel = ${oneNeed} where ShipID = ${tankerShip}`)
    db.run(`update FCT_Ship set RefuelPriority = 1 where ShipID = ${a.ShipID}`)
    db.run(`update FCT_Ship set RefuelPriority = 2 where ShipID = ${b.ShipID}`)
    const tankA = await fly({ destination: epsilon, returnTo: epsilon, stops: [back(earth, ['refuel'], 120)] })

    assert.ok(stagesOf(shipIn(tankA, a.ShipID), 2).fuel.received.value > 0)
    assert.equal(stagesOf(shipIn(tankA, b.ShipID), 2).fuel.received.value, 0)
    assert.ok(shipIn(tankA, b.ShipID).budgets.fuel.lasts.value < shipIn(tankA, a.ShipID).budgets.fuel.lasts.value)
    db.run(`update FCT_Ship set RefuelPriority = 2 where ShipID = ${a.ShipID}`)
    db.run(`update FCT_Ship set RefuelPriority = 1 where ShipID = ${b.ShipID}`)
    const tankB = await fly({ destination: epsilon, returnTo: epsilon, stops: [back(earth, ['refuel'], 120)] })

    assert.ok(stagesOf(shipIn(tankB, b.ShipID), 2).fuel.received.value > 0)
    assert.equal(stagesOf(shipIn(tankB, a.ShipID), 2).fuel.received.value, 0)
    assert.ok(shipIn(tankB, a.ShipID).budgets.fuel.lasts.value < shipIn(tankB, b.ShipID).budgets.fuel.lasts.value)

    // Supply ship competition by ResupplyPriority.
    const capA = db.query(`select MaintSupplies from FCT_ShipClass where ShipClassID = ${a.ShipClassID}`).get().MaintSupplies
    const capB = db.query(`select MaintSupplies from FCT_ShipClass where ShipClassID = ${b.ShipClassID}`).get().MaintSupplies
    const halfA = Math.floor(capA * 0.5)
    const halfB = Math.floor(capB * 0.5)

    db.run(`update FCT_ShipClass set SupplyShip = 1, MinimumSupplies = 0 where ShipClassID in ${donors}`)
    db.run(`update FCT_Ship set CurrentMaintSupplies = 0 where FleetID = ${COLONISTS}`)
    db.run(`update FCT_Ship set CurrentMaintSupplies = ${capA - halfA} where ShipID = ${supplyShip}`)
    db.run(`update FCT_Ship set Fuel = (select FuelCapacity from FCT_ShipClass where FCT_ShipClass.ShipClassID = FCT_Ship.ShipClassID) where FleetID = ${FLEET}`)
    db.run(`${agedBy(0.1)} where FleetID = ${FLEET}`)
    db.run(`update FCT_Ship set CurrentMaintSupplies = ${halfA} where ShipID = ${a.ShipID}`)
    db.run(`update FCT_Ship set CurrentMaintSupplies = ${halfB} where ShipID = ${b.ShipID}`)
    db.run(`update FCT_Ship set ResupplyPriority = 1 where ShipID = ${a.ShipID}`)
    db.run(`update FCT_Ship set ResupplyPriority = 2 where ShipID = ${b.ShipID}`)
    const supA = await fly({ destination: epsilon, returnTo: epsilon, stops: [back(earth, ['resupply'], 120)] })

    assert.ok(stagesOf(shipIn(supA, a.ShipID), 2).supplies.received.value > 0)
    assert.equal(stagesOf(shipIn(supA, b.ShipID), 2).supplies.received.value, 0)
    db.run(`update FCT_Ship set ResupplyPriority = 2 where ShipID = ${a.ShipID}`)
    db.run(`update FCT_Ship set ResupplyPriority = 1 where ShipID = ${b.ShipID}`)
    const supB = await fly({ destination: epsilon, returnTo: epsilon, stops: [back(earth, ['resupply'], 120)] })

    assert.ok(stagesOf(shipIn(supB, b.ShipID), 2).supplies.received.value > 0)
    assert.equal(stagesOf(shipIn(supB, a.ShipID), 2).supplies.received.value, 0)

    // Maintenance pool upkeep competition by class MaintPriority.
    const czechCycle = 0.25 * priceOf(a.ShipClassID).cost * (cycle / 365)

    db.run(`update FCT_ShipClass set SupplyShip = 0 where ShipClassID in ${donors}`)
    db.run('update FCT_ShipClass set MaintPriority = 10')
    db.run(facilities(500))
    db.run(`update FCT_Population set MaintenanceStockpile = ${czechCycle} where PopulationID = ${EARTH}`)
    db.run(`${agedBy(0.1)} where FleetID = ${FLEET}`)
    db.run(`update FCT_Ship set CurrentMaintSupplies = 500 where ShipID in (${a.ShipID}, ${g.ShipID})`)
    db.run(`update FCT_ShipClass set MaintPriority = 1 where ShipClassID = ${a.ShipClassID}`)
    db.run(`update FCT_ShipClass set MaintPriority = 2 where ShipClassID = ${g.ShipClassID}`)
    const poolA = await fly({ destination: epsilon, returnTo: 'origin', stops: [back(earth, [], 6)] })

    db.run(`update FCT_ShipClass set MaintPriority = 2 where ShipClassID = ${a.ShipClassID}`)
    db.run(`update FCT_ShipClass set MaintPriority = 1 where ShipClassID = ${g.ShipClassID}`)
    const poolB = await fly({ destination: epsilon, returnTo: 'origin', stops: [back(earth, [], 6)] })

    assert.ok(shipIn(poolA, a.ShipID).supplies.use.value < shipIn(poolB, a.ShipID).supplies.use.value)
    assert.ok(shipIn(poolB, g.ShipID).supplies.use.value < shipIn(poolA, g.ShipID).supplies.use.value)
  })

  await planted('DEP-LEGS: 0-km route with reserve shortfall does not crash and Stop 0 refuel clears origin shortage', played, [`update FCT_Ship set Fuel = 0 where ShipID = ${FIRST}`], async () => {
    const zero = await fly({ destination: earth }, { limits: { fuelReserve: 0.2 } })

    assert.equal(zero.verdict, 'not-met')
    holds(shipIn(zero, FIRST).budgets.fuel.lasts, 0)
    const refuelOrigin = await fly({ destination: epsilon, stops: [out(earth, ['refuel'])] }, { limits: { fuelReserve: 0.2 } })

    assert.equal(refuelOrigin.blind, null)
    assert.equal(checkFor(refuelOrigin, 'fuel').status, 'met')
  })

  await planted('DEP-LEGS: dry outbound leg prevents unreachable stops from fixing budgets or leaking doubts', played, [`update FCT_Ship set Fuel = 500000 where ShipID = ${FIRST}`, `${awayFor(10)} where FleetID = ${FLEET}`, `update FCT_Population set MaintenanceStockpile = null where PopulationID = ${LUNA}`, `update FCT_Ship set Fuel = 80000000 where FleetID = ${TANKER}`], async () => {
    const stranded = await fly({ destination: epsilon, returnTo: 'origin', stops: [back(luna, ['resupply'], 5), back(earth, ['refuel', 'overhaul'], 60, true)] })
    const second = shipIn(stranded, SECOND)

    assert.equal(stranded.stop.leg, 0)
    assert.equal(checklistCause(stranded), null)
    assert.equal(stranded.suppliesBlind, null)
    assert.equal(stranded.fuelBound, null)
    assert.equal(stranded.suppliesBound, null)
    // Unreachable shore leave cannot raise deployment crossing or budget past the dry halt.
    holds(second.budgets.deployment.lasts, second.deployment.crossing.value)
    holds(second.deployment.crossing, (12 - 10) * 30)
    const row = storedShips(db, FLEET).get(SECOND)
    const daily = hourly(row, 4000) * 24
    const flight = drive + (away(epsilon, point(EPSILON_POINT)) + away(point(SOL_POINT), luna) + away(luna, earth)) / 4000 / DAY
    const age = (row.GameTime - row.LastOverhaul) / YEAR

    holds(second.budgets.fuel.required, flight * daily)
    holds(second.budgets.fuel.actual, row.Fuel)
    holds(second.budgets.fuel.lasts, row.Fuel / daily)
    assert.equal(second.budgets.supplies.status, 'met')
    holds(second.budgets.supplies.required, spent(firstYear(db, row), age, age + (flight + 65) / 365))
    holds(second.budgets.supplies.actual, row.CurrentMaintSupplies)
    assert.equal(checkFor(stranded, 'supplies').status, 'met')
    assert.equal(stranded.stopFull, null)
    holds(second.fuel.full.end, row.FuelCapacity)
    holds(second.budgets.fuelFull.lasts, flight + 65 + row.FuelCapacity / daily)
  })

  await planted('DEP-LEGS: unknown upkeep and leave beyond the halt do not obscure the projected budgets', played, [`update FCT_Race set MaintenanceCapacity = null where RaceID = ${SCOPE.RaceID} and GameID = ${SCOPE.GameID}`, `update FCT_Population set Population = null where PopulationID = ${EPSILON}`, `update FCT_Ship set Fuel = 1 where ShipID = ${FIRST}`, `${agedBy(0.1)} where FleetID = ${FLEET}`, `${awayFor(2)} where FleetID = ${FLEET}`], async () => {
    const dry = await fly({ destination: epsilon, returnTo: 'origin', stops: [back(epsilon, [], 30)] })
    const duration = 2 * drive + 30
    const stored = storedShips(db, FLEET)

    assert.deepEqual([dry.stop.leg, dry.clockBlind, dry.monthsBlind, dry.suppliesBlind], [0, null, null, null])
    assert.deepEqual(['fuel', 'supplies', 'deployment'].map((key) => checkFor(dry, key).status), ['not-met', 'met', 'met'])
    for (const ship of dry.ships) {
      holds(ship.budgets.deployment.required, 2 + duration / 30)
      holds(ship.budgets.classLife.required, 0.1 + duration / 365)
      holds(ship.budgets.supplies.required, spent(firstYear(db, stored.get(ship.key)), 0.1, 0.1 + duration / 365))
      for (const result of [ship.clock.end, ship.deployment.end, ship.supplies.end]) isUnknown(result)
    }
  })

  await planted('DEP-LEGS: a two-hour tanker transfer can exhaust the last MSP before colony resupply', played, [facilities(0), `update FCT_Population set FuelStockpile = 0, MaintenanceStockpile = 5000 where PopulationID = ${EARTH}`, `update FCT_Ship set Fuel = 2000000 where FleetID = ${TANKER}`, `update FCT_Ship set Fuel = Fuel - 40000 where ShipID = ${FIRST}`, `update FCT_ShipClass set BaseFailureChance = ${365 * 100 / repairCost(db, CZECH)} where ShipClassID = ${CZECH}`], async () => {
    const capacity = storedShips(db, FLEET).get(FIRST).MaintSupplies

    // At one MSP a day the first ship has one hour left. Crossing into year two doubles the burn halfway through that hour.
    for (const [age, stock, need, daily] of [[0.1, 1, 2, 1], [1 - 0.5 * HOUR / YEAR, 1.5, 3.5, 2]]) {
      db.run(`${agedBy(age)}, CurrentMaintSupplies = ${stock / 24} where ShipID = ${FIRST}`)
      const result = await fly({ destination: luna, stops: [out(earth, ['refuel', 'resupply'], 6)] })
      const ship = shipIn(result, FIRST)
      const series = deploymentSeries(result, { keys: [FIRST] })
      const hit = series.ships[0].supplies.findIndex((value) => value !== null && value <= 1e-6)

      assert.equal(result.blind, null)
      assert.equal(result.mission.segments[0].upkeep.gives, false)
      closeTo(result.mission.segments[0].turns[2], 2 * HOUR)
      assert.deepEqual([checkFor(result, 'supplies').status, result.verdict], ['not-met', 'not-met'])
      holds(ship.stops[0].supplies.received, capacity)
      holds(ship.stops[0].supplies.departure, capacity - (6 - 2 / 24) * daily)
      holds(ship.budgets.supplies.actual, stock / 24)
      holds(ship.budgets.supplies.required, need / 24)
      holds(ship.budgets.supplies.lasts, 1 / 24)
      assert.ok(hit > 0)
      closeTo(series.days[hit], 1 / 24)
      closeTo(series.marks.find(({ key }) => key === 'supplies').days, 1 / 24)
    }
    db.run(`update FCT_Population set MaintenanceStockpile = null where PopulationID = ${EARTH}`)
    const unknown = await fly({ destination: luna, stops: [out(earth, ['refuel', 'resupply'], 6)] })
    const line = deploymentSeries(unknown, { keys: [FIRST], extraTimes: [2 * HOUR, 3 * HOUR] })

    closeTo(unknown.suppliesBlind.seconds, 2 * HOUR)
    assert.equal(checkFor(unknown, 'supplies').status, 'not-met')
    holds(shipIn(unknown, FIRST).budgets.supplies.lasts, 1 / 24)
    assert.equal(line.ships[0].supplies[line.days.indexOf(2 / 24)], 0)
    assert.equal(line.ships[0].supplies[line.days.indexOf(3 / 24)], null)
  })

  await planted('DEP-LEGS: neither tank budget counts a refill or a wait beyond its own halt', played, [`update FCT_ShipClass set FuelCapacity = 24 * 10 * EnginePower * FuelEfficiency where ShipClassID = ${CZECH}`, `update FCT_Ship set Fuel = (select 24 * 5 * EnginePower * FuelEfficiency from FCT_ShipClass where ShipClassID = ${CZECH}) where FleetID = ${FLEET} and ShipClassID = ${CZECH}`], async () => {
    const route = { destination: epsilon, returnTo: 'origin', stops: [back(earth, ['refuel'], 10)] }
    const dry = await fly(route)
    const row = storedShips(db, FLEET).get(SECOND)
    const daily = hourly(row, 4000) * 24

    holds(dry.stop.days, 5)
    holds(dry.stopFull.days, 10)
    for (const key of ['fuel', 'fuelFull']) {
      const budget = shipIn(dry, SECOND).budgets[key]

      holds(budget.lasts, row.FuelCapacity / daily)
      holds(budget.required, 2 * drive * daily)
      holds(budget.actual, row.FuelCapacity)
    }
  })

  await planted('DEP-LEGS: a class with unstated fuel cannot reach a first stop beyond full range', played, [`update FCT_JumpPoint set Xcor = ${earth.Xcor + 100 * DAY * 4000} where WarpPointID = ${SOL_POINT}`], async () => {
    const row = storedShips(db, FLEET).get(FIRST)
    const unstated = await fly({ origin: earth, destination: epsilon, returnTo: 'origin', stops: [back(earth, ['refuel'], 10)] }, { subject: { type: 'class', id: CZECH }, state: { clockYears: 0.1, deploymentMonths: 1, supplyShare: 1 } })
    const [visit] = stopRows(unstated)

    assert.equal(unstated.stop, null)
    holds(unstated.stopFull.days, row.FuelCapacity / (hourly(row, 4000) * 24))
    assert.deepEqual([visit.reached, visit.stocks, visit.orders, visit.needsDays], [false, [], [], null])
    assert.deepEqual([checkFor(unstated, 'fuel').status, checkFor(unstated, 'fuelFull').status], ['unknown', 'not-met'])
  })

  await planted('DEP-LEGS: an open tanker beyond the halt affects only the full-tank comparison', played, [`update FCT_Ship set Fuel = 1 where ShipID = ${FIRST}`, `update FCT_Ship set Fuel = 80000000 where FleetID = ${TANKER}`, `update FCT_Population set FuelStockpile = 0 where PopulationID = ${EARTH}`], async () => {
    const route = (days) => ({ destination: epsilon, returnTo: 'origin', stops: [out(luna, [], 1), out(earth, ['refuel'], days)] })
    const open = await fly(route(null))
    const row = storedShips(db, FLEET).get(SECOND)
    const daily = hourly(row, 4000) * 24
    const outbound = away(earth, luna) / 4000 / DAY

    assert.deepEqual([open.blind, open.stopFull, checklistCause(open)], [null, null, null])
    assert.equal(open.fullBlind.leg, 3)
    const openSeries = toldSeries(open)

    assert.deepEqual(openSeries.marks.map(({ key }) => key), ['fullBlind', 'stop'])
    closeTo(openSeries.days.at(-1), 2 * outbound + 1)
    assert.equal(checkFor(open, 'fuel').status, 'not-met')
    holds(shipIn(open, SECOND).budgets.fuel.lasts, row.Fuel / daily)
    isUnknown(shipIn(open, SECOND).budgets.fuelFull.lasts)
    assert.equal(checkFor(open, 'fuelFull').status, 'unknown')
    assert.equal(stopRows(open)[1].needsDays, null)
    const bounded = await fly(route(60), { limits: { fuelReserve: 0.5 } })
    const ship = shipIn(bounded, SECOND)
    const rows = checklistRows(bounded)
    const timeline = timelineOf(bounded, toldSeries(bounded))
    const deadline = 2 * outbound + 61 + row.FuelCapacity * 0.5 / daily

    assert.deepEqual([bounded.fuelBound, bounded.fuelFullBound.leg, bounded.stopFull], [null, 3, null])
    holds(ship.budgets.fuel.lasts, row.FuelCapacity * 0.5 / daily)
    holds(ship.budgets.fuelFull.lasts, deadline)
    holds(ship.stops[1].budgets.fuelFull.lasts, deadline)
    assert.equal(ship.stops[1].budgets.fuel.state, 'unknown')
    holds(ship.fuel.full.end, row.FuelCapacity - 2 * drive * daily)
    assert.ok(ship.fuel.full.end.assumptions.includes(bounded.fuelFullBound.reason))
    const comparison = rows.find(({ key }) => key === 'fuelFull')

    assert.deepEqual([comparison.status, comparison.mostActual, comparison.mostLasts], ['not-met', true, true])
    assert.equal(rows.find(({ key }) => key === 'fuel').mostLasts, false)
    const full = timeline.moments.find(({ key }) => key === 'fuelFull')

    closeTo(full.days, deadline)
    assert.equal(full.most, true)
    assert.equal(full.fuel, null)
  })

  await planted('DEP-LEGS: exempt ship already under overhaul locks the fleet without false ended note, and ordinary ship stops overhaul', played, [...swarmCopy, `update FCT_Ship set MaintenanceState = 2 where ShipID = ${FIRST}`], async () => {
    const locked = await fly({ destination: epsilon })

    assert.deepEqual([locked.status, locked.verdict], ['immobile', 'unknown'])
    assert.equal(locked.speed.cruise.value, null)
    assert.equal(locked.ships.find(({ key }) => key === FIRST).conditions.some(({ code }) => code === 'maintenance'), false)
    db.run(`update FCT_Ship set MaintenanceState = 0 where ShipID = ${FIRST}`)
    db.run(`update FCT_Ship set MaintenanceState = 2 where ShipID = ${SECOND}`)
    const ordinary = await fly({ destination: epsilon, returnTo: epsilon, stops: [back(earth, ['overhaul'])] })

    assert.equal(serviceOf(ordinary, 2, 'overhaul').permission, 'unknown')
  })

  await planted('DEP-LEGS: the last MSP runs out during the first cycle after a partial resupply', played, [`${agedBy(0.1)} where FleetID = ${FLEET}`, `update FCT_Population set MaintenanceStockpile = 1 where PopulationID = ${EARTH}`, facilities(126)], async () => {
    const row = storedShips(db, FLEET).get(FIRST)
    const year = firstYear(db, row)
    const use = spent(year, 0.1, 0.1 + 2 * drive / 365)
    const cover = covered(126)
    const cost = (priceOf(CZECH).cost / 4 * cover + year * (1 - cover)) * cycle / 365
    const empty = 2 * drive + cycle * 10 / cost

    db.run(`update FCT_Ship set CurrentMaintSupplies = ${use + 9}, ResupplyPriority = 1 where ShipID = ${FIRST}`)
    const result = await fly({ destination: epsilon, returnTo: epsilon, stops: [back(earth, ['resupply'], cycle)] })
    const ship = shipIn(result, FIRST)
    const series = deploymentSeries(result, { keys: [FIRST] })
    const hit = series.ships[0].supplies.findIndex((value) => value !== null && value <= 1e-6)

    holds(ship.stops[0].supplies.arrival, 9)
    holds(ship.stops[0].supplies.received, 1)
    assert.ok(empty > 2 * drive && empty < 2 * drive + cycle)
    assert.equal(checkFor(result, 'supplies').ship.key, FIRST)
    assert.equal(ship.budgets.supplies.status, 'not-met')
    holds(ship.budgets.supplies.lasts, empty)
    assert.ok(hit > 0)
    closeTo(series.days[hit], empty)
    closeTo(series.marks.find(({ key }) => key === 'supplies').days, empty)
  })

  await planted('DEP-LEGS: depletion before an overhaul and the class-life estimate remain separate', played, [`${agedBy(3.5)} where ShipID = ${FIRST}`, `update FCT_Ship set CurrentMaintSupplies = 10 where ShipID = ${FIRST}`, `update FCT_Population set MaintenanceStockpile = 20 where PopulationID = ${EARTH}`, facilities(126)], async () => {
    const depleted = await fly({ destination: epsilon, returnTo: epsilon, stops: [back(earth, ['resupply', 'overhaul'])] })
    const ship = shipIn(depleted, FIRST)

    const empty = 10 * 365 / (4 * firstYear(db, storedShips(db, FLEET).get(FIRST)))

    holds(ship.budgets.supplies.lasts, empty)
    assert.equal(ship.budgets.supplies.status, 'not-met')
    closeTo(deploymentSeries(depleted).marks.find(({ key }) => key === 'supplies').days, empty)
    // Class-life vs runtime clock separation: fresh ship with tiny MSP fails supplies well below class life.
    db.run(`${agedBy(0.1)} where FleetID = ${FLEET}`)
    db.run(`update FCT_Ship set CurrentMaintSupplies = 1 where ShipID = ${FIRST}`)
    const freshLow = evaluateDeployment(await fleetOf(FLEET), { days: 30 })

    assert.deepEqual([shipIn(freshLow, FIRST).budgets.supplies.status, shipIn(freshLow, FIRST).budgets.classLife.status], ['not-met', 'met'])
  })

  await planted('DEP-LEGS: mixed colony and tanker stop isolates tanker doubt, refuels full tanks after present block, and keeps mostActual/toldSeries exact', played, [`update FCT_Ship set Fuel = 80000000 where FleetID = ${TANKER}`, `update FCT_Population set FuelStockpile = 0 where PopulationID = ${EARTH}`], async () => {
    const stored = [...storedShips(db, FLEET).values()].sort((a, b) => a.ShipID - b.ShipID)
    const firstBurn = stored[0].EnginePower * stored[0].FuelEfficiency * 24 * 2 * drive

    // Colony fills ship 0 completely; tanker fills the rest.
    db.run(`update FCT_Population set FuelStockpile = ${firstBurn} where PopulationID = ${EARTH}`)
    const mixed = await fly({ destination: epsilon, returnTo: epsilon, stops: [back(earth, ['refuel'], 60)] })

    assert.equal(shipIn(mixed, stored[0].ShipID).fuel.doubtAt, null)
    const doubted = withDoubt(mixed)
    const series = toldSeries(doubted)

    assert.ok(doubted.doubt)
    assert.ok(series.marks.some(({ key, days }) => key === 'doubt' && Math.abs(days - doubted.doubt.days) < 1e-6))
    const doubtIndex = series.days.findIndex((day) => Math.abs(day - doubted.doubt.days) < 1e-6)

    assert.ok(doubtIndex >= 0)
    // Reserve mark after doubt reports '(at the latest)' rather than ', as planned'.
    const kept = withDoubt(await fly({ destination: epsilon, returnTo: epsilon, stops: [back(earth, ['refuel'], 60)] }, { limits: { fuelReserve: 0.99 } }))
    const stopFuel = shipIn(kept, stored[1].ShipID).stops[0].budgets.fuel

    assert.equal(stopFuel.state, 'limited')
    const fuelRow = checklistRows(kept).find(({ key }) => key === 'fuel')

    assert.equal(fuelRow.status, 'not-met')
    assert.equal(fuelRow.mostActual, false)
    // Full-tank ship refilling back to full at tanker keeps mostActual true.
    db.run(`update FCT_Population set FuelStockpile = 0 where PopulationID = ${EARTH}`)
    db.run(`update FCT_Ship set Fuel = (select FuelCapacity from FCT_ShipClass where FCT_ShipClass.ShipClassID = FCT_Ship.ShipClassID) where FleetID = ${FLEET}`)
    const refilledFull = withDoubt(await fly({ destination: epsilon, returnTo: epsilon, stops: [back(earth, ['refuel'], 60)] }))

    assert.equal(refilledFull.verdict, 'unknown')
    assert.equal(checkFor(refilledFull, 'fuelFull').status, 'unknown')
    const shortApproach = await fly({ destination: epsilon, returnTo: 'origin', stops: [out(luna, [], 1), out(earth, ['refuel'], 60)] })

    assert.equal(shortApproach.verdict, 'met')
    for (const key of ['fuel', 'fuelFull']) {
      const budget = checklistRows(shortApproach).find((item) => item.key === key)

      assert.equal(budget.mostActual, true)
      holds(budget.actual, stored.find((row) => row.ShipID === budget.ship.key).FuelCapacity)
    }
    // Unneeded unknown tanker does not block a colony that fills 100%.
    db.run(`update FCT_Population set FuelStockpile = 50000000 where PopulationID = ${EARTH}`)
    db.run(`update FCT_Ship set Fuel = null where FleetID = ${TANKER}`)
    const colonyOk = await fly({ destination: epsilon, returnTo: epsilon, stops: [back(earth, ['refuel'])] })

    assert.equal(serviceOf(colonyOk, 2, 'refuel').permission, 'allowed')
    assert.equal(colonyOk.blind, null)
  })
}

// Played-save witness on Aurora 3.3.1 (kept separate from controlled planted fixtures above).
const WATEM_FILE = path.resolve(import.meta.dir, '..', 'saves', 'AuroraDB-331-watem-harvestbalance.db')
const onWatem = async () => {
  const target = path.join(folder, 'watem.db')

  fs.copyFileSync(WATEM_FILE, target)
  const db = new Database(target)

  copies.push(db)
  const database = { query: async (sql) => [db.query(sql).all()] }
  const scope = { GameID: 163, RaceID: 909 }
  const [TF02, EARTH_331, LUNA_331] = [624148, 52443, 52454]

  await check('WATEM (played 3.3.1 witness): TF-02 round trip to Luna with Earth refuel reconciles without error', async () => {
    const [basis, jumpPoints, facts, services] = await Promise.all([loadDeploymentBasis(database, scope, { type: 'fleet', id: TF02 }), loadJumpPoints(database, scope), loadPositionFacts(database, scope), loadMissionServices(database, scope)])
    const route = missionRoute(basis, { destination: placeOf(db, LUNA_331), returnTo: placeOf(db, EARTH_331), stops: [{ place: placeOf(db, EARTH_331), phase: 'back', orders: ['refuel'], days: null, rest: false }], jumpPoints, facts })
    const evaluation = evaluateDeployment(basis, { route, services, reserves: NOTHING_KEPT })

    assert.equal(evaluation.status, 'ok')
    assert.equal(evaluation.blind, null)
    assert.ok(evaluation.ships.length === 7)
    assert.ok(evaluation.mission.days.value > 0)
  })
}

const HANGAR_CYCLE = 430000 / DAY

const onCarriers = async () => {
  const { db } = carriers
  const now = `(select GameTime from FCT_Game where GameID = ${CARRIERS.scope.GameID})`
  const other = db.query('select FleetID from FCT_Fleet where GameID = ? and RaceID = ? and FleetID <> ? limit 1').get(CARRIERS.scope.GameID, CARRIERS.scope.RaceID, CARRIERS.fleet).FleetID
  const carriedClass = `(select ShipClassID from FCT_Ship where FleetID = ${CARRIERS.fleet} and MothershipID > 0)`
  const carrierClass = `(select ShipClassID from FCT_Ship where FleetID = ${CARRIERS.fleet} and MothershipID = 0)`
  const evaluate = async (options) => evaluateDeployment(await fleetOf(CARRIERS.fleet, carriers, CARRIERS.scope), options)

  await planted('hangar: a carried fighter burns nothing, gets younger, is not tested and uses up no deployment', carriers, [`update FCT_Ship set LastOverhaul = ${now} - ${0.3 * YEAR}, LastShoreLeave = ${now} - ${0.02 * MONTH} where FleetID = ${CARRIERS.fleet}`], async () => {
    const evaluation = await evaluate({ days: 18.25, cruise: 0.5 })
    const stored = storedShips(db, CARRIERS.fleet)
    const carried = evaluation.ships.filter(({ role }) => role === 'hangared')
    const own = evaluation.ships.filter(({ role }) => role === 'independent')

    assert.deepEqual([own.length, carried.length], [5, 25])
    for (const ship of carried) {
      const row = stored.get(ship.key)

      assert.equal(ship.fuel.end.value, row.Fuel)
      assert.equal(ship.supplies.end.value, row.CurrentMaintSupplies)
      assert.equal(ship.failure.state, 'untested')
      // Each cycle of 430,000 s takes four times its length off the clock, and three end in the 18.25 days.
      holds(ship.clock.end, (0.3 * 365 - 4 * 3 * HANGAR_CYCLE + (18.25 - 3 * HANGAR_CYCLE)) / 365)
      assert.equal(ship.clock.clearAt, null)
      assert.equal(ship.budgets.deployment.status, 'none')
      holds(ship.deployment.end, 0)
    }
    for (const ship of own) holds(ship.clock.end, 0.35)
    const cruise = Math.floor(6857 / 2)

    holds(evaluation.fleet.fuel.burn, sum(own, ({ key }) => hourly(stored.get(key), cruise)) * 24)
    holds(evaluation.fleet.fuel.end, sum([...stored.values()], ({ Fuel }) => Fuel) - evaluation.fleet.fuel.burn.value * 18.25)
    assert.equal(evaluation.verdict, 'met')
    const { clock } = (await evaluate({ days: 73 })).ships.find(({ role }) => role === 'hangared')

    // At 0 after six cycles, and the time since the fourteenth by the end.
    holds({ value: clock.clearAt }, 6 * 430000)
    holds(clock.end, (73 - 14 * HANGAR_CYCLE) / 365)
  })

  const agedFleet = `update FCT_Ship set LastOverhaul = ${now} - ${0.3 * YEAR}, LastShoreLeave = ${now} - ${0.02 * MONTH} where FleetID = ${CARRIERS.fleet}`

  await planted('hangar: a military ship in a commercial hangar ages and is tested', carriers, [agedFleet, `update FCT_ShipClass set CommercialHangar = 1 where ShipClassID in ${carrierClass}`], async () => {
    const evaluation = await evaluate({ days: 18.25, cruise: 0.5 })
    const stored = storedShips(db, CARRIERS.fleet)

    for (const ship of evaluation.ships.filter(({ role }) => role === 'hangared')) {
      const row = stored.get(ship.key)

      holds(ship.clock.end, 0.35)
      assert.equal(ship.failure.state, 'tested')
      holds(ship.failure.rateEnd, row.BaseFailureChance * 0.35)
      holds(ship.supplies.use, spent(firstYear(db, row), 0.3, 0.35))
      assert.equal(ship.fuel.end.value, row.Fuel)
    }
  })

  await planted('hangar: a commercial ship in a military hangar keeps its clock at now', carriers, [agedFleet, `update FCT_ShipClass set Commercial = 1 where ShipClassID in ${carriedClass}`], async () => {
    for (const ship of (await evaluate({ days: 18.25, cruise: 0.5 })).ships.filter(({ role }) => role === 'hangared')) assert.deepEqual([ship.clock.end.value, ship.failure.state, ship.supplies.use.value], [0, 'untested', 0])
  })

  await planted('hangar: a fleet of carried ships cannot sail by itself and is never met', carriers, [`update FCT_Ship set FleetID = ${other} where FleetID = ${CARRIERS.fleet} and MothershipID = 0`, `update FCT_ShipClass set Commercial = 1 where ShipClassID in ${carriedClass}`], async () => {
    for (const options of [{ days: 10 }, { days: 10, returnTo: 'origin' }]) {
      const evaluation = await evaluate(options)

      assert.equal(evaluation.ships.length, 25)
      assert.deepEqual([evaluation.status, evaluation.verdict, evaluation.reaches, checkFor(evaluation, 'fuel').status], ['unsupported', 'unknown', { destination: null, home: null }, 'unknown'])
      assert.ok(evaluation.reasons.length > 0)
      isUnknown(evaluation.fleet.fuel.end)
    }
  })

  await planted('hangar: a fighter past its planned deployment leaves the deployment check unknown', carriers, [`update FCT_Ship set LastShoreLeave = ${now} - ${MONTH} where FleetID = ${CARRIERS.fleet} and MothershipID > 0`], async () => {
    const evaluation = await evaluate({ days: 5 })

    assert.equal(checkFor(evaluation, 'deployment').status, 'unknown')
    assert.equal(evaluation.verdict, 'unknown')
  })

  await planted('hangar: a carrier in the hangar of another ship is not flown', carriers, [`update FCT_Ship set MothershipID = (select max(ShipID) from FCT_Ship where FleetID = ${CARRIERS.fleet} and MothershipID = 0) where ShipID = (select min(ShipID) from FCT_Ship where FleetID = ${CARRIERS.fleet} and MothershipID = 0)`], async () => {
    const evaluation = await evaluate({ days: 5 })

    assert.deepEqual([evaluation.status, evaluation.verdict, checkFor(evaluation, 'fuel').status], ['unsupported', 'unknown', 'unknown'])
    isUnknown(evaluation.fleet.fuel.end)
  })

  await check('stops: the shore leave of a carrier group needs its days, because that of the carried craft is not known', async () => {
    const { database } = carriers
    const [basis, jumpPoints, facts, services] = await Promise.all([fleetOf(CARRIERS.fleet, carriers, CARRIERS.scope), loadJumpPoints(database, CARRIERS.scope), loadPositionFacts(database, CARRIERS.scope), loadMissionServices(database, CARRIERS.scope)])
    const here = db.query('select PopulationID, PopName, Population from FCT_Population where GameID = ? and RaceID = ? order by Population desc limit 1').get(CARRIERS.scope.GameID, CARRIERS.scope.RaceID)
    const colony = placeOf(db, here.PopulationID)
    const crewed = storedShips(db, CARRIERS.fleet)
    const crewOf = new Map(db.query('select ShipClassID as id, Crew from FCT_ShipClass').all().map(({ id, Crew }) => [id, Crew]))
    const [open, stated] = [null, 5].map((days) => evaluateDeployment(basis, { route: missionRoute(basis, { destination: colony, jumpPoints, facts, stops: [{ place: colony, phase: 'back', orders: [], days, rest: true }] }), services, reserves: NOTHING_KEPT }))

    assert.equal(open.blind.leg, 1)
    assert.equal(stated.blind, null)
    for (const ship of stated.ships.filter(({ role }) => role === 'hangared')) {
      const row = crewed.get(ship.key)
      const now = (row.GameTime - row.LastShoreLeave) / MONTH
      const leave = 10 * Math.min(1, row.CurrentCrew / crewOf.get(row.ShipClassID)) * HANGAR_CYCLE / 30

      holds(ship.deployment.end, Math.max(0, now - leave), ship.name)
    }
    for (const ship of stated.ships.filter(({ role }) => role !== 'hangared')) {
      const row = crewed.get(ship.key)
      const arrival = (row.GameTime - row.LastShoreLeave) / MONTH + stated.mission.destinationDays.value / 30

      holds(ship.deployment.end, Math.max(0, arrival + (1 - 10 * Math.min(1, row.CurrentCrew / crewOf.get(row.ShipClassID))) * HANGAR_CYCLE / 30) + (5 - HANGAR_CYCLE) / 30, ship.name)
    }
  })
}

const uuid = '0a1b2c3d-0000-4000-8000-000000000001'

await check('links: what a link writes is what the page reads', () => {
  const read = (options) => queryDeployment(linkTo.deployment(options).query)

  assert.equal(linkTo.deployment({ fleet: 5 }).path, '/deployment')
  assert.deepEqual(read({ fleet: 5, to: 'colony:7', returnTo: 'origin', cruise: 0.29 }), { subject: { type: 'fleet', id: 5 }, name: null, ship: null, from: null, to: 'colony:7', returnTo: 'origin', cruise: 0.29, days: null, problems: [] })
  assert.deepEqual(read({ class: 6, from: 'body:3', to: 'jump:8', returnTo: 'system:9' }), { subject: { type: 'class', id: 6 }, name: null, ship: null, from: 'body:3', to: 'jump:8', returnTo: 'system:9', cruise: null, days: null, problems: [] })
  assert.deepEqual(read({ plan: uuid, alternative: 2, name: 'Refit', days: 45.5 }), { subject: { type: 'plan', uuid, alternative: 2 }, name: 'Refit', ship: null, from: null, to: null, returnTo: null, cruise: null, days: 45.5, problems: [] })
  assert.equal(read({ plan: uuid }).subject.alternative, 1)
  assert.equal(read({ fleet: 5, ship: 9 }).ship, 9)
  assert.deepEqual(read({ scenario: uuid }).subject, { type: 'scenario', uuid })
  assert.equal(queryDeployment({ other: '1' }), null)
})

await check('links: a link with any part that cannot be read is applied in no part', () => {
  const bad = [{ fleet: '5', class: '6' }, { class: '6', ship: '9' }, { fleet: '5', ship: 'x' }, { fleet: 'x' }, { plan: 'x' }, { plan: uuid, alternative: '4' }, { fleet: '5', alternative: '1' }, { fleet: '5', from: 'colony:1' }, { fleet: '5', to: 'nowhere:1' }, { fleet: '5', cruise: '0' }, { fleet: '5', cruise: '101' }, { fleet: '5', days: '-1' }, { fleet: '5', to: 'colony:1', days: '5' }, { fleet: '5', days: '5', return: 'colony:1' }]

  for (const query of bad) {
    const { problems, ...parts } = queryDeployment(query)

    assert.ok(problems.length > 0, JSON.stringify(query))
    assert.ok(Object.values(parts).every((part) => part === null), JSON.stringify(query))
  }
})

try {
  for (const [save, file, run] of [[played, PLAYED.file, onPlayed], [played, PLAYED.file, onStops], [carriers, CARRIERS.file, onCarriers], [fs.existsSync(WATEM_FILE), 'AuroraDB-331-watem-harvestbalance.db', onWatem]]) {
    if (save) await run()
    else console.log(`SKIP ${file} is not present`)
  }
} finally {
  copies.forEach((db) => db.close())
  fs.rmSync(folder, { recursive: true, force: true })
}

console.log(`${passed} of ${checks} deployment checks passed`)
