const assert = require('./lib/bounded-assert')
const { loadUtilities } = require('./lib/utilities')

const run = async () => {
  const { 'armour-report': { armourReport, sampleScenario, readArmourReport, changedInputs }, 'armour-samples': { armourSampleRun } } = await loadUtilities(['armour-report', 'armour-samples'])
  const complete = (input) => {
    const run = armourSampleRun(input)
    while (run.running) run.advance()
    return armourReport(run.outcome())
  }
  const target = { width: 2, thickness: 1, damage: [], noArmour: false, sizeHS: 100, shields: 0 }
  const shots = [{ family: 'laser', damage: 1, column: 1 }, { family: 'laser', damage: 1, column: 2 }]
  const provenance = { kind: 'Class', classInput: { classId: 31, fields: { width: { origin: 'assumed', observedAt: 151 } } } }
  const a = sampleScenario(target, shots, provenance)
  const b = sampleScenario({ ...target, thickness: 2 }, shots, provenance)
  const spec = { a, b, seed: 136, count: 1000 }
  const original = complete(spec)
  const reopen = (report) => readArmourReport(JSON.stringify(report))
  const checks = [
    ['the only changed input is thickness and two hits cannot penetrate B', () => {
      assert.deepEqual(changedInputs(a, b), [{ field: 'thickness', left: 1, right: 2 }])
      assert.deepEqual(original.summary.b.histogram, [[0, 1000]])
      assert.equal(original.summary.a.breach.value, 1)
      assert.equal(original.summary.delta.penetration.value, -original.summary.a.penetration.value)
      assert.equal(original.summary.delta.penetration.discordant, original.summary.a.penetration.events)
    }],
    ['file inputs preserve field provenance and replay regardless of the stored totals', () => {
      const restored = reopen({ ...original, summary: { completed: 8, a: null, b: null } })

      assert.deepEqual(restored.a.provenance, provenance)
      assert.deepEqual(complete(restored), original)
    }],
    ['changing source inputs after starting does not change the result or its replay', () => {
      const editable = structuredClone(spec)
      const pending = armourSampleRun(editable)

      editable.a.target.thickness = 8
      editable.a.provenance.classInput.fields.width.value = 6
      editable.b.shots[0].damage = 15
      while (pending.running) pending.advance()
      const report = armourReport(pending.outcome())

      assert.deepEqual(report, original)
      assert.deepEqual(complete(reopen(report)), original)
    }],
    ['an identical pair produces no changes, no paired difference and no discordant outcomes', () => {
      const { summary, changes } = complete({ ...spec, b: a })

      assert.deepEqual(changes, [])
      assert.deepEqual(summary.delta, { breach: { value: 0, discordant: 0, standardError: 0 }, penetration: { value: 0, discordant: 0, standardError: 0 }, mean: 0, percentiles: { 10: 0, 50: 0, 90: 0, 95: 0 } })
    }],
    ['mismatched format, stream or model is refused, not silently replayed', () => {
      for (const change of [{ version: 5 }, { format: 'other' }, { input: { ...original.input, stream: 'other' } }, { input: { ...original.input, model: 'other' } }]) assert.throws(() => reopen({ ...original, ...change }), RangeError)
    }],
    ['unsafe trial counts, invalid damage and unsupported shot kinds never run', () => {
      for (const change of [{ count: 0 }, { count: 100001 }, { a: null }, { seed: -1 }, { b: { ...b, target: { ...b.target, damage: [{ column: 3, depth: 1 }] } } }, { b: { ...b, shots: [{ family: 'unknown', damage: 1, retardation: null }] } }]) assert.throws(() => reopen({ ...original, input: { ...original.input, ...change } }), RangeError)
    }],
    ['a cancelled analysis cannot be exported as a completed comparison', () => {
      const run = armourSampleRun(spec)
      run.advance(0)
      run.cancel()
      assert.throws(() => armourReport(run.outcome()), RangeError)
    }],
  ]
  let passed = 0

  for (const [name, check] of checks) {
    try {
      check()
      passed++
    } catch (error) {
      console.error(`FAIL ${name}: ${error.message}`)
    }
  }
  console.log(`${passed} of ${checks.length} checks passed`)
  if (passed !== checks.length) process.exitCode = 1
}

run().catch((error) => { console.error(error); process.exitCode = 1 })
