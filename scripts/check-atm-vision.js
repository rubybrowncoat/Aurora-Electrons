// Linear-light simulation, pair separation, and draft isolation without a renderer or a game folder.
const { activeAppearance, appearancePolicy, exportAppearanceFile } = require('../src/renderer/utilities/appearance')
const { parseColor } = require('../src/renderer/utilities/appearance-contrast')
const { defaultTheme } = require('../src/renderer/utilities/atm/config')
const { pairs, previewColors, simulatedHex, suggestPair } = require('../src/renderer/utilities/atm/preview-vision')
const assert = require('./lib/bounded-assert')

let passed = 0
let total = 0
const check = (name, value, expected) => {
  total++
  try {
    assert.deepEqual(value, expected, name)
    passed++
  } catch (error) {
    console.error(error.message)
    process.exitCode = 1
  }
}

// A red primary picks the first column of the published Machado matrices. Clamp, sRGB encode and round to bytes. Greyscale uses 21.26% linear luminance.
const red = parseColor('#ff0000')
check('Full red under the five lenses', ['normal', 'protanopia', 'deuteranopia', 'tritanopia', 'greyscale'].map((lens) => simulatedHex(red, lens)), ['#ff0000', '#6d5f00', '#a39000', '#ff000f', '#7f7f7f'])
check('Neutral grey retains its midtone after linearisation', simulatedHex(parseColor('#808080'), 'tritanopia'), '#808080')
const document = exportAppearanceFile('light', 0)
const active = [activeAppearance().key, appearancePolicy()]
const native = defaultTheme()
native.colors.CriticalColour = native.colors.WarningColour = '#887766aa'
const snapshot = JSON.stringify(native)
document.roles.surfaces.card = '#ffffff'
document.roles.rows.selected = '#00000033'
document.roles.focus.hover = '#000000'
document.roles.rows.differs = '#ffffff'
document.roles.contacts.hostile = document.roles.contacts.unknown = document.roles.contacts.neutral = '#000000'
const rows = pairs(previewColors(document), 'interface', 'normal').flatMap(({ a, b }) => [a, b])
const ratios = ['hostile', 'unknown', 'neutral'].map((name) => rows.find((row) => row.key === `contacts.${name}`).ratio)
check('Black contact text is measured on its own selected, hovered and changed rows (#ccc, black and white)', [ratios[0] > 13.07 && ratios[0] < 13.08, ratios[1], ratios[2]], [true, 1, 21])
document.roles.rows.selected = '#00000000'
document.roles.focus.hover = '#ffffff'
document.roles.contacts.unknown = '#e34948'
document.roles.contacts.hostile = '#990000'
document.roles.contacts.friendly = '#006600'
document.roles.contacts.neutral = '#0000ff'
document.roles.inks.body = document.roles.surfaces.background
const original = JSON.stringify(document)
const group = (draft, lens) => pairs(previewColors(draft), 'interface', lens).filter((pair) => pair.a.key === 'contacts.hostile')
const friendly = (draft, lens) => group(draft, lens).find((pair) => pair.b.key === 'contacts.friendly')
const close = friendly(document, 'deuteranopia')
check('Red and green each exceed 7:1 on white but nearly coincide in deuteranopia', [close.a.ratio > 7, close.b.ratio > 7, close.delta < 1, friendly(document, 'normal').delta > 20], [true, true, true, true])
check('Blue remains distinct from the same red', group(document, 'deuteranopia').find((pair) => pair.b.key === 'contacts.neutral').delta > 20, true)
const correction = suggestPair(document, close, 'contacts.hostile')
check('A single-role suggestion clears the selected conflict', friendly(correction.next, 'deuteranopia').delta >= 5, true)
check('The full report still blocks unreadable body text outside the sample', correction.after.blocking.some((row) => row.ratio === 1 && row.minimum === 3), true)
const expected = JSON.parse(original)
expected.roles.contacts.hostile = correction.next.roles.contacts.hostile
check('A correction leaves every other role and all metadata intact', correction.next, expected)
const alert = pairs(native.colors, 'windows', 'normal')[0]
const change = suggestPair(native, alert, 'CriticalColour')
check('The native proposal preserves the alpha byte and the neighbouring role', [change.value.slice(7), change.next.colors.WarningColour, change.value !== native.colors.CriticalColour], ['aa', '#887766aa', true])
check('Inspection and proposal leave both source drafts and the applied policy intact', [JSON.stringify(native), JSON.stringify(document), activeAppearance().key, appearancePolicy()], [snapshot, original, ...active])
native.colors.CriticalColour = '#ff000000'
native.colors.WarningColour = '#00ff0000'
const transparent = pairs(native.colors, 'windows', 'tritanopia')[0]
check('Invisible markings coincide after composition and cannot be fixed by changing RGB', [transparent.delta, suggestPair(native, transparent, 'CriticalColour')], [0, null])
console.log(`${passed} of ${total} preview vision checks passed`)
