import { accuracy, beginFireIncrement, damageAtRange, fireDirect } from '../src/renderer/utilities/attack-direct'
import { attackContext } from '../src/renderer/utilities/attack-state'
import assert from './lib/bounded-assert'

let passed = 0
let total = 0
const compare = (name, value, expected) => {
  total++
  try {
    assert.deepEqual(value, expected, name)
    passed++
  } catch (error) {
    console.error(`FAIL ${name}`, error)
    process.exitCode = 1
  }
}

const laser = { SDComponentID: 11, ComponentTypeID: 15, Weapon: 1, BeamWeapon: 1, SpecialFunction: 0, SpinalWeapon: 0, TurretWeaponID: 0, IgnoreShields: 0, IgnoreArmour: 0, ElectronicOnly: 0, ArmourRetardation: 0, TrackingSpeed: 0, WeaponToHitModifier: 1, PowerRequirement: 3, RechargeRate: 4, NumberOfShots: 1, DamageOutput: 3, RangeModifier: 10000, MaxWeaponRange: 0, Cost: 2.6, NoMaintFailure: 1 }
const control = { SDComponentID: 12, ComponentTypeID: 19, ComponentValue: 40000, TrackingSpeed: 12000, ECCM: 2.8, SpecialFunction: 6 }
const particle = { ...laser, SDComponentID: 13, ComponentTypeID: 30, MaxWeaponRange: 150000, DamageOutput: 4, PowerRequirement: 8, RechargeRate: 6 }
const rail = { ...laser, ComponentTypeID: 35, NumberOfShots: 4, DamageOutput: 1, RangeModifier: 20000 }
const twin = { ...laser, ComponentTypeID: 45, TurretWeaponID: 100, TrackingSpeed: 6000, PowerRequirement: 0, RechargeRate: 0, NumberOfShots: 6, DamageOutput: 1, RangeModifier: 40000, WeaponToHitModifier: 0.5 }
const part = (design, copies = 1) => ({ design, id: design.SDComponentID, mounted: copies, working: copies })
const order = (FCNum = 1, TargetID = 2, TargetType = 1) => ({ FCNum, FCTypeID: 12, OpenFire: 1, FiredThisPhase: 0, TargetID, TargetType })
const mount = (WeaponID, FCNum = 1, WeaponNum = 1) => ({ FCTypeID: 12, FCNum, WeaponID, WeaponNum })
const charge = (WeaponID, RechargeRemaining, WeaponNumber = 1) => ({ WeaponID, WeaponNumber, RechargeRemaining })
const ship = (id, x) => ({
  id,
  ship: { ShipID: id, RaceID: id, FleetID: id, MothershipID: 0, FireDelay: 0, SensorDelay: 30, SyncFire: 0, Destroyed: 0, CurrentMaintSupplies: 2.6 },
  shipClass: { Size: 80 },
  fleet: { SystemID: 1, Xcor: x, Ycor: 0, Speed: 20000 },
  rules: { NoOverhauls: 1, SpecialNPRID: 0 },
  modifiers: { effectiveSpeed: 6000, racialTracking: 1000, tactical: 1, fireJammer: 0, trackingLimit: 50 },
  operational: true,
  components: [],
  controls: [],
  assignments: [],
  recharges: [],
  decoys: [],
  stock: [],
  damageOrder: [],
  repairQueue: [],
  officers: [],
  ciws: new Map(),
})
const setup = (rangeKm, rolls, weapon = laser, fc = control) => {
  const a = ship(1, 0)
  const target = ship(2, rangeKm)
  a.components.push(part(weapon), part(fc))
  a.controls.push(order())
  a.assignments.push(mount(weapon.SDComponentID))
  const ctx = attackContext({ ships: [a, target], rolls })
  ctx.planned = 5

  return { ctx, a, target }
}
const damage = (ctx) => ctx.hits.map((hit) => [hit.damage, hit.count])
const pending = (a) => a.recharges.map((row) => [row.WeaponID, row.RechargeRemaining])

for (const [range, roll, points] of [[10000, 7500, 3], [10000.9, 7499, 3], [10001, 7499, 2], [30000, 2500, 1]]) {
  const { ctx } = setup(range, [roll])
  fireDirect(ctx)
  compare(`laser damage at ${range} km`, damage(ctx), [[points, 1]])
}
{
  const { ctx, a } = setup(30000.01, [])
  fireDirect(ctx)
  compare('fractionally beyond weapon reach', [ctx.draws.length, pending(a), a.controls[0].FiredThisPhase], [0, [], 0])
}
{
  const { ctx, a } = setup(40000, [], particle)
  fireDirect(ctx)
  compare('a ship holds at control equality', [ctx.draws.length, pending(a)], [0, []])
}
{
  const { ctx } = setup(150000, [5000], particle, { ...control, ComponentValue: 300000 })
  fireDirect(ctx)
  compare('fixed range includes its last kilometre', damage(ctx), [[4, 1]])
  compare('fixed range has no damage beyond the limit', damageAtRange(ctx, particle, 150001), 0)
  compare('zero modifier has one point at contact', damageAtRange(ctx, { ...laser, RangeModifier: 0 }, 0), 1)
  compare('a decimal divisor of 1.4 leaves five whole points', damageAtRange(ctx, { ...laser, DamageOutput: 7 }, 14000), 5)
}
{
  const { ctx, a } = setup(10000, [4, 7500, 7501, 1, 10000], rail)
  a.rules.NoOverhauls = 0
  fireDirect(ctx)
  compare('two hits from four projectiles without ammunition', [damage(ctx), pending(a), ctx.draws.map((draw) => draw.sides)], [[[1, 2]], [[11, 3]], [50, 10000, 10000, 10000, 10000]])
  compare('a partial burst spends the mount', [a.controls[0].FiredThisPhase, ctx.events.filter((event) => event.type === 'direct-miss').length], [1, 2])
}
{
  const { ctx, a } = setup(10000, [3750, 3751, 1, 10000, 3750, 3751], twin)
  fireDirect(ctx)
  a.controls[0].FiredThisPhase = 0
  fireDirect(ctx)
  compare('twin mount spends six shots and leaves a zero-power lock', [damage(ctx), pending(a), ctx.draws.length], [[[1, 3]], [[11, 0]], 6])
  beginFireIncrement(ctx)
  compare('zero power lock clears without a reactor', pending(a), [])
}
{
  const { ctx, a } = setup(10000, [7501, 7500])
  a.components.push(part({ ...particle, SpecialFunction: 3, TurretWeaponID: 30, DamageOutput: 18 }))
  a.assignments.push(mount(13))
  fireDirect(ctx)
  compare('longest range first, both assigned mounts spend power on one control', [pending(a), damage(ctx)], [[[13, 8], [11, 3]], [[3, 1]]])
}
{
  const { ctx } = setup(10000, [1], { ...laser, ComponentTypeID: 34, TurretWeaponID: 223, IgnoreShields: 1 })
  fireDirect(ctx)
  const hit = ctx.hits[0]
  compare('turret passes its own meson flags with no inferred retardation', [hit.weapon.IgnoreShields, hit.weapon.ArmourRetardation, hit.radiation], [1, 0, 0])
}
{
  const { ctx, a, target } = setup(20000, [1875, 1876], { ...laser, NumberOfShots: 2 })
  target.modifiers.effectiveSpeed = 12000
  target.modifiers.fireJammer = 3.8
  fireDirect(ctx)
  compare('effective maximum and one excess jammer level', [damage(ctx), ctx.hits[0].chance], [[[1, 1]], 1875])
  a.modifiers.racialTracking = 20000
  compare('control caps racial tracking before the bonus', accuracy(ctx, a, laser, control, 24000, 20000, 1.5), 3750)
  compare('decimal tracking tie rounds 2.5 to two', accuracy(ctx, a, { ...laser, TrackingSpeed: 2 }, control, 4, 20000, 1.25), 2500)
  a.modifiers.tactical = 2
  compare('accuracy above unity is ignored and the threshold is uncapped', accuracy(ctx, a, { ...laser, WeaponToHitModifier: 1.5 }, control, 1, 10000), 15000)
}
{
  const { ctx, a, target } = setup(10000, [5, 7500])
  a.rules.NoOverhauls = 0
  target.operational = false
  target.modifiers.effectiveSpeed = 24000
  fireDirect(ctx)
  compare('exact MSP repairs even a normally maintenance-immune weapon', [a.ship.CurrentMaintSupplies, damage(ctx), pending(a)], [0, [[3, 1]], [[11, 3]]])
}
{
  const { ctx, a } = setup(10000, [5])
  a.rules.NoOverhauls = 0
  a.ship.CurrentMaintSupplies = 2.59
  fireDirect(ctx)
  compare('too little MSP loses the mount before discharge', [a.ship.CurrentMaintSupplies, a.components[0].working, a.assignments.length, pending(a), a.controls[0].FiredThisPhase], [2.59, 0, 0, [], 0])
}
{
  const { ctx, a } = setup(10000, [5, 4, 1])
  a.components[0] = part(laser, 2)
  a.assignments.push(mount(11, 1, 2))
  a.rules.NoOverhauls = 0
  a.ship.CurrentMaintSupplies = 2.59
  fireDirect(ctx)
  const blocked = ctx.events.filter((event) => event.type === 'direct-blocked').map((event) => event.slot)
  compare('a failure on copy one removes copy two before its maintenance draw', [a.assignments.map((row) => row.WeaponNum), blocked, ctx.draws.map((draw) => draw.sides), damage(ctx), pending(a), a.controls[0].FiredThisPhase], [[1], [2], [50], [], [], 0])
}
{
  const { ctx, a } = setup(10000, [7500])
  const partner = ship(3, 0)
  Object.assign(partner.ship, { SyncFire: 1, FleetID: 1, RaceID: 1, FireDelay: 1 })
  a.ship.SyncFire = 1
  ctx.ships.push(partner)
  fireDirect(ctx)
  compare('a synchronous partner with no orders holds the shot', [ctx.draws.length, pending(a)], [0, []])
  partner.ship.FireDelay = 0
  fireDirect(ctx)
  compare('fire resumes despite sensor delay', damage(ctx), [[3, 1]])
}
for (const block of ['closed', 'used', 'docked', 'delayed', 'lost-mount', 'lost-control', 'lost-target', 'destroyed', 'zero-tactical']) {
  const { ctx, a, target } = setup(10000, [])
  if (block === 'closed') a.controls[0].OpenFire = 0
  if (block === 'used') a.controls[0].FiredThisPhase = 1
  if (block === 'docked') a.ship.MothershipID = 10
  if (block === 'delayed') a.ship.FireDelay = 1
  if (block === 'lost-mount') a.components[0].working = 0
  if (block === 'lost-control') a.components[1].working = 0
  if (block === 'lost-target') target.ship.Destroyed = 1
  if (block === 'destroyed') a.ship.Destroyed = 1
  if (block === 'zero-tactical') a.modifiers.tactical = 0
  fireDirect(ctx)
  compare(`${block} prevents direct fire`, [ctx.draws.length, pending(a), damage(ctx)], [0, [], []])
}
{
  const { ctx, a } = setup(10000, [7500, 7501], rail, { ...control, ComponentValue: 20000 })
  a.components[0].design = { ...rail, NumberOfShots: 2 }
  const salvo = ctx.newSalvo({ x: 5000, y: 0, speed: 6600.9, design: { NumDecoys: 4 }, contacts: { 1: { updated: 0, seconds: 200 } } }, 3)
  a.controls[0] = order(1, salvo.id, 3)
  fireDirect(ctx)
  compare('designated salvo uses actual distance and capped tracking, with no decoy draw or immediate kill', [ctx.hits[0].salvo.id, ctx.hits[0].count, salvo.rounds.length, salvo.rounds[0].decoys, ctx.draws.length], [1, 1, 3, 4, 2])
}
{
  const { ctx, a, target } = setup(20000, [1, 3751], laser)
  a.components[1] = part(control, 2)
  a.components.push(part(particle))
  target.modifiers.fireJammer = 3
  const salvo = ctx.newSalvo({ x: 20000, y: 0, speed: 1, design: { NumDecoys: 0 } }, 1)
  a.controls.push(order(2, salvo.id, 3))
  a.assignments.push(mount(13, 2))
  fireDirect(ctx)
  compare('a later salvo order retains the preceding jammer penalty', [ctx.draws[1].chance, damage(ctx)], [3750, [[1, 1]]])
}
{
  const { ctx, a } = setup(10000, [])
  a.components.push(part(particle), part({ SDComponentID: 14, ComponentTypeID: 18, ComponentValue: 6 }))
  a.recharges.push(charge(13, 8), charge(11, 3))
  a.ciws.set(887, 1)
  const salvo = ctx.newSalvo({ design: { NumDecoys: 0 } }, 1)
  salvo.resolved = true
  ctx.seconds = 1
  beginFireIncrement(ctx)
  compare('planned time and a shared reactor budget, cheapest first', [pending(a), a.ciws.size, salvo.resolved], [[[13, 5]], 0, false])
  a.components[2].design = { ...particle, RechargeRate: 2.5 }
  beginFireIncrement(ctx)
  compare('the individual beam recharge rate also limits power', pending(a), [[13, 2.5]])
  beginFireIncrement(ctx)
  compare('the last half point clears at equality', pending(a), [])
}
{
  const { ctx, a } = setup(10000, [])
  a.components.push(part({ SDComponentID: 21, ComponentTypeID: 22, HangarReloadOnly: 0 }), part({ SDComponentID: 22, ComponentTypeID: 22, HangarReloadOnly: 1 }), part({ SDComponentID: 23, ComponentTypeID: 71, HangarReloadOnly: 1 }))
  a.recharges.push(charge(21, 5), charge(22, 5.75), charge(23, 0.5))
  a.rules.NPR = 1
  a.shipClass.MissileType = 4
  a.transfer = false
  beginFireIncrement(ctx)
  compare('regular launcher clears, box and decoy wait', pending(a), [[22, 5.75], [23, 0.5]])
  compare('a stationary box reload does not hold a neighbouring fleet', Boolean(a.missileSync), false)
  a.transfer = true
  beginFireIncrement(ctx)
  compare('transfer gives half a second in five', pending(a), [[22, 5.25]])
  const carrier = ship(57, 0)
  a.ship.MothershipID = carrier.id
  carrier.components.push(part({ SDComponentID: 18, ComponentTypeID: 10, ComponentValue: 1 }))
  carrier.officers.push({ CommandType: 1, bonuses: [{ BonusID: 7, BonusValue: 1.1 }] })
  ctx.ships.push(carrier)
  beginFireIncrement(ctx)
  compare('carrier reciprocal leaves a decimal remainder at 5.25 seconds', pending(a), [[22, 1e-28]])
  beginFireIncrement(ctx)
  compare('the next carrier increment clears it', pending(a), [])
  compare('partial progress sets the fleet hold even after the timer clears', a.missileSync, true)
}

{
  const { ctx, a } = setup(10000, [])
  const hub = ship(3, 0)
  hub.components.push(part({ SDComponentID: 65776, ComponentTypeID: 10 }))
  ctx.ships.push(hub)
  a.components.push(part({ SDComponentID: 21, ComponentTypeID: 22, HangarReloadOnly: 1 }))
  a.recharges.push(charge(21, 0.5))
  a.transfer = false
  beginFireIncrement(ctx)
  compare('a foreign hub gives no reload', pending(a), [[21, 0.5]])
  hub.ship.RaceID = 1
  beginFireIncrement(ctx)
  compare('a working hub of the same race reloads at the same position', pending(a), [])
}
{
  const { ctx, a } = setup(10000, [])
  a.components[0].design = { ...laser, ArmourRetardation: null }
  let incomplete = false
  try {
    fireDirect(ctx)
  } catch (error) {
    incomplete = error.reason === 'direct-weapon'
  }
  compare('an unknown damage profile is not a miss or an ordinary laser', [incomplete, ctx.draws.length, pending(a)], [true, 0, []])
}
{
  const { ctx, a } = setup(10000, [])
  a.components.push(part({ SDComponentID: 21, ComponentTypeID: 22, HangarReloadOnly: 0 }))
  a.ship.MothershipID = 56
  a.hangarBonus = 1.05
  a.recharges.push(charge(21, 10.5))
  beginFireIncrement(ctx)
  beginFireIncrement(ctx)
  compare('a decimal remainder survives two hangar increments', pending(a), [[21, 2e-28]])
}

const surface = (rolls) => {
  const target = ship(2, 20000)
  const g = { id: 8, raceId: 1, targetId: 2, systemId: 1, x: 0, y: 0, design: { ...laser, WeaponToHitModifier: 0.5 }, units: 3, timers: [5, 6], selection: 1, distribution: 1, rangeKm: 20000, controlRangeKm: 40000, tracking: 20000, eccm: 1, rechargeTime: 15, morale: 80, offence: 1, hostile: true, active: true, atPopulation: true, contactRangeKm: 20000 }
  const ctx = attackContext({ ships: [target], ground: [g], rolls })
  ctx.planned = 5
  beginFireIncrement(ctx)

  return { ctx, g, target }
}
{
  const { ctx, g } = surface([40, 41])
  fireDirect(ctx)
  compare('surface timer boundary and two d100 shots at 40 percent', [g.timers, ctx.draws.map((draw) => draw.sides), damage(ctx), ctx.hits[0].ground], [[1, 15, 15], [100, 100], [[1, 1]], 8])
}
{
  const { ctx, g, target } = surface([18, 19])
  target.modifiers.fireJammer = 2
  g.tracking = 10000
  g.offence = 1.2
  fireDirect(ctx)
  compare('surface tracking uses fleet speed, jammer, morale and ground command', damage(ctx), [[1, 1]])
}
{
  const { ctx, g } = surface([1, 1])
  g.controlRangeKm = 20000
  fireDirect(ctx)
  compare('surface spends timers and rolls even at zero chance', [g.timers, ctx.draws.length, damage(ctx)], [[1, 15, 15], 2, []])
}
for (const block of ['inactive', 'friendly', 'contact-range', 'live-range', 'docked', 'aboard', 'defence']) {
  const { ctx, g, target } = surface([])
  if (block === 'inactive') g.active = false
  if (block === 'friendly') g.hostile = false
  if (block === 'contact-range') g.contactRangeKm++
  if (block === 'live-range') target.fleet.Xcor++
  if (block === 'docked') target.ship.MothershipID = 19
  if (block === 'aboard') g.atPopulation = false
  if (block === 'defence') g.selection = 8
  fireDirect(ctx)
  compare(`${block} prevents a surface shot`, [g.timers, ctx.draws.length], [[1], 0])
}
console.log(`${passed} of ${total} direct fire checks passed`)
