// Hand-worked image names, DIB bytes and folder inventories. All operations stay in memory, away from installs and saves.
const { bitmap } = require('../src/renderer/utilities/atm/images-codec')
const { importNames, playerDefault, repairImages, restoreImages, shuffleImages } = require('../src/renderer/utilities/atm/images')
const assert = require('./lib/bounded-assert')

const checks = []
const check = (name, run) => checks.push({ name, run })
const image = (value) => new Uint8Array([value])

function folder (inventory, used = []) {
  const files = new Map(Object.entries(inventory).map(([name, value]) => [name, image(value)]))
  const logs = []
  return {
    logs,
    contents: () => Object.fromEntries([...files].map(([key, bytes]) => [key, bytes[0]])),
    list: () => [...files.keys()],
    read: (_area, name) => files.get(name) || null,
    references: () => used,
    placeholders: () => [],
    log: (message) => logs.push(message),
    write (_area, name, bytes, { previous }) {
      assert.deepEqual(files.get(name) || null, previous)
      files.set(name, bytes)
    },
    remove (_area, name, { previous }) {
      assert.deepEqual(files.get(name), previous)
      assert.ok(!used.includes(name))
      files.delete(name)
    },
  }
}

function allocate (area, names, open, sources) {
  const plan = importNames(area, names, open, sources)
  return sources.map((source) => {
    const name = plan.target(source)
    plan.commit(name)
    return name
  })
}

check('A 1 by 2 portrait has two padded BGR lines, bottom first', () => {
  const bytes = bitmap(1, 2, [1, 2, 3, 255, 4, 5, 6, 255])
  const view = new DataView(bytes.buffer)
  assert.deepEqual([bytes[0], bytes[1], view.getUint32(2, true), view.getUint32(10, true), view.getUint32(18, true), view.getUint32(22, true), view.getUint16(28, true)], [66, 77, 62, 54, 1, 2, 24])
  assert.deepEqual([...bytes.slice(54)], [6, 5, 4, 0, 3, 2, 1, 0])
})

check('Fill saved slots before the first free stock number, ignoring extension and case collisions', () => {
  assert.deepEqual(allocate('Flags', ['flag0000.jpg', 'Flag0001.JPG', 'flag0004.jpg', 'flag0003.bmp'], ['flag0004.jpg'], ['a.png', 'b.gif', 'c.bmp']), ['flag0004.jpg', 'flag0002.jpg', 'flag0005.jpg'])
  assert.deepEqual(allocate('Races', ['race300.bmp'], [], ['A.jpg']), ['race001.bmp'])
  assert.deepEqual(allocate('ShipIcons', [], [], ['A.jpg']), ['ship001.png'])
  assert.deepEqual(allocate('StationIcons', [], [], ['A.jpg']), ['spacestation001.png'])
})

check('The majority prefix and existing longer padding take precedence', () => {
  assert.deepEqual(allocate('StationIcons', ['Ship00001.png', 'ship00003.png', 'starbase001.png'], [], ['x.png']), ['ship00002.png'])
})

check('Numeric medal imports reserve their names across the whole batch; duplicates take a free number', () => {
  assert.deepEqual(allocate('Medals', ['8.png', '10.png'], ['10.png', '8.png'], ['a.jpg', 'b.bmp', '1.jpg', '8.png', '8.gif']), ['10.png', '2.png', '1.png', '8.png', '3.png'])
})

check('Startup keeps mixed-case player and spoiler names, copies a spare without retiring it, then the watcher pass is idle', async () => {
  const workspace = folder({ 'Race327.bmp': 1, 'Race087.bmp': 2, 'Race156.bmp': 3, 'Race028.bmp': 4, 'Race500.bmp': 5, 'Race555.bmp': 6 }, ['race555.bmp'])
  assert.equal(await repairImages(workspace, 'Races'), 1)
  assert.deepEqual(workspace.contents(), { 'Race327.bmp': 1, 'Race087.bmp': 2, 'Race156.bmp': 3, 'Race028.bmp': 4, 'race356.bmp': 5, 'Race500.bmp': 5, 'Race555.bmp': 6 })
  assert.equal(await repairImages(workspace, 'Races'), 0)
  assert.equal(workspace.logs.length, 1)
})

check('Batch delete excludes the other selected image, a placeholder, and an in-use image from spares', async () => {
  const workspace = folder({ 'used.png': 1, 'idle.png': 2, 'reserved.png': 3, 'selected.png': 4, 'z.png': 5 }, ['USED.PNG', 'reserved.png'])
  workspace.placeholders = () => ['z.png']
  await repairImages(workspace, 'ShipIcons', null, ['used.png', 'selected.png'])
  assert.deepEqual(workspace.contents(), { 'used.png': 2, 'reserved.png': 3, 'z.png': 5 })
})

check('A write failure while replacing a required file never removes the original or spare', async () => {
  const inventory = { 'flag0000.jpg': 1, 'flag0001.jpg': 2 }
  const workspace = folder(inventory)
  workspace.write = () => { throw new Error('disk full') }
  await assert.rejects(repairImages(workspace, 'Flags', null, ['flag0000.jpg']), /disk full/)
  assert.deepEqual(workspace.contents(), inventory)
})

check('Player swap preserves both names, and a failed second write rolls the first one back', async () => {
  const inventory = { 'Flag0000.jpg': 1, 'Flag0001.jpg': 2 }
  const workspace = folder(inventory)
  const write = workspace.write
  workspace.write = (area, name, ...args) => {
    if (name === 'Flag0000.jpg') throw new Error('file locked')
    write(area, name, ...args)
  }
  await assert.rejects(playerDefault(workspace, 'Flags', 'Flag0001.jpg'), /file locked/)
  assert.deepEqual(workspace.contents(), inventory)
  workspace.write = write
  await playerDefault(workspace, 'Flags', 'Flag0001.jpg')
  assert.deepEqual(workspace.contents(), { 'Flag0000.jpg': 2, 'Flag0001.jpg': 1 })
})

check('A single nonstandard movable flag is a true no-op, even with other protected images present', async () => {
  const inventory = { 'flag0000.jpg': 1, 'transparent.png': 2, 'empty.jpg': 3 }
  const workspace = folder(inventory)
  workspace.placeholders = () => ['empty.jpg']
  workspace.write = workspace.remove = () => assert.fail('A shuffle without a partner must not touch the folder')
  assert.equal(await shuffleImages(workspace, 'Flags'), 0)
  assert.deepEqual(workspace.contents(), inventory)
})

check('A late shuffle failure restores every image, including the first 32', async () => {
  const inventory = Object.fromEntries(Array.from({ length: 36 }, (_, i) => [`ship${i}.png`, i]))
  const workspace = folder(inventory)
  const write = workspace.write
  let count = 0
  workspace.write = (...args) => {
    if (++count === 35) throw new Error('device full')
    write(...args)
  }
  await assert.rejects(shuffleImages(workspace, 'ShipIcons'), /device full/)
  assert.deepEqual(workspace.contents(), inventory)
})

check('Shuffle displaces every eligible image, leaving only default and placeholders fixed', async () => {
  const inventory = Object.fromEntries(Array.from({ length: 35 }, (_, i) => [`flag${String(i).padStart(4, '0')}.jpg`, i]))
  const workspace = folder(inventory, ['flag0010.jpg'])
  workspace.placeholders = () => ['flag0001.jpg']
  await shuffleImages(workspace, 'Flags')
  const after = workspace.contents()
  assert.deepEqual(Object.keys(after), Object.keys(inventory))
  assert.deepEqual(Object.values(after).sort(), Object.values(inventory).sort())
  assert.deepEqual(Object.keys(after).filter((name) => after[name] === inventory[name]), ['flag0000.jpg', 'flag0001.jpg'])
})

check('An unreadable saved reference list blocks every destructive action, including whole-archive restore', async () => {
  const inventory = { 'flag0000.jpg': 1, 'flag0001.jpg': 2 }
  const workspace = folder(inventory)
  workspace.references = () => { throw new Error('unreadable') }
  workspace.restore = workspace.restoreOriginals = () => assert.fail('restore before checking references')
  await assert.rejects(repairImages(workspace, 'Flags', null, ['flag0001.jpg']), /unreadable/)
  await assert.rejects(shuffleImages(workspace, 'Flags'), /unreadable/)
  await assert.rejects(playerDefault(workspace, 'Flags', 'flag0001.jpg'), /unreadable/)
  await assert.rejects(restoreImages(workspace, 'Flags'), /unreadable/)
  await assert.rejects(restoreImages(workspace, null), /unreadable/)
  assert.deepEqual(workspace.contents(), inventory)
})

async function main () {
  let passed = 0
  for (const { name, run } of checks) {
    try {
      await run()
      passed++
    } catch (error) {
      console.error(name, error)
      process.exitCode = 1
    }
  }
  console.log(`${passed} of ${checks.length} checks passed`)
}

main()
