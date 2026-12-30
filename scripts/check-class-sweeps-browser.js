/*
  Checks the sweeps section of the Class Planner page (src/renderer/components/planner/class/PlanSweeps.vue) in a browser over a copy of the played save, on the class Czech Republic (76214): a whole and a stopped sweep, what drops a result, and a point applied. The figures are checked by check-class-sweeps.js.

  bun scripts/check-class-sweeps-browser.js

  The points expected are a plain loop over whole numbers, and the tanks of 2,000,000 L are two of the 1,000,000 L tank (43531), since no other tank or mix is lighter and cheaper.

  Prints `N of N class sweep page checks passed`; exit code 1 when a check fails.
*/
import path from 'node:path'
import { Database } from 'bun:sqlite'
import { chromium } from 'playwright'
import { openRoute } from './lib/app-page'
import assert from './lib/bounded-assert'
import { observe } from './lib/browser-observe'
import { PLAYED } from './lib/fixtures'
import { startPageServer } from './lib/page-server'

const CLASS = 76214
const OTHER_RACE = 910
const LIMIT = 30000
const FUEL = [1000000, 6000000, 500000]
const VERY_LARGE_TANK = 43531

const saved = new Database(path.resolve(import.meta.dir, '..', PLAYED.file), { readonly: true })
const tankIds = saved.query('select SDComponentID as id from FCT_ShipDesignComponents where ComponentTypeID = 3').all().map(({ id }) => id)

saved.close()

let checks = 0
let passed = 0
const check = async (name, test) => {
  checks++
  try {
    await test()
    passed++
    console.log(`PASS  ${name}`)
  } catch (error) {
    console.error(`FAIL  ${name}: ${error.message}`)
    process.exitCode = 1
  }
}

const server = await startPageServer({ save: PLAYED.file })
const browser = await chromium.launch({ headless: true })

try {
  await server.warm(browser, { routes: ['/class-planner'] })
  const seen = await observe(browser, async ({ page: first, step }) => {
    const { page } = await openRoute(first.context(), server.url, { game: PLAYED.gameName, race: 'United Earth Federation', GameID: PLAYED.gameId, RaceID: PLAYED.raceId, route: `/class-planner?class=${CLASS}` })
    const rows = page.locator('[data-plan="sweep-table"] tbody tr')
    const status = page.locator('[data-plan="sweep-status"]')
    const field = (name) => page.locator(`[data-plan-field="${name}"] input, input[data-plan-field="${name}"]`).first()
    const fill = async (...given) => {
      for (const [index, key] of ['min', 'max', 'step'].entries()) await field(`sweep-${key}`).fill(String(given[index]))
    }
    const pick = async (name, text) => {
      await page.locator(`.v-input:has([data-plan-field="sweep-${name}"]) .v-select__slot, [data-plan-field="sweep-${name}"] .v-select__slot`).first().click()
      await page.locator('.menuable__content__active .v-list-item', { hasText: text }).first().click({ timeout: LIMIT })
    }
    const run = async () => {
      await page.locator('[data-plan-action="run-sweep"]').click()
      await status.waitFor({ timeout: LIMIT })
    }
    const dropped = () => status.waitFor({ state: 'detached', timeout: LIMIT })
    const pickRace = (RaceID, NPR) => page.evaluate((race) => window.$app.$store.commit('setRace', race), { RaceID, NPR, SpecialNPRID: 0 })
    const raceReady = (RaceID) => page.waitForFunction((race) => {
      const planner = window.$app.$route.matched[0].instances.default

      return planner.planContext && planner.planContext.source.raceId === race && document.querySelector('[data-plan="sweeps"]')
    }, RaceID, { timeout: LIMIT })

    await page.locator('[data-plan="sweeps"]').waitFor({ timeout: LIMIT })
    step('a whole sweep')
    await fill(...FUEL)
    await run()
    await check('whole: every point is listed and the sweep is complete', async () => {
      assert.deepStrictEqual(await rows.evaluateAll((list) => list.map((item) => Number(item.dataset.input))), Array.from({ length: 11 }, (_item, index) => FUEL[0] + index * FUEL[2]))
      assert.strictEqual(await status.getAttribute('data-complete'), 'true')
    })

    step('another range')
    await field('sweep-max').fill('5000000')
    await check('drop: another range', dropped)

    step('another plan')
    await run()
    await field('layers').fill('5')
    await check('drop: another plan', dropped)

    step('applying a point')
    await run()
    await page.locator('[data-plan="sweep-table"] tr[data-input="2000000"] [data-plan-action="apply-row"]').click()
    await check('apply: a point puts its tanks in the plan and drops the result', async () => {
      await dropped()
      const fitted = await page.evaluate(() => window.$app.$route.matched[0].instances.default.fit.plan.parts)

      assert.deepStrictEqual(fitted.filter(({ id }) => tankIds.includes(id)), [{ id: VERY_LARGE_TANK, count: 2 }])
    })

    step('another family')
    await run()
    await pick('family', 'Sensor count')
    await check('drop: another family', dropped)

    step('another sensor')
    await run()
    await pick('sensor', 'Thermal Sensor')
    await check('drop: another sensor', dropped)

    step('another race and back')
    await run()
    await pickRace(OTHER_RACE, true)
    await raceReady(OTHER_RACE)
    await check('drop: another race', async () => assert.strictEqual(await status.count(), 0))
    await pickRace(PLAYED.raceId, false)
    await raceReady(PLAYED.raceId)
    await check('drop: the result is not back with the race it was made for', async () => assert.strictEqual(await status.count(), 0))

    step('stopping')
    await pick('family', 'Fuel carried')
    await fill(100000, 20000000, 100000)
    // Stopped from inside the page after the first points, since a sweep of 200 points can end before a click from here arrives. The loop ends with the sweep, and a sweep that ended by itself fails the check.
    await page.evaluate(async () => {
      const stop = () => document.querySelector('[data-plan-action="stop-sweep"]')
      const progress = () => Number(document.querySelector('[data-plan="sweep-running"] [role="progressbar"]')?.getAttribute('aria-valuenow'))

      document.querySelector('[data-plan-action="run-sweep"]').click()
      do await new Promise((resolve) => setTimeout(resolve, 0))
      while (stop() && !(progress() > 0))
      stop()?.click()
    })
    await check('stop: a stopped sweep keeps some points and is not complete', async () => {
      await status.waitFor({ timeout: LIMIT })
      const shown = await rows.count()

      assert.strictEqual(await status.getAttribute('data-complete'), 'false')
      assert.ok(shown > 0 && shown < 200, `${shown} points`)
    })
  })

  await check('the page raises no error', () => assert.strictEqual(seen.error, null))
} finally {
  await browser.close()
  await server.stop()
}

console.log(`${passed} of ${checks} class sweep page checks passed`)
process.exit()
