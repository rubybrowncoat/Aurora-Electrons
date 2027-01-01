// What the point defence capacity of a fleet shows: for each ship what is possible, what is assigned in the save and, where the player assumes something, what that would give, in a column of its own, worked out apart from the rest. `utilities/pd-capacity.js` holds the rules.
//
// A figure is { value, atLeast, result }. `result` is its provenance result, null for a figure that is only the least there is or is not known. Every figure of the assumed column is marked hypothetical and names what is assumed.

import { ADDED_CONTROLS, CAPACITY_RULES, MODES, allocatePd, asDesigned, assumedAssignments, avoidableLoss, beamControls, beamWeapons, hypotheticalPd, pdCapacity, pdConfiguration, withAdded } from './pd-capacity'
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

// Both choices and modes are keyed by design and copy. A group edit sets the same fields as an individual edit.
export const NOTHING_ASSUMED = Object.freeze({ added: Object.freeze({ normal: 0, single: 0 }), choices: Object.freeze({}), modes: Object.freeze({}) })

export const assumesAnything = ({ added, choices, modes, refused }) => added.normal > 0 || added.single > 0 || Object.keys(choices).length > 0 || Object.keys(modes).length > 0 || Boolean(refused?.length)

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
  'single-weapon-control': 'the single-weapon control is already occupied',
  'restore-occupied': 'the saved control is occupied, so removing the added control leaves the weapon unassigned',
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
const columnOf = ({ capacity, configuration, assumptions, hold }) => {
  const { shots, slots, controls } = configuration
  const charged = configuration.charged && configuration.charged.arrival + configuration.charged.area
  const partial = capacity.shots === null
  const open = partial || slots.unknown > 0
  const assigned = (value) => (open ? plain(value, true) : figureOf(CAPACITY_RULES.assigned, value, ['the assignments and fire controls of the ship'], assumptions))

  return {
    possible: figureOf(CAPACITY_RULES.possible, capacity.shots, ['the working weapons and fire controls of the ship'], assumptions),
    limit: capacity.limit,
    limitText: LIMITS[capacity.limit],
    shots: Object.fromEntries(Object.entries({ ...shots, defending: shots.arrival + shots.area }).map(([key, value]) => [key, assigned(value)])),
    loss: figureOf(CAPACITY_RULES.possible, avoidableLoss({ capacity, configuration }), ['the working parts and the assignments of the ship'], assumptions),
    charged: plain(charged, open),
    available: plain(hold === 'carrier-unknown' ? null : hold ? 0 : charged, open && !hold),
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

const slotKey = ({ weaponId, number }) => `${weaponId}:${number}`
const targetKey = ({ controlId, controlNumber }) => `${controlId}:${controlNumber}`
const destination = ({ control }) => ({ controlId: control?.id ?? null, controlNumber: control?.number ?? null })

// The fire control designs the weapons of a ship of `fleetDefence` can be put on with the controls of `added`, as the items of a menu.
export const controlItems = ({ parts }, added) => [...new Map(beamControls(withAdded(parts.filter(({ working }) => working > 0), added)).map(({ id, design }) => [id, { value: id, text: design.Name }])).values()]

// The normal fire controls of a ship of `fleetDefence` whose copies are in different modes, as { id, name }: assumed weapons go on the first copy, so its mode is the one that counts.
export const mixedControls = ({ controls }) => {
  const normal = controls.filter(({ single }) => !single)

  return [...new Map(normal.filter(({ id, mode }) => normal.some((other) => other.id === id && other.mode !== mode)).map(({ id, name }) => [id, { id, name }])).values()]
}

// Apply one edit against the last accepted allocation. A refusal is a finding, never a pending move that takes effect when a control later falls free.
export const editAssignments = (ship, assumed, outcome, { weaponId, number, target }) => {
  const parts = withAdded(ship.parts, assumed.added)
  const previous = outcome ? outcome.effective : ship.slots
  const selected = (slot) => slot.weaponId === weaponId && (number === undefined || slot.number === number)
  const restore = target === 'saved'
  const individual = number !== undefined || restore || target.controlId === null
  const assignments = individual ? ship.slots.filter(selected).map((slot) => ({ weaponId, number: slot.number, ...(restore ? destination(slot.slot === 'assigned' ? slot : {}) : target) })) : assumedAssignments({ parts, slots: previous, choices: { [weaponId]: target.controlId } }).assignments
  const kept = previous.filter((slot) => !selected(slot))
  const choices = { ...assumed.choices }
  const { accepted, refused, slots } = allocatePd({ parts, kept, previous, assignments })

  accepted.forEach(({ weaponId, number, controlId, controlNumber }) => {
    const key = `${weaponId}:${number}`

    if (restore) delete choices[key]
    else choices[key] = { controlId, controlNumber }
  })
  const chosen = new Set(slots.filter(({ slot }) => slot === 'assigned').map(({ control }) => `${control.id}:${control.number}`))
  const modes = Object.fromEntries(Object.entries(assumed.modes).filter(([key]) => chosen.has(key)))

  return { added: assumed.added, choices, modes, refused }
}

const resolve = (ship, { added, choices, modes }) => {
  const parts = withAdded(ship.parts, added)
  const assignments = Object.entries(choices).map(([key, { controlId, controlNumber }]) => {
    const [weaponId, number] = key.split(':').map(Number)

    return { weaponId, number, controlId, controlNumber }
  })
  const kept = ship.slots.filter((slot) => !choices[slotKey(slot)])
  const requested = new Map()

  assignments.forEach((target) => {
    const key = targetKey(target)

    if (MODE_NAMES[modes[key]]) requested.set(key, { ...target, mode: modes[key] })
  })

  // A mode edited on a saved occupant is independent of the picker that changed it. A mode accompanying a move still requires that move to succeed.
  const independent = new Set()

  kept.forEach(({ slot, control }) => {
    if (slot !== 'assigned') return
    const key = `${control.id}:${control.number}`

    if (!requested.has(key) && MODE_NAMES[modes[key]]) independent.add(key)
  })
  const rows = independent.size ? ship.rows.map((row) => {
    const key = `${row.FCTypeID}:${row.FCNum}`

    return independent.has(key) ? { ...row, PointDefenceMode: modes[key] } : row
  }) : ship.rows
  const result = hypotheticalPd({ parts, rows, kept, previous: ship.slots, assignments, modes: [...requested.values()], recharging: ship.recharging })

  return { ...result, independent }
}

// Only actual differences cross the page boundary. An explicit removal also resolves a previously unreadable assignment.
export const replayAssignments = (ship, assumed) => {
  if (!ship?.known || !assumesAnything(assumed)) return null
  const { accepted, configuration } = resolve(ship, assumed)
  const saved = new Map(ship.slots.map((slot) => [slotKey(slot), slot]))
  const original = new Map(ship.controls.map(({ key, mode }) => [key, mode]))
  const slots = accepted.filter((request) => {
    const slot = saved.get(slotKey(request))

    return request.controlId === null ? slot.slot !== 'unassigned' : slot.slot !== 'assigned' || targetKey(destination(slot)) !== targetKey(request)
  })
  const controls = configuration.controls.filter(({ key, mode }) => mode !== null && mode !== original.get(key)).map(({ id, number, mode }) => ({ id, number, mode }))

  return slots.length || controls.length ? { slots, controls } : null
}

// One result per control, even when several weapon designs share it.
export const assumedDefence = (ship, assumed) => {
  if (!ship.known || !assumesAnything(assumed)) return null
  const names = namesOf(withAdded(ship.parts, assumed.added))
  const { capacity, configuration, accepted, refused: rejected, slots: effective, independent } = resolve(ship, assumed)
  const refused = namedSlots([...rejected, ...(assumed.refused || [])], names, REFUSED)
  const targets = new Set(accepted.map(targetKey))
  const used = configuration.controls.filter(({ key }) => targets.has(key) || independent.has(key)).map((control) => ({ ...control, stored: assumed.modes[control.key] === undefined }))
  const groups = new Map()

  accepted.forEach(({ weaponId, number, controlId: id, controlNumber }) => {
    const key = `${weaponId}:${id}:${controlNumber}`

    if (!groups.has(key)) groups.set(key, { kind: 'control', weaponId, id, controlNumber, numbers: [] })
    groups.get(key).numbers.push(number)
  })
  const made = [
    ...Object.entries(ADDED_CONTROLS).filter(([kind]) => assumed.added[kind] > 0).map(([kind, id]) => ({ kind: 'added', id, count: assumed.added[kind] })),
    ...groups.values(),
    ...used.filter((control) => !control.stored).map(({ id, number, mode }) => ({ kind: 'mode', id, number, mode })),
  ]
  const basis = [...made, ...refused.map(({ weaponId, reason, numbers }) => ({ kind: 'refused', weaponId, reason, numbers }))]

  if (!basis.length) return null
  const words = {
    added: ({ id, count }) => `${nameInside(names, id)}: ${count}`,
    control: ({ weaponId, id, controlNumber, numbers }) => `${names.get(weaponId)} ${copiesText(numbers)} ${id === null ? 'unassigned' : `on ${nameInside(names, id)} #${controlNumber}`}`,
    mode: ({ id, number, mode }) => `${nameInside(names, id)} #${number}: ${MODE_NAMES[mode]}`,
  }
  const notes = made.map((entry) => words[entry.kind](entry))
  const assumptions = [...notes.map((note) => `Hypothetical assignment: ${note}`), ...refused.map(({ name, numbers, text }) => `Hypothetical assignment not possible: ${name} ${copiesText(numbers)}, ${text}`)]

  return { ...columnOf({ capacity, configuration, assumptions, hold: ship.hold }), basis, notes, refused, used, effective }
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
  const charging = new Map()

  loaded.recharges.forEach(({ ShipID, WeaponID, WeaponNumber }) => {
    if (!charging.has(ShipID)) charging.set(ShipID, new Set())
    charging.get(ShipID).add(`${WeaponID}:${WeaponNumber}`)
  })

  return {
    gone: null,
    revision: loaded.revision || null,
    closeIn: bare.filter(({ designedCiws }) => designedCiws > 0).map(({ ship, capacity, designedCiws }) => ({ shipId: ship.shipId, name: ship.name, shots: capacity.ciwsShots, designed: designedCiws })),
    unarmed: bare.filter(({ designedCiws }) => !designedCiws).map(({ ship }) => ship.name),
    ships: audits.filter((audit) => !audit.bare).map(({ ship, capacity, designedCiws }) => {
      const { parts, controls: rows, holds: { defence } } = ship
      const recharging = charging.get(ship.shipId) || new Set()
      const hold = defence.docked ? 'docked' : defence.arrivalHeldSeconds ? 'sensor-delay' : ship.carrierMissing ? 'carrier-unknown' : ship.weapons.some(({ reasons }) => reasons.includes('no-crew-morale')) ? 'morale' : null
      const weapons = beamWeapons(parts).map(({ id, design, working }) => ({ id, name: design.Name, working }))
      const beams = new Set(weapons.map(({ id }) => id))
      const slots = ship.slots.filter(({ weaponId }) => beams.has(weaponId))
      const stored = columnOf({ capacity, configuration: pdConfiguration({ parts, slots, rows, recharging }), assumptions: [], hold })
      const doubtful = slots.filter(({ slot }) => slot === 'unknown' || slot === 'incompatible')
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
        recharging,
        hold,
        findings: findingsOf(stored),
        invalid: namedSlots(doubtful.flatMap(({ weaponId, number, reasons }) => reasons.map((reason) => ({ weaponId, number, reason }))), namesOf(parts), REASONS),
        weapons: weapons.filter(({ working }) => working > 0),
        controls: stored.controls.map((control) => ({ ...control, modeText: control.mode === null ? null : MODE_NAMES[control.mode] || 'Not a point defence mode of beam weapons', capText: capText(control.cap) })),
        missing: missingControls(doubtful),
        ciwsShots: capacity.ciwsShots,
        ciwsDesigned: designedCiws,
        parts,
        slots,
        rows,
      }
    }),
  }
}
