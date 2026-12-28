/*
  Checks that the Hauling page reads the place of an order to an aether gate (src/renderer/pages/hauling.vue `orders`, `DESTINATIONS`, its join of FCT_AetherGates): every order of the repeating fleets is read at its destination's stored place, and an order to a gate at the gate's, both as the place of the order and as the place the fleet is after it.

  Run: bun scripts/check-hauling-gates.js [--no-mutations] [--detail] [--resume] [--only=<text>[|<text>...]] [--variants=<key>[,<key>...]]

  The saved game is the fixture (scripts/lib/fixtures.js, game 141, race 784 with 32 repeating fleets). The check copies it into a folder of its own, plants one aether gate (the save holds none) and adds one order of a repeating fleet to it. The page's script runs on the copy, and the expected figures come from SQL over the copy: the orders the repeating fleets have, and the gate's stored place.

  Every planted fault must fail the checks it names by a wrong value or by the read error the page reports (`loadErrors.orders`), never because a call threw (scripts/lib/fault-credit.js), and each rewrite that says the same thing must leave every check passing.

  Prints `N of N checks passed`; any failed check sets exit code 1, a defect of the harness 2.
*/
const fs = require('fs')
const os = require('os')
const path = require('path')
const { Database } = require('bun:sqlite')
const { runSuite } = require('./lib/suite-runner')
const { HarnessError } = require('./lib/browser-observe')
const { assert, boundary, isSubjectThrow, runChecks, judged, caughtAll, notCaught } = require('./lib/fault-credit')
const { loadModules, instantiate } = require('./lib/page-loader')
const { FIXTURE } = require('./lib/fixtures')

const root = path.resolve(__dirname, '..')
const SAVE = FIXTURE.file
const GAME = FIXTURE.gameId
const RACE = FIXTURE.raceId
const ADDED_ORDER = 900000001
const ADDED_GATE = 900000002
// The stored place of the planted gate: a system the fleet's first order starts in and a place on no body.
const GATE_PLACE = [1234567.5, -7654321.25]
const DETAIL = process.argv.includes('--detail')
const LOAD_STATE = 'export default (labels) => ({ computed: { inputLabels: () => labels } })'
// The columns of an order that rest on its destination's stored place.
const PLACE = ['SystemID', 'X', 'Y', 'ExitSystemID', 'ExitX', 'ExitY']

const adapter = (db) => ({ query: async (sql) => [db.query(sql).all()] })

// ---------- the copy of the save ----------

let FOLDER = null
let COPIES = null

const copies = () => {
  if (COPIES) {
    return COPIES
  }

  FOLDER = fs.mkdtempSync(path.join(os.tmpdir(), 'ae-hauling-gates-'))

  const intactFile = path.join(FOLDER, 'intact.db')
  const nullFile = path.join(FOLDER, 'null-minimum.db')

  fs.copyFileSync(path.join(root, SAVE), intactFile)

  const edit = new Database(intactFile)
  const [fleet] = edit.query(`select FCT_Fleet.FleetID, max(FCT_MoveOrders.MoveOrder) as Last from FCT_Fleet inner join FCT_MoveOrders on FCT_MoveOrders.FleetID = FCT_Fleet.FleetID where FCT_Fleet.RaceID = ${RACE} and FCT_Fleet.CycleMoves = 1 and FCT_Fleet.ShippingLine = 0 group by FCT_Fleet.FleetID order by FCT_Fleet.FleetID limit 1`).all()
  const [first] = fleet ? edit.query(`select StartSystemID from FCT_MoveOrders where FleetID = ${fleet.FleetID} order by MoveOrder limit 1`).all() : []

  if (!first) {
    throw new HarnessError('the save holds no repeating fleet with orders to build the copies from')
  }

  const gate = { AetherGateID: ADDED_GATE, SystemID: first.StartSystemID, Xcor: GATE_PLACE[0], Ycor: GATE_PLACE[1] }

  edit.run(`insert into FCT_AetherGates (AetherGateID, GameID, SystemID, Xcor, Ycor, CreationTime, CooldownTime) values (${gate.AetherGateID}, ${GAME}, ${gate.SystemID}, ${gate.Xcor}, ${gate.Ycor}, 0, 0)`)
  edit.run(`insert into FCT_MoveOrders (MoveOrderID, GameID, RaceID, FleetID, MoveActionID, MoveOrder, StartSystemID, DestinationType, DestinationID, NewWarpPointID, MinDistance) values (${ADDED_ORDER}, ${GAME}, ${RACE}, ${fleet.FleetID}, 1, ${fleet.Last + 1}, ${gate.SystemID}, 14, ${gate.AetherGateID}, 0, 12345)`)
  edit.close()
  fs.copyFileSync(intactFile, nullFile)
  const nullEdit = new Database(nullFile)

  nullEdit.run(`update FCT_MoveOrders set MinDistance = null where MoveOrderID = ${ADDED_ORDER}`)
  nullEdit.close()
  COPIES = { intact: new Database(intactFile, { readonly: true }), nullMinimum: new Database(nullFile, { readonly: true }), closed: nullEdit, gate, fleet }

  return COPIES
}

const closeCopies = () => {
  if (COPIES) {
    COPIES.intact.close()
    COPIES.nullMinimum.close()
    COPIES = null
  }

  if (FOLDER) {
    fs.rmSync(FOLDER, { recursive: true, force: true })
    FOLDER = null
  }
}

// ---------- what the page does with a copy ----------

// A read that fails must be reported through loadErrors.orders; a failure of the harness is not a page error.
const readOf = async (page, db) => {
  const vm = instantiate(page, { $store: { getters: {} }, database: adapter(db), GameID: GAME, RaceID: RACE, data: { loadErrors: {} }, boundary })
  let rows = null

  try {
    rows = await vm.runAsync('orders')
  } catch (thrown) {
    if (!isSubjectThrow(thrown)) {
      throw thrown
    }
  }

  return { rows, loadError: vm.loadErrors.orders }
}

const keyOf = (row) => `${row.FleetID}:${row.MoveOrder}`

// The tables an order's destination is stored in, by the order's DestinationType, with the key the order names it by. Every one has SystemID, Xcor and Ycor; a survey location is numbered within the system the order starts in.
const STORES = [
  { types: [1], table: 'FCT_JumpPoint', key: 'WarpPointID' },
  { types: [2, 15], table: 'FCT_SystemBody', key: 'SystemBodyID' },
  { types: [4], table: 'FCT_SurveyLocation', key: 'LocationNumber', byStart: true },
  { types: [5], table: 'FCT_Waypoint', key: 'WaypointID', byGame: true },
  { types: [6], table: 'FCT_Contacts', key: 'UniqueID', byGame: true },
  { types: [7], table: 'FCT_Lifepods', key: 'LifepodID', byGame: true },
  { types: [8], table: 'FCT_Wrecks', key: 'WreckID', byGame: true },
  { types: [10], table: 'FCT_Fleet', key: 'FleetID', byGame: true },
  { types: [12], table: 'FCT_LagrangePoint', key: 'LagrangePointID' },
]

// What the save itself says of the repeating fleets' orders of the race, from SQL over the copy and never from the page: { keys (sorted), places: { [order key]: { type, place: [SystemID, X, Y] or null for an order to a gate, exit: [...] or null where the order's far side is another check's (a jump point) } } }. An order's place is the stored place of its destination; the place after it is the same unless the order is a Lagrange point transit (Intra-system Jump, action 124), which comes out at the point named in DestinationItemID.
const oracleOf = (db) => {
  const orders = db.query(`select FCT_MoveOrders.FleetID, FCT_MoveOrders.MoveOrder, FCT_MoveOrders.MoveActionID, FCT_MoveOrders.StartSystemID, FCT_MoveOrders.DestinationType, FCT_MoveOrders.DestinationID, FCT_MoveOrders.DestinationItemID from FCT_MoveOrders inner join FCT_Fleet on FCT_Fleet.FleetID = FCT_MoveOrders.FleetID and FCT_Fleet.CycleMoves = 1 and FCT_Fleet.ShippingLine = 0 where FCT_MoveOrders.GameID = ${GAME} and FCT_MoveOrders.RaceID = ${RACE}`).all()
  const lookup = (store, order, id) => {
    const where = [`${store.key} = ${id}`, ...(store.byGame ? [`GameID = ${GAME}`] : []), ...(store.byStart ? [`GameID = ${GAME}`, `SystemID = ${order.StartSystemID}`] : [])].join(' and ')
    const found = db.query(`select SystemID, Xcor, Ycor from ${store.table} where ${where}`).all()

    return found.length === 1 ? [found[0].SystemID, found[0].Xcor, found[0].Ycor] : [null, null, null]
  }
  const places = {}

  orders.forEach((order) => {
    const store = STORES.find((candidate) => candidate.types.includes(order.DestinationType))
    const place = store ? lookup(store, order, order.DestinationID) : null
    const exit = !store || order.DestinationType === 1 ? null : order.DestinationType === 12 && order.MoveActionID === 124 ? lookup(store, order, order.DestinationItemID) : place

    places[`${order.FleetID}:${order.MoveOrder}`] = { type: order.DestinationType, place, exit }
  })

  return { keys: Object.keys(places).sort(), places }
}

// The places the page reads for every order that has a stored destination, against the oracle's, and the orders it reads against the oracle's list.
const assertAgainstSave = (rows, oracle, label) => {
  assert.deepEqual(rows.map(keyOf).sort(), oracle.keys, `${label}: the orders read are the repeating fleets' orders of the save`)

  const kinds = new Set()

  rows.forEach((row) => {
    const expected = oracle.places[keyOf(row)]

    if (!expected.place) {
      return
    }

    kinds.add(row.DestinationType)
    assert.deepEqual([row.SystemID, row.X, row.Y], expected.place, `${label}: the place of the order ${keyOf(row)} (destination type ${row.DestinationType})`)

    if (expected.exit) {
      assert.deepEqual([row.ExitSystemID, row.ExitX, row.ExitY], expected.exit, `${label}: the place after the order ${keyOf(row)} (destination type ${row.DestinationType})`)
    }
  })
  assert.ok([1, 2, 10, 12].every((type) => kinds.has(type)), `${label}: the save holds orders to a jump point, a body, a fleet and a Lagrange point to check`)
}

// ---------- the checks ----------

const intactChecks = {
  id: 'intact',
  name: 'every order is read at its destination\'s stored place, an order to a gate at the gate\'s',
  run: async ({ read, db }) => {
    const { intact, gate } = db
    const { rows, loadError } = read.intact

    assert.equal(loadError, null, `the read error the page reports for the intact copy: ${loadError}`)
    assertAgainstSave(rows, oracleOf(intact), 'the copy')

    const added = rows.filter((row) => row.DestinationType === 14)

    assert.equal(added.length, 1, 'the one order to a gate')
    assert.equal(added[0].DestinationID, gate.AetherGateID, 'the gate the order goes to')
    assert.equal(added[0].MinDistance, 12345, 'the saved minimum distance reaches the route calculation')
    assert.ok(rows.some((row) => row.MinDistance === 0), 'known-zero saved settings survive the real read')
    assert.deepEqual(PLACE.map((name) => added[0][name]), [gate.SystemID, gate.Xcor, gate.Ycor, gate.SystemID, gate.Xcor, gate.Ycor], 'the place of the order and the place the fleet is after it are the gate\'s stored place')
  },
}

const unknownChecks = {
  id: 'unknown-minimum',
  name: 'the real page read keeps a NULL minimum unknown and reports a read failure for a closed database',
  run: async ({ read }) => {
    const nullable = read.nullMinimum
    const closed = read.closed

    assert.equal(nullable.loadError, null, 'a NULL cell is a successful read, not zero')
    assert.equal(nullable.rows.find((row) => row.DestinationType === 14).MinDistance, null)
    assert.ok(closed.loadError, 'the tracked read reports the database error')
    assert.equal(closed.rows, null, 'a failed read gives no queue')
  },
}

const revisitChecks = {
  id: 'revisit',
  name: 'reopening Hauling respects a changed gate offset, clock and fleet even while optional reads retry',
  run: async ({ read, db, page, cache }) => {
    const database = cache.cacheQueries(adapter(db.intact))
    const open = async () => {
      const vm = instantiate(page, { $store: { getters: {} }, database, GameID: GAME, RaceID: RACE, data: { plan: { hauls: [] }, positionFacts: { clock: { gameTime: 50 } }, loadErrors: { positionFacts: null } }, nested: true, boundary })

      await Promise.all(['orders', 'fleets', 'fleetShips', 'systemDust', 'handlingSupport'].map((name) => vm.runAsync(name)))
      await vm.runAsync('orbitFacts')

      return vm
    }
    const first = await open()
    const rows = first.routeRows
    const next = await open()
    const row = rows.find((item) => item.savedPositions.records.some((record) => record.family === 'colony'))
    const current = () => next.routeRows.find((item) => item.FleetID === row.FleetID)
    const observed = () => current().savedPositions.records.find((record) => record.family === 'colony').observedAt

    assert.equal(observed(), 50, 'the saved colony position on reopening')
    next.loadErrors.positionFacts = 'failed'
    assert.equal(observed(), null, 'the previous clock is not used after failure')
    next.positionFacts = { clock: { gameTime: 90 } }
    next.loadErrors.positionFacts = null
    assert.equal(observed(), 90, 'the new clock dates the colony after retry')

    const gate = read.intact.rows.find((order) => order.DestinationType === 14)
    const from = { ...gate, DestinationType: 2, DestinationID: 42, X: gate.X + 60000, ExitX: gate.X + 60000, MinDistance: 0 }

    next.fleets = next.fleets.filter((fleet) => fleet.FleetID === row.FleetID)
    next.orders = [{ ...from, FleetID: row.FleetID }, { ...gate, FleetID: row.FleetID }]
    assert.equal(current().route.km, 2 * (60000 - 12345), 'the out and back legs stop short of the gate')
    next.orders = [next.orders[0], { ...next.orders[1], MinDistance: 0 }]
    assert.equal(current().route.km, 120000, 'the changed orders reach the gate')
    next.fleets = [{ ...next.fleets[0], Speed: 375 }]
    assert.equal(current().profile.savedSpeed, 375, 'the new fleet setting reaches the profile')
    next.fleetShips = []
    assert.equal(current().profile.status, 'none', 'without ships the previous cargo fleet is gone')
    cache.dropQueryCache(database)
  },
}

const CHECKS = [intactChecks, unknownChecks, revisitChecks]

// ---------- the faults and the rewrites ----------

const swap = (from, to) => (text) => {
  if (text.split(from).length !== 2) {
    throw new HarnessError(`The variant must apply exactly once to the source: ${from}`)
  }

  return text.replace(from, () => to)
}

/* eslint-disable no-template-curly-in-string */
const FAULTS = [
  { name: 'the hauling orders discard minimum distance', change: swap('FCT_MoveOrders.OrderDelay, FCT_MoveOrders.MinDistance, FCT_Population.PopName', 'FCT_MoveOrders.OrderDelay, FCT_Population.PopName'), fails: ['intact'] },
  { name: 'the hauling read silently replaces NULL minimum distance with zero', change: swap('FCT_MoveOrders.OrderDelay, FCT_MoveOrders.MinDistance, FCT_Population.PopName', 'FCT_MoveOrders.OrderDelay, coalesce(FCT_MoveOrders.MinDistance, 0) as MinDistance, FCT_Population.PopName'), fails: ['unknown-minimum'] },
  { name: 'the place of an order does not take the aether gate\'s', change: swap(", 'VIR_Destination', 'VIR_AetherGate']", ", 'VIR_Destination']"), fails: ['intact'] },
  { name: 'the place of an order to a body is not read', change: swap("const DESTINATIONS = ['FCT_SystemBody', ", 'const DESTINATIONS = ['), fails: ['intact'] },
  { name: 'the gate of an order is joined on the order\'s item, not its destination', change: swap('VIR_AetherGate.AetherGateID = FCT_MoveOrders.DestinationID', 'VIR_AetherGate.AetherGateID = FCT_MoveOrders.DestinationItemID'), fails: ['intact'] },
]

// Rewrites that say the same thing: the terms of the join turned about and the join condition parenthesised.
const BENIGN = [
  { name: 'the terms of the join turned about', change: swap('and VIR_AetherGate.GameID = FCT_MoveOrders.GameID and VIR_AetherGate.AetherGateID = FCT_MoveOrders.DestinationID', 'and VIR_AetherGate.AetherGateID = FCT_MoveOrders.DestinationID and (VIR_AetherGate.GameID = FCT_MoveOrders.GameID)') },
  { name: 'the join condition parenthesised', change: swap('on FCT_MoveOrders.DestinationType = 14 and VIR_AetherGate.GameID', 'on (FCT_MoveOrders.DestinationType = 14) and VIR_AetherGate.GameID') },
]
/* eslint-enable no-template-curly-in-string */

// ---------- a run of the checks over the sources as they are, or with `change` made to one of them ----------

const source = fs.readFileSync(path.join(root, 'src', 'renderer', 'pages', 'hauling.vue'), 'utf8')

const results = async (variant, ids) => {
  const { 'pages/hauling': { default: page }, 'utilities/query-cache': cache } = await loadModules(['pages/hauling', 'utilities/query-cache'], { sources: { 'pages/hauling': variant ? variant.change(source) : source }, modules: { 'mixins/load-state': LOAD_STATE } })
  const db = copies()

  const read = { intact: await readOf(page, db.intact), nullMinimum: await readOf(page, db.nullMinimum), closed: await readOf(page, db.closed) }

  return await runChecks(CHECKS.filter(({ id }) => !ids || ids.includes(id)), { read, db, page, cache })
}

let checks = 0
let failures = 0

const report = (name, ok, detail = '') => {
  checks++

  if (!ok) {
    failures++
  }

  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${ok ? '' : `\n         ${detail || 'false'}`}`)
}

const checkHead = async () => {
  const found = await results(null)

  judged(found, 'the sources')
  found.forEach((result) => report(result.name, result.ok, result.detail))
}

const checkFault = async (fault) => {
  const found = await results(fault, fault.fails)

  judged(found, fault.name)
  report(`fault caught: ${fault.name}`, caughtAll(found, { name: fault.name }), notCaught(found))

  if (DETAIL) {
    found.forEach((result) => console.log(`         ${result.id}: ${result.ok ? 'holds' : result.detail}`))
  }
}

const checkRewrite = async (rewrite) => {
  const found = await results(rewrite)
  const wrong = judged(found, rewrite.name).map((result) => `${result.id}: ${result.detail}`)

  report(`variant passes: ${rewrite.name}`, wrong.length === 0, wrong.join('; '))
}

// Each variant reads the orders over the copies prepared once per worker.
const DEADLINE = 180

const variantsOf = (mutating) => [
  { key: 'head', name: 'the head: the orders read of Hauling over a save with an order to an aether gate', head: true, heading: 'The Hauling orders read (pages/hauling.vue)', deadline: DEADLINE, run: checkHead },
  ...(mutating ? FAULTS.map((fault, index) => ({ key: `fault:${index}`, name: `fault caught: ${fault.name}`, heading: '\nplanted faults', deadline: DEADLINE, run: () => checkFault(fault) })) : []),
  ...(mutating ? BENIGN.map((rewrite, index) => ({ key: `benign:${index}`, name: `variant passes: ${rewrite.name}`, heading: '\nrewrites that say the same thing', deadline: DEADLINE, run: () => checkRewrite(rewrite) })) : []),
]

const main = async () => {
  const mutating = !process.argv.includes('--no-mutations')
  const totals = await runSuite({
    script: __filename,
    inputs: [SAVE],
    variants: variantsOf(mutating),
    counts: () => ({ checks, failures }),
    close: async () => closeCopies(),
    control: null,
    setup: DEADLINE,
  })

  console.log(`\n${totals.checks - totals.failures} of ${totals.checks} checks passed`)
  process.exit(totals.harness.length ? 2 : totals.failures ? 1 : 0)
}

main().catch((error) => {
  console.error(error)
  closeCopies()
  process.exit(2)
})
