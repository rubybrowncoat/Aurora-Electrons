// ATM README: first-run originals, editable folder backups, once-only icon backups, placeholder detection and preservation of referenced names. Real files in isolated scratch directories only.
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { unzipSync, zipSync } from 'fflate'
import { openThemeStorage } from '../src/main/theme-storage'
import assert from './lib/bounded-assert'

const gif = Buffer.from('R0lGODlhAQABAIAAAAAAAP///ywAAAAAAQABAAACAUwAOw==', 'base64')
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

const cases = [
  ['First open captures live images without rotating an existing folder backup', async ({ put, get, open }) => {
    put('Flags/a.gif', gif)
    put('ATM/Backups/Flags/a.gif', alternate)
    put('Races/b.gif', alternate)
    put('Medals/medals.csv', '7')
    const store = await open()
    const zip = get(original)
    const entries = unzipSync(zip)
    assert.deepEqual(Object.keys(entries).sort(), ['Flags/', 'Flags/a.gif', 'Medals/', 'Races/', 'Races/b.gif', 'ShipIcons/', 'StationIcons/'])
    assert.ok(gif.equals(entries['Flags/a.gif']))
    assert.deepEqual(get('ATM/Backups/Races/b.gif'), alternate)
    assert.deepEqual(get('ATM/Backups/Flags/a.gif'), alternate)
    await store.restore('Flags')
    assert.deepEqual(get('Flags/a.gif'), alternate)
    await store.write('Races', 'b.gif', gif, { previous: alternate })
    await store.backup('Races')
    assert.deepEqual(get('ATM/Backups/Races/b.gif'), gif)
    await (await open()).restoreOriginals()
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
    put('Medals/b.gif', gif)
    put('Medals/note.txt', 'live')
    put('ATM/Backups/Medals/note.txt', 'backup')
    fs.unlinkSync(at('Medals/a.gif'))
    await store.backup('Medals')
    assert.equal(fs.existsSync(at('ATM/Backups/Medals/a.gif')), false)
    put('Medals/used.gif', gif)
    put('Medals/extra.gif', gif)
    put('Medals/b.gif', alternate)
    await store.restore('Medals')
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
    const junction = at('ATM/Presets')
    fs.symlinkSync(at('outside'), junction, 'junction')
    try {
      await assert.rejects(store.write('Presets', 'a.xml', xml))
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
    assert.deepEqual(get('ATM/Backups/Icons/a.svg'), svg)
    assert.equal(fs.existsSync(at('ATM/IconBackups/a.svg')), false)
    assert.equal(get('ATM/Backups/Icons/b.svg').toString(), '<svg/>')
    await assert.rejects(store.remove('IconBackups', 'a.svg'))
    await assert.rejects(store.write('IconBackups', 'a.svg', svg, { createOnly: true }))
    await assert.rejects(store.write('Icons', 'a.svg', svg))
    await assert.rejects(store.write('Icons', 'a.svg', xml, { previous: svg }))
    assert.deepEqual(get('Icons/a.svg'), svg)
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
    await assert.rejects(open())
    assert.equal(fs.existsSync(at(original)), false)
    for (const area of ['Races', 'Medals', 'StationIcons', 'ShipIcons']) { fs.mkdirSync(at(`ATM/Backups/Originals/${area}`)) }
    await assert.rejects(open())
    assert.equal(fs.existsSync(at(original)), false)
    put('ATM/Backups/Originals/Races/b.gif', gif)
    await (await open()).restoreOriginals()
    assert.deepEqual(get('Flags/a.gif'), gif)
    assert.deepEqual(get('ATM/Backups/Originals/Flags/a.gif'), gif)
    assert.deepEqual(get('Races/b.gif'), gif)
  }],
  ['Upstream ZIP accepts compressed images and never restores the medals CSV', async ({ put, get, open }) => {
    put(original, zipSync({ 'Flags/': new Uint8Array(), 'Flags/a.gif': gif, 'Medals/medals.csv': Buffer.from('old') }))
    put('Medals/medals.csv', 'current')
    put('Flags/spare.gif', alternate)
    put('ShipIcons/keep.gif', gif)
    await (await open()).restoreOriginals()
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
      await assert.rejects(open())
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
      references: async () => { active = false; return [] },
    })
    put('Flags/a.gif', alternate)
    put('Flags/extra.gif', gif)
    await assert.rejects(store.restore('Flags'))
    const recovery = fs.readdirSync(at('ATM/Backups')).find((file) => file.startsWith('Restore-recovery-'))
    const files = unzipSync(get(`ATM/Backups/${recovery}`))
    assert.ok(alternate.equals(files['Flags/a.gif']))
    assert.ok(gif.equals(files['Flags/extra.gif']))
    assert.deepEqual(get('Flags/extra.gif'), gif)
  }],
  ['Mid-restore refusal rolls back previously published replacements', async ({ put, get, open }) => {
    put('Flags/a.gif', gif)
    const store = await open({ references: async () => { throw new Error('Unavailable') } })
    put('Flags/a.gif', alternate)
    put('Flags/extra.gif', gif)
    await assert.rejects(store.restore('Flags'))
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
