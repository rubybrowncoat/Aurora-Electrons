import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { createHistory } from '../src/main/theme-history'
import { themeFiles } from '../src/main/theme-storage-files'
import assert from './lib/bounded-assert'

const initial = Buffer.from('initial')
const replacement = Buffer.from('replacement')
const icon = { operation: 'write', area: 'Icons', name: 'Fleet.svg', bytes: replacement, previous: initial, origin: { kind: 'catalogue', artist: 'Artist', source: 'https://example.org/', licence: 'CC BY', modifications: 'Crop' } }
const generated = { kind: 'generated', seed: 'ABC', options: { width: 110, weave: true, bevel: false } }
const scratch = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'ae-atm-history-')))
const roots = []
async function installation () {
  const root = fs.mkdtempSync(path.join(scratch, 'case-'))
  roots.push(root)
  const files = await themeFiles({ root, assertCurrent () {}, assertWritable () {}, backupDatabases: () => [] })
  return { root, files, history: createHistory(files) }
}

const cases = [
  ['Inspection creates no files; only matching installation, name, folder and bytes recover attribution', async ({ history, root, files }) => {
    assert.deepEqual(await history.read(), [])
    assert.deepEqual(fs.readdirSync(root), [])
    assert.equal(await history.record(icon), null)
    const reopened = createHistory(files)
    const entries = await reopened.read()
    const result = reopened.origin(entries, 'Icons', 'FLEET.svg', replacement)
    assert.deepEqual(result, { ...icon.origin, date: entries[0].date })
    assert.equal(reopened.origin(entries, 'Icons', 'Fleet.svg', initial), null)
    assert.equal(reopened.origin(entries, 'Icons', 'Other.svg', replacement), null)
    assert.equal(reopened.origin(entries, 'Medals', 'Fleet.svg', replacement), null)
    assert.deepEqual(await (await installation()).history.read(), [])
  }],
  ['Failed replacements never transfer credits; successful rollback restores the original content record', async ({ history }) => {
    await history.record(icon)
    const custom = { ...icon, bytes: initial, previous: replacement, origin: { kind: 'imported', originalName: 'art.svg', author: 'Creator', licence: 'CC0', save: 'secret.db' } }
    await history.record({ ...custom, outcome: 'failed' })
    assert.equal(history.origin(await history.read(), 'Icons', 'Fleet.svg', initial), null)
    await history.record(custom)
    const imported = history.origin(await history.read(), 'Icons', 'Fleet.svg', initial)
    assert.deepEqual(imported, { kind: 'imported', originalName: 'art.svg', author: 'Creator', licence: 'CC0', date: imported.date })
    await history.record({ ...icon, operation: 'rollback', origin: { kind: 'rollback' }, outcome: 'reversed' })
    const entries = await history.read()
    assert.deepEqual(entries.map(({ outcome }) => outcome), ['success', 'failed', 'success', 'reversed'])
    assert.deepEqual(history.origin(entries, 'Icons', 'Fleet.svg', replacement), entries[0].origin)
    assert.equal(entries[0].hash, entries[2].previousHash)
  }],
  ['Ribbon options and seed survive a move, but not a byte-changing substitution', async ({ history }) => {
    const ribbon = { operation: 'write', area: 'Medals', name: '1.png', bytes: initial, origin: generated }
    await history.record(ribbon)
    const move = { ...ribbon, name: '2.png', origin: { kind: 'move', originalName: '1.png' } }
    await history.record(move)
    await history.record({ ...move, name: '3.png', bytes: replacement })
    const entries = await history.read()
    assert.deepEqual(history.origin(entries, 'Medals', '2.png', initial), { ...generated, date: entries[0].date })
    assert.equal(history.origin(entries, 'Medals', '3.png', replacement), null)
  }],
  ['A favourite preserves the verified medal origin under a fresh filename, never across changed bytes', async ({ history, files }) => {
    const ribbon = { operation: 'write', area: 'Medals', name: '5.png', bytes: initial, origin: generated }
    await history.record(ribbon)
    const favorite = { operation: 'write', area: 'Favorites', name: 'award.png', bytes: initial, origin: { kind: 'move', originalName: '5.png', originalArea: 'Medals' } }
    await history.record(favorite)
    const reopened = createHistory(files)
    const restore = { operation: 'write', area: 'Medals', name: '42.png', bytes: initial, origin: { kind: 'move', originalName: 'award.png', originalArea: 'Favorites' } }
    await reopened.record(restore)
    await reopened.record({ ...restore, name: '43.png', bytes: replacement })
    await reopened.record({ ...restore, name: '44.png', origin: { ...restore.origin, originalArea: 'Medals' } })
    const entries = await reopened.read()
    assert.deepEqual(reopened.origin(entries, 'Medals', '42.png', initial), { ...generated, date: entries[0].date })
    assert.equal(reopened.origin(entries, 'Medals', '43.png', replacement), null)
    assert.equal(reopened.origin(entries, 'Medals', '44.png', initial), null)
  }],
  ['A partial restore retains the displaced-file path and distinguishes reversals from attempted changes', async ({ history }) => {
    const details = { completed: ['Flags/a.jpg', 'Flags/b.jpg'], failed: ['Flags/c.jpg'], reversed: ['Flags/a.jpg'], retained: ['Flags/d.jpg'], recovery: 'ATM/Backups/Restore-recovery-a.zip' }
    await history.record({ operation: 'restore', area: 'Flags', name: '*', outcome: 'partial', details })
    const [entry] = await history.read()
    assert.deepEqual(entry.details, details)
    assert.equal(entry.outcome, 'partial')
    assert.equal(entry.hash, null)
  }],
  ['Unreadable local history cannot be silently replaced or reported as a successful update', async ({ history, root }) => {
    await history.record(icon)
    const file = path.join(root, 'ATM/Electrons/History/log.json')
    fs.writeFileSync(file, '{')
    await assert.rejects(history.read())
    assert.ok(await history.record(icon))
    assert.equal(fs.readFileSync(file, 'utf8'), '{')
  }],
]
let passed = 0
for (const [title, run] of cases) {
  try {
    await run(await installation())
    passed++
  } catch (error) {
    console.error(`FAIL ${title}`, error)
    process.exitCode = 1
  }
}
for (const root of roots) {
  const file = path.join(root, 'ATM/Electrons/History/log.json')
  if (fs.existsSync(file)) fs.unlinkSync(file)
  for (const relative of ['ATM/Electrons/History', 'ATM/Electrons', 'ATM', '']) {
    const dir = path.join(root, relative)
    if (fs.existsSync(dir)) fs.rmdirSync(dir)
  }
}
fs.rmdirSync(scratch)
console.log(`${passed} of ${cases.length} installation history checks passed`)
