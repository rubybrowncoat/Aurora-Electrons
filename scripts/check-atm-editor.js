// Exercise the installed page, not an isolated rendering of an editor. The theme and unsaved selections must survive a round trip through other tools.
const path = require('path')
const { chromium } = require('playwright')
const assert = require('./lib/bounded-assert')
const { FIXTURE, fixturePath } = require('./lib/fixtures')
const { openRoute } = require('./lib/app-page')
const { startPageServer } = require('./lib/page-server')

const run = async () => {
  const server = await startPageServer({ save: fixturePath() })
  let browser
  let passed = 0

  try {
    browser = await chromium.launch()
    await server.warm(browser, { routes: ['/settings', '/about'] })
    const context = await browser.newContext({ viewport: { width: 1280, height: 720 } })
    const { page } = await openRoute(context, server.url, { game: FIXTURE.gameName, race: FIXTURE.raceName, GameID: FIXTURE.gameId, RaceID: FIXTURE.raceId, route: '/settings' })
    const errors = []
    page.on('pageerror', (error) => errors.push(error.message))
    const capture = async (name, target = page) => {
      if (process.env.ATM_CAPTURES) await target.screenshot({ path: path.join(process.env.ATM_CAPTURES, `${name}.png`) })
    }
    const tab = (index) => page.locator('[data-atm-tabs] .v-tab').nth(index).click()
    const launch = page.locator('[data-theme-manager]')

    await launch.scrollIntoViewIfNeeded()
    await capture('settings-link', launch.locator('..'))
    await launch.click()
    const hex = page.locator('[data-field="Background"] .theme-hex')

    await hex.waitFor()
    await page.locator('[data-section="settings.display"]').evaluate((section) => section.scrollIntoView({ block: 'start' }))
    await capture('editor')
    const guide = page.locator('[data-guide-topic="settings.display"] .section-guide__activator')
    await guide.click()
    await capture('guide', page.locator('.section-guide__region'))
    await guide.click()
    assert.equal(await page.locator('[data-theme-delete]').isDisabled(), true)
    await hex.fill('#e9e3df')
    await hex.press('Enter')
    await tab(1)
    const event = page.locator('.event-row').first()

    await event.click()
    const colours = page.locator('.event-colour input[type="color"]')

    await page.waitForFunction(() => document.querySelectorAll('.event-colour input[type=color]')[1]?.value === '#e9e3df')
    assert.equal(await colours.nth(1).inputValue(), '#e9e3df')
    await page.locator('[data-section="settings.display"]').evaluate((section) => section.scrollIntoView({ block: 'start' }))
    await capture('events')
    passed++

    await tab(2)
    await page.locator('.catalogue .tile').first().click()
    await capture('icons')
    await tab(3)
    await page.locator('.game-images').waitFor()
    await capture('images')
    await tab(4)
    await page.locator('[data-condition]').first().waitFor()
    await capture('medals')
    await tab(1)
    assert.equal(await event.getAttribute('aria-pressed'), 'true')
    await tab(0)
    assert.equal(await hex.inputValue(), '#e9e3df')
    passed++

    const back = page.locator('[data-theme-close]')

    await back.click()
    await page.locator('[data-theme-cancel]').click()
    assert.equal(await hex.inputValue(), '#e9e3df')
    await back.click()
    await page.locator('[data-theme-discard]').click()
    await launch.waitFor()
    await launch.click()
    await hex.waitFor()
    assert.notEqual(await hex.inputValue(), '#e9e3df')
    passed++

    const confirm = page.locator('[data-theme-confirm]')
    const named = async (selector, name) => {
      await page.locator(selector).click()
      await page.locator('input[data-theme-name]').fill(name)
      await confirm.click()
      await page.locator('[data-theme-delete]:not([disabled])').waitFor()
    }
    const edit = async (field, value) => {
      await field.fill(value)
      await field.press('Enter')
    }
    const pick = async (name) => {
      const field = page.locator('input[data-theme-picker]')
      await field.fill(name)
      await page.locator('.v-menu__content.menuable__content__active .v-list-item').filter({ hasText: name }).first().click()
    }

    await named('[data-theme-new]', 'Orion')
    await edit(hex, '#123456')
    await page.locator('[data-theme-save]').click()
    await named('[data-theme-duplicate]', 'Perseus')
    await edit(hex, '#123457')
    await page.locator('[data-theme-save]').click()
    await back.click()
    await launch.click()
    await pick('Orion')
    await page.waitForFunction(() => document.querySelector('.theme-hex')?.value === '#123456')
    await pick('Perseus')
    await page.waitForFunction(() => document.querySelector('.theme-hex')?.value === '#123457')
    await page.locator('[data-theme-delete]').click()
    await confirm.click()
    await page.locator('[data-theme-delete][disabled]').waitFor()
    assert.notEqual(await hex.inputValue(), '#123457')
    passed++

    const downloading = page.waitForEvent('download')
    await page.locator('[data-theme-export]').click()
    const download = await downloading
    const file = await download.path()
    const content = require('fs').readFileSync(file, 'utf8')
    const xml = content.replace(/<HostileColour\b[^>]*\/>/, '<HostileColour R="42" G="96" B="160" />')

    assert.notEqual(xml, content)
    await page.locator('[data-theme-xml]').setInputFiles({ name: 'AuroraConfig.xml', mimeType: 'application/xml', buffer: Buffer.from(xml) })
    await page.locator('[data-theme-mode="3"]').click()
    const hostile = page.locator('[data-ink="contacts.hostile"] [data-ink-hex]')
    const focus = page.locator('[data-ink="focus.primary"] [data-ink-hex]')
    await edit(focus, '#1864ad')
    await edit(hostile, '#123456')
    await page.locator('[data-theme-mode="0"]').click()
    await edit(hex, '#fefefe')
    await page.locator('[data-theme-mode="3"]').click()
    assert.equal(await hostile.inputValue(), '#123456')
    await page.locator('[data-copy-aurora]').click()
    assert.equal(await hostile.inputValue(), '#2a60a0')
    assert.equal(await focus.inputValue(), '#1864ad')
    await capture('transfer')
    await page.locator('[data-cancel-electrons]').click()
    await capture('electron-fields', page.locator('.theme-fields'))
    await page.locator('[data-theme-mode="0"]').click()
    await back.click()
    await page.locator('[data-theme-discard]').click()
    await launch.waitFor()
    assert.deepEqual(errors, [])
    passed++

    if (process.env.ATM_CAPTURES) {
      await page.evaluate(() => window.$app.$router.push('/about'))
      await page.locator('[data-about-toggle="credits"]').click()
      await page.locator('[data-credit="aurora-theme-manager"] summary').click()
      await capture('credits', page.locator('[data-credit="aurora-theme-manager"]'))
      await capture('artists', page.locator('[data-credit="game-icons"]'))
    }
  } finally {
    await browser?.close()
    await server.stop()
    console.log(`${passed} of 5 integrated editor checks passed`)
  }
}

run().catch((error) => {
  console.error(error)
  process.exitCode = 1
})
