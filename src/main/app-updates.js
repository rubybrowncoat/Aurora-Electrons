// Only the primary app process checks at startup. Later automatic checks wait 24 hours from the last request. The request carries no save, race, system or user details; the headers are set here because Electron's own would name the operating system, its version and the system's language, and src/main/sentry.js keeps Sentry from adding its own.
import { RELEASES_API, compareVersions, isDismissed, isTag, keptReleases, lineToRead, newerRelease, packageFor, parseReleases, readKept } from '../renderer/utilities/app-updates'
import { saveUpdate } from './update-download'

const MINUTE_MS = 60 * 1000
const DAY_MS = 24 * 60 * MINUTE_MS
const TIMEOUT_MS = 10000
// Between two requests by hand.
const PAUSE_MS = 10000
// The answer was 0.3 MB for 70 releases when this was written.
const MAX_BYTES = 2 * 1024 * 1024

const REQUEST = {
  headers: {
    Accept: 'application/vnd.github+json',
    'Accept-Language': 'en',
    'User-Agent': 'Aurora-Electrons',
    'X-GitHub-Api-Version': '2022-11-28',
  },
  // No cookies, no cache file, and no other host than the one named.
  credentials: 'omit',
  cache: 'no-store',
  redirect: 'error',
}

// When GitHub takes requests again after refusing one for their number: as it says, a minute from now when it does not, and never more than a day away, so that a wrong answer cannot silence the app for good.
const retryTime = (headers, now) => {
  const wait = Number(headers.get('retry-after'))
  const reset = Number(headers.get('x-ratelimit-reset'))

  return Math.min(wait > 0 ? now + wait * 1000 : reset * 1000 > now ? reset * 1000 : now + MINUTE_MS, now + DAY_MS)
}

const isLimited = ({ status, headers }) => status === 429 || (status === 403 && (headers.get('x-ratelimit-remaining') === '0' || headers.has('retry-after')))

// The text of a body, or null once it is longer than an answer can be; the rest is then not read.
const bodyText = async (body) => {
  const chunks = []
  let bytes = 0

  for await (const chunk of body) {
    bytes += chunk.length

    if (bytes > MAX_BYTES) {
      return null
    }

    chunks.push(chunk)
  }

  return Buffer.concat(chunks).toString('utf8')
}

// The kept record, from what its file holds: `dayFrom` is when the 24 hours started (undefined before the first request, null when what the file says is no time), `asked` the latest request ({ at, byPlayer, result }), `answeredAt` and `releases` the latest answer, `dismissed` the dismissed tags, one per major version, and `retryAt` when GitHub takes requests again.
const readRecord = ({ dayFrom, asked, answeredAt, releases, dismissed, retryAt }) => ({
  dayFrom: dayFrom === undefined || Number.isFinite(dayFrom) ? dayFrom : null,
  asked: asked && Number.isFinite(asked.at) ? asked : null,
  answeredAt: Number.isFinite(answeredAt) ? answeredAt : null,
  releases: readKept(releases),
  dismissed: (Array.isArray(dismissed) ? dismissed : []).filter(isTag),
  retryAt: Number.isFinite(retryAt) ? retryAt : null,
})

const majorOf = (tag) => Number.parseInt(tag.replace(/^v/, ''), 10)

// The dismissed tags with `tag` among them: the latest one of each major version. The same list when it already covers the tag.
const withDismissed = (dismissed, tag) => {
  const other = dismissed.find((one) => majorOf(one) === majorOf(tag))

  return other && compareVersions(tag, other) <= 0 ? dismissed : [...dismissed.filter((one) => one !== other), tag]
}

// `fetch` is Electron's `net.fetch`. `store` reads and writes the kept record. `system` is `<platform>-<arch>`. `automatic` is false in a build that must not ask by itself, and `allowed` reads the player's switch. `changed(state)` is told of every request that ended, every dismissal, and every automatic request held back because its time could not be written.
export const createUpdateService = ({ fetch, fetchFile, downloads, version, store, system, automatic, allowed, changed = () => {}, progress = () => {}, now = Date.now, timeout = TIMEOUT_MS }) => {
  // What the file holds, once it has been read. The main process alone writes the file, so it is read once.
  let record = null
  // What changed while the file could not be read. Such a file is left as it is, and the changes last for the session or until it can be read.
  let session = {}
  // Whether the latest write failed.
  let unwritten = false
  let running = null
  let transfer = null
  let transferring = null
  let pending = null
  let controller = null

  const report = (change) => {
    transfer = { ...transfer, ...change }
    progress(transfer)
  }

  const load = () => {
    if (!record) {
      try {
        const kept = readRecord(store.read())

        record = { ...kept, ...session, dismissed: (session.dismissed || []).reduce(withDismissed, kept.dismissed) }
      } catch (error) {
        return { ...readRecord({}), ...session }
      }
    }

    return record
  }

  // Whether the change reached the file.
  const keep = (change) => {
    const next = { ...load(), ...change }

    if (!record) {
      session = { ...session, ...change }

      return false
    }

    record = next

    try {
      store.write(JSON.parse(JSON.stringify(record)))
      unwritten = false
    } catch (error) {
      unwritten = true
    }

    return !unwritten
  }

  // `fault` says why no automatic request can go: the record cannot be read ('read') or written ('write'), else null.
  const state = () => {
    const { asked, answeredAt, releases, dismissed } = load()

    return { asked, answeredAt, releases, dismissed, system, automatic, transfer, transferring, fault: !record ? 'read' : unwritten ? 'write' : null }
  }

  const read = async (signal) => {
    const response = await fetch(RELEASES_API, { ...REQUEST, signal })

    if (isLimited(response)) {
      return { ok: false, reason: 'limited', retryAt: retryTime(response.headers, now()) }
    } else if (response.status !== 200) {
      return { ok: false, reason: 'status', status: response.status }
    }

    const text = await bodyText(response.body)
    const releases = text === null ? null : parseReleases(text)

    return releases ? { ok: true, releases } : { ok: false, reason: 'malformed' }
  }

  // One request, whatever comes of it. A failure keeps the previous answer.
  const send = async () => {
    const controller = new AbortController()
    let timer = null
    const late = new Promise((resolve) => {
      timer = setTimeout(() => {
        resolve({ ok: false, reason: 'timeout' })
        controller.abort()
      }, timeout)
    })
    const { releases, ...result } = await Promise.race([read(controller.signal).catch(() => ({ ok: false, reason: 'unreachable' })), late])

    clearTimeout(timer)
    keep({ asked: { ...load().asked, result }, retryAt: result.retryAt ?? null, ...(result.ok ? { answeredAt: now(), releases: keptReleases(releases, system) } : {}) })
    changed(state())
  }

  // The time is written before the request goes, so one that fails, or that the app does not outlive, counts too. When it cannot be written and the player did not ask, nothing is sent and the record stays as it was.
  const ask = async (byPlayer) => {
    const at = now()
    const before = record

    if (keep({ dayFrom: at, asked: { at, byPlayer, result: null } }) || byPlayer) {
      running = send().finally(() => { running = null })
      await running
    } else {
      record = before
      changed(state())
    }
  }

  const permitted = () => {
    try {
      return allowed()
    } catch (error) {
      // Settings that cannot be read may hold a refusal.
      return false
    }
  }

  return {
    state,
    async check ({ startup = false } = {}) {
      if (!automatic || running || !permitted()) {
        return
      }

      const { dayFrom, retryAt } = load()
      const at = now()

      if (!record || (retryAt > at && retryAt <= at + DAY_MS)) {
        return
      }

      // Startup skips the daily wait, but not GitHub's backoff. For daily checks, a missing or future time starts the wait over rather than triggering a request.
      if (!startup && (dayFrom === null || dayFrom > at)) {
        keep({ dayFrom: at })
      } else if (startup || dayFrom === undefined || at - dayFrom >= DAY_MS) {
        await ask(false)
      }
    },
    // The request the player makes, which also starts the 24 hours over; one already on its way answers for it. `wait` is the time from which GitHub can be asked again when nothing was sent, else null.
    async checkNow () {
      if (running) {
        await running

        return { wait: null, state: state() }
      }

      const { asked, retryAt } = load()
      const at = now()
      const wait = [retryAt, asked && asked.at <= at ? asked.at + PAUSE_MS : null].find((time) => time > at && time <= at + DAY_MS) ?? null

      if (wait === null) {
        await ask(true)
      }

      return { wait, state: state() }
    },
    // A window can request only the tag on offer. The main process chooses the package and destination. Progress is separate so each percentage point need not carry the release notes.
    download (tag) {
      if (pending) return

      const { releases, dismissed } = load()
      const release = newerRelease({ releases, running: version, system, line: lineToRead(null) })

      if (!release || release.tag !== tag || isDismissed(release, dismissed)) return

      const asset = packageFor(release, system)

      if (!asset) return

      controller = new AbortController()
      const timer = setTimeout(() => controller.abort('timeout'), 30 * MINUTE_MS)

      transfer = { tag, asset, phase: 'downloading', received: 0 }
      transferring = release
      changed(state())
      pending = saveUpdate({ fetchFile, downloads, tag, asset, signal: controller.signal, report }).then((result) => {
        clearTimeout(timer)
        controller = null
        pending = null
        transferring = null
        transfer = { ...transfer, ...result }
        changed(state())
      })

      return pending
    },
    cancel (tag) {
      if (pending && transfer.tag === tag && transfer.phase === 'downloading') controller.abort('cancelled')
    },
    stop () {
      if (pending) {
        this.cancel(transfer.tag)

        return pending
      }
    },
    // A window without a current offer can dismiss just the last download result.
    dismissResult (digest) {
      if (!pending && transfer && transfer.asset.digest === digest) {
        transfer = null
        changed(state())
      }

      return state()
    },
    // Takes the tag of a kept release only.
    dismiss (tag) {
      const { dismissed, releases } = load()

      if (!pending && releases.some((release) => release.tag === tag)) {
        const next = withDismissed(dismissed, tag)

        if (next !== dismissed) {
          if (transfer?.tag === tag) transfer = null
          keep({ dismissed: next })
          changed(state())
        }
      }

      return state()
    },
  }
}
