/*
  Checks the Sections panel of Settings (src/renderer/components/settings/SectionsSettings.vue): every page listed by its sidebar category with its Sections drawer's controls, the panel and each page's drawer (components/page/SectionsDrawer.vue) agreeing both ways through the one store (store/sections.js), and the reset of a page or of every page, each with one undo.

  bun scripts/check-settings-sections.js [--no-mutations] [--only=<check id prefixes, comma-separated>] [--fault=<fault name prefix>]

  All in a browser over the fixture save (scripts/lib/page-server.js), driven through the controls as a player does; a control is checked for its enabled state before it is clicked, so a fault that disables one fails a check by the value it left undone, never by a click's timeout.
  - listing: every page of the navigation that has a registry entry is listed once, under its sidebar category (the app's own pages last), in the navigation's order; the oracle is the navigation registry read here.
  - settings-to-page, settings-to-drawer: a section hidden, started folded and moved up in Settings is hidden, folded and moved on Finances, and its drawer shows the same choices.
  - page-to-settings: choices made in Finances' drawer show in the Settings panel's rows and counts once Settings is opened.
  - live-both-ways (Settings and its own drawer, one page): a choice made in the drawer shows at once in the panel, and one made in the panel shows at once in the drawer.
  - counts: each page's hidden and starts-folded counts and its chosen-order mark against the stored record.
  - reset-page, reset-page-undo: a page's reset leaves its record entry empty and every other page's as it was; undo brings back exactly the choices it replaced.
  - reset-all, reset-all-undo: Reset all leaves no page with a choice; the undo is still offered after a reload and brings back the whole record.
  - custom-listing, custom-rename, custom-category, custom-open, custom-delete, custom-delete-undo (two custom pages planted through the store): each custom page is listed under its category after the built-in pages; a name typed in its row and a category picked there are stored and move the row; open goes to that custom page; delete removes that page alone, and undo puts it back whole.
  - category-create, category-rename, category-delete, page-icon (the custom categories of the panel, and a custom page's icon): a category named with an icon picked and added is stored and, once a page is moved into it, drawn in the rail after the app's categories with that icon; a name typed in its row is stored and drawn in the rail; its delete is disabled while a page is in it and the store refuses the deletion, and once the page is moved out it deletes the category; an icon picked for a custom page is stored and drawn in its row.
  - starter: cancelling the layout preview leaves the pages untouched. Creating a page with a name already in use preserves the original and its folds, gives the new page a free name and opens that page.
  - undo-file (undo files planted in the settings before the app starts): one whose `at` is no number, one without `pages`, and one naming only a page the registry lacks offer no undo and leave the panel drawn; a whole one of the earlier form (no `custom`) is offered.
  Each planted fault must fail a check named for it by a wrong value. Prints `N of N checks passed`; any failed check sets exit code 1.
*/
const fs = require('fs')
const path = require('path')
const { assert, kindOf, isSubjectThrow } = require('./lib/fault-credit')
const { mutating } = require('./lib/no-mutations')
const { patched } = require('./lib/mutant-source')
const { FIXTURE } = require('./lib/fixtures')

const root = path.resolve(__dirname, '..')
const FILES = {
  panel: 'src/renderer/components/settings/SectionsSettings.vue',
  sections: 'src/renderer/utilities/sections.js',
}
const read = (file) => fs.readFileSync(path.join(root, file), 'utf8').replace(/\r\n/g, '\n')
const ORIGINALS = Object.fromEntries(Object.entries(FILES).map(([name, file]) => [name, read(file)]))
const args = process.argv.slice(2)
const option = (name) => (args.find((arg) => arg.startsWith(`--${name}=`)) || '').split('=')[1] || null

let ENV = null
const IDS = { game: FIXTURE.gameName, race: FIXTURE.raceName, GameID: FIXTURE.gameId, RaceID: FIXTURE.raceId }

const setUp = async () => {
  const { startPageServer } = require('./lib/page-server')
  const server = await startPageServer({ save: path.join(root, FIXTURE.file) })
  const chrome = await require('playwright').chromium.launch()

  await server.warm(chrome, { routes: ['/settings', '/finances', '/custom'] })
  ENV = { server, chrome }
}

const tearDown = async () => {
  if (!ENV) return
  await ENV.chrome.close().catch(() => {})
  await ENV.server.stop().catch(() => {})
}

// In the page.
const RECORD = () => JSON.parse(JSON.stringify(window.$app.$store.getters.config.get('sectionChoices') || { version: 1, pages: {} }))
const TICKS = () => {
  const nav = document.querySelector('.section-nav-root').__vue__

  nav.scan()

  return nav.sections.map((one) => one.key)
}
const SECTION = (key) => {
  const panel = document.querySelector(`.v-main [data-section="${key}"]`)

  return panel ? { drawn: true, folded: panel.hasAttribute('data-folded') } : { drawn: false }
}
// The rows of a list of section rows (the panel's or the drawer's): key, shown, starts folded, from the controls' pressed states.
const ROWS = ({ row, shown, folded }) => [...document.querySelectorAll(`[${row}]`)].map((element) => ({ key: element.getAttribute(row), shown: element.querySelector(`[${shown}]`).getAttribute('aria-pressed') === 'true', startsFolded: element.querySelector(`[${folded}]`).getAttribute('aria-pressed') === 'true' }))
const PANEL_ROWS = { row: 'data-curation-row', shown: 'data-curation-shown', folded: 'data-curation-starts-folded' }
const DRAWER_ROWS = { row: 'data-section-row', shown: 'data-section-shown', folded: 'data-section-starts-folded' }
// Each listed page's counts as the panel marks them.
const COUNTS = () => Object.fromEntries([...document.querySelectorAll('[data-curation-page]')].map((element) => {
  const counts = element.querySelector('[data-curation-counts]')

  return [element.getAttribute('data-curation-page'), { hidden: Number(counts.getAttribute('data-hidden')), startsFolded: Number(counts.getAttribute('data-starts-folded')), ordered: counts.hasAttribute('data-ordered') }]
}))
const LISTING = () => [...document.querySelectorAll('[data-curation-category]')].map((group) => ({ category: group.getAttribute('data-curation-category'), pages: [...group.querySelectorAll('[data-curation-page]')].map((one) => one.getAttribute('data-curation-page')) }))
// Per category holding a custom page: whether every custom row comes after every built-in row, and the custom pages' ids in order.
const CUSTOM_LISTING = () => [...document.querySelectorAll('[data-curation-category]')].filter((group) => group.querySelector('[data-curation-custom]')).map((group) => {
  const kinds = [...group.querySelectorAll('[data-curation-page], [data-curation-custom]')].map((one) => (one.hasAttribute('data-curation-custom') ? 'custom' : 'page'))

  return { category: group.getAttribute('data-curation-category'), customLast: kinds.indexOf('custom') === kinds.length - kinds.filter((kind) => kind === 'custom').length && kinds.includes('page'), custom: [...group.querySelectorAll('[data-curation-custom]')].map((one) => one.getAttribute('data-curation-custom')) }
})
const CUSTOM_RECORD = () => JSON.parse(JSON.stringify(window.$app.$store.getters.config.get('customPages') || { version: 2, categories: [], pages: [] }))
// The rail's categories, in order, each with its label and icon.
const RAIL = () => [...document.querySelectorAll('.rail .rail__item')].map((item) => ({ label: item.querySelector('.rail__label').textContent.trim(), icon: [...item.querySelector('.v-icon').classList].find((name) => name.startsWith('mdi-') && name !== 'mdi') || null }))
const CUSTOM_NAME = (id) => (document.querySelector(`[data-curation-custom="${id}"] [data-curation-custom-name]`) || { textContent: '' }).textContent.trim()

const quiet = (page) => page.waitForTimeout(300)

// Clicks a control and says whether it could: a missing or disabled control is not clicked.
const click = async (page, selector) => {
  const target = page.locator(selector).first()

  try {
    await target.waitFor({ timeout: 5000 })
  } catch (error) {
    return false
  }

  if (await target.isDisabled()) return false

  await target.click()
  await quiet(page)

  return true
}

// Opens a page's rows in the panel, once.
const expand = async (page, name) => {
  const toggle = `[data-curation-page="${name}"] [data-curation-expand]`

  await page.locator(toggle).waitFor()
  if ((await page.locator(toggle).getAttribute('aria-expanded')) !== 'true') await click(page, toggle)
}

const panelClick = (page, key, control) => click(page, `[data-curation-row="${key}"] [${control}]`)

const openDrawer = async (page) => {
  if (!(await page.locator('[data-sections-drawer].v-navigation-drawer--open').count())) {
    await page.click('[data-sections-button]')
    await page.waitForSelector('[data-sections-drawer].v-navigation-drawer--open')
  }
}

const drawerClick = async (page, key, control) => {
  await openDrawer(page)

  return click(page, `[data-sections-drawer] [data-section-row="${key}"] [${control}]`)
}

const closeDrawer = async (page) => {
  await page.click('[data-sections-close]')
  await page.waitForFunction(() => !document.querySelector('[data-sections-drawer].v-navigation-drawer--open') && !document.querySelector('.v-overlay--active'))
  await quiet(page)
}

const go = async (page, route) => {
  const { LIMIT } = require('./lib/app-page')
  const { settled } = require('./lib/browser-observe')
  const pageLoading = require('./page-loading')

  await page.evaluate((target) => window.$app.$router.push(target, () => {}, () => {}), route)
  await page.waitForFunction(pageLoading.arrived, route, { timeout: LIMIT })
  await settled(page, { limit: LIMIT, loading: pageLoading })
  await page.waitForTimeout(1500)
}

// Choices planted through the store, as the drawer of each page would store them: the set-up of the reset flows, not under test.
const plant = (page, pages) => page.evaluate((all) => Promise.all(Object.entries(all).map(([name, choices]) => window.$app.$store.dispatch('sections/choose', { page: name, choices }))), pages)

const PLANTED = {
  finances: { order: ['finances.payouts', 'finances.cycles', 'finances.sources', 'finances.treasury', 'finances.reconciliation', 'finances.shipping-runway'], hidden: ['finances.treasury'], startsFolded: ['finances.cycles'] },
  log: { order: null, hidden: ['log.timeline'], startsFolded: [] },
  about: { order: null, hidden: [], startsFolded: ['about.links', 'about.data'] },
}
// The record those choices are stored as (an order left out while it is the default one).
const PLANTED_RECORD = { version: 1, pages: { finances: PLANTED.finances, log: { hidden: ['log.timeline'] }, about: { startsFolded: ['about.links', 'about.data'] } } }

// Two custom pages as the custom page's editor stores them.
const CUSTOM = [
  { id: 'page-a', name: 'Fuel watch', category: 'logistics', icon: null, layout: 'flex', entries: [{ key: 'finances.treasury', width: 'full', startsFolded: false, title: 'Treasury' }] },
  { id: 'page-b', name: 'Mines', category: 'economy', icon: null, layout: 'masonry', entries: [] },
]

// Undo files as a damaged or an earlier settings folder may hold them.
const UNDO_FILES = {
  'at-not-a-number': { at: 'yesterday', pages: { finances: { hidden: ['finances.treasury'] } }, custom: [] },
  'no-pages': { at: 1700000000000, custom: [] },
  'unknown-page': { at: 1700000000000, pages: { nowhere: { hidden: ['nowhere.part'] } }, custom: [] },
  whole: { at: 1700000000000, pages: { log: { hidden: ['log.timeline'] } } },
}

const observe = async (texts, parts) => {
  const { openRoute } = require('./lib/app-page')
  const replaced = Object.keys(FILES).filter((name) => texts[name] !== ORIGINALS[name])

  replaced.forEach((name) => ENV.server.replace(FILES[name], texts[name]))

  const seen = { errors: [] }
  // A page of the app opened on `route`, in `context` (a new one when none is given), as a restart of the app reads the settings that context holds.
  const fresh = async (route, given = null) => {
    const context = given || await ENV.chrome.newContext({ viewport: { width: 1920, height: 1080 } })
    const { page } = await openRoute(context, ENV.server.url, { ...IDS, route })

    page.on('pageerror', (error) => seen.errors.push(error.message))
    await page.waitForSelector('[data-curation-all]', { timeout: 120000 }).catch(() => {})
    await quiet(page)

    return { context, page }
  }

  try {
    if (parts.includes('agree')) {
      const { context, page } = await fresh('/settings')

      try {
        seen.listing = await page.evaluate(LISTING)

        // Settings to the page: Finances' treasury hidden, payouts started folded and moved up past reconciliation.
        await expand(page, 'finances')
        seen.clicks = [await panelClick(page, 'finances.treasury', 'data-curation-shown'), await panelClick(page, 'finances.payouts', 'data-curation-starts-folded'), await panelClick(page, 'finances.payouts', 'data-curation-up')]
        seen.afterSettings = { record: await page.evaluate(RECORD), counts: await page.evaluate(COUNTS) }
        await go(page, '/finances')
        seen.onPage = { ticks: await page.evaluate(TICKS), treasury: await page.evaluate(SECTION, 'finances.treasury'), payouts: await page.evaluate(SECTION, 'finances.payouts') }
        await openDrawer(page)
        seen.drawerRows = await page.evaluate(ROWS, DRAWER_ROWS)

        // The page's drawer to Settings: treasury shown again, cycles hidden, sources started folded.
        seen.drawerClicks = [await drawerClick(page, 'finances.treasury', 'data-section-shown'), await drawerClick(page, 'finances.cycles', 'data-section-shown'), await drawerClick(page, 'finances.sources', 'data-section-starts-folded')]
        await closeDrawer(page)
        seen.afterDrawer = await page.evaluate(RECORD)
        await go(page, '/settings')
        await expand(page, 'finances')
        seen.panelRows = await page.evaluate(ROWS, PANEL_ROWS)
        seen.panelCounts = await page.evaluate(COUNTS)

        // Live, on one page: Settings' own drawer against the panel.
        seen.liveClicks = [await drawerClick(page, 'settings.display', 'data-section-shown')]
        await closeDrawer(page)
        await expand(page, 'settings')
        seen.liveFromDrawer = { rows: await page.evaluate(ROWS, PANEL_ROWS), display: await page.evaluate(SECTION, 'settings.display') }
        seen.liveClicks.push(await panelClick(page, 'settings.display', 'data-curation-shown'), await panelClick(page, 'settings.remembered-views', 'data-curation-starts-folded'))
        await openDrawer(page)
        seen.liveFromPanel = { rows: await page.evaluate(ROWS, DRAWER_ROWS), display: await page.evaluate(SECTION, 'settings.display') }
        await closeDrawer(page)
      } finally {
        await context.close().catch(() => {})
      }
    }

    if (parts.includes('reset')) {
      const opened = await fresh('/settings')
      const { context } = opened
      let { page } = opened

      try {
        await plant(page, PLANTED)
        await quiet(page)
        seen.planted = { record: await page.evaluate(RECORD), counts: await page.evaluate(COUNTS) }

        // One page.
        await expand(page, 'finances')
        seen.resetPageClick = await click(page, '[data-curation-page="finances"] [data-curation-reset]')
        seen.afterPageReset = await page.evaluate(RECORD)
        seen.pageUndoClick = await click(page, '[data-curation-undo-action]')
        seen.afterPageUndo = await page.evaluate(RECORD)

        // Every page, with the undo taken after a reload.
        seen.resetAllClick = await click(page, '[data-curation-reset-all]')
        seen.afterAllReset = await page.evaluate(RECORD)
        await page.close()
        ;({ page } = await fresh('/settings', context))
        seen.reloadedRecord = await page.evaluate(RECORD)
        seen.allUndoClick = await click(page, '[data-curation-undo-action]')
        seen.afterAllUndo = await page.evaluate(RECORD)
        seen.undoLeft = await page.locator('[data-curation-undo]').count()
      } finally {
        await context.close().catch(() => {})
      }
    }

    if (parts.includes('undo-file')) {
      seen.undoFiles = {}

      for (const [name, backup] of Object.entries(UNDO_FILES)) {
        const context = await ENV.chrome.newContext({ viewport: { width: 1920, height: 1080 } })

        await context.addInitScript((value) => localStorage.setItem('aurora-electrons:section-reset-undo', JSON.stringify({ backup: value })), backup)

        try {
          const { page } = await fresh('/settings', context)

          seen.undoFiles[name] = { drawn: await page.locator('[data-curation-all]').count(), undo: await page.locator('[data-curation-undo]').count() }
        } finally {
          await context.close().catch(() => {})
        }
      }
    }

    if (parts.includes('custom')) {
      const { context, page } = await fresh('/settings')

      try {
        await page.evaluate((pages) => pages.reduce((done, one) => done.then(() => window.$app.$store.dispatch('sections/putCustomPage', one)), Promise.resolve()), CUSTOM)
        await quiet(page)
        seen.customPlanted = await page.evaluate(CUSTOM_RECORD)
        seen.customListing = await page.evaluate(CUSTOM_LISTING)

        // Rename and category, in the row of the first page.
        seen.customExpand = await click(page, '[data-curation-custom="page-a"] [data-curation-expand]')

        const field = page.locator('[data-curation-custom="page-a"] input[data-curation-rename]')

        if (await field.count()) {
          await field.fill('Fuel desk')
          await field.press('Enter')
          await quiet(page)
        }

        seen.renamed = { record: await page.evaluate(CUSTOM_RECORD), name: await page.evaluate(CUSTOM_NAME, 'page-a') }

        const select = page.locator('[data-curation-custom="page-a"] .v-select').first()

        if (await select.count()) {
          await select.locator('.v-select__slot').click()
          await page.locator('.menuable__content__active .v-list-item').filter({ hasText: 'Exploration' }).click({ timeout: 5000 }).catch(() => {})
          await quiet(page)
        }

        seen.recategorised = { record: await page.evaluate(CUSTOM_RECORD), listing: await page.evaluate(CUSTOM_LISTING) }

        // Open.
        seen.openClick = await click(page, '[data-curation-custom="page-a"] [data-curation-open]')
        await page.waitForFunction(() => window.$app.$route.path === '/custom', null, { timeout: 10000 }).catch(() => {})
        seen.opened = await page.evaluate(() => ({ path: window.$app.$route.path, page: window.$app.$route.query.page || null }))
        await go(page, '/settings')
        await page.waitForSelector('[data-curation-all]', { timeout: 120000 }).catch(() => {})

        // Delete, and its undo.
        seen.deleteClick = await click(page, '[data-curation-custom="page-b"] [data-curation-delete]')
        seen.afterDelete = await page.evaluate(CUSTOM_RECORD)
        seen.deleteUndoClick = await click(page, '[data-curation-undo-action]')
        seen.afterDeleteUndo = await page.evaluate(CUSTOM_RECORD)
      } finally {
        await context.close().catch(() => {})
      }
    }
    if (parts.includes('starter')) {
      const { context, page } = await fresh('/settings')

      try {
        const original = { ...CUSTOM[0], entries: [{ ...CUSTOM[0].entries[0], startsFolded: true }] }

        await page.evaluate((one) => window.$app.$store.dispatch('sections/putCustomPage', one), original)
        await page.click('[data-turn-preview]')
        await page.click('[data-turn-cancel]')
        seen.declined = await page.evaluate(CUSTOM_RECORD)
        await page.click('[data-turn-preview]')
        await page.fill('input[data-turn-name]', '  fuel WATCH  ')
        await page.click('[data-turn-create]')
        await page.waitForSelector('[data-custom-edit]')
        seen.started = await page.evaluate(CUSTOM_RECORD)
        seen.openId = await page.evaluate(() => window.$app.$route.query.page)
        seen.original = original
      } finally {
        await context.close()
      }
    }
    if (parts.includes('categories')) {
      const { context, page } = await fresh('/settings')
      // Picks the first item an autocomplete offers for `text`.
      const pick = async (field, text) => {
        if (!(await page.locator(field).count())) return false

        await page.locator(field).first().click()
        await page.locator(field).first().fill(text)
        await page.waitForSelector('.menuable__content__active .v-list-item', { timeout: 5000 }).catch(() => {})
        await page.locator('.menuable__content__active .v-list-item').first().click({ timeout: 5000 }).catch(() => {})
        await quiet(page)
        // A menu a fault left open closes, so it never covers the next control.
        if (await page.locator('.menuable__content__active').count()) await page.keyboard.press('Escape')

        return true
      }
      const category = async (text) => {
        await page.locator('[data-curation-custom="page-a"] .v-select').first().locator('.v-select__slot').click({ timeout: 5000 }).catch(() => {})
        await page.locator('.menuable__content__active .v-list-item').filter({ hasText: text }).first().click({ timeout: 5000 }).catch(() => {})
        await quiet(page)
        if (await page.locator('.menuable__content__active').count()) await page.keyboard.press('Escape')
      }

      try {
        await page.evaluate((pages) => pages.reduce((done, one) => done.then(() => window.$app.$store.dispatch('sections/putCustomPage', one)), Promise.resolve()), CUSTOM)
        await quiet(page)

        // A new category, named, with an icon.
        await page.fill('input[data-curation-category-new-name]', 'Fleet desk')
        seen.categoryIconPicked = await pick('input[data-curation-category-new-icon]', 'rocket launch outline')
        seen.categoryAdd = await click(page, '[data-curation-category-add]')
        seen.categoryMade = await page.evaluate(CUSTOM_RECORD)

        const made = seen.categoryMade.categories[0] ? seen.categoryMade.categories[0].id : 'missing'

        // A page moved into it: the category shows in the rail.
        await click(page, '[data-curation-custom="page-a"] [data-curation-expand]')
        await category('Fleet desk')
        seen.categoryUsed = { record: await page.evaluate(CUSTOM_RECORD), rail: await page.evaluate(RAIL) }

        // Renamed in its row.
        const name = page.locator(`[data-curation-custom-category="${made}"] input[data-curation-category-name]`)

        if (await name.count()) {
          await name.fill('Fleet ops')
          await name.press('Enter')
          await quiet(page)
        }

        seen.categoryRenamed = { record: await page.evaluate(CUSTOM_RECORD), rail: await page.evaluate(RAIL) }

        // Deleted: refused while the page is in it, by the panel and by the store, then done once the page is moved out.
        seen.deleteWhileUsed = await click(page, `[data-curation-custom-category="${made}"] [data-curation-category-delete]`)
        seen.storeRefused = await page.evaluate((id) => window.$app.$store.dispatch('sections/removeCustomCategory', id), made)
        seen.categoryKept = await page.evaluate(CUSTOM_RECORD)
        await category('Logistics')
        seen.deleteWhenEmpty = await click(page, `[data-curation-custom-category="${made}"] [data-curation-category-delete]`)
        seen.categoryDeleted = await page.evaluate(CUSTOM_RECORD)

        // A custom page's icon.
        seen.pageIconPicked = await pick('[data-curation-custom="page-a"] input[data-curation-custom-icon-pick]', 'gas station')
        seen.pageIcon = { record: await page.evaluate(CUSTOM_RECORD), drawn: await page.evaluate(() => (document.querySelector('[data-curation-custom="page-a"] [data-curation-custom-icon]') || { dataset: {} }).dataset.curationCustomIcon || null) }
      } finally {
        await context.close().catch(() => {})
      }
    }
  } finally {
    replaced.forEach((name) => ENV.server.replace(FILES[name], null))
  }

  return seen
}

const MOVED_FINANCES = ['finances.cycles', 'finances.sources', 'finances.treasury', 'finances.payouts', 'finances.reconciliation', 'finances.shipping-runway']
const SETTINGS_KEYS = ['settings.display-numbers', 'settings.remembered-views', 'settings.display', 'settings.preferences-io', 'settings.updates', 'settings.sections']

const rowsOf = (keys, hidden, startsFolded) => keys.map((key) => ({ key, shown: !hidden.includes(key), startsFolded: startsFolded.includes(key) }))

// The oracle of what the panel lists: the navigation pages with a registry entry, by route name, as `{ name, category }` in navigation order.
const listedPages = ({ navigation, SECTION_PAGES }) => navigation.PAGES.filter((one) => !one.hidden && !one.planned && Object.prototype.hasOwnProperty.call(SECTION_PAGES, one.route === '/' ? 'empires' : one.route.slice(1))).map((one) => ({ name: one.route === '/' ? 'empires' : one.route.slice(1), category: one.section || 'app' }))

const CHECKS = [
  {
    id: 'listing',
    part: 'agree',
    name: 'listing: every page with a registry entry is listed once under its sidebar category, in the navigation order',
    run: async (sections, seen) => {
      const named = listedPages(sections)
      const expected = [...sections.navigation.SECTIONS.map(({ id }) => id), 'app'].map((category) => ({ category, pages: named.filter((one) => one.category === category).map((one) => one.name) })).filter((group) => group.pages.length)

      assert.deepEqual(seen.listing, expected, 'the listed pages by category')
    },
  },
  {
    id: 'settings-to-page',
    part: 'agree',
    name: 'settings-to-page: a section hidden, started folded and moved in Settings is so on its page',
    run: async (_sections, seen) => {
      assert.deepEqual(seen.clicks, [true, true, true], 'the panel\'s controls could be pressed')
      assert.deepEqual(seen.afterSettings.record.pages.finances, { order: MOVED_FINANCES, hidden: ['finances.treasury'], startsFolded: ['finances.payouts'] }, 'the stored choices')
      assert.deepEqual([seen.onPage.ticks, seen.onPage.treasury.drawn, seen.onPage.payouts.folded], [MOVED_FINANCES.filter((key) => key !== 'finances.treasury'), false, true], 'Finances as drawn')
    },
  },
  {
    id: 'settings-to-drawer',
    part: 'agree',
    name: 'settings-to-drawer: the page\'s drawer shows the choices made in Settings',
    run: async (_sections, seen) => {
      assert.deepEqual(seen.drawerRows, rowsOf(MOVED_FINANCES, ['finances.treasury'], ['finances.payouts']), 'the drawer\'s rows')
    },
  },
  {
    id: 'page-to-settings',
    part: 'agree',
    name: 'page-to-settings: choices made in a page\'s drawer show in the Settings panel',
    run: async (_sections, seen) => {
      assert.deepEqual(seen.drawerClicks, [true, true, true], 'the drawer\'s controls could be pressed')
      assert.deepEqual(seen.afterDrawer.pages.finances, { order: MOVED_FINANCES, hidden: ['finances.cycles'], startsFolded: ['finances.payouts', 'finances.sources'] }, 'the stored choices')
      assert.deepEqual(seen.panelRows, rowsOf(MOVED_FINANCES, ['finances.cycles'], ['finances.payouts', 'finances.sources']), 'the panel\'s rows')
    },
  },
  {
    id: 'live-both-ways',
    part: 'agree',
    name: 'live-both-ways: on one page, the drawer\'s choice shows at once in the panel and the panel\'s in the drawer',
    run: async (_sections, seen) => {
      assert.deepEqual(seen.liveClicks, [true, true, true], 'the controls could be pressed')
      assert.deepEqual([seen.liveFromDrawer.rows.filter((row) => row.key.startsWith('settings.')), seen.liveFromDrawer.display.drawn], [rowsOf(SETTINGS_KEYS, ['settings.display'], []), false], 'the panel after the drawer hid Display')
      assert.deepEqual([seen.liveFromPanel.rows, seen.liveFromPanel.display.drawn], [rowsOf(SETTINGS_KEYS, [], ['settings.remembered-views']), true], 'the drawer after the panel showed Display and started Remembered views folded')
    },
  },
  {
    id: 'counts',
    part: 'agree',
    name: 'counts: each page\'s hidden and starts-folded counts and chosen-order mark agree with the record',
    run: async (sections, seen) => {
      const expected = (record, names) => Object.fromEntries(names.map((name) => {
        const entry = record.pages[name] || {}

        return [name, { hidden: (entry.hidden || []).length, startsFolded: (entry.startsFolded || []).length, ordered: Boolean(entry.order) }]
      }))
      const names = Object.keys(seen.panelCounts)

      assert.deepEqual(seen.afterSettings.counts, expected(seen.afterSettings.record, names), 'after the choices made in Settings')
      assert.deepEqual(seen.panelCounts, expected(seen.afterDrawer, names), 'after the choices made in the drawer')
      assert.deepEqual([...names].sort(), listedPages(sections).map((one) => one.name).sort(), 'the pages counted')
    },
  },
  {
    id: 'reset-page',
    part: 'reset',
    name: 'reset-page: a page\'s reset empties its entry and keeps every other page\'s',
    run: async (_sections, seen) => {
      assert.deepEqual(seen.planted.record, PLANTED_RECORD, 'the planted record')
      assert.deepEqual([seen.resetPageClick, seen.afterPageReset], [true, { version: 1, pages: { log: PLANTED_RECORD.pages.log, about: PLANTED_RECORD.pages.about } }], 'after Reset the page on Finances')
    },
  },
  {
    id: 'reset-page-undo',
    part: 'reset',
    name: 'reset-page-undo: undo brings back exactly the choices the page\'s reset replaced',
    run: async (_sections, seen) => {
      assert.deepEqual([seen.pageUndoClick, seen.afterPageUndo], [true, PLANTED_RECORD], 'after Undo')
    },
  },
  {
    id: 'reset-all',
    part: 'reset',
    name: 'reset-all: Reset all leaves no page with a choice',
    run: async (_sections, seen) => {
      assert.deepEqual([seen.resetAllClick, seen.afterAllReset, seen.reloadedRecord], [true, { version: 1, pages: {} }, { version: 1, pages: {} }], 'after Reset all, and after a reload')
    },
  },
  {
    id: 'reset-all-undo',
    part: 'reset',
    name: 'reset-all-undo: the undo of Reset all is kept past a reload and brings back the whole record, once',
    run: async (_sections, seen) => {
      assert.deepEqual([seen.allUndoClick, seen.afterAllUndo, seen.undoLeft], [true, PLANTED_RECORD, 0], 'after Undo in the reloaded Settings')
    },
  },
  {
    id: 'starter',
    part: 'starter',
    name: 'starter: declining or creating a same-name page preserves the original and its fold',
    run: async (_sections, seen) => {
      assert.deepEqual(seen.declined.pages, [seen.original], 'decline leaves the existing page intact')
      const [old, added] = seen.started.pages

      assert.deepEqual(old, seen.original, 'creation preserves the original page and fold')
      assert.deepEqual(added && [added.name, added.id !== old.id, seen.openId], ['fuel WATCH (2)', true, added && added.id], 'the new page opens under a distinct id and free name')
    },
  },
  {
    id: 'custom-listing',
    part: 'custom',
    name: 'custom-listing: each custom page is listed under its category, after the built-in pages',
    run: async (_sections, seen) => {
      assert.deepEqual(seen.customPlanted, { version: 2, categories: [], pages: CUSTOM }, 'the planted custom pages')
      assert.deepEqual(seen.customListing, [{ category: 'economy', customLast: true, custom: ['page-b'] }, { category: 'logistics', customLast: true, custom: ['page-a'] }], 'the categories holding custom pages')
    },
  },
  {
    id: 'custom-rename',
    part: 'custom',
    name: 'custom-rename: a name typed in the row is stored and shown',
    run: async (_sections, seen) => {
      assert.deepEqual([seen.customExpand, seen.renamed.record.pages.map((one) => one.name), seen.renamed.name], [true, ['Fuel desk', 'Mines'], 'Fuel desk'], 'after the rename')
    },
  },
  {
    id: 'custom-category',
    part: 'custom',
    name: 'custom-category: a category picked in the row is stored and moves the row',
    run: async (_sections, seen) => {
      assert.deepEqual(seen.recategorised.record.pages.map((one) => one.category), ['exploration', 'economy'], 'the stored categories')
      assert.deepEqual(seen.recategorised.listing.map(({ category, custom }) => ({ category, custom })), [{ category: 'economy', custom: ['page-b'] }, { category: 'exploration', custom: ['page-a'] }], 'the rows by category')
    },
  },
  {
    id: 'custom-open',
    part: 'custom',
    name: 'custom-open: open goes to that custom page',
    run: async (_sections, seen) => {
      assert.deepEqual([seen.openClick, seen.opened], [true, { path: '/custom', page: 'page-a' }], 'the route after open')
    },
  },
  {
    id: 'custom-delete',
    part: 'custom',
    name: 'custom-delete: delete removes that custom page alone',
    run: async (_sections, seen) => {
      assert.deepEqual([seen.deleteClick, seen.afterDelete.pages.map((one) => one.id)], [true, ['page-a']], 'after deleting Mines')
    },
  },
  {
    id: 'custom-delete-undo',
    part: 'custom',
    name: 'custom-delete-undo: undo puts the deleted custom page back whole',
    run: async (_sections, seen) => {
      assert.deepEqual([seen.deleteUndoClick, seen.afterDeleteUndo.pages.find((one) => one.id === 'page-b') || null, seen.afterDeleteUndo.pages.length], [true, CUSTOM[1], 2], 'after Undo')
    },
  },
  {
    id: 'category-create',
    part: 'categories',
    name: 'category-create: a category named with an icon and added is stored, and drawn in the rail after the app\'s with its icon once a page is in it',
    run: async (_sections, seen) => {
      const made = seen.categoryMade.categories.map(({ name, icon }) => ({ name, icon }))
      const id = seen.categoryMade.categories[0] ? seen.categoryMade.categories[0].id : null
      const rail = seen.categoryUsed.rail

      assert.deepEqual([seen.categoryIconPicked, seen.categoryAdd, made], [true, true, [{ name: 'Fleet desk', icon: 'mdi-rocket-launch-outline' }]], 'the category stored')
      assert.deepEqual(seen.categoryUsed.record.pages.map((one) => one.category), [id, 'economy'], 'the page moved into it')
      assert.deepEqual([rail.findIndex((one) => one.label === 'Fleet desk') > rail.findIndex((one) => one.label === 'Design'), (rail.find((one) => one.label === 'Fleet desk') || {}).icon], [true, 'mdi-rocket-launch-outline'], `the rail (${rail.map((one) => one.label).join(', ')})`)
    },
  },
  {
    id: 'category-rename',
    part: 'categories',
    name: 'category-rename: a name typed in a category\'s row is stored and drawn in the rail',
    run: async (_sections, seen) => {
      assert.deepEqual([seen.categoryRenamed.record.categories.map((one) => one.name), seen.categoryRenamed.rail.some((one) => one.label === 'Fleet ops')], [['Fleet ops'], true], 'after the rename')
    },
  },
  {
    id: 'category-delete',
    part: 'categories',
    name: 'category-delete: a category that holds a page is not deleted, by the panel or the store; an empty one is',
    run: async (_sections, seen) => {
      assert.deepEqual([seen.deleteWhileUsed, seen.storeRefused, seen.categoryKept.categories.length], [false, false, 1], 'while the page is in it: the delete control, the store, the categories kept')
      assert.deepEqual([seen.deleteWhenEmpty, seen.categoryDeleted.categories, seen.categoryDeleted.pages.map((one) => one.category)], [true, [], ['logistics', 'economy']], 'once the page is moved out')
    },
  },
  {
    id: 'page-icon',
    part: 'categories',
    name: 'page-icon: an icon picked for a custom page is stored and drawn in its row',
    run: async (_sections, seen) => {
      assert.deepEqual([seen.pageIconPicked, seen.pageIcon.record.pages.map((one) => one.icon), seen.pageIcon.drawn], [true, ['mdi-gas-station', null], 'mdi-gas-station'], 'after the pick')
    },
  },
  {
    id: 'undo-file',
    part: 'undo-file',
    name: 'undo-file: an undo file that is not whole offers no undo and leaves the panel drawn; a whole one of the earlier form is offered',
    run: async (_sections, seen) => {
      assert.deepEqual(seen.undoFiles, { 'at-not-a-number': { drawn: 1, undo: 0 }, 'no-pages': { drawn: 1, undo: 0 }, 'unknown-page': { drawn: 1, undo: 0 }, whole: { drawn: 1, undo: 1 } }, 'the panel and its undo row per planted file')
    },
  },
]

const MUTANTS = [
  { name: 'the panel stores a choice under the wrong page', target: 'panel', from: "this.$store.dispatch('sections/choose', { page, choices: { order: choices.order, hidden: choices.hidden,", to: "this.$store.dispatch('sections/choose', { page: 'settings', choices: { order: choices.order, hidden: choices.hidden,", fails: ['settings-to-page'] },
  { name: 'the panel keeps the choices it read when it opened', target: 'panel', from: "const choices = this.$store.getters['sections/choicesOf'](one.name)", to: 'const choices = choicesIn(this.opened, one.name)', also: ["    this.undoStore = new Config({ name: 'section-reset-undo' })", "    this.opened = this.$store.state.sections.record\n    this.undoStore = new Config({ name: 'section-reset-undo' })"], fails: ['live-both-ways'] },
  { name: 'the panel writes the settings file past the store', target: 'panel', from: "this.$store.dispatch('sections/choose', { page, choices: { order: choices.order, hidden: choices.hidden, startsFolded: choices.startsFolded, ...change } })", to: 'saveChoices(this.$store.getters.config, page, { order: choices.order, hidden: choices.hidden, startsFolded: choices.startsFolded, ...change })', also: ['pagesInCategory, sectionsOf }', 'pagesInCategory, saveChoices, sectionsOf }'], fails: ['settings-to-page', 'live-both-ways'] },
  { name: 'the panel shows a starts-folded section as hidden', target: 'panel', from: 'hidden: choices.hidden.includes(key), startsFolded', to: 'hidden: choices.startsFolded.includes(key), startsFolded', fails: ['page-to-settings'] },
  { name: 'the arrows move the wrong way', target: 'panel', from: 'order.splice(index + step, 0, key)', to: 'order.splice(index - step, 0, key)', fails: ['settings-to-page'] },
  { name: 'the hidden count is the folded count', target: 'panel', from: 'rows, hidden: choices.hidden.length,', to: 'rows, hidden: choices.startsFolded.length,', fails: ['counts'] },
  { name: 'every page is listed under App', target: 'panel', from: "category: one.section || 'app'", to: "category: 'app'", fails: ['listing'] },
  { name: 'a page\'s reset resets every page', target: 'panel', from: '    resetPage (name) {\n      this.reset([name])', to: '    resetPage (name) {\n      this.reset(this.chosenPages)', fails: ['reset-page'] },
  { name: 'the undo puts back no hidden section', target: 'panel', from: "this.$store.dispatch('sections/choose', { page, choices }))", to: "this.$store.dispatch('sections/choose', { page, choices: { ...choices, hidden: [] } }))", fails: ['reset-page-undo', 'reset-all-undo'] },
  { name: 'Reset all resets the first page only', target: 'panel', from: 'this.reset([...new Set([...this.chosenPages, ...folded])].filter((name) => SECTION_PAGES[name]))', to: 'this.reset(this.chosenPages.slice(0, 1))', fails: ['reset-all'] },
  { name: 'the undo is lost on a reload', target: 'panel', from: "this.undo = backupIn(this.undoStore.get('backup'))", to: 'this.undo = null', fails: ['reset-all-undo'] },
  { name: 'an undo file is taken as it is', target: 'panel', from: "this.undo = backupIn(this.undoStore.get('backup'))", to: "this.undo = this.undoStore.get('backup') || null", fails: ['undo-file'] },
  { name: 'every custom page is listed under Command', target: 'panel', from: 'custom: this.customPages.filter((one) => one.category === category.id)', to: "custom: this.customPages.filter(() => category.id === 'command')", fails: ['custom-listing'] },
  { name: 'a rename is not stored', target: 'panel', from: 'this.putCustom({ ...one, name: String(name).trim() })', to: 'this.putCustom({ ...one })', fails: ['custom-rename'] },
  { name: 'a picked category is not stored', target: 'panel', from: '@change="(category) => putCustom({ ...one, category })"', to: '@change="() => putCustom({ ...one })"', fails: ['custom-category'] },
  { name: 'open loses the custom page', target: 'panel', from: 'query: { page: one.id } }', to: 'query: {} }', fails: ['custom-open'] },
  { name: 'delete removes the first custom page', target: 'panel', from: "this.$store.dispatch('sections/removeCustomPage', one.id)", to: "this.$store.dispatch('sections/removeCustomPage', this.customPages[0].id)", fails: ['custom-delete'] },
  { name: 'a deletion keeps no undo', target: 'panel', from: '      this.keepUndo({}, [one])\n', to: '', fails: ['custom-delete-undo'] },
  { name: 'a new category is not stored', target: 'panel', from: '      this.putCategory({ id: newCategoryId(this.customRecord), name, icon: this.newCategory.icon })\n', to: '', fails: ['category-create'] },
  { name: 'a new category drops its icon', target: 'panel', from: 'this.putCategory({ id: newCategoryId(this.customRecord), name, icon: this.newCategory.icon })', to: 'this.putCategory({ id: newCategoryId(this.customRecord), name, icon: null })', fails: ['category-create'] },
  { name: 'a category rename is not stored', target: 'panel', from: 'this.putCategory({ ...one, name: String(name).trim() })', to: 'this.putCategory({ ...one })', fails: ['category-rename'] },
  { name: 'the delete of a category in use is offered', target: 'panel', from: ':disabled="one.pages > 0"', to: ':disabled="false"', fails: ['category-delete'] },
  { name: 'the store deletes a category in use', target: 'sections', from: 'export const withoutCustomCategory = (record, id) => (record.pages.some((one) => one.category === id) ? null :', to: 'export const withoutCustomCategory = (record, id) => (false ? null :', fails: ['category-delete'] },
  { name: 'a picked page icon is not stored', target: 'panel', from: '@change="(icon) => putCustom({ ...one, icon })"', to: '@change="() => putCustom({ ...one })"', fails: ['page-icon'] },
  { name: 'the undo puts back no deleted page', target: 'panel', from: "      this.undo.custom.forEach((one) => this.$store.dispatch('sections/putCustomPage', one))\n", to: '', fails: ['custom-delete-undo'] },
]

const run = async (texts, ids) => {
  const chosen = CHECKS.filter((one) => ids.includes(one.id))
  const parts = [...new Set(chosen.map((one) => one.part))]
  const sections = { navigation: require('../src/renderer/utilities/navigation'), SECTION_PAGES: require('../src/renderer/utilities/sections').SECTION_PAGES }
  const failed = []

  if (!ENV) await setUp()

  const seen = await observe(texts, parts)

  for (const one of chosen) {
    try {
      await one.run(sections, seen)
    } catch (error) {
      failed.push({ id: one.id, name: one.name, message: error.message, value: kindOf(error) === 'assertion' && !isSubjectThrow(error) })
    }
  }

  return { failed, errors: seen.errors }
}

const main = async () => {
  const only = option('only')
  const faultOnly = option('fault')
  const ids = CHECKS.map((one) => one.id).filter((id) => !only || only.split(',').some((prefix) => id.startsWith(prefix)))
  let passed = 0
  let total = 0

  try {
    if (!faultOnly) {
      const { failed, errors } = await run(ORIGINALS, ids)

      total += ids.length
      passed += ids.length - failed.length
      failed.forEach(({ name, message }) => console.log(`FAIL ${name}\n     ${message.split('\n').join('\n     ')}`))
      ids.filter((id) => !failed.some((one) => one.id === id)).forEach((id) => console.log(`ok   ${CHECKS.find((one) => one.id === id).name}`))
      errors.forEach((error) => console.log(`NOTE page error: ${error}`))
    }

    if (mutating() || faultOnly) {
      for (const mutant of MUTANTS.filter((one) => !faultOnly || one.name.startsWith(faultOnly))) {
        total++

        let text = patched(path.join(root, FILES[mutant.target]), ORIGINALS[mutant.target], mutant.from, mutant.to)

        if (mutant.also) text = patched(path.join(root, FILES[mutant.target]), text, ...mutant.also)

        const { failed } = await run({ ...ORIGINALS, [mutant.target]: text }, mutant.fails)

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
