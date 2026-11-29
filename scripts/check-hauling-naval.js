/*
  Checks three things the Hauling page (src/renderer/pages/hauling.vue) shows about fleets, as a browser draws it over a planted copy of the fixture save: jump shock (src/renderer/utilities/jump-shock.js), the body of the colony a stop names (src/renderer/utilities/order-bodies.js) and the fleets on the Civilian Contract standing order (src/renderer/utilities/civilian-contract.js, src/renderer/components/hauling/StandingFleets.vue).

  Run: bun scripts/check-hauling-naval.js [--no-mutations]

  Expected values come from SQL written here over the planted copy, never from the modules. No save holds a ship in jump shock, a body the race renamed under a colony's order, or a Civilian Contract fleet with queued jobs, so the copy plants them (owner decision Q7).
  - shock-marked: a repeating fleet with one ship whose stored timer (FCT_Ship.SensorDelay) is above 0 carries the mark, naming that ship with its seconds and no other;
  - shock-clear-unmarked: a fleet whose timers are 0 carries no mark, even for a ship whose last transit (LastTransitTime) is seconds before the save's time: the mark is read from the timer alone;
  - stop-body-shown: a stop whose order stores a colony and the body the colony stands on shows the body's name the race gave it;
  - stop-body-none: a stop whose order stores no colony, and one whose stored body is not the colony's, show no body;
  - contract-listed: the panel lists exactly the race's fleets with a standing order that are not shipping lines, each marked Civilian Contract exactly when the fleet holds order 57;
  - contract-filter: the switch leaves exactly the fleets on order 57;
  - contract-status: a fleet set to ignore standing orders reads as ignoring them, one with queued installation loads and unloads reads their count, one with none reads as waiting, and one on other orders as other;
  - contract-unknowns: with the flag that says a fleet ignores its standing orders absent a contract fleet reads as unknown and not as waiting, and with the shipping-line flag absent its payment reads as unknown; a contract fleet with no ships shows no ships and 0 L, not unknown fuel;
  - contract-fuel-payment: a fleet on the order shows the fuel its ships hold (the sum of FCT_Ship.Fuel) and whether a refuel from the colony is queued, and shows no payment; a fleet on other orders shows no payment.
  Planted faults are served in place of a module and must each fail the check they name by a value.

  Prints `N of N checks passed`; any failed check sets exit code 1, a defect of the harness 2. It needs Playwright's Chromium.
*/
const fs = require('fs')
const os = require('os')
const path = require('path')
const sqlite3 = require('sqlite3')
const { assert, runChecks, judged, caughtBy } = require('./lib/fault-credit')
const { patched } = require('./lib/mutant-source')
const { mutating } = require('./lib/no-mutations')
const { openRoute } = require('./lib/app-page')
const { settled, HarnessError } = require('./lib/browser-observe')
const { loadUtilities } = require('./lib/utilities')
const { FIXTURE } = require('./lib/fixtures')

const root = path.resolve(__dirname, '..')
const IDS = { GameID: FIXTURE.gameId, RaceID: FIXTURE.raceId }
const BODY_NAME = 'Planted Rock'
const SHOCK_SECONDS = 87

const run = (raw, sql) => new Promise((resolve, reject) => raw.run(sql, (error) => (error ? reject(error) : resolve())))
const all = (raw, sql) => new Promise((resolve, reject) => raw.all(sql, (error, rows) => (error ? reject(error) : resolve(rows))))

// The planted copy and what was planted, read back from SQL.
const plantedSave = async () => {
  const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'ae-hauling-naval-'))
  const file = path.join(folder, 'save.db')

  fs.copyFileSync(path.join(root, FIXTURE.file), file)

  const raw = await new Promise((resolve, reject) => {
    const database = new sqlite3.Database(file, (error) => (error ? reject(error) : resolve(database)))
  })

  try {
    const own = (table) => `${table}.GameID = ${IDS.GameID} and ${table}.RaceID = ${IDS.RaceID}`
    const need = (rows, count, what) => {
      if (rows.length < count) {
        throw new HarnessError(`the fixture lacks ${what}`)
      }

      return rows
    }
    const gameTime = (await all(raw, `select GameTime from FCT_Game where GameID = ${IDS.GameID}`))[0].GameTime
    const sized = await all(raw, `select FCT_Fleet.FleetID from FCT_Fleet where ${own('FCT_Fleet')} and CycleMoves = 1 and ShippingLine = 0 and (select count(*) from FCT_Ship where FCT_Ship.FleetID = FCT_Fleet.FleetID) between 2 and 3 order by FleetID limit 2`)
    const [shockFleet, clearFleet] = need(sized, 2, 'two repeating fleets of two or three ships').map((row) => row.FleetID)
    const shockShips = await all(raw, `select ShipID, ShipName from FCT_Ship where FleetID = ${shockFleet} order by ShipID`)
    const clearShips = await all(raw, `select ShipID, ShipName from FCT_Ship where FleetID = ${clearFleet} order by ShipID`)

    await run(raw, `update FCT_Ship set SensorDelay = 0 where FleetID in (${shockFleet}, ${clearFleet})`)
    await run(raw, `update FCT_Ship set SensorDelay = ${SHOCK_SECONDS} where ShipID = ${shockShips[0].ShipID}`)
    await run(raw, `update FCT_Ship set LastTransitTime = ${gameTime - 10} where ShipID = ${clearShips[0].ShipID}`)

    // Stops that name a colony: three fleets, each with one order that is a stop at a body with a colony, other than the two fleets above.
    const stopOrders = await all(raw, `select m.MoveOrderID, m.FleetID, m.DestinationID, m.PopulationID, m.Description, a.Description as ActionName, p.SystemID, p.SystemBodyID from FCT_MoveOrders m join FCT_Fleet f on f.FleetID = m.FleetID join DIM_MoveAction a on a.MoveActionID = m.MoveActionID join FCT_Population p on p.PopulationID = m.PopulationID where ${own('f')} and f.CycleMoves = 1 and f.ShippingLine = 0 and m.PopulationID > 0 and m.DestinationType = 2 and m.DestinationID = p.SystemBodyID and m.MoveActionID <> 2 and m.FleetID not in (${shockFleet}, ${clearFleet}) group by m.FleetID order by m.FleetID limit 3`)
    const [shown, noColony, wrongBody] = need(stopOrders, 3, 'three repeating fleets with a stop at a colony')
    const place = (order) => order.Description.slice(0, order.Description.lastIndexOf(`: ${order.ActionName}`))

    await run(raw, `insert into FCT_SystemBodyName (RaceID, SystemBodyID, GameID, SystemID, Name) values (${IDS.RaceID}, ${shown.SystemBodyID}, ${IDS.GameID}, ${shown.SystemID}, '${BODY_NAME}')`)
    await run(raw, `update FCT_MoveOrders set PopulationID = 0 where MoveOrderID = ${noColony.MoveOrderID}`)
    await run(raw, `update FCT_MoveOrders set DestinationID = ${wrongBody.DestinationID + 1000000} where MoveOrderID = ${wrongBody.MoveOrderID}`)
    await run(raw, `insert or replace into FCT_SystemBodyName (RaceID, SystemBodyID, GameID, SystemID, Name) values (${IDS.RaceID}, ${wrongBody.SystemBodyID}, ${IDS.GameID}, ${wrongBody.SystemID}, '${BODY_NAME} Two')`)

    // The Civilian Contract fleets: the four of the fixture become ignoring, queued, waiting and a shipping line's.
    const contract = need(await all(raw, `select FleetID from FCT_FleetStandingOrder where StandingOrderID = 57 and FleetID in (select FleetID from FCT_Fleet where ${own('FCT_Fleet')}) order by FleetID`), 4, 'four fleets on standing order 57')
    const [ignoring, queued, waiting, lined] = contract.map((row) => row.FleetID)

    await run(raw, `update FCT_Fleet set IgnoreStanding = 1 where FleetID = ${ignoring}`)
    await run(raw, `update FCT_Fleet set IgnoreStanding = 0 where FleetID in (${queued}, ${waiting})`)
    await run(raw, `update FCT_Fleet set ShippingLine = 1 where FleetID = ${lined}`)
    await run(raw, `update FCT_Ship set FleetID = 0 where FleetID = ${ignoring}`)
    await run(raw, 'update FCT_Fleet set IgnoreStanding = 0 where FleetID in (select FleetID from FCT_FleetStandingOrder) and FleetID not in (select FleetID from FCT_FleetStandingOrder where StandingOrderID = 57)')

    for (const [action, order] of [[176, 1], [177, 2], [7, 3]]) {
      await run(raw, `insert into FCT_MoveOrders (MoveOrderID, GameID, RaceID, FleetID, MoveActionID, MoveOrder, StartSystemID, DestinationType, DestinationID, PopulationID, Description) values ((select max(MoveOrderID) + 1 from FCT_MoveOrders), ${IDS.GameID}, ${IDS.RaceID}, ${queued}, ${action}, ${order}, 0, 2, 0, 0, 'planted job')`)
    }

    return {
      folder,
      file,
      truth: { shockFleet, clearFleet, shockShips, clearShips, shown: { fleet: shown.FleetID, text: `${place(shown)} (${BODY_NAME}): ${shown.ActionName}` }, noColony: { fleet: noColony.FleetID, text: `${place(noColony)}: ${noColony.ActionName}`, bare: `${place(noColony)} (` }, wrongBody: { fleet: wrongBody.FleetID, text: `${place(wrongBody)}: ${wrongBody.ActionName}`, bare: `${place(wrongBody)} (` }, ignoring, queued, waiting, lined },
    }
  } finally {
    await new Promise((resolve) => raw.close(resolve))
  }
}

// The standing-order rows read back from the planted copy: every fleet of the race that is not a shipping line with a standing order, with whether it holds order 57, its ships' fuel and the queued installation and refuel orders.
const standingTruth = async (file) => {
  const raw = await new Promise((resolve, reject) => {
    const database = new sqlite3.Database(file, sqlite3.OPEN_READONLY, (error) => (error ? reject(error) : resolve(database)))
  })

  try {
    return await all(raw, `select f.FleetID, exists (select 1 from FCT_FleetStandingOrder o where o.FleetID = f.FleetID and o.StandingOrderID = 57) as Contract, f.IgnoreStanding, (select sum(Fuel) from FCT_Ship s where s.FleetID = f.FleetID) as Fuel, (select count(*) from FCT_MoveOrders m where m.FleetID = f.FleetID and m.MoveActionID in (176, 177)) as Jobs, (select count(*) from FCT_MoveOrders m where m.FleetID = f.FleetID and m.MoveActionID = 7) as Refuels from FCT_Fleet f where f.GameID = ${IDS.GameID} and f.RaceID = ${IDS.RaceID} and f.ShippingLine = 0 and exists (select 1 from FCT_FleetStandingOrder o where o.FleetID = f.FleetID) order by f.FleetID`)
  } finally {
    await new Promise((resolve) => raw.close(resolve))
  }
}

// The footer of a table set to every row.
const showAll = async (page, scope) => {
  await page.locator(`${scope} .v-data-footer__select .v-select`).click()
  await page.locator('.menuable__content__active .v-list-item', { hasText: /^\s*All\s*$/ }).click()
  await page.waitForTimeout(200)
}

const fleetRow = (page, scope, attribute, id) => page.locator(`${scope} tbody tr`).filter({ has: page.locator(`[${attribute}="${id}"]`) })

const checks = (truth, standing) => [
  {
    id: 'shock-marked',
    name: 'a ship whose timer is above 0 is marked with its seconds',
    run: async ({ page }) => {
      const row = fleetRow(page, '[data-hauling-fleets]', 'data-fleet-name-id', truth.shockFleet)
      assert.equal(await row.locator('[data-jump-shock-mark]').count(), 1)

      const text = await row.locator('[data-jump-shock]').innerText()

      assert.equal(text.includes(`${truth.shockShips[0].ShipName} ${SHOCK_SECONDS} s`), true, 'the shocked ship with its seconds')
      assert.equal(truth.shockShips.slice(1).some((ship) => text.includes(ship.ShipName)), false, 'a ship that is clear is not named')
    },
  },
  {
    id: 'shock-clear-unmarked',
    name: 'a fleet with every timer at 0 carries no mark, a recent transit time notwithstanding',
    run: async ({ page }) => {
      assert.equal(await fleetRow(page, '[data-hauling-fleets]', 'data-fleet-name-id', truth.clearFleet).locator('[data-jump-shock-mark]').count(), 0)
    },
  },
  {
    id: 'stop-body-shown',
    name: 'a stop at a colony shows the body the race named',
    run: async ({ page }) => {
      assert.equal((await fleetRow(page, '[data-hauling-fleets]', 'data-fleet-name-id', truth.shown.fleet).locator('[data-route-stops]').innerText()).includes(truth.shown.text), true)
    },
  },
  {
    id: 'stop-body-none',
    name: 'a stop without a stored colony, or with another body than its colony, shows no body',
    run: async ({ page }) => {
      for (const stop of [truth.noColony, truth.wrongBody]) {
        const text = await fleetRow(page, '[data-hauling-fleets]', 'data-fleet-name-id', stop.fleet).locator('[data-route-stops]').innerText()

        assert.equal(text.includes(stop.text), true, 'the stop is listed')
        assert.equal(text.includes(stop.bare), false, 'no body is added')
      }
    },
  },
  {
    id: 'contract-listed',
    name: 'the panel lists the race\'s fleets with standing orders and marks those on order 57',
    run: async ({ page }) => {
      await showAll(page, '[data-standing-fleets]')

      const seen = await page.locator('[data-standing-fleets] tbody tr').evaluateAll((rows) => rows.map((row) => ({ id: Number(row.querySelector('[data-standing-fleet]').getAttribute('data-standing-fleet')), marked: Boolean(row.querySelector('[data-standing-mark]')) })))

      assert.deepEqual(seen.map((row) => row.id).sort((a, b) => a - b), standing.map((row) => row.FleetID))
      assert.deepEqual(seen.filter((row) => row.marked).map((row) => row.id).sort((a, b) => a - b), standing.filter((row) => row.Contract).map((row) => row.FleetID))
    },
  },
  {
    id: 'contract-filter',
    name: 'the switch leaves the fleets on order 57',
    run: async ({ page }) => {
      await page.locator('[data-standing-contract-only]').click({ force: true })
      await page.waitForTimeout(200)

      const seen = await page.locator('[data-standing-fleets] tbody tr [data-standing-fleet]').evaluateAll((cells) => cells.map((cell) => Number(cell.getAttribute('data-standing-fleet'))))

      assert.deepEqual(seen.sort((a, b) => a - b), standing.filter((row) => row.Contract).map((row) => row.FleetID))
    },
  },
  {
    id: 'contract-status',
    name: 'ignoring, queued, waiting and other fleets read as such',
    run: async ({ page }) => {
      await page.locator('[data-standing-contract-only]').click({ force: true })
      await page.waitForTimeout(200)
      await showAll(page, '[data-standing-fleets]')

      const status = async (id) => fleetRow(page, '[data-standing-fleets]', 'data-standing-fleet', id).locator('[data-standing-status]').getAttribute('data-standing-status')
      const other = standing.find((row) => !row.Contract)

      assert.equal(await status(truth.ignoring), 'ignored')
      assert.equal(await status(truth.queued), 'job-queued')
      assert.equal((await fleetRow(page, '[data-standing-fleets]', 'data-standing-fleet', truth.queued).locator('[data-standing-status]').innerText()).includes(String(standing.find((row) => row.FleetID === truth.queued).Jobs)), true, 'the count of queued jobs')
      assert.equal(await status(truth.waiting), 'waiting')
      assert.equal(await status(other.FleetID), 'other')
    },
  },
  {
    id: 'contract-unknowns',
    name: 'absent flags read as unknown, and a fleet without ships has no fuel rather than unknown fuel',
    run: async ({ page, rowsOf }) => {
      const contract = { orders: [{ id: 57, name: 'x', priority: 1 }], jobs: { load: 0, unload: 0, refuel: 0 }, fuel: 10 }
      const [absent] = await rowsOf([{ ...contract, FleetID: 1, IgnoreStanding: null }])
      const [present] = await rowsOf([{ ...contract, FleetID: 2, IgnoreStanding: false }])
      const [unlined] = await rowsOf([{ ...contract, FleetID: 3, IgnoreStanding: false }], { lineFiltered: false })

      assert.equal(absent.status, 'unknown')
      assert.equal(present.status, 'waiting')
      assert.equal(present.payment, 'none')
      assert.equal(unlined.payment, 'unknown')
      assert.equal(await fleetRow(page, '[data-standing-fleets]', 'data-standing-fleet', truth.ignoring).locator('[data-standing-fuel]').innerText(), 'No ships, 0 L on board')
    },
  },
  {
    id: 'contract-fuel-payment',
    name: 'a contract fleet shows its fuel on board and no payment; another fleet shows no payment',
    run: async ({ page }) => {
      const queued = standing.find((row) => row.FleetID === truth.queued)
      const waiting = standing.find((row) => row.FleetID === truth.waiting)
      const other = standing.find((row) => !row.Contract)
      const digits = (text) => Number(text.replace(/[^\d]/g, ''))
      const rowOf = (id) => fleetRow(page, '[data-standing-fleets]', 'data-standing-fleet', id)

      assert.equal(digits(await rowOf(waiting.FleetID).locator('[data-standing-fuel]').innerText()), Math.round(waiting.Fuel), 'the fuel on board')
      assert.equal((await rowOf(queued.FleetID).innerText()).includes('Refuel from colony queued'), true, 'the queued refuel')
      assert.equal((await rowOf(waiting.FleetID).innerText()).includes('Refuel from colony queued'), false, 'no refuel queued')
      assert.equal(await rowOf(waiting.FleetID).locator('[data-standing-payment="none"]').count(), 1, 'no payment')
      assert.equal(await rowOf(other.FleetID).locator('[data-standing-payment]').count(), 0, 'no payment shown for another order')
    },
  },
]

const FAULTS = [
  { name: 'a timer of 0 is marked', file: 'src/renderer/utilities/jump-shock.js', from: 'timer > 0 ? { state', to: 'timer >= 0 ? { state', fails: ['shock-clear-unmarked'] },
  { name: 'the timer needs more than a minute', file: 'src/renderer/utilities/jump-shock.js', from: 'timer > 0 ? { state', to: 'timer > 100 ? { state', fails: ['shock-marked'] },
  { name: 'the body is shown whatever the stored body', file: 'src/renderer/utilities/order-bodies.js', from: '(order.DestinationType === SYSTEM_BODY_DESTINATION && order.DestinationID !== body.SystemBodyID)', to: 'false', fails: ['stop-body-none'] },
  { name: 'the colony is shown in place of its body', file: 'src/renderer/utilities/order-bodies.js', from: 'return body.name\n', to: 'return String(order.PopulationID)\n', fails: ['stop-body-shown'] },
  { name: 'every standing fleet is on the contract', file: 'src/renderer/utilities/civilian-contract.js', from: 'order.id === CIVILIAN_CONTRACT_ORDER', to: 'order.id > 0', fails: ['contract-listed', 'contract-filter'] },
  { name: 'payment is shown for every fleet', file: 'src/renderer/utilities/civilian-contract.js', from: "payment: contract ? (lineFiltered ? 'none' : 'unknown') : null", to: "payment: 'none'", fails: ['contract-fuel-payment'] },
  { name: 'an absent ignore flag reads as waiting', file: 'src/renderer/utilities/civilian-contract.js', from: ": fleet.IgnoreStanding === null ? 'unknown' : queued", to: ': queued', fails: ['contract-unknowns'] },
  { name: 'payment is none without the shipping-line flag', file: 'src/renderer/utilities/civilian-contract.js', from: "(lineFiltered ? 'none' : 'unknown')", to: "'none'", fails: ['contract-unknowns'] },
  { name: 'a fleet without ships has unknown fuel', file: 'src/renderer/utilities/civilian-contract.js', from: 'case when count(*) = 0 then 0 when', to: 'case when', fails: ['contract-unknowns'] },
  { name: 'ignoring is not read', file: 'src/renderer/utilities/civilian-contract.js', from: "fleet.IgnoreStanding === true ? 'ignored'", to: "false ? 'ignored'", fails: ['contract-status'] },
]

const main = async () => {
  const { startPageServer } = require('./lib/page-server')
  const copy = await plantedSave()
  const standing = await standingTruth(copy.file)
  // The module's row logic is run from the same text the page is served, so a planted fault reaches it.
  let served = {}
  const rowsOf = async (fleets, options) => (await loadUtilities(['civilian-contract'], { sources: served }))['civilian-contract'].standingRows(fleets, options)
  const server = await startPageServer({ save: copy.file })
  const chrome = await require('playwright').chromium.launch()
  let total = 0
  let failed = 0

  const observe = async () => {
    const context = await chrome.newContext({ viewport: { width: 1920, height: 1080 } })

    try {
      const { page } = await openRoute(context, server.url, { game: FIXTURE.gameName, race: FIXTURE.raceName, ...IDS, route: '/hauling' })

      await settled(page, { limit: 120000 })
      await page.locator('[data-hauling-fleets] tbody tr').first().waitFor({ timeout: 120000 })
      await showAll(page, '[data-hauling-fleets]')

      return await runChecks(checks(copy.truth, standing), { page, rowsOf })
    } finally {
      await context.close()
    }
  }
  const report = (ok, line) => {
    total += 1
    failed += ok ? 0 : 1
    console.log(`${ok ? 'PASS' : 'FAIL'}  ${line}`)
  }

  try {
    await server.warm(chrome, { routes: ['/hauling'] })

    const head = await observe()

    head.forEach((result) => report(result.ok, `${result.id}: ${result.name}${result.ok ? '' : ` (${result.detail})`}`))

    if (mutating()) {
      for (const fault of FAULTS) {
        const text = patched(fault.file, fs.readFileSync(path.join(root, fault.file), 'utf8'), fault.from, fault.to)

        server.replace(fault.file, text)
        served = { [path.basename(fault.file, '.js')]: text }

        const results = await observe()

        report(caughtBy(judged(results, fault.name), fault.fails, fault), `fault caught: ${fault.name}`)
        server.replace(fault.file, null)
        served = {}
        await server.reset()
      }
    }
  } finally {
    await chrome.close()
    await server.stop()
    fs.rmSync(copy.folder, { recursive: true, force: true })
  }

  console.log(`${total - failed} of ${total} checks passed`)
  process.exit(failed ? 1 : 0)
}

main().catch((error) => {
  console.error(error)
  process.exit(2)
})
