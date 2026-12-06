// Survey return selection: hand-worked boundaries and read-only witnesses. The historical fleet records supply stored rules and geometry, not a supported formula version.
const { existsSync } = require('fs')
const { Database } = require('bun:sqlite')
const { colonyEligible, distanceLimit, endurance, mobileEligible, serviceRoute, surveyDecision, transitCoverage } = require('../src/renderer/utilities/survey-policy')
const { loadSurveyColonies, loadSurveyContext, loadSurveyMobile, loadSurveyReturn } = require('../src/renderer/utilities/survey-policy-data')
const { decodeOrderPolicy, loadOrderPolicy } = require('../src/renderer/utilities/order-explainer')
const { loadJumpPoints } = require('../src/renderer/utilities/jump-graph')
const { loadPlannedAvoidSystems } = require('../src/renderer/utilities/safe-routes')
const { loadLagrangePoints } = require('../src/renderer/utilities/colonization-data')
const { loadFormulaVersion } = require('../src/renderer/utilities/capabilities')
const assert = require('./lib/bounded-assert')

let passed = 0
let total = 0
const check = async (name, work) => {
  total++
  try { await work(); passed++ } catch (error) { console.error(`${name}: ${error.message}`); process.exitCode = 1 }
}
const witness = async (file, work) => {
  if (!existsSync(file)) { console.log(`SKIP ${file} is absent`); return }
  const db = new Database(file, { readonly: true })
  const database = { query: async (sql, { replacements = {} } = {}) => [db.query(sql.replace(/:(GameID|RaceID|FleetID)\b/g, (_, key) => String(Number(replacements[key])))).all()] }
  try { await work(database) } finally { db.close() }
}

const rule = (Priority, ConditionID, ConditionalOrderID, state = 'false') => ({ Priority, ConditionID, ConditionalOrderID, state })
const decision = (rows, gate = 'open') => surveyDecision({ conditional: rows, conditionalGate: { state: gate } })
const site = { FuelStockpile: 100, AutoRefuel: 1, Refuel: 1, Shuttles: 1, Maintenance: 0, MaintenanceStockpile: 1, OverhaulCapacity: 100 }
const tanker = { FuelTanker: 1, SupplyShip: 0, Fuel: 21, MinimumFuel: 10, DesignFuel: 100, RefuelParts: 1, DesignedRefuel: 1 }
const origin = { SystemID: 1, Xcor: 0, Ycor: 0, AvoidDanger: 1, AvoidAlienSystems: 1, ShippingLine: 0, NPR: 0 }
const system = { SystemID: 2, Controller: 'Other', ControlKnown: 1, TradeTreaty: 1, DangerRating: 10, Protection: 11, ProtectionShips: 1, ProtectionKnown: 1 }
const target = { SystemID: 2, Xcor: 0, Ycor: 5 }
const jump = { SystemID: 1, WarpPointID: 10, WPLink: 11, Explored: 1, JumpGateStrength: 0, Xcor: 3, Ycor: 4 }
const far = { ...jump, SystemID: 2, WarpPointID: 11, WPLink: 10, Xcor: 0, Ycor: 1 }
const route = (changes = {}) => serviceRoute({ fleet: origin, sites: [target], action: 33, eligible: () => true, systems: [system], jumps: [jump, far], lagrange: [], transit: true, ...changes })

async function main () {
  await check('a stored fuel rule is not a gap, and only the wider earlier rule can select a target', () => {
    const wide = rule(1, 12, 55)
    const narrow = rule(2, 10, 33)
    const result = decision([wide, narrow])
    assert.equal(result.refuel, 'stored'); assert.equal(result.action, wide); assert.equal(result.shadows[0].row, narrow)
    assert.equal(decision([narrow, wide]).shadows.length, 0)
    for (const state of ['closed', 'unknown']) { assert.equal(decision([wide], state).action, null) }
    assert.equal(decision([rule(1, 9, 7, 'unknown'), narrow]).action, null)
    assert.equal(decision([wide]).gate, 'unknown')
    assert.deepEqual([distanceLimit(null), distanceLimit(0), distanceLimit(30000000000)], [null, 10000000000, 30000000000])
  })
  await check('colony stock, AutoRefuel, installation and strict overhaul gates', () => {
    assert.deepEqual([33, 43, 53, 41, 51].map((id) => colonyEligible(site, id, 99)), [true, true, true, true, true])
    assert.equal(colonyEligible({ ...site, AutoRefuel: null }, 33, 1), null)
    assert.equal(colonyEligible({ ...site, AutoRefuel: 0 }, 51, 99), false)
    assert.equal(colonyEligible({ ...site, AutoRefuel: 0 }, 41, 99), true)
    assert.equal(colonyEligible(site, 41, 100), false)
    assert.equal(colonyEligible({ ...site, FuelStockpile: 0 }, 41, 99), false)
    assert.equal(colonyEligible({ ...site, Shuttles: 0 }, 53, 10), false)
  })
  await check('only the requester has its queue cleared; self-service at a later trigger needs decidable inputs', () => {
    const f = { FleetID: 2, OrderCount: 3, members: [tanker] }
    assert.equal(mobileEligible(f, 55, 1, false), false); assert.equal(mobileEligible(f, 55, 2, false), true)
    assert.equal(mobileEligible(f, 55, 2, true), null)
    assert.equal(mobileEligible({ ...f, members: [{ ...tanker, DesignFuel: 20 }] }, 55, 2, true), false)
    assert.equal(mobileEligible({ ...f, members: [{ ...tanker, Fuel: 20 }] }, 55, 2, false), false)
    assert.equal(mobileEligible({ ...f, members: [{ ...tanker, RefuelParts: 0 }] }, 55, 2, false), false)
    assert.equal(mobileEligible(f, 56, 2, false), false)
    assert.equal(mobileEligible({ ...f, members: [tanker, { SupplyShip: 1, CurrentMaintSupplies: 1, ShuttleParts: 1 }] }, 56, 2, false), true)
  })
  await check('a filtered, tied or incomplete route has no distance; a permitted jump has two measured legs', () => {
    assert.equal(route().km, 9)
    for (const fields of [{ DangerRating: null }, { ProtectionKnown: 0 }, { Protection: 10 }, { ControlKnown: 0 }, { TradeTreaty: null }, { TradeTreaty: 0 }]) { assert.equal(route({ systems: [{ ...system, ...fields }] }).km, undefined) }
    assert.equal(route({ transit: false }).km, undefined)
    assert.equal(route({ transit: false, jumps: [{ ...jump, JumpGateStrength: 1 }, far] }).km, 9)
    assert.equal(route({ sites: [{ ...target, Xcor: null }] }).km, undefined)
    assert.equal(route({ sites: [target, { ...target }] }).km, undefined)
    assert.equal(route({ sites: [target, { ...target, Ycor: 2 }] }).km, 6)
  })
  await check('two equal-hop approaches to a servicing system leave the return distance and fuel margin unassessed', () => {
    const systems = ['Origin', 'Relay B', 'Relay C', 'Service'].map((Name, index) => ({ ...system, SystemID: index + 1, Name }))
    const endpoint = (id, link, systemId, x, y, gate = 1) => ({ WarpPointID: id, WPLink: link, SystemID: systemId, Xcor: x, Ycor: y, JumpGateStrength: gate, Explored: 1 })
    const jumps = [
      endpoint(10, 11, 1, 3, 4), endpoint(11, 10, 2, 0, 0),
      endpoint(20, 21, 2, 5, 12, 0), endpoint(21, 20, 4, 0, 0, 0),
      endpoint(30, 31, 1, 0, 2), endpoint(31, 30, 3, 0, 0),
      endpoint(40, 41, 3, 0, 1), endpoint(41, 40, 4, 8, 14),
    ]
    const port = { ...site, PopulationID: 8, SystemID: 4, Xcor: 8, Ycor: 15 }
    const search = (links) => route({ sites: [port], systems, jumps: links, eligible: (row) => colonyEligible(row, 33, null) })
    // Both routes take two jumps, but B costs 5 + 13 + 17 km and C costs 2 + 1 + 1 km. Neither wins by distance.
    const tied = search(jumps)

    assert.deepEqual([tied.status, tied.site, tied.km], ['review', undefined, undefined], 'do not choose a route to the port when two shortest-hop paths reach it')

    const found = search(jumps.map((point) => point.WarpPointID === 30 ? { ...point, Explored: 0 } : point))
    const ship = { ShipID: 1, Fuel: 100, FuelCapacity: 100 }
    const profile = { status: 'ok', cruise: 1, participants: [{ ship, name: 'Surveyor', role: 'independent', burn: 3600 }] }

    assert.deepEqual([found.status, found.site?.PopulationID, found.systems, found.jumps, found.km, found.needsDrive], ['found', 8, ['Origin', 'Relay B', 'Service'], 2, 35, true], 'with the jump from Origin to C uncharted, use only the two-jump approach through B')
    assert.equal(endurance(found.km, profile, [ship]).limiting?.margin, 65, 'at 1 km/s and 1 L/s, the 35 km route leaves 65 L')
  })
  await check('gate-zero transit needs an undamaged ready drive covering each engine group', () => {
    const hull = { ShipID: 1, MothershipID: 0, Size: 30, MilitaryEngines: 1, SensorDelay: 0 }
    const drive = { ShipID: 1, SpecialFunction: 0, Remaining: 1, ComponentValue: 30 }
    assert.equal(transitCoverage([hull, { ...hull, MothershipID: 1, Size: 100 }], [drive]), true)
    assert.equal(transitCoverage([{ ...hull, SensorDelay: 1 }], [drive]), false)
    assert.equal(transitCoverage([hull], [{ ...drive, Remaining: 0 }]), false)
    assert.equal(transitCoverage([hull], [{ ...drive, ComponentValue: 29 }]), false)
    assert.equal(transitCoverage([hull], [{ ...drive, ComponentValue: null }]), null)
  })
  await check('the limiting burner cannot draw from the other ship’s tank', () => {
    const ships = [{ ShipID: 1, Fuel: 21, FuelCapacity: 100 }, { ShipID: 2, Fuel: 200, FuelCapacity: 300 }]
    const profile = { status: 'ok', cruise: 1, participants: ships.map((ship, i) => ({ ship, name: String(ship.ShipID), role: 'independent', burn: i ? 2 : 10 })) }
    const result = endurance(3 * 3600, profile, ships, 20)
    assert.equal(result.status, 'may-fall-short'); assert.equal(result.limiting.name, '1'); assert.equal(result.limiting.margin, -10); assert.equal(result.totalFuel, 36)
    assert.equal(endurance(null, profile, ships).limiting, undefined)
    assert.equal(endurance(0, profile, [{ ...ships[0], Fuel: null }, ships[1]]).limiting, undefined)
  })
  await witness('saves/AuroraDB-331-watem-harvestbalance.db', async (db) => {
    const scope = { GameID: 163, RaceID: 909 }
    const policy = await loadOrderPolicy(db, scope)
    const version = await loadFormulaVersion(db)
    await check('a yard task suppresses the entire return hypothetical despite a valid refuel rule', async () => {
      const ctx = await loadSurveyContext(db, { ...scope, FleetID: 623915 }, policy, 0, version)
      assert.equal(ctx.decision.refuel, 'stored'); assert.equal(ctx.decision.gate, 'closed'); assert.equal(ctx.decision.action, null)
    })
    await check('a second survey fleet can return to the AutoRefuel colony in its own system', async () => {
      const pick = { ...scope, FleetID: 624043 }
      const ctx = await loadSurveyContext(db, pick, policy, 0, version)
      assert.equal(ctx.decision.gate, 'unknown'); assert.equal(ctx.decision.future, true); assert.equal(ctx.decision.action.ConditionalOrderID, 33)
      const result = await loadSurveyReturn(db, pick, ctx, version)
      assert.equal(result.status, 'found'); assert.equal(result.site.PopulationID, 52443); assert.equal(result.jumps, 0)
      assert.equal(Math.round(result.budget.limiting.atTrigger), 80000)
    })
  })
  await witness('artifacts/falryx-sequential-and-rollback/AuroraDB-2930673230.db', async (db) => {
    const scope = { GameID: 141, RaceID: 791 }
    const policy = await loadOrderPolicy(db, scope)
    await check('all nineteen survey policies retain a refuelling action; nine colony rules are shadowed', async () => {
      const [fleets] = await db.query('select distinct f.FleetID from FCT_Fleet f join FCT_FleetStandingOrder s on s.FleetID = f.FleetID and s.GameID = f.GameID where f.GameID = 141 and f.RaceID = 791 and s.StandingOrderID in (1, 2, 3, 4, 5, 6, 9, 10, 13, 14, 49, 52)')
      const decisions = fleets.map((f) => surveyDecision(decodeOrderPolicy(policy, f.FleetID)))
      assert.equal(decisions.length, 19)
      assert.equal(decisions.filter((d) => d.refuel === 'stored').length, 19)
      assert.equal(decisions.filter((d) => d.shadows.some(({ row, earlier }) => row.ConditionalOrderID === 33 && earlier.ConditionalOrderID === 55)).length, 9)
    })
    const [systems, jumps, lagrange, colonies, mobile] = await Promise.all([loadPlannedAvoidSystems(db, scope), loadJumpPoints(db, scope), loadLagrangePoints(db, scope), loadSurveyColonies(db, scope), loadSurveyMobile(db, scope)])
    for (const [id, action, siteId, depth] of [[461212, 33, 49061, 8], [461366, 55, 472422, 2]]) {
      await check(`historical fleet ${id}: stored priority and snapshot selection with the current selector`, async () => {
        const ctx = await loadSurveyContext(db, { ...scope, FleetID: id }, policy, 2, null)
        assert.equal(ctx.decision.refuel, 'stored'); assert.equal(ctx.decision.action.ConditionalOrderID, action); assert.equal(ctx.decision.shadows.length, id === 461366 ? 1 : 0)
        // Hold drive coverage fixed to exercise the stored geometry, without claiming support for the historical save.
        const src = action === 33 ? colonies : mobile
        const eligible = action === 33 ? (s) => colonyEligible(s, 33, null) : (s) => mobileEligible(s, 55, id, true)
        const result = serviceRoute({ fleet: ctx.fleet, action, sites: src, eligible, systems, jumps, lagrange, transit: true })
        assert.equal(result.status, 'found'); assert.equal(result.site.PopulationID || result.site.FleetID, siteId); assert.equal(result.jumps, depth)
        if (id === 461212) {
          assert.ok(Math.abs(result.km - 43961272284) < 10)
          assert.equal(serviceRoute({ fleet: ctx.fleet, action, sites: src, eligible, systems, jumps, lagrange, transit: false }).km, undefined)
        }
      })
    }
  })
}
main().catch((error) => { console.error(error); process.exitCode = 1 }).finally(() => console.log(`${passed} of ${total} survey policy checks passed`))
