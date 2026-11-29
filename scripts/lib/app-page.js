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

module.exports = { openRoute, LIMIT }
