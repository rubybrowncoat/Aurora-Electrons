import { prepareActors } from './attack-actors'
import { planIncrement } from './attack-clock'
import { closeDefence, defend } from './attack-defence'
import { beginFireIncrement, fireDirect } from './attack-direct'
import { moveSalvos, sweep } from './attack-flight'
import { applyHit, tickAcid } from './attack-hull'
import { launchDecoys, launchInterceptors, launchOffence, launchReadyOrdnance } from './attack-launch'
import { afterRecord, finishDamage, recover } from './attack-recovery'
import { attackContext, IncompleteAttack, known } from './attack-state'
import { intercept, strike } from './attack-strike'

const hitSalvo = (ctx, { actor, salvo, count, weapon }) => {
  if (!ctx.salvos.includes(salvo)) return
  const killed = Math.min(count, salvo.rounds.length)
  salvo.rounds.length -= killed
  ctx.emit('direct-salvo', { actor, salvo: salvo.id, weapon: weapon.SDComponentID, killed, overkill: count - killed })
  if (!salvo.rounds.length) ctx.removeSalvo(salvo, 'direct-fire')
}

// A salvo's impacts can disable a defender before the next sensor sweep. Collected fire in the current batch is already committed.
export const applyAttackBatch = (ctx) => {
  if (!ctx.hits.length) return
  for (const record of ctx.hits) {
    if (record.salvo) {
      hitSalvo(ctx, record)
      continue
    }
    const a = ctx.ships.find((ship) => ship.id === record.targetId)
    if (!a) ctx.stop('unknown-target', { targetId: record.targetId })
    if (a.ship.Destroyed) {
      ctx.emit('target-gone', { actor: record.actor, targetId: a.id, count: record.count })
      continue
    }
    record.inward = 0
    for (let i = 0; i < record.count; i++) {
      ctx.check()
      ctx.hitOrigin = record.origins?.[i]
      const hit = applyHit(ctx, a, record)
      ctx.hitOrigin = undefined
      record.inward += hit.inward
      if (hit.destroyed) break
      if (hit.inward) record.penetratedAlive = true
    }
    afterRecord(ctx, a, record)
  }
  for (const phase of ['losses', 'speed']) {
    for (const a of ctx.ships) {
      if (!a.ship.Destroyed) finishDamage(ctx, a, phase)
    }
  }
  ctx.hits.length = 0
}

const resolveArrivals = (ctx, arrivals) => {
  if (!arrivals.length) return
  defend(ctx, arrivals, false)
  const live = arrivals.filter((salvo) => !salvo.resolved && salvo.rounds.length && ctx.salvos.includes(salvo))
  live.sort((a, b) => b.design.Size - a.design.Size)
  intercept(ctx, live)
  const incoming = live.filter((s) => s.targetType !== 3 && s.rounds.length && ctx.salvos.includes(s))
  launchDecoys(ctx, incoming)
  for (const salvo of incoming) {
    const one = [salvo]
    closeDefence(ctx, one)
    strike(ctx, one)
  }
  ctx.decoys.length = 0
}

const move = (ctx) => {
  for (const a of ctx.ships) {
    if (a.ship.Destroyed) continue
    const { fleet, velocity } = a
    fleet.IncrementStartX = fleet.Xcor
    fleet.IncrementStartY = fleet.Ycor
    fleet.Xcor += velocity.x * ctx.seconds
    fleet.Ycor += velocity.y * ctx.seconds
  }
  launchReadyOrdnance(ctx)
  resolveArrivals(ctx, moveSalvos(ctx))
  for (let i = ctx.salvos.length - 1; i >= 0; i--) {
    const salvo = ctx.salvos[i]
    if (salvo.design.ShipDecoy === 1) ctx.removeSalvo(salvo, 'decoy-cleared')
  }
  applyAttackBatch(ctx)
  sweep(ctx)
  for (const a of ctx.ships) {
    if (a.ship.Destroyed) continue
    if (!a.delayAssigned) {
      a.ship.FireDelay = Math.max(0, a.ship.FireDelay - ctx.seconds)
      a.ship.SensorDelay = Math.max(0, a.ship.SensorDelay - ctx.seconds)
    }
    a.delayAssigned = false
    a.fleet.IncrementStartX = a.fleet.Xcor
    a.fleet.IncrementStartY = a.fleet.Ycor
  }
}

const phaseEnabled = (ctx) => ctx.ships.some(({ ship, controls }) => !ship.Destroyed && !ship.MothershipID && (!ship.FireDelay || !ship.SensorDelay) && controls.some((row) => known(ctx, row.OpenFire, 'open-fire') || known(ctx, row.PointDefenceMode, 'defence-mode'))) || ctx.ground.some((g) => g.atPopulation && g.hostile && g.selection && g.units > g.timers.length)

const endFire = (ctx, globalFire) => {
  if (!(globalFire ?? phaseEnabled(ctx))) {
    ctx.emit('fire-phase-skipped')

    return
  }
  if (ctx.salvos.some((salvo) => Object.values(salvo.contacts).some((row) => row.updated === ctx.now && row.hostile))) {
    defend(ctx, ctx.salvos, true)
    launchInterceptors(ctx)
  }
  launchOffence(ctx)
  fireDirect(ctx)
  // Old burns change the grid before this batch lands, but their inward record follows collected fire.
  const burning = ctx.ships.filter((a) => !a.ship.Destroyed && a.acid.length)
  burning.sort((a, b) => a.acid[0].BurnOrder - b.acid[0].BurnOrder)
  for (const a of burning) tickAcid(ctx, a)
  applyAttackBatch(ctx)
  sweep(ctx, true)
}

export const advanceCombat = (ctx, increment) => {
  for (let i = ctx.salvos.length - 1; i >= 0; i--) {
    const salvo = ctx.salvos[i]
    if (salvo.resolved && salvo.speed > 0 && salvo.endurance <= 0) ctx.removeSalvo(salvo, 'exhausted')
  }
  planIncrement(ctx, increment)
  beginFireIncrement(ctx)
  while (ctx.elapsed < ctx.planned) {
    ctx.check()
    ctx.now += ctx.seconds
    ctx.elapsed += ctx.seconds
    move(ctx)
    if (ctx.planned !== 5 && ctx.elapsed >= increment.interruptAfter) break
  }
  for (const phase of ['components', 'armour']) {
    for (const a of ctx.ships) recover(ctx, a, ctx.elapsed, phase)
  }
  endFire(ctx, increment.globalFire)
  for (const a of ctx.ships) {
    for (const control of a.controls) control.FiredThisPhase = 0
  }
  ctx.emit('increment-end', { elapsed: ctx.elapsed, planned: ctx.planned, salvos: ctx.salvos.length })
}

// Run only the supplied opportunities. An exhausted roll stream or missing observation is not a miss, an empty chart or a kill.
export const resolveAttack = (scenario, options = {}) => {
  const { ground = [], salvos = [], sensors = [], rolls, draw, limit, cancelled, increments = [{ seconds: 5 }] } = options
  const ctx = attackContext({ ...structuredClone({ ground, salvos, sensors }), now: scenario.scope.GameTime, rolls, draw, limit, cancelled })
  let stopped = null
  try {
    known(ctx, ctx.now, 'game-time')
    prepareActors(ctx, scenario, options)
    if (!increments.length) ctx.stop('no-increments')
    for (const increment of increments) {
      advanceCombat(ctx, increment)
      if (ctx.ships.every((a) => a.ship.Destroyed)) break
    }
  } catch (error) {
    if (!(error instanceof IncompleteAttack)) throw error
    stopped = { reason: error.reason, ...error.details, time: ctx.now }
  }
  const { now, ships, events, draws } = ctx
  const pending = { salvos: ctx.salvos.length, burns: ships.reduce((total, a) => total + a.acid.length, 0), hits: ctx.hits.length }

  return { now, ships, salvos: ctx.salvos, ground: ctx.ground, events, draws, pending, stopped }
}
