import { arrivalSeconds } from './attack-flight'
import { missileControlReach, missileTotalRange } from './attack-launch'
import { capacity, distance, known, partOf, position, sameControl } from './attack-state'
import { divide, floor, fromDouble, multiply, toInteger } from './decimal'

const bands = [[60, 5], [200, 10], [400, 20], [1200, 60], [3600, 120], [10800, 360], [28800, 900], [86400, 1800], [432000, 7200], [Infinity, 21600]]
const auto = (length) => bands.find(([ceiling]) => length <= ceiling)[1]
const multiple = (length, step) => Math.floor(length / step) * step

const inReach = (ctx, a, control, slots) => {
  const { TargetType: type, TargetID: id } = control
  const target = type === 1 ? ctx.ships.find((other) => other.id === id && !other.ship.Destroyed) : type === 3 && ctx.salvos.find((s) => s.id === id)
  if (!target) return false
  const range = distance(position(a), type === 1 ? position(target) : target)
  const fc = partOf(a, control.FCTypeID)?.design
  const limit = fc?.ComponentTypeID === 25 ? missileControlReach(ctx, fc, type, target) : known(ctx, fc?.ComponentValue, 'control-range')
  if (!limit || range > limit) return false
  for (const { WeaponID, WeaponNum } of slots) {
    const design = partOf(a, WeaponID)?.design
    if (!design) ctx.stop('unknown-weapon', { actor: a.id, weapon: WeaponID })
    const choice = a.chosen.find((row) => row.WeaponID === WeaponID && row.WeaponNum === WeaponNum)
    if (choice) {
      const missile = a.missiles.find((row) => row.MissileID === choice.MissileID)
      if (!missile) ctx.stop('launch-design', { actor: a.id, design: choice.MissileID })
      const reach = missileTotalRange(ctx, a, missile)
      if (reach && range <= reach) return true
    } else if (design.ComponentTypeID !== 22) {
      const reach = known(ctx, design.MaxWeaponRange, 'weapon-range') || toInteger(floor(multiply(fromDouble(known(ctx, design.DamageOutput, 'weapon-output')), fromDouble(known(ctx, design.RangeModifier, 'range-modifier')))))
      if (reach && range <= reach) return true
    }
  }

  return false
}

// The clock tests individual recharges before the shared power allocation. It can shorten an increment even when no shot follows.
const openFireLength = (ctx, requested) => {
  let length = requested
  const groups = new Map()
  for (const a of ctx.ships) {
    if (a.ship.Destroyed || a.ship.MothershipID || a.ship.FireDelay || !a.controls.some((row) => row.OpenFire)) continue
    let group
    if (a.rules.NPR && a.shipClass.MissileType === 4) {
      let rounds = 0
      for (const row of a.stock) {
        const missile = a.missiles.find((design) => design.MissileID === row.MissileID)
        if (!known(ctx, missile?.ShipDecoy, 'launch-design')) rounds += known(ctx, row.Amount, 'launch-stock')
      }
      if (!rounds || rounds < a.assignments.filter((row) => {
        const design = partOf(a, row.WeaponID)?.design

        return design?.ComponentTypeID === 22 && design.ComponentValue > 3
      }).length) continue
      group = `${a.ship.RaceID}:${a.fleet.SystemID}:${a.fleet.Xcor}:${a.fleet.Ycor}`
      if (!groups.has(group)) groups.set(group, 0)
    }
    for (const control of a.controls) {
      if (!control.OpenFire) continue
      const slots = a.assignments.filter((row) => sameControl(row, control))
      if (!slots.length || !inReach(ctx, a, control, slots)) continue
      for (const { WeaponID, WeaponNum } of slots) {
        const row = a.recharges.find((item) => item.WeaponID === WeaponID && item.WeaponNumber === WeaponNum)
        if (!row) {
          if (!group) return 5
          if (!groups.get(group)) groups.set(group, 5)
          continue
        }
        const design = partOf(a, WeaponID).design
        const remaining = known(ctx, row.RechargeRemaining, 'remaining-charge')
        if (design.ComponentTypeID === 22) {
          if (group) groups.set(group, Math.max(groups.get(group), remaining))
          else length = Math.min(length, Math.trunc(remaining))
        } else {
          if (design.ComponentTypeID === 45) return 5
          const output = capacity(ctx, a, 18)
          if (!output) continue
          const rate = Math.min(output, known(ctx, design.RechargeRate, 'beam-recharge-rate'))
          if (rate <= 0) ctx.stop('beam-recharge-rate')
          length = Math.min(length, toInteger(floor(multiply(divide(fromDouble(remaining), fromDouble(rate)), fromDouble(5)))))
        }
        if (length <= 5) return 5
      }
    }
  }
  if (groups.size) {
    const latest = Math.min(...groups.values())
    if (latest > 0) length = Math.min(length, Math.trunc(latest))
  }

  return length
}

export const planIncrement = (ctx, { seconds, subPulse = 0, oneSecond, nextOrder, boardingClock }) => {
  if (!Number.isSafeInteger(seconds) || seconds < 1 || !Number.isSafeInteger(subPulse) || subPulse < 0) ctx.stop('increment-length')
  const automatic = !subPulse || Math.trunc(seconds / subPulse) > 500
  ctx.seconds = automatic ? auto(seconds) : Math.min(subPulse, seconds)
  let planned = automatic ? multiple(seconds, ctx.seconds) : seconds
  const shorten = (limit) => {
    if (limit > 0 && limit < planned) {
      ctx.seconds = auto(limit)
      planned = multiple(limit, ctx.seconds)
    }
  }
  if (nextOrder != null) shorten(known(ctx, nextOrder, 'order-boundary'))
  if (planned > 5) shorten(openFireLength(ctx, planned))
  if (planned > 5 && boardingClock != null) shorten(Math.max(5, 60 - known(ctx, boardingClock, 'boarding-clock')))
  if (planned > 120) {
    let next = planned
    for (const salvo of ctx.salvos) {
      const predicted = arrivalSeconds(ctx, salvo)
      if (predicted > 0) next = Math.min(next, predicted)
    }
    shorten(Math.trunc(next))
  }
  ctx.planned = Math.max(5, planned)
  if (ctx.planned === 5 && (oneSecond ?? (ctx.ships[0]?.rules.OneSecondSubPulse === 1))) ctx.seconds = 1
  ctx.elapsed = 0
  ctx.emit('increment-planned', { requested: seconds, planned: ctx.planned, subPulse: ctx.seconds })
}
