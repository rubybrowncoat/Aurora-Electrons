/*
  Checks custom pages (src/renderer/pages/custom.vue): the `customPages` record and the hosting of its sections (src/renderer/utilities/sections.js), the store (store/sections.js), the hosting of source pages (components/page/section-registry.js, PageSection.vue, mixins/deep-link.js, mixins/load-state.js, mixins/persisted-view.js) and the layout (components/page/SectionLayout.vue).

  bun scripts/check-custom-pages.js [--no-mutations] [--only=<check id prefixes, comma-separated>] [--fault=<fault name prefix>]

  - record, mounts (the module, against hand-worked records): a stored record is made whole (a page without an id or a name, a repeated id or key, a width or layout that does not exist), a removed key is kept for its placeholder; each distinct source page and focus is mounted once, the view a section is drawn under wins over the entry's focus, and a removed key or a page that cannot be hosted mounts nothing.
  - create (Finances, through the Sections drawer as a player adds a section): the add button makes a new custom page holding the section, opens it, and lists it under its category.
  - same-figures, shared-mount, removed (the fixture custom pages of scripts/lib/custom-page-fixture.js over a copy of the fixture save, scripts/lib/page-server.js): each hosted section shows the same text as on its own page, Finances is mounted once for its three sections, and a key that no longer exists shows its stored title as removed.
  - source-lines: the line naming each section's page shows only while the page is edited, linking to the page with the entry's focus.
  - route-filing, deep-link-isolation, pinned-view: the hosted pages' reads are filed under their own routes and none under /custom, the custom page's route keeps its page id while Colony Outlook and Mineral Breakdown (pages with a focus in their route) are hosted, and the pinned maintenance view of Fuel & Maintenance is shown without changing the page's stored view.
  - widths, layout, narrow: at 1920 px a cell takes its width's share of the row and the columns page packs its halves into two columns; at 1000 px every cell takes the whole row.
  - edit (the editor of the custom page, controls checked for their enabled state before a click): moving the first section down and setting a width are stored.
  - fold-removed: a section folded by hand, removed from the page and added again, is open as its entry says, and no fold of it is kept.
  - reload, race-switch: the custom page keeps its category, layout and sections across a reload, and across a switch to another race and back.
  - reads: opening the rows fixture makes no more database calls than opening its three source pages one by one.
  Each planted fault must fail a check named for it by a wrong value. Prints `N of N checks passed`; any failed check sets exit code 1.
*/
const fs = require('fs')
const path = require('path')
const { assert, kindOf, isSubjectThrow } = require('./lib/fault-credit')
const { loadModules } = require('./lib/page-loader')
const { mutating } = require('./lib/no-mutations')
const { patched } = require('./lib/mutant-source')
const { FIXTURE } = require('./lib/fixtures')
const { CUSTOM_PAGES } = require('./lib/custom-page-fixture')

const root = path.resolve(__dirname, '..')
const FILES = {
  sections: 'src/renderer/utilities/sections.js',
  store: 'src/renderer/store/sections.js',
  custom: 'src/renderer/pages/custom.vue',
  deepLink: 'src/renderer/mixins/deep-link.js',
  loadState: 'src/renderer/mixins/load-state.js',
  persisted: 'src/renderer/mixins/persisted-view.js',
  layout: 'src/renderer/components/page/SectionLayout.vue',
  registry: 'src/renderer/components/page/section-registry.js',
  dialog: 'src/renderer/components/page/CustomPageDialog.vue',
  outlet: 'src/renderer/components/page/section-outlet.js',
  log: 'src/renderer/pages/log.vue',
}
const read = (file) => fs.readFileSync(path.join(root, file), 'utf8').replace(/\r\n/g, '\n')
const ORIGINALS = Object.fromEntries(Object.entries(FILES).map(([name, file]) => [name, read(file)]))
const args = process.argv.slice(2)
const option = (name) => (args.find((arg) => arg.startsWith(`--${name}=`)) || '').split('=')[1] || null

const ROWS = '/custom?page=smoke-rows'
const COLUMNS = '/custom?page=smoke-columns'
// The sections whose text does not depend on the width they are drawn at, compared with their own page's.
const COMPARED = { 'finances.sources': '/finances', 'logistics.maintenance-locations': '/logistics?view=maintenance', 'colony-outlook.colonies': '/colony-outlook', 'minerals.by-mineral': '/minerals' }

const modulesOf = async (texts) => {
  const loaded = await loadModules(['utilities/sections'], { sources: { 'utilities/sections': texts.sections } })

  return { sections: loaded['utilities/sections'] }
}

const UNIT = [
  {
    id: 'record',
    name: 'record: a stored record is made whole, and a removed key is kept for its placeholder',
    run: async ({ sections }) => {
      const stored = { version: 1, pages: [{ id: 'one', name: ' Mine ', category: 'economy', layout: 'masonry', entries: [{ key: 'finances.sources', width: '1/3', startsFolded: true, title: 'Sources', pins: { b: 2, a: 'x', c: null } }, { key: 'finances.sources', width: 'full' }, { key: 'finances.gone', width: '3/4' }, { key: 'constructor.x', width: 'full' }, { key: 'nowhere.y', width: 'full' }, { width: '1/2' }] }, { id: 'one', name: 'Again', category: 'economy', layout: 'flex', entries: [] }, { id: 'Bad Id', name: 'Bad', category: 'economy', layout: 'flex', entries: [] }, { id: 'two', name: '', category: 'economy', layout: 'flex', entries: [] }, { id: 'three', name: 'Three', category: 'nowhere', layout: 'grid' }] }
      assert.deepEqual(sections.customRecordIn(stored), { version: 1, pages: [{ id: 'one', name: 'Mine', category: 'economy', layout: 'masonry', entries: [{ key: 'finances.sources', width: '1/3', startsFolded: true, title: 'Sources', pins: { a: 'x', b: '2' } }, { key: 'finances.gone', width: 'full', startsFolded: false, title: 'finances.gone' }] }, { id: 'three', name: 'Three', category: 'command', layout: 'flex', entries: [] }] }, 'the record made whole')
      assert.deepEqual(sections.customRecordIn({ version: 2, pages: [{ id: 'one', name: 'One', entries: [] }] }).pages, [], 'a record of another version')
    },
  },
  {
    id: 'mounts',
    name: 'mounts: one mount per source page and focus, the section\'s view wins, a removed key mounts nothing',
    run: async ({ sections }) => {
      const page = { id: 'p', name: 'P', category: 'economy', layout: 'flex', entries: [{ key: 'finances.sources', width: 'full' }, { key: 'logistics.maintenance-locations', width: '1/2', pins: { view: 'fuel' } }, { key: 'finances.treasury', width: '1/2' }, { key: 'logistics.fuel-balance', width: '1/2' }, { key: 'minerals.by-mineral', width: '1/3', pins: { mineral: '3' } }, { key: 'minerals.bodies', width: '1/3' }, { key: 'settings.display', width: 'full' }, { key: 'finances.gone', width: 'full' }] }
      assert.deepEqual(sections.mountsOf(page).map(({ page: name, route, pins, views, keys }) => ({ name, route, pins, views, keys })), [
        { name: 'finances', route: '/finances', pins: {}, views: {}, keys: ['finances.sources', 'finances.treasury'] },
        { name: 'logistics', route: '/logistics', pins: { view: 'maintenance' }, views: { view: 'maintenance' }, keys: ['logistics.maintenance-locations'] },
        { name: 'logistics', route: '/logistics', pins: { view: 'fuel' }, views: { view: 'fuel' }, keys: ['logistics.fuel-balance'] },
        { name: 'minerals', route: '/minerals', pins: { mineral: '3' }, views: {}, keys: ['minerals.by-mineral'] },
        { name: 'minerals', route: '/minerals', pins: {}, views: {}, keys: ['minerals.bodies'] },
      ], 'the mounts')
      assert.deepEqual(sections.cellsOf(page).filter((cell) => !cell.mount).map((cell) => cell.key), ['settings.display', 'finances.gone'], 'the cells mounted by nothing')
      assert.deepEqual(sections.customRoutes(page), ['/finances', '/logistics', '/minerals'], 'the routes read')
    },
  },
]

// The browser part: one page server over a copy of the fixture save, one Chromium.
let ENV = null
const IDS = { game: FIXTURE.gameName, race: FIXTURE.raceName, GameID: FIXTURE.gameId, RaceID: FIXTURE.raceId }
const OTHER_RACE = { RaceID: 789, NPR: 1, SpecialNPRID: 0 }
const OWN_RACE = { RaceID: FIXTURE.raceId, NPR: 0, SpecialNPRID: 0 }

const setUp = async () => {
  const { startPageServer } = require('./lib/page-server')
  const folder = fs.mkdtempSync(path.join(require('os').tmpdir(), 'ae-custom-pages-'))
  const file = path.join(folder, 'save.db')

  fs.copyFileSync(path.join(root, FIXTURE.file), file)

  const server = await startPageServer({ save: file })
  const chrome = await require('playwright').chromium.launch()

  await server.warm(chrome, { routes: ['/finances', '/logistics', '/colony-outlook', '/minerals', '/production', ROWS] })
  ENV = { server, chrome, folder }
}

const tearDown = async () => {
  if (!ENV) return
  await ENV.chrome.close().catch(() => {})
  await ENV.server.stop().catch(() => {})
  fs.rmSync(ENV.folder, { recursive: true, force: true })
}

const squash = (text) => (text === null ? null : text.replace(/\s+/g, ' ').trim())

// In the page: the text of a drawn section, null when none is drawn.
// In the page: for each drawn cell, the route of the host its outlet provides to the components inside the section, null for none.
const OUTLET_HOSTS = () => Object.fromEntries([...document.querySelectorAll('[data-custom-grid] [data-cell]')].map((cell) => {
  const panel = cell.querySelector(`[data-section="${cell.dataset.cell}"]`)
  let vm = panel && panel.__vue__

  while (vm && vm.$options.name !== 'SectionOutlet') vm = vm.$parent

  return [cell.dataset.cell, vm && vm._provided.sectionHost ? vm._provided.sectionHost.route : null]
}).filter(([, route]) => route !== undefined))

const SECTION_TEXT = (key) => {
  const panel = document.querySelector(`.v-main [data-section="${key}"]`)

  return panel && panel.getClientRects().length ? panel.innerText : null
}

// In the page: what the custom page shows and holds.
const CUSTOM_STATE = () => {
  const { $store, $route } = window.$app
  const grid = document.querySelector('[data-custom-grid]')
  const width = grid ? grid.getBoundingClientRect().width : 0
  const cells = grid ? [...grid.querySelectorAll('[data-cell]')].map((cell) => ({ key: cell.dataset.cell, share: Math.round((cell.getBoundingClientRect().width / width) * 100) / 100, left: Math.round(cell.getBoundingClientRect().left), top: Math.round(cell.getBoundingClientRect().top), state: (cell.querySelector('[data-custom-cell-state]') || { dataset: {} }).dataset.customCellState || null, title: (cell.querySelector('[data-custom-title]') || { dataset: {} }).dataset.customTitle || null, drawn: Boolean(cell.querySelector(`[data-section="${cell.dataset.cell}"]`)), folded: Boolean(cell.querySelector(`[data-section="${cell.dataset.cell}"][data-folded]`)) })) : []
  // Each mount's root element belongs to the hosted page and to the HostedPage around it, whichever Vue last marked it with.
  const mounts = [...document.querySelectorAll('[data-custom-mounts] > *')].map((element) => {
    const vm = element.__vue__
    const hosted = vm && (vm.host ? vm : vm.$parent)

    return hosted && hosted.host ? hosted.host.route : null
  })
  const flyout = window.$app.$children[0].railSections.map((section) => ({ id: section.id, pages: section.pages.filter((page) => page.route.startsWith('/custom')).map((page) => page.route) })).filter((section) => section.pages.length)

  return { route: $route.fullPath, session: Object.keys($store.state.sections.session).sort(), cells, mounts, columns: grid ? grid.querySelectorAll('.section-grid__column').length : 0, inputs: Object.keys($store.state.freshness.inputs).sort(), record: JSON.parse(JSON.stringify($store.getters.config.get('customPages') || null)), logisticsView: $store.getters.config.get('logisticsView') === undefined ? null : $store.getters.config.get('logisticsView'), listed: flyout }
}

const quiet = (page) => page.waitForTimeout(400)

// Clicks a control and says whether it could: a disabled or missing control is not clicked (the oracles then read what it left undone), so a fault that disables or drops one never ends the run on a click's timeout.
const press = async (page, selector) => {
  const target = page.locator(selector).first()
  const shown = await target.waitFor({ timeout: 30000 }).then(() => true, () => false)

  if (!shown || await target.isDisabled()) return false

  await target.click()
  await quiet(page)

  return true
}

const observe = async (texts, parts) => {
  const { openRoute, LIMIT } = require('./lib/app-page')
  const { settled } = require('./lib/browser-observe')
  const pageLoading = require('./page-loading')
  const replaced = Object.keys(FILES).filter((name) => texts[name] !== ORIGINALS[name])

  replaced.forEach((name) => ENV.server.replace(FILES[name], texts[name]))

  const seen = { errors: [] }
  const context = await ENV.chrome.newContext({ viewport: { width: 1920, height: 1080 } })

  try {
    const open = async (route, within = context) => {
      const { page } = await openRoute(within, ENV.server.url, { ...IDS, route })

      page.on('pageerror', (error) => seen.errors.push(error.message))
      await quiet(page)

      return page
    }
    const go = async (page, route) => {
      await page.evaluate((target) => window.$app.$router.push(target, () => {}, () => {}), route)
      await page.waitForFunction(pageLoading.arrived, route, { timeout: LIMIT })
      await settled(page, { limit: LIMIT, loading: pageLoading })
      await page.waitForTimeout(1500)
    }
    const plant = (page) => page.evaluate((record) => {
      window.$app.$store.getters.config.set('customPages', record)

      return window.$app.$store.dispatch('sections/load')
    }, CUSTOM_PAGES)

    if (parts.includes('hosted')) {
      const page = await open('/about')

      seen.own = {}

      for (const [key, route] of Object.entries(COMPARED)) {
        await go(page, route)
        seen.own[key] = squash(await page.evaluate(SECTION_TEXT, key))
      }

      seen.logisticsViewBefore = await page.evaluate(() => window.$app.$store.getters.config.get('logisticsView') === undefined ? null : window.$app.$store.getters.config.get('logisticsView'))
      await go(page, '/finances')
      await plant(page)
      await go(page, ROWS)
      seen.rows = await page.evaluate(CUSTOM_STATE)
      seen.hostedText = {}

      for (const key of Object.keys(COMPARED).filter((one) => !one.startsWith('minerals'))) seen.hostedText[key] = squash(await page.evaluate(SECTION_TEXT, key))

      await page.waitForTimeout(2000)
      seen.rowsLater = await page.evaluate(() => window.$app.$route.fullPath)
      // The source lines: none while the page is viewed, one per drawn section while it is edited.
      seen.sourcesViewed = await page.evaluate(() => [...document.querySelectorAll('[data-custom-grid] [data-custom-source]')].map((link) => ({ page: link.dataset.customSource, href: decodeURIComponent(link.getAttribute('href') || '') })))
      seen.editOpened = await press(page, '[data-custom-edit]')
      seen.outletHosts = await page.evaluate(OUTLET_HOSTS)
      // A control of the hosted page sets the pinned view: shown there, never stored.
      seen.pinnedSet = await page.evaluate(async () => {
        const hosted = [...document.querySelectorAll('[data-custom-mounts] > *')].map((element) => (element.__vue__.host ? element.__vue__ : element.__vue__.$parent)).find((vm) => vm.host.route === '/logistics')
        const vm = hosted.host.state.vm

        vm.view = 'reserves'
        await new Promise((resolve) => setTimeout(resolve, 300))

        const stored = window.$app.$store.getters.config.get('logisticsView')

        vm.view = 'maintenance'

        return stored === undefined ? null : stored
      })
      seen.sourcesEdited = await page.evaluate(() => [...document.querySelectorAll('[data-custom-grid] [data-custom-source]')].map((link) => ({ page: link.dataset.customSource, href: decodeURIComponent(link.getAttribute('href') || '') })))
      await go(page, COLUMNS)
      seen.columns = await page.evaluate(CUSTOM_STATE)
      seen.hostedText['minerals.by-mineral'] = squash(await page.evaluate(SECTION_TEXT, 'minerals.by-mineral'))
      // The checklist folds itself: on the custom page it opens as the entry says, and a fold by hand there is the custom page's own.
      await page.waitForSelector('[data-section="log.checklist"] [data-diagnostic-toggle]', { timeout: LIMIT })
      seen.checklistOpen = await page.evaluate(() => document.querySelector('[data-section="log.checklist"] [data-diagnostic-toggle]').getAttribute('aria-expanded'))
      await page.click('[data-section="log.checklist"] [data-diagnostic-toggle]')
      await quiet(page)
      seen.checklistAfter = await page.evaluate(CUSTOM_STATE)
      await page.setViewportSize({ width: 1000, height: 900 })
      await quiet(page)
      seen.narrow = await page.evaluate(CUSTOM_STATE)
      await page.close()
    }

    if (parts.includes('create')) {
      // A window of its own, which holds no custom page yet.
      const fresh = await ENV.chrome.newContext({ viewport: { width: 1920, height: 1080 } })
      let page = await open('/finances', fresh)

      await page.click('[data-sections-button]')
      await page.waitForSelector('[data-sections-drawer].v-navigation-drawer--open')
      seen.addEnabled = await press(page, '[data-section-row="finances.treasury"] [data-section-add]')
      if (seen.addEnabled) {
        // Vuetify puts a field's attributes on its input.
        await page.waitForSelector('input[data-custom-name]')
        await page.fill('input[data-custom-name]', 'Treasury watch')
        seen.addConfirmed = await press(page, '[data-custom-add]')
      }
      await page.waitForFunction(() => window.$app.$route.path === '/custom', null, { timeout: 30000 }).catch(() => {})
      await settled(page, { limit: LIMIT, loading: pageLoading })
      await page.waitForTimeout(1500)
      seen.created = await page.evaluate(CUSTOM_STATE)
      seen.createdDrawn = Boolean(await page.evaluate(SECTION_TEXT, 'finances.treasury'))

      // The editor: the first section moved down past a second one added from the editor, and its width set.
      const editing = await press(page, '[data-custom-edit]')

      seen.editUpFirst = editing ? await page.locator('[data-custom-row] [data-custom-row-up]').first().isDisabled() : null
      if (editing) {
        await page.click('input[data-custom-add-section]')
        await page.keyboard.type('Income and spending by source')
        await page.waitForSelector('.v-autocomplete__content .v-list-item')
        await page.click('.v-autocomplete__content .v-list-item')
        await quiet(page)
        seen.editMoved = await press(page, '[data-custom-row="finances.treasury"] [data-custom-row-down]')
        await page.click('[data-custom-row="finances.treasury"] .custom-editor__width .v-select__slot')
        // The fourth width offered, as CUSTOM_WIDTH_CHOICES lists them: 1/3.
        await page.locator('.v-menu__content:visible .v-list-item').nth(3).click()
        await quiet(page)
        // A fold by hand, then "starts folded" on and off: each change of the choice drops the fold by hand.
        await page.click('[data-cell="finances.treasury"] [data-section-fold]')
        await quiet(page)
        seen.handFolded = await page.evaluate(CUSTOM_STATE)
        await press(page, '[data-custom-row="finances.treasury"] [data-custom-row-folded]')
        await press(page, '[data-custom-row="finances.treasury"] [data-custom-row-folded]')
        seen.choiceCleared = await page.evaluate(CUSTOM_STATE)
        // A section folded by hand, removed and added again comes back as its entry says (open), then the order is put back.
        await page.click('[data-cell="finances.sources"] [data-section-fold]')
        await quiet(page)
        seen.sourcesFolded = await page.evaluate(CUSTOM_STATE)
        await press(page, '[data-custom-row="finances.sources"] [data-custom-row-remove]')
        await page.click('input[data-custom-add-section]')
        await page.keyboard.type('Income and spending by source')
        await page.waitForSelector('.v-autocomplete__content .v-list-item')
        await page.click('.v-autocomplete__content .v-list-item')
        await quiet(page)
        seen.sourcesBack = await page.evaluate(CUSTOM_STATE)
        await press(page, '[data-custom-row="finances.treasury"] [data-custom-row-down]')
      }

      seen.edited = await page.evaluate(CUSTOM_STATE)
      await page.close()

      page = await open('/finances', fresh)
      const id = seen.created.record && seen.created.record.pages.length ? seen.created.record.pages[seen.created.record.pages.length - 1].id : 'missing'

      await go(page, `/custom?page=${id}`)
      seen.reloaded = await page.evaluate(CUSTOM_STATE)
      await page.evaluate((race) => window.$app.$store.commit('setRace', race), OTHER_RACE)
      await page.waitForTimeout(3000)
      await settled(page, { limit: LIMIT, loading: pageLoading })
      seen.otherRace = await page.evaluate(CUSTOM_STATE)
      await page.evaluate((race) => window.$app.$store.commit('setRace', race), OWN_RACE)
      await page.waitForTimeout(3000)
      await settled(page, { limit: LIMIT, loading: pageLoading })
      seen.back = await page.evaluate(CUSTOM_STATE)
      seen.backDrawn = Boolean(await page.evaluate(SECTION_TEXT, 'finances.treasury'))
      await page.close()
      await fresh.close()
    }

    if (parts.includes('reads')) {
      // Each opening in a window of its own, so no read is answered from what an earlier page read.
      const calls = async (route, planted) => {
        const own = await ENV.chrome.newContext({ viewport: { width: 1920, height: 1080 } })

        try {
          const { page } = await openRoute(own, ENV.server.url, { ...IDS, route: '/about' })
          let count = 0

          page.on('request', (request) => { if (request.url().includes('/__aurora-db/') && !request.url().endsWith('/stat')) count += 1 })
          if (planted) await plant(page)
          await go(page, route)

          return count
        } finally {
          await own.close().catch(() => {})
        }
      }

      seen.reads = { custom: await calls(ROWS, true), sources: [await calls('/finances'), await calls('/logistics?view=maintenance'), await calls('/colony-outlook')] }
    }
  } finally {
    await context.close().catch(() => {})
    replaced.forEach((name) => ENV.server.replace(FILES[name], null))
  }

  return seen
}

const PAGE = [
  {
    id: 'same-figures',
    part: 'hosted',
    name: 'same-figures: each hosted section shows the text it shows on its own page',
    run: async (_modules, seen) => {
      const wrong = Object.keys(COMPARED).filter((key) => !seen.own[key] || seen.own[key] !== seen.hostedText[key]).map((key) => `${key}: own ${String(seen.own[key]).slice(0, 80)} | hosted ${String(seen.hostedText[key]).slice(0, 80)}`)

      assert.deepEqual(wrong, [], 'sections whose hosted text differs')
    },
  },
  {
    id: 'shared-mount',
    part: 'hosted',
    name: 'shared-mount: each source page and focus is mounted once, Finances once for its three sections',
    run: async (_modules, seen) => {
      assert.deepEqual(seen.rows.mounts, ['/finances', '/logistics', '/colony-outlook'], 'the rows fixture\'s mounts')
    },
  },
  {
    id: 'removed',
    part: 'hosted',
    name: 'removed: a key that no longer exists shows its stored title as removed',
    run: async (_modules, seen) => {
      const cell = seen.rows.cells.find((one) => one.key === 'finances.retired-panel')

      assert.deepEqual([cell && cell.state, cell && cell.title], ['removed', 'A section since removed'], 'the removed key\'s cell and its stored title')
      assert.deepEqual(seen.rows.cells.filter((one) => one.key !== 'finances.retired-panel').map((one) => one.state), [null, null, null, null], 'the other cells draw their sections')
    },
  },
  {
    id: 'source-lines',
    part: 'hosted',
    name: 'source-lines: the line naming each section\'s page is drawn only while the page is edited, and opens the page with the entry\'s focus',
    run: async (_modules, seen) => {
      assert.deepEqual([seen.sourcesViewed, seen.editOpened], [[], true], 'the lines while viewed, and the edit control')
      assert.deepEqual(seen.sourcesEdited, [{ page: 'finances', href: '#/finances' }, { page: 'finances', href: '#/finances' }, { page: 'logistics', href: '#/logistics?view=maintenance' }, { page: 'colony-outlook', href: '#/colony-outlook' }], 'the lines while edited')
    },
  },
  {
    id: 'outlet-host',
    part: 'hosted',
    name: 'outlet-host: each drawn section passes its page\'s host on to the components inside it',
    run: async (_modules, seen) => {
      assert.deepEqual(seen.outletHosts, { 'finances.sources': '/finances', 'finances.treasury': '/finances', 'logistics.maintenance-locations': '/logistics', 'colony-outlook.colonies': '/colony-outlook', 'finances.retired-panel': null }, 'the host route each outlet provides')
    },
  },
  {
    id: 'own-fold',
    part: 'hosted',
    name: 'own-fold: a section that folds itself opens as its entry says on the custom page, and its fold by hand there is the custom page\'s own',
    run: async (_modules, seen) => {
      assert.deepEqual([seen.checklistOpen, seen.checklistAfter.session.filter((key) => key.endsWith('log.checklist'))], ['false', ['smoke-columns/log.checklist']], 'the checklist as opened, and the fold kept after a click')
    },
  },
  {
    id: 'route-filing',
    part: 'hosted',
    name: 'route-filing: the hosted pages\' reads are filed under their own routes, none under /custom',
    run: async (_modules, seen) => {
      assert.deepEqual(seen.rows.inputs.filter((route) => ['/finances', '/logistics', '/colony-outlook', '/custom'].includes(route)), ['/colony-outlook', '/finances', '/logistics'], 'the routes the freshness store holds inputs for')
    },
  },
  {
    id: 'deep-link-isolation',
    part: 'hosted',
    name: 'deep-link-isolation: hosting pages with a focus in their route leaves the custom page\'s route as it is',
    run: async (_modules, seen) => {
      assert.deepEqual([seen.rows.route, seen.rowsLater, seen.columns.route], [ROWS, ROWS, COLUMNS], 'the route once loaded, later, and on the columns page')
    },
  },
  {
    id: 'pinned-view',
    part: 'hosted',
    name: 'pinned-view: the pinned maintenance view draws its section and leaves the page\'s stored view alone',
    run: async (_modules, seen) => {
      const cell = seen.rows.cells.find((one) => one.key === 'logistics.maintenance-locations')

      assert.deepEqual([cell && cell.state, seen.pinnedSet, seen.columns.logisticsView], [null, seen.logisticsViewBefore, seen.logisticsViewBefore], 'the section drawn, the stored view after a control set the pinned field, and after hosting')
    },
  },
  {
    id: 'widths',
    part: 'hosted',
    name: 'widths: at 1920 px each cell takes its width\'s share of the row, gaps aside',
    run: async (_modules, seen) => {
      const shares = Object.fromEntries(seen.rows.cells.map((one) => [one.key, one.share]))
      const near = (value, share) => Math.abs(value - share) <= 0.03

      assert.deepEqual([near(shares['finances.sources'], 0.5), near(shares['finances.treasury'], 0.5), near(shares['logistics.maintenance-locations'], 2 / 3), near(shares['colony-outlook.colonies'], 1 / 3), near(shares['finances.retired-panel'], 1)], [true, true, true, true, true], `the shares drawn (${JSON.stringify(shares)})`)
    },
  },
  {
    id: 'layout',
    part: 'hosted',
    name: 'layout: the columns page packs its halves into two columns, the rows page into rows',
    run: async (_modules, seen) => {
      const lefts = [...new Set(seen.columns.cells.map((one) => one.left))].length

      assert.deepEqual([seen.columns.columns, lefts, seen.rows.columns], [2, 2, 0], 'columns of the columns page, distinct left edges, columns of the rows page')
    },
  },
  {
    id: 'narrow',
    part: 'hosted',
    name: 'narrow: below the large breakpoint every cell takes the whole row',
    run: async (_modules, seen) => {
      assert.deepEqual(seen.narrow.cells.map((one) => one.share >= 0.97), seen.narrow.cells.map(() => true), `the shares at 1000 px (${seen.narrow.cells.map((one) => one.share).join(', ')})`)
    },
  },
  {
    id: 'create',
    part: 'create',
    name: 'create: the add button of a section makes a custom page with it, opens it and lists it under its category',
    run: async (_modules, seen) => {
      const made = seen.created.record ? seen.created.record.pages[seen.created.record.pages.length - 1] : null

      assert.deepEqual([seen.addEnabled, seen.addConfirmed, made && made.name, made && made.entries.map((entry) => entry.key)], [true, true, 'Treasury watch', ['finances.treasury']], 'the page made')
      assert.deepEqual([seen.created.route, seen.created.listed], [`/custom?page=${made.id}`, [{ id: 'command', pages: [`/custom?page=${made.id}`] }]], 'opened, and listed under its category')
      assert.equal(seen.createdDrawn, true, 'the section is drawn')
    },
  },
  {
    id: 'edit',
    part: 'create',
    name: 'edit: the editor moves a section and sets its width, and both are stored',
    run: async (_modules, seen) => {
      const made = seen.edited.record.pages[seen.edited.record.pages.length - 1]

      assert.deepEqual([seen.editUpFirst, seen.editMoved, made.entries.map((entry) => `${entry.key} ${entry.width}`)], [true, true, ['finances.sources full', 'finances.treasury 1/3']], 'the first row\'s up arrow, the move, and the stored entries')
    },
  },
  {
    id: 'fold-choice',
    part: 'create',
    name: 'fold-choice: a change of "starts folded" drops the fold made by hand on the custom page',
    run: async (_modules, seen) => {
      const treasury = (state) => state.cells.find((one) => one.key === 'finances.treasury') || {}
      const made = seen.edited.record.pages[seen.edited.record.pages.length - 1]

      assert.deepEqual([treasury(seen.handFolded).folded, seen.choiceCleared.session.filter((key) => key.startsWith(`${made.id}/`)), treasury(seen.choiceCleared).folded], [true, [], false], 'folded by hand, then the choice set and unset')
    },
  },
  {
    id: 'fold-removed',
    part: 'create',
    name: 'fold-removed: a section folded by hand, removed and added again, comes back as its entry says',
    run: async (_modules, seen) => {
      const sources = (state) => state.cells.find((one) => one.key === 'finances.sources') || {}
      const made = seen.edited.record.pages[seen.edited.record.pages.length - 1]
      const held = (state) => state.session.filter((key) => key.startsWith(`${made.id}/`))

      assert.deepEqual([sources(seen.sourcesFolded).folded, held(seen.sourcesFolded).includes(`${made.id}/finances.sources`)], [true, true], 'folded by hand')
      assert.deepEqual([sources(seen.sourcesBack).folded, held(seen.sourcesBack).includes(`${made.id}/finances.sources`)], [false, false], 'added again')
    },
  },
  {
    id: 'reload',
    part: 'create',
    name: 'reload: the custom page keeps its category, layout and sections after a reload',
    run: async (_modules, seen) => {
      const made = seen.edited.record.pages[seen.edited.record.pages.length - 1]

      assert.deepEqual([seen.reloaded.route, seen.reloaded.listed, seen.reloaded.cells.map((one) => one.key)], [`/custom?page=${made.id}`, [{ id: 'command', pages: [`/custom?page=${made.id}`] }], ['finances.sources', 'finances.treasury']], 'after a reload')
    },
  },
  {
    id: 'race-switch',
    part: 'create',
    name: 'race-switch: the custom page keeps its sections and listing for another race and back',
    run: async (_modules, seen) => {
      assert.deepEqual([seen.otherRace.listed, seen.otherRace.cells.map((one) => one.key), seen.back.cells.map((one) => one.key), seen.back.route], [seen.reloaded.listed, ['finances.sources', 'finances.treasury'], ['finances.sources', 'finances.treasury'], seen.reloaded.route], 'for the other race, and back')
      assert.equal(seen.backDrawn, true, 'the section is drawn again after the switch back')
    },
  },
  {
    id: 'reads',
    part: 'reads',
    name: 'reads: opening the rows fixture makes no more database calls than its three source pages opened one by one',
    run: async (_modules, seen) => {
      const sum = seen.reads.sources.reduce((total, one) => total + one, 0)

      assert.ok(seen.reads.custom > 0 && seen.reads.custom <= sum, `database calls: custom page ${seen.reads.custom}, source pages ${seen.reads.sources.join(' + ')} = ${sum}`)
    },
  },
]

const MUTANTS = [
  { name: 'a repeated key is kept', target: 'sections', from: '.filter((entry) => entry && !seen.has(entry.key) && seen.add(entry.key))', to: '.filter((entry) => entry)', fails: ['record'] },
  { name: 'a focus wins over the view', target: 'sections', from: 'return pinsIn({ ...(entry.pins || {}), ...view })', to: 'return pinsIn({ ...view, ...(entry.pins || {}) })', fails: ['mounts'] },
  { name: 'every section mounts its page', target: 'sections', from: 'const mountIdOf = (name, pins) => `$' + '{name}?$' + '{JSON.stringify(pins)}`', to: 'let mounted = 0\nconst mountIdOf = (name, pins) => `$' + '{name}?$' + '{JSON.stringify(pins)}#$' + '{mounted++}`', fails: ['shared-mount'] },
  { name: 'the hosted page ignores its host', target: 'registry', from: '  if (vm.sectionHost) {\n    vm.sectionHost.register(key, vm)\n  } else {\n    Vue.set(sectionRegistry.sections, key, vm)\n  }', to: '  Vue.set(sectionRegistry.sections, key, vm)', fails: ['same-figures'] },
  { name: 'a cell drops its page\'s root class', target: 'custom', from: "rootClass: host ? host.state.rootClass : ''", to: "rootClass: ''", fails: ['same-figures'] },
  { name: 'a removed key draws an empty cell', target: 'custom', from: "if (!cell.mount) return [note('removed',", to: "if (!cell.mount) return []\n      if (false) return [note('removed',", fails: ['removed'] },
  { name: 'reads are filed under the custom page', target: 'loadState', from: 'inputsPage: this.sectionHost ? this.sectionHost.route : this.$route ? this.$route.path : null,', to: 'inputsPage: this.$route ? this.$route.path : null,', fails: ['route-filing'] },
  { name: 'a hosted page follows its focus onto the route', target: 'deepLink', from: 'return !this.sectionHost && this.$route.path === this.linkPath', to: 'return this.$route.path === this.linkPath', fails: ['deep-link-isolation'] },
  { name: 'a pinned view is stored', target: 'persisted', from: '        this.$_persistedView[name] = serialised(value)\n\n        return [name, value]', to: '        this.$_persistedView[name] = serialised(value)\n        this.$store.getters.config.set(this.persistedViewKey(name, prefix), value)\n\n        return [name, value]', fails: ['pinned-view'] },
  { name: 'the source lines show while viewed', target: 'custom', from: 'const source = this.editing ? [', to: 'const source = true ? [', fails: ['source-lines'] },
  { name: 'an unknown page\'s key is kept', target: 'sections', from: "if (!entry || typeof entry !== 'object' || typeof entry.key !== 'string' || !isPage(pageOfKey(entry.key))) return null", to: "if (!entry || typeof entry !== 'object' || typeof entry.key !== 'string' || !entry.key) return null", fails: ['record'] },
  { name: 'the outlet drops the host', target: 'outlet', from: 'sectionHost: this.section.sectionHost || null', to: 'sectionHost: null', fails: ['outlet-host'] },
  { name: 'a pinned field set by a control is stored', target: 'persisted', from: '        if (this.pinnedView(name)) return\n', to: '', fails: ['pinned-view'] },
  { name: 'the checklist folds under its page\'s key', target: 'log', from: "key: this.sectionHost ? this.sectionHost.foldKey('log.checklist') : 'log.checklist'", to: "key: 'log.checklist'", fails: ['own-fold'] },
  { name: 'a fold choice keeps the fold by hand', target: 'custom', from: "      if ('startsFolded' in fields) this.$store.dispatch('sections/unfold', this.foldKeyOf(key))\n", to: '', fails: ['fold-choice'] },
  { name: 'a removed section keeps its fold by hand', target: 'custom', from: "      this.$store.dispatch('sections/unfold', this.foldKeyOf(entries[index].key))\n", to: '', fails: ['fold-removed'] },
  { name: 'the widths are ignored', target: 'custom', from: 'share: this.wide ? SHARE[cell.width] : 1,', to: 'share: this.wide ? 1 / 2 : 1,', fails: ['widths'] },
  { name: 'the layout is ignored', target: 'custom', from: ':layout="customPage.layout"', to: 'layout="flex"', fails: ['layout'] },
  { name: 'narrow windows keep the widths', target: 'custom', from: 'share: this.wide ? SHARE[cell.width] : 1,', to: 'share: SHARE[cell.width],', fails: ['narrow'] },
  { name: 'a new page is not opened', target: 'dialog', from: "      this.$router.push({ path: '/custom', query: { page: page.id } })\n", to: '', fails: ['create'] },
  { name: 'a width change is not stored', target: 'custom', from: '@change="(width) => changeEntry(index, { width })"', to: '@change="() => {}"', fails: ['edit'] },
  { name: 'custom pages are not read again', target: 'store', from: "    commit('setCustom', storedCustomPages(rootGetters.config))\n", to: '', fails: ['reload'] },
  { name: 'a race switch drops the custom pages', target: 'custom', from: "customPage () { return this.$store.getters['sections/customPage'](this.pageId) },", to: "customPage () { return this.$store.getters.RaceID === 789 ? null : this.$store.getters['sections/customPage'](this.pageId) },", fails: ['race-switch'] },
  { name: 'a page no section needs is mounted', target: 'custom', from: 'liveMounts () { return this.mounts.filter((mount) => !this.unsupported(mount.route)) },', to: "liveMounts () { return [...this.mounts, { id: 'hauling?{}', page: 'hauling', route: '/hauling', pins: {}, views: {}, keys: [] }].filter((mount) => !this.unsupported(mount.route)) },", fails: ['reads'] },
]

const ALL = [...UNIT.map((one) => ({ ...one, kind: 'unit' })), ...PAGE.map((one) => ({ ...one, kind: 'page' }))]

const run = async (texts, ids) => {
  const chosen = ALL.filter((one) => ids.includes(one.id))
  const modules = await modulesOf(texts)
  const parts = [...new Set(chosen.filter((one) => one.kind === 'page').map((one) => one.part))]
  let seen = null
  const failed = []

  if (parts.length) {
    if (!ENV) await setUp()
    seen = await observe(texts, parts)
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
