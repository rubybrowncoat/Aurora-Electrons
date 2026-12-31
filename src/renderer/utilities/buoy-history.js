import { readStationarySalvos } from './stationary-salvos'
import { branchFileName } from './campaign'
import { coverageOf, endOf } from './event-archive'

export const BUOY_VERSION = 1
export const BUOY_ROW_LIMIT = 10000
export const buoyFileName = (campaignId, branchId) => `${branchFileName(campaignId, branchId)}-buoys`

const positive = (value) => Number.isSafeInteger(value) && value > 0
const object = (value) => value !== null && typeof value === 'object' && !Array.isArray(value)
const named = (value) => typeof value === 'string' && value.length > 0 && value.length <= 256

// Enabling capture starts a new run, even if the recorder saw no saves while it was off.
export const buoyRun = (settings, campaignId, RaceID) => {
  const run = settings?.campaign?.[campaignId]?.race?.[RaceID]?.historyBuoys

  return positive(run) ? run : null
}

export const buoyWish = (settings, campaigns) => {
  const wish = {}

  for (const [id, own] of Object.entries(settings?.campaign || {})) {
    for (const race of Object.keys(own?.race || {})) {
      const run = buoyRun(settings, id, race)

      if (!run) continue
      const campaign = campaigns()[id]

      if (!campaign || campaign.mergedInto) continue
      if (!wish[id]) wish[id] = { gameIds: campaign.gameIds, races: {} }
      wish[id].races[race] = run
    }
  }

  return wish
}

export const buoyWanted = (wish, GameID, RaceID) => Object.values(wish).some(({ gameIds, races }) => gameIds.includes(GameID) && races[RaceID])

const validRows = (rows) => {
  const seen = new Set()

  for (const row of rows) {
    if (!object(row) || !positive(row.id) || seen.has(row.id) || !positive(row.system) || !named(row.place) || !positive(row.design) || !named(row.name) || !Number.isFinite(row.launch) || !Number.isFinite(row.x) || !Number.isFinite(row.y) || !positive(row.count) || typeof row.sensor !== 'boolean') return false
    seen.add(row.id)
  }

  return true
}

export const readBuoys = async (database, scope, options) => {
  let salvos

  try {
    ;[salvos] = await readStationarySalvos(database, scope, { ...options, history: true })
  } catch {
    return { gap: 'failed' }
  }

  if (salvos.length > BUOY_ROW_LIMIT) return { gap: 'limit' }
  const rows = []

  for (const salvo of salvos) {
    const strengths = [salvo.SensorStrength, salvo.ThermalStrength, salvo.EMStrength, salvo.Geostrength]

    if (salvo.MissileSpeed !== 0 || salvo.TargetID !== 0 || salvo.TargetType !== 0 || salvo.SecondStageID !== 0 || !strengths.every(Number.isFinite)) return { gap: 'incomplete' }
    rows.push({ id: salvo.MissileSalvoID, system: salvo.SystemID, place: salvo.SystemName, design: salvo.MissileID, name: salvo.DesignName, launch: salvo.LaunchTime, x: salvo.Xcor, y: salvo.Ycor, count: salvo.Count, sensor: strengths.some((strength) => strength !== 0) })
  }

  return validRows(rows) ? { rows } : { gap: 'incomplete' }
}

export const buoyFileProblem = (file) => {
  if (file == null || (object(file) && !Object.keys(file).length)) return null
  if (!object(file) || file.version !== BUOY_VERSION || !object(file.races) || Object.keys(file).length !== 2) return 'unknown buoy file format'

  for (const [race, captures] of Object.entries(file.races)) {
    if (!/^[1-9]\d*$/.test(race) || !Array.isArray(captures) || !captures.length || captures.length > 2000) return 'invalid buoy record'
    let last = -Infinity
    let rows = 0

    for (const capture of captures) {
      if (!object(capture) || Object.keys(capture).length !== 4 || !Number.isFinite(capture.t) || capture.t < 0 || capture.t <= last || !Number.isSafeInteger(capture.n) || capture.n < 0 || !positive(capture.run)) return 'invalid buoy capture'
      last = capture.t
      if (capture.gap !== undefined) {
        if (capture.rows !== undefined || !['failed', 'limit', 'incomplete'].includes(capture.gap)) return 'invalid buoy gap'
      } else {
        if (!Array.isArray(capture.rows) || !validRows(capture.rows)) return 'invalid buoy inventory'
        rows += capture.rows.length
        if (rows > BUOY_ROW_LIMIT) return 'too many buoy records'
      }
    }
  }

  return null
}

// Keep adjacent observations together. Thinning alternate captures could remove a failed read and manufacture a comparison.
export const mergeBuoys = (file, taken, limit) => {
  const races = { ...file.races }
  let changed = false

  for (const { RaceID, capture } of taken) {
    const held = races[RaceID] || []
    const last = held[held.length - 1]
    const same = last && last.t === capture.t

    if (last && last.t > capture.t) continue
    if (same && last.n !== capture.n) continue
    if (same && held.length <= limit && JSON.stringify(last) === JSON.stringify(capture)) continue
    const captures = same ? held.slice(0, -1) : held.slice()

    captures.push(capture)
    let first = captures.length
    let rows = 0

    while (first > 0 && captures.length - first < limit) {
      rows += captures[first - 1].rows?.length || 0
      if (rows > BUOY_ROW_LIMIT) break
      first--
    }
    races[RaceID] = first ? captures.slice(first) : captures
    changed = true
  }

  return changed ? { version: BUOY_VERSION, races } : null
}

export const buoysFrom = (captures, before) => {
  if (captures[0].t >= before) return captures
  const left = captures.filter(({ t }) => t >= before)

  return left.length ? left : null
}

export const buoyBase = (io, campaign, branchId) => {
  const file = io.file(buoyFileName(campaign.id, branchId)).store

  if (file?.races) return file
  const branch = campaign.branches[branchId]

  if (branch?.buoysSeeded || !branch?.parent || !Number.isFinite(branch.fork?.t)) return {}
  const parent = buoyBase(io, campaign, branch.parent)
  const races = {}

  for (const [race, captures] of Object.entries(parent.races || {})) {
    const past = captures.filter(({ t }) => t <= branch.fork.t)

    if (past.length) races[race] = past
  }

  return Object.keys(races).length ? { version: BUOY_VERSION, races } : {}
}

const at = (row) => `${row.system}:${row.x}:${row.y}`
const signature = (row) => `${at(row)}:${row.design}`
const sameIdentity = (old, next) => old.launch === next.launch && old.design === next.design

// Event 200 reports a sensorless salvo self-destructing. The log names the design and count, not the salvo id. Require an exact, unique match at the recorded position on a closed interval.
const destructionEvents = (record, from, to) => {
  const matches = new Map()

  for (const increment of record.increments) {
    for (const [time, type, message, system, , x, y, category, hidden, copies] of increment[3]) {
      if (!Number.isFinite(time) || time <= from || time > to || type !== 200 || category !== 16 || hidden !== 0) continue
      const key = `${system}:${x}:${y}`

      matches.set(key, matches.has(key) || copies !== 1 ? null : { message, time })
    }
  }

  return matches
}

export const compareBuoys = (before, after, archive, RaceID) => {
  if (after.gap) return { state: after.gap, changes: [] }
  if (!before) return { state: 'baseline', changes: [] }
  if (before.gap || before.run !== after.run || before.t >= after.t || before.n > after.n) return { state: 'gap', changes: [] }
  const record = archive?.races?.[RaceID]
  const coverage = coverageOf(record, before.t, after.t).state
  const conflict = record?.conflicts.some(({ increment }) => increment[1] < after.t && endOf(increment) > before.t)
  const events = coverage === 'observed' && !conflict ? destructionEvents(record, before.t, after.t) : null
  const previous = new Map(before.rows.map((row) => [row.id, row]))
  const current = new Map(after.rows.map((row) => [row.id, row]))
  const positions = new Map()
  const replacements = new Map()
  const launches = new Set()
  const changes = []

  for (const row of before.rows) positions.set(at(row), (positions.get(at(row)) || 0) + 1)
  for (const row of after.rows) {
    const old = previous.get(row.id)

    if (old && sameIdentity(old, row)) continue
    replacements.set(signature(row), replacements.has(signature(row)) ? null : row)
    launches.add(`${row.design}:${row.launch}`)
  }
  for (const old of before.rows) {
    const next = current.get(old.id)

    if (next) {
      if (!sameIdentity(old, next)) changes.push({ old, next, kind: 'identity' })
      else if (at(next) !== at(old)) changes.push({ old, next, kind: 'moved' })
      else if (next.count !== old.count || next.sensor !== old.sensor) changes.push({ old, next, kind: 'changed' })
      continue
    }
    if (replacements.has(signature(old)) || launches.has(`${old.design}:${old.launch}`)) {
      changes.push({ old, next: positions.get(at(old)) === 1 ? replacements.get(signature(old)) || null : null, kind: 'identity' })
      continue
    }
    const event = events?.get(at(old))

    if (!old.sensor && positions.get(at(old)) === 1 && event && event.message === `A salvo with ${old.count}x ${old.name} has no sensors, no second stage and no method of movement. Therefore it has self-destructed`) {
      changes.push({ old, kind: 'destroyed', time: event.time })
    } else {
      changes.push({ old, kind: 'absent' })
    }
  }

  return { state: 'compared', coverage: conflict ? 'partial' : coverage, changes }
}
