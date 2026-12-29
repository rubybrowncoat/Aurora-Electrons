/*
  Checks when each shipyard can start building a class (src/renderer/utilities/shipyard-readiness.js) on yards worked by hand, and its running tasks and days against the Production Recap's and the save's own rows, read-only.

  bun scripts/check-shipyard-readiness.js

  The hand-worked colony builds 1,000 BP a year at the reference size: a class of 100 HS (5,000 t) and a naval yard of 5,000 t both work at 1,000 BP a year, a class of 80 HS and a yard of 4,000 t at 900. The class Hull costs 500 BP, so a slipway makes 2 a year, one in 182.5 days. A slipway at 5,000 t costs 5,000/500 x 120 = 1,200 BP (438 days). The refit from Small to Hull adds one part of 200 BP: 200 x (1.2 + 20/80) = 290 BP, so a retool costs 290 x (0.5 + 0.25 a slipway).

  With the saves of SAVES it compares what the Readiness view lists of every task and activity with the Production Recap's own jobs for the same yard, both pages reading the save themselves, and the classes too large for a yard, as SQL lists them, with the yards said to be able to start.
*/
const fs = require('fs')
const path = require('path')
const sqlite3 = require('sqlite3')
const assert = require('./lib/bounded-assert')
const { PLAYED, PLAYED_D2_1, fixtureSave } = require('./lib/fixtures')
const { instantiate, loadPage } = require('./lib/page-loader')
const { loadUtilities } = require('./lib/utilities')
const { renderTree, treeOf } = require('./lib/vue-render')

const root = path.resolve(__dirname, '..')
const saveOf = ({ file, gameId, raceId }) => ({ file, game: gameId, race: raceId })
// The default fixture, two played saves whose yards hold add-slipway and continual activities, and one with a refit task of two ships.
const SAVES = [fixtureSave(), saveOf(PLAYED), saveOf(PLAYED_D2_1), { file: 'saves/AuroraDB-331-watem-harvestbalance.db', game: 163, race: 909 }]

const requireOf = (specifier) => `createRequire(${JSON.stringify(path.join(root, 'package.json'))})(${JSON.stringify(specifier)})`
const STUBS = {
  'electron-store': 'export default class Config { get store() { return {} } set store(value) {} update(change) { this.store = change(this.store) } }',
  dayjs: `import { createRequire } from 'node:module'\nexport default ${requireOf('dayjs')}`,
  'dayjs/plugin/utc.js': `import { createRequire } from 'node:module'\nexport default ${requireOf('dayjs/plugin/utc.js')}`,
  romanum: 'export default { toNumeral: String }',
}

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

const near = (actual, expected, name) => assert.ok(typeof actual === 'number' && Math.abs(actual - expected) <= 1e-6 * Math.max(1, Math.abs(expected)), `${name}: ${actual}, expected ${expected}`)

const frozen = (value) => {
  if (value && typeof value === 'object' && !(value instanceof Map)) {
    Object.values(value).forEach(frozen)
    Object.freeze(value)
  }

  return value
}

// The listed times before the start of every alternative with a day add up to it.
const addsUp = ({ yard, alternatives }) => alternatives.filter(({ state }) => state === 'now' || state === 'dated').forEach(({ key, start, legs }) => near(legs.filter(({ later }) => !later).reduce((sum, { time }) => sum + time.value, 0), start.value, `yard ${yard.id}, ${key}: the listed times`))

const worked = async (m) => {
  const { classReadiness, yardReadiness, capacityStepsFor, capacityFor, ALTERNATIVES } = m['shipyard-readiness']
  const { shipyardOperations } = m['shipyard-growth']
  const { valueOrNull, isAvailable } = m.provenance
  const minerals = Object.fromEntries(['Duranium', 'Neutronium', 'Corbomite', 'Tritanium', 'Boronide', 'Mercassium', 'Vendarite', 'Sorium', 'Uridium', 'Corundium', 'Gallicite'].map((name) => [name, 10000]))
  const components = { 1: { id: 1, name: 'Frame', typeId: 1, cost: 300, minerals }, 2: { id: 2, name: 'Drive', typeId: 1, cost: 200, minerals }, 3: { id: 3, name: 'Bay', typeId: 1, cost: 200, minerals } }
  const cls = (id, name, sizeHS, cost, counts, extra = {}) => ({ id, name, sizeHS, cost, counts, commercial: false, obsolete: false, shippingLine: false, otherRace: false, prototype: false, ...extra })
  const HULL = cls(1, 'Hull', 100, 500, { 1: 1, 2: 1 })
  const SMALL = cls(2, 'Small', 80, 90, { 1: 1, 3: 1 })
  const OLD = cls(3, 'Old', 100, 500, { 1: 1, 2: 1 }, { obsolete: true })
  const classes = [HULL, SMALL, OLD]
  const context = { classesById: Object.fromEntries(classes.map((item) => [item.id, item])), components, cache: new Map() }
  const task = (id, remaining, extra = {}) => ({ id, taskType: 0, classId: HULL.id, className: 'Hull', refitId: null, name: `Ship ${id}`, totalBP: 5000, completedBP: 5000 - remaining, remaining, hulls: 1, paused: false, size: 100, commercial: false, targetSize: null, targetCommercial: null, ...extra })
  const yard = (extra = {}) => {
    const taskRows = extra.taskRows || []

    return frozen({ id: 7, populationId: 9, colony: 'Earth', name: 'Yard', type: 1, slipways: 2, capacity: 5000, tooledId: HULL.id, retoolId: null, taskType: 0, requiredBP: 0, completedBP: 0, paused: false, capacityTarget: 0, shipBased: false, ...extra, tasks: taskRows.length, taskRows })
  }
  const inputs = (extra = {}) => ({ shipClass: HULL, components, researched: { 1: 1, 2: 1, 3: 1 }, operations: shipyardOperations([{ multiplier: 1 }]), context, ...extra })
  const MODIFIERS = { ShipyardBuildRate: 1000, ShipyardOperations: 1, MinConstructionPeriod: 432000 }
  const read = (yardRow, extra = {}) => {
    const chain = yardReadiness({ yard: yardRow, colony: { stock: {}, minerals }, modifiers: MODIFIERS, ...inputs(extra) })

    addsUp(chain)

    return { chain, ...Object.fromEntries(chain.alternatives.map((alternative) => [alternative.key, alternative])) }
  }
  const startOf = (alternative) => (alternative.start ? valueOrNull(alternative.start) : null)
  const states = ({ chain }) => chain.alternatives.map(({ state }) => state)
  const noDay = (alternative) => assert.deepEqual([['now', 'dated'].includes(alternative.state), startOf(alternative), alternative.first ? valueOrNull(alternative.first) : null], [false, null, null])
  const days = (bp, rate) => bp / rate * 365

  await check('busy: with both slipways working the class starts when the first task is done, 100 BP or 36.5 days, and the first ship is 182.5 days later', () => {
    const { standing } = read(yard({ taskRows: [task(1, 250), task(2, 100)] }))

    assert.equal(standing.state, 'dated')
    near(startOf(standing), 36.5, 'start')
    near(valueOrNull(standing.first), 219, 'first ship')
    near(valueOrNull(standing.perYear), 4, 'ships a year')
  })
  await check('busy: an extra slipway costs 1,200 BP, 1,200 wealth and 600 each of Duranium and Neutronium, takes 438 days and gives 6 ships a year; it gives the start only where it comes before a running task ends', () => {
    const soon = read(yard({ taskRows: [task(1, 250), task(2, 100)] })).slipways
    const late = read(yard({ taskRows: [task(1, 2000), task(2, 2000)] })).slipways

    near(valueOrNull(soon.work.price), 1200, 'BP')
    near(valueOrNull(soon.work.wealth), 1200, 'wealth')
    near(valueOrNull(soon.work.minerals).Duranium, 600, 'Duranium')
    near(valueOrNull(soon.work.minerals).Neutronium, 600, 'Neutronium')
    assert.equal(valueOrNull(soon.work.minerals).Tritanium, 0)
    near(valueOrNull(soon.work.days), 438, 'days')
    near(valueOrNull(soon.perYear), 6, 'ships a year')
    near(startOf(soon), 36.5, 'start at a release')
    near(startOf(late), 438, 'start at the new slipway')
  })
  await check('busy: two extra slipways follow each other, 2,400 BP over 876 days, and a yard with more tasks than slipways has no day, with that as the reason', () => {
    const { slipways } = read(yard(), { extraSlipways: 2 })
    const over = read(yard({ slipways: 1, taskRows: [task(1, 250), task(2, 100)] }))

    near(valueOrNull(slipways.work.price), 2400, 'BP')
    near(valueOrNull(slipways.work.days), 876, 'days')
    near(valueOrNull(slipways.perYear), 8, 'ships a year')
    ;[over.standing, over.slipways].forEach((alternative) => {
      assert.equal(alternative.state, 'undated')
      noDay(alternative)
      assert.equal(alternative.perYear, null)
      assert.ok(alternative.start.inputs.missing[0].startsWith('2 tasks on 1 slipway'), alternative.start.inputs.missing.join('; '))
    })
  })
  await check('busy: a paused task and an automatic refit give no release, so the start is the last known one, or none with the task named', () => {
    const paused = task(1, 100, { paused: true, className: 'Paused' })
    const automatic = task(3, 100, { taskType: 4, className: 'Chain', refitId: HULL.id, targetSize: 100, targetCommercial: false })

    const one = read(yard({ taskRows: [paused, task(2, 250)] })).standing

    near(startOf(one), 91.25, 'the known release')
    near(valueOrNull(one.perYear), 2, 'the one slipway that frees')
    assert.deepEqual([one.slipways, one.held], [1, ['paused']])
    assert.deepEqual(read(yard({ taskRows: [automatic, task(2, 250)] })).standing.held, ['automatic'])
    near(startOf(read(yard({ taskRows: [automatic, task(2, 250)] })).standing), 91.25, 'the known release beside an automatic refit')

    const { standing } = read(yard({ taskRows: [paused, automatic] }))

    assert.equal(standing.state, 'undated')
    noDay(standing)
    assert.ok(standing.start.inputs.missing.some((gap) => gap.includes('Paused')) && standing.start.inputs.missing.some((gap) => gap.includes('Chain')), standing.start.inputs.missing.join('; '))
  })
  await check('small: free slipways in a yard of 4,000 t are no start for a class of 5,000 t: the yard is the blocker as it stands, with extra slipways and with a retool alone', () => {
    const small = read(yard({ capacity: 4000, tooledId: SMALL.id }))

    assert.deepEqual([small.standing.state, small.slipways.state, small.retool.state], ['blocked', 'blocked', 'blocked'])
    ;[small.standing, small.slipways, small.retool].forEach(noDay)
    assert.deepEqual([small.standing.perYear, small.chain.state], [null, 'ineligible'])
    assert.deepEqual(small.chain.blockers.map(({ subject }) => subject), ['yard'])
  })
  await check('small: a fixed step of 1,000 t (480 BP at 900 a year) and then the retool (290 BP over two slipways at 1,000) start the class after 194.67 and 52.93 days', () => {
    const { steps } = read(yard({ capacity: 4000, tooledId: SMALL.id }))

    assert.deepEqual(steps.steps.map(({ kind, tons }) => [kind, tons]), [['capacity', 1000], ['retool', null]])
    near(valueOrNull(steps.work.price), 480 + 290, 'BP')
    near(startOf(steps), days(480, 900) + days(290, 2000), 'start')
  })
  await check('small: continual growth to 5,000 t steps by construction period of 5 days, each adding its build points over 240 times 500 t, before the same retool', () => {
    const { continual } = read(yard({ capacity: 4000, tooledId: SMALL.id }))
    let capacity = 4000
    let periods = 0

    while (capacity < 5000) {
      capacity += 1000 * (0.5 + capacity / 10000) * (5 / 365) / 240 * 500
      periods++
    }

    near(valueOrNull(continual.work.price), 480 + 290, 'BP')
    near(startOf(continual), periods * 5 + days(290, 2000), 'start')
    assert.equal(continual.steps[0].approx, true)
  })
  await check('small: the fixed steps add the least capacity that is enough, the small ones first, and a decimal hull is not rounded past its own tons', () => {
    assert.deepEqual([500, 1700, 8181, 25000].map((tons) => capacityStepsFor(tons).map((step) => step.tons)), [[500], [2000], [500, 1000, 2000, 5000], [5000, 10000, 10000]])
    assert.deepEqual([8.1, 100, 99.97].map((sizeHS) => capacityFor({ sizeHS })), [405, 5000, 4999])
  })
  await check('small: a light yard cannot grow and a ship-based yard cannot be modified, so no work on them has a day; it builds only while its ship is assigned to the colony', () => {
    const light = read(yard({ type: 4, capacity: 1000, tooledId: null }))
    const carried = yard({ capacity: 4000, shipBased: true })
    const aboard = read(carried, { parent: { AssignedPopulationID: 9 } })
    const elsewhere = [8, 0].map((AssignedPopulationID) => read(carried, { parent: { AssignedPopulationID } }))
    const unread = [null, { AssignedPopulationID: null }].map((parent) => read(carried, { parent }))

    assert.deepEqual(states(light), ALTERNATIVES.map(() => 'blocked'))
    // The ship-based yard is tooled for the class, so the game lists it whatever its size, but nothing can be added to it.
    assert.deepEqual(states(aboard), ['now', 'blocked', 'blocked', 'blocked', 'blocked'])
    elsewhere.forEach((chain) => assert.deepEqual([states(chain), chain.chain.blockers.map(({ subject }) => subject)], [ALTERNATIVES.map(() => 'blocked'), ['yard']]))
    unread.forEach((chain) => {
      assert.deepEqual([states(chain), chain.standing.perYear], [['undated', 'blocked', 'blocked', 'blocked', 'blocked'], null])
      noDay(chain.standing)
    })
  })
  await check('type: a commercial yard refuses a military class whatever is done to it, on the class; a repair yard builds nothing, on the yard', () => {
    const commercial = read(yard({ type: 2, capacity: 50000, tooledId: null }))
    const repair = read(yard({ type: 3, capacity: 50000, tooledId: null }))

    for (const chain of [commercial, repair]) {
      assert.deepEqual([states(chain), chain.chain.best], [ALTERNATIVES.map(() => 'blocked'), null])
      Object.values(chain.chain.alternatives).forEach(noDay)
    }

    assert.deepEqual([commercial.chain.blockers.map(({ subject }) => subject), repair.chain.blockers.map(({ subject }) => subject)], [['class'], ['yard']])
  })
  await check('type: a yard type outside the rules has no day at all', () => {
    const other = read(yard({ type: 6 }))

    assert.deepEqual(states(other), ALTERNATIVES.map(() => 'undated'))
    other.chain.alternatives.forEach(noDay)
  })
  await check('upgrading: the tasks run on under an upgrade and the slipway it adds counts when it is done: 600 BP left or 219 days, before two tasks of 730', () => {
    const busy = { taskType: 1, requiredBP: 1200, completedBP: 600, taskRows: [task(1, 2000), task(2, 2000)] }
    const { standing } = read(yard(busy))

    near(startOf(standing), 219, 'the added slipway')
    near(valueOrNull(standing.perYear), 6, 'ships a year')
    near(startOf(read(yard({ ...busy, taskRows: [task(1, 100), task(2, 2000)] })).standing), 36.5, 'a task ends first')
    assert.equal(read(yard({ ...busy, taskRows: [] })).standing.state, 'now')
  })
  await check('upgrading: new yard work waits for the activity: the retool starts after 219 days, is priced for three slipways (290 x 1.25) and runs on all three', () => {
    const { retool } = read(yard({ tooledId: SMALL.id, taskType: 1, requiredBP: 1200, completedBP: 600 }))

    near(valueOrNull(retool.work.price), 362.5, 'BP')
    near(startOf(retool), 219 + days(362.5, 3000), 'start')
  })
  await check('upgrading: a continual upgrade that passes the class\'s size on its way lets the class start there, not at its target', () => {
    const { standing } = read(yard({ capacity: 4000, tooledId: OLD.id, taskType: 8, capacityTarget: 20000 }))
    const untooled = read(yard({ capacity: 4000, tooledId: null, taskType: 8, capacityTarget: 20000 }))
    let capacity = 4000
    let periods = 0

    while (capacity < 5000) {
      capacity += 1000 * (0.5 + capacity / 10000) * (5 / 365) / 240 * 500
      periods++
    }

    near(startOf(standing), periods * 5, 'start')
    assert.equal(standing.approx, true)
    near(valueOrNull(untooled.standing.reasons.find(({ kind }) => kind === 'capacity').upgrade.passes), periods * 5, 'the day the blocker names')
    near(valueOrNull(untooled.steps.upgrade.passes), periods * 5, 'the day growth is covered')
  })
  await check('upgrading: a paused activity has no end, so the work after it has no day and names it, while the yard as it stands still starts what it takes', () => {
    const held = { taskType: 1, requiredBP: 1200, completedBP: 600, paused: true }
    const small = read(yard({ ...held, tooledId: SMALL.id }))
    const ready = read(yard(held))

    assert.deepEqual([small.standing.state, small.retool.state, ready.standing.state, ready.slipways.state], ['blocked', 'undated', 'now', 'undated'])
    ;[small.retool, ready.slipways].forEach(noDay)
    assert.ok(small.retool.start.inputs.missing[0].includes('Add slipway'), small.retool.start.inputs.missing.join('; '))
    near(valueOrNull(ready.standing.perYear), 4, 'the slipways it has')
    assert.equal(ready.slipways.perYear, null)

    const untooled = read(yard({ ...held, tooledId: null })).retool

    assert.equal(untooled.state, 'now')
    near(valueOrNull(untooled.perYear), 4, 'without the slipway the paused activity would add')
  })
  await check('upgrading: a yard on its way from 4,000 to 4,500 t or to 5,000 t is too small at its present 4,000 t, with the upgrade, its reach and its end beside it, and the wait for it is the first time listed', () => {
    const short = read(yard({ capacity: 4000, tooledId: null, taskType: 2, requiredBP: 240, completedBP: 0 }))
    const enough = read(yard({ capacity: 4000, tooledId: null, taskType: 3, requiredBP: 480, completedBP: 0 }))

    for (const [{ standing, slipways, retool }, reach, bp, tooSmall] of [[short, 4500, 240, [0, 1, 2]], [enough, 5000, 480, [0]]]) {
      tooSmall.map((index) => [standing, slipways, retool][index]).forEach(({ state, reasons }) => {
        const [reason] = reasons.filter(({ kind }) => kind === 'capacity')

        assert.deepEqual([state, reason.need, reason.capacity, reason.upgrade.capacity, reason.upgrade.passes], ['blocked', 5000, 4000, reach, null])
        near(valueOrNull(reason.upgrade.end), days(bp, 900), 'its end')
      })
    }

    assert.deepEqual([enough.steps.state, enough.steps.upgrade.capacity, enough.retool.legs.map(({ kind }) => kind)], ['unneeded', 5000, ['activity', 'assign']])
    near(startOf(enough.retool), days(480, 900), 'start')
    assert.deepEqual(short.steps.legs.map(({ kind, later }) => [kind, later]), [['activity', false], ['capacity', false], ['assign', false]])
  })
  await check('retooling: the new class starts when the retool is done (52.93 days), and the old one now but not after it, so with no ships a year', () => {
    const under = { tooledId: SMALL.id, retoolId: HULL.id, taskType: 7, requiredBP: 290, completedBP: 0 }
    const hull = read(yard(under)).standing
    const small = read(yard(under), { shipClass: SMALL }).standing

    near(startOf(hull), days(290, 2000), 'the new class')
    assert.deepEqual([small.state, small.limited, small.perYear], ['now', true, null])
  })
  await check('retooling: a slipway that frees only after the retool is no start for the old class', () => {
    const { standing } = read(yard({ tooledId: SMALL.id, retoolId: HULL.id, taskType: 7, requiredBP: 290, completedBP: 0, taskRows: [task(1, 250), task(2, 250)] }), { shipClass: SMALL })

    assert.equal(standing.state, 'blocked')
    noDay(standing)
  })
  await check('retooling: a batch the yard no longer lists ends with the ship in hand: with ships done on days 18.25, 54.75 and 91.25 and a retool to day 79.39, the third is the last of four', () => {
    const batch = task(1, 45, { classId: SMALL.id, className: 'Small', size: 80, totalBP: 90, hulls: 4 })
    const { standing, retool } = read(yard({ slipways: 1, tooledId: SMALL.id, taskRows: [batch] }))

    near(valueOrNull(retool.work.price), 290 * 0.75, 'BP')
    near(startOf(retool), 91.25, 'start')
    assert.deepEqual([retool.cuts.map(({ ships }) => ships), standing.cuts], [[1], []])
  })
  await check('legs: a retool in progress that ends a batch frees the slipway, so it is waited for: 200 BP left or 73 days, then the third of four ships at 91.25, with an extra slipway later', () => {
    const next = cls(4, 'Next', 80, 550, { 1: 1, 2: 1, 4: 1 })
    const parts = { ...components, 4: { id: 4, name: 'Mount', typeId: 1, cost: 50, minerals } }
    const known = { ...context, classesById: { ...context.classesById, 4: next }, components: parts, cache: new Map() }
    const batch = task(1, 50, { totalBP: 100, hulls: 4 })
    const { standing, slipways } = read(yard({ slipways: 1, retoolId: next.id, taskType: 7, requiredBP: 290, completedBP: 90, taskRows: [batch] }), { shipClass: next, components: parts, researched: { 1: 1, 2: 1, 4: 1 }, context: known })

    near(startOf(standing), 91.25, 'start')
    assert.deepEqual(standing.cuts.map(({ ships }) => ships), [1])
    assert.deepEqual(standing.legs.map(({ kind, later }) => [kind, later]), [['activity', false], ['wait', false]])
    assert.deepEqual(slipways.legs.map(({ kind, later }) => [kind, later]), [['activity', false], ['wait', false], ['slipway', true]])
    ;[standing, slipways].forEach(({ legs }) => [73, 18.25].forEach((time, index) => near(valueOrNull(legs[index].time), time, `step ${index + 1}`)))
  })
  await check('legs: work the start does not wait for is later: a slipway added at a yard that starts now, and a capacity step in progress at one that waits only for a ship', () => {
    const now = read(yard()).slipways
    const growing = read(yard({ taskType: 2, requiredBP: 240, completedBP: 0, taskRows: [task(1, 2000), task(2, 2000)] }))

    assert.deepEqual([now.state, now.legs.map(({ kind, later }) => [kind, later])], ['now', [['slipway', true]]])
    near(valueOrNull(now.legs[0].time), 438, 'the added slipway')
    near(startOf(growing.standing), 730, 'start at a release')
    assert.deepEqual(growing.standing.legs.map(({ kind, later }) => [kind, later]), [['wait', false]])
    assert.deepEqual(growing.steps.legs, [])
  })
  await check('assignment: a yard with no tooled class takes the class at once and free, even while it grows or is paused', () => {
    const chains = [read(yard({ tooledId: null })), read(yard({ tooledId: null, taskType: 8, capacityTarget: 20000 })), read(yard({ tooledId: null, taskType: 8, capacityTarget: 20000, paused: true }))]

    chains.forEach(({ standing, retool }) => assert.deepEqual([standing.state, retool.state, valueOrNull(retool.work.price), startOf(retool)], ['blocked', 'now', 0, 0]))
  })
  await check('class: an obsolete class no yard is tooled for has no start at any yard, and the class is the blocker', () => {
    const yards = [yard(), yard({ id: 8, tooledId: null, capacity: 50000 }), yard({ id: 9, type: 4 })]
    const chains = classReadiness({ yards, colonies: { 9: { stock: {}, minerals } }, modifiersOf: { 9: MODIFIERS }, ...inputs({ shipClass: OLD }) })

    assert.deepEqual(chains.map(({ best }) => best), [null, null, null])
    chains.forEach((chain) => {
      chain.alternatives.forEach(noDay)
      assert.deepEqual(chain.blockers.map(({ subject }) => subject), ['class'])
    })
  })
  await check('unknown: an activity outside the rules gives no day to anything, free slipways or not, and is named', () => {
    for (const taskType of [9, 12]) {
      const chain = read(yard({ taskType }))

      assert.deepEqual([states(chain), chain.chain.best], [ALTERNATIVES.map(() => 'undated'), null])
      chain.chain.alternatives.forEach((alternative) => {
        noDay(alternative)
        assert.ok(alternative.start.inputs.missing[0].includes(taskType === 9 ? 'Spacemaster' : '12'))
      })
    }
  })
  await check('unknown: a tooled class the race does not have, a colony with no build rate read and a race with no operations level leave no day, never 0', () => {
    const gone = read(yard({ tooledId: 99 }))
    const rateless = read(yard(), { modifiers: undefined })
    const unpriced = read(yard({ tooledId: SMALL.id }), { operations: shipyardOperations([]) })

    ;[...gone.chain.alternatives, rateless.standing, rateless.slipways, unpriced.retool].forEach((alternative) => {
      assert.equal(alternative.state, 'undated')
      noDay(alternative)
    })
    assert.equal(isAvailable(unpriced.retool.work.price), false)
  })
  await check('stock: a part the race has not researched blocks every alternative on the colony while the stock lacks it, and not once it is held', () => {
    const researched = { 1: 1, 2: 0 }
    const without = read(yard(), { researched })
    const held = read(yard(), { researched, colony: { stock: { 2: 1 }, minerals } })

    assert.deepEqual([states(without), without.chain.blockers.map(({ subject }) => subject), held.standing.state], [ALTERNATIVES.map(() => 'blocked'), ['colony'], 'now'])
    assert.deepEqual(states(read(yard(), { researched: null })), ALTERNATIVES.map(() => 'undated'))
  })
  await check('hypothetical: a class of a plan never starts now: it waits for its design at a free yard, has the day of its class at a busy one, and none while a part is still to be designed', () => {
    const { DESIGN_FIRST } = m['shipyard-readiness']
    const planned = (extra = {}) => {
      const shipClass = cls('variant:a:1:', 'Planned', 100, 500, { 1: 1, 2: 1 }, { hypothetical: true, undesigned: [], ...extra })

      const parts = { ...components, paper: { id: 'paper', name: 'Paper drive', typeId: 1, cost: 0, minerals } }

      return { shipClass, context: { classesById: { ...context.classesById, [shipClass.id]: shipClass }, components: parts, cache: new Map() }, components: parts }
    }
    const free = read(yard(), planned())
    const busy = read(yard({ taskRows: [task(1, 250), task(2, 100)] }), planned()).standing
    const lacking = read(yard(), planned({ counts: { 1: 1, 2: 1, paper: 1 }, undesigned: [{ id: 'paper', name: 'Paper drive' }] }))

    assert.deepEqual([free.standing.state, startOf(free.standing), free.chain.best.key], ['design', 0, 'standing'])
    assert.equal(busy.state, 'dated')
    near(startOf(busy), 36.5, 'start')
    near(valueOrNull(busy.first), 219, 'first ship')
    ;[free.standing.start, free.standing.perYear, busy.start, busy.first, busy.perYear].forEach((result) => assert.deepEqual([result.status === 'confirmed', result.assumptions.includes(DESIGN_FIRST)], [false, true]))
    assert.deepEqual([lacking.standing.state, lacking.standing.start.inputs.missing, lacking.standing.perYear, lacking.chain.best], ['undated', ['research of Paper drive'], null, null])
    noDay(lacking.standing)
  })
  await check('stock: the work names what the colony lacks of its minerals: 600 Duranium against 250 held is 350 short', () => {
    const { slipways } = read(yard(), { colony: { stock: {}, minerals: { ...minerals, Duranium: 250 } } })

    assert.deepEqual(slipways.work.short, { Duranium: 350 })
  })
  await check('order: the earliest start comes first, a yard with no known day after it and one that cannot take the class last', () => {
    const yards = [yard({ id: 1, type: 3 }), yard({ id: 2, taskType: 12 }), yard({ id: 3, taskRows: [task(1, 250), task(2, 250)] }), yard({ id: 4 })]
    const chains = classReadiness({ yards, colonies: { 9: { stock: {}, minerals } }, modifiersOf: { 9: MODIFIERS }, ...inputs() })

    assert.deepEqual(chains.map(({ yard: { id } }) => id), [4, 3, 2, 1])
  })
}

const rawQuery = (raw) => (sql, { replacements = {} } = {}) => new Promise((resolve, reject) => {
  const names = [...new Set([...sql.matchAll(/(?<![:'\w]):([A-Za-z]\w*)/g)].map((match) => match[1]))].filter((name) => name in replacements)

  raw.all(sql, Object.fromEntries(names.map((name) => [`:${name}`, replacements[name]])), (error, rows) => (error ? reject(error) : resolve([rows])))
})

const openSave = (file) => new Promise((resolve, reject) => {
  const raw = new sqlite3.Database(file, sqlite3.OPEN_READONLY, (error) => (error ? reject(error) : resolve({ query: rawQuery(raw), close: () => new Promise((resolve) => raw.close(resolve)) })))
})

const onSave = async ({ file, game, race }, m, pages) => {
  const label = path.basename(file)
  const resolved = path.resolve(root, file)

  if (!fs.existsSync(resolved)) {
    console.log(`SKIP  ${file} is not there`)
    return
  }

  const database = await openSave(resolved)

  try {
    const mount = async (options, reads) => {
      const vm = instantiate(options, { $store: { getters: { config: { get: (_key, fallback) => fallback } } }, database, GameID: game, RaceID: race })

      for (const name of reads) {
        await vm.runAsync(name)
      }

      return vm
    }
    const recap = await mount(pages.production, ['populationProductionModifiers', 'ships', 'shipyards'])
    const planner = await mount(pages.shipyards, ['populationProductionModifiers', 'refitData', 'yards', 'yardParents', 'shipyardOperationsHeld', 'platformSources'])
    const [[stored]] = await database.query(`select (select count(*) from FCT_ShipyardTask where GameID = ${game} and RaceID = ${race}) as tasks, (select count(*) from FCT_Shipyard where GameID = ${game} and RaceID = ${race} and TaskType > 0) as activities`)

    await check(`recap: ${label}: every task and activity of the race's yards (${stored.tasks} and ${stored.activities}) has the Production Recap's time left in the Readiness view`, () => {
      const wanted = [...recap.shipJobs.map((job) => [job.ShipyardID, Number(job.key.replace('ship-', '')), job.days]), ...recap.shipyardJobs.map((job) => [job.ShipyardID, 'activity', job.days])]
      const shown = planner.yards.flatMap((yard) => planner.timelineOf(yard).map((line) => [yard.id, line.key, line.days]))
      const inOrder = (rows) => rows.map((row) => JSON.stringify(row)).sort()

      assert.equal(shown.length, stored.tasks + stored.activities)
      assert.deepEqual(inOrder(shown), inOrder(wanted))
    })

    const readiness = (shipClass) => m['shipyard-readiness'].classReadiness({ yards: planner.yards, parents: planner.yardParents, shipClass, colonies: planner.platformSources.colonies, modifiersOf: planner.populationProductionModifiers, operations: planner.operations, components: planner.components, researched: planner.platformSources.researched, context: planner.eligibilityContext })
    const [large] = await database.query(`select y.ShipyardID as yard, c.ShipClassID as class from FCT_Shipyard y join FCT_ShipClass c on c.GameID = y.GameID and c.RaceID = y.RaceID where y.GameID = ${game} and y.RaceID = ${race} and y.TaskType not in (2, 3, 4, 5, 6, 8) and c.Size * 50 > y.Capacity and c.ShipClassID is not y.BuildClassID and c.ShipClassID is not y.RetoolClassID`)

    await check(`links: ${label}: every blocker of every class at every yard is drawn with a link to that yard, that class or that yard's colony, and all three kinds of link lead to their page`, () => {
      const text = fs.readFileSync(path.join(root, 'src', 'renderer', 'components', 'shipyards', 'ReadinessStart.vue'), 'utf8')
      const drawn = new Map()

      for (const shipClass of planner.classes) {
        const panel = instantiate(pages.readiness, { $store: { getters: {} }, data: { classId: shipClass.id, context: planner.eligibilityContext } })

        for (const { yard, alternatives } of readiness(shipClass)) {
          const links = panel.linksOf(yard)

          assert.deepEqual([links.yard.to, links.class.to, links.colony.to].map(({ path: route, query }) => [route, Object.values(query).map(Number)]), [['/shipyards', [yard.id]], ['/class-planner', [shipClass.id]], ['/production', [yard.populationId]]])
          alternatives.filter(({ state }) => state === 'blocked').forEach((alternative) => {
            assert.ok(alternative.reasons.length > 0, `yard ${yard.id}, class ${shipClass.id}: a blocked alternative with no blocker`)

            const key = alternative.reasons.map(({ subject }) => subject).join()

            if (!drawn.has(key)) {
              const start = instantiate(pages.start, { $store: { getters: {} }, data: { alternative, links, date: '', reasonText: ({ text: words }) => words } })
              const shown = treeOf(renderTree(text, start).tree).filter(({ tag }) => tag === 'page-link').map(({ data }) => data.attrs.to)

              drawn.set(key, true)
              assert.deepEqual(shown, alternative.reasons.map(({ subject }) => links[subject].to))
            }
          })
        }
      }

      assert.ok(drawn.size > 0)
    })
    await check(`sum: ${label}: the times listed under every alternative with a day, for every class at every yard, add up to it`, () => planner.classes.forEach((shipClass) => readiness(shipClass).forEach(addsUp)))
    await check(`small: ${label}: none of the ${large.length} pairs of a yard and a class larger than its capacity, as SQL lists them, has a start as it stands, with an extra slipway or with a retool`, () => {
      const byClass = new Map()
      const bad = []

      large.forEach((pair) => byClass.set(pair.class, [...(byClass.get(pair.class) || []), pair.yard]))
      byClass.forEach((yards, classId) => readiness(planner.classById[classId]).filter(({ yard }) => yards.includes(yard.id)).forEach(({ yard, alternatives }) => alternatives.filter(({ key, state }) => ['standing', 'slipways', 'retool'].includes(key) && (state === 'now' || state === 'dated')).forEach(({ key }) => bad.push([yard.id, classId, key]))))
      assert.ok(large.length > 0)
      assert.deepEqual(bad, [])
    })
  } finally {
    await database.close()
  }
}

const main = async () => {
  const m = await loadUtilities(['shipyard-readiness', 'shipyard-growth', 'provenance'], { stubs: STUBS })

  await worked(m)

  const pages = { production: await loadPage('pages/production', { stubs: STUBS }), shipyards: await loadPage('pages/shipyards', { stubs: STUBS }), readiness: await loadPage('components/shipyards/ClassReadiness', { stubs: STUBS }), start: await loadPage('components/shipyards/ReadinessStart', { stubs: STUBS }) }

  for (const save of SAVES) {
    await onSave(save, m, pages)
  }

  console.log(`\n${checks - failures} of ${checks} shipyard readiness checks passed`)
  process.exitCode = failures ? 1 : 0
}

main().catch((error) => {
  console.error(error)
  process.exitCode = 1
})
