const payload = (kind, label, role, shipAttack, defence) => Object.freeze({ kind, label, role, shipAttack, defence })

// A salvo target makes an interceptor. The same round can be fired at a ship under a different order.
const conventional = payload('conventional', 'Conventional warhead', 'Ship strike or interception', true, true)
const multiple = payload('multiple', 'Multiple warheads', 'Separate hit rolls per missile', true, true)
const radiation = payload('enhanced-radiation', 'Enhanced radiation', 'Reduced explosive strength against ships', true, true)
const multipleRadiation = payload('multiple-enhanced-radiation', 'Multiple enhanced-radiation warheads', 'Reduced strength split between warheads', true, true)
const laser = payload('laser', 'Laser warhead', 'Laser strike or explosive interception', true, true)
const interceptor = payload('interceptor', 'Anti-missile missile', 'Interception of a salvo', false, true)
const carrier = payload('carrier', 'Missile carrier', 'Releases a second stage', null, null)
const mine = payload('mine', 'Stationary mine', 'Releases a second stage within range', null, null)
const decoy = payload('ship-decoy', 'Ship decoy', 'Diverts hits from the ship', false, true)
const sensor = payload('sensor', 'Sensor platform', 'Detection and tracking', false, null)
const survey = payload('geo-survey', 'Geo survey probe', 'Geological survey only', false, false)
const ground = payload('ground', 'Ground attack pod', 'No ship warhead', false, false)
const inert = payload('inert', 'No attack payload', 'No moving warhead or second stage', false, false)
const unknown = payload('unknown', 'Unknown payload', 'Missing or conflicting design details', null, null)

export const ATTACK_PAYLOADS = Object.freeze([conventional, multiple, radiation, multipleRadiation, laser, interceptor, carrier, mine, decoy, sensor, survey, ground, inert, unknown].map(({ kind, label, role, shipAttack, defence }) => Object.freeze({ value: kind, text: label, role, shipAttack, defence })))

const nonNegative = (value) => Number.isFinite(value) && value >= 0
const count = (value) => Number.isSafeInteger(value) && value >= 0

export const classifyAttackPayload = (missile) => {
  if (!missile) {
    return unknown
  }

  const { ShipDecoy, Speed, WarheadStrength, RadDamage, LaserWarhead, MultipleWarheads, SecondStageID, NumSS, GroundShots } = missile

  if ((ShipDecoy !== 0 && ShipDecoy !== 1) || !nonNegative(Speed) || !nonNegative(WarheadStrength) || !nonNegative(RadDamage) || !nonNegative(LaserWarhead) || !nonNegative(GroundShots) || !count(MultipleWarheads) || !MultipleWarheads || !count(SecondStageID) || !count(NumSS) || (SecondStageID === 0) !== (NumSS === 0)) {
    return unknown
  }

  if (ShipDecoy) {
    return Speed === 0 && WarheadStrength > 0 && !RadDamage && !LaserWarhead && MultipleWarheads === 1 && !NumSS && !GroundShots ? decoy : unknown
  }

  if (GroundShots) {
    return !WarheadStrength && !LaserWarhead && !RadDamage && !NumSS ? ground : unknown
  }

  if (NumSS) {
    if (SecondStageID === missile.MissileID || !count(missile.SeparationRange)) {
      return unknown
    }

    return Speed === 0 ? mine : carrier
  }

  if (LaserWarhead && (!WarheadStrength || MultipleWarheads !== 1 || !count(missile.LaserWarheadRangeModifier) || !missile.LaserWarheadRangeModifier || !nonNegative(missile.MinDetonationRange) || !nonNegative(missile.MaxDetonationRange) || missile.MinDetonationRange > missile.MaxDetonationRange)) {
    return unknown
  }

  if (!Speed || !WarheadStrength) {
    const { SensorStrength, ThermalStrength, EMStrength, Geostrength } = missile

    if (!nonNegative(SensorStrength) || !nonNegative(ThermalStrength) || !nonNegative(EMStrength) || !nonNegative(Geostrength) || (!WarheadStrength && RadDamage)) {
      return unknown
    }

    if (SensorStrength || ThermalStrength || EMStrength) {
      return sensor
    }

    return Geostrength ? survey : inert
  }

  if (LaserWarhead) {
    return laser
  }

  if (RadDamage > WarheadStrength) {
    return MultipleWarheads > 1 ? multipleRadiation : radiation
  }

  if (RadDamage !== WarheadStrength) {
    return unknown
  }

  return MultipleWarheads > 1 ? multiple : conventional
}
