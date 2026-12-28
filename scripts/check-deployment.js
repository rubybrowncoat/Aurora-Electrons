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
import { deleteDeployment, deploymentProblems, loadDeploymentObjects, moveDeployment, readDeployments, registerDeployments, saveDeployment } from '../src/renderer/utilities/deployment-scenarios'
import { fullPowerRangeKm } from '../src/renderer/utilities/design-rules'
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
      // The hangar takes four years off the clock a year, 0.2 in a twentieth of one.
      holds(ship.clock.end, 0.1)
      assert.equal(ship.budgets.deployment.status, 'none')
      isUnknown(ship.deployment.end)
    }
    for (const ship of own) holds(ship.clock.end, 0.35)
    const cruise = Math.floor(6857 / 2)

    holds(evaluation.fleet.fuel.burn, sum(own, ({ key }) => hourly(stored.get(key), cruise)) * 24)
    holds(evaluation.fleet.fuel.end, sum([...stored.values()], ({ Fuel }) => Fuel) - evaluation.fleet.fuel.burn.value * 18.25)
    assert.equal(evaluation.verdict, 'met')
    holds((await evaluate({ days: 73 })).ships.find(({ role }) => role === 'hangared').clock.end, 0)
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
}

const uuid = '0a1b2c3d-0000-4000-8000-000000000001'

await check('links: what a link writes is what the page reads', () => {
  const read = (options) => queryDeployment(linkTo.deployment(options).query)

  assert.equal(linkTo.deployment({ fleet: 5 }).path, '/deployment')
  assert.deepEqual(read({ fleet: 5, to: 'colony:7', returnTo: 'origin', cruise: 0.29 }), { subject: { type: 'fleet', id: 5 }, from: null, to: 'colony:7', returnTo: 'origin', cruise: 0.29, days: null, problems: [] })
  assert.deepEqual(read({ class: 6, from: 'body:3', to: 'jump:8', returnTo: 'system:9' }), { subject: { type: 'class', id: 6 }, from: 'body:3', to: 'jump:8', returnTo: 'system:9', cruise: null, days: null, problems: [] })
  assert.deepEqual(read({ plan: uuid, alternative: 2, days: 45.5 }), { subject: { type: 'plan', uuid, alternative: 2 }, from: null, to: null, returnTo: null, cruise: null, days: 45.5, problems: [] })
  assert.equal(read({ plan: uuid }).subject.alternative, 1)
  assert.deepEqual(read({ scenario: uuid }).subject, { type: 'scenario', uuid })
  assert.equal(queryDeployment({ other: '1' }), null)
})

await check('links: a link with any part that cannot be read is applied in no part', () => {
  const bad = [{ fleet: '5', class: '6' }, { fleet: 'x' }, { plan: 'x' }, { plan: uuid, alternative: '4' }, { fleet: '5', alternative: '1' }, { fleet: '5', from: 'colony:1' }, { fleet: '5', to: 'nowhere:1' }, { fleet: '5', cruise: '0' }, { fleet: '5', cruise: '101' }, { fleet: '5', days: '-1' }, { fleet: '5', to: 'colony:1', days: '5' }, { fleet: '5', days: '5', return: 'colony:1' }]

  for (const query of bad) {
    const { problems, ...parts } = queryDeployment(query)

    assert.ok(problems.length > 0, JSON.stringify(query))
    assert.ok(Object.values(parts).every((part) => part === null), JSON.stringify(query))
  }
})

try {
  for (const [save, file, run] of [[played, PLAYED.file, onPlayed], [carriers, CARRIERS.file, onCarriers]]) {
    if (save) await run()
    else console.log(`SKIP ${file} is not present`)
  }
} finally {
  copies.forEach((db) => db.close())
  fs.rmSync(folder, { recursive: true, force: true })
}

console.log(`${passed} of ${checks} deployment checks passed`)
