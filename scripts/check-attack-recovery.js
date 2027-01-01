import { afterRecord, destroyShip, finishDamage, recover } from '../src/renderer/utilities/attack-recovery'
import { attackContext, effectiveSpeed } from '../src/renderer/utilities/attack-state'
import assert from './lib/bounded-assert'

let total = 0
let passed = 0
const check = (name, test) => {
  total++
  try {
    test()
    passed++
  } catch (error) {
    process.exitCode = 1
    console.error(`FAIL ${name}`, error)
  }
}

const part = (id, type, value, working = 1, mounted = 1, cost = 6, priority = 1) => ({ id, mounted, working, design: { SDComponentID: id, ComponentTypeID: type, ComponentValue: value, RechargeRate: 100, RepairPriority: priority, Cost: cost } })
const actor = (id = 1, fleet = id) => ({
  id,
  ship: { ShipID: id, RaceID: 1, FleetID: fleet, Destroyed: 0, ShieldsActive: 0, CurrentShieldStrength: 0, AutomatedDamageControl: 0, MaintenanceState: 0, OverhaulFactor: 1, Fuel: 200, CurrentCrew: 40, CurrentMaintSupplies: 12, MothershipID: 0, AssignedMSID: 0, TractorParentShipID: 0, TractorTargetShipID: 0, TractorTargetShipyardID: 0, LastShipDamageTime: 0 },
  shipClass: { Size: 100, Commercial: 0, MinimumSupplies: 10, MaxSpeed: 1000, ShieldStrength: 20, ArmourWidth: 10, ArmourThickness: 5, OtherRaceClassID: 0 },
  fleet: { FleetID: fleet, Speed: 0, UseMaximumSpeed: 0, IncrementStartX: 50, IncrementStartY: 60 },
  rules: { NPR: 0, SpecialNPRID: 0 },
  towHS: 0,
  components: [],
  controls: [],
  assignments: [],
  officers: [],
  acid: [],
  damage: [],
  damageOrder: [],
  repairQueue: [],
  lossFlags: new Set(),
  losses: [],
  contacts: {},
  formations: [],
  colonists: [],
  cargo: [],
  orders: [],
  operational: true,
})

check('A lost generator still protects the next hit until the batch ends', () => {
  const a = actor()
  a.ship.CurrentShieldStrength = 17
  a.ship.OverhaulFactor = 0.75
  a.components = [part(2, 12, 10, 1, 2), part(3, 3, 100, 1, 2)]
  a.lossFlags = new Set([12, 3])
  a.losses = [2, 3]
  const ctx = attackContext({ ships: [a], now: 30 })
  afterRecord(ctx, a, { count: 1, inward: 1 })
  assert.deepEqual([a.ship.CurrentShieldStrength, a.ship.Fuel, a.ship.LastShipDamageTime], [17, 200, 0])
  a.ship.CurrentShieldStrength -= 5
  finishDamage(ctx, a)
  assert.deepEqual([a.ship.CurrentShieldStrength, a.ship.Fuel, a.lossFlags.size, a.losses.length], [7.5, 100, 0, 0])
})

check('Recharge counts intact copies but uses the first class generator, even if disabled', () => {
  const a = actor()
  a.components = [part(1, 12, 10, 0), part(2, 12, 20)]
  const ctx = attackContext({ ships: [a] })
  recover(ctx, a, 5)
  assert.equal(a.ship.CurrentShieldStrength, 0)
  a.ship.ShieldsActive = 1
  a.ship.MaintenanceState = 2
  recover(ctx, a, 5)
  assert.equal(a.ship.CurrentShieldStrength, 0)
  a.ship.MaintenanceState = 0
  recover(ctx, a, 5)
  assert.equal(a.ship.CurrentShieldStrength, 0.5)
  a.ship.OverhaulFactor = 0.5
  recover(ctx, a, 200)
  assert.equal(a.ship.CurrentShieldStrength, 10)
})

check('A repaired generator starts recharging next increment', () => {
  const a = actor()
  a.ship.ShieldsActive = 1
  a.components = [part(1, 12, 10, 0)]
  a.repairQueue = [1]
  const ctx = attackContext({ ships: [a], rolls: [5] })
  recover(ctx, a, 60)
  assert.deepEqual([a.components[0].working, a.ship.CurrentShieldStrength], [1, 0])
  recover(ctx, a, 60)
  assert.equal(a.ship.CurrentShieldStrength, 6)
})

check('First affordable repair: 51 fails and 50 succeeds without replacing assignments', () => {
  const a = actor()
  a.components = [part(1, 15, 1, 0, 1, 7), part(2, 15, 1, 0), part(3, 15, 1, 0), part(4, 26, 10)]
  a.repairQueue = [1, 3, 2]
  const ctx = attackContext({ ships: [a], rolls: [51, 50] })
  recover(ctx, a, 60)
  assert.deepEqual([a.ship.CurrentMaintSupplies, a.repairQueue, ctx.draws.length], [12, [1, 3, 2], 1])
  recover(ctx, a, 60)
  assert.deepEqual([a.ship.CurrentMaintSupplies, a.repairQueue, a.components.map((row) => row.working), a.assignments], [0, [1, 2], [0, 0, 1, 1], []])
})

check('Automatic repair uses priority then damage order, with one entry per lost copy', () => {
  const a = actor()
  a.ship.AutomatedDamageControl = 1
  a.damageOrder = [1, 3, 2]
  a.components = [part(1, 15, 1, 0, 1, 6, 10), part(2, 10, 1, 0), part(3, 1, 5, 0, 2)]
  a.repairQueue = [1]
  const ctx = attackContext({ ships: [a], rolls: [1000] })
  recover(ctx, a, 12000)
  assert.deepEqual([ctx.draws.length, a.components[2].working, a.repairQueue], [1, 1, [3, 2, 1]])
  a.ship.CurrentMaintSupplies = 12
  recover(ctx, a, 12001)
  assert.deepEqual([ctx.draws.length, a.components[2].working, a.damageOrder], [1, 2, [1, 2]])
})

check('Disabled Main Engineering removes the chief bonus on a repair attempt', () => {
  const a = actor()
  a.components = [part(1, 15, 1, 0), part(65737, 10, 1, 0), part(3, 26, 10)]
  a.officers = [{ CommandType: 9, bonuses: [{ BonusID: 28, BonusValue: 1.2 }] }]
  a.repairQueue = [1]
  const ctx = attackContext({ ships: [a], rolls: [51, 100] })
  recover(ctx, a, 60)
  assert.equal(a.components[0].working, 0)
  a.components[1].working = 1
  recover(ctx, a, 60)
  assert.equal(a.components[0].working, 1)
})

check('Carrier pays component costs above reserve, then armour can spend the reserve', () => {
  const mother = actor(1)
  mother.ship.CurrentMaintSupplies = 14
  mother.components = [part(1, 43, 100)]
  const a = actor(2, 1)
  a.ship.MothershipID = 1
  a.components = [part(1, 1, 30, 0), part(2, 11, 2, 1, 1, 1)]
  a.repairQueue = [1]
  a.damage = [{ column: 2, depth: 1 }, { column: 4, depth: 2 }, { column: 7, depth: 5 }]
  const ctx = attackContext({ ships: [a, mother], rolls: [10, 120] })
  recover(ctx, a, 60, 'components')
  assert.deepEqual([a.ship.CurrentMaintSupplies, mother.ship.CurrentMaintSupplies], [4, 10])
  recover(ctx, a, 60, 'armour')
  assert.deepEqual([a.ship.CurrentMaintSupplies, mother.ship.CurrentMaintSupplies, a.damage.map((cell) => cell.depth)], [4, 6, [1, 1, 4]])
})

check('A carrier below its reserve takes the shortfall from the carried ship on success', () => {
  const mother = actor()
  mother.ship.CurrentMaintSupplies = 8
  const a = actor(2, 1)
  a.shipClass.Commercial = 1
  a.ship.MothershipID = 1
  a.ship.CurrentMaintSupplies = 20
  a.components = [part(1, 1, 50, 0)]
  a.repairQueue = [1]
  recover(attackContext({ ships: [mother, a], rolls: [10] }), a, 60)
  assert.deepEqual([a.ship.CurrentMaintSupplies, mother.ship.CurrentMaintSupplies, a.components[0].working], [6, 10, 1])
})

check('A damaged hangar blocks military support but a commercial ship can still draw it', () => {
  const mother = actor()
  mother.ship.CurrentMaintSupplies = 22
  mother.components = [part(1, 43, 100, 0)]
  const a = actor(2, 1)
  a.ship.MothershipID = 1
  a.ship.CurrentMaintSupplies = 0
  a.components = [part(1, 1, 1, 0)]
  a.repairQueue = [1]
  const ctx = attackContext({ ships: [mother, a], rolls: [10] })
  recover(ctx, a, 60)
  assert.equal(a.components[0].working, 0)
  a.shipClass.Commercial = 1
  recover(ctx, a, 60)
  assert.deepEqual([a.components[0].working, mother.ship.CurrentMaintSupplies], [1, 10])
})

check('Swarm repair spends no MSP and regeneration takes the first deepest column again', () => {
  const a = actor()
  a.rules.SpecialNPRID = 2
  a.ship.CurrentMaintSupplies = 0
  a.components = [part(1, 26, 10, 0)]
  a.repairQueue = [1]
  a.damage = [{ column: 8, depth: 4 }, { column: 3, depth: 2 }]
  const ctx = attackContext({ ships: [a] })
  recover(ctx, a, 25920)
  assert.deepEqual([a.ship.CurrentMaintSupplies, a.components[0].working, a.damage.map((row) => row.depth)], [0, 1, [1, 2]])
  recover(ctx, a, 4320)
  recover(ctx, a, 4320)
  assert.equal(a.damage[1].depth, 2)
  a.shipClass.OtherRaceClassID = 5
  recover(ctx, a, 432000)
  assert.equal(a.damage.length, 2)
  a.shipClass.OtherRaceClassID = 0
  recover(ctx, a, 432000)
  assert.deepEqual(a.damage, [])
})

check('Passenger berths count, troop losses round ties to even and hold loss compares with free tonnes', () => {
  const a = actor()
  a.components = [part(1, 50, 3), part(2, 27, 6), part(3, 4, 1000)]
  a.colonists = [{ amount: 3 }, { amount: 2 }]
  a.formations = [{ id: 1, commanderId: 7, elements: [{ units: 5, size: 1 }, { units: 7, size: 1 }] }]
  a.cargo = [{ kind: 'mineral', amount: 300 }]
  a.lossFlags = new Set([17, 27, 4])
  const ctx = attackContext({ ships: [a] })
  finishDamage(ctx, a)
  assert.deepEqual(a.colonists.map((row) => row.amount), [1, 1])
  assert.deepEqual(a.formations[0].elements.map((row) => row.units), [3, 3])
  assert.equal(a.cargo[0].amount, 200)
  a.components[1].working = 0
  a.lossFlags.add(27)
  ctx.boarding = true
  finishDamage(ctx, a)
  assert.equal(a.formations.length, 1)
  ctx.boarding = false
  a.lossFlags.add(27)
  finishDamage(ctx, a)
  assert.deepEqual(a.formations, [])
  assert.equal(ctx.events.at(-1).commander, 7)
})

check('Component cargo uses its quantity only in the free-space calculation', () => {
  const a = actor()
  a.components = [part(1, 4, 525)]
  a.cargo = [{ kind: 'component', amount: 3, unitTonnes: 150 }]
  a.lossFlags.add(4)
  finishDamage(attackContext({ ships: [a] }), a)
  assert.equal(a.cargo[0].amount, 1.5)
})

check('A surviving ship with an unknown load cannot resolve hold loss', () => {
  const a = actor()
  a.cargo = null
  a.lossFlags.add(4)
  assert.throws(() => finishDamage(attackContext({ ships: [a] }), a), (error) => error.reason === 'cargo-load')
})

check('An NPR stamps actual hits, not a penetration on a shield stop', () => {
  const a = actor()
  a.rules.NPR = 1
  const ctx = attackContext({ ships: [a], now: 100 })
  afterRecord(ctx, a, { count: 1, inward: 1, weapon: { SDComponentID: 10 } })
  ctx.now = 110
  afterRecord(ctx, a, { count: 1, inward: 0, missile: { MissileID: 2 } })
  assert.deepEqual([a.ship.LastBeamHitTime, a.ship.LastPenetratingDamageTime, a.ship.LastMissileHitTime, a.ship.LastShipDamageTime, a.fleet.LastFleetDamageTime], [100, 100, 110, 110, 110])
})

check('A penetration before the lethal hit still counts and the firing captain receives the kill', () => {
  const a = actor()
  const b = actor(2)
  b.ship.RaceID = 2
  b.officers = [{ CommandType: 1, CommanderID: 8 }]
  a.rules = { NPR: 1, SpecialNPRID: 2 }
  const ctx = attackContext({ ships: [a, b], now: 300 })
  destroyShip(ctx, a)
  afterRecord(ctx, a, { actor: 2, count: 2, inward: 10, penetratedAlive: true, weapon: { SDComponentID: 10 } })
  const kill = ctx.events.at(-1)
  assert.deepEqual([a.ship.LastPenetratingDamageTime, kill.actor, kill.commander, kill.tonnes, kill.commercial], [300, 2, 8, 5000, 0])
})

check('The killing record cannot slow survivors to the speed of a destroyed ship', () => {
  const powerless = actor()
  const survivor = actor(2, 1)
  powerless.components = [part(1, 1, 100, 0)]
  survivor.components = [part(1, 1, 100)]
  survivor.velocity = { x: 1000, y: 0 }
  const ctx = attackContext({ ships: [powerless, survivor], rolls: [25] })
  destroyShip(ctx, powerless)
  afterRecord(ctx, powerless, { count: 1, inward: 10 })
  assert.deepEqual([survivor.fleet.Speed, survivor.velocity.x], [1000, 1000])
})

check('A lone damaged ship slows down using loaded HS, without changing course', () => {
  const a = actor()
  a.components = [part(1, 1, 100, 1, 2)]
  a.ship.OverhaulFactor = 0.75
  a.ship.TractorTargetShipyardID = 42
  a.towHS = 50
  a.fleet.Speed = 1000
  a.velocity = { x: 600, y: 800 }
  const ctx = attackContext({ ships: [a] })
  afterRecord(ctx, a, { count: 1 })
  assert.deepEqual([a.fleet.Speed, a.velocity], [500, { x: 300, y: 400 }])
  a.ship.Fuel = 0
  afterRecord(ctx, a, { count: 1 })
  assert.equal(a.fleet.Speed, 1)
  a.rules.NPR = 1
  assert.equal(effectiveSpeed(ctx, a), 500)
})

check('A slow ship detaches with its passengers and tow, leaving its former fleet at ordered speed', () => {
  const a = actor()
  const other = actor(2, 1)
  const passenger = actor(3, 1)
  const tow = actor(4, 1)
  a.fleet.Speed = 900
  other.fleet.Speed = 900
  a.components = [part(1, 1, 100)]
  other.components = [part(1, 1, 100)]
  a.ship.TractorTargetShipID = 4
  tow.ship.TractorParentShipID = 1
  passenger.ship.MothershipID = 1
  a.towHS = 100
  const ctx = attackContext({ ships: [a, other, passenger, tow] })
  afterRecord(ctx, a, { count: 1 })
  assert.notEqual(a.ship.FleetID, other.ship.FleetID)
  assert.deepEqual([a.fleet.Speed, other.fleet.Speed, passenger.ship.FleetID, tow.ship.FleetID], [500, 900, a.ship.FleetID, a.ship.FleetID])
})

check('Recent damage detaches strictly below 90 percent and before 90000 seconds', () => {
  const a = actor()
  const b = actor(2, 1)
  a.components = [part(1, 1, 90, 1, 2)]
  b.components = [part(2, 1, 100)]
  const ctx = attackContext({ ships: [a, b], now: 89999 })
  finishDamage(ctx, a)
  assert.equal(a.ship.FleetID, 1)
  a.components[0].design.ComponentValue = 89.9
  ctx.now = 90000
  finishDamage(ctx, a)
  assert.equal(a.ship.FleetID, 1)
  a.ship.LastShipDamageTime = 1
  finishDamage(ctx, a)
  assert.notEqual(a.ship.FleetID, 1)
})

check('Destruction removes inbound guidance and acid, not missiles already fired', () => {
  const a = actor()
  const b = actor(2)
  b.ship.RaceID = 2
  b.controls = [{ TargetType: 1, TargetID: 1, OpenFire: 1 }]
  a.acid = [{ RemainingDamage: 3 }]
  a.contacts = { 2: { UniqueID: 31 } }
  b.orders = [{ MoveOrderID: 7, DestinationType: 2, DestinationID: 50 }, { MoveOrderID: 5, DestinationType: 6, DestinationID: 31 }, { MoveOrderID: 4, DestinationType: 2, DestinationID: 12 }]
  const ctx = attackContext({ ships: [a, b], rolls: [25] })
  const design = { SensorStrength: 0, ThermalStrength: 0, EMStrength: 0, NumDecoys: 0 }
  ctx.newSalvo({ design, origin: 2, targetType: 1, targetId: 1 }, 1)
  ctx.newSalvo({ design: { ...design, ThermalStrength: 1 }, origin: 2, targetType: 1, targetId: 1 }, 1)
  ctx.newSalvo({ design, origin: 1, targetType: 1, targetId: 2 }, 1)
  destroyShip(ctx, a)
  assert.deepEqual(ctx.salvos.map((salvo) => [salvo.id, salvo.origin, salvo.targetId]), [[2, 0, 0], [3, 1, 2]])
  assert.deepEqual([a.ship.Destroyed, a.acid, a.contacts, b.controls[0].TargetID, b.orders.map((order) => order.MoveOrderID)], [1, [], {}, 0, [4]])
  a.ship.ShieldsActive = 1
  a.components = [part(1, 12, 10)]
  recover(ctx, a, 100)
  assert.equal(a.ship.CurrentShieldStrength, 0)
})

check('Carried ships evacuate first, assigned ships survive and each officer tests only once', () => {
  const a = actor()
  const child = actor(2, 1)
  const independent = actor(3, 1)
  independent.components = [part(1, 1, 100)]
  independent.ship.AssignedMSID = 1
  independent.ship.TractorTargetShipID = 1
  independent.towHS = 100
  child.ship.MothershipID = 1
  a.officers = [{ CommanderID: 4, CommandType: 9 }, { CommanderID: 3, CommandType: 1 }, { CommanderID: 2, CommandType: 12 }, { CommanderID: 1, CommandType: 8, TransportShipID: 1 }]
  const ctx = attackContext({ ships: [a, child, independent], rolls: [50, 25, 1, 2, 2, 1] })
  destroyShip(ctx, a)
  destroyShip(ctx, a)
  assert.deepEqual([child.ship.Destroyed, child.pod.crew, a.pod.crew, a.pod.officers], [1, 30, 20, [1, 4]])
  assert.deepEqual(ctx.draws.slice(2).map((draw) => draw.commander), [1, 2, 3, 4])
  assert.deepEqual([independent.ship.Destroyed, independent.ship.AssignedMSID, independent.ship.TractorTargetShipID, independent.towHS, independent.fleet.Speed], [0, 0, 0, 0, 1000])
})

check('An officer alone keeps a pod, but a special race does not evacuate', () => {
  const a = actor()
  const b = actor(2)
  a.ship.CurrentCrew = 1
  a.officers = [{ CommanderID: 9, CommandType: 1 }]
  b.rules.SpecialNPRID = 2
  const ctx = attackContext({ ships: [a, b], rolls: [1, 1] })
  destroyShip(ctx, a)
  destroyShip(ctx, b)
  assert.deepEqual([a.pod.crew, a.pod.officers, b.pod], [0, [9], null])
})

console.log(`${passed} of ${total} recovery checks passed`)
