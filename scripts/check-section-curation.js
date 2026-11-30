/*
  Checks the curation of a page's sections: the registry of every page's sections (src/renderer/utilities/sections.js), the keys the pages draw (src/renderer/components/page/PageSection.vue), the choices of the Sections drawer (components/page/SectionsDrawer.vue, store/sections.js) and how a page draws them (the fold toggle, components/page/SectionGrid.vue, the section navigation's ticks).

  bun scripts/check-section-curation.js [--no-mutations] [--only=<check id prefixes, comma-separated>] [--fault=<fault name prefix>]

  - order-new-key, unknown-keys, fold-state, reset-record (the module and the store, against hand-worked records): a key the stored order lacks goes after its stored neighbour; a stored key the registry lacks is ignored and dropped on the next write; a fold by hand wins for the session and only a "starts folded" choice is stored; a reset leaves no entry and no fold by hand.
  - registry (the templates, read with vue/compiler-sfc): every top-level panel of a page or of a component a page mounts is a `page-section` with a key the page's registry entry holds, in the registry's order, and every registry key is drawn by some template.
  - drawn (every smoke route in a browser over a copy of the fixture save, scripts/lib/page-server.js): the section navigation's ticks are keyed by `data-section`, every key belongs to the page and comes in the registry's order.
  - hide, fold, reload, hand-fold-restart, reorder, race-switch, reset (Finances, driven through the drawer and the fold toggle as a player does, a reload standing for a restart): a hidden section leaves the page and its tick, and comes back in its place; a fold keeps the head and its tick and hides the body; a section stored as starting folded opens folded after a reload, one folded by hand opens unfolded; a moved section keeps its place after a reload and a race switch; reset brings back the designed order with nothing hidden or folded.
  - checklist-override, checklist-live (Game Log, over a copy of the save with one watched event planted in the last day): the Short-interval checklist, open by its own rule while the default window holds an event, folds as soon as it is stored as starting folded, and opens folded after a reload.
  - grid-placement (Game Log drawn in a chosen order): a section drawn by the grid carries the classes, attributes and style scopes it carries in place, those of the panel component it is the root of included, and a section's head keeps the style scope of the component that writes it.
  - mount-once, direct-open (Finances reopened with a chosen order, About opened first in a fresh window with one): each section is made once, in the grid, never first in place.
  - column, tooltips (Finances and a custom page): the Sections button and a page's own button (the custom page's edit button) sit below the help button in its column, each names itself and opens a tooltip on hover and on focus, and the page's button reaches the page.
  - head-dblclick, head-no-select, head-control, own-fold-dblclick (Finances, About): a double-click on a section's title folds it and a second one unfolds it, selects no text, does nothing on a chip or a button of the head, and works a section's own toggle where it folds itself.
  - drag-live (Finances' drawer, a drag made with the mouse): while a row is dragged the rows stand in the order shown by the gap, the row dragged onto the fourth place stands fourth, and the drop stores the order shown at the drop.
  - flyout-key (the same rail): the flyout of the ninth category is given and shows Ctrl 9, and the flyout of the tenth is given no key and shows none.
  - rail (1280x720, five custom categories planted, each holding a page): Empires stays at the top and Settings and About at the bottom, fully in the window, before and after every category is focused, and each category, focused, is scrolled fully into the visible part of the rail's category list.
  Each planted fault must fail a check named for it by a wrong value; the benign rewrite must fail none. Prints `N of N checks passed`; any failed check sets exit code 1.
*/
const fs = require('fs')
const path = require('path')
const sfc = require('vue/compiler-sfc')
const { assert, kindOf, isSubjectThrow } = require('./lib/fault-credit')
const { loadModules } = require('./lib/page-loader')
const { mutating } = require('./lib/no-mutations')
const { patched } = require('./lib/mutant-source')
const { FIXTURE } = require('./lib/fixtures')

const root = path.resolve(__dirname, '..')
const renderer = path.join(root, 'src', 'renderer')
const FILES = {
  sections: 'src/renderer/utilities/sections.js',
  store: 'src/renderer/store/sections.js',
  pageSection: 'src/renderer/components/page/PageSection.vue',
  grid: 'src/renderer/components/page/SectionGrid.vue',
  drawer: 'src/renderer/components/page/SectionsDrawer.vue',
  layout: 'src/renderer/layouts/default.vue',
  flyout: 'src/renderer/components/navigation/SectionFlyout.vue',
  nav: 'src/renderer/components/page/SectionNav.vue',
  log: 'src/renderer/pages/log.vue',
  finances: 'src/renderer/pages/finances.vue',
}
const read = (file) => fs.readFileSync(path.join(root, file), 'utf8').replace(/\r\n/g, '\n')
const ORIGINALS = Object.fromEntries(Object.entries(FILES).map(([name, file]) => [name, read(file)]))
const args = process.argv.slice(2)
const option = (name) => (args.find((arg) => arg.startsWith(`--${name}=`)) || '').split('=')[1] || null

// The module and the store, loaded from the texts given.
const modulesOf = async (texts) => {
  const loaded = await loadModules(['utilities/sections', 'store/sections'], { sources: { 'utilities/sections': texts.sections, 'store/sections': texts.store } })

  return { sections: loaded['utilities/sections'], store: loaded['store/sections'] }
}

// A settings store as electron-store answers: whole values under a key.
const memoryConfig = (values = {}) => {
  const data = JSON.parse(JSON.stringify(values))

  return { data, get: (key) => (data[key] === undefined ? undefined : JSON.parse(JSON.stringify(data[key]))), set: (key, value) => { data[key] = JSON.parse(JSON.stringify(value)) } }
}

// A Vuex store of the one namespaced module, enough to run its actions: getters as functions of the state, commit and dispatch by name.
const storeOf = (module, config) => {
  const state = module.state()
  const getters = {}

  Object.keys(module.getters).forEach((name) => Object.defineProperty(getters, name, { get: () => module.getters[name](state) }))

  const commit = (name, payload) => module.mutations[name](state, payload)
  const dispatch = (name, payload) => module.actions[name]({ state, getters, commit, dispatch, rootGetters: { config } }, payload)

  return { state, getters, commit, dispatch }
}

const UNIT = [
  {
    id: 'order-new-key',
    name: 'order-new-key: a key the stored order lacks goes right after its nearest stored neighbour',
    run: async ({ sections }) => {
      // Default finances order: cycles, sources, treasury, reconciliation, payouts, shipping-runway.
      assert.deepEqual(sections.ordered('finances', ['finances.payouts', 'finances.cycles', 'finances.treasury', 'finances.shipping-runway']), ['finances.payouts', 'finances.cycles', 'finances.sources', 'finances.treasury', 'finances.reconciliation', 'finances.shipping-runway'], 'two keys missing from the stored order')
      assert.deepEqual(sections.ordered('finances', ['finances.treasury', 'finances.shipping-runway']), ['finances.cycles', 'finances.sources', 'finances.treasury', 'finances.reconciliation', 'finances.payouts', 'finances.shipping-runway'], 'keys with no stored neighbour before them go first')
      assert.deepEqual(sections.ordered('finances', null), ['finances.cycles', 'finances.sources', 'finances.treasury', 'finances.reconciliation', 'finances.payouts', 'finances.shipping-runway'], 'no stored order')
    },
  },
  {
    id: 'unknown-keys',
    name: 'unknown-keys: a stored key the registry lacks is ignored and dropped on the next write',
    run: async ({ sections }) => {
      const config = memoryConfig({ sectionChoices: { version: 1, pages: { finances: { order: ['finances.payouts', 'finances.gone', 'finances.cycles', 'finances.sources', 'finances.treasury', 'finances.reconciliation', 'finances.shipping-runway'], hidden: ['finances.gone', 'finances.treasury'], startsFolded: ['finances.gone'] }, log: { hidden: ['log.timeline'] } } } })
      const choices = sections.choicesIn(sections.storedRecord(config), 'finances')

      assert.deepEqual(choices, { order: ['finances.payouts', 'finances.cycles', 'finances.sources', 'finances.treasury', 'finances.reconciliation', 'finances.shipping-runway'], hidden: ['finances.treasury'], startsFolded: [] }, 'the choices read')
      sections.saveChoices(config, 'finances', { ...choices, startsFolded: ['finances.cycles'] })
      assert.deepEqual(config.data.sectionChoices, { version: 1, pages: { finances: { order: ['finances.payouts', 'finances.cycles', 'finances.sources', 'finances.treasury', 'finances.reconciliation', 'finances.shipping-runway'], hidden: ['finances.treasury'], startsFolded: ['finances.cycles'] }, log: { hidden: ['log.timeline'] } } }, 'the record written')
      assert.deepEqual(sections.choicesIn(sections.storedRecord(memoryConfig({ sectionChoices: { version: 2, pages: { finances: { hidden: ['finances.treasury'] } } } })), 'finances').hidden, [], 'a record of another version')
    },
  },
  {
    id: 'fold-state',
    name: 'fold-state: a fold by hand wins for the session and is never stored; "starts folded" is stored',
    run: async ({ sections, store }) => {
      const config = memoryConfig()
      const first = storeOf(store, config)

      first.dispatch('load')
      first.dispatch('fold', { key: 'finances.sources', folded: true })
      first.dispatch('choose', { page: 'finances', choices: { order: null, hidden: [], startsFolded: ['finances.payouts'] } })
      first.dispatch('fold', { key: 'finances.payouts', folded: false })

      const now = ['finances.sources', 'finances.payouts', 'finances.cycles'].map((key) => first.getters.isFolded(key))
      const restarted = storeOf(store, config)

      restarted.dispatch('load')

      const later = ['finances.sources', 'finances.payouts', 'finances.cycles'].map((key) => restarted.getters.isFolded(key))

      assert.deepEqual(now, [true, false, false], 'this session')
      assert.deepEqual(later, [false, true, false], 'after a restart')
      assert.deepEqual([restarted.getters.startHand('log.checklist'), sections.foldedOf('finances.payouts', config.data.sectionChoices, {})], [null, true], 'an own fold with nothing chosen, and the stored choice')
    },
  },
  {
    id: 'reset-record',
    name: 'reset-record: a reset leaves the page no entry and no fold by hand, and keeps the other pages',
    run: async ({ store }) => {
      const config = memoryConfig({ sectionChoices: { version: 1, pages: { log: { hidden: ['log.timeline'] } } } })
      const one = storeOf(store, config)

      one.dispatch('load')
      one.dispatch('choose', { page: 'finances', choices: { order: ['finances.payouts'], hidden: ['finances.treasury'], startsFolded: ['finances.cycles'] } })
      one.dispatch('fold', { key: 'finances.sources', folded: true })
      one.dispatch('reset', 'finances')
      assert.deepEqual(config.data.sectionChoices, { version: 1, pages: { log: { hidden: ['log.timeline'] } } }, 'the record after the reset')
      assert.deepEqual(['finances.sources', 'finances.cycles'].map((key) => one.getters.isFolded(key)), [false, false], 'folds after the reset')
    },
  },
]

// The templates: each top-level panel in document order, with its key (a literal, or the expression of a bound one), and the components each template mounts.
const isPanel = (node) => node.type === 1 && (/(^|\s)panel(\s|$)/.test(JSON.parse(node.staticClass || '""')) || /'panel'/.test(node.classBinding || ''))
const kebab = (name) => name.replace(/([a-z0-9])([A-Z])/g, '$1-$2').toLowerCase()
// Panels that are no section: the map's canvas and the all-clear card have no title, the capability notice belongs to the layout, the recovery ledger is drawn in a dialog, and the Tech Tree's views draw no section.
const NOT_SECTIONS = ['pages/map.vue', 'components/page/CapabilityState.vue', 'components/map/RecoveryLedger.vue', 'components/research/']
const NO_TITLE = ['pages/warnings.vue']

const templateOf = (text, file) => {
  const parsed = sfc.parseComponent(text)

  if (!parsed.template) return null

  const { ast } = sfc.compileTemplate({ source: parsed.template.content, filename: file })
  const items = []
  const kids = (node) => [...(node.children || []), ...((node.ifConditions || []).map((one) => one.block).filter((block) => block !== node)), ...Object.values(node.scopedSlots || {})]
  // A section is written `<v-card is="page-section" section="…">`.
  const isSection = (node) => node.attrsMap.is === 'page-section'
  const visit = (node, inPanel) => {
    if (!node || node.type !== 1) return

    if (isSection(node) && (node.attrsMap.section || node.attrsMap[':section'])) {
      items.push({ kind: 'section', key: node.attrsMap.section || null, bound: node.attrsMap[':section'] || null })
    } else if (isPanel(node) && !inPanel) {
      const head = (node.children || []).some((child) => child.type === 1 && /panel-head/.test(JSON.parse(child.staticClass || '""')))

      items.push({ kind: 'panel', tag: node.tag, head })
    } else if (/^[a-z]+(-[a-z]+)+$/.test(node.tag) && !node.tag.startsWith('v-')) {
      items.push({ kind: 'component', tag: node.tag, embedded: 'embedded' in node.attrsMap })
    }

    kids(node).forEach((child) => visit(child, inPanel || isPanel(node) || isSection(node)))
  }

  visit(ast, false)

  return items
}

const walk = (dir) => fs.readdirSync(dir, { withFileTypes: true }).flatMap((entry) => (entry.isDirectory() ? walk(path.join(dir, entry.name)) : entry.name.endsWith('.vue') ? [path.join(dir, entry.name)] : []))

const STATIC = [
  {
    id: 'registry',
    name: 'registry: every section a page or its components draw is a page-section with a registry key, in the registry order, and every registry key is drawn',
    run: async ({ sections }, texts) => {
      const templates = {}

      walk(renderer).forEach((file) => {
        const rel = path.relative(renderer, file).replace(/\\/g, '/')
        const text = rel === 'pages/log.vue' ? texts.log : rel === 'pages/finances.vue' ? texts.finances : fs.readFileSync(file, 'utf8')

        templates[rel] = templateOf(text, rel) || []
      })

      const components = Object.fromEntries(Object.keys(templates).filter((rel) => rel.startsWith('components/')).map((rel) => [kebab(path.basename(rel, '.vue')), rel]))
      const bare = Object.entries(templates).filter(([rel]) => !NOT_SECTIONS.some((skip) => rel.startsWith(skip))).flatMap(([rel, items]) => items.filter((item) => item.kind === 'panel' && (item.head || !NO_TITLE.includes(rel))).map(() => rel))

      assert.deepEqual(bare, [], 'top-level panels that are no page-section')

      // A page's keys in the order its template draws them, a component's keys at the place the page mounts it (not where it is mounted `embedded`, without its panel); a bound key stands for its family.
      const keysOf = (rel, seen = new Set()) => (templates[rel] || []).flatMap((item) => {
        if (item.kind === 'section') return [item.key || `bound:${item.bound}`]
        if (item.kind === 'component' && !item.embedded && components[item.tag] && !seen.has(item.tag)) return keysOf(components[item.tag], new Set([...seen, item.tag]))

        return []
      })
      const familyOf = (bound) => {
        const match = /`([\w-]+\.[\w-]+)\.\$\{/.exec(bound)

        return match ? match[1] : /'([\w.-]+)'/.exec(bound)[1]
      }
      const drawn = {}
      const wrong = []

      Object.keys(sections.SECTION_PAGES).forEach((name) => {
        const file = name === 'empires' ? 'pages/index.vue' : `pages/${name}.vue`
        const keys = keysOf(file).map((key) => (key.startsWith('bound:') ? familyOf(key.slice(6)) : key))
        const registry = sections.SECTION_PAGES[name].sections.map((one) => one.key)

        drawn[name] = keys
        if (keys.join(' ') !== registry.join(' ')) wrong.push({ page: name, drawn: keys, registry })
      })

      assert.deepEqual(wrong, [], 'pages whose drawn keys differ from their registry entry')
    },
  },
]

// The browser part: one page server over a copy of the fixture save, one Chromium.
let ENV = null
const IDS = { game: FIXTURE.gameName, race: FIXTURE.raceName, GameID: FIXTURE.gameId, RaceID: FIXTURE.raceId }
const OTHER_RACE = { RaceID: 789, NPR: 1, SpecialNPRID: 0 }

// A copy of the fixture save whose log holds one watched event (a boarding combat) for the race in the last day before its newest increment ends, so the Short-interval checklist's own rule opens it.
const plantedSave = async () => {
  const sqlite3 = require('sqlite3')
  const folder = fs.mkdtempSync(path.join(require('os').tmpdir(), 'ae-section-curation-'))
  const file = path.join(folder, 'save.db')

  fs.copyFileSync(path.join(root, FIXTURE.file), file)

  const raw = await new Promise((resolve, reject) => { const db = new sqlite3.Database(file, sqlite3.OPEN_READWRITE, (error) => (error ? reject(error) : resolve(db))) })
  const all = (sql, params = []) => new Promise((resolve, reject) => raw.all(sql, params, (error, rows) => (error ? reject(error) : resolve(rows))))
  const run = (sql, params = []) => new Promise((resolve, reject) => raw.run(sql, params, (error) => (error ? reject(error) : resolve())))

  try {
    const [tip] = await all('select IncrementID as id, GameTime as time, Length as length from FCT_Increments where GameID = ? order by IncrementID desc limit 1', [FIXTURE.gameId])

    await run('delete from FCT_HideEvents where GameID = ? and RaceID = ? and EventID = 220', [FIXTURE.gameId, FIXTURE.raceId])
    await run('insert into FCT_GameLog (IncrementID, GameID, RaceID, SMOnly, Time, EventType, MessageText, SystemID, Xcor, Ycor, IDType, PopulationID) values (?, ?, ?, 0, ?, 220, ?, 0, 0, 0, 0, 0)', [tip.id, FIXTURE.gameId, FIXTURE.raceId, tip.time + tip.length - 40000, 'Boarding Combat: the parties fight.'])
  } finally {
    await new Promise((resolve) => raw.close(resolve))
  }

  return { folder, file }
}

const setUp = async () => {
  const { startPageServer } = require('./lib/page-server')
  const save = await plantedSave()
  const server = await startPageServer({ save: save.file })
  const chrome = await require('playwright').chromium.launch()

  await server.warm(chrome, { routes: [...require('./smoke-pages'), '/finances', '/log'] })
  ENV = { server, chrome, save }
}

const tearDown = async () => {
  if (!ENV) return
  await ENV.chrome.close().catch(() => {})
  await ENV.server.stop().catch(() => {})
  fs.rmSync(ENV.save.folder, { recursive: true, force: true })
}

// In the page: the section navigation's ticks, as keys, after a fresh scan.
const TICKS = () => {
  const nav = document.querySelector('.section-nav-root').__vue__

  nav.scan()

  return nav.sections.map((one) => one.key)
}

// In the page: what one section shows: whether drawn, folded, its head shown, a part after its head shown.
const SECTION = (key) => {
  const panel = document.querySelector(`.v-main [data-section="${key}"]`)

  if (!panel) return { drawn: false }

  const head = [...panel.children].find((child) => child.classList.contains('panel-head'))
  const rest = [...panel.children].filter((child) => child !== head && getComputedStyle(child).display !== 'none' && child.getClientRects().length)

  return { drawn: true, folded: panel.hasAttribute('data-folded'), head: Boolean(head && head.getClientRects().length), body: rest.length > 0 }
}

const RECORD = () => JSON.parse(JSON.stringify(window.$app.$store.getters.config.get('sectionChoices') || null))

// Run in every page of the context before the app: counts, per key, the elements ever drawn as that section in place, outside the section grid; a page opened with a chosen order draws none of its sections there.
const COUNT_SECTIONS = () => {
  const seen = new WeakSet()

  window.__sectionElements = {}
  new MutationObserver((records) => records.forEach((record) => record.addedNodes.forEach((node) => {
    if (node.nodeType !== 1) return

    ;[node, ...node.querySelectorAll('[data-section]')].filter((element) => element.dataset.section && !seen.has(element) && !element.closest('[data-section-grid]')).forEach((element) => {
      seen.add(element)
      window.__sectionElements[element.dataset.section] = (window.__sectionElements[element.dataset.section] || 0) + 1
    })
  }))).observe(document, { childList: true, subtree: true })
}

// In the page: what a drawn section carries: its classes, its style scopes, those of its head and those of the part after its head.
const PLACEMENT = (key) => {
  const panel = document.querySelector(`.v-main [data-section="${key}"]`)
  const scopes = (element) => (element ? element.getAttributeNames().filter((name) => name.startsWith('data-v-')).sort() : null)
  const head = [...panel.children].find((child) => child.classList.contains('panel-head'))
  const body = [...panel.children].find((child) => child !== head && !child.matches('.section-guide, [data-section-guide]'))

  return { classes: [...panel.classList].sort(), attributes: panel.getAttributeNames().filter((name) => !name.startsWith('data-v-') && name !== 'class' && name !== 'style').sort(), scopes: scopes(panel), head: scopes(head), body: scopes(body), grid: Boolean(panel.closest('[data-section-grid]')) }
}

const quiet = (page) => page.waitForTimeout(400)

// In the page: a box of an element, null when there is none.
const BOX = (selector) => {
  const element = document.querySelector(selector)

  if (!element) return null

  const { top, bottom, left, right } = element.getBoundingClientRect()

  return { top, bottom, left, right }
}

// In the page: the middle of the first letters of a section's title, off every control of its head, once the section is scrolled into view.
const TITLE_POINT = (key) => {
  const panel = document.querySelector(`.v-main [data-section="${key}"]`)
  const head = [...panel.children].find((child) => child.classList.contains('panel-head'))
  const walker = document.createTreeWalker(head, NodeFilter.SHOW_TEXT)

  head.scrollIntoView({ block: 'center', behavior: 'instant' })

  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    if (node.textContent.trim().length >= 4 && !node.parentElement.closest('a, button, [tabindex], .v-btn, .v-chip')) {
      const start = node.textContent.search(/\S/)
      const range = document.createRange()

      range.setStart(node, start)
      range.setEnd(node, start + 4)

      const { left, top, width, height } = range.getBoundingClientRect()

      return { x: left + width / 2, y: top + height / 2 }
    }
  }

  return null
}

// In the page: the middle of an element, once it is scrolled into view.
const MIDDLE = (selector) => {
  const element = document.querySelector(selector)

  element.scrollIntoView({ block: 'center', behavior: 'instant' })

  const { left, top, width, height } = element.getBoundingClientRect()

  return { x: left + width / 2, y: top + height / 2 }
}

// In the page: the drawer's rows in the order of the list, and in the order they are seen from the top, with the middle of each name; `apart` says whether each row seen stands a whole row below the one above it, so none covers another and the gap shows.
const DRAWER_ROWS = () => {
  const rows = [...document.querySelectorAll('[data-sections-drawer] [data-section-row]')].map((row) => {
    const box = row.getBoundingClientRect()
    const name = row.querySelector('.sections-drawer__name').getBoundingClientRect()

    return { key: row.dataset.sectionRow, middle: box.top + box.height / 2, height: box.height, x: name.left + name.width / 2 }
  })
  const seen = rows.slice().sort((a, b) => a.middle - b.middle)

  return { listed: rows.map((row) => row.key), seen: seen.map((row) => row.key), apart: seen.every((row, index) => !index || row.middle - seen[index - 1].middle >= row.height - 1), rows }
}

// Whether hovering or focusing the control opens a tooltip it is described by, and whether it names itself; the tooltip is closed again before it returns.
const tooltipOf = async (page, selector, how) => {
  const target = page.locator(selector).first()
  const described = (one) => {
    const element = document.querySelector(one)
    const ids = ((element && element.getAttribute('aria-describedby')) || '').split(/\s+/).filter(Boolean)

    return ids.some((id) => {
      const tip = document.getElementById(id)

      return Boolean(tip) && tip.getAttribute('role') === 'tooltip' && tip.getClientRects().length > 0
    })
  }

  if (how === 'hover') await target.hover()
  else await target.focus()

  const shown = await page.waitForFunction(described, selector, { timeout: 5000 }).then(() => true, () => false)
  const named = Boolean((await target.getAttribute('aria-label')) || '')

  await page.mouse.move(700, 20)
  await target.evaluate((element) => element.blur())
  await page.waitForFunction((one) => !document.querySelector('.ae-help-tooltip.menuable__content__active') && document.querySelector(one), selector, { timeout: 5000 }).catch(() => {})

  return { shown, named }
}

// Clicks a control of the drawer and says whether it could: a disabled control is not clicked (the oracles then read what it left undone), so a fault that disables one never ends the run on a click's timeout.
const drawerClick = async (page, key, control) => {
  if (!(await page.locator('[data-sections-drawer].v-navigation-drawer--open').count())) {
    await page.click('[data-sections-button]')
    await page.waitForSelector('[data-sections-drawer].v-navigation-drawer--open')
  }

  const target = page.locator(key ? `[data-section-row="${key}"] [${control}]` : `[${control}]`)

  await target.waitFor()
  if (await target.isDisabled()) return false

  await target.click()
  await quiet(page)

  return true
}

const closeDrawer = async (page) => {
  await page.click('[data-sections-close]')
  await page.waitForFunction(() => !document.querySelector('[data-sections-drawer].v-navigation-drawer--open') && !document.querySelector('.v-overlay--active'))
  await quiet(page)
}

// One observation of the curation flows with the files of `texts` served; `parts` picks the flows.
const observe = async (texts, parts) => {
  const { openRoute, LIMIT } = require('./lib/app-page')
  const { settled } = require('./lib/browser-observe')
  const pageLoading = require('./page-loading')
  const replaced = Object.keys(FILES).filter((name) => texts[name] !== ORIGINALS[name])

  replaced.forEach((name) => ENV.server.replace(FILES[name], texts[name]))

  const context = await ENV.chrome.newContext({ viewport: { width: 1920, height: 1080 } })
  const seen = { errors: [] }

  await context.addInitScript(COUNT_SECTIONS)

  try {
    const open = async (route) => {
      const { page } = await openRoute(context, ENV.server.url, { ...IDS, route })

      page.on('pageerror', (error) => seen.errors.push(error.message))
      await quiet(page)

      return page
    }

    if (parts.includes('drawn')) {
      const page = await open('/production')

      seen.drawn = {}

      for (const route of require('./smoke-pages')) {
        await page.evaluate((target) => window.$app.$router.push(target, () => {}, () => {}), route)
        await page.waitForFunction(pageLoading.arrived, route, { timeout: LIMIT })
        await settled(page, { limit: LIMIT, loading: pageLoading })
        await page.waitForTimeout(1500)
        seen.drawn[route] = await page.evaluate(TICKS)
      }

      await page.close()
    }

    if (parts.includes('finances')) {
      let page = await open('/finances')
      const pick = async () => ({ ticks: await page.evaluate(TICKS), sources: await page.evaluate(SECTION, 'finances.sources'), payouts: await page.evaluate(SECTION, 'finances.payouts'), treasury: await page.evaluate(SECTION, 'finances.treasury'), record: await page.evaluate(RECORD) })

      seen.initial = await pick()
      await drawerClick(page, 'finances.treasury', 'data-section-shown')
      seen.hidden = await pick()
      seen.badge = await page.evaluate(() => ({ count: window.$app.$store.getters['sections/hiddenCount']('finances'), badge: document.querySelector('[data-sections-button] .v-badge__badge').textContent.trim() }))
      await drawerClick(page, 'finances.treasury', 'data-section-shown')
      seen.shown = await pick()
      await closeDrawer(page)
      await page.click('[data-section="finances.sources"] [data-section-fold]')
      await quiet(page)
      seen.folded = await pick()
      await drawerClick(page, 'finances.payouts', 'data-section-starts-folded')
      await drawerClick(page, 'finances.payouts', 'data-section-up')
      await closeDrawer(page)
      seen.moved = await pick()
      await page.close()

      page = await open('/finances')
      seen.reloaded = await pick()
      seen.reloadedMounts = await page.evaluate(() => window.__sectionElements['finances.payouts'] || 0)
      await page.evaluate((race) => window.$app.$store.commit('setRace', race), OTHER_RACE)
      await page.waitForTimeout(3000)
      seen.otherRace = await pick()
      await page.evaluate((race) => window.$app.$store.commit('setRace', race), { RaceID: IDS.RaceID, NPR: 0, SpecialNPRID: 0 })
      await page.waitForTimeout(3000)
      const resetEnabled = await drawerClick(page, null, 'data-sections-reset')

      await closeDrawer(page)
      seen.reset = { ...(await pick()), resetEnabled }
      await page.close()
    }

    if (parts.includes('log')) {
      // The checklist once its diagnosis is read (the panel's `pending` is false).
      const ready = () => page.waitForFunction(() => {
        let vm = (document.querySelector('[data-section="log.checklist"]') || {}).__vue__

        while (vm && !(vm.$options.props && vm.$options.props.pending)) vm = vm.$parent

        return Boolean(vm) && vm.pending === false
      }, null, { timeout: 120000 })
      const checklist = () => page.evaluate(() => {
        const toggle = document.querySelector('[data-section="log.checklist"] [data-diagnostic-toggle]')

        return toggle ? toggle.getAttribute('aria-expanded') : null
      })
      let page = await open('/log')

      await ready()
      seen.checklistBefore = await checklist()
      seen.inPlace = await page.evaluate(PLACEMENT, 'log.pinned')
      await drawerClick(page, 'log.checklist', 'data-section-starts-folded')
      seen.checklistLive = await checklist()
      await page.close()
      page = await open('/log')
      await ready()
      seen.checklistAfter = await checklist()
      await page.evaluate(() => {
        const { getters, dispatch } = window.$app.$store

        return dispatch('sections/choose', { page: 'log', choices: { ...getters['sections/choicesOf']('log'), order: ['log.events', 'log.timeline', 'log.checklist', 'log.archive', 'log.pinned'] } })
      })
      await page.waitForSelector('[data-section-grid] [data-section="log.pinned"]')
      await quiet(page)
      seen.inGrid = await page.evaluate(PLACEMENT, 'log.pinned')
      await page.close()
    }

    if (parts.includes('about')) {
      // A chosen order for About is stored, then the window opens on About first, as the app does when it starts there.
      const page = await open('/about')

      await page.evaluate(() => window.$app.$store.dispatch('sections/choose', { page: 'about', choices: { order: ['about.contribute', 'about.credits', 'about.built-with', 'about.data', 'about.links', 'about.app'], hidden: [], startsFolded: [] } }))
      // The window is on About already, so a reload starts the app there.
      await page.reload()
      await page.waitForSelector('[data-section-grid] [data-section="about.app"]', { timeout: 120000 })
      await page.waitForTimeout(3000)
      seen.aboutMounts = await page.evaluate(() => window.__sectionElements['about.app'] || 0)
      await page.close()
    }

    if (parts.includes('ui')) {
      let page = await open('/finances')
      const folded = (key) => page.evaluate((one) => document.querySelector(`.v-main [data-section="${one}"]`).hasAttribute('data-folded'), key)

      await page.evaluate(() => window.$app.$store.dispatch('sections/reset', 'finances'))
      await quiet(page)
      seen.column = { help: await page.evaluate(BOX, '.section-nav__help .ae-help-popover__trigger'), sections: await page.evaluate(BOX, '[data-sections-button]') }
      seen.tips = { sectionsHover: await tooltipOf(page, '[data-sections-button]', 'hover'), sectionsFocus: await tooltipOf(page, '[data-sections-button]', 'focus') }

      // A double-click on the title, then another; then on a chip and on a button of a head.
      const title = await page.evaluate(TITLE_POINT, 'finances.sources')

      await page.evaluate(() => window.getSelection().removeAllRanges())
      await page.mouse.dblclick(title.x, title.y)
      await quiet(page)
      seen.dbl = { first: await folded('finances.sources'), selection: await page.evaluate(() => window.getSelection().toString()) }
      await page.mouse.dblclick(title.x, title.y)
      await quiet(page)
      seen.dbl.second = await folded('finances.sources')

      const chip = await page.evaluate(MIDDLE, '.v-main [data-section="finances.reconciliation"] > .panel-head .v-chip')

      await page.mouse.dblclick(chip.x, chip.y)
      await quiet(page)
      seen.dbl.chip = await folded('finances.reconciliation')

      const button = await page.evaluate(MIDDLE, '.v-main [data-section="finances.cycles"] > .panel-head .v-btn-toggle .v-btn')

      await page.mouse.dblclick(button.x, button.y)
      await quiet(page)
      seen.dbl.button = await folded('finances.cycles')

      // A drag of the first row with the mouse onto the place of the fourth, read while held, then dropped.
      await page.click('[data-sections-button]')
      await page.waitForSelector('[data-sections-drawer].v-navigation-drawer--open')
      await quiet(page)

      const start = await page.evaluate(DRAWER_ROWS)
      const [grabbed, , , fourth] = start.rows
      const settledRows = () => page.waitForFunction(() => [...document.querySelectorAll('[data-sections-drawer] [data-section-row]')].every((row) => !row.getAnimations().length), null, { timeout: 5000 })

      await page.mouse.move(grabbed.x, grabbed.middle)
      await page.mouse.down()
      await page.mouse.move(grabbed.x, fourth.middle, { steps: 12 })
      await settledRows()
      seen.drag = { before: start.listed, during: await page.evaluate(DRAWER_ROWS) }
      await page.mouse.up()
      await quiet(page)
      seen.drag.after = await page.evaluate(DRAWER_ROWS)
      seen.drag.stored = await page.evaluate(() => window.$app.$store.getters['sections/orderOf']('finances'))
      await page.close()

      // About's credits fold themselves: a double-click on their title works their own toggle.
      page = await open('/about')

      const expanded = () => page.evaluate(() => document.querySelector('[data-about-toggle="credits"]').getAttribute('aria-expanded'))
      const credits = await page.evaluate(TITLE_POINT, 'about.credits')

      seen.own = { before: await expanded() }
      await page.mouse.dblclick(credits.x, credits.y)
      await quiet(page)
      seen.own.after = await expanded()

      // A custom page puts its edit button in the column.
      await page.evaluate(() => window.$app.$store.dispatch('sections/putCustomPage', { id: 'page-curation', name: 'Curation', category: 'economy', layout: 'flex', entries: [] }))
      await page.evaluate(() => window.$app.$router.push('/custom?page=page-curation', () => {}, () => {}))
      await page.waitForSelector('[data-custom-edit]')
      await quiet(page)
      seen.column.customHelp = await page.evaluate(BOX, '.section-nav__help .ae-help-popover__trigger')
      seen.column.edit = await page.evaluate(BOX, '[data-custom-edit]')
      seen.tips.editHover = await tooltipOf(page, '[data-custom-edit]', 'hover')
      seen.tips.editFocus = await tooltipOf(page, '[data-custom-edit]', 'focus')
      await page.click('[data-custom-edit]')
      await quiet(page)
      seen.column.editPressed = await page.evaluate(() => ({ pressed: document.querySelector('[data-custom-edit]').getAttribute('aria-pressed'), editor: Boolean(document.querySelector('.v-main [data-section="custom.editor"]')) }))
      await page.close()
    }

    if (parts.includes('rail')) {
      const small = await ENV.chrome.newContext({ viewport: { width: 1280, height: 720 } })

      try {
        const { page } = await openRoute(small, ENV.server.url, { ...IDS, route: '/finances' })

        page.on('pageerror', (error) => seen.errors.push(error.message))
        await quiet(page)
        await page.evaluate(() => {
          const { dispatch } = window.$app.$store
          const categories = [1, 2, 3, 4, 5].map((n) => ({ id: `category-rail-${n}`, name: `Rail ${n}`, icon: 'mdi-star-outline' }))

          return categories.reduce((done, one) => done.then(() => dispatch('sections/putCustomCategory', one)).then(() => dispatch('sections/putCustomPage', { id: `page-${one.id}`, name: one.name, category: one.id, layout: 'flex', entries: [] })), Promise.resolve())
        })
        await quiet(page)
        seen.rail = await page.evaluate(RAIL_REACH)
        // The flyouts of the ninth category (Design) and of the tenth (the first planted): the Ctrl key each advertises, as the flyout is given it and as its meta shows it.
        seen.flyoutKeys = {}

        for (const label of ['Design', 'Rail 1']) {
          await page.locator('.rail [data-rail-categories] .rail__item').filter({ has: page.locator('.rail__label', { hasText: new RegExp(`^${label}$`) }) }).hover()
          await page.waitForFunction((title) => { const panel = document.querySelector('.section-flyout'); return Boolean(panel) && panel.textContent.includes(title) }, label, { timeout: 10000 }).catch(() => {})
          seen.flyoutKeys[label] = await page.evaluate(() => {
            const panel = document.querySelector('.section-flyout')
            const flyout = panel && panel.__vue__ && (panel.__vue__.$options.name === 'SectionFlyout' || 'shortcut' in panel.__vue__.$props ? panel.__vue__ : panel.__vue__.$parent)
            const meta = panel && panel.querySelector('.flyout-panel__meta')
            const shown = meta ? meta.textContent.match(/Ctrl\s+(\S+)/) : null

            return { given: flyout && flyout.$props && 'shortcut' in flyout.$props ? flyout.shortcut : 'absent', shown: shown ? shown[1] : null }
          })
        }
      } finally {
        await small.close().catch(() => {})
      }
    }
  } finally {
    await context.close().catch(() => {})
    replaced.forEach((name) => ENV.server.replace(FILES[name], null))
  }

  return seen
}

// In the page: whether Empires, Settings and About are fully in the window, before and after each category of the rail is focused in turn; whether each focused category lies fully in the visible part of the category list; and how many categories the list hid before.
const RAIL_REACH = () => {
  const list = document.querySelector('.rail [data-rail-categories]')
  const categories = [...list.querySelectorAll('.rail__item')]
  const fixed = [document.querySelector('.rail .rail__empire'), ...[...document.querySelectorAll('.rail .rail__item')].filter((item) => !categories.includes(item))]
  const inside = (element, top, bottom) => {
    const box = element.getBoundingClientRect()

    return box.top >= top - 1 && box.bottom <= bottom + 1
  }
  const view = () => {
    const box = list.getBoundingClientRect()

    return [Math.max(0, box.top), Math.min(window.innerHeight, box.bottom)]
  }
  const fixedShown = () => fixed.map((element) => inside(element, 0, window.innerHeight))
  const before = fixedShown()
  const hidden = categories.filter((item) => !inside(item, ...view())).length
  const reached = categories.map((item) => {
    item.focus()

    return inside(item, ...view())
  })

  return { count: categories.length, hidden, before, after: fixedShown(), reached }
}

const DEFAULT_FINANCES = ['finances.cycles', 'finances.sources', 'finances.treasury', 'finances.reconciliation', 'finances.payouts', 'finances.shipping-runway']
const MOVED_FINANCES = ['finances.cycles', 'finances.sources', 'finances.treasury', 'finances.payouts', 'finances.reconciliation', 'finances.shipping-runway']
const FOURTH_PLACE = ['finances.sources', 'finances.treasury', 'finances.reconciliation', 'finances.cycles', 'finances.payouts', 'finances.shipping-runway']

// A button stands below another in its column: under it, centred on the same line within 2 px, with less than a button's height between them.
const below = (upper, lower) => Boolean(upper && lower) && lower.top >= upper.bottom && lower.top - upper.bottom < 24 && Math.abs((lower.left + lower.right) / 2 - (upper.left + upper.right) / 2) <= 2

const PAGE = [
  {
    id: 'drawn',
    part: 'drawn',
    name: 'drawn: on every smoke route the ticks are the page\'s keys, in the registry order',
    run: async ({ sections }, seen) => {
      const wrong = Object.entries(seen.drawn).filter(([route, ticks]) => {
        const name = sections.pageOfRoute(route)
        const order = sections.sectionsOf(name).map((one) => one.key)
        const places = ticks.map((key) => order.indexOf(key))

        return places.some((place, index) => place < 0 || (index && place < places[index - 1]))
      })

      assert.deepEqual(wrong, [], 'routes whose ticks are not registry keys in order')
      assert.ok(Object.values(seen.drawn).flat().length >= 100, `the smoke routes draw sections (${Object.values(seen.drawn).flat().length})`)
    },
  },
  {
    id: 'hide',
    part: 'finances',
    name: 'hide: a hidden section leaves the page and its tick, and comes back in its place',
    run: async (_modules, seen) => {
      assert.deepEqual(seen.initial.ticks, DEFAULT_FINANCES, 'the ticks at first')
      assert.deepEqual([seen.hidden.treasury.drawn, seen.hidden.ticks], [false, DEFAULT_FINANCES.filter((key) => key !== 'finances.treasury')], 'hidden')
      assert.deepEqual([seen.shown.treasury.drawn, seen.shown.ticks], [true, DEFAULT_FINANCES], 'shown again')
      assert.deepEqual(seen.badge, { count: 1, badge: '1' }, 'the hidden count and the button\'s badge while one section is hidden')
    },
  },
  {
    id: 'fold',
    part: 'finances',
    name: 'fold: a fold keeps the head and the tick and hides the rest',
    run: async (_modules, seen) => {
      assert.deepEqual(seen.initial.sources, { drawn: true, folded: false, head: true, body: true }, 'before')
      assert.deepEqual(seen.folded.sources, { drawn: true, folded: true, head: true, body: false }, 'folded')
      assert.deepEqual(seen.folded.ticks, DEFAULT_FINANCES, 'the ticks while folded')
    },
  },
  {
    id: 'reload',
    part: 'finances',
    name: 'reload: the order and "starts folded" are kept across a reload',
    run: async (_modules, seen) => {
      assert.deepEqual(seen.moved.ticks, MOVED_FINANCES, 'moved')
      assert.deepEqual([seen.reloaded.ticks, seen.reloaded.payouts.folded], [MOVED_FINANCES, true], 'after a reload')
    },
  },
  {
    id: 'hand-fold-restart',
    part: 'finances',
    name: 'hand-fold-restart: a section folded by hand opens unfolded after a reload',
    run: async (_modules, seen) => {
      assert.deepEqual([seen.moved.sources.folded, seen.reloaded.sources.folded, seen.reloaded.record.pages.finances.startsFolded], [true, false, ['finances.payouts']], 'folded by hand, then reloaded')
    },
  },
  {
    id: 'race-switch',
    part: 'finances',
    name: 'race-switch: a chosen order is kept across a race switch',
    run: async (_modules, seen) => {
      const drawn = seen.otherRace.ticks
      const places = drawn.map((key) => MOVED_FINANCES.indexOf(key))

      assert.ok(drawn.includes('finances.payouts') && drawn.includes('finances.reconciliation'), `the other race draws the moved sections (${drawn.join(', ')})`)
      assert.ok(places.every((place, index) => place >= 0 && (!index || place > places[index - 1])), `the other race's ticks in the chosen order (${drawn.join(', ')})`)
    },
  },
  {
    id: 'reset',
    part: 'finances',
    name: 'reset: the designed order, every section shown and none folded',
    run: async (_modules, seen) => {
      assert.deepEqual([seen.reset.resetEnabled, seen.reset.ticks, seen.reset.payouts.folded, seen.reset.record.pages.finances], [true, DEFAULT_FINANCES, false, undefined], 'the reset offered, and the page after it')
    },
  },
  {
    id: 'mount-once',
    part: 'finances',
    name: 'mount-once: a page opened with a chosen order makes its sections in the grid only, never first in place',
    run: async (_modules, seen) => {
      assert.equal(seen.reloadedMounts, 0, 'elements made in place for finances.payouts')
    },
  },
  {
    id: 'direct-open',
    part: 'about',
    name: 'direct-open: a page the window opens first draws the stored order from its first render',
    run: async (_modules, seen) => {
      assert.equal(seen.aboutMounts, 0, 'elements made in place for about.app')
    },
  },
  {
    id: 'grid-placement',
    part: 'log',
    name: 'grid-placement: the grid draws a section with the classes, attributes and style scopes it has in place, and a head keeps its scope',
    run: async (_modules, seen) => {
      assert.deepEqual([seen.inPlace.grid, seen.inGrid.grid], [false, true], 'drawn in place, then by the grid')
      assert.deepEqual({ classes: seen.inGrid.classes, attributes: seen.inGrid.attributes, scopes: seen.inGrid.scopes }, { classes: seen.inPlace.classes, attributes: seen.inPlace.attributes, scopes: seen.inPlace.scopes }, 'the panel in the grid against in place')
      assert.ok(seen.inPlace.classes.includes('mb-3') && seen.inPlace.scopes.length >= 2, `the page gives the panel component a class and its scope (${seen.inPlace.classes.join(' ')}; ${seen.inPlace.scopes.join(' ')})`)
      assert.deepEqual([seen.inPlace.head, seen.inGrid.head], [seen.inPlace.body, seen.inGrid.body], 'the head\'s scopes against the body\'s')
    },
  },
  {
    id: 'checklist-live',
    part: 'log',
    name: 'checklist-live: a "starts folded" stored while the Game Log is open folds the checklist at once',
    run: async (_modules, seen) => {
      assert.deepEqual([seen.checklistBefore, seen.checklistLive], ['true', 'false'], 'open by its rule, then folded by the choice')
    },
  },
  {
    id: 'checklist-override',
    part: 'log',
    name: 'checklist-override: a stored "starts folded" folds the checklist that its own rule opens',
    run: async (_modules, seen) => {
      assert.deepEqual([seen.checklistBefore, seen.checklistAfter], ['true', 'false'], 'open by its rule, then folded by the stored choice')
    },
  },
  {
    id: 'column',
    part: 'ui',
    name: 'column: the Sections button and a page\'s own button sit below the help button, and the page\'s button reaches the page',
    run: async (_modules, seen) => {
      const { help, sections, customHelp, edit, editPressed } = seen.column

      assert.deepEqual([below(help, sections), below(customHelp, edit)], [true, true], `below the help button (help ${JSON.stringify(help)}, sections ${JSON.stringify(sections)}; custom help ${JSON.stringify(customHelp)}, edit ${JSON.stringify(edit)})`)
      assert.deepEqual(editPressed, { pressed: 'true', editor: true }, 'the edit button pressed, and the editor drawn')
    },
  },
  {
    id: 'tooltips',
    part: 'ui',
    name: 'tooltips: each button of the column names itself and opens a tooltip it is described by on hover and on focus',
    run: async (_modules, seen) => {
      const expected = { shown: true, named: true }

      assert.deepEqual(seen.tips, { sectionsHover: expected, sectionsFocus: expected, editHover: expected, editFocus: expected }, 'the tooltips and names')
    },
  },
  {
    id: 'head-dblclick',
    part: 'ui',
    name: 'head-dblclick: a double-click on a section\'s title folds it, and a second unfolds it',
    run: async (_modules, seen) => {
      assert.deepEqual([seen.dbl.first, seen.dbl.second], [true, false], 'folded after one double-click, unfolded after another')
    },
  },
  {
    id: 'head-no-select',
    part: 'ui',
    name: 'head-no-select: a double-click on a section\'s title selects no text',
    run: async (_modules, seen) => {
      assert.equal(seen.dbl.selection, '', 'the text selected')
    },
  },
  {
    id: 'head-control',
    part: 'ui',
    name: 'head-control: a double-click on a chip or a button of a head folds nothing',
    run: async (_modules, seen) => {
      assert.deepEqual([seen.dbl.chip, seen.dbl.button], [false, false], 'folded after a double-click on a chip, on a button')
    },
  },
  {
    id: 'own-fold-dblclick',
    part: 'ui',
    name: 'own-fold-dblclick: a double-click on the title of a section that folds itself works its own toggle',
    run: async (_modules, seen) => {
      assert.ok(['true', 'false'].includes(seen.own.before), `the credits' toggle is read (${seen.own.before})`)
      assert.equal(seen.own.after, seen.own.before === 'true' ? 'false' : 'true', 'the credits\' toggle after a double-click')
    },
  },
  {
    id: 'drag-live',
    part: 'ui',
    name: 'drag-live: while dragged, the rows stand in the order the drop stores, the row dragged onto the fourth place standing fourth',
    run: async (_modules, seen) => {
      const { before, during, after, stored } = seen.drag

      assert.deepEqual(before, DEFAULT_FINANCES, 'the rows before the drag')
      assert.deepEqual([during.listed, during.seen, during.apart], [FOURTH_PLACE, FOURTH_PLACE, true], 'the rows during the drag, listed, as seen, and whether each stands a whole row apart')
      assert.deepEqual([after.listed, after.seen, stored], [during.seen, during.seen, during.seen], 'the rows after the drop, and the stored order, against those seen at the drop')
    },
  },
  {
    id: 'rail',
    part: 'rail',
    name: 'rail: with five custom categories at 1280x720, Empires, Settings and About stay in the window and every category scrolls into view when focused',
    run: async (_modules, seen) => {
      const { count, hidden, before, after, reached } = seen.rail

      assert.ok(count >= 14 && hidden > 0, `the planted categories outgrow the rail (${count} categories, ${hidden} hidden at first)`)
      assert.deepEqual([before, after], [[true, true, true], [true, true, true]], 'Empires, Settings and About fully in the window, before and after the categories are focused')
      assert.deepEqual(reached, Array(count).fill(true), 'each category in view once focused')
    },
  },
  {
    id: 'flyout-key',
    part: 'rail',
    name: 'flyout-key: the ninth category\'s flyout advertises Ctrl 9, and a category past the ninth advertises no key, as the key handler takes 1 to 9',
    run: async (_modules, seen) => {
      assert.deepEqual(seen.flyoutKeys, { Design: { given: 9, shown: '9' }, 'Rail 1': { given: null, shown: null } }, 'the key given to each flyout and the key its meta shows')
    },
  },
]

// A template literal of pixels as a component writes it, `${<expression>}px` in backquotes.
const pixels = (expression) => ['`$', '{', expression, '}px`'].join('')

const MUTANTS = [
  { name: 'a new key goes last', target: 'sections', from: 'result.splice(before === undefined ? 0 : result.indexOf(before) + 1, 0, key)', to: 'result.push(key)', fails: ['order-new-key'] },
  { name: 'unknown keys are kept', target: 'sections', from: "const keysIn = (list, known) => (Array.isArray(list) ? [...new Set(list.filter((key) => typeof key === 'string' && known.has(key)))] : [])", to: "const keysIn = (list, known) => (Array.isArray(list) ? [...new Set(list.filter((key) => typeof key === 'string' && (known.has(key) || key.includes('.'))))] : [])", fails: ['unknown-keys'] },
  { name: 'a fold by hand is ignored', target: 'sections', from: 'if (session && Object.prototype.hasOwnProperty.call(session, key)) return session[key]', to: 'if (session && false) return session[key]', fails: ['fold-state'] },
  { name: 'a fold by hand is stored', target: 'store', from: "  fold ({ commit }, { key, folded }) {\n    commit('setFold', { key, folded })", to: "  fold ({ commit, state, rootGetters }, { key, folded }) {\n    commit('setFold', { key, folded })\n    const choices = choicesIn(state.record, key.split('.')[0])\n    commit('setRecord', saveChoices(rootGetters.config, key.split('.')[0], { ...choices, startsFolded: folded ? [...choices.startsFolded, key] : choices.startsFolded.filter((one) => one !== key) }))", fails: ['fold-state', 'hand-fold-restart'] },
  { name: 'a reset keeps the folds by hand', target: 'store', from: "    Object.keys(state.session).filter((key) => key.split('.')[0] === page).forEach((key) => commit('clearFold', key))\n", to: '', fails: ['reset-record'] },
  { name: 'a page key that is not in the registry', target: 'finances', from: 'section="finances.payouts"', to: 'section="finances.payout"', fails: ['registry'] },
  { name: 'a hidden section is drawn', target: 'pageSection', from: '    if (this.hidden) return h()\n', to: '', fails: ['hide'] },
  { name: 'the grid drops the classes of the panel component', target: 'pageSection', from: 'const placeholders = elsewhere ? placeholdersOf(this) : []', to: 'const placeholders = elsewhere ? [this.$vnode] : []', fails: ['grid-placement'] },
  { name: 'a section first mounts in place', target: 'pageSection', from: "if (this.inGrid) return h('span',", to: "if (this.inGrid && this._isMounted) return h('span',", fails: ['mount-once'] },
  { name: 'the choices load after the page is made', target: 'layout', from: "        this.$store.dispatch('sections/load')", to: "        this.$router.onReady(() => setTimeout(() => this.$store.dispatch('sections/load'), 1500))", fails: ['direct-open'] },
  { name: 'the checklist keeps the fold it opened with', target: 'log', from: '    storedDiagnosticHand(hand) {\n      this.diagnosticHand = hand\n    },\n', to: '', fails: ['checklist-live'] },
  { name: 'a folded section keeps its body', target: 'pageSection', from: "if (this.folded) attrs['data-folded'] = ''", to: 'void this.folded', fails: ['fold'] },
  { name: 'a choice is not stored', target: 'store', from: "commit('setRecord', saveChoices(rootGetters.config, page, choices))", to: "commit('setRecord', withChoices(state.record, page, choices))", fromImport: true, fails: ['reload'] },
  { name: 'the grid never draws a chosen order', target: 'grid', from: 'active () { return Boolean(this.page) && Boolean(SECTION_PAGES[this.page]) && !isDefaultOrder(this.page, this.order) },', to: 'active () { return false },', fails: ['reload'] },
  { name: 'the arrows move the wrong way', target: 'drawer', from: 'order.splice(index + step, 0, key)', to: 'order.splice(index - step, 0, key)', fails: ['reload'] },
  { name: 'a reset keeps the order', target: 'drawer', from: "this.$store.dispatch('sections/reset', this.page)", to: "this.$store.dispatch('sections/choose', { page: this.page, choices: { order: this.choices.order, hidden: [], startsFolded: [] } })", fails: ['reset'] },
  { name: 'the checklist ignores its stored fold', target: 'log', from: "diagnosticHand: this.sectionHost ? this.sectionHost.startHand('log.checklist') : this.$store.getters['sections/startHand']('log.checklist'),", to: 'diagnosticHand: null,', fails: ['checklist-override'] },
  { name: 'the ticks are keyed by place and title', target: 'nav', from: 'key: panel.dataset.section || ', to: 'key: ', fails: ['drawn'] },
  { name: 'the column stays left of the help button', target: 'nav', from: `return { top: ${pixels('bar + top + COLUMN_TOP + COLUMN_BUTTON + COLUMN_GAP')}, right: ${pixels('right')} }`, to: `return { top: ${pixels('bar + top + 6')}, right: ${pixels('right + 32')} }`, fails: ['column'] },
  { name: 'the Sections button has no tooltip', target: 'nav', from: 'text="Sections of the page" placement="left"', to: 'text="Sections of the page" placement="left" disabled', fails: ['tooltips'] },
  { name: 'a double-click on a head works no toggle', target: 'pageSection', from: 'if (toggle) toggle.click()', to: 'void toggle', fails: ['head-dblclick', 'own-fold-dblclick'] },
  { name: 'a double-click on a head selects its text', target: 'pageSection', from: 'if (event.detail > 1 && offControl(event)) event.preventDefault()', to: 'void offControl', fails: ['head-no-select'] },
  { name: 'a double-click on a head control folds the section', target: 'pageSection', from: 'return !control || !event.currentTarget.contains(control)', to: 'return true', fails: ['head-control'] },
  { name: 'a section that folds itself looks for the fold toggle', target: 'pageSection', from: "ownFold ? OWN_TOGGLE : '[data-section-fold]'", to: "'[data-section-fold]'", fails: ['own-fold-dblclick'] },
  { name: 'a dragged row passes a row only past its whole height', target: 'drawer', from: 'if (edge + elements[key].offsetHeight / 2 >= top) break', to: 'if (edge + elements[key].offsetHeight >= top) break', fails: ['drag-live'] },
  { name: 'the drop puts the row last', target: 'drawer', from: 'const order = this.preview\n', to: 'const order = this.preview.filter((key) => key !== this.dragging).concat(this.dragging)\n', fails: ['drag-live'] },
  { name: 'the moved rows stay where they were seen', target: 'drawer', from: "        element.style.transition = ''\n        element.style.transform = ''\n", to: "        element.style.transition = ''\n", fails: ['drag-live'] },
  { name: 'a category past the ninth advertises a key', target: 'layout', from: ':shortcut="railSections.indexOf(flyoutSection) < 9 ? railSections.indexOf(flyoutSection) + 1 : null"', to: ':shortcut="railSections.indexOf(flyoutSection) + 1"', fails: ['flyout-key'] },
  // eslint-disable-next-line no-template-curly-in-string
  { name: 'the flyout shows a key it was not given', target: 'flyout', from: "${shortcut ? ` · Ctrl ${shortcut}` : ''}", to: ' · Ctrl ${shortcut}', fails: ['flyout-key'] },
  { name: 'the rail\'s categories never scroll', target: 'layout', from: '  overflow-y: auto;\n  overscroll-behavior: contain;\n', to: '', fails: ['rail'] },
]

// A rewrite that says the same thing: the stored order completed by walking the default order once.
const REWRITES = [
  { name: 'the order completed in one walk', target: 'sections', from: '  const result = order.filter((key) => defaults.includes(key))\n\n  defaults.forEach((key, index) => {\n    if (result.includes(key)) return\n\n    const before = defaults.slice(0, index).reverse().find((one) => result.includes(one))\n\n    result.splice(before === undefined ? 0 : result.indexOf(before) + 1, 0, key)\n  })\n\n  return result', to: '  const result = []\n  const stored = order.filter((key) => defaults.includes(key))\n  const missing = defaults.filter((key) => !stored.includes(key))\n  const after = (key) => missing.filter((one) => defaults.indexOf(one) > defaults.indexOf(key) && !stored.some((other) => defaults.indexOf(other) > defaults.indexOf(key) && defaults.indexOf(other) < defaults.indexOf(one)))\n\n  missing.filter((one) => !stored.some((key) => defaults.indexOf(key) < defaults.indexOf(one))).forEach((one) => result.push(one))\n  stored.forEach((key) => result.push(key, ...after(key)))\n\n  return result', checks: ['order-new-key', 'unknown-keys'] },
]

const ALL = [...UNIT.map((one) => ({ ...one, kind: 'unit' })), ...STATIC.map((one) => ({ ...one, kind: 'static' })), ...PAGE.map((one) => ({ ...one, kind: 'page' }))]

// Runs the checks of `ids` over the texts; the browser part observes once for the flows those checks need.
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
      await one.run(modules, one.kind === 'page' ? seen : texts)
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

        if (mutant.fromImport) texts[mutant.target] = texts[mutant.target].replace("import { choicesIn, foldedOf, ordered, saveChoices, storedRecord } from '../utilities/sections'", "import { choicesIn, foldedOf, ordered, saveChoices, storedRecord, withChoices } from '../utilities/sections'")

        const { failed } = await run(texts, mutant.fails)

        if (failed.length && failed.every((one) => one.value)) {
          passed++
          console.log(`ok   fault: ${mutant.name} (caught by ${failed.map((one) => one.id).join(', ')})`)
        } else {
          console.log(`FAIL fault: ${mutant.name}${failed.length ? ` (failed without a wrong value: ${failed.map((one) => one.message.split('\n')[0]).join('; ')})` : ' (not caught)'}`)
        }
      }

      for (const rewrite of REWRITES.filter((one) => !faultOnly || one.name.startsWith(faultOnly))) {
        total++

        const texts = { ...ORIGINALS, [rewrite.target]: patched(path.join(root, FILES[rewrite.target]), ORIGINALS[rewrite.target], rewrite.from, rewrite.to) }
        const { failed } = await run(texts, rewrite.checks)

        if (failed.length) {
          console.log(`FAIL rewrite: ${rewrite.name} (failed ${failed.map((one) => `${one.id}: ${one.message.split('\n')[0]}`).join('; ')})`)
        } else {
          passed++
          console.log(`ok   rewrite: ${rewrite.name}`)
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
