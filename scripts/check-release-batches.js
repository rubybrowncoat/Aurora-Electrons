/*
  Checks the modernization batches that wait for research (src/renderer/utilities/release-batches.js and the Batches view of the Shipyards page): the four states on cases worked by hand, the records through a rewind, a deletion and a refused write, and the technologies, components and fleet of a played save against its own rows, read-only.

  bun scripts/check-release-batches.js

  The hand-worked colony builds 1,000 BP a year at the reference size, so a naval yard of 5,000 t finishes 100 BP of a 5,000 t hull in 36.5 days. The refit from Old to New adds one part of 200 BP at the same size: 200 x 1.2 = 240 BP.
*/
const fs = require('fs')
const path = require('path')
const { Database } = require('bun:sqlite')
const assert = require('./lib/bounded-assert')
const { PLAYED_D2_1 } = require('./lib/fixtures')
const { instantiate, loadModules } = require('./lib/page-loader')

const root = path.resolve(__dirname, '..')
// One save with projects, a queue, a design in development and prototypes, and one with two designs in development.
const SAVES = [{ file: 'saves/AuroraDB-330-thexruler-terraforming.db', game: 161, race: 909 }, { file: PLAYED_D2_1.file, game: PLAYED_D2_1.gameId, race: PLAYED_D2_1.raceId }]
const requireOf = (specifier) => `import { createRequire } from 'node:module'\nexport default createRequire(${JSON.stringify(path.join(root, 'package.json'))})(${JSON.stringify(specifier)})`
const STUBS = {
  'electron-store': 'export default class Config { get store() { return {} } set store(value) {} update(change) { this.store = change(this.store) } }',
  dayjs: requireOf('dayjs'),
  'dayjs/plugin/utc.js': requireOf('dayjs/plugin/utc.js'),
  romanum: 'export default { toNumeral: String }',
}
const VIEW = 'components/shipyards/ReleaseBatches'

let checks = 0
let failures = 0

const check = async (name, test) => {
  checks++

  try {
    await test()
    console.log(`PASS  ${name}`)
  } catch (error) {
    failures++
    console.log(`FAIL  ${name}  [${error.message}]`)
  }
}

const near = (actual, expected) => assert.ok(typeof actual === 'number' && Math.abs(actual - expected) <= 1e-6 * Math.max(1, Math.abs(expected)), `${actual}, expected ${expected}`)

// ---- By hand -----------------------------------------------------------------------------------------------------------

const techRow = (id, extra = {}) => ({ TechSystemID: id, GameID: 0, Name: `T${id}`, DevelopCost: 100, TechTypeID: 40, FieldID: 1, RaceID: 0, Prerequisite1: 0, Prerequisite2: 0, AdditionalInfo: id, AdditionalInfo2: 0, ...extra })
// T1 and T2 are researched, T3 is running, T4 queued, T5 needs T3, T6 can only be found, T7 is a researched production rate, T8 a researched limit of the designer, T9 a researched technology of a component in development.
const CATALOGUE = [1, 2, 3, 4, 5, 6, 7, 8, 9].map((id) => techRow(id, { 5: { Prerequisite1: 3 }, 6: { RuinOnly: 1 }, 7: { TechTypeID: 25 }, 8: { TechTypeID: 214 } }[id]))

const handWorld = (m) => {
  const { batchEvaluator } = m['utilities/release-batches']
  const { buildTechGraph, evaluateResearch, researchState } = m['utilities/research']
  const { shipyardOperations } = m['utilities/shipyard-growth']
  const minerals = Object.fromEntries(m['utilities/minerals'].MINERALS.map(({ name }) => [name, 10000]))
  const part = (id, name, cost) => [id, { id, name, typeId: 1, cost, minerals }]
  const components = Object.fromEntries([part(1, 'Frame', 300), part(2, 'New drive', 200), part(3, 'Old drive', 150), part(4, 'Rivet', 1)])
  const cls = (id, name, sizeHS, counts, extra = {}) => ({ id, name, sizeHS, cost: 500, counts, commercial: false, obsolete: false, shippingLine: false, otherRace: false, prototype: false, ...extra })
  const classes = [
    cls(1, 'Old', 100, { 1: 1, 3: 1 }),
    cls(2, 'New', 100, { 1: 1, 2: 1 }),
    cls(3, 'Prototype', 100, { 1: 1, 2: 1 }, { prototype: true }),
    cls(4, 'Stripped', 100, { 1: 1 }),
    cls(5, 'Giant', 200, { 1: 1, 2: 1 }),
    cls(6, 'Small', 80, { 1: 1 }),
    cls(7, 'Middle', 96, { 1: 1, 4: 1 }),
    cls(8, 'Wide', 110, { 1: 1, 3: 1 }),
  ]
  const graph = buildTechGraph(CATALOGUE)
  const state = researchState({ raceId: 7, researched: [1, 2, 7, 8, 9], projects: [{ TechID: 3, ResearchPointsRequired: 25, Pause: 0 }], queued: [4] })
  const research = { graph, state, info: evaluateResearch(graph, state) }
  const roles = { 7: 'none', 8: 'unknown' }
  const data = { research, usersOf: new Map([[1, [{ id: 2, name: 'New drive', use: 'ready' }]], [9, [{ id: 90, name: 'Prototype drive', use: 'prototype' }]]]), prototypes: new Set(), roleOf: ({ id }) => roles[id] || 'input' }
  const yard = (extra = {}) => ({ id: 7, populationId: 9, colony: 'Earth', name: 'Yard', type: 1, slipways: 1, capacity: 5000, tooledId: 2, retoolId: null, taskType: 0, requiredBP: 0, completedBP: 0, paused: false, capacityTarget: 0, shipBased: false, taskRows: [], ...extra, tasks: (extra.taskRows || []).length })
  const classById = Object.fromEntries(classes.map((item) => [item.id, item]))
  const batch = ({ techs = [1], source = 1, target = 2, ships = 1, links = {}, issues = [] } = {}) => ({ techs: techs.map((id) => ({ id, name: `T${id}`, link: links[`tech ${id}`] || 'linked' })), source: { id: source, name: classById[source].name, link: links.source || 'linked' }, target: target && { id: target, name: classById[target].name, link: links.target || 'linked' }, ships, issues })
  const inputs = (yards, extra = {}) => ({ data, shipCounts: { 1: 5, 8: 2 }, yards, components, context: { classesById: classById, components, cache: new Map() }, parents: new Map(), colonies: { 9: { stock: {}, minerals } }, researched: { 1: 1, 2: 1, 3: 1, 4: 1 }, modifiersOf: { 9: { ShipyardBuildRate: 1000, ShipyardOperations: 1, MinConstructionPeriod: 432000 } }, operations: shipyardOperations([{ multiplier: 1 }]), ...extra })
  const run = (what, { yards = [yard()], ...extra } = {}) => batchEvaluator(inputs(yards, extra))(batch(what))

  return { run, yard, batch, inputs, data, graph, classes, classById }
}

const states = ({ technology, components, refit, yard }) => [technology.state, components.state, refit.state, yard.state]

const worked = async (m, world) => {
  const { run, yard, data } = world
  const { valueOrNull, isAvailable } = m['utilities/provenance']
  const { techStatusOf } = m['utilities/release-batches']
  const task = { id: 1, taskType: 0, classId: 2, className: 'New', refitId: null, name: 'Ship', totalBP: 500, completedBP: 400, remaining: 100, hulls: 1, paused: false, size: 100, commercial: false, targetSize: null, targetCommercial: null }

  await check('met: a researched technology fitted to the target, a refit of 240 BP and a free slipway leave only the order', () => {
    const batch = run()

    assert.deepEqual([states(batch), batch.next.kind, batch.technology.time], [['ready', 'fitted', 'legal', 'now'], 'order', null])
    near(valueOrNull(batch.refit.cost), 240)
  })
  await check('technology: one researched, one running and one queued are 1 of 3, named as such, and the running one comes next', () => {
    const { technology, items, next } = run({ techs: [1, 4, 3] })

    assert.deepEqual([technology.state, technology.done, technology.total, items.map(({ status }) => status), next.kind, next.item.id, next.more], ['waiting', 1, 3, ['done', 'queued', 'active'], 'technology', 3, 1])
  })
  await check('technology: running or queued alone is never ready, and neither changes the other three states', () => {
    for (const id of [3, 4]) assert.deepEqual(states(run({ techs: [1, id] })), ['waiting', 'pending', 'legal', 'now'])
  })
  await check('technology: a locked one names what it needs, its 100 RP and the 25 left on the running prerequisite are 125, and one out of reach blocks', () => {
    const locked = run({ techs: [5] })

    assert.deepEqual([locked.items[0].status, locked.items[0].missing, locked.technology.remaining, run({ techs: [3, 6] }).technology.state, run({ techs: [3, 6] }).next.item.id], ['locked', ['T3'], 125, 'blocked', 6])
  })
  await check('technology: the time is unavailable with a reason while anything is open, whatever the queue holds', () => {
    for (const techs of [[3], [4], [5]]) {
      const { time } = run({ techs }).technology

      assert.deepEqual([isAvailable(time), time.inputs.missing.length], [false, 1])
    }
  })
  await check('components: research done with no component waits for a component review and is never fitted', () => {
    const batch = run({ techs: [1, 2] })

    assert.deepEqual([states(batch), batch.next.kind, batch.next.item.id], [['ready', 'pending', 'legal', 'now'], 'component', 2])
  })
  await check('components: a component that uses the technology but is not on the target class is designed, not fitted', () => {
    const batch = run({ source: 8, target: 7 })

    assert.deepEqual([batch.components.state, batch.items[0].component.parts.map(({ id }) => id), batch.next.kind], ['designed', [2], 'fit'])
  })
  await check('components: a prototype alone is in development, also when the target mounts it', () => {
    const { classById } = world
    const context = { classesById: { ...classById, 2: { ...classById[2], counts: { ...classById[2].counts, 90: 1 } } }, components: world.inputs([]).components, cache: new Map() }

    assert.deepEqual([run({ techs: [9] }).components.state, run({ techs: [9] }, { context, components: { ...context.components, 90: { ...context.components[2], id: 90 } } }).components.state], ['development', 'development'])
  })
  await check('components: a production rate has none to wait for, and a limit of the designer is unknown, which is said last', () => {
    const limit = run({ techs: [1, 8] })

    assert.deepEqual([run({ techs: [7] }).components.state, run({ techs: [7] }).next.kind, limit.components.state, limit.next.kind], ['unneeded', 'order', 'unknown', 'check'])
  })
  await check('refit: no target class leaves refit and yard unset and asks for one once the components exist', () => {
    const batch = run({ target: null })

    assert.deepEqual([states(batch), batch.next.kind], [['ready', 'designed', 'unset', 'unset'], 'target'])
  })
  await check('refit: a prototype target, a refit that costs nothing and a target twice the size are not legal, each with a reason', () => {
    const free = run({ target: 4 }, { yards: [yard({ tooledId: 4 })] })
    const giant = run({ target: 5 }, { yards: [yard({ tooledId: 5, capacity: 20000 })] })

    for (const { refit } of [run({ target: 3 }), free, giant]) assert.deepEqual([refit.state, refit.reasons.length > 0], ['illegal', true])
    assert.equal(giant.yard.state, 'blocked')
    // A commercial yard refuses both classes for their kind as well. The size band is what stands in the way at the naval one, so it is named first.
    assert.equal(run({ target: 5 }, { yards: [yard({ id: 1, type: 2, tooledId: 5, capacity: 20000 }), yard({ tooledId: 5, capacity: 20000 })] }).refit.reasons[0], giant.refit.reasons[0])
  })
  await check('refit: with no shipyard the cost stands, the legality is unknown and the yard says there is none', () => {
    const batch = run({}, { yards: [] })

    near(valueOrNull(batch.refit.cost), 240)
    assert.deepEqual(states(batch).slice(2), ['unknown', 'none'])
  })
  await check('refit: a commercial yard refuses a military class, but the refit stays legal while a naval yard takes it, whatever its size', () => {
    const batch = run({}, { yards: [yard({ id: 1, type: 2 }), yard({ id: 2, capacity: 1000, tooledId: null })] })
    // A tooled yard takes its class whatever the size, but the ships to refit do not fit in it.
    const tooled = run({}, { yards: [yard({ capacity: 1000 })] })

    assert.deepEqual([batch.refit.state, batch.yard.state, batch.yard.yard.id], ['legal', 'dated', 2])
    assert.deepEqual([tooled.refit.state, tooled.yard.state, tooled.yard.reasons.length], ['legal', 'blocked', 1])
  })
  await check('refit: an unknown cost of an added part is unknown, never legal or 0', () => {
    const { components } = world.inputs([])
    const priceless = { ...components, 2: { ...components[2], cost: null } }
    const batch = run({}, { components: priceless, context: { classesById: world.classById, components: priceless, cache: new Map() } })

    assert.deepEqual([batch.refit.state, valueOrNull(batch.refit.cost), batch.refit.missing.length > 0], ['unknown', null, true])
  })
  await check('yard: a busy slipway frees after 36.5 days', () => {
    const batch = run({}, { yards: [yard({ taskRows: [task] })] })

    assert.deepEqual([batch.yard.state, batch.next.kind], ['dated', 'yard'])
    near(valueOrNull(batch.yard.start), 36.5)
  })
  await check('yard: an activity outside the rules leaves the yard unknown and names the gap, with the refit still legal', () => {
    const batch = run({}, { yards: [yard({ taskType: 12 })] })

    assert.deepEqual([states(batch), batch.yard.start, batch.yard.missing.length > 0, batch.next.kind], [['ready', 'fitted', 'legal', 'undated'], null, true, 'yard'])
  })
  await check('yard: a yard that builds the target today but takes the source only after a retool has no known day', () => {
    const batch = run({ source: 8, target: 7 }, { yards: [yard({ tooledId: 6, capacity: 6000 })] })

    assert.deepEqual([batch.refit.state, batch.yard.state], ['legal', 'undated'])
  })
  await check('yard: a source larger than the yard is refused though the target fits', () => {
    const batch = run({ source: 8, target: 2 })

    assert.deepEqual([batch.yard.state, batch.yard.reasons.length > 0], ['blocked', true])
  })
  await check('light yard: one that cannot hold the target neither allows nor refuses the refit, beside a full-size yard or alone, and one that holds both classes allows it', () => {
    const light = (capacity) => yard({ id: 8, type: 4, capacity, tooledId: null })
    const beside = run({ target: 5 }, { yards: [yard({ tooledId: 5, capacity: 20000 }), light(1000)] })
    const alone = run({}, { yards: [light(1000)] })
    const roomy = run({}, { yards: [light(5000)] })

    assert.deepEqual([[beside.refit.state, beside.yard.state], [alone.refit.state, alone.yard.state], [roomy.refit.state, roomy.yard.state]], [['illegal', 'blocked'], ['unknown', 'blocked'], ['legal', 'now']])
  })
  await check('yard work: a retool, more capacity or an assignment nobody ordered is the next step, not a slipway date', () => {
    const steps = [yard({ tooledId: 6 }), yard({ tooledId: null, capacity: 1000 }), yard({ tooledId: null }), yard({ taskRows: [task] })].map((one) => run({}, { yards: [one] })).map(({ next, turn, yard: { state, step } }) => [next.kind, turn, state, step])

    assert.deepEqual([steps[0], steps[1].slice(0, 3), ['capacity', 'continual'].includes(steps[1][3]), steps[2], steps[3]], [['yard', 'act', 'dated', 'retool'], ['yard', 'act', 'dated'], true, ['yard', 'act', 'now', 'assign'], ['yard', 'waiting', 'dated', null]])
  })
  await check('yard work: what the save cannot tell of the components is checked before any work is ordered, and a yard with no known way comes before both', () => {
    const steps = [yard({ tooledId: 6 }), yard({ tooledId: null }), yard({ taskType: 12 })].map((one) => run({ techs: [8] }, { yards: [one] })).map(({ next, turn }) => [next.kind, turn])

    assert.deepEqual(steps, [['check', 'unknown'], ['check', 'unknown'], ['yard', 'unknown']])
  })
  await check('yard work: of two yards free on the same day, the one with nothing to order is named', () => {
    const batch = run({}, { yards: [yard({ id: 1, tooledId: null, slipways: 2 }), yard({ id: 2 })] })

    assert.deepEqual([batch.yard.yard.id, batch.yard.step, batch.next.kind], [2, null, 'order'])
  })
  await check('reasons: a yard that refuses both classes for the same thing says it once', () => {
    const batch = run({}, { yards: [yard({ type: 2 })] })

    assert.deepEqual([batch.refit.state, batch.refit.reasons.length], ['illegal', 1])
    // An untooled commercial yard refuses the kind of both classes, a naval one the size of the source alone: that one is named first, whatever the order of the yards.
    const naval = yard({ tooledId: 5, capacity: 20000 })
    const mixed = run({ target: 5 }, { yards: [yard({ id: 1, type: 2, tooledId: null, capacity: 20000 }), naval] })

    assert.equal(mixed.refit.reasons[0], run({ target: 5 }, { yards: [naval] }).refit.reasons[0])
  })
  await check('running upgrade: a source that fits once it ends waits for its day, a paused one leaves no day and one too small is refused', () => {
    const upgrade = (extra) => yard({ capacity: 4000, taskType: 3, requiredBP: 100, ...extra })
    const running = run({}, { yards: [upgrade()] })

    // A naval yard of 4,000 t works at 1 + (4,000 / 5,000 - 1) / 2 = 0.9 of the colony's 1,000 BP a year, so 100 BP take 100 / 900 of 365 days.
    near(valueOrNull(running.yard.start), 365 / 9)
    assert.deepEqual([running.yard.state, running.yard.waits, running.yard.step], ['dated', true, null])
    assert.deepEqual([run({}, { yards: [upgrade({ paused: true })] }).yard.state, run({}, { yards: [upgrade({ capacity: 3000 })] }).yard.state], ['undated', 'blocked'])
  })
  await check('alien parts: only those the refit adds are asked of the colony\'s stock, and an unread stock is unknown', () => {
    const { colonies } = world.inputs([])
    const at = (researched, stock) => run({}, { researched: { 1: 1, 2: 1, 3: 1, ...researched }, colonies: { 9: { ...colonies[9], stock } } }).yard.state

    assert.deepEqual([at({ 1: 0 }, {}), at({ 2: 0 }, {}), at({ 2: 0 }, { 2: 1 }), at({ 2: 0 }, null), at({ 2: null }, {})], ['now', 'blocked', 'now', 'undated', 'undated'])
    // One of the alien part is aboard already and the target mounts three, so the refit needs two.
    const { components } = world.inputs([])
    const context = { classesById: { ...world.classById, 1: { ...world.classById[1], counts: { 1: 1, 2: 1 } }, 2: { ...world.classById[2], counts: { 1: 1, 2: 3 } } }, components, cache: new Map() }

    assert.deepEqual([1, 2].map((held) => run({}, { context, researched: { 1: 1, 2: 0 }, colonies: { 9: { ...colonies[9], stock: { 2: held } } } }).yard.state), ['blocked', 'now'])
  })
  await check('turn: a step to take is act, a running project waits, a paused one does not, no shipyard blocks on the yard and a gap is unknown', () => {
    const paused = { ...data, research: { ...data.research, state: { ...data.research.state, pausedProjects: new Set([3]) } } }
    const turns = [run(), run({ techs: [3] }), run({ techs: [3] }, { data: paused }), run({ techs: [6] }), run({ techs: [2] }), run({ target: 3 }), run({}, { yards: [] }), run({}, { yards: [yard({ taskType: 12 })] }), run({ techs: [8] })].map(({ turn, next }) => [next.kind, turn])

    assert.deepEqual(turns, [['order', 'act'], ['technology', 'waiting'], ['technology', 'act'], ['technology', 'blocked'], ['component', 'act'], ['refit', 'blocked'], ['yard', 'blocked'], ['yard', 'unknown'], ['check', 'unknown']])
  })
  await check('components: an obsolete design still counts and is marked, and a count the save does not give is unknown', () => {
    const old = { ...data, usersOf: new Map([[1, [{ id: 2, name: 'New drive', use: 'ready', obsolete: true }]]]) }
    const { components } = world.inputs([])
    const context = { classesById: { ...world.classById, 2: { ...world.classById[2], counts: { 1: 1, 2: null } } }, components, cache: new Map() }
    const { state, parts } = run({ target: null }, { data: old }).items[0].component

    assert.deepEqual([state, parts[0].obsolete, run({}, { context }).components.state], ['designed', true, 'unknown'])
  })
  await check('fleet: a batch of 5 saved while 5 ships existed says it is larger once 3 exist, and none left is the next step', () => {
    const fleet = (count) => run({ ships: 5 }, { shipCounts: count ? { 1: count } : {} })

    assert.deepEqual([fleet(5).fleet, fleet(3).fleet, fleet(0).fleet, fleet(3).next.kind, fleet(0).next.kind], [{ wanted: 5, now: 5, short: false }, { wanted: 5, now: 3, short: true }, { wanted: 5, now: 0, short: true }, 'order', 'ships'])
  })
  await check('links: a deleted technology or class is not known, never met, and the review comes first', () => {
    const issue = [{ type: 'tech' }]
    const noTech = run({ techs: [1, 2], links: { 'tech 2': 'missing' }, issues: issue })
    const noClass = run({ links: { source: 'missing' }, issues: issue })

    assert.deepEqual([states(noTech), noTech.next.kind, states(noClass), noClass.fleet.now, noClass.next.kind], [['unresolved', 'unknown', 'legal', 'now'], 'review', ['ready', 'fitted', 'unresolved', 'unresolved'], null, 'review'])
  })
  await check('links: a technology whose link the record does not hold is unknown, not a step to take', () => {
    const batch = run({ techs: [1, 2], links: { 'tech 2': 'unknown' } })

    assert.deepEqual([batch.technology.state, batch.next.kind, batch.turn], ['unresolved', 'technology', 'unknown'])
  })
  await check('prototype: the development project of a design that is only a prototype is not researched', () => {
    const batch = run({}, { data: { ...data, prototypes: new Set([1]) } })

    const queued = run({}, { data: { ...data, prototypes: new Set([1]), research: { ...data.research, state: { ...data.research.state, queued: new Set([1]) } } } })

    assert.deepEqual([batch.technology.state, batch.items[0].status, batch.turn], ['waiting', 'prototype', 'act'])
    assert.deepEqual([queued.technology.state, queued.items[0].status, queued.turn, queued.technology.remaining], ['waiting', 'queued', 'waiting', null])
  })
  await check('prototype: the menu of technologies gives a prototype-only design the status its batch gives it, and a researched one stays done', () => {
    assert.deepEqual([techStatusOf({ ...data, prototypes: new Set([1]) }, 1), techStatusOf({ ...data, prototypes: new Set() }, 1)], ['prototype', 'done'])
  })
}

// ---- The records -------------------------------------------------------------------------------------------------------

const SCOPE = { campaignId: 'c1', RaceID: 7, branchId: 'b1', gameTime: 100 }

const recordWorld = (m) => {
  const { createAdapterRegistry, createRepository } = m['utilities/scenario-records']
  const files = new Map()
  const grant = { owner: true }
  const storage = {
    writable: async () => grant.owner,
    open: (id) => ({
      get store() {
        return structuredClone(files.get(id) || {})
      },
      update(change) {
        const next = change(this.store)

        files.set(id, next)

        return next
      },
    }),
  }
  const adapters = createAdapterRegistry()
  let moment = 0

  m['utilities/release-batches'].registerReleaseBatches(adapters.register)
  m['utilities/research-goals'].registerResearchGoals(adapters.register)

  return { repository: createRepository({ storage, adapters, now: () => ++moment }), grant }
}

const PAYLOAD = { name: 'Drive refit', techIds: [1, 3], sourceId: 1, targetId: 2, ships: 5 }

const records = async (m, { graph, classes }) => {
  const { deleteBatch, moveBatch, readBatches, saveBatch } = m['utilities/release-batches']
  const objects = (drop = [], rename = {}) => ({ techs: new Map([...graph.techs].filter(([id]) => !drop.includes(`tech ${id}`))), classes: new Map(classes.filter(({ id }) => !drop.includes(`class ${id}`)).map((item) => [item.id, rename[item.id] ? { ...item, name: rename[item.id] } : item])) })
  const all = objects()
  const linksIn = ({ techs, source, target }) => [...techs, source, target].map(({ link }) => link)

  await check('record: a batch comes back as it was kept, with every technology and class linked, on its race, campaign and branch only', async () => {
    const { repository } = recordWorld(m)
    const saved = await saveBatch(repository, SCOPE, all, { payload: PAYLOAD })
    const [entry] = readBatches(repository, SCOPE, all).entries

    assert.deepEqual([saved.ok, entry.name, entry.techs.map(({ id }) => id), entry.source.name, entry.target.name, entry.ships, entry.ahead, linksIn(entry)], [true, 'Drive refit', [1, 3], 'Old', 'New', 5, false, ['linked', 'linked', 'linked', 'linked']])
    for (const other of [{ RaceID: 8 }, { campaignId: 'c2' }, { branchId: 'b2' }]) assert.equal(readBatches(repository, { ...SCOPE, ...other }, all).entries.length, 0)
  })
  await check('record: a deleted technology or class reads as missing and a reused class ID as changed, and an unrelated edit keeps both', async () => {
    const { repository } = recordWorld(m)
    const gone = objects(['tech 3'], { 2: 'Another' })

    await saveBatch(repository, SCOPE, all, { payload: PAYLOAD })
    const [entry] = readBatches(repository, SCOPE, gone).entries

    assert.deepEqual([linksIn(entry), entry.issues.map(({ type, name, status, now }) => [type, name, status, now])], [['linked', 'missing', 'linked', 'changed'], [['tech', 'T3', 'missing', null], ['class', 'New', 'changed', 'Another']]])
    assert.equal((await saveBatch(repository, SCOPE, gone, { entry, payload: { ...PAYLOAD, ships: 4 } })).ok, true)
    const [edited] = readBatches(repository, SCOPE, gone).entries

    assert.deepEqual([edited.ships, linksIn(edited)], [4, ['linked', 'missing', 'linked', 'changed']])
    await saveBatch(repository, SCOPE, gone, { entry: edited, payload: { ...PAYLOAD, techIds: [1] }, accept: true })
    assert.deepEqual(readBatches(repository, SCOPE, gone).entries.map((item) => [linksIn(item), item.target.name]), [[['linked', 'linked', 'linked'], 'Another']])
    assert.equal((await saveBatch(repository, SCOPE, gone, { payload: PAYLOAD })).code, 'unknown-part')
  })
  await check('record: a redesign of the target under its name keeps the link, since the design is expected to change', async () => {
    const { repository } = recordWorld(m)

    await saveBatch(repository, SCOPE, all, { payload: PAYLOAD })
    assert.deepEqual(linksIn(readBatches(repository, SCOPE, { ...all, classes: new Map([...all.classes].map(([id, item]) => [id, { ...item, sizeHS: item.sizeHS + 5, cost: 900, counts: {} }])) }).entries[0]), ['linked', 'linked', 'linked', 'linked'])
  })
  await check('record: on a rewind to an earlier save the batch is ahead and stays, and is current again when moved or when the clock catches up', async () => {
    const { repository } = recordWorld(m)
    const earlier = { ...SCOPE, gameTime: 50 }

    await saveBatch(repository, SCOPE, all, { payload: PAYLOAD })
    const [entry] = readBatches(repository, earlier, all).entries

    assert.deepEqual([entry.ahead, readBatches(repository, SCOPE, all).entries[0].ahead], [true, false])
    assert.equal((await moveBatch(repository, earlier, entry)).ok, true)
    assert.equal(readBatches(repository, earlier, all).entries[0].ahead, false)
  })
  await check('record: another window\'s change is refused until it is overwritten, and a stale delete deletes nothing', async () => {
    const { repository } = recordWorld(m)

    await saveBatch(repository, SCOPE, all, { payload: PAYLOAD })
    const [entry] = readBatches(repository, SCOPE, all).entries

    await saveBatch(repository, SCOPE, all, { entry, payload: { ...PAYLOAD, ships: 2 } })
    assert.deepEqual([(await saveBatch(repository, SCOPE, all, { entry, payload: { ...PAYLOAD, ships: 9 } })).code, (await deleteBatch(repository, SCOPE, entry)).ok, readBatches(repository, SCOPE, all).entries[0].ships], ['revision-conflict', false, 2])
    await saveBatch(repository, SCOPE, all, { entry, payload: { ...PAYLOAD, ships: 9 }, overwrite: true })
    assert.equal(readBatches(repository, SCOPE, all).entries[0].ships, 9)
  })
  await check('record: no technology, the same class twice, no ships and part of a ship are refused', async () => {
    const { repository } = recordWorld(m)

    for (const wrong of [{ techIds: [] }, { targetId: 1 }, { ships: 0 }, { ships: 1.5 }, { name: ' ' }]) assert.equal((await saveBatch(repository, SCOPE, all, { payload: { ...PAYLOAD, ...wrong } })).code, 'invalid-batch')
    assert.equal(readBatches(repository, SCOPE, all).entries.length, 0)
  })
}

// ---- The view ------------------------------------------------------------------------------------------------------------

const view = async (m, world) => {
  const getters = { 'history/campaign': { campaignId: SCOPE.campaignId, branchId: SCOPE.branchId }, RaceID: SCOPE.RaceID, GameID: 1, GameTime: SCOPE.gameTime, StartYear: 2025, config: { get: (_key, fallback) => fallback } }
  const open = ({ repository, draft = null, gameTime = SCOPE.gameTime, yards = [world.yard()] }) => {
    const { modifiersOf, ...inputs } = world.inputs(yards)
    const emitted = []
    const vm = instantiate(m[VIEW].default, { $store: { getters: { ...getters, GameTime: gameTime } }, data: { ...inputs, modifiers: modifiersOf, classes: world.classes, savedClasses: world.classes, batchData: world.data, loadErrors: { batchData: null }, records: { repository, error: null }, draft }, emit: (...event) => emitted.push(event), nested: true })

    return { vm, emitted }
  }
  const DRAFT = { scopeKey: 'c1/b1/7', record: null, name: 'Drive refit', techIds: [1, 3], sourceId: 1, targetId: 2, ships: '5' }

  await check('view: a refused write keeps everything typed and says why; once the file is free the same draft is saved and closed', async () => {
    const { repository, grant } = recordWorld(m)
    const { vm, emitted } = open({ repository, draft: DRAFT })

    grant.owner = false
    await vm.save()
    assert.deepEqual([vm.refusal.code, emitted, vm.work, vm.batches.entries.length], ['not-owner', [], DRAFT, 0])
    grant.owner = true
    await vm.save()
    assert.deepEqual([vm.refusal, emitted, vm.batches.entries.map(({ name, ships }) => [name, ships])], [null, [['update:draft', null]], [['Drive refit', 5]]])
  })
  await check('view: a draft of another campaign, branch or race is not shown', () => assert.equal(open({ repository: recordWorld(m).repository, draft: { ...DRAFT, scopeKey: 'c1/b2/7' } }).vm.work, null))
  await check('view: a row has a label for each of the four states, and a batch from a later save has none', async () => {
    const { repository } = recordWorld(m)

    await open({ repository, draft: DRAFT }).vm.save()
    const [now] = open({ repository }).vm.rows
    const [later] = open({ repository, gameTime: 50 }).vm.rows

    assert.deepEqual([states(now.states), Object.values(now.view).map(({ label, icon }) => Boolean(label && icon)), later.states, later.view], [['waiting', 'pending', 'legal', 'now'], [true, true, true, true], null, null])
  })
  await check('view: a batch deleted elsewhere while it is edited is not saved again by itself, and is kept as a new one on request', async () => {
    const { repository } = recordWorld(m)

    await open({ repository, draft: DRAFT }).vm.save()
    const [entry] = open({ repository }).vm.batches.entries
    const { vm, emitted } = open({ repository, draft: { ...DRAFT, name: 'Edited', record: { uuid: entry.uuid, revision: entry.revision } } })

    assert.equal(vm.gone, false)
    await m['utilities/release-batches'].deleteBatch(repository, SCOPE, entry)
    vm.recordRevision += 1
    await vm.save()
    assert.deepEqual([vm.gone, emitted, vm.batches.entries.length], [true, [], 0])
    await vm.save({ asNew: true })
    assert.deepEqual([emitted, vm.batches.entries.map(({ name }) => name)], [[['update:draft', null]], ['Edited']])
  })
  await check('view: the draft of each branch survives storage whole, and what is no draft is dropped', () => {
    const { readBatchDrafts } = m['utilities/release-batches']
    const other = { ...DRAFT, scopeKey: 'c1/b2/7', name: 'Other branch' }
    const drafts = { [DRAFT.scopeKey]: DRAFT, [other.scopeKey]: other }

    assert.deepEqual(readBatchDrafts(JSON.parse(JSON.stringify(drafts))), drafts)
    for (const wrong of [null, {}, other, { ...DRAFT, techIds: ['1'] }, { ...DRAFT, record: { uuid: 1 } }, { ...DRAFT, ships: 5 }]) assert.deepEqual(readBatchDrafts({ [DRAFT.scopeKey]: wrong }), {})
  })
  await check('view: the page keeps the draft of one branch when another is edited or closed', () => {
    const page = (branchId) => instantiate(m['pages/shipyards'].default, { $store: { getters: { ...getters, 'history/campaign': { campaignId: SCOPE.campaignId, branchId } } }, data: { batchDrafts: {} } })
    const first = page('b1')
    const second = page('b2')
    const other = { ...DRAFT, scopeKey: 'c1/b2/7' }

    first.keepBatchDraft(DRAFT)
    second.batchDrafts = first.batchDrafts
    second.keepBatchDraft(other)
    assert.deepEqual([second.batchDrafts[first.batchDraftKey], second.batchDrafts[second.batchDraftKey]], [DRAFT, other])
    second.keepBatchDraft(null)
    assert.deepEqual(second.batchDrafts, { [DRAFT.scopeKey]: DRAFT })
  })
  await check('view: a new draft with a technology or class the save lacks shows it, so that it can be taken out', () => {
    const { vm } = open({ repository: recordWorld(m).repository, draft: { ...DRAFT, techIds: [1, 999], targetId: 998 } })

    assert.deepEqual([vm.techItems.filter(({ value }) => value === 999).length, vm.classItems.filter(({ value }) => value === 998).length], [1, 1])
  })
  await check('view: research goals the draft lacks are offered', async () => {
    const { repository } = recordWorld(m)

    await m['utilities/research-goals'].changeResearchGoal(repository, SCOPE, world.graph, null, { add: 3 })
    const { vm } = open({ repository, draft: { ...DRAFT, techIds: [1] } })

    assert.deepEqual([vm.newGoals, vm.techItems[0].value], [[3], 3])
  })
}

// ---- A played save -------------------------------------------------------------------------------------------------------

const SLOTS = [1, 2, 3, 4, 5, 6, 7].map((slot) => `c.BGTech${slot}`).join(', ')

const onSave = async ({ file, game, race }, m) => {
  const label = path.basename(file)
  const resolved = path.resolve(root, file)

  if (!fs.existsSync(resolved)) {
    console.log(`SKIP  ${file} is not there`)
    return
  }

  const raw = new Database(resolved, { readonly: true })
  const database = { query: async (sql, { replacements = {} } = {}) => [raw.query(sql).all(Object.fromEntries(Object.entries(replacements).filter(([name]) => new RegExp(`:${name}\\b`).test(sql)).map(([name, value]) => [`:${name}`, value])))] }
  const ids = (sql) => new Set(raw.query(sql).all().map((row) => Object.values(row)[0]))

  try {
    const { batchEvaluator, loadBatchData } = m['utilities/release-batches']
    const { loadRefitClasses, loadShipCounts } = m['utilities/refits']
    const context = { GameID: game, RaceID: race }
    const [data, { classes, components }, shipCounts] = await Promise.all([loadBatchData(database, context), loadRefitClasses(database, context), loadShipCounts(database, context)])
    const classesById = Object.fromEntries(classes.map((item) => [item.id, item]))
    const evaluate = batchEvaluator({ data, shipCounts, yards: [], components, context: { classesById, components, cache: new Map() }, colonies: {}, modifiersOf: {}, operations: null })
    const batchOf = (techs, target = null, source = classes[0]) => ({ techs: techs.map((id) => ({ id, name: '', link: 'linked' })), source: { id: source.id, link: 'linked' }, target: target && { id: target.id, link: 'linked' }, ships: 1, issues: [] })
    const techs = [...data.research.graph.techs.keys()]
    const held = ids(`select r.TechID from FCT_RaceTech r left join FCT_ShipDesignComponents c on c.SDComponentID = r.TechID where r.GameID = ${game} and r.RaceID = ${race} and coalesce(c.Prototype, 0) = 0`)
    const running = ids(`select TechID from FCT_ResearchProject where GameID = ${game} and RaceID = ${race}`)
    const queued = ids(`select q.TechSystemID from FCT_ResearchQueue q join FCT_Population p on p.PopulationID = q.PopulationID where q.GameID = ${game} and p.RaceID = ${race}`)
    // Every technology a ship component names, itself included, for the components the race can fit and for each class of the race.
    const named = (from) => raw.query(`select distinct c.SDComponentID as part, t.TechSystemID as tech from ${from} and c.ComponentTypeID <> 56`).all()
    const usable = new Set(named(`FCT_ShipDesignComponents c join FCT_RaceTech r on r.TechID = c.SDComponentID and r.GameID = ${game} and r.RaceID = ${race} join FCT_TechSystem t on t.TechSystemID in (c.SDComponentID, ${SLOTS}) where c.Prototype = 0`).map(({ tech }) => tech))
    const developing = new Set(named(`FCT_ShipDesignComponents c join FCT_TechSystem own on own.TechSystemID = c.SDComponentID and own.GameID = ${game} and own.RaceID = ${race} left join FCT_RaceTech r on r.TechID = c.SDComponentID and r.GameID = ${game} and r.RaceID = ${race} join FCT_TechSystem t on t.TechSystemID in (c.SDComponentID, ${SLOTS}) where (c.Prototype > 0 or r.TechID is null)`).map(({ tech }) => tech))

    await check(`save: ${label}: a batch of each of the ${techs.length} technologies is ready exactly for those researched and not only prototypes, and never for one running (${running.size}) or queued (${queued.size})`, () => {
      const bad = techs.filter((id) => (evaluate(batchOf([id])).technology.state === 'ready') !== (held.has(id) && !running.has(id)))

      assert.ok(running.size > 0 && held.size > 0)
      assert.deepEqual(bad, [])
      assert.deepEqual([...queued].filter((id) => evaluate(batchOf([id])).technology.state === 'ready'), [])
    })
    await check(`save: ${label}: a component is designed exactly for the technologies a component the race can fit names, and in development for those only an unfinished design names`, () => {
      const wrong = techs.filter((id) => {
        const { state } = evaluate(batchOf([id])).items[0].component

        return (state === 'designed') !== usable.has(id) || (state === 'development') !== (developing.has(id) && !usable.has(id))
      })

      assert.ok(usable.size > 0 && developing.size > 0)
      assert.deepEqual(wrong, [])
    })
    await check(`save: ${label}: no technology said to need no component is one or is named by a ship component of any race`, () => {
      const inUse = ids(`select distinct t.TechSystemID from FCT_ShipDesignComponents c join FCT_TechSystem t on t.TechSystemID in (c.SDComponentID, ${SLOTS}) where t.GameID in (0, ${game})`)
      const free = techs.filter((id) => data.roleOf(data.research.graph.techs.get(id)) === 'none')

      assert.ok(free.length > 0)
      assert.deepEqual(free.filter((id) => inUse.has(id)), [])
    })
    await check(`save: ${label}: no type a component design category of the save names is said to need no component`, () => {
      const columns = ['SourceTechType0', 'SecondPrimaryTech', 'SourceTechType1', 'SourceTechType2', 'SourceTechType3', 'SourceTechType4', 'SourceTechType5', 'SourceTechType6', 'SourceTechType7']
      const inputs = ids(columns.map((column) => `select ${column} from DIM_ResearchCategories where Components = 1`).join(' union '))
      const named = techs.map((id) => data.research.graph.techs.get(id)).filter(({ typeId }) => inputs.has(typeId))

      assert.ok(named.length > 0)
      assert.deepEqual(named.filter((tech) => data.roleOf(tech) === 'none').map(({ id }) => id), [])
    })
    await check(`save: ${label}: a construction rate and a warhead need no component, an engine technology does, and a limit on engine size is unknown`, () => {
      const roleOfType = (type) => [...new Set(raw.query(`select TechSystemID as id from FCT_TechSystem where GameID = 0 and TechTypeID = ${type}`).all().map(({ id }) => data.roleOf(data.research.graph.techs.get(id))))]

      assert.deepEqual([25, 12, 40, 214].map(roleOfType), [['none'], ['none'], ['input'], ['unknown']])
    })
    await check(`save: ${label}: a technology is fitted exactly on the classes that mount a component naming it`, () => {
      const pairs = new Set(raw.query(`select distinct p.ClassID || ' ' || t.TechSystemID as pair from FCT_ClassComponent p join FCT_ShipClass s on s.ShipClassID = p.ClassID and s.RaceID = ${race} and s.GameID = ${game} join FCT_ShipDesignComponents c on c.SDComponentID = p.ComponentID join FCT_TechSystem t on t.TechSystemID in (c.SDComponentID, ${SLOTS}) where p.NumComponent > 0 and c.Prototype = 0`).all().map(({ pair }) => pair))
      const listed = [...usable].filter((id) => data.research.graph.techs.has(id)).slice(0, 40)
      const bad = classes.flatMap((target) => listed.filter((id) => (evaluate(batchOf([id], target, classes.find((item) => item.id !== target.id))).items[0].component.state === 'fitted') !== pairs.has(`${target.id} ${id}`)).map((id) => `${target.id} ${id}`))

      assert.ok(listed.length > 0)
      assert.deepEqual(bad, [])
    })
    await check(`save: ${label}: the ships now are the class's own ships that are not destroyed`, () => {
      const counts = Object.fromEntries(raw.query(`select ShipClassID as id, count(*) as ships from FCT_Ship where GameID = ${game} and RaceID = ${race} and Destroyed = 0 group by ShipClassID`).all().map(({ id, ships }) => [id, ships]))

      assert.deepEqual(classes.map((source) => evaluate(batchOf([techs[0]], null, source)).fleet.now), classes.map(({ id }) => counts[id] || 0))
    })
  } finally {
    raw.close()
  }
}

const main = async () => {
  const m = await loadModules([VIEW, 'pages/shipyards', ...['release-batches', 'research', 'research-goals', 'scenario-records', 'provenance', 'minerals', 'refits', 'shipyard-growth'].map((name) => `utilities/${name}`)], { stubs: STUBS })
  const world = handWorld(m)

  await worked(m, world)
  await records(m, world)
  await view(m, world)
  for (const save of SAVES) await onSave(save, m)

  console.log(`\n${checks - failures} of ${checks} release batch checks passed`)
  process.exitCode = failures ? 1 : 0
}

main().catch((error) => {
  console.error(error)
  process.exitCode = 1
})
