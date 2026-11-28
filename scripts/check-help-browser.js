const fs = require('fs')
const path = require('path')
const { startPageServer } = require('./lib/page-server')
const { runE2e } = require('./lib/e2e-runner')
const { installScreen } = require('./lib/browser-observe')
const { FIXTURE } = require('./lib/fixtures')
const { mutating } = require('./lib/no-mutations')
const { patchedGroup, plantedPatch } = require('./lib/mutant-source')
const pageLoading = require('./page-loading')
const root = path.resolve(__dirname, '..')
const read = (file) => fs.readFileSync(path.join(root, 'src/renderer', file), 'utf8')
const arrive = async (page, route) => { await page.evaluate((route) => window.$app.$router.push(route, () => {}, () => {}), route); await page.waitForFunction(pageLoading.arrived, route, { timeout: 90000 }); await page.waitForFunction(() => !document.querySelector('.v-progress-linear--active'), null, { timeout: 90000 }); await page.waitForTimeout(500) }
const prepare = async (page, base, route, size = { width: 1280, height: 720 }) => {
  await installScreen(page)
  await page.setViewportSize(size)
  await page.goto(base, { timeout: 90000 })
  const picker = page.locator('.empire-list').first()
  await picker.locator('.empire-list__game').first().waitFor({ timeout: 90000 })
  const { game, race } = await picker.evaluate((element, { gameId, raceId }) => {
    const games = element.__vue__.games
    const game = games.findIndex((row) => Number(row.GameID) === gameId)

    return { game, race: games[game]?.Races.findIndex((row) => Number(row.RaceID) === raceId) ?? -1 }
  }, { gameId: FIXTURE.gameId, raceId: FIXTURE.raceId })
  if (game < 0 || race < 0) throw new Error('the fixture game and race are not offered')
  await picker.locator('.empire-list__game').nth(game).click({ timeout: 90000 })
  if (!(await page.evaluate((id) => Number(window.$app.$store.getters.RaceID) === id, FIXTURE.raceId))) await picker.locator('.empire-list__races').nth(game).locator('.empire-list__race').nth(race).click({ timeout: 90000 })
  await page.waitForFunction(({ gameId, raceId }) => Number(window.$app.$store.getters.GameID) === gameId && Number(window.$app.$store.getters.RaceID) === raceId, { gameId: FIXTURE.gameId, raceId: FIXTURE.raceId }, { timeout: 90000 })
  await arrive(page, route)
  await page.waitForTimeout(400)
}
// Whether a help surface comes up within a bound; the shared open delay is 350 ms.
const shown = (locator, timeout = 3000) => locator.first().waitFor({ timeout }).then(() => true, () => false)
const gone = (locator, timeout = 3000) => locator.first().waitFor({ state: 'hidden', timeout }).then(() => true, () => false)
const openPopover = (page) => page.locator('.ae-help-popover.menuable__content__active:visible')
// Only scan authored bindings. Generic help, names and titles can carry literal data with the same spelling as a label reference.
const labelMarkup = (page) => page.evaluate(() => {
  const leaks = []
  const authoredText = '.ae-label-ref, .section-nav__summary, .section-guide__body, .section-guide__detail, .page-index, .help-terms'
  const authoredTriggers = '.section-nav__help [data-help-trigger], .section-guide__activator[data-help-trigger], .section-guide__foot [data-help-trigger], [data-help-status] [data-help-trigger], [data-help-provenance-table] th [data-help-trigger]'
  const textNodes = document.querySelectorAll(authoredText)
  const triggerNodes = document.querySelectorAll(authoredTriggers)
  const scan = (value, source) => { if (value && value.includes('[[ui:')) leaks.push(`${source}: ${value.slice(0, 80)}`) }
  for (const el of textNodes) scan(el.textContent, 'text')
  for (const el of triggerNodes) {
    for (const name of ['aria-label', 'title', 'aria-describedby']) scan(el.getAttribute(name), name)
    for (const id of (el.getAttribute('aria-describedby') || '').split(/\s+/).filter(Boolean)) {
      const description = document.getElementById(id)
      if (description?.matches('[role="tooltip"]')) scan(description.textContent, 'tooltip')
    }
  }
  return { leaks, textNodes: textNodes.length, triggerNodes: triggerNodes.length }
})
const noLabelMarkup = async (page, route) => {
  const { leaks, textNodes, triggerNodes } = await labelMarkup(page)
  console.log('LABEL-MARKUP ' + JSON.stringify({ route, textNodes, triggerNodes, count: leaks.length, leaks: leaks.slice(0, 5) }))
  return { name: `no authored label markup reaches the text, accessible names or titles of ${route}`, ok: leaks.length === 0, leaks }
}

// The real pages as they arrive: no label marker of authored copy reaches what they draw.
const pages = () => ({
  key: 'pages',
  name: 'authored label markers stay out of the drawn pages',
  route: '/finances',
  run: async ({ page, base, check }) => {
    await prepare(page, base, '/finances')
    const report = async (route) => {
      const observed = await noLabelMarkup(page, route)
      check(observed.name, observed.ok)
    }
    await report('/finances')
    for (const route of ['/minerals', '/warnings']) {
      await arrive(page, route)
      await report(route)
    }
  },
})

const literalClass = 'Class [[ui:x]] <&>'

// A provenance table in the settings page, through the normal page server and the production components: a rule whose note and assumption carry label markers, and a result whose run-time assumption and class name carry a save-like token.
const SETTINGS = 'pages/settings.vue'
const fixtureHost = (source = read(SETTINGS)) => {
  const template = `<v-container fluid class="settings-page">
    <table data-help-provenance-table>
      <thead><tr><th><provenance-mark :rule="helpTestRule" /></th></tr></thead>
      <tbody>
        <tr data-help-runtime><td><span data-help-class-name :title="helpTestClass">{{ helpTestClass }}</span><provenance-mark :result="helpTestRuntime" /></td></tr>
      </tbody>
    </table>`
  return patchedGroup({ [SETTINGS]: source }, [
    { file: SETTINGS, find: '<v-container fluid class="settings-page">', to: template },
    {
      file: SETTINGS,
      find: '\nexport default {',
      to: "\nimport ProvenanceMark from '../components/page/ProvenanceMark.vue'\nimport { ofRule, registerRule } from '../utilities/provenance'\nconst HELP_RULE = registerRule({ id: 'helpFixture.speed', versions: ['3.3.x'], note: '[[ui:Fixture column]]', verification: 'confirmed', assumptions: ['[[ui:Fixture setting]]'] }).id\n\nexport default {",
    },
    { file: SETTINGS, find: '\n  components: {', to: '\n  components: { ProvenanceMark,' },
    { file: SETTINGS, find: '\n  data() {\n    return {', to: `\n  data() {\n    return {\n      helpTestClass: ${JSON.stringify(literalClass)},\n      helpTestRule: HELP_RULE,\n      helpTestRuntime: ofRule({ rule: HELP_RULE, value: 2, assumptions: [${JSON.stringify(literalClass)}] }),` },
  ])[SETTINGS]
}
const markers = () => ({
  key: 'markers',
  name: 'label markers of rule help render as labels and save-like tokens stay literal',
  route: '/settings',
  run: async ({ page, base, check }) => {
    await prepare(page, base, '/settings')
    const add = (name, value) => check(name, value)
    const table = page.locator('[data-help-provenance-table]')
    const header = table.locator('th [data-help-trigger]')
    const runtime = table.locator('[data-help-runtime] [data-help-trigger]')
    const popover = openPopover(page)
    await header.focus()
    add('the shared table header mark draws its rule help with each marker as a label', await shown(popover) && await popover.locator('.ae-label-ref').count() === 2)
    await page.keyboard.press('Escape')
    await gone(popover)
    await runtime.focus()
    const runtimeOpened = await shown(popover)
    const className = table.locator('[data-help-class-name]')
    add('save-like label tokens stay literal in text, title and run-time help', await className.textContent() === literalClass && await className.getAttribute('title') === literalClass && runtimeOpened && (await runtime.getAttribute('aria-label') || '').includes(literalClass) && (await popover.locator('.provenance-mark__meta').textContent()).includes(literalClass))
    const observed = await noLabelMarkup(page, 'provenance fixture')
    add(observed.name, observed.ok)
    await page.keyboard.press('Escape')
  },
})

const rawRuleMarker = {
  key: 'raw-rule-marker',
  name: 'the rule marker reaches the browser accessible name unstripped',
  route: '/settings',
  run: async ({ page, base }) => {
    await prepare(page, base, '/settings')
    return noLabelMarkup(page, 'provenance fixture')
  },
}

const PROVENANCE = 'utilities/provenance.js'
const STRIP_RULE = 'export const describeRule = (id) => labelRefWords(describeRuleRuns(id))'
const LEAK_RULE = "export const describeRule = (id) => describeRuleRuns(id).map((run) => run.label === undefined ? run.text : '[[ui:' + run.label + ']]').join('')"

const main = async () => {
  const server = await startPageServer({ save: FIXTURE.file, root })
  const chrome = await require('playwright').chromium.launch()
  let checks = 0
  let failures = 0
  const report = (name, ok, detail = '') => { checks++; if (!ok) failures++; console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? ': ' + detail : ''}`) }
  const run = async (spec) => {
    const result = (await runE2e([{ ...spec, run: (context) => spec.run({ ...context, check: (name, ok) => report(name, ok) }) }], { server, chrome, workers: 1, limit: 240000 }))[0]
    if (!result.ok) report(result.name, false, result.detail)
    return result
  }
  const settings = `src/renderer/${SETTINGS}`
  try {
    await server.warm(chrome, { routes: ['/finances', '/settings', '/warnings', '/minerals'] })
    await run(pages())
    server.replace(settings, fixtureHost())
    await run(markers())
    if (mutating()) {
      const file = `src/renderer/${PROVENANCE}`
      server.replace(file, plantedPatch(file, read(PROVENANCE), STRIP_RULE, LEAK_RULE))
      const result = await run(rawRuleMarker)
      if (result.ok) {
        const { name, ok, leaks } = result.value
        report(`fault caught: ${rawRuleMarker.name}`, !ok && leaks.some((leak) => leak.startsWith('aria-label:') && leak.includes('[[ui:Fixture column]]')), name)
      }
    }
    server.replace(settings, null)
  } finally { await chrome.close(); await server.stop() }
  console.log(`${checks - failures} of ${checks} checks passed`)
  process.exitCode = failures ? 1 : 0
}
if (require.main === module) main().catch((error) => { console.error(error); process.exitCode = 2 })
