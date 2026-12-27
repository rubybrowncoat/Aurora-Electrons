// An Electrons colour edit must survive the appearance-file reader without changing another role or the draft it came from.
const { activeAppearance, applyPolicy, exportAppearanceFile, importAppearanceFile, importedAppearances, reviewAppearance } = require('../src/renderer/utilities/appearance')
const { parseColor } = require('../src/renderer/utilities/appearance-contrast')
const { proposeRepairs, repairedDocument } = require('../src/renderer/utilities/atm/contrast-repair')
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
const snapshot = activeAppearance()
const sky = exportAppearanceFile('light', 0)
Object.assign(sky.roles.space, { background: '#fefefe', label: '#ffffff', bodyOrbit: '#32cd32', jumpExplored: '#ffa500', jumpUnexplored: '#000000' })
const before = JSON.stringify(sky)
const single = proposeRepairs(sky, 'space.label')
const fixed = repairedDocument(sky, single)
check('A white sky label needs the first grey below #777777 for 4.5 on near-white; equal page colours stay put', [fixed?.roles.space.label, fixed?.roles.surfaces.background, fixed?.roles.space.bodyOrbit, single.resolved, single.outstanding], ['#767676', '#ffffff', '#32cd32', 1, 2])
check('Undoing one change restores the exact source file', JSON.stringify(repairedDocument(fixed, single, true)), before)
const set = proposeRepairs(sky)
const batch = repairedDocument(sky, set)
check('The three map repairs together meet the individual text and graphic targets', [set.resolved, set.outstanding, set.added, set.blocking, set.edits.map(({ path }) => path).sort()], [3, 0, 0, 0, ['space.bodyOrbit', 'space.jumpExplored', 'space.label']])
check('The proposed jump retains its orange hue and the orbit stays green', [parseColor(batch.roles.space.jumpExplored), parseColor(batch.roles.space.bodyOrbit)].map(({ r, g, b }, index) => index ? g > r && r === b : r > g && b === 0 && Math.abs(g / r - 165 / 255) < 0.01), [true, true])
check('Undoing a batch restores exact values without changing its source', [JSON.stringify(repairedDocument(batch, set, true)), JSON.stringify(sky)], [before, before])
check('A later edit supersedes an unaccepted proposal or an undo', [repairedDocument(fixed, set), repairedDocument(edit('space.label', 'rgb', '#123456', batch), set, true)], [null, null])
const shared = exportAppearanceFile('light', 0)
shared.roles.inks.body = '#ffffff'
shared.roles.surfaces.chrome = '#555555'
check('A shared body ink cannot reach 4.5 on white and #555555 together', proposeRepairs(shared, 'inks.body').skipped, ['inks.body'])
const translucent = edit('inks.text', 'rgb', '#ffffff', draft)
const adjusted = proposeRepairs(translucent, 'inks.text')
check('The control text repair retains 87% opacity and clears the page block', [parseColor(adjusted.next.roles.inks.text).a, adjusted.blocking, adjusted.resolved > 0], [0.87, 0, true])
check('An invisible foreground cannot be repaired by lightness', proposeRepairs(transparent, 'inks.text').skipped, ['inks.text'])
const coupled = exportAppearanceFile('light', 0)
coupled.roles.focus.primary = '#ffffff'
for (const key of Object.keys(coupled.roles.severity)) coupled.roles.severity[key] = '#ffffff'
coupled.roles.inks.onColor = '#ffffff'
const combined = proposeRepairs(coupled)
check('Independently darkening a white toolbar and its white ink leaves their joint contrast below target', [combined.edits.some(({ path }) => path === 'inks.onColor'), combined.edits.some(({ path }) => path === 'focus.primary'), combined.comparisons.some(({ path, surfacePath, pass, ratio }) => path === 'inks.onColor' && surfacePath === 'focus.primary' && !pass && ratio < 2)], [true, true, true])
const repeated = edit('charts.categorical.0', 'rgb', '#ffffff', sky)
const reviewRoles = reviewAppearance(repeated)
const uses = reviewRoles.entry.report.findings
check('Equal colours keep separate role identities and equal card and page surfaces', uses.filter(({ foreground }) => foreground === '#ffffff').map(({ path, surfacePath }) => [path, surfacePath]).sort(), [['charts.categorical.0', 'surfaces.background'], ['charts.categorical.0', 'surfaces.card'], ['charts.categorical.0', 'surfaces.chrome'], ['space.label', 'space.background']])
reviewRoles.cancel()
const layered = reviewAppearance(edit('inks.body', 'rgb', '#ffffff', sky))
check('A selected-row finding retains its card, wash and foreground', layered.entry.report.findings.some(({ path, surfacePath, layers }) => path === 'inks.body' && surfacePath === 'surfaces.card' && layers?.includes('rows.selected')), true)
layered.cancel()
check('Proposing, accepting and undoing repairs leave the applied appearance and earlier draft alone', [activeAppearance() === snapshot, importedAppearances().draft === imported], [true, true])
console.log(`${passed} of ${total} Electrons colour checks passed`)
