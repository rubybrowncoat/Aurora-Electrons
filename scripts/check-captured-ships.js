// Small hand-worked worlds exercise the public reader through SQLite. Only the in-memory rows are planted; every query made by the model runs read-only.
const fs = require('fs')
const path = require('path')
const { Database } = require('bun:sqlite')
const assert = require('./lib/bounded-assert')
const { loadUtilities } = require('./lib/utilities')
const { FIXTURE, fixturePath } = require('./lib/fixtures')
const { requireExports } = require('./lib/exports')

requireExports()
const tables = 'FCT_Game FCT_GameLog FCT_Race FCT_Ship FCT_ShipClass FCT_Shipyard FCT_HullDescription FCT_Fleet FCT_Species FCT_ClassComponent FCT_ShipDesignComponents FCT_DamagedComponent FCT_Population FCT_SystemBody FCT_RaceSysSurvey FCT_RaceJumpPointSurvey FCT_JumpPoint FCT_MoveOrders FCT_ShipCargo FCT_AlienRace FCT_NavalAdminCommand DIM_NavalAdminCommandType'.split(' ')
const headers = tables.map((table) => {
  const fd = fs.openSync(path.resolve(__dirname, '../.github/exports', `${table}.csv`), 'r')
  try {
    const buffer = Buffer.alloc(16384)
    const length = fs.readSync(fd, buffer, 0, buffer.length, 0)
    const header = buffer.toString('utf8', 0, length).split(/\r?\n/, 1)[0].trim()
    return `create table ${table} (${header.split(',').map((field) => `"${field}"`).join(', ')})`
  } finally { fs.closeSync(fd) }
})
const ids = { GameID: 1, RaceID: 7, ShipID: 11 }
const event = 'The alien ship ES Cedar 01 has surrended to our forces'
const addEvent = (time, text = event, race = 7, type = 178, game = 1, master = 0) => `insert into FCT_GameLog (GameID,RaceID,Time,MessageText,EventType,SystemID,PopulationID,Xcor,Ycor,IDType,SMOnly) values (${game},${race},${time},'${text}',${type},1,0,0,0,0,${master});`
const archive = { increments: [[3, 399, 1, [[400, 178, event, 1, 0, 0, 0, 0, 0, 1]]]], conflicts: [] }
const world = `
  insert into FCT_Game (GameID,GameTime) values (1,1000);
  insert into FCT_Race (GameID,RaceID,NPR,SpecialNPRID) values (1,7,0,0);
  insert into FCT_HullDescription (HullDescriptionID,HullAbbr) values (1,'ES');
  insert into FCT_RaceSysSurvey (GameID,RaceID,SystemID,Name) values (1,7,1,'Home'), (1,7,2,'Next');
  insert into FCT_Fleet (GameID,RaceID,FleetID,SystemID,Xcor,Ycor,AssignedPopulationID,CivilianFunction,ShippingLine,ParentCommandID,AvoidDanger,AvoidAlienSystems) values (1,7,1,1,0,0,0,0,0,0,0,0), (1,7,2,1,72000,0,2,0,0,0,0,0);
  insert into FCT_ShipClass (GameID,RaceID,ShipClassID,Crew,PlannedDeployment,MoraleCheckRequired,Size,EnginePower,FuelEfficiency,MilitaryEngines,ArkShip) values (1,7,1,30,1,1,10,40,0.5,1,0), (1,7,2,1,1,0,10,0,0,0,1);
  insert into FCT_Ship (GameID,RaceID,ShipID,FleetID,ShipClassID,ShipName,Destroyed,Constructed,CurrentCrew,OverhaulFactor,LastShoreLeave,MothershipID,TractorTargetShipID,TractorParentShipID,TractorTargetShipyardID,Fuel,MaintenanceState) values (1,7,11,1,1,'Cedar 01',0,300,1,0.01,-5183000,0,0,0,0,10,0), (1,7,12,2,2,'Ark',0,0,1,1,0,0,0,0,0,0,0);
  insert into FCT_ShipDesignComponents (GameID,SDComponentID,ComponentTypeID,ComponentValue,SpecialFunction) values (0,10,1,20,0), (0,11,17,100,7);
  insert into FCT_ClassComponent (GameID,ClassID,ComponentID,NumComponent) values (1,1,10,2), (1,2,11,1);
  insert into FCT_DamagedComponent (GameID,ShipID,ComponentID,Number) values (1,11,10,1);
  insert into FCT_Species (GameID,SpeciesID) values (1,1);
  insert into FCT_ShipCargo (GameID,ShipID,CargoTypeID,SpeciesID,Amount) values (1,12,1,1,2);
  insert into FCT_Population (GameID,RaceID,PopulationID,SystemID,SystemBodyID,PopName,Population) values (1,7,1,1,1,'Exactly one million',1), (1,7,2,1,2,'Ark colony',0.999999), (1,7,3,1,3,'Leave only',0.05), (1,7,4,2,4,'Beyond',2), (1,7,5,1,5,'No census',null), (1,8,6,1,6,'Foreign',9), (1,7,7,3,7,'Unknown system',9);
  insert into FCT_SystemBody (GameID,SystemID,SystemBodyID,Xcor,Ycor) values (1,1,1,5,0), (1,1,2,72000,0), (1,1,3,10,0), (1,2,4,0,0), (1,1,5,20,0), (1,1,6,30,0), (1,3,7,40,0);
`
const noReset = 'update FCT_Ship set LastShoreLeave = 100 where ShipID = 11;'
const adapter = (raw) => ({ query: async (sql) => [raw.query(sql).all()] })
const main = async () => {
  const { 'crew-recovery': model } = await loadUtilities(['crew-recovery'], { stubs: { 'electron-store': 'export default class Store {}', dayjs: 'const dayjs = () => ({}); dayjs.extend = () => {}; export default dayjs', 'dayjs/plugin/utc.js': 'export default {}', romanum: 'export default { toNumeral: String }', 'lodash/partition': 'export default () => [[], []]' } })
  const run = async (patch = '', record = null) => {
    const raw = new Database(':memory:')
    try {
      raw.exec(`${headers.join(';')};${world}${patch};pragma query_only = on`)
      return await model.loadCrewRecovery(adapter(raw), ids, record)
    } finally { raw.close() }
  }
  let passed = 0
  let total = 0
  const check = async (name, test) => {
    total++
    try { await test(); passed++; console.log(`PASS ${name}`) } catch (error) { console.error(`FAIL ${name}: ${error.stack || error}`) }
  }
  const base = await run()
  const candidate = (report, id = 2) => report.candidates.find((site) => site.id === id)
  const expectedRoute = { status: 'reachable', jumps: 0, km: 72000, seconds: 3600, fuel: 10 }
  const emptyRoute = (status) => ({ status, jumps: null, km: null, seconds: null, fuel: null })
  await check('exact reset, crew deficit and observed deployment', () => {
    assert.deepEqual(base.capture, { status: 'inferred', source: 'reset', time: null })
    assert.deepEqual([base.crewMissing, base.overhaulFactor, base.deployedSeconds, base.captureResetSeconds], [29, 0.01, 5184000, 5184000])
  })
  for (const change of ['LastShoreLeave = LastShoreLeave + 1', 'OverhaulFactor = 0.0101', 'CurrentCrew = 2']) {
    await check(`partial reset stays unknown: ${change}`, async () => {
      const report = await run(`update FCT_Ship set ${change} where ShipID = 11;`)
      assert.deepEqual(report.capture, { status: 'unknown', source: null, time: null })
      assert.equal(report.captureResetSeconds, null)
    })
  }
  await check('retained positive surrender reports event time, not deployment age', async () => {
    const report = await run(noReset + addEvent(300))
    assert.deepEqual(report.capture, { status: 'evidenced', source: 'log', time: 300 })
    assert.deepEqual([report.deployedSeconds, report.captureResetSeconds], [900, 5184000])
  })
  await check('wrong side, substring, wrong type, other game or race, preconstruction and future events provide no evidence', async () => {
    const rows = addEvent(600, 'ES Cedar 01 has surrended to another race') + addEvent(600, event.replace('01', '010')) + addEvent(600, event, 7, 45) + addEvent(600, event, 8) + addEvent(600, event, 7, 178, 2) + addEvent(299) + addEvent(1001)
    assert.equal((await run(noReset + rows)).capture.status, 'unknown')
  })
  await check('captor archive matches only the unique present name', async () => {
    assert.deepEqual((await run(noReset, archive)).capture, { status: 'evidenced', source: 'archive', time: 400 })
    assert.equal((await run(noReset + "update FCT_Ship set ShipName = 'Cedar 01' where ShipID = 12;" + addEvent(500), archive)).capture.status, 'unknown')
    assert.equal((await run(noReset, { ...archive, conflicts: [{ increment: [3, 399, 1] }] })).capture.status, 'unknown')
  })
  await check('one event in both sources is one witness; two surrender events are ambiguous', async () => {
    const retained = noReset + addEvent(400) + 'update FCT_GameLog set IncrementID = 3;'
    assert.deepEqual((await run(retained, archive)).capture, { status: 'evidenced', source: 'log', time: 400 })
    assert.equal((await run(retained + addEvent(450), archive)).capture.status, 'unknown')
    const alternate = { ...archive, increments: [[3, 399, 1, [[400, 178, event.replace('ES ', 'SX '), 1, 0, 0, 0, 0, 0, 1]]]] }
    assert.equal((await run(retained + "insert into FCT_HullDescription (HullDescriptionID,HullAbbr) values (2,'SX');", alternate)).capture.status, 'unknown')
  })
  await check('game-master-only events never identify a ship', async () => {
    const hidden = { ...archive, increments: [[3, 399, 1, [[400, 178, event, 1, 0, 0, 0, 0, 1, 1]]]] }
    assert.equal((await run(noReset + addEvent(450, event, 7, 178, 1, 1), hidden)).capture.status, 'unknown')
  })
  await check('known own colonies only; uncertain population separate; exact million and recreation-only excluded', async () => {
    assert.deepEqual(base.candidates.map((site) => [site.id, site.eligible]), [[2, true], [4, true], [5, null]])
    assert.equal(candidate(base).shoreLeave, true)
    assert.equal(candidate(base, 5).shoreLeave, null)
    const exactWithArk = await run('update FCT_ShipCargo set Amount = 1;')
    assert.equal(candidate(exactWithArk), undefined)
  })
  await check('50,000 inclusive for leave, not for crew; unread census can straddle the leave threshold', () => {
    const ship = { RaceNPR: 0, SpecialNPRID: 0, MoraleCheckRequired: 1, Training: 0, PlannedDeployment: 1 }
    const leave = (lo, hi) => model.colonyShoreLeave(ship, { totalPopulation: { lo: { m: lo, s: 6 }, hi: { m: hi, s: 6 } } })
    assert.equal(leave(49999n, 49999n), false)
    assert.equal(leave(50000n, 50000n), true)
    assert.equal(leave(49999n, 50000n), null)
  })
  for (const [title, patch] of [['no morale check', 'update FCT_ShipClass set MoraleCheckRequired = 0;'], ['no deployment', 'update FCT_ShipClass set PlannedDeployment = 0;'], ['NPR', 'update FCT_Race set NPR = 1;'], ['special race', 'update FCT_Race set SpecialNPRID = 2;'], ['Training', "insert into FCT_NavalAdminCommand (NavalAdminCommandID,AdminCommandTypeID) values (8,5); insert into DIM_NavalAdminCommandType (CommandTypeID,Description) values (5,'Training'); update FCT_Fleet set ParentCommandID = 8;"]]) {
    await check(`${title} precludes colony shore leave without changing replacement eligibility`, async () => {
      const site = candidate(await run(patch))
      assert.deepEqual([site.eligible, site.shoreLeave], [true, false])
    })
  }
  await check('one surviving engine at one percent: 20 km/s; 72,000 km uses exactly the fuel aboard', async () => {
    assert.equal(base.cruise, 20)
    assert.deepEqual(candidate(base).route, expectedRoute)
    const short = await run('update FCT_Ship set Fuel = 9.99 where ShipID = 11;')
    assert.deepEqual(candidate(short).route, { ...expectedRoute, status: 'out-of-fuel' })
  })
  await check('an explored stabilised transit is directional', async () => {
    const points = 'insert into FCT_JumpPoint (GameID,WarpPointID,SystemID,WPLink,Xcor,Ycor,JumpGateStrength) values (1,101,1,102,36000,0,1), (1,102,2,101,0,0,0); insert into FCT_RaceJumpPointSurvey (GameID,RaceID,WarpPointID,Charted,Explored,MilitaryRestricted) values (1,7,101,1,1,0), (1,7,102,1,1,0);'
    assert.deepEqual(candidate(await run(points), 4).route, { status: 'reachable', jumps: 1, km: 36000, seconds: 1800, fuel: 5 })
    assert.deepEqual(candidate(await run(points + 'update FCT_JumpPoint set JumpGateStrength = 0 where WarpPointID = 101;'), 4).route, emptyRoute('unknown'))
  })
  for (const [name, patch, status] of [['unresolved tow', 'update FCT_Ship set TractorParentShipID = 75 where ShipID = 11;', 'unknown'], ['unknown start', 'update FCT_Fleet set Xcor = null where FleetID = 1;', 'unknown'], ['unknown origin system', 'update FCT_Fleet set SystemID = 99 where FleetID = 1;', 'unknown'], ['all engines destroyed', 'update FCT_DamagedComponent set Number = 2;', 'blocked']]) {
    await check(`${name} has no invented time or fuel`, async () => assert.deepEqual(candidate(await run(patch)).route, emptyRoute(status)))
  }
  if (!fs.existsSync(fixturePath())) console.log('SKIP read-only fixture: save not installed')
  else {
    await check('read-only save: a ship with neither a surrender event nor the reset stays unknown', async () => {
      const raw = new Database(fixturePath(), { readonly: true })
      try {
        const ship = raw.query('select ShipID from FCT_Ship where GameID = ? and RaceID = ? and Destroyed = 0 and OverhaulFactor > 0.011 and not exists (select 1 from FCT_GameLog where GameID = FCT_Ship.GameID and RaceID = FCT_Ship.RaceID and EventType = 178 and instr(MessageText, FCT_Ship.ShipName) > 0) order by ShipID limit 1').get(FIXTURE.gameId, FIXTURE.raceId)
        assert.ok(ship, 'fixture has an independent no-evidence witness')
        const actual = await model.loadCrewRecovery(adapter(raw), { GameID: FIXTURE.gameId, RaceID: FIXTURE.raceId, ShipID: ship.ShipID })
        assert.equal(actual.capture.status, 'unknown')
        assert.equal(actual.captureResetSeconds, null)
        assert.notEqual(actual.overhaulFactor, null)
      } finally { raw.close() }
    })
  }
  console.log(`${passed} of ${total} checks passed`)
  if (passed !== total) process.exitCode = 1
}
main().catch((error) => { console.error(error); process.exitCode = 1 })
