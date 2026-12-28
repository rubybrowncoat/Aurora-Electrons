/*
  Checks the military or commercial status of a ship class (utilities/class-classification.js) against the flag the saves store for every class of every race in LINE_SAVE_FILES, its reasons against the four conditions counted in SQL, and the effect of single edits on hand-made fits.

  bun scripts/check-classification.js

  A save that is not present is reported as skipped. The hand-made fits need no save.
*/
import fs from 'fs'
import path from 'path'
import { Database } from 'bun:sqlite'
import { classifyClass } from '../src/renderer/utilities/class-classification'
import { classMaintenance, engineeringRun } from '../src/renderer/utilities/class-maintenance'
import { loadClassDesigns, manualComponent, recomputedComponent } from '../src/renderer/utilities/design-data'
import { yardEligibility } from '../src/renderer/utilities/refits'
import assert from './lib/bounded-assert'
import { LINE_SAVE_FILES } from './lib/fixtures'

const source = { gameId: 1, raceId: 2, openId: 3 }
const part = (id, typeId, sizeHS, military, quantities = {}) => recomputedComponent({ id, name: `Part ${id}`, typeId, sizeHS, cost: 10, crew: 0, powerDemand: 0, quantities, flags: { noMaintFailure: false, military } }, { source, rule: 'component.recomputed' })
const row = (component, count = 1) => Object.freeze({ component, count })
const civilEngine = row(part(1, 1, 25, false))
const navalEngine = row(part(2, 1, 25, true))
const engineering = row(part(3, 31, 1, false, { engineeringHS: 1 }))
const small = part(4, 31, 0.1, false, { engineeringHS: 0.1 })
const freighter = Object.freeze({ source, commercial: true, plannedDeployment: 3, entries: Object.freeze([civilEngine, engineering]) })
const clauses = ({ reasons }) => reasons.map(({ clause }) => clause)
const figures = ({ reasons }) => reasons.map(({ clause, figure, limit, entries }) => [clause, figure, limit, entries])

let checks = 0
let passed = 0
const check = async (name, test) => {
  checks++
  try {
    await test()
    passed++
  } catch (error) {
    console.error(`FAIL ${name}`, error)
    process.exitCode = 1
  }
}

await check('A commercial engine, 1 HS of engineering and 3 months are commercial. A military engine is the one named row', () => {
  const saved = classifyClass(freighter)
  const refitted = classifyClass(freighter, { entries: [navalEngine, engineering] })

  assert.deepEqual([saved.status, saved.commercial, saved.stored.value, saved.differs, saved.reasons], ['commercial', true, 'commercial', false, []])
  assert.deepEqual([refitted.status, refitted.commercial, refitted.result.status, refitted.stored.value, refitted.differs], ['military', false, 'assumed', 'commercial', true])
  assert.deepEqual(figures(refitted), [['militaryComponent', 1, 0, [navalEngine]]])
})

await check('Ten small engineering spaces reach 1 HS exactly. Nine fall short', () => {
  const nine = row(small, 9)

  assert.equal(classifyClass(freighter, { entries: [civilEngine, ...Array.from({ length: 10 }, () => row(small))] }).status, 'commercial')
  assert.deepEqual(figures(classifyClass(freighter, { entries: [civilEngine, nine] })), [['engineering', 0.9, 1, [nine]]])
  assert.deepEqual(figures(classifyClass(freighter, { entries: [civilEngine] })), [['engineering', 0, 1, []]])
})

await check('A deployment below 3 months is military on its own', () => {
  assert.deepEqual(figures(classifyClass(freighter, { plannedDeployment: 2.9 })), [['deployment', 2.9, 3, []]])
})

await check('Thermal, EM and active sensors over 1 HS are military even when flagged commercial. Fire controls and 1 HS sensors are not', () => {
  for (const type of [8, 41, 24]) {
    const large = row(part(5, type, 1.1, false))

    assert.deepEqual(figures(classifyClass(freighter, { entries: [...freighter.entries, large] })), [['sensorSize', 1.1, 1, [large]]])
    assert.equal(classifyClass(freighter, { entries: [...freighter.entries, row(part(6, type, 1, false))] }).status, 'commercial')
  }
  assert.equal(classifyClass(freighter, { entries: [...freighter.entries, row(part(7, 25, 4, false))] }).status, 'commercial')
})

await check('A row with a count of 0 is not fitted. Fractional counts add up exactly', () => {
  assert.equal(classifyClass(freighter, { entries: [...freighter.entries, row(navalEngine.component, 0)] }).status, 'commercial')
  assert.equal(classifyClass(freighter, { entries: [row(navalEngine.component, 0)] }).status, 'unavailable')
  const plating = part(8, 11, 1, true)

  assert.equal(classifyClass(freighter, { entries: [...freighter.entries, row(plating, 0.1), row(plating, 0.2)] }).reasons[0].figure, 0.3)
})

await check('A manual part without its flag, its type or its engineering space never gives a commercial class', () => {
  const unknown = (component, entries = freighter.entries) => {
    const outcome = classifyClass(freighter, { entries: [...entries, row(component)] })

    assert.deepEqual([outcome.status, outcome.commercial, outcome.result.value, outcome.differs, outcome.missing.length], ['unavailable', null, null, null, 1])
  }

  unknown(manualComponent({ id: 'a', typeId: 4, sizeHS: 1 }))
  unknown(manualComponent({ id: 'b', sizeHS: 2, flags: { military: false } }))
  unknown(manualComponent({ id: 'c', typeId: 31, sizeHS: 1, flags: { military: false } }), [civilEngine])
  unknown(null)
  const decided = classifyClass(freighter, { entries: [navalEngine, engineering, row(manualComponent({ id: 'd', typeId: 4, sizeHS: 1 }))] })

  assert.deepEqual([decided.status, clauses(decided), decided.missing.length], ['military', ['militaryComponent'], 1])
  assert.equal(classifyClass(freighter, { plannedDeployment: null }).status, 'unavailable')
})

await check('A class with no component rows has no status and keeps its stored flag', () => {
  const outcome = classifyClass({ ...freighter, entries: [] })

  assert.deepEqual([outcome.status, outcome.result.status, outcome.stored.value, outcome.differs], ['unavailable', 'unavailable', 'commercial', null])
})

await check('An edit decides maintenance life and the commercial yard by the new status, not the stored flag', () => {
  const life = (entries, options) => classMaintenance(freighter, entries, options).life.value
  const yard = { type: 2, slipways: 1, tasks: 0, capacity: 10000 }
  const repair = (entries) => yardEligibility(yard, { id: 1, name: 'Freighter', sizeHS: 26, commercial: classifyClass(freighter, { entries }).commercial }, 'repair').state

  assert.equal(life(), null)
  assert.ok(life([navalEngine, engineering]).life > 0)
  assert.ok(life(undefined, { plannedDeployment: 1 }).life > 0)
  assert.equal(classMaintenance({ ...freighter, commercial: false }, freighter.entries).life.value, null)
  assert.equal(repair(freighter.entries), 'capable')
  assert.equal(repair([navalEngine, engineering]), 'ineligible')
  assert.equal(repair([civilEngine, engineering, row(manualComponent({ id: 'e', typeId: 4, sizeHS: 1 }))]), 'unknown')
})

const search = (entries, catalogue, maxParts = 1, candidates = 10) => {
  const run = engineeringRun({ shipClass: freighter, entries, catalogue, maxParts, targetYears: 0.01 }, { budget: { candidates } })

  while (run.running) run.advance()
  assert.equal(run.outcome().error, null)
  return run.outcome().result
}
const summary = ({ status, reason, package: chosen, unknown, counts }) => [status, reason, chosen && chosen.fit.classification.status, unknown, counts.commercial, counts.engineeringShortfall]

await check('Commercial packages are counted apart and end infeasible with a reason, even when the budget stops the search', () => {
  assert.deepEqual(summary(search([navalEngine], [engineering.component])), ['optimal', null, 'military', 0, 0, 0])
  assert.deepEqual(summary(search([civilEngine], [engineering.component], 3)), ['infeasible', 'commercial', null, 0, 3, 1])
  assert.deepEqual(summary(search([civilEngine], [engineering.component], 3, 2)), ['infeasible', 'commercial', null, 0, 1, 1])
})

await check('A package short of 1 HS never wins on a hull that would otherwise be commercial. An unknown flag leaves the search open', () => {
  const bay = (id, military) => part(id, 47, 0.5, military, { maintenanceMSP: 10000 })

  assert.ok(classMaintenance(freighter, [civilEngine, row(bay(9, false))]).life.value.life > 0.01)
  assert.deepEqual(summary(search([civilEngine], [bay(9, false)])), ['infeasible', 'engineeringShortfall', null, 0, 0, 2])
  assert.deepEqual(summary(search([civilEngine], [bay(9, false), bay(10, true)])), ['optimal', null, 'military', 0, 0, 2])
  assert.deepEqual(summary(search([row(part(1, 1, 25, null))], [bay(9, false)])), ['incomplete', null, null, 2, 0, 0])
})

// The four conditions in SQL, rounded so that a float sum of tenths does not fall short of 1.
const CONDITIONS = 'select s.GameID, s.RaceID, s.ShipClassID as id, s.Commercial as commercial, s.PlannedDeployment < 3 as deployment, count(p.ComponentID) as mounted, sum(c.MilitarySystem = 1) as military, sum(c.ComponentTypeID in (8, 24, 41) and c.Size > 1) as sensors, round(coalesce(sum(case when c.ComponentTypeID = 31 then c.ComponentValue * p.NumComponent end), 0), 9) < 1 as engineering from FCT_ShipClass s left join FCT_ClassComponent p on p.ClassID = s.ShipClassID and p.GameID = s.GameID left join FCT_ShipDesignComponents c on c.SDComponentID = p.ComponentID and c.GameID in (0, s.GameID) group by s.GameID, s.RaceID, s.ShipClassID'

let classes = 0
let military = 0
const alone = {}

for (const file of LINE_SAVE_FILES) {
  const full = path.resolve(import.meta.dir, '..', 'saves', file)

  if (!fs.existsSync(full)) {
    console.log(`SKIP ${file} is not present`)
    continue
  }

  await check(`Every class of ${file} has its stored flag and the reasons SQL counts`, async () => {
    const saved = new Database(full, { readonly: true })
    const database = { query: async (sql, { replacements = {} } = {}) => [saved.query(sql).all(Object.fromEntries(Object.entries(replacements).map(([name, value]) => [`:${name}`, value])))] }

    try {
      const expected = new Map(saved.query(CONDITIONS).all().map((stored) => [stored.id, stored]))
      const differences = []
      let read = 0

      for (const { GameID, RaceID } of saved.query('select distinct GameID, RaceID from FCT_ShipClass').all()) {
        for (const shipClass of await loadClassDesigns(database, { GameID, RaceID })) {
          const outcome = classifyClass(shipClass)
          const stored = expected.get(shipClass.id)
          const reasons = [['militaryComponent', stored.military], ['deployment', stored.deployment], ['sensorSize', stored.sensors], ['engineering', stored.engineering]].filter(([, fires]) => fires).map(([clause]) => clause)
          const agrees = stored.mounted ? outcome.commercial === Boolean(stored.commercial) && outcome.result.status === 'confirmed' && clauses(outcome).join() === reasons.join() : outcome.status === 'unavailable'

          read++
          if (outcome.status === 'military') military++
          if (reasons.length === 1) alone[reasons[0]] = (alone[reasons[0]] || 0) + 1
          if (!agrees) differences.push([shipClass.id, shipClass.name, stored, outcome.status, clauses(outcome), outcome.missing])
        }
      }

      classes += read
      assert.equal(read, expected.size)
      assert.ok(read > 0)
      assert.deepEqual(differences, [])
    } finally {
      saved.close()
    }
  })
}

console.log(`${classes} saved classes, ${military} military; classes with a single reason: ${JSON.stringify(alone)}`)
console.log(`${passed} of ${checks} classification checks passed`)
