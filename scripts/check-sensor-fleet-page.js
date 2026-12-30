/*
  Uses the Fleet mode of the Sensor Planner in a browser over copies of two saves of one campaign: a fleet is picked from its menu, the reads of its system are held back and let go after another fleet, another race or another save is chosen, a read is refused and tried again, and the fleet's inputs are met with every section of the mode hidden or folded. One section alone on a custom page is met without a fleet, with one and after a refused read.

  Run: bun scripts/check-sensor-fleet-page.js

  The oracle is SQL on the saves: which ships of a fleet mount a sensor or a fire control. A second race of the game is made one a player runs, in the copies alone. Prints `N of N sensor fleet page checks passed`; a failed check sets exit code 1, and a save that is not there is reported as skipped.
*/
const fs = require('fs')
const os = require('os')
const path = require('path')
const { Database } = require('bun:sqlite')
const { chromium } = require('playwright')
const assert = require('./lib/bounded-assert')
const { openRoute } = require('./lib/app-page')
const { observe, settled } = require('./lib/browser-observe')
const { startPageServer } = require('./lib/page-server')
const pageLoading = require('./page-loading')

const LIMIT = 60000
const SAVES = ['AuroraDB-310-spookyerol-migrated.db', 'AuroraDB-320-spookyerol-contacts.db'].map((file) => path.resolve(__dirname, '..', 'saves', file))
const RACE = { game: 'Galactic Shogunate', race: 'Galactic Shogunate', GameID: 141, RaceID: 784 }
const OTHER_RACE = 786
const ROUTE = '/sensors?mode=fleet'
const REFUSED = 'refused by the check'
const MENU = '.v-menu__content.menuable__content__active'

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

// The fleets of a race whose name no other fleet has, with the ships that mount a sensor or a fire control (all of them known to the save), few enough for one page of the table.
const fleetsOf = (db, RaceID) => db.query('select f.FleetID as id, f.FleetName as name, f.SystemID as system, group_concat(distinct s.ShipID) as ships, count(distinct s.ShipID || \' \' || c.SDComponentID) as sensors from FCT_Fleet f join FCT_Ship s on s.FleetID = f.FleetID join FCT_ClassComponent cc on cc.ClassID = s.ShipClassID join FCT_ShipDesignComponents c on c.SDComponentID = cc.ComponentID where f.GameID = 141 and f.RaceID = ? and c.ComponentTypeID in (8, 41, 24, 25, 19) and (select count(*) from FCT_Fleet o where o.RaceID = f.RaceID and o.FleetName = f.FleetName) = 1 group by f.FleetID having sensors <= 15 order by f.FleetID').all(RaceID).map((fleet) => ({ ...fleet, ships: fleet.ships.split(',').map(Number).sort((a, b) => a - b) }))

const fleetField = (page) => page.locator('input[data-fleet-input="fleet"]')
const pick = async (page, name) => {
  await fleetField(page).click({ timeout: LIMIT })
  await fleetField(page).fill(name)
  await page.locator(`${MENU} .v-list-item`).filter({ hasText: name }).first().click({ timeout: LIMIT })
}
// What the mode shows: the text of the field, the fleet named over the table and the ships its sensors are on.
const shown = (page) => page.evaluate(() => ({
  field: (document.querySelector('input[data-fleet-input="fleet"]') || {}).value,
  ships: [...new Set([...document.querySelectorAll('[data-fleet-sensor]')].map((element) => Number(element.getAttribute('data-fleet-sensor').split('-')[0])))].sort((a, b) => a - b),
  coverage: Boolean(document.querySelector('[data-fleet-kind]')),
}))
const ready = (page) => settled(page, { limit: LIMIT, loading: pageLoading })
const shows = async (page, fleet) => {
  const state = await shown(page)

  assert.ok(state.field.startsWith(fleet.name), `the field names ${state.field}`)
  assert.deepStrictEqual(state.ships, fleet.ships)
}

const main = async () => {
  const absent = SAVES.filter((file) => !fs.existsSync(file))

  if (absent.length) {
    absent.forEach((file) => console.log(`SKIP ${path.basename(file)}: the save is not there`))

    return
  }

  const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'ae-sensor-fleet-page-'))
  const copies = SAVES.map((_file, index) => path.join(folder, `save-${index + 1}.db`))
  let server = null
  let browser = null

  try {
    const [first, second] = copies.map((copy, index) => {
      fs.copyFileSync(SAVES[index], copy)

      const db = new Database(copy)

      db.run('update FCT_Race set NPR = 0 where RaceID = ?', [OTHER_RACE])

      const fleets = { own: fleetsOf(db, RACE.RaceID), other: fleetsOf(db, OTHER_RACE) }

      db.close()

      return fleets
    })
    // Six fleets of the race in six systems, as a system is read once, and one that carries other ships in the second save.
    const [one, two, three, refused, custom, unread] = first.own.filter((fleet, index, all) => all.findIndex(({ system }) => system === fleet.system) === index)
    const later = second.own.find((fleet) => first.own.some((was) => was.name === fleet.name && String(was.ships) !== String(fleet.ships)))
    const [alien] = first.other

    assert.ok(unread && later && alien, 'the saves lack a fleet the check needs')
    // The second save is one the page may open; the middleware reads the list when the server loads it.
    process.env.AURORA_DB_SAVES = copies[1]
    server = await startPageServer({ save: copies[0] })
    browser = await chromium.launch({ headless: true })
    await server.warm(browser, { routes: ['/sensors'] })

    const seen = await observe(browser, async ({ page: opened, step }) => {
      const context = opened.context()
      // `hold` keeps the answer of the next read of ships' sensors back, already fetched, until `release`; `refuse` answers it with an error.
      const reads = { hold: false, refuse: false, held: null, onHeld: null }

      await context.route('**/__aurora-db/query', async (route) => {
        const sensors = /MaxSensorRange/.test(route.request().postData() || '')

        if (sensors && reads.refuse) {
          await route.fulfill({ status: 500, contentType: 'application/json', body: JSON.stringify({ error: REFUSED }) })
        } else if (sensors && reads.hold) {
          reads.hold = false
          reads.held = { route, response: await route.fetch() }
          reads.onHeld()
        } else {
          await route.continue()
        }
      })
      const holding = () => {
        reads.hold = true

        return new Promise((resolve, reject) => {
          const deadline = setTimeout(() => reject(new Error('no read of sensors came to be held')), LIMIT)

          reads.onHeld = () => { clearTimeout(deadline); resolve() }
        })
      }
      const release = async () => {
        const { route, response } = reads.held

        reads.held = null
        await route.fulfill({ response })
      }

      step('opening the mode')
      const { page } = await openRoute(context, server.url, { ...RACE, route: ROUTE })

      await check('no fleet is picked at first, and no figure is drawn', async () => {
        assert.deepStrictEqual(await shown(page), { field: '', ships: [], coverage: false })
      })
      step('a late answer after another fleet')
      let reached = holding()

      await pick(page, one.name)
      await reached
      await pick(page, two.name)
      await page.locator(`[data-fleet-sensor^="${two.ships[0]}-"]`).first().waitFor({ timeout: LIMIT })
      await release()
      await ready(page)
      await check('the answer for a fleet left meanwhile changes nothing of the fleet picked now', () => shows(page, two))

      step('a late answer after another race')
      reached = holding()
      await pick(page, three.name)
      await reached

      const race = (RaceID) => page.evaluate((id) => {
        const { $store } = window.$app

        $store.commit('setRace', $store.state.empires.games.flatMap(({ Races }) => Races).find((entry) => entry.RaceID === id))
      }, RaceID)

      // The mode is kept for each race, so the other one opens in the first of the page.
      const fleetMode = async () => {
        await page.locator('[data-sensors-mode="fleet"]').click({ timeout: LIMIT })
        await fleetField(page).waitFor({ timeout: LIMIT })
      }

      await race(OTHER_RACE)
      await fleetMode()
      await release()
      await ready(page)
      await check('another race starts without a fleet, and the late answer for the first one draws nothing', async () => {
        assert.deepStrictEqual(await shown(page), { field: '', ships: [], coverage: false })
      })
      await pick(page, alien.name)
      await page.locator('[data-fleet-sensor]').first().waitFor({ timeout: LIMIT })
      await ready(page)
      await check('the other race picks among its own fleets', () => shows(page, alien))
      await race(RACE.RaceID)
      await fleetMode()
      await page.locator(`[data-fleet-sensor^="${three.ships[0]}-"]`).first().waitFor({ timeout: LIMIT })
      await ready(page)
      await check('the first race comes back with the fleet it had picked', () => shows(page, three))

      step('the sections hidden and folded')
      const fold = (folded) => page.evaluate((on) => window.$app.$store.dispatch('sections/fold', { key: 'sensors.fleet-coverage', folded: on }), folded)
      const hide = (hidden) => page.evaluate((keys) => window.$app.$store.dispatch('sections/choose', { page: 'sensors', choices: { order: null, hidden: keys, startsFolded: [] } }), hidden)

      await check('the fleet is picked with the coverage folded, and with every section of the mode hidden', async () => {
        await fold(true)
        await pick(page, one.name)
        await page.locator(`[data-fleet-sensor^="${one.ships[0]}-"]`).first().waitFor({ timeout: LIMIT })
        await fold(false)
        await hide(['sensors.fleet-coverage', 'sensors.fleet-losses', 'sensors.fleet-sources'])
        await page.locator('[data-fleet-kind]').first().waitFor({ state: 'detached', timeout: LIMIT })
        await pick(page, two.name)
        assert.ok((await shown(page)).field.startsWith(two.name))
      })

      step('a refused read')
      const retry = page.locator('[data-sensors="fleet-mode"] .v-alert button')

      reads.refuse = true
      await check('a refused read is told with every section hidden, and is read again on request', async () => {
        await pick(page, refused.name)
        await retry.waitFor({ timeout: LIMIT })
        reads.refuse = false
        await retry.click({ timeout: LIMIT })
        await retry.waitFor({ state: 'detached', timeout: LIMIT })
        await hide([])
        await page.locator('[data-fleet-sensor]').first().waitFor({ timeout: LIMIT })
        await ready(page)
        await shows(page, refused)
      })

      step('a custom page')
      // A custom page with Losses alone draws that section in every state: what it lacks, then the losses of the fleet, then the failure.
      const chips = () => page.evaluate(() => [...document.querySelectorAll('[data-custom-grid] [data-fleet-basis-chip]')].map((element) => [element.getAttribute('data-fleet-basis-chip'), element.hasAttribute('data-missing')]))
      const states = () => page.evaluate(() => ({ sections: [...document.querySelectorAll('[data-custom-grid] [data-section]')].map((element) => element.getAttribute('data-section')), empty: Boolean(document.querySelector('[data-custom-grid] [data-fleet-losses="empty"]')) }))
      const missing = async () => (await chips()).filter(([, lacks]) => lacks).map(([key]) => key)
      const visit = async (target, hook) => {
        await page.evaluate((to) => window.$app.$router.push(to, () => {}, () => {}), target)
        await page.locator(hook).first().waitFor({ timeout: LIMIT })
      }
      const ALONE = { sections: ['sensors.fleet-losses'], empty: true }
      const CUSTOM = '/custom?page=page-losses'
      const EMPTY = '[data-custom-grid] [data-fleet-losses="empty"]'

      await page.evaluate(() => window.$app.$store.dispatch('sections/putCustomPage', { id: 'page-losses', name: 'Losses alone', category: 'command', layout: 'flex', entries: [{ key: 'sensors.fleet-losses', width: 'full', startsFolded: false, title: 'Losses', pins: { mode: 'fleet' } }] }))
      await page.locator('.tool--fleet .v-input__icon--clear button').first().click({ timeout: LIMIT })
      await visit(CUSTOM, EMPTY)
      await ready(page)
      await check('a custom page with Losses alone and no fleet draws the section and names what is missing', async () => {
        assert.deepStrictEqual(await states(), ALONE)
        assert.deepStrictEqual(await missing(), ['fleet', 'target', 'thermal', 'em', 'distance'])
      })
      await page.locator('[data-custom-grid] [data-fleet-basis-link]').click({ timeout: LIMIT })
      await fleetField(page).waitFor({ timeout: LIMIT })
      await pick(page, one.name)
      await page.locator('[data-fleet-sensor]').first().waitFor({ timeout: LIMIT })
      await visit(CUSTOM, '[data-custom-grid] [data-fleet-sensor]')
      await ready(page)
      await check('the link of the section leads to the inputs, and the fleet picked there is the one of the custom page', async () => {
        assert.deepStrictEqual([(await shown(page)).ships, (await states()).empty, await missing()], [one.ships, false, ['target', 'thermal', 'em', 'distance']])
      })
      await visit(ROUTE, 'input[data-fleet-input="fleet"]')
      reads.refuse = true
      await pick(page, custom.name)
      await retry.waitFor({ timeout: LIMIT })
      await visit(CUSTOM, EMPTY)
      await ready(page)
      const refusedText = await page.locator(EMPTY).textContent()

      reads.refuse = false
      reached = holding()
      await visit(ROUTE, 'input[data-fleet-input="fleet"]')
      await visit(CUSTOM, EMPTY)
      await reached
      await check('after a failed read the custom page says so, in other words than while it reads', async () => {
        assert.deepStrictEqual(await states(), ALONE)
        assert.ok(refusedText.includes(REFUSED) && !(await page.locator(EMPTY).textContent()).includes(REFUSED))
      })
      await release()
      await page.locator('[data-custom-grid] [data-fleet-sensor]').first().waitFor({ timeout: LIMIT })
      await ready(page)
      await check('the custom page draws the losses once the read goes through', async () => assert.deepStrictEqual((await shown(page)).ships, custom.ships))
      await visit(ROUTE, 'input[data-fleet-input="fleet"]')

      step('a late answer after another save')
      reached = holding()
      await pick(page, unread.name)
      await reached
      await page.evaluate((file) => { window.$app.$store.dispatch('openSave', { path: file }) }, copies[1])
      await page.waitForFunction((file) => window.$app.$store.state.databasePath === file && window.$app.$store.state.empires.games.length > 0, copies[1], { timeout: LIMIT })
      await page.evaluate(({ GameID, RaceID }) => {
        const { $store } = window.$app
        const game = $store.state.empires.games.find((entry) => entry.GameID === GameID)

        $store.dispatch('changeGame', { game, race: game.Races.find((entry) => entry.RaceID === RaceID) })
      }, RACE)
      await page.waitForFunction(() => Boolean(window.$app.$store.getters.racePrefix), null, { timeout: LIMIT })
      await page.evaluate((target) => window.$app.$router.push(target, () => {}, () => {}), ROUTE)
      await fleetField(page).waitFor({ timeout: LIMIT })
      await pick(page, later.name)
      await page.locator('[data-fleet-sensor]').first().waitFor({ timeout: LIMIT })
      await release()
      await ready(page)
      await check('another save shows the ships the fleet has there, whatever the first one still answers', () => shows(page, later))
    })

    if (seen.error) {
      console.error(`FAIL  at ${seen.phase}: ${seen.error}`)
      process.exitCode = 1
    }
  } finally {
    if (browser) await browser.close()
    if (server) await server.stop()
    copies.filter((copy) => fs.existsSync(copy)).forEach((copy) => fs.unlinkSync(copy))
    fs.rmdirSync(folder)
  }
}

main().catch((error) => {
  console.error(error)
  process.exitCode = 1
}).finally(() => console.log(`${passed} of ${checks} sensor fleet page checks passed`))
