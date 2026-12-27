/* eslint-env worker */
import UTIF from 'utif'

// Read only the first image's integer raster tags. Never follow metadata, subdirectories or links to other frames.
const tags = new Set([256, 257, 258, 259, 262, 266, 273, 277, 278, 279, 284, 317, 320, 322, 323, 324, 325, 338])

function directory (buffer) {
  const view = new DataView(buffer)
  const little = view.getUint8(0) === 73
  const short = (offset) => view.getUint16(offset, little)
  const long = (offset) => view.getUint32(offset, little)
  const start = long(4)
  const entries = short(start)
  if (short(2) !== 42 || entries > 1024) throw new Error('Invalid TIFF directory.')
  const image = {}
  for (let i = 0; i < entries; i++) {
    const offset = start + 2 + i * 12
    const tag = short(offset)
    if (!tags.has(tag)) continue
    const type = short(offset + 2)
    const count = long(offset + 4)
    if (image[`t${tag}`] || ![3, 4].includes(type) || !count || count > 65536) throw new Error('Invalid TIFF tag.')
    const size = type === 3 ? 2 : 4
    const values = size * count > 4 ? long(offset + 8) : offset + 8
    image[`t${tag}`] = Array.from({ length: count }, (_, n) => type === 3 ? short(values + n * size) : long(values + n * size))
  }
  return image
}

// Inflate each strip into its own bounded span rather than trusting its compressed size.
async function inflate (buffer, image, offsets, sizes, stride, total) {
  const raw = new Uint8Array(total + 2)
  raw.set(new Uint8Array(buffer, 0, 2))
  let pos = 2
  for (let i = 0; i < offsets.length; i++) {
    const reader = new Blob([new Uint8Array(buffer, offsets[i], sizes[i])]).stream().pipeThrough(new DecompressionStream('deflate')).getReader()
    offsets[i] = pos
    sizes[i] = Math.min(stride, raw.length - pos)
    const end = pos + sizes[i]
    while (true) {
      const { done, value } = await reader.read()
      if (done) break
      if (pos + value.length > end) throw new Error('Oversized TIFF strip.')
      raw.set(value, pos)
      pos += value.length
    }
    if (pos !== end) throw new Error('Incomplete TIFF strip.')
  }
  image.t259 = [1]
  return raw.buffer
}

async function decode (buffer) {
  const image = directory(buffer)
  const width = image.t256[0]
  const height = image.t257[0]
  const bits = image.t258 || [1]
  const compression = image.t259?.[0] || 1
  const tiled = !!image.t322
  const columns = tiled ? image.t322[0] : width
  const rows = tiled ? image.t323[0] : Math.min(height, image.t278?.[0] ?? height)
  const offsets = tiled ? image.t324 : image.t273
  const sizes = tiled ? image.t325 : image.t279
  const stride = Math.ceil(columns * bits.length * bits[0] / 8) * rows
  const total = Math.ceil(width / columns) * Math.ceil(height / rows) * stride
  if (!width || !height || !rows || !columns || width > 16384 || height > 16384 || width * height > 16777216 || total > 67108864) throw new Error('TIFF dimensions exceed the image limit.')
  if (!bits.every((bit) => bit === bits[0] && [1, 2, 4, 8, 16].includes(bit)) || bits.length > 4 || (image.t277?.[0] ?? 1) !== bits.length || image.t284?.[0] === 2 || ![1, 3, 4, 5, 8, 32773, 32946].includes(compression) || ![0, 1, 2, 3, 5].includes(image.t262[0])) throw new Error('Unsupported TIFF encoding.')
  if (offsets.length !== total / stride || sizes.length !== offsets.length || sizes.some((size, i) => !size || offsets[i] + size > buffer.byteLength) || sizes.reduce((n, size) => n + size, 0) > buffer.byteLength) throw new Error('Invalid TIFF strip lengths.')
  if (compression === 8 || compression === 32946) buffer = await inflate(buffer, image, offsets, sizes, stride, tiled ? total : stride / rows * height)
  UTIF.decodeImage(buffer, image)
  return { width, height, rgba: UTIF.toRGBA8(image) }
}

self.onmessage = async ({ data }) => {
  try {
    const result = await decode(data)
    self.postMessage(result, [result.rgba.buffer])
  } catch (error) {
    self.postMessage({ error: error.message })
  }
}
