/*
  BASE_URL=http://127.0.0.1:9080 bun scripts/check-race-links.js --no-mutations

  A link opened before the recorder answers has the same effect as one opened after the race's settings load. The fixture's Earth and Aurelia are colonies 48977 and 48979, in systems 21625 and 21775. The other IDs are choices made here, including the saved preferences that conflict with the links. Each case opens its own browser storage.
*/
const { chromium } = require('playwright')
const assert = require('./lib/bounded-assert')
const { installScreen, settled } = require('./lib/browser-observe')
const { FIXTURE } = require('./lib/fixtures')
const { holdRecorder } = require('./lib/held-recorder')
const loading = require('./page-loading')

const BASE = process.env.BASE_URL || 'http://127.0.0.1:9080'
const LIMIT = 60000
const CUSTOM = { version: 2, categories: [], pages: [{ id: 'linked', name: 'Linked', category: 'economy', layout: 'flex', entries: [{ key: 'mineral-outlook.focus', pins: { mineral: '3' } }, { key: 'sensors.signatures' }] }] }

const open = async (page, route) => {
  await page.evaluate((path) => { window.$app.$router.push(path) }, route)
  await page.waitForFunction(loading.arrived, route, { timeout: LIMIT })
  await settled(page, { limit: LIMIT })
}

const release = async (page, settings, drop = false) => {
  assert.equal(await page.evaluate(() => window.$app.$store.getters.racePrefix), null, 'the page opened before the campaign settled')
  await page.evaluate(({ settings, drop }) => window.recorder.release(drop, settings), { settings, drop })
  await settled(page, { limit: LIMIT, loading })
  assert.equal(await page.evaluate(() => Boolean(window.$app.$store.getters.racePrefix)), !drop, 'the recorder settled the requested case')
}

const read = (page, fields, keys = []) => page.evaluate(({ fields, keys }) => {
  const { $route, $store } = window.$app
  const { racePrefix, config } = $store.getters
  const vm = $route.matched[0].instances.default

  return [$route.query, ...fields.map((field) => vm[field]), ...keys.map((key) => config.get(`${racePrefix}.${key}`))]
}, { fields, keys })

const cases = {
  async history (page) {
    await open(page, '/mineral-outlook?mineral=3')
    await open(page, '/mineral-outlook?mineral=4')
    await page.evaluate(() => window.$app.$store.dispatch('navigation/back'))
    await page.waitForFunction(() => window.$app.$route.query.mineral === '3', null, { timeout: LIMIT })
    await release(page, { mineralOutlookFocus: 5 })
    const focus = () => read(page, ['focusMineralId'], ['mineralOutlookFocus'])

    assert.deepEqual(await focus(), [{ mineral: '3' }, 3, 5], 'Back while held wins over both the later link and the saved focus')
    await page.evaluate(() => window.$app.$store.dispatch('navigation/forward'))
    await settled(page, { limit: LIMIT, loading })
    assert.deepEqual(await focus(), [{ mineral: '4' }, 4, 5], 'Forward after restoration still reaches the next entry without saving it')
  },
  async place (page) {
    await open(page, '/log?system=21625')
    await release(page, { logPlace: 'colony-48979', logSearch: 'test search' })
    assert.deepEqual(await read(page, ['place', 'search'], ['logPlace']), [{ system: '21625' }, 'system-21625', 'test search', 'system-21625'], 'the linked system is remembered but does not replace the search')
  },
  async filters (page) {
    await open(page, '/warnings?severity=attention')
    await release(page, { warningsFilters: { severity: 'info', search: 'fuel' } })
    const expected = { severity: 'attention', group: null, search: 'fuel' }

    assert.deepEqual(await read(page, ['filters'], ['warningsFilters']), [{ severity: 'attention' }, expected, expected], 'severity changes without losing the saved search in the same object')
  },
  async section (page) {
    await open(page, '/log?system=21625')
    await open(page, '/log?find=log.events')
    await release(page, { logPlace: 'colony-48979', logSearch: 'test search' })
    assert.deepEqual(await read(page, ['place', 'search']), [{ find: 'log.events' }, 'colony-48979', 'test search'], 'a section jump cancels the link without clearing either saved field')
  },
  async sectionAfterFocus (page) {
    await open(page, '/minerals?mineral=3')
    await open(page, '/minerals?find=minerals.by-mineral')
    await release(page, { mineralsFocus: 5, mineralsSearch: 'test search' })
    assert.deepEqual(await read(page, ['focusId', 'search']), [{ find: 'minerals.by-mineral' }, 5, 'test search'], 'jumping to a section replaces an early focus without applying an empty mineral')
  },
  async task (page) {
    await open(page, '/sensors?mode=beam&find=sensors.beam-requirement')
    await release(page, { sensorsMode: 'passive', sensorsTargetTons: '4500' })
    assert.deepEqual(await read(page, ['mode', 'targetTons'], ['sensorsMode']), [{ mode: 'beam', find: 'sensors.beam-requirement' }, 'beam', '4500', 'passive'], 'a section with an explicit mode shows it for the visit without saving it')
  },
  async cancelTask (page) {
    await open(page, '/lagrange')
    await release(page, { lagrangeSearch: 'Earth' })
    const search = page.locator('[data-section="lagrange.bodies"] .search-field input')
    const task = '/lagrange?find=lagrange.bodies&stabilise=1'
    const map = '/lagrange?find=lagrange.map'
    const check = async (value, label) => {
      const [, saved] = await read(page, [], ['lagrangeSearch'])

      assert.deepEqual([await search.inputValue(), saved], [value, 'Earth'], label)
    }

    await check('Earth', 'the original search is shown and stored')
    await page.evaluate(() => {
      const { $store } = window.$app

      window.recorder.hold()
      return $store.dispatch('renew', { storagePath: $store.state.savePath })
    })
    await page.waitForFunction(() => window.recorder.complete, null, { timeout: LIMIT })
    await open(page, task)
    assert.equal(await search.inputValue(), 'Earth', 'the task has not applied during the reload')
    await open(page, map)
    await release(page)
    await check('Earth', 'cancelling an unapplied task leaves the search intact after a same-save reload')
    await open(page, task)
    await check('', 'the applied task clears only the visible search')
    await open(page, map)
    await check('Earth', 'leaving an applied task restores the search')
  },
  async otherRace (page) {
    await open(page, '/mineral-outlook?mineral=3')
    await page.evaluate(() => window.$app.$store.commit('setRace', { RaceID: 789, NPR: 1, SpecialNPRID: 0 }))
    await release(page, { mineralOutlookFocus: 5 })
    assert.deepEqual(await read(page, ['RaceID', 'focusMineralId'], ['mineralOutlookFocus']), [{ mineral: '5' }, 789, 5, 5], 'a pending link does not follow the player into another race')
  },
  async manualView (page) {
    await open(page, '/technologies?view=lines')
    await page.evaluate(() => window.$app.$route.matched[0].instances.default.setView('goals'))
    await release(page, { techTreeView: 'fields' })
    assert.deepEqual(await read(page, ['shownView'], ['techTreeView']), [{ view: 'goals' }, 'goals', 'goals'], 'a manual view supersedes the pending technology link and saved view')
  },
  async pins (page) {
    await page.evaluate((record) => {
      window.$app.$store.getters.config.set('customPages', record)
      return window.$app.$store.dispatch('sections/load')
    }, CUSTOM)
    await open(page, '/custom?page=linked')
    await page.waitForFunction(() => {
      const hosts = Object.values(window.$app.$route.matched[0].instances.default.hosts)

      return hosts.length === 2 && hosts.every((host) => host.state.vm)
    }, null, { timeout: LIMIT })
    await release(page, { mineralOutlookFocus: 5, sensorsMode: 'beam', sensorsTargetTons: '4500' })
    const hosted = await page.evaluate(() => {
      const hosts = Object.values(window.$app.$route.matched[0].instances.default.hosts)
      const source = (route) => hosts.find((host) => host.route === route).state.vm

      return [source('/mineral-outlook').focusMineralId, source('/sensors').mode, source('/sensors').targetTons]
    })

    assert.deepEqual(hosted, [3, 'passive', '4500'], 'the custom focus and pinned view win while the other inputs restore')
    assert.deepEqual(await read(page, [], ['mineralOutlookFocus', 'sensorsMode']), [{ page: 'linked' }, 5, 'beam'], 'no hosted page changed the route or the saved picks')
  },
  async route (page) {
    await open(page, '/routes?from=colony:48977&to=colony:48979&cycle=1&fleet=459989')
    await release(page, { routesFrom: 'colony:48979', routesTo: 'colony:48977', routesSearch: 'test search' })
    const route = () => read(page, ['stopKeys', 'cycle', 'search', 'routeFleet'])
    const expected = [{ from: 'colony:48977', to: 'colony:48979', cycle: '1', fleet: '459989' }, ['colony:48977', 'colony:48979'], true, 'test search', 'fleet:459989']

    assert.deepEqual(await route(), expected, 'the linked cycle wins over the legacy pair')
    await page.evaluate(() => {
      const { $store } = window.$app

      return $store.dispatch('renew', { storagePath: $store.state.savePath })
    })
    await page.waitForFunction(() => window.$app.$store.getters.racePrefix, null, { timeout: LIMIT })
    await settled(page, { limit: LIMIT, loading })
    assert.deepEqual(await route(), expected, 'reopening the same save retains the route and search')
  },
  async unresolved (page) {
    await open(page, '/mineral-outlook?mineral=3')
    await release(page, {}, true)
    assert.deepEqual(await read(page, ['focusMineralId']), [{ mineral: '3' }, 3], 'a recorder pass without a campaign still opens the link')
    await page.evaluate(() => { window.$app.$route.matched[0].instances.default.focusMineralId = 5 })
    await settled(page, { limit: LIMIT, loading })
    assert.deepEqual(await read(page, ['focusMineralId']), [{ mineral: '5' }, 5], 'the next choice reaches the address without a campaign')
  },
}

const run = async () => {
  const browser = await chromium.launch()
  let passed = 0

  try {
    for (const [name, check] of Object.entries(cases)) {
      const page = await browser.newPage()

      try {
        await holdRecorder(page)
        await page.goto(BASE, { timeout: LIMIT })
        await installScreen(page)
        await page.locator('.empire-list').first().locator('.empire-list__game').filter({ hasText: FIXTURE.gameName }).click({ timeout: LIMIT })
        await page.waitForFunction(() => window.$app.$store.getters.RaceID && window.recorder.complete, null, { timeout: LIMIT })
        await check(page)
        passed++
      } catch (error) {
        console.error(`FAIL ${name}: ${error.message}`)
      } finally {
        await page.close()
      }
    }
  } finally {
    await browser.close()
  }
  console.log(`${passed} of ${Object.keys(cases).length} checks passed`)
  process.exitCode = passed === Object.keys(cases).length ? 0 : 1
}

run().catch((error) => {
  console.error(error)
  process.exitCode = 2
})
