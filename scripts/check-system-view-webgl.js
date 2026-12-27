// Chromium without the WebGL interface, from the first import of Pixi. The normal scene is covered by check-system-jump-points.js.
const fs = require('fs')
const { chromium } = require('playwright')
const assert = require('./lib/bounded-assert')
const { startPageServer } = require('./lib/page-server')
const { openRoute } = require('./lib/app-page')
const { FIXTURE, fixtureRows } = require('./lib/fixtures')

const main = async () => {
  if (!fs.existsSync(FIXTURE.file)) {
    console.log(`SKIP missing ${FIXTURE.file}`)
    console.log('0 of 0 checks passed')
    return
  }

  const [{ id }] = fixtureRows('SELECT MIN(SystemID) AS id FROM FCT_RaceSysSurvey WHERE RaceID = ?', FIXTURE.raceId)
  const server = await startPageServer({ save: FIXTURE.file })
  let browser

  try {
    browser = await chromium.launch()
    await server.warm(browser, { routes: ['/map'] })
    const context = await browser.newContext()
    await context.addInitScript(() => { window.WebGLRenderingContext = undefined })
    const { page } = await openRoute(context, server.url, { game: FIXTURE.gameName, race: FIXTURE.raceName, GameID: FIXTURE.gameId, RaceID: FIXTURE.raceId, route: `/map?system=${id}` })
    const errors = []
    page.on('pageerror', (error) => errors.push(error.message))
    await page.locator('.map-side .side-actions').getByRole('button', { name: /system view/i }).click()
    const view = page.locator('.system-view')
    const status = view.getByRole('status')
    await page.locator('[data-system-title]').waitFor()
    assert.ok(await status.isVisible(), 'the unavailable map is reported in the dialog')
    assert.equal(await view.locator('canvas').count(), 0, 'no blank canvas without WebGL')
    assert.equal(await view.getByRole('button', { name: /fit to screen/i, disabled: false }).count(), 0, 'no enabled fit control without WebGL')
    assert.equal(await view.evaluate((element) => Boolean(element.__vue__.pixi)), false, 'no renderer without WebGL')
    await page.locator('.v-dialog:has(.system-view)').getByRole('button', { name: 'Close', exact: true }).click()
    await status.waitFor({ state: 'hidden' })
    assert.deepEqual(errors, [], 'opening and closing the blocked view raises no page errors')
    console.log('5 of 5 checks passed')
  } finally {
    await browser?.close()
    await server.stop()
  }
}

main().catch((error) => {
  console.error(error)
  process.exitCode = 1
})
