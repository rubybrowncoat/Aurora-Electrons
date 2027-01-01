// How many point defence shots the beam weapons of a ship can fire in one pass, how many its stored assignments give, and how many an assumed set of fire controls and assignments would. Pure rules over the parts, slots and controls of utilities/weapon-readiness.js.
//
// The rules it follows:
// - The point defence settings belong to a fire control. A beam weapon without one takes no part.
// - A beam fire control serves any number of weapons. A single-weapon one serves one: the game refuses a second when it is assigned, and does not test it when firing.
// - A turret is one weapon, and its number of shots already counts every barrel. A close-in weapon needs no control and stands apart.
// - Modes 2 to 4 fire as missiles arrive and mode 1 once at the end of an increment, in passes of their own. In any other mode a beam control does not fire in defence.
// - Shots per target cap what one missile draws. They take nothing from the shots a ship has, so they are shown as a setting and lower no figure.
// - What the save does not hold is unknown: a part gives no capacity, and a slot that cannot be read is neither assigned nor lost. The shots assigned are then the least there are.
// - Two figures stand for what is missing: the weapons without a control, and the shots that are lost by it. A weapon no control is left for loses nothing.
//
// An assumed set starts from the working parts and leaves the stored figures alone.

import { SENSOR_COMPONENT_TYPES } from './design-data'
import { FIRE_CONTROL_SPECIAL } from './design-rules'
import { registerRule, STATUS } from './provenance'
import { WEAPON_TYPES } from './weapon-readiness'

export const CAPACITY_RULES = Object.freeze({ possible: 'combat.pointDefenceCapacity', assigned: 'combat.pointDefenceAssigned' })

registerRule({
  id: CAPACITY_RULES.possible,
  versions: ['3.2.x', '3.3.x'],
  units: 'shots',
  verification: STATUS.ESTIMATED,
  structure: ['FCT_ClassComponent.NumComponent', 'FCT_ShipDesignComponents.NumberOfShots, SpecialFunction', 'FCT_DamagedComponent.Number'],
  assumptions: ['Every weapon is charged'],
  note: 'The shots of all beam weapons that the ship\'s beam fire controls can serve, in one pass. A single-weapon fire control serves one weapon, any other all of them. Where there are only single-weapon controls and too few, the weapons with the most shots count first. Close-in weapons are not in it.',
})

registerRule({
  id: CAPACITY_RULES.assigned,
  versions: ['3.2.x', '3.3.x'],
  units: 'shots',
  verification: STATUS.CONFIRMED,
  structure: ['FCT_WeaponAssignment.WeaponID, WeaponNum, FCTypeID, FCNum', 'FCT_FireControlAssignment.PointDefenceMode', 'FCT_ShipDesignComponents.NumberOfShots'],
  assumptions: ['Every weapon is charged'],
  note: 'The shots of the working beam weapons on a working fire control, in one pass, by the point defence mode of the control. They are shots and not missiles destroyed.',
})

export const MODES = Object.freeze({ none: 0, area: 1, ranged: 2, pointBlank: 3, pointBlankSelf: 4 })

const PASSES = Object.freeze({ [MODES.area]: 'area', [MODES.ranged]: 'arrival', [MODES.pointBlank]: 'arrival', [MODES.pointBlankSelf]: 'arrival' })

const isBeam = ({ design }) => Boolean(design && design.BeamWeapon) && design.ComponentTypeID !== WEAPON_TYPES.ciws
const isControl = ({ design }) => Boolean(design) && design.ComponentTypeID === SENSOR_COMPONENT_TYPES.beamFireControl
const isSingle = ({ design }) => design.SpecialFunction === FIRE_CONTROL_SPECIAL.singleWeapon
const sum = (values) => values.reduce((total, value) => total + value, 0)
const range = (count) => Array.from({ length: count }, (_, index) => index + 1)
const keyOf = (id, number) => `${id}:${number}`

// The parts of a ship as its class is designed, without damage.
export const asDesigned = (parts) => parts.map((part) => ({ ...part, working: part.mounted }))

// The beam weapons and beam fire controls of a ship that work.
export const beamWeapons = (parts) => parts.filter(isBeam)
export const beamControls = (parts) => parts.filter(isControl)

// What working `parts` can do at most in one pass: { shots, limit, weapons, assignable, controls: { normal, single }, ciwsShots }. `weapons` are the working ones and `assignable` how many of them can have a control at once, null with `shots`. `limit` is what decides it: 'weapons' where every weapon can be assigned, 'single-weapon-controls', 'no-control', 'no-weapons', or 'unresolved-parts' with `shots` null, for a ship without a part too, as the save then lacks its class.
export const pdCapacity = (parts) => {
  const shots = beamWeapons(parts).flatMap(({ design, working }) => Array(working).fill(design.NumberOfShots)).sort((a, b) => b - a)
  const controls = { normal: 0, single: 0 }

  beamControls(parts).forEach((part) => { controls[isSingle(part) ? 'single' : 'normal'] += part.working })
  const ciwsShots = sum(parts.filter(({ design }) => design && design.ComponentTypeID === WEAPON_TYPES.ciws).map(({ design, working }) => working * Math.floor(design.ComponentValue)))
  const answer = (limit, value, assignable = value) => ({ shots: value, limit, weapons: shots.length, assignable, controls, ciwsShots })

  if (!parts.length || parts.some(({ design, working }) => !design && working > 0)) return answer('unresolved-parts', null)
  if (!shots.length) return answer('no-weapons', 0)
  if (!controls.normal && !controls.single) return answer('no-control', 0)
  if (!controls.normal && controls.single < shots.length) return answer('single-weapon-controls', sum(shots.slice(0, controls.single)), controls.single)

  return answer('weapons', sum(shots), shots.length)
}

// What a set of slots gives in one pass: { shots: { assigned, arrival, area, noMode }, slots: { assigned, unassigned, unknown, incompatible }, controls }.
// `slots` are those of `weaponSlots`, of which the beam weapons count, each in one group. `rows` are the stored settings of the ship's controls. `controls` lists every working beam control: { key, id, number, name, single, mode, cap, priority, weapons, shots }, the settings null where the save has none.
export const pdConfiguration = ({ parts, slots, rows, recharging }) => {
  const shotsOf = new Map(beamWeapons(parts).map(({ id, design }) => [id, design.NumberOfShots]))
  const settings = new Map(rows.map((row) => [keyOf(row.FCTypeID, row.FCNum), row]))
  const controls = new Map(beamControls(parts).flatMap((part) => range(part.working).map((number) => {
    const key = keyOf(part.id, number)
    const row = settings.get(key)

    return [key, { key, id: part.id, number, name: part.design.Name, single: isSingle(part), mode: row ? row.PointDefenceMode : null, cap: row ? row.PDFireConcentration : null, priority: row ? row.PointDefencePriority : null, weapons: 0, shots: 0 }]
  })))
  const shots = { assigned: 0, arrival: 0, area: 0, noMode: 0 }
  const counted = { assigned: 0, unassigned: 0, unknown: 0, incompatible: 0 }

  const charged = { arrival: 0, area: 0 }

  slots.filter(({ weaponId }) => shotsOf.has(weaponId)).forEach(({ weaponId, number, slot, control }) => {
    counted[slot]++
    if (slot !== 'assigned') return
    const served = controls.get(keyOf(control.id, control.number))
    const value = shotsOf.get(weaponId)

    served.weapons++
    served.shots += value
    shots.assigned += value
    shots[PASSES[served.mode] || 'noMode'] += value
    if (PASSES[served.mode] && recharging && !recharging.has(keyOf(weaponId, number))) charged[PASSES[served.mode]] += value
  })

  return { shots, slots: counted, controls: [...controls.values()], charged: recharging ? charged : null }
}

// The shots lost for want of assignments: null while a slot or a part is not known. The number of weapons without a control does not tell them.
export const avoidableLoss = ({ capacity, configuration }) => (capacity.shots === null || configuration.slots.unknown > 0 ? null : Math.max(0, capacity.shots - configuration.shots.assigned))

// The fire controls an assumed set can add, by the ID each stands under in it.
export const ADDED_CONTROLS = Object.freeze({ normal: 'added', single: 'added-single' })

const addedPart = (id, count) => ({ id, mounted: count, working: count, design: { SDComponentID: id, Name: id === ADDED_CONTROLS.single ? 'Added single-weapon fire control' : 'Added fire control', ComponentTypeID: SENSOR_COMPONENT_TYPES.beamFireControl, SpecialFunction: id === ADDED_CONTROLS.single ? FIRE_CONTROL_SPECIAL.singleWeapon : FIRE_CONTROL_SPECIAL.none } })

// The working parts of a ship with the fire controls of `added` ({ normal, single }, how many of each) beside them.
export const withAdded = (parts, { normal = 0, single = 0 } = {}) => [...parts, ...(normal ? [addedPart(ADDED_CONTROLS.normal, normal)] : []), ...(single ? [addedPart(ADDED_CONTROLS.single, single)] : [])]

// Reserve unchanged single-weapon controls first. A batch can exchange occupied controls, but a failed move keeps its original claim, which can invalidate another move in the same batch.
export const allocatePd = ({ parts, kept = [], previous = [], assignments = [] }) => {
  const working = new Map([...beamWeapons(parts), ...beamControls(parts)].map((part) => [part.id, part]))
  const held = new Map(kept.map((slot) => [keyOf(slot.weaponId, slot.number), slot]))
  const owners = new Map()
  const before = new Map(previous.map((slot) => [keyOf(slot.weaponId, slot.number), slot]))

  kept.forEach(({ control, slot }) => {
    if (control && slot !== 'incompatible') owners.set(keyOf(control.id, control.number), null)
  })
  const aboard = (id, number, test) => {
    const part = working.get(id)

    return part && test(part) && Number.isInteger(number) && number >= 1 && number <= part.working ? part : null
  }
  const refused = []
  const accepted = []

  assignments.forEach((assignment) => {
    const { weaponId, number, controlId, controlNumber, saved } = assignment
    const control = aboard(controlId, controlNumber, isControl)
    const slotKey = keyOf(weaponId, number)
    const controlKey = keyOf(controlId, controlNumber)
    const clear = controlId === null && controlNumber === null
    // Restoring an unreadable slot preserves it verbatim. Missing settings do not free a known single-weapon control.
    const unavailable = !clear && !control && !saved
    const occupied = control && isSingle(control) && owners.has(controlKey)
    const reason = !aboard(weaponId, number, isBeam) ? 'no-such-slot' : held.has(slotKey) ? 'slot-assigned-twice' : unavailable ? 'no-such-control' : occupied ? 'single-weapon-control' : null

    if (reason) {
      refused.push({ weaponId, number, reason })
      return
    }
    held.set(slotKey, saved || { weaponId, number, slot: clear ? 'unassigned' : 'assigned', control: clear ? null : { id: controlId, number: controlNumber } })
    if (control) owners.set(controlKey, slotKey)
    accepted.push(assignment)
  })

  for (const { weaponId, number } of refused) {
    const key = keyOf(weaponId, number)

    if (!before.has(key) || held.has(key)) continue
    const original = before.get(key)

    held.set(key, original)
    if (!original.control || original.slot === 'incompatible') continue
    const { id, number: copy } = original.control
    const displaced = owners.get(keyOf(id, copy))

    if (!displaced || !working.has(id) || !isSingle(working.get(id))) continue
    const move = held.get(displaced)

    if (!move || before.get(displaced) === move) continue
    held.delete(displaced)
    refused.push({ weaponId: move.weaponId, number: move.number, reason: 'single-weapon-control' })
  }
  const slots = beamWeapons(parts).flatMap(({ id, working: count }) => range(count).map((number) => held.get(keyOf(id, number)) || { weaponId: id, number, slot: 'unassigned', control: null }))

  return { slots, accepted: accepted.filter(({ weaponId, number }) => held.get(keyOf(weaponId, number)) !== before.get(keyOf(weaponId, number))), refused }
}

// A mode belongs to one control, including any weapons already on it. Mode requests accompanying a refused move cannot change the destination.
export const hypotheticalPd = ({ parts, rows = [], kept, previous, assignments, modes = [], recharging }) => {
  const { slots, accepted, refused } = allocatePd({ parts, kept, previous, assignments })
  const taken = new Set(accepted.filter(({ controlId }) => controlId !== null).map(({ controlId, controlNumber }) => keyOf(controlId, controlNumber)))
  const settings = new Map()

  rows.forEach((row) => settings.set(keyOf(row.FCTypeID, row.FCNum), row))
  modes.forEach(({ controlId, controlNumber, mode }) => {
    const key = keyOf(controlId, controlNumber)

    if (taken.has(key)) settings.set(key, { FCTypeID: controlId, FCNum: controlNumber, PDFireConcentration: null, PointDefencePriority: null, ...settings.get(key), PointDefenceMode: mode })
  })

  return { capacity: pdCapacity(parts), configuration: pdConfiguration({ parts, slots, rows: [...settings.values()], recharging }), slots, accepted, refused }
}

// The assignments that put all working weapons of a design on the controls of one design: `choices` is { weaponId: controlId }, and the slots of the other weapons are kept as they are stored. Every weapon goes on the first copy of a normal control and each on a free copy of its own of a single-weapon one; those with no copy left are given to the last and so refused.
export const assumedAssignments = ({ parts, slots, choices }) => {
  const kept = slots.filter(({ weaponId }) => !choices[weaponId])
  const used = new Set(kept.filter(({ control, slot }) => control && slot !== 'incompatible').map(({ control }) => keyOf(control.id, control.number)))
  const controls = new Map(beamControls(parts).map((part) => [part.id, part]))
  const own = new Map()

  slots.forEach(({ weaponId, number, control }) => {
    const part = control && controls.get(control.id)

    if (part && choices[weaponId] === control.id && isSingle(part) && control.number <= part.working) {
      used.add(keyOf(control.id, control.number))
      own.set(keyOf(weaponId, number), control.number)
    }
  })
  const assignments = beamWeapons(parts).filter(({ id }) => choices[id]).flatMap(({ id, working }) => {
    const controlId = choices[id]
    const control = controls.get(controlId)

    return range(working).map((number) => {
      const free = control && isSingle(control) ? own.get(keyOf(id, number)) || range(control.working).find((copy) => !used.has(keyOf(controlId, copy))) || control.working : 1

      used.add(keyOf(controlId, free))

      return { weaponId: id, number, controlId, controlNumber: free }
    })
  })

  assignments.sort((a, b) => Number(own.has(keyOf(b.weaponId, b.number))) - Number(own.has(keyOf(a.weaponId, a.number))))

  return { kept, assignments }
}
