/*
  Checks the search of the icon picker (src/renderer/components/page/IconPicker.vue): the list Vite makes from @mdi/svg's meta.json (scripts/icon-search.mjs, `virtual:icon-search`) and the items and search of src/renderer/utilities/icons.js.

  bun scripts/check-icon-search.js [--no-mutations] [--only=<check id prefixes, comma-separated>] [--fault=<fault name prefix>]

  - every-icon (the module and the list): the picker offers one item per icon of the shipped font, counted from the font's own stylesheet variables (@mdi/font), each `mdi-<name>` with its name in words.
  - alias-search (the module and the list, against hand-picked icons of meta.json): "ship" finds the ferry by its alias and the ship wheel by its name; "cargo ship" finds the ferry and not the ship wheel, every word being needed; "petrol pump" finds the gas station by its aliases; "transportation water" finds the ferry by its tag; "truck fast" finds the truck by its name.
  - picker (Settings, in a browser over the fixture save, scripts/lib/page-server.js): the list is not read before a picker is focused; once focused, "ship" typed in the icon field of a new category offers the ferry.
  Each planted fault must fail a check named for it by a wrong value. Prints `N of N checks passed`; any failed check sets exit code 1.
*/
const fs = require('fs')
const path = require('path')
const { pathToFileURL } = require('url')
const { assert, kindOf, isSubjectThrow } = require('./lib/fault-credit')
const { loadModules } = require('./lib/page-loader')
const { mutating } = require('./lib/no-mutations')
const { patched } = require('./lib/mutant-source')
const { FIXTURE } = require('./lib/fixtures')

const root = path.resolve(__dirname, '..')
const FILES = {
  icons: 'src/renderer/utilities/icons.js',
  picker: 'src/renderer/components/page/IconPicker.vue',
  plugin: 'scripts/icon-search.mjs',
}
const read = (file) => fs.readFileSync(path.join(root, file), 'utf8').replace(/\r\n/g, '\n')
const ORIGINALS = Object.fromEntries(Object.entries(FILES).map(([name, file]) => [name, read(file)]))
const args = process.argv.slice(2)
const option = (name) => (args.find((arg) => arg.startsWith(`--${name}=`)) || '').split('=')[1] || null

// The icons of the font, from its own stylesheet variables: the oracle of the count.
const FONT_ICONS = [...read('node_modules/@mdi/font/scss/_variables.scss').matchAll(/^\s+"([a-z0-9-]+)": F[0-9A-F]+,?$/gm)].map(([, name]) => name)

// The plugin's list, from the plugin's text as given (a planted fault changes it): the module is written beside the original, so it resolves @mdi/svg as the original does, and removed after.
const rowsOf = async (text) => {
  const file = path.join(root, 'scripts', `.icon-search-${process.pid}-${Date.now()}.mjs`)

  fs.writeFileSync(file, text)
  try {
    return (await import(pathToFileURL(file).href)).iconSearchRows()
  } finally {
    fs.rmSync(file, { force: true })
  }
}

const modulesOf = async (texts) => {
  const loaded = await loadModules(['utilities/icons'], { sources: { 'utilities/icons': texts.icons } })

  return { icons: loaded['utilities/icons'], rows: await rowsOf(texts.plugin) }
}

const found = ({ icons, rows }, query) => icons.iconsFrom(rows).filter((item) => icons.iconMatches(item, query)).map((item) => item.value)

const UNIT = [
  {
    id: 'every-icon',
    name: 'every-icon: one item per icon of the shipped font, each `mdi-<name>` with its name in words',
    run: async ({ icons, rows }) => {
      const items = icons.iconsFrom(rows)
      const truck = items.find((item) => item.value === 'mdi-truck-fast-outline')

      assert.deepEqual([items.length, items.map((item) => item.value).sort().join(' ') === FONT_ICONS.map((name) => `mdi-${name}`).sort().join(' ')], [FONT_ICONS.length, true], 'the items against the font\'s icons')
      assert.equal(truck && truck.text, 'truck fast outline', 'an item\'s name in words')
    },
  },
  {
    id: 'alias-search',
    name: 'alias-search: a search finds an icon by its name, its aliases or its tags, every word being needed',
    run: async (modules) => {
      const has = (query, icon) => found(modules, query).includes(icon)

      assert.deepEqual([has('ship', 'mdi-ferry'), has('ship', 'mdi-ship-wheel')], [true, true], '"ship": the ferry by its alias, the ship wheel by its name')
      assert.deepEqual([has('cargo ship', 'mdi-ferry'), has('cargo ship', 'mdi-ship-wheel')], [true, false], '"cargo ship": the ferry, and not the ship wheel')
      assert.deepEqual([has('petrol pump', 'mdi-gas-station'), has('Transportation Water', 'mdi-ferry'), has('truck-fast', 'mdi-truck-fast')], [true, true, true], 'by aliases, by a tag, by a name typed with a dash')
    },
  },
]

let ENV = null
const IDS = { game: FIXTURE.gameName, race: FIXTURE.raceName, GameID: FIXTURE.gameId, RaceID: FIXTURE.raceId }

const setUp = async () => {
  const { startPageServer } = require('./lib/page-server')
  const server = await startPageServer({ save: path.join(root, FIXTURE.file) })
  const chrome = await require('playwright').chromium.launch()

  await server.warm(chrome, { routes: ['/settings'] })
  ENV = { server, chrome }
}

const tearDown = async () => {
  if (!ENV) return
  await ENV.chrome.close().catch(() => {})
  await ENV.server.stop().catch(() => {})
}

const observe = async (texts) => {
  const { openRoute } = require('./lib/app-page')
  const replaced = ['icons', 'picker'].filter((name) => texts[name] !== ORIGINALS[name])
  const seen = {}

  replaced.forEach((name) => ENV.server.replace(FILES[name], texts[name]))

  const context = await ENV.chrome.newContext({ viewport: { width: 1920, height: 1080 } })

  try {
    const { page } = await openRoute(context, ENV.server.url, { ...IDS, route: '/settings' })
    const requested = []

    page.on('request', (request) => { if (request.url().includes('icon-search')) requested.push(request.url()) })
    await page.waitForSelector('input[data-curation-category-new-icon]', { timeout: 120000 })
    await page.waitForTimeout(1500)
    seen.beforeFocus = requested.length
    await page.click('input[data-curation-category-new-icon]')
    await page.waitForSelector('.menuable__content__active .v-list-item', { timeout: 30000 }).catch(() => {})
    seen.afterFocus = requested.length
    await page.fill('input[data-curation-category-new-icon]', 'ship')
    await page.waitForTimeout(800)
    seen.offered = await page.evaluate(() => [...document.querySelectorAll('.menuable__content__active .v-list-item')].map((item) => {
      const icon = item.querySelector('.v-icon')

      return icon ? [...icon.classList].find((name) => name.startsWith('mdi-') && name !== 'mdi') || null : null
    }))
  } finally {
    await context.close().catch(() => {})
    replaced.forEach((name) => ENV.server.replace(FILES[name], null))
  }

  return seen
}

const PAGE = [
  {
    id: 'picker',
    name: 'picker: the list is read on the first focus of a picker, not before, and "ship" offers the ferry',
    run: async (_modules, seen) => {
      assert.deepEqual([seen.beforeFocus, seen.afterFocus > 0], [0, true], 'requests of the list before and after the first focus')
      assert.deepEqual([seen.offered.includes('mdi-ferry'), seen.offered.includes('mdi-ship-wheel')], [true, true], `the icons offered for "ship" (${seen.offered.slice(0, 8).join(', ')})`)
    },
  },
]

const MUTANTS = [
  // eslint-disable-next-line no-template-curly-in-string
  { name: 'an item is searched by its name alone', target: 'icons', from: "words: `${name.replace(/-/g, ' ')} ${words}`", to: "words: name.replace(/-/g, ' ')", fails: ['alias-search', 'picker'] },
  { name: 'any word of a search is enough', target: 'icons', from: 'return words.every((word) => item.words.includes(word))', to: 'return words.some((word) => item.words.includes(word))', fails: ['alias-search'] },
  { name: 'the list leaves the aliases out', target: 'plugin', from: '[...one.aliases.map((alias) => alias.replace(/-/g, \' \')), ...one.tags]', to: '[...one.tags]', fails: ['alias-search'] },
  { name: 'the list leaves the tags out', target: 'plugin', from: '[...one.aliases.map((alias) => alias.replace(/-/g, \' \')), ...one.tags]', to: '[...one.aliases.map((alias) => alias.replace(/-/g, \' \'))]', fails: ['alias-search'] },
  { name: 'the list drops deprecated icons', target: 'plugin', from: "JSON.parse(fs.readFileSync(require.resolve('@mdi/svg/meta.json'), 'utf8')).map(", to: "JSON.parse(fs.readFileSync(require.resolve('@mdi/svg/meta.json'), 'utf8')).filter((one) => !one.deprecated).map(", fails: ['every-icon'] },
  { name: 'the picker reads the list when it is made', target: 'picker', from: '  data: () => ({ all: null, loading: false }),\n', to: '  data: () => ({ all: null, loading: false }),\n  created () { this.load() },\n', fails: ['picker'] },
  { name: 'the picker searches by name alone', target: 'picker', from: ':filter="iconMatches" ', to: '', fails: ['picker'] },
]

const ALL = [...UNIT.map((one) => ({ ...one, kind: 'unit' })), ...PAGE.map((one) => ({ ...one, kind: 'page' }))]

const run = async (texts, ids) => {
  const chosen = ALL.filter((one) => ids.includes(one.id))
  const modules = await modulesOf(texts)
  let seen = null
  const failed = []

  if (chosen.some((one) => one.kind === 'page')) {
    if (!ENV) await setUp()
    seen = await observe(texts)
  }

  for (const one of chosen) {
    try {
      await one.run(modules, seen)
    } catch (error) {
      failed.push({ id: one.id, name: one.name, message: error.message, value: kindOf(error) === 'assertion' && !isSubjectThrow(error) })
    }
  }

  return failed
}

const main = async () => {
  const only = option('only')
  const faultOnly = option('fault')
  const ids = ALL.map((one) => one.id).filter((id) => !only || only.split(',').some((prefix) => id.startsWith(prefix)))
  let passed = 0
  let total = 0

  try {
    if (!faultOnly) {
      const failed = await run(ORIGINALS, ids)

      total += ids.length
      passed += ids.length - failed.length
      failed.forEach(({ name, message }) => console.log(`FAIL ${name}\n     ${message.split('\n').join('\n     ')}`))
      ids.filter((id) => !failed.some((one) => one.id === id)).forEach((id) => console.log(`ok   ${ALL.find((one) => one.id === id).name}`))
    }

    if (mutating() || faultOnly) {
      for (const mutant of MUTANTS.filter((one) => !faultOnly || one.name.startsWith(faultOnly))) {
        total++

        const texts = { ...ORIGINALS, [mutant.target]: patched(path.join(root, FILES[mutant.target]), ORIGINALS[mutant.target], mutant.from, mutant.to) }
        const failed = await run(texts, mutant.fails)

        if (failed.length && failed.every((one) => one.value)) {
          passed++
          console.log(`ok   fault: ${mutant.name} (caught by ${failed.map((one) => one.id).join(', ')})`)
        } else {
          console.log(`FAIL fault: ${mutant.name}${failed.length ? ` (failed without a wrong value: ${failed.map((one) => one.message.split('\n')[0]).join('; ')})` : ' (not caught)'}`)
        }
      }
    }
  } finally {
    await tearDown()
  }

  console.log(`${passed} of ${total} checks passed`)
  process.exitCode = passed === total ? 0 : 1
}

main().catch((error) => {
  console.error(error)
  process.exitCode = 1
})
