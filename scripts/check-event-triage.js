/*
  Checks the Game Log's triage (src/renderer/utilities/event-triage.js and log-visit.js) against the DIM_EventType export (.github/exports/DIM_EventType.csv, the Aurora 3.2.0 export).

  node scripts/check-event-triage.js [--no-mutations]

  - categories: every type of the export is in exactly one category, every `AttackEvent` type is in Combat, every type only combat code emits is in Combat (and a type a combat routine shares with other code stays out), every type the short-interval checklist watches is in the export under its name and in Combat, no category lists a type the export lacks, and a type the export lacks falls into Other;
  - groups: the selector's groups come in the categories' order with Other last and present when the log holds no unknown type; a group is chosen or cleared as a whole;
  - presets: what a stored value must hold to be a preset, names, a preset's types keep every unknown type visible, keywords match any, as a case-insensitive substring, and no keyword matches everything;
  - visit: the Game Log's last look by branch (a number from before the branches is read through the ledger, a branch with no entry takes the lesser of its parent's look and the fork, an event is new when later than the look).
  - game-master-only events (`SMOnly`): the page's query, the archive list, the conflicts and the pins of the Game Log leave them out of every player-facing row and count, a row of one cannot be pinned, the Archive panel counts them without listing them, and the failed captures are listed newest first. Each gate is also planted out of the source, and the check that names it must fail.
  - log depth and hidden types: the Events list states the span between the earliest and latest stored event time and the count of the rows it holds, for the save's log and for the archive, with no assumed window or load limit; a type the race hid in `FCT_HideEvents` marks its rows, and a hidden table that cannot be read marks none. Each gate is planted out of the source too.
  Prints `N of N checks passed`; any failed check sets exit code 1. With `--no-mutations` no gate is planted and only the checks of the real sources run.
*/
const fs = require('fs')
const path = require('path')
const os = require('os')
const { assert, kindOf, isSubjectThrow } = require('./lib/fault-credit')
const { loadUtilities } = require('./lib/utilities')
const { loadPage, instantiate, replacing } = require('./lib/page-loader')
const { plantedPatch } = require('./lib/mutant-source')
const { mutating, refusePlanting } = require('./lib/no-mutations')
const { requireExports } = require('./lib/exports')

requireExports()

const rows = fs.readFileSync(path.resolve(__dirname, '..', '.github', 'exports', 'DIM_EventType.csv'), 'utf8').trim().split(/\r?\n/).slice(1).map((line) => line.split(','))
const EXPORT = rows.map(([id, , , , attack]) => ({ id: Number(id), attack: attack === '1' }))

const checks = []
const check = (name, run) => checks.push({ name, run })

check('every type of the export is in exactly one category', ({ triage }) => {
  const seen = new Map()

  triage.CATEGORIES.forEach((category) => category.types.forEach((type) => {
    assert.ok(!seen.has(type), `type ${type} is in ${seen.get(type)} and ${category.id}`)
    seen.set(type, category.id)
  }))
  EXPORT.forEach(({ id }) => assert.ok(seen.has(id), `type ${id} is in no category`))
  seen.forEach((_category, type) => assert.ok(EXPORT.some(({ id }) => id === type), `type ${type} is not in the export`))
})

check('every attack type is in Combat', ({ triage }) => {
  EXPORT.filter(({ attack }) => attack).forEach(({ id }) => assert.equal(triage.categoryOfType(id), 'combat', `type ${id}`))
})

// Types whose every emitter is a combat routine of the game, with the routine named, against types a combat routine emits beside other code (they stay in the category of their other emitters). Written by hand from the game's event writers, never from the module under test.
const COMBAT_ONLY = [[287, 'ground unit training abandoned when combat destroys the facility'], [299, 'ground combat round'], [310, 'ground combat round'], [311, 'ground combat round'], [355, 'point defence summaries']]
const COMBAT_SHARED = [[317, 'ships'], [93, 'ships'], [99, 'research'], [106, 'contacts'], [285, 'contacts']]

const sweptTypes = ({ triage }) => {
  COMBAT_ONLY.forEach(([id, emitter]) => assert.equal(triage.categoryOfType(id), 'combat', `type ${id} (${emitter})`))
  COMBAT_SHARED.forEach(([id, category]) => assert.equal(triage.categoryOfType(id), category, `type ${id}`))
  assert.ok(COMBAT_ONLY.every(([id]) => EXPORT.some((row) => row.id === id)))
}

check('every type only combat code emits is in Combat, a shared one is not', sweptTypes)

check('the types the short-interval checklist watches are in the export, named as it names them, and all in Combat', async ({ triage }) => {
  const { 'log-diagnostics': diagnostics } = await loadUtilities(['log-diagnostics'], { stubs: STUBS })
  const names = new Map(rows.map(([id, name]) => [Number(id), name.trim()]))

  assert.ok(diagnostics.WATCHED.length > 0)
  diagnostics.WATCHED.forEach((entry) => {
    assert.ok(names.has(entry.type), `type ${entry.type} is not in the export`)
    assert.equal(entry.name, names.get(entry.type), `type ${entry.type}`)
    assert.equal(triage.categoryOfType(entry.type), 'combat', `type ${entry.type}`)
  })
})

check('a type the export lacks falls into Other', ({ triage }) => {
  assert.equal(triage.categoryOfType(9999), 'other')
  assert.equal(triage.categoryOfType(-1), 'other')
  assert.equal(triage.categoryOfType(12), 'combat')
})

check('groups keep the order and the fallback last, present when empty', ({ triage }) => {
  const groups = triage.groupTypes([{ value: 12, text: 'Targeting', count: 1 }, { value: 60, text: 'Research Completed', count: 2 }])

  assert.deepEqual(groups.map(({ id }) => id), [...triage.CATEGORIES.map(({ id }) => id), 'other'])
  assert.deepEqual(groups.find(({ id }) => id === 'other').types, [])
  assert.deepEqual(groups.find(({ id }) => id === 'combat').types.map(({ value }) => value), [12])

  const unknown = triage.groupTypes([{ value: 9999, text: 'Event type 9999', count: 1 }])

  assert.deepEqual(unknown.find(({ id }) => id === 'other').types.map(({ value }) => value), [9999])
})

check('a group is chosen or cleared as a whole', ({ triage }) => {
  assert.deepEqual(triage.toggledGroup([1, 2], [2, 3], true).sort(), [1, 2, 3])
  assert.deepEqual(triage.toggledGroup([1, 2, 3], [2, 3], false), [1])
})

check('presets read from a stored value drop what is not a preset', ({ triage }) => {
  const stored = [
    { id: 'a', name: ' Combat ', keywords: [' Hit ', 'hit', '', 3], types: [12, 12, 15] },
    { id: 'a', name: 'Duplicate id', keywords: [], types: null },
    { id: 'b', name: '', keywords: [], types: null },
    { id: 'c', name: 'Bad types', keywords: [], types: ['x'] },
    { id: 'd', name: 'All', keywords: [], types: null },
    null,
    'text',
  ]

  assert.deepEqual(triage.readPresets(stored), [{ id: 'a', name: 'Combat', keywords: ['Hit'], types: [12, 15] }, { id: 'd', name: 'All', keywords: [], types: null }])
  assert.deepEqual(triage.readPresets(undefined), [])
  assert.deepEqual(triage.readPresets({}), [])
})

check('preset names', async ({ triage }) => {
  const presets = [{ id: 'a', name: 'Combat', keywords: [], types: null }]
  const options = await loadPage('components/log/LogPresets')
  const events = []
  const vm = instantiate(options, { $store: { getters: {} }, data: { presets }, emit: (...args) => events.push(args) })

  for (const name of ['', ' combat ', 'x'.repeat(61), ' Research ']) {
    vm.name = name
    vm.save()
  }
  vm.startRename(presets[0])
  vm.editName = 'combat'
  vm.rename(presets[0])
  assert.deepEqual(events, [['save', 'Research'], ['rename', { id: 'a', name: 'combat' }]])

  const saved = triage.withPreset(presets, { name: ' Research ', keywords: ['lab', 'Lab'], types: [60] })

  assert.equal(saved.length, 2)
  assert.deepEqual({ ...saved[1], id: null }, { id: null, name: 'Research', keywords: ['lab'], types: [60] })
  assert.equal(triage.withRenamedPreset(saved, 'a', 'Fights')[0].name, 'Fights')
  assert.deepEqual(triage.withoutPreset(saved, 'a').map(({ name }) => name), ['Research'])
})

check('a preset keeps the unknown types visible', ({ triage }) => {
  assert.equal(triage.presetTypes({ types: null }, [12, 9999]), null)
  assert.deepEqual(triage.presetTypes({ types: [60] }, [12, 60, 9999]).sort((a, b) => a - b), [60, 9999])
  assert.deepEqual(triage.presetTypes({ types: [60] }, [12, 60]), [60])
})

check('keywords match any, case-insensitively, as substrings, in memory', ({ triage }) => {
  const test = triage.keywordTest([' Hostile ', 'lab'])

  assert.ok(test('a hostile contact'))
  assert.ok(test('inactive laboratory'))
  assert.ok(!test('friendly contact'))
  assert.equal(triage.keywordTest([]), null)
  assert.equal(triage.keywordTest(['', '  ']), null)
  assert.ok(triage.keywordTest(["'; drop table fct_gamelog; --"])("an '; drop table fct_gamelog; -- message"))
})

check('a stored last look: a number from before the branches', ({ visit }) => {
  const ledger = new Map([[10, [10, 100, 20]], [11, [11, 120, 30]]])

  assert.deepEqual(visit.readLook(10, 'b', ledger, {}), { t: 120, converted: true })
  assert.deepEqual(visit.readLook(99, 'b', ledger, {}), { t: null, converted: false })
  assert.deepEqual(visit.readLook(10, 'b', null, {}), { t: null, converted: false, waiting: true })
})

check('a branch with an entry keeps it; one without takes the lesser of its parent and the fork', ({ visit }) => {
  const lineage = { main: { parent: null, t: null }, fork: { parent: 'main', t: 500 }, deep: { parent: 'fork', t: 300 }, loose: { parent: 'main', t: null } }
  const look = { main: { t: 800 }, fork: { t: 450 } }

  assert.deepEqual(visit.readLook(look, 'fork', null, lineage), { t: 450, converted: false })
  assert.deepEqual(visit.readLook({ main: { t: 800 } }, 'fork', null, lineage), { t: 500, converted: false })
  assert.deepEqual(visit.readLook({ main: { t: 400 } }, 'fork', null, lineage), { t: 400, converted: false })
  assert.deepEqual(visit.readLook(look, 'deep', null, lineage), { t: 300, converted: false })
  assert.deepEqual(visit.readLook({ main: { t: 800 } }, 'loose', null, lineage), { t: 800, converted: false })
  assert.deepEqual(visit.readLook({ main: { t: 800 } }, 'main', null, lineage), { t: 800, converted: false })
  assert.deepEqual(visit.readLook({}, 'fork', null, lineage), { t: null, converted: false })
  assert.deepEqual(visit.readLook(undefined, 'main', null, lineage), { t: null, converted: false })
  assert.deepEqual(visit.readLook({ fork: { t: 'x' } }, 'fork', null, lineage), { t: null, converted: false })
})

check('a walk through a loop in the lineage ends', ({ visit }) => {
  const lineage = { a: { parent: 'b', t: 5 }, b: { parent: 'a', t: 5 } }

  assert.deepEqual(visit.readLook({}, 'a', null, lineage), { t: null, converted: false })
})

check('the new mark compares the event time with the look', ({ visit }) => {
  assert.equal(visit.isNewEvent({ Time: 101 }, 100), true)
  assert.equal(visit.isNewEvent({ Time: 100 }, 100), false)
  assert.equal(visit.isNewEvent({ Time: 101 }, null), false)
})

check('the visit written is the save\'s newest increment, whatever was seen before', ({ visit }) => {
  const ledger = new Map([[10, [10, 100, 20]], [12, [12, 140, 30]], [11, [11, 120, 20]]])

  assert.equal(visit.newestEnd(ledger), 170)
  assert.equal(visit.newestEnd(new Map()), null)
  assert.equal(visit.newestEnd(null), null)
  assert.deepEqual(visit.withLook(5, 'b', 170), { b: { t: 170 } })
  assert.deepEqual(visit.withLook({ a: { t: 1 }, b: { t: 9 } }, 'b', 170), { a: { t: 1 }, b: { t: 170 } })
  assert.deepEqual(visit.withLook('junk', 'b', 170), { b: { t: 170 } })
})

// ---- Game-master-only events -------------------------------------------------------------------------------------------

const root = path.resolve(__dirname, '..')
const rendererDirectory = path.join(root, 'src', 'renderer')
const requireOf = (specifier) => `createRequire(${JSON.stringify(path.join(root, 'package.json'))})(${JSON.stringify(specifier)})`

// What the utilities and the page import from packages: the stores and the date library the history utilities need.
const STUBS = {
  'electron-store': 'export default class Config { get store () { return {} } }',
  dayjs: `import { createRequire } from 'node:module'\nexport default ${requireOf('dayjs')}`,
  'dayjs/plugin/utc.js': `import { createRequire } from 'node:module'\nexport default ${requireOf('dayjs/plugin/utc.js')}`,
  romanum: 'export default { toNumeral: String }',
  'lodash/partition': 'export default (list, test) => list.reduce((parts, item) => { parts[test(item) ? 0 : 1].push(item); return parts }, [[], []])',
}

// An event as the archive keeps it: [Time, EventType, MessageText, SystemID, PopulationID, Xcor, Ycor, IDType, SMOnly].
const fieldsOf = (message, SMOnly) => [105, 3, message, 0, 0, 0, 0, 0, SMOnly]

const RECORD = {
  increments: [[5, 100, 10, [[...fieldsOf('plain event', 0), 2], [...fieldsOf('secret event', 1), 3]]]],
  spans: [[100, 110]],
  captures: [],
  revision: 1,
  conflicts: [
    { at: 1, t: 110, increment: [5, 100, 10], reason: 'more', group: fieldsOf('plain conflict', 0), stored: 1, read: 2 },
    { at: 1, t: 110, increment: [5, 100, 10], reason: 'more', group: fieldsOf('secret conflict', 1), stored: 1, read: 2 },
    { at: 1, t: 110, increment: [5, 100, 10], reason: 'ledger' },
  ],
  failures: [{ at: 10, t: 120, reason: 'first failure' }, { at: 20, t: 130, reason: 'second failure' }],
}

const NAMES = { types: new Map(), colours: new Map(), systems: new Map(), colonies: new Map() }

// The utilities, the Archive panel and the page as the app ships them, or with one fault planted in a utility (`utility` { file, find, replace }), in the panel (`panel` { find, replace }) or in the page (`page`, a `replacing` of its script).
const DEPTH_YEAR = 2123

const loadGameMaster = async ({ utility = null, panel = null, page = null } = {}) => {
  if (utility || panel || page) {
    refusePlanting('the game-master event faults')
  }

  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'ae-event-triage-'))

  try {
    fs.cpSync(path.join(rendererDirectory, 'utilities'), path.join(directory, 'utilities'), { recursive: true })
    fs.cpSync(path.join(rendererDirectory, 'mixins'), path.join(directory, 'mixins'), { recursive: true })
    fs.mkdirSync(path.join(directory, 'pages'))
    fs.copyFileSync(path.join(rendererDirectory, 'pages', 'log.vue'), path.join(directory, 'pages', 'log.vue'))

    if (utility) {
      const file = path.join(directory, 'utilities', utility.file)

      fs.writeFileSync(file, plantedPatch(utility.file, fs.readFileSync(file, 'utf8'), utility.find, utility.replace))
    }

    const panelFile = path.join(rendererDirectory, 'components', 'log', 'ArchivePanel.vue')
    const original = fs.readFileSync(panelFile, 'utf8').replace(/\r\n/g, '\n').replace(/from '\.\.\/\.\.\//g, "from '../")
    const source = panel ? plantedPatch('ArchivePanel.vue', original, panel.find, panel.replace) : original

    fs.writeFileSync(path.join(directory, 'pages', 'Panel.vue'), source)

    const { 'log-archive-view': view, 'event-pins': pins } = await loadUtilities(['log-archive-view', 'event-pins'], { stubs: STUBS, directory: path.join(directory, 'utilities') })
    const dateSource = fs.readFileSync(path.join(directory, 'utilities', 'history-milestones.js'), 'utf8').replace('export const gameDateText = (startYear, seconds) => {', 'const gameDateTextOriginal = (startYear, seconds) => {') + `\nexport const gameDateText = (startYear, seconds) => startYear === ${DEPTH_YEAR} ? "[d" + String(seconds).padStart(7, "0") + "]" : gameDateTextOriginal(startYear, seconds)\n`

    return {
      view,
      pins,
      panelSource: source,
      panelOptions: await loadPage('pages/Panel', { directory, stubs: STUBS }),
      pageOptions: await loadPage('pages/log', { directory, stubs: STUBS, mutate: page, sources: { 'utilities/history-milestones': dateSource } }),
    }
  } finally {
    fs.rmSync(directory, { recursive: true, force: true })
  }
}

const pinOf = (id, SMOnly) => ({ id, branch: 'b1', from: 'b1', at: 1, increment: [5, 100, 10], fields: fieldsOf(`pin ${id}`, SMOnly), count: 1, names: {}, note: '' })

const rowOf = (SMOnly) => ({ IncrementID: 5, Time: 105, EventType: 3, MessageText: 'row', SystemID: 0, PopulationID: 0, Xcor: 0, Ycor: 0, IDType: 0, SMOnly, archived: true, increment: [5, 100, 10], copies: 1, TypeName: 'Type' })

const pageOn = (m, { saved = [], database = null, data = {}, stored = undefined, startYear = 2000 } = {}) => instantiate(m.pageOptions, {
  $store: { getters: { StartYear: startYear, config: { get: () => stored, set: (key, value) => saved.push([key, value]) } }, state: {} },
  database,
  GameID: 1,
  RaceID: 2,
  data: { pinStore: { key: 'k', store: { version: 1, seeded: {}, pins: [pinOf('a', 0), pinOf('b', 1)] } }, branchId: 'b1', logEvents: [], logWindow: { first: [1, 0, 1], ledger: new Map([[5, [5, 100, 10]]]) }, pinsKey: 'k', pinMessage: '', ...data },
})

const panelOn = (m, record) => instantiate(m.panelOptions, { $store: { getters: {}, state: {} }, data: { ...Object.fromEntries(['status', 'reason', 'cap', 'startYear', 'source'].map((name) => [name, undefined])), record, startYear: 2000 } })

// A log row of the page's own read, with what the depth and the hidden mark need.
const logRow = ({ id = 1, IncrementID = 5, Time = 0, EventType = 3, ...over } = {}) => ({ id, IncrementID, Time, EventType, MessageText: 'row', SystemID: 0, PopulationID: 0, Xcor: 0, Ycor: 0, IDType: 0, SMOnly: 0, archived: false, ...over })

// An archive record of two events, each in its own increment: [Time, EventType, MessageText, SystemID, PopulationID, Xcor, Ycor, IDType, SMOnly, count].
const GROUP_AT = (Time, MessageText) => [Time, 3, MessageText, 0, 0, 0, 0, 0, 0, 1]
const ARCHIVE_RECORD = { increments: [[5, 0, 86400, [GROUP_AT(0, 'early')]], [6, 172800, 86400, [GROUP_AT(172800, 'late')]]], spans: [[0, 259200]], revision: 1, captures: [], conflicts: [] }

// The database the page's read sends its statements to: the race's log rows, its hidden types and the log's window.
const databaseOf = ({ rows = [], hidden = [], failHidden = false, queries = [] }) => ({
  query: async (sql) => {
    queries.push(sql)

    if (/FCT_HideEvents/.test(sql)) {
      if (failHidden) {
        throw new Error('no such table: FCT_HideEvents')
      }

      return [hidden.map((EventID) => ({ EventID }))]
    }

    if (/min\(FCT_GameLog\.IncrementID\)/.test(sql)) {
      return [[{ first: rows.length ? Math.min(...rows.map((row) => row.IncrementID)) : null }]]
    }

    if (/from FCT_Increments/.test(sql)) {
      return [[]]
    }

    if (/from FCT_GameLog as L/.test(sql)) {
      return [rows]
    }

    throw new Error(`the harness was asked an unexpected statement: ${sql}`)
  },
})

const gameMasterChecks = [
  ['the live query leaves out game-master-only events', async (m) => {
    const queries = []
    const vm = pageOn(m, { database: { query: async (sql) => { queries.push(sql); return [[]] } } })

    await vm.runAsync('logEvents')
    assert.ok(queries.some((sql) => /from FCT_GameLog/.test(sql) && /coalesce\(L\.SMOnly, 0\) = 0/.test(sql)), 'the query of the log does not filter SMOnly')
  }],
  ['the archive list leaves out game-master-only events', (m) => {
    const messages = m.view.archiveEvents(RECORD, NAMES, 2000).map((row) => row.MessageText)

    assert.deepEqual([...new Set(messages)], ['plain event'])
    assert.equal(messages.length, 2, 'the identical rows of the event listed are each a row')
  }],
  ['the conflicts leave out those that quote a game-master-only event, in the list and in every count', (m) => {
    const vm = panelOn(m, RECORD)

    assert.equal(vm.shownConflicts.length, 2)
    assert.equal(vm.conflicts.length, 2)
    assert.ok(!vm.conflicts.some((conflict) => conflict.group && conflict.group[2].includes('secret')), 'a conflict quotes a game-master-only event')
    assert.equal(vm.hiddenConflicts, 1)
    assert.ok(!/record\.conflicts/.test(m.panelSource.slice(0, m.panelSource.indexOf('<script>'))), 'the template counts the conflicts of the record, not the listed ones')
  }],
  ['the panel counts game-master-only events without listing them', (m) => {
    assert.equal(panelOn(m, RECORD).hidden, 3)
    assert.equal(panelOn(m, { ...RECORD, increments: [[5, 100, 10, [[...fieldsOf('plain', 0), 2]]]] }).hidden, 0)
  }],
  ['the tile of the date a record is complete from gives the cut date and is absent for a record never cut', (m) => {
    const cleared = panelOn(m, { ...RECORD, cut: 105 })

    assert.equal(cleared.cutTile.date, cleared.date(105))
    assert.equal(panelOn(m, RECORD).cutTile, null)
  }],
  ['failed captures are listed newest first and only when there are some', (m) => {
    assert.deepEqual(panelOn(m, RECORD).failures.map((failure) => failure.reason), ['second failure', 'first failure'])
    assert.deepEqual(panelOn(m, { ...RECORD, failures: undefined }).failures, [])
    assert.deepEqual(panelOn(m, { ...RECORD, failures: [] }).failures, [])
  }],
  ['the pins leave out a pin on a game-master-only event', (m) => {
    const entries = pageOn(m).pinEntries

    assert.deepEqual(entries.map((entry) => entry.message), ['pin a'])
  }],
  ['a row of a game-master-only event cannot be pinned, and any other can', (m) => {
    const saved = []
    const vm = pageOn(m, { saved })

    vm.togglePin(rowOf(1))
    assert.equal(saved.length, 0, 'a game-master-only row was pinned')
    vm.togglePin(rowOf(0))
    assert.equal(saved.length, 1, 'a player row was not pinned')
  }],
  ['a dialog left open over a refresh that dropped its group cannot pin it, and the store stays readable', (m) => {
    const saved = []
    const gone = { ...rowOf(0), archived: false, increment: undefined, MessageText: 'gone group', id: 1 }
    const kept = { ...rowOf(0), archived: false, increment: undefined, MessageText: 'kept group', id: 2 }
    const store = { version: 1, seeded: {}, pins: [pinOf('a', 0), pinOf('c', 0)] }
    const vm = pageOn(m, { saved, stored: store, data: { logEvents: [kept], pinStore: { key: 'k', store } } })
    const commit = vm.commitPins
    let attempts = 0

    vm.commitPins = (change) => {
      attempts++

      return commit(change)
    }

    vm.togglePin(gone)
    assert.equal(attempts, 0, 'the expired group reached the pin transaction')
    assert.equal(saved.length, 0, 'a pin on a group the save no longer holds was written')
    assert.equal(m.pins.readPins(vm.pinStore.store).pins.length, 2)
    vm.togglePin(kept)
    assert.equal(attempts, 1, 'the group still in the save reaches the pin transaction')
    assert.equal(saved.length, 1, 'a group the save holds was not pinned')
    assert.equal(saved[0][1].pins.length, 3)
    assert.ok(m.pins.readPins(saved[0][1]), 'the store written is not readable')
  }],
  ['a pin the store would reject is never added', (m) => {
    const store = { version: 1, seeded: {}, pins: [pinOf('a', 0)] }
    const row = rowOf(0)
    const options = { increment: [5, 100, 10], count: 0, names: {}, at: 1, id: 'z' }

    assert.throws(() => m.pins.withPin(store, 'b1', row, options))
    assert.throws(() => m.pins.withPin(store, 'b1', row, { ...options, count: 1, increment: [5, 100] }))
    assert.equal(m.pins.readPins(m.pins.withPin(store, 'b1', row, { ...options, count: 1 })).pins.length, 2)
  }],
]

const GAME_MASTER_MUTANTS = [
  { name: 'the live query keeps game-master-only events', load: { page: replacing(' and coalesce(L.SMOnly, 0) = 0', '') }, fails: ['the live query'] },
  { name: 'the archive list keeps game-master-only events', load: { utility: { file: 'log-archive-view.js', find: '.filter((row) => !row.SMOnly)', replace: '' } }, fails: ['the archive list'] },
  { name: 'the conflicts quoting a game-master-only event are listed', load: { utility: { file: 'log-archive-view.js', find: 'record.conflicts.filter((conflict) => !(conflict.group && conflict.group[GAME_MASTER]))', replace: 'record.conflicts' } }, fails: ['the conflicts leave out'] },
  { name: 'the panel lists the conflicts of the record', load: { panel: { find: 'return this.shownConflicts.slice(-SHOWN).reverse()', replace: 'return this.record.conflicts.slice(-SHOWN).reverse()' } }, fails: ['the conflicts leave out'] },
  { name: 'the panel counts the conflicts of the record', load: { panel: { find: '<div class="archive-value">{{ count(shownConflicts.length) }}</div>', replace: '<div class="archive-value">{{ count(record.conflicts.length) }}</div>' } }, fails: ['the conflicts leave out'] },
  { name: 'the panel does not count the game-master-only events', load: { utility: { file: 'log-archive-view.js', find: 'count + (group[GAME_MASTER] ? group[EVENT_FIELDS.length] : 0)', replace: 'count + 0' } }, fails: ['the panel counts game-master-only'] },
  { name: 'the failed captures are listed oldest first', load: { panel: { find: 'this.record.failures.slice(-SHOWN).reverse()', replace: 'this.record.failures.slice(-SHOWN)' } }, fails: ['failed captures'] },
  { name: 'the pins on a game-master-only event are listed', load: { page: replacing('const pins = playerPins(this.branchPins)', 'const pins = this.branchPins') }, fails: ['the pins leave out'] },
  { name: 'the pins are not filtered by their fields', load: { utility: { file: 'log-archive-view.js', find: 'pins.filter((pin) => !pin.fields[GAME_MASTER])', replace: 'pins' } }, fails: ['the pins leave out'] },
  { name: 'a game-master-only row is pinned', load: { page: replacing('if (!pinnableRow(event)) {', 'if (false) {') }, fails: ['a row of a game-master-only'] },
  { name: 'every row is refused a pin', load: { utility: { file: 'log-archive-view.js', find: 'export const pinnableRow = (row) => !row.SMOnly', replace: 'export const pinnableRow = () => false' } }, fails: ['a row of a game-master-only'] },
  { name: 'a pin on a group the save no longer holds is attempted', load: { page: replacing('if (!pin && this.groupCount(event) < 1) {', 'if (false) {') }, fails: ['a dialog left open'] },
  { name: 'a pin the store would reject is added', load: { utility: { file: 'event-pins.js', find: 'if (!validPin(pin)) {', replace: 'if (false) {' } }, fails: ['a pin the store would reject'] },
]

const assertDepth = (page, expected) => {
  const countTag = (count) => `[count:${count}]`
  page.count = countTag
  const text = page.depthText
  const dates = [...text.matchAll(/\[d(\d{7})\]/g)].map(([, seconds]) => Number(seconds))

  assert.deepEqual(page.depth, expected)
  assert.deepEqual([...new Set(dates)].sort((a, b) => a - b), expected ? [...new Set([expected.from, expected.to])] : [])
  assert.ok(expected ? text.includes(countTag(expected.count)) : !text.includes('[count:'), text)
}

const LOG_VIEW_CHECKS = [
  ['the page states the log\'s span and count from the rows it reads, never an assumed window', (m) => {
    const page = (logEvents) => pageOn(m, { startYear: DEPTH_YEAR, data: { logEvents } })

    assertDepth(page([logRow({ id: 1, Time: 0 }), logRow({ id: 2, Time: 86400 }), logRow({ id: 3, Time: 172800 })]), { count: 3, from: 0, to: 172800 })
    assertDepth(page([logRow({ id: 1, Time: 0 }), logRow({ id: 2, Time: 0 })]), { count: 2, from: 0, to: 0 })
    assertDepth(page([logRow({ id: 1, Time: 0 })]), { count: 1, from: 0, to: 0 })
    assertDepth(page([]), null)
  }],
  ['the archive list states its own stored span and count', (m) => {
    const vm = pageOn(m, { startYear: DEPTH_YEAR, data: { listSource: 'archive', archive: { status: 'ok', record: ARCHIVE_RECORD }, archiveNames: NAMES } })
    const panel = panelOn(m, ARCHIVE_RECORD)

    assert.equal(vm.listEvents.length, 2)
    assertDepth(vm, { count: 2, from: 0, to: 172800 })
    assert.deepEqual(panel.covers, { from: panel.date(0), to: panel.date(172800) })
    assert.equal(panelOn(m, { ...ARCHIVE_RECORD, increments: [] }).covers, null)
  }],
  ['the list marks the rows of the types the race hid in the game\'s Events window', async (m) => {
    const queries = []
    const rows = [logRow({ id: 1, EventType: 3, Time: 0 }), logRow({ id: 2, EventType: 4, Time: 60 })]
    const database = databaseOf({ rows, hidden: [3], queries })
    const vm = pageOn(m, { database })

    await vm.runAsync('logEvents')
    assert.ok(queries.some((sql) => /FCT_HideEvents/.test(sql) && /GameID = 1/.test(sql) && /RaceID = 2/.test(sql)), 'the hidden types are not read for the race and save')
    assert.deepEqual(vm.logEvents.map((row) => vm.isHidden(row)), [true, false])
    const unknown = pageOn(m, { database: databaseOf({ rows, failHidden: true }) })

    await unknown.runAsync('logEvents')
    assert.equal(unknown.hiddenTypes, null)
    assert.deepEqual(unknown.logEvents.map((row) => unknown.isHidden(row)), [false, false], 'a hidden list that cannot be read marked rows')
  }],
]

const LOG_VIEW_MUTANTS = [
  { name: 'the list does not read the hidden types', load: { page: replacing('readHiddenTypes(this.database, this.GameID, this.RaceID)', 'Promise.resolve(null)') }, fails: ['the list marks the rows'] },
  { name: 'every row is marked hidden', load: { page: replacing('!!this.hiddenTypes && this.hiddenTypes.has(Number(event.EventType))', 'true') }, fails: ['the list marks the rows'] },
  { name: 'the depth is read from the first two rows only', load: { page: replacing('return logDepth(this.listEvents)', 'return logDepth(this.listEvents.slice(0, 2))') }, fails: ['the page states the log\'s span'] },
  { name: 'the archive panel states no span', load: { panel: { find: 'const depth = recordDepth(this.record)', replace: 'const depth = null' } }, fails: ['the archive list states its own'] },
]

const failedOf = async (m, entries = gameMasterChecks) => {
  const failed = []

  for (const [name, body] of entries) {
    try {
      await body(m)
    } catch (error) {
      failed.push({ name, error, message: error.message, valueFailure: kindOf(error) === 'assertion' && !isSubjectThrow(error) })
    }
  }

  return failed
}

const run = async () => {
  const { 'event-triage': triage, 'log-visit': visit } = await loadUtilities(['event-triage', 'log-visit'])
  let passed = 0
  let total = checks.length

  for (const { name, run: body } of checks) {
    try {
      await body({ triage, visit })
      passed++
    } catch (error) {
      console.log(`FAIL ${name}\n     ${error.message.split('\n').join('\n     ')}`)
    }
  }

  const triageFile = path.join(rendererDirectory, 'utilities', 'event-triage.js')
  const triageSource = fs.readFileSync(triageFile, 'utf8')
  const SWEPT_FAULTS = [
    { name: 'a combat-only type is dropped from Combat and falls into Other', find: '258, 287, 294, 297, 299, 300', replace: '258, 287, 294, 297, 300', fails: true },
    { name: 'control: the combat list in another order', find: '258, 287, 294', replace: '287, 258, 294', fails: false },
  ]

  for (const fault of mutating() ? SWEPT_FAULTS : []) {
    total++

    try {
      const planted = await loadUtilities(['event-triage'], { sources: { 'event-triage': plantedPatch('event-triage.js', triageSource, fault.find, fault.replace) } })

      try {
        sweptTypes({ triage: planted['event-triage'] })
      } catch (error) {
        if (!fault.fails || kindOf(error) !== 'assertion' || isSubjectThrow(error)) {
          throw error
        }

        passed++
        continue
      }

      if (fault.fails) {
        throw new Error('the check does not fail')
      }

      passed++
    } catch (error) {
      console.log(`FAIL mutant: ${fault.name}\n     ${error.message}`)
    }
  }

  const real = await loadGameMaster()
  const realFailed = await failedOf(real)

  total += gameMasterChecks.length
  passed += gameMasterChecks.length - realFailed.length
  realFailed.forEach(({ name, message }) => console.log(`FAIL ${name}\n     ${message.split('\n').join('\n     ')}`))

  const viewFailed = await failedOf(real, LOG_VIEW_CHECKS)

  total += LOG_VIEW_CHECKS.length
  passed += LOG_VIEW_CHECKS.length - viewFailed.length
  viewFailed.forEach(({ name, message }) => console.log(`FAIL ${name}\n     ${message.split('\n').join('\n     ')}`))

  for (const mutant of mutating() ? [...GAME_MASTER_MUTANTS, ...LOG_VIEW_MUTANTS] : []) {
    total++

    try {
      const failed = await failedOf(await loadGameMaster(mutant.load), [...gameMasterChecks, ...LOG_VIEW_CHECKS])
      const invalid = failed.find(({ valueFailure }) => !valueFailure)

      if (invalid) {
        throw invalid.error
      }

      const missing = mutant.fails.filter((start) => !failed.some(({ name, valueFailure }) => valueFailure && name.startsWith(start)))

      if (missing.length) {
        throw new Error(`the check does not fail: ${missing.join(', ')}`)
      }

      passed++
    } catch (error) {
      console.log(`FAIL mutant: ${mutant.name}\n     ${error.message}`)
    }
  }

  console.log(`${passed} of ${total} checks passed`)
  process.exitCode = passed === total ? 0 : 1
}

run()
