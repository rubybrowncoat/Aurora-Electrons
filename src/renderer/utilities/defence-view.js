// What the point defence capacity of a fleet shows: for each ship what is possible, what is assigned in the save and, where the player assumes something, what that would give, in a column of its own, worked out apart from the rest. `utilities/pd-capacity.js` holds the rules.
//
// A figure is { value, atLeast, result }. `result` is its provenance result, null for a figure that is only the least there is or is not known. Every figure of the assumed column is marked hypothetical and names what is assumed.

import { ADDED_CONTROLS, CAPACITY_RULES, MODES, asDesigned, assumedAssignments, avoidableLoss, beamControls, beamWeapons, hypotheticalPd, pdCapacity, pdConfiguration, withAdded } from './pd-capacity'
import { ofRule } from './provenance'
import { REASONS, copiesText, inSentence } from './readiness-view'
import { markHypothetical } from './tech-scenarios'
import { fleetReadiness } from './weapon-readiness'

// The modes a beam fire control takes, as the game names them.
export const MODE_NAMES = Object.freeze({ [MODES.none]: 'None', [MODES.area]: 'Area Defence', [MODES.ranged]: 'Ranged Defensive Fire', [MODES.pointBlank]: 'Point Blank Defensive Fire', [MODES.pointBlankSelf]: 'Point Blank Defensive Fire (Self Only)' })
export const MODE_ITEMS = Object.freeze(Object.entries(MODE_NAMES).map(([value, text]) => Object.freeze({ value: Number(value), text })))

// PDFireConcentration for no cap.
const UNLIMITED = 1000

// The most fire controls of a kind that can be added to a ship.
export const ADDED_LIMIT = 99

// What a player assumes of a ship: fire controls added, the control each weapon design goes on (by component ID) and the mode of such a control. This one assumes nothing.
export const NOTHING_ASSUMED = Object.freeze({ added: Object.freeze({ normal: 0, single: 0 }), choices: Object.freeze({}), modes: Object.freeze({}) })

export const assumesAnything = ({ added, choices }) => added.normal > 0 || added.single > 0 || Object.keys(choices).length > 0

const LIMITS = Object.freeze({
  'no-weapons': 'No beam weapon aboard works.',
  'no-control': 'No beam fire control aboard works, so no weapon can be assigned.',
  'single-weapon-controls': 'Single-weapon fire controls are the limit: each serves one weapon, and there are fewer of them than weapons.',
  weapons: 'The weapons are the limit: the fire controls can serve all of them.',
  'unresolved-parts': 'Not known: the save does not hold every component of this ship.',
})
const REFUSED = Object.freeze({
  'no-such-slot': 'the weapon is not aboard or does not work',
  'slot-assigned-twice': 'the weapon is assigned already',
  'no-such-control': 'the fire control is not aboard or does not work',
  'single-weapon-control': 'the fire control serves one weapon and has one',
})

const figureOf = (rule, value, present, assumptions = []) => ({ value, atLeast: false, result: value === null ? null : markHypothetical(ofRule({ rule, value, inputs: { present } }), assumptions) })

// Weapons with a reason each ({ weaponId, number, reason }), as { key, weaponId, name, numbers, reason, text }: those of one design and reason together.
const namedSlots = (rows, names, texts) => {
  const groups = new Map()

  rows.forEach(({ weaponId, number, reason }) => {
    const key = `${weaponId}:${reason}`

    if (!groups.has(key)) groups.set(key, { key, weaponId, name: names.get(weaponId), numbers: [], reason, text: texts[reason] })
    groups.get(key).numbers.push(number)
  })

  return [...groups.values()]
}

const plain = (value, atLeast) => ({ value, atLeast, result: null })

// One column of a ship: { possible, limit, limitText, shots: { assigned, defending, arrival, area, noMode }, loss, slots, open, working, assignable, onControl, unassigned, controls }. `defending` are the shots on controls in a point defence mode, as missiles arrive or in area defence. `working` are its working weapons, `assignable` how many of them can have a control, `onControl` and `unassigned` those with and without one. With a slot or a part that is not known (`open`) each of the shots is the least there is, as that weapon may stand in any of them, and so are the figures of each control.
const columnOf = ({ capacity, configuration, assumptions }) => {
  const { shots, slots, controls } = configuration
  const partial = capacity.shots === null
  const open = partial || slots.unknown > 0
  const assigned = (value) => (open ? plain(value, true) : figureOf(CAPACITY_RULES.assigned, value, ['the assignments and fire controls of the ship'], assumptions))

  return {
    possible: figureOf(CAPACITY_RULES.possible, capacity.shots, ['the working weapons and fire controls of the ship'], assumptions),
    limit: capacity.limit,
    limitText: LIMITS[capacity.limit],
    shots: Object.fromEntries(Object.entries({ ...shots, defending: shots.arrival + shots.area }).map(([key, value]) => [key, assigned(value)])),
    loss: figureOf(CAPACITY_RULES.possible, avoidableLoss({ capacity, configuration }), ['the working parts and the assignments of the ship'], assumptions),
    slots,
    open,
    working: plain(capacity.weapons, partial),
    assignable: plain(capacity.assignable, false),
    onControl: plain(slots.assigned, open),
    unassigned: plain(slots.unassigned, partial),
    controls: controls.map((control) => ({ ...control, weapons: plain(control.weapons, open), shots: plain(control.shots, open) })),
  }
}

// The name of a fire control inside a sentence: that of an added one is a description and starts small.
const nameInside = (names, id) => (Object.values(ADDED_CONTROLS).includes(id) ? inSentence(names.get(id)) : names.get(id))

const namesOf = (parts) => new Map(parts.filter(({ design }) => design).map(({ id, design }) => [id, design.Name]))

// The controls that took assumed weapons, with the mode of each: { id, name, mode, stored }. `stored` is false while the mode is assumed; `mode` is null where the copies used are in different ones.
const usedControls = ({ parts, accepted, configuration, modes }) => {
  const names = namesOf(parts)
  const used = new Set(accepted.map(({ controlId, controlNumber }) => `${controlId}:${controlNumber}`))

  return [...new Set(accepted.map(({ controlId }) => controlId))].map((id) => {
    const found = new Set(configuration.controls.filter(({ key, id: controlId }) => controlId === id && used.has(key)).map(({ mode }) => mode))

    return { id, name: nameInside(names, id), mode: found.size === 1 ? [...found][0] : null, stored: modes[id] === undefined }
  })
}

// The fire control designs the weapons of a ship of `fleetDefence` can be put on with the controls of `added`, as the items of a menu.
export const controlItems = ({ parts }, added) => [...new Map(beamControls(withAdded(parts.filter(({ working }) => working > 0), added)).map(({ id, design }) => [id, { value: id, text: design.Name }])).values()]

// The normal fire controls of a ship of `fleetDefence` whose copies are in different modes, as { id, name }: assumed weapons go on the first copy, so its mode is the one that counts.
export const mixedControls = ({ controls }) => {
  const normal = controls.filter(({ single }) => !single)

  return [...new Map(normal.filter(({ id, mode }) => normal.some((other) => other.id === id && other.mode !== mode)).map(({ id, name }) => [id, { id, name }])).values()]
}

// What `assumed` (as NOTHING_ASSUMED has it) gives on one ship of `fleetDefence`, whose own figures it leaves alone: { ...column, basis, notes, refused, used }, or null while nothing is assumed that touches the ship or nothing is known of it. `basis` is what it rests on: { kind: 'added', id, count }, { kind: 'control', weaponId, id, numbers } for the assignments that stand, { kind: 'mode', id, mode } and { kind: 'refused', weaponId, reason, numbers } for the weapons left without a control. `notes` are the first three in words and `refused` the last, by `namedSlots`.
export const assumedDefence = ({ known, parts, slots, rows }, assumed) => {
  if (!known || !assumesAnything(assumed)) return null
  const all = withAdded(parts, assumed.added)
  const names = namesOf(all)
  const { kept, assignments } = assumedAssignments({ parts: all, slots, choices: assumed.choices })
  const modes = [...new Map(assignments.filter(({ controlId }) => assumed.modes[controlId] !== undefined).map(({ controlId, controlNumber }) => [`${controlId}:${controlNumber}`, { controlId, controlNumber, mode: assumed.modes[controlId] }])).values()]
  const { capacity, configuration, accepted, refused: rejected } = hypotheticalPd({ parts: all, rows, kept, assignments, modes })
  const refused = namedSlots(rejected, names, REFUSED)
  const used = usedControls({ parts: all, accepted, configuration, modes: assumed.modes })
  const made = [
    ...Object.entries(ADDED_CONTROLS).filter(([kind]) => assumed.added[kind] > 0).map(([kind, id]) => ({ kind: 'added', id, count: assumed.added[kind] })),
    ...[...new Set(accepted.map(({ weaponId }) => weaponId))].map((weaponId) => ({ kind: 'control', weaponId, id: assumed.choices[weaponId], numbers: accepted.filter((slot) => slot.weaponId === weaponId).map(({ number }) => number) })),
    ...used.filter((control) => !control.stored).map(({ id, mode }) => ({ kind: 'mode', id, mode })),
  ]
  const basis = [...made, ...refused.map(({ weaponId, reason, numbers }) => ({ kind: 'refused', weaponId, reason, numbers }))]

  if (!basis.length) return null
  const words = {
    added: ({ id, count }) => `${nameInside(names, id)}: ${count}`,
    control: ({ weaponId, id, numbers }) => `${names.get(weaponId)} ${copiesText(numbers)} on ${nameInside(names, id)}`,
    mode: ({ id, mode }) => `${nameInside(names, id)} in the mode ${MODE_NAMES[mode]}`,
  }
  const notes = made.map((entry) => words[entry.kind](entry))
  const assumptions = [...notes.map((note) => `Hypothetical assignment: ${note}`), ...refused.map(({ name, numbers, text }) => `Hypothetical assignment not possible: ${name} ${copiesText(numbers)}, ${text}`)]

  return { ...columnOf({ capacity, configuration, assumptions }), basis, notes, refused, used }
}

// What stands between the stored assignments and the shots possible, as { code, count, atLeast }, without the shots lost, which have figures of their own: 'spare' weapons without a control that lose nothing, 'no-mode' shots on controls in no point defence mode, 'unknown' and 'incompatible' the weapons of such slots.
const findingsOf = ({ shots, loss, slots, open }) => [
  { code: 'spare', count: loss.value === 0 ? slots.unassigned : 0 },
  { code: 'no-mode', count: shots.noMode.value, atLeast: open },
  { code: 'incompatible', count: slots.incompatible },
  { code: 'unknown', count: slots.unknown },
].filter(({ count }) => count > 0).map((finding) => ({ atLeast: false, ...finding }))

// The fire controls that beam weapons are assigned to and whose design the save does not hold, as { id, numbers, weapons }, `weapons` how many are assigned to them.
const missingControls = (slots) => {
  const missing = new Map()

  slots.filter(({ reasons }) => reasons.includes('control-not-in-save')).forEach(({ control: { id, number } }) => {
    if (!missing.has(id)) missing.set(id, { id, numbers: new Set(), weapons: 0 })
    missing.get(id).numbers.add(number)
    missing.get(id).weapons++
  })

  return [...missing.values()].map(({ numbers, ...control }) => ({ ...control, numbers: [...numbers].sort((a, b) => a - b) }))
}

const capText = (cap) => (cap === null ? null : cap >= UNLIMITED ? 'Unlimited' : String(cap))

// The point defence capacity of a fleet as `loadFleetWeapons` read it, with nothing assumed: { gone, ships, closeIn, unarmed }, `gone` and `shipId` as `fleetChecklist` of utilities/readiness-view.js has them.
// `ships` are those with a beam weapon that takes a fire control and those whose parts are not all known: { shipId, name, classId, className, known, designed, stored, invalid, findings, weapons, controls, missing, ciwsShots, parts, slots, rows }. `known` is false where the save holds no part of the ship: it then has no figure and nothing can be assumed of it. `designed` is what the class can do without damage. `invalid` are the stored assignments that cannot be read or do not fit, by `namedSlots`. `weapons` are the working beam weapons by design: { id, name, working }. `missing` are by `missingControls`. `parts`, `slots` and `rows` are what `assumedDefence` starts from. `closeIn` are the ships whose only working beam weapons are CIWS, { shipId, name, shots }, and `unarmed` names those without any.
export const fleetDefence = (loaded, { shipId = null } = {}) => {
  const none = { ships: [], closeIn: [], unarmed: [] }

  if (!loaded) return { gone: 'fleet', revision: null, ...none }
  const all = fleetReadiness(loaded)
  const listed = shipId === null ? all : all.filter((ship) => ship.shipId === shipId)

  if (shipId !== null && !listed.length) return { gone: 'ship', revision: loaded.revision || null, ...none }
  const audits = listed.map((ship) => ({ ship, capacity: pdCapacity(ship.parts), designedCiws: pdCapacity(asDesigned(ship.parts)).ciwsShots, bare: ship.partsKnown && !beamWeapons(ship.parts).length }))
  const bare = audits.filter((audit) => audit.bare)

  return {
    gone: null,
    revision: loaded.revision || null,
    closeIn: bare.filter(({ designedCiws }) => designedCiws > 0).map(({ ship, capacity, designedCiws }) => ({ shipId: ship.shipId, name: ship.name, shots: capacity.ciwsShots, designed: designedCiws })),
    unarmed: bare.filter(({ designedCiws }) => !designedCiws).map(({ ship }) => ship.name),
    ships: audits.filter((audit) => !audit.bare).map(({ ship, capacity }) => {
      const { parts, slots, controls: rows } = ship
      const stored = columnOf({ capacity, configuration: pdConfiguration({ parts, slots, rows }), assumptions: [] })
      const weapons = beamWeapons(parts).map(({ id, design, working }) => ({ id, name: design.Name, working }))
      const doubtful = slots.filter(({ weaponId, slot }) => (slot === 'unknown' || slot === 'incompatible') && weapons.some(({ id }) => id === weaponId))
      const unresolvedDamaged = parts.reduce((sum, { design, mounted, working }) => sum + (!design ? Math.max(0, mounted - working) : 0), 0)

      return {
        shipId: ship.shipId,
        name: ship.name,
        classId: ship.classId,
        className: ship.className,
        known: parts.length > 0,
        unresolvedDamaged,
        designed: figureOf(CAPACITY_RULES.possible, pdCapacity(asDesigned(parts)).shots, ['the weapons and fire controls of the class']),
        stored,
        findings: findingsOf(stored),
        invalid: namedSlots(doubtful.flatMap(({ weaponId, number, reasons }) => reasons.map((reason) => ({ weaponId, number, reason }))), namesOf(parts), REASONS),
        weapons: weapons.filter(({ working }) => working > 0),
        controls: stored.controls.map((control) => ({ ...control, modeText: control.mode === null ? null : MODE_NAMES[control.mode] || 'Not a point defence mode of beam weapons', capText: capText(control.cap) })),
        missing: missingControls(doubtful),
        ciwsShots: capacity.ciwsShots,
        parts,
        slots,
        rows,
      }
    }),
  }
}
