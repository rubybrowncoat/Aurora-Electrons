import data from './ribbons-data.json'
import { addMetadata, decodeRibbon, encodeRibbon, mirrored, readMetadata } from './ribbons-code'
import { renderRibbon } from './ribbons-render'

export { ribbonFits } from './ribbons-devices'

const defaults = { width: 110, asymmetrical: true, diagonal: true, horizontal: true, dashed: true, weave: true, bevel: true }
const optionsFor = (settings) => {
  const options = { ...defaults }
  for (const key of Object.keys(defaults)) {
    if (typeof settings?.[key] === 'boolean' && key !== 'width') { options[key] = settings[key] }
  }
  if (Number.isInteger(settings?.width) && settings.width >= 100 && settings.width <= 120) { options.width = settings.width }
  return options
}

const randomKey = () => crypto.getRandomValues(new Uint32Array(2)).join('-')
// Separate streams keep a changed option from disturbing the remaining choices.
function random (key) {
  let state = 2166136261
  for (const char of key) { state = Math.imul(state ^ char.charCodeAt(0), 16777619) }
  return () => {
    state = (state + 0x6D2B79F5) | 0
    let n = Math.imul(state ^ state >>> 15, 1 | state)
    n ^= n + Math.imul(n ^ n >>> 7, 61 | n)
    return ((n ^ n >>> 14) >>> 0) / 4294967296
  }
}

const pick = (rng, entries) => entries[Math.floor(rng() * entries.length)]
function weighted (rng, entries, weight) {
  let total = 0
  for (const entry of entries) { total += weight(entry) }
  let ticket = rng() * total
  for (const entry of entries) {
    ticket -= weight(entry)
    if (ticket < 0) { return entry }
  }
}

const keys = (table) => Object.keys(table).map(Number)
const choice = (rng, table, values = keys(table)) => weighted(rng, values, (n) => table[n])
const colors = keys(data.stripesByColors)
const symmetric = data.layouts.filter(mirrored)
const asymmetric = data.layouts.filter((layout) => !mirrored(layout))
const rgb = (hex) => [1, 3, 5].map((at) => parseInt(hex.slice(at, at + 2), 16))
const cables = data.palette.map(([hex, field, uses]) => ({ hex, field, uses, rgb: rgb(hex) }))

function distance ([r, g, b], [x, y, z]) {
  const red = (r + x) / 512
  return (2 + red) * (r - x) ** 2 + 4 * (g - y) ** 2 + (3 - red) * (b - z) ** 2
}

function paletteFor (rng, count, previous = []) {
  const palette = []
  for (let i = 0; i < count; ++i) {
    const candidates = cables.filter((cable) => cable.hex !== previous[i] && palette.every((other) => distance(other.rgb, cable.rgb) >= 110 ** 2))
    const next = candidates.length ? weighted(rng, candidates, (c) => i ? c.uses : c.field + 0.25) : pick(rng, cables.filter((c) => c.hex !== previous[i] && !palette.some((p) => p.hex === c.hex)))
    palette.push(next)
  }
  return palette.map((c) => c.hex)
}

// Draw widths on a 44-unit loom. Reserve one unit per remaining stripe, and one slot per unseen colour.
function procedural (rng) {
  const count = choice(rng, data.colorCounts, colors)
  const side = (choice(rng, data.stripesByColors[count]) - 1) / 2
  const center = choice(rng, data.centers, keys(data.centers).filter((n) => n <= 44 - side * 2))
  let remaining = (44 - center) / 2
  const left = []
  const slots = colors.slice(0, count).map((_, i) => i)
  const unused = new Set(slots)
  for (let i = 0; i <= side; i++) {
    const width = i === side ? center : i === side - 1 ? remaining : choice(rng, data.widths, keys(data.widths).filter((n) => n <= remaining - (side - i - 1)))
    const candidates = slots.filter((slot) => slot !== left[i - 1]?.[1] && (unused.size < side - i + 1 || unused.has(slot)))
    const slot = weighted(rng, candidates, (n) => n ? 1 : width >= 6 ? 4 : 0.4)
    left.push([width, slot])
    remaining -= width
    unused.delete(slot)
  }
  return left.concat(left.slice(0, side).reverse())
}

function layoutFor (rng, kind) {
  if (kind === 'dashed') {
    const columns = pick(rng, [2, 3, 3, 3, 4, 4, 5])
    const rows = pick(rng, [1, 2, 2, 2, 3])
    const spacing = Math.min(pick(rng, [60, 70, 80, 90, 100, 110, 120]), Math.floor(385 / (columns - 1)))
    const dashes = { slot: 1, columns, rows, width: pick(rng, [10, 15]), spacing, length: rows === 1 ? pick(rng, [40, 50, 60]) : rows === 2 ? 30 : 20, gap: rows === 1 ? 0 : rows === 2 ? pick(rng, [20, 25, 30]) : 15 }
    return { stripes: [[1, 0]], dashes }
  }
  if (kind === 'horizontal') {
    const edge = pick(rng, [2, 3, 4])
    const mid = pick(rng, [2, 4, 6])
    const field = (24 - mid) / 2 - edge
    return { horizontal: true, stripes: [[edge, 1], [field, 0], [mid, rng() < 0.6 ? 1 : 2], [field, 0], [edge, 1]] }
  }
  if (kind === 'asymmetrical') {
    if (rng() < 0.5) { return { stripes: pick(rng, asymmetric) } }
    return { stripes: pick(rng, [[22, 22], [15, 14, 15], [20, 4, 20], [19, 6, 19], [17, 5, 5, 17], [18, 4, 4, 18]]).map((width, slot) => [width, slot]) }
  }
  const stripes = rng() < 0.5 ? pick(rng, symmetric) : procedural(rng)
  if (kind !== 'diagonal') { return { stripes } }
  const angle = pick(rng, [45, 60, -45, -60])
  const line = { width: pick(rng, [10, 20, 30]), gap: pick(rng, [20, 30, 40]), angle }
  const units = stripes.reduce((sum, [width]) => sum + width, 0)
  const middle = Math.floor(stripes.length / 2)
  const sides = stripes.map((_, i) => i).filter((i) => i > 0 && i < middle - 1 && stripes[i][0] * 44 >= units * 8)
  const center = stripes[middle][0] * 44 >= units * 14
  if ((center || sides.length) && rng() >= 0.1) {
    const left = center && (!sides.length || rng() < 0.625) ? middle : pick(rng, sides)
    const right = stripes.length - 1 - left
    const slot = stripes[left][1] === 0 ? 1 : 0
    const diagonals = [{ ...line, slot, on: left }]
    if (right !== left) { diagonals.push({ ...line, slot, on: right, angle: -angle }) }
    return { stripes, diagonals }
  }
  return rng() < 0.5 ? { stripes: [[1, 1], [42, 0], [1, 1]], diagonals: [{ ...line, slot: 1, on: 1 }] } : { stripes: [[1, 1], [20, 0], [2, 1], [20, 0], [1, 1]], diagonals: [{ ...line, slot: 1, on: 1 }, { ...line, slot: 1, on: 3, angle: -angle }] }
}

function lineTypes (key) {
  const rng = random('style:' + key)
  const rolls = { asymmetrical: rng() < 0.05, dashed: rng() < 0.03, horizontal: rng() < 0.015, diagonal: rng() < 0.09 }
  return Object.keys(rolls).filter((kind) => rolls[kind])
}

export function generateRibbon (seed = randomKey(), settings) {
  const key = String(seed)
  const options = optionsFor(settings)
  const kind = lineTypes(key).find((type) => options[type])
  const layout = layoutFor(random('layout:' + key), kind)
  const count = layout.dashes ? 2 : 1 + Math.max(...layout.stripes.map((stripe) => stripe[1]))
  return { seed: key, options, base: 'generated', style: kind || 'vertical', devices: [], horizontal: false, dashes: null, diagonals: [], ...layout, palette: paletteFor(random('palette:' + key), count) }
}

export function rerollRibbon (design, seed) {
  return generateRibbon(seed, design.options)
}

export function recolourRibbon (design, seed = randomKey()) {
  const rng = random('remix:' + seed)
  if (design.base === 'image') { return { ...design, hue: 30 + Math.floor(rng() * 301) } }
  return { ...design, palette: paletteFor(rng, design.palette.length, design.palette) }
}

// Six independent seeds cover each optional line type and two plain ribbons. The same seeds survive option changes.
export function previewSeeds () {
  const key = randomKey()
  const seeds = new Map()
  for (let i = 0; seeds.size < 6; i++) {
    const seed = key + '-' + i
    const types = lineTypes(seed)
    if (types.length > 1) { continue }
    const slot = types[0] || (seeds.has(4) ? 5 : 4)
    if (!seeds.has(slot)) { seeds.set(slot, seed) }
  }
  return [...seeds.values()]
}

// The AMG code holds the exact artwork. Suffix the display settings, absent in original codes.
export function ribbonSeed (design) {
  const { width, weave, bevel } = design.options
  return `${encodeRibbon(design)}.${width}.${+weave}${+bevel}`
}

export function restoreRibbon (text, settings) {
  const suffix = /\.(1\d\d)\.([01])([01])$/.exec(text.trim())
  const code = suffix ? text.trim().slice(0, suffix.index) : text.trim()
  const layout = decodeRibbon(code)
  if (!layout || (suffix && Number(suffix[1]) > 120)) { return null }
  const options = optionsFor(settings)
  if (suffix) { Object.assign(options, { width: Number(suffix[1]), weave: suffix[2] === '1', bevel: suffix[3] === '1' }) }
  return { seed: code, options, base: 'generated', restored: true, ...layout }
}

export function readRibbonPNG (bytes) {
  const info = readMetadata(bytes)
  if (typeof info?.code !== 'string') { return null }
  const design = restoreRibbon(info.code, info.options)
  if (!design) { return null }
  if (typeof info.base === 'string') {
    design.base = 'image'
    design.underlay = info.base
    if (Number.isInteger(info.hue) && info.hue > 0 && info.hue < 360) { design.hue = info.hue }
  }
  return design
}

export function ribbonOrigin (design, date = new Date().toISOString()) {
  if (design.base !== 'generated') { return null }
  return { kind: 'generated', seed: ribbonSeed(design), options: optionsFor(design.options), date }
}

export function readRibbonOrigin (bytes) {
  const info = readMetadata(bytes)
  if (typeof info?.generated !== 'string' || typeof info.code !== 'string' || info.base != null) { return null }
  const time = Date.parse(info.generated)
  if (!Number.isFinite(time) || new Date(time).toISOString() !== info.generated) { return null }
  const design = restoreRibbon(info.code, info.options)
  return design && ribbonOrigin(design, info.generated)
}

export function ribbonMetadata (design, underlay, origin) {
  const generated = design.base === 'generated' ? origin?.date : undefined
  return { v: 2, code: encodeRibbon(design), options: optionsFor(design.options), base: underlay, hue: design.hue, generated }
}

export async function ribbonPNG (design, source, origin) {
  const { canvas, underlay } = await renderRibbon(design, source)
  const blob = await new Promise((resolve) => canvas.toBlob(resolve))
  if (!blob) { throw new Error('Could not encode the ribbon as a PNG.') }
  return addMetadata(new Uint8Array(await blob.arrayBuffer()), ribbonMetadata(design, underlay, origin))
}
