/*
  Checks the page trail, the chip row at the bottom of the window (src/renderer/components/navigation/PageTrail.vue, store/navigation.js `trail`, `labelOf`), as a custom page (src/renderer/pages/custom.vue) puts entries in it.

  bun scripts/check-page-trail.js [--no-mutations] [--only=<check id prefixes, comma-separated>] [--fault=<fault name prefix>]

  - stops, names (the store module, against hand-worked histories): every navigation is one stop with its route and label, a custom page is told by its id, so two custom pages are two stops and one page visited twice is two, and a custom page is named by its name now in every entry, or by the name it had while it is gone.
  - hosted-visits, trail-chips (the fixture custom pages over a copy of the fixture save, scripts/lib/page-server.js): a custom page hosting several source pages, two other pages, back and forward again leave only those navigations as entries, each with its route, and the chips drawn are the trail's steps, none empty, the page's name in the chip of each of its visits and its new name after a rename.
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
  navigation: 'src/renderer/store/navigation.js',
  deepLink: 'src/renderer/mixins/deep-link.js',
  trail: 'src/renderer/components/navigation/PageTrail.vue',
}
const read = (file) => fs.readFileSync(path.join(root, file), 'utf8').replace(/\r\n/g, '\n')
const ORIGINALS = Object.fromEntries(Object.entries(FILES).map(([name, file]) => [name, read(file)]))
const args = process.argv.slice(2)
const option = (name) => (args.find((arg) => arg.startsWith(`--${name}=`)) || '').split('=')[1] || null

const ROWS = '/custom?page=smoke-rows'
const COLUMNS = '/custom?page=smoke-columns'
const SLIDE = ['/production', '/settings', '/finances', '/log', '/minerals', '/logistics', '/colony-outlook', '/history']
const NAME = Object.fromEntries(CUSTOM_PAGES.pages.map((one) => [`/custom?page=${one.id}`, one.name]))

const modulesOf = async (texts) => {
  const loaded = await loadModules(['store/navigation', 'utilities/navigation'], { sources: { 'store/navigation': texts.navigation } })

  return { store: loaded['store/navigation'], pages: loaded['utilities/navigation'] }
}

// The module's own getters over a state it is walked into by its mutations: `pages` is the custom pages the sections store holds, `race` whether a race is picked.
const historyOf = ({ store }, paths, { pages = [], race = true } = {}) => {
  const state = store.state()

  store.mutations.reset(state, paths[0])
  paths.slice(1).forEach((path) => store.mutations.settle(state, path))

  const rootGetters = { RaceID: race ? 1 : null, 'sections/customPage': (id) => pages.find((one) => one.id === id) || null }
  const getters = {}

  getters.reachable = store.getters.reachable(state, getters, {}, rootGetters)
  getters.labelOf = store.getters.labelOf(state, getters, {}, rootGetters)

  return { state, getters, trail: () => store.getters.trail(state, getters).map(({ path, label, now, ahead, index }) => ({ path, label, now, ahead, index })) }
}

const UNIT = [
  {
    id: 'stops',
    name: 'stops: each navigation is one stop, a custom page is told by its id',
    run: async (modules) => {
      const pages = [{ id: 'a', name: 'Alpha' }, { id: 'b', name: 'Beta' }]
      const { trail } = historyOf(modules, ['/', '/custom?page=a', '/custom?page=b', '/production', '/custom?page=a'], { pages })

      assert.deepEqual(trail(), [
        { path: '/', label: null, now: false, ahead: false, index: 0 },
        { path: '/custom?page=a', label: 'Alpha', now: false, ahead: false, index: 1 },
        { path: '/custom?page=b', label: 'Beta', now: false, ahead: false, index: 2 },
        { path: '/production', label: null, now: false, ahead: false, index: 3 },
        { path: '/custom?page=a', label: 'Alpha', now: true, ahead: false, index: 4 },
      ], 'the stops after two custom pages in a row and a page visited twice')

      const focus = historyOf(modules, ['/', '/map?system=1', '/map?system=2', '/custom?page=a', '/custom?page=a&x=1'], { pages })

      assert.deepEqual(focus.trail().map(({ path }) => path), ['/', '/map?system=2', '/custom?page=a&x=1'], 'a run on one page, a focus of a page other than a custom one apart, is one stop opening the entry last shown')
    },
  },
  {
    id: 'names',
    name: 'names: a custom page is named by its name now, or by its last name once it is gone',
    run: async (modules) => {
      const { state, getters, trail } = historyOf(modules, ['/', '/custom?page=a', '/production', '/custom?page=a', '/custom?page=gone'], { pages: [{ id: 'a', name: 'Alpha' }] })

      modules.store.mutations.label(state, { path: '/custom?page=a', label: 'Alpha before' })
      modules.store.mutations.label(state, { path: '/custom?page=gone', label: 'Gone page' })
      assert.deepEqual(trail().map(({ label }) => label), [null, 'Alpha', null, 'Alpha', 'Gone page'], 'the names of the stops: the stored one never wins over the page\'s name now')
      assert.equal(getters.labelOf('/custom'), null, 'a custom page without an id has no name')
      assert.equal(getters.labelOf('/map?system=1'), null, 'a page without a label')
    },
  },
  {
    id: 'pops',
    name: 'pops: a pop of the browser\'s history lands on the entry it holds, a visit is added otherwise',
    run: async (modules) => {
      const { state } = historyOf(modules, ['/', '/finances', '/production', '/settings'])
      const settle = (path, popped) => {
        if (popped) modules.store.mutations.pop(state)
        modules.store.mutations.settle(state, path)

        return [state.entries.map(({ path }) => path), state.index]
      }
      const all = ['/', '/finances', '/production', '/settings']

      assert.deepEqual(settle('/production', true), [all, 2], 'a pop to the entry behind')
      assert.deepEqual(settle('/settings', true), [all, 3], 'a pop forward again')
      assert.deepEqual(settle('/', true), [all, 0], 'a pop to an entry further behind')
      assert.deepEqual(settle('/production', false), [['/', '/production'], 1], 'the same page opened by a visit drops what was ahead')
      assert.deepEqual(settle('/log', true), [['/', '/production', '/log'], 2], 'a pop to a page the history does not hold is a visit')
    },
  },
]

// The browser part: one page server over a copy of the fixture save, one Chromium.
let ENV = null
const IDS = { game: FIXTURE.gameName, race: FIXTURE.raceName, GameID: FIXTURE.gameId, RaceID: FIXTURE.raceId }

const setUp = async () => {
  const { startPageServer } = require('./lib/page-server')
  const folder = fs.mkdtempSync(path.join(require('os').tmpdir(), 'ae-page-trail-'))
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

// In the page: the history the store holds and the chips the trail draws.
const TRAIL_STATE = () => {
  const { navigation } = window.$app.$store.state

  return {
    route: window.$app.$route.fullPath,
    entries: navigation.entries.map((entry) => entry.path),
    index: navigation.index,
    steps: window.$app.$store.getters['navigation/trail'].map(({ path, label, now, ahead }) => ({ path, label, now, ahead })),
    dom: [...document.querySelectorAll('.trail__chips .trail__step, .trail__chips .trail__separator')].map((node) => (node.classList.contains('trail__separator') ? '>' : node.innerText.trim())),
    chips: [...document.querySelectorAll('.trail__step')].map((chip) => ({ text: chip.innerText.trim(), now: chip.classList.contains('trail__step--now'), ahead: chip.classList.contains('trail__step--ahead') })),
  }
}

const observe = async (texts) => {
  const { openRoute, LIMIT } = require('./lib/app-page')
  const { settled } = require('./lib/browser-observe')
  const pageLoading = require('./page-loading')
  const replaced = Object.keys(FILES).filter((name) => texts[name] !== ORIGINALS[name])

  replaced.forEach((name) => ENV.server.replace(FILES[name], texts[name]))

  const seen = { errors: [] }
  const context = await ENV.chrome.newContext({ viewport: { width: 1920, height: 1080 } })

  try {
    const { page } = await openRoute(context, ENV.server.url, { ...IDS, route: '/about' })

    page.on('pageerror', (error) => seen.errors.push(error.message))

    const settle = async (route) => {
      await page.waitForFunction(pageLoading.arrived, route, { timeout: LIMIT })
      await settled(page, { limit: LIMIT, loading: pageLoading })
      await page.waitForTimeout(1500)
    }
    // A key press first, as the player's own navigation has one: a page that follows its focus onto a route then steps the history instead of settling.
    const go = async (route) => {
      await page.keyboard.press('Shift')
      await page.evaluate((target) => window.$app.$router.push(target, () => {}, () => {}), route)
      await settle(route)
    }
    const back = async (target) => {
      await page.keyboard.press('Shift')
      await page.evaluate(() => window.$app.$store.dispatch('navigation/back'))
      await settle(target)
    }

    await page.evaluate((record) => {
      window.$app.$store.getters.config.set('customPages', record)

      return window.$app.$store.dispatch('sections/load')
    }, CUSTOM_PAGES)
    seen.start = await page.evaluate(TRAIL_STATE)

    await go(ROWS)
    await go(COLUMNS)
    await go('/production')
    await go('/settings')
    seen.forward = await page.evaluate(TRAIL_STATE)

    await back('/production')
    await back(COLUMNS)
    seen.back = await page.evaluate(TRAIL_STATE)

    await go(ROWS)
    seen.again = await page.evaluate(TRAIL_STATE)

    await page.evaluate((record) => window.$app.$store.dispatch('sections/putCustomPage', { ...record.pages[0], name: 'Renamed rows' }), CUSTOM_PAGES)
    await page.waitForTimeout(500)
    seen.renamed = await page.evaluate(TRAIL_STATE)

    // The window slides: more stops than it holds, Back and Forward by the store, a jump to the middle, a new visit from there, then the browser's own Back and Forward.
    const snap = async (name) => {
      seen.slide.push({ name, ...(await page.evaluate(TRAIL_STATE)) })
    }
    const store = (action, ...argv) => page.evaluate(({ action, argv }) => window.$app.$store.dispatch(action, ...argv), { action, argv })
    const routeOf = (index) => page.evaluate((at) => window.$app.$store.state.navigation.entries[at].path, index)
    const raw = async (move, target) => {
      await page.keyboard.press('Shift')
      await page.evaluate((direction) => window.history[direction](), move)
      await settle(target)
    }

    seen.slide = []

    for (const route of SLIDE) await go(route)

    await snap('visits')

    const top = await page.evaluate(() => window.$app.$store.state.navigation.index)

    for (let step = 1; step <= 3; step += 1) await back(await routeOf(top - step))

    await snap('back')
    await store('navigation/forward')
    await settle(await routeOf(top - 2))
    await snap('forward')
    await store('navigation/jump', top - 6)
    await settle(await routeOf(top - 6))
    await snap('jump')
    await go('/about')
    await snap('visit')
    seen.afterVisit = seen.slide[seen.slide.length - 1]

    const last = await page.evaluate(() => window.$app.$store.state.navigation.index)

    await raw('back', await routeOf(last - 1))
    await snap('browser back')
    await raw('forward', await routeOf(last))
    await snap('browser forward')
  } finally {
    await context.close().catch(() => {})
    replaced.forEach((name) => ENV.server.replace(FILES[name], ORIGINALS[name]))
  }

  return seen
}

const PAGE = [
  {
    id: 'hosted-visits',
    name: 'hosted-visits: the pages a custom page hosts add no entry, and the history is the navigations made',
    run: async (_modules, seen) => {
      const start = seen.start.entries

      assert.deepEqual(seen.forward.entries, [...start, ROWS, COLUMNS, '/production', '/settings'], 'the entries after opening two custom pages and two other pages')
      assert.deepEqual([seen.forward.index, seen.back.index], [start.length + 3, start.length + 1], 'the current entry after those, and after two backs')
      assert.deepEqual(seen.back.entries, seen.forward.entries, 'back leaves the entries as they were')
      assert.deepEqual([seen.back.route, seen.again.route], [COLUMNS, ROWS], 'the route after two backs, and on the page opened again')
      assert.deepEqual(seen.again.entries, [...start, ROWS, COLUMNS, ROWS], 'the entries after a visit made behind the current one')
    },
  },
  {
    id: 'trail-chips',
    name: 'trail-chips: the chips are the trail\'s steps, none empty, each custom page named in each visit',
    run: async (modules, seen) => {
      const tabOf = (path) => modules.pages.pageByRoute[path.split('?')[0]].tab
      const textOf = (step) => `${tabOf(step.path)}${step.label ? ` · ${step.label}` : ''}`
      const startSteps = seen.start.entries.map((path) => ({ path, label: null }))

      assert.deepEqual(seen.back.steps, [...startSteps.map((one) => ({ ...one, now: false, ahead: false })), { path: ROWS, label: NAME[ROWS], now: false, ahead: false }, { path: COLUMNS, label: NAME[COLUMNS], now: true, ahead: false }, { path: '/production', label: null, now: false, ahead: true }, { path: '/settings', label: null, now: false, ahead: true }], 'the steps after two backs: the current one marked, those after it ahead')
      assert.deepEqual(seen.back.chips, seen.back.steps.map((step) => ({ text: textOf(step), now: step.now, ahead: step.ahead })), 'the chips drawn after two backs')
      assert.deepEqual(seen.again.steps.slice(-3).map(({ path, label }) => [path, label]), [[ROWS, NAME[ROWS]], [COLUMNS, NAME[COLUMNS]], [ROWS, NAME[ROWS]]], 'the custom pages after a second visit: each visit is a step, by its id')
      assert.deepEqual(seen.renamed.chips.slice(-3).map(({ text }) => text), ['Custom · Renamed rows', `Custom · ${NAME[COLUMNS]}`, 'Custom · Renamed rows'], 'the chips after the page is renamed')
      assert.ok(seen.renamed.chips.every(({ text }) => text.length > 0), 'no chip is empty')
    },
  },
  {
    id: 'trail-slides',
    name: 'trail-slides: as the window slides the chips follow the trail\'s stops in order, each after one separator',
    run: async (modules, seen) => {
      const tabOf = (path) => modules.pages.pageByRoute[path.split('?')[0]].tab
      const textOf = (step) => `${tabOf(step.path)}${step.label ? ` · ${step.label}` : ''}`

      assert.deepEqual(seen.slide.map(({ name }) => name), ['visits', 'back', 'forward', 'jump', 'visit', 'browser back', 'browser forward'], 'the states looked at')

      for (const state of seen.slide) {
        const expected = state.steps.flatMap((step, position) => (position ? ['>', textOf(step)] : [textOf(step)]))

        assert.ok(state.name !== 'visits' || (state.entries.length > state.steps.length && state.steps.length === 8), `${state.name}: the window is slid (${state.steps.length} of ${state.entries.length} entries)`)
        assert.deepEqual(state.dom, expected, `${state.name}: the chips and separators in DOM order, as the stops are`)
        assert.equal(state.chips.length, state.steps.length, `${state.name}: the chips drawn`)
      }
    },
  },
  {
    id: 'browser-pops',
    name: 'browser-pops: the browser\'s own Back and Forward keep the entries and move the index',
    run: async (_modules, seen) => {
      const [visit, back, forward] = ['visit', 'browser back', 'browser forward'].map((name) => seen.slide.find((one) => one.name === name))

      assert.deepEqual([back.entries, forward.entries], [visit.entries, visit.entries], 'the entries after a Back and a Forward of the browser')
      assert.deepEqual([back.index, forward.index], [visit.index - 1, visit.index], 'the index after them')
    },
  },
]

// The template of the trail with each step a direct child of the list, as the separator and the tooltip were keyed before.
const unwrapped = () => {
  const from = ORIGINALS.trail.match(/ {8}<span v-for="\(step, position\) in steps" :key="step.key" class="trail__item">\n[\s\S]*?\n {8}<\/span>\n/)[0]
  const to = from.replace(/ {8}<span v-for="\(step, position\) in steps" :key="step.key" class="trail__item">/, '        <template v-for="(step, position) in steps">').replace('<v-icon v-if="position" x-small', '<v-icon v-if="position" :key="`separator-$' + '{step.key}`" x-small').replace('<help-tooltip :text', '<help-tooltip :key="step.key" :text').replace(/\n {8}<\/span>\n$/, '\n        </template>\n')

  return { from, to }
}

const MUTANTS = [
  { name: 'a custom page is told by its route alone', target: 'navigation', from: 'if (run && stopOf(state.entries[run.last].path) === stopOf(path)) {', to: 'if (run && basePath(state.entries[run.last].path) === basePath(path)) {', fails: ['stops', 'trail-chips'] },
  { name: 'a custom page keeps the name it was opened under', target: 'navigation', from: 'return page ? page.name : state.labels[path] || null', to: 'return state.labels[path] || null', fails: ['names', 'trail-chips'] },
  { name: 'a page it is gone from has no name', target: 'navigation', from: 'return page ? page.name : state.labels[path] || null', to: 'return page ? page.name : null', fails: ['names'] },
  { name: 'a hosted page follows its focus onto the route', target: 'deepLink', from: 'return !this.sectionHost && this.$route.path === this.linkPath', to: 'return this.$route.path === this.linkPath', fails: ['hosted-visits'] },
  { name: 'the trail draws the page\'s tab alone', target: 'trail', from: '{{ step.page.tab }}{{ step.label ? ` · ' + '$' + '{step.label}` : \'\' }}', to: '{{ step.page.tab }}', fails: ['trail-chips'] },
  { name: 'the steps are not wrapped', target: 'trail', ...unwrapped(), fails: ['trail-slides'] },
  { name: 'a pop of the browser is a visit', target: 'navigation', from: '} else if (popped && poppedTo(state, path) >= 0) {', to: '} else if (popped && poppedTo(state, path) >= 100000) {', fails: ['pops', 'browser-pops'] },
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
