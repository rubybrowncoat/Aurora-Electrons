/*
  Checks the export and import of section choices and custom pages: the `sections` category of the preferences bundle (src/renderer/utilities/preferences.js, with the records of src/renderer/utilities/sections.js) and the file of one custom page (utilities/sections.js `customPageFile`, `parseCustomPageFile`, `importedCustomPage`).

  bun scripts/check-sections-io.js [--no-mutations] [--only=<check id prefixes, comma-separated>] [--fault=<fault name prefix>]

  - bundle-round-trip: a bundle exported from settings holding section choices on two pages and two custom pages, read back and imported into empty settings, restores both records as they were.
  - bundle-preview: imported over settings that hold other choices and custom pages, the preview names the pages whose choices change and the custom pages added and replaced, and the import keeps a stored custom page the file lacks.
  - bundle-without-category: a bundle exported without the category, imported with every category selected, leaves both records as they were.
  - page-round-trip: one custom page exported to its own file and imported three times gives three new pages with fresh ids, named "Name", "Name (2)" and "Name (3)", each with the page's category, layout and entries.
  - page-unknown-key: an entry whose section no page of this version has is listed with its title and left out of the page.
  - page-dropped-entries: every entry of a page file whose key no hostable section has (an unknown page, a page that cannot be hosted, a gone section, a key that is not text) is listed once and left out.
  - page-size-before-parse: a page file over the cap is refused as an oversize one is, though its text is not JSON.
  - record-guards: a page name only the prototype holds is no page, and a bundle's custom pages record with a page without an id is refused.
  - wrong-format: a page file of another format or version, or larger than 1 MiB, and a bundle of another format or version, or with a sections record of another version, are refused by the field at fault.
  - bundle-categories, bundle-v1: a bundle carrying custom categories, a page in one of them and a page with a container comes back whole, merged over stored categories by id; a bundle whose custom pages record is of version 1 imports as version 2.
  - page-v2-round-trip, page-category-fallback, page-v1-import: a page with an icon, a container and a custom category, exported to its own file and imported where the category exists (by id, or by name under another id), keeps all of them; imported where it does not, it lands in the first category of the app and the import names the missing category; a hand-written file of version 1 still imports.
  - strips-page-file, strips-bundle: a page with a tile strip of its own and one in a container, one tile of a hook no page has any longer, comes back whole from its own file and from a bundle.
  Expected values are hand-worked fixtures. Each planted fault must fail a check named for it by a wrong value. Prints `N of N checks passed`; any failed check sets exit code 1.
*/
const fs = require('fs')
const path = require('path')
const { assert, kindOf, isSubjectThrow, subjectModule } = require('./lib/fault-credit')
const { loadModules } = require('./lib/page-loader')
const { mutating } = require('./lib/no-mutations')
const { plantedPatch } = require('./lib/mutant-source')

const root = path.resolve(__dirname, '..')
const FILES = {
  sections: 'src/renderer/utilities/sections.js',
  preferences: 'src/renderer/utilities/preferences.js',
}
const read = (file) => fs.readFileSync(path.join(root, file), 'utf8').replace(/\r\n/g, '\n')
const ORIGINALS = Object.fromEntries(Object.entries(FILES).map(([name, file]) => [name, read(file)]))
const args = process.argv.slice(2)
const option = (name) => (args.find((arg) => arg.startsWith(`--${name}=`)) || '').split('=')[1] || null

const modulesOf = async (texts) => {
  const loaded = await loadModules(['utilities/sections', 'utilities/preferences'], { sources: { 'utilities/sections': texts.sections, 'utilities/preferences': texts.preferences } })

  return { sections: subjectModule(loaded['utilities/sections']), preferences: subjectModule(loaded['utilities/preferences']) }
}

// The records as the settings hold them, written out by hand.
const CHOICES = { version: 1, pages: { finances: { order: ['finances.sources', 'finances.cycles', 'finances.treasury', 'finances.reconciliation', 'finances.payouts', 'finances.shipping-runway'], hidden: ['finances.payouts'] }, logistics: { hidden: ['logistics.tankers'], startsFolded: ['logistics.fuel-balance'] } } }
const ECONOMY = { id: 'page-a', name: 'Economy board', category: 'economy', icon: null, layout: 'masonry', entries: [{ key: 'finances.sources', width: '1/2', startsFolded: true, title: 'Income and spending by source' }, { key: 'logistics.tankers', width: 'full', startsFolded: false, title: 'Tankers and fuel service', pins: { system: '7' } }] }
const FLEET = { id: 'page-b', name: 'Fleet watch', category: 'command', icon: null, layout: 'flex', entries: [{ key: 'logistics.fuel-balance', width: '1/3', startsFolded: false, title: 'Fuel balance per year' }] }
const CUSTOM = { version: 2, categories: [], pages: [ECONOMY, FLEET] }
// A custom category, a page in it with its own icon and a container that sets two sections side by side, written out by hand.
const DESK = { id: 'category-desk', name: 'Fleet desk', icon: 'mdi-rocket-launch-outline' }
const BOXED = { id: 'page-d', name: 'Desk board', category: 'category-desk', icon: 'mdi-fuel', layout: 'flex', entries: [{ key: 'commanders.roster', width: '2/3', startsFolded: false, title: 'Roster' }, { kind: 'container', id: 'box-side', width: '1/3', layout: 'row', entries: [{ key: 'logistics.fuel-balance', width: '1/2', startsFolded: true, title: 'Fuel balance per year' }, { key: 'lagrange.stabilisation-ships', width: '1/2', startsFolded: false, title: 'Stabilisation ships' }] }] }
const WITH_DESK = { version: 2, categories: [DESK], pages: [ECONOMY, BOXED] }
// A page with a tile strip of its own and one in a container beside a section, a tile of a hook no page has any longer among them, written out by hand.
const STRIPPED = { id: 'page-e', name: 'Tile board', category: 'economy', icon: null, layout: 'flex', entries: [{ kind: 'tiles', id: 'strip-a', width: '2/3', tiles: [{ key: 'production.jobs', title: 'Jobs' }, { key: 'shipyards.free-slipways', title: 'Free slipways' }] }, { kind: 'container', id: 'box-a', width: '1/3', layout: 'column', entries: [{ kind: 'tiles', id: 'strip-b', width: 'full', tiles: [{ key: 'colony-outlook.population', title: 'Population' }, { key: 'production.retired-tile', title: 'A tile since removed' }] }, { key: 'logistics.fuel-balance', width: 'full', startsFolded: false, title: 'Fuel balance per year' }] }] }
const SOURCE_STORE = { sectionChoices: CHOICES, customPages: CUSTOM, spyNPR: true }

// Settings that already hold other choices and custom pages: Finances as the file has it, Mineral Breakdown with a hidden section, Fleet watch under its old name and a page the file lacks.
const KEPT = { id: 'page-c', name: 'Kept', category: 'colonies', layout: 'flex', entries: [{ key: 'minerals.by-mineral', width: 'full', startsFolded: false, title: 'By mineral' }] }
const KEPT_V2 = { ...KEPT, icon: null }
const TARGET_STORE = () => ({ sectionChoices: { version: 1, pages: { finances: CHOICES.pages.finances, minerals: { hidden: ['minerals.by-mineral'] } } }, customPages: { version: 2, categories: [], pages: [{ ...FLEET, name: 'Fleet watch (old)' }, KEPT_V2] }, spyNPR: false })

const SOURCE = { gameId: 1, raceId: 2, campaignId: 'c-1', gameName: 'Campaign', raceName: 'Race' }
const TARGET = { gameId: 1, raceId: 2, campaignId: 'c-1', gameName: 'Campaign', raceName: 'Race' }
const NOW = new Date('2026-11-30T12:00:00.000Z')
const ALL_CATEGORIES = ['appearance', 'display', 'views', 'mapGroups', 'sections']

const schemaOf = ({ sections, preferences }) => preferences.buildSchema({ declarations: [], appearance: { key: 'appearance', ids: ['default'], none: 'none', baselines: {} }, policy: { key: 'themePolicy', values: ['light', 'dark'] }, font: { key: 'font', read: () => ({ ok: false }) }, separators: ['Tick', 'Comma'], sections: { choices: { key: 'sectionChoices', read: sections.choicesRecordOf }, custom: { key: 'customPages', read: sections.customRecordOf, merge: sections.mergeCustomPages } } })

// Export from `from` with `categories`, through the text of a file, and import with `chosen` into `into`: the plan and the settings after it.
const transfer = (modules, from, categories, into, chosen) => {
  const { preferences } = modules
  const schema = schemaOf(modules)
  const { bundle } = preferences.buildExport(schema, from, SOURCE, categories, NOW)
  const parsed = preferences.parseBundle(JSON.stringify(bundle, null, 2), schema)

  assert.deepEqual(parsed.errors, undefined, 'the exported bundle reads back without errors')

  const plan = preferences.planImport({ store: into, entries: parsed.entries, source: parsed.bundle.source, target: TARGET, categories: chosen })
  const { store } = preferences.commitImport(into, plan, { target: TARGET, source: parsed.bundle.source, now: NOW })

  return { bundle, parsed, plan, store }
}

const pageFileText = (sections, one, categories = []) => JSON.stringify(sections.customPageFile(one, NOW, categories), null, 2)

const fieldsOf = (result) => (result.errors || []).map(({ field }) => field)

const CHECKS = [
  {
    id: 'bundle-round-trip',
    name: 'bundle-round-trip: the section choices and custom pages exported and imported into empty settings come back whole',
    run: (modules) => {
      const { bundle, store } = transfer(modules, SOURCE_STORE, ALL_CATEGORIES, {}, ['sections'])

      assert.deepEqual(Object.keys(bundle.categories.sections.app).sort(), ['customPages', 'sectionChoices'], 'the keys of the sections category')
      assert.deepEqual(store.sectionChoices, CHOICES, 'the section choices after the import')
      assert.deepEqual(store.customPages, CUSTOM, 'the custom pages after the import')
      assert.equal(store.spyNPR, undefined, 'a category not selected is not imported')
    },
  },
  {
    id: 'bundle-preview',
    name: 'bundle-preview: the preview names the pages whose choices change and the custom pages added and replaced, and a stored page the file lacks stays',
    run: (modules) => {
      const { sections } = modules
      const into = TARGET_STORE()
      const { plan, store } = transfer(modules, SOURCE_STORE, ['sections'], into, ['sections'])
      const choices = plan.changes.find((change) => change.key === 'sectionChoices')
      const custom = plan.changes.find((change) => change.key === 'customPages')

      assert.deepEqual(plan.changes.map((change) => change.key).sort(), ['customPages', 'sectionChoices'], 'the keys the preview changes')
      assert.deepEqual([...sections.choicesChanged(choices.old, choices.value)].sort(), ['logistics', 'minerals'], 'the pages whose choices change')
      assert.deepEqual(sections.customPagesChanged(custom.old, custom.value), { added: [{ id: 'page-a', name: 'Economy board' }], replaced: [{ id: 'page-b', name: 'Fleet watch' }], categories: [] }, 'the custom pages added and replaced')
      assert.deepEqual(store.sectionChoices, CHOICES, 'the section choices are the file\'s')
      assert.deepEqual(store.customPages, { version: 2, categories: [], pages: [FLEET, KEPT_V2, ECONOMY] }, 'the custom pages after the import')
    },
  },
  {
    id: 'bundle-without-category',
    name: 'bundle-without-category: a bundle without the sections category leaves both records untouched',
    run: (modules) => {
      const into = TARGET_STORE()
      const { parsed, plan, store } = transfer(modules, SOURCE_STORE, ['display'], into, ALL_CATEGORIES)

      assert.deepEqual([...new Set(parsed.entries.map((entry) => entry.category))], ['display'], 'the categories the file holds')
      assert.deepEqual(plan.changes.map((change) => change.key), ['spyNPR'], 'the keys the preview changes')
      assert.deepEqual(store.sectionChoices, TARGET_STORE().sectionChoices, 'the section choices')
      assert.deepEqual(store.customPages, TARGET_STORE().customPages, 'the custom pages')
    },
  },
  {
    id: 'page-round-trip',
    name: 'page-round-trip: one page exported and imported three times gives three new pages, the later two with a number',
    run: ({ sections }) => {
      const text = pageFileText(sections, ECONOMY)
      let record = { version: 2, categories: [], pages: [] }

      for (let time = 0; time < 3; time++) {
        const parsed = sections.parseCustomPageFile(text)

        assert.deepEqual(parsed.dropped, [], 'nothing is left out')
        record = sections.withCustomPage(record, sections.importedCustomPage(record, parsed.page, NOW.getTime()))
      }

      assert.deepEqual(record.pages.map((one) => one.name), ['Economy board', 'Economy board (2)', 'Economy board (3)'], 'the names of the imported pages')
      assert.equal(new Set(record.pages.map((one) => one.id)).size, 3, 'each imported page has an id of its own')
      assert.equal(record.pages.some((one) => one.id === ECONOMY.id), false, 'no imported page takes the id it was exported with')
      record.pages.forEach((one) => assert.deepEqual({ category: one.category, layout: one.layout, entries: one.entries }, { category: ECONOMY.category, layout: ECONOMY.layout, entries: ECONOMY.entries }, `the page ${one.name}`))
    },
  },
  {
    id: 'page-unknown-key',
    name: 'page-unknown-key: an entry whose section this version lacks is listed and left out',
    run: ({ sections }) => {
      const one = { ...FLEET, entries: [...FLEET.entries, { key: 'finances.retired-panel', width: 'full', startsFolded: false, title: 'Retired panel' }] }
      const parsed = sections.parseCustomPageFile(pageFileText(sections, one))

      assert.deepEqual(parsed.dropped, [{ key: 'finances.retired-panel', title: 'Retired panel' }], 'the entries left out')
      assert.deepEqual(parsed.page.entries.map((entry) => entry.key), ['logistics.fuel-balance'], 'the entries kept')
    },
  },
  {
    id: 'page-dropped-entries',
    name: 'page-dropped-entries: every entry of a page file that no hostable section of this version has is listed once and left out',
    run: ({ sections }) => {
      const entry = (key, title) => ({ key, width: 'full', startsFolded: false, title })
      const one = { ...FLEET, entries: [...FLEET.entries, entry('oldpage.panel', 'Old panel'), entry('custom.editor', 'Editor'), entry('finances.retired-panel', 'Retired panel'), entry('oldpage.panel', 'Old panel again'), { key: 7, title: 'Seven' }, null] }
      const parsed = sections.parseCustomPageFile(pageFileText(sections, one))

      assert.deepEqual(parsed.dropped.map((dropped) => dropped.key), ['oldpage.panel', 'custom.editor', 'finances.retired-panel', '(no key)', '(no key)'], 'the keys listed')
      assert.deepEqual(parsed.dropped.slice(0, 3).map((dropped) => dropped.title), ['Old panel', 'Editor', 'Retired panel'], 'the titles listed')
      assert.deepEqual(parsed.page.entries.map((kept) => kept.key), ['logistics.fuel-balance'], 'the entries kept')
    },
  },
  {
    id: 'page-size-before-parse',
    name: 'page-size-before-parse: a page file over the cap is refused as too large whether or not it is JSON',
    run: ({ sections }) => {
      const file = sections.customPageFile(FLEET, NOW)
      const valid = sections.parseCustomPageFile(JSON.stringify({ ...file, page: { ...file.page, padding: 'x'.repeat(sections.PAGE_MAX_BYTES) } }))
      const invalid = sections.parseCustomPageFile('{'.repeat(sections.PAGE_MAX_BYTES + 1))
      const broken = sections.parseCustomPageFile('{')

      assert.deepEqual(invalid, valid, 'an oversize text that is not JSON is refused as an oversize one is')
      assert.equal(JSON.stringify(broken) === JSON.stringify(valid), false, 'a small text that is not JSON is refused otherwise')
    },
  },
  {
    id: 'record-guards',
    name: 'record-guards: a page name the registry does not own and a custom page without an id are not carried by a bundle record',
    run: ({ sections }) => {
      assert.equal(sections.isPage('constructor'), false, 'a name only the prototype holds is no page')
      assert.deepEqual(sections.choicesRecordOf({ version: 1, pages: { constructor: { hidden: ['finances.payouts'] }, finances: CHOICES.pages.finances } }), { version: 1, pages: { finances: CHOICES.pages.finances } }, 'the pages of the record')
      assert.equal(sections.customRecordOf({ version: 2, categories: [], pages: [ECONOMY, { ...FLEET, id: undefined }] }), null, 'a record with a page without an id')
      assert.deepEqual(sections.customRecordOf(CUSTOM), CUSTOM, 'a whole record')
      assert.equal(sections.customRecordOf({ ...WITH_DESK, categories: [DESK, { id: 'economy', name: 'Taken', icon: null }] }), null, 'a record with a custom category under an id of the app\'s')
      assert.equal(sections.customRecordOf({ version: 2, pages: [] }), null, 'a record of version 2 without categories')
    },
  },
  {
    id: 'wrong-format',
    name: 'wrong-format: a page file or bundle of another format or version, or too large, is refused by the field at fault',
    run: (modules) => {
      const { sections, preferences } = modules
      const file = sections.customPageFile(FLEET, NOW)
      const schema = schemaOf(modules)
      const { bundle } = preferences.buildExport(schema, SOURCE_STORE, SOURCE, ['sections'], NOW)

      assert.deepEqual(fieldsOf(sections.parseCustomPageFile(JSON.stringify({ ...file, format: 'aurora-electrons-preferences' }))), ['format'], 'a page file of another format')
      assert.deepEqual(fieldsOf(sections.parseCustomPageFile(JSON.stringify({ ...file, version: 3 }))), ['version'], 'a page file of a later version')
      assert.deepEqual(fieldsOf(sections.parseCustomPageFile(JSON.stringify({ ...file, version: '1' }))), ['version'], 'a page file whose version is text')
      assert.deepEqual(fieldsOf(sections.parseCustomPageFile(JSON.stringify({ ...file, page: { ...file.page, padding: 'x'.repeat(1024 * 1024) } }))), ['file'], 'a page file larger than 1 MiB')
      assert.deepEqual(fieldsOf(preferences.parseBundle(JSON.stringify(file), schema)), ['format'], 'a page file read as a bundle')
      assert.deepEqual(fieldsOf(preferences.parseBundle(JSON.stringify({ ...bundle, version: 2 }), schema)), ['version'], 'a bundle of a later version')
      assert.deepEqual(fieldsOf(preferences.parseBundle(JSON.stringify({ ...bundle, categories: { sections: { app: { ...bundle.categories.sections.app, customPages: { ...CUSTOM, version: 3 } } } } }), schema)), ['categories.sections.app.customPages'], 'a bundle with custom pages of a later version')
    },
  },
  {
    id: 'bundle-categories',
    name: 'bundle-categories: custom categories, a page in one and a page with a container travel in a bundle and merge by id',
    run: (modules) => {
      const { sections } = modules
      const into = { customPages: { version: 2, categories: [{ ...DESK, name: 'Old desk' }, { id: 'category-kept', name: 'Kept', icon: null }], pages: [] } }
      const empty = transfer(modules, { customPages: WITH_DESK }, ['sections'], {}, ['sections'])
      const over = transfer(modules, { customPages: WITH_DESK }, ['sections'], into, ['sections'])
      const custom = over.plan.changes.find((change) => change.key === 'customPages')

      assert.deepEqual(empty.store.customPages, WITH_DESK, 'imported into empty settings')
      assert.deepEqual(over.store.customPages, { version: 2, categories: [DESK, { id: 'category-kept', name: 'Kept', icon: null }], pages: [ECONOMY, BOXED] }, 'imported over stored categories')
      assert.deepEqual(sections.customPagesChanged(custom.old, custom.value).categories, [{ id: DESK.id, name: DESK.name }], 'the categories the preview names')
    },
  },
  {
    id: 'bundle-v1',
    name: 'bundle-v1: a bundle whose custom pages record is of version 1 imports as version 2',
    run: (modules) => {
      const { preferences } = modules
      const schema = schemaOf(modules)
      const { bundle } = preferences.buildExport(schema, SOURCE_STORE, SOURCE, ['sections'], NOW)
      const v1 = { version: 1, pages: CUSTOM.pages.map((one) => Object.fromEntries(Object.entries(one).filter(([name]) => name !== 'icon'))) }
      const parsed = preferences.parseBundle(JSON.stringify({ ...bundle, categories: { sections: { app: { ...bundle.categories.sections.app, customPages: v1 } } } }), schema)

      assert.deepEqual(parsed.errors, undefined, 'the bundle reads')

      const plan = preferences.planImport({ store: {}, entries: parsed.entries, source: parsed.bundle.source, target: TARGET, categories: ['sections'] })

      assert.deepEqual(preferences.commitImport({}, plan, { target: TARGET, source: parsed.bundle.source, now: NOW }).store.customPages, CUSTOM, 'the custom pages after the import')
    },
  },
  {
    id: 'page-v2-round-trip',
    name: 'page-v2-round-trip: a page with an icon, a container and a custom category comes back whole where the category exists, by id or by name',
    run: ({ sections }) => {
      const text = pageFileText(sections, BOXED, [DESK])
      const parsed = sections.parseCustomPageFile(text)
      const byId = { version: 2, categories: [DESK], pages: [] }
      const byName = { version: 2, categories: [{ ...DESK, id: 'category-other', name: 'FLEET DESK' }], pages: [] }
      const placed = (record) => sections.withCustomPage(record, sections.importedCustomPage(record, parsed.page, NOW.getTime())).pages[0]

      assert.deepEqual(parsed.dropped, [], 'nothing is left out')
      assert.deepEqual([JSON.parse(text).version, JSON.parse(text).page.customCategory], [2, { name: DESK.name, icon: DESK.icon }], 'the file\'s version and the category it describes')
      assert.deepEqual([sections.missingCategoryOf(byId, parsed.page), sections.missingCategoryOf(byName, parsed.page)], [null, null], 'no category is missing')
      assert.deepEqual({ ...placed(byId), id: null }, { ...BOXED, id: null }, 'imported where the category has its id')
      assert.equal(placed(byName).category, 'category-other', 'imported where the category has another id and the same name')
    },
  },
  {
    id: 'page-category-fallback',
    name: 'page-category-fallback: a page whose custom category the app lacks lands in the first category of the app, and the import names the category',
    run: ({ sections }) => {
      const parsed = sections.parseCustomPageFile(pageFileText(sections, BOXED, [DESK]))
      const record = { version: 2, categories: [{ id: 'category-other', name: 'Other', icon: null }], pages: [] }
      const page = sections.withCustomPage(record, sections.importedCustomPage(record, parsed.page, NOW.getTime())).pages[0]

      assert.deepEqual(sections.missingCategoryOf(record, parsed.page), { name: 'Fleet desk', fallback: 'command', fallbackTitle: 'Command' }, 'the missing category the import names')
      assert.deepEqual([page.category, page.icon, page.entries], ['command', BOXED.icon, BOXED.entries], 'the page as imported')
    },
  },
  {
    id: 'page-v1-import',
    name: 'page-v1-import: a page file of version 1 still imports',
    run: ({ sections }) => {
      const text = JSON.stringify({ format: 'aurora-electrons-custom-page', version: 1, exportedAt: NOW.toISOString(), page: { name: 'Old board', category: 'logistics', layout: 'masonry', entries: [{ key: 'logistics.fuel-balance', width: '1/3', startsFolded: false, title: 'Fuel balance per year' }] } })
      const parsed = sections.parseCustomPageFile(text)

      assert.deepEqual(parsed.errors, undefined, 'the file reads')
      assert.deepEqual(parsed.page, { name: 'Old board', category: 'logistics', icon: null, layout: 'masonry', entries: [{ key: 'logistics.fuel-balance', width: '1/3', startsFolded: false, title: 'Fuel balance per year' }] }, 'the page as read')
    },
  },
  {
    id: 'strips-page-file',
    name: 'strips-page-file: a page with tile strips, on the page and in a container, comes back whole from its own file',
    run: ({ sections }) => {
      const parsed = sections.parseCustomPageFile(pageFileText(sections, STRIPPED))
      const record = { version: 2, categories: [], pages: [] }
      const page = sections.withCustomPage(record, sections.importedCustomPage(record, parsed.page, NOW.getTime())).pages[0]

      assert.deepEqual(parsed.dropped, [], 'nothing is left out')
      assert.deepEqual({ ...page, id: null }, { ...STRIPPED, id: null }, 'the page as imported')
    },
  },
  {
    id: 'strips-bundle',
    name: 'strips-bundle: a page with tile strips travels in a bundle and comes back whole',
    run: (modules) => {
      const record = { version: 2, categories: [], pages: [STRIPPED] }
      const { store } = transfer(modules, { customPages: record }, ['sections'], {}, ['sections'])

      assert.deepEqual(store.customPages, record, 'imported into empty settings')
    },
  },
]

const MUTANTS = [
  { name: 'the section choices travel as a remembered view', target: 'preferences', from: "add('sections', 'app', sections.choices.key,", to: "add('views', 'app', sections.choices.key,", fails: ['bundle-round-trip'] },
  { name: 'an import replaces the custom pages whole', target: 'preferences', from: '.merge = sections.custom.merge', to: '.merge = null', fails: ['bundle-preview'] },
  { name: 'the preview lists every page the file has choices for', target: 'sections', from: 'export const choicesChanged = (before, after) => Object.keys(SECTION_PAGES).filter((name) => JSON.stringify(choicesIn(before, name)) !== JSON.stringify(choicesIn(after, name)))', to: 'export const choicesChanged = (before, after) => Object.keys(SECTION_PAGES).filter((name) => Boolean(after.pages[name]))', fails: ['bundle-preview'] },
  { name: 'the export ignores the chosen categories', target: 'preferences', from: 'CATEGORIES.filter(({ id }) => categories.includes(id)).forEach(({ id }) => {', to: 'CATEGORIES.forEach(({ id }) => {', fails: ['bundle-without-category'] },
  { name: 'an imported page keeps a name in use', target: 'sections', from: 'if (!taken.has(name.toLowerCase())) return name', to: 'if (taken) return name', fails: ['page-round-trip'] },
  { name: 'an imported page keeps one id', target: 'sections', from: 'id: newCustomPageId(record, now), name: freeCustomPageName(record, page.name)', to: "id: 'page-imported', name: freeCustomPageName(record, page.name)", fails: ['page-round-trip'] },
  { name: 'an unknown key is kept', target: 'sections', from: '  const hosted = (entry) => entry.kind !== undefined || isHostable(entry.key)', to: '  const hosted = () => true', fails: ['page-dropped-entries'] },
  { name: 'an entry of an unknown page is not listed', target: 'sections', from: 'fileSections(page.entries).forEach((entry) => {', to: 'whole.entries.filter((entry) => !sectionOf(entry.key)).forEach((entry) => {', fails: ['page-dropped-entries'] },
  { name: 'a page of a page file is kept though it cannot be hosted', target: 'sections', from: '  const hosted = (entry) => entry.kind !== undefined || isHostable(entry.key)', to: '  const hosted = (entry) => entry.kind !== undefined || Boolean(sectionOf(entry.key))', fails: ['page-dropped-entries'] },
  // eslint-disable-next-line no-template-curly-in-string
  { name: 'the size cap is applied after the parse', target: 'sections', from: "if (text.length > PAGE_MAX_BYTES) return { errors: [{ field: 'file', message: `is larger than ${PAGE_MAX_BYTES / 1024} KiB` }] }\n\n  let file\n\n  try {\n    file = JSON.parse(text)\n  } catch (error) {\n    return { errors: [{ field: 'file', message: 'is not JSON' }] }\n  }\n", to: "let file\n\n  try {\n    file = JSON.parse(text)\n  } catch (error) {\n    return { errors: [{ field: 'file', message: 'is not JSON' }] }\n  }\n\n  if (text.length > PAGE_MAX_BYTES) return { errors: [{ field: 'file', message: `is larger than ${PAGE_MAX_BYTES / 1024} KiB` }] }\n", fails: ['page-size-before-parse'] },
  { name: 'a name that only the prototype holds counts as a page', target: 'sections', from: "typeof name === 'string' && Object.prototype.hasOwnProperty.call(SECTION_PAGES, name)", to: "typeof name === 'string' && name in SECTION_PAGES", fails: ['record-guards'] },
  { name: 'a custom page without an id is let through', target: 'sections', from: 'record.pages.length === value.pages.length && record.categories', to: 'record.categories', fails: ['record-guards'] },
  { name: 'a custom category the record would drop is let through', target: 'sections', from: ' && record.categories.length === (value.version === 1 ? 0 : value.categories.length) ? record : null', to: ' ? record : null', fails: ['record-guards'] },
  { name: 'a page file of any version is read', target: 'sections', from: 'if (file.version !== 1 && file.version !== PAGE_VERSION) return', to: 'if (file.version > PAGE_VERSION) return', fails: ['wrong-format'] },
  { name: 'a page file of version 1 is refused', target: 'sections', from: 'if (file.version !== 1 && file.version !== PAGE_VERSION) return', to: 'if (file.version !== PAGE_VERSION) return', fails: ['page-v1-import'] },
  { name: 'a bundle\'s categories are not merged', target: 'sections', from: 'imported.categories.reduce((record, one) => withCustomCategory(record, one), customRecordIn(stored))', to: 'customRecordIn(stored)', fails: ['bundle-categories'] },
  { name: 'a bundle\'s record of version 1 is refused', target: 'sections', from: '!(value.version === 1 || (value.version === CUSTOM_VERSION && Array.isArray(value.categories)))', to: '!(value.version === CUSTOM_VERSION && Array.isArray(value.categories))', fails: ['bundle-v1'] },
  { name: 'a page file leaves its custom category out', target: 'sections', from: 'page: custom ? { ...page, customCategory: { name: custom.name, icon: custom.icon } } : page', to: 'page', fails: ['page-v2-round-trip'] },
  { name: 'a custom category is not found by name', target: 'sections', from: ' || record.categories.find((one) => one.name.toLowerCase() === name) || null', to: ' || null', fails: ['page-v2-round-trip'] },
  { name: 'a missing category goes unnamed', target: 'sections', from: 'export const missingCategoryOf = (record, page) => (CATEGORIES.includes(page.category) || categoryFoundFor(record, page) ? null :', to: 'export const missingCategoryOf = (record, page) => (true ? null :', fails: ['page-category-fallback'] },
  { name: 'a container is dropped from a page file', target: 'sections', from: '  const hosted = (entry) => entry.kind !== undefined || isHostable(entry.key)', to: '  const hosted = (entry) => entry.kind === undefined && isHostable(entry.key)', fails: ['page-v2-round-trip'] },
  { name: 'a strip is dropped from a page file', target: 'sections', from: '  const hosted = (entry) => entry.kind !== undefined || isHostable(entry.key)', to: "  const hosted = (entry) => entry.kind !== 'tiles' && (entry.kind !== undefined || isHostable(entry.key))", fails: ['strips-page-file'] },
  { name: 'a strip\'s tiles lose their titles', target: 'sections', from: '.map((tile) => ({ key: tile.key, title: typeof tile.title === \'string\' && tile.title ? tile.title : tile.key }))', to: '.map((tile) => ({ key: tile.key, title: tile.key }))', fails: ['strips-bundle'] },
]

const run = async (texts, ids) => {
  const modules = await modulesOf(texts)
  const failed = []

  for (const one of CHECKS.filter((check) => ids.includes(check.id))) {
    try {
      await one.run(modules)
    } catch (error) {
      failed.push({ id: one.id, name: one.name, message: error.message, value: kindOf(error) === 'assertion' && !isSubjectThrow(error) })
    }
  }

  return failed
}

const main = async () => {
  const only = option('only')
  const faultOnly = option('fault')
  const ids = CHECKS.map((one) => one.id).filter((id) => !only || only.split(',').some((prefix) => id.startsWith(prefix)))
  let passed = 0
  let total = 0

  if (!faultOnly) {
    const failed = await run(ORIGINALS, ids)

    total += ids.length
    passed += ids.length - failed.length
    failed.forEach(({ name, message }) => console.log(`FAIL ${name}\n     ${message.split('\n').join('\n     ')}`))
    ids.filter((id) => !failed.some((one) => one.id === id)).forEach((id) => console.log(`ok   ${CHECKS.find((one) => one.id === id).name}`))
  }

  if (mutating() || faultOnly) {
    for (const mutant of MUTANTS.filter((one) => !faultOnly || one.name.startsWith(faultOnly))) {
      total++

      const texts = { ...ORIGINALS, [mutant.target]: plantedPatch(path.join(root, FILES[mutant.target]), ORIGINALS[mutant.target], mutant.from, mutant.to) }
      const failed = await run(texts, mutant.fails)

      if (failed.length && failed.every((one) => one.value)) {
        passed++
        console.log(`ok   fault: ${mutant.name} (caught by ${failed.map((one) => one.id).join(', ')})`)
      } else {
        console.log(`FAIL fault: ${mutant.name}${failed.length ? ` (failed without a wrong value: ${failed.map((one) => one.message.split('\n')[0]).join('; ')})` : ' (not caught)'}`)
      }
    }
  }

  console.log(`${passed} of ${total} checks passed`)
  process.exitCode = passed === total ? 0 : 1
}

main().catch((error) => {
  console.error(error)
  process.exitCode = 1
})
