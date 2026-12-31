import { MAX_ATTACK_TRIALS } from './attack-trials'
import { RUN_STATUS } from './search-run'

const MAX_WORKER_MS = 30000
const whole = (raw) => /^\d+$/.test(String(raw).trim()) ? Number(raw) : NaN
const duration = (plan) => plan.options.increments.reduce((total, step) => total + step.seconds, 0)

export const attackRequest = ({ current, saved, mode, seed, trials, supplied }) => {
  const sampling = mode === 'trials'
  const count = sampling ? whole(trials) : 1
  const number = mode === 'rolls' ? 0 : whole(seed)
  if (!Number.isInteger(number) || number < 0 || number > 4294967295) throw new RangeError('Enter a whole seed from 0 to 4294967295.')
  if (!Number.isInteger(count) || count < (sampling ? 2 : 1) || count > MAX_ATTACK_TRIALS) throw new RangeError(`Enter a whole number of trials from 2 to ${MAX_ATTACK_TRIALS}.`)
  let rolls = null
  if (mode === 'rolls') {
    const text = supplied.trim()
    if (!text) throw new RangeError('Enter the rolls in order, or choose a seeded attack.')
    const entries = text.split(/\s*,\s*|\s+/)
    if (entries.length > 30000) throw new RangeError('Supply at most 30,000 rolls for one attack.')
    rolls = entries.map((entry, index) => {
      const value = Number(entry)
      if (!/^(?:\d+\.?\d*|\.\d+)$/.test(entry) || !(Number.isSafeInteger(value) || value < 1)) throw new RangeError(`Check roll ${index + 1}. Use whole numbers for dice and fractions below 1 for random draws.`)

      return value
    })
  }
  const paired = sampling && saved
  if (paired && duration(saved) !== duration(current)) throw new RangeError('Use the same total duration for A and B.')

  return { a: paired ? saved : current, b: paired ? current : null, seed: number, rolls, count }
}

// Termination must also interrupt a single large engagement, not just the gap between trials.
export const attackJob = (input, progress) => {
  const worker = new Worker(new URL('./attack-worker.js', import.meta.url), { type: 'module' })
  let result
  let settle
  const finished = new Promise((resolve) => { settle = resolve })
  const job = {
    status: RUN_STATUS.RUNNING,
    finished,
    outcome: () => result,
    cancel: () => finish(RUN_STATUS.CANCELLED, { error: 'Calculation cancelled. No results were published.' }),
    invalidate: () => finish(RUN_STATUS.INVALIDATED),
  }
  const finish = (status, data) => {
    if (job.status !== RUN_STATUS.RUNNING) return
    clearTimeout(deadline)
    worker.terminate()
    job.status = status
    result = data
    settle()
  }
  const deadline = setTimeout(() => finish(RUN_STATUS.TRUNCATED, { error: 'Stopped after 30 seconds. Try fewer trials or a shorter attack.' }), MAX_WORKER_MS)
  worker.onerror = () => finish(RUN_STATUS.FAILED, { error: 'The attack calculation failed. Retry with a smaller encounter.' })
  worker.onmessage = ({ data }) => {
    if (job.status !== RUN_STATUS.RUNNING) return
    if (data.done != null) progress(data.done, data.total)
    else if (data.error) finish(RUN_STATUS.FAILED, data)
    else finish(data.outcome.incomplete ? RUN_STATUS.TRUNCATED : RUN_STATUS.COMPLETE, data)
  }
  try {
    worker.postMessage(input)
  } catch (error) {
    job.invalidate()
    throw error
  }

  return job
}
