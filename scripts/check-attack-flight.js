import { arrivalSeconds, deploy, missileChance, moveSalvos, sweep } from '../src/renderer/utilities/attack-flight'
import { attackContext, trackingBonus } from '../src/renderer/utilities/attack-state'
import assert from './lib/bounded-assert'

const missile = { MissileID: 1, Size: 6, Speed: 2000, ATG: 1, ECCM: 0, ShipDecoy: 0, NumDecoys: 0, Endurance: 30, SecondStageID: 0, SensorRange: 0, SensorResolution: 1, SensorStrength: 0, ThermalStrength: 0, EMStrength: 0, Geostrength: 0, EngineID: 0, MaxDetonationRange: 0 }
const seeker = { ...missile, SensorStrength: 1, SensorRange: 1000000 }
const carrier = { ...missile, Speed: 1000, SecondStageID: 2, NumSS: 3, SeparationRange: 2000 }
const stage = { ...seeker, MissileID: 2, Speed: 10000.25, Endurance: 10, NumDecoys: 2 }
const source = { x: 0, y: 0, systemId: 7, raceId: 2, activeRange: 10000000, resolution: 1, thermal: 0, em: 0, eccm: 0 }
const ship = (x, id = 2, contact = { active: 0 }) => ({
  id,
  ship: { ShipID: id, RaceID: 2, Destroyed: 0, MothershipID: 0, ActiveSensorsOn: 1, MaxActiveResolution: 1000, ShieldsActive: 0 },
  fleet: { SystemID: 7, Xcor: x, Ycor: 0, IncrementStartX: x, IncrementStartY: 0, Speed: 0 },
  shipClass: { Size: 10, MaxSpeed: 1000 },
  components: [],
  formations: [],
  contacts: { 1: contact },
  modifiers: { crossSection: 10, effectiveSpeed: 1000, missileJammer: 0, sensorJammer: 0, trackingLimit: 30 },
})
const scene = (ships = [], rolls = [], sensors = []) => {
  const ctx = attackContext({ ships, rolls, sensors, now: 5 })
  ctx.seconds = 5

  return ctx
}
const launch = (ctx, design = missile, extra = {}, count = 1) => ctx.newSalvo({ design, designs: [design, stage], targetId: 2, targetType: 1, raceId: 1, systemId: 7, origin: 1, control: { FCTypeID: 10, FCNum: 2 }, modifier: 1, speed: design.Speed, endurance: design.Endurance, x: 0, y: 0, launched: 0, ...extra }, count)
let passed = 0
let total = 0
const check = (name, example) => {
  total++
  try {
    example()
    passed++
  } catch (error) {
    console.error(`FAIL ${name}`, error)
    process.exitCode = 1
  }
}

check('A full step reaches the exact boundary', () => {
  const ctx = scene([ship(10000)])
  const s = launch(ctx)
  assert.deepEqual(moveSalvos(ctx).map((item) => item.id), [s.id])
  assert.deepEqual([s.x, s.endurance], [10000, 25])
})
check('The last full step can leave a zero-endurance salvo', () => {
  const a = ship(10001)
  const ctx = scene([a])
  const s = launch(ctx, missile, { endurance: 5 })
  assert.deepEqual(moveSalvos(ctx), [])
  assert.deepEqual([s.x, s.endurance, ctx.salvos.length], [10000, 0, 1])
  a.contacts[1].active = 5
  ctx.now = 10
  moveSalvos(ctx)
  assert.equal(ctx.salvos.length, 0)
})
check('Two seconds of fuel reach 4,000 but not 4,001', () => {
  const ctx = scene([ship(4000), ship(4001, 3)])
  const close = launch(ctx, missile, { endurance: 2 })
  launch(ctx, missile, { endurance: 2, targetId: 3 })
  assert.deepEqual(moveSalvos(ctx).map((s) => s.id), [close.id])
  assert.deepEqual([ctx.salvos.length, close.endurance], [1, 2])
})
check('Prediction is fractional and does not advance flight', () => {
  const ctx = scene([ship(250001, 2, { active: 5 })])
  const s = launch(ctx)
  assert.equal(arrivalSeconds(ctx, s), 125.0005)
  assert.deepEqual([s.x, s.aim, s.endurance, ctx.draws.length], [0, null, 30, 0])
  ctx.ships[0].contacts[1].active = 0
  assert.equal(arrivalSeconds(ctx, s), null)
})
check('Stationary standoff offsets the aim twice', () => {
  const ctx = scene([ship(200000)])
  const s = launch(ctx, { ...missile, MaxDetonationRange: 50000 }, { detonation: 50000 })
  moveSalvos(ctx)
  assert.deepEqual([s.aim.x, s.x, s.detonation], [100000, 10000, 50000])
})
check('A receding ship uses its course and the first reachable step', () => {
  const a = ship(15000)
  Object.assign(a.fleet, { IncrementStartX: 10000, Speed: 1000 })
  const ctx = scene([a])
  const s = launch(ctx)
  moveSalvos(ctx)
  assert.deepEqual([s.aim.x, s.x], [20000, 10000])
})
check('The interceptor moves before its larger target and leads it', () => {
  const ctx = scene([ship(100000)])
  const target = launch(ctx, missile, { speed: 1000, x: 10000, lastX: 5000, contacts: { 2: { updated: 0, seconds: 0, hostile: true } } })
  const interceptor = launch(ctx, { ...missile, Size: 1 }, { targetType: 3, targetId: target.id, raceId: 2 })
  moveSalvos(ctx)
  assert.deepEqual([interceptor.aim.x, interceptor.x, target.x], [20000, 10000, 15000])
})
check('Only the right method and start time guide the strike', () => {
  const ctx = scene([ship(15000, 2, { thermal: 0, shield: 0, active: 5 })])
  const hot = launch(ctx, missile, { method: 2 })
  const shield = launch(ctx, missile, { method: 3 })
  launch(ctx, missile)
  assert.equal(moveSalvos(ctx).length, 0)
  assert.deepEqual([ctx.salvos.length, hot.x, shield.x], [2, 10000, 10000])
})
check('A seeker follows the last aim until guidance returns', () => {
  const a = ship(25000)
  const ctx = scene([a])
  const s = launch(ctx, seeker)
  moveSalvos(ctx)
  ctx.now = 10
  a.fleet.Ycor = 5000
  moveSalvos(ctx)
  assert.deepEqual([s.x, s.y, s.targetId, ctx.draws.length], [20000, 0, 2, 0])
  a.contacts[1].active = 10
  ctx.now = 15
  assert.equal(moveSalvos(ctx).length, 1)
  assert.deepEqual([s.x, s.y], [25000, 5000])
})
check('Zero coordinates lose guidance and a geo sensor cannot recover it', () => {
  const ctx = scene([ship(0)])
  launch(ctx, { ...missile, Geostrength: 1 }, { x: -30000 })
  const probe = launch(ctx, { ...missile, Geostrength: 1, Speed: 0 })
  launch(ctx, { ...missile, Speed: 0 })
  moveSalvos(ctx)
  assert.deepEqual(ctx.salvos.map((s) => s.id), [probe.id])
})
check('An unsuccessful search consumes fuel only without lurking', () => {
  const ctx = scene()
  const waiting = launch(ctx, seeker, { targetId: 0, targetType: 0, lurker: true, endurance: 5 })
  launch(ctx, missile, { targetId: 0, targetType: 0, endurance: 5 })
  moveSalvos(ctx)
  assert.deepEqual([ctx.salvos.length, waiting.x, waiting.endurance], [1, 0, 5])
})
check('Loss of control leaves only the seeker to acquire another ship', () => {
  const ctx = scene([ship(30000, 3)], [1])
  const s = launch(ctx, seeker)
  launch(ctx)
  ctx.detach({ id: 1 }, s.control)
  moveSalvos(ctx)
  assert.deepEqual([ctx.salvos.length, s.control, s.origin, s.targetId, s.method, s.x], [1, null, 0, 3, 1, 10000])
})
check('A missed sweep preserves the last observed position for a later search', () => {
  const a = ship(20000)
  const ctx = scene([a], [1])
  a.fleet.Xcor = 2000000
  sweep(ctx)
  ctx.now = 10
  const s = launch(ctx, seeker, { targetId: 0, targetType: 0, aim: { x: 0, y: 20000 } })
  moveSalvos(ctx)
  assert.deepEqual([s.targetId, s.x, s.y], [2, 0, 10000])
})
check('A stale selection uses the contact coordinates but not the live aim', () => {
  const ctx = scene([ship(3000000, 2, { active: -10, activeX: 30000, activeY: 0 })], [1])
  const s = launch(ctx, seeker, { targetType: 0, targetId: 0, lurker: true, aim: { x: -50000, y: 0 } })
  moveSalvos(ctx)
  assert.deepEqual([s.targetId, s.method, s.lurker, s.x], [2, 1, false, -10000])
})
check('Nearest first with weights one and twenty', () => {
  for (const [roll, expected] of [[1, 2], [2, 3], [21, 3]]) {
    const near = ship(20000)
    near.modifiers.effectiveSpeed = 52000
    const ctx = scene([ship(40000, 3), near], [roll])
    const s = launch(ctx, { ...seeker, Speed: 2080 }, { targetId: 0 })
    moveSalvos(ctx)
    assert.deepEqual([s.targetId, s.method], [expected, 1])
  }
})
check('Search falls back to thermal then shield contact', () => {
  for (const [thermal, expected] of [[0, 2], [null, 3]]) {
    const a = ship(500000, 2, { active: 0, thermal, shield: 0, thermalStrength: 1, shieldStrength: 1 })
    const ctx = scene([a], [1])
    const s = launch(ctx, { ...seeker, SensorResolution: 20, ThermalStrength: 4, EMStrength: 4 }, { targetId: 0 })
    moveSalvos(ctx)
    assert.deepEqual([s.method, s.x], [expected, 10000])
  }
})
check('Uncapped chance, minimum guidance and a stationary target', () => {
  assert.equal(missileChance({ Speed: 50000, ATG: 0 }, 10000, 1, 0.75 ** 4), 15.8203125)
  assert.equal(missileChance({ Speed: 50000, ATG: 2 }, 1000, 0.5), 500)
  assert.equal(missileChance(missile, 0, 0), 100)
})
check('Separation at 2,000 releases six fresh rounds without moving them', () => {
  const ctx = scene([ship(7000)])
  const parent = launch(ctx, carrier, { modifier: 0.5 }, 2)
  assert.deepEqual(moveSalvos(ctx), [])
  const [child] = ctx.salvos
  assert.deepEqual([ctx.salvos.length, child.origin, child.control.FCNum, child.modifier, child.speed, child.x, child.endurance, child.launched], [1, 1, 2, 0.5, 10000.25, 5000, 10, 5])
  assert.deepEqual(child.rounds.map((r) => r.decoys), [2, 2, 2, 2, 2, 2])
  assert.equal(new Set([...parent.rounds, ...child.rounds].map((r) => r.id)).size, 8)
})
check('Short fuel can separate but 2,001 km is too far', () => {
  const ctx = scene([ship(4000), ship(7001, 3)])
  launch(ctx, carrier, { endurance: 2 })
  launch(ctx, carrier, { targetId: 3 })
  moveSalvos(ctx)
  assert.deepEqual(ctx.salvos.map((s) => [s.design.MissileID, s.x]), [[1, 5000], [2, 2000]])
})
check('Arrival precedes deployment and only surviving parents count', () => {
  const ctx = scene([ship(5000)])
  const parent = launch(ctx, carrier, { lurker: true }, 2)
  assert.deepEqual(moveSalvos(ctx).map((s) => s.id), [parent.id])
  parent.rounds.pop()
  const child = deploy(ctx, parent)
  assert.deepEqual([ctx.salvos.length, child.rounds.length, child.targetId, child.targetType, child.lurker], [1, 3, 0, 0, true])
})
check('Nested stages release on different steps and a stationary child clears the order', () => {
  const a = ship(7000)
  const ctx = scene([a])
  const second = { ...carrier, MissileID: 2, SecondStageID: 3, NumSS: 2, Speed: 200 }
  const third = { ...seeker, MissileID: 3, Speed: 0 }
  launch(ctx, carrier, { designs: [carrier, second, third] })
  moveSalvos(ctx)
  assert.deepEqual([ctx.salvos.length, ctx.salvos[0].design.MissileID, ctx.salvos[0].x], [1, 2, 5000])
  ctx.now = 10
  a.contacts[1].active = 5
  moveSalvos(ctx)
  const [last] = ctx.salvos
  assert.deepEqual([last.design.MissileID, last.x, last.targetType, last.targetId, last.rounds.length], [3, 6000, 0, 0, 6])
})
check('A mine releases on a guided boundary, not on zero acquisition weight', () => {
  const ctx = scene([ship(2000), ship(2001, 3)])
  const mine = { ...carrier, Speed: 0, SensorStrength: 1, SensorRange: 10000 }
  launch(ctx, mine)
  const far = launch(ctx, mine, { targetId: 3 })
  const free = launch(ctx, mine, { targetId: 0 })
  moveSalvos(ctx)
  assert.deepEqual([ctx.draws.length, ctx.salvos.length, far.x, free.targetId, ctx.salvos[2].rounds.length], [0, 3, 0, 0, 3])
})
check('Autonomous separation discounts known commercial engines and retains the live link', () => {
  const commercial = ship(20000, 2, { active: 0, commercial: true })
  const excluded = ship(10000, 4, { active: 0, excluded: true })
  const ctx = scene([excluded, commercial, ship(20000, 3)], [501])
  const parent = launch(ctx, carrier, { control: null })
  const child = deploy(ctx, parent)
  assert.deepEqual([child.targetId, child.linkedShipId, child.method, child.origin], [3, 2, 0, 1])
})
check('No autonomous selection at the exact pursuit range', () => {
  const ctx = scene([ship(90002.5)])
  const parent = launch(ctx, carrier, { control: null, targetId: 0, targetType: 0 })
  const child = deploy(ctx, parent)
  assert.deepEqual([child.targetId, ctx.draws.length], [0, 0])
})
check('Detection after arrival cannot protect that arrival', () => {
  const ctx = scene([ship(10000)], [], [source])
  const s = launch(ctx)
  const arrived = moveSalvos(ctx)
  assert.deepEqual([arrived.length, arrived[0].contacts[2]], [1, undefined])
  sweep(ctx)
  assert.deepEqual([s.contacts[2].updated, s.contacts[2].seconds], [5, 0])
})
check('A size-six salvo enters active range at 900,000, not 900,001', () => {
  const ctx = scene([], [], [source])
  const at = launch(ctx, missile, { x: 900000, launched: 5 })
  const beyond = launch(ctx, missile, { x: 900001, launched: 5 })
  const old = launch(ctx, missile, { x: 1000 })
  sweep(ctx, true)
  assert.deepEqual([at.contacts[2].updated, beyond.contacts[2], old.contacts[2]], [5, undefined, undefined])
})
check('Two sensors give one tracking interval and a gap breaks the streak', () => {
  const a = ship(0)
  const ctx = scene([a], [], [source, { ...source, x: 50 }])
  const s = launch(ctx)
  sweep(ctx)
  assert.equal(trackingBonus(ctx, a, s), 1)
  for (ctx.now = 10; ctx.now <= 40; ctx.now += 5) sweep(ctx)
  assert.deepEqual([s.contacts[2].seconds, trackingBonus(ctx, a, s)], [35, 1.06])
  s.x = 1000000
  sweep(ctx)
  assert.equal(s.contacts[2].updated, 40)
  ctx.now = 50
  s.x = 0
  sweep(ctx)
  assert.deepEqual([s.contacts[2].updated, s.contacts[2].seconds], [50, 0])
})
check('Passive engine and active emissions never create active tracking', () => {
  const ctx = scene([], [], [{ ...source, activeRange: 0, thermal: 4, em: 4 }])
  const s = launch(ctx, { ...seeker, EngineID: 7, EngineValue: 0.5, NumEngines: 2 }, { x: 500000 })
  const far = launch(ctx, { ...missile, Size: 400 }, { x: 500001 })
  sweep(ctx)
  assert.deepEqual([s.contacts[2].updated, s.contacts[2].thermal, s.contacts[2].em, far.contacts[2]], [null, 5, 5, undefined])
})
check('A seeker supplies active ship contacts through unmatched sensor jamming', () => {
  const a = ship(187500, 2, {})
  a.modifiers.crossSection = 5
  a.modifiers.sensorJammer = 2
  const ctx = scene([a])
  launch(ctx, { ...seeker, SensorResolution: 10, ECCM: 1 })
  sweep(ctx)
  assert.equal(a.contacts[1].active, 5)
  a.fleet.Xcor++
  ctx.now = 10
  sweep(ctx)
  assert.equal(a.contacts[1].active, 5)
})
check('An intact active search component sees salvos until switched off or lost', () => {
  const a = ship(0)
  a.rules = { NPR: 0 }
  a.components.push({ working: 1, design: { ComponentTypeID: 24, MaxSensorRange: 10000000, Resolution: 1, ECCM: 0, ComponentValue: 1 } })
  const ctx = scene([a])
  const s = launch(ctx, missile, { x: 900000 })
  sweep(ctx)
  assert.equal(s.contacts[2].updated, 5)
  ctx.now = 10
  a.ship.ActiveSensorsOn = 0
  sweep(ctx)
  assert.equal(s.contacts[2].updated, 5)
  ctx.now = 15
  a.ship.ActiveSensorsOn = 1
  a.components[0].working = 0
  sweep(ctx)
  assert.equal(s.contacts[2].updated, 5)
})
check('Thermal and shield contacts supplied by a passive buoy', () => {
  const a = ship(500000, 2, {})
  a.ship.ShieldsActive = 1
  a.ship.CurrentShieldStrength = 1
  a.modifiers.thermalSignature = 1
  const ctx = scene([a])
  launch(ctx, { ...missile, Speed: 0, ThermalStrength: 4, EMStrength: 1 })
  sweep(ctx)
  assert.deepEqual([a.contacts[1].thermal, a.contacts[1].shieldStrength, a.contacts[1].active], [5, 30, undefined])
})
check('Distinct active emitters give separate EM acquisition weights', () => {
  const a = ship(20000, 2, {})
  for (const resolution of [1, 2]) {
    a.components.push({ working: 1, design: { ComponentTypeID: 24, MaxSensorRange: 10000000, Resolution: resolution, ComponentValue: 3, ECCM: 0 } })
  }
  const ctx = scene([a], [40])
  const s = launch(ctx, { ...missile, EMStrength: 1 }, { targetType: 0, targetId: 0 })
  sweep(ctx)
  ctx.now = 10
  moveSalvos(ctx)
  assert.deepEqual([ctx.draws[0].sides, s.targetId, s.method], [40, 2, 3])
})
check('A passive-only salvo contact cannot guide an interceptor', () => {
  const ctx = scene([], [], [{ ...source, activeRange: 0, thermal: 4 }])
  const target = launch(ctx, { ...missile, Speed: 0, Geostrength: 1, Size: 400 }, { x: 10000 })
  sweep(ctx)
  ctx.now = 10
  launch(ctx, missile, { raceId: 2, targetId: target.id, targetType: 3 })
  assert.deepEqual(moveSalvos(ctx), [])
  assert.deepEqual(ctx.salvos.map((s) => s.id), [target.id])
})
check('Unknown engine output does not become an unpowered heat signature', () => {
  const ctx = scene([], [], [{ ...source, activeRange: 0, thermal: 4 }])
  launch(ctx, { ...missile, EngineID: 7, NumEngines: 1 })
  assert.throws(() => sweep(ctx), (error) => Boolean(error.reason))
})
console.log(`${passed} of ${total} attack flight checks passed`)
