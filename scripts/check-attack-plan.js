import { resolveAttack } from '../src/renderer/utilities/attack-combat'
import { attackExample, newAttackOrders, prepareAttackPlan, resetAttackMount } from '../src/renderer/utilities/attack-plan'
import { attackParticipant, attackScenario } from '../src/renderer/utilities/attack-scenario'
import { defencePair, defensiveFire } from '../src/renderer/utilities/defence-replay'
import assert from './lib/bounded-assert'

let total = 0
let passed = 0
const check = (name, test) => {
  total++
  try {
    test()
    passed++
  } catch (error) {
    console.error(`FAIL ${name}`, error)
    process.exitCode = 1
  }
}
const scope = { GameID: 31, RaceID: 9, GameTime: 100, campaignId: 'clock', branchId: 'first', generation: 1, spy: false }
const prepare = ({ sides, range, orders }) => prepareAttackPlan(attackScenario(scope, attackParticipant(sides.attacker), attackParticipant(sides.target), range, sides.support && attackParticipant(sides.support)), orders)
const prepared = (example) => {
  const { plan, problem } = prepare(example)
  assert.equal(problem, null, problem || 'valid encounter')

  return plan
}
const run = (example) => {
  const { scenario, options } = prepared(example)

  return resolveAttack(scenario, { ...options, rolls: example.rolls, limit: 30000 })
}
const events = (result, type) => result.events.filter((row) => row.type === type)
const components = (actor) => actor.components.map((part) => [part.design.ComponentTypeID, part.working])
const completed = (result, time, draws, damage, equipment, crew = 10, msp = 0) => {
  assert.deepEqual(result.stopped, null)
  assert.deepEqual(result.pending, { burns: 0, hits: 0, salvos: 0 })
  assert.equal(result.now, time)
  assert.deepEqual(result.draws.map((row) => [row.time, row.tag, row.sides, row.value]), draws)
  const target = result.ships[1]
  assert.deepEqual(target.damage, damage)
  assert.deepEqual(components(target), equipment)
  assert.deepEqual([target.ship.Destroyed, target.ship.CurrentShieldStrength, target.ship.CurrentCrew, target.ship.CurrentMaintSupplies], [0, 0, crew, msp])
  assert.deepEqual(result.ships[0].damage, [])
}

check('half control range splits the burst and strips the last two cells of column three', () => {
  const result = run(attackExample('direct'))
  completed(result, 105, [[105, 'direct-shot', 10000, 5000], [105, 'direct-shot', 10000, 5001], [105, 'hull-column', 3, 3]], [{ column: 3, depth: 2 }], [[31, 1]])
  assert.deepEqual(events(result, 'direct-fired').map((e) => [e.shots, e.chance, e.power]), [[2, 5000, 3]])
  assert.deepEqual(events(result, 'hull-hit').map((e) => [e.newBreaches, e.inward]), [[1, 0]])
  assert.deepEqual(components(result.ships[0]), [[30, 1], [19, 1]])
  assert.deepEqual(result.ships[0].recharges.map((row) => row.RechargeRemaining), [3])
})

check('two launches, one CIWS kill and one accurate half-strength warhead wrap from three to one', () => {
  const result = run(attackExample('missile'))
  completed(result, 110, [[110, 'defence-ciws-shot', 10000, 5000], [110, 'impact-strike', 100, 5], [110, 'impact-strike', 100, 6], [110, 'hull-column', 3, 3]], [{ column: 3, depth: 1 }, { column: 1, depth: 1 }], [[31, 1], [51, 1]])
  assert.deepEqual(events(result, 'launch-fired').map((e) => [e.time, e.missile]), [[105, 1], [105, 2]])
  assert.deepEqual(events(result, 'defence-kill').map((e) => e.missile), [1])
  assert.deepEqual(events(result, 'impact-salvo').map((e) => [e.count, e.warheads, e.landed, e.chance]), [[1, 2, 1, 5]])
  const attacker = result.ships[0]
  assert.deepEqual(components(attacker), [[22, 2], [25, 1]])
  assert.deepEqual([attacker.stock, attacker.recharges.map((row) => row.RechargeRemaining)], [[], [10, 10]])
})

check('a two-point burn strips the third layer after 60 seconds and reaches Engineering after another 60', () => {
  const example = attackExample('acid')
  const result = run(example)
  completed(result, 225, [[105, 'direct-shot', 10000, 1], [105, 'hull-column', 3, 3], [225, 'internal-chart', 1, 1], [225, 'internal-availability', 100, 1], [225, 'internal-crew', 10, 5]], [{ column: 3, depth: 3 }], [[31, 0]], 8)
  assert.deepEqual(events(result, 'hull-acid-tick').map((e) => [e.time, e.inward]), [[165, false], [225, true]])
  assert.deepEqual(components(result.ships[0]), [[15, 1], [19, 1]])
  example.orders.steps = 24
  const short = run(example)
  assert.deepEqual([short.pending.burns, short.ships[1].ship.CurrentCrew, components(short.ships[1])], [1, 10, [[31, 1]]])
})

check('three shields leave one electronic point, a lost sensor and a repair for four MSP', () => {
  const result = run(attackExample('electronic'))
  completed(result, 110, [[105, 'direct-shot', 10000, 5000], [105, 'internal-chart', 1, 1], [105, 'internal-availability', 100, 100], [105, 'internal-resistance', 100, 60], [105, 'internal-damage-control', 100, 2], [105, 'internal-crew', 10, 5], [110, 'recovery-component-roll', 1000, 1]], [], [[31, 1], [24, 1]], 8, 6)
  assert.deepEqual(events(result, 'hull-hit').map((e) => [e.shieldSpent, e.bypass, e.column]), [[3, 1, null]])
  assert.deepEqual(events(result, 'internal-loss').map((e) => [e.time, e.componentType]), [[105, 24]])
  assert.deepEqual(events(result, 'recovery-component').map((e) => [e.time, e.cost, e.working]), [[110, 4, 1]])
  assert.deepEqual(components(result.ships[0]), [[44, 1], [19, 1]])
})

check('a thinner grid and two hits on one column spend the last working copy before the next pick', () => {
  const example = attackExample('direct')
  example.sides.target.edits.thickness = 1
  example.rolls = [1, 1, 2, 1, 100, 5, 2, ...Array(20).fill(1), 25]
  const result = run(example)
  assert.equal(result.stopped, null)
  assert.deepEqual([result.ships[1].ship.Destroyed, events(result, 'internal-loss').length, events(result, 'internal-rejected').length], [1, 1, 20])
})

check('an observed maximum never completes the loadout or current shields, and a missing chart stops penetration', () => {
  const example = attackExample('direct')
  const { target } = example.sides
  target.source = 'observed'
  target.basis = { observed: { sizeHS: 200, maxSpeed: 9000, shieldStrength: 10, armourStrength: 3 } }
  target.edits = { armour: 'none' }
  example.orders.target = newAttackOrders().target
  assert.equal(prepare(example).plan, null)
  example.orders.target.confirmed = true
  example.rolls = [1, 5001]
  const unknown = run(example)
  assert.equal(unknown.stopped.reason, 'shield-strength')
  assert.deepEqual([unknown.ships[1].fleet.Speed, unknown.ships[1].ship.CurrentShieldStrength, unknown.ships[1].components], [0, null, []])
  target.edits.shields = 0
  assert.equal(run(example).stopped.reason, 'unknown-damage-chart')
})

check('an assumed range with a moving shooter keeps the held target position and does not restore a lost track', () => {
  const example = attackExample('direct')
  const { attacker, target } = example.sides
  target.source = 'contact'
  target.basis = { track: { held: 1, method: 1, id: 8, x: 80000, y: 200, systemId: 7, updated: 100, established: 80 } }
  for (const draft of [attacker, target]) {
    delete draft.edits.x
    delete draft.edits.y
  }
  attacker.edits.vx = 100
  example.rolls = [6000, 6000]
  const result = run(example)
  assert.equal(result.stopped, null)
  assert.deepEqual(result.ships.map((actor) => [actor.fleet.Xcor, actor.fleet.Ycor, actor.fleet.SystemID]), [[70500, 200, 7], [80000, 200, 7]])
  assert.equal(result.ships[1].contacts[9].active, 100)
  target.basis.track.held = 0
  assert.deepEqual(run(example).ships[1].contacts, {})
})

const fittedPart = (id, type, extra) => ({ id, mounted: 1, working: 1, NumComponent: 1, ChanceToHit: 1, ElectronicCTH: 0, design: { SDComponentID: id, ComponentTypeID: type, Name: String(id), SpecialFunction: 0, BeamWeapon: 0, Weapon: 0, ...extra } })
const savedFit = () => ({
  ship: { GameID: 31, RaceID: 9, ShipID: 2, FleetID: 21, FireDelay: 0, SensorDelay: 0, MaintenanceState: 0, MothershipID: 0, Destroyed: 0, SyncFire: 0, CrewMorale: 1, GradePoints: 100, OverhaulFactor: 1, ShieldsActive: 0, AutomatedDamageControl: 0, ActiveSensorsOn: 0, TractorParentShipID: 0 },
  shipClass: { GameID: 31, RaceID: 9, ShipClassID: 10, Size: 200, ClassCrossSection: 200, MaxDACRoll: 2, ESMaxDACRoll: 1 },
  fleet: { FleetID: 21, SystemID: 7, Speed: 0 },
  rules: { NoOverhauls: 1, NPR: 0, SpecialNPRID: 0 },
  components: [fittedPart(40, 30, { Weapon: 1, BeamWeapon: 1, SpinalWeapon: 0, TurretWeaponID: 0, IgnoreShields: 0, IgnoreArmour: 0, ElectronicOnly: 0, ArmourRetardation: 0, DamageOutput: 2, NumberOfShots: 2, PowerRequirement: 3, MaxWeaponRange: 20000, TrackingSpeed: 2000, WeaponToHitModifier: 1 }), { ...fittedPart(50, 19, { TrackingSpeed: 2000, ComponentValue: 20000, ECCM: 0 }), mounted: 2, NumComponent: 2, ChanceToHit: 2, ElectronicCTH: 1 }],
  assignments: [{ WeaponID: 40, WeaponNum: 1, FCTypeID: 50, FCNum: 2 }],
  controls: [{ FCTypeID: 50, FCNum: 2, OpenFire: 1, TargetID: 77, TargetType: 1, FiredThisPhase: 0, PointDefenceMode: 3, PointDefencePriority: 2, PDFireConcentration: 3 }],
  recharges: [],
  missiles: [],
  stock: [],
  chosen: [],
  decoys: [],
  officers: [],
  acid: [],
  technologies: [],
  damage: [],
  runtime: { damageOrder: [], repairQueue: [], orders: [] },
})
check('the escort keeps the second control and its charge debt, never the saved offensive target', () => {
  const example = attackExample('support')
  const fit = savedFit()
  Object.assign(fit.fleet, { Xcor: 15000, Ycor: 0 })
  Object.assign(fit.ship, { Fuel: 1, CurrentShieldStrength: 0, CurrentCrew: 10, CurrentMaintSupplies: 0 })
  fit.components[0].design.NumberOfShots = 1
  example.sides.support = { source: 'ship', basis: { fit }, edits: {}, mounts: [] }
  example.orders.support = newAttackOrders(true).support
  example.orders.support.sensor = 200000
  example.sides.attacker.edits.x = 80000
  const result = run(example)
  assert.equal(result.stopped, null)
  assert.deepEqual(result.ships.map((a) => [a.id, a.fleet.Xcor]), [[1, 0], [4, 10000], [2, 15000]])
  assert.deepEqual(events(result, 'defence-assigned').map((e) => [e.actor, e.controlSlot, e.actual, e.rangeKm, e.chance]), [[2, 2, 5000, 10000, 5000]])
  assert.deepEqual(events(result, 'defence-kill').map((e) => e.actor), [2, 4])
  assert.deepEqual(result.ships[2].controls.map((c) => [c.OpenFire, c.TargetID, c.PointDefenceMode]), [[0, 0, 3]])
  assert.deepEqual([fit.controls[0].TargetID, fit.recharges.length], [77, 0])
  fit.recharges.push({ WeaponID: 40, WeaponNumber: 1, RechargeRemaining: 3 })
  example.rolls = [5000, 5, 6, 3]
  const held = run(example)
  assert.equal(held.stopped, null)
  assert.deepEqual(events(held, 'defence-assigned'), [])
  assert.deepEqual(held.ships[2].recharges.map((r) => r.RechargeRemaining), [3])
  assert.deepEqual(held.ships[1].damage, [{ column: 3, depth: 1 }, { column: 1, depth: 1 }])
})

check('support cannot duplicate a ship, use an unseen fit, cross systems or attack on a defence order', () => {
  const example = attackExample('support')
  const support = example.sides.support
  support.edits.y = ''
  assert.equal(prepare(example).plan, null)
  support.edits.y = 0
  example.orders.support.mounts = [{ role: -1 }]
  assert.equal(prepare(example).plan, null)
  example.orders.support = newAttackOrders(true).support
  example.sides.support = { source: 'ship', basis: { fit: savedFit() }, edits: { x: 10000, y: 0 }, mounts: [] }
  example.sides.target = structuredClone(example.sides.support)
  example.orders.target = newAttackOrders().target
  assert.equal(prepare(example).plan, null)
  const { fit } = example.sides.support.basis
  fit.ship.ShipID = 5
  fit.fleet.SystemID = 8
  assert.equal(prepare(example).plan, null)
  fit.fleet.SystemID = 7
  fit.ship.RaceID = 11
  assert.equal(prepare(example).plan, null)
  fit.ship.RaceID = 9
  assert.ok(prepared(example))
  fit.runtime.damageOrder.push(800)
  assert.equal(prepare(example).plan, null)
})

check('a single interceptor in two launchers covers only the first of two approaching salvos', () => {
  const example = attackExample('support')
  for (const mount of example.sides.attacker.mounts) mount.values.speed = 500
  example.orders.steps = 3
  example.sides.support.mounts = [{ key: 4, kind: 'launcher', payload: 'interceptor', values: { count: 2, rounds: 1, reload: 0, speed: 3000, endurance: 20, damage: 1, rangeKm: 60000, controlRangeKm: 30000 } }]
  example.rolls = [6000]
  const result = run(example)
  assert.equal(result.stopped, null)
  assert.deepEqual(events(result, 'launch-fired').filter((e) => e.path === 'amm').map((e) => [e.actor, e.time, e.rangeKm]), [[3, 110, 12500]])
  assert.deepEqual(events(result, 'impact-interception').map((e) => [e.time, e.threshold, e.killed]), [[115, 6000, true]])
  assert.deepEqual([result.pending.salvos, result.ships[2].stock, result.ships[2].recharges.map((r) => r.RechargeRemaining)], [1, [], [10]])
})

check('an independent ready launch waits for a detection before acquiring the target', () => {
  const example = attackExample('missile')
  Object.assign(example.sides.attacker.mounts[0].values, { count: 1, rounds: 1 })
  example.orders.attacker.readyOrdnance = true
  example.orders.attacker.mounts = [{ role: 0, seeker: true }]
  example.rolls = [1, 5000]
  const result = run(example)
  assert.equal(result.stopped, null)
  assert.deepEqual(events(result, 'launch-fired').map((e) => [e.time, e.path, e.targetId]), [[105, 'ready', 0]])
  assert.deepEqual(events(result, 'flight-target').map((e) => [e.time, e.method, e.targetId]), [[110, 1, 2]])
  assert.deepEqual([result.pending.salvos, result.ships[0].stock, events(result, 'defence-kill').length], [0, [], 1])
})

check('the same two incoming missiles face saved control 2 and a proposed unassignment without changing the saved fit', () => {
  const { sides, orders, range } = attackExample('missile')
  const fit = savedFit()
  fit.components[0].design.NumberOfShots = 1
  Object.assign(fit.ship, { Fuel: 1, CurrentShieldStrength: 0, CurrentCrew: 10, CurrentMaintSupplies: 0 })
  Object.assign(fit.shipClass, { ArmourWidth: 3, ArmourThickness: 2, NoArmour: 0, Commercial: 0 })
  Object.assign(fit.fleet, { Xcor: 10000, Ycor: 0 })
  const target = attackParticipant({ source: 'ship', basis: { fit }, edits: {}, mounts: [] })
  const scenario = attackScenario(scope, attackParticipant(sides.attacker), target, range)
  orders.target = { ...newAttackOrders().target, sensor: 200000, speed: 4000 }
  const offer = { ...scope, fleet: 21, ship: 2, changes: { slots: [{ weaponId: 40, number: 1, controlId: null, controlNumber: null }], controls: [] } }
  const pair = defencePair(scenario, orders, offer)
  assert.equal(pair.problem, null)
  const fire = (plan, rolls) => resolveAttack(plan.scenario, { ...plan.options, rolls })
  const saved = fire(pair.baseline, [5000, 5, 6, 3])
  const proposed = fire(pair.plan, [5, 6, 6, 6, 3])

  assert.deepEqual([saved.stopped, proposed.stopped], [null, null])
  assert.deepEqual(events(saved, 'defence-kill').map((event) => [event.actor, event.controlSlot]), [[2, 2]])
  assert.deepEqual(defensiveFire(saved), { shots: 1, misses: 0, decoys: 0, kills: 1, surplus: 0, warheads: 2, landed: 1 })
  assert.deepEqual(defensiveFire(proposed), { shots: 0, misses: 0, decoys: 0, kills: 0, surplus: 0, warheads: 4, landed: 1 })
  assert.deepEqual(pair.baseline.options.attacker, pair.plan.options.attacker)
  assert.deepEqual([fit.assignments[0].FCNum, fit.controls[0].TargetID, fit.recharges.length, orders.target.slots.length], [2, 77, 0, 0])
  for (const mismatch of [{ generation: 2 }, { RaceID: 10 }, { branchId: 'rewind' }, { fleet: 22 }, { ship: 3 }]) {
    assert.ok(!defencePair(scenario, orders, { ...offer, ...mismatch }).plan)
  }
  for (const changes of [{ edits: { damage: '1:1' }, mounts: [] }, { edits: {}, mounts: sides.target.mounts }]) {
    const altered = attackParticipant({ source: 'ship', basis: { fit }, ...changes })
    assert.ok(!defencePair({ ...scenario, target: altered }, orders, offer).plan)
  }
  for (const controlId of ['added', 'added-single']) {
    const changes = { slots: [{ weaponId: 40, number: 1, controlId, controlNumber: 1 }], controls: [] }
    assert.ok(!defencePair(scenario, orders, { ...offer, changes }).plan)
  }
  offer.changes = { slots: [], controls: [{ id: 50, number: 2, mode: 1 }] }
  const switched = defencePair(scenario, orders, offer)
  const control = switched.plan.options.target.controls[0]

  assert.deepEqual([control.FCNum, control.PointDefenceMode, control.PDFireConcentration, control.PointDefencePriority], [2, 1, 3, 2])
  assert.equal(switched.baseline.options.target.controls[0].PointDefenceMode, 3)
  offer.changes.controls[0].number = 1
  assert.ok(!defencePair(scenario, orders, offer).plan)
})

const installed = () => {
  const example = attackExample('direct')
  const attacker = example.sides.attacker
  attacker.source = 'ship'
  attacker.basis = { fit: savedFit() }
  attacker.mounts = []

  return example
}

check('a saved defence order on control two survives, but its old offensive target is never opened', () => {
  const example = installed()
  const { fit } = example.sides.attacker.basis
  const held = run(example)
  assert.equal(held.stopped, null)
  const control = held.ships[0].controls[0]
  assert.deepEqual([control.FCNum, control.OpenFire, control.TargetID, control.PointDefenceMode, control.PDFireConcentration, held.draws.length], [2, 0, 0, 3, 3, 0])
  example.orders.attacker.controls.push({ role: -1 })
  const result = run(example)
  assert.equal(result.stopped, null)
  assert.deepEqual(events(result, 'direct-fired').map((e) => [e.actor, e.targetId, e.controlSlot]), [[2, 3, 2]])
  assert.deepEqual(result.ships[1].damage, [{ column: 3, depth: 2 }])
  assert.deepEqual([fit.controls[0].TargetID, fit.controls[0].OpenFire, fit.recharges.length], [77, 1, 0])
  fit.ship.RaceID = 10
  assert.equal(prepare(example).plan, null)
  fit.ship.RaceID = 9
  fit.shipClass.GameID = 32
  assert.equal(prepare(example).plan, null)
})

check('a previously assigned batch retains both weapons and their saved firing order on a single control', () => {
  const example = installed()
  const { fit } = example.sides.attacker.basis
  Object.assign(fit.components[0], { mounted: 2, working: 2, NumComponent: 2 })
  fit.components[1].design.SpecialFunction = 6
  fit.assignments.unshift({ ...fit.assignments[0], WeaponNum: 2 })
  example.orders.attacker.controls.push({ role: -1 })
  example.rolls = [6000, 6000, 6000, 6000]
  const result = run(example)
  assert.equal(result.stopped, null)
  assert.deepEqual(events(result, 'direct-fired').map((e) => e.slot), [2, 1])
})

check('ships from the same saved fleet use opposing sensors and the assumed separation', () => {
  const example = installed()
  const target = example.sides.target
  target.source = 'ship'
  target.basis = { fit: savedFit() }
  target.basis.fit.ship.ShipID = 5
  target.edits.x = 0
  example.orders.target = newAttackOrders().target
  example.orders.target.sensor = 20000
  example.orders.bearing = 90
  const result = run(example)
  assert.equal(result.stopped, null)
  const [firer, victim] = result.ships
  assert.notEqual(firer.ship.RaceID, victim.ship.RaceID)
  assert.deepEqual([firer.fleet.Ycor, victim.fleet.Ycor, firer.contacts[victim.ship.RaceID].active], [0, 10000, 105])
})

check('an intact class requires confirmation and an explicit assignment before firing', () => {
  const example = installed()
  example.sides.attacker.source = 'own'
  const { fit } = example.sides.attacker.basis
  Object.assign(fit, { ship: null, fleet: null, runtime: null, controls: [], assignments: [], damage: null })
  for (const part of fit.components) part.working = null
  const orders = example.orders.attacker
  orders.confirmed = false
  assert.equal(prepare(example).plan, null)
  orders.confirmed = true
  orders.controls = [{}, { role: -1 }]
  assert.deepEqual(run(example).draws, [])
  orders.slots.push({ control: '50:2' })
  const result = run(example)
  assert.equal(result.stopped, null)
  assert.deepEqual(events(result, 'direct-fired').map((e) => [e.weapon, e.controlSlot]), [[40, 2]])
  assert.deepEqual(components(result.ships[0]), [[30, 1], [19, 2]])
  assert.deepEqual(fit.components.map((part) => part.working), [null, null])
})

check('class ordnance templates give no rounds, and selected stock is spent only once', () => {
  const example = installed()
  const { fit } = example.sides.attacker.basis
  example.sides.attacker.source = 'own'
  Object.assign(fit, { ship: null, fleet: null, runtime: null, controls: [], assignments: [], classLoadout: [{ MissileID: 7, Amount: 30 }] })
  fit.components = [{ ...fittedPart(4, 22, { Weapon: 1, HangarReloadOnly: 0, ComponentValue: 4, RateOfFire: 15 }), mounted: 2, working: null }, fittedPart(5, 25, { Resolution: 1, MaxSensorRange: 40000, ECCM: 0 })]
  fit.missiles = [{ MissileID: 7, Speed: 2000, Endurance: 15, Size: 4, WarheadStrength: 1, RadDamage: 1, LaserWarhead: 0, MultipleWarheads: 1, ShipDecoy: 0, SecondStageID: 0, NumSS: 0, GroundShots: 0, MaxDetonationRange: 0, ATG: 1, Lurker: 0, NumDecoys: 0, SensorRange: 0, ThermalStrength: 0, EMStrength: 0 }]
  const orders = example.orders.attacker
  orders.slots = [{ control: '5:1', missile: 7 }, { control: '5:1', missile: 7 }]
  orders.controls = [{ role: -1 }]
  assert.equal(prepare(example).plan, null)
  orders.stock = [{ amount: 0 }]
  assert.equal(run(example).pending.salvos, 0)
  orders.stock[0].amount = 1
  const result = run(example)
  assert.equal(result.stopped, null)
  assert.deepEqual([events(result, 'launch-fired').length, result.pending.salvos, result.ships[0].stock], [1, 1, []])
})

check('removing a mount moves the remaining order, without changing an earlier independent plan', () => {
  const example = attackExample('direct')
  const mounts = example.sides.attacker.mounts
  mounts.push({ ...mounts[0], key: 2 })
  example.orders.attacker.mounts = [{ role: 0 }, { role: -1, power: 7 }]
  const first = prepared(example)
  mounts.shift()
  example.orders = resetAttackMount(example.orders, 'attacker', 0, true)
  const second = run(example)
  assert.deepEqual(events(second, 'direct-fired').map((e) => [e.weapon, e.power]), [[-1, 7]])
  const original = resolveAttack(first.scenario, { ...first.options, rolls: example.rolls })
  assert.deepEqual(events(original, 'direct-fired').map((e) => [e.weapon, e.power]), [[-3, 7]])
})

check('a zero accuracy multiplier cannot fire at full strength and a fractional multiplier halves the threshold', () => {
  const example = attackExample('direct')
  example.orders.attacker.mounts = [{ accuracy: '0' }]
  assert.equal(prepare(example).plan, null)
  example.orders.attacker.mounts[0].accuracy = '0.5'
  example.rolls = [2500, 2501, 2]
  const result = run(example)
  assert.equal(result.stopped, null)
  assert.deepEqual(events(result, 'direct-fired').map((e) => e.chance), [2500])
  assert.deepEqual(result.ships[1].damage, [{ column: 2, depth: 2 }])
})

check('an assumed pair of size-four launchers gives an empty ship or class eight capacity and a real interceptor launch', () => {
  for (const source of ['ship', 'own']) {
    const example = attackExample('missile')
    example.sides.attacker.mounts[0].values.speed = 500
    const target = example.sides.target
    const fit = savedFit()
    fit.shipClass.MagazineCapacity = 0
    fit.controls = []
    fit.assignments = []
    if (source === 'own') Object.assign(fit, { ship: null, fleet: null, runtime: null })
    target.source = source
    target.basis = { fit }
    target.mounts = [{ key: 2, kind: source === 'ship' ? 'launcher' : 'box-launcher', payload: 'interceptor', values: { count: 2, rounds: 1, reload: 0, speed: 3000, endurance: 20, damage: 1, rangeKm: 60000, controlRangeKm: 30000 } }]
    example.orders.target.parts = []
    const result = run(example)
    assert.equal(result.stopped, null)
    assert.deepEqual([fit.shipClass.MagazineCapacity, result.ships[1].shipClass.MagazineCapacity], [0, 8])
    assert.deepEqual(events(result, 'launch-fired').filter((e) => e.path === 'amm').map((e) => [e.time, e.targetType, e.rangeKm]), [[110, 3, 7500]])
  }
})

check('an unreadable order cannot stand in for the saved defence even when the proposed order is complete', () => {
  const { sides, orders, range } = attackExample('missile')
  const fit = savedFit()
  fit.controls[0].PointDefenceMode = null
  fit.controls[0].TargetID = null
  Object.assign(fit.ship, { CurrentShieldStrength: 0, CurrentCrew: 10, CurrentMaintSupplies: 0 })
  Object.assign(fit.shipClass, { ArmourWidth: 3, ArmourThickness: 2, NoArmour: 0 })
  Object.assign(fit.fleet, { Xcor: 10000, Ycor: 0 })
  const defender = { source: 'ship', basis: { fit }, edits: {}, mounts: [] }
  const scenario = attackScenario(scope, attackParticipant(sides.attacker), attackParticipant(defender), range)
  orders.target = newAttackOrders().target
  orders.target.controls = [{ role: 2 }]
  const offer = { ...scope, fleet: 21, ship: 2, changes: { slots: [], controls: [{ id: 50, number: 2, mode: 1 }] } }
  const result = defencePair(scenario, orders, offer)
  assert.ok(result.problem)
  assert.ok(!result.plan && !result.baseline)
  const replacement = prepareAttackPlan(scenario, orders)
  assert.deepEqual(replacement.plan.options.target.controls.map((row) => [row.FCNum, row.PointDefenceMode, row.TargetID]), [[2, 2, 0]])
  fit.controls[0].PointDefenceMode = 0
  const withHold = defencePair(scenario, orders, offer)
  assert.equal(withHold.problem, null)
  assert.equal(withHold.baseline.options.target.controls[0].PointDefenceMode, 0)
  assert.equal(withHold.plan.options.target.controls[0].PointDefenceMode, 1)
})

check('broken escort links need replacement but spare controls and lost weapon copies require no order', () => {
  const example = attackExample('support')
  const fit = savedFit()
  const draft = example.sides.support
  draft.source = 'ship'
  draft.basis = { fit }
  draft.mounts = []
  const orders = newAttackOrders(true).support
  example.orders.support = orders
  fit.controls = []
  assert.equal(prepare(example).plan, null)
  fit.components[1].working = 2
  assert.equal(prepare(example).plan, null)
  orders.controls = [{}, { role: 2 }]
  const fixed = prepared(example).options.support[0].inputs
  assert.deepEqual(fixed.controls.map((row) => [row.FCNum, row.PointDefenceMode]), [[2, 2]])
  orders.controls = []
  fit.assignments[0].FCNum = 9
  assert.equal(prepare(example).plan, null)
  orders.slots = [{ control: '50:1' }]
  orders.controls = [{ role: 2 }]
  assert.deepEqual(prepared(example).options.support[0].inputs.assignments.map((row) => [row.WeaponID, row.FCNum]), [[40, 1]])
  orders.controls = []
  orders.slots = [{ control: '' }]
  assert.deepEqual(prepared(example).options.support[0].inputs.assignments, [])
  orders.slots = []
  fit.components[0].working = 0
  assert.deepEqual(prepared(example).options.support[0].inputs.controls, [])
  fit.components[0].working = 1
  fit.assignments = []
  assert.deepEqual(prepared(example).options.support[0].inputs.assignments, [])
})

check('an unknown launcher selection needs a known replacement or explicit empty selection, unlike a missing assignment', () => {
  const example = installed()
  const { fit } = example.sides.attacker.basis
  fit.components = [fittedPart(4, 22, { Weapon: 1, HangarReloadOnly: 0, ComponentValue: 4, RateOfFire: 15 }), fittedPart(5, 25, { Resolution: 1, MaxSensorRange: 40000, ECCM: 0 })]
  fit.controls = [{ FCTypeID: 5, FCNum: 1, PointDefenceMode: 0, FiredThisPhase: 0 }]
  fit.assignments = [{ WeaponID: 4, WeaponNum: 1, FCTypeID: 5, FCNum: 1 }]
  fit.chosen = [{ WeaponID: 4, WeaponNum: 1, MissileID: null }]
  example.orders.attacker.controls = [{ role: -1 }]
  assert.equal(prepare(example).plan, null)
  example.orders.attacker.slots = [{ missile: 0 }]
  assert.deepEqual(prepared(example).options.attacker.chosen, [])
  example.orders.attacker.slots = []
  fit.chosen[0].MissileID = 0
  assert.deepEqual(prepared(example).options.attacker.chosen, [])
  fit.chosen[0].MissileID = 900
  assert.equal(prepare(example).plan, null)
  fit.chosen = []
  assert.deepEqual(prepared(example).options.attacker.chosen, [])
})

check('two simultaneous salvos spend the last local decoy once and never borrow the escort stock', () => {
  const example = attackExample('support')
  const decoy = { kind: 'decoy', payload: 'ship-decoy', values: { count: 2, rounds: 1, reload: 0, speed: 0, endurance: 0, damage: 10000, rangeKm: 0 } }
  example.sides.target.mounts = [decoy]
  example.sides.support.mounts = [structuredClone(decoy)]
  example.orders.target.decoyThreshold = 4
  example.rolls = [5, 6, 0.6, 5, 6, 0.5, 3]
  const result = run(example)
  assert.equal(result.stopped, null)
  assert.deepEqual(events(result, 'launch-decoy-demand').map((e) => [e.actor, e.total, e.demand]), [[2, 8, 2]])
  assert.deepEqual(events(result, 'launch-decoy').map((e) => [e.time, e.actor, e.slot]), [[110, 2, 1]])
  assert.deepEqual(result.ships.slice(1).map((ship) => [ship.stock.map((row) => row.Amount), ship.recharges.map((row) => row.RechargeRemaining)]), [[[], [15]], [[1], []]])
  assert.deepEqual(result.draws.filter((r) => r.tag === 'impact-diversion').map((r) => [r.tonnes, r.decoys, r.threshold]), [[10000, 10000, 0.5], [10000, 10000, 0.5]])
  assert.deepEqual(events(result, 'impact-salvo').map((e) => [e.diverted, e.landed]), [[1, 0], [0, 1]])
  assert.deepEqual(result.ships[1].damage, [{ column: 3, depth: 1 }, { column: 1, depth: 1 }])
})

check('decoy launchers add separate capacity without erasing the installed magazine', () => {
  const example = installed()
  const actor = example.sides.attacker
  Object.assign(actor.basis.fit.shipClass, { MagazineCapacity: 3, DecoyCapacity: 2 })
  actor.mounts = [{ key: 1, kind: 'decoy', payload: 'ship-decoy', values: { count: 3, rounds: 0, reload: 0, speed: 0, endurance: 0, damage: 20, rangeKm: 0 } }]
  const result = run(example)
  assert.equal(result.stopped, null)
  const hull = result.ships[0].shipClass
  assert.deepEqual([hull.MagazineCapacity, hull.DecoyCapacity], [3, 14])
})

check('a schedule over one hour or an incomplete mount correction cannot become a runnable attack', () => {
  const example = attackExample('direct')
  example.orders.steps = 721
  assert.equal(prepare(example).plan, null)
  example.orders.steps = 61
  example.orders.seconds = 60
  assert.equal(prepare(example).plan, null)
  example.orders.steps = 60
  example.orders.attacker.mounts.push({ power: '' })
  assert.equal(prepare(example).plan, null)
  example.orders.attacker.mounts[0].power = 0
  assert.equal(run({ ...example, orders: { ...example.orders, steps: 1 } }).stopped, null)
})

console.log(`${passed} of ${total} attack plan checks passed`)
