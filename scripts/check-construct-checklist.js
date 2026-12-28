// Survey visibility, saved activation and the separate racial settlement gate on a played save and exact in-memory boundaries.
const fs = require('fs')
const { Database } = require('bun:sqlite')
const { constructBonus, loadMapFeatures } = require('../src/renderer/utilities/map-features')
const { fieldBonuses, loadResearchConstructs } = require('../src/renderer/utilities/research')
const { loadConstructChecklist } = require('../src/renderer/utilities/surveyed-sites')
const { checks } = require('../src/renderer/utilities/warnings/space')
const assert = require('./lib/bounded-assert')
const { strictRecords } = require('./lib/csv-records')
const { INTERIM } = require('./lib/fixtures')

const adapter = (db) => ({ query: async (sql) => [db.query(sql).all()] })
const selection = { GameID: 1, RaceID: 7 }
const warning = checks.find((check) => check.key === 'known-unexploited-constructs')
let passed = 0
const check = (name, body) => {
  body()
  console.log(`PASS ${name}`)
  passed++
}

const plant = (db) => {
  const tables = ['FCT_AncientConstruct', 'FCT_RaceSysSurvey', 'FCT_SystemBodySurveys', 'FCT_SystemBodyName', 'FCT_Star', 'DIM_ResearchField', 'FCT_Population', 'FCT_SystemBody', 'FCT_Fleet', 'FCT_Ship', 'FCT_ShipClass', 'FCT_ClassComponent', 'FCT_ShipDesignComponents', 'FCT_DamagedComponent', 'FCT_ShipCargo', 'FCT_MoveOrders', 'FCT_Species']
  for (const table of tables) {
    const columns = strictRecords(fs.readFileSync(`.github/exports/${table}.csv`, 'utf8').split(/\r?\n/, 1)[0])[0]
    db.exec(`create table ${table} (${columns.map((column) => `"${column}"`).join(', ')})`)
  }
  db.exec(`insert into FCT_RaceSysSurvey(GameID, RaceID, SystemID, Name) values (1,7,10,'Known'), (1,8,11,'Foreign');
    insert into FCT_Star(GameID, StarID, ComponentNumber) values (1,1,1);
    insert into DIM_ResearchField(ResearchFieldID, FieldName) values (3,'Sensors');
    insert into FCT_Fleet(GameID, RaceID, FleetID, AssignedPopulationID, CivilianFunction, Xcor, Ycor, SystemID) values (1,7,1,5,0,500,0,10);
    insert into FCT_Ship(GameID, ShipID, FleetID, ShipClassID, RaceID) values (1,1,1,1,7);
    insert into FCT_ShipClass(GameID, ShipClassID, ArkShip) values (1,1,1);
    insert into FCT_ClassComponent(GameID, ClassID, ComponentID, NumComponent) values (1,1,1,1);
    insert into FCT_ShipDesignComponents(GameID, SDComponentID, ComponentTypeID, SpecialFunction, ComponentValue) values (0,1,17,7,250000);
    insert into FCT_ShipCargo(GameID, ShipID, SpeciesID, CargoTypeID, Amount) values (1,1,1,1,250001);
    insert into FCT_Species(GameID, SpeciesID) values (1,1);`)
  for (let id = 1; id <= 13; id++) {
    db.query('insert into FCT_SystemBody(GameID,SystemBodyID,SystemID,StarID,BodyClass,PlanetNumber,Xcor,Ycor) values (1,?,?,1,1,?,?,0)').run(id, id === 12 ? 11 : 10, id, id * 100)
    db.query('insert into FCT_SystemBodySurveys(GameID,RaceID,SystemBodyID) values (?,?,?)').run(id === 13 ? 2 : 1, id === 11 ? 8 : 7, id)
    db.query('insert into FCT_AncientConstruct(GameID,AncientConstructID,SystemBodyID,Active,ResearchField,ResearchBonus,AncientConstructTypeID) values (1,?,?,?,?,?,0)').run(id, id, id === 4 ? 0 : id === 9 ? 2 : 1, id === 7 ? 99 : 3, id === 8 ? null : 1.5)
  }
  db.exec(`insert into FCT_Population(GameID, RaceID, PopulationID, SystemBodyID, SystemID, Population) values
    (1,7,1,1,10,0.999999), (1,7,2,2,10,1), (1,7,3,3,10,1.000001), (1,7,4,4,10,2000),
    (1,7,5,5,10,0.75), (1,7,6,6,10,0.6), (1,7,16,6,10,0.6), (1,7,7,7,10,null),
    (1,7,9,9,10,1), (1,8,10,10,10,5), (2,7,20,10,10,5);
    insert into FCT_SystemBodySurveys(GameID,RaceID,SystemBodyID) values (1,7,6);`)
}

const boundary = async () => {
  const db = new Database(':memory:')
  try {
    plant(db)
    const database = adapter(db)
    const sites = await loadConstructChecklist(database, selection)
    const site = (id) => sites.find((item) => item.id === id)
    const populations = (id) => site(id).colonies.map((colony) => [colony.population, colony.gap, colony.eligible])
    check('only the selected game, body survey and known system admit a construct', () => {
      assert.deepEqual(sites.map((row) => row.id), [1, 2, 3, 4, 5, 6, 7, 8, 9, 10])
      assert.equal(site(10).active, true)
      assert.deepEqual(site(10).colonies, [], 'foreign colonies and other games cannot settle a site')
    })
    check('the inclusive million boundary is evaluated before rounding', () => {
      assert.deepEqual(populations(1), [[0.999999, 0.000001, false]], 'one person short')
      assert.deepEqual(populations(2), [[1, 0, true]], 'exactly one million qualifies')
      assert.deepEqual(populations(3), [[1.000001, 0, true]], 'one person above the threshold')
    })
    check('a large settlement cannot activate a dormant site or disclose its research', () => {
      assert.deepEqual(populations(4), [[2000, 0, true]])
      assert.deepEqual([site(4).active, site(4).field, site(4).bonus, site(4).racialPercent, constructBonus(site(4)).value], [false, null, null, null, null])
    })
    check('eligible Ark occupants fill the exact quarter-million gap up to berth capacity', () => {
      assert.deepEqual(populations(5), [[1, 0, true]])
      assert.equal(site(5).racialPercent, 5, 'a local 50% bonus adds 5 percentage points to the racial field')
    })
    check('two colonies and repeated surveys cannot pool or duplicate population', () => {
      assert.deepEqual(populations(6), [[0.6, 0.4, false], [0.6, 0.4, false]])
    })
    check('missing field, unknown population, absent bonus and malformed activation remain distinct', () => {
      assert.deepEqual(populations(7), [[null, null, null]])
      assert.equal(site(7).field, null)
      assert.equal(constructBonus(site(7)).value, 50)
      assert.equal(site(8).field, 'Sensors')
      assert.equal(constructBonus(site(8)).status, 'unavailable')
      assert.deepEqual([site(9).active, site(9).field, site(9).bonus], [null, null, null])
    })
    const rows = await warning.read({ database, ...selection })
    check('the warning separates unknown activation and population from proven blockers', () => {
      assert.deepEqual(rows.map((row) => [row.id, row.signature, row.unevaluated?.status]), [
        ['construct:1', 'active|lacking', undefined],
        ['construct:4', 'dormant|populated', undefined],
        ['construct:6', 'active|lacking', undefined],
        ['construct:7', null, 'unavailable'],
        ['construct:8', 'active|unpopulated', undefined],
        ['construct:9', null, 'unavailable'],
        ['construct:10', 'active|unpopulated', undefined],
      ])
    })
  } finally {
    db.close()
  }
}

// A null owner can withhold a field bonus but cannot make a short colony qualify. Use a fresh snapshot for each side of the threshold.
const ownership = async () => {
  for (const population of [2, 0.5]) {
    const db = new Database(':memory:')
    try {
      plant(db)
      db.exec('delete from FCT_AncientConstruct where AncientConstructID != 2')
      db.query('update FCT_Population set RaceID = null, Population = ? where PopulationID = 2').run(population)
      const database = adapter(db)
      const [site] = await loadConstructChecklist(database, selection)
      const [row] = await warning.read({ database, ...selection })
      const bonuses = fieldBonuses(await loadResearchConstructs(database, selection))

      check(`unknown ownership at ${population} million: checklist, warning and racial research`, () => {
        const [colony] = site.colonies

        assert.deepEqual([colony.population, colony.gap], [null, null], 'neither the residents nor the settlement gap can be assigned to the selected race')
        if (population === 2) {
          assert.equal(colony.eligible, null)
          assert.equal(row.unevaluated.status, 'unavailable')
          assert.equal(bonuses[3], null, 'the unknown owner could contribute five percentage points in field 3')
        } else {
          assert.equal(colony.eligible, false)
          assert.equal(row.unevaluated, undefined)
          assert.equal(row.signature, 'active|lacking')
          assert.deepEqual(bonuses, {}, 'the short colony cannot contribute even if it belongs to the selected race')
        }
      })
    } finally {
      db.close()
    }
  }
}

const played = async () => {
  if (!fs.existsSync(INTERIM.file)) {
    console.log(`SKIP ${INTERIM.file} missing`)
    return
  }
  const db = new Database(INTERIM.file, { readonly: true })
  try {
    const features = await loadMapFeatures(adapter(db), { GameID: INTERIM.gameId, RaceID: INTERIM.raceId })
    const sites = Object.values(features).flatMap((system) => system.constructs).sort((a, b) => a.id - b.id)
    check('played map: only two of four surveyed active constructs have a qualifying colony', () => {
      assert.deepEqual(sites.map((site) => [site.id, site.active, constructBonus(site).value, site.colonies.map((colony) => colony.eligible)]), [
        [520, true, 100, [true]],
        [521, true, 100, [true]],
        [522, true, 100, []],
        [523, true, 80, []],
      ])
    })
  } finally {
    db.close()
  }
}

boundary().then(ownership).then(played).then(() => console.log(`${passed} of ${passed} construct checklist checks passed`)).catch((error) => {
  console.error(error)
  console.log(`${passed} of ${passed + 1} construct checklist checks passed`)
  process.exitCode = 1
})
