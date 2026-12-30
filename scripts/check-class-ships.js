/*
  Checks the Ships of this class section of the Class Planner (src/renderer/components/planner/class/PlanShips.vue): what it lists against SQL, and that a late read of another class, race or save never lands.

  Run: bun scripts/check-class-ships.js

  - The read: for every class of every played race in the line saves, the ships the section takes from the runtime adapter are the ones SQL counts for that race and class, each once.
  - The section, in a browser: each row of four classes shows the stored supplies and crew, and the clocks as the game time less the stored dates (years of 365 days, months of 30). Class 76210 has three clocks and several stocks, 63034 has 386 ships.
  - The failure cell is a rate, "Not tested" or "Unknown" as the save's overhaul option, tow, yard task and class type say.
  - On a copy of a save with one class made a copy of a Swarm class, its ships are not tested and the section, the maintenance locations of /logistics and the fallback policy of /survey-progress say that they are exempt.
  - The ships are read once for a class, and not again for an edit of the plan. A failed read says so, and its retry lists the ships.
  - A read is held back with its real answer in hand while the class, race or save changes, and is let through afterwards.

  The oracle is SQL on the saves and that arithmetic, never the app's modules. Prints `N of N class ships checks passed`; a failed check sets exit code 1.
*/
const fs = require('fs')
const os = require('os')
const path = require('path')
const { Database } = require('bun:sqlite')
const { chromium } = require('playwright')
const assert = require('./lib/bounded-assert')
const { FIXTURE, LINE_SAVE_FILES, PLAYED, PLAYED_NEXT } = require('./lib/fixtures')
const { startPageServer } = require('./lib/page-server')
const { openRoute } = require('./lib/app-page')
const { observe } = require('./lib/browser-observe')

const LIMIT = 60000
const MANY = 63034
const SMALL = 76207
// One class for each held read: the app keeps the answers of a save, so a class that was read before asks for nothing.
const OTHER = 76210
const TOWED = 76206
const OF_RACE = 76212
const OF_SAVE = 76199
const NO_SHIPS = 76211
const OTHER_RACE = 910
const YEAR = 31536000
const MONTH = 2592000

// A copy of the save with `SMALL` copied from a class of the other race, which is made the Swarm.
const plantSwarm = (folder) => {
  const file = path.join(folder, 'swarm.db')

  fs.copyFileSync(path.resolve(__dirname, '..', PLAYED.file), file)
  const db = new Database(file)

  assert.ok(db.query('update FCT_Race set SpecialNPRID = 2 where GameID = ? and RaceID = ?').run(PLAYED.gameId, OTHER_RACE).changes === 1)
  assert.ok(db.query('update FCT_ShipClass set OtherRaceClassID = (select min(ShipClassID) from FCT_ShipClass where GameID = ? and RaceID = ?) where ShipClassID = ?').run(PLAYED.gameId, OTHER_RACE, SMALL).changes === 1)
  const names = db.query('select ShipName from FCT_Ship where GameID = ? and RaceID = ? and ShipClassID = ? order by ShipID').all(PLAYED.gameId, PLAYED.raceId, SMALL).map((row) => row.ShipName)

  db.close()

  return { file, names }
}

const openSave = (file) => new Database(path.resolve(__dirname, '..', file), { readonly: true })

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

// The rows of a class as the section should write them, by ship id. The app separates thousands with an apostrophe, which `shown` takes out.
const stored = (save, race, shipClass) => {
  const db = openSave(save.file)
  const rows = db.query('select s.ShipID, s.CurrentMaintSupplies, s.CurrentCrew, c.MaintSupplies, c.Crew, c.PlannedDeployment, g.GameTime - s.LastOverhaul as Clock, g.GameTime - s.LastShoreLeave as Away from FCT_Ship s join FCT_ShipClass c on c.ShipClassID = s.ShipClassID join FCT_Game g on g.GameID = s.GameID where s.GameID = ? and s.RaceID = ? and s.ShipClassID = ?').all(save.gameId, race, shipClass)

  db.close()

  return Object.fromEntries(rows.map((row) => [row.ShipID, [row.Clock / YEAR, row.CurrentMaintSupplies, row.MaintSupplies, row.Away / MONTH, row.PlannedDeployment, row.CurrentCrew, row.Crew]]))
}

const shown = (page) => page.locator('[data-ship]').evaluateAll((list) => list.map((row) => {
  const numbers = (cell) => row.querySelector(`[data-cell="${cell}"]`).innerText.split('\n')[0].split(' of ').map((text) => Number(text.replace(/[^\d.-]/g, '') || NaN))

  return [row.dataset.ship, [...numbers('clock'), ...numbers('supplies'), ...numbers('deployment'), ...numbers('crew')]]
}))

// Half of the last digit each figure is written with.
const ROUNDING = [0.005, 0.5, 0.5, 0.05, 0.05, 0.5, 0.5]

const lists = async (page, wanted) => {
  const ids = Object.keys(wanted).sort()

  await page.waitForFunction((expected) => JSON.stringify([...document.querySelectorAll('[data-ship]')].map((row) => row.dataset.ship).sort()) === expected, JSON.stringify(ids), { timeout: LIMIT }).catch(() => {})
  const rows = await shown(page)

  assert.deepEqual(rows.map(([id]) => id).sort(), ids)
  rows.forEach(([id, figures]) => figures.forEach((figure, index) => assert.ok(Math.abs(figure - wanted[id][index]) <= ROUNDING[index] + 1e-9, `ship ${id}, figure ${index}: ${figure} is not ${wanted[id][index]}`)))
}

// What the failure cell of each ship should say. A game with overhauls switched off tests no ship, how a towed ship is maintained is not known, and a ship in a running yard task or of a commercial class is not tested.
const failures = (save, race, shipClass) => {
  const db = openSave(save.file)
  const rows = db.query('select s.ShipID, g.NoOverhauls, s.TractorParentShipID as Tug, c.Commercial, c.BaseFailureChance * (g.GameTime - s.LastOverhaul) / ? as Rate, (select count(*) from FCT_ShipyardTask t where t.GameID = s.GameID and t.ShipID = s.ShipID and t.Paused = 0) as Tasks from FCT_Ship s join FCT_ShipClass c on c.ShipClassID = s.ShipClassID join FCT_Game g on g.GameID = s.GameID where s.GameID = ? and s.RaceID = ? and s.ShipClassID = ?').all(YEAR, save.gameId, race, shipClass)

  db.close()

  return Object.fromEntries(rows.map((row) => [row.ShipID, row.NoOverhauls ? 'untested' : row.Tug > 0 ? 'unknown' : row.Tasks || row.Commercial ? 'untested' : row.Rate]))
}

// The words of an untested or unknown cell carry no figure, and the count of each kind is the one expected, so a class that stops being a witness fails.
const showsFailures = async (page, wanted, kinds) => {
  const cells = await page.locator('[data-ship]').evaluateAll((list) => list.map((row) => { const cell = row.querySelector('[data-failure]'); return [row.dataset.ship, cell.dataset.failure, cell.innerText.trim()] }))
  const seen = { rate: 0, untested: 0, unknown: 0 }

  assert.deepEqual(cells.map(([id]) => id).sort(), Object.keys(wanted).sort())
  cells.forEach(([id, state, text]) => {
    const rate = typeof wanted[id] === 'number'

    assert.equal(state, rate ? 'rate' : wanted[id], `ship ${id}`)
    if (rate) assert.ok(Math.abs(Number(text.replace(/[^\d.]/g, '') || NaN) - wanted[id]) <= 0.05 + 1e-9, `ship ${id}: ${text} is not ${wanted[id]}`)
    else assert.ok(!/\d/.test(text) && text !== '', `ship ${id}: ${text}`)
    seen[state]++
  })
  assert.deepEqual(seen, { rate: 0, untested: 0, unknown: 0, ...kinds })
}

const dateOf = (save) => {
  const db = openSave(save.file)
  const { StartYear, GameTime } = db.query('select StartYear, GameTime from FCT_Game where GameID = ?').get(save.gameId)

  db.close()

  return new Date(Date.UTC(StartYear, 0, 1) + GameTime * 1000).toISOString().slice(0, 10)
}

const showsDate = async (page, save) => assert.equal(((await page.locator('[data-plan="ships-date"]').innerText()).match(/\d{4}-\d\d-\d\d/) || [])[0], dateOf(save))

const isShipRead = (route, id) => {
  const sql = String(route.request().postDataJSON().sql)

  return sql.includes(`FCT_ShipClass.ShipClassID in (${id})`) && sql.includes('CurrentMaintSupplies')
}

// Counts the reads the section asks its reader for from now on.
const countReads = (page) => page.evaluate(() => {
  let section = document.querySelector('[data-section="class-planner.ships"]').__vue__

  while (section.$options.name !== 'PlanShips') section = section.$parent
  const reader = section.$_reader
  const { read } = reader

  window.__shipReads = 0
  reader.read = function (...given) {
    window.__shipReads++

    return read.apply(this, given)
  }
})
const reads = (page) => page.evaluate(() => window.__shipReads)

const pickClass = (page, id) => page.evaluate((wanted) => window.$app.$route.matched[0].instances.default.enter({ kind: 'class', id: wanted }), id)

const main = async () => {
  const { loadShipRuntime } = await import('../src/renderer/utilities/ship-runtime')

  await check('read: every own ship of each class of the line saves is listed once, and no other', async () => {
    let ships = 0

    for (const file of LINE_SAVE_FILES) {
      const db = openSave(`saves/${file}`)
      const database = { query: (sql) => Promise.resolve([db.query(sql).all()]) }

      for (const { GameID, RaceID } of db.query('select GameID, RaceID from FCT_Race where NPR = 0').all()) {
        for (const { ShipClassID } of db.query('select ShipClassID from FCT_ShipClass where GameID = ? and RaceID = ?').all(GameID, RaceID)) {
          const own = db.query('select ShipID from FCT_Ship where GameID = ? and RaceID = ? and ShipClassID = ? order by ShipID').all(GameID, RaceID, ShipClassID).map((row) => row.ShipID)
          const read = await loadShipRuntime(database, { GameID, RaceID, classIds: [ShipClassID], generation: 1 })

          assert.deepEqual(read.ships.map((ship) => ship.ShipID), own, `${file}, class ${ShipClassID}`)
          ships += own.length
        }
      }
      db.close()
    }
    console.log(`      ${ships} ships in ${LINE_SAVE_FILES.length} saves`)
    assert.ok(ships > 1000, 'too few ships were read for the check to mean anything')
  })

  const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'ae-class-ships-'))
  const swarm = plantSwarm(folder)
  const server = await startPageServer({ save: FIXTURE.file })
  const browser = await chromium.launch({ headless: true })

  try {
    await server.warm(browser, { routes: ['/class-planner'] })

    const many = await observe(browser, async ({ page: first, step }) => {
      step('a class with many ships')
      const { page } = await openRoute(first.context(), server.url, { game: FIXTURE.gameName, race: FIXTURE.raceName, GameID: FIXTURE.gameId, RaceID: FIXTURE.raceId, route: `/class-planner?class=${MANY}` })

      await check('many: every ship of the class has one row with the stored figures', () => lists(page, stored(FIXTURE, FIXTURE.raceId, MANY)))
      await check('many: no ship is tested in a game with overhauls switched off', () => showsFailures(page, failures(FIXTURE, FIXTURE.raceId, MANY), { untested: 386 }))
      await check('many: the date is the one of the save', () => showsDate(page, FIXTURE))
    })

    await server.useSave(swarm.file)
    const left = await observe(browser, async ({ page: first, step }) => {
      step('a class copied from the Swarm')
      const { page } = await openRoute(first.context(), server.url, { game: PLAYED.gameName, race: 'United Earth Federation', GameID: PLAYED.gameId, RaceID: PLAYED.raceId, route: `/class-planner?class=${SMALL}` })
      const small = stored(PLAYED, PLAYED.raceId, SMALL)

      await check('swarm: the ships keep their stored figures, and none is tested', async () => {
        await lists(page, small)
        await showsFailures(page, Object.fromEntries(Object.keys(small).map((id) => [id, 'untested'])), { untested: swarm.names.length })
      })
      await check('swarm: the section names the reason, and the estimate of the saved class says the same as the table', async () => {
        assert.equal(await page.locator('[data-plan="ships-failures"] [data-exempt]').getAttribute('data-exempt'), String(swarm.names.length))
        assert.deepEqual(await page.locator('[data-estimate]').evaluateAll((list) => list.map((cell) => cell.dataset.state || null)), ['untested', 'untested', null])
      })
      await page.evaluate(() => window.$app.$router.push('/logistics?view=maintenance', () => {}, () => {}))

      await check('swarm: the maintenance locations name the ships left out and the reason', async () => {
        const line = page.locator('[data-maintenance-skipped]')
        const text = await line.innerText({ timeout: LIMIT })

        swarm.names.forEach((name) => assert.ok(text.includes(name), `${name} is not in: ${text}`))
        assert.equal(await line.getAttribute('data-maintenance-skipped'), String(swarm.names.length))
      })
      await page.evaluate(() => window.$app.$router.push('/survey-progress', () => {}, () => {}))
      await check('swarm: the fallback policy of a survey fleet advises no overhaul for such a ship, and says that the one its rules order does not end', async () => {
        await page.getByRole('button', { name: 'Fallback policy for Geo 1', exact: true }).click({ timeout: LIMIT })
        const line = page.locator('[data-exempt]')

        await line.waitFor({ timeout: LIMIT })
        assert.deepEqual([await line.locator('..').locator('[data-life]').count(), await line.locator('[data-endless]').count()], [0, 1])
      })
    })

    await server.useSave(PLAYED.file)

    const REFUSED = 'the read of the ships was refused'
    const failed = await observe(browser, async ({ page: first, step }) => {
      step('a failed read')
      const { page } = await openRoute(first.context(), server.url, { game: PLAYED.gameName, race: 'United Earth Federation', GameID: PLAYED.gameId, RaceID: PLAYED.raceId, route: `/class-planner?class=${SMALL}` })
      let refuse = true

      await page.route('**/__aurora-db/query', (route) => (refuse && isShipRead(route, TOWED) ? route.fulfill({ status: 500, contentType: 'application/json', body: JSON.stringify({ error: REFUSED }) }) : route.continue()))
      await pickClass(page, TOWED)
      const alert = page.locator('[data-section="class-planner.ships"] .v-alert')

      await check('failed: the read that failed is named and no ship is listed', async () => {
        await alert.waitFor({ timeout: LIMIT })
        assert.ok((await alert.innerText()).includes(REFUSED))
        assert.equal(await page.locator('[data-ship]').count(), 0)
      })
      refuse = false
      await alert.getByRole('button').click()
      await check('failed: the retry lists the ships', () => lists(page, stored(PLAYED, PLAYED.raceId, TOWED)))
      await check('towed: the rate of the towed ship is unknown, and the others of the commercial class are not tested', () => showsFailures(page, failures(PLAYED, PLAYED.raceId, TOWED), { untested: 6, unknown: 1 }))
    })

    const played = await observe(browser, async ({ page: first, step }) => {
      step('a smaller class')
      const { page } = await openRoute(first.context(), server.url, { game: PLAYED.gameName, race: 'United Earth Federation', GameID: PLAYED.gameId, RaceID: PLAYED.raceId, route: `/class-planner?class=${SMALL}` })
      const small = stored(PLAYED, PLAYED.raceId, SMALL)
      const section = page.locator('[data-section="class-planner.ships"]')

      await check('small: each ship has the stored figures', () => lists(page, small))
      await check('small: the failure rate is the stored rate of the class times the clock', () => showsFailures(page, failures(PLAYED, PLAYED.raceId, SMALL), { rate: 4 }))
      await check('small: the estimate is the stored class at a clock of 1 year', async () => {
        const db = openSave(PLAYED.file)
        const { rate, supplies } = db.query('select BaseFailureChance as rate, MaintSupplies as supplies from FCT_ShipClass where ShipClassID = ?').get(SMALL)
        const figure = async (selector) => Number((await page.locator(selector).innerText()).replace(/[^\d.]/g, ''))

        db.close()
        assert.ok(Math.abs(await figure('[data-estimate="failureRate"] .plan-figure') - rate) <= 0.05)
        assert.equal(await figure('[data-estimate="msp"] .plan-figure'), supplies)
      })
      await check('sort: the supplies order the rows by the stored supplies', async () => {
        await page.locator('[data-plan="ships"] th', { hasText: 'Supplies' }).click()
        const supplies = Object.values(small).map((row) => row[1]).sort((a, b) => a - b)

        await page.waitForFunction((least) => Number(document.querySelector('[data-ship] [data-cell="supplies"]').innerText.split(' of ')[0].replace(/\D/g, '')) === least, supplies[0], { timeout: LIMIT }).catch(() => {})
        assert.deepEqual((await shown(page)).map(([, figures]) => figures[1]), supplies)
      })
      await countReads(page)
      await check('alternatives: nine layers of armour on the alternative leave the section as it was', async () => {
        const size = () => page.locator('[data-tile="size"]').innerText()
        const [before, hull] = [await section.innerText(), await size()]

        await page.locator('[data-plan-field="layers"] input, input[data-plan-field="layers"]').first().fill('9')
        await page.waitForFunction((text) => document.querySelector('[data-tile="size"]').innerText !== text, hull, { timeout: LIMIT })
        assert.equal(await section.innerText(), before)
      })
      await check('reads: neither the armour, a plan name nor a selected fit reads the ships again', async () => {
        await page.locator('[data-planner="name"] input, input[data-planner="name"]').first().pressSequentially(' two')
        await page.locator('[data-fit-choice]').first().click()
        await page.waitForTimeout(300)
        assert.equal(await reads(page), 0)
      })

      // Holds the next read of the ships of a class with its answer in hand, until `release`.
      let hold = null

      await page.route('**/__aurora-db/query', async (route) => {
        if (!hold || hold.taken || !isShipRead(route, hold.id)) return route.continue()
        const held = hold

        held.taken = true
        const response = await route.fetch()

        held.arrived()
        await held.gate
        await route.fulfill({ response }).catch(() => {})
        held.done()
      })
      const holdRead = (id) => {
        const held = { id, taken: false }

        held.reached = new Promise((resolve, reject) => {
          const late = setTimeout(() => reject(new Error(`no read of class ${id} was seen`)), LIMIT)

          held.arrived = () => {
            clearTimeout(late)
            resolve()
          }
        })
        held.gate = new Promise((resolve) => { held.release = resolve })
        held.finished = new Promise((resolve) => { held.done = resolve })
        hold = held

        return held
      }
      const letThrough = async (held) => {
        held.release()
        await held.finished
        await page.waitForTimeout(500)
      }

      step('a quick change of class')
      const byClass = holdRead(OTHER)

      await pickClass(page, OTHER)
      await byClass.reached
      await check('reads: another class reads its ships once', async () => assert.equal(await reads(page), 1))
      await check('class: the ships of the class before are gone while the next are read', async () => assert.equal(await page.locator('[data-ship]').count(), 0))
      await pickClass(page, SMALL)
      await lists(page, small)
      await letThrough(byClass)
      await check('class: a late answer for the class before does not land', () => lists(page, small))

      step('ships with several clocks')
      await pickClass(page, OTHER)
      await check('aged: each ship has the stored figures', () => lists(page, stored(PLAYED, PLAYED.raceId, OTHER)))
      await check('aged: each ship has the rate of its own clock', () => showsFailures(page, failures(PLAYED, PLAYED.raceId, OTHER), { rate: 6 }))
      await check('aged: the date is the one of the save', () => showsDate(page, PLAYED))

      step('a class without ships and a blank hull')
      await pickClass(page, NO_SHIPS)
      await check('none: a class without ships says so', () => page.locator('[data-plan="ships-none"]').waitFor({ timeout: LIMIT }))
      await pickClass(page, null)
      await check('blank: a blank hull says that no saved class is chosen', () => page.locator('[data-plan="ships-blank"]').waitFor({ timeout: LIMIT }))

      step('a change of race')
      const byRace = holdRead(OF_RACE)

      await pickClass(page, OF_RACE)
      await byRace.reached
      await page.evaluate((race) => window.$app.$store.commit('setRace', race), { RaceID: OTHER_RACE, NPR: true, SpecialNPRID: 0 })
      await page.locator('[data-plan="ships-blank"]').waitFor({ timeout: LIMIT })
      await letThrough(byRace)
      await check('race: a late answer for the race before does not land', async () => {
        assert.equal(await page.locator('[data-ship]').count(), 0)
        await page.locator('[data-plan="ships-blank"]').waitFor({ timeout: LIMIT })
      })

      step('a change of save')
      await page.evaluate((race) => window.$app.$store.commit('setRace', race), { RaceID: PLAYED.raceId, NPR: false, SpecialNPRID: 0 })
      await page.waitForFunction((race) => { const planner = window.$app.$route.matched[0].instances.default; return planner.planContext && planner.planContext.source.raceId === race && planner.work }, PLAYED.raceId, { timeout: LIMIT })
      const bySave = holdRead(OF_SAVE)

      await pickClass(page, OF_SAVE)
      await bySave.reached
      await server.useSave(PLAYED_NEXT.file)
      await page.evaluate(() => window.$app.$store.dispatch('renew', { storagePath: window.$app.$store.state.databasePath }))
      const later = stored(PLAYED_NEXT, PLAYED_NEXT.raceId, OF_SAVE)

      await check('save: the class shows the ships of the new save', () => lists(page, later))
      await check('save: the date is the one of the new save', () => showsDate(page, PLAYED_NEXT))
      await letThrough(bySave)
      await check('save: a late answer from the save before does not land', () => lists(page, later))
    })

    await check('the page raises no error beside the refused read', () => {
      assert.deepEqual([many.error, left.error, played.error, failed.scene], [null, null, null, null])
      assert.deepEqual(failed.unexpected.filter((text) => !text.includes(REFUSED)), [])
    })
  } finally {
    await browser.close()
    await server.stop()
    fs.rmSync(folder, { recursive: true, force: true })
  }

  console.log(`${passed} of ${checks} class ships checks passed`)
}

main().catch((error) => {
  console.error(error)
  process.exitCode = 2
}).finally(() => process.exit())
