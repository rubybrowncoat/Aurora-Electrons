const SKIPPED = new Set(['check-engines.js'])
// Scripts whose cases wait on watchers and timers within fixed limits, or time their work against a budget in wall time, and the scripts that write and read the system clipboard: they run after the others, one at a time with the whole budget, because a machine saturated by the other scripts' mutants can starve those waits past their limits and stretch those timings several times over (check-peeks: 36 ms where it measures 4.6 ms alone), and two clipboard scripts side by side overwrite each other's copy between its write and its read-back.
const ALONE = new Set(['check-save-switching.js', 'check-peeks.js', 'check-naval-tree-copy.js', 'check-class-summary.js', 'check-designed-tech-map.js'])
// The suites that test the harness itself (scripts/lib) and cost more than the quick and browser tiers carry: they run in the full gate, where they localise a harness fault to one file, and by name with --only. A harness fault that matters fails the suites that use it. The cheap harness self-tests stay in the tiers.
const SWEEP_EXCLUDED = new Set(['check-suite-runner.js', 'check-browser-observe.js'])
// The scripts that run their declared groups in the full gate, and so read the flag in their own code.
const GROUPS_SCRIPTS = new Set(['check-elapsed-time-pages.js', 'check-log-diagnostics.js', 'check-refuel-legs.js', 'check-resource-ledger.js'])
// The slowest scripts of each tier start first (docs/plans/backlog/evidence/AE-HEALTH-06/baseline-quick.log), so the longest one does not begin last and run on alone.
const FIRST = ['check-custom-pages.js', 'check-section-curation.js', 'check-cmc-longevity.js', 'check-hauling-naval.js', 'check-ground-formations.js', 'check-page-trail.js', 'check-settings-sections.js', 'check-sensor-sizing.js', 'check-icon-search.js', 'check-mine-bootstrap.js', 'check-harvesters.js', 'check-hierarchy-export.js', 'check-lagrange-buoys.js', 'check-tile-registry.js', 'check-orbit-two-saves.js', 'check-menu-position.js', 'check-mineral-supply.js', 'check-page-server.js', 'check-history-backup.js', 'check-map-find.js']
const ARGS = { 'check-design-rules.js': ['--fixtures'] }
// The scripts whose gate is several invocations of the same script, one per entry, each printed on its own line and each able to fail the gate: the two-save witness reads one ancestral pair per run and resolves its forced-update count from fixture calibration, and check-harvesters.js reads the played saves A and B and the pair B to C1, whose end tanks reproduce the rule exactly (docs/plans/backlog/evidence/AE-301-08.md § 5), each run about 0.5 s, then its --planted run (the drain of a harvester into its fleet, FU-154), the only one that plants faults. A-B carries the three original mutants; the other four orbit pairs are head-only even in the full gate. Quick mode is head-only for all five orbit pairs and for the planted harvester run.
const PAIRS = {
  'check-orbit-two-saves.js': [['--from=A', '--to=B'], ['--from=B', '--to=C1', '--no-mutations'], ['--from=A', '--to=C1', '--no-mutations'], ['--from=B', '--to=C2', '--no-mutations'], ['--from=A', '--to=C2', '--no-mutations']],
  'check-harvesters.js': [['A'], ['B'], ['C1', '--since', 'B'], ['--planted']],
}
// Advisory budgets in seconds, per script and for a whole tier's wall time: check-all prints a line for each one exceeded and never changes its exit code for it.
const BUDGETS = { quickScriptS: 150, quickTotalS: 360, browserScriptS: 300, browserTotalS: 900 }

// Read from the source: a script that starts the page server or launches Chromium drives a browser, and one that names BASE_URL reads the running web server. The rule matches text, so a fixture string or a comment holding `startPageServer(` or `chromium.launch(` moves a script into the browser tier: keep those strings out of non-browser scripts, and read `--list` after adding a script.
const drivesBrowser = (source) => /startPageServer\(|chromium\.launch\(/.test(source)
const needsServer = (source) => source.includes('BASE_URL')

// The result line every check script prints as its summary: `<passed> of <total> ...checks passed` or `<passed>/<total> ...checks passed`.
const RESULT_LINE = /^(\d+)\s*(?:of|\/)\s*(\d+)\b.*\bchecks? passed\b/

// The counts of the last result line among `lines`, or null when there is none.
const parseResult = (lines) => {
  for (let index = lines.length - 1; index >= 0; index--) {
    const found = RESULT_LINE.exec(lines[index].trim())

    if (found) {
      return { passed: Number(found[1]), total: Number(found[2]) }
    }
  }

  return null
}

module.exports = { SKIPPED, ALONE, SWEEP_EXCLUDED, GROUPS_SCRIPTS, FIRST, ARGS, PAIRS, BUDGETS, drivesBrowser, needsServer, RESULT_LINE, parseResult }
