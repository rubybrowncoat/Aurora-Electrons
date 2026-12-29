// The settings entry is already truncated when the app starts. The browser's own JSON parser supplies the diagnostic, not a string from the app.
const fs = require('fs')
const { chromium } = require('playwright')
const assert = require('./lib/bounded-assert')
const { startPageServer } = require('./lib/page-server')
const { openRoute } = require('./lib/app-page')
const { FIXTURE } = require('./lib/fixtures')

const key = 'aurora-electrons:config'
const damaged = '{"spyNPR":true,\r\n  '
const sound = { spyNPR: true, other: { kept: 7 } }
const errors = []
let passed = 0

const run = async () => {
  if (!fs.existsSync(FIXTURE.file)) {
    console.log(`SKIP missing ${FIXTURE.file}`)
    console.log('0 of 0 checks passed')

    return
  }

  const server = await startPageServer({ save: FIXTURE.file })
  let browser

  try {
    browser = await chromium.launch()
    const profile = async (value) => {
      const context = await browser.newContext({ storageState: { cookies: [], origins: [{ origin: new URL(server.url).origin, localStorage: [{ name: key, value }] }] } })

      context.on('page', (page) => page.on('pageerror', (error) => errors.push(error.message)))

      return context
    }
    const { page } = await openRoute(await profile(damaged), server.url, { game: FIXTURE.gameName, race: FIXTURE.raceName, GameID: FIXTURE.gameId, RaceID: FIXTURE.raceId, route: '/settings' })

    await page.locator('[data-section="settings.display-numbers"]').waitFor()
    const notice = page.locator('[data-settings-error]')
    const reason = await page.evaluate((text) => {
      try {
        JSON.parse(text)
      } catch (error) {
        return error.message
      }
    }, damaged)

    assert.ok(await notice.isVisible() && (await notice.innerText()).includes('config.json') && (await notice.innerText()).includes(reason), 'Settings identifies the damaged file and the parser failure')
    passed++
    const writes = await page.evaluate((name) => {
      const config = window.$app.$store.getters.config
      const attempts = [() => config.set('spyNPR', true), () => config.delete('spyNPR'), () => config.update(() => ({})), () => { config.store = {} }]

      return attempts.map((attempt) => {
        try {
          attempt()
        } catch (error) {
          if (!error.message.includes(name)) throw error
        }

        return localStorage.getItem(name)
      })
    }, key)

    assert.deepEqual(writes, [damaged, damaged, damaged, damaged], 'setting, deleting, updating and replacing preserve the original bytes')
    passed++
    await page.evaluate(() => window.$app.$router.push('/finances'))
    await page.locator('[data-section="finances.treasury"]').waitFor()
    assert.equal(await page.evaluate((name) => localStorage.getItem(name), key), damaged, 'opening another page preserves the original bytes')
    passed++
    await page.context().close()

    // Settings also opens without choosing an empire. Showing computer-run empires changes the choices on the first screen.
    const valid = await (await profile(JSON.stringify(sound))).newPage()

    await valid.goto(server.url)
    await valid.locator('.empire-list__game').first().waitFor()
    await valid.evaluate(() => window.$app.$router.push('/settings'))
    await valid.locator('[data-section="settings.display-numbers"]').waitFor()
    const toggle = valid.locator('.settings-page input[aria-label="Computer-run empires"]')

    assert.ok(!await valid.locator('[data-settings-error]').count() && await toggle.isChecked(), 'valid settings open with the stored choice and no damage notice')
    passed++
    await toggle.press('Space')
    const stored = await valid.evaluate((name) => JSON.parse(localStorage.getItem(name)), key)

    assert.deepEqual([stored.spyNPR, stored.other], [false, sound.other], 'a normal change persists without dropping unrelated settings')
    passed++
    assert.deepEqual(errors, [], 'no uncaught page errors')
    passed++
  } finally {
    if (browser) await browser.close()
    await server.stop()
    console.log(`${passed} of 6 checks passed`)
  }
}

run().catch((error) => {
  console.error(error)
  process.exitCode = 1
})
