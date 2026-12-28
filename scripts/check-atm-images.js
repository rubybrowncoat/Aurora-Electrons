// Hand-worked image names, DIB bytes and folder inventories. All operations stay in memory, away from installs and saves.
const { bitmap } = require('../src/renderer/utilities/atm/images-codec')
const { automaticRepairs, digest, executeImages, importImages, importNames, inspectImages, planImages, planImports, playerDefault, restoreImages, scanImages, selectionRange, setAutomaticRepairs, shuffleImages } = require('../src/renderer/utilities/atm/images')
const assert = require('./lib/bounded-assert')

const checks = []
const check = (name, run) => checks.push({ name, run })
const signatures = { png: [137, 80, 78, 71, 13, 10, 26, 10], jpg: [255, 216, 255], bmp: [66, 77], gif: [71, 73, 70, 56, 57, 97] }
const image = (value, type = 'png') => Uint8Array.of(...signatures[type], value)

function folder (inventory, used = []) {
  const files = new Map(Object.entries(inventory).map(([name, value]) => [name, image(value, name.split('.').pop().toLowerCase())]))
  const logs = []
  return {
    logs,
    writable: true,
    files,
    contents: () => Object.fromEntries([...files].map(([key, bytes]) => [key, bytes.at(-1)])),
    list: () => [...files.keys()],
    read: (_area, name) => files.get(name) || null,
    usage: () => ({ files: used.map((name) => ({ name, users: [{ save: 'a.db', game: 'A', race: 'Player' }] })), scanned: ['a.db'], unavailable: [] }),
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

async function review (workspace, area, names = []) {
  const scan = await scanImages(workspace, area)
  const files = []
  for (const name of names) files.push({ name, hash: await digest(workspace.files.get(name)) })
  return planImages(workspace, scan, files)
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

check('Manual repair keeps mixed-case player and protected names, copies a spare without retiring it, then the watcher pass is idle', async () => {
  const workspace = folder({ 'Race327.bmp': 1, 'Race087.bmp': 2, 'Race156.bmp': 3, 'Race028.bmp': 4, 'Race500.bmp': 5, 'Race555.bmp': 6 }, ['race555.bmp'])
  const steps = await review(workspace, 'Races')
  assert.equal((await executeImages(workspace, 'Races', steps)).add, 1)
  assert.deepEqual(workspace.contents(), { 'Race327.bmp': 1, 'Race087.bmp': 2, 'Race156.bmp': 3, 'Race028.bmp': 4, 'race356.bmp': 5, 'Race500.bmp': 5, 'Race555.bmp': 6 })
  assert.deepEqual(await review(workspace, 'Races'), [])
  assert.equal(workspace.logs.length, 1)
})

check('Batch delete excludes the other selected image, a placeholder, and an in-use image from spares', async () => {
  const workspace = folder({ 'used.png': 1, 'idle.png': 2, 'reserved.png': 3, 'selected.png': 4, 'z.png': 5 }, ['USED.PNG', 'reserved.png'])
  workspace.placeholders = () => ['z.png']
  const steps = await review(workspace, 'ShipIcons', ['used.png', 'selected.png'])
  const result = await executeImages(workspace, 'ShipIcons', steps)
  assert.deepEqual([result.add, result.replace, result.remove], [0, 1, 1])
  assert.deepEqual(workspace.contents(), { 'used.png': 2, 'idle.png': 2, 'reserved.png': 3, 'z.png': 5 })
})

check('Audit and watcher repairs skip mislabeled spares and fall back to generation when none match', async () => {
  const workspace = folder({ 'a.jpg': 1, 'z.jpg': 2 })
  workspace.files.set('z.jpg', image(2, 'gif'))
  const rows = [
    { name: 'a.jpg', format: '.jpg', hash: await digest(workspace.files.get('a.jpg')) },
    { name: 'z.jpg', format: '.gif', hash: await digest(workspace.files.get('z.jpg')) },
  ]
  const audit = { ...workspace, read: () => assert.fail('Unexpected picture read during audit planning') }
  const plan = await planImages(audit, await scanImages(audit, 'Flags', workspace.usage(), rows))
  assert.deepEqual(plan[0].spare, { name: 'a.jpg', hash: rows[0].hash })
  assert.deepEqual(await review(workspace, 'Flags'), plan)
  workspace.files.delete('a.jpg')
  assert.equal((await review(workspace, 'Flags'))[0].spare, null)
})

check('A shuffle matches actual containers to saved names and rolls back the exact mislabeled original', async () => {
  const workspace = folder({ 'a.png': 1, 'b.jpg': 2 }, ['a.png', 'b.jpg'])
  const jpeg = image(1, 'jpg')
  const png = image(2)
  workspace.files.set('a.png', jpeg)
  workspace.files.set('b.jpg', png)
  const write = workspace.write
  let writes = 0
  workspace.write = (area, name, bytes, options) => {
    if (++writes === 2) throw new Error('device full')
    if (writes === 3) assert.equal(options.origin.kind, 'rollback')
    write(area, name, bytes, options)
  }
  await assert.rejects(shuffleImages(workspace, 'ShipIcons'), /device full/)
  assert.equal(writes, 3)
  assert.deepEqual([...workspace.files.values()], [jpeg, png])
  workspace.write = write
  await shuffleImages(workspace, 'ShipIcons')
  assert.deepEqual([...workspace.files.values()], [png, jpeg])
})

check('A same-extension swap cannot publish unrecognised bytes to the player slot', async () => {
  const workspace = folder({ 'flag0000.jpg': 1, 'flag0001.jpg': 2 })
  workspace.files.set('flag0001.jpg', Uint8Array.of(71, 73))
  await assert.rejects(playerDefault(workspace, 'Flags', 'flag0001.jpg'))
  assert.deepEqual([...workspace.files.values()], [image(1, 'jpg'), Uint8Array.of(71, 73)])
})

check('A matching spare cannot be counted as a replacement of identical bytes', async () => {
  const workspace = folder({ 'current.png': 3, 'a.png': 2, 'z.png': 3 }, ['current.png'])
  const steps = await review(workspace, 'ShipIcons', ['current.png'])
  assert.equal(steps[0].spare.name, 'a.png')
  const result = await executeImages(workspace, 'ShipIcons', steps)
  assert.equal(result.replace, 1)
  assert.deepEqual(workspace.contents(), { 'current.png': 2, 'a.png': 2, 'z.png': 3 })
  workspace.files.delete('z.png')
  const again = await review(workspace, 'ShipIcons', ['current.png'])
  assert.equal(again[0].spare, null)
})

check('A write failure while replacing a required file never removes the original or spare', async () => {
  const inventory = { 'flag0000.jpg': 1, 'flag0001.jpg': 2 }
  const workspace = folder(inventory)
  workspace.write = () => { throw new Error('disk full') }
  const steps = await review(workspace, 'Flags', ['flag0000.jpg'])
  const result = await executeImages(workspace, 'Flags', steps)
  assert.deepEqual([result.replace, result.failed.length], [0, 1])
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
  workspace.usage = () => { throw new Error('unreadable') }
  workspace.restore = workspace.restoreOriginals = () => assert.fail('restore before checking references')
  await assert.rejects(review(workspace, 'Flags', ['flag0001.jpg']), /unreadable/)
  await assert.rejects(shuffleImages(workspace, 'Flags'), /unreadable/)
  await assert.rejects(playerDefault(workspace, 'Flags', 'flag0001.jpg'), /unreadable/)
  await assert.rejects(restoreImages(workspace, 'Flags'), /unreadable/)
  await assert.rejects(restoreImages(workspace, null), /unreadable/)
  assert.deepEqual(workspace.contents(), inventory)
})

check('One missing flag shared by two games has both users, a single proposed copy and no side effects on inspection or cancellation', async () => {
  const workspace = folder({ 'flag0000.jpg': 0, 'extra.jpg': 8 })
  const a = { save: 'A.db', game: 'First', race: 'Earth' }
  const b = { save: 'B.db', game: 'Second', race: '' }
  workspace.usage = () => ({ files: [{ name: 'East.jpg', users: [a] }, { name: 'east.JPG', users: [b] }], scanned: ['A.db', 'B.db'], unavailable: [] })
  workspace.writable = false
  const steps = await review(workspace, 'Flags')
  assert.deepEqual(steps.map(({ name, spare, users }) => [name, spare.name, users]), [['east.jpg', 'extra.jpg', [a, b]]])
  assert.deepEqual(workspace.contents(), { 'flag0000.jpg': 0, 'extra.jpg': 8 })
  assert.deepEqual(workspace.logs, [])
  await assert.rejects(executeImages(workspace, 'Flags', steps))
  workspace.writable = true
  workspace.files.set('east.jpg', image(11, 'jpg'))
  const result = await executeImages(workspace, 'Flags', steps)
  assert.deepEqual([result.add, result.skipped], [0, 1])
  assert.equal(workspace.contents()['east.jpg'], 11)
})

check('Preferences are per canonical folder; disabled and revoked work cannot publish a queued repair', async () => {
  let store = {}
  const config = { get: (name) => store[name], update: (fn) => { store = fn(store) } }
  const a = 'C:/A/Aurora'
  const b = 'C:/B/Aurora'
  const workspace = folder({ 'extra.jpg': 9 })
  const steps = await review(workspace, 'Flags')
  const enabled = () => automaticRepairs(config, a)
  assert.equal(enabled(), false)
  setAutomaticRepairs(config, a, true)
  assert.equal(enabled(), true)
  assert.equal(automaticRepairs(config, b), false)
  const usage = workspace.usage
  workspace.usage = () => {
    setAutomaticRepairs(config, a, false)
    return usage()
  }
  await executeImages(workspace, 'Flags', steps, null, enabled)
  assert.deepEqual(workspace.contents(), { 'extra.jpg': 9 })
  workspace.usage = usage
  setAutomaticRepairs(config, a, true)
  workspace.writable = false
  await assert.rejects(executeImages(workspace, 'Flags', steps, null, enabled))
  workspace.writable = true
  await executeImages(workspace, 'Flags', steps, null, enabled)
  assert.deepEqual(workspace.contents(), { 'flag0000.jpg': 9, 'extra.jpg': 9 })
})

check('A spare changed after review or in use in another game cannot be copied', async () => {
  const used = []
  const workspace = folder({ 'extra.jpg': 8 }, used)
  const steps = await review(workspace, 'Flags')
  workspace.files.set('extra.jpg', image(7, 'jpg'))
  await assert.rejects(executeImages(workspace, 'Flags', steps))
  workspace.files.set('extra.jpg', image(8, 'jpg'))
  used.push('extra.jpg')
  await assert.rejects(executeImages(workspace, 'Flags', steps))
  assert.deepEqual(workspace.contents(), { 'extra.jpg': 8 })
})

check('Partial writes count only published pictures and preserve both borrowed sources', async () => {
  const workspace = folder({ 'a.png': 1, 'b.png': 2 }, ['c.png', 'd.png'])
  const steps = await review(workspace, 'ShipIcons')
  const write = workspace.write
  workspace.write = (area, name, bytes, options) => {
    if (name === 'd.png') throw new Error('disk full')
    write(area, name, bytes, options)
  }
  const result = await executeImages(workspace, 'ShipIcons', steps)
  assert.deepEqual([result.add, result.failed.length], [1, 1])
  assert.deepEqual(workspace.contents(), { 'a.png': 1, 'b.png': 2, 'c.png': 2 })
})

check('Five files survive a filter, a range adds three more, a toggle removes one, no underlying list is altered', () => {
  const names = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h']
  const first = selectionRange([], names, 'e', 'a', true, false)
  const all = selectionRange(first, ['f', 'g', 'h'], 'h', 'f', true, false)
  assert.deepEqual(all, ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'])
  assert.deepEqual(selectionRange(all, names, 'b', 'f', false, false), ['a', 'c', 'd', 'e', 'f', 'g', 'h'])
  assert.deepEqual(names, ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'])
})

check('Inspection counts only live duplicates, distinguishes additions and modifications and never calls incomplete coverage unused', () => {
  const usage = { files: [{ name: 'a.png', users: [] }, { name: 'lost.png', users: [] }], scanned: ['a.db'], unavailable: ['b.db'] }
  const folder = {
    area: 'ShipIcons',
    usage,
    files: [
      { name: 'a.png', hash: '11', originalHash: '12', origin: { kind: 'repair', originalName: 'b.png' } },
      { name: 'b.png', hash: '11' },
      { name: 'c.png', hash: '13', originalHash: '13', placeholder: true },
      { name: 'backup.png', hash: null, originalHash: '13' },
      { name: 'unreadable.png', hash: null, unavailable: true },
    ],
  }
  const rows = inspectImages(folder, { status: 'valid', complete: true })
  const matches = (key) => rows.filter((file) => file[key]).map((file) => file.name)
  assert.deepEqual(matches('used'), ['a.png', 'lost.png'])
  assert.deepEqual(matches('duplicate'), ['a.png', 'b.png'])
  assert.deepEqual(matches('modified'), ['a.png'])
  assert.deepEqual(matches('added'), ['b.png'])
  assert.deepEqual(matches('missing'), ['lost.png'])
  assert.deepEqual(matches('repaired'), ['a.png', 'c.png'])
  assert.deepEqual(matches('placeholder'), ['c.png'])
  assert.deepEqual(matches('unreferenced'), [])
  usage.unavailable = []
  const unknown = inspectImages(folder, { status: 'absent' })
  assert.deepEqual(unknown.filter((file) => file.unreferenced).map((file) => file.name), ['b.png', 'c.png'])
  assert.equal(unknown.every((file) => file.unknown && !file.added && !file.modified), true)
})

check('The import review names the referenced placeholder and distinguishes new files, ignoring nested pictures', async () => {
  const workspace = folder({ 'ship002.png': 2 }, ['ship002.png'])
  const original = await digest(image(2))
  const rows = [{ name: 'ship002.png', hash: original, placeholder: true }]
  const scan = await scanImages(workspace, 'ShipIcons', workspace.usage(), rows)
  const files = ['first.png', 'nested/second.png', 'third.jpg'].map((name) => ({ name, webkitRelativePath: `pictures/${name}` }))
  const steps = planImports(scan, files)
  assert.deepEqual(steps.map(({ name, file, hash, referenced }) => [name, file.name, hash, referenced]), [['ship002.png', 'first.png', original, true], ['ship001.png', 'third.jpg', null, false]])
  assert.deepEqual(workspace.contents(), { 'ship002.png': 2 })
  workspace.files.set('ship002.png', image(4))
  await assert.rejects(importImages(workspace, 'ShipIcons', steps, { author: 'A', licence: 'B' }))
  assert.deepEqual(workspace.contents(), { 'ship002.png': 4 })
})

check('A stale, missing or newly referenced second file aborts the basket before the first deletion', async () => {
  const used = []
  const workspace = folder({ 'a.png': 1, 'b.png': 2 }, used)
  const steps = await review(workspace, 'ShipIcons', ['a.png', 'b.png'])
  workspace.files.set('b.png', image(3))
  await assert.rejects(executeImages(workspace, 'ShipIcons', steps))
  workspace.files.delete('b.png')
  await assert.rejects(executeImages(workspace, 'ShipIcons', steps))
  workspace.files.set('b.png', image(2))
  used.push('B.png')
  await assert.rejects(executeImages(workspace, 'ShipIcons', steps))
  assert.deepEqual(workspace.contents(), { 'a.png': 1, 'b.png': 2 })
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
