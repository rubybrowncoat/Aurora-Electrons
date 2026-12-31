// The game's design rules, for the planners: what a component or a class built from the race's tech comes out at, as the game's design windows work it out. Pure functions with the units in their argument names: sizes in hull spaces (HS), power in engine power (EP), fuel in litres, speed in km/s, distance in km, cost in BP. docs/DATABASE.md § Design rules states each rule in prose.

import { combine, envelope, getRule, isAvailable, ofRule, registerRule, STATUS, unavailable } from './provenance'
import { divide, fitsDouble, floor, fromDouble, fromString, greater, less, multiply, negate, negative, round, toDouble, toInteger, toNumber } from './decimal'
import { HIT_RULES, hitScenario } from './missile-hit'
import { ADVANCED_MODEL, ADVANCED_RULES, conventionalWarheads } from './missile-advanced'
import { PACKAGE_STATUS, packerFor } from './tank-packing'

export { PACKAGE_STATUS, REQUEST_TOLERANCE, createTankPacker, meetsRequest, packerFor } from './tank-packing'

export const TONS_PER_HS = 50
export const THRUST_EXPONENT = 2.5
export const MAX_SPEED = 270000
export const COMMERCIAL_JUMP_MULTIPLIER = 5
// An engine is commercial from this size up, at this thrust or less; any other engine is military.
export const COMMERCIAL_ENGINE_MIN_HS = 25
export const COMMERCIAL_ENGINE_MAX_THRUST = 0.5
// The squadron size and radius techs the game's automatic jump drive uses (its "Add jump drive" button), whatever the race has researched.
export const DEFAULT_SQUADRON_SIZE_TECH = 819
export const DEFAULT_SQUADRON_RADIUS_TECH = 827
// The drive type techs: a military drive, and a commercial one, which moves five times the size it is designed for.
export const MILITARY_JUMP_DRIVE_TECH = 33302
export const COMMERCIAL_JUMP_DRIVE_TECH = 33303

// Rounds a midpoint to the even neighbour, as the game's rounding does, so 0.125 at 2 decimals is 0.12 and 2.5 is 2.
export const roundHalfEven = (value, decimals = 0) => {
  const factor = 10 ** decimals
  const scaled = value * factor
  const floor = Math.floor(scaled)

  if (Math.abs(scaled - floor - 0.5) < 1e-9) {
    return (Math.abs(floor) % 2 === 0 ? floor : floor + 1) / factor
  }

  return Math.round(scaled) / factor
}

// Cuts a positive value to a whole number, as the game's decimal sums do, without letting float error take 7 down to 6.9999999.
const floorExact = (value) => Math.floor(value + 1e-9)

// An engine as the game designs it from an engine tech (`engineTech` EP per HS), a fuel consumption tech (`fuelTech` litres per EP-hour at thrust 1 and 10 HS), a thermal reduction tech (`thermalTech` the share of the power that shows as heat, `thermalCost` what that reduction multiplies the cost by), a thrust modifier and a size in HS. Returns { power, fuelPerEph, fuelPerHour, commercial, cost, crew, htk, explosionChance, maxExplosion, thermal, sizeHS, tons }: `fuelPerEph` litres per EP-hour, `fuelPerHour` litres an hour at full power, `explosionChance` a percentage.
export const engineDesign = ({ sizeHS, thrust, engineTech, fuelTech, thermalTech = 1, thermalCost = 1 }) => {
  const power = roundHalfEven(engineTech * sizeHS * thrust, 2)
  const fuelPerEph = fuelTech * thrust ** THRUST_EXPONENT * Math.sqrt(10 / sizeHS)
  const costMultiplier = thermalTech < 1 ? thermalCost : 1
  const cost = Math.max(5, power / 2 * costMultiplier * (thrust < 1 ? thrust : 1))

  return {
    power,
    fuelPerEph,
    fuelPerHour: power * fuelPerEph,
    commercial: sizeHS >= COMMERCIAL_ENGINE_MIN_HS && thrust <= COMMERCIAL_ENGINE_MAX_THRUST,
    cost,
    crew: Math.max(1, roundHalfEven(sizeHS * thrust)),
    htk: Math.max(1, floorExact(Math.sqrt(sizeHS))),
    explosionChance: floorExact(thrust * 10),
    maxExplosion: floorExact(power / 4),
    thermal: thermalTech * power,
    sizeHS,
    tons: sizeHS * TONS_PER_HS,
  }
}

// A class's top speed in km/s from its engines' total power and its size: the power per HS times 1,000, cut to a whole number and capped at 270,000.
export const classSpeed = ({ enginePower, sizeHS }) => {
  return sizeHS > 0 ? Math.min(MAX_SPEED, floorExact(enginePower / sizeHS * 1000)) : 0
}

// Litres an hour a ship's engines burn at a share of their power (`fraction`, 1 at full speed): the burn scales with the speed, so the range doesn't.
export const burnPerHour = ({ enginePower, fuelPerEph, fraction = 1 }) => {
  return enginePower * fraction * fuelPerEph
}

// The km a ship covers on `fuel` litres, at any one speed, as the class window works it out at full power.
export const fullPowerRangeKm = ({ fuel, enginePower, fuelPerEph, speed }) => {
  const burn = burnPerHour({ enginePower, fuelPerEph })

  return burn > 0 ? fuel / burn * speed * 3600 : 0
}

// The hours `fuel` litres last at a share of the engines' power.
export const enduranceHours = ({ fuel, enginePower, fuelPerEph, fraction = 1 }) => {
  const burn = burnPerHour({ enginePower, fuelPerEph, fraction })

  return burn > 0 ? fuel / burn : 0
}

// The exact decimals the top-speed cut needs: the scale from power per size to speed, the ±1 a whole top speed starts at, and the two ends of the signed 32-bit integer the game casts the top speed to. The division and the multiplication at the cut are exact decimals (utilities/decimal.js), as the game's own decimal type works them out, so the boundary is the game's and not the float tolerance of the top-speed rule.
const SPEED_ONE = fromString('1')
const SPEED_MINUS_ONE = fromString('-1')
const SPEED_SCALE = fromString('1000')
const SPEED_INTEGER_MAX = fromString('2147483647')
const SPEED_INTEGER_MIN = fromString('-2147483648')

// The whole number a cast cuts a decimal to, towards zero.
const truncate = (value) => (negative(value) ? negate(floor(negate(value))) : floor(value))

// The class's top speed as the game's exact decimal, or null where the game's own arithmetic overflows its decimal type: a speed that large is far past the integer the cast holds, and the game's catch returns 0 for it as it does for the cast.
const exactTopSpeed = (mountedPower, sizeHS) => {
  try {
    return multiply(divide(fromDouble(mountedPower), fromDouble(sizeHS)), SPEED_SCALE)
  } catch (error) {
    if (!(error instanceof RangeError)) {
      throw error
    }

    return null
  }
}

// Whether the class's top speed leaves no signature: a ratio a hair under a thousandth of the size cuts to 0, where the top-speed rule's float tolerance would round it up to a whole number, and the game's division by that top speed fails; a top speed beyond the signed 32-bit integer the game casts it to overflows the cast. Either reaches the game's catch and returns 0 before the floor, so both leave no signature. A figure beyond the range of the game's decimal type is no figure the game can hold, and the top-speed rule decides it; a size that is no positive number has no top speed.
const topSpeedLeavesNoSignature = (mountedPower, sizeHS) => {
  if (!(sizeHS > 0)) {
    return true
  }

  if (!fitsDouble(mountedPower) || !fitsDouble(sizeHS)) {
    return classSpeed({ enginePower: mountedPower, sizeHS }) === 0
  }

  const speed = exactTopSpeed(mountedPower, sizeHS)

  if (speed === null) {
    return true
  }

  if (less(speed, SPEED_ONE) && greater(speed, SPEED_MINUS_ONE)) {
    return true
  }

  const whole = truncate(speed)

  return less(whole, SPEED_INTEGER_MIN) || greater(whole, SPEED_INTEGER_MAX)
}

// A ship's thermal signature: a twentieth of its size with no move orders; with move orders and no engine, nothing; with an engine, the engines' power times their thermal rating (`stealthRating`, the engine design's thermal share) times the share of top speed it moves at, never under that floor. The top speed is the engines' mounted power (`mountedPower`, before their thermal rating) over the size times 1,000, cut to a signed integer, and a top speed of 0, or one past that integer's range, leaves no signature at all rather than the floor. `hasMoveOrders`, `hasEngine` and `mountedPower` are required and have no default, as a ship with move orders and no engine shows nothing rather than the floor.
export const thermalSignature = ({ enginePower, stealthRating, fraction, hasMoveOrders, hasEngine, mountedPower, sizeHS }) => {
  if (typeof hasMoveOrders !== 'boolean' || typeof hasEngine !== 'boolean') {
    throw new TypeError('The thermal signature takes whether the ship has move orders and whether it has an engine')
  }

  if (!hasMoveOrders) {
    return sizeHS / 20
  }

  if (!hasEngine) {
    return 0
  }

  if (!Number.isFinite(mountedPower)) {
    throw new TypeError('The thermal signature takes the engines\' mounted power, which sets the class\'s top speed')
  }

  if (topSpeedLeavesNoSignature(mountedPower, sizeHS)) {
    return 0
  }

  return Math.max(sizeHS / 20, enginePower * stealthRating * fraction)
}

// A class's stored thermal signature: the sum over its engines (`engines` of { power, thermalRating, count }) of the count times the power times the thermal rating, so the engines weigh by their power and never as an unweighted mean of their ratings.
export const classThermal = ({ engines }) => {
  return engines.reduce((total, { power, thermalRating, count }) => total + count * power * thermalRating, 0)
}

// The package of fuel tanks that holds `litres` from `tanks` ({ id, name, sizeHS, litres, cost, crew }) in the fewest HS, then the fewest BP, then the fewest tanks (`objective: 'lightest'`, the default), or in the fewest BP first (`'cheapest'`). The game has no packing rule; the objective is the planner's own, and the package is its exact optimum, worked out by the table solver of tank-packing.js, which also names the request tolerance. Returns { status ('optimal', 'bound-exhausted' or 'infeasible'), reason, complete (the answer is proved), feasible (the picks hold the litres), objective, requestedLitres, litres (delivered), excessLitres, count, sizeHS, cost, crew (null when a tank's crew is unknown), picks: [{ ...tank, count }] }, largest tank first. A caller that packs many requests from one list gets the packer once with `packerFor(tanks)`, which keeps its tables.
export const packTanks = ({ litres, tanks, objective = 'lightest' }) => packerFor(tanks).pack(litres, objective)

const PACKAGE_REASONS = {
  'table-cap': 'the request is larger than the largest table the planner builds and no repeating pattern was proved',
  'catalogue-not-whole': 'the tank figures cannot be made whole numbers',
  'request-too-large': 'the request is too large to size exactly',
}

const PACKAGE_MISSING = {
  'no-usable-tank': 'a fuel tank with known litres, size and cost',
  'invalid-request': 'a valid litres request',
  'request-not-finite': 'a finite litres request',
}

// A package's HS as a result of design.packTanks: the planner's own policy ('assumed') when the package is proved the best, 'estimated' when a bound ran out and it is only a package that holds the litres, unavailable when no package is known.
export const tankPackageResult = (pack) => {
  if (!pack.feasible) {
    return unavailable({ rule: 'design.packTanks', units: 'HS', missing: [PACKAGE_MISSING[pack.reason] || `a package: ${PACKAGE_REASONS[pack.reason] || 'none was found'}`] })
  }

  const inputs = { present: ['tank sizes', 'tank litres', 'tank costs'] }

  if (pack.status === PACKAGE_STATUS.OPTIMAL) {
    return ofRule({ rule: 'design.packTanks', value: pack.sizeHS, units: 'HS', inputs })
  }

  return envelope({ value: pack.sizeHS, status: STATUS.ESTIMATED, rule: 'design.packTanks', units: 'HS', inputs, assumptions: [`The package holds the litres but is not proved the ${pack.objective}: ${PACKAGE_REASONS[pack.reason] || pack.reason}`] })
}

// A jump drive as the game designs it for ships up to `shipSizeHS`, from the jump drive efficiency tech (`efficiency`) and the cost multipliers of the squadron size and radius techs. A commercial drive is five times the size and moves five times the ships. Returns { sizeHS, capacityHS, cost, crew, htk, minerals, commercial, modifiedEfficiency }.
export const jumpDriveDesign = ({ shipSizeHS, efficiency, squadronSizeCost = 1, squadronRadiusCost = 1, commercial = false }) => {
  const scaling = Math.max(1, (shipSizeHS / 20) ** 0.25)
  const modifiedEfficiency = efficiency * scaling
  const sizeHS = shipSizeHS / modifiedEfficiency
  const cost = shipSizeHS / efficiency * squadronSizeCost * squadronRadiusCost * 5

  return {
    sizeHS: commercial ? roundHalfEven(sizeHS * COMMERCIAL_JUMP_MULTIPLIER, 2) : sizeHS,
    capacityHS: commercial ? shipSizeHS * COMMERCIAL_JUMP_MULTIPLIER : shipSizeHS,
    cost,
    crew: roundHalfEven(sizeHS * 2),
    htk: floorExact(Math.sqrt(sizeHS)),
    minerals: { Duranium: cost * 0.2, Sorium: cost * 0.8 },
    commercial,
    modifiedEfficiency,
  }
}

// The design window lists a drive's capacity in tons as 1 to 999 steps of 10, 100, 1,000 or 10,000 t, for both kinds of drive.
const JUMP_CAPACITY_STEPS = [10, 100, 1000, 10000]
const JUMP_CAPACITY_COUNT = 999

// The least capacity (HS) the design window lists that holds a ship of `shipSizeHS`, or null past the largest it lists.
export const listedJumpCapacityHS = (shipSizeHS) => {
  for (const step of JUMP_CAPACITY_STEPS) {
    // Converting to tons and back can move the last digit, so the count is settled in HS.
    let count = Math.max(1, Math.floor(shipSizeHS * TONS_PER_HS / step))

    if (count * step / TONS_PER_HS < shipSizeHS) count++
    if (count <= JUMP_CAPACITY_COUNT) return count * step / TONS_PER_HS
  }

  return null
}

const SELF_JUMP_PASSES = 1000

// The jump drive the game adds to a class of `hullHS` without one: the smallest whole design size, from the class's size rounded up (a fifth of it for a commercial drive), whose drive moves the class with the drive aboard. Each pass goes straight to the size the last total needs, which no smaller drive can meet. The game also re-sizes the armour as the class grows; this keeps the rest of the hull as it is (class-jump.js settles the whole class). Returns the drive with `designHS` (the size it was designed for) and `totalHS` (the hull with it), or null without an efficiency tech or when no drive is found within the pass limit.
export const selfJumpDrive = ({ hullHS, efficiency, squadronSizeCost = 1, squadronRadiusCost = 1, commercial = false }) => {
  if (!(efficiency > 0)) {
    return null
  }

  const multiplier = commercial ? COMMERCIAL_JUMP_MULTIPLIER : 1
  let designHS = Math.ceil(hullHS / multiplier)

  for (let pass = 0; pass < SELF_JUMP_PASSES; pass++) {
    const drive = jumpDriveDesign({ shipSizeHS: designHS, efficiency, squadronSizeCost, squadronRadiusCost, commercial })
    const totalHS = hullHS + drive.sizeHS

    if (totalHS <= drive.capacityHS) {
      return { ...drive, designHS, totalHS }
    }

    designHS = Math.max(designHS + 1, Math.ceil(totalHS / multiplier))
  }

  return null
}

// Ship maintenance: the class window's own figures, from a design alone. Component type ids as the game stores them in FCT_ShipDesignComponents.ComponentTypeID.
export const ARMOUR_COMPONENT_TYPE = 11
export const ENGINEERING_COMPONENT_TYPE = 31
export const MAINTENANCE_STORAGE_COMPONENT_TYPE = 47
// A class's engineering is judged against this share of its size (HS of engineering per HS of hull); a class without engineering fails at this many percent a year per HS instead.
export const ENGINEERING_COVERAGE = 0.04
export const UNENGINEERED_AFR_PER_HS = 10
// The most years the class window's maintenance loop runs.
export const MAINTENANCE_LIFE_YEARS = 200

// Rounds a positive value up to a whole number, without letting float error take 3 up to 4 (a 0.1 HS component times 30 is 3.0000000000000004).
const ceilExact = (value) => Math.ceil(value - 1e-9)

const given = (value) => value !== null && value !== undefined && value !== '' && Number.isFinite(Number(value))

const positive = (value) => given(value) && Number(value) > 0

const nonNegative = (value) => given(value) && Number(value) >= 0

const KIND_FLAGS = [true, false, 1, 0]

// Splits [name, ok, reason] checks into the inputs present and the ones missing; a missing input is named by its reason where it has one.
const gather = (checks) => ({ present: checks.filter(([, ok]) => ok).map(([name]) => name), missing: checks.filter(([, ok]) => !ok).map(([name, , reason]) => reason || name) })

const REACTOR_TWO = fromString('2')
const SHIP_REACTOR_BP = fromString('3')

// The reactor tech supplies the output factor. The boost tech supplies both the multiplier and the explosion chance in per cent. Only the square root uses floating point. The rounded output per five seconds sets the cost and maximum explosion size.
export const shipReactorDesign = (input) => {
  const { sizeHS, factor, boost, explosionChance } = input || {}
  const rule = 'design.shipReactor'
  const { present, missing } = gather([
    ['sizeHS', Number.isFinite(sizeHS) && sizeHS > 0],
    ['factor', Number.isFinite(factor) && factor > 0],
    ['boost', Number.isFinite(boost) && boost > 0],
    ['explosionChance', Number.isFinite(explosionChance) && explosionChance >= 0 && explosionChance <= 100],
  ])

  if (missing.length) return unavailable({ rule, present, missing })

  try {
    const size = fromDouble(sizeHS)
    const rating = fromDouble(factor)
    const multiplier = fromDouble(boost)

    if (!size.m || !rating.m || !multiplier.m) return unavailable({ rule, present, missing: ['size and tech values above zero in game decimals'] })

    const root = fromDouble(Math.sqrt(toDouble(size)))
    const output = round(multiply(multiply(multiply(rating, size), root), multiplier), 2)
    const cost = toNumber(round(multiply(output, SHIP_REACTOR_BP), 1))
    const crew = toInteger(round(multiply(size, REACTOR_TWO), 0))
    const hullSpaces = toNumber(size)
    const htk = Math.max(toInteger(floor(divide(size, REACTOR_TWO))), hullSpaces >= 1 ? 1 : 0)
    const maxExplosionSize = toInteger(round(divide(output, REACTOR_TWO), 0))

    if (crew > 2147483647 || maxExplosionSize > 2147483647) return unavailable({ rule, present, missing: ['crew and maximum explosion size within the game’s integer range'] })

    const minerals = { Duranium: 0, Neutronium: 0, Corbomite: 0, Tritanium: 0, Boronide: cost, Mercassium: 0, Vendarite: 0, Sorium: 0, Uridium: 0, Corundium: 0, Gallicite: 0 }

    return ofRule({ rule, inputs: { present }, value: { sizeHS: hullSpaces, powerOutput: toNumber(output), cost, crew, htk, explosionChance: toInteger(floor(fromDouble(explosionChance))), maxExplosionSize, military: true, minerals } })
  } catch (error) {
    if (!(error instanceof RangeError)) throw error

    return unavailable({ rule, present, missing: ['reactor figures within the game’s decimal range'] })
  }
}

// The class's engineering MSP: half its cost over its engineering coverage factor (`engineeringValue` the sum of the engineering components' value times count, `cost` the class's BP), cut to a whole number. Not applicable, with the reason named, for a class with no engineering (its supplies are its storage alone) or no cost; never 0.
export const engineeringMsp = ({ sizeHS, cost, engineeringValue }) => {
  const rule = 'design.engineeringMsp'
  const { present, missing } = gather([
    ['class size', positive(sizeHS), 'class size above zero'],
    ['class cost', given(cost) && Number(cost) >= 0, 'the class cost'],
    ['engineering', nonNegative(engineeringValue), 'the class\'s engineering'],
  ])

  if (!missing.length && Number(cost) === 0) {
    missing.push('class cost above zero: engineering MSP is half the cost, so a class with no cost has none')
  }

  if (!missing.length && Number(engineeringValue) === 0) {
    missing.push('engineering above zero: a class with none has no engineering MSP, its supplies are its maintenance storage alone')
  }

  if (missing.length) {
    return unavailable({ rule, present, missing })
  }

  return ofRule({ rule, value: floorExact(Number(cost) / 2 * Number(engineeringValue) / (Number(sizeHS) * ENGINEERING_COVERAGE)), inputs: { present } })
}

// The MSP the class's maintenance storage components hold: each component's value times its count, cut to a whole number on its own, then summed (`components` as { value, count }). A class with no storage component holds none; that is a known 0.
export const maintenanceStorage = ({ components }) => {
  const rule = 'design.maintenanceStorage'
  const rows = Array.isArray(components) ? components : null
  const { present, missing } = gather([
    ['storage components', rows !== null, 'storage components (the class\'s maintenance storage rows, none if it has none)'],
    ['storage values and counts', rows !== null && rows.every((row) => nonNegative(row.value) && nonNegative(row.count)), 'a storage value and count of zero or more for every component'],
  ])

  if (missing.length) {
    return unavailable({ rule, present, missing })
  }

  return ofRule({ rule, value: rows.reduce((total, row) => total + floorExact(Number(row.value) * Number(row.count)), 0), inputs: { present } })
}

// The class's MSP, as stored in MaintSupplies: engineering MSP plus storage. A class with no engineering (`engineeringValue` of 0) holds its storage alone, which is the game's own figure for it; an unknown engineering, or a class with engineering but no cost, gives no figure.
export const classMaintenanceSupplies = ({ sizeHS, cost, engineeringValue, storage }) => {
  const rule = 'design.classMaintenanceSupplies'
  const stored = maintenanceStorage({ components: storage })

  if (given(engineeringValue) && Number(engineeringValue) === 0) {
    return combine({ rule, parts: { storage: stored }, compute: (values) => values.storage, assumptions: ['no engineering: the class holds its maintenance storage alone'] })
  }

  return combine({ rule, parts: { engineering: engineeringMsp({ sizeHS, cost, engineeringValue }), storage: stored }, compute: (values) => values.engineering + values.storage })
}

// The class's annual failure rate, in percent a year at a maintenance clock of one year (the stored BaseFailureChance): half the size times the coverage factor, `sizeHS` x 0.04 over the engineering. A class with no engineering fails at ten percent a year per HS of size, the game's own flat rate, and the result says so; an unknown engineering gives no figure.
export const annualFailureRate = ({ sizeHS, engineeringValue }) => {
  const rule = 'design.annualFailureRate'
  const { present, missing } = gather([
    ['class size', positive(sizeHS), 'class size above zero'],
    ['engineering', nonNegative(engineeringValue), 'engineering of zero or more'],
  ])

  if (missing.length) {
    return unavailable({ rule, present, missing })
  }

  if (Number(engineeringValue) === 0) {
    return ofRule({ rule, value: Number(sizeHS) * UNENGINEERED_AFR_PER_HS, inputs: { present }, assumptions: ['no engineering: the game\'s flat rate of 10% a year per HS replaces the coverage formula'] })
  }

  return ofRule({ rule, value: Number(sizeHS) / 2 * (Number(sizeHS) * ENGINEERING_COVERAGE / Number(engineeringValue)), inputs: { present } })
}

// The damage allocation table of a class built from `components` in design order, as { sizeHS, count, armour }: each component other than armour takes the next slice of the roll, its size times its count rounded up, and its chance-to-hit threshold is the running total; armour takes none (threshold 0). Returns { chanceToHit: [one threshold per component, in the order given], maxDacRoll: the total }. A class with nothing but armour has no roll and gives no figure. The order of the table is the game's design order, which a saved class does not keep apart from its thresholds; the roll and every slice are the same in any order.
export const damageAllocation = ({ components }) => {
  const rule = 'design.damageAllocation'
  const rows = Array.isArray(components) ? components : null
  const { present, missing } = gather([
    ['components', rows !== null && rows.length > 0, 'components'],
    ['component sizes and counts', rows !== null && rows.every((row) => nonNegative(row.sizeHS) && nonNegative(row.count)), 'a size and count of zero or more for every component'],
  ])

  if (missing.length) {
    return unavailable({ rule, present, missing })
  }

  let total = 0
  const chanceToHit = rows.map((row) => {
    if (row.armour) {
      return 0
    }

    total += ceilExact(Number(row.sizeHS) * Number(row.count))

    return total
  })

  if (total === 0) {
    return unavailable({ rule, present, missing: ['a component other than armour with a size: a class with none has no damage allocation roll'] })
  }

  return ofRule({ rule, value: { chanceToHit, maxDacRoll: total }, inputs: { present } })
}

// The average MSP a failure costs a class: advance through every damage allocation threshold, but weight only components that can suffer maintenance failures, dividing their weighted costs by their total eligible slice width. `components` as { chanceToHit, cost, noMaintFailure }, with an explicit immunity flag on every row. The weights are threshold differences, not component counts or sizes. A class with no eligible slices or only free eligible parts has an average cost of 0; an unread flag or invalid damage allocation gives no figure.
export const averageRepairCost = ({ components, maxDacRoll }) => {
  const rule = 'design.averageRepairCost'
  const rows = Array.isArray(components) ? components : []
  const { present, missing } = gather([
    ['components', rows.length > 0, 'components'],
    ['component thresholds', rows.length > 0 && rows.every((row) => nonNegative(row.chanceToHit)), 'a chance-to-hit threshold of zero or more for every component'],
    ['component maintenance immunity', rows.length > 0 && rows.every((row) => KIND_FLAGS.includes(row.noMaintFailure)), 'whether every component is immune to maintenance failures'],
    ['component costs', rows.length > 0 && rows.every((row) => row.noMaintFailure === true || row.noMaintFailure === 1 || nonNegative(row.cost)), 'a cost of zero or more for every component eligible for maintenance failures'],
    ['damage roll', nonNegative(maxDacRoll), 'the class\'s damage roll'],
  ])

  if (!missing.length && Number(maxDacRoll) === 0) {
    missing.push('a damage roll above zero: a class with none has no damage allocation')
  }

  if (!missing.length && rows.some((row) => Number(row.chanceToHit) > Number(maxDacRoll))) {
    missing.push('component thresholds within the damage roll')
  }

  if (missing.length) {
    return unavailable({ rule, present, missing })
  }

  let previous = 0
  let weighted = 0
  let eligible = 0

  for (const row of [...rows].sort((a, b) => a.chanceToHit - b.chanceToHit)) {
    if (row.noMaintFailure === false || row.noMaintFailure === 0) {
      const width = Number(row.chanceToHit) - previous

      eligible += width
      weighted += Number(row.cost) * width
    }

    previous = Number(row.chanceToHit)
  }

  return ofRule({ rule, value: eligible > 0 ? weighted / eligible : 0, inputs: { present } })
}

// A class's expected maintenance life as the class window works it out, one row a year of an unmaintained clock that is never reset: in year n the failure rate is `baseFailureChance` x n / 100 and the supplies spent that year are `averageRepairCost` times it, so the draw grows by the same step every year; the loop stops in the year the running total passes `maintSupplies`. Returns { life, firstYear, fiveYear, years: [{ year, failureRate, supplyUse, cumulative, remaining, fundedFraction }] } where `life` is the whole years before that year plus the part of it the remainder pays for, to 2 decimals (the game's rounding), `firstYear` the first year's spend and `fiveYear` the game's 5-year figure (15 times it, the sum of years 1 to 5). The last row is the year the supplies run out: `fundedFraction` below 1, `cumulative` the supplies spent. `commercial` is true or false (or 1 or 0 as the save stores it) and has no default; a commercial class has no life. A missing input, no failure (a zero rate or repair cost), or supplies that outlast the 200 years give no figure. This is the class's expected series on a fresh clock: it knows nothing of a ship's actual clock, crew, commanders, location coverage or the supplies it holds now (see `incrementFailureChance`).
export const maintenanceLifeSeries = ({ commercial, baseFailureChance, averageRepairCost: repairCost, maintSupplies }) => {
  const rule = 'design.maintenanceLifeSeries'
  const { present, missing } = gather([
    ['class type (military or commercial)', KIND_FLAGS.includes(commercial), 'class type (military or commercial)'],
    ['base failure chance', nonNegative(baseFailureChance), 'the class\'s annual failure rate'],
    ['average repair cost', nonNegative(repairCost), 'the class\'s average repair cost'],
    ['maintenance supplies', nonNegative(maintSupplies), 'maintenance supplies of zero or more'],
  ])

  if (commercial === true || commercial === 1) {
    missing.unshift('a military class: the game gives a commercial class no maintenance life')
  }

  if (nonNegative(baseFailureChance) && Number(baseFailureChance) === 0) {
    missing.push('a failure chance above zero: a class that never fails has no maintenance life')
  }

  if (nonNegative(repairCost) && Number(repairCost) === 0) {
    missing.push('an average repair cost above zero: a class whose failures cost nothing has no maintenance life')
  }

  if (missing.length) {
    return unavailable({ rule, present, missing })
  }

  const years = []
  let cumulative = 0

  for (let year = 1; year <= MAINTENANCE_LIFE_YEARS; year++) {
    const failureRate = Number(baseFailureChance) * year / 100
    const supplyUse = Number(repairCost) * failureRate

    if (cumulative + supplyUse > Number(maintSupplies)) {
      const fundedFraction = (Number(maintSupplies) - cumulative) / supplyUse

      years.push({ year, failureRate, supplyUse, cumulative: Number(maintSupplies), remaining: 0, fundedFraction })

      const firstYear = Number(repairCost) * Number(baseFailureChance) / 100

      return ofRule({ rule, value: { life: roundHalfEven((year - 1) + fundedFraction, 2), firstYear, fiveYear: firstYear * 15, years }, inputs: { present } })
    }

    cumulative += supplyUse
    years.push({ year, failureRate, supplyUse, cumulative, remaining: Number(maintSupplies) - cumulative, fundedFraction: 1 })
  }

  return unavailable({ rule, present, missing: [`supplies that run out within ${MAINTENANCE_LIFE_YEARS} years`] })
}

// The supplies `maintenanceLifeSeries` has spent by a clock of `ageYears`, for a class that spends `firstYear` MSP in year 1: every whole year's spend and the part of the running year's, spread evenly over it as the series' own last year is.
export const classLifeSpend = ({ firstYear, ageYears }) => {
  const whole = Math.floor(ageYears)

  return firstYear * (whole * (whole + 1) / 2 + (ageYears - whole) * (whole + 1))
}

// The clock age at which that series has spent `spend` MSP: the inverse of `classLifeSpend`, for a `firstYear` above 0.
export const classLifeAge = ({ firstYear, spend }) => {
  const steps = spend / firstYear
  let whole = Math.floor((Math.sqrt(1 + 8 * steps) - 1) / 2)

  // The root can land a hair past a whole year.
  if (whole * (whole + 1) / 2 > steps) {
    whole -= 1
  }

  return whole + (steps - whole * (whole + 1) / 2) / (whole + 1)
}

// The chance, in percent, that a ship suffers a maintenance failure in one game increment, as the game works it out for a ship outside a maintenance location or short of cover. `baseFailureChance` is the ship's own annual failure rate: the class's stored one while all its engineering is undamaged (the game re-reads the ship's engineering each increment, so damage raises it); `clockYears` the years since its last overhaul; `elapsedYears` the increment's length; `uncoveredFraction` 1 away from maintenance and one minus the coverage where capacity or supplies fall short; `crewPerformance` and `engineeringBonus` the ship's crew performance modifier and its combined commander and admin engineering multiplier; `training` whether its fleet is under a training command (doubles the rate). A ship whose clock is at zero is not tested and gives no figure. Every input is the ship's runtime state and has no default.
export const incrementFailureChance = ({ baseFailureChance, clockYears, elapsedYears, uncoveredFraction, crewPerformance, engineeringBonus, training }) => {
  const rule = 'design.incrementFailureChance'
  const { present, missing } = gather([
    ['annual failure rate', nonNegative(baseFailureChance), 'an annual failure rate of zero or more'],
    ['maintenance clock', nonNegative(clockYears), 'a maintenance clock of zero or more years'],
    ['elapsed years', nonNegative(elapsedYears), 'elapsed years of zero or more'],
    ['uncovered fraction', given(uncoveredFraction) && Number(uncoveredFraction) >= 0 && Number(uncoveredFraction) <= 1, 'an uncovered fraction from 0 to 1'],
    ['crew performance', given(crewPerformance), 'the ship\'s crew performance modifier'],
    ['engineering bonus', given(engineeringBonus), 'the combined commander and admin engineering multiplier'],
    ['training command', KIND_FLAGS.includes(training), 'whether the fleet is under a training command'],
  ])

  if (missing.length) {
    return unavailable({ rule, present, missing })
  }

  const base = Number(baseFailureChance) * Number(clockYears)

  if (!(base > 0)) {
    return unavailable({ rule, present, missing: ['a maintenance clock and failure rate above zero: the game does not test a ship whose product is zero'] })
  }

  const rate = (training === true || training === 1) ? base * 2 : base

  return ofRule({ rule, value: Number(elapsedYears) * (rate * Number(uncoveredFraction)) * (2 - Number(crewPerformance)) * (2 - Number(engineeringBonus)), inputs: { present } })
}

// Ship maintenance clocks. A supported overhaul moves the ship's last-overhaul date this many times as fast as time at full support, so its age falls four years a year; ordinary upkeep moves it as fast as time at full support, so its age holds.
export const OVERHAUL_CLOCK_PROGRESS = 5
// The ways a ship's clock runs, as the runtime records name them (utilities/ship-runtime.js): its age follows the support at its location ('support', and a supply ship's 'supply'), is set to now ('reset': a commercial class, a race that is not played, overhauls switched off), moves with time in a shipyard task ('yard'), is moved by a military hangar ('advanced'), only grows because maintenance leaves the ship out ('skipped') or is not known.
export const CLOCK_MODES = Object.freeze(['support', 'supply', 'reset', 'yard', 'advanced', 'skipped', 'unknown'])

// The rule a stepped clock is worked out by: the recovery rule for an overhaul or a share between 0 and 1, the clock rule otherwise.
const clockRuleOf = (overhaul, share) => (overhaul === true || overhaul === 1 || (share > 0 && share < 1) ? 'design.maintenanceClockRecovery' : 'design.maintenanceClock')

// One step of a ship's maintenance clock, as plain values for a caller that steps many ships over many days: { ageYears, overhaul (whether it is still under overhaul), completed (an overhaul that brought the age to 0, after which the game sets the ship operational) }, or null where the rule gives no figure. `mode` is how the ship's clock runs (`CLOCK_MODES`); `overhaul` whether it is under overhaul (true or false); `ageYears` its age now and `elapsedYears` the step, both numbers of zero or more; `support` the share of its need it drew, 0 to 1. A clock that follows its support moves its last-overhaul date by the elapsed time times the support, five times that under overhaul, and never past now, so the age is the age plus the elapsed time less that move, and never below 0: full ordinary support holds the age, none adds the elapsed time. A set-to-now clock is 0 and a ship in a shipyard task keeps its age and its state. A ship carried in a military hangar and a clock whose way is not known give none. `maintenanceClock` is the same step as a provenance result.
export const clockStep = ({ mode, overhaul, ageYears, elapsedYears, support }) => {
  if (!(Number.isFinite(ageYears) && ageYears >= 0 && Number.isFinite(elapsedYears) && elapsedYears >= 0)) {
    return null
  }

  if (mode === 'reset') {
    return { ageYears: 0, overhaul: false, completed: false }
  }

  if (mode === 'yard') {
    return { ageYears, overhaul, completed: false }
  }

  if (mode === 'skipped') {
    return { ageYears: ageYears + elapsedYears, overhaul, completed: false }
  }

  if ((mode !== 'support' && mode !== 'supply') || typeof overhaul !== 'boolean' || !(support >= 0 && support <= 1)) {
    return null
  }

  const age = Math.max(0, ageYears + elapsedYears * (1 - support * (overhaul ? OVERHAUL_CLOCK_PROGRESS : 1)))
  const completed = overhaul && age === 0

  return { ageYears: age, overhaul: overhaul && !completed, completed }
}

// A ship's maintenance clock after `elapsedYears`, as `clockStep` gives it, in a provenance result: the clock rule for ordinary upkeep at none or full support, a set-to-now clock and a shipyard task, the recovery rule for an overhaul and a share between 0 and 1. Where the step gives no figure the result is unavailable and names why (a ship carried in a military hangar, a clock whose way is not known, an input out of range).
export const maintenanceClock = ({ mode, overhaul, ageYears, elapsedYears, support }) => {
  const stepped = mode === 'support' || mode === 'supply'
  const flag = overhaul === true || overhaul === 1 ? true : overhaul === false || overhaul === 0 ? false : null
  const { present, missing } = gather([
    ['clock mode', CLOCK_MODES.includes(mode), 'how the ship\'s maintenance clock runs'],
    ['maintenance age', nonNegative(ageYears), 'a maintenance age of zero or more years'],
    ['elapsed years', nonNegative(elapsedYears), 'elapsed years of zero or more'],
    ['maintenance state', !stepped || flag !== null, 'whether the ship is under overhaul'],
    ['support', !stepped || (given(support) && Number(support) >= 0 && Number(support) <= 1), 'a support share from 0 to 1'],
  ])
  const rule = stepped ? clockRuleOf(flag, Number(support)) : 'design.maintenanceClock'
  const value = missing.length ? null : clockStep({ mode, overhaul: flag === null ? false : flag, ageYears: Number(ageYears), elapsedYears: Number(elapsedYears), support: Number(support) })

  if (value === null) {
    if (mode === 'advanced') {
      missing.push('a ship outside a military hangar: the clock of a carried ship is not worked out here')
    } else if (mode === 'unknown') {
      missing.push('how the ship\'s maintenance clock runs, which the save does not settle')
    }

    return unavailable({ rule, present, missing, units: 'years' })
  }

  return ofRule({ rule, value, inputs: { present }, units: 'years' })
}

// ---------- missile designs ----------

// A missile is built from its engine, the sizes the designer allots to fuel, warhead, sensors and decoys, the options switched on, a second stage and a size limit. Its size is in MSP and an engine's size scales by hull spaces, 20 MSP to the HS. Every function below is one formula as plain numbers: a figure that needs an input the caller does not have is null, never 0. `evaluateMissile` gives the provenance results. docs/DATABASE.md § Design rules states each rule in prose.
export const MSP_PER_HS = 20
export const FUEL_LITRES_PER_MSP = 2500
export const MAX_MISSILE_SPEED = 270000
export const MIN_MISSILE_SIZE = 1
export const MIN_SHIP_DECOY_SIZE = 5
export const MIN_SENSOR_MSP = 0.25
export const SENSOR_STRENGTH_FACTOR = 0.05
export const REACTOR_OUTPUT_DIVISOR = 5
export const REACTOR_BP_PER_OUTPUT = 3
export const WARHEAD_BP_DIVISOR = 4
export const ECCM_MSP = 0.25
export const TERMINAL_GUIDANCE_MSP = 0.25
export const RETARGETING_MSP = 0.5
// A lurker missile (the game's `FCT_MissileType.Lurker`, set from the designer's Lurker Mode box) stays dormant where it is launched or deployed: it adds 0.5 to the size, 0.5 to the cost and 0.5 to the Boronide, once, whatever the stages.
export const LURKER_MSP = 0.5
export const LURKER_BP = 0.5
export const LASER_WARHEAD_MSP = 0.25
export const EXTRA_WARHEAD_MSP = 0.1
export const DECOY_MSP = 0.5
export const SHIP_DECOY_BP_PER_MSP = 4
export const SHIP_DECOY_STRENGTH_PER_MSP = 200
export const ECCM_BP_DIVISOR = 20
export const THRUST_BOOST_SLOPE = 4
export const SENSOR_PI = 3.1416
// The highest retargeting level whose size and cost a saved design shows; a higher one is not validated.
export const VALIDATED_RETARGETING = 1

// The highest value of each quantity the cost and mineral formulas read, among the saved designs whose cost and minerals the accounting reproduces (the fixtures of scripts/lib/missile-fixtures.json: scripts/check-design-rules.js derives these from them and fails when they differ). The formulas take products of a size and a tech (a strength, a damage), so the products are bounded as well as the sizes, and no tech level is bounded alone. A candidate with a quantity above its value is beyond what the cost and minerals are checked for, so they are estimated there (design.missileAccountingExtended).
export const MISSILE_COST_DOMAIN = Object.freeze({ warheadMsp: 23, warheadDamage: 46, shipDecoyMsp: 39, warheads: 4, activeMsp: 0.675, thermalMsp: 0.25, emMsp: 0.25, geoMsp: 0.343, activeStrength: 0.65, thermalStrength: 0.18, emStrength: 0.08, geoStrength: 0.02, reactorOutput: 0.13, laserEfficiency: 60, eccm: 15, terminal: 1.9, decoys: 3, engineBp: 22.5, enginePower: 45, stages: 9 })

// The minerals a saved missile design stores, and the two the game also charges for which it has no column: a laser warhead's Corundium and a ground pod's Vendarite.
export const MISSILE_STORED_MINERALS = Object.freeze(['Corbomite', 'Tritanium', 'Boronide', 'Uridium', 'Gallicite'])
export const MISSILE_UNSTORED_MINERALS = Object.freeze(['Corundium', 'Vendarite'])
export const MISSILE_MINERALS = Object.freeze([...MISSILE_STORED_MINERALS, ...MISSILE_UNSTORED_MINERALS])

// The options of a missile, in the order the game adds their sizes: each has an MSP, a BP and a mineral amount.
export const MISSILE_OPTIONS = Object.freeze({ engine: 'Engine', fuel: 'Fuel', warhead: 'Warhead', reactor: 'Sensor reactor', active: 'Active sensor', thermal: 'Thermal sensor', em: 'EM sensor', geo: 'Geo sensor', decoys: 'ECM decoys', extraWarheads: 'Extra warheads', secondStage: 'Second stage', eccm: 'ECCM', terminal: 'Terminal guidance', retarget: 'Retargeting', lurker: 'Lurker', laser: 'Laser warhead' })
export const CONTRIBUTIONS = Object.freeze(Object.keys(MISSILE_OPTIONS))

// Whether two figures reproduce one another: 1e-9 of the larger, and never closer than 1e-12 absolute, so two zeros agree.
export const REPRODUCTION_TOLERANCE = 1e-9

export const agrees = (stored, computed) => Math.abs(stored - computed) <= Math.max(1e-12, REPRODUCTION_TOLERANCE * Math.max(Math.abs(stored), Math.abs(computed)))

const isKnown = (value) => value !== null && value !== undefined && !Number.isNaN(value)

const allKnown = (...values) => values.every(isKnown)

const zeroMinerals = () => Object.fromEntries(MISSILE_MINERALS.map((name) => [name, 0]))

const mineralsOf = (amounts) => ({ ...zeroMinerals(), ...amounts })

// An engine's power and fuel use as the game designs a missile engine from its engine tech (EP per HS at thrust 1), fuel tech (litres per EP-hour at thrust 1 and 10 HS), thrust modifier and size in MSP. Above the race's greatest thrust modifier the fuel use is boosted by the excess over it, four times over; the power and the cost are not. Returns { power, fuelEfficiency, cost }.
export const missileEngineDesign = ({ sizeMsp, thrust, engineTech, fuelTech, maxThrust }) => {
  const sizeHS = sizeMsp / MSP_PER_HS
  const boost = thrust > maxThrust ? (thrust - maxThrust) / maxThrust * THRUST_BOOST_SLOPE + 1 : 1
  const power = roundHalfEven(engineTech * sizeHS * thrust, 2)

  return { power, fuelEfficiency: fuelTech * thrust ** THRUST_EXPONENT * boost * Math.sqrt(10 / sizeHS), cost: power / 2 * (thrust < 1 ? thrust : 1) }
}

// The thrust modifier an engine was designed at, from its stored power: the design rounds the power to 2 decimals, so this is exact to that rounding.
export const thrustOfMissileEngine = ({ power, sizeMsp, engineTech }) => power / (engineTech * (sizeMsp / MSP_PER_HS))

// A warhead's strength: its MSP times the warhead tech, cut by the radiation multiplier, to 3 decimals. A ship decoy has 200 a MSP and no tech.
export const missileWarheadStrength = ({ warheadMsp, warheadTech, radiationMultiplier = 1, shipDecoy = false }) => {
  if (!(warheadMsp > 0)) {
    return 0
  }

  if (shipDecoy) {
    return roundHalfEven(warheadMsp * SHIP_DECOY_STRENGTH_PER_MSP / radiationMultiplier, 3)
  }

  return isKnown(warheadTech) ? roundHalfEven(warheadMsp * warheadTech / radiationMultiplier, 3) : null
}

// The damage the warhead does before the radiation split, unrounded: what the Tritanium of the warhead is a quarter of.
export const missileWarheadDamage = ({ warheadMsp, warheadTech, shipDecoy = false }) => {
  if (!(warheadMsp > 0)) {
    return 0
  }

  if (shipDecoy) {
    return warheadMsp * SHIP_DECOY_STRENGTH_PER_MSP
  }

  return isKnown(warheadTech) ? warheadMsp * warheadTech : null
}

// A sensor's strength: its MSP times the sensor tech times 0.05, to 2 decimals; a sensor under a quarter of an MSP has none.
export const missileSensorStrength = ({ sensorMsp, sensorTech }) => {
  if (!(sensorMsp >= MIN_SENSOR_MSP)) {
    return 0
  }

  return isKnown(sensorTech) ? roundHalfEven(sensorMsp * sensorTech * SENSOR_STRENGTH_FACTOR, 2) : null
}

// The reactor that feeds the sensors: a fifth of the summed strength is the output the reactor must give, to 4 decimals, and its size is that over the power plant tech times 0.05, to 4 decimals. With no output the reactor is not needed, whatever the tech.
export const missileReactorOutput = (strengths) => (strengths.every(isKnown) ? roundHalfEven(strengths.reduce((total, value) => total + value, 0) / REACTOR_OUTPUT_DIVISOR, 4) : null)

export const missileReactorMsp = ({ output, reactorTech }) => {
  if (!isKnown(output)) {
    return null
  }

  if (output === 0) {
    return 0
  }

  return isKnown(reactorTech) && reactorTech > 0 ? roundHalfEven(output / (reactorTech * SENSOR_STRENGTH_FACTOR), 4) : null
}

// A laser warhead keeps the share of the strength its efficiency tech (a percentage) gives, to 3 decimals.
export const missileLaserStrength = ({ strength, efficiency }) => (allKnown(strength, efficiency) ? roundHalfEven(strength * (efficiency / 100), 3) : null)

// An active sensor's range in km: the square root of its strength times the EM sensitivity the design recorded times the resolution to the power 2/3, over pi as the game approximates it, in millions of km, rounded to a whole number.
export const missileSensorRange = ({ strength, emSensitivity, resolution }) => {
  if (!(resolution !== 0 && strength !== 0)) {
    return 0
  }

  return allKnown(strength, emSensitivity) ? roundHalfEven(Math.sqrt(strength * emSensitivity * resolution ** (2 / 3) / SENSOR_PI) * 1e6, 0) : null
}

const contribution = (msp, bp, minerals, unknown = null) => ({ msp, bp, minerals: minerals === null ? null : mineralsOf(minerals), unknown })

const sumOf = (contributions, field) => (contributions.some((entry) => !isKnown(entry[field])) ? null : contributions.reduce((total, entry) => total + entry[field], 0))

const sumMinerals = (contributions) => Object.fromEntries(MISSILE_MINERALS.map((name) => [name, contributions.some((entry) => entry.minerals === null || entry.minerals[name] === null) ? null : contributions.reduce((total, entry) => total + entry.minerals[name], 0)]))

// The size of a design from the sum of its contributions: no under 5 for a ship decoy and 1 otherwise, and no over the designer's size limit (0 for none).
const clampSize = (sum, { shipDecoy, sizeLimit }) => {
  let size = sum

  if (shipDecoy && size < MIN_SHIP_DECOY_SIZE) {
    size = MIN_SHIP_DECOY_SIZE
  } else if (size < MIN_MISSILE_SIZE) {
    size = MIN_MISSILE_SIZE
  }

  if (sizeLimit > 0 && size > sizeLimit) {
    size = sizeLimit
  }

  return size
}

const ENGINE_MISSING = 'the engine component the design names is not in the save'
const STAGE_MISSING = 'the second stage design is not in the save'

// A design built by the game's own order of work. `input`:
//   warheadMsp, warheads (the count, 1 or more; each warhead after the first adds 0.1 MSP to the size and to the Tritanium and cost), shipDecoy (whether the decoy tech was held and chosen), decoys (ECM decoys), fuelMsp, activeMsp, thermalMsp, emMsp, geoMsp, sizeLimit (0 for none: the designer's limit on the missile's size, which a save does not store);
//   engine ({ sizeMsp, cost, power, fuelEfficiency } of the engine component; { missing: true, storedMsp, reason } for an engine the design has but the figures of which are not known, `storedMsp` its size or null where that is not known; null for no engine) and engines (the count);
//   stage ({ size, cost, fuelRequired, totalFlightTime, minerals } of the second-stage design, { missing: true, reason } for one not known, or null) and stages (its count);
//   options { eccm, terminal, retarget, lurker, laser } as the values the design stored (`eccm` the ECCM level, `terminal` the guidance multiplier, `retarget` the retargeting level, `lurker` whether the lurker is fitted, `laser` whether a laser warhead is fitted);
//   tech { warhead, laserEfficiency, reactor, active, thermal, em, geo } the levels' figures, null where the level is not known;
//   unsupported { [option]: { reason, size } } the options whose accounting the rules do not cover: the option's cost and minerals are unknown, and its size too when `size` is true.
// Returns { contributions: { name: { msp, bp, minerals, unknown } }, figures }. A figure that depends on an unknown input is null and the contribution that lacks it says why; the size of a contribution can be known while its cost is not (a sensor's MSP is the designer's, its cost needs its tech).
export const missileAccounting = (input) => {
  const { warheadMsp, warheads, shipDecoy, decoys, fuelMsp, activeMsp, thermalMsp, emMsp, geoMsp, sizeLimit = 0, engine, engines, stage, stages, options, tech, unsupported = {} } = input
  const baseDamage = missileWarheadDamage({ warheadMsp, warheadTech: tech.warhead, shipDecoy })
  const strength = unsupported.warhead ? null : missileWarheadStrength({ warheadMsp, warheadTech: tech.warhead, shipDecoy })
  const strengths = [missileSensorStrength({ sensorMsp: activeMsp, sensorTech: tech.active }), missileSensorStrength({ sensorMsp: thermalMsp, sensorTech: tech.thermal }), missileSensorStrength({ sensorMsp: emMsp, sensorTech: tech.em }), missileSensorStrength({ sensorMsp: geoMsp, sensorTech: tech.geo })]
  const output = missileReactorOutput(strengths)
  const reactor = missileReactorMsp({ output, reactorTech: tech.reactor })
  const laserWarhead = options.laser ? missileLaserStrength({ strength, efficiency: tech.laserEfficiency }) : 0
  const extra = warheads > 1 ? EXTRA_WARHEAD_MSP * (warheads - 1) : 0
  const hasEngine = Boolean(engine) && engines > 0
  const contributions = {}

  if (!hasEngine) {
    contributions.engine = contribution(0, 0, {})
  } else if (engine.missing) {
    contributions.engine = contribution(engine.storedMsp, null, { Boronide: null, Gallicite: null }, engine.reason || ENGINE_MISSING)
  } else {
    const engineBp = roundHalfEven(engine.cost * engines, 4)

    contributions.engine = contribution(roundHalfEven(engine.sizeMsp * engines, 4), engineBp, { Boronide: engineBp / 2, Gallicite: engineBp / 2 })
  }

  contributions.fuel = contribution(fuelMsp, 0, {})

  if (shipDecoy) {
    contributions.warhead = contribution(warheadMsp, SHIP_DECOY_BP_PER_MSP * warheadMsp, { Corbomite: SHIP_DECOY_BP_PER_MSP * warheadMsp })
  } else if (warheadMsp > 0 && !isKnown(baseDamage)) {
    contributions.warhead = contribution(warheadMsp, null, null, 'the warhead tech level (type 12) is not known')
  } else {
    const warheadBp = isKnown(baseDamage) ? baseDamage / WARHEAD_BP_DIVISOR : 0

    contributions.warhead = contribution(warheadMsp, warheadBp, { Tritanium: warheadBp })
  }

  const reactorBp = isKnown(output) ? roundHalfEven(output * REACTOR_BP_PER_OUTPUT, 3) : null

  if (!isKnown(output)) {
    contributions.reactor = contribution(null, null, null, 'the strength of a sensor is not known: its tech level is not')
  } else if (!isKnown(reactor)) {
    contributions.reactor = contribution(null, reactorBp, { Boronide: reactorBp }, 'the power plant tech level (type 41) is not known')
  } else {
    contributions.reactor = contribution(reactor, reactorBp, { Boronide: reactorBp })
  }

  const sensorContribution = (name, msp, value) => {
    contributions[name] = isKnown(value) ? contribution(msp, value, { Uridium: value }) : contribution(msp, null, null, `the ${name} sensor tech level is not known`)
  }

  sensorContribution('active', activeMsp, strengths[0])
  sensorContribution('thermal', thermalMsp, strengths[1])
  sensorContribution('em', emMsp, strengths[2])
  sensorContribution('geo', geoMsp, strengths[3])
  contributions.decoys = contribution(decoys * DECOY_MSP, decoys > 0 ? decoys : 0, { Corbomite: decoys > 0 ? decoys : 0 })
  contributions.extraWarheads = contribution(extra, extra, { Tritanium: extra })

  if (stage && stages > 0 && stage.missing) {
    contributions.secondStage = contribution(null, null, null, stage.reason || STAGE_MISSING)
  } else if (stage && stages > 0) {
    contributions.secondStage = contribution(stage.size * stages, stage.cost * stages, Object.fromEntries(Object.entries(stage.minerals).map(([name, amount]) => [name, amount * stages])))
  } else {
    contributions.secondStage = contribution(0, 0, {})
  }

  contributions.eccm = contribution(options.eccm > 0 ? ECCM_MSP : 0, options.eccm / ECCM_BP_DIVISOR, { Corbomite: options.eccm / ECCM_BP_DIVISOR })
  contributions.terminal = options.terminal > 1 ? contribution(TERMINAL_GUIDANCE_MSP, options.terminal - 1, { Uridium: options.terminal - 1 }) : contribution(0, 0, {})
  contributions.retarget = contribution(options.retarget > 0 ? RETARGETING_MSP : 0, options.retarget === 1 ? 0.5 : 0, { Uridium: options.retarget === 1 ? 0.5 : 0 })
  contributions.lurker = options.lurker ? contribution(LURKER_MSP, LURKER_BP, { Boronide: LURKER_BP }) : contribution(0, 0, {})

  if (!options.laser) {
    contributions.laser = contribution(0, 0, {})
  } else if (!isKnown(tech.laserEfficiency)) {
    contributions.laser = contribution(null, null, null, 'the laser warhead efficiency tech level (type 274) is not known')
  } else {
    contributions.laser = contribution(LASER_WARHEAD_MSP, tech.laserEfficiency / 100, { Corundium: tech.laserEfficiency / 100 })
  }

  for (const [name, { reason, size }] of Object.entries(unsupported)) {
    contributions[name] = contribution(size ? null : contributions[name].msp, null, null, reason)
  }

  const list = CONTRIBUTIONS.map((name) => contributions[name])
  const sum = sumOf(list, 'msp')
  const cost = sumOf(list, 'bp')
  const size = isKnown(sum) ? clampSize(sum, { shipDecoy, sizeLimit }) : null
  const powerKnown = !hasEngine || !engine.missing
  const enginePower = !hasEngine ? 0 : powerKnown ? roundHalfEven(engine.power * engines, 4) : null
  const speed = size === null || enginePower === null ? null : Math.min(MAX_MISSILE_SPEED, roundHalfEven(enginePower / (size / MSP_PER_HS) * 1000, 1))
  const ownFuel = floorExact(FUEL_LITRES_PER_MSP * fuelMsp)
  const fuelRequired = stage && stages > 0 && stage.missing ? null : ownFuel + (stage && stages > 0 ? stage.fuelRequired * stages : 0)
  const endurance = enginePower === null ? null : enginePower > 0 ? roundHalfEven(ownFuel / (enginePower * engine.fuelEfficiency) * 3600, 1) : 1
  const maxRange = speed === null || endurance === null ? null : speed * endurance
  const stageFlight = stage && stages > 0 ? (stage.missing ? null : stage.totalFlightTime) : 0

  return {
    contributions,
    figures: {
      baseWarheadDamage: baseDamage,
      warheadStrength: strength,
      laserWarhead,
      strengths: { active: strengths[0], thermal: strengths[1], em: strengths[2], geo: strengths[3] },
      reactorOutput: output,
      sizeSum: sum,
      size,
      cost,
      minerals: sumMinerals(list),
      enginePower,
      fuelRequired,
      speed,
      endurance,
      maxRange,
      totalFlightTime: endurance === null || stageFlight === null ? null : endurance + stageFlight,
    },
  }
}

// ---------- the missile candidate evaluator ----------

// The rules a missile evaluation reports under, so a check or a screen names them in one place.
export const MISSILE_RULES = Object.freeze({ engine: 'design.missileEngineDesign', accounting: 'design.missileAccounting', extended: 'design.missileAccountingExtended', feasibility: 'design.missileFeasibility', efficacy: 'design.missileEfficacy' })

// What a candidate's accounting does not cover. The reasons are shown as they are.
const GROUND_POD_REASON = 'a ground pod\'s size, cost and Vendarite are not covered by the missile accounting rules'
const ENHANCED_RADIATION_REASON = 'the cost of a warhead with an enhanced radiation share is not covered by the missile accounting rules'
const RETARGETING_REASON = `a retargeting level above ${VALIDATED_RETARGETING} has no saved design to check its size and cost against`
const MULTIPLE_WARHEADS_ASSUMPTION = 'Each warhead after the first adds 0.1 MSP, which the size floor or limit of some saved designs hides'
const STAGED_FLIGHT_ASSUMPTION = 'The flight time and the endurance of a design with second stages reproduce for every saved design checked but one (0.08% under, the cause not identified), so they are not confirmed'

// The quantities the cost and mineral formulas read, each { id, label, read(input, raw) }: the value in a candidate, null where the candidate does not give it (an unknown tech) or the quantity does not apply. The ids are those of MISSILE_COST_DOMAIN.
const COST_QUANTITIES = Object.freeze([
  { id: 'warheadMsp', label: 'warhead size', read: (input) => (input.shipDecoy ? 0 : input.warheadMsp) },
  { id: 'warheadDamage', label: 'warhead damage', read: (input, raw) => (input.shipDecoy ? 0 : raw.baseWarheadDamage) },
  { id: 'shipDecoyMsp', label: 'ship decoy size', read: (input) => (input.shipDecoy ? input.warheadMsp : 0) },
  { id: 'warheads', label: 'warhead count', read: (input) => input.warheads },
  { id: 'activeMsp', label: 'active sensor size', read: (input) => input.activeMsp },
  { id: 'thermalMsp', label: 'thermal sensor size', read: (input) => input.thermalMsp },
  { id: 'emMsp', label: 'EM sensor size', read: (input) => input.emMsp },
  { id: 'geoMsp', label: 'geo sensor size', read: (input) => input.geoMsp },
  { id: 'activeStrength', label: 'active sensor strength', read: (_input, raw) => raw.strengths.active },
  { id: 'thermalStrength', label: 'thermal sensor strength', read: (_input, raw) => raw.strengths.thermal },
  { id: 'emStrength', label: 'EM sensor strength', read: (_input, raw) => raw.strengths.em },
  { id: 'geoStrength', label: 'geo sensor strength', read: (_input, raw) => raw.strengths.geo },
  { id: 'reactorOutput', label: 'sensor reactor output', read: (_input, raw) => raw.reactorOutput },
  { id: 'laserEfficiency', label: 'laser efficiency', read: (input) => (input.options.laser ? input.tech.laserEfficiency : 0) },
  { id: 'eccm', label: 'ECCM level', read: (input) => input.options.eccm },
  { id: 'terminal', label: 'terminal guidance multiplier', read: (input) => input.options.terminal },
  { id: 'decoys', label: 'ECM decoy count', read: (input) => input.decoys },
  { id: 'engineBp', label: 'engine cost', read: (input) => (input.engine && input.engines > 0 ? (input.engine.missing ? null : input.engine.cost * input.engines) : 0) },
  { id: 'enginePower', label: 'engine power', read: (_input, raw) => raw.enginePower },
  { id: 'stages', label: 'second stage count', read: (input) => input.stages },
])

const CANDIDATE_FIELDS = Object.freeze(['engine', 'engines', 'fuelMsp', 'warheadMsp', 'warheads', 'shipDecoy', 'decoys', 'activeMsp', 'thermalMsp', 'emMsp', 'geoMsp', 'sizeLimit', 'stage', 'stages', 'options', 'tech', 'sensor', 'groundPod', 'enhancedRadiation'])
const OPTION_FIELDS = Object.freeze(['eccm', 'terminal', 'retarget', 'lurker', 'laser'])
const TECH_FIELDS = Object.freeze(['warhead', 'laserEfficiency', 'reactor', 'active', 'thermal', 'em', 'geo'])
const BUDGET_FIELDS = Object.freeze(['maxMsp', 'maxBp', 'minerals'])

const refuse = (message) => {
  throw new Error(`Missile evaluation: ${message}`)
}

const amountOf = (value, name) => {
  if (typeof value !== 'number' || !Number.isFinite(value) || value < 0) {
    refuse(`${name} must be a number of 0 or more, not ${String(value)}`)
  }

  return value
}

const countOf = (value, name) => {
  if (!Number.isInteger(amountOf(value, name))) {
    refuse(`${name} must be a whole number, not ${String(value)}`)
  }

  return value
}

const optional = (value, fallback) => (value === undefined ? fallback : value)

const techOf = (value, name) => (value === null || value === undefined ? null : amountOf(value, name))

const unknownKeys = (object, allowed, name) => {
  const extra = Object.keys(object).filter((key) => !allowed.includes(key))

  if (extra.length) {
    refuse(`${name} has no field ${extra.join(', ')}`)
  }
}

const objectOf = (value, name) => {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) {
    refuse(`${name} must be an object`)
  }

  return value
}

// The engine of a candidate: null for none; { sizeMsp, cost, power, fuelEfficiency } for a stored engine component; { sizeMsp, thrust, engineTech, fuelTech, maxThrust } for one designed by the rule (a missing tech leaves the engine unknown, with the size it takes); { missing: true, storedMsp, reason } for an engine whose figures are not known.
const normaliseMissileEngine = (engine, engines) => {
  if (engine === null || engine === undefined) {
    return null
  }

  objectOf(engine, 'engine')

  if (engine.missing) {
    unknownKeys(engine, ['missing', 'storedMsp', 'reason'], 'engine')

    return { missing: true, storedMsp: techOf(engine.storedMsp, 'engine.storedMsp'), reason: engine.reason || ENGINE_MISSING }
  }

  const sizeMsp = amountOf(engine.sizeMsp, 'engine.sizeMsp')

  if (engine.thrust !== undefined) {
    unknownKeys(engine, ['sizeMsp', 'thrust', 'engineTech', 'fuelTech', 'maxThrust'], 'engine')
    const ENGINE_TECH_WORDS = { engineTech: 'engine technology', fuelTech: 'fuel consumption technology', maxThrust: 'greatest thrust technology' }

    const thrust = amountOf(engine.thrust, 'engine.thrust')
    const techs = { engineTech: techOf(engine.engineTech, 'engine.engineTech'), fuelTech: techOf(engine.fuelTech, 'engine.fuelTech'), maxThrust: techOf(engine.maxThrust, 'engine.maxThrust') }

    if (!(sizeMsp > 0 && thrust > 0) || Object.values(techs).includes(0)) {
      refuse('a designed engine needs a size, a thrust and techs above 0')
    }

    const lacking = Object.keys(techs).filter((name) => techs[name] === null)

    if (lacking.length) {
      return { missing: true, storedMsp: roundHalfEven(sizeMsp * engines, 4), reason: `the ${lacking.map((name) => ENGINE_TECH_WORDS[name]).join(', ')} of the engine design are not known` }
    }

    const { cost, power, fuelEfficiency } = missileEngineDesign({ sizeMsp, thrust, ...techs })

    return { sizeMsp, cost, power, fuelEfficiency }
  }

  unknownKeys(engine, ['sizeMsp', 'cost', 'power', 'fuelEfficiency'], 'engine')

  return { sizeMsp, cost: amountOf(engine.cost, 'engine.cost'), power: amountOf(engine.power, 'engine.power'), fuelEfficiency: amountOf(engine.fuelEfficiency, 'engine.fuelEfficiency') }
}

// The second stage: null for none, { size, cost, fuelRequired, totalFlightTime, minerals } of the stage design with every mineral of MISSILE_MINERALS given (an omitted one is a fault, never 0), or { missing: true, reason } for a stage whose design is not known.
const normaliseMissileStage = (stage) => {
  if (stage === null || stage === undefined) {
    return null
  }

  objectOf(stage, 'stage')

  if (stage.missing) {
    unknownKeys(stage, ['missing', 'reason'], 'stage')

    return { missing: true, reason: stage.reason || STAGE_MISSING }
  }

  unknownKeys(stage, ['size', 'cost', 'fuelRequired', 'totalFlightTime', 'minerals'], 'stage')
  objectOf(stage.minerals, 'stage.minerals')
  unknownKeys(stage.minerals, MISSILE_MINERALS, 'stage.minerals')

  return { size: amountOf(stage.size, 'stage.size'), cost: amountOf(stage.cost, 'stage.cost'), fuelRequired: amountOf(stage.fuelRequired, 'stage.fuelRequired'), totalFlightTime: amountOf(stage.totalFlightTime, 'stage.totalFlightTime'), minerals: Object.fromEntries(MISSILE_MINERALS.map((name) => [name, amountOf(stage.minerals[name], `stage.minerals.${name}`)])) }
}

// A candidate in the form the accounting reads, every field checked: a number is finite and 0 or more, a count a whole number, a tech a number or null (not known), a part counted at 1 or more has its record (a count of 0 is no part). A fault in the candidate is the caller's, so it throws; an unknown tech is no fault and stays null.
export const normaliseMissileCandidate = (candidate) => {
  objectOf(candidate, 'candidate')
  unknownKeys(candidate, CANDIDATE_FIELDS, 'candidate')

  const options = objectOf(optional(candidate.options, {}), 'options')
  const tech = objectOf(optional(candidate.tech, {}), 'tech')
  const sensor = objectOf(optional(candidate.sensor, {}), 'sensor')

  unknownKeys(options, OPTION_FIELDS, 'options')
  unknownKeys(tech, TECH_FIELDS, 'tech')
  unknownKeys(sensor, ['resolution', 'emSensitivity'], 'sensor')

  const hasEngine = candidate.engine !== null && candidate.engine !== undefined
  const hasStage = candidate.stage !== null && candidate.stage !== undefined
  const engines = countOf(optional(candidate.engines, hasEngine ? 1 : 0), 'engines')
  const stages = countOf(optional(candidate.stages, hasStage ? 1 : 0), 'stages')

  if (engines > 0 && !hasEngine) {
    refuse(`engines is ${engines} but the candidate has no engine: a counted engine needs its record, or { missing: true } where its figures are not known`)
  }

  if (stages > 0 && !hasStage) {
    refuse(`stages is ${stages} but the candidate has no stage: a counted stage needs its record, or { missing: true } where its design is not known`)
  }

  return {
    engine: normaliseMissileEngine(candidate.engine, engines),
    engines,
    fuelMsp: amountOf(optional(candidate.fuelMsp, 0), 'fuelMsp'),
    warheadMsp: amountOf(optional(candidate.warheadMsp, 0), 'warheadMsp'),
    warheads: countOf(optional(candidate.warheads, 1), 'warheads'),
    shipDecoy: Boolean(candidate.shipDecoy),
    decoys: countOf(optional(candidate.decoys, 0), 'decoys'),
    activeMsp: amountOf(optional(candidate.activeMsp, 0), 'activeMsp'),
    thermalMsp: amountOf(optional(candidate.thermalMsp, 0), 'thermalMsp'),
    emMsp: amountOf(optional(candidate.emMsp, 0), 'emMsp'),
    geoMsp: amountOf(optional(candidate.geoMsp, 0), 'geoMsp'),
    sizeLimit: amountOf(optional(candidate.sizeLimit, 0), 'sizeLimit'),
    stage: normaliseMissileStage(candidate.stage),
    stages,
    options: { eccm: amountOf(optional(options.eccm, 0), 'options.eccm'), terminal: amountOf(optional(options.terminal, 1), 'options.terminal'), retarget: countOf(optional(options.retarget, 0), 'options.retarget'), lurker: Boolean(options.lurker), laser: Boolean(options.laser) },
    tech: Object.fromEntries(TECH_FIELDS.map((name) => [name, techOf(tech[name], `tech.${name}`)])),
    sensor: { resolution: techOf(sensor.resolution, 'sensor.resolution'), emSensitivity: techOf(sensor.emSensitivity, 'sensor.emSensitivity') },
    groundPod: Boolean(candidate.groundPod),
    enhancedRadiation: Boolean(candidate.enhancedRadiation),
  }
}

// A budget: { maxMsp, maxBp, minerals: { Name: limit } }, every limit optional (null for none). A limit that is not a number of 0 or more, a field or a mineral that does not exist throws.
export const normaliseMissileBudget = (budget = {}) => {
  objectOf(budget, 'budget')
  unknownKeys(budget, BUDGET_FIELDS, 'budget')

  const minerals = objectOf(optional(budget.minerals, {}), 'budget.minerals')

  unknownKeys(minerals, MISSILE_MINERALS, 'budget.minerals')

  return { maxMsp: techOf(budget.maxMsp, 'budget.maxMsp'), maxBp: techOf(budget.maxBp, 'budget.maxBp'), minerals: Object.fromEntries(Object.entries(minerals).map(([name, limit]) => [name, amountOf(limit, `budget.minerals.${name}`)])) }
}

// The options the accounting rules do not cover, as { [option]: { reason, size } }: `size` is true where the option's size is not covered either.
const unsupportedMissileOptions = (input) => {
  const found = {}

  if (input.groundPod) {
    for (const id of CONTRIBUTIONS) {
      found[id] = { reason: GROUND_POD_REASON, size: true }
    }
  }

  if (input.enhancedRadiation && !found.warhead) {
    found.warhead = { reason: ENHANCED_RADIATION_REASON, size: false }
  }

  if (input.options.retarget > VALIDATED_RETARGETING && !found.retarget) {
    found.retarget = { reason: RETARGETING_REASON, size: true }
  }

  return found
}

// A figure of the accounting: unavailable (never 0) where it is not known, confirmed in the domain the rules are checked in, and estimated by design.missileAccountingExtended where `outside` lists why the figure is beyond it.
const missileFigure = (value, units, missing, outside = []) => (isKnown(value) ? ofRule({ rule: outside.length ? MISSILE_RULES.extended : MISSILE_RULES.accounting, value, inputs: { present: ['candidate'] }, units, assumptions: outside }) : unavailable({ rule: MISSILE_RULES.accounting, missing, units }))

const costQuantitiesOf = (input, raw) => Object.fromEntries(COST_QUANTITIES.map(({ id, read }) => [id, read(input, raw)]))

// The quantities of a candidate that the cost and mineral formulas read (the ids of MISSILE_COST_DOMAIN), null where a figure behind one is not known: what scripts/check-design-rules.js takes the highest of, among the saved designs whose cost reproduces, to check the domain.
export const missileCostQuantities = (candidate) => {
  const input = normaliseMissileCandidate(candidate)

  return costQuantitiesOf(input, missileAccounting(input).figures)
}

// Why the cost and minerals of a candidate are beyond what the rules are checked for: each quantity the formulas read that is above the highest of a saved design whose cost reproduces.
const missileCostOutside = (input, raw) => {
  const found = costQuantitiesOf(input, raw)

  return COST_QUANTITIES.filter(({ id }) => isKnown(found[id]) && found[id] > MISSILE_COST_DOMAIN[id] && !agrees(found[id], MISSILE_COST_DOMAIN[id])).map(({ id, label }) => `The ${label} ${found[id]} is above ${MISSILE_COST_DOMAIN[id]}, the highest of a saved design whose cost and minerals reproduce`)
}

const missileOption = (id, entry, rejection, input, outside) => {
  const minerals = entry.minerals !== null && MISSILE_MINERALS.every((name) => isKnown(entry.minerals[name])) ? entry.minerals : null
  const complete = isKnown(entry.msp) && isKnown(entry.bp) && minerals !== null
  const status = rejection ? 'unsupported' : complete ? 'known' : 'unknown'
  const reasons = status === 'known' ? [] : [entry.unknown || 'the accounting of the option is not known']
  const assumptions = id === 'extraWarheads' && input.warheads > 1 ? [MULTIPLE_WARHEADS_ASSUMPTION] : []
  const result = (value, units, beyond = []) => (isKnown(value) ? ofRule({ rule: beyond.length ? MISSILE_RULES.extended : MISSILE_RULES.accounting, value, inputs: { present: [id] }, units, assumptions: [...assumptions, ...beyond] }) : unavailable({ rule: MISSILE_RULES.accounting, missing: reasons, present: [], units, assumptions }))

  return { id, label: MISSILE_OPTIONS[id], status, reasons, msp: result(entry.msp, 'MSP'), bp: result(entry.bp, 'BP', outside), minerals: result(minerals, 'minerals', outside) }
}

const readResult = (result) => (isAvailable(result) ? { value: result.value, reason: null, status: result.status, caveats: result.assumptions } : { value: null, reason: result.inputs.missing.join('; '), status: result.status, caveats: [] })

const readFigure = (name) => ({ figures }) => readResult(figures[name])

// A design alone supplies neither the defensive shots nor the decoys still in play.
const needsPass = (reason) => () => ({ value: null, reason })

const allMiss = ({ input, figures, hit }) => {
  const conventional = !input.shipDecoy && !input.options.laser && !input.groundPod && !input.enhancedRadiation
  const strike = conventionalWarheads({ target: 'ship', payload: conventional ? 'conventional' : 'unsupported', stages: input.stages, survivors: 1, warheads: input.warheads, strength: figures.warheadStrength.value, cappedPercent: hit.roll.value })

  return isAvailable(strike) ? { value: strike.value.allMissShare, status: strike.status } : readResult(strike)
}

// What a candidate's options are expected to do, each effect `{ id, option, label, units, rule, applies, read }`: `rule` the id of the rule that models it (null where no rule does), `applies` whether the candidate has the option, `read` the figure as { value, reason }. An effect counts toward a ranking only when its rule is confirmed against saved data; the hit effects rest on the missile-hit rules, which are not.
export const MISSILE_EFFECTS = Object.freeze([
  { id: 'warheadStrength', option: 'warhead', label: 'Warhead strength', units: 'damage', rule: MISSILE_RULES.accounting, applies: ({ input }) => input.warheadMsp > 0 && !input.shipDecoy, read: readFigure('warheadStrength') },
  { id: 'laserStrength', option: 'laser', label: 'Laser warhead strength', units: 'damage', rule: MISSILE_RULES.accounting, applies: ({ input }) => input.options.laser, read: readFigure('laserWarhead') },
  { id: 'speed', option: 'engine', label: 'Speed', units: 'km/s', rule: MISSILE_RULES.accounting, applies: ({ input }) => Boolean(input.engine) && input.engines > 0, read: readFigure('speed') },
  { id: 'endurance', option: 'fuel', label: 'Endurance', units: 'seconds', rule: MISSILE_RULES.accounting, applies: ({ input }) => Boolean(input.engine) && input.engines > 0, read: readFigure('endurance') },
  { id: 'maxRange', option: 'fuel', label: 'Maximum range', units: 'km', rule: MISSILE_RULES.accounting, applies: ({ input }) => Boolean(input.engine) && input.engines > 0, read: readFigure('maxRange') },
  { id: 'sensorRange', option: 'active', label: 'Active sensor range', units: 'km', rule: MISSILE_RULES.accounting, applies: ({ input }) => input.activeMsp > 0 && input.sensor.resolution !== null && input.sensor.emSensitivity !== null, read: readFigure('sensorRange') },
  { id: 'eccmHit', option: 'eccm', label: 'Hit chance multiplier against a jammer', units: 'multiplier', rule: HIT_RULES.jammer, applies: ({ input, scenario }) => input.options.eccm > 0 && scenario !== null, read: ({ hit }) => readResult(hit.effect) },
  { id: 'terminalHit', option: 'terminal', label: 'Hit chance with terminal guidance', units: '%', rule: HIT_RULES.raw, applies: ({ input, scenario }) => input.options.terminal > 1 && scenario !== null, read: ({ hit }) => readResult(hit.raw) },
  { id: 'warheadHits', option: 'extraWarheads', label: 'Expected warhead hits', units: 'hits', rule: HIT_RULES.hits, applies: ({ input, scenario }) => input.warheads > 1 && scenario !== null, read: ({ hit }) => readResult(hit.hitsCapped) },
  { id: 'allMiss', option: 'extraWarheads', label: 'Chance all warheads miss before diversion', units: 'fraction', rule: ADVANCED_RULES.multipleWarheads, applies: ({ input, scenario }) => input.warheads > 1 && scenario !== null, read: allMiss },
  { id: 'retargeting', option: 'retarget', label: 'Missiles retained after one pass', units: 'missiles', rule: ADVANCED_RULES.retargeting, applies: ({ input }) => input.options.retarget > 0, read: needsPass('Retention needs the hits before diversion or the number of interceptors expended. It gives no extra attack this increment.') },
  { id: 'lurker', option: 'lurker', label: 'Lurker', units: '', rule: null, applies: ({ input }) => input.options.lurker, read: () => ({ value: null, reason: null }) },
  { id: 'shipDecoy', option: 'warhead', label: 'Ship decoy diversion', units: 'fraction', rule: ADVANCED_RULES.shipDecoy, applies: ({ input }) => input.shipDecoy, read: needsPass('Diversion needs the decoys actually launched this pass, the ship tonnage and the striking ECCM.') },
  { id: 'ecmDecoys', option: 'decoys', label: 'Remaining on-board decoys', units: 'decoys', rule: ADVANCED_RULES.onboardDecoys, applies: ({ input }) => input.decoys > 0, read: needsPass('Decoy losses depend on the shots against this missile and which decoys they struck.') },
  { id: 'missileEcm', option: 'decoys', label: 'Missile selection after a defensive hit', units: 'fraction', rule: ADVANCED_RULES.missileEcm, applies: ({ input }) => input.decoys > 0, read: needsPass('Selection needs the remaining decoys, missile ECM and the defensive weapon and ECCM.') },
  { id: 'secondStageHit', option: 'secondStage', label: 'Hit of the second stage', units: '', rule: null, applies: ({ input }) => input.stages > 0, read: () => ({ value: null, reason: null }) },
])

const missileEffect = (definition, context) => {
  const rule = definition.rule ? getRule(definition.rule) : null
  const { value, reason: unavailableReason, status = null, caveats = [] } = definition.read(context)
  const weak = status === STATUS.ESTIMATED || status === STATUS.ASSUMED
  const verified = Boolean(rule) && rule.verification === STATUS.CONFIRMED && !weak
  const unverifiedReason = rule ? (rule.verification === STATUS.CONFIRMED ? `the figure is ${status} here, not confirmed against saved data: ${caveats.join('; ')}` : `the rule for this effect is ${rule.verification}, not confirmed against saved data`) : 'no rule models this effect'
  const counted = verified && value !== null

  return { id: definition.id, option: definition.option, label: definition.label, units: definition.units, rule: definition.rule, verification: rule ? rule.verification : null, verified, counted, value, reason: counted ? null : unavailableReason || unverifiedReason }
}

// The effects of the candidate's options. Only an effect whose rule is confirmed against saved data counts: `counted` lists those for a ranking to use, `excluded` the others with the reason, and no effect gives a score of its own. A hit effect is worked out only when a scenario `{ targetSpeed, jammer, modifier, version }` is given.
const missileEfficacy = ({ input, figures, scenario, effects }) => {
  const speed = isAvailable(figures.speed) ? figures.speed.value : null
  const missile = { key: 'candidate', name: 'Candidate', kind: 'candidate', speed, atg: input.options.terminal, eccm: input.options.eccm, warheads: input.warheads, shipDecoy: input.shipDecoy, obsolete: false, secondStageId: input.stages > 0 ? 1 : 0, secondStages: input.stages }
  const hit = scenario === null ? null : hitScenario({ missile, targetSpeed: scenario.targetSpeed, jammer: scenario.jammer, modifier: scenario.modifier })
  const context = { input, figures, scenario, hit }
  const listed = effects.filter((definition) => definition.applies(context)).map((definition) => missileEffect(definition, context))

  return { rule: MISSILE_RULES.efficacy, advancedModel: ADVANCED_MODEL, scenario, effects: listed, counted: listed.filter((effect) => effect.counted).map(({ id, value, units }) => ({ id, value, units })), excluded: listed.filter((effect) => !effect.counted).map(({ id, reason }) => ({ id, reason })) }
}

const over = (found, allowed) => found > allowed && !agrees(found, allowed)

const violationText = ({ limit, allowed, found }) => `${limit} is ${found}, over the ${allowed} allowed`

// The candidate against the budget, from figures that are all known: the size compared is the one the options ask for, or the least size the game gives, whichever is larger.
const missileViolations = (totals, limits) => {
  const checks = [['size', limits.maxMsp, Math.max(totals.size.value, totals.sizeSum.value)], ['cost', limits.maxBp, totals.cost.value], ...Object.entries(limits.minerals).map(([name, allowed]) => [name, allowed, totals.minerals[name].value])]

  return checks.filter(([, allowed, found]) => allowed !== null && over(found, allowed)).map(([limit, allowed, found]) => ({ limit, allowed, found }))
}

// The feasibility result: the verdict at the weakest status of the totals a limit was compared with, so a cost that is only estimated gives an estimated verdict.
const missileFeasibility = (totals, limits, violations) => {
  const compared = {}

  if (limits.maxMsp !== null) {
    compared.size = totals.size
    compared.sizeSum = totals.sizeSum
  }

  if (limits.maxBp !== null) {
    compared.cost = totals.cost
  }

  for (const name of Object.keys(limits.minerals)) {
    compared[name] = totals.minerals[name]
  }

  return combine({ rule: MISSILE_RULES.feasibility, parts: compared, compute: () => ({ feasible: violations.length === 0, violations, limits }), units: 'MSP, BP', inputs: { present: ['candidate', 'budget'] } })
}

// A candidate's missile as the game builds it, with the budget it has to fit and the scenario its hit effects are read in. Returns { candidate, budget, verdict, feasibility, unknown, unsupported, options, totals, figures, efficacy }.
//   options: one record per option, { id, label, status ('known', 'unknown' or 'unsupported'), reasons, msp, bp, minerals } with each figure a result of design.missileAccounting (unavailable, never 0, where it is not known; estimated, by design.missileAccountingExtended, where the tech figures it rests on are above those the rules are checked for).
//   totals: { sizeSum, size, cost, minerals: { name: result } }.
//   verdict: 'unsupported' when an option is outside the rules, 'unknown' when an option's accounting is not known (feasibility is then not claimed either way), else 'feasible' or 'infeasible' against the budget. `feasibility` is the result of design.missileFeasibility, at the weakest status of the totals it compared with a limit.
//   efficacy: the options' effects apart from the accounting, see missileEfficacy.
export const evaluateMissile = (candidate, { budget = {}, scenario = null, effects = MISSILE_EFFECTS } = {}) => {
  const input = normaliseMissileCandidate(candidate)
  const limits = normaliseMissileBudget(budget)
  const rejections = unsupportedMissileOptions(input)
  const { contributions, figures: raw } = missileAccounting({ ...input, unsupported: rejections })
  const outside = missileCostOutside(input, raw)
  const staged = input.stages > 0 ? [STAGED_FLIGHT_ASSUMPTION] : []
  const options = CONTRIBUTIONS.map((id) => missileOption(id, contributions[id], rejections[id], input, outside))
  const unsupported = options.filter((option) => option.status === 'unsupported').map(({ id, label, reasons }) => ({ option: id, label, reason: reasons.join('; ') }))
  const unknown = options.filter((option) => option.status === 'unknown').map(({ id, label, reasons }) => ({ option: id, label, reason: reasons.join('; ') }))
  const why = [...new Set([...unsupported, ...unknown].map(({ reason }) => reason))]
  const rangeInputs = input.sensor.resolution !== null && input.sensor.emSensitivity !== null
  const range = rangeInputs && input.activeMsp > 0 ? missileSensorRange({ strength: raw.strengths.active, emSensitivity: input.sensor.emSensitivity, resolution: input.sensor.resolution }) : null
  const rangeWhy = input.activeMsp > 0 ? (rangeInputs ? why : ['the resolution and the EM sensitivity of the active sensor are not given']) : ['the missile has no active sensor']
  const figures = { speed: missileFigure(raw.speed, 'km/s', why), endurance: missileFigure(raw.endurance, 'seconds', why, staged), maxRange: missileFigure(raw.maxRange, 'km', why, staged), fuelRequired: missileFigure(raw.fuelRequired, 'L', why), totalFlightTime: missileFigure(raw.totalFlightTime, 'seconds', why, staged), warheadStrength: missileFigure(raw.warheadStrength, 'damage', why), laserWarhead: missileFigure(raw.laserWarhead, 'damage', why), sensorStrengths: Object.fromEntries(Object.entries(raw.strengths).map(([name, value]) => [name, missileFigure(value, 'strength', why)])), sensorRange: missileFigure(range, 'km', rangeWhy) }
  const totals = { sizeSum: missileFigure(raw.sizeSum, 'MSP', why), size: missileFigure(raw.size, 'MSP', why), cost: missileFigure(raw.cost, 'BP', why, outside), minerals: Object.fromEntries(MISSILE_MINERALS.map((name) => [name, missileFigure(raw.minerals[name], 'minerals', why, outside)])) }
  const efficacy = missileEfficacy({ input, figures, scenario, effects })
  const base = { candidate: input, budget: limits, unknown, unsupported, options, totals, figures, efficacy }

  if (unsupported.length) {
    return { ...base, verdict: 'unsupported', feasibility: unavailable({ rule: MISSILE_RULES.feasibility, missing: why }) }
  }

  if (unknown.length) {
    return { ...base, verdict: 'unknown', feasibility: unavailable({ rule: MISSILE_RULES.feasibility, missing: why }) }
  }

  const violations = missileViolations(totals, limits)
  const feasible = violations.length === 0

  return { ...base, verdict: feasible ? 'feasible' : 'infeasible', feasibility: missileFeasibility(totals, limits, violations) }
}

// Sorts evaluations before any ranking: `admitted` holds only those whose verdict is 'feasible', `rejected` the others with the verdict and the reasons ({ evaluation, verdict, reasons }). An infeasible candidate is over its budget; an unknown or unsupported one is withheld, since nothing shows it fits.
export const admitMissiles = (evaluations) => {
  const admitted = []
  const rejected = []

  for (const evaluation of evaluations) {
    if (evaluation.verdict === 'feasible') {
      admitted.push(evaluation)
    } else {
      const reasons = evaluation.verdict === 'infeasible' ? evaluation.feasibility.value.violations.map(violationText) : [...evaluation.unsupported, ...evaluation.unknown].map(({ label, reason }) => `${label}: ${reason}`)

      rejected.push({ evaluation, verdict: evaluation.verdict, reasons })
    }
  }

  return { admitted, rejected }
}

// ---------- sensors and fire controls ----------

// A sensor or a fire control as the game designs it from the race's techs. Sizes are in HS, ranges in km, a signature and a resolution in HS (a target of that many HS, or 50 t for each). The design functions take the numbers a design uses and return plain figures, like `engineDesign`; the effective range, the inverse sizing and the fire control request give provenance results and are unavailable, never 0, when an input is not known. docs/DATABASE.md § Design rules states each rule in prose.
export const SENSOR_RANGE_UNIT_KM = 1000000
export const SENSOR_RESOLUTION_EXPONENT = 2 / 3
export const MISSILE_FIRE_CONTROL_RANGE_FACTOR = 2
export const SENSOR_JAMMER_BASE = 0.75
export const PASSIVE_RANGE_MULTIPLIER = 250000
export const MISSILE_SIGNATURE_MIN = 0.3
// The least size, in missile points (MSP), a missile shows a missile fire control: the fire control reads the missile's size itself, not a size over the MSP of a hull space.
export const MISSILE_FIRE_CONTROL_SIGNATURE_MIN = 0.33
// The least cross-section a class shows an active sensor, in HS: the same game constant as the missile signature floor.
export const CROSS_SECTION_MIN = MISSILE_SIGNATURE_MIN
// The EM signature of shields that are up, per point of shield strength.
export const SHIELD_EM_MULTIPLIER = 30
export const SENSOR_CREW_PER_HS = 2
export const FIRE_CONTROL_CREW_PER_HS = 4
export const BEAM_FIRE_CONTROL_MAX_RANGE_KM = 1400000
export const BEAM_FIRE_CONTROL_MIN_SIZE_HS = 0.01
export const BEAM_FIRE_CONTROL_KM_PER_COST_UNIT = 20000
export const BEAM_FIRE_CONTROL_TRACKING_COST_STEP = 1000
export const BEAM_FIRE_CONTROL_POINT_DEFENCE_TRACKING = 4
export const FIRE_CONTROL_SPECIAL = Object.freeze({ none: 0, pointDefence: 1, singleWeapon: 6 })
export const SENSOR_MODES = Object.freeze({ search: 'search', missileFireControl: 'missileFireControl' })

// The rules a sensor or fire control result is reported under.
export const SENSOR_RULES = Object.freeze({ active: 'design.activeSensorDesign', passive: 'design.passiveSensorDesign', beam: 'design.beamFireControlDesign', limits: 'design.beamFireControlLimits', detection: 'design.sensorDetection', sizing: 'design.sensorInverseSizing' })

// The values 1 to `last` in steps of `step`, each divided by `scale`, so a decimal step is exact (0.1 is 1 over 10, never a sum of floats).
const ladderOf = (first, last, step, scale) => Array.from({ length: Math.floor((last - first) / step) + 1 }, (_, index) => (first + index * step) / scale)

// The sizes the design window offers for a sensor: 0.1 HS steps below 2 HS, quarter HS steps from 2 to under 5, whole HS from 5 to 50. Read from the window's lists; the sizes of the AI's own sensors in the saves (3.3, 5.625) are off it, so a stored size is not required to lie on it.
export const SENSOR_SIZES_HS = Object.freeze([...ladderOf(1, 19, 1, 10), ...ladderOf(200, 475, 25, 100), ...ladderOf(5, 50, 1, 1)])

// The resolutions the window offers, in HS: 1 to 20, 25 to 200 in fives, 220 to 500 in twenties.
export const SENSOR_RESOLUTIONS_HS = Object.freeze([...ladderOf(1, 20, 1, 1), ...ladderOf(25, 200, 5, 1), ...ladderOf(220, 500, 20, 1)])

// The range and tracking multipliers the window offers for a beam fire control: 0.1 to 3.99 in hundredths, and 4.
export const FIRE_CONTROL_MULTIPLIERS = Object.freeze([...ladderOf(10, 399, 1, 100), 4])

// The fraction of the maximum range a sensor keeps against a target whose signature is under its resolution: the square of the ratio of the two; a target at or above the resolution gives 1.
export const sensorResolutionFactor = ({ signature, resolution }) => (signature < resolution ? (signature / resolution) ** 2 : 1)

// The fraction of its range a sensor keeps under a target's sensor jammer: 0.75 to the power of the jammer less the sensor's ECCM, when the jammer is the stronger and 1 when it is not. The missile hit chance (missile-hit.js `jammerMultiplier`) is another rule: it takes 0.75 to the whole jammer, not to the excess, and only when the jammer is the stronger.
export const sensorJammerFactor = ({ jammer, eccm }) => (jammer > eccm ? SENSOR_JAMMER_BASE ** (jammer - eccm) : 1)

// The signature, in HS, an active sensor sees a missile by: its size in MSP over the MSP of a hull space, never below 0.3.
export const missileSignature = ({ sizeMsp }) => Math.max(sizeMsp / MSP_PER_HS, MISSILE_SIGNATURE_MIN)

// The size a missile fire control sees a missile target by, set against the fire control's resolution: the missile's size in MSP, never below 0.33. It is not the search signature, and no jammer term applies to it (docs/plans/planners/mechanics-sensors.md).
export const missileFireControlSignature = ({ sizeMsp }) => Math.max(sizeMsp, MISSILE_FIRE_CONTROL_SIGNATURE_MIN)

// An active sensor, or a missile fire control (`mode` 'missileFireControl'), as the game designs it from the active sensor strength tech (`strengthTech` per HS), the EM sensitivity tech, the resolution, and the hardening and ECCM techs (`hardeningRating` the CTD, `eccmRating`, `eccmCost` the cost factor). Returns { strength, rangeKm, searchRangeKm, cost, uridium, corbomite, crew, htk, eccm, ctd, sizeHS, tons }: `searchRangeKm` is the range of the same sensor as a search sensor, `rangeKm` twice that for a fire control. The cost is the size times the strength tech to 1 decimal (the Uridium) times the ECCM factor; the Corbomite is the rest. Electronic hardening gives the CTD and the chance of destruction, never a cost premium.
export const activeSensorDesign = ({ sizeHS, resolution, strengthTech, emTech, hardeningRating, eccmRating, eccmCost, mode = SENSOR_MODES.search }) => {
  const strength = strengthTech * sizeHS
  const searchRangeKm = Math.sqrt(strength * emTech * resolution ** SENSOR_RESOLUTION_EXPONENT / SENSOR_PI) * SENSOR_RANGE_UNIT_KM
  const uridium = roundHalfEven(sizeHS * strengthTech, 1)
  const cost = uridium * eccmCost

  return {
    strength,
    rangeKm: mode === SENSOR_MODES.missileFireControl ? searchRangeKm * MISSILE_FIRE_CONTROL_RANGE_FACTOR : searchRangeKm,
    searchRangeKm,
    cost,
    uridium,
    corbomite: cost - uridium,
    crew: roundHalfEven(sizeHS * SENSOR_CREW_PER_HS),
    htk: sizeHS < 1 ? 0 : 1,
    eccm: Math.trunc(eccmRating),
    ctd: Math.trunc(hardeningRating),
    sizeHS,
    tons: sizeHS * TONS_PER_HS,
  }
}

// A thermal or EM sensor as the game designs it from the sensitivity tech and the hardening tech. Returns { sensitivity, cost, uridium, crew, htk, ctd, sizeHS, tons }: the sensitivity is the size times the tech, the cost is that rounded to 1 decimal, all of it Uridium; the hardening tech gives the CTD and does not change the cost.
export const passiveSensorDesign = ({ sizeHS, sensitivityTech, hardeningRating }) => {
  const sensitivity = sizeHS * sensitivityTech
  const cost = roundHalfEven(sensitivity, 1)

  return { sensitivity, cost, uridium: cost, crew: roundHalfEven(sizeHS * SENSOR_CREW_PER_HS), htk: sizeHS < 1 ? 0 : 1, ctd: Math.trunc(hardeningRating), sizeHS, tons: sizeHS * TONS_PER_HS }
}

// The tracking speed a beam fire control stores: the tracking multiplier times the speed rating, rounded to the nearest km/s (ties to even).
export const fireControlTracking = (trackingMultiplier, speedRating) => roundHalfEven(trackingMultiplier * speedRating)

// A beam fire control as the game designs it from the distance and speed rating techs, a range and a tracking multiplier, the single weapon tech's number (1, or under 1 for a single weapon control) and the hardening and ECCM techs. Returns { rangeKm, uncappedRangeKm, rangeCapped, trackingKmS, sizeHS, roundedSizeHS, sizeFloored, cost, uridium, corbomite, crew, htk, eccm, ctd, specialFunction }. The range is the multiplier times the distance rating, never above `maxRangeKm` (1,400,000 km unless a save is read that applies another limit); the tracking is the multiplier times the speed rating, rounded; the size is half the product of the multipliers times the weapon number, rounded to 2 decimals and never below 0.01 HS; the crew is four a HS of the rounded size, before the floor. The Uridium is the capped range over 20,000 times the tracking over 1,000 cut to a whole number (not rounded, not kept fractional) times the weapon number, to 1 decimal; the cost is that times the ECCM factor and the Corbomite the rest. Electronic hardening gives the CTD and never a cost premium.
export const beamFireControlDesign = ({ rangeMultiplier, trackingMultiplier, distanceRating, speedRating, weaponNumber, hardeningRating, eccmRating, eccmCost, maxRangeKm = BEAM_FIRE_CONTROL_MAX_RANGE_KM }) => {
  const uncappedRangeKm = rangeMultiplier * distanceRating
  const rangeKm = Math.min(maxRangeKm, uncappedRangeKm)
  const trackingKmS = fireControlTracking(trackingMultiplier, speedRating)
  const roundedSizeHS = roundHalfEven(rangeMultiplier * trackingMultiplier / 2 * weaponNumber, 2)
  const uridium = roundHalfEven(rangeKm / BEAM_FIRE_CONTROL_KM_PER_COST_UNIT * Math.floor(trackingKmS / BEAM_FIRE_CONTROL_TRACKING_COST_STEP) * weaponNumber, 1)
  const sizeHS = Math.max(BEAM_FIRE_CONTROL_MIN_SIZE_HS, roundedSizeHS)
  const cost = uridium * eccmCost

  return {
    rangeKm,
    uncappedRangeKm,
    rangeCapped: uncappedRangeKm > maxRangeKm,
    trackingKmS,
    sizeHS,
    roundedSizeHS,
    sizeFloored: roundedSizeHS < BEAM_FIRE_CONTROL_MIN_SIZE_HS,
    cost,
    uridium,
    corbomite: cost - uridium,
    crew: roundHalfEven(roundedSizeHS * FIRE_CONTROL_CREW_PER_HS),
    htk: sizeHS < 1 ? 0 : 1,
    eccm: Math.trunc(eccmRating),
    ctd: Math.trunc(hardeningRating),
    specialFunction: weaponNumber < 1 ? FIRE_CONTROL_SPECIAL.singleWeapon : trackingMultiplier === BEAM_FIRE_CONTROL_POINT_DEFENCE_TRACKING ? FIRE_CONTROL_SPECIAL.pointDefence : FIRE_CONTROL_SPECIAL.none,
  }
}

// The range a passive sensor detects a signature at: the square root of its sensitivity times the signature, times 250,000.
export const passiveDetectionRange = ({ sensitivity, signature }) => Math.sqrt(sensitivity * signature) * PASSIVE_RANGE_MULTIPLIER

const SENSOR_RANGE_TOLERANCE = 1e-9

// Whether a range reaches a wanted one, to the last binary digits of the float.
export const reaches = (rangeKm, wantedKm) => rangeKm >= wantedKm * (1 - SENSOR_RANGE_TOLERANCE)

const numberOrNull = (value) => (typeof value === 'number' && Number.isFinite(value) ? value : null)

// The inputs among `named` ({ label: [value, test, reason] }) that are missing, as their reasons, and those present as their labels.
const sensorInputs = (checks) => gather(checks.map(([name, value, test, reason]) => [name, numberOrNull(value) !== null && test(value), reason]))

const POSITIVE = (value) => value > 0
const NON_NEGATIVE = (value) => value >= 0

// The range an active sensor reaches against a target: its maximum range (`rangeKm`, a stored `MaxSensorRange` or `activeSensorDesign`'s) cut by the square of the signature over the resolution when the target is under it, and by 0.75 to the jammer less the ECCM when a jammer stronger than the ECCM is on the target. With no jammer entered the target has none; the ECCM is needed only against one. A signature that is 0 gives no range. Returns { value: km } with the two factors in `figures`.
export const sensorEffectiveRange = ({ rangeKm, signature, resolution, jammer = 0, eccm = null }) => {
  const rule = SENSOR_RULES.detection
  const { present, missing } = sensorInputs([
    ['maximum range', rangeKm, POSITIVE, 'the sensor\'s maximum range above zero'],
    ['target signature', signature, NON_NEGATIVE, 'the target\'s signature, 0 or more HS'],
    ['resolution', resolution, POSITIVE, 'the sensor\'s resolution above zero'],
    ['target jammer', jammer, NON_NEGATIVE, 'the target\'s sensor jammer strength, 0 or more'],
  ])

  if (!missing.length && jammer > 0 && !(numberOrNull(eccm) !== null && eccm >= 0)) {
    missing.push('the sensor\'s ECCM, 0 or more (it decides whether the jammer counts)')
  }

  if (missing.length) {
    return unavailable({ rule, present, missing })
  }

  const resolutionFactor = sensorResolutionFactor({ signature, resolution })
  const jammerFactor = jammer > 0 ? sensorJammerFactor({ jammer, eccm }) : 1

  return ofRule({ rule, value: rangeKm * resolutionFactor * jammerFactor, inputs: { present }, assumptions: [`a target sensor jammer of ${jammer}`] })
}

// The range a passive sensor detects a signature at, as a result of design.sensorDetection (km): the sensor's sensitivity (its design's value, which its component count does not add to) and the signature of the target, both needed. Unavailable, naming the missing one, when the sensitivity is not a finite number above zero or the signature is not a finite number of 0 or more; a signature of 0 gives a range of 0.
export const passiveRange = ({ sensitivity, signature }) => {
  const rule = SENSOR_RULES.detection
  const { present, missing } = sensorInputs([
    ['sensor sensitivity', sensitivity, POSITIVE, 'the sensor\'s sensitivity above zero'],
    ['target signature', signature, NON_NEGATIVE, 'the target\'s signature, 0 or more'],
  ])

  if (missing.length) {
    return unavailable({ rule, present, missing, units: 'km' })
  }

  return ofRule({ rule, value: passiveDetectionRange({ sensitivity, signature }), units: 'km', inputs: { present }, assumptions: ['the sensor\'s sensitivity is that of its design, whatever the number of sensors', 'a target sensor jammer and a cloak do not change a passive range'] })
}

// A class's cross-section as an active sensor sees it: the size times the sensor reduction of its cloak (1 without one), never under the floor of 0.3 HS.
export const classCrossSection = ({ sizeHS, sensorReduction = 1 }) => Math.max(sizeHS * sensorReduction, CROSS_SECTION_MIN)

// The sensor reduction a class takes from its cloaks (`cloaks` of { maxShipHS, rating }, in the order the class mounts them): the rating of the last cloak whose largest ship, in HS, is at least the class's size, and 1 without one.
export const cloakReduction = ({ sizeHS, cloaks }) => {
  let reduction = 1

  for (const { maxShipHS, rating } of cloaks) {
    if (maxShipHS >= sizeHS) {
      reduction = rating
    }
  }

  return reduction
}

// The EM signature a class's shields give while they are up: the shield strength times 30.
export const shieldEmission = ({ shieldStrength }) => shieldStrength * SHIELD_EM_MULTIPLIER

// The EM signature an active sensor that is switched on gives: its strength times its resolution, each cut to a whole number, never under 1. Each active sensor design is seen on its own, so the emissions of a ship's sensors are never summed.
export const activeSensorEmission = ({ strength, resolution }) => Math.max(1, Math.trunc(strength) * Math.trunc(resolution))

// The smallest entry of an ascending `ladder` that `meets`, found by bisection (what is met at a size is met at every larger one), with the entry below it. `index` is -1 when none meets.
const smallestMeeting = (ladder, meets) => {
  let low = 0
  let high = ladder.length

  while (low < high) {
    const middle = (low + high) >> 1

    if (meets(ladder[middle])) {
      high = middle
    } else {
      low = middle + 1
    }
  }

  return low === ladder.length ? { index: -1, value: null, below: ladder[ladder.length - 1] } : { index: low, value: ladder[low], below: low > 0 ? ladder[low - 1] : null }
}

// The effective range of an active sensor of a size, against a target: the design's range (the fire control's is twice the search sensor's), the resolution cut and the jammer cut.
const sizedEffectiveRange = ({ sizeHS, mode, signature, resolution, strengthTech, emTech, jammer, eccm }) => {
  const { rangeKm } = activeSensorDesign({ sizeHS, resolution, strengthTech, emTech, hardeningRating: 0, hardeningCost: 0, eccmRating: 0, eccmCost: 0, mode })

  return rangeKm * sensorResolutionFactor({ signature, resolution }) * (jammer > 0 ? sensorJammerFactor({ jammer, eccm }) : 1)
}

const SIZING_ASSUMPTIONS = ['the sizes are those the design window offers (0.1 HS steps below 2 HS, quarter HS steps to 5 HS, whole HS to 50 HS)']

// The smallest legal size of an active sensor (`mode` 'search') or missile fire control ('missileFireControl') whose range against a target of `signature` HS, at `resolution`, under a sensor `jammer` and the sensor's `eccm`, reaches `targetRangeKm`, from the active sensor strength tech and the EM sensitivity tech. The value is { status, sizeHS, exactSizeHS, rangeKm, smallerHS, smallerRangeKm, minimumHS, largestHS }: 'sized' (the size reaches the range and `smallerHS`, the next smaller legal size, falls short of it with `smallerRangeKm`), 'minimum-bound' (the smallest legal size, `minimumHS`, already reaches it: nothing smaller is offered, `smallerHS` null) or 'beyond-largest' (not even `largestHS` reaches it: `sizeHS` null). `exactSizeHS` is the size that reaches it exactly, not rounded to a legal size.
export const sensorSizeForRange = ({ mode = SENSOR_MODES.search, targetRangeKm, signature, resolution, strengthTech, emTech, jammer = 0, eccm = null }) => {
  const rule = SENSOR_RULES.sizing

  if (!Object.values(SENSOR_MODES).includes(mode)) {
    throw new Error(`Unknown sensor mode ${mode}; choose ${Object.values(SENSOR_MODES).join(' or ')}`)
  }

  const { present, missing } = sensorInputs([
    ['wanted range', targetRangeKm, POSITIVE, 'the range wanted, above zero'],
    ['target signature', signature, POSITIVE, 'the target\'s signature above zero (a target of no size is never seen)'],
    ['resolution', resolution, POSITIVE, 'the sensor\'s resolution above zero'],
    ['active sensor strength tech', strengthTech, POSITIVE, 'the active sensor strength tech above zero'],
    ['EM sensitivity tech', emTech, POSITIVE, 'the EM sensitivity tech above zero'],
    ['target jammer', jammer, NON_NEGATIVE, 'the target\'s sensor jammer strength, 0 or more'],
  ])

  if (!missing.length && jammer > 0 && !(numberOrNull(eccm) !== null && eccm >= 0)) {
    missing.push('the sensor\'s ECCM, 0 or more (it decides whether the jammer counts)')
  }

  if (missing.length) {
    return unavailable({ rule, present, missing })
  }

  const rangeOf = (sizeHS) => sizedEffectiveRange({ sizeHS, mode, signature, resolution, strengthTech, emTech, jammer, eccm })
  const factor = (mode === SENSOR_MODES.missileFireControl ? MISSILE_FIRE_CONTROL_RANGE_FACTOR : 1) * sensorResolutionFactor({ signature, resolution }) * (jammer > 0 ? sensorJammerFactor({ jammer, eccm }) : 1)
  const exactSizeHS = (targetRangeKm / factor / SENSOR_RANGE_UNIT_KM) ** 2 * SENSOR_PI / (strengthTech * emTech * resolution ** SENSOR_RESOLUTION_EXPONENT)
  const found = smallestMeeting(SENSOR_SIZES_HS, (sizeHS) => reaches(rangeOf(sizeHS), targetRangeKm))
  const minimumHS = SENSOR_SIZES_HS[0]
  const largestHS = SENSOR_SIZES_HS[SENSOR_SIZES_HS.length - 1]

  if (found.index < 0) {
    return ofRule({ rule, value: { status: 'beyond-largest', sizeHS: null, exactSizeHS, rangeKm: rangeOf(largestHS), smallerHS: largestHS, smallerRangeKm: rangeOf(largestHS), minimumHS, largestHS }, inputs: { present }, assumptions: SIZING_ASSUMPTIONS })
  }

  const status = found.index === 0 ? 'minimum-bound' : 'sized'

  return ofRule({ rule, value: { status, sizeHS: found.value, exactSizeHS, rangeKm: rangeOf(found.value), smallerHS: found.below, smallerRangeKm: found.below === null ? null : rangeOf(found.below), minimumHS, largestHS }, inputs: { present }, assumptions: SIZING_ASSUMPTIONS })
}

// A search sensor and the missile fire control that goes with it, each sized for one engagement range against one target: { search, fireControl }, each a `sensorSizeForRange` value. The fire control's range is twice the search sensor's at one size, so at one tech and resolution it needs a quarter of the exact size.
export const engagementSensorPair = ({ engagementRangeKm, signature, resolution, strengthTech, emTech, jammer = 0, eccm = null }) => {
  const request = { targetRangeKm: engagementRangeKm, signature, resolution, strengthTech, emTech, jammer, eccm }

  return combine({ rule: SENSOR_RULES.sizing, parts: { search: sensorSizeForRange({ ...request, mode: SENSOR_MODES.search }), fireControl: sensorSizeForRange({ ...request, mode: SENSOR_MODES.missileFireControl }) }, compute: (values) => ({ search: values.search, fireControl: values.fireControl }) })
}

// The legal multiplier that is the smallest one for which `meets(multiplier)` holds, as an axis of a beam fire control request: { status, multiplier, exactMultiplier, smaller }, with the statuses of `sensorSizeForRange`. `exactMultiplier` is the unrounded ratio wanted.
const multiplierFor = (exactMultiplier, meets) => {
  const found = smallestMeeting(FIRE_CONTROL_MULTIPLIERS, meets)
  const last = FIRE_CONTROL_MULTIPLIERS[FIRE_CONTROL_MULTIPLIERS.length - 1]

  if (found.index < 0) {
    return { status: 'beyond-largest', multiplier: null, exactMultiplier, smaller: last }
  }

  return { status: found.index === 0 ? 'minimum-bound' : 'sized', multiplier: found.value, exactMultiplier, smaller: found.below }
}

// The beam fire control that reaches `rangeKm` and tracks `trackingKmS` from the race's distance and speed rating techs, with the smallest legal multipliers that do. The value is { range, tracking, design }: `range` and `tracking` are each { status, multiplier, exactMultiplier, smaller } (statuses as in `sensorSizeForRange`: 'sized' with the next smaller legal multiplier falling short, 'minimum-bound' at 0.1, 'beyond-largest' above 4), and `design` is `beamFireControlDesign` at those multipliers, null when an axis is beyond the largest. A range above 1,400,000 km is beyond what any multiplier gives, since the game caps it there. The tracking axis is searched on the tracking the game stores (the multiplier times the speed rating, rounded), not on the unrounded ratio, so the multiplier chosen gives the tracking asked for. The request is an estimate: it asks the confirmed forward rule for the smallest multipliers, under a range cap no save evidences and a window of legal multipliers taken from the design window; the confirmed forward `design` is carried as its own part.
export const beamFireControlForRequest = ({ rangeKm, trackingKmS, distanceRating, speedRating, weaponNumber, hardeningRating, eccmRating, eccmCost }) => {
  const rule = SENSOR_RULES.sizing
  const { present, missing } = sensorInputs([
    ['wanted range', rangeKm, POSITIVE, 'the range wanted, above zero'],
    ['wanted tracking speed', trackingKmS, POSITIVE, 'the tracking speed wanted, above zero'],
    ['distance rating tech', distanceRating, POSITIVE, 'the fire control distance rating tech above zero'],
    ['speed rating tech', speedRating, POSITIVE, 'the fire control speed rating tech above zero'],
    ['single weapon number', weaponNumber, POSITIVE, 'the single weapon fire control tech\'s number above zero'],
    ['hardening', hardeningRating, NON_NEGATIVE, 'the hardening tech\'s rating'],
    ['ECCM', eccmRating, NON_NEGATIVE, 'the ECCM tech\'s rating'],
    ['ECCM cost factor', eccmCost, NON_NEGATIVE, 'the ECCM tech\'s cost factor'],
  ])

  if (missing.length) {
    return unavailable({ rule, present, missing })
  }

  const range = rangeKm > BEAM_FIRE_CONTROL_MAX_RANGE_KM ? { status: 'beyond-largest', multiplier: null, exactMultiplier: rangeKm / distanceRating, smaller: null } : multiplierFor(rangeKm / distanceRating, (multiplier) => multiplier * distanceRating >= rangeKm * (1 - SENSOR_RANGE_TOLERANCE))
  const tracking = multiplierFor(trackingKmS / speedRating, (multiplier) => fireControlTracking(multiplier, speedRating) >= trackingKmS * (1 - SENSOR_RANGE_TOLERANCE))
  const design = range.multiplier === null || tracking.multiplier === null ? null : beamFireControlDesign({ rangeMultiplier: range.multiplier, trackingMultiplier: tracking.multiplier, distanceRating, speedRating, weaponNumber, hardeningRating, eccmRating, eccmCost })
  const sizing = ofRule({ rule, value: { range, tracking }, inputs: { present }, assumptions: ['the multipliers are those the design window offers (0.1 to 3.99 in hundredths, and 4)'] })
  const limits = ofRule({ rule: SENSOR_RULES.limits, value: { maxRangeKm: BEAM_FIRE_CONTROL_MAX_RANGE_KM }, inputs: { present: ['range limit'] } })
  const parts = { sizing, limits }

  if (design) {
    parts.forward = ofRule({ rule: SENSOR_RULES.beam, value: design, inputs: { present } })
  }

  return combine({ rule, parts, compute: (values) => ({ range: values.sizing.range, tracking: values.sizing.tracking, design: values.forward || null }) })
}

// The rule registry: each rule above registered once, with the game versions it is known for and how far it is checked. `scripts/check-design-rules.js` reads these entries and reports each check under its rule id. The planners' results carry the id (utilities/provenance.js); a rule whose evidence changes is edited here, once.
const DESIGN_VERSIONS = ['3.3.x']

registerRule({
  id: 'design.engineDesign',
  versions: DESIGN_VERSIONS,
  units: 'EP, L/EPH, HS, BP',
  verification: 'confirmed',
  structure: ['FCT_ShipDesignComponents.EnginePowerMod', 'FCT_ShipDesignComponents.BGTech1..3', 'FCT_TechSystem.AdditionalInfo, AdditionalInfo2'],
  note: 'Reproduces the power, fuel per engine-power hour, cost, crew, HTK, explosion figures, thermal share and military flag of standard engine components designed under the current rules.',
})

registerRule({
  id: 'design.shipReactor',
  versions: DESIGN_VERSIONS,
  units: 'power per 5 s, HS, BP, crew, HTK, %, damage',
  verification: 'confirmed',
  structure: ['FCT_ShipDesignComponents.Size, BGTech1, BGTech2', 'FCT_TechSystem.AdditionalInfo, AdditionalInfo2'],
  note: 'Reproduces ship reactor output and explosion figures from size and the reactor and boost techs. The whole cost is Boronide.',
})

registerRule({
  id: 'design.classSpeed',
  versions: DESIGN_VERSIONS,
  units: 'km/s',
  verification: 'confirmed',
  structure: ['FCT_ShipClass.EnginePower, Size, MaxSpeed', 'FCT_ClassComponent', 'FCT_ShipDesignComponents.ComponentValue'],
  note: 'Reproduces the stored top speed of classes with engines from total engine power and hull size. A class without engines keeps the game\'s starting speed of 1, which this formula does not give.',
})

registerRule({
  id: 'design.burnPerHour',
  versions: DESIGN_VERSIONS,
  units: 'L/h',
  verification: 'confirmed',
  structure: ['FCT_ShipDesignComponents.ComponentValue, FuelEfficiency', 'FCT_ClassComponent.NumComponent'],
  note: 'Engine power times the share in use times the fuel per engine-power hour. The stored class fuel efficiency it starts from is reproduced from the class\'s engines.',
})

registerRule({
  id: 'design.fullPowerRangeKm',
  versions: DESIGN_VERSIONS,
  units: 'km',
  verification: 'confirmed',
  structure: ['FCT_ShipClass.FuelCapacity, FuelEfficiency, EnginePower, MaxSpeed'],
  note: 'Fuel over the full-power burn, times the speed, times 3,600: the class window\'s figure, in km and the same at any speed. The stored fuel efficiency it uses is reproduced for every class with fuel.',
})

registerRule({
  id: 'design.enduranceHours',
  versions: DESIGN_VERSIONS,
  units: 'hours',
  verification: 'confirmed',
  structure: ['FCT_ShipClass.FuelCapacity, FuelEfficiency, EnginePower'],
  note: 'Fuel over the burn at the share of power in use; the burn is the one the burn per hour rule gives.',
})

registerRule({
  id: 'design.thermalSignature',
  versions: DESIGN_VERSIONS,
  units: 'thermal signature',
  verification: 'estimated',
  structure: ['FCT_ShipDesignComponents.StealthRating, ComponentValue', 'FCT_ClassComponent.NumComponent', 'FCT_ShipClass.ClassThermal, EnginePower, Size'],
  note: 'A ship with no move orders shows a twentieth of its size. A ship with move orders and no engine shows nothing. With an engine it shows the engines\' power times their thermal rating times the share of top speed it moves at, and never less than a twentieth of its size. The top speed is the mounted engine power over the size, times 1,000, cut to a whole number. A ship whose top speed comes out as 0, or as a number too large for the game to hold, shows nothing at all. The saves store the sum at full power (the class thermal signature) and no live signature, so the speed-share rule is not compared with a saved outcome.',
  assumptions: ['The share of top speed the ship moves at is chosen by the player', 'The engines are all at their nominal count: damage is ignored', 'No ship is under tow, which would raise the mass that sets the speed', 'With several engine designs the game takes the top speed from the first engine design alone; the planner sums the class\'s engines', 'Move orders, an engine aboard and the mounted power that sets the top speed are planner inputs and not live observations: a share of 0 stands for no move orders and a share above it for hypothetical orders, and a class that mounts engines counts as having an engine'],
})

registerRule({
  id: 'design.classThermal',
  versions: DESIGN_VERSIONS,
  units: 'thermal signature',
  verification: 'confirmed',
  structure: ['FCT_ShipClass.ClassThermal', 'FCT_ClassComponent.NumComponent', 'FCT_ShipDesignComponents.ComponentValue, StealthRating of the engines'],
  note: 'The sum over the class\'s engines of engine count times engine power times thermal rating. A standard class mounts a single engine design; a class with several engine designs still gets this sum, never an average of the ratings, and the figure is then estimated.',
  assumptions: ['The class mounts one engine design, as the game\'s class designer requires'],
})

registerRule({
  id: 'design.classCrossSection',
  versions: DESIGN_VERSIONS,
  units: 'HS',
  verification: 'confirmed',
  structure: ['FCT_ShipClass.ClassCrossSection, SensorReduction, Size', 'FCT_ClassComponent.NumComponent', 'FCT_ShipDesignComponents.ComponentValue, CloakRating of the cloaks'],
  note: 'The hull size times the sensor reduction multiplier, never under 0.3 HS; the reduction is taken from the fitted cloak whose maximum hull limit covers the class size, otherwise 1. Active sensors see the reduced cross-section while the cloak is intact and full hull size if damaged.',
  assumptions: ['The cloak is undamaged for the cross-section; the size is the cross-section of a class whose cloak is damaged'],
})

registerRule({
  id: 'design.classSize',
  versions: DESIGN_VERSIONS,
  units: 'HS',
  verification: 'confirmed',
  structure: ['FCT_ShipClass.Size'],
  note: 'The size the save stores for the class, in HS; the tons are the size times 50. The size is read as stored, never rebuilt from the components, and is the base of the cross-section and of the idle thermal signature (the class cross section rule, the thermal signature rule).',
  assumptions: ['A class whose save stores no size has an unknown size and no tons, never 0'],
})

registerRule({
  id: 'design.emEmission',
  versions: DESIGN_VERSIONS,
  units: 'EM signature',
  verification: 'estimated',
  structure: ['FCT_ShipClass.ShieldStrength', 'FCT_ShipDesignComponents.ComponentValue, Resolution of the active sensors'],
  note: 'The EM signature equals shield strength times 30 while shields are active, or an active sensor\'s strength times its resolution (each floored to a whole number), never under 1 when switched on, evaluated per active sensor design rather than summed. Active emissions are computed from stored strengths rather than read directly from the save.',
  assumptions: ['Shields are up at their full strength: live shields may be lower', 'An active sensor is switched on'],
})

registerRule({
  id: 'design.packTanks',
  versions: DESIGN_VERSIONS,
  units: 'HS, L, BP',
  verification: 'assumed',
  structure: ['FCT_ShipDesignComponents.Size, ComponentValue, Cost of the race\'s stock fuel tanks'],
  note: 'The game has no automatic tank packing rule; the planner searches for an exact combination minimizing HS, then BP, then tank count (or minimizing BP first for cheapest mode) over available stock fuel tanks using stored capacities and costs. Results indicate whether the combination is proved optimal or stopped at a search bound; a request has no package when no tank is usable or the request is too large to size.',
  assumptions: ['The package is chosen by the planner\'s own objective, which the game does not apply', 'A request is met when the litres held reach it within floating-point rounding tolerance'],
})

registerRule({
  id: 'design.jumpDriveDesign',
  versions: DESIGN_VERSIONS,
  units: 'HS, BP',
  verification: 'confirmed',
  structure: ['FCT_ShipDesignComponents.Size, Cost, Crew, HTK, ComponentValue, BGTech1..4', 'FCT_TechSystem.AdditionalInfo, AdditionalInfo2'],
  note: 'Computes the size, cost, crew, HTK and jump capacity of standard jump drive components from their drive techs and hull limits. A commercial drive designed when the game rounded the size to 1 decimal can differ from the formula, which rounds to 2.',
})

registerRule({
  id: 'design.selfJumpDrive',
  versions: DESIGN_VERSIONS,
  units: 'HS, BP',
  verification: 'estimated',
  structure: ['FCT_TechSystem.AdditionalInfo of the race\'s jump drive efficiency, squadron size and radius techs'],
  note: 'The drive sizing loop is the game\'s, but the game also re-sizes the armour as the class grows and this keeps the rest of the hull as it is, so the figure is approximate for a class with armour.',
  assumptions: ['The rest of the hull stays as it is while the drive is added', 'The default squadron size and radius techs are used'],
})

registerRule({
  id: 'design.propulsionShare',
  versions: DESIGN_VERSIONS,
  units: '%, HS',
  verification: 'confirmed',
  structure: ['FCT_ShipClass.Size', 'FCT_ShipDesignComponents.Size'],
  note: 'The engines\' and tanks\' HS over the finished ship\'s HS: arithmetic on stored sizes, or on sizes the engine and tank rules give.',
})

registerRule({
  id: 'design.propulsionCrew',
  versions: DESIGN_VERSIONS,
  units: 'crew',
  verification: 'confirmed',
  structure: ['FCT_ShipDesignComponents.Crew'],
  note: 'The sum of the engines\' and tanks\' crew, each stored, or given by the engine rule that reproduces every stored engine.',
})

registerRule({
  id: 'design.savedPropulsionCost',
  versions: DESIGN_VERSIONS,
  units: 'BP',
  verification: 'confirmed',
  structure: ['FCT_ShipDesignComponents.Cost', 'FCT_ClassComponent.NumComponent'],
  note: 'The stored cost of each engine and tank a saved class mounts, times its count. It covers the propulsion parts only, not the whole class.',
})

registerRule({
  id: 'design.propulsionSetCost',
  versions: DESIGN_VERSIONS,
  units: 'BP',
  verification: 'estimated',
  structure: ['FCT_ShipDesignComponents.Cost of the stock tanks', 'FCT_TechSystem.AdditionalInfo, AdditionalInfo2 of the engine, fuel and thermal techs'],
  note: 'Sums engine costs from the engine design rule and fuel tank costs from the selected stock tank combination; it covers the engines and tanks only, not the whole class.',
  assumptions: ['Engines are priced by the design rule, not by a stored component', 'Tanks are the planner\'s own lightest package, which the game does not apply', 'Only the engines and fuel tanks are counted, not the rest of the class'],
})

registerRule({
  id: 'design.engineeringMsp',
  versions: DESIGN_VERSIONS,
  units: 'MSP',
  verification: 'confirmed',
  structure: ['FCT_ShipClass.Size, Cost, MaintSupplies', 'FCT_ClassComponent.NumComponent', 'FCT_ShipDesignComponents.ComponentTypeID 31, ComponentValue'],
  note: 'Half the class cost divided by the engineering coverage factor (hull size times 0.04 over engineering rating), truncated to a whole number. Combined with storage MSP to give class maintenance supplies.',
})

registerRule({
  id: 'design.maintenanceStorage',
  versions: DESIGN_VERSIONS,
  units: 'MSP',
  verification: 'confirmed',
  structure: ['FCT_ShipDesignComponents.ComponentTypeID 47, ComponentValue', 'FCT_ClassComponent.NumComponent'],
  note: 'Each storage component\'s value times its count, truncated to a whole number and summed.',
})

registerRule({
  id: 'design.classMaintenanceSupplies',
  versions: DESIGN_VERSIONS,
  units: 'MSP',
  verification: 'confirmed',
  structure: ['FCT_ShipClass.MaintSupplies', 'design.engineeringMsp', 'design.maintenanceStorage'],
  note: 'Engineering MSP plus maintenance storage; a class without engineering holds its storage alone.',
  assumptions: ['The class is a stored or designed class whose cost, size and component rows are final'],
})

registerRule({
  id: 'design.annualFailureRate',
  versions: DESIGN_VERSIONS,
  units: '% a year',
  verification: 'confirmed',
  structure: ['FCT_ShipClass.Size, BaseFailureChance', 'FCT_ClassComponent.NumComponent', 'FCT_ShipDesignComponents.ComponentTypeID 31, ComponentValue'],
  note: 'Half the hull size multiplied by the engineering coverage ratio (hull size times 0.04 over engineering rating) per year; classes without engineering default to 10% a year per HS.',
})

registerRule({
  id: 'design.damageAllocation',
  versions: DESIGN_VERSIONS,
  units: 'damage roll',
  verification: 'confirmed',
  structure: ['FCT_ShipClass.MaxDACRoll', 'FCT_ClassComponent.ChanceToHit, NumComponent', 'FCT_ShipDesignComponents.Size, ComponentTypeID 11'],
  note: 'Each non-armour component group adds its size times its count, rounded up, to the damage allocation roll; running totals set each hit threshold and the final sum sets the class maximum roll.',
})

registerRule({
  id: 'design.averageRepairCost',
  versions: DESIGN_VERSIONS,
  units: 'MSP',
  verification: 'estimated',
  structure: ['FCT_ClassComponent.ChanceToHit', 'FCT_ShipClass.MaxDACRoll', 'FCT_ShipDesignComponents.Cost, NoMaintFailure'],
  note: 'The average cost of the components that can fail in maintenance, each weighted by its slice of the damage allocation roll (its threshold less the one before it). A component that cannot fail is left out of the average but still takes its slice of the roll. No eligible slices or only free eligible components gives an average cost of zero.',
})

registerRule({
  id: 'design.maintenanceLifeSeries',
  versions: DESIGN_VERSIONS,
  units: 'years, MSP',
  verification: 'estimated',
  structure: ['design.averageRepairCost', 'FCT_ShipClass.BaseFailureChance, MaintSupplies, Commercial'],
  note: 'The class window\'s yearly supply series on a fresh, never-overhauled clock: the spend in year n is the average repair cost times the failure rate times n, summed until the supplies run out, over at most 200 years. The save stores no maintenance life to compare it with, and the series is an expectation, not a promise of when a ship fails.',
  assumptions: ['The ship\'s maintenance clock starts at zero and is never reset', 'Failures draw the average repair cost, not a particular component\'s'],
})

registerRule({
  id: 'design.incrementFailureChance',
  versions: DESIGN_VERSIONS,
  units: '% an increment',
  verification: 'estimated',
  structure: ['FCT_ShipClass.BaseFailureChance', 'FCT_Ship.LastOverhaul'],
  note: 'Elapsed years times the annual failure rate times the clock, doubled in a training command, times the uncovered share, times 2 minus the crew performance modifier and 2 minus the engineering bonus. Read from the game; the save stores no ship\'s failure chance to compare it with.',
  assumptions: ['The ship\'s engineering is undamaged, so its annual failure rate is the class\'s'],
})

registerRule({
  id: 'design.maintenanceClock',
  versions: DESIGN_VERSIONS,
  units: 'years',
  verification: 'estimated',
  structure: ['FCT_Ship.LastOverhaul, MaintenanceState', 'FCT_Game.GameTime'],
  note: 'How a ship\'s maintenance age moves in ordinary upkeep: at full support the last-overhaul date moves with time, so the age holds; with no support it stays put, so the age grows by the time that passes. A clock set to now (a commercial class, a race that is not played, overhauls switched off) is 0, and a ship in a shipyard task keeps its age. A ship whose class was copied from a Swarm class is left out of maintenance, so its age grows by the time that passes whatever the support or the state. Read from the game; no pair of saves of a supported version a few days apart shows it yet.',
})

registerRule({
  id: 'design.maintenanceClockRecovery',
  versions: DESIGN_VERSIONS,
  units: 'years',
  verification: 'estimated',
  structure: ['design.maintenanceClock', 'FCT_Ship.MaintenanceState'],
  note: 'How a ship\'s maintenance age moves under overhaul or at partial support: the last-overhaul date moves by the time that passes times the support share, five times that under overhaul and never past now. A fully supported overhaul takes four years of age off a year until the age is 0, when the ship leaves overhaul; an overhaul at a fifth of its need holds the age, and less lets it grow. In ordinary upkeep a share between 0 and 1 lets the age grow by the uncovered share of the time. Read from the game; no saved pair shows an overhaul or a partly covered ship step by step.',
  assumptions: ['The support share is what the ship drew over its need at full support, for the whole step'],
})

registerRule({
  id: 'design.missileEngineDesign',
  versions: DESIGN_VERSIONS,
  units: 'EP, L/EPH, BP',
  verification: 'confirmed',
  structure: ['FCT_ShipDesignComponents.Size, Cost, ComponentValue, FuelEfficiency of a missile engine', 'FCT_TechSystem.AdditionalInfo of the engine, fuel and greatest thrust techs'],
  note: 'A missile engine\'s power, fuel use and cost from its size, thrust modifier and techs; a thrust above the race\'s greatest thrust modifier multiplies the fuel use by 1 plus four times the excess, the excess taken as a fraction of that greatest modifier. Reproduces the thrust of every missile engine a saved design uses, to the rounding of its stored power.',
  assumptions: ['The engine techs are the levels the race held at the highest development cost'],
})

registerRule({
  id: 'design.missileAccounting',
  versions: DESIGN_VERSIONS,
  units: 'MSP, BP, minerals',
  verification: 'confirmed',
  structure: ['FCT_MissileType.Size, Cost, MSPFuel, MSPWarhead, MSPActive, MSPThermal, MSPEM, MSPGeo, MSPReactor, NumDecoys, MultipleWarheads, NumEngines, NumSS, ECCM, ATG, Retargeting, Lurker, LaserWarhead, Speed, Endurance, MaxRange, FuelRequired, TotalFlightTime', 'FCT_MissileType.Corbomite, Tritanium, Boronide, Uridium, Gallicite', 'FCT_TechSystem.AdditionalInfo of the warhead, sensor, power plant and laser efficiency techs'],
  note: `The size, cost and minerals of a missile as the sum of its selected options (engine, fuel, warhead, sensor reactor, four sensors, ECM decoys, extra warheads, second stage, ECCM, terminal guidance, retargeting, lurker, laser warhead), with the resulting speed, endurance and range. Lurker adds 0.5 MSP size, 0.5 BP and 0.5 Boronide. Unsupported options such as ground pods, enhanced radiation warheads or retargeting above level ${VALIDATED_RETARGETING} are left unavailable rather than treated as 0.`,
  assumptions: ['The techs are the levels the race held at the highest development cost', 'The sensor, warhead, laser and reactor figures are read from the tech level the stored figure resolves to'],
})

registerRule({
  id: 'design.missileAccountingExtended',
  versions: DESIGN_VERSIONS,
  units: 'BP, minerals, seconds, km',
  verification: 'estimated',
  structure: ['design.missileAccounting', 'FCT_MissileType.Cost, Uridium, Corundium, Endurance, MaxRange, TotalFlightTime'],
  note: 'The missile accounting formulas, used past what a saved design confirms. Cost and minerals are estimated when the missile goes beyond the largest sizes, strengths, counts and levels of the saved designs the formulas were checked against. Endurance, range and flight time are estimated for any missile with second stages.',
  assumptions: ['The formulas of the missile accounting rule hold past the quantities and the stage counts a saved design reproduces'],
})

registerRule({
  id: 'design.missileFeasibility',
  versions: DESIGN_VERSIONS,
  units: 'MSP, BP, minerals',
  verification: 'confirmed',
  structure: ['design.missileAccounting'],
  note: 'Whether a candidate\'s size, cost and minerals are within the limits given: each over a limit beyond floating-point rounding tolerance is a violation. Only a candidate whose every option is known is judged; a candidate with an unknown or an unsupported option has no verdict.',
  assumptions: ['The limits are the player\'s own, not the game\'s'],
})

registerRule({
  id: 'design.missileEfficacy',
  versions: DESIGN_VERSIONS,
  units: '',
  verification: 'assumed',
  structure: ['design.missileAccounting', 'the missileHit rules', 'the missileAdvanced rules'],
  note: 'The design lists confirmed figures separately from estimates. The planner uses total strength, capped hit chance and the point defence allowance. Retention, decoy effects and the distribution of hits across warheads do not change that figure.',
  assumptions: ['An effect counts only when its rule is confirmed against saved data'],
})

registerRule({
  id: SENSOR_RULES.active,
  versions: DESIGN_VERSIONS,
  units: 'HS, km, BP, minerals',
  verification: 'confirmed',
  structure: ['FCT_ShipDesignComponents.Size, Cost, Crew, HTK, ComponentValue, MaxSensorRange, Resolution, ECCM, ElectronicCTD, Uridium, Corbomite of an active sensor or a missile fire control', 'FCT_TechSystem.AdditionalInfo of the active sensor strength, EM sensitivity and hardening techs, and AdditionalInfo and AdditionalInfo2 of the ECCM tech'],
  note: 'An active sensor or missile fire control from its size, resolution and techs: strength is size times strength tech, range is the square root of strength times EM sensitivity times resolution to the two-thirds power divided by pi (3.1416), in millions of km, doubled for a missile fire control. Uridium equals strength to 1 decimal, cost multiplies that by the ECCM cost factor, and hardening tech sets the chance of destruction by electronic damage without a cost premium.',
  assumptions: ['The techs are the ones named by the component\'s tech slots, found by tech type', 'The pi of the range is 3.1416'],
})

registerRule({
  id: SENSOR_RULES.passive,
  versions: DESIGN_VERSIONS,
  units: 'HS, sensitivity, BP',
  verification: 'confirmed',
  structure: ['FCT_ShipDesignComponents.Size, Cost, Crew, HTK, ComponentValue, ElectronicCTD, Uridium of a thermal or EM sensor', 'FCT_TechSystem.AdditionalInfo of the sensitivity and hardening techs'],
  note: 'A thermal or EM sensor from its size and techs: sensitivity is size times sensitivity tech, cost is that rounded to 1 decimal in Uridium, and hardening tech sets the chance of destruction by electronic damage without a cost premium.',
  assumptions: ['The techs are the ones named by the component\'s tech slots, found by tech type'],
})

registerRule({
  id: SENSOR_RULES.beam,
  versions: DESIGN_VERSIONS,
  units: 'km, km/s, HS, BP, minerals',
  verification: 'confirmed',
  structure: ['FCT_ShipDesignComponents.Size, Cost, Crew, HTK, ComponentValue, TrackingSpeed, FCRangeModifier, FCSpeedModifier, SpecialFunction, ECCM, ElectronicCTD, Uridium, Corbomite of a beam fire control', 'FCT_TechSystem.AdditionalInfo of the fire control distance, speed, single weapon and hardening techs, and AdditionalInfo and AdditionalInfo2 of the ECCM tech'],
  note: 'A beam fire control from its range and tracking multipliers and techs: range is range multiplier times distance tech, tracking is tracking multiplier times speed tech, size is half the multiplier product times the single-weapon factor (to 2 decimals), and crew is four per HS. Uridium is range over 20,000 times tracking over 1,000 truncated to a whole number times the weapon factor (to 1 decimal); cost multiplies that by the ECCM factor, and hardening tech sets the chance of destruction by electronic damage without a cost premium.',
  assumptions: ['The techs are the ones named by the component\'s tech slots, found by tech type', 'The single weapon tech\'s number is 1 for a full fire control and under 1 for a single weapon one'],
})

registerRule({
  id: SENSOR_RULES.limits,
  versions: DESIGN_VERSIONS,
  units: 'km, HS',
  verification: 'estimated',
  structure: ['design.beamFireControlDesign', 'FCT_ShipDesignComponents.ComponentValue, Size of beam fire controls'],
  note: `Beam fire control range is capped at ${BEAM_FIRE_CONTROL_MAX_RANGE_KM.toLocaleString('en-US')} km and component size is floored at ${BEAM_FIRE_CONTROL_MIN_SIZE_HS} HS for standard designs; a modded save may store figures outside these limits.`,
  assumptions: ['The limits hold as stated for a stock design', 'A modded save storing an uncapped range is outside them'],
})

registerRule({
  id: SENSOR_RULES.detection,
  versions: DESIGN_VERSIONS,
  units: 'km',
  verification: 'estimated',
  structure: ['design.activeSensorDesign', 'design.passiveSensorDesign'],
  note: `The range a sensor detects a target at: the maximum range times the square of the target's signature over the resolution when the signature is below it, times 0.75 to the power of the target's jammer less the sensor's ECCM when the jammer is the stronger, for a ship target; a search sensor sees a missile by a signature of its size in MSP over ${MSP_PER_HS}, never below ${MISSILE_SIGNATURE_MIN} HS, and no jammer applies to it; a missile fire control sees a missile by its size in MSP, never below ${MISSILE_FIRE_CONTROL_SIGNATURE_MIN}, also with no jammer; a passive sensor sees a signature at the square root of sensitivity times signature, times ${PASSIVE_RANGE_MULTIPLIER.toLocaleString('en-US')} km. The saves store no detection result, so the checks cover only the arithmetic of these rules and the use of the stored maximum range, not a saved outcome. The jammer rule is not the missile hit penalty, which takes 0.75 to the whole jammer.`,
  assumptions: ['The resolution and the signature are in the same unit (HS)', 'No target jammer means a jammer of 0'],
})

registerRule({
  id: SENSOR_RULES.sizing,
  versions: DESIGN_VERSIONS,
  units: 'HS, km',
  verification: 'estimated',
  structure: ['design.activeSensorDesign', 'design.sensorDetection', 'design.beamFireControlDesign'],
  note: 'The smallest legal size of an active sensor or missile fire control, or the smallest legal multipliers of a beam fire control, that reaches a wanted range, by the sensor and fire control design rules. The next smaller legal size falls short of the range. When the smallest legal size already reaches it, or the largest does not, that is reported instead. The legal sizes are the design window\'s lists, which the saves do not store: the AI\'s own sensors are saved at sizes off them.',
  assumptions: ['The legal sizes, resolutions and multipliers are those the design window offers', 'The techs are the levels the race holds'],
})
