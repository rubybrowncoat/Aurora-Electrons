import { decodeImage } from './images-codec'
import { drawDevices } from './ribbons-devices'

const scale = 4
const top = [0.36, 0.33, 0.26, 0.18, 0.09, 0.03]
const bottom = [0.5, 0.84, 0.88, 0.92, 0.96]
const side = [0.85, 0.85, 0.85, 0.93, 0.97]

function surface (width, height) {
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  const ctx = canvas.getContext('2d')
  ctx.imageSmoothingQuality = 'high'
  return ctx
}

function finishCloth (ctx, width, height, { weave, bevel }) {
  if (!weave && !bevel) { return }
  const pixels = ctx.getImageData(0, 0, width, height)
  const edge = Math.round(width * 5 / 218)
  for (let y = 0; y < height; y++) {
    const light = bevel ? top[y] || 0 : 0
    const shade = bevel ? bottom[height - 1 - y] ?? 1 : 1
    for (let x = 0; x < width; x++) {
      const inset = Math.min(x, width - x - 1)
      const pick = weave ? (y + Number(inset < edge)) % 2 ? 1.12 : 0.66 : 1
      const intensity = shade * (bevel ? side[inset] ?? 1 : 1) * (1 - light)
      const at = (y * width + x) * 4
      for (let channel = at; channel < at + 3; channel++) {
        pixels.data[channel] = Math.min(255, pixels.data[channel] * pick) * intensity + 255 * light + (bevel && y === height - 1 ? 18 : 0)
      }
    }
  }
  ctx.putImageData(pixels, 0, 0)
}

function cloth (ctx, { stripes, horizontal, diagonals, dashes, palette }) {
  const { width, height } = ctx.canvas
  const total = stripes.reduce((sum, [units]) => sum + units, 0)
  const bounds = [0]
  let units = 0
  for (const [length, slot] of stripes) {
    const from = bounds[bounds.length - 1]
    units += length
    const to = Math.round((horizontal ? height : width) * units / total)
    ctx.fillStyle = palette[slot]
    if (horizontal) { ctx.fillRect(0, from, width, to - from) } else { ctx.fillRect(from, 0, to - from, height) }
    bounds.push(to)
  }
  const dx = width / 440
  const dy = height / 120
  for (const line of diagonals) {
    const start = line.on == null ? line.from * width / 3200 : bounds[line.on]
    const end = line.on == null ? line.to * width / 3200 : bounds[line.on + 1]
    const pitch = (line.width + line.gap) * dx
    const reach = Math.hypot(end - start, height)
    ctx.save()
    ctx.beginPath()
    ctx.rect(start, 0, end - start, height)
    ctx.clip()
    ctx.translate((end + start) / 2, height / 2)
    ctx.rotate(-line.angle * Math.PI / 180)
    ctx.fillStyle = palette[line.slot]
    for (let i = -Math.ceil(reach / pitch); i <= reach / pitch; i++) {
      ctx.fillRect(-reach, i * pitch - line.width * dx / 2, 2 * reach, line.width * dx)
    }
    ctx.restore()
  }
  if (dashes) {
    const { slot, rows, columns, spacing, width: thickness, length, gap } = dashes
    ctx.fillStyle = palette[slot]
    for (let col = 0; col < columns; col++) {
      const x = width / 2 + ((col - (columns - 1) / 2) * spacing - thickness / 2) * dx
      for (let row = 0; row < rows; row++) {
        const y = height / 2 + ((row - (rows - 1) / 2) * (length + gap) - length / 2) * dy
        ctx.fillRect(x, y, thickness * dx, length * dy)
      }
    }
  }
}

async function sourceImage (ctx, design, source) {
  if (!design.underlay && !source) { throw new Error('Select an image before adding devices.') }
  const bytes = design.underlay ? Uint8Array.from(atob(design.underlay), (char) => char.charCodeAt(0)) : source
  const image = await decodeImage(bytes)
  const { width, height } = ctx.canvas
  try {
    ctx.drawImage(image, 0, 0, width, height)
  } finally {
    image.close()
  }
  // Retain an undecorated copy at ribbon size. Future device changes never compound previous overlays.
  const underlay = design.underlay || ctx.canvas.toDataURL().split(',')[1]
  if (design.hue) {
    const copy = surface(width, height)
    copy.drawImage(ctx.canvas, 0, 0)
    ctx.clearRect(0, 0, width, height)
    ctx.filter = `sepia(25%) saturate(130%) hue-rotate(${design.hue}deg)`
    ctx.drawImage(copy.canvas, 0, 0)
    ctx.filter = 'none'
  }
  return underlay
}

export async function renderRibbon (design, source) {
  const { width } = design.options
  const height = Math.round(width * 3 / 11)
  const ctx = surface(width, height)
  const layer = surface(width * scale, height * scale)
  let underlay
  if (design.base === 'image') {
    underlay = await sourceImage(ctx, design, source)
  } else {
    cloth(layer, design)
    ctx.drawImage(layer.canvas, 0, 0, width, height)
    finishCloth(ctx, width, height, design.options)
    layer.clearRect(0, 0, layer.canvas.width, layer.canvas.height)
  }
  if (design.devices.length) {
    layer.scale(scale, scale)
    await drawDevices(layer, design.devices, width, height)
    ctx.drawImage(layer.canvas, 0, 0, width, height)
  }
  return { canvas: ctx.canvas, underlay }
}
