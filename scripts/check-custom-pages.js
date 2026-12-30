/*
  Checks custom pages (src/renderer/pages/custom.vue): the `customPages` record and the hosting of its sections (src/renderer/utilities/sections.js), the store (store/sections.js), the hosting of source pages (components/page/section-registry.js, PageSection.vue, mixins/deep-link.js, mixins/load-state.js, mixins/persisted-view.js) and the layout (components/page/SectionLayout.vue).

  bun scripts/check-custom-pages.js [--no-mutations] [--only=<check id prefixes, comma-separated>] [--fault=<fault name prefix>]

  - record, mounts (the module, against hand-worked records): a stored record is made whole (a page without an id or a name, a repeated id or key, a width or layout that does not exist), a removed key is kept for its placeholder; each distinct source page and focus is mounted once, a container's sections included, the view a section is drawn under wins over the entry's focus, and a removed key or a page that cannot be hosted mounts nothing.
  - migrate, record-v2 (the module): a record of version 1 reads as version 2 with no category and no icon; a record of version 2 keeps its custom categories (an id of the app's categories, a repeated id, a name that is empty dropped; an icon not spelled as a class name of the icon font read as none), a page in a category that does not exist goes to the first of the app's, a container keeps sections and strips but no container, and a key or id is held once across the page.
  - container-ops, categories (the module): a section moved into a container, up and down within it, and out of it lands where the editor says; a container removed keeps or drops its sections; a category in use is not deleted, an empty one is; the navigation lists custom categories after the app's with their icons, and a custom page with its own icon or the default.
  - container-column, container-row (the fixture page with containers, at 1920 px): a stacked container draws its two sections one above the other inside its 1/3 cell to the right of the 2/3 Roster, and a side-by-side container draws its two halves next to each other inside its cell, by bounding boxes.
  - category-rail: the fixture's custom category is drawn in the rail after the app's categories with its own icon, and the page's own icon is drawn for it in the Ctrl+K palette.
  - keep-v1 (the module, over a settings store kept in memory): the first save over a stored record of version 1 keeps it, unchanged, under `customPagesV1`; a later save leaves it as kept; a record already kept there is never overwritten; a stored record of version 2 is not kept.
  - container-edit (the editor): a container added, a section moved into it and out again, and the container removed keeping its sections are each stored.
  - tile-mounts, strip-ops (the module): a strip's tiles mount their pages under the view their row is drawn in (utilities/tile-registry.js), sharing a mount with the sections of the same page and view, and a tile the registry no longer has mounts nothing; a strip is added, takes a tile once under its registry label, moves and drops a tile, and moves into a container as a section does.
  - strip-figures, strip-removed, strip-container, strip-edit (the fixture page of tile strips): each picked tile shows the `data-tile` value its own page shows and links to the page under its view; a tile whose hook no longer exists shows its stored title as removed; a strip in a container draws there; and in the editor a tile moved, removed and picked (the picker empty again) and a strip added and moved into a container are stored.
  - create (Finances, through the Sections drawer as a player adds a section): the add button makes a new custom page holding the section, opens it, and lists it under its category.
  - same-figures, shared-mount, removed (the fixture custom pages of scripts/lib/custom-page-fixture.js over a copy of the fixture save, scripts/lib/page-server.js): each hosted section shows the same text as on its own page, Finances is mounted once for its three sections, and a key that no longer exists shows its stored title as removed.
  - source-lines: the line naming each section's page shows only while the page is edited, linking to the page with the entry's focus.
  - log-readers: Ground battles of the Game Log goes through the log's messages on a custom page that holds it, and neither it nor the Combat summary on one that holds only the checklist.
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
  statTiles: 'src/renderer/components/page/StatTiles.vue',
}
const read = (file) => fs.readFileSync(path.join(root, file), 'utf8').replace(/\r\n/g, '\n')
const ORIGINALS = Object.fromEntries(Object.entries(FILES).map(([name, file]) => [name, read(file)]))
const args = process.argv.slice(2)
const option = (name) => (args.find((arg) => arg.startsWith(`--${name}=`)) || '').split('=')[1] || null

const ROWS = '/custom?page=smoke-rows'
const COLUMNS = '/custom?page=smoke-columns'
const BOXES = '/custom?page=smoke-boxes'
const TILES = '/custom?page=smoke-tiles'
// The tiles of the tiles fixture compared with their own pages: the route each is read on, as its link opens it.
const TILE_SOURCES = { 'production.jobs': ['jobs', '/production'], 'logistics.fuelPerYear': ['fuelPerYear', '/logistics'], 'shipyards.free-slipways': ['free-slipways', '/shipyards?view=yards'], 'colony-outlook.population': ['population', '/colony-outlook'] }
// The sections whose text does not depend on the width they are drawn at, compared with their own page's.
const COMPARED = { 'finances.sources': '/finances', 'logistics.maintenance-locations': '/logistics?view=maintenance', 'colony-outlook.colonies': '/colony-outlook', 'minerals.by-mineral': '/minerals' }

// The sections that work through the log's messages (src/renderer/mixins/log-reading.js), by key: whether the page's rows have reached them, and whether they were read.
const LOG_READERS = () => {
  const found = {}
  const visit = (vm) => {
    if (vm.$options.methods && vm.$options.methods.readLog) {
      const section = vm.$children.find((child) => child.$options.name === 'PageSection')

      found[section ? section.section : 'none'] = { rows: Boolean(vm.rows.scope), read: Boolean(vm.loaded) }
    }

    vm.$children.forEach(visit)
  }

  visit(window.$app.$root)

  return found
}

const modulesOf = async (texts) => {
  const loaded = await loadModules(['utilities/sections'], { sources: { 'utilities/sections': texts.sections } })

  return { sections: loaded['utilities/sections'] }
}

const UNIT = [
  {
    id: 'record',
    name: 'record: a stored record is made whole, and a removed key is kept for its placeholder',
    run: async ({ sections }) => {
      const stored = { version: 2, categories: [], pages: [{ id: 'one', name: ' Mine ', category: 'economy', layout: 'masonry', entries: [{ key: 'finances.sources', width: '1/3', startsFolded: true, title: 'Sources', pins: { b: 2, a: 'x', c: null } }, { key: 'finances.sources', width: 'full' }, { key: 'finances.gone', width: '3/4' }, { key: 'constructor.x', width: 'full' }, { key: 'nowhere.y', width: 'full' }, { width: '1/2' }] }, { id: 'one', name: 'Again', category: 'economy', layout: 'flex', entries: [] }, { id: 'Bad Id', name: 'Bad', category: 'economy', layout: 'flex', entries: [] }, { id: 'two', name: '', category: 'economy', layout: 'flex', entries: [] }, { id: 'three', name: 'Three', category: 'nowhere', layout: 'grid' }] }
      assert.deepEqual(sections.customRecordIn(stored), { version: 2, categories: [], pages: [{ id: 'one', name: 'Mine', category: 'economy', icon: null, layout: 'masonry', entries: [{ key: 'finances.sources', width: '1/3', startsFolded: true, title: 'Sources', pins: { a: 'x', b: '2' } }, { key: 'finances.gone', width: 'full', startsFolded: false, title: 'finances.gone' }] }, { id: 'three', name: 'Three', category: 'command', icon: null, layout: 'flex', entries: [] }] }, 'the record made whole')
      assert.deepEqual(sections.customRecordIn({ version: 3, pages: [{ id: 'one', name: 'One', entries: [] }] }).pages, [], 'a record of another version')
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

      const boxed = { ...page, entries: [{ key: 'finances.sources', width: '2/3' }, { kind: 'container', id: 'box', width: '1/3', layout: 'column', entries: [{ key: 'finances.treasury', width: 'full' }, { key: 'lagrange.stabilisation-ships', width: 'full' }] }] }

      assert.deepEqual(sections.mountsOf(boxed).map(({ route, keys }) => ({ route, keys })), [{ route: '/finances', keys: ['finances.sources', 'finances.treasury'] }, { route: '/lagrange', keys: ['lagrange.stabilisation-ships'] }], 'the mounts of a page with a container: one per page, a container\'s sections in their place')
    },
  },
  {
    id: 'migrate',
    name: 'migrate: a record of version 1 reads as version 2, with no category and no icon',
    run: async ({ sections }) => {
      const v1 = { version: 1, pages: [{ id: 'old', name: 'Old', category: 'logistics', layout: 'flex', entries: [{ key: 'logistics.fuel-balance', width: '1/2', startsFolded: false, title: 'Fuel balance per year' }] }] }

      assert.deepEqual(sections.customRecordIn(v1), { version: 2, categories: [], pages: [{ id: 'old', name: 'Old', category: 'logistics', icon: null, layout: 'flex', entries: [{ key: 'logistics.fuel-balance', width: '1/2', startsFolded: false, title: 'Fuel balance per year' }] }] }, 'the record of version 1 as version 2')
      assert.deepEqual(sections.customRecordIn({ ...v1, categories: [{ id: 'cat-a', name: 'A', icon: null }] }).categories, [], 'a record of version 1 has no categories, whatever it holds')
    },
  },
  {
    id: 'record-v2',
    name: 'record-v2: custom categories, icons, containers and strips are made whole, a key or id held once in the page',
    run: async ({ sections }) => {
      const stored = {
        version: 2,
        categories: [{ id: 'cat-a', name: ' Fleet ', icon: 'mdi-rocket-outline' }, { id: 'economy', name: 'Taken', icon: null }, { id: 'cat-a', name: 'Again', icon: null }, { id: 'cat-b', name: '', icon: null }, { id: 'cat-c', name: 'C', icon: 'fa-ship' }],
        pages: [
          { id: 'p', name: 'P', category: 'cat-a', icon: 'mdi-fuel', layout: 'flex', entries: [{ key: 'finances.sources', width: '1/2' }, { kind: 'container', id: 'box', width: '1/3', layout: 'diagonal', entries: [{ key: 'finances.sources', width: 'full' }, { key: 'finances.treasury', width: '1/2' }, { kind: 'container', id: 'inner', entries: [] }, { kind: 'tiles', id: 'strip', width: 'full', tiles: [{ key: 'logistics.fuelStock', title: 'Fuel stock' }, { key: 'logistics.fuelStock', title: 'Again' }, { key: 'settings.anything', title: 'App' }, { key: 'nowhere.hook', title: 'None' }] }] }, { kind: 'container', id: 'box', width: 'full', layout: 'row', entries: [] }, { kind: 'tiles', id: 'strip', width: 'full', tiles: [] }, { kind: 'mystery', key: 'finances.cycles' }] },
          { id: 'q', name: 'Q', category: 'cat-b', icon: 'mdi-Not An Icon', layout: 'flex', entries: [] },
        ],
      }

      assert.deepEqual(sections.customRecordIn(stored), {
        version: 2,
        categories: [{ id: 'cat-a', name: 'Fleet', icon: 'mdi-rocket-outline' }, { id: 'cat-c', name: 'C', icon: null }],
        pages: [
          { id: 'p', name: 'P', category: 'cat-a', icon: 'mdi-fuel', layout: 'flex', entries: [{ key: 'finances.sources', width: '1/2', startsFolded: false, title: 'finances.sources' }, { kind: 'container', id: 'box', width: '1/3', layout: 'column', entries: [{ key: 'finances.treasury', width: '1/2', startsFolded: false, title: 'finances.treasury' }, { kind: 'tiles', id: 'strip', width: 'full', tiles: [{ key: 'logistics.fuelStock', title: 'Fuel stock' }] }] }] },
          { id: 'q', name: 'Q', category: 'command', icon: null, layout: 'flex', entries: [] },
        ],
      }, 'the record made whole')
    },
  },
  {
    id: 'container-ops',
    name: 'container-ops: a section moves into a container, within it and out of it, and a container is removed with or without its sections',
    run: async ({ sections }) => {
      const s = (key) => ({ key, width: 'full', startsFolded: false, title: key })
      const page = { id: 'p', name: 'P', category: 'command', icon: null, layout: 'flex', entries: [s('finances.sources'), { kind: 'container', id: 'box', width: '1/3', layout: 'column', entries: [s('finances.treasury')] }, s('finances.cycles')] }
      const shape = (one) => one.entries.map((entry) => (entry.kind === 'container' ? `${entry.id}[${entry.entries.map((child) => child.key).join(' ')}]` : entry.key))
      const into = sections.withEntryInContainer(page, 'finances.cycles', 'box')
      const up = sections.withEntryMoved(into, 'finances.cycles', -1)
      const out = sections.withEntryOutOfContainer(up, 'finances.treasury')

      assert.deepEqual(shape(into), ['finances.sources', 'box[finances.treasury finances.cycles]'], 'a section moved into the container, last')
      assert.deepEqual(shape(up), ['finances.sources', 'box[finances.cycles finances.treasury]'], 'moved up within the container')
      assert.deepEqual(shape(out), ['finances.sources', 'box[finances.cycles]', 'finances.treasury'], 'moved out, right after the container')
      assert.deepEqual(shape(sections.withEntryInContainer(page, 'box', 'box')), shape(page), 'a container is not put in a container')
      assert.deepEqual([shape(sections.withoutContainer(up, 'box', true)), shape(sections.withoutContainer(up, 'box', false))], [['finances.sources', 'finances.cycles', 'finances.treasury'], ['finances.sources']], 'a container removed keeping its sections, and with them')

      const added = sections.withNewContainer(page, 1000)

      assert.deepEqual(added.entries[3], { kind: 'container', id: `box-${(1000).toString(36)}`, width: 'full', layout: 'column', entries: [] }, 'a new container, empty, last')
    },
  },
  {
    id: 'tile-mounts',
    name: 'tile-mounts: a strip\'s tiles mount their pages under their row\'s view, with the sections of the same page and view; a removed tile mounts nothing',
    run: async ({ sections }) => {
      const page = { id: 'p', name: 'P', category: 'economy', layout: 'flex', entries: [{ kind: 'tiles', id: 'strip-a', width: 'full', tiles: [{ key: 'production.jobs', title: 'Jobs' }, { key: 'shipyards.free-slipways', title: 'Free slipways' }, { key: 'production.gone', title: 'Gone' }] }, { kind: 'container', id: 'box', width: '1/2', layout: 'column', entries: [{ kind: 'tiles', id: 'strip-b', width: 'full', tiles: [{ key: 'colony-outlook.population', title: 'Population' }] }] }, { key: 'production.completions', width: '1/2' }, { key: 'shipyards.yards', width: 'full' }] }

      assert.deepEqual(sections.mountsOf(page).map(({ route, pins, views, keys, tiles }) => ({ route, pins, views, keys, tiles })), [
        { route: '/production', pins: {}, views: {}, keys: ['production.completions'], tiles: ['production.jobs'] },
        { route: '/shipyards', pins: { view: 'yards' }, views: { view: 'yards' }, keys: ['shipyards.yards'], tiles: ['shipyards.free-slipways'] },
        { route: '/colony-outlook', pins: {}, views: {}, keys: [], tiles: ['colony-outlook.population'] },
      ], 'the mounts')

      const cells = sections.cellsOf(page)
      const strip = (cell) => [cell.kind, cell.key, cell.tiles.map((tile) => `${tile.key} ${tile.mount} ${JSON.stringify(tile.pins)}`)]

      assert.deepEqual([strip(cells[0]), cells[1].cells.map(strip)], [['tiles', 'tiles:strip-a', ['production.jobs production?{} {}', 'shipyards.free-slipways shipyards?{"view":"yards"} {"view":"yards"}', 'production.gone null {}']], [['tiles', 'tiles:strip-b', ['colony-outlook.population colony-outlook?{} {}']]]], 'the cells of the strips, on the page and in the container')
    },
  },
  {
    id: 'strip-ops',
    name: 'strip-ops: a strip is added, takes a tile once under its label, moves and drops a tile, and moves into a container',
    run: async ({ sections }) => {
      const base = { id: 'p', name: 'P', category: 'economy', icon: null, layout: 'flex', entries: [{ kind: 'container', id: 'box', width: '1/2', layout: 'column', entries: [] }] }
      const added = sections.withNewStrip(base, 1000)
      const id = `tiles-${(1000).toString(36)}`
      const tiles = (one) => one.entries.flatMap((entry) => (entry.kind === 'container' ? entry.entries : [entry])).find((entry) => entry.id === id).tiles.map((tile) => `${tile.key} ${tile.title}`)
      const filled = ['production.jobs', 'logistics.fuelPerYear', 'production.jobs', 'production.nowhere'].reduce((one, key) => sections.withTileAdded(one, id, key), added)
      const moved = sections.withTileMoved(filled, id, 'logistics.fuelPerYear', -1)
      const dropped = sections.withoutTile(moved, id, 'production.jobs')
      const boxed = sections.withEntryInContainer(dropped, id, 'box')

      assert.deepEqual(added.entries[1], { kind: 'tiles', id, width: 'full', tiles: [] }, 'a new strip, empty, last')
      assert.deepEqual([tiles(filled), tiles(moved), tiles(dropped)], [['production.jobs Jobs', 'logistics.fuelPerYear Fuel per year'], ['logistics.fuelPerYear Fuel per year', 'production.jobs Jobs'], ['logistics.fuelPerYear Fuel per year']], 'the tiles after adding (one twice, one unknown), moving up and removing')
      assert.deepEqual([boxed.entries.length, boxed.entries[0].entries.map((entry) => entry.id)], [1, [id]], 'the strip moved into the container')
    },
  },
  {
    id: 'categories',
    name: 'categories: a custom category is made, renamed and deleted when empty, and listed in the navigation with its icon after the app\'s',
    run: async ({ sections }) => {
      const empty = sections.customRecordIn({ version: 2, categories: [], pages: [] })
      const id = sections.newCategoryId(empty, 5000)
      const made = sections.withCustomCategory(empty, { id, name: 'Fleet', icon: 'mdi-rocket-outline' })
      const renamed = sections.withCustomCategory(made, { id, name: 'Fleet desk', icon: 'mdi-rocket-outline' })
      const used = sections.withCustomPage(renamed, { id: 'p', name: 'P', category: id, icon: 'mdi-fuel', layout: 'flex', entries: [] })
      const plain = sections.withCustomPage(used, { id: 'r', name: 'R', category: 'economy', icon: null, layout: 'flex', entries: [] })

      assert.deepEqual(renamed.categories, [{ id, name: 'Fleet desk', icon: 'mdi-rocket-outline' }], 'made and renamed')
      assert.equal(sections.withoutCustomCategory(used, id), null, 'a category in use is not deleted')
      assert.deepEqual(sections.withoutCustomCategory(renamed, id).categories, [], 'an empty category is deleted')
      assert.deepEqual(sections.navCategoriesOf(used).map((one) => `${one.id} ${one.icon}`).slice(-2), ['design mdi-pencil-ruler', `${id} mdi-rocket-outline`], 'the navigation lists the custom category last, with its icon')
      assert.deepEqual(sections.customNavEntries(plain).map((one) => [one.section, one.icon, one.categoryTitle]), [[id, 'mdi-fuel', 'Fleet desk'], ['economy', sections.DEFAULT_PAGE_ICON, null]], 'the custom pages in the navigation, with their icons')
    },
  },
  {
    id: 'keep-v1',
    name: 'keep-v1: the first save over a stored record of version 1 keeps it unchanged under customPagesV1, once, never overwritten',
    run: async ({ sections }) => {
      // A settings store as the app's `config` answers: `get` and `set` by key, each value kept as a copy.
      const configOf = (values) => {
        const held = JSON.parse(JSON.stringify(values))

        return { held, get: (key) => (key in held ? JSON.parse(JSON.stringify(held[key])) : undefined), set: (key, value) => { held[key] = JSON.parse(JSON.stringify(value)) } }
      }
      const v1 = { version: 1, pages: [{ id: 'old', name: 'Old', category: 'logistics', layout: 'flex', entries: [{ key: 'logistics.fuel-balance', width: '1/2', startsFolded: false, title: 'Fuel balance per year' }], extra: 'kept as stored' }] }
      const page = (name) => ({ id: 'old', name, category: 'logistics', icon: null, layout: 'flex', entries: [] })
      const fresh = configOf({ customPages: v1 })

      sections.saveCustomPages(fresh, { version: 2, categories: [], pages: [page('First')] })
      sections.saveCustomPages(fresh, { version: 2, categories: [], pages: [page('Second')] })

      const kept = configOf({ customPages: v1, customPagesV1: { version: 1, pages: [] } })
      const v2 = configOf({ customPages: { version: 2, categories: [], pages: [] } })

      sections.saveCustomPages(kept, { version: 2, categories: [], pages: [page('First')] })
      sections.saveCustomPages(v2, { version: 2, categories: [], pages: [page('First')] })

      assert.deepEqual([fresh.held.customPagesV1, fresh.held.customPages.pages.map((one) => one.name)], [v1, ['Second']], 'after two saves over a record of version 1: the record kept as it was, and the record written')
      assert.deepEqual([kept.held.customPagesV1, 'customPagesV1' in v2.held], [{ version: 1, pages: [] }, false], 'a kept record is never overwritten, and a record of version 2 is not kept')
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

  await server.warm(chrome, { routes: ['/finances', '/logistics', '/colony-outlook', '/minerals', '/production', '/commanders', '/lagrange', ROWS] })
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

// In the page: the bounding box of each drawn cell and container, by key (`container:<id>` for a container's cell, `in:<id>` for the grid inside it).
const BOXES_STATE = () => {
  const box = (element) => {
    const rect = element.getBoundingClientRect()

    return { left: Math.round(rect.left), right: Math.round(rect.right), top: Math.round(rect.top), bottom: Math.round(rect.bottom), drawn: rect.height > 0 }
  }
  const grid = document.querySelector('[data-custom-grid]')
  const cells = grid ? Object.fromEntries([...grid.querySelectorAll('[data-cell]')].map((cell) => [cell.dataset.cell, { ...box(cell), section: Boolean(cell.querySelector(`[data-section="${cell.dataset.cell}"]`)) }])) : {}
  const containers = grid ? Object.fromEntries([...grid.querySelectorAll('[data-custom-container]')].map((one) => [`in:${one.dataset.customContainer}`, box(one)])) : {}

  return { ...cells, ...containers }
}

// In the page: each rail item's label and icon, in order, and in the Ctrl+K palette the icon drawn beside each custom page.
const RAIL = () => [...document.querySelectorAll('.rail .rail__item')].map((item) => ({ label: item.querySelector('.rail__label').textContent.trim(), icon: [...item.querySelector('.v-icon').classList].find((name) => name.startsWith('mdi-') && name !== 'mdi') || null }))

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
        const hosted = [...document.querySelectorAll('[data-custom-mounts] > *')].map((element) => element.__vue__ && (element.__vue__.host ? element.__vue__ : element.__vue__.$parent)).find((one) => one && one.host && one.host.route === '/logistics')
        const vm = hosted ? hosted.host.state.vm : null

        // A fault that leaves the page unmounted leaves the view unread.
        if (!vm) return 'unmounted'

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
      // A fault that keeps the checklist from being drawn leaves it unread (null), and the checks that read it fail by that value.
      const checklist = await page.waitForSelector('[data-section="log.checklist"] [data-diagnostic-toggle]', { timeout: LIMIT }).then(() => true, () => false)

      seen.checklistOpen = checklist ? await page.evaluate(() => document.querySelector('[data-section="log.checklist"] [data-diagnostic-toggle]').getAttribute('aria-expanded')) : null
      if (checklist) await page.click('[data-section="log.checklist"] [data-diagnostic-toggle]')
      await quiet(page)
      seen.checklistAfter = await page.evaluate(CUSTOM_STATE)
      await page.setViewportSize({ width: 1000, height: 900 })
      await quiet(page)
      seen.narrow = await page.evaluate(CUSTOM_STATE)
      // The page holds the Game Log's checklist alone; then its Ground battles as well, and the stored page is put back.
      // The rows arrive with the page's own read; what must not happen after that is seen after a wait.
      await page.waitForFunction(`Object.values((${LOG_READERS})()).every((reader) => reader.rows)`, null, { timeout: LIMIT }).catch(() => {})
      await quiet(page)
      seen.logReaders = [await page.evaluate(LOG_READERS)]
      const kept = await page.evaluate(async () => {
        const { $store } = window.$app
        const own = $store.getters['sections/customPage']('smoke-columns')

        await $store.dispatch('sections/putCustomPage', { ...own, entries: [...own.entries, { key: 'log.ground', width: '1/2', startsFolded: false, title: 'Ground battles' }] })

        return own
      })

      // A reading that never comes fails the check by its value.
      await page.waitForFunction(`(${LOG_READERS})()['log.ground']?.read`, null, { timeout: LIMIT }).catch(() => {})
      seen.logReaders.push(await page.evaluate(LOG_READERS))
      await page.evaluate((own) => window.$app.$store.dispatch('sections/putCustomPage', own), kept)
      await page.close()
    }

    if (parts.includes('boxes')) {
      const page = await open('/finances')

      await plant(page)
      await go(page, BOXES)
      // The sections drawn: each container's two sections, and the Roster.
      await page.waitForFunction(() => ['commanders.roster', 'logistics.fuel-balance', 'lagrange.stabilisation-ships', 'finances.treasury', 'finances.sources'].every((key) => document.querySelector(`[data-custom-grid] [data-cell="${key}"] [data-section="${key}"]`)), null, { timeout: LIMIT }).catch(() => {})
      await quiet(page)
      seen.boxes = await page.evaluate(BOXES_STATE)
      seen.rail = await page.evaluate(RAIL)
      await page.keyboard.press('Control+k')
      await page.waitForSelector('.page-palette', { timeout: 10000 }).catch(() => {})
      await page.keyboard.type('Fixture containers')
      await quiet(page)
      seen.palette = await page.evaluate(() => {
        const row = [...document.querySelectorAll('.page-palette__row')].find((one) => one.querySelector('.page-palette__name').textContent.trim() === 'Fixture containers')
        const icon = row && row.querySelector('.page-palette__icon .v-icon')

        return { icon: icon ? [...icon.classList].find((name) => name.startsWith('mdi-') && name !== 'mdi') || null : null, category: row ? row.querySelector('.page-palette__section').textContent.trim() : null }
      })
      await page.keyboard.press('Escape')
      await page.close()
    }

    if (parts.includes('tiles')) {
      const page = await open('/finances')
      const live = () => document.querySelectorAll('[data-custom-grid] [data-strip-tile]').length > 0 && !document.querySelector('[data-custom-grid] [data-strip-state="loading"]')

      seen.tileOwn = {}

      for (const [key, [hook, route]] of Object.entries(TILE_SOURCES)) {
        await go(page, route)
        seen.tileOwn[key] = await page.evaluate((one) => { const element = document.querySelector(`.v-main [data-tile="${one}"]`); return element ? element.textContent.trim() : null }, hook)
      }

      await plant(page)
      await go(page, TILES)
      await page.waitForFunction(live, null, { timeout: LIMIT }).catch(() => {})
      seen.strips = await page.evaluate(() => [...document.querySelectorAll('[data-custom-grid] [data-strip-tile]')].map((tile) => {
        const value = tile.querySelector('[data-tile]')
        const link = tile.querySelector('[data-tile-link]')
        const box = tile.closest('[data-custom-container]')

        return { key: tile.dataset.stripTile, strip: tile.closest('[data-custom-strip]').dataset.customStrip, container: box ? box.dataset.customContainer : null, state: tile.dataset.stripState || null, label: tile.querySelector('.caption').textContent.trim(), value: value ? value.textContent.trim() : null, href: link ? decodeURIComponent(link.getAttribute('href')) : null }
      }))
      // The editor: the first strip's tiles opened, one moved left, one removed and one picked; then a new strip moved into the container.
      const stored = () => page.evaluate(() => (window.$app.$store.getters.config.get('customPages').pages.find((one) => one.id === 'smoke-tiles') || null))

      seen.stripClicks = [await press(page, '[data-custom-edit]'), await press(page, '[data-custom-strip-row="strip-top"] [data-custom-strip-open]'), await press(page, '[data-custom-tile-row="logistics.fuelPerYear"] [data-custom-tile-up]'), await press(page, '[data-custom-tile-row="shipyards.free-slipways"] [data-custom-tile-remove]')]
      if (await page.locator('input[data-custom-add-tile]').count()) {
        await page.click('input[data-custom-add-tile]')
        await page.keyboard.type('Survey capacity')
        await page.waitForSelector('.v-autocomplete__content .v-list-item', { timeout: 10000 }).catch(() => {})
        await page.click('.v-autocomplete__content .v-list-item').catch(() => {})
        await quiet(page)
      }
      const pickShown = () => page.evaluate(() => { const input = document.querySelector('input[data-custom-add-tile]'); return input ? input.value : null })

      seen.tilePickLeft = await pickShown()
      seen.stripEdited = await stored()
      // The picked tile taken off again is offered again: a picker that kept its pick would show it as chosen.
      seen.stripClicks.push(await press(page, '[data-custom-tile-row="survey-progress.capacity"] [data-custom-tile-remove]'))
      seen.tilePickAfter = await pickShown()
      seen.stripClicks.push(await press(page, '[data-custom-add-strip]'))

      const made = (await stored()).entries.map((entry) => entry.id).filter((id) => id && id.startsWith('tiles-'))[0] || 'missing'

      seen.stripClicks.push(await press(page, `[data-custom-strip-row="${made}"] [data-custom-row-into]`), await press(page, '[data-custom-into="box-tiles"]'))
      seen.stripMoved = { made, page: await stored() }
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
        // A container added, Income and spending by source moved into it and out again, the container removed keeping its sections, and the order put back.
        seen.containerClicks = [await press(page, '[data-custom-add-container]')]
        seen.containerAdded = await page.evaluate(CUSTOM_STATE)
        seen.containerClicks.push(await press(page, '[data-custom-row="finances.sources"] [data-custom-row-into]'), await press(page, '.menuable__content__active [data-custom-into]'))
        seen.containerInto = await page.evaluate(CUSTOM_STATE)
        seen.containerClicks.push(await press(page, '[data-custom-row="finances.sources"] [data-custom-row-out]'))
        seen.containerOut = await page.evaluate(CUSTOM_STATE)
        seen.containerClicks.push(await press(page, '[data-custom-container-row] [data-custom-row-remove]'), await press(page, '[data-custom-container-keep]'))
        seen.containerRemoved = await page.evaluate(CUSTOM_STATE)
        await press(page, '[data-custom-row="finances.sources"] [data-custom-row-up]')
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

          // Production opens when a race is picked and can be left before it reads anything. What it reads is shared with the pages counted here, so it is loaded in full in every window: a count from an empty cache is not compared with one from a filled cache.
          await go(page, '/production')
          await go(page, '/about')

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
    id: 'log-readers',
    part: 'hosted',
    name: 'log-readers: a section of the Game Log that works through its messages does so on a custom page that holds it, and not on one that holds another section of the page',
    run: async (_modules, seen) => {
      const idle = { rows: true, read: false }

      assert.deepEqual(seen.logReaders, [{ 'log.ground': idle, 'log.combat': idle }, { 'log.ground': { rows: true, read: true }, 'log.combat': idle }], 'with the checklist alone on the page, and with Ground battles as well')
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
    id: 'container-column',
    part: 'boxes',
    name: 'container-column: a stacked 1/3 container draws its two sections one above the other inside its cell, to the right of the 2/3 Roster',
    run: async (_modules, seen) => {
      const { boxes } = seen
      const roster = boxes['commanders.roster']
      const cell = boxes['container:box-side']
      const fuel = boxes['logistics.fuel-balance']
      const ships = boxes['lagrange.stabilisation-ships']
      const inside = (one) => Boolean(one && cell) && one.left >= cell.left - 1 && one.right <= cell.right + 1 && one.top >= cell.top - 1 && one.bottom <= cell.bottom + 1

      assert.deepEqual([roster && roster.section, fuel && fuel.section, ships && ships.section], [true, true, true], 'the three sections drawn')
      assert.deepEqual([cell.left >= roster.right, Math.abs(cell.top - roster.top) <= 2], [true, true], `the container beside the Roster (roster ${JSON.stringify(roster)}, container ${JSON.stringify(cell)})`)
      assert.deepEqual([inside(fuel), inside(ships), Math.abs(fuel.left - ships.left) <= 2, ships.top >= fuel.bottom], [true, true, true, true], `the two sections stacked inside the container (fuel ${JSON.stringify(fuel)}, ships ${JSON.stringify(ships)}, container ${JSON.stringify(cell)})`)
    },
  },
  {
    id: 'container-row',
    part: 'boxes',
    name: 'container-row: a side-by-side container draws its two halves next to each other inside its cell',
    run: async (_modules, seen) => {
      const { boxes } = seen
      const cell = boxes['container:box-row']
      const left = boxes['finances.treasury']
      const right = boxes['finances.sources']
      const inside = (one) => Boolean(one && cell) && one.left >= cell.left - 1 && one.right <= cell.right + 1 && one.top >= cell.top - 1

      assert.deepEqual([left && left.section, right && right.section], [true, true], 'the two sections drawn')
      assert.deepEqual([inside(left), inside(right), Math.abs(left.top - right.top) <= 2, right.left >= left.right, Math.abs((left.right - left.left) - (right.right - right.left)) <= 2], [true, true, true, true, true], `the two halves side by side inside the container (treasury ${JSON.stringify(left)}, sources ${JSON.stringify(right)}, container ${JSON.stringify(cell)})`)
    },
  },
  {
    id: 'category-rail',
    part: 'boxes',
    name: 'category-rail: a custom category is drawn in the rail after the app\'s with its icon, and a custom page\'s own icon in the palette',
    run: async (_modules, seen) => {
      const custom = seen.rail.findIndex((one) => one.label === 'Fleet desk')
      const design = seen.rail.findIndex((one) => one.label === 'Design')

      assert.deepEqual([custom > design, custom >= 0 ? seen.rail[custom].icon : null], [true, 'mdi-rocket-launch-outline'], `the rail (${seen.rail.map((one) => one.label).join(', ')})`)
      assert.deepEqual(seen.palette, { icon: 'mdi-fuel', category: 'Fleet desk' }, 'the page in the palette')
    },
  },
  {
    id: 'strip-figures',
    part: 'tiles',
    name: 'strip-figures: each picked tile shows the value its own page shows, and links to the page under its view',
    run: async (_modules, seen) => {
      const tile = (key) => seen.strips.find((one) => one.key === key) || {}
      const keys = Object.keys(TILE_SOURCES)

      assert.deepEqual(keys.map((key) => seen.tileOwn[key] !== null), keys.map(() => true), `the values read on the pages (${JSON.stringify(seen.tileOwn)})`)
      assert.deepEqual(keys.map((key) => [tile(key).state, tile(key).value]), keys.map((key) => [null, seen.tileOwn[key]]), 'the tiles of the strips against their pages')
      assert.deepEqual(keys.map((key) => tile(key).href), keys.map((key) => `#${TILE_SOURCES[key][1]}`), 'the links of the tiles')
    },
  },
  {
    id: 'strip-removed',
    part: 'tiles',
    name: 'strip-removed: a tile whose hook no longer exists shows its stored title as removed',
    run: async (_modules, seen) => {
      const tile = seen.strips.find((one) => one.key === 'production.retired-tile') || {}

      assert.deepEqual([tile.state, tile.label, tile.href], ['removed', 'A tile since removed', null], 'the removed tile')
    },
  },
  {
    id: 'strip-container',
    part: 'tiles',
    name: 'strip-container: a strip in a container draws its tiles there',
    run: async (_modules, seen) => {
      assert.deepEqual(seen.strips.map((one) => `${one.key} ${one.strip} ${one.container}`), ['production.jobs strip-top null', 'logistics.fuelPerYear strip-top null', 'shipyards.free-slipways strip-top null', 'colony-outlook.population strip-inner box-tiles', 'production.retired-tile strip-inner box-tiles'], 'each tile drawn, its strip and its container')
    },
  },
  {
    id: 'strip-edit',
    part: 'tiles',
    name: 'strip-edit: a tile moved, removed and picked, and a strip added and moved into a container, are stored; the picker is empty again',
    run: async (_modules, seen) => {
      const top = (seen.stripEdited.entries.find((entry) => entry.id === 'strip-top') || { tiles: [] }).tiles.map((tile) => tile.key)
      const box = seen.stripMoved.page.entries.find((entry) => entry.id === 'box-tiles') || { entries: [] }

      assert.deepEqual(seen.stripClicks, [true, true, true, true, true, true, true, true], 'the controls pressed')
      assert.deepEqual([top, seen.tilePickLeft, seen.tilePickAfter], [['logistics.fuelPerYear', 'production.jobs', 'survey-progress.capacity'], '', ''], 'the first strip\'s tiles, and the picker after the pick and after the picked tile is taken off again')
      assert.deepEqual(box.entries.map((entry) => entry.id), ['strip-inner', seen.stripMoved.made], 'the container after the new strip moved in')
    },
  },
  {
    id: 'container-edit',
    part: 'create',
    name: 'container-edit: a container added, a section moved into it and out of it, and the container removed keeping its sections, are each stored',
    run: async (_modules, seen) => {
      const shape = (state) => {
        const one = state.record ? state.record.pages[state.record.pages.length - 1] : { entries: [] }

        return one.entries.map((entry) => (entry.kind === 'container' ? `[${entry.entries.map((child) => child.key).join(' ')}]` : entry.key))
      }

      assert.deepEqual(seen.containerClicks, [true, true, true, true, true, true], 'the controls pressed')
      assert.deepEqual([shape(seen.containerAdded), shape(seen.containerInto), shape(seen.containerOut), shape(seen.containerRemoved)], [['finances.sources', 'finances.treasury', '[]'], ['finances.treasury', '[finances.sources]'], ['finances.treasury', '[]', 'finances.sources'], ['finances.treasury', 'finances.sources']], 'the page after each step')
      assert.equal(seen.containerInto.cells.some((one) => one.key === 'finances.sources' && one.drawn), true, 'the section is drawn inside the container')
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
  { name: 'a repeated key is kept', target: 'sections', from: 'return one && !keys.has(one.key) && keys.add(one.key) ? one : null', to: 'return one', fails: ['record'] },
  { name: 'a focus wins over the view', target: 'sections', from: 'return pinsIn({ ...(entry.pins || {}), ...view })', to: 'return pinsIn({ ...view, ...(entry.pins || {}) })', fails: ['mounts'] },
  { name: 'every section mounts its page', target: 'sections', from: 'const mountIdOf = (name, pins) => `$' + '{name}?$' + '{JSON.stringify(pins)}`', to: 'let mounted = 0\nconst mountIdOf = (name, pins) => `$' + '{name}?$' + '{JSON.stringify(pins)}#$' + '{mounted++}`', fails: ['shared-mount'] },
  { name: 'the hosted page ignores its host', target: 'registry', from: '  if (vm.sectionHost) {\n    vm.sectionHost.register(key, vm)\n  } else {\n    Vue.set(sectionRegistry.sections, key, vm)\n  }', to: '  Vue.set(sectionRegistry.sections, key, vm)', fails: ['same-figures'] },
  { name: 'a cell drops its page\'s root class', target: 'custom', from: "rootClass: host ? host.state.rootClass : ''", to: "rootClass: ''", fails: ['same-figures'] },
  { name: 'a removed key draws an empty cell', target: 'custom', from: "if (!cell.mount) return [note('removed',", to: "if (!cell.mount) return []\n      if (false) return [note('removed',", fails: ['removed'] },
  { name: 'reads are filed under the custom page', target: 'loadState', from: 'inputsPage: this.sectionHost ? this.sectionHost.route : this.$route ? this.$route.path : null,', to: 'inputsPage: this.$route ? this.$route.path : null,', fails: ['route-filing'] },
  { name: 'a hosted page follows its focus onto the route', target: 'deepLink', from: 'return !this.sectionHost && this.$route.path === this.linkPath', to: 'return this.$route.path === this.linkPath', fails: ['deep-link-isolation'] },
  { name: 'a pinned view is stored', target: 'persisted', from: '        this.$_persistedView[name] = serialised(value)\n\n        return [name, value]', to: '        this.$_persistedView[name] = serialised(value)\n        this.$store.getters.config.set(this.persistedViewKey(name, prefix), value)\n\n        return [name, value]', fails: ['pinned-view'] },
  { name: 'the source lines show while viewed', target: 'custom', from: 'const source = this.editing ? [', to: 'const source = true ? [', fails: ['source-lines'] },
  { name: 'an unknown page\'s key is kept', target: 'sections', from: "if (!isObject(entry) || entry.kind !== undefined || typeof entry.key !== 'string' || !isPage(pageOfKey(entry.key))) return null", to: "if (!isObject(entry) || entry.kind !== undefined || typeof entry.key !== 'string' || !entry.key) return null", fails: ['record'] },
  { name: 'the outlet drops the host', target: 'outlet', from: 'sectionHost: this.section.sectionHost || null', to: 'sectionHost: null', fails: ['outlet-host'] },
  { name: 'a pinned field set by a control is stored', target: 'persisted', from: '        if (this.pinnedView(name)) return\n', to: '', fails: ['pinned-view'] },
  { name: 'the checklist folds under its page\'s key', target: 'log', from: "key: this.sectionHost ? this.sectionHost.foldKey('log.checklist') : 'log.checklist'", to: "key: 'log.checklist'", fails: ['own-fold'] },
  { name: 'a fold choice keeps the fold by hand', target: 'custom', from: "      if ('startsFolded' in fields) this.$store.dispatch('sections/unfold', this.foldKeyOf(key))\n", to: '', fails: ['fold-choice'] },
  { name: 'a removed section keeps its fold by hand', target: 'custom', from: "      this.$store.dispatch('sections/unfold', this.foldKeyOf(row.id))\n", to: '', fails: ['fold-removed'] },
  { name: 'the widths are ignored', target: 'custom', from: ': this.layoutCellOf(cell, this.wide ? SHARE[cell.width] : 1)', to: ': this.layoutCellOf(cell, this.wide ? 1 / 2 : 1)', fails: ['widths'] },
  { name: 'the layout is ignored', target: 'custom', from: ':layout="customPage.layout"', to: 'layout="flex"', fails: ['layout'] },
  { name: 'narrow windows keep the widths', target: 'custom', from: ': this.layoutCellOf(cell, this.wide ? SHARE[cell.width] : 1)', to: ': this.layoutCellOf(cell, SHARE[cell.width])', fails: ['narrow'] },
  { name: 'a new page is not opened', target: 'dialog', from: "      this.$router.push({ path: '/custom', query: { page: page.id } })\n", to: '', fails: ['create'] },
  { name: 'a width change is not stored', target: 'custom', from: ':label="row.depth ? \'Width in the container\' : \'Width\'" dense outlined hide-details class="custom-editor__width" data-custom-row-width @change="(width) => changeEntry(row.id, { width })"', to: ':label="row.depth ? \'Width in the container\' : \'Width\'" dense outlined hide-details class="custom-editor__width" data-custom-row-width @change="() => {}"', fails: ['edit'] },
  { name: 'custom pages are not read again', target: 'store', from: "    commit('setCustom', storedCustomPages(rootGetters.config))\n", to: '', fails: ['reload'] },
  { name: 'a race switch drops the custom pages', target: 'custom', from: "customPage () { return this.$store.getters['sections/customPage'](this.pageId) },", to: "customPage () { return this.$store.getters.RaceID === 789 ? null : this.$store.getters['sections/customPage'](this.pageId) },", fails: ['race-switch'] },
  { name: 'a record of version 1 reads as empty', target: 'sections', from: 'isObject(stored) && (stored.version === 1 || stored.version === CUSTOM_VERSION)', to: 'isObject(stored) && stored.version === CUSTOM_VERSION', fails: ['migrate'] },
  { name: 'a container keeps a container', target: 'sections', from: 'entries: (Array.isArray(entry.entries) ? entry.entries : []).map(inner).filter(Boolean) }', to: 'entries: (Array.isArray(entry.entries) ? entry.entries : []).map(outer).filter(Boolean) }', fails: ['record-v2'] },
  { name: 'an icon not spelled as a class of the font is kept', target: 'sections', from: 'return { id: one.id, name: one.name.trim(), icon: isIcon(one.icon) ? one.icon : null }', to: 'return { id: one.id, name: one.name.trim(), icon: one.icon || null }', fails: ['record-v2'] },
  { name: 'a section moved into a container is lost', target: 'sections', from: '{ ...other, entries: [...other.entries, entry] }', to: '{ ...other, entries: other.entries }', fails: ['container-ops', 'container-edit'] },
  { name: 'a section moved out of a container is lost', target: 'sections', from: 'entries.splice(place.index, 1, { ...container, entries: container.entries.filter((_child, index) => index !== place.inner) }, entry)', to: 'entries.splice(place.index, 1, { ...container, entries: container.entries.filter((_child, index) => index !== place.inner) })', fails: ['container-ops', 'container-edit'] },
  { name: 'a removed container takes its sections', target: 'sections', from: '(keep ? entry.entries : [])', to: '[]', fails: ['container-ops'] },
  { name: 'a category in use is deleted', target: 'sections', from: 'export const withoutCustomCategory = (record, id) => (record.pages.some((one) => one.category === id) ? null :', to: 'export const withoutCustomCategory = (record, id) => (false ? null :', fails: ['categories'] },
  { name: 'a stacked container sets its sections side by side', target: 'custom', from: "container.layout === 'row' && this.wide ? SHARE[cell.width] : 1", to: 'this.wide ? 1 / 2 : 1', fails: ['container-column'] },
  { name: 'a side-by-side container stacks its sections', target: 'custom', from: "container.layout === 'row' && this.wide ? SHARE[cell.width] : 1", to: '1', fails: ['container-row'] },
  { name: 'a custom category is not in the rail', target: 'sections', from: 'export const navCategoriesOf = (record) => [...SECTIONS.map((one) => ({ ...one, custom: false })), ...customCategoriesOf(record)]', to: 'export const navCategoriesOf = () => SECTIONS.map((one) => ({ ...one, custom: false }))', fails: ['categories', 'category-rail'] },
  { name: 'a custom category draws the default icon', target: 'sections', from: 'icon: one.icon || DEFAULT_CATEGORY_ICON, custom: true', to: 'icon: DEFAULT_CATEGORY_ICON, custom: true', fails: ['categories', 'category-rail'] },
  { name: 'a custom page draws the default icon', target: 'sections', from: 'icon: one.icon || DEFAULT_PAGE_ICON,', to: 'icon: DEFAULT_PAGE_ICON,', fails: ['categories', 'category-rail'] },
  { name: 'the record of version 1 is not kept', target: 'sections', from: '  if (isObject(stored) && stored.version === 1 && config.get(CUSTOM_V1_KEY) === undefined) config.set(CUSTOM_V1_KEY, stored)\n', to: '', fails: ['keep-v1'] },
  { name: 'the kept record is overwritten', target: 'sections', from: 'stored.version === 1 && config.get(CUSTOM_V1_KEY) === undefined)', to: 'stored.version === 1)', fails: ['keep-v1'] },
  { name: 'the record is kept as read, not as stored', target: 'sections', from: 'config.set(CUSTOM_V1_KEY, stored)', to: 'config.set(CUSTOM_V1_KEY, customRecordIn(stored))', fails: ['keep-v1'] },
  { name: 'a page no section needs is mounted', target: 'custom', from: 'liveMounts () { return this.mounts.filter((mount) => !this.unsupported(mount.route)) },', to: "liveMounts () { return [...this.mounts, { id: 'hauling?{}', page: 'hauling', route: '/hauling', pins: {}, views: {}, keys: [] }].filter((mount) => !this.unsupported(mount.route)) },", fails: ['reads'] },
  { name: 'a strip tile draws its page\'s first tile', target: 'custom', from: 'const live = liveTileOf(this.tileRowsOf(host), tile.entry)', to: 'const live = (this.tileRowsOf(host)[0] || [])[0] || null', fails: ['strip-figures'] },
  { name: 'a tile links without its view', target: 'custom', from: 'const to = { path: routeOfPage(tile.page), query: { ...tile.pins } }', to: 'const to = { path: routeOfPage(tile.page), query: {} }', fails: ['strip-figures'] },
  { name: 'a tile is mounted without its view', target: 'sections', from: 'const tilePins = (entry) => (entry.view ? { [entry.view.field]: entry.view.value } : {})', to: 'const tilePins = () => ({})', fails: ['tile-mounts', 'strip-figures'] },
  { name: 'each tile mounts its page apart', target: 'sections', from: 'mountOf(found.page, pinsIn(tilePins(found)), tilePins(found)).tiles.push(found.key)', to: 'mountOf(found.page, pinsIn({ ...tilePins(found), tile: found.key }), tilePins(found)).tiles.push(found.key)', fails: ['tile-mounts'] },
  { name: 'a hosted row does not register', target: 'statTiles', from: '      this.sectionHost.registerTiles(this)\n', to: '', fails: ['strip-figures'] },
  { name: 'a removed tile draws a blank tile', target: 'custom', from: "if (!tile.mount) return stand('removed', '—',", to: "if (!tile.mount) return { tileKey: tile.key, label: '', value: '' }\n      if (false) return stand('removed', '—',", fails: ['strip-removed'] },
  { name: 'a strip in a container is dropped', target: 'sections', from: 'cells: entry.entries.map((child) => (child.kind === \'tiles\' ? stripCellOf(child) : sectionCellOf(child)))', to: 'cells: entry.entries.filter((child) => child.kind === undefined).map(sectionCellOf)', fails: ['strip-container'] },
  { name: 'a picked tile is not added', target: 'custom', from: '      this.save(withTileAdded(this.customPage, this.openStripRow.id, key))\n', to: '', fails: ['strip-edit'] },
  { name: 'the tile picker keeps its pick', target: 'custom', from: '      this.$refs.tilePick.resetPick()\n', to: '', fails: ['strip-edit'] },
  { name: 'a tile moved up goes down', target: 'sections', from: '  tiles.splice(at + step, 0, tile)', to: '  tiles.splice(Math.min(at - step, tiles.length), 0, tile)', fails: ['strip-ops', 'strip-edit'] },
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
