import path from 'path'
import { crc32 } from 'node:zlib'
import { extension, imageFormat } from '../renderer/utilities/atm/image-format'
import { MAX_CONFIG_BYTES, readTree } from '../renderer/utilities/aurora-xml'

export const IMAGE_AREAS = ['Flags', 'Races', 'Medals', 'ShipIcons', 'StationIcons']
export const FOLDERS = Object.freeze({
  Config: '',
  Presets: 'ATM/Presets',
  Icons: 'Icons',
  IconBackups: 'ATM/Backups/Icons',
  ...Object.fromEntries(IMAGE_AREAS.map((area) => [area, area])),
  Favorites: 'ATM/Extra Graphics/Medals/Favorites',
  Meta: 'ATM/Electrons',
  Working: 'ATM',
})

export const themeError = (code, message, details) => Object.assign(new Error(message), { code, details })
export const TEXT_LIMIT = 8 * 1024 * 1024
export const IMAGE_LIMIT = 32 * 1024 * 1024
export const SNAPSHOT_LIMIT = 256 * 1024 * 1024
export const FILE_LIMIT = 20000
export const key = (name) => name.normalize('NFC').toUpperCase()
export const text = (bytes) => new TextDecoder('utf-8', { fatal: true }).decode(bytes)
export const medalCSV = (area, name) => area === 'Medals' && key(name) === 'MEDALS.CSV'
export const raster = (area) => IMAGE_AREAS.includes(area) || area === 'Favorites'

export function folder (area) {
  if (typeof area !== 'string' || !Object.hasOwn(FOLDERS, area)) {
    throw new Error('Unknown theme folder')
  }
  return FOLDERS[area]
}

export function safeName (name) {
  return typeof name === 'string' && name.length <= 255 && name === name.trim() && !/[<>:"/\\|?*\p{Cc}\p{Cs}]/u.test(name) && !/[. ]$/.test(name) && !/^(?:con|prn|aux|nul|conin\$|conout\$|com[0-9¹²³]|lpt[0-9¹²³]) *(?:\.|$)/i.test(name) && !/~\d+(?:\.|$)/.test(name) && path.extname(name).length > 1
}

export function accepts (area, name) {
  if (!safeName(name)) {
    return false
  }
  switch (area) {
    case 'Config': return ['AURORACONFIG.XML', 'AURORACONFIG.XML.BAK'].includes(key(name))
    case 'Presets': return /\.xml$/i.test(name)
    case 'Icons':
    case 'IconBackups': return /\.svg$/i.test(name)
    case 'Favorites': return /\.png$/i.test(name)
    case 'Meta': return /\.json$/i.test(name)
    case 'Working': return /\.csv$/i.test(name)
    default: return IMAGE_AREAS.includes(area) && /\.(?:png|jpe?g|bmp|gif|tiff?)$/i.test(name)
  }
}

export function sizeCheck (size, limit) {
  if (size > limit) {
    throw new Error(`Theme data exceeds ${limit / 1024 / 1024} MiB`)
  }
}

export function rejectDatabase (bytes) {
  if (bytes.length >= 16 && bytes.toString('latin1', 0, 16) === 'SQLite format 3\u0000') {
    throw new Error('Database files cannot be managed as theme files')
  }
}

// Audit and backup must not inflate an installation's worth of pixels in the main process. Check container structure here; the editor decodes pixels before import.
function validPng (bytes) {
  let pixels = false
  for (let at = 8; at + 12 <= bytes.length;) {
    const length = bytes.readUInt32BE(at)
    const end = at + 8 + length
    if (end + 4 > bytes.length) return false
    const type = bytes.toString('latin1', at + 4, at + 8)
    if (at === 8 && (type !== 'IHDR' || length !== 13 || !bytes.readUInt32BE(at + 8) || !bytes.readUInt32BE(at + 12))) return false
    if (crc32(bytes.subarray(at + 4, end)) !== bytes.readUInt32BE(end)) return false
    if (type === 'IDAT' && length) pixels = true
    if (type === 'IEND') return pixels && !length
    at = end + 4
  }
  return false
}

function validGif (bytes) {
  if (bytes.length < 26 || !bytes.readUInt16LE(6) || !bytes.readUInt16LE(8)) return false
  const palette = (flags) => flags & 128 ? 3 << ((flags & 7) + 1) : 0
  let at = 13 + palette(bytes[10])
  let frame = false
  while (at < bytes.length) {
    const block = bytes[at++]
    if (block === 0x3B) return frame
    if (block === 0x2C) {
      if (at + 9 > bytes.length || !bytes.readUInt16LE(at + 4) || !bytes.readUInt16LE(at + 6)) return false
      at += 9 + palette(bytes[at + 8])
      if (bytes[at] < 2 || bytes[at] > 8 || !bytes[at + 1]) return false
      at++
      frame = true
    } else if (block === 0x21) {
      at++
    } else return false
    while (at < bytes.length && bytes[at]) at += 1 + bytes[at]
    at++
  }
  return false
}

function validJpeg (bytes) {
  let frame = false
  for (let at = 2; at + 4 <= bytes.length;) {
    if (bytes[at++] !== 0xFF) return false
    while (bytes[at] === 0xFF) at++
    const marker = bytes[at++]
    if (at + 2 > bytes.length) return false
    const length = bytes.readUInt16BE(at)
    if (length < 2 || at + length > bytes.length) return false
    if (marker >= 0xC0 && marker <= 0xCF && ![0xC4, 0xC8, 0xCC].includes(marker)) {
      if (length < 11 || !bytes.readUInt16BE(at + 3) || !bytes.readUInt16BE(at + 5)) return false
      frame = true
    }
    if (marker === 0xDA) return frame && length >= 8 && bytes.lastIndexOf('\xFF\xD9', 'latin1') > at + length
    at += length
  }
  return false
}

function validBitmap (bytes) {
  if (bytes.length < 26) return false
  const size = bytes.readUInt32LE(2)
  const pixels = bytes.readUInt32LE(10)
  const header = bytes.readUInt32LE(14)
  if (size > bytes.length || pixels >= size || pixels < 14 + header) return false
  const core = header === 12
  if (!core && header < 40) return false
  const width = core ? bytes.readUInt16LE(18) : bytes.readInt32LE(18)
  const height = core ? bytes.readUInt16LE(20) : Math.abs(bytes.readInt32LE(22))
  const bits = bytes.readUInt16LE(core ? 24 : 28)
  if (width <= 0 || !height || !bits) return false
  // Only uncompressed bitmaps have a fixed, four-byte-aligned stride.
  return (!core && bytes.readUInt32LE(30) !== 0) || Math.ceil(width * bits / 32) * 4 * height <= size - pixels
}

// The save names installed files by path, not by format. Never rename or transcode a snapshot.
export function checkImage (name, bytes) {
  const format = imageFormat(bytes)
  const size = bytes.length
  switch (format) {
    case '.png':
      if (validPng(bytes)) return format
      break
    case '.jpg':
      if (validJpeg(bytes)) return format
      break
    case '.gif':
      if (validGif(bytes)) return format
      break
    case '.bmp':
      if (validBitmap(bytes)) return format
      break
    case '.tif':
      if (size >= 14) {
        const little = bytes[0] === 73
        const offset = little ? bytes.readUInt32LE(4) : bytes.readUInt32BE(4)
        if (offset < 8 || offset > size - 6) break
        const entries = little ? bytes.readUInt16LE(offset) : bytes.readUInt16BE(offset)
        if (entries && offset + 6 + 12 * entries <= size) return format
      }
      break
  }
  throw new Error(`Invalid or unsupported image: ${name}`)
}

export function configuration (bytes, source = text(bytes)) {
  sizeCheck(bytes.length, MAX_CONFIG_BYTES)
  const root = readTree(source)
  if (root.name !== 'AuroraConfig') throw themeError('INVALID_CONFIG', 'Expected AuroraConfig XML.')
  return root
}

export function checkContent (area, name, bytes, validateIcon, undoOriginal = false) {
  sizeCheck(bytes.length, raster(area) ? IMAGE_LIMIT : TEXT_LIMIT)
  rejectDatabase(bytes)
  if (raster(area)) {
    if (checkImage(name, bytes) !== extension(name) && !undoOriginal) throw new Error(`Image type does not match ${name}`)
    return
  }
  const source = text(bytes)
  if (source.includes('\u0000')) {
    throw new Error('Expected UTF-8 text')
  }
  if (area === 'Icons' || area === 'IconBackups') {
    validateIcon(bytes)
  } else if (area === 'Meta') {
    JSON.parse(source)
  } else if (area === 'Config' || area === 'Presets') {
    configuration(bytes, source)
  }
}
