/*
  Checks that a link to the Minerals page followed before the campaign has settled still shows the mineral it names once the race's settings are restored, in a browser.

  Run: BASE_URL=http://127.0.0.1:9080 bun scripts/check-minerals-link.js [--no-mutations]

  It needs the web mode running (`bun run web`) with the fixture save of scripts/lib/fixtures.js. The game's only race is picked on the Empires page; the link /minerals?mineral=3 is followed in the very step the race turns up, while the store has no settled campaign (`racePrefix` is null), which is when the page builds with its defaults and the race's stored settings arrive later. The expected values are written here: the mineral the link names (3) is the page's focus and the route keeps it, and a link followed once the campaign has settled does the same.
  - `early`: the link followed with no settled campaign shows its mineral and keeps it in the address, after the campaign settles;
  - `late`: the link followed after the campaign settled;
  - `never`: the recorder ends its pass and settles no campaign (a second window records the save): the link keeps its mineral, and a focus the player then picks reaches the address.
  Each planted fault is served in place of the page's module, and the app is read again: without the page applying the link over the restored settings, `early` must fail by the focus it reads (0); without the release of the held link when the recorder ends, `never` must fail by the address it keeps; the other checks pass.

  Prints `N of N checks passed`; any failed check sets exit code 1, a harness failure 2.
*/
const { chromium } = require('playwright')
const { installScreen, settled } = require('./lib/browser-observe')
const { mutating } = require('./lib/no-mutations')
const pageLoading = require('./page-loading')
const { FIXTURE } = require('./lib/fixtures')

const BASE = process.env.BASE_URL || 'http://127.0.0.1:9080'
const LIMIT = 120000
const PICKED = 5
const LINKED = 3

const FAULTS = [
  { name: 'the link is not applied again over the restored settings', find: 'if (prefix && !previous && this.linkPending) {', replace: 'if (false) {', bites: ['early'] },
  { name: 'the held link is not released when the recorder ends', find: 'if (ended) {', replace: 'if (false) {', bites: ['never'] },
]

// The page's own state: the focus mineral and the route it keeps, read from the mounted Minerals page.
const READ = () => {
  const page = window.$app.$route.matched[0].instances.default

  return { focus: page.focusId, address: window.$app.$route.fullPath, prefix: window.$app.$store.getters.racePrefix }
}

// Opens the fixture's game and follows the link: `early` in the step the race is picked, `late` once the campaign has settled.
const follow = async (browser, { early, never = false, fault }) => {
  const context = await browser.newContext()

  try {
    const page = await context.newPage()

    if (fault) {
      await page.route(/\/pages\/minerals\.vue(\?(?!.*type=style).*)?$/, async (route) => {
        const response = await route.fetch()
        const text = await response.text()

        if (!text.includes(fault.find)) {
          throw new Error('the fault is not in the served page')
        }

        await route.fulfill({ response, body: text.replace(fault.find, fault.replace) })
      })
    }

    // The recorder settles the campaign a moment after the save opens, and how long it takes varies: in the early cases the settling is held back from the moment the app exists until the page has opened, so the page builds with no settled campaign every time.
    await page.addInitScript((hold) => {
      let app

      Object.defineProperty(window, '$app', {
        configurable: true,
        get: () => app,
        set: (value) => {
          const { $store } = value
          const commit = $store.commit

          app = value
          window.__held = []
          window.__hold = hold
          $store.commit = (type, ...rest) => (window.__hold && ['history/resolved', 'history/ended'].includes(type) ? window.__held.push([type, ...rest]) : commit(type, ...rest))
          window.__release = (drop) => {
            window.__hold = false
            window.__held.splice(0).filter((call) => !drop || call[0] !== 'history/resolved').forEach((call) => commit(...call))
          }
        },
      })
    }, early)

    await page.goto(BASE, { timeout: LIMIT })
    await installScreen(page)

    // A game with one race has it picked as it is chosen; the link is followed from the store's own watcher, in the step RaceID turns up, or once the campaign has settled.
    const followed = page.evaluate(({ link, early }) => new Promise((resolve) => {
      const { $store, $router } = window.$app
      const follow = () => {
        const unsettled = !$store.getters.racePrefix

        $router.push(`/minerals?mineral=${link}`, () => {}, () => {})
        resolve(unsettled)
      }

      const stop = $store.watch((_state, getters) => (early ? getters.RaceID : getters.RaceID && getters.racePrefix), (ready) => ready && (stop(), follow()))
    }), { link: LINKED, early })

    await page.locator('.empire-list').first().locator('.empire-list__game').filter({ hasText: FIXTURE.gameName }).click({ timeout: LIMIT })

    const unsettled = await followed

    await page.waitForFunction(pageLoading.arrived, '/minerals', { timeout: LIMIT })
    await page.evaluate((drop) => window.__release(drop), never)
    await page.waitForFunction((drop) => (drop ? window.$app.$store.state.history.ended : window.$app.$store.getters.racePrefix), never, { timeout: LIMIT })
    await settled(page, { limit: LIMIT, loading: pageLoading })

    if (early && !unsettled) {
      throw Object.assign(new Error(`the campaign had settled before the link was followed: the early case was not reached (never: ${never}, fault: ${fault ? fault.name : 'none'})`), { harness: true })
    }

    if (never) {
      // The player picks a mineral: the address follows it, though no campaign settled.
      await page.evaluate((id) => { window.$app.$route.matched[0].instances.default.focusId = id }, PICKED)
      await page.waitForFunction((address) => window.$app.$route.fullPath === address, `/minerals?mineral=${PICKED}`, { timeout: 10000 }).catch(() => {})
    }

    return await page.evaluate(READ)
  } finally {
    await context.close()
  }
}

const CHECKS = [
  ['early', { early: true }, { focus: LINKED, address: `/minerals?mineral=${LINKED}` }],
  ['late', { early: false }, { focus: LINKED, address: `/minerals?mineral=${LINKED}` }],
  ['never', { early: true, never: true }, { focus: PICKED, address: `/minerals?mineral=${PICKED}` }],
]

const run = async () => {
  const browser = await chromium.launch()
  let passed = 0
  let total = 0
  const verdict = (name, seen, expected) => {
    total++

    if (seen.focus === expected.focus && seen.address === expected.address) {
      passed++

      return true
    }

    console.log(`FAIL ${name}: the focus is ${seen.focus} at ${seen.address}, expected ${expected.focus} at ${expected.address}`)

    return false
  }

  try {
    for (const [name, options, expected] of CHECKS) {
      verdict(name, await follow(browser, options), expected)
    }

    for (const fault of mutating() ? FAULTS : []) {
      for (const [name, options, expected] of CHECKS) {
        const seen = await follow(browser, { ...options, fault })
        const holds = seen.focus === expected.focus && seen.address === expected.address
        const bites = fault.bites.includes(name)

        total++

        if (holds !== bites) {
          passed++
        } else {
          console.log(`FAIL fault "${fault.name}" on ${name}: ${bites ? 'the check does not fail' : 'the check fails'} (focus ${seen.focus} at ${seen.address})`)
        }
      }
    }
  } finally {
    await browser.close()
  }

  console.log(`${passed} of ${total} checks passed`)
  process.exitCode = passed === total ? 0 : 1
}

run().catch((error) => {
  console.error(error)
  process.exitCode = error.harness ? 2 : 1
})
