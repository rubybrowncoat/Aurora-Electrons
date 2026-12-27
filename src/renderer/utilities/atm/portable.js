import { MAX_BYTES } from '../appearance-file'
import { configBytes, parseConfig } from './config'
import { importEvents } from './events'
import eventTypes from './events-data'
import { medalFile, readMedals } from './medals'
import medalData from './medals-data.json'
import { restoreRibbon, ribbonSeed } from './ribbons'

export const PORTABLE_BYTES = 2 * 1024 * 1024
const encoder = new TextEncoder()
const knownEvents = eventTypes.map(([id]) => id)
const shape = (item, keys, label) => {
  if (!item || typeof item !== 'object' || Array.isArray(item) || Object.keys(item).some((key) => !keys.includes(key))) throw new Error(`Invalid or unsupported ${label}.`)
}
const bounded = (text, maximum, label) => {
  if (typeof text !== 'string' || text.length > maximum || encoder.encode(text).length > maximum) throw new Error(`Invalid ${label}. The limit is ${maximum / 1024} KiB.`)
}

// Treat references as credits, never resources to fetch. Keep paths, database identities and encoded pictures out of otherwise free text, including decoded XML values.
const plain = (value) => {
  // A spaced slash is division in medal descriptions. Rooted names have a segment after it; a drive or traversal prefix is unsafe even before a space.
  const path = /\\|%(?:25)*(?:2f|5c)|(?:^|[\s"',(=])(?:\/\S|(?:\.{1,2}|~|[a-z]:)\/)|\b(?:data|blob|javascript|file|https?|ftp):|\.(?:db|sqlite3?)\b|(?:save|race|game)(?:id|path|name)\s*[:=]/i
  const artwork = /<\s*(?:svg|img|script)\b|base64\s*,|iVBORw0KGgo|\/9j\/|R0lGOD|PHN2Zy|UklGR.{6}XRUJQ/i
  if (path.test(value) || artwork.test(value) || /[\p{Cs}\p{Cf}]|(?![\t\n\r])\p{Cc}/u.test(value)) throw new Error('Remove paths, save details, links and embedded artwork from the theme text. Put source links in references.')
}
const credit = (value) => {
  if (typeof value !== 'string' || value.length > 512 || !/^https:\/\/[^\s\\/\p{C}][^\s\\\p{C}]*$/iu.test(value)) throw new Error('References require HTTPS addresses.')
  const url = new URL(value)
  if (url.username || url.password || !url.hostname.includes('.') || /(?:\.local|\.localhost|\.internal|\.\d+)$/i.test(url.hostname)) throw new Error('Use a public reference without login details.')
  return value
}
const filename = (file) => {
  if (!medalFile(file) || file.length > 255 || file.trim() !== file || /^[.]|[\p{Cc}\p{Cs}\p{Cf}]|~\d+\.|^(?:con|prn|aux|nul|conin\$|conout\$|com[0-9¹²³]|lpt[0-9¹²³]) *\./iu.test(file)) throw new Error('Use a plain picture filename without a path or reserved device name.')
  plain(file)
  return file.normalize('NFC').toUpperCase()
}
const csvRows = (csv, label) => {
  bounded(csv, 256 * 1024, label)
  const rows = csv.split(/\r\n?|\n/)
  if (!rows[rows.length - 1]) rows.pop()
  if (rows.length > 4096 || rows.some((row) => !row || row.length > 4096 || /[\p{Cc}]/u.test(row))) throw new Error(`Invalid ${label} rows.`)
  return rows
}

export function themeExtras (extras = {}) {
  shape(extras, ['version', 'attribution', 'references', 'events', 'medals', 'ribbons'], 'theme extras')
  const result = {}
  for (const [field, limit] of [['version', 40], ['attribution', 1024]]) {
    if (!Object.hasOwn(extras, field)) continue
    const value = extras[field]
    if (typeof value !== 'string' || !value.trim() || value.length > limit || /[\p{Cc}]/u.test(value)) throw new Error(`Invalid theme ${field}. Enter up to ${limit} characters.`)
    plain(value)
    result[field] = value
  }
  if (Object.hasOwn(extras, 'references')) {
    if (!Array.isArray(extras.references) || extras.references.length > 16) throw new Error('Include up to 16 references.')
    result.references = extras.references.map(credit)
  }
  if (Object.hasOwn(extras, 'events')) {
    const rows = csvRows(extras.events, 'event colours')
    const { skipped, colours } = importEvents(extras.events, knownEvents)
    if (skipped || rows.some((row) => !/^[+-]?\d+,[+-]?\d+,[+-]?\d+$/.test(row)) || rows.length !== Object.values(colours).filter(Boolean).length) throw new Error('Include one background and foreground pair per event ID.')
    result.events = extras.events
  }
  if (Object.hasOwn(extras, 'medals')) {
    const rows = csvRows(extras.medals, 'medals')
    for (const row of rows) {
      plain(row)
      const fields = row.split(',')
      if (!['Y', 'N'].includes(fields[4])) throw new Error('Multiple awards must be Y or N.')
      filename(fields[5])
    }
    const { awards, skipped, duplicates } = readMedals(extras.medals, medalData.conditions)
    if (skipped || duplicates || !Object.keys(awards).length) throw new Error('Invalid or repeated medal conditions.')
    result.medals = extras.medals
  }
  if (Object.hasOwn(extras, 'ribbons')) {
    if (!Array.isArray(extras.ribbons) || !extras.ribbons.length || extras.ribbons.length > 500) throw new Error('Include 1 to 500 reconstructible ribbons.')
    const names = new Set()
    result.ribbons = extras.ribbons.map((item) => {
      shape(item, ['file', 'seed'], 'ribbon design')
      const { file, seed } = item
      const key = filename(file)
      if (!key.endsWith('.PNG') || names.has(key)) throw new Error('Each ribbon needs a distinct PNG filename.')
      names.add(key)
      const design = typeof seed === 'string' && seed.length <= 2055 && restoreRibbon(seed)
      if (!design || ribbonSeed(design) !== seed) throw new Error(`Invalid ribbon seed for ${file}.`)
      return { file, seed }
    })
  }
  return result
}

const checkXML = (node) => {
  if (node.nodeType === 7) throw new Error('XML processing instructions cannot travel with a theme.')
  if (node.nodeValue) plain(node.nodeValue)
  if (node.nodeType === 1) {
    const unsafe = /^(?:save|race|game|database|installation|workspace)(?:id|name|file|path)?$|^(?:svg|script|image|picture|binary|base64|data|href|src|path)$/i
    if (node.namespaceURI || unsafe.test(node.localName)) throw new Error('Unsupported XML extension in the theme.')
    for (const attribute of node.attributes) {
      if (attribute.prefix === 'xmlns' && /^http:\/\/www\.w3\.org\/2001\/XMLSchema(?:-instance)?$/.test(attribute.value)) continue
      if (unsafe.test(attribute.localName)) throw new Error('Unsupported XML attribute in the theme.')
      plain(attribute.value)
    }
  }
  for (const child of node.childNodes) checkXML(child)
}

export function portableFields (bundle) {
  shape(bundle, ['format', 'version', 'document', 'xml', 'extras'], 'theme file')
  if (bundle.format !== 'aurora-theme' || bundle.version !== 1) throw new Error('Choose a supported .aurora-theme.json file.')
  const { document, xml, extras } = bundle
  bounded(JSON.stringify(document), MAX_BYTES, 'Electrons appearance')
  if (typeof xml !== 'string' || /[\p{Cs}]/u.test(xml)) throw new Error('Invalid theme XML.')
  const native = parseConfig(configBytes(xml))
  checkXML(native.document)
  return { document, xml, theme: native.theme, extras: themeExtras(extras) }
}

export function checkCredits ({ name, description, author, provenance }) {
  for (const value of [name, description, author, provenance?.app, provenance?.exportedAt, provenance?.origin?.name, provenance?.origin?.id, provenance?.reference?.title]) {
    if (value) plain(value)
  }
  for (const [key, value] of Object.entries(provenance?.reference?.source || {})) {
    if (key === 'repository') credit(value)
    else plain(value)
  }
}

export function portableText (text) {
  bounded(text, PORTABLE_BYTES, 'theme file')
  return text
}

// Snapshot the choices before mounting any editor. A mount and the first working-file read are separate asynchronous steps.
export async function workingSections (sources, tool, current) {
  const events = sources.events === 'working'
  const medals = sources.medals === 'working'
  const ribbons = sources.ribbons === 'working'
  const result = {}
  if (events) {
    const editor = await tool('events')
    if (!current()) return
    result.events = await editor.portableEvents()
    if (!current()) return
  }
  if (medals || ribbons) {
    const editor = await tool('medals')
    if (!current()) return
    const data = await editor.portableMedals({ medals, ribbons })
    if (!current()) return
    if (medals) result.medals = data.medals
    if (ribbons) result.ribbons = data.ribbons
  }
  return result
}

export function externalArtwork ({ medals, ribbons = [] }) {
  if (!medals) return []
  const missing = new Map()
  for (const row of medals.trimEnd().split(/\r\n?|\n/)) {
    const file = row.split(',')[5]
    missing.set(filename(file), file)
  }
  for (const { file } of ribbons) missing.delete(filename(file))
  return [...missing.values()]
}
