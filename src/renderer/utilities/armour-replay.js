import { ZERO, add, compare, divide, floor, fromString, minimum, multiply, positive, subtract, toDouble, toInteger, toNumber } from './decimal'
import { registerRule } from './provenance'

const PROFILES = {
  conventional: { label: 'Conventional missile, gauss or carronade', spread: 1 },
  railgun: { label: 'Railgun', spread: 2 },
  particle: { label: 'Particle beam', spread: 2 },
  laser: { label: 'Laser or laser warhead', spread: 3 },
  lance: { label: 'Particle lance', spread: 0 },
  hpm: { label: 'High-power microwave', electronic: true, bypass: true },
  meson: { label: 'Meson cannon', spread: 1, ignoresShields: true },
}

export const ARMOUR_FAMILIES = Object.freeze(Object.fromEntries(Object.entries(PROFILES).map(([id, profile]) => [id, profile.label])))
export const SALVO_WEAPON_LABELS = Object.freeze(Object.fromEntries(Object.entries(PROFILES).map(([id, profile]) => [id, id === 'conventional' ? Object.freeze(['Plasma carronade', 'Gauss cannon', 'Conventional missile']) : Object.freeze([profile.label])])))
const MODEL = 'Aurora 3.3.1 armour replay'
const MAX_WIDTH = 10000
const MAX_SHOTS = 100
const MAX_DAMAGE = 2147483647
const ONE = fromString('1')
const THREE = fromString('3')
const FIVE = fromString('5')
const FIFTY = fromString('50')
const HUNDRED = fromString('100')
const THOUSAND = fromString('1000')

registerRule({
  id: 'armourReplay.sequence',
  versions: ['3.3.1'],
  verification: 'estimated',
  units: 'damage points',
  structure: ['FCT_Ship.CurrentShieldStrength', 'FCT_ShipClass.ArmourWidth', 'FCT_ShipClass.ArmourThickness', 'FCT_ArmourDamage.ArmourColumn', 'FCT_ArmourDamage.Damage'],
  note: 'Replays successful hits in the order entered. Shields and armour carry between hits, without recharge or repairs. Penetrating points do not establish which components are hit or whether the ship survives.',
})

const isRecord = (value) => value !== null && typeof value === 'object' && !Array.isArray(value)
const nonnegative = (value) => Number.isFinite(value) && value >= 0
const rollIn = (roll, sides) => Number.isSafeInteger(roll) && roll >= 1 && roll <= sides

const shieldStep = (damage, shield, profile) => {
  const hit = fromString(damage)

  if (profile.ignoresShields || damage === 0) return { spent: ZERO, shield, overflow: hit }
  if (shield === null) throw new RangeError('Current shield strength is required for this hit.')

  const demand = profile.electronic ? multiply(THREE, hit) : hit
  const spent = minimum(demand, shield)
  const remainder = subtract(demand, spent)

  return { spent, shield: subtract(shield, spent), overflow: profile.electronic ? divide(remainder, THREE) : remainder }
}

function * patternOf(points, spread, pace, checkpoint) {
  if (points === 0) return []
  if (spread === 0) return [points]
  if (points > 2500 * spread) throw new RangeError('The hit exceeds the supported armour pattern.')

  const values = new Int32Array(99)
  let first = 49
  let last = first
  let moved
  let scans = 0
  values[first] = points

  do {
    if (pace && ++scans % 64 === 0 && pace.expired()) yield checkpoint
    moved = false
    for (let i = first; i <= last; i++) {
      const limit = values[i] - spread

      if (limit <= 0) continue
      if (i === 0 || i === values.length - 1) throw new RangeError('The hit exceeds the supported armour pattern.')

      const neighbour = values[i - 1] <= values[i + 1] ? i - 1 : i + 1

      if (values[neighbour] >= limit) continue
      values[i]--
      values[neighbour]++
      first = Math.min(first, neighbour)
      last = Math.max(last, neighbour)
      moved = true
    }
  } while (moved)

  return Array.from(values.subarray(first, last + 1)).filter(Boolean)
}

const bonusOf = (overflow, size, rolls, electronic) => {
  if (electronic || !positive(overflow)) {
    if (rolls.length) throw new RangeError('This hit does not make an intensity roll.')
    return 0
  }
  if (size === null) {
    if (rolls.length) throw new RangeError('Hull size is required to apply intensity rolls.')
    return null
  }

  const intensity = multiply(THOUSAND, divide(overflow, size))

  if (compare(intensity, FIFTY) < 0) {
    if (rolls.length) throw new RangeError('This hit is below the intensity threshold.')
    return 0
  }
  if (!rolls.length) return null
  if (!rollIn(rolls[0], 1000)) throw new RangeError('The intensity roll must be from 1 to 1,000.')
  if (compare(fromString(rolls[0]), intensity) >= 0) {
    if (rolls.length !== 1) throw new RangeError('A failed intensity roll has no follow-up rolls.')
    return 0
  }
  if (!rollIn(rolls[1], 100)) throw new RangeError('A successful intensity roll requires a rounding roll from 1 to 100.')

  const fifth = divide(overflow, FIVE)
  const whole = floor(fifth)
  const chance = toInteger(floor(multiply(HUNDRED, subtract(fifth, whole))))
  const sides = toInteger(whole) + (rolls[1] <= chance ? 1 : 0)

  if ((sides === 0 && rolls.length !== 2) || (sides > 0 && (rolls.length !== 3 || !rollIn(rolls[2], sides)))) throw new RangeError(sides > 0 ? `The extra damage roll must be from 1 to ${sides}.` : 'This hit has no extra damage roll.')
  return sides > 0 ? rolls[2] : 0
}

const stateOf = ({ width, thickness, noArmour, damage, shields, sizeHS }) => {
  if (typeof noArmour !== 'boolean') throw new RangeError('Specify whether the target has armour.')
  if (!noArmour && (!rollIn(width, MAX_WIDTH) || !Number.isSafeInteger(thickness) || thickness < 1)) throw new RangeError('Armour needs 1 to 10,000 columns and a positive whole number of layers.')
  if (!Array.isArray(damage) || (noArmour && damage.length)) throw new RangeError('Starting damage requires an armoured grid.')
  if (shields !== null && !nonnegative(shields)) throw new RangeError('Shield strength must be non-negative.')
  if (sizeHS !== null && !(Number.isFinite(sizeHS) && sizeHS > 0)) throw new RangeError('Hull size must be positive.')

  const depths = Array(noArmour ? 0 : width).fill(0)
  let breached = 0

  for (const entry of damage) {
    if (!isRecord(entry)) throw new RangeError('Starting damage requires a column and a depth.')
    const { column, depth } = entry
    if (!rollIn(column, width) || !rollIn(depth, thickness) || depths[column - 1] !== 0) throw new RangeError('Each existing damage entry needs a distinct column and a whole depth within the grid.')
    depths[column - 1] = depth
    if (depth === thickness) breached++
  }

  return { width: depths.length, thickness: noArmour ? 0 : thickness, noArmour, depths, shields, sizeHS, breached }
}

const penetrationOf = (points, remaining, complement, roll) => {
  if (remaining === 0) return points
  if (complement === null) return Math.max(0, points - remaining)
  if (!rollIn(roll, 1000)) throw new RangeError('Enter one retardation roll from 1 to 1,000 for each protected column visit.')

  return roll < Math.trunc(1000 * complement ** remaining) ? 1 : 0
}

const complementOf = (family, retardation) => family === 'meson' && retardation > 0 ? toDouble(subtract(ONE, fromString(retardation))) : null

const planHit = (shot, initial, shield) => {
  if (!isRecord(shot)) throw new RangeError('A hit needs a damage family and damage.')
  const { family, damage, column, intensityRolls = null, retardation = null, retardationRolls = null } = shot
  if (typeof family !== 'string' || !Object.hasOwn(PROFILES, family)) throw new RangeError('This damage family is not supported.')
  if (family !== 'meson' && retardation !== null && retardation !== 0) throw new RangeError('Only meson hits use retardation.')
  if (!nonnegative(damage) || damage > MAX_DAMAGE) throw new RangeError('Damage must be between 0 and 2,147,483,647.')
  if (family === 'meson' && (!nonnegative(retardation) || retardation > 1)) throw new RangeError('Meson retardation must be a fraction from 0 to 1.')
  if ((intensityRolls !== null && !Array.isArray(intensityRolls)) || (retardationRolls !== null && !Array.isArray(retardationRolls))) throw new RangeError('Enter rolls as a sequence of whole numbers.')

  const profile = PROFILES[family]
  const step = shieldStep(damage, shield, profile)
  const electronic = Boolean(profile.electronic)
  const armourPoints = toInteger(floor(step.overflow))
  const direct = Boolean(profile.bypass || initial.noArmour)
  const points = direct ? 0 : armourPoints

  return { family, damage, column, step, electronic, armourPoints, bypass: direct ? armourPoints : 0, points, spread: profile.spread, complement: complementOf(family, retardation), rolls: retardationRolls || [], intensityRolls: intensityRolls || [] }
}

const hitOf = (shot, initial, depths, shield, size) => {
  const { family, damage, column, step, electronic, armourPoints, bypass, points: gridPoints, spread, complement, rolls, intensityRolls } = planHit(shot, initial, shield)
  const pattern = patternOf(gridPoints, spread).next().value
  const intensityBonus = bonusOf(step.overflow, size, intensityRolls, electronic)
  const visits = []
  const { width, thickness } = initial
  let consumed = 0
  let absorbed = 0
  let penetration = 0
  let unresolved = 0
  let newBreaches = 0

  if (pattern.length) {
    if (!rollIn(column, width)) throw new RangeError('Enter an impact column within the grid.')

    let index = column - 1

    for (const points of pattern) {
      const before = depths[index]
      const remaining = thickness - before
      const retarded = complement !== null && remaining > 0
      const passed = penetrationOf(points, remaining, complement, retarded ? rolls[consumed++] : null)
      const lost = retarded ? points - 1 : 0
      const removed = points - passed - lost

      const after = before + removed
      depths[index] = after
      absorbed += removed
      penetration += passed
      unresolved += lost
      if (before < thickness && after === thickness) newBreaches++
      visits.push({ column: index + 1, points, before, after, absorbed: removed, penetration: passed, unresolved: lost })
      index = index + 1 === width ? 0 : index + 1
    }
  }
  if (consumed !== rolls.length) throw new RangeError('Retardation rolls are used only on protected meson visits.')

  return {
    shield: step.shield,
    row: { family, damage, column: visits.length ? column : null, shieldSpent: toNumber(step.spent), shieldAfter: step.shield === null ? null : toNumber(step.shield), overflow: toNumber(step.overflow), armourPoints, absorbed, penetration, bypass, electronic, unresolved, intensityBonus, inward: intensityBonus === null ? null : penetration + bypass + intensityBonus, newBreaches, visits },
  }
}

// Shield depletion and weapon patterns do not depend on the impact column. Prepare them once. The sample counts grid penetration only, never bypass or an intensity bonus.
const planTrials = (initial, shots, recharge = null) => {
  const capacity = initial.shields === null ? null : fromString(initial.shields)
  let shield = capacity
  let bypass = 0
  let electronicBypass = 0
  const hits = []

  for (const shot of shots) {
    let remaining = recharge === null ? 1 : shot.hits

    if (recharge && shot.delay && positive(recharge)) shield = minimum(capacity, add(shield, multiply(recharge, fromString(shot.delay))))
    while (remaining > 0) {
      const plan = planHit(shot, initial, shield)
      if (plan.family === 'meson' && plan.damage !== 1) throw new RangeError('A standard meson hit has one damage point.')

      const hit = { points: plan.points, spread: plan.spread, complement: plan.complement }
      const copies = positive(plan.step.spent) ? 1 : remaining

      shield = plan.step.shield
      bypass += plan.bypass * copies
      if (plan.electronic) electronicBypass += plan.bypass * copies
      for (let j = 0; j < copies; j++) hits.push(hit)
      remaining -= copies
    }
  }

  return { initial, hits, bypass, electronicBypass }
}

export const armourTrialPlan = ({ target, shots }) => {
  if (!Array.isArray(shots) || shots.length > MAX_SHOTS) throw new RangeError('Supply a sequence of at most 100 hits.')
  return planTrials(stateOf(target), shots)
}

const supportedAmount = (value) => nonnegative(value) && value <= MAX_DAMAGE && toNumber(fromString(value)) === value

export const armourSalvoPlan = ({ width, minLayers, maxLayers, shields, recharge, groups }, maxGroups, maxHits) => {
  if (!rollIn(width, MAX_WIDTH)) throw new RangeError('Enter a whole number of columns from 1 to 10,000.')
  if (!Number.isSafeInteger(minLayers) || minLayers < 1 || !Number.isSafeInteger(maxLayers) || maxLayers < minLayers || maxLayers - minLayers >= 32) throw new RangeError('Choose up to 32 consecutive thicknesses, starting at one layer or more.')
  if (!supportedAmount(shields)) throw new RangeError('Enter a shield strength from 0 to 2,147,483,647 within decimal precision.')
  if (!supportedAmount(recharge)) throw new RangeError('Enter a recharge rate from 0 to 2,147,483,647 points per second within decimal precision.')
  if (!Array.isArray(groups) || !rollIn(groups.length, maxGroups)) throw new RangeError(`Enter 1 to ${maxGroups} salvos.`)

  let total = 0
  for (const [index, group] of groups.entries()) {
    const name = `Salvo ${index + 1}`

    if (!isRecord(group) || typeof group.family !== 'string' || !Object.hasOwn(PROFILES, group.family)) throw new RangeError(`${name}: choose a damage family.`)
    if (!rollIn(group.hits, maxHits)) throw new RangeError(`${name}: enter 1 to ${maxHits.toLocaleString('en-GB')} whole hits.`)
    total += group.hits
    if (total > maxHits) throw new RangeError(`Enter at most ${maxHits.toLocaleString('en-GB')} landed hits across all salvos.`)
    if (!Number.isSafeInteger(group.delay) || group.delay < 0 || group.delay > MAX_DAMAGE) throw new RangeError(`${name}: enter a delay of 0 to 2,147,483,647 whole seconds.`)
    if (index === 0 && group.delay !== 0) throw new RangeError('The first salvo must have zero delay.')
    if (!supportedAmount(group.damage)) throw new RangeError(`${name}: enter damage from 0 to 2,147,483,647 within decimal precision.`)
    if (group.family === 'meson') {
      if (group.damage !== 1) throw new RangeError(`${name}: a meson hit has one damage point.`)
      if (!supportedAmount(group.retardation) || group.retardation > 1) throw new RangeError(`${name}: enter meson retardation as a fraction from 0 to 1.`)
    } else if (group.retardation !== null) throw new RangeError(`${name}: only meson hits use retardation.`)
    if (group.weapon !== undefined && group.weapon !== null && (typeof group.weapon !== 'string' || !SALVO_WEAPON_LABELS[group.family].includes(group.weapon))) throw new RangeError(`${name}: choose a supported weapon label.`)
  }

  return planTrials(stateOf({ width, thickness: minLayers, noArmour: false, damage: [], shields, sizeHS: null }), groups, fromString(recharge))
}

export function * prepareArmourTrials({ initial, hits, bypass, electronicBypass = 0 }, patterns, pace, checkpoint) {
  const { width } = initial
  const working = new Float64Array(width)
  const intact = !initial.depths.some(Boolean)

  for (const hit of hits) {
    if (hit.pattern) continue
    const key = `${hit.points}:${hit.spread}`

    if (!patterns.has(key)) patterns.set(key, yield * patternOf(hit.points, hit.spread, pace, checkpoint))
    hit.pattern = patterns.get(key)
  }

  return (draw, thickness = initial.thickness) => {
    let breached = false
    let penetration = 0
    if (intact) working.fill(0)
    else working.set(initial.depths)
    for (let index = 0; index < hits.length; index++) {
      const { pattern, complement } = hits[index]
      let column = Math.floor(draw(index, 0) * width)

      for (const points of pattern) {
        const remaining = thickness - working[column]
        const roll = complement === null ? null : 1 + Math.floor(draw(index, 1) * 1000)
        const passed = penetrationOf(points, remaining, complement, roll)

        penetration += passed
        working[column] += points - passed
        if (remaining > 0 && working[column] === thickness) breached = true
        column = column + 1 === width ? 0 : column + 1
      }
    }

    return { breached, penetration, bypass, electronicBypass }
  }
}

export const replayArmour = (scenario) => {
  let hitIndex = null

  try {
    if (!isRecord(scenario) || !isRecord(scenario.target)) throw new RangeError('Choose a target or enter an armour grid.')
    const { target, shots } = scenario
    const initial = stateOf(target)

    if (!Array.isArray(shots) || shots.length > MAX_SHOTS) throw new RangeError('Supply a sequence of at most 100 hits.')

    const depths = initial.depths.slice()
    const size = initial.sizeHS === null ? null : fromString(initial.sizeHS)
    if (size && !positive(size)) throw new RangeError('Hull size is below the supported precision.')

    const rows = []
    let shield = initial.shields === null ? null : fromString(initial.shields)
    let breached = initial.breached

    for (const [index, shot] of shots.entries()) {
      hitIndex = index
      const hit = hitOf(shot, initial, depths, shield, size)

      shield = hit.shield
      breached += hit.row.newBreaches
      rows.push(hit.row)
    }

    return { ok: true, model: MODEL, initial, final: { depths, shields: shield === null ? null : toNumber(shield), breached }, rows }
  } catch (error) {
    if (!(error instanceof RangeError)) throw error
    return { ok: false, hitIndex, reason: error.message }
  }
}

export { shieldStep, patternOf, penetrationOf }
