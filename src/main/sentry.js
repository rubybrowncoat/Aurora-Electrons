import * as Sentry from '@sentry/electron/main'

import { version } from '../../package.json'

/* global __AE_POSITIONS_WRITE__ */
// The build that writes Save positions to the save (`bun run build:db-write`, scripts/build-variant.mjs) reports under its own release, so its reports never mix with the default's.
const VARIANT = typeof __AE_POSITIONS_WRITE__ !== 'undefined' && __AE_POSITIONS_WRITE__ === true ? '-db-write' : ''

// Production builds (`bun run build`) report to Sentry; `bun run dev`, web mode and the smoke test build in other modes and send nothing. This process sends for the whole app: its own errors, native crashes of every process and the renderer's errors (src/renderer/main.js, over the IPC src/preload/index.js sets up). Each carries the release, the version the About page shows, so a report says which version it came from; unpackaged runs report as the development environment. Reports wait on disk while offline.
if (import.meta.env.MODE === 'production') {
  Sentry.init({
    dsn: 'https://8e243eff808fce8ae2da2b27f6eb4ff5@o237971.ingest.us.sentry.io/4510024176893952',
    release: `aurora-electrons@${version}${VARIANT}`,
    // Without this, Sentry adds `sentry-trace` and `baggage` headers (the release, the environment and a trace id) to every request the app makes through Electron's `net`, the one to GitHub included (app-updates.js).
    tracePropagationTargets: [],
    // Reports say nothing of the request for the app's own releases.
    beforeBreadcrumb: (breadcrumb) => (breadcrumb.category === 'electron.net' && String(breadcrumb.data?.url).startsWith('https://api.github.com/') ? null : breadcrumb),
  })
}
