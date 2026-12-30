import { CLASS_COLUMNS, checkClassRow, classReport, classSummaryLines } from '../src/renderer/utilities/class-report'
import { manualComponent } from '../src/renderer/utilities/design-data'
import { comparisonCsv, comparisonPage, comparisonSummary, difference, makeReport, readReport, stat } from '../src/renderer/utilities/design-export'
import { propulsionRun } from '../src/renderer/utilities/design-search'
import { blankManualRow } from '../src/renderer/utilities/manual-components'
import { MANUAL_COLUMNS, checkManualFit, manualReport, manualSummaryLines } from '../src/renderer/utilities/manual-report'
import { missileRun, readRequest } from '../src/renderer/utilities/missile-optimizer'
import { MISSILE_COLUMNS, missileReport, missileSummaryLines } from '../src/renderer/utilities/missile-report'
import { emptyBrief } from '../src/renderer/utilities/mission-briefs'
import { PROPULSION_COLUMNS, propulsionReport, propulsionSummaryLines } from '../src/renderer/utilities/propulsion-report'
import { ofRule, unavailable } from '../src/renderer/utilities/provenance'
import assert from './lib/bounded-assert'
import { strictRecords } from './lib/csv-records'

let total = 0
let passed = 0
const check = (name, test) => {
  total++
  try {
    test()
    passed++
  } catch (error) {
    console.error(`FAIL ${name}`, error)
  }
}

const roundTrip = (report) => readReport(JSON.stringify(report), report.kind, report.columns)
const request = (warheadMsp = 0, warheads = 1) => {
  const one = (n) => ({ min: String(n), max: String(n), step: '1' })
  const fields = { goal: 'fastest', keep: '10', engineMsp: one(1), thrust: one(1), engines: one(1), fuelMsp: { ...one(1), max: '4' }, warheadMsp: one(warheadMsp), warheads: one(warheads), eccm: 'off', laser: 'off', terminal: 'off', maxMsp: '10', maxBp: '', minRangeKm: '', minSpeed: '', hitChance: '', axes: null }
  const scenario = { targetSpeed: '2000', jammer: '0', modifier: '1', pd: '0', targetSignature: '' }
  const tech = { engine: 10, fuel: 1, maxThrust: 3, warhead: 4, laserEfficiency: 1, reactor: 1, active: 1, thermal: 1, em: 1, geo: 1, eccm: 3, terminal: 1.5, retarget: null }
  const read = readRequest({ fields, scenario, tech, techNotes: ['Engine tech 10'] })

  assert.ok(read.ok, JSON.stringify(read.errors))
  return read.input
}

check('one engine and fuel use two MSP, a missing warhead has no BP ratio and a next level keeps its identity', () => {
  const run = missileRun(request())

  run.advance(Infinity)
  const levels = [{ line: 'engine', type: 40, id: 401, name: 'Engine tech 10', kind: 'hypothetical' }]
  const report = roundTrip(missileReport({ outcome: run.outcome(), levels }))
  const row = report.rows.find((row) => row.inputs.fuelMsp === 1)

  assert.equal(report.rows.length, 4)
  assert.equal(report.run.incomplete, false)
  assert.equal(report.run.counts.evaluated, 4)
  assert.equal(report.scenario.levels[0].kind, 'hypothetical')
  assert.equal(row.fields.size.value, 2)
  assert.equal(row.fields.size.status, 'assumed')
  assert.equal(row.fields.costPerWarhead.value, null)
  assert.ok(row.fields.costPerWarhead.missing.length)
  assert.equal(row.fields.warheads.value, 0)
  assert.equal(new Set(report.rows.map((item) => item.id)).size, 4)
  assert.equal(report.run.descriptor.input.scenario.targetSpeed, 2000)
  assert.ok(comparisonCsv(report, [row]).includes(row.id))
})

check('two warheads divide the combined strength of the two MSP, not their cost per warhead', () => {
  const run = missileRun(request(2, 2))

  run.advance(Infinity)
  const report = roundTrip(missileReport({ outcome: run.outcome() }))
  const row = report.rows[0]

  assert.equal(row.fields.warheads.value, 2)
  assert.equal(row.fields.damage.value, 8)
  assert.equal(row.fields.costPerWarhead.value, row.fields.cost.value / 2)
  const counts = { ...report.run.counts, retained: 0, feasible: 0 }

  assert.throws(() => readReport(JSON.stringify({ ...report, run: { ...report.run, counts } }), 'missile', MISSILE_COLUMNS))
})

for (const stop of ['cancelled', 'candidate-budget', 'time-budget']) {
  check(`${stop} survives a missile round trip, including empty exports and selected summaries`, () => {
    const budget = { candidates: stop === 'candidate-budget' ? 1 : null, ms: stop === 'time-budget' ? 0 : null }
    const search = missileRun(request(), { budget, now: () => 1, slice: 1 })

    if (stop === 'cancelled') search.cancel()
    else search.advance(Infinity)
    const report = roundTrip(missileReport({ outcome: search.outcome() }))

    assert.equal(report.run.incomplete, true)
    assert.equal(report.run.termination, stop)
    assert.ok(comparisonCsv(report, report.rows).split('\n').slice(1).every((line) => line.includes(stop)))
    if (stop !== 'cancelled') {
      assert.equal(report.rows.length, 1)
      assert.equal(report.run.counts.evaluated, 1)
      assert.equal(report.run.counts.unexplored, 3)
      assert.ok(comparisonSummary(report, report.rows[0], missileSummaryLines).includes('2 MSP'))
    } else {
      assert.equal(report.rows.length, 0)
      assert.equal(comparisonCsv(report, []).split('\n').length, 2)
    }
  })
}

const entries = Array.from({ length: 24 }, (_, i) => {
  const row = { ...blankManualRow(`item-${i}`), name: 'Sensor', count: i + 1, size: 2.5, cost: 0 }

  row.minerals.Duranium = 1.5
  return { uuid: `record-${i}`, revision: 1, payload: { name: `Fit ${i + 1}`, rows: [row] } }
})
const manual = () => manualReport({ entry: entries[0], entries, rows: [{ ...entries[0].payload.rows[0], size: 1.5, cost: 12, crew: 0 }], name: 'Refit', dirty: true, destination: { startYear: 2100, gameTime: 50 } })

check('manual counts, units, zero, independent unknowns and saved-to-draft deltas survive reopening', () => {
  const report = roundTrip(manual())
  const { baseline, rows } = report

  assert.equal(rows.length, 24)
  assert.equal(rows[1].fields.tons.value, 250)
  assert.equal(rows[1].fields.Duranium.value, 3)
  assert.equal(rows[1].fields.Sorium.value, null)
  assert.equal(rows[1].fields.crew.value, null)
  assert.equal(rows[0].fields.crew.value, 0)
  assert.equal(difference(rows[0], baseline, 'crew'), null)
  assert.equal(difference(rows[0], baseline, 'tons'), -50)
  assert.equal(difference(rows[0], baseline, 'cost'), 12)
  assert.equal(difference(rows[1], baseline, 'cost'), 0)
  assert.equal(baseline.fields.cost.status, 'assumed')
  assert.equal(rows[0].inputs.rows[0].unit, 'hs')
  assert.ok(comparisonSummary(report, rows[1], manualSummaryLines).includes('250'))
  assert.equal(comparisonCsv(report, [rows[0]]).split('\n').length, 3)
  checkManualFit(rows[1])
  rows[1].inputs.rows[0].count++
  assert.throws(() => checkManualFit(rows[1]))
})

check('filtering on the last page clamps zero, one and several matches without counting the baseline', () => {
  const { rows } = manual()
  const last = comparisonPage(rows, { page: 98 })
  const one = comparisonPage(rows, { query: '  REFIT ', page: 3 })
  const none = comparisonPage(rows, { query: 'Fit 1', origin: rows[0].origin, page: 3 })
  const page = comparisonPage(rows, { query: 'Fit 1', page: 2, size: 4 })

  assert.deepEqual([last.page, last.pages, last.start, last.rows.length], [3, 3, 20, 4])
  assert.deepEqual([one.page, one.pages, one.start, one.rows.length], [1, 1, 0, 1])
  assert.deepEqual([none.page, none.pages, none.start, none.rows.length], [0, 0, 0, 0])
  assert.deepEqual(page.rows.map((item) => item.name), ['Fit 14', 'Fit 15', 'Fit 16', 'Fit 17'])
  assert.equal(comparisonPage(rows, { page: -1 }).page, 1)
})

check('a cancelled propulsion search still exports a pinned class, full size and brief without claiming a complete run', () => {
  const input = { hullHS: 95, speed: 500, kind: 'either', fraction: 1, minCount: 1, maxCount: 1, share: 1, tanks: [], tech: { engineTech: 10, fuelTech: 1, thermalTech: 1, thermalCost: 1, minThrust: 0.5, maxThrust: 1, maxSize: 3 } }
  input.maxTons = 4999.99
  const search = propulsionRun(input)

  search.cancel()
  const selectedClass = { name: 'Surveyor', id: 51, sizeHS: 100, fuel: 10000, engines: [], tanks: [], stored: { crew: 27, cost: 123, speed: 500 } }
  const row = { pinned: true, name: 'Surveyor', count: 1, totalHS: 100, propulsionHS: 5, share: 0.05, tankHS: 0.2, power: 50, thrust: 1, fuelPerEph: 1, speed: 500, rangeBn: 0.36, enduranceDays: 200 / 24, burn: 50, litres: 10000, cost: 30, crew: 4 }

  row.provenance = Object.fromEntries(['speed', 'rangeBn', 'enduranceDays', 'burn', 'cost'].map((key) => [key, ofRule({ value: row[key], rule: 'design.engineDesign' })]))
  const brief = emptyBrief('Convoy')
  const comparison = propulsionReport({ outcome: search.outcome(), rows: [row], selectedClass, brief })

  input.tech.engineTech = 99
  brief.name = 'Changed'
  selectedClass.stored.crew = 80
  const report = readReport(JSON.stringify(comparison), 'propulsion', PROPULSION_COLUMNS)

  assert.equal(report.run.descriptor.input.tech.engineTech, 10)
  assert.equal(report.brief.name, 'Convoy')
  assert.equal(report.baseline.fields.totalTons.value, 5000)
  assert.equal(report.run.descriptor.input.maxTons, 4999.99)
  assert.equal(report.baseline.inputs.overLimit, true)
  assert.equal(report.rows.length, 0)
  assert.equal(report.baseline.fields.classCrew.value, 27)
  assert.equal(report.baseline.fields.share.value, 5)
  assert.equal(report.baseline.fields.crew.value, 4)
  assert.equal(report.run.incomplete, true)
  assert.ok(comparisonSummary(report, report.baseline, propulsionSummaryLines).includes('cancelled'))
  assert.ok(comparisonCsv(report, []).includes('cancelled'))
})

check('a finished count sweep with unresolved tank sizing stays incomplete after export', () => {
  const search = propulsionRun({ hullHS: 99, speed: 1, maxCount: 1, goal: { mode: 'range', value: 360000000 }, engine: { id: 8, sizeHS: 1, power: 100, fuelPerEph: 1, crew: 1, cost: 5, thermalRating: 1 }, tanks: [{ id: 9, sizeHS: 1, litres: 100, cost: 1, crew: 0 }] })

  while (search.running) search.advance(100)
  const report = readReport(JSON.stringify(propulsionReport({ outcome: search.outcome(), rows: [] })), 'propulsion', PROPULSION_COLUMNS)

  assert.equal(report.run.incomplete, true)
  assert.equal(report.run.termination, 'sizing-budget')
  assert.equal(report.run.counts.evaluated, 1)
  assert.equal(report.run.counts.unexplored, 0)
  assert.ok(comparisonCsv(report, []).includes('sizing-budget'))
})

check('capped comparison CSV separates the oversized baseline from both fitting alternatives', () => {
  const engine = { id: 8, sizeHS: 1, power: 12, fuelPerEph: 1, crew: 1, cost: 5, thermalRating: 1, thrust: 1 }
  const run = propulsionRun({ hullTons: 200.078125, hullHS: 200.078125 / 50, maxTons: 300.078125, speed: 500, engine, maxCount: 3 })
  const selectedClass = { name: 'Surveyor', id: 51, sizeHS: 8, fuel: 0, engines: [], tanks: [], stored: { crew: 27, cost: 123, speed: 500 } }

  run.advance(Infinity)
  const outcome = run.outcome()
  const row = (set) => {
    const values = { speed: set.speed, rangeBn: 0, enduranceDays: 0, burn: set.burnFull, cost: set.cost }
    const provenance = Object.fromEntries(Object.entries(values).map(([key, value]) => [key, ofRule({ value, rule: 'design.engineDesign' })]))

    return { ...set, ...values, set, name: 'Drive', pinned: false, thrust: 1, fuelPerEph: 1, provenance }
  }
  const alternatives = outcome.result.sets.map(row)
  const baseline = { ...alternatives[0], pinned: true, totalHS: 8, name: selectedClass.name }
  const report = roundTrip(propulsionReport({ outcome, rows: [baseline, ...alternatives], selectedClass }))
  const [, ...records] = strictRecords(comparisonCsv(report, report.rows))
  const size = 9 + 6 * PROPULSION_COLUMNS.findIndex(({ key }) => key === 'totalTons')

  assert.deepEqual(records.map((cells) => [cells[0], cells[3], Number(cells[size])]), [['class:51', 'true', 400], ['engine:8:1', 'false', 250.078125], ['engine:8:2', 'false', 300.078125]])
  assert.equal(JSON.parse(records[0][8]).overLimit, true)
  assert.equal(report.run.descriptor.input.maxTons, 300.078125)
})

check('bad schema, swapped units, duplicate IDs and false complete outcomes cannot replace a comparison', () => {
  const search = missileRun(request())

  search.cancel()
  const stopped = missileReport({ outcome: search.outcome() })
  const report = manual()
  const bad = (data) => () => readReport(JSON.stringify(data), 'manual', MANUAL_COLUMNS)

  assert.throws(bad({ ...report, version: 42 }))
  assert.throws(bad({ ...report, rows: [report.rows[0], report.rows[0]] }))
  assert.throws(bad({ ...report, columns: [{ ...report.columns[0], unit: 'MSP' }, ...report.columns.slice(1)] }))
  assert.throws(() => readReport(JSON.stringify(report), 'missile', MISSILE_COLUMNS))
  assert.throws(() => readReport(JSON.stringify({ ...stopped, run: { ...stopped.run, incomplete: false } }), 'missile', MISSILE_COLUMNS))
  report.rows[0].fields.crew.value = null
  assert.throws(bad(report))
})

check('a class comparison needs no search, keeps the basis of each figure and names every fitting and option', () => {
  const rule = 'design.engineDesign'
  const known = (value, assumptions = []) => ofRule({ rule, value, assumptions })
  const parts = [[21, 'Drive', 4, 'part', { Duranium: 1.5, Gallicite: 0 }], [22, 'Tank', 1, 'jump', { Duranium: 2 }]]
  const plan = (layers) => ({ name: 'Plan', baseId: 5, noArmour: false, armourId: 11, layers, months: 12, parts: parts.map(([id]) => ({ id, count: 2 })), manual: [], jump: { mode: 'sized', kind: 'military' }, cloak: { mode: 'fitted' } })
  const materials = Object.fromEntries(CLASS_COLUMNS.slice(-11).map(({ key }) => [key, key === 'Duranium' ? 7 : 0]))
  const evaluation = (layers, sizeHS, type) => {
    const figures = Object.fromEntries(['costBP', 'crew', 'deploymentMonths', 'armourWidth', 'speedKmS', 'enduranceHours', 'fuelLitres', 'enginePower', 'powerDemand', 'powerOutput', 'failureRate', 'msp', 'crossSectionHS', 'thermal', 'em', 'jumpCapacityHS', 'cargoTons', 'hangarHS'].map((key) => [key, known(0)]))

    return {
      status: 'resolved',
      missing: [],
      entries: parts.map(([id, name, size, role, minerals]) => ({ component: manualComponent({ id, name, typeId: 1, sizeHS: size, cost: 1, crew: 1, minerals }), componentId: id, count: 2, role })),
      figures: { ...figures, sizeHS: known(sizeHS), rangeKm: known(3e9, ['A cruise at full power']), maintenanceLife: unavailable({ rule, missing: ['base failure chance'] }) },
      minerals: materials,
      maintenance: { totals: { results: { minerals: known(materials) } } },
      hull: { result: known({ layers }) },
      classification: { result: known(type) },
      warnings: [{ key: 'bridge', text: 'The class has no bridge.' }],
    }
  }
  const report = roundTrip(classReport({ designs: [{ id: 'saved', name: 'Corvette', saved: true, plan: plan(3), evaluation: evaluation(3, 100, 'military') }, { id: 'a1', name: 'Heavier', plan: plan(4), evaluation: evaluation(4, 110.5, 'commercial') }], scenario: { RaceID: 7 } }))
  const { baseline, rows: [row] } = report
  const { fields } = row

  assert.equal(report.run, null)
  assert.equal(new Set([{ saved: true, given: {} }, { given: {} }, { given: { baseId: null } }, { given: { manual: [{}] } }, { given: { baseId: null, manual: [{}] } }].map(({ saved, given }) => classReport({ designs: [{ id: 'x', name: 'X', saved, plan: { ...plan(3), ...given }, evaluation: evaluation(3, 100, 'military') }] }).baseline.origin)).size, 5)
  assert.deepEqual([fields.tons.value, difference(row, baseline, 'tons'), difference(row, baseline, 'armourLayers')], [5525, 525, 1])
  assert.deepEqual([baseline.fields.commercial.value, fields.commercial.value], [0, 1])
  assert.deepEqual([fields.maintenanceLife.value, fields.maintenanceLife.missing], [null, ['base failure chance']])
  assert.deepEqual([fields.rangeKm.rule, fields.rangeKm.assumptions.includes('A cruise at full power')], [rule, true])
  assert.deepEqual([fields.Duranium.value, fields.Gallicite.value], [7, 0])
  assert.deepEqual(row.inputs.fittings, [{ id: 21, name: 'Drive', count: 2, role: 'part' }, { id: 22, name: 'Tank', count: 2, role: 'jump' }])
  assert.deepEqual(row.inputs.plan, plan(4))
  checkClassRow(row)
  assert.ok(comparisonSummary(report, row, classSummaryLines).includes('2 × Tank'))
  assert.equal(strictRecords(comparisonCsv(report, [row])).length, 3)
  assert.throws(() => checkClassRow({ ...row, inputs: { ...row.inputs, plan: { ...plan(4), layers: 0 } } }))
  assert.throws(() => readReport(JSON.stringify({ ...report, run: { status: 'complete' } }), 'class', CLASS_COLUMNS))
  assert.equal(classReport({ designs: [] }), null)
})

check('spreadsheet-sensitive names and commas stay in one guarded field, without masking signed numeric deltas', () => {
  const columns = [{ key: 'mass', label: 'Mass', unit: 'tons' }]
  const row = (value) => ({ name: '=2,3', origin: 'Manual', id: String(value), inputs: {}, fields: { mass: stat(value, { status: 'assumed', rule: 'component.manual', versions: ['3.3.x'] }) } })
  const report = makeReport({ kind: 'manual', columns, scenario: {}, rows: [row(100)], baseline: row(150) })
  const cells = comparisonCsv(report, report.rows).split('\n')[2]

  assert.ok(cells.includes('"\'=2,3"'))
  assert.ok(cells.includes(',100,-50,'))
})

console.log(`${passed} of ${total} design comparison checks passed`)
if (passed !== total) process.exitCode = 1
