// Save-line admission and formula identification are different decisions: one signature column admits a game, but only all seven identify its formula version.
const fs = require('fs')
const path = require('path')
const { Database } = require('bun:sqlite')
const assert = require('./lib/bounded-assert')
const { LINE_SAVE_FILES } = require('./lib/fixtures')
const { loadUtilities } = require('./lib/utilities')

// From the schema diff between the shipped databases before and after Aurora 3.0, not the module's marker list.
const SIGNATURE = [
  'FCT_Game.LostColonies',
  'FCT_Game.GenerateNonOxygenRaces',
  'FCT_Game.NoShieldTechnology',
  'FCT_Game.OrbitalMovementInSubPulse',
  'FCT_Ship.ShipSeniorCO',
  'FCT_Race.NoResearchProjects',
  'FCT_Population.AlienArtifacts',
]
const TABLES = ['FCT_Game', 'FCT_Ship', 'FCT_Race', 'FCT_Population']
const accepted = { status: 'accepted', reason: null, line: '3.3.x' }
const older = { status: 'refused', reason: 'pre-3.0', line: null, missing: SIGNATURE }
const notAurora = { status: 'refused', reason: 'not-aurora', line: null, missing: [] }

const withSchema = async (hasGame, markers, test) => {
  const db = new Database(':memory:')

  try {
    for (const table of TABLES) {
      const columns = markers.filter((field) => field.startsWith(`${table}.`)).map((field) => field.split('.')[1])

      if (columns.length || (hasGame && table === 'FCT_Game')) {
        db.exec(`create table ${table} (${['id', ...columns].join(', ')})`)
      }
    }

    db.exec('pragma query_only = on')
    await test(db)
  } finally {
    db.close()
  }
}

const checkLine = async (module, db, expected, present) => {
  const queries = []
  const database = {
    query: async (sql) => {
      queries.push(sql)

      return [db.query(sql).all()]
    },
  }
  const line = await module.preflight(database)

  assert.deepEqual(line, expected, 'admission verdict')
  assert.ok(Object.isFrozen(line), 'the shared verdict cannot be changed by a reader')
  assert.equal(queries.length, 1, 'one schema read per admission')
  const [sql] = queries

  assert.match(sql, /^\s*select\b/i)
  assert.match(sql, /\bunion\b/i)
  assert.ok([...sql.matchAll(/\b(?:from|join)\s+([\w]+)/gi)].every((match) => match[1].toLowerCase() === 'pragma_table_xinfo'), 'admission never selects game or lookup rows')
  assert.deepEqual([...sql.matchAll(/\bpragma_table_xinfo\s*\(\s*['"](\w+)['"]\s*\)/gi)].map((match) => match[1].toLowerCase()).sort(), TABLES.map((name) => name.toLowerCase()).sort(), 'only the four signature tables are inspected')

  const formula = await module.loadFormulaResult(database)
  const complete = present.length === SIGNATURE.length

  assert.equal(formula.status, complete ? 'assumed' : 'unavailable', 'formula confidence')
  assert.equal(formula.value, complete ? '3.3.x' : null, 'formula version')
  assert.deepEqual([...formula.inputs.present].sort(), [...present].sort(), 'signature columns supporting the formula')
  assert.equal(formula.inputs.missing.length, SIGNATURE.length - present.length, 'absent formula inputs')
  assert.equal(await module.loadFormulaVersion(database), complete ? '3.3.x' : null, 'direct formula loader')
}

// Delay the actual SQLite reads until the test lets each one finish, independently of dispatch order.
const pendingReads = (db) => {
  const reads = []
  const database = { query: (sql) => new Promise((resolve, reject) => reads.push({ finish: () => resolve([db.query(sql).all()]), reject })) }

  return { database, reads }
}

const storeLifecycle = async (store, oldDb, newDb) => {
  const old = pendingReads(oldDb)
  const replacement = pendingReads(newDb)
  const rootState = { database: old.database, freshness: { generation: 1 } }
  const state = store.state()
  const getters = {}

  for (const [name, get] of Object.entries(store.getters)) {
    Object.defineProperty(getters, name, { get: () => get(state, getters, rootState) })
  }

  const commit = (name, payload) => store.mutations[name](state, payload)
  const run = (action) => store.actions[action]({ state, getters, rootState, commit })
  const expect = (label, status, line) => assert.deepEqual([getters.status, getters.line, getters.refused], [status, line, line?.status === 'refused'], label)

  expect('no verdict before opening', 'waiting', null)
  const first = run('preflight')
  const shared = run('preflight')

  expect('first check underway', 'checking', null)
  assert.equal(old.reads.length, 1, 'two consumers share the outstanding read')
  old.reads[0].finish()
  await Promise.all([first, shared])
  expect('old copy refused', 'ok', older)
  const cached = run('preflight')

  assert.equal(old.reads.length, 1, 'later consumer reuses the settled check')
  await cached
  const retry = run('retry')

  expect('retry retains refusal', 'checking', older)
  old.reads[1].reject(new Error('SQLITE_BUSY: database is locked'))
  await retry
  expect('failed retry retains refusal', 'failed', older)
  const stale = run('retry')

  rootState.database = replacement.database
  rootState.freshness.generation++
  expect('switch immediately drops refusal', 'waiting', null)
  const next = run('preflight')

  expect('replacement checking', 'checking', null)
  replacement.reads[0].finish()
  await next
  expect('replacement accepted', 'ok', accepted)
  old.reads[2].finish()
  await stale
  expect('late refusal cannot overwrite replacement', 'ok', accepted)

  const overtaken = run('retry')
  const latest = run('retry')
  const reader = run('preflight')

  assert.equal(replacement.reads.length, 3, 'a reader during overlapping retries shares the latest retry')
  replacement.reads[2].finish()
  await latest
  replacement.reads[1].reject(new Error('superseded read'))
  await overtaken
  assert.deepEqual(await reader, accepted, 'reader receives the successful retry rather than the overtaken failure')
  expect('late failure cannot replace the successful retry', 'ok', accepted)
}

const main = async () => {
  const { capabilities, '../store/capabilities': store } = await loadUtilities(['capabilities', '../store/capabilities'])
  let total = 0
  let passed = 0
  const check = async (name, test) => {
    total++
    try {
      await test()
      passed++
      console.log(`PASS ${name}`)
    } catch (error) {
      console.error(`FAIL ${name}: ${error.stack || error}`)
    }
  }
  const schema = (label, game, fields, verdict) => check(label, () => withSchema(game, fields, (db) => checkLine(capabilities, db, verdict, fields)))

  await check('signature matches the seven shipped markers', () => assert.deepEqual([...capabilities.LINE_SIGNATURE].sort(), [...SIGNATURE].sort()))
  await schema('game without markers predates the supported line', true, [], older)
  await schema('non-game file despite surviving markers', false, SIGNATURE.filter((field) => !field.startsWith('FCT_Game.')), notAurora)
  await schema('all markers identify both line and formula', true, SIGNATURE, accepted)
  for (const field of SIGNATURE) {
    await schema(`only ${field} admits a game but cannot identify its formula`, true, [field], accepted)
    await schema(`without ${field} the formula is unknown`, true, SIGNATURE.filter((marker) => marker !== field), accepted)
  }
  await check('generation-bound line, status and shared retries', () => withSchema(true, [], (oldDb) => withSchema(true, SIGNATURE, (newDb) => storeLifecycle(store, oldDb, newDb))))

  const saves = [...LINE_SAVE_FILES.map((name) => [path.join('saves', name), accepted]), ['AuroraDB.db', older], ['saves/AuroraDB_271_skoormit_saved.db', older]]

  for (const [file, verdict] of saves) {
    const source = path.resolve(__dirname, '..', file)

    if (!fs.existsSync(source)) {
      console.log(`SKIP ${file}: save not present`)
      continue
    }

    await check(`${file}: line and formula`, async () => {
      const db = new Database(source, { readonly: true })

      try {
        await checkLine(capabilities, db, verdict, verdict === accepted ? SIGNATURE : [])
      } finally {
        db.close()
      }
    })
  }

  console.log(`${passed} of ${total} checks passed`)
  process.exitCode = Number(passed !== total)
}

main().catch((error) => {
  console.error(error)
  process.exitCode = 1
})
