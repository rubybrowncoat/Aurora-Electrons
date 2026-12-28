// Hand-worked two-project schedules plus an independent read of idle resources in the played save. No save writes.
const fs = require('fs')
const { Database } = require('bun:sqlite')
const assert = require('./lib/bounded-assert')
const { PLAYED } = require('./lib/fixtures')
const { loadUtilities } = require('./lib/utilities')

const project = { ProjectID: 1, PopulationID: 30, PopName: 'A', Name: 'Drive', TechID: 101, FieldID: 1, ResearchPointsRequired: 800, Facilities: 2, CommanderID: 11, ScientistName: 'Lin', ScientistField: 1, ScientistServing: 1, ScientistGraduationAge: 20, ScientistCareerStart: 0, ScientistHealth: 4, ResearchBonus: 1.25, MaxLabs: 4, ResearchRateModifier: 1, ResearchBase: 100, EconomicProdModifier: 1, Efficiency: 1, RadiationLevel: 0, UnrestPoints: 0, ProductionMod: 1, ResearchSpeed: 100, NPR: 0, Populated: true, Pause: 0 }
const second = { ...project, ProjectID: 2, TechID: 102, Name: 'Reactor', CommanderID: 12, ScientistName: 'Hale', Pause: 1 }
const queued = { CurrentProjectID: 1, ResearchOrder: 1, PopulationID: 30, TechID: 103, Name: 'Hull', FieldID: 2, DevelopCost: 500 }
const scientist = { CommanderID: 13, Name: 'Rao', ResSpecID: 2, ResearchBonus: 1.25, MaxLabs: 3, CareerStart: 10, GraduationAge: 20, HealthRisk: 2 }
const noResearch = { value: false }
const successor = { successorId: 13, after: 1 }
const data = ({ first = {}, other = {}, reserve = {}, prerequisites = [], ...changes } = {}) => ({
  research: {
    graph: { techs: new Map([101, 102, 103].map((id) => [id, { id, raceId: 0, prerequisites: id === 101 ? prerequisites : [] }])) },
    state: { researched: new Set(), paused: new Map([[103, 100]]) },
    game: { GameTime: 315360000 },
  },
  projects: [{ ...project, ...first }, { ...second, ...other }],
  scientists: [{ ...scientist, ...reserve }],
  labs: [{ PopulationID: 30, Labs: 5 }, { PopulationID: 31, Labs: 1 }],
  constructs: [],
  queue: [queued],
  noResearch,
  ...changes,
})

const main = async () => {
  const loaded = await loadUtilities(['research-allocation', 'scenario-records'], { stubs: { 'electron-store': 'export default class {}', dayjs: 'export default { extend() {} }', 'dayjs/plugin/utc.js': 'export default {}', romanum: 'export default {}' } })
  const { allocationContext, allocationSchedule, allocationRate, loadAllocationOptions, registerResearchAllocations, saveAllocation, readAllocations } = loaded['research-allocation']
  const { createAdapterRegistry, createRepository } = loaded['scenario-records']
  let passed = 0
  let total = 0
  const check = async (label, run) => {
    total += 1
    try {
      await run()
      passed += 1
    } catch (error) {
      console.error(label, error)
      process.exitCode = 1
    }
  }
  const calculate = (first = {}, other = {}, changes = {}) => {
    const context = allocationContext(data(changes))

    return allocationSchedule(context, [{ ...context.assignments[0], ...first }, { ...context.assignments[1], ...other }])
  }

  await check('A reserved scientist makes no RP before the handover', () => {
    const { rows, assigned } = calculate(successor)
    const [active, follow] = rows[0].stages

    // Lin earns 400 in one year. Rao earns the remaining 400 at 250/year, then the queued 400 at 400/year.
    assert.equal(active.leadRP, 400)
    assert.equal(active.uninterrupted, 2)
    assert.equal(active.years, 2.6)
    assert.equal(follow.years, 3.6)
    assert.equal(follow.uninterrupted, 3.6)
    assert.equal(assigned, 4)
    assert.equal(rows[1].stages[0].years, null)
    assert.equal(rows[0].lead.age, 30)
    assert.equal(rows[0].successor.HealthRisk, 2)
  })
  await check('A handover inside the queue uses the new field and saved RP', () => {
    const [first, follow] = calculate({ ...successor, after: 3 }).rows[0].stages

    assert.equal(first.years, 2)
    assert.equal(follow.leadRP, 250)
    assert.equal(follow.years, 3.375)
    assert.equal(follow.first.multiplier, 1.25)
    assert.equal(follow.next.multiplier, 2)
  })
  await check('Same field, off field and changed successor give distinct estimates', () => {
    const options = { scientists: [scientist], colonies: [{ ...project, IdleLabs: 2 }], constructs: [], noResearch }
    const choice = { populationId: 30, scientistId: 13, labs: 2, fieldId: 1 }

    assert.equal(allocationRate(options, choice).rate, 250)
    assert.equal(allocationRate(options, { ...choice, fieldId: 2 }).rate, 400)
    assert.equal(allocationRate(options, { ...choice, labs: 3 }).rate, null)
    assert.equal(allocationRate(options, { ...choice, scientistId: 11 }).rate, null)
    assert.equal(calculate(successor, {}, { reserve: { ResSpecID: 1 } }).rows[0].stages[0].years, 2)
    assert.equal(calculate({ ...successor, after: 0 }).rows[0].stages[0].years, 3.2)
  })
  await check('Local and race bonuses multiply only in the matching field', () => {
    const [active, follow] = calculate({}, {}, { first: { LocalConstructField: 1, LocalConstructBonus: 2 }, constructs: [{ FieldID: 1, ResearchBonus: 2 }] }).rows[0].stages

    assert.equal(active.first.rate, 880)
    assert.equal(active.local, 2)
    assert.equal(active.racial, 1.1)
    assert.equal(follow.first.rate, 250)
  })
  await check('A paused lead, a second reservation or a self-reservation blocks the plan', () => {
    for (const [first, other] of [[{ scientistId: 12 }, {}], [successor, successor], [{ ...successor, successorId: 12 }, {}], [{ ...successor, successorId: 11 }, {}]]) {
      const plan = calculate(first, other)

      assert.equal(plan.valid, false)
      assert.equal(plan.rows[0].stages[0].years, null)
    }
    assert.equal(calculate({ scientistId: 12 }, { scientistId: 11 }).valid, true)
  })
  await check('A lead and a successor must each be able to run all labs', () => {
    assert.equal(calculate({ labs: 3 }, {}, { first: { MaxLabs: 2 } }).valid, false)
    assert.equal(calculate(successor, {}, { reserve: { MaxLabs: 1 } }).valid, false)
    assert.equal(calculate({ labs: 1.5 }).valid, false)
    assert.equal(calculate({ labs: 0 }).valid, false)
  })
  await check('Idle labs on a different colony do not cover a local shortage', () => {
    assert.equal(calculate({ labs: 4 }).valid, false)
    assert.equal(calculate({ labs: 4 }, { labs: 1 }).valid, true)
    assert.equal(calculate({ labs: 4 }, { labs: 3 }).valid, false)
    assert.equal(calculate({}, {}, { labs: [] }).valid, false)
  })
  await check('An exact completion uses no successor RP until the queue', () => {
    const changes = { first: { ResearchPointsRequired: 116 }, reserve: { ResearchBonus: null } }
    const [active, follow] = calculate({ ...successor, after: 0.29 }, {}, changes).rows[0].stages

    assert.equal(active.years, 0.29)
    assert.equal(active.leadRP, 116)
    assert.equal(active.handover, false)
    assert.equal(follow.years, null)
    assert.equal(calculate({ ...successor, after: 0.28 }, {}, changes).rows[0].stages[0].years, null)
  })
  await check('Queue boundaries reject rounding residues without hiding a real handover', () => {
    const changes = { first: { ResearchPointsRequired: 40 }, queue: [{ ...queued, DevelopCost: 150 }], reserve: { ResearchBonus: null } }
    const queueAt = (after, setup = changes) => calculate({ ...successor, after }, {}, setup).rows[0].stages[1]
    const ending = queueAt(0.3)

    // 40 / 400 + (150 - 100) / 250 = 0.3 years. No RP should depend on the unknown successor.
    assert.equal(ending.handover, false)
    assert.equal(ending.leadRP, 50)
    assert.ok(Math.abs(ending.years - 0.3) <= Number.EPSILON * 0.3)
    assert.equal(queueAt(0.3 - 1e-14).years, null)

    // A handover at 120 / 400 starts the queue entirely under the successor.
    const start = { first: { ResearchPointsRequired: 120 } }

    assert.equal(queueAt(0.1 + 0.2, start).leadRP, 0)
    assert.ok(queueAt(0.3 + 1e-14, start).leadRP > 0)
  })
  await check('An unresolved non-neutral construct at another colony affects every potential field', () => {
    const constructs = [{ PopulationID: 31, FieldID: null, ResearchBonus: 2 }]
    const [active, follow] = calculate({}, {}, { constructs }).rows[0].stages

    assert.equal(active.racial, null)
    assert.equal(active.years, null)
    assert.equal(follow.first.rate, null)
    assert.equal(allocationRate({ scientists: [scientist], colonies: [{ ...project, IdleLabs: 2 }], constructs, noResearch }, { populationId: 30, scientistId: 13, labs: 2, fieldId: 2 }).rate, null)
    assert.equal(calculate({}, {}, { constructs: [{ PopulationID: 31, FieldID: null, ResearchBonus: 1 }] }).rows[0].stages[0].years, 2)
  })
  await check('Missing inputs and restart prerequisites prevent precise timing', () => {
    for (const changes of [{ first: { Efficiency: null } }, { first: { LocalConstructField: 1, LocalConstructBonus: null } }, { constructs: [{ FieldID: 1, ResearchBonus: null }] }, { reserve: { ResearchBonus: null } }, { reserve: { ResSpecID: null } }, { first: { Populated: null } }, { noResearch: { value: null } }, { prerequisites: [404] }]) {
      const [active, follow] = calculate(successor, {}, changes).rows[0].stages

      assert.equal(active.years, null)
      assert.equal(follow.years, null)
    }
  })
  await check('Scenario records reject stale links and rewound or foreign scopes', async () => {
    const adapters = createAdapterRegistry()
    let file = {}
    const storage = { open: () => ({ get store() { return file }, update(change) { file = change(file) } }) }

    registerResearchAllocations(adapters.register)
    const repository = createRepository({ storage, adapters })
    const scope = { campaignId: 'a', branchId: 'b', RaceID: 5, gameTime: 10 }
    const context = allocationContext(data())
    const plan = calculate(successor)

    await saveAllocation(repository, scope, context, plan, 'Change lead')
    const read = (updates, changes) => readAllocations(repository, { ...scope, ...updates }, allocationContext(data(changes)))

    assert.equal(read()[0].assignments[0].successorId, 13)
    assert.equal(read({ gameTime: 9 })[0].assignments, null)
    assert.deepEqual(read({ RaceID: 6 }), [])
    assert.deepEqual(read({ branchId: 'c' }), [])
    const added = { ...project, ProjectID: 3, TechID: 104, CommanderID: 14, ScientistName: 'Gray', Facilities: 1 }

    assert.equal(read({}, { projects: [project, second, added] })[0].assignments, null)
    assert.equal(read({}, { projects: [second, project] })[0].assignments[0].successorId, 13)
    assert.equal(allocationSchedule(context, [{ ...context.assignments[0], labs: 3 }]).assigned, 5)
    for (const changes of [{ reserve: { CareerStart: 11 } }, { first: { TechID: 110 } }, { queue: [] }, { scientists: [] }]) assert.equal(read({}, changes)[0].assignments, null)
    await assert.rejects(saveAllocation(repository, scope, context, calculate(), 'Change lead'))
    await assert.rejects(saveAllocation(repository, scope, context, calculate({ scientistId: 12 }), 'Conflict'))
    assert.equal(read().length, 1)
  })
  const compareSave = async () => {
    const db = new Database(PLAYED.file, { readonly: true })
    const GameID = PLAYED.gameId
    const RaceID = PLAYED.raceId

    try {
      const options = await loadAllocationOptions({ query: async (sql) => [db.query(sql).all()] }, { GameID, RaceID })
      const idle = db.query('select CommanderID from FCT_Commander where GameID = ? and RaceID = ? and CommanderType = 3 and CommandType = 0 and RetireStatus = 0 and Prisoner = 0 and Deceased = 0 order by CommanderID').all(GameID, RaceID)
      const capacity = new Map()

      for (const { id, amount, weight } of db.query('select p.PopulationID as id, i.Amount as amount, d.ResearchValue as weight from FCT_Population p join FCT_PopulationInstallations i on p.PopulationID = i.PopID join DIM_PlanetaryInstallation d on d.PlanetaryInstallationID = i.PlanetaryInstallationID where p.GameID = ? and p.RaceID = ? and d.ResearchValue > 0').all(GameID, RaceID)) capacity.set(id, (capacity.get(id) || 0) + amount * weight)
      for (const { PopulationID, Facilities } of db.query('select PopulationID, Facilities from FCT_ResearchProject where GameID = ? and RaceID = ?').all(GameID, RaceID)) capacity.set(PopulationID, capacity.get(PopulationID) - Facilities)
      assert.deepEqual(options.scientists.map((row) => row.CommanderID).sort((a, b) => a - b), idle.map((row) => row.CommanderID))
      assert.deepEqual(new Map(options.colonies.map((row) => [row.PopulationID, row.IdleLabs])), new Map([...capacity].map(([key, value]) => [key, Math.max(0, Math.trunc(value))])))
    } finally {
      db.close()
    }
  }

  if (!fs.existsSync(PLAYED.file)) console.log(`SKIP missing ${PLAYED.file}`)
  else await check('Idle scientists and remaining lab capacity agree with the played save', compareSave)
  console.log(`${passed} of ${total} checks passed`)
}

main().catch((error) => {
  console.error(error)
  process.exitCode = 1
})
