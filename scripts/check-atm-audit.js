import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { openThemeStorage } from '../src/main/theme-storage'
import { inventory, readAuditFile } from '../src/renderer/utilities/atm/installation-audit'
import { validateIcon } from '../src/renderer/utilities/atm/icons-svg'
import assert from './lib/bounded-assert'

const gif = Buffer.from('R0lGODlhAQABAIAAAAAAAP///ywAAAAAAQABAAACAUwAOw==', 'base64')
const icon = Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"><circle r="3"/></svg>')
const scratch = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'ae-atm-audit-')))
const user = { save: 'a.db', game: 'Game', race: 'Player' }
const flag = { name: 'FLEET.gif', users: [user] }
const gap = { name: 'missing.gif', users: [user, { ...user, game: 'Other' }] }
const location = (name) => path.join(scratch, name)
function put (name, bytes) {
  fs.mkdirSync(path.dirname(location(name)), { recursive: true })
  fs.writeFileSync(location(name), bytes)
}
function snapshot (dir = scratch, output = []) {
  for (const item of fs.readdirSync(dir, { withFileTypes: true })) {
    const name = path.join(dir, item.name)
    if (item.isDirectory()) snapshot(name, output)
    else output.push([name, fs.readFileSync(name)])
  }
  return output
}

let attempts = 0
const open = (unavailable = ['unreadable.db'], writable = false) => openThemeStorage({
  root: scratch,
  assertCurrent () {},
  assertWritable () {
    if (writable) return
    attempts++
    throw new Error('Read-only')
  },
  backupDatabases: () => [],
  validateIcon,
  usage: async (area) => ({ scanned: ['a.db'], unavailable, files: area === 'Medals' ? [flag, gap] : [] }),
})

function fixture () {
  attempts = 0
  put('Medals/fleet.gif', gif)
  put('Medals/spare.gif', gif)
  put('Icons/Fleet.svg', icon)
  put('ATM/Backups/Icons/Fleet.svg', Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"><circle r="2"/></svg>'))
  put('Icons/Unknown.svg', icon)
}

const cases = [
  ['Read-only scan reconciles changed toolbar icons, duplicates, named users and an unreadable save', async () => {
    const before = snapshot()
    const workspace = await open()
    const report = await workspace.audit()
    const groups = inventory(report)
    const medals = groups.find(({ area }) => area === 'Medals')
    const icons = groups.find(({ area }) => area === 'Icons')
    assert.equal(report.archive.status, 'absent')
    assert.equal(icons.counts.modified, 1)
    assert.equal(icons.counts.unverified, 1)
    assert.equal(icons.counts.original, 0)
    assert.equal(medals.counts.installed, 2)
    assert.equal(medals.counts.duplicate, 2)
    assert.equal(medals.counts.missing, 1)
    assert.equal(medals.counts.unreferenced, 0)
    assert.equal(medals.counts.added, 0)
    assert.deepEqual(medals.rows.find(({ missing }) => missing).users, gap.users)
    assert.deepEqual(medals.usage.unavailable, ['unreadable.db'])
    const live = medals.rows.find(({ name }) => name === 'fleet.gif')
    assert.deepEqual(live.users, [user])
    assert.deepEqual(await readAuditFile(workspace, 'Medals', live.name, live.hash), gif)
    await workspace.audit()
    assert.deepEqual(snapshot(), before)
    assert.equal(attempts, 0)
  }],
  ['Complete save coverage exposes only the spare; changed bytes cannot supply an old preview', async () => {
    const workspace = await open([])
    const medals = inventory(await workspace.audit()).find(({ area }) => area === 'Medals')
    assert.deepEqual(medals.rows.filter(({ unreferenced }) => unreferenced).map(({ name }) => name), ['spare.gif'])
    const spare = medals.rows.find(({ unreferenced }) => unreferenced)
    const changed = Buffer.from(gif)
    changed[13] = 255
    put('Medals/spare.gif', changed)
    await assert.rejects(readAuditFile(workspace, 'Medals', spare.name, spare.hash))
    assert.equal(attempts, 0)
  }],
  ['An unreadable backup and a corrupt archive are distinct; inspection preserves both', async () => {
    put('ATM/Backups/Originals.zip', Buffer.from('broken'))
    put('ATM/Backups/Icons/Unknown.svg', Buffer.from('<svg><script/></svg>'))
    const before = snapshot()
    const report = await (await open()).audit()
    assert.equal(report.archive.status, 'corrupt')
    const toolbar = inventory(report).find(({ area }) => area === 'Icons')
    assert.equal(toolbar.counts.unavailable, 1)
    assert.equal(toolbar.counts.modified, 1)
    assert.deepEqual(snapshot(), before)
    assert.equal(attempts, 0)
  }],
  ['A restored private favourite retains the imported artist, licence and source after inspection reconnects', async () => {
    const bytes = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVQIW2P4//8/AwAI/AL+KDvH2AAAAABJRU5ErkJggg==', 'base64')
    const editor = await open([], true)
    const source = { kind: 'imported', originalName: 'ribbon.png', author: 'Creator', licence: 'CC0' }
    await editor.write('Medals', '4.png', bytes, { previous: null, origin: source })
    await editor.write('Favorites', '4.png', bytes, { previous: null, origin: { kind: 'move', originalArea: 'Medals', originalName: '4.png' } })
    await editor.write('Medals', '77.png', await editor.read('Favorites', '4.png'), { previous: null, origin: { kind: 'move', originalArea: 'Favorites', originalName: '4.png' } })
    const report = await (await open([])).audit()
    const medals = inventory(report).find(({ area }) => area === 'Medals')
    const restored = medals.rows.find(({ name }) => name === '77.png')
    const original = medals.rows.find(({ name }) => name === '4.png')
    assert.deepEqual(restored.origin, { ...source, date: original.origin.date })
    assert.deepEqual(await readAuditFile(editor, 'Medals', restored.name, restored.hash), bytes)
    assert.equal(attempts, 0)
  }],
  ['Incomplete legacy snapshots distinguish modified and removed pictures without classifying additions', () => {
    const files = [{ name: 'a.gif', hash: 'changed', originalHash: 'first' }, { name: 'b.gif', hash: null, originalHash: 'first' }, { name: 'c.gif', hash: 'live', originalHash: null }]
    const [medals] = inventory({ archive: { status: 'valid', complete: false }, folders: [{ area: 'Medals', files, usage: { files: [], scanned: ['a.db'], unavailable: [] } }], icons: [] })
    assert.equal(medals.counts.modified, 1)
    assert.equal(medals.counts.removed, 1)
    assert.equal(medals.counts.added, 0)
    assert.equal(medals.counts.missing, 0)
  }],
]
let passed = 0
for (const [title, run] of cases) {
  try {
    fixture()
    await run()
    passed++
  } catch (error) {
    console.error(`FAIL ${title}`, error)
    process.exitCode = 1
  } finally {
    for (const [name] of snapshot()) fs.unlinkSync(name)
  }
}
for (const relative of ['ATM/Backups/Icons', 'ATM/Backups/Medals', 'ATM/Backups', 'ATM/Electrons/History', 'ATM/Electrons', 'ATM/Extra Graphics/Medals/Favorites', 'ATM/Extra Graphics/Medals', 'ATM/Extra Graphics', 'ATM', 'Medals', 'Icons', '']) {
  if (fs.existsSync(location(relative))) fs.rmdirSync(location(relative))
}
console.log(`${passed} of ${cases.length} installation audit checks passed`)
