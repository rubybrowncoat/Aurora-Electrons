import { accuracy, damageAtRange, groundChance, maintenance, startRecharge } from './attack-direct'
import { distance, known, partOf, position, readySlots, tactical, trackingBonus } from './attack-state'

const POINT_BLANK = 10000

// Allocated shots share a numbered set of decoys. CIWS removes one immediately and never draws an index.
export const discriminate = (ctx, round, advantage, immediate, details) => {
  const count = known(ctx, round.decoys, 'missile-decoys')
  if (!count || known(ctx, advantage, 'defence-advantage') >= 5) return 0
  if (ctx.roll(5 + (5 - advantage) * count, 'defence-discrimination', details) <= 5) return 0
  if (!immediate) return ctx.roll(count, 'defence-decoy-index', details)
  round.decoys--

  return 1
}

const advantageAgainst = (ctx, design, salvo) => Math.trunc(known(ctx, design.ECCM, 'defence-eccm')) - known(ctx, salvo.design.MissileECM, 'missile-ecm')

const reach = (ctx, design) => {
  const fixed = known(ctx, design.MaxWeaponRange, 'defence-weapon-range')

  return fixed > 0 ? fixed : known(ctx, design.DamageOutput, 'defence-damage') * Math.trunc(known(ctx, design.RangeModifier, 'defence-range-modifier'))
}

const blocked = (ctx, details, reason) => ctx.emit('defence-blocked', { ...details, reason })
const matches = (mode, area) => area ? mode === 1 : mode >= 2 && mode <= 4
const shipDetails = (a, control) => ({ actor: a.id, control: control.FCTypeID, controlSlot: control.FCNum })

const protectedShip = (ctx, salvo) => {
  if (salvo.targetType !== 1 || !salvo.rounds.length) return
  const targetId = salvo.linkedShipId ?? salvo.targetId
  const target = ctx.ships.find((a) => a.id === targetId)
  if (!target) ctx.stop('defence-target', { salvo: salvo.id, targetId })
  if (!known(ctx, target.ship.Destroyed, 'defence-target-status') && known(ctx, target.fleet?.SystemID, 'defence-system') === known(ctx, salvo.systemId, 'defence-salvo-system')) return target
}

const trackedThreats = (ctx, salvos, area) => {
  const threats = []
  for (const salvo of salvos) {
    const target = protectedShip(ctx, salvo)
    if (!target) continue
    const race = known(ctx, target.ship.RaceID, 'defence-race')
    if (known(ctx, salvo.raceId, 'defence-salvo-race') === race) continue
    if (!salvo.contacts) ctx.stop('defence-contacts', { salvo: salvo.id })
    const contact = salvo.contacts[race]
    if (!contact || contact.updated === null) {
      blocked(ctx, { salvo: salvo.id, actor: target.id }, 'no-active-contact')
      continue
    }
    const updated = known(ctx, contact.updated, 'defence-contact-time')
    if (area && (updated !== ctx.now || !contact.hostile)) {
      if (updated === ctx.now && contact.hostile == null) ctx.stop('defence-hostility', { salvo: salvo.id })
      blocked(ctx, { salvo: salvo.id, actor: target.id }, 'no-current-hostile-contact')
      continue
    }
    threats.push({ target, race, salvo, missiles: null })
  }

  return threats
}

const eligibleControls = (ctx, threats, area) => {
  const controls = []
  for (const a of ctx.ships) {
    if (!threats.some((t) => t.race === a.ship.RaceID && t.salvo.systemId === a.fleet?.SystemID) || known(ctx, a.ship.Destroyed, 'defence-ship-status')) continue
    if (!a.controls) ctx.stop('defence-controls', { actor: a.id })
    if (!a.controls.length) continue
    if (known(ctx, a.ship.MothershipID, 'defence-mothership') || known(ctx, a.ship.SensorDelay, 'defence-sensor-delay')) {
      blocked(ctx, { actor: a.id }, 'docked-or-delayed')
      continue
    }
    for (const control of a.controls) {
      if (!matches(known(ctx, control.PointDefenceMode, 'defence-mode'), area)) continue
      if (!a.components) ctx.stop('defence-components', { actor: a.id })
      const part = partOf(a, control.FCTypeID)
      if (!part?.design) ctx.stop('defence-control', shipDetails(a, control))
      if (known(ctx, part.working, 'defence-control-count') < 1) {
        blocked(ctx, shipDetails(a, control), 'lost-control')
        continue
      }
      controls.push({ a, control, design: part.design })
    }
  }

  return controls.sort((x, y) => known(ctx, x.control.PointDefencePriority, 'defence-priority') - known(ctx, y.control.PointDefencePriority, 'defence-priority'))
}

const shipMounts = (ctx, { a, control, design }) => {
  const details = shipDetails(a, control)
  if (known(ctx, design.ComponentTypeID, 'defence-control-type') !== 19) {
    blocked(ctx, details, 'non-beam-control')

    return []
  }
  if (!a.assignments || !a.recharges) ctx.stop('defence-slots', details)
  const mounts = []
  for (const slot of readySlots(ctx, a, control)) {
    const weapon = slot.design
    const id = { ...details, weapon: weapon.SDComponentID, slot: slot.assignment.WeaponNum }
    if (!known(ctx, weapon.BeamWeapon, 'defence-beam') || known(ctx, weapon.ComponentTypeID, 'defence-weapon-type') === 51) {
      blocked(ctx, id, 'not-controlled-beam')
      continue
    }
    mounts.push({ slot, design: weapon, details: id, reach: reach(ctx, weapon), left: known(ctx, weapon.NumberOfShots, 'defence-shots') })
  }
  if (!mounts.length) blocked(ctx, details, 'no-ready-mount')

  return mounts.sort((x, y) => x.reach - y.reach)
}

const groundMounts = (ctx, g) => {
  if (!g.timers || !g.design) ctx.stop('defence-ground-fit', { ground: g.id })
  const count = known(ctx, g.units, 'defence-ground-units') - g.timers.length
  const mounts = []
  if (count <= 0) {
    blocked(ctx, { ground: g.id }, 'no-ready-mount')

    return mounts
  }
  const range = reach(ctx, g.design)
  const shots = known(ctx, g.design.NumberOfShots, 'defence-shots')
  for (let slot = 1; slot <= count; slot++) {
    ctx.check()
    mounts.push({ design: g.design, details: { ground: g.id, weapon: g.design.SDComponentID, slot }, reach: range, left: shots })
  }

  return mounts
}

const commitMount = (ctx, a, ground, mount) => {
  const { design, slot, details } = mount
  if (ground) {
    ground.timers.push(known(ctx, ground.rechargeTime, 'defence-ground-recharge'))
    ctx.emit('defence-spent', { ...details, timer: ground.rechargeTime, available: mount.left })

    return true
  }
  // A failure can prune a higher-numbered slot which was ready at the start of this sweep.
  if (slot.assignment.WeaponNum > slot.part.working) {
    blocked(ctx, details, 'lost-mount')

    return false
  }
  startRecharge(a, slot, known(ctx, design.PowerRequirement, 'defence-power'))
  ctx.emit('defence-spent', { ...details, power: design.PowerRequirement, available: mount.left })
  if (maintenance(ctx, a, slot)) return true
  blocked(ctx, details, 'maintenance')

  return false
}

const separation = (ctx, origin, salvo) => {
  if (origin.x == null || origin.y == null || salvo.x == null || salvo.y == null) ctx.stop('defence-distance', { salvo: salvo.id })

  return known(ctx, distance(origin, salvo), 'defence-distance')
}

const candidatesFor = (ctx, threats, a, ground, mode, maxRange) => {
  const candidates = []
  const origin = ground || position(a)
  for (const threat of threats) {
    const { target, race, salvo } = threat
    if (race !== a.ship.RaceID || salvo.systemId !== a.fleet.SystemID || (mode === 4 && a !== target)) continue
    const actual = separation(ctx, origin, salvo)
    if (actual > maxRange || (!ground && mode >= 3 && actual > POINT_BLANK)) continue
    if (!threat.missiles) {
      threat.missiles = salvo.rounds.map((round) => {
        ctx.check()

        return { round, shipShots: [], groundShots: [] }
      })
    }
    const group = { salvo, actual, rangeKm: Math.max(actual, POINT_BLANK), priority: target.shipClass?.PDProtectionPriority }
    for (const missile of threat.missiles) candidates.push({ group, missile, index: candidates.length })
  }

  return candidates
}

const compareTargets = (ctx, x, y) => {
  if (x.count !== y.count) return x.count - y.count
  if (x.group === y.group) return x.index - y.index
  if (x.group.actual !== y.group.actual) return x.group.actual - y.group.actual
  const priority = known(ctx, x.group.priority, 'defence-protection-priority') - known(ctx, y.group.priority, 'defence-protection-priority')
  if (priority) return priority

  return known(ctx, y.group.salvo.design.Size, 'defence-missile-size') - known(ctx, x.group.salvo.design.Size, 'defence-missile-size') || x.index - y.index
}

const allocate = (ctx, threats, { a, control, design }, mounts, ground = null) => {
  if (!mounts.length) return
  const mode = ground ? ground.selection - 7 : control.PointDefenceMode
  const candidates = candidatesFor(ctx, threats, a, ground, mode, mounts[mounts.length - 1].reach)
  const limit = ground ? Infinity : known(ctx, control.PDFireConcentration, 'defence-concentration')
  const available = mounts.length
  let depleted = 0
  let progress = true
  while (progress && candidates.length) {
    progress = false
    const active = available - depleted
    for (const mount of mounts) {
      if (mount.left <= 0) continue
      for (const candidate of candidates) {
        ctx.check()
        candidate.count = candidate.missile.shipShots.length + candidate.missile.groundShots.length
      }
      candidates.sort((x, y) => compareTargets(ctx, x, y))
      for (const { group, missile, count } of candidates) {
        ctx.check()
        if (count >= limit) break
        const { salvo, actual, rangeKm } = group
        if (actual > mount.reach) continue
        if (ground && mode === 3 && actual > POINT_BLANK) break
        if (group.bonus == null) group.bonus = trackingBonus(ctx, a, salvo)
        const speed = known(ctx, salvo.speed, 'defence-salvo-speed')
        const chance = ground ? 100 * groundChance(ctx, ground, speed, rangeKm, group.bonus) : accuracy(ctx, a, mount.design, design, speed, rangeKm, group.bonus)
        if (chance <= 0) continue
        if (mount.left === mount.design.NumberOfShots && !commitMount(ctx, a, ground, mount)) {
          mount.left = 0
        } else {
          // Every shot in a split burst resolves with the mount's last assignment.
          mount.rangeKm = rangeKm
          mount.chance = chance
          mount.discriminator = ground ? mount.design : design
          const shots = ground ? missile.groundShots : missile.shipShots
          shots.push(mount)
          mount.left--
          progress = true
          ctx.emit('defence-assigned', { ...mount.details, salvo: salvo.id, missile: missile.round.id, actual, rangeKm, chance })
        }
        if (!mount.left) depleted++
        // The cumulative count is compared to the shrinking list, including during each walk.
        if (!mount.left || depleted === active) break
      }
    }
    if (depleted === active || depleted === available) break
  }
  for (const mount of mounts) {
    if (!mount.left) continue
    const inReach = candidates.some(({ group }) => group.actual <= mount.reach && (!ground || mode !== 3 || group.actual <= POINT_BLANK))
    ctx.emit('defence-unfired', { ...mount.details, count: mount.left, available: mount.design.NumberOfShots, reason: inReach ? 'allocation' : 'no-target-in-range' })
  }
}

const resolve = (ctx, salvo, { round, shipShots, groundShots }) => {
  if (!shipShots.length && !groundShots.length) return false
  let killed = false
  let decoys
  for (const shots of [shipShots, groundShots]) {
    if (killed) {
      if (shots.length) ctx.emit('defence-skipped', { salvo: salvo.id, missile: round.id, count: shots.length, reason: 'ship-kill' })
      break
    }
    for (const mount of shots) {
      const { rangeKm, chance } = mount
      if (mount.damage == null) mount.damage = damageAtRange(ctx, mount.design, rangeKm)
      const details = { ...mount.details, salvo: salvo.id, missile: round.id, chance, rangeKm, damage: mount.damage }
      if (killed) {
        ctx.emit('defence-overkill', details)
      } else if (ctx.roll(10000, 'defence-shot', details) > chance) {
        ctx.emit('defence-miss', details)
      } else {
        const index = discriminate(ctx, round, round.decoys ? Math.max(0, advantageAgainst(ctx, mount.discriminator, salvo)) : 0, false, details)
        if (index) {
          if (!decoys) decoys = new Set()
          ctx.emit('defence-decoy', { ...details, index, repeated: decoys.has(index) })
          decoys.add(index)
        } else {
          killed = true
          ctx.emit('defence-kill', details)
        }
      }
    }
  }
  if (!killed && decoys) round.decoys -= decoys.size

  return killed
}

export const defend = (ctx, salvos, area) => {
  if (!salvos.length) return
  const live = salvos === ctx.salvos ? salvos : salvos.filter((salvo) => ctx.salvos.includes(salvo))
  const threats = trackedThreats(ctx, live, area)
  if (!threats.length) return
  const controls = eligibleControls(ctx, threats, area)
  for (const defender of controls) allocate(ctx, threats, defender, shipMounts(ctx, defender))
  for (const g of ctx.ground) {
    if (!matches(known(ctx, g.selection, 'defence-ground-selection') - 7, area)) continue
    const defender = controls.find(({ a }) => a.ship.RaceID === known(ctx, g.raceId, 'defence-ground-race') && a.fleet.SystemID === known(ctx, g.systemId, 'defence-ground-system'))
    if (!defender || g.selection === 11 || !g.atPopulation) {
      if (defender && g.selection !== 11 && g.atPopulation == null) ctx.stop('defence-ground-location', { ground: g.id })
      blocked(ctx, { ground: g.id }, !defender ? 'no-defending-ship' : g.selection === 11 ? 'population-only' : 'not-at-population')
      continue
    }
    allocate(ctx, threats, defender, groundMounts(ctx, g), g)
  }
  for (const { salvo, missiles } of threats) {
    if (!missiles) continue
    let remaining = 0
    for (const missile of missiles) {
      if (!resolve(ctx, salvo, missile)) salvo.rounds[remaining++] = missile.round
    }
    salvo.rounds.length = remaining
    if (!remaining) ctx.removeSalvo(salvo, 'defence')
  }
}

const fireCiws = (ctx, a, salvo, rangeKm) => {
  if (!a.components) ctx.stop('defence-components', { actor: a.id })
  let killed = 0
  for (const part of a.components) {
    const { design } = part
    if (part.working === 0 || known(ctx, design?.ComponentTypeID, 'defence-component-type') !== 51) continue
    const used = a.ciws.get(part.id) || 0
    const working = known(ctx, part.working, 'defence-ciws-count')
    const id = { actor: a.id, salvo: salvo.id, weapon: part.id }
    if (used >= working) {
      blocked(ctx, id, 'no-ready-ciws')
      continue
    }
    const speed = known(ctx, salvo.speed, 'defence-salvo-speed')
    const tracking = known(ctx, design.TrackingSpeed, 'defence-ciws-tracking')
    const chance = 50 * (speed > tracking ? tracking / speed : 1) * tactical(ctx, a) * 100
    const shots = Math.floor(known(ctx, design.ComponentValue, 'defence-ciws-shots'))
    for (let slot = used + 1; slot <= working && killed < salvo.rounds.length; slot++) {
      a.ciws.set(part.id, slot)
      ctx.emit('defence-ciws-spent', { ...id, slot, shots, rangeKm, chance })
      for (let n = 0; n < shots && killed < salvo.rounds.length; n++) {
        const round = salvo.rounds[killed]
        const details = { ...id, slot, missile: round.id, chance, rangeKm, damage: 1 }
        if (ctx.roll(10000, 'defence-ciws-shot', details) > chance) {
          ctx.emit('defence-miss', details)
        } else if (discriminate(ctx, round, round.decoys ? advantageAgainst(ctx, design, salvo) : 0, true, details)) {
          ctx.emit('defence-decoy', { ...details, remaining: round.decoys })
        } else {
          killed++
          ctx.emit('defence-kill', details)
        }
      }
    }
    if (killed === salvo.rounds.length) break
  }
  if (killed) salvo.rounds.splice(0, killed)
  if (!salvo.rounds.length) ctx.removeSalvo(salvo, 'ciws')
}

export const closeDefence = (ctx, arrivals) => {
  const live = arrivals.filter((salvo) => !salvo.resolved && salvo.targetType === 1 && salvo.rounds.length && ctx.salvos.includes(salvo))
  if (live.length > 1) live.sort((x, y) => known(ctx, y.design.Size, 'defence-missile-size') - known(ctx, x.design.Size, 'defence-missile-size'))
  for (const salvo of live) {
    const target = protectedShip(ctx, salvo)
    if (!target) continue
    const rangeKm = separation(ctx, position(target), salvo)
    if (rangeKm <= POINT_BLANK) fireCiws(ctx, target, salvo, rangeKm)
    else blocked(ctx, { actor: target.id, salvo: salvo.id }, 'ciws-range')
  }
}
