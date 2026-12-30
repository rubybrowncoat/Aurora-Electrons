/*
  Checks what the fuel reserve reader (src/renderer/components/page/FuelReserveReader.vue) reports while the recorder has or has not settled a campaign for the open save.

  Run: bun scripts/check-reserve-reader.js [--no-mutations]

  The player's reserve records are kept under the campaign the recorder settles for the save, so no record can be found until a campaign is. A window that cannot record (another window of the app owns the recording of the save, or the pass failed) ends its pass with no campaign, and the reader used to wait for one for ever, reporting that it was still reading. Expected values are written here from that rule:
  - `pending`: no campaign yet and no pass ended on the open copy of the save: the reader is loading, not ready and not failed;
  - `ended`: no campaign and a pass ended on the open copy: the reader is not ready, no longer loading, and says it failed, with words, so the page states it instead of waiting;
  - `older`: a pass ended on an earlier copy of the save: still loading, as `pending`;
  - `overtaken`: the pass of the open copy reported a failure, and the end of an earlier copy's pass came after it: failed, as `ended`;
  - `retry`: the retry of the reader in that state asks the recorder for another pass once (`history/capture`) and in no other state;
  - `settled`: with a campaign the reader does not report the failure.
  The planted faults (the text of the component served in place of it) must fail the checks they name by a wrong value: the reader that waits for ever, with or without an end of an earlier copy after the failure, and the retry that asks nothing.

  Prints `N of N checks passed`; any failed check sets exit code 1.
*/
const path = require('path')
const { assert, kindOf, isSubjectThrow } = require('./lib/fault-credit')
const { loadPage, instantiate } = require('./lib/page-loader')
const { plantedPatch } = require('./lib/mutant-source')
const { mutating } = require('./lib/no-mutations')

const root = path.resolve(__dirname, '..')
const requireOf = (specifier) => `createRequire(${JSON.stringify(path.join(root, 'package.json'))})(${JSON.stringify(specifier)})`
const STUBS = {
  'electron-store': 'export default class Config { get store() { return {} } set store(value) {} update(change) { this.store = change(this.store) } }',
  electron: 'export const ipcRenderer = { invoke: () => Promise.resolve(null) }',
  dayjs: `import { createRequire } from 'node:module'\nexport default ${requireOf('dayjs')}`,
  'dayjs/plugin/utc.js': `import { createRequire } from 'node:module'\nexport default ${requireOf('dayjs/plugin/utc.js')}`,
  romanum: 'export default { toNumeral: String }',
  'lodash/partition': 'export default (list, test) => list.reduce((parts, item) => { parts[test(item) ? 0 : 1].push(item); return parts }, [[], []])',
}
const GENERATION = 4
const CAMPAIGN = { campaignId: 'c1', branchId: 'b1' }

// The reader over a store in the state given: `campaign` the settled campaign or null, `ended` the end of the latest pass of the recorder or null, `failures` what the pass of the open copy reported. `commits` collects what the reader commits.
const readerOn = async (texts, { campaign, ended, failures = [] }, commits) => {
  const options = await loadPage('components/page/FuelReserveReader', { stubs: STUBS, mutate: (text) => (texts ? plantedPatch('FuelReserveReader.vue', text, texts.find, texts.replace) : text) })
  const $store = { getters: { 'history/campaign': campaign, GameTime: 100000 }, state: { history: { revision: 0, ended, failures }, freshness: { generation: GENERATION } }, dispatch: async () => {}, commit: (type) => commits.push(type) }

  return instantiate(options, { $store, database: null, GameID: 1, RaceID: 7, data: { loadErrors: {} } })
}

const CASES = {
  pending: { campaign: null, ended: null },
  ended: { campaign: null, ended: { from: 1, to: 0, generation: GENERATION, outcome: 'refused' } },
  older: { campaign: null, ended: { from: 1, to: 0, generation: GENERATION - 1, outcome: 'passed' } },
  overtaken: { campaign: null, ended: { from: 1, to: 0, generation: GENERATION - 1, outcome: 'superseded' }, failures: [{ GameID: null, stage: 'read' }] },
  settled: { campaign: CAMPAIGN, ended: { from: 1, to: 0, generation: GENERATION, outcome: 'passed' } },
}

const CHECKS = [
  ['pending', 'no campaign and no pass ended: the reader is loading, not ready, not failed', async (fault) => {
    const { reserves } = await readerOn(fault, CASES.pending, [])

    assert.deepEqual([reserves.ready, reserves.loading, reserves.failed, reserves.error], [false, true, false, ''])
  }],
  ['ended', 'no campaign and a pass ended on the open copy: not ready, not loading, failed with words', async (fault) => {
    const { reserves } = await readerOn(fault, CASES.ended, [])

    assert.deepEqual([reserves.ready, reserves.loading, reserves.failed], [false, false, true])
    assert.ok(typeof reserves.error === 'string' && reserves.error.length > 0, 'a failure with no words')
  }],
  ['older', 'a pass that ended on an earlier copy leaves the reader loading', async (fault) => {
    const { reserves } = await readerOn(fault, CASES.older, [])

    assert.deepEqual([reserves.ready, reserves.loading, reserves.failed], [false, true, false])
  }],
  ['overtaken', 'a failure of the pass on the open copy counts when the end of an earlier copy came after it', async (fault) => {
    const { reserves } = await readerOn(fault, CASES.overtaken, [])

    assert.deepEqual([reserves.ready, reserves.loading, reserves.failed], [false, false, true])
  }],
  ['retry', 'the retry asks the recorder for another pass once when no campaign settled, and never otherwise', async (fault) => {
    const asked = []
    const stuck = await readerOn(fault, CASES.ended, asked)

    stuck.reserves.retry()
    assert.deepEqual(asked, ['history/capture'])

    const quiet = []

    for (const name of ['pending', 'settled']) {
      (await readerOn(fault, CASES[name], quiet)).reserves.retry()
    }

    assert.deepEqual(quiet, [])
  }],
  ['settled', 'with a campaign the reader reports no failure', async (fault) => {
    const { reserves } = await readerOn(fault, CASES.settled, [])

    assert.equal(reserves.failed, false)
  }],
]

const FAULTS = [
  { name: 'the reader waits for ever for a campaign no pass will settle', find: 'Boolean(ended) && ended.generation === this.$store.state.freshness.generation', replace: 'false', fails: ['ended', 'retry'] },
  { name: 'the end of an earlier copy hides the failure of this one', find: 'failures.some(({ GameID }) => GameID === null || GameID === this.GameID)', replace: 'false', fails: ['overtaken'] },
  { name: 'a pass of an earlier copy counts', find: 'ended.generation === this.$store.state.freshness.generation', replace: 'ended.generation > 0', fails: ['older'] },
  { name: 'the retry asks nothing', find: "this.$store.commit('history/capture')", replace: 'undefined', fails: ['retry'] },
  { name: 'a settled campaign is reported as failed', find: '!this.reserveResolved && ((Boolean(ended)', replace: '((Boolean(ended)', fails: ['settled'] },
]

const run = async () => {
  let passed = 0
  let total = 0
  const failedOf = async (fault) => {
    const failed = []

    for (const [name, , body] of CHECKS) {
      try {
        await body(fault)
      } catch (error) {
        failed.push({ name, error, assertion: kindOf(error) === 'assertion' && !isSubjectThrow(error) })
      }
    }

    return failed
  }

  for (const failure of await failedOf(null)) {
    console.log(`FAIL ${failure.name}: ${String(failure.error.message).split('\n').slice(0, 4).join('\n  ')}`)
  }

  total += CHECKS.length
  passed += CHECKS.length - (await failedOf(null)).length

  for (const fault of mutating() ? FAULTS : []) {
    total++

    const failed = await failedOf(fault)
    const missing = fault.fails.filter((name) => !failed.some((one) => one.name === name))
    const invalid = failed.find((one) => !one.assertion)

    if (invalid) {
      console.log(`FAIL fault ${fault.name}: ${invalid.name} failed by a throw: ${invalid.error.message}`)
    } else if (missing.length) {
      console.log(`FAIL fault ${fault.name}: does not fail ${missing.join(', ')}`)
    } else {
      passed++
    }
  }

  console.log(`${passed} of ${total} checks passed`)
  process.exitCode = passed === total ? 0 : 1
}

run().catch((error) => {
  console.error(error)
  process.exitCode = 2
})
