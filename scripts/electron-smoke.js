/*
  Smoke test for the Electron app (`bun run electron:smoke`, through run-vite.js). Builds the app with electron-vite into out/smoke in the `smoke` mode (a production build with Sentry off), so it runs alongside `bun run dev`, `bun run web` or a packaged build without touching theirs, and loads the renderer over app:// as the package does. Then launches Electron through Playwright on a copy of the save and a fresh user-data folder, so your save, settings and history are never touched. Besides visiting every page like web:smoke, it checks what only Electron has: the storage-path IPC, the race-flag IPC, the electron-store files in user data (settings and Empire History), and the save watcher reloading the database. Database calls run in the renderer, so they're counted by wrapping the Sequelize instance.

  In the default build (not AE_POSITIONS_WRITE=1) it also moves a system on /map and saves the positions as an SQL file through the save dialog, which the main process answers; the file applied to a copy of the save moves that system's survey row and changes nothing else, and the save the app has open stays byte for byte as it was and refuses a write.

  Env: AURORA_DB (the save to copy, default the fixture of scripts/lib/fixtures.js), AURORA_GAME and AURORA_RACE (the names the Empires page lists, default those of the fixture), SMOKE_OUT (screenshot dir, default <tmp>/aurora-electron-smoke), SMOKE_PAGES (comma-separated routes, default the list in smoke-pages.js). SMOKE_MAP_EXPORT=1 checks complete PNG export, high-DPI borders and layout restoration on /map.
 */
const os = require('os')
const fs = require('fs')
const path = require('path')
const { execFileSync } = require('child_process')
const crypto = require('crypto')

const pageLoading = require('./page-loading')
const { FIXTURE } = require('./lib/fixtures')

const PROJECT_ROOT = path.resolve(__dirname, '..')

const GAME = process.env.AURORA_GAME || FIXTURE.gameName
const RACE = process.env.AURORA_RACE || FIXTURE.raceName
const OUT = process.env.SMOKE_OUT || path.join(os.tmpdir(), 'aurora-electron-smoke')
const PAGES = process.env.SMOKE_PAGES ? process.env.SMOKE_PAGES.split(',') : require('./smoke-pages')

const SETTLE_MS = 1500
const PAGE_TIMEOUT_MS = 90000

// Main-process output that isn't a problem: the inspector and remote-debugging banners Playwright's launch causes.
const MAIN_NOISE = [/Debugger (listening|attached|ending)/, /For help, see/, /DevTools listening/, /trace-warnings/]

// A 1x1 PNG.
const FLAG_PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64')

// The project's sqlite3 reads and changes the copies of the save the run checks outside the app.
const OPEN_READWRITE = 2
const sqliteOpen = (file, mode) => new Promise((resolve, reject) => {
  const handle = new (require('sqlite3').Database)(file, mode, (error) => (error ? reject(error) : resolve(handle)))
})
const sqliteCall = (handle, method, ...args) => new Promise((resolve, reject) => handle[method](...args, (error, result) => (error ? reject(error) : resolve(result))))

const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms))

// The running app, stopped on the way out even when a step throws.
let launched = null

const stopTree = (app) => {
  const { pid } = app.process()

  // Electron's helper processes outlive a plain kill on Windows.
  if (process.platform === 'win32') {
    try {
      execFileSync('taskkill', ['/PID', String(pid), '/T', '/F'], { stdio: 'ignore' })
    } catch (error) {
      // Already gone.
    }

    return Promise.resolve()
  }

  return app.close()
}

// Counts the renderer's database calls and keeps their failures, re-wrapping each database the store swaps in when the save changes. A read the app refused because its database was replaced (utilities/retired.js, marked `retired`) is counted apart: it is the intended end of work on the copy left, not a failure.
const instrument = () => {
  const smoke = (window.__smoke = window.__smoke || { pending: new Map(), next: 0, last: Date.now(), errors: [], retired: 0, counts: {}, done: [], blockedMs: 0, databases: 0 })

  // Time the renderer's main thread spends in tasks over 50 ms, which delays everything queued behind them.
  new PerformanceObserver((list) => list.getEntries().forEach((entry) => (smoke.blockedMs += entry.duration))).observe({ entryTypes: ['longtask'] })

  const wrap = (database) => {
    if (!database || database.__smokeWrapped) {
      return
    }

    const query = database.query.bind(database)

    database.__smokeWrapped = true
    smoke.databases++
    database.query = (sql, ...rest) => {
      const id = smoke.next++

      smoke.pending.set(id, { sql: String(sql).slice(0, 160), started: Date.now() })
      smoke.counts[String(sql).slice(0, 160)] = (smoke.counts[String(sql).slice(0, 160)] || 0) + 1
      smoke.last = Date.now()

      return query(sql, ...rest).catch((error) => {
        if (error && error.retired === true) {
          smoke.retired++
        } else {
          smoke.errors.push(`${error.message} :: ${String(sql).slice(0, 160)}`)
        }

        throw error
      }).finally(() => {
        smoke.done.push({ ...smoke.pending.get(id), ms: Date.now() - smoke.pending.get(id).started })
        smoke.pending.delete(id)
        smoke.last = Date.now()
      })
    }
  }

  window.$app.$store.watch((state) => state.database, wrap, { immediate: true })
}

const run = async () => {
  const { _electron } = require('playwright')
  const electronPath = require('electron')
  const { build } = await import('electron-vite')
  const SAVE = path.resolve(process.env.AURORA_DB || path.join(PROJECT_ROOT, FIXTURE.file))

  // Under the project, so the preload's requires (sequelize) find node_modules. The run folder (the save copy and user data) is kept until the next run for inspection.
  const builds = path.join(PROJECT_ROOT, 'out', 'smoke')
  const work = path.join(builds, 'run')
  const userData = path.join(work, 'user-data')
  const save = path.join(work, 'AuroraDB.db')

  fs.rmSync(work, { recursive: true, force: true, maxRetries: 10, retryDelay: 500 })
  fs.mkdirSync(work, { recursive: true })
  fs.copyFileSync(SAVE, save)
  fs.mkdirSync(OUT, { recursive: true })

  // A race flag beside the save, and a look-alike one level up that a flag name must never reach.
  fs.mkdirSync(path.join(work, 'Flags'))
  fs.writeFileSync(path.join(work, 'Flags', 'smoke-flag.png'), FLAG_PNG)
  fs.writeFileSync(path.join(work, 'secret.png'), FLAG_PNG)

  console.log('Building the app...')

  await build({ mode: 'smoke', logLevel: 'warn', build: { outDir: builds } })

  // Without the dev server's address, the app loads the built renderer.
  const env = { ...process.env }

  // The app's development override must point at the smoke copy as well.
  env.AURORA_DB = save

  delete env.ELECTRON_RENDERER_URL

  const app = await _electron.launch({
    executablePath: electronPath,
    args: [path.join(builds, 'main', 'index.js'), `--user-data-dir=${userData}`],
    cwd: work,
    env,
  })

  launched = app

  let problems = []
  const checks = []
  const check = (name, ok, detail) => checks.push({ name, ok, detail })
  // Set while the recovery step holds a lock on the save: the refusals that lock causes are what the step is about, not problems.
  let expectLocked = false
  const lockRefusal = (text) => expectLocked && /SQLITE_BUSY|database is locked/i.test(text)

  app.process().stderr.on('data', (data) => String(data).split(/\r?\n/).filter((line) => line.trim() && !MAIN_NOISE.some((noise) => noise.test(line))).forEach((line) => problems.push(`main: ${line.trim()}`)))

  const appWindow = async () => {
    const started = Date.now()

    while (Date.now() - started < PAGE_TIMEOUT_MS) {
      const found = app.windows().find((candidate) => candidate.url().startsWith('app://'))

      if (found) {
        return found
      }

      await wait(250)
    }

    throw new Error('The app window never opened.')
  }

  const page = await appWindow()

  page.on('console', (message) => {
    if (message.type() === 'error' && !lockRefusal(message.text())) {
      problems.push(`console: ${message.text()}`)
    }
  })
  page.on('pageerror', (error) => problems.push(`pageerror: ${error.message}`))

  const smokeState = () => page.evaluate(() => ({
    inFlight: window.__smoke.pending.size,
    oldest: [...window.__smoke.pending.values()].slice(0, 3).map(({ sql, started }) => `${Math.round((Date.now() - started) / 1000)} s: ${sql}`),
    last: window.__smoke.last,
    now: Date.now(),
    errors: window.__smoke.errors.splice(0),
  }))

  const settle = async () => {
    const started = Date.now()

    while (true) {
      const state = await smokeState()

      state.errors.filter((error) => !lockRefusal(error)).forEach((error) => problems.push(`db: ${error}`))

      if (state.inFlight <= 0 && state.now - state.last >= SETTLE_MS && !(await page.evaluate(pageLoading))) {
        return
      }

      if (Date.now() - started > PAGE_TIMEOUT_MS) {
        problems.push(state.inFlight > 0 ? `timeout: ${state.inFlight} database calls still pending` : 'timeout: the page is still loading')
        state.oldest.forEach((call) => problems.push(`pending ${call}`))
        // What kept the page busy: queries it repeats, its slowest ones, and a blocked main thread.
        const busy = await page.evaluate(() => ({
          repeated: Object.entries(window.__smoke.counts).sort((a, b) => b[1] - a[1]).slice(0, 2),
          slowest: window.__smoke.done.sort((a, b) => b.ms - a.ms).slice(0, 2),
          blockedMs: Math.round(window.__smoke.blockedMs),
        }))

        busy.repeated.forEach(([sql, count]) => problems.push(`ran ${count}x: ${sql}`))
        busy.slowest.forEach(({ sql, ms }) => problems.push(`took ${(ms / 1000).toFixed(1)} s: ${sql}`))
        problems.push(`main thread blocked ${(busy.blockedMs / 1000).toFixed(1)} s in long tasks`)

        return
      }

      await wait(250)
    }
  }

  try {
    await page.waitForFunction(() => window.$app && window.$app.$store && window.$app.$store.state.database, null, { timeout: PAGE_TIMEOUT_MS })
    await page.evaluate(instrument)

    // A JPEG can still decode at full size after line-ending conversion damages its pixels. Compare the emitted files, not the source tree, with the original assets.
    const assets = path.join(builds, 'renderer', 'assets')
    const files = fs.readdirSync(assets)
    for (const [name, expected] of [
      ['horsehead.jpg', 'aab88f0e4e18eec2b43839e80ada40bb3bb23e748d1de80057f93a5c199de6a9'],
      ['icons-catalogue.bin', '579533b26a5b735aec40d495a7a830ca8ce8b9e1bdcc473d84dc4472214e30ee'],
      ['ribbons-CourierPrime-Bold.ttf', 'ff1f38786c849d1c41fa8e447960abdb2bd75fdfb0cfcdeb524fad65a5af3638'],
    ]) {
      const { name: stem, ext } = path.parse(name)
      const matches = files.filter((file) => file === name || (file.startsWith(`${stem}-`) && file.endsWith(ext)))
      const digest = matches.length === 1 ? crypto.createHash('sha256').update(fs.readFileSync(path.join(assets, matches[0]))).digest('hex') : `${matches.length} files`
      check(`renderer asset: ${name}`, digest === expected, digest)
      if (name === 'horsehead.jpg' && matches.length === 1) {
        const size = await page.evaluate(async (file) => {
          const image = new Image()
          image.src = `./assets/${file}`
          await image.decode()
          return `${image.naturalWidth}×${image.naturalHeight}`
        }, matches[0])
        check('map: bundled photograph decodes', size === '1920×1080', size)
      }
    }
    // The Empires page shows dated game headings and each race's title. A game with one visible race selects that race from its heading.
    const picker = page.locator('.empire-list').first()

    await picker.locator('.empire-list__game').filter({ hasText: `${GAME} ·` }).first().click({ timeout: PAGE_TIMEOUT_MS })

    if (!(await page.evaluate(() => Boolean(window.$app.$store.getters.RaceID)))) {
      await picker.getByText(RACE, { exact: true }).last().click()
    }

    // The pages need the race, and each push to one is sent back to the Empires page until it is set.
    await page.waitForFunction(() => Boolean(window.$app.$store.getters.RaceID), null, { timeout: PAGE_TIMEOUT_MS })

    await settle()
  } catch (error) {
    const screenshot = path.join(OUT, 'setup.png')

    await page.screenshot({ path: screenshot }).catch(() => {})
    console.log(`setup failed (${screenshot}):`)
    problems.forEach((problem) => console.log(`  ${problem.slice(0, 300)}`))

    throw error
  }

  const setupProblems = problems
  const results = []

  if (process.env.SMOKE_MAP_EXPORT === '1') {
    // Capture the export in the smoke process without opening a native save dialog. Decode and write the real PNG produced by the renderer.
    await app.evaluate(({ ipcMain, nativeImage }, output) => {
      globalThis.__mapExports = []
      ipcMain.removeHandler('save-png')
      ipcMain.handle('save-png', (_event, data) => {
        const buffer = Buffer.from(data, 'base64')
        const image = nativeImage.createFromBuffer(buffer)
        const filePath = `${output}/map-export-${globalThis.__mapExports.length + 1}.png`

        globalThis.__mapExports.push({ ...image.getSize(), bytes: buffer.length, empty: image.isEmpty(), filePath, data })

        return { canceled: false, filePath }
      })
    }, OUT)
  }

  for (const route of PAGES) {
    problems = []

    // The router's push returns no promise and a page loads on its first visit, so the route on screen stays the previous page's, already settled, until the new one commits. Wait for the new one, then for its reads.
    await page.evaluate((target) => {
      Object.assign(window.__smoke, { counts: {}, done: [], blockedMs: 0 })
      window.$app.$router.push(target)
    }, route)

    const arrived = await page.waitForFunction(pageLoading.arrived, route, { timeout: PAGE_TIMEOUT_MS }).then(() => true, () => false)

    if (arrived) {
      await page.evaluate(() => { window.__smoke.last = Date.now() })
      await wait(250)
      await settle()
    }

    // A page that hasn't arrived when the wait gives up fails, even if it turns up a moment later: it was never settled. One that arrived and then left fails too.
    if (!arrived) {
      problems.push(`navigation: ${route} was asked for, but it hadn't arrived after ${PAGE_TIMEOUT_MS / 1000} s (the page on screen is ${await page.evaluate(() => window.$app.$route.path)})`)
    } else if (!(await page.evaluate(pageLoading.arrived, route))) {
      problems.push(`navigation: ${route} arrived, then the page on screen became ${await page.evaluate(() => window.$app.$route.path)}`)
    }

    if (arrived && route === '/settings') {
      await page.locator('[data-theme-manager]').click()
      const config = path.join(work, 'AuroraConfig.xml')
      const archive = path.join(work, 'ATM', 'Backups', 'Originals.zip')
      const connect = page.locator('[data-atm-connect]')
      const saveHash = () => crypto.createHash('sha256').update(fs.readFileSync(save)).digest('hex')
      const originalHash = saveHash()
      const tabs = page.locator('[data-atm-tabs] .v-tab')
      const previousSize = page.viewportSize()
      await page.setViewportSize({ width: 1280, height: 720 })
      const zoom = (factor) => app.evaluate(({ BrowserWindow }, next) => {
        const { webContents } = BrowserWindow.getAllWindows().find((win) => win.webContents.getURL().includes('#/settings'))
        const previous = webContents.getZoomFactor()
        webContents.setZoomFactor(next)
        return previous
      }, factor)
      const normalZoom = await zoom(2)
      try {
        await page.locator('[data-preview-electrons]').click()
        await page.locator('[data-cancel-electrons]').waitFor()
        await page.locator('[data-section="settings.display"]').evaluate((section) => section.scrollIntoView({ block: 'start' }))
        await page.waitForFunction(() => {
          const cancel = document.querySelector('[data-cancel-electrons]')
          const bounds = cancel.getBoundingClientRect()
          return cancel.contains(document.elementFromPoint(bounds.left + bounds.width / 2, bounds.top + bounds.height / 2))
        })
        for (const [key, selector, name] of [['Tab', '[data-jump-review]', 'theme-zoom-contrast'], ['Shift+Tab', '[data-cancel-electrons]', 'theme-zoom']]) {
          await page.keyboard.press(key)
          await page.locator(`${selector}:focus-visible`).waitFor()
          await page.evaluate(async () => {
            await document.fonts.ready
            await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)))
          })
          const image = await app.evaluate(async ({ BrowserWindow }) => {
            const { webContents } = BrowserWindow.getAllWindows().find((win) => win.webContents.getURL().includes('#/settings'))
            return (await webContents.capturePage()).toPNG().toString('base64')
          })
          fs.writeFileSync(path.join(OUT, `${name}.png`), Buffer.from(image, 'base64'))
        }
        await page.keyboard.press('Escape')
        await page.locator('[data-preview-electrons]').waitFor()
        check('theme manager: Escape exits the live preview and returns focus at 200% zoom', await page.locator('[data-apply-electrons]').count() === 0 && await page.locator('[data-preview-electrons]:focus').count() === 1)
      } finally {
        await zoom(normalZoom)
      }
      for (const [index, selector, name] of [[3, '.game-images', 'images'], [2, '.toolbar-art .gallery', 'icons']]) {
        await tabs.nth(index).click()
        await page.locator(selector).waitFor()
        if (name === 'icons') {
          const gallery = page.locator(selector)
          await gallery.locator('input[maxlength="120"]').fill('')
          await gallery.locator('.catalogue .tile, [role=alert]').first().waitFor()
          const count = await page.locator('.toolbar-art').evaluate((art) => art.__vue__.icons.length)
          check('theme manager: Game-icons catalogue loads and draws tiles', count === 4239 && await gallery.locator('.catalogue .tile .glyph').first().isVisible(), `${count} icons`)
        }
        await page.locator('[data-section="settings.display"]').evaluate((section) => section.scrollIntoView({ block: 'start' }))
        await settle()
        await page.screenshot({ path: path.join(OUT, `theme-${name}-offline.png`) })
      }
      await tabs.first().click()
      if (previousSize) await page.setViewportSize(previousSize)

      // Answer the native consent prompt only for this run's disposable installation.
      await app.evaluate(({ dialog }, folder) => {
        globalThis.__themeDialog = dialog.showMessageBox
        globalThis.__themePrompts = 0
        dialog.showMessageBox = async (_parent, options) => {
          if (!options.detail.startsWith(`${folder}\n`)) throw new Error('Unexpected theme folder')

          return { response: globalThis.__themePrompts++ === 0 ? 0 : 1 }
        }
      }, work)
      try {
        await connect.click()
        await page.waitForFunction(() => !document.querySelector('[data-atm-connect]').disabled)
        check('theme manager: cancellation leaves the installation untouched', !fs.existsSync(config) && !fs.existsSync(archive) && await app.evaluate(() => globalThis.__themePrompts === 1))
        await connect.click()
        await page.locator('[data-atm-folder], [data-atm-error]').first().waitFor()
        const problem = page.locator('[data-atm-error]')

        if (await problem.count()) throw new Error(await problem.textContent())
        const field = page.locator('[data-field="Background"] .theme-hex')
        const command = async (id) => {
          await page.locator('[data-theme-actions]').click()
          await page.locator(`[data-theme-action="${id}"]`).click()
        }
        const ready = () => page.waitForFunction(() => !document.querySelector('[data-theme-actions]').disabled)
        const authorize = page.locator('[data-atm-authorize]')
        const initialize = page.locator('[data-theme-initialize]')
        const firstRepair = page.locator('[data-repair-area="Flags"] input[type=checkbox]').first()
        await tabs.nth(3).click()
        await page.locator('[data-images-repairs]').click()
        await firstRepair.waitFor()
        await page.screenshot({ path: path.join(OUT, 'theme-inspect.png'), animations: 'disabled' })
        const untouched = () => !fs.existsSync(config) && !fs.existsSync(path.join(work, 'ATM')) && fs.readdirSync(path.join(work, 'Flags')).length === 1
        check('theme manager: inspection finds missing pictures without creating settings, archives or repairs', untouched() && await initialize.isDisabled())
        await authorize.click()
        await authorize.waitFor({ state: 'detached' })
        check('theme manager: write permission alone leaves the installation untouched', untouched() && await app.evaluate(() => globalThis.__themePrompts === 3))
        await tabs.first().click()
        await initialize.click()
        await page.locator('[data-theme-confirm]').click()
        await ready()
        await command('reload')
        await ready()
        const original = fs.readFileSync(config)
        const replacement = '#4283ab'
        const electrons = () => page.evaluate(() => window.$app.$store.state.config.get('appearance'))

        const originalChoice = await electrons()
        await field.fill(replacement)
        await field.press('Enter')
        check('theme manager: editing alone leaves Aurora unchanged', original.equals(fs.readFileSync(config)))
        await page.locator('[data-apply-aurora]').click()
        await page.locator('[data-theme-confirm]').click()
        await command('reload')
        await page.locator('[data-theme-discard]').click()
        await ready()
        check('theme manager: applying to Aurora leaves Electrons unchanged', await electrons() === originalChoice)
        await page.waitForFunction((value) => document.querySelector('.theme-hex')?.value.toLowerCase() === value, replacement)
        check('theme manager: XML edits preserve the original XML without backing up unrelated pictures', !fs.existsSync(archive) && fs.readFileSync(`${config}.bak`).equals(original) && !fs.readFileSync(config).equals(original))
        await tabs.nth(3).click()
        if (!await firstRepair.isVisible()) await page.locator('[data-images-repairs]').click()
        await firstRepair.check()
        await page.locator('[data-repair-selected]').click()
        await page.locator('[data-image-cancel]').click()
        check('theme manager: declining a reviewed repair creates no backup or picture', !fs.existsSync(archive) && fs.readdirSync(path.join(work, 'Flags')).length === 1)
        await firstRepair.check()
        await page.locator('[data-repair-selected]').click()
        await page.locator('[data-image-confirm]').click()
        await page.waitForFunction(() => !document.querySelector('[data-atm-connect]').disabled)
        check('theme manager: confirmed repair captures a baseline and adds only the chosen flag', fs.existsSync(archive) && fs.readdirSync(path.join(work, 'Flags')).length === 2)
        const closeReview = page.locator('[data-repair-close]')
        if (await closeReview.isVisible()) await closeReview.click()
        await page.locator('[data-image-name="smoke-flag.png"]').click()
        await page.locator('[data-basket-review]').click()
        await page.locator('[data-image-basket]').waitFor()
        await page.screenshot({ path: path.join(OUT, 'theme-basket.png') })
        await page.locator('[data-basket-clear]').click()
        check('theme manager: clearing the basket never deletes files', fs.readdirSync(path.join(work, 'Flags')).length === 2)
        await tabs.nth(4).click()
        await page.getByRole('button', { name: 'Medal generator', exact: true }).click()
        const generator = page.locator('.v-dialog__content--active').filter({ has: page.locator('.ribbon-editor') })
        await generator.locator('input[max="500"]').fill('3')
        await generator.getByRole('button', { name: 'Review batch' }).click()
        const batch = page.locator('.v-dialog__content--active .review')
        await batch.locator('.review-row').nth(2).waitFor()
        await page.screenshot({ path: path.join(OUT, 'theme-ribbon-batch.png'), animations: 'disabled' })
        await batch.getByRole('button', { name: 'Cancel' }).click()
        const ribbon = generator.locator('.ribbon-editor')
        const before = await ribbon.locator('.ribbon-detail').getAttribute('src')
        const roman = await ribbon.evaluate((editor) => editor.__vue__.types.findIndex((type) => type.value === 'roman'))
        await ribbon.locator('.ribbon-type .v-input__slot').click()
        await page.locator('.v-menu__content.menuable__content__active .v-list-item').nth(roman).click()
        const number = ribbon.locator('.ribbon-text input')
        await number.fill('42')
        await number.press('Enter')
        await page.waitForFunction((previous) => {
          const editor = document.querySelector('.v-dialog__content--active .ribbon-editor')
          const image = editor.querySelector('.ribbon-detail')
          return editor.querySelector('[role=alert]') || (image && image.src !== previous && image.complete)
        }, before)
        const rendered = await ribbon.evaluate((editor) => {
          const device = editor.__vue__.value.devices[0]
          return device?.kind === 'roman' && device.value === 42 && editor.querySelector('.ribbon-detail')?.naturalWidth > 0 && !editor.querySelector('[role=alert]') && [...document.fonts].some((face) => face.family === 'RibbonPrime' && face.status === 'loaded')
        })
        check('theme manager: Roman numeral ribbon renders with Courier Prime', rendered)
        await generator.getByRole('button', { name: 'Close', exact: true }).click()
        check('theme manager: cancelling a batch leaves no generated medals', !fs.existsSync(path.join(work, 'Medals')) || !fs.readdirSync(path.join(work, 'Medals')).length)
        await tabs.first().click()
        const audit = page.locator('[data-atm-audit]')
        await audit.click()
        const archiveComparison = page.locator('[data-installation-audit] details').filter({ has: page.locator('[data-audit-xml]') })
        await archiveComparison.locator('summary').click()
        await page.locator('[data-audit-xml]').waitFor()
        await page.locator('[data-section="settings.display"]').evaluate((section) => section.scrollIntoView({ block: 'start' }))
        await page.screenshot({ path: path.join(OUT, 'theme-audit.png') })
        await archiveComparison.evaluate((section) => section.scrollIntoView({ block: 'center' }))
        await page.screenshot({ path: path.join(OUT, 'theme-audit-xml.png') })
        await audit.click()

        // An external writer changes one contested field and one field untouched in the draft.
        await field.fill('#515253')
        await field.press('Enter')
        const disk = fs.readFileSync(config, 'utf8').replace(/<Background\b[^>]*\/>/, '<Background R="1" G="2" B="3" />').replace(/<HostileColour\b[^>]*\/>/, '<HostileColour R="42" G="96" B="160" />')
        fs.writeFileSync(config, disk)
        const comparison = page.locator('[data-config-preview]')
        await comparison.waitFor()
        check('theme manager: conflicting external edits prevent submission', await comparison.isDisabled() && await page.locator('[data-apply-aurora]').isDisabled())
        await page.locator('[data-config-field="colors.Background"] [value="draft"]').check()
        await comparison.click()
        await page.locator('[data-config-result]').waitFor()
        await page.locator('[data-config-conflict]').evaluate((section) => section.scrollIntoView({ block: 'center' }))
        await page.screenshot({ path: path.join(OUT, 'theme-conflict.png') })
        await page.locator('[data-config-accept]').click()
        await page.locator('[data-config-conflict]').waitFor({ state: 'detached' })
        check('theme manager: resolving the draft does not publish to disk', await field.inputValue() === '#515253' && fs.readFileSync(config, 'utf8') === disk)
        await page.locator('[data-apply-aurora]').click()
        await page.locator('[data-theme-confirm]').click()
        await ready()
        const merged = fs.readFileSync(config, 'utf8')
        check('theme manager: separate confirmation publishes the chosen background and external hostile colour', /<Background R="81" G="82" B="83"/.test(merged) && /<HostileColour R="42" G="96" B="160"/.test(merged) && fs.readFileSync(`${config}.bak`).equals(original))
        await command('reload')
        await page.locator('[data-theme-discard]').click()
        await ready()
        const opened = app.waitForEvent('window')

        await page.locator('.atm-preview-pop').click()
        const preview = await opened

        await preview.locator('body > *').first().waitFor()
        check('theme manager: detached preview has no native bridge', preview.url() === 'about:blank' && await preview.evaluate(() => !window.__aurora))
        await preview.screenshot({ path: path.join(OUT, 'theme-preview.png') })
        await preview.close()
        await page.screenshot({ path: path.join(OUT, 'theme-connected.png') })
        const appliedXML = fs.readFileSync(config)
        const chooseNamed = async () => {
          await page.locator('input[data-theme-picker]').fill('DeepBlue')
          await page.locator('.v-menu__content.menuable__content__active .v-list-item').first().click()
        }
        const applyToElectrons = async () => {
          await page.locator('[data-preview-electrons]').click()
          await page.locator('[data-apply-electrons]').waitFor()
          if (await page.locator('[data-theme-acknowledge]').count()) await page.locator('[data-theme-acknowledge]').check()
          await page.locator('[data-apply-electrons]').click()
          await page.locator('[data-preview-electrons]').waitFor()
        }
        const imported = () => page.evaluate(() => JSON.stringify(window.$app.$store.state.config.get('appearanceCustom')))

        await chooseNamed()
        await command('duplicate')
        await page.locator('input[data-theme-name]').fill('Night watch')
        await page.locator('[data-theme-confirm]').click()
        await applyToElectrons()
        const kept = await imported()
        check('theme manager: applying a different Electrons theme leaves Aurora unchanged', await electrons() === 'custom' && JSON.parse(kept).name === 'Night watch' && fs.readFileSync(config).equals(appliedXML))
        await chooseNamed()
        await applyToElectrons()
        check('theme manager: a named preset preserves its identity, the imported file and Aurora configuration', await electrons() === 'deepblue' && await imported() === kept && fs.readFileSync(config).equals(appliedXML))
        await connect.click()
        await page.locator('[data-atm-folder]').waitFor({ state: 'detached' })
        await page.locator('[data-theme-close]').click()
        await page.locator('[data-theme-editor]').waitFor({ state: 'detached' })
        check('theme manager: save and flag remain intact', saveHash() === originalHash && fs.readFileSync(path.join(work, 'Flags', 'smoke-flag.png')).equals(FLAG_PNG))
      } finally {
        await app.evaluate(({ dialog }) => { dialog.showMessageBox = globalThis.__themeDialog })
      }
    }

    if (route === '/map' && process.env.SMOKE_MAP_EXPORT === '1') {
      // Each export has to leave the positions, zoom and marker sizes as it found them. The second runs at DPR 2 with sector borders. Their legend narrows the stage, which refits a map nobody has moved, so each snapshot is taken right around its own export.
      const exportOnce = () => page.evaluate(async () => {
        const map = window.__smoke.map
        const state = () => JSON.stringify([map.graphPositions(), map.graph.zoom(), map.markerMinimum])
        const before = state()
        const bounds = map.graph.elements().boundingBox()

        await map.exportPng()

        return { systems: map.graph.nodes().length, bounds, restored: before === state() }
      })

      await page.evaluate(() => {
        const findMap = (component) => (component.$options.name === 'MapPage' ? component : component.$children.map(findMap).find(Boolean))

        window.__smoke.map = findMap(window.$app)
      })

      const first = await exportOnce()
      let second

      try {
        await page.evaluate(() => {
          const map = window.__smoke.map

          window.__smoke.exportRestore = { borders: map.borders, dpi: Object.getOwnPropertyDescriptor(window, 'devicePixelRatio') }
          Object.defineProperty(window, 'devicePixelRatio', { configurable: true, value: 2 })
          map.borders = 'sectors'
        })
        await wait(250)
        await settle()
        second = await exportOnce()
      } finally {
        await page.evaluate(() => {
          const { borders, dpi } = window.__smoke.exportRestore

          window.__smoke.map.borders = borders
          if (dpi) {
            Object.defineProperty(window, 'devicePixelRatio', dpi)
          } else {
            delete window.devicePixelRatio
          }
        })
      }

      const exported = await app.evaluate(() => globalThis.__mapExports)

      exported.forEach((image) => fs.writeFileSync(image.filePath, Buffer.from(image.data, 'base64')))
      check('PNG exports decode', exported.length === 2 && exported.every((image) => !image.empty && image.bytes > 0), JSON.stringify(exported, (key, value) => key === 'data' ? undefined : value))
      check('PNG export bounded', exported.length === 2 && exported.every((image) => image.width <= 8192 && image.height <= 8192 && image.width * image.height <= 32 * 1024 * 1024), `${first.systems} systems; source bounds ${Math.round(first.bounds.w)} × ${Math.round(first.bounds.h)}`)
      check('PNG preserves layout', first.restored && second.restored, 'positions, zoom and marker sizes restored after each export')
    }

    const name = route === '/' ? 'empires' : route.slice(1)
    const screenshot = path.join(OUT, `${name}.png`)

    await page.screenshot({ path: screenshot })

    const stats = await page.evaluate(() => ({
      rows: document.querySelectorAll('.v-data-table tbody tr').length,
      text: document.querySelector('.v-main, .v-content') ? document.querySelector('.v-main, .v-content').innerText.length : 0,
    }))

    results.push({ route, ...stats, problems, screenshot })
  }

  // Save positions in the default build: one system moved on the map goes to an SQL file through the save dialog (answered here, in the main process). Applied as the sqlite3 command line runs it (the whole text through SQLite's exec) to a copy of the save, the file moves that system's survey row to the rounded place and changes no other row; the save the app has open is as it was, byte for byte, and refuses a write.
  if (process.env.AE_POSITIONS_WRITE !== '1') {
    problems = []

    try {
      const sqlFile = path.join(work, 'map-positions.sql')
      const applied = path.join(work, 'applied.db')
      const hash = (file) => crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex')
      const savedHash = hash(save)
      const keys = await page.evaluate(() => ({ GameID: window.$app.$store.state.GameID, RaceID: window.$app.$store.state.RaceID }))

      fs.copyFileSync(save, applied)

      const copy = await sqliteOpen(applied, OPEN_READWRITE)
      const surveyRows = () => sqliteCall(copy, 'all', 'select * from FCT_RaceSysSurvey order by GameID, RaceID, SystemID', [])
      const original = await surveyRows()
      const candidates = original.filter((row) => row.GameID === keys.GameID && row.RaceID === keys.RaceID && Number.isFinite(row.Xcor) && Number.isFinite(row.Ycor)).slice(0, 50).map(({ SystemID, Xcor, Ycor }) => ({ SystemID, Xcor, Ycor }))

      await app.evaluate(({ dialog }, target) => {
        globalThis.__saveDialogs = []
        dialog.showSaveDialog = async (options) => {
          globalThis.__saveDialogs.push({ title: options.title, defaultPath: options.defaultPath, filters: options.filters })

          return { canceled: false, filePath: target }
        }
      }, sqlFile)

      await page.evaluate((target) => window.$app.$router.push(target), '/map')
      await page.waitForFunction(pageLoading.arrived, '/map', { timeout: PAGE_TIMEOUT_MS })
      await settle()

      await page.evaluate(() => {
        const find = (component) => (component.$options.name === 'MapPage' ? component : component.$children.map(find).find(Boolean))

        window.__smoke.map = find(window.$app)
      })
      await page.waitForFunction(() => Boolean(window.__smoke.map.graph && window.__smoke.map.graph.nodes().length > 0 && !window.__smoke.map.busy), null, { timeout: PAGE_TIMEOUT_MS })

      // One system, moved as a drag leaves it (a fraction of a unit, so the rounding is part of what is checked).
      const moved = await page.evaluate((rows) => {
        const { map } = window.__smoke
        const row = rows.find((candidate) => map.graph.getElementById(String(candidate.SystemID)).nonempty())

        if (!row) {
          return null
        }

        const node = map.graph.getElementById(String(row.SystemID))

        node.position({ x: row.Xcor + 37.4, y: row.Ycor - 12.6 })
        node.emit('dragfree')

        return { row, movedIds: map.movedIds.map(String) }
      }, candidates)

      if (!moved) {
        throw new Error('no system of the race with a survey place is on the map')
      }

      const system = moved.row.SystemID
      const expected = { Xcor: Math.round(moved.row.Xcor + 37.4), Ycor: Math.round(moved.row.Ycor - 12.6) }

      await page.getByRole('button', { name: /Save positions/ }).click({ timeout: 30000 })
      await page.locator('[data-positions-file]').getByRole('button', { name: 'Save file' }).click({ timeout: 30000 })
      await page.waitForFunction(() => !window.__smoke.map.saveDialog, null, { timeout: 30000 })

      const dialogs = await app.evaluate(() => globalThis.__saveDialogs)
      const text = fs.existsSync(sqlFile) ? fs.readFileSync(sqlFile, 'utf8') : ''
      const updates = text.split('\n').filter((line) => /^UPDATE /.test(line))

      check('save positions: one system moved, the file saved through the save dialog', moved.movedIds.length === 1 && moved.movedIds[0] === String(system) && dialogs.length === 1 && dialogs[0].filters.some((filter) => filter.extensions.includes('sql')) && updates.length === 1, `moved ${moved.movedIds}, ${dialogs.length} dialog(s), ${updates.length} update(s)`)

      await sqliteCall(copy, 'exec', text)

      const changes = (await sqliteCall(copy, 'all', 'select total_changes() as n', []))[0].n
      const after = await surveyRows()
      const wanted = original.map((row) => (row.GameID === keys.GameID && row.RaceID === keys.RaceID && row.SystemID === system ? { ...row, ...expected } : row))

      await sqliteCall(copy, 'close')
      check('save positions: the file moves that survey row and no other', JSON.stringify(after) === JSON.stringify(wanted) && changes === 1 && (moved.row.Xcor !== expected.Xcor || moved.row.Ycor !== expected.Ycor), `system ${system}: ${moved.row.Xcor},${moved.row.Ycor} -> ${expected.Xcor},${expected.Ycor}; ${changes} row(s) changed in the copy; table ${after.length} of ${original.length} rows`)

      // The app's own refusal: its write through the open database is answered, and the wrapper of this run records the refusal as an error to set aside.
      const attempt = await page.evaluate(() => window.$app.$store.state.database.query('update FCT_Game set GameName = GameName').then(() => 'accepted', (error) => String(error && error.message)))
      const { errors } = await smokeState()

      errors.filter((error) => !/:: update FCT_Game set GameName = GameName$/.test(error)).forEach((error) => problems.push(`db: ${error}`))
      check('save positions: the open save refuses a write and stays as it was', attempt !== 'accepted' && /read-?only/i.test(attempt) && hash(save) === savedHash, `write answered "${attempt.slice(0, 80)}", save ${hash(save) === savedHash ? 'unchanged' : 'CHANGED'}`)
    } catch (error) {
      check('save positions file', false, error.message.split('\n')[0])
    }

    check('save positions: no problems on the way', problems.length === 0, problems.slice(0, 3).join('; '))
  }

  problems = []

  await page.waitForFunction(() => Boolean(window.$app.$store.getters['history/campaign']), null, { timeout: 30000 }).catch(() => {})

  const { GameID, RaceID, settingsPath, revision, campaign } = await page.evaluate(() => {
    const { state, getters } = window.$app.$store

    return { GameID: state.GameID, RaceID: state.RaceID, settingsPath: state.config.path, revision: state.history.revision, campaign: getters['history/campaign'] }
  })

  check('storage path IPC', GameID !== null, GameID !== null ? `loaded ${save}` : 'no game loaded')
  const configFile = path.join(userData, 'config.json')

  const isolatedSettings = settingsPath === configFile
  check('settings in user data', isolatedSettings, settingsPath)
  if (!isolatedSettings) throw new Error('The renderer did not open the disposable settings file')

  const [found, missing, escaped, escapedBackslash, notAName] = await page.evaluate(() => Promise.all(['smoke-flag.png', 'missing-flag.png', '../secret.png', '..\\secret.png', null].map((name) => window.__aurora.electron.ipcRenderer.invoke('read-flag', name))))

  check('flag IPC', found === `data:image/png;base64,${FLAG_PNG.toString('base64')}` && missing === null && escaped === null && escapedBackslash === null && notAName === null, `found ${String(found).slice(0, 24)}..., missing ${missing}, dotdot ${escaped}, backslash ${escapedBackslash}, null ${notAName}`)

  const historyPath = campaign ? path.join(userData, 'history', `campaign-${campaign.campaignId}-${campaign.branchId}.json`) : path.join(userData, 'history', 'campaign-unsettled.json')
  const readHistory = () => (fs.existsSync(historyPath) ? JSON.parse(fs.readFileSync(historyPath, 'utf8')) : null)
  const snapshotCount = (history) => (history && history.races && history.races[RaceID] ? history.races[RaceID].snapshots.length : 0)
  const before = readHistory()

  check('history file written', snapshotCount(before) > 0, before ? `${historyPath}: ${snapshotCount(before)} snapshots for race ${RaceID}` : `${historyPath} missing`)

  // Touch the unchanged save: the watcher reloads it and the recorder runs again. Copying over an open SQLite file truncates it first, so a concurrent reader can see an incomplete database even though the completed copy is identical.
  const databases = await page.evaluate(() => window.__smoke.databases)

  const reloadTime = new Date()

  fs.utimesSync(save, reloadTime, reloadTime)

  try {
    await page.waitForFunction((count) => window.__smoke.databases > count, databases, { timeout: 30000 })
    await settle()
    await page.waitForFunction((count) => window.$app.$store.state.history.revision > count, revision, { timeout: 30000 })

    const after = readHistory()

    check('save watcher reloads', true, `database reopened, history revision ${revision} -> ${await page.evaluate(() => window.$app.$store.state.history.revision)}`)
    check('same save, same history', snapshotCount(after) === snapshotCount(before), `${snapshotCount(before)} -> ${snapshotCount(after)} snapshots`)

    const reopened = await page.evaluate(() => window.$app.$store.getters['history/campaign'])

    check('same save, same campaign', Boolean(campaign) && Boolean(reopened) && reopened.campaignId === campaign.campaignId && reopened.branchId === campaign.branchId, `${campaign && campaign.campaignId} -> ${reopened && reopened.campaignId}`)
  } catch (error) {
    check('save watcher reloads', false, error.message.split('\n')[0])
  }

  await page.screenshot({ path: path.join(OUT, 'after-reload.png') })

  // Switching the window to another save (store/saves.js, src/main/saves.js): a copy of the save with its own Flags folder, reached by the store's own action, then back; the open dialog is answered from the main process.
  try {
    const other = path.join(work, 'other', 'AuroraDB.db')
    const otherFlag = Buffer.concat([FLAG_PNG, Buffer.from('other')])

    fs.mkdirSync(path.join(path.dirname(other), 'Flags'), { recursive: true })
    fs.copyFileSync(save, other)
    fs.writeFileSync(path.join(path.dirname(other), 'Flags', 'smoke-flag.png'), otherFlag)

    const select = (file) => page.evaluate((target) => window.$app.$store.dispatch('saves/select', target), file)
    const shown = (file) => page.waitForFunction((target) => {
      const { state } = window.$app.$store

      return state.savePath === target && state.databasePath === target && state.empires.loaded && state.empires.games.length > 0
    }, file, { timeout: 60000 })
    const flagOf = (name, database) => page.evaluate(([flag, owner]) => window.__aurora.electron.ipcRenderer.invoke('read-flag', flag, owner), [name, database])
    const dataUrl = (bytes) => `data:image/png;base64,${bytes.toString('base64')}`

    // Closing the dialog changes nothing; the dialog is answered from the main process, which decides what it returns.
    await app.evaluate(({ dialog }) => { dialog.showOpenDialog = async () => ({ canceled: true, filePaths: [] }) })

    const opened = await page.evaluate(() => window.$app.$store.state.database !== null && window.__smoke.databases)
    const canceled = await page.evaluate(() => window.$app.$store.dispatch('saves/choose'))

    check('save switch: closing the dialog', canceled.action === 'canceled' && (await page.evaluate(() => window.__smoke.databases)) === opened && (await page.evaluate((target) => window.$app.$store.state.savePath === target, save)), JSON.stringify(canceled))

    const result = await select(other)

    check('save switch: A to B answers switched', result.action === 'switched' && result.path === other, JSON.stringify(result))

    const cleared = await page.evaluate(() => {
      const { state } = window.$app.$store

      return { GameID: state.GameID, games: state.empires.games.length, route: window.$app.$route.path }
    })

    check('save switch: nothing of the old save stays shown', cleared.GameID === null && cleared.games === 0 && cleared.route === '/', JSON.stringify(cleared))

    await shown(other)

    const [activePath, flagB, flagStale, flagActive] = await Promise.all([
      page.evaluate(() => window.__aurora.electron.ipcRenderer.invoke('request-storage-path')),
      flagOf('smoke-flag.png', other),
      flagOf('smoke-flag.png', save),
      flagOf('smoke-flag.png'),
    ])

    check('save switch: the main process names the new save', activePath === other, activePath)
    check('save switch: flags are those of the new save', flagB === dataUrl(otherFlag) && flagActive === dataUrl(otherFlag) && flagStale === null, `B ${String(flagB).slice(0, 24)}, stale ${flagStale}`)

    const missing = await select(path.join(work, 'no-such-folder', 'AuroraDB.db'))
    const listed = await page.evaluate(() => window.$app.$store.state.saves.notice)

    check('save switch: a missing save is reported and nothing changes', missing.action === 'unavailable' && Boolean(listed && listed.retry) && (await page.evaluate((target) => window.$app.$store.state.savePath === target, other)), JSON.stringify(listed))

    // Touching the save left changes nothing, touching the save shown opens it again; one watcher is live.
    const before = await page.evaluate(() => window.__smoke.databases)
    const stamp = new Date(Date.now() + 5000)

    fs.utimesSync(save, stamp, stamp)
    await wait(5000)
    check('save switch: the save left is no longer watched', (await page.evaluate(() => window.__smoke.databases)) === before, `databases ${before}`)

    fs.utimesSync(other, stamp, stamp)
    await page.waitForFunction((count) => window.__smoke.databases > count, before, { timeout: 30000 }).then(() => check('save switch: the save shown is watched', true, 'database reopened'), (error) => check('save switch: the save shown is watched', false, error.message.split('\n')[0]))

    // Back through the dialog.
    await app.evaluate(({ dialog }, target) => { dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [target] }) }, save)

    const back = await page.evaluate(() => window.$app.$store.dispatch('saves/choose'))

    await shown(save)

    const [flagA, flagGone] = await Promise.all([flagOf('smoke-flag.png', save), flagOf('smoke-flag.png', other)])

    check('save switch: back to A through the dialog', back.action === 'switched' && flagA === dataUrl(FLAG_PNG) && flagGone === null, `${back.action}, A ${String(flagA).slice(0, 24)}`)

    // Back on A, the watcher of B no longer acts and the one of A does: one watcher at a time (scripts/check-save-switching.js counts the watchers themselves, which the preload's frozen chokidar module does not let this run wrap).
    await settle()

    const shownBack = await page.evaluate(() => window.__smoke.databases)
    const later = new Date(Date.now() + 10000)

    fs.utimesSync(other, later, later)
    await wait(5000)

    const leftAlone = (await page.evaluate(() => window.__smoke.databases)) === shownBack

    fs.utimesSync(save, later, later)

    const reopened = await page.waitForFunction((count) => window.__smoke.databases > count, shownBack, { timeout: 30000 }).then(() => true, () => false)

    check('save switch: back on A, only A is watched', leftAlone && reopened, `B left alone ${leftAlone}, A reopened ${reopened}`)
    await settle()
  } catch (error) {
    check('save switch', false, error.message.split('\n')[0])
  }

  // Recovery from a locked save: a second connection of the page holds an exclusive lock on the save while the file changes. The app reports the save unreadable (in the status line too) and retries on its own, within bounds; once the lock is gone it reads the save again and says nothing is wrong. The refusals the lock causes are expected for the length of the step.
  try {
    expectLocked = true
    await settle()

    await page.evaluate((file) => {
      const { Sequelize } = window.__aurora.sequelize

      window.__smokeLock = new Sequelize({ dialect: 'sqlite', storage: file, logging: false })

      return window.__smokeLock.query('begin exclusive')
    }, save)

    const stamp = new Date(Date.now() + 20000)

    fs.utimesSync(save, stamp, stamp)

    const unreadable = await page.waitForFunction(() => window.$app.$store.state.freshness.recovery.state === 'unreadable', null, { timeout: 60000 }).then(() => true, () => false)
    const wording = await page.evaluate(() => (document.querySelector('[data-save-status]') || { textContent: '' }).textContent)
    const refusedAsFresh = await page.evaluate(() => window.$app.$store.state.freshness.refresh.outcome === 'ok')

    await page.evaluate(async () => {
      await window.__smokeLock.query('rollback')
      await window.__smokeLock.close()
      delete window.__smokeLock
    })

    const recovered = await page.waitForFunction(() => window.$app.$store.state.freshness.recovery.state === 'ok' && window.$app.$store.state.freshness.refresh.outcome === 'ok', null, { timeout: 60000 }).then(() => true, () => false)

    check('save recovery: a locked save is reported unreadable, then read again once the lock is gone', unreadable && !refusedAsFresh && /could not be read/.test(wording) && recovered, `unreadable ${unreadable}, shown as fresh ${refusedAsFresh}, status "${wording.slice(0, 120)}", recovered ${recovered}`)
    await settle()
  } catch (error) {
    check('save recovery', false, error.message.split('\n')[0])
  } finally {
    expectLocked = false
  }

  // Damage only the disposable profile, after the normal settings and save checks. The host already has this file open.
  try {
    await page.evaluate(() => window.$app.$router.push('/'))
    await page.locator('.empire-list__game').first().waitFor({ timeout: PAGE_TIMEOUT_MS })
    const truncated = Buffer.from('{"spyNPR":true,\r\n  ')

    fs.writeFileSync(configFile, truncated)
    await page.reload()
    await page.locator('.empire-list__game').first().waitFor({ timeout: PAGE_TIMEOUT_MS })
    await page.evaluate(() => window.$app.$router.push('/settings'))
    await page.locator('[data-section="settings.display-numbers"]').waitFor({ timeout: PAGE_TIMEOUT_MS })
    const notice = page.locator('[data-settings-error]')
    const diagnostic = await notice.isVisible() ? await notice.innerText() : ''
    const reason = await page.evaluate((text) => {
      try {
        JSON.parse(text)
      } catch (error) {
        return error.message
      }
    }, truncated.toString())

    check('damaged settings: file and parse reason visible', diagnostic.includes('config.json') && diagnostic.includes(reason), diagnostic)
    await page.screenshot({ path: path.join(OUT, 'damaged-settings.png') })
    await page.evaluate((expected) => {
      const config = window.$app.$store.getters.config

      if (config.path !== expected || !config.readError) throw new Error('Refusing to exercise writes outside the damaged smoke profile')
      config.set('spyNPR', true)
      config.delete('spyNPR')
      for (const attempt of [() => config.clear(), () => { config.store = {} }, () => config.update(() => ({}))]) {
        try {
          attempt()
        } catch (error) {
          if (!error.message.includes('config.json')) throw error
        }
      }
    }, configFile)
    await page.evaluate(() => window.$app.$router.push('/about'))
    await page.waitForFunction(pageLoading.arrived, '/about', { timeout: PAGE_TIMEOUT_MS })
    await page.locator('.v-main .panel').first().waitFor({ timeout: PAGE_TIMEOUT_MS })
    check('damaged settings: writes leave every byte intact', fs.readFileSync(configFile).equals(truncated), configFile)
  } catch (error) {
    check('damaged settings', false, error.message.split('\n')[0])
  }

  const reloadProblems = problems

  await stopTree(app)

  if (setupProblems.length) {
    console.log('setup:')
    setupProblems.forEach((problem) => console.log(`  ${problem.slice(0, 300)}`))
  }

  results.forEach(({ route, rows, text, problems: pageProblems, screenshot }) => {
    console.log(`${pageProblems.length ? 'FAIL' : 'ok  '} ${route.padEnd(15)} rows=${String(rows).padEnd(5)} text=${String(text).padEnd(7)} ${screenshot}`)
    pageProblems.slice(0, 10).forEach((problem) => console.log(`       ${problem.slice(0, 300)}`))
  })

  checks.forEach(({ name, ok, detail }) => console.log(`${ok ? 'ok  ' : 'FAIL'} electron: ${name.padEnd(24)} ${detail}`))
  reloadProblems.slice(0, 5).forEach((problem) => console.log(`       after reload: ${problem.slice(0, 300)}`))

  console.log(`run folder: ${work}`)

  process.exitCode = setupProblems.length || reloadProblems.length || results.some((result) => result.problems.length) || checks.some((result) => !result.ok) ? 1 : 0
}

run().then(() => process.exit(process.exitCode), async (error) => {
  console.error(error)

  if (launched) {
    await stopTree(launched).catch(() => {})
  }

  process.exit(1)
})
