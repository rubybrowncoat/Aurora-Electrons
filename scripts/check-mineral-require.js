/*
  Checks the requirement of several minerals at once on the Minerals page (src/renderer/utilities/mineral-require.js and the Also require picker and deposit table of src/renderer/pages/minerals.vue).

  Run: bun scripts/check-mineral-require.js [--no-mutations]

  The rule: with a focus mineral picked and one or more others required beside it, a body is listed only when, for every required mineral, its deposit is there, has a recorded amount and accessibility, and passes the Accessibility from / Tonnes from pair (inclusive thresholds; a Tonnes from of none or 0 sets no floor); each required mineral has a sortable column of its amount, the focus first. With no focus, or the focus alone, the table is the page's all-minerals or focus view, whatever Also require holds. Every expected figure is written here from that rule and the planted bodies, never read from the module:
  - `pair`: the pair on hand-worked deposits: a deposit without a recorded amount or accessibility never passes, the thresholds are inclusive, a Tonnes from of none or 0 sets no floor;
  - `require`: the planted bodies of the item (A: Duranium 60,000 t at 0.8 and Gallicite 10,000 t at 0.3; B: Duranium 20,000 t at 0.9) with Duranium as focus and Gallicite required: at Accessibility from 0 only A, at 0.5 neither, at 0 with Tonnes from 15,000 neither; a column per required mineral in place of the focus's amount and accessibility;
  - `compare`: two more bodies (C: Duranium 40,000 t at 0.9 and Gallicite 20,000 t at 0.6; D: Duranium 50,000 t at 0.7 and Gallicite with no recorded accessibility): only A and C are listed, D's unrecorded deposit is counted and never passes, each column sorts by its own mineral's amount, and each cell the page draws shows that deposit's amount and accessibility;
  - `single`: with no focus or the focus alone the page is as before: the same columns, all-minerals or focus rows, Duranium alone lists A and B with A first by amount, and Also require held without a focus requires nothing;
  - `stored`: the Also require setting is race-scoped, empty by default and normalised to known mineral ids in mineral order, each once; the stored focus mineral is the same setting as before and opens the focus view;
  - `link`: a deep link's mineral opens its focus view as before, keeps the stored Also require (never requiring the focus twice) and gives the same link back; a link with no mineral shows all minerals.

  Every planted fault must fail the checks it names by a wrong value, never because a call threw.

  Prints `N of N checks passed`; any failed check sets exit code 1, a defect of the harness 2.
*/
const fs = require('fs')
const path = require('path')
const { assert, kindOf, isSubjectThrow } = require('./lib/fault-credit')
const { loadModules, instantiate } = require('./lib/page-loader')
const { plantedPatch } = require('./lib/mutant-source')
const { mutating } = require('./lib/no-mutations')
const { inParallel } = require('./lib/check-pool')
const { renderTree, treeOf } = require('./lib/vue-render')

const root = path.resolve(__dirname, '..')

const FILES = {
  require: path.join(root, 'src', 'renderer', 'utilities', 'mineral-require.js'),
  page: path.join(root, 'src', 'renderer', 'pages', 'minerals.vue'),
}
const ORIGINALS = Object.fromEntries(Object.entries(FILES).map(([name, file]) => [name, fs.readFileSync(file, 'utf8').replace(/\r\n/g, '\n')]))

// The packages the page's graph imports, as the least the checks need of them.
const STUBS = {
  'electron-store': 'export default class Config { get store() { return {} } set store(value) {} update(change) { this.store = change(this.store) } }',
  'lodash/groupBy': 'export default (items, key) => items.reduce((groups, item) => { const name = typeof key === \'function\' ? key(item) : item[key]; (groups[name] = groups[name] || []).push(item); return groups }, {})',
  dayjs: 'const dayjs = () => ({}); dayjs.extend = () => {}; export default dayjs',
  'dayjs/plugin/utc.js': 'export default {}',
  romanum: 'export default { toNumeral: String }',
}
// The persisted view as the page declares it: each field starts at its default, the declarations stay readable on the mixin, and `setUnsaved` shows a value without saving it.
const PERSISTED_VIEW = `
  export const oneOf = (values) => (value) => values.includes(value)
  export const tableView = (key, defaults) => ({ key, default: defaults })
  export default (fields) => ({ declaredFields: fields, data: () => Object.fromEntries(Object.entries(fields).map(([name, field]) => [name, field.default])), methods: { setUnsaved(name, value) { this[name] = value } } })
`
const STORE = { getters: { config: { get: () => 'Tick' }, racePrefix: 'campaign.plant.race.1', 'capabilities/result': {}, 'capabilities/blockedBonuses': new Set(), 'capabilities/report': () => ({ groups: { navalRank: true } }) }, state: { history: { ended: null }, freshness: { generation: 1 } } }

const DURANIUM = 1
const GALLICITE = 11

const memo = (make) => {
  let made = null

  return () => made || (made = make())
}

// ---- The sources as shipped, or with a fault planted ------------------------------------------------------------------
const worldOf = (texts = { ...ORIGINALS }) => ({
  texts,
  modules: memo(() => loadModules(['pages/minerals', 'utilities/mineral-require', 'utilities/minerals'], { stubs: STUBS, modules: { 'mixins/persisted-view': PERSISTED_VIEW }, sources: { 'pages/minerals': texts.page, 'utilities/mineral-require': texts.require } })),
})

// ---- The planted bodies -----------------------------------------------------------------------------------------------
const BODY_IDS = { A: 101, B: 102, C: 103, D: 104 }
const NAME_OF = Object.fromEntries(Object.entries(BODY_IDS).map(([name, id]) => [id, name]))

// One deposit row as the page's deposits read returns it: an asteroid of system 1, with no position and no decline.
const depositRow = (name, MaterialID, Amount, Accessibility) => ({ SystemBodyID: BODY_IDS[name], SystemID: 1, StarID: 1, SystemName: 'Plant', SystemBodyName: name, BodyClass: 3, BodyTypeID: 0, Radius: 50, ParentOrbitalDistance: 1, Xcor: null, Ycor: null, MaterialID, Amount, Accessibility, HalfOriginalAmount: 0, OriginalAcc: Accessibility })

// The bodies of the item, A and B.
const SPEC = [depositRow('A', DURANIUM, 60000, 0.8), depositRow('A', GALLICITE, 10000, 0.3), depositRow('B', DURANIUM, 20000, 0.9)]
// The same with C, which holds both, and D, whose Gallicite has no recorded accessibility.
const EXTENDED = [...SPEC, depositRow('C', DURANIUM, 40000, 0.9), depositRow('C', GALLICITE, 20000, 0.6), depositRow('D', DURANIUM, 50000, 0.7), depositRow('D', GALLICITE, 30000, null)]

// The colours the page draws with, as the appearance it reads would give them.
const APPEARANCE = { accessibility: { good: '#00aa00', fair: '#aaaa00', poor: '#aa0000' }, plan: { cmc: '#0000aa' } }

// The page over `deposits` with the settings given: no colonies, miners, routes or alien colonies, the race's mines at 10 t.
const pageOf = async (w, deposits, settings = {}) => {
  const { 'pages/minerals': page } = await w.modules()
  const data = { deposits, colonies: [], aliens: [], miners: [], cmcBlocks: [], cmcReach: {}, systems: [], routes: { jumpPoints: [], colonies: [] }, race: { MineProduction: 10, MaximumOrbitalMiningDiameter: null, AllowCMC: false }, ready: true, failedInputs: [], failedInputsText: '', loadErrors: {}, appearance: APPEARANCE, ...settings }

  return instantiate(page.default, { $store: STORE, GameID: 1, RaceID: 1, data, nested: true })
}

// The deposit table of the page's template: the table bound to `depositHeaders`, found by that binding, not by its words.
const depositTableOf = (text) => {
  const marker = text.indexOf(':headers="depositHeaders"')
  const start = marker < 0 ? -1 : text.lastIndexOf('<v-data-table', marker)
  const end = start < 0 ? -1 : text.indexOf('</v-data-table>', start)

  if (end < 0) {
    throw new Error('the Minerals page has no table bound to depositHeaders where the check looks for it')
  }

  return text.slice(start, end + '</v-data-table>'.length)
}

const listed = (vm) => vm.depositRows.map((row) => NAME_OF[row.SystemBodyID]).sort()
const sortedBy = (vm, key, descending) => vm.sortNullLast(vm.depositRows, [key], [descending]).map((row) => NAME_OF[row.SystemBodyID])
const columns = (vm) => vm.depositHeaders.map((header) => header.value)
const sortable = (vm, key) => vm.depositHeaders.some((header) => header.value === key && header.sortable !== false)

const ALL_COLUMNS = ['nameSort', 'amount', 'perMine', 'potential', 'mining', 'workedSort', 'distanceSort', 'data-table-expand']
const FOCUS_COLUMNS = ['nameSort', 'amount', 'accessibility', 'perMine', 'potential', 'mining', 'workedSort', 'distanceSort', 'data-table-expand']
const REQUIRE_COLUMNS = ['nameSort', `mineral${DURANIUM}`, `mineral${GALLICITE}`, 'perMine', 'potential', 'mining', 'workedSort', 'distanceSort', 'data-table-expand']

// The text a rendered tree shows, a tooltip's activator included (drawn with no listeners or attributes).
const flat = (node) => (Array.isArray(node) ? node.map(flat).join(' ') : typeof node === 'string' ? node : node && typeof node === 'object' ? [flat(node.children), node.data && node.data.scopedSlots && node.data.scopedSlots.activator ? flat(node.data.scopedSlots.activator({ on: {}, attrs: {} })) : ''].join(' ') : '')

// ---- The checks -------------------------------------------------------------------------------------------------------
const CHECKS = []
const check = (name, description, run) => CHECKS.push({ name, description, run })

check('pair', 'a deposit passes the pair only with a recorded amount and accessibility, at or above Accessibility from and, when Tonnes from is above 0, at or above it; the required deposits are all or none', async (w) => {
  const { 'utilities/mineral-require': r } = await w.modules()
  const open = { minAccessibility: 0, minAmount: null }

  for (const deposit of [{ Amount: 1000, Accessibility: null }, { Amount: null, Accessibility: 0.5 }, { Amount: 1000 }, { Accessibility: 0.5 }, { Amount: NaN, Accessibility: 0.5 }, { Amount: 1000, Accessibility: -0.1 }, null, undefined]) {
    assert.equal(!!r.passesPair(deposit, open), false, `${JSON.stringify(deposit)} has no recorded amount or accessibility and never passes`)
  }

  assert.equal(r.passesPair({ Amount: 0, Accessibility: 0 }, open), true, 'a recorded 0 t at 0 passes an open pair')
  assert.equal(r.passesPair({ Amount: 5000, Accessibility: 0.5 }, { minAccessibility: 0.5, minAmount: 5000 }), true, 'the thresholds are inclusive')
  assert.equal(r.passesPair({ Amount: 5000, Accessibility: 0.4 }, { minAccessibility: 0.5, minAmount: null }), false, 'below Accessibility from')
  assert.equal(r.passesPair({ Amount: 4999, Accessibility: 0.9 }, { minAccessibility: 0, minAmount: 5000 }), false, 'below Tonnes from')
  assert.equal(r.passesPair({ Amount: 1, Accessibility: 0.9 }, { minAccessibility: 0, minAmount: 0 }), true, 'a Tonnes from of 0 sets no floor')

  const deposits = { 1: { MaterialID: 1, Amount: 60000, Accessibility: 0.8 }, 11: { MaterialID: 11, Amount: 10000, Accessibility: 0.3 }, 8: { MaterialID: 8, Amount: 500, Accessibility: null } }

  assert.deepEqual(r.requiredDeposits(deposits, [1, 11], open), [deposits[1], deposits[11]], 'both there and passing: both, in the order required')
  assert.deepEqual(r.requiredDeposits(deposits, [11, 1], open), [deposits[11], deposits[1]], 'in the order required')
  assert.equal(r.requiredDeposits(deposits, [1, 11], { minAccessibility: 0.5, minAmount: null }), null, 'one below the pair: none')
  assert.equal(r.requiredDeposits(deposits, [1, 2], open), null, 'one missing: none')
  assert.equal(r.requiredDeposits(deposits, [1, 8], open), null, 'one with no recorded accessibility: none')
})

check('require', 'with Duranium as focus and Gallicite required, the item\'s bodies give only A at Accessibility from 0, neither at 0.5 and neither at 0 with Tonnes from 15,000; the table has a column for each required mineral, the focus first, in place of the focus\'s amount and accessibility', async (w) => {
  const both = { focusId: DURANIUM, alsoRequire: [GALLICITE] }

  assert.deepEqual(listed(await pageOf(w, SPEC, { ...both, minAccessibility: 0 })), ['A'], 'both required at accessibility 0: only A (B has no Gallicite)')
  assert.deepEqual(listed(await pageOf(w, SPEC, { ...both, minAccessibility: 0.5 })), [], 'both required at accessibility 0.5: neither (A\'s Gallicite is at 0.3, B has none)')
  assert.deepEqual(listed(await pageOf(w, SPEC, { ...both, minAccessibility: 0, minAmount: 15000 })), [], 'both required from 15,000 t: neither (A\'s Gallicite is 10,000 t)')

  const vm = await pageOf(w, SPEC, { ...both, minAccessibility: 0 })

  assert.deepEqual(vm.required, [DURANIUM, GALLICITE], 'the focus first, then the other required mineral')
  assert.deepEqual(columns(vm), REQUIRE_COLUMNS, 'a column for each required mineral')
  assert.ok(sortable(vm, `mineral${DURANIUM}`) && sortable(vm, `mineral${GALLICITE}`), 'each sortable')
  assert.deepEqual(listed(await pageOf(w, SPEC, { focusId: GALLICITE, alsoRequire: [DURANIUM], minAccessibility: 0 })), ['A'], 'the same with the two swapped')
  assert.deepEqual(columns(await pageOf(w, SPEC, { focusId: GALLICITE, alsoRequire: [DURANIUM], minAccessibility: 0 })).slice(1, 3), [`mineral${GALLICITE}`, `mineral${DURANIUM}`], 'with the focus\'s column first')
})

check('compare', 'over A to D with Duranium and Gallicite required at 0, A and C are listed and D\'s unrecorded Gallicite is counted and never passes; each column sorts by its own mineral\'s amount and each cell the page draws shows that deposit\'s amount and accessibility', async (w) => {
  const { 'utilities/minerals': m } = await w.modules()
  const vm = await pageOf(w, EXTENDED, { focusId: DURANIUM, alsoRequire: [GALLICITE], minAccessibility: 0 })

  assert.deepEqual(listed(vm), ['A', 'C'], 'A and C hold both; B has no Gallicite and D\'s has no recorded accessibility')
  assert.equal(vm.unreadableCount, 1, 'D\'s Gallicite is counted as not recorded')
  assert.deepEqual(sortedBy(vm, `mineral${DURANIUM}`, true), ['A', 'C'], 'by Duranium, most first: A (60,000 t) then C (40,000 t)')
  assert.deepEqual(sortedBy(vm, `mineral${DURANIUM}`, false), ['C', 'A'], 'and least first')
  assert.deepEqual(sortedBy(vm, `mineral${GALLICITE}`, true), ['C', 'A'], 'by Gallicite, most first: C (20,000 t) then A (10,000 t)')

  // The cells of the required minerals are slots made by a v-for: Vue flattens such a list of slots into the table's slots, so the render here does too.
  const { tree, errors } = renderTree(`<template><div>${depositTableOf(w.texts.page)}</div></template>`, vm, { _u: (slots) => Object.fromEntries(slots.flat(Infinity).filter(Boolean).map((slot) => [slot.key, slot.fn])) })

  assert.deepEqual(errors, [], 'the deposit table\'s template compiles')

  const table = treeOf(tree).find((node) => node.tag === 'v-data-table')

  assert.ok(table && table.data.attrs && Array.isArray(table.data.attrs.headers), 'the deposit table is drawn')
  assert.deepEqual(table.data.attrs.headers.map((header) => header.value), REQUIRE_COLUMNS, 'with the page\'s columns')

  const planted = { A: { [DURANIUM]: [60000, 0.8], [GALLICITE]: [10000, 0.3] }, C: { [DURANIUM]: [40000, 0.9], [GALLICITE]: [20000, 0.6] } }

  for (const row of vm.depositRows) {
    for (const id of [DURANIUM, GALLICITE]) {
      const slot = table.data.scopedSlots[`item.mineral${id}`]

      assert.ok(slot, `the table draws a cell for mineral ${id}`)

      const [amount, accessibility] = planted[NAME_OF[row.SystemBodyID]][id]
      const text = flat(slot({ item: row }))

      assert.ok(text.includes(m.compact(amount)) && text.includes(String(accessibility)), `${NAME_OF[row.SystemBodyID]}'s cell for mineral ${id} shows ${amount} t at ${accessibility}: ${text}`)
    }
  }
})

check('single', 'with no focus or the focus alone, the table is as before: all-minerals columns and rows, or the focus\'s columns and rows; Duranium alone lists A and B with A first by amount; Also require held without a focus, or holding the focus, requires nothing more', async (w) => {
  const all = await pageOf(w, SPEC, { focusId: 0, alsoRequire: [GALLICITE], minAccessibility: 0 })

  assert.deepEqual(all.required, [], 'no focus: nothing required, whatever Also require holds')
  assert.deepEqual(columns(all), ALL_COLUMNS, 'the all-minerals columns')
  assert.deepEqual(listed(all), ['A', 'B'], 'every body with a passing deposit')
  assert.deepEqual(listed(await pageOf(w, SPEC, { focusId: 0, alsoRequire: [GALLICITE], minAccessibility: 0.5 })), ['A', 'B'], 'any passing deposit lists a body in all minerals, as before')

  for (const alsoRequire of [[], [DURANIUM]]) {
    const one = await pageOf(w, SPEC, { focusId: DURANIUM, alsoRequire, minAccessibility: 0 })

    assert.deepEqual(one.required, [DURANIUM], `Duranium with Also require ${JSON.stringify(alsoRequire)}: Duranium alone`)
    assert.deepEqual(columns(one), FOCUS_COLUMNS, 'the focus columns')
    assert.deepEqual(listed(one), ['A', 'B'], 'Duranium alone lists A and B')
    assert.deepEqual(sortedBy(one, 'amount', true), ['A', 'B'], 'A (60,000 t) first by Duranium')
    assert.deepEqual(one.depositRows.map((row) => [row.amount, row.accessibility]).sort((a, b) => b[0] - a[0]), [[60000, 0.8], [20000, 0.9]], 'with the focus deposit\'s amount and accessibility')
  }

  assert.deepEqual(listed(await pageOf(w, SPEC, { focusId: GALLICITE, alsoRequire: [], minAccessibility: 0.5 })), [], 'Gallicite alone at 0.5: none, as before')
})

check('stored', 'Also require is a race-scoped setting, empty by default, normalised to known mineral ids in mineral order, each once; the focus mineral is stored as before and a stored one opens the focus view', async (w) => {
  const { 'pages/minerals': page } = await w.modules()
  const fields = page.default.mixins.find((mixin) => mixin.declaredFields).declaredFields

  assert.equal(fields.alsoRequire.key, 'mineralsAlsoRequire', 'its key')
  assert.equal(fields.alsoRequire.scope, 'race', 'race-scoped')
  assert.deepEqual(fields.alsoRequire.default, [], 'empty by default')
  assert.deepEqual(fields.alsoRequire.normalise([11, 0, 12, 3.5, '3', null, 11, 1, -1]), [1, 11], 'unknown ids dropped, the rest in mineral order, each once')

  for (const stored of [null, undefined, 11, 'Duranium', {}]) {
    assert.deepEqual(fields.alsoRequire.normalise(stored), [], `a stored ${JSON.stringify(stored)} is no list: none`)
  }

  assert.equal(fields.focusId.key, 'mineralsFocus', 'the focus is the setting it was')
  assert.equal(fields.focusId.scope, 'race', 'race-scoped')
  assert.equal(fields.focusId.default, 0, 'all minerals by default')
  assert.ok(fields.focusId.valid(DURANIUM) && !fields.focusId.valid(12) && !fields.focusId.valid([DURANIUM]), 'a stored single mineral is valid, an unknown id or a list is not')

  const stored = await pageOf(w, SPEC, { focusId: DURANIUM, minAccessibility: 0 })

  assert.deepEqual(stored.alsoRequire, [], 'with nothing stored, Also require is empty')
  assert.deepEqual(columns(stored), FOCUS_COLUMNS, 'a stored focus opens the focus view')
  assert.deepEqual(listed(stored), ['A', 'B'])
})

check('link', 'a deep link\'s mineral opens its focus view as before and gives the same link back; it keeps the stored Also require, never requiring the focus twice; a link with no mineral shows all minerals', async (w) => {
  const fresh = await pageOf(w, SPEC, { minAccessibility: 0 })

  fresh.applyLink({ mineral: String(GALLICITE) })
  assert.equal(fresh.focusId, GALLICITE, 'the link\'s mineral is the focus')
  assert.deepEqual(fresh.required, [GALLICITE], 'alone')
  assert.deepEqual(columns(fresh), FOCUS_COLUMNS, 'in the focus view')
  assert.deepEqual(listed(fresh), ['A'], 'only A holds Gallicite')
  assert.equal(Number(fresh.linkQuery.mineral), GALLICITE, 'the page links back to the same mineral')

  const kept = await pageOf(w, SPEC, { alsoRequire: [GALLICITE], minAccessibility: 0 })

  kept.applyLink({ mineral: String(DURANIUM) })
  assert.deepEqual(kept.required, [DURANIUM, GALLICITE], 'a stored Also require stays with the linked focus')
  assert.deepEqual(listed(kept), ['A'])

  const same = await pageOf(w, SPEC, { alsoRequire: [GALLICITE], minAccessibility: 0 })

  same.applyLink({ mineral: String(GALLICITE) })
  assert.deepEqual(same.required, [GALLICITE], 'the focus is not required twice')
  assert.deepEqual(columns(same), FOCUS_COLUMNS, 'so the focus view')

  same.applyLink({})
  assert.equal(same.focusId, 0, 'no mineral: all minerals')
  assert.deepEqual(columns(same), ALL_COLUMNS)
})

// ---- The faults -------------------------------------------------------------------------------------------------------
/* eslint-disable no-template-curly-in-string */
const FAULTS = [
  { name: 'any required mineral lists a body instead of all of them', target: 'require', from: 'return passing.length === ids.length ? passing : null', to: 'return passing.length > 0 ? passing : null', fails: ['pair', 'require', 'compare'] },
  { name: 'a deposit without a recorded figure passes the pair', target: 'require', from: '=> depositReadable(deposit) && deposit.Accessibility >=', to: '=> !!deposit && deposit.Accessibility >=', fails: ['pair', 'compare'] },
  { name: 'Tonnes from is ignored', target: 'require', from: '(!(minAmount > 0) || deposit.Amount >= minAmount)', to: 'true', fails: ['pair', 'require'] },
  { name: 'the stored list keeps unknown ids', target: 'require', from: '? MINERAL_IDS.filter((id) => stored.includes(id)) :', to: '? stored :', fails: ['stored'] },
  { name: 'Also require applies without a focus', target: 'require', from: '(MINERAL_IDS.includes(focusId) ? [focusId, ...normaliseRequired(also).filter((id) => id !== focusId)] : [])', to: '[...(MINERAL_IDS.includes(focusId) ? [focusId] : []), ...normaliseRequired(also).filter((id) => id !== focusId)]', fails: ['single'] },
  { name: 'the focus can be required twice', target: 'require', from: '...normaliseRequired(also).filter((id) => id !== focusId)] : [])', to: '...normaliseRequired(also)] : [])', fails: ['single', 'link'] },
  { name: 'the page lists the focus rows when several are required', target: 'page', from: 'return this.requireMany ? this.requiredRows : this.focus ? this.focusRows', to: 'return this.focus ? this.focusRows', fails: ['require', 'compare'] },
  { name: 'the page keeps the focus columns when several are required', target: 'page', from: '...(this.requireMany ? this.requiredColumns.map(({ text, value }) => ({ text, value, align: \'end\' })) : this.focus ? [', to: '...(this.focus ? [', fails: ['require'] },
  { name: 'a mineral\'s column sorts by its accessibility', target: 'page', from: '[`mineral${deposit.MaterialID}`, deposit.Amount]', to: '[`mineral${deposit.MaterialID}`, deposit.Accessibility]', fails: ['compare'] },
  { name: 'the unrecorded count leaves out the required minerals beside the focus', target: 'page', from: '(!this.focus || this.required.includes(deposit.MaterialID))', to: '(!this.focus || deposit.MaterialID === this.focus.id)', fails: ['compare'] },
  { name: 'Also require is an app-wide setting', target: 'page', from: 'alsoRequire: { key: \'mineralsAlsoRequire\', default: [], scope: \'race\',', to: 'alsoRequire: { key: \'mineralsAlsoRequire\', default: [],', fails: ['stored'] },
  { name: 'a deep link clears the focus', target: 'page', from: 'this.setUnsaved(\'focusId\', MINERALS.some((item) => item.id === mineral) ? mineral : 0)', to: 'this.setUnsaved(\'focusId\', 0)', fails: ['link'] },
]
/* eslint-enable no-template-curly-in-string */

// ---- Run --------------------------------------------------------------------------------------------------------------
const run = async (checks, world) => {
  const failures = []

  for (const { name, run: body } of checks) {
    try {
      await body(world)
    } catch (error) {
      failures.push({ name, error })
    }
  }

  return failures
}

const describeFailure = ({ name, error }) => `${name}: ${(error && error.message ? error.message : String(error)).split('\n').slice(0, 6).join('\n  ')}`

const main = async () => {
  const failures = await run(CHECKS, worldOf())
  let passed = CHECKS.length - failures.length
  let total = CHECKS.length

  CHECKS.forEach(({ name }) => {
    const failure = failures.find((one) => one.name === name)

    console.log(failure ? `FAIL ${describeFailure(failure)}` : `PASS ${name}`)
  })

  if (mutating()) {
    FAULTS.forEach(({ name, fails }) => fails.forEach((id) => assert.ok(CHECKS.some((one) => one.name === id), `${name}: no check named ${id}`)))

    const only = process.env.FAULT ? FAULTS.filter((fault) => fault.name.includes(process.env.FAULT)) : FAULTS
    const outcomes = await inParallel(only, async (fault) => {
      const texts = { ...ORIGINALS }

      texts[fault.target] = plantedPatch(FILES[fault.target], texts[fault.target], fault.from, fault.to)

      const world = worldOf(texts)
      const missed = []

      for (const id of fault.fails) {
        const [failed] = await run(CHECKS.filter((one) => one.name === id), world)

        if (!failed || kindOf(failed.error) !== 'assertion' || isSubjectThrow(failed.error)) {
          missed.push(`${id}${failed ? ` (${kindOf(failed.error)}: ${String(failed.error.message).split('\n')[0]})` : ''}`)
        }
      }

      return { label: fault.name, missed }
    })

    outcomes.forEach((outcome) => {
      total += 1

      if (outcome instanceof Error) {
        console.log(`FAIL planted fault: ${outcome.message}`)
      } else if (outcome.missed.length) {
        console.log(`FAIL planted fault ${outcome.label}: still passes ${outcome.missed.join(', ')}`)
      } else {
        console.log(`PASS planted fault ${outcome.label}`)
        passed += 1
      }
    })
  }

  console.log(`${passed} of ${total} checks passed`)

  return passed === total
}

main()
  .then((green) => process.exit(green ? 0 : 1))
  .catch((error) => {
    console.error(error)
    process.exit(2)
  })
