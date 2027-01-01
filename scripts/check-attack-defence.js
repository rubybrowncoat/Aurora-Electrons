import { closeDefence, defend, discriminate } from '../src/renderer/utilities/attack-defence'
import { attackContext } from '../src/renderer/utilities/attack-state'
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

const part = (design, copies = 1) => ({ id: design.SDComponentID, mounted: copies, working: copies, design, NumComponent: copies })
const beam = { SDComponentID: 15, ComponentTypeID: 15, BeamWeapon: 1, Weapon: 1, NumberOfShots: 1, WeaponToHitModifier: 1, PowerRequirement: 3, Cost: 4, DamageOutput: 3, MaxWeaponRange: 30000, RangeModifier: 0, TrackingSpeed: 10000, ECCM: 0 }
const fc = { SDComponentID: 19, ComponentTypeID: 19, ComponentValue: 20000, TrackingSpeed: 10000, ECCM: 2, BeamWeapon: 0, Weapon: 0 }
const ciws = { SDComponentID: 51, ComponentTypeID: 51, ComponentValue: 6, TrackingSpeed: 12000, ECCM: 0, BeamWeapon: 1, Weapon: 1 }
const ship = (id = 1) => ({
  id,
  ship: { ShipID: id, RaceID: 2, MothershipID: 0, Destroyed: 0, SensorDelay: 0, FireDelay: 20, CurrentMaintSupplies: 4 },
  shipClass: { PDProtectionPriority: 3 },
  fleet: { SystemID: 4, Xcor: 0, Ycor: 0 },
  rules: { NoOverhauls: 1, SpecialNPRID: 0, RaceID: 2 },
  components: [],
  assignments: [],
  controls: [],
  recharges: [],
  repairQueue: [],
  damageOrder: [],
  decoys: [],
  stock: [],
  technologies: [],
  ciws: new Map(),
  modifiers: { effectiveSpeed: 1, tactical: 1, trackingLimit: 100 },
})

const defender = (mode = 2, id = 1, gun = {}, control = {}) => {
  const a = ship(id)
  a.components.push(part({ ...fc, ...control }), part({ ...beam, ...gun }))
  a.controls.push({ FCTypeID: 19, FCNum: 1, PointDefenceMode: mode, PointDefencePriority: 3, PDFireConcentration: 1000, FiredThisPhase: 1, OpenFire: 0 })
  a.assignments.push({ FCTypeID: 19, FCNum: 1, WeaponID: 15, WeaponNum: 1 })

  return a
}

const battery = (selection = 9) => ({ id: 8, raceId: 2, systemId: 4, populationId: 3, atPopulation: true, x: 0, y: 0, design: beam, units: 1, timers: [], selection, controlRangeKm: 20000, rangeKm: 20000, tracking: 10000, morale: 80, offence: 1, rechargeTime: 15, eccm: 5 })
const inbound = (id = 1, x = 5000, decoys = 0) => ({
  id,
  x,
  y: 0,
  raceId: 3,
  systemId: 4,
  targetType: 1,
  targetId: 1,
  speed: 10000,
  design: { Size: 6, MissileECM: 1, NumDecoys: decoys },
  rounds: [{ id: id * 10, decoys }],
  contacts: { 2: { updated: 100, seconds: 0, hostile: true } },
})
const battle = (ships, salvos, rolls = [], ground = []) => attackContext({ ships, salvos, rolls, ground, now: 100 })
const events = (ctx, type) => ctx.events.filter((event) => event.type === type)

for (const area of [false, true]) {
  check(`${area ? 'area' : 'arrival'} defence raises short range and spends both shots`, () => {
    const a = defender(area ? 1 : 2, 1, { NumberOfShots: 2 })
    const s = inbound()
    const ctx = battle([a], [s], [5001, 5000])
    defend(ctx, ctx.salvos, area)
    assert.deepEqual([ctx.salvos.length, ctx.draws.length, a.recharges.map((r) => r.RechargeRemaining), ctx.hits.length], [0, 2, [3], 0])
  })
}

check('one mount defends the nearer of two competing salvos only once', () => {
  const a = defender(2, 1, { PowerRequirement: 0 })
  const ctx = battle([a], [inbound(1, 12000), inbound(2, 6000)], [1])
  defend(ctx, ctx.salvos, false)
  defend(ctx, ctx.salvos, false)
  assert.deepEqual([ctx.salvos.map((s) => s.id), a.recharges.map((r) => r.RechargeRemaining), ctx.draws.length], [[1], [0], 1])
})

check('equal ranges favour lower protection priority then larger missile', () => {
  const a = defender()
  const b = ship(2)
  b.shipClass.PDProtectionPriority = 1
  const first = inbound()
  first.design.Size = 50
  const second = inbound(2)
  const third = inbound(3)
  second.targetId = 2
  third.targetId = 2
  third.design.Size = 7
  const ctx = battle([a, b], [first, second, third], [1])
  defend(ctx, ctx.salvos, false)
  assert.deepEqual(ctx.salvos.map((s) => s.id), [1, 2])
})

check('a split burst uses its last assignment for both rolls', () => {
  const a = defender(2, 1, { NumberOfShots: 2, MaxWeaponRange: 0, RangeModifier: 5000 })
  const ctx = battle([a], [inbound(1, 10000), inbound(2, 15000)], [2501, 2500])
  defend(ctx, ctx.salvos, false)
  assert.deepEqual(ctx.salvos.map((s) => s.id), [1])
  assert.deepEqual(events(ctx, 'defence-miss').map((e) => [e.chance, e.rangeKm, e.damage]), [[2500, 15000, 1]])
})

check('an uncharged control and an interceptor target draw no fire', () => {
  const a = defender()
  a.recharges.push({ WeaponID: 15, WeaponNumber: 1, RechargeRemaining: 1 })
  const ctx = battle([a], [inbound()])
  defend(ctx, ctx.salvos, false)
  a.recharges.length = 0
  ctx.salvos[0].targetType = 3
  defend(ctx, ctx.salvos, false)
  assert.deepEqual([ctx.salvos.length, ctx.draws.length, a.recharges.length], [1, 0, 0])
})

check('active history permits arrival but not area fire, passive records permit neither', () => {
  const a = defender(1)
  const s = inbound()
  const contact = s.contacts[2]
  const ctx = battle([a], [s], [1])
  contact.updated = 99
  defend(ctx, ctx.salvos, true)
  contact.updated = 100
  contact.hostile = false
  defend(ctx, ctx.salvos, true)
  a.controls[0].PointDefenceMode = 2
  contact.updated = null
  defend(ctx, ctx.salvos, false)
  assert.equal(a.recharges.length, 0)
  contact.updated = 99
  defend(ctx, ctx.salvos, false)
  assert.equal(ctx.salvos.length, 0)
})

check('point blank support uses actual distance and does not inherit self-only orders', () => {
  const a = defender(4, 2)
  const s = inbound(1, 10000)
  const ctx = battle([ship(), a], [s], [5000])
  defend(ctx, ctx.salvos, false)
  a.controls[0].PointDefenceMode = 3
  s.x++
  defend(ctx, ctx.salvos, false)
  assert.equal(a.recharges.length, 0)
  s.x--
  defend(ctx, ctx.salvos, false)
  assert.deepEqual([ctx.salvos.length, a.recharges.length], [0, 1])
})

check('actual reach truncates the modifier first, a zero damage real hit still kills', () => {
  const a = defender(2, 1, { DamageOutput: 3, MaxWeaponRange: 0, RangeModifier: 3333.5 })
  const s = inbound(1, 10000)
  const ctx = battle([a], [s], [5000])
  defend(ctx, ctx.salvos, false)
  assert.equal(a.recharges.length, 0)
  a.components[1].design.RangeModifier = 3333
  s.x = 9999
  defend(ctx, ctx.salvos, false)
  assert.deepEqual(events(ctx, 'defence-kill').map((e) => e.damage), [0])
})

check('control equality holds the mount, tracking time improves the next chance', () => {
  const a = defender(2, 1, { TrackingSpeed: 5000 }, { ComponentValue: 10000 })
  const s = inbound()
  const ctx = battle([a], [s], [2750])
  defend(ctx, ctx.salvos, false)
  assert.equal(a.recharges.length, 0)
  a.components[0].design.ComponentValue = 20000
  s.contacts[2].seconds = 50
  defend(ctx, ctx.salvos, false)
  assert.equal(ctx.salvos.length, 0)
})

check('a late area detection leaves the short gun out of range and the third gun recharging on the same control', () => {
  const a = defender(1, 1, { MaxWeaponRange: 10000 }, { ComponentValue: 40000 })
  a.components.push(part({ ...beam, SDComponentID: 16 }, 2))
  a.assignments.push({ ...a.assignments[0], WeaponID: 16 }, { ...a.assignments[0], WeaponID: 16, WeaponNum: 2 })
  a.recharges.push({ WeaponID: 16, WeaponNumber: 2, RechargeRemaining: 3 })
  const threat = inbound(1, 20000)
  const ctx = battle([a], [threat], [1])
  threat.contacts[2].updated = null
  defend(ctx, ctx.salvos, true)
  assert.deepEqual(events(ctx, 'defence-blocked').map(({ reason }) => reason), ['no-active-contact'])
  assert.deepEqual([ctx.draws.length, a.recharges.length], [0, 1])
  threat.contacts[2].updated = 100
  defend(ctx, ctx.salvos, true)
  assert.deepEqual(events(ctx, 'defence-unfired').map(({ weapon, reason }) => [weapon, reason]), [[15, 'no-target-in-range']])
  assert.deepEqual(events(ctx, 'defence-kill').map(({ weapon, slot }) => [weapon, slot]), [[16, 1]])
  assert.deepEqual(a.recharges.map(({ WeaponNumber, RechargeRemaining }) => [WeaponNumber, RechargeRemaining]), [[2, 3], [1, 3]])
})

check('a surviving control can keep its original higher number', () => {
  const a = defender()
  a.controls[0].FCNum = 2
  a.assignments[0].FCNum = 2
  a.components[0].mounted = 2
  const ctx = battle([a], [inbound()], [1])
  defend(ctx, ctx.salvos, false)
  assert.deepEqual([a.recharges.length, ctx.salvos.length], [1, 0])
})

check('control priority and concentration apply across ships', () => {
  const a = defender()
  const b = defender(2, 2)
  a.controls[0].PDFireConcentration = 1
  b.controls[0].PDFireConcentration = 1
  b.controls[0].PointDefencePriority = 1
  const ctx = battle([a, b], [inbound()], [5001, 5001])
  defend(ctx, ctx.salvos, false)
  assert.deepEqual([a.recharges.length, b.recharges.length, ctx.salvos.length], [0, 1, 1])
})

check('shortest weapon first and cumulative depleted count stop a twelve-shot group at eight', () => {
  const a = defender(2, 1, { NumberOfShots: 5 })
  a.components[1] = part(a.components[1].design, 2)
  a.components.push(part({ ...beam, SDComponentID: 16, MaxWeaponRange: 15000 }, 2))
  a.assignments.push({ ...a.assignments[0], WeaponNum: 2 }, { ...a.assignments[0], WeaponID: 16 }, { ...a.assignments[0], WeaponID: 16, WeaponNum: 2 })
  const ctx = battle([a], [inbound(), inbound(2)], Array(8).fill(10000))
  defend(ctx, ctx.salvos, false)
  assert.deepEqual(a.recharges.map((r) => r.WeaponID), [16, 16, 15, 15])
  assert.deepEqual(events(ctx, 'defence-miss').map((e) => e.salvo), [1, 1, 1, 1, 2, 2, 2, 2])
})

check('two strikes on decoy one consume one decoy across ship and STO', () => {
  const a = defender()
  const s = inbound(1, 5000, 2)
  const ctx = battle([a], [s], [5000, 6, 1, 4000, 15, 1], [battery()])
  defend(ctx, ctx.salvos, false)
  assert.equal(s.rounds[0].decoys, 1)
  assert.deepEqual(ctx.draws.map((d) => d.sides), [10000, 13, 2, 10000, 15, 2])
})

check('different decoy indices deplete independently and high ECCM needs no die', () => {
  const a = defender(2, 1, { NumberOfShots: 2 })
  const s = inbound(1, 5000, 2)
  const ctx = battle([a], [s], [1, 6, 1, 1, 6, 2])
  defend(ctx, ctx.salvos, false)
  assert.equal(s.rounds[0].decoys, 0)
  assert.equal(discriminate(ctx, { decoys: 2 }, 5, false, {}), 0)
})

check('a ship kill overkills its own burst and skips committed STO shots', () => {
  const a = defender(2, 1, { NumberOfShots: 3 })
  const g = battery()
  const ctx = battle([a], [inbound(1, 5000, 2)], [1, 5], [g])
  defend(ctx, ctx.salvos, false)
  assert.deepEqual([ctx.salvos.length, ctx.draws.length, events(ctx, 'defence-overkill').length, g.timers], [0, 2, 2, [15]])
})

check('maintenance at exact cost fires, the next control cannot spend the same MSP', () => {
  const a = defender()
  a.rules.NoOverhauls = 0
  a.components.push(part({ ...beam, SDComponentID: 16 }), part({ ...fc, SDComponentID: 20 }))
  a.controls.push({ ...a.controls[0], FCTypeID: 20 })
  a.assignments.push({ ...a.assignments[0], WeaponID: 16, FCTypeID: 20 })
  const ctx = battle([a], [inbound()], [5, 5, 5001])
  defend(ctx, ctx.salvos, false)
  assert.deepEqual([a.ship.CurrentMaintSupplies, a.components[2].working, a.recharges.map((r) => r.WeaponID), ctx.draws.length, ctx.salvos.length], [0, 0, [15], 3, 1])
})

check('an unrepaired failure charges before pruning and cannot fire a lost copy', () => {
  const a = defender(2, 1, { NumberOfShots: 4 })
  a.rules.NoOverhauls = 0
  a.ship.CurrentMaintSupplies = 3
  a.components[1] = part(a.components[1].design, 2)
  a.assignments.push({ ...a.assignments[0], WeaponNum: 2 })
  const ctx = battle([a], [inbound()], [5])
  defend(ctx, ctx.salvos, false)
  assert.deepEqual([a.recharges.map((r) => r.WeaponNumber), a.components[1].working, ctx.draws.length, ctx.salvos.length], [[1], 1, 1, 1])
})

check('a self-only missile control cannot manufacture defensive shots or reload the magazine', () => {
  const a = defender(4)
  a.components[0].design.ComponentTypeID = 25
  a.components[1].design.ComponentTypeID = 22
  a.components[1].design.BeamWeapon = 0
  a.stock.push({ MissileID: 71, Amount: 1 })
  a.chosen = [{ WeaponID: 15, WeaponNum: 1, MissileID: 71 }]
  const ctx = battle([a], [inbound()])
  defend(ctx, ctx.salvos, false)
  assert.deepEqual([a.recharges.length, a.stock[0].Amount, ctx.salvos.length, ctx.draws.length], [0, 1, 1, 0])
})

check('a dead ship and a removed salvo cannot spend a mount', () => {
  const a = defender()
  const b = defender(2, 2)
  b.ship.Destroyed = 1
  const gone = inbound()
  const live = inbound(2)
  const ctx = battle([a, b], [live], [5001])
  defend(ctx, [gone, live], false)
  assert.deepEqual([a.recharges.length, b.recharges.length, ctx.draws.map((d) => d.salvo)], [1, 0, [2]])
})

check('STO needs a matching undocked sensor-ready ship even with no ready gun', () => {
  const a = defender()
  a.assignments = []
  const g = battery()
  const ctx = battle([a], [inbound()], [4001], [g])
  a.ship.SensorDelay = 1
  defend(ctx, ctx.salvos, false)
  a.ship.SensorDelay = 0
  a.ship.MothershipID = 7
  defend(ctx, ctx.salvos, false)
  a.ship.MothershipID = 0
  g.atPopulation = false
  defend(ctx, ctx.salvos, false)
  g.atPopulation = true
  g.selection = 11
  defend(ctx, ctx.salvos, false)
  assert.deepEqual(g.timers, [])
  g.selection = 9
  defend(ctx, ctx.salvos, false)
  defend(ctx, ctx.salvos, false)
  assert.deepEqual([g.timers, ctx.draws.length, ctx.salvos.length], [[15], 1, 1])
})

check('area STO uses its own morale, ignores ship concentration and spends only ready mounts', () => {
  const a = defender(1)
  a.controls[0].PDFireConcentration = 1
  const g = battery(8)
  g.units = 2
  g.timers.push(1)
  const ctx = battle([a], [inbound()], [5001, 4000], [g])
  defend(ctx, ctx.salvos, true)
  assert.deepEqual([g.timers, ctx.salvos.length, ctx.draws.length], [[1, 15], 0, 2])
})

check('point blank STO stops at the farther missile with fewer assignments', () => {
  const a = defender(3)
  const g = battery(10)
  const ctx = battle([a], [inbound(), inbound(2, 10001)], [5001], [g])
  defend(ctx, ctx.salvos, false)
  assert.deepEqual([g.timers, a.recharges.length, ctx.draws.length], [[], 1, 1])
})

check('ground overkill uses no extra roll and never reallocates the timer', () => {
  const a = defender()
  a.assignments = []
  const g = battery()
  g.units = 2
  const ctx = battle([a], [inbound()], [4000], [g])
  defend(ctx, ctx.salvos, false)
  assert.deepEqual([ctx.salvos.length, g.timers, events(ctx, 'defence-overkill').length], [0, [15, 15], 1])
})

check('CIWS uses unclamped ECCM and immediate decoy depletion, not leftover shots', () => {
  const a = ship()
  a.ship.SensorDelay = 12
  a.components.push(part(ciws))
  const first = inbound(1, 10000, 2)
  first.speed = 24000
  first.contacts = {}
  const ctx = battle([a], [first, inbound(2)], [2501, 2500, 6, 2500, 5])
  closeDefence(ctx, ctx.salvos)
  assert.deepEqual([ctx.salvos.map((s) => s.id), a.ciws.get(51), ctx.draws.map((d) => d.sides)], [[2], 1, [10000, 10000, 17, 10000, 11]])
})

check('CIWS advances on a kill, then another mount can defend the smaller salvo', () => {
  const a = ship()
  a.components.push(part(ciws, 2))
  const large = inbound(2)
  large.rounds.push({ id: 21, decoys: 0 })
  large.design.Size = 7
  const ctx = battle([a], [inbound(), large], [5000, 5000, 5000])
  closeDefence(ctx, ctx.salvos)
  assert.deepEqual(events(ctx, 'defence-kill').map((e) => [e.missile, e.slot]), [[20, 1], [21, 1], [10, 2]])
  assert.equal(ctx.salvos.length, 0)
})

check('CIWS holds outside point blank and spends a mount at zero effectiveness', () => {
  const a = ship()
  a.modifiers.tactical = 0
  a.components.push(part({ ...ciws, ComponentValue: 2.5 }))
  const s = inbound(1, 10001)
  const ctx = battle([a], [s], [1, 1])
  closeDefence(ctx, ctx.salvos)
  assert.equal(a.ciws.size, 0)
  s.x--
  closeDefence(ctx, ctx.salvos)
  assert.deepEqual([ctx.draws.length, ctx.salvos.length, a.ciws.get(51)], [2, 1, 1])
})

check('missing decoy count leaves the result unknown', () => {
  const ctx = battle([defender()], [inbound(1, 5000, null)], [5000])
  assert.throws(() => defend(ctx, ctx.salvos, false), (error) => error.reason === 'missile-decoys')
})

console.log(`${passed} of ${total} attack defence checks passed`)
