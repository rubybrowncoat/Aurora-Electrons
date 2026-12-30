// The Combat summary of the Game Log: what the race's combat messages of one interval add to, by kind of event (utilities/saturation-events.js), with how far the log covers the interval (utilities/event-archive.js).

import { archiveRows, coverageOf } from './event-archive'
import { headStretchesOf, raceRecord } from './log-record'
import { SATURATION_TYPES, rateOf, recordsOf, totalsOf } from './saturation-events'

// A pause longer than this between two combat messages starts a new period.
export const PERIOD_PAUSE = 86400

const column = (id, title, ...metrics) => ({ id, title, metrics })

const TARGET_COLUMNS = [
  column('shields', 'Shield hits', 'shieldHits'),
  column('armour', 'Armour hits', 'armourHits'),
  column('penetrating', 'Penetrating hits', 'penetratingHits'),
  column('drawn', 'Hits on ship decoys', 'shipDecoyHits'),
  column('units-hit', 'Ground units hit', 'groundUnitsHit'),
  column('units-destroyed', 'Ground units destroyed', 'groundUnitsDestroyed'),
  column('civilians', 'Civilians killed', 'civilianDeaths'),
  column('installations', 'Installations destroyed', 'installationsDestroyed'),
  column('slipways', 'Slipways destroyed', 'slipwaysDestroyed'),
]

// The groups of the summary in the order shown: the kinds of record each holds with their names, the columns of their figures and the event types an unread message of the group comes in. A kind stands in one group. A group goes with its entry here and nothing else: no figure of another group reads it. `repeats` marks the kinds that count again what the others say, so they give messages and no figure.
export const GROUPS = Object.freeze([
  {
    id: 'contacts',
    title: 'Missile salvos detected',
    kinds: { 'salvo-contact': 'Salvo contacts' },
    columns: [column('salvos', 'Most salvos in one increment'), column('largest', 'Largest salvo in one message')],
    types: [181, 182, 183, 184, 191, 206, 207, 208, 209, 210, 362, 363, 364],
  },
  {
    id: 'defence',
    title: 'Point defence',
    kinds: { 'pd-beam': 'Ship weapons', 'pd-fighter': 'Fighter weapons', 'pd-ground': 'Ground units', 'pd-interceptor': 'Interceptor missiles', 'fire-at-salvo': 'Ordered fire at salvos' },
    columns: [column('attempts', 'Attempts', 'shots', 'warheads'), column('hit', 'Hits on missiles', 'missilesHit'), column('destroyed', 'Missiles destroyed', 'missilesDestroyed'), column('decoys', 'Hits on missile decoys', 'missileDecoyHits'), column('rate', 'Rate per attempt')],
    types: [331, 332, 333, 346],
  },
  {
    id: 'launches',
    title: 'Launches',
    kinds: { launch: 'Missiles at targets and waypoints', 'launch-interceptor': 'Interceptors at salvos', 'launch-held': 'Held, no chance to hit', 'no-missiles': 'Launcher without missiles', 'no-decoys': 'Launcher without decoys', 'wrong-ordnance': 'Missile too large for the launcher', 'self-destruct': 'Missiles self-destructed', 'target-lost': 'Missiles that lost their target' },
    columns: [column('missiles', 'Missiles', 'missilesLaunched', 'missilesLost', 'missilesSearching')],
    types: [15, 16, 52, 200, 326],
  },
  {
    id: 'missiles',
    title: 'Missile hits',
    kinds: { 'fire-missile': 'Missiles at targets', 'received-missile': 'Missiles at the race' },
    columns: [column('rounds', 'Rounds that arrived', 'warheads', 'missiles'), ...TARGET_COLUMNS],
    types: [335, 337, 340, 348],
  },
  {
    id: 'direct',
    title: 'Direct fire',
    kinds: { 'fire-beam': 'Ship weapons at targets', 'fire-fighter': 'Fighter weapons at targets', 'fire-ground': 'Ground units at targets', 'received-beam': 'Ship weapons at the race', 'received-ground': 'Ground units at the race', 'received-flak': 'AA fire at the race' },
    columns: [column('rounds', 'Shots', 'shots'), ...TARGET_COLUMNS],
    types: [334, 336, 338, 339, 341, 347],
  },
  {
    id: 'other',
    title: 'Ramming, collateral and lost ships',
    kinds: { ram: 'Ramming, damage to targets', 'received-ram': 'Ramming, damage to the race', 'side-damage': 'Collateral, boarding and acid damage', 'ship-destroyed': 'Ships lost' },
    columns: [column('damage', 'Points of damage', 'damage', 'armourDamage'), ...TARGET_COLUMNS],
    types: [27, 294, 342, 344, 365, 366],
  },
  {
    id: 'impacts',
    title: 'Impacts seen',
    kinds: { 'seen-impact': 'Impacts from every side', 'seen-explosion': 'Secondary explosions' },
    columns: [column('impacts', 'Impacts', 'impacts')],
    types: [285],
  },
  {
    id: 'repeats',
    title: 'Messages that repeat others',
    repeats: true,
    kinds: { 'pd-summary': 'Point defence summaries', 'pd-holder': 'Headings of point defence summaries', 'destroyed-ship-attack': 'Attacks on ships lost', bombardment: 'Bombardment summaries' },
    columns: [],
    types: [345, 349, 352, 354, 355],
  },
].map(Object.freeze))

// The widths of a table's columns in pixels at the normal text size, so that an opened row or another part never moves them: the name's (`name`, wider where the panel has room for it), those of `lead` after it, and `columns` figures, narrower where there are many. The rest of the panel is an empty last column.
const NAME_WIDTH = 270
const COLUMN_WIDTH = 100
// The room a table has in a window 1280 pixels wide, beside the page's scroll bar.
const TABLE_WIDTH = 1104
// The most figures that leave room there for the wider name.
const FEW = 7

// The most figures for which the name gives way to a narrow panel, and the least it keeps.
const NARROW = 3
const LEAST_NAME = 200

const scaled = (width) => `calc(${width}px * var(--ae-font-scale))`

// { few, table, cols }: whether the table is one with few columns, its style and the width of each column but the empty last one. Styled in components/log/CombatSummary.vue (`.combat-table`). A panel narrower than the table scrolls sideways.
export const tableWidths = (columns, { name = NAME_WIDTH, lead = [] } = {}) => {
  const before = lead.reduce((sum, one) => sum + one, 0)
  const width = Math.min(COLUMN_WIDTH, Math.floor((TABLE_WIDTH - name - before) / columns))

  const base = columns <= NARROW && !lead.length ? `clamp(${LEAST_NAME}px, 100cqi / var(--ae-font-scale) - ${columns * width}px, ${name}px)` : `${name}px`

  return { few: columns + lead.length <= FEW, table: { '--combat-base': base, minWidth: `calc(var(--combat-name) + ${before + columns * width}px * var(--ae-font-scale))` }, cols: ['var(--combat-name)', ...lead.map(scaled), ...Array(columns).fill(scaled(width))] }
}

// The unit of a figure whose column holds more than one.
export const UNITS = Object.freeze({ shots: 'shots', warheads: 'warheads', missiles: 'missiles', damage: 'points', armourDamage: 'points of armour' })

// The counters of a ship's report, in the order the game writes them.
export const COUNTERS = Object.freeze({ hits: 'Total hits', shieldHits: 'Shield hits', armourHits: 'Armour hits', penetratingHits: 'Penetrating hits', shipDecoyHits: 'Decoy hits', shieldDamage: 'Shield damage', armourDamage: 'Armour damage', componentsHit: 'Components hit', crewCasualties: 'Crew lost' })

export const REASONS = Object.freeze({ empty: 'No text', several: 'More than one message in one text', conflicting: 'Can be read in ways that count different things', unfinished: 'Cut short, or a form that is not known', unknown: 'A form that is not known' })

// What the messages of a kind can be split by. A salvo's number comes back in later battles, so a salvo is one only inside an increment.
export const SPLITS = Object.freeze({ weapon: 'Weapon', actor: 'Attacker', target: 'Target', salvo: 'Salvo' })

const sumCopies = (records) => records.reduce((sum, { copies }) => sum + copies, 0)

// ---- Reading the log -----------------------------------------------------------------------------------------------

// The race's combat messages: the archive with the open save's log merged in, in memory.
export const combatRecord = (source) => raceRecord(SATURATION_TYPES, source)

// The stretches of combat, the newest first: [{ from, to, events }], from the first message to the last with no pause longer than PERIOD_PAUSE.
const periodsOf = (records) => {
  const periods = []

  records.forEach(({ Time, copies }) => {
    const last = periods[periods.length - 1]

    if (last && last.from - Time <= PERIOD_PAUSE) {
      last.from = Time
      last.events += copies
    } else {
      periods.push({ from: Time, to: Time, events: copies })
    }
  })

  return periods
}

// The record read once: { record, records, periods, stretches, horizon }, the newest message first. `horizon` is what was observed at all ({ from, to }), or null. `pause` is awaited between increments, so a page stays responsive over a long log.
export const readCombat = async (record, { pause = null } = {}) => {
  const records = []

  for (const increment of record ? record.increments : []) {
    if (increment[3].length) {
      // Identical messages are only ever of one increment, so each is read apart.
      records.push(...recordsOf(archiveRows({ increments: [increment] })))

      if (pause) {
        await pause()
      }
    }
  }

  records.sort((a, b) => b.Time - a.Time || b.IncrementID - a.IncrementID)

  const spans = record ? record.spans : []

  return Object.freeze({ record, records: Object.freeze(records), periods: Object.freeze(periodsOf(records)), stretches: headStretchesOf(record), horizon: spans.length ? Object.freeze({ from: spans[0][0], to: spans[spans.length - 1][1] }) : null })
}

// ---- One interval --------------------------------------------------------------------------------------------------

// Why an interval is partial, in the order listed.
export const PARTIAL = Object.freeze({
  gap: 'A stretch of the interval was not observed',
  after: 'The interval runs past the last time that was observed',
  failure: 'A read of the log failed during the interval',
  cut: 'The event archive no longer holds the oldest events, and the interval starts before the first one it kept',
  head: 'The first increment of an observed stretch lies in the interval, and the save may have dropped some of its messages',
})

// The reasons an interval is partial, as keys of PARTIAL.
const reasonsOf = ({ to, spans, gaps, failures, cut, openStretches }) => Object.entries({
  gap: gaps.length > 0,
  after: spans[spans.length - 1][1] < to,
  failure: failures.length > 0,
  cut: cut !== null,
  head: openStretches.length > 0,
}).filter(([, holds]) => holds).map(([reason]) => reason)

// The pressure the salvo contacts show, as states and never as a number of inbound missiles: the most numbered salvos one increment reports, and the most missiles one message gives a salvo. Null where no message says.
const contactStates = (records) => {
  const salvos = new Map()

  records.filter(({ salvo }) => salvo !== null).forEach(({ IncrementID, salvo }) => salvos.set(IncrementID, (salvos.get(IncrementID) || new Set()).add(salvo)))

  const sizes = records.map(({ counts }) => counts.missilesSeen).filter((size) => size !== undefined)
  const most = (values) => (values.length ? values.reduce((a, b) => Math.max(a, b)) : null)

  return { salvos: most([...salvos.values()].map(({ size }) => size)), largest: most(sizes) }
}

// One kind's row: its messages and its figures by column, each figure { metric, value, reading }. `without` and `hidden` are the most events that do not give a figure, and the most losses that may hide a part of one.
const rowOf = (kind, name, columns, total) => {
  const cells = Object.fromEntries(columns.map(({ id, metrics }) => [id, metrics.filter((metric) => total.counts[metric]).map((metric) => ({ metric, value: total.counts[metric].value, reading: total.counts[metric].reading }))]))
  const figures = Object.values(cells).flat().map(({ metric }) => total.counts[metric])
  const states = kind === 'salvo-contact' ? contactStates(total.records) : {}

  return {
    kind,
    name,
    events: total.events,
    records: total.records,
    cells,
    states,
    rate: rateOf(kind, total),
    without: figures.reduce((most, { without }) => Math.max(most, without), 0),
    hidden: figures.reduce((most, { hidden }) => Math.max(most, hidden), 0),
  }
}

// The latest reports of each ship by name, the newest first: [{ kind, name, time, records }], several records where one time has several, since the log keeps no order inside a time.
const latestReports = (records) => {
  const latest = new Map()

  records.filter(({ kind }) => kind === 'ship-report' || kind === 'target-report').forEach((record) => {
    const key = `${record.kind} ${record.names.target}`
    const held = latest.get(key)

    if (!held || record.Time > held.time) {
      latest.set(key, { kind: record.kind, name: record.names.target, time: record.Time, records: [record] })
    } else if (record.Time === held.time) {
      held.records.push(record)
    }
  })

  return [...latest.values()].sort((a, b) => b.time - a.time || (a.name < b.name ? -1 : 1))
}

// What the messages with from < Time <= to add to, for the whole interval or one system of it: { state, reasons, messages, unplaced, groups, silent, unread, reports }. An interval nothing observed is 'unavailable' and has no figure at all, null in place of each. The losses that may hide rows are those of the whole interval, whatever part is shown. A message that names no system may belong to the one chosen, so the part is then partial.
export const summaryOf = ({ record, records, stretches }, { from, to, system = null }) => {
  const coverage = coverageOf(record, from, to, stretches)

  if (coverage.state === 'unavailable') {
    return Object.freeze({ state: 'unavailable', reasons: [], messages: null, unplaced: 0, groups: null, silent: null, unread: null, reports: null, scope: null })
  }

  const whole = records.filter(({ Time }) => Time > from && Time <= to)
  const unplaced = system === null ? 0 : sumCopies(whole.filter(({ SystemID }) => !SystemID))
  const part = system === null ? whole : whole.filter(({ SystemID }) => SystemID === system)
  const scope = { partial: coverage.state !== 'observed' || unplaced > 0, losses: whole.filter((entry) => entry.state === 'read' && entry.hides.length) }
  const { kinds, hidden, unparsed } = totalsOf(part, scope)
  const groups = GROUPS.map(({ id, title, repeats = false, kinds: names, columns, types }) => {
    const rows = Object.entries(names).filter(([kind]) => kinds.has(kind)).map(([kind, name]) => rowOf(kind, name, columns, kinds.get(kind)))
    const filled = columns.filter((entry) => rows.some((row) => row.cells[entry.id].length || row.states[entry.id] !== undefined || (entry.id === 'rate' && row.rate !== null)))

    return { id, title, repeats, columns: filled, rows, missing: Object.entries(names).filter(([kind]) => !kinds.has(kind) && hidden.has(kind)).map(([, name]) => name), unread: sumCopies(unparsed.records.filter(({ type }) => types.includes(type))) }
  })
  const unread = Object.keys(REASONS).map((reason) => ({ reason, records: unparsed.records.filter((entry) => entry.reason === reason) })).filter((entry) => entry.records.length).map((entry) => ({ ...entry, events: sumCopies(entry.records) }))

  return Object.freeze({
    state: scope.partial ? 'partial' : 'observed',
    reasons: reasonsOf(coverage),
    messages: sumCopies(part),
    unplaced,
    groups: groups.filter((group) => group.rows.length || group.missing.length || group.unread),
    silent: groups.filter((group) => !group.rows.length && !group.missing.length && !group.unread && !group.repeats).map((group) => group.title),
    unread: { events: unparsed.events, reasons: unread },
    reports: latestReports(part),
    scope,
  })
}

// ---- A kind split ----------------------------------------------------------------------------------------------------

const partOf = (record, by) => (by === 'salvo' ? (record.salvo === null ? null : `${record.IncrementID} ${record.salvo}`) : record.names[by] === undefined ? null : record.names[by])

// The splits the messages of a kind allow: those by which at least one of them names something.
export const splitsOf = (records) => Object.keys(SPLITS).filter((by) => records.some((record) => partOf(record, by) !== null))

// The records of a kind by what they name: [{ key, name, records, events }], the most messages first. The messages that name nothing certain are a part of their own, with `key` null, and always last.
export const partsOf = (records, by) => {
  const parts = new Map()

  records.forEach((record) => {
    const key = partOf(record, by)

    parts.has(key) ? parts.get(key).push(record) : parts.set(key, [record])
  })

  return [...parts].map(([key, own]) => ({ key, name: key === null ? null : by === 'salvo' ? String(own[0].salvo) : key, time: own[0].Time, records: own, events: sumCopies(own) })).sort((a, b) => (a.key === null) - (b.key === null) || b.events - a.events || (a.key < b.key ? -1 : 1))
}

// The row of a part of a kind, by the rules of the whole interval (`scope` of its summary).
export const partRow = (kind, group, part, scope) => ({ ...rowOf(kind, part.name, GROUPS.find(({ id }) => id === group).columns, totalsOf(part.records, scope).kinds.get(kind)), key: part.key, time: part.time })

// The records as rows of the message list (components/log/LogMessages.vue).
export const messageRows = (records) => records.map((record) => ({ type: record.type, text: record.raw, copies: record.copies, time: record.Time, increment: record.IncrementID, chips: record.state === 'unparsed' ? [REASONS[record.reason]] : record.attribution === 'ambiguous' ? ['Names not certain'] : [] }))
