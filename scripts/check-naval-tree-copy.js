/*
  Checks Ctrl-C on the naval tree of the Commanders page (src/renderer/pages/commanders.vue, src/renderer/utilities/naval-tree-copy.js) as a browser draws it: the page is served over a copy of the fixture save, a row is selected by a click or by the keyboard, Control+C is pressed and the system clipboard is read back.

  Run: bun scripts/check-naval-tree-copy.js [--no-mutations]

  The expected names come from SQL written here over the planted copy of the save, never from the module:
  - copies-each-kind: the name of an admin command, of a fleet and of a ship, each selected by a click on a cell other than its name, is what the clipboard then holds, equal to the stored column;
  - copies-by-keyboard: a name reached by the keyboard focus alone, with no click, copies;
  - copies-raw-name: a fleet named with leading and trailing spaces and a doubled space copies exactly as stored, with no trimming, decoration or indent;
  - copies-selected-only: after one row is selected and then another, the clipboard holds the second row's name;
  - unnamed-copies-nothing: a fleet whose stored name is empty leaves the clipboard as it was and shows no invented name.
  Planted faults are served in place of the module and must each fail the check they name by a value: a copy of the trimmed name, of the row's path and of an invented name for an unnamed row.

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
const { HarnessError } = require('./lib/browser-observe')
const { FIXTURE } = require('./lib/fixtures')

const root = path.resolve(__dirname, '..')
const MODULE = 'src/renderer/utilities/naval-tree-copy.js'
const IDS = { GameID: FIXTURE.gameId, RaceID: FIXTURE.raceId }
const SENTINEL = `sentinel text of the naval tree copy check ${process.pid}`
const ODD_NAME = '  Odd  name — kept  '

const run = (raw, sql) => new Promise((resolve, reject) => raw.run(sql, (error) => (error ? reject(error) : resolve())))
const all = (raw, sql) => new Promise((resolve, reject) => raw.all(sql, (error, rows) => (error ? reject(error) : resolve(rows))))

// A copy of the fixture with two fleets of the race renamed (one oddly spaced, one empty), and the stored names of an admin command, two ordinary fleets and two ships, read back.
const plantedSave = async () => {
  const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'ae-naval-copy-'))
  const file = path.join(folder, 'save.db')

  fs.copyFileSync(path.join(root, FIXTURE.file), file)

  const raw = await new Promise((resolve, reject) => {
    const database = new sqlite3.Database(file, (error) => (error ? reject(error) : resolve(database)))
  })

  try {
    const own = (table) => `${table}.GameID = ${IDS.GameID} and ${table}.RaceID = ${IDS.RaceID}`
    const fleets = await all(raw, `select FleetID from FCT_Fleet where ${own('FCT_Fleet')} and ShippingLine = 0 order by FleetID limit 4`)

    if (fleets.length < 4) {
      throw new Error('the fixture lacks four fleets of the race to read and rename')
    }

    const [odd, empty] = [fleets[2].FleetID, fleets[3].FleetID]

    await run(raw, `update FCT_Fleet set FleetName = '${ODD_NAME}' where FleetID = ${odd}`)
    await run(raw, `update FCT_Fleet set FleetName = '' where FleetID = ${empty}`)

    const command = await all(raw, `select NavalAdminCommandID as id, AdminCommandName as name from FCT_NavalAdminCommand where ${own('FCT_NavalAdminCommand')} and AdminCommandName <> '' order by NavalAdminCommandID limit 1`)
    const named = await all(raw, `select FleetID as id, FleetName as name from FCT_Fleet where FleetID in (${fleets[0].FleetID}, ${fleets[1].FleetID}) order by FleetID`)
    const ships = await all(raw, `select ShipID as id, ShipName as name from FCT_Ship where ${own('FCT_Ship')} and FleetID in (select FleetID from FCT_Fleet where ${own('FCT_Fleet')} and ShippingLine = 0) and ShipName <> '' order by ShipID limit 2`)

    if (command.length !== 1 || ships.length !== 2) {
      throw new Error('the fixture lacks an admin command or two ships of the race')
    }

    return { folder, file, truth: { command: command[0], fleets: named, ships, odd: { id: odd, name: ODD_NAME }, empty: { id: empty } } }
  } finally {
    await new Promise((resolve) => raw.close(resolve))
  }
}

// A row is keyed by its path of ids from the top (`command:1/fleet:2`), so an entry is found by the last step of its path.
const rowOf = (page, key) => page.locator(`[data-structure-name="${key}"], [data-structure-name$="/${key}"]`)

// The table shows 25 rows to a page: the page of the row is worked out from the page's own rows and the footer is paged to it, as a player does.
const reveal = async (page, key) => {
  const target = await page.evaluate((wanted) => {
    const rows = window.$app.$route.matched[0].instances.default.structureRows
    const at = rows.findIndex((row) => row.key === wanted || row.key.endsWith(`/${wanted}`))

    return at < 0 ? null : Math.floor(at / 25) + 1
  }, key)

  if (target === null) {
    throw new HarnessError(`the tree has no row ${key}`)
  }

  for (let guard = 0; guard < 80; guard++) {
    const shown = await page.locator('[data-structure-table] .v-data-footer__pagination').innerText()
    const current = Math.floor((Number.parseInt(shown.replace(/[^\d]*(\d[\d,]*).*/s, '$1').replace(/,/g, ''), 10) - 1) / 25) + 1

    if (current === target) {
      return
    }

    await page.locator(`[data-structure-table] .v-data-footer__icons-${current < target ? 'after' : 'before'} button`).click()
    await page.waitForTimeout(40)
  }

  throw new HarnessError(`the footer did not reach the page of ${key}`)
}

// Selects a row by a click on its holder cell, then presses Control+C.
const copyByClick = async (page, key) => {
  await reveal(page, key)
  await page.evaluate((text) => navigator.clipboard.writeText(text), SENTINEL)
  await rowOf(page, key).locator('xpath=ancestor::tr').locator('[data-structure-holder]').click()
  await page.keyboard.press('Control+C')
  await page.waitForTimeout(150)

  return page.evaluate(() => navigator.clipboard.readText())
}

const prepared = async (context, server) => {
  const { page } = await openRoute(context, server.url, { game: FIXTURE.gameName, race: FIXTURE.raceName, ...IDS, route: '/commanders' })

  await page.locator('[data-structure-name]').first().waitFor({ timeout: 60000 })

  return page
}

const checks = (truth) => [
  {
    id: 'copies-each-kind',
    name: 'Ctrl-C copies the stored name of an admin command, a fleet and a ship',
    run: async ({ page }) => {
      assert.equal(await copyByClick(page, `command:${truth.command.id}`), truth.command.name, 'the admin command')
      assert.equal(await copyByClick(page, `fleet:${truth.fleets[0].id}`), truth.fleets[0].name, 'the fleet')
      assert.equal(await copyByClick(page, `ship:${truth.ships[0].id}`), truth.ships[0].name, 'the ship')
    },
  },
  {
    id: 'copies-by-keyboard',
    name: 'a name focused by the keyboard alone is copied',
    run: async ({ page }) => {
      await page.evaluate((text) => navigator.clipboard.writeText(text), SENTINEL)
      await reveal(page, `ship:${truth.ships[1].id}`)
      await rowOf(page, `ship:${truth.ships[1].id}`).focus()
      await page.keyboard.press('Control+C')
      await page.waitForTimeout(150)
      assert.equal(await page.evaluate(() => navigator.clipboard.readText()), truth.ships[1].name)
    },
  },
  {
    id: 'copies-raw-name',
    name: 'the name is copied exactly as stored',
    run: async ({ page }) => {
      assert.equal(await copyByClick(page, `fleet:${truth.odd.id}`), truth.odd.name)
    },
  },
  {
    id: 'copies-selected-only',
    name: 'only the selected row is copied',
    run: async ({ page }) => {
      await copyByClick(page, `fleet:${truth.fleets[0].id}`)
      assert.equal(await copyByClick(page, `fleet:${truth.fleets[1].id}`), truth.fleets[1].name)
    },
  },
  {
    id: 'unnamed-copies-nothing',
    name: 'a row without a stored name copies nothing',
    run: async ({ page }) => {
      assert.equal(await copyByClick(page, `fleet:${truth.empty.id}`), SENTINEL)
    },
  },
]

const FAULTS = [
  { name: 'trimmed name', from: 'text: row.Name }', to: 'text: row.Name.trim() }', fails: ['copies-raw-name'] },
  { name: 'path instead of name', from: 'text: row.Name }', to: 'text: row.Path }', fails: ['copies-each-kind'] },
  { name: 'invented name for an unnamed row', from: "{ state: 'unnamed', text: null }", to: "{ state: 'ready', text: '—' }", fails: ['unnamed-copies-nothing'] },
]

const main = async () => {
  const { startPageServer } = require('./lib/page-server')
  const copy = await plantedSave()
  const server = await startPageServer({ save: copy.file })
  const chrome = await require('playwright').chromium.launch()
  const original = fs.readFileSync(path.join(root, MODULE), 'utf8')
  let total = 0
  let failed = 0

  const observe = async () => {
    const context = await chrome.newContext({ viewport: { width: 1920, height: 1080 }, permissions: ['clipboard-read', 'clipboard-write'] })

    try {
      const page = await prepared(context, server)

      return await runChecks(checks(copy.truth), { page })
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
    await server.warm(chrome, { routes: ['/commanders'] })

    const head = await observe()

    head.forEach((result) => report(result.ok, `${result.id}: ${result.name}${result.ok ? '' : ` (${result.detail})`}`))

    if (mutating()) {
      for (const fault of FAULTS) {
        server.replace(MODULE, patched(MODULE, original, fault.from, fault.to))

        const results = await observe()

        report(caughtBy(judged(results, fault.name), fault.fails, fault), `fault caught: ${fault.name}`)
        server.replace(MODULE, null)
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
