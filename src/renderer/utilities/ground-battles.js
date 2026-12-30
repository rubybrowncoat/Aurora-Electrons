// The ground battles one race's game log reports: its ground combat messages classed, grouped into battle windows by place and time, and totalled, with how far the log covers each window. The game stores no battle, so a window is worked out from the messages alone, and every figure is a sum of what those messages say.
//
// - Rows. The messages come from an event-archive record (utilities/event-archive.js): the race's archive on the branch with the open save's log merged in (in memory, never written). Identical messages are separate events, so a group counts as many times as it occurred. A game-master-only message is left out before anything is counted.
// - Class. The game writes boarding actions with the same event types as ground combat, so every message is classed first. A message whose own text or type gives the class is marker-certain; a loss or formation message (301, 303, 307, 308) carries no marker and takes the class only from a marked message of the same increment and system that names the same body or ship. Coordinates never decide. A message whose class cannot be told stays apart, with the reason, and is in no total.
// - Names. Names are free text typed by the player, so a text is read in every way the game could have written it, and gives a name only where one reading exists.
// - Quantities. The counters that end a report are certain. A list of several classes ("9x Infantry  1x Decoy") can be read in more than one way, because a class name may hold the separator, so its total is the set of its possible values and never one picked value.
// - Battles. The increments of one body name in one system, split where the pause between two of them exceeds the game's ground combat period and after a message that ends the fight. The body name is what the messages give, never proof that it is one body. Increments that name no body join the battle around them where only one can be meant; otherwise they form a window whose body is unknown.
// - Coverage. `windowState` says how far the record observed a window. A window is also partial where the record does not reach one period past either end, since the round before or after it would not have been seen. Nothing here ever says that a window is complete or that no loss occurred.

import { EVENT_FIELDS, coverageOf, endOf, gapsOf, openRecord, readRaceEvents, windowState } from './event-archive'
import { headStretchesOf, raceRecord } from './log-record'

const [TIME, TYPE, TEXT, SYSTEM, , X, Y] = EVENT_FIELDS.map((_field, index) => index)
const COPIES = EVENT_FIELDS.length

// The game's own default for the time between two ground combat rounds, in seconds (`FCT_Game.MinGroundCombatPeriod`).
export const DEFAULT_PERIOD = 28800

// The event types read, with the name each message goes by in the panel.
export const TYPE_NAMES = Object.freeze({
  75: 'Ground combat outcome',
  220: 'Boarding combat',
  299: 'Breakthrough',
  300: 'Attack summary',
  301: 'Element losses',
  302: 'Attacks by target class',
  303: 'Losses summary',
  304: 'Element attack report',
  305: 'Ship attack report',
  306: 'Attacks by class pair',
  307: 'Formation attack summary',
  308: 'Formation losses',
  309: 'Orbital support by target class',
  314: 'Hostile force estimate',
  330: 'Orbital support summary',
})

export const GROUND_TYPES = Object.freeze(Object.keys(TYPE_NAMES).map(Number))

// The names by event type, and messages as rows, for the list of the log's messages (components/log/LogMessages.vue): each marked where it is in no total or its battle rests on a name.
export const TYPE_LABELS = new Map(GROUND_TYPES.map((type) => [type, TYPE_NAMES[type]]))
export const messageRows = (rows) => Object.freeze(rows.map((row) => ({ type: row.type, text: row.text, copies: row.copies, time: row.time, increment: row.increment[0], chips: row.cause ? ['In no total'] : row.tier === 'name' ? ['Linked by name'] : [] })))

// The types that carry no marker of their class, and the ones whose rows span a combat round (a round was fought in their increment).
const LINKED = new Set([301, 303, 307, 308])
const ROUND = new Set([300, 302, 304, 306, 314])
// The types that report a loss of the race's own.
const LOSSES = new Set([301, 303, 308])
// The marked types that make an increment part of a battle.
const BEARING = new Set([75, 300, 302, 304, 305, 306, 314])

// Why a message is in no total.
export const APART_TEXT = Object.freeze({
  unnamed: 'No attack report of the same increment names the same place, so the messages cannot be tied to a battle',
  open: 'The increment is the oldest of an observed span, so a message that would settle the class may have been dropped',
  readings: 'The message can be read in more than one way',
  unread: 'The message does not have a form the game writes',
  mixed: 'Ground combat and boarding messages, or none that is certain, carry the same name',
  unplaced: 'The message names no system',
  orbital: 'The ship reports of the increment name no single system for the orbital support message',
  lone: 'The increment holds no attack report, hostile force estimate or outcome that the message could belong to',
})

// Why a window is partial, in the order the panel lists them.
export const PARTIAL_TEXT = Object.freeze({
  start: 'The log does not reach back a full combat round before the first report, so the fighting may have begun earlier',
  gap: 'A stretch of the battle was not observed',
  failure: 'A read of the log failed during the battle',
  cut: 'The event archive no longer holds the oldest events, and the battle starts where they were cut',
  head: 'The first increment of an observed span lies in the battle, and the save may have dropped some of its messages',
  end: 'The log does not reach a full combat round past the last report, so the fighting may have gone on',
  identity: 'Summaries of the same rounds do not add up to one another, so messages are missing or were left out',
})

// Why an increment shows no number of rounds.
export const ROUNDS_TEXT = Object.freeze({
  open: 'the increment is the oldest of an observed span',
  places: 'the messages of the increment lie at more than one place',
  none: 'the increment holds no hostile force estimate, which the game writes once a round',
})

// ---- Texts ---------------------------------------------------------------------------------------------------------

const REPORT = ' Attack Report vs '
const PAIR = ' Attack Report for '
const KEY = '): Attack Report vs '
const TAIL = / {3}Shots (\d+) {3}Hits (\d+) {3}Armour Penetrated (\d+) {3}Destroyed (\d+)$/
const LOSS_KEY = /\): {4}(?:Hits Taken|Armour Penetrated|Units Lost) \d/g
const LOSS_BLOCK = /\): (?: {3}Hits Taken (\d+))?(?: {3}Armour Penetrated (\d+))? {3}Units Lost (\d+) {3}(?:Remaining Units (\d+)|All units in this formation element have been lost\.( All units in the parent formation have been lost\.)?)(?: {3}Morale changed from \S+ to \S+)?$/
const CAPTURED = ' has been boarded and captured by '
const CAPTURED_BY_US = 'Our forces have successfully boarded and captured the alien ships '
const HOSTILE = 'Enemy forces on '
const OUTCOMES = [
  { tail: ' have been defeated and the population has been liberated.', text: 'Population liberated' },
  { tail: ' have been defeated and the colony has been liberated.', text: 'Colony liberated' },
  { tail: ' have been defeated and the enemy population has surrendered.', text: 'Enemy population surrendered' },
  { tail: ' have been defeated and the enemy colony has been occupied.', text: 'Enemy colony occupied' },
]
const ABANDONED = ' have been defeated. Our forces did not find any installations or useful materials.'
const FORCES_ON = ' forces on '
const REFUSED = / have been defeated but the population refuses to surrender\. Current occupation strength is [^ ]+\. Required strength to force surrender is [^ ]+$/g

// Adds an item to the list a map keeps under a key.
const addTo = (map, key, item) => {
  if (map.has(key)) {
    map.get(key).push(item)
  } else {
    map.set(key, [item])
  }
}

const every = (text, part) => {
  const places = []

  for (let at = text.indexOf(part); at >= 0; at = text.indexOf(part, at + 1)) {
    places.push(at)
  }

  return places
}

// The four counters that end an attack report and where they start, or null when the text does not end in them. The last ` Shots ` is the only one that can start them, as they hold nothing but digits.
const counters = (text) => {
  const at = text.lastIndexOf('   Shots ')
  const match = at < 0 ? null : TAIL.exec(text.slice(at))

  return match ? { at, shots: Number(match[1]), hits: Number(match[2]), penetrated: Number(match[3]), destroyed: Number(match[4]) } : null
}

// The readings of an element text `<formation> <class> (<name>)<delimiter>`: { names, open } with the distinct names it can carry and the last place its context can open. The formation and the class are joined by one space, so a context needs a space before it.
const elementReadings = (text, ends) => {
  const names = new Set()
  let open = -1

  if (ends.length) {
    every(text, ' (').filter((at) => text.lastIndexOf(' ', at - 1) >= 0 && at > 0).forEach((at) => ends.filter((end) => end >= at + 2).forEach((end) => {
      names.add(text.slice(at + 2, end))
      open = Math.max(open, at)
    }))
  }

  return { names: [...names], open }
}

// Whether an element text can start with the formation name `formation`: the name, a space, and the class before the context.
const startsFormation = (row, formation) => row.open > formation.length && row.text.startsWith(`${formation} `)

// The places an entry (`<count>x <class>`) can start: a count above 0 after two spaces, as { at, count }.
const entriesOf = (text) => {
  const entries = []
  const pattern = / {2}([1-9]\d*)x /g

  for (let match = pattern.exec(text); match; match = pattern.exec(text)) {
    entries.push({ at: match.index, count: Number(match[1]) })
    pattern.lastIndex = match.index + 1
  }

  return entries
}

// The head of each list text and what parts the name from the first entry; `empty` where the game writes the list with no entry.
const LISTS = {
  300: [{ head: 'Ground Attack Summary for ', part: ':', marker: 'ground' }, { head: 'Boarding Combat Summary for ', part: ':', marker: 'boarding' }],
  303: [{ head: 'Losses Suffered on ', part: ': ' }],
  307: [{ head: 'Attack Summary for ', part: ':', empty: true }],
  308: [{ head: 'Losses Summary for ', part: ':', empty: true }],
  330: [{ head: 'Orbital Support Summary', part: ':', empty: true }],
}

const listShape = (type, text) => LISTS[type].find((shape) => text.startsWith(shape.head)) || null

// The names a list text can carry: one for each place its first entry can follow.
const listNames = (type, text) => {
  const shape = listShape(type, text)

  if (!shape) {
    return []
  }

  const names = new Set(entriesOf(text).map(({ at }) => at - shape.part.length).filter((at) => at >= shape.head.length && text.startsWith(shape.part, at)).map((at) => text.slice(shape.head.length, at)))

  if (shape.empty && text.length >= shape.head.length + 3 && text.endsWith(':  ')) {
    names.add(text.slice(shape.head.length, -3))
  }

  return [...names]
}

// The totals a list text can stand for, ascending, or null when it is no list the game writes. The game lists the largest count first, so a reading is any choice of the entries whose counts never rise.
export const listTotals = (type, text) => {
  const shape = listShape(type, text)

  if (!shape) {
    return null
  }

  const entries = entriesOf(text)
  const from = entries.map(() => null)
  const totals = new Set()

  for (let index = entries.length - 1; index >= 0; index--) {
    const { count } = entries[index]

    from[index] = new Set([count])

    for (let next = index + 1; next < entries.length; next++) {
      if (entries[next].count <= count) {
        from[next].forEach((total) => from[index].add(count + total))
      }
    }
  }

  entries.forEach(({ at }, index) => {
    if (at - shape.part.length >= shape.head.length && text.startsWith(shape.part, at - shape.part.length)) {
      from[index].forEach((total) => totals.add(total))
    }
  })

  if (shape.empty && (text === `${shape.head}${shape.part}` || text.endsWith(':  '))) {
    totals.add(0)
  }

  return totals.size ? [...totals].sort((a, b) => a - b) : null
}

// The outcome message (75): { names, closes, text } with `closes` false for a population that refuses to surrender, since the occupation goes on.
const outcomeOf = (text) => {
  const fixed = text.startsWith(HOSTILE) ? OUTCOMES.find(({ tail }) => text.endsWith(tail) && text.length >= HOSTILE.length + tail.length) : null

  if (fixed) {
    return { names: [text.slice(HOSTILE.length, -fixed.tail.length)], closes: true, text: fixed.text }
  }

  if (text.endsWith(ABANDONED)) {
    return { names: [...new Set(every(text, FORCES_ON).filter((at) => at + FORCES_ON.length <= text.length - ABANDONED.length).map((at) => text.slice(at + FORCES_ON.length, -ABANDONED.length)))], closes: true, text: 'Defending forces defeated, nothing useful found' }
  }

  const refusals = text.startsWith(HOSTILE) ? [...text.matchAll(REFUSED)] : []

  return { names: refusals.map((match) => text.slice(HOSTILE.length, match.index)), closes: false, text: refusals.length ? 'Population refuses to surrender' : 'Outcome not readable' }
}

// ---- Classing ------------------------------------------------------------------------------------------------------

// One message as read: its class by its own text (`marker`: 'ground', 'boarding', 'both', 'neither', or null for a type with no marker), the names it can carry, and the number that goes into a headline (`value`).
const readRow = (group, increment) => {
  const type = group[TYPE]
  const text = group[TEXT] || ''
  const row = { type, text, increment, time: group[TIME], system: group[SYSTEM] || 0, x: group[X], y: group[Y], copies: group[COPIES], marker: 'ground', names: [], shapes: 1, open: -1, value: null, report: null, state: null, tier: null, cause: null }

  if (type === 304 || type === 220) {
    row.report = counters(text)
    row.marker = type === 304 ? 'ground' : 'boarding'

    const { names, open } = row.report ? elementReadings(text, every(text, KEY).filter((at) => at + KEY.length <= row.report.at)) : { names: [], open: -1 }

    row.names = names
    row.open = open
    row.value = row.report ? row.report.destroyed : null
    row.shapes = Number(open >= 0) + (type === 220 ? Number(text.includes(CAPTURED)) + Number(text.startsWith(CAPTURED_BY_US)) : 0)
  } else if (type === 302 || type === 306) {
    const mark = type === 302 ? REPORT : PAIR
    // The rest of a class pair's text, past its marker, holds the ` vs ` between the two classes.
    const whole = (at) => row.report && at <= row.report.at && (type === 302 || text.slice(at, row.report.at).includes(' vs '))

    row.report = counters(text)

    const ground = text.startsWith(mark.slice(1)) && whole(mark.length - 1)

    row.names = every(text, mark).filter((at) => whole(at + mark.length)).map((at) => text.slice(0, at))
    row.marker = row.names.length ? (ground ? 'both' : 'boarding') : ground ? 'ground' : 'neither'
    row.value = row.report ? row.report.destroyed : null
  } else if (type === 305 || type === 309) {
    row.report = counters(text)
    row.value = row.report ? row.report.destroyed : null
  } else if (type === 300) {
    const shape = listShape(type, text)

    row.names = listNames(type, text)
    row.marker = shape && row.names.length ? shape.marker : 'neither'
  } else if (type === 301) {
    const loss = LOSS_BLOCK.exec(text.slice(Math.max(0, text.lastIndexOf('):'))))
    const { names, open } = elementReadings(text, [...text.matchAll(LOSS_KEY)].map((match) => match.index))

    row.marker = null
    row.names = names
    row.open = open
    row.value = loss ? Number(loss[3]) : null
    row.wiped = Boolean(loss && loss[5])
  } else if (LINKED.has(type)) {
    row.marker = null
    row.names = listNames(type, text)
  } else if (type === 75) {
    row.outcome = outcomeOf(text)
    row.names = row.outcome.names
  }

  return row
}

const settle = (row, state, cause = null) => {
  row.state = state
  row.cause = cause
  row.tier = state === 'ground' || state === 'boarding' ? (row.marker ? 'marker' : 'name') : null
}

// Classes the messages of one increment in one system (a round, the finest the log tells apart). `open` is whether the increment is the oldest of an observed span, where a carrier may have been dropped and a class that rests on a name is not certified.
const classRound = (rows, open) => {
  // Every name a marked message carries, by the classes that carry it for certain and by those that may.
  const sure = { ground: new Set(), boarding: new Set() }
  const possible = { ground: new Set(), boarding: new Set() }

  rows.forEach((row) => {
    if (!row.marker) {
      return
    }

    const carried = row.marker === 'both' ? 'boarding' : row.marker

    if (row.marker === 'neither' || row.marker === 'both') {
      settle(row, 'ambiguous', row.marker === 'neither' ? 'unread' : 'readings')
    } else {
      settle(row, row.marker)
    }

    if (carried !== 'neither' && row.type !== 75) {
      row.names.forEach((name) => possible[carried].add(name))

      if (row.marker !== 'both' && row.names.length === 1 && row.shapes === 1) {
        sure[carried].add(row.names[0])
      }
    }
  })

  // The class a name alone gives: { state, cause }.
  const linked = (row) => {
    if (row.names.length !== 1) {
      return ['ambiguous', row.names.length ? 'readings' : 'unread']
    }

    const [name] = row.names
    const [ground, boarding] = [possible.ground.has(name), possible.boarding.has(name)]

    if (!name || (!ground && !boarding)) {
      return ['none', 'unnamed']
    }

    return ground !== boarding && sure[ground ? 'ground' : 'boarding'].has(name) ? [ground ? 'ground' : 'boarding', null] : ['ambiguous', 'mixed']
  }
  const certified = ([state, cause]) => (open && (state === 'ground' || state === 'boarding') ? ['ambiguous', 'open'] : [state, cause])
  const losses = rows.filter((row) => row.type === 301)
  const attacks = rows.filter((row) => row.type === 304 || row.type === 220)

  rows.forEach((row) => {
    if (row.type === 301 || row.type === 303) {
      settle(row, ...certified(linked(row)))
    }
  })

  // A formation's message takes the class of every element message that can be of that formation, and only when they agree.
  const formations = new Map()

  rows.forEach((row) => {
    if (row.type !== 307 && row.type !== 308) {
      return
    }

    if (row.names.length !== 1) {
      settle(row, 'ambiguous', row.names.length ? 'readings' : 'unread')
      return
    }

    const key = `${row.type}|${row.names[0]}`

    if (!formations.has(key)) {
      const candidates = (row.type === 308 ? losses : attacks).filter((other) => startsFormation(other, row.names[0]))
      const states = new Set(candidates.map((other) => (other.shapes > 1 ? 'ambiguous' : other.state)))
      const [state] = states

      formations.set(key, states.size === 1 && state !== 'ambiguous' ? [state, state === 'none' ? 'unnamed' : null] : ['ambiguous', open ? 'open' : 'mixed'])
    }

    settle(row, ...certified(formations.get(key)))
  })
}

// ---- Possible totals -----------------------------------------------------------------------------------------------

// A set of whole numbers as its least member and a mask of the distances from it, so the sums of thousands of lists stay exact and cheap.
const ZERO = Object.freeze({ low: 0, mask: 1n })

const plus = (set, totals, copies) => {
  let { low, mask } = set

  for (let copy = 0; copy < copies; copy++) {
    const base = mask

    mask = totals.length === 1 ? base : totals.reduce((sum, total) => sum | (base << BigInt(total - totals[0])), 0n)
    low += totals[0]
  }

  return { low, mask }
}

const highOf = ({ low, mask }) => low + mask.toString(2).length - 1

const holds = (set, value) => value >= set.low && ((set.mask >> BigInt(value - set.low)) & 1n) === 1n

// How a set of possible totals agrees with a certain one: 'equal', 'unequal', 'possible' (one of its values is the total) or 'impossible' (none is, so the messages certainly differ).
const agreement = (set, value) => (set.mask === 1n ? (set.low === value ? 'equal' : 'unequal') : holds(set, value) ? 'possible' : 'impossible')

const isBroken = (relation) => relation === 'unequal' || relation === 'impossible'

export const AGREEMENT_TEXT = Object.freeze({ equal: 'Agrees', possible: 'Can agree', unequal: 'Differs', impossible: 'Cannot agree', absent: 'No message' })

// ---- Totals --------------------------------------------------------------------------------------------------------

const sumOf = (rows, field = 'value') => rows.reduce((sum, row) => sum + row[field] * row.copies, 0)
const countOf = (rows) => rows.reduce((sum, row) => sum + row.copies, 0)

const ofTypes = (rows) => {
  const byType = new Map()

  rows.forEach((row) => addTo(byType, row.type, row))

  return (type) => byType.get(type) || []
}

// A figure over the counters of one type: null where no such message was logged, which is not the same as messages that say 0.
const figure = (rows) => {
  const read = rows.filter((row) => row.value !== null)

  return read.length ? sumOf(read) : null
}

// The largest of some figures, null where there is none.
const most = (figures) => figures.reduce((largest, value) => (value !== null && (largest === null || value > largest) ? value : largest), null)

// The three figures of one increment, shown side by side. They are never added to or taken from one another: `lost` is the race's own loss, joined to the battle by name, and the two credits are what the race's messages claim, each from its own chain of reports. The reports of a chain count the same units by class, by element and by class pair, so where a save dropped some of them the largest count is the one that lost least.
const headlines = (type) => ({ lost: figure(type(301)), ground: most([302, 304, 306].map((number) => figure(type(number)))), orbital: most([305, 309].map((number) => figure(type(number)))) })

// The figures of a battle: those of its increments added up, each kind by itself.
const totalled = (rounds) => Object.fromEntries(['lost', 'ground', 'orbital'].map((id) => [id, rounds.reduce((sum, round) => (round[id] === null ? sum : (sum || 0) + round[id]), null)]))

// The other messages that total the same units, against the figure shown: { id, type, value | low and high, relation }. Null values stand for a chain with no message.
const checksOf = (type, figures) => {
  const counted = (id, number) => {
    const rows = type(number)
    const total = figures[id]

    return { id, type: number, low: rows.length ? sumOf(rows) : null, high: rows.length ? sumOf(rows) : null, relation: rows.length ? (sumOf(rows) === total ? 'equal' : 'unequal') : total ? 'unequal' : 'absent' }
  }
  const listed = (id, number) => {
    const rows = type(number)
    const total = figures[id] || 0

    if (!rows.length) {
      return { id, type: number, low: null, high: null, relation: total ? 'unequal' : 'absent' }
    }

    const set = rows.reduce((sum, row) => plus(sum, listTotals(number, row.text) || [0], row.copies), ZERO)

    return { id, type: number, low: set.low, high: highOf(set), relation: agreement(set, total) }
  }

  return [
    ...(figures.lost === null && !type(303).length ? [] : [listed('lost', 303)]),
    ...(figures.ground === null && !type(300).length ? [] : [counted('ground', 302), counted('ground', 304), counted('ground', 306), listed('ground', 300), listed('ground', 307)]),
    ...(figures.orbital === null && !type(309).length && !type(330).length ? [] : [counted('orbital', 305), counted('orbital', 309), listed('orbital', 330)]),
  ]
}

// ---- Grouping ------------------------------------------------------------------------------------------------------

const pairOf = (row) => `${row.x}|${row.y}`

// One increment of one system that holds a marked ground message: its messages, the one body name they give (or none), and what stops it from being read.
const roundOf = (increment, system, rows, open) => {
  const ground = rows.filter((row) => row.state === 'ground')
  const naming = ground.filter((row) => row.type === 300 || row.type === 75)
  const names = new Set(naming.flatMap((row) => row.names))
  const placed = ground.filter((row) => row.tier === 'marker' && BEARING.has(row.type) && row.type !== 305)
  const places = new Set(placed.map(pairOf))
  const unread = naming.some((row) => row.names.length !== 1 || !row.names[0])
  const collisions = [...names].filter((name) => new Set(naming.filter((row) => row.names.includes(name)).map(pairOf)).size > 1)

  return {
    id: increment[0],
    start: increment[1],
    end: endOf(increment),
    system,
    rows: ground,
    apart: rows.filter((row) => row.state !== 'ground' && row.state !== 'boarding'),
    open,
    places: places.size,
    name: names.size === 1 && !unread && places.size <= 1 ? [...names][0] : null,
    barrier: names.size > 1 || unread || places.size > 1,
    collisions,
    closes: new Set(naming.filter((row) => row.type === 75 && row.outcome.closes && row.names.length === 1).map((row) => row.names[0])),
    fought: ground.some((row) => ROUND.has(row.type)),
    inferred: false,
  }
}

// Parts a list in order wherever `parted(before, after)` holds.
const split = (list, parted) => list.reduce((parts, item) => {
  const last = parts[parts.length - 1]

  if (last && !parted(last[last.length - 1], item)) {
    last.push(item)
  } else {
    parts.push([item])
  }

  return parts
}, [])

// The windows of one system: [{ name, identity, rounds }]. `identity` is 'single' (one increment names the body), 'name' (several increments share a name, which does not prove one body), 'collision' (the name was at two places at once, so it stands for no body) or 'unknown'.
const windowsOf = (rounds, period) => {
  const idle = (before, after) => after.start - before.end > period
  const collided = new Set(rounds.flatMap((round) => round.collisions))
  const windows = []

  split(rounds, idle).forEach((run) => {
    const isNamed = (round) => round && round.name !== null && !collided.has(round.name)
    const isUnnamed = (round) => round.name === null && !round.barrier
    const members = new Map()
    const left = []
    // The nearest increment on either side of each that names a body or stops one from being read.
    const earlier = []
    const later = []

    run.reduce((last, round, index) => {
      earlier[index] = last

      return isUnnamed(round) ? last : round
    }, null)
    run.reduceRight((next, round, index) => {
      later[index] = next

      return isUnnamed(round) ? next : round
    }, null)

    run.forEach((round, index) => {
      let name = isNamed(round) ? round.name : null

      if (isUnnamed(round)) {
        const [before, after] = [earlier[index], later[index]]
        const carries = isNamed(before) && !before.closes.has(before.name)

        if (before && after) {
          name = carries && isNamed(after) && after.name === before.name ? before.name : null
        } else if (before) {
          name = carries ? before.name : null
        } else if (after) {
          name = isNamed(after) && !after.closes.has(after.name) ? after.name : null
        }

        round.inferred = name !== null
      }

      if (name === null) {
        left.push(round)
      } else {
        addTo(members, name, round)
      }
    })

    members.forEach((own, name) => {
      const closings = run.filter((round) => round.closes.has(name))

      split(own, (before, after) => idle(before, after) || closings.some((round) => round.id >= before.id && round.id < after.id)).forEach((part) => windows.push({ name, identity: part.length > 1 ? 'name' : 'single', rounds: part }))
    })
    split(left, (before, after) => idle(before, after) || collided.has(before.name) !== collided.has(after.name)).forEach((part) => windows.push({ name: null, identity: collided.has(part[0].name) ? 'collision' : 'unknown', rounds: part }))
  })

  return windows
}

// ---- Coverage ------------------------------------------------------------------------------------------------------

// How far the record covers a battle: `windowState` of the time its increments span, made partial as well where the record does not reach one period past an end (the round next to it would have gone unseen; a battle with a logged end needs nothing after it), or where its summaries disagree. The reasons are keys of PARTIAL_TEXT.
const coverageOfBattle = (record, from, to, { period, stretches, ended, broken }) => {
  const own = windowState(record, from, to, stretches)
  // An increment exactly one period away still belongs to the battle (`windowsOf`), so the record has to reach a second further than that.
  const earlier = Math.max(0, from - period - 1)
  const before = earlier < from ? coverageOf(record, earlier, from, stretches) : null
  const after = ended ? null : coverageOf(record, to, to + period + 1, stretches)
  const reasons = {
    start: before && before.state !== 'observed' && before.cut === null,
    gap: own.gaps.length > 0,
    failure: own.failures.length > 0,
    cut: own.cut !== null || (before && before.cut !== null),
    head: own.openStretches.length > 0,
    end: after && after.state !== 'observed',
    identity: broken,
  }
  const named = Object.keys(PARTIAL_TEXT).filter((reason) => reasons[reason])

  return { ...own, state: own.state === 'observed' && named.length ? 'partial' : own.state, reasons: named }
}

// ---- Battles -------------------------------------------------------------------------------------------------------

// The number of combat rounds an increment holds: one estimate of the hostile force is written each round, so their count is the number of rounds where the increment is not the oldest of an observed span and lies at one place. `count` is null with a `reason` (a key of ROUNDS_TEXT) otherwise, and both are null for an increment with no round (orbital support or an outcome alone).
const roundCount = (round) => {
  if (!round.fought) {
    return { count: null, reason: null }
  }

  const estimates = countOf(round.rows.filter((row) => row.type === 314))
  const reason = round.open ? 'open' : round.places > 1 ? 'places' : estimates ? null : 'none'

  return { count: reason ? null : estimates, reason }
}

const outcomesOf = (rounds) => rounds.flatMap((round) => round.rows.filter((row) => row.type === 75).map((row) => ({ time: row.time, increment: round.id, text: row.outcome.text, message: row.text, closes: row.outcome.closes, copies: row.copies })))

const targetOf = (row) => (row.report && row.type === 302 ? row.text.slice(REPORT.length - 1, row.report.at) : row.report && row.type === 309 ? row.text.slice('Orbital Support Report vs '.length, row.report.at) : null)

const APART_ORDER = Object.keys(APART_TEXT)

// Messages in no total that stand beside a battle: { messages, losses, lost, reasons, rows }, `losses` how many of them report a loss, `lost` the units their element messages report (null without one) and `reasons` keys of APART_TEXT. Null for none.
const asideOf = (rows) => {
  const causes = new Set(rows.map((row) => row.cause))

  rows.sort((a, b) => b.increment[0] - a.increment[0])

  return rows.length ? Object.freeze({ messages: countOf(rows), losses: countOf(rows.filter((row) => LOSSES.has(row.type))), lost: figure(rows.filter((row) => row.type === 301)), reasons: APART_ORDER.filter((cause) => causes.has(cause)), rows: Object.freeze(rows) }) : null
}

// The battles with what is in no total beside each: `aside` the other messages of its own increments and the loss messages of its system in it or no further than one period from it, `shared` those of the loss messages that are as near to another battle of the system, whichever battle their increment is part of; they are tied to none.
const withAsides = (battles, apart, period) => {
  const asides = new Map(battles.map((battle) => [battle, { own: battle.left.filter((row) => !LOSSES.has(row.type)), shared: [] }]))
  const bySystem = new Map()

  battles.forEach((battle) => addTo(bySystem, battle.system, battle))
  apart.filter((row) => LOSSES.has(row.type)).forEach((row) => {
    const near = (bySystem.get(row.system) || []).filter((battle) => row.increment[1] - battle.to <= period && battle.from - endOf(row.increment) <= period)

    near.forEach((battle) => asides.get(battle)[near.length > 1 ? 'shared' : 'own'].push(row))
  })

  return battles.map((battle) => Object.freeze({ ...battle, aside: asideOf(asides.get(battle).own), shared: asideOf(asides.get(battle).shared) }))
}

const battleOf = (window, system, context) => {
  const rounds = window.rounds.map((round) => ({ id: round.id, start: round.start, end: round.end, inferred: round.inferred, open: round.open, ...headlines(ofTypes(round.rows)), rounds: roundCount(round), messages: countOf(round.rows), apart: countOf(round.apart) }))
  const rows = window.rounds.flatMap((round) => round.rows)
  const type = ofTypes(rows)
  const figures = totalled(rounds)
  const checks = checksOf(type, figures)
  const [from, to] = [rounds[0].start, rounds[rounds.length - 1].end]
  const outcomes = outcomesOf(window.rounds)
  const known = rounds.filter((round) => round.rounds.count !== null)
  const ended = window.name !== null && window.rounds[window.rounds.length - 1].closes.has(window.name)
  const fought = window.rounds.some((round) => round.fought)
  const left = window.rounds.flatMap((round) => round.apart)

  return {
    key: `${system}|${rounds[0].id}|${window.name === null ? '' : window.name}`,
    kind: fought ? 'battle' : type(305).length ? 'orbital' : 'outcome',
    name: window.name,
    identity: window.identity,
    system,
    from,
    to,
    ended,
    figures,
    checks,
    increments: Object.freeze(rounds),
    inferred: rounds.filter((round) => round.inferred).length,
    rounds: known.length ? known.reduce((sum, round) => sum + round.rounds.count, 0) : null,
    unseenRounds: rounds.filter((round) => round.rounds.reason !== null).length,
    outcomes,
    messages: countOf(rows),
    // The enemy unit classes fired on, under the names the race's own messages use.
    targets: [...new Set([...type(302), ...type(309)].map(targetOf).filter((name) => name !== null))],
    coverage: coverageOfBattle(context.record, from, to, { ...context, ended, broken: checks.some((check) => isBroken(check.relation)) }),
    rows: Object.freeze(rows),
    left: Object.freeze(left),
  }
}

// ---- Reading a record ----------------------------------------------------------------------------------------------

// The messages in no total, by the reason: [{ cause, messages, types: [{ type, count }], lost, from, to, rows }], `lost` the units their element messages report lost (null without one).
const apartGroups = (rows) => APART_ORDER.map((cause) => {
  const own = rows.filter((row) => row.cause === cause)

  if (!own.length) {
    return null
  }

  const type = ofTypes(own)
  const times = own.map((row) => row.time)

  return Object.freeze({ cause, messages: countOf(own), types: GROUND_TYPES.filter((number) => type(number).length).map((number) => ({ type: number, count: countOf(type(number)) })), lost: figure(type(301)), from: times.reduce((a, b) => Math.min(a, b)), to: times.reduce((a, b) => Math.max(a, b)), rows: Object.freeze(own) })
}).filter(Boolean)

// Everything a race's record (utilities/log-record.js `raceRecord` of GROUND_TYPES) says of ground combat: { battles, apart, boarding, messages, horizon }, the newest battle first. `apart` are the messages in no total by reason, `boarding` how many messages belong to boarding actions, `horizon` what was observed at all ({ from, to, gaps, failures, cut }, or null without a record that observed anything). `pause` is awaited between increments, so a page stays responsive over a long log.
export const readGroundBattles = async (record, { period = DEFAULT_PERIOD, pause = null } = {}) => {
  const stretches = headStretchesOf(record)
  const isOpen = (increment) => stretches.some((stretch) => stretch.from < endOf(increment) && stretch.to > increment[1])
  const systems = new Map()
  const apart = []
  let boarding = 0
  let messages = 0

  for (const increment of record ? record.increments : []) {
    if (!increment[3].length) {
      continue
    }

    if (pause) {
      await pause()
    }

    const open = isOpen(increment)
    const placed = new Map()
    const support = []

    increment[3].forEach((group) => {
      const row = readRow(group, increment)

      messages += row.copies

      if (row.type === 309 || row.type === 330) {
        support.push(row)
      } else if (row.system > 0) {
        addTo(placed, row.system, row)
      } else {
        settle(row, 'unplaced', 'unplaced')
        apart.push(row)
      }
    })

    placed.forEach((rows) => classRound(rows, open))

    // Orbital support totals carry no place: the ship reports of the same increment give it when they name one system.
    const [place, ...others] = [...placed].filter(([, rows]) => rows.some((row) => row.type === 305)).map(([system]) => system)

    support.forEach((row) => {
      if (place === undefined || others.length) {
        settle(row, 'unplaced', 'orbital')
        apart.push(row)
      } else {
        settle(row, 'ground')
        placed.get(place).push(row)
      }
    })

    placed.forEach((rows, system) => {
      const bears = rows.some((row) => row.state === 'ground' && BEARING.has(row.type))

      if (!bears) {
        rows.filter((row) => row.state === 'ground').forEach((row) => settle(row, 'none', 'lone'))
      }

      boarding += countOf(rows.filter((row) => row.state === 'boarding'))
      apart.push(...rows.filter((row) => row.state === 'none' || row.state === 'ambiguous'))

      if (bears) {
        addTo(systems, system, roundOf(increment, system, rows, open))
      }
    })
  }

  const context = { record, period, stretches }
  const battles = []

  for (const [system, rounds] of systems) {
    for (const window of windowsOf(rounds, period)) {
      if (pause) {
        await pause()
      }

      battles.push(battleOf(window, system, context))
    }
  }

  const spans = record ? record.spans : []

  return Object.freeze({
    battles: Object.freeze(withAsides(battles, apart, period).sort((a, b) => b.to - a.to || b.from - a.from || (a.key < b.key ? -1 : 1))),
    apart: Object.freeze(apartGroups(apart)),
    boarding,
    messages,
    horizon: spans.length ? Object.freeze({ from: spans[0][0], to: spans[spans.length - 1][1], gaps: gapsOf(record).slice(1), failures: record.failures || [], cut: Number.isFinite(record.cut) ? record.cut : null }) : null,
  })
}

// ---- One battle in full --------------------------------------------------------------------------------------------

const COUNTERS = ['shots', 'hits', 'penetrated', 'destroyed']

const reportSum = (rows) => {
  const read = rows.filter((row) => row.report)

  return read.length ? Object.fromEntries([['messages', countOf(read)], ...COUNTERS.map((name) => [name, read.reduce((sum, row) => sum + row.report[name] * row.copies, 0)])]) : null
}

const byName = (rows, nameOf) => {
  const named = new Map()

  rows.forEach((row) => {
    const name = nameOf(row)

    if (name !== null) {
      addTo(named, name, row)
    }
  })

  return named
}

// The attacking class of a class pair, or null when a class name holds the ` vs ` that parts the two.
const attackerOf = (row) => {
  const pair = row.report ? row.text.slice(PAIR.length - 1, row.report.at).split(' vs ') : []

  return pair.length === 2 ? pair[0] : null
}

// The alien race the enemy classes of a battle point at by their names: { name, matched, classes }, `matched` of the `classes` reported being classes the race knows, or null. `aliens` is Map(class name -> Map(AlienRaceID -> race name)) of what the race knows. It is a match of names, not a fact the log states, so it is given only where one race alone has every known class among those reported.
export const opponentOf = (battle, aliens) => {
  const known = battle.targets.map((name) => aliens.get(name)).filter(Boolean)
  const common = known.length ? [...known[0]].filter(([id]) => known.every((races) => races.has(id))) : []

  return common.length === 1 ? { name: common[0][1], matched: known.length, classes: battle.targets.length } : null
}

// The parts of a battle the panel opens on demand: { targets, total, attackers, unsplit, formations, wiped, estimate }.
// - `targets` the enemy unit classes under the names the race's own messages use, with what was reported against each, and `total` the same over all of them; `attackers` the race's classes that fired (`unsplit` counts the messages whose two class names cannot be parted).
// - `formations` what the formation summaries credit and report lost, each as the range of its possible totals. The game writes no loss summary for a formation wiped out in the round, `wiped` counts those. Nothing finer than a formation is credited: no message ties a unit to a kill.
export const battleParts = (battle) => {
  const type = ofTypes(battle.rows)
  const targets = byName([...type(302), ...type(309)], targetOf)
  const formationOf = (row) => row.names[0]
  const [attacked, lost] = [byName(type(307), formationOf), byName(type(308), formationOf)]
  const range = (rows) => {
    if (!rows) {
      return null
    }

    const set = rows.reduce((sum, row) => plus(sum, listTotals(row.type, row.text) || [0], row.copies), ZERO)

    return { low: set.low, high: highOf(set) }
  }
  const estimates = type(314)

  return {
    targets: [...targets].map(([name, rows]) => ({ name, ground: reportSum(rows.filter((row) => row.type === 302)), orbital: reportSum(rows.filter((row) => row.type === 309)) })).sort((a, b) => ((b.ground || {}).destroyed || 0) + ((b.orbital || {}).destroyed || 0) - ((a.ground || {}).destroyed || 0) - ((a.orbital || {}).destroyed || 0) || a.name.localeCompare(b.name)),
    total: { ground: reportSum(type(302)), orbital: reportSum(type(309)) },
    attackers: [...byName(type(306), attackerOf)].map(([name, rows]) => ({ name, ...reportSum(rows) })).sort((a, b) => b.shots - a.shots || a.name.localeCompare(b.name)),
    unsplit: countOf(type(306).filter((row) => attackerOf(row) === null)),
    formations: [...new Set([...attacked.keys(), ...lost.keys()])].map((name) => ({ name, credited: range(attacked.get(name)), lost: range(lost.get(name)) })).sort((a, b) => a.name.localeCompare(b.name)),
    wiped: countOf(type(301).filter((row) => row.wiped)),
    estimate: estimates.length ? estimates.reduce((latest, row) => (row.time >= latest.time ? row : latest)) : null,
  }
}

// What another race's own log says of the increments a battle spans, from the battles read of a transient record of it (`result`, `record`): { lost, listed, messages, aside, outcomes, coverage }, or null when it logged nothing there. Only the increments and the system are matched; the two sides name a body differently, so names never are.
export const otherSide = (battle, { record, result, period = DEFAULT_PERIOD }) => {
  const increments = new Set(battle.increments.map((round) => round.id))
  const shared = (row) => row.system === battle.system && increments.has(row.increment[0])
  const rows = result.battles.filter((other) => other.system === battle.system).flatMap((other) => other.rows).filter(shared)
  const left = result.apart.flatMap((group) => group.rows).filter(shared)

  if (!rows.length && !left.length) {
    return null
  }

  const type = ofTypes(rows)
  const lost = figure(type(301))
  const checks = checksOf(type, { lost, ground: null, orbital: null }).filter((check) => check.id === 'lost')
  const outcomes = type(75).map((row) => ({ time: row.time, text: row.outcome.text, message: row.text }))

  return { lost, listed: checks[0] || null, messages: countOf(rows), aside: asideOf(left), outcomes, coverage: coverageOfBattle(record, battle.from, battle.to, { period, stretches: headStretchesOf(record), ended: battle.ended, broken: checks.some((check) => isBroken(check.relation)) }) }
}

// ---- Reading the save ----------------------------------------------------------------------------------------------

// What the panel needs besides the log: { period, systems: Map(SystemID -> the race's name), aliens: Map(unit class name -> Map(AlienRaceID -> name) of the alien races known to field it) }, all as the race knows them.
export const readGroundNames = async (database, GameID, RaceID) => {
  const [game, race] = [Number(GameID), Number(RaceID)]
  const [[[rules]], [systems], [classes]] = await Promise.all([
    database.query(`select FCT_Game.MinGroundCombatPeriod from FCT_Game where FCT_Game.GameID = ${game}`),
    database.query(`select FCT_RaceSysSurvey.SystemID, FCT_RaceSysSurvey.Name from FCT_RaceSysSurvey where FCT_RaceSysSurvey.GameID = ${game} and FCT_RaceSysSurvey.RaceID = ${race}`),
    database.query(`select FCT_AlienGroundUnitClass.Name, FCT_AlienRace.AlienRaceID, FCT_AlienRace.AlienRaceName from FCT_AlienGroundUnitClass inner join FCT_AlienRace on FCT_AlienRace.AlienRaceID = FCT_AlienGroundUnitClass.AlienRaceID and FCT_AlienRace.ViewRaceID = FCT_AlienGroundUnitClass.ViewRaceID and FCT_AlienRace.GameID = FCT_AlienGroundUnitClass.GameID where FCT_AlienGroundUnitClass.GameID = ${game} and FCT_AlienGroundUnitClass.ViewRaceID = ${race}`),
  ])
  const aliens = new Map()

  classes.forEach((row) => {
    if (!aliens.has(row.Name)) {
      aliens.set(row.Name, new Map())
    }

    aliens.get(row.Name).set(Number(row.AlienRaceID), row.AlienRaceName)
  })

  return Object.freeze({ period: rules ? Number(rules.MinGroundCombatPeriod) : DEFAULT_PERIOD, systems: new Map(systems.map((row) => [Number(row.SystemID), row.Name])), aliens })
}

// The other races whose own log holds ground combat messages in a battle's increments and system: [{ RaceID, name }]. Read only while the player chose to see computer-run empires.
export const readOtherRaces = async (database, GameID, RaceID, battle) => {
  const [rows] = await database.query(`select distinct FCT_GameLog.RaceID, FCT_Race.RaceTitle from FCT_GameLog inner join FCT_Race on FCT_Race.RaceID = FCT_GameLog.RaceID and FCT_Race.GameID = FCT_GameLog.GameID where FCT_GameLog.GameID = ${Number(GameID)} and FCT_GameLog.RaceID <> ${Number(RaceID)} and FCT_GameLog.SystemID = ${Number(battle.system)} and FCT_GameLog.EventType in (75, 300, 301, 302, 303, 304, 305, 306, 307, 308, 314) and FCT_GameLog.IncrementID in (${battle.increments.map((round) => Number(round.id)).join(', ')}) order by FCT_GameLog.RaceID`)

  return rows.map((row) => ({ RaceID: Number(row.RaceID), name: row.RaceTitle }))
}

// Another race's log as the open save holds it, read into a record that is never stored and judged by the same rules: { record, result }, or { failed } with the error of a read that failed.
export const readOtherLog = async (database, { GameID, RaceID, GameTime, window, period, pause = null }) => {
  const { capture, failed } = await readRaceEvents(database, { GameID, RaceID, t: GameTime, window })

  if (failed) {
    return { failed }
  }

  const record = capture ? raceRecord(GROUND_TYPES, { archive: openRecord({ capture }) }) : null

  return { record, result: await readGroundBattles(record, { period, pause }) }
}
