export const imageAccept = '.bmp,.jpg,.jpeg,.png,.gif,.tif,.tiff'
const extensions = imageAccept.split(',')
export const extension = (name) => name.slice(name.lastIndexOf('.')).toLowerCase().replace(/\.jpeg$/, '.jpg').replace(/\.tiff$/, '.tif')
export const isImage = (name) => extensions.includes(extension(name))

function canvasFor (width, height) {
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  return canvas
}

// A Windows 24-bit DIB uses bottom-up BGR scan lines aligned to 4 bytes.
export function bitmap (width, height, rgba) {
  const stride = (width * 3 + 3) & ~3
  const bytes = new Uint8Array(54 + height * stride)
  const view = new DataView(bytes.buffer)
  bytes.set([66, 77])
  view.setUint32(2, bytes.length, true)
  view.setUint32(10, 54, true)
  view.setUint32(14, 40, true)
  view.setUint32(18, width, true)
  view.setUint32(22, height, true)
  view.setUint16(26, 1, true)
  view.setUint16(28, 24, true)
  view.setUint32(34, stride * height, true)
  for (let y = 0; y < height; y++) {
    let target = 54 + (height - 1 - y) * stride
    for (let i = y * width * 4; i < (y + 1) * width * 4; i += 4) {
      bytes[target++] = rgba[i + 2]
      bytes[target++] = rgba[i + 1]
      bytes[target++] = rgba[i]
    }
  }
  return bytes
}

// Only needed when an existing save explicitly names a GIF. Emit a single frame with a 3:3:2 palette and reset LZW before the first code-width change.
function gif (width, height, rgba) {
  const count = width * height
  const dataLength = Math.ceil((count + Math.ceil(count / 240) + 1) * 9 / 8)
  const bytes = new Uint8Array(792 + dataLength + Math.ceil(dataLength / 255) + 2)
  bytes.set([71, 73, 70, 56, 57, 97, width, width >> 8, height, height >> 8, 247, 0, 0])
  for (let i = 0; i < 256; i++) bytes.set([(i >> 5) * 255 / 7, ((i >> 2) & 7) * 255 / 7, (i & 3) * 85], 13 + i * 3)
  bytes.set([44, 0, 0, 0, 0, width, width >> 8, height, height >> 8, 0, 8], 781)
  let pos = 792
  let bits = 0
  let buffer = 0
  let written = 0
  const emit = (code) => {
    buffer |= code << bits
    bits += 9
    while (bits >= 8 && written < dataLength) {
      if (written % 255 === 0) bytes[pos++] = Math.min(255, dataLength - written)
      bytes[pos++] = buffer
      written++
      buffer >>= 8
      bits -= 8
    }
  }
  for (let i = 0; i < rgba.length; i += 4) {
    if (i % 960 === 0) emit(256)
    emit((rgba[i] & 224) | ((rgba[i + 1] >> 3) & 28) | (rgba[i + 2] >> 6))
  }
  emit(257)
  emit(0)
  bytes[pos + 1] = 59
  return bytes
}

function blobFor (canvas, type) {
  return new Promise((resolve, reject) => canvas.toBlob((blob) => blob ? resolve(blob) : reject(new Error('Cannot encode image.')), type, 0.92))
}

async function encode (canvas, format) {
  if (format === '.jpg' || format === '.png') {
    const blob = await blobFor(canvas, format === '.jpg' ? 'image/jpeg' : 'image/png')
    return new Uint8Array(await blob.arrayBuffer())
  }
  const { width, height } = canvas
  const pixels = canvas.getContext('2d').getImageData(0, 0, width, height).data
  if (format === '.bmp') return bitmap(width, height, pixels)
  if (format === '.gif') return gif(width, height, pixels)
  const { default: UTIF } = await import('utif')
  return new Uint8Array(UTIF.encodeImage(pixels.buffer, width, height))
}

function identify (bytes) {
  if (bytes[0] === 66 && bytes[1] === 77) return '.bmp'
  if (bytes[0] === 255 && bytes[1] === 216) return '.jpg'
  if (bytes[0] === 137 && bytes[1] === 80) return '.png'
  if (bytes[0] === 71 && bytes[1] === 73) return '.gif'
  if ((bytes[0] === 73 || bytes[0] === 77) && bytes[1] === bytes[0]) return '.tif'
  throw new Error('Unrecognised image data.')
}

async function decode (bytes, format) {
  if (bytes.length > 33554432) throw new Error('The image exceeds 32 MiB.')
  if (format !== '.tif') return createImageBitmap(new Blob([bytes]))
  // Broken TIFF streams may lack an end marker. Bound their decoder lifetime off the UI thread.
  const worker = new Worker(new URL('./images-tiff.js', import.meta.url), { type: 'module' })
  let timeout
  try {
    const { width, height, rgba } = await new Promise((resolve, reject) => {
      timeout = setTimeout(() => reject(new Error('TIFF decoding timed out.')), 10000)
      worker.onerror = (event) => reject(new Error(event.message))
      worker.onmessage = ({ data }) => data.error ? reject(new Error(data.error)) : resolve(data)
      worker.postMessage(bytes.byteOffset || bytes.byteLength !== bytes.buffer.byteLength ? bytes.slice().buffer : bytes.buffer)
    })
    return createImageBitmap(new ImageData(new Uint8ClampedArray(rgba.buffer), width, height))
  } finally {
    clearTimeout(timeout)
    worker.terminate()
  }
}

async function checkedImage (bytes, source) {
  const image = await decode(bytes, source)
  if (image.width > 16384 || image.height > 16384 || image.width * image.height > 16777216) {
    image.close()
    throw new Error('Image dimensions exceed the image limit.')
  }
  return image
}

// The caller owns the returned bitmap and must close it after drawing.
export const decodeImage = async (bytes) => checkedImage(bytes, identify(bytes))

async function render (bytes, format, thumbnail) {
  const source = identify(bytes)
  const image = await checkedImage(bytes, source)
  try {
    if (!thumbnail && source === format) return bytes
    const scale = thumbnail ? Math.min(1, 352 / image.width, 192 / image.height) : 1
    const canvas = canvasFor(Math.max(1, Math.round(image.width * scale)), Math.max(1, Math.round(image.height * scale)))
    const context = canvas.getContext('2d')
    if (['.bmp', '.jpg', '.gif'].includes(format)) context.fillRect(0, 0, canvas.width, canvas.height)
    context.drawImage(image, 0, 0, canvas.width, canvas.height)
    return thumbnail ? { blob: await blobFor(canvas, 'image/png'), width: image.width, height: image.height, format: source } : encode(canvas, format)
  } finally {
    image.close()
  }
}

export const convertImage = (bytes, name) => render(bytes, extension(name), false)
export const imageThumbnail = (bytes) => render(bytes, '.png', true)

export async function makePlaceholder (area, name, theme) {
  if (area === 'Medals') {
    const { generateRibbon, ribbonOrigin, ribbonPNG } = await import('./ribbons')
    const design = generateRibbon()
    const ribbon = await ribbonPNG(design)
    return { bytes: extension(name) === '.png' ? ribbon : await convertImage(ribbon, name), origin: ribbonOrigin(design) }
  }
  const [width, height] = area === 'Flags' ? [490, 237] : area === 'Races' ? [215, 175] : [256, 256]
  const canvas = canvasFor(width, height)
  const ctx = canvas.getContext('2d')
  ctx.fillStyle = theme.colors.Background
  ctx.fillRect(0, 0, width, height)
  ctx.translate(width / 2, height / 2)
  ctx.rotate(-Math.atan2(height, width))
  ctx.fillStyle = theme.colors.TextEditColour
  ctx.font = `bold ${Math.round(Math.hypot(width, height) / 8)}px ${JSON.stringify(theme.font)}, sans-serif`
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  ctx.fillText('PLACEHOLDER', 0, 0, Math.hypot(width, height) * 0.78)
  return { bytes: await encode(canvas, extension(name)), origin: { kind: 'placeholder' } }
}
