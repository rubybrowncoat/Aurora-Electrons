/*
  Checks that the Ship class pickers of the Procurement manifest (src/renderer/components/production/ProcurementManifest.vue) and the saved-class and Engine pickers of Propulsion (src/renderer/pages/propulsion.vue) leave out the classes and engines of civilian shipping lines (src/renderer/utilities/shipping-lines.js) and keep the race's own commercial ones.

  bun scripts/check-shipping-line-pickers.js [--no-mutations] [--no-saves]

  The pickers are read from the real page and component, loaded from source and run against two played saves (read-only; a save that is not there is skipped). What the pickers must offer is worked out here from the save through SQL: the classes by a shipping line's row (FCT_ShippingLines) that the class names, the engines by the flag of the design (FCT_ShipDesignComponents.ShippingLineSystem), the race's own commercial classes and engines by their absence from both. A class or engine already held (a Propulsion target, an engine, a manifest plan) stays among the items and is not changed. A save without the column says nothing, so nothing is left out.

  Each planted fault in the utility must fail a check it names: a filter by the Commercial column, a filter that ignores the flag of the engines, a held choice that is dropped, an unknown that hides. Exit code 1 when a check fails.
*/
const fs = require('fs')
const path = require('path')
const sqlite3 = require('sqlite3')
const { loadPage, loadModule, instantiate } = require('./lib/page-loader')
const { patched } = require('./lib/mutant-source')
const { mutating } = require('./lib/no-mutations')
const { assert, runChecks, caughtBy, judged, boundary } = require('./lib/fault-credit')

const root = path.resolve(__dirname, '..')
const UTILITY = 'utilities/shipping-lines'
const UTILITY_FILE = path.join(root, 'src', 'renderer', 'utilities', 'shipping-lines.js')
const NO_SAVES = process.argv.includes('--no-saves')
const SAVES = [
  { name: 'fetterkrolle branch 2', file: 'saves/AuroraDB-320-fetterkrolle-4-branch2.db', game: 161, race: 909, lineClasses: 4 },
  { name: 'thexruler terraforming', file: 'saves/AuroraDB-330-thexruler-terraforming.db', game: 161, race: 909, lineClasses: 12 },
]
const STUBS = {
  'electron-store': 'export default class Config { get store() { return {} } set store(value) {} update(change) {} }',
  dayjs: 'const dayjs = () => ({}); dayjs.extend = () => {}; export default dayjs',
  'dayjs/plugin/utc.js': 'export default {}',
  romanum: 'export default { toNumeral: String }',
}
const PERSISTED = 'export const oneOf = (values) => (value) => values.includes(value); export const tableView = (key, defaults) => ({ key, default: defaults }); export default (fields) => ({ data: () => Object.fromEntries(Object.entries(fields).map(([name, field]) => [name, field.default])) })'
const MODULES = { 'mixins/persisted-view': PERSISTED, 'mixins/load-state': null }
const STORE = { $store: { getters: { 'capabilities/blockedBonuses': new Set(), 'capabilities/report': () => null }, state: { RaceNPR: false }, dispatch: async () => {} } }

// The statement of a read-only save as the renderer's database gives it: `query(sql, { replacements })` resolves [rows], a `:Name` taking its value from the replacements.
const databaseOf = (file, { memory = false } = {}) => {
  const raw = new sqlite3.Database(memory ? ':memory:' : path.join(root, file), memory ? undefined : sqlite3.OPEN_READONLY)
  const all = (sql, replacements = {}) => new Promise((resolve, reject) => raw.all(sql, Object.fromEntries(Object.entries(replacements).map(([name, value]) => [`:${name}`, value])), (error, rows) => (error ? reject(error) : resolve(rows))))
  const run = (sql) => new Promise((resolve, reject) => raw.exec(sql, (error) => (error ? reject(error) : resolve())))

  return { all, run, close: () => raw.close(), query: async (sql, { replacements = {} } = {}) => [await all(sql, Object.fromEntries(Object.entries(replacements).filter(([name]) => sql.includes(`:${name}`))))] }
}

// What the pickers must offer, from the save through SQL.
const oracleOf = async (database, { game, race }) => {
  const ids = async (sql) => (await database.all(sql, { game, race })).map((row) => row.id)
  const lineClasses = await ids('select c.ShipClassID as id from FCT_ShipClass c where c.GameID = :game and c.RaceID = :race and c.ClassShippingLineID in (select l.ShippingLineID from FCT_ShippingLines l where l.GameID = :game)')
  const ownClasses = await ids('select c.ShipClassID as id from FCT_ShipClass c where c.GameID = :game and c.RaceID = :race and c.ClassShippingLineID not in (select l.ShippingLineID from FCT_ShippingLines l where l.GameID = :game)')
  const ownCommercial = await ids('select c.ShipClassID as id from FCT_ShipClass c where c.GameID = :game and c.RaceID = :race and c.Commercial = 1 and c.ClassShippingLineID not in (select l.ShippingLineID from FCT_ShippingLines l where l.GameID = :game)')
  const known = 'from FCT_RaceTech t inner join FCT_ShipDesignComponents d on d.SDComponentID = t.TechID and (d.GameID = t.GameID or d.GameID = 0) where t.GameID = :game and t.RaceID = :race and d.ComponentTypeID = 1'
  const lineEngines = await ids(`select d.SDComponentID as id ${known} and d.ShippingLineSystem = 1`)
  const ownEngines = await ids(`select d.SDComponentID as id ${known} and d.ShippingLineSystem = 0`)
  const classes = (await database.all('select ShipClassID as id, ClassName as name, Obsolete as obsolete from FCT_ShipClass where GameID = :game and RaceID = :race order by ClassName', { game, race })).map((row) => ({ id: row.id, name: row.name, obsolete: row.obsolete === 1 }))

  return { lineClasses, ownClasses, ownCommercial, lineEngines, ownEngines, classes }
}

const sorted = (list) => [...list].sort((a, b) => a - b)

// The picker items of the real page and component over a save: { classes: propulsion's, engines: propulsion's, manifest: the manifest's }, with a held choice set for the held reads.
const pickersOf = async (pages, database, save, oracle, { held = {}, shippingLines = null } = {}) => {
  const page = instantiate(pages.propulsion, { ...STORE, database, GameID: save.game, RaceID: save.race, data: { ready: true, ...(held.target ? { target: held.target } : {}), ...(held.engineId ? { engineId: held.engineId } : {}) }, boundary })

  await page.runAsync('classes')
  await page.runAsync('raceEngines')

  if (shippingLines) {
    page.shippingLines = shippingLines
  } else {
    await page.runAsync('shippingLines')
  }

  const manifest = instantiate(pages.manifest, { ...STORE, data: { sources: { classes: oracle.classes, parts: {}, stock: {}, minerals: {} }, procurement: { colonies: {}, tasks: [], projects: [], components: {}, read: {} }, shippingLines: shippingLines || page.shippingLines, plans: held.plan ? [{ id: 1, classId: held.plan, hulls: '1' }] : [{ id: 1, classId: null, hulls: '1' }], message: '' }, boundary })

  return { page, manifest, classes: page.classItems, engines: page.engineItems, manifestClasses: manifest.classItems }
}

const idsOf = (items, key = 'value') => sorted(items.map((item) => item[key]))
const textOf = (items, id, key = 'value') => (items.find((item) => item[key] === id) || {}).text

const checksOf = (pages, universe) => {
  const list = []
  const each = (id, name, run) => universe.forEach((entry) => list.push({ id: `${id}:${entry.save.name}`, group: id, name: `${name} (${entry.save.name})`, run: () => run(entry) }))

  each('classes', 'Propulsion offers every class of the race except the shipping lines\' and exactly those', async ({ oracle, database, save }) => {
    const { classes } = await pickersOf(pages, database, save, oracle)

    assert.deepEqual(idsOf(classes), sorted(oracle.ownClasses))
    assert.equal(oracle.ownClasses.length + oracle.lineClasses.length, oracle.classes.length)
  })

  each('manifest', 'the manifest offers every class of the race except the shipping lines\' and exactly those', async ({ oracle, database, save }) => {
    const { manifestClasses } = await pickersOf(pages, database, save, oracle)

    assert.deepEqual(idsOf(manifestClasses, 'id'), sorted(oracle.ownClasses))
  })

  each('own-commercial', 'the race\'s own commercial classes stay in both pickers', async ({ oracle, database, save }) => {
    const { classes, manifestClasses } = await pickersOf(pages, database, save, oracle)

    assert.ok(oracle.ownCommercial.length > 0, 'the save holds own commercial classes')
    oracle.ownCommercial.forEach((id) => {
      assert.ok(classes.some((item) => item.value === id), `class ${id} offered by Propulsion`)
      assert.ok(manifestClasses.some((item) => item.id === id), `class ${id} offered by the manifest`)
    })
  })

  each('engines', 'Propulsion offers the race\'s own engines and not the engines flagged for a shipping line', async ({ oracle, database, save }) => {
    const { engines } = await pickersOf(pages, database, save, oracle)

    assert.ok(oracle.lineEngines.length > 0, 'the race knows flagged engines')
    assert.ok(oracle.ownEngines.length > 0, 'the race knows engines of its own')
    assert.deepEqual(idsOf(engines), sorted(oracle.ownEngines))
  })

  each('held-class', 'a shipping line\'s class held by a Propulsion target or a manifest plan stays offered and selected, and the held state is not changed', async ({ oracle, database, save }) => {
    const heldId = oracle.lineClasses[0]
    const target = { kind: 'class', value: heldId }
    const { page, manifest, classes, manifestClasses } = await pickersOf(pages, database, save, oracle, { held: { target, plan: heldId } })

    assert.deepEqual(idsOf(classes), sorted([...oracle.ownClasses, heldId]))
    assert.deepEqual(idsOf(manifestClasses, 'id'), sorted([...oracle.ownClasses, heldId]))
    assert.deepEqual(page.target, target)
    assert.equal(manifest.planClass(manifest.plans[0]), heldId)
    assert.ok(textOf(classes, heldId) !== (oracle.classes.find((entry) => entry.id === heldId).name), 'the held class is marked as another\'s design')
  })

  each('held-engine', 'a flagged engine held by the Engine picker stays offered and selected', async ({ oracle, database, save }) => {
    const heldId = oracle.lineEngines[0]
    const { page, engines } = await pickersOf(pages, database, save, oracle, { held: { engineId: heldId } })

    assert.deepEqual(idsOf(engines), sorted([...oracle.ownEngines, heldId]))
    assert.equal(page.engineId, heldId)
    assert.equal(page.existingEngine.id, heldId)
  })

  each('default-class', 'the manifest\'s default class is the first one offered, never a shipping line\'s', async ({ oracle, database, save }) => {
    const { manifest, manifestClasses } = await pickersOf(pages, database, save, oracle)

    assert.equal(manifest.planClass(manifest.plans[0]), manifestClasses[0].id)
    assert.ok(!oracle.lineClasses.includes(manifest.planClass(manifest.plans[0])))
  })

  list.push({
    id: 'unknown-column',
    group: 'unknown-column',
    name: 'a save without the column leaves nothing out: the read says null and the pickers offer every class and engine',
    run: async () => {
      const bare = databaseOf(null, { memory: true })

      try {
        await bare.run('create table FCT_ShipClass (ShipClassID integer, GameID integer, RaceID integer, ClassName text, Obsolete integer, Commercial integer); create table FCT_ShipDesignComponents (SDComponentID integer, ComponentTypeID integer, GameID integer, Name text); insert into FCT_ShipClass values (1, 5, 7, \'Alpha\', 0, 1), (2, 5, 7, \'Beta\', 0, 1)')

        const module = await loadModule(UTILITY, { sources: pages.sources })
        const read = await module.loadShippingLineDesigns(bare, { GameID: 5, RaceID: 7 })
        const items = [{ id: 1, text: 'Alpha' }, { id: 2, text: 'Beta' }]

        assert.deepEqual(read, { classIds: null, engineIds: null })
        assert.deepEqual(module.withoutShippingLines(items, read.classIds, { idOf: (item) => item.id }), items)
      } finally {
        bare.close()
      }
    },
  })

  list.push({
    id: 'engine-read',
    group: 'engine-read',
    name: 'the engine read takes the flagged engines of the game and the catalogue, whatever the flag is stored as, and no other game\'s or type',
    run: async () => {
      const planted = databaseOf(null, { memory: true })

      try {
        await planted.run("create table FCT_ShipClass (ShipClassID integer, GameID integer, RaceID integer, ClassShippingLineID integer, Commercial integer); create table FCT_ShipDesignComponents (SDComponentID integer, ComponentTypeID integer, GameID integer, ShippingLineSystem); insert into FCT_ShipDesignComponents values (1, 1, 5, 1), (2, 1, 5, 'TRUE'), (3, 1, 5, 0), (4, 1, 5, 'FALSE'), (5, 1, 6, 1), (6, 1, 0, 1), (7, 2, 5, 1)")

        const module = await loadModule(UTILITY, { sources: pages.sources })
        const read = await module.loadShippingLineDesigns(planted, { GameID: 5, RaceID: 7 })

        assert.deepEqual([...read.engineIds].sort((a, b) => a - b), [1, 2, 6])
      } finally {
        planted.close()
      }
    },
  })

  return list
}

const loadPages = async (utilitySource) => {
  const sources = utilitySource === null ? {} : { [UTILITY]: utilitySource }
  const propulsion = await loadPage('pages/propulsion', { stubs: STUBS, modules: MODULES, sources })
  const manifest = await loadPage('components/production/ProcurementManifest', { stubs: STUBS, modules: MODULES, sources })

  return { propulsion, manifest, sources }
}

const FAULTS = [
  { name: 'the classes are told apart by the Commercial column', from: 'and FCT_ShipClass.ClassShippingLineID > 0', to: 'and FCT_ShipClass.Commercial = 1', fails: ['classes', 'manifest', 'own-commercial', 'default-class'] },
  { name: 'the engines\' flag is ignored', from: 'filter((row) => toBoolean(row.ShippingLineSystem))', to: 'filter((row) => row.ShippingLineSystem === 3)', fails: ['engines', 'held-engine'] },
  { name: 'the engines of every game are read', from: '(FCT_ShipDesignComponents.GameID = :GameID or FCT_ShipDesignComponents.GameID = 0) and ', to: '', fails: ['engine-read'] },
  { name: 'a held choice is dropped', from: 'held.includes(idOf(item)) ? [mark(item)] : []', to: '[]', fails: ['held-class', 'held-engine'] },
  { name: 'a save that does not say hides every design', from: 'if (!ids) {\n    return items', to: 'if (!ids) {\n    return []', fails: ['unknown-column'] },
]

let checks = 0
let failures = 0

const check = (name, ok, detail = '') => {
  checks++

  if (!ok) {
    failures++
  }

  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? `  [${detail}]` : ''}`)
}

const run = async () => {
  const present = NO_SAVES ? [] : SAVES.filter((save) => fs.existsSync(path.join(root, save.file)))
  const databases = present.map((save) => ({ save, database: databaseOf(save.file) }))
  const universe = []

  try {
    for (const entry of databases) {
      universe.push({ ...entry, oracle: await oracleOf(entry.database, entry.save) })
    }

    universe.forEach(({ save, oracle }) => check(`${save.name}: the specimen holds ${save.lineClasses} shipping-line classes and own commercial classes besides`, oracle.lineClasses.length === save.lineClasses && oracle.ownCommercial.length > 0, `${oracle.lineClasses.length} line classes, ${oracle.ownCommercial.length} own commercial, ${oracle.lineEngines.length} of ${oracle.lineEngines.length + oracle.ownEngines.length} known engines flagged`))

    const baselinePages = await loadPages(null)
    const list = checksOf(baselinePages, universe)
    const baseline = await runChecks(list, {})

    judged(baseline, 'the baseline')
    baseline.forEach((result) => check(result.name, result.ok, result.ok ? '' : result.detail.split('\n')[0].slice(0, 300)))

    if (mutating()) {
      console.log('\nPlanted faults: each must fail a check it names')

      const text = fs.readFileSync(UTILITY_FILE, 'utf8')

      for (const fault of FAULTS) {
        const planted = await loadPages(patched('shipping-lines.js', text, fault.from, fault.to))
        const results = await runChecks(checksOf(planted, universe), {})
        const failed = judged(results, fault.name)
        const named = (id) => fault.fails.includes(id.split(':')[0])

        check(`planted: ${fault.name}: caught by ${failed.filter((result) => named(result.id)).map((result) => result.id).join(', ') || 'nothing'}`, caughtBy(failed, results.filter((result) => named(result.id)).map((result) => result.id), { name: fault.name }), fault.fails.join(', '))
      }
    }
  } finally {
    databases.forEach(({ database }) => database.close())
  }

  console.log(`\n${checks - failures} of ${checks} checks passed`)
  process.exit(failures ? 1 : 0)
}

run().catch((error) => {
  console.error(error)
  process.exit(2)
})
