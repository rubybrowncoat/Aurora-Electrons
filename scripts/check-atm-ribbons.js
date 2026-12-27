// Public AMG seed specification (Aurora Theme Manager 3c203625); MIL-DTL-11589 sample layouts and device limits.
const { generateRibbon, readRibbonOrigin, readRibbonPNG, recolourRibbon, rerollRibbon, restoreRibbon, ribbonFits, ribbonMetadata, ribbonOrigin, ribbonSeed } = require('../src/renderer/utilities/atm/ribbons')
const { addMetadata } = require('../src/renderer/utilities/atm/ribbons-code')
const { deviceText, textDevices } = require('../src/renderer/utilities/atm/ribbons-devices')
const { layouts, colorCounts } = require('../src/renderer/utilities/atm/ribbons-data.json')
const assert = require('./lib/bounded-assert')

let total = 0
let passed = 0
function check (name, test) {
  total++
  try {
    test()
    passed++
    console.log(`PASS ${name}`)
  } catch (error) {
    console.error(`FAIL ${name}`, error)
    process.exitCode = 1
  }
}

// Format 1, mirrored, slots 0 and 73 (black/white), widths 1:2:1, silver frame and one bronze star. Polynomial division by 0x633 gives the final check bits.
const code = '5H04J08NA25ZG'
const base = restoreRibbon(code)
check('AMG file names, screen indices, mirrored stripes, metal and checksum', () => {
  const ribbon = restoreRibbon(`AMG-${code.toLowerCase()}.png`)
  assert.deepEqual(ribbon.palette, ['#000000', '#FFFFFF'])
  assert.deepEqual(ribbon.stripes, [[1, 0], [2, 1], [1, 0]])
  assert.deepEqual(ribbon.devices, [{ kind: 'star', metal: 'bronze', value: 0 }, { kind: 'frame', metal: 'silver' }])
  assert.equal(restoreRibbon('5H04J08NA25ZH'), null)
  assert.equal(restoreRibbon('5H04J08NA25'), null)
  assert.equal(ribbonSeed(base).split('.')[0], code)
})

check('A PNG keeps the seed and finish, but a broken metadata chunk cannot replace its pixels', () => {
  const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=', 'base64')
  const tagged = addMetadata(png, { v: 2, code, options: { width: 120, weave: false, bevel: true } })
  const design = readRibbonPNG(tagged)
  assert.deepEqual(design.stripes, [[1, 0], [2, 1], [1, 0]])
  assert.equal(ribbonSeed(design), code + '.120.01')
  tagged[tagged.length - 13] ^= 1
  assert.equal(readRibbonPNG(tagged), null)
  assert.equal(readRibbonPNG(png), null)
})

check('Optional provenance leaves PNG image data and the exact reconstruction seed intact at three widths', () => {
  const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=', 'base64')
  const date = '2026-04-15T12:00:00.000Z'
  for (const width of [100, 110, 120]) {
    const design = restoreRibbon(code + `.${width}.01`)
    const origin = ribbonOrigin(design, date)
    const plain = addMetadata(png, ribbonMetadata(design))
    const marked = addMetadata(png, ribbonMetadata(design, undefined, { ...origin, save: 'private' }))
    assert.equal(readRibbonOrigin(plain), null)
    const info = readRibbonOrigin(marked)
    assert.ok(info)
    assert.deepEqual([info.kind, info.seed, info.date, info.options.width], ['generated', code + `.${width}.01`, date, width])
    assert.equal(Buffer.from(marked).includes('private'), false)
    assert.deepEqual(marked.subarray(0, png.length - 12), new Uint8Array(png.subarray(0, png.length - 12)))
    assert.equal(ribbonSeed(readRibbonPNG(marked)), code + `.${width}.01`)
    assert.equal(ribbonSeed(readRibbonPNG(plain)), code + `.${width}.01`)
    const image = { ...design, base: 'image' }
    assert.equal(ribbonOrigin(image), null)
    const flat = addMetadata(png, ribbonMetadata(image, png.toString('base64'), origin))
    assert.equal(readRibbonOrigin(flat), null)
    assert.equal(readRibbonPNG(flat).base, 'image')
  }
})

check('The 702 source ribbons supply every published unique stripe layout, including fractional widths', () => {
  assert.equal(Object.values(colorCounts).reduce((a, b) => a + b), 702)
  assert.equal(new Set(layouts.map((layout) => JSON.stringify(layout))).size, 544)
  assert.deepEqual(layouts[0], [[3, 1], [12, 0], [1, 1], [2, 0], [8, 1], [2, 0], [1, 1], [12, 0], [3, 1]])
  for (const stripes of layouts) {
    const palette = Array.from({ length: 1 + Math.max(...stripes.map((s) => s[1])) }, (_, i) => '#' + String(i).repeat(6))
    assert.deepEqual(restoreRibbon(ribbonSeed({ ...base, stripes, palette })).stripes, stripes)
  }
})

check('Seeded generation includes both layout families and respects line exclusions', () => {
  const kinds = new Set()
  const catalogue = new Set(layouts.map((layout) => JSON.stringify(layout)))
  for (let i = 0; i < 500; ++i) {
    const seed = `squadron ${i}`
    const design = generateRibbon(seed)
    const { stripes, horizontal, diagonals, dashes } = design
    if (horizontal) { kinds.add('horizontal') }
    if (diagonals.length) { kinds.add('diagonal') }
    if (dashes) { kinds.add('dashed') }
    if (stripes.some(([width, slot], j) => stripes.at(-1 - j)[0] !== width || stripes.at(-1 - j)[1] !== slot)) { kinds.add('asymmetrical') }
    if (catalogue.has(JSON.stringify(stripes))) { kinds.add('spec') } else if (stripes.length > 5 && stripes.reduce((sum, s) => sum + s[0], 0) === 44) { kinds.add('generated') }
    assert.equal(ribbonSeed(generateRibbon(seed)), ribbonSeed(design))
    const rebuilt = restoreRibbon(ribbonSeed(design))
    assert.deepEqual(rebuilt.stripes, stripes)
    assert.deepEqual(rebuilt.diagonals, diagonals)
    assert.deepEqual(rebuilt.dashes, dashes)
    assert.deepEqual(rebuilt.palette, design.palette)
    const plain = generateRibbon(seed, { asymmetrical: false, horizontal: false, diagonal: false, dashed: false })
    assert.equal(plain.horizontal, false)
    assert.equal(plain.dashes, null)
    assert.deepEqual(plain.diagonals, [])
    assert.deepEqual(plain.stripes, [...plain.stripes].reverse())
  }
  assert.deepEqual([...kinds].sort(), ['asymmetrical', 'dashed', 'diagonal', 'generated', 'horizontal', 'spec'])
})

check('Colour remix preserves shared stripes and metal, full reroll replaces the design', () => {
  const remix = recolourRibbon(base, 'second')
  assert.deepEqual(remix.stripes, [[1, 0], [2, 1], [1, 0]])
  assert.deepEqual(remix.devices, base.devices)
  assert.notEqual(remix.palette[0], '#000000')
  assert.notEqual(remix.palette[1], '#FFFFFF')
  assert.notEqual(remix.palette[0], remix.palette[1])
  const rerolled = rerollRibbon(base, 'new')
  assert.deepEqual(rerolled.devices, [])
  assert.notDeepEqual(rerolled.stripes, base.stripes)
  assert.deepEqual(base.palette, ['#000000', '#FFFFFF'])
})

check('Typed devices group numerals, keep leading zeroes, escape symbols and convert Roman numbers', () => {
  const text = textDevices('v007+42', 'gold', false)
  assert.deepEqual(text.map(deviceText), ['V', '0', '0', '7', '+', '42'])
  assert.deepEqual(textDevices('3999', 'silver', true).map(deviceText), ['MMMCMXCIX'])
  assert.deepEqual(textDevices('4000', 'silver', true), [])
  assert.deepEqual(textDevices('0', 'silver', true), [])
  assert.deepEqual(textDevices('A B', 'bronze', false), [])
  for (const [value, roman] of [['z!99999', false], ['99', true]]) {
    const devices = textDevices(value, 'silver', roman)
    assert.deepEqual(restoreRibbon(ribbonSeed({ ...base, devices })).devices, devices)
  }
})

check('All nine device types survive the seed in each metal; a fifth shape or duplicate frame cannot fit', () => {
  for (const metal of ['bronze', 'silver', 'gold']) {
    for (const kind of ['star', 'oak', 'letter', 'roman', 'arrow', 'hourglass', 'cross', 'skull', 'frame']) {
      const device = { kind, metal, value: kind === 'roman' ? 42 : kind === 'letter' ? 21 : 0 }
      const devices = [device]
      assert.equal(ribbonFits(devices), true)
      const restored = restoreRibbon(ribbonSeed({ ...base, devices })).devices[0]
      assert.equal(restored.kind, kind)
      assert.equal(restored.metal, metal)
      assert.equal(restored.value ?? 0, device.value)
      assert.equal(ribbonFits(Array(kind === 'frame' ? 2 : 5).fill(device)), false)
    }
  }
  assert.equal(ribbonFits(textDevices('99999', 'gold', false)), true)
  assert.equal(ribbonFits(textDevices('ABCDE', 'gold', false)), false)
  assert.equal(ribbonFits(textDevices('ABCD67890', 'silver', false)), false)
})

console.log(`${passed} of ${total} checks passed`)
