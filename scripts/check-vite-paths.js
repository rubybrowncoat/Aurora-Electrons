// Exercise both package commands with cold optimizer caches. A direct sibling of the temp junction can accidentally give esbuild and Vite equivalent relative paths.
const fs = require('fs')
const net = require('net')
const os = require('os')
const path = require('path')
const { chromium } = require('playwright')
const assert = require('./lib/bounded-assert')
const { startChild } = require('./lib/check-pool')
const { fixturePath, FIXTURE } = require('./lib/fixtures')
const { safeRoot } = require('./lib/safe-root')
const { makeLink, removeTree, unlinkLink } = require('./lib/scratch-tree')

const ROOT = path.resolve(__dirname, '..')
const LIMIT = 90000
const port = () => new Promise((resolve, reject) => {
  const server = net.createServer().once('error', reject)

  server.listen(0, '127.0.0.1', () => {
    const { port } = server.address()

    server.close(() => resolve(String(port)))
  })
})

// Electron need not print a DevTools banner. Wait for the app's own renderer on the local debugging endpoint, not just for the port to open.
const rendererReady = async (endpoint, port, signal) => {
  while (!signal.aborted) {
    const response = await fetch(`${endpoint}/json/list`, { signal }).catch((error) => {
      if (error.code !== 'ECONNREFUSED' && error.code !== 'ConnectionRefused') throw error
    })

    if (response?.ok) {
      const targets = await response.json()

      if (targets.some(({ type, url }) => type === 'page' && url.startsWith(`http://localhost:${port}/`))) return endpoint
    }
    await new Promise((resolve) => setTimeout(resolve, 100))
  }
}

const stopGroup = (group) => {
  try {
    process.kill(-group, 'SIGKILL')
  } catch (error) {
    if (error.code !== 'ESRCH') throw error
  }
}

const readPage = async (layout, mode, database, profile) => {
  const dev = mode === 'dev'
  const [serverPort, debugPort] = await Promise.all([port(), dev ? port() : null])
  // A stale alias from a different checkout must not override either the plain root or the new junction.
  const env = { PORT: serverPort, AURORA_DB: database, AURORA_DB_SAVES: '', APPDATA: profile, LOCALAPPDATA: profile, XDG_CONFIG_HOME: profile, AE_NO_DEVTOOLS: '1', AE_VITE_PROCESS_GROUP: '1', AE_VITE_ROOT: path.join(profile, 'missing-checkout') }
  const flags = dev ? ['--remoteDebuggingPort', debugPort, '--', `--user-data-dir=${profile}`] : []
  const controller = new AbortController()
  let group
  let browser
  let ready
  const webReady = new Promise((resolve) => { ready = resolve })
  const child = startChild('run', ['--cwd', layout, mode, ...flags], {
    env,
    limit: LIMIT,
    onLine (line) {
      const match = /\[web\] Renderer ready at (http:\/\/127\.0\.0\.1:\d+)/.exec(line)
      const leader = /^\[vite\] Process group (\d+)$/.exec(line)

      if (match) ready(match[1])
      if (process.platform !== 'win32' && !group && leader) group = Number(leader[1])
    },
  })
  // On POSIX the pool kills the outer Bun process only. End its server group too, before awaiting the close of the inherited pipes.
  const stop = () => {
    if (group) stopGroup(group)
    child.kill()
  }
  const timer = process.platform !== 'win32' ? setTimeout(stop, LIMIT) : null
  const ended = child.done.then(({ stdout, stderr, code }) => { throw new Error(`server exited (${code}): ${stdout.slice(-400)} ${stderr.slice(-1600)}`) })

  process.once('exit', stop)

  try {
    const target = await Promise.race([ended, dev ? rendererReady(`http://127.0.0.1:${debugPort}`, env.PORT, controller.signal) : webReady])

    browser = dev ? await chromium.connectOverCDP(target) : await chromium.launch()
    const context = dev ? browser.contexts()[0] : await browser.newContext()
    const page = dev ? context.pages().find((page) => page.url().startsWith(`http://localhost:${env.PORT}/`)) : await context.newPage()

    if (!dev) await page.goto(target)
    await Promise.race([ended, page.waitForFunction((id) => window.$app?.$store.state.empires.games.some(({ GameID }) => GameID === id), FIXTURE.gameId, { timeout: 45000 })])
    const game = page.locator('.empire-list__game').filter({ hasText: FIXTURE.gameName }).first()

    await game.waitFor({ state: 'visible' })
    assert.equal(await page.evaluate(() => window.$app.$store.state.databasePath), database, 'the rendered game must come from the private copy')
  } finally {
    process.removeListener('exit', stop)
    clearTimeout(timer)
    controller.abort()
    stop()
    await child.done
    if (browser) await browser.close()
  }
}

const prepare = (layout) => {
  fs.mkdirSync(path.join(layout, 'scripts', 'lib'), { recursive: true })
  for (const file of ['package.json', 'electron.vite.config.mjs', 'scripts/run-vite.js', 'scripts/renderer-config.mjs', 'scripts/build-variant.mjs', 'scripts/icon-search.mjs', 'scripts/check-engines.js', 'scripts/lib/safe-root.js', 'scripts/web.js']) {
    fs.copyFileSync(path.join(ROOT, file), path.join(layout, file))
  }
  for (const name of ['src', 'scripts/web']) fs.cpSync(path.join(ROOT, name), path.join(layout, name), { recursive: true })
  makeLink(path.join(layout, 'node_modules'), fs.realpathSync(path.join(ROOT, 'node_modules')))
}

const main = async () => {
  if (!fs.existsSync(fixturePath())) {
    console.log(`SKIP missing fixture ${FIXTURE.file}`)
    console.log('0 of 0 checks passed')
    process.exitCode = 1
    return
  }

  const folder = fs.mkdtempSync(path.join(fs.realpathSync(os.tmpdir()), 'ae-vite-'))
  const database = path.join(folder, 'AuroraDB.db')
  let passed = 0

  try {
    fs.copyFileSync(fixturePath(), database)
    for (const name of ['Aurora C#', 'plain']) {
      const layout = path.join(folder, name, 'checkout')
      const profile = path.join(folder, name, 'profile')

      fs.mkdirSync(profile, { recursive: true })
      prepare(layout)
      const root = safeRoot(layout)

      try {
        for (const mode of ['web', 'dev']) {
          const proof = `${mode} (${name}): fixture game ${FIXTURE.gameId} visible`

          try {
            await readPage(layout, mode, database, profile)
            console.log(`PASS ${proof}`)
            passed++
          } catch (error) {
            console.error(`FAIL ${proof}: ${error.message}`)
          }
        }
      } finally {
        if (root !== layout) unlinkLink(root)
      }
    }
  } finally {
    removeTree(folder)
  }
  console.log(`${passed} of 4 checks passed`)
  if (passed !== 4) process.exitCode = 1
}

main().catch((error) => {
  console.error(error)
  process.exitCode = 1
})
