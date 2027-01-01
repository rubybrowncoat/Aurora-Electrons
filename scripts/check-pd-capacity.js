/*
  Checks the point defence capacity of a race's ships (src/renderer/utilities/pd-capacity.js, defence-view.js and src/renderer/components/readiness/): what is possible, what the save assigns, and what an assumed set of fire controls and assignments would give.

  bun scripts/check-pd-capacity.js

  Expected values come from the rules stated here, worked by hand on the stored figures named in each case, and from SQL on a played save, never from the module:
  - A beam fire control serves every weapon put on it, a single-weapon one serves one. A missile fire control serves no beam weapon, and a close-in weapon needs none.
  - Where every control is a single-weapon one and there are fewer than weapons, the weapons with the most shots count first.
  - Modes 2, 3 and 4 fire as missiles arrive, mode 1 at the end of the increment. In mode 0 a control does not fire in defence.
  - The shots lost are those possible less those assigned. The weapons without a control are another count: some can stay without one and lose nothing.
  - An assignment that cannot be read is neither assigned nor lost. A component that is not in the save leaves the capacity open.
  - What is assumed changes its own column alone. It never changes a stored figure or a row that was read.

  Every planted row is written to a copy of the save in the temp folder and rolled back after its check. A save that is not there is reported as skipped. Prints `N of N point defence capacity checks passed`; exit code 1 when a check fails.
*/
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { Database } from 'bun:sqlite'
import Vue from 'vue'
import { NOTHING_ASSUMED, assumedDefence, editAssignments, fleetDefence, mixedControls, replayAssignments } from '../src/renderer/utilities/defence-view'
import { asDesigned, assumedAssignments, avoidableLoss, hypotheticalPd, pdCapacity, pdConfiguration, withAdded } from '../src/renderer/utilities/pd-capacity'
import { loadFleetWeapons, weaponSlots } from '../src/renderer/utilities/weapon-readiness'
import assert from './lib/bounded-assert'
import { instantiate, loadModules, loadPage } from './lib/page-loader'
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

// ---------- hand-worked ships ----------

// Turret 1 fires 64 shots, gun 2 fires 6, gun 3 128. 11 is a normal beam control, 12 a single-weapon one, 13 a missile control, 21 a close-in weapon of 10 shots.
const [BEAM, BEAM_CONTROL, MISSILE_CONTROL, CIWS] = [15, 19, 25, 51]
const SINGLE = 6
const gun = (SDComponentID, NumberOfShots) => ({ SDComponentID, Name: `Gun ${SDComponentID}`, ComponentTypeID: BEAM, Weapon: 1, BeamWeapon: 1, NumberOfShots, ComponentValue: 1, PowerRequirement: 0, RechargeRate: 0, SpecialFunction: 0 })
const fitting = (SDComponentID, ComponentTypeID, fields = {}) => ({ SDComponentID, Name: `Fitting ${SDComponentID}`, ComponentTypeID, Weapon: 0, BeamWeapon: 0, NumberOfShots: 0, ComponentValue: 1, PowerRequirement: 0, RechargeRate: 0, SpecialFunction: 0, ...fields })
const DESIGNS = new Map([gun(1, 64), gun(2, 6), gun(3, 128), fitting(11, BEAM_CONTROL), fitting(12, BEAM_CONTROL, { SpecialFunction: SINGLE }), fitting(13, MISSILE_CONTROL), fitting(21, CIWS, { Weapon: 1, BeamWeapon: 1, ComponentValue: 10 })].map((row) => [row.SDComponentID, row]))
// [id, mounted, destroyed]
const partsOf = (...rows) => rows.map(([id, mounted, lost = 0]) => ({ id, design: DESIGNS.get(id) || null, mounted, working: mounted - lost }))
const assign = (WeaponID, WeaponNum, FCTypeID, FCNum = 1) => ({ WeaponID, WeaponNum, FCTypeID, FCNum })
const policy = (FCTypeID, FCNum = 1, fields = {}) => ({ FCTypeID, FCNum, TargetID: 0, TargetType: 0, OpenFire: 0, PointDefenceMode: 0, PDFireConcentration: 1000, PointDefencePriority: 3, MinimumAMMRange: 0, ...fields })
// A ship's capacity, stored figures and loss.
const audit = (parts, assignments = [], rows = []) => {
  const { slots } = weaponSlots({ parts, designs: DESIGNS, assignments, controls: rows })
  const capacity = pdCapacity(parts)
  const configuration = pdConfiguration({ parts, slots, rows })

  return { capacity, configuration, slots, loss: avoidableLoss({ capacity, configuration }) }
}
// [possible, assigned, weapons without a control, lost]
const totals = ({ capacity, configuration, loss }) => [capacity.shots, configuration.shots.assigned, configuration.slots.unassigned, loss]
const assumedTotals = ({ capacity, configuration }) => totals({ capacity, configuration, loss: avoidableLoss({ capacity, configuration }) })
const limitOf = (...rows) => {
  const { shots, limit } = pdCapacity(partsOf(...rows))

  return [shots, limit]
}

await check('possible: the weapons, or the controls that are too few for them', () => {
  const assignable = (...rows) => pdCapacity(partsOf(...rows)).assignable

  // One of three turrets can stand on one single-weapon control.
  assert.deepEqual([assignable([1, 3], [11, 1]), assignable([1, 3], [12, 1]), assignable([1, 3]), assignable([1, 3], [99, 1])], [3, 1, 0, null])
  assert.deepEqual([limitOf([1, 3], [11, 1]), limitOf([1, 3], [12, 1]), limitOf([1, 3], [12, 3]), limitOf([1, 5], [11, 1], [12, 1])], [[192, 'weapons'], [64, 'single-weapon-controls'], [192, 'weapons'], [320, 'weapons']])
  // Of 6, 128 and 64 shots two single-weapon controls take the 128 and the 64.
  assert.deepEqual(limitOf([2, 1], [3, 1], [1, 1], [12, 2]), [192, 'single-weapon-controls'])
  assert.deepEqual([limitOf([1, 2], [13, 1]), limitOf([1, 2], [11, 1, 1]), limitOf([11, 1]), limitOf([1, 2, 2], [11, 1])], [[0, 'no-control'], [0, 'no-control'], [0, 'no-weapons'], [0, 'no-weapons']])
})

await check('possible: a close-in weapon stands apart, and a component not in the save leaves the figure open', () => {
  const { shots, limit, ciwsShots } = pdCapacity(partsOf([21, 2], [11, 1]))

  assert.deepEqual([shots, limit, ciwsShots], [0, 'no-weapons', 20])
  assert.deepEqual([limitOf([1, 2], [11, 1], [99, 1]), limitOf([1, 2], [11, 1], [99, 1, 1])], [[null, 'unresolved-parts'], [128, 'weapons']])
})

await check('possible: the class is counted without the damage of the ship', () => {
  const parts = partsOf([1, 4, 1], [11, 1])

  assert.deepEqual([pdCapacity(asDesigned(parts)).shots, pdCapacity(parts).shots, parts[0].working], [256, 192, 3])
})

await check('assigned: 64 of 64 with two weapons without a control and nothing lost, and the same weapons on a normal control', () => {
  assert.deepEqual(totals(audit(partsOf([1, 3], [12, 1]), [assign(1, 1, 12)], [policy(12)])), [64, 64, 2, 0])
  assert.deepEqual(totals(audit(partsOf([1, 3], [11, 1]), [assign(1, 1, 11)], [policy(11)])), [192, 64, 2, 128])
})

await check('assigned: each mode in its pass, for the weapons of its own control', () => {
  const parts = partsOf([1, 5], [11, 5])
  const { configuration } = audit(parts, [1, 2, 3, 4, 5].map((number) => assign(1, number, 11, number)), [0, 1, 2, 3, 4].map((mode, index) => policy(11, index + 1, { PointDefenceMode: mode })))

  assert.deepEqual(configuration.shots, { assigned: 320, arrival: 192, area: 64, noMode: 64 })
  assert.deepEqual(configuration.controls.map(({ number, mode, weapons, shots }) => [number, mode, weapons, shots]), [[1, 0, 1, 64], [2, 1, 1, 64], [3, 2, 1, 64], [4, 3, 1, 64], [5, 4, 1, 64]])
})

await check('assigned: a cap on the shots per target lowers no figure, and a control without a row has no settings', () => {
  const parts = partsOf([1, 1], [11, 2])
  const { configuration } = audit(parts, [assign(1, 1, 11)], [policy(11, 1, { PointDefenceMode: 2, PDFireConcentration: 1 })])

  assert.equal(configuration.shots.arrival, 64)
  assert.deepEqual(configuration.controls.map(({ mode, cap, priority }) => [mode, cap, priority]), [[2, 1, 3], [null, null, null]])
})

await check('assigned: slots that cannot be read or do not fit are in no other group, and leave the loss open', () => {
  // 1 fits; 2 is on two controls; 3 on a design not in the save; 4 on a missile control; 5 on a number that is not aboard; 6 on none. The same row twice is one assignment.
  const rows = [assign(1, 1, 11), assign(1, 1, 11), assign(1, 2, 11), assign(1, 2, 12), assign(1, 3, 98), assign(1, 4, 13), assign(1, 5, 11, 2)]
  const { configuration, loss } = audit(partsOf([1, 6], [11, 1], [12, 1], [13, 1]), rows, [policy(11), policy(12), policy(13)])

  assert.deepEqual([configuration.slots, configuration.shots.assigned, loss], [{ assigned: 1, unassigned: 1, unknown: 3, incompatible: 1 }, 64, null])
  // A weapon on the wrong kind of control is known not to count, so its shots are lost.
  assert.deepEqual(totals(audit(partsOf([1, 2], [11, 1], [13, 1]), [assign(1, 1, 11), assign(1, 2, 13)], [policy(11), policy(13)])), [128, 64, 0, 64])
})

// ---------- what is assumed ----------

await check('assumed: one normal control beside a single-weapon one takes 64 shots to 192, and the stored figures stay', () => {
  const parts = partsOf([1, 3], [12, 1])
  const stored = audit(parts, [assign(1, 1, 12)], [policy(12)])
  const before = JSON.stringify([parts, stored])
  const more = withAdded(parts, { normal: 1 })
  const nothingMoved = hypotheticalPd({ parts: more, rows: [policy(12)], kept: stored.slots })
  const { kept, assignments } = assumedAssignments({ parts: more, slots: stored.slots, choices: { 1: 'added' } })
  const moved = hypotheticalPd({ parts: more, rows: [policy(12)], kept, assignments, modes: [{ controlId: 'added', controlNumber: 1, mode: 3 }] })

  assert.deepEqual([assumedTotals(nothingMoved), assumedTotals(moved), moved.refused], [[192, 64, 2, 128], [192, 192, 0, 0], []])
  assert.deepEqual([moved.configuration.shots.arrival, moved.configuration.controls.find(({ id }) => id === 'added').weapons], [192, 3])
  assert.equal(JSON.stringify([parts, stored]), before)
})

await check('assumed: what the game would refuse is named by weapon and reason and counts for nothing', () => {
  const parts = partsOf([1, 3], [11, 2], [12, 1])
  const put = (weaponId, number, controlId, controlNumber = 1) => ({ weaponId, number, controlId, controlNumber })
  const { refused, configuration } = hypotheticalPd({ parts, assignments: [put(1, 1, 11), put(1, 1, 11, 2), put(1, 4, 11), put(1, 0, 11), put(5, 1, 11), put(1, 2, 11, 3), put(1, 2, 12), put(1, 3, 12)] })

  assert.deepEqual(refused, [
    { weaponId: 1, number: 1, reason: 'slot-assigned-twice' },
    { weaponId: 1, number: 4, reason: 'no-such-slot' },
    { weaponId: 1, number: 0, reason: 'no-such-slot' },
    { weaponId: 5, number: 1, reason: 'no-such-slot' },
    { weaponId: 1, number: 2, reason: 'no-such-control' },
    { weaponId: 1, number: 3, reason: 'single-weapon-control' },
  ])
  // Weapon 1 on the normal control and 2 on the single-weapon one stand. Neither control has a mode.
  assert.deepEqual([configuration.shots, configuration.slots], [{ assigned: 128, arrival: 0, area: 0, noMode: 128 }, { assigned: 2, unassigned: 1, unknown: 0, incompatible: 0 }])
})

await check('assumed: weapons on single-weapon controls take a free one each, and the rest are refused', () => {
  const parts = partsOf([1, 3], [2, 1], [12, 3])
  // Gun 2 stays on copy 2, so copies 1 and 3 are free for three turrets.
  const { slots } = audit(parts, [assign(2, 1, 12, 2)], [policy(12, 2)])
  const { kept, assignments } = assumedAssignments({ parts, slots, choices: { 1: 12 } })
  const { configuration, refused } = hypotheticalPd({ parts, rows: [policy(12, 2)], kept, assignments })

  assert.deepEqual([configuration.shots.assigned, configuration.slots.unassigned, refused], [134, 1, [{ weaponId: 1, number: 3, reason: 'single-weapon-control' }]])
  assert.deepEqual(configuration.controls.map(({ number, weapons }) => [number, weapons]), [[1, 1], [2, 1], [3, 1]])
})

await check('assumed: a refused weapon changes nothing of the control it was refused on', () => {
  // Turret 1 stays on the only single-weapon control, in arrival mode. Gun 2 is put on it too, with area defence chosen.
  const parts = partsOf([1, 1], [2, 1], [12, 1])
  const rows = [policy(12, 1, { PointDefenceMode: 2 })]
  const { slots } = audit(parts, [assign(1, 1, 12)], rows)
  const { kept, assignments } = assumedAssignments({ parts, slots, choices: { 2: 12 } })
  const { configuration, accepted, refused } = hypotheticalPd({ parts, rows, kept, assignments, modes: [{ controlId: 12, controlNumber: 1, mode: 1 }] })

  assert.deepEqual([accepted, refused.map(({ reason }) => reason)], [[], ['single-weapon-control']])
  assert.deepEqual([configuration.shots, configuration.controls[0].mode], [{ assigned: 64, arrival: 64, area: 0, noMode: 0 }, 2])
})

// ---------- a fleet as it is shown ----------

const shipRow = (ShipID, ShipClassID) => ({ ShipID, ShipName: `Ship ${ShipID}`, ShipClassID, ClassName: `Class ${ShipClassID}`, FleetID: 5, MothershipID: 0, FireDelay: 0, SensorDelay: 0, SyncFire: 0, CrewMorale: 1, CommandBonus: 1 })
const loadedOf = ({ ships, mounts, assignments = [], controls = [] }) => ({ fleet: { FleetID: 5, SystemID: 1, Xcor: 0, Ycor: 0 }, ships, components: mounts.map(([ClassID, ComponentID, NumComponent]) => ({ ClassID, ComponentID, NumComponent })), designs: [...DESIGNS.values()], damage: [], assignments, controls, chosen: [], missiles: [], stock: [], recharges: [], decoys: [], officers: [], transferPoints: [], contacts: [], waypoints: [] })
const on = (row, ShipID = 1) => ({ ...row, ShipID })
const figure = ({ value, atLeast, result }) => [value, atLeast, result && result.status]
// Ship 1 has three turrets on one single-weapon control, the first assigned in mode 2.
const LONE = loadedOf({ ships: [shipRow(1, 9)], mounts: [[9, 1, 3], [9, 12, 1]], assignments: [on(assign(1, 1, 12))], controls: [on(policy(12, 1, { PointDefenceMode: 2 }))] })
const target = (controlId, controlNumber = 1) => ({ controlId, controlNumber })
const change = (ship, assumed, weaponId, destination, number) => editAssignments(ship, assumed, assumedDefence(ship, assumed), { weaponId, number, target: destination })
const group = (ship, weaponId, controlId, mode, normal = 0) => {
  const result = change(ship, { ...NOTHING_ASSUMED, added: { normal, single: 0 } }, weaponId, target(controlId))

  return { ...result, modes: Object.fromEntries(Object.values(result.choices).map(({ controlId, controlNumber }) => [`${controlId}:${controlNumber}`, mode])) }
}
const ADDED = group(fleetDefence(LONE).ships[0], 1, 'added', 2, 1)

const allOf = (column) => [column.possible, column.loss, ...Object.values(column.shots)]

await check('shown: an assumption fills its own column, marked, and leaves the rows and the stored column alone', () => {
  const [ship] = fleetDefence(LONE).ships
  const before = JSON.stringify([LONE, ship])
  const assumption = assumedDefence(ship, ADDED)

  assert.deepEqual([JSON.stringify([LONE, ship]), assumedDefence(ship, NOTHING_ASSUMED)], [before, null])
  assert.deepEqual([figure(ship.stored.possible), figure(ship.stored.shots.assigned), figure(ship.stored.loss)], [[64, false, 'estimated'], [64, false, 'confirmed'], [0, false, 'estimated']])
  // An estimate stays one, as it is the weaker of the two.
  assert.deepEqual([assumption.possible, assumption.shots.assigned, assumption.shots.arrival, assumption.loss].map(figure), [[192, false, 'estimated'], [192, false, 'assumed'], [192, false, 'assumed'], [0, false, 'estimated']])
  assert.deepEqual(assumption.basis, [{ kind: 'added', id: 'added', count: 1 }, { kind: 'control', weaponId: 1, id: 'added', controlNumber: 1, numbers: [1, 2, 3] }, { kind: 'mode', id: 'added', number: 1, mode: 2 }])
  // Each figure of the column carries what the stored figure of the same kind has and all it rests on beside it.
  const added = (index) => allOf(assumption)[index].result.assumptions.filter((entry) => !allOf(ship.stored)[index].result.assumptions.includes(entry)).length

  assert.deepEqual(allOf(assumption).map((_figure, index) => added(index)), allOf(assumption).map(() => assumption.basis.length))
})

await check('shown: weapons on too few single-weapon controls, and a refused one that changes nothing', () => {
  const [ship] = fleetDefence(LONE).ships

  // One of three can be assigned and is; the two without a control are told whatever is lost.
  assert.deepEqual([ship.stored.assignable, ship.stored.working, ship.stored.onControl, ship.stored.unassigned].map(({ value }) => value), [1, 3, 1, 2])
  const crowded = assumedDefence(ship, group(ship, 1, 12, 1))

  assert.deepEqual([crowded.refused.map(({ reason, numbers }) => [reason, numbers]), crowded.used.map(({ id, mode, stored }) => [id, mode, stored])], [[['single-weapon-control', [2, 3]]], [[12, 1, false]]])
  assert.deepEqual([crowded.shots.area.value, ship.stored.shots.arrival.value, ship.stored.shots.area.value], [64, 64, 0])
  // One turret stands, and only that one is told as assigned.
  assert.deepEqual(crowded.basis, [{ kind: 'control', weaponId: 1, id: 12, controlNumber: 1, numbers: [1] }, { kind: 'mode', id: 12, number: 1, mode: 1 }, { kind: 'refused', weaponId: 1, reason: 'single-weapon-control', numbers: [2, 3] }])
  // Gun 2 is refused on the control turret 1 keeps: no assignment is told, and the mode is neither offered nor said to be assumed.
  const [pair] = fleetDefence(loadedOf({ ships: [shipRow(1, 9)], mounts: [[9, 1, 1], [9, 2, 1], [9, 12, 1]], assignments: [on(assign(1, 1, 12))], controls: [on(policy(12, 1, { PointDefenceMode: 2 }))] })).ships
  const refused = assumedDefence(pair, { ...NOTHING_ASSUMED, choices: { '2:1': target(12) }, modes: { '12:1': 1 } })

  assert.deepEqual([refused.used, refused.basis, refused.notes, refused.shots.arrival.value, refused.shots.area.value], [[], [{ kind: 'refused', weaponId: 2, reason: 'single-weapon-control', numbers: [1] }], [], 64, 0])
  // The column stays marked, as Gun 2 is in it without a control.
  assert.equal(refused.shots.assigned.result.status, 'assumed')
})

await check('shown: a design without a working weapon is not offered, and assuming it gives nothing', () => {
  const loaded = { ...loadedOf({ ships: [shipRow(1, 9)], mounts: [[9, 1, 1], [9, 2, 1], [9, 11, 1]] }), damage: [on({ ComponentID: 2, Number: 1 })] }
  const [ship] = fleetDefence(loaded).ships

  assert.deepEqual([ship.weapons.map(({ id }) => id), assumedDefence(ship, group(ship, 2, 11, 1))], [[1], null])
})

await check('shown: a normal control with copies in different modes is named, as its first copy takes the weapons', () => {
  const namesOf = (id, mode) => mixedControls(fleetDefence(loadedOf({ ships: [shipRow(1, 9)], mounts: [[9, 1, 1], [9, id, 2]], controls: [on(policy(id, 1, { PointDefenceMode: 2 })), on(policy(id, 2, { PointDefenceMode: mode }))] })).ships[0]).map((control) => control.id)

  // The weapons of a single-weapon control go on a copy each.
  assert.deepEqual([namesOf(11, 1), namesOf(11, 2), namesOf(12, 1)], [[11], [], []])
})

await check('shown: what limits a ship is told by its code', () => {
  const codes = (loaded) => fleetDefence(loaded).ships[0].findings.map(({ code, count }) => [code, count])

  assert.deepEqual(codes(LONE), [['spare', 2]])
  const wide = loadedOf({ ships: [shipRow(1, 9)], mounts: [[9, 1, 3], [9, 11, 1]], assignments: [on(assign(1, 1, 11))], controls: [on(policy(11))] })

  assert.deepEqual(codes(wide), [['no-mode', 64]])
})

await check('shown: with an assignment that is not known the shots are the least there are, and the weapon is named', () => {
  const [ship] = fleetDefence(loadedOf({ ships: [shipRow(1, 9)], mounts: [[9, 1, 4], [9, 11, 1], [9, 13, 1]], assignments: [on(assign(1, 1, 11)), on(assign(1, 2, 98)), on(assign(1, 3, 98)), on(assign(1, 4, 13))], controls: [on(policy(11, 1, { PointDefenceMode: 2 })), on(policy(13))] })).ships

  // Least figures have no result, so none is marked as a plain count.
  assert.deepEqual([figure(ship.stored.possible), figure(ship.stored.shots.assigned), figure(ship.stored.shots.area), figure(ship.stored.loss)], [[256, false, 'estimated'], [64, true, null], [0, true, null], [null, false, null]])
  // The control that is not in the save is named with the two weapons on it. The one on the missile control is on a design that is.
  assert.deepEqual(ship.missing, [{ id: 98, numbers: [1], weapons: 2 }])
  assert.deepEqual(ship.invalid.map(({ reason, numbers }) => [reason, numbers]), [['control-not-in-save', [2, 3]], ['incompatible', [4]]])
  assert.deepEqual(ship.findings.map(({ code, count, atLeast }) => [code, count, atLeast]), [['incompatible', 1, false], ['unknown', 2, false]])
  // The two may be on the control that is known, so what it has is the least as well. The weapon without a control is none of them.
  assert.deepEqual(ship.controls.map(({ weapons, shots }) => [figure(weapons), figure(shots)]), [[[1, true, null], [64, true, null]]])
  const [noMode] = fleetDefence(loadedOf({ ships: [shipRow(1, 9)], mounts: [[9, 1, 2], [9, 11, 1]], assignments: [on(assign(1, 1, 11)), on(assign(1, 2, 98))], controls: [on(policy(11))] })).ships

  assert.deepEqual(noMode.findings.map(({ code, count, atLeast }) => [code, count, atLeast]), [['no-mode', 64, true], ['unknown', 1, false]])
})

await check('shown: a component that is not in the save and destroyed leaves the class open and the ship known', () => {
  const loaded = { ...loadedOf({ ships: [shipRow(1, 9)], mounts: [[9, 1, 2], [9, 11, 1], [9, 99, 1]] }), damage: [on({ ComponentID: 99, Number: 1 })] }
  const [{ designed, stored, unresolvedDamaged }] = fleetDefence(loaded).ships

  assert.deepEqual([figure(designed), stored.possible.value, unresolvedDamaged], [[null, false, null], 128, 1])
})

await check('shown: ships with CIWS alone, without a beam weapon, not known, no such ship and no fleet are five answers', () => {
  const fleet = loadedOf({ ships: [shipRow(1, 9), shipRow(2, 8), shipRow(3, 7), shipRow(4, 6)], mounts: [[9, 1, 1], [9, 11, 1], [8, 21, 2], [6, 11, 1]] })
  const answer = (...args) => {
    const { gone, ships, closeIn, unarmed } = fleetDefence(...args)

    return [gone, ships.map(({ shipId, stored }) => [shipId, stored.possible.value]), closeIn.map(({ shipId, shots }) => [shipId, shots]), unarmed]
  }

  assert.deepEqual([answer(null), answer(fleet, { shipId: 5 })], [['fleet', [], [], []], ['ship', [], [], []]])
  // Ship 2 has two close-in weapons of 10 shots alone and ship 4 a fire control. The save holds no component of the class of ship 3.
  assert.deepEqual([answer(fleet), answer(fleet, { shipId: 2 })], [[null, [[1, 64], [3, null]], [[2, 20]], ['Ship 4']], [null, [], [[2, 20]], []]])
  // Of ship 3 nothing is known, and fire controls assumed for it do not make its shots 0.
  const [, unknown] = fleetDefence(fleet).ships

  assert.deepEqual([unknown.known, assumedDefence(unknown, { added: { normal: 1, single: 0 }, choices: {}, modes: {} }), unknown.designed.value], [false, null, null])
})

// ---------- the components ----------

const mounted = async (name, getters, data, options = {}) => {
  const source = fs.readFileSync(path.resolve(import.meta.dir, '..', `src/renderer/components/readiness/${name}.vue`), 'utf8')
  const vm = instantiate(await loadPage(`components/readiness/${name}`), { $store: { getters: Object.assign(getters, { config: { get: (_key, fallback) => fallback } }) }, data, ...options })

  return { vm, draw: () => treeOf(renderTree(source, vm, { _t: (tag, _fallback, attrs) => ({ tag, data: { attrs }, children: [] }) }).tree) }
}

await check('component: a sole component not in the save and destroyed reports unresolvedDamaged in both folded and opened views', async () => {
  const sole = fleetDefence({ ...loadedOf({ ships: [shipRow(1, 9)], mounts: [[9, 99, 1]] }), damage: [on({ ComponentID: 99, Number: 1 })] })
  const [soleShip] = sole.ships

  assert.deepEqual([sole.unarmed, soleShip.known, soleShip.unresolvedDamaged, soleShip.designed.value, soleShip.stored.possible.value], [[], true, 1, null, 0])
  const capSource = fs.readFileSync(path.resolve(import.meta.dir, '..', 'src/renderer/components/readiness/PointDefenceCapacity.vue'), 'utf8')
  const capVm = instantiate(await loadPage('components/readiness/PointDefenceCapacity'), { $store: { getters: { config: { get: (_key, fallback) => fallback } } }, data: { fleetId: 5, shipId: null } })
  const capTree = treeOf(renderTree(capSource, Object.assign(capVm, { defence: sole, ships: [soleShip, soleShip], many: true, loading: false, failed: '', notice: null, isOpen: () => false, assumptionOf: () => NOTHING_ASSUMED, assumedDefence: () => null })).tree)

  assert.ok(capTree.some((node) => attrsOf(node)['data-unresolved-damaged'] === 1))
  const { draw: drawDef } = await mounted('ShipDefence', {}, { ship: soleShip, assumed: NOTHING_ASSUMED })

  assert.ok(drawDef().some((node) => attrsOf(node)['data-unresolved-damaged'] === 1))
})

await check('component: a CIWS-only ship with all CIWS destroyed stays in closeIn and is not listed as unarmed', async () => {
  const defence = fleetDefence({ ...loadedOf({ ships: [shipRow(2, 8)], mounts: [[8, 21, 2]] }), damage: [on({ ComponentID: 21, Number: 2 }, 2)] })

  assert.deepEqual([defence.unarmed, defence.closeIn], [[], [{ shipId: 2, name: 'Ship 2', shots: 0, designed: 20 }]])
  const capSource = fs.readFileSync(path.resolve(import.meta.dir, '..', 'src/renderer/components/readiness/PointDefenceCapacity.vue'), 'utf8')
  const capVm = instantiate(await loadPage('components/readiness/PointDefenceCapacity'), { $store: { getters: { config: { get: (_key, fallback) => fallback } } }, data: { fleetId: 5, shipId: null } })
  const capTree = treeOf(renderTree(capSource, Object.assign(capVm, { defence, ships: [], many: false, loading: false, failed: '', notice: null })).tree)
  const entry = capTree.map(attrsOf).find((attrs) => attrs['data-close-in-ship'] === 2)

  assert.deepEqual([entry['data-close-in-shots'], entry['data-close-in-designed']], [0, 20])
})

await check('component: the hypothetical column is drawn only while something is assumed', async () => {
  const drawn = async (assumed) => {
    const [ship] = fleetDefence(LONE).ships
    const { draw } = await mounted('ShipDefence', {}, { ship, assumed })
    const nodes = draw()
    const cells = nodes.filter((node) => attrsOf(node)['data-row'] === 'assigned').flatMap(treeOf).filter((node) => node.tag === 'defence-figure').map((node) => attrsOf(node).figure.value)

    return [nodes.filter((node) => 'data-hypothetical' in attrsOf(node)).length, cells]
  }

  assert.deepEqual([await drawn(NOTHING_ASSUMED), await drawn(ADDED)], [[0, [64, 64]], [1, [64, 64, 192]]])
})

await check('shown: shots in a point defence mode are those as missiles arrive and those in area defence, without the ones in no mode', () => {
  const modes = [2, 1, 0]
  const [ship] = fleetDefence(loadedOf({ ships: [shipRow(1, 9)], mounts: [[9, 1, 2], [9, 2, 1], [9, 11, 3]], assignments: [on(assign(1, 1, 11, 1)), on(assign(2, 1, 11, 2)), on(assign(1, 2, 11, 3))], controls: modes.map((mode, index) => on(policy(11, index + 1, { PointDefenceMode: mode }))) })).ships

  assert.deepEqual([ship.stored.shots.defending, ship.stored.shots.noMode, ship.stored.shots.assigned, ship.stored.possible].map(({ value }) => value), [70, 64, 134, 134])
})

await check('component: the shots assigned stand with their three parts, apart from the loss and from the counts of weapons', async () => {
  const [ship] = fleetDefence(LONE).ships
  const { draw } = await mounted('ShipDefence', {}, { ship, assumed: NOTHING_ASSUMED })
  const bodies = draw().filter(({ tag }) => tag === 'tbody').map((body) => treeOf(body).map((node) => attrsOf(node)).filter((attrs) => attrs['data-row']).map((attrs) => [attrs['data-row'], 'data-part' in attrs && attrs['data-part'] !== null])).filter((rows) => rows.length)

  assert.deepEqual(bodies, [[['assigned', false], ['arrival', true], ['area', true], ['noMode', true]], [['loss', false]], [['charged', false], ['available', false]], [['weapons', false], ['unassigned', false]]])
})

await check('component: what is refused is drawn beside the hypothetical column while the editor is folded', async () => {
  const [ship] = fleetDefence(LONE).ships
  const { vm, draw } = await mounted('ShipDefence', {}, { ship, assumed: group(ship, 1, 12, 1) })

  assert.equal(vm.assuming, false)
  assert.deepEqual(draw().map((node) => attrsOf(node)).filter((attrs) => attrs['data-refused']).map((attrs) => [attrs['data-refused'], attrs['data-numbers']]), [['single-weapon-control', '2 3']])
})

await check('component: each input hands on the whole assumption, and an added control that goes takes its weapons with it', async () => {
  const sent = []
  const [ship] = fleetDefence(LONE).ships
  const data = { ship, assumed: ADDED, outcome: assumedDefence(ship, ADDED) }
  const { vm } = await mounted('AssumedDefence', {}, data, { emit: (_name, value) => sent.push(value) })
  const before = JSON.stringify(ADDED)

  // A field gives text. What is no whole number above 0 adds none, and 99 is the most.
  ;['2', '', '-1', '1.5', '500'].forEach((typed) => vm.add('single', typed))
  assert.deepEqual(sent.splice(0).map(({ added }) => added), [2, 0, 0, 0, 99].map((single) => ({ normal: 1, single })))
  vm.add('normal', '0')
  vm.setModes([vm.groups[0].copies[0]], 1)
  assert.deepEqual(sent, [{ added: { normal: 0, single: 0 }, choices: {}, modes: {}, refused: [] }, { added: ADDED.added, choices: ADDED.choices, modes: { 'added:1': 1 } }])
  assert.equal(JSON.stringify(ADDED), before)
  const moved = change(ship, ADDED, 1, target(12))
  const restored = change(ship, ADDED, 1, 'saved')

  assert.deepEqual([moved.choices, moved.modes, restored.choices, restored.modes], [{ '1:1': target(12), '1:2': target('added'), '1:3': target('added') }, { 'added:1': 2 }, {}, {}])
})

await check('copies: removing an added control cannot take back an occupied single-weapon control', async () => {
  const [ship] = fleetDefence(LONE).ships
  const assumed = change(ship, ADDED, 1, target(12), 2)
  const sent = []
  const { vm } = await mounted('AssumedDefence', {}, { ship, assumed, outcome: assumedDefence(ship, assumed) }, { emit: (_name, value) => sent.push(value) })

  vm.add('normal', '0')
  assert.deepEqual(replayAssignments(ship, sent[0]), { slots: [{ weaponId: 1, number: 1, controlId: null, controlNumber: null }, { weaponId: 1, number: 2, controlId: 12, controlNumber: 1 }], controls: [] })
  assert.deepEqual(sent[0].refused, [{ weaponId: 1, number: 1, reason: 'restore-occupied' }])
})

const splitShip = () => {
  const loaded = loadedOf({ ships: [shipRow(1, 9)], mounts: [[9, 1, 4], [9, 11, 3], [9, 12, 1], [9, 21, 2]], assignments: [1, 2, 3].map((number) => on(assign(1, number, 11))), controls: [on(policy(11, 1, { PointDefenceMode: 2 })), on(policy(11, 2, { PointDefenceMode: 1 })), on(policy(12))] })

  loaded.damage = [on({ ComponentID: 1, Number: 1 }), on({ ComponentID: 11, Number: 1 })]
  loaded.recharges = [on({ WeaponID: 1, WeaponNumber: 2, RechargeRemaining: 1 }), on({ WeaponID: 1, WeaponNumber: 4, RechargeRemaining: 9 })]

  return loaded
}

await check('copies: three working turrets split across area, arrival and unassigned, with no speculative recharge or CIWS', () => {
  const loaded = splitShip()
  const [ship] = fleetDefence(loaded).ships
  const before = JSON.stringify([loaded, ship])
  const grouped = group(ship, 1, 11, 2)
  const moved = change(ship, grouped, 1, target(11, 2), 1)
  const split = change(ship, moved, 1, target(null, null), 3)
  const result = assumedDefence(ship, split)

  assert.deepEqual([ship.designed.value, ship.stored.possible.value, ship.stored.shots.arrival.value, ship.stored.available.value, ship.ciwsShots], [256, 192, 192, 128, 20])
  assert.deepEqual([result.shots.area.value, result.shots.arrival.value, result.loss.value, result.charged.value, result.available.value], [64, 64, 64, 64, 64])
  assert.deepEqual(replayAssignments(ship, split), { slots: [{ weaponId: 1, number: 1, controlId: 11, controlNumber: 2 }, { weaponId: 1, number: 3, controlId: null, controlNumber: null }], controls: [] })
  assert.equal(replayAssignments(ship, grouped), null)
  assert.equal(replayAssignments(ship, change(ship, split, 1, 'saved')), null)
  assert.equal(JSON.stringify([loaded, ship]), before)
})

await check('component: the folded ship distinguishes 192 defensive shots from 128 currently charged and zero available under a hold', async () => {
  const loaded = splitShip()

  loaded.ships[0].SensorDelay = 3
  loaded.ships.push(shipRow(2, 9))
  const getters = { database: {}, savePath: 'a', GameID: 1, RaceID: 2 }
  const fleetWeapons = { ...getters, fleetId: 5, attempt: 0, generation: null, loaded, error: '' }
  const { draw } = await mounted('PointDefenceCapacity', getters, { fleetId: 5, shipId: null, fleetWeapons })
  const head = treeOf(draw().find((node) => attrsOf(node)['data-ship'] === 1)).find(({ tag }) => tag === 'ship-head')
  const figures = (attr) => treeOf(treeOf(head).find((node) => attr in attrsOf(node))).filter(({ tag }) => tag === 'defence-figure').map((node) => attrsOf(node).figure.value)

  assert.deepEqual([figures('data-defending'), figures('data-charged'), figures('data-available')], [[192, 192], [128], [0]])
})

await check('copies: restoring a missing settings row cannot displace the accepted occupant or queue a rejected change', () => {
  const loaded = loadedOf({ ships: [shipRow(1, 9)], mounts: [[9, 1, 4], [9, 2, 1], [9, 11, 1], [9, 12, 1]], assignments: [on(assign(2, 1, 12))], controls: [on(policy(11, 1, { PointDefenceMode: 2 }))] })
  const [ship] = fleetDefence(loaded).ships
  const moved = change(ship, NOTHING_ASSUMED, 2, target(11), 1)
  const claimed = change(ship, moved, 1, target(12), 4)
  const proposed = { ...claimed, modes: { '12:1': 1 } }
  const refused = change(ship, proposed, 2, 'saved', 1)
  const result = assumedDefence(ship, refused)

  assert.deepEqual(result.refused.map(({ weaponId, numbers, reason }) => [weaponId, numbers, reason]), [[2, [1], 'single-weapon-control']])
  assert.deepEqual([result.shots.arrival.value, result.shots.area.value, result.open], [6, 64, false])
  assert.deepEqual(replayAssignments(ship, refused), { slots: [{ weaponId: 2, number: 1, controlId: 11, controlNumber: 1 }, { weaponId: 1, number: 4, controlId: 12, controlNumber: 1 }], controls: [{ id: 12, number: 1, mode: 1 }] })
  const released = change(ship, refused, 1, 'saved', 4)

  assert.deepEqual(replayAssignments(ship, released), { slots: [{ weaponId: 2, number: 1, controlId: 11, controlNumber: 1 }], controls: [] })
  const restored = change(ship, released, 2, 'saved', 1)

  assert.equal(replayAssignments(ship, restored), null)
  assert.equal(assumedDefence(ship, restored), null)
  assert.deepEqual([ship.stored.slots.unknown, ship.stored.loss.value], [1, null])
  const retry = change(ship, restored, 1, target(12), 4)

  assert.deepEqual([retry.refused, replayAssignments(ship, retry)], [[{ weaponId: 1, number: 4, reason: 'single-weapon-control' }], null])
})

for (const picker of [1, 2]) {
  await check(`copies: setting a shared mode through turret #${picker} survives unassigning turret #1`, async () => {
    const [ship] = fleetDefence(splitShip()).ships
    const sent = []
    const { vm } = await mounted('AssumedDefence', {}, { ship, assumed: NOTHING_ASSUMED, outcome: null }, { emit: (_name, value) => sent.push(value) })

    vm.setModes([vm.groups[0].copies[picker - 1]], 0)
    const edited = sent[0]
    const controls = [{ id: 11, number: 1, mode: 0 }]

    assert.deepEqual(replayAssignments(ship, edited), { slots: [], controls })
    const changed = change(ship, edited, 1, target(null, null), 1)
    const result = assumedDefence(ship, changed)

    assert.deepEqual([result.shots.arrival.value, result.available.value, result.shots.noMode.value], [0, 0, 128])
    assert.deepEqual(replayAssignments(ship, changed), { slots: [{ weaponId: 1, number: 1, controlId: null, controlNumber: null }], controls })
    assert.deepEqual(replayAssignments(ship, change(ship, changed, 1, target(null, null))), { slots: [1, 2, 3].map((number) => ({ weaponId: 1, number, controlId: null, controlNumber: null })), controls: [] })
  })
}

await check('component: an edited allocation cannot return after changing fleet, race, save or snapshot with reused IDs', async () => {
  const component = await loadPage('components/readiness/PointDefenceCapacity')
  const database = Object.freeze({})
  const getters = Vue.observable({ database, savePath: 'a', GameID: 1, RaceID: 2 })
  const state = Vue.observable({ freshness: { generation: 1 } })
  const read = Object.freeze({ ...getters, fleetId: 5, attempt: 0, generation: 1, loaded: splitShip(), error: '' })
  const Host = Vue.extend({ ...component, render: (h) => h() })
  const vm = new Host({ propsData: { fleetId: 5 }, data: { fleetWeapons: read }, beforeCreate() { this.$store = { getters, state } } })

  try {
    for (const [source, key, value] of [[vm, 'fleetId', 6], [getters, 'RaceID', 3], [getters, 'GameID', 2], [getters, 'savePath', 'b'], [getters, 'database', Object.freeze({})], [state.freshness, 'generation', 2]]) {
      const back = source[key]
      const [ship] = vm.ships

      vm.assume(ship, change(ship, NOTHING_ASSUMED, 1, target(null, null), 1))
      assert.equal(assumedDefence(ship, vm.assumptionOf(ship)).shots.assigned.value, 128)
      source[key] = value
      await vm.$nextTick()
      assert.equal(vm.ships.length, 0, key)
      source[key] = back
      await vm.$nextTick()
      const [returned] = vm.ships

      assert.equal(assumedDefence(returned, vm.assumptionOf(returned)), null, key)
      assert.equal(returned.stored.shots.assigned.value, 192, key)
    }
  } finally {
    vm.$destroy()
  }
})

await check('copies: a later claim cannot displace an accepted copy, release its old control or change the shared mode', () => {
  const [ship] = fleetDefence(splitShip()).ships
  const prior = change(ship, group(ship, 1, 11, 1), 1, target(12), 3)
  const denied = change(ship, prior, 1, target(12), 1)
  const result = assumedDefence(ship, denied)

  assert.deepEqual([result.refused.map(({ numbers, reason }) => [numbers, reason]), result.shots.area.value, result.available.value], [[[[1], 'single-weapon-control']], 128, 64])
  assert.deepEqual(replayAssignments(ship, denied), { slots: [{ weaponId: 1, number: 3, controlId: 12, controlNumber: 1 }], controls: [{ id: 11, number: 1, mode: 1 }] })
  const released = change(ship, denied, 1, target(11), 3)

  assert.deepEqual(replayAssignments(ship, released), { slots: [], controls: [{ id: 11, number: 1, mode: 1 }] })
})

await check('copies: simultaneous claims, a destroyed mount and a destroyed control leave refused assignments in place', () => {
  const [ship] = fleetDefence(splitShip()).ships
  const requests = { ...NOTHING_ASSUMED, choices: { '1:1': target(12), '1:2': target(12), '1:3': target(11, 3), '1:4': target(11) }, modes: { '11:3': 1 } }
  const result = assumedDefence(ship, requests)

  assert.deepEqual(result.refused.map(({ numbers, reason }) => [numbers, reason]), [[[2], 'single-weapon-control'], [[3], 'no-such-control'], [[4], 'no-such-slot']])
  assert.deepEqual([result.shots.assigned.value, result.shots.arrival.value, result.shots.noMode.value], [192, 128, 64])
  assert.deepEqual(replayAssignments(ship, requests), { slots: [{ weaponId: 1, number: 1, controlId: 12, controlNumber: 1 }], controls: [] })
})

await check('copies: saved unknowns, ship-wide holds, and added controls stay distinct in the comparison', () => {
  const loaded = splitShip()

  loaded.assignments[2].FCTypeID = 98
  const [ship] = fleetDefence(loaded).ships
  const moved = change(ship, NOTHING_ASSUMED, 1, target(11, 2), 1)

  assert.deepEqual(figure(assumedDefence(ship, moved).available), [64, true, null])
  const added = replayAssignments(ship, ADDED)

  assert.deepEqual([added.slots.map(({ controlId }) => controlId), added.controls], [['added', 'added', 'added'], [{ id: 'added', number: 1, mode: 2 }]])
  assert.equal(replayAssignments(ship, { ...NOTHING_ASSUMED, added: ADDED.added }), null)
  loaded.ships[0].SensorDelay = 1
  const [held] = fleetDefence(loaded).ships

  assert.deepEqual([held.stored.charged.value, figure(held.stored.available), assumedDefence(held, ADDED).available.value], [64, [0, false, null], 0])
  loaded.ships[0].SensorDelay = 0
  loaded.ships[0].MothershipID = 9876
  assert.equal(fleetDefence(loaded).ships[0].stored.available.value, null)
})

// ---------- a save ----------

const SAVE = 'AuroraDB-310-spookyerol-migrated.db'
const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'ae-pd-capacity-'))
const source = path.resolve(import.meta.dir, '..', 'saves', SAVE)

if (fs.existsSync(source)) {
  const target = path.join(folder, SAVE)

  fs.copyFileSync(source, target)
  const db = new Database(target)
  // Two ships of one class: 196106 has all 11 beam weapons assigned, 196421 none.
  const [SET, BARE, TURRET, TURRET_CONTROL] = [196106, 196421, 500318, 500352]
  const scope = { GameID: 141, RaceID: 784 }
  let asked = 0
  const query = async (sql, { replacements = {} } = {}) => {
    asked++

    return [db.query(sql).all(Object.fromEntries(Object.entries(replacements).map(([name, value]) => [`:${name}`, value])))]
  }
  const one = (sql, ...values) => db.query(sql).get(...values)
  const fleetOf = (ShipID) => one('select FleetID from FCT_Ship where ShipID = ?', ShipID).FleetID
  const shipOf = async (shipId) => fleetDefence(await loadFleetWeapons({ query }, { ...scope, FleetID: fleetOf(shipId) }), { shipId }).ships[0]
  const planted = async (statements, test) => {
    db.run('begin')
    try {
      statements.forEach(([sql, ...values]) => db.run(sql, values))
      await test()
    } finally {
      db.run('rollback')
    }
  }
  const totalsOf = ({ designed, stored }) => [designed.value, stored.possible.value, stored.shots.assigned.value, stored.loss.value]

  try {
    // The shots of the class's beam weapons that are no close-in weapons, 267: 4 of 64, 4 of 2 and 3 of 1.
    const possible = one('select sum(FCT_ClassComponent.NumComponent * FCT_ShipDesignComponents.NumberOfShots) as Shots from FCT_ClassComponent inner join FCT_ShipDesignComponents on FCT_ShipDesignComponents.SDComponentID = FCT_ClassComponent.ComponentID where FCT_ClassComponent.ClassID = (select ShipClassID from FCT_Ship where ShipID = ?) and FCT_ShipDesignComponents.BeamWeapon = 1 and FCT_ShipDesignComponents.ComponentTypeID <> 51', SET).Shots
    const byMode = (test) => one(`select coalesce(sum(FCT_ShipDesignComponents.NumberOfShots), 0) as Shots from FCT_WeaponAssignment inner join FCT_FireControlAssignment on FCT_FireControlAssignment.ShipID = FCT_WeaponAssignment.ShipID and FCT_FireControlAssignment.FCTypeID = FCT_WeaponAssignment.FCTypeID and FCT_FireControlAssignment.FCNum = FCT_WeaponAssignment.FCNum inner join FCT_ShipDesignComponents on FCT_ShipDesignComponents.SDComponentID = FCT_WeaponAssignment.WeaponID where FCT_WeaponAssignment.ShipID = ${SET} and FCT_ShipDesignComponents.BeamWeapon = 1 and FCT_FireControlAssignment.PointDefenceMode ${test}`).Shots

    await check('save: two ships of one class have one capacity and assignments of their own', async () => {
      const [set, bare] = [await shipOf(SET), await shipOf(BARE)]

      assert.equal(possible, 267)
      assert.deepEqual([totalsOf(set), totalsOf(bare)], [[possible, possible, possible, 0], [possible, possible, 0, possible]])
      assert.deepEqual([set.stored.shots.arrival.value, set.stored.shots.area.value, set.stored.shots.noMode.value], [byMode('in (2, 3, 4)'), byMode('= 1'), byMode('= 0')])
      assert.deepEqual([set.stored.slots.assigned, bare.stored.slots.unassigned, bare.controls.length], [11, 11, 9])
    })
    await check('save: a fire control and assignments assumed for a ship leave the save, the class and the other ship as they were', async () => {
      const [bare, set] = [await shipOf(BARE), await shipOf(SET)]
      const before = JSON.stringify([bare, set])

      // Four turrets of 64 fire as missiles arrive; the other seven weapons stay without a control.
      for (const assumed of [group(bare, TURRET, TURRET_CONTROL, 2), group(bare, TURRET, 'added', 3, 1)]) {
        const column = assumedDefence(bare, assumed)

        assert.deepEqual([column.shots.arrival.value, column.unassigned.value, column.possible.value, column.refused], [256, 7, 267, []])
      }
      assert.deepEqual([JSON.stringify([bare, set]), JSON.stringify(await shipOf(BARE))], [before, JSON.stringify(bare)])
      assert.equal(one('select count(*) as Rows from FCT_WeaponAssignment where ShipID = ?', BARE).Rows, 0)
    })
    await planted([[`insert into FCT_DamagedComponent (ShipID, ComponentID, GameID, Number) values (${SET}, ${TURRET}, 141, 1)`]], () => check('save: a turret destroyed takes its 64 shots from the ship and not from the class', async () => {
      const ship = await shipOf(SET)

      assert.deepEqual([ship.designed.value, ship.stored.possible.value, ship.stored.shots.arrival.value], [267, 203, 192])
    }))
    await planted([[`update FCT_WeaponAssignment set FCTypeID = 999999 where ShipID = ${SET} and WeaponID = ${TURRET} and WeaponNum in (3, 4)`]], () => check('save: two turrets on a control that is not in the save are neither assigned nor lost', async () => {
      const { stored, invalid } = await shipOf(SET)

      assert.deepEqual([stored.slots, figure(stored.shots.assigned), stored.loss.value], [{ assigned: 9, unassigned: 0, unknown: 2, incompatible: 0 }, [139, true, null], null])
      assert.deepEqual(invalid.map(({ reason, numbers }) => [reason, numbers]), [['control-not-in-save', [3, 4]]])
    }))
    await planted([[`delete from FCT_TechSystem where TechSystemID = ${TURRET_CONTROL}`]], () => check('save: a component the game would not load leaves the possible shots open', async () => {
      const ship = await shipOf(SET)

      assert.deepEqual([ship.designed.value, ship.stored.possible.value, ship.stored.limit, ship.stored.loss.value], [null, null, 'unresolved-parts', null])
      // Its known weapons are the least it has.
      assert.deepEqual([figure(ship.stored.working), ship.stored.onControl.atLeast], [[11, true, null], true])
    }))
    await check('component: beside the checklist the save is read once', async () => {
      // Load cacheQueries and both components from one module graph so `derive` shares the cache as the app does.
      const shared = await loadModules(['utilities/query-cache', 'components/readiness/WeaponChecklist', 'components/readiness/PointDefenceCapacity'])
      const cost = async (names, withTransaction = false) => {
        const database = shared['utilities/query-cache'].cacheQueries(withTransaction ? { query, transaction: (work) => work({}) } : { query })
        const getters = { database, savePath: 'a', ...scope, config: { get: (_key, fallback) => fallback } }
        const parts = names.map((name) => instantiate(shared[`components/readiness/${name}`].default, { $store: { getters }, data: { fleetId: fleetOf(SET), shipId: null } }))

        asked = 0
        await Promise.all(parts.map((vm) => vm.runAsync('fleetWeapons')))
        assert.ok(parts.every((vm) => vm.ships.length > 0))
        const keys = parts.map((vm) => vm.revisionKey)

        assert.ok(keys.every(Boolean) && new Set(keys).size === 1)

        return asked
      }
      const alone = await cost(['WeaponChecklist'])

      assert.ok(alone > 0)
      assert.equal(await cost(['WeaponChecklist', 'PointDefenceCapacity']), alone)
      assert.equal(await cost(['WeaponChecklist', 'PointDefenceCapacity'], true), await cost(['WeaponChecklist'], true))
    })
    await check('component: a switch of the race, the save or the fleet leaves no row of the one before', async () => {
      const getters = { database: { query }, savePath: 'a', ...scope }
      const { vm, draw } = await mounted('PointDefenceCapacity', getters, { fleetId: fleetOf(SET), shipId: null })
      const shown = () => {
        const nodes = draw()

        return [nodes.map((node) => attrsOf(node)['data-ship']).filter(Boolean).length, attrsOf(nodes.find(({ tag }) => tag === 'load-state')).loading, nodes.map((node) => attrsOf(node)['data-notice']).find(Boolean) || null]
      }

      await vm.runAsync('fleetWeapons')
      const own = shown()

      assert.ok(own[0] > 0)
      for (const [name, value] of [['RaceID', 783], ['GameID', 140], ['database', { query }]]) {
        const back = getters[name]

        getters[name] = value
        assert.deepEqual(shown(), [0, true, null], name)
        getters[name] = back
        assert.deepEqual(shown(), own, name)
      }
      // The fleet of this race, read for another, is no fleet of it.
      getters.RaceID = 783
      await vm.runAsync('fleetWeapons')
      assert.deepEqual(shown(), [0, false, 'fleet'])
    })
  } finally {
    db.close()
    fs.unlinkSync(target)
  }
} else {
  console.log(`SKIP ${SAVE}: the save is not in saves/`)
}
fs.rmdirSync(folder)

console.log(`${passed} of ${checks} point defence capacity checks passed`)
