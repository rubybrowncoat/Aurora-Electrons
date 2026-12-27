// ThemePreview and PreviewScene: edits cross both ways between the real theme editor and the detached preview. No game folder is connected.
const { chromium } = require('playwright')
const assert = require('./lib/bounded-assert')
const { startPageServer } = require('./lib/page-server')
const { FIXTURE } = require('./lib/fixtures')

const run = async () => {
  const server = await startPageServer({ save: FIXTURE.file })
  let browser
  let passed = 0
  const check = (name, value, expected) => {
    assert.deepEqual(value, expected, name)
    console.log(`PASS ${name}`)
    passed++
  }

  try {
    browser = await chromium.launch()
    const page = await browser.newPage()
    const errors = []
    const observe = (view) => view.on('pageerror', (error) => errors.push(error.message))
    const focused = () => page.evaluate(() => document.activeElement.closest('[data-field]')?.dataset.field)

    observe(page)
    await page.goto(`${server.url}/#/settings`)
    await page.locator('[data-theme-manager]').click()
    await page.locator('[data-scene=tactical]').click()
    const opening = page.waitForEvent('popup')

    await page.locator('.atm-preview-pop').click()
    const popup = await opening

    observe(popup)
    const fleet = popup.locator('[data-ink=TacMapFleetColour] text')

    await fleet.hover()
    check('Hover identifies the fleet role in the second window', await popup.locator('.atm-preview-readout small').textContent(), 'TacMapFleetColour')
    await fleet.click()
    check('A plotted fleet selects its colour in the parent', await focused(), 'TacMapFleetColour')
    const field = page.locator('[data-field=TacMapFleetColour]')
    const hex = field.locator('.theme-hex')

    await page.locator('.theme-fields .v-input--checkbox .v-input--selection-controls__input').click()
    const alpha = field.locator('.theme-alpha')

    await hex.fill('#1208ee')
    await hex.press('Enter')

    await alpha.fill('102')
    await alpha.press('Tab')
    check('An edit updates the open plot including alpha', await fleet.evaluate((element) => getComputedStyle(element).fill), 'rgba(18, 8, 238, 0.4)')
    await page.locator('[data-atm-tabs] [role=tab]').nth(1).click()
    await popup.locator('[data-scene=galactic]').click()
    await popup.locator('.atm-key-link').press('Enter')
    check('The key shortcut focuses an editable map colour', await popup.evaluate(() => Boolean(document.activeElement.matches('.atm-preview-key button[data-ink]'))), true)
    await popup.locator('button[data-ink=GalMapNavalHQColour]').press('Enter')
    check('Keyboard selection returns to the editor and selects a ring, not the underlying system', await focused(), 'GalMapNavalHQColour')
    await page.locator('[data-scene=windows]').click()
    await page.locator('.atm-preview-strip [data-ink=IconColour]').first().click()
    check('The symbol and its button face are separate edit targets', await focused(), 'IconColour')
    await page.locator('.atm-preview-strip [data-ink=ToolbarButtonColour]').first().click({ position: { x: 3, y: 3 } })
    check('Button padding selects the toolbar face', await focused(), 'ToolbarButtonColour')
    await page.locator('.atm-preview-boxes [data-ink=OrgChartInfantryColour]').click()
    check('The centre of the unit selects the chart icon colour', await focused(), 'OrgChartIconColour')
    await page.locator('.atm-preview-samples button[data-ink=TacMapRiftCentreColour]').press('Enter')
    check('The sample for the dark rift core remains keyboard editable', await focused(), 'TacMapRiftCentreColour')
    const closed = popup.waitForEvent('close')

    await page.locator('[data-theme-close]').click()
    await page.locator('[data-theme-discard]').click()
    await closed
    check('Leaving the editor closes its window without script errors', errors, [])
    console.log(`${passed} of ${passed} checks passed`)
  } finally {
    await browser?.close()
    await server.stop()
  }
}

run().catch((error) => {
  console.error(error)
  process.exitCode = 1
})
