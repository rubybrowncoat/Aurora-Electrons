import { classCrew } from '../src/renderer/utilities/class-crew'
import { manualComponent, recomputedComponent } from '../src/renderer/utilities/design-data'
import assert from './lib/bounded-assert'

const source = { gameId: 1, raceId: 2, openId: 3 }
const part = (id, crew, typeId = 1, quantities = {}, origin = source) => recomputedComponent({ id, typeId, sizeHS: 1, crew, quantities }, { source: origin, rule: 'component.recomputed' })
const row = (component, count = 1) => Object.freeze({ component, count })
const saved = Object.freeze({ source, specialNprId: 0, crewDesignEfficiency: 0.75, raceCrewDesignEfficiency: 0.5, plannedDeployment: 8, entries: Object.freeze([row(part(1, 3), 3), row(part(2, 1))]) })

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

check('A deployment edit halves the combined crew of 9 and 1, then applies the race’s efficiency to five berths', () => {
  const short = classCrew(saved, { plannedDeployment: 0.375 })
  const original = classCrew(saved)

  assert.equal(short.crew.value, 5)
  assert.equal(short.crew.status, 'assumed')
  assert.equal(short.effectiveEfficiency, 0.5)
  assert.equal(short.quarters.value, 3.60562392576852)
  assert.equal(short.quarters.status, 'assumed')
  assert.equal(original.crew.value, 10)
  assert.equal(original.crew.status, 'confirmed')
  assert.equal(original.effectiveEfficiency, 0.75)
  assert.equal(original.quarters.value, 15)
  assert.equal(original.crew.units, 'crew')
  assert.equal(original.quarters.units, 't')
})

check('At three months the class keeps ten crew. Just below, nine need accommodation at the race’s efficiency', () => {
  const exact = classCrew(saved, { plannedDeployment: 3 })
  const below = classCrew(saved, { plannedDeployment: 2.99999999999999 })

  assert.equal(exact.shortDeployment, false)
  assert.equal(exact.crew.value, 10)
  assert.equal(exact.quarters.value, 10.816871777305575)
  assert.equal(below.shortDeployment, true)
  assert.equal(below.crew.value, 9)
  assert.equal(below.quarters.value, 6.49012306638335)
})

check('The root ratio for 0.192 months keeps four of ten crew at the floor boundary', () => {
  assert.equal(classCrew(saved, { plannedDeployment: 0.192 }).crew.value, 4)
})

check('A 540 crew design at 1.5 months needs 428 crew and converts the full accommodation figure before efficiency', () => {
  const fit = classCrew(saved, { entries: [row(part(3, 180), 3)], plannedDeployment: 1.5 })

  assert.equal(fit.crew.value, 428)
  assert.equal(fit.quarters.value, 308.6414080457855)
})

check('Both crew minima are one. Only ordinary deployment imposes a minimum ton of quarters', () => {
  const zero = classCrew(saved, { plannedDeployment: 0 })
  const ordinary = classCrew({ ...saved, crewDesignEfficiency: 0.25 }, { entries: [row(part(4, 0))] })

  assert.equal(zero.crew.value, 1)
  assert.equal(zero.quarters.value, 0.721124785153705)
  assert.equal(ordinary.crew.value, 1)
  assert.equal(ordinary.quarters.value, 1)
})

check('Modified armour contributes whole crew per line before short deployment scaling', () => {
  const entries = [row(part(5, 5, 11), 0.75), row(part(6, 3, 11), 0.5), row(part(7, 1))]

  assert.equal(classCrew(saved, { entries }).crew.value, 5)
  assert.equal(classCrew(saved, { entries, plannedDeployment: 0.375 }).crew.value, 2)
})

check('Hangars contribute 3.5 and 2.5 flight berths together after reducing the ship’s own crew', () => {
  const entries = [row(part(8, 3, 43, { hangarHS: 1.75 }), 2), row(part(9, 2, 58, { hangarHS: 2.5 }))]
  const fit = classCrew(saved, { entries, plannedDeployment: 0.375 })

  assert.equal(fit.crew.value, 4)
  assert.equal(fit.flightCrewBerths, 6)
  assert.equal(fit.peopleToHouse, 10)
  assert.equal(fit.quarters.value, 7.21124785153705)
})

check('A manual fitting can supply crew but cannot silently supply hangar capacity', () => {
  const component = manualComponent({ id: 10, typeId: 43, crew: 4 })
  const fit = classCrew(saved, { entries: [...saved.entries, row(component)] })

  assert.equal(fit.crew.value, 14)
  assert.equal(fit.crew.status, 'assumed')
  assert.equal(fit.flightCrewBerths, null)
  assert.equal(fit.peopleToHouse, null)
  assert.equal(fit.quarters.value, null)
})

check('An unknown manual crew, a broken link or a foreign part blocks both totals unless removed', () => {
  const manual = manualComponent({ id: 11, typeId: 1 })
  const foreign = part(12, 4, 1, {}, { ...source, raceId: 4 })

  for (const component of [manual, null, foreign]) {
    const fit = classCrew(saved, { entries: [...saved.entries, row(component)] })

    assert.equal(fit.crew.value, null)
    assert.equal(fit.peopleToHouse, null)
    assert.equal(fit.quarters.value, null)
    assert.equal(fit.shortDeployment, false)
    assert.equal(classCrew(saved, { entries: [...saved.entries, row(component, 0)] }).quarters.value, 15)
  }
})

check('Missing deployment leaves the classification clause and both totals unknown', () => {
  const fit = classCrew(saved, { plannedDeployment: null })

  assert.equal(fit.shortDeployment, null)
  assert.equal(fit.effectiveEfficiency, null)
  assert.equal(fit.crew.value, null)
  assert.equal(fit.quarters.value, null)
})

check('Only the applicable efficiency is required, and only for quarters', () => {
  const noRace = { ...saved, raceCrewDesignEfficiency: null }
  const noClass = { ...saved, crewDesignEfficiency: null }
  const short = { plannedDeployment: 0.375 }

  assert.equal(classCrew(noRace, short).crew.value, 5)
  assert.equal(classCrew(noRace, short).peopleToHouse, 5)
  assert.equal(classCrew(noRace, short).quarters.value, null)
  assert.equal(classCrew(noRace).quarters.value, 15)
  assert.equal(classCrew(noClass).quarters.value, null)
  assert.equal(classCrew(noClass, short).quarters.value, 3.60562392576852)
})

check('Swarm classes retain crew without ordinary quarters demand', () => {
  const swarm = classCrew({ ...saved, specialNprId: 2 })

  assert.equal(swarm.crew.value, 10)
  assert.equal(swarm.quarters.value, null)
  assert.equal(swarm.flightCrewBerths, null)
  assert.equal(swarm.effectiveEfficiency, null)
})

console.log(`${passed} of ${checks} class crew checks passed`)
