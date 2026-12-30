/*
  Checks the Combat summary as a browser draws it on the Game Log (src/renderer/components/log/CombatSummary.vue in src/renderer/pages/log.vue): the real page over a copy of the fixture save, with the messages of one fight written into the copy, in the texts the game writes. What the figures add to is checked without a browser by scripts/check-saturation-summary.js.

  bun scripts/check-combat-page.js [--no-mutations]

  - period: the fight is the period the page opens on, with its messages counted;
  - figures: each figure stands under its column with its reading, against sums worked out by hand;
  - rate: point defence has its rate, and the unread messages beside it are in neither figure nor rate;
  - opened: a row opens into its weapons, whose figures add to its own, and into its messages;
  - unread: the unread messages are listed with their text;
  - source: the button of a row lists its messages in Events;
  - edge: a table wider than its panel (src/renderer/components/page/WideTable.vue) shows an edge on each side that hides columns, and is scrolled with the keyboard.
  Prints `N of N checks passed`; any failed check sets exit code 1. It plants no fault.
*/
const fs = require('fs')
const os = require('os')
const path = require('path')
const { Database } = require('bun:sqlite')
const { chromium } = require('playwright')
const { LIMIT, openRoute } = require('./lib/app-page')
const assert = require('./lib/bounded-assert')
const { INTERIM } = require('./lib/fixtures')
const { startPageServer } = require('./lib/page-server')

const root = path.resolve(__dirname, '..')

const defence = (weapon, shots, destroyed) => [331, `CS-01 Fury attacked Salvo ID 7 with ${weapon}.    Range 10,000 km    Chance to Hit 50%    Shots ${shots}   Missiles Destroyed ${destroyed}`]
const UNREAD = ['CS-01 Fury attacked Salvo ID 8 with Gauss Cannon.    Range 10,000 km    Chance to Hit', 'CS-01 Fury attacked Salvo ID 9 with Gauss Cannon.    Range']

// One fight: two weapons of point defence, two unread messages of it, fire at a ship, at a ship it destroyed, and at a colony.
const FIGHT = [
  defence('Gauss Cannon', 60, 9),
  defence('Gauss Cannon', 20, 0),
  defence('10cm Laser', 20, 3),
  ...UNREAD.map((text) => [331, text]),
  [334, 'CS-01 Fury attacked XX Choker 004 with 20cm Railgun.    Range 10,000 km    Chance to Hit 61%    Shots 16    Damage per Hit 1    Armour Hits 5    New Target Speed 8,254 km/s'],
  [334, 'CS-02 Wrath attacked XX Aragon 001 with 20cm Railgun.    Range 0 km    Chance to Hit 122%    Shots 3    Damage per Hit 10    The target was destroyed by 3 hits    New Target Speed 1 km/s'],
  [334, 'CS-01 Fury attacked Kiev II population with 20cm Railgun.    Shots 10    Damage per Hit 1    Estimated Civilian deaths 0.176m    Destroyed Installations: 2'],
]

// The fight at the end of the newest increment of the copy's log.
const plant = (file) => {
  const db = new Database(file)
  const { gameId, raceId } = INTERIM

  try {
    const { id, time, start } = db.query(`select IncrementID as id, GameTime + Length as time, GameTime as start from FCT_Increments where GameID = ${gameId} order by IncrementID desc limit 1`).get()
    const { system } = db.query(`select min(SystemID) as system from FCT_RaceSysSurvey where GameID = ${gameId} and RaceID = ${raceId}`).get()
    const put = db.query('insert into FCT_GameLog (IncrementID, GameID, RaceID, SMOnly, Time, EventType, MessageText, SystemID, Xcor, Ycor, IDType, PopulationID) values (?, ?, ?, 0, ?, ?, ?, ?, 0, 0, 0, 0)')

    // No combat of the save's own near the fight, so the period is the fight alone.
    db.query(`delete from FCT_GameLog where GameID = ${gameId} and RaceID = ${raceId} and EventType in (181, 206) and Time > ${start - 864000}`).run()
    FIGHT.forEach(([type, text]) => put.run(id, gameId, raceId, time, type, text, system))
  } finally {
    db.close()
  }
}

// In the page: the texts of the events its Events list holds.
const EVENTS = () => {
  const find = (vm) => (vm.filteredEvents ? vm : vm.$children.map(find).find(Boolean))

  return find(window.$app.$root).filteredEvents.map(({ MessageText }) => MessageText).sort()
}

// In the page: the sides of the direct fire's table with an edge, and whether the keyboard reaches it.
const EDGES = () => {
  const table = document.querySelector('[data-group="direct"] [data-wide-table]')

  return [[...table.parentElement.querySelectorAll('[data-edge]')].map((edge) => edge.dataset.edge), table.tabIndex === 0]
}

// In the page: a row's figures by column, as drawn: { [column]: [[reading, value]] }, a rate as its value.
const FIGURES = (selector) => {
  const row = document.querySelector(selector)

  return row && Object.fromEntries([...row.querySelectorAll(':scope > [data-column]')].map((cell) => {
    const rate = cell.querySelector('[data-rate]')

    return [cell.dataset.column, rate ? Number(rate.dataset.value) : [...cell.querySelectorAll('[data-reading]')].map((one) => [one.dataset.reading, one.dataset.value === undefined ? null : Number(one.dataset.value)])]
  }))
}

const observe = async (page, seen) => {
  const wait = (selector) => page.waitForSelector(selector, { timeout: LIMIT }).catch(() => null)
  const texts = (selector) => page.$$eval(selector, (nodes) => nodes.map((node) => node.textContent.trim()))

  await wait('[data-combat]:not([data-state="pending"])')
  seen.state = await page.$eval('[data-combat]', (node) => node.dataset.state)
  seen.messages = await texts('[data-combat-messages]')
  seen.defence = await page.evaluate(FIGURES, '[data-combat] tr[data-kind="pd-beam"]')
  seen.fire = await page.evaluate(FIGURES, '[data-combat] tr[data-kind="fire-beam"]')

  // An unread message is listed in full.
  await page.click('[data-unread-toggle]')
  await wait('[data-combat-unread] [data-message]')
  seen.unread = [await page.$eval('[data-combat-unread]', (node) => Number(node.dataset.events)), (await texts('[data-combat-unread] .log-messages__text')).sort()]

  await page.click('tr[data-kind="pd-beam"] [data-combat-toggle]')
  await wait('[data-combat-detail] [data-part]')
  seen.parts = {}

  for (const part of await page.$$eval('[data-combat-detail] [data-part]', (nodes) => nodes.map((node) => node.dataset.part))) {
    seen.parts[part] = await page.evaluate(FIGURES, `[data-combat-detail] [data-part="${part}"]`)
  }

  await page.click('[data-combat-detail] [data-split="messages"]')
  await wait('[data-combat-detail] [data-message]')
  seen.listed = (await texts('[data-combat-detail] .log-messages__text')).sort()

  await page.click('[data-combat-source]')
  await page.waitForFunction(`(${EVENTS})().length === 5`, null, { timeout: 15000 }).catch(() => {})
  seen.events = await page.evaluate(EVENTS)

  // Wide enough, then too narrow for the table, then scrolled by a key and to its end, then wide enough again.
  const edges = async (sides) => {
    await page.waitForFunction(`(${EDGES})()[0].join() === '${sides}'`, null, { timeout: 5000 }).catch(() => {})
    seen.edges.push(await page.evaluate(EDGES))
  }

  seen.edges = []
  await edges('')
  await page.setViewportSize({ width: 800, height: 720 })
  await edges('after')
  await page.focus('[data-group="direct"] [data-wide-table]')
  await page.keyboard.press('ArrowRight')
  await edges('before,after')
  await page.$eval('[data-group="direct"] [data-wide-table]', (node) => { node.scrollLeft = node.scrollWidth })
  await edges('before')
  await page.setViewportSize({ width: 1280, height: 720 })
  await edges('')
}

const checks = [
  ['period: the page opens on the fight, observed whole, with its eight messages', ({ state, messages }) => assert.deepEqual([state, messages], ['observed', ['8']])],
  ['figures: each figure stands in its column with its reading', ({ fire }) => {
    // The shots at the destroyed ship are given, its hits by layer are not; more shots at it may be missing.
    assert.deepEqual([fire.rounds, fire.armour, fire.shields, fire.civilians, fire.installations], [[['at-least', 29]], [['at-least', 5]], [['unknown', null]], [['about', 176000]], [['exact', 2]]])
  }],
  ['rate: point defence has its rate over the messages that could be read', ({ defence: row }) => assert.deepEqual([row.attempts, row.destroyed, row.rate], [[['exact', 100]], [['exact', 12]], 0.12])],
  ['opened: the weapons of the row add to it, and its messages are the three that were read', ({ parts, listed }) => {
    assert.deepEqual(Object.fromEntries(Object.entries(parts).map(([name, row]) => [name, [row.attempts, row.destroyed, row.rate]])), { 'Gauss Cannon': [[['exact', 80]], [['exact', 9]], 0.1125], '10cm Laser': [[['exact', 20]], [['exact', 3]], 0.15] })
    assert.deepEqual(listed, FIGHT.slice(0, 3).map(([, text]) => text).sort())
  }],
  ['unread: the unread messages are counted apart and listed with their text', ({ unread }) => assert.deepEqual(unread, [2, [...UNREAD].sort()])],
  ['source: the Events list holds the five point defence messages of the day', ({ events }) => assert.deepEqual(events, FIGHT.filter(([type]) => type === 331).map(([, text]) => text).sort())],
  ['edge: a table wider than its panel is marked on each side that hides columns, and the keyboard scrolls it', ({ edges }) => assert.deepEqual(edges, [[[], false], [['after'], true], [['before', 'after'], true], [['before'], true], [[], false]])],
]

const main = async () => {
  const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'ae-combat-page-'))
  const save = path.join(folder, 'save.db')
  let server = null
  let browser = null
  let passed = 0
  const seen = {}

  try {
    fs.copyFileSync(path.join(root, INTERIM.file), save)
    plant(save)
    server = await startPageServer({ save })
    browser = await chromium.launch()
    await server.warm(browser, { routes: ['/log'] })

    const context = await browser.newContext({ viewport: { width: 1280, height: 720 } })
    const { page } = await openRoute(context, server.url, { game: INTERIM.gameName, race: INTERIM.raceName, GameID: INTERIM.gameId, RaceID: INTERIM.raceId, route: '/log' })

    await observe(page, seen)
  } catch (error) {
    // The checks below judge what was seen until then.
    process.exitCode = 1
    console.log(`The page could not be read to the end: ${error.message}`)
  } finally {
    if (browser) await browser.close().catch(() => {})
    if (server) await server.stop().catch(() => {})
    fs.rmSync(folder, { recursive: true, force: true })
  }

  checks.forEach(([name, run]) => {
    try {
      run(seen)
      passed++
      console.log(`ok   ${name}`)
    } catch (error) {
      process.exitCode = 1
      console.log(`FAIL ${name}\n${error.message}`)
    }
  })

  console.log(`${passed} of ${checks.length} checks passed`)
}

main().then(() => process.exit(), (error) => {
  console.error(error)
  process.exit(1)
})
