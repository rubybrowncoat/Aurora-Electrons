/*
  Uses the form of the Batches view of the Shipyards page as a player does, in a browser over a copy of the played save: every field is typed or picked from its own menu, by mouse and by keyboard, and nothing is set through the page's code. The batch is saved, met again after a reload, edited, followed to its refit and its yards and back, and deleted. A second tab that may not write, another writer's change or deletion, a renamed class and a rewind are each answered with the view's own buttons; only those outside events are made through the page's code.

  Run: bun scripts/check-release-batches-page.js

  The oracle of what was picked is the stored record, read from the browser's storage, against the IDs the save gives by SQL. Prints `N of N release batch page checks passed`; a failed check sets exit code 1.
*/
const path = require('path')
const { Database } = require('bun:sqlite')
const { chromium } = require('playwright')
const assert = require('./lib/bounded-assert')
const { PLAYED } = require('./lib/fixtures')
const { startPageServer } = require('./lib/page-server')
const { openRoute } = require('./lib/app-page')
const { observe, settled } = require('./lib/browser-observe')

const LIMIT = 30000
const ROUTE = '/shipyards?view=batches'
const OPEN = { game: PLAYED.gameName, race: 'United Earth Federation', GameID: PLAYED.gameId, RaceID: PLAYED.raceId }
const MENU = '.v-menu__content.menuable__content__active'

const saved = new Database(path.resolve(__dirname, '..', PLAYED.file), { readonly: true })
const classOf = (name) => saved.query('select ShipClassID as id, ClassName as name, (select count(*) from FCT_Ship s where s.ShipClassID = c.ShipClassID and s.Destroyed = 0) as ships from FCT_ShipClass c where GameID = ? and RaceID = ? and ClassName = ?').get(PLAYED.gameId, PLAYED.raceId, name)
const techOf = (name) => saved.query('select t.TechSystemID as id, t.Name as name from FCT_ResearchProject p join FCT_TechSystem t on t.TechSystemID = p.TechID where p.GameID = ? and p.RaceID = ? and t.Name = ?').get(PLAYED.gameId, PLAYED.raceId, name)
const SOURCE = classOf('Gabon')
const TARGET = classOf('Czech Republic')
const OTHER = classOf('Pakistan')
// Three running projects: the first is no goal, the other two are kept as research goals first.
const [TECH, GOAL, LAST_GOAL] = ['Shield Regeneration Rate 2', '20cm Laser Focal Size', 'Magnetic Mirror Fusion Reactor'].map(techOf)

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

// The batches in the browser's storage, whatever file they are kept in.
const stored = (page) => page.evaluate(() => {
  const found = []
  const visit = (value) => {
    if (!value || typeof value !== 'object') return
    if (value.kind === 'planner.releaseBatch' && value.payload) found.push({ uuid: value.uuid, revision: value.revision, payload: value.payload, links: value.links })
    else Object.values(value).forEach(visit)
  }

  Object.values(localStorage).forEach((text) => {
    try {
      visit(JSON.parse(text))
    } catch (error) {
      // Not a document.
    }
  })

  return found
})
// What another writer does to the batch at its present revision: `patch` changes the payload and the fingerprint of the class refitted from, null deletes the batch.
const elsewhere = (page, patch) => page.evaluate(async ({ change, oldName }) => {
  let view = document.querySelector('.release-batches').__vue__

  while (!view.repository) view = view.$parent
  const { repository, scope, batches: { entries: [{ uuid }] } } = view
  // A tab asks for the right to write the records with its first save.
  await repository.writable(scope.campaignId)
  const { record: { revision, payload, links } } = repository.list(scope, { kind: 'planner.releaseBatch', context: { objects: view.objects } }).find(({ record }) => record.uuid === uuid)

  if (!change) repository.delete(scope, uuid, revision)
  else repository.update(scope, uuid, revision, { payload: { ...payload, ...change }, links: links.map(({ type, id, fingerprint }) => ({ type, id, fingerprint: oldName && type === 'class' && id === payload.source.id ? JSON.stringify(['class', oldName]) : fingerprint })) })
}, { change: patch, oldName: patch && patch.source ? patch.source.name : null })
const picked = ({ payload: { name, techs, source, target, ships } }) => ({ name, techs: techs.map(({ id }) => id).sort((a, b) => a - b), source: source.id, target: target && target.id, ships })
const ids = (...techs) => techs.map(({ id }) => id).sort((a, b) => a - b)
const route = (page) => page.evaluate(() => ({ path: window.$app.$route.path, ...window.$app.$route.query }))
const field = (page, name) => page.locator(`input[data-batch="${name}"]`)
const action = (page, name) => page.locator(`[data-batch-action="${name}"]`).click({ timeout: LIMIT })
const option = (page, text) => page.locator(`${MENU} .v-list-item`).filter({ hasText: text })
const closed = (page) => page.locator('[data-batch="editor"]').waitFor({ state: 'detached', timeout: LIMIT })
const row = (page, name) => page.locator('.release-batches tbody tr').filter({ has: page.locator('.batch-name', { hasText: name }) }).first()

// Opens the menu of a field and picks an entry with the mouse.
const pickByMouse = async (page, name, text) => {
  await field(page, name).click({ timeout: LIMIT })
  await field(page, name).fill(text)
  await option(page, text).first().click({ timeout: LIMIT })
}
// Types part of an entry and takes it with the arrow and Enter, without the mouse.
const pickByKeyboard = async (page, text) => {
  await page.keyboard.type(text)
  await option(page, text).first().waitFor({ timeout: LIMIT })
  await page.keyboard.press('ArrowDown')
  await page.keyboard.press('Enter')
}
const focused = (page) => page.evaluate(() => document.activeElement && document.activeElement.getAttribute('data-batch'))

const main = async () => {
  assert.ok(SOURCE.ships > 1 && TARGET && OTHER && TECH && GOAL && LAST_GOAL, 'the save lacks a class or a project the check names')
  const server = await startPageServer({ save: PLAYED.file })
  const browser = await chromium.launch({ headless: true })

  try {
    await server.warm(browser, { routes: ['/shipyards', '/technologies'] })
    const seen = await observe(browser, async ({ page: first, step }) => {
      const context = first.context()
      const errors = []

      context.on('page', (opened) => {
        opened.on('pageerror', (error) => errors.push(error.message))
        opened.on('console', (message) => message.type() === 'error' && errors.push(message.text()))
      })
      step('two research goals')
      const { page } = await openRoute(context, server.url, { ...OPEN, route: ROUTE })

      await page.locator('.release-batches').getByText('Research goals', { exact: true }).click({ timeout: LIMIT })
      await page.locator('.goals-view').waitFor({ timeout: LIMIT })
      for (const goal of [GOAL, LAST_GOAL]) {
        const picker = page.locator('.goals-view').getByLabel('Add goal')

        await picker.click({ timeout: LIMIT })
        await picker.fill(goal.name)
        await option(page, goal.name).first().click({ timeout: LIMIT })
        await page.locator('.goals-view').getByRole('button', { name: `Remove ${goal.name}` }).waitFor({ timeout: LIMIT })
      }
      await page.goBack()
      await page.locator('[data-batch-action="new"]:not([disabled])').waitFor({ timeout: LIMIT })

      step('the form')
      await action(page, 'new')
      await check('keyboard: the form opens on the name, and Tab with typing, an arrow and Enter fill the name and both classes', async () => {
        await page.waitForFunction(() => document.activeElement && document.activeElement.getAttribute('data-batch') === 'name', null, { timeout: LIMIT })
        await page.keyboard.type('Autumn refit')
        await page.keyboard.press('Tab')
        assert.strictEqual(await focused(page), 'ships')
        await page.keyboard.type('3')
        await page.keyboard.press('Tab')
        assert.strictEqual(await focused(page), 'source')
        await pickByKeyboard(page, SOURCE.name)
        await page.keyboard.press('Tab')
        assert.strictEqual(await focused(page), 'target')
        await pickByKeyboard(page, TARGET.name)
        assert.deepStrictEqual([await field(page, 'name').inputValue(), (await field(page, 'source').inputValue()).includes(SOURCE.name), (await field(page, 'target').inputValue()).includes(TARGET.name)], ['Autumn refit', true, true])
      })
      await check('goals: the menu of technologies lists the kept goals before every other', async () => {
        await field(page, 'techs').click({ timeout: LIMIT })
        await page.locator(`${MENU} .v-list-item`).nth(2).waitFor({ timeout: LIMIT })
        const top = await page.locator(`${MENU} .v-list-item`).allInnerTexts()

        assert.deepStrictEqual(top.slice(0, 2).map((text) => [GOAL, LAST_GOAL].findIndex(({ name }) => text.includes(name))).sort(), [0, 1])
      })
      await pickByMouse(page, 'techs', TECH.name)
      await check('technologies: the text that found one goes once it is picked, so that the next is found by typing on', async () => {
        assert.strictEqual(await field(page, 'techs').inputValue(), '')
        await pickByKeyboard(page, GOAL.name)
        assert.deepStrictEqual((await page.locator('[data-batch="editor"] .v-chip').allInnerTexts()).map((text) => text.trim()), [TECH.name, GOAL.name])
      })
      await page.keyboard.press('Escape')
      await check('goals: the button adds the goal that is not picked yet, and leaves once all are', async () => {
        await action(page, 'goals')
        await page.locator('[data-batch="editor"] .v-chip').nth(2).waitFor({ timeout: LIMIT })
        assert.strictEqual(await page.locator('[data-batch-action="goals"]').count(), 0)
        assert.deepStrictEqual(await stored(page), [])
      })
      await action(page, 'save')
      await closed(page)
      const [record] = await stored(page)

      await check('save: the stored batch holds the IDs of what was picked and typed, and nothing else', async () => {
        assert.strictEqual((await stored(page)).length, 1)
        assert.deepStrictEqual(picked(record), { name: 'Autumn refit', techs: ids(TECH, GOAL, LAST_GOAL), source: SOURCE.id, target: TARGET.id, ships: 3 })
      })

      step('the reload')
      await page.reload()
      // The same tab, taken to the view again from the page it starts on.
      const { page: again } = await openRoute({ newPage: async () => page }, server.url, { ...OPEN, route: ROUTE })

      await check('reload: the batch is listed with its ships, and the form opens with what was saved', async () => {
        assert.ok((await row(again, 'Autumn refit').innerText()).includes(`3 ships planned of ${SOURCE.ships}`))
        await again.getByRole('button', { name: 'Edit Autumn refit' }).click({ timeout: LIMIT })
        await field(again, 'name').waitFor({ timeout: LIMIT })
        assert.deepStrictEqual([await field(again, 'name').inputValue(), await field(again, 'ships').inputValue(), (await field(again, 'source').inputValue()).includes(SOURCE.name), (await field(again, 'target').inputValue()).includes(TARGET.name)], ['Autumn refit', '3', true, true])
        assert.deepStrictEqual((await again.locator('[data-batch="editor"] .v-chip').allInnerTexts()).map((text) => text.trim()).sort(), [TECH.name, GOAL.name, LAST_GOAL.name].sort())
      })

      // After a reload the browser can still hold the old document's lock. Hold that same lock without a responder until the save has waited through two unanswered questions.
      await check('a delayed grant keeps the batch pending, then stores that edit once without a second Save', async () => {
        await again.evaluate(() => new Promise((resolve) => {
          const key = `aurora-electrons:scenario-records:campaign-${window.$app.$store.getters['history/campaign'].campaignId}`
          const monitor = new BroadcastChannel(key)
          window.__batchQuestions = 0
          monitor.onmessage = ({ data }) => {
            if (data.asks) window.__batchQuestions++
          }
          navigator.locks.request(key, () => {
            const held = new Promise((resolve) => { window.__releaseBatch = resolve })
            resolve()

            return held.finally(() => monitor.close())
          })
        }))

        try {
          await field(again, 'name').fill('Later refit')
          await action(again, 'save')
          await again.waitForFunction(() => window.__batchQuestions >= 2 || document.querySelector('[data-batch="refusal"]') || !document.querySelector('[data-batch="editor"]'), null, { timeout: LIMIT })
          assert.deepStrictEqual(await stored(again), [record])
          assert.strictEqual(await again.locator('[data-batch="refusal"]').count(), 0)
          assert.strictEqual(await again.locator('[data-batch-action="save"]').isDisabled(), true)
        } finally {
          await again.evaluate(() => window.__releaseBatch())
        }
        await closed(again)
        assert.deepStrictEqual((await stored(again)).map(({ uuid, revision, payload }) => [uuid, revision, payload.name]), [[record.uuid, record.revision + 1, 'Later refit']])
        await again.getByRole('button', { name: 'Edit Later refit' }).click({ timeout: LIMIT })
      })

      step('the edit')
      const revised = async (wanted) => {
        await action(again, 'save')
        await closed(again)
        const batches = await stored(again)

        assert.deepStrictEqual(batches.map(({ uuid }) => uuid), [record.uuid])
        assert.deepStrictEqual(picked(batches[0]), wanted)
      }
      const cleared = (name) => again.locator('[data-batch="editor"] .v-input').filter({ has: field(again, name) }).getByRole('button', { name: /clear/i })

      await check('edit: another class, a technology taken out and the target cleared are what is stored, in the same batch', async () => {
        await field(again, 'name').fill('Winter refit')
        await pickByMouse(again, 'source', OTHER.name)
        await cleared('target').click({ timeout: LIMIT })
        await again.locator('[data-batch="editor"] .v-chip').filter({ hasText: GOAL.name }).locator('.v-chip__close').click({ timeout: LIMIT })
        await revised({ name: 'Winter refit', techs: ids(TECH, LAST_GOAL), source: OTHER.id, target: null, ships: 3 })
        assert.strictEqual(await row(again, 'Winter refit').locator('[data-batch-state="unset"]').count(), 2)
      })
      await check('edit: the target is set again from its menu, and the refit and yard have a state', async () => {
        await again.getByRole('button', { name: 'Edit Winter refit' }).click({ timeout: LIMIT })
        await pickByMouse(again, 'source', SOURCE.name)
        await pickByMouse(again, 'target', TARGET.name)
        await revised({ name: 'Winter refit', techs: ids(TECH, LAST_GOAL), source: SOURCE.id, target: TARGET.id, ships: 3 })
        assert.strictEqual(await row(again, 'Winter refit').locator('[data-batch-state="unset"]').count(), 0)
      })

      step('the links')
      const expand = async () => {
        await settled(again, { limit: LIMIT })
        if (!(await again.locator('.batch-detail').count())) await row(again, 'Winter refit').locator('.v-data-table__expand-icon').click({ timeout: LIMIT })
        await again.locator('.batch-detail').waitFor({ timeout: LIMIT })
      }
      // Follows the link beside a heading of the opened row, and returns with Back.
      const follow = async (heading, arrived, wanted) => {
        await expand()
        await again.locator('.batch-detail .font-weight-medium').filter({ hasText: heading }).locator('a').click({ timeout: LIMIT })
        await again.locator(arrived).first().waitFor({ timeout: LIMIT })
        await settled(again, { limit: LIMIT })
        const { path: at, from = null, to = null, view = null } = await route(again)

        assert.deepStrictEqual({ at, from, to, view }, { at: '/shipyards', ...wanted })
        await again.goBack()
        await row(again, 'Winter refit').waitFor({ timeout: LIMIT })
        assert.strictEqual((await route(again)).view, 'batches')
      }

      await check('refit: the link opens the refit between the two classes, and Back returns to the batch', () => follow(/^Refit/, '[data-refit="classes"]', { from: String(SOURCE.id), to: String(TARGET.id), view: null }))
      await check('yard: the link opens the readiness of the target class, and Back returns to the batch', () => follow(/^Yard/, '[data-readiness="class"]', { from: null, to: String(TARGET.id), view: 'readiness' }))

      const NAME = 'Winter refit'
      const openEditor = async (tab, name = NAME) => {
        await tab.getByRole('button', { name: `Edit ${name}` }).click({ timeout: LIMIT })
        await field(tab, 'name').waitFor({ timeout: LIMIT })
      }
      const refused = (tab) => tab.locator('[data-batch="refusal"]').waitFor({ timeout: LIMIT })

      step('the draft')
      await check('draft: a form half filled is there again after the view\'s own link to the research goals and Back, after another view and after a reload, with nothing saved', async () => {
        const holds = async () => {
          await field(again, 'name').waitFor({ timeout: LIMIT })
          assert.deepStrictEqual([await field(again, 'name').inputValue(), await field(again, 'ships').inputValue(), (await stored(again))[0].payload.name], ['Half typed', '2', NAME])
        }

        await openEditor(again)
        await field(again, 'name').fill('Half typed')
        await field(again, 'ships').fill('2')
        await again.locator('.release-batches').getByText('Research goals', { exact: true }).click({ timeout: LIMIT })
        await again.locator('.goals-view').waitFor({ timeout: LIMIT })
        await again.goBack()
        await holds()
        await again.getByRole('button', { name: 'Readiness', exact: true }).click({ timeout: LIMIT })
        await again.locator('.release-batches').waitFor({ state: 'detached', timeout: LIMIT })
        await again.getByRole('button', { name: 'Batches', exact: true }).click({ timeout: LIMIT })
        await holds()
        await again.reload()
        await openRoute({ newPage: async () => again }, server.url, { ...OPEN, route: ROUTE })
        await holds()
        await action(again, 'cancel')
        await closed(again)
      })

      step('a second tab')
      await check('refusal: a tab that may not write says so, keeps the form and stores nothing', async () => {
        // The other tab holds the records of the campaign, through the app's own claim, and this one has not written since its reload.
        const campaign = await again.evaluate(() => window.$app.$store.getters['history/campaign'].campaignId)
        const other = await context.newPage()
        const records = new URL('/utilities/scenario-records.js', server.url).href

        await other.goto(records)
        assert.strictEqual(await other.evaluate(async ({ url, id }) => (await import(url)).openScenarioRecords().writable(id), { url: records, id: campaign }), true)
        await openEditor(again)
        await field(again, 'name').fill('Not the owner')
        const before = await stored(again)
        await action(again, 'save')
        await refused(again)
        assert.deepStrictEqual([await field(again, 'name').inputValue(), (await stored(again))[0].payload.name], ['Not the owner', NAME])
        assert.deepStrictEqual(await stored(again), before)
        await other.close()
        // The closed tab can hold its claim a moment longer. It then passes to this one, which has asked for it.
        // The loop runs in the page, since `waitForFunction` takes the promise of a query for a yes.
        await again.evaluate(async ({ name, limit }) => {
          const deadline = Date.now() + limit
          const ours = async () => {
            const { held, pending } = await navigator.locks.query()

            return held.some((lock) => lock.name.includes(name)) && !pending.some((lock) => lock.name.includes(name))
          }

          while (!(await ours())) {
            if (Date.now() > deadline) {
              throw new Error('the claim did not pass to this tab')
            }

            await new Promise((resolve) => setTimeout(resolve, 50))
          }
        }, { name: campaign, limit: LIMIT })
        await action(again, 'cancel')
        await closed(again)
      })

      step('a change by another writer')
      await check('conflict: a changed batch is not written over, and the other version opens on request', async () => {
        await openEditor(again)
        await elsewhere(again, { name: 'Written elsewhere', ships: 7 })
        await field(again, 'ships').fill('5')
        await action(again, 'save')
        await refused(again)
        assert.strictEqual((await stored(again))[0].payload.ships, 7)
        await again.getByRole('button', { name: 'Open the other version' }).click({ timeout: LIMIT })
        assert.deepStrictEqual([await field(again, 'name').inputValue(), await field(again, 'ships').inputValue()], ['Written elsewhere', '7'])
      })
      await check('conflict: saving over the other change stores the form', async () => {
        await elsewhere(again, { ships: 8 })
        await field(again, 'name').fill(NAME)
        await field(again, 'ships').fill('3')
        await action(again, 'save')
        await refused(again)
        await again.getByRole('button', { name: 'Save over the other change' }).click({ timeout: LIMIT })
        await closed(again)
        assert.deepStrictEqual((await stored(again)).map(({ uuid, payload: { name, ships } }) => [uuid, name, ships]), [[record.uuid, NAME, 3]])
      })

      step('a renamed class')
      await check('renamed: a class with another name than the batch kept asks for a review, and what the save holds is taken on request', async () => {
        await elsewhere(again, { source: { id: SOURCE.id, name: 'Former name' } })
        await again.locator('.release-batches').getByText('Research goals', { exact: true }).click({ timeout: LIMIT })
        await again.locator('.goals-view').waitFor({ timeout: LIMIT })
        await again.goBack()
        await row(again, NAME).locator('[data-batch-state="unresolved"]').first().waitFor({ timeout: LIMIT })
        await expand()
        await again.getByRole('button', { name: 'Use what this save holds' }).click({ timeout: LIMIT })
        await row(again, NAME).locator('[data-batch-state="unresolved"]').first().waitFor({ state: 'detached', timeout: LIMIT })
        const [{ payload, links }] = await stored(again)

        assert.deepStrictEqual([payload.source, links.find(({ type, id }) => type === 'class' && id === SOURCE.id).fingerprint], [{ id: SOURCE.id, name: SOURCE.name }, JSON.stringify(['class', SOURCE.name])])
      })

      step('a rewind')
      await check('rewind: a batch of a later game time shows no state until it is used on this save, and keeps its inputs', async () => {
        const [before] = await stored(again)

        await again.evaluate(() => {
          const { StartYear, GameTime } = window.$app.$store.state

          window.$app.$store.commit('setGameTime', { StartYear, GameTime: GameTime - 864000 })
        })
        const use = again.getByRole('button', { name: 'Use on this save' })

        await use.waitFor({ timeout: LIMIT })
        assert.strictEqual(await row(again, NAME).locator('[data-batch-state]').count(), 0)
        await use.click({ timeout: LIMIT })
        await row(again, NAME).locator('[data-batch-state]').nth(3).waitFor({ timeout: LIMIT })
        assert.strictEqual(await use.count(), 0)
        assert.deepStrictEqual(picked((await stored(again))[0]), picked(before))
      })

      step('a deletion by another writer')
      await check('deleted: a batch deleted while it is edited is said to be gone, and is stored as a new one only on request', async () => {
        await openEditor(again)
        await elsewhere(again, null)
        await action(again, 'save')
        await again.locator('[data-batch="gone"]').waitFor({ timeout: LIMIT })
        assert.deepStrictEqual(await stored(again), [])
        await action(again, 'save-new')
        await closed(again)
        const batches = await stored(again)

        assert.deepStrictEqual([batches.length, batches[0].payload.name, batches[0].uuid === record.uuid], [1, NAME, false])
      })

      step('a draft with a technology the save lacks')
      await check('draft: a technology the save does not hold is a chip in a new form, and its close button takes it out', async () => {
        // The draft another save of the branch left, put where the page keeps it.
        await again.evaluate(({ techIds, sourceId }) => {
          const found = window.$app.$route.matched[0].instances.default

          found.batchDrafts = { [found.batchDraftKey]: { scopeKey: found.batchDraftKey, record: null, name: 'From another save', techIds, sourceId, targetId: null, ships: '1' } }
        }, { techIds: [TECH.id, 987654321], sourceId: SOURCE.id })
        const chips = again.locator('[data-batch="editor"] .v-chip')

        await chips.nth(1).waitFor({ timeout: LIMIT })
        await chips.filter({ hasText: '987654321' }).locator('.v-chip__close').click({ timeout: LIMIT })
        await chips.nth(1).waitFor({ state: 'detached', timeout: LIMIT })
        assert.deepStrictEqual((await chips.allInnerTexts()).map((text) => text.trim()), [TECH.name])
        await action(again, 'cancel')
        await closed(again)
      })

      step('the removal')
      await check('delete: Keep leaves the batch, and Delete removes its record', async () => {
        const detail = again.locator('.batch-detail')

        await expand()
        await detail.getByRole('button', { name: 'Delete' }).click({ timeout: LIMIT })
        await detail.getByRole('button', { name: 'Keep' }).click({ timeout: LIMIT })
        assert.strictEqual((await stored(again)).length, 1)
        await detail.getByRole('button', { name: 'Delete' }).click({ timeout: LIMIT })
        await detail.getByRole('button', { name: 'Keep' }).waitFor({ timeout: LIMIT })
        await detail.getByRole('button', { name: 'Delete' }).click({ timeout: LIMIT })
        await again.locator('.empty-batches').waitFor({ timeout: LIMIT })
        assert.deepStrictEqual(await stored(again), [])
      })
      await check('deleted: Drop it closes the form of a deleted batch and stores nothing', async () => {
        await action(again, 'new')
        await field(again, 'name').fill('Dropped')
        await pickByMouse(again, 'source', SOURCE.name)
        await pickByMouse(again, 'techs', TECH.name)
        await again.keyboard.press('Escape')
        await action(again, 'save')
        await closed(again)
        await openEditor(again, 'Dropped')
        await elsewhere(again, null)
        await action(again, 'save')
        await action(again, 'drop')
        await closed(again)
        assert.deepStrictEqual(await stored(again), [])
      })

      return errors
    })

    await check('the page raises no error', () => assert.deepStrictEqual([seen.error, seen.value], [null, []]))
  } finally {
    await browser.close()
    await server.stop()
    saved.close()
  }

  console.log(`${passed} of ${checks} release batch page checks passed`)
}

main().catch((error) => {
  console.error(error)
  process.exitCode = 2
}).finally(() => process.exit())
