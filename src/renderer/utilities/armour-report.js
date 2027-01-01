import { MAX_SALVO_HITS, MAX_SALVOS, MAX_TRIALS, SALVO_MODEL, SALVO_STREAM, SAMPLE_MODEL, SAMPLE_STREAM } from './armour-samples'
import { armourSalvoPlan, armourTrialPlan } from './armour-replay'

const FORMAT = 'aurora-electrons-armour-analysis'
const VERSION = 1
export const SALVO_FORMAT = 'aurora-electrons-armour-salvo'
export const SALVO_VERSION = 1
export const MAX_REPORT_BYTES = 8 * 1024 * 1024
export const SALVO_ASSUMPTIONS = Object.freeze([
  'Each trial starts with intact armour and full shields.',
  'Hits resolve in the listed salvo order; shields recharge only during gaps between salvos, up to full strength.',
  'All thicknesses face the same impact columns and meson draws on each trial.',
])
export const SALVO_OMISSIONS = Object.freeze([
  'Calculation stops at the hull: no component losses, repairs or ship survival are modelled.',
  'Extra intensity damage is excluded.',
  'A breach opens a hole in the grid and is not itself internal damage.',
  'Electronic bypass affects electronics only and is kept separate from grid penetration.',
])
const TARGET_FIELDS = ['width', 'thickness', 'noArmour', 'shields', 'sizeHS', 'damage']
const SHOT_FIELDS = ['family', 'damage', 'retardation']
const SALVO_TARGET_FIELDS = ['width', 'minLayers', 'maxLayers', 'shields', 'recharge', 'noArmour', 'intactArmour']
const SALVO_GROUP_FIELDS = ['family', 'damage', 'hits', 'retardation', 'delay']
const FORBIDDEN_KEYS = new Set(['__proto__', 'constructor', 'prototype'])
const record = (value) => value !== null && typeof value === 'object' && !Array.isArray(value)
const shape = (value, names) => record(value) && Object.keys(value).length === names.length && names.every((name) => Object.hasOwn(value, name))
const utf8Bytes = (text) => new TextEncoder().encode(text).length
const hasForbiddenKey = (value) => {
  if (Array.isArray(value)) return value.some(hasForbiddenKey)
  if (!record(value)) return false
  return Object.keys(value).some((key) => FORBIDDEN_KEYS.has(key) || hasForbiddenKey(value[key]))
}
const parseReportJson = (text) => {
  if (typeof text !== 'string' || utf8Bytes(text) > MAX_REPORT_BYTES) throw new RangeError('Choose an armour analysis file up to 8 MB.')
  let parsed

  try {
    parsed = JSON.parse(text)
  } catch {
    throw new RangeError('The file is not valid JSON.')
  }
  if (!record(parsed) || hasForbiddenKey(parsed)) throw new RangeError('The file contains an invalid record structure.')
  return parsed
}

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

export const armourSalvoReport = (outcome) => {
  if (!outcome || outcome.incomplete || outcome.descriptor?.kind !== 'armour-salvo' || !outcome.result || outcome.result.completed !== outcome.descriptor.input.count) {
    throw new RangeError('Only a completed salvo comparison can be exported.')
  }
  const { width, minLayers, maxLayers, shields, recharge, groups, count, seed } = outcome.descriptor.input

  return {
    format: SALVO_FORMAT,
    version: SALVO_VERSION,
    model: SALVO_MODEL,
    stream: SALVO_STREAM,
    input: {
      target: { width, minLayers, maxLayers, shields, recharge, noArmour: false, intactArmour: true },
      groups: structuredClone(groups),
      count,
      seed,
      model: SALVO_MODEL,
      stream: SALVO_STREAM,
    },
    assumptions: [...SALVO_ASSUMPTIONS],
    omissions: [...SALVO_OMISSIONS],
    summary: { completed: outcome.result.completed, requested: count, rows: structuredClone(outcome.result.rows) },
  }
}

export const armourReport = (outcome) => {
  if (outcome?.descriptor?.kind === 'armour-salvo') return armourSalvoReport(outcome)
  if (!outcome || outcome.incomplete || !outcome.result) throw new RangeError('Only a completed analysis can be exported.')
  const { input } = outcome.descriptor
  const { a, b, delta, completed } = outcome.result

  return {
    format: FORMAT,
    version: VERSION,
    input,
    changes: changedInputs(input.a, input.b),
    summary: { completed, a, b, delta },
    limits: ['Successful hits only. Calculation stops at the hull: no component losses, repairs or survival prediction.', 'One uniform per trial and hit maps to 1 + floor(width × uniform). Meson retardation uses a separate draw.', 'Grid penetration excludes direct bypass and extra intensity damage. No shield recharge or repairs.'],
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
  const parsed = parseReportJson(text)

  if (parsed.format !== FORMAT || parsed.version !== VERSION || parsed.input?.model !== SAMPLE_MODEL || parsed.input?.stream !== SAMPLE_STREAM) throw new RangeError('The file format, armour model or random stream is not supported.')
  const { a, b, count, seed } = parsed.input

  if (!Number.isSafeInteger(count) || count < 1 || count > MAX_TRIALS || !Number.isSafeInteger(seed) || seed < 0 || seed > 0xffffffff) throw new RangeError('The seed or trial count is outside the supported range.')
  return { a: checkedScenario(a), b: b === null ? null : checkedScenario(b), count, seed }
}

const isStringList = (value) => Array.isArray(value) && value.length > 0 && value.length <= 32 && value.every((item) => typeof item === 'string' && item.trim().length > 0) && JSON.stringify(value).length <= 16384
const validEstimate = (value, maxEvents) => shape(value, ['events', 'value', 'low', 'high']) && Number.isSafeInteger(value.events) && value.events >= 0 && value.events <= maxEvents && [value.value, value.low, value.high].every((item) => typeof item === 'number' && Number.isFinite(item) && item >= 0 && item <= 1)
const validSalvoRow = (row, expectedLayers, maxEvents) => shape(row, ['layers', 'mean', 'penetration', 'breach', 'bypass']) && row.layers === expectedLayers && typeof row.mean === 'number' && Number.isFinite(row.mean) && row.mean >= 0 && Number.isSafeInteger(row.bypass) && row.bypass >= 0 && validEstimate(row.penetration, maxEvents) && validEstimate(row.breach, maxEvents)
const validSalvoGroup = (group) => record(group) && (shape(group, SALVO_GROUP_FIELDS) || shape(group, [...SALVO_GROUP_FIELDS, 'weapon']))

export const readArmourSalvoReport = (text) => {
  const parsed = parseReportJson(text)

  if (parsed.format !== SALVO_FORMAT) throw new RangeError('The file format is not a supported ordered salvo report.')
  if (parsed.version !== SALVO_VERSION) throw new RangeError('The salvo report version is not supported.')
  if (parsed.model !== SALVO_MODEL) throw new RangeError('The salvo model version is not supported.')
  if (parsed.stream !== SALVO_STREAM) throw new RangeError('The salvo random stream is not supported.')
  if (!shape(parsed, ['format', 'version', 'model', 'stream', 'input', 'assumptions', 'omissions', 'summary'])) throw new RangeError('The salvo report is missing required fields or has unexpected fields.')
  if (!shape(parsed.input, ['target', 'groups', 'count', 'seed', 'model', 'stream']) || parsed.input.model !== SALVO_MODEL || parsed.input.stream !== SALVO_STREAM) throw new RangeError('The salvo report inputs, model or random stream are invalid.')
  const { target, groups, count, seed } = parsed.input

  if (!shape(target, SALVO_TARGET_FIELDS) || target.noArmour !== false || target.intactArmour !== true) throw new RangeError('The salvo report target must describe an intact armoured grid.')
  if (!Number.isSafeInteger(count) || count < 1 || count > MAX_TRIALS || !Number.isSafeInteger(seed) || seed < 0 || seed > 0xffffffff) throw new RangeError('The seed or trial count is outside the supported range.')
  if (!Array.isArray(groups) || !groups.every(validSalvoGroup)) throw new RangeError('The salvo report contains an invalid salvo list.')
  armourSalvoPlan({ width: target.width, minLayers: target.minLayers, maxLayers: target.maxLayers, shields: target.shields, recharge: target.recharge, groups }, MAX_SALVOS, MAX_SALVO_HITS)
  if (!isStringList(parsed.assumptions) || !isStringList(parsed.omissions)) throw new RangeError('The salvo report must list its assumptions and omissions.')
  const { summary } = parsed
  const expectedRows = target.maxLayers - target.minLayers + 1

  if (!shape(summary, ['completed', 'requested', 'rows']) || summary.completed !== count || summary.requested !== count || !Array.isArray(summary.rows) || summary.rows.length !== expectedRows) throw new RangeError('The salvo report trial counts or thickness rows are invalid.')
  for (let i = 0; i < expectedRows; i++) {
    if (!validSalvoRow(summary.rows[i], target.minLayers + i, count)) throw new RangeError('The salvo report contains invalid result figures.')
  }
  const normalizedGroups = groups.map(({ family, damage, hits, retardation, delay, weapon }) => ({ family, damage, hits, retardation, delay, ...(weapon ? { weapon } : {}) }))

  return {
    input: { width: target.width, minLayers: target.minLayers, maxLayers: target.maxLayers, shields: target.shields, recharge: target.recharge, groups: normalizedGroups, count, seed, model: SALVO_MODEL, stream: SALVO_STREAM },
    target: { ...target },
    assumptions: [...parsed.assumptions],
    omissions: [...parsed.omissions],
    summary: structuredClone(summary),
  }
}

const sameEstimate = (a, b) => a.events === b.events && a.value === b.value && a.low === b.low && a.high === b.high
const sameSalvoGroup = (a, b) => a.family === b.family && a.damage === b.damage && a.hits === b.hits && a.retardation === b.retardation && a.delay === b.delay && (a.weapon || null) === (b.weapon || null)
const sameSalvoInput = (a, b) => Boolean(a && b) && a.width === b.width && a.minLayers === b.minLayers && a.maxLayers === b.maxLayers && a.shields === b.shields && a.recharge === b.recharge && a.count === b.count && a.seed === b.seed && a.model === b.model && a.stream === b.stream && Array.isArray(a.groups) && Array.isArray(b.groups) && a.groups.length === b.groups.length && a.groups.every((group, index) => sameSalvoGroup(group, b.groups[index]))

export const verifyArmourSalvoReport = (text, outcome) => {
  const report = readArmourSalvoReport(text)

  if (!outcome || outcome.incomplete || outcome.descriptor?.kind !== 'armour-salvo' || !outcome.result) throw new RangeError('The salvo report could not be recomputed to completion.')
  if (!sameSalvoInput(outcome.descriptor.input, report.input)) throw new RangeError('The recomputed comparison does not match the salvo report inputs.')
  const { summary } = report
  const actual = outcome.result

  if (actual.completed !== summary.completed || outcome.descriptor.input.count !== summary.requested || actual.rows.length !== summary.rows.length) {
    throw new RangeError('The stored salvo results do not match the recomputed comparison.')
  }
  for (let i = 0; i < summary.rows.length; i++) {
    const want = summary.rows[i]
    const got = actual.rows[i]

    if (got.layers !== want.layers || got.mean !== want.mean || got.bypass !== want.bypass || !sameEstimate(got.penetration, want.penetration) || !sameEstimate(got.breach, want.breach)) {
      throw new RangeError('The stored salvo results do not match the recomputed comparison.')
    }
  }
  return { ...report, outcome }
}

export const readArmourFile = (text) => {
  const parsed = parseReportJson(text)

  if (parsed.format === FORMAT) return { kind: 'samples', input: readArmourReport(text) }
  if (parsed.format === SALVO_FORMAT) return { kind: 'salvos', report: readArmourSalvoReport(text), text }
  throw new RangeError('The file format, armour model or random stream is not supported.')
}
