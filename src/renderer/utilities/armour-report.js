import { MAX_TRIALS, SAMPLE_MODEL, SAMPLE_STREAM } from './armour-samples'
import { armourTrialPlan } from './armour-replay'

const FORMAT = 'aurora-electrons-armour-analysis'
const VERSION = 1
export const MAX_REPORT_BYTES = 8 * 1024 * 1024
const TARGET_FIELDS = ['width', 'thickness', 'noArmour', 'shields', 'sizeHS', 'damage']
const SHOT_FIELDS = ['family', 'damage', 'retardation']
const record = (value) => value !== null && typeof value === 'object' && !Array.isArray(value)
const shape = (value, names) => record(value) && Object.keys(value).length === names.length && names.every((name) => Object.hasOwn(value, name))

// A comparison holds historical figures. It cannot resolve a ship, class or observation in the open save.
export const sampleScenario = (target, shots, provenance) => {
  return {
    target: { width: target.noArmour ? null : target.width, thickness: target.noArmour ? null : target.thickness, noArmour: target.noArmour, shields: target.shields, sizeHS: target.sizeHS, damage: target.damage.map(({ column, depth }) => ({ column, depth })).sort((a, b) => a.column - b.column) },
    shots: shots.map(({ family, damage, retardation }) => ({ family, damage, retardation: family === 'meson' ? retardation : null })),
    provenance,
  }
}

export const changedInputs = (a, b) => {
  if (!b) return []
  const changes = []
  const compare = (field, left, right) => {
    if (JSON.stringify(left) !== JSON.stringify(right)) changes.push({ field, left, right })
  }

  for (const name of TARGET_FIELDS) compare(name, a.target[name], b.target[name])
  for (let i = 0; i < Math.max(a.shots.length, b.shots.length); i++) compare(`Hit ${i + 1}`, a.shots[i] || null, b.shots[i] || null)
  return changes
}

export const armourReport = (outcome) => {
  if (!outcome || outcome.incomplete || !outcome.result) throw new RangeError('Only a completed analysis can be exported.')
  const { input } = outcome.descriptor
  const { a, b, delta, completed } = outcome.result

  return {
    format: FORMAT,
    version: VERSION,
    input,
    changes: changedInputs(input.a, input.b),
    summary: { completed, a, b, delta },
    limits: ['Successful hits only. No component damage or survival prediction.', 'One uniform per trial and hit maps to 1 + floor(width × uniform). Meson retardation uses a separate draw.', 'Grid penetration excludes direct bypass and extra intensity damage. No shield recharge or repairs.'],
  }
}

const checkedScenario = (value) => {
  if (!shape(value, ['target', 'shots', 'provenance']) || !shape(value.target, TARGET_FIELDS) || !record(value.provenance) || typeof value.provenance.kind !== 'string') throw new RangeError('The analysis lacks a target or its source.')
  const { target, shots, provenance } = value

  if (!Array.isArray(target.damage) || target.damage.length > 10000 || !target.damage.every((entry) => shape(entry, ['column', 'depth']))) throw new RangeError('Invalid initial armour damage.')
  if (!Array.isArray(shots) || shots.length > 100 || !shots.every((shot) => shape(shot, SHOT_FIELDS) && typeof shot.family === 'string' && Number.isFinite(shot.damage) && (shot.family === 'meson' ? Number.isFinite(shot.retardation) : shot.retardation === null))) throw new RangeError('Invalid or unsupported shot list.')
  if (target.noArmour && (target.width !== null || target.thickness !== null)) throw new RangeError('An unarmoured target has no grid.')
  if (JSON.stringify(provenance).length > 16384) throw new RangeError('The source record is too large.')
  armourTrialPlan(value)
  return sampleScenario(target, shots, provenance)
}

// Only the checked inputs are replayed. A stored result is never displayed as a new calculation.
export const readArmourReport = (text) => {
  if (typeof text !== 'string' || text.length > MAX_REPORT_BYTES) throw new RangeError('Choose an armour analysis file up to 8 MB.')
  let parsed

  try {
    parsed = JSON.parse(text)
  } catch {
    throw new RangeError('The file is not valid JSON.')
  }
  if (parsed?.format !== FORMAT || parsed.version !== VERSION || parsed.input?.model !== SAMPLE_MODEL || parsed.input?.stream !== SAMPLE_STREAM) throw new RangeError('The file format, armour model or random stream is not supported.')
  const { a, b, count, seed } = parsed.input

  if (!Number.isSafeInteger(count) || count < 1 || count > MAX_TRIALS || !Number.isSafeInteger(seed) || seed < 0 || seed > 0xffffffff) throw new RangeError('The seed or trial count is outside the supported range.')
  return { a: checkedScenario(a), b: b === null ? null : checkedScenario(b), count, seed }
}
