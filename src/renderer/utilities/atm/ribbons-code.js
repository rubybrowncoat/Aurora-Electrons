// Aurora Theme Manager's AMG seed formats 1–3 and PNG metadata. MIT, © 2026 Scott Carter.
import { unzlibSync } from 'fflate'
import data from './ribbons-data.json'

const alphabet = '0123456789ABCDEFGHJKMNPQRSTVWXYZ'
// The sorted, distinct screen colours of the original 88 cable entries are a fixed part of the wire format.
const screens = [...new Set(data.palette.map((row) => row[0]))].sort()
const metals = ['gold', 'silver', 'bronze']
const kinds = ['star', 'oak', 'letter', 'arrow', 'hourglass', 'number', 'roman']
const extended = ['cross', 'skull', 'number', 'roman', 'symbol']
const sizes = [0, 0, 5, 0, 0, 4, 5]
const bits = (n) => Math.max(1, 32 - Math.clz32(n))
const checksum = (stream) => {
  let crc = 1023
  for (const bit of stream) {
    crc = ((crc << 1) & 1023) ^ ((crc >> 9) ^ Number(bit) ? 0x233 : 0)
  }
  return crc
}

export const mirrored = (stripes) => stripes.every(([width, slot], i) => {
  const opposite = stripes[stripes.length - 1 - i]
  return width === opposite[0] && slot === opposite[1]
})

// Diagonal and dash measurements are in 1/320 inch; diagonal bounds are in 1/3200 of the ribbon width.
export function encodeRibbon ({ stripes, palette, horizontal, diagonals, dashes, devices }) {
  let stream = ''
  const put = (n, size) => {
    if (size) {
      stream += n.toString(2).padStart(size, '0')
    }
  }
  const format = dashes ? 3 : diagonals.length > 1 ? 2 : 1
  put(format, 3)
  put(+horizontal, 1)
  const symmetric = stripes.length > 1 && mirrored(stripes)
  put(+symmetric, 1)
  if (symmetric) {
    put(stripes.length % 2, 1)
  }
  put(palette.length - 1, 4)
  for (const color of palette) {
    const index = screens.indexOf(color)
    put(index < 0 ? 127 : index, 7)
    if (index < 0) {
      put(parseInt(color.slice(1), 16), 24)
    }
  }
  const slots = bits(palette.length - 1)
  const widths = bits(Math.max(...stripes.map((s) => s[0])))
  const count = symmetric ? Math.ceil(stripes.length / 2) : stripes.length
  put(count - 1, 8)
  put(widths - 1, 4)
  for (let i = 0; i < count; ++i) {
    put(stripes[i][0], widths)
    put(stripes[i][1], slots)
  }
  put(diagonals.length, format === 1 ? 1 : 3)
  for (const line of diagonals) {
    put(line.slot, slots)
    put(line.width, 9)
    put(line.gap, 9)
    put(line.angle + 128, 8)
    put(+(line.on != null), 1)
    if (line.on != null) {
      put(line.on, 6)
    } else {
      put(line.from, 12)
      put(line.to, 12)
    }
  }
  if (dashes) {
    put(dashes.slot, slots)
    put(dashes.columns - 1, 4)
    put(dashes.width, 9)
    put(dashes.spacing, 9)
    put(dashes.rows - 1, 2)
    put(dashes.length, 9)
    put(dashes.gap, 9)
  }
  const frame = devices.find((d) => d.kind === 'frame')
  put(frame ? metals.indexOf(frame.metal) + 1 : 0, 2)
  put(devices.length - Number(!!frame), 4)
  for (const { kind, metal, value = 0 } of devices) {
    if (kind === 'frame') { continue }
    const index = kinds.indexOf(kind)
    if (index < 0 || (kind === 'number' && value > 9) || (kind === 'roman' && value > 31)) {
      put(7, 3)
      put(extended.indexOf(kind), 8)
      put(metals.indexOf(metal), 2)
      put(value ? bits(value) : 0, 5)
      put(value, value ? bits(value) : 0)
    } else {
      put(index, 3)
      put(metals.indexOf(metal), 2)
      put(value, sizes[index])
    }
  }
  put(checksum(stream), 10)
  return stream.match(/.{1,5}/g).map((word) => alphabet[parseInt(word.padEnd(5, '0'), 2)]).join('')
}

export function decodeRibbon (text) {
  if (typeof text !== 'string' || text.length > 2048) { return null }
  const code = text.trim().replace(/^.*[\\/]/, '').replace(/\.png$/i, '').replace(/^AMG-/i, '').toUpperCase().replace(/O/g, '0').replace(/[IL]/g, '1')
  let stream = ''
  for (const char of code) {
    const n = alphabet.indexOf(char)
    if (n < 0) { return null }
    stream += n.toString(2).padStart(5, '0')
  }
  let at = 0
  const take = (size) => {
    const start = at
    at += size
    return size ? parseInt(stream.slice(start, at), 2) : 0
  }
  const format = take(3)
  if (![1, 2, 3].includes(format)) { return null }
  const horizontal = !!take(1)
  const symmetric = take(1)
  const odd = symmetric && take(1)
  const palette = []
  const colors = take(4) + 1
  for (let i = 0; i < colors; i++) {
    const index = take(7)
    if (index !== 127 && !screens[index]) { return null }
    palette.push(index === 127 ? '#' + take(24).toString(16).padStart(6, '0').toUpperCase() : screens[index])
  }
  const slots = bits(colors - 1)
  const count = take(8) + 1
  const widths = take(4) + 1
  const stripes = []
  for (let i = 0; i < count; i++) {
    const width = take(widths)
    const slot = take(slots)
    if (!width || !palette[slot]) { return null }
    stripes.push([width, slot])
  }
  if (symmetric) {
    for (let i = count - odd - 1; i >= 0; i--) { stripes.push(stripes[i]) }
  }
  const diagonals = []
  const lines = take(format === 1 ? 1 : 3)
  for (let i = 0; i < lines; i++) {
    const line = { slot: take(slots), width: take(9), gap: take(9), angle: take(8) - 128 }
    if (!palette[line.slot] || !line.width) { return null }
    if (take(1)) {
      line.on = take(6)
      if (!stripes[line.on]) { return null }
    } else {
      line.from = take(12)
      line.to = take(12)
    }
    diagonals.push(line)
  }
  const dashes = format === 3 ? { slot: take(slots), columns: take(4) + 1, width: take(9), spacing: take(9), rows: take(2) + 1, length: take(9), gap: take(9) } : null
  if (dashes && !palette[dashes.slot]) { return null }
  const frame = take(2)
  const devices = []
  const num = take(4)
  for (let i = 0; i < num; i++) {
    const index = take(3)
    const kind = index === 7 ? extended[take(8)] : kinds[index]
    const metal = metals[take(2)]
    const value = take(index === 7 ? take(5) : sizes[index])
    if (!kind || !metal || (kind === 'letter' && value > 25) || (kind === 'number' && value > 99999) || (kind === 'roman' && (!value || value > 3999)) || (kind === 'symbol' && (value < 33 || value > 126))) { return null }
    devices.push({ kind, metal, value })
  }
  if (frame) { devices.push({ kind: 'frame', metal: metals[frame - 1] }) }
  const crc = checksum(stream.slice(0, at))
  if (crc !== take(10) || at > stream.length || stream.length - at >= 5 || stream.slice(at).includes('1')) { return null }
  return { stripes, palette, horizontal, diagonals, dashes, devices }
}

const crc32 = (bytes) => {
  let crc = -1
  for (const byte of bytes) {
    crc ^= byte
    for (let bit = 0; bit < 8; bit++) {
      crc = (crc >>> 1) ^ (crc & 1 ? 0xEDB88320 : 0)
    }
  }
  return ~crc >>> 0
}

export function addMetadata (png, metadata) {
  const payload = new TextEncoder().encode('tEXtAMG\0' + JSON.stringify(metadata))
  const at = png.length - 12 // immediately before IEND
  const bytes = new Uint8Array(png.length + payload.length + 8)
  const view = new DataView(bytes.buffer)
  bytes.set(png.subarray(0, at))
  view.setUint32(at, payload.length - 4)
  bytes.set(payload, at + 4)
  view.setUint32(at + payload.length + 4, crc32(payload))
  bytes.set(png.subarray(at), bytes.length - 12)
  return bytes
}

export function readMetadata (bytes) {
  if (!bytes || bytes.length < 33) { return null }
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
  if (view.getUint32(0) !== 0x89504E47 || view.getUint32(4) !== 0x0D0A1A0A) { return null }
  const limit = 1024 * 1024
  for (let at = 8; at + 12 <= bytes.length;) {
    const size = view.getUint32(at)
    const end = at + 8 + size
    if (end + 4 > bytes.length) { return null }
    const type = view.getUint32(at + 4)
    const zipped = type === 0x7A545874 // zTXt
    if ((zipped || type === 0x74455874) && size > 5 && size < limit && view.getUint32(at + 8) === 0x414D4700) {
      if (view.getUint32(end) !== crc32(bytes.subarray(at + 4, end))) { return null }
      try {
        const body = zipped ? unzlibSync(bytes.subarray(at + 13, end), { out: new Uint8Array(limit) }) : bytes.subarray(at + 12, end)
        if (body.length >= limit) { return null }
        return JSON.parse(new TextDecoder().decode(body))
      } catch {
        // A damaged seed does not prevent using the PNG as a plain image.
        return null
      }
    }
    at = end + 4
  }
  return null
}
