// A circular asteroid travels a quarter turn per hour. From its initial position the distances at quarter turns are 0, sqrt(2) AU, 2 AU, sqrt(2) AU and 0.
const assert = require('./lib/bounded-assert')
const { loadUtilities } = require('./lib/utilities')

const epoch = 7200
const au = 149600000
const probe = { systemId: 7, x: au, y: 0 }
const rock = { id: 8, systemId: 7, starId: 1, bodyClass: 3, trojan: 0, distance: 1, bearing: 90, year: 4, eccentricity: 0, direction: 0, parentId: 0, parentType: 0, fixed: 0, fixedParentId: 0, xcor: au, ycor: 0 }
const scene = (changes = {}) => {
  const orbit = { ...rock, ...changes }
  const body = { id: 8, systemId: 7, x: orbit.xcor, y: orbit.ycor }
  const clock = { gameTime: epoch, lastGrowthTime: 0, orbitalMotion: 1 }
  const orbits = { bodies: { 8: orbit }, stars: { 1: { id: 1, component: 1, xcor: 0, ycor: 0 } }, hidden: {} }

  return { body, facts: { clock, orbits }, start: epoch, step: 3600, count: 5 }
}

const cases = []
const check = (name, run) => cases.push([name, run])

check('fixed 3-4-5 boundary stays covered, one metre short does not', ({ datedPositions, probeCoverage }) => {
  const positions = datedPositions(scene({ fixed: 1, xcor: au + 3, ycor: -4 }))

  assert.deepEqual(probeCoverage(positions, probe, 5).samples.map((sample) => sample.covered), [true, true, true, true, true])
  assert.equal(probeCoverage(positions, probe, 4.999).samples[4].covered, false)
})

check('quarter turns bracket exit and return from the saved epoch', ({ datedPositions, probeCoverage }) => {
  const { samples, runs } = probeCoverage(datedPositions(scene()), probe, 250000000)

  assert.deepEqual(samples.map((point) => Math.round(point.km)), [0, Math.round(Math.SQRT2 * au), 299200000, Math.round(Math.SQRT2 * au), 0])
  assert.deepEqual(runs.map((run) => [run.covered, run.first, run.last, run.crossing]), [[true, 7200, 10800, null], [false, 14400, 14400, [10800, 14400]], [true, 18000, 21600, [14400, 18000]]])
})

check('a missing sample breaks both the run and any crossing bracket', ({ datedPositions, probeCoverage }) => {
  const positions = datedPositions(scene())

  positions[1] = { at: 10800, reason: 'orbit-missing' }
  const { runs } = probeCoverage(positions, probe, 250000000)

  assert.deepEqual(runs.map((run) => [run.covered, run.crossing]), [[true, null], [null, null], [false, null], [true, [14400, 18000]]])
})

check('refused moving orbits cannot carry a saved position into the future', ({ datedPositions, probeCoverage }) => {
  for (const [changes, code] of [[{ year: null }, 'orbit-missing'], [{ bodyClass: 1 }, 'orbit-family'], [{ bearing: 270 }, 'orbit-mismatch']]) {
    const { runs } = probeCoverage(datedPositions(scene(changes)), probe, au)

    assert.deepEqual(runs.map((run) => [run.reason, run.covered, run.crossing]), [[code, null, null]])
  }
})

check('eccentric estimate remains usable until one orbit, then stops', ({ datedPositions, probeCoverage }) => {
  const positions = datedPositions(scene({ eccentricity: 0.2, xcor: 1.2 * au }))
  const { samples, runs } = probeCoverage(positions, probe, 3 * au)

  assert.equal(positions[1].approximate, true)
  assert.deepEqual(samples.map((point) => point.covered), [true, true, true, true, null])
  assert.deepEqual([runs[1].reason, runs[1].crossing], ['orbit-horizon', null])
})

check('hidden orbit with motion off and a foreign probe cannot supply distances', ({ datedPositions, probeCoverage }) => {
  const hidden = scene()

  hidden.facts.clock.orbitalMotion = 0
  hidden.facts.orbits.bodies = {}
  hidden.facts.orbits.hidden[8] = 7
  assert.equal(datedPositions(hidden)[1].reason, 'orbit-unsurveyed')
  assert.equal(probeCoverage(datedPositions(scene()), { ...probe, systemId: 9 }, au).samples[0].km, null)
})

check('a saved search sensor supplies full unjammed range only with known resolution', ({ sensorRadius }) => {
  const sensor = { kind: 'search', rangeKm: 25000000, resolution: 20 }

  assert.equal(sensorRadius(sensor), 25000000)
  assert.equal(sensorRadius({ ...sensor, resolution: null }), null)
  assert.equal(sensorRadius({ ...sensor, kind: 'fireControl' }), null)
})

check('pending choices are private to the settled campaign, branch, game and race', ({ forecastScope }) => {
  const scope = { GameID: 1, RaceID: 7, branchId: 'original', campaignId: 'campaign' }
  const saved = new Map([[forecastScope(scope), 8]])

  for (const change of [{ GameID: 2 }, { RaceID: 9 }, { branchId: 'fork' }, { campaignId: 'other' }]) assert.equal(saved.get(forecastScope({ ...scope, ...change })), undefined)
  assert.equal(forecastScope({ ...scope, branchId: null }), null)
  assert.equal(saved.get(forecastScope({ ...scope })), 8)
})

async function main () {
  const { 'probe-coverage': coverage } = await loadUtilities(['probe-coverage'])
  let passed = 0

  for (const [name, run] of cases) {
    try {
      run(coverage)
      passed += 1
    } catch (error) {
      console.error(name, error)
    }
  }

  console.log(`${passed} of ${cases.length} checks passed`)
  if (passed !== cases.length) process.exitCode = 1
}

main().catch((error) => { console.error(error); process.exitCode = 1 })
