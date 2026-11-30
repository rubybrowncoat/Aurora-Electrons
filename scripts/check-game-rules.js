/*
  Checks the rules each game runs under as the Empires page lists them (src/renderer/utilities/game-rules.js `loadGameRules`, carried by utilities/empires.js `loadEmpires` and drawn by components/navigation/EmpireList.vue): only the rules that differ from the game's New Game defaults, and the race's No Research Projects setting.

  bun scripts/check-game-rules.js [--no-mutations] [--fault <part of a fault's name>]

  The New Game defaults are written here from the game's rules, never read from the module: research, terraforming and survey speed 100, a construction cycle of 430,000 seconds, difficulty 100, limited research administration and political bonuses 0, civilian shipping lines and civilian mining complexes 1, no overhauls 0, orbital motion 1, sub-pulse motion 0, no shield technology 0, lost colonies 0.
  - saves: every game of every save of the line in saves/ lists exactly the stored columns that differ from those defaults, worked out in SQL here;
  - planted: on copies of the interim fixture (saves/AuroraDB-310-spookyerol-migrated.db, game 141, race 784) with each planted option specimen of scripts/lib/option-specimens.js, the game lists the planted switch beside the rules the fixture stores, and the empire list carries the race's No Research Projects setting as on only on the no-research specimen;
  - render: the empire list draws one rule per listed rule and the race's setting with `showRules`, and neither without it (the rail's flyout).
  Copies are made in memory, never in saves/. Every planted fault is credited only when a check named for it fails by a wrong value.
  Prints `N of N checks passed`; any failed check sets exit code 1.
*/
const fs = require('fs')
const path = require('path')
const { Database } = require('bun:sqlite')
const { assert, kindOf, isSubjectThrow } = require('./lib/fault-credit')
const { loadUtilities } = require('./lib/utilities')
const { plantedPatch } = require('./lib/mutant-source')
const { mutating } = require('./lib/no-mutations')
const { renderTree, treeOf, attrsOf } = require('./lib/vue-render')
const { FIXTURE } = require('./lib/fixtures')
const { SPECIMENS, specimenStatements } = require('./lib/option-specimens')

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

// The New Game default of every column the list states.
const DEFAULTS = Object.freeze({
  ResearchSpeed: 100,
  TerraformingSpeed: 100,
  SurveySpeed: 100,
  MinConstructionPeriod: 430000,
  DifficultyModifier: 100,
  LimitedLabs: 0,
  PoliticalAdmirals: 0,
  CivilianShippingLinesActive: 1,
  AllowCMC: 1,
  NoOverhauls: 0,
  OrbitalMotion: 1,
  OrbitalMovementInSubPulse: 0,
  NoShieldTechnology: 0,
  LostColonies: 0,
})
// The switches among them: a stored value that is neither 0 nor 1 settles nothing, so it is not listed.
const SWITCHES = new Set(['CivilianShippingLinesActive', 'AllowCMC', 'NoOverhauls', 'OrbitalMotion', 'OrbitalMovementInSubPulse', 'NoShieldTechnology', 'LostColonies'])

const FILES = {
  'game-rules': path.join(renderer, 'utilities', 'game-rules.js'),
  empires: path.join(renderer, 'utilities', 'empires.js'),
}
const LIST = path.join(renderer, 'components', 'navigation', 'EmpireList.vue')
const textOf = (file) => fs.readFileSync(file, 'utf8').replace(/\r\n/g, '\n')

// The database as the renderer's loaders call it: `query(sql, { replacements })` gives [rows].
const loaderOf = (database) => ({ query: async (sql, { replacements = {} } = {}) => [database.query(sql.replace(/:(\w+)\b/g, (match, name) => (name in replacements ? JSON.stringify(replacements[name]) : match))).all()] })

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

// The stored columns of the game that differ from the defaults, in SQL here.
const oracle = (database, GameID) => {
  const row = database.query(`select ${Object.keys(DEFAULTS).join(', ')} from FCT_Game where GameID = ${GameID}`).get()

  return Object.keys(DEFAULTS).filter((column) => row[column] !== DEFAULTS[column] && (!SWITCHES.has(column) || row[column] === 0 || row[column] === 1)).map((column) => `FCT_Game.${column}`).sort()
}

const keysOf = (rules) => rules.map((rule) => rule.key).sort()

const worldOf = async (sources = {}) => loadUtilities(['game-rules', 'empires'], { stubs: STUBS, sources })

const CHECKS = [
  {
    name: 'saves: every game of the line lists the stored rules that differ from the defaults',
    run: async ({ 'game-rules': rules }) => {
      const names = fs.readdirSync(path.join(root, 'saves')).filter((name) => /\.db$/i.test(name))
      let games = 0
      let listed = 0

      for (const name of names) {
        const database = new Database(path.join(root, 'saves', name), { readonly: true })

        try {
          // A save of the line carries the race's No Research Projects column; the saves before it are not read.
          if (!database.query('select count(*) as found from pragma_table_xinfo(\'FCT_Race\') where name = \'NoResearchProjects\'').get().found) {
            continue
          }

          for (const { GameID } of database.query('select GameID from FCT_Game').all()) {
            const expected = oracle(database, GameID)

            assert.deepEqual(keysOf(await rules.loadGameRules(loaderOf(database), GameID)), expected, `${name} game ${GameID}`)
            listed += expected.length
            games++
          }
        } finally {
          database.close()
        }
      }

      assert.ok(games >= 20, `the games read: ${games}`)
      assert.ok(listed > 0, 'a game with a rule off its default is among them')
    },
  },
  {
    name: 'planted: each planted option is listed beside the stored rules, and the no-research race carries its setting',
    run: async ({ 'game-rules': rules, empires }) => {
      for (const [name, specimen] of Object.entries(SPECIMENS).filter(([, one]) => one.file === FIXTURE.file)) {
        await withCopy(specimenStatements(name), async (database) => {
          const keys = keysOf(await rules.loadGameRules(loaderOf(database), GAME))

          assert.deepEqual(keys, oracle(database, GAME), `${name}: the listed rules`)

          if (specimen.table === 'FCT_Game') {
            assert.ok(keys.includes(`FCT_Game.${specimen.column}`), `${name}: the planted switch is listed`)
          }

          const race = (await empires.loadEmpires(loaderOf(database), true)).find((game) => game.GameID === GAME).Races.find((one) => one.RaceID === RACE)

          assert.equal(race.noResearch, specimen.column === 'NoResearchProjects', `${name}: the race's No Research Projects setting`)
        })
      }
    },
  },
  {
    name: 'render: the list draws the rules and the setting only with showRules',
    run: async () => {
      const game = { GameID: 1, GameName: 'Game', date: '2050-01-01', rules: [{ key: 'FCT_Game.ResearchSpeed', text: 'a' }, { key: 'FCT_Game.NoOverhauls', text: 'b' }], Races: [{ RaceID: 1, RaceTitle: 'One', kind: { type: 'player', label: 'Player' }, noResearch: true }, { RaceID: 2, RaceTitle: 'Two', kind: { type: 'player', label: 'Player' }, noResearch: false }] }
      const drawn = (showRules) => {
        const { tree } = renderTree(textOf(LIST), { games: [game], showRules, GameID: 1, RaceID: 1, noResearchRule: 'x', details: () => '', pick: () => {} })
        const nodes = treeOf(tree)

        return { rules: nodes.filter((node) => attrsOf(node)['data-rule']).map((node) => attrsOf(node)['data-rule']), research: nodes.filter((node) => 'data-no-research' in attrsOf(node)).length }
      }

      assert.deepEqual(drawn(true), { rules: ['FCT_Game.ResearchSpeed', 'FCT_Game.NoOverhauls'], research: 1 }, 'with showRules: every rule, and the one race with the setting on')
      assert.deepEqual(drawn(false), { rules: [], research: 0 }, 'without it: neither')
    },
  },
]

// Each fault, planted in one file, and the checks that must fail by a value.
const MUTANTS = [
  { name: 'a rule at its default is listed', file: 'game-rules', from: 'SETTING_RULES.filter((rule) => row[rule.column] !== rule.normal)', to: 'SETTING_RULES.filter((rule) => row[rule.column] !== null)', fails: ['saves', 'planted'] },
  { name: 'a switch is listed at its default', file: 'game-rules', from: 'switches[rule.key] === !rule.normal', to: 'switches[rule.key] === rule.normal', fails: ['saves', 'planted'] },
  { name: 'the race setting is read from no race', file: 'empires', from: '{ GameID: row.GameID, RaceID: row.RaceID }, NO_RESEARCH', to: '{ GameID: row.GameID, RaceID: null }, NO_RESEARCH', fails: ['planted'] },
]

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
