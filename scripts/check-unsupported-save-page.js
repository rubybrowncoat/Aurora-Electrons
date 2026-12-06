/*
  Checks what a player sees when the save now open is not an Aurora 3.3 save (src/renderer/components/page/UnsupportedSave.vue, shown by src/renderer/layouts/default.vue on the report routes and by src/renderer/pages/index.vue on the Empires page): the app is served by scripts/lib/page-server.js over copies of a save, opened in Chromium, and what is on screen is read back.

  Run: bun scripts/check-unsupported-save-page.js [--no-mutations] [--detail] [--resume] [--only=<text>[|<text>...]] [--variants=<key>[,<key>...]]

  The decision (utilities/capabilities.js `lineResult`, the store's `refused` getter) is checked by scripts/check-capabilities.js; this script proves that it reaches the screen. It reads visible text through scripts/lib/browser-observe.js (`installScreen`), using synthetic values in the refusal dictionary to decode the visible bindings independently of the app's wording. SQL written here classifies two copies: a stock save from before 3.0 and a migrated 3.1 fixture.
  - on the refused copy the Empires page draws the notice for the reason SQL gives, with the version of the package, the line the app reads, the latest release of the line that reads such saves (its text and its link) and every column the copy lacks, each once, and no list of empires; the Save panel stays on screen and can be used;
  - on the refused copy a report route (Finances, which the line's saves support) draws the same notice in place of the page, none of the page's panels; Settings and About draw their panels and no notice; the status line shows the same refusal; the button that checks the save again asks the database for its schema again, and the notice is there afterwards;
  - on the accepted copy the Empires page lists the games of the save and the Save panel is there, and a report route draws its panels and no notice, and the status line says nothing of a refusal;
  - the page raises no error on any of them.
  Every planted fault is served in place of the files of the app and the app is read again: each must fail the checks it names (a notice that is not displayed, one shown on a save that is not refused, the empire list left beside the notice, the Save panel hidden under it, the status line saying nothing of the refusal, a button that does nothing, the notice drawn on Settings and About as well). The equivalent event and condition rewrites must pass every check and draw the same compatibility state.

  Prints `N of N checks passed`; any failed check sets exit code 1, a defect of the harness 2. It needs Playwright's Chromium (`bunx playwright install chromium` once). The heads and every fault and rewrite (`fault:N`, `benign:N`) run through scripts/lib/suite-runner.js, on one page server for each worker, and the run adds the control of the warm page server: a fault, then the head, which must pass every check.
*/
const fs = require('fs')
const os = require('os')
const path = require('path')
const { parse } = require('acorn')
const sqlite3 = require('sqlite3')
const { runSuite } = require('./lib/suite-runner')
const { observe, validate, failedObservation, failureLine, describe, HarnessError, installScreen, pairedBy, settled } = require('./lib/browser-observe')
const { caughtAll, notCaught, unobserved } = require('./lib/fault-credit')
const { mutating, refusePlanting } = require('./lib/no-mutations')
const { loadUtilities } = require('./lib/utilities')
const pageLoading = require('./page-loading')
const { FIXTURE } = require('./lib/fixtures')

const root = path.resolve(__dirname, '..')
// One save from before the supported line, and an admitted fixture missing a marker that Finances does not read.
const SAVE_271 = 'saves/AuroraDB_271_skoormit_saved.db'
const SAVE_310 = FIXTURE.file
// The game and race each copy lists: the save from before 3.0's own, and the 3.1 fixture's, whose race is the one the picker settles.
const NAMES = { refused: { game: 'EggSample', race: 'Khanate of Inarcs' }, accepted: { game: FIXTURE.gameName, race: 'Galactic Shogunate' } }
const TIMEOUT = 120000
const RELEASE = '2.7.11'
const COMPONENT = 'src/renderer/components/page/UnsupportedSave.vue'
const LAYOUT = 'src/renderer/layouts/default.vue'
const INDEX = 'src/renderer/pages/index.vue'
const STATUS = 'src/renderer/components/navigation/SaveStatus.vue'
const STORE = 'src/renderer/store/capabilities.js'
const CAPABILITIES = 'src/renderer/utilities/capabilities.js'
const FILES = [COMPONENT, LAYOUT, INDEX, STATUS, STORE]
// The seven columns Aurora 3.0 added over the releases before it, written here (the oracle of the copy that is refused).
const LINE_COLUMNS = [
  'FCT_Game.LostColonies',
  'FCT_Game.GenerateNonOxygenRaces',
  'FCT_Game.NoShieldTechnology',
  'FCT_Game.OrbitalMovementInSubPulse',
  'FCT_Ship.ShipSeniorCO',
  'FCT_Race.NoResearchProjects',
  'FCT_Population.AlienArtifacts',
]
// Copies served in order: the older save as it is, then the fixture without one line marker.
const SCENES = [
  { key: 'refused', what: 'the save from before 3.0', source: SAVE_271, statements: [] },
  { key: 'accepted', what: 'the save with six line markers', source: SAVE_310, statements: ['alter table FCT_Population rename column AlienArtifacts to OmittedMarker', `update FCT_Race set ShippingLineTax = 0.25, NPR = 0 where GameID = ${FIXTURE.gameId} and RaceID = ${FIXTURE.raceId}`] },
]
const DETAIL = process.argv.includes('--detail')

const short = (value) => {
  const text = JSON.stringify(value)

  return text === undefined ? 'undefined' : text.length > 300 ? `${text.slice(0, 300)}…` : text
}

// ---------- what each copy holds, in SQL written here ----------

const all = (raw, sql, params = []) => new Promise((resolve, reject) => raw.all(sql, params, (error, rows) => (error ? reject(error) : resolve(rows))))

// A copy of `source` in a folder of its own, with `statements` run on it.
const saveCopy = async (prefix, source, statements) => {
  const folder = fs.mkdtempSync(path.join(os.tmpdir(), prefix))
  const file = path.join(folder, 'save.db')

  fs.copyFileSync(path.join(root, source), file)

  const raw = await new Promise((resolve, reject) => {
    const database = new sqlite3.Database(file, (error) => (error ? reject(error) : resolve(database)))
  })

  try {
    for (const statement of statements) {
      await new Promise((resolve, reject) => raw.run(statement, (error) => (error ? reject(error) : resolve())))
    }
  } finally {
    await new Promise((resolve) => raw.close(resolve))
  }

  return { folder, file }
}

// Read the save's line markers and, on the older fixture, the selection to use when testing a route left open.
const truthOf = async (file, names) => {
  const raw = await new Promise((resolve, reject) => {
    const database = new sqlite3.Database(file, sqlite3.OPEN_READONLY, (error) => (error ? reject(error) : resolve(database)))
  })

  try {
    const hasGame = (await all(raw, "select name from sqlite_master where type = 'table' and name = 'FCT_Game'")).length === 1
    const absent = []

    for (const field of LINE_COLUMNS) {
      const [table, column] = field.split('.')
      const rows = await all(raw, `select name from pragma_table_xinfo('${table}')`)

      if (!rows.some((row) => row.name.toLowerCase() === column.toLowerCase())) {
        absent.push(field)
      }
    }

    const games = hasGame ? await all(raw, 'select GameID as id, GameName as name from FCT_Game') : []

    const reason = !hasGame ? 'not-aurora' : absent.length === LINE_COLUMNS.length ? 'pre-3.0' : null
    const [row] = reason === 'pre-3.0' ? await all(raw, 'select FCT_Game.GameID, GameTime, StartYear, FCT_Race.RaceID, NPR, SpecialNPRID from FCT_Game join FCT_Race on FCT_Race.GameID = FCT_Game.GameID where GameName = ? and RaceTitle = ?', [names.game, names.race]) : []
    const selection = row ? { game: { GameID: row.GameID, GameTime: row.GameTime, StartYear: row.StartYear, CivilianShippingLinesActive: null }, race: { RaceID: row.RaceID, NPR: Boolean(row.NPR), SpecialNPRID: row.SpecialNPRID } } : null

    const [tariff] = reason === null ? await all(raw, 'select ShippingLineTax as tax, NPR as npr from FCT_Race where GameID = ? and RaceID = ?', [FIXTURE.gameId, FIXTURE.raceId]) : []

    return { hasGame, absent, reason, games, selection, tariff }
  } finally {
    raw.close()
  }
}

// ---------- the app in a browser ----------

// What the screen shows; runs in the page, through the shared readers of scripts/lib/browser-observe.js (`installScreen`). Only hooks the templates carry, each with the text its element draws and whether it is on screen (`hooked`).
const readScreen = () => {
  const { visible, visibleText, hooked } = window.__screen
  const button = (selector) => {
    const element = document.querySelector(selector)

    return element ? { visible: visible(element), disabled: element.matches(':disabled') } : { visible: false, disabled: true }
  }
  const release = document.querySelector('[data-unsupported-release]')
  const payout = (selector) => {
    const element = document.querySelector(selector)

    return element && visible(element) ? { value: Number(visibleText(element)), estimated: Boolean(element.parentElement.querySelector('.provenance-mark--estimated')) } : null
  }

  return {
    path: window.$app.$route.path,
    card: hooked(document.body, 'data-unsupported-save'),
    reason: hooked(document.body, 'data-unsupported-reason'),
    version: hooked(document.body, 'data-unsupported-version'),
    line: hooked(document.body, 'data-unsupported-line'),
    release: release ? { on: visible(release), text: visibleText(release), href: release.getAttribute('href') } : null,
    columns: hooked(document.body, 'data-unsupported-column'),
    retry: button('[data-unsupported-retry]'),
    savePanel: button('[data-save-choose]'),
    gamePicker: Boolean(document.querySelector('.game-picker')),
    fare: payout('[data-civilian-fare]'),
    receipt: payout('[data-civilian-receipt]'),
    games: [...document.querySelectorAll('.game-picker .empire-list__game')].map((element) => {
      const key = element.parentElement.__vue__?._vnode?.children?.find((node) => node.elm === element)?.key

      return { id: typeof key === 'string' && key.startsWith('game-') ? Number(key.slice(5)) : null, on: visible(element), text: visibleText(element) }
    }),
    status: hooked(document.body, 'data-save-status'),
    panels: [...document.querySelectorAll('.panel')].filter((element) => visible(element)).length,
  }
}

// Observe the line check and whether the app goes on to read empire data.
const track = (page) => {
  const state = { schemaReads: 0, empireReads: 0 }
  const isDatabaseCall = (request) => request.url().includes('/__aurora-db/') && !new URL(request.url()).pathname.endsWith('/stat')

  page.on('request', (request) => {
    if (isDatabaseCall(request)) {
      const body = request.postData() || ''

      if (body.includes('pragma_table_xinfo')) state.schemaReads++
      if (body.includes('VIR_Capital.PopName')) state.empireReads++
    }
  })

  return state
}

// A report page is still working when it is mounted and has an async read or a progress bar. A refused save has no mounted report page because the layout shows the notice in its place.
const MOUNTED_LOADING = () => {
  const match = window.$app.$route.matched[0]
  const page = match && match.instances.default

  if (!page) {
    return false
  }

  const updating = Object.values(page.$asyncComputed || {}).some((state) => state.updating)
  const working = [...document.querySelectorAll('.v-main .v-progress-linear')].some((bar) => bar.offsetParent && bar.querySelector('.v-progress-linear__indeterminate--active'))

  return updating || working
}

const settledPage = (page) => settled(page, { limit: TIMEOUT, loading: MOUNTED_LOADING })

const keysIn = (text, labels, field) => Object.keys(labels).filter((key) => text.includes(labels[key][field]))

const noticeReason = ({ role, text }, labels) => {
  const keys = keysIn(text, labels, 'notice')

  return keys.length === 1 && keys[0] === role ? role : null
}

const versionsIn = (text) => text.match(/(?<!\d|\d\.)\d+\.(?:x|\d+\.(?:\d+|x)(?:-[a-z0-9]+(?:\.[a-z0-9]+)*)?)(?!\d|\.\d)/gi) || []
const normalizeVersion = (entry, expected) => ({ ...entry, text: versionsIn(entry.text).includes(expected) ? expected : entry.text })

// Read visible bindings through the synthetic values, independently of the surrounding copy and changing read age.
const read = async (page, t) => {
  const screen = await page.evaluate(readScreen)

  return {
    ...screen,
    card: screen.card.map((entry) => ({ on: entry.on })),
    reason: screen.reason.filter((entry) => entry.on).map((entry) => noticeReason(entry, t.labels)),
    version: screen.version.map((entry) => normalizeVersion(entry, t.version)),
    line: screen.line.map((entry) => normalizeVersion(entry, t.line)),
    release: screen.release && normalizeVersion(screen.release, RELEASE),
    status: screen.status.filter((entry) => entry.on).flatMap((entry) => keysIn(entry.text, t.labels, 'status')),
  }
}

// The route opened by the app's own router, until it is there and either its page is mounted or the layout has drawn the notice in its place.
const visit = async (page, target, t, step) => {
  step(`opening ${target}`)
  await page.evaluate((to) => window.$app.$router.push(to, () => {}, () => {}), target)
  await page.waitForFunction((to) => window.$app.$route.path === to, target, { timeout: TIMEOUT })
  await page.waitForFunction(`(${pageLoading.arrived})(${JSON.stringify(target)}) || document.querySelector('[data-unsupported-save]') !== null`, null, { timeout: TIMEOUT })
  await settledPage(page)

  return read(page, t)
}

// Resolves once `test` holds, or after `ms` either way.
const until = async (test, ms) => {
  const started = Date.now()

  while (!test() && Date.now() - started < ms) {
    await new Promise((resolve) => setTimeout(resolve, 100))
  }
}

// One copy of the save opened in a browser and read: the Empires page as it opens, then the Logistics page once a race is picked; on the refused copy the button that checks the save again, and Settings and About.
const observeScene = (browser, url, scene, t) => observe(browser, async ({ page, step }) => {
  const state = track(page)
  step('opening the app')
  await page.goto(url, { timeout: TIMEOUT })
  await installScreen(page)
  step('waiting for the check of the save')
  await page.waitForFunction(() => Boolean(window.$app && window.$app.$store && window.$app.$store.getters.database) && window.$app.$store.getters['capabilities/line'] !== null, null, { timeout: TIMEOUT })
  if (scene.truth.reason === null) {
    await page.waitForFunction(() => window.$app.$store.state.empires.games.length > 0, null, { timeout: TIMEOUT })
  }

  await settledPage(page)

  const seen = { home: await read(page, t) }

  let pick

  if (scene.truth.reason === null) {
    pick = await page.evaluate(({ game, race }) => {
      const found = window.$app.$store.state.empires.games.find((entry) => entry.GameName === game)
      const index = found?.Races.findIndex((entry) => entry.RaceTitle === race)

      return index >= 0 ? { game: found.GameID, race: found.Races[index].RaceID, index } : null
    }, scene.names)

    if (!pick) {
      throw new HarnessError('the accepted fixture did not list the named game and race')
    }

    const picker = page.locator('.game-picker .empire-list').first()
    const game = seen.home.games.filter((entry) => entry.on).findIndex((entry) => entry.id === pick.game)

    if (game < 0) {
      throw new HarnessError(`the picker did not draw game ${pick.game}`)
    }

    step('picking the game')
    await picker.locator('.empire-list__game:visible').nth(game).click({ timeout: TIMEOUT })

    if (!(await page.evaluate(() => Boolean(window.$app.$store.getters.RaceID)))) {
      step('picking the race')
      await picker.locator('.empire-list__races').nth(game).locator('.empire-list__race').nth(pick.index).click({ timeout: TIMEOUT })
    }
  } else {
    // Stand in for a selection left open when the file changed. The older data is not read by the app.
    const selection = scene.truth.selection

    if (!selection) {
      throw new HarnessError('the older fixture has no game and race for the retained selection')
    }

    step('restoring the selection of a report already open')
    await page.evaluate((value) => window.$app.$store.dispatch('changeGame', value), selection)
    pick = { game: selection.game.GameID, race: selection.race.RaceID }
  }

  step('waiting for the save of the race')
  // The recorder holds off while the save is refused, so no campaign is settled and no settings prefix is made for the race: a refused save is waited for by the race alone.
  await page.waitForFunction(({ game, race }) => window.$app.$store.getters.GameID === game && window.$app.$store.getters.RaceID === race && (Boolean(window.$app.$store.getters.racePrefix) || window.$app.$store.getters['capabilities/refused']), pick, { timeout: TIMEOUT })
  await settledPage(page)
  seen.page = await visit(page, '/finances', t, step)

  if (scene.truth.reason === null) {
    if (seen.page.fare !== null) {
      step('entering the trade good fare inputs')
      const panel = page.locator('[data-section="finances.payouts"]')

      await panel.locator('[aria-haspopup="listbox"]').click({ timeout: 10000 })
      await page.getByRole('option', { name: 'Trade good', exact: true }).click({ timeout: 10000 })

      await panel.locator('input[aria-label="Units carried"]').fill('10', { timeout: TIMEOUT })
      await panel.locator('input[aria-label="One-way loaded distance in billion km"]').fill('20', { timeout: TIMEOUT })
      await settledPage(page)
      seen.page = await read(page, t)
    }

    return { ...seen, empireReads: state.empireReads, schemaReads: state.schemaReads }
  }

  // The button is pressed where the screen shows it: a notice that is not drawn has no button to press.
  const before = state.schemaReads

  if (seen.page.retry.visible && !seen.page.retry.disabled) {
    step('asking for the save to be checked again')
    await page.locator('[data-unsupported-retry]').click({ timeout: 30000 })
    await until(() => state.schemaReads > before, 15000)
    await page.waitForFunction(() => window.$app.$store.getters['capabilities/status'] !== 'checking', null, { timeout: TIMEOUT })
    await settledPage(page)
  }

  seen.retry = { asked: state.schemaReads > before, screen: await read(page, t) }
  seen.settings = await visit(page, '/settings', t, step)
  seen.about = await visit(page, '/about', t, step)

  return { ...seen, empireReads: state.empireReads }
})

// The records of the copies joined into one whose value holds the screens of all of them; the first that did not get through is returned as it is.
const joined = (records) => {
  records.forEach(([name, seen]) => validate(seen, `the ${name}`))

  const broken = records.find(([, seen]) => unobserved(seen))

  if (broken) {
    return broken[1]
  }

  return { value: Object.fromEntries(records.map(([name, seen]) => [name, seen.value])), error: null, phase: 'finished', scene: null, errors: records.flatMap(([, seen]) => seen.errors), console: records.flatMap(([, seen]) => seen.console), failed: records.flatMap(([, seen]) => seen.failed), unexpected: records.flatMap(([, seen]) => seen.unexpected) }
}

// ---------- the checks of one observation ----------

const verdict = (ok, evidence) => (ok ? true : short(evidence))
const shown = (entries) => entries.filter((entry) => entry.on)
const same = (found, wanted) => JSON.stringify(found) === JSON.stringify(wanted)

// Compare the drawn notice, reason, version, line, release link and missing columns with the independent expectations.
const noticeProblems = (screen, scene, t) => {
  const problems = []
  const cards = shown(screen.card).length
  const reasons = screen.reason
  const columns = pairedBy('the columns listed', shown(screen.columns), scene.absent, (entry) => scene.absent.find((column) => entry.text.includes(t.words[column])), (column) => column)
  const release = screen.release

  if (cards !== 1) {
    problems.push(['the notice', `${cards} on screen`])
  }

  if (!same(reasons, [scene.reason])) {
    problems.push(['the reason', reasons, scene.reason])
  }

  if (!shown(screen.version).some((entry) => entry.text === t.version)) {
    problems.push(['the version', shown(screen.version).map((entry) => entry.text), t.version])
  }

  if (!shown(screen.line).some((entry) => entry.text === t.line)) {
    problems.push(['the line', shown(screen.line).map((entry) => entry.text), t.line])
  }

  if (!release || !release.on || release.text !== RELEASE || release.href !== t.releaseUrl) {
    problems.push(['the release', release])
  }

  return [...problems, ...columns.problems]
}

// What a screen draws of a copy that is not refused: no notice, no refusal in the status line, and (`home`) the games of the save with the Save panel, or (`page`) the panels of the page.
const acceptedProblems = (o, scene) => {
  const problems = []

  for (const [name, screen] of [['the Empires page', o.home], ['the page', o.page]]) {
    if (shown(screen.card).length) {
      problems.push([name, 'a notice is on screen'])
    }

    if (screen.status.length) {
      problems.push([name, 'the status line says the save is refused', screen.status])
    }
  }

  const games = pairedBy('the games listed', shown(o.home.games), scene.games, (entry) => entry.id, (game) => game.id)

  problems.push(...games.problems, ...games.pairs.filter(([game, entry]) => !entry.text.includes(game.name)).map(([game, entry]) => ['the game name', game.id, entry.text, game.name]))

  if (!o.home.savePanel.visible || o.home.savePanel.disabled) {
    problems.push(['the Save panel', o.home.savePanel])
  }

  if (o.page.panels === 0) {
    problems.push(['the page', 'no panel is on screen'])
  }

  return problems
}

const CHECKS = [
  ['refused-notice', 'the Empires page of the save from before 3.0 (none of the seven columns of the line) draws one notice for the reason SQL gives, with the version, the line, the release and each missing column', (o, t) => verdict(noticeProblems(o.refused.home, t.scenes.refused, t).length === 0, noticeProblems(o.refused.home, t.scenes.refused, t))],
  ['refused-no-list', 'the refused copy offers no picker and never reads empire data, unlike the accepted copy', (o) => verdict(!o.refused.home.gamePicker && o.refused.empireReads === 0 && o.accepted.empireReads > 0, { picker: o.refused.home.gamePicker, refusedReads: o.refused.empireReads, acceptedReads: o.accepted.empireReads })],
  ['refused-save-panel', 'the Save panel stays on screen under the notice and can be used', (o) => verdict(o.refused.home.savePanel.visible && !o.refused.home.savePanel.disabled, o.refused.home.savePanel)],
  ['refused-page', 'a report route of that copy draws the same notice in place of its panels', (o, t) => verdict(noticeProblems(o.refused.page, t.scenes.refused, t).length === 0 && o.refused.page.path === '/finances' && o.refused.page.panels === 0, { problems: noticeProblems(o.refused.page, t.scenes.refused, t), path: o.refused.page.path, panels: o.refused.page.panels })],
  ['open-pages', 'Settings and About draw their panels and no notice', (o) => verdict(['settings', 'about'].every((name) => shown(o.refused[name].card).length === 0 && o.refused[name].panels > 0 && o.refused[name].path === `/${name}`), ['settings', 'about'].map((name) => ({ name, path: o.refused[name].path, cards: shown(o.refused[name].card).length, panels: o.refused[name].panels })))],
  ['refused-status', 'the status line shows the refusal for the reason SQL gives', (o, t) => verdict(same(o.refused.home.status, [t.scenes.refused.reason]) && same(o.refused.page.status, [t.scenes.refused.reason]), [o.refused.home.status, o.refused.page.status])],
  ['refused-retry', 'the button that checks the save again asks the database for the schema again and the notice is there afterwards', (o, t) => verdict(o.refused.retry.asked && noticeProblems(o.refused.retry.screen, t.scenes.refused, t).length === 0, { asked: o.refused.retry.asked, problems: noticeProblems(o.refused.retry.screen, t.scenes.refused, t) })],
  ['accepted-home', 'the partial-signature save lists its games with the Save panel and no notice', (o, t) => verdict(acceptedProblems(o.accepted, t.scenes.accepted).filter(([name]) => name !== 'the page').length === 0, acceptedProblems(o.accepted, t.scenes.accepted))],
  ['accepted-page', 'a report route of the partial-signature save draws its panels, no notice and no refusal in the status line', (o, t) => verdict(acceptedProblems(o.accepted, t.scenes.accepted).length === 0, acceptedProblems(o.accepted, t.scenes.accepted))],
  ['stated-fare', '10 trade goods carried 20 billion km at 0.375 yield a fare of 75 and, after 25% tax, a receipt of 56.25, both estimated, with no second schema read', (o) => verdict(o.accepted.page.fare?.value === 75 && o.accepted.page.fare.estimated && o.accepted.page.receipt?.value === 56.25 && o.accepted.page.receipt.estimated && o.accepted.schemaReads === 1, { fare: o.accepted.page.fare, receipt: o.accepted.page.receipt, schemaReads: o.accepted.schemaReads })],
  ['no-errors', 'the app raises no error on any copy', (o) => verdict(o.unexpected.length === 0, o.unexpected.slice(0, 3))],
]

// The results of the checks over the record of an observation: { id, name, result, kind }. A check fails by an assertion of its own, its verdict on what the screen showed (`kind` is 'assertion'); only such a failure credits a fault. A record with no screen to judge fails every check in the baseline (`kind` is 'unobserved', which credits nothing), and `strict` (a fault, a rewrite) stops the run as a defect of the harness.
const resultsOf = (seen, truth, { ids = null, strict = true, label = 'the observation', list = CHECKS } = {}) => {
  validate(seen, label)

  const chosen = list.filter(([id]) => !ids || ids.includes(id))

  if (unobserved(seen)) {
    if (strict) {
      throw new HarnessError(`${label} did not get through: ${failureLine(seen)}`)
    }

    return chosen.map(([id, name]) => ({ id, name, result: failureLine(seen), kind: 'unobserved' }))
  }

  const o = { ...seen.value, unexpected: seen.unexpected }

  return chosen.map(([id, name, test]) => {
    let result = null

    try {
      result = test(o, truth)
    } catch (error) {
      throw new HarnessError(`the check ${id} threw on ${label}: ${error && error.message ? error.message : error}`)
    }

    return { id, name, result, kind: result === true ? null : 'assertion' }
  })
}

// ---------- the variants of the app ----------

const swap = (from, to) => (text) => {
  if (text.split(from).length !== 2) {
    throw new Error(`The variant must apply exactly once to the file: ${from}`)
  }

  return text.replace(from, () => to)
}

// The body of the one element carrying the hook runs to its matching closing tag, so elements of the same name nested inside it stay in its scope.
const swapInHook = (hook, from, to) => (text) => {
  const opens = [...text.matchAll(new RegExp(`<([\\w-]+)(?=[\\s/>])[^<>]*\\s${hook}(?=[\\s=/>])[^<>]*>`, 'g'))]

  if (opens.length !== 1) {
    throw new Error(`The variant must find exactly one element with ${hook}: found ${opens.length}`)
  }

  const [{ 0: open, 1: name, index }] = opens
  const start = index + open.length
  const tags = new RegExp(`<(\\/?)${name}(?=[\\s/>])[^<>]*?(\\/?)>`, 'g')
  let depth = 1
  let end = -1

  tags.lastIndex = start
  for (let tag = tags.exec(text); tag && end < 0; tag = tags.exec(text)) {
    if (!tag[2]) {
      depth += tag[1] ? -1 : 1
      if (depth === 0) {
        end = tag.index
      }
    }
  }

  if (end < 0) {
    throw new Error(`The variant must find the closing tag of the element with ${hook}`)
  }

  return text.slice(0, start) + swap(from, to)(text.slice(start, end)) + text.slice(end)
}

const VERSION_BINDING = ['data-unsupported-version', '{{ version }}']
const LINE_BINDING = ['data-unsupported-line', '{{ readSaves }}']
const RELEASE_BINDING = ['data-unsupported-release', '{{ releaseVersion }}']

const REFUSAL_ANYWAY = swap('return this.line ? REFUSALS[this.line.reason] : undefined', 'return this.line ? (REFUSALS[this.line.reason] || REFUSALS[\'pre-3.0\']) : undefined')

const FAULTS = [
  { name: 'the notice is not displayed', changes: [[COMPONENT, swap('<v-card v-if="refusal" class="unsupported-save"', '<v-card v-if="refusal" v-show="false" class="unsupported-save"')]], fails: ['refused-notice', 'refused-page', 'refused-retry'] },
  { name: 'the notice is shown on a report route of a save that is not refused', changes: [[LAYOUT, swap('return this.refused && needsRace(this.$route.path)', 'return needsRace(this.$route.path)')], [COMPONENT, REFUSAL_ANYWAY]], fails: ['accepted-page'] },
  { name: 'the empire list is drawn beside the notice', changes: [[INDEX, swap('<v-card v-else class="game-picker"', '<v-card class="game-picker"')]], fails: ['refused-no-list'] },
  { name: 'the Save panel is not drawn on a refused save', changes: [[INDEX, swap('<save-panel />', '<save-panel v-if="!refused" />')]], fails: ['refused-save-panel'] },
  { name: 'the status line says nothing of the refusal', changes: [[STATUS, swap('capabilityText () {\n      if (this.refusal) {', 'capabilityText () {\n      if (false) {')]], fails: ['refused-status'] },
  { name: 'the button that checks the save again does nothing', changes: [[COMPONENT, swap('@click="retry"', '@click="() => {}"')]], fails: ['refused-retry'] },
  { name: 'the notice is drawn on every route, Settings and About as well', changes: [[LAYOUT, swap('return this.refused && needsRace(this.$route.path)', 'return this.refused && this.$route.path !== \'/\'')]], fails: ['open-pages'] },
  { name: 'the notice shows another refusal while its reason key is correct', changes: [[COMPONENT, swap('return this.line ? REFUSALS[this.line.reason] : undefined', "return this.line ? REFUSALS['not-aurora'] : undefined")]], fails: ['refused-notice', 'refused-page', 'refused-retry'] },
  { name: 'the status line shows another refusal', changes: [[STATUS, swap('return this.refusal.status', "return REFUSALS['not-aurora'].status")]], fails: ['refused-status'] },
  { name: 'the link has the correct release tag in a different repository', changes: [[COMPONENT, swap('releaseUrl: `' + '$' + '{RELEASES_URL}/v' + '$' + '{RELEASE_VERSION}`', 'releaseUrl: `https://github.com/example/unrelated/releases/tag/v' + '$' + '{RELEASE_VERSION}`')]], fails: ['refused-notice', 'refused-page', 'refused-retry'] },
  { name: 'the notice renders the wrong package version', changes: [[COMPONENT, swapInHook(...VERSION_BINDING, '{{ "89.1.0" }}')]], fails: ['refused-notice', 'refused-page', 'refused-retry'] },
  { name: 'the notice renders the wrong supported save line', changes: [[COMPONENT, swapInHook(...LINE_BINDING, '{{ "89.2.x" }}')]], fails: ['refused-notice', 'refused-page', 'refused-retry'] },
  { name: 'the notice renders the wrong release tag on the correct link', changes: [[COMPONENT, swapInHook(...RELEASE_BINDING, '{{ "89.3.0" }}')]], fails: ['refused-notice', 'refused-page', 'refused-retry'] },
]

const BENIGN = [
  { name: 'the button listening by the longhand of the event', changes: [[COMPONENT, swap('@click="retry"', 'v-on:click="retry"')]] },
  { name: 'the layout\'s condition in parentheses', changes: [[LAYOUT, swap('<unsupported-save v-if="refusedHere" />', '<unsupported-save v-if="(refusedHere)" />')]] },
  { name: 'the Empires page\'s condition in parentheses', changes: [[INDEX, swap('<unsupported-save v-if="refused" />', '<unsupported-save v-if="(refused)" />')]] },
  { name: 'the report held back by the condition written the other way round', changes: [[LAYOUT, swap('return this.refused ? null : this.reportOf(this.$route.path)', 'return !this.refused ? this.reportOf(this.$route.path) : null')]] },
  { name: 'a decorative prefix on the version, line and release tag', changes: [[COMPONENT, (text) => [VERSION_BINDING, LINE_BINDING, RELEASE_BINDING].reduce((source, [hook, binding]) => swapInHook(hook, binding, `v${binding}`)(source), text)]] },
  { name: 'a nested element of the same name inside the version and line hooks', changes: [[COMPONENT, (text) => [VERSION_BINDING, LINE_BINDING].reduce((source, [hook, binding]) => swapInHook(hook, binding, `<span>v</span>${binding}`)(source), text)]] },
]

// ---------- the run ----------

const mapRefusals = (refusals, labels) => Object.freeze(Object.fromEntries(Object.entries(refusals).map(([reason, refusal]) => [
  reason,
  Object.freeze(Object.fromEntries(Object.entries(refusal).map(([field, value]) => [field, labels[reason]?.[field] ?? value]))),
])))

// Wrap the export's initializer without replacing the capability logic or manufacturing missing keys or fields.
const withRefusalLabels = (source, labels) => {
  const { body } = parse(source, { ecmaVersion: 'latest', sourceType: 'module' })
  const declarations = body.flatMap((node) => node.type === 'ExportNamedDeclaration' ? node.declaration?.declarations || [] : []).filter((node) => node.id.name === 'REFUSALS')

  if (declarations.length !== 1 || !declarations[0].init) {
    throw new HarnessError('expected one REFUSALS export with an initializer')
  }

  const { start, end } = declarations[0].init

  return `${source.slice(0, start)}(${mapRefusals})(${source.slice(start, end)}, ${JSON.stringify(labels)})${source.slice(end)}`
}

let ENV = null
const cleanups = []

// What a worker sets up before its first variant: save copies with independent SQL truth, source inputs, and a warmed page server and Chromium.
const setUp = async () => {
  const { startPageServer } = require('./lib/page-server')
  const { capabilities } = await loadUtilities(['capabilities'])
  const scenes = {}

  for (const scene of SCENES) {
    const copy = await saveCopy(`ae-unsupported-${scene.key}-`, scene.source, scene.statements)

    cleanups.push(async () => fs.rmSync(copy.folder, { recursive: true, force: true }))
    scenes[scene.key] = { ...scene, names: NAMES[scene.key], file: copy.file, truth: await truthOf(copy.file, NAMES[scene.key]) }
  }

  const labels = Object.fromEntries(Object.keys(capabilities.REFUSALS).map((reason, index) => [reason, { notice: `[[ae-notice-${index}]]`, status: `[[ae-status-${index}]]` }]))
  const metadata = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'))
  const releaseUrl = `${metadata.homepage.replace(/\/$/, '')}/releases/tag/v${RELEASE}`
  const truth = {
    scenes: Object.fromEntries(Object.entries(scenes).map(([key, scene]) => [key, scene.truth])),
    labels,
    version: metadata.version,
    releaseUrl,
    line: capabilities.READ_SAVES,
    words: Object.fromEntries(LINE_COLUMNS.map((column, index) => [column, `[[ae-column-${index}]]`])),
  }
  const refusalSource = withRefusalLabels(fs.readFileSync(path.join(root, CAPABILITIES), 'utf8'), labels)
  const env = { scenes, truth, refusalSource, originals: Object.fromEntries(FILES.map((file) => [file, fs.readFileSync(path.join(root, file), 'utf8')])), baseline: null }

  env.server = await startPageServer({ save: scenes.accepted.file })
  cleanups.push(() => env.server.stop())
  env.chrome = await require('playwright').chromium.launch()
  cleanups.push(() => env.chrome.close())

  const warmed = await env.server.warm(env.chrome, { routes: ['/', '/finances', '/settings', '/about'] })

  console.log(`INFO  the page server warmed in ${warmed.seconds.toFixed(1)} s, ${warmed.attempts} attempt${warmed.attempts === 1 ? '' : 's'}`)

  return env
}

// An observation that did not get through is told whole where it is met, in the output of its variant: the step, the message with Playwright's call log, and what the page showed then. Its checks say it in one line.
const told = (label, seen) => {
  if (seen.error !== null) {
    console.error(describe(label, seen))
  }

  return seen
}

// Serve the synthetic dictionary to both real consumers, with any variant's additional changes scoped to this observation.
const view = async (changes) => {
  if (changes.length) {
    refusePlanting('an unsupported-save source override')
  }

  const component = changes.find(([file]) => file === COMPONENT)?.[1](ENV.originals[COMPONENT]) ?? ENV.originals[COMPONENT]
  const columnLabels = swap("import { fieldWords } from '../../utilities/provenance'", `const fieldWords = (field) => (${JSON.stringify(ENV.truth.words)})[field] ?? field`)
  const overrides = [[CAPABILITIES, ENV.refusalSource], [COMPONENT, columnLabels(component)], ...changes.filter(([file]) => file !== COMPONENT).map(([file, change]) => [file, change(ENV.originals[file])])]

  try {
    for (const [file, source] of overrides) {
      ENV.server.replace(file, source)
    }

    const records = []

    for (const scene of Object.values(ENV.scenes)) {
      await ENV.server.useSave(scene.file)
      records.push([scene.key, told(`${scene.what}${changes.length ? ' with a variant of the app' : ''}`, await observeScene(ENV.chrome, ENV.server.url, scene, ENV.truth))])
    }

    return joined(records)
  } finally {
    for (const [file] of overrides) {
      ENV.server.replace(file, null)
    }
  }
}

let checks = 0
let failures = 0

const report = (name, result, detail = '') => {
  const ok = result === true

  checks++

  if (!ok) {
    failures++
  }

  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${ok ? (detail ? `  [${detail}]` : '') : `\n         ${typeof result === 'string' ? result : 'false'}`}`)
}

// A fault's results reported as caught or not, with what each check named for it said under `--detail`.
const reportFault = (fault, results) => {
  report(`fault caught: ${fault.name}`, caughtAll(results, { name: fault.name }) ? true : notCaught(results), `fails ${fault.fails.join(', ')}`)

  if (DETAIL) {
    results.forEach(({ id, result }) => console.log(`         ${id}: ${result === true ? 'holds' : result}`))
  }
}

// Controls of the harness, with no browser but a stand-in of one for the record of `observe`: each shows that the judgement of a record is what the rule says it is.
const controls = async (truth) => {
  const whole = (value, unexpected = []) => ({ value, error: unexpected.length ? `the page raised ${unexpected.length} unexpected error${unexpected.length === 1 ? '' : 's'}, the first: ${unexpected[0]}` : null, phase: 'finished', errors: [], console: [], failed: [], unexpected })
  const stopped = (call) => {
    try {
      call()
    } catch (error) {
      return error
    }

    return null
  }
  const broken = failedObservation('the page did not open')
  const baselineOfBroken = resultsOf(broken, truth, { strict: false, ids: ['refused-notice'] })
  const throwing = [['boom', 'a check that throws', () => { throw new Error('the check broke') }]]
  const closeFailed = { ...whole({}), error: 'the context did not close: planted' }
  const raised = resultsOf(whole({}, ['console error: the render threw']), truth, { ids: ['no-errors'] })

  report('control: an observation that did not get through fails the checks of the baseline, naming where it stopped, and stops the run when a fault or a rewrite is judged', baselineOfBroken.length === 1 && baselineOfBroken[0].result !== true && stopped(() => resultsOf(broken, truth, { ids: ['refused-notice'] })) instanceof HarnessError ? true : short(baselineOfBroken))
  report('control: a check that throws stops the run as a defect of the harness, and one that returns passes', stopped(() => resultsOf(whole({}), truth, { list: throwing })) instanceof HarnessError && resultsOf(whole({}), truth, { list: [['fine', 'a check that holds', () => true]] })[0].result === true ? true : 'a throwing check was judged as a failed check, or a passing one failed')
  report('control: a record that is not whole stops the run as a defect of the harness', stopped(() => resultsOf({ value: {} }, truth)) instanceof HarnessError ? true : 'a record of another shape was judged')
  report('control: an error the page raised that no check named fails no-errors by an assertion, and a page that raised none passes it', raised[0].result !== true && raised[0].kind === 'assertion' && resultsOf(whole({}), truth, { ids: ['no-errors'] })[0].result === true ? true : 'the verdict of no-errors does not follow the errors of the record')
  report('control: a check that fails by its own verdict credits a fault named for it, and neither a check that holds nor a check of a page that was never observed credits one', caughtAll(resultsOf(whole({}), truth, { list: [['fails', 'a check that fails', () => 'what was seen']] })) && !caughtAll(resultsOf(whole({}), truth, { list: [['holds', 'a check that holds', () => true]] })) && !caughtAll(baselineOfBroken) && !caughtAll([]) ? true : 'the credit of a fault does not follow the kind of the result')
  report('control: a context that did not close, where the screen was kept, fails the checks of the baseline as an observation that did not get through and stops the run when a fault or a rewrite is judged', (() => {
    const results = resultsOf(closeFailed, truth, { strict: false, ids: ['refused-notice'] })

    return results.length === 1 && results[0].kind === 'unobserved' && !caughtAll(results) && stopped(() => resultsOf(closeFailed, truth, { ids: ['no-errors'] })) instanceof HarnessError
  })() ? true : 'a record whose context did not close was judged')
  const { labels } = truth
  const correct = labels['pre-3.0'].notice
  const other = labels['not-aurora'].notice

  report('control: a visible refusal binding and its reason key must agree', noticeReason({ role: 'pre-3.0', text: `[${correct}]` }, labels) === 'pre-3.0' && noticeReason({ role: 'not-aurora', text: correct }, labels) === null && noticeReason({ role: 'pre-3.0', text: other }, labels) === null && noticeReason({ role: 'pre-3.0', text: '' }, labels) === null ? true : 'the message and key did not read back as they should')
}

// The head: the controls of the harness, then the app as it is, read afresh on the worker's server every time the head runs (the control of the warm page server runs it after a fault), and the controls of the oracle that the two copies are what the checks take them for.
const checkHead = async () => {
  const { truth } = ENV

  await controls(truth)

  const baseline = await view([])

  resultsOf(baseline, truth, { strict: false, label: 'the app' }).forEach(({ name, result }) => report(name, result))
  report('control: the older copy has FCT_Game and lacks every line marker; the admitted copy lacks AlienArtifacts alone', truth.scenes.refused.hasGame && truth.scenes.refused.reason === 'pre-3.0' && truth.scenes.refused.absent.length === LINE_COLUMNS.length && truth.scenes.accepted.reason === null && same(truth.scenes.accepted.absent, ['FCT_Population.AlienArtifacts']) && truth.scenes.accepted.games.some(({ name }) => name === NAMES.accepted.game) ? true : short(truth.scenes))
  report('control: the tariff example is a player race with a stored tax of 25%', same(truth.scenes.accepted.tariff, { tax: 0.25, npr: 0 }) ? true : short(truth.scenes.accepted.tariff))
}

const checkFault = async (fault) => {
  refusePlanting(fault.name)
  reportFault(fault, resultsOf(await view(fault.changes), ENV.truth, { ids: fault.fails, label: `the app with the fault "${fault.name}"` }))
}

// A rewrite must pass every check and draw the same checked values as the app, read by the setup of its worker before the first variant (`baseline`), whichever that is, so that a rewrite reads only its own change.
const checkBenign = async (variant) => {
  if (unobserved(ENV.baseline)) {
    throw new HarnessError(`the app as it is was not observed, so the rewrite has no screen to be set against: ${failureLine(ENV.baseline)}`)
  }

  const seen = await view(variant.changes)
  const wrong = resultsOf(seen, ENV.truth, { label: `the app rewritten as "${variant.name}"` }).filter(({ result }) => result !== true).map(({ id }) => id)
  const alike = JSON.stringify(seen.value) === JSON.stringify(ENV.baseline.value)

  report(`variant passes: ${variant.name}`, wrong.length === 0 && alike ? true : wrong.length ? `fails ${wrong.join(', ')}` : 'the screen it draws is not the app\'s')
}

// The deadlines, in seconds: two copies are opened for each variant, the refused one through five pages; the setup copies the save twice and starts and warms the page server, the one cold start of Vite being the longest wait.
const DEADLINES = { head: 600, view: 600, setup: 900 + 180 }
// The planted fault the control runs before the head: one the head's reading of the app catches.
const CONTROL_FAULT = 'the notice is not displayed'

const variantsOf = (mutating) => [
  { key: 'head', name: 'the head: the app on two copies of a save, and the controls of the harness', head: true, heading: 'The refusal of a save of another Aurora line in a browser (scripts/lib/page-server.js over copies of a save)', pool: 'suite', deadline: DEADLINES.head, run: checkHead },
  ...(mutating ? FAULTS.map((fault, index) => ({ key: `fault:${index}`, name: `fault caught: ${fault.name}`, heading: '\nplanted faults', pool: 'suite', deadline: DEADLINES.view, run: () => checkFault(fault) })) : []),
  ...(mutating ? BENIGN.map((variant, index) => ({ key: `benign:${index}`, name: `variant passes: ${variant.name}`, heading: '\nvariants that say the same thing', pool: 'suite', deadline: DEADLINES.view, baseline: true, run: () => checkBenign(variant) })) : []),
]

const main = async () => {
  const doMutations = mutating()
  const totals = await runSuite({
    script: __filename,
    inputs: [SAVE_271, SAVE_310],
    variants: variantsOf(doMutations),
    counts: () => ({ checks, failures }),
    prepare: async (queue) => {
      ENV = await setUp()

      if (queue.some((variant) => variant.baseline)) {
        ENV.baseline = await view([])
      }
    },
    afterEach: async () => {
      if (ENV && ENV.server) {
        await ENV.server.reset()
      }
    },
    close: async () => {
      const problems = []

      for (const cleanup of cleanups.splice(0).reverse()) {
        await cleanup().catch((error) => problems.push(String(error && error.message ? error.message : error).split('\n')[0]))
      }

      if (problems.length) {
        throw new Error(`cleanups failed: ${problems.join(' | ')}`)
      }
    },
    control: doMutations ? { fault: `fault:${FAULTS.findIndex((fault) => fault.name === CONTROL_FAULT)}`, head: 'head', heading: '\nthe control of the warm page server' } : null,
    setup: DEADLINES.setup,
  })

  console.log(`\n${totals.checks - totals.failures} of ${totals.checks} checks passed`)
  process.exit(totals.harness.length ? 2 : totals.failures ? 1 : 0)
}

main().catch((error) => {
  console.error(error)
  process.exit(2)
})
