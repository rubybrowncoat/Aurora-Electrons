import path from 'path'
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

// Check the container signature here; the image editor decodes the pixels before importing.
export function checkImage (name, bytes) {
  const header = bytes.toString('latin1', 0, 8)
  const type = path.extname(name).toLowerCase()
  if (type === '.png' && header === '\x89PNG\r\n\x1A\n') { return }
  if ((type === '.jpg' || type === '.jpeg') && header.startsWith('\xFF\xD8\xFF')) { return }
  if (type === '.bmp' && header.startsWith('BM')) { return }
  if (type === '.gif' && /^GIF8[79]a/.test(header)) { return }
  if ((type === '.tiff' || type === '.tif') && (header.startsWith('II*\u0000') || header.startsWith('MM\u0000*'))) { return }
  throw new Error(`Image type does not match ${name}`)
}

export function configuration (bytes, source = text(bytes)) {
  sizeCheck(bytes.length, MAX_CONFIG_BYTES)
  const root = readTree(source)
  if (root.name !== 'AuroraConfig') throw themeError('INVALID_CONFIG', 'Expected AuroraConfig XML.')
  return root
}

export function checkContent (area, name, bytes, validateIcon) {
  sizeCheck(bytes.length, raster(area) ? IMAGE_LIMIT : TEXT_LIMIT)
  rejectDatabase(bytes)
  if (raster(area)) {
    return checkImage(name, bytes)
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
