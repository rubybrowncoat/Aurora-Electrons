import { armourSalvoPlan, armourTrialPlan, prepareArmourTrials } from './armour-replay'
import { createRun, TERMINATION } from './search-run'

export const SAMPLE_MODEL = 'armour-grid-1'
export const SAMPLE_STREAM = 'mulberry32-indexed-1'
export const SALVO_MODEL = 'armour-salvo-1'
export const SALVO_STREAM = 'mulberry32-salvo-1'
export const MAX_TRIALS = 100000
export const MAX_SALVOS = 32
export const MAX_SALVO_HITS = 1000
const CRITICAL = 1.959963984540054
const PROBABILITIES = ['breach', 'penetration']
const PERCENTILES = [10, 50, 90, 95]

// Two slots per hit, even on shield stops. Width and protection can change without shifting any later draw.
export const armourDraw = (seed, trial, shot, purpose) => {
  const offset = trial * 200 + shot * 2 + purpose + 1
  let t = (seed + Math.imul(offset, 0x6D2B79F5)) >>> 0

  t = Math.imul(t ^ (t >>> 15), t | 1)
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296
}

const tally = () => ({ n: 0, breach: 0, penetration: 0, bypass: 0, electronicBypass: 0, bins: new Map() })
const record = (totals, hit) => {
  totals.n++
  totals.breach += Number(hit.breached)
  totals.penetration += Number(hit.penetration > 0)
  totals.bypass = hit.bypass
  totals.electronicBypass = hit.electronicBypass || 0
  totals.bins.set(hit.penetration, (totals.bins.get(hit.penetration) || 0) + 1)
}

// Wilson score bounds stay meaningful when no trial or every trial succeeds.
const estimate = (events, n) => {
  const value = events / n
  const z2 = CRITICAL ** 2
  const centre = events + z2 / 2
  const half = CRITICAL * Math.sqrt(events * (1 - value) + z2 / 4)

  return { events, value, low: events === 0 ? 0 : (centre - half) / (n + z2), high: events === n ? 1 : (centre + half) / (n + z2) }
}

const meanOf = (sum, n) => Number(sum / BigInt(n)) + Number(sum % BigInt(n)) / n
const totalOf = ({ bins }) => {
  let total = 0n

  for (const [amount, frequency] of bins) total += BigInt(amount) * BigInt(frequency)
  return total
}

const distribution = ({ n, breach, penetration, bypass, electronicBypass, bins }, points) => {
  if (!n) return null
  const histogram = [...bins].sort(([a], [b]) => a - b)
  const percentiles = {}
  let total = 0
  let index = 0

  for (const [amount, frequency] of histogram) {
    total += frequency
    while (index < PERCENTILES.length && total * 100 >= n * PERCENTILES[index]) {
      percentiles[PERCENTILES[index++]] = amount
    }
  }
  return { breach: estimate(breach, n), penetration: estimate(penetration, n), mean: meanOf(points, n), bypass, electronicBypass, histogram, percentiles }
}

const pairedEstimate = (a, b, discordant, n) => {
  const value = (b.events - a.events) / n
  const error = n < 2 ? null : Math.sqrt(Math.max(0, discordant - n * value ** 2) / (n * (n - 1)))

  return { value, discordant, standardError: error }
}

const summary = (left, right, differences) => {
  const first = totalOf(left)
  const second = right && totalOf(right)
  const a = distribution(left, first)
  const b = right && distribution(right, second)
  const delta = b ? {
    ...Object.fromEntries(PROBABILITIES.map((key) => [key, pairedEstimate(a[key], b[key], differences[key], left.n)])),
    mean: meanOf(second - first, left.n),
    percentiles: Object.fromEntries(PERCENTILES.map((p) => [p, b.percentiles[p] - a.percentiles[p]])),
  } : null

  return { completed: left.n, a, b, delta }
}

const counts = (total, evaluated) => ({ total, evaluated, pruned: 0, unexplored: total - evaluated, feasible: evaluated, retained: evaluated, prunedBy: {} })

function * sample(input, pace) {
  const { count, seed } = input
  const left = tally()
  const right = input.b && tally()
  const differences = { breach: 0, penetration: 0 }
  const snapshot = () => ({ ...summary(left, right, differences), counts: counts(count, left.n), termination: null })
  const checkpoint = { progress: 0, counts: counts(count, 0), snapshot }
  const patterns = new Map()
  const a = yield * prepareArmourTrials(armourTrialPlan(input.a), patterns, pace, checkpoint)
  const b = input.b ? yield * prepareArmourTrials(armourTrialPlan(input.b), patterns, pace, checkpoint) : null
  let trial = 0
  const draw = (shot, purpose) => armourDraw(seed, trial, shot, purpose)

  while (trial < count) {
    const first = a(draw)
    record(left, first)
    if (b) {
      const second = b(draw)

      record(right, second)
      differences.breach += Number(first.breached !== second.breached)
      differences.penetration += Number((first.penetration > 0) !== (second.penetration > 0))
    }
    trial++
    if (trial < count && (trial % 256 === 0 || pace.expired())) yield { progress: trial / count, counts: counts(count, trial), snapshot }
  }
  return { ...snapshot(), termination: TERMINATION.EXHAUSTED }
}

const validateSample = (count, seed) => {
  if (!Number.isSafeInteger(seed) || seed < 0 || seed > 0xffffffff) throw new RangeError('Enter a whole seed from 0 to 4,294,967,295.')
  if (!Number.isSafeInteger(count) || count < 1 || count > MAX_TRIALS) throw new RangeError('Enter 1 to 100,000 trials.')
}

export const armourSampleRun = ({ a, b = null, count, seed }, options = {}) => {
  validateSample(count, seed)
  const input = structuredClone({ a, b, count, seed, model: SAMPLE_MODEL, stream: SAMPLE_STREAM })

  return createRun({ kind: 'armour-samples', input, domain: { total: count, signature: SAMPLE_STREAM }, budget: { ms: 30000 }, now: options.now, search: (pace) => sample(input, pace) })
}

function * salvo({ count, seed, minLayers, maxLayers }, plan, pace) {
  let completed = 0
  const totals = Array.from({ length: maxLayers - minLayers + 1 }, (_, index) => ({ layers: minLayers + index, points: 0n, penetration: 0, breach: 0, pending: null }))
  const snapshot = () => ({
    completed,
    rows: completed ? totals.map(({ layers, points, penetration, breach }) => ({ layers, mean: meanOf(points, completed), penetration: estimate(penetration, completed), breach: estimate(breach, completed), bypass: plan.bypass })) : [],
    counts: counts(count, completed),
    termination: null,
  })
  const checkpoint = () => ({ progress: completed / count, counts: counts(count, completed), snapshot })
  const simulate = yield * prepareArmourTrials(plan, new Map(), pace, checkpoint())
  // Each block of 100 hits occupies a separate bank of trials. The first bank matches the manual sample stream.
  const draws = new Float64Array(2 * plan.hits.length)
  const draw = (shot, purpose) => draws[2 * shot + purpose]

  while (completed < count) {
    for (let shot = 0; shot < plan.hits.length; shot++) {
      const trial = completed + Math.floor(shot / 100) * MAX_TRIALS

      draws[2 * shot] = armourDraw(seed, trial, shot % 100, 0)
      if (plan.hits[shot].complement !== null) draws[2 * shot + 1] = armourDraw(seed, trial, shot % 100, 1)
    }
    for (const row of totals) {
      row.pending = simulate(draw, row.layers)
      if (row.layers !== maxLayers && pace.expired()) yield checkpoint()
    }
    for (const row of totals) {
      row.points += BigInt(row.pending.penetration)
      row.penetration += Number(row.pending.penetration > 0)
      row.breach += Number(row.pending.breached)
    }
    completed++
    if (completed < count && (completed % 256 === 0 || pace.expired())) yield checkpoint()
  }
  return { ...snapshot(), termination: TERMINATION.EXHAUSTED }
}

export const armourSalvoRun = ({ width, minLayers, maxLayers, shields, recharge, groups, count, seed }, options = {}) => {
  validateSample(count, seed)
  const plan = armourSalvoPlan({ width, minLayers, maxLayers, shields, recharge, groups }, MAX_SALVOS, MAX_SALVO_HITS)
  const input = structuredClone({
    width,
    minLayers,
    maxLayers,
    shields,
    recharge,
    groups: groups.map(({ family, damage, hits, retardation, delay, weapon }) => ({ family, damage, hits, retardation, delay, ...(weapon ? { weapon } : {}) })),
    count,
    seed,
    model: SALVO_MODEL,
    stream: SALVO_STREAM,
  })

  return createRun({ kind: 'armour-salvo', input, domain: { total: count, signature: SALVO_STREAM }, budget: { ms: 30000 }, now: options.now, search: (pace) => salvo(input, plan, pace) })
}
