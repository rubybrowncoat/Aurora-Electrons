import { accuracy, groundChance, maintenance, startRecharge } from './attack-direct'
import { missileChance } from './attack-flight'
import { crossSection, distance, jammer, known, partOf, position, readySlots, sameControl, tactical } from './attack-state'
import { ZERO, add, ceilRatio, divide, floor, fromDouble, less, multiply, subtract, toInteger, toNumber } from './decimal'

const ONE = fromDouble(1)

const mount = (ctx, actor, id, number) => {
  const part = partOf(actor, id)
  if (!part || !part.design) ctx.stop('launch-component', { actor: actor.id, weapon: id })

  return known(ctx, number, 'launch-slot') <= known(ctx, part.working, 'launch-working') ? part : null
}

// A surviving control keeps its old number even when the lower-numbered copy is lost.
const controlPart = (ctx, actor, control) => {
  let count = 0
  for (const row of actor.controls) {
    if (row.FCTypeID === control.FCTypeID) count++
    if (row === control) break
  }

  return mount(ctx, actor, control.FCTypeID, count)
}

const selected = (ctx, actor, { WeaponID, WeaponNum }) => {
  if (!actor.chosen) ctx.stop('launch-selection', { actor: actor.id })
  const choice = actor.chosen.find((row) => row.WeaponID === WeaponID && row.WeaponNum === WeaponNum)
  if (!choice) return null
  const missile = actor.missiles?.find((row) => row.MissileID === choice.MissileID)
  if (!missile) ctx.stop('launch-design', { actor: actor.id, design: choice.MissileID })

  return missile
}

const takeRound = (ctx, actor, missile, details) => {
  if (!actor.stock) ctx.stop('launch-stock', details)
  const index = actor.stock.findIndex((row) => row.MissileID === missile.MissileID)
  if (index < 0) return false
  const row = actor.stock[index]
  const available = known(ctx, row.Amount, 'launch-stock') > 0
  if (available) row.Amount--
  if (!row.Amount) actor.stock.splice(index, 1)
  if (available) ctx.emit('launch-spent', { ...details, remaining: row.Amount })

  return available
}

const detonation = (ctx, actor, missile) => {
  const max = known(ctx, missile.MaxDetonationRange, 'launch-detonation')
  if (max <= 0) return 0
  const key = `${actor.ship.RaceID}:${missile.MissileID}`
  const cached = ctx.designRanges.get(key)
  if ((cached?.time ?? 0) === ctx.now) return cached?.range ?? 0
  const min = known(ctx, missile.MinDetonationRange, 'launch-detonation')
  let range = max
  if (max > min) {
    const fraction = fromDouble(ctx.unit('launch-detonation', { actor: actor.id, design: missile.MissileID, min, max }))
    range = toNumber(add(fromDouble(min), multiply(fraction, subtract(fromDouble(max), fromDouble(min)))))
  }
  ctx.designRanges.set(key, { time: ctx.now, range })

  return range
}

const addMissile = (ctx, actor, control, missile, targetType, targetId, modifier) => {
  const existing = ctx.salvos.find((s) => s.origin === actor.id && s.launched === ctx.now && s.design.MissileID === missile.MissileID && s.targetId === targetId && (!control || (s.control && sameControl(s.control, control))))
  if (existing) {
    ctx.addRounds(existing, 1)

    return existing
  }

  return ctx.newSalvo({
    ...position(actor),
    origin: actor.id,
    control: control && { FCTypeID: control.FCTypeID, FCNum: control.FCNum },
    targetType,
    targetId,
    raceId: actor.ship.RaceID,
    systemId: actor.fleet.SystemID,
    design: missile,
    designs: actor.missiles,
    speed: Math.trunc(known(ctx, missile.Speed, 'launch-speed')),
    endurance: known(ctx, missile.Endurance, 'launch-endurance'),
    lurker: known(ctx, missile.Lurker, 'launch-lurker') === 1,
    modifier: modifier === 0 ? 1 : modifier,
    detonation: detonation(ctx, actor, missile),
  }, 1)
}

// A child already processed contributes its total range. A later one contributes only its own range.
export const missileTotalRange = (ctx, actor, missile) => {
  let range = known(ctx, missile.MaxRange, 'launch-range')
  let index = actor.missiles.indexOf(missile)
  while (known(ctx, missile.SecondStageID, 'launch-stage') > 0) {
    ctx.check()
    const child = actor.missiles.findIndex((row) => row.MissileID === missile.SecondStageID)
    if (child < 0) ctx.stop('launch-stage', { actor: actor.id, design: missile.SecondStageID })
    missile = actor.missiles[child]
    range += known(ctx, missile.MaxRange, 'launch-range')
    if (child >= index) break
    index = child
  }

  return range
}

const blocked = (ctx, details, reason) => {
  ctx.emit('launch-blocked', { ...details, reason })

  return false
}

const launch = (ctx, actor, control, slot, missile, order) => {
  const { path, targetType, targetId, rangeKm, target } = order
  const { design, assignment } = slot
  const details = { actor: actor.id, path, targetType, targetId, rangeKm, control: control?.FCTypeID, controlSlot: control?.FCNum, weapon: assignment.WeaponID, slot: assignment.WeaponNum, design: missile?.MissileID }
  if (!missile) return blocked(ctx, details, 'unassigned')
  if (slot.part.working < assignment.WeaponNum || actor.recharges.some((row) => row.WeaponID === assignment.WeaponID && row.WeaponNumber === assignment.WeaponNum)) return blocked(ctx, details, 'unavailable')
  if (path === 'amm' && rangeKm > missileTotalRange(ctx, actor, missile)) return blocked(ctx, details, 'missile-range')

  // The four paths charge the magazine at different points, even when no missile leaves the ship.
  if (path === 'ready' && !maintenance(ctx, actor, slot)) return blocked(ctx, details, 'maintenance')
  if (path !== 'offence' && !takeRound(ctx, actor, missile, details)) return blocked(ctx, details, 'empty')
  if (known(ctx, missile.Size, 'launch-size') > known(ctx, design.ComponentValue, 'launch-capacity')) return blocked(ctx, details, 'oversize')
  if ((path === 'amm' || path === 'offence') && !maintenance(ctx, actor, slot)) return blocked(ctx, details, 'maintenance')
  if (path === 'offence' && !takeRound(ctx, actor, missile, details)) return blocked(ctx, details, 'empty')

  const decoy = path === 'decoy' && known(ctx, missile.ShipDecoy, 'launch-decoy') === 1
  const modifier = decoy ? null : tactical(ctx, actor)
  if (target) {
    const speed = targetType === 1 ? target.fleet.Speed : target.speed
    const strength = targetType === 1 ? Math.trunc(jammer(ctx, target, 192)) : 0
    const jam = strength > 0 && strength > known(ctx, missile.ECCM, 'launch-eccm') ? 0.75 ** strength : 1
    known(ctx, speed, 'launch-target-speed')
    const estimateSpeed = path === 'amm' ? speed : Math.trunc(speed)
    if (estimateSpeed) {
      known(ctx, missile.Speed, 'launch-speed')
      known(ctx, missile.ATG, 'launch-guidance')
    }
    details.chance = missileChance(missile, estimateSpeed, modifier, jam)
    if (path === 'amm' && details.chance <= 0) return blocked(ctx, details, 'no-chance')
  }
  startRecharge(actor, slot, known(ctx, design.RateOfFire, 'launch-reload'))
  if (control) control.FiredThisPhase = 1
  if (decoy) {
    const group = ctx.decoys.find((row) => row.targetId === actor.id && row.design.MissileID === missile.MissileID)
    if (group) group.count++
    else ctx.decoys.push({ targetId: actor.id, design: missile, count: 1 })
    ctx.emit('launch-decoy', details)
  } else {
    const salvo = addMissile(ctx, actor, control, missile, targetType, targetId, modifier)
    if (path === 'ready') {
      salvo.OrbitBodyID = actor.fleet.OrbitBodyID
      salvo.OrbitLagrangeID = actor.fleet.OrbitLagrangeID
    }
    ctx.emit('launch-fired', { ...details, salvo: salvo.id, missile: salvo.rounds[salvo.rounds.length - 1].id, modifier: salvo.modifier, detonation: salvo.detonation })
  }

  return true
}

export const missileControlReach = (ctx, design, type, target) => {
  const resolution = known(ctx, design.Resolution, 'launch-resolution')
  const size = type === 1 ? crossSection(ctx, target) : Math.max(0.33, known(ctx, target.design.Size, 'launch-signature'))
  const strength = type === 1 ? jammer(ctx, target, 82) : 0
  const excess = strength > 0 ? Math.max(0, strength - known(ctx, design.ECCM, 'launch-control-eccm')) : 0

  return known(ctx, design.MaxSensorRange, 'launch-control-range') * (size < resolution ? (size / resolution) ** 2 : 1) * 0.75 ** excess
}

const launchers = (ctx, actor, control, path) => {
  const part = controlPart(ctx, actor, control)
  if (!part || part.design.ComponentTypeID !== 25) return null
  const details = { actor: actor.id, path, control: control.FCTypeID, controlSlot: control.FCNum }
  if (known(ctx, control.FiredThisPhase, 'launch-control-used')) return blocked(ctx, details, 'control-used')
  const slots = readySlots(ctx, actor, control).filter((slot) => slot.design.ComponentTypeID === 22)
  if (!slots.length) return blocked(ctx, details, 'no-launcher')

  return { slots, design: part.design, details }
}

const fireGroup = (ctx, actor, control, slots, order, quota = slots.length) => {
  let count = 0
  for (const slot of slots) {
    if (launch(ctx, actor, control, slot, selected(ctx, actor, slot.assignment), order)) count++
    if (count === quota) break
  }

  return count
}

const sameFleet = (a, b) => a === b || (a.fleet.FleetID > 0 && a.fleet.FleetID === b.fleet.FleetID && a.ship.RaceID === b.ship.RaceID && a.fleet.SystemID === b.fleet.SystemID)

export const launchReadyOrdnance = (ctx) => {
  if (!ctx.ships.some((a) => a.fleetOrder === 133)) return
  const ordered = ctx.ships.filter((a) => a.fleetOrder === 133 && !a.ship.Destroyed)
  for (const actor of ctx.ships) {
    if (actor.ship.Destroyed || !ordered.some((a) => sameFleet(a, actor))) continue
    if (actor.fleetOrder === 133) actor.fleetOrder = 0
    if (known(ctx, actor.ship.MothershipID, 'launch-docked')) continue
    for (const control of actor.controls) {
      const group = launchers(ctx, actor, control, 'ready')
      if (group) fireGroup(ctx, actor, control, group.slots, { path: 'ready', targetType: 0, targetId: 0 })
    }
  }
}

const fleetHold = (ctx, actor) => {
  const sources = ctx.ships.filter((a) => !a.ship.Destroyed && a.ship.RaceID === actor.ship.RaceID && a.fleet.SystemID === actor.fleet.SystemID && a.fleet.Xcor === actor.fleet.Xcor && a.fleet.Ycor === actor.fleet.Ycor && a.missileSync && !known(ctx, a.ship.MothershipID, 'launch-docked') && !known(ctx, a.ship.FireDelay, 'launch-fire-delay') && a.controls.some((c) => known(ctx, c.OpenFire, 'launch-open')))
  if (!sources.length || sources.some((a) => sameFleet(a, actor))) return false

  return ctx.ships.some((a) => !a.ship.Destroyed && sameFleet(a, actor) && known(ctx, a.shipClass.MissileType, 'launch-standard-design') === 4)
}

const held = (ctx, actor, fired) => {
  if (!known(ctx, actor.ship.SyncFire, 'launch-sync')) return false
  for (const other of ctx.ships) {
    if (other === actor || other.ship.Destroyed || !sameFleet(other, actor) || !known(ctx, other.ship.SyncFire, 'launch-sync') || !other.controls.some((c) => known(ctx, c.OpenFire, 'launch-open'))) continue
    if (known(ctx, other.ship.FireDelay, 'launch-fire-delay') > 0) return true
    if (!known(ctx, actor.rules?.NPR, 'launch-npr')) continue
    if (actor.syncHeld == null) ctx.stop('launch-fleet-sync', { actor: actor.id })
    if (actor.syncHeld || (!fired.has(other) && other.recharges.some((row) => partOf(other, row.WeaponID)?.design?.ComponentTypeID === 22)) || fleetHold(ctx, actor)) return true
  }

  return false
}

export const launchOffence = (ctx) => {
  const fired = new Set()
  for (const actor of ctx.ships) {
    if (actor.ship.Destroyed) continue
    for (const control of actor.controls) {
      if (partOf(actor, control.FCTypeID)?.design?.ComponentTypeID === 19) continue
      if (!known(ctx, control.OpenFire, 'launch-open') || known(ctx, control.TargetID, 'launch-target') <= 0) continue
      const group = launchers(ctx, actor, control, 'offence')
      if (!group) continue
      const { details, slots, design } = group
      const { TargetType: targetType, TargetID: targetId } = control
      details.targetId = targetId
      details.targetType = targetType
      if (known(ctx, actor.ship.MothershipID, 'launch-docked') || known(ctx, actor.ship.FireDelay, 'launch-fire-delay') || held(ctx, actor, fired)) {
        blocked(ctx, details, 'held')
        continue
      }
      known(ctx, targetType, 'launch-target-type')
      const target = targetType === 1 ? ctx.ships.find((a) => a.id === targetId && !a.ship.Destroyed && a.fleet.SystemID === actor.fleet.SystemID) : targetType === 3 && ctx.salvos.find((s) => s.id === targetId && s.rounds.length && s.systemId === actor.fleet.SystemID)
      if (!target) {
        blocked(ctx, details, 'target')
        continue
      }
      const rangeKm = distance(position(actor), targetType === 1 ? position(target) : target)
      const limit = missileControlReach(ctx, design, targetType, target)
      if (rangeKm > limit) {
        blocked(ctx, { ...details, rangeKm, limit }, 'control-range')
        continue
      }
      if (fireGroup(ctx, actor, control, slots, { path: 'offence', targetType, targetId, target, rangeKm })) fired.add(actor)
    }
  }
}

// The NPR estimate includes short-cycle weapons even while they recharge. It does not allocate actual shots.
const localCapacity = (ctx, raceId, systemId, point, speed) => {
  let expected = 0
  for (const actor of ctx.ships) {
    if (actor.ship.Destroyed || actor.ship.RaceID !== raceId || actor.fleet.SystemID !== systemId || actor.ship.MothershipID || actor.fleet.Xcor !== point.x || actor.fleet.Ycor !== point.y) continue
    for (const control of actor.controls) {
      if (control.PointDefenceMode !== 2 && control.PointDefenceMode !== 3) continue
      const fc = controlPart(ctx, actor, control)?.design
      if (fc?.ComponentTypeID !== 19) continue
      for (const row of actor.assignments) {
        if (!sameControl(row, control)) continue
        const design = mount(ctx, actor, row.WeaponID, row.WeaponNum)?.design
        if (!design) continue
        const power = known(ctx, design.PowerRequirement, 'launch-pd-power')
        const rate = power && known(ctx, design.RechargeRate, 'launch-pd-rate')
        if (rate && ceilRatio(fromDouble(power), fromDouble(rate)) > 3) continue
        expected += Math.min(1, accuracy(ctx, actor, design, fc, speed, 0) / 10000) * known(ctx, design.NumberOfShots, 'launch-pd-shots')
      }
    }
  }
  for (const g of ctx.ground) {
    if (g.raceId !== raceId || g.systemId !== systemId || !g.atPopulation || g.x !== point.x || g.y !== point.y || g.selection < 9 || g.selection > 11) continue
    const chance = groundChance(ctx, g, speed, 0) / 100
    expected += Math.min(1, chance) * known(ctx, g.units, 'launch-sto-units') * known(ctx, g.design.NumberOfShots, 'launch-sto-shots')
  }

  return Math.floor(expected)
}

const covered = (ctx, actor, { point, salvos }) => {
  let speed = 0
  for (const salvo of salvos) speed = Math.max(speed, known(ctx, salvo.design.Speed, 'launch-threat-speed'))
  const capacity = localCapacity(ctx, actor.ship.RaceID, actor.fleet.SystemID, point, Math.trunc(speed))
  if (!capacity) return false
  let total = 0
  let decoys = 0
  const arrivals = new Map()
  for (const salvo of salvos) {
    const count = salvo.rounds.length
    total += count
    decoys += count * known(ctx, salvo.design.NumDecoys, 'launch-threat-decoys')
    const second = salvo.design.Speed ? Math.trunc(distance(salvo, point) / salvo.design.Speed) : -2147483648
    arrivals.set(second, (arrivals.get(second) || 0) + count)
  }
  for (const second of arrivals.keys()) {
    let count = 0
    for (let offset = 0; offset <= 10; offset++) count += arrivals.get(second + offset) || 0
    if (count * (total + decoys) > capacity * total) return false
  }

  return true
}

const threats = (ctx, actor) => {
  const scores = new Map()
  const clusters = new Map()
  const aimed = new Map()
  const enRoute = new Map()
  const raceId = actor.ship.RaceID
  for (const salvo of ctx.salvos) {
    if (salvo.systemId !== actor.fleet.SystemID || !salvo.rounds.length) continue
    ctx.check()
    if (salvo.targetType === 3) {
      aimed.set(salvo.targetId, (aimed.get(salvo.targetId) || 0) + 1)
      if (salvo.raceId === raceId) enRoute.set(salvo.targetId, (enRoute.get(salvo.targetId) || 0) + salvo.rounds.length)
    }
    const contact = salvo.contacts?.[raceId]
    if (salvo.raceId === raceId || contact?.updated !== ctx.now || !contact.hostile) continue
    scores.set(salvo, 3 * salvo.rounds.length)
    if (!known(ctx, actor.rules?.NPR, 'launch-npr')) continue
    const ship = salvo.targetType === 1 && ctx.ships.find((a) => a.id === (salvo.linkedShipId ?? salvo.targetId) && !a.ship.Destroyed)
    const target = salvo.targetType === 3 && ctx.salvos.find((s) => s.id === salvo.targetId)
    const point = ship ? position(ship) : target || { x: 0, y: 0 }
    const key = `${point.x}:${point.y}`
    if (!clusters.has(key)) clusters.set(key, { point, salvos: [] })
    clusters.get(key).salvos.push(salvo)
  }
  for (const [salvo, score] of scores) scores.set(salvo, score - (aimed.get(salvo.id) || 0))
  for (const cluster of clusters.values()) {
    if (!covered(ctx, actor, cluster)) continue
    for (const salvo of cluster.salvos) {
      scores.delete(salvo)
      ctx.emit('launch-covered', { raceId, salvo: salvo.id })
    }
  }

  return { scores, enRoute }
}

export const launchInterceptors = (ctx) => {
  const priorities = new Map()
  for (const actor of ctx.ships) {
    if (actor.ship.Destroyed) continue
    let candidates
    let enRoute
    for (const control of actor.controls) {
      if (partOf(actor, control.FCTypeID)?.design?.ComponentTypeID === 19) continue
      const mode = known(ctx, control.PointDefenceMode, 'launch-mode')
      if (!(mode >= 5 && mode <= 9)) continue
      const group = launchers(ctx, actor, control, 'amm')
      if (!group) continue
      const { design, slots, details } = group
      if (known(ctx, actor.ship.MothershipID, 'launch-docked') || known(ctx, actor.ship.SensorDelay, 'launch-sensor-delay') || known(ctx, actor.shipClass.MagazineCapacity, 'launch-magazine') <= 0) {
        blocked(ctx, details, 'held')
        continue
      }
      if (!candidates) {
        const key = `${actor.ship.RaceID}:${actor.fleet.SystemID}`
        if (!priorities.has(key)) priorities.set(key, threats(ctx, actor))
        const origin = position(actor)
        const priority = priorities.get(key)
        enRoute = priority.enRoute
        candidates = Array.from(priority.scores, ([target, score]) => ({ target, score, rangeKm: distance(origin, target) }))
        candidates.sort((a, b) => b.score - a.score || a.rangeKm - b.rangeKm)
      }
      if (!candidates.length) blocked(ctx, details, 'no-contact')
      for (const { target, rangeKm } of candidates) {
        ctx.check()
        const targetId = target.id
        const sent = enRoute.get(targetId) || 0
        const quota = (mode - 4) * target.rounds.length - sent
        if (quota <= 0) {
          blocked(ctx, { ...details, targetId, rangeKm }, 'quota')
          continue
        }
        const minimum = known(ctx, control.MinimumAMMRange, 'launch-minimum')
        if (rangeKm < minimum) {
          blocked(ctx, { ...details, targetId, rangeKm, minimum }, 'inside-minimum')
          continue
        }
        const limit = missileControlReach(ctx, design, 3, target)
        if (rangeKm > limit) {
          blocked(ctx, { ...details, targetId, rangeKm, limit }, 'control-range')
          continue
        }
        const launched = fireGroup(ctx, actor, control, slots, { path: 'amm', targetType: 3, targetId, target, rangeKm }, quota)
        if (launched) {
          enRoute.set(targetId, sent + launched)
          break
        }
      }
    }
  }
}

const decoyDemand = (ctx, actor, total) => {
  const threshold = known(ctx, actor.ship.DecoyThreshold, 'launch-decoy-threshold')
  if (threshold <= 1) return toInteger(floor(total))
  const boxes = known(ctx, actor.shipClass.ArmourThickness, 'launch-armour') * known(ctx, actor.shipClass.ArmourWidth, 'launch-armour')
  let scaled = fromDouble(threshold)
  if (boxes) {
    if (!actor.damage) ctx.stop('launch-armour', { actor: actor.id })
    const lost = actor.damage.reduce((sum, cell) => sum + known(ctx, cell.depth, 'launch-armour'), 0)
    scaled = multiply(scaled, divide(fromDouble(boxes - lost), fromDouble(boxes)))
  }

  return toInteger(floor(divide(total, less(scaled, ONE) ? ONE : scaled)))
}

export const launchDecoys = (ctx, arrivals) => {
  const incoming = new Map()
  for (const salvo of arrivals) {
    if (salvo.resolved || !salvo.rounds.length || salvo.targetType !== 1 || !ctx.salvos.includes(salvo)) continue
    const actor = ctx.ships.find((a) => a.id === (salvo.linkedShipId ?? salvo.targetId) && !a.ship.Destroyed)
    if (!actor) continue
    if (!actor.decoys) ctx.stop('launch-decoy-assignments', { actor: actor.id })
    if (!actor.decoys.length) continue
    const weight = multiply(fromDouble(known(ctx, salvo.design.Size, 'launch-threat-size')), fromDouble(salvo.rounds.length))
    incoming.set(actor, add(incoming.get(actor) || ZERO, weight))
  }
  for (const [actor, total] of incoming) {
    let demand = decoyDemand(ctx, actor, total)
    ctx.emit('launch-decoy-demand', { actor: actor.id, total: toNumber(total), demand })
    if (!demand) continue
    const slots = []
    for (const { LauncherID: WeaponID, LauncherNum: WeaponNum } of actor.decoys) {
      if (actor.recharges.some((row) => row.WeaponID === WeaponID && row.WeaponNumber === WeaponNum)) continue
      const part = mount(ctx, actor, WeaponID, WeaponNum)
      if (part?.design.ComponentTypeID !== 71) continue
      const assignment = { WeaponID, WeaponNum }
      const missile = selected(ctx, actor, assignment)
      if (missile) slots.push({ part, design: part.design, assignment, missile })
    }
    slots.sort((a, b) => known(ctx, b.missile.Size, 'launch-size') - known(ctx, a.missile.Size, 'launch-size') || known(ctx, b.missile.MissileECM, 'launch-decoy-ecm') - known(ctx, a.missile.MissileECM, 'launch-decoy-ecm'))
    for (const slot of slots) {
      if (launch(ctx, actor, null, slot, slot.missile, { path: 'decoy', targetType: 1, targetId: actor.id })) demand--
      if (!demand) break
    }
  }
}
