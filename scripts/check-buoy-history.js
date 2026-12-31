const { existsSync } = require('fs')
const { Database } = require('bun:sqlite')
const assert = require('./lib/bounded-assert')
const { loadUtilities } = require('./lib/utilities')
const { CHAIN, installation, recordSave } = require('./lib/played-chain')

const stubs = {
  'electron-store': `const files = new Map()
export default class Store {
  constructor ({ name } = {}) { this.name = name }
  get store () { return structuredClone(files.get(this.name) || {}) }
  set store (value) { files.set(this.name, structuredClone(value)) }
  update (change) { this.store = change(this.store) }
}`,
  dayjs: 'const dayjs = () => ({}); dayjs.extend = () => {}; export default dayjs',
  'dayjs/plugin/utc.js': 'export default {}',
  romanum: 'export default { toNumeral: String }',
  'lodash/partition': 'export default (list, test) => list.reduce((parts, item) => { parts[test(item) ? 0 : 1].push(item); return parts }, [[], []])',
}

const databaseOf = (db) => ({
  transaction: (work) => work({}),
  query: async (sql, { replacements } = {}) => [replacements ? db.query(sql).all({ ':GameID': replacements.GameID, ':RaceID': replacements.RaceID }) : db.query(sql).all()],
})

const main = async () => {
  const { 'buoy-history': b, history, 'remembered-views': views } = await loadUtilities(['buoy-history', 'history', 'remembered-views'], { stubs })
  const cases = []
  const check = (name, test) => cases.push({ name, test })
  const row = { id: 8, system: 5, place: 'Sol', design: 7, name: 'Sentry', launch: 10, x: 5, y: 1, count: 1, sensor: false }
  const before = { t: 100, n: 1, run: 1, rows: [row] }
  const after = { t: 200, n: 2, run: 1, rows: [] }
  const gap = { t: 150, n: 2, run: 1, gap: 'failed' }
  const event = [120, 200, 'A salvo with 1x Sentry has no sensors, no second stage and no method of movement. Therefore it has self-destructed', 5, 0, 5, 1, 16, 0, 1]
  const record = { increments: [[1, 0, 10, [[5, 15, '', 5, 0, 5, 1, 16, 0, 1]]], [2, 100, 100, [event]]], spans: [[0, 300]], tip: [3, 200, 100], captures: [], conflicts: [] }
  const compare = (held, current, log = record) => b.compareBuoys(held, current, { races: { 1: log } }, 1)

  check('stationary inventory is scoped to the game and player and a missing design is a gap', async () => {
    const db = new Database(':memory:')
    const read = () => b.readBuoys(databaseOf(db), { GameID: 1, RaceID: 2 })

    try {
      db.exec(`create table FCT_RaceSysSurvey (GameID, RaceID, SystemID, Name);
        create table FCT_MissileSalvo (GameID, RaceID, MissileSalvoID, SystemID, Xcor, Ycor, MissileID, MissileSpeed, TargetID, TargetType, LaunchTime);
        create table FCT_MissileType (GameID, MissileID, Name, SecondStageID, Speed, SensorStrength, ThermalStrength, EMStrength, Geostrength);
        create table FCT_Missile (GameID, SalvoID);
        insert into FCT_RaceSysSurvey values (1, 2, 5, 'Sol');
        insert into FCT_MissileType values (1, 7, 'Sentry', 0, 0, 0, 0, 0, 0);
        insert into FCT_MissileSalvo values (1, 2, 8, 5, 5, 1, 7, 0, 0, 0, 10), (1, 3, 10, 5, 5, 1, 7, 0, 0, 0, 10), (2, 2, 11, 5, 5, 1, 7, 0, 0, 0, 10), (1, 2, 12, 5, 5, 1, 7, 10, 0, 0, 10);
        insert into FCT_Missile values (1,8), (2,8);`)
      assert.deepEqual(await read(), { rows: [row] })
      db.exec('update FCT_MissileSalvo set TargetID = null where MissileSalvoID = 8')
      assert.deepEqual(await read(), { gap: 'incomplete' })
      db.exec('update FCT_MissileSalvo set TargetID = 0 where MissileSalvoID = 8')
      db.exec('delete from FCT_MissileType')
      assert.deepEqual(await read(), { gap: 'incomplete' })
      db.exec('drop table FCT_Missile')
      assert.deepEqual(await read(), { gap: 'failed' })
    } finally { db.close() }
  })
  check('the first observation, a failed read and resumption after a gap report no losses', () => {
    assert.deepEqual(compare(null, before), { state: 'baseline', changes: [] })
    assert.deepEqual(compare(before, gap), { state: 'failed', changes: [] })
    assert.deepEqual(compare(gap, after), { state: 'gap', changes: [] })
    assert.deepEqual(compare(before, { ...after, run: 2 }), { state: 'gap', changes: [] })
  })
  check('a complete empty inventory reports one absence, never an inferred destruction', () => {
    assert.deepEqual(b.compareBuoys(before, after, null, 1).changes, [{ old: row, kind: 'absent' }])
    assert.deepEqual(compare(before, after, { ...record, increments: [] }).changes, [{ old: row, kind: 'absent' }])
  })
  check('movement, a changed salvo number and reuse after a launch are not disappearances', () => {
    for (const [change, kind] of [[{ x: 0 }, 'moved'], [{ id: 12 }, 'identity'], [{ launch: 121 }, 'identity']]) {
      const next = { ...row, ...change }

      assert.deepEqual(compare(before, { ...after, rows: [next] }).changes, [{ old: row, next, kind }])
    }
  })
  check('a reused number can replace another salvo even when a self-destruct report matches the old position', () => {
    const other = { ...row, id: 9, design: 12, x: 77 }
    const reused = { ...row, id: 9, launch: 140 }
    const result = compare({ ...before, rows: [row, other] }, { ...after, rows: [reused] })

    assert.deepEqual(result.changes.map(({ old, kind, next }) => [old.id, kind, next?.id]), [[8, 'identity', 9], [9, 'identity', 9]])
  })
  check('a unique sensorless salvo with a matching owner report in a closed interval can be attributed', () => {
    assert.deepEqual(compare(before, after).changes, [{ old: row, kind: 'destroyed', time: 120 }])
    assert.equal(b.compareBuoys(before, after, { races: { 2: record } }, 1).changes[0].kind, 'absent')
    assert.equal(compare({ ...before, rows: [{ ...row, sensor: true }] }, after).changes[0].kind, 'absent')
    assert.deepEqual(compare({ ...before, rows: [row, { ...row, id: 9 }] }, after).changes.map(({ kind }) => kind), ['absent', 'absent'])
  })
  check('an open, failed, cut, disputed or interrupted archive interval prevents attribution', () => {
    for (const over of [{ tip: [3, 199, 101] }, { spans: [[0, 120], [150, 300]] }, { failures: [{ t: 110 }] }, { cut: 101 }, { conflicts: [{ increment: [2, 100, 100] }] }]) {
      assert.equal(compare(before, after, { ...record, ...over }).changes[0].kind, 'absent', JSON.stringify(over))
    }
  })
  check('wrong time, type, design, system, coordinates, category, hidden and duplicate events never identify a loss', () => {
    for (const [i, value] of [[0, 100], [0, 201], [1, 53], [2, 'Sentry'], [3, 7], [5, 1], [6, 3], [7, 4], [8, 1], [9, 2]]) {
      const changed = [...event]

      changed[i] = value
      assert.equal(compare(before, after, { ...record, increments: [record.increments[0], [2, 100, 100, [changed]]] }).changes[0].kind, 'absent')
    }
  })
  check('retention drops whole captures, including at the row budget, without bridging a gap', () => {
    const kept = b.mergeBuoys({ races: { 1: [before, gap] } }, [{ RaceID: 1, capture: after }], 2)

    assert.deepEqual(kept.races[1], [gap, after])
    const full = { ...after, rows: Array.from({ length: 10000 }, (_, i) => ({ ...row, id: i + 1 })) }

    assert.deepEqual(b.mergeBuoys({ races: { 1: [before] } }, [{ RaceID: 1, capture: full }], 500).races[1].map(({ t }) => t), [200])
  })
  check('race clear respects both the date boundary and branch, preserving other owners and the recording choice', async () => {
    const target = { campaignId: 'c1', branchId: 'b1', RaceID: 1 }
    const file = { version: 1, races: { 1: [before, gap, after], 2: [after] } }
    const store = history.buoyStore('c1', 'b1')
    const sibling = history.buoyStore('c1', 'b2')

    store.store = file
    sibling.store = file
    await history.clearRaceHistory({ ...target, before: 150 })
    assert.deepEqual(store.store.races[1], [gap, after])
    await history.clearRaceHistory(target)
    assert.deepEqual(store.store.races, { 2: [after] })
    assert.deepEqual(sibling.store, file)
    const settings = { campaign: { c1: { race: { 1: { historyBuoys: 1, view: 'x' } } } } }

    assert.deepEqual(views.withoutViews(settings, []).campaign.c1.race[1], { historyBuoys: 1 })
  })

  check('a clear before fork seeding cuts inherited captures without losing another race or resurrecting cleared observations', async () => {
    const tip = { n: 2, digest: 'abc', checkpoints: [] }
    const branch = (id) => ({ id, parent: 'b1', fork: { t: 150 }, tip })
    const campaign = { id: 'fork', names: [], gameIds: [1], anchor: [], attachments: [], branchSeq: 4, branches: { b1: { id: 'b1', tip }, b2: branch('b2'), b3: branch('b3'), b4: branch('b4') } }
    const io = history.campaignStorage()
    const parent = history.buoyStore('fork', 'b1')
    const clear = (branchId, before = null) => history.clearRaceHistory({ campaignId: 'fork', RaceID: 1, branchId, before })

    io.registry.store = { version: 1, campaigns: { fork: campaign } }
    parent.store = { version: 1, races: { 1: [before, gap, after], 2: [before, after] } }
    await clear('b2', 150)
    assert.deepEqual(history.buoyStore('fork', 'b2').store.races, { 1: [gap], 2: [before] })
    await clear('b3')
    assert.deepEqual(history.buoyStore('fork', 'b3').store.races, { 2: [before] })
    assert.deepEqual(parent.store.races, { 1: [before, gap, after], 2: [before, after] })
    parent.store = { version: 1, races: { 1: [before, gap, after] } }
    await clear('b4')
    assert.deepEqual(history.buoyStore('fork', 'b4').store, { version: 1, races: {} })
    const next = b.mergeBuoys(b.buoyBase(io, campaign, 'b4'), [{ RaceID: 1, capture: after }], 500)

    assert.deepEqual(next.races[1], [after])
  })

  if (Object.values(CHAIN).every(({ file }) => existsSync(file))) {
    check('the recorder captures only after opt-in and the played fork inherits A before the common checkpoint but neither B nor its sibling', async () => {
      const inst = installation()
      await recordSave(history, inst, 'A')
      const id = Object.values(inst.io.registry.store.campaigns).find(({ gameIds }) => gameIds.includes(161)).id
      const read = (branch) => inst.io.file(`campaign-${id}-${branch}-buoys`).store.races

      assert.equal(read('b1'), undefined)
      inst.io.settings.store = { campaign: { [id]: { race: { 909: { historyBuoys: 1 }, 910: { historyBuoys: 1 } } } } }
      for (const letter of ['A', 'B', 'C1', 'C2']) {
        const result = await recordSave(history, inst, letter)

        assert.deepEqual(result.failed, [])
      }
      assert.deepEqual(Object.keys(read('b1')), ['909'])
      assert.deepEqual(read('b1')[909].map(({ t }) => t), [91725410, 122529715, 154143115])
      assert.deepEqual(read('b2')[909].map(({ t }) => t), [91725410, 157529725])
      assert.ok(read('b2')[909].every(({ rows }) => Array.isArray(rows)))
      const failed = await recordSave(history, inst, 'C2', { fails: (sql) => sql.includes('FCT_MissileSalvo') })

      assert.deepEqual(failed.failed, [])
      assert.equal(read('b2')[909][1].gap, 'failed')
      assert.equal(read('b1')[909].length, 3)
    })
  } else console.log('SKIP played campaign fork: missing saves')

  let passed = 0

  for (const { name, test } of cases) {
    try {
      await test()
      passed++
    } catch (error) { console.error(name, error) }
  }
  console.log(`${passed} of ${cases.length} buoy history checks passed`)
  if (passed !== cases.length) process.exitCode = 1
}

main().catch((error) => { console.error(error); process.exitCode = 1 })
