import { classifyAttackMount } from './attack-mounts'
import { capacity, distance, effectiveSpeed, jammer, known, partOf, position, racialTracking, readySlots, tactical, trackingBonus } from './attack-state'
import { ZERO, divide, floor, fromDouble, greater, less, minimum, multiply, positive, round, subtract, toInteger, toNumber } from './decimal'
import { carrierRate, weaponReach } from './weapon-readiness'

const ONE = fromDouble(1)
const HUNDRED = fromDouble(100)
// A carrier can leave a fraction of a second too small to retain beside the rest of the timer in a double.
const exactRemaining = Symbol('remaining')

const separation = (ctx, left, right) => {
  if (left.x == null || left.y == null || right.x == null || right.y == null) ctx.stop('direct-position')

  return known(ctx, distance(left, right), 'direct-range')
}

const carrierMultiplier = (ctx, a) => {
  if (a.hangarBonus != null) return known(ctx, a.hangarBonus, 'hangar-bonus')
  const carrier = ctx.ships.find((ship) => ship.id === a.ship.MothershipID && !ship.ship.Destroyed)
  if (!carrier?.officers) ctx.stop('carrier-operations', { actor: a.id })
  const officers = []
  for (const officer of carrier.officers) {
    if (officer.CommandType !== 1 && officer.CommandType !== 15) continue
    if (!officer.bonuses) ctx.stop('carrier-operations', { actor: carrier.id })
    const bonus = officer.bonuses.find((row) => row.BonusID === 7)
    if (bonus) officers.push({ CommandType: officer.CommandType, Bonus: known(ctx, bonus.BonusValue, 'carrier-operations') })
  }
  if (!officers.length) return 1
  if (!carrier.components || carrier.components.some((part) => (part.id === 65740 || part.design?.ComponentTypeID === 10) && part.working == null)) ctx.stop('carrier-components', { actor: carrier.id })

  return known(ctx, carrierRate({ size: carrier.shipClass.Size, parts: carrier.components, officers }), 'carrier-operations')
}

const transferAvailable = (ctx, a) => {
  if (a.transfer) return true
  for (const other of ctx.ships) {
    if (other.ship.Destroyed || other.ship.RaceID !== a.ship.RaceID || other.fleet.SystemID !== a.fleet.SystemID) continue
    const hub = other.components && partOf(other, 65776)
    if (hub && known(ctx, hub.working, 'transfer-hub') > 0 && separation(ctx, position(a), position(other)) === 0) return true
  }
  if (a.transfer == null) ctx.stop('ordnance-transfer', { actor: a.id })

  return false
}

const rechargeShip = (ctx, a) => {
  if (!a.recharges) ctx.stop('weapon-recharges', { actor: a.id })
  if (!a.recharges.length) return
  const queue = a.recharges.map((row) => {
    ctx.check()
    const design = partOf(a, row.WeaponID)?.design
    const type = known(ctx, design?.ComponentTypeID, 'recharge-design')
    const launcher = type === 22 || type === 71

    return { row, design, launcher, power: launcher ? design.PowerRequirement ?? 0 : known(ctx, design.PowerRequirement, 'weapon-power') }
  })
  queue.sort((left, right) => left.power - right.power)
  const cycles = fromDouble(ctx.planned / 5)
  let budget
  let hangar
  let transfer
  let kept = 0
  for (const { row, design, launcher } of queue) {
    const owing = row[exactRemaining] || fromDouble(known(ctx, row.RechargeRemaining, 'remaining-charge'))
    let gain = ZERO
    if (positive(owing)) {
      if (launcher) {
        if (known(ctx, a.ship.MothershipID, 'mothership')) {
          if (!hangar) hangar = divide(fromDouble(ctx.planned), divide(ONE, fromDouble(carrierMultiplier(ctx, a))))
          gain = hangar
        } else if (known(ctx, design.HangarReloadOnly, 'hangar-only')) {
          if (transfer == null) transfer = transferAvailable(ctx, a)
          if (transfer) gain = fromDouble(ctx.planned / 10)
        } else gain = fromDouble(ctx.planned)
      } else {
        if (!budget) budget = multiply(fromDouble(capacity(ctx, a, 18)), cycles)
        if (positive(budget)) {
          gain = minimum(budget, multiply(fromDouble(known(ctx, design.RechargeRate, 'beam-recharge-rate')), cycles))
          budget = subtract(budget, minimum(owing, gain))
        }
      }
    }
    const remaining = greater(owing, gain) ? subtract(owing, gain) : ZERO
    if (positive(remaining)) {
      if (positive(gain) && a.rules.NPR && design.ComponentTypeID === 22 && a.shipClass.MissileType === 4) a.missileSync = true
      row.RechargeRemaining = toNumber(remaining)
      if (remaining.s > 0) row[exactRemaining] = remaining
      else delete row[exactRemaining]
      a.recharges[kept++] = row
    }
    ctx.emit('direct-recharge', { actor: a.id, weapon: row.WeaponID, slot: row.WeaponNumber, seconds: launcher, previous: toNumber(owing), remaining: toNumber(remaining) })
  }
  a.recharges.length = kept
}

export const beginFireIncrement = (ctx) => {
  for (const salvo of ctx.salvos) salvo.resolved = false
  for (const g of ctx.ground) {
    if (!g.timers) ctx.stop('ground-timers', { ground: g.id })
    let kept = 0
    for (const timer of g.timers) {
      const remaining = known(ctx, timer, 'ground-timer') - ctx.planned
      if (remaining > 0) g.timers[kept++] = remaining
      ctx.emit('direct-ground-recharge', { ground: g.id, previous: timer, remaining: Math.max(remaining, 0) })
    }
    g.timers.length = kept
  }
  for (const a of ctx.ships) {
    if (a.ship.Destroyed) continue
    a.ciws.clear()
    rechargeShip(ctx, a)
  }
}

export const startRecharge = (a, slot, amount) => {
  a.recharges.push({ ShipID: a.id, WeaponID: slot.design.SDComponentID, WeaponNumber: slot.assignment.WeaponNum, RechargeRemaining: amount })
}

export const maintenance = (ctx, a, slot) => {
  if (a.rules?.NoOverhauls === 1 || a.rules?.SpecialNPRID > 0) return true
  known(ctx, a.rules?.NoOverhauls, 'maintenance-rule')
  known(ctx, a.rules?.SpecialNPRID, 'special-race')
  const details = { actor: a.id, weapon: slot.design.SDComponentID, slot: slot.assignment.WeaponNum }
  if (ctx.roll(50, 'direct-maintenance', details) !== 5) return true
  const cost = fromDouble(known(ctx, slot.design.Cost, 'maintenance-cost'))
  const stock = fromDouble(known(ctx, a.ship.CurrentMaintSupplies, 'maintenance-supplies'))
  if (less(stock, cost)) {
    ctx.loseMount(a, slot.part)
    ctx.emit('direct-maintenance-loss', { ...details, cost: slot.design.Cost, remaining: a.ship.CurrentMaintSupplies })

    return false
  }
  a.ship.CurrentMaintSupplies = toNumber(subtract(stock, cost))
  ctx.emit('direct-maintenance-repair', { ...details, spent: slot.design.Cost, remaining: a.ship.CurrentMaintSupplies })

  return true
}

const reach = (ctx, design) => {
  if (classifyAttackMount(design).shipAttack !== true) ctx.stop('direct-weapon', { weapon: design?.SDComponentID })
  if (known(ctx, design.MaxWeaponRange, 'weapon-range') > 0) return design.MaxWeaponRange
  if (known(ctx, design.DamageOutput, 'weapon-output') <= 0) return 0
  const modifier = known(ctx, design.RangeModifier, 'range-modifier')
  if (Number.isInteger(modifier)) return weaponReach(design)

  return toInteger(floor(multiply(fromDouble(design.DamageOutput), fromDouble(modifier))))
}

export const damageAtRange = (ctx, design, rangeKm) => {
  const range = Math.trunc(known(ctx, rangeKm, 'damage-range'))
  const output = known(ctx, design.DamageOutput, 'weapon-output')
  if (known(ctx, design.MaxWeaponRange, 'weapon-range') > 0) return range > design.MaxWeaponRange ? 0 : output
  const modifier = known(ctx, design.RangeModifier, 'range-modifier')
  if (modifier === 0) return 1
  if (range <= modifier) return output

  return toInteger(floor(divide(fromDouble(output), divide(fromDouble(range), fromDouble(modifier)))))
}

const boosted = (tracking, bonus) => bonus === 1 ? tracking : toInteger(round(multiply(fromDouble(tracking), fromDouble(bonus)), 0))

export const accuracy = (ctx, a, design, controlDesign, speed, rangeKm, bonus = 1, jamming = 1) => {
  const range = known(ctx, controlDesign.ComponentValue, 'control-range')
  if (rangeKm >= range) return 0
  const mountSpeed = known(ctx, design.TrackingSpeed, 'weapon-tracking') || Math.max(racialTracking(ctx, a), effectiveSpeed(ctx, a))
  const tracking = boosted(Math.min(mountSpeed, known(ctx, controlDesign.TrackingSpeed, 'control-tracking')), bonus)
  known(ctx, speed, 'target-speed')
  let fraction = 1 - rangeKm / range
  if (speed > tracking) fraction *= tracking / speed
  let chance = fraction * 100 * jamming
  const modifier = known(ctx, design.WeaponToHitModifier, 'weapon-accuracy')
  if (modifier > 0 && modifier < 1) chance *= modifier

  return chance > 0 ? chance * tactical(ctx, a) * 100 : 0
}

export const groundChance = (ctx, g, speed, rangeKm, bonus = 1, jamming = 1) => {
  const range = known(ctx, g.controlRangeKm, 'ground-control-range')
  if (rangeKm >= range) return 0
  known(ctx, speed, 'ground-target-speed')
  let chance = (1 - rangeKm / range) * 100
  const tracking = boosted(known(ctx, g.tracking, 'ground-tracking'), bonus)
  if (speed > tracking) chance *= tracking / speed
  chance *= jamming

  return chance > 0 ? chance * known(ctx, g.offence, 'ground-offence') * toNumber(divide(fromDouble(known(ctx, g.morale, 'ground-morale')), HUNDRED)) : 0
}

const jamFactor = (ctx, target, eccm) => {
  const strength = Math.trunc(jammer(ctx, target, 194))

  return strength ? 0.75 ** Math.max(0, strength - Math.trunc(known(ctx, eccm, 'control-eccm'))) : 1
}

const burst = (ctx, details, shots, sides, chance) => {
  let hits = 0
  for (let shot = 1; shot <= shots; shot++) {
    const roll = ctx.roll(sides, 'direct-shot', { ...details, shot, chance })
    if (roll <= chance) hits++
    ctx.emit(roll <= chance ? 'direct-hit' : 'direct-miss', { ...details, shot, roll, chance })
  }

  return hits
}

const shipHold = (ctx, a) => {
  if (known(ctx, a.ship.MothershipID, 'mothership')) return 'docked'
  if (known(ctx, a.ship.FireDelay, 'fire-delay')) return 'fire-delay'
  if (!known(ctx, a.ship.SyncFire, 'sync-fire')) return null
  for (const other of ctx.ships) {
    if (other === a || other.ship.Destroyed || other.ship.RaceID !== a.ship.RaceID || known(ctx, other.ship.FleetID, 'sync-fleet') !== known(ctx, a.ship.FleetID, 'sync-fleet')) continue
    if (known(ctx, other.ship.SyncFire, 'sync-fire') && known(ctx, other.ship.FireDelay, 'fire-delay') > 0) return 'sync-fire'
  }

  return null
}

const fireShip = (ctx, a) => {
  if (!a.controls) ctx.stop('fire-controls', { actor: a.id })
  let hold
  // A non-operational target leaves the previous speed in use. A salvo likewise leaves the ship jammer multiplier in use.
  let speed = 0
  let jamming = 1
  for (const control of a.controls) {
    const fc = partOf(a, control.FCTypeID)
    if (known(ctx, fc?.design?.ComponentTypeID, 'control-design') !== 19) continue
    const order = { actor: a.id, control: control.FCTypeID, controlSlot: control.FCNum, targetType: control.TargetType, targetId: control.TargetID }
    if (!known(ctx, control.OpenFire, 'open-fire') || known(ctx, control.FiredThisPhase, 'fired-this-phase') || known(ctx, control.TargetID, 'target-id') <= 0) {
      ctx.emit('direct-unfired', { ...order, reason: !control.OpenFire ? 'closed' : control.FiredThisPhase ? 'already-fired' : 'no-target' })
      continue
    }
    if (hold === undefined) hold = shipHold(ctx, a)
    if (hold || known(ctx, fc.working, 'control-working') < 1) {
      ctx.emit('direct-blocked', { ...order, reason: hold || 'damaged-control' })
      continue
    }
    if (!a.assignments || !a.recharges) ctx.stop('direct-assignments', order)
    const slots = readySlots(ctx, a, control)
    if (!slots.length) {
      ctx.emit('direct-blocked', { ...order, reason: 'no-ready-mount' })
      continue
    }
    const type = known(ctx, control.TargetType, 'target-type')
    const salvo = type === 3 && ctx.salvos.find((s) => s.id === control.TargetID)
    const target = type === 1 && ctx.ships.find((s) => s.id === control.TargetID && !s.ship.Destroyed)
    if (!target && !salvo) {
      ctx.emit('direct-blocked', { ...order, reason: type === 1 || type === 3 ? 'lost-target' : 'not-ship-or-salvo' })
      continue
    }
    const rangeKm = separation(ctx, position(a), salvo || position(target))
    const limit = Math.trunc(known(ctx, fc.design.ComponentValue, 'control-range'))
    let bonus = 1
    if (salvo) {
      speed = known(ctx, salvo.speed, 'salvo-speed')
      if (!salvo.contacts) ctx.stop('salvo-contacts', order)
      bonus = trackingBonus(ctx, a, salvo)
    } else {
      jamming = jamFactor(ctx, target, fc.design.ECCM)
      if (target.operational == null) ctx.stop('target-operational', order)
      if (target.operational) speed = effectiveSpeed(ctx, target)
    }
    for (const slot of slots) slot.reach = reach(ctx, slot.design)
    slots.sort((left, right) => right.reach - left.reach)
    for (const slot of slots) {
      const { design, assignment } = slot
      const details = { ...order, weapon: design.SDComponentID, slot: assignment.WeaponNum, rangeKm }
      if (assignment.WeaponNum > slot.part.working) {
        ctx.emit('direct-blocked', { ...details, reason: 'lost-mount' })
        continue
      }
      if (rangeKm > Math.min(limit, slot.reach)) {
        ctx.emit('direct-blocked', { ...details, reason: 'range', reach: slot.reach, limit })
        continue
      }
      const chance = accuracy(ctx, a, design, fc.design, Math.trunc(speed), rangeKm, bonus, jamming)
      if (chance <= 0) {
        ctx.emit('direct-unfired', { ...details, reason: 'zero-chance', chance })
        continue
      }
      if (!maintenance(ctx, a, slot)) continue
      const power = known(ctx, design.PowerRequirement, 'weapon-power')
      const shots = known(ctx, design.NumberOfShots, 'projectile-count')
      startRecharge(a, slot, power)
      control.FiredThisPhase = 1
      ctx.emit('direct-fired', { ...details, power, shots, chance, speed: Math.trunc(speed), bonus, jamming })
      const count = burst(ctx, details, shots, 10000, chance)
      if (!count) continue
      if (salvo) ctx.salvoHit({ actor: a.id, salvo, count, weapon: design })
      else ctx.hit({ actor: a.id, targetId: target.id, weapon: design, ground: null, missile: null, damage: damageAtRange(ctx, design, rangeKm), radiation: 0, chance, rangeKm, count })
    }
  }
}

const fireGround = (ctx, g) => {
  const selection = known(ctx, g.selection, 'ground-selection')
  if (selection < 1 || selection > 6) return
  const order = { ground: g.id, targetId: g.targetId }
  const blocked = (reason) => ctx.emit('direct-blocked', { ...order, reason })
  if (!g.timers) ctx.stop('ground-timers', order)
  const ready = known(ctx, g.units, 'ground-units') - g.timers.length
  if (ready <= 0) return blocked('no-ready-mount')
  if (g.atPopulation === false || g.active === false || g.hostile === false) return blocked('no-ground-contact')
  if (g.atPopulation == null || g.active == null || g.hostile == null) ctx.stop('ground-contact', order)
  const targetId = known(ctx, g.targetId, 'ground-target')
  const target = ctx.ships.find((s) => s.id === targetId && !s.ship.Destroyed)
  if (!target || known(ctx, target.fleet.SystemID, 'target-system') !== known(ctx, g.systemId, 'ground-system') || known(ctx, target.ship.MothershipID, 'mothership')) return blocked('ground-target-unavailable')
  const limit = known(ctx, g.rangeKm, 'ground-weapon-range')
  if (known(ctx, g.contactRangeKm, 'ground-contact-range') > limit) return blocked('ground-contact-range')
  const rangeKm = separation(ctx, g, position(target))
  if (rangeKm > limit) return blocked('ground-range')
  const weapon = g.design
  if (classifyAttackMount(weapon).shipAttack !== true) ctx.stop('ground-weapon', order)
  const jamming = jamFactor(ctx, target, g.eccm)
  const speed = known(ctx, target.fleet.Speed, 'ground-target-speed')
  const chance = groundChance(ctx, g, speed, rangeKm, 1, jamming)
  const damage = damageAtRange(ctx, weapon, rangeKm)
  const shots = known(ctx, weapon.NumberOfShots, 'projectile-count')
  const timer = known(ctx, g.rechargeTime, 'ground-recharge-time')
  // With a single designated ship each new firing group comes back to the same target.
  for (let mount = 1; mount <= ready; mount++) {
    const details = { ...order, weapon: weapon.SDComponentID, mount, rangeKm }
    g.timers.push(timer)
    ctx.emit('direct-ground-fired', { ...details, timer, shots, chance, speed, jamming })
    const count = burst(ctx, details, shots, 100, chance)
    if (count) ctx.hit({ actor: 0, targetId, weapon, ground: g.id, missile: null, damage, radiation: 0, chance, rangeKm, count })
  }
}

export const fireDirect = (ctx) => {
  for (const a of ctx.ships) {
    if (!known(ctx, a.ship.Destroyed, 'ship-status')) fireShip(ctx, a)
  }
  for (const g of ctx.ground) fireGround(ctx, g)
}
