import { attackDraws } from '../src/renderer/utilities/attack-draws'
import { deploy } from '../src/renderer/utilities/attack-flight'
import { attackInputFile, attackParticipant, attackScenario } from '../src/renderer/utilities/attack-scenario'
import { attackContext } from '../src/renderer/utilities/attack-state'
import { runAttackTrials } from '../src/renderer/utilities/attack-trials'
import assert from './lib/bounded-assert'

let passed = 0
let total = 0
const check = (label, run) => {
  total++
  try {
    run()
    passed++
  } catch (error) {
    process.exitCode = 1
    console.error(`FAIL ${label}`, error)
  }
}

const scope = { GameID: 1, RaceID: 1, GameTime: 100 }
const side = (x, mounts, edits = {}) => attackParticipant({ source: 'manual', edits: { armour: 'grid', width: 100, thickness: 12, sizeHS: 200, shields: 0, crew: 10, msp: 0, damage: '0', vx: 0, vy: 0, x, y: 0, ...edits }, mounts })
const actor = (id) => ({
  equipmentComplete: true,
  components: [],
  officers: [],
  formations: [],
  technologies: [],
  towHS: 0,
  orders: [],
  ship: { ShipID: id, RaceID: id, FleetID: id, MothershipID: 0, TractorParentShipID: 0, Destroyed: 0, FireDelay: 0, SensorDelay: 0, SyncFire: 0, ShieldsActive: 0, AutomatedDamageControl: 0, MaintenanceState: 0, OverhaulFactor: 1, GradePoints: 100, CrewMorale: 1, Fuel: 30 },
  shipClass: { Crew: 10, Commercial: 0, ClassCrossSection: 200, PDProtectionPriority: 1 },
  fleet: { FleetID: id, Speed: 0 },
  rules: { NoOverhauls: 1, SpecialNPRID: 0, NPR: 0 },
})
const gun = (kind, shots) => ({ kind, values: { damage: 2, count: 1, shots, rangeKm: 20000, tracking: 2000, controlRangeKm: 20000, powerDeficit: 0 } })
const plan = ({ guns = [gun('particle', 2)], x = 10000, edits, ciws = false } = {}) => {
  const attacker = side(0, guns)
  const target = side(x, ciws ? [{ kind: 'ciws', values: { count: 1, shots: 1, tracking: 2000 } }] : [], edits)
  const scenario = JSON.parse(attackInputFile(attackScenario(scope, attacker, target, '')))
  const options = { attacker: actor(1), target: actor(2), increments: [{ seconds: 5 }] }
  options.attacker.mounts = guns.map(() => ({ weapon: { PowerRequirement: 3, RechargeRate: 3, WeaponToHitModifier: 1 }, control: { ECCM: 0 }, order: { TargetType: 1, TargetID: 2, OpenFire: 1 } }))
  if (ciws) options.target.mounts = [{ weapon: { ECCM: 0 } }]

  return { scenario, options, assumptions: [] }
}
const incoming = (a) => {
  const design = { MissileID: 19, Size: 4, Speed: 2000, Endurance: 15, MaxRange: 30000, MaxDetonationRange: 0, WarheadStrength: 4, RadDamage: 4, MultipleWarheads: 2, NumDecoys: 0, ShipDecoy: 0, SecondStageID: 0, NumSS: 0, GroundShots: 0, LaserWarhead: 0, ATG: 1, Retargeting: 0, Lurker: 0, MissileECM: 0, ECCM: 0, SensorRange: 0, SensorStrength: 0, ThermalStrength: 0, EMStrength: 0 }
  a.options.salvos = [{ id: 8, origin: 1, raceId: 1, systemId: 1, x: 0, y: 0, lastX: 0, lastY: 0, speed: 2000, endurance: 15, design, targetType: 1, targetId: 2, method: 1, detonation: 0, modifier: 1, contacts: {}, rounds: [{ id: 5, decoys: 0 }, { id: 6, decoys: 0 }] }]
  a.options.target.contacts = { 1: { active: 100 } }
  a.options.target.modifiers = { effectiveSpeed: 4000 }

  return a
}
const chart = (a, working) => {
  a.options.target.shipClass.MaxDACRoll = 1
  a.options.target.components = [{ id: 61, mounted: 1, working, NumComponent: 1, ChanceToHit: 1, ElectronicCTH: 1, design: { SDComponentID: 61, ComponentTypeID: 31, ComponentValue: 1, HTK: 1, Crew: 4, Cost: 5, ExplosionChance: 0, Weapon: 0, ElectronicCTD: 100 } }]

  return a
}
const run = (a, extra = {}, hooks) => runAttackTrials({ a, b: null, seed: 56, count: 1, rolls: null, ...extra }, hooks)
const metric = (side, id) => side.rows.find((row) => row.id === id)
const figures = (side, id) => {
  const { numerator, denominator, value } = metric(side, id)

  return [numerator, denominator, value]
}
const rollsFor = (side, tag) => side.replay.draws.filter((d) => d.tag === tag).map((d) => d.value)

check('one hit from two shots at half control range is not two trial outcomes', () => {
  const result = run(plan(), { rolls: [5000, 5001, 3] })
  assert.deepEqual(figures(result.a, 'shots'), [1, 2, 0.5])
  assert.deepEqual(figures(result.a, 'penetration'), [0, 1, 0])
  assert.deepEqual(figures(result.a, 'salvos'), [0, 0, null])
  assert.deepEqual(result.a.replay.ships[1].damage, [{ column: 3, depth: 2 }])
  assert.equal(metric(result.a, 'shots').low, null)
})

check('a defended two-round salvo has one delivery and only the surviving warheads roll', () => {
  const result = run(incoming(plan({ guns: [], ciws: true })), { rolls: [5000, 5, 6, 3] })
  assert.deepEqual(figures(result.a, 'warheads'), [1, 2, 0.5])
  assert.deepEqual(figures(result.a, 'salvos'), [1, 1, 1])
  assert.deepEqual(figures(result.a, 'shots'), [0, 0, null])
})

check('a stopped roll is neither a failed shot nor a trial without destruction', () => {
  for (const [rolls, reason] of [[[1], 'missing-roll'], [[0], 'invalid-roll']]) {
    const result = run(plan(), { rolls })
    assert.deepEqual([result.completed, result.incomplete, result.reason], [0, true, reason])
    assert.deepEqual(figures(result.a, 'destruction'), [0, 0, null])
    assert.deepEqual(figures(result.a, 'shots'), [0, 0, null])
  }
})

check('a penetrating shot costs one component, not the ship', () => {
  const a = chart(plan({ guns: [gun('particle', 1)], edits: { thickness: 1 } }), 1)
  const result = run(a, { rolls: [1, 1, 1, 100, 5] })
  for (const id of ['penetration', 'inward', 'loss', 'losses']) assert.deepEqual(figures(result.a, id), [1, 1, 1], id)
  assert.deepEqual(figures(result.a, 'destruction'), [0, 1, 0])
  assert.equal(result.a.replay.ships[1].components[0].working, 0)
  assert.equal(a.options.target.components[0].working, 1)
})

check('two registered hits on an unarmoured ship still count when the first destroys it', () => {
  const a = chart(plan({ edits: { armour: 'none' } }), 0)
  const result = run(a, { rolls: [1, 1, ...Array(20).fill(1), 25] })
  assert.deepEqual(figures(result.a, 'shots'), [2, 2, 1])
  assert.deepEqual(figures(result.a, 'destruction'), [1, 1, 1])
  assert.deepEqual(figures(result.a, 'penetration'), [0, 1, 0])
  assert.deepEqual(figures(result.a, 'inward'), [1, 1, 1])
  assert.equal(result.a.replay.ships[1].pod.crew, 5)
})

check('four guaranteed bursts give four independent exposures for the lower Wilson bound, not twelve', () => {
  const result = run(plan({ x: 0, guns: [gun('particle', 3)] }), { count: 4 })
  const shot = metric(result.a, 'shots')
  assert.deepEqual([shot.numerator, shot.denominator, shot.high], [12, 12, 1])
  assert.ok(Math.abs(shot.low - 0.5101091635454027) < 1e-12)
  assert.ok(Math.abs(metric(result.a, 'destruction').high - 0.4898908364545973) < 1e-12)
})

check('identical pairs have zero changes, with no rate asserted for unexposed salvos', () => {
  const a = plan()
  const result = run(a, { count: 16, b: structuredClone(a) })
  assert.deepEqual([result.completed, result.incomplete], [16, false])
  for (const row of result.differences) assert.equal(row.value, 0, row.id)
  assert.equal(result.differences.find((row) => row.id === 'salvos').denominator, 0)
  assert.deepEqual(figures(result.b, 'salvos'), [0, 0, null])
  assert.equal(metric(result.a, 'shots').denominator, 32)
  assert.deepEqual(result.a.replay.draws, result.b.replay.draws)
  assert.deepEqual(rollsFor(result.a, 'direct-shot'), rollsFor(run(a).a, 'direct-shot'))
  assert.notDeepEqual(rollsFor(result.a, 'direct-shot'), rollsFor(run(a, { seed: 57 }).a, 'direct-shot'))
})

check('B minus A counts a certain kill only on B and no change in registered hits', () => {
  const b = chart(plan({ x: 0, edits: { armour: 'none' } }), 0)
  const result = run(plan({ x: 0 }), { count: 4, b })
  const changes = { rows: result.differences }
  assert.deepEqual(figures(changes, 'destruction'), [4, 4, 1])
  assert.deepEqual(figures(changes, 'shots'), [0, 4, 0])
})

check('an extra CIWS draw leaves the second missile and later direct fire paired', () => {
  const result = run(incoming(plan()), { b: incoming(plan({ ciws: true })) })
  assert.equal(result.completed, 1)
  assert.equal(rollsFor(result.a, 'defence-ciws-shot').length, 0)
  assert.equal(rollsFor(result.b, 'defence-ciws-shot').length, 1)
  assert.equal(rollsFor(result.b, 'direct-shot').length, 2)
  assert.deepEqual(rollsFor(result.b, 'direct-shot'), rollsFor(result.a, 'direct-shot'))
  assert.equal(rollsFor(result.a, 'impact-strike').length, 4)
  assert.deepEqual(rollsFor(result.b, 'impact-strike').slice(-2), rollsFor(result.a, 'impact-strike').slice(-2))
})

check('an earlier unrelated mount changes neither the later shots nor their impact columns', () => {
  const a = plan({ x: 0 })
  const b = plan({ x: 0, guns: [gun('lance', 1), gun('particle', 2)] })
  const result = run(a, { b })
  for (const tag of ['direct-shot', 'hull-column']) {
    assert.equal(rollsFor(result.b, tag).length, 3)
    assert.deepEqual(rollsFor(result.b, tag).slice(1), rollsFor(result.a, tag))
  }
})

check('same-tick synthetic salvos have separate streams despite unrelated launches renumbering both', () => {
  const stream = attackDraws(plan(), 1234)
  const volley = (extra) => {
    const ctx = attackContext({ now: 105, draw: stream(0) })
    const launch = (id) => ctx.newSalvo({ origin: 1, targetType: 1, targetId: 2, design: { MissileID: id, NumDecoys: 0 } }, 2)
    if (extra) launch(50)
    return [launch(20), launch(20)].map((s) => s.rounds.map((r) => ctx.unit('impact-diversion', { actor: 1, salvo: s.id, targetId: 2, design: 20, missile: r.id, warhead: 1 })))
  }
  const result = volley(false)
  assert.equal(new Set(result.flat()).size, 4)
  assert.deepEqual(volley(true), result)
})

check('losing an earlier carrier salvo or round leaves the surviving second stage on its own draws', () => {
  const stream = attackDraws(plan(), 1234)
  const release = (loss) => {
    const ctx = attackContext({ now: 105, draw: stream(0) })
    const stage = { MissileID: 31, Speed: 2000, Endurance: 10, NumDecoys: 0 }
    const launch = () => ctx.newSalvo({ origin: 1, targetType: 1, targetId: 2, control: { FCTypeID: 10, FCNum: 1 }, design: { MissileID: 30, NumDecoys: 0, SecondStageID: 31, NumSS: 2 }, designs: [stage] }, 2)
    const first = launch()
    const second = launch()
    if (loss === 'salvo') ctx.removeSalvo(first, 'intercepted')
    else deploy(ctx, first)
    if (loss === 'round') second.rounds.shift()
    const child = deploy(ctx, second)

    return child.rounds.map((r) => ctx.unit('impact-diversion', { actor: 1, salvo: child.id, targetId: 2, design: 31, missile: r.id, warhead: 1 }))
  }
  const both = release(null)
  assert.equal(new Set(both).size, 4)
  assert.deepEqual(release('salvo'), both)
  assert.deepEqual(release('round'), both.slice(2))
})

check('a target mount lost on maintenance counts once without an internal hit', () => {
  const a = plan({ guns: [] })
  const armed = plan({ guns: [gun('particle', 1)] })
  a.scenario.target.mounts = armed.scenario.attacker.mounts
  a.options.target.mounts = armed.options.attacker.mounts
  a.options.target.mounts[0].order.TargetID = 1
  a.options.target.mounts[0].weapon.Cost = 5
  a.options.target.rules.NoOverhauls = 0
  const result = run(a, { rolls: [5] })
  assert.equal(result.a.replay.ships[1].components[0].working, 0)
  assert.deepEqual(figures(result.a, 'loss'), [1, 1, 1])
  assert.deepEqual(figures(result.a, 'losses'), [1, 1, 1])
  assert.deepEqual(figures(result.a, 'inward'), [0, 1, 0])
})

check('a single exposed strike encounter cannot support a paired interval even with multiple warheads', () => {
  const a = incoming(plan({ guns: [], ciws: true }))
  const b = incoming(plan({ guns: [] }))
  for (const p of [a, b]) {
    p.options.salvos[0].rounds.pop()
    p.options.target.modifiers.effectiveSpeed = 400
  }
  // With a 50% CIWS shot, three encounters can leave just one of the three missiles to roll both warheads.
  let sparse = 0
  let varying = 0
  for (let seed = 0; seed < 32; seed++) {
    const result = run(a, { b, seed, count: 3 })
    const left = metric(result.a, 'warheads')
    const right = metric(result.b, 'warheads')
    const delta = result.differences.find((row) => row.id === 'warheads')
    assert.equal(right.denominator, 6)
    if (left.denominator === 2) {
      sparse++
      assert.equal(delta.denominator, 3)
      assert.ok(Number.isFinite(delta.value))
      assert.deepEqual([delta.low, delta.high], [null, null])
    } else if (left.denominator === 4 && delta.value !== 0) {
      varying++
      assert.ok(delta.low < delta.value && delta.high > delta.value)
    }
  }
  assert.ok(sparse > 0 && varying > 0)
})

check('a missile still in flight or an outstanding burn excludes both sides of the pair', () => {
  const b = incoming(plan({ guns: [] }))
  b.options.salvos[0].speed = 1000
  const first = run(plan(), { b, count: 10 })
  assert.deepEqual([first.reason, first.completed, first.b.replay.pending.salvos], ['pending', 0, 1])
  assert.deepEqual(figures(first.a, 'shots'), [0, 0, null])
  const a = plan()
  a.options.target.acid = [{ ArmourColumn: 1, RemainingDamage: 1, PointOfDamageTime: 60, LastDamageTime: 100 }]
  const next = run(a, { count: 10 })
  assert.deepEqual([next.reason, next.completed, next.a.replay.pending.burns], ['pending', 0, 1])
})

check('missing equipment information on one side prevents counting a pair', () => {
  const a = plan()
  a.options.target.equipmentComplete = false
  const result = run(a, { b: plan(), count: 3 })
  assert.deepEqual([result.completed, result.reason, result.b.replay.stopped], [0, 'unconfirmed-loadout', null])
  assert.deepEqual(figures(result.b, 'destruction'), [0, 0, null])
})

check('cancellation keeps only whole pairs and suppresses uncertainty for a censored run', () => {
  const progress = []
  const result = run(plan(), { b: plan(), count: 100000 }, { progress: (done, count) => progress.push([done, count]), cancelled: () => progress.length === 2 })
  assert.deepEqual(progress, [[1, 100000], [2, 100000]])
  assert.deepEqual([result.completed, result.reason, result.incomplete], [2, 'cancelled', true])
  assert.equal(metric(result.a, 'shots').denominator, 4)
  assert.equal(metric(result.b, 'shots').low, null)
})

check('an interruption inside a later encounter keeps both the first and the unfinished example', () => {
  let done = 0
  let polls = 0
  const result = run(plan(), { count: 3 }, { progress: (n) => { done = n }, cancelled: () => done === 1 && ++polls === 2 })
  assert.deepEqual([result.completed, result.a.replay.stopped, result.a.partial.stopped.reason], [1, null, 'cancelled'])
  assert.equal(metric(result.a, 'shots').denominator, 2)
})

check('oversized mount groups stop before allocation and do not imply a miss', () => {
  const a = plan()
  a.scenario.attacker.mounts[0].count = 30001
  const result = run(a)
  assert.deepEqual([result.reason, result.completed, result.a.replay.draws.length], ['work-limit', 0, 0])
})

check('invalid counts and mixing supplied rolls with samples or pairs are rejected before execution', () => {
  const a = plan()
  for (const count of [0, 1.5, 100001]) assert.throws(() => run(a, { count }), RangeError)
  assert.throws(() => run(a, { count: 2, rolls: [] }), RangeError)
  assert.throws(() => run(a, { b: a, rolls: [1] }), RangeError)
})

console.log(`${passed} of ${total} attack trial checks passed`)
