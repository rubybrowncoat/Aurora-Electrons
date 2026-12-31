import { installedCapacity, known, partOf } from './attack-state'
import { add, divide, fromDouble, greater, less, multiply, subtract, toNumber } from './decimal'

const ONE = fromDouble(1)
const TWO = fromDouble(2)
const SMALL_SHIP = fromDouble(20)

const skill = (ctx, a, post) => {
  if (!a.officers) ctx.stop('unknown-officers', { actor: a.id })
  const officer = a.officers.find((row) => known(ctx, row.CommandType, 'unknown-post') === post)
  if (!officer) return ONE
  if (!officer.bonuses) ctx.stop('unknown-officer-bonuses', { actor: a.id, post })
  const bonus = officer.bonuses.find((row) => known(ctx, row.BonusID, 'unknown-bonus') === 28)

  return bonus ? fromDouble(known(ctx, bonus.BonusValue, 'unknown-engineering')) : ONE
}

// Explosion checks use the chief's own skill even after the loss of Main Engineering.
export const chiefEngineering = (ctx, a) => skill(ctx, a, 9)

export const engineeringDecimal = (ctx, a) => {
  if (!a.components) ctx.stop('unknown-components', { actor: a.id })
  const station = partOf(a, 65737)
  const chief = station && known(ctx, station.working, 'unknown-main-engineering') > 0 ? chiefEngineering(ctx, a) : ONE
  const small = !greater(fromDouble(known(ctx, a.shipClass.Size, 'unknown-ship-size')), SMALL_SHIP)
  if (!small && less(installedCapacity(ctx, a, 10), ONE)) return chief
  const captain = skill(ctx, a, 1)

  return multiply(chief, small ? captain : add(ONE, divide(subtract(captain, ONE), TWO)))
}

export const engineering = (ctx, a) => toNumber(engineeringDecimal(ctx, a))
