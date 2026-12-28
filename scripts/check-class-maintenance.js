import { classMaintenance, engineeringRun, largestFirstRun } from '../src/renderer/utilities/class-maintenance'
import { manualComponent, recomputedComponent } from '../src/renderer/utilities/design-data'
import { annualFailureRate, averageRepairCost, classMaintenanceSupplies, maintenanceLifeSeries } from '../src/renderer/utilities/design-rules'
import assert from './lib/bounded-assert'

const source = { gameId: 1, raceId: 2, openId: 3 }
const part = (id, typeId, sizeHS, cost, quantities = {}, noMaintFailure = false, origin = source) => recomputedComponent({ id, typeId, sizeHS, cost, crew: 0, powerDemand: 0, quantities, flags: { noMaintFailure, military: typeId === 1 } }, { source: origin, rule: 'component.recomputed' })
const row = (component, count = 1, chanceToHit = null) => Object.freeze({ component, count, chanceToHit })
const armour = part(11, 11, 2, 10)
const core = part(1, 1, 95, 70)
const immune = part(2, 3, 1, 5, {}, true)
const spaces = part(3, 31, 1, 10, { engineeringHS: 2 })
const saved = Object.freeze({ source, commercial: false, maxDacRoll: 97, entries: Object.freeze([row(armour, 1.5, 0), row(core, 1, 95), row(immune, 1, 96), row(spaces, 1, 97)]) })
const bare = { source, commercial: false, maxDacRoll: 100, entries: [row(part(4, 1, 100, 100), 1, 100)] }
const engineer = part(5, 31, 1, 100, { engineeringHS: 4 })
const bay = part(6, 47, 0.5, 1, { maintenanceMSP: 100 }, true)
const search = { shipClass: bare, catalogue: [engineer, bay], maxParts: 2, targetYears: 2.2 }
const finish = (input, budget = { candidates: 1000 }) => {
  const run = engineeringRun(input, { budget })

  while (run.running) run.advance()
  const outcome = run.outcome()

  assert.equal(outcome.error, null)
  return outcome.result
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

check('Fractional armour adds hull and BP but no damage slice. Immune fittings take a slice without adding repair cost', () => {
  const fit = classMaintenance(saved)

  assert.equal(fit.totals.results.sizeHS.value, 100)
  assert.equal(fit.totals.results.cost.value, 100)
  assert.equal(fit.allocationMatches, true)
  assert.deepEqual(fit.allocation.value, { maxDacRoll: 97, chanceToHit: [0, 95, 96, 97] })
  assert.equal(fit.repair.value, 69.375)
  assert.equal(fit.afr.value, 100)
  assert.equal(fit.supplies.value, 25)
  assert.equal(fit.life.value.life, 0.36)
})

check('An extra engineering space changes class cost, roll and every dependent maintenance input', () => {
  const fit = classMaintenance(saved, [...saved.entries, row(spaces)])
  const inputs = { sizeHS: 101, cost: 110, engineeringValue: 4, storage: [] }
  const afr = annualFailureRate(inputs)
  const supplies = classMaintenanceSupplies(inputs)
  const repair = averageRepairCost({ components: [{ chanceToHit: 95, cost: 70, noMaintFailure: false }, { chanceToHit: 96, cost: 5, noMaintFailure: true }, { chanceToHit: 98, cost: 10, noMaintFailure: false }], maxDacRoll: 98 })

  assert.equal(fit.basis, 'hypothetical')
  assert.equal(fit.allocation.status, 'assumed')
  assert.deepEqual(fit.storedAllocation, { maxDacRoll: 97, chanceToHit: [0, 95, 96, 97] })
  assert.deepEqual(fit.allocation.value, { maxDacRoll: 98, chanceToHit: [0, 95, 96, 98] })
  assert.equal(fit.engineeringMsp.value, 54)
  assert.equal(fit.supplies.value, supplies.value)
  assert.equal(fit.afr.value, afr.value)
  assert.equal(fit.repair.value, repair.value)
  assert.deepEqual(fit.life.value, maintenanceLifeSeries({ commercial: false, baseFailureChance: afr.value, averageRepairCost: repair.value, maintSupplies: supplies.value }).value)
})

check('Zero engineering uses the flat rate and only storage. Repeated copies share one rounded slice and storage truncation', () => {
  const small = part(7, 47, 0.2, 1, { maintenanceMSP: 1.8 }, true)
  const fit = classMaintenance(saved, [row(core), row(spaces, 0), row(small), row(small), row(part(8, 47, 0.6, 2, { maintenanceMSP: 2.7 }, true))])

  assert.equal(fit.afr.value, 960)
  assert.equal(fit.engineeringMsp.status, 'unavailable')
  assert.equal(fit.storage.value, 5)
  assert.equal(fit.supplies.value, 5)
  assert.deepEqual(fit.allocation.value, { chanceToHit: [95, 96, 97], maxDacRoll: 97 })
  assert.equal(fit.repair.value, 70)
})

check('The stored threshold is an observation, never a repair input for the replacement list', () => {
  const altered = { ...saved, maxDacRoll: 121, entries: [row(immune, 1, 15), row(core, 1, 108), row(spaces, 1, 121)] }
  const fit = classMaintenance(altered, [altered.entries[2], altered.entries[1]])

  assert.equal(classMaintenance(altered).allocationMatches, false)
  assert.deepEqual(fit.storedAllocation.chanceToHit, [15, 108, 121])
  assert.deepEqual(fit.allocation.value.chanceToHit, [1, 96])
  assert.equal(fit.repair.value, 69.375)
})

check('A manual fitting can add size and BP but cannot supply a repair capability', () => {
  const manual = manualComponent({ id: 'm', typeId: 1, sizeHS: 1, cost: 12, flags: { noMaintFailure: false } })
  const fit = classMaintenance(saved, [...saved.entries, row(manual)])

  assert.equal(fit.totals.results.cost.value, 112)
  assert.equal(fit.allocation.value.maxDacRoll, 98)
  assert.equal(fit.repair.status, 'unavailable')
  assert.equal(fit.life.status, 'unavailable')
  assert.equal(finish({ ...search, entries: [row(core), row(manual)] }).status, 'incomplete')
})

check('Missing parts, missing repair flags and a replacement from another race never borrow the saved maintenance figures', () => {
  const missing = classMaintenance(saved, [...saved.entries, { component: null, componentId: 99, count: 1 }])

  for (const result of [missing.afr, missing.supplies, missing.allocation, missing.repair, missing.life]) assert.equal(result.status, 'unavailable')
  const unverified = part(9, 2, 5, 1, {}, null)
  const foreign = part(1, 1, 100, 10, {}, false, { ...source, raceId: 7 })

  assert.equal(classMaintenance(saved, [row(core), row(unverified), row(spaces)]).life.status, 'unavailable')
  assert.notEqual(classMaintenance(saved, [row(core), row(part(9, 2, 5, 1)), row(spaces)]).life.status, 'unavailable')
  assert.equal(classMaintenance(saved, [row(foreign)]).repair.status, 'unavailable')
  assert.equal(classMaintenance({ ...saved, commercial: true }).life.status, 'unavailable')
})

// 100 HS and 100 BP. One space alone gives 99 MSP and 51.005% AFR, short of 2.2 years. Storage alone buys at most 200 MSP at over 1,000% AFR. The mixed package gives 199 MSP and 51.51125% AFR. Two spaces work but take more room.
check('A mix of engineering and storage is the smallest of six packages in either catalogue order', () => {
  for (const catalogue of [[engineer, bay], [bay, engineer]]) {
    const result = finish({ ...search, catalogue, entries: [...bare.entries, row(bay, 10)] })

    assert.equal(result.status, 'optimal')
    assert.equal(result.counts.total, 6)
    assert.equal(result.counts.evaluated + result.counts.pruned, 6)
    assert.equal(result.package.sizeHS, 1.5)
    assert.equal(result.package.cost, 101)
    assert.deepEqual(result.package.picks.map(({ component, count }) => [component.id, count]).sort(), [[5, 1], [6, 1]])
    assert.equal(result.package.fit.supplies.value, 199)
    assert.equal(result.package.fit.life.value.life, 2.29)
    assert.equal(result.package.fit.basis, 'hypothetical')
  }
})

check('Equal space favours the lower BP package, even at the exact life threshold', () => {
  const cheaper = part(10, 31, 1, 80, { engineeringHS: 4 })
  const result = finish({ ...search, catalogue: [engineer, cheaper], targetYears: 1.37, maxParts: 1 })

  assert.equal(result.package.cost, 80)
  assert.equal(result.package.fit.life.value.life, 1.37)
})

check('Impossible bounds, unknown repair data, and an unfinished search give distinct outcomes', () => {
  const none = finish({ ...search, maxParts: 1 })
  const partial = finish(search, { candidates: 3 })
  const unknown = finish({ ...search, catalogue: [part(11, 31, 1, 10)] })

  assert.equal(none.status, 'infeasible')
  assert.equal(none.package, null)
  assert.equal(partial.status, 'incomplete')
  assert.equal(partial.counts.unexplored, 3)
  assert.equal(partial.package.sizeHS, 1.5)
  assert.equal(unknown.status, 'incomplete')
  assert.equal(unknown.package, null)
  assert.equal(unknown.unknown, 2)
})

check('A smaller unverified package makes a known feasible result provisional. A package from another race cannot win', () => {
  const unknown = part(12, 31, 0.1, 1)
  const foreign = part(13, 31, 0.1, 1, { engineeringHS: 40 }, false, { ...source, raceId: 7 })
  const held = finish({ ...search, catalogue: [engineer, unknown] })

  assert.equal(held.status, 'incomplete')
  assert.equal(held.package.sizeHS, 2)
  assert.equal(finish({ ...search, catalogue: [foreign] }).status, 'incomplete')
})

check('Cancelling a run preserves only the evaluated prefix, not an optimal result', () => {
  let tick = 0
  const run = engineeringRun(search, { now: () => tick++ })

  run.advance(1)
  run.cancel()
  const stopped = run.outcome()

  assert.equal(stopped.termination, 'cancelled')
  assert.equal(stopped.result.status, 'incomplete')
  assert.equal(stopped.counts.evaluated, 1)
  assert.equal(stopped.counts.unexplored, 5)
})

// The exact search tries all 126 packages of up to 5 parts and so gives the size to compare with.
check('The search by largest designs finds the size the exact search proves, and proves nothing itself', () => {
  const catalogue = [part(20, 31, 1, 10, { engineeringHS: 1 }), part(21, 31, 0.5, 5, { engineeringHS: 0.5 }), part(22, 47, 1, 4, { maintenanceMSP: 500 }, true), part(23, 47, 0.2, 0.8, { maintenanceMSP: 100 }, true)]
  const largestFirst = (input) => {
    const run = largestFirstRun({ ...search, catalogue, maxParts: 5, ...input })

    while (run.running) run.advance()
    assert.equal(run.outcome().error, null)
    return run.outcome().result
  }
  const sizes = [0.2, 0.5, 1, 1.5, 2, 3].map((targetYears) => {
    const exact = finish({ ...search, catalogue, maxParts: 5, targetYears })
    const found = largestFirst({ targetYears })

    assert.equal(exact.counts.total, 126)
    assert.equal(exact.status, 'optimal')
    assert.deepEqual([found.status, found.reason], ['incomplete', 'largestFirst'])
    assert.ok(found.package.fit.life.value.life >= targetYears)
    assert.ok(Math.abs(found.package.sizeHS - exact.package.sizeHS) < 1e-9, `${found.package.sizeHS} != ${exact.package.sizeHS}`)
    return exact.package.sizeHS
  })
  const none = largestFirst({ targetYears: 150 })
  const commercial = largestFirst({ entries: [row(recomputedComponent({ id: 24, typeId: 69, sizeHS: 100, cost: 100, crew: 0, powerDemand: 0, flags: { noMaintFailure: false, military: false } }, { source, rule: 'component.recomputed' }))], plannedDeployment: 12 })

  assert.ok(new Set(sizes).size > 2)
  assert.deepEqual([none.status, none.reason, none.package], ['incomplete', 'largestFirst', null])
  assert.equal(finish({ ...search, catalogue, maxParts: 5, targetYears: 150 }).status, 'infeasible')
  assert.deepEqual([commercial.status, commercial.reason], ['infeasible', 'commercial'])
})

console.log(`${passed} of ${checks} class maintenance checks passed`)
