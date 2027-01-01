import { launchDecoys, launchInterceptors, launchOffence, launchReadyOrdnance } from '../src/renderer/utilities/attack-launch'
import { attackContext } from '../src/renderer/utilities/attack-state'
import assert from './lib/bounded-assert'

let total = 0
let passed = 0
const check = (name, run) => {
  total++
  try {
    run()
    passed++
  } catch (error) {
    console.error(name, error)
    process.exitCode = 1
  }
}

const part = (id, type, count, fields) => ({ id, working: count, mounted: count, design: { SDComponentID: id, ComponentTypeID: type, ...fields } })
const round = { MissileID: 31, Size: 4, NumDecoys: 2, MaxRange: 100000, Speed: 20000.9, Endurance: 5, ECCM: 0, ATG: 1, MaxDetonationRange: 0, SecondStageID: 0, ShipDecoy: 0, Lurker: 0 }
const ship = (id, x) => ({
  id,
  ship: { ShipID: id, RaceID: id, Destroyed: 0, MothershipID: 0, FireDelay: 0, SensorDelay: 0, SyncFire: 0, CurrentMaintSupplies: 3, DecoyThreshold: 200 },
  shipClass: { MagazineCapacity: 50, ArmourWidth: 10, ArmourThickness: 10 },
  fleet: { SystemID: 8, FleetID: id, Xcor: x, Ycor: 0, Speed: 10000 },
  modifiers: { crossSection: 5, sensorJammer: 2, missileJammer: 0, tactical: 1 },
  rules: { NoOverhauls: 1, SpecialNPRID: 0, NPR: 0 },
  syncHeld: false,
  damageOrder: [],
  damage: [],
  decoys: [],
  controls: [],
  assignments: [],
  recharges: [],
  components: [],
  chosen: [],
  missiles: [],
  stock: [],
})

const scenario = (slots = 1, rolls = []) => {
  const a = ship(1, 0)
  const b = ship(2, 187500)
  const fc = part(10, 25, 1, { MaxSensorRange: 1000000, Resolution: 10, ECCM: 1 })
  const launcher = part(20, 22, slots, { ComponentValue: 4, Cost: 3, RateOfFire: 15 })
  const control = { FCTypeID: 10, FCNum: 1, TargetID: 2, TargetType: 1, PointDefenceMode: 0, MinimumAMMRange: 100000, OpenFire: 1, FiredThisPhase: 0 }
  const missile = { ...round }
  a.components.push(fc, launcher)
  a.controls.push(control)
  a.missiles.push(missile)
  a.stock.push({ MissileID: 31, Amount: slots })
  for (let WeaponNum = 1; WeaponNum <= slots; WeaponNum++) {
    a.assignments.push({ WeaponID: 20, WeaponNum, FCTypeID: 10, FCNum: 1 })
    a.chosen.push({ WeaponID: 20, WeaponNum, MissileID: 31 })
  }
  const ctx = attackContext({ ships: [a, b], now: 50, rolls })

  return { ctx, a, b, control, launcher, fc, missile }
}

const incoming = (ctx, count = 1, x = 100000) => ctx.newSalvo({ raceId: 2, systemId: 8, targetType: 1, targetId: 1, speed: 10000, x, y: 0, contacts: { 1: { updated: 50, hostile: true } }, design: { MissileID: 42, Speed: 10000, Size: 5, NumDecoys: 1 } }, count)

check('exact jammed control reach allows a shot beyond missile endurance without a fresh contact', () => {
  const { ctx, a } = scenario(2)
  launchOffence(ctx)
  const [s] = ctx.salvos
  assert.deepEqual([ctx.salvos.length, s.speed, s.endurance, s.targetId, s.rounds.map((r) => r.decoys), a.recharges.map((r) => r.RechargeRemaining)], [1, 20000, 5, 2, [2, 2], [15, 15]])
  assert.notEqual(s.rounds[0].id, s.rounds[1].id)
})

for (const [name, change] of [
  ['one km outside jammed control reach', ({ b }) => { b.fleet.Xcor++ }],
  ['destroyed target', ({ b }) => { b.ship.Destroyed = 1 }],
  ['docked launcher', ({ a }) => { a.ship.MothershipID = 5 }],
  ['fire delay', ({ a }) => { a.ship.FireDelay = 1 }],
  ['lost launcher', ({ launcher }) => { launcher.working = 0 }],
  ['lost control', ({ fc }) => { fc.working = 0 }],
  ['closed control', ({ control }) => { control.OpenFire = 0 }],
  ['used control', ({ control }) => { control.FiredThisPhase = 1 }],
  ['recharge row still present at zero', ({ a }) => { a.recharges.push({ WeaponID: 20, WeaponNumber: 1, RechargeRemaining: 0 }) }],
  ['oversized offensive round', ({ missile }) => { missile.Size = 4.01 }],
]) {
  check(`${name} prevents expenditure`, () => {
    const test = scenario()
    test.a.rules.NoOverhauls = 0
    change(test)
    launchOffence(test.ctx)
    assert.deepEqual([test.ctx.salvos.length, test.a.stock[0].Amount, test.ctx.draws.length], [0, 1, 0])
  })
}

check('the last surviving control keeps its number and launcher assignment', () => {
  const { ctx, a, fc, control } = scenario()
  fc.mounted = 2
  control.FCNum = 2
  a.assignments[0].FCNum = 2
  launchOffence(ctx)
  assert.deepEqual(ctx.salvos.map((s) => s.control.FCNum), [2])
})

check('one shared round across two controls, without credit from templates', () => {
  const { ctx, a, fc, control } = scenario(2)
  fc.working = 2
  fc.mounted = 2
  a.controls.push({ ...control, FCNum: 2 })
  a.assignments[1].FCNum = 2
  a.stock[0].Amount = 1
  a.shipLoadout = [{ MissileID: 31, Amount: 9 }]
  a.classLoadout = [{ MissileID: 31, Amount: 12 }]
  launchOffence(ctx)
  assert.deepEqual([a.stock.length, a.controls.map((c) => c.FiredThisPhase), ctx.salvos.map((s) => s.rounds.length), a.recharges.length], [0, [1, 0], [1], 1])
})

check('zero launch modifier becomes one, with a single standoff draw per design and time', () => {
  const { ctx, a, fc, control, missile } = scenario(2, [0.25, 0.5])
  fc.working = 2
  fc.mounted = 2
  a.controls.push({ ...control, FCNum: 2 })
  a.assignments[1].FCNum = 2
  a.modifiers.tactical = 0
  a.stock[0].Amount = 4
  Object.assign(missile, { MinDetonationRange: 50000, MaxDetonationRange: 80000 })
  launchOffence(ctx)
  ctx.now += 15
  a.recharges = []
  for (const row of a.controls) row.FiredThisPhase = 0
  a.modifiers.tactical = 0.75
  launchOffence(ctx)
  assert.deepEqual(ctx.salvos.map((s) => [s.detonation, s.modifier]), [[57500, 1], [57500, 1], [65000, 0.75], [65000, 0.75]])
  assert.equal(ctx.draws.length, 2)
})

check('fleet order 133 launches once without target, fire delay gate or random fixed range', () => {
  const { ctx, control, a, missile } = scenario()
  a.fleetOrder = 133
  a.fleet.OrbitBodyID = 77
  a.ship.FireDelay = 5
  control.OpenFire = 0
  Object.assign(missile, { Lurker: 1, MinDetonationRange: 50000, MaxDetonationRange: 50000 })
  launchReadyOrdnance(ctx)
  const [s] = ctx.salvos
  assert.deepEqual([a.fleetOrder, s.targetId, s.targetType, s.OrbitBodyID, s.lurker, s.detonation, ctx.draws.length], [0, 0, 0, 77, true, 50000, 0])
})

check('one fleet order covers the other independent ship but not its docked launcher', () => {
  const { ctx, a } = scenario()
  const wing = scenario().a
  const docked = scenario().a
  wing.id = 3
  wing.ship.ShipID = 3
  docked.id = 4
  docked.ship.ShipID = 4
  docked.ship.MothershipID = 3
  ctx.ships.push(wing, docked)
  a.fleetOrder = 133
  launchReadyOrdnance(ctx)
  assert.deepEqual(ctx.salvos.map((s) => s.origin), [1, 3])
  assert.equal(docked.stock[0].Amount, 1)
})

check('fleet order pays the repair and spends the oversized round before rejecting it', () => {
  const { ctx, a, missile } = scenario(1, [5])
  a.fleetOrder = 133
  a.rules.NoOverhauls = 0
  missile.Size = 4.01
  launchReadyOrdnance(ctx)
  assert.deepEqual([a.ship.CurrentMaintSupplies, a.stock.length, a.recharges.length, ctx.salvos.length], [0, 0, 0, 0])
})

check('a synchronous partner must have an open control to delay missile fire', () => {
  const { ctx, a, control } = scenario()
  const partner = ship(3, 0)
  partner.ship.RaceID = 1
  partner.fleet.FleetID = 1
  partner.ship.SyncFire = 1
  a.ship.SyncFire = 1
  partner.ship.FireDelay = 2
  partner.controls.push({ ...control, TargetID: 0 })
  ctx.ships.push(partner)
  launchOffence(ctx)
  assert.equal(a.stock[0].Amount, 1)
  partner.controls[0].OpenFire = 0
  launchOffence(ctx)
  assert.equal(a.stock.length, 0)
})

check('NPR synchronous fire waits for an open partner reloading, then for the fleet hold to clear', () => {
  const { ctx, a, control } = scenario()
  const partner = ship(3, 0)
  partner.ship.RaceID = 1
  partner.fleet.FleetID = 1
  partner.ship.SyncFire = 1
  a.ship.SyncFire = 1
  a.rules.NPR = 1
  partner.controls.push({ ...control, TargetID: 0 })
  partner.components.push(part(21, 22, 1, {}))
  partner.recharges.push({ WeaponID: 21, WeaponNumber: 1, RechargeRemaining: 5 })
  ctx.ships.push(partner)
  launchOffence(ctx)
  assert.equal(a.stock[0].Amount, 1)
  partner.recharges = []
  a.syncHeld = true
  launchOffence(ctx)
  assert.equal(a.stock[0].Amount, 1)
  a.syncHeld = false
  launchOffence(ctx)
  assert.equal(a.stock.length, 0)
})

check('another NPR fleet with a standard missile reload flag holds only co-located standard missile fleets', () => {
  const { ctx, a, control } = scenario()
  const partner = ship(3, 0)
  const source = ship(4, 0)
  source.missileSync = true
  for (const other of [a, partner, source]) {
    other.ship.RaceID = 1
    other.rules.NPR = 1
    other.shipClass.MissileType = 4
    other.ship.SyncFire = 1
  }
  partner.fleet.FleetID = 1
  partner.controls.push({ ...control, TargetID: 0 })
  source.controls.push({ ...control, TargetID: 0 })
  ctx.ships.push(partner, source)
  launchOffence(ctx)
  assert.equal(a.stock[0].Amount, 1)
  source.fleet.Xcor++
  launchOffence(ctx)
  assert.equal(a.stock.length, 0)
})

check('a later AMM control counts interceptors sent by an earlier control in the same phase', () => {
  const { ctx, a, fc, control } = scenario(2)
  fc.working = 2
  fc.mounted = 2
  control.PointDefenceMode = 5
  a.controls.push({ ...control, FCNum: 2 })
  a.assignments[1].FCNum = 2
  incoming(ctx)
  launchInterceptors(ctx)
  assert.deepEqual([a.stock[0].Amount, a.recharges.length, ctx.salvos.length], [1, 1, 2])
})

check('an AMM held inside its minimum reports the near boundary, not the control limit', () => {
  const { ctx, control } = scenario()
  control.PointDefenceMode = 5
  incoming(ctx, 1, 99999)
  launchInterceptors(ctx)
  assert.deepEqual(ctx.events.filter((event) => event.type === 'launch-blocked').map(({ reason, minimum, rangeKm }) => [reason, minimum, rangeKm]), [['inside-minimum', 100000, 99999]])
})

check('automatic quota counts own missiles en route and precludes subsequent offensive use', () => {
  const { ctx, a, control } = scenario(3)
  control.PointDefenceMode = 6
  const threat = incoming(ctx, 3)
  ctx.newSalvo({ raceId: 1, systemId: 8, targetType: 3, targetId: threat.id, design: round, x: 50, y: 0 }, 4)
  launchInterceptors(ctx)
  launchOffence(ctx)
  assert.deepEqual([ctx.salvos.length, ctx.salvos[2].rounds.length, ctx.salvos[2].targetId, a.stock[0].Amount, a.recharges.length], [3, 2, threat.id, 1, 2])
})

for (const [name, change, spent] of [
  ['one km inside minimum', ({ s }) => { s.x-- }, false],
  ['one km beyond total range', ({ s }) => { s.x++ }, false],
  ['stale contact', ({ s }) => { s.contacts[1].updated-- }, false],
  ['passive contact', ({ s }) => { s.contacts[1].updated = null }, false],
  ['neutral contact', ({ s }) => { s.contacts[1].hostile = false }, false],
  ['sensor delay', ({ a }) => { a.ship.SensorDelay = 1 }, false],
  ['zero magazine capacity', ({ a }) => { a.shipClass.MagazineCapacity = 0 }, false],
  ['oversized round', ({ missile }) => { missile.Size = 4.01 }, true],
  ['zero raw chance', ({ a }) => { a.modifiers.tactical = 0 }, true],
]) {
  check(`AMM ${name} blocks launch ${spent ? 'after' : 'before'} expenditure`, () => {
    const test = scenario()
    test.control.PointDefenceMode = 5
    change({ ...test, s: incoming(test.ctx) })
    launchInterceptors(test.ctx)
    assert.deepEqual([test.ctx.salvos.length, test.a.stock.length, test.a.recharges.length, test.control.FiredThisPhase], [1, spent ? 0 : 1, 0, 0])
  })
}

check('unrepaired AMM maintenance failure spends ammunition but starts no timer', () => {
  const { ctx, a, launcher, control } = scenario(1, [5])
  a.rules.NoOverhauls = 0
  a.ship.CurrentMaintSupplies = 2
  control.PointDefenceMode = 5
  incoming(ctx)
  launchInterceptors(ctx)
  assert.deepEqual([launcher.working, a.ship.CurrentMaintSupplies, a.stock.length, a.recharges.length, ctx.salvos.length], [0, 2, 0, 0, 1])
})

check('AMM prioritises salvo count before distance and stops after the first successful target', () => {
  const { ctx, control, a, missile } = scenario(3)
  control.PointDefenceMode = 5
  a.ship.FireDelay = 1
  missile.SecondStageID = 32
  a.missiles.push({ ...round, MissileID: 32, MaxRange: 50000 })
  incoming(ctx)
  const large = incoming(ctx, 2, 150000)
  launchInterceptors(ctx)
  assert.deepEqual([ctx.salvos[2].targetId, ctx.salvos[2].rounds.length, a.stock[0].Amount], [large.id, 2, 1])
})

check('explicit salvo targeting bypasses automatic minimum, maximum and positive chance tests', () => {
  const { ctx, control, a, missile } = scenario()
  const target = incoming(ctx, 1, 99000)
  missile.MaxRange = 1
  a.modifiers.tactical = 0
  Object.assign(control, { TargetID: target.id, TargetType: 3 })
  launchOffence(ctx)
  assert.deepEqual([ctx.salvos[1].targetType, ctx.salvos[1].targetId, ctx.salvos[1].modifier], [3, target.id, 1])
})

for (const gap of [10, 11]) {
  check(`NPR local two-shot defence against two decoy carriers ${gap} seconds apart`, () => {
    const { ctx, control, a, missile } = scenario()
    a.rules.NPR = 1
    control.PointDefenceMode = 5
    missile.MaxRange = 250000
    incoming(ctx)
    incoming(ctx, 1, 100000 + gap * 10000)
    ctx.ground.push({ raceId: 1, systemId: 8, x: 0, y: 0, atPopulation: true, selection: 9, units: 2, controlRangeKm: 10000, tracking: 10000, morale: 100, offence: 1, design: { NumberOfShots: 1 } })
    launchInterceptors(ctx)
    assert.equal(a.recharges.length, gap === 10 ? 1 : 0)
  })
}

const decoyScenario = (size) => {
  const { ctx, a, launcher, missile } = scenario(3)
  launcher.design.ComponentTypeID = 71
  a.decoys = a.assignments.map((row) => ({ LauncherID: 20, LauncherNum: row.WeaponNum }))
  a.assignments = []
  a.damage = [{ column: 0, depth: 10 }, { column: 1, depth: 10 }]
  a.rules.NoOverhauls = 0
  a.ship.SensorDelay = 10
  Object.assign(missile, { ShipDecoy: 1, MissileECM: 1, Speed: 0 })
  const s = incoming(ctx)
  s.design.Size = size

  return { ctx, a, s }
}

for (const [size, count] of [[159, 0], [160, 1], [500, 3]]) {
  check(`80 intact boxes of 100 at threshold 200 request ${count} decoys against ${size} MSP`, () => {
    const { ctx, a } = decoyScenario(size)
    launchDecoys(ctx, ctx.salvos)
    assert.deepEqual([ctx.decoys[0]?.count || 0, a.recharges.length, ctx.draws.length], [count, count, 0])
  })
}

check('sum arrivals after interception, spend oversize decoy, then select highest ECM on equal size', () => {
  const { ctx, a } = decoyScenario(80)
  const other = incoming(ctx)
  other.design.Size = 80
  const removed = incoming(ctx, 100)
  ctx.removeSalvo(removed, 'intercepted')
  for (const [id, size] of [[32, 4], [33, 5]]) {
    a.missiles.push({ ...a.missiles[0], MissileID: id, Size: size, MissileECM: 2 })
    a.chosen[id - 31].MissileID = id
    a.stock.push({ MissileID: id, Amount: 1 })
  }
  launchDecoys(ctx, [...ctx.salvos, removed])
  assert.deepEqual([ctx.decoys[0].design.MissileID, ctx.decoys[0].count, a.stock.map((row) => row.MissileID), a.recharges.map((row) => row.WeaponNumber)], [32, 1, [31], [2]])
})

check('unknown armour is not intact armour', () => {
  const { ctx, a } = decoyScenario(159)
  a.damage = null
  assert.throws(() => launchDecoys(ctx, ctx.salvos), (error) => error.reason === 'launch-armour')
})

console.log(`${passed} of ${total} attack launch checks passed`)
