const assert = require('./lib/bounded-assert')
const { loadUtilities } = require('./lib/utilities')

const hit = { family: 'conventional', damage: 1 }
const scenario = (shots, changes = {}) => ({ target: { width: 2, thickness: 1, noArmour: false, damage: [], shields: 0, sizeHS: 200, ...changes }, shots })
const hole = (column) => ({ column, depth: 1 })
const twice = scenario([hit, hit])
const near = (actual, expected) => assert.ok(Math.abs(actual - expected) < 1e-12, `${actual} differs from ${expected}`)
const covers = ({ low, value, high }, exact) => {
  assert.ok(low >= 0 && low <= value && value <= high && high <= 1)
  assert.ok(low <= exact && exact <= high, `${exact} outside [${low}, ${high}]`)
}

// Mulberry32 starting at zero, stepped sequentially by 200 words per trial. Words 1, 3 and 5 give these one-based starts on a six-column grid.
const starts = [
  [2, 2, 3], [4, 2, 6], [2, 5, 6], [5, 4, 4], [6, 4, 5],
  [5, 3, 2], [4, 3, 3], [6, 6, 5], [1, 6, 1], [6, 6, 1],
]
const zeroDelta = { value: 0, discordant: 0, standardError: 0 }

const main = async () => {
  const { 'armour-samples': { SALVO_MODEL, SALVO_STREAM, armourSampleRun, armourSalvoRun }, 'armour-replay': { replayArmour } } = await loadUtilities(['armour-samples', 'armour-replay'])
  const cases = []
  const check = (name, run) => cases.push([name, run])
  const sample = (a, b = null, count = starts.length, seed = 0) => {
    const run = armourSampleRun({ a, b, count, seed }, { now: () => 0 })

    run.advance()
    const { status, error, result } = run.outcome()

    assert.equal(status, 'complete', error || 'sample completion')
    assert.equal(result.completed, count)
    for (const variant of b ? [result.a, result.b] : [result.a]) {
      assert.equal(variant.histogram.reduce((n, [, frequency]) => n + frequency, 0), count, 'every trial counted once')
    }
    return result
  }

  check('zero fire does not reopen a starting hole', () => {
    const { a } = sample(scenario([], { damage: [hole(1)] }))

    assert.deepEqual([a.breach.events, a.penetration.events, a.mean, a.histogram], [0, 0, 0, [[0, 10]]])
  })
  check('one point opens a fresh column on every trial without penetrating', () => {
    const { a } = sample(scenario([hit], { width: 17 }))

    assert.deepEqual([a.breach.value, a.penetration.value], [1, 0])
    covers(a.breach, 1)
    covers(a.penetration, 0)
    // Wilson 95% limits for 0/10 and 10/10.
    near(a.penetration.high, 0.2775327998628892)
    near(a.breach.low, 1 - 0.2775327998628892)
  })
  check('two independent hits penetrate in two of four equally likely placements', () => {
    const placements = [[1, 1], [1, 2], [2, 1], [2, 2]]
    const exact = placements.filter(([first, second]) => first === second).length / placements.length
    const { a } = sample(twice, null, 4096)

    covers(a.penetration, exact)
    assert.equal(a.breach.events, 4096)
    assert.deepEqual(a.histogram, [[0, 4096 - a.penetration.events], [1, a.penetration.events]])
    assert.equal(a.mean, a.penetration.events / 4096)
    assert.equal(a.penetration.value, a.mean)
  })
  check('nearest ranks include the last trial in a bin at an exact percentile boundary', () => {
    const { a } = sample(twice)

    assert.deepEqual(a.histogram, [[0, 5], [1, 5]])
    assert.deepEqual(a.percentiles, { 10: 0, 50: 0, 90: 1, 95: 1 })
    near(a.penetration.low, 0.236593090512564)
    near(a.penetration.high, 0.763406909487436)
  })
  check('same seed reproduces the paired summary across slice boundaries and different seeds change samples', () => {
    const b = scenario([hit, hit], { width: 6 })
    const run = armourSampleRun({ a: twice, b, count: 512, seed: 0 }, { now: () => 0 })

    run.advance(0)
    run.advance()
    const expected = sample(twice, b, 512)

    assert.equal(JSON.stringify(run.outcome().result), JSON.stringify(expected))
    assert.notDeepEqual(sample(twice, b, 512, 0xffffffff).a.histogram, expected.a.histogram)
  })
  check('cancellation keeps only finished pairs and cannot resume', () => {
    const run = armourSampleRun({ a: twice, b: twice, count: 100000, seed: 0 }, { now: () => 0 })

    run.advance(0)
    run.cancel()
    run.advance()
    const { status, incomplete, result, counts } = run.outcome()

    assert.deepEqual([status, incomplete, result.completed, counts.evaluated, counts.unexplored], ['cancelled', true, 1, 1, 99999])
    assert.deepEqual([result.a.histogram, result.b.histogram], [[[1, 1]], [[1, 1]]])
    assert.equal(result.delta.penetration.standardError, null)
  })
  check('the time limit stops a partially sampled sequence', () => {
    let time = 0
    const run = armourSampleRun({ a: twice, count: 100, seed: 0 }, { now: () => time })

    run.advance(0)
    time = 30000
    run.advance()
    const { status, termination, incomplete, result } = run.outcome()

    assert.deepEqual([status, termination, incomplete], ['truncated', 'time-budget', true])
    assert.ok(result.completed > 0 && result.completed < 100)
    assert.equal(result.a.breach.events, result.completed)
  })
  check('paired means retain a one-point difference beyond safe integer totals', () => {
    const shots = Array(100).fill({ family: 'lance', damage: 2000000000 })
    const { a, b, delta } = sample(scenario(shots, { width: 1 }), scenario(shots, { width: 1, damage: [hole(1)] }), 65536)

    assert.deepEqual([a.mean, b.mean, delta.mean], [199999999999, 200000000000, 1])
  })
  check('pattern preparation can be cancelled before the first trial', () => {
    const a = scenario(Array(100).fill({ family: 'laser', damage: 4800 }))
    const run = armourSampleRun({ a, b: a, count: 100, seed: 1 }, { now: () => 0 })

    run.advance(0)
    run.cancel()
    const { status, result } = run.outcome()

    assert.deepEqual([status, result.completed, result.a, result.b, result.delta], ['cancelled', 0, null, null, null])
  })
  check('invalid counts and seeds are refused rather than rounded or wrapped', () => {
    for (const count of [0, -1, 1.5, 100001, NaN, '10']) assert.throws(() => armourSampleRun({ a: twice, count, seed: 0 }), RangeError)
    for (const seed of [-1, 0.5, 0x100000000, Infinity, '0', null]) assert.throws(() => armourSampleRun({ a: twice, count: 1, seed }), RangeError)
  })
  check('identical variants have no discordant trials or sampling error', () => {
    const { a, b, delta } = sample(twice, scenario([hit, hit]))

    assert.deepEqual(a, b)
    assert.deepEqual(delta, { breach: zeroDelta, penetration: zeroDelta, mean: 0, percentiles: { 10: 0, 50: 0, 90: 0, 95: 0 } })
  })
  check('a second layer prevents penetration on repeats and breach on split hits', () => {
    const { b, delta } = sample(twice, scenario([hit, hit], { thickness: 2 }))

    assert.deepEqual([b.breach.events, b.penetration.events], [5, 0])
    for (const change of [delta.breach, delta.penetration]) {
      assert.equal(change.value, -0.5)
      assert.equal(change.discordant, 5)
      near(change.standardError, 0.5 / Math.sqrt(9))
    }
    assert.equal(delta.mean, -0.5)
    assert.deepEqual(delta.percentiles, { 10: 0, 50: 0, 90: -1, 95: -1 })
  })
  check('opposite starting holes give equal rates but every pair disagrees', () => {
    const { a, b, delta } = sample(scenario([hit], { damage: [hole(1)] }), scenario([hit], { damage: [hole(2)] }), 4)

    assert.deepEqual([a.penetration.events, b.penetration.events, a.breach.events, b.breach.events], [2, 2, 2, 2])
    for (const change of [delta.breach, delta.penetration]) {
      assert.equal(change.value, 0)
      assert.equal(change.discordant, 4)
      near(change.standardError, 1 / Math.sqrt(3))
    }
  })
  check('two and six columns map the same later draw to the same exposed half after a shield stop', () => {
    const narrow = scenario([hit, hit], { shields: 1, damage: [hole(1)] })
    const wide = scenario([hit, hit], { shields: 1, width: 6, damage: [hole(1), hole(2), hole(3)] })
    const { a, b, delta } = sample(narrow, wide)

    assert.equal(a.penetration.events, starts.filter(([, second]) => second <= 3).length)
    assert.deepEqual(b, a)
    assert.deepEqual(delta.penetration, zeroDelta)
    assert.deepEqual(delta.breach, zeroDelta)
  })
  check('a repeat on six columns is also a repeat on two, so only coarse repeats contribute to paired error', () => {
    const { a, b, delta } = sample(twice, scenario([hit, hit], { width: 6 }))
    const changes = starts.map(([first, second]) => Number(first === second) - Number((first <= 3) === (second <= 3)))
    const mean = changes.reduce((sum, d) => sum + d, 0) / changes.length
    const variance = changes.reduce((sum, d) => sum + (d - mean) ** 2, 0) / (changes.length - 1)

    assert.deepEqual([a.penetration.events, b.penetration.events], [5, 3])
    assert.equal(delta.penetration.value, mean)
    assert.equal(delta.penetration.discordant, 2)
    near(delta.penetration.standardError, Math.sqrt(variance / changes.length))
  })
  check('fractional shields leave less than a whole point from the first hit only', () => {
    const { a, b } = sample(twice, scenario([hit, hit], { shields: 0.25 }))

    assert.deepEqual([a.penetration.events, b.penetration.events, b.breach.events], [5, 0, 10])
  })
  check('mesons use a separate seeded d1000 despite shields and skip rolls in holes', () => {
    const meson = { family: 'meson', damage: 1, retardation: 0.5 }
    const rolls = [1, 868, 95, 799, 951, 286, 341, 626, 955, 661]
    const { a, b } = sample(scenario([meson], { shields: 10 }), scenario([meson], { shields: 10, damage: [hole(1)] }))
    const pass = rolls.filter((roll) => roll < 500).length
    const through = rolls.filter((roll, i) => roll < 500 || starts[i][0] <= 3).length

    assert.deepEqual([a.penetration.events, a.breach.events], [pass, 10 - pass])
    assert.deepEqual([b.penetration.events, b.breach.events], [through, 10 - through])
  })
  check('HPM bypass is separate from grid damage', () => {
    const { a } = sample(scenario([{ family: 'hpm', damage: 3 }], { shields: 3 }))

    assert.deepEqual([a.bypass, a.electronicBypass, a.mean, a.penetration.events, a.breach.events], [2, 2, 0, 0, 0])
    const unarmoured = sample(scenario([{ family: 'laser', damage: 3 }, { family: 'hpm', damage: 2 }], { noArmour: true, width: null, thickness: null })).a

    assert.deepEqual([unarmoured.bypass, unarmoured.electronicBypass, unarmoured.bypass - unarmoured.electronicBypass], [5, 2, 3])
  })
  check('salvo run descriptor stamps model and stream identifiers', () => {
    const pending = armourSalvoRun({ width: 4, minLayers: 1, maxLayers: 2, shields: 0, recharge: 0, groups: [{ family: 'conventional', damage: 2, hits: 1, retardation: null, delay: 0 }], count: 10, seed: 1 })

    assert.deepEqual([pending.descriptor.input.model, pending.descriptor.input.stream, pending.descriptor.domain.signature], [SALVO_MODEL, SALVO_STREAM, SALVO_STREAM])
  })
  check('compiled spread, wrap and shield carry match explicit ordinary replays', () => {
    const shots = [{ family: 'conventional', damage: 6 }, { family: 'laser', damage: 4 }, { family: 'lance', damage: 3 }]
    const input = scenario(shots, { width: 6, thickness: 3, shields: 0.5, damage: [{ column: 6, depth: 3 }, { column: 1, depth: 2 }] })
    const totals = []
    let breaches = 0

    for (const columns of starts) {
      const replay = replayArmour({ target: input.target, shots: shots.map((shot, i) => ({ ...shot, column: columns[i] })) })

      assert.ok(replay.ok, replay.reason)
      if (replay.final.breached > replay.initial.breached) breaches++
      totals.push(replay.rows.reduce((sum, row) => sum + row.penetration, 0))
    }
    totals.sort((a, b) => a - b)
    const { a } = sample(input)

    assert.equal(a.breach.events, breaches)
    assert.equal(a.penetration.events, totals.filter(Boolean).length)
    assert.equal(a.mean, totals.reduce((sum, points) => sum + points, 0) / totals.length)
    assert.deepEqual(a.histogram.flatMap(([value, n]) => Array(n).fill(value)), totals)
    assert.deepEqual(a.percentiles, { 10: totals[0], 50: totals[4], 90: totals[8], 95: totals[9] })
  })

  const group = { ...hit, retardation: null, hits: 1, delay: 0 }
  const input = { width: 1, minLayers: 1, maxLayers: 2, shields: 0, recharge: 0, count: 10, seed: 0, groups: [group] }
  const salvo = (changes) => {
    const run = armourSalvoRun({ ...input, ...changes }, { now: () => 0 })

    run.advance()
    const { status, error, result } = run.outcome()

    assert.equal(status, 'complete', error || 'salvo completion')
    assert.equal(result.completed, changes.count ?? input.count)
    return result.rows
  }
  const figures = (row) => [row.layers, row.mean, row.penetration.events, row.breach.events, row.bypass]

  check('same-time groups spend shields in order and HPM bypass never counts as penetration', () => {
    const lance = { ...group, family: 'lance', damage: 3 }
    const hpm = { ...group, family: 'hpm', damage: 2 }

    assert.deepEqual(salvo({ shields: 3, recharge: 1, groups: [lance, hpm] }).map(figures), [[1, 0, 0, 0, 2], [2, 0, 0, 0, 2]])
    assert.deepEqual(salvo({ shields: 3, recharge: 1, groups: [hpm, lance] }).map(figures), [[1, 2, 10, 10, 1], [2, 1, 10, 10, 1]])
  })
  check('fractional recharge precedes the group once, stops at capacity and leaves armour damage in place', () => {
    const first = { ...group, damage: 2 }
    const second = { ...group, damage: 1.4, hits: 2, delay: 4 }
    const last = { ...group, damage: 2, delay: 100 }

    // One point from the first group, two after regaining 0.4 shields, then one after regaining the full shield.
    assert.deepEqual(salvo({ shields: 1, recharge: 0.1, groups: [first, second, last] }).map(figures), [[1, 3, 10, 10, 0], [2, 2, 10, 10, 0]])
    // One more second restores 0.5 points instead of 0.4. The next hit leaves 0.9, which does no armour damage.
    assert.deepEqual(salvo({ shields: 1, recharge: 0.1, groups: [first, { ...second, delay: 5 }, last] }).map(figures), [[1, 2, 10, 10, 0], [2, 1, 10, 10, 0]])
    assert.deepEqual(salvo({ shields: 1, recharge: 0, groups: [first, second, last] }).map(figures), [[1, 4, 10, 10, 0], [2, 3, 10, 10, 0]])
  })
  check('every thickness receives the same meson rolls and impact columns as explicit replays', () => {
    const groups = [{ ...group, family: 'meson', retardation: 0.5 }, { ...group, family: 'laser', damage: 4 }, { ...group, family: 'railgun', damage: 3 }]
    const rolls = [1, 868, 95, 799, 951, 286, 341, 626, 955, 661]
    const rows = salvo({ width: 6, shields: 1, maxLayers: 4, groups })

    for (const thickness of [1, 2, 3, 4]) {
      const trials = starts.map((columns, i) => {
        const shots = groups.map((shot, j) => ({ ...shot, column: columns[j], retardationRolls: j === 0 ? [rolls[i]] : null }))
        const replay = replayArmour(scenario(shots, { width: 6, thickness, shields: 1 }))

        assert.ok(replay.ok, replay.reason)
        return { breach: replay.final.breached > 0, points: replay.rows.reduce((sum, row) => sum + row.penetration, 0) }
      })

      assert.deepEqual(figures(rows[thickness - 1]), [thickness, trials.reduce((sum, trial) => sum + trial.points, 0) / 10, trials.filter((trial) => trial.points).length, trials.filter((trial) => trial.breach).length, 0])
    }
  })
  check('120 four-point carronade hits use fresh draws beyond hit 100 on 89 columns', () => {
    // Step two Mulberry32 streams sequentially. The second starts after all 100,000 trials of the first.
    const stream = (skip) => {
      let state = Number((1n + 0x6d2b79f5n * skip) & 0xffffffffn)

      return () => {
        state = (state + 0x6d2b79f5) >>> 0
        let word = Math.imul(state ^ (state >>> 15), state | 1)
        word ^= word + Math.imul(word ^ (word >>> 7), word | 61)
        return Math.floor(((word ^ (word >>> 14)) >>> 0) * 89 / 4294967296)
      }
    }
    const streams = [stream(0n), stream(20000000n)]
    const expected = [5, 6].map((layers) => ({ layers, points: 0, penetration: 0, breach: 0 }))

    for (let trial = 0; trial < 1000; trial++) {
      const depth = Array(89).fill(0)

      for (const [bank, next] of streams.entries()) {
        for (let shot = 0; shot < 100; shot++) {
          const start = next()
          next()
          if (bank === 1 && shot >= 20) continue
          depth[start]++
          depth[(start + 1) % 89] += 2
          depth[(start + 2) % 89]++
        }
      }
      for (const row of expected) {
        const points = depth.reduce((sum, d) => sum + Math.max(0, d - row.layers), 0)

        row.points += points
        row.penetration += Number(points > 0)
        row.breach += Number(Math.max(...depth) >= row.layers)
      }
    }

    const settings = { width: 89, minLayers: 5, maxLayers: 6, groups: [{ ...group, damage: 4, hits: 120 }], seed: 1, count: 1000 }
    const rows = salvo(settings)

    assert.deepEqual(rows.map(figures), expected.map((row) => [row.layers, row.points / 1000, row.penetration, row.breach, 0]))
    assert.deepEqual(salvo({ ...settings, groups: [{ ...group, damage: 4, hits: 60 }, { ...group, damage: 4, hits: 60 }] }), rows)
    assert.notDeepEqual(salvo({ ...settings, seed: 2 }), rows)
    assert.equal(replayArmour(scenario(Array(101).fill({ ...hit, column: 1 }))).ok, false)
  })
  check('a partial thickness sweep contributes nothing on cancellation or timeout', () => {
    let time = 0
    const settings = { ...input, groups: [{ ...group, hits: 3 }] }
    const run = armourSalvoRun(settings, { now: () => time })

    run.advance(0)
    run.cancel()
    assert.deepEqual([run.status, run.outcome().result.completed, run.outcome().result.rows], ['cancelled', 0, []])

    const timed = armourSalvoRun(settings, { now: () => time })
    while (timed.progress === 0 && timed.running) timed.advance(0)
    time = 30000
    timed.advance()
    const { termination, result, counts } = timed.outcome()

    assert.deepEqual([termination, result.completed, counts.evaluated, counts.unexplored], ['time-budget', 1, 1, 9])
    assert.deepEqual(result.rows, salvo({ ...settings, count: 1 }))
  })
  check('invalid salvo ranges and incompatible groups fail rather than losing hits or rounding inputs', () => {
    for (const changes of [{ width: 0 }, { width: 10001 }, { width: 1.5 }, { minLayers: 0 }, { minLayers: 3 }, { maxLayers: 33 }, { maxLayers: 2.5 }, { shields: -1 }, { shields: 2147483648 }, { recharge: Infinity }, { recharge: -1 }, { recharge: 1e-40 }, { seed: -1 }, { count: 100001 }, { groups: [] }, { groups: Array(33).fill(group) }, { groups: [group, { ...group, hits: 1000 }] }]) {
      assert.throws(() => armourSalvoRun({ ...input, ...changes }), RangeError)
    }
    for (const changes of [{ hits: 0 }, { hits: 1.1 }, { delay: 1 }, { delay: -1 }, { delay: 0.5 }, { family: 'unknown' }, { damage: -1 }, { damage: NaN }, { retardation: 0 }, { family: 'meson' }, { family: 'meson', damage: 2, retardation: 0 }, { family: 'meson', retardation: 1.1 }]) {
      assert.throws(() => armourSalvoRun({ ...input, groups: [{ ...group, ...changes }] }), RangeError)
    }
    const rows = salvo({ count: 1, maxLayers: 32, groups: [{ ...group, hits: 1000 }] })

    assert.deepEqual(figures(rows[31]), [32, 968, 1, 1, 0])
  })

  let passed = 0

  for (const [name, run] of cases) {
    try {
      run()
      passed++
    } catch (error) {
      console.error(`FAIL ${name}: ${error.message}`)
    }
  }
  console.log(`${passed} of ${cases.length} checks passed`)
  if (passed !== cases.length) process.exitCode = 1
}

main().catch((error) => { console.error(error); process.exitCode = 1 })
