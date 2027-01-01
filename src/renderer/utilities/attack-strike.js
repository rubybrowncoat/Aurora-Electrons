import { discriminate } from './attack-defence'
import { deploy, missileChance } from './attack-flight'
import { effectiveSpeed, jammer, known } from './attack-state'
import { ZERO, add, compare, divide, floor, fromDouble, multiply, positive, toNumber } from './decimal'

const identity = (salvo) => ({ actor: salvo.origin, salvo: salvo.id, design: salvo.design.MissileID, targetId: salvo.targetId })

const warheadCount = (ctx, design) => {
  if (!Number.isSafeInteger(design.MultipleWarheads) || design.MultipleWarheads < 1) ctx.stop('warhead-count')

  return design.MultipleWarheads
}

const chanceAgainst = (ctx, salvo, speed, jam = 1) => {
  if (speed !== 0) {
    known(ctx, salvo.design.Speed, 'missile-design-speed')
    known(ctx, salvo.design.ATG, 'terminal-guidance')
    known(ctx, salvo.modifier, 'launch-modifier')
  }

  return missileChance(salvo.design, speed, salvo.modifier, jam)
}

const strengthTest = (ctx, strength, size, gate, shot) => {
  const power = multiply(strength, fromDouble(20))
  const automatic = compare(power, size) >= 0
  const threshold = automatic ? 1000 : toNumber(floor(multiply(divide(power, size), fromDouble(1000))))
  const details = { ...shot, gate, strength: toNumber(strength), size: toNumber(size), threshold }
  const passed = automatic || ctx.roll(1000, 'impact-strength', details) <= threshold
  ctx.emit('impact-strength', { ...details, passed })

  return passed
}

const allocate = (ctx, target, salvos) => {
  ctx.check(target.rounds.length)
  const slots = target.rounds.map((round) => ({ round, assignments: [] }))
  const speed = known(ctx, target.speed, 'target-flight-speed')
  for (const salvo of salvos) {
    if (!salvo.rounds.length) continue
    const threshold = 100 * chanceAgainst(ctx, salvo, speed)
    ctx.check(slots.length)
    const order = slots.slice().sort((a, b) => a.assignments.length - b.assignments.length)
    let next = 0
    for (const round of salvo.rounds) {
      ctx.check()
      order[next].assignments.push({ salvo, missile: round.id, threshold })
      next = (next + 1) % order.length
    }
  }

  return slots
}

const interceptRound = (ctx, target, { round, assignments }, expenditure) => {
  let killed = false
  let accepted = false
  let indices
  for (const { salvo, missile, threshold } of assignments) {
    const details = { ...identity(salvo), missile, targetMissile: round.id, threshold }
    if (killed) {
      ctx.emit('impact-overkill', details)
      continue
    }
    const { design } = salvo
    const warheads = warheadCount(ctx, design)
    let spent = false
    let fired = 0
    for (let warhead = 1; warhead <= warheads && !killed; warhead++) {
      fired++
      const shot = { ...details, warhead }
      if (ctx.roll(10000, 'impact-interception', shot) > threshold) {
        ctx.emit('impact-miss', shot)
        continue
      }
      const decoys = known(ctx, round.decoys, 'remaining-decoys')
      const advantage = decoys ? Math.max(0, known(ctx, design.ECCM, 'interceptor-eccm') - known(ctx, target.design.MissileECM, 'target-missile-ecm')) : 0
      const index = discriminate(ctx, round, advantage, false, shot)
      if (index) {
        if (!indices) indices = new Set()
        indices.add(index)
        spent = true
      }
      // Acceptance belongs to the target, so even a later decoy selection can trigger the kill test.
      if (!index || accepted) {
        const strength = fromDouble(known(ctx, design.WarheadStrength, 'interceptor-strength'))
        const size = fromDouble(known(ctx, target.design.Size, 'target-missile-size'))
        if (!index && (!decoys || advantage >= 5 || strengthTest(ctx, divide(strength, fromDouble(warheads)), size, 'warhead', shot))) accepted = true
        if (accepted) {
          spent = true
          killed = strengthTest(ctx, strength, size, 'missile', shot)
        }
      }
      ctx.emit('impact-interception', { ...shot, index, accepted, killed })
    }
    if (spent) expenditure.set(salvo, expenditure.get(salvo) + 1)
    ctx.emit('impact-interceptor', { ...details, warheads, fired, spent, killed })
  }
  if (!killed && indices) {
    round.decoys -= indices.size
    ctx.emit('impact-decoys-lost', { salvo: target.id, missile: round.id, lost: indices.size, remaining: round.decoys })
  }

  return killed
}

export const intercept = (ctx, arrivals) => {
  const interceptors = arrivals.filter((s) => s.targetType === 3 && !s.resolved && s.rounds.length && ctx.salvos.includes(s))
  if (!interceptors.length) return
  for (const salvo of interceptors) known(ctx, salvo.design.Size, 'interceptor-size')
  interceptors.sort((a, b) => b.design.Size - a.design.Size)
  const groups = new Map()
  const expenditure = new Map()
  for (const salvo of interceptors) {
    expenditure.set(salvo, 0)
    if (!groups.has(salvo.targetId)) groups.set(salvo.targetId, [])
    groups.get(salvo.targetId).push(salvo)
  }
  for (const [id, salvos] of groups) {
    const target = ctx.salvos.find((s) => s.id === id)
    if (!target || !target.rounds.length) {
      for (const salvo of salvos) ctx.emit('impact-no-target', { ...identity(salvo), count: salvo.rounds.length })
      continue
    }
    const slots = allocate(ctx, target, salvos)
    let kept = 0
    for (const slot of slots) {
      if (!slot.assignments.length || !interceptRound(ctx, target, slot, expenditure)) target.rounds[kept++] = slot.round
    }
    target.rounds.length = kept
    if (!kept) ctx.removeSalvo(target, 'intercepted')
  }
  for (const salvo of interceptors) {
    if (!salvo.rounds.length) continue
    const spent = expenditure.get(salvo)
    const count = salvo.rounds.length
    const retained = spent < count && known(ctx, salvo.design.Retargeting, 'interceptor-retargeting') !== 0 ? count - spent : 0
    ctx.emit('impact-interceptor-salvo', { ...identity(salvo), count, spent, retained, discarded: Math.max(0, count - spent - retained), endurance: salvo.endurance })
    if (retained) {
      // Interceptors keep the first entries by count, not the identities of the misses.
      salvo.rounds.length = retained
      salvo.resolved = true
    } else {
      ctx.removeSalvo(salvo, 'interception-complete')
    }
  }
}

const attraction = (ctx, salvo, target) => {
  let tonnes = ZERO
  for (const group of ctx.decoys) {
    if (group.targetId !== target.id || known(ctx, group.design.ShipDecoy, 'ship-decoy-flag') !== 1) continue
    const advantage = Math.max(0, known(ctx, salvo.design.ECCM, 'strike-eccm') - known(ctx, group.design.MissileECM, 'ship-decoy-ecm'))
    if (advantage >= 5) continue
    const count = fromDouble(known(ctx, group.count, 'ship-decoy-count'))
    const signature = fromDouble(known(ctx, group.design.WarheadStrength, 'ship-decoy-signature'))
    tonnes = add(tonnes, multiply(count, multiply(signature, fromDouble((5 - advantage) / 5))))
  }

  return tonnes
}

const impactProfile = (ctx, salvo, warheads) => {
  const { design } = salvo
  const laser = known(ctx, design.LaserWarhead, 'laser-strength')
  if (laser > 0) {
    const focus = known(ctx, design.LaserWarheadRangeModifier, 'laser-focus')
    const rangeKm = known(ctx, salvo.detonation, 'detonation-range')
    let damage = focus ? laser : 0
    if (focus && rangeKm > focus) damage = toNumber(divide(fromDouble(laser), divide(fromDouble(rangeKm), fromDouble(focus))))

    return { damage, radiation: 0, rangeKm }
  }
  const strength = known(ctx, design.WarheadStrength, 'warhead-strength')
  if (!strength) return null
  const split = (value) => toNumber(divide(fromDouble(value), fromDouble(warheads)))

  return { damage: split(strength), radiation: split(known(ctx, design.RadDamage, 'radiation-strength')), rangeKm: 0 }
}

const strikeShip = (ctx, salvo, target) => {
  const { design, rounds } = salvo
  const details = { ...identity(salvo), linkedShipId: target.id }
  const speed = effectiveSpeed(ctx, target)
  const level = Math.trunc(jammer(ctx, target, 192))
  const jam = level > 0 && level > known(ctx, design.ECCM, 'strike-eccm') ? 0.75 ** level : 1
  const chance = Math.min(100, chanceAgainst(ctx, salvo, speed, jam))
  const warheads = warheadCount(ctx, design)
  const count = rounds.length
  const hits = []
  let missed = 0
  for (const round of rounds) {
    const before = hits.length
    for (let warhead = 1; warhead <= warheads; warhead++) {
      const shot = { ...details, missile: round.id, warhead, threshold: chance }
      if (ctx.roll(100, 'impact-strike', shot) <= chance) hits.push(shot)
      else ctx.emit('impact-miss', shot)
    }
    const accurate = hits.length - before
    if (!accurate) rounds[missed++] = round
    ctx.emit('impact-parent', { ...details, missile: round.id, warheads, accurate, spent: accurate > 0 })
  }
  rounds.length = missed
  const decoys = hits.length ? attraction(ctx, salvo, target) : ZERO
  const tonnes = positive(decoys) ? multiply(fromDouble(50), fromDouble(known(ctx, target.shipClass.Size, 'decoy-target-size'))) : ZERO
  const total = positive(decoys) ? add(tonnes, decoys) : ZERO
  const diversion = positive(decoys) && { tonnes: toNumber(tonnes), decoys: toNumber(decoys), threshold: toNumber(divide(tonnes, total)) }
  let diverted = 0
  let profile
  let landed = 0
  for (const shot of hits) {
    if (diversion && compare(multiply(fromDouble(ctx.unit('impact-diversion', { ...shot, ...diversion })), total), tonnes) > 0) {
      diverted++
      ctx.emit('impact-diverted', shot)
    } else {
      if (profile === undefined) profile = impactProfile(ctx, salvo, warheads)
      if (profile) {
        landed++
        ctx.emit('impact-landed', { ...shot, ...profile })
      } else {
        ctx.emit('impact-no-warhead', shot)
      }
    }
  }
  if (landed) {
    target.ship.LastMissileHitTime = ctx.now
    ctx.hit({ actor: salvo.origin, targetId: salvo.targetId, weapon: null, ground: null, missile: design, ...profile, chance, count: landed })
  }
  const retained = missed && known(ctx, design.Retargeting, 'strike-retargeting') === 1 ? missed : 0
  ctx.emit('impact-salvo', { ...details, speed, level, jam, chance, count, warheads: count * warheads, spent: count - missed, missed, accurate: hits.length, diverted, landed, retained, discarded: missed - retained, endurance: salvo.endurance })
  if (retained) salvo.resolved = true
  else ctx.removeSalvo(salvo, 'strike-complete')
}

export const strike = (ctx, arrivals) => {
  for (const salvo of arrivals) {
    if (salvo.resolved || !salvo.rounds.length || !ctx.salvos.includes(salvo) || salvo.targetType !== 1) continue
    if (known(ctx, salvo.design.SecondStageID, 'second-stage') > 0) {
      deploy(ctx, salvo)
      continue
    }
    if (known(ctx, salvo.design.ShipDecoy, 'ship-decoy-flag') === 1) continue
    const target = ctx.ships.find((a) => a.id === (salvo.linkedShipId ?? salvo.targetId))
    if (!target) ctx.stop('strike-target', identity(salvo))
    if (known(ctx, target.ship.Destroyed, 'strike-target-state')) {
      ctx.emit('impact-no-target', identity(salvo))
      continue
    }
    strikeShip(ctx, salvo, target)
  }
}
