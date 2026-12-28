// Hand-worked tooling and setup costs. The two end targets cannot cover one another, even though the middle class covers both.
const assert = require('./lib/bounded-assert')
const { loadUtilities } = require('./lib/utilities')

let checks = 0
let passed = 0
const check = (name, actual, expected) => {
  checks++
  try {
    assert.deepEqual(actual, expected, name)
    passed++
  } catch (error) {
    console.error(error.message)
    process.exitCode = 1
  }
}

const main = async () => {
  const { bridging: { findBridges }, 'shipyard-growth': { shipyardOperations } } = await loadUtilities(['bridging', 'shipyard-growth'])
  const cls = (id, sizeHS, counts, extra = {}) => ({ id, name: String(id), sizeHS, counts, cost: 70, obsolete: false, otherRace: false, shippingLine: false, prototype: false, commercial: true, ...extra })
  const bridge = cls(1, 10, { 1: 1 })
  const small = cls(2, 8, { 2: 1 })
  const large = cls(3, 12, { 1: 1, 2: 1 })
  const old = cls(4, 20, {})
  const classes = [small, bridge, large, old]
  const yard = (id, extra = {}) => ({ id, type: 1, capacity: 500, slipways: 2, tasks: 0, tooledId: old.id, shipBased: false, ...extra })
  const components = { 1: { cost: 60 }, 2: { cost: 10 }, 3: { cost: null } }
  const context = { components, classesById: Object.fromEntries(classes.map((item) => [item.id, item])), cache: new Map() }
  const run = (options = {}) => findBridges({ classes, targets: [small, large], yards: [yard(1)], operations: shipyardOperations([{ multiplier: 0.5 }]), context, ...options })
  const match = run()
  const [row] = match.rows

  check('both size ends and both 14 BP transitions equal the limit: no removal credit', match.rows.map((item) => [item.bridge.id, item.limit, item.transitions.map((step) => step.cost)]), [[1, 14, [14, 14]]])
  check('route unknown leaves yard selection independent of geography', [match.route, row.best.yard.id], [null, 1])
  check('decimal endpoints stay inclusive', run({ classes: [cls(10, 0.1, {})], targets: [cls(11, 0.08, {}), cls(12, 0.12, {})] }).rows.map((item) => item.bridge.id), [10])
  check('an already tooled bridge ranks ahead of an unnecessary retool', run({ classes: [bridge, cls(5, 10, { 1: 1 })], yards: [yard(1, { capacity: 600, tooledId: 5 })], context: { ...context, classesById: { ...context.classesById, 5: cls(5, 10, { 1: 1 }) } } }).rows.map((item) => item.bridge.id), [5, 1])
  // Old to bridge: 60 × 1.7 = 102, capped at 70, two slipways and 0.5 operations. Continual growth by 100 t for the largest target costs 100/500 × 120 × 2 × 0.5.
  check('price the direct retool and growth for all targets, not the bridge alone', [row.best.changes, row.best.retool, row.best.add, row.best.growth, row.best.total], [2, 35, 100, 24, 59])
  const options = run({ yards: [yard(1), yard(2, { type: 2 }), yard(3, { capacity: 600 }), yard(4, { tooledId: 1 }), yard(5, { type: 3 }), yard(6, { shipBased: true }), yard(7, { type: 4 })] }).rows[0].options

  check('fewer changes first, then setup BP; repair, fixed and undersized light yards excluded', options.map((option) => option.yard.id), [4, 3, 2, 1])
  check('commercial growth costs a tenth', Math.round(options[2].growth * 100), 240)
  check('a commercial bridge does not admit a military target at a commercial yard', run({ targets: [small, { ...large, commercial: false }], yards: [yard(1, { type: 2 })] }).rows[0].best, null)
  check('a light yard fitting every class needs no tooling, even when busy', run({ yards: [yard(1, { capacity: 600, type: 4, tasks: 2 })] }).rows.map((item) => [item.best.busy, item.best.total, item.best.assign]), [[true, 0, false]])
  check('assigning an untooled yard is free but still a change', run({ yards: [yard(1, { capacity: 600, tooledId: null })] }).rows.map((item) => [item.best.changes, item.best.total]), [[1, 0]])
  check('unknown operations never looks like free setup', run({ operations: shipyardOperations([]) }).rows.map((item) => [item.best, item.gaps.length > 0]), [[null, true]])
  check('existing bridge without a yard suppresses hypothetical band', run({ yards: [] }).band, null)
  check('candidate may be a target; reverse transition is too expensive', run({ targets: [bridge, small] }).rows.map((item) => item.bridge.id), [1])
  check('a final target outside the window disqualifies a pairwise match', run({ targets: [small, large, old] }).band, { low: 834, high: 500, empty: true })
  check('a cost above one fifth by a fraction leaves a singleton whole-ton range', run({ classes: [{ ...bridge, cost: 69.99 }, small, large] }).band, { low: 500, high: 500, empty: false })
  check('inward rounding uses complete HS precision', run({ classes: [small, large], targets: [cls(6, 8.101, {}), cls(7, 11.99, {})] }).band, { low: 500, high: 506, empty: false })
  const incomplete = run({ limit: 3 })

  check('partial search cannot claim a band or omit a target from a candidate', [incomplete.checked, incomplete.partial, incomplete.band, incomplete.rows.length], [1, true, null, 0])
  check('partial matches remain usable', run({ limit: 6 }).rows.map((item) => item.bridge.id), [1])
  const missing = run({ targets: [small, cls(9, 12, { 3: 1 })] })

  check('unknown component cost is neither a match nor proof of absence', [missing.rejected.unknown, missing.rows.length, missing.band], [1, 0, null])
  for (const flag of ['prototype', 'shippingLine', 'otherRace']) {
    check(`reject ${flag} tooling`, run({ classes: [{ ...bridge, [flag]: true }] }).rows.length, 0)
    check(`reject ${flag} target without offering a fictitious alternative`, run({ targets: [{ ...small, [flag]: true }] }).band, null)
  }

  check('obsolete tooling can be kept but cannot be assigned', run({ classes: [{ ...bridge, obsolete: true }], yards: [yard(1), yard(2, { tooledId: bridge.id })] }).rows[0].options.map((option) => option.yard.id), [2])
  check('empty selection starts no search', run({ targets: [] }).checked, 0)
  console.log(`${passed} of ${checks} checks passed`)
}

main().catch((error) => {
  console.error(error)
  process.exitCode = 1
})
