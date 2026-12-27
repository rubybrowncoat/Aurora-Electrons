// New production only. The hand cases use a 1 BP/day factory, one day per leg at carrier speed and a 50 t full load. No played save is needed.
const assert = require('./lib/bounded-assert')
const { loadUtilities } = require('./lib/utilities')

const checks = []
const check = (name, run) => checks.push({ name, run })
const stubs = {
  'electron-store': 'export default class Config { get store() { return {} } }',
  dayjs: 'const dayjs = () => ({}); dayjs.extend = () => {}; export default dayjs',
  'dayjs/plugin/utc.js': 'export default {}',
  romanum: 'export default { toNumeral: String }',
}

const define = (m) => {
  const { priceInvestment, investmentPlans, platformOptions } = m['mining-investment']
  const km = 86400000
  const home = { PopulationID: 7, SystemID: 1, Xcor: 0, Ycor: 0, stock: { 1: 1000 } }
  const site = { SystemBodyID: 10, SystemID: 1, MaterialID: 1, Diameter: 100, Xcor: km, Ycor: 0, Amount: 10000, HalfOriginalAmount: 5000, OriginalAcc: 1, Accessibility: 1, RadiationLevel: 0, OwnColonies: 1 }
  const rate = m.provenance.ofRule({ rule: 'mineBootstrap.localBuild', value: 365, inputs: { present: ['capacity'] } })
  const builder = { colony: home, rate, capacity: rate, factoryWorkers: 0.5, modifiers: { ShipyardBuildRate: 1000, ShipyardOperations: 1 } }
  const mine = { PlanetaryInstallationID: 7, Name: 'Mine', Workers: 0.1, Cost: 10, CargoPoints: 5, Mining: 1, recipe: { 1: 5 } }
  const types = [{ ...mine, PlanetaryInstallationID: 48, Workers: 0.01 }, { ...mine, PlanetaryInstallationID: 12, Workers: 0, Cost: 20, recipe: { 1: 10 } }, mine]
  const basis = { speed: 1000, drive: 'drive', lagrange: false, cargo: 100 }
  const shipClass = { id: 8, name: 'Platform', sizeHS: 10, cost: 50, counts: { 2: 5 }, prototype: false, obsolete: false, commercial: false, shippingLine: false, otherRace: false }
  const platform = { shipClass, noArmour: true, miningModules: 5, Crew: 500, ArkShip: 0 }
  const components = { 2: { id: 2, name: 'Mining module', typeId: 38, cost: 10, minerals: Object.fromEntries(m.minerals.MINERALS.map(({ name }) => [name, name === 'Duranium' ? 8 : 0])) } }
  const colony = { name: 'Home', stock: {}, minerals: { Duranium: 1000 }, projects: [], spaceports: 1, factories: { workers: 0.5 } }
  const yard = { id: 1, populationId: 7, colony: 'Home', name: 'Yard', type: 1, slipways: 2, capacity: 1000, tasks: 0, tooledId: 8, retoolId: null, shipBased: false }
  const investment = { shops: { colonies: { 7: colony }, researched: { 2: 1 } }, yards: [yard], components, classesById: { 8: shipClass } }
  const sources = { types, jumpPoints: [], lagrangePoints: [], race: { MineProduction: 10, MaximumOrbitalMiningDiameter: 100 }, investment }
  const paths = platformOptions(investment, builder, platform)
  const path = paths.find((row) => row.path === 'industry')
  const plans = (over = {}) => investmentPlans({ site, builder, destination: home, basis, sources, count: 10, platform, path, speed: 500, cargo: '0', support: 'colony', ...over })
  const price = (plan, over = {}) => priceInvestment(plan, { labour: '0', freight: '0', bp: '0', ...over })
  const near = (a, b) => assert.ok(Math.abs(a - b) < 1e-8, `${a} should be ${b}`)
  check('industry hull: 50 BP, two days under tow, 365 days to dig, one day to return', () => {
    const orbital = plans()[2]
    assert.deepEqual([orbital.bp, orbital.tonnes, orbital.workers, orbital.build, orbital.carry, orbital.row.extraction.value, orbital.row.firstLoad.value, orbital.row.eta], [50, 40, 0.0005, 50, 2, 50, 365, 418])
    const paid = price(orbital, { freight: 1, bp: 0.1 })
    assert.deepEqual([paid.trips, paid.days, paid.freight, paid.total], [1, 418, 4, 49])
  })
  check('shipyard hull: one slipway at 550 BP/year; a busy yard or armour-blocked industry gives no payoff', () => {
    const shipyard = paths.find((row) => row.path === 'yard')
    near(price(plans({ path: shipyard })[2]).days, 50 * 365 / 550 + 368)
    const busy = platformOptions({ ...investment, yards: [{ ...yard, tasks: 2 }] }, builder, { ...platform, noArmour: false })
    assert.deepEqual(busy.map((path) => price(plans({ path })[2]).state), ['unknown', 'unknown'])
  })
  check('labour: one million miners and half a million builders change payback without changing a tonne or BP', () => {
    const [ground] = plans()
    const free = price(ground)
    const paid = price(ground, { labour: 10 })
    assert.deepEqual([free.days, free.total, paid.days, paid.delivered, ground.bp, ground.recipe.map(({ tonnes }) => tonnes)], [284.5, 50, 467, 100, 100, [50]])
    near(paid.labour, 10 * (50 + 366) / 365)
    assert.equal(price(ground, { labour: 1000 }).state, 'unrecovered')
  })
  check('freight: return legs recur for each load, the deployment ship does not return after its last trip', () => {
    const here = price(plans()[0], { freight: 1 })
    const far = price(plans({ site: { ...site, Xcor: 3 * km } })[0], { freight: 1 })
    const extra = price(plans({ cargo: 51 })[0], { freight: 1, support: 5 })
    assert.deepEqual([here.days, here.freight, far.days, far.freight, extra.days, extra.freight, extra.total], [467, 5, 471, 15, 469, 7, 62])
    const orbital = price(plans({ cargo: 101 })[2], { freight: 1, support: 0 })
    assert.deepEqual([orbital.days, orbital.freight], [421, 7])
  })
  check('carrier bottleneck: once outbound travel dominates, two loads need two complete round trips', () => {
    const fast = plans({ sources: { ...sources, race: { ...sources.race, MineProduction: 36500 } }, builder: { ...builder, colony: { ...home, Xcor: km } }, destination: { ...home, Xcor: 301 * km } })[1]
    assert.deepEqual([price(fast).days, price(fast).trips], [1200, 2])
  })
  check('depletion: the second load under decline takes longer; a partial last load cannot pay', () => {
    const small = (amount) => plans({ site: { ...site, Amount: amount, HalfOriginalAmount: 50 } })[1]
    near(price(small(100)).days, 202 + 182.5 + 365 * Math.log(10) / 1.8)
    assert.equal(price(small(99)).state, 'unrecovered')
    assert.equal(price(small(49)).state, 'unknown')
  })
  check('decline can erase an earlier gain: the first profitable delivery still counts', () => {
    const [ground] = plans({ site: { ...site, Amount: 200, HalfOriginalAmount: 100 } })
    // Two loads yield 100 t at a cost of 50 + 40 × 416/365. All four loads together cost over 200 t.
    assert.equal(price(ground, { labour: 40 }).days, 467)
  })
  check('unsupported costs: no price inherited for labour camps, Ark support, community valuations, retool or short stock', () => {
    const cases = [plans()[3], plans({ support: 'ark' })[0], plans({ support: 'community' })[1], plans({ platform: { ...platform, ArkShip: 1 } })[2], plans({ path: { ...path, retoolDays: 2 } })[2], plans({ builder: { ...builder, colony: { ...home, stock: { 1: 49 } } } })[0]]
    for (const plan of cases) assert.equal(price(plan).state, 'unknown')
  })
  check('unknowns: no arrival for an oversized body, missing class, missing tow speed or unexplored route', () => {
    const hidden = plans({ site: { ...site, SystemID: 2 } })
    assert.deepEqual(hidden.slice(0, 3).map((plan) => [plan.row.eta, price(plan).state]), [[null, 'unlearnt'], [null, 'unlearnt'], [null, 'unlearnt']])
    for (const over of [{ site: { ...site, Diameter: 101 } }, { platform: null, path: null }, { speed: '' }]) {
      const orbital = plans(over)[2]
      assert.deepEqual([orbital.row.eta, price(orbital).state], [null, 'unknown'])
    }
  })
  check('complete project: missing component or Ark classification blocks payback, fully credited materials are a real zero', () => {
    const broken = platformOptions({ ...investment, components: {} }, builder, platform).find((row) => row.path === 'industry')
    const incomplete = plans({ path: broken })[2]
    assert.deepEqual([incomplete.tonnes, price(incomplete).state], [null, 'unknown'])
    const partial = plans({ path: { ...path, minerals: { ...path.minerals, Duranium: null } } })[2]
    assert.deepEqual([partial.tonnes, price(partial).state], [null, 'unknown'])
    const unclassified = plans({ platform: { ...platform, ArkShip: undefined } })[2]
    assert.equal(price(unclassified).state, 'unknown')
    const credited = platformOptions({ ...investment, shops: { ...investment.shops, colonies: { 7: { ...colony, stock: { 2: 5 } } } } }, builder, platform).find((row) => row.path === 'industry')
    const free = plans({ path: credited })[2]
    assert.deepEqual([free.bp, free.tonnes, price(free).state], [1, 0, 'paid'])
  })
  check('decimal break-even: 50 + 0.1 + 0.2 + 3 × 0.9 is exactly the first 53 t load, a genuine deficit waits', () => {
    const [ground] = plans({ basis: { ...basis, cargo: 106 }, cargo: 1 })
    const rates = { bp: 0.001, support: 0.2, freight: 0.9 }
    const paid = price(ground, rates)
    assert.equal(paid.trips, 1)
    assert.deepEqual([ground.tonnes, paid.buildCost, paid.supportCost, paid.labour, paid.freight, paid.delivered], [50, 0.1, 0.2, 0, 2.7, 53])
    assert.equal(price(ground, { ...rates, support: 0.2000000001 }).trips, 2)
  })
  check('construction stock: retain nominal arrival but make only uncovered or unknown stock conditional', () => {
    const project = (stock) => plans({ builder: { ...builder, colony: { ...home, stock } } })[0]
    const observed = [project({ 1: 49 }), project({ 1: 50 }), project(null)].map((plan) => [plan.stockState, plan.row.eta, price(plan).state])
    assert.deepEqual(observed, [['short', 284.5, 'unknown'], ['covered', 284.5, 'paid'], ['unknown', 284.5, 'unknown']])
  })
  check('unpriced is not free: a missing, invalid or negative price or missing support cost with cargo withholds payback', () => {
    for (const input of ['', null, ' ', -1, Infinity]) {
      for (const key of ['bp', 'labour', 'freight', 'support']) assert.equal(price(plans({ cargo: 1 })[0], { support: 0, [key]: input }).state, 'unknown')
    }
    assert.equal(price(plans()[0]).state, 'paid')
  })
}

const run = async () => {
  define(await loadUtilities(['mining-investment', 'provenance', 'minerals'], { stubs }))
  let passed = 0
  for (const { name, run } of checks) {
    try {
      run()
      passed++
    } catch (error) {
      console.error(`FAIL ${name}`, error)
      process.exitCode = 1
    }
  }
  console.log(`${passed} of ${checks.length} checks passed`)
}

run().catch((error) => { console.error(error); process.exitCode = 1 })
