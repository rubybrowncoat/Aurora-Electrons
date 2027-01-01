/*
  Checks the Armour Sandbox ordered salvo reports and separated bypass/penetration UI (src/renderer/pages/armour-replay.vue, components/armour/ArmourSamples.vue).

  bun scripts/check-armour-hits-page.js

  Verifies in Chromium over a fresh server:
  - Default 120 x 4 carronade on 89 columns, 5-6 layers, seed 1, 1,000 trials reproduces 115.733 and 75.948 mean grid penetration with 0 electronic bypass.
  - Export JSON downloads a salvo report; reloading /armour-replay and importing it recomputes before showing verified results and restores inputs via Load into editor.
  - Importing a tampered or incompatible salvo JSON reports an alert and preserves the valid comparison.
  - [lance 3, hpm 2] against 3 shields separates 0 grid penetration (0% breach, 0% penetration) from 2 electronic bypass points.
  - A v1 landed-hit JSON report still opens as a preview and replays.

  Prints `N of N armour hits page checks passed`; exit code 1 when a check fails.
*/
const fs = require('fs')
const os = require('os')
const path = require('path')
const { chromium } = require('playwright')
const assert = require('./lib/bounded-assert')
const { PLAYED } = require('./lib/fixtures')
const { startPageServer } = require('./lib/page-server')
const { openRoute, closePage } = require('./lib/app-page')
const { observe } = require('./lib/browser-observe')
const { errorsTold } = require('./lib/page-errors')

const LIMIT = 30000
const OPEN = { game: PLAYED.gameName, race: 'United Earth Federation', GameID: PLAYED.gameId, RaceID: PLAYED.raceId }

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

const numberOf = (text) => Number(text.replace(/[^\d.-]/g, ''))
const readSalvoRows = (page) => page.locator('[data-salvo-results] tbody tr').evaluateAll((rows) => rows.map((row) => ({
  layers: Number(row.dataset.salvoLayers),
  mean: Number(row.querySelector('[data-salvo-mean]').innerText.replace(/[^\d.-]/g, '')),
  penetration: Number(row.querySelector('[data-salvo-penetration]').innerText.replace(/[^\d.-]/g, '')),
  breach: Number(row.querySelector('[data-salvo-breach]').innerText.replace(/[^\d.-]/g, '')),
  bypass: Number(row.querySelector('[data-salvo-bypass]').innerText.replace(/[^\d.-]/g, '')),
})))

const main = async () => {
  const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'ae-armour-hits-'))
  const server = await startPageServer({ save: PLAYED.file })
  const browser = await chromium.launch({ headless: true })

  try {
    await server.warm(browser, { routes: ['/armour-replay'] })
    const errors = []
    const seen = await observe(browser, async ({ page: first, step: enter }) => {
      const context = first.context()
      let phase = 'opening'
      const step = (name) => {
        phase = name
        enter(name)
      }

      context.on('page', (opened) => {
        opened.on('pageerror', (error) => errors.push({ step: phase, text: error.stack || error.message }))
        opened.on('console', (message) => message.type() === 'error' && errors.push({ step: phase, text: `${message.text()} (${message.location().url || 'no address'})` }))
      })
      await first.goto(new URL('/utilities/deployment-view.js', server.url).href)

      step('default salvo run and export')
      let { page } = await openRoute(context, server.url, { ...OPEN, route: '/armour-replay' })
      await page.locator('[data-armour-samples]').waitFor({ timeout: LIMIT })
      await page.locator('[data-armour-hull-boundary]').waitFor({ timeout: LIMIT })
      await page.locator('[data-armour-samples] button[value="salvos"]').click()
      await page.locator('[data-salvo-run]').click()
      await page.evaluate(() => { window.$app.$store.commit('freshness/opened', { at: Date.now() }) })
      await page.locator('[data-salvo-results]').waitFor({ timeout: LIMIT })

      await check('default 120x4 carronade reproduces 115.733 and 75.948 with 0 electronic bypass', async () => {
        const rows = await readSalvoRows(page)

        assert.deepStrictEqual(rows.map(({ layers, mean, bypass }) => [layers, mean, bypass]), [[5, 115.733, 0], [6, 75.948, 0]])
      })

      const [download] = await Promise.all([
        page.waitForEvent('download', { timeout: LIMIT }),
        page.locator('[data-sample-export]').click(),
      ])
      const salvoPath = path.join(folder, 'armour-salvos.json')

      await download.saveAs(salvoPath)
      const exported = JSON.parse(fs.readFileSync(salvoPath, 'utf8'))

      step('reload and import salvo report')
      await closePage(first, page)
      ;({ page } = await openRoute(context, server.url, { ...OPEN, route: '/armour-replay' }))
      await page.locator('[data-armour-samples]').waitFor({ timeout: LIMIT })
      await page.locator('[data-armour-samples] input[type="file"]').setInputFiles(salvoPath)
      await page.locator('[data-salvo-archive]').waitFor({ timeout: LIMIT })

      await check('reopening salvo JSON verifies results and preserves metadata', async () => {
        const rows = await readSalvoRows(page)
        const archiveText = await page.locator('[data-salvo-archive]').innerText()

        assert.deepStrictEqual(rows.map(({ layers, mean, bypass }) => [layers, mean, bypass]), [[5, 115.733, 0], [6, 75.948, 0]])
        assert.ok(archiveText.includes('armour-salvo-1') && archiveText.includes('mulberry32-salvo-1') && archiveText.includes('89'))
      })

      await page.getByLabel('Shields', { exact: true }).fill('12')
      await page.evaluate(() => { window.$app.$store.commit('freshness/opened', { at: Date.now() }) })
      await check('target edit and save refresh preserve open salvo report', async () => {
        assert.strictEqual(await page.locator('[data-salvo-archive]').count(), 1)
        const rows = await readSalvoRows(page)

        assert.deepStrictEqual(rows.map(({ layers, mean, bypass }) => [layers, mean, bypass]), [[5, 115.733, 0], [6, 75.948, 0]])
      })

      step('tampered and incompatible imports preserve valid comparison')
      const tamperedPath = path.join(folder, 'tampered.json')
      const badFormatPath = path.join(folder, 'bad-format.json')
      const tampered = structuredClone(exported)

      tampered.summary.rows[0].mean += 1
      fs.writeFileSync(tamperedPath, JSON.stringify(tampered))
      fs.writeFileSync(badFormatPath, JSON.stringify({ format: 'wrong-format', version: 99 }))

      for (const file of [tamperedPath, badFormatPath]) {
        await page.locator('[data-armour-samples] input[type="file"]').setInputFiles(file)
        await page.locator('[data-sample-problem]').waitFor({ timeout: LIMIT })
      }
      await check('tampered and incompatible imports show an alert without losing the valid comparison', async () => {
        const rows = await readSalvoRows(page)

        assert.deepStrictEqual(rows.map(({ layers, mean, bypass }) => [layers, mean, bypass]), [[5, 115.733, 0], [6, 75.948, 0]])
      })

      await page.locator('[data-sample-close-file]').click()
      await check('Close file clears prior import alert', async () => {
        assert.strictEqual(await page.locator('[data-salvo-archive]').count(), 0)
        assert.strictEqual(await page.locator('[data-sample-problem]').count(), 0)
      })
      await page.locator('[data-armour-samples] input[type="file"]').setInputFiles(salvoPath)
      await page.locator('[data-salvo-archive]').waitFor({ timeout: LIMIT })

      await page.locator('[data-sample-load-salvos]').click()
      await page.locator('[data-salvo-field="width"]').waitFor({ timeout: LIMIT })
      await check('Load into editor restores target, trials, seed and keeps verified results visible', async () => {
        assert.strictEqual(await page.locator('[data-salvo-field="width"]').inputValue(), '89')
        assert.strictEqual(await page.locator('[data-salvo-field="minLayers"]').inputValue(), '5')
        assert.strictEqual(await page.locator('[data-salvo-field="maxLayers"]').inputValue(), '6')
        assert.strictEqual(await page.locator('[data-sample-count]').inputValue(), '1000')
        assert.strictEqual(await page.locator('[data-sample-seed]').inputValue(), '1')
        assert.strictEqual((await readSalvoRows(page)).length, 2)
      })

      step('electronic bypass separation')
      await page.locator('[data-salvo-field="minLayers"]').fill('1')
      await page.locator('[data-salvo-field="maxLayers"]').fill('2')
      await page.locator('[data-salvo-field="width"]').fill('1')
      await page.locator('[data-salvo-field="shields"]').fill('3')
      await page.locator('[data-sample-count]').fill('10')
      const g1 = page.locator('[aria-label="Salvo 1"]')

      await g1.locator('.v-select__slot').click()
      await page.locator('.menuable__content__active .v-list-item', { hasText: 'Particle lance' }).click()
      await g1.getByLabel('Damage per hit').fill('3')
      await g1.getByLabel('Hits').fill('1')
      await page.locator('[data-armour-samples] button', { hasText: 'Add salvo' }).click()
      const g2 = page.locator('[aria-label="Salvo 2"]')

      await g2.locator('.v-select__slot').click()
      await page.locator('.menuable__content__active .v-list-item', { hasText: 'High-power microwave' }).click()
      await g2.getByLabel('Damage per hit').fill('2')
      await g2.getByLabel('Hits').fill('1')
      await page.locator('[data-salvo-run]').click()
      await page.waitForFunction(() => document.querySelectorAll('[data-salvo-results] [data-salvo-layers="1"]').length === 1, null, { timeout: LIMIT })

      await check('lance 3 then HPM 2 against 3 shields separates 0 grid penetration from 2 electronic bypass', async () => {
        const rows = await readSalvoRows(page)

        assert.deepStrictEqual(rows, [
          { layers: 1, mean: 0, penetration: 0, breach: 0, bypass: 2 },
          { layers: 2, mean: 0, penetration: 0, breach: 0, bypass: 2 },
        ])
      })

      step('v1 landed-hit JSON compatibility')
      const v1Path = path.join(folder, 'armour-v1.json')
      const v1 = {
        format: 'aurora-electrons-armour-analysis',
        version: 1,
        input: {
          a: {
            target: { width: 2, thickness: 1, noArmour: false, shields: 0, sizeHS: 100, damage: [] },
            shots: [{ family: 'laser', damage: 1, retardation: null }],
            provenance: { kind: 'Manual' },
          },
          b: null,
          count: 10,
          seed: 1,
          model: 'armour-grid-1',
          stream: 'mulberry32-indexed-1',
        },
        changes: [],
        summary: { completed: 0, a: null, b: null, delta: null },
        limits: [],
      }

      fs.writeFileSync(v1Path, JSON.stringify(v1))
      await page.locator('[data-armour-samples] input[type="file"]').setInputFiles(v1Path)
      await page.locator('[data-sample-archive]').waitFor({ timeout: LIMIT })
      await page.locator('[data-sample-replay]').click()
      await page.locator('[data-armour-distribution]').waitFor({ timeout: LIMIT })

      await check('v1 landed-hit JSON report still opens and replays', async () => {
        const breachText = await page.locator('[data-sample-metric="breach"] [data-sample-side="a"] strong').innerText()

        assert.strictEqual(numberOf(breachText), 100)
      })

      step('replace a landed-hit file with a salvo report')
      const input = page.locator('[data-armour-samples] input[type="file"]')
      await input.setInputFiles(tamperedPath)
      await page.locator('[data-sample-problem]').waitFor({ timeout: LIMIT })
      await check('a refused salvo report keeps the historical 100% breach result with its inputs', async () => {
        assert.strictEqual(await page.locator('[data-sample-archive]').count(), 1)
        assert.strictEqual(numberOf(await page.locator('[data-sample-metric="breach"] [data-sample-side="a"] strong').innerText()), 100)
      })
      await input.setInputFiles(salvoPath)
      await page.locator('[data-salvo-archive]').waitFor({ timeout: LIMIT })
      await page.locator('[data-sample-close-file]').click()
      await check('closing a replacement salvo cannot expose a historical result under the live editor or export it', async () => {
        assert.strictEqual(await page.locator('[data-sample-run]').count(), 1)
        assert.strictEqual(await page.locator('[data-sample-archive], [data-armour-distribution], [data-salvo-results], [data-sample-export]').count(), 0)
      })
    })

    await check('every step of the check was reached', () => assert.ok(!seen.error, `at ${seen.phase}: ${seen.error}`))
    await check('the page raises no error', () => assert.ok(!errors.length, errorsTold(errors)))
    errors.forEach(({ step, text }) => console.error(`page error at "${step}": ${text}`))
  } finally {
    await browser.close()
    await server.stop()
    fs.rmSync(folder, { recursive: true, force: true })
  }

  console.log(`${passed} of ${checks} armour hits page checks passed`)
}

main().catch((error) => {
  console.error(error)
  process.exitCode = 2
}).finally(() => process.exit())
