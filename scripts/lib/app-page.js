// The real renderer in a browser over a page server, made ready for a check of one page: the shared readers of the screen installed, the game and the race picked on the Empires page, the route opened and the reads it starts settled. The caller owns the browser context.
//
// const { openRoute } = require('./lib/app-page')
// const { page } = await openRoute(context, server.url, { game: 'Galactic Shogunate', race: 'Shogunate', GameID: 141, RaceID: 784, route: '/commanders' })
const path = require('path')
const { installScreen, settled } = require('./browser-observe')

const pageLoading = require(path.join(__dirname, '..', 'page-loading'))
const LIMIT = 120000

const openRoute = async (context, url, { game, race, GameID, RaceID, route }) => {
  const page = await context.newPage()

  await page.goto(url, { timeout: LIMIT })
  await installScreen(page)

  const picker = page.locator('.empire-list').first()

  await picker.locator('.empire-list__game').filter({ hasText: game }).click({ timeout: LIMIT })

  if (!(await page.evaluate(() => Boolean(window.$app.$store.getters.RaceID)))) {
    await picker.getByText(race, { exact: true }).last().click({ timeout: LIMIT })
  }

  await page.waitForFunction((ids) => window.$app.$store.getters.GameID === ids.GameID && window.$app.$store.getters.RaceID === ids.RaceID && Boolean(window.$app.$store.getters.racePrefix), { GameID, RaceID }, { timeout: LIMIT })
  await settled(page, { limit: LIMIT })
  await page.evaluate((target) => window.$app.$router.push(target, () => {}, () => {}), route)
  await page.waitForFunction(pageLoading.arrived, route, { timeout: LIMIT })
  await settled(page, { limit: LIMIT, loading: pageLoading })

  return { page }
}

// Closes `page` and waits until the browser has let go of its locks, which it can keep for seconds: the next page then records at once instead of waiting for them. The app blames no window for such a wait, and check-recording-lock.js holds it to that. `witness` is a plain document of the same origin in the same context. The loop runs in the page, since `waitForFunction` takes the promise of an async predicate for a yes.
const closePage = async (witness, page) => {
  // A page finds its own client ID as the holder of a lock of a name nobody else uses.
  const closed = await page.evaluate(() => {
    const own = `check:${Math.random()}`

    return navigator.locks.request(own, async () => (await navigator.locks.query()).held.find(({ name }) => name === own).clientId)
  })

  await page.close()
  await witness.evaluate(async ({ closed, limit }) => {
    const deadline = Date.now() + limit

    while ((await navigator.locks.query()).held.some(({ clientId }) => clientId === closed)) {
      if (Date.now() > deadline) {
        throw new Error('the closed page still holds a lock')
      }

      await new Promise((resolve) => setTimeout(resolve, 50))
    }
  }, { closed, limit: LIMIT })
}

module.exports = { openRoute, closePage, LIMIT }
