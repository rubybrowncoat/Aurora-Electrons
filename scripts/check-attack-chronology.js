import { attackChronology, attackEquipment, attackImpact, attackRollTest } from '../src/renderer/utilities/attack-chronology'
import { attackRows } from '../src/renderer/utilities/attack-chronology-text'
import { resolveAttack } from '../src/renderer/utilities/attack-combat'
import { attackExample, prepareAttackPlan } from '../src/renderer/utilities/attack-plan'
import { attackParticipant, attackScenario } from '../src/renderer/utilities/attack-scenario'
import assert from './lib/bounded-assert'

let total = 0
let passed = 0
const check = (name, run) => {
  total++
  try {
    run()
    passed++
  } catch (error) {
    process.exitCode = 1
    console.error(`FAIL ${name}`, error)
  }
}

const scope = { GameID: 1, RaceID: 1, GameTime: 100 }
const side = (x, mounts = [], changes) => attackParticipant({ source: 'manual', edits: { armour: 'grid', width: 4, thickness: 3, sizeHS: 200, shields: 0, crew: 10, msp: 0, damage: '0', vx: 0, vy: 0, x, y: 0, ...changes }, mounts })
const actor = (id) => ({
  equipmentComplete: true,
  components: [],
  officers: [],
  formations: [],
  technologies: [],
  towHS: 0,
  orders: [],
  ship: { ShipID: id, RaceID: id, FleetID: id, MothershipID: 0, TractorParentShipID: 0, Destroyed: 0, FireDelay: 0, SensorDelay: 0, SyncFire: 0, ShieldsActive: 0, AutomatedDamageControl: 0, MaintenanceState: 0, OverhaulFactor: 1, GradePoints: 100, CrewMorale: 1, Fuel: 30 },
  shipClass: { Crew: 10, Commercial: 0, ClassCrossSection: 200 },
  fleet: { FleetID: id, Speed: 0 },
  rules: { NoOverhauls: 1, SpecialNPRID: 0, NPR: 0 },
})
const gun = { kind: 'particle', values: { damage: 2, count: 1, shots: 2, rangeKm: 20000, tracking: 2000, controlRangeKm: 20000, powerDeficit: 0 } }
const encounter = (changes, target = actor(2)) => {
  const scenario = attackScenario(scope, side(0, [gun]), side(10000, [], changes), '')
  const attacker = actor(1)
  attacker.mounts = [{ weapon: { PowerRequirement: 3, RechargeRate: 3, WeaponToHitModifier: 1 }, control: { ECCM: 0 }, order: { TargetType: 1, TargetID: 2, OpenFire: 1 } }]

  return { scenario, options: { attacker, target, increments: [{ seconds: 5 }] } }
}

check('one direct roll at the half-range boundary succeeds and the next fails before the column draw', () => {
  const plan = encounter()
  const replay = resolveAttack(plan.scenario, { ...plan.options, rolls: [5000, 5001, 4] })
  const book = attackChronology(plan, replay)
  const rows = attackRows(book, 2, 5, String)
  assert.deepEqual(rows.map((row) => [row.elapsed, row.tag ?? row.type]), [[5, 'direct-shot'], [5, 'direct-hit'], [5, 'direct-shot'], [5, 'direct-miss'], [5, 'hull-shields']])
  assert.deepEqual(attackRollTest(book.sequence[2]), ['≤', 5000])
  assert.deepEqual([book.totals.direct, book.totals.resolved], [1, 1])
  assert.deepEqual(attackImpact(book, 0).hit.visits.map((v) => [v.column, v.before, v.after]), [[4, 0, 2]])
})

check('a burn opens column two before a direct hit, even though its combined damage record follows that hit', () => {
  const target = actor(2)
  target.acid = [{ ArmourColumn: 2, RemainingDamage: 1, PointOfDamageTime: 5, LastDamageTime: 100 }]
  const plan = encounter({ damage: '2:2' }, target)
  const replay = resolveAttack(plan.scenario, { ...plan.options, rolls: [1, 5001, 2] })
  const book = attackChronology(plan, replay)
  const impact = attackImpact(book, 0)
  assert.deepEqual(impact.initial.depths, [0, 3, 0, 0])
  assert.deepEqual(impact.hit.visits.map((v) => [v.absorbed, v.penetration]), [[0, 2]])
  assert.deepEqual([impact.hit.partial, impact.hit.event, book.totals.resolved, replay.stopped.reason], [true, null, 0, 'unknown-damage-chart'])
  assert.deepEqual(plan.scenario.target.values.damage, [{ column: 2, depth: 2 }])
})

check('the first delayed point opens column three at 65 s and the second enters through it at 125 s', () => {
  const { sides, range, orders, rolls } = attackExample('acid')
  const { plan } = prepareAttackPlan(attackScenario(scope, attackParticipant(sides.attacker), attackParticipant(sides.target), range), orders)
  const replay = resolveAttack(plan.scenario, { ...plan.options, rolls })
  const book = attackChronology(plan, replay)
  const middle = attackImpact(book, 1)
  const final = attackImpact(book, 2)
  assert.deepEqual(middle.initial.depths, [0, 0, 2])
  assert.deepEqual(middle.rows[0].visits.map((v) => [v.column, v.before, v.after]), [[3, 2, 3]])
  assert.deepEqual(book.hits.map(({ time, event }) => [time - scope.GameTime, event.damage, event.absorbed, event.newBreaches, event.inward]), [[5, 2, 2, 0, 0], [65, 1, 1, 1, 0], [125, 1, 0, 0, 1]])
  assert.deepEqual([final.initial.depths, final.hit.visits, final.hit.event.throughBreach, final.hit.event.alreadyInside], [[0, 0, 3], [], 1, 0])
  assert.equal(book.sequence[middle.hit.last].damage, 1)
  assert.equal(replay.events.find((event) => event.type === 'hull-hit' && event.time === 165).damage, 0)
})

check('simultaneous acid losses stay with their own hull and do not absorb intervening weapon visits', () => {
  const plan = encounter({ damage: '1:2,2:3' })
  plan.options.attacker.damage = [{ column: 3, depth: 1 }]
  const ships = [1, 2].map((id) => ({ ...actor(id), id, shipClass: { ArmourWidth: 4, ArmourThickness: 3, NoArmour: 0 } }))
  const events = [
    { type: 'hull-acid-tick', column: 1, before: 2, after: 3, inward: false },
    { type: 'hull-acid-tick', column: 1, before: 3, after: 3, inward: true },
    { type: 'hull-acid-tick', column: 0, before: 0, after: 0, inward: true },
    { type: 'hull-acid-tick', actor: 1, column: 3, before: 1, after: 2, inward: false },
    { type: 'hull-visit', column: 4, before: 0, after: 2 },
    { type: 'hull-hit', weapon: 10, damage: 2 },
    { type: 'hull-inward', inward: 2 },
    { type: 'hull-hit', damage: 2, inward: 2 },
    { type: 'hull-hit', actor: 1, damage: 0, inward: 0 },
  ].map((event) => ({ actor: 2, draws: 0, time: 105, ...event }))
  const book = attackChronology(plan, { events, ships, draws: [] })
  assert.deepEqual(attackImpact(book, 0).initial.depths, [3, 3, 0, 0])
  assert.deepEqual(attackImpact(book, 1).initial.depths, [2, 3, 0, 0])
  assert.deepEqual(book.hits.map((hit) => hit.visits.map((v) => v.column)), [[4], [1], [3]])
  assert.deepEqual(book.hits.slice(1).map(({ event }) => [event.damage, event.newBreaches, event.throughBreach, event.alreadyInside]), [[3, 1, 1, 1], [1, 0, 0, 0]])
})

check('the last successful roll remains inspectable when the burst stops before its next roll', () => {
  const plan = encounter()
  const replay = resolveAttack(plan.scenario, { ...plan.options, rolls: [5000] })
  const book = attackChronology(plan, replay)
  assert.deepEqual([book.totals.direct, book.totals.resolved, replay.stopped.index], [1, 0, 1])
  assert.equal(attackImpact(book, 0), null)
})

check('destruction cancels the second applied hit without erasing its successful firing roll', () => {
  const target = actor(2)
  target.components = [{ id: 50, mounted: 1, NumComponent: 1, working: 0, ChanceToHit: 1, design: { SDComponentID: 50, ComponentTypeID: 31, ComponentValue: 1 } }]
  target.shipClass.MaxDACRoll = 1
  const plan = encounter({ armour: 'none' }, target)
  const replay = resolveAttack(plan.scenario, { ...plan.options, rolls: [1, 1, ...Array(20).fill(1), 25] })
  const book = attackChronology(plan, replay)
  const impact = attackImpact(book, 0)
  assert.deepEqual([book.totals.direct, book.totals.resolved, impact.none, impact.hit.event.destroyed], [2, 1, true, true])
})

// A hand ledger: columns 1 and 2 start damaged. Hit one wraps and revisits column 4. A repair and regeneration intervene before hit two.
const ledger = () => {
  const plan = encounter({ damage: '1:2,2:3' })
  const ships = [1, 2].map((id) => ({ ...actor(id), id, shipClass: { ArmourWidth: 4, ArmourThickness: 3, NoArmour: 0 } }))
  const events = [
    { type: 'hull-visit', column: 4, before: 0, after: 1 },
    { type: 'hull-visit', column: 1, before: 2, after: 3 },
    { type: 'hull-visit', column: 2, before: 3, after: 3 },
    { type: 'hull-visit', column: 3, before: 0, after: 1 },
    { type: 'hull-visit', column: 4, before: 1, after: 2 },
    { type: 'hull-hit', weapon: 1 },
    { type: 'recovery-armour', column: 1, depth: 2 },
    { type: 'recovery-regeneration', column: 2, depth: 1 },
    { type: 'recovery-shields', strength: 4 },
    { type: 'recovery-capacity', field: 'CurrentShieldStrength', limit: 3 },
    { type: 'hull-visit', actor: 1, column: 2, before: 0, after: 3 },
    { type: 'hull-hit', actor: 1, weapon: 2 },
    { type: 'hull-visit', column: 2, before: 1, after: 2 },
    { type: 'hull-hit', weapon: 3 },
    { type: 'hull-acid-tick', column: 3, before: 1, after: 2 },
  ].map((event) => ({ actor: 2, draws: 0, time: 105, ...event }))

  return { plan, replay: { ships, events, draws: [] } }
}

check('the grid separates earlier hits from the selected visits, intervening repairs and later burns', () => {
  const { plan, replay } = ledger()
  const book = attackChronology(plan, replay)
  const third = attackImpact(book, 2)
  assert.deepEqual(third.initial.depths, [2, 1, 1, 2])
  assert.deepEqual(third.hit.visits.map((v) => [v.column, v.before, v.after]), [[2, 1, 2]])
  assert.deepEqual(attackImpact(book, 1).initial.depths, [0, 0, 0, 0])
  assert.deepEqual(attackImpact(book, 0).initial.depths, [2, 3, 0, 0])
  assert.deepEqual(book.hits.map((hit) => hit.shields), [0, 0, 3])
})

check('unknown earlier damage does not display as intact armour, and unknown shields do not become zero', () => {
  const { plan, replay } = ledger()
  plan.scenario.target.values.damage = null
  plan.scenario.target.values.shields = null
  const result = attackImpact(attackChronology(plan, replay), 0)
  assert.deepEqual([result.initial, result.none, result.hit.shields], [null, false, null])
})

check('a page boundary splits two warhead draws without losing a tail draw from an interrupted diversion', () => {
  const { plan, replay } = ledger()
  replay.draws = [
    { index: 0, tag: 'impact-strike', time: 105, warhead: 1, threshold: 5, value: 5, sides: 100 },
    { index: 1, tag: 'impact-strike', time: 105, warhead: 2, threshold: 5, value: 4, sides: 100 },
    { index: 2, tag: 'impact-diversion', time: 105, warhead: 1, threshold: 0.8, value: 0.8, sides: null },
  ]
  replay.events = [{ type: 'impact-parent', time: 105, draws: 2, accurate: 2, warheads: 2, spent: true }]
  const book = attackChronology(plan, replay)
  assert.deepEqual(attackRows(book, 1, 3, String).map((r) => [r.i, r.tag ?? r.type]), [[1, 'impact-strike'], [2, 'impact-parent'], [3, 'impact-diversion']])
  assert.deepEqual(attackRollTest(book.sequence[3]), ['>', 0.8])
})

check('a discrimination roll tests five, not the inherited interception chance, and the index is not another hit roll', () => {
  assert.deepEqual(attackRollTest({ tag: 'defence-discrimination', threshold: 2000 }), ['≤', 5])
  assert.equal(attackRollTest({ tag: 'defence-decoy-index', threshold: 2000 }), null)
  assert.deepEqual(attackRollTest({ tag: 'hull-retardation', threshold: 250 }), ['<', 250])
  assert.deepEqual(attackRollTest({ tag: 'recovery-armour-roll', threshold: 3.9 }), ['≤', 3])
})

check('an empty last magazine and a destroyed copy remain visible between equipment pages', () => {
  const { plan, replay } = ledger()
  plan.options.target.stock = [{ MissileID: 19, Amount: 1 }]
  const target = replay.ships[1]
  target.components = [{ id: 5, mounted: 1, working: 0, design: { ComponentTypeID: 22 } }]
  target.recharges = []
  target.acid = [{ ArmourColumn: 0, RemainingDamage: 2 }]
  target.stock = []
  const ship = attackChronology(plan, replay).actors.get(2)
  const first = attackEquipment(ship, 0, 2)
  assert.deepEqual(first.rows.map((r) => r.value), [0, 0])
  assert.deepEqual(attackEquipment(ship, 2, 2).rows.map((r) => r.value), [2])
})

console.log(`${passed} of ${total} attack chronology checks passed`)
