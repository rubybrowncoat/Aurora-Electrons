const assert = require('./lib/bounded-assert')
const { loadUtilities } = require('./lib/utilities')

const run = async () => {
  const { 'armour-report': { SALVO_FORMAT, SALVO_VERSION, armourReport, armourSalvoReport, sampleScenario, readArmourFile, readArmourReport, readArmourSalvoReport, verifyArmourSalvoReport, changedInputs }, 'armour-samples': { SALVO_MODEL, SALVO_STREAM, armourSalvoRun, armourSampleRun } } = await loadUtilities(['armour-report', 'armour-samples'])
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
    ['ordered salvo 120x4 carronade reproduces 115.733 and 75.948 across export, reopen and recomputation', () => {
      const carronade = { width: 89, minLayers: 5, maxLayers: 6, shields: 0, recharge: 0, groups: [{ family: 'conventional', weapon: 'Plasma carronade', damage: 4, hits: 120, retardation: null, delay: 0 }], count: 1000, seed: 1 }
      const firstRun = armourSalvoRun(carronade)

      while (firstRun.running) firstRun.advance()
      const exported = armourSalvoReport(firstRun.outcome())
      const text = JSON.stringify(exported)

      assert.deepEqual([exported.format, exported.version, exported.model, exported.stream, exported.summary.completed, exported.summary.requested], [SALVO_FORMAT, SALVO_VERSION, SALVO_MODEL, SALVO_STREAM, 1000, 1000])
      assert.deepEqual([exported.summary.rows[0].layers, exported.summary.rows[0].mean, exported.summary.rows[0].bypass], [5, 115.733, 0])
      assert.deepEqual([exported.summary.rows[1].layers, exported.summary.rows[1].mean, exported.summary.rows[1].bypass], [6, 75.948, 0])
      assert.ok(exported.assumptions.length > 0 && exported.omissions.length > 0)
      assert.equal(exported.input.groups[0].weapon, 'Plasma carronade')
      const opened = readArmourFile(text)

      assert.equal(opened.kind, 'salvos')
      const replay = armourSalvoRun(opened.report.input)

      while (replay.running) replay.advance()
      const verified = verifyArmourSalvoReport(text, replay.outcome())

      assert.deepEqual(verified.summary, exported.summary)
      assert.deepEqual(armourReport(firstRun.outcome()), exported)
    }],
    ['ordered salvo reports preserve recharge gaps, separated electronic bypass, limits and caller isolation', () => {
      const groups = [
        { family: 'conventional', weapon: 'Plasma carronade', damage: 2, hits: 1, retardation: null, delay: 0 },
        { family: 'hpm', weapon: 'High-power microwave', damage: 2, hits: 1, retardation: null, delay: 0 },
        { family: 'conventional', weapon: 'Gauss cannon', damage: 1.4, hits: 2, retardation: null, delay: 4 },
        { family: 'conventional', weapon: 'Conventional missile', damage: 2, hits: 1, retardation: null, delay: 100 },
      ]
      const mutable = { width: 1, minLayers: 1, maxLayers: 2, shields: 1, recharge: 0.1, groups, count: 10, seed: 3 }
      const expected = structuredClone(mutable)
      const pending = armourSalvoRun(mutable)

      mutable.groups[0].damage = 99
      mutable.groups[2].delay = 50
      while (pending.running) pending.advance()
      const report = armourSalvoReport(pending.outcome())

      assert.deepEqual(report.input.groups, expected.groups)
      assert.deepEqual(report.summary.rows.map((row) => [row.layers, row.mean, row.bypass]), [[1, 3, 2], [2, 2, 2]])
      const text = JSON.stringify(report)
      const replay = armourSalvoRun(readArmourSalvoReport(text).input)

      while (replay.running) replay.advance()
      assert.deepEqual(verifyArmourSalvoReport(text, replay.outcome()).summary, report.summary)

      // Zero recharge round-trip and exact 1,000-hit / 32-salvo / 32-layer bounds.
      const zeroRun = armourSalvoRun({ ...expected, recharge: 0 })

      while (zeroRun.running) zeroRun.advance()
      const zeroReport = armourSalvoReport(zeroRun.outcome())

      assert.deepEqual(zeroReport.summary.rows.map((row) => [row.layers, row.mean, row.bypass]), [[1, 4, 2], [2, 3, 2]])
      const maxHitsRun = armourSalvoRun({ width: 1, minLayers: 1, maxLayers: 32, shields: 0, recharge: 0, groups: [{ family: 'conventional', damage: 1, hits: 1000, retardation: null, delay: 0 }], count: 1, seed: 0 })

      while (maxHitsRun.running) maxHitsRun.advance()
      assert.equal(armourSalvoReport(maxHitsRun.outcome()).summary.rows.length, 32)
      const maxSalvosRun = armourSalvoRun({ width: 1, minLayers: 1, maxLayers: 1, shields: 0, recharge: 0, groups: Array.from({ length: 32 }, () => ({ family: 'conventional', damage: 1, hits: 1, retardation: null, delay: 0 })), count: 1, seed: 0 })

      while (maxSalvosRun.running) maxSalvosRun.advance()
      assert.equal(armourSalvoReport(maxSalvosRun.outcome()).summary.rows[0].mean, 31)
      assert.throws(() => armourSalvoRun({ width: 1, minLayers: 1, maxLayers: 33, shields: 0, recharge: 0, groups: [{ family: 'conventional', damage: 1, hits: 1, retardation: null, delay: 0 }], count: 1, seed: 0 }), RangeError)
      assert.throws(() => armourSalvoRun({ width: 1, minLayers: 1, maxLayers: 1, shields: 0, recharge: 0, groups: Array.from({ length: 33 }, () => ({ family: 'conventional', damage: 1, hits: 1, retardation: null, delay: 0 })), count: 1, seed: 0 }), RangeError)
      assert.throws(() => armourSalvoRun({ width: 1, minLayers: 1, maxLayers: 1, shields: 0, recharge: 0, groups: [{ family: 'conventional', damage: 1, hits: 1001, retardation: null, delay: 0 }], count: 1, seed: 0 }), RangeError)
    }],
    ['tampered, incompatible and cancelled salvo reports are refused', () => {
      const baseRun = armourSalvoRun({ width: 4, minLayers: 2, maxLayers: 3, shields: 0, recharge: 0, groups: [{ family: 'laser', damage: 3, hits: 5, retardation: null, delay: 0 }], count: 20, seed: 7 })

      while (baseRun.running) baseRun.advance()
      const good = armourSalvoReport(baseRun.outcome())
      const tamperRow = (mutate) => {
        const copy = structuredClone(good)

        mutate(copy.summary.rows[0])
        return JSON.stringify(copy)
      }

      for (const bad of [
        tamperRow((row) => { row.mean += 0.5 }),
        tamperRow((row) => { row.penetration.events = Math.min(20, row.penetration.events === 20 ? 19 : row.penetration.events + 1) }),
        tamperRow((row) => { row.breach.events = Math.min(20, row.breach.events === 20 ? 19 : row.breach.events + 1) }),
        tamperRow((row) => { row.bypass += 1 }),
        tamperRow((row) => { row.layers += 1 }),
        JSON.stringify({ ...good, summary: { ...good.summary, completed: 19 } }),
      ]) assert.throws(() => verifyArmourSalvoReport(bad, baseRun.outcome()), RangeError)

      for (const bad of [
        { ...good, format: 'other' },
        { ...good, version: 2 },
        { ...good, model: 'other' },
        { ...good, stream: 'other' },
        { ...good, input: { ...good.input, target: { ...good.input.target, noArmour: true } } },
        { ...good, input: { ...good.input, target: { ...good.input.target, intactArmour: false } } },
        { ...good, input: { ...good.input, groups: [{ ...good.input.groups[0], delay: 1 }] } },
        { ...good, input: { ...good.input, groups: [{ ...good.input.groups[0], weapon: 'Plasma carronade' }] } },
      ]) assert.throws(() => readArmourSalvoReport(JSON.stringify(bad)), RangeError)
      assert.throws(() => readArmourFile('{"format":"aurora-electrons-armour-salvo","__proto__":{"polluted":true}}'), RangeError)

      const zeroA = armourSalvoRun({ width: 4, minLayers: 2, maxLayers: 2, shields: 10, recharge: 0, groups: [{ family: 'laser', damage: 1, hits: 1, retardation: null, delay: 0 }], count: 1, seed: 1 }, { now: () => 0 })
      const zeroB = armourSalvoRun({ width: 4, minLayers: 2, maxLayers: 2, shields: 10, recharge: 0, groups: [{ family: 'laser', damage: 1, hits: 1, retardation: null, delay: 0 }], count: 1, seed: 2 }, { now: () => 0 })

      zeroA.advance(0)
      zeroB.advance(0)
      assert.deepStrictEqual(zeroA.outcome().result.rows, zeroB.outcome().result.rows)
      assert.throws(() => verifyArmourSalvoReport(JSON.stringify(armourSalvoReport(zeroA.outcome())), zeroB.outcome()), RangeError)

      const cancelled = armourSalvoRun({ width: 4, minLayers: 2, maxLayers: 3, shields: 0, recharge: 0, groups: [{ family: 'laser', damage: 3, hits: 5, retardation: null, delay: 0 }], count: 1000, seed: 7 }, { now: () => 0 })

      cancelled.advance(0)
      cancelled.cancel()
      assert.throws(() => armourSalvoReport(cancelled.outcome()), RangeError)
      assert.throws(() => armourReport(cancelled.outcome()), RangeError)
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
