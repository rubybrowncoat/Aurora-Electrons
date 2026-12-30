/*
  Checks the Combat summary of the Game Log: what the combat messages of an interval add to, how far the log covers the interval, and what the section draws (src/renderer/utilities/saturation-view.js, src/renderer/components/log/CombatSummary.vue with CombatRow, CombatKind and CombatReports, on src/renderer/utilities/log-record.js and src/renderer/mixins/log-reading.js).

  bun scripts/check-saturation-summary.js [--no-mutations]

  Most cases are logs written here in the texts the game writes, with the totals worked out by hand beside them. They go through the real capture and merge of the event archive, so a gap, a late start and a cap are the archive's own.
  - totals: the messages of an interval add to the hand-worked figures by kind; a message that cannot be read stands in its own group and in no figure or rate;
  - parts: a system or a weapon of an interval is judged by the losses of the whole interval;
  - coverage: a gap, a cap, the edges of the log, a failed read, and an interval before the first capture, which has no figure at all;
  - reports: the latest of each ship, as observed, and no figure from them;
  - groups: every kind stands in one group, and the direct fire goes with its one entry and changes nothing else;
  - section: what is drawn for each state, an unknown figure never as 0, and nothing worked out for another race, save or archive, or while the section is folded;
  - saves: the figures of played logs against sums SQLite makes from the same texts, read through the page's own query for the race. Read only, skipped where a save is not there.
  Prints `N of N checks passed`; any failed check sets exit code 1. It plants no fault.
*/
const fs = require('fs')
const path = require('path')
const { Database } = require('bun:sqlite')
const assert = require('./lib/bounded-assert')
const { instantiate, loadPage } = require('./lib/page-loader')
const { loadUtilities } = require('./lib/utilities')
const { attrsOf, renderTree, treeOf } = require('./lib/vue-render')

const root = path.resolve(__dirname, '..')
const requireOf = (specifier) => `import { createRequire } from 'node:module'\nexport default createRequire(${JSON.stringify(path.join(root, 'package.json'))})(${JSON.stringify(specifier)})`
const STUBS = {
  'electron-store': 'export default class Config { get store () { return {} } set store (value) {} get path () { return \'\' } get (key, fallback) { return fallback } }',
  dayjs: requireOf('dayjs'),
  'dayjs/plugin/utc.js': requireOf('dayjs/plugin/utc.js'),
  romanum: 'export default { toNumeral: String }',
  'lodash/partition': 'export default (list, test) => list.reduce((parts, item) => { parts[test(item) ? 0 : 1].push(item); return parts }, [[], []])',
}

const checks = []
const skipped = []
const check = (name, run) => checks.push({ name, run })

// ---------- the texts the game writes ----------

const SOL = 11
const LUYTEN = 12
const text = {
  launch: (missiles) => [15, `CS-01 Fury has launched ${missiles}x Arrow from Size 1 Launcher targeted on XX Choker 004.   Range 1,000,000 km   Estimated Chance to Hit 50%`],
  defence: (shots, destroyed, { salvo = 7, weapon = 'Gauss Cannon', decoys = 0 } = {}) => [331, `CS-01 Fury attacked Salvo ID ${salvo} with ${weapon}.    Range 10,000 km    Chance to Hit 50%    Shots ${shots}   Missiles Destroyed ${destroyed}${decoys ? `   Decoys Destroyed ${decoys}` : ''}`],
  interceptors: (missiles, destroyed, { salvo = 7 } = {}) => [333, `${missiles}x Lance from DD-01 Fury attacked Salvo ID${salvo}.    Chance to Hit 31%   Missiles Hit ${destroyed}   Missiles Destroyed ${destroyed}`],
  unread: () => [331, 'CS-01 Fury attacked Salvo ID 7 with Gauss Cannon.    Range 10,000 km    Chance to Hit'],
  summary: (shots, kills) => [355, `Gauss Cannon:    Shots ${shots}    Missile Kills ${kills}    Decoy Hits 0    Overkill 0    Avg CTH 50%    Hit 10%    Kill 10%`],
  beam: (shots, armour, { weapon = '20cm Railgun' } = {}) => [334, `CS-01 Fury attacked XX Choker 004 with ${weapon}.    Range 10,000 km    Chance to Hit 61%    Shots ${shots}    Damage per Hit 1    Armour Hits ${armour}    New Target Speed 8,254 km/s`],
  kill: (shots, { weapon = '20cm Railgun' } = {}) => [334, `CS-02 Wrath attacked XX Aragon 001 with ${weapon}.    Range 0 km    Chance to Hit 122%    Shots ${shots}    Damage per Hit 10    The target was destroyed by ${shots} hits    New Target Speed 1 km/s`],
  missiles: (warheads, shields) => [335, `${warheads}x Arrow from CS-01 Fury attacked XX Choker 004.    Chance to Hit 14%     Damage per Hit 3    Shield Hits ${shields}    New Target Speed 5,820 km/s`],
  received: (shields) => [340, `CS-01 Fury attacked by missiles.   Damage per Hit 9    Shield Hits ${shields}`],
  colony: (deaths) => [334, `CS-01 Fury attacked Kiev II population with 20cm Railgun.    Shots 10    Damage per Hit 1    Estimated Civilian deaths ${deaths}m    Destroyed Installations: 2`],
  impact: (hits) => [285, `New Combat Contact:  ${hits}x Energy Weapon Impact: Strength 4`],
  contact: (missiles, salvo) => [181, `New Hostile Salvo contact:  [PRE] Size 12 Missile x${missiles}  (Salvo ID${salvo})  Thermal 21  35,200 km/s`],
  report: (ship, hits) => [28, `${ship} Damage Report:    Total Hits ${hits}    Armour Hits ${hits}    Armour Damage ${hits}    Current Armour 97%    Maximum Speed 5,433 km/s`],
  target: (ship, hits, destroyed = false) => [28, `${ship} Attack Report:    Total Hits ${hits}    Armour Hits ${hits}${destroyed ? '   Target Destroyed' : ''}`],
}

const LENGTH = 100

// A log as a save holds it: `entries` { [increment]: messages }, a message being [type, text] with the row's fields after it where they differ. The increments run from `first` to `last`, a hundred seconds each, and a message is written at the end of its own.
const logOf = (entries, { first = 1, last = 50 } = {}) => {
  const ledger = new Map(Array.from({ length: last - first + 1 }, (_, index) => [first + index, [first + index, (first + index - 1) * LENGTH, LENGTH]]))
  const rows = Object.entries(entries).flatMap(([id, messages]) => messages.map(([EventType, MessageText, over = {}]) => ({ IncrementID: Number(id), Time: Number(id) * LENGTH, EventType, MessageText, SystemID: SOL, PopulationID: 0, Xcor: 1, Ycor: 2, IDType: 0, SMOnly: 0, ...over })))

  return { rows, window: { first, ledger }, GameTime: last * LENGTH }
}

const at = ([type, message], over) => [type, message, over]

const register = ({ v, a, s }, fallen) => {
  const read = (log, options = {}) => v.readCombat(v.combatRecord({ ...log, ...options }))
  const archiveOf = (logs, cap = 100000) => logs.reduce((file, log) => a.mergeEvents(file, { races: [{ RaceID: 7, capture: a.captureOf(log.rows, log.window, log.GameTime) }] }, { cap, now: () => 0 }).file, {}).races[7]
  const rowsOf = (summary) => new Map(summary.groups.flatMap((group) => group.rows.map((row) => [row.kind, row])))
  // The figures of a row by metric: [value, reading].
  const figures = (row) => Object.fromEntries(Object.values(row.cells).flat().map(({ metric, value, reading }) => [metric, [value, reading]]))
  // Increments 10 to 40 of a log that runs from 1 to 50: no edge of the log in it.
  const INSIDE = { from: 9 * LENGTH, to: 40 * LENGTH }

  // ---- totals ----

  check('totals: independent messages add to the figures worked out by hand, each kind apart', async () => {
    // The messages of increments 9 and 45 stand just before and well after the interval, and one is the game master's alone.
    const summary = v.summaryOf(await read(logOf({ 9: [text.launch(500)], 10: [at(text.launch(700), { SMOnly: 1 }), text.launch(20), text.launch(5), text.defence(40, 6), text.defence(40, 6), text.interceptors(10, 3)], 12: [text.defence(20, 0, { decoys: 2 }), text.missiles(15, 4), text.received(7), text.beam(16, 5), text.impact(12), text.summary(100, 12)], 45: [text.defence(1000, 1000)] })), INSIDE)
    const rows = rowsOf(summary)

    assert.deepEqual([summary.state, summary.messages], ['observed', 11])
    assert.deepEqual(figures(rows.get('launch')), { missilesLaunched: [25, 'exact'] })
    // Two identical volleys of one increment are two.
    assert.deepEqual(figures(rows.get('pd-beam')), { shots: [100, 'exact'], missilesDestroyed: [12, 'exact'], missileDecoyHits: [2, 'exact'] })
    assert.equal(rows.get('pd-beam').rate, 0.12)
    assert.deepEqual(figures(rows.get('pd-interceptor')), { warheads: [10, 'exact'], missilesHit: [3, 'exact'], missilesDestroyed: [3, 'exact'], missileDecoyHits: [0, 'exact'] })
    assert.equal(rows.get('pd-interceptor').rate, 0.3)
    assert.deepEqual([figures(rows.get('fire-missile')).warheads, figures(rows.get('fire-missile')).shieldHits, figures(rows.get('fire-missile')).armourHits], [[15, 'exact'], [4, 'exact'], [0, 'exact']])
    // A ship under fire is not told how many missiles there were.
    assert.deepEqual([figures(rows.get('received-missile')).missiles, figures(rows.get('received-missile')).shieldHits], [[null, 'unknown'], [7, 'exact']])
    assert.deepEqual([figures(rows.get('fire-beam')).shots, figures(rows.get('fire-beam')).armourHits], [[16, 'exact'], [5, 'exact']])
    assert.deepEqual(figures(rows.get('seen-impact')), { impacts: [12, 'exact'] })
    // The game's own summary says the same shots again: messages, and no figure.
    assert.deepEqual([rows.get('pd-summary').events, figures(rows.get('pd-summary')), summary.groups.find(({ id }) => id === 'repeats').columns], [1, {}, []])
  })

  check('totals: an unread point defence message is left out of the rate and shown in a group of its own, by its reason and with its text', async () => {
    const messages = [text.defence(50, 10), text.unread(), text.unread(), [181, 'New Hostile Salvo contact:  something else']]
    const summary = v.summaryOf(await read(logOf({ 10: messages })), INSIDE)
    const defence = summary.groups.find(({ id }) => id === 'defence')

    assert.deepEqual([defence.rows[0].rate, defence.rows[0].events, defence.unread], [0.2, 1, 2])
    assert.deepEqual([summary.messages, summary.unread.events, summary.unread.reasons.map(({ reason, events }) => [reason, events])], [4, 3, [['unfinished', 3]]])
    assert.deepEqual(v.messageRows(summary.unread.reasons[0].records).map((row) => [row.text, row.copies]).sort(), [[messages[3][1], 1], [messages[1][1], 2]].sort())
    assert.equal(summary.groups.find(({ id }) => id === 'contacts').unread, 1)
  })

  check('totals: no rate where a kind says no attempts, and none where nothing was fired', async () => {
    const rows = rowsOf(v.summaryOf(await read(logOf({ 10: [text.received(7), text.launch(5), text.defence(0, 0)] })), INSIDE))

    assert.deepEqual(['received-missile', 'launch', 'pd-beam'].map((kind) => rows.get(kind).rate), [null, null, null])
  })

  check('totals: salvo contacts give the most salvos of one increment and the largest salvo, never a sum of missiles', async () => {
    const row = rowsOf(v.summaryOf(await read(logOf({ 10: [text.contact(5, 1), text.contact(9, 2)], 11: [text.contact(5, 1), text.contact(8, 2), text.contact(4, 3)], 12: [text.contact(5, 1)] })), INSIDE)).get('salvo-contact')

    assert.deepEqual([row.events, row.states, figures(row)], [6, { salvos: 3, largest: 9 }, {}])
  })

  check('totals: combat periods end at a pause of more than a day', async () => {
    const day = 86400 / LENGTH
    const { periods } = await read(logOf({ 10: [text.launch(1)], [10 + day]: [text.launch(1), text.launch(1)], [11 + 2 * day]: [text.launch(1)] }, { last: 3 * day }))

    assert.deepEqual(periods, [{ from: (11 + 2 * day) * LENGTH, to: (11 + 2 * day) * LENGTH, events: 1 }, { from: 10 * LENGTH, to: (10 + day) * LENGTH, events: 3 }])
  })

  // ---- parts ----

  check('parts: a system of an interval takes the losses of the whole interval, and a message with no system leaves it open', async () => {
    const reading = await read(logOf({ 10: [text.missiles(15, 4), at(text.kill(3), { SystemID: LUYTEN })] }))
    const sol = v.summaryOf(reading, { ...INSIDE, system: SOL })
    const row = rowsOf(sol).get('fire-missile')

    // The target was destroyed in the other system, and nothing in the part says so.
    assert.deepEqual([sol.messages, sol.state, figures(row).warheads, figures(row).armourHits, row.hidden], [1, 'observed', [15, 'at-least'], [null, 'unknown'], 1])
    assert.ok(sol.groups.find(({ id }) => id === 'direct').missing.length > 0, 'the kind of the loss is named as unknown where the part has none of it')

    const unplaced = v.summaryOf(await read(logOf({ 10: [text.missiles(15, 4), at(text.launch(2), { SystemID: 0 })] })), { ...INSIDE, system: SOL })

    assert.deepEqual([unplaced.state, unplaced.unplaced, figures(rowsOf(unplaced).get('fire-missile')).warheads], ['partial', 1, [15, 'at-least']])
  })

  check('parts: the weapons, targets and salvos of a kind add to the whole, are judged by its losses, and withhold a name that is not certain', async () => {
    const summary = v.summaryOf(await read(logOf({ 10: [text.beam(16, 5), text.beam(10, 2, { weapon: '10cm Laser' }), text.kill(3), text.defence(40, 6, { salvo: 7 }), text.interceptors(10, 3)], 11: [text.defence(30, 5, { salvo: 7 }), text.defence(8, 1, { salvo: 8 })] })), INSIDE)
    const rows = rowsOf(summary)
    const beams = rows.get('fire-beam').records
    const partsBy = (kind, group, by) => v.partsOf(rows.get(kind).records, by).map((part) => v.partRow(kind, group, part, summary.scope))

    assert.deepEqual(v.splitsOf(beams), ['weapon', 'actor', 'target'])
    assert.deepEqual(partsBy('fire-beam', 'direct', 'weapon').map((row) => [row.name, row.events, figures(row).shots]), [['20cm Railgun', 2, [19, 'at-least']], ['10cm Laser', 1, [10, 'at-least']]])
    // Salvo 7 of one increment is not salvo 7 of the next.
    assert.deepEqual(partsBy('pd-beam', 'defence', 'salvo').map((row) => [row.name, row.time, figures(row).shots, row.rate]).sort((x, y) => x[1] - y[1] || (x[0] < y[0] ? -1 : 1)), [['7', 1000, [40, 'exact'], 0.15], ['7', 1100, [30, 'exact'], 5 / 30], ['8', 1100, [8, 'exact'], 0.125]])
    // The missile's name and its ship cannot be told apart, so neither is given; the salvo stands.
    assert.deepEqual(v.splitsOf(rows.get('pd-interceptor').records), ['target', 'salvo'])
    assert.deepEqual(v.partsOf(rows.get('pd-interceptor').records, 'weapon').map(({ key, events }) => [key, events]), [[null, 1]])
  })

  // ---- coverage ----

  check('coverage: fighting in the newest increment is complete, also at the end of an earlier read, and has its rate', async () => {
    const fight = { 50: [text.defence(50, 10)] }
    const newest = { from: 40 * LENGTH, to: 50 * LENGTH }
    const later = { rows: logOf({ 51: [text.launch(1)] }, { first: 51, last: 60 }), archive: archiveOf([logOf(fight)]) }

    for (const reading of [await read(logOf(fight)), await read(later.rows, { archive: later.archive })]) {
      const summary = v.summaryOf(reading, newest)

      assert.deepEqual([summary.state, summary.reasons, figures(rowsOf(summary).get('pd-beam')).shots, rowsOf(summary).get('pd-beam').rate], ['observed', [], [50, 'exact'], 0.2])
    }
  })

  check('coverage: a gap, the cap, the start of the log, the end of what was read and a failed read each make an interval partial, with its reason, no complete figure and no rate', async () => {
    const inside = { 10: [text.defence(50, 10), text.defence(20, 0)], 30: [text.launch(4)] }
    const early = logOf(inside, { last: 20 })
    const late = logOf({ 30: [text.launch(4)] }, { first: 28, last: 50 })
    const states = {
      whole: v.summaryOf(await read(logOf(inside)), INSIDE),
      gap: v.summaryOf(await read(late, { archive: archiveOf([early]) }), INSIDE),
      head: v.summaryOf(await read(logOf(inside)), { ...INSIDE, from: 0 }),
      after: v.summaryOf(await read(logOf(inside)), { ...INSIDE, to: 60 * LENGTH }),
      failure: v.summaryOf(await read({ rows: [], window: null, GameTime: 45 * LENGTH, failed: new Error('locked') }, { archive: archiveOf([logOf(inside)]) }), { ...INSIDE, to: 46 * LENGTH }),
      cut: v.summaryOf(await read(logOf({ 30: [text.launch(4)] }, { first: 30, last: 50 }), { archive: archiveOf([logOf({ 5: [text.launch(9)], ...inside })], 1) }), INSIDE),
    }

    assert.deepEqual([states.whole.state, states.whole.reasons], ['observed', []])
    assert.deepEqual(Object.keys(v.PARTIAL).sort(), ['after', 'cut', 'failure', 'gap', 'head'])
    ;['gap', 'head', 'after', 'failure', 'cut'].forEach((reason) => {
      assert.equal(states[reason].state, 'partial', reason)
      assert.ok(states[reason].reasons.includes(reason), `${reason}: ${states[reason].reasons}`)
      states[reason].groups.flatMap(({ rows }) => rows).forEach((row) => {
        assert.equal(row.rate, null, reason)
        Object.values(figures(row)).forEach(([, reading]) => assert.ok(['at-least', 'unknown'].includes(reading), `${reason} ${row.kind} ${reading}`))
      })
    })

    const defence = rowsOf(states.gap).get('pd-beam')

    assert.deepEqual([figures(defence).shots, figures(defence).missileDecoyHits], [[70, 'at-least'], [null, 'unknown']])
  })

  check('coverage: an interval before the first capture, and one inside a gap, have no figure and no message count', async () => {
    const reading = await read(logOf({ 30: [text.launch(4)] }, { first: 28, last: 50 }), { archive: archiveOf([logOf({ 10: [text.launch(9)] }, { first: 5, last: 20 })]) })

    ;[{ from: 0, to: 3 * LENGTH }, { from: 22 * LENGTH, to: 25 * LENGTH }].forEach((interval) => {
      const summary = v.summaryOf(reading, interval)

      assert.deepEqual([summary.state, summary.messages, summary.groups, summary.unread, summary.reports, summary.silent], ['unavailable', null, null, null, null, null])
    })
  })

  check('coverage: an observed interval says which groups are silent, and one with a loss names what may be missing instead', async () => {
    const quiet = v.summaryOf(await read(logOf({ 10: [text.launch(4)] })), INSIDE)
    const loss = v.summaryOf(await read(logOf({ 10: [text.kill(3)] })), INSIDE)
    const silent = (id) => v.GROUPS.find((group) => group.id === id).title

    assert.ok(quiet.silent.includes(silent('missiles')) && quiet.silent.includes(silent('direct')))
    assert.ok(!loss.silent.includes(silent('missiles')), 'fire of missiles is unknown beside a destroyed target')
    assert.equal(loss.groups.find(({ id }) => id === 'missiles').missing.length, 1)
    assert.ok(loss.silent.includes(silent('defence')))
  })

  check('coverage: a rounded number is never at least, also where the log is partial', async () => {
    const reading = await read(logOf({ 10: [text.colony(0.176)] }))
    const deaths = (interval) => figures(rowsOf(v.summaryOf(reading, interval)).get('fire-beam')).civilianDeaths

    assert.deepEqual([deaths(INSIDE), deaths({ ...INSIDE, from: 0 })], [[176000, 'about'], [176000, 'about-partial']])
  })

  // ---- reports ----

  check('reports: the latest of each ship stands as observed, every one of its time is listed, and none gives a figure', async () => {
    const summary = v.summaryOf(await read(logOf({ 10: [text.report('CS-01 Fury', 3), text.target('XX Choker 004', 40)], 12: [text.report('CS-01 Fury', 5), text.report('CS-01 Fury', 2), text.report('CS-02 Wrath', 9)] })), INSIDE)

    assert.deepEqual(summary.reports.map((report) => [report.kind, report.name, report.time, report.records.map(({ counts }) => counts.hits).sort()]), [['ship-report', 'CS-01 Fury', 1200, [2, 5]], ['ship-report', 'CS-02 Wrath', 1200, [9]], ['target-report', 'XX Choker 004', 1000, [40]]])
    assert.deepEqual(summary.groups, [])
  })

  // ---- groups ----

  check('groups: every kind of record stands in one group, the reports in none, and every figure of a kind has a column', () => {
    const kinds = v.GROUPS.flatMap((group) => Object.keys(group.kinds))

    assert.deepEqual([...kinds].sort(), Object.keys(s.KINDS).filter((kind) => !['ship-report', 'target-report'].includes(kind)).sort())
    v.GROUPS.filter((group) => !group.repeats).forEach((group) => {
      const metrics = group.columns.flatMap((column) => column.metrics)

      Object.keys(group.kinds).forEach((kind) => assert.deepEqual(s.KINDS[kind].sums.filter((metric) => !metrics.includes(metric) && metric !== 'interceptors'), [], `${group.id} ${kind}`))
    })
    assert.deepEqual(v.GROUPS.flatMap((group) => group.types).concat(28).sort((x, y) => x - y), [...s.SATURATION_TYPES])
  })

  check('groups: without the entry of the direct fire every other group, the unread messages and the reports are as before', async () => {
    const log = logOf({ 10: [text.beam(16, 5), text.kill(3), text.missiles(15, 4), text.defence(40, 6), text.unread(), [334, 'CS-01 Fury attacked'], text.report('CS-01 Fury', 3)] })
    const before = v.summaryOf(await read(log), INSIDE)
    const after = fallen.summaryOf(await fallen.readCombat(fallen.combatRecord(log)), INSIDE)
    const plain = (summary) => JSON.stringify([summary.groups.filter(({ id }) => id !== 'direct'), summary.unread, summary.reports, summary.messages, summary.state])

    assert.ok(before.groups.some(({ id }) => id === 'direct') && !after.groups.some(({ id }) => id === 'direct'))
    assert.ok(plain(before) === plain(after), 'the rest is the same')
    assert.equal(rowsOf(after).get('fire-missile').hidden, 1)
  })
}

// ---------- the section ----------

const sectionChecks = ({ summary: component, row: rowComponent, events: eventsComponent, reports: reportsComponent }) => {
  const source = (name) => fs.readFileSync(path.join(root, 'src/renderer/components/log', `${name}.vue`), 'utf8')
  const texts = { summary: source('CombatSummary'), row: source('CombatRow'), events: source('EventsButton'), reports: source('CombatReports') }
  const rowsOf = (log, scope, more = {}) => Object.defineProperties(log.rows, { logWindow: { value: log.window }, scope: { value: { ...scope } }, ...Object.fromEntries(Object.entries(more).map(([key, value]) => [key, { value }])) })
  // The section over a database whose answers wait until they are let through. The rows it starts with are of that database.
  const sectionOf = (state, data = {}) => {
    const waiting = []
    const database = (name) => ({ name, query: (sql) => new Promise((resolve) => waiting.push(() => resolve([/DIM_EventType/.test(sql) ? [{ EventTypeID: 331, Description: 'Energy Point Defence' }] : []]))) })
    const getters = { config: { get: (_key, fallback) => fallback }, GameTime: 50 * LENGTH, ...state, database: database('first') }
    state.rows.scope.database = getters.database

    const emitted = []
    const vm = instantiate(component, { $store: { getters, state: {} }, emit: (...event) => emitted.push(event), data: { rows: state.rows, archive: null, startYear: 2000, filters: { from: '', to: '', system: null }, ...data } })
    // Lets every answer through as it is asked for, until the work given is done.
    const finish = async (work) => {
      const state = { done: false }
      const end = Date.now() + 10000

      work.then(() => { state.done = true })

      while (!state.done) {
        if (Date.now() > end) throw new Error('The section did not finish in 10 s.')
        waiting.splice(0).forEach((answer) => answer())
        await new Promise((resolve) => setTimeout(resolve, 0))
      }
    }

    return { vm, getters, database, waiting, finish, emitted }
  }
  const has = (nodes, name) => nodes.some((node) => name in attrsOf(node))
  // The nodes of a component, with the control each help tooltip wraps.
  const nodesOf = (text, vm) => treeOf(renderTree(text, vm).tree).flatMap((node) => {
    const slots = (node.data && node.data.scopedSlots) || {}

    return [node, ...(slots.activator ? treeOf(slots.activator({ on: {}, attrs: { 'data-help-trigger': '' } })) : [])]
  })
  const drawn = (vm) => nodesOf(texts.summary, vm)
  const messagesOf = (vm) => (vm.pending ? 'pending' : vm.failed ? 'failed' : vm.summary ? vm.summary.messages : 'none')
  const MINE = { GameID: 1, RaceID: 7 }
  const FIGHT = { 10: [text.defence(40, 6), text.defence(20, 1), text.unread()], 12: [text.launch(5)] }
  const interval = { from: 10 * LENGTH, to: 12 * LENGTH }

  check('section: a race switched while the messages are read, or after, leaves nothing of the race before', async () => {
    const { vm, getters, waiting, finish } = sectionOf({ ...MINE, rows: rowsOf(logOf(FIGHT), MINE) })
    const seen = []
    const first = vm.load()

    while (!waiting.length) await new Promise((resolve) => setTimeout(resolve, 0))
    getters.RaceID = 8
    seen.push(messagesOf(vm))
    // The rows on the page are still the first race's: they are not read for the second.
    await finish(Promise.all([first, vm.load()]))
    seen.push(messagesOf(vm))
    vm.rows = rowsOf(logOf({ 20: [text.launch(5)] }), { GameID: 1, RaceID: 8, database: getters.database })
    await finish(vm.load())
    seen.push(messagesOf(vm))
    getters.RaceID = 7
    seen.push(messagesOf(vm))
    assert.deepEqual(seen, ['pending', 'pending', 1, 'pending'])
  })

  check('section: a save read again, an archive written, or a late result of the earlier one shows nothing worked out before', async () => {
    const { vm, getters, database, waiting, finish } = sectionOf({ ...MINE, rows: rowsOf(logOf(FIGHT), MINE) })
    const first = vm.load()

    while (!waiting.length) await new Promise((resolve) => setTimeout(resolve, 0))

    // The answers to the first reading are kept back until the second is done.
    const old = getters.database
    const late = waiting.splice(0)

    getters.database = database('second')
    vm.rows = rowsOf(logOf({ 20: [text.launch(5)] }), { ...MINE, database: getters.database })
    await finish(vm.load())
    assert.equal(messagesOf(vm), 1)
    late.forEach((answer) => answer())
    await finish(first)
    assert.equal(messagesOf(vm), 1)
    getters.database = old
    assert.equal(messagesOf(vm), 'pending')
    getters.database = vm.loaded.source.database
    vm.archive = { increments: [], spans: [], captures: [], conflicts: [], revision: 0 }
    assert.equal(messagesOf(vm), 'pending')
  })

  check('section: another save of the same game and race shows nothing and reads nothing until its own rows are in', async () => {
    const { vm, getters, database, waiting, finish } = sectionOf({ ...MINE, rows: rowsOf(logOf(FIGHT), MINE) })

    await finish(vm.load())
    assert.equal(messagesOf(vm), 4)
    // Only the open save changes: the rows are still those of the one before.
    getters.database = database('second')
    await finish(vm.load())
    assert.deepEqual([messagesOf(vm), vm.loaded, waiting.length], ['pending', null, 0])
  })

  check('section: rows of another race or game are never read, and a folded or hidden section reads nothing', async () => {
    const other = sectionOf({ ...MINE, rows: rowsOf(logOf(FIGHT), { GameID: 1, RaceID: 9 }) })

    await other.finish(other.vm.load())
    assert.deepEqual([messagesOf(other.vm), other.vm.loaded], ['pending', null])

    for (const choice of ['sections/isFolded', 'sections/isHidden']) {
      const closed = sectionOf({ ...MINE, rows: rowsOf(logOf(FIGHT), MINE), [choice]: (key) => key === 'log.combat' })

      await closed.finish(closed.vm.load())
      assert.deepEqual([closed.vm.loaded, closed.waiting.length], [null, 0], choice)
      closed.getters[choice] = () => false
      await closed.finish(closed.vm.load())
      assert.equal(messagesOf(closed.vm), 4, choice)
    }
  })

  check('section: on a custom page it reads only where the page holds it and shows it unfolded, whatever the Game Log hides', async () => {
    for (const [placed, folded, messages, asked] of [[false, false, 'pending', false], [true, true, 'pending', false], [true, false, 4, true]]) {
      const answers = (value) => (key) => (key === 'log.combat' ? value : !value)
      const hosted = sectionOf({ ...MINE, rows: rowsOf(logOf(FIGHT), MINE), 'sections/isHidden': () => true }, { sectionHost: { placed: answers(placed), folded: answers(folded) } })

      await hosted.finish(hosted.vm.load())
      assert.deepEqual([messagesOf(hosted.vm), Boolean(hosted.vm.loaded)], [messages, asked])
    }
  })

  check('section: a row\'s messages are offered in the Events list only where that list is there and open', async () => {
    // Whether the button is there, for what the Game Log hides and what a custom page holds and folds.
    const offered = (hidden, sectionHost = null) => has(nodesOf(texts.events, instantiate(eventsComponent, { $store: { getters: { 'sections/isHidden': (key) => hidden.includes(key) } }, data: { sectionHost, $attrs: {} } })), 'data-help-trigger')
    const host = (held, folded) => ({ placed: (key) => held.includes(key), folded: (key) => folded.includes(key) })

    assert.deepEqual([offered([]), offered(['log.combat']), offered(['log.events'])], [true, true, false])
    assert.deepEqual([offered([], host(['log.combat'], [])), offered([], host(['log.combat', 'log.events'], ['log.events'])), offered(['log.events'], host(['log.combat', 'log.events'], ['log.combat']))], [false, false, true])
  })

  check('section: a failed read, a log that observed nothing and a save whose log was not read are each said, and none shows a figure as none', async () => {
    const failed = sectionOf({ ...MINE, rows: rowsOf(logOf(FIGHT), MINE) })

    failed.getters.database.query = () => Promise.reject(new Error('database is locked'))
    await failed.vm.load()
    assert.ok(has(drawn(failed.vm), 'data-combat-failed') && !has(drawn(failed.vm), 'data-combat-messages'))

    const blind = sectionOf({ ...MINE, rows: rowsOf({ rows: [], window: null }, MINE, { windowFailed: new Error('no such table') }) })

    await blind.finish(blind.vm.load())

    const nodes = drawn(blind.vm)

    assert.ok(has(nodes, 'data-combat-window-failed') && has(nodes, 'data-combat-none') && !has(nodes, 'data-group'))
  })

  check('section: an interval before the first capture or after the save draws no figure, no table and no count', async () => {
    const { vm, finish } = sectionOf({ ...MINE, rows: rowsOf(logOf(FIGHT, { first: 8 }), MINE) })

    await finish(vm.load())
    // Before the first capture, and after the time the save has reached.
    ;[{ from: 100, to: 300 }, { from: 60 * LENGTH, to: 70 * LENGTH }].forEach((outside) => {
      vm.interval = outside

      const nodes = drawn(vm)

      assert.ok(has(nodes, 'data-combat-unavailable'))
      assert.deepEqual(['data-group', 'data-combat-messages', 'data-combat-scope', 'data-combat-silent'].filter((name) => has(nodes, name)), [])
      assert.equal(nodes.some((node) => node.tag === 'combat-row' || node.tag === 'table'), false)
    })
    // An interval that runs on into time not played is judged by the time that was.
    vm.interval = { from: 10 * LENGTH, to: 70 * LENGTH }
    assert.deepEqual([vm.summary.state, vm.summary.reasons], ['observed', []])
  })

  check('section: the newest combat period is shown until another interval is set, and the page\'s dates and system can be taken over', async () => {
    const day = 86400 / LENGTH
    const { vm, finish, emitted } = sectionOf({ ...MINE, GameTime: 4 * 86400, rows: rowsOf(logOf({ 10: [text.launch(1)], [2 * day + 5]: [text.launch(2), at(text.launch(3), { SystemID: LUYTEN })] }, { last: 4 * day }), MINE) })

    await finish(vm.load())
    assert.deepEqual([vm.window, messagesOf(vm)], [{ from: 173300, to: 173300 }, 2])
    assert.equal(vm.filterWindow, null)
    vm.filters = { from: '2000-01-01', to: '2000-01-01', system: null }
    vm.useFilters()
    // The day from its first second to its last: the first message, and no other.
    assert.deepEqual([vm.interval, messagesOf(vm)], [{ from: 0, to: 86399 }, 1])
    vm.filters = { from: '2000-01-02', to: '', system: LUYTEN }
    vm.useFilters()
    assert.deepEqual([vm.interval.from, vm.system, messagesOf(vm)], [86400, LUYTEN, 1])
    // Taken over, the filters are not offered again until one of the two changes.
    assert.equal(has(drawn(vm), 'data-combat-filters'), false)
    vm.system = null
    assert.equal(has(drawn(vm), 'data-combat-filters'), true)
    vm.setBound('from', '2000-01-09T00:00:00')
    assert.ok(has(drawn(vm), 'data-combat-order') && !has(drawn(vm), 'data-group'))
    vm.setBound('from', '2000-01-01T00:00:00')
    vm.system = null
    vm.show(vm.summary.groups[0].rows[0].records)
    assert.deepEqual(emitted, [['source', { from: 1000, to: 173300, types: [15], system: null }]])
  })

  check('section: the unread messages, the state of the interval and a row for each kind are drawn', async () => {
    const { vm, finish } = sectionOf({ ...MINE, rows: rowsOf(logOf(FIGHT), MINE) })

    vm.interval = interval
    await finish(vm.load())

    const nodes = drawn(vm)
    const value = (name) => nodes.filter((node) => name in attrsOf(node)).map((node) => attrsOf(node)[name])

    assert.deepEqual([value('data-group').sort(), value('data-unread'), value('data-events')], [['defence', 'launches'], ['unfinished'], [1, 1]])
    assert.deepEqual(nodes.filter((node) => node.tag === 'combat-row').map((node) => attrsOf(node).row.kind).sort(), ['launch', 'pd-beam'])
    assert.ok(has(nodes, 'data-combat-scope') && has(nodes, 'data-combat-group-unread'))
  })

  check('section: a figure is drawn as far as the messages carry it, unknown never as a number and a rounded one never as at least', () => {
    const cell = (reading, value) => ({ metric: 'shots', reading, value })
    const row = { kind: 'fire-beam', name: 'x', events: 3, without: 0, hidden: 0, rate: null, states: {}, cells: { a: [cell('exact', 5)], b: [cell('at-least', 5)], c: [cell('about', 5)], d: [cell('about-partial', 5)], e: [cell('unknown', null)], f: [] } }
    const columns = ['a', 'b', 'c', 'd', 'e', 'f', 'rate'].map((id) => ({ id, title: id, metrics: ['shots'] }))
    const vm = instantiate(rowComponent, { $store: { getters: {} }, data: { row, columns, open: false } })
    // The name stands in a slot, which draws its own content here.
    const nodes = treeOf(renderTree(texts.row, vm, { _t: (_name, content) => content() }).tree)
    const words = Object.fromEntries(nodes.filter((node) => attrsOf(node)['data-reading']).map((node) => [attrsOf(node)['data-reading'], treeOf(node).flatMap((entry) => (Array.isArray(entry.children) ? entry.children.flat(3).filter((child) => typeof child === 'string') : []))].map((part) => (Array.isArray(part) ? part.join(' ') : part))))

    assert.deepEqual(Object.keys(words).sort(), ['about', 'about-partial', 'at-least', 'exact', 'unknown'])
    assert.deepEqual(['exact', 'at-least', 'about', 'about-partial'].map((reading) => /\b5\b/.test(words[reading])), [true, true, true, true])
    assert.equal(/\d/.test(words.unknown), false)
    // The four readings with a number are told apart, and the two rounded ones share no word with the lower bound.
    assert.equal(new Set(Object.values(words)).size, 5)
    assert.deepEqual([words.about, words['about-partial']].map((drawnWords) => drawnWords.includes(vm.words['at-least'])), [false, false])
    // A figure no message of the row deals with is told apart from an unknown one.
    assert.equal(nodes.filter((node) => 'data-not-stated' in attrsOf(node)).length, 1)
    assert.ok(has(nodes, 'data-no-rate') && !has(nodes, 'data-rate'))

    // What losses may hide is said on the row, not again on each of its parts.
    const hidden = [false, null].map((open) => has(treeOf(renderTree(texts.row, instantiate(rowComponent, { $store: { getters: {} }, data: { row: { ...row, hidden: 18 }, columns, open } }), { _t: (_name, content) => content() }).tree), 'data-row-hidden'))

    assert.deepEqual(hidden, [true, false])
  })

  check('section: a counter a report does not give is not drawn as 0', () => {
    const record = (counts, destroyed) => ({ key: String(destroyed), counts, destroyed })
    const vm = instantiate(reportsComponent, { $store: { getters: {} }, data: { startYear: 2000, reports: [{ kind: 'ship-report', name: 'A', time: 5, records: [record({ hits: 3, armourHits: 0 }, false)] }, { kind: 'ship-report', name: 'B', time: 4, records: [record({}, true)] }] } })
    const cells = treeOf(renderTree(texts.reports, vm).tree).filter((node) => attrsOf(node)['data-counter']).map((node) => [attrsOf(node)['data-counter'], attrsOf(node)['data-value'], String(node.children.flat(3).join('')).trim()])

    assert.deepEqual(cells.map(([counter, value, words]) => [counter, value, /\d/.test(words)]), [['hits', 3, true], ['armourHits', 0, true], ['hits', undefined, false], ['armourHits', undefined, false]])
  })
}

// ---------- the saves ----------

const SAVES = [
  { file: 'saves/AuroraDB_26Simple.db', game: 139, race: 779 },
  { file: 'saves/AuroraDB-320-hazzary453-recovered.db', game: 163, race: 909, other: 912, paged: true },
  { file: 'artifacts/falryx-sequential-and-rollback/AuroraDB-2930673230.db', game: 141, race: 791 },
]

// The page's own query needs the columns of the 3.3 line, so only a save of it (`paged`) is read through the page. The log's own columns are the same in the others.
const saveChecks = ({ v, a }, page) => {
  SAVES.forEach(({ file, game, race, other, paged = false }) => {
    const label = `saves: ${path.basename(file)} race ${race}`

    if (!fs.existsSync(path.join(root, file))) {
      skipped.push(`${label}: ${file} is not here`)
      return
    }

    check(`${label}: the ${paged ? 'page\'s ' : ''}rows of the race give, for each combat period, the counts and sums SQLite makes from the race's own texts`, async () => {
      const db = new Database(path.join(root, file), { readonly: true })

      try {
        const database = { query: async (sql) => [db.query(sql).all()] }
        const { GameTime, StartYear } = db.query(`select GameTime, StartYear from FCT_Game where GameID = ${game}`).get()
        const vm = instantiate(page, { $store: { getters: { database, GameID: game, RaceID: race, GameTime, StartYear, config: { get: (_key, fallback) => fallback } }, state: {} } })
        const rows = paged ? await vm.runAsync('logEvents') : db.query(a.raceLogSql(game, race)).all()
        const reading = await v.readCombat(v.combatRecord({ rows, window: paged ? rows.logWindow : await a.readLogWindow(database, game), archive: null, GameTime }))
        const after = (words) => `cast(replace(substr(MessageText, instr(MessageText, '${words}') + ${words.length}), ',', '') as integer)`
        const own = `from FCT_GameLog where GameID = ${game} and RaceID = ${race} and SMOnly = 0`
        let compared = 0

        assert.equal(rows.length, db.query(`select count(*) as n from FCT_GameLog where GameID = ${game} and RaceID = ${race}`).get().n)
        paged && assert.deepEqual([rows.scope.GameID, rows.scope.RaceID], [game, race])
        reading.periods.forEach((period) => {
          const summary = v.summaryOf(reading, { from: period.from - 1, to: period.to })
          const found = new Map(summary.groups.flatMap((group) => group.rows.map((row) => [row.kind, row])))
          const within = `${own} and Time between ${period.from} and ${period.to}`
          const compare = (kind, where, sums) => {
            const expected = db.query(`select count(*) as events${Object.entries(sums).map(([metric, sql]) => `, coalesce(sum(${sql}), 0) as ${metric}`).join('')} ${within} and ${where}`).get()
            const row = found.get(kind)

            assert.equal(row ? row.events : 0, expected.events, `${kind} messages`)
            Object.keys(sums).forEach((metric) => {
              const cell = row && Object.values(row.cells).flat().find((entry) => entry.metric === metric)

              assert.equal(row ? cell.value : 0, row && cell.reading === 'unknown' ? null : expected[metric], `${kind} ${metric}`)
              assert.ok(!row || cell.reading !== 'unknown' || expected[metric] === 0, `${kind} ${metric} is unknown only at 0`)
              compared += expected.events ? 1 : 0
            })
          }

          compare('pd-beam', 'EventType = 331 and MessageText like \'%Salvo ID %\'', { shots: after('    Shots '), missilesDestroyed: after('   Missiles Destroyed ') })
          compare('launch', 'EventType = 15 and MessageText like \'% has launched %\' and MessageText not like \'% targeted on Salvo ID%\'', { missilesLaunched: after(' has launched ') })
          compare('fire-beam', 'EventType = 334', { shots: after('    Shots ') })
          compare('seen-impact', 'EventType = 285 and MessageText like \'%x %: Strength%\' and MessageText not like \'%Secondary%\'', { impacts: after('New Combat Contact:  ') })
        })
        assert.ok(compared > 0, 'the save holds figures to compare')

        // A computer race's combat messages are in the same table and in none of the figures.
        if (other) {
          const { n } = db.query(`select count(*) as n from FCT_GameLog where GameID = ${game} and RaceID = ${other} and EventType in (332, 333)`).get()

          assert.ok(n > 0 && reading.records.every(({ kind }) => kind !== 'pd-ground' && kind !== 'pd-interceptor'))
        }

        return `${reading.periods.length} periods, ${compared} figures`
      } finally {
        db.close()
      }
    })
  })
}

const main = async () => {
  const view = fs.readFileSync(path.join(root, 'src/renderer/utilities/saturation-view.js'), 'utf8')
  // The view without the one entry of the direct fire.
  const entry = view.slice(view.indexOf('  {\n    id: \'direct\''), view.indexOf('  {\n    id: \'other\''))
  const loaded = await loadUtilities(['saturation-view', 'event-archive', 'saturation-events'], { stubs: STUBS })
  const modules = { v: loaded['saturation-view'], a: loaded['event-archive'], s: loaded['saturation-events'] }
  const without = await loadUtilities(['saturation-view'], { stubs: STUBS, sources: { 'saturation-view': view.replace(entry, () => '') } })
  const page = (name) => loadPage(name, { stubs: STUBS })
  let passed = 0

  register(modules, without['saturation-view'])
  sectionChecks({ summary: await page('components/log/CombatSummary'), row: await page('components/log/CombatRow'), events: await page('components/log/EventsButton'), reports: await page('components/log/CombatReports') })
  saveChecks(modules, await page('pages/log'))
  skipped.forEach((reason) => console.log(`SKIP ${reason}`))

  for (const { name, run } of checks) {
    try {
      const note = await run()

      passed++
      console.log(`ok   ${name}${typeof note === 'string' ? ` (${note})` : ''}`)
    } catch (error) {
      process.exitCode = 1
      console.log(`FAIL ${name}\n${error.message}`)
    }
  }

  console.log(`${passed} of ${checks.length} checks passed`)
}

main().catch((error) => {
  console.error(error)
  process.exitCode = 1
})
