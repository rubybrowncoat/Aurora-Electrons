/*
  Checks the carriers and craft of a deployment (src/renderer/utilities/carrier-readiness.js): the clocks and crew of now, the planned ones, the state of each craft aboard and the day its clocks are at zero.

  bun scripts/check-carrier-readiness.js

  The oracle is SQL on two played saves and the arithmetic below, never the module:
  - The game moves the clocks once a construction cycle. The module states the length it assumes, the shortest one of the game, and the days here follow from that length: 430,000 s in both saves, the first time one cycle after the last one.
  - A military craft in a military hangar has its overhaul date moved five cycles forward each cycle, so its clock is at zero after k cycles once 4 k cycles cover its age at the last cycle.
  - Shore leave aboard, under way: each cycle the months of a craft fall by cycle x (1 + 10 x (1 - R)), where R is the months the carrier is away at that moment over the months planned for the craft. R counts as 1 at most.
  - In a fleet with a working recreational module they fall by cycle x 10 x crew share instead, whatever the carrier does.
  - Where the fleet is now, at a colony of 0.05 million or more, a craft aboard gets 10 x crew share months back a month, and a ship on its own one less, so a tenth of the crew gets it nothing.
  - A stay counts the whole construction cycles of that length that fit in it. One more that ends in it is counted at the lower rate of the place and the way.
  - The game gives shore leave to every ship at such a place, whether or not the stop was planned for it.
  - The months since shore leave of a craft aboard do not run on between two cycles. Its maintenance clock does.
  - One commercial deck makes the whole hangar of a class commercial.
  - A hangar holds its undamaged bays x their capacity, less the size of every ship aboard.
  - A month is 30 days, a year 365 days.

  Every planted row is written to a copy of a save in the temp folder and rolled back after its check. A save that is not there is reported as skipped. Prints `N of N carrier readiness checks passed`; exit code 1 when a check fails.
*/
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { Database } from 'bun:sqlite'
import { carrierReadiness, craftLines, loadCarrierFacts } from '../src/renderer/utilities/carrier-readiness'
import { deploymentSeries, evaluateDeployment, loadDeploymentBasis, missionRoute } from '../src/renderer/utilities/deployment-plan'
import { loadMissionServices } from '../src/renderer/utilities/deployment-stops'
import { loadJumpPoints } from '../src/renderer/utilities/jump-graph'
import assert from './lib/bounded-assert'

const DAY = 86400
const MONTH = 2592000
const YEAR = 31536000
const CYCLE = 430000
const CYCLE_MONTHS = CYCLE / MONTH

// Five Icarus carriers at Earth, planned for 6 months, with five Tartarus fighters each, planned for 0.05 months, in military hangars. The last cycle was at the time of the save.
const GROUP = { file: 'saves/AuroraDB-320-marchioness-borked.db', scope: { GameID: 163, RaceID: 909 }, fleet: 624104 }
const [FIRST, SECOND] = [273657, 273658]
const ICARUS = 76125
const TARTARUS = 76123
const [CRAFT, OTHER_CRAFT] = [273662, 273672]
const RECREATION = 52602
const HANGAR_DECK = 26276
const COMMERCIAL_DECK = 65297
const TRAINING = 1699
// Gilbeau Minerals, a colony of 3.5 million in the system of the group.
const MINERALS = 52474
const EARTH = 52443
// CS Athena, alone in a fleet at Earth, whose class is made a tanker.
const [TANKER, TANKER_CLASS] = [273041, 76059]
const REFUELLING = 65727

// A commercial carrier in deep space with seven military craft in its commercial hangar, 345,610 s after the last cycle, and a second one that seven more craft in another fleet are assigned to.
const DERWENT = { file: 'saves/AuroraDB-331-watem-harvestbalance.db', scope: { GameID: 163, RaceID: 909 }, fleet: 624102, assigned: 624115 }
const CANBERRA = 272245

const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'ae-carrier-readiness-'))
const copies = []

const openCopy = (file) => {
  const source = path.resolve(import.meta.dir, '..', file)

  if (!fs.existsSync(source)) return null
  const target = path.join(folder, path.basename(file))

  fs.copyFileSync(source, target)
  const db = new Database(target)

  copies.push(db)

  return { db, database: { query: async (sql, { replacements = {} } = {}) => [db.query(sql).all(Object.fromEntries(Object.entries(replacements).map(([name, value]) => [`:${name}`, value])))] } }
}

let checks = 0
let passed = 0
const check = async (name, test) => {
  checks++
  try {
    await test()
    passed++
  } catch (error) {
    console.error(`FAIL ${name}`, error)
    process.exitCode = 1
  }
}

const planted = (name, { db }, edits, test) => check(name, async () => {
  db.run('begin')
  try {
    edits.forEach((sql) => assert.ok(db.query(sql).run().changes > 0, `nothing was planted by: ${sql}`))
    await test()
  } finally {
    db.run('rollback')
  }
})

const closeTo = (actual, expected, what = '') => assert.ok(typeof actual === 'number' && Math.abs(actual - expected) <= 1e-7 * Math.max(1, Math.abs(expected)), `${what} ${actual} is not ${expected}`)
const isUnknown = (result, what = '') => {
  assert.equal(result.value, null, what)
  assert.ok(result.inputs.missing.length > 0, `${what} names no condition`)
}

const read = async (save, { fleet = save.fleet, route = null, kept = false, ...options } = {}) => {
  const basis = await loadDeploymentBasis(save.database, save.scope, { type: 'fleet', id: fleet })
  const evaluation = evaluateDeployment(basis, { ...options, route: route && route(basis) })
  if (kept) evaluation.mission.segments = evaluation.mission.segments.map((segment) => (segment.kind === 'stop' ? { ...segment, upkeep: { gives: true, reason: null } } : segment))

  return { evaluation, ...carrierReadiness(basis, evaluation, await loadCarrierFacts(save.database, save.scope, fleet)) }
}
const groupOf = ({ groups }, key) => groups.find((group) => group.key === key)
const craftIn = ({ groups }, key) => groups.flatMap(({ craft }) => craft).find((craft) => craft.key === key)

// The months left after `cycles` cycles, for a carrier `away` months away now, and the day after which none are left.
const underWay = (months, planned, away, cycles) => {
  let left = months

  for (let cycle = 1; cycle <= cycles; cycle++) {
    const ratio = Math.min(1, (away + cycle * CYCLE_MONTHS) / planned)

    left = Math.max(0, left - CYCLE_MONTHS * (1 + 10 * (1 - ratio)))
  }

  return left
}

const onGroup = async (save) => {
  const { db } = save
  const now = db.query('select GameTime from FCT_Game where GameID = ?').get(GROUP.scope.GameID).GameTime
  const aged = (who, { years, months }) => `update FCT_Ship set ${[years === undefined ? '' : `LastOverhaul = ${now - years * YEAR}`, months === undefined ? '' : `LastShoreLeave = ${now - months * MONTH}`].filter(Boolean).join(', ')} where ${who}`
  const fighters = `FleetID = ${GROUP.fleet} and MothershipID > 0`
  const plan = (months, shipClass = TARTARUS) => `update FCT_ShipClass set PlannedDeployment = ${months} where ShipClassID = ${shipClass}`
  const stored = (key) => db.query('select s.*, c.Size, c.Crew, c.PlannedDeployment from FCT_Ship s join FCT_ShipClass c on c.ShipClassID = s.ShipClassID where s.ShipID = ?').get(key)
  const commercialFlag = `update FCT_ShipClass set CommercialHangar = 1 where ShipClassID = ${ICARUS}`
  const commercialHangar = [commercialFlag, `update FCT_ClassComponent set ComponentID = ${COMMERCIAL_DECK} where ClassID = ${ICARUS} and ComponentID = ${HANGAR_DECK}`]
  const module = `insert into FCT_ClassComponent (GameID, ClassID, ComponentID, NumComponent) values (${GROUP.scope.GameID}, ${ICARUS}, ${RECREATION}, 1)`

  await check('group: every craft is under its mothership with its crew, and the fresh ones are recovered', async () => {
    const result = await read(save, { days: 40 })
    const rows = db.query('select ShipID, MothershipID, CurrentCrew from FCT_Ship where FleetID = ? and MothershipID > 0').all(GROUP.fleet)

    assert.equal(result.status, 'carriers')
    assert.equal(rows.length, 25)
    for (const row of rows) {
      const craft = groupOf(result, row.MothershipID).craft.find(({ key }) => key === row.ShipID)

      assert.deepEqual([craft.state, craft.crew.aboard, craft.ready.value], ['recovered', row.CurrentCrew, 0])
    }
    assert.deepEqual(groupOf(result, FIRST).craft.length && craftLines(groupOf(result, FIRST).craft).map(({ names }) => names.length), [5])
  })

  await check('carried craft burn nothing and limit no speed', async () => {
    const { evaluation } = await read(save, { days: 40 })

    evaluation.ships.filter(({ key }) => stored(key).MothershipID > 0).forEach((ship) => assert.deepEqual([ship.fuel.burn.value, ship.speed], [0, null]))
    assert.equal(stored(evaluation.speed.limiting.key).MothershipID, 0)
  })

  await planted('military craft, military hangar: both clocks fall at their own rates, and the later one sets the day', save, [plan(6), aged(fighters, { years: 0.3, months: 2 })], async () => {
    const craft = craftIn(await read(save, { days: 40 }), CRAFT)

    // 2 months: 1.779 months in the first cycle and 1.733 in the second. 0.3 years are 9,460,800 s, and six cycles take off 10,320,000 s.
    closeTo(underWay(2, 6, 0, 1), 2 - 1.77897706, 'the hand case')
    assert.ok(underWay(2, 6, 0, 1) > 0 && underWay(2, 6, 0, 2) === 0)
    assert.deepEqual([craft.state, craft.maintenance.state, craft.leave.state], ['recovers', 'falls', 'falls'])
    closeTo(craft.maintenance.clearAt, 6 * CYCLE)
    closeTo(craft.leave.clearAt, 2 * CYCLE)
    closeTo(craft.ready.value, 6 * CYCLE / DAY)
  })

  await planted('actual and planned: the figures of now do not move with the mission, and the planned ones are those of the turn and the end', save, [plan(6), aged(fighters, { months: 4 }), aged(`ShipID = ${FIRST}`, { months: 2 })], async () => {
    const [short, long] = [await read(save, { days: 10 }), await read(save, { days: 24, returnTo: 'origin' })]

    for (const result of [short, long]) {
      closeTo(craftIn(result, CRAFT).rest.now.value, 4)
      closeTo(groupOf(result, FIRST).carrier.rest.now.value, 2)
    }
    assert.deepEqual([short, long].map(({ mission }) => mission.moments.map(({ key }) => key)), [['end'], ['destination', 'end']])
    // Cycles end on days 4.98, 9.95, 14.93 and 19.91, so two are over on day 10 and on day 12, and four on day 24.
    closeTo(craftIn(short, CRAFT).rest.planned.end.value, underWay(4, 6, 2, 2))
    closeTo(craftIn(long, CRAFT).rest.planned.destination.value, underWay(4, 6, 2, 2))
    closeTo(craftIn(long, CRAFT).rest.planned.end.value, underWay(4, 6, 2, 4))
    closeTo(groupOf(long, FIRST).carrier.rest.planned.destination.value, 2 + 12 / 30)
    closeTo(groupOf(long, FIRST).carrier.rest.planned.end.value, 2 + 24 / 30)
  })

  await planted('military craft, commercial hangar: fits, but its clock runs on and it has no day', save, [...commercialHangar, aged(fighters, { years: 0.3 })], async () => {
    const result = await read(save, { days: 40 })
    const craft = craftIn(result, CRAFT)

    assert.deepEqual([groupOf(result, FIRST).carrier.hangar.kind, craft.maintenance.hangar, groupOf(result, FIRST).carrier.hangar.status], ['commercial', 'commercial', 'fits'])
    assert.deepEqual([craft.state, craft.maintenance.state], ['blocked', 'runs'])
    closeTo(craft.clock.planned.end.value, 0.3 + 40 / 365)
    isUnknown(craft.ready)
  })

  const swarmCraft = [`update FCT_Race set SpecialNPRID = 2 where GameID = ${GROUP.scope.GameID} and RaceID = (select min(RaceID) from FCT_ShipClass where GameID = ${GROUP.scope.GameID} and RaceID <> ${GROUP.scope.RaceID})`, `update FCT_ShipClass set OtherRaceClassID = (select min(c.ShipClassID) from FCT_ShipClass c join FCT_Race r on r.RaceID = c.RaceID and r.GameID = c.GameID where r.SpecialNPRID = 2 and c.GameID = ${GROUP.scope.GameID}) where ShipClassID = ${TARTARUS}`]

  await planted('craft copied from the Swarm: a military hangar does nothing for its clock either, and it is exempt, not blocked', save, [aged(fighters, { years: 0.3 }), ...swarmCraft], async () => {
    const craft = craftIn(await read(save, { days: 40 }), CRAFT)

    assert.deepEqual([craft.maintenance.hangar, craft.maintenance.state, craft.state], ['military', 'exempt', 'exempt'])
    closeTo(craft.clock.planned.end.value, 0.3 + 40 / 365)
    isUnknown(craft.ready)
  })

  await planted('craft copied from the Swarm: shore leave that takes too long is still said', save, [plan(6), aged(fighters, { years: 0.3, months: 5 }), aged(`FleetID = ${GROUP.fleet} and MothershipID = 0`, { months: 6 }), ...swarmCraft], async () => {
    const craft = craftIn(await read(save, { days: 10 }), CRAFT)

    assert.deepEqual([craft.maintenance.state, craft.leave.state, craft.leave.clearAt, craft.state], ['exempt', 'falls', null, 'late'])
    isUnknown(craft.ready)
  })

  await planted('one commercial deck: the carrier\'s line and the clocks aboard both take the whole hangar as commercial', save, [commercialFlag, `insert into FCT_ClassComponent (GameID, ClassID, ComponentID, NumComponent) values (${GROUP.scope.GameID}, ${ICARUS}, ${COMMERCIAL_DECK}, 1)`, aged(fighters, { years: 0.3 })], async () => {
    const result = await read(save, { days: 40 })
    const craft = craftIn(result, CRAFT)

    assert.deepEqual([groupOf(result, FIRST).carrier.hangar.kind, craft.maintenance.hangar, craft.state], ['commercial', 'commercial', 'blocked'])
  })

  await planted('maintenance clock: the planned one is stepped as the verdict is, and not gone while the verdict says it is not', save, [aged(fighters, { years: 0.3 })], async () => {
    const [short, long] = [await read(save, { days: 28 }), await read(save, { days: 40 })]
    // Five cycles end by day 24.9 and take off 20 of the 22 cycles the clock is old. It then runs on to day 28.
    const left = 0.3 * YEAR - 5 * 4 * CYCLE + (28 * DAY - 5 * CYCLE)

    assert.deepEqual([craftIn(short, CRAFT).state, craftIn(long, CRAFT).state], ['late', 'recovers'])
    closeTo(craftIn(short, CRAFT).clock.planned.end.value, left / YEAR)
    closeTo(craftIn(long, CRAFT).clock.planned.end.value, (40 * DAY - 8 * CYCLE) / YEAR)
    assert.equal(short.cycle, CYCLE)
  })

  await planted('three days after a cycle: a hangar takes its time off at the next one, and the clock runs on until then', save, [`update FCT_Game set LastGrowthTime = ${now - 3 * DAY} where GameID = ${GROUP.scope.GameID}`, aged(fighters, { years: 0.3 })], async () => {
    const [before, between, after] = [craftIn(await read(save, { days: 1 }), CRAFT), craftIn(await read(save, { days: 26 }), CRAFT), craftIn(await read(save, { days: 28 }), CRAFT)]

    // The next cycle ends after 170,800 s. At the last one the clock stood at 9,460,800 - 259,200 = 9,201,600 s, which six cycles of 1,720,000 s cover: the sixth ends after 170,800 + 5 x 430,000 = 2,320,800 s.
    closeTo(before.clock.planned.end.value, (9460800 + 86400) / YEAR)
    assert.deepEqual([before.state, between.state, after.state], ['late', 'late', 'recovers'])
    closeTo(after.maintenance.clearAt, 2320800)
    closeTo(after.ready.value, 2320800 / DAY)
    // Day 26 is 355,600 s after the fifth cycle, which left 601,600 s, and day 28 is 98,400 s after the sixth.
    closeTo(between.clock.planned.end.value, (601600 + 355600) / YEAR)
    closeTo(after.clock.planned.end.value, 98400 / YEAR)
  })

  await check('turn: a figure the evaluation does not have there is unknown, not that of the end', async () => {
    const { evaluation } = await read(save, { days: 24, returnTo: 'origin' })
    const basis = await loadDeploymentBasis(save.database, save.scope, { type: 'fleet', id: save.fleet })
    const untold = { ...evaluation, ships: evaluation.ships.map((ship) => (ship.key === FIRST ? { ...ship, flow: { ...ship.flow, clockStop: 'the test' } } : ship)) }
    const { planned } = groupOf(carrierReadiness(basis, untold, await loadCarrierFacts(save.database, save.scope, save.fleet)), FIRST).carrier.clock

    closeTo(planned.end.value, 24 * DAY / YEAR)
    isUnknown(planned.destination)
  })

  await planted('towed carrier: its craft recover as in any other', save, [plan(6), aged(fighters, { years: 0.3, months: 2 }), `update FCT_Ship set TractorParentShipID = ${SECOND} where ShipID = ${FIRST}`], async () => {
    const craft = craftIn(await read(save, { days: 40 }), CRAFT)

    assert.equal(craft.state, 'recovers')
    closeTo(craft.maintenance.clearAt, 6 * CYCLE)
    closeTo(craft.leave.clearAt, 2 * CYCLE)
  })

  await planted('nested carrier: the craft in it are unknown by its name, and it has one set of figures as a carrier and as a craft', save, [plan(2), aged(`ShipID = ${SECOND}`, { months: 3 }), aged(`MothershipID = ${SECOND}`, { months: 0.5 }), `update FCT_Ship set MothershipID = ${FIRST} where ShipID = ${SECOND}`], async () => {
    const result = await read(save, { days: 6 })
    const [inner, craft, { carrier }] = [craftIn(result, SECOND), craftIn(result, OTHER_CRAFT), groupOf(result, SECOND)]

    assert.equal(craft.state, 'unknown')
    isUnknown(craft.ready)
    assert.ok(craft.ready.inputs.missing.join().includes(stored(SECOND).ShipName))
    closeTo(inner.rest.planned.end.value, underWay(3, 6, 0, 1))
    closeTo(carrier.rest.planned.end.value, inner.rest.planned.end.value)
    closeTo(carrier.clock.planned.end.value, inner.clock.planned.end.value)
  })

  for (const [kind, extra] of [['military', []], ['commercial', commercialHangar]]) {
    await planted(`commercial craft, ${kind} hangar: no clock and no deployment limit, recovered`, save, [...extra, `update FCT_ShipClass set Commercial = 1, MoraleCheckRequired = 0 where ShipClassID = ${TARTARUS}`], async () => {
      const craft = craftIn(await read(save, { days: 40 }), CRAFT)

      assert.deepEqual([craft.state, craft.clock.free, craft.rest.free, craft.maintenance.state, craft.leave.state], ['recovered', true, true, 'free', 'free'])
    })
  }

  await planted('crew: at a colony the share of the crew sets the rate of a craft aboard', save, [plan(2), aged(fighters, { months: 1 }), `update FCT_Ship set CurrentCrew = 3 where ShipID = ${CRAFT}`], async () => {
    const result = await read(save)
    const [few, full] = [craftIn(result, CRAFT), craftIn(result, OTHER_CRAFT)]

    assert.deepEqual([result.location.state, result.location.names], ['yes', ['Earth']])
    closeTo(few.leave.here, 10 * 3 / 9)
    closeTo(full.leave.here, 10)
    assert.deepEqual([few.crew.short, full.crew.short], [true, false])
  })

  await planted('crew: with a recreational module aboard the share of the crew sets the day', save, [module, plan(2), aged(fighters, { months: 1 }), `update FCT_Ship set CurrentCrew = 3 where ShipID = ${CRAFT}`, `update FCT_Ship set CurrentCrew = 0 where ShipID = ${OTHER_CRAFT}`], async () => {
    const result = await read(save, { days: 40 })
    const few = craftIn(result, CRAFT)
    const none = craftIn(result, OTHER_CRAFT)

    // A third of the crew gets 0.553 months back in a cycle, so 1 month takes two, and a full one 1.659.
    closeTo(few.ready.value, 2 * CYCLE / DAY)
    closeTo(craftIn(result, CRAFT + 1).ready.value, CYCLE / DAY)
    assert.deepEqual([none.state, none.leave.state], ['blocked', 'held'])
    closeTo(none.rest.planned.end.value, 1)
    isUnknown(none.ready)
  })

  await planted('crew: a craft that is not aboard stops to recover at a tenth of its crew', save, [aged(fighters, { months: 1 }), `update FCT_ShipClass set Crew = 40 where ShipClassID = ${TARTARUS}`, `update FCT_Ship set MothershipID = 0, CurrentCrew = 3 where ShipID = ${CRAFT}`, `update FCT_Ship set MothershipID = 0, CurrentCrew = 8 where ShipID = ${OTHER_CRAFT}`], async () => {
    const result = await read(save)
    const [stalled, slow] = [craftIn(result, CRAFT), craftIn(result, OTHER_CRAFT)]

    assert.ok(groupOf(result, FIRST).craft.includes(stalled), 'it is not listed under the carrier it is assigned to')
    assert.deepEqual([stalled.aboard, stalled.state, slow.state], [false, 'blocked', 'away'])
    closeTo(stalled.leave.here, 10 * 3 / 40 - 1)
    closeTo(slow.leave.here, 10 * 8 / 40 - 1)
    isUnknown(stalled.ready)
    isUnknown(slow.ready)
  })

  await planted('carrier past its own limit: told apart from the fit, and its craft recover at the slowest rate', save, [aged(`ShipID = ${FIRST}`, { months: 20.5 }), plan(2), aged(fighters, { months: 0.5 })], async () => {
    const result = await read(save, { days: 40 })
    const { carrier } = groupOf(result, FIRST)

    assert.deepEqual([carrier.overdue, carrier.hangar.status, groupOf(result, SECOND).carrier.overdue], [true, 'fits', false])
    // 0.5 months at 0.166 a cycle are four cycles. Under a fresh carrier the first cycle gives back 1.69.
    closeTo(craftIn(result, CRAFT).ready.value, 4 * CYCLE / DAY)
    closeTo(craftIn(result, CRAFT).leave.way.rate, 1)
    closeTo(craftIn(result, OTHER_CRAFT).ready.value, CYCLE / DAY)
  })

  await planted('carrier within its own limit but away longer than the craft is planned for: the slowest rate too', save, [aged(`ShipID = ${FIRST}`, { months: 3 }), plan(2), aged(fighters, { months: 0.5 })], async () => {
    const result = await read(save, { days: 40 })

    assert.equal(groupOf(result, FIRST).carrier.overdue, false)
    closeTo(craftIn(result, CRAFT).ready.value, 4 * CYCLE / DAY)
  })

  await planted('older than the mission can recover: no day, and what is left at the end', save, [aged(`ShipID = ${FIRST}`, { months: 7 }), aged(fighters, { months: 2 })], async () => {
    const [short, long] = [await read(save, { days: 30 }), await read(save, { days: 90 })]
    const craft = craftIn(short, CRAFT)

    // Six cycles are over on day 30, and 2 months need 13 at the slowest rate.
    assert.equal(craft.state, 'late')
    isUnknown(craft.ready)
    closeTo(craft.rest.planned.end.value, 2 - 6 * CYCLE_MONTHS)
    assert.equal(craftIn(long, CRAFT).state, 'recovers')
    closeTo(craftIn(long, CRAFT).ready.value, 13 * CYCLE / DAY)
  })

  await planted('mission over before the next cycle: nothing has moved, and there is no day', save, [aged(fighters, { months: 0.4 })], async () => {
    const craft = craftIn(await read(save, { days: 2 }), CRAFT)

    assert.equal(craft.state, 'late')
    isUnknown(craft.ready)
    closeTo(craft.rest.planned.end.value, 0.4)
  })

  await planted('assigned to another carrier: listed where it is, with the other name, and told by its assigned one', save, [`update FCT_Ship set AssignedMSID = ${SECOND} where ShipID = ${CRAFT}`], async () => {
    const result = await read(save, { days: 40 })

    assert.deepEqual([groupOf(result, FIRST).craft.length, groupOf(result, SECOND).craft.length], [5, 5])
    assert.deepEqual(craftIn(result, CRAFT).assigned, { name: stored(SECOND).ShipName })
    assert.equal(craftIn(result, CRAFT + 1).assigned, null)
    assert.equal(craftLines(groupOf(result, FIRST).craft).length, 2)
  })

  await planted('over-full hangar: short of space by the sizes aboard, and the craft recover all the same', save, [aged(fighters, { years: 0.1 }), `update FCT_Ship set MothershipID = ${FIRST} where MothershipID = ${SECOND}`], async () => {
    const result = await read(save, { days: 40 })
    const { hangar } = groupOf(result, FIRST).carrier
    const { size } = db.query('select sum(c.Size) as size from FCT_Ship s join FCT_ShipClass c on c.ShipClassID = s.ShipClassID where s.MothershipID = ?').get(FIRST)

    assert.deepEqual([hangar.status, hangar.ships, hangar.capacityHS], ['over-capacity', 10, 100])
    closeTo(hangar.freeHS, 100 - size)
    assert.equal(craftIn(result, CRAFT).state, 'recovers')
  })

  await planted('damaged hangar: the damaged bays hold nothing, and the craft recover all the same', save, [aged(fighters, { years: 0.1 }), `insert into FCT_DamagedComponent (ShipID, ComponentID, GameID, Number) values (${FIRST}, ${HANGAR_DECK}, ${GROUP.scope.GameID}, 2)`], async () => {
    const result = await read(save, { days: 40 })
    const { hangar } = groupOf(result, FIRST).carrier

    assert.deepEqual([hangar.status, hangar.damaged, hangar.count, hangar.capacityHS, hangar.lostHS], ['over-capacity', 2, 5, 60, 40])
    assert.equal(groupOf(result, SECOND).carrier.hangar.status, 'fits')
    assert.equal(craftIn(result, CRAFT).state, 'recovers')
  })

  await planted('mothership not in the save: unknown, however fresh the clocks are', save, [`update FCT_Ship set MothershipID = 999999999, AssignedMSID = 999999999 where ShipID = ${CRAFT}`], async () => {
    const result = await read(save, { days: 40 })
    const [group] = result.groups.filter(({ state }) => state === 'missing')

    assert.deepEqual([group.key, group.carrier, group.craft.map(({ key }) => key)], [999999999, null, [CRAFT]])
    assert.equal(group.craft[0].state, 'unknown')
    isUnknown(group.craft[0].ready)
    isUnknown(group.craft[0].rest.planned.end)
    assert.equal(groupOf(result, FIRST).craft.length, 4)
  })

  await planted('mothership in another fleet: named with its fleet, and unknown', save, [`update FCT_Ship set FleetID = (select min(FleetID) from FCT_Ship where RaceID = ${GROUP.scope.RaceID} and GameID = ${GROUP.scope.GameID} and FleetID <> ${GROUP.fleet}) where ShipID = ${FIRST}`], async () => {
    const group = groupOf(await read(save, { days: 40 }), FIRST)

    assert.deepEqual([group.state, group.name, group.craft.length], ['elsewhere', stored(FIRST).ShipName, 5])
    assert.ok(group.fleet)
    group.craft.forEach((craft) => {
      assert.equal(craft.state, 'unknown')
      isUnknown(craft.ready)
    })
  })

  await planted('no mission: a craft that recovers has no day until there is one', save, [aged(fighters, { years: 0.3, months: 0.5 })], async () => {
    const result = await read(save)
    const craft = craftIn(result, CRAFT)

    assert.deepEqual([result.mission, craft.state, Object.keys(craft.rest.planned)], [{ pending: true, halt: null, moments: [] }, 'recovers', []])
    isUnknown(craft.ready)
  })

  await planted('Training command: what depends on the carrier\'s clock is unknown, and a rested craft stays rested', save, [`update FCT_Fleet set ParentCommandID = ${TRAINING} where FleetID = ${GROUP.fleet}`, aged(`ShipID = ${CRAFT}`, { months: 1 })], async () => {
    const result = await read(save, { days: 40 })

    assert.equal(result.location.state, 'no')
    assert.equal(craftIn(result, CRAFT).leave.state, 'unknown')
    isUnknown(craftIn(result, CRAFT).ready)
    assert.equal(craftIn(result, OTHER_CRAFT).leave.state, 'clear')
  })

  await planted('a recreational module cannot establish a recovery day under Training', save, [module, plan(2), `update FCT_Fleet set ParentCommandID = ${TRAINING} where FleetID = ${GROUP.fleet}`, aged(fighters, { months: 1 })], async () => {
    const result = await read(save, { days: 40 })
    const craft = craftIn(result, CRAFT)

    assert.equal(craft.leave.state, 'unknown')
    isUnknown(craft.ready)
    isUnknown(craft.rest.planned.end)
    isUnknown(result.evaluation.ships.find(({ key }) => key === CRAFT).deployment.end)
  })

  await planted('stops: a place gives shore leave by the crew whether asked for or not, one that gives none leaves the carrier to it, and nothing is told where neither is settled', save, [plan(2), aged(`ShipID = ${FIRST}`, { months: 7 }), aged(fighters, { months: 0.5 }), aged(`ShipID = ${CRAFT}`, { months: 20 }), `update FCT_Ship set CurrentCrew = 0 where ShipID = ${CRAFT + 2}`], async () => {
    // To Gilbeau Minerals and back, half a day each way, with 29 days there: cycles 1 to 5 end during the stay and cycle 6, on day 29.86, on the way back.
    const spot = db.query('select b.Xcor as x, b.Ycor as y, p.SystemID, p.PopName as name from FCT_Population p join FCT_SystemBody b on b.SystemBodyID = p.SystemBodyID where p.PopulationID = ?').get(MINERALS)
    const home = db.query('select Xcor as x, Ycor as y from FCT_Fleet where FleetID = ?').get(GROUP.fleet)
    const place = { key: `colony:${MINERALS}`, kind: 'colony', group: 'colony', name: spot.name, SystemID: spot.SystemID, Xcor: spot.x, Ycor: spot.y }
    const jumpPoints = await loadJumpPoints(save.database, save.scope)
    const known = await loadMissionServices(save.database, save.scope)
    const flown = (days, { rest = false, returnTo = 'origin', services = known } = {}) => read(save, { route: (basis) => missionRoute(basis, { destination: place, returnTo, jumpPoints, stops: [days].flat().map((duration) => ({ place, phase: 'back', orders: [], days: duration, rest })) }), services })
    const [leave, wait, stay, none, blind] = [await flown(29, { rest: true }), await flown(29), await flown(29, { returnTo: null }), await flown(29, { services: { ...known, colonies: [] } }), await flown(29, { services: null })]
    const oneWay = Math.hypot(spot.x - home.x, spot.y - home.y) / leave.evaluation.speed.cruise.value / DAY

    assert.ok(oneWay < CYCLE / DAY && oneWay + 29 < 6 * CYCLE / DAY && 2 * oneWay + 29 > 6 * CYCLE / DAY, `${oneWay} days a way`)
    for (const result of [leave, wait]) {
      closeTo(craftIn(result, CRAFT + 1).ready.value, CYCLE / DAY)
      closeTo(craftIn(result, CRAFT).leave.way.rate, 10)
      // Five full cycles clear the carrier's seven months. Its clock then runs again from the last local cycle until the sixth fleet cycle.
      const away = (CYCLE - oneWay * DAY) / MONTH
      const end = 20 - 50 * CYCLE_MONTHS - (1 + 10 * (1 - away / 2)) * CYCLE_MONTHS
      const craft = craftIn(result, CRAFT)
      const ship = result.evaluation.ships.find(({ key }) => key === CRAFT)
      const line = deploymentSeries(result.evaluation, { keys: [CRAFT], points: 2 }).ships[0]

      assert.equal(craft.state, 'late')
      closeTo(craft.rest.planned.destination.value, 20)
      closeTo(craft.rest.planned.end.value, end)
      closeTo(ship.stops[0].deployment.departure.value, 20 - 50 * CYCLE_MONTHS)
      closeTo(ship.deployment.end.value, end)
      closeTo(line.months.at(-1), end)
      closeTo(line.share.at(-1), end / 2)
      closeTo(groupOf(result, FIRST).carrier.rest.planned.end.value, (oneWay + 29) / 30 - 5 * CYCLE_MONTHS)
      closeTo(craftIn(result, CRAFT + 2).ready.value, 6 * CYCLE / DAY)
    }
    // The mission ends with the stay, after five cycles of ten times their length.
    closeTo(craftIn(stay, CRAFT).rest.planned.end.value, 20 - 5 * 10 * CYCLE_MONTHS)
    assert.deepEqual([craftIn(stay, CRAFT).state, craftIn(stay, CRAFT + 2).state], ['late', 'blocked'])
    closeTo(craftIn(none, CRAFT + 1).ready.value, 4 * CYCLE / DAY)
    closeTo(craftIn(none, CRAFT).rest.planned.end.value, 20 - 6 * CYCLE_MONTHS)
    // Cycle 1 ends in this stay, but one that ends sooner would miss it: it brings back what the way does, and the least of the two for a craft without a crew.
    const short = await flown(4.9)

    assert.ok(oneWay < CYCLE / DAY && oneWay + 4.9 > CYCLE / DAY)
    closeTo(craftIn(short, CRAFT + 1).rest.planned.end.value, 0.5 - CYCLE_MONTHS)
    closeTo(craftIn(short, CRAFT + 2).rest.planned.end.value, 0.5)
    for (const days of [5.9, [4.9, 1], [1, 4.9]]) {
      const joined = await flown(days, { returnTo: null })

      closeTo(craftIn(joined, CRAFT + 1).ready.value, CYCLE / DAY)
      closeTo(craftIn(joined, CRAFT).rest.planned.end.value, 20 - 10 * CYCLE_MONTHS)
      closeTo(craftIn(joined, CRAFT + 2).rest.planned.end.value, 0.5)
    }
    // Cycle 6 ends in this one too, but only five fit in it whole: the sixth brings back a month a month, the slowest rate there is.
    const longer = await flown(29.5, { returnTo: null })

    assert.ok(oneWay + 29.5 > 6 * CYCLE / DAY && 6 * CYCLE / DAY > 29.5)
    closeTo(craftIn(longer, CRAFT).rest.planned.end.value, 20 - 51 * CYCLE_MONTHS)
    const open = await flown(29, { services: { ...known, census: new Map() } })

    assert.equal(craftIn(open, CRAFT + 1).state, 'unknown')
    isUnknown(craftIn(open, CRAFT + 1).ready)
    // Without what the places give, nothing after the arrival is told.
    assert.equal(craftIn(blind, CRAFT + 1).state, 'unknown')
    isUnknown(craftIn(blind, CRAFT + 1).ready)
    isUnknown(craftIn(blind, CRAFT + 1).rest.planned.end)
    closeTo(craftIn(blind, CRAFT + 1).rest.planned.destination.value, 0.5)

    // A first flight that cannot be timed, with a construction cycle due at once.
    db.query('update FCT_Game set LastGrowthTime = GameTime - 2 * MinConstructionPeriod where GameID = ?').run(save.scope.GameID)
    const { evaluation } = blind
    const flight = { ...evaluation.mission.segments[0], endSeconds: null }
    const dark = { leg: 0, seconds: 0, reason: 'the flight cannot be timed', place: spot.name }
    const untimed = { ...evaluation, blind: dark, mission: { ...evaluation.mission, segments: [flight, ...evaluation.mission.segments.slice(1).map((segment) => ({ ...segment, startSeconds: null, endSeconds: null }))] }, voyage: { ...evaluation.voyage, blind: dark } }
    const basis = await loadDeploymentBasis(save.database, save.scope, { type: 'fleet', id: save.fleet })
    const craft = craftIn(carrierReadiness(basis, untimed, await loadCarrierFacts(save.database, save.scope, save.fleet)), CRAFT + 1)

    assert.equal(craft.state, 'unknown')
    isUnknown(craft.ready)
    Object.values(craft.rest.planned).forEach((planned) => isUnknown(planned))
  })

  await planted('tanker: past the moment the fleet would run dry without its fuel there is no day and no planned figure', save, [plan(2), aged(`ShipID = ${FIRST}`, { months: 7 }), aged(fighters, { years: 0.3, months: 0.5 }), `update FCT_ShipClass set FuelTanker = 1, MinimumFuel = 0, FuelCapacity = 20000000, RefuellingRate = 900000 where ShipClassID = ${TANKER_CLASS}`, `insert into FCT_ClassComponent (GameID, ClassID, ComponentID, NumComponent) values (${GROUP.scope.GameID}, ${TANKER_CLASS}, ${REFUELLING}, 1)`, `update FCT_Ship set Fuel = 20000000 where ShipID = ${TANKER}`, `update FCT_Population set FuelStockpile = 0 where PopulationID = ${EARTH}`], async () => {
    const placeOf = (id) => ({ key: `colony:${id}`, kind: 'colony', group: 'colony', ...db.query('select b.Xcor as Xcor, b.Ycor as Ycor, p.SystemID, p.PopName as name from FCT_Population p join FCT_SystemBody b on b.SystemBodyID = p.SystemBodyID where p.PopulationID = ?').get(id) })
    const [earth, minerals] = [EARTH, MINERALS].map(placeOf)
    const jumpPoints = await loadJumpPoints(save.database, save.scope)
    const services = await loadMissionServices(save.database, save.scope)
    // Two days at the tanker, half a day to Gilbeau Minerals and 40 days there. Cycle 1 ends there, on day 4.98.
    const flown = () => read(save, { route: (basis) => missionRoute(basis, { destination: minerals, returnTo: null, jumpPoints, stops: [{ place: earth, phase: 'out', orders: ['refuel'], days: 2, rest: false }, { place: minerals, phase: 'back', orders: [], days: 40, rest: false }] }), services, reserves: { colony: () => null, ship: () => null, supplies: () => null } })
    const sure = craftIn(await flown(), CRAFT)

    assert.equal(sure.state, 'recovers')
    closeTo(sure.leave.clearAt, CYCLE)
    closeTo(sure.ready.value, 6 * CYCLE / DAY)
    // With fuel for a quarter of a day only the tanker takes the fleet there.
    const [{ burn }] = (await flown()).evaluation.ships.filter(({ key }) => key === FIRST).map(({ fuel }) => ({ burn: fuel.burn.value }))

    db.query('update FCT_Ship set Fuel = ? where FleetID = ? and MothershipID = 0').run(burn / 4, GROUP.fleet)
    const result = await flown()
    const craft = craftIn(result, CRAFT)
    const { carrier } = groupOf(result, FIRST)

    assert.deepEqual([result.evaluation.stop && result.evaluation.stop.reason, result.evaluation.blind], [null, null])
    assert.equal(craft.state, 'unknown')
    closeTo(result.mission.halt.seconds, 2.25 * DAY)
    assert.deepEqual([craft.maintenance.clearAt, craft.leave.clearAt], [null, null])
    ;[craft.ready, ...[craft, carrier].flatMap(({ clock, rest }) => [clock, rest]).flatMap(({ planned }) => Object.values(planned))].forEach((figure) => {
      isUnknown(figure)
      assert.ok(figure.inputs.missing.includes(result.evaluation.fuelBound.reason))
    })
  })

  await planted('commercial hangar and a stop with upkeep: the hangar does nothing, and what the place does is not claimed either way', save, [...commercialHangar, aged(fighters, { years: 0.3 })], async () => {
    const spot = db.query('select b.Xcor as Xcor, b.Ycor as Ycor, p.SystemID, p.PopName as name from FCT_Population p join FCT_SystemBody b on b.SystemBodyID = p.SystemBodyID where p.PopulationID = ?').get(MINERALS)
    const place = { key: `colony:${MINERALS}`, kind: 'colony', group: 'colony', ...spot }
    const jumpPoints = await loadJumpPoints(save.database, save.scope)
    const services = await loadMissionServices(save.database, save.scope)
    const craft = craftIn(await read(save, { route: (basis) => missionRoute(basis, { destination: place, returnTo: 'origin', jumpPoints, stops: [{ place, phase: 'back', orders: [], days: 29, rest: false }] }), services, kept: true }), CRAFT)

    assert.deepEqual([craft.state, craft.maintenance.state], ['unknown', 'unknown'])
    assert.ok(craft.ready.inputs.missing.join().includes(spot.name))
  })

  await check('fleet without carriers, and a class: no craft are shown', async () => {
    const { FleetID } = db.query('select f.FleetID from FCT_Fleet f where f.GameID = $game and f.RaceID = $race and exists (select 1 from FCT_Ship s where s.FleetID = f.FleetID) and not exists (select 1 from FCT_Ship s join FCT_ShipClass c on c.ShipClassID = s.ShipClassID where s.FleetID = f.FleetID and (c.ParasiteCapacity > 0 or s.MothershipID > 0 or s.AssignedMSID > 0)) limit 1').get({ $game: GROUP.scope.GameID, $race: GROUP.scope.RaceID })

    assert.equal((await read(save, { fleet: FleetID, days: 40 })).status, 'none')
    assert.deepEqual(carrierReadiness({ subject: { type: 'class', id: ICARUS } }, null, null), { status: 'planned', groups: [] })
  })
}

const onDerwent = async (save) => {
  const { db } = save
  const { GameTime: now, LastGrowthTime: last } = db.query('select GameTime, LastGrowthTime from FCT_Game where GameID = ?').get(DERWENT.scope.GameID)

  await check('as played: a commercial hangar leaves the clock of every military craft running', async () => {
    const result = await read(save, { days: 40 })
    const { craft, carrier } = result.groups[0]
    const rows = new Map(db.query('select ShipID, LastOverhaul from FCT_Ship where FleetID = ? and MothershipID > 0').all(DERWENT.fleet).map((row) => [row.ShipID, row]))

    assert.deepEqual([carrier.hangar.kind, carrier.hangar.status, carrier.rest.free, craft.length, rows.size], ['commercial', 'fits', true, 7, 7])
    craft.forEach(({ key, state, clock, ready }) => {
      closeTo(clock.now.value, (now - rows.get(key).LastOverhaul) / YEAR)
      closeTo(clock.planned.end.value, (now - rows.get(key).LastOverhaul + 40 * DAY) / YEAR)
      assert.equal(state, 'blocked')
      isUnknown(ready)
    })
  })

  await check('as played: craft of another fleet that are assigned to the carrier are named, not counted aboard', async () => {
    const { groups: [{ craft, carrier }] } = await read(save, { fleet: DERWENT.assigned, days: 40 })
    const names = db.query('select ShipName from FCT_Ship where AssignedMSID = ? and MothershipID = 0 order by ShipName').all(carrier.key).map(({ ShipName }) => ShipName)

    assert.deepEqual([craft.length, carrier.hangar.ships, names.length], [3, 3, 7])
    assert.deepEqual(carrier.absent.map(({ name }) => name).sort(), names)
  })

  await planted('between two cycles, away from any colony: the first cycle comes sooner, and a carrier without a limit counts as one cycle away', save, [`update FCT_Ship set LastShoreLeave = ${now - 0.5 * MONTH} where ShipID = ${CANBERRA}`], async () => {
    const result = await read(save, { days: 40 })
    const craft = craftIn(result, CANBERRA)
    // Canberra is planned for 0.2 months, so one cycle away is a ratio of 0.829 and a cycle gives back 0.449 months.
    const fall = CYCLE_MONTHS * (1 + 10 * (1 - CYCLE_MONTHS / 0.2))

    assert.equal(result.location.state, 'no')
    assert.ok(fall < 0.5 && 2 * fall > 0.5)
    closeTo(craft.leave.clearAt, CYCLE - (now - last) + CYCLE)
    assert.equal(craft.leave.here, null)
  })

  await planted('between two cycles: months aboard that are less than the time since the last one are not gone, and stay until the next', save, [`update FCT_Ship set LastShoreLeave = ${now - 200000} where ShipID = ${CANBERRA}`], async () => {
    const craft = craftIn(await read(save, { days: 0.5 }), CANBERRA)

    assert.ok(now - last > 200000 && 0.5 * DAY < CYCLE - (now - last))
    assert.equal(craft.leave.state, 'falls')
    closeTo(craft.rest.planned.end.value, 200000 / MONTH)
  })
}

try {
  for (const [specimen, run] of [[GROUP, onGroup], [DERWENT, onDerwent]]) {
    const copy = openCopy(specimen.file)

    if (copy) await run({ ...copy, scope: specimen.scope, fleet: specimen.fleet })
    else console.log(`SKIP ${specimen.file} is not present`)
  }
} finally {
  copies.forEach((db) => db.close())
  fs.rmSync(folder, { recursive: true, force: true })
}

console.log(`${passed} of ${checks} carrier readiness checks passed`)
