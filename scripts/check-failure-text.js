/*
  Checks the state and transport bindings of failed reads and writes, using errors from SQLite and Sequelize.

  bun scripts/check-failure-text.js [--no-mutations] [--part mutant:<N>|head]

*/
const fs = require('fs')
const path = require('path')
const { Database } = require('bun:sqlite')
const { loadModule, loadModules, instantiate } = require('./lib/page-loader')
const { runChild } = require('./lib/check-pool')
const { patched } = require('./lib/mutant-source')
const { endSection, runSections, printSection } = require('./lib/check-sections')

const root = path.resolve(__dirname, '..')
const RENDERER = path.join(root, 'src', 'renderer')
const STUBS = {
  'electron-store': 'export default class Config { get store() { return {} } set store(value) {} update(change) { this.store = change(this.store) } }',
  dayjs: 'const dayjs = () => ({}); dayjs.extend = () => {}; export default dayjs',
  'dayjs/plugin/utc.js': 'export default {}',
  romanum: 'export default { toNumeral: String }',
  'lodash/partition': 'export default (list, test) => list.reduce((parts, item) => { parts[test(item) ? 0 : 1].push(item); return parts }, [[], []])',
}

let failures = 0
let checks = 0

const check = (name, result) => {
  const ok = result === true

  checks++

  if (!ok) {
    failures++
  }

  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${ok ? '' : `  [${typeof result === 'string' ? result : 'false'}]`}`)
}

// The error of a save whose schema is damaged: the text of a table is changed in the file, so that SQLite reads `malformed database schema (FCT_Broken) - near "TABLX": syntax error` when it opens the table.
const brokenSchemaError = () => {
  const file = path.join(require('os').tmpdir(), `ae-broken-${process.pid}-${Date.now()}.db`)
  const made = new Database(file)

  made.exec('create table FCT_Broken (a integer)')
  made.close()

  const bytes = fs.readFileSync(file)

  bytes.write('TABLX', bytes.indexOf('CREATE TABLE FCT_Broken') + 7)
  fs.writeFileSync(file, bytes)

  const database = new Database(file)

  try {
    database.query('select * from FCT_Broken').all()
  } catch (error) {
    return error
  } finally {
    database.close()
    fs.rmSync(file, { force: true })
  }

  throw new Error('The damaged save did not fail')
}

// The errors of SQLite as the database gives them: a missing column and an ambiguous one, and a missing table.
const sqliteErrors = () => {
  const database = new Database(':memory:')
  const attempt = (sql) => {
    try {
      database.query(sql).all()
    } catch (error) {
      return error
    }

    throw new Error(`The read did not fail: ${sql}`)
  }

  const broken = brokenSchemaError()

  database.exec('create table FCT_Ship (ShipID integer, RaceID integer); create table FCT_Fleet (FleetID integer, RaceID integer); create table Other (Id integer); create trigger Rule before update on Other begin select * from FCT_Ship join Other using (RaceID); end; create view Joined as select * from FCT_Ship join Other using (RaceID);')

  const errors = { column: attempt('select FCT_Ship.CurrentCrew from FCT_Ship'), table: attempt('select 1 from FCT_Colony'), ambiguous: attempt('select RaceID from FCT_Ship join FCT_Fleet'), trigger: attempt('update Other set Id = 1'), joined: attempt('select * from Joined'), broken }

  database.close()

  return errors
}

const ERRORS = sqliteErrors()
const failing = (error) => ({ query: () => Promise.reject(error), close: () => {} })

const FILES = {
  'utilities/load-tracking': 'utilities/load-tracking.js',
  'utilities/economy-notes': 'utilities/economy-notes.js',
  'utilities/fleet-stations': 'utilities/fleet-stations.js',
  'utilities/recovery-ledger': 'utilities/recovery-ledger.js',
  'utilities/route-desires': 'utilities/route-desires.js',
  'utilities/history-milestones': 'utilities/history-milestones.js',
  'store/empires': 'store/empires.js',
  'store/freshness': 'store/freshness.js',
  'store/capabilities': 'store/capabilities.js',
  'mixins/world-tags': 'mixins/world-tags.js',
  'pages/notebook': 'pages/notebook.vue',
  'pages/map': 'pages/map.vue',
  'components/page/UnsupportedSave': 'components/page/UnsupportedSave.vue',
  'components/log/ArchivePanel': 'components/log/ArchivePanel.vue',
  'utilities/provenance': 'utilities/provenance.js',
  'web-error': '../../scripts/web/shims/web-error.js',
  'utilities/database': 'utilities/database.js',
  'utilities/features': 'utilities/features.js',
  'web-middleware': '../../scripts/web/database-middleware.js',
}

const textsOf = () => Object.fromEntries(Object.entries(FILES).map(([name, file]) => [name, fs.readFileSync(path.join(RENDERER, file), 'utf8')]))

// The map page's packages and its theme, as stand-ins that draw nothing.
const MAP_STUBS = {
  vue: 'export default { observable: (value) => value }',
  cytoscape: 'const cytoscape = () => ({}); cytoscape.use = () => {}; export default cytoscape',
  'cytoscape-cxtmenu': 'export default {}',
  'cytoscape-fcose': 'export default {}',
  'cytoscape-cola': 'export default {}',
  'lodash/groupBy': 'export default () => ({})',
}
const MAP_MODULES = {
  'utilities/appearance': 'export const activeAppearance = () => ({})\nexport const MAP_MENU = { fillAlpha: 0.88, activeSlot: 2, activeAlpha: 0.9 }',
  'utilities/appearance-font': 'export const fontRoles = () => ({})\nexport const whenFontsReady = () => Promise.resolve()',
  'components/charts/theme': 'export const chartTheme = () => ({}); export const mapFont = () => ({}); export const markerPoints = () => null; export const seriesIdentity = () => null; export const withAlpha = (color) => color',
}

const load = (name, sources) => loadModule(name, { stubs: { ...STUBS, ...MAP_STUBS }, sources, modules: { '../../package.json': 'export const version = "0.0.0"', ...MAP_MODULES } })

// The statements of one run: [key, label, test], each test a function giving true or a text of what is wrong.
const statementsOf = async (sources) => {
  const statements = []
  const add = (key, label, test) => statements.push([key, label, test])
  const loaded = {}
  const get = async (name) => (loaded[name] = loaded[name] || (await load(name, sources)))
  const params = { GameID: 1, RaceID: 1 }
  const each = Object.entries(ERRORS)

  add('tracked', 'a tracked read records its failed state under its key', async () => {
    const { tracked } = await get('utilities/load-tracking')
    const problems = []

    for (const [kind, error] of each) {
      const host = { loadErrors: {}, $set: (target, key, value) => { target[key] = value } }

      await tracked('read', () => Promise.reject(error)).call(host).catch(() => {})

      if (!Object.hasOwn(host.loadErrors, 'read')) {
        problems.push(`${kind}: no failed read state is kept`)
      }
    }

    return problems.length ? problems.join('; ') : true
  })

  const loaders = [
    ['notes', 'utilities/economy-notes', 'loadNoteObjects'],
    ['stations', 'utilities/fleet-stations', 'loadStationObjects'],
    ['recovery', 'utilities/recovery-ledger', 'loadRecoveryObjects'],
    ['desires', 'utilities/route-desires', 'loadDesireObjects'],
    ['milestones', 'utilities/history-milestones', 'loadObjects'],
  ]

  for (const [key, name, loader] of loaders) {
    add(key, `${name}: an object read that fails records the failure`, async () => {
      const module = await get(name)
      const problems = []

      for (const [kind, error] of each) {
        const { failed } = await module[loader](failing(error), params)

        if (Object.keys(failed).length === 0) {
          problems.push(`${kind}: no failure is kept`)
        }
      }

      return problems.length ? [...new Set(problems)].join('; ') : true
    })
  }

  add('wrapped-file', 'a file error that Sequelize wraps is shown as it is, by the empire list and by a tracked read', async () => {
    const { actions } = await get('store/empires')
    const { tracked } = await get('utilities/load-tracking')
    const { ConnectionError, DatabaseError } = require('sequelize')
    const text = "EACCES: permission denied, open 'P:/Saves/FCT_Fleet.db'"
    const file = Object.assign(new Error(text), { code: 'EACCES' })
    const problems = []
    const logged = console.error

    console.error = () => {}

    try {
      for (const [kind, error] of [['a connection error', new ConnectionError(file)], ['a database error', new DatabaseError(file)]]) {
        const committed = []

        await actions.load({ commit: (...args) => committed.push(args), dispatch: async () => true, state: { games: [] }, rootState: { database: failing(error) }, rootGetters: { config: { get: () => false } } })

        const host = { loadErrors: {}, $set: (target, key, value) => { target[key] = value } }

        await tracked('read', () => Promise.reject(error)).call(host).catch(() => {})

        if (!committed.length || committed[0][1] !== text) {
          problems.push(`${kind}: the list says "${committed.length ? committed[0][1] : 'nothing'}"`)
        }

        if (host.loadErrors.read !== text) {
          problems.push(`${kind}: the read says "${host.loadErrors.read}"`)
        }
      }
    } finally {
      console.error = logged
    }

    return problems.length ? problems.join('; ') : true
  })

  // The web mode carries an error over HTTP: the middleware answers with a body (`errorBody`) and the page's shim throws a new error from it (`webError`).
  add('web-transport', 'web transport preserves SQLite error codes and passes through a wrapped file error', async () => {
    const Module = require('module')
    const middleware = new Module(path.join(root, 'scripts', 'web', 'database-middleware.js'), module)

    middleware.filename = middleware.id
    middleware.paths = Module._nodeModulePaths(path.dirname(middleware.filename))
    middleware._compile(sources['web-middleware'], middleware.filename)

    const { webError } = await loadModule('web-error', { directory: path.join(root, 'scripts', 'web', 'shims'), sources: { 'web-error': sources['web-error'] } })
    const { failureWords } = await get('utilities/provenance')
    const { ConnectionError } = require('sequelize')
    const problems = []
    const logged = console.error
    const over = (error) => webError('/query', JSON.parse(JSON.stringify(middleware.exports.errorBody(error))))
    const file = Object.assign(new Error("EACCES: permission denied, open 'P:/Saves/FCT_Fleet.db'"), { code: 'EACCES' })

    console.error = () => {}

    try {
      for (const [kind, error] of each) {
        if (over(error).code !== error.code) {
          problems.push(`${kind}: the transported SQLite code is lost`)
        }
      }

      const sent = failureWords(over(new ConnectionError(file)))

      if (!sent.includes(file.message)) {
        problems.push(`a file error says "${sent}"`)
      }
    } finally {
      console.error = logged
    }

    return problems.length ? problems.join('; ') : true
  })

  // A save that is full or locked: SQLite says so without a name, and the map's save shows it in words.
  add('map-save-full', 'the map reports a failed write for a full disk or locked table', async () => {
    const options = (await get('pages/map')).default
    const logged = console.error
    const cases = [['SQLITE_FULL', 'database or disk is full'], ['SQLITE_LOCKED', 'database table is locked']]

    console.error = () => {}

    try {
      for (const [code, message] of cases) {
        const shown = []
        const failure = Object.assign(new Error(`${code}: ${message}`), { code })
        const database = { transaction: (work) => work(null), query: () => Promise.reject(failure) }
        const vm = instantiate(options, { $store: { getters: {}, state: {} }, database, GameID: 1, RaceID: 1, data: { movedIds: [7], graphPositions: () => ({ 7: { x: 5, y: 5 } }), activateSnackbar: (snack) => shown.push(snack), saveDialog: true, systems: [] } })

        await vm.savePositions()

        if (shown.length !== 1 || shown[0].color !== 'error') {
          return `${code} shows ${JSON.stringify(shown)}`
        }
      }
    } finally {
      console.error = logged
    }

    return true
  })

  // A save left with a hot journal (a writer killed mid-transaction, as a game that stops mid-save): the default build's read-only open cannot roll it back, so the read is refused with SQLite's read-only error. It is named as the journal there, never as a read-only file, and leaves the save and its journal as they were; the build that writes Save positions keeps the read-only wording, since a write of its own can meet a read-only file.
  add('save-journal', 'a save with a hot journal is named as the journal in the default build and as read-only in the build that writes, and the read changes neither file', async () => {
    const file = path.join(require('os').tmpdir(), `ae-journal-${process.pid}-${Date.now()}.db`)
    const journal = `${file}-journal`
    const made = new Database(file)

    made.exec('create table FCT_Game (GameID integer, Pad blob); with recursive n(i) as (select 1 union all select i + 1 from n where i < 600) insert into FCT_Game select i, randomblob(4000) from n')
    made.close()

    const graph = (on) => loadModules(['utilities/database', 'utilities/provenance'], { stubs: { ...STUBS, ...MAP_STUBS, sequelize: `import { createRequire } from 'module'; const sequelize = createRequire(${JSON.stringify(`${root}/`)})('sequelize'); export const Model = sequelize.Model; export const Sequelize = sequelize.Sequelize; export default sequelize` }, sources: { 'utilities/database': sources['utilities/database'], 'utilities/provenance': sources['utilities/provenance'], 'utilities/features': sources['utilities/features'].replace(/^ {2}positionsAsSqlFile: [^,\n]+,$/m, `  positionsAsSqlFile: ${on},`) } })
    const log = console.log
    let database

    try {
      await runChild(__filename, ['--plant-journal', file])

      if (!fs.existsSync(journal) || fs.statSync(journal).size === 0) {
        return 'the planted writer left no journal'
      }

      const before = [fs.readFileSync(file), fs.readFileSync(journal)]
      const fileBuild = await graph(true)
      const writeBuild = await graph(false)

      console.log = () => {}
      database = fileBuild['utilities/database'].resetDatabase(file)

      const error = await database.query('select GameID from FCT_Game').then(() => null, (failure) => failure)

      if (!error) {
        return 'the read of a save with a hot journal succeeded'
      }

      const { failureWords, SAVE_JOURNAL_WORDS } = fileBuild['utilities/provenance']

      if (failureWords(error) !== SAVE_JOURNAL_WORDS) {
        return `the default build says "${failureWords(error)}"`
      }

      if (writeBuild['utilities/provenance'].failureWords(error) === SAVE_JOURNAL_WORDS) {
        return 'the build that writes names a read-only file as a journal'
      }

      if (!before[0].equals(fs.readFileSync(file)) || !before[1].equals(fs.readFileSync(journal))) {
        return 'the read changed the save or its journal'
      }

      return true
    } finally {
      console.log = log

      if (database) {
        await database.close().catch(() => {})
      }

      fs.rmSync(file, { force: true })
      fs.rmSync(journal, { force: true })
    }
  })

  // Fire the intercepted read timeout, then check the rejection and console diagnostic.
  add('timeout', 'a query rejects at the read timeout and logs its statement', async () => {
    const { resetDatabase } = await loadModule('utilities/database', { stubs: { ...STUBS, ...MAP_STUBS, sequelize: `import { createRequire } from 'module'; const sequelize = createRequire(${JSON.stringify(`${root}/`)})('sequelize'); export const Model = sequelize.Model; export const Sequelize = sequelize.Sequelize; export default sequelize` }, sources: { 'utilities/database': sources['utilities/database'] } })
    const { tracked } = await get('utilities/load-tracking')
    const file = path.join(require('os').tmpdir(), `ae-timeout-${process.pid}-${Date.now()}.db`)
    const made = new Database(file)

    made.exec('create table FCT_System (SystemID integer)')
    made.close()

    const timers = []
    const { setTimeout: realTimeout } = globalThis
    const logged = console.error
    const log = console.log
    const kept = []
    let database

    console.log = () => {}
    console.error = (...said) => kept.push(said.join(' '))
    globalThis.setTimeout = (callback, delay, ...rest) => (delay === 60000 ? timers.push(callback) : realTimeout(callback, delay, ...rest))

    try {
      database = resetDatabase(file)

      const host = { loadErrors: {}, $set: (target, key, value) => { target[key] = value } }
      const pending = tracked('systems', () => database.query('select FCT_System.SystemID from FCT_System')).call(host).catch((error) => error)

      timers[0]()

      const error = await pending
      if (!(error instanceof Error) || !/\b60\s*s\b/.test(host.loadErrors.systems)) {
        return 'the read did not reject with the timeout duration'
      }

      if (!kept.some((text) => /select FCT_System.SystemID from FCT_System/.test(text))) {
        return 'the statement is not on the console'
      }

      return true
    } finally {
      globalThis.setTimeout = realTimeout
      console.error = logged
      console.log = log
      await database.close().catch(() => {})
      fs.rmSync(file, { force: true })
    }
  })

  add('empires', 'the empire list that cannot be read says so in words', async () => {
    const { actions } = await get('store/empires')
    const problems = []
    const logged = console.error

    console.error = () => {}

    try {
      for (const [kind, error] of each) {
        const committed = []

        await actions.load({ commit: (...args) => committed.push(args), dispatch: async () => true, state: { games: [] }, rootState: { database: failing(error) }, rootGetters: { config: { get: () => false } } })

        if (committed.length !== 1 || committed[0][0] !== 'failed') {
          problems.push(`${kind}: commits ${JSON.stringify(committed)}`)
        }
      }
    } finally {
      console.error = logged
    }

    return problems.length ? problems.join('; ') : true
  })

  add('freshness', 'the probe of the save that fails says so in words', async () => {
    const { actions } = await get('store/freshness')
    const problems = []

    for (const [kind, error] of each) {
      const committed = []

      await actions.probe({ commit: (...args) => committed.push(args), state: { generation: 1 }, rootState: { database: failing(error) } })

      if (committed.length !== 1 || committed[0][0] !== 'refreshFailed') {
        problems.push(`${kind}: commits ${JSON.stringify(committed)}`)
      }
    }

    return problems.length ? problems.join('; ') : true
  })

  add('preflight', 'the capability check of the save that fails says so in words', async () => {
    const { actions } = await get('store/capabilities')
    const problems = []
    const logged = console.error

    console.error = () => {}

    try {
      for (const [kind, error] of each) {
        const committed = []
        const database = failing(error)

        await actions.retry({ commit: (...args) => committed.push(args), getters: { refused: false }, rootState: { database, freshness: { generation: 1 } } })

        const failed = committed.find(([mutation]) => mutation === 'failed')
        if (!failed) {
          problems.push(`${kind}: commits ${JSON.stringify(committed.map(([mutation]) => mutation))}`)
        }
      }
    } finally {
      console.error = logged
    }

    return problems.length ? problems.join('; ') : true
  })

  const pickers = [
    ['world-tags', 'the world tags', 'mixins/world-tags', 'tagBodiesRead', { tagBodyIds: [], tagSystemId: 1 }],
    ['notebook', 'the notebook', 'pages/notebook', 'bodiesRead', { bodyIds: [], pickedSystemId: 1 }],
  ]

  for (const [key, label, name, read, data] of pickers) {
    add(key, `${label}: a body read that fails keeps its error in words`, async () => {
      const options = (await get(name)).default
      const problems = []

      for (const [kind, error] of each) {
        const vm = instantiate(options, { $store: { getters: {}, state: {} }, database: failing(error), GameID: 1, RaceID: 1, data })
        const bundle = await vm.runAsync(read)
        if (!bundle || bundle.bodies !== null) {
          problems.push(`${kind}: reads ${JSON.stringify(bundle && bundle.bodies)}`)
        }
      }

      return problems.length ? problems.join('; ') : true
    })
  }

  add('archive-failures', 'the Game Log archive lists its stored failed captures', async () => {
    const options = (await get('components/log/ArchivePanel')).default
    const stored = each.map(([, error]) => ({ t: 100, at: 1, reason: `${error.code || 'SQLITE_ERROR'}: ${error.message}` }))
    const vm = instantiate(options, { $store: { getters: {}, state: {} }, data: { record: { failures: stored } } })

    return vm.failures.length === stored.length ? true : `lists ${vm.failures.length} of ${stored.length} failures`
  })

  // The write of Save Positions on saves that cannot take it: the columns are not there, or a rule of the table refuses the value.
  add('map-save', 'the map reports positions that could not be saved', async () => {
    const options = (await get('pages/map')).default
    const logged = console.error
    const problems = []
    const saves = [
      ['a missing column', 'create table FCT_RaceSysSurvey (GameID integer, RaceID integer, SystemID integer);'],
      ['a rule of the table', 'create table FCT_RaceSysSurvey (GameID integer, RaceID integer, SystemID integer, Xcor integer check (Xcor < 100), Ycor integer); insert into FCT_RaceSysSurvey values (1, 1, 7, 5, 5);'],
      ['a missing table', 'create table Other (Id integer);'],
      ['two columns that must differ', 'create table FCT_RaceSysSurvey (GameID integer, RaceID integer, SystemID integer, Xcor integer, Ycor integer, unique (Xcor, Ycor)); insert into FCT_RaceSysSurvey values (1, 1, 2, 500, 500); insert into FCT_RaceSysSurvey values (1, 1, 7, 5, 5);'],
      ['a column the save computes', 'create table FCT_RaceSysSurvey (GameID integer, RaceID integer, SystemID integer, Xcor integer generated always as (1) virtual, Ycor integer); insert into FCT_RaceSysSurvey (GameID, RaceID, SystemID, Ycor) values (1, 1, 7, 5);'],
      ['a survey that is a view', 'create table Base (GameID integer, RaceID integer, SystemID integer, Xcor integer, Ycor integer); create view FCT_RaceSysSurvey as select * from Base;'],
      ['a trigger that joins on a column', 'create table FCT_RaceSysSurvey (GameID integer, RaceID integer, SystemID integer, Xcor integer, Ycor integer); create table Other (Id integer); insert into FCT_RaceSysSurvey values (1, 1, 7, 5, 5); create trigger Rule before update on FCT_RaceSysSurvey begin select * from FCT_RaceSysSurvey join Other using (RaceID); end;'],
      ['a link that does not match', 'create table FCT_System (SystemID integer, Name text); create table FCT_RaceSysSurvey (GameID integer, RaceID integer, SystemID integer, Xcor integer references FCT_System (SystemID), Ycor integer); insert into FCT_RaceSysSurvey values (1, 1, 7, null, 5); pragma foreign_keys = on;'],
    ]

    console.error = () => {}

    try {
      for (const [kind, schema] of saves) {
        const raw = new Database(':memory:')

        raw.exec(schema)

        const database = { transaction: (work) => work(null), query: async (sql) => [raw.query(sql).all()] }
        const shown = []
        const vm = instantiate(options, { $store: { getters: {}, state: {} }, database, GameID: 1, RaceID: 1, data: { movedIds: [7], graphPositions: () => ({ 7: { x: 500, y: 500 } }), activateSnackbar: (snack) => shown.push(snack), saveDialog: true, systems: [] } })

        await vm.savePositions()
        raw.close()

        if (shown.length !== 1 || shown[0].color !== 'error') {
          problems.push(`${kind}: shows ${JSON.stringify(shown)}`)
        }
      }
    } finally {
      console.error = logged
    }

    return problems.length ? problems.join('; ') : true
  })

  add('refused', 'the refused-save list carries both absent fields', async () => {
    const options = (await get('components/page/UnsupportedSave')).default
    const vm = instantiate(options, { $store: { getters: {}, state: {} }, data: { line: { reason: 'pre-3.0', missing: ['FCT_Ship.ShippingLineID', 'FCT_Fleet.NoMovement'] }, status: 'ready' } })
    const listed = vm.missingWords

    return Array.isArray(listed) && listed.length === 2 ? true : `lists ${JSON.stringify(listed)}`
  })

  return statements
}

const MUTATIONS = [
  { name: 'the web mode sends no code of the error', file: 'web-middleware', find: '...(code === undefined ? {} : { code })', replace: '...{}', fails: ['web-transport'] },
  { name: 'the web mode throws a new error without the code', file: 'web-error', find: 'if (body && body.code !== undefined && body.code !== null) {', replace: 'if (false) {', fails: ['web-transport'] },
  { name: 'a file error that Sequelize wraps is worded as a database error', file: 'utilities/provenance', find: 'if (codesOf(error).some((code) => !/^SQLITE/.test(code))) {', replace: 'if (false) {', fails: ['wrapped-file'] },
  { name: 'a hot journal is worded as a read-only save in the default build', file: 'utilities/provenance', find: '() => (FEATURES.positionsAsSqlFile ? SAVE_JOURNAL_WORDS : \'the save is read-only\')', replace: '() => \'the save is read-only\'', fails: ['save-journal'] },
]
const MUTANTS = MUTATIONS.map((mutation, index) => ({ id: `mutant:${index}`, ...mutation }))

const run = async (sources, keys) => {
  const results = []

  for (const [key, label, test] of await statementsOf(sources)) {
    if (!keys || keys.includes(key)) {
      results.push([key, label, await test()])
    }
  }

  return results
}

const checkHead = async () => {
  console.log('\nFailure text: what a read that fails says on screen, on a database that fails as SQLite does')

  for (const [, label, result] of await run(textsOf(), null)) {
    check(label, result)
  }
}

const checkMutant = async (mutant) => {
  const sources = textsOf()

  try {
    sources[mutant.file] = patched(FILES[mutant.file], sources[mutant.file], mutant.find, mutant.replace)
  } catch (error) {
    check(`mutation caught: ${mutant.name}`, `invalid mutant: ${error.message}`)

    return
  }

  const results = await run(sources, mutant.fails)
  const missed = mutant.fails.filter((key) => !results.some(([name, , result]) => name === key && result !== true))

  check(`mutation caught: ${mutant.name}`, missed.length ? `these checks did not fail: ${missed.join(', ')}` : true)
}

const parseArguments = (argv) => {
  const options = { part: null, mutations: true, plant: null }

  for (let index = 0; index < argv.length; index++) {
    if (argv[index] === '--part') {
      options.part = argv[++index]
    } else if (argv[index] === '--plant-journal') {
      options.plant = argv[++index]
    } else if (argv[index] === '--no-mutations') {
      options.mutations = false
    } else if (argv[index] === '--no-saves') {
      continue
    } else {
      console.error(`Unknown argument: ${argv[index]}`)
      process.exit(2)
    }
  }

  return options
}

const main = async () => {
  const options = parseArguments(process.argv.slice(2))

  // The writer of the save-journal case: a transaction big enough to spill its pages to the file, so its journal is synced and hot, ended by the process being killed as a game that stops mid-save is.
  if (options.plant !== null) {
    const writer = new Database(options.plant)

    writer.exec('PRAGMA cache_size = 2')
    writer.exec('BEGIN')
    writer.exec('update FCT_Game set Pad = randomblob(4000)')
    process.kill(process.pid, 'SIGKILL')
  }

  if (options.part !== null) {
    const mutant = MUTANTS.find(({ id }) => id === options.part)

    if (options.part === 'head') {
      await checkHead()
    } else if (mutant) {
      await checkMutant(mutant)
    } else {
      throw new Error(`No part is named ${options.part}`)
    }

    endSection(checks, failures)
  }

  const wanted = options.mutations ? MUTANTS : []
  const sections = await runSections(__filename, [{ args: ['--part', 'head'], weight: 10 }, ...wanted.map(({ id }) => ({ args: ['--part', id], weight: 3 }))])
  let at = 0
  const printed = () => {
    const counts = printSection(sections[at++])

    checks += counts.checks
    failures += counts.failures
  }

  printed()

  if (wanted.length) {
    console.log('\nMutations: each must fail the checks it names')
    wanted.forEach(printed)
  }

  console.log(`\n${checks - failures} of ${checks} checks passed`)
  process.exit(failures ? 1 : 0)
}

main().catch((error) => {
  console.error(error)
  process.exit(2)
})
