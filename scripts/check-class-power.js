import { classPower } from '../src/renderer/utilities/class-power'
import { manualComponent, recomputedComponent } from '../src/renderer/utilities/design-data'
import { planReactor } from '../src/renderer/utilities/reactor-design'
import assert from './lib/bounded-assert'

const source = { gameId: 1, raceId: 2, openId: 3, campaignId: null, branchId: null }
const fitted = (id, quantities, powerDemand = 0, origin = source) => ({ id, name: String(id), type: { id }, source: { ...origin, origin: 'imported', pinned: true }, capabilities: ['powerDemand', ...Object.keys(quantities)], quantities, powerDemand })
const row = (component, count = 1) => ({ component, count })
const laser = fitted(15, { rechargeRate: 2.75 }, 16)
const reactor = fitted(18, { powerOutput: 2.79 })
const saved = { source, entries: [row(laser), row(reactor)], requiredPower: 2, reactorPower: 2 }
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

check('A laser with 16 power to recharge draws 2.75 each interval, leaving 0.04 even when both observations are 2', () => {
  const fit = classPower(saved)

  assert.deepEqual([fit.demand.value, fit.output.value, fit.spare.value, fit.shortfall], [2.75, 2.79, 0.04, false])
  assert.deepEqual(fit.observed, { requiredPower: 2, reactorPower: 2 })
  assert.deepEqual(fit.matches, { demand: 'truncated', output: 'truncated' })
  for (const result of [fit.output, fit.demand, fit.spare]) {
    assert.equal(result.status, 'confirmed')
    assert.equal(result.units, 'power per 5 s')
  }
})

check('Truncation never excuses rounding up or a different fractional observation', () => {
  const exact = classPower({ ...saved, requiredPower: 2.75, reactorPower: 2.79 })
  const wrong = classPower({ ...saved, requiredPower: 3, reactorPower: 2.7 })
  const absent = classPower({ ...saved, requiredPower: null, reactorPower: null })

  assert.deepEqual(exact.matches, { demand: 'exact', output: 'exact' })
  assert.deepEqual(wrong.matches, { demand: 'different', output: 'different' })
  assert.deepEqual(absent.matches, { demand: null, output: null })
  assert.equal(absent.spare.value, 0.04)
})

check('Three twin turrets at 40 per mount need 120, not six times 40 or three times the debt of 74', () => {
  const turret = fitted(30, { rechargeRate: 40 }, 74)
  const fit = classPower(saved, [row(turret, 3), row(fitted(18, { powerOutput: 39.36 }), 3)])

  assert.deepEqual([fit.demand.value, fit.output.value, fit.spare.value, fit.shortfall], [120, 118.08, -1.92, true])
  assert.equal(fit.spare.status, 'assumed')
  assert.deepEqual(fit.observed, { requiredPower: 2, reactorPower: 2 })
  assert.deepEqual(fit.matches, { demand: null, output: null })
  assert.equal(classPower(saved, saved.entries).demand.status, 'assumed')
})

check('All seven beam families count, but a shield recharge rate and a CIWS do not', () => {
  const beams = [15, 30, 34, 35, 36, 44, 45].map((id, i) => row(fitted(id, { rechargeRate: 2 ** i })))
  const fit = classPower(saved, [...beams, row(fitted(12, { rechargeRate: 433 })), row(fitted(51, { rechargeRate: 1 })), row(fitted(11, {}), 0.25)])

  assert.equal(fit.demand.value, 127)
  assert.equal(fit.spare.value, -127)
  assert.equal(fit.shortfall, true)
})

check('A zero-rate gun needs no power. Decimal equality of several reactor outputs gives no shortfall', () => {
  const zero = classPower(saved, [row(fitted(45, { rechargeRate: 0 }))])
  const exact = classPower(saved, [row(fitted(18, { powerOutput: 0.1 }), 3), row(fitted(35, { rechargeRate: 0.3 }))])

  for (const fit of [zero, exact]) {
    assert.equal(fit.spare.value, 0)
    assert.equal(fit.shortfall, false)
  }
})

check('No stored total can supply a missing or invalid weapon rate or certify a manual or recomputed one', () => {
  const manual = manualComponent({ id: 1, typeId: 34, powerDemand: 10 })
  const unverified = recomputedComponent({ id: 2, typeId: 15, quantities: { rechargeRate: 0 } }, { source, rule: 'component.recomputed' })
  const invalid = [null, -1, Infinity, NaN, 1e30].map((rechargeRate) => fitted(15, { rechargeRate }, 16))

  for (const component of [manual, unverified, ...invalid]) {
    const fit = classPower({ ...saved, entries: [row(component), row(reactor)] })

    assert.equal(fit.demand.status, 'unavailable')
    assert.equal(fit.demand.value, null)
    assert.equal(fit.matches.demand, null)
    assert.equal(fit.output.value, 2.79)
    assert.equal(fit.spare.value, null)
    assert.equal(fit.shortfall, null)
  }
})

check('Only calibrated proposals can add hypothetical reactor power. Unknown output leaves demand known', () => {
  const proposal = planReactor({ source, technology: { pick: { id: 1, name: 'Fission', info: 5 } }, boost: { pick: { id: 2, name: 'Boost', info: 1.2, info2: 10 } } }, { sizeHS: 0.6 })
  const proposed = classPower(saved, [row(laser), row(proposal.value)])

  assert.equal(proposed.output.value, 2.79)
  assert.equal(proposed.output.status, 'assumed')
  const unrelated = recomputedComponent({ id: 1, typeId: 18, quantities: { powerOutput: 100 } }, { source, rule: 'design.reactorProposal' })

  for (const component of [unrelated, fitted(18, { powerOutput: null }), manualComponent({ id: 2, typeId: 18 })]) {
    const fit = classPower(saved, [row(laser), row(component)])

    assert.equal(fit.demand.value, 2.75)
    assert.equal(fit.output.value, null)
    assert.equal(fit.shortfall, null)
  }
})

check('Missing saved rows, broken links, unknown types and bad counts cannot establish a balance', () => {
  for (const entries of [[], null, [row(null)], [row(fitted(999, {}))], [row(manualComponent({ id: 9 }))], ...[null, -1, 0.75, NaN].map((count) => [row(laser, count)])]) {
    const fit = classPower({ ...saved, entries })

    assert.equal(fit.demand.value, null)
    assert.equal(fit.output.value, null)
    assert.equal(fit.shortfall, null)
  }
  assert.equal(classPower(saved, []).spare.value, 0)
  assert.equal(classPower(saved, [row(null, 0), row(laser)]).demand.value, 2.75)
})

check('Foreign fittings invalidate the list even when the offending part is not a weapon', () => {
  for (const difference of [{ gameId: 2 }, { raceId: 3 }, { openId: 4 }]) {
    const foreign = fitted(12, {}, 0, { ...source, ...difference })
    const fit = classPower(saved, [...saved.entries, row(foreign)])

    assert.equal(fit.output.status, 'unavailable')
    assert.equal(fit.demand.status, 'unavailable')
    assert.equal(fit.shortfall, null)
  }
  const branch = (branchId) => row(fitted(18, { powerOutput: 10 }, 0, { ...source, branchId }))

  assert.equal(classPower(saved, [branch('a'), branch('b')]).output.value, null)
})

console.log(`${passed} of ${checks} checks passed`)
