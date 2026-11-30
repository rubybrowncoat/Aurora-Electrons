/*
  Checks the reader of the game's option switches (src/renderer/utilities/game-options.js `loadGameOptions`, `loadGameOption`) and the readers that take a switch from it: the empire list and the game picked (utilities/empires.js, Civilian Shipping Lines), the civilian mining rules (utilities/colonization-data.js `loadCmcRules`, AllowCMC), the race's No Research Projects setting (utilities/research-data.js), the clock of route positions (utilities/route-position.js `loadPositionFacts`, OrbitalMotion and OrbitalMovementInSubPulse) and the store's selection (store/index.js).

  bun scripts/check-game-options.js [--no-mutations] [--fault <part of a fault's name>]

  - switches: on a copy of the interim fixture (saves/AuroraDB-310-spookyerol-migrated.db, game 141, race 784) each of the eight switches reads true with 1 planted, false with 0 planted and null with its column dropped, alone and all eight read together;
  - unknown: a stored NULL, a 2, a word that is no flag, a game without a row, a race switch asked of no race or of a race without a row read null, never on or off;
  - race: the race's switch is its own: the race set to 1 and every other race of the game to 0 reads on, and the reverse reads off;
  - saves: every game and every race of every save in saves/ reads as the save says in SQL here (1 on, 0 off, anything else or no column not known), the 2.x saves without the newer columns among them;
  - callers: with 1, 0 and the column dropped, the empire list and the game picked carry the shipping lines switch as true, false and null; the civilian mining rules allow complexes only for 1; the No Research Projects setting is true, false and unread; the position clock carries both motion switches as true, false and null;
  - store: before a game is read the store holds the shipping lines switch as null, not on.
  Planted copies are made in memory from the fixture's bytes, never in saves/. Every planted fault is credited only when a check named for it fails by a wrong value: a save without a column read as off, any stored number read as on, a race switch read from any race of the game, the civilian mining rules counting an unknown switch as on, the empire list reading an unknown switch as on, the store holding on before a game is read.
  Prints `N of N checks passed`; any failed check sets exit code 1.
*/
const fs = require('fs')
const path = require('path')
const { Database } = require('bun:sqlite')
const { assert, kindOf, isSubjectThrow } = require('./lib/fault-credit')
const { loadUtilities } = require('./lib/utilities')
const { plantedPatch } = require('./lib/mutant-source')
const { mutating } = require('./lib/no-mutations')
const { FIXTURE } = require('./lib/fixtures')

const root = path.resolve(__dirname, '..')
const renderer = path.join(root, 'src', 'renderer')
const required = JSON.stringify(path.join(root, 'package.json'))
const fromPackage = (name, names = []) => `import { createRequire } from 'node:module'; const found = createRequire(${required})(${JSON.stringify(name)}); ${names.map((member) => `export const ${member} = found.${member};`).join(' ')} export default found`
const STUBS = {
  'electron-store': 'export default class Config { get store() { return {} } set store(value) {} get (key, fallback) { return fallback } update(change) { this.store = change(this.store) } }',
  electron: 'export const ipcRenderer = { invoke: async () => null, on () {}, send () {} }',
  vue: fromPackage('vue', ['markRaw']),
  sequelize: fromPackage('sequelize', ['Model', 'Sequelize', 'QueryTypes']),
  dayjs: fromPackage('dayjs'),
  'dayjs/plugin/utc.js': fromPackage('dayjs/plugin/utc.js'),
  'lodash/groupBy': fromPackage('lodash/groupBy'),
  'lodash/partition': fromPackage('lodash/partition'),
  romanum: 'export default { toNumeral: String }',
}

const GAME = FIXTURE.gameId
const RACE = FIXTURE.raceId
const SWITCHES = [
  ['shipping lines', 'FCT_Game', 'CivilianShippingLinesActive'],
  ['civilian mining complexes', 'FCT_Game', 'AllowCMC'],
  ['no overhauls', 'FCT_Game', 'NoOverhauls'],
  ['orbital motion', 'FCT_Game', 'OrbitalMotion'],
  ['sub-pulse motion', 'FCT_Game', 'OrbitalMovementInSubPulse'],
  ['no research projects', 'FCT_Race', 'NoResearchProjects'],
  ['no shield technology', 'FCT_Game', 'NoShieldTechnology'],
  ['lost colonies', 'FCT_Game', 'LostColonies'],
]
const fieldOf = ([, table, column]) => `${table}.${column}`

// The module files a fault may be planted in, by the name the loader gives them.
const FILES = {
  'game-options': path.join(renderer, 'utilities', 'game-options.js'),
  'colonization-data': path.join(renderer, 'utilities', 'colonization-data.js'),
  empires: path.join(renderer, 'utilities', 'empires.js'),
  'store/index': path.join(renderer, 'store', 'index.js'),
}

const textOf = (file) => fs.readFileSync(file, 'utf8').replace(/\r\n/g, '\n')

let BYTES = null

// A copy of the fixture in memory with the statements applied; `run(database)` gets it and it is closed after.
const withCopy = async (statements, run) => {
  BYTES = BYTES || fs.readFileSync(path.join(root, FIXTURE.file))

  const database = Database.deserialize(BYTES)

  try {
    statements.forEach((statement) => database.run(statement))

    return await run(database)
  } finally {
    database.close()
  }
}

// The database as the renderer's loaders call it: `query(sql, { replacements })` gives [rows].
const loaderOf = (database) => ({ query: async (sql, { replacements = {} } = {}) => [database.query(sql.replace(/:(\w+)\b/g, (match, name) => (name in replacements ? JSON.stringify(replacements[name]) : match))).all()] })

// The row a switch is kept on for the fixture's game and race.
const where = (table) => (table === 'FCT_Race' ? `GameID = ${GAME} and RaceID = ${RACE}` : `GameID = ${GAME}`)
const plant = ([, table, column], value) => (value === 'drop' ? `alter table ${table} drop column ${column}` : `update ${table} set ${column} = ${value} where ${where(table)}`)

// The planted values and what each must read as.
const PLANTED = [[1, true], [0, false], ['drop', null]]

const worldOf = async (sources = {}) => {
  const utilities = await loadUtilities(['game-options', 'empires', 'colonization-data', 'research-data', 'route-position'], { stubs: STUBS, sources })
  const store = await loadUtilities(['store/index'], { stubs: STUBS, directory: renderer, sources })

  return { ...utilities, store: store['store/index'] }
}

// The switches as the save says them, in SQL here: 1 on, 0 off, anything else not known; null for a column the table lacks.
const oracle = (database, table, column, condition) => {
  const has = database.query(`select count(*) as found from pragma_table_xinfo('${table}') where name = '${column}'`).get().found > 0

  if (!has) {
    return null
  }

  const row = database.query(`select ${column} as value from ${table} where ${condition}`).get()

  return !row ? null : row.value === 1 ? true : row.value === 0 ? false : null
}

const CHECKS = [
  {
    name: 'switches: each switch reads on for 1, off for 0 and not known without its column, alone and together',
    run: async ({ 'game-options': options }) => {
      for (const entry of SWITCHES) {
        for (const [value, expected] of PLANTED) {
          await withCopy([plant(entry, value)], async (database) => {
            assert.equal(await options.loadGameOption(loaderOf(database), { GameID: GAME, RaceID: RACE }, fieldOf(entry)), expected, `${entry[0]} with ${value}`)
          })
        }
      }

      const pattern = SWITCHES.map((entry, index) => [entry, index % 3 === 2 ? 'drop' : index % 3])

      await withCopy(pattern.map(([entry, value]) => plant(entry, value)), async (database) => {
        const read = await options.loadGameOptions(loaderOf(database), { GameID: GAME, RaceID: RACE }, SWITCHES.map(fieldOf))

        assert.deepEqual({ ...read }, Object.fromEntries(pattern.map(([entry, value]) => [fieldOf(entry), PLANTED.find(([planted]) => planted === value)[1]])), 'the eight read together')
      })

      assert.deepEqual([...options.OPTION_SWITCHES].sort(), SWITCHES.map(fieldOf).sort(), 'the switches the reader lists')
    },
  },
  {
    name: 'unknown: a NULL, a 2, a word, no game row and no race read not known',
    run: async ({ 'game-options': options }) => {
      const lost = SWITCHES.find((entry) => entry[2] === 'LostColonies')
      const research = SWITCHES.find((entry) => entry[2] === 'NoResearchProjects')
      const read = (database, scope, entry) => options.loadGameOption(loaderOf(database), scope, fieldOf(entry))
      const scope = { GameID: GAME, RaceID: RACE }

      for (const value of ['null', 2, '\'maybe\'']) {
        await withCopy([plant(lost, value), plant(research, value)], async (database) => {
          assert.equal(await read(database, scope, lost), null, `a game switch stored as ${value}`)
          assert.equal(await read(database, scope, research), null, `a race switch stored as ${value}`)
        })
      }

      await withCopy([plant(lost, 1), plant(research, 1)], async (database) => {
        assert.equal(await read(database, { GameID: 9999, RaceID: RACE }, lost), null, 'a game the save has no row of')
        assert.equal(await read(database, { GameID: GAME }, research), null, 'a race switch asked of no race')
        assert.equal(await read(database, { GameID: GAME, RaceID: 99999 }, research), null, 'a race the save has no row of')
        assert.equal(await read(database, { GameID: null, RaceID: RACE }, lost), null, 'no game')
      })
    },
  },
  {
    name: 'race: a race switch is the race\'s own, not another race\'s of the game',
    run: async ({ 'game-options': options }) => {
      const read = (database, RaceID) => options.loadGameOption(loaderOf(database), { GameID: GAME, RaceID }, 'FCT_Race.NoResearchProjects')
      const races = await withCopy([], (database) => database.query(`select RaceID from FCT_Race where GameID = ${GAME} order by RaceID`).all().map((row) => row.RaceID))

      assert.ok(races.length > 1, 'the game holds more than one race')

      for (const subject of [races[0], races[races.length - 1]]) {
        await withCopy([`update FCT_Race set NoResearchProjects = case when RaceID = ${subject} then 1 else 0 end where GameID = ${GAME}`], async (database) => {
          assert.equal(await read(database, subject), true, `race ${subject} on, the others off`)
        })

        await withCopy([`update FCT_Race set NoResearchProjects = case when RaceID = ${subject} then 0 else 1 end where GameID = ${GAME}`], async (database) => {
          assert.equal(await read(database, subject), false, `race ${subject} off, the others on`)
        })
      }
    },
  },
  {
    name: 'saves: every game and race of every save reads as the save says',
    run: async ({ 'game-options': options }) => {
      const names = fs.readdirSync(path.join(root, 'saves')).filter((name) => /\.db$/i.test(name))
      let games = 0
      let unknown = 0

      for (const name of names) {
        const database = new Database(path.join(root, 'saves', name), { readonly: true })

        try {
          for (const { GameID } of database.query('select GameID from FCT_Game').all()) {
            const races = database.query(`select RaceID from FCT_Race where GameID = ${GameID} order by RaceID limit 3`).all()

            for (const { RaceID } of races) {
              const read = await options.loadGameOptions(loaderOf(database), { GameID, RaceID }, SWITCHES.map(fieldOf))
              const expected = Object.fromEntries(SWITCHES.map(([, table, column]) => [`${table}.${column}`, oracle(database, table, column, table === 'FCT_Race' ? `GameID = ${GameID} and RaceID = ${RaceID}` : `GameID = ${GameID}`)]))

              assert.deepEqual({ ...read }, expected, `${name} game ${GameID} race ${RaceID}`)
              unknown += Object.values(expected).filter((value) => value === null).length
            }

            games++
          }
        } finally {
          database.close()
        }
      }

      assert.ok(games >= 30, `the games read: ${games}`)
      assert.ok(unknown > 0, 'a save without a newer column is among them')
    },
  },
  {
    name: 'callers: the empire list, the game picked, the mining rules, the research setting and the position clock read each switch on, off and not known',
    run: async (world) => {
      const shipping = SWITCHES.find((entry) => entry[2] === 'CivilianShippingLinesActive')
      const mining = SWITCHES.find((entry) => entry[2] === 'AllowCMC')
      const research = SWITCHES.find((entry) => entry[2] === 'NoResearchProjects')
      const motion = SWITCHES.find((entry) => entry[2] === 'OrbitalMotion')
      const subPulse = SWITCHES.find((entry) => entry[2] === 'OrbitalMovementInSubPulse')

      for (const [value, expected] of PLANTED) {
        await withCopy([plant(shipping, value), plant(mining, value), plant(research, value), plant(motion, value), plant(subPulse, value)], async (database) => {
          const loader = loaderOf(database)
          const empires = await world.empires.loadEmpires(loader, true)
          const picked = await world.empires.loadSelection(loader, GAME, RACE)
          const rules = await world['colonization-data'].loadCmcRules(loader, { GameID: GAME, RaceID: RACE })
          const setting = await world['research-data'].loadNoResearchProjects(loader, { GameID: GAME, RaceID: RACE })
          const facts = await world['route-position'].loadPositionFacts(loader, { GameID: GAME, RaceID: RACE })

          assert.equal(empires.find((game) => game.GameID === GAME).CivilianShippingLinesActive, expected, `the empire list with ${value}`)
          assert.equal(picked.game.CivilianShippingLinesActive, expected, `the game picked with ${value}`)
          assert.equal(rules.allowed, expected === true, `the mining rules with ${value}`)
          assert.deepEqual({ ...setting }, { read: expected !== null, value: expected }, `the research setting with ${value}`)
          assert.deepEqual([facts.clock.orbitalMotion, facts.clock.orbitalMovementInSubPulse], [expected, expected], `the position clock with ${value}`)
        })
      }
    },
  },
  {
    name: 'store: before a game is read the shipping lines switch is not known',
    run: async ({ store }) => {
      assert.equal(store.state().CivilianShippingLinesActive, null, 'the selection a save starts with')
    },
  },
]

// Each fault, planted in one file, and the checks that must fail by a value.
/* eslint-disable no-template-curly-in-string */
const MUTANTS = [
  { name: 'a save without the column read as off', file: 'game-options', from: 'const values = Object.fromEntries(fields.map((field) => [field, null]))', to: 'const values = Object.fromEntries(fields.map((field) => [field, false]))', fails: ['switches', 'unknown', 'saves', 'callers'] },
  { name: 'any stored number read as on', file: 'game-options', from: 'typeof raw === \'number\' && (raw === 0 || raw === 1) ? raw === 1', to: 'typeof raw === \'number\' ? raw >= 0', fails: ['switches', 'saves', 'callers'] },
  { name: 'a race switch read from any race of the game', file: 'game-options', from: ' and FCT_Race.RaceID = ${RaceID}`)', to: '`)', fails: ['race'] },
  { name: 'the civilian mining rules count an unknown switch as on', file: 'colonization-data', from: 'allowed: !!race && allowed === true,', to: 'allowed: !!race && allowed !== false,', fails: ['callers'] },
  { name: 'the empire list reads an unknown switch as on', file: 'empires', from: 'CivilianShippingLinesActive: shippingLines.get(GameID),', to: 'CivilianShippingLinesActive: shippingLines.get(GameID) !== false,', fails: ['callers'] },
  { name: 'the store holds on before a game is read', file: 'store/index', from: '  CivilianShippingLinesActive: null,', to: '  CivilianShippingLinesActive: true,', fails: ['store'] },
]
/* eslint-enable no-template-curly-in-string */

const failedOf = async (world) => {
  const failed = []

  for (const { name, run } of CHECKS) {
    try {
      await run(world)
    } catch (error) {
      failed.push({ name, message: error.message, valueFailure: kindOf(error) === 'assertion' && !isSubjectThrow(error) })
    }
  }

  return failed
}

const main = async () => {
  const focus = process.argv.includes('--fault') ? process.argv[process.argv.indexOf('--fault') + 1] : null
  let passed = 0
  let total = 0

  if (!focus) {
    const failed = await failedOf(await worldOf())

    total += CHECKS.length
    passed += CHECKS.length - failed.length
    failed.forEach(({ name, message }) => console.log(`FAIL ${name}\n     ${message.split('\n').join('\n     ')}`))
  }

  for (const mutant of mutating() ? MUTANTS.filter((one) => !focus || one.name.includes(focus)) : []) {
    total++

    try {
      const result = await failedOf(await worldOf({ [mutant.file]: plantedPatch(FILES[mutant.file], textOf(FILES[mutant.file]), mutant.from, mutant.to) }))
      const invalid = result.find(({ valueFailure }) => !valueFailure)

      if (invalid) {
        throw new Error(`a check failed without a value: ${invalid.name}: ${invalid.message}`)
      }

      const missing = mutant.fails.filter((start) => !result.some((failure) => failure.name.startsWith(start)))

      if (missing.length) {
        throw new Error(`the check does not fail: ${missing.join(', ')}`)
      }

      passed++
    } catch (error) {
      console.log(`FAIL fault: ${mutant.name}\n     ${error.message}`)
    }
  }

  console.log(`${passed} of ${total} checks passed`)
  process.exitCode = passed === total ? 0 : 1
}

main()
