// Exercise the real consent boundary, SQLite reference reads and serialized storage on disposable installations.
const fs = require('fs')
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
      CREATE TABLE FCT_Race (GameID, FlagPic, HullPic, SpaceStationPic);
      INSERT INTO FCT_Race VALUES (1, 'Flags\\${first}', 'ship.png', 'port.png'), (2, ' ${second} ', 'ship.png', 'port.png');
      CREATE TABLE FCT_Species (RacePic);
      INSERT INTO FCT_Species VALUES ('Images/Portrait.jpg');
      CREATE TABLE FCT_RaceMedals (MedalFileName);
      INSERT INTO FCT_RaceMedals VALUES ('1.png');
    `, (error) => error ? reject(error) : resolve()))
  } finally {
    await new Promise((resolve, reject) => db.close((error) => error ? reject(error) : resolve()))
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
  const event = (id) => {
    const senderFrame = { url: `${entry}#/settings` }
    return { senderFrame, sender: { id, mainFrame: senderFrame, isDestroyed: () => false, send: (...args) => messages.push(args) } }
  }
  const messages = []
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

    consent = () => true
    const grant = await open(a)
    const call = (op, ...args) => host.invoke(a, op, grant.token, ...args)
    await assert.rejects(open(b))
    await assert.rejects(host.invoke(b, 'list', grant.token, 'Flags'))
    await assert.rejects(call('constructor'))
    assert.equal(fs.existsSync(path.join(root, 'ATM/Backups/Originals.zip')), true)
    passed++

    assert.deepEqual((await call('references', 'Flags')).sort(), ['BETA.png', 'alpha.png', 'gamma.png'])
    for (const [area, name] of [['Races', 'Portrait.jpg'], ['Medals', '1.png'], ['StationIcons', 'port.png'], ['ShipIcons', 'ship.png']]) {
      assert.deepEqual(await call('references', area), [name])
    }
    await assert.rejects(call('references', 'Config'))
    passed++

    const config = ['Config', 'AuroraConfig.xml']
    const filename = path.join(root, config[1])
    const xml = Buffer.from('<AuroraConfig/>')
    const next = Buffer.from('<AuroraConfig>new</AuroraConfig>')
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
    await host.invoke(b, 'close', replacement.token)
    assert.deepEqual([first, other].map((file) => fs.readFileSync(file)), originals)
    passed++
  } finally {
    await host.revoke(1)
    await host.revoke(2)
    removeTree(root)
    console.log(`${passed} of 6 workspace checks passed`)
  }
}

run().catch((error) => {
  console.error(error)
  process.exitCode = 1
})
