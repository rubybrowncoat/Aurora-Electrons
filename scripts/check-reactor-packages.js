import { existsSync } from 'node:fs'

import { Database } from 'bun:sqlite'

import { classPower } from '../src/renderer/utilities/class-power'
import { loadClassDesigns, manualComponent, recomputedComponent } from '../src/renderer/utilities/design-data'
import { buildRaceTech } from '../src/renderer/utilities/race-tech'
import { loadReactorCatalogue, planReactor } from '../src/renderer/utilities/reactor-design'
import { fitReactors, reactorRun } from '../src/renderer/utilities/reactor-packages'
import assert from './lib/bounded-assert'
import { FIXTURE, PLAYED } from './lib/fixtures'

const source = { gameId: 1, raceId: 2, openId: 3 }
const level = (id, type, factor, risk = 0) => ({ TechSystemID: id, TechTypeID: type, Name: `Level ${id}`, AdditionalInfo: factor, AdditionalInfo2: risk, DevelopCost: id })
const { lines } = buildRaceTech([level(3461, 41, 2), level(3462, 41, 3.2), level(3463, 41, 5), level(3466, 41, 10), level(500135, 41, 500), level(24625, 42, 1, 5), level(24617, 42, 1.2, 10)])
const catalogue = { source, reactors: [], technology: lines[41], boost: lines[42] }
const proposal = (sizeHS, techId, boostId = 24625) => planReactor(catalogue, { sizeHS, techId, boostId }).value
const proposals = [proposal(0.6, 3463, 24617), proposal(0.63, 3461), proposal(1, 3462), proposal(1.3, 3466)]
const input = { catalogue, proposals, maxCount: 4, manualDemand: 3.79 }
const finish = (request, budget = { candidates: 10000 }) => {
  const run = reactorRun(request, { budget })

  while (run.running) run.advance()
  const outcome = run.outcome()

  assert.equal(outcome.error, null)
  return outcome.result
}

// Four saved designs (154622, 154094, 153741, 154199). Use hundredths of HS and power, and tenths of a BP, independently of the search's decimal arithmetic.
const enumerate = (minimum, maximum) => {
  const all = []

  for (let a = 0; a <= maximum; a++) {
    for (let b = 0; b <= maximum; b++) {
      for (let c = 0; c <= maximum; c++) {
        for (let d = 0; d <= maximum; d++) {
          const count = a + b + c + d

          if (count < minimum || count > maximum) continue
          all.push({ count, output: 279 * a + 100 * b + 320 * c + 1482 * d, size: 60 * a + 63 * b + 100 * c + 130 * d, cost: 84 * a + 30 * b + 96 * c + 445 * d })
        }
      }
    }
  }
  return all
}

let checks = 0
let passed = 0
const check = (name, test) => {
  checks++
  try {
    test()
    passed++
  } catch (error) {
    console.error(`FAIL ${name}`, error)
    process.exitCode = 1
  }
}

for (const [minCount, maxCount] of [[1, 1], [1, 4], [2, 3], [4, 4]]) {
  const all = enumerate(minCount, maxCount)

  for (const margin of [0, 10, 25]) {
    check(`Both package objectives against every mix of ${minCount} to ${maxCount} reactors at ${margin}% reserve`, () => {
      for (const demand of [1, 99, 100, 101, 173, 279, 280, 320, 379, 411, 490, 770, 1116, 1482, 1483, 1484, 1802, 2964, 4000, 5928, 5929]) {
        const need = demand * (100 + margin)
        const feasible = all.filter((set) => set.output * 100 >= need)
        const result = finish({ ...input, minCount, maxCount, manualDemand: demand / 100, reserve: margin / 100 })

        assert.equal(result.status, feasible.length ? 'optimal' : 'infeasible')
        assert.equal(result.request.target.value, need / 10000)
        for (const [name, first, second] of [['lightest', 'size', 'cost'], ['cheapest', 'cost', 'size']]) {
          const expected = feasible.sort((a, b) => a[first] - b[first] || a[second] - b[second] || a.count - b.count || a.output - b.output)[0]
          const got = result[name]

          if (!expected) {
            assert.equal(got, null)
            continue
          }
          assert.deepEqual([got.sizeHS, got.cost, got.count, got.output], [expected.size / 100, expected.cost / 10, expected.count, expected.output / 100])
          assert.equal(got.spare, (expected.output - demand) / 100)
          assert.equal(got.aboveTarget, (expected.output * 100 - need) / 10000)
          assert.ok(got.output >= result.request.target.value)
        }
      }
    })
  }
}

check('A mixed package saves BP but not HS, with the selected boost risk and mineral bill intact', () => {
  const { lightest, cheapest } = finish(input)

  assert.equal(lightest.sizeHS, 1.2)
  assert.equal(lightest.cost, 16.8)
  assert.equal(cheapest.sizeHS, 1.23)
  assert.equal(cheapest.crew, 2)
  assert.equal(cheapest.cost, 11.4)
  assert.equal(cheapest.minerals.Boronide, 11.4)
  assert.equal(cheapest.minerals.Duranium, 0)
  assert.deepEqual(cheapest.entries.map(({ levels, explosionChance, maxExplosionSize }) => [levels.boostId, explosionChance, maxExplosionSize]), [[24617, 10, 1], [24625, 5, 0]])
})

check('A zero load needs no reactor, crew, minerals or BP, even with a count minimum or a percentage reserve', () => {
  for (const reserve of [0, 0.5]) {
    const result = finish({ ...input, manualDemand: 0, minCount: 2, reserve })

    assert.equal(result.status, 'optimal')
    for (const fit of [result.cheapest, result.lightest]) {
      assert.deepEqual([fit.output, fit.cost, fit.sizeHS, fit.count, fit.crew, fit.spare, fit.entries.length], [0, 0, 0, 0, 0, 0, 0])
      assert.equal(Object.values(fit.minerals).reduce((a, b) => a + b, 0), 0)
    }
  }
})

check('Per-shot debt on a manual weapon is not peak recharge. A manual load remains an assumption', () => {
  const weapon = manualComponent({ id: 'beam', typeId: 15, sizeHS: 2, powerDemand: 24 })
  const shipClass = { source, entries: [{ component: weapon, count: 1 }], requiredPower: 1, reactorPower: 50 }
  const automatic = finish({ ...input, shipClass, manualDemand: null })
  const manual = finish({ ...input, shipClass, manualDemand: 6, reserve: 0.25 })

  assert.equal(automatic.status, 'unavailable')
  assert.equal(automatic.lightest, null)
  assert.equal(manual.request.power.demand.value, null)
  assert.equal(manual.request.target.value, 7.5)
  assert.equal(manual.request.target.status, 'assumed')
  assert.equal(manual.cheapest.coversPeak, null)
  assert.ok(manual.cheapest.output >= 7.5)
})

check('A manually sized package cannot turn missing saved fittings into a known empty hull', () => {
  for (const entries of [null, []]) {
    const shipClass = { source, entries, requiredPower: 5 }
    const manual = finish({ ...input, shipClass })
    const unknown = fitReactors(shipClass, manual.cheapest)

    assert.equal(manual.cheapest.coversPeak, null)
    assert.equal(unknown.entries, null)
    assert.equal(unknown.power.demand.value, null)
    assert.equal(unknown.power.spare.value, null)
    assert.equal(unknown.power.shortfall, null)

    const blank = fitReactors(shipClass, manual.cheapest, [])

    assert.equal(blank.power.demand.value, 0)
    assert.equal(blank.power.spare.value, 3.79)
    assert.equal(blank.power.shortfall, false)
  }
})

check('Proposed reactors need researched levels and can have zero crew. A rule name alone cannot certify a manually entered output', () => {
  const tiny = proposal(0.09, 500135)
  const forged = recomputedComponent({ id: 'unverified', typeId: 18, sizeHS: 1, cost: 1, quantities: { powerOutput: 500 } }, { source, rule: 'design.shipReactor' })

  assert.equal(tiny.crew, 0)
  assert.equal(tiny.htk, 0)
  assert.equal(tiny.quantities.powerOutput, 13.5)
  assert.equal(proposal(1, 9999), null)
  assert.equal(proposal(1, 3461, 9999), null)
  const invalid = finish({ ...input, proposals: [forged] })

  assert.equal(invalid.status, 'incomplete')
  assert.equal(invalid.lightest, null)
  assert.equal(finish({ ...input, proposals: [tiny], maxCount: 1, manualDemand: 13.500000001 }).status, 'infeasible')
})

check('The chosen reactors replace rather than supplement the fitted plant. Recomputed power stays hypothetical', () => {
  const fit = finish(input).cheapest
  const original = { source, entries: [{ component: proposal(1, 3462), count: 2 }], reactorPower: 6 }
  const { power: result } = fitReactors(original, fit)

  assert.equal(classPower(original).output.value, 6.4)

  assert.equal(result.output.value, 3.79)
  assert.equal(result.output.status, 'assumed')
})

check('Bounds, incomplete exploration and unknown demand are distinct from an impossible package', () => {
  assert.equal(finish({ ...input, maxCount: 0 }).status, 'infeasible')
  assert.equal(finish({ ...input, reserve: -1 }).status, 'unavailable')
  assert.equal(finish({ ...input, manualDemand: -1 }).status, 'unavailable')
  const partial = finish(input, { candidates: 1 })

  assert.equal(partial.status, 'incomplete')
  assert.equal(partial.counts.evaluated, 1)
  assert.ok(partial.lightest.output >= input.manualDemand)
  assert.ok(partial.cheapest.cost > 11.4)
  let tick = 0
  const run = reactorRun(input, { now: () => tick++ })

  run.advance(1)
  run.cancel()
  assert.equal(run.outcome().result.status, 'incomplete')
  assert.equal(run.outcome().counts.evaluated, 1)
})

const saved = async (fixture, classId, peak, reactorId, output) => {
  if (!existsSync(fixture.file)) {
    console.log(`SKIP ${fixture.file} is not present`)
    return
  }

  const raw = new Database(fixture.file, { readonly: true, strict: true })
  const database = { query: async (sql, { replacements } = {}) => [replacements ? raw.query(sql).all(replacements) : raw.query(sql).all()] }
  const context = { GameID: fixture.gameId, RaceID: fixture.raceId }

  try {
    const held = await loadReactorCatalogue(database, context)
    const classes = await loadClassDesigns(database, context, { source: held.source })
    const shipClass = classes.find((row) => row.id === classId)

    check(`${fixture.file}: the smallest single held reactor covers the mounted recharge demand`, () => {
      const result = finish({ catalogue: held, shipClass, maxCount: 1 })

      assert.equal(result.request.demand.value, peak)
      assert.equal(result.request.power.output.value, output)
      assert.equal(result.lightest.entries[0].component.id, reactorId)
      assert.equal(result.lightest.coversPeak, true)
      assert.equal(result.cheapest.output, output)
      assert.equal(result.cheapest.entries[0].component.source.origin, 'imported')
      const reserved = finish({ catalogue: held, shipClass, maxCount: 1, reserve: 0.5 })
      const fitted = fitReactors(shipClass, result.lightest)

      assert.equal(fitted.power.demand.value, peak)
      assert.equal(fitted.power.output.value, output)
      assert.equal(fitted.power.spare.value, result.lightest.spare)
      assert.equal(fitted.power.shortfall, false)
      if (classId === 76214) {
        assert.equal(reserved.status, 'infeasible')
        const unloaded = finish({ catalogue: held, shipClass, maxCount: 1, manualDemand: 0 })

        assert.equal(fitReactors(shipClass, unloaded.lightest).power.shortfall, true)
      } else {
        assert.equal(reserved.cheapest.output, 75)
      }
    })
  } finally {
    raw.close()
  }
}

await saved(PLAYED, 76214, 63, 176262, 84.64)
await saved(FIXTURE, 63035, 1.25, 500420, 1.41)
console.log(`${passed} of ${checks} reactor package checks passed`)
