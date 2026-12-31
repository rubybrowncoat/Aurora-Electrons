const assert = require('./lib/bounded-assert')
const { loadUtilities } = require('./lib/utilities')

// One pass: the 50,000 km/s missile, defensive rolls and 5,000 t ship of AE-153-01.
const run = async () => {
  const { 'missile-sensitivity': { missileSensitivity, sensitivityExport }, 'missile-hit': { savedMissile, proposedMissile } } = await loadUtilities(['missile-sensitivity', 'missile-hit'])
  const design = { MissileID: 8, Name: 'Strike', Speed: 50000, ECCM: 3, ECM: 3, NumDecoys: 2, Retargeting: 1, ATG: 1, MultipleWarheads: 1, ShipDecoy: 0, SecondStageID: 0, NumSS: 0 }
  const missile = savedMissile(design)
  const scenario = { targetSpeed: '10000', jammer: '4', modifier: '1' }
  const assumptions = { defence: 'ship', defensiveEccm: '2', ecm: '3', remaining: '2', shipTons: '5000', launched: '2', strengthTons: '2500', decoyEcm: '3' }
  const compare = (changes = {}, options = {}) => missileSensitivity({ missile, design, scenario, assumptions: { ...assumptions, ...changes }, ...options })
  const cases = [
    ['No launched decoys preserve both hit chances and crossing ECCM applies the full jammer penalty', () => {
      const report = compare({ launched: '0', strengthTons: '', decoyEcm: '' })
      const { jammer } = sensitivityExport(report).curves

      assert.equal(jammer.find((row) => row.jammer === 3).capped.value, 50)
      assert.equal(jammer.find((row) => row.current).capped.value, 15.8203125)
      assert.equal(report.baseline.capped.value, 15.8203125)
      assert.equal(report.ship.cappedPercentOnShip, 15.8203125)
      assert.equal(report.ship.rollPercentOnShip, 15)
      assert.equal(report.ship.shipShare, 1)
    }],
    ['Two remaining decoys protect against CIWS differently from allocated fire', () => {
      const ship = compare()
      const ciws = compare({ defence: 'ciws' })

      assert.equal(ship.curves.missileEcm.find((row) => row.current).result.value.realShare, 1 / 3)
      assert.equal(ciws.curves.missileEcm.find((row) => row.current).result.value.realShare, 5 / 17)
      assert.equal(ciws.curves.remaining.find((row) => row.current).result.value.decoyShare, 12 / 17)
      assert.equal(ciws.curves.remaining[0].result.value.realShare, 1)
      assert.equal(compare({ defensiveEccm: 4 }).selection.value.realShare, 5 / 13)
      assert.equal(compare({ defensiveEccm: 8 }).selection.value.decoyShare, 0)
      assert.equal(compare({ remaining: 8 }).curves.remaining.find((row) => row.current).result.value.realShare, 1 / 9)
      assert.equal(compare({ remaining: 0, ecm: 8 }).baseline.capped.value, 15.8203125)
    }],
    ['One point removes a fifth of attraction, five remove it all, and the selected ECCM determines the actual share', () => {
      const report = compare()
      const one = report.curves.shipDecoys[1]
      const five = report.curves.shipDecoys[5]

      assert.equal(report.ship.result.value.attractionTons, 5000)
      assert.equal(report.ship.shipShare, 1 / 2)
      assert.equal(report.ship.rollPercentOnShip, 7.5)
      assert.equal(one.result.value.attractionTons, 4000)
      assert.equal(one.result.value.diversionShare, 4 / 9)
      assert.equal(one.shipShare, 5 / 9)
      assert.equal(five.result.value.attractionTons, 0)
      assert.equal(five.shipShare, 1)
      assert.equal(compare({}, { missile: { ...missile, eccm: 4 } }).ship.shipShare, 5 / 9)
      const beyond = compare({}, { missile: { ...missile, eccm: 9 } })

      assert.equal(beyond.ship.rollPercentOnShip, 50)
      assert.equal(beyond.curves.shipDecoys.find((row) => row.current).advantage, 6)
      assert.equal(compare({ decoyEcm: 6 }).ship.shipShare, 1 / 2)
    }],
    ['Unknown inputs do not become zero or disable independent mechanisms', () => {
      for (const change of [{ launched: '' }, { strengthTons: null }, { decoyEcm: '1.5' }, { shipTons: '0' }]) {
        const report = compare(change)

        assert.equal(report.ship.shipShare, null)
        assert.equal(report.ship.cappedPercentOnShip, null)
        assert.equal(report.selection.value.realShare, 1 / 3)
      }
      for (const change of [{ defensiveEccm: '' }, { remaining: -1 }, { remaining: '0.5' }, { ecm: '' }]) {
        const report = compare(change)

        assert.equal(report.selection.value, null)
        assert.equal(report.ship.shipShare, 1 / 2)
      }
      const unknown = compare({}, { scenario: { ...scenario, jammer: null } })

      assert.equal(unknown.ship.rollPercentOnShip, null)
      assert.equal(unknown.ship.shipShare, 1 / 2)
      assert.equal(unknown.retargeting.status, 'unavailable')
      assert.equal(unknown.retargeting.value, null)
    }],
    ['Staged, unknown-stage and ship-decoy designs have no strike curves', () => {
      for (const row of [{ SecondStageID: 42 }, { SecondStageID: null }, { ShipDecoy: 1 }]) {
        const report = compare({}, { missile: savedMissile({ ...design, ...row }) })

        assert.equal(report.baseline.raw.value, null)
        assert.equal(sensitivityExport(report).curves, null)
      }
    }],
    ['A proposal uses its own ECCM without borrowing saved retargeting or decoys', () => {
      const proposal = proposedMissile({ speed: '50000', atg: '1', eccm: '8', warheads: '1' })
      const report = compare({}, { missile: proposal, design: null })

      assert.equal(report.ship.shipShare, 1)
      assert.equal(report.saved, null)
      assert.equal(report.retargeting.value, null)
      assert.equal(report.sources.ecm, 'assumed')
      assert.equal(compare({}, { missile: { ...proposal, eccm: '' }, design: null }).ship.shipShare, null)
    }],
    ['A pending branch check with retained edits cannot produce a downloadable report', () => {
      const classInput = { pending: true, GameID: 1, RaceID: 7, classId: 23, values: { speed: null, jammer: null, tons: null }, fields: { speed: { original: 6000, value: 10000, edited: true } } }

      assert.equal(compare({}, { classInput }), null)
    }],
    ['Export preserves dated field origins and uses the class tonnage even when that value is unknown', () => {
      const classInput = { origin: { viewRaceId: 7, classId: 23 }, values: { speed: 10000, jammer: 4, tons: 10000 }, fields: { speed: { source: 'observed', date: 220 }, jammer: { source: 'assumed' }, tons: { source: 'observed', date: 180 } } }
      const download = JSON.parse(JSON.stringify(sensitivityExport(compare({ remaining: 1 }, { classInput }))))

      assert.deepEqual(download.classInput, classInput)
      assert.equal(download.ship.shipShare, 2 / 3)
      assert.equal(download.model.version, '3.3.1')
      assert.equal(download.model.id, 'validated-advanced')
      assert.equal(download.saved.decoys, 2)
      assert.equal(download.assumptions.selection.remaining, 1)
      assert.equal(download.curves.remaining.find((row) => row.current).result.value.realShare, 1 / 2)
      assert.equal(download.missile.key, 'missile-8')
      assert.equal(download.ship.result.status, 'estimated')
      classInput.values.tons = null
      assert.equal(compare({}, { classInput }).ship.shipShare, null)
    }],
  ]
  let passed = 0

  for (const [name, check] of cases) {
    try {
      check()
      passed++
    } catch (error) {
      console.error(name, error)
      process.exitCode = 1
    }
  }
  console.log(`${passed} of ${cases.length} missile sensitivity checks passed`)
}

run().catch((error) => {
  console.error(error)
  process.exitCode = 1
})
