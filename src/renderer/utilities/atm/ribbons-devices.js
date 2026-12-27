// Sizes in units of ribbon height. Metal colours and spacing follow Aurora Theme Manager (MIT).
const metals = {
  gold: ['#FFF3BA', '#F0D678', '#A88222', '#5A4210'],
  silver: ['#FFFFFF', '#EEEEEE', '#AEAEAE', '#4E4E4E'],
  bronze: ['#FFD29F', '#C98056', '#8C4B2C', '#482A1C'],
}
const widths = { star: 0.52, oak: 0.64, arrow: 0.42, hourglass: 0.4, cross: 0.56, skull: 0.62 }
const roman = [[1000, 'M'], [900, 'CM'], [500, 'D'], [400, 'CD'], [100, 'C'], [90, 'XC'], [50, 'L'], [40, 'XL'], [10, 'X'], [9, 'IX'], [5, 'V'], [4, 'IV'], [1, 'I']]

export function deviceText ({ kind, value }) {
  if (kind === 'letter') { return String.fromCharCode(65 + value) }
  if (kind === 'symbol') { return String.fromCharCode(value) }
  if (kind === 'number') { return String(value) }
  if (kind !== 'roman') { return '' }
  let result = ''
  for (const [amount, glyph] of roman) {
    result += glyph.repeat(Math.floor(value / amount))
    value %= amount
  }
  return result
}

export function textDevices (text, metal, asRoman) {
  if (asRoman) {
    return /^\d{1,4}$/.test(text) && +text > 0 && +text <= 3999 ? [{ kind: 'roman', metal, value: +text }] : []
  }
  if (!/^[!-~]{1,15}$/.test(text)) { return [] }
  const devices = []
  for (const token of text.toUpperCase().match(/\d+|./g)) {
    if (/^\d/.test(token)) {
      const numbers = token.startsWith('0') || token.length > 5 ? [...token] : [token]
      for (const number of numbers) { devices.push({ kind: 'number', metal, value: +number }) }
    } else {
      const letter = /[A-Z]/.test(token)
      devices.push({ kind: letter ? 'letter' : 'symbol', metal, value: token.charCodeAt(0) - (letter ? 65 : 0) })
    }
  }
  return devices
}

function arrangement (devices) {
  const frame = devices.find((d) => d.kind === 'frame')
  const row = []
  let fixed = 0
  let scalable = 0
  let previous
  for (const device of devices) {
    if (device.kind === 'frame') { continue }
    const gap = previous ? previous.kind === device.kind ? 0.04 : 0.25 : 0
    const text = deviceText(device)
    const width = widths[device.kind] ?? [...text].reduce((sum, char) => sum + ('I1!|.:'.includes(char) ? 0.39 : 0.56), 0)
    fixed += gap
    if (text.length > 1) { scalable += width } else { fixed += width }
    row.push({ device, width, text, gap })
    previous = device
  }
  const limit = (scalable ? 11 / 3 - 0.6 : 3.4) - (frame ? 0.32 : 0)
  const scale = scalable ? Math.min(1, (limit - fixed) / scalable) : 1
  return { row, scale, frame, width: fixed + scale * scalable, fits: fixed <= limit && scale >= 0.6 }
}

export function ribbonFits (devices) {
  const counts = {}
  for (const { kind } of devices) {
    counts[kind] = (counts[kind] || 0) + 1
    if (counts[kind] > (kind === 'frame' ? 1 : 4)) { return false }
  }
  const { row, fits } = arrangement(devices)
  return row.length <= 15 && fits
}

let font
async function lettering () {
  if (!font) {
    const url = new URL('./ribbons-CourierPrime-Bold.ttf', import.meta.url)
    const face = new FontFace('RibbonPrime', `url("${url}")`)
    font = face.load().then((loaded) => document.fonts.add(loaded))
  }
  await font
}

function finish (ctx, metal, height) {
  const [shine, light, dark, edge] = metals[metal]
  const face = ctx.createLinearGradient(-height / 4, -height / 2, height / 4, height / 2)
  face.addColorStop(0, shine)
  face.addColorStop(0.35, light)
  face.addColorStop(0.7, dark)
  face.addColorStop(1, light)
  ctx.fillStyle = face
  ctx.strokeStyle = edge
  ctx.lineWidth = 0.068
  ctx.lineJoin = 'round'
  ctx.lineCap = 'round'
}

function drawFrame (ctx, width, height, metal) {
  const [shine, light, dark, edge] = metals[metal]
  const t = height * 0.16
  ctx.save()
  ctx.strokeStyle = edge
  ctx.lineWidth = t
  ctx.strokeRect(t / 2, t / 2, width - t, height - t)
  ctx.translate(width / 2, height / 2)
  for (let side = 0; side < 4; side++) {
    const length = (side % 2 ? height : width) - t
    const y = -(side % 2 ? width : height) / 2 + t / 2
    ctx.save()
    ctx.rotate(side * Math.PI / 2)
    ctx.translate(0, y)
    ctx.fillStyle = dark
    ctx.fillRect(-length / 2, -t * 0.36, length, t * 0.72)
    ctx.fillStyle = light
    const n = Math.round(length / t)
    for (let i = 0; i < n; i++) {
      const x = length * ((i + 0.5) / n - 0.5)
      for (const sign of [-1, 1]) {
        ctx.beginPath()
        ctx.ellipse(x, t * 0.18 * sign, t * 0.47, t * 0.16, sign * 0.4, 0, Math.PI * 2)
        ctx.fill()
      }
    }
    ctx.fillStyle = shine
    ctx.fillRect(-length / 2, -t * 0.42, length, t * 0.1)
    ctx.beginPath()
    ctx.arc(-length / 2, 0, t * 0.34, 0, 2 * Math.PI)
    ctx.fill()
    ctx.restore()
  }
  ctx.restore()
}

const shapes = {
  arrow: 'M0 -9 L6.3 8.7 0 4 -6.3 8.7Z',
  hourglass: 'M-5 -9H5V-6L1 0 5 6V9H-5V6L-1 0 -5 -6Z',
  cross: 'M-5 -8.4H5L2 -2 8.4 -5V5L2 2 5 8.4H-5L-2 2 -8.4 5V-5L-2 -2Z',
  skull: 'M-6 -3C-6 -11 6 -11 6 -3Q6 0 3 1L2 4H-2L-3 1Q-6 0 -6 -3Z',
}

function paint (ctx, path) {
  ctx.stroke(path)
  ctx.fill(path)
}

function drawShape (ctx, { kind, metal }) {
  const [shine, light, dark, edge] = metals[metal]
  ctx.scale(1 / 30, 1 / 30)
  finish(ctx, metal, 18)
  ctx.lineWidth = 2
  if (kind === 'star') {
    const points = Array.from({ length: 10 }, (_, i) => {
      const radius = i % 2 ? 3.45 : 8.3
      return `${Math.sin(i * Math.PI / 5) * radius} ${0.6 - Math.cos(i * Math.PI / 5) * radius}`
    })
    paint(ctx, new Path2D(`M${points.join('L')}Z`))
    points.forEach((point, i) => {
      ctx.fillStyle = [shine, dark, light, dark, light, edge, dark, light, dark, shine][i]
      ctx.fill(new Path2D(`M0 0L${point}L${points[(i + 1) % 10]}Z`))
    })
  } else if (kind === 'oak') {
    ctx.rotate(-0.45)
    const leaf = new Path2D('M0 0Q-3 -1 -2 -3Q-3 -5 -1.5 -5Q0 -10 1.5 -5Q3 -5 2 -3Q3 -1 0 0Z')
    for (const sign of [-1, 1]) {
      for (let i = -1; i <= 1; i++) {
        ctx.save()
        ctx.translate(i * 4.5 - 1, 0)
        ctx.rotate(sign < 0 ? 2.45 : 0.7)
        ctx.scale(1, 0.9)
        paint(ctx, leaf)
        ctx.restore()
      }
    }
    const stem = new Path2D('M-9 0H9')
    ctx.stroke(stem)
    ctx.strokeStyle = shine
    ctx.lineWidth = 0.9
    ctx.stroke(stem)
  } else {
    if (kind === 'skull') {
      const bones = new Path2D('M-8 1L8 8M-8 8L8 1')
      ctx.lineWidth = 4
      ctx.stroke(bones)
      ctx.lineWidth = 2
      ctx.strokeStyle = light
      ctx.stroke(bones)
      ctx.strokeStyle = edge
    }
    paint(ctx, new Path2D(shapes[kind]))
    ctx.fillStyle = edge
    if (kind === 'skull') {
      for (const x of [-2.4, 2.4]) {
        ctx.beginPath()
        ctx.ellipse(x, -2.6, 1.7, 1.9, 0, 0, 2 * Math.PI)
        ctx.fill()
      }
      ctx.fillRect(-0.7, 0, 1.4, 1.7)
    } else if (kind === 'hourglass') {
      ctx.fill(new Path2D('M-3 -5H3L0 -1Z M-3 5H3L0 2Z'))
    } else if (kind === 'arrow') {
      ctx.fillStyle = shine
      ctx.fill(new Path2D('M0 -8V3L-5 7Z'))
    }
  }
}

export async function drawDevices (ctx, devices, width, height) {
  const { frame, row, scale, width: span } = arrangement(devices)
  if (row.some((item) => item.text)) { await lettering() }
  if (frame) { drawFrame(ctx, width, height, frame.metal) }
  let x = (width / height - span) / 2
  for (const item of row) {
    const { gap, text, device } = item
    const factor = text.length > 1 ? scale : 1
    x += gap + item.width * factor / 2
    ctx.save()
    ctx.translate(x * height, height / 2)
    ctx.scale(height * factor, height * factor)
    if (text) {
      ctx.font = '100px RibbonPrime'
      ctx.textAlign = 'center'
      const h = ctx.measureText('H').actualBoundingBoxAscent
      const size = ctx.measureText(text)
      ctx.scale((item.width - 0.02) / (size.actualBoundingBoxLeft + size.actualBoundingBoxRight), 0.56 / h)
      finish(ctx, device.metal, h)
      ctx.lineWidth = 8
      const offset = (size.actualBoundingBoxLeft - size.actualBoundingBoxRight) / 2
      ctx.strokeText(text, offset, h / 2)
      ctx.fillText(text, offset, h / 2)
    } else {
      drawShape(ctx, device)
    }
    ctx.restore()
    x += item.width * factor / 2
  }
}
