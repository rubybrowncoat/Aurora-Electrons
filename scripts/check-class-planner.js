/*
  Checks the Class Planner page (src/renderer/pages/class-planner.vue) in a browser over a copy of the played save: a class is opened, edited, saved, found again after a reload, opened after its design has changed in the save, and left behind by a change of race.

  Run: bun scripts/check-class-planner.js

  The oracle is worked out by hand from the stored columns of the class Czech Republic (76214), or read by SQL, never by the app's modules:
  - Stored: Size 599.984957632665 HS, 2,400 EP, 4 layers of Composite Armour (rating 8), 43.0016 of them at 1 HS each. The hull without armour is therefore 556.9833 HS.
  - Each layer covers a quarter of the surface of a sphere of the hull's volume, so armour = layers x 4 pi (0.75 H / pi)^(2/3) / 4 / 8, and H is that armour and 556.9833 HS together.
  - 6 layers: H = 623.14 gives 148.763^(2/3) = 28.076, a surface of 352.81 and 352.81 x 6 / 32 = 66.15 HS of armour; 556.98 + 66.15 = 623.13 HS, or 31,157 t. The speed is 2,400 / 623.13 x 1000 = 3,851.5, cut to 3,851 km/s.
  - 4 layers, as saved: 29,999 t (599.98 HS) and the stored 4,000 km/s.
  - A class planned for less than 3 months is military for that reason, and the saved 12 months are not.
  - The classes a race may pick and the parts of a class come from SQL. The changed part is the thermal sensor 176240, 7 BP dearer in a second copy of the save, from which the class Gabon (76212) is gone.

  Prints `N of N class planner checks passed`; a failed check sets exit code 1.
*/
const fs = require('fs')
const os = require('os')
const path = require('path')
const { Database } = require('bun:sqlite')
const { chromium } = require('playwright')
const assert = require('./lib/bounded-assert')
const { FIXTURE, PLAYED } = require('./lib/fixtures')
const { startPageServer } = require('./lib/page-server')
const { openRoute, closePage } = require('./lib/app-page')
const { observe } = require('./lib/browser-observe')
const { errorsTold } = require('./lib/page-errors')

const FITTED_TYPES = [2, 11]
const CLASS = 76214
const OTHER_CLASS = 76212
const CHANGED_PART = 176240
const DEARER = 7
const OTHER_RACE = 910
// H36K Haven of the fixture holds 20 HS, and B64-A Raider is 4.998 HS: four go in, and ten need 49.98 HS, which two Hangar Decks and two Boat Bays hold (50 HS).
const CARRIER = 63658
const FIGHTER = 63035
// Between the lightest package of Gabon that lasts 4 years and the heaviest, by the oracle of check-class-packages.js.
const PACKAGE_LIMIT_HS = 307.5
const LIMIT = 30000
const SAVED = { size: 29999, speed: 4000 }
const THICKER = { size: 31157, speed: 3851 }
// The stored Size of Gabon is 299.986874750121 HS and its MaxSpeed 4,000.
const OTHER = { size: 14999, speed: 4000 }
const OPEN = { game: PLAYED.gameName, race: 'United Earth Federation', GameID: PLAYED.gameId, RaceID: PLAYED.raceId }

const saved = new Database(path.resolve(__dirname, '..', PLAYED.file), { readonly: true })
const classIdsOf = (race) => saved.query('select ShipClassID from FCT_ShipClass where GameID = ? and RaceID = ?').all(PLAYED.gameId, race).map((row) => row.ShipClassID)

// The parts a plan lists: every component of the class but its armour (type 11) and crew quarters (type 2), which the game fits.
const partsOf = (id) => saved.query(`select p.ComponentID as id from FCT_ClassComponent p inner join FCT_ShipDesignComponents c on c.SDComponentID = p.ComponentID where p.ClassID = ? and c.ComponentTypeID not in (${[...FITTED_TYPES].join(', ')})`).all(id).map((row) => `part:${row.id}`).sort()

const countOf = (id, key) => saved.query('select NumComponent as count from FCT_ClassComponent where ClassID = ? and ComponentID = ?').get(id, Number(key.split(':')[1])).count
const monthsOf = (id) => saved.query('select PlannedDeployment as months from FCT_ShipClass where ShipClassID = ?').get(id).months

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

const field = (page, name) => page.locator(`[data-plan-field="${name}"] input, input[data-plan-field="${name}"]`).first()

const tiles = (page) => page.evaluate(() => Object.fromEntries(['size', 'speed'].map((key) => {
  const figure = document.querySelector(`[data-tile="${key}"]`).innerText.split('\n').find((line) => /^\d/.test(line))

  return [key, Number(figure.replace(/[^\d.]/g, ''))]
})))

// Waits for the tiles to show the figures, then compares what they do show.
const showsTiles = async (page, wanted) => {
  const end = Date.now() + LIMIT
  let seen = await tiles(page)

  while (Date.now() < end && (seen.size !== wanted.size || seen.speed !== wanted.speed)) {
    await page.waitForTimeout(100)
    seen = await tiles(page)
  }
  assert.deepStrictEqual(seen, wanted)
}

const planner = async (context, url, route) => {
  const { page } = await openRoute(context, url, { ...OPEN, route })

  await page.locator('[data-plan="fittings"]').waitFor({ timeout: LIMIT })

  return page
}

const view = (page, read) => page.evaluate(`(${read})(window.$app.$route.matched[0].instances.default)`)
const offered = (page) => view(page, '(page) => page.classItems.map(({ value }) => value).filter(Number.isFinite)')

const pickRace = async (page, RaceID, NPR) => {
  await page.evaluate((race) => window.$app.$store.commit('setRace', race), { RaceID, NPR, SpecialNPRID: 0 })
}

const main = async () => {
  const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'ae-class-planner-'))
  const changed = path.join(folder, 'changed.db')

  fs.copyFileSync(path.resolve(__dirname, '..', PLAYED.file), changed)
  const edit = new Database(changed)

  edit.query('update FCT_ShipDesignComponents set Cost = Cost + ? where SDComponentID = ?').run(DEARER, CHANGED_PART)
  edit.query('delete from FCT_ClassComponent where ClassID = ?').run(OTHER_CLASS)
  edit.query('delete from FCT_ShipClass where ShipClassID = ?').run(OTHER_CLASS)
  edit.close()
  const server = await startPageServer({ save: PLAYED.file })
  const browser = await chromium.launch({ headless: true })

  try {
    await server.warm(browser, { routes: ['/class-planner'] })

    // `observe` watches its own page only, and the work opens others.
    const errors = []
    const seen = await observe(browser, async ({ page: first, step: enter }) => {
      const context = first.context()
      let phase = 'opening the page'
      const step = (name) => {
        phase = name
        enter(name)
      }

      context.on('page', (opened) => {
        opened.on('pageerror', (error) => errors.push({ step: phase, text: error.stack || error.message }))
        // A resource that did not load is named only by the place of the message.
        opened.on('console', (message) => message.type() === 'error' && errors.push({ step: phase, text: `${message.text()} (${message.location().url || 'no address'})` }))
      })

      // A plain document of the origin, which sees the locks of a closed page go.
      await first.goto(new URL('/utilities/deployment-view.js', server.url).href)

      step('opening the class')
      let page = await planner(context, server.url, `/class-planner?class=${CLASS}`)

      await check('open: the class shows its stored size and speed', () => showsTiles(page, SAVED))
      await check('open: an editable copy is selected beside the saved class', async () => {
        assert.deepStrictEqual(await page.locator('[data-fit-choice]').evaluateAll((list) => list.map((button) => button.getAttribute('aria-pressed'))), ['false', 'true'])
      })

      step('two layers more')
      await field(page, 'layers').fill('6')
      await check('armour: two layers more give the hull and speed worked out by hand', () => showsTiles(page, THICKER))

      step('an invalid count of layers')
      await field(page, 'layers').fill('0')
      await check('invalid: the field is marked and the last good figures stay', async () => {
        await page.locator('.v-input.error--text[data-plan-field="layers"], [data-plan-field="layers"] .error--text, .v-input.error--text:has(input[data-plan-field="layers"])').first().waitFor({ timeout: LIMIT })
        await showsTiles(page, THICKER)
      })
      await field(page, 'layers').fill('6')

      step('a short deployment')
      const reason = page.locator('[data-reason="deployment"]')

      await check('type: 12 months of deployment are no reason to be military', async () => assert.strictEqual(await reason.count(), 0))
      await field(page, 'months').fill('2')
      await check('type: 2 months are', () => reason.waitFor({ timeout: LIMIT }))
      await field(page, 'months').fill('12')
      await check('type: and 12 months again are not', () => reason.waitFor({ state: 'detached', timeout: LIMIT }))
      await showsTiles(page, THICKER)

      step('leaving unsaved work')
      await closePage(first, page)
      page = await planner(context, server.url, '/class-planner')
      await check('draft: unsaved work is there after a reload', () => showsTiles(page, THICKER))

      const pending = () => page.locator('[data-planner="pending"]')
      const act = (name) => page.locator(`[data-planner-action="${name}"]`)
      const pickClass = async (name) => {
        await page.locator('.class-planner-page__class .v-select__slot').click()
        await page.keyboard.press('Control+a')
        await page.keyboard.type(name)
        await page.locator('.menuable__content__active .v-list-item', { hasText: name }).first().click({ timeout: LIMIT })
      }
      const pickPlan = async (name) => {
        await page.locator('.class-planner-page__saved .v-select__slot').click()
        await page.locator('.menuable__content__active .v-list-item', { hasText: name }).click({ timeout: LIMIT })
      }
      const keepAs = async (name) => {
        await page.locator('[data-planner="name"] input, input[data-planner="name"]').first().fill(name)
        await act('save').click()
        await act('save-new').waitFor({ timeout: LIMIT })
      }

      step('the discard question')
      await pickClass('Gabon')
      await pending().waitFor({ timeout: LIMIT })
      await act('keep').click()
      await check('discard: keeping the work leaves the class and its figures', async () => {
        await pending().waitFor({ state: 'detached', timeout: LIMIT })
        assert.strictEqual(await view(page, '(page) => page.work.baseId'), CLASS)
        await showsTiles(page, THICKER)
      })

      step('saving')
      await keepAs('Thick hide')
      await pickClass('Gabon')
      await showsTiles(page, OTHER)
      await keepAs('Light one')
      await pickPlan('Thick hide')
      await check('reopen: the saved plan gives the same hull and speed', () => showsTiles(page, THICKER))

      step('one plan after another')
      // A part taken out leaves a row at 0, and an unreadable deployment its text: both classes are planned for the same months, so the figure alone would not replace it.
      const [own] = partsOf(CLASS).filter((key) => !partsOf(OTHER_CLASS).includes(key) && countOf(CLASS, key) === 1)

      assert.strictEqual(monthsOf(CLASS), monthsOf(OTHER_CLASS))
      await field(page, 'months').fill('x')
      await page.locator(`[data-part="${own}"] [data-count="less"]`).click()
      await page.waitForFunction((id) => !window.$app.$route.matched[0].instances.default.fit.plan.parts.some((part) => `part:${part.id}` === id), own, { timeout: LIMIT })
      await pickPlan('Light one')
      await act('discard').click()
      await check('next plan: only its own parts are listed, and no text of the last one is left', async () => {
        await showsTiles(page, OTHER)
        assert.deepStrictEqual((await page.locator('[data-part^="part:"]').evaluateAll((rows) => rows.map((row) => row.dataset.part))).sort(), partsOf(OTHER_CLASS))
        assert.strictEqual(await field(page, 'months').inputValue(), String(monthsOf(OTHER_CLASS)))
      })

      step('a manual part')
      const marked = page.locator('[data-fit-head] [data-plan="manual-fit"]')
      const dialog = page.locator('.v-dialog--active')

      assert.strictEqual(await marked.count(), 0)
      await page.locator('[data-plan-action="manual"]').click()
      for (const [label, value] of [['Component name', 'Prototype'], ['Size each', '6'], ['Cost in BP', '80'], ['Crew', '12']]) await dialog.getByLabel(label, { exact: true }).fill(value)
      await dialog.getByLabel('Component type').click()
      await page.keyboard.type('Railgun')
      await page.locator('.menuable__content__active .v-list-item', { hasText: 'Railgun' }).first().click({ timeout: LIMIT })
      await dialog.locator('.v-card__actions .v-btn').last().click()
      await check('manual: the fit with a manual part is marked in the figures, the saved class is not', async () => {
        await marked.first().waitFor({ timeout: LIMIT })
        assert.deepStrictEqual(await page.locator('[data-fit-head]:has([data-plan="manual-fit"])').evaluateAll((heads) => heads.map((head) => head.dataset.fitHead)), ['a1'])
      })

      step('a change by another writer')
      await page.evaluate(() => {
        const { records, scope, work } = window.$app.$route.matched[0].instances.default
        const { uuid, revision } = work.record
        const { payload } = records.repository.list(scope, { kind: 'planner.classPlan', context: { plan: window.$app.$route.matched[0].instances.default.planContext } }).find(({ record }) => record.uuid === uuid)

        records.repository.update(scope, uuid, revision, { payload: { ...payload, name: 'Written elsewhere' } })
      })
      await act('save').click()
      await check('conflict: a plan changed since it was opened is not written over', async () => {
        await act('overwrite').waitFor({ timeout: LIMIT })
        await act('reopen').click()
        await page.waitForFunction(() => window.$app.$route.matched[0].instances.default.work.name === 'Written elsewhere', null, { timeout: LIMIT })
        await showsTiles(page, OTHER)
      })

      step('engineering and storage packages')
      const packages = page.locator('[data-section="class-planner.packages"]')
      const status = packages.locator('[data-plan="packages-status"]')
      // The size in tons, cost, crew, supplies, and life of each row, with its key and whether it is recommended.
      const rows = () => packages.locator('[data-package]').evaluateAll((list) => list.map((row) => {
        const read = (key) => Number(row.querySelector(`[data-figure="${key}"] .plan-figure > span`).innerText.replace(/[^\d.]/g, ''))

        return { key: row.dataset.package, recommended: row.dataset.recommended === 'true', tons: read('tons'), cost: read('costBP'), crew: read('crew'), msp: read('msp'), life: read('maintenanceLife') }
      }))

      await page.locator('[data-brief="size-unit"] .v-btn', { hasText: 'HS' }).click()
      await page.locator('[data-brief-field="maxSizeHS"] input, input[data-brief-field="maxSizeHS"]').first().fill(String(PACKAGE_LIMIT_HS))
      await packages.locator('[data-plan-action="compare-packages"]').click()
      await status.waitFor({ timeout: LIMIT })
      await packages.locator('.v-data-footer .v-select').click()
      await page.locator('.menuable__content__active .v-list-item').last().click({ timeout: LIMIT })
      await page.waitForFunction(() => { const [list] = window.$app.$route.matched[0].instances.default.$el.querySelectorAll('[data-plan="packages-table"] .v-data-footer__pagination'); const [, end, total] = list.innerText.match(/(\d+)\D+(\d+)$/) || []; return end && end === total }, null, { timeout: LIMIT })
      const compared = await rows()
      const [advised] = compared.filter(({ recommended }) => recommended)
      const recHeading = await packages.locator('[data-plan="recommendation"]').innerText()

      await check('packages: one is recommended within the size limit of the brief, and no cheaper one within it is listed', async () => {
        const within = compared.filter(({ key, tons }) => key !== 'now' && tons <= PACKAGE_LIMIT_HS * 50)

        assert.strictEqual(await status.getAttribute('data-proved'), 'false')
        assert.strictEqual(await status.getAttribute('data-exhaustive'), 'false')
        assert.match(recHeading, /\b40\b/)
        assert.deepStrictEqual(compared.slice(0, 2), [advised, compared.find(({ key }) => key === 'now')])
        assert.strictEqual(compared.filter(({ recommended }) => recommended).length, 1)
        assert.ok(within.length > 1 && within.length < compared.length - 1, `${within.length} of ${compared.length} within the limit`)
        assert.ok(within.includes(advised), `${advised.tons} t`)
        assert.strictEqual(advised.cost, Math.min(...within.map(({ cost }) => cost)))
      })
      await packages.locator('[data-recommended="true"] [data-plan-action="use-package"]').click()
      await status.waitFor({ state: 'detached', timeout: LIMIT })
      await check('packages: the one used is the engineering and storage of the fit, and its advertised figures are reproduced', async () => {
        const services = new Set(saved.query('select SDComponentID as id from FCT_ShipDesignComponents where ComponentTypeID in (31, 47)').all().map(({ id }) => id))
        const parts = await view(page, '(page) => page.fit.plan.parts.map(({ id, count }) => ({ id, count }))')
        const applied = await view(page, '(page) => { const f = page.fit.evaluation.figures; return { costBP: f.costBP.value, crew: f.crew.value, msp: f.msp.value, life: f.maintenanceLife.value } }')

        assert.strictEqual(parts.filter(({ id }) => services.has(id)).map(({ id, count }) => `${id}x${count}`).sort().join(), advised.key)
        assert.strictEqual((await tiles(page)).size, advised.tons)
        assert.ok(Math.abs(applied.costBP - advised.cost) <= 0.01, `costBP ${applied.costBP} != ${advised.cost}`)
        assert.strictEqual(applied.crew, advised.crew)
        assert.strictEqual(applied.msp, advised.msp)
        assert.ok(Math.abs(applied.life - advised.life) <= 0.01, `life ${applied.life} != ${advised.life}`)
      })
      await view(page, "(page) => page.setBriefField('maxSizeHS', null)")
      await pickPlan('Thick hide')
      await act('discard').click()
      await showsTiles(page, THICKER)

      step('a part changed in the save')
      await closePage(first, page)
      await server.useSave(changed)
      page = await planner(context, server.url, '/class-planner')
      await pickPlan('Thick hide')
      await check('changed: the row of a part that changed in the save says from what to what, and no other row does', async () => {
        const { cost } = saved.query('select Cost as cost from FCT_ShipDesignComponents where SDComponentID = ?').get(CHANGED_PART)

        await page.locator('[data-plan="changed"]').first().waitFor({ timeout: LIMIT })
        assert.deepStrictEqual(await page.locator('[data-part]:has([data-plan="changed"])').evaluateAll((rows) => rows.map((row) => row.dataset.part)), [`part:${CHANGED_PART}`])
        const told = (await page.locator('[data-plan="changed"]').innerText()).match(/[\d.]+/g).map(Number)

        assert.ok(told.includes(cost) && told.includes(cost + DEARER), `the row names ${told.join(', ')}`)
      })

      step('a class gone from the save')
      await pickPlan('Written elsewhere')
      await check('gone: the picker holds the missing class, and its figures are unknown', async () => {
        await page.locator('[data-planner="unresolved"]').waitFor({ timeout: LIMIT })
        assert.match(await page.locator('.class-planner-page__class input').first().inputValue(), /Gabon/)
        assert.match(await page.locator('[data-planner="issues"]').innerText(), /Gabon/)
        assert.doesNotMatch(await page.locator('[data-tile="size"]').innerText(), /[1-9]/)
      })

      step('blank hull')
      await page.locator('.class-planner-page__class').hover()
      await page.locator('.class-planner-page__class .v-input__icon--clear button').click({ timeout: LIMIT })
      await check('blank: a cleared class leaves a blank hull', () => page.waitForFunction(() => document.querySelectorAll('[data-fit-choice]').length === 1, null, { timeout: LIMIT }))

      step('uncheckable manual part and excess ordnance warning')
      const manualDialog = page.locator('.v-dialog--active')

      await page.locator('[data-plan-action="manual"]').click()
      for (const [label, value] of [['Component name', 'Draft hold'], ['Size each', '10'], ['Cost in BP', '20'], ['Crew', '2']]) await manualDialog.getByLabel(label, { exact: true }).fill(value)
      await manualDialog.getByLabel('Component type').click()
      await page.keyboard.type('Cargo hold')
      await page.locator('.menuable__content__active .v-list-item', { hasText: 'Cargo hold' }).first().click({ timeout: LIMIT })
      await manualDialog.locator('.v-card__actions .v-btn').last().click()
      await check('unchecked: a manual cargo hold shows an uncheckable notice without a warning and keeps the part', async () => {
        await page.locator('[data-planner="unchecked"] [data-unchecked="cargoShuttles"]').waitFor({ timeout: LIMIT })
        assert.strictEqual(await page.locator('[data-planner="warnings"] [data-warning="cargoShuttles"]').count(), 0)
        assert.strictEqual(await page.locator('[data-part^="manual:"]').count(), 1)
      })
      await pickClass('Pakistan')
      await pending().waitFor({ timeout: LIMIT })
      await act('discard').click()
      const pakMag = saved.query('select p.ComponentID as id from FCT_ClassComponent p inner join FCT_ShipDesignComponents c on c.SDComponentID = p.ComponentID where p.ClassID = 76210 and c.ComponentTypeID = 5 limit 1').get()

      assert.ok(pakMag, 'expected Pakistan magazine')
      await page.locator(`[data-part="part:${pakMag.id}"] [data-count="less"]`).click({ timeout: LIMIT })
      await check('warning: removing the magazine from Pakistan shows an excess ordnance warning', async () => {
        await page.locator('[data-planner="warnings"] [data-warning="excessOrdnance"]').waitFor({ timeout: LIMIT })
        assert.match(await page.locator('[data-warning="excessOrdnance"]').innerText(), /31 MSP/)
      })

      step('another race')
      await pickRace(page, OTHER_RACE, true)
      await page.waitForFunction((race) => { const planner = window.$app.$route.matched[0].instances.default; return planner.planContext && planner.planContext.source.raceId === race && planner.work && planner.classItems.length > 0 }, OTHER_RACE, { timeout: LIMIT })
      await check('race: the other race has only its own classes and none of the plans', async () => {
        const own = new Set(classIdsOf(OTHER_RACE))
        const classes = await offered(page)

        assert.ok(classes.every((id) => own.has(id)), 'a class of the race before is offered')
        assert.strictEqual(await view(page, '(page) => page.planItems.length'), 0)
        assert.strictEqual(await view(page, '(page) => page.work.baseId'), null)
      })

      step('a roster of craft')
      await closePage(first, page)
      await server.useSave(FIXTURE.file)
      ;({ page } = await openRoute(context, server.url, { game: FIXTURE.gameName, race: FIXTURE.raceName, GameID: FIXTURE.gameId, RaceID: FIXTURE.raceId, route: `/class-planner?class=${CARRIER}` }))
      const bays = page.locator('[data-section="class-planner.bays"]')
      const verdict = (status) => bays.locator(`[data-verdict="${status}"]`).waitFor({ timeout: LIMIT })
      const taken = (count) => bays.locator(`[data-craft="class:${FIGHTER}"] [data-taken="${count}"]`).waitFor({ timeout: LIMIT })

      await check('roster: an empty one is said to be empty', () => verdict('empty'))
      await bays.locator('[data-plan-field="craft"]').first().click()
      await page.keyboard.type('Raider')
      await page.locator('.menuable__content__active .v-list-item', { hasText: 'Raider' }).first().click({ timeout: LIMIT })
      await check('roster: four craft that nearly fill the bays leave 0.36 t and are not an exact fit', async () => {
        await bays.locator(`[data-craft="class:${FIGHTER}"] input`).fill('4')
        await taken(4)
        await verdict('fits')
        assert.strictEqual(await bays.locator('[data-bays="free"] dd').innerText(), '0.36')
      })
      await check('roster: of ten the bays take four', async () => {
        await bays.locator(`[data-craft="class:${FIGHTER}"] input`).fill('10')
        await verdict('over-capacity')
        await taken(4)
      })
      await bays.locator('[data-package^="military"] [data-plan-action="apply-row"]').first().click({ timeout: LIMIT })
      await check('roster: the bays used take all ten, in the fit and in its figures', async () => {
        await verdict('fits')
        await taken(10)
        assert.strictEqual(await view(page, '(page) => page.fit.evaluation.figures.hangarHS.value'), 50)
      })
      await act('save').click()
      await act('save-new').waitFor({ timeout: LIMIT })
      await pickClass('Shikoku')
      await check('roster: another class starts with none', () => verdict('empty'))
      await pickPlan('Haven')
      await check('roster: the saved plan gives it back', () => taken(10))

      step('an alternative as craft')
      const tool = (name) => page.locator(`.plan-alternatives [data-plan-action="${name}"]`)
      const choose = (name) => page.locator('[data-fit-choice]', { hasText: name }).click()
      // The craft of the roster that is an alternative, with the layers of the plan it names.
      const named = () => view(page, '(page) => { const { id, name, sizeHS } = page.craft.find(({ type }) => type === "alternative"); const { plan } = page.fits.find(({ key }) => key === id); return { name, sizeHS, planName: plan.name, layers: plan.layers } }')

      await tool('copy').click()
      await tool('copy').click()
      await choose('Alternative 3')
      await field(page, 'layers').fill('5')
      await page.waitForFunction(() => window.$app.$route.matched[0].instances.default.fit.plan.layers === 5, null, { timeout: LIMIT })
      await choose('Alternative 1')
      await bays.locator('[data-plan-field="craft"]').first().click()
      await page.keyboard.type('Alternative 3')
      await page.locator('.menuable__content__active .v-list-item', { hasText: 'Alternative 3' }).first().click({ timeout: LIMIT })
      await bays.locator('[data-craft="alternative:a3"]').waitFor({ timeout: LIMIT })
      const third = await named()

      await choose('Alternative 2')
      await tool('remove').click()
      await act('save').click()
      await page.locator('[data-planner="state"]', { hasText: /^Saved$/ }).waitFor({ timeout: LIMIT })
      await pickClass('Shikoku')
      await verdict('empty')
      await pickPlan('Haven')
      await check('roster: the third alternative stays the same craft once the second is gone and the plan is reopened', async () => {
        await bays.locator('[data-craft="alternative:a2"]').waitFor({ timeout: LIMIT })
        assert.deepStrictEqual([third.planName, third.layers], ['Alternative 3', 5])
        assert.deepStrictEqual(await named(), third)
      })
    })

    await check('every step of the check was reached', () => assert.ok(!seen.error, `at ${seen.phase}: ${seen.error}`))
    await check('the page raises no error', () => assert.ok(!errors.length, errorsTold(errors)))
    // After the lines of the checks, which the gate keeps first.
    errors.forEach(({ step, text }) => console.error(`page error at "${step}": ${text}`))
  } finally {
    await browser.close()
    await server.stop()
    fs.rmSync(folder, { recursive: true, force: true })
  }

  console.log(`${passed} of ${checks} class planner checks passed`)
}

main().catch((error) => {
  console.error(error)
  process.exitCode = 2
}).finally(() => process.exit())
