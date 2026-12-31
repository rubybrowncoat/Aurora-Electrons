// Check naval-order-of-battle and the ground organisation through the CSV and Markdown branch exports. The rows below belong to a separate game on an in-memory copy of the fresh save.
const fs = require('fs')
const path = require('path')
const { Database } = require('bun:sqlite')
const assert = require('./lib/bounded-assert')
const { strictRecords } = require('./lib/csv-records')
const { loadUtilities } = require('./lib/utilities')

const requireOf = (specifier) => `import { createRequire } from 'node:module'\nexport default createRequire(${JSON.stringify(path.resolve('package.json'))})(${JSON.stringify(specifier)})`
const stubs = { dayjs: requireOf('dayjs'), 'dayjs/plugin/utc.js': requireOf('dayjs/plugin/utc.js'), romanum: 'export default { toNumeral: String }' }
const ids = { GameID: 700, RaceID: 700001 }
const detail = 'Hull or class summary'
const database = (db) => ({ query: async (sql) => [db.query(sql).all()] })

const planted = `
  insert into FCT_Race (GameID,RaceID,chkUseHullNumbers) values (700,700001,1);
  insert into FCT_NavalAdminCommand (GameID,RaceID,NavalAdminCommandID,AdminCommandName,ParentAdminCommandID) values (700,700001,700001,'Home',0),(700,700001,700002,'Patrol',700001),(700,700001,700003,'Reserve',700001);
  insert into FCT_RaceSysSurvey (GameID,RaceID,SystemID,Name,Xcor,Ycor) values (700,700002,100,'Foreign',1,1),(700,700001,100,'Alfa, [West]',2,2);
  insert into FCT_Fleet (GameID,RaceID,FleetID,FleetName,ParentCommandID,ShippingLine,SystemID) values (700,700001,700010,'Vanguard',700002,0,100),(700,700001,700011,'Traders',700002,5,100),(700,700001,700012,'Rear',700003,0,101);
  insert into FCT_SubFleets (GameID,RaceID,SubFleetID,SubFleetName,ParentFleetID,ParentSubFleetID) values
    (700,700001,700020,'Screen',700010,0),(700,700001,700021,'Wing',700010,700020),(700,700001,700022,'Convoy',700011,0),
    (700,700002,700023,'Foreign',700010,0),(701,700001,700024,'Elsewhere',700010,0);
  insert into FCT_ShipClass (GameID,RaceID,ShipClassID,ClassName,Size,HullDescriptionID,ClassHullNumbers) values
    (700,700001,700030,'Zenith',60,5,1),(700,700001,700031,'Birch',100,3,0),(700,700001,700032,'Atlas',100,22,1),(700,700001,700033,'Cobalt',20,22,1),(700,700001,700034,'Midge',5,15,1);
  insert into FCT_Ship (GameID,RaceID,ShipID,ShipName,ShipClassID,HullNumber,FleetID,SubFleetID,MothershipID,ShippingLineID) values
    (700,700001,700040,'Tern',700030,7,700010,0,0,0),(700,700001,700041,'Gull',700030,12,700010,0,0,0),
    (700,700001,700042,'Albatross',700031,8,700010,0,0,0),(700,700001,700043,'Petrel',700032,16,700010,0,0,0),(700,700001,700044,'Gannet',700033,20,700010,0,0,0),
    (700,700001,700045,'Drake',700031,5,700010,700020,0,0),(700,700001,700046,'Osprey',700032,4,700010,700021,0,0),
    (700,700001,700047,'Swift',700034,3,700010,700021,700046,0),(700,700001,700048,'Wren',700034,2,0,0,700047,0),
    (700,700001,700049,'Merchant',700032,1,700011,700022,0,0),(700,700001,700050,'Private',700030,2,700010,0,0,5),
    (700,700002,700051,'Foreign',700030,3,700010,0,0,0),(701,700001,700052,'Elsewhere',700030,4,700010,0,0,0),
    (700,700001,700053,'Stray',700099,6,700012,0,700099,0),(700,700001,700054,'LoopA',700034,7,700012,0,700055,0),(700,700001,700055,'LoopB',700034,8,700012,0,700054,0);
  insert into FCT_Ranks (GameID,RaceID,RankID,RankType,Priority) values (700,700001,700001,1,5),(700,700001,700002,1,4);
  insert into FCT_GroundUnitFormationTemplate (GameID,RaceID,TemplateID,Name,SymbolType,EchelonLevel) values (700,700001,700001,'Fixed',5,9),(700,700001,700002,'Automatic',0,0);
  insert into FCT_GroundUnitFormation (GameID,RaceID,FormationID,Name,ParentFormationID,OriginalTemplateID,RequiredRank,FormationSymbol) values
    (700,700001,700010,'First',0,700001,700001,3),(700,700001,700011,'Second',700010,700002,700002,3),(700,700001,700012,'Third',0,700002,0,3);
  insert into FCT_GroundUnitClass (GameID,GroundUnitClassID,ClassName,BaseType,Size,STOWeapon) values (700,700020,'Rifle',0,3,0),(700,700021,'Armoured car',1,7,0),(700,700022,'Rifle',0,1,0);
  insert into FCT_GroundUnitFormationElement (GameID,ElementID,FormationID,ClassID,Units) values
    (700,700001,700010,700021,2),(700,700002,700010,700020,3),(700,700003,700010,700020,2),(700,700004,700010,700022,1),
    (700,700005,700011,700020,8),(700,700006,700012,700099,4);
`

let passed = 0
let total = 0
const check = (name, fn) => {
  total++
  try {
    fn()
    passed++
  } catch (error) {
    console.error(name, error)
    process.exitCode = 1
  }
}

const table = (csv) => {
  const [header, ...records] = strictRecords(csv)
  const rows = new Map()

  for (const cells of records) {
    assert.equal(cells.length, header.length, 'CSV record width')
    const row = Object.fromEntries(header.map((column, index) => [column, cells[index]]))
    const key = `${row.Kind}:${row.ID}`

    assert.ok(!rows.has(key), `duplicate ${key}`)
    rows.set(key, row)
  }

  return rows
}

const bullets = (text) => text.split('\n').filter((line) => /^ *- /.test(line))
const shipIds = (rows) => [...rows.values()].filter((row) => row.Kind === 'ship').map((row) => Number(row.ID)).sort((a, b) => a - b)

const navy = async (db, { loadNavalHierarchy, hierarchyCsv, hierarchyMarkdown, hierarchyExport }) => {
  const load = (shippingLines = false) => loadNavalHierarchy(database(db), { ...ids, orderOfBattle: true, shippingLines })
  const model = await load()
  const csv = (options, source = model) => table(hierarchyCsv(source, 'naval', options))
  const rows = csv()
  const fleet = 'fleet:700010'
  const wing = 'sub-fleet:700021'
  const root = `command:700001/command:700002/${fleet}`
  const nested = `${root}/sub-fleet:700020/${wing}`
  const classes = '2 Zenith; 1 Atlas; 1 Birch; 1 Cobalt'
  const hulls = '2 Carrier; 2 Destroyer; 1 Frigate'

  check('naval rows include the carrier chain and broken links once, without other races, games or shipping lines', () => {
    assert.deepEqual(shipIds(rows), [700040, 700041, 700042, 700043, 700044, 700045, 700046, 700047, 700048, 700053, 700054, 700055])
    assert.deepEqual([...rows.keys()].filter((key) => !key.startsWith('ship:')).sort(), ['command:700001', 'command:700002', 'command:700003', fleet, 'fleet:700012', 'sub-fleet:700020', wing])
    assert.equal(rows.get('ship:700045')['Path IDs'], `${root}/sub-fleet:700020/ship:700045`)
    assert.equal(rows.get('ship:700048')['Path IDs'], `${nested}/ship:700046/ship:700047/ship:700048`)
    assert.equal(rows.get('ship:700048')['Parent ID'], '700047')
    assert.match(rows.get('ship:700046').Parasites, /Swift/)
    assert.match(rows.get('ship:700047').Parasites, /Osprey/)
    assert.match(rows.get('ship:700048').Parasites, /Swift/)
  })
  check('direct class and hull counts sort by total size then name', () => {
    // Zenith totals 120 HS. The two carrier classes together also total 120 HS, ahead of the frigate at 100 HS.
    assert.equal(rows.get(fleet)[detail], classes)
    assert.equal(rows.get('sub-fleet:700020')[detail], '1 Birch')
    assert.equal(rows.get(wing)[detail], '1 Atlas; 2 Midge')
    assert.equal(csv({ shipDetail: 'hull' }).get(fleet)[detail], hulls)
    assert.match(rows.get('ship:700040')[detail], /Zenith/)
    assert.match(rows.get('ship:700040')[detail], /Destroyer/)
  })
  check('the race survey supplies the system and an unknown class is not a zero count', () => {
    assert.equal(rows.get(fleet).System, 'Alfa, [West]')
    assert.equal(rows.get('fleet:700012').System, 'not read')
    assert.match(rows.get('ship:700053')[detail], /not read/)
  })
  check('individual ships sort by size, hull abbreviation and name and respect the class flag', () => {
    const individual = csv({ shipDetail: 'individual' })
    assert.equal(individual.get(fleet)[detail], 'CV-16 Petrel; FF Albatross; DD-12 Gull; DD-07 Tern; CV-20 Gannet')
    assert.match(individual.get(wing)[detail], /FAC-03 Swift .*Osprey/)
  })
  check('patrol branch nests the embarked ship with no fleet and escapes the system name', () => {
    const lines = bullets(hierarchyMarkdown(model, 'naval', 'Empire', 'command:700002'))
    assert.equal(lines.length, 13)
    assert.ok(lines.some((line) => line.startsWith('    - Vanguard ') && line.includes(classes) && line.includes('Alfa, \\[West\\]')))
    assert.ok(lines.some((line) => line.startsWith('            - Wing ') && line.includes('1 Atlas; 2 Midge')))
    assert.ok(lines.some((line) => line.startsWith('                        - Wren ') && line.includes('Swift')))
    assert.doesNotMatch(lines.join('\n'), /Rear|LoopA|Stray|Traders|Merchant/)
  })
  check('hiding parasites removes them from rows, counts and branch details', () => {
    const options = { shipDetail: 'hull', includeParasites: false, includeSystem: false }
    const hidden = csv(options)
    assert.deepEqual(shipIds(hidden), [700040, 700041, 700042, 700043, 700044, 700045, 700046])
    assert.equal(hidden.get(wing)[detail], '1 Carrier')
    assert.equal(hidden.get(fleet).System, '')
    const branch = hierarchyExport(model, 'naval', 'markdown', 'Empire', 'command:700002', options).text
    assert.equal(bullets(branch).length, 11)
    assert.ok(branch.includes(hulls))
    assert.doesNotMatch(branch, /Swift|Wren|Alfa|Fast Attack Craft/)
  })
  check('no ships leaves the command, fleets and sub-fleets without ship details', () => {
    const hidden = csv({ shipDetail: 'none' })
    assert.equal(hidden.size, 7)
    assert.deepEqual(shipIds(hidden), [])
    assert.ok([...hidden.values()].every((row) => row[detail] === '' && row.Parasites === ''))
    assert.equal(hidden.get(wing)['Path IDs'], nested)
  })
  const shipping = csv({}, await load(true))
  check('shipping lines include the civilian sub-fleet and the private ship in the naval fleet', () => {
    assert.equal(shipping.get('ship:700049')['Path IDs'], 'command:700001/command:700002/fleet:700011/sub-fleet:700022/ship:700049')
    assert.equal(shipping.get(fleet)[detail], '3 Zenith; 1 Atlas; 1 Birch; 1 Cobalt')
    assert.equal(shipping.get('ship:700050')['Shipping line'], 'yes')
  })
  db.run('update FCT_Ship set FleetID = 700012, SubFleetID = 0 where ShipID = 700047')
  const displaced = await load()
  check('a stale fleet link cannot put carried ships into a different branch summary', () => {
    const moved = csv({}, displaced)
    const patrol = hierarchyMarkdown(displaced, 'naval', 'Empire', 'command:700002')
    const reserve = hierarchyMarkdown(displaced, 'naval', 'Empire', 'command:700003')

    assert.equal(moved.get('ship:700048')['Path IDs'], `${nested}/ship:700046/ship:700047/ship:700048`)
    assert.equal(moved.get(wing)[detail], '1 Atlas; 2 Midge')
    assert.match(moved.get('fleet:700012')[detail], /^2 Midge;/)
    assert.ok(['Swift', 'Wren', '1 Atlas; 2 Midge'].every((value) => patrol.includes(value)))
    assert.doesNotMatch(reserve, /Swift|Wren/)
    assert.match(reserve, /2 Midge;/)
  })
  db.run('update FCT_Ship set FleetID = 700010, SubFleetID = 700021 where ShipID = 700047')
  db.run('update FCT_Race set chkUseHullNumbers = 0 where RaceID = 700001')
  const unnumbered = csv({ shipDetail: 'individual' }, await load())
  check('the race can suppress even a numbered class', () => {
    assert.equal(unnumbered.get(fleet)[detail], 'CV Petrel; FF Albatross; DD Gull; DD Tern; CV Gannet')
    assert.doesNotMatch(unnumbered.get('ship:700047').Parasites, /CV-04/)
  })
  db.exec('update FCT_SubFleets set ParentSubFleetID = 700021 where SubFleetID = 700020')
  const loop = csv({}, await load())
  check('a loop in the sub-fleets breaks at the lower ID and neither branch loses ships', () => {
    assert.equal(loop.get('sub-fleet:700020')['Parent kind'], 'fleet')
    assert.equal(loop.get(wing)['Parent ID'], '700020')
    assert.equal(loop.get('ship:700046')['Path IDs'], `${nested}/ship:700046`)
    assert.deepEqual(shipIds(loop), shipIds(rows))
    assert.ok(loop.get(wing).Note.includes('sub-fleet-cycle'))
  })
  db.exec('update FCT_SubFleets set ParentSubFleetID = 0 where SubFleetID = 700020')
  db.exec('drop table FCT_RaceSysSurvey; alter table FCT_Ship rename column MothershipID to MissingCarrier')
  const partial = csv({}, await load())
  check('missing survey and carrier links leave class and sub-fleet data readable', () => {
    assert.equal(partial.get(fleet).System, 'not read')
    assert.equal(partial.get('ship:700047').Parasites, 'not read')
    assert.equal(partial.get(fleet)[detail], classes)
    assert.equal(partial.get('ship:700046')['Path IDs'], `${nested}/ship:700046`)
  })
  db.exec('drop table FCT_SubFleets; alter table FCT_Ship rename column ShipClassID to MissingClass')
  const absent = csv({}, await load())
  check('missing sub-fleets and class links retain the ships without inventing totals', () => {
    assert.deepEqual(shipIds(absent), [700040, 700041, 700042, 700043, 700044, 700045, 700046, 700047, 700048, 700053, 700054, 700055])
    assert.equal(absent.get('ship:700046')['Path IDs'], `${root}/ship:700046`)
    assert.equal(absent.get(fleet)[detail], 'not read')
  })
}

const ground = async (db, { loadGroundFormationPosts, hierarchyCsv, hierarchyMarkdown }) => {
  const model = await loadGroundFormationPosts(database(db), ids)
  const rows = table(hierarchyCsv(model, 'ground'))
  const first = rows.get('formation:700010')
  const second = rows.get('formation:700011')
  const third = rows.get('formation:700012')

  check('template settings override the elements and rank, Auto uses infantry and the second ground rank', () => {
    assert.deepEqual([first.Symbol, first.Echelon], ['Artillery', 'Brigade'])
    assert.deepEqual([second.Symbol, second.Echelon], ['Infantry', 'Battalion'])
    assert.deepEqual([third.Symbol, third.Echelon], ['not read', 'not read'])
    assert.match(third.Units, /not read/)
  })
  check('ground units combine by class ID, not name, in order of total mass', () => {
    // The two Rifle classes weigh 15 t and 1 t. The armoured cars weigh 14 t together.
    assert.equal(first.Units, '5 Rifle; 2 Armoured car; 1 Rifle')
    assert.equal(second.Units, '8 Rifle')
  })
  check('the formation branch lists each formation with its own organisation and units', () => {
    const lines = bullets(hierarchyMarkdown(model, 'ground', 'Empire', 'formation:700010'))
    assert.equal(lines.length, 2)
    assert.ok(['First', 'Artillery', 'Brigade', '5 Rifle; 2 Armoured car; 1 Rifle'].every((value) => lines[0].includes(value)))
    assert.ok(['Second', 'Infantry', 'Battalion', '8 Rifle'].every((value) => lines[1].includes(value)))
  })
}

const terraforming = async (db, { loadNavalHierarchy, hierarchyCsv }) => {
  const model = await loadNavalHierarchy(database(db), { GameID: 161, RaceID: 909, orderOfBattle: true })
  const rows = table(hierarchyCsv(model, 'naval'))

  check('Sol Tug has one Giessen directly and one in Sol Tug 02', () => {
    const fleet = rows.get('fleet:624318')
    const sub = rows.get('sub-fleet:1')
    assert.deepEqual([fleet.Name, fleet.System, fleet[detail]], ['Sol Tug', 'Sol', '1 Giessen Mk.II'])
    assert.deepEqual([sub.Name, sub['Parent ID'], sub[detail]], ['Sol Tug 02', '624318', '1 Giessen Mk.II'])
    assert.equal(rows.get('ship:272582')['Parent kind'], 'fleet')
    assert.equal(rows.get('ship:272582')['Parent ID'], '624318')
    assert.equal(rows.get('ship:273017')['Parent kind'], 'sub-fleet')
    assert.equal(rows.get('ship:273017')['Parent ID'], '1')
  })
}

const main = async () => {
  const modules = await loadUtilities(['naval-hierarchy', 'ground-formations', 'hierarchy-export'], { stubs })
  const api = { ...modules['naval-hierarchy'], ...modules['ground-formations'], ...modules['hierarchy-export'] }
  const fresh = 'saves/AuroraDB-330-fresh.db'
  const played = 'saves/AuroraDB-330-thexruler-terraforming.db'

  if (fs.existsSync(fresh)) {
    const db = Database.deserialize(fs.readFileSync(fresh))
    try {
      db.exec(planted)
      await ground(db, api)
      await navy(db, api)
    } finally {
      db.close()
    }
  } else {
    console.log(`SKIP ${fresh} missing: planted naval and ground rows`)
  }

  if (fs.existsSync(played)) {
    const db = new Database(played, { readonly: true })
    try {
      await terraforming(db, api)
    } finally {
      db.close()
    }
  } else {
    console.log(`SKIP ${played} missing: Sol Tug sub-fleet`)
  }
}

main().catch((error) => {
  console.error(error)
  process.exitCode = 1
}).finally(() => console.log(`${passed} of ${total} checks passed`))
