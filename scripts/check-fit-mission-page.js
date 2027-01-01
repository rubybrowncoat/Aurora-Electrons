/*
  Checks the end-to-end FIT-MISSION journey in Chromium over a copy of the played save:
  - Apply an engineering/storage package to one of two named alternatives (`Baseline`, `Longer`), save the class plan, and open Shipyards (refit + readiness) and Deployment Planner for `Longer`.
  - Verify proposed-class markers (no `save-date`), `Hangar bays` link preserving `name=Longer`, and saved deployment round-trip.
  - Exercise reopening the saved deployment after `Longer` is moved, renamed (no silent substitution; explicit re-pick at the same slot enables Save and rebinds), removed into slot 1, duplicated (`shared`, no Accept button), externally changed in a second window (`Open again` in `PlanPackages`, `openPlanLink` when `changedElsewhere`, deleted-conflict `reopen`), bare same-subject link preserving unsaved edits, pure rewind (`ahead` alert blocking links until `Use on this save`), and race change clearing variant links.

  bun scripts/check-fit-mission-page.js

  Prints `N of N fit-mission page checks passed`; exit code 1 when a check fails.
*/
const { chromium } = require('playwright')
const assert = require('./lib/bounded-assert')
const { PLAYED } = require('./lib/fixtures')
const { startPageServer } = require('./lib/page-server')
const { openRoute } = require('./lib/app-page')
const { observe } = require('./lib/browser-observe')
const { errorsTold } = require('./lib/page-errors')

const LIMIT = 30000
const CLASS = 76207
const OTHER_CLASS = 76214
const OTHER_RACE = 910
const OPEN = { game: PLAYED.gameName, race: 'United Earth Federation', GameID: PLAYED.gameId, RaceID: PLAYED.raceId }

const vm = 'window.$app.$route.matched[0].instances.default'
const view = (page, read, argument = null) => page.evaluate(`(${read})(${vm}, ${JSON.stringify(argument)})`)
const holds = (page, read, argument = null) => page.waitForFunction(`((found) => Boolean(found && (${read})(found, ${JSON.stringify(argument)})))(${vm})`, null, { timeout: LIMIT })
const goTo = (page, route) => page.evaluate((target) => window.$app.$router.push(target, () => {}, () => {}), route)
const press = (page, selector) => page.locator(selector).first().click({ timeout: LIMIT })
const textOf = (page, selector) => page.locator(selector).first().innerText({ timeout: LIMIT })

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

const rewritePlan = (page, transform) => page.evaluate(`((found) => {
  const { records, scope, planContext } = found
  const repo = records.repository || records
  const [{ record, payload }] = repo.list(scope, { kind: 'planner.classPlan', context: { plan: planContext } })

  return repo.update(scope, record.uuid, record.revision, { payload: { ...payload, alternatives: (${transform})(payload.alternatives) } })
})(${vm})`)

const main = async () => {
  const server = await startPageServer({ save: PLAYED.file })
  const browser = await chromium.launch({ headless: true })

  try {
    await server.warm(browser, { routes: ['/class-planner', '/shipyards', '/deployment'] })
    const errors = []
    const seen = await observe(browser, async ({ page: first, step }) => {
      const context = first.context()

      context.on('page', (opened) => {
        opened.on('pageerror', (error) => errors.push({ step: 'page', text: error.stack || error.message }))
        opened.on('console', (message) => message.type() === 'error' && errors.push({ step: 'console', text: `${message.text()} (${message.location().url || 'no address'})` }))
      })

      step('apply package to one of two named alternatives')
      const { page } = await openRoute(context, server.url, { ...OPEN, route: `/class-planner?class=${CLASS}` })

      await holds(page, '(found, id) => found.ready && found.work && found.records && found.work.baseId === id', CLASS)
      await view(page, '(found) => { const first = found.fits.find(({ saved }) => !saved); found.edit({ name: "Fit mission study" }); found.renameFit({ key: first.key, name: "Baseline" }); found.copyFit(first.key) }')
      await view(page, '(found) => { const alt = found.fits.filter(({ saved }) => !saved)[1]; found.renameFit({ key: alt.key, name: "Longer" }); found.edit({ selected: alt.key }) }')
      await press(page, '[data-plan-action="compare-packages"]')
      await page.locator('[data-plan="packages-table"]').waitFor({ timeout: LIMIT })
      await press(page, '[data-recommended="true"] [data-plan-action="use-package"]')
      await check('unsaved package edit blocks shipyard and deployment links', async () => {
        assert.strictEqual(await page.locator('[data-shipyards-link]').count(), 0)
        assert.strictEqual(await page.locator('[data-plan="deployment-unsaved"]').count(), 1)
      })
      await press(page, '[data-planner-action="save"]')
      await page.locator('[data-shipyards-link="deployment"]').waitFor({ timeout: LIMIT })
      const longerFigures = await view(page, '(found) => ({ uuid: found.entry.uuid, sizeHS: found.fit.evaluation.figures.sizeHS.value, costBP: found.fit.evaluation.figures.costBP.value, crew: found.fit.evaluation.figures.crew.value, speed: found.fit.evaluation.figures.speedKmS.value, fuel: found.fit.evaluation.figures.fuelLitres.value, msp: found.fit.evaluation.figures.msp.value, months: found.fit.evaluation.figures.deploymentMonths.value })')

      step('open Shipyards refit and readiness for Longer')
      await press(page, '[data-shipyards-link="refit-from"]')
      await holds(page, '(found) => found.linkState && found.linkState.state === "held" && found.ready')
      await check('Shipyards opens Longer as hypothetical without ready-now state', async () => {
        assert.strictEqual(await page.locator('[data-variant="notice"]').count(), 1)
        const variant = await view(page, '(found) => found.variantRead.state.variant')

        assert.strictEqual(variant.hypothetical, true)
        assert.strictEqual(variant.plan.name, 'Longer')
        assert.ok(Math.abs(variant.sizeHS - longerFigures.sizeHS) < 1e-6)
        assert.ok(Math.abs(variant.cost - longerFigures.costBP) < 1e-6)
        assert.ok(Math.abs(variant.crew - longerFigures.crew) < 1e-6)
      })
      await page.goBack()
      await holds(page, '(found) => found.ready && found.entry && found.keptFit')

      step('open Deployment for Longer and save deployment')
      await press(page, '[data-shipyards-link="deployment"]')
      await holds(page, '(found) => found.ready && found.evaluation && found.subject && found.subject.type === "plan"')
      await check('Deployment shows proposed-class markers and Hangar bays link keeps name=Longer', async () => {
        assert.strictEqual(await page.locator('[data-mission="proposed-class"]').count(), 1)
        assert.strictEqual(await page.locator('[data-mission="save-date"]').count(), 0)
        assert.strictEqual(await page.locator('[data-chip="proposed"]').count(), 1)
        const row = await view(page, '(found) => found.basis.ships[0]')

        assert.ok(Math.abs(row.fuelCapacity.value - longerFigures.fuel) < 1e-6)
        assert.ok(Math.abs(row.supplyCapacity.value - longerFigures.msp) < 1e-6)
        assert.ok(Math.abs(row.deployment.planned.value - longerFigures.months) < 1e-6)
        const baysHref = await page.locator('[data-carriers-link="bays"]').first().getAttribute('href')

        assert.ok(decodeURIComponent(baysHref || '').includes('name=Longer'), baysHref)
      })
      await check('a duration committed on blur does not swallow the first click to fill the tanks and stores', async () => {
        await press(page, '[data-mode="days"]')
        await page.locator('[data-mission="days"] input').fill('30')
        await press(page, '[data-mission-action="fresh"]')
        await holds(page, '(found) => found.work.days === 30')
        assert.deepStrictEqual(await view(page, '(found) => found.work.state'), { clockYears: 0, deploymentMonths: 0, fuelShare: 1, supplyShare: 1 })
      })
      await view(page, '(found) => { found.edit({ name: "Longer patrol", returnTo: "origin", cruise: 0.5, state: { ...found.work.state, fuelShare: 0.5 } }) }')
      await press(page, '[data-mission-action="save"]')
      await page.locator('[data-mission-action="save-new"]').waitFor({ timeout: LIMIT })
      const depUuid = await view(page, '(found) => found.work.record.uuid')

      step('bare same-subject link preserves unsaved edits')
      await view(page, '(found) => found.edit({ days: 45 })')
      await goTo(page, `/deployment?plan=${longerFigures.uuid}&alternative=2&name=Longer`)
      await page.locator('[data-mission="pending"]').waitFor({ timeout: LIMIT })
      await press(page, '[data-mission-action="keep"]')
      await check('bare same-subject link asks before discarding edits and keeps days=45', async () => {
        assert.strictEqual(await view(page, '(found) => found.work.days'), 45)
        assert.strictEqual(await view(page, '(found) => found.dirty'), true)
      })
      await press(page, '[data-mission-action="save"]')
      await holds(page, '(found) => !found.dirty')

      step('saved deployment reopen across moved, renamed, removed and shared alternatives')
      await rewritePlan(page, '([first, second]) => [second, first]')
      await page.evaluate(() => window.dispatchEvent(new Event('focus')))
      await holds(page, '(found) => found.evaluation && found.work.subject.alternative === 1')
      await check('moved alternative follows Longer to slot 1 without dirtying', async () => {
        assert.strictEqual(await view(page, '(found) => found.planned.alternative.name'), 'Longer')
        assert.strictEqual(await view(page, '(found) => found.dirty'), false)
      })

      await rewritePlan(page, '([first, second]) => [{ ...first, name: "Longer Mk II" }, second]')
      await page.evaluate(() => window.dispatchEvent(new Event('focus')))
      await page.locator('[data-mission="held"]').waitFor({ timeout: LIMIT })
      await check('renamed alternative holds figures instead of silently substituting', async () => {
        assert.strictEqual(await page.locator('tr[data-ship], [data-tile]').count(), 0)
        assert.strictEqual(await page.locator('[data-issue="plan"]').count(), 1)
      })
      await check('a held deployment cannot be cloned onto the replacement in its slot', async () => {
        assert.strictEqual(await page.locator('[data-mission-action="save-new"]').isDisabled(), true)
        await view(page, '(found) => found.save({ asNew: true })')
        assert.deepStrictEqual(await view(page, '(found) => found.deployments.entries.map(({ uuid, payload }) => [uuid, payload.names.alternative])'), [[depUuid, 'Longer']])
      })
      await view(page, '(found) => found.edit({ days: 50 })')
      await holds(page, '(found) => found.dirty')
      await press(page, '[data-mission-action="save"]')
      await holds(page, '(found) => !found.dirty')
      await check('saving unrelated edit after move-then-rename preserves broken renamed plan link', async () => {
        assert.strictEqual(await view(page, '(found) => found.work.days'), 50)
        assert.strictEqual(await view(page, '(found) => found.entry.issues.some(({ type, reason }) => type === "plan" && reason === "renamed")'), true)
        assert.strictEqual(await page.locator('tr[data-ship], [data-tile]').count(), 0)
      })
      await view(page, '(found) => found.edit({ subject: { type: "plan", uuid: found.work.subject.uuid, alternative: 1 } })')
      await holds(page, '(found) => found.evaluation && found.dirty')
      await check('explicit re-pick at same slot enables Save and rebinds cleanly', async () => {
        assert.strictEqual(await page.locator('[data-mission-action="save"]').isEnabled(), true)
        assert.strictEqual(await page.locator('[data-mission-action="save-new"]').isEnabled(), true)
      })
      await press(page, '[data-mission-action="save"]')
      await holds(page, '(found) => !found.dirty && found.entry.issues.length === 0')

      await rewritePlan(page, '([first, second]) => [second]')
      await page.evaluate(() => window.dispatchEvent(new Event('focus')))
      await page.locator('[data-mission="held"]').waitFor({ timeout: LIMIT })
      await check('removed alternative whose slot is taken shows changed issue with no tiles or ships drawn', async () => {
        assert.strictEqual(await page.locator('tr[data-ship], [data-tile]').count(), 0)
        assert.strictEqual(await page.locator('[data-issue="plan"][data-issue-status="changed"]').count(), 1)
      })

      await rewritePlan(page, '([only]) => [{ ...only, name: "Longer Mk II" }, { ...only, name: "Longer Mk II" }]')
      await page.evaluate(() => window.dispatchEvent(new Event('focus')))
      await page.locator('[data-mission="held"]').waitFor({ timeout: LIMIT })
      await check('shared alternative name holds figures and hides Accept button', async () => {
        assert.strictEqual(await page.locator('tr[data-ship], [data-tile]').count(), 0)
        assert.strictEqual(await page.locator('[data-mission-action="accept"]').count(), 0)
      })

      // Restore distinct names and delete conflict target to check reopen guard.
      await rewritePlan(page, '([a, b]) => [{ ...a, name: "Longer Mk II" }, { ...b, name: "Baseline" }]')
      await page.evaluate(() => window.dispatchEvent(new Event('focus')))
      await holds(page, '(found) => found.evaluation')
      await page.evaluate(`((found, id) => {
        const entry = found.deployments.entries.find((item) => item.uuid === id)

        found.records.repository.delete(found.scope, entry.uuid, entry.revision)
        found.reopen()
      })(${vm}, ${JSON.stringify(depUuid)})`)
      await check('reopening a deployment deleted elsewhere detaches cleanly without crashing', async () => {
        assert.strictEqual(await view(page, '(found) => found.work.record'), null)
        assert.ok((await textOf(page, '[data-mission="message"]')).length > 0)
      })

      await rewritePlan(page, '([first, second]) => [second]')
      await page.evaluate(() => window.dispatchEvent(new Event('focus')))
      await holds(page, '(found) => found.recordsReady && found.planLost')
      await check('detached work cannot be saved under a replacement and keeps its mission', async () => {
        assert.strictEqual(await page.locator('[data-mission-action="save"]').isDisabled(), true)
        await view(page, '(found) => found.save()')
        assert.deepStrictEqual(await view(page, '(found) => [found.deployments.entries.length, found.work.alternativeName, found.work.days]'), [0, 'Longer Mk II', 50])
      })
      await rewritePlan(page, '([only]) => [{ ...only, name: "Longer Mk II" }, only]')
      await page.evaluate(() => window.dispatchEvent(new Event('focus')))
      await holds(page, '(found) => found.evaluation && found.recordsReady && !found.planLost')
      await press(page, '[data-mission-action="save"]')
      await holds(page, '(found) => found.entry && !found.dirty')
      await press(page, '[data-mission-action="save-new"]')
      await holds(page, '(found) => found.deployments.entries.length === 2')
      await view(page, '(found) => found.reopen()')
      await check('a resolved copy reopens on the named alternative with its original duration', async () => {
        assert.deepStrictEqual(await view(page, '(found) => [found.entry.payload.names.alternative, found.work.subject.alternative, found.work.days]'), ['Longer Mk II', 1, 50])
      })

      step('external record changes while Discard is pending')
      // Use the record writer directly, as above. A second app in this browser context would be refused the history lock.
      const askForRelief = async (days) => {
        await rewritePlan(page, '([first, second]) => [first, second, { ...second, name: "Relief" }]')
        await page.evaluate(() => window.dispatchEvent(new Event('focus')))
        await goTo(page, `/deployment?plan=${longerFigures.uuid}&alternative=3&name=Relief&days=${days}`)
        await page.locator('[data-mission="pending"]').waitFor({ timeout: LIMIT })
      }
      const discardAfter = async (transform) => {
        await rewritePlan(page, transform)
        await press(page, '[data-mission-action="discard"]')
        await page.locator('[data-mission="pending"]').waitFor({ state: 'detached', timeout: LIMIT })
      }

      await page.locator('[data-mission="days"] input').fill('47')
      await page.locator('[data-mission="days"] input').blur()
      await holds(page, '(found) => found.dirty && found.work.days === 47')
      const draft = await view(page, '(found) => found.work')
      const destination = await view(page, '(found) => found.deployments.entries.find((item) => item.uuid !== found.work.record.uuid).uuid')
      await goTo(page, `/deployment?scenario=${destination}`)
      await page.locator('[data-mission="pending"]').waitFor({ timeout: LIMIT })
      await view(page, '(found, id) => { const remote = found.deployments.entries.find((item) => item.uuid === id); found.repository.delete(found.scope, remote.uuid, remote.revision) }', destination)
      await press(page, '[data-mission-action="discard"]')
      await check('a saved deployment deleted before Discard leaves the entire draft in place', async () => {
        assert.deepStrictEqual(await view(page, '(found) => found.work'), draft)
        assert.strictEqual(await view(page, '(found) => found.dirty && !found.pending'), true)
      })
      await askForRelief(12)
      await discardAfter('([first, second]) => [first, second]')
      await check('a removed alternative cannot replace the unsaved deployment on Discard', async () => {
        assert.deepStrictEqual(await view(page, '(found) => found.work'), draft)
        assert.strictEqual(await view(page, '(found) => found.dirty'), true)
        assert.strictEqual(await page.locator('[data-mission="message"]').count(), 1)
      })
      await askForRelief(13)
      await discardAfter('([first, second, third]) => [first, third, second]')
      await check('Discard follows the still valid name to its new slot', async () => {
        await holds(page, '(found) => found.evaluation && !found.planLost')
        assert.deepStrictEqual(await view(page, '(found) => [found.work.alternativeName, found.work.subject.alternative, found.work.days, found.planned.alternative.name]'), ['Relief', 2, 13, 'Relief'])
      })
      await rewritePlan(page, '([first, , second]) => [first, second]')

      step('Class Planner second-window Open again and changedElsewhere openPlanLink')
      await goTo(page, `/class-planner?plan=${longerFigures.uuid}&alternative=1&name=Longer%20Mk%20II`)
      await holds(page, '(found) => found.ready && found.entry && !found.changedElsewhere')
      await rewritePlan(page, '([first, second]) => [second, first]')
      await page.evaluate(() => window.dispatchEvent(new Event('focus')))
      await page.locator('[data-plan="deployment-changed"]').waitFor({ timeout: LIMIT })
      await check('PlanPackages shows Open again when changed elsewhere', async () => {
        assert.strictEqual(await page.locator('[data-plan="shipyards-changed"]').count(), 1)
        assert.strictEqual(await page.locator('[data-shipyards-link]').count(), 0)
      })
      await goTo(page, `/class-planner?plan=${longerFigures.uuid}&alternative=2&name=Longer%20Mk%20II`)
      await holds(page, '(found) => found.ready && found.fit && found.fit.name === "Longer Mk II" && !found.changedElsewhere')

      step('pure rewind ahead notice blocks links until Use on this save')
      const { StartYear, GameTime: originalGameTime } = await view(page, '(found) => ({ StartYear: found.$store.getters.StartYear, GameTime: found.GameTime })')

      await page.evaluate(({ startYear, earlier }) => window.$app.$store.commit('setGameTime', { StartYear: startYear, GameTime: earlier }), { startYear: StartYear, earlier: Math.max(0, originalGameTime - 1000) })
      await page.locator('[data-planner="ahead"]').waitFor({ timeout: LIMIT })
      await check('Class Planner rewind shows ahead alert and hides live links', async () => {
        assert.strictEqual(await page.locator('[data-plan="shipyards-ahead"]').count(), 1)
        assert.strictEqual(await page.locator('[data-plan="deployment-ahead"]').count(), 1)
        assert.strictEqual(await page.locator('[data-shipyards-link]').count(), 0)
      })
      await press(page, '[data-planner-action="move"]')
      await page.locator('[data-shipyards-link="deployment"]').waitFor({ timeout: LIMIT })
      await page.evaluate(({ startYear, time }) => window.$app.$store.commit('setGameTime', { StartYear: startYear, GameTime: time }), { startYear: StartYear, time: originalGameTime })

      step('named bookmarks resolve again after adopting the plan on an earlier save')
      const adopt = async (earlier, alternative) => {
        await goTo(page, `/class-planner?class=${OTHER_CLASS}`)
        await holds(page, '(found, id) => found.ready && !found.entry && found.work.baseId === id', OTHER_CLASS)
        await page.evaluate(({ StartYear, GameTime }) => window.$app.$store.commit('setGameTime', { StartYear, GameTime }), { StartYear, GameTime: originalGameTime - earlier })
        await goTo(page, `/class-planner?plan=${longerFigures.uuid}&alternative=${alternative}&name=Longer%20Mk%20II`)
        await holds(page, '(found) => found.ahead && found.aheadEntry')
        await press(page, '[data-planner-action="move"]')
        await holds(page, '(found) => !found.ahead && !found.aheadEntry')
      }

      await adopt(2000, 1)
      await check('the named alternative moved to slot 2 is selected after a rewind', async () => {
        assert.deepStrictEqual(await view(page, '(found) => [found.fit.name, found.keptFit.alternative]'), ['Longer Mk II', 2])
      })
      await rewritePlan(page, '([first]) => [first]')
      await page.evaluate(() => window.dispatchEvent(new Event('focus')))
      await adopt(3000, 2)
      await check('the missing name after a rewind leaves the previously open class untouched', async () => {
        assert.deepStrictEqual(await view(page, '(found) => [found.work.baseId, found.work.record, found.refused?.name]'), [OTHER_CLASS, null, 'Longer Mk II'])
        assert.strictEqual(await page.locator('[data-shipyards-link]').count(), 0)
      })
      await rewritePlan(page, '([first]) => [first, { ...first, name: "Longer Mk II" }]')
      await page.evaluate(({ startYear, time }) => window.$app.$store.commit('setGameTime', { StartYear: startYear, GameTime: time }), { startYear: StartYear, time: originalGameTime })

      step('race change clears variant link in Shipyards')
      await goTo(page, `/shipyards?view=readiness&plan=${longerFigures.uuid}&alternative=2&name=Longer%20Mk%20II`)
      await holds(page, '(found) => found.linkState && found.linkState.state === "held"')
      await page.evaluate((race) => window.$app.$store.commit('setRace', race), { RaceID: OTHER_RACE, NPR: true, SpecialNPRID: 0 })
      await check('race change drops variant IDs from Shipyards', async () => {
        await holds(page, '(found, race) => found.RaceID === race && !found.linkedPlan', OTHER_RACE)
        assert.strictEqual(await view(page, '(found) => typeof found.toId === "string"'), false)
        assert.strictEqual(await view(page, '(found) => typeof found.fromId === "string"'), false)
      })
    })

    await check('every step of the check was reached', () => assert.ok(!seen.error, `at ${seen.phase}: ${seen.error}`))
    await check('the page raises no error', () => assert.ok(!errors.length, errorsTold(errors)))
    errors.forEach(({ step, text }) => console.error(`page error at "${step}": ${text}`))
  } finally {
    await browser.close()
    await server.stop()
  }

  console.log(`${passed} of ${checks} fit-mission page checks passed`)
}

main().catch((error) => {
  console.error(error)
  process.exitCode = 2
}).finally(() => process.exit())
