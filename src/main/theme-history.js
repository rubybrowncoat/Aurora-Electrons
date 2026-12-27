import { createHash } from 'node:crypto'
import { FOLDERS, key, sizeCheck, text, TEXT_LIMIT } from './theme-storage-policy'

// A child of Meta, not a renderer-writable or exportable ATM file. Use the same guarded read and compare-and-replace as the artwork.
const directory = 'ATM/Electrons/History'
const file = 'log.json'
const digest = (bytes) => bytes ? createHash('sha256').update(bytes).digest('hex') : null
const identity = (area, name, hash) => JSON.stringify([area, key(name), hash])
const kinds = ['catalogue', 'generated', 'imported', 'placeholder', 'repair', 'installation', 'unknown', 'custom']
const outcomes = ['success', 'failed', 'partial', 'reversed']
const validHash = (value) => value === null || (typeof value === 'string' && /^[a-f0-9]{64}$/.test(value))
const validText = (value, limit = 1024) => typeof value === 'string' && value.length <= limit && !/\p{Cc}/u.test(value)

function artwork (source, date) {
  if (!kinds.includes(source?.kind)) return null
  const origin = { kind: source.kind, date: validText(source.date, 32) && Number.isFinite(Date.parse(source.date)) ? source.date : date }
  for (const field of ['artist', 'source', 'licence', 'modifications', 'author', 'reason', 'backup', 'key', 'seed']) {
    if (validText(source[field], field === 'seed' ? 16384 : 2048)) origin[field] = source[field]
  }
  if (validText(source.originalName, 255) && !/[/\\:]/.test(source.originalName)) origin.originalName = source.originalName
  if (source.options && typeof source.options === 'object') {
    origin.options = {}
    for (const option of ['width', 'asymmetrical', 'diagonal', 'horizontal', 'dashed', 'weave', 'bevel']) {
      if (typeof source.options[option] === 'boolean' || Number.isFinite(source.options[option])) origin.options[option] = source.options[option]
    }
  }
  return origin
}

function batch (details) {
  if (!details) return null
  const result = { recovery: validText(details.recovery) ? details.recovery : null }
  for (const field of ['completed', 'failed', 'reversed', 'retained']) {
    result[field] = Array.isArray(details[field]) ? details[field].filter((item) => validText(item)) : []
  }
  return result
}

function unpack (bytes) {
  if (!bytes) return []
  const data = JSON.parse(text(bytes))
  if (data.version !== 1 || !Array.isArray(data.records)) throw new Error('Unsupported installation history')
  for (const entry of data.records) {
    if (!validText(entry?.operation) || !validText(entry.area) || !validText(entry.name) || !validText(entry.date, 32) || !Number.isFinite(Date.parse(entry.date)) || !outcomes.includes(entry.outcome) || !validHash(entry.hash) || !validHash(entry.previousHash)) throw new Error('Invalid installation history entry')
    entry.origin = artwork(entry.origin, entry.date)
    entry.details = batch(entry.details)
  }
  return data.records
}

export function createHistory (files) {
  const indexes = new WeakMap()
  let warning = null
  const load = () => files.read(directory, file, TEXT_LIMIT)
  const read = async () => {
    const records = unpack(await load())
    for (const entry of records) {
      if (entry.name !== '*' && Object.hasOwn(FOLDERS, entry.area)) {
        const dir = FOLDERS[entry.area]
        entry.path = dir ? `${dir}/${entry.name}` : entry.name
      }
    }
    return records
  }

  function origin (history, area, name, bytes) {
    if (!bytes) return null
    let index = indexes.get(history)
    if (!index) {
      index = new Map()
      for (const entry of history) {
        if (entry.hash && ['success', 'reversed'].includes(entry.outcome)) index.set(identity(entry.area, entry.name, entry.hash), entry.origin)
      }
      indexes.set(history, index)
    }
    return index.get(identity(area, name, typeof bytes === 'string' ? bytes : digest(bytes))) || null
  }

  function inherited (records, area, name, hash, source) {
    if (source?.kind === 'restore' || source?.kind === 'rollback') return origin(records, area, name, hash)
    if (source?.kind !== 'move' || !validText(source.originalName, 255)) return null
    const from = source.originalArea ?? area
    if (from !== area && !(from === 'Medals' && area === 'Favorites') && !(from === 'Favorites' && area === 'Medals')) return null
    return origin(records, from, source.originalName, hash)
  }

  // Publication already happened. A failed journal write cannot turn it into a failed edit or trigger an unrelated rollback.
  async function record ({ operation, area, name, bytes, origin: source, previous, outcome = 'success', details }) {
    try {
      const old = await load()
      const records = unpack(old)
      const date = new Date().toISOString()
      const hash = digest(bytes)
      const provenance = hash && outcome !== 'failed' ? inherited(records, area, name, hash, source) || artwork(source, date) : null
      records.push({ operation, area, name, date, hash, previousHash: digest(previous), outcome, origin: provenance, details: batch(details) })
      const data = Buffer.from(JSON.stringify({ version: 1, records }))
      sizeCheck(data.length, TEXT_LIMIT)
      await files.save(directory, file, data, old, TEXT_LIMIT)
      return null
    } catch (error) {
      warning = `Installation history could not be updated: ${error.message}`
      return warning
    }
  }

  return { read, record, origin, warning: () => warning }
}
