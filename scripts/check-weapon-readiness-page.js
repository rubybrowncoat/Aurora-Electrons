/*
  Uses Weapon Readiness in a browser over copies of two saves of one campaign: the links of Warnings and the Deployment Planner are followed, a fleet and a ship are picked from their menus and met again, links that name what the save does not hold are opened, the race and the save are switched with a read still out, a fleet and a ship are gone from the later save, and reads are refused and tried again. Back and a reload are met with a fleet picked. One section alone on a custom page is met without a fleet, with one, with a fleet of its own and after a failed read.

  Run: bun scripts/check-weapon-readiness-page.js

  The oracle is SQL on the saves: which ships of a fleet have a weapon assigned, and which mount a beam weapon other than CIWS. In the copies alone a second race of the game is made one a player runs, a ship is set to open fire, and the later save loses a fleet and has a ship in another fleet. Prints `N of N weapon readiness page checks passed`; a failed check sets exit code 1, and a save that is not there is reported as skipped.
*/
const fs = require('fs')
const os = require('os')
const path = require('path')
const { Database } = require('bun:sqlite')
const { chromium } = require('playwright')
const assert = require('./lib/bounded-assert')
const { openRoute } = require('./lib/app-page')
const { observe, settled } = require('./lib/browser-observe')
const { startPageServer } = require('./lib/page-server')
const pageLoading = require('./page-loading')

const LIMIT = 60000
const SAVES = ['AuroraDB-310-spookyerol-migrated.db', 'AuroraDB-320-spookyerol-contacts.db'].map((file) => path.resolve(__dirname, '..', 'saves', file))
const RACE = { game: 'Galactic Shogunate', race: 'Galactic Shogunate', GameID: 141, RaceID: 784 }
const OTHER_RACE = 786
const ROUTE = '/weapon-readiness'
const REFUSED = 'refused by the check'
const MENU = '.v-menu__content.menuable__content__active'
const GRID = '[data-custom-grid]'
const WEAPONS = 'weapon-readiness.weapons'
const DEFENCE = 'weapon-readiness.defence'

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

// The fleets of a race whose name no other fleet has, of a few ships that all have a weapon assigned, as { id, name, ships: [{ id, name, beams }] }, those whose ships all mount beam weapons first. `beams` counts the beam weapons of the ship's class without CIWS.
const fleetsOf = (db, RaceID) => {
  const rows = db.query('select f.FleetID as id, f.FleetName as name, count(distinct s.ShipID) as ships, count(distinct w.ShipID) as armed from FCT_Fleet f join FCT_Ship s on s.FleetID = f.FleetID left join FCT_WeaponAssignment w on w.ShipID = s.ShipID where f.GameID = ? and f.RaceID = ? and (select count(*) from FCT_Fleet o where instr(o.FleetName, f.FleetName) > 0) = 1 group by f.FleetID having ships = armed and ships between 2 and 16 order by f.FleetID').all(RACE.GameID, RaceID)

  const fleets = rows.map(({ id, name }) => ({ id, name, ships: db.query('select s.ShipID as id, s.ShipName as name, (select count(*) from FCT_ClassComponent cc join FCT_ShipDesignComponents c on c.SDComponentID = cc.ComponentID where cc.ClassID = s.ShipClassID and c.BeamWeapon = 1 and c.ComponentTypeID <> 51) as beams from FCT_Ship s where s.FleetID = ? order by s.ShipID').all(id) }))
  const beams = ({ ships }) => ships.every((ship) => ship.beams > 0)

  return [...fleets.filter(beams), ...fleets.filter((fleet) => !beams(fleet))]
}
const idsOf = ({ ships }) => ships.map(({ id }) => id)
const beamsOf = ({ ships }) => idsOf({ ships: ships.filter(({ beams }) => beams > 0) })

const field = (page, name) => page.locator(`input[data-readiness-input="${name}"]`)
const pick = async (page, name, text) => {
  await field(page, name).click({ timeout: LIMIT })
  await field(page, name).fill(text)
  await page.locator(`${MENU} .v-list-item`).filter({ hasText: text }).first().click({ timeout: LIMIT })
}
// The two fields, the ships each section lists, what a section says in place of its list, and whether a link was refused.
const shown = (page) => page.evaluate(([weapons, defence]) => {
  const ships = (key) => [...document.querySelectorAll(`[data-section="${key}"] [data-ship]`)].map((element) => Number(element.getAttribute('data-ship'))).sort((a, b) => a - b)
  const value = (name) => (document.querySelector(`input[data-readiness-input="${name}"]`) || {}).value
  const revision = (selector) => (document.querySelector(selector) || {}).getAttribute ? document.querySelector(selector).getAttribute('data-revision') : null
  const scopeEl = document.querySelector('[data-scope]')

  return { fleet: value('fleet'), ship: value('ship'), weapons: ships(weapons), defence: ships(defence), empty: document.querySelectorAll('[data-readiness-empty]').length, failed: document.querySelectorAll('[data-section] .v-alert').length, notices: [...document.querySelectorAll('[data-notice]')].map((element) => element.getAttribute('data-notice')), refused: Boolean(document.querySelector('[data-readiness-message]')), revisions: [revision('[data-weapon-checklist]'), revision('[data-defence-capacity]')], increment: scopeEl ? scopeEl.getAttribute('data-increment') : null }
}, [WEAPONS, DEFENCE])
const ready = (page) => settled(page, { limit: LIMIT, loading: pageLoading })

const shows = async (page, fleet, ship = null) => {
  const state = await shown(page)

  assert.ok(state.fleet.startsWith(fleet.name), `the fleet field names ${state.fleet}`)
  assert.ok(ship ? state.ship.startsWith(ship.name) : state.ship === '', `the ship field names ${state.ship}`)
  const listed = { ships: ship ? [ship] : fleet.ships }

  assert.deepStrictEqual([state.weapons, state.defence, state.empty, state.failed], [idsOf(listed), beamsOf(listed), 0, 0])
  assert.strictEqual(state.increment, '5')
  assert.ok(state.revisions[0] && state.revisions[0] === state.revisions[1], `revisions diverge: ${JSON.stringify(state.revisions)}`)
  if (beamsOf(listed).length) assert.deepStrictEqual(state.notices, [])
}
const NOTHING = { fleet: '', ship: '', weapons: [], defence: [], empty: 2, failed: 0, notices: [], refused: false, revisions: [null, null], increment: null }

const main = async () => {
  const absent = SAVES.filter((file) => !fs.existsSync(file))

  if (absent.length) {
    absent.forEach((file) => console.log(`SKIP ${path.basename(file)}: the save is not there`))

    return
  }

  const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'ae-weapon-readiness-page-'))
  const copies = [SAVES[0], SAVES[1], SAVES[1]].map((_file, index) => path.join(folder, `save-${index + 1}.db`))
  let server = null
  let browser = null

  try {
    copies.forEach((copy, index) => fs.copyFileSync(index === 2 ? SAVES[1] : SAVES[index], copy))
    const [first, second, third] = copies.map((copy) => new Database(copy))
    const own = fleetsOf(first, RACE.RaceID)
    const others = fleetsOf(first, OTHER_RACE)
    const [one, two, three, four, five, gone] = own
    const [alien, alienHome] = others
    const [moved] = alien ? alien.ships : []
    const linked = two && two.ships[1]
    const removed = five && five.ships[0]

    assert.ok(gone && alienHome && moved && removed && five.ships.length >= 2, 'the saves lack a fleet the check needs')
    assert.ok([one, two, three, four, five, gone].every((fleet) => beamsOf(fleet).length === fleet.ships.length), 'a fleet the check needs has a ship without a beam weapon')
    assert.deepStrictEqual([second.query('select count(*) as ships from FCT_Ship where FleetID = ?').get(gone.id).ships > 0, second.query('select FleetID from FCT_Ship where ShipID = ?').get(moved.id)], [true, { FleetID: alien.id }], 'the later save does not hold the fleet to lose or the ship to move')
    ;[first, second, third].forEach((db) => db.run('update FCT_Race set NPR = 0 where RaceID = ?', [OTHER_RACE]))
    first.run('update FCT_FireControlAssignment set OpenFire = 1 where ShipID = ?', [linked.id])
    assert.ok(first.query('select count(*) as rows from FCT_FireControlAssignment where OpenFire = 1 and ShipID = ?').get(linked.id).rows > 0, 'the ship set to open fire has no fire control assigned')
    second.run('delete from FCT_Ship where FleetID = ?', [gone.id])
    second.run('delete from FCT_Fleet where FleetID = ?', [gone.id])
    second.run('update FCT_Ship set FleetID = ? where ShipID = ?', [alienHome.id, moved.id])
    second.run('delete from FCT_WeaponAssignment where ShipID = ?', [removed.id])
    second.run('delete from FCT_FireControlAssignment where ShipID = ?', [removed.id])
    second.run('delete from FCT_Ship where ShipID = ?', [removed.id])
    assert.deepStrictEqual(second.query('select s.FleetID, f.RaceID from FCT_Ship s join FCT_Fleet f on f.FleetID = s.FleetID where s.ShipID = ?').get(moved.id), { FleetID: alienHome.id, RaceID: OTHER_RACE })
    // Third save reuses exact GameID, RaceID and FleetID of `one`, with `two`'s ships swapped into `one` and a distinct GameTime.
    const thirdTime = third.query('select GameTime from FCT_Game where GameID = ?').get(RACE.GameID).GameTime + 500

    third.run('update FCT_Game set GameName = ?, GameTime = ? where GameID = ?', ['Reuse Check', thirdTime, RACE.GameID])
    third.run('update FCT_Ship set FleetID = ? where FleetID = ?', [two.id, one.id])
    for (const ship of two.ships) third.run('update FCT_Ship set FleetID = ? where ShipID = ?', [one.id, ship.id])
    const reusedTime = String(thirdTime)

    first.close()
    second.close()
    third.close()
    // All three copies may be opened by the page; the middleware reads the list when the server loads it (startPageServer copies copies[0] to its own temp path).
    process.env.AURORA_DB_SAVES = copies.join(path.delimiter)
    server = await startPageServer({ save: copies[0] })
    browser = await chromium.launch({ headless: true })
    await server.warm(browser, { routes: [ROUTE, '/warnings', '/deployment'] })

    const seen = await observe(browser, async ({ page: opened, step }) => {
      const context = opened.context()
      // The two reads the page and its lists make: `fleets` of the pickers and `weapons` of a fleet. `refuse` names the one answered with an error; `hold` keeps the next answer of weapons back, already fetched, until `release`. `weapons` collects what was asked of weapons.
      const reads = { refuse: '', hold: false, held: null, onHeld: null, weapons: [] }

      await context.route('**/__aurora-db/query', async (route) => {
        const body = route.request().postData() || ''
        const kind = /FCT_WeaponAssignment/.test(body) ? 'weapons' : /ShippingLine, count\(FCT_Ship\.ShipID\) as Ships/.test(body) ? 'fleets' : ''

        if (kind === 'weapons') reads.weapons.push(body)
        if (kind && reads.refuse === kind) {
          await route.fulfill({ status: 500, contentType: 'application/json', body: JSON.stringify({ error: REFUSED }) })
        } else if (kind === 'weapons' && reads.hold) {
          reads.hold = false
          reads.held = { route, response: await route.fetch() }
          reads.onHeld()
        } else {
          await route.continue()
        }
      })
      const holding = () => {
        reads.hold = true

        return new Promise((resolve, reject) => {
          const deadline = setTimeout(() => reject(new Error('no read of weapons came to be held')), LIMIT)

          reads.onHeld = () => { clearTimeout(deadline); resolve() }
        })
      }
      const release = async () => {
        const { route, response } = reads.held

        reads.held = null
        await route.fulfill({ response })
      }

      step('opening the page')
      const { page } = await openRoute(context, server.url, { ...RACE, route: ROUTE })
      const push = (target) => page.evaluate((to) => window.$app.$router.push(to, () => {}, () => {}), target)
      const query = () => page.evaluate(() => ({ path: window.$app.$route.path, ...window.$app.$route.query }))
      const visit = async (target, hook = 'input[data-readiness-input="fleet"]') => {
        await push(target)
        await page.waitForFunction((to) => window.$app.$route.path === to.split('?')[0], target, { timeout: LIMIT })
        await page.locator(hook).first().waitFor({ timeout: LIMIT })
        await ready(page)
      }
      const race = (RaceID) => page.evaluate((id) => {
        const { $store } = window.$app

        $store.commit('setRace', $store.state.empires.games.flatMap(({ Races }) => Races).find((entry) => entry.RaceID === id))
      }, RaceID)

      // The game and the race as the Empires page picks them.
      const openGame = async () => {
        await page.waitForFunction(() => window.$app && window.$app.$store.state.empires.games.length > 0, null, { timeout: LIMIT })
        await page.evaluate(({ GameID, RaceID }) => {
          const { $store } = window.$app
          const game = $store.state.empires.games.find((entry) => entry.GameID === GameID)

          $store.dispatch('changeGame', { game, race: game.Races.find((entry) => entry.RaceID === RaceID) })
        }, RACE)
        await page.waitForFunction(() => Boolean(window.$app.$store.getters.racePrefix), null, { timeout: LIMIT })
      }

      await check('no fleet is picked at first, and neither section lists a ship', async () => assert.deepStrictEqual(await shown(page), NOTHING))
      await check('a fleet picked from the menu lists its armed ships in both sections, which read the save once', async () => {
        reads.weapons = []
        await pick(page, 'fleet', one.name)
        await ready(page)
        await shows(page, one)
        assert.ok(reads.weapons.length > 0 && reads.weapons.length === new Set(reads.weapons).size, `${reads.weapons.length} reads of weapons, ${new Set(reads.weapons).size} of them different`)
      })
      await check('Back shows the fleet picked before, and after a reload the last pick is still kept', async () => {
        await pick(page, 'fleet', two.name)
        await ready(page)
        await shows(page, two)
        await page.goBack({ timeout: LIMIT })
        await page.waitForFunction((id) => window.$app.$route.query.fleet === id, String(one.id), { timeout: LIMIT })
        await ready(page)
        await shows(page, one)
        await page.reload({ timeout: LIMIT })
        await openGame()
        await visit(ROUTE)
        await shows(page, two)
      })
      await pick(page, 'fleet', one.name)
      await ready(page)

      step('the links to the page')
      await check('the open-fire row of Warnings leads to the weapons of its ship', async () => {
        await visit('/warnings?check=open-fire-ships', `[data-row="ship:${linked.id}"] [data-row-readiness]`)
        await page.locator(`[data-row="ship:${linked.id}"] [data-row-readiness]`).click({ timeout: LIMIT })
        await field(page, 'fleet').waitFor({ timeout: LIMIT })
        await ready(page)
        assert.deepStrictEqual(await query(), { path: ROUTE, fleet: String(two.id), ship: String(linked.id) })
        await shows(page, two, linked)
      })
      await check('the fleet picked before the link is still the one kept', async () => {
        await visit('/about', 'main')
        await visit(ROUTE)
        await shows(page, one)
      })
      await check('the page opened again from the navigation keeps the fleet it shows', async () => {
        await page.locator('.v-tab').filter({ hasText: 'Readiness' }).click({ timeout: LIMIT })
        await ready(page)
        await shows(page, one)
      })
      await check('a ship of the Deployment Planner leads to its weapons', async () => {
        const [ship] = three.ships
        const link = `[data-ships] tr[data-ship="${ship.id}"] [data-ship-readiness]`

        await visit(`/deployment?fleet=${three.id}`, link)
        await page.locator(link).click({ timeout: LIMIT })
        await field(page, 'fleet').waitFor({ timeout: LIMIT })
        await ready(page)
        await shows(page, three, ship)
      })
      await check('a ship picked after a link is kept together with the fleet of the link', async () => {
        const ship = three.ships[1]

        await pick(page, 'ship', ship.name)
        await visit('/about', 'main')
        await visit(ROUTE)
        await shows(page, three, ship)
      })
      await check('another fleet starts with all its ships', async () => {
        await pick(page, 'fleet', one.name)
        await ready(page)
        await shows(page, one)
      })

      step('links the save does not bear out')
      // What is of another race is refused as what the save does not have, and its name is not told.
      for (const [name, target, kind, secret = null] of [['a fleet the save does not have', '?fleet=99999999', 'fleet'], ['a fleet of another race', `?fleet=${alien.id}`, 'fleet', alien.name], ['a ship of another fleet', `?fleet=${two.id}&ship=${three.ships[0].id}`, 'moved'], ['a ship of another race', `?fleet=${two.id}&ship=${moved.id}`, 'ship', moved.name], ['a ship the save does not have', `?fleet=${two.id}&ship=99999999`, 'ship'], ['a ship without a fleet', `?ship=${linked.id}`, 'malformed'], ['a fleet that is no number', '?fleet=first', 'malformed']]) {
        await check(`a link to ${name} is refused, and the choice stays`, async () => {
          await visit(`${ROUTE}${target}`)
          await page.locator('[data-readiness-message]').waitFor({ timeout: LIMIT })
          await ready(page)
          await shows(page, one)
          assert.deepStrictEqual(await query(), { path: ROUTE, fleet: String(one.id) })
          assert.strictEqual(await page.locator('[data-readiness-message]').getAttribute('data-refusal'), kind)
          if (secret) assert.ok(!(await page.locator('main').textContent()).includes(secret), 'the page tells the name')
        })
      }

      step('a custom page')
      const CUSTOM = '/custom?page='
      const customPage = (id, pins, key = WEAPONS) => page.evaluate((record) => window.$app.$store.dispatch('sections/putCustomPage', record), { id, name: id, category: 'command', layout: 'flex', entries: [{ key, width: 'full', startsFolded: false, title: 'Section', pins }] })
      const linkOf = () => page.evaluate((grid) => {
        const link = document.querySelector(`${grid} [data-subject-link]`)

        return link && link.getAttribute('href').split('?')[1]
      }, GRID)
      const hosted = () => page.evaluate((grid) => {
        const root = document.querySelector(grid)

        return { sections: [...root.querySelectorAll('[data-section]')].map((element) => element.getAttribute('data-section')), missing: [...root.querySelectorAll('[data-subject-chip][data-missing]')].map((element) => element.getAttribute('data-subject-chip')), empty: Boolean(root.querySelector('[data-readiness-empty]')), ships: [...root.querySelectorAll('[data-ship]')].map((element) => Number(element.getAttribute('data-ship'))).sort((a, b) => a - b), failed: Boolean(root.querySelector('.v-alert')) }
      }, GRID)
      const HOSTED = { sections: [WEAPONS], missing: [], empty: false, ships: [], failed: false }

      await customPage('readiness-alone', {})
      await customPage('readiness-pinned', { fleet: String(three.id), ship: String(three.ships[0].id) })
      await customPage('readiness-gone', { fleet: '99999999' })
      await customPage('readiness-defence', {}, DEFENCE)
      await check('a section on a custom page lists the fleet kept on the page', async () => {
        await visit(`${CUSTOM}readiness-alone`, `${GRID} [data-ship]`)
        assert.deepStrictEqual(await hosted(), { ...HOSTED, ships: idsOf(one) })
      })
      await check('Point defence alone on a custom page lists the ships with beam weapons', async () => {
        await visit(`${CUSTOM}readiness-defence`, `${GRID} [data-ship]`)
        assert.deepStrictEqual(await hosted(), { ...HOSTED, sections: [DEFENCE], ships: beamsOf(one) })
      })
      await check('a section with a ship of its own lists that one, and leads to it', async () => {
        await visit(`${CUSTOM}readiness-pinned`, `${GRID} [data-ship]`)
        assert.deepStrictEqual(await hosted(), { ...HOSTED, ships: [three.ships[0].id] })
        assert.strictEqual(await linkOf(), `fleet=${three.id}&ship=${three.ships[0].id}`)
      })
      await check('a section whose own fleet is gone says so, lists no other and leads to none', async () => {
        await visit(`${CUSTOM}readiness-gone`, `${GRID} [data-readiness-empty]`)
        assert.deepStrictEqual(await hosted(), { ...HOSTED, empty: true })
        assert.strictEqual(await linkOf(), null)
      })

      step('another race')
      reads.refuse = 'fleets'
      await race(OTHER_RACE)
      await check('a custom page tells of fleets that could not be read, and reads them again on request', async () => {
        await visit(`${CUSTOM}readiness-alone`, `${GRID} .v-alert button`)
        assert.deepStrictEqual(await hosted(), { ...HOSTED, failed: true })
        reads.refuse = ''
        await page.locator(`${GRID} .v-alert button`).click({ timeout: LIMIT })
        await page.locator(`${GRID} [data-readiness-empty]`).waitFor({ timeout: LIMIT })
        await ready(page)
        assert.deepStrictEqual(await hosted(), { ...HOSTED, missing: ['fleet'], empty: true })
      })
      reads.refuse = ''
      await check('the section leads to the page, where the other race has no fleet picked', async () => {
        await page.locator(`${GRID} [data-subject-link]`).click({ timeout: LIMIT })
        await field(page, 'fleet').waitFor({ timeout: LIMIT })
        await ready(page)
        assert.deepStrictEqual(await shown(page), NOTHING)
      })
      await race(RACE.RaceID)
      await ready(page)
      let reached = holding()

      await pick(page, 'fleet', four.name)
      await reached
      await race(OTHER_RACE)
      await release()
      await ready(page)
      await check('a late answer for the first race draws nothing for the other', async () => assert.deepStrictEqual(await shown(page), NOTHING))
      await check('the other race picks a ship among its own fleets', async () => {
        await pick(page, 'fleet', alien.name)
        await pick(page, 'ship', moved.name)
        await ready(page)
        await shows(page, alien, moved)
      })
      await race(RACE.RaceID)
      await ready(page)
      await check('the first race comes back with the fleet it had picked', () => shows(page, four))

      step('a refused read of the weapons')
      await check('weapons that could not be read are told in each section, and read again on request', async () => {
        const retry = (key) => page.locator(`[data-section="${key}"] .v-alert button`)

        reads.refuse = 'weapons'
        await pick(page, 'fleet', five.name)
        await Promise.all([WEAPONS, DEFENCE].map((key) => retry(key).waitFor({ timeout: LIMIT })))
        assert.deepStrictEqual([(await shown(page)).weapons, (await shown(page)).defence], [[], []])
        reads.refuse = ''
        const retryHeld = holding()

        await retry(WEAPONS).click({ timeout: LIMIT })
        await retryHeld
        // While the retry read is in flight, the stale alert is gone and the checklist reports aria-busy.
        assert.deepStrictEqual([await page.locator(`[data-section="${WEAPONS}"] .v-alert`).count(), await page.locator('[data-weapon-checklist]').getAttribute('aria-busy')], [0, 'true'])
        await release()
        await page.locator(`[data-section="${WEAPONS}"] [data-ship]`).first().waitFor({ timeout: LIMIT })
        await retry(DEFENCE).click({ timeout: LIMIT })
        await page.locator(`[data-section="${DEFENCE}"] [data-ship]`).first().waitFor({ timeout: LIMIT })
        await ready(page)
        await shows(page, five)
      })
      reads.refuse = ''
      await check('a section with a ship of its own finds none in another race, and has it again in the first', async () => {
        await visit(`${CUSTOM}readiness-pinned`, `${GRID} [data-ship]`)
        await race(OTHER_RACE)
        await page.locator(`${GRID} [data-readiness-empty]`).waitFor({ timeout: LIMIT })
        await ready(page)
        assert.deepStrictEqual(await hosted(), { ...HOSTED, empty: true })
        await race(RACE.RaceID)
        await page.locator(`${GRID} [data-ship]`).waitFor({ timeout: LIMIT })
        await ready(page)
        assert.deepStrictEqual(await hosted(), { ...HOSTED, ships: [three.ships[0].id] })
      })
      await visit(ROUTE)

      step('another save')
      reached = holding()
      await pick(page, 'fleet', gone.name)
      await reached
      reads.refuse = 'fleets'
      await page.evaluate((file) => { window.$app.$store.dispatch('openSave', { path: file }) }, copies[1])
      await page.waitForFunction((file) => window.$app.$store.state.databasePath === file && window.$app.$store.state.empires.games.length > 0, copies[1], { timeout: LIMIT })
      await openGame()
      await check('fleets that could not be read are told on the page, and read again on request', async () => {
        const retry = page.locator('.weapon-readiness-page .v-alert button')

        // The read held back is still out, so the page cannot be waited for as settled.
        await push('/about')
        await page.waitForFunction(() => window.$app.$route.path === '/about', null, { timeout: LIMIT })
        await push(ROUTE)
        await retry.waitFor({ timeout: LIMIT })
        assert.deepStrictEqual((await shown(page)).fleet, undefined)
        reads.refuse = ''
        await retry.click({ timeout: LIMIT })
        await field(page, 'fleet').waitFor({ timeout: LIMIT })
      })
      reads.refuse = ''
      await release()
      await ready(page)
      await check('a kept fleet the later save has lost is named as gone, and the late answer of the first save lists no ship', async () => {
        const state = await shown(page)

        assert.ok(state.fleet.includes(String(gone.id)), `the fleet field names ${state.fleet}`)
        assert.deepStrictEqual([state.weapons, state.defence, state.notices, state.empty], [[], [], ['fleet', 'fleet'], 0])
      })
      await race(OTHER_RACE)
      await ready(page)
      await check('a kept ship that is in another fleet now is named as gone, and its fleet is still picked', async () => {
        const state = await shown(page)

        assert.ok(state.fleet.startsWith(alien.name) && state.ship.includes(String(moved.id)), `the fields name ${state.fleet} and ${state.ship}`)
        assert.deepStrictEqual([state.weapons, state.defence, state.notices], [[], [], ['ship', 'ship']])
      })
      await check('a kept ship deleted from the later save is named as gone in both sections', async () => {
        await page.evaluate((file) => { window.$app.$store.dispatch('openSave', { path: file }) }, copies[0])
        await page.waitForFunction((file) => window.$app.$store.state.databasePath === file && window.$app.$store.state.empires.games.length > 0, copies[0], { timeout: LIMIT })
        await openGame()
        await visit(ROUTE)
        await pick(page, 'fleet', five.name)
        await pick(page, 'ship', removed.name)
        await ready(page)
        await shows(page, five, removed)
        await page.evaluate((file) => { window.$app.$store.dispatch('openSave', { path: file }) }, copies[1])
        await page.waitForFunction((file) => window.$app.$store.state.databasePath === file && window.$app.$store.state.empires.games.length > 0, copies[1], { timeout: LIMIT })
        await openGame()
        await visit(ROUTE)
        await ready(page)
        const state = await shown(page)

        assert.ok(state.fleet.startsWith(five.name) && state.ship.includes(String(removed.id)), `the fields name ${state.fleet} and ${state.ship}`)
        assert.deepStrictEqual([state.weapons, state.defence, state.notices], [[], [], ['ship', 'ship']])
      })
      await check('switching to a save reusing the same GameID, RaceID and FleetID during an in-flight read never mixes revisions', async () => {
        await page.evaluate((file) => { window.$app.$store.dispatch('openSave', { path: file }) }, copies[0])
        await page.waitForFunction((file) => window.$app.$store.state.databasePath === file && window.$app.$store.state.empires.games.length > 0, copies[0], { timeout: LIMIT })
        await openGame()
        await visit(ROUTE)
        const reachedReuse = holding()

        await pick(page, 'fleet', one.name)
        await reachedReuse
        await page.evaluate((file) => { window.$app.$store.dispatch('openSave', { path: file }) }, copies[2])
        await page.waitForFunction((file) => window.$app.$store.state.databasePath === file && window.$app.$store.state.empires.games.length > 0, copies[2], { timeout: LIMIT })
        await openGame()
        await push('/about')
        await page.waitForFunction(() => window.$app.$route.path === '/about', null, { timeout: LIMIT })
        await push(ROUTE)
        await field(page, 'fleet').waitFor({ timeout: LIMIT })
        if (!(await shown(page)).fleet.startsWith(one.name)) await pick(page, 'fleet', one.name)
        await page.waitForFunction(([weaponsKey, defenceKey, expected]) => {
          const ids = (key) => [...document.querySelectorAll(`[data-section="${key}"] [data-ship]`)].map((element) => Number(element.getAttribute('data-ship'))).sort((a, b) => a - b)

          return JSON.stringify(ids(weaponsKey)) === JSON.stringify(expected) && JSON.stringify(ids(defenceKey)) === JSON.stringify(expected)
        }, [WEAPONS, DEFENCE, idsOf(two)], { timeout: LIMIT })
        // Deliver the late answer for save-1 under the exact same GameID, RaceID and FleetID.
        await release()
        await ready(page)
        const state = await shown(page)

        assert.deepStrictEqual([state.weapons, state.defence], [idsOf(two), beamsOf(two)])
        assert.ok(state.revisions[0] && state.revisions[0] === state.revisions[1] && state.revisions[0].includes(`:${reusedTime}:`), `unexpected revisions: ${JSON.stringify(state.revisions)}`)
      })
    })

    if (seen.error) {
      console.error(`FAIL  at ${seen.phase}: ${seen.error}`)
      process.exitCode = 1
    }
  } finally {
    if (browser) await browser.close()
    if (server) await server.stop()
    copies.filter((copy) => fs.existsSync(copy)).forEach((copy) => fs.unlinkSync(copy))
    fs.rmdirSync(folder)
  }
}

main().catch((error) => {
  console.error(error)
  process.exitCode = 1
}).finally(() => console.log(`${passed} of ${checks} weapon readiness page checks passed`))
