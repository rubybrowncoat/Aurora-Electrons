/*
  Checks the fuel and sensor sweeps of the Class Planner (src/renderer/utilities/class-sweeps.js) on the class Czech Republic (76214) of the played save. The page is checked by check-class-sweeps-browser.js.

  bun scripts/check-class-sweeps.js

  The oracle takes nothing from the sweep. The points are a plain loop over whole numbers. The tanks are found by trying every count of every tank of the save and keeping the least HS, then BP, then tanks. The class is worked out from the SQL rows of its components:
  - The parts outside the swept family, the package, and quarters of 50, 10, 5 and 2 t taken from the largest down for crew x months^(1/3) x efficiency. From 5 t of demand up the 2 t design is not used.
  - Armour by bisection of S = bare + layers x surface(S) / 4 / rating.
  - Speed = power / S x 1,000 cut to a whole number. Endurance = litres / (power x consumption). Range = speed x endurance.
  - Failure rate = S / 2 x S x 0.04 / engineering HS. The maintenance life has no oracle here: check-class-plan.js works it out by hand, and the parts of every point are compared with the rows.

  Reads the save read-only. Prints `N of N class sweep checks passed`; exit code 1 when a check fails.
*/
import path from 'node:path'
import { Database } from 'bun:sqlite'
import { evaluatePlan, loadPlanContext, planOf } from '../src/renderer/utilities/class-plan'
import { MAX_SWEEP_POINTS, SWEEP_FAMILY, classSweepDomain, classSweepRun, judgeSweep, sweepColumns, sweepContext, sweepCsv, sweepProblem, sweepSensors } from '../src/renderer/utilities/class-sweeps'
import { emptyBrief, withField } from '../src/renderer/utilities/mission-briefs'
import assert from './lib/bounded-assert'
import { PLAYED } from './lib/fixtures'

const CLASS = 76214
const { FUEL, SENSORS } = SWEEP_FAMILY

let checks = 0
let passed = 0
const check = async (name, test) => {
  checks++
  try {
    await test()
    passed++
    console.log(`PASS  ${name}`)
  } catch (error) {
    console.error(`FAIL  ${name}: ${error.message}`)
    process.exitCode = 1
  }
}

const closeTo = (actual, expected, what, tolerance = 1e-9) => assert.ok(typeof actual === 'number' && Math.abs(actual - expected) <= tolerance * Math.max(1, Math.abs(expected)), `${what}: ${actual} != ${expected}`)

const saved = new Database(path.resolve(import.meta.dir, '..', PLAYED.file), { readonly: true })
const database = { query: async (sql, { replacements = {} } = {}) => [saved.query(sql).all(Object.fromEntries(Object.entries(replacements).map(([name, value]) => [`:${name}`, value])))] }
const context = await loadPlanContext(database, { GameID: PLAYED.gameId, RaceID: PLAYED.raceId })
const plan = planOf(context.classById.get(CLASS))
const evaluation = evaluatePlan(plan, context)

// ---- The oracle ----

const row = saved.query('select * from FCT_ShipClass where ShipClassID = ?').get(CLASS)
const parts = saved.query('select c.*, p.NumComponent from FCT_ClassComponent p inner join FCT_ShipDesignComponents c on c.SDComponentID = p.ComponentID where p.ClassID = ?').all(CLASS)
const held = (type) => saved.query('select c.* from FCT_ShipDesignComponents c inner join FCT_RaceTech t on t.TechID = c.SDComponentID where t.RaceID = ? and t.GameID = ? and t.Obsolete = 0 and c.ComponentTypeID = ? order by c.ComponentValue desc').all(PLAYED.raceId, PLAYED.gameId, type)
const plate = parts.find(({ ComponentTypeID }) => ComponentTypeID === 11)
const engine = parts.find(({ ComponentTypeID }) => ComponentTypeID === 1)
const quarters = saved.query('select * from FCT_ShipDesignComponents where ComponentTypeID = 2 and GameID in (0, ?) order by ComponentValue desc').all(PLAYED.gameId)
const sum = (rows, of) => rows.reduce((total, item) => total + of(item) * item.NumComponent, 0)

const housing = (demand) => {
  const offered = demand < 5 ? quarters : quarters.filter(({ Cost }) => Cost >= 1)
  let left = demand

  return offered.map((design, index) => {
    const last = index === offered.length - 1
    const count = last ? Math.ceil(left / design.ComponentValue) : Math.floor(left / design.ComponentValue)

    left -= count * design.ComponentValue

    return { ...design, NumComponent: count }
  })
}

const classWith = (isSwept, swept) => {
  const fitted = [...parts.filter((part) => ![2, 11].includes(part.ComponentTypeID) && !isSwept(part)), ...swept]
  const crew = sum(fitted, ({ Crew }) => Crew)
  const all = [...fitted, ...housing(crew * row.PlannedDeployment ** (1 / 3) * row.CrewDesignEfficiency)]
  const bare = sum(all, ({ Size }) => Size)
  let low = bare
  let high = bare * 5

  for (let step = 0; step < 200; step++) {
    const middle = (low + high) / 2

    if (bare + row.ArmourThickness * Math.PI * (middle * 0.75 / Math.PI) ** (2 / 3) / plate.ComponentValue > middle) low = middle
    else high = middle
  }

  const power = engine.ComponentValue * engine.NumComponent
  const speedKmS = Math.trunc(power / low * 1000)
  const enduranceHours = sum(all.filter(({ ComponentTypeID }) => ComponentTypeID === 3), ({ ComponentValue }) => ComponentValue) / (power * engine.FuelEfficiency)

  return { sizeHS: low, costBP: sum(all, ({ Cost }) => Cost) + (low - bare) / plate.Size * plate.Cost, crew, speedKmS, enduranceHours, rangeKm: speedKmS * enduranceHours * 3600, failureRate: low / 2 * low * 0.04 / sum(parts.filter(({ ComponentTypeID }) => ComponentTypeID === 31), ({ ComponentValue }) => ComponentValue) }
}

// Every count of every tank up to the first that covers the rest on its own; the last tank covers what is left.
const lightestTanks = (litres, tanks) => {
  let best = null
  const counts = tanks.map(() => 0)
  const visit = (index, left, micro, cents, number) => {
    const { ComponentValue, Size, Cost } = tanks[index]
    const enough = Math.max(0, Math.ceil(left / ComponentValue))

    for (let count = index === tanks.length - 1 ? enough : 0; count <= enough; count++) {
      const next = [micro + Math.round(Size * 1e6) * count, cents + Math.round(Cost * 100) * count, number + count]

      counts[index] = count
      if (index < tanks.length - 1) visit(index + 1, left - count * ComponentValue, ...next)
      else if (!best || next[0] < best.key[0] || (next[0] === best.key[0] && (next[1] < best.key[1] || (next[1] === best.key[1] && next[2] < best.key[2])))) best = { key: next, counts: [...counts] }
    }
    counts[index] = 0
  }

  visit(0, litres, 0, 0, 0)

  return tanks.map((tank, index) => ({ ...tank, NumComponent: best.counts[index] })).filter(({ NumComponent }) => NumComponent)
}

const numbers = (min, max, step) => Array.from({ length: Math.floor((max - min) / step) + 1 }, (_item, index) => min + index * step)
const range = (min, max, step) => ({ min: String(min), max: String(max), step: String(step) })
const finish = (run) => {
  while (run.running) run.advance()

  return run.outcome()
}
const sweepOf = (family, given, sensor = null) => ({ family, plan, context, sensor, domain: classSweepDomain(family, given) })

const sameClass = (point, expected, what) => {
  assert.strictEqual(point.evaluation.status, 'resolved')
  for (const [key, value] of Object.entries(expected)) closeTo(point.evaluation.figures[key].value, value, `${what} ${key}`)
}
const byId = (list) => list.map(({ id, count }) => [id, count]).sort(([a], [b]) => a - b)
const idsOf = (rows) => byId(rows.map(({ SDComponentID, NumComponent }) => ({ id: SDComponentID, count: NumComponent })))
// The rows a plan lists beside the swept family: never armour or crew quarters.
const others = (isSwept) => parts.filter((part) => ![2, 11].includes(part.ComponentTypeID) && !isSwept(part))
// The records of a CSV by the names of its header.
const recordsOf = (csv) => {
  const [header, ...lines] = csv.split('\n').map((line) => [...line.matchAll(/("(?:[^"]|"")*"|[^,]*)(?:,|$)/g)].map(([, cell]) => cell.replace(/^"|"$/g, '').replace(/""/g, '"')))

  return lines.map((line) => Object.fromEntries(header.map((name, index) => [name, line[index]])))
}
const namesOf = (rows) => rows.map(({ Name, NumComponent }) => `${NumComponent} × ${Name}`).sort()

// ---- The module ----

const tanks = held(3)
const isTank = ({ ComponentTypeID }) => ComponentTypeID === 3
const big = [1000000, 6000000, 500000]
const complete = finish(classSweepRun(sweepOf(FUEL, range(...big))))

// Lets the large range be tried without the small tanks, and the small loads without the large ones: any mix that holds a multiple of 50,000 L exactly weighs the same, and large tanks make it cheapest.
await check('tanks: every tank of the race weighs the same for each litre, a larger one is cheaper for each litre, and 50,000 L fits every large load and tank', () => {
  const [first] = tanks

  assert.ok(tanks.length > 1)
  tanks.forEach(({ Size, ComponentValue }) => closeTo(Size / ComponentValue, first.Size / first.ComponentValue, `HS a litre of ${ComponentValue} L`))
  tanks.slice(1).forEach((tank, index) => assert.ok(tank.ComponentValue < tanks[index].ComponentValue && tank.Cost / tank.ComponentValue > tanks[index].Cost / tanks[index].ComponentValue, `BP a litre of ${tank.Name}`))
  for (const litres of [...numbers(...big), ...tanks.map(({ ComponentValue }) => ComponentValue).filter((value) => value >= 50000)]) assert.strictEqual(litres % 50000, 0)
})
for (const [name, given, offered, outcome] of [
  ['small loads', [0, 26000, 5200], tanks.filter(({ ComponentValue }) => ComponentValue <= 50000), finish(classSweepRun(sweepOf(FUEL, range(0, 26000, 5200))))],
  ['loads around the saved one', big, tanks.filter(({ ComponentValue }) => ComponentValue >= 50000), complete],
]) {
  await check(`fuel: ${name} give the tanks and the class of an exhaustive search`, () => {
    const inputs = numbers(...given)
    const { points } = outcome.result

    assert.strictEqual(outcome.incomplete, false)
    assert.deepStrictEqual(points.map(({ input }) => input), inputs)
    points.forEach((point) => {
      const found = lightestTanks(point.input, offered)

      assert.deepStrictEqual(point.picks.map(({ component, count }) => [component.id, count]).sort(), found.map(({ SDComponentID, NumComponent }) => [SDComponentID, NumComponent]).sort())
      assert.strictEqual(point.proved, true)
      sameClass(point, { ...classWith(isTank, found), fuelLitres: sum(found, ({ ComponentValue }) => ComponentValue) }, `${point.input} L`)
      assert.deepStrictEqual(byId(point.plan.parts), idsOf([...others(isTank), ...found]))
    })
  })
}

for (const id of [176261, 176240]) {
  const [design] = saved.query('select * from FCT_ShipDesignComponents where SDComponentID = ?').all(id)
  const isSwept = ({ SDComponentID }) => SDComponentID === id
  const { points } = finish(classSweepRun(sweepOf(SENSORS, range(0, 6, 1), context.components.get(id)))).result

  await check(`sensors: 0 to 6 copies of ${design.Name}, the one mounted included, give the class worked out from its rows`, () => {
    assert.deepStrictEqual(points.map(({ input }) => input), [0, 1, 2, 3, 4, 5, 6])
    assert.strictEqual(parts.find(isSwept).NumComponent, 1)
    points.forEach((point) => {
      const copies = point.input ? [{ ...design, NumComponent: point.input }] : []

      sameClass(point, classWith(isSwept, copies), `${point.input} copies`)
      sweepColumns(SENSORS).slice(0, 4).forEach(({ label, read }, index) => closeTo(read(point.evaluation, point), design[['Size', 'Cost', 'Crew', 'HTK'][index]] * point.input, label))
      assert.deepStrictEqual(byId(point.plan.parts), idsOf([...others(isSwept), ...copies]))
    })
  })
}

const contextOf = (given) => Object.fromEntries(sweepContext({ ...sweepOf(FUEL, range(...big)), evaluation: evaluatePlan(given, context), plan: given }).map(({ key, value }) => [key, value]))

await check('fixed: only the tanks of the plan change, and the context lists every other row, the armour, the deployment and the drives', () => {
  for (const point of complete.result.points) assert.deepStrictEqual({ ...point.plan, parts: null }, { ...plan, parts: null })
  const { parts: listed, ...fixed } = contextOf(plan)

  assert.deepStrictEqual(byId(listed), idsOf(others(isTank)))
  assert.deepStrictEqual(fixed, { armour: { id: plate.SDComponentID, layers: row.ArmourThickness }, deployment: row.PlannedDeployment, jump: { mode: 'fitted', id: parts.find(({ ComponentTypeID }) => ComponentTypeID === 16).SDComponentID }, cloak: { mode: 'fitted', id: null } })
  assert.deepStrictEqual(contextOf({ ...plan, layers: 7, jump: { mode: 'sized', kind: 'military' } }), { ...fixed, parts: listed.filter(({ id }) => id !== fixed.jump.id), armour: { id: plate.SDComponentID, layers: 7 }, jump: { mode: 'sized', kind: 'military' } })
})

await check('fixed: a part the save does not have stays in the list, and the hull it leaves open has no armour figure', () => {
  const { parts: listed, armour } = contextOf({ ...plan, parts: [...plan.parts, { id: 999999999, count: 3 }] })

  assert.deepStrictEqual(byId(listed), [...idsOf(others(isTank)), [999999999, 3]])
  assert.strictEqual(armour, null)
})

await check('unknown: a load no tanks can be found for is a row without figures that says why, and the run goes on', () => {
  const tank = context.choices.find(({ type }) => type.id === 3)
  const given = { ...sweepOf(FUEL, range(0, 1e10, 5e9)), context: { ...context, choices: [{ ...tank, quantities: { fuelLitres: 1e-6 } }] } }
  const outcome = finish(classSweepRun(given))
  const { points } = outcome.result

  assert.deepStrictEqual([outcome.incomplete, outcome.error], [false, null])
  assert.deepStrictEqual(points.map(({ input, plan: next, evaluation: { status } }) => [input, next !== null, status]), [[0, true, 'resolved'], [5e9, false, 'unresolved'], [1e10, false, 'unresolved']])
  const records = recordsOf(sweepCsv({ family: FUEL, name: 'Test', outcome, fixed: [], brief: emptyBrief() }))

  assert.deepStrictEqual(records.map((record) => [record['Size (t)'] !== '', record.Missing !== '']), [[true, false], [false, true], [false, true]])
})

const completeCells = (outcome) => recordsOf(sweepCsv({ family: FUEL, name: 'Test', outcome, fixed: [], brief: emptyBrief() })).map((record) => record['Sweep complete'])

await check('csv: a fuel row names its tanks and size, a sensor row its design, and a new jump drive marks the figures and gives its assumptions', () => {
  const fuel = recordsOf(sweepCsv({ family: FUEL, name: 'Test', outcome: complete, fixed: sweepContext({ ...sweepOf(FUEL, range(...big)), evaluation }), brief: emptyBrief() }))

  assert.strictEqual(fuel.length, numbers(...big).length)
  fuel.forEach((record, index) => {
    const found = lightestTanks(numbers(...big)[index], tanks.filter(({ ComponentValue }) => ComponentValue >= 50000))

    assert.deepStrictEqual(record.Tanks.split(', ').sort(), namesOf(found))
    assert.deepStrictEqual(record['Fixed: Other parts'].split(', ').sort(), namesOf(others(isTank)))
    closeTo(Number(record['Size (t)']), classWith(isTank, found).sizeHS * 50, 'size')
  })

  const sized = { ...sweepOf(SENSORS, range(1, 3, 1), context.components.get(176240)), plan: { ...plan, jump: { mode: 'sized', kind: 'military' } } }
  const outcome = finish(classSweepRun(sized))
  const records = recordsOf(sweepCsv({ family: SENSORS, name: 'Test', sensor: sized.sensor, outcome, fixed: [], brief: emptyBrief() }))

  assert.deepStrictEqual(records.map(({ Copies, Sensor }) => [Copies, Sensor]), ['1', '2', '3'].map((copies) => [copies, saved.query('select Name from FCT_ShipDesignComponents where SDComponentID = 176240').get().Name]))
  for (const record of records) {
    assert.ok(record['Size status'] && record['Size status'] !== 'confirmed', record['Size status'])
    assert.ok(record.Assumptions, 'no assumptions')
  }
})

await check('stop: a stopped run and one out of time keep their first points and count as incomplete, in the export too', () => {
  const stopped = classSweepRun(sweepOf(FUEL, range(...big)), { now: () => 0 })
  let clock = 0
  const late = classSweepRun(sweepOf(FUEL, range(...big)), { budget: { candidates: null, ms: 30 }, now: () => (clock += 3) })

  stopped.advance(0)
  stopped.cancel()
  while (late.running) late.advance()
  for (const [run, status] of [[stopped, 'cancelled'], [late, 'truncated']]) {
    const outcome = run.outcome()
    const { points } = outcome.result

    assert.deepStrictEqual([outcome.status, outcome.incomplete], [status, true])
    assert.ok(points.length > 0 && points.length < complete.result.points.length, `${points.length} points`)
    assert.strictEqual(outcome.counts.evaluated + outcome.counts.unexplored, numbers(...big).length)
    points.forEach((point, index) => assert.deepStrictEqual(point.plan, complete.result.points[index].plan))
    assert.deepStrictEqual(completeCells(outcome), points.map(() => 'no'))
  }
  assert.deepStrictEqual(completeCells(complete), numbers(...big).map(() => 'yes'))
})

await check('brief: each point is met, failed or open by its own size, and open when a figure is unknown', () => {
  const { points } = complete.result
  const sizes = points.map(({ input }) => classWith(isTank, lightestTanks(input, tanks.filter(({ ComponentValue }) => ComponentValue >= 50000))).sizeHS)
  const limit = (sizes[4] + sizes[5]) / 2
  const verdicts = (brief) => judgeSweep(brief, points).map(({ verdict }) => verdict)

  assert.strictEqual(judgeSweep(emptyBrief(), points), null)
  assert.deepStrictEqual(verdicts(withField(emptyBrief(), 'maxSizeHS', limit)), sizes.map((size) => (size <= limit ? 'meets' : 'fails')))
  assert.deepStrictEqual([...new Set(verdicts(withField(emptyBrief(), 'minEnduranceDays', 1)))], ['open'])
})

await check('domain: a range over the limit of points is refused, and a hull without armour takes no military sensor', () => {
  const [small] = sweepSensors(plan, context)
  const military = { ...small, flags: { ...small.flags, military: true } }

  assert.strictEqual(classSweepDomain(SENSORS, range(1, MAX_SWEEP_POINTS, 1)).ok, true)
  assert.strictEqual(classSweepDomain(SENSORS, range(0, MAX_SWEEP_POINTS, 1)).ok, false)
  assert.ok(classSweepDomain(SENSORS, { min: '1', max: 'x', step: '1' }).errors.max)
  assert.ok(sweepProblem({ family: SENSORS, plan: { ...plan, noArmour: true }, context, sensor: military }))
  assert.strictEqual(sweepProblem({ family: SENSORS, plan, context, sensor: military }), '')
  assert.strictEqual(sweepProblem({ family: SENSORS, plan: { ...plan, noArmour: true }, context, sensor: small }), '')
})

saved.close()
console.log(`${passed} of ${checks} class sweep checks passed`)
