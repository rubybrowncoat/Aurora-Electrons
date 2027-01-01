import { replayArmour } from '../src/renderer/utilities/armour-replay'
import { armourSalvoRun, armourSampleRun } from '../src/renderer/utilities/armour-samples'
import { applyHit, tickAcid } from '../src/renderer/utilities/attack-hull'
import { recover } from '../src/renderer/utilities/attack-recovery'
import { attackContext } from '../src/renderer/utilities/attack-state'
import assert from './lib/bounded-assert'

let passed = 0
let total = 0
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

const laser = { SDComponentID: 21, ComponentTypeID: 15, IgnoreShields: 0, IgnoreArmour: 0, ElectronicOnly: 0, ArmourRetardation: 0, SpecialFunction: 0 }
const acid = { ...laser, SpecialFunction: 5 }
const meson = { ...laser, ComponentTypeID: 34, IgnoreShields: 1, ArmourRetardation: 0.5 }
const microwave = { ...laser, ComponentTypeID: 44, IgnoreArmour: 1, ElectronicOnly: 1 }
const particle = { ...laser, ComponentTypeID: 30 }
const round = { MissileID: 22, LaserWarhead: 0 }
const fixture = (rolls = [], shields = 0, thickness = 3, size = 200) => {
  const design = { SDComponentID: 30, ComponentTypeID: 10, ElectronicCTD: 0, HTK: 20, Size: 1, Cost: 2, Crew: 0, ExplosionChance: 0 }
  const a = {
    id: 2,
    ship: { ShipID: 2, ShipName: 'Hector', GameID: 1, RaceID: 2, Destroyed: 0, CurrentShieldStrength: shields, ShieldsActive: 0, GradePoints: 7, CurrentMaintSupplies: 0 },
    shipClass: { Size: size, ArmourWidth: 2, ArmourThickness: thickness, NoArmour: 0, Commercial: 0, MaxDACRoll: 1, ESMaxDACRoll: 1 },
    components: [{ id: 30, design, mounted: 1, working: 1, NumComponent: 1, ChanceToHit: 1, ElectronicCTH: 1 }],
    damage: [],
    acid: [],
    losses: [],
    lossFlags: new Set(),
  }
  const ctx = attackContext({ ships: [a], now: 100, rolls })
  const hit = (damage, weapon = laser, extra = {}) => applyHit(ctx, a, { actor: 1, targetId: a.id, count: 1, damage, weapon, ...extra })
  const tick = (now) => {
    ctx.now = now
    tickAcid(ctx, a)
  }

  return { ctx, a, hit, tick }
}

// A chart pick, acceptance and a failed partial HTK test (or electronic resistance).
const resist = [1, 100, 100]

check('exact shield stop regardless of power switch', () => {
  const { a, hit, ctx } = fixture([], 4.2)
  a.damage = null
  const result = hit(4.2, acid)
  assert.deepEqual([result.outcome, result.shieldSpent, result.inward, a.ship.CurrentShieldStrength, a.ship.GradePoints, a.acid, ctx.draws.length], ['shield', 4.2, 0, 0, 7, [], 0])
})

check('fractional hits do not pool and an empty pattern consumes its column', () => {
  const { a, hit, ctx } = fixture([2, 1], 0.75)
  const first = hit(1.5)
  const second = hit(1.5)
  assert.deepEqual([first.column, first.peakColumn, first.outcome, second.absorbed, a.damage, ctx.draws.length], [2, 0, 'armour', 1, [{ column: 1, depth: 1 }], 2])
})

check('decimal shield subtraction and commercial grade', () => {
  const { a, hit } = fixture([2], 1.1)
  a.shipClass.Commercial = 1
  const result = hit(4.1)
  assert.deepEqual([result.absorbed, result.grade, a.ship.GradePoints], [3, 0.15, 7.15])
})

check('laser across a hole and a fresh column matches a manually landed hit', () => {
  const { a, hit } = fixture([1, ...resist], 0, 2)
  a.damage.push({ column: 1, depth: 2 })
  const manual = replayArmour({ target: { width: 2, thickness: 2, sizeHS: 200, noArmour: false, shields: 0, damage: a.damage }, shots: [{ family: 'laser', damage: 4, column: 1 }] })
  const result = hit(4)
  assert.deepEqual([result.peakColumn, result.newBreaches, result.inward, result.destroyed], [2, 1, 2, false])
  assert.deepEqual(a.damage.map((row) => row.depth), manual.final.depths)
})

check('conventional wrap breaches twice without penetration and ignores radiation', () => {
  const { a, hit } = fixture([2], 0, 2)
  const result = hit(4, null, { missile: round, radiation: 8 })
  assert.deepEqual([result.outcome, result.newBreaches, result.inward, a.damage], ['armour', 2, 0, [{ column: 2, depth: 2 }, { column: 1, depth: 2 }]])
})

check('asymmetric five-point pattern revisits a damaged column', () => {
  const { hit } = fixture([2, ...resist], 0, 2)
  const result = hit(5, null, { ram: 1 })
  assert.deepEqual([result.peakColumn, result.newBreaches, result.absorbed, result.inward], [2, 2, 4, 1])
})

check('positive laser warhead uses laser spread', () => {
  const { a, hit } = fixture([2])
  hit(4, null, { missile: { ...round, LaserWarhead: 6 } })
  assert.deepEqual(a.damage, [{ column: 2, depth: 1 }, { column: 1, depth: 3 }])
})

for (const weapon of [particle, { ...laser, ComponentTypeID: 35 }]) {
  check(`spread two for type ${weapon.ComponentTypeID}`, () => {
    const { a, hit } = fixture([1])
    hit(3, weapon)
    assert.deepEqual(a.damage, [{ column: 1, depth: 1 }, { column: 2, depth: 2 }])
  })
}

check('lance puts all six on one column', () => {
  const { a, hit } = fixture([1, ...resist], 0, 2)
  const result = hit(6, { ...particle, SpecialFunction: 3 })
  assert.deepEqual([result.inward, a.damage], [4, [{ column: 1, depth: 2 }]])
})

check('intensity 50 succeeds on 49 and rounds up at equality before column selection', () => {
  const { hit, a } = fixture([49, 50, 2, 1, ...resist], 0, 8, 150)
  const result = hit(7.5)
  assert.deepEqual([result.absorbed, result.penetration, result.intensityBonus, result.inward, result.column, a.ship.GradePoints], [7, 0, 2, 2, 1, 12])
})

check('intensity equality fails with no bonus dice', () => {
  const { hit, ctx } = fixture([50, 2], 0, 8, 150)
  const result = hit(7.5)
  assert.deepEqual([result.inward, result.column, ctx.draws.length], [0, 2, 2])
})

check('integral fifth still draws rounding and d1', () => {
  const { hit, ctx } = fixture([1, 100, 1, 2, ...resist], 0, 8, 100)
  assert.deepEqual([hit(5).intensityBonus, ctx.draws.length], [1, 7])
})

check('zero-sided bonus consumes no draw', () => {
  const { hit, ctx } = fixture([1, 21, 2], 0, 2, 20)
  const result = hit(1)
  assert.deepEqual([result.inward, result.column, ctx.draws.length], [0, 2, 3])
})

check('meson 249 passes two layers and ignores live shields', () => {
  const { a, hit } = fixture([1, 249, ...resist], 8, 2)
  const result = hit(1, meson)
  assert.deepEqual([result.inward, result.absorbed, a.ship.CurrentShieldStrength, a.damage], [1, 0, 8, [{ column: 1, depth: 0 }]])
})

check('meson 250 stops, 500 opens a hole and the third hit skips retardation', () => {
  const { hit, ctx } = fixture([1, 250, 1, 500, 1, ...resist], 0, 2)
  const first = hit(1, meson)
  const second = hit(1, meson)
  const third = hit(1, meson)
  assert.deepEqual([first.absorbed, second.newBreaches, second.inward, third.inward, ctx.draws.length], [1, 1, 0, 1, 8])
})

check('meson turret with zero retardation strips a cell without a roll', () => {
  const { hit, ctx } = fixture([1], 4, 2)
  const result = hit(1, { ...meson, TurretWeaponID: 22, ArmourRetardation: 0 })
  assert.deepEqual([result.absorbed, result.shieldSpent, ctx.draws.length], [1, 0, 1])
})

check('electronic four against five shields bypasses armour and intensity', () => {
  const { a, hit, ctx } = fixture(resist, 5, 2, 10)
  a.damage = null
  const result = hit(4, microwave)
  assert.deepEqual([result.shieldSpent, result.bypass, result.electronic, result.inward, result.grade, ctx.draws.length], [5, 2, true, 2, 70 / 3, 3])
})

check('bio-electric four is fully absorbed by twelve shields', () => {
  const { a, hit } = fixture([], 12)
  const result = hit(4, { ...microwave, SpecialFunction: 4 })
  assert.deepEqual([result.outcome, result.shieldSpent, a.ship.GradePoints, a.ship.CurrentShieldStrength], ['shield', 12, 7, 0])
})

check('microwave turret without electronic flag spends four', () => {
  const { a, hit } = fixture([], 5)
  const result = hit(4, { ...microwave, TurretWeaponID: 22, ElectronicOnly: 0 })
  assert.deepEqual([result.outcome, result.electronic, a.ship.CurrentShieldStrength], ['shield', false, 1])
})

check('known no armour needs neither a grid nor an impact column', () => {
  const { a, hit } = fixture(resist)
  a.shipClass.NoArmour = 1
  a.damage = null
  const result = hit(1, acid)
  assert.deepEqual([result.bypass, result.column, a.acid[0].ArmourColumn], [1, null, 0])
})

check('collateral ignores both defences but not intensity', () => {
  const { hit, a } = fixture([50, ...resist], 8, 2, 40)
  const result = hit(2, null, { collateral: true })
  assert.deepEqual([result.inward, result.electronic, a.ship.CurrentShieldStrength, a.damage], [2, false, 8, []])
})

for (const [field, reason] of [['CurrentShieldStrength', 'shield-strength'], ['NoArmour', 'no-armour'], ['damage', 'armour-damage'], ['ArmourRetardation', 'armour-retardation']]) {
  check(`missing ${field} does not imply zero`, () => {
    const { a, hit } = fixture([1])
    const weapon = { ...laser }
    const owner = [a, a.ship, a.shipClass, weapon].find((item) => field in item)
    owner[field] = null
    assert.throws(() => hit(1, weapon), (error) => error.reason === reason)
  })
}

check('missing chart stops after the inward damage is known', () => {
  const { a, hit, ctx } = fixture([1], 0, 1)
  a.components = null
  assert.throws(() => hit(2), (error) => error.reason === 'unknown-damage-chart')
  assert.deepEqual([ctx.events.at(-1).inward, a.damage], [1, [{ column: 1, depth: 1 }]])
})

check('a killing hit does not queue acid', () => {
  const { a, hit, ctx } = fixture(Array(20).fill(1))
  a.controls = []
  a.assignments = []
  a.rules = { SpecialNPRID: 2 }
  a.shipClass.NoArmour = 1
  a.components[0].working = 0
  const result = hit(1, acid)
  const event = ctx.events.at(-1)
  assert.deepEqual([result.destroyed, result.outcome, a.acid, event.inward, event.electronic, event.destroyed], [true, 'destroyed', [], 1, false, true])
})

check('acid keeps the first tied peak before wrap', () => {
  const { a, hit } = fixture([2])
  hit(2, { ...acid, ComponentTypeID: 36 })
  assert.deepEqual([a.acid[0].ArmourColumn, a.acid[0].PointOfDamageTime], [2, 60])
})

check('penetrating acid keeps its peak with integer interval division', () => {
  const { a, hit } = fixture([2, ...resist], 0, 1, 300)
  const result = hit(11, acid)
  assert.deepEqual([result.inward, a.acid[0].ArmourColumn, a.acid[0].PointOfDamageTime], [9, 1, 10])
})

check('acid interval never falls below five seconds', () => {
  const { a, hit } = fixture([1], 0, 40, 1000)
  hit(30, acid)
  assert.equal(a.acid[0].PointOfDamageTime, 5)
})

check('empty acid pattern starts inside when one delayed point survives', () => {
  const { a, hit } = fixture([2], 0.9)
  hit(1.1, acid)
  assert.deepEqual([a.damage, a.acid[0].ArmourColumn, a.acid[0].RemainingDamage], [[], 0, 1])
})

check('zero acid counter does not undo partial shield loss or queue a burn', () => {
  const { a, hit } = fixture([2], 1.2)
  const result = hit(1.5, acid)
  assert.deepEqual([result.outcome, a.ship.CurrentShieldStrength, a.ship.GradePoints, a.acid], ['none', 0, 7.15, []])
})

check('early stop, opening burn and the last two inward ticks', () => {
  const { a, hit, tick, ctx } = fixture([2], 1.8, 3, 100)
  hit(4.2, acid)
  tick(139)
  assert.deepEqual([a.damage[0].depth, a.acid[0].RemainingDamage, a.acid[0].PointOfDamageTime, ctx.hits.length], [2, 3, 40, 0])
  tick(140)
  assert.deepEqual([a.damage[0].depth, a.acid[0].RemainingDamage, ctx.hits.shift().damage], [3, 2, 0])
  tick(180)
  assert.deepEqual([a.acid[0].ArmourColumn, a.acid[0].RemainingDamage, ctx.hits.shift().damage], [0, 1, 1])
  a.damage[0].depth = 1
  tick(220)
  assert.deepEqual([a.damage[0].depth, a.acid, ctx.hits.shift().damage], [1, [], 1])
})

check('intervening fire opens the acid column and a late phase consumes one point', () => {
  const { a, hit, tick, ctx } = fixture([2, 2], 1.8, 3, 100)
  hit(4.2, acid)
  ctx.now = 125
  hit(1)
  tick(225)
  tick(264)
  assert.deepEqual([a.acid[0].ArmourColumn, a.acid[0].LastDamageTime, a.acid[0].RemainingDamage, ctx.hits.map((record) => record.damage)], [0, 225, 2, [1]])
  tick(265)
  assert.equal(a.acid[0].RemainingDamage, 1)
})

check('first acid loss on an unrecorded column creates no attack record', () => {
  const { a, tick, ctx } = fixture()
  a.acid.push({ ArmourColumn: 1, RemainingDamage: 2, PointOfDamageTime: 5, LastDamageTime: 12.5 })
  tick(17.5)
  assert.deepEqual([a.damage, ctx.hits.length], [[{ column: 1, depth: 1 }], 0])
  tick(22.5)
  assert.deepEqual([a.damage[0].depth, ctx.hits[0].damage], [2, 0])
})

check('two inward burns share one intensity test and no shooter', () => {
  const { a, tick, ctx } = fixture([49, 40, 1, ...resist], 10, 2, 40)
  const burn = { ArmourColumn: 0, RemainingDamage: 1, PointOfDamageTime: 5, LastDamageTime: 95 }
  a.acid.push(burn, { ...burn, LastDamageTime: 99 }, { ...burn })
  tick(100)
  const record = ctx.hits[0]
  assert.deepEqual([ctx.hits.length, record.count, record.damage, record.actor, a.acid.map((row) => row.LastDamageTime)], [1, 1, 2, 0, [99]])
  const result = applyHit(ctx, a, record)
  assert.deepEqual([result.bypass, result.intensityBonus, result.inward, a.ship.CurrentShieldStrength, a.ship.GradePoints], [2, 1, 3, 10, 12])
})

check('cross-engine reconciliation: wrap, repeated column, meson, shield stops, recharge, microwave and missing intensity', () => {
  const runDone = (run) => {
    while (run.running) run.advance()
    return run.outcome().result
  }

  // 1. Wrap (width 3, column 3 conventional 4 -> wraps onto column 1).
  const wrapTarget = { width: 3, thickness: 2, sizeHS: 200, noArmour: false, shields: 0, damage: [] }
  const wrapManual = replayArmour({ target: wrapTarget, shots: [{ family: 'conventional', damage: 4, column: 3 }] })
  const wrapAtk = fixture([3], 0, 2, 200)
  wrapAtk.a.shipClass.ArmourWidth = 3
  const wrapHit = wrapAtk.hit(4, null, { missile: round })

  const depthsOf = (ship, width) => Array.from({ length: width }, (_, index) => ship.damage.find((row) => row.column === index + 1)?.depth || 0)

  assert.deepEqual(depthsOf(wrapAtk.a, 3), wrapManual.final.depths)
  assert.deepEqual([wrapHit.newBreaches, wrapHit.penetration], [wrapManual.rows[0].newBreaches, wrapManual.rows[0].penetration])
  assert.deepEqual([wrapManual.final.depths, wrapHit.inward], [[2, 1, 1], 0])

  // 2. Repeated column within one hit (width 2, 5-point conventional on column 2).
  const repManual = replayArmour({ target: { width: 2, thickness: 2, sizeHS: 200, noArmour: false, shields: 0, damage: [] }, shots: [{ family: 'conventional', damage: 5, column: 2 }] })
  const repAtk = fixture([2, ...resist], 0, 2, 200)
  const repHit = repAtk.hit(5, null, { missile: round })
  const repSample = runDone(armourSampleRun({ a: { target: { width: 2, thickness: 2, sizeHS: 200, noArmour: false, shields: 0, damage: [] }, shots: [{ family: 'conventional', damage: 5, retardation: null }], provenance: { kind: 'Manual' } }, count: 20, seed: 1 })).a

  assert.deepEqual([repHit.penetration, repHit.newBreaches, depthsOf(repAtk.a, 2)], [repManual.rows[0].penetration, repManual.rows[0].newBreaches, repManual.final.depths])
  assert.deepEqual([repSample.mean, repSample.breach.value, repSample.electronicBypass], [1, 1, 0])

  // 3. Meson rolls (ignores shields; pass, block, breached hole without roll).
  const mesonTarget = { width: 1, thickness: 2, sizeHS: 200, noArmour: false, shields: 5, damage: [] }
  const mesonManual = replayArmour({ target: mesonTarget, shots: [{ family: 'meson', damage: 1, column: 1, retardation: 0.5, retardationRolls: [249] }, { family: 'meson', damage: 1, column: 1, retardation: 0.5, retardationRolls: [250] }, { family: 'meson', damage: 1, column: 1, retardation: 0.5, retardationRolls: [500] }, { family: 'meson', damage: 1, column: 1, retardation: 0.5, retardationRolls: [] }] })
  const mesonAtk = fixture([1, 249, ...resist, 1, 250, 1, 500, 1, ...resist], 5, 2, 200)
  mesonAtk.a.shipClass.ArmourWidth = 1
  const mHits = [mesonAtk.hit(1, meson), mesonAtk.hit(1, meson), mesonAtk.hit(1, meson), mesonAtk.hit(1, meson)]

  assert.deepEqual(mHits.map((r) => [r.absorbed, r.penetration, r.newBreaches]), mesonManual.rows.map((r) => [r.absorbed, r.penetration, r.newBreaches]))
  assert.equal(mesonAtk.a.ship.CurrentShieldStrength, mesonManual.final.shields)

  // 4. Shield stops & matching recharge between salvos (attack-recovery recharge vs armourSalvoRun).
  const gen = { SDComponentID: 99, ComponentTypeID: 12, ComponentValue: 1, RechargeRate: 10, ElectronicCTD: 0, HTK: 5, Size: 1, Cost: 1, Crew: 0, ExplosionChance: 0 }
  const rAtk = fixture([1, 1, 1, ...resist], 1, 2, 200)
  rAtk.a.shipClass.ArmourWidth = 1
  rAtk.a.ship.ShieldsActive = 1
  rAtk.a.ship.MaintenanceState = 0
  rAtk.a.ship.OverhaulFactor = 1
  rAtk.a.ship.MothershipID = 0
  rAtk.a.components.push({ id: 99, design: gen, mounted: 1, working: 1, NumComponent: 1, ChanceToHit: 1, ElectronicCTH: 1 })
  const rFirst = rAtk.hit(2)
  recover(rAtk.ctx, rAtk.a, 4, 'components')
  const rSecond = rAtk.hit(1.4)
  recover(rAtk.ctx, rAtk.a, 100, 'components')
  const rThird = rAtk.hit(2)
  const rSalvo = runDone(armourSalvoRun({ width: 1, minLayers: 2, maxLayers: 2, shields: 1, recharge: 0.1, groups: [{ family: 'conventional', damage: 2, hits: 1, retardation: null, delay: 0 }, { family: 'conventional', damage: 1.4, hits: 1, retardation: null, delay: 4 }, { family: 'conventional', damage: 2, hits: 1, retardation: null, delay: 100 }], count: 5, seed: 2 })).rows[0]

  assert.deepEqual([rFirst.penetration + rSecond.penetration + rThird.penetration, rFirst.shieldSpent, rAtk.a.ship.CurrentShieldStrength], [rSalvo.mean, 1, 0])
  assert.equal(rSalvo.bypass, 0)

  // 5. Microwave electronic bypass (3x shield drain, fractional floor, 0 breaches, 0 grid penetration).
  const hpmTarget = { width: 1, thickness: 2, sizeHS: 10, noArmour: false, shields: 5, damage: [] }
  const hpmManual = replayArmour({ target: hpmTarget, shots: [{ family: 'hpm', damage: 4, column: null }] })
  const hpmAtk = fixture(resist, 5, 2, 10)
  hpmAtk.a.shipClass.ArmourWidth = 1
  const hpmHit = hpmAtk.hit(4, microwave)
  const hpmSample = runDone(armourSampleRun({ a: { target: hpmTarget, shots: [{ family: 'hpm', damage: 4, retardation: null }], provenance: { kind: 'Manual' } }, count: 10, seed: 1 })).a

  assert.deepEqual([hpmHit.shieldSpent, hpmHit.bypass, hpmHit.electronic, hpmHit.penetration, hpmHit.newBreaches], [hpmManual.rows[0].shieldSpent, hpmManual.rows[0].bypass, true, 0, 0])
  assert.deepEqual([hpmSample.mean, hpmSample.bypass, hpmSample.electronicBypass, hpmSample.breach.events, hpmSample.penetration.events], [0, 2, 2, 0, 0])

  // 6. Missing intensity & hull-stop boundary without component losses.
  const noSizeManual = replayArmour({ target: { width: 1, thickness: 2, sizeHS: null, noArmour: false, shields: 0, damage: [] }, shots: [{ family: 'laser', damage: 4, column: 1 }] })
  assert.deepEqual([noSizeManual.rows[0].penetration, noSizeManual.rows[0].intensityBonus, noSizeManual.rows[0].inward], [2, null, null])
  const noSizeAtk = fixture([1], 0, 2, null)
  noSizeAtk.a.shipClass.ArmourWidth = 1
  assert.throws(() => noSizeAtk.hit(4), (error) => error.reason === 'ship-size')
  const noChartAtk = fixture([1], 0, 1, 200)
  noChartAtk.a.shipClass.ArmourWidth = 1
  noChartAtk.a.components = null
  assert.throws(() => noChartAtk.hit(2), (error) => error.reason === 'unknown-damage-chart')
  assert.deepEqual([noChartAtk.a.losses, noChartAtk.a.damage, noChartAtk.ctx.events.at(-1).inward], [[], [{ column: 1, depth: 1 }], 1])
})

console.log(`${passed} of ${total} attack hull checks passed`)
