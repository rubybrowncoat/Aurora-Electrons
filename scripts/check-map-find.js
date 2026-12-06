/*
  Checks the Ctrl-F system search of the Galaxy Map (src/renderer/pages/map.vue, AE-307-19), in a browser over a copy of the fixture save.

  node scripts/check-map-find.js [--no-mutations]

  What is held, with its oracle taken from the save by SQL written here:
  - key: Ctrl-F on /map moves focus to the find field (the browser's own find is kept from opening), while the same key on another page is left alone and does not focus the map's field;
  - match: a text typed in capitals lists exactly the known systems whose names hold it in any case, no more and no fewer;
  - select: picking a result with the pointer, and the first result with Enter, selects that system on the map (the page's selection holds its id and its graph node is selected) and nothing else.
  - campaign retarget: an existing jump link is still drawn but no longer highlighted after the campaign changes without a change to the graph topology.

  Each planted fault (a copy of the page served in place of it) must fail the checks it names by a value. Prints `N of N checks passed`; a failed check sets exit code 1, a defect of the harness 2.
*/
const path = require('path')
const { startPageServer } = require('./lib/page-server')
const { runE2e } = require('./lib/e2e-runner')
const { installScreen } = require('./lib/browser-observe')
const { FIXTURE, fixtureRows } = require('./lib/fixtures')
const { mutating } = require('./lib/no-mutations')
const { plantedPatch } = require('./lib/mutant-source')
const assert = require('./lib/bounded-assert')
const pageLoading = require('./page-loading')

const root = path.resolve(__dirname, '..')
const MAP = 'src/renderer/pages/map.vue'
const TIMEOUT = 90000
// The longest a step the page takes by itself is waited for before the value it should have made is read as it stands.
const SETTLE = 8000
const TYPED = 'ASSIOP'
const FIRST_TYPED = 'HERCUL'

// The names of the known systems that hold `text` in any case, by SQL.
const namesHolding = (text) => fixtureRows('select Name from FCT_RaceSysSurvey where GameID = ? and RaceID = ? and lower(Name) like ?', FIXTURE.gameId, FIXTURE.raceId, `%${text.toLowerCase()}%`).map((row) => row.Name).sort()

const idOf = (name) => fixtureRows('select SystemID from FCT_RaceSysSurvey where GameID = ? and RaceID = ? and Name = ?', FIXTURE.gameId, FIXTURE.raceId, name)[0].SystemID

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

// Presses Ctrl-F and reports whether the page kept the browser from taking it and what has focus.
const pressFind = async (page) => {
  await page.evaluate(() => {
    document.activeElement.blur()
    window.__findKeys = []
    window.__findListener = (event) => event.key.toLowerCase() === 'f' && window.__findKeys.push(event.defaultPrevented)
    window.addEventListener('keydown', window.__findListener)
  })
  await page.keyboard.press('Control+f')

  return page.evaluate(() => {
    window.removeEventListener('keydown', window.__findListener)

    return { prevented: window.__findKeys, onField: document.activeElement.matches('[data-map-find]') }
  })
}

const mapReady = async (page) => {
  await arrive(page, '/map')
  await page.waitForFunction(() => { const view = window.$app.$route.matched[0].instances.default; return Boolean(view && view.ready && view.graph) }, null, { timeout: TIMEOUT })
}

const listed = (page) => page.evaluate(() => [...document.querySelectorAll('.menuable__content__active .v-list-item .v-list-item__title')].map((element) => element.textContent.trim()))

const selection = (page) => page.evaluate(() => {
  const view = window.$app.$route.matched[0].instances.default

  return { ids: [...view.selectedIds].map(Number), nodes: view.graph.nodes(':selected').map((node) => Number(node.id())) }
})

const typeIn = async (page, text) => {
  await page.keyboard.press('Control+a')
  await page.keyboard.type(text)
  await page.waitForFunction((count) => document.querySelectorAll('.menuable__content__active .v-list-item').length === count, namesHolding(text).length, { timeout: SETTLE }).catch(() => {})
}

const KEYS = ['key-focus', 'key-prevent', 'match', 'select-pick', 'select-enter', 'key-elsewhere', 'key-return', 'campaign-link']

const spec = {
  key: 'find',
  name: 'the map finds and selects known systems and clears link highlights when the campaign changes',
  route: '/map',
  run: async ({ page, base, check }) => {
    await prepare(page, base)
    await mapReady(page)

    const opened = await pressFind(page)

    check('key-focus: Ctrl-F on the map moves focus to the find field', opened.onField === true)
    check('key-prevent: the key is kept from the browser on the map', JSON.stringify(opened.prevented) === JSON.stringify([true]))

    const names = namesHolding(TYPED)

    assert.ok(names.length >= 3, 'the fixture holds at least three systems with the typed text, so a pick is not the first result')
    await typeIn(page, TYPED)
    check('match: capitals match names in any case, all of them', JSON.stringify((await listed(page)).sort()) === JSON.stringify(names))

    const target = names[1]

    await page.locator('.menuable__content__active .v-list-item', { hasText: target }).first().click({ timeout: SETTLE }).catch(() => {})
    await page.waitForFunction(() => window.$app.$route.matched[0].instances.default.selectedIds.length === 1, null, { timeout: SETTLE }).catch(() => {})

    const picked = await selection(page)

    check('select-pick: a result picked with the pointer is the one system selected, in the page and on the graph', JSON.stringify(picked) === JSON.stringify({ ids: [idOf(target)], nodes: [idOf(target)] }))

    await pressFind(page)
    await typeIn(page, FIRST_TYPED)

    const first = (await listed(page))[0] || null
    const firstId = first === null ? null : idOf(first)

    await page.keyboard.press('Enter')
    await page.waitForFunction((id) => window.$app.$route.matched[0].instances.default.selectedIds.map(Number).join() === String(id), firstId, { timeout: SETTLE }).catch(() => {})

    const entered = await selection(page)

    check('select-enter: Enter takes the first result, the one system selected', first !== null && JSON.stringify(entered) === JSON.stringify({ ids: [firstId], nodes: [firstId] }) && namesHolding(FIRST_TYPED).includes(first))

    await arrive(page, '/lagrange')

    const elsewhere = await pressFind(page)

    check('key-elsewhere: Ctrl-F on another page is left to the browser and focuses no map field', JSON.stringify(elsewhere.prevented) === JSON.stringify([false]) && elsewhere.onField === false)

    await mapReady(page)

    const again = await pressFind(page)

    check('key-return: Ctrl-F works again on the map reopened', again.onField === true && JSON.stringify(again.prevented) === JSON.stringify([true]))

    await page.waitForFunction(() => {
      const { $route, $store } = window.$app
      const map = $route.matched[0].instances.default

      return map.mapKey && !map.fitPending && $store.getters['history/campaign']
    }, null, { timeout: TIMEOUT })

    // Inject a settled campaign without replacing the save, so only the campaign's map state can change.
    const before = await page.evaluate(() => {
      const { $route, $store } = window.$app
      const map = $route.matched[0].instances.default
      const edge = map.graph.edges()[0]
      const campaign = $store.getters['history/campaign']

      edge.select()
      edge.addClass('hover')

      const old = { key: map.mapKey, link: [edge.id(), edge.source().id(), edge.target().id()], selected: edge.selected(), hovered: edge.hasClass('hover') }

      $store.commit('history/resolved', { GameID: $store.state.GameID, generation: campaign.generation, resolution: { ...campaign, campaignId: `${campaign.campaignId}-retarget` } })

      return old
    })

    assert.ok(before.selected && before.hovered, 'the first campaign has a highlighted link')
    await page.waitForFunction((key) => {
      const map = window.$app.$route.matched[0].instances.default

      return map.mapKey !== key && !map.fitPending
    }, before.key, { timeout: TIMEOUT })

    const after = await page.evaluate((id) => {
      const edge = window.$app.$route.matched[0].instances.default.graph.getElementById(id)

      return edge.nonempty() ? { link: [edge.id(), edge.source().id(), edge.target().id()], selected: edge.selected(), hovered: edge.hasClass('hover') } : null
    }, before.link[0])

    check('campaign-link: the same link is drawn without the old campaign’s highlight', JSON.stringify(after) === JSON.stringify({ link: before.link, selected: false, hovered: false }))
  },
}

// [name, [[from, to], ...] applied in turn, the checks that must fail]
const FAULTS = [
  ['the key is not bound', [["    window.addEventListener('keydown', this.findKey)\n", '']], ['key-focus', 'key-prevent', 'key-return']],
  ['the key stays bound after the page is left and takes any page', [["    window.removeEventListener('keydown', this.findKey)\n", ''], ['      const field = this.$refs.find\n', '      const field = this.$refs.find || { focus() {}, activateMenu() {} }\n']], ['key-elsewhere']],
  ['another letter opens the search', [["event.key.toLowerCase() !== 'f'", "event.key.toLowerCase() !== 'g'"]], ['key-focus', 'key-prevent', 'key-return']],
  ['the browser keeps its find', [['      event.preventDefault()\n      field.focus()', '      field.focus()']], ['key-prevent', 'key-return']],
  ['the field is not focused', [['      field.focus()\n', ''], ['      field.activateMenu()\n', ''], ['        field.$refs.input.select()\n', '']], ['key-focus', 'key-return']],
  ['the search matches the start of a name in the case typed', [['aria-label="Find a system" data-map-find', 'aria-label="Find a system" data-map-find :filter="(item, query) => item.startsWith(query)"']], ['match']],
  ['a result selects nothing', [['@change="(id) => id && focusSystem(id)"', '@change="() => {}"']], ['select-pick', 'select-enter']],
]

const main = async () => {
  const server = await startPageServer({ save: FIXTURE.file, root })
  const chrome = await require('playwright').chromium.launch()
  const results = []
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
    await server.warm(chrome, { routes: ['/map', '/lagrange'] })

    const head = await play()

    head.found.forEach(({ name, ok }) => report(name, ok))

    if (!head.result.ok) {
      report(spec.name, false, head.result.detail)
    }

    results.push(head)

    if (mutating()) {
      for (const [name, patches, fails] of FAULTS) {
        server.replace(MAP, patches.reduce((text, [from, to]) => plantedPatch(MAP, text, from, to), require('fs').readFileSync(path.join(root, MAP), 'utf8')))

        const planted = await play()
        // A check the run never reached, because an earlier step of the player's did not happen, has failed.
        const failed = new Set([...planted.found.filter(({ ok }) => !ok).map(({ key }) => key), ...KEYS.filter((key) => !planted.found.some((entry) => entry.key === key))])
        const missed = fails.filter((key) => !failed.has(key))

        report(`fault caught: ${name}`, missed.length === 0, missed.length ? `not failed: ${missed.join(', ')}` : '')
      }

      server.replace(MAP, null)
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
