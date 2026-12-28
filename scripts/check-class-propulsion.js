import { classPropulsionBasis } from '../src/renderer/utilities/class-propulsion'
import { splitClasses } from '../src/renderer/utilities/design-data'
import assert from './lib/bounded-assert'

const engine = (id, count, power, fuelPerEph) => ({ classId: 1, count, engine: { id, sizeHS: 1, power, fuelPerEph, fuelPerHour: power * fuelPerEph } })
const mixed = [engine(1, 3, 3.75, 2), engine(2, 1, 5.5, 1)]
const saved = { id: 1, sizeHS: 20, enginePower: 16, fuelPerEph: 1, speed: 830, fuel: 112 }
const basis = (parts, changes = {}) => classPropulsionBasis(splitClasses([{ ...saved, ...changes }], parts)[1])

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

check('Mixed engines use the class rate only in the saved column', () => {
  const row = basis(mixed)
  assert.equal(row.mixed, true)
  assert.equal(row.savedBurn, 16)
  assert.equal(row.summedBurn, 28)
  assert.equal(row.summedEfficiency, 28 / 16.75)
  assert.equal(row.savedRangeKm, 20916000) // 7 hours at the saved 830 km/s
  assert.equal(row.summedRangeKm, 12052800) // 4 hours at 837 km/s
})

check('Power is cut after summing and speed still uses fractional EP', () => {
  const row = basis(mixed)
  assert.equal(row.summedPower, 16.75)
  assert.equal(row.truncatedPower, 16)
  assert.equal(row.powerMatches, true)
  assert.equal(row.summedSpeed, 837)
  assert.equal(basis(mixed, { enginePower: 16.75 }).powerMatches, true)
  assert.equal(basis(mixed, { enginePower: 17 }).powerMatches, false)
  assert.equal(basis([engine(1, 100, 0.29, 1)], { enginePower: 29, sizeHS: 110 }).powerMatches, true)
})

check('Engine and tank removals keep the jump drives within the remaining hull', () => {
  const parts = [...mixed, { classId: 1, count: 2, tank: { sizeHS: 0.5 } }, { classId: 1, count: 3, tank: { sizeHS: 1 } }, { classId: 1, count: 2, drive: { sizeHS: 2 } }]
  const row = basis(parts)
  assert.equal(row.tankCount, 5)
  assert.equal(row.driveCount, 2)
  assert.equal(row.otherHS, 8)
})

check('Modified engine uses its mounted figures even with no fuel', () => {
  const row = basis([{ classId: 1, count: 2, engine: { id: 3, sizeHS: 2, thrust: 1.75, power: 12, fuelPerEph: 1.25, fuelPerHour: 15 } }], { enginePower: 24, fuel: 0, fuelPerEph: 1.25 })
  assert.equal(row.mixed, false)
  assert.equal(row.summedBurn, 30)
  assert.equal(row.summedSpeed, 1200)
  assert.equal(row.summedRangeKm, 0)
  assert.equal(row.savedRangeKm, 0)
})

check('No engine gives no powered range even with fuel and a saved speed', () => {
  const row = basis([], { enginePower: 0, speed: 1, fuelPerEph: 0 })
  assert.equal(row.summedPower, 0)
  assert.equal(row.summedSpeed, null)
  assert.equal(row.summedEfficiency, null)
  assert.equal(row.summedRangeKm, null)
  assert.equal(row.savedRangeKm, null)
})

check('Missing engine rate does not become zero burn or invalidate the saved range', () => {
  const row = basis([engine(1, 1, 16, null)])
  assert.equal(row.summedBurn, null)
  assert.equal(row.summedEfficiency, null)
  assert.equal(row.summedRangeKm, null)
  assert.equal(row.savedRangeKm, 20916000)
  assert.equal(row.summedSpeed, 800)
})

check('Missing saved figures leave mounted engines measurable', () => {
  const row = basis(mixed, { enginePower: null, speed: null })
  assert.equal(row.powerMatches, null)
  assert.equal(row.savedBurn, null)
  assert.equal(row.savedRangeKm, null)
  assert.equal(row.summedRangeKm, 12052800)
  assert.equal(basis(mixed, { fuel: null }).summedRangeKm, null)
  assert.equal(basis(mixed, { fuel: null }).savedRangeKm, null)
})

console.log(`${passed} of ${checks} class propulsion checks passed`)
