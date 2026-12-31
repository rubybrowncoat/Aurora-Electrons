/*
  Checks who records a save and what the player is told of it, with the browser's own locks between real pages of the app (src/renderer/utilities/recording-owner.js, src/renderer/plugins/history.js).

  Run: bun scripts/check-recording-lock.js

  - second window: while another window of the save holds the recording lock, a window that opens it says so, reports it once on the console, and writes nothing to the history, also when a pass is asked for;
  - takeover: once that window closes, the other holds the lock, takes the notice away and records the open save;
  - unknown history: while a window waits or is refused, the campaign of the save is not known, and each section that rests on the history says so by its state and shows no count, no tile and no empty list;
  - late lock: with no other window, a lock that comes only after the window has asked twice who holds it leaves no notice, no console error and no write until it comes, and then the save is recorded in one pass, which answers the requests made meanwhile too. The lock is late in the two ways a page can meet: nobody has it yet (`queued`), or the browser still lists a holder that does not answer, as it does for a closed page (`silent`; a plain document of the origin holds it here);
  - reload: the window that records is reloaded, and records again without a notice or an error.

  A script put in before the app counts the page's questions, logs its writes to the history and holds the lock back until the check lets it come, so nothing here waits for a length of time. What was recorded is read from the browser's storage. Prints `N of N recording lock checks passed`; a failed check sets exit code 1.
*/
const { chromium } = require('playwright')
const assert = require('./lib/bounded-assert')
const { FIXTURE } = require('./lib/fixtures')
const { startPageServer } = require('./lib/page-server')
const { LIMIT } = require('./lib/app-page')
const { errorsTold } = require('./lib/page-errors')
const pageLoading = require('./page-loading')

const ROUTE = '/history'
const NOTICE = '[data-history-readonly]'

// Run in the page before the app: with `late` the request for the recording lock is made only when the lock is let come.
const instrument = (late) => {
  const { locks } = navigator

  // The blank document a page starts on is no secure context and has none.
  if (!locks) {
    return
  }

  const { request } = locks
  const seen = { asked: 0, writes: [], let: () => {} }
  const come = new Promise((resolve) => { seen.let = resolve })
  const write = Storage.prototype.setItem
  const post = BroadcastChannel.prototype.postMessage

  window.__recording = seen
  Storage.prototype.setItem = function (key, value) {
    if (key.startsWith('aurora-electrons:history/')) {
      seen.writes.push(key)
    }

    return write.call(this, key, value)
  }
  BroadcastChannel.prototype.postMessage = function (data) {
    if (this.name.includes('recording-owner') && data.asks) {
      seen.asked++
    }

    return post.call(this, data)
  }
  locks.request = (name, ...rest) => (late && name.includes('recording-owner') ? come.then(() => request.call(locks, name, ...rest)) : request.call(locks, name, ...rest))
}

let checks = 0
let passed = 0

const check = async (name, work) => {
  checks++

  try {
    await work()
    passed++
    console.log(`PASS  ${name}`)
  } catch (error) {
    process.exitCode = 1
    console.log(`FAIL  ${name}  [${error.message}]`)
  }
}

// The sections of the page that rest on the recorded history, and the elements that hold a count or call a list empty.
const HISTORY_SECTIONS = ['history.milestones', 'history.stock-rates', 'history.colony-series', 'history.retention']
const FIGURES = '.stat-tile, [data-retention-count], [data-profile], [data-rates-figure], [data-colony-followed], [data-milestone-list], [data-milestone-empty]'
const UNKNOWN_HISTORY = { unmatched: HISTORY_SECTIONS, others: [], notice: true, figures: 0 }

// What the page claims of a history: the sections that say that the save has no campaign yet, any other it draws beside them and the backup, whether the notice says it too, and how many figures there are.
const claimsOf = (page) => page.evaluate((figures) => {
  const drawn = [...document.querySelectorAll('.history-page [data-section]')]
  const says = (section) => Boolean(section.querySelector('[data-history-unmatched]'))
  const keys = (sections) => sections.map((section) => section.dataset.section)

  return {
    unmatched: keys(drawn.filter(says)),
    others: keys(drawn.filter((section) => !says(section))).filter((key) => key !== 'history.backup'),
    notice: Boolean(document.querySelector('[data-history-notice] [data-history-unmatched]')),
    figures: document.querySelectorAll(`.history-page :is(${figures})`).length,
  }
}, FIGURES)

// The other pages that count or list what a campaign keeps.
const OTHER_PAGES = ['/finances', '/missile-designer', '/settings']
const WAITING_PAGES = ['/class-planner', '/deployment', '/weapon-readiness', '/warnings', '/log']
const goTo = async (page, route) => {
  await page.evaluate((target) => window.$app.$router.push(target, () => {}, () => {}), route)
  await page.waitForFunction(pageLoading.arrived, route, { timeout: LIMIT })
}

// The page's writes, its last pass, the stages it reported, and whether the lock of the save is held.
const stateOf = (page) => page.evaluate(async () => {
  const { history } = window.$app.$store.state
  const { held } = await navigator.locks.query()

  return { writes: [...window.__recording.writes], ended: history.ended && history.ended.outcome, stages: history.failures.map(({ stage }) => stage), held: held.filter(({ name }) => name.includes('recording-owner')).length }
})
const ended = (page, outcome) => page.waitForFunction((wanted) => window.$app.$store.state.history.ended?.outcome === wanted, outcome, { timeout: LIMIT })
// Everything the browser keeps of the history, in one text.
const stored = (page) => page.evaluate(() => JSON.stringify(Object.keys(localStorage).filter((key) => key.startsWith('aurora-electrons:history/')).sort().map((key) => [key, localStorage.getItem(key)])))
// The snapshots kept of the race, by the file of the branch.
const snapshots = (page) => page.evaluate((race) => Object.keys(localStorage).filter((key) => key.startsWith('aurora-electrons:history/campaign-')).map((key) => JSON.parse(localStorage.getItem(key)).races?.[race]?.snapshots?.length || 0).reduce((sum, count) => sum + count, 0), FIXTURE.raceId)

const contextOf = async (browser, late) => {
  const context = await browser.newContext()
  const errors = []

  await context.addInitScript(instrument, late)
  context.on('page', (page) => {
    page.on('pageerror', (error) => errors.push({ page, step: page.url(), text: error.stack || error.message }))
    page.on('console', (message) => message.type() === 'error' && errors.push({ page, step: page.url(), text: message.text() }))
  })

  return { context, errors }
}

// The History page of the save in a new page. The shared opening of scripts/lib/app-page.js waits until the campaign is settled, which no window does before it records.
const open = async (context, url) => {
  const page = await context.newPage()

  await page.goto(url, { timeout: LIMIT })

  const picker = page.locator('.empire-list').first()

  await picker.locator('.empire-list__game').filter({ hasText: FIXTURE.gameName }).click({ timeout: LIMIT })

  if (!(await page.evaluate(() => Boolean(window.$app.$store.getters.RaceID)))) {
    await picker.getByText(FIXTURE.raceName, { exact: true }).last().click({ timeout: LIMIT })
  }

  await page.waitForFunction(({ gameId, raceId }) => window.$app.$store.getters.GameID === gameId && window.$app.$store.getters.RaceID === raceId, FIXTURE, { timeout: LIMIT })
  await goTo(page, ROUTE)

  return page
}

const main = async () => {
  const server = await startPageServer({ save: FIXTURE.file })
  const browser = await chromium.launch({ headless: true })

  try {
    await server.warm(browser, { routes: [ROUTE] })

    const { context, errors } = await contextOf(browser, null)
    const owner = await open(context, server.url)

    await ended(owner, 'passed')

    const before = await stored(owner)
    const other = await open(context, server.url)

    await check('second window: the window that does not record says that another one does, once on the console', async () => {
      await ended(other, 'refused')
      await other.locator(NOTICE).waitFor({ timeout: LIMIT })
      assert.deepStrictEqual((await stateOf(other)).stages, ['readonly'])
      assert.strictEqual(errors.filter(({ page }) => page === other).length, 1, errorsTold(errors))
    })
    await check('second window: it writes nothing, also when a pass is asked for', async () => {
      const asked = await other.evaluate(() => {
        window.$app.$store.commit('history/capture')

        return window.$app.$store.state.history.captures
      })

      await other.waitForFunction((id) => window.$app.$store.state.history.ended.to >= id, asked, { timeout: LIMIT })

      const { ended: outcome, writes } = await stateOf(other)

      assert.deepStrictEqual([outcome, writes], ['refused', []])
      assert.ok(await stored(other) === before, 'the history changed')
    })
    await check('second window: no section shows a count or an empty history while the campaign is not known', async () => {
      assert.deepStrictEqual(await claimsOf(other), UNKNOWN_HISTORY)
    })
    await check('second window: Warnings and Game Log leave loading without opening another campaign or writing history', async () => {
      for (const route of ['/warnings', '/log']) {
        await goTo(other, route)
        await other.locator(NOTICE).waitFor({ timeout: LIMIT })
        await other.waitForFunction(() => !document.querySelector('main .v-progress-linear__indeterminate--active'), null, { timeout: LIMIT })
        assert.strictEqual(await other.evaluate(() => window.$app.$store.getters.racePrefix), null)
        assert.strictEqual(await other.locator('main .toolbar').count(), 0)
      }
      assert.deepStrictEqual((await stateOf(other)).writes, [])
      assert.ok(await stored(other) === before, 'the history changed')
    })
    await check('takeover: once the recording window closes, the other holds the lock and records the open save', async () => {
      await owner.close()
      await ended(other, 'passed')

      const { writes, stages, held } = await stateOf(other)

      assert.ok(writes.some((key) => key.includes('/campaign-')), 'no campaign file was written')
      assert.deepStrictEqual([stages, held], [[], 1])
      await other.locator(NOTICE).waitFor({ state: 'detached', timeout: LIMIT })
      await other.locator('[data-section="log.events"]').waitFor({ timeout: LIMIT })
      assert.ok(await other.evaluate(() => window.$app.$store.getters.racePrefix))
      await goTo(other, '/warnings')
      await other.locator('.warnings-page .toolbar').waitFor({ timeout: LIMIT })
      await goTo(other, ROUTE)
      await other.locator('[data-retention-count]').waitFor({ timeout: LIMIT })
    })
    await check('second window: the window that records raises no error', () => assert.ok(!errors.some(({ page }) => page !== other), errorsTold(errors)))

    const lock = await other.evaluate(() => `aurora-electrons:recording-owner:${window.$app.$store.state.savePath}`)

    await context.close()

    for (const late of ['queued', 'silent']) {
      const { context, errors } = await contextOf(browser, late === 'queued')
      const holder = await context.newPage()

      await holder.goto(new URL('/utilities/recording-owner.js', server.url).href)

      if (late === 'silent') {
        await holder.evaluate((name) => {
          const held = new Promise((resolve) => { window.free = resolve })

          return new Promise((resolve) => {
            navigator.locks.request(name, () => {
              resolve()

              return held
            })
          })
        }, lock)
      }

      const page = await open(context, server.url)

      await check(`late lock, ${late}: nothing is reported and nothing written while no other window holds the lock`, async () => {
        await page.waitForFunction(() => window.__recording.asked >= 2 || window.$app.$store.state.history.ended, null, { timeout: LIMIT })

        const { writes, ended: outcome, stages } = await stateOf(page)

        assert.deepStrictEqual([outcome, stages, writes], [null, [], []])
        assert.strictEqual(await page.locator(NOTICE).count(), 0)
      })
      await check(`late lock, ${late}: no section shows a count or an empty history while the campaign is not known`, async () => {
        assert.deepStrictEqual(await claimsOf(page), UNKNOWN_HISTORY)
      })
      await check(`late lock, ${late}: the other pages that count or list records say that the campaign is not known`, async () => {
        for (const route of OTHER_PAGES) {
          await goTo(page, route)
          await page.locator('[data-history-unmatched]').first().waitFor({ state: 'attached', timeout: LIMIT })
          assert.strictEqual(await page.locator('[data-designer="no-records"]').count(), 0)
        }

        await goTo(page, ROUTE)
      })
      await check(`late lock, ${late}: pages waiting for campaign settings have no race keys or claims of another writer`, async () => {
        for (const route of WAITING_PAGES) {
          await goTo(page, route)
          await page.locator('main [data-history-unmatched]').first().waitFor({ timeout: LIMIT })
          assert.strictEqual(await page.locator(NOTICE).count(), 0)
          assert.strictEqual(await page.evaluate(() => window.$app.$store.getters.racePrefix), null)
        }
        await goTo(page, ROUTE)
      })
      await check(`late lock, ${late}: the save is recorded in one pass once the lock is there, and answers what was asked for meanwhile`, async () => {
        await page.evaluate(() => {
          const { commit } = window.$app.$store

          window.__ends = []
          window.$app.$store.subscribe(({ type, payload }) => type === 'history/ended' && window.__ends.push(payload.outcome))
          commit('history/capture')
          commit('history/capture')
        })
        // The watchers of the requests have run before the lock comes.
        await page.evaluate(() => window.$app.$nextTick().then(() => {}))
        await (late === 'queued' ? page.evaluate(() => window.__recording.let()) : holder.evaluate(() => window.free()))
        await ended(page, 'passed')
        assert.deepStrictEqual(await page.evaluate(() => [window.__ends, window.$app.$store.state.history.ended.to]), [['passed'], 2])
        assert.ok(await snapshots(page) > 0, 'no snapshot is kept')
        await page.waitForFunction(() => !document.querySelector('[data-history-unmatched]') && document.querySelector('[data-retention-count]'), null, { timeout: LIMIT })
        assert.ok(!errors.length, errorsTold(errors))
      })

      if (late === 'silent') {
        await check('reload: the window that records takes the recording up again without a notice or an error', async () => {
          await page.reload({ timeout: LIMIT })
          await page.waitForFunction(() => window.$app?.$store.state.history.ended, null, { timeout: LIMIT })

          const { writes, ended: outcome, stages } = await stateOf(page)

          assert.deepStrictEqual([outcome, stages], ['passed', []])
          assert.ok(writes.some((key) => key.includes('/campaign-')), 'no campaign file was written')
          assert.ok(!errors.length, errorsTold(errors))
        })
      }

      await context.close()
    }
  } finally {
    await browser.close()
    await server.stop()
  }

  console.log(`${passed} of ${checks} recording lock checks passed`)
}

main().catch((error) => {
  console.error(error)
  process.exitCode = 2
}).finally(() => process.exit())
