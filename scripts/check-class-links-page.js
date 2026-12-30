/*
  Checks the links between the Propulsion Planner, the Class Planner and Shipyards in a browser over a copy of the played save: an alternative goes to its refit and its yards and back, Back brings each state back, and a link that no longer holds, or whose answer comes after the race changed, opens nothing else.

  Run: bun scripts/check-class-links-page.js

  The oracle is SQL on the save and the arithmetic here: one more of a part adds its Cost, and a refit costs the BP added x (1 + 0.2 + the change in size over the size of the source). Prints `N of N class link page checks passed`; a failed check sets exit code 1.
*/
const path = require('path')
const { Database } = require('bun:sqlite')
const { chromium } = require('playwright')
const assert = require('./lib/bounded-assert')
const { PLAYED } = require('./lib/fixtures')
const { startPageServer } = require('./lib/page-server')
const { openRoute } = require('./lib/app-page')
const { observe } = require('./lib/browser-observe')

const LIMIT = 30000
const CLASS = 76214
const OTHER_RACE = 910
const ENGINE = 1
const OPEN = { game: PLAYED.gameName, race: 'United Earth Federation', GameID: PLAYED.gameId, RaceID: PLAYED.raceId }

const saved = new Database(path.resolve(__dirname, '..', PLAYED.file), { readonly: true })
const base = saved.query('select ClassName as name, Size as size, Cost as cost from FCT_ShipClass where ShipClassID = ?').get(CLASS)
const engine = saved.query('select c.SDComponentID as id, c.Name as name, c.Cost as cost, c.Size as size, p.NumComponent as count from FCT_ClassComponent p join FCT_ShipDesignComponents c on c.SDComponentID = p.ComponentID where p.ClassID = ? and c.ComponentTypeID = ?').get(CLASS, ENGINE)
const stranger = saved.query('select ShipClassID as id, ClassName as name from FCT_ShipClass where GameID = ? and RaceID = ? limit 1').get(PLAYED.gameId, OTHER_RACE)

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
const textOf = (page, selector) => page.locator(selector).first().innerText({ timeout: LIMIT })
const press = (page, selector) => page.locator(selector).first().click({ timeout: LIMIT })
const field = (page, name) => page.locator(`[${name}] input, input[${name}]`).first()
const notice = (page, state) => page.locator(`[data-variant="notice"][data-variant-state="${state}"]`).waitFor({ timeout: LIMIT })
const SHOWN = '(found) => found.linkState && found.linkState.state !== "pending" && found.ready'

const main = async () => {
  const server = await startPageServer({ save: PLAYED.file })
  const browser = await chromium.launch({ headless: true })

  try {
    await server.warm(browser, { routes: ['/class-planner', '/shipyards', '/propulsion'] })
    const errors = []
    const seen = await observe(browser, async ({ page: first, step }) => {
      const context = first.context()

      context.on('page', (opened) => opened.on('pageerror', (error) => errors.push(error.message)))
      const { page } = await openRoute(context, server.url, { ...OPEN, route: `/class-planner?class=${CLASS}` })

      await holds(page, '(found, id) => found.ready && found.work && found.records && found.work.baseId === id', CLASS)
      step('the saved class')
      await check('class: the saved class goes to its yards by its ID, with its size, cost and crew, and Back returns to it', async () => {
        await view(page, '(found) => found.edit({ selected: "saved" })')
        await press(page, '[data-shipyards-link="readiness"]')
        await holds(page, '(found, id) => found.toId === id && found.classById && found.classById[id]', CLASS)
        assert.deepStrictEqual(await query(page), { path: '/shipyards', view: 'readiness', to: String(CLASS) })
        assert.ok((await textOf(page, '[data-readiness="class"]')).replace(/'/g, '').includes(`${Math.round(base.size * 50)} t`))
        assert.strictEqual(await page.locator('[data-variant="notice"]').count(), 0)
        await page.goBack()
        await holds(page, '(found, id) => found.work && found.work.baseId === id', CLASS)
      })

      step('an alternative with one more engine')
      await view(page, '(found) => { const { key } = found.fits.find(({ saved }) => !saved); found.edit({ selected: key, name: "Yard study" }) }')
      await view(page, '(found, id) => { const { plan } = found.fit; found.changePlan({ ...plan, parts: plan.parts.map((part) => (part.id === id ? { ...part, count: part.count + 1 } : part)) }) }', engine.id)
      await check('unsaved: an alternative with unsaved changes has no way to the yards and says why, and nothing was saved', async () => {
        await page.locator('[data-plan="shipyards-unsaved"]').waitFor({ timeout: LIMIT })
        assert.strictEqual(await page.locator('[data-shipyards-link]').count(), 0)
        assert.strictEqual(await view(page, '(found) => found.plans.entries.length'), 0)
      })
      await press(page, '[data-planner-action="save"]')
      await page.locator('[data-shipyards-link="refit-from"]').waitFor({ timeout: LIMIT })
      const kept = await query(page)
      const { sizeHS } = await view(page, '(found) => ({ sizeHS: found.fit.evaluation.figures.sizeHS.value })')

      await check('saved: the page follows the saved plan, its alternative and its name', () => assert.deepStrictEqual([kept.path, Boolean(kept.plan), kept.alternative, Boolean(kept.name), kept.class], ['/class-planner', true, '1', true, undefined]))
      const ends = { plan: kept.plan, alternative: '1', name: kept.name }

      const opened = { path: '/shipyards', from: String(CLASS), ...ends, find: 'shipyards.selected-refit' }

      await press(page, '[data-shipyards-link="refit-from"]')
      await notice(page, 'held')
      await holds(page, SHOWN)
      await check('refit: the refit from the saved class to the alternative names both and costs what the SQL rows give', async () => {
        assert.deepStrictEqual(await query(page), opened)
        const read = await view(page, '(found) => ({ from: found.pair.from.id, to: found.pair.to.hypothetical, name: found.pair.to.name, total: found.detail.total.value, changed: found.detail.changes.filter(({ from, to }) => to > from).map(({ id, from, to }) => [id, to - from]), states: found.yardRows.map(({ state }) => state) })')
        const added = read.changed.reduce((sum, [id, count]) => sum + count * saved.query('select Cost from FCT_ShipDesignComponents where SDComponentID = ?').get(id).Cost, 0)
        const expected = added * (1.2 + Math.abs(sizeHS - base.size) / base.size)

        assert.ok(added >= engine.cost - 1e-9)
        assert.ok(Math.abs(read.total - expected) < 1e-6 * expected, `${read.total} != ${expected}`)
        assert.deepStrictEqual([read.from, read.to], [CLASS, true])
        assert.ok(read.name.includes(base.name) && /hypothetical/i.test(read.name), read.name)
        assert.ok(read.states.length > 0 && !read.states.includes('capable'))
      })
      await press(page, '[data-variant="planner"]')
      await holds(page, '(found, uuid) => found.entry && found.entry.uuid === uuid && found.fit && !found.fit.saved', kept.plan)
      await check('back: the notice returns to the same alternative, and Back to the refit', async () => {
        assert.deepStrictEqual(await query(page), kept)
        await page.goBack()
        await notice(page, 'held')
        assert.deepStrictEqual(await query(page), opened)
      })
      await goTo(page, { path: '/shipyards', query: { to: String(CLASS), ...ends } })
      await holds(page, '(found, id) => found.pair && found.pair.to.id === id && found.pair.from.hypothetical', CLASS)
      await check('reverse: the refit back is from the alternative to the saved class', async () => assert.deepStrictEqual(await view(page, '(found) => found.detail.changes.filter(({ from, to }) => to < from).length > 0 && found.pair.to.id'), CLASS))
      await goTo(page, { path: '/shipyards', query: { view: 'readiness', ...ends } })
      await holds(page, '(found) => found.variantUsed && found.variant')
      await check('readiness: no yard can start the alternative now, in the rows or in the verdict', async () => {
        const drawn = await textOf(page, '.class-readiness')

        assert.ok(!/can start now|\bNow\b/.test(drawn), drawn.slice(0, 400))
        assert.deepStrictEqual(await query(page), { path: '/shipyards', view: 'readiness', ...ends })
      })
      await check('picker: the outline of a class picker leaves room for its whole label when the class becomes hypothetical', async () => {
        const cuts = () => page.evaluate(() => [...document.querySelectorAll('.class-picker')].map((picker) => {
          const [gap, label] = ['legend', 'label'].map((part) => picker.querySelector(part).getBoundingClientRect())

          return { label: picker.querySelector('label').textContent, cut: label.left < gap.left - 1 || label.right > gap.right + 1 }
        }).filter(({ label }) => label.includes('hypothetical')))

        for (const [from, to] of [[{ view: 'readiness', to: String(CLASS) }, { view: 'readiness', ...ends }], [{ view: 'refits', from: String(CLASS), to: String(CLASS) }, { view: 'refits', from: String(CLASS), ...ends }]]) {
          await goTo(page, { path: '/shipyards', query: from })
          await holds(page, '(found, id) => found.toId === id && !found.shownLink', CLASS)
          await page.waitForTimeout(500)
          await goTo(page, { path: '/shipyards', query: to })
          await holds(page, '(found) => found.variantUsed && found.variant')
          await page.waitForTimeout(500)
          const read = await cuts()

          assert.deepStrictEqual(read.map(({ cut }) => cut), [false], JSON.stringify(read))
        }
      })
      await check('stored: the picks of the page are not replaced by the alternative', async () => {
        const stored = () => page.evaluate(() => {
          const { config, racePrefix } = window.$app.$store.getters

          return ['From', 'To'].map((end) => config.get(`${racePrefix}.shipyards${end}Class`, null))
        })

        await goTo(page, { path: '/shipyards', query: { from: String(CLASS), ...ends } })
        await holds(page, '(found) => found.pair && found.pair.to.hypothetical')
        const [before] = await stored()
        const picked = await view(page, '(found) => found.toId')

        await view(page, '(found) => found.swapPair()')
        await holds(page, '(found, id) => found.fromId === id && found.pair', picked)
        await view(page, '(found, id) => found.pickClass("fromId", id)', picked)
        await page.waitForTimeout(100)
        assert.deepStrictEqual(await stored(), [before, CLASS])
      })

      step('links that no longer hold')
      for (const [name, change, state] of [['renamed', { name: 'Another name' }, 'renamed'], ['removed', { alternative: '3', name: 'Third' }, 'removed'], ['deleted', { plan: '3f1c2b4a-0d5e-4f60-8a71-92b3c4d5e6f7' }, 'plan-missing']]) {
        await goTo(page, { path: '/shipyards', query: { view: 'readiness', ...ends, ...change } })
        await notice(page, state)
        await check(`gone: a ${name} alternative is told on both pages and no class is opened for it`, async () => {
          assert.deepStrictEqual(await view(page, '(found) => [found.variant, found.classById[found.toId] || null]'), [null, null])
          assert.ok((await textOf(page, '[data-variant="next"]')).length > 0, 'the notice does not say what to do')
          await goTo(page, { path: '/class-planner', query: { ...ends, ...change } })
          await page.locator('[data-planner="notice"]').waitFor({ timeout: LIMIT })
          assert.deepStrictEqual(await query(page), { path: '/class-planner', ...ends, ...change })
        })
      }
      for (const [name, given] of [['a plan without one of its alternatives', { view: 'readiness', plan: kept.plan }], ['an alternative beside two classes', { from: String(CLASS), to: String(CLASS), ...ends }], ['an alternative that is no number', { view: 'readiness', plan: kept.plan, alternative: 'x' }]]) {
        await goTo(page, { path: '/shipyards', query: given })
        await notice(page, 'refused')
        await check(`refused: a link with ${name} is not applied in part, stays in the address and is refused again on Back`, async () => {
          const shown = () => view(page, '(found) => [found.fromId, found.toId, found.linkedPlan]')

          assert.deepStrictEqual([await query(page), await shown()], [{ path: '/shipyards', ...given }, [null, null, null]])
          await goTo(page, '/shipyards?view=yards')
          await holds(page, '(found) => found.view === "yards"')
          await page.goBack()
          await notice(page, 'refused')
          assert.deepStrictEqual([await query(page), await shown()], [{ path: '/shipyards', ...given }, [null, null, null]])
        })
      }

      const refusedLink = { path: '/shipyards', query: { view: 'readiness', plan: kept.plan } }
      const noRefusal = async () => {
        await page.waitForTimeout(100)
        assert.deepStrictEqual([await page.locator('[data-variant="notice"]').count(), (await query(page)).plan], [0, undefined])
      }

      await check('refused: a class that is picked, or another view, ends the refusal for good', async () => {
        await goTo(page, refusedLink)
        await notice(page, 'refused')
        await view(page, '(found, id) => found.pickClass("toId", id)', CLASS)
        await holds(page, '(found, id) => found.toId === id && !found.shownLink', CLASS)
        await view(page, '(found) => found.pickClass("toId", null)')
        await noRefusal()
        await goTo(page, refusedLink)
        await notice(page, 'refused')
        await view(page, '(found) => { found.view = "yards" }')
        await holds(page, '(found) => found.view === "yards" && !found.shownLink')
        await view(page, '(found) => { found.view = "readiness" }')
        await noRefusal()
      })

      await goTo(page, '/shipyards?view=yards')
      await holds(page, '(found) => found.view === "yards"')
      await goTo(page, { path: '/class-planner', query: ends })
      await holds(page, '(found, uuid) => found.entry && found.entry.uuid === uuid && found.keptFit', kept.plan)
      await check('save: saving an opened plan again, renamed or not, adds no history entry, so one Back leaves the page', async () => {
        const entries = await page.evaluate(() => window.history.length)
        const seenQueries = await page.evaluate(() => {
          window.queries = []
          window.$app.$router.afterEach((to) => window.queries.push(to.query.alternative || 'none'))
          return window.queries
        })
        const save = async () => {
          await press(page, '[data-planner-action="save"]')
          await holds(page, '(found) => found.keptFit && !found.changedElsewhere && !found.dirty')
        }

        assert.deepStrictEqual(seenQueries, [])
        await view(page, '(found) => found.changePlan({ ...found.fit.plan, months: found.fit.plan.months + 1 })')
        await save()
        await field(page, 'data-plan-field="name"').fill('Renamed study')
        await save()
        await page.waitForTimeout(100)
        assert.strictEqual((await query(page)).name, 'Renamed study')
        await field(page, 'data-plan-field="name"').fill(kept.name)
        await save()
        assert.ok((await page.evaluate(() => window.queries)).every((alternative) => alternative === '1'), 'the link lost its alternative while the plan was saved')
        assert.strictEqual(await page.evaluate(() => window.history.length), entries)
        await page.goBack()
        await holds(page, '(found) => found.view === "yards"')
        assert.strictEqual((await query(page)).path, '/shipyards')
      })
      await goTo(page, { path: '/class-planner', query: ends })
      await holds(page, '(found, uuid) => found.entry && found.entry.uuid === uuid && found.keptFit', kept.plan)
      await view(page, `(found) => {
        const entry = found.plans.entries.find(({ uuid }) => uuid === found.entry.uuid)
        const [only] = entry.payload.alternatives

        found.records.repository.update(found.scope, entry.uuid, entry.revision, { payload: { ...entry.payload, alternatives: [{ ...only, name: 'Put first elsewhere' }, only] }, links: entry.links })
        found.recordRevision += 1
      }`)
      await check('elsewhere: a plan that another window changed has no links until it is opened again, and the page says so', async () => {
        await page.locator('[data-plan="shipyards-changed"]').waitFor({ timeout: LIMIT })
        assert.deepStrictEqual([await page.locator('[data-shipyards-link]').count(), await view(page, '(found) => [found.recordedFit, found.deployment.to]')], [0, [null, null]])
        await press(page, '[data-plan-action="reopen"]')
        await page.locator('[data-shipyards-link="readiness"]').waitFor({ timeout: LIMIT })
        assert.strictEqual(await view(page, '(found) => found.keptFit.name'), 'Put first elsewhere')
      })
      await goTo(page, `/class-planner?class=${stranger.id}`)
      await holds(page, '(found, id) => found.message.includes(String(id))', stranger.id)
      await check('race: a class of another race is told without its name, on both pages', async () => {
        assert.ok(!(await textOf(page, '[data-planner="notice"]')).includes(stranger.name))
        await goTo(page, `/shipyards?view=readiness&to=${stranger.id}`)
        await holds(page, '(found, id) => found.classStandings[id]', stranger.id)
        const told = await textOf(page, '.class-readiness')

        assert.ok(told.includes(String(stranger.id)) && !told.includes(stranger.name), told)
      })

      step('a switch during the read')
      await goTo(page, '/shipyards?view=readiness')
      await holds(page, '(found) => found.ready && !found.linkState')
      // Two stand-ins for the open save, each answering only once it is let go.
      await page.evaluate(() => {
        const { state } = window.$app.$store
        const real = state.database

        window.gates = [0, 1].map(() => {
          let open = null
          const gate = new Promise((resolve) => { open = resolve })
          const database = Object.create(real, { query: { value: async (...args) => { await gate; return real.query(...args) } }, _isVue: { value: true } })

          return { open, database }
        })
        window.gates.push({ database: real })
        window.$app.$store.commit('replaceDatabase', { database: window.gates[0].database })
      })
      await goTo(page, { path: '/shipyards', query: { view: 'readiness', ...ends } })
      await holds(page, '(found) => found.linkState && found.linkState.state === "pending"')
      await page.evaluate(() => {
        window.$app.$store.commit('replaceDatabase', { database: window.gates[1].database })
        window.gates[0].open()
      })
      await page.waitForTimeout(500)
      await check('switch: an answer of the save that was open before is not taken, and the one of the open save is', async () => {
        assert.deepStrictEqual(await view(page, '(found) => [found.linkState.state, found.variant]'), ['pending', null])
        await page.evaluate(() => window.gates[1].open())
        await holds(page, '(found) => found.variant && found.linkState.applies')
      })
      await page.evaluate(() => window.$app.$store.commit('replaceDatabase', { database: window.gates[2].database }))

      await goTo(page, '/shipyards?view=readiness')
      await holds(page, '(found) => found.ready && !found.linkState')
      await page.evaluate(() => {
        const real = window.gates[2].database
        const gate = new Promise((resolve) => { window.openRace = resolve })

        window.$app.$store.commit('replaceDatabase', { database: Object.create(real, { query: { value: async (...args) => { await gate; return real.query(...args) } }, _isVue: { value: true } }) })
      })
      await goTo(page, { path: '/shipyards', query: { view: 'readiness', ...ends } })
      await holds(page, '(found) => found.linkState && found.linkState.state === "pending"')
      await page.evaluate((race) => {
        window.$app.$store.commit('setRace', race)
        window.openRace()
      }, { RaceID: OTHER_RACE, NPR: true, SpecialNPRID: 0 })
      await holds(page, '(found, race) => found.ready && found.RaceID === race && found.$store.getters.racePrefix', OTHER_RACE)
      await page.waitForTimeout(500)
      await check('switch: an answer that comes after the race changed opens nothing for the other race', async () => {
        assert.deepStrictEqual(await view(page, '(found) => [found.variant, found.linkState && found.linkState.applies || false, found.classOptions.filter(({ id }) => typeof id === "string").length]'), [null, false, 0])
      })

      step('a set of the Propulsion Planner')
      await page.evaluate((race) => window.$app.$store.commit('setRace', race), { RaceID: PLAYED.raceId, NPR: false, SpecialNPRID: 0 })
      await goTo(page, `/propulsion?class=${CLASS}`)
      await holds(page, '(found, race) => found.RaceID === race && found.planSet && !found.planProblem', PLAYED.raceId)
      const set = await view(page, '(found) => ({ count: found.planSet.count, cost: found.planSet.engine.cost, designed: found.planDesigned })')

      await check('propulsion: the page says what a set whose engine is not designed yet leaves unknown', async () => assert.strictEqual(await page.locator('[data-propulsion="plan-limit"]').count(), set.designed ? 0 : 1))
      await press(page, '[data-propulsion-action="save-plan"]')
      await holds(page, '(found, id) => found.entry && found.fit && !found.fit.saved && found.base && found.base.id === id', CLASS)
      await check('propulsion: the set opens as an alternative beside the saved class, with its engines and BP', async () => {
        const read = await view(page, '(found) => ({ saved: found.fits.filter(({ saved }) => saved).length, engines: found.fit.evaluation.entries.filter(({ component }) => component.type.id === 1).map(({ component, count }) => [component.cost, count]) })')

        assert.deepStrictEqual(read, { saved: 1, engines: [[set.cost, set.count]] })
        await press(page, '[data-plan-action="copy"]')
        await holds(page, '(found) => found.fits.length === 3')
        assert.deepStrictEqual(await view(page, '(found) => found.fits.filter(({ saved }) => !saved).map(({ name }) => name)'), ['New propulsion', 'New propulsion 2'])
      })
      await goTo(page, { path: '/shipyards', query: await view(page, '(found) => ({ view: "readiness", plan: found.entry.uuid, alternative: "1", name: found.entry.payload.alternatives[0].name })') })
      await holds(page, '(found) => found.variantUsed && found.variant')
      await check('propulsion: the notice names the engine, and the count line the yards that can take the class', async () => {
        const { name, count, undesigned } = await view(page, '(found) => ({ ...found.variant.engines[0], undesigned: found.variant.undesigned.length })')
        const told = await textOf(page, '[data-variant="notice"]')

        assert.ok(told.includes('New propulsion') && told.includes(`${count} × ${name}`), told)
        assert.deepStrictEqual([count, undesigned], [set.count, set.designed ? 0 : 1])
        if (undesigned) {
          const drawn = await textOf(page, '.class-readiness')
          const [, can, all, cannot] = drawn.match(/(\d+) of (\d+) yards? can take the class once it is designed and researched, on no known day(?: · (\d+) cannot take the class)?/) || []

          assert.ok(Number(can) > 0 && Number(can) + Number(cannot || 0) === Number(all), drawn.slice(0, 400))
        }
      })
    })

    await check('the pages raise no error', () => assert.deepStrictEqual([seen.error, errors], [null, []]))
  } finally {
    await browser.close()
    await server.stop()
    saved.close()
  }

  console.log(`${passed} of ${checks} class link page checks passed`)
}

main().catch((error) => {
  console.error(error)
  process.exitCode = 2
}).finally(() => process.exit())
