const assert = require('./lib/bounded-assert')
const { loadUtilities } = require('./lib/utilities')

// Relevant design fields from game 160, followed by hand cases using the same design name.
const dart = { MissileID: 174623, Name: 'Dart Anti-Ship Missile', Speed: 13822.2, WarheadStrength: 5, RadDamage: 5, ShipDecoy: 0, GroundShots: 0, MultipleWarheads: 1, LaserWarhead: 0, LaserWarheadRangeModifier: 10000, MinDetonationRange: 0, MaxDetonationRange: 0, SecondStageID: 0, NumSS: 0, SeparationRange: 0, SensorStrength: 0, ThermalStrength: 0.08, EMStrength: 0, Geostrength: 0, Lurker: 0, NumDecoys: 3 }
const spear = { ...dart, MissileID: 174629, Name: 'Spear AMM', Speed: 23000, WarheadStrength: 1, RadDamage: 1, ThermalStrength: 0, NumDecoys: 0 }
const dagger = { ...spear, MissileID: 174784, Name: 'Dagger Anti-Ship Missile', Speed: 45111.1, WarheadStrength: 10.001, RadDamage: 10.001, LaserWarhead: 4.8, LaserWarheadRangeModifier: 50000, MinDetonationRange: 50000, MaxDetonationRange: 79006.4 }
const ballista = { ...spear, MissileID: 174718, Name: 'Ballista Ship Decoy', Speed: 0, WarheadStrength: 4200, RadDamage: 0, ShipDecoy: 1 }
const scythe = { ...spear, MissileID: 174871, Name: 'Scythe Anti-Ship Missile', Speed: 0, WarheadStrength: 34, RadDamage: 34 }
const probe = { ...dart, WarheadStrength: 0, RadDamage: 0 }
const carrier = { ...probe, SecondStageID: 174629, NumSS: 3, SeparationRange: 200000 }

const run = async () => {
  const { 'attack-payloads': { classifyAttackPayload, ATTACK_PAYLOADS } } = await loadUtilities(['attack-payloads'])
  const cases = [
    ['Dart carries onboard decoys, not a ship decoy', dart, 'conventional', true, true],
    ['Spear can strike ships despite its AMM name', spear, 'conventional', true, true],
    ['Dagger uses laser damage despite positive radiation', dagger, 'laser', true, true],
    ['Ballista strength is a signature', ballista, 'ship-decoy', false, true],
    ['Scythe cannot reach a ship or deploy a stage', scythe, 'inert', false, false],
    ['Lurking does not change the warheads', { ...dart, Lurker: 1, MultipleWarheads: 3 }, 'multiple', true, true],
    ['Reduced explosive strength', { ...dart, WarheadStrength: 2.5, RadDamage: 10 }, 'enhanced-radiation', true, true],
    ['Radiation and multiple warheads', { ...dart, WarheadStrength: 2.5, RadDamage: 10, MultipleWarheads: 2 }, 'multiple-enhanced-radiation', true, true],
    ['Delivery takes precedence over a parent warhead', { ...carrier, WarheadStrength: 2, RadDamage: 2 }, 'carrier', null, null],
    ['Stationary carrier', { ...carrier, Speed: 0 }, 'mine', null, null],
    ['Moving thermal probe', probe, 'sensor', false, null],
    ['Stationary active sensor', { ...probe, Speed: 0, ThermalStrength: 0, SensorStrength: 1 }, 'sensor', false, null],
    ['Passive EM buoy', { ...probe, Speed: 0, ThermalStrength: 0, EMStrength: 1 }, 'sensor', false, null],
    ['Geo only', { ...probe, ThermalStrength: 0, Geostrength: 1 }, 'geo-survey', false, false],
    ['Ground pod does not supply ship damage', { ...probe, GroundShots: 4, GroundDamage: 12 }, 'ground', false, false],
    ['No design', null, 'unknown', null, null],
    ['Unknown decoy flag', { ...dart, ShipDecoy: null }, 'unknown', null, null],
    ['Contradictory decoy and laser', { ...dagger, ShipDecoy: 1 }, 'unknown', null, null],
    ['Laser designer limits count to one', { ...dagger, MultipleWarheads: 2 }, 'unknown', null, null],
    ['Reversed standoff interval', { ...dagger, MinDetonationRange: 80000 }, 'unknown', null, null],
    ['Missing stage ID', { ...carrier, SecondStageID: 0 }, 'unknown', null, null],
    ['Missing stage count', { ...carrier, NumSS: 0 }, 'unknown', null, null],
    ['Self-referencing stage', { ...carrier, SecondStageID: 174623 }, 'unknown', null, null],
    ['No warhead count', { ...dart, MultipleWarheads: 0 }, 'unknown', null, null],
    ['Fractional count', { ...dart, MultipleWarheads: 1.5 }, 'unknown', null, null],
    ['Unrecognised radiation split', { ...dart, RadDamage: 2 }, 'unknown', null, null],
    ['Non-finite speed', { ...dart, Speed: Infinity }, 'unknown', null, null],
    ['Unknown sensor strength', { ...probe, ThermalStrength: null }, 'unknown', null, null],
  ]

  for (const [name, row, expected, attack, intercept] of cases) {
    const { kind, shipAttack, defence } = classifyAttackPayload(row)

    assert.deepEqual([kind, shipAttack, defence], [expected, attack, intercept], name)
  }

  const roles = ATTACK_PAYLOADS.map(({ value, shipAttack, defence }) => [value, shipAttack, defence])

  assert.deepEqual(roles.find(([value]) => value === 'interceptor'), ['interceptor', false, true], 'A manual interception has a salvo target')
  assert.deepEqual(roles.find(([value]) => value === 'ship-decoy'), ['ship-decoy', false, true], 'A manual ship decoy is defensive ordnance')
  console.log(`${cases.length + 2} of ${cases.length + 2} attack payload checks passed`)
}

run().catch((error) => {
  console.error(error)
  process.exitCode = 1
})
