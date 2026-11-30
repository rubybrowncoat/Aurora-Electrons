/*
  Checks the Lost Colonies game option the Intelligence page states (src/renderer/utilities/game-options.js, src/renderer/pages/intelligence.vue). The save stores the option in FCT_Game.LostColonies and nothing that marks a colony as founded by it, so the page states the option and labels no population.

  bun scripts/check-lost-colonies-option.js [--no-mutations]

  - read: the option is on for a stored 1, off for a stored 0, and not stored for a save without the column, a game without a row and a value that is neither; every game of every 3.x save in saves/ stores 0 and reads off;
  - statement: a copy of the interim fixture (saves/AuroraDB-310-spookyerol-migrated.db, game 141) with the option set to 1 states it on the page, the fixture with 0 states nothing, and a copy without the column states that the option is not stored, never that it is on or off;
  - populations: the colonies the page reads of the alien races are the same rows with the option 1 as with 0, and the page's template and script bind no population field to the option, so no population is labelled as founded by it.
  A planted copy is made in a temporary folder, never in saves/; the option is planted on through the shared specimen `lost-colonies-on` of scripts/lib/option-specimens.js. Every planted fault (the stored value read as on for any number, a save without the column read as off, the statement drawn while the option is off) is credited only when the check named for it fails by a value.
  Prints `N of N checks passed`; any failed check sets exit code 1.
*/
const fs = require('fs')
const os = require('os')
const path = require('path')
const { Database } = require('bun:sqlite')
const { assert, kindOf, isSubjectThrow } = require('./lib/fault-credit')
const { loadUtilities } = require('./lib/utilities')
const { loadPage, instantiate } = require('./lib/page-loader')
const { plantedPatch } = require('./lib/mutant-source')
const { mutating } = require('./lib/no-mutations')
const { FIXTURE } = require('./lib/fixtures')
const { specimenStatements } = require('./lib/option-specimens')
const { renderTree } = require('./lib/vue-render')

const root = path.resolve(__dirname, '..')
const MODULE = path.join(root, 'src', 'renderer', 'utilities', 'game-options.js')
const PAGE = path.join(root, 'src', 'renderer', 'pages', 'intelligence.vue')
const STUBS = {
  'electron-store': 'export default class Config { get store() { return {} } set store(value) {} update(change) { this.store = change(this.store) } }',
  dayjs: `import { createRequire } from 'node:module'\nexport default createRequire(${JSON.stringify(path.join(root, 'package.json'))})('dayjs')`,
  'dayjs/plugin/utc.js': `import { createRequire } from 'node:module'\nexport default createRequire(${JSON.stringify(path.join(root, 'package.json'))})('dayjs/plugin/utc.js')`,
  romanum: 'export default { toNumeral: String }',
  'lodash/partition': 'export default (list, test) => list.reduce((parts, item) => { parts[test(item) ? 0 : 1].push(item); return parts }, [[], []])',
}
const APPEARANCE = 'export const activeAppearance = () => ({}); export const toneColor = () => undefined'

const FOLDER = fs.mkdtempSync(path.join(os.tmpdir(), 'ae-lost-colonies-'))
const copies = []

// A copy of the fixture in the temporary folder with the statements applied.
const copyOf = (name, statements = []) => {
  const file = path.join(FOLDER, `${name}.db`)

  fs.copyFileSync(path.join(root, FIXTURE.file), file)

  const database = new Database(file)

  statements.forEach((statement) => database.run(statement))
  copies.push(database)

  return database
}

const loaderOf = (database) => ({ query: async (sql) => [database.query(sql).all()] })

const textOf = (file) => fs.readFileSync(file, 'utf8').replace(/\r\n/g, '\n')

const worldOf = async (moduleText = textOf(MODULE)) => ({
  options: (await loadUtilities(['game-options'], { stubs: STUBS, sources: { 'game-options': moduleText } }))['game-options'],
  pageOptions: await loadPage('pages/intelligence', { stubs: STUBS, modules: { 'utilities/appearance': APPEARANCE }, sources: { 'pages/intelligence': textOf(PAGE), 'utilities/game-options': moduleText } }),
})

const pageOf = async (world, database) => {
  const page = instantiate(world.pageOptions, { $store: { getters: { StartYear: 2000, historyRecorded: true, config: { get: (_key, fallback) => fallback }, 'capabilities/blockedBonuses': new Set() }, state: { history: { revision: 0 } }, dispatch: () => Promise.resolve() }, database: loaderOf(database), GameID: FIXTURE.gameId, RaceID: FIXTURE.raceId, data: { selectedId: null } })

  for (const name of ['lostColonies', 'populations']) {
    await page.runAsync(name)
  }

  return page
}

// The statement as the page's own template draws it: the element that carries its mark, rendered with the page's text.
const statementOf = (page) => {
  const line = textOf(PAGE).split('\n').find((text) => text.includes('data-lost-colonies'))

  if (!line) {
    throw new Error('the Intelligence page draws no element marked data-lost-colonies')
  }

  const { texts } = renderTree(`<template><div>${line.trim()}</div></template>`, { lostColoniesText: page.lostColoniesText })

  return texts.join('').trim()
}

const CHECKS = [
  {
    name: 'read: stored 1 is on, 0 is off, and anything the save does not hold is not stored',
    run: async ({ options }) => {
      const read = (database) => options.loadGameOption(loaderOf(database), { GameID: FIXTURE.gameId }, options.LOST_COLONIES)

      assert.equal(await read(copyOf('zero')), false, 'stored 0')
      assert.equal(await read(copyOf('one', specimenStatements('lost-colonies-on'))), true, 'stored 1')
      assert.equal(await read(copyOf('two', [`update FCT_Game set LostColonies = 2 where GameID = ${FIXTURE.gameId}`])), null, 'stored 2')
      assert.equal(await read(copyOf('blank', [`update FCT_Game set LostColonies = null where GameID = ${FIXTURE.gameId}`])), null, 'stored null')
      assert.equal(await read(copyOf('nogame', [`update FCT_Game set GameID = 9999 where GameID = ${FIXTURE.gameId}`])), null, 'no row for the game')
      assert.equal(await read(copyOf('nocolumn', ['alter table FCT_Game drop column LostColonies'])), null, 'no column')
    },
  },
  {
    name: 'read: every game of every 3.x save stores 0 and reads off',
    run: async ({ options }) => {
      const names = fs.readdirSync(path.join(root, 'saves')).filter((name) => /\.db$/i.test(name))
      let seen = 0

      for (const name of names) {
        const database = new Database(path.join(root, 'saves', name), { readonly: true })

        try {
          if (!database.query("select count(*) as found from pragma_table_xinfo('FCT_Game') where name = 'LostColonies'").get().found) {
            continue
          }

          for (const { GameID, LostColonies } of database.query('select GameID, LostColonies from FCT_Game').all()) {
            seen++
            assert.equal(LostColonies, 0, `${name} game ${GameID} stores the option`)
            assert.equal(await options.loadGameOption(loaderOf(database), { GameID }, options.LOST_COLONIES), false, `${name} game ${GameID} reads`)
          }
        } finally {
          database.close()
        }
      }

      assert.ok(seen >= 10, `the games read: ${seen}`)
    },
  },
  {
    name: 'statement: option 1 states it, the fixture with 0 states nothing, a save without the column states it is not stored',
    run: async (world) => {
      const on = statementOf(await pageOf(world, copyOf('stated', specimenStatements('lost-colonies-on'))))
      const off = statementOf(await pageOf(world, copyOf('plain')))
      const unknown = statementOf(await pageOf(world, copyOf('dropped', ['alter table FCT_Game drop column LostColonies'])))

      assert.ok(on.length > 0, 'the option on draws a statement')
      assert.equal(off, '', 'the option off draws none')
      assert.ok(unknown.length > 0, 'a save without the column draws a statement')
      assert.notEqual(unknown, on, 'not stored is not stated as on')
      assert.equal(world.options.lostColoniesStatement(false), null, 'the text of the option off')
    },
  },
  {
    name: 'populations: the colonies the page reads are the same rows with the option on as off, and no template or script binds a population to it',
    run: async (world) => {
      const off = await pageOf(world, copyOf('same-off'))
      const on = await pageOf(world, copyOf('same-on', specimenStatements('lost-colonies-on')))

      assert.ok(off.populations.length > 0, 'the fixture holds observed colonies')
      assert.deepEqual(on.populations, off.populations, 'the colonies read')

      const bound = textOf(PAGE).split('\n').filter((line) => /lostColonies/.test(line) && !/data-lost-colonies|lostColoniesText|loadGameOption|LOST_COLONIES|lostColoniesStatement|lostColonies: |tracked\('lostColonies'|Lost Colonies game option/.test(line))

      assert.deepEqual(bound, [], 'lines of the page that use the option beyond the statement')
    },
  },
]

const MUTANTS = [
  { name: 'any stored number read as on', from: 'typeof raw === \'number\' && (raw === 0 || raw === 1) ? raw === 1', to: 'typeof raw === \'number\' ? raw >= 0', fails: ['read: stored 1', 'statement'] },
  { name: 'a save without the column read as off', from: 'const values = Object.fromEntries(fields.map((field) => [field, null]))', to: 'const values = Object.fromEntries(fields.map((field) => [field, false]))', fails: ['read: stored 1', 'statement'] },
  { name: 'the statement drawn while the option is off', from: 'if (option === false) {\n    return null', to: 'if (option === 7) {\n    return null', fails: ['statement'] },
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
  let passed = 0
  let total = 0

  try {
    const failed = await failedOf(await worldOf())

    total += CHECKS.length
    passed += CHECKS.length - failed.length
    failed.forEach(({ name, message }) => console.log(`FAIL ${name}\n     ${message.split('\n').join('\n     ')}`))

    for (const mutant of mutating() ? MUTANTS : []) {
      total++

      try {
        const result = await failedOf(await worldOf(plantedPatch(MODULE, textOf(MODULE), mutant.from, mutant.to)))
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
        console.log(`FAIL mutant: ${mutant.name}\n     ${error.message}`)
      }
    }
  } finally {
    copies.forEach((database) => database.close())
    fs.rmSync(FOLDER, { recursive: true, force: true })
  }

  console.log(`${passed} of ${total} checks passed`)
  process.exitCode = passed === total ? 0 : 1
}

main()
