/*
  Checks the Deployment Planner page (src/renderer/pages/deployment.vue) in a browser over copies of the played save in which no body moves, and once over the save as it is: a fleet on a route and for a duration, a tug, a fleet that runs dry on the way, a class with and without stated clocks, links that are applied and refused, a saved deployment, stops that are added, moved, stated, saved and unknown, an unknown clock and a change of race.

  Run: bun scripts/check-deployment-page.js

  The oracle is SQL on the save and the arithmetic here, never the app's modules:
  - Sol Defence (624416) goes from its stored position through the jump point 75270 to 76420 and on to Epsilon Eridani III (colony 52577), so one way is two straight lines. At a share c of the 4,000 km/s of its ships it takes that length / (4,000 c) seconds.
  - A ship burns engine power x litres per EP-hour x cruise speed / its own top speed an hour, and nothing under tow or once the first ship of the fleet is dry.
  - The clock ends at the seconds since the last overhaul with the mission added, in years of 365 days, and the deployment at those since shore leave in months of 30 days.
  - A ship of the class Czech Republic (76214) fresh from the yard has the stored FuelCapacity and MaintSupplies of the class.
  - The tug Belgium 001 gives its whole engine power, 9,200 EP, to its own 1,999.99 HS and the 2,163.61 HS it tows: 2,209.6 km/s, cut to 2,209. It then burns 9,200 x its litres per EP-hour every hour.
  - With that jump point three times as far from the star, the way from Earth and back is longer than the full tanks of Czech Republic last.
  - The fleet leaves from Earth (colony 52443), so a refill there on the way back comes after two ways, fills every tank from the stock of the colony, and the next way burns the same as the first.
  - A stay of a stated length moves every later arrival by just that length.
  - The game keeps MaintenanceState 2 for a ship under overhaul, whose clock does not run in a way that can be told.

  - Bodies move in the save as it is, so there the distance flown is another one, and the straight lines above are the distance on the saved positions.

  A drawn figure is compared with the oracle's at the decimals it is drawn with. Prints `N of N deployment page checks passed`; a failed check sets exit code 1.
*/
const fs = require('fs')
const os = require('os')
const path = require('path')
const { Database } = require('bun:sqlite')
const { chromium } = require('playwright')
const assert = require('./lib/bounded-assert')
const { PLAYED } = require('./lib/fixtures')
const { startPageServer } = require('./lib/page-server')
const { openRoute, closePage } = require('./lib/app-page')
const { observe } = require('./lib/browser-observe')
const { errorsTold } = require('./lib/page-errors')

const DAY = 86400
const YEAR_DAYS = 365
const MONTH_DAYS = 30
const LIMIT = 30000
const FLEET = 624416
const TUG = 624418
const TOWED = 274899
const TUG_SPEED = 2209
// How many times further from the star the first jump point is in the save where full tanks do not last.
const FURTHER = 3
// The type of a Training naval command.
const TRAINING = 5
const CLASS = 76214
const OTHER_CLASS = 76212
const DRY = 274857
const EARTH = 52443
const SOL = 27445
const JUPITER = 2471842
const EPSILON = 52577
const LUNA = 52548
const TANKER = 624566
// Longer than the tanker takes at the rate of the race.
const LONG_STAY = 60
// A deployment limit the crews of the fleet reach on the first way, as a share of the months planned.
const EARLY_LIMIT = 0.05
// The days stated for a stop without an order.
const STAY = 3
const POINTS = [75270, 76420]
const OTHER_RACE = 910
const OPEN = { game: PLAYED.gameName, race: 'United Earth Federation', GameID: PLAYED.gameId, RaceID: PLAYED.raceId }

const saved = new Database(path.resolve(__dirname, '..', PLAYED.file), { readonly: true })
const { GameTime } = saved.query('select GameTime from FCT_Game where GameID = ?').get(PLAYED.gameId)
const shipsOf = (id) => saved.query('select s.ShipID as id, s.ShipName as name, s.Fuel as fuel, s.CurrentMaintSupplies as supplies, s.LastOverhaul as overhaul, s.LastShoreLeave as leave, c.FuelCapacity as capacity, c.PlannedDeployment as planned, c.EnginePower * c.FuelEfficiency / c.MaxSpeed as litres, c.MaxSpeed as speed from FCT_Ship s join FCT_ShipClass c on c.ShipClassID = s.ShipClassID where s.FleetID = ?').all(id)
const classRow = (id) => saved.query('select FuelCapacity as fuel, MaintSupplies as supplies, MaxSpeed as speed, PlannedDeployment as planned, EnginePower * FuelEfficiency / MaxSpeed as litres from FCT_ShipClass where ShipClassID = ?').get(id)
const spot = (sql, id) => saved.query(sql).get(id)
const apart = (a, b) => Math.hypot(a.x - b.x, a.y - b.y)
const [near, far] = POINTS.map((id) => spot('select Xcor as x, Ycor as y from FCT_JumpPoint where WarpPointID = ?', id))
const bodyOf = (id) => spot('select b.Xcor as x, b.Ycor as y from FCT_Population p join FCT_SystemBody b on b.SystemBodyID = p.SystemBodyID where p.PopulationID = ?', id)
const legOut = apart(far, bodyOf(EPSILON))
const oneWay = apart(spot('select Xcor as x, Ycor as y from FCT_Fleet where FleetID = ?', FLEET), near) + legOut
const daysFromEarth = (speed) => (apart(bodyOf(EARTH), near) + legOut) / speed / DAY
const tugDays = (apart(spot('select Xcor as x, Ycor as y from FCT_Fleet where FleetID = ?', TUG), near) + legOut) / TUG_SPEED / DAY
const daysOneWay = (speed) => oneWay / speed / DAY
const burnADay = (ship, speed) => ship.litres * speed * 24
const sum = (list, read) => list.reduce((total, item) => total + read(item), 0)

const fleet = shipsOf(FLEET)
const SPEED = 4000

let checks = 0
let passed = 0
const check = async (name, test) => {
  checks++
  try {
    await test()
    passed++
    console.log(`PASS  ${name}`)
  } catch (error) {
    console.error(`FAIL  ${name}: ${error.message}`)
    process.exitCode = 1
  }
}

// The numbers of a drawn text, each with the decimals it is drawn with.
const numbersOf = (text) => (text.replace(/(\d)'(?=\d{3})/g, '$1').match(/-?\d+(?:\.\d+)?/g) || []).map((digits) => ({ value: Number(digits), decimals: (digits.split('.')[1] || '').length }))
const sameFigure = ({ value, decimals }, expected) => Math.abs(value - expected) <= 0.5 / 10 ** decimals + 1e-6 * Math.max(1, Math.abs(expected))
const draws = (text, expected, what) => {
  const [figure] = numbersOf(text)

  assert.ok(figure && sameFigure(figure, expected), `${what}: drawn ${JSON.stringify(text)}, expected ${expected}`)
}

const textOf = (page, selector) => page.locator(selector).first().innerText({ timeout: LIMIT })
const cellOf = (page, row, cell) => textOf(page, `${row} [data-cell="${cell}"]`)
const rate = saved.query('select MaxRefuellingRate as rate from FCT_Race where RaceID = ?').get(PLAYED.raceId).rate
const awayDays = (row) => (GameTime - row.leave) / DAY
const ship = (id) => `tr[data-ship="${id}"]`
const status = (page, key) => page.locator(`tr[data-check="${key}"]`).getAttribute('data-status', { timeout: LIMIT })
const view = (page, read) => page.evaluate(`(${read})(window.$app.$route.matched[0].instances.default)`)
const holds = (page, read, argument = null) => page.waitForFunction(`((planner) => Boolean(planner && planner.work && (${read})(planner, ${JSON.stringify(argument)})))(window.$app.$route.matched[0].instances.default)`, null, { timeout: LIMIT })
const goTo = (page, route) => page.evaluate((target) => window.$app.$router.push(target, () => {}, () => {}), route)
const act = (page, name) => page.locator(`[data-mission-action="${name}"]`).click({ timeout: LIMIT })
const field = (page, name) => page.locator(`[${name}] input, input[${name}]`).first()
const pickPlan = async (page, name) => {
  await page.locator('[data-kind="plan"]').click()
  await page.locator('.mission-controls__subject .v-select__slot').click({ timeout: LIMIT })
  await page.locator('.menuable__content__active .v-list-item', { hasText: name }).first().click({ timeout: LIMIT })
}
// Makes the reads of the page whose SQL holds `text` fail, until it is called with null.
const PLANTED = 'planted failure'
const failing = (page, text) => page.evaluate(([wanted, message]) => {
  const { database } = window.$app.$route.matched[0].instances.default

  window.__failing = wanted
  if (database.__query) return
  database.__query = database.query
  database.query = function (sql, ...rest) {
    return window.__failing && sql.includes(window.__failing) ? Promise.reject(new Error(message)) : this.__query(sql, ...rest)
  }
}, [text, PLANTED])
const PICKER = '.menuable__content__active .place-picker'
const pickerInput = (page) => page.locator(`${PICKER} input`)
const pickerRow = (page, name) => page.locator(`${PICKER}__row`, { has: page.locator('.place-picker__name', { hasText: new RegExp(`^${name}$`) }) }).first()
const pickerList = (page) => pickerInput(page).getAttribute('aria-controls')
// Waits until a list of the picker, the open one's or that of `id`, follows its field: it is busy from a letter typed until it is filtered and every place it has to show is read, and a row aimed at before that is another one or gone by the click.
const listed = async (page, id = null) => page.waitForFunction((list) => document.getElementById(list)?.getAttribute('aria-busy') === 'false', id || (await pickerList(page)), { timeout: LIMIT })
// Selects a place in the picker that has just been opened.
const pickListed = async (page, name) => {
  await pickerInput(page).fill(name)
  await listed(page)
  await pickerRow(page, name).click({ timeout: LIMIT })
}
// Types `text` into the open picker and presses `key` before the list is filtered, in one task of the page, so that no load on the machine comes between the two. Gives whether the list was busy when the key was pressed.
const typeAndPress = (page, text, key) => pickerInput(page).evaluate(async (input, given) => {
  input.value = given.text
  input.dispatchEvent(new Event('input', { bubbles: true }))
  await window.$app.$nextTick()
  const busy = document.getElementById(input.getAttribute('aria-controls')).getAttribute('aria-busy') === 'true'

  if (given.key) input.dispatchEvent(new KeyboardEvent('keydown', { key: given.key, keyCode: { Enter: 13, ArrowDown: 40, Tab: 9 }[given.key], bubbles: true, cancelable: true }))

  return busy
}, { text, key })
// Adds a stop at a colony with the button that is shown, the quiet one or that of the section.
const addStop = async (page, name) => {
  await page.locator('[data-stop-action="add"]').first().click({ timeout: LIMIT })
  await pickListed(page, name)
}
const stopAct = (page, index, action) => page.locator(`[data-stop="${index}"] [data-stop-action="${action}"]`).click({ timeout: LIMIT })
// Holds the reads of the page whose SQL has `text` until it is called with null.
const holding = (page, text) => page.evaluate((wanted) => {
  const { database } = window.$app.$route.matched[0].instances.default

  window.__held = wanted
  if (wanted === null) {
    window.__release()
    return
  }
  const gate = new Promise((resolve) => { window.__release = resolve })
  const query = database.query

  database.query = async function (sql, ...rest) {
    if (window.__held && sql.includes(window.__held)) await gate

    return query.call(this, sql, ...rest)
  }
}, text)
const isUnknown = async (page, row, cell) => assert.strictEqual(await page.locator(`${row} [data-cell="${cell}"] [data-unknown]`).count(), 1, `${row} ${cell} is drawn as known`)

const planner = async (context, url, route) => {
  const { page } = await openRoute(context, url, { ...OPEN, route })

  await page.locator('[data-tile="verdict"]').waitFor({ timeout: LIMIT })

  return page
}

// Without it the places stay where the save has them, so that a way is straight lines worked out by hand.
const STILL = `update FCT_Game set OrbitalMotion = 0, OrbitalMotionAst = 0 where GameID = ${PLAYED.gameId}`
const copyWith = (folder, name, edits) => {
  const file = path.join(folder, `${name}.db`)

  fs.copyFileSync(path.resolve(__dirname, '..', PLAYED.file), file)
  const db = new Database(file)

  ;[STILL, ...edits].forEach((sql) => assert.ok(db.query(sql).run().changes > 0, `nothing was planted by: ${sql}`))
  db.close()

  return file
}

const TO = `to=colony%3A${EPSILON}`

const main = async () => {
  const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'ae-deployment-page-'))
  const still = copyWith(folder, 'still', [])
  const dry = copyWith(folder, 'dry', [`update FCT_Ship set Fuel = 1000000 where ShipID = ${DRY}`])
  const overhaul = copyWith(folder, 'overhaul', [`update FCT_Ship set MaintenanceState = 2 where ShipID = ${DRY}`])
  const other = copyWith(folder, 'other', [`update FCT_Fleet set FleetName = 'Home Guard' where FleetID = ${FLEET}`, `update FCT_FleetHistory set GameTime = GameTime + 1000 where FleetID = ${FLEET}`])
  const distant = copyWith(folder, 'distant', [`update FCT_JumpPoint set Xcor = Xcor * ${FURTHER}, Ycor = Ycor * ${FURTHER} where WarpPointID = ${POINTS[0]}`])
  const training = copyWith(folder, 'training', [`update FCT_NavalAdminCommand set AdminCommandTypeID = ${TRAINING} where NavalAdminCommandID = (select ParentCommandID from FCT_Fleet where FleetID = ${TUG})`])
  const shipless = copyWith(folder, 'shipless', [`delete from FCT_Ship where FleetID in (select FleetID from FCT_Fleet where GameID = ${PLAYED.gameId} and RaceID = ${PLAYED.raceId})`])
  const lunaless = copyWith(folder, 'lunaless', [`delete from FCT_Population where PopulationID = ${LUNA}`])
  const tanker = copyWith(folder, 'tanker', [`update FCT_Population set MaintenanceStockpile = 50000 where PopulationID = ${EPSILON}`, `update FCT_Ship set Fuel = 20000000 where FleetID = ${TANKER}`, `update FCT_Population set FuelStockpile = 0 where PopulationID = ${EARTH}`])
  // Too few people at Earth for shore leave, so the months go on through the stay.
  const restless = copyWith(folder, 'restless', [`update FCT_Ship set Fuel = 20000000 where FleetID = ${TANKER}`, `update FCT_Population set FuelStockpile = 0, Population = 0.04 where PopulationID = ${EARTH}`])
  // The refuelling points of Earth stand at the colony in Epsilon Eridani instead, with fuel for the fleet.
  const relay = copyWith(folder, 'relay', [`update FCT_Ship set Fuel = 20000000 where FleetID = ${TANKER}`, `update FCT_Population set FuelStockpile = 0, Population = 0.04 where PopulationID = ${EARTH}`, `update FCT_Population set FuelStockpile = 50000000 where PopulationID = ${EPSILON}`, `update FCT_PopulationInstallations set PopID = ${EPSILON} where PopID = ${EARTH} and PlanetaryInstallationID in (select PlanetaryInstallationID from DIM_PlanetaryInstallation where MassRefuelling > 0)`])
  const rateless = copyWith(folder, 'rateless', [`update FCT_Race set MaxRefuellingRate = null where GameID = ${PLAYED.gameId} and RaceID = ${PLAYED.raceId}`])
  const gone = copyWith(folder, 'gone', [`delete from FCT_Ship where FleetID = ${FLEET}`, `delete from FCT_Fleet where FleetID = ${FLEET}`])
  const server = await startPageServer({ save: still })
  const browser = await chromium.launch({ headless: true })

  try {
    await server.warm(browser, { routes: ['/deployment'] })
    const errors = []
    const seen = await observe(browser, async ({ page: first, step: enter }) => {
      const context = first.context()
      let phase = 'opening the page'
      const step = (name) => {
        phase = name
        enter(name)
      }

      context.on('page', (opened) => {
        opened.on('pageerror', (error) => errors.push({ step: phase, text: error.stack || error.message }))
        // A resource that did not load is named only by the place of the message.
        opened.on('console', (message) => message.type() === 'error' && !message.text().includes(PLANTED) && errors.push({ step: phase, text: `${message.text()} (${message.location().url || 'no address'})` }))
      })

      // A closed page can hold the recording lock for seconds longer, and the next one would wait for it. A plain document of the same origin sees the locks go.
      await first.goto(new URL('/utilities/deployment-view.js', server.url).href)
      const leave = (opened) => closePage(first, opened)

      // ---- A fleet there and back --------------------------------------------------------------------------------------

      step('a fleet there and back')
      let page = await planner(context, server.url, `/deployment?fleet=${FLEET}&${TO}&return=origin`)
      const days = 2 * daysOneWay(SPEED)

      await check('route: each ship burns its own fuel, and the fleet line is the sum of its ships', async () => {
        for (const row of fleet) {
          draws(await cellOf(page, ship(row.id), 'fuel-now'), row.fuel, `${row.name} now`)
          draws(await cellOf(page, ship(row.id), 'burn'), burnADay(row, SPEED), `${row.name} burn`)
          draws(await cellOf(page, ship(row.id), 'fuel-there'), row.fuel - burnADay(row, SPEED) * days / 2, `${row.name} there`)
          draws(await cellOf(page, ship(row.id), 'fuel-end'), row.fuel - burnADay(row, SPEED) * days, `${row.name} end`)
        }
        draws(await cellOf(page, ship('fleet'), 'fuel-end'), sum(fleet, (row) => row.fuel - burnADay(row, SPEED) * days), 'the fleet')
      })
      await check('route: the legs, the moments and the tiles agree on the arrivals and the fuel', async () => {
        const end = sum(fleet, (row) => row.fuel - burnADay(row, SPEED) * days)

        draws(await textOf(page, 'tbody[data-leg="out"] [data-cell="arrival"]'), days / 2, 'the arrival')
        draws(await textOf(page, 'tbody[data-leg="back"] [data-cell="arrival"]'), days, 'the return')
        draws(await textOf(page, 'tbody[data-leg="back"] [data-cell="fuel"]'), end, 'the fuel of the leg')
        draws(await cellOf(page, 'tr[data-moment="home"]', 'day'), days, 'the last moment')
        draws(await cellOf(page, 'tr[data-moment="home"]', 'fuel'), end, 'the fuel of the last moment')
        assert.ok(numbersOf(await textOf(page, '[data-tile="fuel"]')).some((figure) => sameFigure(figure, end / 1e6)), 'the tile has another figure')
      })
      await check('checklist: the ship that limits the fuel, what it needs and what it has', async () => {
        const [least] = [...fleet].sort((a, b) => a.fuel / a.litres - b.fuel / b.litres)
        const lasts = least.fuel / burnADay(least, SPEED)
        const limiting = (await textOf(page, 'tr[data-check="fuel"] td:nth-child(3)')).trim()

        assert.strictEqual(await status(page, 'fuel'), 'met')
        draws(await cellOf(page, 'tr[data-check="fuel"]', 'required'), burnADay(least, SPEED) * days, 'required')
        draws(await cellOf(page, 'tr[data-check="fuel"]', 'actual'), least.fuel, 'actual')
        draws(await cellOf(page, 'tr[data-check="fuel"]', 'lasts'), lasts, 'lasts')
        assert.ok(fleet.some((row) => row.fuel / row.litres === least.fuel / least.litres && row.name === limiting), `${limiting} does not limit the fuel`)
      })
      await check('clocks: the clock and the deployment at the end follow the stored dates', async () => {
        await page.locator('[data-ships-view="clocks"]').click()
        for (const row of fleet) {
          const clock = numbersOf(await cellOf(page, ship(row.id), 'clock'))
          const months = numbersOf(await cellOf(page, ship(row.id), 'months'))

          assert.ok(sameFigure(clock[1], ((GameTime - row.overhaul) / DAY + days) / YEAR_DAYS), `${row.name}: clock ${clock[1].value}`)
          assert.ok(sameFigure(months[1], ((GameTime - row.leave) / DAY + days) / MONTH_DAYS), `${row.name}: months ${months[1].value}`)
        }
        await page.locator('[data-ships-view="stocks"]').click()
      })
      await check('links out: the Route Finder gets the start, the destination and the way back', async () => {
        const link = new URL(await page.locator('[data-mission-link="routes"]').getAttribute('href'), 'http://x')
        const query = decodeURIComponent(link.hash || link.search)

        assert.ok(query.includes(`fleet:${FLEET}`) && query.includes(`colony:${EPSILON}`), query)
      })

      step('half the cruise speed')
      await field(page, 'data-mission="cruise"').fill('50')
      await holds(page, '(planner) => planner.evaluation && planner.evaluation.speed.cruise.value === 2000')
      await check('cruise: at half the speed a ship burns half a day, takes twice as long and has the same left', async () => {
        const [row] = fleet

        draws(await cellOf(page, ship(row.id), 'burn'), burnADay(row, SPEED) / 2, 'burn')
        draws(await cellOf(page, ship(row.id), 'fuel-end'), row.fuel - burnADay(row, SPEED) * days, 'end')
        draws(await textOf(page, 'tbody[data-leg="back"] [data-cell="arrival"]'), 2 * days, 'the return')
      })

      // ---- Saved deployments -------------------------------------------------------------------------------------------

      step('saving')
      await page.evaluate(() => { window.__evaluation = window.$app.$route.matched[0].instances.default.evaluation })
      await field(page, 'data-mission="name"').fill('Picket')
      await holds(page, '(planner) => planner.work.name === "Picket"')
      await check('typing: a name works nothing out again', async () => assert.strictEqual(await view(page, '(planner) => planner.evaluation === window.__evaluation'), true))
      await act(page, 'save')
      await page.locator('[data-mission-action="save-new"]').waitFor({ timeout: LIMIT })
      await goTo(page, `/deployment?fleet=${TUG}&${TO}`)
      await holds(page, '(planner, id) => planner.basis && planner.subject.id === id', TUG)

      step('a tug and its tow')
      await check('tow: the towed station burns nothing and keeps its fuel, and the tug pays for both', async () => {
        const stored = shipsOf(TUG)
        const towed = stored.find(({ id }) => id === TOWED)
        const tug = stored.find(({ id }) => id !== TOWED)

        assert.strictEqual(await page.locator(ship(TOWED)).getAttribute('data-role'), 'towed')
        assert.deepStrictEqual(numbersOf(await cellOf(page, ship(TOWED), 'burn')), [])
        draws(await cellOf(page, ship(TOWED), 'fuel-end'), towed.fuel, 'the tow')
        const burnt = tug.litres * tug.speed * 24 * tugDays

        draws(await cellOf(page, ship(tug.id), 'burn'), tug.litres * tug.speed * 24, 'the burn of the tug')
        draws(await cellOf(page, ship(tug.id), 'fuel-end'), tug.fuel - burnt, 'the tug')
        draws(await cellOf(page, ship('fleet'), 'fuel-end'), tug.fuel - burnt + towed.fuel, 'the fleet')
      })

      step('the settings of Route Finder')
      const settings = () => textOf(page, '[data-mission="settings"]')
      const plain = await settings()

      await page.evaluate(() => { window.$app.$route.matched[0].instances.default.order = 'time' })
      await holds(page, '(planner) => planner.order === "time" && planner.routeOrder === "km"')
      await check('settings: an order by time in Route Finder is told where this page takes the shortest way', async () => assert.ok((await settings()).startsWith(plain) && (await settings()).length > plain.length))
      await page.evaluate(() => { window.$app.$route.matched[0].instances.default.order = 'jumps' })

      step('opening the saved deployment')
      await leave(page)
      page = await planner(context, server.url, '/deployment')
      const pick = async () => {
        await page.locator('.deployment-page__saved .v-select__slot').click({ timeout: LIMIT })
        await page.locator('.menuable__content__active .v-list-item', { hasText: 'Picket' }).click({ timeout: LIMIT })
      }

      await pick()
      await holds(page, '(planner) => planner.entry && planner.evaluation')
      await check('saved: it opens with its fleet, destination, return and cruise speed after a reload', async () => {
        assert.deepStrictEqual(await view(page, '({ work, dirty }) => [work.subject, work.to, work.returnTo, work.cruise, dirty]'), [{ type: 'fleet', id: FLEET }, `colony:${EPSILON}`, 'origin', 0.5, false])
        draws(await textOf(page, 'tbody[data-leg="back"] [data-cell="arrival"]'), 2 * days, 'the return')
      })

      step('the saved links cannot be read')
      await failing(page, 'FCT_Fleet')
      await page.evaluate(() => window.$app.$route.matched[0].instances.default.$asyncComputed.objectsRead.update())
      await page.locator('[data-mission="links-unread"]').waitFor({ timeout: LIMIT })
      await check('unread: while what the deployments name cannot be read none is flown, and Retry reads it', async () => {
        assert.strictEqual(await page.locator('tr[data-ship]').count(), 0)
        await failing(page, null)
        await page.locator('[data-mission="links-unread"] button').click()
        await holds(page, '(planner) => planner.entry && planner.evaluation')
        draws(await textOf(page, 'tbody[data-leg="back"] [data-cell="arrival"]'), 2 * days, 'the return')
      })

      await goTo(page, `/deployment?fleet=${TUG}&${TO}`)
      await holds(page, '(planner, id) => planner.subject.id === id && !planner.entry', TUG)
      await failing(page, 'FCT_Fleet')
      await page.evaluate(() => window.$app.$route.matched[0].instances.default.$asyncComputed.objectsRead.update())
      await page.locator('[data-mission="links-unread"]').waitFor({ timeout: LIMIT })
      await check('unread: a deployment picked meanwhile opens once its links are read', async () => {
        await pick()
        await failing(page, null)
        await page.locator('[data-mission="links-unread"] button').click()
        await holds(page, '(planner, id) => planner.entry && planner.evaluation && planner.subject.id === id && planner.picked === null', FLEET)
      })

      step('a place that cannot be read')
      const body = saved.query('select SystemBodyID as id from FCT_Population where PopulationID = ?').get(EPSILON).id

      await failing(page, 'FCT_SystemBody')
      await goTo(page, `/deployment?fleet=${FLEET}&to=body%3A${body}`)
      await page.locator('[data-mission="places-unread"]').waitFor({ timeout: LIMIT })
      await check('unread: a link to a place that cannot be read waits, and Retry opens it', async () => {
        assert.strictEqual(await view(page, '({ work }) => work.to'), `colony:${EPSILON}`)
        await failing(page, null)
        await act(page, 'retry-places')
        await holds(page, '(planner, key) => planner.work.to === key && planner.evaluation', `body:${body}`)
        draws(await textOf(page, 'tbody[data-leg="out"] [data-cell="arrival"]'), days / 2, 'the arrival')
      })
      await goTo(page, `/deployment?fleet=${FLEET}&${TO}&return=origin&cruise=50`)
      await holds(page, '(planner) => !planner.dirty && planner.evaluation')

      // ---- Links that are refused --------------------------------------------------------------------------------------

      step('refused links')
      for (const [name, query] of [['a fleet that is not there', `fleet=1&${TO}`], ['a destination that is not there', `fleet=${TUG}&to=colony%3A1`], ['a start for a fleet', `fleet=${TUG}&from=colony%3A${EARTH}&${TO}`], ['a cruise speed over 100%', `fleet=${TUG}&${TO}&cruise=140`]]) {
        await goTo(page, `/deployment?${query}`)
        await check(`refused: ${name} leaves the whole mission as it was, and says so`, async () => {
          await page.locator('[data-mission="message"]').waitFor({ timeout: LIMIT })
          assert.deepStrictEqual(await view(page, '({ work, dirty }) => [work.subject.id, work.to, work.cruise, dirty]'), [FLEET, `colony:${EPSILON}`, 0.5, false])
        })
        await page.locator('[data-mission="message"] .v-alert__dismissible').click()
        await page.locator('[data-mission="message"]').waitFor({ state: 'detached', timeout: LIMIT })
      }

      // ---- A class -----------------------------------------------------------------------------------------------------

      step('a class without stated clocks')
      await goTo(page, `/deployment?class=${CLASS}&days=20&return=origin`)
      await holds(page, '(planner, id) => planner.evaluation && planner.subject.id === id', CLASS)
      const [design, period] = [classRow(CLASS), 20]
      const own = ship(0)

      await check('class: without stated clocks and stocks its figures are unknown and nothing is met', async () => {
        for (const cell of ['fuel-now', 'fuel-end', 'supplies-now', 'supplies-end']) await isUnknown(page, own, cell)
        assert.deepStrictEqual(await Promise.all(['fuel', 'supplies', 'deployment'].map((key) => status(page, key))), ['unknown', 'unknown', 'unknown'])
        assert.strictEqual(await page.locator('[data-mission="not-stated"]').count(), 1)
        assert.deepStrictEqual([await page.locator('[data-check] [data-cell="limiter"] [data-unsure]').count(), await page.locator('[data-check="fuel"] [data-cell="limiter"] a').count()], [3, 0], 'a ship that is unknown is named as limiting')
        assert.deepStrictEqual([await cellOf(page, 'tr[data-moment="start"]', 'clock'), await cellOf(page, 'tr[data-moment="start"]', 'share')], ['Unknown', 'Unknown'])
        assert.strictEqual(await page.locator('.stat-tile:has([data-tile="verdict"]) .success--text').count(), 0)
      })
      await check('class: full tanks are known all the same, as a comparison', async () => draws(await cellOf(page, own, 'full-end'), design.fuel - burnADay(design, design.speed) * period, 'from full tanks'))
      await act(page, 'fresh')
      await holds(page, '(planner) => planner.evaluation.verdict !== "unknown"')
      await field(page, 'data-state="fuelShare"').fill('50')
      await holds(page, '(planner, half) => planner.evaluation.ships[0].fuel.now.value === half', design.fuel / 2)
      await check('class: stated clocks and stocks give the figures worked out by hand', async () => {
        draws(await cellOf(page, own, 'fuel-end'), design.fuel / 2 - burnADay(design, design.speed) * period, 'the fuel')
        draws(await cellOf(page, own, 'supplies-now'), design.supplies, 'the supplies')
        assert.deepStrictEqual(await Promise.all(['fuel', 'supplies', 'deployment'].map((key) => status(page, key))), ['met', 'met', 'met'])
        draws(await cellOf(page, 'tr[data-check="deployment"]', 'required'), period / MONTH_DAYS, 'the months required')
        draws(await cellOf(page, 'tr[data-check="deployment"]', 'actual'), design.planned, 'the months planned')
      })

      step('a class on a route that full tanks do not finish')
      await act(page, 'clear-state')
      await goTo(page, `/deployment?class=${CLASS}&from=colony%3A${EARTH}&${TO}&return=origin&cruise=100`)
      await holds(page, '(planner) => planner.evaluation && planner.evaluation.mission.mode === "route"')
      await check('class: a route from a start of its own has the fuel it needs, whatever is aboard', async () => draws(await cellOf(page, 'tr[data-check="fuel"]', 'required'), burnADay(design, design.speed) * 2 * daysFromEarth(design.speed), 'required'))
      assert.strictEqual(await page.locator('[data-mission="stop"]').count(), 0)
      await goTo(page, `/deployment?class=${CLASS}&days=20&return=origin`)
      await holds(page, '(planner) => planner.evaluation && planner.evaluation.mission.mode === "duration"')
      await act(page, 'fresh')
      await field(page, 'data-state="fuelShare"').fill('50')
      await holds(page, '(planner, half) => planner.evaluation.ships[0].fuel.now.value === half', design.fuel / 2)

      step('a read that fails')
      await failing(page, 'CycleSeconds')
      await field(page, 'data-state="fuelShare"').fill('40')
      await page.locator('[data-mission="ships-unread"]').waitFor({ timeout: LIMIT })
      await check('unread: when the ship cannot be read again no figure of the earlier input is left, and Retry gives the new one', async () => {
        assert.strictEqual(await page.locator('tr[data-ship], tr[data-check], tr[data-moment], [data-tile]').count(), 0)
        assert.strictEqual(await field(page, 'data-state="fuelShare"').inputValue(), '40')
        await failing(page, null)
        await page.locator('[data-mission="ships-unread"] button').click()
        draws(await cellOf(page, own, 'fuel-now'), design.fuel * 0.4, 'the fuel')
      })
      await field(page, 'data-state="fuelShare"').fill('50')
      await holds(page, '(planner, half) => planner.evaluation && planner.evaluation.ships[0].fuel.now.value === half', design.fuel / 2)

      step('a link over stated clocks')
      await goTo(page, `/deployment?class=${OTHER_CLASS}&days=5`)
      await page.locator('[data-mission="pending"]').waitFor({ timeout: LIMIT })
      await act(page, 'keep')
      await check('discard: a link to another class waits for the answer, and keeping the work leaves it whole', async () => {
        assert.deepStrictEqual(await view(page, '({ work }) => [work.subject.id, work.days, work.state.fuelShare]'), [CLASS, period, 0.5])
      })

      step('an alternative of a class plan')
      await goTo(page, `/class-planner?class=${CLASS}`)
      await field(page, 'data-planner="name"').fill('Cruiser study')
      await page.locator('[data-planner-action="save"]').click({ timeout: LIMIT })
      await page.locator('[data-planner-action="save-new"]').waitFor({ timeout: LIMIT })
      await goTo(page, '/deployment')
      await holds(page, '(planner) => planner.ready && planner.plans.entries.length === 1')
      await pickPlan(page, 'Cruiser study')
      await holds(page, '(planner) => planner.subject.type === "plan" && planner.evaluation')
      await check('plan: an unchanged alternative has the fuel, burn and supplies of its class', async () => {
        draws(await cellOf(page, own, 'fuel-now'), design.fuel / 2, 'the fuel')
        draws(await cellOf(page, own, 'burn'), burnADay(design, design.speed), 'the burn')
        draws(await cellOf(page, own, 'supplies-now'), design.supplies, 'the supplies')
      })
      await field(page, 'data-mission="name"').fill('Study at sea')
      await act(page, 'save')
      await page.locator('[data-mission-action="save-new"]').waitFor({ timeout: LIMIT })
      const { uuid } = await view(page, '(planner) => planner.work.record')

      await check('plan: the ship that limits a budget leads to the alternative, with no support to look up', async () => {
        const link = decodeURIComponent(await page.locator('tr[data-check="fuel"] [data-limit-link="class"]').getAttribute('href'))

        assert.ok(link.includes(`plan=${await view(page, '({ work }) => work.subject.uuid')}`), link)
        assert.strictEqual(await page.locator('[data-limit-link="support"]').count(), 0)
      })
      await goTo(page, `/deployment?class=${OTHER_CLASS}&days=5`)
      await holds(page, '(planner, id) => planner.subject.id === id', OTHER_CLASS)
      await goTo(page, `/deployment?scenario=${uuid}`)
      await holds(page, '(planner) => planner.entry && planner.evaluation && planner.subject.type === "plan"')
      await check('plan: a link to its saved deployment opens the alternative with the stated stocks', async () => {
        assert.deepStrictEqual(await view(page, '({ work, dirty, entry }) => [work.name, work.days, work.state.fuelShare, dirty, entry.issues.length]'), ['Study at sea', period, 0.5, false, 0])
        draws(await cellOf(page, own, 'fuel-end'), design.fuel / 2 - burnADay(design, design.speed) * period, 'the fuel')
      })

      step('another alternative takes the place of the saved one')
      const kept = await view(page, '({ planned }) => planned.alternative.name')

      await page.evaluate(() => {
        const { records, scope, planned, planContext } = window.$app.$route.matched[0].instances.default
        const { record, payload } = records.repository.list(scope, { kind: 'planner.classPlan', context: { plan: planContext } }).find((listed) => listed.record.uuid === planned.plan.uuid)
        const [kept] = payload.alternatives

        records.repository.update(scope, record.uuid, record.revision, { payload: { ...payload, alternatives: [{ ...kept, name: 'Newcomer' }, kept] } })
      })
      await goTo(page, '/about')
      await page.waitForFunction(() => window.$app.$route.path === '/about')
      await goTo(page, '/deployment')
      await holds(page, '(planner) => planner.entry && planner.evaluation')
      await check('moved: the saved alternative is followed to its new place, with nothing to save', async () => {
        assert.deepStrictEqual(await view(page, '({ planned, dirty }) => [planned.alternative.name, dirty]'), [kept, false])
      })
      await pickPlan(page, 'Newcomer')
      await holds(page, '(planner) => planner.evaluation && planner.work.subject.alternative === 1')
      await check('moved: the alternative picked in its old place is the one flown, and can be saved', async () => {
        assert.deepStrictEqual(await view(page, '({ planned, dirty, basis }) => [planned.alternative.name, dirty, basis.subject.alternative]'), ['Newcomer', true, 1])
        assert.ok((await textOf(page, own)).includes('Newcomer'))
        assert.strictEqual(await page.locator('[data-mission-action="save"]').isEnabled(), true)
      })
      await act(page, 'save')
      await holds(page, '(planner) => !planner.dirty')

      step('a remembered alternative that moves and is renamed')
      const about = async () => {
        await goTo(page, '/about')
        await page.waitForFunction(() => window.$app.$route.path === '/about')
        await goTo(page, '/deployment')
      }
      // Writes the alternatives of the plan anew, `read` taking the list there is.
      const rewrite = (read) => page.evaluate(`((planner) => {
        const { records, scope, planContext } = planner
        const [{ record, payload }] = records.repository.list(scope, { kind: 'planner.classPlan', context: { plan: planContext } })

        records.repository.update(scope, record.uuid, record.revision, { payload: { ...payload, alternatives: (${read})(payload.alternatives) } })
      })(window.$app.$route.matched[0].instances.default)`)

      await pickPlan(page, kept)
      await holds(page, '(planner, name) => planner.work.alternativeName === name && planner.evaluation', kept)
      await act(page, 'delete')
      await holds(page, '(planner) => !planner.entry')
      await rewrite('([first, second]) => [second, first]')
      await about()
      await holds(page, '(planner) => planner.evaluation')
      await check('remembered: work on an alternative that moved in its plan follows it by name, and says so', async () => {
        assert.deepStrictEqual(await view(page, '({ planned, work }) => [planned.alternative.name, work.subject.alternative]'), [kept, 1])
        assert.strictEqual(await page.locator('[data-mission="message"]').count(), 1)
        assert.ok((await textOf(page, own)).includes(kept))
      })
      await rewrite("([first, second]) => [{ ...first, name: 'Renamed' }, second]")
      await about()
      await check('remembered: one that was renamed is not replaced by what is in its place', async () => {
        await page.locator('[data-mission="plan-lost"]').waitFor({ timeout: LIMIT })
        assert.strictEqual(await page.locator('tr[data-ship], [data-tile]').count(), 0)
        assert.strictEqual(await page.evaluate(() => window.$app.$route.query.name), kept)
      })
      await pickPlan(page, 'Renamed')
      await holds(page, '(planner) => planner.evaluation && !planner.planLost')

      // ---- Stops -------------------------------------------------------------------------------------------------------

      step('stops on the way')
      await leave(page)
      page = await planner(context, server.url, '/deployment')
      await goTo(page, `/deployment?fleet=${FLEET}&${TO}&return=colony%3A${EPSILON}`)
      if (await page.locator('[data-mission="pending"]').count()) await act(page, 'discard')
      await holds(page, '(planner, id) => planner.subject.id === id && planner.work.mode === "route" && planner.evaluation', FLEET)
      const way = daysOneWay(SPEED)
      const stopsAre = (list) => holds(page, '(planner, wanted) => planner.evaluation && JSON.stringify(planner.work.stops.map(({ place, phase }) => [place, phase])) === wanted', JSON.stringify(list))
      const stopCell = (index, stock, cell) => textOf(page, `[data-stop="${index}"] [data-stock="${stock}"] [data-cell="${cell}"]`)
      const refilled = sum(fleet, (row) => row.capacity - row.fuel + burnADay(row, SPEED) * 2 * way)

      await check('stops: without one the page has no section, column or time for them', async () => {
        assert.strictEqual(await page.locator('[data-stop], [data-cell="fuel-received"], [data-mission="time"]').count(), 0)
        assert.strictEqual(await page.locator('[data-stop-action="add"]').count(), 1)
      })
      await addStop(page, 'Earth')
      await stopsAre([[`colony:${EARTH}`, 'out']])
      await stopAct(page, 0, 'down')
      await stopsAre([[`colony:${EARTH}`, 'back']])
      await check('stops: one moved behind the destination fills the tanks there, from the stock of the colony', async () => {
        const stock = saved.query('select FuelStockpile as fuel from FCT_Population where PopulationID = ?').get(EARTH).fuel

        draws(await stopCell(0, 'fuel', 'before'), sum(fleet, (row) => row.fuel - burnADay(row, SPEED) * 2 * way), 'the fuel on arrival')
        draws(await stopCell(0, 'fuel', 'taken'), refilled, 'the fuel taken')
        draws(await stopCell(0, 'fuel', 'after'), sum(fleet, (row) => row.capacity), 'the fuel at the departure')
        draws(await stopCell(0, 'fuel', 'left'), stock - refilled, 'the fuel left at the colony')
        for (const row of fleet) draws(await cellOf(page, ship(row.id), 'fuel-end'), row.capacity - burnADay(row, SPEED) * way, `${row.name} at the end`)
        assert.ok(sameFigure(numbersOf(await textOf(page, '[data-stop="0"] [data-cell="arrives"]'))[0], 2 * way))
      })
      // A colony serves every ship at once at the rate of the race, so the stay is that of the ship that takes most.
      const filling = Math.max(...fleet.map((row) => row.capacity - row.fuel + burnADay(row, SPEED) * 2 * way)) / rate / 24

      await page.locator('[data-stop-action="stay"]').click()
      await stopsAre([[`colony:${EPSILON}`, 'back'], [`colony:${EARTH}`, 'back']])
      await page.locator('[data-stop="0"] [data-order="refuel"]').click()
      await holds(page, '(planner) => !planner.work.stops[0].orders.length && planner.evaluation')
      await check('stops: a stay without an order asks for its days, and nothing after it is known until they are stated', async () => {
        assert.strictEqual(await page.locator('[data-stop="0"] [data-stay] input').count(), 1)
        assert.strictEqual(await page.locator('[data-stop="0"] [data-stop-reason]').count(), 1)
        await isUnknown(page, ship(fleet[0].id), 'fuel-end')
        draws(await cellOf(page, 'tr[data-moment="destination"]', 'fuel'), sum(fleet, (row) => row.fuel - burnADay(row, SPEED) * way), 'the fuel at the destination')
        assert.strictEqual(await page.locator('[data-tile="verdict"]').innerText(), 'Unknown')
      })
      await page.locator('[data-stop="0"] [data-stay] input').fill(String(STAY))
      await holds(page, '(planner, days) => planner.work.stops[0].days === days && planner.evaluation && !planner.evaluation.blind', STAY)
      await check('stops: a stated stay moves what comes after it by its days, and the time is split', async () => {
        assert.ok(sameFigure(numbersOf(await textOf(page, '[data-stop="1"] [data-cell="arrives"]'))[0], 2 * way + STAY))
        draws(await textOf(page, '[data-time="transfer"] dd'), filling, 'the transfer')
        draws(await textOf(page, '[data-time="sea"] dd'), 3 * way, 'under way')
        draws(await textOf(page, '[data-time="nominal"] dd'), 3 * way, 'the distance alone')
        draws(await textOf(page, '[data-time="total"] dd'), 3 * way + STAY + filling, 'the total')
        assert.deepStrictEqual(await page.locator('tr[data-moment]').evaluateAll((rows) => rows.map((row) => row.dataset.moment)), ['start', 'destination', 'leave', 'visit', 'leave', 'home'])
      })
      await stopAct(page, 1, 'up')
      await stopsAre([[`colony:${EARTH}`, 'back'], [`colony:${EPSILON}`, 'back']])
      await stopAct(page, 0, 'down')
      await stopsAre([[`colony:${EPSILON}`, 'back'], [`colony:${EARTH}`, 'back']])
      await addStop(page, 'Luna')
      await stopsAre([[`colony:${LUNA}`, 'out'], [`colony:${EPSILON}`, 'back'], [`colony:${EARTH}`, 'back']])
      await check('stops: what a place gives by itself is told, without an order', async () => {
        const facilities = (id) => saved.query("select sum(i.Amount) as n from FCT_PopulationInstallations i join DIM_PlanetaryInstallation p on p.PlanetaryInstallationID = i.PlanetaryInstallationID where i.PopID = ? and p.Name = 'Maintenance Facility'").get(id).n || 0
        const given = (index, gift) => page.locator(`[data-stop="${index}"] [data-gift="${gift}"]`).getAttribute('data-state')

        assert.deepStrictEqual([await given(0, 'leave'), await given(1, 'leave')], ['given', 'given'])
        assert.deepStrictEqual([await given(0, 'upkeep'), await given(1, 'upkeep')], [LUNA, EPSILON].map((id) => (facilities(id) > 0 ? 'given' : 'blocked')))
        assert.strictEqual(await page.locator('[data-stop="1"] [data-order-result]').count(), 0)
      })
      await page.locator('[data-stop="2"] [data-order="overhaul"]').click()
      await holds(page, '(planner) => planner.work.stops[2].orders.includes("overhaul") && planner.evaluation')
      await check('stops: after an overhaul the worst failure rate stands with its day beside the one at the end', async () => {
        await page.locator('[data-ships-view="clocks"]').click()
        const [rate, day] = numbersOf(await textOf(page, `${ship(fleet[0].id)} [data-peak]`))
        const drawn = numbersOf(await cellOf(page, ship(fleet[0].id), 'rate'))
        const arrives = numbersOf(await textOf(page, '[data-stop="2"] [data-cell="arrives"]'))[0]

        assert.ok(rate.value > drawn[1].value, `${rate.value} is not above ${drawn[1].value}`)
        assert.ok(day.value >= arrives.value && day.value < arrives.value + 10, `the worst day ${day.value} is not that of the arrival ${arrives.value}`)
        await page.locator('[data-ships-view="stocks"]').click()
      })
      await check('stops: service order can put the overhaul between transfers and keeps the remaining order when a service is removed', async () => {
        const choose = async (position, orders) => {
          await page.locator('[data-stop="2"] [data-stop-action="order-sequence"]').click()
          await page.locator('.menuable__content__active .v-list-item').nth(position).click()
          await holds(page, '(planner, wanted) => planner.work.stops[2].orders.join() === wanted && planner.evaluation', orders)
        }
        const toggle = (order) => page.locator(`[data-stop="2"] [data-order="${order}"]`).click()

        await choose(1, 'overhaul,refuel')
        await toggle('resupply')
        await holds(page, '(planner) => planner.work.stops[2].orders.join() === "overhaul,refuel,resupply" && planner.evaluation')
        await choose(3, 'resupply,overhaul,refuel')
        await toggle('overhaul')
        await holds(page, '(planner) => planner.work.stops[2].orders.join() === "resupply,refuel" && planner.evaluation')
        await toggle('overhaul')
        await choose(1, 'refuel,overhaul,resupply')
        await toggle('resupply')
        await holds(page, '(planner) => planner.work.stops[2].orders.join() === "refuel,overhaul" && planner.evaluation')
      })
      await check('stops: interrupted overhaul renders open badge, overhaul stay hint and unknown checklist past the stop', async () => {
        await page.locator('[data-stop="2"] [data-stop-action="state-days"]').click()
        await page.locator('[data-stop="2"] [data-stay] input').fill('1')
        await page.locator('[data-stop="2"] [data-stay] input').blur()
        await holds(page, '(planner) => planner.work.stops[2].days === 1 && planner.evaluation && planner.evaluation.blind')
        assert.ok(await page.locator('[data-stop="2"] [data-stop-reason]').count() > 0)
        assert.strictEqual(await page.locator('[data-stop="2"] [data-order-result="overhaul"]').getAttribute('data-state'), 'open')
        assert.strictEqual(await page.evaluate(() => window.$app.$route.matched[0].instances.default.evaluation.blind.needsDays.kind), 'overhaul')
        assert.strictEqual(await status(page, 'supplies'), 'unknown')
        await page.locator('[data-stop="2"] [data-stay] input').fill('')
        await page.locator('[data-stop="2"] [data-stay] input').blur()
        await holds(page, '(planner) => planner.work.stops[2].days === null && planner.evaluation')
      })
      await page.locator('[data-stop="2"] [data-order="overhaul"]').click()
      await holds(page, '(planner) => !planner.work.stops[2].orders.includes("overhaul") && planner.evaluation')
      await field(page, 'data-mission="name"').fill('Long watch')
      await act(page, 'save')
      await page.locator('[data-mission-action="save-new"]').waitFor({ timeout: LIMIT })
      const kept3 = await view(page, '({ work }) => work.stops')
      const watch = await view(page, '({ work }) => work.record.uuid')
      const fuelEnd = await cellOf(page, ship('fleet'), 'fuel-end')

      await goTo(page, `/deployment?fleet=${FLEET}&${TO}&return=origin`)
      await holds(page, '(planner) => planner.evaluation && planner.work.returnTo === "origin"')
      await check('stops: a link over a saved deployment with stops opens new work, and the record keeps its stops', async () => {
        assert.deepStrictEqual(await view(page, '({ work, entry }) => [work.stops, work.record, entry]'), [[], null, null])
        assert.strictEqual(await page.locator('[data-mission="message"]').count(), 1)
        assert.deepStrictEqual(await view(page, `({ deployments }) => deployments.entries.find(({ uuid }) => uuid === '${watch}').stops`), kept3)
      })
      await leave(page)
      page = await planner(context, server.url, '/deployment')
      const openWatch = async () => {
        await goTo(page, `/deployment?scenario=${watch}`)
        await holds(page, '(planner, uuid) => planner.pending || (planner.work.record && planner.work.record.uuid === uuid)', watch)
        if (await page.locator('[data-mission="pending"]').count()) await act(page, 'discard')
        await holds(page, '(planner) => planner.entry && planner.evaluation && planner.work.stops.length === 3')
      }

      await openWatch()
      await check('stops: a saved deployment opens with its stops, orders and stay after a reload', async () => {
        assert.deepStrictEqual(await view(page, '({ work, dirty }) => [work.stops, dirty]'), [kept3, false])
        assert.strictEqual(await cellOf(page, ship('fleet'), 'fuel-end'), fuelEnd)
      })

      step('reads of the stops that fail')
      await leave(page)
      page = await planner(context, server.url, `/deployment?fleet=${FLEET}&days=5`)
      if (await page.locator('[data-mission="pending"]').count()) await act(page, 'discard')
      await failing(page, 'MaxRefuellingRate')
      await openWatch()
      await check('unread: while what the places give cannot be read the stop and what follows are unknown, and Retry reads it', async () => {
        await page.locator('[data-mission="stops-unread"]').waitFor({ timeout: LIMIT })
        await isUnknown(page, ship(fleet[0].id), 'fuel-end')
        assert.strictEqual(await page.locator('.stat-tile:has([data-tile="verdict"]) .success--text').count(), 0)
        await failing(page, null)
        await page.locator('[data-mission="stops-unread"] button').click()
        await holds(page, '(planner) => planner.services && planner.evaluation && !planner.evaluation.blind')
        assert.strictEqual(await cellOf(page, ship('fleet'), 'fuel-end'), fuelEnd)
      })
      await check('unread: without the reserves of the colonies the stop is unknown, and Retry reads them', async () => {
        await page.evaluate(() => {
          const planner = window.$app.$route.matched[0].instances.default

          window.__reserves = planner.reserveRead
          planner.reserveRead = { ...planner.reserveRead, ready: false, loading: false, failed: true, error: 'planted', retry: () => { planner.reserveRead = window.__reserves } }
        })
        await page.locator('[data-mission="reserves-unread"]').waitFor({ timeout: LIMIT })
        await isUnknown(page, ship(fleet[0].id), 'fuel-end')
        await page.locator('[data-mission="reserves-unread"] button').click()
        await holds(page, '(planner) => planner.evaluation && !planner.evaluation.blind')
        assert.strictEqual(await cellOf(page, ship('fleet'), 'fuel-end'), fuelEnd)
      })

      step('another destination under stops')
      const openPicker = (part) => page.locator(`[data-mission="${part}"] button, [data-mission="${part}"] [role="button"]`).first().click({ timeout: LIMIT })
      const pickPlace = async (part, name) => {
        await openPicker(part)
        await pickListed(page, name)
      }

      await page.locator('[data-mode="days"]').click()
      await page.locator('[data-stop]').first().waitFor({ state: 'detached', timeout: LIMIT })
      await page.locator('[data-mode="route"]').click()
      await check('stops: a duration hides them, and the same destination brings them back', () => stopsAre([[`colony:${LUNA}`, 'out'], [`colony:${EPSILON}`, 'back'], [`colony:${EARTH}`, 'back']]))
      await pickPlace('to', 'Mars')
      await check('stops: another destination takes the stay at the old one off, says so, and keeps the others', async () => {
        await stopsAre([[`colony:${LUNA}`, 'out'], [`colony:${EARTH}`, 'back']])
        assert.ok((await textOf(page, '[data-mission="message"]')).includes('Epsilon Eridani III'))
      })
      await page.evaluate(() => window.$app.$route.matched[0].instances.default.change({ to: null }))
      await pickPlace('to', 'Epsilon Eridani III')
      await check('stops: those of a cleared destination do not come back under another one', async () => {
        await holds(page, '(planner, to) => planner.work.to === to && !planner.work.stops.length && planner.evaluation', `colony:${EPSILON}`)
        assert.ok((await textOf(page, '[data-mission="message"]')).includes('Mars'), 'the stops go without a word')
      })

      step('the place picker while its search is pending')
      const destination = () => view(page, '({ work }) => work.to')
      const marked = () => pickerInput(page).evaluate((input) => document.getElementById(input.getAttribute('aria-activedescendant'))?.querySelector('.place-picker__name').textContent ?? null)
      // Opens the picker of the destination with its whole list drawn and a place marked.
      const freshPicker = async () => {
        await openPicker('to')
        await pickerRow(page, 'Epsilon Eridani III').waitFor({ timeout: LIMIT })
        await page.waitForFunction((selector) => document.querySelector(`${selector} input`)?.getAttribute('aria-activedescendant'), PICKER, { timeout: LIMIT })
      }
      const closePicker = async () => {
        if (await page.locator(PICKER).count()) await pickerInput(page).press('Escape')
        await page.locator(PICKER).waitFor({ state: 'detached', timeout: LIMIT })
      }

      await freshPicker()
      await check('picker: a row that the search replaces between press and release selects no other place', async () => {
        await view(page, `(planner) => planner.change({ to: 'colony:${LUNA}' })`)
        // Another place takes its line once the search has filtered the list.
        const box = await pickerRow(page, 'Epsilon Eridani III').boundingBox()

        await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2)
        await page.mouse.down()
        await typeAndPress(page, 'Epsilon Eridani', null)
        await listed(page)
        await page.mouse.up()
        assert.ok([`colony:${LUNA}`, `colony:${EPSILON}`].includes(await destination()), `selected ${await destination()}`)
      })
      await closePicker()
      await view(page, `(planner) => planner.change({ to: 'colony:${EPSILON}' })`)
      await freshPicker()
      await check('picker: Enter on a search that finds nothing selects nothing and keeps the text', async () => {
        await typeAndPress(page, 'no such place', 'Enter')
        await listed(page)
        assert.deepStrictEqual([await destination(), await page.locator(PICKER).count(), await pickerInput(page).inputValue()], [`colony:${EPSILON}`, 1, 'no such place'])
      })
      await closePicker()
      await view(page, `(planner) => planner.change({ to: 'colony:${EPSILON}' })`)
      await freshPicker()
      await check('picker: Tab with a search pending selects nothing', async () => {
        const list = await pickerList(page)

        assert.strictEqual(await typeAndPress(page, 'Luna', 'Tab'), true, 'no search was waiting')
        await listed(page, list)
        assert.strictEqual(await destination(), `colony:${EPSILON}`)
      })
      await closePicker()
      await freshPicker()
      await check('picker: an arrow key marks a place of the search typed, which stays marked and is the one Enter takes', async () => {
        await typeAndPress(page, 'Epsilon', 'ArrowDown')
        const first = await marked()

        await listed(page)
        assert.ok(first && first.includes('Epsilon'), `marked ${first}`)
        assert.strictEqual(await marked(), first)
        await pickerInput(page).press('Enter')
        await page.locator(PICKER).waitFor({ state: 'detached', timeout: LIMIT })
        assert.strictEqual(await textOf(page, '[data-mission="to"] .place-field__name'), first)
      })
      await closePicker()
      await freshPicker()
      await check('picker: Enter at once after the last letter takes the place typed, not the one marked before', async () => {
        assert.strictEqual(await typeAndPress(page, 'Luna', 'Enter'), true, 'no search was waiting')
        await page.locator(PICKER).waitFor({ state: 'detached', timeout: LIMIT })
        assert.strictEqual(await destination(), `colony:${LUNA}`)
      })
      await closePicker()
      await freshPicker()
      await check('picker: a place of just the name typed is marked and taken before those that only hold it, in any case of letters', async () => {
        // Every colony in Sol is found by the name of its system and listed before it.
        await typeAndPress(page, 'sol', null)
        await listed(page)
        assert.strictEqual(await marked(), 'Sol')
        assert.ok(await page.locator(`${PICKER}__row--active`).evaluate((row) => row.getBoundingClientRect().bottom <= row.closest('.place-picker__list').getBoundingClientRect().bottom + 1), 'the marked row is out of view')
        await pickerInput(page).press('Enter')
        await page.locator(PICKER).waitFor({ state: 'detached', timeout: LIMIT })
        assert.strictEqual(await destination(), `system:${SOL}`)
        await freshPicker()
        await typeAndPress(page, 'Sol', 'Enter')
        await page.locator(PICKER).waitFor({ state: 'detached', timeout: LIMIT })
        assert.strictEqual(await destination(), `system:${SOL}`)
      })
      await closePicker()
      await freshPicker()
      await check('picker: of a colony and a body of one name the first listed is marked and taken', async () => {
        const same = page.locator(`${PICKER} .place-picker__name`, { hasText: /^Earth$/ })

        await typeAndPress(page, 'Earth', null)
        await listed(page)
        await same.nth(1).waitFor({ timeout: LIMIT })
        assert.strictEqual(await same.count(), 2)
        assert.strictEqual(await same.first().evaluate((name) => name.closest('.place-picker__row').getAttribute('aria-selected')), 'true')
        await pickerInput(page).press('Enter')
        await page.locator(PICKER).waitFor({ state: 'detached', timeout: LIMIT })
        assert.strictEqual(await destination(), `colony:${EARTH}`)
      })
      await closePicker()
      await freshPicker()
      await check('picker: the place marked by hand stays marked and in view when places read meanwhile are listed above it', async () => {
        const rows = () => page.locator(`${PICKER}__space`).evaluate((space) => space.getBoundingClientRect().height)

        await view(page, '(planner) => planner.forgetPlaces()')
        await holding(page, 'FCT_SystemBody')
        await typeAndPress(page, 'Epsilon Eridani', null)
        // The key applies the search and marks the last row that can be, past the bodies that are still read.
        await pickerInput(page).press('ArrowUp')

        const place = () => page.locator(`${PICKER}__row--active`).evaluate((row) => row.innerText, null, { timeout: LIMIT })
        const [chosen, height] = [await place(), await rows()]

        await holding(page, null)
        await page.waitForFunction(([selector, before]) => document.querySelector(`${selector}__space`).getBoundingClientRect().height > before, [PICKER, height], { timeout: LIMIT })
        await page.locator(`${PICKER}__row--active`).waitFor({ timeout: LIMIT })
        assert.strictEqual(await place(), chosen)
        assert.ok(await page.locator(`${PICKER}__row--active`).evaluate((row) => {
          const [own, list] = [row.getBoundingClientRect(), row.closest('.place-picker__list').getBoundingClientRect()]

          return own.top >= list.top - 1 && own.bottom <= list.bottom + 1
        }), 'the marked row is out of view')
      })
      await closePicker()
      await view(page, `(planner) => planner.change({ to: 'colony:${LUNA}' })`)
      await freshPicker()
      await check('picker: while bodies are still read Enter takes only a place of just the name typed, else nothing, and after the read the marked one', async () => {
        const list = await pickerList(page)
        const busy = () => page.locator(`#${list}`).getAttribute('aria-busy')

        await view(page, '(planner) => planner.forgetPlaces()')
        await holding(page, 'FCT_SystemBody')
        await typeAndPress(page, 'Epsilon', 'Enter')
        await page.locator(`${PICKER}__row--active`).waitFor({ timeout: LIMIT })
        assert.deepStrictEqual([await destination(), await page.locator(PICKER).count(), await pickerInput(page).inputValue(), await busy()], [`colony:${LUNA}`, 1, 'Epsilon', 'true'])
        await holding(page, null)
        await listed(page)
        // The read alone selects nothing.
        assert.deepStrictEqual([await destination(), await page.locator(PICKER).count()], [`colony:${LUNA}`, 1])

        const first = await marked()

        await pickerInput(page).press('Enter')
        await page.locator(PICKER).waitFor({ state: 'detached', timeout: LIMIT })
        assert.strictEqual(await textOf(page, '[data-mission="to"] .place-field__name'), first)

        await freshPicker()
        await view(page, '(planner) => planner.forgetPlaces()')
        await holding(page, 'FCT_SystemBody')
        await typeAndPress(page, 'Sol', 'Enter')
        await page.locator(PICKER).waitFor({ state: 'detached', timeout: LIMIT })
        assert.strictEqual(await destination(), `system:${SOL}`)
        await holding(page, null)
      })
      await closePicker()

      // The Lagrange points of Jupiter are read with the page and hold its name, the planet only comes with the bodies.
      const heldJupiter = async (key) => {
        await freshPicker()
        await view(page, '(planner) => planner.forgetPlaces()')
        await holding(page, 'FCT_SystemBody')
        await typeAndPress(page, 'Jupiter', key)
        await page.locator(`${PICKER}__row--active`).waitFor({ timeout: LIMIT })

        return marked()
      }

      await check('picker: a body of just the name typed that is read later takes the mark, but not from a row marked by hand', async () => {
        assert.notStrictEqual(await heldJupiter(null), 'Jupiter')
        await holding(page, null)
        await listed(page)
        assert.strictEqual(await marked(), 'Jupiter')
        await closePicker()

        const chosen = await heldJupiter('ArrowDown')

        await holding(page, null)
        await listed(page)
        assert.ok(chosen !== 'Jupiter' && (await marked()) === chosen, `marked ${await marked()} after ${chosen}`)
      })
      await closePicker()
      await check('picker: Enter takes a row marked by hand while bodies are still read', async () => {
        const chosen = await heldJupiter('ArrowDown')

        await pickerInput(page).press('Enter')
        await page.locator(PICKER).waitFor({ state: 'detached', timeout: LIMIT })
        assert.strictEqual(await textOf(page, '[data-mission="to"] .place-field__name'), chosen)
        await holding(page, null)
      })
      await closePicker()
      await freshPicker()
      await check('picker: a read of the bodies that fails ends the wait, Enter takes the marked row, and the next search reads them again', async () => {
        await view(page, '(planner) => planner.forgetPlaces()')
        await failing(page, 'FCT_SystemBody')
        await typeAndPress(page, 'Jupiter', null)
        await page.locator('[data-mission="places-unread"]').waitFor({ timeout: LIMIT })
        await listed(page)

        const first = await marked()

        await pickerInput(page).press('Enter')
        await page.locator(PICKER).waitFor({ state: 'detached', timeout: LIMIT })
        assert.strictEqual(await textOf(page, '[data-mission="to"] .place-field__name'), first)
        await failing(page, null)
        await freshPicker()
        await typeAndPress(page, 'Jupiter', null)
        await pickerRow(page, 'Jupiter').waitFor({ timeout: LIMIT })
        await listed(page)
        assert.strictEqual(await marked(), 'Jupiter')
      })
      await closePicker()
      await check('unread: the alert of a place of the mission outlasts a failed and a good read of the bodies, and its Retry reads the place', async () => {
        const alert = page.locator('[data-mission="places-unread"]')

        await view(page, '(planner) => planner.forgetPlaces()')
        await failing(page, 'FCT_SystemBody')
        await view(page, `(planner) => planner.change({ to: 'body:${JUPITER}' })`)
        await alert.waitFor({ timeout: LIMIT })

        const told = await alert.innerText()

        await freshPicker()
        await typeAndPress(page, 'Jupiter', null)
        await listed(page)
        assert.strictEqual(await alert.innerText(), told)
        await failing(page, null)
        await typeAndPress(page, 'Saturn', null)
        await pickerRow(page, 'Saturn').waitFor({ timeout: LIMIT })
        await closePicker()
        assert.strictEqual(await alert.innerText(), told)
        assert.strictEqual(await view(page, '(planner) => planner.evaluation'), null)
        await act(page, 'retry-places')
        await alert.waitFor({ state: 'detached', timeout: LIMIT })
        await holds(page, '(planner, key) => planner.work.to === key && planner.evaluation', `body:${JUPITER}`)
        assert.strictEqual(await textOf(page, '[data-mission="to"] .place-field__name'), 'Jupiter')
      })

      step('a stop whose service is not known')
      await leave(page)
      await server.useSave(rateless)
      page = await planner(context, server.url, '/deployment')
      await openWatch()
      await stopAct(page, 0, 'remove')
      await stopsAre([[`colony:${EPSILON}`, 'back'], [`colony:${EARTH}`, 'back']])
      await check('stops: one that cannot be told says why at the stop, and only what follows it is unknown', async () => {
        assert.deepStrictEqual(await page.locator('[data-stop-reason]').evaluateAll((notes) => notes.map((note) => note.closest('[data-stop]').dataset.stop)), ['1'])
        draws(await stopCell(1, 'fuel', 'before'), sum(fleet, (row) => row.fuel - burnADay(row, SPEED) * 2 * way), 'the fuel on arrival')
        await isUnknown(page, '[data-stop="1"] [data-stock="fuel"]', 'after')
        await isUnknown(page, ship(fleet[0].id), 'fuel-end')
        assert.strictEqual(await page.locator('[data-time="total"] [data-unknown]').count(), 1)
        assert.strictEqual(await page.locator('[data-tile="verdict"]').innerText(), 'Unknown')
        assert.strictEqual(await page.locator('[data-mission="blind"]').count(), 1)
        // Before that stop everything is known, the deployment included.
        const furthest = [...fleet].sort((a, b) => awayDays(b) / b.planned - awayDays(a) / a.planned)[0]

        draws(await cellOf(page, 'tr[data-moment="destination"]', 'share'), (awayDays(furthest) + way) / MONTH_DAYS / furthest.planned * 100, 'the deployment at the destination')
        assert.strictEqual(await page.locator('[data-timeline="deployment"] canvas').count(), 1)
      })

      step('a refill from a tanker')
      await leave(page)
      await server.useSave(tanker)
      page = await planner(context, server.url, '/deployment')
      await openWatch()
      await stopAct(page, 0, 'remove')
      await stopsAre([[`colony:${EPSILON}`, 'back'], [`colony:${EARTH}`, 'back']])
      await check('stops: a tanker without a stated stay leaves what follows unknown and asks for the days', async () => {
        assert.strictEqual(await page.locator('[data-stop="1"] [data-stop-reason]').count(), 1)
        assert.strictEqual(await page.locator('[data-stop="1"] [data-stay] input').count(), 1)
        await isUnknown(page, ship(fleet[0].id), 'fuel-end')
      })
      await page.locator('[data-stop="1"] [data-stay] input').fill(String(LONG_STAY))
      await holds(page, '(planner, days) => planner.work.stops[1].days === days && planner.evaluation && !planner.evaluation.blind', LONG_STAY)
      await check('stops: behind a tanker the fuel is an upper bound with its reason, and never met by it', async () => {
        assert.strictEqual(await page.locator('[data-stop="1"] [data-stop-reason]').count(), 1)
        assert.ok((await textOf(page, '.stat-tile:has([data-tile="fuel"])')).includes('at most'))
        assert.notStrictEqual(await status(page, 'fuel'), 'met')
        assert.strictEqual(await page.locator('.stat-tile:has([data-tile="verdict"]) .success--text, tr[data-check="fuel"] .success--text').count(), 0)
      })
      await check('stops: once the fleet flies on fuel only a tanker may have given, its clocks and months are unknown', async () => {
        await page.locator('[data-ships-view="clocks"]').click()
        for (const cell of ['clock', 'months', 'share']) assert.strictEqual(await page.locator(`${ship(fleet[0].id)} [data-cell="${cell}"] [data-at="end"] [data-unknown]`).count(), 1, cell)
        assert.strictEqual(await cellOf(page, 'tr[data-moment="home"]', 'clock'), 'Unknown')
        assert.strictEqual(await page.locator('[data-stop="1"] [data-stock="clock"] [data-cell="before"] [data-unknown]').count(), 0)
        await page.locator('[data-ships-view="stocks"]').click()
      })
      // Without the tanker each ship leaves with what it came with, so the first is dry its own days of fuel and the stays after the departure.
      const doubtful = LONG_STAY + STAY + Math.min(...fleet.map((row) => row.fuel / burnADay(row, SPEED)))

      await check('doubt: no actual budget gets a later day, and the independent full-tank estimate is an upper bound', async () => {
        const told = numbersOf(await textOf(page, '[data-mission="doubt"]'))

        assert.ok(told.some((figure) => sameFigure(figure, doubtful)), `the doubt is told as ${JSON.stringify(told)}, expected ${doubtful}`)
        assert.deepStrictEqual(await Promise.all(['fuel', 'supplies', 'deployment'].map((key) => status(page, key))), ['unknown', 'unknown', 'unknown'])
        assert.strictEqual(await page.locator('[data-check] .success--text, .stat-tile .success--text, [data-order-result] .success--text').count(), 0)
        assert.strictEqual(await page.locator('[data-stop="1"] [data-order-result="refuel"]').getAttribute('data-state'), 'open')
        for (const row of fleet) assert.strictEqual((await cellOf(page, ship(row.id), 'first')).trim(), 'Unknown', row.name)
        for (const cell of ['supplies-use', 'supplies-end']) await isUnknown(page, ship('fleet'), cell)
        for (const key of ['fuel', 'supplies', 'deployment']) await isUnknown(page, `tr[data-check="${key}"]`, 'lasts')
        // Maldives 001 retains 1 million of 20 million litres. The other ships refill before Ostrava takes the remainder.
        const last = fleet.find(({ id }) => id === 274868)
        const spent = sum(fleet, (row) => burnADay(row, SPEED) * 2 * way)
        const full = 'tr[data-check="fuelFull"]'
        assert.strictEqual(await status(page, 'fuelFull'), 'unknown')
        draws(await cellOf(page, full, 'actual'), last.capacity + 19000000 - spent, 'upper bound on the last transfer balance')
        draws(await cellOf(page, full, 'lasts'), LONG_STAY + STAY + 2 * way + (last.capacity + 19000000 - spent) / burnADay(last, SPEED), 'full-tank endurance with the maximum transfer')
        assert.deepStrictEqual(await page.locator('tr[data-moment]').evaluateAll((rows) => rows.map((row) => row.dataset.moment)), ['start', 'destination', 'leave', 'visit', 'leave', 'doubt', 'home'])
        assert.deepStrictEqual([await cellOf(page, 'tr[data-moment="home"]', 'supplies'), await cellOf(page, 'tr[data-moment="home"]', 'share')], ['Unknown', 'Unknown'])
        assert.ok(!(await textOf(page, '[data-stop="1"] [data-stop-lasts]')).includes('on day'))
        for (const text of [await cellOf(page, 'tr[data-moment="home"]', 'fuel'), await textOf(page, 'tbody[data-leg="back"]:last-of-type [data-cell="fuel"]'), await stopCell(1, 'fuel', 'after'), await stopCell(1, 'fuel', 'taken')]) assert.ok(text.startsWith('at most'), text)
        for (const text of [await textOf(page, '[data-time="transfer"] dd'), await stopCell(1, 'fuel', 'left')]) assert.ok(text.startsWith('at least'), text)
        assert.ok(!(await cellOf(page, 'tr[data-moment="visit"]', 'fuel')).includes('most'), 'the fuel on arrival is known')
        for (const tile of ['supplies', 'clock', 'deployment']) assert.ok(numbersOf(await textOf(page, `[data-tile-note="${tile}"]`)).some((figure) => sameFigure(figure, doubtful)), `the tile ${tile} gives no reason`)
      })
      await page.evaluate((share) => {
        const planner = window.$app.$route.matched[0].instances.default

        planner.edit({ limits: { ...planner.work.limits, deploymentShare: share } })
      }, EARLY_LIMIT)
      await holds(page, '(planner, share) => planner.evaluation && planner.evaluation.limits.deploymentShare === share', EARLY_LIMIT)
      await check('doubt: a limit reached before it stays reached, with its day', async () => {
        assert.deepStrictEqual([await status(page, 'deployment'), await status(page, 'supplies')], ['not-met', 'unknown'])
        draws(await cellOf(page, 'tr[data-check="deployment"]', 'lasts'), Math.min(...fleet.map((row) => row.planned * EARLY_LIMIT * MONTH_DAYS - awayDays(row))), 'the day of the limit')
        assert.strictEqual((await page.locator('[data-tile="verdict"]').innerText()).includes('Not met'), true)
      })

      step('a stop behind the doubt')
      await page.evaluate(() => {
        const planner = window.$app.$route.matched[0].instances.default
        const [stay, refill] = planner.work.stops

        planner.edit({ limits: { ...planner.work.limits, deploymentShare: 1 }, stops: [stay, { ...refill, orders: ['refuel', 'resupply'] }, { ...refill, place: stay.place, orders: ['resupply'], days: 5 }] })
      })
      await holds(page, '(planner) => planner.evaluation && planner.evaluation.ships[0].stops.length === 3')
      await check('doubt: a stop behind it is planned, its orders are open and what it gives is unknown', async () => {
        assert.strictEqual(await page.locator('[data-stop="2"] [data-order-result="resupply"]').getAttribute('data-state'), 'open')
        assert.deepStrictEqual([...new Set(await page.locator('[data-stop="2"] [data-gift]').evaluateAll((gifts) => gifts.map((gift) => gift.dataset.state)))].filter((state) => state === 'given'), [])
        assert.strictEqual(await page.locator('[data-stop="2"] [data-stop-reason]').count(), 1)
        for (const cell of ['taken', 'left']) await isUnknown(page, '[data-stop="2"] [data-stock="supplies"]', cell)
        for (const cell of ['arrives', 'leaves']) assert.ok((await textOf(page, `[data-stop="2"] [data-cell="${cell}"]`)).includes('as planned'), cell)
        assert.ok((await stopCell(2, 'fuel', 'before')).startsWith('at most'))
        await isUnknown(page, ship('fleet'), 'supplies-received')
        assert.strictEqual(await page.locator('tbody[data-leg] [data-planned]').count(), 3)
      })
      await page.evaluate(() => {
        const planner = window.$app.$route.matched[0].instances.default
        const [stay, refill, last] = planner.work.stops

        planner.edit({ stops: [stay, refill, { ...last, orders: ['refuel'] }] })
      })
      await holds(page, '(planner) => planner.evaluation && planner.evaluation.mission.segments.some(({ kind, asked }) => kind === "stop" && asked.length === 1 && asked[0] === "refuel")')
      await check('doubt: a place behind it that cannot refuel gives nothing, and what the tanker gave stays the sum', async () => {
        assert.strictEqual(await page.locator('[data-stop="2"] [data-order-result="refuel"]').getAttribute('data-state'), 'blocked')
        for (const cell of ['taken', 'left']) draws(await stopCell(2, 'fuel', cell), 0, cell)
        draws(await cellOf(page, ship('fleet'), 'fuel-received'), numbersOf(await stopCell(1, 'fuel', 'taken'))[0].value, 'the fuel taken in all')
      })
      await stopAct(page, 2, 'remove')
      await holds(page, '(planner) => planner.work.stops.length === 2 && planner.evaluation')
      await check('doubt: supplies taken before it are known for each ship, and their sum is what the stop gave', async () => {
        const given = numbersOf(await stopCell(1, 'supplies', 'taken'))[0].value
        const each = await Promise.all(fleet.map(async (row) => numbersOf(await cellOf(page, ship(row.id), 'supplies-received'))[0].value))

        assert.ok(given > 0 && Math.abs(sum(each, (value) => value) - given) <= 0.05 * (fleet.length + 1), `${each} do not add up to ${given}`)
        draws(await cellOf(page, ship('fleet'), 'supplies-received'), given, 'the total')
      })

      step('a deployment limit behind the doubt')
      await leave(page)
      await server.useSave(restless)
      page = await planner(context, server.url, '/deployment')
      await openWatch()
      await stopAct(page, 0, 'remove')
      await stopsAre([[`colony:${EPSILON}`, 'back'], [`colony:${EARTH}`, 'back']])
      await page.locator('[data-stop="1"] [data-stay] input').fill(String(LONG_STAY))
      await holds(page, '(planner, days) => planner.work.stops[1].days === days && planner.evaluation && planner.evaluation.doubt', LONG_STAY)
      const homeward = 3 * way + STAY + LONG_STAY
      const longest = Math.max(...fleet.map(awayDays))
      const between = (doubtful + homeward) / 2
      const late = (between + longest) / (fleet[0].planned * MONTH_DAYS)

      await page.evaluate((share) => {
        const planner = window.$app.$route.matched[0].instances.default

        planner.edit({ limits: { ...planner.work.limits, deploymentShare: share } })
      }, late)
      await holds(page, '(planner, share) => planner.evaluation && planner.evaluation.doubt && planner.evaluation.limits.deploymentShare === share', late)
      await check('doubt: a limit the plan reaches behind it is not met, at the latest on its day', async () => {
        assert.ok(doubtful < between && between < homeward, 'the limit is not between the doubt and the end')
        assert.deepStrictEqual([await status(page, 'deployment'), await status(page, 'supplies')], ['not-met', 'unknown'])
        const lasts = await cellOf(page, 'tr[data-check="deployment"]', 'lasts')

        assert.ok(lasts.startsWith('at most'), lasts)
        draws(lasts, between, 'the day of the limit')
        assert.ok((await textOf(page, 'tr[data-moment="deployment"]')).includes('at the latest'))
      })

      step('a stop that refuels and rests before that limit')
      await leave(page)
      await server.useSave(relay)
      page = await planner(context, server.url, '/deployment')
      await openWatch()
      const during = homeward + STAY / 2
      const later = (during + longest) / (fleet[0].planned * MONTH_DAYS)
      // The last stop stays shorter than a construction cycle, so the plan gets no leave there.
      const lastStop = async (orders) => {
        await page.evaluate(([share, asked, days, stay]) => {
          const planner = window.$app.$route.matched[0].instances.default
          const [, first, refill] = planner.work.stops.slice(-3)

          planner.edit({ limits: { ...planner.work.limits, deploymentShare: share }, stops: [{ ...first, orders: [], days: stay }, { ...refill, orders: ['refuel'], days }, { ...first, orders: asked, days: stay }] })
        }, [later, orders, LONG_STAY, STAY])
        await holds(page, '(planner, share) => planner.evaluation && planner.evaluation.doubt && planner.evaluation.limits.deploymentShare === share', later)
      }

      await lastStop(['refuel'])
      await check('doubt: a refill at a place with leave can put the limit off, so it is unknown', async () => {
        assert.strictEqual(await page.locator('[data-stop="2"] [data-order-result="refuel"]').getAttribute('data-state'), 'open')
        assert.strictEqual(await page.locator('[data-stop="2"] [data-gift="leave"]').getAttribute('data-state'), 'open')
        assert.strictEqual(await status(page, 'deployment'), 'unknown')
        assert.strictEqual(await page.locator('tr[data-moment="deployment"]').count(), 0)
        assert.ok(!(await textOf(page, '[data-stop="1"] [data-stop-lasts]')).includes('on day'))
      })
      await page.locator('[data-stop="2"] [data-order="refuel"]').click()
      await holds(page, '(planner) => !planner.work.stops[2].orders.length && planner.evaluation')
      await check('doubt: without that refill the limit is not met, at the latest on its day', async () => {
        assert.strictEqual(await status(page, 'deployment'), 'not-met')
        draws(await cellOf(page, 'tr[data-check="deployment"]', 'lasts'), during, 'the day of the limit')
      })

      step('a stop that is gone from the save')
      await leave(page)
      await server.useSave(lunaless)
      page = await planner(context, server.url, '/deployment')
      await openWatch()
      await check('stops: one that is gone from the save is named, and the mission has no figure ahead', async () => {
        assert.ok((await textOf(page, '[data-issue="place"][data-issue-status="missing"]')).includes('Luna'))
        assert.ok((await textOf(page, '[data-stop="0"]')).includes('Luna'))
        assert.strictEqual(await page.locator('[data-mission="status"]').count(), 0, 'the missing place is told twice')
        await isUnknown(page, ship(fleet[0].id), 'fuel-end')
      })

      // ---- A fleet that runs dry ---------------------------------------------------------------------------------------

      step('a fleet that runs dry on the way')
      await leave(page)
      await server.useSave(dry)
      page = await planner(context, server.url, '/deployment')
      await goTo(page, `/deployment?fleet=${FLEET}&${TO}&return=origin`)
      await holds(page, '(planner, id) => planner.subject.id === id && planner.evaluation', FLEET)
      const short = { ...fleet.find(({ id }) => id === DRY), fuel: 1000000 }
      const stops = short.fuel / burnADay(short, SPEED)
      const after = (row, flown) => (row.id === DRY ? short.fuel : row.fuel) - burnADay(row, SPEED) * flown

      await check('stop: the page says first which ship runs dry, when and on the way to where', async () => {
        const told = await textOf(page, '[data-mission="stop"]')

        assert.ok(stops < days / 2 && told.includes(short.name) && told.includes(saved.query('select PopName as name from FCT_Population where PopulationID = ?').get(EPSILON).name), told)
        assert.ok(numbersOf(told).some((figure) => sameFigure(figure, stops)), told)
        assert.ok(await page.evaluate(() => Boolean(document.querySelector('[data-mission="stop"]').compareDocumentPosition(document.querySelector('[data-tile]')) & Node.DOCUMENT_POSITION_FOLLOWING)))
      })
      await check('stop: figures at a place it does not reach are unknown, and the planned times stay', async () => {
        for (const cell of ['fuel-there', 'fuel-end', 'supplies-use', 'supplies-end']) await isUnknown(page, ship(fleet[1].id), cell)
        await isUnknown(page, 'tbody[data-leg="out"]', 'fuel')
        draws(await textOf(page, 'tbody[data-leg="out"] [data-cell="arrival"]'), days / 2, 'the planned arrival')
        assert.strictEqual(await page.locator('tr[data-moment="destination"], tr[data-moment="home"]').count(), 0)
        draws(await cellOf(page, 'tr[data-moment="stop"]', 'fuel'), sum(fleet, (row) => after(row, stops)), 'the fuel where it stops')
      })
      await check('stop: the checklist still has what the planned mission needs, and is not met', async () => {
        assert.strictEqual(await status(page, 'fuel'), 'not-met')
        draws(await cellOf(page, 'tr[data-check="fuel"]', 'required'), burnADay(short, SPEED) * days, 'required')
        draws(await cellOf(page, 'tr[data-check="fuel"]', 'actual'), short.fuel, 'actual')
        assert.strictEqual(await page.locator('[data-reach="out"]').getAttribute('data-answer'), 'false')
      })
      await check('full tanks: the comparison does not follow the tanks of now', async () => {
        const [row] = fleet.filter(({ id }) => id === DRY)

        draws(await cellOf(page, ship(DRY), 'full-end'), row.capacity - burnADay(row, SPEED) * days, 'from full tanks')
        assert.strictEqual(await status(page, 'fuelFull'), 'met')
      })
      await addStop(page, 'Luna')
      await addStop(page, 'Earth')
      await stopAct(page, 1, 'down')
      await stopsAre([[`colony:${LUNA}`, 'out'], [`colony:${EARTH}`, 'back']])
      await page.locator('[data-stop="0"] [data-order="refuel"]').click()
      await page.locator('[data-stop="0"] [data-stay] input').fill('1')
      await holds(page, '(planner) => planner.work.stops[0].days === 1 && planner.evaluation && !planner.evaluation.blind')
      await check('stop: a stop behind the point where the fleet is dry is only planned, and the one before it is told', async () => {
        assert.strictEqual(await page.locator('[data-stop="0"] [data-stock="fuel"] [data-unknown]').count(), 0)
        assert.strictEqual(await page.locator('[data-stop="1"] [data-stock], [data-stop="1"] [data-order-result]').count(), 0)
        assert.strictEqual(await page.locator('[data-stop="1"] [data-stop-reason]').count(), 1)
        assert.deepStrictEqual(await page.locator('tr[data-moment]').evaluateAll((rows) => rows.map((row) => row.dataset.moment)), ['start', 'visit', 'leave', 'stop'])
        assert.strictEqual(await status(page, 'fuel'), 'not-met')
      })
      await page.locator('[data-mode="days"]').click()
      await field(page, 'data-mission="days"').fill('40')
      await holds(page, '(planner) => planner.evaluation && planner.evaluation.mission.mode === "duration"')
      await check('stop: in a duration no ship burns after it, and the tanks stay level to the end', async () => {
        for (const row of [fleet[0], fleet[2]]) draws(await cellOf(page, ship(row.id), 'fuel-end'), after(row, stops), row.name)
        for (const row of fleet.filter(({ id }) => id !== DRY)) assert.ok(numbersOf(await cellOf(page, ship(row.id), 'first')).every((figure) => !sameFigure(figure, row.fuel / burnADay(row, SPEED))), `${row.name} is said to run out of fuel`)
        draws(await cellOf(page, 'tr[data-moment="end"]', 'fuel'), sum(fleet, (row) => after(row, stops)), 'the fleet at the end')
      })

      step('a class on a route longer than full tanks last')
      await leave(page)
      await server.useSave(distant)
      page = await planner(context, server.url, '/deployment')
      // The way worked out by hand is a straight line in each system, with no jump between Lagrange points.
      await page.evaluate(() => { window.$app.$route.matched[0].instances.default.useLagrange = false })
      await goTo(page, `/deployment?class=${CLASS}&from=colony%3A${EARTH}&${TO}&return=origin`)
      await holds(page, '(planner, id) => planner.pending || (planner.subject.id === id && planner.evaluation)', CLASS)
      if (await page.locator('[data-mission="pending"]').count()) await act(page, 'discard')
      await page.locator('[data-mission="not-stated"]').waitFor({ timeout: LIMIT })
      await page.locator('[data-mission="stop"]').waitFor({ timeout: LIMIT })
      await check('class: a route longer than full tanks last says so, and its end is unknown for that reason', async () => {
        const lasts = design.fuel / burnADay(design, design.speed)
        const wayBack = 2 * (apart(bodyOf(EARTH), { x: near.x * FURTHER, y: near.y * FURTHER }) + legOut) / design.speed / DAY

        assert.ok(wayBack > lasts, 'the route is within full tanks')
        draws(await textOf(page, 'tbody[data-leg="back"] [data-cell="arrival"]'), wayBack, 'the planned arrival')
        assert.ok(numbersOf(await textOf(page, '[data-mission="stop"]')).some((figure) => sameFigure(figure, lasts)), 'the day the tanks are empty is not told')
        await isUnknown(page, own, 'full-end')
        assert.deepStrictEqual([await status(page, 'fuelFull'), await status(page, 'fuel')], ['not-met', 'unknown'])
      })

      // ---- An unknown clock --------------------------------------------------------------------------------------------

      step('the ship of a link')
      await leave(page)
      await server.useSave(still)
      page = await planner(context, server.url, '/deployment')
      const last = [...fleet].sort((a, b) => b.fuel / b.litres - a.fuel / a.litres)[0]

      await goTo(page, `/deployment?fleet=${FLEET}&ship=${last.id}&${TO}`)
      await holds(page, '(planner) => planner.pending || (planner.linkedShip !== null && planner.evaluation)')
      if (await page.locator('[data-mission="pending"]').count()) await act(page, 'discard')
      await check('ship: a link about one ship names it with its first limit and puts it on top of the table', async () => {
        const told = await textOf(page, `[data-mission="ship"][data-ship-id="${last.id}"]`)

        assert.ok(told.includes(`whole fleet of ${fleet.length} ships`) && told.includes(last.name) && numbersOf(told).some((figure) => sameFigure(figure, last.fuel / burnADay(last, SPEED))), told)
        assert.strictEqual(await page.locator('tr[data-ship]').first().getAttribute('data-ship'), String(last.id))
        assert.strictEqual(await page.locator('tr[data-linked]').count(), 1)
        assert.ok(await page.evaluate((id) => window.$app.$route.query.ship === String(id), last.id), 'the address lost the ship')
      })
      await goTo(page, `/deployment?fleet=${FLEET}&ship=${TOWED}&${TO}`)
      await check('ship: a link about a ship of another fleet is refused whole', async () => {
        await page.locator('[data-mission="message"]').waitFor({ timeout: LIMIT })
        assert.strictEqual(await view(page, '({ linkedShip }) => linkedShip'), last.id)
      })

      await check('ship: another branch of the campaign takes the ship off', async () => {
        await page.evaluate(() => {
          const { state, getters, commit } = window.$app.$store
          const { generation, ...resolution } = getters['history/campaign']

          commit('history/resolved', { GameID: state.GameID, generation, resolution: { ...resolution, branchId: 'another' } })
        })
        await page.waitForFunction(() => window.$app.$route.matched[0].instances.default.linkedShip === null, null, { timeout: LIMIT })
        assert.strictEqual(await view(page, '({ ship }) => ship'), null)
      })

      step('bodies that move')
      await leave(page)
      await server.useSave(path.resolve(__dirname, '..', PLAYED.file))
      page = await planner(context, server.url, `/deployment?fleet=${FLEET}&days=40`)
      await holding(page, 'FCT_RaceSysSurvey.SystemID from FCT_RaceSysSurvey')
      // The orbits on the way to the colony of the other checks can be read already.
      await goTo(page, `/deployment?fleet=${FLEET}&to=colony%3A${LUNA}`)
      await holds(page, '(planner) => planner.work.mode === "route" && planner.loadErrors.orbitFacts === undefined && planner.basis')
      await check('moving: while the orbits are read no figure of the route is drawn, and a duration waits for none', async () => {
        await page.locator('[data-mission="reading"]').waitFor({ timeout: LIMIT })
        assert.strictEqual(await page.locator('tr[data-ship], tr[data-check], tbody[data-leg]').count(), 0)
        await page.locator('[data-mode="days"]').click()
        await page.locator(ship(fleet[0].id)).waitFor({ timeout: LIMIT })
        await page.locator('[data-mode="route"]').click()
        await holding(page, null)
        await page.locator('tbody[data-leg="out"]').waitFor({ timeout: LIMIT })
      })
      await goTo(page, `/deployment?fleet=${FLEET}&${TO}`)
      await holds(page, '(planner, id) => planner.subject.id === id && planner.evaluation && planner.evaluation.mission.saved', FLEET)
      await check('moving: the leg is flown to where the body will be, with the distance on the saved position beside it', async () => {
        const cell = await textOf(page, 'tbody[data-leg="out"] [data-cell="km"]')
        const savedText = await textOf(page, 'tbody[data-leg="out"] [data-saved-km]')

        draws(savedText, oneWay / 1e9, 'the distance on the saved positions')
        assert.ok(cell.replace(savedText, '').trim() && !sameFigure(numbersOf(cell)[0], oneWay / 1e9), cell)
        assert.ok((await textOf(page, '[data-mission="distance"]')).includes('on the saved positions'))
      })
      await goTo(page, `/deployment?class=${CLASS}&from=colony%3A${EARTH}&${TO}`)
      await holds(page, '(planner, id) => planner.pending || (planner.subject.id === id && planner.evaluation)', CLASS)
      if (await page.locator('[data-mission="pending"]').count()) await act(page, 'discard')
      await holds(page, '(planner, id) => planner.subject.id === id && planner.evaluation && planner.evaluation.mission.mode === "route"', CLASS)
      await check('moving: a clock that is not stated is unknown for that reason alone, without the notes on positions', async () => {
        const why = await textOf(page, '[data-timeline="clock"] [data-no-line]')

        assert.ok(why.length > 10 && !/position|orbit/.test(why), why)
      })

      step('a ship under overhaul')
      await leave(page)
      await server.useSave(overhaul)
      page = await planner(context, server.url, '/deployment')
      await page.evaluate(() => { window.$app.$route.matched[0].instances.default.useLagrange = true })
      await goTo(page, `/deployment?fleet=${FLEET}&days=40`)
      await holds(page, '(planner, id) => planner.evaluation && planner.subject.id === id', FLEET)
      await check('unknown: the supplies of a ship under overhaul are drawn as unknown, and the checklist is not met', async () => {
        await isUnknown(page, ship(DRY), 'supplies-end')
        assert.strictEqual(await status(page, 'supplies'), 'unknown')
        assert.ok((await textOf(page, 'tr[data-check="supplies"] + tr')).includes(short.name), 'the ship is not named')
        assert.strictEqual(await page.locator('tr[data-check="supplies"] .success--text').count(), 0)
        await page.locator('[data-ships-view="clocks"]').click()
        assert.ok(await page.locator(`${ship(DRY)} [data-cell="clock"] [data-unknown]`).count() > 0, 'the clock is drawn as known')
      })

      await page.locator('[data-ships-view="stocks"]').click()

      step('a fleet in training')
      await leave(page)
      await server.useSave(training)
      page = await planner(context, server.url, '/deployment')
      await goTo(page, `/deployment?fleet=${TUG}&${TO}`)
      await holds(page, '(planner, id) => planner.evaluation && planner.subject.id === id', TUG)
      await check('unknown: the burn of a towed ship that cannot be told is not drawn as none', () => isUnknown(page, ship(TOWED), 'burn'))

      step('another fleet with the ID of the saved one')
      await leave(page)
      await server.useSave(other)
      ;({ page } = await openRoute(context, server.url, { ...OPEN, route: '/deployment' }))
      await pick()
      await page.locator('[data-mission="held"]').waitFor({ timeout: LIMIT })
      await check('held: a fleet that took the ID is not flown until it is accepted, and both are named', async () => {
        const told = await textOf(page, '[data-issue="fleet"]')

        assert.ok(told.includes('Sol Defence') && told.includes('Home Guard'), told)
        assert.strictEqual(await page.locator('[data-tile], tr[data-ship]').count(), 0)
        await act(page, 'accept')
        draws(await cellOf(page, ship(fleet[0].id), 'fuel-now'), fleet[0].fuel, 'the fuel')
      })

      step('a race without ships')
      await leave(page)
      await server.useSave(shipless)
      ;({ page } = await openRoute(context, server.url, { ...OPEN, route: '/deployment' }))
      await holds(page, '(planner) => planner.ready')
      await page.evaluate(() => { window.$app.$route.matched[0].instances.default.draft = null })
      await check('no ships: a race without ships is pointed to its classes and class plans', async () => {
        await page.locator('[data-mission="no-subject"]').waitFor({ timeout: LIMIT })
        assert.deepStrictEqual(await page.locator('[data-mission="no-subject"] .ae-label-ref').allInnerTexts(), await page.locator('[data-kind="class"], [data-kind="plan"]').evaluateAll((buttons) => buttons.map((button) => button.textContent.trim())))
      })

      // ---- A fleet that is gone ----------------------------------------------------------------------------------------

      step('a fleet gone from the save')
      await leave(page)
      await server.useSave(gone)
      ;({ page } = await openRoute(context, server.url, { ...OPEN, route: '/deployment' }))
      await page.locator('.deployment-page__saved').waitFor({ timeout: LIMIT })
      await pick()
      if (await page.locator('[data-mission="pending"]').count()) await act(page, 'discard')
      await check('gone: a saved deployment names the fleet it was made for, and draws no figure', async () => {
        await page.locator('[data-issue="fleet"][data-issue-status="missing"]').first().waitFor({ timeout: LIMIT })
        await holds(page, '(planner) => planner.evaluation')
        assert.ok((await page.locator('[data-mission="subject"] input, input[data-mission="subject"]').first().inputValue()).includes('Home Guard'))
        assert.strictEqual(await page.locator('[data-tile], tr[data-ship]').count(), 0)
      })

      // ---- Another race ------------------------------------------------------------------------------------------------

      step('another race')
      await page.evaluate((race) => window.$app.$store.commit('setRace', race), { RaceID: OTHER_RACE, NPR: true, SpecialNPRID: 0 })
      await holds(page, '(planner, race) => planner.ready && planner.planContext.source.raceId === race && planner.work.race === race && planner.recordsReady', OTHER_RACE)
      await check('race: the other race has only its own fleets and classes, and none of the deployments', async () => {
        const fleets = new Set(saved.query('select FleetID as id from FCT_Fleet where GameID = ? and RaceID = ?').all(PLAYED.gameId, OTHER_RACE).map(({ id }) => id))
        const classes = new Set(saved.query('select ShipClassID as id from FCT_ShipClass where GameID = ? and RaceID = ?').all(PLAYED.gameId, OTHER_RACE).map(({ id }) => id))
        const offered = await view(page, '({ subjectItems, savedItems, subject }) => ({ fleet: subjectItems.fleet.map(({ value }) => value), class: subjectItems.class.map(({ value }) => value), saved: savedItems.length, subject })')

        assert.ok(offered.fleet.length > 0 && offered.fleet.every((id) => fleets.has(id)), 'a fleet of the race before is offered')
        assert.ok(offered.class.length > 0 && offered.class.every((id) => classes.has(id)), 'a class of the race before is offered')
        assert.strictEqual(offered.saved, 0)
        assert.ok(offered.subject === null || fleets.has(offered.subject.id), 'the subject of the race before is kept')
      })
    })

    await check('every step of the check was reached', () => assert.ok(!seen.error, `at ${seen.phase}: ${seen.error}`))
    await check('the page raises no error', () => assert.ok(!errors.length, errorsTold(errors)))
    // After the lines of the checks, which the gate keeps first.
    errors.forEach(({ step, text }) => console.error(`page error at "${step}": ${text}`))
  } finally {
    await browser.close()
    await server.stop()
    fs.rmSync(folder, { recursive: true, force: true })
  }

  console.log(`${passed} of ${checks} deployment page checks passed`)
}

main().catch((error) => {
  console.error(error)
  process.exitCode = 2
}).finally(() => process.exit())
