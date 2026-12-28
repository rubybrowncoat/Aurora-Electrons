// Aurora splits on literal commas; each known ID after the filename adds a condition. Fixture ladders, CSV and filenames below are hand worked.
const { Database } = require('bun:sqlite')
const { medalGroups, medalDefaults, medalNames, medalCSV, medalReview, readMedals, gameMedals, medalPlayersSQL, playerMedalsSQL } = require('../src/renderer/utilities/atm/medals')
const { ribbonSlots, ribbonHistory, writeRibbons, ribbonSwap } = require('../src/renderer/utilities/atm/medals-files')
const { assignRibbon, favoriteCopies, planMedals, recheckRibbons, ribbonUsers, workingRibbons } = require('../src/renderer/utilities/atm/medals-ribbons')
const { createHistory } = require('../src/main/theme-history')
const { readRibbonPNG, restoreRibbon, ribbonMetadata, ribbonSeed } = require('../src/renderer/utilities/atm/ribbons')
const { addMetadata } = require('../src/renderer/utilities/atm/ribbons-code')
const assert = require('./lib/bounded-assert')

let total = 0
let passed = 0
async function check (name, action) {
  total++
  try {
    await action()
    passed++
  } catch (error) {
    console.error(name, error)
    process.exitCode = 1
  }
}

const run = async () => {
  const groups = medalGroups()
  const rows = groups.flatMap((group) => group.rows)
  const defaults = medalDefaults(rows)
  await check('All 72 IDs appear exactly once, with the three damage types grouped together', () => {
    assert.deepEqual(rows.map((c) => c.id).sort((a, b) => a - b), Array.from({ length: 72 }, (_, i) => i + 1))
    assert.deepEqual(groups[0].sections.find((s) => s.rows.some((c) => c.id === 3)).rows.map((c) => c.id), [3, 13, 14])
    assert.deepEqual([defaults[57].points, defaults[57].file], [2910, '1.png'])
  })
  await check('Multi-condition rows expand; unsafe names and foreign IDs stay out of Aurora', () => {
    const { awards, skipped } = readMedals('\uFEFFStar,Discovery,DS,4,Y,4.png,1,2,999\r\nN,A,B,200,N,5.png,3\r\nT,S,Z,9,N,..\\bad.png,6\r\nU,T,S,3.5,N,6.png,5', rows)
    assert.equal(skipped, 3)
    awards[1].description = 'New,\nworld'
    awards[9999] = awards[1]
    assert.equal(medalCSV(awards, rows), 'N,A,B,200,N,5.png,3\r\nStar,New world,DS,4,Y,4.png,1\r\nStar,Discovery,DS,4,Y,4.png,2\r\n')
    awards[1].points = 2147483648
    assert.throws(() => medalCSV(awards, rows))
  })
  await check('Exchange identifies changed, defaulted, rejected and missing files before changing the register', () => {
    const conditions = [{ id: 1 }, { id: 2 }, { id: 3 }]
    const before = medalDefaults(conditions)
    const result = readMedals('A,,,10,Y,a.png,1,2\nB,,,20,N,B.png,2\nC,,,0,Y,../c.png,2\nD,,,1,Z,d.png,3', conditions)
    const snapshot = JSON.stringify(before)
    assert.deepEqual([result.skipped, result.duplicates, result.issues.map((row) => row.line)], [2, 1, [2, 3, 4]])
    const report = medalReview(conditions, before, result.awards, before, ['A.PNG', before[3].file])
    assert.deepEqual([report.changed, report.filled, report.invalid], [2, 1, 0])
    assert.deepEqual(report.missing, ['B.png'])
    assert.deepEqual(report.rows.map((row) => row.award.file), ['a.png', 'B.png', before[3].file])
    assert.equal(medalReview(conditions, before, result.awards, before).missing, undefined)
    assert.equal(JSON.stringify(before), snapshot)
  })
  await check('Generated names and codes are unique and avoid the unchanged awards', () => {
    const ids = rows.filter((c) => c.id !== 57).map((c) => c.id)
    const named = medalNames(rows, defaults, ids)
    assert.equal(named[57], undefined)
    for (const field of ['name', 'abbreviation']) {
      assert.equal(new Set([defaults[57][field], ...ids.map((id) => named[id][field])]).size, 72)
    }
  })
  await check('Reused IDs never cross games, races or NPR boundaries', () => {
    const db = new Database(':memory:')
    try {
      db.exec(`CREATE TABLE FCT_Game (GameID, GameName);
        CREATE TABLE FCT_Race (RaceID, RaceName, GameID, NPR, SpecialNPRID);
        CREATE TABLE FCT_RaceMedals (MedalID, MedalName, MedalDescription, Abbreviation, MedalPoints, MultipleAwards, MedalFileName, GameID, RaceID);
        CREATE TABLE FCT_MedalConditionAssignment (MedalID, MedalConditionID, GameID);
        INSERT INTO FCT_Game VALUES (1,'A'),(2,'B');
        INSERT INTO FCT_Race VALUES (5,'P',1,0,0),(6,'N',1,1,0),(5,'P',2,0,0),(7,'Special',2,0,1);
        INSERT INTO FCT_RaceMedals VALUES (10,'Award','D','A',12,1,'p.png',1,5),(11,'Other','D','X',22,0,'n.png',1,6),(10,'Other','D','X',23,0,'q.png',2,5),(12,'Hidden','D','H',42,1,'s.png',2,7);
        INSERT INTO FCT_MedalConditionAssignment VALUES (10,1,1),(10,2,1),(11,3,1),(10,4,2),(12,5,2);`)
      assert.deepEqual(db.query(playerMedalsSQL({ GameID: 2, RaceID: 7 })).all(), [])
      assert.deepEqual(db.query(medalPlayersSQL).all().map((p) => [p.GameID, p.RaceID, p.medals]), [[1, 5, 1], [2, 5, 1]])
      const players = db.query(playerMedalsSQL({ GameID: 1, RaceID: 5 })).all()
      const { awards } = gameMedals(players, rows)
      assert.deepEqual(Object.keys(awards), ['1', '2'])
      assert.deepEqual([awards[2].points, awards[2].multiple, awards[2].file], [12, true, 'p.png'])
    } finally {
      db.close()
    }
  })
  await check('Batch overwrites only unused PNGs, in numeric order, preserving missing references', () => {
    const slots = ribbonSlots(['2.PNG', '10.png', '1.png', '8.bmp', '9.png', '3.png'], ['2.png', '4.png'], ['1.PNG', '5.png'])
    assert.deepEqual(slots.spare, ['3.png', '9.png', '10.png'])
    assert.deepEqual([slots.allocate(), slots.allocate(), slots.allocate()], ['6.png', '7.png', '8.png'])
  })
  // Model the compare-and-swap boundary with a byte store. Deliberately change a file between planning and publication.
  const picture = (value) => Buffer.from([137, 80, 78, 71, 13, 10, 26, 10, value])
  const files = new Map([['1.png', picture(1)], ['2.png', picture(2)], ['3.png', picture(3)]])
  const workspace = {
    writable: true,
    list: (area) => area === 'Favorites' ? [] : [...files.keys()],
    references: () => ['2.png'],
    read: (_, file) => files.get(file) || null,
    write: (_, file, bytes, { previous }) => {
      if ((files.get(file) || null) !== previous) { throw new Error('conflict') }
      files.set(file, bytes)
    },
  }
  await check('Working assignments never borrow a shared game file and remain individually editable', async () => {
    const awards = { 7: { file: '1.png' }, 8: { file: '3.png' } }
    const { changes, edits } = await assignRibbon(workspace, awards, [7, 8], null, { area: 'Medals', file: '2.png' })
    assert.deepEqual(edits, { 7: '4.png', 8: '5.png' })
    assert.deepEqual(changes.map((c) => [c.file, c.before, c.after]), [['4.png', null, picture(2)], ['5.png', null, picture(2)]])
  })
  await check('A mixed selection keeps the chosen picture on both the independent and linked awards', async () => {
    const awards = { 7: { file: '1.png' }, 8: { file: '2.png' } }
    const plan = await assignRibbon(workspace, awards, [7, 8], { awards: { 8: awards[8] } }, { area: 'Medals', file: '1.png' })
    const after = new Map(files)
    for (const change of plan.changes) {
      after.set(change.file, change.after)
    }
    assert.deepEqual(after.get(plan.edits[7] || awards[7].file), picture(1))
    assert.deepEqual(after.get(awards[8].file), picture(1))
    assert.deepEqual(after.get('1.png'), picture(2))
  })
  await check('A swap rejects incompatible extensions before any bytes move, including a copied non-PNG source', async () => {
    const awards = { 7: { file: '1.png' }, 8: { file: 'other.bmp' } }
    const linked = { awards }
    await assert.rejects(() => assignRibbon(workspace, awards, [7, 8], linked, { area: 'Medals', file: '2.png' }))
    const source = { ...workspace, read: () => Uint8Array.of(9) }
    await assert.rejects(() => assignRibbon(source, awards, [7], linked, { area: 'Medals', file: 'other.bmp' }))
    await assert.rejects(() => assignRibbon(source, awards, [7, 8], null, { area: 'Medals', file: 'other.jpg' }))
  })
  await check('Private copies, favourites and both sides of a swap refuse unrecognised pictures named PNG', async () => {
    const awards = { 7: { file: '1.png' } }
    const source = { ...workspace, read: (area, name) => name === '2.png' ? Uint8Array.of(137, 80) : workspace.read(area, name) }
    const item = { area: 'Medals', file: '2.png' }
    await assert.rejects(assignRibbon(source, awards, [7], null, item))
    await assert.rejects(favoriteCopies(source, [item]))
    await assert.rejects(assignRibbon(source, awards, [7], { awards }, item))
    await assert.rejects(ribbonSwap(source, ['2.png'], '1.png', picture(1), ribbonSlots([...files.keys()], [], [])))
  })
  await check('A failed replacement and a later undo restore the original BMP under its saved PNG name', async () => {
    const original = Buffer.from([66, 77, 9])
    const local = new Map([['1.png', original]])
    const target = {
      writable: true,
      write (_, name, bytes, options) {
        if (name === '2.png') throw new Error('conflict')
        assert.equal(local.get(name), options.previous)
        if (bytes === original) assert.equal(options.origin.kind, 'rollback')
        local.set(name, bytes)
      },
    }
    const change = { file: '1.png', before: original, after: picture(7) }
    await assert.rejects(writeRibbons(target, [change, { file: '2.png', before: null, after: picture(8) }]), /conflict/)
    assert.equal(local.get('1.png'), original)
    const history = ribbonHistory()
    history.record(await writeRibbons(target, [change]))
    assert.equal(local.get('1.png'), change.after)
    await history.undo(['1.png'], (changes) => writeRibbons(target, changes))
    assert.equal(local.get('1.png'), original)
  })
  await check('A linked swap keeps both filenames and rolls back if another editor intervenes', async () => {
    const plan = await ribbonSwap(workspace, ['1.png'], '2.png', files.get('2.png'), ribbonSlots([...files.keys()], [], []))
    files.set('1.png', picture(4))
    await assert.rejects(() => writeRibbons(workspace, plan), /conflict/)
    assert.deepEqual([...files.values()], [picture(4), picture(2), picture(3)])
  })
  await check('Undo from either end restores a swap together and leaves unrelated edits intact', async () => {
    const history = ribbonHistory()
    const plan = await ribbonSwap(workspace, ['1.png', '1.PNG'], '2.png', files.get('2.png'), ribbonSlots([...files.keys()], [], []))
    history.record(await writeRibbons(workspace, plan), true)
    history.record(await writeRibbons(workspace, [{ file: '3.png', before: files.get('3.png'), after: picture(7) }]))
    assert.deepEqual([...files.values()], [picture(2), picture(4), picture(7)])
    await history.undo(['2.png'], (changes) => writeRibbons(workspace, changes))
    assert.deepEqual([...files.values()], [picture(4), picture(2), picture(7)])
    assert.equal(history.canUndo('1.png'), false)
    assert.equal(history.canUndo('3.png'), true)
  })
  const shared = { files: [{ name: '2.PNG', users: [{ save: 'a', game: 'A', race: 'Blue' }, { save: 'b', game: 'B', race: 'Gold' }] }], unavailable: [], scanned: ['a', 'b'] }
  await check('A direct private assignment is invalidated by new claims even though no PNG is being written', async () => {
    const awards = { 7: { file: '1.png' } }
    const source = { ...workspace, usage: () => shared }
    const { edits, changes, sources } = await assignRibbon(source, awards, [7], null, { area: 'Medals', file: '3.png' })
    assert.deepEqual(edits, { 7: '3.png' })
    assert.deepEqual(changes, [])
    await recheckRibbons(source, awards, changes, sources, shared)
    for (const claim of [
      { references: () => ['2.png', '3.PNG'] },
      { list: (area) => area === 'Favorites' ? ['3.PNG'] : [...files.keys()] },
      { read: (area, file) => area === 'Working' ? new TextEncoder().encode('Claim,,,1,N,3.png,7') : files.get(file) },
    ]) {
      await assert.rejects(() => recheckRibbons({ ...source, ...claim }, awards, changes, sources, shared))
    }
    assert.equal(awards[7].file, '1.png')
  })
  await check('A staged theme never supersedes installed artwork or the edited offline design on working export', async () => {
    const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=', 'base64')
    const seeds = [{ file: '1.png', seed: '5H04J08NA25ZG.100.01' }, { file: 'unused.png', seed: '5H04J08NA25ZG.110.11' }]
    const preview = restoreRibbon(seeds[0].seed)
    preview.options.width = 120
    const edited = { seeds, preview, previewFile: '1.png' }
    assert.deepEqual(await workingRibbons(edited), [{ file: '1.png', seed: '5H04J08NA25ZG.120.01' }])
    const installed = addMetadata(png, { v: 2, code: '5H04J08NA25ZG', options: { width: 110, weave: true, bevel: false } })
    const connected = { ...edited, awards: { 1: { file: '1.png' } }, workspace: { read: () => installed } }
    assert.deepEqual(await workingRibbons(connected), [{ file: '1.png', seed: '5H04J08NA25ZG.110.10' }])
    connected.workspace.read = () => png
    assert.deepEqual(await workingRibbons(connected), [])
  })
  await check('A renamed favourite restored to a new number retains its verified seed but not after pixel substitution', async () => {
    let log
    const history = createHistory({ read: () => log, save: (_directory, _name, bytes) => { log = bytes } })
    const initial = picture(8)
    const origin = { kind: 'generated', seed: '5H04J08NA25ZG.100.01', options: { width: 100, weave: false, bevel: true } }
    await history.record({ operation: 'write', area: 'Medals', name: '1.png', bytes: initial, origin })
    const favorites = new Map([['1.png', Buffer.from([4])]])
    const source = {
      list: (area) => area === 'Favorites' ? [...favorites.keys()] : ['1.png'],
      references: () => [],
      read: (area, file) => area === 'Working' ? null : area === 'Favorites' ? favorites.get(file) : initial,
    }
    const [copy] = await favoriteCopies(source, [{ file: '1.png' }])
    assert.equal(copy.file, '1-2.png')
    await history.record({ operation: 'write', area: 'Favorites', name: copy.file, bytes: copy.after, origin: copy.origin })
    favorites.set(copy.file, copy.after)
    const result = await assignRibbon(source, { 7: { file: '1.png' } }, [7], null, { area: 'Favorites', file: copy.file })
    assert.deepEqual(result.edits, { 7: '2.png' })
    const publish = { writable: true, write: (area, name, bytes, opts) => history.record({ operation: 'write', area, name, bytes, origin: opts.origin }) }
    await writeRibbons(publish, result.changes)
    const entries = await history.read()
    assert.deepEqual(history.origin(entries, 'Medals', '2.png', initial), { ...origin, date: entries[0].date })
    const replacement = picture(9)
    favorites.set(copy.file, replacement)
    const alternate = await assignRibbon(source, { 7: { file: '1.png' } }, [7], null, { area: 'Favorites', file: copy.file })
    await writeRibbons(publish, alternate.changes)
    assert.equal(history.origin(await history.read(), 'Medals', '2.png', replacement), null)
  })
  const fixture = {
    ...workspace,
    writable: false,
    list: (area) => area === 'Favorites' ? ['1.PNG', '4.PNG'] : [...files.keys()],
    usage: () => shared,
    read: (area, file) => area === 'Working' ? new TextEncoder().encode('Service,,,10,N,5.png,7') : files.get(file) || null,
  }
  const awards = { 7: { file: '6.png' } }
  const design = restoreRibbon('5H04J08NA25ZG.100.01')
  await check('One or 500 designs reserve working, saved, favourite and shared files without publishing any', async () => {
    const single = await planMedals(fixture, awards, design, 1, false)
    assert.deepEqual([single[0].file, single[0].before, single[0].origin.seed], ['7.png', null, '5H04J08NA25ZG.100.01'])
    const batch = await planMedals(fixture, awards, design, 500, true)
    assert.deepEqual(batch.map((c) => c.file), ['3.png', ...Array.from({ length: 499 }, (_, i) => `${7 + i}.png`)])
    assert.deepEqual(batch[0].before, picture(7))
    assert.equal(batch.filter((c) => c.before).length, 1)
    assert.ok(batch.every(({ ribbon }) => ribbon.options.width === 100 && ribbon.devices[0].kind === 'star' && ribbon.devices[1].metal === 'silver'))
    for (const n of [0, -1, 1.5, 501]) {
      await assert.rejects(() => planMedals(fixture, awards, design, n, true))
    }
    await assert.rejects(() => writeRibbons(fixture, [{ file: '7.png', before: null, after: Uint8Array.of(9) }]))
    assert.deepEqual([...files.values()], [picture(4), picture(2), picture(7)])
  })
  await check('The exact reviewed PNG is published; an assignment changed during publication protects the second slot', async () => {
    const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=', 'base64')
    const batch = await planMedals(fixture, awards, design, 2, false)
    for (const change of batch) { change.after = addMetadata(png, ribbonMetadata(change.ribbon)) }
    const reviewed = new Uint8Array(batch[0].after)
    const working = await recheckRibbons(fixture, awards, batch, [], shared)
    let latest = fixture.read('Working')
    const installed = new Map()
    const destination = {
      writable: true,
      write (area, file, bytes, options) {
        if (options.working && !Buffer.from(options.working).equals(latest)) { throw new Error('conflict') }
        installed.set(`${area}/${file}`, bytes)
        latest = new TextEncoder().encode('Late addition,,,1,N,8.png,7')
      },
    }
    await assert.rejects(() => writeRibbons(destination, batch, { working }), /conflict/)
    assert.deepEqual([...installed.keys()], ['Medals/7.png'])
    assert.deepEqual(installed.get('Medals/7.png'), reviewed)
    assert.equal(ribbonSeed(readRibbonPNG(installed.get('Medals/7.png'))), '5H04J08NA25ZG.100.01')
  })
  await check('A new favourite, working assignment, altered file or new game user invalidates the reviewed batch', async () => {
    const batch = await planMedals(fixture, awards, design, 2, true)
    await recheckRibbons(fixture, awards, batch, [], shared)
    await assert.rejects(() => recheckRibbons({ ...fixture, list: (area) => area === 'Favorites' ? ['3.PNG'] : [...files.keys()] }, awards, batch, [], shared))
    await assert.rejects(() => recheckRibbons(fixture, { 7: { file: '7.PNG' } }, batch, [], shared))
    await assert.rejects(() => recheckRibbons({ ...fixture, read: () => Uint8Array.of(19) }, awards, batch, [], shared))
    await assert.rejects(() => recheckRibbons({ ...fixture, references: () => ['7.png'] }, awards, batch, [], shared))
    await assert.rejects(() => recheckRibbons({ ...fixture, usage: () => ({ ...shared, unavailable: ['c'] }) }, awards, batch, [], shared))
  })
  await check('A shared file remains shared across games; changing its users requires a fresh review', async () => {
    assert.equal(ribbonUsers(shared).get('2.png').length, 2)
    const earlier = { ...shared, files: [{ name: '2.png', users: shared.files[0].users.slice(1) }] }
    await assert.rejects(() => recheckRibbons(fixture, awards, [{ file: '2.png', before: files.get('2.png') }], [], earlier))
  })
  await check('A failed publication restores replacements but never deletes a new file another reader may have adopted', async () => {
    const prior = files.get('1.png')
    const changes = [
      { file: '1.png', before: prior, after: Uint8Array.of(9) },
      { file: '8.png', before: null, after: Uint8Array.of(10) },
      { file: '2.png', before: Uint8Array.of(99), after: Uint8Array.of(11) },
    ]
    await assert.rejects(() => writeRibbons(workspace, changes))
    assert.deepEqual([...files.values()], [picture(4), picture(2), picture(7), Uint8Array.of(10)])
  })
  console.log(`${passed} of ${total} checks passed`)
}
run().catch((error) => {
  console.error(error)
  process.exitCode = 1
})
