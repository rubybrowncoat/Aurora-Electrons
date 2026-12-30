/*
  Checks the Galaxy Map's Save positions in both states of the `positionsAsSqlFile` switch (src/renderer/utilities/features.js): the SQL file of src/renderer/utilities/map-positions.js (`positionsSql`) against the database write (`savePositions`) on copies of the fixture save, and the map page (pages/map.vue) that chooses between them.

  bun scripts/check-positions-sql.js [--no-mutations] [mutant:<N> ...]

  What is held:
  - the file is one transaction that both tools accept: `BEGIN TRANSACTION;` its first line and `COMMIT;` its last, with only comments, blank lines and one UPDATE per moved system between;
  - applied as the sqlite3 command line runs it (the whole text through SQLite's exec, which stops at the first error as `-bail` does), the file leaves the race's survey rows exactly as the database write through Sequelize leaves another copy, and both equal the rows worked out by hand: the moved systems at their rounded places, every other row of the table (the other races' rows of the same systems among them) as it was. No other game can share a row: the table's key is the race and the system, and a race belongs to one game;
  - applied as DB Browser for SQLite's Execute SQL runs a script (its two blanking rules for a leading `BEGIN TRANSACTION;` and a trailing `COMMIT;`, then the statements inside its own savepoint, released by Write Changes), the file runs without an error and sets the same rows;
  - system names with quotes, semicolons, newlines, carriage returns, line separators and `--` stay inside their comment lines: the file still sets only the moved rows, and the game table keeps its row;
  - switch off: the dialog's primary action writes the moved systems through the database, rounded, and saves no file; switch on: it saves the file through the `save-text` channel with the default name `map-positions-<GameID>-<RaceID>-<GameTime>.sql`, writes nothing to the database, leaves the moved systems as they are and closes the dialog, and a canceled save leaves the dialog open; the page's guide state carries the switch;
  - the switch is on by default (the file); the build switch AE_POSITIONS_WRITE=1 of scripts/build-variant.mjs, applied as a define by esbuild as Vite applies it, turns it off (the write) and any other value leaves it on; a development build's page query turns it on or off by name and ignores unknown names, and a production build or a check ignores the query;
  - prose links, on fixture text: UiProse draws `[[link:https://…|words]]` as an ExternalLink (inline and inside `[[br]]` steps), leaves any other address as text, ExternalLink opens it through the system browser, and the plain-text projections keep the words. No product copy is asserted.

  The expected rows are written out here by hand from the fixture's stored rows; the other races' rows come from the save through SQL. The page runs through scripts/lib/page-loader.js and its dialog is rendered in-process by scripts/lib/vue-render.js. Each planted fault rewrites one line of a copy of the module, the page, the prose renderer or the switch and must make a check it names fail by a wrong value; `mutant:<N>` runs only that fault. Exit code 1 when a check fails.
*/
const fs = require('fs')
const os = require('os')
const path = require('path')
const { createRequire } = require('module')
const { Database } = require('bun:sqlite')
const { assert, runChecks, judged, caughtBy, through, boundary } = require('./lib/fault-credit')
const { mutating: mayPlant, refusePlanting } = require('./lib/no-mutations')
const { loadModule, loadModules, instantiate } = require('./lib/page-loader')
const { loadUtilities } = require('./lib/utilities')
const { renderTree, treeOf, attrsOf } = require('./lib/vue-render')
const { patched } = require('./lib/mutant-source')
const { FIXTURE, fixturePath } = require('./lib/fixtures')
const { moduleTree } = require('./lib/module-files')

const root = path.resolve(__dirname, '..')
const requireHere = createRequire(`${root}/`)
const renderer = path.join(root, 'src', 'renderer')
const FILES = {
  'utilities/map-positions': path.join(renderer, 'utilities', 'map-positions.js'),
  'utilities/features': path.join(renderer, 'utilities', 'features.js'),
  'pages/map': path.join(renderer, 'pages', 'map.vue'),
  'utilities/label-ref': path.join(renderer, 'utilities', 'label-ref.js'),
  'build-variant': path.join(root, 'scripts', 'build-variant.mjs'),
  'components/help/UiProse': path.join(renderer, 'components', 'help', 'UiProse.vue'),
  'utilities/database': path.join(renderer, 'utilities', 'database.js'),
  'builder-config': path.join(root, 'builder.config.js'),
}

const GAME = FIXTURE.gameId
const RACE = FIXTURE.raceId
// Four systems of the race that other races know too (785 and 786 in the fixture), at places that test the rounding: halves go up, as Math.round does, and a tiny negative is zero.
const POSITIONS = {
  21805: { x: 12.5, y: -2.5 },
  21813: { x: 1000.49, y: -0.51 },
  21834: { x: -140.5, y: 7 },
  21800: { x: 3.4999, y: -1e-9 },
}
const IDS = Object.keys(POSITIONS)
// The rows the write must leave, worked out by hand from POSITIONS.
const EXPECTED = { 21805: [13, -2], 21813: [1000, -1], 21834: [-140, 7], 21800: [3, 0] }
const NAMES = { 21805: '99 Ceti', 21813: 'Sigma Draconis', 21834: '105 Herculis', 21800: 'Pallas' }
const HOSTILE = {
  21805: "Ceti'); DROP TABLE FCT_Game; --",
  21813: 'Sigma\nUPDATE FCT_RaceSysSurvey SET Xcor = 999999;',
  21834: 'Herculis\r\nDELETE FROM FCT_Game;',
  21800: 'Pal\u2028las -- ; */ \u0085 UPDATE FCT_RaceSysSurvey SET Ycor = 1;',
}

// ---- The saves ---------------------------------------------------------------------------------------------------------

const sqlite = () => requireHere('sqlite3')

const open = (file) => new Promise((resolve, reject) => {
  const handle = new (sqlite().Database)(file, (error) => (error ? reject(error) : resolve(handle)))
})

const exec = (handle, sql) => new Promise((resolve, reject) => handle.exec(sql, (error) => (error ? reject(error) : resolve())))

const close = (handle) => new Promise((resolve) => handle.close(() => resolve()))

const rowsOf = (file) => {
  const handle = new Database(file, { readonly: true })

  try {
    return handle.query('select GameID, RaceID, SystemID, Xcor, Ycor from FCT_RaceSysSurvey order by GameID, RaceID, SystemID').all()
  } finally {
    handle.close()
  }
}

const gameRows = (file) => {
  const handle = new Database(file, { readonly: true })

  try {
    return handle.query('select count(*) as n from FCT_Game').get().n
  } finally {
    handle.close()
  }
}

// The scratch folder with a base copy of the fixture; each case copies the base.
const makeBase = async () => {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'ae-positions-sql-'))
  const base = path.join(directory, 'base.db')

  fs.copyFileSync(fixturePath(), base)

  let count = 0
  const copy = () => {
    const file = path.join(directory, `copy-${++count}.db`)

    fs.copyFileSync(base, file)

    return file
  }

  const remove = () => {
    for (const name of fs.readdirSync(directory)) {
      fs.unlinkSync(path.join(directory, name))
    }

    fs.rmdirSync(directory)
  }

  return { base, copy, remove, original: rowsOf(base) }
}

// The rows the moved systems must leave: the original rows with the race's moved systems at their expected places.
const expectedRows = (original) => original.map((row) => (row.GameID === GAME && row.RaceID === RACE && EXPECTED[row.SystemID] ? { ...row, Xcor: EXPECTED[row.SystemID][0], Ycor: EXPECTED[row.SystemID][1] } : row))

// The file applied as the sqlite3 command line applies `sqlite3 -bail AuroraDB.db ".read file.sql"`: every statement in order, stopping at the first error.
const applyAsCli = async (file, text) => {
  const handle = await open(file)

  try {
    await exec(handle, text)
  } catch (error) {
    assert.fail(`the file fails as the sqlite3 command line runs it: ${error.message}`)
  } finally {
    await close(handle)
  }
}

// The file applied as DB Browser for SQLite's Execute SQL runs it: a leading `BEGIN TRANSACTION;` and a trailing `COMMIT;` blanked out (its two rules, with the same lengths), the statements inside its savepoint, and Write Changes releasing the savepoint.
const applyAsDb4s = async (file, text) => {
  const blanked = text.replace(/^(\s*)BEGIN TRANSACTION;/i, (_match, lead) => `${lead}${' '.repeat(18)}`).replace(/COMMIT;(\s*)$/i, (_match, tail) => `${' '.repeat(7)}${tail}`)
  const handle = await open(file)

  try {
    await exec(handle, 'SAVEPOINT "RESTOREPOINT";')
    await exec(handle, blanked)
    await exec(handle, 'RELEASE "RESTOREPOINT";')
  } catch (error) {
    assert.fail(`the file fails as DB Browser for SQLite runs it: ${error.message}`)
  } finally {
    await close(handle)
  }
}

// The database write through Sequelize, as the page makes it.
const applyAsWrite = async (file, mod) => {
  const { Sequelize } = requireHere('sequelize')
  const database = new Sequelize({ dialect: 'sqlite', storage: file, logging: false })

  try {
    await through('the utility savePositions', () => mod.savePositions(database, { GameID: GAME, RaceID: RACE, ids: IDS, positions: POSITIONS }))
  } finally {
    await database.close()
  }
}

// The UPDATE lines of a file as [GameID, RaceID, SystemID, Xcor, Ycor], and every other line that is not a comment or blank.
const UPDATE = /^UPDATE FCT_RaceSysSurvey SET Xcor = (-?\d+), Ycor = (-?\d+) WHERE GameID = (\d+) AND RaceID = (\d+) AND SystemID = (\d+);$/
const linesOf = (text) => {
  const lines = text.split('\n')
  const updates = lines.filter((line) => UPDATE.test(line)).map((line) => { const [, x, y, game, race, system] = UPDATE.exec(line); return [Number(game), Number(race), Number(system), Number(x), Number(y)] })
  const other = lines.filter((line) => line !== '' && !line.startsWith('-- ') && !UPDATE.test(line) && line !== 'BEGIN TRANSACTION;' && line !== 'COMMIT;')

  return { lines, updates, other }
}

const sorted = (list) => [...list].sort((a, b) => a[2] - b[2])
const expectedUpdates = (game = GAME, race = RACE) => sorted(IDS.map((id) => [game, race, Number(id), ...EXPECTED[id]]))

// ---- The page ----------------------------------------------------------------------------------------------------------

const STUBS = {
  'electron-store': 'export default class Config { get store() { return {} } set store(value) {} update(change) { this.store = change(this.store) } }',
  dayjs: 'const dayjs = () => ({}); dayjs.extend = () => {}; export default dayjs',
  'dayjs/plugin/utc.js': 'export default {}',
  romanum: 'export default { toNumeral: String }',
  'lodash/partition': 'export default (list, test) => list.reduce((parts, item) => { parts[test(item) ? 0 : 1].push(item); return parts }, [[], []])',
  vue: 'export default { observable: (value) => value }',
  cytoscape: 'const cytoscape = () => ({}); cytoscape.use = () => {}; export default cytoscape',
  'cytoscape-cxtmenu': 'export default {}',
  'cytoscape-fcose': 'export default {}',
  'cytoscape-cola': 'export default {}',
  'lodash/groupBy': 'export default () => ({})',
  electron: 'export const ipcRenderer = { invoke: (...args) => globalThis.__positionsIpc(...args) }; export const shell = { openExternal: (url) => globalThis.__positionsOpened.push(url) }',
}
const MODULES = {
  '../../package.json': 'export const version = "0.0.0"',
  'utilities/appearance': 'export const activeAppearance = () => ({})\nexport const MAP_MENU = { fillAlpha: 0.88, activeSlot: 2, activeAlpha: 0.9 }',
  'utilities/appearance-font': 'export const fontRoles = () => ({})\nexport const whenFontsReady = () => Promise.resolve()',
  'components/charts/theme': 'export const chartTheme = () => ({}); export const mapFont = () => ({}); export const markerPoints = () => null; export const seriesIdentity = () => null; export const withAlpha = (color) => color',
}

// The app's database module with the real Sequelize and sqlite3, as the app opens a save.
const DATABASE_STUBS = { ...STUBS, sequelize: `import { createRequire } from 'module'; const sequelize = createRequire(${JSON.stringify(`${root}/`)})('sequelize'); export const Model = sequelize.Model; export const Sequelize = sequelize.Sequelize; export default sequelize` }

// The switch's text with its default forced `on` or off, for the checks of the page in either state.
const switched = (text, on) => {
  const pattern = /^ {2}positionsAsSqlFile: [^,\n]+,$/m

  if ((text.match(new RegExp(pattern.source, 'gm')) || []).length !== 1) {
    throw new Error('the switch positionsAsSqlFile is not one line of features.js')
  }

  return text.replace(pattern, `  positionsAsSqlFile: ${on},`)
}

// The defines a build gives the renderer for an environment, from scripts/build-variant.mjs as it is (or planted).
const variantDefinesOf = async (text, env) => (await import(moduleTree()(text, 'build-variant'))).variantDefines(env)

// The Save positions dialog of the page's template, as a template of its own.
const dialogOf = (pageText) => {
  const start = pageText.indexOf('<v-dialog v-model="saveDialog"')
  const end = start < 0 ? -1 : pageText.indexOf('</v-dialog>', start)

  if (start < 0 || end < 0) {
    throw new Error('the page has no Save positions dialog')
  }

  return `<template><div>${pageText.slice(start, end + '</v-dialog>'.length)}</div></template>`
}

// The page in one state of the switch, mounted with the race's moved systems, a database that records every call, an IPC that records every call and answers `answer`, and the snackbar's messages.
const mountPage = async (texts, on, answer = { canceled: false, filePath: 'C:/Saves/map-positions.sql' }) => {
  const options = (await loadModule('pages/map', { stubs: STUBS, modules: MODULES, sources: { 'pages/map': texts['pages/map'], 'utilities/map-positions': texts['utilities/map-positions'], 'utilities/features': switched(texts['utilities/features'], on) } })).default
  const database = { calls: [], transaction (work) { this.calls.push(['transaction']); return work('transaction') }, query (sql, settings) { this.calls.push(['query', sql, settings]); return Promise.resolve([[], 0]) } }
  const ipc = []
  const snacks = []

  globalThis.__positionsIpc = (...args) => { ipc.push(args); return Promise.resolve(answer) }

  const before = { edges: 1 }
  const systemRows = IDS.map((id) => ({ id, SystemID: Number(id), Name: NAMES[id], Xcor: 0, Ycor: 0 }))
  const games = [{ GameID: GAME, GameName: 'Galactic Shogunate', date: '2199-06-01', Races: [{ RaceID: RACE, RaceTitle: 'Shogunate' }] }]
  const vm = instantiate(options, { $store: { getters: { GameTime: 12345 }, state: { empires: { games } }, dispatch: () => Promise.resolve() }, database, GameID: GAME, RaceID: RACE, boundary, data: { movedIds: [...IDS], before, graphPositions: () => JSON.parse(JSON.stringify(POSITIONS)), systemRows, activateSnackbar: (snack) => snacks.push(snack), saveDialog: true, $asyncComputed: { systems: { update: () => {} } } } })

  return { vm, database, ipc, snacks, before, template: dialogOf(texts['pages/map']) }
}

// The dialog's primary action, pressed.
const pressSave = async (page) => {
  const buttons = treeOf(renderTree(page.template, page.vm).tree).filter((node) => node.tag === 'v-btn' && attrsOf(node).color === 'primary')

  assert.equal(buttons.length, 1, 'the dialog shows one primary action')
  assert.equal(typeof (buttons[0].data.on && buttons[0].data.on.click), 'function', 'the primary action has a click handler')

  await buttons[0].data.on.click()
}

const WRITE = /set Xcor = (-?\d+), Ycor = (-?\d+) where FCT_RaceSysSurvey\.GameID = (\d+) and FCT_RaceSysSurvey\.RaceID = (\d+) and FCT_RaceSysSurvey\.SystemID = (\d+)$/i
const writesOf = (database) => sorted(database.calls.filter(([kind]) => kind === 'query').map(([, sql]) => { const found = WRITE.exec(sql); return found ? [Number(found[3]), Number(found[4]), Number(found[5]), Number(found[1]), Number(found[2])] : sql }))

// ---- The switch --------------------------------------------------------------------------------------------------------

// The switch module as a build gives it: `env` is what `import.meta.env` is there (undefined in a check), `search` the query of the page's address, and `define` the build's defines, applied by esbuild as Vite applies them (none in a check).
const switchIn = async (text, env, search, define = null) => {
  const read = text.replace('const env = import.meta.env', 'const env = globalThis.__featureEnv')
  const harnessed = define ? requireHere('esbuild').transformSync(read, { define, format: 'esm', loader: 'js' }).code : read

  if (read === text) {
    throw new Error('features.js no longer reads import.meta.env as the harness expects')
  }

  const kept = { env: globalThis.__featureEnv, location: Object.getOwnPropertyDescriptor(globalThis, 'location') }

  globalThis.__featureEnv = env
  Object.defineProperty(globalThis, 'location', { value: search === null ? undefined : { search }, configurable: true, writable: true })

  try {
    return (await loadUtilities(['features'], { sources: { features: harnessed } })).features.FEATURES
  } finally {
    globalThis.__featureEnv = kept.env

    if (kept.location) {
      Object.defineProperty(globalThis, 'location', kept.location)
    } else {
      delete globalThis.location
    }
  }
}

// ---- The checks --------------------------------------------------------------------------------------------------------

const fileOf = (ctx, names = NAMES) => through('the utility positionsSql', () => ctx.positions.positionsSql({ GameID: GAME, RaceID: RACE, ids: IDS, positions: POSITIONS, names, game: 'Galactic Shogunate', race: 'Shogunate', date: '2199-06-01' }))

const CHECKS = [
  ['the file is one transaction: BEGIN TRANSACTION; first, COMMIT; last, and between them only comments, blank lines and one UPDATE per moved system, rounded', async (ctx) => {
    const text = await fileOf(ctx)
    const { lines, updates, other } = linesOf(text)

    assert.equal(lines[0], 'BEGIN TRANSACTION;')
    assert.deepEqual(lines.slice(-2), ['COMMIT;', ''])
    assert.deepEqual(other, [])
    assert.equal(lines.filter((line) => line === 'BEGIN TRANSACTION;' || line === 'COMMIT;').length, 2)
    assert.deepEqual(sorted(updates), expectedUpdates())
  }],
  ['applied as the sqlite3 command line runs it, the file leaves the rows the database write leaves on another copy, and the rows worked out by hand: other races\' rows of the same systems untouched', async (ctx) => {
    const text = await fileOf(ctx)
    const byFile = ctx.saves.copy()
    const byWrite = ctx.saves.copy()

    await applyAsCli(byFile, text)
    await applyAsWrite(byWrite, ctx.positions)

    const fileRows = rowsOf(byFile)
    const writeRows = rowsOf(byWrite)
    const expected = expectedRows(ctx.saves.original)

    assert.ok(ctx.saves.original.some((row) => row.GameID === GAME && row.RaceID !== RACE && EXPECTED[row.SystemID]), 'the copies hold other races with the moved systems')
    assert.deepEqual(writeRows, expected, 'the database write')
    assert.deepEqual(fileRows, expected, 'the file')
  }],
  ['applied as DB Browser for SQLite runs Execute SQL (its savepoint, its blanked BEGIN TRANSACTION; and COMMIT;), the file runs without an error and sets the same rows', async (ctx) => {
    const text = await fileOf(ctx)
    const file = ctx.saves.copy()

    await applyAsDb4s(file, text)

    assert.deepEqual(rowsOf(file), expectedRows(ctx.saves.original))
  }],
  ['hostile system names stay in their comments: the file sets only the moved rows and the game keeps its row', async (ctx) => {
    const text = await fileOf(ctx, HOSTILE)
    const { updates, other } = linesOf(text)
    const file = ctx.saves.copy()

    assert.deepEqual(other, [])
    assert.deepEqual(sorted(updates), expectedUpdates())

    await applyAsCli(file, text)

    assert.deepEqual(rowsOf(file), expectedRows(ctx.saves.original))
    assert.equal(gameRows(file), gameRows(ctx.saves.base))
  }],
  ['switch off: the dialog writes the moved systems through the database, rounded, saves no file and closes', async (ctx) => {
    const page = await mountPage(ctx.texts, false)

    assert.equal(page.vm.guideState.positionsAsSqlFile, false)

    await pressSave(page)

    assert.deepEqual(page.ipc.filter(([channel]) => channel === 'save-text'), [])
    assert.equal(page.database.calls.filter(([kind]) => kind === 'transaction').length, 1)
    assert.deepEqual(writesOf(page.database), expectedUpdates())
    assert.equal(page.vm.saveDialog, false)
    assert.deepEqual(page.snacks.map(({ color }) => color), ['success'])
  }],
  ['switch on: the dialog saves the SQL file through save-text with the default name, writes nothing to the database, keeps the moved systems and closes; a canceled save keeps it open', async (ctx) => {
    const page = await mountPage(ctx.texts, true)

    assert.equal(page.vm.guideState.positionsAsSqlFile, true)

    await pressSave(page)

    assert.deepEqual(page.database.calls, [])
    assert.equal(page.ipc.length, 1)

    const [channel, text, name, , filter] = page.ipc[0]

    assert.equal(channel, 'save-text')
    assert.equal(name, `map-positions-${GAME}-${RACE}-12345.sql`)
    assert.deepEqual(filter && filter.extensions, ['sql'])
    assert.deepEqual(sorted(linesOf(text).updates), expectedUpdates())
    assert.deepEqual(page.vm.movedIds, IDS)
    assert.equal(page.vm.before, page.before)
    assert.equal(page.vm.saveDialog, false)
    assert.deepEqual(page.snacks.map(({ color }) => color), ['success'])
    assert.ok(page.snacks[0].text.includes('C:/Saves/map-positions.sql'), 'the message names where the file went')

    const canceled = await mountPage(ctx.texts, true, { canceled: true, filePath: null })

    await pressSave(canceled)

    assert.deepEqual(canceled.database.calls, [])
    assert.equal(canceled.vm.saveDialog, true)
    assert.deepEqual(canceled.snacks, [])
  }],
  ['the switch: on by default, the build switch AE_POSITIONS_WRITE=1 turns it off, a development build\'s page query turns it on or off by name and ignores other names, a production build and a check ignore the query', async (ctx) => {
    const text = ctx.texts['utilities/features']
    const variant = ctx.texts['build-variant']
    const off = switched(text, false)
    const writeBuild = await variantDefinesOf(variant, { AE_POSITIONS_WRITE: '1' })
    const normalBuild = await variantDefinesOf(variant, { AE_POSITIONS_WRITE: '0' })
    const bareBuild = await variantDefinesOf(variant, {})

    assert.equal((await switchIn(text, undefined, null)).positionsAsSqlFile, true, 'default')
    assert.equal((await switchIn(text, { DEV: false }, null, normalBuild)).positionsAsSqlFile, true, 'a normal build')
    assert.equal((await switchIn(text, { DEV: false }, null, bareBuild)).positionsAsSqlFile, true, 'a build with no variable')
    assert.equal((await switchIn(text, { DEV: false }, null, writeBuild)).positionsAsSqlFile, false, 'the db-write build')
    assert.equal((await switchIn(text, undefined, '?features=-positionsAsSqlFile')).positionsAsSqlFile, true, 'a check')
    assert.equal((await switchIn(text, { DEV: false, PROD: true }, '?features=-positionsAsSqlFile', normalBuild)).positionsAsSqlFile, true, 'a production build')
    assert.equal((await switchIn(text, { DEV: true }, '', normalBuild)).positionsAsSqlFile, true, 'a development build without the query')

    const development = await switchIn(text, { DEV: true }, '?features=bogus,-positionsAsSqlFile', normalBuild)

    assert.equal(development.positionsAsSqlFile, false, 'a development build with the query')
    assert.equal(Object.hasOwn(development, 'bogus'), false, 'an unknown name')
    assert.equal((await switchIn(off, { DEV: true }, '?features=positionsAsSqlFile')).positionsAsSqlFile, true, 'turned on by the query')
    assert.equal((await switchIn(off, { DEV: false }, '?features=positionsAsSqlFile')).positionsAsSqlFile, false, 'switched off, in a production build')
  }],
  ['the save opens read-only in the default build: a write to it fails as read-only and a missing path is not created; with the switch off it opens read-write, still without creating a file', async (ctx) => {
    const sqlite3 = sqlite()
    const missing = path.join(path.dirname(ctx.saves.base), 'missing.db')
    const attempt = async (on) => {
      const { database } = await loadUtilities(['database'], { stubs: DATABASE_STUBS, sources: { database: ctx.texts['utilities/database'], features: switched(ctx.texts['utilities/features'], on) } })
      const file = ctx.saves.copy()
      const opened = through('the utility resetDatabase', () => database.resetDatabase(file), { read: false })
      const write = await opened.query('update FCT_Game set GameName = GameName').then(() => 'written', (error) => [error.original, error.parent, error].map((source) => source && source.code).find(Boolean))
      const absent = through('the utility resetDatabase', () => database.resetDatabase(missing), { read: false })
      const read = await absent.query('select 1').then(() => 'read', (error) => [error.original, error.parent, error].map((source) => source && source.code).find(Boolean))

      await opened.close()
      await absent.close().catch(() => {})

      return { mode: database.SAVE_OPEN_MODE, write, read, created: fs.existsSync(missing) }
    }
    const fileMode = await attempt(true)
    const writeMode = await attempt(false)

    assert.deepEqual(fileMode, { mode: sqlite3.OPEN_READONLY, write: 'SQLITE_READONLY', read: 'SQLITE_CANTOPEN', created: false }, 'the default build')
    assert.deepEqual(writeMode, { mode: sqlite3.OPEN_READWRITE, write: 'written', read: 'SQLITE_CANTOPEN', created: false }, 'the db-write build')
  }],
  ['the db-write build is named for it: its artifact is the default\'s with -db-write after the version', async (ctx) => {
    const nameOf = (env) => {
      const kept = process.env.AE_POSITIONS_WRITE
      const module = { exports: {} }

      process.env.AE_POSITIONS_WRITE = env

      try {
        new Function('require', 'module', 'exports', '__dirname', ctx.texts['builder-config'])(requireHere, module, module.exports, root) // eslint-disable-line no-new-func
      } finally {
        if (kept === undefined) delete process.env.AE_POSITIONS_WRITE
        else process.env.AE_POSITIONS_WRITE = kept
      }

      return module.exports.artifactName
    }
    const normal = nameOf('0')
    const write = nameOf('1')

    assert.equal(normal.includes('db-write'), false, `the default build is named ${normal}`)
    assert.equal(write, normal.replace('.${ext}', '-db-write.${ext}'), 'the db-write build') // eslint-disable-line no-template-curly-in-string
  }],
  ['prose links: a [[link:https://…|words]] in authored prose is drawn as an external link that opens in the system browser, only for https, and plain text keeps its words without markup', async (ctx) => {
    const sources = { 'utilities/label-ref': ctx.texts['utilities/label-ref'], 'components/help/UiProse': ctx.texts['components/help/UiProse'] }
    const m = await loadModules(['utilities/label-ref', 'components/help/UiProse', 'components/ExternalLink'], { stubs: STUBS, sources, namedComponents: true })
    const prose = m['components/help/UiProse'].default
    const h = (tag, data, children) => ({ tag, data, children })
    const nodes = (list) => (Array.isArray(list) ? list : [list]).flatMap((node) => (node && typeof node === 'object' ? [node, ...nodes(node.children || [])] : []))
    const linksOf = (text) => nodes(through('the prose renderer', () => prose.render(h, { props: { text } }), { read: false })).filter((node) => node.tag && node.tag.name === 'ExternalLink').map((node) => [node.data.props.href, node.children])
    const { stripLabelRefs, quoteLabelRefs } = m['utilities/label-ref']
    const inline = 'Before [[ui:A]] [[link:https://example.org/x|Example]] after, [[link:http://example.org/z|Plain]].'
    const lines = 'Intro:[[br]]1. One [[link:https://example.org/y|Y]].[[br]]2. Two.'

    assert.deepEqual(linksOf(inline), [['https://example.org/x', 'Example']])
    assert.deepEqual(linksOf(lines), [['https://example.org/y', 'Y']])
    assert.equal(stripLabelRefs(inline), 'Before A Example after, [[link:http://example.org/z|Plain]].')
    assert.equal(quoteLabelRefs(lines), 'Intro: 1. One Y. 2. Two.')
    assert.equal(stripLabelRefs(lines), 'Intro: 1. One Y. 2. Two.')

    globalThis.__positionsOpened = []
    m['components/ExternalLink'].default.methods.open.call({ href: 'https://example.org/x' })
    assert.deepEqual(globalThis.__positionsOpened, ['https://example.org/x'], 'the link opens in the system browser')
  }],
]

// The anchors quote the module's template literals as text.
/* eslint-disable no-template-curly-in-string */
// The planted faults: the file, the text to find (exactly once) and what replaces it, and the starts of the checks whose wrong value must catch it.
const MUTATIONS = [
  ['the rounding goes down', 'utilities/map-positions', 'Xcor: Math.round(positions[id].x)', 'Xcor: Math.floor(positions[id].x)', ['applied as the sqlite3']],
  ['the file leaves out the race', 'utilities/map-positions', 'AND RaceID = ${row.RaceID} AND SystemID', 'AND SystemID', ['applied as the sqlite3']],
  ['the write leaves out the race', 'utilities/map-positions', 'and FCT_RaceSysSurvey.RaceID = ${row.RaceID} and FCT_RaceSysSurvey.SystemID', 'and FCT_RaceSysSurvey.SystemID', ['applied as the sqlite3']],
  ['the file rounds on its own, toward zero', 'utilities/map-positions', 'SET Xcor = ${row.Xcor}', 'SET Xcor = ${Math.trunc(positions[row.SystemID].x)}', ['applied as the sqlite3']],
  ['the file begins its transaction after the header', 'utilities/map-positions', "['BEGIN TRANSACTION;', ...header, '',", "[...header, 'BEGIN TRANSACTION;', '',", ['applied as DB Browser', 'the file is one transaction']],
  ['names go into the file as they are', 'utilities/map-positions', ".replace(/[\\p{Cc}\\u2028\\u2029]/gu, ' ')", '', ['hostile system names']],
  ['the file dialog\'s action writes to the save', 'pages/map', '@click="savePositionsFile">Save file', '@click="savePositions">Save file', ['switch on: the dialog']],
  ['the page shows the file dialog whatever the switch says', 'pages/map', 'positionsAsSqlFile: FEATURES.positionsAsSqlFile,', 'positionsAsSqlFile: true,', ['switch off']],
  ['the file save also writes to the save', 'pages/map', "const result = await ipcRenderer.invoke('save-text',", "await savePositions(this.database, { GameID: this.GameID, RaceID: this.RaceID, ids, positions })\n        const result = await ipcRenderer.invoke('save-text',", ['switch on: the dialog']],
  ['the file names another race', 'pages/map', 'positionsSql({ GameID: this.GameID, RaceID: this.RaceID,', 'positionsSql({ GameID: this.GameID, RaceID: this.GameID,', ['switch on: the dialog']],
  ['the page\'s guide state ignores the switch', 'pages/map', 'return { positionsAsSqlFile: this.positionsAsSqlFile }', 'return { positionsAsSqlFile: false }', ['switch on: the dialog']],
  ['a production build reads the query', 'utilities/features', 'if (!env || env.DEV !== true || !globalThis.location) {', 'if (!env || !globalThis.location) {', ['the switch']],
  ['the default is off', 'utilities/features', 'positionsAsSqlFile: !POSITIONS_WRITE,', 'positionsAsSqlFile: POSITIONS_WRITE,', ['the switch']],
  ['the build ignores AE_POSITIONS_WRITE', 'build-variant', "JSON.stringify(env.AE_POSITIONS_WRITE === '1')", 'JSON.stringify(false)', ['the switch']],
  ['the app ignores the build\'s define', 'utilities/features', '__AE_POSITIONS_WRITE__ === true', 'false', ['the switch']],
  ['a link is drawn as its words only', 'components/help/UiProse', 'h(ExternalLink, { props: { href: run.href } }, run.text)', 'run.text', ['prose links']],
  ['plain text keeps the link markup', 'utilities/label-ref', ": part.text)).join('')", ": `[[link:${part.href}|${part.text}]]`)).join('')", ['prose links']],
  ['the default build opens the save read-write', 'utilities/database', 'FEATURES.positionsAsSqlFile ? OPEN_READONLY : OPEN_READWRITE', 'OPEN_READWRITE', ['the save opens read-only']],
  ['the save is opened with SQLite\'s create flag', 'utilities/database', 'dialectOptions: { mode: SAVE_OPEN_MODE }', 'dialectOptions: { mode: SAVE_OPEN_MODE | 0x4 }', ['the save opens read-only']],
  ['the db-write build has the default\'s name', 'builder-config', "process.env.AE_POSITIONS_WRITE === '1' ? '-db-write' : ''", "''", ['the db-write build is named']],
]

const contextOf = async (texts, saves) => ({ texts, saves, positions: (await loadUtilities(['map-positions'], { sources: { 'map-positions': texts['utilities/map-positions'] } }))['map-positions'] })

const selected = (wanted) => {
  const list = CHECKS.filter(([name]) => wanted.some((start) => name.startsWith(start)))
  const absent = wanted.filter((start) => !list.some(([name]) => name.startsWith(start)))

  if (absent.length) {
    throw new Error(`no positions check begins ${absent.join('; ')}`)
  }

  return list
}

const main = async () => {
  const texts = Object.fromEntries(Object.entries(FILES).map(([name, file]) => [name, fs.readFileSync(file, 'utf8')]))
  const wanted = process.argv.filter((argument) => /^mutant:\d+$/.test(argument)).map((argument) => Number(argument.slice('mutant:'.length)))
  const mutating = mayPlant()
  const saves = await makeBase()
  let checks = 0
  let failed = 0
  const report = (ok, name, detail = '') => {
    checks++
    failed += ok ? 0 : 1
    console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? `  [${detail}]` : ''}`)
  }

  try {
    if (!wanted.length) {
      const results = await runChecks(CHECKS.map(([name, test]) => ({ id: name, name, run: test })), await contextOf(texts, saves))

      for (const result of results) {
        report(result.ok, result.name, result.detail)
      }
    }

    if (mutating || wanted.length) {
      console.log('\nMutations: each must fail at least one check')

      for (const [index, [name, file, from, to, fails]] of MUTATIONS.entries()) {
        if (wanted.length && !wanted.includes(index)) {
          continue
        }

        refusePlanting(name)

        try {
          const list = selected(fails)
          const ctx = await contextOf({ ...texts, [file]: patched(FILES[file], texts[file], from, to) }, saves)
          const broken = judged(await runChecks(list.map(([check, test]) => ({ id: check, name: check, run: test })), ctx), `the fault '${name}'`)
          const caught = fails.every((start) => caughtBy(broken, list.filter(([check]) => check.startsWith(start)).map(([check]) => check), { name }))

          report(caught, `mutant:${index} caught: ${name}`, broken.length ? broken.map(({ id, detail }) => `${id.slice(0, 40)}…: ${detail}`).join('; ') : `the named checks still pass: ${fails.join('; ')}`)
        } catch (error) {
          report(false, `mutant:${index} caught: ${name}`, error.message)
        }
      }
    }
  } finally {
    saves.remove()
  }

  console.log(`\n${checks - failed} of ${checks} checks passed`)
  process.exit(failed ? 1 : 0)
}

main().catch((error) => {
  console.error(error)
  process.exit(2)
})
