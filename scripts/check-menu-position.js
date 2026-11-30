/*
  Checks that a menu or picker of the app opens beside its own control, in a browser over the real renderer and a copy of the default save.

  A menu is placed from the box Vuetify measures for its activator. A control wrapped in a help tooltip (the stop button of the Routes page, the marker button of the Galaxy Map) once gave the menu the tooltip's own empty box at the top left of the window, so the menu opened at the top of the window instead of beside the control. The checks open a menu of each kind on several pages at two window sizes and measure the open menu's box against the control that opened it:
  - menu-stop-add, menu-stop-change: the stop pickers of the Routes page, with and without a tooltip on the control;
  - menu-map-arrange, menu-map-markers: the menus of the Galaxy Map toolbar and of its marker button, which sits at the foot of the map, wrapped in a tooltip;
  - menu-routes-picker, menu-minerals-select: a picker (autocomplete) and a select;
  - menu-help-popover: the explanation popover of a figure.

  Beside means the open menu's box meets the control's box widened by a tolerance of 24 px on every side, the room a menu keeps for its offset, its arrow and the window edge. The expected place is the control's own box, taken from the page; nothing is read from the module under test.

  A planted fault (the text of one renderer file served in place of it) must fail the checks it names. Prints `N of N checks passed`; a check that fails or a fault that no named check catches sets exit code 1. `--no-mutations` skips the faults.
*/
const fs = require('fs')
const path = require('path')
const { assert, runChecks, judged, caughtBy } = require('./lib/fault-credit')
const { patched } = require('./lib/mutant-source')
const { mutating } = require('./lib/no-mutations')
const { openRoute } = require('./lib/app-page')
const { HarnessError, settled } = require('./lib/browser-observe')
const pageLoading = require('./page-loading')
const { FIXTURE } = require('./lib/fixtures')

const root = path.resolve(__dirname, '..')
const IDS = { GameID: FIXTURE.gameId, RaceID: FIXTURE.raceId }
const VIEWPORTS = [{ width: 1280, height: 720 }, { width: 1920, height: 1080 }]
const TOLERANCE = 24
const LIMIT = 120000
// A menu that Escape closes does so at once; one that stays open (a planted fault) is closed with a click after this.
const CLOSE = 3000
const OPEN = '.v-menu__content.menuable__content__active'

const CASES = [
  { id: 'menu-stop-add', route: '/routes', activator: 'button:has-text("Add stop")' },
  { id: 'menu-stop-change', route: '/routes', activator: '.stop__name' },
  { id: 'menu-map-arrange', route: '/map', activator: 'button:has-text("Arrange")' },
  { id: 'menu-map-markers', route: '/map', activator: '.map-tracker' },
  { id: 'menu-routes-picker', route: '/routes', activator: '.v-autocomplete .v-input__slot' },
  { id: 'menu-minerals-select', route: '/minerals', activator: '.v-select .v-input__slot' },
  { id: 'menu-help-popover', route: '/routes', activator: '.ae-help-popover__trigger' },
]

const FAULTS = [
  { name: 'a tooltip around a menu control hides the control from the menu', file: 'src/renderer/components/help/HelpTooltip.vue', from: 'mixins: [helpTrigger, ActivatorOwner],', to: 'mixins: [helpTrigger],', fails: ['menu-stop-change', 'menu-map-markers'] },
]

const box = (rect) => ({ left: rect.left, top: rect.top, right: rect.right, bottom: rect.bottom })
const meets = (menu, control) => menu.left <= control.right + TOLERANCE && menu.right >= control.left - TOLERANCE && menu.top <= control.bottom + TOLERANCE && menu.bottom >= control.top - TOLERANCE

// Opens the menu of each case on its page and returns the boxes of the control and the open menu, for every viewport. The app loads once; each viewport resizes its window and each route is a router step inside the app, the way a player moves between pages.
const measure = async (chrome, url) => {
  const seen = {}
  const routes = [...new Set(CASES.map((one) => one.route))]
  const context = await chrome.newContext({ viewport: VIEWPORTS[0] })

  try {
    const { page } = await openRoute(context, url, { game: FIXTURE.gameName, race: FIXTURE.raceName, ...IDS, route: routes[0] })

    for (const viewport of VIEWPORTS) {
      await page.setViewportSize(viewport)

      for (const route of routes) {
        if (!(await page.evaluate((target) => window.$app.$route.path === target, route))) {
          await page.evaluate((target) => window.$app.$router.push(target, () => {}, () => {}), route)
          await page.waitForFunction(pageLoading.arrived, route, { timeout: LIMIT })
          await settled(page, { limit: LIMIT, loading: pageLoading })
        }

        for (const one of CASES.filter((item) => item.route === route)) {
          const control = page.locator(one.activator).first()

          await control.waitFor({ timeout: LIMIT })
          await control.scrollIntoViewIfNeeded()
          await control.click({ timeout: LIMIT })

          const open = page.locator(OPEN).last()

          await open.waitFor({ state: 'visible', timeout: LIMIT })
          await page.waitForFunction((selector) => { const el = [...document.querySelectorAll(selector)].pop(); return Boolean(el) && el.style.top !== '' && el.style.left !== '' }, OPEN, { timeout: LIMIT })

          const boxes = await page.evaluate(({ selector, target }) => {
            const rect = (el) => { const found = el.getBoundingClientRect(); return { left: found.left, top: found.top, right: found.right, bottom: found.bottom } }
            const menu = [...document.querySelectorAll(selector)].pop()

            return { menu: rect(menu), control: rect(target) }
          }, { selector: OPEN, target: await control.elementHandle() })

          seen[`${one.id}@${viewport.width}`] = { menu: box(boxes.menu), control: box(boxes.control) }
          await page.keyboard.press('Escape')
          await page.locator(OPEN).waitFor({ state: 'detached', timeout: CLOSE }).catch(() => page.mouse.click(2, 2))
        }
      }
    }
  } finally {
    await context.close()
  }

  return seen
}

const checks = () => CASES.map((one) => ({
  id: one.id,
  name: `${one.id} opens beside its control at every window size`,
  run: ({ seen }) => {
    for (const viewport of VIEWPORTS) {
      const found = seen[`${one.id}@${viewport.width}`]

      if (!found) throw new HarnessError(`no measurement of ${one.id} at ${viewport.width}`)

      assert.ok(meets(found.menu, found.control), `${one.id} at ${viewport.width}: the menu ${JSON.stringify(found.menu)} is not beside its control ${JSON.stringify(found.control)}`)
    }
  },
}))

const main = async () => {
  const { startPageServer } = require('./lib/page-server')
  const server = await startPageServer({ save: path.join(root, FIXTURE.file) })
  const chrome = await require('playwright').chromium.launch()
  let total = 0
  let failed = 0
  const report = (ok, line) => {
    total += 1
    failed += ok ? 0 : 1
    console.log(`${ok ? 'PASS' : 'FAIL'}  ${line}`)
  }

  try {
    await server.warm(chrome, { routes: [...new Set(CASES.map((one) => one.route))] })

    const head = await runChecks(checks(), { seen: await measure(chrome, server.url) })

    head.forEach((result) => report(result.ok, `${result.id}: ${result.name}${result.ok ? '' : ` (${result.detail})`}`))

    if (mutating()) {
      for (const fault of FAULTS) {
        const text = patched(fault.file, fs.readFileSync(path.join(root, fault.file), 'utf8'), fault.from, fault.to)

        server.replace(fault.file, text)

        const results = await runChecks(checks(), { seen: await measure(chrome, server.url) })

        report(caughtBy(judged(results, fault.name), fault.fails, fault), `fault caught: ${fault.name}`)
        server.replace(fault.file, null)
        await server.reset()
      }
    }
  } finally {
    await chrome.close()
    await server.stop()
  }

  console.log(`${total - failed} of ${total} checks passed`)
  process.exit(failed ? 1 : 0)
}

main().catch((error) => {
  console.error(error)
  process.exit(2)
})
