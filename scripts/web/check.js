/*
  Web mode with its own server (`bun run web:check`): starts `bun run web` on a free port, waits until the page answers over HTTP, runs a command against it with BASE_URL set, then ends the server and every process it started, whether the command passed or failed. Without a command it runs the web smoke test (scripts/web/smoke.js); with one it runs that instead, so `bun run web:check bun run check:browser` runs the browser tier against a server of its own, and `SMOKE_PAGES=/,/about bun run web:check` narrows the smoke test as usual. Exits with the command's status, or 1 when the server does not come up.

  Env: BASE_URL (a server that is already running: the command runs against it, and nothing is started or ended), PORT (the port to start on, default a free one; Vite moves to the next free port when it is taken), WEB_CHECK_READY_S (seconds to wait for the page to answer, default 180).
 */
const net = require('net')
const path = require('path')
const { spawn, spawnSync } = require('child_process')

const PROJECT_ROOT = path.resolve(__dirname, '..', '..')
const HOST = '127.0.0.1'
const READY_MS = (Number(process.env.WEB_CHECK_READY_S) || 180) * 1000
const PROBE_MS = 5000
const POLL_MS = 250
const STOP_MS = 10000
const READY_LINE = /\[web\] Renderer ready at (\S+)/

const freePort = () => new Promise((resolve, reject) => {
  const probe = net.createServer()

  probe.unref()
  probe.on('error', reject)
  probe.listen(0, HOST, () => {
    const { port } = probe.address()

    probe.close(() => resolve(port))
  })
})

const answers = async (url) => {
  try {
    const response = await fetch(url, { signal: AbortSignal.timeout(PROBE_MS) })

    return response.ok
  } catch (error) {
    return false
  }
}

// Ends `child` and every process it started. On Windows an ended process leaves its children running, so the tree goes through taskkill; elsewhere the server runs in a process group of its own (spawned detached), which is signalled whole.
const killTree = (child, signal = 'SIGTERM') => {
  try {
    if (process.platform === 'win32') {
      spawnSync('taskkill', ['/pid', String(child.pid), '/T', '/F'], { stdio: 'ignore', windowsHide: true })
    } else {
      process.kill(-child.pid, signal)
    }
  } catch (error) {
    // Gone already.
  }
}

const startServer = async () => {
  const port = Number(process.env.PORT) || await freePort()
  const child = spawn(process.execPath, [path.join(PROJECT_ROOT, 'scripts', 'run-vite.js'), 'scripts/web.js'], { cwd: PROJECT_ROOT, env: { ...process.env, PORT: String(port) }, stdio: ['ignore', 'pipe', 'pipe'], detached: process.platform !== 'win32', windowsHide: true })
  const exited = new Promise((resolve) => child.once('exit', (code, signal) => resolve({ code, signal })))
  let url = `http://${HOST}:${port}`
  let pending = ''

  child.stdout.on('data', (chunk) => {
    process.stdout.write(chunk)
    pending += chunk

    const lines = pending.split('\n')

    pending = lines.pop()
    lines.forEach((line) => {
      const ready = READY_LINE.exec(line)

      if (ready) url = ready[1].replace(/\/$/, '')
    })
  })
  child.stderr.on('data', (chunk) => process.stderr.write(chunk))

  let gone = null

  exited.then((result) => { gone = result })

  return { child, exited, url: () => url, gone: () => gone }
}

const stopServer = async (server) => {
  if (server.gone()) return

  killTree(server.child)

  const stopped = await Promise.race([server.exited.then(() => true), new Promise((resolve) => setTimeout(resolve, STOP_MS, false))])

  if (!stopped) {
    killTree(server.child, 'SIGKILL')
    await server.exited
  }
}

const waitReady = async (server) => {
  const started = Date.now()

  while (Date.now() - started < READY_MS) {
    if (server.gone()) {
      throw new Error(`the web server ended before it answered (exit ${server.gone().code ?? server.gone().signal})`)
    }

    if (await answers(server.url())) return server.url()

    await new Promise((resolve) => setTimeout(resolve, POLL_MS))
  }

  throw new Error(`the web server did not answer at ${server.url()} within ${READY_MS / 1000} s`)
}

const runCommand = (command, baseUrl) => new Promise((resolve) => {
  const [program, ...args] = command.length ? command : [process.execPath, path.join(__dirname, 'smoke.js')]
  const child = spawn(program, args, { cwd: PROJECT_ROOT, env: { ...process.env, BASE_URL: baseUrl }, stdio: 'inherit' })

  child.once('error', (error) => {
    console.error(`[web:check] ${program} could not start: ${error.message}`)
    resolve(1)
  })
  child.once('exit', (code, signal) => resolve(code ?? (signal ? 1 : 0)))
})

const main = async () => {
  const command = process.argv.slice(2)

  if (process.env.BASE_URL) {
    if (!(await answers(process.env.BASE_URL))) {
      console.error(`[web:check] BASE_URL ${process.env.BASE_URL} does not answer; unset it to start a server of its own`)

      return 1
    }

    return runCommand(command, process.env.BASE_URL)
  }

  const server = await startServer()
  const stop = () => stopServer(server).then(() => process.exit(130))

  process.once('SIGINT', stop)
  process.once('SIGTERM', stop)

  try {
    const url = await waitReady(server)

    console.log(`[web:check] ${url} answers; running ${command.length ? command.join(' ') : 'the web smoke test'}`)

    return await runCommand(command, url)
  } catch (error) {
    console.error(`[web:check] ${error.message}`)

    return 1
  } finally {
    await stopServer(server)
    console.log('[web:check] web server ended')
  }
}

main().then((code) => process.exit(code), (error) => {
  console.error(error)
  process.exit(1)
})
