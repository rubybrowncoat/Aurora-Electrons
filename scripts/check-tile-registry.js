/*
  Checks the registry of page tiles (src/renderer/utilities/tile-registry.js): the stat tiles each page opens with, named `<page>.<hook>`, which a custom page's tile strip offers and draws.

  bun scripts/check-tile-registry.js [--no-mutations] [--only=<check id prefixes, comma-separated>] [--fault=<fault name prefix>]

  - keys, live-tile (the module, against hand-worked lists): each key is its page and hook, held once, its page a page of utilities/sections.js and its hook of the letters a key allows; a key the registry lacks finds nothing; the tile of an entry is found among the rows a page draws by its hook or one of its `also`, and nothing is found when no row holds it.
  - pages-listed (the templates): every page that draws a row of stat tiles is in the registry, and every page in the registry draws one.
  - entries-drawn, tiles-listed (every page of the registry in a browser over a copy of the fixture save, scripts/lib/page-server.js, under each view a row of it is drawn in): every entry's tile is drawn by its page in its row's view, and every tile a page's own rows draw carries a hook the registry holds for that view.
  Each planted fault must fail a check named for it by a wrong value. Prints `N of N checks passed`; any failed check sets exit code 1.
*/
const fs = require('fs')
const path = require('path')
const { assert, kindOf, isSubjectThrow } = require('./lib/fault-credit')
const { loadModules } = require('./lib/page-loader')
const { mutating } = require('./lib/no-mutations')
const { patched } = require('./lib/mutant-source')
const { FIXTURE } = require('./lib/fixtures')

const root = path.resolve(__dirname, '..')
const PAGES_DIR = 'src/renderer/pages'
const FILES = {
  registry: 'src/renderer/utilities/tile-registry.js',
  sections: 'src/renderer/utilities/sections.js',
  hauling: `${PAGES_DIR}/hauling.vue`,
  sensorView: 'src/renderer/utilities/sensor-view.js',
}
const read = (file) => fs.readFileSync(path.join(root, file), 'utf8').replace(/\r\n/g, '\n')
const ORIGINALS = Object.fromEntries(Object.entries(FILES).map(([name, file]) => [name, read(file)]))
const args = process.argv.slice(2)
const option = (name) => (args.find((arg) => arg.startsWith(`--${name}=`)) || '').split('=')[1] || null

const HOOK = /^[A-Za-z0-9-]+$/

const modulesOf = async (texts) => {
  const loaded = await loadModules(['utilities/tile-registry', 'utilities/sections'], { sources: { 'utilities/tile-registry': texts.registry, 'utilities/sections': texts.sections } })

  return { registry: loaded['utilities/tile-registry'], sections: loaded['utilities/sections'] }
}

// The pages whose template draws a row of stat tiles, read from the page files.
const tilePagesOfTemplates = () => fs.readdirSync(path.join(root, PAGES_DIR)).filter((file) => file.endsWith('.vue') && /<stat-tiles\b/.test(read(`${PAGES_DIR}/${file}`))).map((file) => file.slice(0, -4)).sort()

// The route of a page under a view, as a link to it reads.
const routeOf = (page, view) => `${page === 'empires' ? '/' : `/${page}`}${view ? `?${view.field}=${view.value}` : ''}`

const UNIT = [
  {
    id: 'keys',
    name: 'keys: each key is its page and hook, held once, of a registry page and the letters a hook allows; an unknown key finds nothing',
    run: async ({ registry, sections }) => {
      const list = registry.TILE_REGISTRY
      const keys = list.map((entry) => entry.key)

      assert.deepEqual(list.filter((entry) => entry.key !== `${entry.page}.${entry.hook}`).map((entry) => entry.key), [], 'keys that are not their page and hook')
      assert.deepEqual(keys.filter((key, at) => keys.indexOf(key) !== at), [], 'keys held twice')
      assert.deepEqual(list.filter((entry) => !sections.isPage(entry.page) || !HOOK.test(entry.hook) || entry.also.some((hook) => !HOOK.test(hook))).map((entry) => entry.key), [], 'entries of no registry page or with a hook a key cannot hold')
      assert.deepEqual([registry.tileOf('routes.jumps') && registry.tileOf('routes.jumps').label, registry.tileOf('routes.nowhere'), registry.tileOf('constructor.x'), registry.tileOf(null), registry.tilesOfPage('sensors').length], ['Jumps', null, null, null, 8], 'lookups by key and page')
    },
  },
  {
    id: 'live-tile',
    name: 'live-tile: an entry\'s tile is found among the drawn rows by its hook or an alternative, and nothing when no row holds it',
    run: async ({ registry }) => {
      const labs = registry.tileOf('production.research-idle')
      const idle = { hook: 'research-idle', value: '3 of 9' }
      const off = { hook: 'research-off', value: 'Research off' }
      const jobs = { hook: 'jobs', value: '4' }

      assert.deepEqual([registry.liveTileOf([[jobs], [idle]], labs), registry.liveTileOf([[jobs, off]], labs), registry.liveTileOf([[jobs]], labs), registry.liveTileOf([], labs), registry.liveTileOf([[{ value: '1' }, jobs]], registry.tileOf('production.jobs'))], [idle, off, null, null, jobs], 'the tiles found')
    },
  },
  {
    id: 'pages-listed',
    name: 'pages-listed: every page that draws stat tiles is in the registry, and every registry page draws them',
    run: async ({ registry }) => {
      assert.deepEqual([...registry.TILE_PAGES].sort(), tilePagesOfTemplates(), 'the registry pages against the templates')
    },
  },
]

// The browser part: one page server over a copy of the fixture save, one Chromium.
let ENV = null
const IDS = { game: FIXTURE.gameName, race: FIXTURE.raceName, GameID: FIXTURE.gameId, RaceID: FIXTURE.raceId }

const setUp = async () => {
  const { startPageServer } = require('./lib/page-server')
  const folder = fs.mkdtempSync(path.join(require('os').tmpdir(), 'ae-tile-registry-'))
  const file = path.join(folder, 'save.db')

  fs.copyFileSync(path.join(root, FIXTURE.file), file)

  const server = await startPageServer({ save: file })
  const chrome = await require('playwright').chromium.launch()

  await server.warm(chrome, { routes: ['/production', '/sensors'] })
  ENV = { server, chrome, folder, seen: new Map() }
}

const tearDown = async () => {
  if (!ENV) return
  await ENV.chrome.close().catch(() => {})
  await ENV.server.stop().catch(() => {})
  fs.rmSync(ENV.folder, { recursive: true, force: true })
}

// In the page: the tiles of the rows the open page draws itself (a StatTiles of its own template, not of a component inside it), each `{ hook, label }`, and the `data-tile` hooks drawn in the main area.
const OWN_TILES = () => {
  const match = window.$app.$route.matched[0]
  const page = match && match.instances.default
  const rows = []
  const walk = (vm) => vm.$children.forEach((child) => {
    if (child.$options.name === 'StatTiles' && child.$vnode && child.$vnode.context === page) rows.push(child.tiles.map((tile) => ({ hook: typeof tile.hook === 'string' ? tile.hook : null, label: tile.label })))
    walk(child)
  })

  if (page) walk(page)

  return { rows, drawn: [...document.querySelectorAll('.v-main [data-tile]')].map((element) => element.getAttribute('data-tile')) }
}

const observe = async (texts, routes) => {
  const { openRoute, LIMIT } = require('./lib/app-page')
  const { settled } = require('./lib/browser-observe')
  const pageLoading = require('./page-loading')
  const replaced = ['hauling', 'sensorView'].filter((name) => texts[name] !== ORIGINALS[name])
  const memo = JSON.stringify([routes, replaced.map((name) => texts[name])])

  if (ENV.seen.has(memo)) return ENV.seen.get(memo)

  replaced.forEach((name) => ENV.server.replace(FILES[name], texts[name]))

  const seen = { errors: [], routes: {} }
  const context = await ENV.chrome.newContext({ viewport: { width: 1920, height: 1080 } })

  try {
    const { page } = await openRoute(context, ENV.server.url, { ...IDS, route: '/about' })

    page.on('pageerror', (error) => seen.errors.push(error.message))

    for (const route of routes) {
      await page.evaluate((target) => window.$app.$router.push(target, () => {}, () => {}), route)
      await page.waitForFunction(pageLoading.arrived, route, { timeout: LIMIT })
      await settled(page, { limit: LIMIT, loading: pageLoading })
      // The row is drawn once the page has read what it needs: waited for, within the limit, then read as it is.
      await page.waitForFunction(() => document.querySelectorAll('.v-main .stat-tile').length > 0, null, { timeout: 30000 }).catch(() => {})
      seen.routes[route] = await page.evaluate(OWN_TILES)
    }

    await page.close()
  } finally {
    await context.close().catch(() => {})
    replaced.forEach((name) => ENV.server.replace(FILES[name], null))
  }

  ENV.seen.set(memo, seen)

  return seen
}

// The registry's rows: each page and view once, with the entries drawn in it.
const rowsOf = (registry) => {
  const rows = new Map()

  registry.TILE_REGISTRY.forEach((entry) => {
    const route = routeOf(entry.page, entry.view)

    if (!rows.has(route)) rows.set(route, { route, page: entry.page, entries: [] })
    rows.get(route).entries.push(entry)
  })

  return [...rows.values()]
}

const PAGE = [
  {
    id: 'entries-drawn',
    name: 'entries-drawn: every entry\'s tile is drawn by its page\'s own rows in its view',
    run: async ({ registry }, seen) => {
      const missing = rowsOf(registry).flatMap((row) => {
        const drawn = new Set((seen.routes[row.route] || { rows: [] }).rows.flat().map((tile) => tile.hook))

        return row.entries.filter((entry) => ![entry.hook, ...entry.also].some((hook) => drawn.has(hook))).map((entry) => `${row.route} ${entry.key}`)
      })

      assert.deepEqual(missing, [], 'entries whose tile the page does not draw')
    },
  },
  {
    id: 'tiles-listed',
    name: 'tiles-listed: every tile a page\'s own rows draw carries a hook the registry holds for that view, written as its data-tile',
    run: async ({ registry }, seen) => {
      const stray = rowsOf(registry).flatMap((row) => {
        const known = new Set(row.entries.flatMap((entry) => [entry.hook, ...entry.also]))
        const observed = seen.routes[row.route] || { rows: [], drawn: [] }
        const drawn = new Set(observed.drawn)

        return observed.rows.flat().filter((tile) => tile.hook === null || !known.has(tile.hook) || !drawn.has(tile.hook)).map((tile) => `${row.route} ${tile.hook === null ? `no hook (${tile.label})` : tile.hook}`)
      })

      assert.deepEqual(stray, [], 'tiles drawn without a hook of the registry')
      assert.deepEqual(rowsOf(registry).filter((row) => !(seen.routes[row.route] || { rows: [] }).rows.length).map((row) => row.route), [], 'views that draw no row of their own')
    },
  },
]

const MUTANTS = [
  { name: 'a hook renamed in the registry', target: 'registry', from: "tile('jumps', 'Jumps')", to: "tile('jump-count', 'Jumps')", fails: ['entries-drawn', 'tiles-listed'] },
  { name: 'a page tile without its hook', target: 'hauling', from: "          label: 'Freighters and colony ships',\n          hook: 'freighters',\n", to: "          label: 'Freighters and colony ships',\n", fails: ['tiles-listed'] },
  { name: 'a row filed under the wrong view', target: 'registry', from: "tile('beam-cost', 'Beam fire control cost')], mode('beam'))", to: "tile('beam-cost', 'Beam fire control cost')], mode('active'))", fails: ['entries-drawn'] },
  { name: 'a page left out of the registry', target: 'registry', from: "  lagrange: [row([tile('stable-points'", to: "  lagrangeGone: [row([tile('stable-points'", fails: ['pages-listed', 'keys'] },
  { name: 'an alternative hook is ignored', target: 'registry', from: 'const hooks = [entry.hook, ...entry.also]', to: 'const hooks = [entry.hook]', fails: ['live-tile'] },
  { name: 'a key looked up by its page', target: 'registry', from: "export const tileOf = (key) => (typeof key === 'string' && BY_KEY.get(key)) || null", to: "export const tileOf = (key) => (typeof key === 'string' && TILE_REGISTRY.find((entry) => key.split('.')[0] === entry.page)) || null", fails: ['keys'] },
  { name: 'a sensor tile hook shared by two rows', target: 'sensorView', from: "{ label: 'Cost', hook: 'beam-cost',", to: "{ label: 'Cost', hook: 'pair-cost',", fails: ['tiles-listed'] },
]

const ALL = [...UNIT.map((one) => ({ ...one, kind: 'unit' })), ...PAGE.map((one) => ({ ...one, kind: 'page' }))]

const run = async (texts, ids) => {
  const chosen = ALL.filter((one) => ids.includes(one.id))
  const modules = await modulesOf(texts)
  let seen = null
  const failed = []

  if (chosen.some((one) => one.kind === 'page')) {
    if (!ENV) await setUp()
    seen = await observe(texts, rowsOf(modules.registry).map((row) => row.route))
  }

  for (const one of chosen) {
    try {
      await one.run(modules, seen)
    } catch (error) {
      failed.push({ id: one.id, name: one.name, message: error.message, value: kindOf(error) === 'assertion' && !isSubjectThrow(error) })
    }
  }

  return { failed, errors: seen ? seen.errors : [] }
}

const main = async () => {
  const only = option('only')
  const faultOnly = option('fault')
  const ids = ALL.map((one) => one.id).filter((id) => !only || only.split(',').some((prefix) => id.startsWith(prefix)))
  let passed = 0
  let total = 0

  try {
    if (!faultOnly) {
      const { failed, errors } = await run(ORIGINALS, ids)

      total += ids.length
      passed += ids.length - failed.length
      failed.forEach(({ name, message }) => console.log(`FAIL ${name}\n     ${message.split('\n').join('\n     ')}`))
      ids.filter((id) => !failed.some((one) => one.id === id)).forEach((id) => console.log(`ok   ${ALL.find((one) => one.id === id).name}`))
      errors.forEach((error) => console.log(`NOTE page error: ${error}`))
    }

    if (mutating() || faultOnly) {
      for (const mutant of MUTANTS.filter((one) => !faultOnly || one.name.startsWith(faultOnly))) {
        total++

        const texts = { ...ORIGINALS, [mutant.target]: patched(path.join(root, FILES[mutant.target]), ORIGINALS[mutant.target], mutant.from, mutant.to) }
        const { failed } = await run(texts, mutant.fails)

        if (failed.length === mutant.fails.length && failed.every((one) => one.value)) {
          passed++
          console.log(`ok   fault: ${mutant.name} (caught by ${failed.map((one) => one.id).join(', ')})`)
        } else {
          console.log(`FAIL fault: ${mutant.name}${failed.length ? ` (failed: ${failed.map((one) => `${one.id}${one.value ? '' : ' without a wrong value'}`).join(', ')} of ${mutant.fails.join(', ')})` : ' (not caught)'}`)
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
