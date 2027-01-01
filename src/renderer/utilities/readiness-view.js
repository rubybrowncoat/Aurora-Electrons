// What the weapon checklist shows of a fleet: the rows of utilities/weapon-readiness.js grouped and put into words. Equal weapons in one state are one group, which keeps its members, so a row can be opened to each weapon.
//
// The three answers of the rules stay apart here as well: the state of a weapon with its reasons, its target and order, and the holds on the whole ship. A figure that is not known is null and gets words of its own, never a 0.

import { STATES, WEAPON_TYPES, fleetReadiness } from './weapon-readiness'

// Each state by word and mark, in the order the groups stand in.
export const STATE_VIEW = Object.freeze({
  [STATES.blocked]: Object.freeze({ label: 'Blocked', icon: 'mdi-cancel', color: 'error' }),
  [STATES.unknown]: Object.freeze({ label: 'Unknown', icon: 'mdi-help-circle-outline', color: null }),
  [STATES.ready]: Object.freeze({ label: 'Ready', icon: 'mdi-check-circle-outline', color: 'success' }),
})
export const STATE_ORDER = Object.freeze(Object.keys(STATE_VIEW))

export const REASONS = Object.freeze({
  'component-not-in-save': 'The design is not in the save',
  damaged: 'Damaged',
  unassigned: 'Not assigned to a fire control',
  incompatible: 'Assigned to the wrong kind of fire control',
  'assigned-twice': 'Assigned to more than one fire control',
  'control-not-in-save': 'The design of its fire control is not in the save',
  'control-not-aboard': 'Its fire control is damaged or not aboard',
  'control-row-missing': 'The save has no settings for its fire control',
  'no-missile-chosen': 'No missile chosen',
  'missile-not-in-save': 'The missile chosen is not in the save',
  'missile-too-large': 'The missile chosen is too large for the launcher',
  'out-of-ammunition': 'The missile chosen is not aboard',
  'magazine-empty': 'No missiles aboard',
  recharging: 'Recharging',
  'no-power': 'No reactor power to recharge with',
  'recharge-rate-unknown': 'Reactor power left to recharge with is not known',
  reloading: 'Reloading',
  'not-loaded': 'Not loaded, and whether it reloads is not known',
  'reload-rate-unknown': 'Reload speed is not known',
  'reload-boundary': 'The reload may take one more increment',
  'reload-needs-hangar-or-transfer-point': 'Reloads only in a hangar or at an ordnance transfer point',
  'no-crew-morale': 'No crew morale',
  'cannot-hit': 'Cannot hit without crew morale',
})
const TIMED = Object.freeze(['recharging', 'reloading'])

// The same after a number of weapons, for the line of a folded ship.
const SHORT_REASONS = Object.freeze({
  'component-not-in-save': 'not in the save',
  damaged: 'damaged',
  unassigned: 'not assigned',
  incompatible: 'on the wrong kind of fire control',
  'assigned-twice': 'on several fire controls',
  'control-not-in-save': 'on a fire control not in the save',
  'control-not-aboard': 'on a fire control damaged or not aboard',
  'control-row-missing': 'without fire control settings',
  'no-missile-chosen': 'without a missile chosen',
  'missile-not-in-save': 'with a missile not in the save',
  'missile-too-large': 'with a missile too large',
  'out-of-ammunition': 'missile not aboard',
  'magazine-empty': 'without missiles aboard',
  recharging: 'recharging',
  'no-power': 'without reactor power',
  'recharge-rate-unknown': 'with recharge power not known',
  reloading: 'reloading',
  'not-loaded': 'not loaded',
  'reload-rate-unknown': 'with reload speed not known',
  'reload-boundary': 'at the end of a reload',
  'reload-needs-hangar-or-transfer-point': 'waiting for a hangar or transfer point',
  'no-crew-morale': 'without crew morale',
  'cannot-hit': 'unable to hit',
})

const reasonText = (code, typeId) => (code === 'unassigned' && typeId === WEAPON_TYPES.decoyLauncher ? 'Not assigned to launch decoys' : REASONS[code])

// What a target and the order of its control read as. An unknown target says the same whether it exists or not. One in view whose range against the control is not known has a distance.
const TARGETS = Object.freeze({ none: 'No target', 'in-range': 'Target in range', 'out-of-range': 'Target out of range', 'wrong-target': 'Cannot fire at this kind of target' })
const ORDERS = Object.freeze({ open: 'Open fire', closed: 'Not set to open fire', unknown: 'Order not known' })

const targetView = ({ state, order, distanceKm }) => ({ key: [state, order, distanceKm].join(' '), state, order, distanceKm, text: state === 'unknown' ? (distanceKm === null ? 'Target not known' : 'Target may be in range') : TARGETS[state], orderText: ORDERS[order] })

// Where a weapon stands with its fire control when it has none to name.
const NO_CONTROL = Object.freeze({ 'not-needed': 'None needed', none: 'None', several: 'More than one', unknown: 'Not known' })

const controlView = ({ state, typeId, reasons, control }) => {
  if (control) return { key: `${control.id}:${control.number}`, designKey: control.id, designId: control.design ? control.id : null, name: control.design ? control.design.Name : 'Design not in the save', number: control.number }
  const kind = reasons.includes('damaged') ? null : typeId === null ? 'unknown' : typeId === WEAPON_TYPES.ciws || typeId === WEAPON_TYPES.decoyLauncher ? 'not-needed' : reasons.includes('assigned-twice') ? 'several' : state === STATES.blocked && reasons.includes('unassigned') ? 'none' : null

  return { key: kind || 'damaged', designKey: kind || 'damaged', designId: null, name: kind ? NO_CONTROL[kind] : '—', number: null }
}

const unique = (entries) => [...new Map(entries.map((entry) => [entry.key, entry])).values()]

// The controls of a group: one entry for each design, by its ID as names repeat, with the numbers of its copies.
const controlsOf = (members) => {
  const designs = new Map()

  unique(members.map(({ control }) => control)).forEach(({ designKey, designId, name, number }) => {
    if (!designs.has(designKey)) designs.set(designKey, { key: designKey, designId, name, numbers: [] })
    if (number !== null) designs.get(designKey).numbers.push(number)
  })

  return [...designs.values()].map((entry) => ({ ...entry, numbers: entry.numbers.sort((a, b) => a - b) }))
}

const countsBy = (entries) => unique(entries).map((entry) => ({ ...entry, count: entries.filter(({ key }) => key === entry.key).length }))

// The missile a launcher is set to with what of it is aboard: null for a weapon that takes none, an `id` null where none is chosen, a `name` null where the save does not hold the type, and then `aboard` null as well. A type it holds without a row of stock is 0 aboard.
const missileView = ({ number, typeId, missileId }, missiles, stock) => {
  if (number === null || (typeId !== WEAPON_TYPES.launcher && typeId !== WEAPON_TYPES.decoyLauncher)) return null
  if (missileId === null) return { id: null, name: null, aboard: null }
  const missile = missiles.get(missileId)

  return missile ? { id: missileId, name: missile.Name, aboard: stock.get(missileId) || 0 } : { id: missileId, name: null, aboard: null }
}

// The members that share their control, target and time left.
const linesOf = (members) => {
  const lines = new Map()

  members.forEach((member) => {
    const key = [member.control.key, member.target ? member.target.key : null, member.secondsLeft].join('|')

    if (!lines.has(key)) lines.set(key, { key, numbers: [], member })
    lines.get(key).numbers.push(member.number)
  })

  return [...lines.values()]
}

// The groups of a ship's weapons: { key, weaponId, name, state, count, reasons, missile, controls, targets, members }. `name` is null for a design the save does not hold. `lines` are the members that read the same, { key, numbers, member }. A reason that passes with time has the seconds left as { least, most, unknown }, `unknown` the members without one. `members` are { number, control, target, secondsLeft, timed }.
const groupsOf = (weapons, missiles, stock) => {
  const groups = new Map()

  weapons.forEach((weapon) => {
    const { weaponId, number, name, typeId, state, reasons, notes, missileId, readyInSeconds, target } = weapon
    const timed = reasons.some((code) => TIMED.includes(code))
    // A damaged launcher is the same whatever it was set to.
    const missile = reasons.includes('damaged') ? null : missileView(weapon, missiles, stock)
    const key = [weaponId, state, ...reasons, ...notes, missile && missileId].join('|')

    if (!groups.has(key)) groups.set(key, { key, weaponId, name, typeId, state, codes: [...reasons, ...notes], missile, members: [] })
    groups.get(key).members.push({ number, control: controlView(weapon), target: target ? targetView(target) : null, timed, secondsLeft: timed ? readyInSeconds : null })
  })

  return [...groups.values()].map(({ codes, typeId, ...group }) => {
    const { members } = group
    const seconds = members.map(({ secondsLeft }) => secondsLeft).filter((value) => value !== null)
    const time = { least: seconds.length ? Math.min(...seconds) : null, most: seconds.length ? Math.max(...seconds) : null, unknown: members.length - seconds.length }

    return { ...group, count: members.length, reasons: codes.map((code) => ({ code, text: reasonText(code, typeId), time: TIMED.includes(code) ? time : null })), lines: linesOf(members), controls: controlsOf(members), targets: countsBy(members.map(({ target }) => target).filter(Boolean)) }
  }).sort((a, b) => STATE_ORDER.indexOf(a.state) - STATE_ORDER.indexOf(b.state) || (a.name === null) - (b.name === null) || String(a.name).localeCompare(String(b.name)))
}

// The holds on a whole ship as { code, kind, scope, seconds }: `kind` is 'all', 'beams' or 'launchers', `scope` is 'attack', 'defence' or 'both', and `seconds` what is left of a delay.
const holdsOf = ({ attack, defence }, { FireDelay }, weapons) => {
  const launchers = weapons.some(({ typeId }) => typeId === WEAPON_TYPES.launcher)
  const beams = weapons.some(({ typeId }) => typeId !== null && !Object.values(WEAPON_TYPES).includes(typeId))
  const unknownAssigned = weapons.some(({ typeId }) => typeId === null)
  const held = ['docked', 'fire-delay', 'sync-wait'].map((code) => {
    const beamsHit = beams && attack.beams.includes(code)
    const launchersHit = launchers && attack.launchers.includes(code)
    const unknownHit = unknownAssigned && (attack.beams.includes(code) || attack.launchers.includes(code))

    return { code, beamsHit, launchersHit, unknownHit }
  }).filter((hold) => hold.beamsHit || hold.launchersHit || hold.unknownHit)

  return [
    ...held.map((hold) => ({
      code: hold.code,
      kind: (!beams || hold.beamsHit) && (!launchers || hold.launchersHit) && (!unknownAssigned || hold.unknownHit) ? 'all' : hold.beamsHit || (hold.unknownHit && attack.beams.includes(hold.code)) ? 'beams' : 'launchers',
      scope: hold.code === 'docked' ? 'both' : 'attack',
      seconds: hold.code === 'fire-delay' ? FireDelay : null,
    })),
    ...(defence.arrivalHeldSeconds > 0 && (defence.end ? (beams || launchers || unknownAssigned) : (beams || unknownAssigned)) ? [{ code: defence.end ? 'sensor-delay' : 'sensor-delay-arrival', kind: defence.end || !launchers ? 'all' : 'beams', scope: 'defence', seconds: defence.arrivalHeldSeconds }] : []),
  ]
}

const HELD = Object.freeze({ all: 'Weapons on a fire control', beams: 'Beam weapons', launchers: 'Launchers' })
const HOLD_TEXT = Object.freeze({
  docked: { title: 'In a hangar', text: () => 'Weapons on a fire control do not fire.' },
  'fire-delay': { title: 'Fire delay', text: ({ kind }, left) => `${HELD[kind]} do not attack for ${left}.` },
  'sync-wait': { title: 'Synchronous fire', text: ({ kind }) => `${HELD[kind]} do not attack while waiting for a ship of the fleet with a fire delay.` },
  'sensor-delay-arrival': { title: 'Sensor delay', text: ({ kind }, left) => `${left} left. ${HELD[kind]} do not meet missiles that arrive in a subpulse begun before it ends.` },
  'sensor-delay': { title: 'Sensor delay', text: (_hold, left) => `${left} left. Weapons on a fire control do not fire in defence before it ends, nor in a subpulse begun before then.` },
})

// A text of this module as part of a sentence: they start with common words, never with a name.
export const inSentence = (text) => `${text.charAt(0).toLowerCase()}${text.slice(1)}`

// Keeps a range on one line: a dash alone may end a line.
const JOIN = '\u2060'

// The numbers of copies as text, those in a row as a range: `#1–4, #6`. `numbers` rise.
export const copiesText = (numbers) => {
  const runs = []

  numbers.forEach((number) => {
    const last = runs[runs.length - 1]

    if (last && last[1] === number - 1) last[1] = number
    else runs.push([number, number])
  })

  return runs.map(([first, last]) => (first === last ? `#${first}` : `#${first}${JOIN}–${JOIN}${last}`)).join(', ')
}

// The same in two parts, `last` the last run, which stays on one line with the buttons after it.
export const splitCopies = (numbers) => {
  const text = copiesText(numbers)
  const at = text.lastIndexOf(' ') + 1

  return { lead: text.slice(0, at), last: text.slice(at) }
}

// The name of a design with its last word tied to the one before, as designations end in a figure and its unit.
export const wholeName = (name) => name.replace(/ (\S+)$/, '\u00A0$1')

// A hold in words, as { title, text }. `span` writes a number of seconds.
export const holdText = (hold, span) => ({ title: HOLD_TEXT[hold.code].title, text: HOLD_TEXT[hold.code].text(hold, hold.seconds === null ? '' : span(hold.seconds)) })

// The weapons of a ship with what the save says of its components without a design: { weapons, unresolved, unresolvedDamaged }. One with a stored weapon assignment is a weapon; working copies stand as unknown and damaged copies as blocked. `unresolved` and `unresolvedDamaged` count the working and destroyed copies of the others, which may be weapons or not.
const resolved = ({ shipId, weapons, parts }, assignments) => {
  const assigned = new Set(assignments.filter(({ ShipID }) => ShipID === shipId).map(({ WeaponID }) => WeaponID))
  const working = new Map(parts.map((part) => [part.id, part.working]))
  const mounted = new Map(parts.map((part) => [part.id, part.mounted]))
  const open = weapons.filter(({ number, weaponId }) => number === null && !assigned.has(weaponId))

  return {
    weapons: weapons.filter((weapon) => !open.includes(weapon)).flatMap((weapon) => {
      if (weapon.number !== null) return [weapon]
      const workingCount = working.get(weapon.weaponId) || 0
      const damagedCount = Math.max(0, (mounted.get(weapon.weaponId) || 0) - workingCount)

      return [
        ...Array.from({ length: workingCount }, (_, index) => ({ ...weapon, number: index + 1 })),
        ...Array.from({ length: damagedCount }, (_, index) => ({ ...weapon, number: workingCount + index + 1, state: STATES.blocked, reasons: ['damaged', 'component-not-in-save'] })),
      ]
    }),
    unresolved: open.reduce((sum, { weaponId }) => sum + (working.get(weaponId) || 0), 0),
    unresolvedDamaged: open.reduce((sum, { weaponId }) => sum + Math.max(0, (mounted.get(weaponId) || 0) - (working.get(weaponId) || 0)), 0),
  }
}

// Why weapons of a ship are not ready, the most frequent first, as { code, text, count }. A weapon with several reasons is counted under its first, so the counts add up to those that are not ready.
const causesOf = (weapons) => {
  const causes = new Map()

  weapons.filter(({ state }) => state !== STATES.ready).forEach(({ reasons: [code] }) => causes.set(code, (causes.get(code) || 0) + 1))

  return [...causes].map(([code, count]) => ({ code, text: SHORT_REASONS[code], count })).sort((a, b) => b.count - a.count)
}

// What limits weapons that are ready, as { code, count, aboard }: 'shared-missiles' the launchers with fewer missiles aboard than there are of them, `aboard` those missiles, and 'cannot-hit' the weapons that fire and hit nothing. Neither changes a state.
const cautionsOf = (weapons, shortages) => {
  const sum = (key) => shortages.reduce((total, row) => total + row[key], 0)

  return [
    { code: 'shared-missiles', count: sum('readyLaunchers'), aboard: sum('aboard') },
    { code: 'cannot-hit', count: weapons.filter(({ state, notes }) => state === STATES.ready && notes.includes('cannot-hit')).length, aboard: null },
  ].filter(({ count }) => count)
}

const NOTICES = Object.freeze({ fleet: 'The race has no such fleet in this save.', ship: 'The ship is not in this fleet.', empty: 'No ships in this fleet.' })

// Why a list of a fleet's ships has none, as { key, text }: null with one. `unarmedText` is said where no ship has what the list is about.
export const listNotice = ({ gone, ships, unarmed }, unarmedText) => {
  const key = gone || (ships.length ? null : unarmed.length ? 'unarmed' : 'empty')

  return key && { key, text: NOTICES[key] || unarmedText }
}

// The checklist of a fleet as `loadFleetWeapons` read it: { gone, ships, unarmed }. `gone` is 'fleet' where the race has no such fleet, 'ship' where `shipId` is not one of its ships, else null.
// `ships` are those with a weapon and those whose weapons are not known, each { shipId, name, classId, className, counts, causes, cautions, unresolved, groups, holds, shortages, stale, known, carrierMissing }. `known` is false where the save holds no component of the ship. `counts` are the weapons in each state, the same as in the groups. `unresolved` counts the components not in the save that may be weapons and are in no group (`resolved`). `causes` are by `causesOf` and `cautions` by `cautionsOf`. `shortages` are missiles with more ready launchers than are aboard: { missileId, name, readyLaunchers, aboard }. `stale` counts assignments of weapons that are damaged or not aboard. `unarmed` names the ships without a weapon.
export const fleetChecklist = (loaded, { shipId = null } = {}) => {
  if (!loaded) return { gone: 'fleet', revision: null, ships: [], unarmed: [] }
  const all = fleetReadiness(loaded)
  const listed = shipId === null ? all : all.filter((ship) => ship.shipId === shipId)

  if (shipId !== null && !listed.length) return { gone: 'ship', revision: loaded.revision || null, ships: [], unarmed: [] }
  const missiles = new Map(loaded.missiles.map((missile) => [missile.MissileID, missile]))
  const rowOf = new Map(loaded.ships.map((row) => [row.ShipID, row]))
  const bare = ({ weapons, partsKnown }) => partsKnown && !weapons.length

  return {
    gone: null,
    revision: loaded.revision || null,
    unarmed: listed.filter(bare).map(({ name }) => name),
    ships: listed.filter((ship) => !bare(ship)).map((ship) => {
      const { shipId: id, name, classId, className, holds, stock, stale, parts, carrierMissing } = ship
      const { weapons, unresolved, unresolvedDamaged } = resolved(ship, loaded.assignments)
      const shortages = stock.filter(({ readyLaunchers, aboard: left }) => readyLaunchers > left).map((row) => ({ ...row, name: missiles.get(row.missileId).Name }))
      const aboard = new Map(loaded.stock.filter(({ ShipID }) => ShipID === id).map(({ MissileID, Amount }) => [MissileID, Amount]))

      return {
        shipId: id,
        name,
        classId,
        className,
        known: parts.length > 0,
        carrierMissing,
        stale,
        counts: STATE_ORDER.map((state) => ({ state, count: weapons.filter((weapon) => weapon.state === state).length })).filter(({ count }) => count),
        causes: causesOf(weapons),
        cautions: cautionsOf(weapons, shortages),
        unresolved,
        unresolvedDamaged,
        groups: groupsOf(weapons, missiles, aboard),
        holds: holdsOf(holds, rowOf.get(id), weapons),
        shortages,
      }
    }),
  }
}
