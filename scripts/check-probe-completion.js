/*
  Checks the Survey Progress probe comparison against a worked stationary launch and survey. All times are seconds. No save or network is needed for the calculation cases.
*/
const { Database } = require('bun:sqlite')
const assert = require('./lib/bounded-assert')
const { loadUtilities } = require('./lib/utilities')

const launch = { systemId: 7, x: 100, y: 200 }
const target = { systemId: 7, x: 108100, y: 200, points: 45, credited: 18, complete: false }
const slow = { id: 'strong', name: 'Stronger probe', source: 'saved', speed: 15, strength: 3, range: 540000, endurance: 36000, staged: false }
const fast = { id: 'fast', name: 'Faster probe', source: 'proposed', speed: 30, strength: 1, range: 1080000, endurance: 36000, staged: false }
const scenario = { launch, target, count: 2, surveySpeed: 150, pulseSeconds: 5, designs: [fast, slow] }
const cases = []
const check = (name, run) => cases.push([name, run])

const timings = (row) => [row.id, row.travelSeconds, row.surveySeconds, row.totalSeconds, row.ratePerHour, row.rank]

check('stronger sensor beats faster travel on a high-point body', (compare) => {
  const result = compare(scenario)

  assert.equal(result.remainingPoints, 27)
  assert.deepEqual(result.rows.map(timings), [['strong', 7200, 10800, 18000, 9, 1], ['fast', 3600, 32400, 36000, 3, 2]])
})

check('changing the launch point changes travel, not the survey rate or duration', (compare) => {
  const result = compare({ ...scenario, launch: { ...launch, x: 54100 }, designs: [slow] })

  assert.deepEqual(timings(result.rows[0]), ['strong', 3600, 10800, 14400, 9, 1])
})

check('a completed survey is zero even without a progress row', (compare) => {
  const [row] = compare({ ...scenario, target: { ...target, credited: null, complete: true } }).rows

  assert.deepEqual([row.status, row.surveySeconds, row.totalSeconds, row.rank], ['complete', 0, 0, null])
})

check('completed work does not supply a rate for an unresolved staged probe', (compare) => {
  const [row] = compare({ ...scenario, target: { ...target, complete: true }, designs: [{ ...slow, staged: true }] }).rows

  assert.deepEqual([row.status, row.surveySeconds, row.totalSeconds, row.ratePerHour, row.rank], ['complete', 0, 0, null, null])
})

check('a short-range design cannot win even with more strength', (compare) => {
  const short = { ...fast, strength: 90, range: 107999 }
  const { rows } = compare({ ...scenario, designs: [short, slow] })

  assert.deepEqual(rows.map(({ id, status, rank }) => [id, status, rank]), [['strong', 'conditional', 1], ['fast', 'unreachable', null]])
})

check('range equality with no landing endurance cannot finish the survey', (compare) => {
  const [row] = compare({ ...scenario, designs: [{ ...slow, range: 108000, endurance: 7200 }] }).rows

  assert.deepEqual([row.travelSeconds, row.status, row.totalSeconds, row.rank], [7200, 'unreachable', null, null])
})

check('less than one saved subpulse of endurance at arrival is not ranked', (compare) => {
  const design = { ...slow, endurance: 7204.9, range: 108073.5 }
  const [short] = compare({ ...scenario, designs: [design] }).rows
  const [atBoundary] = compare({ ...scenario, designs: [{ ...design, endurance: 7205, range: 108075 }] }).rows

  assert.deepEqual([short.status, short.rank, atBoundary.status, atBoundary.rank], ['unavailable', null, 'conditional', 1])
})

check('unknown progress does not become zero and a known empty pool does', (compare) => {
  const [unknown] = compare({ ...scenario, target: { ...target, credited: null }, designs: [slow] }).rows
  const [known] = compare({ ...scenario, target: { ...target, credited: 0 }, designs: [slow] }).rows

  assert.deepEqual([unknown.surveySeconds, unknown.totalSeconds, unknown.rank], [null, null, null])
  assert.deepEqual(timings(known), ['strong', 7200, 18000, 25200, 9, 1])
})

check('zero rate, an invalid count and unresolved stage separation give no estimate', (compare) => {
  const [noSensor] = compare({ ...scenario, designs: [{ ...slow, strength: 0 }] }).rows
  const [noCount] = compare({ ...scenario, count: 1.5, designs: [slow] }).rows
  const [staged] = compare({ ...scenario, designs: [{ ...slow, staged: true }] }).rows

  assert.deepEqual([noSensor.ratePerHour, noSensor.totalSeconds, noCount.totalSeconds, staged.totalSeconds, staged.surveySeconds], [0, null, null, null, null])
})

check('same coordinates in two systems are not a zero-distance flight', (compare) => {
  const [row] = compare({ ...scenario, target: { ...target, systemId: 8, x: launch.x, y: launch.y }, designs: [slow] }).rows

  assert.deepEqual([row.status, row.travelSeconds, row.rank], ['unreachable', null, null])
})

check('the target read keeps credit, zero, completion and unread progress distinct by race', async (_compare, loadTargets) => {
  const db = new Database(':memory:')
  const sqlite = { query: async (sql, { replacements }) => [db.query(sql).all(Object.fromEntries(Object.entries(replacements).map(([key, value]) => [`:${key}`, value])))] }

  try {
    db.exec(`
      create table FCT_SystemBody (GameID, SystemID, SystemBodyID, BodyClass, PlanetNumber, OrbitNumber, Xcor, Ycor, StarID, BodyTypeID, Radius);
      create table FCT_RaceSysSurvey (GameID, RaceID, SystemID);
      create table FCT_SystemBodySurveys (GameID, RaceID, SystemBodyID);
      create table FCT_BannedBodies (GameID, RaceID, SystemBodyID);
      create table FCT_SystemBodyName (GameID, RaceID, SystemBodyID, Name);
      create table FCT_Star (GameID, StarID, ComponentNumber);
      create table FCT_MissileGeoSurvey (GameID, RaceID, SystemBodyID, SurveyPoints);
      insert into FCT_RaceSysSurvey values (1, 2, 7), (1, 3, 8);
      insert into FCT_SystemBody values
        (1, 7, 11, 1, 1, 0, 100, 200, 21, 1, 450),
        (1, 7, 12, 1, 2, 0, 300, 400, 21, 4, 800),
        (1, 7, 13, 1, 3, 0, 400, 500, 21, 1, 450),
        (1, 7, 14, 1, 4, 0, 500, 600, 21, 1, 450),
        (1, 8, 15, 1, 1, 0, 100, 200, 22, 1, 450);
      insert into FCT_Star values (1, 21, 1), (1, 22, 1);
      insert into FCT_SystemBodySurveys values (1, 2, 13), (1, 3, 11);
      insert into FCT_BannedBodies values (1, 2, 14);
      insert into FCT_SystemBodyName values (1, 2, 11, 'Known body'), (1, 3, 11, 'Foreign name');
      insert into FCT_MissileGeoSurvey values (1, 2, 11, 18), (1, 3, 11, 35), (2, 2, 11, 44);
    `)
    const scope = { GameID: 1, RaceID: 2 }
    const rows = await loadTargets(sqlite, scope, 7)

    assert.deepEqual(rows.map(({ id, points, credited, complete }) => [id, points, credited, complete]), [[11, 45, 18, false], [12, 8, 0, false], [13, 45, 0, true]])
    assert.equal(rows[0].name, 'Known body')
    assert.deepEqual(await loadTargets(sqlite, scope, 8), [])

    db.exec('insert into FCT_MissileGeoSurvey values (1, 2, 11, 21)')
    assert.equal((await loadTargets(sqlite, scope, 7))[0].credited, null)

    db.exec('drop table FCT_MissileGeoSurvey')
    const unread = await loadTargets(sqlite, scope, 7)

    assert.deepEqual(unread.map(({ credited, complete }) => [credited, complete]), [[null, false], [null, false], [null, true]])
  } finally {
    db.close()
  }
})

const main = async () => {
  const stubs = {
    dayjs: 'const dayjs = () => ({}); dayjs.extend = () => {}; export default dayjs',
    'dayjs/plugin/utc.js': 'export default {}',
    romanum: 'export default { toNumeral: String }',
    'electron-store': 'export default class {}',
  }
  const { 'probe-comparison': { compareProbes }, 'probe-comparison-data': { loadProbeTargets } } = await loadUtilities(['probe-comparison', 'probe-comparison-data'], { stubs })
  let passed = 0

  for (const [name, run] of cases) {
    try {
      await run(compareProbes, loadProbeTargets)
      passed += 1
    } catch (error) {
      console.error(`FAIL ${name}: ${error.message}`)
    }
  }
  console.log(`${passed} of ${cases.length} checks passed`)
  if (passed !== cases.length) process.exitCode = 1
}

main().catch((error) => { console.error(error); process.exitCode = 1 })
