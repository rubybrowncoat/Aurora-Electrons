import fs from 'node:fs'
import { Database } from 'bun:sqlite'
import { replayArmour } from '../src/renderer/utilities/armour-replay'
import { planIncrement } from '../src/renderer/utilities/attack-clock'
import { applyAttackBatch, resolveAttack } from '../src/renderer/utilities/attack-combat'
import { attackInputFile, attackParticipant, attackScenario } from '../src/renderer/utilities/attack-scenario'
import { loadAttackShip } from '../src/renderer/utilities/attack-ship-data'
import { attackContext, crossSection, effectiveSpeed, jammer, racialTracking, tactical } from '../src/renderer/utilities/attack-state'
import assert from './lib/bounded-assert'

let passed = 0
let total = 0
const check = async (label, run) => {
  total++
  try {
    await run()
    passed++
  } catch (error) {
    process.exitCode = 1
    console.error(`FAIL ${label}`, error)
  }
}
const scope = { GameID: 160, RaceID: 904, GameTime: 100 }
const hull = { armour: 'grid', width: 3, thickness: 2, sizeHS: 200, shields: 0, crew: 10, msp: 0, damage: '0', vx: 0, vy: 0, y: 0 }
const side = (x, mounts = [], changes = {}) => attackParticipant({ source: 'manual', edits: { ...hull, x, ...changes }, mounts })
const scene = (gun, target = side(10000), changes = {}) => attackScenario(scope, side(0, gun ? [gun] : [], changes), target, '')
const beam = (kind = 'particle', damage = 2, shots = 1) => ({ kind, values: { damage, count: 1, shots, rangeKm: 20000, tracking: 2000, controlRangeKm: 20000, powerDeficit: 0 } })
const order = { TargetType: 1, TargetID: 2, OpenFire: 1 }
const gunSettings = () => ({ weapon: { PowerRequirement: 3, RechargeRate: 3, WeaponToHitModifier: 1 }, control: { ECCM: 0 }, order })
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
const options = (rolls) => ({ rolls, attacker: { ...actor(1), mounts: [gunSettings()] }, target: actor(2) })
const run = (input, config) => {
  const result = resolveAttack(input, config)
  assert.equal(result.stopped, null, JSON.stringify(result.stopped))

  return result
}
const events = (result, type) => result.events.filter((row) => row.type === type)
const part = (id, type, value, extra = {}) => ({ id, mounted: 1, working: 1, NumComponent: 1, ChanceToHit: 1, ElectronicCTH: 1, design: { SDComponentID: id, ComponentTypeID: type, ComponentValue: value, HTK: 1, Crew: 4, Cost: 5, ExplosionChance: 0, Weapon: 0, ElectronicCTD: 100, ...extra } })
const missile = { MissileID: 19, Size: 4, Speed: 2000, Endurance: 15, MaxRange: 30000, MaxDetonationRange: 0, WarheadStrength: 4, RadDamage: 4, MultipleWarheads: 2, NumDecoys: 0, ShipDecoy: 0, SecondStageID: 0, NumSS: 0, GroundShots: 0, LaserWarhead: 0, ATG: 1, Retargeting: 0, Lurker: 0, MissileECM: 0, ECCM: 0, SensorRange: 0, SensorStrength: 0, ThermalStrength: 0, EMStrength: 0 }
const sensor = (raceId) => ({ raceId, systemId: 1, x: 0, y: 0, activeRange: 200000, resolution: 1, eccm: 0, thermal: 0, em: 0 })
const incoming = (changes = {}) => ({ id: 8, origin: 1, raceId: 1, systemId: 1, x: 0, y: 0, lastX: 0, lastY: 0, speed: 2000, endurance: 15, design: missile, targetType: 1, targetId: 2, method: 1, detonation: 0, modifier: 1, contacts: {}, rounds: [{ id: 5, decoys: 0 }], ...changes })

await check('a partial burst at half control range produces the same two cells as the landed-hit editor', () => {
  const file = JSON.parse(attackInputFile(scene(beam('particle', 2, 2))))
  const plan = options([5000, 5001, 3])
  const result = run(file, plan)
  const target = result.ships[1]
  const replay = replayArmour({ target: { width: 3, thickness: 2, damage: [], sizeHS: 200, shields: 0, noArmour: false }, shots: [{ family: 'particle', damage: 2, column: 3, intensityRolls: null, retardation: null, retardationRolls: [] }] })

  assert.equal(replay.ok, true)
  assert.deepEqual(replay.final.depths, [0, 0, 2])
  assert.deepEqual(target.damage, [{ column: 3, depth: replay.final.depths[2] }])
  assert.deepEqual(events(result, 'hull-hit').map((hit) => [hit.newBreaches, hit.inward]), [[1, 0]])
  assert.deepEqual(result.draws.map(({ sides }) => sides), [10000, 10000, 3])
  assert.deepEqual([file.target.values.damage, plan.attacker.components, order.OpenFire], [[], [], 1])
  assert.deepEqual(run(file, plan).events, result.events)
})

await check('ship velocity changes the firing range, not the tracking speed argument', () => {
  const input = scene(beam(), side(10000, [], { vx: 1000 }))
  const plan = options([2501])
  const result = run(input, plan)

  assert.deepEqual(events(result, 'direct-fired').map((e) => [e.rangeKm, e.speed, e.chance]), [[15000, 1, 2500]])
  assert.deepEqual(result.ships[1].damage, [])
  assert.equal(result.ships[0].recharges[0].RechargeRemaining, 3)
})

await check('a fired round moves next increment, CIWS spends one mount and the survivor rolls both warheads', () => {
  const tube = { kind: 'launcher', payload: 'multiple', values: { count: 2, rounds: 2, reload: 0, speed: 2000, endurance: 15, warheads: 2, damage: 4, controlRangeKm: 30000 } }
  const target = side(10000, [{ kind: 'ciws', values: { count: 1, shots: 1, tracking: 2000 } }])
  const input = scene(tube, target)
  const config = options([5000, 5, 6, 3])
  config.attacker.mounts = [{ weapon: { ComponentValue: 4, RateOfFire: 15 }, control: { ECCM: 0, Resolution: 1 }, order, missile }]
  config.target.mounts = [{ weapon: { ECCM: 0 } }]
  config.target.modifiers = { effectiveSpeed: 4000 }
  config.sensors = [sensor(1), sensor(2)]
  config.increments = [{ seconds: 5 }, { seconds: 5 }]
  const result = run(input, config)

  assert.deepEqual(events(result, 'launch-fired').map((row) => row.time), [105, 105])
  assert.deepEqual(events(result, 'flight-arrive').map((row) => row.time), [110])
  assert.deepEqual(events(result, 'defence-kill').map((row) => row.missile), [1])
  assert.deepEqual(events(result, 'impact-salvo').map((row) => [row.count, row.warheads, row.landed]), [[1, 2, 1]])
  assert.deepEqual(result.ships[1].damage, [{ column: 3, depth: 1 }, { column: 1, depth: 1 }])
  assert.deepEqual([result.salvos.length, result.ships[0].stock.length, result.ships[0].recharges.map((r) => r.RechargeRemaining)], [0, 0, [10, 10]])
})

await check('the arrival before a first detection cannot use it, and an exhausted miss cannot roll again', () => {
  const plan = options([6, 6])
  plan.target.contacts = { 1: { active: 100 } }
  plan.target.modifiers = { effectiveSpeed: 4000 }
  plan.salvos = [incoming({ endurance: 5, design: { ...missile, Retargeting: 1 } })]
  plan.increments = [{ seconds: 5 }, { seconds: 5 }]
  plan.sensors = [sensor(1), sensor(2)]
  const result = run(scene(null), plan)

  assert.deepEqual(events(result, 'impact-salvo').map((e) => [e.time, e.retained]), [[105, 1]])
  assert.deepEqual([result.salvos.length, result.draws.length, plan.salvos[0].endurance], [0, 2, 5])
  assert.equal(events(result, 'salvo-removed').at(-1).reason, 'exhausted')
})

await check('a missile disables the gun before the end pass and repairs cannot restore its assignment', () => {
  const plan = options([1, 1, 1, 100, 5, 1])
  const target = plan.target
  target.contacts = { 1: { active: 100 } }
  target.ship.AutomatedDamageControl = 1
  target.shipClass.MaxDACRoll = 1
  const gun = part(91, 45, 0, { Weapon: 1, BeamWeapon: 1, RepairPriority: 1, Cost: 1 })
  target.components = [gun, part(92, 19, 40000)]
  target.controls = [{ ...order, TargetID: 1, FCTypeID: 92, FCNum: 1, FiredThisPhase: 0, PointDefenceMode: 0 }]
  target.assignments = [{ FCTypeID: 92, FCNum: 1, WeaponID: 91, WeaponNum: 1 }]
  plan.salvos = [incoming({ design: { ...missile, MultipleWarheads: 1, WarheadStrength: 1, RadDamage: 1 } })]
  const result = run(scene(null, side(10000, [], { armour: 'none', msp: 2 })), plan)

  assert.deepEqual(events(result, 'internal-loss').map((e) => e.component), [91])
  assert.deepEqual([result.ships[1].components[0].working, result.ships[1].ship.CurrentMaintSupplies, result.ships[1].ship.CurrentCrew], [1, 0, 8])
  assert.deepEqual([result.ships[1].assignments, events(result, 'direct-fired')], [[], []])
  assert.deepEqual([target.components[0].working, target.assignments.length], [1, 1])
})

await check('acid strips before grouped fire, ticks once per eligible phase and then penetrates a hole', () => {
  const plan = options([1, 3, 1, 1, 5])
  const gun = beam('bio-acid')
  const input = scene(gun, side(10000, [], { thickness: 3 }))
  plan.attacker.mounts[0].weapon.RangeModifier = 10000
  plan.target.components.push(part(61, 31, 1))
  plan.target.shipClass.MaxDACRoll = 1
  plan.increments = [{ seconds: 5 }, { seconds: 60, globalFire: false }, { seconds: 60 }]
  const first = run(input, plan)
  assert.deepEqual(first.ships[1].damage, [{ column: 3, depth: 3 }])
  assert.deepEqual(events(first, 'hull-acid-tick').map((e) => [e.time, e.inward]), [[225, false]])
  assert.equal(first.pending.burns, 1)
  plan.increments.push({ seconds: 60 })
  const last = run(input, plan)
  assert.deepEqual(events(last, 'hull-acid-tick').map((e) => [e.time, e.inward]), [[225, false], [285, true]])
  assert.deepEqual([last.pending.burns, last.ships[1].components[0].working, last.ships[1].ship.CurrentCrew], [0, 0, 8])
})

await check('a due burn opens a hole before the already collected hit is applied', () => {
  const plan = options([1, 2, 1, 1, 5])
  plan.target.acid = [{ ArmourColumn: 2, RemainingDamage: 1, PointOfDamageTime: 5, LastDamageTime: 100 }]
  plan.target.components = [part(61, 31, 1)]
  plan.target.shipClass.MaxDACRoll = 1
  const result = run(scene(beam('particle', 1), side(10000, [], { damage: '2:1' })), plan)

  assert.deepEqual(events(result, 'hull-hit').map((e) => e.inward), [1, 0])
  assert.equal(result.ships[1].components[0].working, 0)
})

await check('destruction stops subsequent hits but not a previously launched return strike', () => {
  const plan = options([1, 1, ...Array(20).fill(1), 25, 1, 2])
  plan.increments = [{ seconds: 5 }, { seconds: 5 }]
  plan.target.components = [{ ...part(50, 31, 1), working: 0 }]
  plan.target.shipClass.MaxDACRoll = 1
  plan.attacker.contacts = { 2: { active: 100 } }
  plan.sensors = [sensor(2)]
  plan.salvos = [incoming({ x: 10100, speed: 1000, design: { ...missile, Speed: 1000, MultipleWarheads: 1, WarheadStrength: 1, RadDamage: 1 }, targetId: 1, origin: 2, raceId: 2 })]
  const result = run(scene(beam('particle', 1, 2), side(10100, [], { armour: 'none' }), { x: 100 }), plan)

  assert.deepEqual([result.now, result.ships[1].ship.Destroyed, result.ships[1].pod.crew], [110, 1, 5])
  assert.deepEqual(events(result, 'hull-hit').map((e) => [e.actor, e.time]), [[2, 105], [1, 110]])
  assert.deepEqual(result.ships[0].damage, [{ column: 2, depth: 1 }])
})

await check('two existing burns allocate by first appearance rather than actor order', () => {
  const plan = options([1, 1, 5, 1, 1, 10])
  const input = scene(null)
  for (const [index, a] of [plan.attacker, plan.target].entries()) {
    a.components.push(part(61, 31, 1))
    a.shipClass.MaxDACRoll = 1
    a.acid = [{ ArmourColumn: 0, RemainingDamage: 1, PointOfDamageTime: 5, LastDamageTime: 100, BurnOrder: 2 - index }]
  }
  plan.increments = [{ seconds: 5, globalFire: true }]
  const result = run(input, plan)

  assert.deepEqual(events(result, 'internal-casualties').map((e) => [e.actor, e.killed]), [[2, 2], [1, 3]])
  delete plan.target.acid[0].BurnOrder
  assert.equal(resolveAttack(input, plan).stopped.reason, 'acid-order')
})

await check('an exhausted retained salvo cannot mask a 50-second arrival in a long increment', () => {
  const plan = options([1, 2])
  plan.target.contacts = { 1: { active: 100 } }
  plan.sensors = [sensor(1)]
  plan.increments = [{ seconds: 300 }]
  plan.salvos = [incoming({ x: 100000, resolved: true, endurance: 0 }), incoming({ id: 9, rounds: [{ id: 6, decoys: 0 }], endurance: 100, design: { ...missile, MultipleWarheads: 1, WarheadStrength: 1, RadDamage: 1 } })]
  const result = run(scene(null, side(100000)), plan)

  assert.deepEqual([result.now, events(result, 'increment-planned')[0].planned, result.draws.length], [150, 50, 2])
})

await check('an existing design accepts a distinct order on the second control but not a conflicting first order', () => {
  const plan = options([1, 2])
  plan.attacker.components = [{ ...part(9, 19, 20000, { TrackingSpeed: 2000, ECCM: 0 }), working: 2, mounted: 2, NumComponent: 2 }]
  plan.attacker.controls = [{ FCTypeID: 9, FCNum: 1, OpenFire: 0, FiredThisPhase: 0, PointDefenceMode: 0 }]
  const mount = plan.attacker.mounts[0]
  mount.control = { SDComponentID: 9 }
  mount.order = { ...order, FCNum: 2 }
  const input = scene(beam())
  const result = run(input, plan)

  assert.deepEqual(events(result, 'direct-fired').map((e) => e.controlSlot), [2])
  mount.order.FCNum = 1
  assert.equal(resolveAttack(input, plan).stopped.reason, 'conflicting-order')
})

await check('two STO formations keep separate timers and element identities across runs', () => {
  const sto = { kind: 'sto', values: { reload: 0, count: 1, rangeKm: 20000, tracking: 2000, controlRangeKm: 20000 } }
  const input = attackScenario(scope, side(0, [sto, sto]), side(10000), '')
  const plan = options([50, 50, 1, 2])
  const weapon = { SDComponentID: 33, ComponentTypeID: 30, SpecialFunction: 0, Weapon: 1, BeamWeapon: 1, SpinalWeapon: 0, TurretWeaponID: 0, IgnoreShields: 0, IgnoreArmour: 0, ElectronicOnly: 0, ArmourRetardation: 0, MaxWeaponRange: 20000, DamageOutput: 1, NumberOfShots: 1 }

  plan.attacker.mounts = [41, 42].map((id) => ({ weapon, ground: { id, targetId: 2, selection: 2, timers: [], x: 0, y: 0, active: true, hostile: true, atPopulation: true, contactRangeKm: 10000, morale: 100, offence: 1, eccm: 0, rechargeTime: 10 } }))
  const result = run(input, plan)

  assert.deepEqual(result.ground.map((g) => [g.id, g.timers]), [[41, [10]], [42, [10]]])
  assert.deepEqual(events(result, 'direct-ground-fired').map((e) => e.ground), [41, 42])
  assert.deepEqual(plan.attacker.mounts.map((m) => m.ground.timers), [[], []])
  assert.deepEqual(run(input, plan).events, result.events)
})

await check('an assumed range must not move a known target away from its escort', () => {
  const input = attackScenario(scope, side('', [], { y: '' }), side(5000, [], { y: 500 }), 3000)
  const plan = options([])
  plan.support = [{ side: side(5000, [], { y: 500 }), inputs: actor(3) }]
  assert.equal(resolveAttack(input, plan).stopped.reason, 'missing-bearing')
  const result = run(input, { ...plan, bearingDegrees: 0 })

  assert.deepEqual(result.ships.map((a) => [a.fleet.Xcor, a.fleet.Ycor]), [[2000, 500], [5000, 500], [5000, 500]])
})

await check('explicitly unknown stock, charge, burns, queue and grid cannot become a known empty state', () => {
  for (const key of ['stock', 'recharges', 'acid', 'repairQueue', 'damage']) {
    const plan = options([1, 2])
    plan.target[key] = null
    const result = resolveAttack(scene(beam()), plan)
    assert.equal(result.stopped.reason, key === 'damage' ? 'armour-damage' : `unknown-${key}`)
  }
})

await check('time bands, manual limit and the five one-second subpulses', () => {
  for (const [seconds, subPulse, expected, actual] of [[60, 0, 5, 60], [65, 0, 10, 60], [205, 0, 20, 200], [401, 0, 60, 360], [1201, 0, 120, 1200], [3601, 0, 360, 3600], [10801, 0, 900, 10800], [28801, 0, 1800, 28800], [86401, 0, 7200, 86400], [432001, 0, 21600, 432000], [2500, 5, 5, 2500], [2505, 5, 120, 2400]]) {
    const ctx = attackContext()
    planIncrement(ctx, { seconds, subPulse })
    assert.deepEqual([ctx.seconds, ctx.planned], [expected, actual])
  }
  const plan = options([])
  plan.increments = [{ seconds: 5, oneSecond: true, interruptAfter: 2 }, { seconds: 60, interruptAfter: 9 }]
  const result = run(scene(null), plan)
  assert.deepEqual(events(result, 'increment-end').map((e) => e.elapsed), [5, 10])
  assert.equal(result.now, 115)
})

await check('a ready control cuts a long increment to five seconds before firing', () => {
  const plan = options([5001])
  plan.increments = [{ seconds: 3600 }]
  const result = run(scene(beam()), plan)
  assert.deepEqual([result.now, result.ships[0].recharges[0].RechargeRemaining], [105, 3])
})

await check('the same display identity groups like damage without aggregating fractional overflow', () => {
  const a = { ...actor(1), id: 1, losses: [], lossFlags: new Set(), damage: [], acid: [] }
  Object.assign(a.ship, { CurrentShieldStrength: 1.75, ShipName: 'Copper' })
  Object.assign(a.shipClass, { ArmourThickness: 3, ArmourWidth: 3, NoArmour: 0, Size: 200 })
  const ctx = attackContext({ ships: [a], rolls: [3] })
  const record = { targetId: 1, actor: 2, missile, damage: 1.5, count: 1 }
  ctx.hit(record)
  ctx.hit(record)
  assert.equal(ctx.hits[0].count, 2)
  applyAttackBatch(ctx)
  assert.deepEqual(events(ctx, 'hull-hit').map((hit) => [hit.shieldSpent, hit.armourPoints]), [[1.5, 0], [0.25, 1]])
  assert.deepEqual(a.damage, [{ column: 3, depth: 1 }])
})

await check('damage changes engine and cloak performance and disables the first matching jammer', () => {
  const a = actor(2)
  a.shipClass.Size = 40
  a.shipClass.ClassCrossSection = 5
  a.components = [part(1, 1, 60), part(2, 46, 1), part(3, 20, 4, { TechTypeID: 194 }), part(4, 20, 9, { TechTypeID: 194 })]
  a.towHS = 20
  const ctx = attackContext()
  assert.deepEqual([effectiveSpeed(ctx, a), crossSection(ctx, a), jammer(ctx, a, 194)], [1000, 5, 4])
  a.components[0].working = a.components[1].working = a.components[2].working = 0
  assert.deepEqual([effectiveSpeed(ctx, a), crossSection(ctx, a), jammer(ctx, a, 194)], [1, 40, 0])
  a.ship.CrewMorale = 0.8
  a.officers = [{ CommandType: 1, bonuses: [{ BonusID: 21, BonusValue: 1.2 }] }, { CommandType: 11, bonuses: [{ BonusID: 21, BonusValue: 1.25 }] }]
  a.technologies = [{ TechTypeID: 5, DevelopCost: 10, AdditionalInfo: 3000.9 }, { TechTypeID: 5, DevelopCost: 1, AdditionalInfo: 4000 }]
  assert.deepEqual([Math.round(tactical(ctx, a) * 100), racialTracking(ctx, a)], [88, 3000])
})

await check('unknowns and limits stop the calculation instead of manufacturing a hit or a kill', () => {
  const input = scene(beam(), side(10000, [], { armour: 'none' }))
  const result = resolveAttack(input, options([1]))
  assert.deepEqual([result.stopped.reason, result.ships[1].ship.Destroyed, result.draws.length], ['unknown-damage-chart', 0, 1])
  assert.equal(resolveAttack(input, options([])).stopped.reason, 'missing-roll')
  assert.equal(resolveAttack(input, options([0])).stopped.reason, 'invalid-roll')
  assert.equal(resolveAttack(input, { ...options([]), limit: 1 }).stopped.reason, 'work-limit')
  assert.equal(resolveAttack(input, { ...options([]), cancelled: () => true }).stopped.reason, 'cancelled')
  const observed = { ...input, target: { ...input.target, source: 'observed', basis: { observed: { maxSpeed: 100000 } } } }
  const guessed = options([1])
  delete guessed.target.equipmentComplete
  assert.equal(resolveAttack(observed, guessed).stopped.reason, 'unconfirmed-loadout')
})

const fresh = 'saves/AuroraDB-330-fresh.db'
if (!fs.existsSync(fresh)) {
  console.log(`SKIP ${fresh} is missing`)
} else {
  await check('a five-point lance crosses four saved layers and the second chart point selects Engineering', async () => {
    const db = new Database(fresh, { readonly: true })
    const database = {
      async query (sql, { replacements }) {
        const params = {}
        const query = sql.replace(/:(\w+)/g, (key, name) => {
          if (Array.isArray(replacements[name])) return replacements[name].join(',')
          params[key] = replacements[name]

          return key
        })

        return [db.query(query).all(params)]
      },
    }
    try {
      const fit = await loadAttackShip(database, scope, 271278)
      const target = attackParticipant({ source: 'ship', basis: { fit }, edits: { x: 10000, y: 0, vx: 0, vy: 0 }, mounts: [] })
      const plan = options([1, 67, 2, 100, 3])
      plan.attacker.mounts[0].order = { ...order, TargetID: 271278 }
      plan.target = {}
      const input = scene(beam('lance', 5), target)
      const missing = resolveAttack(input, { ...plan, target: { officers: null } })
      assert.equal(missing.stopped?.reason, 'unknown-officers')
      const result = run(input, plan)
      const ship = result.ships[1]

      assert.deepEqual(events(result, 'internal-saved').map((e) => [e.component, e.threshold, e.cost]), [[25147, 3, 10]])
      assert.deepEqual([ship.damage, ship.ship.CurrentMaintSupplies, ship.ship.CurrentCrew], [[{ column: 67, depth: 4 }], 607, 449])
      assert.deepEqual([fit.damage, fit.ship.CurrentMaintSupplies, fit.components.find((part) => part.id === 25147).working], [[], 617, 8])
      assert.equal(db.query('select CurrentMaintSupplies from FCT_Ship where GameID = 160 and RaceID = 904 and ShipID = 271278').get().CurrentMaintSupplies, 617)
      assert.equal(resolveAttack({ ...input, scope: { ...scope, RaceID: 905 } }, plan).stopped.reason, 'participant-scope')
    } finally {
      db.close()
    }
  })
}
console.log(`${passed} of ${total} integrated ship attack checks passed`)
