/*
  Checks the structure of the check setup itself, so that later work cannot silently disrupt it: no script uses Node's `assert` directly, no check spawns a child outside the pool, the quick and browser tiers match what each script does, every script a registry names exists, the package entry points are the three known commands, and every check sets an exit status.

  bun scripts/check-conventions.js [--no-mutations]

  A static check: it reads sources and package.json, starts no browser and no child, and never touches a save. It plants no faults, so `--no-mutations` is accepted and ignored.
  - assert: no file under scripts/ requires or imports `assert`, `node:assert` or `assert/strict`, except scripts/lib/bounded-assert.js (use that);
  - children: a scripts/check-*.js that requires `child_process` is on the allowlist in this script, each with its reason; the rest use `runChild` or `startChild` of scripts/lib/check-pool.js;
  - tiers: a script classified browser by `drivesBrowser` of scripts/lib/check-tiers.js requires `./lib/page-server` or `playwright`, and a script that requires either is classified browser;
  - registries: every script named by SKIPPED, ALONE, SWEEP_EXCLUDED, GROUPS_SCRIPTS, FIRST, ARGS and PAIRS of scripts/lib/check-tiers.js exists in scripts/;
  - entry points: package.json `check`, `check:quick` and `check:browser` are exactly `bun scripts/check-all.js`, with `--quick` and `--browser`;
  - exit: every scripts/check-*.js sets `process.exit` or `process.exitCode`, so a failure cannot end as exit 0.

  Exit code 1 when a check fails.
*/
const fs = require('fs')
const path = require('path')
const assert = require('./lib/bounded-assert')
const tiers = require('./lib/check-tiers')

const SCRIPTS = __dirname
const ROOT = path.dirname(SCRIPTS)

// A check that spawns a child itself, each with the reason the pool cannot serve it.
const CHILD_ALLOWED = {
  'check-map-hierarchy.js': 'runs git',
  'check-scratch-tree.js': 'tests junction removal',
  'check-transpiler-cache.js': 'tests the child environment',
}

const BOUNDED_ASSERT = path.join(SCRIPTS, 'lib', 'bounded-assert.js')
const ASSERT_USE = /\b(?:require\s*\(\s*|from\s+|import\s*\(\s*|import\s+)['"](?:node:)?assert(?:\/strict)?['"]/
const CHILD_USE = /\b(?:require\s*\(\s*|from\s+|import\s*\(\s*|import\s+)['"](?:node:)?child_process['"]/
const BROWSER_USE = /\b(?:require\s*\(\s*|from\s+|import\s*\(\s*|import\s+)['"](?:\.\/lib\/page-server|playwright)['"]/
const EXIT_USE = /\bprocess\.(?:exit\s*\(|exitCode\s*=)/

const walk = (dir) => fs.readdirSync(dir, { withFileTypes: true }).flatMap((entry) => (entry.isDirectory() ? (entry.name === 'node_modules' ? [] : walk(path.join(dir, entry.name))) : [path.join(dir, entry.name)]))
const rel = (file) => path.relative(ROOT, file).split(path.sep).join('/')

const sources = walk(SCRIPTS).filter((file) => /\.m?js$/.test(file))
const checks = fs.readdirSync(SCRIPTS).filter((name) => /^check-.+\.js$/.test(name) && name !== 'check-all.js').sort()
const read = (file) => fs.readFileSync(file, 'utf8')
const entries = (registry) => (registry instanceof Set || Array.isArray(registry) ? [...registry] : Object.keys(registry))
const registries = { SKIPPED: tiers.SKIPPED, ALONE: tiers.ALONE, SWEEP_EXCLUDED: tiers.SWEEP_EXCLUDED, GROUPS_SCRIPTS: tiers.GROUPS_SCRIPTS, FIRST: tiers.FIRST, ARGS: tiers.ARGS, PAIRS: tiers.PAIRS }

let checked = 0
let failed = 0

const check = (name, run) => {
  checked++

  try {
    run()
    console.log(`ok   ${name}`)
  } catch (error) {
    failed++
    console.log(`FAIL ${name}: ${error.message}`)
  }
}

const none = (offenders, message) => assert.ok(offenders.length === 0, `${message}: ${offenders.join(', ')}`)

check('assert: only scripts/lib/bounded-assert.js uses Node assert', () => {
  assert.ok(sources.length > 100, `only ${sources.length} sources found under scripts/`)
  none(sources.filter((file) => file !== BOUNDED_ASSERT && ASSERT_USE.test(read(file))).map(rel), 'use scripts/lib/bounded-assert.js instead of assert in')
})

check('children: only allowlisted checks require child_process', () => {
  none(checks.filter((name) => CHILD_USE.test(read(path.join(SCRIPTS, name))) && !(name in CHILD_ALLOWED)).map((name) => `scripts/${name}`), 'start children with runChild or startChild of scripts/lib/check-pool.js, or add the script to CHILD_ALLOWED with a reason, in')
  none(Object.keys(CHILD_ALLOWED).filter((name) => !checks.includes(name) || !CHILD_USE.test(read(path.join(SCRIPTS, name)))), 'CHILD_ALLOWED names a script that is gone or no longer requires child_process')
})

check('tiers: browser classification matches page-server or playwright use', () => {
  const misfiled = []
  const inQuick = []

  for (const name of checks) {
    const source = read(path.join(SCRIPTS, name))
    const classified = tiers.drivesBrowser(source)
    const uses = BROWSER_USE.test(source)

    if (classified && !uses) {
      misfiled.push(`scripts/${name}`)
    } else if (uses && !classified) {
      inQuick.push(`scripts/${name}`)
    }
  }

  none(misfiled, 'classified browser without requiring ./lib/page-server or playwright (a fixture string or comment misfiled it)')
  none(inQuick, 'requires ./lib/page-server or playwright but is not classified browser (it would run a browser inside the quick tier)')
})

check('registries: every named script exists', () => {
  const missing = Object.entries(registries).flatMap(([registry, value]) => entries(value).filter((name) => !fs.existsSync(path.join(SCRIPTS, name))).map((name) => `${registry}: ${name}`))
  none(missing, 'scripts named by a registry of scripts/lib/check-tiers.js that do not exist')
})

check('entry points: package.json check commands', () => {
  const { scripts } = JSON.parse(read(path.join(ROOT, 'package.json')))
  assert.deepEqual({ check: scripts.check, 'check:quick': scripts['check:quick'], 'check:browser': scripts['check:browser'] }, { check: 'bun scripts/check-all.js', 'check:quick': 'bun scripts/check-all.js --quick', 'check:browser': 'bun scripts/check-all.js --browser' })
})

check('exit: every check sets an exit status', () => {
  none(checks.filter((name) => !EXIT_USE.test(read(path.join(SCRIPTS, name)))).map((name) => `scripts/${name}`), 'sets neither process.exit nor process.exitCode, so a failure could end as exit 0')
})

console.log(`\n${checked - failed} of ${checked} checks passed`)
process.exit(failed ? 1 : 0)
