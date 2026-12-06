const { existsSync } = require('fs')
const { Database } = require('bun:sqlite')
const { decodeOrderPolicy, loadOrderContacts, loadOrderPolicy, loadOrderShips, loadOrderYards } = require('../src/renderer/utilities/order-explainer')
const assert = require('./lib/bounded-assert')

let total = 0
let passed = 0
const check = async (name, fn) => {
  total++
  try {
    await fn()
    passed++
  } catch (error) {
    console.error(`${name}: ${error.message}`)
  }
}
const labels = new Map([[0, 'No Condition'], [1, 'Fuel: 100%'], [2, 'Fuel: 20% or Less'], [3, 'Fuel: 10% or Less'], [6, 'Speed: Less than 100%'], [7, 'MSP: 20% or Less'], [8, 'MSP: 10% or Less'], [9, 'Hostile Active Ship Contact in System'], [10, 'Fuel: 30% or Less'], [11, 'Fuel: 40% or Less'], [12, 'Fuel: 50% or Less'], [13, 'Deployment Exceeded'], [14, 'MSP: 30% or Less']].map(([id, Description]) => [id, { Description }]))
const fleet = { FleetID: 1, Speed: 24, SystemID: 3, GameTime: 25920000, IgnoreStanding: 0, IgnoreConditional: 0 }
const ship = { FleetID: 1, ShipID: 10, MaintenanceState: 0, MothershipID: 0, Fuel: 10, FuelCapacity: 100, CurrentMaintSupplies: 10, MaintSupplies: 100, PlannedDeployment: 9, LastShoreLeave: 2592000 }
const rule = (Priority, ConditionID, ConditionalOrderID = 33) => ({ Priority, ConditionID, ConditionalOrderID, CreateFWP: 0 })
const action = { Conditional: 1, Standing: 1, NPROnly: 0, Description: 'LG: Refuel at Colony' }
const policy = (rows, extra = {}) => ({ shape: 'rules', fleets: new Map([[1, fleet]]), conditions: labels, orders: new Map([[33, action], [5, { Conditional: 0, Standing: 1, Description: 'SV: Survey Location' }]]), conditionals: new Map([[1, rows]]), standing: new Map([[1, [{ StandingOrderID: 5, Priority: 4 }]]]), ...extra })
const decide = (rows, opts = {}, extra = {}) => decodeOrderPolicy(policy(rows, extra), 1, { ships: [ship], yards: new Set(), queueLength: 0, ...opts })
const state = (id, opts = {}) => decide([rule(1, id)], opts).conditional[0].state
const sqlAdapter = (db) => ({ query: async (sql, { replacements = {} } = {}) => [db.query(sql).all(Object.fromEntries(Object.entries(replacements).filter(([name]) => sql.includes(`:${name}`)).map(([name, value]) => [`:${name}`, value])))] })
const fixture = async (file, name, fn) => {
  if (!existsSync(file)) { console.log(`SKIP ${name}: ${file} is absent`); return }
  await check(name, async () => {
    const db = new Database(file, { readonly: true })
    try { await fn(sqlAdapter(db)) } finally { db.close() }
  })
}

const run = async () => {
  await check('fuel and MSP thresholds include equality', () => {
    for (const [id, field, threshold] of [[2, 'Fuel', 20], [3, 'Fuel', 10], [10, 'Fuel', 30], [11, 'Fuel', 40], [12, 'Fuel', 50], [7, 'CurrentMaintSupplies', 20], [8, 'CurrentMaintSupplies', 10], [14, 'CurrentMaintSupplies', 30]]) {
      assert.equal(state(id, { ships: [{ ...ship, [field]: threshold }] }), 'true', `boundary for ${id}`)
      assert.equal(state(id, { ships: [{ ...ship, [field]: threshold + 1 }] }), 'false', `above boundary for ${id}`)
    }
  })
  await check('exact full fuel and no condition', () => {
    for (const [Fuel, expected] of [[99, 'false'], [100, 'true'], [101, 'false']]) { assert.equal(state(1, { ships: [{ ...ship, Fuel }] }), expected) }
    assert.equal(state(0), 'false')
  })
  await check('deployment is strictly beyond the planned months', () => {
    assert.equal(state(13), 'false')
    assert.equal(state(13, { gameTime: fleet.GameTime + 1 }), 'true')
    assert.equal(state(13, { gameTime: null }), 'unknown')
  })
  await check('only independent ships qualify; fuel needs nonzero design capacity', () => {
    assert.equal(state(3, { ships: [{ ...ship, MothershipID: 55 }, { ...ship, Fuel: 11 }] }), 'false')
    assert.equal(state(3, { ships: [{ ...ship, TractorParentShipID: 55 }] }), 'true')
    assert.equal(state(1, { ships: [{ ...ship, Fuel: 0, FuelCapacity: 0 }] }), 'false')
    assert.equal(state(8, { ships: [{ ...ship, MaintSupplies: 0, CurrentMaintSupplies: 0 }] }), 'true')
    assert.equal(state(3, { ships: [{ ...ship, Fuel: 11 }, { ...ship, FuelCapacity: null }] }), 'unknown')
    assert.equal(state(3, { ships: [{ ...ship, MothershipID: null }] }), 'unknown')
  })
  await check('a known triggering ship settles the condition in either order', () => {
    const unread = { ...ship, ShipID: 11, FuelCapacity: null }
    const unplaced = { ...ship, ShipID: 12, MothershipID: null }

    assert.equal(state(3, { ships: [ship, unread, unplaced] }), 'true')
    assert.equal(state(3, { ships: [unplaced, unread, ship] }), 'true')
    assert.equal(state(3, { ships: [unread, unplaced] }), 'unknown')
  })
  await check('condition six uses estimated maximum only for a settled profile', () => {
    for (const [max, expected] of [[24, 'false'], [25, 'true']]) {
      const row = decide([rule(1, 6)], { profile: { status: 'ok', effectiveMax: max, cruise: 22 } }).conditional[0]
      assert.equal(row.state, expected)
      assert.equal(row.estimated, true)
    }
    for (const status of ['unsupported', 'unknown']) { assert.equal(state(6, { profile: { status, effectiveMax: 25 } }), 'unknown') }
  })
  await check('contact standing is local and an unsettled track is not peace', () => {
    const track = (SystemID, ContactStatus) => ({ SystemID, ContactStatus, ContactID: 5 })
    assert.equal(state(9), 'unknown')
    assert.equal(state(9, { contacts: [track(7, 0), track(3, 1)] }), 'false')
    assert.equal(state(9, { contacts: [track(3, null)] }), 'unknown')
    assert.equal(state(9, { contacts: [track(3, null), track(3, 0)] }), 'true')
  })
  await check('unknown priority before true, gaps and duplicate priorities', () => {
    const path = decide([rule(5, 3), rule(1, 9), rule(4, 8)])
    assert.equal(path.unresolved.Priority, 1)
    assert.equal(path.winner, null)
    assert.deepEqual(path.conditional.map((row) => row.path), ['unresolved', 'if-earlier-false', 'not-reached'])
    const duplicate = decide([rule(1, 8), rule(1, 3)])
    assert.equal(duplicate.ambiguous, true)
    assert.equal(duplicate.firstTrue, null)
  })
  await check('fleet gates silence lists, not stored predicates', () => {
    for (const [inputs, gate] of [[{ ships: [] }, 'closed'], [{ ships: [{ ...ship, MaintenanceState: 2 }] }, 'closed'], [{ ships: [{ ...ship, MaintenanceState: null }] }, 'unknown'], [{ yards: new Set([10]) }, 'closed'], [{ yards: null }, 'unknown']]) {
      const v = decide([rule(2, 8)], inputs)
      assert.equal(v.conditionalGate.state, gate)
      assert.equal(v.standingGate.state, gate)
      assert.equal(v.firstTrue, null)
    }
    const flagged = decide([rule(2, 8)], {}, { fleets: new Map([[1, { ...fleet, IgnoreConditional: 1 }]]) })
    assert.equal(flagged.conditional[0].state, 'true')
    assert.equal(flagged.firstTrue, null)
    assert.equal(flagged.standingGate.state, 'open')
    const busy = decide([rule(2, 8)], { queueLength: 1 })
    assert.equal(busy.conditionalGate.state, 'open')
    assert.equal(busy.standingGate.state, 'closed')
  })
  await check('unrecognised labels, unknown IDs and non-conditional actions stay raw', () => {
    const conditions = new Map(labels).set(2, { Description: 'Other condition' }).set(99, { Description: 'Custom condition' })
    const v = decide([rule(1, 99), rule(2, 2), rule(3, 3, 5), rule(4, 3, 40)], {}, { conditions })
    assert.deepEqual(v.conditional.map((r) => [r.state, r.ConditionID, r.ConditionalOrderID]), [['unsupported', 99, 33], ['unsupported', 2, 33], ['unsupported', 3, 5], ['unsupported', 3, 40]])
    assert.equal(v.conditional[0].conditionLabel, conditions.get(99).Description)
    assert.equal(v.conditional[3].orderLabel, null)
    assert.equal(v.standing[0].supported, true)
  })
  await check('optional contact and shipyard reads exclude other observers and games', async () => {
    const raw = new Database(':memory:')
    try {
      raw.exec('create table FCT_Contacts (GameID, DetectRaceID, ContactRaceID, SystemID, ContactID); create table FCT_AlienRace (GameID, ViewRaceID, AlienRaceID, ContactStatus); create table FCT_ShipyardTask (GameID, RaceID, ShipID)')
      raw.exec('insert into FCT_Contacts values (3,1,7,9,10),(3,2,7,9,20),(4,1,7,9,30),(3,1,8,9,40); insert into FCT_AlienRace values (3,1,7,1),(3,2,7,0),(4,1,7,0); insert into FCT_ShipyardTask values (3,1,10),(3,2,20),(4,1,30)')
      const db = sqlAdapter(raw)
      const scope = { GameID: 3, RaceID: 1 }
      const contacts = await loadOrderContacts(db, scope)
      assert.deepEqual(contacts.map((row) => [row.ContactID, row.ContactStatus]).sort((a, b) => a[0] - b[0]), [[10, 1], [40, null]])
      assert.deepEqual([...await loadOrderYards(db, scope)], [10])
      assert.equal((await loadOrderPolicy(db, scope)).shape, 'unavailable')
      raw.exec('create table FCT_Fleet (GameID, RaceID, FleetID, ConditionOne); create table FCT_FleetStandingOrder (GameID, FleetID, Priority, StandingOrderID)')
      assert.equal((await loadOrderPolicy(db, scope)).shape, 'unavailable', 'one rule table is not a legacy slot save')
    } finally { raw.close() }
  })
  await fixture('AuroraDB_260_1.db', 'fleet 460123: three true alternatives but only priority one ends the scan', async (db) => {
    const scope = { GameID: 138, RaceID: 779, FleetID: 460123 }
    const [saved, ships, contacts, yards] = await Promise.all([loadOrderPolicy(db, scope), loadOrderShips(db, scope), loadOrderContacts(db, scope), loadOrderYards(db, scope)])
    const v = decodeOrderPolicy(saved, scope.FleetID, { ships, contacts, yards, queueLength: 1 })
    assert.deepEqual(v.conditional.map((r) => [r.Priority, r.ConditionalOrderID, r.state, r.path]), [[1, 33, 'true', 'ends-scan'], [2, 51, 'true', 'not-reached'], [4, 43, 'true', 'not-reached']])
    assert.equal(v.firstTrue.Priority, 1)
  })
  await fixture('AuroraDB_OfflineElminster.db', 'older slot pair retains its own removed hub action, without precedence', async (db) => {
    const scope = { GameID: 43, RaceID: 259, FleetID: 22823 }
    const v = decodeOrderPolicy(await loadOrderPolicy(db, scope), scope.FleetID)
    assert.equal(v.shape, 'legacy')
    assert.equal(v.slots.find((slot) => slot.hub && slot.orderId === 40).conditionId, 12)
    assert.equal(v.firstTrue, undefined)
  })
  console.log(`${passed} of ${total} checks passed`)
  process.exitCode = passed === total ? 0 : 1
}
run().catch((error) => { console.error(error); process.exitCode = 1 })
