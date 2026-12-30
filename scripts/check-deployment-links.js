/*
  Checks the links into and out of the Deployment Planner (src/renderer/utilities/deployment-links.js and the `/deployment` and `/logistics` keys of deep-links.js), and that the planner and the pages a link comes from state the same figures of now for every ship.

  Run: bun scripts/check-deployment-links.js

  Two saves, every fleet of the race with ships. The oracle is SQL on the save and the arithmetic here:
  - Fuel and supplies are the stored FCT_Ship columns. The clock is the seconds since LastOverhaul in years of 365 days, the deployment those since LastShoreLeave in months of 30 days.
  - The failure rate is the class's BaseFailureChance times the clock. The chance for one construction cycle is that rate over the cycle's share of a year, times 2 less the crew performance: 1 plus the crew grade in percent (the root of the grade points less 10, midpoints to even), times morale and the overhaul factor.
  - A ship under tow: the class page does not judge its maintenance, and the planner takes its clock to run as it would alone. So that ship may be untested on one page and unknown on the other, and no other ship may.
  - A ship under its own power burns no more than its class at full power on Fuel & Maintenance, by the share its speed is of its own top speed.
  The figures of the other pages come from their own loaders: the maintenance ships, the fuel service and the ship runtime.

  Reads the saves of saves/ read-only; one that is not there is reported as skipped. Prints `N of N checks passed`; exit code 1 when a check fails.
*/
const fs = require('fs')
const path = require('path')
const { Database } = require('bun:sqlite')
const assert = require('./lib/bounded-assert')
const { FIXTURE, PLAYED } = require('./lib/fixtures')
const { loadUtilities } = require('./lib/utilities')

const YEAR = 365 * 86400
const MONTH = 30 * 86400
const UUID = '3f1c2b4a-0d5e-4f60-8a71-92b3c4d5e6f7'

const requireOf = (specifier) => `import { createRequire } from 'node:module'\nexport default createRequire(${JSON.stringify(path.resolve(__dirname, '..', 'package.json'))})(${JSON.stringify(specifier)})`
const STUBS = { 'electron-store': 'export default class {}', dayjs: requireOf('dayjs'), 'dayjs/plugin/utc.js': requireOf('dayjs/plugin/utc.js'), romanum: 'export default { toNumeral: String }' }

let checks = 0
let passed = 0
const check = async (name, test) => {
  checks++
  try {
    await test()
    passed++
    console.log(`PASS  ${name}`)
  } catch (error) {
    console.error(`FAIL  ${name}: ${error.stack}`)
    process.exitCode = 1
  }
}

const near = (actual, expected) => typeof actual === 'number' && Math.abs(actual - expected) <= 1e-9 * Math.max(1, Math.abs(expected))
const halfEven = (value) => {
  const low = Math.floor(value)

  return value - low === 0.5 ? low + (low % 2) : Math.round(value)
}

const linkChecks = async ({ links, out }) => {
  const { linkTo, queryDeployment } = links
  const { missionOfRoute, routeFinderLink, shipClassLink, supportLink } = out
  const fleet = (id) => `fleet:${id}`

  await check('keys: an alternative with its name and a fleet with the ship the link is about read back whole', () => {
    const plan = queryDeployment(linkTo.deployment({ plan: UUID, alternative: 2, name: 'Long range, 2 × Drive', to: 'colony:7' }).query)
    const ship = queryDeployment(linkTo.deployment({ fleet: 12, ship: 34, to: 'colony:7', returnTo: 'origin' }).query)

    assert.deepEqual([plan.subject, plan.name, plan.ship, plan.to, plan.problems], [{ type: 'plan', uuid: UUID, alternative: 2 }, 'Long range, 2 × Drive', null, 'colony:7', []])
    assert.deepEqual([ship.subject, ship.name, ship.ship, ship.returnTo, ship.problems], [{ type: 'fleet', id: 12 }, null, 34, 'origin', []])
  })
  await check('keys: a plan without a name still opens by position, and a class or a scenario carries neither name nor ship', () => {
    const { subject, name, problems } = queryDeployment({ plan: UUID, alternative: '3' })

    assert.deepEqual([subject.alternative, name, problems], [3, null, []])
    assert.deepEqual(linkTo.deployment({ class: 5, ship: 9, name: 'Lost' }).query, { class: '5' })
    assert.deepEqual(linkTo.deployment({ scenario: UUID, ship: 9 }).query, { scenario: UUID })
  })
  await check('keys: a ship without its fleet and a ship that is no ID are refused, and nothing of the link is left', () => {
    for (const query of [{ ship: '4' }, { class: '5', ship: '4' }, { fleet: '5', ship: 'x' }, { fleet: '5', ship: '0' }]) {
      const read = queryDeployment(query)

      assert.strictEqual(read.problems.length, 1, JSON.stringify(query))
      assert.deepEqual([read.subject, read.ship, read.name], [null, null, null])
    }
  })
  await check('keys: the name of an alternative without its number is refused, and so is a fleet or a service Fuel & Maintenance does not know', () => {
    assert.strictEqual(queryDeployment({ plan: UUID, name: 'Long range' }).problems.length, 1)
    assert.deepEqual(queryDeployment({ plan: UUID }).problems, [])
    assert.deepEqual(links.queryReplenish({ view: 'replenish', fleet: '12', service: 'msp' }), { fleet: 12, service: 'msp', problems: [] })
    assert.deepEqual(links.queryReplenish({ view: 'replenish' }), { fleet: null, service: null, problems: [] })
    for (const query of [{ fleet: 'x', service: 'msp' }, { fleet: '12', service: 'ammo' }]) {
      const { fleet: found, service, problems } = links.queryReplenish(query)

      assert.deepEqual([found, service, problems.length], [null, null, 1])
    }
  })
  await check('keys: Fuel & Maintenance takes a fleet and a service with its Replenishment view alone', () => {
    assert.deepEqual(linkTo.logistics('replenish', { fleet: 12, service: 'msp' }).query, { view: 'replenish', fleet: '12', service: 'msp' })
    assert.deepEqual(linkTo.logistics('stations', { fleet: 12, service: 'msp' }).query, { view: 'stations' })
    assert.deepEqual(linkTo.logistics('fuel').query, { view: 'fuel' })
  })

  await check('route: a mission goes to Route Finder and comes back the same, one way, there and back, and to another place', () => {
    for (const [to, returnTo] of [['colony:7', null], ['colony:7', 'origin'], ['colony:7', 'colony:9']]) {
      const { query } = routeFinderLink({ start: fleet(12), to, returnTo })
      const stops = [query.from, ...(query.via ? query.via.split(',') : []), query.to]

      assert.deepEqual(missionOfRoute({ stops, cycle: query.cycle === '1' }, 12), { to, returnTo, left: [] })
    }
  })
  await check('route: the stops a mission link cannot carry are named, and a route of no fleet or no destination is no mission', () => {
    assert.deepEqual(missionOfRoute({ stops: [fleet(12), 'colony:1', 'colony:2', 'colony:3'], cycle: false }, 12), { to: 'colony:2', returnTo: 'colony:3', left: ['colony:1'] })
    assert.deepEqual(missionOfRoute({ stops: [fleet(12), 'colony:1', 'colony:2'], cycle: true }, 12), { to: 'colony:2', returnTo: 'origin', left: ['colony:1'] })
    assert.deepEqual([missionOfRoute({ stops: [fleet(12)], cycle: false }, 12), missionOfRoute({ stops: ['colony:1', 'colony:2'], cycle: false }, 12), missionOfRoute({ stops: [fleet(13), 'colony:2'], cycle: false }, 12)], [null, null, null])
  })
  await check('route: stops of the mission go to Route Finder in the order they are flown, each place once in a row', () => {
    const stops = [{ place: 'colony:1', phase: 'out' }, { place: 'colony:7', phase: 'back' }, { place: 'colony:2', phase: 'back' }]

    assert.deepEqual(routeFinderLink({ start: fleet(12), to: 'colony:7', returnTo: 'colony:9', stops }).query, { from: 'fleet:12', via: 'colony:1,colony:7,colony:2', to: 'colony:9' })
    assert.deepEqual([routeFinderLink({ start: null, to: 'colony:7' }), routeFinderLink({ start: fleet(12), to: null })], [null, null])
  })

  await check('limit: a ship leads to its class, and the ship of a plan to the alternative and never to the saved class it came from', () => {
    assert.deepEqual(shipClassLink({ type: 'fleet', id: 12 }, { ShipClassID: 5 }).query, { class: '5' })
    assert.deepEqual(shipClassLink({ type: 'plan', uuid: UUID, alternative: 2 }, { ShipClassID: 5 }, 'Long range').query, { plan: UUID, alternative: '2', name: 'Long range' })
    assert.strictEqual(shipClassLink({ type: 'class', id: 5 }, { ShipClassID: null }), null)
  })
  await check('limit: fuel and supplies lead to the sources of the fleet, deployment to its supply base, and a class or a plan to no support', () => {
    const subject = { type: 'fleet', id: 12 }

    assert.deepEqual(['fuel', 'fuelFull', 'supplies', 'deployment', 'clock'].map((key) => supportLink(subject, key).query), [{ view: 'replenish', fleet: '12', service: 'fuel' }, { view: 'replenish', fleet: '12', service: 'fuel' }, { view: 'replenish', fleet: '12', service: 'msp' }, { view: 'stations' }, { view: 'maintenance' }])
    for (const own of [{ type: 'class', id: 5 }, { type: 'plan', uuid: UUID, alternative: 1 }]) assert.strictEqual(supportLink(own, 'fuel'), null)
  })
}

const saveChecks = async (m, { file, gameId, raceId }) => {
  const full = path.resolve(__dirname, '..', file)
  const label = path.basename(file)

  if (!fs.existsSync(full)) {
    console.log(`SKIP  ${label} is not there`)
    return
  }

  const saved = new Database(full, { readonly: true })
  const database = { query: async (sql, { replacements = {} } = {}) => [saved.query(sql).all(Object.fromEntries(Object.entries(replacements).map(([name, value]) => [`:${name}`, value])))] }

  try {
    const race = { GameID: gameId, RaceID: raceId }
    const { loadShipStanding } = m.out
    const game = saved.query('select GameTime, MinConstructionPeriod as cycle from FCT_Game where GameID = ?').get(gameId)
    const rows = saved.query('select s.*, c.BaseFailureChance as rate, c.Commercial as commercial, c.EnginePower * c.FuelEfficiency as litres, c.MaxSpeed as top, f.ShippingLine as line, exists (select 1 from FCT_DamagedComponent d where d.ShipID = s.ShipID) as damaged from FCT_Ship s join FCT_ShipClass c on c.ShipClassID = s.ShipClassID join FCT_Fleet f on f.FleetID = s.FleetID where s.GameID = ? and f.RaceID = ? and f.GameID = s.GameID').all(gameId, raceId)
    const byShip = new Map(rows.map((row) => [row.ShipID, row]))
    const own = rows.filter(({ line }) => line === 0)
    const fleetIds = [...new Set(own.map(({ FleetID }) => FleetID))]
    const evaluations = []

    for (const id of fleetIds) evaluations.push(m.plan.evaluateDeployment(await m.plan.loadDeploymentBasis(database, race, { type: 'fleet', id }), { days: 1 }))
    const ships = evaluations.flatMap((evaluation) => evaluation.ships.map((ship) => ({ ship, row: byShip.get(ship.key), top: evaluation.speed.cruise.value })))
    const maintenance = new Map((await m.pools.loadMaintenanceShips(database, race)).map((ship) => [ship.ShipID, ship]))
    const donors = await m.donors.loadFuelDonors(database, race)
    const runtime = new Map((await m.runtime.loadShipRuntime(database, race)).ships.map((ship) => [ship.ShipID, ship]))
    const everyShip = (what, test) => {
      const wrong = ships.filter((item) => !test(item)).map(({ ship, row }) => `${ship.name} (${row.ShipID})`)

      assert.deepEqual(wrong.slice(0, 5), [], `${what}: ${wrong.length} of ${ships.length} differ`)
    }

    await check(`now: ${label}: all ${own.length} ships of ${fleetIds.length} fleets have the stored fuel, supplies, clock and months since shore leave`, () => {
      assert.ok(own.length > 0)
      assert.deepEqual(ships.map(({ ship }) => ship.key).sort(), own.map(({ ShipID }) => ShipID).sort())
      everyShip('fuel', ({ ship, row }) => near(ship.fuel.now.value, row.Fuel))
      everyShip('supplies', ({ ship, row }) => near(ship.supplies.now.value, row.CurrentMaintSupplies))
      everyShip('clock', ({ ship, row }) => near(ship.clock.now.value, (game.GameTime - row.LastOverhaul) / YEAR))
      everyShip('months', ({ ship, row }) => near(ship.deployment.now.value, (game.GameTime - row.LastShoreLeave) / MONTH))
    })
    await check(`now: ${label}: Fuel & Maintenance and Ships of this class have the same figures for them`, () => {
      const served = donors.filter(({ ShipID }) => byShip.has(ShipID) && byShip.get(ShipID).line === 0)

      assert.ok(served.length > 0)
      for (const { ShipID, Fuel } of served) assert.ok(near(ships.find(({ ship }) => ship.key === ShipID).ship.fuel.now.value, Fuel), `fuel of ${ShipID}`)
      everyShip('supplies', ({ ship }) => near(ship.supplies.now.value, maintenance.get(ship.key).CurrentMaintSupplies))
      const pooled = m.pools.simulatePool({ assigned: ships.map(({ ship }) => maintenance.get(ship.key)).filter((ship) => m.pools.shipFigures(ship).maintained), colonies: [], supplyShips: [] }, { days: 1, coverage: 1, clock: game.GameTime })
      const ageOf = new Map(pooled.ships.map(({ ShipID, ageStart }) => [ShipID, ageStart]))

      assert.ok(ageOf.size > 0)
      everyShip('clock of the maintenance locations', ({ ship }) => !ageOf.has(ship.key) || near(ship.clock.now.value, ageOf.get(ship.key)))
      everyShip('clock of the class', ({ ship }) => near(ship.clock.now.value, runtime.get(ship.key).maintenance.age.value))
      everyShip('months of the class', ({ ship }) => near(ship.deployment.now.value, runtime.get(ship.key).deployment.age.value))
    })
    const tested = ships.filter(({ ship }) => ship.failure.state === 'tested')

    await check(`now: ${label}: the failure rate and the chance for one cycle follow the stored clock and crew, for ${tested.length} tested ships`, () => {
      const { off } = saved.query('select NoOverhauls as off from FCT_Game where GameID = ?').get(gameId)

      // With overhauls switched off the game tests no ship.
      assert.strictEqual(tested.length > 0, off === 0)
      for (const { ship, row } of tested) {
        const rate = row.rate * (game.GameTime - row.LastOverhaul) / YEAR
        const crew = (1 + halfEven(Math.sqrt(row.GradePoints) - 10) / 100) * row.CrewMorale * row.OverhaulFactor

        assert.ok(near(ship.failure.rateNow.value, rate), `${ship.name}: ${ship.failure.rateNow.value} != ${rate}`)
        assert.ok(near(runtime.get(ship.key).maintenance.failureNow.value, rate), `${ship.name} on its class`)
        if (rate > 0) assert.ok(near(ship.failure.chanceNow.value, rate * game.cycle / YEAR * (2 - crew)), `${ship.name}: ${ship.failure.chanceNow.value}`)
      }
    })
    await check(`now: ${label}: no ship is tested on one page and untested on the other, but for one under tow, which its class page does not judge`, () => {
      const UNTESTED = ['reset', 'yard', 'advanced']
      const towed = ships.filter(({ row }) => row.TractorParentShipID > 0)

      // The played save has the one ship under tow.
      assert.strictEqual(towed.length, file === PLAYED.file ? 1 : 0)
      for (const { ship } of towed) assert.deepEqual([ship.failure.state, runtime.get(ship.key).maintenance.clockMode, runtime.get(ship.key).support.case], ['untested', 'unknown', 'towed'])

      for (const { ship, row } of ships) {
        const { clockMode } = runtime.get(ship.key).maintenance
        const [here, there] = [ship.failure.state === 'untested', UNTESTED.includes(clockMode)]

        if (here !== there) assert.ok(row.TractorParentShipID > 0, `${ship.name}: ${ship.failure.state} against ${clockMode}`)
      }
    })
    // The ships that sail by themselves with whole engines, by the save alone. A tow lowers the top speed of the ship that pulls, which sails at full power at the speed of its fleet.
    const tugs = new Set(rows.filter(({ TractorParentShipID }) => TractorParentShipID > 0).map(({ TractorParentShipID }) => TractorParentShipID))
    const driven = ships.filter(({ row }) => row.litres > 0 && !(row.MothershipID > 0) && !(row.TractorParentShipID > 0) && !row.damaged && row.OverhaulFactor === 1)

    await check(`burn: ${label}: each of the ${driven.length} ships that sail by themselves with whole engines burns the share of its class's full power that the fleet's speed is of its own`, () => {
      assert.ok(driven.length > 0)
      for (const { ship, row, top } of driven) {
        const yearly = m.logistics.fullPowerBurn({ EnginePower: row.litres, FuelEfficiency: 1 })

        assert.ok(near(ship.fuel.burn.value * 365, tugs.has(ship.key) ? yearly : yearly * top / row.top), `${ship.name}: ${ship.fuel.burn.value * 365} against ${yearly} at ${top} of ${row.top}`)
      }
    })

    await check(`ship: ${label}: a ship is held in its own fleet, and one that left it, is gone or is another race's is told without a wrong name`, async () => {
      const [first] = own
      const other = own.find(({ FleetID }) => FleetID !== first.FleetID)
      const stranger = saved.query('select ShipID, ShipName, FleetID from FCT_Ship where GameID = ? and RaceID <> ? limit 1').get(gameId, raceId)
      const read = (ship, fleet) => loadShipStanding(database, race, { ship, fleet })

      assert.deepEqual(await read(first.ShipID, first.FleetID), { id: first.ShipID, state: 'held', name: first.ShipName, text: '' })
      const left = await read(first.ShipID, other.FleetID)

      assert.deepEqual([left.state, left.name], ['changed', first.ShipName])
      assert.strictEqual((await read(999999999, first.FleetID)).state, 'missing')
      if (stranger) {
        const found = await read(stranger.ShipID, stranger.FleetID)

        assert.strictEqual(found.state, 'other-race')
        assert.ok(found.name === '' && !found.text.includes(stranger.ShipName), found.text)
      }
      assert.strictEqual((await loadShipStanding({ query: async () => { throw new Error('closed') } }, race, { ship: 1, fleet: 1 })).state, 'unknown')
    })
    await check(`warning: ${label}: a ship low on supplies opens its own fleet with the ship, and names no destination`, async () => {
      const listed = m.warnings.checks.find(({ key }) => key === 'low-maintenance-ships')
      const ctx = { ...race, database, options: { maintenanceThreshold: 100, maintenanceExclusions: [] }, count: String, unknown: (missing) => ({ missing }) }
      const found = await listed.read(ctx)
      const low = own.filter(({ ShipID }) => {
        const { SupplyShip, MinimumSupplies, MaintSupplies } = saved.query('select SupplyShip, MinimumSupplies, MaintSupplies from FCT_ShipClass where ShipClassID = ?').get(byShip.get(ShipID).ShipClassID)

        return MaintSupplies > 0 && byShip.get(ShipID).CurrentMaintSupplies < (SupplyShip === 1 && MinimumSupplies > 0 ? MinimumSupplies : MaintSupplies)
      })

      assert.deepEqual(found.map(({ deployment }) => deployment.query).sort((a, b) => a.ship - b.ship), low.map(({ ShipID, FleetID }) => ({ fleet: String(FleetID), ship: String(ShipID) })).sort((a, b) => a.ship - b.ship))
      if (file === PLAYED.file) assert.ok(found.length > 0)
    })
  } finally {
    saved.close()
  }
}

const main = async () => {
  const names = { links: 'deep-links', out: 'deployment-links', plan: 'deployment-plan', pools: 'maintenance-pools', donors: 'fuel-donors', runtime: 'ship-runtime', logistics: 'logistics', warnings: 'warnings/ships' }
  const loaded = await loadUtilities(Object.values(names), { stubs: STUBS })
  const m = Object.fromEntries(Object.entries(names).map(([key, name]) => [key, loaded[name]]))

  await linkChecks(m)
  for (const save of [FIXTURE, PLAYED]) await saveChecks(m, save)
  console.log(`\n${passed} of ${checks} checks passed`)
}

main().catch((error) => {
  console.error(error)
  process.exitCode = 1
})
