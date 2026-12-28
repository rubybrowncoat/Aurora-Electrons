// ATM README: first-run originals, editable folder backups, once-only icon backups, placeholder detection and preservation of referenced names. Real files in isolated scratch directories only.
import fs from 'node:fs'
import io from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import { crc32 } from 'node:zlib'
import { unzipSync, zipSync } from 'fflate'
import { openThemeStorage } from '../src/main/theme-storage'
import assert from './lib/bounded-assert'

const gif = Buffer.from('R0lGODlhAQABAIAAAAAAAP///ywAAAAAAQABAAACAUwAOw==', 'base64')
const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAIAAACQd1PeAAAADElEQVR42mP4rysCAANvAUEoFSUyAAAAAElFTkSuQmCC', 'base64')
const bmp = Buffer.from('Qk06AAAAAAAAADYAAAAoAAAAAQAAAAEAAAABABgAAAAAAAQAAADEDgAAxA4AAAAAAAAAAAAAFC3/AA==', 'base64')
const jpeg = Buffer.from('/9j/4AAQSkZJRgABAQAAAQABAAD/2wBDAAgGBgcGBQgHBwcJCQgKDBQNDAsLDBkSEw8UHRofHh0aHBwgJC4nICIsIxwcKDcpLDAxNDQ0Hyc5PTgyPC4zNDL/2wBDAQkJCQwLDBgNDRgyIRwhMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjL/wAARCAABAAEDASIAAhEBAxEB/8QAFQABAQAAAAAAAAAAAAAAAAAAAAX/xAAUEAEAAAAAAAAAAAAAAAAAAAAA/8QAFQEBAQAAAAAAAAAAAAAAAAAABgf/xAAUEQEAAAAAAAAAAAAAAAAAAAAA/9oADAMBAAIRAxEAPwCQAKK+/9k=', 'base64')
const alternate = Buffer.from(gif)
alternate[13] = 255
const sql = Buffer.from('SQLite format 3\u0000synthetic')
const svg = Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"/>')
const icon = Buffer.from('<svg/>')
const xml = Buffer.from('<AuroraConfig/>')
const original = 'ATM/Backups/Originals.zip'
const scratch = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'ae-atm-storage-')))
let passed = 0

function fixture () {
  const root = fs.mkdtempSync(path.join(scratch, 'case-'))
  const at = (name) => path.join(root, name)
  const put = (name, bytes) => {
    fs.mkdirSync(path.dirname(at(name)), { recursive: true })
    fs.writeFileSync(at(name), bytes)
  }
  const get = (name) => fs.readFileSync(at(name))
  const open = (extra = {}) => openThemeStorage({
    root,
    assertCurrent () {},
    assertWritable () {},
    usage: async () => ({ files: [], scanned: [], unavailable: [] }),
    references: async () => [],
    backupDatabases: () => [],
    validateIcon (bytes) {
      if (!svg.equals(bytes) && !icon.equals(bytes)) { throw new Error('Rejected test icon') }
    },
    ...extra,
  })
  return { at, put, get, open }
}

async function check (title, run) {
  try {
    await run(fixture())
    passed++
  } catch (error) {
    console.error(`FAIL ${title}`, error)
    process.exitCode = 1
  }
}

async function restore (store, area = null) {
  const { token } = await store.planRestore(area)
  return area ? await store.restore(area, token) : await store.restoreOriginals(token)
}

const cases = [
  ['Revocation after hard-link publication leaves one independent file and no temporary names', async ({ open, at }) => {
    let granted = true
    const check = () => { if (!granted) throw Object.assign(new Error('Revoked'), { code: 'REVOKED' }) }
    const store = await open({ assertCurrent: check, assertWritable: check })
    const link = io.link
    io.link = async (...args) => {
      await link(...args)
      granted = false
    }
    try {
      await store.write('Config', 'AuroraConfig.xml', xml, { previous: null })
    } finally {
      io.link = link
    }
    assert.equal(granted, false)
    assert.deepEqual(fs.readdirSync(at('')), ['AuroraConfig.xml'])
    assert.equal(fs.statSync(at('AuroraConfig.xml')).nlink, 1)
    assert.deepEqual(await (await open()).read('Config', 'AuroraConfig.xml'), xml)
  }],
  ['A missing legacy archive is not replaced on the first edit', async ({ open, put, at, get }) => {
    put('ATM/Backups/Flags/a.gif', gif)
    put('Flags/a.gif', alternate)
    const store = await open()
    await assert.rejects(store.write('Flags', 'a.gif', gif, { previous: alternate }), { code: 'ARCHIVE_MISSING' })
    assert.deepEqual(get('Flags/a.gif'), alternate)
    assert.deepEqual(get('ATM/Backups/Flags/a.gif'), gif)
    assert.equal(fs.existsSync(at(original)), false)
  }],
  ['An empty, damaged or subsequently missing backup blocks picture replacement', async ({ open, put, at, get }) => {
    put(original, zipSync({ 'Flags/a.gif': gif }))
    put('Flags/a.gif', gif)
    put('ATM/Backups/Flags/other.txt', 'preserve')
    const store = await open()
    const change = () => store.write('Flags', 'a.gif', alternate, { previous: gif })
    await assert.rejects(change(), { code: 'BACKUP' })
    put('ATM/Backups/Flags/a.gif', 'bad')
    await assert.rejects(change(), { code: 'BACKUP' })
    assert.deepEqual(get('Flags/a.gif'), gif)
    put('ATM/Backups/Flags/a.gif', gif)
    await change()
    fs.renameSync(at('ATM/Backups/Flags'), at('removed'))
    await assert.rejects(store.write('Flags', 'a.gif', gif, { previous: alternate }), { code: 'STALE' })
    assert.deepEqual(get('Flags/a.gif'), alternate)
  }],
  ['Restore review binds every target, source bytes, use and installation session', async ({ open, put, get }) => {
    put('Flags/a.gif', gif)
    let used = []
    const store = await open({ references: async () => used })
    await store.backup('Flags')
    put('Flags/a.gif', alternate)
    put('Flags/new.gif', alternate)
    const plan = await store.planRestore('Flags')
    assert.deepEqual(plan.changes, [{ area: 'Flags', name: 'a.gif', action: 'replace' }, { area: 'Flags', name: 'new.gif', action: 'remove' }])
    await assert.rejects(store.restore('Flags'), { code: 'STALE' })
    await assert.rejects((await open()).restore('Flags', plan.token), { code: 'STALE' })
    used = ['new.gif']
    await assert.rejects(store.restore('Flags', plan.token), { code: 'STALE' })
    used = []
    put('ATM/Backups/Flags/a.gif', alternate)
    await assert.rejects(store.restore('Flags', plan.token), { code: 'STALE' })
    put('ATM/Backups/Flags/a.gif', gif)
    put('Flags/hidden.gif', gif)
    await assert.rejects(store.restore('Flags', plan.token), { code: 'STALE' })
    assert.deepEqual(get('Flags/a.gif'), alternate)
    assert.deepEqual(get('Flags/new.gif'), alternate)
    assert.deepEqual(get('Flags/hidden.gif'), gif)
  }],
  ['A pending selection survives stale blank claims and still protects its first non-default preset', async ({ open, put, get }) => {
    const initial = Buffer.from('<AuroraConfig><Test/></AuroraConfig>')
    put('AuroraConfig.xml', initial)
    put('ATM/Electrons/theme.json', '{"preset":"same.xml","pending":true}')
    const store = await open()
    await assert.rejects(store.write('Config', 'AuroraConfig.xml', xml, { previous: initial, blank: true }), { code: 'STALE' })
    await store.write('Config', 'AuroraConfig.xml', xml, { previous: initial, origin: { backup: 'first.xml' } })
    assert.deepEqual(get('ATM/Presets/first.xml'), initial)
    assert.deepEqual(get('AuroraConfig.xml.bak'), initial)
    assert.deepEqual(JSON.parse(get('ATM/Electrons/theme.json')), { preset: null })
  }],
  ['Unauthorised storage rejects every mutation even without a host', async ({ at, open }) => {
    const store = await open({ assertWritable: undefined })
    for (const [method, ...args] of [['write', 'Config', 'AuroraConfig.xml', xml, { previous: null }], ['remove', 'Flags', 'a.gif', { previous: gif }], ['backup', 'Flags'], ['restore', 'Flags'], ['restoreOriginals'], ['recoverArchive'], ['log', 'repair']]) {
      await assert.rejects(store[method](...args), { code: 'READ_ONLY' })
    }
    assert.deepEqual(fs.readdirSync(at('')), [])
  }],
  ['No-op XML, icon and picture edits need neither backups nor history', async ({ at, put, open }) => {
    put('Flags/a.gif', gif)
    put('Icons/a.svg', svg)
    put('AuroraConfig.xml', xml)
    const store = await open()
    for (const [area, name, bytes] of [['Config', 'AuroraConfig.xml', xml], ['Flags', 'a.gif', gif], ['Icons', 'a.svg', svg]]) {
      await store.write(area, name, bytes, { previous: bytes })
    }
    assert.equal(fs.existsSync(at('ATM')), false)
    assert.equal(fs.existsSync(at('AuroraConfig.xml.bak')), false)
    const csv = Buffer.from('7,0,1')
    await store.write('Working', 'events.csv', csv, { previous: null })
    await assert.rejects(store.write('Working', 'events.csv', Buffer.from('8,0,1'), { previous: null }), { code: 'STALE' })
    assert.equal(fs.existsSync(at(original)), false)
  }],
  ['A failed initial XML preset preserves live bytes, backup and earlier presets', async ({ put, get, open, at }) => {
    const first = Buffer.from('<AuroraConfig><Test/></AuroraConfig>')
    put('AuroraConfig.xml', first)
    put('AuroraConfig.xml.bak', xml)
    put('ATM/Presets/existing.xml', xml)
    const store = await open()
    await assert.rejects(store.write('Config', 'AuroraConfig.xml', xml, { previous: first, origin: { backup: 'existing.xml' } }), { code: 'STALE' })
    assert.deepEqual(get('AuroraConfig.xml'), first)
    assert.deepEqual(get('AuroraConfig.xml.bak'), xml)
    assert.deepEqual(get('ATM/Presets/existing.xml'), xml)
    assert.equal(fs.existsSync(at('ATM/Electrons/theme.json')), false)
    await store.write('Config', 'AuroraConfig.xml', xml, { previous: first, origin: { backup: 'night.xml' } })
    assert.deepEqual(get('ATM/Presets/night.xml'), first)
    assert.deepEqual(get('AuroraConfig.xml.bak'), first)
    assert.equal(fs.existsSync(at(original)), false)
  }],
  ['Damaged or lost archives require a reviewed baseline and do not block XML', async ({ put, get, open, at }) => {
    put('Flags/a.gif', gif)
    put(original, 'broken')
    const store = await open()
    assert.equal((await store.audit()).archive.status, 'corrupt')
    await assert.rejects(store.write('Flags', 'a.gif', alternate, { previous: gif }), { code: 'ARCHIVE_CORRUPT' })
    await store.write('Config', 'AuroraConfig.xml', xml, { previous: null })
    assert.deepEqual(get('AuroraConfig.xml'), xml)
    assert.deepEqual(get('Flags/a.gif'), gif)
    put(original, 'other')
    await assert.rejects(store.recoverArchive(), { code: 'STALE' })
    assert.equal(get(original).toString(), 'other')
    assert.equal((await store.audit()).archive.status, 'corrupt')
    const { recovery } = await store.recoverArchive()
    assert.equal(get(recovery).toString(), 'other')
    assert.ok(gif.equals(unzipSync(get(original))['Flags/a.gif']))
    const report = await store.audit()
    assert.equal(report.archive.complete, true)
    assert.equal(report.archive.coverage.Flags, 1)
    assert.equal(report.recoveries[0].name, path.basename(recovery))
    await assert.rejects(store.recoverArchive(), { code: 'ARCHIVE_VALID' })
    fs.unlinkSync(at(original))
    const reopened = await open()
    await assert.rejects(reopened.write('Flags', 'a.gif', alternate, { previous: gif }), { code: 'ARCHIVE_MISSING' })
    assert.equal((await reopened.audit()).archive.status, 'absent')
    await reopened.recoverArchive()
    assert.deepEqual(await reopened.readBackup('Flags', 'a.gif', true), gif)
  }],
  ['Audit reconciles imported bytes, changed icons, duplicates, placeholders and missing names', async ({ put, get, open }) => {
    put('Flags/a.gif', gif)
    put('Flags/b.gif', gif)
    put('Icons/a.svg', svg)
    put('ATM/Placeholders.txt', 'A82BA3A9D42148E9CF209DF13D8C3F3D')
    const store = await open({ usage: async (area) => ({ files: area === 'Flags' ? [{ name: 'missing.gif', users: [] }] : [], scanned: ['one.db'], unavailable: ['two.db'] }) })
    await store.write('Flags', 'c.gif', alternate, { previous: null, origin: { kind: 'imported', originalName: 'portrait.gif' } })
    await store.write('Icons', 'a.svg', icon, { previous: svg, origin: { kind: 'custom' } })
    const report = await store.audit()
    const flags = report.folders.find((item) => item.area === 'Flags')
    const find = (name) => flags.files.find((file) => file.name === name)
    assert.deepEqual(flags.usage.unavailable, ['two.db'])
    assert.equal(find('missing.gif').hash, null)
    assert.equal(find('a.gif').placeholder, true)
    assert.equal(find('b.gif').hash, find('a.gif').hash)
    assert.equal(find('a.gif').hash, find('a.gif').originalHash)
    assert.equal(find('a.gif').hash, find('a.gif').backupHash)
    assert.equal(find('a.gif').origin.kind, 'installation')
    assert.equal(find('c.gif').origin.originalName, 'portrait.gif')
    assert.deepEqual(get('Flags/c.gif'), alternate)
    assert.notEqual(report.icons[0].hash, report.icons[0].backupHash)
    assert.equal(report.icons[0].backup.status, 'valid')
    assert.deepEqual(report.history.filter(({ operation }) => operation === 'write').map(({ name }) => name), ['c.gif', 'a.svg'])
    put('Flags/c.gif', gif)
    const after = await store.audit()
    assert.equal(after.folders.find(({ area }) => area === 'Flags').files.find(({ name }) => name === 'c.gif').origin, null)
  }],
  ['Failed hard link publication prevents the protected picture edit', async ({ at, put, get, open }) => {
    put('Flags/a.gif', gif)
    const store = await open()
    const link = io.link
    io.link = async () => { throw Object.assign(new Error('Unsupported'), { code: 'ENOTSUP' }) }
    try {
      await assert.rejects(store.write('Flags', 'a.gif', alternate, { previous: gif }), { code: 'ENOTSUP' })
    } finally {
      io.link = link
    }
    assert.equal(fs.existsSync(at(original)), false)
    assert.deepEqual(get('Flags/a.gif'), gif)
  }],
  ['Newly required or favourite names and changed spares stop allocation', async ({ put, at, open }) => {
    put('ATM/Extra Graphics/Medals/Favorites/2.png', png)
    put('Medals/spare.gif', alternate)
    const store = await open({ references: async () => ['1.png'] })
    await assert.rejects(store.write('Medals', '1.png', png, { previous: null, unused: true }), { code: 'IN_USE' })
    await assert.rejects(store.write('Medals', '2.png', png, { previous: null, notFavorite: true }), { code: 'FAVORITE' })
    await assert.rejects(store.write('Medals', '3.gif', gif, { previous: null, spare: { name: 'spare.gif', hash: '0'.repeat(64) } }), { code: 'STALE' })
    put('ATM/Medals.csv', 'x')
    await assert.rejects(store.write('Medals', '4.gif', gif, { previous: null, working: null }), { code: 'STALE' })
    assert.deepEqual(fs.readdirSync(at('Medals')), ['spare.gif'])
  }],
  ['First picture change captures live images without rotating an existing folder backup', async ({ put, get, open, at }) => {
    put('Flags/a.gif', gif)
    put('ATM/Backups/Flags/a.gif', alternate)
    put('Races/b.gif', alternate)
    put('Medals/medals.csv', '7')
    const store = await open()
    assert.equal(fs.existsSync(at(original)), false)
    await store.recoverArchive((await store.audit()).archive.revision)
    await restore(store, 'Flags')
    const zip = get(original)
    const entries = unzipSync(zip)
    assert.deepEqual(Object.keys(entries).sort(), ['Flags/', 'Flags/a.gif', 'Medals/', 'Races/', 'Races/b.gif', 'ShipIcons/', 'StationIcons/'])
    assert.ok(gif.equals(entries['Flags/a.gif']))
    assert.deepEqual(get('ATM/Backups/Races/b.gif'), alternate)
    assert.deepEqual(get('ATM/Backups/Flags/a.gif'), alternate)
    assert.deepEqual(get('Flags/a.gif'), alternate)
    await store.write('Races', 'b.gif', gif, { previous: alternate })
    await store.backup('Races')
    assert.deepEqual(get('ATM/Backups/Races/b.gif'), gif)
    await restore(await open())
    assert.deepEqual(get('Flags/a.gif'), gif)
    assert.deepEqual(get('Races/b.gif'), alternate)
    assert.deepEqual(get(original), zip)
    assert.deepEqual(await store.list('Medals'), [])
    assert.deepEqual(await store.read('Medals', 'medals.csv'), Buffer.from('7'))
    await assert.rejects(store.write('Medals', 'medals.csv', gif))
    await assert.rejects(store.remove('Medals', 'medals.csv'))
    assert.deepEqual(get('Medals/medals.csv'), Buffer.from('7'))
  }],
  ['Backup and restore replace images only and keep extra files in use', async ({ put, at, get, open }) => {
    put('Medals/a.gif', gif)
    const store = await open({ references: async () => ['USED.GIF'] })
    await store.backup('Medals')
    put('Medals/b.gif', gif)
    put('Medals/note.txt', 'live')
    put('ATM/Backups/Medals/note.txt', 'backup')
    fs.unlinkSync(at('Medals/a.gif'))
    await store.backup('Medals')
    assert.equal(fs.existsSync(at('ATM/Backups/Medals/a.gif')), false)
    put('Medals/used.gif', gif)
    put('Medals/extra.gif', gif)
    put('Medals/b.gif', alternate)
    await restore(store, 'Medals')
    assert.deepEqual((await store.list('Medals')).sort(), ['b.gif', 'used.gif'])
    assert.deepEqual(get('Medals/b.gif'), gif)
    assert.equal(get('Medals/note.txt').toString(), 'live')
    assert.equal(get('ATM/Backups/Medals/note.txt').toString(), 'backup')
  }],
  ['In-use image removal and unused-only replacement fail closed', async ({ put, get, open }) => {
    put('Flags/a.gif', gif)
    const store = await open({ references: async () => ['A.GIF'] })
    await assert.rejects(store.remove('Flags', 'a.gif', { previous: gif }))
    await assert.rejects(store.write('Flags', 'a.gif', alternate, { previous: gif, unused: true }))
    assert.deepEqual(get('Flags/a.gif'), gif)
    const failing = await open({ references: async () => { throw new Error('Unavailable') } })
    await assert.rejects(failing.remove('Flags', 'a.gif', { previous: gif }))
    assert.deepEqual(get('Flags/a.gif'), gif)
  }],
  ['Atomic image creation and byte CAS reject external edits and stale deletes', async ({ put, get, open }) => {
    const store = await open()
    await store.write('ShipIcons', 's.gif', gif)
    await assert.rejects(store.write('ShipIcons', 's.gif', alternate))
    await assert.rejects(store.write('ShipIcons', 's.gif', alternate, { previous: null }))
    put('ShipIcons/s.gif', alternate)
    await assert.rejects(store.write('ShipIcons', 's.gif', gif, { previous: gif }))
    await assert.rejects(store.remove('ShipIcons', 's.gif', { previous: gif }))
    assert.deepEqual(get('ShipIcons/s.gif'), alternate)
    await store.remove('ShipIcons', 's.gif', { previous: alternate })
    assert.equal(await store.read('ShipIcons', 's.gif'), null)
  }],
  ['Mixed-format installation artwork survives inspection, folder restore and original ZIP restore under its saved names', async ({ open, at, put, get }) => {
    const pictures = [
      ['Flags', 'small.jpg', gif, '.gif', jpeg],
      ['Flags', 'large.JPG', png, '.png', jpeg],
      ['Medals', 'Long Service.png', bmp, '.bmp', png],
      ['ShipIcons', 'hull.png', jpeg, '.jpg', png],
      ['StationIcons', 'port.png', jpeg, '.jpg', png],
    ]
    for (const [area, name, bytes] of pictures) put(`${area}/${name}`, bytes)
    const store = await open()
    const inspected = await store.audit()
    assert.deepEqual(inspected.errors, [])
    assert.equal(fs.existsSync(at('ATM')), false)
    for (const [area, name, bytes, format, replacement] of pictures) {
      const file = inspected.folders.find((item) => item.area === area).files.find((item) => item.name === name)
      assert.deepEqual([file.format, file.unavailable], [format, false])
      await store.write(area, name, replacement, { previous: bytes })
      assert.deepEqual(get(`${area}/${name}`), replacement)
      assert.deepEqual(await store.readBackup(area, name), bytes)
      assert.deepEqual(await store.readBackup(area, name, true), bytes)
    }
    const reopened = await open()
    const report = await reopened.audit()
    assert.deepEqual(report.errors, [])
    assert.equal(report.archive.status, 'valid')
    for (const area of new Set(pictures.map(([area]) => area))) await restore(reopened, area)
    for (const [area, name, bytes, , replacement] of pictures) {
      assert.deepEqual(get(`${area}/${name}`), bytes)
      put(`${area}/${name}`, replacement)
    }
    await restore(await open())
    for (const [area, name, bytes] of pictures) assert.deepEqual(get(`${area}/${name}`), bytes)
  }],
  ['Only the displaced picture can be rolled back to its original name with a different format', async ({ open, put, get }) => {
    put('Medals/a.png', bmp)
    const store = await open()
    const rollback = { origin: { kind: 'rollback' }, previous: png }
    await store.write('Medals', 'a.png', png, { previous: bmp })
    await assert.rejects(store.write('Medals', 'a.png', bmp, { previous: png }))
    await assert.rejects(store.write('Medals', 'a.png', gif, rollback))
    await assert.rejects(store.write('Medals', 'b.png', bmp, { ...rollback, previous: null }))
    await assert.rejects((await open()).write('Medals', 'a.png', bmp, rollback))
    await store.write('Medals', 'a.png', bmp, rollback)
    assert.deepEqual(get('Medals/a.png'), bmp)
    await store.remove('Medals', 'a.png', { previous: bmp })
    await store.write('Medals', 'a.png', bmp, { ...rollback, previous: null })
    assert.deepEqual(get('Medals/a.png'), bmp)
  }],
  ['A damaged picture cannot enter through a matching name, a folder backup or a ZIP with a valid outer checksum', async ({ open, put, get }) => {
    const broken = Buffer.from(png)
    broken[42] ^= 1
    const noFrame = Buffer.from(gif)
    noFrame[19] = 0x3B
    const noWidth = Buffer.from(png)
    noWidth.writeUInt32BE(0, 16)
    noWidth.writeUInt32BE(crc32(noWidth.subarray(12, 29)), 29)
    const shortRow = Buffer.from(bmp)
    shortRow.writeInt32LE(100, 18)
    const store = await open()
    for (const [file, bytes] of [['a.png', broken], ['a.png', noWidth], ['b.gif', noFrame], ['c.bmp', shortRow]]) {
      await assert.rejects(store.write('Flags', file, bytes))
    }
    put('Flags/a.png', png)
    put('Medals/live.png', broken)
    put('ATM/Backups/Flags/a.png', broken)
    put(original, zipSync({ 'Flags/a.png': broken }))
    const reopened = await open()
    const report = await reopened.audit()
    assert.equal(report.archive.status, 'corrupt')
    assert.equal(report.folders.find(({ area }) => area === 'Flags').backup.status, 'corrupt')
    assert.equal(report.folders.find(({ area }) => area === 'Medals').files[0].unavailable, true)
    await assert.rejects(reopened.planRestore('Flags'))
    await assert.rejects(reopened.planRestore(null))
    assert.deepEqual(get('Flags/a.png'), png)
  }],
  ['Unsupported and truncated pictures still block inspection and snapshot creation', async ({ open, put, at, get }) => {
    for (const bytes of [sql, Buffer.from('not a picture'), png.subarray(0, 8), jpeg.subarray(0, 16), bmp.subarray(0, 30), gif.subarray(0, 12)]) {
      put('Flags/a.png', bytes)
      const store = await open()
      const report = await store.audit()
      assert.equal(report.folders.find(({ area }) => area === 'Flags').files[0].unavailable, true)
      await assert.rejects(store.write('Medals', 'new.png', png))
      assert.equal(fs.existsSync(at(original)), false)
      assert.deepEqual(get('Flags/a.png'), bytes)
    }
  }],
  ['Restricted names, invalid content and arbitrary areas cannot be written', async ({ open }) => {
    const store = await open()
    for (const name of ['../a.gif', '..\\a.gif', 'C:a.gif', 'x.gif:ads.gif', 'aux.gif', 'COM¹.gif', 'AUX .b.gif', 'a.gif.', 'a.gif ', 'a\u0000.gif', 'longfi~1.gif', 'a.exe']) {
      await assert.rejects(store.write('Flags', name, gif), name)
    }
    for (const area of ['__proto__', 'constructor', 'ATM', '../Flags', ['Flags']]) {
      await assert.rejects(store.list(area))
    }
    await assert.rejects(store.write('Flags', 'a.png', gif))
    await assert.rejects(store.write('Meta', 'a.json', gif))
    await assert.rejects(store.write('Presets', 'a.xml', Buffer.from('<!DOCTYPE x><AuroraConfig/>')))
    await assert.rejects(store.write('Working', 'a.csv', Buffer.from([255])))
    await assert.rejects(store.write('Config', 'other.xml', xml, { previous: null }))
    await store.write('Config', 'AuroraConfig.xml', xml, { previous: null })
    await store.write('Presets', 'night.xml', xml, { createOnly: true })
    await assert.rejects(store.write('Presets', 'night.xml', xml, { createOnly: true }))
    assert.deepEqual(await store.read('Presets', 'night.xml'), xml)
  }],
  ['Database header, reserved names and linked files block reads and edits', async ({ at, put, get, open }) => {
    const store = await open({ backupDatabases: () => [at('ATM/Presets/save.xml')] })
    put('ATM/Presets/hidden.xml', sql)
    put('ATM/Presets/save.xml', xml)
    put('ATM/Presets/other.xml', xml)
    fs.linkSync(at('ATM/Presets/other.xml'), at('other.db'))
    for (const name of ['hidden.xml', 'save.xml', 'other.xml']) {
      await assert.rejects(store.read('Presets', name))
      await assert.rejects(store.write('Presets', name, xml))
      await assert.rejects(store.remove('Presets', name))
    }
    assert.deepEqual(get('ATM/Presets/hidden.xml'), sql)
    assert.deepEqual(get('other.db'), xml)
    put('ATM/ATM.log', sql)
    await assert.rejects(store.log('repair'))
    assert.deepEqual(get('ATM/ATM.log'), sql)
  }],
  ['Linked parent cannot redirect the preset writer', async ({ at, put, open }) => {
    const store = await open()
    put('outside/keep', 'untouched')
    fs.mkdirSync(at('ATM'))
    const junction = at('ATM/Presets')
    fs.symlinkSync(at('outside'), junction, 'junction')
    try {
      await assert.rejects(store.write('Presets', 'a.xml', xml, { previous: null }), { code: 'LINKED' })
      assert.deepEqual(fs.readdirSync(at('outside')), ['keep'])
    } finally {
      fs.unlinkSync(junction)
    }
  }],
  ['Only the first real configuration edit rotates the previous session backup', async ({ put, get, open }) => {
    const name = 'AuroraConfig.xml'
    const backup = `${name}.bak`
    const changed = Buffer.from('<AuroraConfig><Test/></AuroraConfig>')
    put(backup, changed)
    const store = await open()
    await assert.rejects(store.write('Config', backup, xml, { previous: changed }))
    await store.write('Config', name, xml, { previous: null })
    await store.write('Config', name, xml, { previous: xml })
    await assert.rejects(store.write('Config', name, xml, { previous: changed }))
    assert.deepEqual(get(backup), changed)
    await store.write('Config', name, changed, { previous: xml })
    assert.deepEqual(get(backup), xml)
    await store.write('Config', name, xml, { previous: changed })
    assert.deepEqual(get(backup), xml)
    const session = await open()
    put(backup, changed)
    await assert.rejects(session.write('Config', name, changed, { previous: xml }))
    assert.deepEqual(get(backup), changed)
    assert.deepEqual(get(name), xml)
  }],
  ['First toolbar update preserves the actual icon and later restores require its exact bytes', async ({ put, get, at, open }) => {
    const store = await open()
    const file = 'Icons/a.svg'
    const backup = 'ATM/Backups/Icons/a.svg'
    put(file, svg)
    await assert.rejects(store.write('IconBackups', 'a.svg', icon, { createOnly: true }))
    await assert.rejects(store.write('Icons', 'a.svg', svg, { previous: icon }))
    assert.equal(fs.existsSync(at(backup)), false)
    await store.write('Icons', 'a.svg', icon, { previous: svg })
    assert.deepEqual(get(backup), svg)
    assert.deepEqual(get(file), icon)
    await store.write('Icons', 'a.svg', svg, { previous: icon })
    assert.deepEqual(get(backup), svg)
    fs.unlinkSync(at(file))
    await assert.rejects(store.write('Icons', 'a.svg', icon, { previous: null }))
    await store.write('Icons', 'a.svg', svg, { previous: null })
    assert.deepEqual(get(file), svg)
  }],
  ['Legacy icons migrate once without replacing older originals', async ({ at, put, get, open }) => {
    put('ATM/IconBackups/a.svg', svg)
    put('ATM/IconBackups/b.svg', svg)
    put('ATM/Backups/Icons/b.svg', '<svg/>')
    put('Icons/a.svg', svg)
    const store = await open()
    assert.equal(fs.existsSync(at('ATM/Backups/Icons/a.svg')), false)
    assert.deepEqual(await store.read('IconBackups', 'a.svg'), svg)
    await store.write('Icons', 'a.svg', icon, { previous: svg, backup: svg })
    assert.deepEqual(get('ATM/Backups/Icons/a.svg'), svg)
    assert.equal(fs.existsSync(at('ATM/IconBackups/a.svg')), false)
    assert.equal(get('ATM/Backups/Icons/b.svg').toString(), '<svg/>')
    await assert.rejects(store.remove('IconBackups', 'a.svg'))
    await assert.rejects(store.write('IconBackups', 'a.svg', svg, { createOnly: true }))
    await assert.rejects(store.write('Icons', 'a.svg', svg))
    await assert.rejects(store.write('Icons', 'a.svg', xml, { previous: icon }))
    assert.deepEqual(get('Icons/a.svg'), icon)
    assert.equal(fs.existsSync(at(original)), false)
  }],
  ['Legacy placeholder lookup uses file bytes, not names', async ({ put, open }) => {
    put('ATM/Placeholders.txt', '# old\r\n A82BA3A9D42148E9CF209DF13D8C3F3D \r\n')
    put('Races/renamed.gif', gif)
    put('Races/other.gif', alternate)
    assert.deepEqual(await (await open()).placeholders('Races'), ['renamed.gif'])
  }],
  ['An interrupted originals directory never becomes an authoritative partial archive', async ({ put, get, at, open }) => {
    put('ATM/Backups/Originals/Flags/a.gif', gif)
    put('Flags/a.gif', alternate)
    put('Races/b.gif', gif)
    await assert.rejects((await open()).restoreOriginals(), { code: 'ARCHIVE_INCOMPLETE' })
    assert.equal(fs.existsSync(at(original)), false)
    for (const area of ['Races', 'Medals', 'StationIcons', 'ShipIcons']) { fs.mkdirSync(at(`ATM/Backups/Originals/${area}`)) }
    await assert.rejects((await open()).restoreOriginals(), { code: 'ARCHIVE_INCOMPLETE' })
    assert.equal(fs.existsSync(at(original)), false)
    put('ATM/Backups/Originals/Races/b.gif', gif)
    await restore(await open())
    assert.deepEqual(get('Flags/a.gif'), gif)
    assert.deepEqual(get('ATM/Backups/Originals/Flags/a.gif'), gif)
    assert.deepEqual(get('Races/b.gif'), gif)
  }],
  ['Upstream ZIP accepts compressed images and never restores the medals CSV', async ({ put, get, open }) => {
    put(original, zipSync({ 'Flags/': new Uint8Array(), 'Flags/a.gif': gif, 'Medals/medals.csv': Buffer.from('old') }))
    put('Medals/medals.csv', 'current')
    put('Flags/spare.gif', alternate)
    put('ShipIcons/keep.gif', gif)
    await restore(await open())
    assert.deepEqual(get('Flags/a.gif'), gif)
    assert.deepEqual(get('Flags/spare.gif'), alternate)
    assert.deepEqual(get('ShipIcons/keep.gif'), gif)
    assert.equal(get('Medals/medals.csv').toString(), 'current')
  }],
  ['Invalid archives are never regenerated or restored', async ({ put, get, open }) => {
    put('Flags/a.gif', alternate)
    const corrupt = zipSync({ 'Flags/a.gif': gif }, { level: 0 })
    corrupt[30 + 'Flags/a.gif'.length + 13] ^= 1
    const oversized = Buffer.from(zipSync({ 'Flags/a.gif': gif }))
    oversized.writeUInt32LE(40 * 1024 * 1024, 22)
    oversized.writeUInt32LE(40 * 1024 * 1024, oversized.readUInt32LE(oversized.length - 6) + 24)
    for (const bytes of [corrupt, oversized, sql, zipSync({ 'Flags/../a.gif': gif }), zipSync({ 'Flags/a.gif': gif, 'Flags/A.gif': alternate }), zipSync({ 'Flags/a.gif': sql }), zipSync({ 'Flags/a.exe': gif })]) {
      put(original, bytes)
      await assert.rejects((await open()).restoreOriginals())
      assert.ok(get(original).equals(bytes))
      assert.deepEqual(get('Flags/a.gif'), alternate)
    }
  }],
  ['Revoked authorization and lost originals stop pending edits', async ({ put, get, open }) => {
    put('Flags/a.gif', gif)
    let active = true
    const store = await open({
      assertCurrent () { if (!active) { throw new Error('Expired') } },
      references: async () => { active = false; return [] },
    })
    await assert.rejects(store.remove('Flags', 'a.gif', { previous: gif }))
    active = true
    put(original, 'broken')
    await assert.rejects(store.write('Flags', 'a.gif', alternate, { previous: gif }))
    assert.deepEqual(get('Flags/a.gif'), gif)
  }],
  ['Revocation during a batch leaves the displaced images recoverable on disk', async ({ at, put, get, open }) => {
    put('Flags/a.gif', gif)
    let active = true
    const store = await open({
      assertCurrent () { if (!active) { throw new Error('Expired') } },
      references: async () => { active = !get('Flags/a.gif').equals(gif); return [] },
    })
    await store.backup('Flags')
    put('Flags/a.gif', alternate)
    put('Flags/extra.gif', gif)
    await assert.rejects(restore(store, 'Flags'), (error) => {
      assert.deepEqual(error.details.completed, ['Flags/a.gif'])
      assert.deepEqual(error.details.failed, ['Flags/extra.gif'])
      assert.ok(error.details.recovery)
      if (error.code !== 'ROLLBACK') assert.deepEqual(error.details.reversed, ['Flags/a.gif'])
      return true
    })
    const recovery = fs.readdirSync(at('ATM/Backups')).find((file) => file.startsWith('Restore-recovery-'))
    const files = unzipSync(get(`ATM/Backups/${recovery}`))
    assert.ok(alternate.equals(files['Flags/a.gif']))
    assert.ok(gif.equals(files['Flags/extra.gif']))
    assert.deepEqual(get('Flags/extra.gif'), gif)
  }],
  ['Mid-restore refusal rolls back previously published replacements', async ({ put, get, open }) => {
    put('Flags/a.gif', gif)
    const store = await open({
      references: async () => {
        if (get('Flags/a.gif').equals(gif)) throw new Error('Unavailable')
        return []
      },
    })
    await store.backup('Flags')
    put('Flags/a.gif', alternate)
    put('Flags/extra.gif', gif)
    await assert.rejects(restore(store, 'Flags'), (error) => {
      assert.deepEqual(error.details.completed, ['Flags/a.gif'])
      assert.deepEqual(error.details.failed, ['Flags/extra.gif'])
      assert.ok(error.details.recovery)
      if (error.code !== 'ROLLBACK') assert.deepEqual(error.details.reversed, ['Flags/a.gif'])
      return true
    })
    assert.deepEqual(get('Flags/a.gif'), alternate)
    assert.deepEqual(get('Flags/extra.gif'), gif)
  }],
]

try {
  for (const [title, run] of cases) { await check(title, run) }
  console.log(`${passed} of ${cases.length} checks passed`)
} finally {
  const directories = [scratch]
  for (const directory of directories) {
    for (const name of fs.readdirSync(directory)) {
      const file = path.join(directory, name)
      const stat = fs.lstatSync(file)
      assert.equal(stat.isSymbolicLink(), false, 'Unexpected link in scratch data')
      if (stat.isDirectory()) { directories.push(file) } else { fs.unlinkSync(file) }
    }
  }
  for (const directory of directories.reverse()) { fs.rmdirSync(directory) }
}
