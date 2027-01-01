import { engineering } from '../src/renderer/utilities/attack-engineering'
import { penetrate } from '../src/renderer/utilities/attack-internal'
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
    process.exitCode = 1
    console.error(`FAIL ${name}`, error)
  }
}

const line = (id, type, threshold, overrides = {}) => ({
  id,
  ChanceToHit: threshold,
  ElectronicCTH: threshold,
  NumComponent: 1,
  mounted: 1,
  working: 1,
  design: { SDComponentID: id, ComponentTypeID: type, HTK: 1, ElectronicCTD: 100, Cost: 6, Size: 1, ComponentValue: 1, Crew: 0, Weapon: 0, ExplosionChance: 0, ...overrides },
})
const officer = (CommandType, skill = null, CommanderID = CommandType) => ({ CommandType, CommanderID, bonuses: skill == null ? [] : [{ BonusID: 28, BonusValue: skill }] })
const ship = (...components) => ({
  id: 1,
  ship: { ShipID: 1, RaceID: 7, FleetID: 3, CurrentCrew: 0, CurrentMaintSupplies: 0, Destroyed: 0, MothershipID: 0, AssignedMSID: 0, TractorParentShipID: 0, TractorTargetShipID: 0, TractorTargetShipyardID: 0 },
  shipClass: { Size: 100, Crew: 0, MaxDACRoll: components.length, ESMaxDACRoll: components.length, Commercial: 0 },
  rules: { SpecialNPRID: 2, NPR: 1 },
  fleet: { FleetID: 3, SystemID: 7, IncrementStartX: 40, IncrementStartY: -10, Speed: 1 },
  components,
  lossFlags: new Set(),
  losses: [],
  repairQueue: [],
  acid: [],
  contacts: {},
  formations: [],
  officers: [],
  orders: [],
  controls: [],
  assignments: [],
  decoys: [],
  recharges: [],
  chosen: [],
  stock: [],
  missiles: [],
})
const hit = (a, rolls, points = 1, electronic = false) => {
  const ctx = attackContext({ ships: [a], rolls })
  penetrate(ctx, a, points, electronic)

  return ctx
}

const pair = (msp) => {
  const first = line(101, 2, 3, { HTK: 2, Size: 1.5, ElectronicCTD: 60 })
  first.NumComponent = first.mounted = 2
  const a = ship(first, line(102, 31, 5, { HTK: 3, Size: 2, ComponentValue: 10 }), line(65737, 10, 6))
  a.shipClass.MaxDACRoll = a.shipClass.ESMaxDACRoll = 6
  a.ship.CurrentMaintSupplies = msp
  a.officers.push(officer(9, 1.2))

  return a
}

check('One copy left: reject 51, accept 50, save at 24 and spend the remaining point against HTK 3', () => {
  const a = pair(8)
  const ctx = hit(a, [2, 51, 2, 50, 24, 5, 100, 34], 3)
  assert.deepEqual([a.ship.CurrentMaintSupplies, a.components[0].working, a.losses, ctx.draws.length], [2, 1, [], 8])
})

check('A failed save at 25 loses the last copy without charging 6 MSP', () => {
  const a = pair(8)
  hit(a, [2, 50, 25, 5, 100, 34], 3)
  assert.deepEqual([a.ship.CurrentMaintSupplies, a.components[0].working, a.losses], [8, 0, [101]])
})

check('Exactly 6 MSP permits the save; 5 skips it', () => {
  const enough = pair(6)
  hit(enough, [2, 50, 24], 2)
  const short = pair(5)
  hit(short, [2, 50], 2)
  assert.deepEqual([enough.ship.CurrentMaintSupplies, enough.losses, short.ship.CurrentMaintSupplies, short.losses], [0, [], 5, [101]])
})

check('Decimal MSP pay two exact costs, including a zero HTK save', () => {
  const a = pair(0.3)
  Object.assign(a.components[0].design, { Cost: 0.1, HTK: 0 })
  a.components[1].design.Cost = 0.2
  hit(a, [2, 50, 24, 5, 100, 24], 3)
  assert.deepEqual([a.ship.CurrentMaintSupplies, a.losses], [0, []])
})

check('Three damage control points at 150 HS save on 3, not 4', () => {
  const a = ship(line(91, 26, 1, { ComponentValue: 3 }))
  a.shipClass.Size = 150
  a.ship.CurrentMaintSupplies = 12
  hit(a, [1, 100, 3])
  hit(a, [1, 100, 4])
  assert.deepEqual([a.ship.CurrentMaintSupplies, a.losses], [6, [91]])
})

check('The damage control cap precedes Engineering, so 60 saves', () => {
  const a = pair(6)
  a.components[1].design.ComponentValue = 40
  hit(a, [2, 50, 60], 2)
  assert.deepEqual([a.ship.CurrentMaintSupplies, a.losses], [0, []])
})

check('Resistance 61 spares the unit without a save; 60 threatens it', () => {
  const resisted = pair(8)
  hit(resisted, [2, 50, 61, 5, 100, 34], 3, true)
  const vulnerable = pair(8)
  hit(vulnerable, [2, 50, 60, 25, 5, 100, 34], 3, true)
  assert.deepEqual([resisted.ship.CurrentMaintSupplies, resisted.losses, vulnerable.losses], [8, [], [101]])
})

check('One point against HTK 3 threatens at 33 and stops at 34', () => {
  const a = pair(0)
  hit(a, [5, 100, 34])
  assert.equal(a.components[1].working, 1)
  hit(a, [5, 100, 33])
  assert.deepEqual(a.losses, [102])
})

for (const electronic of [false, true]) {
  check(`Twenty unavailable picks ${electronic ? 'end an electronic hit' : 'destroy the ship on the normal chart'} despite another working line`, () => {
    const a = pair(0)
    hit(a, [2, 50, ...(electronic ? [60] : []), ...Array(20).fill(2)], 3, electronic)
    assert.deepEqual([a.ship.Destroyed, a.components[1].working], [electronic ? 0 : 1, 1])
  })
}

check('The twentieth attempt can succeed and the next allocation starts a fresh count', () => {
  const a = pair(0)
  const rejects = Array(19).fill(2)
  a.components[0].working = 0
  hit(a, [...rejects, 6, 100, ...rejects, 5, 100, 33], 2)
  assert.deepEqual([a.losses, a.ship.Destroyed], [[65737, 102], 0])
})

check('Electronic eligibility still uses normal order, with stable ties and fractional design counts', () => {
  const a = ship(line(41, 2, 3), line(42, 2, 2), line(43, 2, 2))
  Object.assign(a.components[1], { NumComponent: 1.25, ElectronicCTH: 3 })
  hit(a, [2, 81, 2, 80], 1, true)
  assert.deepEqual(a.losses, [42])
})

check('A known zero electronic maximum takes the first normal threshold without a chart draw', () => {
  const a = ship(line(41, 2, 1), line(42, 11, 0))
  a.shipClass.ESMaxDACRoll = 0
  hit(a, [100], 1, true)
  assert.deepEqual(a.losses, [42])
})

check('An absent chart, missing threshold or unknown loss count stops before exhaustion', () => {
  for (const change of [(a) => { a.components = null }, (a) => { a.components[0].ChanceToHit = null }, (a) => { a.components[0].working = null }, (a) => { a.shipClass.MaxDACRoll = null }]) {
    const a = pair(0)
    change(a)
    const ctx = attackContext({ ships: [a], rolls: Array(20).fill(2) })
    assert.throws(() => penetrate(ctx, a, 1, false), (error) => Boolean(error.reason))
    assert.deepEqual([a.ship.Destroyed, a.losses, ctx.draws.length <= 1], [0, [], true])
  }
})

check('Crew retain the last survivor and boarding casualties compound in boarder-first order', () => {
  const a = ship(line(77, 2, 1, { Crew: 20, Size: 10 }))
  a.shipClass.Crew = 20
  a.ship.CurrentCrew = 4
  a.formations = [{ id: 1, raceId: 7, status: 0, elements: [{ units: 100 }] }, { id: 2, raceId: 8, status: 1, elements: [{ units: 100 }] }, { id: 3, raceId: 8, status: 0, elements: [{ units: 100 }] }]
  hit(a, [1, 100, 5, 5, 5])
  assert.deepEqual([a.ship.CurrentCrew, ...a.formations.map((row) => row.elements[0].units)], [1, 98, 95, 100])
})

check('A third of the hull and a half-strength boarding roll fall just short of killing one of six units', () => {
  const a = ship(line(77, 2, 1))
  a.shipClass.Size = 3
  a.formations = [{ id: 2, raceId: 8, status: 1, elements: [{ units: 6 }] }]
  hit(a, [1, 100, 5])
  assert.equal(a.formations[0].elements[0].units, 6)
})

check('Station loss removes the bonus even when the chief survives to the next hit', () => {
  const a = pair(8)
  hit(a, [6, 100, 25, 2, 2, 50, 21], 3)
  assert.deepEqual([a.officers.length, a.losses, a.ship.CurrentMaintSupplies], [1, [65737, 101], 8])
})

check('The CO gives the full bonus through 20 HS and half above that with command capacity', () => {
  const a = pair(0)
  a.officers = [officer(1, 1.4)]
  const ctx = attackContext({ ships: [a] })
  assert.equal(engineering(ctx, a), 1.2)
  a.components[2].design.ComponentValue = 0.9
  assert.equal(engineering(ctx, a), 1)
  a.shipClass.Size = 20
  assert.equal(engineering(ctx, a), 1.4)
})

check('Bridge and flag bridge test only their officers in post order', () => {
  const a = ship(line(18, 10, 1), line(225, 10, 2))
  a.officers = [officer(10), officer(12, null, 31), officer(1), officer(12, null, 32), officer(11)]
  hit(a, [1, 100, 2, 1, 2, 100, 1, 2], 2)
  assert.deepEqual(a.officers.map((row) => row.CommanderID), [1, 32, 11])
})

check('A failed magazine explosion still adds six points from the immediate children', () => {
  const a = ship(line(51, 5, 1, { ComponentValue: 10, ExplosionChance: 10 }), line(52, 22, 2, { ComponentValue: 30, Weapon: 1, HTK: 7 }))
  a.officers = [officer(9, 1.2)]
  a.stock = [{ MissileID: 4, Amount: 4 }, { MissileID: 6, Amount: 7 }]
  a.missiles = [{ MissileID: 4, Size: 1, ShipDecoy: 0, SecondStageID: 5, NumSS: 2, WarheadStrength: 2 }, { MissileID: 5, WarheadStrength: 3 }, { MissileID: 6, Size: 1, ShipDecoy: 1 }]
  hit(a, [1, 100, 801, 2, 100, 100], 2, true)
  assert.deepEqual([a.losses, a.stock.map((row) => row.Amount)], [[51, 52], [3, 7]])
})

check('With ten capacity left of thirty the loss fraction takes all three rounds', () => {
  const a = ship(line(51, 5, 1, { ComponentValue: 20 }), line(52, 22, 2, { ComponentValue: 10, Weapon: 1 }))
  a.stock = [{ MissileID: 4, Amount: 3 }]
  a.missiles = [{ MissileID: 4, Size: 1, ShipDecoy: 0, SecondStageID: 0 }]
  hit(a, [1, 100])
  assert.deepEqual(a.stock, [])
})

check('An exploding magazine rounds stock up per row and floors warheads separately', () => {
  const a = ship(line(51, 5, 1, { ComponentValue: 25, ExplosionChance: 10 }), line(52, 22, 2, { ComponentValue: 75, Weapon: 1, HTK: 11 }))
  a.officers = [officer(9, 1.2)]
  a.stock = [{ MissileID: 4, Amount: 5 }, { MissileID: 6, Amount: 1 }]
  a.missiles = [{ MissileID: 4, Size: 1, ShipDecoy: 0, SecondStageID: 5, NumSS: 2, WarheadStrength: 1.2 }, { MissileID: 5, WarheadStrength: 2 }, { MissileID: 6, Size: 1, ShipDecoy: 0, SecondStageID: 0, WarheadStrength: 1.8 }]
  hit(a, [1, 100, 800, 2, 100])
  assert.deepEqual([a.losses, a.stock], [[51, 52], [{ MissileID: 4, Amount: 3 }]])
})

check('Unknown second-stage strength cannot be dropped even on a failed explosion roll', () => {
  const a = ship(line(51, 5, 1, { ComponentValue: 10, ExplosionChance: 10 }))
  a.stock = [{ MissileID: 4, Amount: 1 }]
  a.missiles = [{ MissileID: 4, Size: 1, ShipDecoy: 0, SecondStageID: 5, NumSS: 2 }]
  assert.throws(() => hit(a, [1, 100, 1001]), (error) => error.reason === 'unknown-stock-design')
})

check('A zero save chance still spends its roll before the crew die', () => {
  const a = ship(line(15, 2, 1, { Crew: 20 }))
  a.shipClass.Crew = a.ship.CurrentCrew = 20
  a.ship.CurrentMaintSupplies = 6
  hit(a, [1, 100, 100, 5])
  assert.deepEqual([a.ship.CurrentCrew, a.ship.CurrentMaintSupplies, a.losses], [10, 6, [15]])
})

check('A power explosion adds four points to two unspent points at the exact chief threshold', () => {
  const a = ship(line(61, 18, 1, { HTK: 3, ExplosionChance: 10, MaxExplosionSize: 6 }), line(62, 2, 2, { HTK: 6 }))
  a.officers = [officer(9, 1.2)]
  hit(a, [1, 100, 800, 4, 2, 100], 5)
  assert.deepEqual(a.losses, [61, 62])
})

check('Weapon loss prunes upper slots but keeps missile choices', () => {
  const a = ship(line(71, 22, 1, { Weapon: 1 }))
  a.components[0].NumComponent = a.components[0].mounted = a.components[0].working = 2
  for (const slot of [1, 2]) {
    a.assignments.push({ WeaponID: 71, WeaponNum: slot })
    a.decoys.push({ LauncherID: 71, LauncherNum: slot })
    a.recharges.push({ WeaponID: 71, WeaponNumber: slot })
    a.chosen.push({ WeaponID: 71, WeaponNum: slot })
  }
  hit(a, [1, 100])
  assert.deepEqual([a.assignments.map((row) => row.WeaponNum), a.decoys.map((row) => row.LauncherNum), a.recharges.map((row) => row.WeaponNumber), a.chosen.length], [[1], [1], [1], 2])
})

check('The first surviving fire control can be numbered 2 rather than 1', () => {
  const a = ship(line(72, 25, 1))
  a.components[0].NumComponent = a.components[0].mounted = a.components[0].working = 2
  a.controls = [5, 2].map((FCNum) => ({ FCTypeID: 72, FCNum, OpenFire: 1 }))
  a.assignments = a.controls.map(({ FCTypeID, FCNum }) => ({ WeaponID: 71, WeaponNum: FCNum, FCTypeID, FCNum }))
  hit(a, [1, 100])
  assert.deepEqual([a.controls.map((row) => row.FCNum), a.assignments.map((row) => row.FCNum)], [[2], [2]])
})

check('A lost stabiliser cancels the pending launch for the entire fleet but not another fleet', () => {
  const ships = [ship(line(95, 29, 1)), ship(), ship()]
  for (const [index, a] of ships.entries()) {
    a.id = a.ship.ShipID = index + 1
    a.orders = [{ MoveActionID: 64 }, { MoveActionID: 133 }]
    a.fleetOrder = 133
  }
  ships[2].ship.FleetID = ships[2].fleet.FleetID = 4
  penetrate(attackContext({ ships, rolls: [1, 100] }), ships[0], 1, false)
  assert.deepEqual(ships.map((a) => [a.orders.length, a.fleetOrder]), [[0, 0], [0, 0], [2, 133]])
})

check('Transport, fuel, hold and shield flags defer capacity losses while stabilisation orders clear immediately', () => {
  const a = ship(...[3, 4, 12, 17, 27, 29].map((type, i) => line(90 + i, type, i + 1)))
  a.ship.CurrentShieldStrength = 7
  a.orders = [{ MoveActionID: 1 }, { MoveActionID: 217 }]
  hit(a, [1, 100, 2, 100, 3, 100, 4, 100, 5, 100, 6, 100], 6)
  assert.deepEqual([[...a.lossFlags], a.ship.CurrentShieldStrength, a.orders], [[3, 4, 12, 17, 27], 7, []])
})

// Fresh game 160, ship 271278, class 75854: the electronic chart ends at 29 on the missile control line. Eight engineering spaces give floor(1600 / 417.4173...) = 3.
check('Carl Skottsberg 001 saves the last electronic chart position for 18 of its 617 MSP', () => {
  const a = ship(line(18, 10, 1), line(25147, 31, 9), line(65736, 10, 10), line(174581, 24, 15), line(174582, 25, 39, { Cost: 18 }))
  for (const [i, count, threshold] of [[0, 1, 0], [1, 8, 0], [2, 1, 0], [3, 1, 5], [4, 16, 29]]) Object.assign(a.components[i], { mounted: count, working: count, NumComponent: count, ElectronicCTH: threshold })
  Object.assign(a.shipClass, { Size: 417.4173439338245, Crew: 449, MaxDACRoll: 375, ESMaxDACRoll: 29 })
  Object.assign(a.ship, { CurrentCrew: 449, CurrentMaintSupplies: 617 })
  a.officers = [officer(1), officer(8)]
  hit(a, [29, 100, 3], 1, true)
  assert.deepEqual([a.ship.CurrentMaintSupplies, a.components[4].working, a.losses], [599, 16, []])
})

console.log(`${passed} of ${total} internal damage checks passed`)
