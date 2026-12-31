const fs = require('fs')
const { Database } = require('bun:sqlite')
const assert = require('./lib/bounded-assert')
const { loadUtilities } = require('./lib/utilities')

const database = (db) => ({
  query: async (sql, { replacements }) => [db.query(sql.replace(/:(\w+)/g, (_, key) => [].concat(replacements[key]).join(','))).all()],
})

const planted = `
  insert into FCT_OrdnanceSeries values (1,'Scout',700,1),(1,'Foreign',700,2),(1,'Other game',701,1);
  insert into FCT_OrdnanceSeriesMissileType values (1,900001,700,10,1),(1,900003,700,30,1),(1,900002,700,20,1),(1,900004,700,15,2),(1,900004,701,15,1);
  insert into FCT_MissileType (GameID,MissileID,Name,Size,ShipDecoy) values (700,900001,'I',1,0),(700,900002,'II',2,0),(700,900003,'III',2,0),(700,900004,'Probe',1,0);
  insert into FCT_ShipClass (GameID,RaceID,ShipClassID,ClassName,MagazineCapacity,Collier) values (700,1,700001,'Scout',16,0),(700,1,700002,'Supply',100,1),(700,2,700003,'Foreign',100,1);
  insert into FCT_Fleet (GameID,RaceID,FleetID,FleetName,OrbitBodyID) values (700,1,800001,'Local',12),(700,1,800002,'Away',0),(700,2,800003,'Foreign',12);
  insert into FCT_Ship (GameID,RaceID,ShipID,ShipName,ShipClassID,FleetID) values (700,1,800001,'One',700001,800001),(700,1,800002,'Two',700001,800002),(700,1,800003,'Collier',700002,800001),(700,2,800004,'Foreign',700003,800003);
  insert into FCT_ClassOrdnanceTemplate values (700,700001,900002,2),(700,700001,900003,6),(700,700001,900004,1),(701,700001,900003,50),(700,700003,900003,60);
  insert into FCT_ShipOrdnanceTemplate (GameID,ShipID,MissileID,Amount) values (700,800002,900002,4),(701,800001,900003,80);
  insert into FCT_ShipWeapon values (700,800001,900002,4),(700,800001,900001,1),(700,800003,900001,3),(701,800001,900003,90),(700,800004,900003,40);
  insert into FCT_Population (GameID,RaceID,PopulationID,PopName,SystemBodyID) values (700,1,900001,'Port',12),(700,1,900002,'Outpost',13),(700,2,900003,'Foreign',12);
  insert into FCT_PopulationInstallations (GameID,PopID,PlanetaryInstallationID,Amount) values (700,900001,33,1),(701,900002,33,1);
  insert into FCT_PopulationWeapon values (700,900001,900002,4),(700,900001,900004,1),(700,900002,900003,10),(701,900001,900003,100),(700,900003,900003,200);
`

const main = async () => {
  const { 'ordnance-stock': { loadOrdnance, localSource, ordnanceRows } } = await loadUtilities(['ordnance-stock'])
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
  const fresh = 'saves/AuroraDB-330-fresh.db'
  if (fs.existsSync(fresh)) {
    const db = Database.deserialize(fs.readFileSync(fresh))
    try {
      db.exec(planted)
      const read = () => loadOrdnance(database(db), { GameID: 700, RaceID: 1 })
      const data = await read()
      const rows = (key, fleet = null) => ordnanceRows(data, fleet, data.sources.find((source) => source.key === key))
      const port = rows('colony:900001')
      const top = port.find((row) => row.request.item.MissileID === 900003)
      const override = port.find((row) => row.override)
      check('own orbit, stock and fleets only', () => {
        assert.deepEqual(data.sources.map((entry) => entry.key).sort(), ['colony:900001', 'colony:900002', 'ship:800003'])
        assert.equal(localSource(data, 800001), 'colony:900001')
        assert.equal(localSource(data, 800002), null)
        assert.deepEqual(data.fleets.map((fleet) => fleet.id).sort(), [800001, 800002])
      })
      check('descending priority, reserved alternatives and single design outside series', () => {
        assert.deepEqual(top.counts.map(({ option, loaded, stock }) => [option.Name, option.priority, loaded, stock]), [['III', 30, 0, 0], ['II', 20, 4, 4], ['I', 10, 1, 0]])
        assert.deepEqual([top.request.amount, top.short, top.supply], [6, 3, 3])
        assert.deepEqual(port.find((row) => row.request.item.Name === 'Probe').counts.map((line) => line.option.Name), ['Probe'])
      })
      check('override replaces the class and receives only stock left by the first ship', () => {
        assert.deepEqual(port.map((row) => row.ships.map((detail) => detail.ship.ShipID)).flat().sort(), [800001, 800001, 800001, 800002])
        assert.deepEqual(override.counts.map((line) => line.option.Name), ['II', 'I'])
        assert.deepEqual([override.short, override.supply], [4, 1])
        assert.equal(rows('colony:900001', 800002)[0].supply, 4)
      })
      check('stock without a transfer point remains visible but cannot supply ships', () => {
        const row = rows('colony:900002').find((row) => row.request.item.Name === 'III')
        assert.deepEqual([row.counts[0].stock, row.supply], [10, 0])
      })
      check('collier shares its magazine only with its fleet', () => {
        const collier = rows('ship:800003')
        assert.deepEqual(collier.find((row) => row.request.item.Name === 'III').counts.map((line) => line.supply), [0, 0, 3])
        assert.equal(collier.find((row) => row.override).supply, 0)
      })
      db.exec('update FCT_ShipClass set MagazineCapacity=13 where ShipClassID=700001; update FCT_MissileType set Size=0.1 where MissileID=900004; update FCT_ClassOrdnanceTemplate set Amount=20 where GameID=700 and MissileID=900004; update FCT_PopulationWeapon set Amount=11 where GameID=700 and MissileID=900004')
      const limited = await read()
      const limitedRows = ordnanceRows(limited, 800001, limited.sources.find((entry) => entry.key === 'colony:900001'))
      check('higher missile ID consumes magazine first, size and stock cap each draw', () => {
        assert.equal(limitedRows.find((row) => row.request.item.Name === 'Probe').supply, 11)
        assert.equal(limitedRows.find((row) => row.request.item.Name === 'III').supply, 1)
      })
      db.exec('delete from FCT_ShipWeapon where GameID=700 and ShipID=800001 and MissileID=900002; update FCT_ShipWeapon set Amount=5 where GameID=700 and ShipID=800001')
      const shared = await read()
      check('one fallback cannot fill two requests', () => {
        const series = ordnanceRows(shared, 800001).filter((row) => row.request.item.seriesId === 1)
        assert.deepEqual(series.map((row) => row.short), [3, 0])
      })
      db.exec('alter table FCT_PopulationWeapon rename column Amount to Absent')
      const failure = await read().then(() => null, (error) => error)
      check('unread stock rejects the report instead of supplying zero', () => assert.ok(failure))
    } finally {
      db.close()
    }
  } else console.log(`SKIP missing ${fresh}`)
  for (const [file, GameID] of [['331-watem-harvestbalance', 163], ['320-fetterkrolle-4-branch2', 161]]) {
    const path = `saves/AuroraDB-${file}.db`
    if (!fs.existsSync(path)) {
      console.log(`SKIP missing ${path}`)
      continue
    }
    const db = new Database(path, { readonly: true })
    try {
      const data = await loadOrdnance(database(db), { GameID, RaceID: 909 })
      const rows = ordnanceRows(data, null, data.sources.find((source) => source.key === 'colony:52443'))
      if (GameID === 163) {
        check('played loadouts without a series', () => {
          const expected = db.query('select c.ClassName, t.MissileID, t.Amount from FCT_ShipClass c join FCT_ClassOrdnanceTemplate t using (GameID,ShipClassID) where c.GameID=163 and c.RaceID=909 order by c.ClassName, t.MissileID desc').all()
          assert.deepEqual(rows.filter((row) => !row.override).map((row) => [row.hull.ClassName, row.counts.map((line) => line.option.MissileID), row.request.amount]), expected.map((row) => [row.ClassName, [row.MissileID], row.Amount]))
        })
      } else {
        check('Pakistan credits Watcher Buoys against 31 AE Lurkers per ship', () => {
          const row = rows.find((row) => row.hull.ClassName === 'Pakistan')
          assert.deepEqual(row.counts.map((line) => [line.option.Name, line.stock, line.loaded]), [['AE Lurker', 0, 0], ['Watcher Buoy', 142, 202]])
          assert.deepEqual(row.ships.map((ship) => ship.short), [1, 4, 3, 1, 0, 6, 0])
          assert.deepEqual([row.short, row.supply], [15, 15])
        })
      }
    } finally {
      db.close()
    }
  }
  console.log(`${passed} of ${total} checks passed`)
}

main().catch((error) => { console.error(error); process.exitCode = 1 })
