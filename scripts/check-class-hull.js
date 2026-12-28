import { sizeClassHull } from '../src/renderer/utilities/class-hull'
import { classMaintenance } from '../src/renderer/utilities/class-maintenance'
import { manualComponent, recomputedComponent } from '../src/renderer/utilities/design-data'
import assert from './lib/bounded-assert'

const source = { gameId: 1, raceId: 2, openId: 3 }
const part = (id, typeId, sizeHS, cost, quantities = {}, origin = source) => recomputedComponent({ id, typeId, sizeHS, cost, quantities, crew: 0, powerDemand: 0, flags: { noMaintFailure: false } }, { source: origin, rule: 'component.recomputed' })
const row = (component, count = 1) => Object.freeze({ component, count })
const plate = part(11, 11, 1, 5, { armourRating: 4 })
const hull = part(1, 1, 100, 50)
const ship = Object.freeze({ source, sizeHS: 950, cost: 999, commercial: false, armourThickness: 1, entries: Object.freeze([row(hull), row(plate, 850)]) })
const near = (actual, expected) => assert.ok(Math.abs(actual - expected) < 1e-10, `${actual} != ${expected}`)
const unknown = (outcome, iterations) => {
  assert.equal(outcome.status, 'unresolved')
  assert.equal(outcome.iterations, iterations)
  assert.equal(outcome.result.status, 'unavailable')
  assert.equal(outcome.result.value, null)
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

// Independent roots by bisection: for bare B, final S, rating R, unit HS U and layers L, ((S - B) R / (U L))³ = 9 π S² / 16. The positive root above B gives the full count, not the truncated width.
check('A bare 100 HS overrides the saved hull and armour quantity', () => {
  const { status, result } = sizeClassHull(ship)

  assert.equal(status, 'resolved')
  near(result.value.sizeHS, 106.80386118286437)
  near(result.value.armourCount, 6.803861182864367)
  near(result.value.armourCost, 34.01930591432184)
  assert.equal(result.value.armourWidth, 27)
})

check('Two more layers change the hull and maintenance cost without enlarging the damage roll', () => {
  const { result } = sizeClassHull(ship, { layers: 3 })
  const maintenance = classMaintenance(ship, result.value.entries)

  assert.equal(result.status, 'assumed')
  assert.equal(result.value.armourWidth, 29)
  near(result.value.sizeHS, 122.34671002181385)
  near(result.value.armourCount, 22.34671002181385)
  near(result.value.cost, 50 + 5 * 22.34671002181385)
  near(maintenance.totals.results.sizeHS.value, 122.34671002181385)
  near(maintenance.totals.results.cost.value, 50 + 5 * 22.34671002181385)
  near(maintenance.afr.value, 1223.4671002181385)
  assert.equal(maintenance.allocation.value.maxDacRoll, 100)
})

check('Modified plating truncates the rating but keeps fractional HS and BP', () => {
  const armour = part(17, 11, 1.5, 2.5, { armourRating: 8.99 })
  const { value } = sizeClassHull(ship, { layers: 3, armour }).result

  assert.equal(value.armourWidth, 28)
  near(value.sizeHS, 116.19324611108219)
  near(value.armourHS, 16.19324611108219)
  near(value.armourCount, 10.795497407388126)
  near(value.armourCost, 26.988743518470315)
  near(value.cost, 76.98874351847032)
})

check('Layers and width clamp to one. Rating converts to decimal before truncation', () => {
  const armour = part(18, 11, 0.1, 2, { armourRating: 3.9999999999999996 })
  const { value } = sizeClassHull(ship, { entries: [row(part(4, 1, 0.01, 1))], armour, layers: 0 }).result

  assert.equal(value.layers, 1)
  assert.equal(value.armourWidth, 1)
  near(value.sizeHS, 0.011543821989724557)
  near(value.armourCount, 0.015438219897245566)
})

check('The first total counts towards the summary passes. A small hull needs more updates from bare size', () => {
  const light = part(5, 11, 0, 5, { armourRating: 1 })

  assert.equal(sizeClassHull(ship, { layers: 5, armour: light }).iterations, 14)
  const small = { entries: [row(part(6, 1, 1, 1)), row(part(7, 11, 1, 1, { armourRating: 1 }))] }

  unknown(sizeClassHull(ship, { ...small, maxPasses: 9 }), 9)
  near(sizeClassHull(ship, small).result.value.sizeHS, 4.09403421144242)
  unknown(sizeClassHull(ship, { maxPasses: 1 }), 1)
})

const heavy = part(20, 11, 1, 150, { armourRating: 270 })
const swinging = { ...ship, armourThickness: 36, entries: [row(part(21, 1, 466.2, 50)), row(heavy)] }

check('An armour count whose last digit swings between two values is settled', () => {
  const counts = []
  const watched = sizeClassHull(swinging, {
    quarters: ({ entries }) => {
      counts.push(entries.find(({ component }) => component === heavy)?.count)

      return []
    },
  })
  const { status, iterations, result } = sizeClassHull(swinging)

  // Bisection of S = 466.2 + 36 / 4 / 270 × 4π (3 S / 4π)^(2/3).
  assert.equal(status, 'resolved')
  near(result.value.sizeHS, 476.02768001538766)
  assert.equal(result.value.armourWidth, 73)
  assert.equal(iterations, 107)
  assert.equal(watched.status, 'resolved')
  assert.ok(counts.at(-1) !== counts.at(-2) && counts.at(-1) === counts.at(-3), 'the case still swings')
})

check('A drive that follows the swinging armour count keeps the hull unresolved', () => {
  const drives = [100, 200].map((jumpCapacityHS) => [row(part(16, 16, 0, 0, { jumpCapacityHS }))])
  const jumpDrive = ({ entries }) => drives[entries.find(({ component }) => component === heavy)?.count === 9.8276800153877 ? 0 : 1]

  unknown(sizeClassHull(swinging, { jumpDrive, maxPasses: 140 }), 140)
})

const drive = part(16, 16, 6, 10, { jumpCapacityHS: 120 })
const berth = part(2, 2, 2, 3, { crewHoused: 10 })
const old = { ...ship, entries: [...ship.entries, row(drive, 12), row(berth, 14)] }

check('Jump drive and quarters replace their originals and react to each other on successive passes', () => {
  const jumpDrive = ({ sizeHS }) => sizeHS < 105 ? [row(part(15, 16, 1, 1))] : [row(drive)]
  const quarters = ({ entries }) => [row(berth, entries.some(({ component }) => component === drive) ? 2 : 1)]
  const { value } = sizeClassHull(old, { jumpDrive, quarters }).result

  near(value.sizeHS, 117.24016428373093)
  near(value.cost, 102.20082141865467)
  assert.equal(value.armourWidth, 28)
  assert.deepEqual(value.entries.filter(({ component }) => component.type.id !== 11), [row(hull), row(drive), row(berth, 2)])
})

check('A cloak replaces the saved one, grows with the hull that carries it and is seen by the quarters', () => {
  const cloakOf = (sizeHS) => part(`cloak ${sizeHS}`, 46, sizeHS, sizeHS, { cloakCapacityHS: sizeHS * 6 })
  const cloaked = { ...ship, entries: [...ship.entries, row(cloakOf(90))] }
  const cloak = ({ sizeHS }) => [row(cloakOf(Math.ceil(sizeHS / 6)))]
  const quarters = ({ entries }) => [row(berth, entries.some(({ component }) => component.type.id === 46) ? 2 : 1)]
  const { value } = sizeClassHull(cloaked, { cloak, quarters }).result
  // 100 HS and two berths of 2 HS. A cloak of 22 HS covers 132 but the hull is 133.91. One of 23 HS covers 138 and the hull is 134.95, the root of S = 127 + π (3 S / 4π)^(2/3) / 4.
  const fitted = value.entries.filter(({ component }) => component.type.id === 46)

  near(value.sizeHS, 134.95213952326486)
  assert.deepEqual(fitted.map(({ component, count }) => [component.size.value, count]), [[23, 1]])
  near(value.cost, 50 + 23 + 6 + value.armourCost)
  unknown(sizeClassHull(cloaked, { cloak: () => null }), 1)
  unknown(sizeClassHull(cloaked, { cloak: () => [row(berth)] }), 1)
})

check('A cycle in jump capacity does not settle even when HS and BP stay fixed', () => {
  const jumpDrive = ({ entries }) => {
    const fitted = entries.find(({ component }) => component.type.id === 16)
    const jumpCapacityHS = fitted?.component.quantities.jumpCapacityHS === 120 ? 130 : 120

    return [row(part(16, 16, 6, 10, { jumpCapacityHS }))]
  }

  unknown(sizeClassHull(ship, { jumpDrive, maxPasses: 40 }), 40)
})

check('Growing quarters and missing or wrong replacement designs leave no finished hull', () => {
  unknown(sizeClassHull(old, { quarters: ({ sizeHS }) => [row(berth, Math.ceil(sizeHS))], maxPasses: 12 }), 12)
  unknown(sizeClassHull(old, { quarters: () => null }), 1)
  unknown(sizeClassHull(old, { jumpDrive: () => [row(berth)] }), 1)
  unknown(sizeClassHull(old, { jumpDrive: () => [row(part(19, 16, 1, 3, {}, { ...source, raceId: 7 }))] }), 1)
})

check('A missing armour rating, broken link or unknown component cost is not zero', () => {
  unknown(sizeClassHull(ship, { armour: part(13, 11, 1, 1) }), 0)
  unknown(sizeClassHull(ship, { armour: part(14, 11, 1, 1, { armourRating: 0.99 }) }), 0)
  unknown(sizeClassHull(ship, { entries: [row(hull)] }), 0)
  unknown(sizeClassHull(ship, { entries: [...ship.entries, row(null)] }), 0)
  unknown(sizeClassHull(ship, { entries: [...ship.entries, row(manualComponent({ id: 'm', sizeHS: 1 }))] }), 0)
})

console.log(`${passed} of ${checks} checks passed`)
