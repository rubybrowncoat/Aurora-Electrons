import { ZERO, add, fromDouble, multiply, toNumber } from './decimal'
import { burnPerHour, classSpeed, fullPowerRangeKm } from './design-rules'

const countParts = (parts) => parts.reduce((total, part) => (total !== null && Number.isFinite(part.count) ? total + part.count : null), 0)
const sizeKnown = (part) => Number.isFinite(part.sizeHS) && Number.isFinite(part.count)

// A float product such as 100 × 0.29 could otherwise lose a whole EP at the cut. Apply the cut only after adding every engine design.
const mountedPower = (engines) => {
  let power = ZERO

  for (const engine of engines) {
    if (!Number.isFinite(engine.power) || !Number.isFinite(engine.count)) {
      return null
    }

    power = add(power, multiply(fromDouble(engine.power), fromDouble(engine.count)))
  }

  return toNumber(power)
}

const rangeKm = (fuel, enginePower, fuelPerEph, speed) => (Number.isFinite(fuel) && enginePower > 0 && fuelPerEph > 0 && Number.isFinite(speed) ? fullPowerRangeKm({ fuel, enginePower, fuelPerEph, speed }) : null)

// Compare a split class as saved with the engines it mounts. Movement uses the class rate at current power. Summing each engine's own burn instead gives the planner's comparison, not a record of fuel spent.
export const classPropulsionBasis = (shipClass) => {
  const { stored, engines, drives, tanks, sizeHS, hullHS, driveHS, fuel } = shipClass
  const summedPower = mountedPower(engines)
  const truncatedPower = summedPower === null ? null : Math.trunc(summedPower)
  const powerMatches = summedPower === null || !Number.isFinite(stored.enginePower) ? null : stored.enginePower === summedPower || stored.enginePower === truncatedPower
  const summedSpeed = summedPower > 0 && sizeHS > 0 ? classSpeed({ enginePower: summedPower, sizeHS }) : null
  const summedBurn = summedPower !== null && engines.every((engine) => Number.isFinite(engine.fuelPerEph)) ? shipClass.burnFull : null
  const summedEfficiency = summedPower > 0 && summedBurn !== null ? summedBurn / summedPower : null
  const savedBurn = Number.isFinite(stored.enginePower) && Number.isFinite(stored.fuelPerEph) ? burnPerHour(stored) : null

  return {
    tankCount: countParts(tanks),
    driveCount: countParts(drives),
    otherHS: Number.isFinite(sizeHS) && engines.every(sizeKnown) && tanks.every(sizeKnown) && drives.every(sizeKnown) ? hullHS - driveHS : null,
    mixed: engines.length > 1,
    powerMatches,
    truncatedPower,
    summedPower,
    summedSpeed,
    savedBurn,
    summedBurn,
    summedEfficiency,
    savedRangeKm: rangeKm(fuel, stored.enginePower, stored.fuelPerEph, stored.speed),
    summedRangeKm: rangeKm(fuel, summedPower, summedEfficiency, summedSpeed),
  }
}
