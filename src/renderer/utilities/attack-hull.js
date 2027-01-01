import { shieldStep, patternOf, penetrationOf } from './armour-replay'
import { penetrate } from './attack-internal'
import { known } from './attack-state'
import { add, compare, divide, floor, fromString, multiply, positive, subtract, toDouble, toInteger, toNumber } from './decimal'

const ONE = fromString(1)
const FIVE = fromString(5)
const TEN = fromString(10)
const FIFTY = fromString(50)
const HUNDRED = fromString(100)
const THOUSAND = fromString(1000)

const spreadOf = (ctx, weapon, missile, special) => {
  if (!weapon) return missile && known(ctx, missile.LaserWarhead, 'laser-warhead') > 0 ? 3 : 1
  if (special === 3) return 0
  const type = known(ctx, weapon.ComponentTypeID, 'weapon-type')
  if (type === 15) return 3
  if (type === 35 || (type === 30 && special === 0)) return 2

  return 1
}

const intensityBonus = (ctx, actor, overflow, size) => {
  const intensity = multiply(THOUSAND, divide(overflow, size))
  if (compare(intensity, FIFTY) < 0) return 0
  const roll = ctx.roll(1000, 'hull-intensity', { actor, threshold: toNumber(intensity) })
  if (compare(fromString(roll), intensity) >= 0) return 0
  const fifth = divide(overflow, FIVE)
  const whole = floor(fifth)
  const threshold = toInteger(floor(multiply(subtract(fifth, whole), HUNDRED)))
  const roundUp = ctx.roll(100, 'hull-round', { actor, threshold }) <= threshold

  return ctx.roll(toInteger(whole) + Number(roundUp), 'hull-bonus', { actor })
}

const distribution = (ctx, points, spread) => {
  const pattern = patternOf(points, spread, { expired: () => true })
  while (true) {
    let step
    try {
      step = pattern.next()
    } catch (error) {
      if (!(error instanceof RangeError)) throw error
      ctx.stop('armour-pattern', { points, spread })
    }
    if (step.done) return step.value
    ctx.check()
  }
}

const damageAt = (ctx, a, column) => {
  if (!a.damage) ctx.stop('armour-damage', { actor: a.id })
  const row = a.damage.find((entry) => entry.column === column)
  if (row) known(ctx, row.depth, 'armour-depth')

  return row
}

const strikeArmour = (ctx, a, result, weapon, missile, special) => {
  const actor = a.id
  const width = known(ctx, a.shipClass?.ArmourWidth, 'armour-width')
  if (width < 1) ctx.stop('armour-width', { actor })
  const points = result.armourPoints
  const pattern = points ? distribution(ctx, points, spreadOf(ctx, weapon, missile, special)) : []
  let column = ctx.roll(width, 'hull-column', { actor })
  let peak = 0
  result.column = column
  for (const value of pattern) {
    if (value > peak) {
      peak = value
      result.peakColumn = column
    }
    const thickness = known(ctx, a.shipClass.ArmourThickness, 'armour-thickness')
    const row = damageAt(ctx, a, column)
    const before = row ? row.depth : 0
    const remaining = thickness - before
    if (remaining < 0) ctx.stop('armour-depth', { actor, column })
    const retardation = remaining && weapon ? known(ctx, weapon.ArmourRetardation, 'armour-retardation') : 0
    const complement = retardation > 0 ? toDouble(subtract(ONE, fromString(retardation))) : null
    const roll = complement === null ? null : ctx.roll(1000, 'hull-retardation', { actor, column, threshold: Math.trunc(1000 * complement ** remaining) })
    const passed = penetrationOf(value, remaining, complement, roll)
    const absorbed = (complement === null ? value : 1) - passed
    const after = before + absorbed
    if (row) row.depth = after
    else a.damage.push({ column, depth: after })
    result.penetration += passed
    result.absorbed += absorbed
    if (remaining && after === thickness) result.newBreaches++
    ctx.emit('hull-visit', { actor, column, points: value, before, after, absorbed, penetration: passed, unresolved: value - absorbed - passed })
    column = column === width ? 1 : column + 1
  }
}

const queueAcid = (ctx, a, column, remaining) => {
  if (!a.acid) ctx.stop('acid-rows', { actor: a.id })
  const interval = Math.max(5, 5 * Math.ceil(Math.trunc(120 / remaining) / 5))
  a.acid.push({ GameID: a.ship.GameID, TargetShipID: a.id, ArmourColumn: column, RemainingDamage: remaining, PointOfDamageTime: interval, LastDamageTime: ctx.now, BurnOrder: ++ctx.burnSequence })
  ctx.emit('hull-acid-start', { actor: a.id, column, remaining, interval })
}

export const applyHit = (ctx, a, record) => {
  const { weapon, missile } = record
  const inside = Boolean(record.internal || record.collateral || record.acid)
  const actor = a.id
  if (!weapon && !missile && !inside && !record.ram && !record.antiAir) ctx.stop('impact-profile', { actor })
  const damage = known(ctx, record.damage, 'impact-damage')
  const electronic = Boolean(weapon && known(ctx, weapon.ElectronicOnly, 'electronic-only'))
  const ignoresShields = inside || Boolean(weapon && known(ctx, weapon.IgnoreShields, 'ignore-shields'))
  const shield = ignoresShields ? null : fromString(known(ctx, a.ship.CurrentShieldStrength, 'shield-strength'))
  const step = shieldStep(damage, shield, { ignoresShields, electronic })
  const stopped = !ignoresShields && positive(shield) && !positive(step.overflow)
  const result = { actor, source: record.actor, weapon: weapon?.SDComponentID, missileType: missile?.MissileID, damage, electronic, shieldSpent: toNumber(step.spent), overflow: toNumber(step.overflow), grade: 0, armourPoints: toInteger(floor(step.overflow)), intensityBonus: 0, column: null, peakColumn: 0, absorbed: 0, newBreaches: 0, penetration: 0, bypass: 0, inward: 0, destroyed: false, outcome: 'shield' }
  if (!ignoresShields) {
    a.ship.CurrentShieldStrength = toNumber(step.shield)
    ctx.emit('hull-shields', { actor, damage, electronic, spent: result.shieldSpent, remaining: a.ship.CurrentShieldStrength, overflow: result.overflow })
  }
  if (!stopped) {
    if (positive(step.overflow)) {
      const size = fromString(known(ctx, a.shipClass?.Size, 'ship-size'))
      if (!positive(size)) ctx.stop('ship-size', { actor })
      if (!electronic) result.intensityBonus = intensityBonus(ctx, actor, step.overflow, size)
      const grade = multiply(step.overflow, divide(HUNDRED, size))
      const earned = known(ctx, a.shipClass.Commercial, 'commercial') ? divide(grade, TEN) : grade
      result.grade = toNumber(earned)
      a.ship.GradePoints = toNumber(add(fromString(known(ctx, a.ship.GradePoints, 'grade-points')), earned))
    }
    const special = weapon ? known(ctx, weapon.SpecialFunction, 'weapon-special') : 0
    const bypass = inside || (weapon && known(ctx, weapon.IgnoreArmour, 'ignore-armour')) || known(ctx, a.shipClass?.NoArmour, 'no-armour')
    if (bypass) result.bypass = result.armourPoints
    else strikeArmour(ctx, a, result, weapon, missile, special)
    result.inward = result.bypass + result.penetration + result.intensityBonus
    if (result.inward) {
      ctx.emit('hull-inward', { actor, electronic, penetration: result.penetration, bypass: result.bypass, intensityBonus: result.intensityBonus, inward: result.inward })
      penetrate(ctx, a, result.inward, electronic)
    }
    result.destroyed = Boolean(a.ship.Destroyed)
    result.outcome = result.destroyed ? 'destroyed' : result.inward ? 'penetration' : bypass ? 'none' : 'armour'
    if (special === 5 && !result.destroyed) {
      const remaining = Math.floor(damage) - toInteger(floor(step.spent))
      if (remaining > 0) queueAcid(ctx, a, result.peakColumn, remaining)
      else result.outcome = 'none'
    }
  }
  ctx.emit('hull-hit', result)

  return result
}

export const tickAcid = (ctx, a) => {
  if (a.ship.Destroyed) return
  const actor = a.id
  if (!a.acid) ctx.stop('acid-rows', { actor })
  let inward = 0
  let armour = 0
  let kept = 0
  for (const burn of a.acid) {
    ctx.check()
    const last = known(ctx, burn.LastDamageTime, 'acid-last')
    const interval = known(ctx, burn.PointOfDamageTime, 'acid-interval')
    if (compare(subtract(fromString(ctx.now), fromString(last)), fromString(interval)) < 0) {
      a.acid[kept++] = burn
      continue
    }
    const column = known(ctx, burn.ArmourColumn, 'acid-column')
    const remaining = known(ctx, burn.RemainingDamage, 'acid-remaining') - 1
    const row = column ? damageAt(ctx, a, column) : null
    const before = row?.depth ?? 0
    if (column) {
      if (!row) a.damage.push({ column, depth: 1 })
      else if (row.depth < known(ctx, a.shipClass?.ArmourThickness, 'armour-thickness')) {
        row.depth++
        armour++
      } else burn.ArmourColumn = 0
    }
    if (!burn.ArmourColumn) inward++
    burn.LastDamageTime = ctx.now
    burn.RemainingDamage = remaining
    if (remaining) a.acid[kept++] = burn
    ctx.emit('hull-acid-tick', { actor, column, before, after: burn.ArmourColumn ? before + 1 : before, inward: !burn.ArmourColumn, remaining, interval })
  }
  a.acid.length = kept
  if (armour || inward) ctx.hit({ actor: 0, targetId: actor, weapon: null, ground: null, missile: null, damage: inward, radiation: 0, chance: 100, rangeKm: 0, count: 1, acid: true })
}
