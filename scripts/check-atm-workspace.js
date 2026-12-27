// Exercise the real consent boundary, SQLite reference reads and serialized storage on disposable installations.
const fs = require('fs')
const io = require('node:fs/promises')
const os = require('os')
const path = require('path')
const sqlite3 = require('sqlite3')
const { createThemeHost } = require('../src/main/theme-workspace')
const { openThemeStorage, WATCH_AREAS } = require('../src/main/theme-storage')
const { validateIcon } = require('../src/renderer/utilities/atm/icons-svg')
const { removeTree } = require('./lib/scratch-tree')
const assert = require('./lib/bounded-assert')

const entry = 'app://./index.html'
const save = async (file, first, second) => {
  const db = new sqlite3.Database(file)
  try {
    await new Promise((resolve, reject) => db.exec(`
      CREATE TABLE FCT_Game (GameID, GameName);
      INSERT INTO FCT_Game VALUES (1, 'First'), (2, 'Second');
      CREATE TABLE FCT_Race (GameID, RaceID, RaceName, NPR, SpecialNPRID, FlagPic, HullPic, SpaceStationPic);
      INSERT INTO FCT_Race VALUES (1, 10, 'Visible', 0, 0, 'Flags\\${first}', 'ship.png', 'port.png'), (2, 10, 'Hidden', 1, 0, ' ${second} ', 'ship.png', 'port.png'), (1, 11, 'Special', 0, 3, 'special.png', 'ship.png', 'port.png');
      CREATE TABLE FCT_Species (GameID, RacePic);
      INSERT INTO FCT_Species VALUES (2, 'Images/Portrait.jpg');
      CREATE TABLE FCT_RaceMedals (GameID, RaceID, MedalFileName);
      INSERT INTO FCT_RaceMedals VALUES (2, 10, '1.png');
    `, (error) => error ? reject(error) : resolve()))
  } finally {
    await new Promise((resolve, reject) => db.close((error) => error ? reject(error) : resolve()))
  }
}

const tree = (folder) => fs.readdirSync(folder).sort().map((name) => {
  const file = path.join(folder, name)
  const info = fs.lstatSync(file)
  return [name, info.mtimeMs, info.isDirectory() ? tree(file) : fs.readFileSync(file)]
})

// A tree comparison alone misses an attempted write that was denied or rolled back.
const inspectOnly = async (root, work) => {
  const before = tree(root)
  const attempts = []
  const methods = new Map()
  for (const name of ['open', 'writeFile', 'mkdir', 'rename', 'unlink', 'link', 'rmdir']) {
    const original = io[name]
    methods.set(name, original)
    io[name] = (...args) => {
      if (name !== 'open' || args[1] !== 'r') attempts.push([name, args[0]])
      return original(...args)
    }
  }
  try {
    await work()
    assert.deepEqual(attempts, [], 'inspection attempted a filesystem write')
    assert.deepEqual(tree(root), before, 'inspection changed the installation')
  } finally {
    for (const [name, original] of methods) io[name] = original
  }
}

const run = async () => {
  const root = fs.mkdtempSync(path.join(fs.realpathSync(os.tmpdir()), 'ae-themes-'))
  const first = path.join(root, 'campaign.db')
  const other = path.join(root, 'AuroraDB.db')
  const saves = new Map([[1, first], [2, other]])
  const windows = {
    has: (id) => saves.has(id),
    databaseOf: (id) => saves.get(id),
    parent: (id) => id,
    list: () => [...saves.values()].map((database) => ({ database })),
  }
  let notify
  const event = (id) => {
    const senderFrame = { url: `${entry}#/settings` }
    return { senderFrame, sender: { id, mainFrame: senderFrame, isDestroyed: () => false, send: (...args) => notify?.(...args) } }
  }
  const a = event(1)
  const b = event(2)
  let consent = () => false
  const host = createThemeHost({ windows, entry, confirm: (...args) => consent(...args), openStorage: openThemeStorage, areas: WATCH_AREAS, validateIcon })
  const open = (target) => host.invoke(target, 'open')
  let passed = 0

  try {
    await save(first, 'alpha.png', 'BETA.png')
    await save(other, 'beta.png', 'gamma.png')
    const originals = [first, other].map((file) => fs.readFileSync(file))
    const before = fs.readdirSync(root)
    await assert.rejects(open(event(3)))
    await assert.rejects(open({ ...a, senderFrame: { ...a.senderFrame } }))
    const external = event(1)
    external.senderFrame.url = 'https://example.org/#/settings'
    await assert.rejects(open(external))
    assert.equal(await open(a), null)
    assert.deepEqual(fs.readdirSync(root), before)
    passed++

    consent = (id, folder) => {
      assert.equal(folder, root)
      host.revoke(id)
      saves.set(1, other)
      saves.set(1, first)
      return true
    }
    await assert.rejects(open(a))
    assert.deepEqual(fs.readdirSync(root), before)
    passed++

    consent = (_id, folder, write) => {
      assert.equal(folder, root)
      return !write
    }
    const config = ['Config', 'AuroraConfig.xml']
    const filename = path.join(root, config[1])
    const xml = Buffer.from('<AuroraConfig/>')
    const next = Buffer.from('<AuroraConfig>new</AuroraConfig>')
    let grant
    const call = (op, ...args) => host.invoke(a, op, grant.token, ...args)
    const blocked = async () => {
      await assert.rejects(call('write', ...config, xml, { previous: null }), { code: 'READ_ONLY' })
      for (const op of ['remove', 'restore', 'backup', 'log', 'restoreOriginals', 'recoverArchive']) {
        await assert.rejects(call(op, 'Flags'), { code: 'READ_ONLY' })
      }
    }
    await inspectOnly(root, async () => {
      grant = await open(a)
      await assert.rejects(open(b))
      await assert.rejects(host.invoke(b, 'list', grant.token, 'Flags'))
      await assert.rejects(call('constructor'))
      assert.equal((await call('audit')).archive.status, 'absent')
      await blocked()
      assert.equal(await call('authorize'), false)
      await blocked()
      await call('close')
    })
    passed++

    const archive = path.join(root, 'ATM', 'Backups', 'Originals.zip')
    fs.mkdirSync(path.dirname(archive), { recursive: true })
    fs.writeFileSync(archive, 'invalid')
    fs.writeFileSync(filename, xml)
    await inspectOnly(root, async () => {
      grant = await open(a)
      for (const area of Object.keys(WATCH_AREAS)) await call('list', area)
      assert.deepEqual(await call('read', ...config), xml)
      assert.equal((await call('audit')).archive.status, 'corrupt')
      await blocked()
    })
    passed++

    await new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error('Missing external change event')), 3000)
      notify = (channel, token, area, name) => {
        if (channel !== 'theme-folder:changed' || token !== grant.token || area !== 'Config' || name !== config[1]) return
        clearTimeout(timer)
        notify = null
        resolve()
      }
      fs.writeFileSync(filename, next)
    })
    assert.deepEqual(await call('read', ...config), next)
    await call('close')
    fs.unlinkSync(filename)
    fs.unlinkSync(archive)
    grant = await open(a)
    passed++

    assert.deepEqual((await call('references', 'Flags')).sort(), ['BETA.png', 'alpha.png', 'gamma.png', 'special.png'])
    for (const [area, name] of [['Races', 'Portrait.jpg'], ['Medals', '1.png'], ['StationIcons', 'port.png'], ['ShipIcons', 'ship.png']]) {
      assert.deepEqual(await call('references', area), [name])
    }
    await assert.rejects(call('references', 'Config'))
    passed++

    const usage = await call('usage', 'Flags')
    assert.deepEqual(usage.scanned, ['campaign.db', 'AuroraDB.db'])
    assert.deepEqual(usage.files.find(({ name }) => name === 'BETA.png').users, [{ save: 'campaign.db', game: 'Second', race: '' }, { save: 'AuroraDB.db', game: 'First', race: 'Visible' }])
    assert.deepEqual(usage.files.find(({ name }) => name === 'special.png').users.map(({ race }) => race), ['', ''])
    assert.equal((await call('usage', 'Medals')).files[0].users[0].race, '')
    saves.set(3, path.join(root, 'missing.db'))
    const report = await call('audit')
    assert.deepEqual(report.folders.find(({ area }) => area === 'Flags').usage.unavailable, ['missing.db'])
    await assert.rejects(call('references', 'Flags'), { code: 'SAVE_UNAVAILABLE' })
    saves.delete(3)
    assert.deepEqual((await call('usage', 'Flags')).unavailable, [])
    passed++

    consent = (id, folder, write) => {
      assert.equal(folder, root)
      assert.equal(write, true)
      host.revoke(id)
      return true
    }
    await assert.rejects(call('authorize'), { code: 'REVOKED' })
    await assert.rejects(call('write', ...config, xml, { previous: null }), { code: 'REVOKED' })
    consent = () => true
    await inspectOnly(root, async () => {
      grant = await open(a)
      await blocked()
      assert.equal(await call('authorize'), true)
    })
    passed++

    const both = await Promise.allSettled([call('write', ...config, xml, { previous: null }), call('write', ...config, next, { previous: null })])
    assert.deepEqual(both.map((one) => one.status), ['fulfilled', 'rejected'])
    assert.deepEqual(fs.readFileSync(filename), xml)
    assert.deepEqual(await call('read', ...config), xml)
    passed++

    const pending = call('write', ...config, next, { previous: xml })
    const closing = host.revoke(1)
    await assert.rejects(pending)
    await closing
    assert.deepEqual(fs.readFileSync(filename), xml)
    const replacement = await open(b)
    await assert.rejects(call('read', ...config))
    await assert.rejects(host.invoke(b, 'write', replacement.token, ...config, next, { previous: xml }), { code: 'READ_ONLY' })
    await host.invoke(b, 'close', replacement.token)
    assert.deepEqual([first, other].map((file) => fs.readFileSync(file)), originals)
    passed++
  } finally {
    await host.revoke(1)
    await host.revoke(2)
    removeTree(root)
    console.log(`${passed} of 10 workspace checks passed`)
  }
}

run().catch((error) => {
  console.error(error)
  process.exitCode = 1
})
