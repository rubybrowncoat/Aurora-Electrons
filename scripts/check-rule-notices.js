/*
  Checks the one notice of a game rule that switches a mechanic off (src/renderer/components/page/RuleNotice.vue) and where the pages bind it: the civilian shipping lines on Information and Finances (its payouts panel and its shipping runway), the civilian mining complexes on Minerals, research projects and shield technology on Technologies.

  bun scripts/check-rule-notices.js [--no-mutations]

  - notice: the notice says off, or not known with `unknown`, by its `data-rule-state`;
  - finances: the Finances page takes the shipping lines as off only when the store's three-valued switch is false (null is not known, not off), and binds that one value to its payouts notice, the payouts chip and the runway's notice;
  - pages: each page draws its off notice with the shared component, gated by its switch.
  Every planted fault is credited only when a check named for it fails by a wrong value.
  Prints `N of N checks passed`; any failed check sets exit code 1.
*/
const fs = require('fs')
const path = require('path')
const { assert, kindOf, isSubjectThrow } = require('./lib/fault-credit')
const { loadPage, instantiate } = require('./lib/page-loader')
const { renderTree } = require('./lib/vue-render')
const { mutating } = require('./lib/no-mutations')
const { patched } = require('./lib/mutant-source')

const root = path.resolve(__dirname, '..')
const renderer = path.join(root, 'src', 'renderer')
const FILES = {
  notice: path.join(renderer, 'components', 'page', 'RuleNotice.vue'),
  finances: path.join(renderer, 'pages', 'finances.vue'),
  runway: path.join(renderer, 'components', 'finances', 'ShippingRunway.vue'),
  information: path.join(renderer, 'pages', 'information.vue'),
  minerals: path.join(renderer, 'pages', 'minerals.vue'),
  technologies: path.join(renderer, 'pages', 'technologies.vue'),
}
const ORIGINALS = Object.fromEntries(Object.entries(FILES).map(([name, file]) => [name, fs.readFileSync(file, 'utf8').replace(/\r\n/g, '\n')]))
const STUBS = {
  dayjs: 'const dayjs = () => ({}); dayjs.extend = () => {}; export default dayjs',
  'dayjs/plugin/utc.js': 'export default {}',
  romanum: 'export default { toNumeral: String }',
  'lodash/partition': 'export default (list, test) => list.reduce((parts, item) => { parts[test(item) ? 0 : 1].push(item); return parts }, [[], []])',
  'lodash/groupBy': 'export default (rows, key) => Object.groupBy(rows, (row) => (typeof key === \'function\' ? key(row) : row[key]))',
}

// The notice elements of a template: each `<rule-notice ...>` start tag with its attributes as written.
const noticesOf = (text) => [...text.matchAll(/<rule-notice\b([^>]*)\/?>/g)].map((match) => match[1])
const registers = (text) => /import RuleNotice from '[^']*\/RuleNotice\.vue'/.test(text) && /components: \{[^}]*\bRuleNotice\b[^}]*\}/.test(text)

const CHECKS = [
  {
    name: 'notice: off or not known by its state',
    run: async (texts) => {
      const stateOf = (unknown) => renderTree(texts.notice, { text: 'x', unknown, panel: true }).tree.data.attrs['data-rule-state']

      assert.deepEqual([stateOf(false), stateOf(true)], ['off', 'unknown'], 'the state of the notice')
    },
  },
  {
    name: 'finances: lines off only for a false switch, bound to the payouts notice, the chip and the runway',
    run: async (texts) => {
      const options = await loadPage('pages/finances', { stubs: STUBS, sources: { 'pages/finances': texts.finances } })
      const offOf = (value) => instantiate(options, { $store: { getters: { CivilianShippingLinesActive: value, config: { get: (_key, fallback) => fallback } }, state: {} }, database: null, GameID: 1, RaceID: 1 }).shippingLinesOff

      assert.deepEqual([offOf(false), offOf(true), offOf(null)], [true, false, false], 'off, on and not known')

      const notices = noticesOf(texts.finances)

      assert.ok(registers(texts.finances) && notices.some((attrs) => /v-if="shippingLinesOff"/.test(attrs)), 'the payouts notice is the shared one, gated by the switch')
      assert.ok(/<v-chip small :data-lines-off="shippingLinesOff \? '' : null">\{\{ shippingLinesOff \?/.test(texts.finances), 'the payouts chip follows the switch')
      assert.ok(/<shipping-runway [^>]*:lines-off="shippingLinesOff"/.test(texts.finances), 'the runway is handed the switch')
      assert.ok(registers(texts.runway) && noticesOf(texts.runway).some((attrs) => /v-if="linesOff"/.test(attrs)), 'the runway draws the shared notice by it')
    },
  },
  {
    name: 'pages: Information, Minerals and Technologies draw their off notices with the shared component',
    run: async (texts) => {
      const gated = (text, condition) => registers(text) && noticesOf(text).some((attrs) => attrs.includes(condition))

      assert.ok(gated(texts.information, 'v-if="CivilianShippingLinesActive === false"'), 'Information: shipping lines off')
      assert.ok(gated(texts.minerals, 'v-if="raceRules.AllowCMC === false"'), 'Minerals: civilian mining complexes off')
      assert.ok(gated(texts.minerals, 'v-else-if="race && raceRules.AllowCMC === null" unknown'), 'Minerals: civilian mining complexes not known')
      assert.ok(gated(texts.technologies, 'v-if="noResearch.value === true"'), 'Technologies: research off')
      assert.ok(gated(texts.technologies, 'v-if="noShield === true"'), 'Technologies: shield technology off')
    },
  },
]

const MUTANTS = [
  { name: 'Finances reads a switch not known as off', target: 'finances', from: 'return this.CivilianShippingLinesActive === false', to: 'return this.CivilianShippingLinesActive !== true', fails: 'finances' },
  { name: 'the runway is not handed the switch', target: 'finances', from: ':lines-off="shippingLinesOff"', to: ':lines-off="false"', fails: 'finances' },
  { name: 'the notice says off when not known', target: 'notice', from: ':data-rule-state="unknown ? \'unknown\' : \'off\'"', to: ':data-rule-state="\'off\'"', fails: 'notice' },
  { name: 'Information keeps a notice of its own', target: 'information', from: '<rule-notice v-if="CivilianShippingLinesActive === false"', to: '<div v-if="CivilianShippingLinesActive === false"', fails: 'pages' },
]

const run = async (texts, only = null) => {
  const failed = []

  for (const one of CHECKS.filter((entry) => !only || entry.name.startsWith(only))) {
    try {
      await one.run(texts)
    } catch (error) {
      failed.push({ name: one.name, message: error.message, value: kindOf(error) === 'assertion' && !isSubjectThrow(error) })
    }
  }

  return failed
}

const main = async () => {
  const failed = await run(ORIGINALS)
  let passed = CHECKS.length - failed.length
  let total = CHECKS.length

  failed.forEach(({ name, message }) => console.log(`FAIL ${name}\n     ${message.split('\n').join('\n     ')}`))

  for (const mutant of mutating() ? MUTANTS : []) {
    total++

    const result = await run({ ...ORIGINALS, [mutant.target]: patched(FILES[mutant.target], ORIGINALS[mutant.target], mutant.from, mutant.to) }, mutant.fails)

    if (result.length && result.every((one) => one.value)) {
      passed++
    } else {
      console.log(`FAIL fault: ${mutant.name}`)
    }
  }

  console.log(`${passed} of ${total} checks passed`)
  process.exitCode = passed === total ? 0 : 1
}

main()
