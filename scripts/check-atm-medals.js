// Aurora splits on literal commas; each known ID after the filename adds a condition. Fixture ladders, CSV and filenames below are hand worked.
const { Database } = require('bun:sqlite')
const { medalGroups, medalDefaults, medalNames, medalCSV, readMedals, gameMedals, medalPlayersSQL, playerMedalsSQL } = require('../src/renderer/utilities/atm/medals')
const { ribbonSlots, ribbonHistory, writeRibbons, ribbonSwap } = require('../src/renderer/utilities/atm/medals-files')
const { assignRibbon } = require('../src/renderer/utilities/atm/medals-ribbons')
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
        CREATE TABLE FCT_Race (RaceID, RaceName, GameID, NPR);
        CREATE TABLE FCT_RaceMedals (MedalID, MedalName, MedalDescription, Abbreviation, MedalPoints, MultipleAwards, MedalFileName, GameID, RaceID);
        CREATE TABLE FCT_MedalConditionAssignment (MedalID, MedalConditionID, GameID);
        INSERT INTO FCT_Game VALUES (1,'A'),(2,'B');
        INSERT INTO FCT_Race VALUES (5,'P',1,0),(6,'N',1,1),(5,'P',2,0);
        INSERT INTO FCT_RaceMedals VALUES (10,'Award','D','A',12,1,'p.png',1,5),(11,'Other','D','X',22,0,'n.png',1,6),(10,'Other','D','X',23,0,'q.png',2,5);
        INSERT INTO FCT_MedalConditionAssignment VALUES (10,1,1),(10,2,1),(11,3,1),(10,4,2);`)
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
  const files = new Map([['1.png', Uint8Array.of(1)], ['2.png', Uint8Array.of(2)], ['3.png', Uint8Array.of(3)]])
  const workspace = {
    list: () => [...files.keys()],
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
    assert.deepEqual(changes.map((c) => [c.file, c.before, c.after[0]]), [['4.png', null, 2], ['5.png', null, 2]])
  })
  await check('A mixed selection keeps the chosen picture on both the independent and linked awards', async () => {
    const awards = { 7: { file: '1.png' }, 8: { file: '2.png' } }
    const plan = await assignRibbon(workspace, awards, [7, 8], { awards: { 8: awards[8] } }, { area: 'Medals', file: '1.png' })
    const after = new Map(files)
    for (const change of plan.changes) {
      after.set(change.file, change.after)
    }
    assert.equal(after.get(plan.edits[7] || awards[7].file)[0], 1)
    assert.equal(after.get(awards[8].file)[0], 1)
    assert.equal(after.get('1.png')[0], 2)
  })
  await check('A swap rejects incompatible extensions before any bytes move, including a copied non-PNG source', async () => {
    const awards = { 7: { file: '1.png' }, 8: { file: 'other.bmp' } }
    const linked = { awards }
    await assert.rejects(() => assignRibbon(workspace, awards, [7, 8], linked, { area: 'Medals', file: '2.png' }))
    const source = { ...workspace, read: () => Uint8Array.of(9) }
    await assert.rejects(() => assignRibbon(source, awards, [7], linked, { area: 'Medals', file: 'other.bmp' }))
    await assert.rejects(() => assignRibbon(source, awards, [7, 8], null, { area: 'Medals', file: 'other.jpg' }))
  })
  await check('A linked swap keeps both filenames and rolls back if another editor intervenes', async () => {
    const plan = await ribbonSwap(workspace, ['1.png'], '2.png', files.get('2.png'), ribbonSlots([...files.keys()], [], []))
    files.set('1.png', Uint8Array.of(4))
    await assert.rejects(() => writeRibbons(workspace, plan), /conflict/)
    assert.deepEqual([...files.values()].map((a) => a[0]), [4, 2, 3])
  })
  await check('Undo from either end restores a swap together and leaves unrelated edits intact', async () => {
    const history = ribbonHistory()
    const plan = await ribbonSwap(workspace, ['1.png', '1.PNG'], '2.png', files.get('2.png'), ribbonSlots([...files.keys()], [], []))
    history.record(await writeRibbons(workspace, plan), true)
    history.record(await writeRibbons(workspace, [{ file: '3.png', before: files.get('3.png'), after: Uint8Array.of(7) }]))
    assert.deepEqual([...files.values()].map((a) => a[0]), [2, 4, 7])
    await history.undo(['2.png'], (changes) => writeRibbons(workspace, changes))
    assert.deepEqual([...files.values()].map((a) => a[0]), [4, 2, 7])
    assert.equal(history.canUndo('1.png'), false)
    assert.equal(history.canUndo('3.png'), true)
  })
  console.log(`${passed} of ${total} checks passed`)
}
run().catch((error) => {
  console.error(error)
  process.exitCode = 1
})
