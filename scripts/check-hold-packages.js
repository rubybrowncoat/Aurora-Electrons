// Ordered cargo loads, from hand-worked manifests. Points remain pooled across copies of one hold design.
const assert = require('./lib/bounded-assert')
const { loadUtilities } = require('./lib/utilities')

let passed = 0
let total = 0
const check = (name, body) => {
  total++
  try {
    body()
    passed++
  } catch (error) {
    console.error(`FAIL ${name}: ${error.message}`)
  }
}

const run = async () => {
  const { 'hold-packages': { cargoManifest, holdPackages, planManifestTrips }, 'outpost-kit': { outpostEntries, outpostInventory } } = await loadUtilities(['hold-packages', 'outpost-kit'])
  const definitions = [{ id: 1, name: 'Mine', points: 25000 }, { id: 2, name: 'Cargo Shuttle Station', points: 250000 }]
  const installation = (id, quantity) => ({ kind: 'installation', id, quantity })
  const mineral = (id, quantity) => ({ kind: 'mineral', id, quantity })
  const manifest = (...entries) => cargoManifest(entries, definitions)
  const hold = (points) => ({ id: 11, name: 'Fitted hold', points, sizeHS: 2.5, cost: 0.3 })
  const catalogue = [50, 500, 5000, 25000, 125000].map(hold)

  check('empty manifest needs no holds, hull space, build points or voyages', () => {
    for (const empty of [manifest(), manifest(installation(1, '0'))]) {
      assert.deepEqual([empty.status, empty.points], ['empty', 0])
      const [row] = holdPackages(empty, [hold(null)])
      assert.deepEqual([row.count, row.capacity, row.totalHS, row.totalBP, row.unused], [0, 0, 0, 0, 0])
      const plan = planManifestTrips(empty, null, 'whole')
      assert.deepEqual([plan.status, plan.trips, plan.groups, plan.points, plan.unused], ['empty', 0, [], 0, 0])
    }
  })

  check('25,000-point mine and 250,000-point station against five saved hold capacities', () => {
    const mines = holdPackages(manifest(installation(1, 1)), catalogue)
    const stations = holdPackages(manifest(installation(2, 1)), catalogue)
    assert.deepEqual(mines.map((row) => row.count), [500, 50, 5, 1, 1])
    assert.deepEqual(mines.map((row) => row.unused), [0, 0, 0, 0, 100000])
    assert.deepEqual(stations.map((row) => row.count), [5000, 500, 50, 10, 2])
    assert.deepEqual(stations.map((row) => row.unused), [0, 0, 0, 0, 0])
  })

  check('outpost kit reconciles installation stock, cargo points and a hold smaller than one unit', () => {
    const request = cargoManifest(outpostEntries({ mines: '4', drivers: '2', station: true }), [{ id: 12, points: 25000 }, { id: 24, points: 25000 }, { id: 46, points: 250000 }])
    assert.deepEqual([request.points, request.lines.map(({ points }) => points)], [400000, [100000, 50000, 250000]])
    assert.deepEqual(outpostInventory(request, [{ id: 12, amount: 3.5 }, { id: 46, amount: null }]), [{ available: 3.5, short: 0.5 }, { available: 0, short: 2 }, { available: null, short: null }])
    const whole = planManifestTrips(request, 10000, 'whole')
    const fractional = planManifestTrips(request, 10000, 'fractional')

    assert.deepEqual([whole.status, whole.trips, whole.lines.map(({ left }) => left)], ['blocked', 0, [4, 2, 1]])
    assert.deepEqual([fractional.status, fractional.trips, fractional.points], ['ok', 40, 400000])
    assert.deepEqual(fractional.groups[0].loads.map(({ quantity }) => quantity), [0.4])
  })

  check('a mine and 1,000 tonnes of mineral fit one pooled six-hold package', () => {
    const request = manifest(installation(1, 1), mineral('Sorium', 1000))
    const [row] = holdPackages(request, [hold(5000)])
    assert.deepEqual([row.points, row.count, row.capacity, row.unused, row.totalHS, row.totalBP], [5000, 6, 30000, 3000, 15, 1.8])
    const plan = planManifestTrips(request, row.capacity, 'whole')
    assert.deepEqual([plan.status, plan.trips, plan.points, plan.unused], ['ok', 1, 27000, 3000])
    assert.deepEqual(plan.groups[0].loads.map(({ id, freeBefore, points }) => [id, freeBefore, points]), [[1, 30000, 25000], ['Sorium', 5000, 2000]])
  })

  check('a repeated mixed trip ends when its mineral order runs short', () => {
    const plan = planManifestTrips(manifest(installation(1, 5), mineral('Sorium', 6000)), 30000, 'whole')
    assert.deepEqual([plan.trips, plan.points, plan.unused], [5, 137000, 13000])
    assert.deepEqual(plan.groups.map(({ count, loads }) => [count, loads.map(({ id, quantity }) => [id, quantity])]), [[2, [[1, 1], ['Sorium', 2500]]], [1, [[1, 1], ['Sorium', 1000]]], [2, [[1, 1]]]])
  })

  check('an oversized whole installation leaves space for a later mineral', () => {
    const plan = planManifestTrips(manifest(installation(1, 1), mineral('Uridium', 1.5)), 500, 'whole')
    assert.deepEqual([plan.status, plan.trips, plan.points, plan.unused], ['partial', 1, 3, 497])
    assert.deepEqual(plan.lines.map(({ carried, left }) => [carried, left]), [[0, 1], [1.5, 0]])
    const blocked = planManifestTrips(manifest(installation(1, 1)), 500, 'whole')
    assert.deepEqual([blocked.status, blocked.groups, blocked.points, blocked.unused], ['blocked', [], 0, 0])
  })

  check('requested whole installations and fraction survive sizing and both trip policies', () => {
    const request = manifest(installation(1, '1.25'))
    assert.deepEqual([request.points, request.lines[0].whole, request.lines[0].fraction], [31250, 1, 0.25])
    const [row] = holdPackages(request, [hold(25000)])
    assert.deepEqual([row.count, row.capacity, row.unused], [2, 50000, 18750])
    const whole = planManifestTrips(request, row.capacity, 'whole')
    assert.deepEqual([whole.status, whole.lines[0].carried, whole.lines[0].left, whole.unused], ['partial', 1, 0.25, 25000])
    const partials = planManifestTrips(request, 5000, 'fractional')
    assert.deepEqual([partials.status, partials.trips, partials.lines[0].left, partials.unused], ['ok', 7, 0, 3750])
    assert.deepEqual(partials.groups.map(({ count, loads }) => [count, loads[0].quantity]), [[6, 0.2], [1, 0.05]])
  })

  check('free space is floored anew before the second order', () => {
    const request = manifest(mineral('Duranium', 0.25), mineral('Sorium', 0.75))
    const plan = planManifestTrips(request, 2, 'fractional')
    assert.deepEqual(plan.groups.map(({ loads }) => loads.map(({ id, points, freeBefore }) => [id, points, freeBefore])), [[['Duranium', 0.5, 2], ['Sorium', 1, 1]], [['Sorium', 0.5, 2]]])
    assert.deepEqual([plan.points, plan.trips, plan.unused], [2, 2, 2])
    const [fit] = holdPackages(request, [hold(0.5)])
    assert.deepEqual([fit.count, fit.capacity, fit.unused], [5, 2.5, 0.5])
  })

  check('decimal orders on an integer boundary leave exactly enough points', () => {
    const request = manifest(mineral('Duranium', 0.35), mineral('Uridium', 0.15), mineral('Sorium', 0.5))
    const plan = planManifestTrips(request, 2, 'whole')
    assert.deepEqual([plan.status, plan.trips, plan.points, plan.unused], ['ok', 1, 2, 0])
    assert.deepEqual(plan.groups[0].loads.map((order) => order.freeBefore), [2, 1, 1])
  })

  check('trillions of trips occupy two trip groups including the final class partial', () => {
    const plan = planManifestTrips(manifest(mineral('Corundium', 3000000000000.5)), 6, 'whole')
    assert.deepEqual([plan.status, plan.trips, plan.points, plan.unused], ['ok', 1000000000001, 6000000000001, 5])
    assert.deepEqual(plan.groups.map(({ count, unused, loads }) => [count, unused, loads[0].quantity]), [[1000000000000, 0, 3], [1, 5, 0.5]])
  })

  check('repeating thirds never leave a phantom trip', () => {
    const request = cargoManifest([installation(9, 1)], [{ id: 9, name: 'Test installation', points: 3 }])
    const plan = planManifestTrips(request, 1, 'fractional')
    assert.deepEqual([plan.status, plan.trips, plan.points, plan.unused, plan.lines[0].left], ['ok', 3, 3, 0, 0])
    assert.deepEqual(plan.groups.map(({ count, loads }) => [count, loads[0].quantity]), [[3, 1 / 3]])
  })

  check('unresolved selections and malformed amounts remain unknown rather than empty', () => {
    for (const entry of [installation(99, 1), installation(2, ' '), installation(1, null), installation(2, true), installation(1, -1), installation(1, '9x'), installation(1, Infinity), mineral('Not a mineral', 1)]) {
      const request = manifest(entry)
      assert.deepEqual([request.status, request.points], ['unknown', null])
      const [row] = holdPackages(request, [hold(50)])
      assert.deepEqual([row.status, row.count], ['unknown', null])
      const plan = planManifestTrips(request, 500, 'fractional')
      assert.deepEqual([plan.status, plan.points, plan.lines[0].carried], ['unknown', null, null])
    }
  })

  check('unrepresentable input cannot round into a whole installation or disappear', () => {
    for (const quantity of ['0.99999999999999999', '1e-400', '9007199254740993']) {
      const request = manifest(installation(1, quantity))

      assert.deepEqual([request.status, planManifestTrips(request, 25000, 'whole').status], ['unknown', 'unknown'])
    }

    const request = manifest(installation(1, '+001.2500E+0'))

    assert.deepEqual([request.lines[0].whole, request.lines[0].fraction, request.points], [1, 0.25, 31250])
  })

  check('missing hold capacity cannot fit cargo; missing BP does not become zero', () => {
    const request = manifest(mineral('Duranium', 1))
    const [missing, freeCost, unknownCost] = holdPackages(request, [hold(null), { ...hold(5), cost: 0 }, { ...hold(5), cost: null }])
    assert.deepEqual([missing.count, freeCost.totalBP, unknownCost.totalBP], [null, 0, null])
    assert.deepEqual(['whole', 'fractional'].map((policy) => planManifestTrips(request, 0, policy).status), ['blocked', 'blocked'])
  })

  check('a fitted bay cannot start an order beyond signed integer available points', () => {
    const request = manifest(mineral('Duranium', 1073741823.5))
    const [fit, overflow] = holdPackages(request, [hold(2147483647), hold(2147483648)])
    assert.deepEqual([fit.count, fit.unused, overflow.status, overflow.count], [1, 0, 'blocked', null])
    assert.equal(planManifestTrips(request, 2147483648, 'fractional').status, 'unknown')
  })

  console.log(`${passed} of ${total} checks passed`)
  process.exitCode = passed === total ? 0 : 1
}

run().catch((error) => { console.error(error); process.exitCode = 1 })
