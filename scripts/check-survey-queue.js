// Ordered survey estimates: hand distances and times, a quarter-turn orbit and saved route witnesses.
const { existsSync } = require('fs')
const { Database } = require('bun:sqlite')
const { surveyCoverage, surveyQueue, surveySteps } = require('../src/renderer/utilities/survey-queue')
const { loadSurveyOrders } = require('../src/renderer/utilities/survey-queue-data')
const { fleetProfile, loadFleetShips } = require('../src/renderer/utilities/fleet-profile')
const { loadPositionFacts } = require('../src/renderer/utilities/route-position')
const assert = require('./lib/bounded-assert')
const { PLAYED_NEXT } = require('./lib/fixtures')

let passed = 0
let total = 0
const check = async (label, run) => {
  total++
  try {
    await run()
    passed++
  } catch (error) {
    console.error(`${label}: ${error.message}`)
    process.exitCode = 1
  }
}

const fleet = { FleetID: 1, geo: { value: 24 }, grav: { value: 48 } }
const profile = { status: 'ok', effectiveMax: 10, savedSpeed: 3 }
const facts = { clock: { gameTime: 500, orbitalMotion: false }, fleets: { 1: { following: false, lastMoveTime: 300, orders: 2, anchor: 0 } } }
const location = { MoveOrder: 1, MoveActionID: 12, Arrived: 0, SurveyPointsRequired: 2, DestinationType: 4, DestinationID: 3, SurveyLocationID: 17, StartSystemID: 9, SystemID: 9, X: 40, Y: 40, FleetSystemID: 9, FleetX: 10, FleetY: 0, OrderDelayRemaining: 0, MinDistance: 0 }
const body = { ...location, MoveOrder: 2, MoveActionID: 9, DestinationType: 2, DestinationID: 12, SurveyLocationID: null, SurveyPointsRequired: 1, X: 40, Y: 160 }
const jump = { ...location, MoveActionID: 1, DestinationType: 1, Jumps: 1, ExitSystemID: 8, ExitDestinationID: 11, ExitX: 43, ExitY: 44 }
const plan = (orders, options = {}) => surveyQueue({ fleet, profile, facts, steps: surveySteps(orders), ...options })
const moving = {
  ...facts,
  clock: { gameTime: 500, orbitalMotion: true, orbitalMovementInSubPulse: false },
  orbits: {
    bodies: { 12: { id: 12, bodyClass: 3, fixed: 0, trojan: 0, starId: 7, year: 4, bearing: 90, distance: 1000 / 149600000, eccentricity: 0, xcor: 1000, ycor: 0 } },
    stars: { 7: { component: 1, xcor: 0, ycor: 0 } },
  },
}
const asteroid = { ...body, X: 1000, Y: 0 }

const witness = async ({ file, gameId, raceId, historical = false }, id, inspect) => {
  if (!existsSync(file)) {
    console.log(`SKIP ${file} is absent`)

    return
  }
  await check(`saved survey itinerary ${id}`, async () => {
    const db = new Database(file, { readonly: true })
    try {
      const database = { query: async (sql, { replacements = {} } = {}) => [db.query(sql.replace(/:(GameID|RaceID)\b/g, (_, key) => String(Number(replacements[key])))).all()] }
      const scope = { GameID: gameId, RaceID: raceId }
      const orders = (await loadSurveyOrders(database, scope)).filter((order) => order.FleetID === id)
      const ships = await loadFleetShips(database, { ...scope, fleetWhere: `FCT_Fleet.FleetID = ${id}` })
      // Only fixed points in the historical witness: the old save lacks the orbital update mode and anchor fields.
      const positions = historical ? null : await loadPositionFacts(database, scope)

      inspect(plan(orders, { fleet: { ...fleet, FleetID: id }, profile: fleetProfile(ships), facts: positions }))
    } finally {
      db.close()
    }
  })
}

const main = async () => {
  await check('arrived is work in progress, with no flight or standing-order tail', () => {
    const result = plan([{ ...location, Arrived: 1, FleetX: 40, FleetY: 40, SurveyPointsRequired: 0.5 }, { MoveActionID: 112 }])

    assert.deepEqual([result.flight, result.work, result.total.value, result.arrived], [0, 900, 900, 1])
    assert.equal(plan([jump]), null)
  })
  await check('dual sensors work serially after two separate flights at limiting speed', () => {
    const result = plan([location, { ...body, OrderDelayRemaining: 25 }])

    assert.deepEqual(result.legs.map((leg) => [leg.flight, leg.work, leg.departure]), [[5, 3600, 500], [12, 3600, 4130]])
    assert.deepEqual([result.total.status, result.total.value, result.legs[0].start.saved.age], ['estimated', 7242, 200])
  })
  await check('a transit restarts at the exit; an unread exit loses only the dependent flight', () => {
    const second = { ...location, MoveOrder: 2, SystemID: 8, StartSystemID: 8 }
    const third = { ...second, MoveOrder: 3, X: 110 }
    const result = plan([jump, second, third])
    const missing = plan([{ ...jump, ExitX: null }, second, third])

    assert.deepEqual(result.legs.map((leg) => leg.km), [50, 5, 70])
    assert.deepEqual(missing.legs.map((leg) => leg.km), [50, null, 70])
    assert.deepEqual([missing.knownFlight, missing.flight, missing.work, missing.total.value], [12, null, 7200, null])
  })
  await check('a Lagrange jump keeps a distinct in-system exit', () => {
    const result = plan([{ ...jump, MoveActionID: 124, DestinationType: 12, ExitSystemID: 9 }, location])

    assert.deepEqual(result.legs.map((leg) => leg.km), [50, 5])
  })
  await check('missing speed, positions, unsupported actions and a broken rate never give a total', () => {
    const missing = plan([location], { profile: null })
    assert.deepEqual([missing.legs[0].km, missing.flight, missing.total.status], [50, null, 'unavailable'])
    assert.equal(plan([location], { profile: { ...profile, status: 'immobile' } }).total.value, null)
    assert.equal(plan([{ ...location, FleetX: null }]).total.value, null)
    assert.equal(plan([{ ...location, Y: null }]).total.value, null)
    assert.equal(plan([{ ...location, FleetSystemID: 8 }]).total.value, null)
    assert.equal(plan([{ ...location, MoveActionID: 55 }, body]).total.value, null)
    assert.equal(plan([location, body], { fleet: { ...fleet, grav: { value: null } } }).work, null)
  })
  await check('an arrived asteroid carries the fleet a quarter turn before departure', () => {
    const result = plan([{ ...asteroid, FleetX: 1000, Arrived: 1 }, { ...location, X: 0, Y: -900 }], { facts: moving })
    const next = result.legs[1]

    assert.deepEqual([next.departure, next.start.record.basis, next.start.saved.age, Math.round(next.km), result.total.value], [4100, 'propagated', 0, 100, 7210])
  })
  await check('a first order delay carries an orbiting fleet before the first flight', () => {
    const delayed = { ...location, FleetX: 1000, FleetOrbitBody: 12, OrderDelayRemaining: 3600, X: 0, Y: -900 }
    const result = plan([delayed], { facts: { ...moving, fleets: { 1: { following: true } } } })

    assert.deepEqual([result.delay, result.flight, result.total.value], [3600, 10, 7210])
  })
  await check('an unknown first delay loses a moving departure but not an independent fixed leg', () => {
    const delayed = { ...location, FleetX: 1000, FleetOrbitBody: 12, OrderDelayRemaining: null }
    const result = plan([delayed, { ...location, MoveOrder: 2, X: 140 }], { facts: { ...moving, fleets: { 1: { following: true } } } })

    assert.deepEqual(result.legs.map((leg) => [leg.km, leg.flight]), [[null, null], [100, 10]])
    assert.deepEqual([result.delay, result.knownFlight, result.flight, result.total.value], [null, 10, null, null])
    assert.equal(plan([{ ...location, OrderDelayRemaining: null }]).flight, 5)
  })
  await check('an unknown wait after a survey cannot reuse a projected body departure', () => {
    const first = { ...asteroid, FleetX: 1000, Arrived: 1 }
    const second = { ...location, X: 0, Y: -900, OrderDelayRemaining: null }
    const result = plan([first, second], { facts: moving })

    assert.deepEqual(result.legs.map((leg) => [leg.km, leg.flight]), [[0, 0], [null, null]])
    assert.deepEqual([result.legs[1].departure, result.legs[1].start.record.basis, result.flight, result.total.value], [null, 'static', null, null])
  })
  await check('a later arrived flag cannot turn an unsupported approach into a zero flight or a second active survey', () => {
    const result = plan([{ ...location, Arrived: 1, FleetX: 40, FleetY: 40 }, { ...body, Arrived: 1 }])

    assert.deepEqual(result.legs.map((leg) => [leg.underway, leg.km, leg.flight]), [[true, 0, 0], [false, null, null]])
    assert.deepEqual([result.arrived, result.uncertain, result.flights, result.flight, result.work, result.total.value], [1, 1, 1, null, 7200, null])
  })
  await check('a later interception uses elapsed work and flight; a missing prior time never restarts the orbit', () => {
    const result = plan([location, asteroid], { facts: moving })
    const next = result.legs[1]

    // At 3605 s after save, and until the next half hour, the moving target stands at (0, -1000).
    assert.deepEqual([next.departure, next.target.record.basis, Math.round(next.km)], [4105, 'propagated', 1041])
    assert.equal(plan([{ ...location, SurveyPointsRequired: null }, asteroid], { facts: moving }).legs[1].flight, null)
    const fallback = plan([asteroid], { facts: { ...moving, orbits: { bodies: {} } } })
    assert.deepEqual([fallback.legs[0].target.record.basis, fallback.total.value], ['static', null])
    assert.ok(fallback.legs[0].target.record.conditions.includes('orbit-missing'))
  })
  await check('coverage counts open targets once, including work in progress but not already surveyed locations', () => {
    const systems = [{ Locations: 4, LocationsSurveyed: 1, unsurveyedBodies: [{ SystemBodyID: 12 }, { SystemBodyID: 18 }] }]
    const orders = [location, { ...location, SurveyLocationID: 18, Surveyed: 1 }, location, { ...body, Arrived: 1 }]

    assert.deepEqual(surveyCoverage(systems, orders), { bodies: 1, locations: 2 })
  })
  // The saved fleet and location coordinates give the distance to #27, then two chords of 30 degrees on a radius of 3,059,411,708 km. The fixed hand rate above is independent of the save.
  await witness(PLAYED_NEXT, 624429, (result) => {
    assert.deepEqual(result.legs.map((leg) => leg.order.DestinationID), [27, 28, 29])
    const chord = Math.round(2 * 3059411708.155671 * Math.sin(Math.PI / 12))
    assert.deepEqual(result.legs.map((leg) => Math.round(leg.km)), [Math.round(Math.hypot(130975264.3869624, 48625487.964473)), chord, chord])
    assert.equal(result.work, 609 * 1800)
  })
  // Historical witness for four linked exits. The stored coordinates, not an earlier game's rates, supply these distances.
  await witness({ file: 'saves/AuroraDB_271_skoormit_saved.db', gameId: 138, raceId: 785, historical: true }, 467857, (result) => {
    assert.equal(result.speed, 2384)
    assert.equal(Math.round(result.legs[4].km), 651823054)
    assert.equal(Math.round(result.flight * 2384), 20807116794)
  })
  console.log(`${passed} of ${total} checks passed`)
}

main().catch((error) => {
  console.error(error)
  process.exitCode = 1
})
