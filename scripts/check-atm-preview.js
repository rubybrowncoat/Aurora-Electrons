// ThemePreview and PreviewScene: edits cross both ways between the real theme editor and the detached preview. No game folder is connected.
const fs = require('fs')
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
    const xml = async () => {
      const downloading = page.waitForEvent('download')
      await page.locator('[data-theme-actions]').click()
      await page.locator('[data-theme-action="export"]').click()
      return fs.readFileSync(await (await downloading).path())
    }
    const focused = () => page.evaluate(() => document.activeElement.closest('[data-field]')?.dataset.field)
    const focusedInk = () => page.evaluate(() => document.activeElement.closest('.ink-row')?.dataset.ink)
    const fieldFor = (path) => page.locator(`[data-electrons-colours] [data-ink="${path}"] [data-ink-hex]`)
    const setInk = async (path, value) => {
      const field = fieldFor(path)
      await field.fill(value)
      await field.press('Enter')
    }
    const selected = (view) => view.locator('[data-scene][aria-pressed=true]').getAttribute('data-scene')
    const lensValues = (view) => view.locator('.atm-preview-sample').evaluateAll((nodes) => nodes.map((node) => node.dataset.lens))

    observe(page)
    await page.goto(`${server.url}/#/settings`)
    await page.locator('[data-theme-manager]').click()
    await page.locator('[data-theme-mode="3"]').click()
    check('An unpinned preview follows the Electrons editor', await selected(page), 'interface')
    await page.evaluate(() => {
      const open = window.open
      window.open = () => {
        window.open = open
        return null
      }
    })
    await page.locator('.atm-preview-pop').click()
    await page.locator('.atm-theme-preview [role=alert]').waitFor()
    await page.locator('.atm-electrons .atm-sample-row').first().locator('> :last-child').click()
    check('The third heading edits its inherited body ink rather than the divider', await focusedInk(), 'inks.body')
    await page.locator('[data-ink-filter]').fill('charts')
    await page.locator('.atm-electrons [data-ink="contacts.unknown"]').press('Enter')
    check('A blocked popup leaves the inline keyboard sample usable and reveals the filtered role', await focusedInk(), 'contacts.unknown')
    await page.locator('[data-theme-mode="0"]').click()
    await page.locator('[data-scene=tactical]').click()
    const opening = page.waitForEvent('popup')

    await page.locator('.atm-preview-pop').click()
    const popup = await opening

    observe(popup)
    const fleet = popup.locator('[data-ink=TacMapFleetColour] text')

    check('Detached samples are local and have no path back through a window opener', [popup.url(), await popup.evaluate(() => window.opener === null)], ['about:blank', true])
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
    const originalXml = await xml()
    await popup.locator('[data-aids]').click()
    await popup.setViewportSize({ width: 340, height: 720 })
    await popup.locator('[data-scene=tactical]').click()
    await popup.locator('.atm-preview-chart').evaluate((plot) => { plot.scrollLeft = 142 })
    await popup.locator('[data-compare]').click()
    check('Comparison starts at the current map position', await popup.locator('.atm-preview-chart').evaluateAll((plots) => plots.map((plot) => plot.scrollLeft)), [142, 142])
    await popup.locator('[data-compare]').click()
    await popup.locator('[data-scene=planning]').click()
    await popup.locator('[data-compare]').click()
    await popup.locator('[data-comparison]').selectOption('protanopia')
    await popup.locator('.atm-example-bars').last().locator('button').last().focus()
    await popup.waitForFunction(() => {
      const [a, b] = document.querySelectorAll('.atm-example-bars')
      return a.scrollLeft > 0 && a.scrollLeft === b.scrollLeft
    }, null, { timeout: 3000 })
    check('Keyboard focus on the last chart slot aligns a narrow comparison', await popup.locator('.atm-example-bars').first().evaluate((chart) => chart.lastElementChild.getBoundingClientRect().right <= chart.getBoundingClientRect().right + 1), true)
    await popup.setViewportSize({ width: 1060, height: 760 })
    await page.locator('[data-vision]').selectOption('greyscale')
    await page.locator('[data-theme-mode="1"]').click()
    check('Manual chart choice and both lenses stay aligned across panes and windows', [await selected(page), await selected(popup), await lensValues(page), await lensValues(popup)], ['planning', 'planning', ['greyscale', 'protanopia'], ['greyscale', 'protanopia']])
    await page.locator('[data-atm-tabs] [role=tab]').nth(1).click()
    await popup.locator('.atm-preview-sample[data-lens=protanopia] [data-ink="charts.categorical.2"]').click()
    check('A chart slot opens its own editor across tabs', [await focusedInk(), await selected(page)], ['charts.categorical.2', 'planning'])
    await setInk('charts.categorical.2', '#184859')
    const series = '.atm-example-bars [data-ink="charts.categorical.2"] i'
    const fills = (view) => view.locator(series).evaluateAll((nodes) => nodes.map((node) => getComputedStyle(node).backgroundColor))
    check('The original series value updates in all four renderings', [...await fills(page), ...await fills(popup)], Array(4).fill('rgb(24, 72, 89)'))
    await popup.locator('[data-scene=sky]').click()
    await popup.locator('.atm-preview-key [data-ink="space.label"]').press('Space')
    check('Map labels have independent keyboard targets', [await focusedInk(), await selected(page)], ['space.label', 'sky'])
    await popup.locator('[data-compare]').click()
    await page.locator('[data-vision]').selectOption('normal')
    await page.locator('[data-scene=interface]').click()
    await setInk('contacts.hostile', '#223366')
    await setInk('contacts.friendly', '#223366')
    await popup.locator('.atm-electrons [data-ink="contacts.friendly"]').click()
    check('Matching colours do not confuse a friendly contact with a hostile one', await focusedInk(), 'contacts.friendly')
    await page.locator('[data-pairs]').click()
    await popup.locator('[data-show-pair]').first().press('Enter')
    check('A pair opens the affected sample and returns keyboard focus', await popup.evaluate(() => document.activeElement.matches('.atm-preview-sample') && document.activeElement.querySelectorAll('.atm-pair-target').length === 2), true)
    await page.locator('[data-pairs]').click()
    const change = page.locator('[data-suggest="contacts.hostile"]').first()
    await change.click()
    const accept = popup.locator('[data-accept-pair]')
    await accept.waitFor()
    const sample = '.atm-electrons [data-ink="contacts.hostile"]'
    const proposed = await popup.locator(sample).evaluate((element) => getComputedStyle(element).color)
    check('A proposed correction changes the sample but neither draft role', [proposed !== 'rgb(34, 51, 102)', await fieldFor('contacts.hostile').inputValue(), await fieldFor('contacts.friendly').inputValue()], [true, '#223366', '#223366'])
    await popup.locator('[data-reject-pair]').press('Enter')
    check('Cancelling restores the original sample', await page.locator(sample).evaluate((element) => getComputedStyle(element).color), 'rgb(34, 51, 102)')
    await change.click()
    await accept.click()
    check('Only the accepted role changes', [await fieldFor('contacts.hostile').inputValue() !== '#223366', await fieldFor('contacts.friendly').inputValue()], [true, '#223366'])
    await page.locator('[data-undo-pair]').click()
    check('Undo restores the exact Electrons value', await fieldFor('contacts.hostile').inputValue(), '#223366')
    await change.click()
    await setInk('contacts.friendly', '#123456')
    check('Editing a draft retires the old correction in both windows', [await accept.count(), await page.locator('[data-accept-pair]').count()], [0, 0])
    await popup.locator('[data-pairs]').click()
    await page.locator('[data-scene=tactical]').click()
    await popup.locator('.atm-preview-key [data-ink=TacMapFleetColour]').press('Enter')
    check('Electrons edits, lens and aid changes leave Aurora untouched', [await hex.inputValue(), await alpha.inputValue()], ['#1208ee', '102'])
    check('Aurora export bytes survive simulation, aid changes and Electrons corrections', await xml(), originalXml)
    await page.locator('[data-theme-mode="0"]').click()
    for (const role of ['CriticalColour', 'WarningColour']) {
      const colour = page.locator(`[data-field=${role}] .theme-hex`)
      await colour.fill('#223366')
      await colour.press('Enter')
    }
    const beforeFix = await xml()
    await popup.locator('[data-scene=windows]').click()
    await popup.locator('[data-pairs]').click()
    await popup.locator('[data-suggest=CriticalColour]').first().click()
    await accept.waitFor()
    const warning = page.locator('[data-field=WarningColour] .theme-hex')
    await warning.fill('#223365')
    await warning.press('Enter')
    check('A native edit rejects the stale pair correction', await accept.count(), 0)
    await warning.fill('#223366')
    await warning.press('Enter')
    await popup.locator('[data-suggest=CriticalColour]').first().click()
    await accept.click()
    check('A native pair correction changes the pending export', (await xml()).equals(beforeFix), false)
    await popup.locator('[data-undo-pair]').press('Enter')
    check('Native undo restores the exact export', await xml(), beforeFix)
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
