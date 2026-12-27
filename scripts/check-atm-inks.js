// An Electrons colour edit must survive the appearance-file reader without changing another role or the draft it came from.
const { activeAppearance, applyPolicy, exportAppearanceFile, importAppearanceFile, importedAppearances, reviewAppearance } = require('../src/renderer/utilities/appearance')
const { parseColor } = require('../src/renderer/utilities/appearance-contrast')
const { editInk, inkGroups } = require('../src/renderer/utilities/atm/inks')
const assert = require('./lib/bounded-assert')

const draft = exportAppearanceFile('light', 0)
draft.roles.rows.selected = '#01020380'
draft.roles.inks.text = 'rgba(0, 0, 0, .87)'
draft.roles.sections.accents[0] = '#abcdef'
const original = JSON.stringify(draft)
const fields = inkGroups.flatMap(({ fields }) => fields)
const edit = (path, channel, value, source = draft) => editInk(source, fields.find((field) => field.path === path), channel, value)
let passed = 0
let total = 0
const check = (name, actual, expected) => {
  total++
  try {
    assert.deepEqual(actual, expected, name)
    passed++
  } catch (error) {
    console.error(error.message)
    process.exitCode = 1
  }
}

const selected = edit('rows.selected', 'rgb', '123456')
check('Replacing RGB keeps the original eight-bit opacity', selected.roles.rows.selected, '#12345680')
const text = edit('inks.text', 'rgb', '#ff8040')
check('Replacing RGB preserves fractional opacity without byte rounding', parseColor(text.roles.inks.text), { r: 255, g: 128, b: 64, a: 0.87 })
const transparent = edit('inks.text', 'alpha', '0', text)
check('Transparent text retains RGB when made opaque again', edit('inks.text', 'alpha', '1', transparent).roles.inks.text, '#ff8040')
const faint = edit('inks.text', 'alpha', '0.0000001', text)
check('Small decimal opacities survive file import', parseColor(importAppearanceFile(JSON.stringify(faint)).entry.appearance.inks.text), { r: 255, g: 128, b: 64, a: 0.0000001 })
check('A numeric wash can be zero', edit('washes.sectionSoft', 'alpha', '0').roles.washes.sectionSoft, 0)
const underlined = edit('focus.linkLine', 'checked', true)
check('Explicit underline survives file import', importAppearanceFile(JSON.stringify(underlined)).entry.appearance.focus.linkLine, 'underline')
check('Removing underline restores the original optional member state', edit('focus.linkLine', 'checked', false, underlined), draft)
const expected = JSON.parse(original)
expected.roles.sections.accents[6] = '#102030'
expected.roles.charts.categorical[8] = '#102030'
const recoloured = edit('sections.accents.6', 'rgb', '#102030', edit('charts.categorical.8', 'rgb', '#102030'))
check('Chart and navigation slots may share a colour without disturbing siblings or metadata', recoloured, expected)
check('Reject duplicate slots, malformed hex and out-of-range opacity', [['sections.accents.8', 'rgb', '#ABCDEF'], ['inks.body', 'rgb', '#00000080'], ['inks.body', 'rgb', '#ff00xy'], ['washes.sectionSoft', 'alpha', ''], ['washes.sectionTint', 'alpha', '-0.01'], ['rows.selected', 'alpha', '1.001']].map(([path, channel, input]) => {
  try {
    edit(path, channel, input)
    return false
  } catch (error) {
    if (error.constructor !== Error) throw error
    return true
  }
}), [true, true, true, true, true, true])
check('Earlier drafts are unchanged', JSON.stringify(draft), original)
const imported = importedAppearances().draft
const review = reviewAppearance(recoloured)
review.cancel()
check('Cancelling an editor review returns to the preceding file preview', activeAppearance().key, imported.appearance.key)
const interrupted = reviewAppearance(recoloured)
let policy = {}
applyPolicy({ update (fn) { policy = fn(policy) } }, 'dark')
interrupted.cancel()
check('A policy change during review keeps the new policy and restores the original file draft', [activeAppearance().id, importedAppearances().draft.appearance.key, policy.appearancePolicy], ['dark', imported.appearance.key, 'dark'])
console.log(`${passed} of ${total} Electrons colour checks passed`)
