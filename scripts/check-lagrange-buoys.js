/*
  Checks what the Lagrange page and the Galaxy Map draw of buoy coverage, the race's buoys in other races' territory and the Aether Gate monitoring coverage (AE-303-04, AE-303-02), in a browser over copies of the played save of scripts/lib/fixtures.js `PLAYED_D2_1` (game 161, race 909) with a station and research planted. The oracles are SQL written here.

  node scripts/check-lagrange-buoys.js [--no-mutations]

  - lagrange-buoys: the Buoy column of /lagrange names, for each charted jump point, buoy where SQL counts a covering salvo and none where it counts none, never unknown, and the two never share their words;
  - lagrange-risk: the Buoys in other races' territory panel lists the buoys SQL lists, each with its system, the controlling race under the race's own name, the race's own stance toward it and the fire condition as the rule's words, and no verdict, and is not drawn where there are none;
  - lagrange-aether: the Aether Gate monitoring panel gives each known system the class SQL gives, the counts of the classes, the cost of the station and the state of the two techs;
  - map-mark: Show on the Galaxy Map marks the systems SQL says hold a covered charted point, while the race's option for the marker is on; with the option off none is marked and the map says so;
  - map-point: the selected jump point of the side panel says covered, not covered or unknown as SQL does.

  Each planted fault (a copy of the page served in place of it) must fail the checks it names by a value. Prints `N of N checks passed`; a failed check sets exit code 1, a defect of the harness 2.
*/
const fs = require('fs')
const os = require('os')
const path = require('path')
const sqlite3 = require('sqlite3')
const { startPageServer } = require('./lib/page-server')
const { runE2e } = require('./lib/e2e-runner')
const { installScreen } = require('./lib/browser-observe')
const { PLAYED_D2_1 } = require('./lib/fixtures')
const { mutating } = require('./lib/no-mutations')
const { plantedPatch } = require('./lib/mutant-source')
const pageLoading = require('./page-loading')

const root = path.resolve(__dirname, '..')
const SAVE = path.join(root, PLAYED_D2_1.file)
const G = PLAYED_D2_1.gameId
const R = PLAYED_D2_1.raceId
const TIMEOUT = 120000
const SETTLE = 8000
const PAGE = 'src/renderer/pages/lagrange.vue'
const MAP = 'src/renderer/pages/map.vue'

const open = (file, mode = sqlite3.OPEN_READONLY) => new Promise((resolve, reject) => {
  const raw = new sqlite3.Database(file, mode, (error) => (error ? reject(error) : resolve(raw)))
})
const all = (raw, sql) => new Promise((resolve, reject) => raw.all(sql, (error, rows) => (error ? reject(error) : resolve(rows))))
const run = (raw, sql) => new Promise((resolve, reject) => raw.run(sql, (error) => (error ? reject(error) : resolve())))
const close = (raw) => new Promise((resolve) => raw.close(resolve))
const folders = []

const copyWith = async (statements) => {
  const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'ae-lagrange-buoys-'))
  const file = path.join(folder, 'save.db')

  folders.push(folder)
  fs.copyFileSync(SAVE, file)

  const raw = await open(file, sqlite3.OPEN_READWRITE)

  for (const statement of statements) {
    await run(raw, statement)
  }

  await close(raw)

  return file
}

// The station of the race in a colony of system 27445, the first tech researched and the second held by a project, the race's own stance toward the controlling race Friendly, and that race's own view of the race Hostile with the system valued High (which the page must not show).
const PLANTED = [
  `insert into FCT_PopulationInstallations (GameID, PopID, PlanetaryInstallationID, Amount) values (${G}, 52443, 54, 2)`,
  `insert into FCT_RaceTech (GameID, TechID, RaceID, Obsolete) values (${G}, 19, ${R}, 0)`,
  `insert into FCT_ResearchProject (GameID, TechID, RaceID, PopulationID, Facilities, ResSpecID, ResearchPointsRequired, Pause, AssignNew) values (${G}, 20, ${R}, 52443, 1, 1, 20000, 0, 0)`,
  `update FCT_AlienRace set ContactStatus = 2 where GameID = ${G} and ViewRaceID = ${R} and AlienRaceID = 916`,
  `update FCT_AlienRace set ContactStatus = 0 where GameID = ${G} and ViewRaceID = 916 and AlienRaceID = ${R}`,
  `update FCT_RaceSysSurvey set SystemValue = 4 where GameID = ${G} and RaceID = 916 and SystemID in (27762, 27954, 27757)`,
]

const truthOf = async (file) => {
  const raw = await open(file)

  try {
    const points = await all(raw, `select p.WarpPointID as id, p.SystemID as system, (select count(distinct m.MissileSalvoID) from FCT_MissileSalvo m inner join FCT_MissileType t on t.GameID = m.GameID and t.MissileID = m.MissileID where m.GameID = ${G} and m.RaceID = ${R} and t.Speed = 0 and m.SystemID = p.SystemID and abs(m.Xcor - p.Xcor) < 1000 and abs(m.Ycor - p.Ycor) < 1000) as buoys
from FCT_JumpPoint p inner join FCT_RaceJumpPointSurvey s on s.GameID = p.GameID and s.WarpPointID = p.WarpPointID and s.RaceID = ${R}
where p.GameID = ${G} and s.Charted = 1 and p.SystemID in (select SystemID from FCT_RaceSysSurvey where GameID = ${G} and RaceID = ${R})`)
    const risks = await all(raw, `select m.MissileSalvoID as id, m.SystemID as system, r.Name as systemName, c.ControlRaceID as controller, a.AlienRaceName as controlName, a.ContactStatus as stance
from FCT_MissileSalvo m
inner join FCT_MissileType t on t.GameID = m.GameID and t.MissileID = m.MissileID and t.Speed = 0
inner join FCT_RaceSysSurvey c on c.GameID = m.GameID and c.RaceID = m.RaceID and c.SystemID = m.SystemID and c.ControlRaceID > 0 and c.ControlRaceID <> m.RaceID
inner join FCT_RaceSysSurvey r on r.GameID = m.GameID and r.RaceID = m.RaceID and r.SystemID = m.SystemID
left join FCT_AlienRace a on a.GameID = m.GameID and a.ViewRaceID = m.RaceID and a.AlienRaceID = c.ControlRaceID
where m.GameID = ${G} and m.RaceID = ${R} order by m.MissileSalvoID`)
    const systems = await all(raw, `select r.SystemID as id, (select count(*) from FCT_Population p where p.GameID = ${G} and p.RaceID = ${R} and p.SystemID = r.SystemID) as colonies,
      (select coalesce(sum(i.Amount * d.AetherGateMonitoringValue), 0) from FCT_Population p inner join FCT_PopulationInstallations i on i.PopID = p.PopulationID and i.GameID = p.GameID inner join DIM_PlanetaryInstallation d on d.PlanetaryInstallationID = i.PlanetaryInstallationID where p.GameID = ${G} and p.RaceID = ${R} and p.SystemID = r.SystemID and d.AetherGateMonitoringValue > 0) as monitoring
      from FCT_RaceSysSurvey r where r.GameID = ${G} and r.RaceID = ${R}`)
    const [station] = await all(raw, 'select Name, Cost, Corbomite, Uridium from DIM_PlanetaryInstallation where PlanetaryInstallationID = 54')
    const [option] = await all(raw, `select chkJumpPointBuoys as shown from FCT_Race where GameID = ${G} and RaceID = ${R}`)

    return { points, risks, systems: systems.map((row) => ({ ...row, coverage: row.monitoring >= 1 ? 'covered' : row.colonies > 0 ? 'uncovered' : 'no-colony' })), station, shown: option.shown === 1 }
  } finally {
    await close(raw)
  }
}

const arrive = async (page, route) => {
  await page.evaluate((target) => window.$app.$router.push(target, () => {}, () => {}), route)
  await page.waitForFunction(pageLoading.arrived, route, { timeout: TIMEOUT })
  await page.waitForFunction(`!(${pageLoading})()`, null, { timeout: TIMEOUT })
}

const prepare = async (page, base) => {
  await installScreen(page)
  await page.setViewportSize({ width: 1280, height: 720 })
  await page.goto(base, { timeout: TIMEOUT })

  const picker = page.locator('.empire-list').first()

  await picker.locator('.empire-list__game').first().waitFor({ timeout: TIMEOUT })

  const { game, race } = await picker.evaluate((element, { gameId, raceId }) => {
    const games = element.__vue__.games
    const game = games.findIndex((row) => Number(row.GameID) === gameId)

    return { game, race: games[game]?.Races.findIndex((row) => Number(row.RaceID) === raceId) ?? -1 }
  }, { gameId: G, raceId: R })

  if (game < 0 || race < 0) {
    throw new Error('the game and race are not offered')
  }

  await picker.locator('.empire-list__game').nth(game).click({ timeout: TIMEOUT })

  if (!(await page.evaluate((id) => Number(window.$app.$store.getters.RaceID) === id, R))) {
    await picker.locator('.empire-list__races').nth(game).locator('.empire-list__race').nth(race).click({ timeout: TIMEOUT })
  }

  await page.waitForFunction(({ gameId, raceId }) => Number(window.$app.$store.getters.GameID) === gameId && Number(window.$app.$store.getters.RaceID) === raceId, { gameId: G, raceId: R }, { timeout: TIMEOUT })
}

const same = (a, b) => JSON.stringify(a) === JSON.stringify(b)

// What /lagrange draws: the cells of the three panels, read as a player sees them.
const readLagrange = (page) => page.evaluate(() => {
  const view = window.$app.$route.matched[0].instances.default
  const text = (element) => (element ? element.textContent.replace(/\s+/g, ' ').trim() : null)
  const cells = (selector, key) => [...document.querySelectorAll(selector)].map((element) => ({ id: element.getAttribute(key), text: text(element), coverage: element.getAttribute('data-coverage') }))

  return {
    buoys: cells('[data-jump-infrastructure] [data-jump-cell="buoys"]', 'data-jump'),
    risk: ['name', 'system', 'controller', 'stance', 'fire'].map((cell) => [cell, cells(`[data-buoy-risk] [data-risk-cell="${cell}"]`, 'data-risk')]),
    riskPanel: Boolean(document.querySelector('[data-buoy-risk]')),
    riskRows: (view.riskRows || []).map((row) => ({ id: row.MissileSalvoID, stance: row.stance })),
    aether: ['name', 'coverage'].map((cell) => [cell, cells(`[data-aether-table] [data-aether-cell="${cell}"]`, 'data-system')]),
    counts: [...document.querySelectorAll('[data-aether-count]')].map((element) => [element.getAttribute('data-aether-count'), text(element)]),
    cost: text(document.querySelector('[data-aether-cost]')),
    techs: [...document.querySelectorAll('[data-aether-tech]')].map((row) => [row.getAttribute('data-aether-tech'), row.querySelector('[data-aether-state]').getAttribute('data-state')]),
  }
})

const numbers = (text) => (text || '').replace(/(\d)[,'\u2019\u00A0\u202F](?=\d)/g, '$1').match(/\d+(\.\d+)?/g) || []

const lagrangeSpec = (truth) => ({
  key: 'lagrange',
  name: 'the Lagrange page draws the buoy column, the buoys in other races\' territory and the Aether Gate monitoring as SQL says',
  route: '/lagrange',
  run: async ({ page, base, check }) => {
    await prepare(page, base)
    await arrive(page, '/lagrange')
    await page.waitForFunction(() => Boolean(document.querySelector('[data-jump-infrastructure] [data-jump-cell="buoys"]')), null, { timeout: TIMEOUT })
    await page.evaluate(() => { const view = window.$app.$route.matched[0].instances.default; view.infrastructureTable.itemsPerPage = -1; view.aetherTable.itemsPerPage = -1 })
    await page.waitForFunction((count) => document.querySelectorAll('[data-jump-infrastructure] [data-jump-cell="buoys"]').length === count, truth.points.length, { timeout: SETTLE }).catch(() => {})
    await page.waitForFunction(() => Boolean(document.querySelector('[data-aether-table]')), null, { timeout: SETTLE }).catch(() => {})

    const seen = await readLagrange(page)

    if (process.env.CHECK_DEBUG) {
      console.log(JSON.stringify({ cost: seen.cost, counts: seen.counts, aether: seen.aether[1][1].length }))
    }

    const covered = new Set(truth.points.filter((point) => point.buoys > 0).map((point) => String(point.id)))
    const texts = (ids) => [...new Set(seen.buoys.filter((cell) => ids.has(cell.id)).map((cell) => cell.text))]
    const all = new Set(truth.points.map((point) => String(point.id)))
    const none = new Set([...all].filter((id) => !covered.has(id)))
    const yes = texts(covered)
    const no = texts(none)

    check('lagrange-buoys: each charted point is buoy or none as SQL counts, two words that differ, never unknown', seen.buoys.length === truth.points.length && covered.size > 0 && none.size > 0 && yes.length === 1 && no.length === 1 && yes[0] !== no[0] && !/unknown/i.test(`${yes[0]} ${no[0]}`))

    const byId = (cell) => Object.fromEntries(cell.map((entry) => [entry.id, entry.text]))
    const [name, system, controller, stance, fire] = seen.risk.map(([, cells]) => byId(cells))
    const want = Object.fromEntries(truth.risks.map((row) => [row.id, row]))
    const ids = Object.keys(want).map(String).sort()
    const classes = (cells) => [...new Set(Object.values(cells))]

    const stances = Object.fromEntries(Object.entries(stance).map(([id, text]) => [id, text]))

    check('lagrange-risk: the panel lists the buoys SQL lists, each with its system, the controlling race under the race\'s own name, the race\'s own stance toward it and one condition for the fire, never a verdict', seen.riskPanel && same(Object.keys(name).sort(), ids) && ids.every((id) => system[id] === want[id].systemName && controller[id] === want[id].controlName && stances[id] === 'Friendly') && same(seen.riskRows.map((row) => String(row.id)).sort(), ids) && seen.riskRows.every((row) => row.stance === 2) && classes(fire).length === 1 && classes(fire)[0] !== classes(stance)[0])

    const coverage = Object.fromEntries(seen.aether[1][1].map((entry) => [entry.id, entry.coverage]))
    const counts = Object.fromEntries(seen.counts.map(([key, text]) => [key, numbers(text)[0]]))
    const tally = (key) => String(truth.systems.filter((row) => row.coverage === key).length)

    check('lagrange-aether: each known system has the class SQL gives and the classes are counted', truth.systems.every((row) => coverage[String(row.id)] === row.coverage) && Object.keys(coverage).length === truth.systems.length && ['covered', 'uncovered', 'no-colony'].every((key) => counts[key] === tally(key)))
    check('lagrange-aether-station: the station\'s cost is its installation row\'s, in build points and its minerals', same(numbers(seen.cost), [truth.station.Cost, truth.station.Corbomite, truth.station.Uridium].map(String)))
    check('lagrange-aether-techs: the first tech reads researched and the second partial', same(seen.techs, [['detection', 'researched'], ['prevention', 'partial']]))
  },
})

const mapSpec = (truth, label, expectShown) => ({
  key: `map-${label}`,
  name: `the Galaxy Map marks buoyed jump points ${label}`,
  route: '/map',
  run: async ({ page, base, check }) => {
    await prepare(page, base)
    await arrive(page, '/map')
    await page.waitForFunction(() => { const view = window.$app.$route.matched[0].instances.default; return Boolean(view && view.ready && view.graph) }, null, { timeout: TIMEOUT })
    await page.evaluate(() => { window.$app.$route.matched[0].instances.default.marks = ['buoys'] })
    await page.waitForFunction(() => Boolean(window.$app.$route.matched[0].instances.default.buoys), null, { timeout: SETTLE }).catch(() => {})

    const marked = await page.evaluate(() => {
      const view = window.$app.$route.matched[0].instances.default

      return { shown: view.buoys ? view.buoys.shown : null, glyphs: view.systemRows.filter((row) => view.glyphsOf(row).some((glyph) => glyph.name === 'buoys')).map((row) => String(row.id)).sort() }
    })
    const covered = [...new Set(truth.points.filter((point) => point.buoys > 0).map((point) => String(point.system)))].sort()

    check(`map-mark-${label}: ${expectShown ? 'the systems with a covered charted point are marked' : 'no system is marked while the option is off'}`, marked.shown === expectShown && (expectShown ? covered.length > 0 && same(marked.glyphs, covered) : marked.glyphs.length === 0))

    if (!expectShown) {
      return
    }

    const readPoint = async (point) => {
      await arrive(page, `/map?system=${point.system}&point=${point.id}`)
      await page.waitForFunction(() => Boolean(document.querySelector('[data-map-point-name]')), null, { timeout: SETTLE }).catch(() => {})
      await page.waitForFunction(() => Boolean(document.querySelector('[data-map-point-buoy]')), null, { timeout: SETTLE }).catch(() => {})

      return page.evaluate(() => { const element = document.querySelector('[data-map-point-buoy]'); return element ? element.textContent.trim() : null })
    }
    const yes = await readPoint(truth.points.find((point) => point.buoys > 0))
    const no = await readPoint(truth.points.find((point) => point.buoys === 0))

    check('map-point: the selected point says whether a buoy covers it, differently for covered and not', yes !== null && no !== null && yes !== no)
  },
})

const swap = (from, to) => (text) => plantedPatch(PAGE, text, from, to)
const swapMap = (from, to) => (text) => plantedPatch(MAP, text, from, to)

// [name, file, change, the checks that must fail]
/* eslint-disable no-template-curly-in-string */
const FAULTS = [
  ['the buoy column says none for every point', PAGE, swap('(value > 0 ? BUOY_TEXT : NO_BUOY_TEXT)', 'NO_BUOY_TEXT'), ['lagrange-buoys']],
  ['the buoy column says buoy for every point', PAGE, swap('(value > 0 ? BUOY_TEXT : NO_BUOY_TEXT)', 'BUOY_TEXT'), ['lagrange-buoys']],
  ['the risk panel is not drawn', PAGE, swap('v-if="riskRows.length" class="panel" data-buoy-risk', 'v-if="false" class="panel" data-buoy-risk'), ['lagrange-risk']],
  ['the controlling race column draws the system', PAGE, swap('data-risk-cell="controller" :data-risk="item.MissileSalvoID">{{ item.controlName }}', 'data-risk-cell="controller" :data-risk="item.MissileSalvoID">{{ item.systemName }}'), ['lagrange-risk']],
  ['the stance column draws the fire', PAGE, swap('data-risk-cell="stance" :data-risk="item.MissileSalvoID">{{ item.stanceText }}', 'data-risk-cell="stance" :data-risk="item.MissileSalvoID">{{ item.fireText }}'), ['lagrange-risk']],
  ['every system is drawn covered', PAGE, swap(':data-coverage="item.coverage"', ':data-coverage="\'covered\'"'), ['lagrange-aether']],
  ['the station cost leaves out the minerals', PAGE, swap('...station.minerals.map((part) => `${this.count(part.amount)} ${part.mineral}`)', ''), ['lagrange-aether-station']],
  ['every tech is drawn none', PAGE, swap(':data-state="tech.state"', ':data-state="\'none\'"'), ['lagrange-aether-techs']],
  ['the marker ignores the race\'s option', MAP, swapMap('if (!cover || this.buoys.shown !== true) {', 'if (!cover) {'), ['map-mark-off']],
  ['no system is marked', MAP, swapMap("if (marks.has('buoys') && this.buoyedSystems.has(`${row.id}`)) {", 'if (false) {'), ['map-mark-on']],
  ['the point panel says no buoy covers it', MAP, swapMap("value === null ? 'Buoy coverage unknown' : value > 0 ? 'Covered by a buoy' : 'No buoy covers it'", "'No buoy covers it'"), ['map-point']],
]

const main = async () => {
  const onFile = await copyWith(PLANTED)
  const offFile = await copyWith([...PLANTED, `update FCT_Race set chkJumpPointBuoys = 0 where GameID = ${G} and RaceID = ${R}`])
  const truth = await truthOf(onFile)
  const offTruth = await truthOf(offFile)
  const server = await startPageServer({ save: onFile, root })
  const chrome = await require('playwright').chromium.launch()
  let checks = 0
  let failures = 0
  const report = (name, ok, detail = '') => {
    checks += 1
    failures += ok ? 0 : 1
    console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? `: ${detail}` : ''}`)
  }
  const play = async (spec) => {
    const found = []
    const [result] = await runE2e([{ ...spec, run: (context) => spec.run({ ...context, check: (name, ok) => found.push({ key: name.split(':')[0], name, ok }) }) }], { server, chrome, workers: 1, limit: 300000 })

    return { found, result }
  }
  const specs = (shownTruth) => [lagrangeSpec(shownTruth), mapSpec(shownTruth, 'on', true)]

  try {
    await server.warm(chrome, { routes: ['/lagrange', '/map'] })

    for (const spec of specs(truth)) {
      const head = await play(spec)

      head.found.forEach(({ name, ok }) => report(name, ok))

      if (!head.result.ok) {
        report(spec.name, false, head.result.detail)
      }
    }

    await server.useSave(offFile)

    const off = await play(mapSpec(offTruth, 'off', false))

    off.found.forEach(({ name, ok }) => report(name, ok))

    if (!off.result.ok) {
      report('map-off', false, off.result.detail)
    }

    if (mutating()) {
      for (const [label, file, change, fails] of FAULTS) {
        const offFault = fails.includes('map-mark-off')
        const spec = offFault ? mapSpec(offTruth, 'off', false) : fails.some((key) => key.startsWith('map-')) ? mapSpec(truth, 'on', true) : lagrangeSpec(truth)

        await server.useSave(offFault ? offFile : onFile)
        server.replace(file, change(fs.readFileSync(path.join(root, file), 'utf8')))

        const planted = await play(spec)
        // A check the run never reached, because the page did not draw what the next step needs, has failed.
        const failed = new Set([...planted.found.filter(({ ok }) => !ok).map(({ key }) => key), ...fails.filter((key) => !planted.found.some((entry) => entry.key === key))])
        const missed = fails.filter((key) => !failed.has(key))

        report(`fault caught: ${label}`, missed.length === 0, missed.length ? `not failed: ${missed.join(', ')}` : '')
        server.replace(file, null)
      }
    }
  } finally {
    await chrome.close()
    await server.stop()
    folders.forEach((folder) => fs.rmSync(folder, { recursive: true, force: true }))
  }

  console.log(`${checks - failures} of ${checks} checks passed`)
  process.exitCode = failures ? 1 : 0
}

main().catch((error) => {
  console.error(error)
  process.exitCode = 2
})
