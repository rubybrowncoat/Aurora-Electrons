/*
  Checks that the map button of a ship in the Designed page's class panel (src/renderer/components/designed-tech/ClassShips.vue, mounted by src/renderer/pages/designed-tech.vue, AE-307-16) opens the Galaxy Map centred on the system of that ship's fleet, in a browser over a copy of the fixture save.

  bun scripts/check-designed-tech-map.js [--no-mutations]

  What is held, with its oracle taken from the save by SQL written here:
  - centre-link: the button of a listed ship of the class Calypso opens /map with the system of the ship's fleet (FCT_Fleet.SystemID of FCT_Ship.FleetID);
  - centre-select: the map then selects that system, in the page and on its graph, and nothing else;
  - centre-view: the map's view is centred on that system: its node is drawn at the middle of the map's canvas.
  - centre-visible: the map's canvas stays within the window with the side panel open, so the centred system is in sight.

  Each planted fault (a copy of a file served in place of it) must fail the checks it names. Prints `N of N checks passed`; a failed check sets exit code 1, a defect of the harness 2.
*/
const fs = require('fs')
const path = require('path')
const { startPageServer } = require('./lib/page-server')
const { runE2e } = require('./lib/e2e-runner')
const { installScreen } = require('./lib/browser-observe')
const { FIXTURE, fixtureRows } = require('./lib/fixtures')
const { mutating } = require('./lib/no-mutations')
const { plantedPatch } = require('./lib/mutant-source')
const pageLoading = require('./page-loading')

const root = path.resolve(__dirname, '..')
const PAGE = 'src/renderer/pages/designed-tech.vue'
const SHIPS = 'src/renderer/components/designed-tech/ClassShips.vue'
const MAP = 'src/renderer/pages/map.vue'
const TIMEOUT = 90000
// The longest a step the page takes by itself is waited for before the value it should have made is read as it stands.
const SETTLE = 8000
// The class Calypso of the fixture: its ships are in fleets of several systems.
const CLASS_NAME = 'Calypso'
// How far from the middle of the canvas, in pixels, the centred node may be drawn.
const NEAR = 2

const systemOfShip = (shipId) => (fixtureRows('select FCT_Fleet.SystemID from FCT_Ship inner join FCT_Fleet on FCT_Fleet.FleetID = FCT_Ship.FleetID and FCT_Fleet.GameID = FCT_Ship.GameID where FCT_Ship.ShipID = ?', shipId)[0] || {}).SystemID ?? null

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
    const index = games.findIndex((row) => Number(row.GameID) === gameId)

    return { game: index, race: games[index]?.Races.findIndex((row) => Number(row.RaceID) === raceId) ?? -1 }
  }, { gameId: FIXTURE.gameId, raceId: FIXTURE.raceId })

  if (game < 0 || race < 0) {
    throw new Error('the fixture game and race are not offered')
  }

  await picker.locator('.empire-list__game').nth(game).click({ timeout: TIMEOUT })

  if (!(await page.evaluate((id) => Number(window.$app.$store.getters.RaceID) === id, FIXTURE.raceId))) {
    await picker.locator('.empire-list__races').nth(game).locator('.empire-list__race').nth(race).click({ timeout: TIMEOUT })
  }

  await page.waitForFunction(({ gameId, raceId }) => Number(window.$app.$store.getters.GameID) === gameId && Number(window.$app.$store.getters.RaceID) === raceId, { gameId: FIXTURE.gameId, raceId: FIXTURE.raceId }, { timeout: TIMEOUT })
}

// The map's selection and where the selected node is drawn against the middle of the canvas.
const mapState = (page) => page.evaluate(() => {
  const view = window.$app.$route.matched[0].instances.default
  const graph = view && view.graph
  const nodes = graph ? graph.nodes(':selected') : []
  const drawn = nodes.length === 1 ? nodes[0].renderedPosition() : null

  const box = graph ? graph.container().getBoundingClientRect() : null

  return { route: { path: window.$app.$route.path, system: window.$app.$route.query.system ?? null }, ids: view ? [...view.selectedIds].map(Number) : [], nodes: graph ? nodes.map((node) => Number(node.id())) : [], offset: drawn ? { x: drawn.x - graph.width() / 2, y: drawn.y - graph.height() / 2 } : null, onScreen: drawn ? { x: box.left + drawn.x, y: box.top + drawn.y, width: window.innerWidth, height: window.innerHeight } : null }
})

const KEYS = ['centre-link', 'centre-select', 'centre-view', 'centre-visible', 'centre-user']

const spec = {
  key: 'centre',
  name: 'the map button of a ship of a class opens the Galaxy Map centred on the system of the ship\'s fleet',
  route: '/designed-tech',
  run: async ({ page, base, check }) => {
    await prepare(page, base)
    await arrive(page, '/designed-tech')

    const picker = page.locator('[data-class-picker]').first()

    await picker.click({ timeout: TIMEOUT })
    await page.keyboard.type(CLASS_NAME)
    await page.locator('.menuable__content__active .v-list-item').first().waitFor({ timeout: TIMEOUT })
    await page.keyboard.press('Enter')
    await page.locator('[data-class-ships] tbody tr').first().waitFor({ timeout: TIMEOUT })

    // The last listed ship whose fleet is in another system than the first one's, so a button that opens another row's system shows.
    const rows = await page.locator('[data-class-ships] [data-ship-name]').evaluateAll((elements) => elements.map((element) => Number(element.getAttribute('data-ship-id'))))
    const systems = rows.map(systemOfShip)
    const index = systems.findIndex((system, at) => at > 0 && system !== null && system !== systems[0])
    const shipId = rows[index >= 0 ? index : 0]
    const system = systemOfShip(shipId)

    if (system === null) {
      throw new Error('the fixture holds no listed Calypso in a fleet with a system')
    }

    await page.locator(`[data-class-ships] tbody tr:has([data-ship-name][data-ship-id="${shipId}"]) [data-centre-map]`).first().click({ timeout: SETTLE }).catch(() => {})
    await page.waitForFunction(() => window.$app.$route.path === '/map', null, { timeout: SETTLE }).catch(() => {})
    await page.waitForFunction(() => { const view = window.$app.$route.matched[0].instances.default; return Boolean(view && view.ready && view.graph) }, null, { timeout: TIMEOUT }).catch(() => {})
    await page.waitForFunction(({ id, near }) => {
      const view = window.$app.$route.matched[0].instances.default
      const node = view && view.graph && view.graph.getElementById(String(id))

      if (!node || node.empty()) {
        return false
      }

      const drawn = node.renderedPosition()

      return Math.abs(drawn.x - view.graph.width() / 2) <= near && Math.abs(drawn.y - view.graph.height() / 2) <= near
    }, { id: system, near: NEAR }, { timeout: SETTLE }).catch(() => {})

    const seen = await mapState(page)

    check('centre-link: the button opens the Galaxy Map on the system of the ship\'s fleet', seen.route.path === '/map' && seen.route.system === String(system))
    check('centre-select: the map selects that system and nothing else', JSON.stringify({ ids: seen.ids, nodes: seen.nodes }) === JSON.stringify({ ids: [system], nodes: [system] }))
    check('centre-view: the system\'s node is drawn at the middle of the canvas', seen.offset !== null && Math.abs(seen.offset.x) <= NEAR && Math.abs(seen.offset.y) <= NEAR)
    check('centre-visible: the map stays within the window, so the centred system is in sight', seen.onScreen !== null && seen.onScreen.x > 0 && seen.onScreen.x < seen.onScreen.width && seen.onScreen.y > 0 && seen.onScreen.y < seen.onScreen.height)

    // A pan or zoom of the player's own while the view is being centred ends the centring: the view stays where the player left it and a resize does not carry it back.
    const held = await page.evaluate(async (id) => {
      const view = window.$app.$route.matched[0].instances.default
      const other = view.graph.nodes().filter((node) => node.id() !== String(id))[0]
      const frame = () => new Promise((resolve) => requestAnimationFrame(resolve))
      const until = async (test, frames) => {
        for (let at = 0; at < frames && !test(); at += 1) {
          await frame()
        }

        return test()
      }
      const stage = () => `${view.graph.width()}x${view.graph.height()}`
      // The stage has settled when its size has held for 20 frames and no centring or animation is running.
      let last = stage()
      let steady = 0

      const settled = await until(() => {
        steady = stage() === last ? steady + 1 : 0
        last = stage()

        return steady >= 20 && view.centring === null && !view.graph.animated()
      }, 600)

      view.centreOn(other, 3)

      // The centring is set by the call itself, so the player's zoom comes while it runs whatever the load.
      const running = view.centring !== null

      view.graph.emit('scrollzoom')
      await frame()

      const at = { pan: { ...view.graph.pan() }, zoom: view.graph.zoom() }

      await until(() => false, 40)

      const after = { pan: { ...view.graph.pan() }, zoom: view.graph.zoom() }

      return { settled, running, centring: view.centring !== null, dx: after.pan.x - at.pan.x, dy: after.pan.y - at.pan.y, dz: after.zoom - at.zoom }
    }, system)
    const moved = Math.abs(held.dx) + Math.abs(held.dy) + Math.abs(held.dz)

    check(`centre-user: a zoom or pan of the player's own ends a running centring and the view stays where it was left (${held.settled ? 'stage settled' : 'stage never settled'}; centring ${held.running ? 'started' : 'did not start'} and ${held.centring ? 'is still set' : 'is cleared'}; the view moved by ${held.dx.toFixed(2)}, ${held.dy.toFixed(2)} and a zoom of ${held.dz.toFixed(3)})`, held.running && !held.centring && moved < 0.5)
  },
}

// [name, file, [[from, to], ...], the checks that must fail]
const FAULTS = [
  ['the button opens the map on the fleet id', PAGE, [['mapLink: ship.SystemID > 0 ? linkTo.map(ship.SystemID) : null', 'mapLink: ship.SystemID > 0 ? linkTo.map(ship.FleetID) : null']], ['centre-link', 'centre-select', 'centre-view']],
  ['the button opens the map on no system', SHIPS, [['<page-link v-if="item.mapLink" :to="item.mapLink"', '<page-link v-if="item.mapLink" :to="{ path: \'/map\', query: {} }"']], ['centre-link', 'centre-select', 'centre-view']],
  ['the map centres by a centre and a zoom given together', MAP, [['this.graph.animate({ zoom, pan: { x: this.graph.width() / 2 - position.x * zoom, y: this.graph.height() / 2 - position.y * zoom } }, {', 'this.graph.animate({ center: { eles: node }, zoom }, {']], ['centre-view']],
  ['a user zoom does not end a centring', MAP, [['        this.fitted = false\n        this.endCentring()', '        this.fitted = false']], ['centre-user']],
  ['a resize while centring keeps the pan', MAP, [['        if (this.centring) {\n          graph.stop()', '        if (false) {\n          graph.stop()']], ['centre-view']],
  ['the side panel stretches the map past the window', MAP, [['    flex: 1 1 0;\n    min-height: 360px;', '    flex: 1 1 auto;\n    min-height: 360px;']], ['centre-visible']],
  ['the list has no map button', SHIPS, [['<page-link v-if="item.mapLink" :to="item.mapLink"', '<page-link v-if="false" :to="item.mapLink"']], ['centre-link', 'centre-select', 'centre-view']],
]

const main = async () => {
  const server = await startPageServer({ save: FIXTURE.file, root })
  const chrome = await require('playwright').chromium.launch()
  let checks = 0
  let failures = 0
  const report = (name, ok, detail = '') => {
    checks += 1
    failures += ok ? 0 : 1
    console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? `: ${detail}` : ''}`)
  }
  const play = async () => {
    const found = []
    const [result] = await runE2e([{ ...spec, run: (context) => spec.run({ ...context, check: (name, ok) => found.push({ key: name.split(':')[0], name, ok }) }) }], { server, chrome, workers: 1, limit: 240000 })

    return { found, result }
  }

  try {
    await server.warm(chrome, { routes: ['/designed-tech', '/map'] })

    const head = await play()

    head.found.forEach(({ name, ok }) => report(name, ok))

    if (!head.result.ok) {
      report(spec.name, false, head.result.detail)
    }

    if (mutating()) {
      for (const [name, file, patches, fails] of FAULTS) {
        server.replace(file, patches.reduce((text, [from, to]) => plantedPatch(file, text, from, to), fs.readFileSync(path.join(root, file), 'utf8')))

        const planted = await play()
        // A check the run never reached, because an earlier step of the player's did not happen, has failed.
        const failed = new Set([...planted.found.filter(({ ok }) => !ok).map(({ key }) => key), ...KEYS.filter((key) => !planted.found.some((entry) => entry.key === key))])
        const missed = fails.filter((key) => !failed.has(key))

        report(`fault caught: ${name}`, missed.length === 0, missed.length ? `not failed: ${missed.join(', ')}` : '')
        server.replace(file, null)
        await server.reset()
      }
    }
  } finally {
    await chrome.close()
    await server.stop()
  }

  console.log(`${checks - failures} of ${checks} checks passed`)
  process.exitCode = failures ? 1 : 0
}

if (require.main === module) {
  main().catch((error) => {
    console.error(error)
    process.exitCode = 2
  })
}
