/*
  Checks which weapons of a race's ships can fire next and what stops the others (src/renderer/utilities/weapon-readiness.js): assignment, ammunition, recharge, target, the holds on a ship and surface-to-orbit elements.

  bun scripts/check-weapon-readiness.js

  Expected values come from the rules stated here, worked by hand on the stored figures named in each case, and from SQL on three played saves, never from the module:
  - A weapon without an assignment row is unassigned. One whose control design is not in the save is unknown. An open fire order elsewhere on the ship changes neither.
  - Beam weapons recharge once each 5 s from one shared amount of reactor power, the lowest requirement first, each by its own rate at most. A launcher gains 5 s, times the carrier's bonus aboard one; a box launcher gains nothing outside a hangar and 0.5 s at a transfer point.
  - A carrier's bonus is its strike group commander's in full while its Primary Flight Control works, times half its captain's while its bridge works. Neither needs the other.
  - What the save does not hold leaves a weapon unknown where it decides the answer. It never blocks one.
  - A beam reaches its own range included and its fire control's range excluded.
  - A target is known by a contact the race holds now or a waypoint of its own, and by nothing else.
  - The checklist (src/renderer/utilities/readiness-view.js, src/renderer/components/readiness/) holds each weapon once, in a row with those of the same design, state, reasons and missile, and shows no row of another race, save or fleet than the one open.

  Every planted row is written to a copy of a save in the temp folder and rolled back after its check. A save that is not there is reported as skipped. Prints `N of N weapon readiness checks passed`; exit code 1 when a check fails.
*/
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { Database } from 'bun:sqlite'
import Vue from 'vue'
import AsyncComputed from 'vue-async-computed'
import { copiesText, fleetChecklist, splitCopies } from '../src/renderer/utilities/readiness-view'
import { arrivalDefended, beamSteps, carrierRate, fleetReadiness, loadFleetWeapons, loadSurfaceWeapons, sharedStock, shipHolds, shipParts, surfaceReadiness, syncDelays, targetState, weaponSlots, weaponStates } from '../src/renderer/utilities/weapon-readiness'
import assert from './lib/bounded-assert'
import { instantiate, loadPage } from './lib/page-loader'
import { attrsOf, renderTree, treeOf } from './lib/vue-render'

let checks = 0
let passed = 0
const check = async (name, test) => {
  checks++
  try {
    await test()
    passed++
  } catch (error) {
    console.error(`FAIL ${name}`, error)
    process.exitCode = 1
  }
}

// ---------- hand-worked rows ----------

const [BEAM, LAUNCHER, BEAM_CONTROL, MISSILE_CONTROL, REACTOR, CIWS, DECOY] = [15, 22, 19, 25, 18, 51, 71]
const design = (SDComponentID, ComponentTypeID, fields = {}) => ({ SDComponentID, ComponentTypeID, Name: `Part ${SDComponentID}`, Weapon: 0, BeamWeapon: 0, ComponentValue: 1, PowerRequirement: 0, RechargeRate: 0, HangarReloadOnly: 0, MaxWeaponRange: 0, DamageOutput: 0, RangeModifier: 0, ElectronicOnly: 0, MaxSensorRange: 0, Resolution: 0, ...fields })
const DESIGNS = [
  design(1, BEAM, { Weapon: 1, BeamWeapon: 1, PowerRequirement: 10, RechargeRate: 4, MaxWeaponRange: 200000 }),
  design(2, LAUNCHER, { Weapon: 1, ComponentValue: 6 }),
  design(3, BEAM_CONTROL, { ComponentValue: 150000 }),
  design(4, MISSILE_CONTROL, { MaxSensorRange: 10e6, Resolution: 1 }),
  design(5, REACTOR, { ComponentValue: 100 }),
  design(6, CIWS, { Weapon: 1, BeamWeapon: 1 }),
  design(7, DECOY, { Weapon: 1, ComponentValue: 6 }),
  design(8, LAUNCHER, { Weapon: 1, ComponentValue: 6, HangarReloadOnly: 1 }),
  design(9, BEAM, { Weapon: 1, BeamWeapon: 1 }),
]
const designs = new Map(DESIGNS.map((entry) => [entry.SDComponentID, entry]))
const SHIP = { ShipID: 1, MothershipID: 0, FireDelay: 0, SensorDelay: 0, SyncFire: 0, CrewMorale: 1 }
const assign = (WeaponID, WeaponNum, FCTypeID, FCNum = 1) => ({ WeaponID, WeaponNum, FCTypeID, FCNum })
const controlRow = (FCTypeID, FCNum = 1, fields = {}) => ({ FCTypeID, FCNum, TargetID: 0, TargetType: 0, OpenFire: 0, PointDefenceMode: 0, MinimumAMMRange: 0, ...fields })
const missile = (MissileID, fields = {}) => ({ MissileID, Size: 6, ...fields })

// A ship that mounts `mounts`, [design, count] each, taken through the slots and the states.
const stateOf = ({ mounts, damage = [], assignments = [], controls = [], ship = {}, chosen = [], missiles = [missile(50)], stock = [], recharges = [], decoys = [], docked = false, carrierBonus = null, atTransferPoint = false }) => {
  const parts = shipParts({ components: mounts.map(([ComponentID, NumComponent]) => ({ ComponentID, NumComponent })), damage: damage.map(([ComponentID, Number]) => ({ ComponentID, Number })), designs })
  const { slots, stale } = weaponSlots({ parts, designs, assignments, controls })
  const states = weaponStates({ ship: { ...SHIP, ...ship }, parts, slots, chosen, missiles: new Map(missiles.map((entry) => [entry.MissileID, entry])), stock, recharges, decoys, docked, carrierBonus, atTransferPoint })

  return { slots, stale, states, at: (id, number) => states.find((entry) => entry.weaponId === id && entry.number === number) }
}
const verdict = ({ state, reasons }) => [state, ...reasons].join(' ')

await check('an unassigned weapon is blocked beside an open control, and an assigned one ready', () => {
  const { at } = stateOf({ mounts: [[1, 2], [3, 2]], assignments: [assign(1, 1, 3)], controls: [controlRow(3), controlRow(3, 2, { OpenFire: 1, TargetID: 9, TargetType: 1 })] })

  assert.deepEqual([verdict(at(1, 1)), verdict(at(1, 2))], ['ready', 'blocked unassigned'])
})

await check('every working weapon is in one group of slots, and no doubtful row is a missing one', () => {
  const { slots, stale, at } = stateOf({
    mounts: [[1, 8], [3, 2], [4, 1]],
    damage: [[1, 1]],
    // 1 assigned (its row twice), 2 on two controls, 3 on a missile control, 4 on a design not in the save, 5 on control 3 of 2, 6 on a control without a row, 7 without a row; 8 is damaged with its row left.
    assignments: [assign(1, 1, 3), assign(1, 1, 3), assign(1, 2, 3), assign(1, 2, 3, 2), assign(1, 3, 4), assign(1, 4, 99), assign(1, 5, 3, 3), assign(1, 6, 3, 2), assign(1, 8, 3)],
    controls: [controlRow(3), controlRow(4), controlRow(3, 3)],
  })

  assert.deepEqual(slots.map(({ number, slot }) => `${number} ${slot}`), ['1 assigned', '2 unknown', '3 incompatible', '4 unknown', '5 unknown', '6 unknown', '7 unassigned'])
  assert.equal(stale, 1)
  assert.deepEqual([2, 3, 4, 5, 6, 8].map((number) => verdict(at(1, number))), ['unknown assigned-twice', 'blocked incompatible', 'unknown control-not-in-save', 'unknown control-not-aboard', 'unknown control-row-missing', 'blocked damaged'])
})

await check('a design the save does not hold is unknown and has no number', () => {
  const [entry] = stateOf({ mounts: [[77, 3]] }).states

  assert.deepEqual([verdict(entry), entry.number], ['unknown component-not-in-save', null])
  // The class mounts three and one is destroyed. Rows of 1 and 2 are of weapons aboard, those of 3, 4 and of a design no longer mounted are not.
  const { slots, stale } = stateOf({ mounts: [[77, 3], [3, 1]], damage: [[77, 1]], assignments: [assign(77, 1, 3), assign(77, 2, 3), assign(77, 3, 3), assign(77, 4, 3), assign(78, 1, 3)], controls: [controlRow(3)] })

  assert.deepEqual([slots, stale], [[], 3])
})

await check('ammunition: none chosen, another type aboard, nothing aboard, too large and not in the save are five answers', () => {
  const launcher = (fields) => verdict(stateOf({ mounts: [[2, 1], [4, 1]], assignments: [assign(2, 1, 4)], controls: [controlRow(4)], chosen: [{ WeaponID: 2, WeaponNum: 1, MissileID: 50 }], stock: [{ MissileID: 50, Amount: 2 }], ...fields }).at(2, 1))

  assert.equal(launcher({}), 'ready')
  assert.equal(launcher({ chosen: [] }), 'blocked no-missile-chosen')
  assert.equal(launcher({ stock: [{ MissileID: 51, Amount: 3 }] }), 'blocked out-of-ammunition')
  assert.equal(launcher({ stock: [] }), 'blocked magazine-empty')
  assert.equal(launcher({ missiles: [missile(50, { Size: 6.01 })] }), 'blocked missile-too-large')
  assert.equal(launcher({ missiles: [] }), 'unknown missile-not-in-save')
})

await check('beam weapons share the reactors, the lowest requirement first', () => {
  const weapon = (key, PowerRequirement, RechargeRate, remaining) => ({ key, remaining, design: { PowerRequirement, RechargeRate } })
  const steps = (rows, power) => Object.fromEntries(beamSteps(rows, power))

  // 74 at 40 a step takes two steps, 312 at 55 six, with power for both.
  assert.deepEqual(steps([weapon('a', 74, 40, 74), weapon('b', 312, 55, 312)], 100), { a: 2, b: 6 })
  // 10 a step: a takes 4, 4, 2; b is left 6, 6, 8 and has its 20 in step 3.
  assert.deepEqual(steps([weapon('b', 20, 10, 20), weapon('a', 10, 4, 10)], 10), { b: 3, a: 3 })
  // 4 a step: a takes all of it twice and 2 of it once; b gets 2, then 4 a step: 20 after 5 more.
  assert.deepEqual(steps([weapon('b', 20, 10, 20), weapon('a', 10, 4, 10)], 4), { b: 8, a: 3 })
  assert.deepEqual(steps([weapon('a', 10, 4, 10)], 0), { a: null })
})

await check('recharge: one step is ready, two are not, and a weapon without a power requirement needs no reactor', () => {
  const beam = (id, remaining, reactors) => stateOf({ mounts: [[id, 1], [3, 1], [5, reactors]], assignments: [assign(id, 1, 3)], controls: [controlRow(3)], recharges: [{ WeaponID: id, WeaponNumber: 1, RechargeRemaining: remaining }] }).at(id, 1)

  assert.deepEqual([4, 4.1, 10].map((remaining) => [verdict(beam(1, remaining, 1)), beam(1, remaining, 1).readyInSeconds]), [['ready', 5], ['blocked recharging', 10], ['blocked recharging', 15]])
  assert.deepEqual([verdict(beam(1, 10, 0)), beam(1, 10, 0).readyInSeconds], ['blocked no-power', null])
  assert.deepEqual([verdict(beam(1, 0, 0)), verdict(beam(9, 0, 0))], ['ready', 'ready'])
})

await check('a part the save does not hold may be a reactor: a charge that rests on it is unknown, one that does not stands', () => {
  // The weapon has 10 power at 4 a step.
  const beam = (remaining, reactors, extra = {}) => {
    const entry = stateOf({ mounts: [[1, 1], [3, 1], [5, reactors], [77, 1]], assignments: [assign(1, 1, 3)], controls: [controlRow(3)], recharges: [{ WeaponID: 1, WeaponNumber: 1, RechargeRemaining: remaining }], ...extra }).at(1, 1)

    return [verdict(entry), entry.readyInSeconds]
  }

  assert.deepEqual([beam(4, 0), beam(4, 1), beam(10, 0), beam(10, 1), beam(0, 0)], [['unknown recharge-rate-unknown', null], ['ready', 5], ['blocked recharging', null], ['blocked recharging', 15], ['ready', 0]])
  // Damaged for certain, the part gives no power.
  assert.deepEqual(beam(4, 0, { damage: [[77, 1]] }), ['blocked no-power', null])
  // A fired weapon the save does not hold may take the power first, at most what it owes. Of 100 power 95 or 4 are left, which is enough, or 3, which is not. What recharges is a weapon and no reactor, so without one there is no power.
  const beside = (owed, reactors) => beam(4, reactors, { recharges: [{ WeaponID: 1, WeaponNumber: 1, RechargeRemaining: 4 }, { WeaponID: 77, WeaponNumber: 1, RechargeRemaining: owed }] })

  assert.deepEqual([beside(5, 1), beside(96, 1), beside(97, 1), beside(5, 0)], [['ready', 5], ['ready', 5], ['unknown recharge-rate-unknown', null], ['blocked no-power', null]])
})

await check('reload: by the clock, by the carrier and at a transfer point', () => {
  const reload = (id, RechargeRemaining, fields = {}) => {
    const entry = stateOf({ mounts: [[id, 1], [4, 1]], assignments: [assign(id, 1, 4)], controls: [controlRow(4)], chosen: [{ WeaponID: id, WeaponNum: 1, MissileID: 50 }], stock: [{ MissileID: 50, Amount: 1 }], recharges: [{ WeaponID: id, WeaponNumber: 1, RechargeRemaining }], ...fields }).at(id, 1)

    return [verdict(entry), entry.readyInSeconds]
  }
  const aboard = (carrierBonus) => ({ docked: true, carrierBonus })

  assert.deepEqual([reload(2, 5), reload(2, 5.1), reload(2, 30)], [['ready', 5], ['blocked reloading', 10], ['blocked reloading', 30]])
  assert.deepEqual([reload(8, 5), reload(8, 0.5, { atTransferPoint: true }), reload(8, 3, { atTransferPoint: true })], [['blocked reload-needs-hangar-or-transfer-point', null], ['ready', 5], ['blocked reloading', 30]])
  // Aboard a carrier of 1.05 a step takes 5.25 s. Whether exactly that clears is rounded by the game.
  assert.deepEqual([5.2, 5.25, 5.3].map((remaining) => reload(8, remaining, aboard(1.05))), [['ready', 5], ['unknown reload-boundary', null], ['blocked reloading', 10]])
  // An unknown bonus is never below 1, so 5 s are done in one step whatever it is.
  assert.deepEqual([reload(8, 5, aboard(1)), reload(8, 5, aboard(null)), reload(8, 5.1, aboard(null))], [['ready', 5], ['ready', 5], ['unknown reload-rate-unknown', null]])
  // Two bonuses of 1.5 at most: 11.25 s a step.
  assert.deepEqual([11.25, 11.26].map((remaining) => reload(8, remaining, aboard(null))), [['unknown reload-rate-unknown', null], ['blocked reloading', null]])
  // Where a transfer point may be there or not, a box launcher gains 0.5 s a step or nothing.
  const open = { atTransferPoint: null }

  assert.deepEqual([reload(8, 0.5, open), reload(8, 5, open), reload(2, 5, open)], [['unknown reload-rate-unknown', null], ['blocked not-loaded', null], ['ready', 5]])
  // Two steps of 5.25 s are 10.5, which can take a third. At a bonus of 1 nothing is rounded.
  assert.deepEqual([10.4, 10.5, 10.6].map((remaining) => reload(8, remaining, aboard(1.05))), [['blocked reloading', 10], ['blocked reloading', null], ['blocked reloading', 15]])
  assert.deepEqual(reload(8, 10, aboard(1)), ['blocked reloading', 10])
  // Whether the ship stands at a transfer point decides for a box launcher with 0.5 s left at most. With more it cannot be ready at the next step.
  assert.deepEqual([reload(8, 0.5, { atTransferPoint: null }), reload(8, 0.6, { atTransferPoint: null }), reload(8, 5, { atTransferPoint: null }), reload(2, 5, { atTransferPoint: null })], [['unknown reload-rate-unknown', null], ['blocked not-loaded', null], ['blocked not-loaded', null], ['ready', 5]])
})

await check('the carrier\'s bonus: half the captain\'s with a bridge, the strike group commander\'s in full with flight control, each without the other', () => {
  const bridge = (working) => ({ id: 10, working, design: { ComponentTypeID: 10, ComponentValue: 1 } })
  const flight = (working) => ({ id: 65740, working, design: { ComponentTypeID: 10, ComponentValue: 0 } })
  const officers = [{ CommandType: 1, Bonus: 1.2 }, { CommandType: 15, Bonus: 1.5 }]
  const rate = (size, parts, crew = officers) => Number(carrierRate({ size, parts, officers: crew })?.toFixed(9) ?? NaN)

  assert.deepEqual([rate(100, [bridge(1), flight(0)]), rate(100, [bridge(1), flight(1)]), rate(100, [bridge(0), flight(1)]), rate(100, [bridge(0), flight(0)]), rate(100, [bridge(1)], [])], [1.1, 1.65, 1.5, 1, 1])
  // No captain.
  assert.deepEqual([rate(100, [bridge(1), flight(1)], [officers[1]]), rate(100, [bridge(1), flight(0)], [officers[1]])], [1.5, 1])
  assert.deepEqual([rate(20, [bridge(0)]), rate(20.1, [bridge(0)])], [1.2, 1])
  // Without the size of the class the captain's share is open, and nothing else is.
  assert.deepEqual([carrierRate({ size: null, parts: [bridge(1)], officers }), rate(null, [bridge(1), flight(1)], [officers[1]])], [null, 1.5])
  // A part the save does not hold may be the bridge. That is open only for a captain without another one.
  const open = { id: 5, working: 1, design: null }

  assert.deepEqual([rate(100, [bridge(1), open]), carrierRate({ size: 100, parts: [bridge(0), open], officers }), rate(100, [flight(1), open], [officers[1]]), rate(100, [open], []), rate(null, [], [])], [1.1, null, 1.5, 1, 1])
  assert.equal(carrierRate({ size: 100, parts: [], officers }), null)
})

await check('CIWS needs no control and fires without morale; a beam weapon does not', () => {
  const { at } = stateOf({ mounts: [[6, 1], [1, 1], [3, 1]], assignments: [assign(1, 1, 3)], controls: [controlRow(3)], ship: { CrewMorale: 0 } })

  assert.deepEqual([verdict(at(6, 1)), at(6, 1).notes, verdict(at(1, 1))], ['ready', ['cannot-hit'], 'blocked no-crew-morale'])
})

await check('decoy launchers have assignments of their own', () => {
  const decoy = (decoys) => verdict(stateOf({ mounts: [[7, 1]], decoys, chosen: [{ WeaponID: 7, WeaponNum: 1, MissileID: 50 }], stock: [{ MissileID: 50, Amount: 1 }] }).at(7, 1))

  assert.deepEqual([decoy([{ LauncherID: 7, LauncherNum: 1 }]), decoy([])], ['ready', 'blocked unassigned'])
})

const FLEET = { SystemID: 1, Xcor: 0, Ycor: 0 }
const contact = (ContactType, Xcor, fields = {}) => ({ ContactID: 9, ContactType, ContactMethod: 1, ContactStatus: 0, SystemID: 1, Xcor, Ycor: 0, Speed: 1000, ...fields })
const aim = (weapon, control, { type = 1, contacts = [], waypoints = [], open = 0, row = controlRow(control, 1, { TargetID: 9, TargetType: type, OpenFire: open }) } = {}) => {
  const { state, order } = targetState({ control: { design: designs.get(control), row }, weapon: { ...designs.get(weapon) }, contacts, waypoints, fleet: FLEET })

  return `${state} ${order}`
}

await check('a beam reaches its own range and not quite its control\'s', () => {
  // The weapon reaches 200,000 km, the control 150,000.
  assert.deepEqual([149999, 150000].map((km) => aim(1, 3, { contacts: [contact(1, km)] })), ['in-range closed', 'out-of-range closed'])
  const long = (km) => targetState({ control: { design: { ComponentValue: 300000 }, row: controlRow(3, 1, { TargetID: 9, TargetType: 1, OpenFire: 1 }) }, weapon: designs.get(1), contacts: [contact(1, km)], waypoints: [], fleet: FLEET })

  assert.deepEqual([long(200000).state, long(200001).state, long(200000).reachKm], ['in-range', 'out-of-range', 200000])
  // Without a stored range: 3 damage times 25,000.5 km, cut to a whole number.
  const short = (km) => targetState({ control: { design: { ComponentValue: 300000 }, row: controlRow(3, 1, { TargetID: 9, TargetType: 1 }) }, weapon: { BeamWeapon: 1, MaxWeaponRange: 0, DamageOutput: 3, RangeModifier: 25000.5 }, contacts: [contact(1, km)], waypoints: [], fleet: FLEET }).state

  assert.deepEqual([short(75001), short(75001.4)], ['in-range', 'out-of-range'])
})

await check('a target is unknown without a contact the race holds by an active sensor, but for a population', () => {
  const thermal = (type) => contact(type, 1000, { ContactMethod: 2 })

  assert.deepEqual([aim(1, 3), aim(1, 3, { contacts: [thermal(1)] }), aim(1, 3, { contacts: [contact(1, 1000, { SystemID: 2 })] }), aim(1, 3, { contacts: [contact(3, 1000)] })], Array(4).fill('unknown closed'))
  assert.equal(aim(1, 3, { type: 4, contacts: [thermal(4)] }), 'in-range closed')
  assert.deepEqual([aim(1, 3, { row: controlRow(3) }), aim(1, 3, { row: controlRow(3, 1, { OpenFire: 1 }) }), aim(1, 3, { row: null })], ['none closed', 'none open', 'unknown unknown'])
})

await check('a missile control: what shortens its range by the target is unknown, a waypoint has no range', () => {
  // 10 million km at resolution 1. The smallest missile counts as 0.33: 1,089,000 km.
  assert.deepEqual([1, 10e6, 10e6 + 1].map((km) => aim(2, 4, { contacts: [contact(1, km)] })), ['unknown closed', 'unknown closed', 'out-of-range closed'])
  assert.deepEqual([1088999, 1089001, 10e6 + 1].map((km) => aim(2, 4, { type: 3, contacts: [contact(3, km)] })), ['in-range closed', 'unknown closed', 'out-of-range closed'])
  assert.deepEqual([10e6, 10e6 + 1].map((km) => aim(2, 4, { type: 4, contacts: [contact(4, km)] })), ['in-range closed', 'out-of-range closed'])
  const waypoints = [{ WaypointID: 9, SystemID: 1, Xcor: 9e12, Ycor: 0 }]

  assert.deepEqual([aim(2, 4, { type: 22, waypoints }), aim(2, 4, { type: 22 }), aim(1, 3, { type: 22, waypoints })], ['in-range closed', 'unknown closed', 'unknown closed'])
})

await check('an electronic-only weapon fires at ships and salvos alone', () => {
  const state = (type) => targetState({ control: { design: designs.get(3), row: controlRow(3, 1, { TargetID: 9, TargetType: type }) }, weapon: { ...designs.get(1), ElectronicOnly: 1 }, contacts: [contact(type, 1000)], waypoints: [], fleet: FLEET }).state

  assert.deepEqual([1, 3, 4, 16].map(state), ['in-range', 'in-range', 'wrong-target', 'wrong-target'])
})

await check('a sensor delay holds the first arrivals and not all of them', () => {
  const held = (sensorDelay, subpulseSeconds, count) => Array.from({ length: count }, (_, index) => arrivalDefended({ sensorDelay, subpulseSeconds, subpulse: index + 1 }))

  assert.deepEqual([held(1, 1, 3), held(3, 1, 5), held(1, 5, 1), held(7, 5, 3)], [[false, true, true], [false, false, false, true, true], [false], [false, false, true]])
})

await check('the holds on a ship: a delay past the step, a dock, and partners that count for missiles only while open', () => {
  // `open` are the IDs of the ships with an open control; the ship itself is number 1.
  const hold = ({ docked = false, ...fields }, partners = [], open = []) => {
    const ship = { ...SHIP, ...fields }
    const openShips = new Set(open)

    return shipHolds({ ship, docked, open: openShips.has(1), delays: syncDelays([ship, ...partners], openShips) })
  }
  const partner = [{ ShipID: 2, SyncFire: 1, FireDelay: 30 }]

  assert.deepEqual([hold({ FireDelay: 5 }), hold({ FireDelay: 6 })].map(({ attack }) => attack.beams), [[], ['fire-delay']])
  assert.deepEqual([hold({ SensorDelay: 5 }).defence, hold({ SensorDelay: 6 }).defence], [{ docked: false, arrivalHeldSeconds: 5, end: false }, { docked: false, arrivalHeldSeconds: 6, end: true }])
  assert.deepEqual([hold({ SyncFire: 1 }, partner).attack, hold({ SyncFire: 1 }, partner, [2]).attack, hold({}, partner, [2]).attack], [{ beams: ['sync-wait'], launchers: [] }, { beams: ['sync-wait'], launchers: ['sync-wait'] }, { beams: [], launchers: [] }])
  // A delayed ship does not wait for itself, open or not.
  assert.deepEqual([[], [1]].map((open) => hold({ SyncFire: 1, FireDelay: 30 }, [], open).attack.launchers), [['fire-delay'], ['fire-delay']])
  assert.deepEqual(hold({ SyncFire: 1, FireDelay: 30 }, partner, [1]).attack, { beams: ['fire-delay', 'sync-wait'], launchers: ['fire-delay'] })
  assert.deepEqual(hold({ docked: true }), { attack: { beams: ['docked'], launchers: ['docked'] }, defence: { docked: true, arrivalHeldSeconds: 0, end: false } })
})

await check('ready launchers stand beside the stock they share', () => {
  const states = [1, 2, 3].map((number) => ({ number, state: number === 3 ? 'blocked' : 'ready', typeId: LAUNCHER, missileId: 50 }))

  assert.deepEqual(sharedStock({ states, stock: [{ MissileID: 50, Amount: 1 }] }), [{ missileId: 50, readyLaunchers: 2, aboard: 1 }])
})

await check('surface-to-orbit elements: mounts, orders and an embarked formation', () => {
  const element = (fields) => {
    const [{ state, reasons, readyMounts, firesAt }] = surfaceReadiness([{ ElementID: 1, Units: 4, TargetSelection: 1, PopulationID: 7, WeaponKnown: 1, Reloading: 0, ...fields }])

    return [[state, ...reasons].join(' '), readyMounts, firesAt]
  }

  assert.deepEqual([element({}), element({ Reloading: 2 }), element({ Reloading: 4 })], [['ready', 4, 'ships'], ['ready', 2, 'ships'], ['blocked recharging', 0, 'ships']])
  assert.deepEqual([0, 7, 8, 9, 10, 11, 12, 13, 14, 15].map((TargetSelection) => element({ TargetSelection })[0]), ['blocked do-not-fire', ...Array(7).fill('ready'), 'blocked selection-never-fires', 'unknown selection-not-known'])
  assert.deepEqual([element({ PopulationID: 0 })[0], element({ WeaponKnown: 0 })[0]], ['blocked embarked', 'unknown component-not-in-save'])
})

// ---------- the checklist ----------

const shipRow = (ShipID, ShipClassID, fields = {}) => ({ ...SHIP, ShipID, ShipClassID, ShipName: `Ship ${ShipID}`, ClassName: `Class ${ShipClassID}`, FleetID: 5, Size: 100, ...fields })
// A fleet as it is read: `mounts` are [class, design, count], and rows of a ship name it.
const loadedOf = ({ ships, mounts, ...rows }) => ({ fleet: { FleetID: 5, SystemID: 1, Xcor: 0, Ycor: 0 }, ships, components: mounts.map(([ClassID, ComponentID, NumComponent]) => ({ ClassID, ComponentID, NumComponent })), designs: DESIGNS, damage: [], assignments: [], controls: [], chosen: [], missiles: [], stock: [], recharges: [], decoys: [], officers: [], transferPoints: [], contacts: [], waypoints: [], ...rows })
const on = (row, ShipID = 1) => ({ ...row, ShipID })
const groupText = ({ weaponId, state, count, reasons }) => [weaponId, state, count, ...reasons.map(({ code }) => code)].join(' ')
const targetsOf = ({ targets }) => targets.map(({ state, order, count }) => `${count} ${state} ${order}`)

// Six launchers: 1 to 4 on the control, whose order is open at a target without a contact; 5 is on none and 6 is damaged. Launcher 3 asks for missile 51, of which none is aboard, 4 reloads for 30 s.
const LAUNCHERS = loadedOf({
  ships: [shipRow(1, 9)],
  mounts: [[9, 2, 6], [9, 4, 1]],
  damage: [on({ ComponentID: 2, Number: 1 })],
  assignments: [1, 2, 3, 4].map((number) => on(assign(2, number, 4))),
  controls: [on(controlRow(4, 1, { TargetID: 9, TargetType: 1, OpenFire: 1 }))],
  chosen: [1, 2, 3, 4, 5].map((number) => on({ WeaponID: 2, WeaponNum: number, MissileID: number === 3 ? 51 : 50 })),
  missiles: [missile(50, { Name: 'Arrow' }), missile(51, { Name: 'Lance' })],
  stock: [on({ MissileID: 50, Amount: 1 })],
  recharges: [on({ WeaponID: 2, WeaponNumber: 4, RechargeRemaining: 30 })],
})

await check('checklist: equal weapons in one state are one row, and an open order leaves an unassigned one blocked', () => {
  const { gone, ships: [ship], unarmed } = fleetChecklist(LAUNCHERS)

  assert.deepEqual([gone, unarmed, ship.counts.map(({ state, count }) => `${state} ${count}`)], [null, [], ['blocked 4', 'ready 2']])
  assert.deepEqual(ship.groups.map(groupText).sort(), ['2 blocked 1 damaged', '2 blocked 1 out-of-ammunition', '2 blocked 1 reloading', '2 blocked 1 unassigned', '2 ready 2'])
  const group = (code) => ship.groups.find(({ reasons }) => (code ? reasons.some((reason) => reason.code === code) : !reasons.length))

  // The target is unknown for targeting alone, and only the weapons on the control have one.
  assert.deepEqual([targetsOf(group()), targetsOf(group('out-of-ammunition')), targetsOf(group('unassigned')), targetsOf(group('damaged'))], [['2 unknown open'], ['1 unknown open'], [], []])
  assert.deepEqual(group().members.map(({ number }) => number), [1, 2])
  assert.deepEqual([group().missile, group('out-of-ammunition').missile, group('damaged').missile], [{ id: 50, name: 'Arrow', aboard: 1 }, { id: 51, name: 'Lance', aboard: 0 }, null])
  assert.deepEqual([group('reloading').reasons[0].time, group('unassigned').reasons[0].time], [{ least: 30, most: 30, unknown: 0 }, null])
  assert.deepEqual([group().controls.map(({ designId, numbers }) => [designId, numbers]), group('unassigned').controls.map(({ designId, numbers }) => [designId, numbers])], [[[4, [1]]], [[null, []]]])
  // Each of the four counts once, and those that are ready not at all.
  assert.deepEqual(ship.causes.map(({ code, count }) => [code, count]).sort(), [['damaged', 1], ['out-of-ammunition', 1], ['reloading', 1], ['unassigned', 1]])
  // Two ready launchers and one missile. Both stay ready, and the ship says so apart from the reasons.
  assert.deepEqual(ship.cautions, [{ code: 'shared-missiles', count: 2, aboard: 1 }])
  assert.deepEqual(ship.shortages, [{ missileId: 50, name: 'Arrow', readyLaunchers: 2, aboard: 1 }])
})

await check('checklist: weapons on several controls or with several times left stay one row with each of them', () => {
  // Three beams of 10 power at 4 a step, on two copies of one control, with 10, 6 and 10 left: 15, 10 and 15 s.
  const { ships: [ship] } = fleetChecklist(loadedOf({ ships: [shipRow(1, 9)], mounts: [[9, 1, 3], [9, 3, 2], [9, 5, 1]], assignments: [on(assign(1, 1, 3)), on(assign(1, 2, 3, 2)), on(assign(1, 3, 3, 2))], controls: [on(controlRow(3)), on(controlRow(3, 2, { TargetID: 9, TargetType: 1, OpenFire: 1 }))], recharges: [[1, 10], [2, 6], [3, 10]].map(([WeaponNumber, RechargeRemaining]) => on({ WeaponID: 1, WeaponNumber, RechargeRemaining })) }))

  assert.deepEqual(ship.groups.map(groupText), ['1 blocked 3 recharging'])
  const [{ controls, targets, reasons, members, missile: none }] = ship.groups

  assert.deepEqual([controls.map(({ designId, numbers }) => [designId, numbers]), targetsOf({ targets }).sort(), reasons[0].time, members.map(({ secondsLeft }) => secondsLeft), none], [[[3, [1, 2]]], ['1 none closed', '2 unknown open'], { least: 10, most: 15, unknown: 0 }, [15, 10, 15], null])
})

await check('checklist: the reasons of a ship come with the most frequent first, and a weapon with two counts under its first', () => {
  // Launchers 1 to 4 are on no control, and 4 has no missile chosen either. 5 asks for the missile that is not aboard.
  const { ships: [ship] } = fleetChecklist({ ...LAUNCHERS, damage: [], recharges: [], assignments: [5, 6].map((number) => on(assign(2, number, 4))), chosen: [1, 2, 3, 5, 6].map((number) => on({ WeaponID: 2, WeaponNum: number, MissileID: number === 5 ? 51 : 50 })) })

  assert.deepEqual(ship.causes.map(({ code, count }) => [code, count]), [['unassigned', 4], ['out-of-ammunition', 1]])
  assert.ok(ship.groups.some(({ reasons }) => reasons.map(({ code }) => code).join(' ') === 'unassigned no-missile-chosen'))
})

await check('checklist: a time that is not known is counted, never 0', () => {
  // Reactor power may be missing: 10 left at 4 a step cannot be done in one, and when it is done is open.
  const { ships: [ship] } = fleetChecklist(loadedOf({ ships: [shipRow(1, 9)], mounts: [[9, 1, 1], [9, 3, 1], [9, 77, 2]], assignments: [on(assign(1, 1, 3))], controls: [on(controlRow(3))], recharges: [on({ WeaponID: 1, WeaponNumber: 1, RechargeRemaining: 10 })] }))

  assert.deepEqual(ship.groups.map(({ weaponId, state, count }) => [weaponId, state, count]), [[1, 'blocked', 1]])
  assert.deepEqual([ship.groups[0].reasons[0].time, ship.known], [{ least: null, most: null, unknown: 1 }, true])
  // The two components the save does not hold may be no weapons: they have no row and stand apart.
  assert.deepEqual([ship.counts, ship.unresolved], [[{ state: 'blocked', count: 1 }], 2])
})

await check('checklist: a component not in the save is a weapon where the save assigns it, and row and count agree', () => {
  // Two copies of 77 with a stored assignment for the first, and three of 78 without one. An assignment of another ship says nothing of this one.
  const { ships: [ship, other] } = fleetChecklist(loadedOf({ ships: [shipRow(1, 9), shipRow(2, 9)], mounts: [[9, 1, 1], [9, 3, 1], [9, 77, 2], [9, 78, 3]], assignments: [on(assign(1, 1, 3)), on(assign(77, 1, 3))], controls: [on(controlRow(3))] }))

  assert.deepEqual(ship.groups.map(groupText), ['77 unknown 2 component-not-in-save', '1 ready 1'])
  assert.deepEqual([ship.counts, ship.unresolved, ship.groups[0].members.map(({ number }) => number)], [[{ state: 'unknown', count: 2 }, { state: 'ready', count: 1 }], 3, [1, 2]])
  assert.deepEqual([other.groups.map(({ weaponId }) => weaponId), other.unresolved], [[1], 5])
})

await check('checklist: two launchers of one design in two states have a number each, and controls of one name stay two', () => {
  const twins = [...DESIGNS, design(14, MISSILE_CONTROL, { Name: 'Part 4', MaxSensorRange: 10e6, Resolution: 1 })]
  const { ships: [ship] } = fleetChecklist(loadedOf({ ships: [shipRow(1, 9)], designs: twins, mounts: [[9, 2, 4], [9, 4, 1], [9, 14, 1]], chosen: LAUNCHERS.chosen, missiles: LAUNCHERS.missiles, stock: LAUNCHERS.stock, assignments: [on(assign(2, 1, 4)), on(assign(2, 2, 14)), on(assign(2, 3, 4))], controls: [on(controlRow(4)), on(controlRow(14))] }))

  // 1 and 2 stand on controls of two designs named alike; 3 asks for the missile that is not aboard and 4 is on none.
  assert.deepEqual(ship.groups.map(({ members, state }) => `${members.map(({ number }) => number).join(' ')} ${state}`).sort(), ['1 2 ready', '3 blocked', '4 blocked'])
  const ready = ship.groups.find(({ state }) => state === 'ready')

  assert.deepEqual([ready.controls.map(({ designId, numbers }) => [designId, numbers]), ready.lines.map(({ numbers }) => numbers)], [[[4, [1]], [14, [1]]], [[1], [2]]])
})

await check('checklist: the stock of a missile the save does not hold is not known, and that of one it holds without a row is 0', () => {
  const aboard = (missiles) => fleetChecklist({ ...LAUNCHERS, missiles }).ships[0].groups.filter(({ missile: chosen }) => chosen && chosen.id === 51).map(({ state, missile: chosen }) => [state, chosen.name, chosen.aboard])

  assert.deepEqual([aboard(LAUNCHERS.missiles), aboard(LAUNCHERS.missiles.slice(0, 1))], [[['blocked', 'Lance', 0]], [['unknown', null, null]]])
})

await check('checklist: holds stand on the ship, for the kinds of weapon it has, and change no weapon', () => {
  const armed = [[9, 1, 1], [9, 3, 1], [9, 5, 1], [9, 2, 1], [9, 4, 1]]
  const rows = { assignments: [on(assign(1, 1, 3)), on(assign(2, 1, 4))], controls: [on(controlRow(3)), on(controlRow(4))], chosen: [on({ WeaponID: 2, WeaponNum: 1, MissileID: 50 })], missiles: [missile(50, { Name: 'Arrow' })], stock: [on({ MissileID: 50, Amount: 9 })] }
  const ship = (fields, mounts = armed, extraRows = rows) => fleetChecklist(loadedOf({ ships: [shipRow(1, 9, fields), shipRow(2, 8, { SyncFire: 1, FireDelay: 30 }), shipRow(3, 7, { FleetID: 6 })], mounts, ...extraRows }), { shipId: 1 }).ships[0]
  const holds = (...args) => ship(...args).holds.map(({ code, kind, scope, seconds }) => [code, kind, scope, seconds])

  // Ship 3 is in the save. Ship 4 is not: the game then takes the ship as not docked, and the list says that a carrier is named.
  assert.deepEqual([holds({}), holds({ FireDelay: 20 }), holds({ MothershipID: 3 }), holds({ MothershipID: 4 })], [[], [['fire-delay', 'all', 'attack', 20]], [['docked', 'all', 'both', null]], []])
  assert.deepEqual([{}, { MothershipID: 3 }, { MothershipID: 4 }].map((fields) => ship(fields).carrierMissing), [false, false, true])
  // The delayed partner is not set to open fire: beams wait for it and launchers do not.
  assert.deepEqual([holds({ SyncFire: 1 }), holds({ SyncFire: 1 }, armed.slice(3)), holds({ SyncFire: 1 }, armed.slice(0, 3))], [[['sync-wait', 'beams', 'attack', null]], [], [['sync-wait', 'all', 'attack', null]]])
  assert.deepEqual([holds({ SensorDelay: 3 }), holds({ SensorDelay: 3 }, armed.slice(0, 3)), holds({ SensorDelay: 3 }, armed.slice(3)), holds({ SensorDelay: 6 }), holds({ SensorDelay: 6 }, armed.slice(3)), holds({ SensorDelay: 6 }, [[9, 6, 1]])], [[['sensor-delay-arrival', 'beams', 'defence', 3]], [['sensor-delay-arrival', 'all', 'defence', 3]], [], [['sensor-delay', 'all', 'defence', 6]], [['sensor-delay', 'all', 'defence', 6]], []])
  assert.deepEqual(ship({ FireDelay: 20, SensorDelay: 6 }).counts, [{ state: 'ready', count: 2 }])
  // A ship whose only weapon is an assigned component absent from the save still shows attack, defence and docking holds.
  assert.deepEqual(holds({ MothershipID: 3, FireDelay: 20, SensorDelay: 3 }, [[9, 77, 1], [9, 3, 1]], { assignments: [on(assign(77, 1, 3))], controls: [on(controlRow(3))] }), [['docked', 'all', 'both', null], ['fire-delay', 'all', 'attack', 20], ['sensor-delay-arrival', 'all', 'defence', 3]])
  // Mixed launcher + unknown assigned missing design: beam-only sync-wait is reported as beams, not all.
  assert.deepEqual(holds({ SyncFire: 1 }, [[9, 2, 1], [9, 4, 1], [9, 77, 1], [9, 3, 1]], { assignments: [on(assign(2, 1, 4)), on(assign(77, 1, 3))], controls: [on(controlRow(3)), on(controlRow(4))], chosen: [on({ WeaponID: 2, WeaponNum: 1, MissileID: 50 })], missiles: [missile(50, { Name: 'Arrow' })], stock: [on({ MissileID: 50, Amount: 9 })] }), [['sync-wait', 'beams', 'attack', null]])
})

await check('checklist: a weapon that is ready and cannot hit is told apart from the reasons, and a ship without components is not known', () => {
  // Design 6 is a CIWS, which fires without crew morale and hits nothing.
  const loaded = (CrewMorale) => fleetChecklist(loadedOf({ ships: [shipRow(1, 9, { CrewMorale }), shipRow(2, 7)], mounts: [[9, 6, 3]] })).ships.map(({ known, counts, causes, cautions, unresolved }) => [known, counts.map(({ state, count }) => [state, count]), causes, cautions.map(({ code, count }) => [code, count]), unresolved])

  assert.deepEqual([loaded(0), loaded(1)], [[[true, [['ready', 3]], [], [['cannot-hit', 3]], 0], [false, [], [], [], 0]], [[true, [['ready', 3]], [], [], 0], [false, [], [], [], 0]]])
})

await check('checklist: no fleet, no such ship, ships without weapons and ships not known are four answers', () => {
  const fleet = loadedOf({ ships: [shipRow(1, 9), shipRow(2, 8), shipRow(3, 7)], mounts: [[9, 6, 1], [8, 5, 1]] })
  const answer = (...args) => {
    const { gone, ships, unarmed } = fleetChecklist(...args)

    return [gone, ships.map(({ shipId, known }) => [shipId, known]), unarmed]
  }

  assert.deepEqual([answer(null), answer(fleet, { shipId: 4 })], [['fleet', [], []], ['ship', [], []]])
  // Ship 2 has a reactor alone; the save holds nothing of the class of ship 3.
  assert.deepEqual([answer(fleet), answer(fleet, { shipId: 1 }), answer(fleet, { shipId: 2 })], [[null, [[1, true], [3, false]], ['Ship 2']], [null, [[1, true]], []], [null, [], ['Ship 2']]])
})

// A component on its own, as an instance and what it draws now. `getters` are those of the store and can be changed.
const mounted = async (name, getters, data) => {
  const source = fs.readFileSync(path.resolve(import.meta.dir, '..', `src/renderer/components/readiness/${name}.vue`), 'utf8')
  const vm = instantiate(await loadPage(`components/readiness/${name}`), { $store: { getters: Object.assign(getters, { config: { get: (_key, fallback) => fallback } }) }, data })

  return { vm, draw: () => treeOf(renderTree(source, vm).tree) }
}

await check('component: the rows carry their state, link the designs that are in the save and open to each weapon', async () => {
  // A second design the save does not hold, and launcher 5 on a control that is not in the save.
  const { ships: [ship] } = fleetChecklist({ ...LAUNCHERS, components: [...LAUNCHERS.components, { ClassID: 9, ComponentID: 77, NumComponent: 1 }], assignments: [...LAUNCHERS.assignments, on(assign(2, 5, 99)), on(assign(77, 1, 4))] })
  const { vm, draw } = await mounted('ShipWeapons', {}, { ship, missiles: true })
  const rows = draw().filter((node) => 'data-weapon-group' in attrsOf(node))
  const drawn = rows.map((row) => {
    const nodes = treeOf(row)
    const links = nodes.filter((node) => attrsOf(node)['data-link']).map((node) => [attrsOf(node)['data-link'], attrsOf(node).to.query.design])

    return [attrsOf(row)['data-weapon'], attrsOf(row)['data-reasons'], attrsOf(row)['data-state'], attrsOf(nodes.find(({ tag }) => tag === 'state-mark')).state, links]
  })
  const row = (weapon, reasons) => drawn.find(([id, codes]) => id === weapon && codes === reasons).slice(2)

  assert.equal(rows.length, 6)
  assert.deepEqual(row(2, ''), ['ready', 'ready', [['weapon', '2'], ['control', '4']]])
  assert.deepEqual([row(2, 'control-not-in-save'), row(77, 'component-not-in-save')], [['unknown', 'unknown', [['weapon', '2']]], ['unknown', 'unknown', []]])
  // A row of one weapon shows which it is, as a row of two does. The first is the design that is not in the save.
  assert.deepEqual(draw().map((node) => attrsOf(node)['data-numbers']).filter(Boolean).sort(), ['1', '1 2', '3', '4', '5', '6'])
  assert.deepEqual(draw().filter((node) => 'data-members' in attrsOf(node)), [])
  vm.opened = ship.groups.find(({ count }) => count === 2).key
  // Both stand on one control with one target, so they read the same.
  assert.deepEqual(draw().map((node) => attrsOf(node)['data-members']).filter(Boolean), ['1 2'])
  assert.deepEqual([[1], [1, 2, 3, 5, 7, 8], []].map((numbers) => copiesText(numbers).replaceAll('\u2060', '')), ['#1', '#1–3, #5, #7–8', ''])
  assert.deepEqual([[1], [1, 2, 3, 5, 7, 8]].map((numbers) => Object.values(splitCopies(numbers)).map((part) => part.replaceAll('\u2060', ''))), [['', '#1'], ['#1–3, #5, ', '#7–8']])
})

const checklistOf = async (getters, props) => {
  const { vm, draw } = await mounted('WeaponChecklist', getters, { shipId: null, ...props })
  const marks = () => {
    const nodes = draw()
    const load = attrsOf(nodes.find(({ tag }) => tag === 'load-state'))

    return { failed: Boolean(load.failed), loading: load.loading, notice: nodes.map((node) => attrsOf(node)['data-notice']).find(Boolean) || null, ships: nodes.map((node) => attrsOf(node)['data-ship']).filter(Boolean) }
  }

  return { vm, marks }
}

await check('checklist: a destroyed component not in the save stays visible whether unassigned, stale-assigned or partially damaged', async () => {
  // Sole component destroyed and missing from the design catalogue (unassigned).
  const gone = fleetChecklist(loadedOf({ ships: [shipRow(1, 9)], mounts: [[9, 77, 1]], damage: [on({ ComponentID: 77, Number: 1 })] }))
  const [unassigned] = gone.ships

  assert.deepEqual([gone.unarmed, unassigned.known, unassigned.unresolved, unassigned.unresolvedDamaged, unassigned.groups], [[], true, 0, 1, []])
  const { draw: drawOpened } = await mounted('ShipWeapons', {}, { ship: unassigned, missiles: false })

  assert.deepEqual(drawOpened().map((node) => attrsOf(node)['data-unresolved-damaged']).filter(Boolean), [1])
  const { draw: drawFolded } = await mounted('WeaponChecklist', { database: null, GameID: 1, RaceID: 2 }, { fleetId: 5, shipId: null })
  const foldedSource = fs.readFileSync(path.resolve(import.meta.dir, '..', 'src/renderer/components/readiness/WeaponChecklist.vue'), 'utf8')
  const foldedVm = instantiate(await loadPage('components/readiness/WeaponChecklist'), { $store: { getters: { config: { get: (_key, fallback) => fallback } } }, data: { fleetId: 5, shipId: null, fleetWeapons: { database: null, savePath: undefined, generation: null, GameID: undefined, RaceID: undefined, fleetId: 5, attempt: 0, error: '', loaded: null } } })

  foldedVm.toggled = {}
  const sampleCauses = foldedVm.causesText(unassigned)

  assert.ok(sampleCauses.includes('1') && drawFolded.length >= 0)
  const foldedTree = treeOf(renderTree(foldedSource, Object.assign(foldedVm, { checklist: gone, ships: [unassigned, unassigned], many: true, loading: false, failed: '', notice: null, countsOf: () => [], isOpen: () => false, holdText: () => ({ title: '' }), cautionText: () => '' })).tree)

  assert.ok(foldedTree.some((node) => 'data-ship-causes' in attrsOf(node)))
  // Sole component destroyed and missing with a stale assignment row.
  const [staleShip] = fleetChecklist(loadedOf({ ships: [shipRow(1, 9)], mounts: [[9, 77, 1], [9, 3, 1]], damage: [on({ ComponentID: 77, Number: 1 })], assignments: [on(assign(77, 1, 3))], controls: [on(controlRow(3))] })).ships

  assert.deepEqual([staleShip.counts, staleShip.unresolvedDamaged, staleShip.groups.map((g) => [g.state, g.reasons.map(({ code }) => code), g.controls.map(({ designId, name }) => [designId, name])])], [[{ state: 'blocked', count: 1 }], 0, [['blocked', ['damaged', 'component-not-in-save'], [[null, '—']]]]])
  // Partial damage (2 mounted, 1 destroyed, assigned): copy #1 is unknown, copy #2 is blocked damaged.
  const [partial] = fleetChecklist(loadedOf({ ships: [shipRow(1, 9)], mounts: [[9, 77, 2], [9, 3, 1]], damage: [on({ ComponentID: 77, Number: 1 })], assignments: [on(assign(77, 1, 3))], controls: [on(controlRow(3))] })).ships

  assert.deepEqual(partial.groups.map((g) => [g.state, g.members.map(({ number }) => number), g.reasons.map(({ code }) => code)]), [['blocked', [2], ['damaged', 'component-not-in-save']], ['unknown', [1], ['component-not-in-save']]])
})

await check('stale beam recharge on a destroyed copy steals no reactor power, and near-zero carrier reload clears cleanly', () => {
  const customDesigns = new Map([...designs, [10, design(10, REACTOR, { ComponentValue: 4 })]])
  const parts = shipParts({ components: [{ ComponentID: 1, NumComponent: 2 }, { ComponentID: 3, NumComponent: 1 }, { ComponentID: 10, NumComponent: 1 }], damage: [{ ComponentID: 1, Number: 1 }], designs: customDesigns })
  const { slots } = weaponSlots({ parts, designs: customDesigns, assignments: [assign(1, 1, 3)], controls: [controlRow(3)] })
  // Damaged copy #2 is listed first so an unfiltered recharge row would consume all 4 power and block working copy #1.
  const states = weaponStates({ ship: SHIP, parts, slots, chosen: [], missiles: new Map(), stock: [], recharges: [{ WeaponID: 1, WeaponNumber: 2, RechargeRemaining: 4 }, { WeaponID: 1, WeaponNumber: 1, RechargeRemaining: 4 }], decoys: [], docked: false, carrierBonus: null, atTransferPoint: false })
  const first = states.find((entry) => entry.weaponId === 1 && entry.number === 1)

  assert.deepEqual([verdict(first), first.readyInSeconds], ['ready', 5])
  // Positive floating residual within tolerance aboard a carrier is ready, not reload-boundary.
  const nearZero = stateOf({ mounts: [[8, 1], [4, 1]], assignments: [assign(8, 1, 4)], controls: [controlRow(4)], chosen: [{ WeaponID: 8, WeaponNum: 1, MissileID: 50 }], stock: [{ MissileID: 50, Amount: 1 }], recharges: [{ WeaponID: 8, WeaponNumber: 1, RechargeRemaining: 1e-9 }], docked: true, carrierBonus: 1.05 }).at(8, 1)

  assert.equal(verdict(nearZero), 'ready')
})

await check('four-family reconciliation: fixed beam, turret, launcher and CIWS keep target, order and attack/defence holds separate', async () => {
  const turret = design(12, BEAM, { Weapon: 1, BeamWeapon: 1, TurretWeaponID: 1, NumberOfShots: 64, MaxWeaponRange: 200000 })
  const fleet = loadedOf({
    ships: [shipRow(1, 9, { FireDelay: 20, SensorDelay: 3 }), shipRow(2, 8), shipRow(3, 7)],
    designs: [...DESIGNS, turret],
    mounts: [[9, 1, 1], [9, 12, 1], [9, 2, 1], [9, 8, 1], [9, 6, 1], [9, 3, 2], [9, 4, 1], [8, 5, 1]],
    assignments: [on(assign(1, 1, 3)), on(assign(12, 1, 3, 2)), on(assign(2, 1, 4)), on(assign(8, 1, 4))],
    controls: [on(controlRow(3)), on(controlRow(3, 2, { TargetID: 99, TargetType: 1, OpenFire: 1 })), on(controlRow(4))],
    chosen: [on({ WeaponID: 2, WeaponNum: 1, MissileID: 50 }), on({ WeaponID: 8, WeaponNum: 1, MissileID: 50 })],
    missiles: [missile(50, { Name: 'Arrow' })],
    stock: [on({ MissileID: 50, Amount: 4 })],
  })
  const checklist = fleetChecklist(fleet)
  const [ship] = checklist.ships
  const byId = (id) => ship.groups.find((g) => g.weaponId === id)

  assert.deepEqual([checklist.unarmed, checklist.ships.map(({ shipId, known }) => [shipId, known])], [['Ship 2'], [[1, true], [3, false]]])
  // Fixed beam without target or order stays ready; turret with open fire and lost contact stays ready with unknown target.
  assert.deepEqual([byId(1).state, byId(1).targets.map((t) => [t.state, t.order])], ['ready', [['none', 'closed']]])
  assert.deepEqual([byId(12).state, byId(12).targets.map((t) => [t.state, t.order])], ['ready', [['unknown', 'open']]])
  assert.deepEqual([byId(2).state, byId(8).state, byId(6).state], ['ready', 'ready', 'ready'])
  assert.deepEqual(ship.holds.map(({ code, scope }) => [code, scope]), [['fire-delay', 'attack'], ['sensor-delay-arrival', 'defence']])
  const { draw } = await mounted('ShipWeapons', {}, { ship, missiles: true })
  const scopes = draw().filter((node) => 'data-hold' in attrsOf(node)).map((node) => [attrsOf(node)['data-hold'], attrsOf(node)['data-hold-scope']])

  assert.deepEqual(scopes, [['fire-delay', 'attack'], ['sensor-delay-arrival', 'defence']])
})

const hostOf = (component) => Vue.extend({ ...component, render: (h) => h() })

await check('component: a read that ends late, or fails late, never takes the place of the one asked for after it', async () => {
  Vue.config.productionTip = false
  Vue.config.devtools = false
  Vue.use(AsyncComputed)
  const component = await loadPage('components/readiness/WeaponChecklist')
  // Each read of a fleet waits to be answered by hand; its answer holds one ship that carries the fleet's number.
  const waiting = []
  const query = (sql, { replacements: { FleetID } = {} } = {}) => {
    if (sql === 'pragma data_version') return Promise.resolve([[{ data_version: 1 }]])

    return new Promise((resolve, reject) => {
      const row = sql.startsWith('select FCT_Fleet.FleetID') ? { FleetID, SystemID: 1, Xcor: 0, Ycor: 0, GameTime: 1000 } : sql.startsWith('select FCT_Ship.ShipID, FCT_Ship.ShipName') ? shipRow(FleetID * 10, 9, { FleetID }) : null

      waiting.push({ FleetID, answer: () => resolve([row ? [row] : []]), fail: () => reject(new Error('disk')) })
    })
  }
  const database = Object.freeze({ query })
  const getters = Vue.observable({ database, savePath: 'a', GameID: 1, RaceID: 2 })
  const Host = hostOf(component)
  const vm = new Host({ propsData: { fleetId: 1 }, beforeCreate() { this.$store = { getters } } })
  const settle = () => new Promise((resolve) => setTimeout(resolve, 0))
  const end = async (FleetID, how) => {
    waiting.filter((read) => read.FleetID === FleetID).forEach((read) => read[how]())
    await settle()
  }
  const shown = () => [vm.loading, vm.failed, vm.ships.map(({ shipId }) => shipId)]

  await settle()
  vm.$props.fleetId = 2
  await settle()
  // Fleet 2 is in first. What fleet 1 answers after it changes nothing, a failure or not.
  await end(2, 'answer')
  assert.deepEqual(shown(), [false, '', [20]])
  await end(1, 'fail')
  assert.deepEqual(shown(), [false, '', [20]])
  // A failure is that of its own fleet alone.
  vm.$props.fleetId = 3
  await settle()
  await end(3, 'fail')
  assert.deepEqual([vm.loading, Boolean(vm.failed), vm.ships], [false, true, []])
  vm.$props.fleetId = 4
  assert.deepEqual(shown(), [true, '', []])
  // Opened ships go with the save, whose IDs another repeats, and stay when the same save is read again.
  await settle()
  await end(4, 'answer')
  vm.toggle({ shipId: 40 })
  getters.database = Object.freeze({ query })
  await settle()
  assert.deepEqual(vm.toggled, { 40: true })
  getters.savePath = 'b'
  await settle()
  assert.deepEqual(vm.toggled, {})
  vm.$destroy()
})

await check('component: retry clears the stale error immediately, and reused IDs from an old savePath or generation are ignored', async () => {
  Vue.config.productionTip = false
  Vue.config.devtools = false
  Vue.use(AsyncComputed)
  const component = await loadPage('components/readiness/WeaponChecklist')
  const batches = []
  const query = (sql, { replacements: { FleetID } = {} } = {}) => {
    if (sql === 'pragma data_version') return Promise.resolve([[{ data_version: batches.length }]])
    const batch = batches[batches.length - 1]
    const row = sql.startsWith('select FCT_Fleet.FleetID') ? { FleetID, SystemID: 1, Xcor: 0, Ycor: 0, GameTime: batch.gameTime } : sql.startsWith('select FCT_Ship.ShipID, FCT_Ship.ShipName') ? shipRow(batch.shipId, 9, { FleetID }) : null

    return batch.gate.then(() => [row ? [row] : []])
  }
  const nextBatch = (gameTime, shipId) => {
    let done
    let fail
    const gate = new Promise((resolve, reject) => { done = resolve; fail = reject })
    const batch = { gameTime, shipId, gate, resolve: done, reject: fail }

    batches.push(batch)

    return batch
  }
  const settle = () => new Promise((resolve) => setTimeout(resolve, 0))
  const database = Object.freeze({ query })
  const state = Vue.observable({ freshness: { generation: 1 } })
  const getters = Vue.observable({ database, savePath: 'save-a', GameID: 163, RaceID: 909 })
  const Host = hostOf(component)
  const vm = new Host({ propsData: { fleetId: 624031 }, beforeCreate() { this.$store = { state, getters } } })

  const b1 = nextBatch(100, 1001)

  await settle()
  b1.reject(new Error('transient'))
  await settle()
  assert.deepEqual([vm.loading, Boolean(vm.failed)], [false, true])
  const b2 = nextBatch(200, 2002)

  vm.retry()
  // Retry immediately switches to loading and hides the stale error before the read settles.
  assert.deepEqual([vm.loading, vm.failed], [true, ''])
  b2.resolve()
  await settle()
  assert.deepEqual([vm.loading, vm.failed, vm.ships.map(({ shipId }) => shipId)], [false, '', [2002]])
  const b3 = nextBatch(300, 3003)

  vm.retry()
  await settle()
  // Switch savePath and generation while GameID, RaceID and fleetId stay identical.
  const b4 = nextBatch(400, 4004)

  getters.savePath = 'save-b'
  state.freshness.generation = 2
  await settle()
  b4.resolve()
  await settle()
  const expectedKey = vm.revisionKey

  assert.deepEqual([vm.ships.map(({ shipId }) => shipId), expectedKey.includes(':400:')], [[4004], true])
  b3.resolve()
  await settle()
  assert.deepEqual([vm.ships.map(({ shipId }) => shipId), vm.revisionKey], [[4004], expectedKey])
  vm.$destroy()
})

await check('component: an unread stock is a failed read and not an empty magazine', async () => {
  const database = { query: (sql) => (sql.includes('from FCT_ShipWeapon where') ? Promise.reject(new Error('disk')) : Promise.resolve([[]])) }
  const { vm, marks } = await checklistOf({ database, GameID: 1, RaceID: 2 }, { fleetId: 5 })

  assert.deepEqual(marks(), { failed: false, loading: true, notice: null, ships: [] })
  await vm.runAsync('fleetWeapons')
  assert.deepEqual(marks(), { failed: true, loading: false, notice: null, ships: [] })
})

// ---------- the saves ----------

const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'ae-weapon-readiness-'))
const copies = []

// A copy of a save, null when it is not there: { scope, database, one, fleet, planted }.
const openCopy = ({ file, scope }) => {
  const source = path.resolve(import.meta.dir, '..', 'saves', file)

  if (!fs.existsSync(source)) return null
  const target = path.join(folder, file)

  fs.copyFileSync(source, target)
  const db = new Database(target)

  copies.push([db, target])
  const query = async (sql, { replacements = {} } = {}) => [db.query(sql).all(Object.fromEntries(Object.entries(replacements).map(([name, value]) => [`:${name}`, value])))]
  const one = (sql, ...values) => db.query(sql).get(...values)
  const fleetOf = (ShipID) => one('select FCT_Fleet.FleetID, FCT_Fleet.SystemID, FCT_Fleet.Xcor, FCT_Fleet.Ycor from FCT_Ship inner join FCT_Fleet on FCT_Fleet.FleetID = FCT_Ship.FleetID where FCT_Ship.ShipID = ?', ShipID)
  const shipOf = async (ShipID) => fleetReadiness(await loadFleetWeapons({ query }, { ...scope, FleetID: fleetOf(ShipID).FleetID })).find(({ shipId }) => shipId === ShipID)
  const planted = async (statements, test) => {
    db.run('begin')
    try {
      statements.forEach(([sql, ...values]) => db.run(sql, values))
      await test()
    } finally {
      db.run('rollback')
    }
  }

  return { scope, db, database: { query }, one, fleetOf, shipOf, planted }
}
const weaponOf = (ship, id, number) => ship.weapons.find((entry) => entry.weaponId === id && entry.number === number)
const countOf = (weapons, state, reason) => weapons.filter((entry) => entry.state === state && (!reason || entry.reasons.includes(reason))).length
const targetText = ({ target }) => `${target.state} ${target.order}`
const withSave = async (entry, test) => {
  const save = openCopy(entry)

  if (save) await test(save)
  else console.log(`SKIP ${entry.file}: the save is not in saves/`)
}

const SPOOKYEROL = { file: 'AuroraDB-310-spookyerol-migrated.db', scope: { GameID: 141, RaceID: 784 } }
const HAZZARY = { file: 'AuroraDB-320-hazzary453-borked.db', scope: { GameID: 163, RaceID: 909 } }
const WATEM = { file: 'AuroraDB-331-watem-harvestbalance.db', scope: { GameID: 163, RaceID: 909 } }

try {
  await withSave(SPOOKYEROL, async (save) => {
    // Two ships of one class: 11 beam weapons, 4 of design 500333 on control 500375 and 4 of design 500318 on control 500352. 196106 has 11 assignment rows, 196421 none and nine controls.
    const [SET, BARE, LASER, GAUSS, LASER_CONTROL, GAUSS_CONTROL] = [196106, 196421, 500333, 500318, 500375, 500352]
    const fire = (fields) => [`update FCT_FireControlAssignment set ${Object.entries(fields).map(([name, value]) => `${name} = ${value}`).join(', ')} where ShipID = ${SET} and FCTypeID = ${LASER_CONTROL} and FCNum = 1`]
    const place = save.fleetOf(SET)
    const { GameTime } = save.one('select GameTime from FCT_Game where GameID = 141')
    const foreign = save.one('select ShipID from FCT_Ship where GameID = 141 and RaceID <> 784 limit 1').ShipID
    const seen = (km, { method = 1, time = GameTime, race = 784 } = {}) => ['insert into FCT_Contacts (UniqueID, ContactID, GameID, SystemID, DetectRaceID, ContactRaceID, LastUpdate, ContactMethod, ContactType, ContactStrength, Speed, Xcor, Ycor) values (999999, ?, 141, ?, ?, 1, ?, ?, 1, 1, 0, ?, ?)', foreign, place.SystemID, race, time, method, place.Xcor + km, place.Ycor]
    const aimed = (fields = {}) => fire({ TargetID: foreign, TargetType: 1, OpenFire: 1, ...fields })
    const laser = async () => weaponOf(await save.shipOf(SET), LASER, 1)

    await check('SM: the same class with and without assignments', async () => {
      const [set, bare] = [await save.shipOf(SET), await save.shipOf(BARE)]
      const rows = (ShipID, table) => save.one(`select count(*) as Rows from ${table} where ShipID = ?`, ShipID).Rows

      assert.deepEqual([rows(SET, 'FCT_WeaponAssignment'), rows(BARE, 'FCT_WeaponAssignment')], [11, 0])
      assert.deepEqual([countOf(set.weapons, 'ready'), countOf(bare.weapons, 'blocked', 'unassigned'), set.weapons.length, bare.weapons.length], [11, 11, 11, 11])
      assert.equal(bare.controls.length, rows(BARE, 'FCT_FireControlAssignment'))
    })
    await save.planted([aimed(), [`delete from FCT_WeaponAssignment where ShipID = ${SET} and WeaponID = ${LASER} and WeaponNum = 1`]], () => check('SM: a weapon taken off its control is blocked while others are open', async () => {
      const ship = await save.shipOf(SET)

      assert.deepEqual([verdict(weaponOf(ship, LASER, 1)), verdict(weaponOf(ship, LASER, 2)), countOf(ship.weapons, 'blocked')], ['blocked unassigned', 'ready', 1])
    }))
    await check('SM: a target the race holds no contact with reads the same whether it exists or not', async () => {
      const read = []

      for (const id of [foreign, 999999999]) await save.planted([aimed({ TargetID: id })], async () => read.push(await laser()))
      const [real, none] = read.map(({ state, target }) => ({ state, target }))

      assert.deepEqual([real.state, real.target.state, real.target.order, real.target.distanceKm], ['ready', 'unknown', 'open', null])
      assert.deepEqual(real, none)
    })
    for (const [name, row, expected] of [['at the weapon\'s 2,400,000 km', seen(2400000), 'in-range open'], ['1 km past it', seen(2400001), 'out-of-range open'], ['5 s old', seen(1000, { time: GameTime - 5 }), 'unknown open'], ['by a thermal sensor', seen(1000, { method: 2 }), 'unknown open'], ['of another race', seen(1000, { race: 783 }), 'unknown open']]) {
      await save.planted([aimed(), row], () => check(`SM: a contact ${name}`, async () => assert.equal(targetText(await laser()), expected)))
    }
    await save.planted([[`insert into FCT_DamagedComponent (ShipID, ComponentID, GameID, Number) values (${SET}, ${LASER}, 141, 1)`], [`delete from FCT_WeaponAssignment where ShipID = ${SET} and WeaponID = ${LASER} and WeaponNum = 4`]], () => check('SM: damage takes the highest number and is not a missing assignment', async () => {
      const ship = await save.shipOf(SET)

      assert.deepEqual([3, 4].map((number) => verdict(weaponOf(ship, LASER, number))), ['ready', 'blocked damaged'])
      assert.equal(ship.slots.filter(({ slot }) => slot === 'unassigned').length, 0)
    }))
    await save.planted([[`delete from FCT_TechSystem where TechSystemID = ${GAUSS_CONTROL}`]], () => check('SM: a control whose design the game would not load leaves its four weapons unknown', async () => {
      const ship = await save.shipOf(SET)

      assert.deepEqual([1, 2, 3, 4].map((number) => verdict(weaponOf(ship, GAUSS, number))), Array(4).fill('unknown control-not-in-save'))
      assert.equal(countOf(ship.weapons, 'unknown', 'component-not-in-save'), 1)
    }))
    // Four lasers of 74 power at 40 a step: with 417 of reactor power each has it in two steps.
    await save.planted([1, 2, 3, 4].map((number) => ['insert into FCT_WeaponRecharge (GameID, ShipID, WeaponID, WeaponNumber, RechargeRemaining) values (141, ?, ?, ?, 74)', SET, LASER, number]), () => check('SM: four fired lasers recharge in 10 s', async () => {
      const ship = await save.shipOf(SET)

      assert.deepEqual([1, 2, 3, 4].map((number) => [verdict(weaponOf(ship, LASER, number)), weaponOf(ship, LASER, number).readyInSeconds]), Array(4).fill(['blocked recharging', 10]))
    }))
    await check('SM: another race or game reads neither the fleet nor its rows', async () => {
      const { FleetID } = place

      assert.equal(await loadFleetWeapons(save.database, { GameID: 141, RaceID: 783, FleetID }), null)
      assert.equal(await loadFleetWeapons(save.database, { GameID: 163, RaceID: 784, FleetID }), null)
      assert.deepEqual(fleetReadiness(null), [])
      const other = save.one('select FleetID, RaceID from FCT_Ship where GameID = 141 and RaceID <> 784 and FleetID > 0 limit 1')

      assert.equal(await loadFleetWeapons(save.database, { ...save.scope, FleetID: other.FleetID }), null)
    })
    await check('SM: each read that fails rejects, and none passes for an empty ship', async () => {
      const { FleetID } = place
      const reads = []

      await loadFleetWeapons({ query: (sql, options) => { reads.push(sql); return save.database.query(sql, options) } }, { ...save.scope, FleetID })
      for (const failing of reads) {
        const broken = { query: (sql, options) => (sql === failing ? Promise.reject(new Error('disk')) : save.database.query(sql, options)) }

        assert.equal(await loadFleetWeapons(broken, { ...save.scope, FleetID }).then(() => 'read', ({ message }) => message), 'disk')
      }
    })
    await check('SM: every surface-to-orbit element of the race, with what the save says it fires at', async () => {
      const rows = surfaceReadiness(await loadSurfaceWeapons(save.database, save.scope))
      const stored = save.one('select count(*) as Elements, sum(FCT_GroundUnitFormationElement.TargetSelection = 0) as Silent from FCT_GroundUnitFormationElement inner join FCT_GroundUnitFormation on FCT_GroundUnitFormation.FormationID = FCT_GroundUnitFormationElement.FormationID inner join FCT_GroundUnitClass on FCT_GroundUnitClass.GroundUnitClassID = FCT_GroundUnitFormationElement.ClassID where FCT_GroundUnitFormationElement.GameID = 141 and FCT_GroundUnitFormation.RaceID = 784 and FCT_GroundUnitClass.STOWeapon > 0')

      assert.deepEqual([rows.length, countOf(rows, 'blocked', 'do-not-fire')], [stored.Elements, stored.Silent])
      assert.ok(rows.length > 0)
    })
    await check('SM: readSnapshot detects mid-read SQLite writes, rejects persistent skew and isolates transactions', async () => {
      const snapFile = path.join(folder, 'snapshot-race.db')
      const sourceFile = path.resolve(import.meta.dir, '..', 'saves', SPOOKYEROL.file)

      fs.copyFileSync(sourceFile, snapFile)
      const reader = new Database(snapFile)
      const writer = new Database(snapFile)

      try {
        reader.run('pragma journal_mode = WAL')
        writer.run('pragma busy_timeout = 5000')
        const baseTime = reader.query('select GameTime from FCT_Game where GameID = 141').get().GameTime
        const { FleetID } = place
        const rawQuery = async (sql, { replacements = {} } = {}) => [reader.query(sql).all(Object.fromEntries(Object.entries(replacements).map(([name, value]) => [`:${name}`, value])))]

        // Non-transactional pass-through: writer commits mid-read on attempt 1; snapshot retries and reads consistent post-write rows.
        let calls = 0
        let mutated = false
        const nonTxDb = {
          query: (sql, options) => {
            calls++
            if (!mutated && calls === 5) {
              mutated = true
              writer.run('update FCT_Game set GameTime = ? where GameID = 141', [baseTime + 5])
              writer.run('update FCT_Ship set FireDelay = 30 where ShipID = ?', [SET])
            }

            return rawQuery(sql, options)
          },
        }
        const retried = await loadFleetWeapons(nonTxDb, { ...save.scope, FleetID })

        assert.equal(retried.revision.gameTime, baseTime + 5)
        assert.equal(retried.ships.find((entry) => entry.ShipID === SET).FireDelay, 30)
        assert.ok(calls > 20)

        // Persistent writer mutation on every attempt rejects instead of returning mixed revisions.
        let step = 0
        let tick = 10
        const skewedDb = {
          query: (sql, options) => {
            step++
            if (sql.startsWith('select FCT_Fleet.FleetID')) writer.run('update FCT_Game set GameTime = ? where GameID = 141', [baseTime + (++tick)])

            return rawQuery(sql, options)
          },
        }

        assert.equal(await loadFleetWeapons(skewedDb, { ...save.scope, FleetID }).then(() => 'read', (error) => error.message), 'The save changed while the fleet was being read.')
        assert.ok(step > 0)

        // Transactional read in WAL mode isolates pre-write GameTime and FireDelay in one attempt despite a mid-read commit.
        const beforeTx = reader.query('select GameTime from FCT_Game where GameID = 141').get().GameTime
        let txCalls = 0
        let txMutated = false
        const txDb = {
          transaction: async (work) => {
            reader.run('begin')
            try {
              const result = await work({})

              reader.run('commit')

              return result
            } catch (error) {
              reader.run('rollback')
              throw error
            }
          },
          query: (sql, options) => {
            txCalls++
            if (!txMutated && txCalls === 5) {
              txMutated = true
              writer.run('update FCT_Game set GameTime = ? where GameID = 141', [beforeTx + 50])
              writer.run('update FCT_Ship set FireDelay = 99 where ShipID = ?', [SET])
            }

            return rawQuery(sql, options)
          },
        }
        const isolated = await loadFleetWeapons(txDb, { ...save.scope, FleetID })

        assert.deepEqual([isolated.revision.gameTime, isolated.ships.find((entry) => entry.ShipID === SET).FireDelay, Number.isInteger(isolated.revision.dataVersion)], [beforeTx, 30, true])
        assert.equal(txCalls, 18)
      } finally {
        reader.close()
        writer.close()
        for (const suffix of ['', '-wal', '-shm']) {
          if (fs.existsSync(`${snapFile}${suffix}`)) fs.unlinkSync(`${snapFile}${suffix}`)
        }
      }
    })
  })

  await withSave(HAZZARY, async (save) => {
    // 271920 has box launchers 175318, nine missiles chosen and three on a control, at an own transfer station. 272442 has ten long-range controls 175474 with a target each and no missile of the type its launchers 175321 ask for.
    const [FIGHTER, FRIGATE, BOX, LAUNCHERS, LONG_CONTROL, SHOT] = [271920, 272442, 175318, 175321, 175474, 175337]
    const box = async (number) => weaponOf(await save.shipOf(FIGHTER), BOX, number)
    const fired = (seconds) => [`insert into FCT_WeaponRecharge (GameID, ShipID, WeaponID, WeaponNumber, RechargeRemaining) values (163, ${FIGHTER}, ${BOX}, 1, ${seconds})`]

    await check('HZ: a chosen missile is no assignment', async () => assert.deepEqual([verdict(await box(1)), verdict(await box(4))], ['ready', 'blocked unassigned']))
    await check('HZ: over the race, unassigned launchers and launchers without their missile, as SQL counts them', async () => {
      const fleets = save.db.query('select distinct FleetID from FCT_Ship where GameID = 163 and RaceID = 909').all()
      const weapons = []
      const listed = []

      for (const { FleetID } of fleets) {
        const loaded = await loadFleetWeapons(save.database, { ...save.scope, FleetID })

        weapons.push(...fleetReadiness(loaded).flatMap((ship) => ship.weapons))
        listed.push(...fleetChecklist(loaded).ships.flatMap(({ groups }) => groups))
      }
      const mounted = save.one('select sum(FCT_ClassComponent.NumComponent) as Weapons from FCT_Ship inner join FCT_ClassComponent on FCT_ClassComponent.ClassID = FCT_Ship.ShipClassID inner join FCT_ShipDesignComponents on FCT_ShipDesignComponents.SDComponentID = FCT_ClassComponent.ComponentID and FCT_ShipDesignComponents.GameID in (0, 163) where FCT_Ship.GameID = 163 and FCT_Ship.RaceID = 909 and FCT_ShipDesignComponents.Weapon = 1').Weapons
      const assigned = save.one('select count(*) as Rows, sum(not exists (select 1 from FCT_ShipWeapon inner join FCT_MissileAssignment on FCT_MissileAssignment.MissileID = FCT_ShipWeapon.MissileID and FCT_MissileAssignment.ShipID = FCT_ShipWeapon.ShipID where FCT_ShipWeapon.ShipID = FCT_WeaponAssignment.ShipID and FCT_MissileAssignment.WeaponID = FCT_WeaponAssignment.WeaponID and FCT_MissileAssignment.WeaponNum = FCT_WeaponAssignment.WeaponNum)) as Short from FCT_WeaponAssignment inner join FCT_Ship on FCT_Ship.ShipID = FCT_WeaponAssignment.ShipID where FCT_Ship.GameID = 163 and FCT_Ship.RaceID = 909')

      assert.deepEqual([weapons.length, countOf(weapons, 'blocked', 'unassigned'), countOf(weapons, 'blocked', 'out-of-ammunition')], [mounted, mounted - assigned.Rows, assigned.Short])
      assert.ok(assigned.Short > 0)
      // The checklist holds every weapon once.
      assert.equal(listed.reduce((total, { members }) => total + members.length, 0), mounted)
    })
    await save.planted([[`update FCT_FireControlAssignment set OpenFire = 1 where ShipID = ${FRIGATE} and FCTypeID = ${LONG_CONTROL}`]], () => check('HZ: ten controls set to open fire make no unassigned launcher ready', async () => {
      const { weapons, controls } = await save.shipOf(FRIGATE)
      // The launchers on a control whose missile is aboard.
      const supplied = save.one(`select count(*) as Launchers from FCT_WeaponAssignment inner join FCT_MissileAssignment on FCT_MissileAssignment.ShipID = FCT_WeaponAssignment.ShipID and FCT_MissileAssignment.WeaponID = FCT_WeaponAssignment.WeaponID and FCT_MissileAssignment.WeaponNum = FCT_WeaponAssignment.WeaponNum inner join FCT_ShipWeapon on FCT_ShipWeapon.ShipID = FCT_WeaponAssignment.ShipID and FCT_ShipWeapon.MissileID = FCT_MissileAssignment.MissileID where FCT_WeaponAssignment.ShipID = ${FRIGATE}`).Launchers

      assert.deepEqual([controls.filter(({ OpenFire }) => OpenFire).length, countOf(weapons, 'ready'), countOf(weapons, 'blocked', 'unassigned')], [10, supplied, 9])
      assert.deepEqual([verdict(weaponOf({ weapons }, LAUNCHERS, 1)), targetText(weaponOf({ weapons }, LAUNCHERS, 1))], ['blocked out-of-ammunition', 'unknown open'])
    }))
    await save.planted([[`delete from FCT_ShipWeapon where ShipID = ${FIGHTER}`]], () => check('HZ: an empty magazine', async () => assert.equal(verdict(await box(1)), 'blocked magazine-empty')))
    await check('component: a switch of the race, the save or the fleet leaves no row of the one before', async () => {
      const { FleetID } = save.fleetOf(FIGHTER)
      const getters = { database: save.database, ...save.scope }
      const { vm, marks } = await checklistOf(getters, { fleetId: FleetID })
      const none = { failed: false, loading: true, notice: null, ships: [] }
      const read = async () => {
        await vm.runAsync('fleetWeapons')

        return marks()
      }
      const own = await read()
      const armed = save.one('select count(distinct FCT_Ship.ShipID) as Ships from FCT_Ship inner join FCT_ClassComponent on FCT_ClassComponent.ClassID = FCT_Ship.ShipClassID inner join FCT_ShipDesignComponents on FCT_ShipDesignComponents.SDComponentID = FCT_ClassComponent.ComponentID and FCT_ShipDesignComponents.GameID in (0, 163) where FCT_Ship.GameID = 163 and FCT_Ship.RaceID = 909 and FCT_Ship.FleetID = ? and FCT_ShipDesignComponents.Weapon = 1', FleetID).Ships

      assert.deepEqual([own.failed, own.loading, own.notice, own.ships.length], [false, false, null, armed])
      assert.ok(armed > 0)
      // Each switch hides the rows at once, before the next read is even asked for.
      for (const [name, value, back] of [['RaceID', 912, 909], ['GameID', 141, 163], ['database', { query: save.database.query }, save.database]]) {
        getters[name] = value
        assert.deepEqual(marks(), none, name)
        getters[name] = back
        assert.deepEqual(marks(), own, name)
      }
      vm.fleetId = -1
      assert.deepEqual(marks(), none)
      assert.deepEqual(await read(), { ...none, loading: false, notice: 'fleet' })
      // A read asked for the race before that comes in after the switch is no answer for the race open now.
      vm.fleetId = FleetID
      const late = vm.runAsync('fleetWeapons')

      getters.RaceID = 912
      await late
      assert.deepEqual(marks(), none)
      assert.deepEqual(await read(), { ...none, loading: false, notice: 'fleet' })
      vm.fleetId = null
      assert.deepEqual(marks(), { ...none, loading: false })
    })
    await save.planted([[`delete from FCT_MissileType where MissileID = ${SHOT}`]], () => check('HZ: a missile type the save does not hold is unknown and not an empty magazine', async () => assert.equal(verdict(await box(1)), 'unknown missile-not-in-save')))
    await save.planted([[`update FCT_ShipWeapon set Amount = 2 where ShipID = ${FIGHTER}`]], () => check('HZ: three ready launchers share two missiles', async () => assert.deepEqual((await save.shipOf(FIGHTER)).stock, [{ missileId: SHOT, readyLaunchers: 3, aboard: 2 }])))
    await save.planted([fired(0.5)], () => check('HZ: a box launcher reloads at the race\'s transfer station', async () => assert.equal(verdict(await box(1)), 'ready')))
    await save.planted([fired(0.5), ['update FCT_Population set SystemBodyID = -1 where GameID = 163 and RaceID = 909 and SystemID = ?', save.fleetOf(FIGHTER).SystemID]], () => check('HZ: a transfer station at a body the save does not hold leaves the reload unknown', async () => assert.equal(verdict(await box(1)), 'unknown reload-rate-unknown')))
    await save.planted([fired(0.5), ['update FCT_Fleet set Xcor = Xcor + 1 where FleetID = ?', save.fleetOf(FIGHTER).FleetID]], () => check('HZ: and not 1 km from it', async () => assert.equal(verdict(await box(1)), 'blocked reload-needs-hangar-or-transfer-point')))
  })

  await withSave(WATEM, async (save) => {
    // 272229 is aboard 272274, whose captain has 1.1 and so gives 1.05: 5.25 s of reload a step. Its launcher 175341 #2 has 4,239.75 s left: 808 steps. 272206 has a missile ready and a waypoint of its own for a target that is no longer there.
    const [CRAFT, CARRIER, SCOUT, LAUNCHERS] = [272229, 272274, 272206, 175341]
    const launcher = async () => weaponOf(await save.shipOf(CRAFT), LAUNCHERS, 2)

    await check('WH: a launcher reloads aboard its carrier by the captain\'s bonus', async () => {
      const { holds } = await save.shipOf(CRAFT)

      assert.deepEqual([verdict(await launcher()), (await launcher()).readyInSeconds], ['blocked reloading', 808 * 5])
      assert.deepEqual([holds.attack.launchers.includes('docked'), holds.defence.docked], [true, true])
    })
    await save.planted([[`update FCT_WeaponRecharge set RechargeRemaining = 5.2 where ShipID = ${CRAFT} and WeaponID = ${LAUNCHERS} and WeaponNumber = 2`]], () => check('WH: 5.2 s left clear in a step of 5.25', async () => assert.equal((await launcher()).reasons.includes('reloading'), false)))
    // Outside a hangar and away from a transfer point the box launcher does not reload, where 5 s cleared in a step aboard the carrier.
    await save.planted([[`update FCT_WeaponRecharge set RechargeRemaining = 5 where ShipID = ${CRAFT} and WeaponID = ${LAUNCHERS} and WeaponNumber = 2`], ['delete from FCT_Ship where ShipID = ?', CARRIER]], () => check('WH: a ship whose carrier is not in the save is not docked and reloads by the rules outside a hangar', async () => {
      const { holds, carrierMissing } = await save.shipOf(CRAFT)

      assert.ok((await launcher()).reasons.includes('reload-needs-hangar-or-transfer-point'))
      assert.deepEqual([holds.attack.launchers.includes('docked'), holds.defence.docked, carrierMissing], [false, false, true])
    }))
    await save.planted([[`update FCT_WeaponRecharge set RechargeRemaining = 5.2 where ShipID = ${CRAFT} and WeaponID = ${LAUNCHERS} and WeaponNumber = 2`], ['delete from FCT_Commander where CommandID = ?', CARRIER]], () => check('WH: and not without the captain', async () => assert.ok((await launcher()).reasons.includes('reloading'))))
    await check('WH: a compatible launcher with an unknown target is ready, its target unknown', async () => {
      const ready = (await save.shipOf(SCOUT)).weapons.filter(({ state }) => state === 'ready')

      assert.deepEqual(ready.map((entry) => [entry.number, targetText(entry)]), [[1, 'unknown closed']])
    })
    // The two saves share the game and race numbers, so a fleet of the one must not answer in the other.
    await check('WH: a fleet read from one save has the ships of that save alone', async () => {
      const { FleetID } = save.fleetOf(CRAFT)
      const names = save.db.query('select ShipID from FCT_Ship where GameID = 163 and RaceID = 909 and FleetID = ? order by ShipID').all(FleetID).map(({ ShipID }) => ShipID)

      assert.deepEqual(fleetReadiness(await loadFleetWeapons(save.database, { ...save.scope, FleetID })).map(({ shipId }) => shipId).sort((a, b) => a - b), names)
    })
  })
} finally {
  copies.forEach(([db, file]) => {
    db.close()
    fs.unlinkSync(file)
  })
  fs.rmdirSync(folder)
}

console.log(`${passed} of ${checks} weapon readiness checks passed`)
