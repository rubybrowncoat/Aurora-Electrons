import { crc32 } from 'node:zlib'
import { inflateSync, zipSync } from 'fflate'
import { accepts, checkImage, FILE_LIMIT, IMAGE_AREAS, IMAGE_LIMIT, key, medalCSV, rejectDatabase, sizeCheck, SNAPSHOT_LIMIT, text, TEXT_LIMIT } from './theme-storage-policy'

export const ZIP_LIMIT = SNAPSHOT_LIMIT + 32 * 1024 * 1024

export function originalsZip (snapshot) {
  const files = Object.create(null)
  for (const [area, entries] of snapshot) {
    files[`${area}/`] = new Uint8Array()
    for (const [name, bytes] of entries) {
      files[`${area}/${name}`] = bytes
    }
  }
  // Most image data is already compressed. Store it rather than running a deflater on the main thread.
  const zip = zipSync(files, { level: 0, mtime: new Date() })
  return Buffer.from(zip.buffer, zip.byteOffset, zip.byteLength)
}

function requireZip (ok) {
  if (!ok) { throw new Error('Invalid or unsafe Originals.zip. Keep the existing archive and check the backup folder.') }
}

// Read individual records instead of extracting a name-keyed object: duplicate records must not disappear and CRC must be checked before anything is restored. ATM creates a seekable single-volume ZIP32 with stored or deflated entries.
export function readOriginals (zip) {
  const end = zip.length - 22
  requireZip(end >= 0 && zip.readUInt32LE(end) === 0x06054B50 && !zip.readUInt16LE(end + 20) && !zip.readUInt32LE(end + 4))
  const count = zip.readUInt16LE(end + 10)
  const central = zip.readUInt32LE(end + 16)
  requireZip(count <= FILE_LIMIT + IMAGE_AREAS.length && zip.readUInt16LE(end + 8) === count && central + zip.readUInt32LE(end + 12) === end)
  const names = new Set()
  const snapshot = new Map(IMAGE_AREAS.map((area) => [area, new Map()]))
  let offset = central
  let local = 0
  let expanded = 0
  for (let i = 0; i < count; ++i) {
    requireZip(offset + 46 <= end && zip.readUInt32LE(offset) === 0x02014B50 && !zip.readUInt16LE(offset + 34))
    const flags = zip.readUInt16LE(offset + 8)
    const method = zip.readUInt16LE(offset + 10)
    const crc = zip.readUInt32LE(offset + 16)
    const packed = zip.readUInt32LE(offset + 20)
    const size = zip.readUInt32LE(offset + 24)
    const length = zip.readUInt16LE(offset + 28)
    const mode = zip.readUInt16LE(offset + 40) & 0xF000
    requireZip(!(flags & ~0x806) && (method === 8 || (!method && packed === size)) && length <= 1024)
    requireZip(local + 30 <= central && zip.readUInt32LE(offset + 42) === local && zip.readUInt32LE(local) === 0x04034B50)
    requireZip(zip.subarray(offset + 8, offset + 30).equals(zip.subarray(local + 6, local + 28)))
    const encoded = zip.subarray(offset + 46, offset + 46 + length)
    requireZip(encoded.equals(zip.subarray(local + 30, local + 30 + length)))
    const entry = text(encoded)
    const [area, name, extra] = entry.split('/')
    requireZip(snapshot.has(area) && extra === undefined && name !== undefined && !names.has(key(entry)))
    names.add(key(entry))
    const directory = name === ''
    const csv = medalCSV(area, name)
    requireZip(directory ? !size && (!mode || mode === 0x4000) : (!mode || mode === 0x8000) && (accepts(area, name) || csv))
    sizeCheck(size, csv ? TEXT_LIMIT : IMAGE_LIMIT)
    expanded += size
    sizeCheck(expanded, SNAPSHOT_LIMIT)
    const start = local + 30 + length + zip.readUInt16LE(local + 28)
    local = start + packed
    requireZip(local <= central)
    const payload = zip.subarray(start, local)
    const bytes = method ? inflateSync(payload, { out: Buffer.alloc(size + 1) }) : payload
    requireZip(bytes.length === size && crc32(bytes) === crc)
    const data = Buffer.isBuffer(bytes) ? bytes : Buffer.from(bytes.buffer, bytes.byteOffset, bytes.length)
    rejectDatabase(data)
    if (!directory && !csv) {
      checkImage(name, data)
      snapshot.get(area).set(name, data)
    }
    offset += 46 + length + zip.readUInt16LE(offset + 30) + zip.readUInt16LE(offset + 32)
  }
  requireZip(offset === end && local === central)
  // Older ATM archives carry only files, so an absent name does not prove a complete capture of its folder.
  const complete = IMAGE_AREAS.every((area) => names.has(key(`${area}/`)))
  return { snapshot, complete }
}
