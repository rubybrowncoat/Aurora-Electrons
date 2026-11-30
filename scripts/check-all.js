/*
  Runs the check scripts (scripts/check-*.js) and prints one line per script with its time and its last summary line, then the slowest, and exits 1 unless every selected script passed.

  bun scripts/check-all.js [--quick | --browser] [--only=name,name] [--jobs=N] [--scripts=N] [--limit-min=N] [--list]

  A script is a browser script when its source contains startPageServer( or chromium.launch(; the others are the non-browser tier. --quick runs the heads of every non-browser script (the quick tier); --browser runs the heads of every browser script; with neither flag every script runs, the non-browser ones with their faults and the browser ones as heads (or with --groups, for the scripts that declare groups), which is the full gate and runs on the owner's request only. --only=name,name selects scripts by name (without the check- prefix or .js) across both tiers, whatever the mode, so `--quick --only=page-trail,mining-flow` is the routine named run; a name that matches no script stops the run before anything starts. --list prints the selected scripts per tier and exits.

  Heads: the script gets --no-mutations when its source names that flag (a script that plants no fault takes no such flag, and one that does not know the flag stops on it) and CHECK_NO_MUTATIONS=1, so that a script that plants faults and does not name the flag fails at its first planting (scripts/lib/no-mutations.js, scripts/check-no-mutations.js).

  A script whose source contains BASE_URL reads a running web server (`bun run web`; BASE_URL says where when it is not http://127.0.0.1:9080); the run fetches it once before starting and stops with exit 1 when it does not answer. --jobs=N is the budget of workers for the whole run (default: CHECK_JOBS from the environment when it is a positive whole number, else the physical cores, half the logical processors, scripts/lib/check-pool.js); --scripts=N runs N scripts side by side (default 3 in the full gate and the browser tier, the whole budget in the quick tier, never more than the budget) and gives each an equal share of the budget through CHECK_JOBS, which its mutant pool reads, so the run never starts more workers than the budget. --limit-min=N (default 15) ends a script that runs longer, with everything it started, and reports it FAIL. Numbers take a positive whole number.

  A script is SKIP when it ran zero checks ("0 of 0 checks"), which is not a pass: the run exits 1. A passing script whose output has lines starting with SKIP or UNSUPPORTED is shown with the number of those lines, and the last line counts the scripts that passed, failed and skipped and those with skipped cases. A script that cannot be started is FAIL. Exit 2 is a crash of this script.

  Left out: check-engines.js (the install hook that refuses a package manager other than bun). check-design-rules.js runs its --fixtures mode, which needs no save, and check-harvesters.js runs its three played-save reports (A, B, and the pair B to C1) from the pair list below, since its saves are given on its command line. check-save-switching.js and check-peeks.js run after the others, alone and with the whole budget (the cases of the first wait on watchers and timers within fixed limits, the second times its reads against a budget in wall time).
*/
const fs = require('fs')
const path = require('path')
const { jobs: poolJobs, inParallel, runChild } = require('./lib/check-pool')

const SKIPPED = new Set(['check-engines.js'])
// Scripts whose cases wait on watchers and timers within fixed limits, or time their work against a budget in wall time, and the scripts that write and read the system clipboard: they run after the others, one at a time with the whole budget, because a machine saturated by the other scripts' mutants can starve those waits past their limits and stretch those timings several times over (check-peeks: 36 ms where it measures 4.6 ms alone), and two clipboard scripts side by side overwrite each other's copy between its write and its read-back.
const ALONE = new Set(['check-save-switching.js', 'check-peeks.js', 'check-naval-tree-copy.js', 'check-class-summary.js', 'check-designed-tech-map.js'])
// The suites that test the harness itself (scripts/lib) and cost more than the quick and browser tiers carry: they run in the full gate, where they localise a harness fault to one file, and by name with --only. A harness fault that matters fails the suites that use it. The cheap harness self-tests stay in the tiers.
const SWEEP_EXCLUDED = new Set(['check-suite-runner.js', 'check-browser-observe.js'])
// The scripts that run their declared groups in the full gate, and so read the flag in their own code.
const GROUPS_SCRIPTS = new Set(['check-elapsed-time-pages.js', 'check-log-diagnostics.js', 'check-refuel-legs.js', 'check-resource-ledger.js'])
const DEFAULT_BASE_URL = 'http://127.0.0.1:9080'
const sourceOf = (name) => fs.readFileSync(path.join(__dirname, name), 'utf8')
// Read from the source: a script that starts the page server or launches Chromium drives a browser, and one that names BASE_URL reads the running web server. The rule matches text, so a fixture string or a comment holding `startPageServer(` or `chromium.launch(` moves a script into the browser tier (the deleted selector self-test was the one such case): keep those strings out of non-browser scripts, and read `--list` after adding a script.
const drivesBrowser = (name) => /startPageServer\(|chromium\.launch\(/.test(sourceOf(name))
const needsServer = (name) => sourceOf(name).includes('BASE_URL')
const supportsGroups = (name) => GROUPS_SCRIPTS.has(name)
// The slowest scripts of each tier start first (docs/plans/backlog/evidence/AE-HEALTH-06/baseline-quick.log), so the longest one does not begin last and run on alone.
const FIRST = ['check-custom-pages.js', 'check-section-curation.js', 'check-cmc-longevity.js', 'check-hauling-naval.js', 'check-ground-formations.js', 'check-page-trail.js', 'check-settings-sections.js', 'check-sensor-sizing.js', 'check-icon-search.js', 'check-mine-bootstrap.js', 'check-harvesters.js', 'check-hierarchy-export.js', 'check-lagrange-buoys.js', 'check-tile-registry.js', 'check-orbit-two-saves.js', 'check-menu-position.js', 'check-mineral-supply.js', 'check-page-server.js', 'check-history-backup.js', 'check-map-find.js']
const ARGS = { 'check-design-rules.js': ['--fixtures'] }
// The scripts whose gate is several invocations of the same script, one per entry, each printed on its own line and each able to fail the gate: the two-save witness reads one ancestral pair per run and resolves its forced-update count from fixture calibration, and check-harvesters.js reads the played saves A and B and the pair B to C1, whose end tanks reproduce the rule exactly (docs/plans/backlog/evidence/AE-301-08.md § 5), each run about 0.5 s, then its --planted run (the drain of a harvester into its fleet, FU-154), the only one that plants faults. A-B carries the three original mutants; the other four orbit pairs are head-only even in the full gate. Quick mode is head-only for all five orbit pairs and for the planted harvester run.
const PAIRS = {
  'check-orbit-two-saves.js': [['--from=A', '--to=B'], ['--from=B', '--to=C1', '--no-mutations'], ['--from=A', '--to=C1', '--no-mutations'], ['--from=B', '--to=C2', '--no-mutations'], ['--from=A', '--to=C2', '--no-mutations']],
  'check-harvesters.js': [['A'], ['B'], ['C1', '--since', 'B'], ['--planted']],
}

const option = (name) => {
  const found = process.argv.find((argument) => argument.startsWith(`--${name}=`))

  return found ? found.slice(name.length + 3) : null
}

const count = (name, fallback) => {
  const text = option(name)
  const value = Number(text)

  if (text === null) {
    return fallback
  }

  if (!Number.isInteger(value) || value < 1) {
    throw new Error(`--${name} takes a positive whole number, not ${text}`)
  }

  return value
}

const main = async () => {
  const names = (option('only') || '').split(',').map((name) => name.trim()).filter(Boolean)
  const only = option('only') !== null ? new Set(names.map((name) => `check-${name}.js`)) : null
  const quick = process.argv.includes('--quick')
  const browserMode = process.argv.includes('--browser')
  const list = process.argv.includes('--list')
  const budget = count('jobs', poolJobs())
  const limitMin = count('limit-min', 15)
  const side = Math.min(count('scripts', quick ? budget : 3), budget)
  const jobs = String(Math.floor(budget / side))

  if (quick && browserMode) {
    console.error('--quick and --browser select different tiers; pass one of them, or neither for the full gate')
    process.exit(1)
  }

  const available = fs.readdirSync(__dirname).filter((name) => /^check-.+\.js$/.test(name) && name !== 'check-all.js' && !SKIPPED.has(name))
  const unknown = only ? [...only].filter((name) => !available.includes(name)) : []

  if (unknown.length) {
    console.error(`no check script matches: ${unknown.map((name) => name.slice(6, -3)).join(', ')}`)
    process.exit(1)
  }

  const scripts = available.filter((name) => (only ? only.has(name) : !(quick || browserMode) || (!SWEEP_EXCLUDED.has(name) && drivesBrowser(name) === browserMode))).sort((a, b) => (FIRST.includes(a) ? FIRST.indexOf(a) : FIRST.length) - (FIRST.includes(b) ? FIRST.indexOf(b) : FIRST.length) || a.localeCompare(b))

  if (!scripts.length) {
    console.error('no check script selected')
    process.exit(1)
  }

  if (list) {
    const browserScripts = scripts.filter(drivesBrowser)
    const plain = scripts.filter((name) => !browserScripts.includes(name))

    console.log(`non-browser (${plain.length}):\n${plain.map((name) => `  ${name}`).join('\n')}`)
    console.log(`browser (${browserScripts.length}):\n${browserScripts.map((name) => `  ${name}`).join('\n')}`)
    process.exit(0)
  }

  const served = scripts.filter(needsServer)
  const baseUrl = process.env.BASE_URL || DEFAULT_BASE_URL

  if (served.length) {
    try {
      await fetch(baseUrl, { signal: AbortSignal.timeout(5000) })
    } catch (error) {
      console.error(`the web server at ${baseUrl} does not answer (${error.message}); it is needed by: ${served.join(', ')}`)
      console.error('start it with `bun run web` (BASE_URL says where when it is not http://127.0.0.1:9080), then run again')
      process.exit(1)
    }
  }

  const hasHelpCoverage = scripts.includes('check-help-coverage.js')
  const started = Date.now()

  const runOne = async ({ name, extra = [] }, cap) => {
    const label = extra.length ? ` ${extra.join(' ')}` : ''
    const begun = Date.now()
    let status = 'FAIL'
    let summary = ''
    let lines = []
    let skippedCases = 0

    try {
      const source = sourceOf(name)
      // The quick and browser tiers run heads only; so does the full gate for a script that drives Chromium, because a browser fault costs 10 to 50 s and the gate's displayed-binding credit is the grouped e2e pass (owner, 2026-11-01, D1 option B: the full gate keeps a grouped pass rather than one fault per binding).
      const heads = quick || browserMode || drivesBrowser(name)
      // A browser script that declares groups runs them in the full gate: the grouped pass is the gate's displayed-binding credit, one page open for every member of a group (owner, 2026-11-01, D1 option B).
      const groups = !quick && !browserMode && heads && supportsGroups(name)
      const args = [...(ARGS[name] || []), ...extra, ...(groups ? ['--groups'] : heads && source.includes('--no-mutations') ? ['--no-mutations'] : [])]
      const { code, stdout, stderr, timedOut } = await runChild(path.join(__dirname, name), args, { limit: limitMin * 60000, env: { CHECK_JOBS: cap, ...(heads && !groups ? { CHECK_NO_MUTATIONS: '1' } : {}), ...(name === 'check-glossary.js' && hasHelpCoverage && !quick ? { CHECK_SKIP_COVERAGE_MUTATIONS: '1' } : {}) } })
      lines = `${stdout}\n${stderr}`.trim().split(/\r?\n/).map((line) => line.trim()).filter(Boolean)
      const empty = lines.find((line) => /\b0 of 0 checks\b/.test(line))
      summary = lines.filter((line) => /\bchecks?\b.*\b(passed|ok|failed)\b|\bpassed\b/i.test(line)).pop() || lines[lines.length - 1] || ''

      if (timedOut) {
        summary = `timed out after ${limitMin} min`
      } else if (code === 0 && empty) {
        status = 'SKIP'
        summary = empty
      } else if (code === 0) {
        status = 'ok'
        skippedCases = lines.filter((line) => /^(SKIP|UNSUPPORTED)/.test(line)).length
      }
    } catch (error) {
      summary = `could not run: ${error.message}`
    }

    const ended = Date.now()
    const seconds = (ended - begun) / 1000

    console.log(`${status === 'ok' ? 'ok  ' : status.padEnd(4)}  ${seconds.toFixed(1).padStart(7)} s  ${name}${label}  ${summary.slice(0, 140)}${skippedCases ? ` (${skippedCases} skipped)` : ''}`)

    if (status === 'FAIL' && lines.length) {
      console.log(lines.filter((line) => /^FAIL|^\s*FAIL|Error/.test(line)).slice(0, 10).map((line) => `        ${line.slice(0, 200)}`).join('\n'))
    }

    return { name, begun, ended, seconds, status, summary, skippedCases }
  }

  // One result for a script: FAIL when any of its runs failed, else SKIP when any ran no check, else ok.
  const combine = (name, entries) => {
    const picked = entries.find((entry) => entry.status === 'FAIL') || entries.find((entry) => entry.status === 'SKIP') || entries[entries.length - 1]
    const seconds = (Math.max(...entries.map((entry) => entry.ended)) - Math.min(...entries.map((entry) => entry.begun))) / 1000

    return { name, seconds, status: picked.status, summary: picked.summary, skippedCases: entries.reduce((total, entry) => total + entry.skippedCases, 0) }
  }

  const pooledNames = scripts.filter((name) => !ALONE.has(name))
  const pooledTasks = pooledNames.flatMap((name) => (PAIRS[name] || [[]]).map((extra) => ({ name, extra })))
  const rawResults = await inParallel(pooledTasks, (task) => runOne(task, jobs), side)
  const byName = new Map(pooledNames.map((name) => [name, []]))

  rawResults.forEach((result, index) => byName.get(pooledTasks[index].name).push(result instanceof Error ? { name: pooledTasks[index].name, begun: started, ended: Date.now(), status: 'FAIL', summary: result.message, skippedCases: 0 } : result))

  const results = pooledNames.map((name) => combine(name, byName.get(name)))

  for (const name of scripts.filter((name) => ALONE.has(name))) {
    const entries = []

    for (const extra of PAIRS[name] || [[]]) {
      entries.push(await runOne({ name, extra }, String(budget)))
    }

    results.push(combine(name, entries))
  }

  const failed = results.filter((result) => result.status === 'FAIL')
  const skipped = results.filter((result) => result.status === 'SKIP')
  const passed = results.filter((result) => result.status === 'ok')
  const withSkips = passed.filter((result) => result.skippedCases)

  console.log(`\n${passed.length} passed, ${failed.length} failed, ${skipped.length} skipped of ${scripts.length} scripts; ${withSkips.length} scripts with skipped cases, in ${((Date.now() - started) / 1000).toFixed(1)} s (${side} side by side, ${jobs} jobs each, budget ${budget}, ${process.release.name === 'node' && !process.versions.bun ? `node ${process.versions.node}` : `bun ${process.versions.bun}`})`)
  console.log('slowest:')
  results.sort((a, b) => b.seconds - a.seconds).slice(0, 10).forEach((result) => console.log(`  ${result.seconds.toFixed(1).padStart(7)} s  ${result.name}`))
  process.exit(passed.length === scripts.length ? 0 : 1)
}

main().catch((error) => {
  console.error(error)
  process.exit(2)
})
