/*
  Checks the links into and out of the Deployment Planner in place, in a browser over a copy of the played save: each link on Warnings, Fuel & Maintenance, Route Finder and the Class Planner names its own fleet and ship, and a click lands on that mission; the ship that limits a budget leads to its class and to the support of its fleet, and the route to the same places; the picked fleet of the Replenishment view goes with its address and comes back with Back; and a fleet, a ship, an alternative, a race or a campaign that is not there opens nothing else.

  Run: bun scripts/check-deployment-links-page.js

  The oracle is SQL on the save, and on a copy with one overhaul date changed for the ship with the highest clock. Prints `N of N deployment link page checks passed`; a failed check sets exit code 1.
*/
const fs = require('fs')
const os = require('os')
const path = require('path')
const { Database } = require('bun:sqlite')
const { chromium } = require('playwright')
const assert = require('./lib/bounded-assert')
const { FIXTURE, PLAYED } = require('./lib/fixtures')
const { startPageServer } = require('./lib/page-server')
const { openRoute } = require('./lib/app-page')
const { observe } = require('./lib/browser-observe')

const LIMIT = 30000
const FLEET = 624416
const OTHER_FLEET = 624428
const DESTINATION = 'colony:52577'
const CLASS = 76210
const OTHER_RACE = 910
// Moanda, a ship of the fleet.
const OLDEST = 274865
const OPEN = { game: PLAYED.gameName, race: 'United Earth Federation', GameID: PLAYED.gameId, RaceID: PLAYED.raceId }

const saved = new Database(path.resolve(__dirname, '..', PLAYED.file), { readonly: true })
const fleetsWhere = (which) => saved.query(`select FleetID as id from FCT_Fleet where GameID = ? and RaceID = ? and ${which} and exists (select 1 from FCT_Ship where FCT_Ship.FleetID = FCT_Fleet.FleetID)`).all(PLAYED.gameId, PLAYED.raceId).map(({ id }) => id).sort()
const fleetOf = (ship) => String(saved.query('select FleetID as id from FCT_Ship where ShipID = ?').get(Number(ship)).id)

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

const vm = 'window.$app.$route.matched[0].instances.default'
const view = (page, read, argument = null) => page.evaluate(`(${read})(${vm}, ${JSON.stringify(argument)})`)
const holds = (page, read, argument = null) => page.waitForFunction(`((found) => Boolean(found && (${read})(found, ${JSON.stringify(argument)})))(${vm})`, null, { timeout: LIMIT })
const goTo = (page, route) => page.evaluate((target) => window.$app.$router.push(target, () => {}, () => {}), route)
const query = (page) => page.evaluate(() => ({ path: window.$app.$route.path, ...window.$app.$route.query }))
const reads = (page, wanted) => page.waitForFunction((expected) => { const { path: at, query: now } = window.$app.$route; const found = { path: at, ...now }; return Object.keys(expected).every((key) => found[key] === expected[key]) }, wanted, { timeout: LIMIT })
// The deployment links under `selector` as { fleet, ship, to, label }.
const linksIn = async (page, selector) => {
  await page.locator(`${selector} a[href*="/deployment"]`).first().waitFor({ state: 'attached', timeout: LIMIT })

  return page.evaluate((within) => [...document.querySelectorAll(`${within} a[href*="/deployment"]`)].map((anchor) => ({ ...Object.fromEntries(new URL(anchor.href.replace('#/', ''), location.origin).searchParams), label: anchor.getAttribute('aria-label') || anchor.textContent.trim() })), selector)
}
// What the link says, without its words.
const keysOf = (found) => Object.fromEntries(Object.entries(found).filter(([key]) => key !== 'label'))
const ownFleet = (links) => {
  assert.ok(links.length > 0)
  for (const { ship, fleet, label } of links) assert.strictEqual(fleet, fleetOf(ship), label)
}
const flown = '({ subject, linkedShip, work }) => ({ fleet: subject.id, ship: linkedShip, to: work.to, returnTo: work.returnTo })'
// The component `name` of the page, as an expression over the page `found`.
const part = (name) => `((find) => find(find, found))((find, item) => (item.$options.name === '${name}' ? item : item.$children.map((child) => find(find, child)).find(Boolean)))`
const picked = `(found) => { const panel = ${part('ReplenishmentSources')}; return panel && [panel.fleetId, panel.service] }`
// Picks a fleet or a service in the Replenishment view, as its controls do.
const pick = (page, key, value) => view(page, `(found, [key, value]) => { ${part('ReplenishmentSources')}[key] = value }`, [key, value])

const main = async () => {
  const server = await startPageServer({ save: PLAYED.file })
  const browser = await chromium.launch({ headless: true })

  try {
    await server.warm(browser, { routes: ['/warnings', '/logistics', '/routes', '/class-planner'] })
    const errors = []
    const seen = await observe(browser, async ({ page: first, step }) => {
      const { page } = await openRoute(first.context(), server.url, { ...OPEN, route: '/warnings?check=low-maintenance-ships' })

      page.on('pageerror', (error) => errors.push(error.message))
      step('the warnings')
      await check('warnings: a ship low on supplies has a link to the deployment of its own fleet beside the one to Fuel & Maintenance', async () => {
        const links = await linksIn(page, '[data-row]')

        ownFleet(links)
        assert.ok(links.every(({ to }) => to === undefined))
        assert.strictEqual(await page.locator('[data-row] a[href*="/logistics"]').count(), links.length)
      })

      step('fuel and maintenance')
      await goTo(page, '/logistics?view=fuel')
      await check('fuel: each ship of the fuel service links to the deployment of its own fleet', async () => ownFleet(await linksIn(page, '[data-donor-panel]')))
      await goTo(page, '/logistics?view=stations')
      await page.locator('[data-station-show-all]').waitFor({ state: 'attached', timeout: LIMIT })
      await view(page, '(found) => { const find = (item) => (item.$options.name === "FleetStations" ? item : item.$children.map(find).find(Boolean)); find(found).showAll = true }')
      await check('stations: each fleet with ships links to its own deployment, and one of a shipping line to none', async () => {
        const table = '[data-station-table]'

        await linksIn(page, table)
        await page.locator(`${table} .v-data-footer__select .v-select`).click()
        await page.locator('.v-menu__content.menuable__content__active .v-list-item').last().click()
        await page.waitForFunction((count) => document.querySelectorAll('[data-station-fleet]').length >= count, fleetsWhere('1 = 1').length, { timeout: LIMIT })
        const links = await linksIn(page, table)

        assert.deepStrictEqual(links.map(({ fleet }) => Number(fleet)).sort(), fleetsWhere('ShippingLine = 0'))
        for (const { fleet, label } of links) assert.ok(label.includes(saved.query('select FleetName as name from FCT_Fleet where FleetID = ?').get(Number(fleet)).name), label)
      })

      const support = { path: '/logistics', view: 'replenish', fleet: String(OTHER_FLEET), service: 'msp' }

      await goTo(page, { path: '/logistics', query: { view: 'replenish', fleet: OTHER_FLEET, service: 'msp' } })
      await check('replenish: a link opens the sources of its fleet for its service, and the address keeps both', async () => {
        await holds(page, `(found, wanted) => JSON.stringify((${picked})(found)) === JSON.stringify(wanted)`, [OTHER_FLEET, 'msp'])
        await reads(page, support)
      })
      await check('replenish: a source links to the trip of the fleet there', async () => {
        const links = await linksIn(page, '[data-replenish-ranked]')

        assert.ok(links.every(({ fleet, to }) => fleet === String(OTHER_FLEET) && /^(colony|fleet):\d+$/.test(to)), JSON.stringify(links))
      })
      await check('replenish: another pick is the address too, and Back returns to the fleet of the link', async () => {
        await goTo(page, { path: '/logistics', query: { view: 'replenish', fleet: FLEET, service: 'fuel' } })
        await holds(page, `(found, wanted) => JSON.stringify((${picked})(found)) === JSON.stringify(wanted)`, [FLEET, 'fuel'])
        await page.goBack()
        await reads(page, support)
        await holds(page, `(found, wanted) => JSON.stringify((${picked})(found)) === JSON.stringify(wanted)`, [OTHER_FLEET, 'msp'])
      })
      await check('replenish: the picks of a link are not kept for the view', async () => {
        const kept = await page.evaluate(() => { const { config, racePrefix } = window.$app.$store.getters; return [config.get(`${racePrefix}.logisticsReplenishFleet`, null), config.get('logisticsReplenishService', null)] })

        assert.deepStrictEqual(kept, [null, null])
      })
      await check('replenish: Back to an entry that names no fleet returns to the one kept for the view', async () => {
        await pick(page, 'fleetId', FLEET)
        await reads(page, { view: 'replenish', fleet: String(FLEET) })
        await goTo(page, '/logistics?view=fuel')
        await holds(page, '(found) => found.view === "fuel"')
        await goTo(page, { path: support.path, query: { view: 'replenish', fleet: OTHER_FLEET, service: 'msp' } })
        await reads(page, support)
        await goTo(page, { path: '/logistics', query: { view: 'replenish' } })
        await holds(page, `(found, wanted) => JSON.stringify((${picked})(found)) === JSON.stringify(wanted)`, [FLEET, 'fuel'])
      })
      await check('replenish: a link with a service or a fleet that cannot be read is told, applied in no part and kept in the address', async () => {
        for (const bad of [{ fleet: String(FLEET), service: 'ammo' }, { fleet: 'x', service: 'msp' }]) {
          const before = await view(page, picked)

          await goTo(page, { path: '/logistics', query: { view: 'replenish', ...bad } })
          await page.locator('[data-link="notice"]').waitFor({ timeout: LIMIT })
          await reads(page, { view: 'replenish', ...bad })
          assert.deepStrictEqual(await view(page, picked), before)
          await goTo(page, { path: support.path, query: { view: 'replenish', fleet: OTHER_FLEET, service: 'msp' } })
          await page.locator('[data-link="notice"]').waitFor({ state: 'detached', timeout: LIMIT })
        }
      })
      const refusedLink = async () => {
        await goTo(page, { path: '/logistics', query: { view: 'replenish', service: 'ammo' } })
        await page.locator('[data-link="notice"]').waitFor({ timeout: LIMIT })
      }

      await check('replenish: a service or a fleet picked after a refused link takes the notice off and goes into the address', async () => {
        for (const [key, values, named] of [['service', ['fuel', 'msp'], 'service'], ['fleetId', [FLEET, OTHER_FLEET], 'fleet']]) {
          await refusedLink()
          const now = (await view(page, picked))[key === 'fleetId' ? 0 : 1]
          const next = values.find((value) => value !== now)

          await pick(page, key, next)
          await page.locator('[data-link="notice"]').waitFor({ state: 'detached', timeout: LIMIT })
          await reads(page, { [named]: String(next) })
        }
      })
      await check('replenish: a notice that is dismissed leaves the shown fleet and service in the address', async () => {
        await refusedLink()
        const [fleet, service] = await view(page, picked)

        assert.ok(fleet)
        await page.locator('[data-link="notice"] button').click()
        await reads(page, { view: 'replenish', fleet: String(fleet), service })
      })
      await check('replenish: a campaign that is settled only after the view has opened takes neither a refused link nor the fleet of a valid one', async () => {
        const keptFleet = await page.evaluate(() => { const { config, racePrefix } = window.$app.$store.getters; return config.get(`${racePrefix}.logisticsReplenishFleet`, null) })
        const late = async (target) => {
          await goTo(page, '/warnings')
          await reads(page, { path: '/warnings' })
          await page.evaluate(() => { const { history } = window.$app.$store.state; window.settledCampaigns = history.campaigns; history.campaigns = {} })
          await goTo(page, { path: '/logistics', query: { view: 'replenish', ...target } })
          await holds(page, `(found) => found.$store.getters.racePrefix === null && (${picked})(found)`)
          await page.evaluate(() => { window.$app.$store.state.history.campaigns = window.settledCampaigns })
          await holds(page, `(found) => found.$store.getters.racePrefix !== null && ${part('ReplenishmentSources')}.settled`)
        }
        const other = [FLEET, OTHER_FLEET].find((id) => id !== keptFleet)

        assert.ok(keptFleet)
        await late({ service: 'ammo' })
        await holds(page, `(found, id) => (${picked})(found)[0] === id`, keptFleet)
        assert.ok(await page.locator('[data-link="notice"]').isVisible())
        await reads(page, { view: 'replenish', service: 'ammo' })
        await late({ fleet: other, service: 'msp' })
        assert.deepStrictEqual(await view(page, picked), [other, 'msp'])
        await reads(page, { view: 'replenish', fleet: String(other), service: 'msp' })
      })
      await check('replenish: a fleet that is not in the save is told, and no other is ranked', async () => {
        await goTo(page, { path: '/logistics', query: { view: 'replenish', fleet: 999999999, service: 'fuel' } })
        await page.locator('[data-replenish-gone]').waitFor({ timeout: LIMIT })
        assert.strictEqual(await page.locator('[data-replenish-ranked]').count(), 0)
      })

      step('the route')
      const route = { stops: (list, more = {}) => ({ path: '/routes', query: { from: `fleet:${FLEET}`, ...(list.length > 1 ? { via: list.slice(0, -1).join(',') } : {}), to: list[list.length - 1], ...more } }) }
      const missionOf = async () => {
        const [found] = await linksIn(page, '[data-leg-detail]')

        return keysOf(found)
      }

      await goTo(page, route.stops([DESTINATION]))
      await check('route: a route of a fleet opens its deployment to the same place, one way', async () => assert.deepStrictEqual(await missionOf(), { fleet: String(FLEET), to: DESTINATION }))
      await goTo(page, route.stops([DESTINATION], { cycle: 1 }))
      await holds(page, '(found) => found.cycle && found.deployment')
      await check('route: one that returns to its start keeps the return', async () => assert.deepStrictEqual(await missionOf(), { fleet: String(FLEET), to: DESTINATION, return: 'origin' }))
      await goTo(page, route.stops(['colony:52548', DESTINATION, 'colony:52443']))
      await holds(page, '(found) => found.stopKeys.length === 4 && found.deployment')
      await view(page, '(found) => { found.speed = 1234 }')
      await check('route: a stop the link leaves out and the speed of the route are named beside the table', async () => {
        assert.deepStrictEqual(await missionOf(), { fleet: String(FLEET), to: DESTINATION, return: 'colony:52443' })
        const name = await view(page, '(found) => found.placeByKey["colony:52548"].name')

        const note = await page.locator('[data-route-deployment-note]').innerText()

        assert.ok(note.includes(name) && note.includes(await view(page, '(found) => found.count(1234)')), note)
      })
      await goTo(page, { path: '/routes', query: { from: 'colony:52443', to: DESTINATION } })
      await holds(page, '(found) => found.stopKeys[0] === "colony:52443" && found.detailRows.length > 0')
      const [line] = fleetsWhere('ShippingLine > 0')

      await check('route: a route of no fleet has no deployment', async () => assert.strictEqual(await page.locator('[data-route-deployment]').count(), 0))
      await goTo(page, { path: '/routes', query: { from: `fleet:${line}`, to: 'colony:52443' } })
      await holds(page, '(found, id) => found.routeFleetRow && found.routeFleetRow.FleetID === id && found.detailRows.length > 0', line)
      await check('route: a route of a shipping line has no deployment', async () => assert.strictEqual(await page.locator('[data-route-deployment]').count(), 0))

      let study = null

      step('fuel there and back')
      const EARTH = 'colony:52443'
      const LIMITING = 274885

      await goTo(page, { path: '/routes', query: { from: `fleet:${OTHER_FLEET}`, to: EARTH, cycle: 1 } })
      await holds(page, '(found, key) => found.stopKeys[0] === key && found.cycle && found.routeFleetRow', `fleet:${OTHER_FLEET}`)
      await view(page, '(found) => { found.speed = found.routeFleetRow.Speed }')
      await holds(page, "(found) => found.plan.positions.mode !== 'static' && found.routeFuel && found.routeFuel.stops[1].receivedTotal > 0")
      const home = await view(page, '(found, id) => ({ end: found.routeFuel.stops[2].arrival.get(id), taken: found.routeFuel.stops[1].received.get(id), km: found.plan.legs.reduce((sum, { route }) => sum + route.km, 0), note: found.deployment.text, speed: found.count(found.speed) })', LIMITING)

      await page.locator('[data-route-deployment]').click()
      const endOf = '(found, id) => found.evaluation && found.evaluation.ships.find(({ key }) => key === id).fuel.end.value'

      await check('fuel: without an order there, the fuel at the end differs by what Route Finder takes at the destination, and its note names the place', async () => {
        await holds(page, '(found, km) => found.evaluation && found.evaluation.mission && Math.abs((found.evaluation.mission.km.value || found.evaluation.mission.km) - km) < 1', home.km)
        const end = await view(page, endOf, LIMITING)

        assert.ok(home.taken > 0 && Math.abs(home.end - home.taken - end) < 1, JSON.stringify({ ...home, end }))
        assert.ok(home.note.split('Earth').length > 2, home.note)
        // The route is at the top speed of the fleet, so there is no speed to leave behind.
        assert.ok(!home.note.includes(home.speed), home.note)
      })
      await check('fuel: with refuelling ordered at the destination both pages end with the same fuel', async () => {
        await view(page, "(found, place) => found.edit({ stops: [{ place, phase: 'back', orders: ['refuel'], days: null, rest: false }] })", EARTH)
        await holds(page, `(found, wanted) => found.work.stops.length === 1 && Math.abs((${endOf})(found, wanted[0]) - wanted[1]) < wanted[1] * 0.001`, [LIMITING, home.end]).catch(async () => assert.fail(JSON.stringify({ ...home, end: await view(page, endOf, LIMITING) })))
      })
      await view(page, '(found) => found.edit({ stops: [] })')

      step('the class planner')
      await goTo(page, `/class-planner?class=${CLASS}`)
      await holds(page, '(found, id) => found.ready && found.work && found.records && found.work.baseId === id', CLASS)
      await check('class: each ship of the class links to the deployment of its own fleet', async () => {
        await page.locator('[data-section="class-planner.ships"]').scrollIntoViewIfNeeded()
        const links = await linksIn(page, '[data-plan="ships"]')

        ownFleet(links)
        assert.deepStrictEqual(links.map(({ ship }) => Number(ship)).sort(), saved.query('select ShipID as id from FCT_Ship where GameID = ? and RaceID = ? and ShipClassID = ?').all(PLAYED.gameId, PLAYED.raceId, CLASS).map(({ id }) => id).sort())
      })
      await check('class: the saved class goes to a deployment by its ID, and an alternative by its record and name once it is saved', async () => {
        await view(page, '(found) => found.edit({ selected: "saved" })')
        assert.deepStrictEqual((await linksIn(page, '[data-plan="shipyards"]')).map(keysOf), [{ class: String(CLASS) }])
        await view(page, '(found) => { const { key } = found.fits.find(({ saved }) => !saved); found.edit({ selected: key, name: "Deployment study" }) }')
        await page.locator('[data-plan="shipyards-unsaved"]').waitFor({ timeout: LIMIT })
        assert.strictEqual(await page.locator('[data-shipyards-link="deployment"]').count(), 0)
        await page.locator('[data-planner-action="save"]').click()
        const [found] = await linksIn(page, '[data-plan="shipyards"]')
        const { plan, name } = await query(page)

        study = { plan, name }
        assert.deepStrictEqual(keysOf(found), { plan, alternative: '1', name })
      })

      step('landing on the deployment')
      const opened = (wanted) => holds(page, `(found, wanted) => found.ready && found.evaluation && found.subject && !found.linked && JSON.stringify((${flown})(found)) === JSON.stringify(wanted)`, wanted)
      const refused = async (target) => {
        const before = await view(page, flown)

        await page.evaluate((target) => { window.$app.$route.matched[0].instances.default.message = ''; window.$app.$router.push(target, () => {}, () => {}) }, { path: '/deployment', query: target })
        await page.locator('[data-mission="message"]').waitFor({ timeout: LIMIT })
        assert.deepStrictEqual(await view(page, flown), before)
      }

      await goTo(page, '/warnings?check=low-maintenance-ships')
      const [low] = await linksIn(page, '[data-row]')

      await check('land: a click on a warning opens the fleet with the ship named and marked, and the date of the save beside it', async () => {
        await page.locator('[data-row] a[href*="/deployment"]').first().click()
        await opened({ fleet: Number(low.fleet), ship: Number(low.ship), to: null, returnTo: 'none' })
        const { name } = saved.query('select ShipName as name from FCT_Ship where ShipID = ?').get(Number(low.ship))

        assert.ok((await page.locator(`[data-mission="ship"][data-ship-id="${low.ship}"]`).innerText()).includes(name))
        assert.strictEqual(await page.locator('tr[data-linked]').getAttribute('data-ship'), low.ship)
        assert.ok(await page.locator('[data-mission="save-date"]').isVisible())
      })
      await check('land: Back from the deployment returns to the warnings', async () => {
        await page.goBack()
        await reads(page, { path: '/warnings', check: 'low-maintenance-ships' })
      })
      await goTo(page, route.stops([DESTINATION], { cycle: 1 }))
      await holds(page, '(found) => found.cycle && found.deployment')
      await holds(page, "(found) => found.plan.positions.mode !== 'static'")
      const flownKm = await view(page, '(found) => found.plan.legs.reduce((sum, { route }) => sum + route.km, 0)')

      await check('land: a click on the route opens the mission there and back', async () => {
        await page.locator('[data-route-deployment]').click()
        await opened({ fleet: FLEET, ship: null, to: DESTINATION, returnTo: 'origin' })
      })
      await check('land: both pages fly the same distance there and back, once each has worked out where the bodies will be', async () => {
        assert.ok(flownKm > 0)
        await holds(page, '(found, km) => found.evaluation && found.evaluation.mission && Math.abs((found.evaluation.mission.km.value || found.evaluation.mission.km) - km) < 1', flownKm)
      })
      await check('out: the ship that limits the fuel leads to its class and to the fuel sources of its fleet', async () => {
        const row = page.locator('tr[data-check="fuel"]')
        const { ship } = await view(page, '({ evaluation }) => ({ ship: evaluation.checklist.find(({ key }) => key === "fuel").ship.key })')
        const { id } = saved.query('select ShipClassID as id from FCT_Ship where ShipID = ?').get(ship)

        assert.ok((await row.locator('[data-limit-link="class"]').getAttribute('href')).endsWith(`/class-planner?class=${id}`))
        await row.locator('[data-limit-link="support"]').click()
        await reads(page, { path: '/logistics', view: 'replenish', fleet: String(FLEET), service: 'fuel' })
        await holds(page, `(found, wanted) => JSON.stringify((${picked})(found)) === JSON.stringify(wanted)`, [FLEET, 'fuel'])
        await page.goBack()
        await opened({ fleet: FLEET, ship: null, to: DESTINATION, returnTo: 'origin' })
      })
      await check('out: the ship with the highest clock leads to the maintenance locations', async () => {
        await page.locator('[data-clock-link="support"]').first().click()
        await reads(page, { path: '/logistics', view: 'maintenance' })
        await page.goBack()
        await opened({ fleet: FLEET, ship: null, to: DESTINATION, returnTo: 'origin' })
      })
      await check('out: the route goes to Route Finder with the same places, and back to the same mission', async () => {
        await page.locator('[data-section="deployment.route"] a[href*="/routes"]').first().click()
        await holds(page, '(found, wanted) => found.cycle && found.stopKeys && found.stopKeys[0] === wanted[0] && found.stopKeys[1] === wanted[1] && found.deployment', [`fleet:${FLEET}`, DESTINATION])
        assert.deepStrictEqual(await missionOf(), { fleet: String(FLEET), to: DESTINATION, return: 'origin' })
        await page.goBack()
        await opened({ fleet: FLEET, ship: null, to: DESTINATION, returnTo: 'origin' })
      })
      await check('gone: a fleet that is not in the save and a ship that is in another fleet are refused whole', async () => {
        await refused({ fleet: '999999999', to: DESTINATION })
        await refused({ fleet: String(FLEET), ship: low.ship })
      })
      await check('plan: an alternative that moved is followed by its name, and one that was renamed is not replaced by another', async () => {
        await refused({ plan: study.plan, alternative: '1', name: 'Another name' })
        await goTo(page, { path: '/deployment', query: { plan: study.plan, alternative: '2', name: study.name } })
        await holds(page, '(found, uuid) => found.ready && found.subject && found.subject.uuid === uuid && found.subject.alternative === 1 && found.evaluation', study.plan)
        assert.strictEqual(await page.locator('[data-limit-link="support"]').count(), 0)
        assert.strictEqual(await page.locator('[data-mission="save-date"]').count(), 0)
      })
      await goTo(page, { path: '/deployment', query: { fleet: low.fleet, ship: low.ship } })
      await opened({ fleet: Number(low.fleet), ship: Number(low.ship), to: null, returnTo: 'none' })
      await page.evaluate((race) => window.$app.$store.commit('setRace', race), { RaceID: OTHER_RACE, NPR: true, SpecialNPRID: 0 })
      await check('race: the mission and the ship of a link do not go over to another race', async () => {
        await holds(page, '(found, race) => found.RaceID === race && found.ready && found.linkedShip === null', OTHER_RACE)
        assert.ok(await view(page, '(found, id) => !found.subject || found.subject.id !== id', Number(low.fleet)))
        assert.strictEqual(await page.locator('[data-mission="ship"]').count(), 0)
        assert.strictEqual((await query(page)).ship, undefined)
      })
      await page.evaluate((race) => window.$app.$store.commit('setRace', race), { RaceID: PLAYED.raceId, NPR: false, SpecialNPRID: 0 })

      step('another race')
      await goTo(page, { path: '/logistics', query: { view: 'replenish', fleet: OTHER_FLEET, service: 'msp' } })
      await reads(page, support)
      await page.evaluate((race) => window.$app.$store.commit('setRace', race), { RaceID: OTHER_RACE, NPR: true, SpecialNPRID: 0 })
      await check('race: the fleet of a link does not go over to another race', async () => {
        await holds(page, `(found, race) => found.RaceID === race && found.ready && (${picked})(found)`, OTHER_RACE)
        assert.notStrictEqual((await view(page, picked))[0], OTHER_FLEET)
        assert.notStrictEqual((await query(page)).fleet, String(OTHER_FLEET))
      })
    })

    const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'ae-deployment-links-'))

    try {
      // Every ship of the fleets in the save was overhauled on one day. Here one ship, of another class than the first of its fleet, was overhauled 30 days before the others.
      const copy = path.join(folder, 'clock.db')

      fs.copyFileSync(path.resolve(__dirname, '..', PLAYED.file), copy)
      const planted = new Database(copy)

      planted.run('update FCT_Ship set LastOverhaul = LastOverhaul - 2592000 where ShipID = ?', [OLDEST])
      const ships = planted.query('select ShipID as id, ShipClassID as shipClass from FCT_Ship where FleetID = ? order by LastOverhaul').all(FLEET)

      planted.close()
      await server.useSave(copy)
      await check('out: the ship overhauled first has the highest clock, and its link goes to its own class', async () => {
        const { page } = await openRoute(await browser.newContext(), server.url, { ...OPEN, route: `/deployment?fleet=${FLEET}&to=${DESTINATION}` })

        await holds(page, '(found, id) => found.evaluation && found.subject && found.subject.id === id', FLEET)
        const link = page.locator('[data-clock-link="class"]').first()

        await link.waitFor({ timeout: LIMIT })
        assert.strictEqual(ships[0].id, OLDEST)
        assert.strictEqual(await view(page, `(found) => ${part('DeploymentTimeline')}.timeline.clockHolder.key`), OLDEST)
        const target = await link.getAttribute('href')

        assert.ok(ships.some(({ shipClass }) => shipClass !== ships[0].shipClass))
        assert.ok(target.endsWith(`/class-planner?class=${ships[0].shipClass}`), target)
        await page.context().close()
      })
      await server.useSave(FIXTURE.file)
    } finally {
      fs.rmSync(folder, { recursive: true, force: true })
    }

    await check('campaign: the link of one campaign is refused in another that has no such fleet', async () => {
      const { page } = await openRoute(await browser.newContext(), server.url, { game: FIXTURE.gameName, race: FIXTURE.raceName, GameID: FIXTURE.gameId, RaceID: FIXTURE.raceId, route: `/deployment?fleet=${FLEET}&to=${DESTINATION}` })

      await page.locator('[data-mission="message"]').waitFor({ timeout: LIMIT })
      assert.notStrictEqual(await view(page, '({ subject }) => subject && subject.id'), FLEET)
    })
    const large = new Database(path.resolve(__dirname, '..', FIXTURE.file), { readonly: true })

    try {
      const { page } = await openRoute(await browser.newContext(), server.url, { game: FIXTURE.gameName, race: FIXTURE.raceName, GameID: FIXTURE.gameId, RaceID: FIXTURE.raceId, route: '/logistics?view=maintenance' })
      const lands = (wanted) => holds(page, '(found, wanted) => found.ready && found.evaluation && found.subject && found.subject.id === wanted[0] && found.linkedShip === wanted[1]', wanted)

      page.on('pageerror', (error) => errors.push(error.message))
      await check('supply ships: each fleet links to its own deployment, and a click opens it', async () => {
        const supply = '[data-section="logistics.supply-ships"]'
        const links = await linksIn(page, supply)
        const held = large.query('select distinct FCT_Ship.FleetID as id from FCT_Ship join FCT_ShipClass on FCT_ShipClass.ShipClassID = FCT_Ship.ShipClassID where FCT_Ship.GameID = ? and FCT_Ship.RaceID = ? and FCT_ShipClass.SupplyShip = 1').all(FIXTURE.gameId, FIXTURE.raceId).map(({ id }) => id)

        assert.ok(links.length > 0 && links.every(({ fleet, ship }) => held.includes(Number(fleet)) && ship === undefined), JSON.stringify(links.slice(0, 3)))
        for (const { fleet, label } of links) assert.ok(label.includes(large.query('select FleetName as name from FCT_Fleet where FleetID = ?').get(Number(fleet)).name), label)
        await page.locator(`${supply} a[href*="/deployment"]`).first().click()
        await lands([Number(links[0].fleet), null])
      })
      await check('maintenance location: each ship links to the deployment of its own fleet, and a click opens it with the ship', async () => {
        await goTo(page, '/logistics?view=maintenance')
        await page.locator('[data-location]').first().click({ timeout: LIMIT })
        const links = await linksIn(page, '[data-pool-ships]')

        for (const { fleet, ship, label } of links) assert.deepStrictEqual(large.query('select FleetID as fleet from FCT_Ship where ShipID = ?').get(Number(ship)), { fleet: Number(fleet) }, label)
        await page.locator('[data-pool-ships] a[href*="/deployment"]').first().click()
        await lands([Number(links[0].fleet), Number(links[0].ship)])
      })
    } finally {
      large.close()
    }

    await check('the pages raise no error', () => assert.deepStrictEqual([seen.error, errors], [null, []]))
  } finally {
    await browser.close()
    await server.stop()
    saved.close()
  }

  console.log(`${passed} of ${checks} deployment link page checks passed`)
}

main().catch((error) => {
  console.error(error)
  process.exitCode = 2
}).finally(() => process.exit())
