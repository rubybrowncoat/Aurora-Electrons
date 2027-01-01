// A four-rank navy. Two jumps separate Home and Far. Only the root has capacity 2, enough for both systems.
const { createHash } = require('crypto')
const fs = require('fs')
const { Database } = require('bun:sqlite')
const { loadNavalHierarchy } = require('../src/renderer/utilities/naval-hierarchy')
const { loadNavalReview, navalReview } = require('../src/renderer/utilities/naval-review')
const { changeNavalScenario, loadNavalHosts, navalChecklist, navalObjects, planNavalScenario } = require('../src/renderer/utilities/naval-scenario')
const { keepNavalScenario, navalBudget, readNavalScenario, registerNavalScenarios } = require('../src/renderer/utilities/naval-scenario-records')
const assert = require('./lib/bounded-assert')
const { INTERIM } = require('./lib/fixtures')
const { loadUtilities } = require('./lib/utilities')

const command = (id, parent, minimum, system = 10) => ({ id, parent, name: `Post ${id}`, MinimumRankPriority: minimum, AutoAssign: 0, typeId: 0, PopulationID: id, PopulationFound: 1, PopulationSystemID: system, HeadquartersTerms: id === 1 ? '[["2","1"]]' : '[["1","1"]]' })
const officer = (id, Priority, CommandID = 0) => ({ id, name: `Officer ${id}`, CommanderType: 0, Priority, CommandType: CommandID ? 12 : 0, CommandID })
const rows = {
  ladder: [1, 2, 3, 4].map((Priority) => ({ Priority, RankName: `Rank ${Priority}` })),
  commands: [command(1, 0, 0), command(2, 1, 2), command(3, 1, 0), command(4, 1, 0, 12)],
  officers: [officer(10, 1, 1), officer(20, 3, 2), officer(30, 2), officer(40, 2, 4), { ...officer(50, 2), CommandType: 1, CommandID: 901 }],
  types: [{ id: 0, name: 'General', Radius: 1, CrewTraining: 0.5, FleetTraining: 0 }],
  systems: [{ SystemID: 10, Name: 'Home' }, { SystemID: 12, Name: 'Far' }],
  fleets: [{ id: 7, name: 'Survey', parent: 2, SystemID: 10 }, { id: 8, name: 'Tender', parent: 3, SystemID: 10 }],
  captains: [{ id: 50, Priority: 2, FleetID: 7 }],
  bonuses: [{ CommanderID: 20, BonusID: 1, BonusValue: 1.5 }],
  work: [],
}
const links = [{ SystemID: 10, DestinationID: 11 }, { SystemID: 11, DestinationID: 12 }]
const byKey = new Map(rows.commands.map(({ id }) => {
  const holders = rows.officers.filter((item) => item.CommandType === 12 && item.CommandID === id)

  return [`command:${id}`, { post: { state: holders.length ? 'held' : 'vacant', holders } }]
}))
const saved = { ...navalReview({ byKey }, rows, links), inputs: { rows, links } }
const objects = navalObjects(saved, { populations: [{ id: 9, SystemID: 10, name: 'Port', HeadquartersTerms: '[["1","1"]]' }], ships: [{ id: 5, name: 'Flag', SystemID: 12 }] })
const assign = (id, to) => ({ op: 'holder', id, to })
const parent = (id, to) => ({ op: 'parent', id, to })
const move = (to) => ({ op: 'fleet', id: 7, to })
const hq = (id, to) => ({ op: 'hq', id, to })
const create = { op: 'create', id: -1, typeId: 0, name: 'Reserve', to: 1 }
const plan = (...edits) => planNavalScenario(saved, edits, objects)
const edits = [assign(3, 20), assign(2, 50)]
let total = 0
let passed = 0
const check = async (label, run) => {
  total++
  try {
    await run()
    passed++
  } catch (error) {
    console.error(`FAIL ${label}`, error)
    process.exitCode = 1
  }
}

const main = async () => {
  await check('moving the junior officer and releasing a captain restores both chains', () => {
    const before = JSON.stringify(rows)
    const result = plan(...edits)

    assert.equal(saved.commands.get(2).required.priority, 1)
    assert.equal(result.review.commands.get(2).required.priority, 2)
    assert.equal(result.review.commands.get(3).holder.id, 20)
    assert.equal(result.review.commands.get(3).standing, 'effective')
    assert.deepEqual(result.fleets.map(({ id, before, after }) => [id, before.stop.reason, after.links, after.stop]), [[7, 'junior', [2, 1], null], [8, 'vacant', [3, 1], null]])
    assert.equal(result.fleets[1].after.multipliers.crewTraining, 1.25)
    assert.deepEqual(result.findings.filter(({ before }) => before?.kind === 'junior').map(({ state }) => state), ['Gone'])
    assert.equal(JSON.stringify(rows), before)
    assert.equal(saved.commands.get(2).holder.id, 20)
  })
  await check('a two-jump parent link loses the new parent and root', () => {
    const result = plan(...edits, parent(3, 4))

    assert.deepEqual(result.findings.filter(({ after }) => after?.kind === 'link-range').map(({ state, after }) => [state, after.commandId, after.data.parentId]), [['New', 3, 4]])
    assert.deepEqual(result.review.fleets[1].chain.stop, { commandId: 4, reason: 'out-of-range', systemId: 10 })
    assert.deepEqual(result.review.fleets[1].chain.links, [3])
    assert.ok(plan(parent(3, 4)).findings.some(({ state, before }) => state === 'Remaining' && before.kind === 'junior'))
  })
  await check('HQ host, vacancy and source post follow the final assignments', () => {
    const result = plan(assign(3, 20), hq(3, 'ship:5'), hq(4, 'population:9'), assign(4, null))

    assert.equal(result.review.commands.get(2).standing, 'vacant')
    assert.equal(result.review.commands.get(4).standing, 'vacant')
    assert.equal(result.review.commands.get(4).range.originId, 10)
    assert.deepEqual([...result.review.commands.get(3).range.systems], [12])
    assert.equal(result.review.fleets[1].chain.stop.reason, 'out-of-range')
    assert.deepEqual(result.actions.filter(({ op }) => op === 'vacate').map(({ id }) => id), [4])
  })
  await check('final actions only, parent first when a child raises the requirement', () => {
    const changes = changeNavalScenario([move(4), assign(3, 20), parent(3, -1), create, assign(-1, 30)], move(-1), saved)
    const result = plan(...changes)

    assert.equal(result.review.commands.get(-1).required.priority, 1)
    assert.equal(result.review.commands.get(-1).range.originId, 10)
    assert.deepEqual(result.actions.map(({ op, id }) => [op, id]), [['create', -1], ['holder', -1], ['parent', 3], ['holder', 3], ['fleet', 7]])
    assert.deepEqual(navalChecklist(result.actions).trim().split('\n').map((line) => [...line.matchAll(/Reserve|Post 3|Officer \d+|Survey/g)].map(([value]) => value)), [['Reserve'], ['Officer 30', 'Reserve'], ['Post 3', 'Reserve'], ['Officer 20', 'Post 3'], ['Survey', 'Reserve']])
  })
  await check('a shared post keeps only the serving officer left behind', () => {
    const other = officer(60, 1, 2)
    const source = { ...rows, officers: [...rows.officers, other] }
    const holders = [rows.officers[1], other]
    const model = { byKey: new Map(byKey).set('command:2', { post: { state: 'shared', holders } }) }
    const review = { ...navalReview(model, source, links), inputs: { rows: source, links } }
    const result = planNavalScenario(review, [assign(3, 20)], navalObjects(review, { populations: [], ships: [] }))

    assert.equal(review.commands.get(2).holder.state, 'shared')
    assert.deepEqual(result.review.commands.get(2).entry.post.holders.map(({ id }) => id), [60])
    assert.equal(result.review.commands.get(2).standing, 'effective')
    assert.deepEqual(result.review.fleets[0].chain.links, [2, 1])
    assert.equal(result.review.commands.get(3).holder.id, 20)
    assert.deepEqual(holders.map(({ id }) => id), [20, 60])
  })
  await check('creating at the revised parent population needs no move but a different HQ does', () => {
    const inherited = plan(hq(1, 'population:9'), create, hq(-1, 'population:9'))
    const different = plan(create, hq(-1, 'population:9'))

    assert.deepEqual(inherited.actions.map(({ op, id }) => [op, id]), [['hq', 1], ['create', -1]])
    assert.deepEqual(inherited.edits, [hq(1, 'population:9'), create])
    assert.equal(inherited.review.commands.get(-1).row.PopulationID, 9)
    assert.deepEqual(different.actions.map(({ op, id }) => [op, id]), [['create', -1], ['hq', -1]])
  })
  await check('invalid, stale, cyclic and ambiguous assignments do not produce a checklist', () => {
    for (const changes of [[create, parent(1, -1)], [parent(2, 3), parent(3, 2)], [parent(2, 2)], [parent(3, -1)], [move(999)], [assign(3, 999)], [assign(3, 20), assign(4, 20)], [hq(3, 'ship:90')], [hq(3, 'ship:5'), parent(4, 3)], [{ ...create, typeId: 99 }], [{ ...create, name: '  ' }], [{ ...create, name: 'Post 3' }]]) {
      const result = plan(...changes)

      assert.ok(result.problem, JSON.stringify(changes))
      assert.equal(result.actions, undefined)
    }
  })
  await check('reload, campaign and race isolation, retained bytes, stale link, rewind and discard', async () => {
    const { 'scenario-records': records } = await loadUtilities(['scenario-records'], { stubs: { 'electron-store': 'export default class Config { constructor () { throw new Error("Unexpected access to desktop storage") } }' } })
    const files = new Map()
    const storage = {
      writable: async () => true,
      open: (id) => ({
        get store () { return structuredClone(files.get(id) || {}) },
        update (change) { files.set(id, structuredClone(change(this.store))) },
      }),
    }
    const open = () => {
      const adapters = records.createAdapterRegistry()

      registerNavalScenarios(adapters.register)

      return records.createRepository({ storage, adapters })
    }
    const scope = { campaignId: 'original', RaceID: 8, branchId: 'b1', gameTime: 50 }
    const initial = [parent(3, 4), assign(3, 30)]
    const first = await keepNavalScenario(open(), scope, null, initial, objects)
    const reverted = plan(...changeNavalScenario(initial, parent(3, 1), plan(...initial).review))

    await keepNavalScenario(open(), scope, first, reverted.edits, objects)
    const later = { ...rows, commands: rows.commands.map((row) => row.id === 3 ? { ...row, parent: 4 } : row) }
    const base = { ...navalReview({ byKey }, later, links), inputs: { rows: later, links } }
    const current = navalObjects(base, { populations: [], ships: [] })
    const reopened = readNavalScenario(open(), scope, current)

    assert.deepEqual(reopened.edits, [assign(3, 30)])
    assert.deepEqual(reopened.record.links.map(({ type, id }) => [type, id]), [['command', 3], ['officer', 30]])
    assert.equal(planNavalScenario(base, reopened.edits, current).review.commands.get(3).parentId, 4)
    const transfer = plan(...changeNavalScenario([], assign(3, 20), saved))

    assert.deepEqual(transfer.edits, [assign(2, null), assign(3, 20)])
    assert.deepEqual(transfer.actions.map(({ op, id }) => [op, id]), [['holder', 3]])
    assert.deepEqual(plan(...transfer.edits, move(2), parent(3, 1), assign(1, 10)).edits, transfer.edits)
    const original = await keepNavalScenario(open(), scope, reopened.record, edits, objects)
    const repository = open()
    const read = (patch, context = objects) => readNavalScenario(repository, { ...scope, ...patch }, context)
    const size = (record) => Buffer.byteLength(JSON.stringify(record))

    assert.equal(read({ RaceID: 7 }).record, null)
    assert.equal(read({ campaignId: 'other' }).record, null)
    assert.deepEqual(read({ branchId: 'b2' }).edits, edits)
    assert.deepEqual(read({}).edits, edits)
    assert.deepEqual(navalBudget(repository, scope, size), { count: 1, bytes: size(files.get('original').records[original.uuid]) })
    assert.ok(read({ gameTime: 49 }).problem)
    const stale = new Map(objects)

    stale.set('officer:20', { name: 'Replacement' })
    assert.ok(read({}, stale).problem)
    stale.delete('officer:20')
    assert.deepEqual(read({}, stale).edits, [])
    const updated = await keepNavalScenario(repository, scope, original, [assign(3, 30)], objects)

    assert.deepEqual(read({}).edits, [assign(3, 30)])
    await keepNavalScenario(repository, scope, updated, [], objects)
    assert.deepEqual(navalBudget(repository, scope, size), { count: 0, bytes: 0 })
  })
  if (!fs.existsSync(INTERIM.file)) {
    console.log(`SKIP naval scenario save checksum: missing ${INTERIM.file}`)
    console.log(`${passed} of ${total} checks passed`)

    return
  }
  await check('the Shogunate root vacancy, functioning HQ choices and save checksum', async () => {
    const digest = () => createHash('sha256').update(fs.readFileSync(INTERIM.file)).digest('hex')
    const before = digest()
    const ids = { GameID: INTERIM.gameId, RaceID: INTERIM.raceId }
    const db = new Database(INTERIM.file, { readonly: true })
    const database = { query: async (sql, options) => [options ? db.query(sql).all({ ':GameID': options.replacements.GameID, ':RaceID': options.replacements.RaceID }) : db.query(sql).all()] }

    try {
      const review = await loadNavalReview(database, ids, await loadNavalHierarchy(database, ids))
      const hosts = await loadNavalHosts(database, ids)
      const result = planNavalScenario(review, [assign(1345, 620687)], navalObjects(review, hosts))

      // This specimen has no damaged bridges. Count its flag-bridge classes' ships and populations with an active installation independently.
      const ships = db.query('select ShipID from FCT_Ship where RaceID = ? and ShipClassID in (select ShipClassID from FCT_ShipClass where FlagBridge > 0) order by ShipID').all(ids.RaceID)
      const populations = db.query('select PopulationID from FCT_Population where RaceID = ? and PopulationID in (select PopID from FCT_PopulationInstallations i join DIM_PlanetaryInstallation d on d.PlanetaryInstallationID = i.PlanetaryInstallationID where i.Amount * d.NavalHeadquartersValue > 0) order by PopulationID').all(ids.RaceID)

      assert.deepEqual(hosts.ships.map(({ id }) => id).sort((a, b) => a - b), ships.map(({ ShipID }) => ShipID))
      assert.deepEqual(hosts.populations.map(({ id }) => id).sort((a, b) => a - b), populations.map(({ PopulationID }) => PopulationID))
      assert.equal(review.commands.get(1345).standing, 'vacant')
      assert.equal(result.review.commands.get(1345).standing, 'effective')
      assert.equal(result.fleets.filter(({ after }) => after.links.at(-1) === 1345).length, 142)
      assert.equal(navalChecklist(result.actions).trim().split('\n').length, 1)
    } finally {
      db.close()
    }
    assert.equal(digest(), before)
  })
  console.log(`${passed} of ${total} checks passed`)
}

main().catch((error) => {
  console.error(error)
  process.exitCode = 1
})
