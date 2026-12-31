// Hand cases for a single arrival pass (AE-153-01). No saved outcome or random draw is needed.
const assert = require('./lib/bounded-assert')
const { loadUtilities } = require('./lib/utilities')

const unavailable = (result) => {
  assert.equal(result.status, 'unavailable')
  assert.equal(result.value, null)
  assert.ok(result.inputs.missing.length)
}

const run = async () => {
  const { 'missile-advanced': advanced, 'missile-hit': hit, 'design-rules': designs, provenance } = await loadUtilities(['missile-advanced', 'missile-hit', 'design-rules', 'provenance'])
  const { onboardDecoys, defensiveSelection, missileRetention, shipDecoyRequest, shipDecoyDiversion, conventionalWarheads } = advanced
  const selection = { remaining: 2, defence: 'ship', ecm: 3, eccm: 4 }
  const ship = { shipTons: 5000, eccm: 3, launched: [{ count: 2, strengthTons: 2500, ecm: 3 }] }
  const strike = { target: 'ship', payload: 'conventional', stages: 0, survivors: 2, warheads: 3, strength: 12, radiation: 6, cappedPercent: 50.9 }
  const cases = [
    ['Only all-miss parents can remain, and never for a second attack this increment', () => {
      const shipPass = { target: 'ship', hitsBeforeDiversion: [0, 2, 0] }

      assert.deepEqual(missileRetention({ ...shipPass, level: 1 }).value, { retained: 2, canAttackThisIncrement: false })
      assert.equal(missileRetention({ ...shipPass, level: 0 }).value.retained, 0)
      assert.equal(missileRetention({ target: 'ship', level: 1, hitsBeforeDiversion: [1] }).value.retained, 0)
      assert.equal(missileRetention({ target: 'population', level: 1, arrivals: 2 }).value.retained, 0)
      assert.equal(missileRetention({ target: 'missile', level: 1, arrivals: 2, expended: 1 }).value.retained, 1)
      assert.equal(missileRetention({ target: 'missile', level: 0, arrivals: 2, expended: 1 }).value.retained, 0)
      unavailable(missileRetention({ ...shipPass, level: 2 }))
      unavailable(missileRetention({ ...shipPass, level: 1, reacquisition: 1 }))
      unavailable(missileRetention({ ...shipPass, level: 1, target: 'fleet' }))
      unavailable(missileRetention({ target: 'missile', level: 1, arrivals: 1, expended: 2 }))
      unavailable(missileRetention({ target: 'ship', level: 1, hitsBeforeDiversion: [0, null] }))
    }],
    ['Duplicate indices waste allocated hits but CIWS removes each decoy immediately', () => {
      const shots = (defence, hits, remaining = 2) => onboardDecoys({ defence, remaining, shots: hits })

      assert.equal(shots('allocated', [1, 1]).value.remaining, 1)
      assert.equal(shots('allocated', [1, 2]).value.remaining, 0)
      assert.equal(shots('amm', [2, 2]).value.remaining, 1)
      assert.equal(shots('ciws', [1, 1]).value.remaining, 0)
      assert.deepEqual(shots('allocated', ['miss'], 0).value, { destroyed: false, remaining: 0 })
      assert.deepEqual(shots('allocated', ['real'], 0).value, { destroyed: true, remaining: 0 })
      unavailable(shots('ciws', [1, 2]))
      unavailable(shots('allocated', [1], 0))
      unavailable(shots('allocated', [0]))
      unavailable(shots('amm', ['real']))
      unavailable(shots('direct', [1]))
    }],
    ['Only CIWS keeps negative ECCM advantage after a successful defensive roll', () => {
      for (const defence of ['ship', 'ground', 'amm', 'ciws']) {
        for (const [eccm, real] of [[2, defence === 'ciws' ? 5 / 17 : 1 / 3], [3, 1 / 3], [4, 5 / 13], [8, 1]]) {
          const value = defensiveSelection({ ...selection, defence, eccm }).value

          assert.equal(value.realShare, real, `${defence} ECCM ${eccm}`)
          assert.equal(value.realShare + value.decoyShare, 1)
        }
      }
      assert.equal(defensiveSelection({ ...selection, remaining: 0, eccm: 0 }).value.realShare, 1)
      assert.equal(defensiveSelection({ ...selection, roll: 5 }).value.selected, 'real')
      assert.equal(defensiveSelection({ ...selection, roll: 6 }).value.selected, 'decoy')
      unavailable(defensiveSelection({ ...selection, roll: 14 }))
      unavailable(defensiveSelection({ ...selection, ecm: -1 }))
      unavailable(defensiveSelection({ ...selection, remaining: 0.1 }))
      unavailable(defensiveSelection({ ...selection, eccm: null }))
      unavailable(defensiveSelection({ ...selection, defence: 'offensive' }))
    }],
    ['Armour scales requests before CIWS without predicting actual launch count', () => {
      const request = (incomingMsp, armourFraction) => shipDecoyRequest({ thresholdMsp: 200, incomingMsp, armourFraction })

      for (const [incoming, requested] of [[159, 0], [160, 1], [500, 3]]) assert.deepEqual(request(incoming, 0.8).value, { effectiveMsp: 160, requested })
      assert.deepEqual(request(8, 0).value, { effectiveMsp: 1, requested: 8 })
      assert.deepEqual(request(110, 0.55).value, { effectiveMsp: 110, requested: 1 })
      unavailable(request(500, null))
      unavailable(request(500, 1.1))
      unavailable(request(Infinity, 1))
    }],
    ['Each launched group competes separately, survives diversions and expires after this pass', () => {
      for (const [eccm, tons, share] of [[2, 5000, 1 / 2], [3, 5000, 1 / 2], [4, 4000, 4 / 9], [8, 0, 0], [9, 0, 0]]) {
        const value = shipDecoyDiversion({ ...ship, eccm }).value

        assert.equal(value.attractionTons, tons)
        assert.equal(value.diversionShare, share)
      }
      const mixed = [{ count: 1, strengthTons: 2500, ecm: 3 }, { count: 1, strengthTons: 2500, ecm: 8 }]

      assert.equal(shipDecoyDiversion({ ...ship, launched: mixed, eccm: 8 }).value.diversionShare, 1 / 3)
      assert.deepEqual(shipDecoyDiversion({ ...ship, rolls: [0.5, 0.51, 0.6, 0.7] }).value, { attractionTons: 5000, diversionShare: 0.5, remainingAfterPass: 0, diverted: 3, shipHits: 1 })
      assert.equal(shipDecoyDiversion({ shipTons: 5600, eccm: 0, launched: [{ count: 1, strengthTons: 4400, ecm: 0 }], rolls: [0.56, 0.56001] }).value.shipHits, 1)
      assert.equal(shipDecoyDiversion({ ...ship, launched: [] }).value.diversionShare, 0)
      unavailable(shipDecoyDiversion({ ...ship, shipTons: 0 }))
      unavailable(shipDecoyDiversion({ ...ship, launched: null }))
      unavailable(shipDecoyDiversion({ ...ship, rolls: [1] }))
      unavailable(shipDecoyDiversion({ ...ship, launched: [{ count: 2, strengthTons: 2500 }] }))
    }],
    ['Every warhead rolls before diversion, even after its parent hit', () => {
      const value = conventionalWarheads({ ...strike, rolls: [[50, 51, 1], [51, 80, 99]] }).value

      assert.deepEqual(value, { attempts: 6, strengthPerHit: 4, radiationPerHit: 2, expectedHits: 3, allMissShare: 1 / 8, hitsBeforeDiversion: [2, 0] })
      assert.equal(shipDecoyDiversion({ ...ship, rolls: [0.6, 0.7] }).value.shipHits, 0)
      assert.equal(missileRetention({ target: 'ship', level: 1, hitsBeforeDiversion: value.hitsBeforeDiversion }).value.retained, 1)
      assert.deepEqual(conventionalWarheads({ ...strike, cappedPercent: 49.9999999995, rolls: [[49, 50, 51], [50, 50, 50]] }).value.hitsBeforeDiversion, [1, 0])
      assert.equal(conventionalWarheads({ ...strike, cappedPercent: 0 }).value.allMissShare, 1)
      assert.equal(conventionalWarheads({ ...strike, cappedPercent: 100 }).value.allMissShare, 0)
      assert.equal(conventionalWarheads({ ...strike, survivors: 0, rolls: [] }).value.attempts, 0)
      for (const change of [{ payload: 'laser' }, { stages: 1 }, { warheads: 0 }, { strength: NaN }, { target: 'population' }, { target: 'missile' }, { cappedPercent: 101 }, { rolls: [[51], [51]] }, { rolls: [[0, 1, 1], [1, 1, 1]] }]) unavailable(conventionalWarheads({ ...strike, ...change }))
    }],
    ['Jamming changes strike accuracy before any ship diversion', () => {
      for (const [eccm, percent, expectedHits] of [[3, 15.8203125, 0.9], [4, 50, 3]]) {
        const missile = { speed: 50000, atg: 1, eccm, secondStageId: 0, warheads: 3 }
        const scenario = hit.hitScenario({ missile, targetSpeed: 10000, jammer: 4 })

        assert.equal(scenario.capped.value, percent)
        assert.equal(conventionalWarheads({ ...strike, cappedPercent: scenario.capped.value }).value.expectedHits, expectedHits)
      }
    }],
    ['Conditional estimates are versioned separately from the design accounting', () => {
      const design = { engine: { sizeMsp: 1, power: 10, cost: 1, fuelEfficiency: 1 }, options: { retarget: 1, terminal: 1 }, tech: { warhead: 4 }, warheadMsp: 3, warheads: 3, decoys: 2 }
      const { efficacy } = designs.evaluateMissile(design, { scenario: { targetSpeed: 0, jammer: 0, modifier: 1 } })

      assert.deepEqual(efficacy.advancedModel, { id: 'validated-advanced', version: '3.3.1', supportedOptions: ['retargeting', 'onboardDecoys', 'missileEcm', 'shipDecoy', 'multipleWarheads'] })
      assert.equal(efficacy.effects.find(({ id }) => id === 'allMiss').value, 0)
      const pod = designs.evaluateMissile({ ...design, groundPod: true }, { scenario: { targetSpeed: 0, jammer: 0, modifier: 1 } })
      assert.equal(pod.efficacy.effects.find(({ id }) => id === 'allMiss').value, null)
      for (const id of ['allMiss', 'warheadHits', 'retargeting', 'ecmDecoys', 'missileEcm']) {
        assert.ok(efficacy.excluded.some((entry) => entry.id === id))
        assert.ok(!efficacy.counted.some((entry) => entry.id === id))
      }
      assert.ok(designs.evaluateMissile({ shipDecoy: true, warheadMsp: 5 }).efficacy.excluded.some(({ id }) => id === 'shipDecoy'))
      for (const result of [missileRetention({ target: 'population', arrivals: 0, level: 0 }), onboardDecoys({ defence: 'ciws', shots: [], remaining: 0 }), defensiveSelection(selection), shipDecoyRequest({ incomingMsp: 0, thresholdMsp: 100, armourFraction: 1 }), shipDecoyDiversion(ship), conventionalWarheads(strike)]) {
        assert.equal(result.status, 'estimated')
        assert.deepEqual(result.model, efficacy.advancedModel)
        assert.ok(provenance.ruleSupports(result.rule.id, '3.3.1'))
        assert.equal(provenance.ruleSupports(result.rule.id, '3.3.0'), false)
      }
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
  console.log(`${passed} of ${cases.length} advanced missile checks passed`)
}

run().catch((error) => {
  console.error(error)
  process.exitCode = 1
})
