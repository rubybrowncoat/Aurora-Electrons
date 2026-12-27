/*
  Regression check of the appearance file import on the Settings page, in a browser.

  bun scripts/check-appearance-late-read.js [--no-mutations] [--only=<text>,<text>]

  The real renderer is served over a copy of the fixture save (scripts/lib/fixtures.js, through scripts/lib/page-server.js) and driven in Chromium, each variant in a context of its own (scripts/lib/browser-observe.js `observe`), so nothing it does to the settings outlasts it. The reading of a chosen file is held back (a file named slow-* is read once the check releases it), and the check waits on the end of each read it started, never on a quiet period. It proves: a read that ends after Settings was left starts no preview on the page that is open and leaves no draft behind; a read that a newer one superseded neither replaces the newer draft nor shows a failure beside it; the inks on the toolbar and snackbar fills, which an imported file can set, are reported as findings, and Apply waits for the confirmation; and a file whose snackbar ink is transparent, whose findings are known without measuring (that ink over a fill is the fill itself, 1:1, and the snackbar's message is the one use drawn in it, on each named fill of COLOUR_FILLS), is reported with exactly those findings and that many named by the summary and the confirmation.

  The hooks locate visible values: the draft name from the file, the preview background, the rejected file name, the ink–fill pairs in the warning and the finding counts in the summary and confirmation. Apply is judged by its effect on the preview and stored settings.

  Faults must fail an assertion on an observed value, not stop the browser from reaching it (scripts/lib/fault-credit.js `caughtBy`). Benign rewrites must leave all checks passing, alone and together. Prints `N of N checks passed`; exit code 1 when a check fails. It needs Playwright's Chromium.
*/
const fs = require('fs')
const path = require('path')
const { loadUtilities } = require('./lib/utilities')
const { patched } = require('./lib/mutant-source')
const { startPageServer } = require('./lib/page-server')
const { observe, failedObservation, report, HarnessError, installScreen, readFigure, rolesRead } = require('./lib/browser-observe')
const { assert, runChecks, judged, caughtBy, unobserved } = require('./lib/fault-credit')
const pageLoading = require('./page-loading')
const { FIXTURE } = require('./lib/fixtures')

const root = path.resolve(__dirname, '..')
const FILES = {
  card: path.join(root, 'src', 'renderer', 'components', 'settings', 'PresetCard.vue'),
  file: path.join(root, 'src', 'renderer', 'components', 'settings', 'AppearanceFile.vue'),
  settings: path.join(root, 'src', 'renderer', 'pages', 'settings.vue'),
  report: path.join(root, 'src', 'renderer', 'utilities', 'appearance-file.js'),
}
const SAVE = { file: FIXTURE.file, game: FIXTURE.gameName, race: FIXTURE.raceName }
const TIMEOUT = 90000
const KEY = 'aurora-electrons:config'
// The id the app gives the draft a file is previewed as: the identity of its card.
const DRAFT = 'custom-draft'
const BASE = 't2d'
const WHITE = '#ffffff'
const TRANSPARENT = 'rgba(0, 0, 0, 0)'

const argument = (name) => (process.argv.find((item) => item.startsWith(`${name}=`)) || '').slice(name.length + 1)
const options = { mutations: !process.argv.includes('--no-mutations') }

let checks = 0
let failures = 0

const check = (name, ok, detail = '') => {
  checks++

  if (!ok) {
    failures++
  }

  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? `  [${detail}]` : ''}`)
}

const appearanceFile = (patch = {}) => ({ format: 'aurora-electrons-appearance', version: 1, name: 'Probe', mode: 'dark', ...patch })
const inksFile = (name, inks) => appearanceFile({ name, base: BASE, roles: { inks } })
const upload = (name, value) => ({ name, mimeType: 'application/json', buffer: Buffer.from(typeof value === 'string' ? value : JSON.stringify(value)) })

// ---------- the page ----------

// Holds the reading of a chosen file back; runs in the page. A file named slow-* is read once the check releases it (`window.__release[name]()`), any other at once; `window.__read[name]` settles when the text of that file is in and the page's handler, which runs on the text without waiting again, has run on it.
const holdReads = () => {
  const text = File.prototype.text

  window.__release = {}
  window.__read = {}
  File.prototype.text = function () {
    const name = this.name
    const read = /^slow/.test(name) ? new Promise((resolve) => { window.__release[name] = () => text.call(this).then(resolve) }) : text.call(this)

    window.__read[name] = read.then(() => new Promise((resolve) => setTimeout(resolve, 0)))

    return read
  }
}

// Read from the rendered page rather than inferring visibility from the component's data.
const readScreen = (key) => {
  const { visible, visibleText, hooked } = window.__screen
  const file = document.querySelector('[data-appearance-file]')
  const warning = file?.querySelector('[data-appearance-findings]')
  const passes = file?.querySelector('[data-appearance-pass]')
  const confirm = document.querySelector('[data-appearance-confirm]')
  const label = confirm && (confirm.labels && confirm.labels.length ? confirm.labels[0] : confirm.querySelector('label'))
  const findingColours = (row) => ['ink', 'fill'].map((role) => {
    const value = row.querySelector(`[data-check-finding="${role}"]`)

    return value ? visibleText(value) : ''
  })

  return {
    colour: getComputedStyle(document.querySelector('.v-application')).backgroundColor,
    config: localStorage.getItem(key),
    grouping: window.$app.$store.getters.config.get('selectedSeparator', 'Tick'),
    cards: [...document.querySelectorAll('[data-preset]')].map((card) => ({ id: card.getAttribute('data-preset'), on: visible(card), names: hooked(card, 'data-preset-name') })),
    failures: file ? hooked(file, 'data-appearance-errors') : [],
    text: file && visible(file) ? visibleText(file) : '',
    findings: warning ? [...warning.querySelectorAll('.appearance-file__list > li')].filter(visible).map(findingColours) : [],
    count: file ? hooked(file, 'data-appearance-count') : [],
    passes: Boolean(passes && visible(passes)),
    confirm: label ? { on: visible(label), text: visibleText(label) } : null,
  }
}

const go = async (page, route, selector) => {
  await page.evaluate((target) => window.$app.$router.push(target, () => {}, () => {}), route)
  await page.waitForFunction(pageLoading.arrived, route, { timeout: TIMEOUT })
  await page.waitForSelector(selector, { state: 'attached', timeout: TIMEOUT })
  await page.evaluate(async () => { await window.$app.$nextTick() })
}

// A file chosen in the setting, once the page's handler has started its read.
const choose = async (page, file) => {
  await page.setInputFiles('[data-appearance-input]', file)
  await page.waitForFunction((name) => name in window.__read, file.name, { timeout: TIMEOUT })
}

// The end of the read of the file `name`: its text is in, the page's handler has run on it, and the page has drawn what it then holds.
const readDone = (page, name) => page.evaluate(async (file) => { await window.__read[file]; await window.$app.$nextTick() }, name)

const release = async (page, name) => {
  await page.evaluate((file) => window.__release[file](), name)
  await readDone(page, name)
}

const screen = (page) => page.evaluate(readScreen, KEY)

// The cases as a player meets them, each read where it ends; resolves to the record of `observe` with the screens read. Every wait is on the operation the check started: a route arrived, a read begun, a read ended, a click done.
const observeCases = (browser, url) => observe(browser, async ({ page, step }) => {
  const seen = {}

  step('opening the app')
  await installScreen(page)
  await page.goto(url, { timeout: TIMEOUT })
  await page.waitForFunction(() => Boolean(window.$app && window.$app.$store), null, { timeout: TIMEOUT })

  const picker = page.locator('.empire-list').first()

  step('picking the game')
  await picker.locator('.empire-list__game').filter({ hasText: SAVE.game }).first().click({ timeout: TIMEOUT })

  if (!(await page.evaluate(() => Boolean(window.$app.$store.getters.RaceID)))) {
    step('picking the race')
    await picker.getByText(SAVE.race, { exact: true }).last().click({ timeout: TIMEOUT })
  }

  await page.waitForFunction(() => Boolean(window.$app.$store.getters.RaceID), null, { timeout: TIMEOUT })
  step('opening Settings')
  await go(page, '/settings', '[data-preset="light"]')
  await page.evaluate(holdReads)
  seen.base = await screen(page)

  step('a read that ends after Settings was left')
  await choose(page, upload('slow-late.json', appearanceFile({ name: 'Late', roles: { surfaces: { background: '#202040' } } })))
  await go(page, '/about', '.v-main')
  await release(page, 'slow-late.json')
  seen.late = await screen(page)
  await go(page, '/settings', '[data-preset="light"]')
  seen.back = await screen(page)

  step('a read that a newer one superseded')
  await choose(page, upload('slow-old.json', appearanceFile({ name: 'Old', roles: { surfaces: { background: '#202040' } } })))
  await choose(page, upload('fast-new.json', appearanceFile({ name: 'New' })))
  await readDone(page, 'fast-new.json')
  seen.newer = await screen(page)
  await release(page, 'slow-old.json')
  seen.superseded = await screen(page)
  await page.click('[data-preset-action="cancel"]', { timeout: TIMEOUT })

  step('a failing read that a newer one superseded')
  await choose(page, upload('slow-bad.json', 'not json'))
  await choose(page, upload('fast-ok.json', appearanceFile({ name: 'Ok' })))
  await readDone(page, 'fast-ok.json')
  await release(page, 'slow-bad.json')
  seen.failed = await screen(page)
  await page.click('[data-preset-action="cancel"]', { timeout: TIMEOUT })

  step('a file whose inks are findings')
  await choose(page, upload('inks.json', inksFile('Inks', { onColor: WHITE, onSnackbar: TRANSPARENT })))
  await readDone(page, 'inks.json')
  seen.inks = await screen(page)
  step('clicking Apply before the confirmation')
  await page.click('[data-preset-action="apply"]', { force: true, timeout: TIMEOUT })
  await page.evaluate(async () => { await window.$app.$nextTick() })
  seen.applied = await screen(page)
  // Cancel drops the draft Apply was to wait on before the next file is chosen. An Apply that did not wait has applied the draft and left none (its card is gone from the screen read after the click), so there is nothing to cancel and inks-apply judges what the click did; while the draft is there, Cancel must work as before.
  if (seen.applied.cards.some((card) => card.id === DRAFT)) {
    await page.click('[data-preset-action="cancel"]', { timeout: TIMEOUT })
  }

  step('a file whose snackbar ink is transparent')
  await choose(page, upload('snackbar.json', inksFile('Snackbar', { onSnackbar: TRANSPARENT })))
  await readDone(page, 'snackbar.json')
  seen.snackbar = await screen(page)

  step('a blocking file, with a second interaction over its preview')
  await choose(page, upload('blocked.json', appearanceFile({ name: 'Blocked', mode: 'light', roles: { surfaces: { background: '#ffffff' }, inks: { body: '#f4f4f4' } } })))
  await readDone(page, 'blocked.json')
  seen.blocked = await page.evaluate(() => {
    const cancel = document.querySelector('[data-preset-action="cancel"]')
    const style = getComputedStyle(cancel)
    return { ink: style.color, fill: style.backgroundColor, visible: window.__screen.visible(cancel), disabled: document.querySelector('[data-preset-action="apply"]').disabled, confirm: !!document.querySelector('[data-appearance-confirm]') }
  })
  await page.keyboard.press('Control+k')
  await page.waitForSelector('.page-palette', { timeout: 10000 })
  await page.keyboard.press('Escape')
  await page.waitForSelector('.page-palette', { state: 'hidden', timeout: 10000 })
  seen.dismissed = await screen(page)
  await page.keyboard.press('Escape')
  await page.evaluate(async () => { await window.$app.$nextTick() })
  seen.cancelled = await screen(page)

  step('a named built-in preview and a previously accepted appearance')
  await page.click('[data-preset="solaris"]')
  seen.named = await page.evaluate(() => [!!document.querySelector('[data-contrast-bar]'), !!document.querySelector('[data-appearance-confirm]'), document.querySelector('[data-preset-action="apply"]').disabled])
  await page.keyboard.press('Escape')
  seen.namedCancelled = await screen(page)
  await choose(page, upload('keep.json', inksFile('Keep', { onSnackbar: TRANSPARENT })))
  await readDone(page, 'keep.json')
  await page.click('[data-appearance-confirm]')
  await page.click('[data-preset-action="apply"]')
  await page.click('[data-preset="light"]')
  await page.click('[data-preset-action="apply"]')
  await page.click('[data-preset="custom"]')
  seen.kept = await page.evaluate(() => [!!document.querySelector('[data-contrast-bar]'), !!document.querySelector('[data-appearance-confirm]'), document.querySelector('[data-preset-action="apply"]').disabled])
  await page.keyboard.press('Escape')
  seen.keptCancelled = await screen(page)

  return seen
})

// ---------- the checks ----------

// A check: `run(ctx)` returns to pass and throws (assert) to fail. Who failed: scripts/lib/fault-credit.js.
const CHECKS = []
const add = (id, name, run) => CHECKS.push({ id, name, run })

// The screens of the variant under judgement, or a failure of the check that names why there are none.
const seenOf = (ctx) => {
  assert.ok(ctx.observation.value !== null && !unobserved(ctx.observation), `the page did not get through: ${ctx.observation.error}`)

  return ctx.observation.value
}

const onScreen = (entries) => entries.filter((entry) => entry.on)

// The names the cards on screen draw (each element of a card on screen that draws its name).
const namesDrawn = (screen) => onScreen(screen.cards).flatMap((card) => onScreen(card.names).map((entry) => entry.text))

// The draft as the screen shows it: one card of the draft on screen, which draws the name `name` (`rolesRead`: exactly one element of the card draws a name on screen, and it reads as the name the file gives).
const expectDraft = (screen, name, label) => {
  const drafts = onScreen(screen.cards).filter((card) => card.id === DRAFT)

  assert.equal(drafts.length, 1, `${label}: the cards of a draft on screen`)

  const problems = rolesRead(`${label}: the draft`, drafts[0].names, { '': name })

  assert.deepEqual(problems, [], `${label}: the name the draft draws: ${JSON.stringify(problems)}`)
}

// No failure of a read is drawn: no alert of one on screen, and the screen does not name the file.
const expectNoFailure = (screen, file, label) => {
  assert.deepEqual(onScreen(screen.failures).map((entry) => entry.text), [], `${label}: a failure is drawn`)
  assert.ok(!screen.text.includes(file), `${label}: the setting names ${file}: "${screen.text}"`)
}

// Normalise the written forms of the colours without exchanging the ink and the fill.
const colourPair = (contrast, colours) => colours.map((value) => {
  const { r, g, b, a } = contrast.parseColor(value)

  return `${r},${g},${b},${a}`
}).join('|')

const drawnPairs = (contrast, findings) => findings.map((colours) => colours.every((value) => /^(?:#[\da-f]{3,8}|rgba?\([^()]+\))$/i.test(value)) ? colourPair(contrast, colours) : null)

const showsCount = (text, grouping, count) => (text.match(/[+−-]?\d+(?:['’, -]\d{3})*(?:\.\d+)?/g) || []).some((figure) => readFigure(figure, grouping) === count)

add('late-preview', 'a read that ends after Settings was left starts no preview on the page that is open: the app is painted as it was', (ctx) => {
  const seen = seenOf(ctx)

  assert.equal(seen.late.colour, seen.base.colour, 'the colour the app is painted in after the late read')
})

add('late-draft', 'and when Settings opens again no draft is there, no card draws the name of the file read late, no failure is drawn and the settings are as they were', (ctx) => {
  const seen = seenOf(ctx)

  assert.deepEqual(onScreen(seen.back.cards).filter((card) => card.id === DRAFT).map((card) => card.id), [], 'a draft card on screen')
  assert.ok(!namesDrawn(seen.back).includes('Late'), `a card draws the name of the file read late: ${JSON.stringify(namesDrawn(seen.back))}`)
  expectNoFailure(seen.back, 'slow-late.json', 'Settings opened again')
  assert.equal(seen.back.config, seen.base.config, 'the settings as stored')
})

add('superseded-draft', 'a read that a newer one superseded does not replace the newer draft: the draft still draws the newer file\'s name and the app is painted as the newer draft paints it', (ctx) => {
  const seen = seenOf(ctx)

  expectDraft(seen.newer, 'New', 'the newer read')
  expectDraft(seen.superseded, 'New', 'after the superseded read')
  assert.equal(seen.superseded.colour, seen.newer.colour, 'the colour the app is painted in after the superseded read')
})

add('superseded-failure', 'a superseded read that would fail shows no failure beside the newer draft', (ctx) => {
  const seen = seenOf(ctx)

  expectNoFailure(seen.failed, 'slow-bad.json', 'after the superseded failing read')
  expectDraft(seen.failed, 'Ok', 'after the superseded failing read')
})

add('inks-findings', 'the white toolbar ink and transparent snackbar ink both produce visible findings on the primary fill, not a pass status', (ctx) => {
  const { inks } = seenOf(ctx)
  const pairs = drawnPairs(ctx.contrast, inks.findings)
  const white = colourPair(ctx.contrast, [WHITE, ctx.fills.primary])
  const transparent = colourPair(ctx.contrast, [TRANSPARENT, ctx.fills.primary])

  // The title, toolbar buttons and icons, and snackbar button all share the white ink.
  assert.equal(pairs.filter((pair) => pair === white).length, 5, 'five visible white ink findings on the primary fill')
  assert.equal(pairs.filter((pair) => pair === transparent).length, 1, 'one visible transparent message ink finding on the primary fill')
  assert.equal(inks.passes, false, 'a pass status is drawn despite the findings')
})

add('inks-apply', 'and Apply waits for the confirmation: a click on it keeps the draft and writes nothing, and the confirmation is drawn naming as many findings as the summary of the setting does, the two inks among them', (ctx) => {
  const seen = seenOf(ctx)

  expectDraft(seen.applied, 'Inks', 'after a click on Apply')
  assert.equal(seen.applied.config, seen.inks.config, 'the settings as stored after a click on Apply')
  assert.ok(seen.inks.confirm && seen.inks.confirm.on, 'no confirmation is drawn')

  const { text } = seen.inks.confirm
  const counted = onScreen(seen.inks.count).map((entry) => readFigure(entry.text, seen.inks.grouping))
  const [expected] = counted

  assert.ok(counted.length === 1 && expected >= 2, 'the visible summary must count at least the two inks')
  assert.ok(showsCount(text, seen.inks.grouping, expected), `the confirmation "${text}" does not show the summary count ${expected}`)
})

// The findings a transparent snackbar ink makes on a base that has none, known without measuring: a transparent ink drawn over a fill is the fill itself, a ratio of exactly 1:1, under every minimum; the snackbar's message is the one use drawn in that ink, and it is drawn on each of the named fills (COLOUR_FILLS), so the findings are the message on each fill, and nothing else.
add('snackbar-count', 'the transparent snackbar ink produces one visible finding on each fill and no others; the summary and confirmation each show that count', (ctx) => {
  const seen = seenOf(ctx)
  const screen = seen.snackbar
  const expected = Object.values(ctx.fills).map((fill) => colourPair(ctx.contrast, [TRANSPARENT, fill])).sort()
  const drawn = drawnPairs(ctx.contrast, screen.findings).sort()

  assert.deepEqual(drawn, expected, 'the visible transparent ink findings and the fills they measure')
  assert.deepEqual(onScreen(screen.count).map((entry) => readFigure(entry.text, screen.grouping)), [expected.length], 'the number of findings the summary names')
  assert.ok(screen.confirm && screen.confirm.on, 'no confirmation is drawn')
  assert.ok(showsCount(screen.confirm.text, screen.grouping, expected.length), `the confirmation "${screen.confirm.text}" does not show ${expected.length}`)
})

add('blocked-escape', 'a low-contrast file cannot be applied, its cancel control stays legible, and Escape dismisses the palette before dropping the preview', (ctx) => {
  const { blocked, dismissed, cancelled, base, snackbar } = seenOf(ctx)
  const { parseColor, ratio } = ctx.contrast
  assert.ok(blocked.visible && blocked.disabled && !blocked.confirm, 'cancel visible and no acknowledgement bypass')
  assert.ok(ratio(parseColor(blocked.ink), parseColor(blocked.fill)) >= 7, 'cancel text contrast on the rendered button')
  expectDraft(dismissed, 'Blocked', 'after closing the palette')
  assert.equal(cancelled.cards.some(({ id }) => id === DRAFT), false, 'second Escape drops the file')
  assert.equal(cancelled.colour, base.colour, 'Escape restores the applied page')
  assert.equal(cancelled.config, snackbar.config, 'Escape writes no settings')
})

add('preset-escape', 'a named preset needs no confirmation, reselecting a kept file requires its own acknowledgement and Escape cancels either preview', (ctx) => {
  const { base, named, namedCancelled, kept, keptCancelled } = seenOf(ctx)
  assert.deepEqual(named, [true, false, false], 'guard, confirmation and disabled Apply on the named preset')
  assert.equal(namedCancelled.colour, base.colour, 'Escape restores the preset underneath')
  assert.deepEqual(kept, [true, true, true], 'guard, confirmation and disabled Apply for the kept file')
  assert.equal(keptCancelled.colour, base.colour, 'Escape restores the light appearance underneath')
})

add('no-page-error', 'no page error and no console error was raised', (ctx) => {
  assert.deepEqual(ctx.observation.unexpected, [], 'the errors the page raised')
})

// ---------- the faults and the rewrites ----------

// Wrap the existing colour bindings in the served template; Vue otherwise merges their output with adjoining text.
const findingColourHooks = (source) => [['foreground', 'ink'], ['surface', 'fill']].reduce((given, [binding, role]) => {
  const value = `{{ group.${binding} }}`

  return patched(FILES.file, given, value, `<span data-check-finding="${role}">${value}</span>`)
}, source)

// [name, file key, from, to, the ids of the checks one of which must fail by a value]. Anchors are code, keys and attributes.
const MUTANTS = [
  ['the card draws the id of the appearance for its name, its hook kept', 'card', '<span class="preset__name" data-preset-name>{{ appearance.name }}</span>', '<span class="preset__name" data-preset-name>{{ appearance.id }}</span>', ['superseded-draft', 'superseded-failure', 'inks-apply']],
  ['the name of a card is drawn with no opacity', 'card', '<span class="preset__name" data-preset-name>', '<span class="preset__name" data-preset-name style="opacity: 0">', ['superseded-draft', 'superseded-failure', 'inks-apply']],
  ['the cards of the presets are drawn with no opacity', 'settings', '<div class="presets"', '<div style="opacity: 0" class="presets"', ['superseded-draft', 'superseded-failure', 'inks-apply']],
  ['a read that is no longer the latest is not ignored', 'settings', 'if (read !== this.appearanceRead) {', 'if (false) {', ['late-preview', 'superseded-draft']],
  ['Apply does not wait for the confirmation', 'settings', '(draft.report.findings.length && !this.acknowledged)', 'false', ['inks-apply']],
  ['the confirmation names one finding more than there are, its hook kept', 'settings', 'this.count(findings)', 'this.count(findings + 1)', ['inks-apply']],
  ['a finding draws its fill instead of its ink', 'file', '<span data-check-finding="ink">{{ group.foreground }}</span>', '<span data-check-finding="ink">{{ group.surface }}</span>', ['inks-findings', 'snackbar-count']],
  ['a finding counted twice in the report', 'report', 'const findings = labelled.filter((row) => !row.pass).map(', 'const findings = labelled.filter((row) => !row.pass).flatMap((row, index) => (index === 0 ? [row, row] : [row])).map(', ['snackbar-count']],
]

// [name, file key, from, to, fails]. Rewrites leave every check passing, alone and together.
const BENIGN = [
  ['the name of a card drawn by v-text', 'card', '<span class="preset__name" data-preset-name>{{ appearance.name }}</span>', '<span class="preset__name" data-preset-name v-text="appearance.name" />', []],
  ['full opacity on the cards of the presets', 'settings', '<div class="presets"', '<div style="opacity: 1" class="presets"', []],
  ['the confirmation copy contains an unrelated number', 'settings', '{{ acknowledgementLabel }}', 'WCAG 2.1: {{ acknowledgementLabel }}', []],
  ['a finding label contains a colour-looking token', 'file', 'data-appearance-finding>{{ group.label }}', 'data-appearance-finding>{{ group.label + \' #fff\' }}', []],
]

const cleanups = []

const finish = async (code) => {
  let failed = 0

  for (const cleanup of cleanups.splice(0).reverse()) {
    try {
      await cleanup()
    } catch (error) {
      failed++
      console.error(`cleanup failed: ${error && error.message ? error.message : error}`)
    }
  }

  process.exit(code || (failed ? 4 : 0))
}

const main = async () => {
  const only = argument('--only').split(',').filter(Boolean)
  const wanted = (name) => only.length === 0 || only.some((text) => name.includes(text))
  const original = Object.fromEntries(Object.entries(FILES).map(([key, file]) => [key, fs.readFileSync(file, 'utf8')]))
  const sources = { ...original, file: findingColourHooks(original.file) }
  const variantOf = (edits) => edits.reduce((given, [key, from, to]) => ({ ...given, [key]: patched(FILES[key], given[key], from, to) }), { ...sources })
  const { appearance, 'appearance-contrast': contrast } = await loadUtilities(['appearance', 'appearance-contrast'], { stubs: { vue: 'export default { observable: (value) => value }' } })
  const base = appearance.resolveAppearance(BASE)
  const card = contrast.parseColor(base.surfaces.card)
  const fills = Object.fromEntries(contrast.COLOUR_FILLS.map(([name, path]) => [name, contrast.hex(contrast.over(contrast.parseColor(contrast.at(base, path)), card))]))

  // Every fault and rewrite, and the rewrites together, apply exactly once and parse before anything runs, whatever runs: an anchor gone stale stops the run at once.
  if (options.mutations) {
    ;[...MUTANTS, ...BENIGN].forEach(([, key, from, to]) => variantOf([[key, from, to]]))
    variantOf(BENIGN.map(([, key, from, to]) => [key, from, to]))
  }

  let server = null
  let chrome = null
  let startFailure = null

  try {
    server = await startPageServer({ save: SAVE.file })
    cleanups.push(() => server.stop())
    chrome = await require('playwright').chromium.launch()
    cleanups.push(() => chrome.close())

    const warmed = await server.warm(chrome, { routes: ['/settings', '/about'] })

    console.log(`INFO  the page server warmed in ${warmed.seconds.toFixed(1)} s, ${warmed.attempts} attempt${warmed.attempts === 1 ? '' : 's'}`)
  } catch (error) {
    startFailure = String(error.message).split('\n')[0]
  }

  const observeVariant = async (given) => {
    if (startFailure) {
      return failedObservation(startFailure)
    }

    const own = Object.keys(FILES).every((key) => given[key] === sources[key])

    Object.entries(FILES).forEach(([key, file]) => server.replace(file, given[key] === original[key] ? null : given[key]))

    try {
      const seen = await observeCases(chrome, server.url)

      report(own ? 'the page' : 'a variant of the page', seen)

      return seen
    } finally {
      Object.values(FILES).forEach((file) => server.replace(file, null))
    }
  }
  // A variant whose page did not get through is judged by nothing: it stops the run, as no check may be credited with it.
  const judge = async (given, what) => {
    const observation = await observeVariant(given)

    if (unobserved(observation)) {
      throw new HarnessError(`the page with ${what} did not get through: ${observation.error}`)
    }

    return judged(await runChecks(CHECKS, { observation, contrast, fills }), what)
  }

  console.log('The appearance file import on the Settings page')

  const baseline = await runChecks(CHECKS, { observation: await observeVariant(sources), contrast, fills })

  baseline.forEach((result) => check(`${result.id}: ${result.name}`, result.ok, result.ok ? '' : `${result.kind}: ${result.detail}`))

  if (options.mutations) {
    console.log('\nPlanted faults')

    for (const [name, key, from, to, caught] of MUTANTS.filter(([name]) => wanted(name))) {
      const failed = await judge(variantOf([[key, from, to]]), `the fault "${name}"`)
      const credited = failed.filter((result) => caught.includes(result.id) && result.kind === 'assertion')

      check(`planted: ${name}: caught by ${failed.map((result) => result.id).join(', ') || 'nothing'}; credited by ${credited.map((result) => `${result.id} (${result.threw ? 'a throw' : 'a value'})`).join(', ') || 'nothing'}`, caughtBy(failed, caught, { name }), credited.map((result) => `${result.id}: ${result.detail.slice(0, 200)}`).join('; ') || `expected an assertion of one of ${caught.join(', ')}`)
    }

    console.log('\nBenign rewrites')

    for (const [name, key, from, to, fails] of BENIGN.filter(([name]) => wanted(name))) {
      const failed = await judge(variantOf([[key, from, to]]), `the rewrite "${name}"`)

      check(`benign: ${name}: no check fails`, failed.length === fails.length && failed.every(({ id }) => fails.includes(id)), failed.map((result) => `${result.id}: ${result.detail}`).join('; '))
    }

    if (wanted('every benign rewrite')) {
      const failed = await judge(variantOf(BENIGN.map(([, key, from, to]) => [key, from, to])), 'every benign rewrite together')

      check('benign: every benign rewrite together: no check fails', failed.length === 0, failed.map((result) => `${result.id}: ${result.detail}`).join('; '))
    }
  }

  console.log(`\n${checks - failures} of ${checks} checks passed`)
  await finish(failures ? 1 : 0)
}

main().catch(async (error) => {
  console.error(error)
  await finish(2)
})
