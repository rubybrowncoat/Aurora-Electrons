/*
  Checks the notice of a newer release: what the app asks GitHub and when (src/main/app-updates.js), which release it offers for the system and the open save (src/renderer/utilities/app-updates.js, src/renderer/store/appUpdates.js), and that the release notes are drawn as text (src/renderer/components/navigation/UpdateNotice.vue). It also reads the options the app starts Sentry with (src/main/sentry.js), which would otherwise add headers of its own to the request. The headers as they leave a production build are not checked here: they were logged from one (the item's evidence).

  bun scripts/check-app-updates.js [--no-mutations]

  Every answer is planted: the service gets a stand-in for the request, the global `fetch` throws, and nothing reaches the network. Expected values are hand-worked: releases written here, a clock set by the case, a kept file as JSON text that a "restart" reads again. The line of a save comes from the app's own line check over a planted schema. It plants no faults.

  Prints `N of N checks passed`; a failed check sets exit code 1.
*/
const fs = require('fs')
const os = require('os')
const path = require('path')

const assert = require('./lib/bounded-assert')
const { loadUtilities } = require('./lib/utilities')
const { attrsOf, renderTree, treeOf } = require('./lib/vue-render')

const root = path.resolve(__dirname, '..')
const REPOSITORY = 'https://github.com/rubybrowncoat/Aurora-Electrons'
const HOUR = 60 * 60 * 1000
const START = Date.UTC(2027, 0, 10, 12)
const WINDOWS = 'win32-x64'
const MAC = 'darwin-arm64'
const LINUX = 'linux-x64'

const file = (name, state = 'uploaded') => ({ name, state })
const entry = (version, { files = ['exe', 'dmg', '-amd64.deb'], ...rest } = {}) => ({
  tag_name: `v${version}`,
  name: `v${version} - Release ${version}`,
  body: `Notes of ${version}`,
  draft: false,
  prerelease: false,
  published_at: '2027-01-04T18:00:00Z',
  html_url: `${REPOSITORY}/releases/tag/v${version}`,
  assets: files.map((end) => file(`aurora-electrons-${version}${end.startsWith('-') ? '' : '.'}${end}`)),
  ...rest,
})
const answer = (entries, { status = 200, headers = {} } = {}) => () => new Response(typeof entries === 'string' ? entries : JSON.stringify(entries), { status, headers })

const cases = []
const check = (name, run) => cases.push([name, run])

const main = async () => {
  globalThis.fetch = () => { throw new Error('the check must not use the network') }

  const PACKAGE = 'export const version = globalThis.__running'

  globalThis.__running = '3.3.9'

  const loaded = await loadUtilities(['main/app-updates', 'renderer/utilities/app-updates', 'renderer/utilities/capabilities', 'renderer/store/appUpdates'], { directory: path.join(root, 'src'), stubs: { electron: 'export const ipcRenderer = globalThis.__ipc', '../../../package.json': PACKAGE } })
  const { createUpdateService } = loaded['main/app-updates']
  const { compareVersions, isDismissed, keptReleases, lineToRead, newerRelease, noteLines, olderLineRelease, outcomeText, parseReleases, releaseUrl, versionOf } = loaded['renderer/utilities/app-updates']
  const { preflight } = loaded['renderer/utilities/capabilities']
  const store = loaded['renderer/store/appUpdates']

  const parsed = (entries) => parseReleases(JSON.stringify(entries))
  const offered = (entries, { running = '3.3.9', system = WINDOWS, line = 3 } = {}) => {
    const release = newerRelease({ releases: parsed(entries), running, system, line })

    return release && versionOf(release)
  }
  // The app's line check over a schema of [table, column] rows.
  const lineOf = async (rows) => lineToRead(await preflight({ query: () => Promise.resolve([rows.map(([tbl, name]) => ({ tbl, name }))]) }))

  // The service over a kept file (JSON text) and a clock, which a restart carries on.
  const world = ({ respond = answer([entry('3.3.12')]), automatic = true, system = WINDOWS, timeout = 5000, fetchFile, downloads, progress, create = createUpdateService } = {}) => {
    const self = { file: '{}', clock: START, allowed: true, respond, requests: [], writable: true, told: [] }
    const open = () => create({
      version: '3.3.9',
      fetchFile,
      downloads,
      progress,
      fetch: async (url, options) => {
        self.requests.push({ url, options })

        return self.respond(options)
      },
      store: {
        read: () => JSON.parse(self.file),
        write: (value) => {
          if (!self.writable) throw new Error('the disk is full')
          self.file = JSON.stringify(value)
        },
      },
      system,
      automatic,
      allowed: () => {
        if (self.allowed instanceof Error) throw self.allowed

        return self.allowed
      },
      changed: (state) => self.told.push(state),
      now: () => self.clock,
      timeout,
    })

    self.service = open()
    self.restart = () => { self.service = open() }
    self.known = () => self.service.state().releases.map(({ tag }) => tag)

    return self
  }

  // ---- which release ----

  check('versions compare by their numbers: 3.3.12 is newer than 3.3.9, 3.10.0 than 3.9.9, 10.0.0 than 9.9.9', () => {
    assert.ok(compareVersions('v3.3.12', 'v3.3.9') > 0)
    assert.ok(compareVersions('3.3.9', '3.3.12') < 0)
    assert.ok(compareVersions('3.10.0', '3.9.9') > 0)
    assert.ok(compareVersions('10.0.0', '9.9.9') > 0)
    assert.equal(compareVersions('v3.3.9', '3.3.9'), 0)
  })
  check('the newest release is offered whatever the order of the answer', () => assert.equal(offered([entry('3.3.10'), entry('3.3.12'), entry('3.3.11'), entry('3.3.9')]), '3.3.12'))
  check('the running release, an older one, and one that differs by its label alone are not offered', () => {
    assert.equal(offered([entry('3.3.9'), entry('3.3.8')]), null)
    assert.equal(offered([entry('3.3.9-compliant')]), null)
    assert.equal(offered([entry('3.3.1')], { running: '3.3.1-compliant' }), null)
    assert.equal(offered([entry('3.3.2')], { running: '3.3.1-compliant' }), '3.3.2')
  })
  check('drafts and pre-releases do not count', () => assert.equal(offered([entry('3.3.14', { draft: true }), entry('3.3.13', { prerelease: true }), entry('3.3.12')]), '3.3.12'))

  check('each system is offered the newest release that has its own file', () => {
    const releases = [entry('3.3.14', { files: ['exe'] }), entry('3.3.13', { files: ['dmg'] }), entry('3.3.12', { files: ['-amd64.deb'] })]

    assert.equal(offered(releases, { system: WINDOWS }), '3.3.14')
    assert.equal(offered(releases, { system: MAC }), '3.3.13')
    assert.equal(offered(releases, { system: LINUX }), '3.3.12')
  })
  check('a system without a file is offered nothing: Intel Macs, ARM Linux, 32-bit Windows', () => ['darwin-x64', 'linux-arm64', 'win32-ia32'].forEach((system) => assert.equal(offered([entry('3.3.12')], { system }), null, system)))
  check('a file of another architecture, or still being uploaded, is no file for the system', () => {
    assert.equal(offered([entry('3.3.12', { files: ['-arm64.exe'] })]), null)
    assert.equal(offered([entry('3.3.12', { files: ['-x64.dmg'] })], { system: MAC }), null)
    assert.equal(offered([entry('3.3.12', { files: ['-arm64.deb'] })], { system: LINUX }), null)
    assert.equal(offered([entry('3.3.12', { assets: [file('aurora-electrons-3.3.12.exe', 'starter')] })]), null)
  })

  check('a 3.x save is offered a 3.x release, not a 4.0 one', async () => {
    const line = await lineOf([['FCT_Game', 'GameID'], ['FCT_Game', 'LostColonies']])

    assert.equal(line, 3)
    assert.equal(offered([entry('4.0.0'), entry('3.4.0')], { line }), '3.4.0')
    assert.equal(offered([entry('4.0.0')], { line }), null)
  })
  check('without a line check the line the app reads is used', () => assert.equal(lineToRead(null), 3))
  check('a refused save is offered no newer release', async () => {
    for (const rows of [[['FCT_Game', 'GameID']], [['Other', 'ID']]]) {
      assert.equal(offered([entry('4.0.0'), entry('3.3.12')], { line: await lineOf(rows) }), null)
    }
  })
  check('a refused pre-3.0 save is pointed to the newest 2.7 release with a file for the system', () => {
    const releases = parsed([entry('3.3.12'), entry('2.8.0'), entry('2.7.14', { files: ['dmg'] }), entry('2.7.12', { files: ['exe'] }), entry('2.7.13', { files: ['exe'] })])

    assert.equal(olderLineRelease(releases, WINDOWS).tag, 'v2.7.13')
    assert.equal(olderLineRelease(releases, MAC).tag, 'v2.7.14')
  })
  check('the 2.7 pointer names the newest 2.7 release, marked as without a file, where none has one for the system', () => {
    const release = olderLineRelease(parsed([entry('2.7.12', { files: ['exe'] })]), LINUX)

    assert.equal(release.tag, 'v2.7.12')
    assert.equal(release.files.includes(LINUX), false)
  })
  check('the 2.7 pointer falls back to 2.7.11 without an answer', () => assert.equal(olderLineRelease([], WINDOWS).tag, 'v2.7.11'))
  check('what is kept of an answer still gives both offers', () => {
    const kept = keptReleases(parsed([entry('4.0.0'), entry('3.3.12'), entry('3.3.11'), entry('2.7.13'), entry('2.7.12'), entry('0.11.0')]), WINDOWS)

    assert.equal(newerRelease({ releases: kept, running: '3.3.9', system: WINDOWS, line: 3 }).tag, 'v3.3.12')
    assert.equal(olderLineRelease(kept, WINDOWS).tag, 'v2.7.13')
    assert.ok(!kept.some(({ tag }) => tag === 'v3.3.11'))
  })

  // ---- the request ----

  check('the app gives Electron one address, four headers and no cookies to send', async () => {
    const app = world()

    await app.service.check()
    assert.equal(app.requests.length, 1)

    const [{ url, options }] = app.requests

    assert.equal(url, 'https://api.github.com/repos/rubybrowncoat/Aurora-Electrons/releases?per_page=100')
    assert.deepEqual(Object.keys(options).sort(), ['cache', 'credentials', 'headers', 'redirect', 'signal'])
    assert.deepEqual(options.headers, { Accept: 'application/vnd.github+json', 'Accept-Language': 'en', 'User-Agent': 'Aurora-Electrons', 'X-GitHub-Api-Version': '2022-11-28' })
    assert.equal(options.credentials, 'omit')
    assert.equal(options.redirect, 'error')
    assert.deepEqual(app.known(), ['v3.3.12', 'v2.7.11'])
  })
  check('Sentry adds no trace headers to any request, and its reports leave this one out', async () => {
    const mode = process.env.MODE
    let options = null

    globalThis.__sentry = { init: (given) => { options = given } }
    process.env.MODE = 'production'

    try {
      await loadUtilities(['main/sentry'], { directory: path.join(root, 'src'), stubs: { '../../package.json': PACKAGE, '@sentry/electron/main': 'export const init = (options) => globalThis.__sentry.init(options)' }, sources: { 'main/sentry': fs.readFileSync(path.join(root, 'src/main/sentry.js'), 'utf8').replace("import * as Sentry from '@sentry/electron/main'", "import { init } from '@sentry/electron/main'\nconst Sentry = { init }") } })
    } finally {
      if (mode === undefined) delete process.env.MODE
      else process.env.MODE = mode
    }

    const crumb = (url, category = 'electron.net') => ({ category, data: { url } })
    const other = crumb('https://example.com/')

    assert.deepEqual(options.tracePropagationTargets, [])
    assert.equal(options.beforeBreadcrumb(crumb('https://api.github.com/repos/rubybrowncoat/Aurora-Electrons/releases?per_page=100')), null)
    assert.equal(options.beforeBreadcrumb(other), other)
    assert.deepEqual(options.beforeBreadcrumb({ category: 'console' }), { category: 'console' })
  })
  check('a fresh start picks up a newer release inside 24 hours and starts the daily wait over', async () => {
    const app = world()

    await app.service.check({ startup: true })
    app.clock += 23 * HOUR
    await app.service.check()
    assert.equal(app.requests.length, 1)

    app.respond = answer([entry('3.3.13')])
    app.restart()
    assert.equal((await windowOver(app)).notice().tag, 'v3.3.12', 'the kept notice is available before the startup request')
    await app.service.check({ startup: true })
    assert.equal(app.requests.length, 2)
    assert.equal((await windowOver(app)).notice().tag, 'v3.3.13', 'the startup request refreshes the notice')

    app.clock += 24 * HOUR - 1
    await app.service.check()
    assert.equal(app.requests.length, 2)
    app.clock += 1
    await app.service.check()
    assert.equal(app.requests.length, 3)
  })
  check('a failed check counts for the daily wait but does not stop the next startup check', async () => {
    const app = world({ respond: () => Promise.reject(new Error('net::ERR_INTERNET_DISCONNECTED')) })

    await app.service.check({ startup: true })
    app.clock += 23 * HOUR
    await app.service.check()
    assert.equal(app.requests.length, 1)

    app.restart()
    await app.service.check({ startup: true })
    assert.equal(app.requests.length, 2)
    assert.equal(app.service.state().asked.result.reason, 'unreachable')
  })
  check('an unfinished request from the previous process does not stop a startup check', async () => {
    const app = world()

    app.file = JSON.stringify({ dayFrom: START, asked: { at: START, byPlayer: false, result: null } })
    app.restart()
    await app.service.check({ startup: true })
    assert.equal(app.requests.length, 1)
    assert.equal((await windowOver(app)).notice().tag, 'v3.3.12')
  })
  check('startup respects a persisted GitHub backoff but can check at its boundary', async () => {
    const app = world({ respond: answer('{}', { status: 429, headers: { 'retry-after': '3600' } }) })

    await app.service.check({ startup: true })
    app.clock += HOUR - 1
    app.restart()
    await app.service.check({ startup: true })
    assert.equal(app.requests.length, 1)
    assert.equal(app.service.state().asked.result.retryAt, START + HOUR)

    app.clock += 1
    app.respond = answer([entry('3.3.12')])
    app.restart()
    await app.service.check({ startup: true })
    assert.equal(app.requests.length, 2)
    assert.equal((await windowOver(app)).notice().tag, 'v3.3.12')
  })
  check('a clock set back sends nothing early and does not silence the app for good', async () => {
    const app = world()

    await app.service.check()
    app.clock = START - 400 * 24 * HOUR
    app.restart()
    await app.service.check()
    app.clock += 23 * HOUR
    await app.service.check()
    assert.equal(app.requests.length, 1)
    app.clock += HOUR
    await app.service.check()
    assert.equal(app.requests.length, 2)
  })
  check('a kept time that is no time starts the 24 hours over', async () => {
    const app = world()

    app.file = '{"dayFrom":"yesterday"}'
    app.restart()
    await app.service.check()
    app.restart()
    await app.service.check()
    assert.equal(app.requests.length, 0)
    app.clock += 24 * HOUR
    await app.service.check()
    assert.equal(app.requests.length, 1)
  })
  check('a kept file that cannot be read is left as it is, sends nothing by itself, and is used again once it can be read', async () => {
    const app = world()

    await app.service.check()
    app.service.dismiss('v3.3.12')

    const sound = app.file

    app.file = '{"dayFrom":'
    app.restart()
    app.clock += 48 * HOUR
    await app.service.check({ startup: true })
    assert.equal(app.requests.length, 1)
    assert.equal(app.service.state().fault, 'read')
    app.respond = answer([entry('3.3.13'), entry('3.3.12')])
    await app.service.checkNow()
    assert.equal(app.requests.length, 2)
    assert.deepEqual(app.known(), ['v3.3.13', 'v2.7.11'], 'the answer lasts for the session')
    assert.equal(app.file, '{"dayFrom":')
    app.file = sound
    assert.equal(app.service.state().fault, null)
    assert.deepEqual(app.service.state().dismissed, ['v3.3.12'])
    assert.deepEqual(app.known(), ['v3.3.13', 'v2.7.11'])
  })
  check('the time is in the file before the request goes', async () => {
    const app = world()
    let written = null

    app.respond = () => {
      written = JSON.parse(app.file)

      return answer([])()
    }
    await app.service.check()
    assert.deepEqual([written.dayFrom, written.asked], [START, { at: START, byPlayer: false, result: null }])
  })
  check('dismissals made while the kept file cannot be read join those it holds, by major version', async () => {
    const app = world({ respond: answer([entry('5.0.1'), entry('4.0.2'), entry('3.3.12')]) })

    await app.service.check()
    app.service.dismiss('v3.3.12')
    app.service.dismiss('v5.0.1')

    const sound = app.file

    app.file = '{'
    app.restart()
    app.clock += HOUR
    app.respond = answer([entry('5.0.0'), entry('4.0.2'), entry('3.3.13')])
    await app.service.checkNow()
    ;['v5.0.0', 'v4.0.2', 'v3.3.13'].forEach((tag) => app.service.dismiss(tag))
    app.file = sound
    assert.deepEqual([...app.service.state().dismissed].sort(), ['v3.3.13', 'v4.0.2', 'v5.0.1'])
  })
  check('when the time cannot be written nothing is sent by itself, the record of the last request stays, and the window is told why', async () => {
    const fresh = world()

    fresh.writable = false
    await fresh.service.check({ startup: true })
    assert.equal(fresh.requests.length, 0)
    assert.deepEqual([fresh.service.state().asked, fresh.service.state().fault], [null, 'write'])

    const app = world()

    await app.service.check()

    const { asked } = app.service.state()

    assert.deepEqual(asked, { at: START, byPlayer: false, result: { ok: true } })
    app.told.length = 0
    app.writable = false
    app.clock += 24 * HOUR
    await app.service.check()
    assert.equal(app.requests.length, 1)
    assert.deepEqual(app.service.state().asked, asked)
    assert.deepEqual(app.told.map(({ fault }) => fault), ['write'])
    // The 24 hours did not start over: the request goes at the next try that can be written.
    app.writable = true
    app.clock += HOUR
    await app.service.check()
    assert.equal(app.requests.length, 2)
    assert.equal(app.service.state().fault, null)
  })
  check('a request by hand goes although its time cannot be written, and is told for the session', async () => {
    const app = world()

    app.writable = false

    const { state } = await app.service.checkNow()

    assert.equal(app.requests.length, 1)
    assert.deepEqual([state.asked, state.fault], [{ at: START, byPlayer: true, result: { ok: true } }, 'write'])
  })
  check('the switch: off, or unreadable, sends nothing by itself, and a request by hand still goes', async () => {
    const app = world()

    app.allowed = false
    await app.service.check({ startup: true })
    app.allowed = new Error('config.json is damaged')
    await app.service.check()
    assert.equal(app.requests.length, 0)
    assert.equal((await app.service.checkNow()).state.asked.result.ok, true)
    assert.equal(app.requests.length, 1)
    app.clock += 48 * HOUR
    app.allowed = false
    await app.service.check()
    assert.equal(app.requests.length, 1)
    app.allowed = true
    await app.service.check()
    assert.equal(app.requests.length, 2)
  })
  check('a development build sends nothing by itself', async () => {
    const app = world({ automatic: false })

    await app.service.check({ startup: true })
    assert.equal(app.requests.length, 0)
    assert.equal((await app.service.checkNow()).state.asked.result.ok, true)
  })
  check('a request by hand goes within the 24 hours and starts them over', async () => {
    const app = world()

    await app.service.check()
    app.clock += 20 * HOUR
    await app.service.checkNow()
    app.clock += 20 * HOUR
    await app.service.check()
    assert.equal(app.requests.length, 2)
  })
  check('two requests at the same time are one', async () => {
    const app = world()
    const results = await Promise.all([app.service.checkNow(), app.service.checkNow(), app.service.check({ startup: true })])

    assert.equal(app.requests.length, 1)
    assert.deepEqual(results.slice(0, 2).map(({ wait, state }) => [wait, state.asked.result.ok]), [[null, true], [null, true]])
  })
  check('two requests by hand are at least 10 seconds apart, and the second says from when', async () => {
    const app = world()

    await app.service.checkNow()
    app.clock += 9999
    assert.equal((await app.service.checkNow()).wait, START + 10000)
    assert.equal(app.requests.length, 1)
    app.clock += 1
    assert.equal((await app.service.checkNow()).wait, null)
    assert.equal(app.requests.length, 2)
  })
  check('a request by hand waits for the time GitHub gave, also after a restart, and no longer than a day', async () => {
    const app = world({ respond: answer('{}', { status: 429, headers: { 'retry-after': '3600' } }) })

    await app.service.checkNow()
    app.restart()
    app.clock += HOUR - 1
    assert.equal((await app.service.checkNow()).wait, START + HOUR)
    assert.equal(app.requests.length, 1)
    app.clock += 1
    app.respond = answer('{}', { status: 429, headers: { 'retry-after': '999999999' } })
    assert.equal((await app.service.checkNow()).wait, null)
    app.clock += 24 * HOUR
    assert.equal((await app.service.checkNow()).wait, null)
    assert.equal(app.requests.length, 3)
  })

  // ---- failures ----

  const RESET = Math.floor((START + HOUR) / 1000)
  const FAILURES = [
    ['offline', () => Promise.reject(new Error('net::ERR_INTERNET_DISCONNECTED')), { reason: 'unreachable' }],
    ['a timeout', () => new Promise(() => {}), { reason: 'timeout' }],
    ['a body that never ends', () => new Response(new ReadableStream({ start: (stream) => stream.enqueue(new TextEncoder().encode('[')) })), { reason: 'timeout' }],
    ['a rate limit with its reset time', answer('{}', { status: 403, headers: { 'x-ratelimit-remaining': '0', 'x-ratelimit-reset': String(RESET) } }), { reason: 'limited', retryAt: RESET * 1000 }],
    ['a rate limit with a wait', answer('{}', { status: 429, headers: { 'retry-after': '60' } }), { reason: 'limited', retryAt: START + 60000 }],
    ['a rate limit that names no time', answer('{}', { status: 429 }), { reason: 'limited', retryAt: START + 60000 }],
    ['a refusal that is no rate limit', answer('{}', { status: 403 }), { reason: 'status', status: 403 }],
    ['a server error', answer('oops', { status: 502 }), { reason: 'status', status: 502 }],
    ['text that is not JSON', answer('<html>captive portal</html>'), { reason: 'malformed' }],
    ['JSON that is no list', answer('{"message":"Not Found"}'), { reason: 'malformed' }],
    ['a list of something else', answer('[1, null, {"tag_name": 5}]'), { reason: 'malformed' }],
    ['a list of 101 releases', answer(Array.from({ length: 101 }, (_, index) => entry(`${index + 4}.0.0`))), { reason: 'malformed' }],
    ['an answer over 2 MB', answer([entry('3.3.13', { body: 'x'.repeat(2 * 1024 * 1024) })]), { reason: 'malformed' }],
  ]

  FAILURES.forEach(([name, respond, expected]) => check(`${name}: the notice says nothing of it, Settings is told, and the earlier answer stays`, async () => {
    const app = world({ timeout: 20 })

    await app.service.check()

    const { releases, answeredAt } = app.service.state()

    app.respond = respond
    app.clock = START - HOUR
    await app.service.checkNow()

    const page = await windowOver(app)

    // The clock stands where the expected retry times are counted from.
    assert.equal(page.notice().tag, 'v3.3.12')
    assert.deepEqual([page.state.releases, page.state.answeredAt], [releases, answeredAt])

    const automatic = world({ respond, timeout: 20 })

    await automatic.service.check()
    assert.deepEqual(automatic.service.state().asked, { at: START, byPlayer: false, result: { ok: false, ...expected } })
    assert.equal((await windowOver(automatic)).notice(), null)
    assert.ok(outcomeText(automatic.service.state().asked.result).length > 0)
  }))
  check('an answer of a hundred releases and almost 2 MB is read', async () => {
    const app = world({ respond: answer(Array.from({ length: 100 }, (_, index) => entry(`3.3.${index}`, { body: 'x'.repeat(20000) }))) })

    await app.service.checkNow()
    assert.equal(app.known()[0], 'v3.3.99')
  })
  check('a long answer is given up at 2 MB, not read to its end', async () => {
    // It ends at 8 MB, so that a missing limit fails this case instead of filling the memory.
    let sent = 0
    const app = world({ respond: () => new Response(new ReadableStream({ pull: (stream) => { sent += 65536; stream.enqueue(new Uint8Array(65536)); if (sent >= 8 * 1024 * 1024) stream.close() } })) })

    await app.service.checkNow()
    assert.equal(app.service.state().asked.result.reason, 'malformed')
    assert.ok(sent < 3 * 1024 * 1024, `${sent} bytes`)
  })
  check('a timed-out request is aborted', async () => {
    const app = world({ respond: () => new Promise(() => {}), timeout: 20 })

    await app.service.checkNow()
    assert.equal(app.requests[0].options.signal.aborted, true)
  })
  check('malformed entries are left out and the sound ones are kept', () => assert.deepEqual(parsed([null, 7, { tag_name: 'v3.3.13' }, entry('3.3.12'), entry('9', { tag_name: 'latest' }), entry('3.3.11', { assets: [null, {}, { name: 5, state: 'uploaded' }] })]).map(({ tag, files }) => [tag, files.length]), [['v3.3.12', 3], ['v3.3.11', 0]]))
  check('an answer without releases is an answer', async () => assert.equal((await world({ respond: answer([]) }).service.checkNow()).state.asked.result.ok, true))

  // ---- manual downloads to a private, empty directory. SHA-256 of the three ASCII bytes abc (FIPS 180 test vector). ----

  const digest = 'sha256:ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad'
  const tag = 'v3.3.12'
  const windowsFile = 'aurora-electrons-3.3.12.exe'
  const assets = [windowsFile, 'aurora-electrons-3.3.12.dmg', 'aurora-electrons-3.3.12-amd64.deb'].map((name) => ({ ...file(name), size: 3, digest, browser_download_url: 'https://other.invalid/file' }))
  const fixture = (name, run) => check(name, async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ae-update-'))
    const saved = () => fs.readdirSync(dir)
    const start = async ({ system = WINDOWS, files = assets, send = () => new Response('abc'), progress, downloads = () => dir, create } = {}) => {
      const requests = []
      const app = world({
        system,
        create,
        respond: answer([entry('3.3.12', { assets: files }), entry('4.0.0', { assets: [{ ...assets[0], name: 'aurora-electrons-4.0.0.exe' }] })]),
        downloads,
        progress,
        fetchFile: (url, options) => {
          requests.push({ url, options })

          return send(options)
        },
      })

      await app.service.check({ startup: true })
      app.restart()

      return { app, requests, service: app.service, result: () => app.service.state().transfer }
    }

    try {
      await run({ dir, saved, start })
    } finally {
      for (const name of saved()) fs.unlinkSync(path.join(dir, name))
      fs.rmdirSync(dir)
    }
  })

  for (const [system, name] of [[WINDOWS, windowsFile], [MAC, 'aurora-electrons-3.3.12.dmg'], [LINUX, 'aurora-electrons-3.3.12-amd64.deb']]) {
    fixture(`a manual download on ${system} uses the kept release and publishes only its verified package`, async ({ dir, saved, start }) => {
      const { service, requests, result } = await start({ system })

      assert.deepEqual(requests, [])
      await service.download(tag)
      assert.deepEqual(requests.map(({ url }) => url), [`${REPOSITORY}/releases/download/v3.3.12/${name}`])
      assert.equal(result().phase, 'saved')
      assert.deepEqual(saved(), [name])
      assert.equal(fs.readFileSync(path.join(dir, name), 'utf8'), 'abc')
    })
  }

  fixture('a renderer cannot supply a URL, another line, a dismissed tag or an asset', async ({ start, saved }) => {
    const { service, requests } = await start()

    for (const input of ['https://other.invalid', 'v4.0.0', 'v2.7.11', assets[0], { tag }, null]) await service.download(input)
    service.dismiss(tag)
    await service.download(tag)
    assert.deepEqual(requests, [])
    assert.deepEqual(saved(), [])
  })

  fixture('rejects ambiguous, unsafe, oversized and unverifiable packages, including in the kept record', async ({ start, saved }) => {
    const first = assets[0]

    for (const patch of [{ name: '../' + windowsFile }, { name: 'aurora-electrons-3.3.12-arm64.exe' }, { name: 'aurora-electrons-3.3.12-db-write.exe' }, { state: 'starter' }, { size: 0 }, { size: 3.1 }, { size: 536870913 }, { digest: undefined }, { digest: 'sha256:bad' }, { digest: digest.slice(7) }, null]) {
      const { app, service, requests } = await start({ files: patch ? [{ ...first, ...patch }] : [first, first] })

      await service.download(tag)
      assert.deepEqual(requests, [])
      const record = JSON.parse(app.file)

      record.releases = [{ tag, title: '', notes: '', files: [WINDOWS], packages: [{ ...first, name: '../' + windowsFile }] }]
      app.file = JSON.stringify(record)
      app.restart()
      await app.service.download(tag)
      assert.deepEqual(requests, [])
    }
    assert.deepEqual(saved(), [])
  })

  fixture('progress, duplicate starts, cancellation and quit leave no file and never publish partial bytes', async ({ start, saved }) => {
    for (const stop of [false, true]) {
      let cleanup
      const seen = []
      const { service, requests, result } = await start({
        send: () => new Response(new ReadableStream({
          start (stream) {
            stream.enqueue(Buffer.from('a'))
            stream.close()
          },
        })),
        progress: ({ received }) => {
          seen.push([received, saved().map((name) => path.extname(name))])
          service.download(tag)
          service.dismiss(tag)
          cleanup = stop ? service.stop() : service.cancel(tag)
        },
      })

      await service.download(tag)
      await cleanup
      assert.deepEqual(seen, [[1, ['.part']]])
      assert.equal(requests.length, 1)
      assert.equal(requests[0].options.signal.aborted, true)
      assert.equal(result().phase, 'cancelled')
      assert.equal(result().removed, true)
      assert.deepEqual(service.state().dismissed, [])
      assert.deepEqual(saved(), [])
    }
  })

  fixture('a file arriving in Downloads during the transfer is not replaced', async ({ start, saved, dir }) => {
    const target = path.join(dir, windowsFile)
    const { service, result } = await start({
      progress: ({ received, phase }) => {
        if (received === 3 && phase === 'downloading') fs.writeFileSync(target, 'original', { flag: 'wx' })
      },
    })

    await service.download(tag)
    assert.equal(result().reason, 'exists')
    assert.deepEqual(saved(), [windowsFile])
    assert.equal(fs.readFileSync(target, 'utf8'), 'original')
  })

  for (const [label, body, reason] of [['short', 'ab', 'size'], ['long', 'abcd', 'size'], ['wrong SHA-256', 'abd', 'digest']]) {
    fixture(`${label} body is deleted instead of published`, async ({ start, saved }) => {
      const { service, result } = await start({ send: () => new Response(body, { headers: { 'Content-Length': '3' } }) })

      await service.download(tag)
      assert.deepEqual([result().phase, result().reason, result().removed], ['failed', reason, true])
      assert.deepEqual(saved(), [])
    })
  }

  fixture('verification catches damaged bytes in the temporary file even when the response was correct', async ({ start, saved, dir }) => {
    const { service, result } = await start({
      progress: ({ phase }) => {
        if (phase === 'downloading') fs.writeFileSync(path.join(dir, saved()[0]), 'xyz')
      },
    })

    await service.download(tag)
    assert.deepEqual([result().phase, result().reason, result().removed], ['failed', 'digest', true])
    assert.deepEqual(saved(), [])
  })

  fixture('follows one GitHub release redirect without credentials and hashes across chunks', async ({ start, dir }) => {
    const location = 'https://release-assets.githubusercontent.com/asset?signature=fixture'
    let count = 0
    const { requests, service } = await start({
      send: () => count++ ? new Response(new ReadableStream({
        start (stream) {
          stream.enqueue(Buffer.from('a'))
          stream.enqueue(Buffer.from('bc'))
          stream.close()
        },
      })) : new Response(null, { status: 302, headers: { location } }),
    })

    await service.download(tag)
    assert.deepEqual(requests.map(({ options }) => [options.redirect, options.credentials]), [['manual', 'omit'], ['manual', 'omit']])
    assert.equal(requests[1].url, location)
    assert.equal(fs.readFileSync(path.join(dir, windowsFile), 'utf8'), 'abc')
  })

  fixture('rejects further redirects, other hosts, HTTP, error pages and broken connections', async ({ start, saved }) => {
    for (const [location, count] of [['https://release-assets.githubusercontent.com/again', 2], ['https://release-assets.githubusercontent.com.other.invalid/', 1], ['http://release-assets.githubusercontent.com/', 1], ['error', 1], [null, 1]]) {
      const { service, result, requests } = await start({
        send: () => {
          if (!location) throw new Error('offline')

          return new Response('abc', { status: location === 'error' ? 404 : 302, headers: { location } })
        },
      })

      await service.download(tag)
      assert.equal(requests.length, count)
      assert.deepEqual([result().phase, result().reason, result().removed], ['failed', 'network', true])
      assert.deepEqual(saved(), [])
    }
  })

  fixture('a missing Downloads directory reports a disk failure without claiming a deletion', async ({ start, saved, dir }) => {
    const { service, requests, result } = await start({ downloads: () => path.join(dir, 'absent') })

    await service.download(tag)
    assert.deepEqual(requests, [])
    assert.deepEqual([result().phase, result().reason, result().removed], ['failed', 'disk', undefined])
    assert.deepEqual(saved(), [])
  })

  const delivery = (service, line = 3) => {
    const state = { ...service.state(), line }
    const notice = store.getters.notice(state, { newer: store.getters.newer(state) })

    return store.getters.delivery(state, { notice })
  }

  fixture('a new offer during a failed transfer keeps the undeleted file visible even without a compatible save', async ({ start, saved }) => {
    const denied = await loadUtilities(['main/app-updates'], { directory: path.join(root, 'src'), stubs: { 'fs/promises': "export { open, link } from 'node:fs/promises'; export const unlink = async () => { throw new Error('in use') }" } })
    const next = { ...assets[0], name: 'aurora-electrons-3.3.13.exe' }
    let during
    const { app, service } = await start({
      create: denied['main/app-updates'].createUpdateService,
      async send () {
        app.clock += HOUR
        app.respond = answer([entry('3.3.13', { assets: [next] })])
        await service.checkNow()
        during = delivery(service, null)

        return new Response('bad')
      },
    })

    await service.download(tag)
    assert.equal(during.asset.name, windowsFile)
    assert.equal(during.transfer.phase, 'downloading')
    const { asset, transfer, previous } = delivery(service)

    assert.deepEqual([asset.name, transfer], [next.name, null])
    assert.deepEqual([previous.asset.name, previous.reason, previous.removed], [windowsFile, 'digest', undefined])
    assert.deepEqual(saved(), [previous.leftover])
    assert.deepEqual(delivery(service, null), { asset: null, transfer: null, previous })
    service.dismissResult(previous.asset.digest)
    assert.equal(delivery(service, null).previous, null)
    assert.equal(delivery(service).asset.name, next.name)
  })

  fixture('a replacement under the same tag is not marked saved and can be requested separately', async ({ start }) => {
    const { app, service, requests } = await start()

    await service.download(tag)
    assert.equal(delivery(service).transfer.phase, 'saved')
    for (const patch of [{ size: 4 }, { digest: `sha256:${'0'.repeat(64)}` }]) {
      app.clock += HOUR
      app.respond = answer([entry('3.3.12', { assets: [{ ...assets[0], ...patch }] })])
      await service.checkNow()
      const { asset, transfer, previous } = delivery(service)

      assert.deepEqual(asset, { name: windowsFile, size: 3, digest, ...patch })
      assert.equal(transfer, null)
      assert.deepEqual(previous.asset, { name: windowsFile, size: 3, digest })
      assert.equal(previous.phase, 'saved')
    }
    await service.download(tag)
    assert.equal(requests.length, 2)
    assert.equal(delivery(service).transfer.reason, 'digest')
  })

  // ---- dismissal, through the store the window uses ----

  const windowOver = async (app) => {
    const state = store.state()
    const commit = (name, payload) => store.mutations[name](state, payload)
    const handlers = { 'app-updates:state': () => app.service.state(), 'app-updates:check': () => app.service.checkNow(), 'app-updates:dismiss': (tag) => app.service.dismiss(tag) }

    // Values cross the process boundary as copies.
    Object.assign(globalThis.__ipc, { on: () => {}, invoke: async (channel, ...args) => structuredClone(await handlers[channel](...args)) })
    await store.actions.start({ commit })
    commit('line', 3)

    const newer = () => store.getters.newer(state)

    return { state, act: (name, payload) => store.actions[name]({ commit }, payload), newer, notice: () => store.getters.notice(state, { newer: newer() }) }
  }

  check('a dismissed version does not come back: not after another answer, a restart or a request by hand', async () => {
    const app = world()

    await app.service.check()

    const first = await windowOver(app)

    assert.equal(first.notice().tag, 'v3.3.12')
    await first.act('dismiss', 'v3.3.12')
    assert.equal(first.notice(), null)
    assert.equal(first.newer().tag, 'v3.3.12', 'About and Settings still know it')

    app.restart()
    app.clock += 24 * HOUR
    await app.service.check()

    const second = await windowOver(app)

    assert.equal(second.notice(), null)
    await second.act('check')
    assert.equal(second.notice(), null)
  })
  check('a version after the dismissed one is announced, and one before it is not', async () => {
    const app = world()

    await app.service.check()
    app.service.dismiss('v3.3.12')

    for (const [version, tag] of [['3.3.13', 'v3.3.13'], ['3.3.11', undefined]]) {
      app.respond = answer([entry(version)])
      app.clock += HOUR
      await app.service.checkNow()
      assert.equal((await windowOver(app)).notice()?.tag, tag)
    }
  })
  check('dismissing an older version does not bring a later dismissed one back', async () => {
    const app = world()

    await app.service.check()
    app.service.dismiss('v3.3.12')
    app.respond = answer([entry('3.3.10')])
    app.clock += HOUR
    await app.service.checkNow()
    app.service.dismiss('v3.3.10')
    assert.deepEqual(app.service.state().dismissed, ['v3.3.12'])
  })
  check('a dismissal holds within its major version alone, and each major version keeps its own', async () => {
    const app = world({ respond: answer([entry('4.0.2'), entry('3.3.12')]) })

    await app.service.check()
    app.service.dismiss('v4.0.2')
    assert.equal((await windowOver(app)).notice().tag, 'v3.3.12')
    app.service.dismiss('v3.3.12')
    assert.equal((await windowOver(app)).notice(), null)
    assert.equal(isDismissed({ tag: 'v4.0.1' }, app.service.state().dismissed), true)
    assert.equal(isDismissed({ tag: 'v5.0.0' }, app.service.state().dismissed), false)
  })
  check('only the tag of a kept release can be dismissed', async () => {
    const app = world()

    await app.service.check()

    const before = app.file

    ;[{}, 'x', null, undefined, ['v3.3.12'], 'v999999.0.0', '3.3.12'].forEach((tag) => app.service.dismiss(tag))
    assert.equal(app.file, before)
    assert.equal((await windowOver(app)).notice().tag, 'v3.3.12')
  })
  check('unsound kept values are dropped on load: dismissals, dates and releases', async () => {
    const app = world()

    await app.service.check()

    const kept = JSON.parse(app.file)
    const [release] = kept.releases

    app.file = JSON.stringify({ ...kept, dismissed: [{}, 'x', 5, 'v3.3.10'], releases: [{ ...release, publishedAt: `2027-01-04 (${'x'.repeat(100000)})` }, { tag: 'x' }, null] })
    app.restart()

    const state = app.service.state()

    assert.deepEqual(state.dismissed, ['v3.3.10'])
    assert.deepEqual(state.releases.map(({ tag, publishedAt }) => [tag, publishedAt]), [['v3.3.12', null]])
    app.file = JSON.stringify({ ...kept, dismissed: 'v3.3.12', releases: {} })
    app.restart()
    assert.deepEqual([app.service.state().dismissed, app.service.state().releases], [[], []])
  })
  check('a date that is not as GitHub writes one is left out', () => assert.deepEqual(['2027-01-04T18:00:00Z', `2027-01-04 (${'x'.repeat(1000)})`, '2027-99-99T00:00:00Z', 5, null].map((time) => parsed([entry('3.3.12', { published_at: time })])[0].publishedAt), ['2027-01-04T18:00:00Z', null, null, null, null]))
  check('the window knows the latest request, its outcome, and from when a refused one can be repeated', async () => {
    const app = world({ respond: answer('{}', { status: 500 }) })
    const page = await windowOver(app)

    await page.act('check')
    assert.deepEqual([page.state.checking, page.state.wait, page.state.asked], [false, null, { at: START, byPlayer: true, result: { ok: false, reason: 'status', status: 500 } }])
    await page.act('check')
    assert.deepEqual([page.state.wait, page.state.asked.result.status], [START + 10000, 500])
    app.clock += 10000
    app.respond = answer([entry('3.3.12')])
    await page.act('check')
    assert.deepEqual([page.state.wait, page.state.asked.result, page.newer().tag], [null, { ok: true }, 'v3.3.12'])
  })

  // ---- hostile text and addresses ----

  const HOSTILE = ['<img src=x onerror=alert(1)>', '<script>alert(1)</script>', '[Download here](https://evil.example/app.exe)', '![pixel](https://evil.example/pixel.png)', '[x](javascript:alert(1))', '**<b>bold</b>**', 'safe\u202Eexe.txt\u0007'].join('\r\n')
  const textOf = (lines) => lines.map(({ runs }) => runs.map(({ text }) => text).join(''))

  check('markup in the notes stays text, and links lose their address', () => assert.deepEqual(textOf(noteLines(parsed([entry('3.3.12', { body: HOSTILE })])[0].notes)), ['<img src=x onerror=alert(1)>', '<script>alert(1)</script>', 'Download here', 'pixel', 'x)', '<b>bold</b>', 'safeexe.txt']))
  check('headings, items, bold and code are told apart', () => assert.deepEqual(noteLines('**Ships**\n- one **two** `three`\n\n# Four\nfive'), [
    { kind: 'heading', runs: [{ kind: 'text', text: 'Ships' }] },
    { kind: 'item', runs: [{ kind: 'text', text: 'one ' }, { kind: 'strong', text: 'two' }, { kind: 'text', text: ' ' }, { kind: 'code', text: 'three' }] },
    { kind: 'heading', runs: [{ kind: 'text', text: 'Four' }] },
    { kind: 'text', runs: [{ kind: 'text', text: 'five' }] },
  ]))
  check('notes of any length are cut, and a million brackets do not hold the app up', () => {
    const [{ notes }] = parsed([entry('3.3.12', { body: '['.repeat(1000000) })])
    const started = performance.now()

    assert.ok(notes.length <= 20000)
    noteLines(notes)
    assert.ok(performance.now() - started < 2000)
  })
  check('the page opened is always one of the repository, whatever the answer says', () => {
    const [release] = parsed([entry('3.3.12', { html_url: 'https://evil.example/', body: 'x' })])

    assert.equal(releaseUrl(release.tag), `${REPOSITORY}/releases/tag/v3.3.12`)
    assert.ok(!JSON.stringify(release).includes('evil.example'))
    ;['../../../evil', 'v3.3.12/../../../../evil', 'v3.3.12?x', 'https://evil.example/', 'javascript:alert(1)', ''].forEach((tag) => {
      assert.equal(releaseUrl(tag), `${REPOSITORY}/releases`, tag)
      assert.deepEqual(parsed([entry('3.3.12', { tag_name: tag })]), [], tag)
    })
  })
  check('the notice draws the notes as text nodes and opens only the release page', () => {
    const [notice] = parsed([entry('3.3.12', { name: 'v3.3.12 - <i>Title</i>', body: HOSTILE })])
    const source = fs.readFileSync(path.join(root, 'src/renderer/components/navigation/UpdateNotice.vue'), 'utf8')
    const { tree, texts, errors } = renderTree(source, { notice, version: '3.3.12', published: '', lines: noteLines(notice.notes), url: releaseUrl(notice.tag), summary: '', previous: null, asset: null, busy: false, status: '', open: true, dismissNotice: () => {} })
    const nodes = treeOf(tree)
    const links = nodes.filter((node) => attrsOf(node).href !== undefined)

    assert.deepEqual(errors, [])
    assert.ok(texts.includes('<img src=x onerror=alert(1)>'))
    assert.ok(texts.includes('<i>Title</i>'))
    assert.deepEqual(nodes.filter((node) => node.data.domProps).length, 0)
    assert.deepEqual(nodes.filter((node) => ['img', 'script', 'a', 'i', 'b'].includes(node.tag)), [])
    assert.deepEqual(links.map((node) => [node.tag, attrsOf(node).href]), [['external-link', `${REPOSITORY}/releases/tag/v3.3.12`]])
  })

  // ---- web mode ----

  check('web mode knows no release and sends no request', async () => {
    const shim = (await loadUtilities(['../scripts/web/shims/electron'], { directory: path.join(root, 'src') }))['../scripts/web/shims/electron']
    const state = await shim.ipcRenderer.invoke('app-updates:state')
    const { state: after } = await shim.ipcRenderer.invoke('app-updates:check')

    assert.deepEqual([state.automatic, state.releases, after.asked], [false, [], null])
  })

  let passed = 0

  for (const [name, run] of cases) {
    try {
      await run()
      passed++
      console.log(`PASS  ${name}`)
    } catch (error) {
      console.log(`FAIL  ${name}\n         ${error.message}`)
    }
  }

  console.log(`\n${passed} of ${cases.length} checks passed`)
  process.exit(passed === cases.length ? 0 : 1)
}

globalThis.__ipc = {}

main().catch((error) => {
  console.error(error)
  process.exit(1)
})
