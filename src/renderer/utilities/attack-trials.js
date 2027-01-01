import { resolveAttack } from './attack-combat'
import { attackDraws } from './attack-draws'

export const ATTACK_MODEL = 'attack-1'
export const ATTACK_STREAM = 'event-1'
export const MAX_ATTACK_TRIALS = 100000
const CRITICAL = 1.959963984540054
const METRICS = [
  { id: 'shots', label: 'Direct hits / shots at target' },
  { id: 'warheads', label: 'Warheads landed / strike rolls' },
  { id: 'salvos', label: 'Salvos landing a hit / incoming salvos' },
  { id: 'penetration', label: 'Armour penetrated / trials' },
  { id: 'inward', label: 'Inward damage / trials' },
  { id: 'loss', label: 'Any component lost / trials' },
  { id: 'losses', label: 'Components lost per trial', unit: 'mean' },
  { id: 'destruction', label: 'Target destroyed / trials' },
]

const observe = (result, options) => {
  const target = result.ships[1].id
  let shots = 0
  let hits = 0
  let warheads = 0
  let landed = 0
  let penetration = 0
  let inward = 0
  let losses = 0
  const stages = new Map()
  const incoming = new Set()
  const delivered = new Set()
  for (const salvo of options.salvos ?? []) {
    if (salvo.targetType === 1 && salvo.targetId === target && salvo.design.ShipDecoy !== 1) incoming.add(salvo.id)
  }
  for (const event of result.events) {
    const { type, actor, targetId, salvo } = event
    // A deployed stage and subsequent attempts by a retained missile belong to their original salvo.
    if (type === 'flight-deploy') {
      const root = stages.get(salvo) ?? salvo
      stages.set(event.child, root)
      if (incoming.delete(event.child)) incoming.add(root)
    }
    if (targetId === target) {
      if ((type === 'direct-hit' || type === 'direct-miss') && event.targetType !== 3) {
        shots++
        if (type === 'direct-hit') hits++
      } else if ((type === 'launch-fired' && event.targetType === 1) || type === 'flight-target') {
        incoming.add(stages.get(salvo) ?? salvo)
      } else if (type === 'impact-salvo') {
        const root = stages.get(salvo) ?? salvo
        incoming.add(root)
        warheads += event.warheads
        landed += event.landed
        if (event.landed) delivered.add(root)
      }
    }
    if (actor !== target) continue
    if (type === 'hull-hit') {
      if (event.penetration > 0) penetration = 1
      if (event.inward > 0) inward = 1
    } else if (type === 'internal-loss' || type === 'direct-maintenance-loss') losses++
  }

  return [[hits, shots], [landed, warheads], [delivered.size, incoming.size], [penetration, 1], [inward, 1], [Number(losses > 0), 1], [losses, 1], [Number(Boolean(result.ships[1].ship.Destroyed)), 1]]
}

// One independent observation is an encounter, not a projectile. Keep the sums needed for the variance of hits minus rate times attempts.
const moments = () => ({ numerator: 0, denominator: 0, exposed: 0, xx: 0, xy: 0, yy: 0 })
const add = (m, [x, y]) => {
  m.numerator += x
  m.denominator += y
  if (y) m.exposed++
  m.xx += x * x
  m.xy += x * y
  m.yy += y * y
}
const residual = (m, rate) => Math.max(0, m.xx - 2 * rate * m.xy + rate ** 2 * m.yy)
const side = () => ({ replay: null, partial: null, totals: METRICS.map(moments) })
const record = (side, result, plan) => {
  const values = observe(result, plan.options)
  values.forEach((value, i) => add(side.totals[i], value))

  return values
}

const estimate = (m, i, n) => {
  const { numerator, denominator } = m
  const { id, label, unit = 'probability' } = METRICS[i]
  const value = denominator ? numerator / denominator : null
  const row = { id, label, numerator, denominator, value, low: null, high: null, unit }
  if (!denominator || n < 2) return row
  const variance = n / (n - 1) * residual(m, value) / denominator ** 2
  if (unit === 'mean') {
    if (!variance) return row
    const margin = CRITICAL * Math.sqrt(variance)
    row.low = Math.max(0, value - margin)
    row.high = value + margin
  } else {
    // Wilson for binary trial outcomes. For bursts use at most the effective count of exposure-weighted encounters, even if all shots hit or none do.
    const effective = denominator ** 2 / m.yy
    const count = denominator === n && m.yy === n ? n : variance && value > 0 && value < 1 ? Math.min(effective, value * (1 - value) / variance) : effective
    const z2 = CRITICAL ** 2
    const centre = count * value + z2 / 2
    const half = CRITICAL * Math.sqrt(count * value * (1 - value) + z2 / 4)
    row.low = value === 0 ? 0 : (centre - half) / (count + z2)
    row.high = value === 1 ? 1 : (centre + half) / (count + z2)
  }

  return row
}

// The two designs need not fire equally often. Estimate the covariance of their ratios from the four paired cross-products.
const change = (a, b, pairs, i, n, intervals) => {
  const { id, label, unit } = METRICS[i]
  const row = { id, label, numerator: 0, denominator: 0, value: null, low: null, high: null, unit: unit ?? 'difference' }
  if (!a.denominator || !b.denominator) {
    if (n && !a.denominator && !b.denominator) row.value = 0

    return row
  }
  const left = a.numerator / a.denominator
  const right = b.numerator / b.denominator
  const value = right - left
  row.denominator = n
  row.numerator = a.denominator === b.denominator && a.denominator === n ? b.numerator - a.numerator : value * n
  row.value = value
  if (!intervals || a.exposed < 2 || b.exposed < 2) return row
  const cross = pairs.xx - right * pairs.xy - left * pairs.yx + left * right * pairs.yy
  const sum = residual(a, left) / a.denominator ** 2 + residual(b, right) / b.denominator ** 2
  const variance = sum - 2 * cross / (a.denominator * b.denominator)
  if (variance <= Number.EPSILON * 16 * sum) return row
  const margin = CRITICAL * Math.sqrt(variance * n / (n - 1))
  row.low = unit === 'mean' ? value - margin : Math.max(-1, value - margin)
  row.high = unit === 'mean' ? value + margin : Math.min(1, value + margin)

  return row
}

const equipment = ({ id, mounted, working, design }) => ({ id, mounted, working, design: { Name: design?.Name ?? null, SDComponentID: design?.SDComponentID ?? id, ComponentTypeID: design?.ComponentTypeID ?? null } })
const snapshot = ({ id, ship, shipClass, damage, components, stock, recharges, acid, pod }) => ({ id, ship, shipClass, damage, components: components.map(equipment), stock, recharges, acid, pod: pod ?? null })
const replay = ({ now, events, draws, stopped, pending, ships }) => ({ now, events, draws, stopped, pending, ships: ships.map(snapshot) })
const pending = (result) => result.pending.salvos || result.pending.burns || result.pending.hits

export const runAttackTrials = ({ a, b, seed, rolls, count }, { progress, cancelled } = {}) => {
  if (!Number.isInteger(count) || count < 1 || count > MAX_ATTACK_TRIALS) throw new RangeError('Invalid trial count')
  if (!Number.isInteger(seed) || seed < 0 || seed > 0xffffffff) throw new RangeError('Invalid seed')
  if (rolls != null && (!Array.isArray(rolls) || b || count !== 1)) throw new RangeError('Supplied rolls require one unpaired replay')
  const left = side()
  const right = b && side()
  const pairs = b && METRICS.map(() => ({ xx: 0, xy: 0, yx: 0, yy: 0 }))
  const first = rolls == null && attackDraws(a, seed)
  const second = b && attackDraws(b, seed)
  let completed = 0
  let reason = null
  while (completed < count) {
    if (cancelled?.()) {
      reason = 'cancelled'
      break
    }
    const x = resolveAttack(a.scenario, { ...a.options, limit: 30000, cancelled, rolls, draw: first && first(completed) })
    const y = b && x.stopped?.reason !== 'cancelled' && resolveAttack(b.scenario, { ...b.options, limit: 30000, cancelled, draw: second(completed) })
    reason = y?.stopped?.reason === 'cancelled' ? 'cancelled' : x.stopped?.reason ?? y?.stopped?.reason ?? (pending(x) || (y && pending(y)) ? 'pending' : null)
    if (!completed || reason) {
      const slot = completed ? 'partial' : 'replay'
      left[slot] = replay(x)
      if (y) right[slot] = replay(y)
    }
    if (reason) break
    const av = record(left, x, a)
    if (y) {
      const bv = record(right, y, b)
      pairs.forEach((pair, i) => {
        const [ax, ay] = av[i]
        const [bx, by] = bv[i]
        pair.xx += ax * bx
        pair.xy += ax * by
        pair.yx += ay * bx
        pair.yy += ay * by
      })
    }
    completed++
    progress?.(completed, count)
  }
  const incomplete = completed !== count
  const finish = ({ replay, partial, totals }) => ({ replay, partial, rows: totals.map((m, i) => estimate(m, i, incomplete ? 0 : completed)) })
  const differences = pairs ? pairs.map((pair, i) => change(left.totals[i], right.totals[i], pair, i, completed, !incomplete)) : []

  return { completed, requested: count, incomplete, reason, a: finish(left), b: right ? finish(right) : null, differences }
}
