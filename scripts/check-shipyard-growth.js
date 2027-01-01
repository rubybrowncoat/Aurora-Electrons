/*
  Checks the Yards and Growth views of the Shipyards page: the price and the time of growing a shipyard (src/renderer/utilities/shipyard-growth.js), the task rows the yard read carries (src/renderer/utilities/refits.js `loadYards`), the views themselves (src/renderer/pages/shipyards.vue) and the named links to a yard from the Production Recap, the yard warnings and the Tech Tree.

  bun scripts/check-shipyard-growth.js [--no-mutations]

  Utility checks work prices and times by hand. Page checks exercise computed rows on independent yards and real Chromium view controls, inventory sorting, task columns and Production, Warnings and Tech Tree links over a disposable fixture copy. The real persisted-view mixin and SQLite loaders retain their separate checks.

  The loaders run on an in-memory save built in this script, and on the fixture save (scripts/lib/fixtures.js, read-only), whether or not the save is there: a save that is not there is skipped. On a save that holds activities, the stored build points of every yard activity of types 1 to 6 (the slipway and the five capacity steps) are compared with the rules' price; the stored build points of a continual activity are 0, so the continual price has no stored comparison. The fixture holds no activity of types 1 to 6, so the stored comparisons and the totals pinned from two saves of the earlier line (64 of 64 equal once the race's operations factor applies, 63 of them at a factor of 1) are printed as needs tier b. No save holds an activity of the 500 or 2,000 ton steps, so those two rest on the pattern of the others.
  A mapped mutation is rejected if a required save fixture is absent. Browser variants share a warm page server and restore source overrides before the next observation.

  A Light yard (type 4: 1,000 t, five slipways, no tooling) and a task that repeats (NumShips 3) are worked by hand. The Light yard is offered the slipway alone, priced and timed at the full weight of a naval yard; a repeating task's date is its balance plus the whole cost of each later ship over the rate, worked here from the seconds of the game's own date (|TotalBP - CompletedBP| / the yard's build rate x the seconds of a year, plus |TotalBP| / the yard's build rate x the seconds of a year x (NumShips - 1)) and the class weight of its rate, never from the utility. The fixture's own Light yards are read as they are, and a copy of the fixture in the OS temp directory holds a task of three ships at its naval yard and a task of two ships moved to one of the Light yards; the owner's saves are never changed. The mineral projection of a task of three ships is its ship in hand's alone (the ship's minerals times the share of its build points left), so planting the count changes no colony's need.

  Each mutation of the utility, the loader, the page or the other sources must fail the checks it names. Exit code 1 when a check fails.
*/
const fs = require('fs')
const os = require('os')
const path = require('path')
const sqlite3 = require('sqlite3')
const Vue = require('vue')
const { assert, kindOf, isSubjectThrow } = require('./lib/fault-credit')
const { loadUtilities } = require('./lib/utilities')
const { loadPage, instantiate } = require('./lib/page-loader')
const { patched } = require('./lib/mutant-source')
const { endSection, runSections, printSection } = require('./lib/check-sections')
const { observe, validate, HarnessError, installScreen, settled } = require('./lib/browser-observe')
const { FIXTURE } = require('./lib/fixtures')

const root = path.resolve(__dirname, '..')
const renderer = path.join(root, 'src', 'renderer')
const FILES = {
  G: path.join(renderer, 'utilities', 'shipyard-growth.js'),
  R: path.join(renderer, 'utilities', 'refits.js'),
  D: path.join(renderer, 'utilities', 'deep-links.js'),
  P: path.join(renderer, 'pages', 'shipyards.vue'),
  PR: path.join(renderer, 'pages', 'production.vue'),
  W: path.join(renderer, 'utilities', 'warnings', 'industry.js'),
  L: path.join(renderer, 'components', 'research', 'LinesView.vue'),
  PV: path.join(renderer, 'components', 'research', 'PathView.vue'),
  PD: path.join(renderer, 'utilities', 'production.js'),
  T: path.join(renderer, 'utilities', 'shipyard-types.js'),
  CM: path.join(renderer, 'utilities', 'colony-minerals.js'),
}
const { G, R, D, P, PR, W, L, PV, PD, T, CM } = Object.fromEntries(Object.keys(FILES).map((key) => [key, key]))
const NAMES = ['shipyard-growth', 'refits', 'production', 'provenance', 'deep-links', 'shipyard-types', 'colony-minerals']
const SAVES = [FIXTURE.file]
// The checks of the saves that a save with no case for them leaves out, by the reason (the fixture holds no stored activity of types 1 to 6): needs tier b. The head prints them and a mutation is not required to fail them.
const NO_CASE = new Map()
const NO_ACTIVITY = 'the fixture holds no stored shipyard activity of types 1 to 6, so the counts and prices pinned from two saves of the earlier line have no case in it'
const NO_LIGHT = 'the save holds no light yard, so the slipway-only offer and the full naval weight of a light yard have no case in it'
// The yards of each save that belong to a ship (FCT_Shipyard.ParentShipID above 0), read by hand from the saves: two yards of race 784 in the fixture (24, 25).
const SHIP_BASED_YARDS = { [path.basename(FIXTURE.file)]: [24, 25] }

const requireOf = (specifier) => `createRequire(${JSON.stringify(path.join(root, 'package.json'))})(${JSON.stringify(specifier)})`

const STUBS = {
  'electron-store': 'export default class Config { get store() { return {} } set store(value) {} update(change) { this.store = change(this.store) } }',
  dayjs: `import { createRequire } from 'node:module'\nexport default ${requireOf('dayjs')}`,
  'dayjs/plugin/utc.js': `import { createRequire } from 'node:module'\nexport default ${requireOf('dayjs/plugin/utc.js')}`,
  romanum: 'export default { toNumeral: String }',
}

// A stand-in for the production-modifiers mixin, which needs the app: the modifiers are the page's data.
const MIXIN_STUB = 'export default { methods: { populationCapacityResult(id, kind) { return { id, kind } } }, asyncComputed: { populationProductionModifiers: { get() { return {} }, default: {} } } }'

// The real persisted-view mixin, for the checks of what the page keeps when it is left and opened again.
const PERSISTED_VIEW_SOURCE = fs.readFileSync(path.join(renderer, 'mixins', 'persisted-view.js'), 'utf8')

// An in-memory stand-in for the settings store: values are kept as text, as the file keeps them, and `reopened` is a restart (another store over what the file holds).
class MemoryConfig {
  constructor(entries = []) {
    this.values = new Map(entries)
  }

  get(key, fallback) {
    return this.values.has(key) ? JSON.parse(this.values.get(key)) : fallback
  }

  set(key, value) {
    this.values.set(key, JSON.stringify(value))
  }

  reopened() {
    return new MemoryConfig([...this.values])
  }
}

const flush = async () => {
  await Vue.nextTick()
  await Vue.nextTick()
}

// The asynchronous computed values a page declares, as the data that holds their defaults.
const asyncDefaults = (options) => {
  const flat = (part) => [...(part.mixins || []).flatMap(flat), part]

  return Object.fromEntries(flat(options).flatMap((part) => Object.entries(part.asyncComputed || {})).map(([name, read]) => [name, typeof read.default === 'function' ? read.default.call({}) : read.default]))
}

let failures = 0
let checks = 0

const check = (name, result, detail = '') => {
  const ok = result === true

  checks++

  if (!ok) {
    failures++
  }

  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${ok ? (detail ? `  [${detail}]` : '') : `  [${typeof result === 'string' ? result : 'false'}]`}`)
}

const SHORT_LIMIT = Number(process.env.SHORT_LIMIT) || 300
const DROPPED = new Set(['rule', 'inputs', 'assumptions'])

const short = (value) => {
  const text = JSON.stringify(value, (key, item) => (DROPPED.has(key) ? undefined : item))

  return text === undefined ? 'undefined' : text.length > SHORT_LIMIT ? `${text.slice(0, SHORT_LIMIT)}…` : text
}

const near = (actual, expected, tolerance = 1e-6) => typeof actual === 'number' && Number.isFinite(actual) && Math.abs(actual - expected) <= tolerance * Math.max(1, Math.abs(expected))
// Only call these at comparisons of returned, rendered or persisted values.
const same = (actual, expected) => { assert.deepEqual(actual, expected); return true }
const sameNumber = (actual, expected) => { assert.ok(near(actual, expected), `${short(actual)} != ${short(expected)}`); return true }
const sameNumbers = (actual, expected) => { assert.equal(actual.length, expected.length); actual.forEach((value, index) => sameNumber(value, expected[index])); return true }
const finiteAll = (value) => (typeof value === 'number' ? Number.isFinite(value) : Array.isArray(value) ? value.every(finiteAll) : value !== null && typeof value === 'object' ? Object.values(value).every(finiteAll) : true)
const figuresOf = (text) => (text.match(/[+−-]?(?:\d{1,3}(?:[,'\u202F]\d{3})+|\d+)(?:\.\d+)?/g) || []).map((number) => Number(number.replace(/[,'\u202F]/g, '').replace('−', '-')))
const hasFigures = (text, wanted) => {
  const figures = figuresOf(text)

  return wanted.every((number) => figures.includes(number))
}
const BROWSER_KEYS = new Set(['page-template', 'named-links', 'rendered-light', 'rendered-repeat'])
const browserFault = (fault) => fault.fails.some((key) => BROWSER_KEYS.has(key))
const PAGE_TIMEOUT = 60000
let pageSession = null

const closeBrowser = async () => {
  const held = pageSession

  pageSession = null

  if (held) {
    try {
      if (held.browser) await held.browser.close()
    } finally {
      try {
        if (held.server) {
          try {
            for (const file of held.replaced) held.server.replace(file, null)
          } finally {
            await held.server.stop()
          }
        }
      } finally {
        fs.rmSync(held.folder, { recursive: true, force: true })
      }
    }
  }
}

// Three real yards on a disposable copy give the table known low/high and
// unknown capacities. No app value or component is substituted in the browser.
const browserSession = async () => {
  if (pageSession) return pageSession

  const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'growth-screen-'))
  const file = path.join(folder, 'save.db')
  const held = { folder, browser: null, server: null, current: null, replaced: [] }

  pageSession = held

  try {
    const source = path.join(root, SAVES[0])

    if (!fs.existsSync(source)) throw new HarnessError(`Required rendered-page fixture is absent: ${SAVES[0]}`)
    fs.copyFileSync(source, file)

    const raw = await new Promise((resolve, reject) => {
      const database = new sqlite3.Database(file, (error) => error ? reject(error) : resolve(database))
    })
    const database = { query: rawQuery(raw) }

    try {
      const yards = await rowsOf(database, `select ShipyardID from FCT_Shipyard where GameID = ${FIXTURE.gameId} and RaceID = ${FIXTURE.raceId} order by ShipyardID limit 3`)

      if (yards.length !== 3) throw new HarnessError('The rendered inventory fixture needs three own yards')

      for (const [index, yard] of yards.entries()) {
        await execOf(raw, `update FCT_Shipyard set ShipyardName = 'Growth probe ${['low', 'high', 'unknown'][index]}', Capacity = ${[1000, 2000, 'null'][index]} where ShipyardID = ${yard.ShipyardID}`)
      }

      const [task] = await rowsOf(database, `select t.TaskID, t.UnitName, t.ShipyardID, t.PopulationID, y.ShipyardName from FCT_ShipyardTask t join FCT_Shipyard y on y.ShipyardID = t.ShipyardID where t.GameID = ${FIXTURE.gameId} and t.RaceID = ${FIXTURE.raceId} and t.TaskTypeID = 0 and t.Paused = 0 and (select sum(s.Slipways) from FCT_Shipyard s where s.PopulationID = t.PopulationID) > (select count(*) from FCT_ShipyardTask s where s.PopulationID = t.PopulationID) order by t.TaskID limit 1`)
      const [tech] = await rowsOf(database, `select t.TechSystemID from FCT_TechSystem t join FCT_RaceTech r on r.TechID = t.TechSystemID where r.GameID = ${FIXTURE.gameId} and r.RaceID = ${FIXTURE.raceId} and t.TechTypeID = 30 order by t.TechSystemID limit 1`)
      const obsoleteYards = () => rowsOf(database, `select count(*) as n from FCT_Shipyard y join FCT_ShipClass c on c.ShipClassID = y.BuildClassID where y.GameID = ${FIXTURE.gameId} and y.RaceID = ${FIXTURE.raceId} and c.Obsolete = 1`)

      if (!(await obsoleteYards())[0].n) {
        // The fixture holds no obsolete class on a yard: the class of the first tooled yard is marked obsolete on the disposable copy, as a player would on the Ship Classes page.
        await execOf(raw, `update FCT_ShipClass set Obsolete = 1 where ShipClassID = (select BuildClassID from FCT_Shipyard where GameID = ${FIXTURE.gameId} and RaceID = ${FIXTURE.raceId} and BuildClassID > 0 order by ShipyardID limit 1)`)
      }

      const [obsolete] = await obsoleteYards()

      if (!task || !tech || !obsolete.n) throw new HarnessError('The named-link fixture needs a construction task, idle capacity, an obsolete yard and researched build-rate tech')

      // Yard names repeat across colonies, so the search for the yard of the task would open the first of several: the yard gets a name of its own on the disposable copy.
      task.ShipyardName = 'Growth task probe'
      await execOf(raw, `update FCT_Shipyard set ShipyardName = 'Growth task probe' where ShipyardID = ${task.ShipyardID}`)

      // Two plants on the disposable copy, as a player's own play would make them: the task of the named links makes three ships (the count the game stores for a repeat), and two classes a light yard lists take the sizes of 900 t and 1,100 t (18 and 22 hull spaces).
      const listed = await rowsOf(database, `select c.ShipClassID, c.ClassName from FCT_ShipClass c where c.GameID = ${FIXTURE.gameId} and c.RaceID = ${FIXTURE.raceId} and c.Obsolete = 0 and c.ClassShippingLineID = 0 and c.OtherRaceClassID = 0 and c.Commercial = 0 and not exists (select 1 from FCT_ClassComponent cc join FCT_ShipDesignComponents d on d.SDComponentID = cc.ComponentID where cc.ClassID = c.ShipClassID and d.Prototype > 0) order by c.ShipClassID limit 2`)

      if (listed.length !== 2) throw new HarnessError('The light yard fixture needs two classes a light yard lists')

      await execOf(raw, `update FCT_ShipyardTask set NumShips = 3 where TaskID = ${task.TaskID}; update FCT_ShipClass set Size = 18 where ShipClassID = ${listed[0].ShipClassID}; update FCT_ShipClass set Size = 22 where ShipClassID = ${listed[1].ShipClassID}`)
      const lightYards = await rowsOf(database, `select y.ShipyardName as name, p.PopName as colony from FCT_Shipyard y left join FCT_Population p on p.PopulationID = y.PopulationID where y.GameID = ${FIXTURE.gameId} and y.RaceID = ${FIXTURE.raceId} and y.SYType = 4`)

      // The idle yards by what they are tooled for. The fixture has no yard without a class and none whose class is gone, so two naval yards with every slipway idle become one each on the disposable copy.
      const [bare, gone] = await rowsOf(database, `select y.ShipyardID from FCT_Shipyard y join FCT_ShipClass c on c.ShipClassID = y.BuildClassID where y.GameID = ${FIXTURE.gameId} and y.RaceID = ${FIXTURE.raceId} and y.SYType = 1 and y.TaskType = 0 and c.Obsolete = 0 and y.ShipyardName not like 'Growth%' and not exists (select 1 from FCT_ShipyardTask t where t.ShipyardID = y.ShipyardID) order by y.ShipyardID desc limit 2`)

      if (!bare || !gone) throw new HarnessError('The tooling fixture needs two naval yards with every slipway idle')

      await execOf(raw, `update FCT_Shipyard set BuildClassID = 0 where ShipyardID = ${bare.ShipyardID}; update FCT_Shipyard set BuildClassID = 999999999 where ShipyardID = ${gone.ShipyardID}`)
      // A light yard is not tooled, whatever class is stored with it.
      await execOf(raw, `update FCT_Shipyard set BuildClassID = ${listed[0].ShipClassID} where ShipyardID = (select min(ShipyardID) from FCT_Shipyard where GameID = ${FIXTURE.gameId} and RaceID = ${FIXTURE.raceId} and SYType = 4)`)

      const idleYards = await rowsOf(database, `select y.ShipyardID as id, y.SYType as type, y.BuildClassID as classId, c.ClassName as className from FCT_Shipyard y left join FCT_ShipClass c on c.ShipClassID = y.BuildClassID where y.GameID = ${FIXTURE.gameId} and y.RaceID = ${FIXTURE.raceId} and y.Slipways > (select count(*) from FCT_ShipyardTask t where t.ShipyardID = y.ShipyardID)`)

      held.truth = { task, tech, nine: listed[0], eleven: listed[1], lightYards, idleYards }
    } finally {
      await new Promise((resolve, reject) => raw.close((error) => error ? reject(error) : resolve()))
    }

    const { startPageServer } = require('./lib/page-server')
    const { chromium } = require('playwright')

    held.server = await startPageServer({ save: file })
    held.browser = await chromium.launch({ headless: true })
    await held.server.warm(held.browser, { routes: ['/shipyards', '/production', '/warnings', '/technologies'] })

    return held
  } catch (error) {
    await closeBrowser()
    throw error
  }
}

// Read the actual renderer; identify panels by their bound rule rather than their title.
const readRendered = ({ kind, lightYards }) => {
  const { visible, visibleText } = window.__screen
  const routes = (node) => [...node.querySelectorAll('a[href]')].filter(visible).map((link) => {
    const href = new URL(link.getAttribute('href'), window.location.href)
    const url = href.hash.startsWith('#/') ? new URL(href.hash.slice(1), href) : href

    return { path: url.pathname, query: Object.fromEntries(url.searchParams) }
  }).filter((link) => link.path === '/shipyards' || link.path === '/production')
  const panels = (root) => [...root.querySelectorAll('.panel')].filter(visible)
  const hasRule = (panel, rule) => [...panel.querySelectorAll('.panel-head .provenance-mark')].some((mark) => visible(mark) && mark.__vue__?.rule === rule)

  if (kind === 'panels') {
    const cards = panels(document.querySelector('.shipyards-page'))

    return { count: cards.length, eligibility: cards.some((card) => hasRule(card, 'refit.yardEligibility')) }
  } else if (kind === 'recap') {
    const root = document.querySelector('.production-page')
    const cards = panels(root)
    const job = cards[0].querySelector('tbody tr')
    const idle = cards.find((card) => hasRule(card, 'production.capacityFree'))

    return { job: { detail: visibleText(job?.querySelector('.caption.text--secondary span')), links: job ? routes(job) : [] }, idleLinks: routes(idle).filter((link) => link.path === '/shipyards') }
  } else if (kind === 'class-rows') {
    const card = panels(document.querySelector('.shipyards-page')).find((panel) => hasRule(panel, 'refit.yardEligibility'))
    const table = card.querySelector('.v-data-table')
    const iconVisible = (cell, selector) => {
      const icon = cell.querySelector(selector)

      return icon !== null && visible(icon)
    }

    return {
      rows: [...table.querySelectorAll('tbody > tr')].filter(visible).flatMap((row) => {
        const name = visibleText(row.cells[0].querySelector('.font-weight-medium'))
        const colony = visibleText(row.cells[0].querySelector('.caption.text--secondary'))

        if (!lightYards.some((yard) => yard.name === name && yard.colony === colony)) return []

        return [{ name, slipways: visibleText(row.cells[2]), capacity: visibleText(row.cells[3]), capable: iconVisible(row.cells[5], '.mdi-check-circle'), ineligible: iconVisible(row.cells[5], '.mdi-close-circle-outline'), priced: /\d/.test(visibleText(row.cells[6])) }]
      }),
    }
  } else if (kind === 'warnings') {
    return Object.fromEntries(['idle-slipways', 'obsolete-shipyards'].map((key) => [key, [...document.querySelectorAll(`[data-check="${key}"] tr[data-row]`)].filter(visible).map((row) => {
      const tooled = row.querySelector('[data-cell="class"]')

      return { id: row.dataset.row, text: visibleText(row), links: routes(row), tooled: tooled ? visibleText(tooled) : null, unknown: Boolean(tooled && tooled.parentElement.querySelector('.provenance-mark')) }
    })]))
  } else if (kind === 'lines' || kind === 'path') {
    return routes(document.querySelector(`.${kind}-view`))
  }

  throw new Error(`Unknown rendered read ${kind}`)
}

const observeScreen = async (ctx, kind) => {
  const held = await browserSession()

  if (held.current !== ctx) {
    for (const file of held.replaced) held.server.replace(file, null)
    held.replaced = []
    await held.server.reset()

    const real = sourcesOf(null)

    for (const [key, file] of Object.entries(FILES)) {
      // A marker distinguishes the bound repeat count from numerals in the saved class name.
      const source = key === PR ? patched(file, ctx.sourceText[key], 'this.count(ship.Hulls)', '"[[hulls:" + this.count(ship.Hulls) + "]]"') : ctx.sourceText[key]

      if (source !== real[key]) {
        const relative = path.relative(root, file).replace(/\\/g, '/')

        held.replaced.push(relative)
        held.server.replace(relative, source)
      }
    }

    held.current = ctx
  }

  const seen = await observe(held.browser, async ({ page, step }) => {
    step(`opening the real ${kind} surface`)
    await page.goto(held.server.url, { timeout: PAGE_TIMEOUT })
    await installScreen(page)
    await page.waitForFunction(() => Boolean(window.$app && window.$app.$store && window.$app.$store.getters.database) && window.$app.$store.state.empires.games.length > 0, null, { timeout: PAGE_TIMEOUT })
    await page.evaluate(({ gameId, raceId }) => {
      const store = window.$app.$store
      const game = store.state.empires.games.find((entry) => entry.GameID === gameId)

      return store.dispatch('changeGame', { game, race: game.Races.find((entry) => entry.RaceID === raceId) })
    }, { gameId: FIXTURE.gameId, raceId: FIXTURE.raceId })
    await page.waitForFunction(() => Boolean(window.$app.$store.getters.racePrefix), null, { timeout: PAGE_TIMEOUT })

    const settlePage = () => settled(page, {
      limit: PAGE_TIMEOUT,
      loading: () => {
        const match = window.$app.$route.matched[0]
        const vm = match && match.instances.default

        return !vm || vm.ready === false || Object.values(vm.$asyncComputed || {}).some((state) => state.updating)
      },
    })
    const visit = async (target) => {
      step(`reading ${target}`)
      await page.evaluate((to) => window.$app.$router.push(to, () => {}, () => {}), target)
      await page.waitForFunction((to) => window.$app.$route.path === to, target.split('?')[0], { timeout: PAGE_TIMEOUT })
      await settlePage()
    }
    const read = (what) => page.evaluate(readRendered, { kind: what, lightYards: held.truth.lightYards })

    if (kind === 'yards') {
      await visit('/shipyards')

      const controls = page.locator('.shipyards-page > .row .v-btn-toggle').first()
      const buttons = controls.locator('button')
      const view = () => page.evaluate(() => window.$app.$route.matched[0].instances.default.view)
      const defaultView = await view()
      const count = await buttons.count()

      await buttons.nth(0).click()
      await settlePage()

      const yards = await read('panels')
      const search = page.locator('.shipyards-page .search-field input')

      await search.fill('Growth probe')
      await settlePage()

      const table = page.locator('.shipyards-page .v-data-table').first()
      const headers = await page.evaluate(() => window.$app.$route.matched[0].instances.default.inventoryHeaders.map((header) => header.value))
      const headerCount = await table.locator('thead th').count()

      await table.locator('thead th').nth(headers.indexOf('capacity') + 1).click()
      await settlePage()

      const sortedNames = await table.locator('tbody > tr').evaluateAll((rows) => rows.map((row) => window.__screen.visibleText(row.querySelector('td:nth-child(2) .font-weight-medium'))))

      await search.fill(held.truth.task.ShipyardName)
      await settlePage()
      await table.locator('.v-data-table__expand-icon').first().click()
      await page.locator('.yard-detail').waitFor()

      const tasks = page.locator('.yard-detail .v-data-table').first()
      const taskHeaders = await tasks.locator('thead th').count()
      const rateMarked = await tasks.locator('tbody td:nth-child(4) .provenance-mark').count()
      const result = { defaultView, views: [await view()], yards, headers, headerCount, sortedNames, taskHeaders, rateMarked }

      for (let index = 1; index < count; index++) {
        await buttons.nth(index).click()
        await settlePage()
        const selected = await view()

        result.views.push(selected)
        result[selected] = await read('panels')
      }

      return result
    } else if (kind === 'recap') {
      await visit(`/production?colony=${held.truth.task.PopulationID}`)
      await page.locator('.production-page .search-field input').fill(held.truth.task.UnitName)
      await settlePage()

      return read('recap')
    } else if (kind === 'nine' || kind === 'eleven') {
      await visit(`/shipyards?view=classes&to=${held.truth[kind].ShipClassID}`)

      return read('class-rows')
    } else if (kind === 'warnings') {
      await visit('/warnings')
      await page.locator('[data-check="idle-slipways"] [data-check-expand]').click()

      return read('warnings')
    } else if (kind === 'tech') {
      await visit('/technologies?view=lines')

      const toggle = page.locator('.lines-view .v-input--switch')

      if (await toggle.locator('input').isChecked()) {
        await toggle.locator('label').click()
        await settlePage()
      }

      const lines = await read('lines')

      await visit(`/technologies?tech=${held.truth.tech.TechSystemID}`)

      return { lines, path: await read('path') }
    }

    throw new HarnessError(`Unknown screen ${kind}`)
  })

  validate(seen, `the ${kind} observation`)

  if (seen.error) throw new HarnessError(`${kind}, ${seen.phase}: ${seen.error}\n${seen.scene || ''}`)

  return seen.value
}

const screenOf = (ctx, kind) => {
  ctx.screens = ctx.screens || {}

  if (!ctx.screens[kind]) ctx.screens[kind] = observeScreen(ctx, kind)

  return ctx.screens[kind]
}

// ---------- the fixtures worked by hand ----------

const MODIFIERS = { ShipyardBuildRate: 1000, ShipyardOperations: 0.8, MinConstructionPeriod: 864000 }

// The days of a task's date by the game's own arithmetic, worked from its seconds: the balance over the build rate of the class (half of one plus the size, a quarter of it for a commercial class, over 100, times the colony's rate), and for a task of more than one ship the whole cost of each later ship over the same rate. The game's year is 31,536,000 s and its day 86,400 s.
const gameDays = ({ total, completed, ships, buildRate, size, commercial = false }) => {
  const rate = buildRate * (1 + ((commercial ? size * 0.25 : size) / 100 - 1) / 2)
  const seconds = (Math.abs(total - completed) / rate) * 31536000 + (ships > 1 ? (Math.abs(total) / rate) * 31536000 * (ships - 1) : 0)

  return seconds / 86400
}

const ZERO_MINERALS = Object.fromEntries(['Duranium', 'Neutronium', 'Corbomite', 'Tritanium', 'Boronide', 'Mercassium', 'Vendarite', 'Sorium', 'Uridium', 'Corundium', 'Gallicite'].map((name) => [name, 0]))
// A class as the eligibility reads it, for the Light yard's cases: 18 hull spaces are 900 t and 22 are 1,100 t.
const classRecord = (id, sizeHS, extra = {}) => ({ id, name: id, sizeHS, cost: 500, commercial: false, obsolete: false, shippingLine: false, otherRace: false, prototype: false, counts: { 1: 4 }, ...extra })
const eligibilityContext = (...classes) => ({ classesById: Object.fromEntries(classes.map((shipClass) => [shipClass.id, shipClass])), components: { 1: { id: 1, name: 'part 1', typeId: 1, cost: 10, minerals: ZERO_MINERALS } }, cache: new Map() })
const HELD = [{ id: 1, name: 'Level 1', multiplier: 1 }, { id: 2, name: 'Level 2', multiplier: 0.8 }]
// The yards: A, a naval yard of 4 slipways and 5,000 t with a construction task (class of 2,000 size units, 5,250 BP left) and a refit (10,500 BP left); B, a commercial yard of 2 slipways with a construction task (3,000 BP left) adding 1,000 t (800 BP, 200 done); C, a repair yard with nothing; D, a naval yard of 3 slipways, all working, retooling for class 101 (1,000 BP).
const task = (id, over = {}) => ({ id, taskType: 0, classId: 100, className: 'Alpha class', refitId: null, name: `Unit ${id}`, totalBP: 6000, completedBP: 750, remaining: 5250, hulls: 1, paused: false, size: 2000, commercial: false, targetSize: null, targetCommercial: null, ...over })
const yardA = { id: 1, populationId: 7, colony: 'Alpha', name: 'Yard A', type: 1, slipways: 4, capacity: 5000, tooledId: 100, retoolId: null, taskType: 0, requiredBP: 0, completedBP: 0, paused: false, capacityTarget: 0, tasks: 2, taskRows: [task(11), task(12, { taskType: 2, refitId: 101, remaining: 10500, totalBP: 10500, completedBP: 0, targetSize: 2000, targetCommercial: false })], shipBased: false }
const yardB = { id: 2, populationId: 7, colony: 'Alpha', name: 'Yard B', type: 2, slipways: 2, capacity: 5000, tooledId: null, retoolId: null, taskType: 3, requiredBP: 800, completedBP: 200, paused: false, capacityTarget: 0, tasks: 1, taskRows: [task(21, { remaining: 3000, totalBP: 3000, completedBP: 0, commercial: true })], shipBased: false }
const yardC = { id: 3, populationId: 8, colony: 'Beta', name: 'Yard C', type: 3, slipways: 1, capacity: 1000, tooledId: 100, retoolId: null, taskType: 0, requiredBP: 0, completedBP: 0, paused: false, capacityTarget: 0, tasks: 0, taskRows: [], shipBased: false }
const yardD = { id: 4, populationId: 8, colony: 'Beta', name: 'Yard D', type: 1, slipways: 3, capacity: 5000, tooledId: 100, retoolId: 101, taskType: 7, requiredBP: 1000, completedBP: 0, paused: false, capacityTarget: 0, tasks: 3, taskRows: [task(41), task(42), task(43)], shipBased: false }
// E, a Light yard of 5 slipways and 1,000 t, tooled for no class, with a task of three ships (a class of 18 hull spaces, 250 of 1,000 BP done).
const yardE = { id: 5, populationId: 8, colony: 'Beta', name: 'Yard E', type: 4, slipways: 5, capacity: 1000, tooledId: null, retoolId: null, taskType: 0, requiredBP: 0, completedBP: 0, paused: false, capacityTarget: 0, tasks: 1, taskRows: [task(51, { className: 'Light class', totalBP: 1000, completedBP: 250, remaining: 750, hulls: 3, size: 18 })], shipBased: false }
const YARDS = [yardA, yardB, yardC, yardD]
const CLASSES = [{ id: 100, name: 'Alpha class', obsolete: true }, { id: 101, name: 'Beta class', obsolete: false }]

const fixtures = (m) => {
  const { provenance: p, g } = m
  const operations = g.shipyardOperations(HELD)
  const factorOne = p.ofRule({ rule: 'shipyardGrowth.operations', value: 1, inputs: { present: ['the Shipyard Operations levels the race holds'] }, units: '' })
  const none = g.shipyardOperations([])
  const price = (yard, over = {}) => g.slipwayPrice({ yard, operations, ...over })
  const step = (yard, tons) => g.capacityStepPrice({ yard, step: g.CAPACITY_STEPS.find((candidate) => candidate.tons === tons), operations })

  return { operations, factorOne, none, price, step }
}

const pure = (ctx) => {
  const { m } = ctx
  const { g, provenance: p, production } = m
  const f = fixtures(m)
  const { operations, none } = f
  const statements = []
  const add = (name, test) => statements.push([name, test])
  const ruleOf = (result) => (result && result.rule ? result.rule.id : null)
  const value = p.valueOrNull

  add('rules: the five rules are registered, 3.3.x, with the kind of check each is', () => {
    const expected = { 'shipyardGrowth.operations': 'confirmed', 'shipyardGrowth.slipwayPrice': 'confirmed', 'shipyardGrowth.capacityStep': 'confirmed', 'shipyardGrowth.capacityStepPattern': 'estimated', 'shipyardGrowth.continualPrice': 'estimated' }
    const bad = Object.entries(expected).filter(([id, verification]) => { const rule = p.getRule(id); return !rule || rule.verification !== verification || !rule.versions.includes('3.3.x') || rule.units !== (id === 'shipyardGrowth.operations' ? '' : 'BP') }).map(([id]) => id)

    return same(bad, [])
  })

  // ----- the operations factor -----
  add('operations: the factor is the lowest multiplier of the levels held, a confirmed result of its rule', () => same([value(operations), operations.status, ruleOf(operations)], [0.8, 'confirmed', 'shipyardGrowth.operations']))
  add('operations: the order the levels are held in does not matter', () => same(value(g.shipyardOperations([...HELD].reverse())), 0.8))
  add('operations: a race holding no level, or whose levels were not read, has no factor: unavailable and named, never 1 or 0', () => {
    const noRead = g.shipyardOperations(null)

    return same([none.status, value(none), noRead.status, value(noRead)], ['unavailable', null, 'unavailable', null])
  })

  // ----- the prices -----
  const naval = { type: 1, capacity: 5000, slipways: 4 }
  const commercial = { type: 2, capacity: 5000, slipways: 4 }
  const repair = { type: 3, capacity: 5000, slipways: 4 }
  const TONS = [500, 1000, 2000, 5000, 10000]

  add('price: a slipway is the capacity over 500 tons times 120 times the operations: 960 BP at a naval yard, a tenth of it at a commercial or repair yard', () => sameNumbers([naval, commercial, repair].map((yard) => value(f.price(yard))), [960, 96, 96]))
  add('price: a slipway follows the yard\'s capacity (1,000 t costs 19.2 BP at a repair yard, 12,000 t 2,304 BP at a naval yard)', () => sameNumbers([value(f.price({ type: 3, capacity: 1000, slipways: 1 })), value(f.price({ type: 1, capacity: 12000, slipways: 1 }))], [19.2, 2304]))
  add('price: the five capacity steps cost the slipways times 120 times the operations times 1, 2, 4, 10 and 20: 384, 768, 1,536, 3,840 and 7,680 BP at a naval yard of 4 slipways', () => sameNumbers(TONS.map((tons) => value(f.step(naval, tons))), [384, 768, 1536, 3840, 7680]))
  add('price: a commercial or repair yard pays a tenth for each step, and a step follows the slipways, not the capacity', () => sameNumbers([...TONS.map((tons) => value(f.step(commercial, tons))), value(f.step({ type: 1, capacity: 99999, slipways: 4 }, 1000)), value(f.step({ type: 1, capacity: 5000, slipways: 1 }, 1000))], [38.4, 76.8, 153.6, 384, 768, 768, 192]))
  add('price: the 500 and 2,000 ton steps are estimated results of the pattern rule, the others and the slipway confirmed', () => {
    const rows = g.upgradePrices({ yard: naval, operations })

    return same(rows.map((row) => [row.taskType, ruleOf(row.price), row.price.status]), [[1, 'shipyardGrowth.slipwayPrice', 'confirmed'], [2, 'shipyardGrowth.capacityStepPattern', 'estimated'], [3, 'shipyardGrowth.capacityStep', 'confirmed'], [4, 'shipyardGrowth.capacityStepPattern', 'estimated'], [5, 'shipyardGrowth.capacityStep', 'confirmed'], [6, 'shipyardGrowth.capacityStep', 'confirmed']])
  })
  add('price: a step is labelled with the upgrade of its type and a slipway with the yard\'s type unpriced where the rules do not cover it', () => {
    const rows = g.upgradePrices({ yard: naval, operations })

    return same(rows.map((row) => row.label), [1, 2, 3, 4, 5, 6].map((type) => g.SHIPYARD_UPGRADE_TYPES[type]))
  })
  add('price: a yard type the rules do not cover is unavailable and says so; a yard with no type, capacity or slipways names that input', () => {
    const other = f.price({ type: 5, capacity: 5000, slipways: 4 })
    const typeless = f.price({ type: null, capacity: 5000, slipways: 4 })
    const noCapacity = f.price({ type: 1, capacity: null, slipways: 4 })
    const noSlipways = f.step({ type: 1, capacity: 5000, slipways: null }, 1000)

    return same([other, typeless, noCapacity, noSlipways].map((result) => [result.status, value(result)]), Array.from({ length: 4 }, () => ['unavailable', null]))
  })
  add('price: a price that needs no slipways is not held up by a yard that has none stored, and a step with no capacity stored still prices', () => same([f.price({ type: 1, capacity: 5000, slipways: null }).status, f.step({ type: 1, capacity: null, slipways: 4 }, 1000).status], ['confirmed', 'confirmed']))
  add('price: a yard that belongs to a ship has no price and no time, naming that it cannot be modified, in the slipway, every step and the continual upgrade; a yard of no ship prices as before', () => {
    const shipBased = { ...naval, shipBased: true }
    const rows = g.upgradePrices({ yard: shipBased, operations })
    const continual = g.continualPrice({ yard: shipBased, target: 15000, operations })
    const times = [...rows.map((row) => g.upgradeTime(MODIFIERS, shipBased, row.taskType, row.price).result), g.continualTime(MODIFIERS, shipBased, 15000, continual).result]

    return same([rows.every((row) => row.price.status === 'unavailable' && value(row.price) === null), continual.status, times.every((result) => result.status === 'unavailable' && value(result) === null), value(f.price({ ...naval, shipBased: false }))], [true, 'unavailable', true, 960])
  })
  add('price: with no operations factor every price is unavailable and carries what the factor lacks, never a price of 0', () => {
    const rows = g.upgradePrices({ yard: naval, operations: none })
    const continual = g.continualPrice({ yard: naval, target: 9000, operations: none })

    return same([...rows.map((row) => row.price), continual].every((result) => result.status === 'unavailable' && value(result) === null), true)
  })
  add('price: no price of any yard is NaN, infinite or below 0', () => {
    const rows = [naval, commercial, repair, { type: 1, capacity: 0, slipways: 0 }].flatMap((yard) => g.upgradePrices({ yard, operations }).map((row) => value(row.price)).filter((item) => item !== null))

    return same([rows.length > 0, finiteAll(rows), rows.every((item) => item >= 0)], [true, true, true])
  })

  // ----- the Light yard -----
  const lightYard = { type: 4, capacity: 1000, slipways: 5 }

  add('light: a slipway at a light yard of 1,000 t costs the capacity over 500 t times 120 times the operations, at the full weight of a naval yard: 192 BP at 0.8 and 240 BP at 1, a confirmed result of its rule', () => same([value(f.price(lightYard)), value(g.slipwayPrice({ yard: lightYard, operations: f.factorOne })), value(f.price({ type: 1, capacity: 1000, slipways: 5 })), f.price(lightYard).status, ruleOf(f.price(lightYard))].map((item) => (typeof item === 'number' ? Math.round(item * 1000) / 1000 : item)), [192, 240, 192, 'confirmed', 'shipyardGrowth.slipwayPrice']))
  add('light: a light yard is offered the slipway alone: its upgrade rows are the slipway, and no capacity step and no continual upgrade is priced, each unavailable and naming a yard whose capacity can grow', () => {
    const rows = g.upgradePrices({ yard: lightYard, operations })
    const steps = g.CAPACITY_STEPS.map((step) => g.capacityStepPrice({ yard: lightYard, step, operations }))
    const continual = g.continualPrice({ yard: lightYard, target: 6000, operations })

    return same([rows.map((row) => row.key), steps.map((result) => [result.status, value(result)]), continual.status, value(continual)], [['slipway'], steps.map(() => ['unavailable', null]), 'unavailable', null])
  })
  add('light: a naval yard keeps the capacity steps and the continual upgrade a light yard is not offered (the six fixed rows and a continual price of the same capacity)', () => same([g.upgradePrices({ yard: { ...lightYard, type: 1 }, operations }).length, g.continualPrice({ yard: { ...lightYard, type: 1 }, target: 6000, operations }).status], [6, 'estimated']))
  add('light: the slipway of a light yard is timed at the modification rate of a naval yard of its capacity: 600 BP a year at 1,000 t (510 at a tenth of the capacity), so 192 BP take 116.8 days', () => {
    const time = g.upgradeTime(MODIFIERS, lightYard, 1, f.price(lightYard))

    return sameNumbers([value(g.modificationRate(MODIFIERS, lightYard)), value(time.result)], [600, (192 / 600) * 365])
  })
  add('light: a light yard of 1,000 t lists the 900 t class without retooling and refuses the 1,100 t class', () => {
    const nine = classRecord('Nine', 18)
    const eleven = classRecord('Eleven', 22)
    const yard = { type: 4, capacity: 1000, slipways: 5, tasks: 0, tooledId: null }
    const takes = m.refits.yardEligibility(yard, nine, 'build', eligibilityContext(nine))
    const over = m.refits.yardEligibility(yard, eleven, 'build', eligibilityContext(eleven))

    return same([takes.state, takes.tooling.kind, takes.tooling.check.ok, over.state, over.tooling], ['capable', 'listed', true, 'ineligible', null])
  })
  add('light: a light yard needs no retool where a naval yard of the same capacity and no tooled class takes the 900 t class after a retool, and it ignores the class it is said to be tooled for', () => {
    const nine = classRecord('Nine', 18)
    const yard = { type: 4, capacity: 1000, slipways: 5, tasks: 0 }
    const light = [null, 'Gone', undefined].map((tooledId) => m.refits.yardEligibility({ ...yard, tooledId }, nine, 'build', eligibilityContext(nine)))
    const naval = m.refits.yardEligibility({ ...yard, type: 1, tooledId: null }, nine, 'build', eligibilityContext(nine))

    return same([light.map((result) => [result.state, result.tooling.kind]), naval.state, naval.tooling.kind], [[['capable', 'listed'], ['capable', 'listed'], ['capable', 'listed']], 'retool', 'unassigned'])
  })
  add('light: a light yard does not list another race\'s class, an obsolete one, a shipping line\'s or one with prototype components, each ineligible for its own reason', () => {
    const yard = { type: 4, capacity: 1000, slipways: 5, tasks: 0, tooledId: null }
    const verdicts = ['otherRace', 'obsolete', 'shippingLine', 'prototype'].map((flag) => { const shipClass = classRecord('F', 18, { [flag]: true }); return m.refits.yardEligibility(yard, shipClass, 'build', eligibilityContext(shipClass)) })

    return same(verdicts.map((result) => result.state), ['ineligible', 'ineligible', 'ineligible', 'ineligible'])
  })
  add('light: a light yard is busy with every slipway working and capable with one free', () => {
    const nine = classRecord('Nine', 18)
    const yard = { type: 4, capacity: 1000, slipways: 5, tasks: 0, tooledId: null }
    const at = (tasks) => m.refits.yardEligibility({ ...yard, tasks }, nine, 'build', eligibilityContext(nine))

    return same([at(5).state, at(4).state], ['busy', 'capable'])
  })
  add('rules: the finish rule of a shipyard task covers the 3.2 line and names the repeat count it reads, and the yard\'s no-retool and eligibility rules cover the same line', () => same([p.getRule('production.shipFinish').versions, ['refit.noRetool', 'refit.yardEligibility'].map((id) => p.getRule(id).versions)], [['3.3.x'], [['3.3.x'], ['3.3.x']]]))

  // ----- the continual upgrade -----
  add('continual: the price is the tons added over 500 times the slipways times 120 times the operations: 7,680 BP for 10,000 t at a naval yard of 4 slipways, a tenth at a commercial yard, an estimated result of its rule', () => {
    const naval7680 = g.continualPrice({ yard: naval, target: 15000, operations })
    const commercial768 = g.continualPrice({ yard: commercial, target: 15000, operations })

    return same([value(naval7680), naval7680.status, ruleOf(naval7680), near(value(commercial768), 768)], [7680, 'estimated', 'shipyardGrowth.continualPrice', true])
  })
  add('continual: the price per ton is the fixed steps\' (10,000 t costs what the 10,000 ton step does)', () => sameNumber(value(g.continualPrice({ yard: naval, target: 15000, operations })), value(f.step(naval, 10000))))
  add('continual: no target, or a target at or below the capacity, is unavailable and names the target', () => {
    const none1 = g.continualPrice({ yard: naval, target: null, operations })
    const equal = g.continualPrice({ yard: naval, target: 5000, operations })
    const below = g.continualPrice({ yard: naval, target: 100, operations })

    return same([none1, equal, below].map((result) => [result.status, value(result)]), Array.from({ length: 3 }, () => ['unavailable', null]))
  })
  add('continual: a target one ton above the capacity takes one construction period (10 days), a result of the Recap\'s stepping rule', () => {
    const target = 5001
    const priced = g.continualPrice({ yard: naval, target, operations })
    const time = g.continualTime(MODIFIERS, naval, target, priced)

    return same([value(time.result), time.idle, ruleOf(time.result)], [10, false, 'production.shipyardContinual'])
  })
  add('continual: a farther target takes the Recap\'s days exactly, and more days than the nearer one', () => {
    const target = 15000
    const priced = g.continualPrice({ yard: naval, target, operations })
    const time = g.continualTime(MODIFIERS, naval, target, priced)
    const recap = production.shipyardContinualDays(MODIFIERS, { SYType: 1, Capacity: 5000, Slipways: 4, CapacityTarget: target })
    const nearer = g.continualTime(MODIFIERS, naval, 6000, g.continualPrice({ yard: naval, target: 6000, operations }))

    assert.ok(value(time.result) > value(nearer.result) && value(nearer.result) > 10, `the days do not grow with the target: ${value(nearer.result)}, ${value(time.result)}`)

    return sameNumber(value(time.result), value(recap.result))
  })
  add('continual: a target that would take more than the most construction periods is refused at once, naming the limit, not stepped', () => {
    const began = Date.now()
    const target = 1e12
    const time = g.continualTime(MODIFIERS, naval, target, g.continualPrice({ yard: naval, target, operations }))

    if (Date.now() - began >= 2000) return `${Date.now() - began} ms, ${short(time.result)}`

    return same([time.result.status, value(time.result)], ['unavailable', null])
  })
  add('continual: a target of a few hundred periods is timed, not refused', () => {
    const target = 15000
    const time = g.continualTime(MODIFIERS, naval, target, g.continualPrice({ yard: naval, target, operations }))

    return same([time.result.status !== 'unavailable', value(time.result) > 100], [true, true])
  })
  add('continual: with no price or no modifiers the time is unavailable and names what is missing', () => {
    const priceless = g.continualTime(MODIFIERS, naval, null, g.continualPrice({ yard: naval, target: null, operations }))
    const modifierless = g.continualTime(undefined, naval, 9000, g.continualPrice({ yard: naval, target: 9000, operations }))

    return same([priceless.result.status, modifierless.result.status], ['unavailable', 'unavailable'])
  })

  // ----- the times -----
  add('time: a fixed upgrade takes its price over the yard\'s modification rate (960 BP at 1,000 BP a year: 350.4 days), a result of the Recap\'s activity finish', () => {
    const time = g.upgradeTime(MODIFIERS, naval, 1, f.price(naval))

    return same([value(time.result), time.idle, ruleOf(time.result)], [350.4, false, 'production.shipyardUpgradeFinish'])
  })
  add('time: the modification rate rises with the capacity and a commercial yard\'s is lower (1,000 and 550 BP a year at 5,000 t)', () => sameNumbers([value(g.modificationRate(MODIFIERS, naval)), value(g.modificationRate(MODIFIERS, commercial)), value(g.modificationRate(MODIFIERS, { ...naval, capacity: 10000 }))], [1000, 550, 1500]))
  add('time: an upgrade with no price or no colony modifiers is unavailable and names the input, never a time of 0', () => {
    const priceless = g.upgradeTime(MODIFIERS, naval, 1, none)
    const modifierless = g.upgradeTime(undefined, naval, 1, f.price(naval))

    return same([priceless.result.status, value(priceless.result), modifierless.result.status], ['unavailable', null, 'unavailable'])
  })
  add('time: a yard\'s own activity takes its build points left over its rate (600 BP at 550 a year: 398.18 days); a retool is shared among the slipways; a paused activity has no time and is idle', () => {
    const upgrade = g.activityFinish(MODIFIERS, yardB)
    const retool = g.activityFinish(MODIFIERS, yardD)
    const paused = g.activityFinish(MODIFIERS, { ...yardB, paused: true })

    return sameNumbers([value(upgrade.result), value(retool.result)], [(600 / 550) * 365, (1000 / 1000) * 365 / 3]) === true && paused.idle === true && value(paused.result) === null ? true : short([upgrade, retool, paused])
  })
  add('time: a continual activity is the Recap\'s stepping rule, a result of production.shipyardContinual', () => {
    const yard = { ...yardA, taskType: 8, capacityTarget: 5001, requiredBP: 0 }

    return same([value(g.activityFinish(MODIFIERS, yard).result), ruleOf(g.activityFinish(MODIFIERS, yard).result)], [10, 'production.shipyardContinual'])
  })
  add('time: a task takes its remaining build points over the colony\'s rate for its class, the quarter weight the class\'s own flag: 5,250 BP at 10,500 a year is 182.5 days for a military class, 3,000 BP at 3,000 a year 365 days for a commercial one', () => {
    const naval1 = g.taskFinish(MODIFIERS, yardA.taskRows[0])
    const commercial1 = g.taskFinish(MODIFIERS, yardB.taskRows[0])

    return sameNumbers([value(naval1.result), value(commercial1.result)], [182.5, 365]) === true && ruleOf(naval1.result) === 'production.shipFinish' ? true : short([naval1, commercial1])
  })
  add('time: a paused task is idle with no time', () => {
    const paused = g.taskFinish(MODIFIERS, { ...yardA.taskRows[0], paused: true })

    return same([paused.idle, value(paused.result)], [true, null])
  })
  add('time: a task of a class with no size, or whose commercial flag is not stored, is unavailable and named', () => {
    const sizeless = g.taskFinish(MODIFIERS, { ...yardA.taskRows[0], size: null })
    const flagless = g.taskFinish(MODIFIERS, { ...yardA.taskRows[0], commercial: null })

    return same([sizeless, flagless].map(({ result }) => [result.status, value(result)]), [['unavailable', null], ['unavailable', null]])
  })

  // ----- a task that repeats -----
  const repeating = yardE.taskRows[0]
  const sixHundred = gameDays({ total: 1000, completed: 250, ships: 3, buildRate: 1000, size: 18 })

  add('time: a task of three ships at a light yard takes its balance and the whole cost of each later ship over the rate, as the game dates it: (750 + 2 x 1,000) BP at 590 BP a year is 1,701.27 days', () => {
    const finish = g.taskFinish(MODIFIERS, repeating)

    return sameNumbers([value(finish.rate), value(finish.result), sixHundred], [590, sixHundred, ((750 + 2 * 1000) / 590) * 365])
  })
  add('time: a later ship counts at the stored task\'s cost, not at its balance, and a task of one ship is dated to the current ship alone (750 BP at 590 a year is 464.07 days); a balance past the cost counts as its size', () => {
    const days = (over, completed = 250, ships = 3) => value(g.taskFinish(MODIFIERS, { ...repeating, ...over }).result) - gameDays({ total: 1000, completed, ships, buildRate: 1000, size: 18 })

    return same([near(days({ hulls: 1 }, 250, 1), 0), near(days({ hulls: 2 }, 250, 2), 0), near(days({ completedBP: 1100, remaining: -100, hulls: 2 }, 1100, 2), 0), near(value(g.taskFinish(MODIFIERS, { ...repeating, hulls: 1 }).result), (750 / 590) * 365)], [true, true, true, true])
  })
  add('time: a task whose count of ships or build points is not stored is unavailable and names it, never the current ship alone; one ship needs no count of build points', () => {
    const unknown = g.taskFinish(MODIFIERS, { ...repeating, hulls: null })
    const cost = g.taskFinish(MODIFIERS, { ...repeating, totalBP: null })
    const single = g.taskFinish(MODIFIERS, { ...repeating, totalBP: null, hulls: 1 })

    return same([unknown.result.status, value(unknown.result), cost.result.status, value(cost.result), value(single.result) !== null], ['unavailable', null, 'unavailable', null, true])
  })
  add('time: a refit dates by its target class, as the game does: 2,000 BP left to a class of 40 hull spaces is 1,042.86 days at the target\'s 700 BP a year, where a construction task of the same row would take 1,237.29 at the source class\'s 590', () => {
    const row = task(60, { taskType: 2, refitId: 103, size: 18, commercial: false, targetSize: 40, targetCommercial: false, remaining: 2000, totalBP: 2000, completedBP: 0 })
    const finish = g.taskFinish(MODIFIERS, row)
    const source = g.taskFinish(MODIFIERS, { ...row, taskType: 0, targetSize: null, targetCommercial: null })
    const worked = gameDays({ total: 2000, completed: 0, ships: 1, buildRate: 1000, size: 40 })

    return sameNumbers([value(finish.rate), value(finish.result), worked, value(source.rate), value(source.result)], [700, worked, (2000 / 700) * 365, 590, (2000 / 590) * 365]) === true && value(finish.result) !== value(source.result) ? true : short([finish, source])
  })
  add('time: a refit whose target class is not read is unavailable and names the target\'s size, never dated by its source class', () => {
    const row = task(61, { taskType: 2, refitId: 103, size: 18, commercial: false, targetSize: null, targetCommercial: null, remaining: 2000, totalBP: 2000, completedBP: 0 })
    const finish = g.taskFinish(MODIFIERS, row)

    return same([finish.result.status, value(finish.result)], ['unavailable', null])
  })

  // ----- the labels -----
  add('labels: the shared task and upgrade maps cover the save type codes', () => same([Object.keys(g.SHIPYARD_TASK_TYPES), Object.keys(g.SHIPYARD_UPGRADE_TYPES)].map((keys) => keys.map(Number)), [[0, 1, 2, 3, 4], [1, 2, 3, 4, 5, 6, 7, 8, 9]]))

  // ----- the Tech Tree lines -----
  add('techtree: the build rate line (Improved Shipbuilding Rate, 30) opens Yards and the Shipyard Operations line (158) opens Growth', () => same([g.SHIPYARD_TECH_VIEWS[30], g.SHIPYARD_TECH_VIEWS[158], g.OPERATIONS_TECH_TYPE, Object.keys(g.SHIPYARD_TECH_VIEWS)], ['yards', 'growth', 158, ['30', '158']]))

  return statements
}

// ---------- the loaders, on an in-memory save that is always there ----------

const rawQuery = (raw) => (sql, { replacements = {} } = {}) => new Promise((resolve, reject) => {
  const names = [...new Set([...sql.matchAll(/:(\w+)/g)].map((match) => match[1]))]
  const parameters = Object.fromEntries(names.map((name) => [`:${name}`, replacements[name]]))

  raw.all(sql, parameters, (error, rows) => (error ? reject(error) : resolve([rows])))
})

const execOf = (raw, sql) => new Promise((resolve, reject) => raw.exec(sql, (error) => (error ? reject(error) : resolve())))

// Race 1 of game 1: yard 1 (naval) with three tasks (a construction of class 10, a refit of class 10 to 11 that is paused and a refit with classes from another game), an activity of 800 BP with 200 done, and yard 2 (repair) with nothing; yard 3 belongs to race 2. The race holds Shipyard Operations levels 1 (1.0), 2 (0.8) and 3 (0.6) and another tech type; race 2 holds level 3.
const LOADER_SQL = `
create table FCT_Population (PopulationID integer, PopName text);
insert into FCT_Population values (7, 'Alpha'), (8, 'Beta');
create table FCT_ShipClass (ShipClassID integer, GameID integer, ClassName text, Size real, Commercial integer);
insert into FCT_ShipClass values (10, 1, 'Ten', 2000, 0), (11, 1, 'Eleven', 3000, 0), (12, 2, 'Other source', 1, 1), (13, 2, 'Other target', 1, 1);
create table FCT_Shipyard (ShipyardID integer, GameID integer, RaceID integer, PopulationID integer, ShipyardName text, SYType integer, Slipways integer, Capacity real, BuildClassID integer, TaskType integer, RetoolClassID integer, RequiredBP real, CompletedBP real, PauseActivity integer, CapacityTarget real, ParentShipID integer);
insert into FCT_Shipyard values (1, 1, 1, 7, 'Yard 1', 1, 4, 5000, 10, 3, 0, 800, 200, 0, 0, 0), (2, 1, 1, 8, 'Yard 2', 3, 1, 1000, 0, 0, 0, 0, 0, 1, 0, 5), (3, 1, 2, 8, 'Yard 3', 1, 1, 100, 0, 0, 0, 0, 0, 0, 0, 0);
create table FCT_ShipyardTask (TaskID integer, GameID integer, RaceID integer, ShipyardID integer, TaskTypeID integer, ClassID integer, RefitID integer, UnitName text, TotalBP real, CompletedBP real, Paused integer, NumShips integer);
insert into FCT_ShipyardTask values (101, 1, 1, 1, 0, 10, 0, 'First', 6000, 750, 0, 3), (102, 1, 1, 1, 2, 10, 11, null, 10500, 500, 1, 1), (103, 1, 2, 3, 0, 11, 0, 'Other race', 100, 0, 0, 1), (104, 1, 1, 1, 2, 12, 13, 'Third', 300, 0, 0, 1);
create table FCT_RaceTech (GameID integer, RaceID integer, TechID integer);
insert into FCT_RaceTech values (1, 1, 1), (1, 1, 2), (1, 1, 3), (1, 1, 4), (1, 2, 5), (2, 1, 6);
create table FCT_TechSystem (TechSystemID integer, Name text, TechTypeID integer, AdditionalInfo real);
insert into FCT_TechSystem values (1, 'Operations A', 158, 1.0), (2, 'Operations B', 158, 0.8), (3, 'Operations C', 158, 0.6), (4, 'Build rate', 30, 2.0), (5, 'Operations D', 158, 0.5), (6, 'Operations E', 158, 0.1);
`

const loadedYards = async (m) => {
  const raw = new sqlite3.Database(':memory:')

  try {
    await execOf(raw, LOADER_SQL)

    return { yards: await m.refits.loadYards({ query: rawQuery(raw) }, { GameID: 1, RaceID: 1 }), levels: await m.g.loadShipyardOperations({ query: rawQuery(raw) }, { GameID: 1, RaceID: 1 }) }
  } finally {
    raw.close()
  }
}

const loader = (ctx) => {
  const { m } = ctx
  const statements = []
  let yards
  const read = () => (yards = yards || loadedYards(m))
  const add = (name, test) => statements.push([name, test])

  add('loader: the levels the race holds are its Shipyard Operations techs only (not another type, race or game), cheapest multiplier first', async () => same((await read()).levels, [{ id: 3, name: 'Operations C', multiplier: 0.6 }, { id: 2, name: 'Operations B', multiplier: 0.8 }, { id: 1, name: 'Operations A', multiplier: 1 }]))
  add('loader: the yards of the race only, each with its tasks as rows: a yard with three tasks has all, a yard with none a real empty list and a count of 0', async () => {
    const { yards } = await read()

    return same([yards.map((yard) => yard.id), yards.map((yard) => yard.tasks), yards.map((yard) => yard.taskRows.length)], [[1, 2], [3, 0], [3, 0]])
  })
  add('loader: a task row carries its type, class, refit target, name, build points, what is left, its pause flag, the count of ships it makes, and sizes and flags for classes belonging to the game only', async () => {
    const { yards } = await read()

    return same(yards[0].taskRows.map((row) => [row.id, row.taskType, row.classId, row.className, row.refitId, row.name, row.totalBP, row.completedBP, row.remaining, row.paused, row.hulls, row.size, row.commercial, row.targetSize, row.targetCommercial]), [[101, 0, 10, 'Ten', null, 'First', 6000, 750, 5250, false, 3, 2000, false, null, null], [102, 2, 10, 'Ten', 11, null, 10500, 500, 10000, true, 1, 2000, false, 3000, false], [104, 2, 12, null, 13, 'Third', 300, 0, 300, false, 1, null, null, null, null]])
  })
  add('loader: the activity is read with the yard: its type, the build points and what is done, the pause flag (0 and 1 as false and true) and the capacity target', async () => {
    const { yards } = await read()

    return same([yards[0].taskType, yards[0].requiredBP, yards[0].completedBP, yards[0].paused, yards[0].capacityTarget, yards[1].paused], [3, 800, 200, false, 0, true])
  })
  add('loader: the rows and the task rows are frozen', async () => {
    const { yards } = await read()

    return Object.isFrozen(yards) && Object.isFrozen(yards[0]) && Object.isFrozen(yards[0].taskRows) && Object.isFrozen(yards[0].taskRows[0]) ? true : 'a row or the list can be changed'
  })

  return statements
}

// ---------- the page ----------

const page = (ctx) => {
  const { m, pageOptions, persistedOptions } = ctx
  const statements = []
  const add = (name, test) => statements.push([name, test])
  const make = (data = {}) => instantiate(pageOptions, {
    $store: { getters: {} },
    database: null,
    GameID: 1,
    RaceID: 1,
    data: { yards: YARDS, refitData: { classes: CLASSES, components: {} }, shipyardOperationsHeld: HELD, populationProductionModifiers: { 7: MODIFIERS, 8: MODIFIERS }, shipCounts: {}, refitTasks: [], retoolTasks: [], platformSources: { extras: {}, colonies: {}, researched: null }, setUnsaved(name, value) { this[name] = value }, ...data },
  })
  const rowOf = (vm, id) => vm.inventoryRows.find((row) => row.id === id)
  const value = m.provenance.valueOrNull

  add('page-rows: every own yard is one row, in the order read, the zero-task yard among them', () => same(make().inventoryRows.map((row) => row.id), [1, 2, 3, 4]))
  add('page-rows: a yard\'s tasks are lines with their label, subject and time left as the Recap times them (182.5 and 365 days at yard A; the refit names its target class)', () => {
    const lines = rowOf(make(), 1).taskLines

    return same(lines.map((line) => line.days), [182.5, 365]) && lines[0].subject.includes('Alpha class') && ['Alpha class', 'Beta class'].every((name) => lines[1].subject.includes(name))
  })
  add('page-rows: a task line carries the Recap\'s task rate in BP a year (10,500 at the naval yard, a quarter weight at the commercial one) with its result, the shared rate of the class and the yard type', () => {
    const rate = (size, modifier) => m.production.shipRate(MODIFIERS, { Size: size, CommercialModifier: modifier })
    const naval = rowOf(make(), 1).taskLines[0]
    const commercial = rowOf(make(), 2).taskLines[0]

    return same([naval.rate, commercial.rate, naval.rateResult.rule.id, naval.rateResult.status], [value(rate(2000, 1)), value(rate(2000, 0.25)), 'production.shipRate', rate(2000, 1).status]) === true && naval.rate === 10500 && commercial.rate === 3000 ? true : short([naval.rate, commercial.rate])
  })
  add('page-rows: a yard that belongs to a ship stays a row, marked, with no add-slipway price and no price or time in its growth rows; a yard of no ship is not marked', () => {
    const vm = make({ yards: [{ ...yardA, shipBased: true }, yardB] })
    const [ship, plain] = vm.inventoryRows
    const growth = vm.growthOf(vm.yards[0], 15000)

    return same([vm.inventoryRows.length, ship.shipBased, plain.shipBased, ship.slipwayBP, ship.slipwayResult.status, growth.rows.length, growth.rows.every((row) => row.price.status === 'unavailable' && row.days === null)], [2, true, false, null, 'unavailable', 7, true])
  })
  add('page-rows: the free slipways are the slipways less the tasks, as eligibility counts them', () => same(make().inventoryRows.map((row) => [row.freeSlipways, row.yard.slipways, hasFigures(row.slipwaysText, [row.freeSlipways, row.yard.slipways])]), [[2, 4, true], [1, 2, true], [1, 1, true], [0, 3, true]]))
  add('page-rows: a yard\'s own activity is its label, what it is for and its time: an upgrade at yard B, a retool for class 101 at yard D, nothing at A and C', () => {
    const rows = make().inventoryRows

    return same([hasFigures(rows[1].activity.detail, [25]), hasFigures(rows[3].activity.detail, [0]), rows[3].activity.detail.includes('Beta class'), sameNumbers([rows[1].activity.days, rows[3].activity.days], [(600 / 550) * 365, 365 / 3])], [true, true, true, true])
  })
  add('page-rows: the price to add a slipway is on every row, 960 BP at yard A, 96 at the commercial yard B, 19.2 at the repair yard C', () => {
    const rows = make().inventoryRows

    return sameNumbers(rows.slice(0, 3).map((row) => row.slipwayBP), [960, 96, 19.2])
  })
  add('page-rows: the tooled class is named and its obsolete mark shown; a yard with none tooled says none, a yard whose class is not read is not known', () => {
    const vm = make({ view: 'classes', operation: 'build', toId: 101, yards: [yardA, yardB, { ...yardC, tooledId: undefined }, { ...yardA, id: 8, tooledId: 999 }], refitData: { classes: CLASSES.map((cls) => classRecord(cls.id, 18, cls)), components: {} } })

    for (const rows of [vm.inventoryRows, vm.yardRows]) {
      const [named, none, unread, dangling] = rows

      same([named.tooledName, named.tooled.obsolete, none.tooled, unread.tooled, dangling.tooled, dangling.tooledGap.status, dangling.tooledGap.value], ['Alpha class', true, null, undefined, undefined, 'unavailable', null])
    }

    return true
  })
  add('page-rows: a running refit or retool to a missing class retains its stored BP but has no comparable rule cost', () => {
    const task = { ID: 11, PopulationID: 7, SourceClassID: 100, TargetClassID: 999, Paused: 0, ShipyardName: 'Yard A', CompletedBP: 10 }
    const rows = make({ refitTasks: [{ ...task, TotalBP: 40, ShipyardTaskType: 2 }], retoolTasks: [{ ...task, RequiredBP: 50 }] }).runningRows

    return same(rows.map((row) => [row.targetId, row.stored, row.remaining, row.expected, row.matches, row.expectedResult.status, row.expectedResult.value]), [[999, 40, 30, null, null, 'unavailable', null], [999, 50, 40, null, null, 'unavailable', null]])
  })
  add('page-rows: the free-slipway filter leaves out only the yards with every slipway working, not the yards with no task', () => same(make({ idleOnly: true }).inventoryRows.map((row) => row.id), [1, 2, 3]))
  add('page-rows: the colony filter and the search limit the rows (colony 8 gives yards C and D; "beta" the same; "yard b" one)', () => same([make({ colonyId: 8 }).inventoryRows.map((row) => row.id), make({ yardSearch: 'beta' }).inventoryRows.map((row) => row.id), make({ yardSearch: ' yard b ' }).inventoryRows.map((row) => row.id)], [[3, 4], [3, 4], [2]]))
  add('page-rows: with no yard the list is empty with the hint that the race has none; a colony of no yard has its own hint', () => {
    const none = make({ yards: [] })
    const colony = make({ colonyId: 99 })

    return same([none.inventoryRows.length, colony.inventoryRows.length], [0, 0])
  })
  add('page-rows: no figure of any row is NaN or infinite', () => (finiteAll(make().inventoryRows.map((row) => [row.slipwayBP, row.freeSlipways, row.activitySort, row.taskLines.map((line) => line.days)])) ? true : 'a figure is NaN or infinite'))
  add('page-rows: a light yard has free slipways and a slipway price, and a repeating task shows the current hull and total while timing all of them', () => {
    const [row] = make({ yards: [yardE] }).inventoryRows
    const [line] = row.taskLines

    return same([row.untooled, row.freeSlipways, row.yard.slipways, hasFigures(row.slipwaysText, [4, 5]), near(row.slipwayBP, 192), hasFigures(line.hullsText, [1, 3]), line.hulls, line.remaining, near(line.days, gameDays({ total: 1000, completed: 250, ships: 3, buildRate: 1000, size: 18 }))], [true, 4, 5, true, true, true, 3, 750, true])
  })
  add('page-rows: the class\'s flag sets the task\'s rate, not the yard\'s type: a commercial class of 18 hull spaces in the naval yard\'s task takes 3,000 BP at 522.5 a year and a military class in the commercial yard\'s at 590, the figures the yard type alone would swap', () => {
    const row = (commercial) => task(90, { remaining: 3000, totalBP: 3000, completedBP: 0, size: 18, commercial, hulls: 1 })
    const days = (yard, commercial) => make({ yards: [{ ...yard, taskRows: [row(commercial)] }] }).inventoryRows[0].taskLines[0].days

    return sameNumbers([days(yardA, true), days(yardB, false)], [gameDays({ total: 3000, completed: 0, ships: 1, buildRate: 1000, size: 18, commercial: true }), gameDays({ total: 3000, completed: 0, ships: 1, buildRate: 1000, size: 18 })]) === true && days(yardA, true) !== days(yardA, false) ? true : short([days(yardA, true), days(yardB, false)])
  })
  add('page-rows: a task of one ship, or one whose count is not stored, shows no "n of m"', () => same(make({ yards: [yardA, { ...yardE, taskRows: [{ ...yardE.taskRows[0], hulls: null }] }] }).inventoryRows.flatMap((row) => row.taskLines).map((line) => line.hullsText), ['', '', '']))
  add('page-rows: a light yard\'s retool cell for a class it lists says no retool is needed, with no cost', () => {
    const nine = classRecord('Nine', 18)
    const result = m.refits.yardEligibility({ ...yardE, tooledId: null }, nine, 'build', eligibilityContext(nine))
    const cell = make({ yards: [yardE] }).retoolOf(yardE, result, nine, MODIFIERS, '3.3.x')

    return same([result.tooling.kind, cell.state, cell.cost], ['listed', 'listed', null])
  })
  add('growth: a light yard\'s Growth view prices the slipway alone, with no continual row for a target and the continual target disabled for it, where a naval yard keeps all seven rows', () => {
    const vm = make({ yards: [yardE, yardA], yardId: 5 })
    const rows = vm.growthOf(yardE, 6000).rows

    return same([rows.map((row) => row.key), near(value(rows[0].price), 192), vm.growthLight, vm.growthOf(yardA, 15000).rows.length, make({ yardId: 1 }).growthLight], [['slipway'], true, true, 7, false])
  })

  add('growth: the rows are the slipway, the five steps and the continual upgrade, with the prices and times worked by hand at yard A', () => {
    const growth = make().growthOf(yardA, 15000)
    const recap = m.production.shipyardContinualDays(MODIFIERS, { SYType: 1, Capacity: 5000, Slipways: 4, CapacityTarget: 15000 })

    return same(growth.rows.map((row) => row.key), ['slipway', 'step-500', 'step-1000', 'step-2000', 'step-5000', 'step-10000', 'continual']) === true && sameNumbers(growth.rows.map((row) => value(row.price)), [960, 384, 768, 1536, 3840, 7680, 7680]) === true && sameNumbers(growth.rows.map((row) => row.days), [350.4, 140.16, 280.32, 560.64, 1401.6, 2803.2, value(recap.result)]) === true ? true : short(growth.rows.map((row) => [row.key, value(row.price), row.days]))
  })
  add('growth: only the continual row is approximate, and the rate is the yard\'s modification rate', () => {
    const growth = make().growthOf(yardA, 15000)

    return same([growth.rows.map((row) => row.approx), value(growth.rate)], [[false, false, false, false, false, false, true], 1000])
  })
  add('growth: with no target the continual row is left out, and the longest time is the longest of the rows', () => {
    const growth = make().growthOf(yardA)

    return same([growth.rows.length, near(growth.longest, 2803.2)], [6, true])
  })
  add('growth: the target starts at the capacity and 10,000 t, a target typed replaces it, and a blank, 0, a negative or a non-number is none', () => {
    const vm = make()
    const start = vm.growthTargetFor(yardA)

    vm.setTarget('12000')
    const typed = vm.growthTarget

    const rejected = ['', '  ', '0', '-5', 'abc', null].map((text) => { vm.setTarget(text); return vm.growthTarget })

    return same([start, typed, rejected, vm.growthTargetFor(yardA)], [15000, 12000, [null, null, null, null, null, null], 15000])
  })
  add('growth: the Growth view prices the yard picked, the first yard while none is picked, and says so for a yard the race does not have', () => {
    const picked = make({ yardId: 2 })
    const first = make({ yardId: null })
    const stale = make({ yardId: 99 })

    assert.equal(first.growthYard.id, 1, 'with no pick the Growth panel prices the first yard')

    return same([picked.growthYard.id, first.growthYard.id, stale.growthYard, stale.growth], [2, 1, null, null])
  })
  add('growth: with no operations factor the prices are unavailable and the rows say so, with no time of 0', () => {
    const growth = make({ shipyardOperationsHeld: [] }).growthOf(yardA, 15000)

    return same(growth.rows.map((row) => [row.price.status, row.days]), growth.rows.map(() => ['unavailable', null]))
  })

  add('tiles: the Yards and Growth views\' tiles are the counts of the yards: 4 yards (2 naval, 0 light, 1 commercial, 1 repair), 4 of 10 slipways free, 6 tasks and 2 activities, operations 0.8', () => {
    const tiles = make().yardTiles

    assert.ok(tiles.slice(0, 3).every((tile) => !tile.rule && !tile.result))

    return same([[[4], [4, 10], [6], [0.8]].every((wanted, index) => hasFigures(tiles[index].value, wanted)), hasFigures(tiles[0].note, [2, 0, 1]), hasFigures(tiles[2].note, [2])], [true, true, true])
  })
  add('tiles: each type has a distinct count and light yards contribute their free slipways', () => {
    const yards = [yardA, yardE, yardB, yardC].flatMap((yard, index) => Array.from({ length: index + 2 }, () => yard))
    const tiles = make({ yards }).yardTiles
    const light = make({ yards: [yardA, yardE] }).yardTiles[1]

    return same([hasFigures(tiles[0].value, [14]), hasFigures(tiles[0].note, [2, 3, 4, 5]), hasFigures(light.value, [6, 9])], [true, true, true])
  })
  add('tiles: the operations tile is a dash with its result unavailable when the race holds no level, and the tiles are the same on the Growth view', () => {
    const tiles = make({ shipyardOperationsHeld: [] }).yardTiles
    const vm = make({ view: 'growth' })

    return same([figuresOf(tiles[3].value), tiles[3].result.status, vm.tiles.map((tile) => tile.value)], [[], 'unavailable', vm.yardTiles.map((tile) => tile.value)])
  })

  // ----- the link keys -----
  const shape = (vm) => [vm.view, vm.yardId, vm.colonyId, vm.fromId, vm.toId, vm.operation, vm.expanded]
  const apply = (query, data = {}) => { const vm = make(data); vm.applyLink(query); return vm }

  add('links: a yard link opens Yards with the yard picked and opened; a colony alone opens Yards limited to the colony', () => same([shape(apply({ yard: '2' })), shape(apply({ colony: '7' }))], [['yards', 2, null, null, null, 'build', [{ id: 2 }]], ['yards', null, 7, null, null, 'build', []]]))
  add('links: a yard the link names stays in the list under the saved free-slipway filter (a full yard) and the saved search (another yard\'s name), and only that yard; the saved filters are left as they were', () => {
    const full = apply({ yard: '4' }, { idleOnly: true })
    const searched = apply({ yard: '2' }, { yardSearch: 'beta' })
    const other = apply({ yard: '1' }, { idleOnly: true })

    const later = apply({ yard: '4' }, { idleOnly: true })

    later.applyLink({ colony: '8' })

    return same([full.inventoryRows.map((row) => row.id), searched.inventoryRows.map((row) => row.id), other.inventoryRows.map((row) => row.id), [full.idleOnly, searched.yardSearch], make({ idleOnly: true }).inventoryRows.map((row) => row.id), later.inventoryRows.map((row) => row.id)], [[1, 2, 3, 4], [2, 3, 4], [1, 2, 3], [true, 'beta'], [1, 2, 3], [3]])
  })
  add('links: view=growth opens Growth with the yard picked, and keeps the pick when the link names none (a Tech Tree link)', () => same([shape(apply({ view: 'growth', yard: '3' })), shape(apply({ view: 'growth' }, { yardId: 2 }))], [['growth', 3, null, null, null, 'build', [{ id: 3 }]], ['growth', 2, null, null, null, 'build', []]]))
  add('links: a pair opens Refits as it did, and view=classes keeps its operation and class (from only for a refit)', () => same([shape(apply({ from: '100', to: '101' })), shape(apply({ view: 'classes', operation: 'repair', to: '101' })), shape(apply({ view: 'classes', operation: 'bogus', to: '101' }))], [['refits', null, null, 100, 101, 'build', []], ['classes', null, null, null, 101, 'repair', []], ['classes', null, null, null, 101, 'build', []]]))
  add('links: a named view wins over a yard (view=refits with a yard is Refits), a repeated or unknown view is read as the router gives it', () => same([apply({ view: 'refits', yard: '3' }).view, apply({ view: ['growth', 'yards'] }).view, apply({ view: 'nonsense' }).view, apply({ view: 'nonsense', yard: '3' }).view], ['refits', 'growth', 'refits', 'yards']))
  add('links: an id that is not a whole number above 0 is no yard, no colony and no class', () => same(shape(apply({ yard: 'x', colony: '-1', from: '0', to: '1.5' })), ['refits', null, null, null, null, 'build', []]))
  add('links: a bridge quote targets the absolute capacity, including the commercial discount, and ignores invalid or unscoped values', () => {
    const link = m.deepLinks.linkTo.shipyards({ view: 'growth', yard: 2, capacity: 6500 })
    const vm = apply(link.query, { growthTarget: 12000 })
    const step = vm.growth.rows.find((row) => row.key === 'continual')
    const invalid = [{ view: 'growth', capacity: '6500' }, { view: 'growth', yard: '2', capacity: '12.1' }, { view: 'growth', yard: '2', capacity: '-5' }, { view: 'yards', yard: '2', capacity: '6500' }]

    return same([vm.linkQuery.capacity, step.tons, near(value(step.price), 57.6), invalid.map((query) => apply(query, { growthTarget: 12000 }).activeTarget)], [6500, 1500, true, [12000, 12000, 12000, 12000]])
  })
  add('links: each view writes its own query and applying it gives the view back with its focus', () => {
    const cases = [{ view: 'yards', yardId: 2, colonyId: 7 }, { view: 'growth', yardId: 3 }, { view: 'refits', fromId: 100, toId: 101 }, { view: 'classes', operation: 'refit', fromId: 100, toId: 101 }, { view: 'bridging' }]
    const bad = cases.filter((data) => {
      const written = make(data).linkQuery
      const back = apply(m.deepLinks.cleanQuery(written), { yardId: null })
      const again = back.linkQuery

      return m.deepLinks.sameQuery(written, again) !== true || back.view !== data.view
    })

    return same(bad, [])
  })
  add('links: the link carries the focused yard name only when a yard is selected', () => same([make({ view: 'growth', yardId: 2 }).linkLabel.includes('Yard B'), make({ view: 'yards', yardId: 3 }).linkLabel.includes('Yard C'), make({ view: 'yards', yardId: null }).linkLabel], [true, true, null]))
  add('links: linkTo.shipyards writes the view, yard, colony, operation, from and to, class as the Class to yards view, and nothing for what is left out', () => {
    const { linkTo } = m.deepLinks

    return same([linkTo.shipyards({ yard: 5 }), linkTo.shipyards({ colony: 7 }), linkTo.shipyards({ view: 'growth' }), linkTo.shipyards({ from: 1, to: 2 }), linkTo.shipyards({ class: 9 }), linkTo.shipyards({ class: 9, operation: 'repair' }), linkTo.shipyards({ view: 'classes', operation: 'refit', from: 1, to: 2 }), linkTo.shipyards()], [{ path: '/shipyards', query: { yard: '5' } }, { path: '/shipyards', query: { colony: '7' } }, { path: '/shipyards', query: { view: 'growth' } }, { path: '/shipyards', query: { from: '1', to: '2' } }, { path: '/shipyards', query: { view: 'classes', to: '9' } }, { path: '/shipyards', query: { view: 'classes', operation: 'repair', to: '9' } }, { path: '/shipyards', query: { view: 'classes', operation: 'refit', from: '1', to: '2' } }, { path: '/shipyards', query: {} }])
  })

  // These comparisons read the real renderer, not the spelling of its template.
  add('page-template: Yards opens by default and each control switches to its view', async () => {
    const seen = await screenOf(ctx, 'yards')

    return same([seen.defaultView, seen.views], ['yards', ['yards', 'growth', 'refits', 'classes', 'readiness', 'batches', 'bridging']])
  })
  add('page-template: the eligibility panel is absent from Yards and Growth and shown for Refits and Class to yards', async () => {
    const seen = await screenOf(ctx, 'yards')

    return same([seen.yards.count, seen.growth.count, seen.yards.eligibility, seen.growth.eligibility, seen.refits.eligibility, seen.classes.eligibility], [1, 1, false, false, true, true])
  })
  add('page-template: the inventory draws its columns and sorts the unknown capacity after both known capacities', async () => {
    const seen = await screenOf(ctx, 'yards')

    return same([seen.headerCount, seen.headers, seen.sortedNames], [9, ['name', 'type', 'freeSlipways', 'capacity', 'tooledName', 'taskCount', 'activitySort', 'slipwayBP'], ['Growth probe low', 'Growth probe high', 'Growth probe unknown']])
  })
  add('page-template: an expanded task draws the Rate (BP/yr) column', async () => {
    const seen = await screenOf(ctx, 'yards')

    return same([seen.taskHeaders, seen.rateMarked > 0], [5, true])
  })
  add('page-persist: the yard pick is stored for its race and the inventory sort under its own app key', async () => {
    const mounted = mountPersisted()

    mounted.vm.yardId = 2
    mounted.vm.yardsList = { ...mounted.vm.yardsList, sortBy: ['capacity'], sortDesc: [true] }
    await flush()

    const saved = [mounted.config.get(`${KEY}.shipyardsYard`, null), mounted.config.get('shipyardsYardsList', null)]

    mounted.store.getters.racePrefix = OTHER
    mounted.store.getters.RaceID = 2
    await flush()

    const otherYard = mounted.vm.yardId

    mounted.vm.$destroy()

    return same([saved[0], saved[1] && saved[1].sortBy, saved[1] && saved[1].sortDesc, otherYard], [2, ['capacity'], [true], null])
  })
  add('page-persist: invalid stored yard and class IDs and a nonpositive target restore as none', async () => {
    const config = new MemoryConfig()

    for (const [key, value] of [['shipyardsYard', -1], ['shipyardsFromClass', -2], ['shipyardsToClass', 0], ['shipyardsGrowthTarget', -3]]) {
      config.set(`${KEY}.${key}`, value)
    }

    const mounted = mountPersisted({ config })
    const restored = [mounted.vm.yardId, mounted.vm.fromId, mounted.vm.toId, mounted.vm.growthTarget]

    mounted.vm.$destroy()

    return same(restored, [null, null, null, null])
  })

  // ----- the class picks of Refits and Class to yards, over the real persisted-view mixin and an in-memory settings store -----
  const KEY = 'campaign.c1.race.1'
  const OTHER = 'campaign.c1.race.2'
  const THREE = [...CLASSES, { id: 102, name: 'Gamma class', obsolete: false }]
  const mountPersisted = ({ config = new MemoryConfig(), prefix = KEY } = {}) => {
    const store = Vue.observable({ getters: { racePrefix: prefix, config, database: null, GameID: 1, RaceID: 1 }, state: {}, commit: () => {} })
    const vm = new Vue({
      mixins: [persistedOptions],
      data: () => ({ ...asyncDefaults(persistedOptions), refitData: { classes: [], components: {} } }),
      beforeCreate() {
        this.$store = store
      },
    })

    return { vm, store, config }
  }
  const readClasses = async (mounted, classes = CLASSES) => {
    mounted.vm.refitData = { classes, components: {} }
    await flush()

    return mounted
  }
  // A page left with its picks made: `change` sets them, and the settings are what the store then holds.
  const left = async (change, { prefix = KEY, config = new MemoryConfig() } = {}) => {
    const mounted = mountPersisted({ config, prefix })

    change(mounted.vm)
    await flush()
    mounted.vm.$destroy()

    return config
  }
  add('page-persist: a linked capacity does not replace the saved target or follow a yard switch; subsequent typed values persist', async () => {
    const config = await left((vm) => { vm.growthTarget = 12000 })
    const { vm } = mountPersisted({ config })
    const link = { view: 'growth', yard: '1', capacity: '6500' }
    const saved = () => config.get(`${KEY}.shipyardsGrowthTarget`)

    vm.applyLink(link)
    await flush()
    const quote = [vm.activeTarget, saved()]

    vm.yardId = 2
    await flush()
    const changed = vm.activeTarget

    vm.applyLink(link)
    await flush()
    vm.setTarget('9000')
    await flush()

    return same([quote, changed, vm.activeTarget, saved()], [[6500, 12000], 12000, 9000, 9000])
  })
  const picks = (vm) => [vm.fromId, vm.toId]
  const storedPicks = (config, prefix = KEY) => [config.get(`${prefix}.shipyardsFromClass`, 'none'), config.get(`${prefix}.shipyardsToClass`, 'none')]

  add('page-persist: the Refits picks come back when the page is opened again (through its tab, or after a restart) and are the race\'s classes', async () => {
    const config = await left((vm) => { vm.view = 'refits'; vm.fromId = 100; vm.toId = 101 })
    const reopened = await readClasses(mountPersisted({ config }))
    const restarted = await readClasses(mountPersisted({ config: config.reopened() }))

    return same([[reopened.vm.view, ...picks(reopened.vm)], [restarted.vm.view, ...picks(restarted.vm)], reopened.vm.pair && [reopened.vm.pair.from.name, reopened.vm.pair.to.name]], [['refits', 100, 101], ['refits', 100, 101], ['Alpha class', 'Beta class']])
  })
  add('page-persist: the Class to yards picks come back when the page is opened again (through its tab, or after a restart)', async () => {
    const config = await left((vm) => { vm.view = 'classes'; vm.operation = 'refit'; vm.fromId = 100; vm.toId = 101 })
    const reopened = await readClasses(mountPersisted({ config }))
    const restarted = await readClasses(mountPersisted({ config: config.reopened() }))
    const shown = (mounted) => [mounted.vm.view, mounted.vm.operation, ...picks(mounted.vm), mounted.vm.linkQuery]
    const expected = ['classes', 'refit', 100, 101, { view: 'classes', operation: 'refit', from: 100, to: 101 }]

    return same([shown(reopened), shown(restarted)], [expected, expected])
  })
  add('page-persist: a cleared pick is kept cleared, and a page never picked on opens with none', async () => {
    const config = await left((vm) => { vm.fromId = 100; vm.toId = 101 })
    const cleared = await left((vm) => { vm.fromId = null }, { config })
    const reopened = await readClasses(mountPersisted({ config: cleared }))
    const fresh = await readClasses(mountPersisted())

    return same([picks(reopened.vm), picks(fresh.vm)], [[null, 101], [null, null]])
  })
  add('page-persist: the picks are the race\'s: another race opens with its own and the first race gets its own back', async () => {
    const config = await left((vm) => { vm.fromId = 100; vm.toId = 101 })

    await left((vm) => { vm.fromId = 101; vm.toId = 100 }, { prefix: OTHER, config })

    const mounted = await readClasses(mountPersisted({ config }))
    const first = picks(mounted.vm)

    mounted.store.getters.racePrefix = OTHER
    mounted.store.getters.RaceID = 2
    await flush()

    const other = picks(mounted.vm)

    mounted.store.getters.racePrefix = KEY
    mounted.store.getters.RaceID = 1
    await flush()

    return same([first, other, picks(mounted.vm), storedPicks(config), storedPicks(config, OTHER)], [[100, 101], [101, 100], [100, 101], [100, 101], [101, 100]])
  })
  add('page-persist: a pick that is not one of the race\'s classes is dropped once the classes are read (and saved as none), and is kept while no class is read yet', async () => {
    const config = await left((vm) => { vm.fromId = 100; vm.toId = 999 })
    const mounted = mountPersisted({ config })
    const before = picks(mounted.vm)

    await readClasses(mounted)

    return same([before, picks(mounted.vm), storedPicks(config)], [[100, 999], [100, null], [100, null]])
  })
  add('page-persist: the classes of a link win for the visit, are not saved, and a link\'s class the race does not have stays to be named; a pick made after it is saved', async () => {
    const config = await left((vm) => { vm.fromId = 100; vm.toId = 101 })
    const mounted = mountPersisted({ config })

    mounted.vm.applyLink({ from: '555', to: '100' })
    await readClasses(mounted, THREE)

    const visit = [mounted.vm.view, ...picks(mounted.vm), ...storedPicks(config)]

    mounted.vm.fromId = 102
    await flush()

    return same([visit, storedPicks(config)], [['refits', 555, 100, 100, 101], [102, 101]])
  })
  add('page-persist: a link to Yards or Growth, or one that names no class, leaves the picks as they were', async () => {
    const config = await left((vm) => { vm.fromId = 100; vm.toId = 101 })
    const mounted = await readClasses(mountPersisted({ config }))
    const after = (query) => {
      mounted.vm.applyLink(query)

      return [mounted.vm.view, ...picks(mounted.vm)]
    }

    const yards = after({ yard: '2' })
    const growth = after({ view: 'growth', yard: '3' })
    const classes = after({ view: 'classes', operation: 'repair', to: '100' })

    await flush()

    return same([yards, growth, classes, storedPicks(config)], [['yards', 100, 101], ['growth', 100, 101], ['classes', null, 100], [100, 101]])
  })

  return statements
}

// ---------- the named links from the other pages ----------

const links = (ctx) => [
  ['named-links: the rendered Production ship job links to its yard and its idle capacity links to the colony yards', async () => {
    const seen = await screenOf(ctx, 'recap')
    const { task } = (await browserSession()).truth

    return same([seen.job.links, seen.idleLinks], [[{ path: '/shipyards', query: { yard: String(task.ShipyardID) } }], [{ path: '/shipyards', query: { colony: String(task.PopulationID) } }]])
  }],
  ['named-links: the rendered idle and obsolete warnings link to their own yards', async () => {
    const seen = await screenOf(ctx, 'warnings')

    for (const key of ['idle-slipways', 'obsolete-shipyards']) {
      assert.ok(seen[key].length > 0, `${key} draws a warning row`)
      seen[key].forEach((row) => assert.deepEqual(row.links, [{ path: '/shipyards', query: { yard: row.id.split(':')[1] } }], `${key} ${row.id}`))
    }

    return true
  }],
  ['idle-tooling: each idle yard names the class it is tooled for, and a yard without one, a light yard, a repair yard and a class missing from the save are told apart', async () => {
    const { idleYards } = (await browserSession()).truth
    const rows = new Map((await screenOf(ctx, 'warnings'))['idle-slipways'].map((row) => [row.id, row]))
    const words = {}

    assert.equal(rows.size, idleYards.length, 'the idle yards drawn')

    for (const yard of idleYards) {
      const { tooled, unknown } = rows.get(`shipyard:${yard.id}`)
      const kind = yard.type === 4 ? 'light' : yard.type === 3 ? 'repair' : yard.classId === 0 ? 'none' : yard.className === null ? 'gone' : 'class'

      assert.equal(unknown, kind === 'gone', `yard ${yard.id} (${kind}) marks an unknown class`)

      if (kind === 'class') {
        assert.ok(tooled.includes(yard.className), `yard ${yard.id} shows ${tooled}, tooled for ${yard.className}`)
      } else {
        words[kind] = [...new Set([...(words[kind] || []), tooled])]
      }
    }

    assert.ok(idleYards.some((yard) => yard.type === 4 && yard.className !== null), 'an idle light yard with a class stored')
    assert.deepEqual(Object.fromEntries(Object.entries(words).map(([kind, texts]) => [kind, texts.length])), { none: 1, gone: 1, light: 1, repair: 1 }, 'one text for each kind of yard without a class name')
    assert.equal(new Set(Object.values(words).flat()).size, 4, 'each kind has a text of its own')

    return true
  }],
  ['named-links: the rendered Tech Tree lines and build-rate path link to the appropriate Shipyards view', async () => {
    const seen = await screenOf(ctx, 'tech')

    return same([seen.lines.map((link) => link.query.view).sort(), seen.path], [['growth', 'yards'], [{ path: '/shipyards', query: { view: 'yards' } }]])
  }],
  ['rendered-light: the light yards draw their slipway and capacity figures, and classify the 900 t and 1,100 t classes independently', async () => {
    for (const [kind, taken] of [['nine', true], ['eleven', false]]) {
      const lights = await screenOf(ctx, kind)

      assert.equal(lights.rows.length, 4, `${kind}: all four light yards draw a row`)
      lights.rows.forEach((row) => {
        assert.deepEqual([hasFigures(row.slipways, [5]), hasFigures(row.capacity, [1000]), row.capable, row.ineligible, row.priced], [true, true, taken, !taken, false], `${kind} ${row.name}`)
      })
    }

    return true
  }],
  ['rendered-repeat: the rendered Production ship job shows the current ship and the total left', async () => {
    const seen = await screenOf(ctx, 'recap')

    return same(seen.job.detail.includes('[[hulls:3]]') && hasFigures(seen.job.detail.replace('[[hulls:3]]', ''), [1]), true)
  }],
]

// ---------- the saves ----------

const openSave = (file) => new Promise((resolve, reject) => {
  const resolved = path.resolve(root, file)

  if (!fs.existsSync(resolved)) {
    resolve(null)
    return
  }

  const raw = new sqlite3.Database(resolved, sqlite3.OPEN_READONLY, (error) => (error ? reject(error) : resolve({ file: path.basename(resolved), query: rawQuery(raw), close: () => raw.close() })))
})

// A disposable copy of the fixture with `plantSql` applied, handed to `use` as a read handle: the copy lives in the OS temp directory and its folder is removed after, the same way as the browser copy (the owner's saves are never changed).
const withPlanted = async (file, plantSql, use) => {
  const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'growth-repeat-'))
  const copy = path.join(folder, 'save.db')

  fs.copyFileSync(path.resolve(root, file), copy)

  const raw = await new Promise((resolve, reject) => {
    const database = new sqlite3.Database(copy, (error) => (error ? reject(error) : resolve(database)))
  })

  try {
    await execOf(raw, plantSql)

    return await use({ query: rawQuery(raw) })
  } finally {
    await new Promise((resolve) => raw.close(() => resolve()))
    fs.rmSync(folder, { recursive: true, force: true })
  }
}

const rowsOf = async (database, sql, replacements = {}) => (await database.query(sql, { replacements }))[0]

// Every stored activity of types 1 to 6 of a save with the price the rules give at the race's own operations factor and at a factor of 1.
const activitiesOf = async (ctx, database) => {
  const { g, provenance: p } = ctx.m
  const rows = await rowsOf(database, 'select ShipyardID, GameID, RaceID, SYType, Slipways, Capacity, TaskType, RequiredBP from FCT_Shipyard where TaskType between 1 and 6 order by ShipyardID')
  const factorOne = p.ofRule({ rule: 'shipyardGrowth.operations', value: 1, inputs: { present: ['the levels'] }, units: '' })
  const held = {}
  const priced = []

  for (const row of rows) {
    const key = `${row.GameID}/${row.RaceID}`

    held[key] = held[key] || g.shipyardOperations(await g.loadShipyardOperations(database, { GameID: row.GameID, RaceID: row.RaceID }))

    const yard = { type: row.SYType, capacity: row.Capacity, slipways: row.Slipways }
    const priceAt = (operations) => (row.TaskType === g.SLIPWAY_ACTIVITY ? g.slipwayPrice({ yard, operations }) : g.capacityStepPrice({ yard, step: g.CAPACITY_STEPS.find((step) => step.taskType === row.TaskType), operations }))

    priced.push({ ...row, held: p.valueOrNull(held[key]), expected: p.valueOrNull(priceAt(held[key])), atOne: p.valueOrNull(priceAt(factorOne)) })
  }

  return priced
}

const saveStatements = async (ctx, file) => {
  const database = await openSave(file)

  if (!database) {
    return { skipped: true, statements: [] }
  }

  const { m } = ctx
  const label = path.basename(file)
  const statements = []
  const add = (name, test) => statements.push([name, test])
  const activities = await activitiesOf(ctx, database)
  const races = await rowsOf(database, 'select distinct GameID, RaceID from FCT_Shipyard')
  const equal = (row, figure) => near(row.RequiredBP, figure)

  if (activities.length === 0) {
    NO_CASE.set('save-stored', NO_ACTIVITY)
  } else {
    add(`save-stored: ${label}: every stored activity of types 1 to 6 has the build points the rules give once the race's operations factor applies`, () => {
      const bad = activities.filter((row) => !equal(row, row.expected))

      return same(bad.map((row) => [row.ShipyardID, row.TaskType, row.RequiredBP, row.expected]), [])
    })
    add(`save-stored: ${label}: the activities that differ at a factor of 1 are those of a race that holds a better level, and only then`, () => {
      const bad = activities.filter((row) => !equal(row, row.atOne) && !(row.held < 1 && equal(row, row.expected)))

      return same(bad.map((row) => [row.ShipyardID, row.TaskType, row.RequiredBP, row.atOne]), [])
    })
  }

  add(`save-operations: ${label}: the race's stored operations column is the lowest multiplier among the levels it holds`, async () => {
    const bad = []

    for (const { GameID, RaceID } of races) {
      const held = m.g.shipyardOperations(await m.g.loadShipyardOperations(database, { GameID, RaceID }))
      const [race] = await rowsOf(database, 'select ShipyardOperations from FCT_Race where GameID = :GameID and RaceID = :RaceID', { GameID, RaceID })

      if (held.status !== 'unavailable' && race && race.ShipyardOperations !== null && !near(race.ShipyardOperations, held.value)) {
        bad.push([GameID, RaceID, race.ShipyardOperations, held.value])
      }
    }

    return same(bad, [])
  })
  add(`save-continual: ${label}: a stored continual activity (type 8) stores no build points, so the continual price has no stored comparison`, async () => {
    const rows = await rowsOf(database, 'select ShipyardID, RequiredBP from FCT_Shipyard where TaskType = 8')
    const bad = rows.filter((row) => row.RequiredBP !== 0 && row.RequiredBP !== null)

    return same(bad, [])
  })
  add(`save-yards: ${label}: every yard of every race is read once with a task count that is the number of its task rows, and the tasks of the race are the stored ones`, async () => {
    const bad = []

    for (const { GameID, RaceID } of races) {
      const yards = await m.refits.loadYards(database, { GameID, RaceID })
      const [{ n: yardCount }] = await rowsOf(database, 'select count(*) as n from FCT_Shipyard where GameID = :GameID and RaceID = :RaceID', { GameID, RaceID })
      const [{ n: taskCount }] = await rowsOf(database, 'select count(*) as n from FCT_ShipyardTask where GameID = :GameID and RaceID = :RaceID', { GameID, RaceID })

      if (yards.length !== yardCount || yards.some((yard) => yard.tasks !== yard.taskRows.length)) {
        bad.push([GameID, RaceID])
      }

      if (yards.reduce((total, yard) => total + yard.taskRows.length, 0) > taskCount) {
        bad.push([GameID, RaceID, 'more tasks than stored'])
      }
    }

    return same(bad, [])
  })
  add(`save-ship-based: ${label}: the yards that belong to a ship are read as such and every price and time of each is unavailable and names why, while the yard stays a row`, async () => {
    const bad = []
    const found = []

    for (const { GameID, RaceID } of races) {
      const yards = await m.refits.loadYards(database, { GameID, RaceID })
      const operations = m.g.shipyardOperations(await m.g.loadShipyardOperations(database, { GameID, RaceID }))

      yards.filter((yard) => yard.shipBased === true).forEach((yard) => {
        const target = yard.capacity + 5000
        const rows = m.g.upgradePrices({ yard, operations })
        const continual = m.g.continualPrice({ yard, target, operations })
        const prices = [...rows.map((row) => row.price), continual]
        const times = [...rows.map((row) => m.g.upgradeTime(MODIFIERS, yard, row.taskType, row.price).result), m.g.continualTime(MODIFIERS, yard, target, continual).result]

        found.push(yard.id)

        if (![...prices, ...times].every((result) => result.status === 'unavailable' && m.provenance.valueOrNull(result) === null)) {
          bad.push(yard.id)
        }
      })
    }

    same(bad, [])

    return same(found.sort((a, b) => a - b), SHIP_BASED_YARDS[label])
  })
  const compareTasks = async (wanted, least) => {
    const { g, production: pr, provenance: p } = m
    const bad = []
    let compared = 0

    for (const { GameID, RaceID } of races) {
      const yards = await m.refits.loadYards(database, { GameID, RaceID })
      // The class the game dates a task by: a refit's target, the class it builds otherwise. Its size and `Commercial` flag are read from the save here, not through the utility's loader, and the rate is worked from the game's arithmetic.
      const recap = await rowsOf(database, 'select t.TaskID as ID, t.TaskTypeID, t.TotalBP, t.NumShips as Hulls, t.TotalBP - t.CompletedBP as RemainingProduction, t.Paused, bc.Size as BuildSize, bc.Commercial as BuildCommercial, rc.Size as TargetSize, rc.Commercial as TargetCommercial from FCT_ShipyardTask t left join FCT_ShipClass bc on bc.ShipClassID = t.ClassID left join FCT_ShipClass rc on rc.ShipClassID = t.RefitID where t.GameID = :GameID and t.RaceID = :RaceID', { GameID, RaceID })
      const byId = Object.fromEntries(recap.map((row) => [row.ID, row]))
      const rateOf = (row) => {
        const refit = [2, 4].includes(row.TaskTypeID)
        const size = refit ? row.TargetSize : row.BuildSize
        const commercial = refit ? row.TargetCommercial : row.BuildCommercial

        return MODIFIERS.ShipyardBuildRate * (1 + ((commercial === 1 ? size * 0.25 : size) / 100 - 1) / 2)
      }

      yards.forEach((yard) => yard.taskRows.filter((row) => wanted(byId[row.id])).forEach((row) => {
        const expected = byId[row.id]
        const rate = p.ofRule({ rule: 'production.shipRate', value: rateOf(expected), inputs: { present: ['the class\'s size and commercial flag'] }, units: 'BP/yr' })
        const finish = pr.finishDays({ rule: 'production.shipFinish', rate, remaining: expected.RemainingProduction + (expected.Hulls > 1 ? (expected.Hulls - 1) * Math.abs(expected.TotalBP) : 0), remainingName: 'the task\'s remaining build points', paused: pr.flagOf(expected.Paused) })
        const actual = g.taskFinish(MODIFIERS, row)

        compared++

        if (p.valueOrNull(actual.result) !== p.valueOrNull(finish.result) || actual.idle !== finish.idle || p.valueOrNull(actual.rate) !== p.valueOrNull(rate)) {
          bad.push([row.id, p.valueOrNull(actual.result), p.valueOrNull(finish.result)])
        }
      }))
    }

    return same([bad, compared >= least], [[], true])
  }

  add(`save-tasks: ${label}: the time left of every stored task is the Production Recap's, the build points left over the colony's rate for the class (a refit's target, with the quarter weight of a commercial class)`, () => compareTasks(() => true, 0))

  add(`save-flag: ${label}: a refit task whose target class is commercial sits at a naval yard and is dated at a quarter of the target's size, as the class's flag gives it, not at the full size the yard's type would give`, async () => {
    const plant = `update FCT_ShipyardTask set TaskTypeID = 2, RefitID = (select min(ShipClassID) from FCT_ShipClass where GameID = ${FIXTURE.gameId} and RaceID = ${FIXTURE.raceId}) where TaskID = 1; update FCT_ShipClass set Commercial = 1 where ShipClassID = (select RefitID from FCT_ShipyardTask where TaskID = 1)`

    return withPlanted(file, plant, async (copy) => {
      const [stored] = await rowsOf(copy, 'select t.TotalBP, t.CompletedBP, t.NumShips, c.Size, c.Commercial, y.SYType from FCT_ShipyardTask t join FCT_ShipClass c on c.ShipClassID = t.RefitID join FCT_Shipyard y on y.ShipyardID = t.ShipyardID where t.TaskID = 1')
      const [row] = (await m.refits.loadRefitTasks(copy, { GameID: FIXTURE.gameId, RaceID: FIXTURE.raceId })).filter((task) => task.ID === 1)
      const work = { total: stored.TotalBP, completed: stored.CompletedBP, buildRate: MODIFIERS.ShipyardBuildRate, size: stored.Size }
      const rate = m.production.shipRate(MODIFIERS, row)
      const finish = m.production.shipTaskFinish({ rate, task: { remaining: row.RemainingProduction, totalBP: row.TotalBP, hulls: row.Hulls }, paused: m.production.flagOf(row.Paused) })
      const days = m.provenance.valueOrNull(finish.result)

      return same([stored.SYType, stored.Commercial, row.Size, row.CommercialModifier, near(days, gameDays({ ...work, ships: stored.NumShips, commercial: true })), !near(days, gameDays({ ...work, ships: stored.NumShips, commercial: false }))], [1, 1, stored.Size, 0.25, true, true])
    })
  })

  if ((await rowsOf(database, 'select count(*) as n from FCT_Shipyard where SYType = 4'))[0].n === 0) {
    NO_CASE.set('save-light', NO_LIGHT)
  } else {
    add(`save-light: ${label}: every light yard is read as type 4, offered the slipway alone at the full weight of a naval yard (capacity over 500 t times 120 times the race's operations) with no capacity step and no continual upgrade, and rated at the modification rate of a naval yard of its capacity`, async () => {
      const bad = []
      let seen = 0

      for (const { GameID, RaceID } of races) {
        const operations = m.g.shipyardOperations(await m.g.loadShipyardOperations(database, { GameID, RaceID }))

        for (const yard of (await m.refits.loadYards(database, { GameID, RaceID })).filter((candidate) => candidate.type === 4)) {
          const rows = m.g.upgradePrices({ yard, operations })
          const steps = m.g.CAPACITY_STEPS.map((step) => m.g.capacityStepPrice({ yard, step, operations }))
          const continual = m.g.continualPrice({ yard, target: yard.capacity + 5000, operations })
          const rate = (1 + (yard.capacity / 5000 - 1) / 2) * MODIFIERS.ShipyardBuildRate

          seen++

          if (rows.length !== 1 || !near(m.provenance.valueOrNull(rows[0].price), (yard.capacity / 500) * 120 * m.provenance.valueOrNull(operations)) || !steps.every((step) => step.status === 'unavailable') || continual.status !== 'unavailable' || !near(m.provenance.valueOrNull(m.g.modificationRate(MODIFIERS, yard)), rate)) {
            bad.push(yard.id)
          }
        }
      }

      return same([bad, seen > 0], [[], true])
    })
  }

  add(`save-repeat: ${label}: a task of three ships planted on a copy of the save is dated at the game's own seconds (its balance plus the whole cost of each later ship over the build rate its class gives), at a naval yard and at a light yard, and the loader reads the count`, async () => {
    const plant = 'update FCT_ShipyardTask set NumShips = 3 where TaskID = 1; update FCT_ShipyardTask set NumShips = 2, ShipyardID = (select min(ShipyardID) from FCT_Shipyard where SYType = 4 and GameID = 141 and RaceID = 784) where TaskID = 2'

    return withPlanted(file, plant, async (copy) => {
      const yards = await m.refits.loadYards(copy, { GameID: FIXTURE.gameId, RaceID: FIXTURE.raceId })
      const bad = []

      for (const [taskId, ships] of [[1, 3], [2, 2]]) {
        const [stored] = await rowsOf(copy, 'select t.TotalBP, t.CompletedBP, t.NumShips, c.Size, c.Commercial, y.SYType from FCT_ShipyardTask t join FCT_ShipClass c on c.ShipClassID = t.ClassID join FCT_Shipyard y on y.ShipyardID = t.ShipyardID where t.TaskID = :id and t.TaskTypeID not in (2, 4)', { id: taskId })
        const yard = yards.find((candidate) => candidate.taskRows.some((row) => row.id === taskId))
        const row = yard.taskRows.find((candidate) => candidate.id === taskId)
        const finish = m.g.taskFinish(MODIFIERS, row)
        const work = { total: stored.TotalBP, completed: stored.CompletedBP, buildRate: MODIFIERS.ShipyardBuildRate, size: stored.Size, commercial: stored.Commercial === 1 }

        if (stored.NumShips !== ships || row.hulls !== ships || yard.type !== stored.SYType || !near(m.provenance.valueOrNull(finish.result), gameDays({ ...work, ships })) || near(m.provenance.valueOrNull(finish.result), gameDays({ ...work, ships: 1 }))) {
          bad.push([taskId, row.hulls, yard.type, m.provenance.valueOrNull(finish.result), gameDays({ ...work, ships })])
        }
      }

      return same([bad, yards.filter((yard) => yard.type === 4).some((yard) => yard.taskRows.length === 1)], [[], true])
    })
  })
  add(`save-repeat: ${label}: the mineral projection of a task of three ships is its ship in hand's alone, as in the game (the ship's minerals times the share of its build points left): planting the count changes no colony's need`, async () => {
    const scope = { GameID: FIXTURE.gameId, RaceID: FIXTURE.raceId }
    const before = await m.minerals.loadQueueNeeds(database, scope)

    return withPlanted(file, 'update FCT_ShipyardTask set NumShips = 3 where TaskID = 1', async (copy) => {
      const after = await m.minerals.loadQueueNeeds(copy, scope)
      const [{ populationId, ship }] = (await copy.query('select PopulationID as populationId, Duranium * (TotalBP - CompletedBP) / TotalBP as ship from FCT_ShipyardTask where TaskID = 1'))[0]

      return same([after, ship > 0 && !near(after[populationId].Duranium, before[populationId].Duranium + 2 * ship)], [before, true])
    })
  })

  return { skipped: false, statements, activities, close: () => database.close() }
}

// The counts over the two saves of the earlier line this check was written on: 64 activities of types 1 to 6 (types 1, 3, 5, 6 in the saves; 2 and 4 in none), all 64 equal once the operations factor applies, 63 at a factor of 1. The fixture holds none, so the counts have no case in it: needs tier b.
const totalStatements = (reads) => {
  const all = reads.flatMap((read) => read.activities || [])
  const byType = (type) => all.filter((row) => row.TaskType === type).length
  const statements = []
  const add = (name, test) => statements.push([name, test])

  if (all.length === 0) {
    NO_CASE.set('save-stored', NO_ACTIVITY)
    NO_CASE.set('save-types', NO_ACTIVITY)

    return statements
  }

  add('save-stored: both saves: 64 stored activities of types 1 to 6, and all 64 equal the rules\' price once the operations factor applies, 63 of them at a factor of 1 and the one other (yard 6746, 192 stored against 240) at the race\'s 0.8', () => {
    const exact = all.filter((row) => near(row.RequiredBP, row.expected)).length
    const atOne = all.filter((row) => near(row.RequiredBP, row.atOne)).length
    const other = all.filter((row) => !near(row.RequiredBP, row.atOne))

    return same([all.length, exact, atOne, other.map((row) => [row.ShipyardID, row.RequiredBP, row.atOne, row.held])], [64, 64, 63, [[6746, 192, 240, 0.8]]])
  })
  add('save-types: both saves: the activities stored are the slipway (type 1), the 1,000, 5,000 and 10,000 ton steps (3, 5, 6); the 500 and 2,000 ton steps (2, 4) occur in no save, so their prices rest on the pattern', () => same([byType(1), byType(2), byType(3), byType(4), byType(5), byType(6)], [29, 0, 25, 0, 2, 8]))

  return statements
}

// ---------- the mutations ----------

const MUTATIONS = [
  { name: 'a slipway priced on 5,000 tons to the unit', file: G, find: 'export const UPGRADE_UNIT_TONS = 500', replace: 'export const UPGRADE_UNIT_TONS = 5000', fails: ['price', 'continual', 'growth', 'page-rows', 'save-stored'] },
  { name: 'the unit price 120 changed', file: G, find: 'export const UPGRADE_UNIT_COST = 120', replace: 'export const UPGRADE_UNIT_COST = 100', fails: ['price', 'continual', 'save-stored'] },
  { name: 'a commercial yard paying in full', file: G, find: 'export const COMMERCIAL_UPGRADE_FACTOR = 0.1', replace: 'export const COMMERCIAL_UPGRADE_FACTOR = 1', fails: ['price', 'save-stored'] },
  { name: 'a repair yard left outside the rules', file: G, find: 'type === SHIPYARD_TYPE.COMMERCIAL || type === SHIPYARD_TYPE.REPAIR ? COMMERCIAL_UPGRADE_FACTOR', replace: 'type === SHIPYARD_TYPE.COMMERCIAL ? COMMERCIAL_UPGRADE_FACTOR', fails: ['price'] },
  { name: 'the 1,000 ton step at one unit', file: G, find: 'taskType: 3, tons: 1000, units: 2', replace: 'taskType: 3, tons: 1000, units: 1', fails: ['price', 'save-stored'] },
  { name: 'the 5,000 ton step at five units', file: G, find: 'taskType: 5, tons: 5000, units: 10', replace: 'taskType: 5, tons: 5000, units: 5', fails: ['price', 'save-stored'] },
  { name: 'the 10,000 ton step at ten units', file: G, find: 'taskType: 6, tons: 10000, units: 20', replace: 'taskType: 6, tons: 10000, units: 10', fails: ['price', 'save-stored'] },
  { name: 'the 2,000 ton step passed off as confirmed', file: G, find: 'taskType: 4, tons: 2000, units: 4, pattern: true', replace: 'taskType: 4, tons: 2000, units: 4, pattern: false', fails: ['price'] },
  { name: 'the 500 ton step passed off as confirmed', file: G, find: 'taskType: 2, tons: 500, units: 1, pattern: true', replace: 'taskType: 2, tons: 500, units: 1, pattern: false', fails: ['price'] },
  { name: 'the operations factor taken as the highest multiplier', file: G, find: 'value: Math.min(...held.map((level) => level.multiplier))', replace: 'value: Math.max(...held.map((level) => level.multiplier))', fails: ['operations', 'price', 'page-rows', 'save-stored'] },
  { name: 'a race holding no level given a factor of 1', file: G, find: '} else if (!held.length) {', replace: '} else if (!held.length) {\n    return figure({ rule, value: 1, present: [], units: \'\' })\n  } else if (false) {', fails: ['operations', 'price', 'growth'] },
  { name: 'the type rejection of a price removed', file: G, find: '} else if (factorOf(yard.type) === null) {', replace: '} else if (false) {', fails: ['price'] },
  { name: 'a linked yard hidden by the free-slipway filter', file: P, find: 'idleOnly && yard.id !== linkedYardId && full(yard)', replace: 'idleOnly && full(yard)', fails: ['links'] },
  { name: 'a linked yard hidden by the saved search', file: P, find: '(yard.id === linkedYardId || !search || ', replace: '(!search || ', fails: ['links'] },
  { name: 'a link that names no yard keeping the last linked yard', file: P, find: '      this.linkedYardId = yardId\n', replace: '', fails: ['links'] },
  { name: 'the continual price from the target, not the tons added', file: G, find: '((isNumber(target) ? target : 0) - yard.capacity) / UPGRADE_UNIT_TONS', replace: '(isNumber(target) ? target : 0) / UPGRADE_UNIT_TONS', fails: ['continual', 'growth'] },
  { name: 'a target at or below the capacity priced', file: G, find: 'isAvailable(price) && !(target > yard.capacity)', replace: 'false', fails: ['continual'] },
  { name: 'the most construction periods cut to 100', file: G, find: 'export const MAX_CONTINUAL_PERIODS = 100000', replace: 'export const MAX_CONTINUAL_PERIODS = 100', fails: ['continual', 'growth'] },
  { name: 'a fixed upgrade timed on no build points', file: G, find: 'remaining: price.value, target: null', replace: 'remaining: 0, target: null', fails: ['time', 'growth'] },
  { name: 'the rate weighted by the yard\'s type rather than the class\'s flag', file: R, find: '(case when TargetClass.Commercial = 0 then 1.0 when TargetClass.Commercial is null then null else 0.25 end)', replace: '(case when FCT_Shipyard.SYType in (1, 4) then 1.0 when FCT_Shipyard.SYType is null then null else 0.25 end)', fails: ['save-flag'] },
  { name: 'a refit task dated by its source class', file: G, find: 'Size: refit ? task.targetSize : task.size,', replace: 'Size: refit ? task.size : task.size,', fails: ['time'] },
  { name: 'a task row\'s refit target taken from the class it refits', file: R, find: 'TargetClass.Size as TargetSize', replace: 'TaskClass.Size as TargetSize', fails: ['loader'] },
  { name: 'a task\'s own class flag read from its refit target', file: R, find: 'commercial: flagOf(row.Commercial),', replace: 'commercial: flagOf(row.TargetCommercial),', fails: ['loader'] },
  { name: 'an activity timed on all its build points, not what is left', file: G, find: 'isNumber(yard.requiredBP) && isNumber(yard.completedBP) ? yard.requiredBP - yard.completedBP : null', replace: 'isNumber(yard.requiredBP) ? yard.requiredBP : null', fails: ['time', 'page-rows'] },
  { name: 'the levels read for every race', file: G, find: 'where FCT_RaceTech.GameID = :GameID and FCT_RaceTech.RaceID = :RaceID and', replace: 'where FCT_RaceTech.GameID = :GameID and', fails: ['loader'] },
  { name: 'the Shipyard Operations tech type read as another', file: G, find: 'export const OPERATIONS_TECH_TYPE = 158', replace: 'export const OPERATIONS_TECH_TYPE = 30', fails: ['loader', 'techtree', 'save-operations', 'save-stored'] },
  { name: 'the tech lines swapped between the views', file: G, find: '{ 30: \'yards\', [OPERATIONS_TECH_TYPE]: \'growth\' }', replace: '{ 30: \'growth\', [OPERATIONS_TECH_TYPE]: \'yards\' }', fails: ['techtree'] },
  { name: 'a task\'s balance taken the wrong way round', file: R, find: 'remaining: isNumber(row.TotalBP) && isNumber(row.CompletedBP) ? row.TotalBP - row.CompletedBP : null', replace: 'remaining: isNumber(row.TotalBP) && isNumber(row.CompletedBP) ? row.CompletedBP - row.TotalBP : null', fails: ['loader'] },
  { name: 'a class link that opens Refits', file: D, find: 'classId ? { view: \'classes\', operation, from, to: classId }', replace: 'classId ? { view: \'refits\', operation, from, to: classId }', fails: ['links'] },
  { name: 'the yard key left out of the link', file: D, find: '{ view, yard, capacity:', replace: '{ view, capacity:', fails: ['links'] },
  { name: 'a yard link that opens Refits', file: P, find: 'yardId || queryId(query.colony) ? \'yards\' : \'refits\'', replace: '\'refits\'', fails: ['links'] },
  { name: 'the yard of a link not taken', file: P, find: 'this.setUnsaved(\'yardId\', yardId)', replace: 'void yardId', fails: ['links'] },
  { name: 'a colony link that keeps the stored colony', file: P, find: 'this.colonyId = queryId(query.colony)', replace: 'this.colonyId = this.colonyId', fails: ['links'] },
  { name: 'the free-slipway filter leaving out yards with no task', file: P, find: '!(idleOnly && yard.id !== linkedYardId && full(yard))', replace: '!(idleOnly && yard.tasks === 0)', fails: ['page-rows'] },
  { name: 'the yards with no task left out of the list', file: P, find: 'matches(yard) && !(idleOnly && yard.id !== linkedYardId && full(yard))', replace: 'matches(yard) && yard.tasks > 0 && !(idleOnly && yard.id !== linkedYardId && full(yard))', fails: ['page-rows'] },
  { name: 'a retool holding a slipway', file: P, find: 'const free = yard.slipways - yard.tasks', replace: 'const free = yard.slipways - yard.tasks - (yard.taskType === RETOOL_ACTIVITY ? 1 : 0)', fails: ['page-rows'] },
  { name: 'the default target 1,000 t above the capacity', file: P, find: 'const DEFAULT_GROWTH_TONS = 10000', replace: 'const DEFAULT_GROWTH_TONS = 1000', fails: ['growth'] },
  { name: 'a target of 0 accepted', file: P, find: 'Number.isFinite(number) && number > 0 ? number : null\n    },', replace: 'Number.isFinite(number) && number >= 0 ? number : null\n    },', fails: ['growth'] },
  { name: 'the last yard shown while none is picked', file: P, find: 'return pickedYard || (yardId === null && yards.length ? yards[0] : null)', replace: 'return pickedYard || (yardId === null && yards.length ? yards[yards.length - 1] : null)', fails: ['growth'] },
  { name: 'the continual row not marked approximate', file: P, find: 'idle: time.idle, approx: true })', replace: 'idle: time.idle, approx: false })', fails: ['growth'] },
  { name: 'the continual row priced to the capacity, not the target', file: P, find: 'const price = continualPrice({ yard, target, operations })', replace: 'const price = continualPrice({ yard, target: yard.capacity, operations })', fails: ['growth'] },
  { name: 'the free slipways tile counting every slipway', file: P, find: 'known.reduce((total, yard) => total + yard.slipways - yard.tasks, 0)', replace: 'known.reduce((total, yard) => total + yard.slipways, 0)', fails: ['tiles'] },
  { name: 'the operations tile a figure with no factor', file: P, find: 'value: operationsValue === null ? UNKNOWN_TEXT : this.count(operationsValue, 2)', replace: 'value: this.count(operationsValue || 1, 2)', fails: ['tiles'] },
  { name: 'Refits the default view', file: P, find: 'default: \'yards\', valid: oneOf(VIEW_OPTIONS', replace: 'default: \'refits\', valid: oneOf(VIEW_OPTIONS', fails: ['page-template'] },
  { name: 'the yard pick kept for the app, not the race', file: P, find: 'yardId: { key: \'shipyardsYard\', default: null, scope: \'race\', valid', replace: 'yardId: { key: \'shipyardsYard\', default: null, valid', fails: ['page-persist'] },
  { name: 'the yards table kept under the eligibility table\'s key', file: P, find: 'tableView(\'shipyardsYardsList\'', replace: 'tableView(\'shipyardsYardsTable\'', fails: ['page-persist'] },
  { name: 'the yard pick accepted as any number', file: P, find: 'yardId: { key: \'shipyardsYard\', default: null, scope: \'race\', valid: (value) => value === null || (Number.isInteger(value) && value > 0) },', replace: 'yardId: { key: \'shipyardsYard\', default: null, scope: \'race\', valid: (value) => true },', fails: ['page-persist'] },
  { name: 'the eligibility panel on every view', file: P, find: 'v-if="view === \'refits\' || view === \'classes\'"', replace: 'v-if="true"', fails: ['page-template'] },
  { name: 'the yard table\'s unknown not sorted last', file: P, find: ':items="inventoryRows" item-key="id" :custom-sort="sortNullLast"', replace: ':items="inventoryRows" item-key="id"', fails: ['page-template'] },
  { name: 'the Recap\'s yard link dropped', file: PR, find: '<page-link v-if="item.ShipyardID" class="ml-1" :to="linkTo.shipyards({ yard: item.ShipyardID })" :name="item.yardName" />', replace: '', fails: ['named-links'] },
  { name: 'the Recap\'s ship jobs read without their yard', file: PR, find: 'FCT_ShipyardTask.PopulationID, FCT_ShipyardTask.ShipyardID, FCT_ShipyardTask.UnitName as Name', replace: 'FCT_ShipyardTask.PopulationID, FCT_ShipyardTask.UnitName as Name', fails: ['named-links'] },
  { name: 'the Recap\'s slipway link dropped', file: PR, find: '<page-link v-if="column.key === \'slipways\'" class="ml-1" :to="linkTo.shipyards({ colony: item.PopulationID })" :name="item.colonyName" />', replace: '', fails: ['named-links'] },
  { name: 'the idle-slipway warning linking the colony', file: W, find: 'link: linkTo.shipyards({ yard: shipyard.ShipyardID }),\n          signature: signatureOf(bandOf(isKnownNumber(shipyard.Slipways)', replace: 'link: linkTo.production(shipyard.PopulationID),\n          signature: signatureOf(bandOf(isKnownNumber(shipyard.Slipways)', fails: ['named-links'] },
  { name: 'the obsolete-yard warning linking the colony', file: W, find: 'caption: shipyard.PopName || undefined,\n          link: linkTo.shipyards({ yard: shipyard.ShipyardID }),', replace: 'caption: shipyard.PopName || undefined,\n          link: shipyard.PopulationID ? linkTo.production(shipyard.PopulationID) : undefined,', fails: ['named-links'] },
  { name: 'the Tech Tree lines view linking Yards for every line', file: L, find: ':to="linkTo.shipyards({ view: techViews[line.typeId] })"', replace: ':to="linkTo.shipyards({ view: \'yards\' })"', fails: ['named-links'] },
  { name: 'the Tech Tree path view linking the wrong line', file: PV, find: ':to="linkTo.shipyards({ view: techViews[tech.typeId] })"', replace: ':to="linkTo.shipyards({ view: \'growth\' })"', fails: ['named-links'] },
  { name: 'a yard that belongs to a ship priced', file: G, find: '  if (yard.shipBased === true) {\n    missing.push(SHIP_BASED_GAP)', replace: '  if (false) {\n    missing.push(SHIP_BASED_GAP)', fails: ['price', 'save-ship-based'] },
  { name: 'the task rate left out of a task line', file: P, find: 'rate: valueOrNull(finish.rate), rateResult: finish.rate, ', replace: 'rate: null, rateResult: finish.rate, ', fails: ['page-rows'] },
  { name: 'the task rate cells lose their provenance binding', file: P, find: '<provenance-mark :result="line.rateResult" />', replace: '', fails: ['page-template'] },
  { name: 'a yard\'s ship link not carried to its row', file: P, find: '          shipBased: yard.shipBased,\n', replace: '', fails: ['page-rows'] },
  { name: 'the class picks kept for the app, not the race', file: P, find: 'fromId: { key: \'shipyardsFromClass\', default: null, scope: \'race\', valid', replace: 'fromId: { key: \'shipyardsFromClass\', default: null, valid', fails: ['page-persist'] },
  { name: 'the stored class pick never restored', file: P, find: 'toId: { key: \'shipyardsToClass\', default: null, scope: \'race\', valid: (value) => value === null || (Number.isInteger(value) && value > 0) },', replace: 'toId: { key: \'shipyardsToClass\', default: null, scope: \'race\', valid: () => false },', fails: ['page-persist'] },
  { name: 'the class pick accepted as any value', file: P, find: 'fromId: { key: \'shipyardsFromClass\', default: null, scope: \'race\', valid: (value) => value === null || (Number.isInteger(value) && value > 0) },', replace: 'fromId: { key: \'shipyardsFromClass\', default: null, scope: \'race\', valid: () => true },', fails: ['page-persist'] },
  { name: 'the classes of a link saved as the picks', file: P, find: 'this.setUnsaved(\'fromId\', given.fromId)', replace: 'this.fromId = given.fromId', fails: ['page-persist'] },
  { name: 'a link to Yards clearing the picks of the visit', file: P, find: 'if (classView) {\n        this.linkedClassIds', replace: 'if (true) {\n        this.linkedClassIds', fails: ['page-persist'] },
  { name: 'a pick the race no longer has kept', file: P, find: 'if (id && !isVariantId(id) && !this.classById[id] && !this.linkedClassIds.includes(id)) {', replace: 'if (false) {', fails: ['page-persist'] },
  { name: 'a class the link names dropped with the stale picks', file: P, find: ' && !this.linkedClassIds.includes(id)', replace: '', fails: ['page-persist'] },
  { name: 'the picks cleared when the race changes', file: P, find: '      this.dropVariant()\n      this.expanded = []', replace: '      this.dropVariant()\n      this.fromId = null\n      this.toId = null\n      this.expanded = []', fails: ['page-persist'] },
  { name: 'a light yard listing a class asking a retool', file: R, find: 'tooling = { kind: \'listed\', tooled: null', replace: 'tooling = { kind: \'unassigned\', tooled: null', fails: ['light', 'page-rows'] },
  { name: 'a light yard not told from the others', file: R, find: 'const light = yard.type === SHIPYARD_TYPE.LIGHT', replace: 'const light = false', fails: ['light'] },
  { name: 'another race\'s class listed by a light yard', file: R, find: 'flagged(hard, gaps, target.otherRace,', replace: 'void (hard, gaps, target.otherRace,', fails: ['light'] },
  { name: 'the yard rules left out of the 3.2 line', file: R, find: 'const REFIT_VERSIONS = [\'3.3.x\']', replace: 'const REFIT_VERSIONS = [\'3.0.x\']', fails: ['light', 'rules'] },
  { name: 'a task\'s count of ships read as 1', file: R, find: 'hulls: numberOf(row.NumShips),', replace: 'hulls: 1,', fails: ['loader', 'save-repeat'] },
  { name: 'a light yard offered the capacity steps', file: G, find: '...(yard.type === SHIPYARD_TYPE.LIGHT ? [] : CAPACITY_STEPS.map(', replace: '...(false ? [] : CAPACITY_STEPS.map(', fails: ['light', 'save-light'] },
  { name: 'a light yard priced for growing its capacity', file: G, find: 'else if (capacityGrowth && !growsInCapacity(yard.type)) {', replace: 'else if (false) {', fails: ['light', 'save-light'] },
  { name: 'a light yard left out of the price rules', file: G, find: '(isFullCapacityYard(type) ? 1 :', replace: '(type === SHIPYARD_TYPE.NAVAL ? 1 :', fails: ['light', 'save-light'] },
  { name: 'a task dated to its current ship alone', file: G, find: 'hulls: task.hulls }, paused: task.paused })', replace: 'hulls: 1 }, paused: task.paused })', fails: ['time', 'page-rows', 'save-repeat'] },
  { name: 'a task of several ships dated to the first alone', file: PD, find: 'later > 0 ? later * Math.abs(task.totalBP) : 0', replace: '0', fails: ['time', 'page-rows', 'save-repeat'] },
  { name: 'a later ship counted at the balance, not the whole cost', file: PD, find: 'later * Math.abs(task.totalBP)', replace: 'later * Math.abs(task.remaining)', fails: ['time', 'page-rows', 'save-repeat'] },
  { name: 'a light yard\'s modification rate at a tenth of a naval yard\'s', file: PD, find: 'isFullCapacityYard(shipyard.SYType) ? 1 : 0.1', replace: 'shipyard.SYType === 1 ? 1 : 0.1', fails: ['light', 'save-light'] },
  { name: 'a task with no count of ships dated as a single ship', file: PD, find: '} else if (!isNumber(task.hulls)) {', replace: '} else if (false) {', fails: ['time'] },
  { name: 'a light yard not counted a full-capacity yard', file: T, find: 'export const isFullCapacityYard = (type) => type === SHIPYARD_TYPE.NAVAL || type === SHIPYARD_TYPE.LIGHT', replace: 'export const isFullCapacityYard = (type) => type === SHIPYARD_TYPE.NAVAL', fails: ['light', 'save-light'] },
  { name: 'a light yard offered capacity growth', file: T, find: 'export const growsInCapacity = (type) => type !== SHIPYARD_TYPE.LIGHT', replace: 'export const growsInCapacity = () => true', fails: ['light', 'growth'] },
  { name: 'the light yard type numbered as another', file: T, find: 'LIGHT: 4', replace: 'LIGHT: 5', fails: ['light', 'save-light'] },
  { name: 'a continual row for a yard whose capacity cannot grow', file: P, find: 'if (target !== null && growsInCapacity(yard.type)) {', replace: 'if (target !== null) {', fails: ['growth'] },
  { name: 'the continual target left open for a light yard', file: P, find: 'return this.growthYard !== null && !growsInCapacity(this.growthYard.type)', replace: 'return false', fails: ['growth'] },
  { name: 'a repeating task\'s count of ships left off its line', file: P, find: 'hullsText: repeats ?', replace: 'hullsText: false ?', fails: ['page-rows'] },
  { name: 'the light yards left out of the type tile', file: P, find: 'this.count(typed(SHIPYARD_TYPE.LIGHT))', replace: 'this.count(0)', fails: ['tiles'] },
  { name: 'the retool of a class a light yard lists left unread', file: P, find: "} else if (tooling.kind === 'listed') {", replace: '} else if (false) {', fails: ['page-rows'] },
  { name: 'the count of ships left off a repeating job', file: PR, find: 'ship.Hulls > 1 ?', replace: 'false ?', fails: ['rendered-repeat'] },
  { name: 'the mineral projection of a task of several ships taken for each ship', file: CM, find: '/ FCT_ShipyardTask.TotalBP end as $' + '{name}', replace: '/ FCT_ShipyardTask.TotalBP * FCT_ShipyardTask.NumShips end as $' + '{name}', fails: ['save-repeat'] },
]

const MUTANTS = MUTATIONS.map((mutation, index) => ({ id: `mutant:${index}`, ...mutation }))

// ---------- the parts: each mutant and the checks of the real sources run in a process of their own ----------

const sourcesOf = (mutant) => {
  const sources = Object.fromEntries(Object.entries(FILES).map(([key, file]) => [key, fs.readFileSync(file, 'utf8')]))

  if (mutant) {
    sources[mutant.file] = patched(FILES[mutant.file], sources[mutant.file], mutant.find, mutant.replace)
  }

  return sources
}

const contextOf = async (sources) => {
  const real = sourcesOf(null)
  const changed = (key) => sources[key] !== real[key]
  const utilityNames = { G: 'shipyard-growth', R: 'refits', D: 'deep-links', PD: 'production', T: 'shipyard-types', CM: 'colony-minerals' }
  const planted = Object.fromEntries(Object.entries(utilityNames).filter(([key]) => changed(key)).map(([key, name]) => [name, sources[key]]))
  const pagePlanted = Object.fromEntries(Object.entries(planted).map(([name, text]) => [`utilities/${name}`, text]))
  const loaded = await loadUtilities(NAMES, { stubs: STUBS, sources: planted })
  const pageSources = { 'pages/shipyards': sources.P, ...pagePlanted }
  const pageOptions = await loadPage('pages/shipyards', { stubs: STUBS, modules: { 'mixins/production-modifiers': MIXIN_STUB }, sources: pageSources })
  // Vue calls beforeDestroy even without a DOM mount. Keep the listener targets local to this page instance's module.
  const persistedOptions = await loadPage('pages/shipyards', { stubs: STUBS, modules: { 'mixins/production-modifiers': MIXIN_STUB, 'mixins/persisted-view': PERSISTED_VIEW_SOURCE }, sources: pageSources, mutate: (script) => `const window = new EventTarget()\nconst document = new EventTarget()\n${script}` })

  return { m: { g: loaded['shipyard-growth'], refits: loaded.refits, production: loaded.production, provenance: loaded.provenance, deepLinks: loaded['deep-links'], minerals: loaded['colony-minerals'] }, pageOptions, persistedOptions, pageText: sources.P, sourceText: sources }
}

const keyOf = (name) => name.slice(0, name.indexOf(':'))

const runStatements = async (statements, keys = null) => {
  const results = []

  for (const [name, test] of statements) {
    if (keys && !keys.includes(keyOf(name))) {
      continue
    }

    let result
    let valueFailure = false

    try {
      result = await test()
    } catch (error) {
      result = `threw ${error.message}`
      valueFailure = kindOf(error) === 'assertion' && !isSubjectThrow(error)
    }

    results.push([name, result, valueFailure])
  }

  return results
}

const statementsOf = async (ctx, withSaves, keys = null) => {
  const statements = [...pure(ctx), ...loader(ctx), ...page(ctx), ...links(ctx)]
  const opened = []
  const skipped = []

  if (withSaves) {
    const reads = []

    for (const file of SAVES) {
      const wanted = keys === null || keys.some((key) => key.startsWith('save-'))
      const read = wanted ? await saveStatements(ctx, file) : { skipped: false, statements: [] }

      if (read.skipped) {
        skipped.push(file)
      } else {
        statements.push(...read.statements)
        reads.push(read)

        if (read.close) {
          opened.push(read)
        }
      }
    }

    if (reads.length === SAVES.length && reads.every((read) => read.activities)) {
      statements.push(...totalStatements(reads))
    }
  }

  return { statements, opened, skipped }
}

const checkHead = async () => {
  const ctx = await contextOf(sourcesOf(null))
  const { statements, opened, skipped } = await statementsOf(ctx, true)

  console.log('\nShipyard growth: the prices and times on yards worked by hand, the loaders, the Yards and Growth views, the named links and the saves')

  for (const file of skipped) {
    console.log(`SKIP  ${file} is not there`)
  }

  for (const reason of new Set(NO_CASE.values())) {
    console.log(`SKIP  ${[...NO_CASE].filter(([, text]) => text === reason).map(([key]) => key).sort().join(', ')}: needs tier b: ${reason}`)
  }

  for (const [name, result] of await runStatements(statements)) {
    check(name, result)
  }

  opened.forEach((read) => read.close())
}

const checkMutant = async (mutant) => {
  const began = Date.now()
  let sources

  try {
    sources = sourcesOf(mutant)
  } catch (error) {
    check(`mutation caught: ${mutant.name}`, `invalid mutant: ${error.message}`)

    return
  }

  let ctx

  try {
    ctx = await contextOf(sources)
  } catch (error) {
    check(`mutation caught: ${mutant.name}`, `does not load: ${error.message}`)

    return
  }

  const { statements, opened, skipped } = await statementsOf(ctx, mutant.fails.some((key) => key.startsWith('save-')), mutant.fails)
  const required = mutant.fails.filter((key) => !NO_CASE.has(key))
  const absent = required.filter((key) => !statements.some(([name]) => keyOf(name) === key))
  const results = await runStatements(statements, required)
  const missed = required.filter((key) => !results.some(([name, result, valueFailure]) => keyOf(name) === key && result !== true && valueFailure))

  opened.forEach((read) => read.close())
  check(`mutation caught: ${mutant.name}`, skipped.length ? `required fixture absent: ${skipped.join(', ')}` : absent.length ? `no check has the key ${absent.join(', ')}` : missed.length ? `these checks did not fail: ${missed.join(', ')}` : true, `${results.filter(([, result]) => result !== true).length} of the checks it names fail, ${((Date.now() - began) / 1000).toFixed(1)} s`)
}

const parseArguments = (argv) => {
  const options = { part: null, mutations: true }

  for (let index = 0; index < argv.length; index++) {
    if (argv[index] === '--part') {
      options.part = argv[++index]
    } else if (argv[index] === '--no-mutations') {
      options.mutations = false
    } else {
      console.error(`Unknown argument: ${argv[index]}`)
      process.exit(2)
    }
  }

  return options
}

const run = async () => {
  const options = parseArguments(process.argv.slice(2))

  if (options.part !== null) {
    const mutant = MUTANTS.find(({ id }) => id === options.part)

    try {
      if (options.part === 'head') {
        await checkHead()
      } else if (options.part === 'browser') {
        for (const fault of MUTANTS.filter(browserFault)) {
          await checkMutant(fault)
        }
      } else if (mutant) {
        await checkMutant(mutant)
      } else {
        throw new Error(`No part is named ${options.part}`)
      }
    } finally {
      await closeBrowser()
    }

    endSection(checks, failures)
  }

  const wanted = options.mutations ? MUTANTS : []
  const browserFaults = wanted.filter(browserFault)
  const sections = await runSections(__filename, [{ args: ['--part', 'head'], weight: 30 }, ...(browserFaults.length ? [{ args: ['--part', 'browser'], weight: 90 }] : []), ...wanted.filter((fault) => !browserFault(fault)).map(({ id }) => ({ args: ['--part', id], weight: 3 }))])
  let at = 0

  const printed = () => {
    const counts = printSection(sections[at++])

    checks += counts.checks
    failures += counts.failures
  }

  printed()

  if (wanted.length) {
    console.log('\nMutations: each must fail the checks it names')
    sections.slice(1).forEach(printed)
  }

  console.log(`\n${checks - failures} of ${checks} checks passed`)
  process.exit(failures ? 1 : 0)
}

run().catch((error) => {
  console.error(error)
  process.exit(2)
})
