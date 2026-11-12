const fs = require('fs')
const path = require('path')
const assert = require('./lib/bounded-assert')
const { startPageServer } = require('./lib/page-server')
const { runE2e } = require('./lib/e2e-runner')
const { installScreen } = require('./lib/browser-observe')
const { mutating, refusePlanting } = require('./lib/no-mutations')
const { FIXTURE } = require('./lib/fixtures')
const pageLoading = require('./page-loading')
const root = path.resolve(__dirname, '..')
const out = path.join(root, '.omp', 's0-help-evidence')
const read = (file) => fs.readFileSync(path.join(root, 'src/renderer', file), 'utf8')
const shot = async (page, name) => { fs.mkdirSync(out, { recursive: true }); await page.screenshot({ path: path.join(out, `${name}.png`) }) }
const arrive = async (page, route) => { await page.evaluate((route) => window.$app.$router.push(route, () => {}, () => {}), route); await page.waitForFunction(pageLoading.arrived, route, { timeout: 90000 }); await page.waitForFunction(() => !document.querySelector('.v-progress-linear--active'), null, { timeout: 90000 }); await page.waitForTimeout(500) }
const prepare = async (page, base, route) => {
  await installScreen(page)
  await page.setViewportSize({ width: 1280, height: 720 })
  await page.goto(base, { timeout: 90000 })
  const picker = page.locator('.empire-list').first()
  await picker.locator('.empire-list__game').filter({ hasText: `${FIXTURE.gameName} ·` }).first().click({ timeout: 90000 })
  if (!(await page.evaluate(() => Boolean(window.$app.$store.getters.RaceID)))) await picker.getByText(FIXTURE.raceName, { exact: true }).last().click()
  await arrive(page, route)
}
const visible = async (page, selector) => await page.locator(`${selector}:visible`).count() > 0
const tabStops = (scope) => scope.locator('a[href],button,input,select,textarea,[tabindex]').evaluateAll((elements) => elements.filter((el) => el.tabIndex >= 0 && !el.disabled && el.getClientRects().length).length)
const markerGeometry = (marker) => marker.evaluate((el) => {
  const trigger = el.matches('button') ? el : el.querySelector('button')
  const box = trigger.getBoundingClientRect()
  const marker = el.closest('.ae-help-marker')
  const row = marker.closest('tr')
  const height = row.offsetHeight
  const display = marker.style.display
  marker.style.display = 'none'
  const base = row.offsetHeight
  marker.style.display = display
  return { width: box.width, height: box.height, row: height, base }
})
const guideMeasurement = (page) => page.evaluate(() => ({ space: parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--guide-space')), height: document.querySelector('.guide-dock').offsetHeight, padding: parseFloat(getComputedStyle(document.querySelector('.v-main__wrap > .container')).paddingBottom) }))
const state = (page) => page.evaluate(() => ({ GameID: window.$app.$store.getters.GameID, RaceID: window.$app.$store.getters.RaceID, config: window.$app.$store.getters.config.store }))
const finance = (key = 'finance', only = null) => ({
  key,
  name: 'guide, finance table and shared explanations',
  route: '/finances',
  run: async ({ page, base, step, check }) => {
    step('opening finance')
    await prepare(page, base, '/finances')
    const checks = []
    const add = (name, value) => { checks.push([name, value]); check(name, value) }
    add('off by default', !(await visible(page, '.guide-dock')))
    if (only === 'off') return checks
    const before = await state(page)
    await page.locator('[data-guide-toggle]').click()
    await page.locator('.guide-dock').waitFor()
    if (key === 'finance') await shot(page, 'guide')
    const topicTabs = page.locator('.topic-tab')
    for (let i = await topicTabs.count() - 1; i >= 0; i--) { await topicTabs.nth(i).click(); add(`topic ${i} directly selectable`, await topicTabs.nth(i).getAttribute('aria-selected') === 'true') }
    await page.getByRole('button', { name: 'Minimize guide' }).click()
    add('minimize', await visible(page, '.guide-restore') && !(await visible(page, '.guide-dock')))
    await page.locator('.guide-restore').click()
    add('restore expands the guide', await visible(page, '.guide-dock'))
    await page.getByRole('button', { name: 'Minimize guide' }).click()
    await page.locator('[data-guide-toggle]').click()
    add('app-bar close clears the minimized restore surface', !(await visible(page, '.guide-restore')) && !(await visible(page, '.guide-dock')) && await page.evaluate(() => !window.$app.$store.state.guide.collapsed))
    await page.locator('[data-guide-toggle]').click()
    add('minimize then app-bar close and reopen returns expanded', await visible(page, '.guide-dock') && !(await visible(page, '.guide-restore')))
    await page.locator('[data-help-button]').click()
    add('Explain opens current overview', await topicTabs.first().getAttribute('aria-selected') === 'true')
    await topicTabs.filter({ hasText: 'Wealth flows' }).click()
    const locate = page.locator('.guide-card').filter({ hasText: 'Income and spending by source' }).getByRole('button', { name: 'Locate', exact: true })
    await locate.click()
    add('Locate outlines only its target', await page.locator('[data-guide-anchor="finances.sources"]').evaluate((el) => el.classList.contains('guide-located')))
    add('guidance never changes race or stored selections', JSON.stringify(await state(page)) === JSON.stringify(before))
    await page.getByRole('button', { name: 'Close guide', exact: true }).click()
    await arrive(page, '/settings')
    add('close persists across navigation', !(await visible(page, '.guide-dock')))
    await page.locator('[data-help-button]').click()
    add('route has no stale finance cards or anchors', await page.evaluate(async () => { const { readAnchors } = await import('./utilities/guide/anchor-registry.js'); return window.$app.$store.state.guide.key === '/settings' && !Object.keys(readAnchors()).some((id) => id.startsWith('finances.')) && !window.$app.$store.state.guide.topics.some(({ id }) => id.startsWith('finances.')) }))
    await arrive(page, '/finances')
    await page.getByRole('button', { name: 'Close guide', exact: true }).click()
    const panel = page.locator('[data-guide-anchor="finances.cycles"]')
    await panel.locator('.v-btn').filter({ has: page.locator('.mdi-table') }).click()
    const header = panel.locator('th').filter({ hasText: 'Net' }).last()
    const marker = header.locator('.ae-help-marker')
    await marker.scrollIntoViewIfNeeded()
    const shortGeometry = await markerGeometry(marker)
    add('tooltip marker has a 24x24 hit area without row growth', shortGeometry.width === 24 && shortGeometry.height === 24 && shortGeometry.row === shortGeometry.base)
    console.log('MARKER-GEOMETRY ' + JSON.stringify({ kind: 'tooltip', ...shortGeometry }))
    const sortBefore = await header.getAttribute('aria-sort')
    await marker.click()
    await page.waitForTimeout(100)
    add('header marker does not sort', await header.getAttribute('aria-sort') === sortBefore)
    await marker.hover()
    await page.locator('.ae-help-tooltip.v-tooltip__content:visible').waitFor()
    add('pointer tooltip', await visible(page, '.ae-help-tooltip.v-tooltip__content'))
    const tipBox = await page.locator('.ae-help-tooltip.v-tooltip__content:visible').boundingBox()
    const headerBox = await header.boundingBox()
    add('header tooltip stays above its populated numeric column', tipBox.y + tipBox.height <= headerBox.y)
    if (key === 'finance') await shot(page, 'short-tooltip')
    await page.mouse.move(0, 0)
    await page.keyboard.press('Escape')
    await marker.evaluate((el) => el.blur())
    await marker.focus()
    await page.locator('.ae-help-tooltip.menuable__content__active:visible').waitFor()
    const description = await marker.getAttribute('aria-describedby')
    add('keyboard tooltip is described', await marker.evaluate((el) => document.activeElement === el) && Boolean(description && await page.locator(`[id="${description.split(/\s+/).pop()}"]`).count()))
    add('shared Net rule is keyboard-reachable from its header marker', Boolean(description) && await page.locator('.ae-help-tooltip.menuable__content__active:visible').getByText('Income less spending.', { exact: true }).count() === 1)
    await header.evaluate((el) => { el.style.maxWidth = '48px'; el.style.overflow = 'hidden'; el.style.textOverflow = 'ellipsis' })
    await marker.hover()
    add('shared trigger has no native or truncation popup', await marker.getAttribute('title') === null && await page.locator('.truncated-text-tip').count() === 0)
    if (key === 'finance') await shot(page, 'dense-sortable-header')
    await page.mouse.move(0, 0)
    await page.keyboard.press('Escape')
    const provenance = page.locator('[data-guide-anchor="finances.reconciliation"] .ae-help-popover__trigger').first()
    await provenance.click()
    await page.locator('.ae-help-popover.v-menu__content:visible').waitFor()
    const opaque = await page.locator('.ae-help-popover.v-menu__content:visible').evaluate((el) => { const style = getComputedStyle(el); const background = style.backgroundColor; const alpha = background === 'transparent' ? 0 : background.startsWith('rgba(') ? parseFloat(background.split(',').pop()) : background.includes('/') ? parseFloat(background.split('/').pop()) : 1; return { background, alpha, opacity: Number(style.opacity) } })
    add('provenance popover is fully opaque', opaque.alpha === 1 && opaque.opacity === 1)
    console.log('POPOVER-OPACITY ' + JSON.stringify(opaque))
    if (key === 'finance') await shot(page, 'provenance-popover')
    await page.keyboard.press('Escape')
    add('popover returns focus', await provenance.evaluate((el) => document.activeElement === el))
    const scenario = page.locator('.shipping-table').filter({ has: page.locator('[data-exhaustion]') }).first()
    const row = scenario.locator('tbody tr').first()
    const marks = await row.locator('.provenance-mark').count()
    const stops = await tabStops(row)
    add('dense result/rule row has five marks and zero extra tab stops (base 0)', marks === 5 && stops === 0)
    console.log('DENSE-TAB-STOPS ' + JSON.stringify({ route: '/finances', marks, base: 0, now: stops }))
    const ruleMarker = scenario.getByRole('button', { name: 'Explain Reserves exhausted', exact: true })
    const structuredGeometry = await markerGeometry(ruleMarker)
    add('popover marker has a 24x24 hit area without row growth', structuredGeometry.width === 24 && structuredGeometry.height === 24 && structuredGeometry.row === structuredGeometry.base)
    console.log('MARKER-GEOMETRY ' + JSON.stringify({ kind: 'popover', ...structuredGeometry }))
    await ruleMarker.focus()
    await page.keyboard.press('Enter')
    await page.getByRole('dialog', { name: 'Explain Reserves exhausted', exact: true }).waitFor()
    add('shared scenario rule is keyboard-reachable from its column header', await page.evaluate(async () => {
      const { describeRule } = await import('./utilities/provenance.js')
      return document.querySelector('.ae-help-popover.v-menu__content.menuable__content__active .ae-help-popover__content').textContent.trim() === describeRule('shippingRunway.exhaustion')
    }))
    await page.keyboard.press('Escape')
    await page.locator('[data-guide-toggle]').click()
    await page.locator('.guide-dock').waitFor()
    await page.waitForTimeout(100)
    const measurement = await guideMeasurement(page)
    add('measured guide reservation', Math.abs(measurement.space - measurement.height - 24) <= 1 && measurement.padding >= measurement.space)
    await page.setViewportSize({ width: 1280, height: 1200 })
    await page.waitForTimeout(200)
    const taller = await guideMeasurement(page)
    add('viewport changes the measured dock height', taller.height > measurement.height + 1)
    add('guide reservation refreshes when the dock grows', Math.abs(taller.space - taller.height - 24) <= 1 && taller.space > measurement.space && taller.padding >= taller.space)
    await page.setViewportSize({ width: 1280, height: 720 })
    await page.waitForTimeout(200)
    const shorter = await guideMeasurement(page)
    add('guide reservation refreshes when the dock shrinks', shorter.height < taller.height - 1 && Math.abs(shorter.space - shorter.height - 24) <= 1 && shorter.space < taller.space && shorter.padding >= shorter.space)
    console.log('GUIDE-MEASUREMENT ' + JSON.stringify({ initial: measurement, taller, shorter }))
    await page.evaluate(async () => {
      const { publishOverview } = await import('./utilities/guide/registration.js')
      publishOverview(window.$app.$store, { owner: 'empty-browser-case', key: '/finances' })
      window.$app.$store.commit('guide/clearTopics', 'empty-browser-case')
    })
    add('no-topics state is honest with no pager', await visible(page, '[data-guide-empty]') && await page.locator('.view-count').count() === 0 && await page.locator('.guide-pager').count() === 0)
    return checks
  },
})

// The dialog fixture uses the production components and Vuetify, through the normal page server; no fake overlay or alternate help implementation.
const fixtureDock = () => {
  const template = `<div class="guide-root">
    <div data-help-select><v-select v-model="helpTestChoice" :items="['One', 'Two']" label="Help menu case" dense outlined hide-details /></div>
    <table data-help-status-table><tbody><tr><td><provenance-mark status="confirmed" /></td><td><provenance-mark status="confirmed" /></td><td><provenance-mark status="confirmed" /></td></tr></tbody></table>
    <v-dialog v-model="helpTestDialog" max-width="500">
      <template #activator="{ on, attrs }"><button data-help-dialog-open v-bind="attrs" v-on="on">Open help test dialog</button></template>
      <v-card data-help-dialog>
        <div data-dialog-select><v-select v-model="helpTestChoice" :items="['One', 'Two']" label="Dialog menu case" dense outlined hide-details /></div>
        <help-marker subject="Dialog status" text="Status of the dialog." />
        <help-popover label="Explain dialog provenance" title="Dialog provenance"><template #activator>Provenance</template><help-tooltip text="Short nested explanation" placement="bottom"><template #activator="{ on, attrs }"><button data-nested-tip v-bind="attrs" v-on="on">Nested explanation</button></template></help-tooltip></help-popover>
      </v-card>
    </v-dialog>
    <button data-help-mount @click="helpTestTarget = !helpTestTarget">Mount or unmount nested target</button>
    <button data-truncation-test style="width:48px;overflow:hidden"><span style="display:block;width:48px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">Ordinary complete cut value</span></button>
    <div data-nested-scroll style="height:80px;overflow:auto"><div style="height:200px"></div><div v-if="helpTestTarget" v-guide-anchor="'help.nested'" data-nested-target>Nested target</div></div>`
  return read('components/guide/GuideDock.vue')
    .replace('<div class="guide-root">', template)
    .replace("import HelpTerms from '../help/HelpTerms.vue'", "import HelpTerms from '../help/HelpTerms.vue'\nimport HelpPopover from '../help/HelpPopover.vue'\nimport HelpTooltip from '../help/HelpTooltip.vue'\nimport HelpMarker from '../help/HelpMarker.vue'\nimport ProvenanceMark from '../page/ProvenanceMark.vue'")
    .replace('components: { HelpTerms }', 'components: { HelpTerms, HelpPopover, HelpTooltip, HelpMarker, ProvenanceMark }')
    .replace('detailOpen: null,', "helpTestDialog: false,\n      helpTestTarget: false,\n      helpTestChoice: 'One',\n      detailOpen: null,")
}
const overlays = (key = 'overlays', onlyLayers = false) => ({
  key,
  name: 'one-layer Escape and nested Locate in the dialog context',
  route: '/settings',
  run: async ({ page, base, step, check }) => {
    step('opening the dialog context')
    await prepare(page, base, '/settings')
    const checks = []
    const add = (name, value) => { checks.push([name, value]); check(name, value) }
    await page.locator('[data-guide-toggle]').click()
    await page.evaluate(async () => {
      const { admitTopics, publishTopics } = await import('./utilities/guide/registration.js')
      const source = admitTopics('help', [{ id: 'help.nested', title: 'Nested scrolling', cards: [{ title: 'Target', body: 'Nested scroll target.', anchor: 'help.nested' }, { title: 'Absent', body: 'Unavailable target.', anchor: 'help.absent' }] }])
      publishTopics(window.$app.$store, { source, owner: 'browser-fixture', key: '/help' })
    })
    add('unmounted target starts unavailable', await page.locator('.guide-card').first().getByText('Not on this screen', { exact: true }).isVisible())
    const statusRow = page.locator('[data-help-status-table] tbody tr')
    add('dense status-only row has zero extra tab stops (base 0)', await statusRow.locator('.provenance-mark').count() === 3 && await tabStops(statusRow) === 0)
    await page.locator('[data-help-mount]').click()
    await page.locator('.guide-card').first().getByRole('button', { name: 'Locate', exact: true }).waitFor()
    add('mount refreshes open guide availability without a second guide click', await page.locator('.guide-card').first().getByRole('button', { name: 'Locate', exact: true }).isVisible())
    await page.locator('.guide-card').first().getByRole('button', { name: 'Locate', exact: true }).click()
    await page.waitForTimeout(600)
    add('Locate scrolls nested container', await page.locator('[data-nested-scroll]').evaluate((el) => el.scrollTop > 0))
    add('absent target is honest and has no Locate', await page.locator('.guide-card').nth(1).getByText('Not on this screen', { exact: true }).isVisible() && await page.locator('.guide-card').nth(1).getByRole('button', { name: 'Locate', exact: true }).count() === 0)
    if (onlyLayers !== true) {
      await page.locator('[data-help-select] .v-input__slot').click()
      await page.locator('.v-menu__content:visible').waitFor()
      await page.keyboard.press('Escape')
      await page.waitForTimeout(350)
      add('Escape closes a select menu without closing the guide', !(await visible(page, '.v-menu__content')) && await visible(page, '.guide-dock'))
    }
    await page.locator('[data-help-dialog-open]').click()
    await page.locator('[data-help-dialog]').getByRole('button', { name: 'Explain dialog provenance', exact: true }).click()
    await page.locator('.ae-help-popover.v-menu__content:visible').waitFor()
    const trigger = page.locator('[data-nested-tip]')
    await trigger.focus()
    await page.locator('.ae-help-tooltip.v-tooltip__content:visible').waitFor({ timeout: 5000 }).catch(async (error) => { await shot(page, 'nested-tooltip-failure'); console.log('NESTED-FOCUS ' + JSON.stringify(await page.evaluate(() => ({ active: document.activeElement.outerHTML, tooltips: [...document.querySelectorAll('.v-tooltip__content')].map((el) => ({ text: el.textContent, style: el.getAttribute('style') })) })))); throw error })
    await page.keyboard.press('Escape')
    await page.waitForTimeout(350)
    add('Escape 1 closes only tooltip', !(await visible(page, '.ae-help-tooltip.v-tooltip__content')) && await visible(page, '.ae-help-popover.v-menu__content') && await visible(page, '.v-dialog--active') && await visible(page, '.guide-dock'))
    await page.keyboard.press('Escape')
    await page.waitForTimeout(350)
    add('Escape 2 closes only popover', !(await visible(page, '.ae-help-popover.v-menu__content')) && await visible(page, '.v-dialog--active') && await visible(page, '.guide-dock'))
    const returnedTrigger = page.locator('[data-help-dialog]').getByRole('button', { name: 'Explain dialog provenance', exact: true })
    add('popover Escape returns focus to its dialog trigger', await returnedTrigger.evaluate((el) => document.activeElement === el))
    await page.keyboard.press('Escape')
    await page.waitForTimeout(350)
    add('Escape 3 closes only dialog', !(await visible(page, '.v-dialog--active')) && await visible(page, '.guide-dock'))
    add('one Escape on the returned closed-popover trigger closes only the dialog', !(await visible(page, '.v-dialog--active')) && await visible(page, '.guide-dock') && !(await visible(page, '.guide-restore')))
    add('dialog Escape restores its activator focus', await page.locator('[data-help-dialog-open]').evaluate((el) => document.activeElement === el))
    await page.keyboard.press('Escape')
    await page.waitForTimeout(350)
    add('Escape 4 closes guide', !(await visible(page, '.guide-dock')))
    if (onlyLayers === true) return checks
    await page.locator('[data-guide-toggle]').click()
    await page.locator('[data-help-dialog-open]').click()
    await page.locator('[data-dialog-select] .v-input__slot').click()
    await page.locator('.v-menu__content:visible').waitFor()
    await page.keyboard.press('Escape')
    await page.waitForTimeout(350)
    add('dependent select Escape closes only its list', !(await visible(page, '.v-menu__content')) && await visible(page, '.v-dialog--active') && await visible(page, '.guide-dock'))
    await page.keyboard.press('Escape')
    await page.waitForTimeout(350)
    add('next Escape closes dialog and restores its activator', !(await visible(page, '.v-dialog--active')) && await visible(page, '.guide-dock') && await page.locator('[data-help-dialog-open]').evaluate((el) => document.activeElement === el))
    await page.keyboard.press('Escape')
    add('next Escape closes the remaining guide', !(await visible(page, '.guide-dock')))
    await page.locator('[data-guide-toggle]').click()
    await page.locator('[data-help-dialog-open]').click()
    await page.getByRole('button', { name: 'Explain Dialog status', exact: true }).focus()
    await page.locator('.ae-help-tooltip.v-tooltip__content:visible').waitFor()
    await page.keyboard.press('Escape')
    await page.waitForTimeout(350)
    add('Escape closes the marker tooltip without closing its dialog', !(await visible(page, '.ae-help-tooltip.v-tooltip__content')) && await visible(page, '.v-dialog--active') && await visible(page, '.guide-dock'))
    await page.keyboard.press('Escape')
    await page.waitForTimeout(350)
    add('closed marker trigger lets one Escape close only its dialog', !(await visible(page, '.v-dialog--active')) && await visible(page, '.guide-dock'))
    if (onlyLayers === 'marker') return checks
    await page.keyboard.press('Escape')
    add('Escape after the marker dialog closes only the guide', !(await visible(page, '.guide-dock')))
    await page.locator('[data-guide-toggle]').click()
    await page.locator('[data-truncation-test]').focus()
    await page.locator('.truncated-text-tip').waitFor()
    await page.keyboard.press('Escape')
    add('Escape closes ordinary cut-text popup but not the guide', !(await visible(page, '.truncated-text-tip')) && await visible(page, '.guide-dock'))
    await page.keyboard.press('Escape')
    add('absent cut-text popup does not swallow the guide Escape', !(await visible(page, '.guide-dock')))
    return checks
  },
})

const persistent = (key = 'persistent') => ({
  key,
  name: 'actual map save dialog preserves its saving state',
  route: '/map',
  run: async ({ page, base }) => {
    await prepare(page, base, '/map')
    await page.locator('[data-guide-toggle]').click()
    // Enter the real page's protected UI state without calling savePositions or writing any save.
    await page.evaluate(() => {
      const vm = window.$app.$router.currentRoute.matched.map((record) => record.instances.default).find((vm) => vm && 'saveDialog' in vm && 'saving' in vm)
      if (!vm) throw new Error('Map page instance not found')
      vm.saving = true
      vm.saveDialog = true
    })
    await page.locator('.v-dialog--active').waitFor()
    await page.mouse.move(0, 0)
    await page.locator('.v-dialog--active').focus()
    await page.waitForTimeout(450)
    const before = await visible(page, '.v-dialog--active')
    await page.keyboard.press('Escape')
    await page.waitForTimeout(350)
    return [
      ['map saving dialog is visible before Escape', before],
      ['persistent Escape leaves dialog and guide open', before && await visible(page, '.v-dialog--active') && await visible(page, '.guide-dock')],
    ]
  },
})

const main = async () => {
  const server = await startPageServer({ save: FIXTURE.file, root })
  const chrome = await require('playwright').chromium.launch()
  let checks = 0
  let failures = 0
  const report = (name, ok, detail = '') => { checks++; if (!ok) failures++; console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? ': ' + detail : ''}`) }
  const run = async (spec, announce = false) => {
    const observed = []
    const result = (await runE2e([{ ...spec, run: (context) => spec.run({ ...context, check: (name, ok) => { observed.push([name, ok]); if (announce) report(name, ok); else console.log(`OBSERVE ${ok ? 'PASS' : 'FAIL'} [${spec.key}] ${name}`) } }) }], { server, chrome, workers: 1, limit: 180000 }))[0]
    return { ...result, observed }
  }
  try {
    await server.warm(chrome, { routes: ['/finances', '/settings'] })
    const first = await run(finance(), true)
    if (!first.ok) report(first.name, false, first.detail)
    server.replace('src/renderer/components/guide/GuideDock.vue', fixtureDock())
    const layered = await run(overlays(), true)
    if (!layered.ok) report(layered.name, false, layered.detail)
    const protectedDialog = await run(persistent())
    if (!protectedDialog.ok) report(protectedDialog.name, false, protectedDialog.detail)
    else protectedDialog.value.forEach(([name, ok]) => report(name, ok))
    server.replace('src/renderer/components/guide/GuideDock.vue', null)
    if (mutating()) {
      const faults = [
        { name: 'Vuetify overlay loses its registered ownership', file: 'main.js', from: "if (!['v-menu', 'v-dialog'].includes(this.$options.name) || /ae-help-/.test(this.contentClass || '')) return", to: 'if (true) return', spec: () => overlays('fault-overlay', true), fails: 'Escape 3 closes only dialog', fixture: true },
        { name: 'arbiter consumes overlay-owned Escape', file: 'utilities/help-surfaces.js', from: 'if (overlay.containsHelpInteraction &&', to: 'if (false && overlay.containsHelpInteraction &&', spec: () => persistent('fault-containment'), fails: 'persistent Escape leaves dialog and guide open' },
        { name: 'guide auto-opens', file: 'store/guide.js', from: 'open: false,', to: 'open: true,', spec: () => finance('fault-off', 'off'), fails: 'off by default' },
        { name: 'marker sorts its header', file: 'components/help/HelpMarker.vue', from: '@click.stop.prevent', to: '@click', spec: () => finance('fault-sort'), fails: 'header marker does not sort' },
        { name: 'Locate does not scroll', file: 'components/guide/GuideDock.vue', from: "el.scrollIntoView({ behavior: this.reducedMotion() ? 'auto' : 'smooth', block: 'center' })", to: 'el.getBoundingClientRect()', spec: () => overlays('fault-locate'), fails: 'Locate scrolls nested container', fixture: true },
        { name: 'tooltip loses its description', file: 'components/help/HelpTooltip.vue', from: "if (this.open) result['aria-describedby'] = [this.originalDescription, this.tooltipId].filter(Boolean).join(' ')", to: "if (this.open) result['aria-describedby'] = this.originalDescription || null", spec: () => finance('fault-description'), fails: 'keyboard tooltip is described' },
        { name: 'closed popover trigger swallows dialog Escape', file: 'components/help/HelpPopover.vue', from: '@keydown="open && $event.stopPropagation()"', to: '@keydown.stop', spec: () => overlays('fault-popover-key', true), fails: 'one Escape on the returned closed-popover trigger closes only the dialog', fixture: true },
        { name: 'closed marker trigger swallows dialog Escape', file: 'components/help/HelpMarker.vue', from: '@keydown="$refs.surface.open && $event.stopPropagation()"', to: '@keydown.stop', spec: () => overlays('fault-marker-key', 'marker'), fails: 'closed marker trigger lets one Escape close only its dialog', fixture: true },
        { name: 'app-bar close preserves minimized state', file: 'store/guide.js', from: "return state.open ? dispatch('close') : commit('setOpen', true)", to: "commit('setOpen', !state.open)", spec: () => finance('fault-toggle'), fails: 'minimize then app-bar close and reopen returns expanded' },
        { name: 'dock observer stops refreshing the reservation', file: 'components/guide/GuideDock.vue', from: 'new ResizeObserver(() => this.measureDock())', to: 'new ResizeObserver(() => {})', spec: () => finance('fault-dock-observer'), fails: 'guide reservation refreshes when the dock grows' },
        { name: 'dock reservation stays oversized', file: 'components/guide/GuideDock.vue', from: 'Math.round(dock.offsetHeight + 24)', to: '999', spec: () => finance('fault-dock-stale'), fails: 'measured guide reservation' },
      ]
      for (const fault of faults) {
        refusePlanting(fault.name)
        if (fault.fixture && fault.file !== 'components/guide/GuideDock.vue') server.replace('src/renderer/components/guide/GuideDock.vue', fixtureDock())
        const source = fault.file === 'components/guide/GuideDock.vue' && fault.fixture ? fixtureDock() : read(fault.file)
        assert.equal(source.split(fault.from).length, 2, `fault anchor not unique: ${fault.name}`)
        server.replace('src/renderer/' + fault.file, source.replace(fault.from, fault.to))
        const result = await run(fault.spec())
        report('fault caught: ' + fault.name, result.ok && result.value.some(([name, ok]) => name === fault.fails && !ok), result.ok ? '' : result.detail)
        server.replace('src/renderer/' + fault.file, null)
        if (fault.fixture && fault.file !== 'components/guide/GuideDock.vue') server.replace('src/renderer/components/guide/GuideDock.vue', null)
      }
    }
  } finally { await chrome.close(); await server.stop() }
  console.log(`${checks - failures} of ${checks} checks passed`)
  process.exitCode = failures ? 1 : 0
}
if (require.main === module) main().catch((error) => { console.error(error); process.exitCode = 2 })
