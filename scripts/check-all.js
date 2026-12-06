/*
  Runs the check scripts (scripts/check-*.js) and prints one line per script with its time and its last summary line, then the slowest, and exits 1 unless every selected script passed.

  bun scripts/check-all.js [--quick | --browser] [--only=name,name] [--jobs=N] [--scripts=N] [--limit-min=N] [--list]

  A script is a browser script when its source contains startPageServer( or chromium.launch(; the others are the non-browser tier. --quick runs the heads of every non-browser script (the quick tier); --browser runs the heads of every browser script; with neither flag every script runs, the non-browser ones with their faults and the browser ones as heads (or with --groups, for the scripts that declare groups), which is the full gate and runs on the owner's request only. --only=name,name selects scripts by name (without the check- prefix or .js) across both tiers, whatever the mode, so `--quick --only=page-trail,mining-flow` is the routine named run; a name that matches no script stops the run before anything starts. --list prints the selected scripts per tier and exits.

  Heads: the script gets --no-mutations when its source names that flag (a script that plants no fault takes no such flag, and one that does not know the flag stops on it) and CHECK_NO_MUTATIONS=1, so that a script that plants faults and does not name the flag fails at its first planting (scripts/lib/no-mutations.js, scripts/check-no-mutations.js).

  A script whose source contains BASE_URL reads a running web server (`bun run web`; BASE_URL says where when it is not http://127.0.0.1:9080); the run fetches it once before starting and stops with exit 1 when it does not answer. --jobs=N is the budget of workers for the whole run (default: CHECK_JOBS from the environment when it is a positive whole number, else the physical cores, half the logical processors, scripts/lib/check-pool.js); --scripts=N runs N scripts side by side (default 3 in the full gate and the browser tier, the whole budget in the quick tier, never more than the budget) and gives each an equal share of the budget through CHECK_JOBS, which its mutant pool reads, so the run never starts more workers than the budget. --limit-min=N (default 15) ends a script that runs longer, with everything it started, and reports it FAIL. Numbers take a positive whole number.

  A script reports its result as the protocol says: its summary is a line `<passed> of <total> ... checks passed` (or `<passed>/<total> ...`), which this run parses; a script that exits 0 without such a line is FAIL, one whose total is 0 is SKIP ("0 of 0 checks", not a pass: the run exits 1), and one that exits 0 with fewer passed than total is FAIL. A passing script whose output has lines starting with SKIP or UNSUPPORTED is shown with the number of those lines, and the last line counts the scripts that passed, failed and skipped, the checks passed across them, and the scripts with skipped cases. After the run, with --quick or --browser alone, a line `over budget:` names each script above the tier's per-script budget and the tier when its wall time is above its total (BUDGETS in scripts/lib/check-tiers.js); the budgets are advisory and never change the exit code. A script that cannot be started is FAIL. Exit 2 is a crash of this script.

  Left out: check-engines.js (the install hook that refuses a package manager other than bun). check-design-rules.js runs its --fixtures mode, which needs no save, and check-harvesters.js runs its three played-save reports (A, B, and the pair B to C1) from the pair list below, since its saves are given on its command line. check-save-switching.js and check-peeks.js run after the others, alone and with the whole budget (the cases of the first wait on watchers and timers within fixed limits, the second times its reads against a budget in wall time).
*/
const fs = require('fs')
const path = require('path')
const { jobs: poolJobs, inParallel, runChild } = require('./lib/check-pool')
const { SKIPPED, ALONE, SWEEP_EXCLUDED, GROUPS_SCRIPTS, FIRST, ARGS, PAIRS, BUDGETS, drivesBrowser, needsServer, RESULT_LINE, parseResult } = require('./lib/check-tiers')

const PROTOCOL_DOC = 'docs/TESTING.md'
const DEFAULT_BASE_URL = 'http://127.0.0.1:9080'
const sourceOf = (name) => fs.readFileSync(path.join(__dirname, name), 'utf8')
const supportsGroups = (name) => GROUPS_SCRIPTS.has(name)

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

  const scripts = available.filter((name) => (only ? only.has(name) : !(quick || browserMode) || (!SWEEP_EXCLUDED.has(name) && drivesBrowser(sourceOf(name)) === browserMode))).sort((a, b) => (FIRST.includes(a) ? FIRST.indexOf(a) : FIRST.length) - (FIRST.includes(b) ? FIRST.indexOf(b) : FIRST.length) || a.localeCompare(b))

  if (!scripts.length) {
    console.error('no check script selected')
    process.exit(1)
  }

  if (list) {
    const browserScripts = scripts.filter((name) => drivesBrowser(sourceOf(name)))
    const plain = scripts.filter((name) => !browserScripts.includes(name))

    console.log(`non-browser (${plain.length}):\n${plain.map((name) => `  ${name}`).join('\n')}`)
    console.log(`browser (${browserScripts.length}):\n${browserScripts.map((name) => `  ${name}`).join('\n')}`)
    process.exit(0)
  }

  const served = scripts.filter((name) => needsServer(sourceOf(name)))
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
    let passed = 0
    let total = 0

    try {
      const source = sourceOf(name)
      // The quick and browser tiers run heads only; so does the full gate for a script that drives Chromium, because a browser fault costs 10 to 50 s and the gate's displayed-binding credit is the grouped e2e pass (owner, 2026-11-01, D1 option B: the full gate keeps a grouped pass rather than one fault per binding).
      const heads = quick || browserMode || drivesBrowser(source)
      // A browser script that declares groups runs them in the full gate: the grouped pass is the gate's displayed-binding credit, one page open for every member of a group (owner, 2026-11-01, D1 option B).
      const groups = !quick && !browserMode && heads && supportsGroups(name)
      const args = [...(ARGS[name] || []), ...extra, ...(groups ? ['--groups'] : heads && source.includes('--no-mutations') ? ['--no-mutations'] : [])]
      const { code, stdout, stderr, timedOut } = await runChild(path.join(__dirname, name), args, { limit: limitMin * 60000, env: { CHECK_JOBS: cap, ...(heads && !groups ? { CHECK_NO_MUTATIONS: '1' } : {}), ...(name === 'check-glossary.js' && hasHelpCoverage && !quick ? { CHECK_SKIP_COVERAGE_MUTATIONS: '1' } : {}) } })
      lines = `${stdout}\n${stderr}`.trim().split(/\r?\n/).map((line) => line.trim()).filter(Boolean)
      const result = parseResult(lines)
      const resultLine = lines.filter((line) => RESULT_LINE.test(line)).pop()
      summary = resultLine || lines[lines.length - 1] || ''

      if (timedOut) {
        summary = `timed out after ${limitMin} min`
      } else if (code === 0 && !result) {
        summary = `no result line (the result-line protocol: ${PROTOCOL_DOC})`
      } else if (code === 0 && result.total === 0) {
        status = 'SKIP'
      } else if (code === 0 && result.passed < result.total) {
        summary = `exit 0 but ${result.passed} of ${result.total} passed`
      } else if (code === 0) {
        status = 'ok'
        skippedCases = lines.filter((line) => /^(SKIP|UNSUPPORTED)/.test(line)).length
        passed = result.passed
        total = result.total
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

    return { name, begun, ended, seconds, status, summary, skippedCases, passed, total }
  }

  // One result for a script: FAIL when any of its runs failed, else SKIP when any ran no check, else ok.
  const combine = (name, entries) => {
    const picked = entries.find((entry) => entry.status === 'FAIL') || entries.find((entry) => entry.status === 'SKIP') || entries[entries.length - 1]
    const seconds = (Math.max(...entries.map((entry) => entry.ended)) - Math.min(...entries.map((entry) => entry.begun))) / 1000

    return { name, seconds, status: picked.status, summary: picked.summary, skippedCases: entries.reduce((total, entry) => total + entry.skippedCases, 0), passed: entries.reduce((total, entry) => total + entry.passed, 0), total: entries.reduce((total, entry) => total + entry.total, 0) }
  }

  const pooledNames = scripts.filter((name) => !ALONE.has(name))
  const pooledTasks = pooledNames.flatMap((name) => (PAIRS[name] || [[]]).map((extra) => ({ name, extra })))
  const rawResults = await inParallel(pooledTasks, (task) => runOne(task, jobs), side)
  const byName = new Map(pooledNames.map((name) => [name, []]))

  rawResults.forEach((result, index) => byName.get(pooledTasks[index].name).push(result instanceof Error ? { name: pooledTasks[index].name, begun: started, ended: Date.now(), status: 'FAIL', summary: result.message, skippedCases: 0, passed: 0, total: 0 } : result))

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
  const checksPassed = results.reduce((total, result) => total + result.passed, 0)
  const checksTotal = results.reduce((total, result) => total + result.total, 0)
  const wall = (Date.now() - started) / 1000

  console.log(`\n${passed.length} passed, ${failed.length} failed, ${skipped.length} skipped of ${scripts.length} scripts; ${checksPassed} of ${checksTotal} checks passed; ${withSkips.length} scripts with skipped cases, in ${wall.toFixed(1)} s (${side} side by side, ${jobs} jobs each, budget ${budget}, ${process.release.name === 'node' && !process.versions.bun ? `node ${process.versions.node}` : `bun ${process.versions.bun}`})`)
  console.log('slowest:')
  results.sort((a, b) => b.seconds - a.seconds).slice(0, 10).forEach((result) => console.log(`  ${result.seconds.toFixed(1).padStart(7)} s  ${result.name}`))

  // Advisory: the budgets of the tier are printed when exceeded and never change the exit code.
  const tier = only ? null : quick ? 'quick' : browserMode ? 'browser' : null

  if (tier) {
    const scriptBudget = BUDGETS[`${tier}ScriptS`]
    const totalBudget = BUDGETS[`${tier}TotalS`]

    results.filter((result) => result.seconds > scriptBudget).forEach((result) => console.log(`over budget: ${result.name} took ${result.seconds.toFixed(1)} s, the ${tier} tier allows ${scriptBudget} s per script`))

    if (wall > totalBudget) {
      console.log(`over budget: the ${tier} tier took ${wall.toFixed(1)} s, it allows ${totalBudget} s`)
    }
  }

  process.exit(passed.length === scripts.length ? 0 : 1)
}

main().catch((error) => {
  console.error(error)
  process.exit(2)
})
