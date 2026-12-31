const { Database } = require('bun:sqlite')
const assert = require('./lib/bounded-assert')
const { loadUtilities } = require('./lib/utilities')

const scope = { GameID: 1, RaceID: 2 }
const queries = (db) => ({ query: async (sql, { replacements = {} } = {}) => [db.query(sql).all(...(Object.keys(replacements).length ? [Object.fromEntries(Object.entries(replacements).map(([key, value]) => [`:${key}`, value]))] : []))] })
const fixture = `
  create table FCT_RaceSysSurvey (GameID, RaceID, SystemID, Name);
  create table FCT_MissileSalvo (GameID, RaceID, MissileSalvoID, SystemID, Xcor, Ycor, MissileID, MissileSpeed, TargetID, TargetType, MissileNum, Endurance);
  create table FCT_MissileType (GameID, MissileID, Name, SecondStageID, Speed, SensorStrength, ThermalStrength, EMStrength, Geostrength);
  create table FCT_Missile (GameID, SalvoID);
  create table FCT_ShipWeapon (GameID, ShipID, WeaponID, Quantity);
  create table FCT_PopulationWeapon (GameID, PopulationID, WeaponID, Quantity);
  create table FCT_Fleet (GameID, RaceID, FleetID, SystemID, FleetName, Xcor, Ycor);
  create table FCT_Ship (GameID, RaceID, FleetID);
  create table FCT_JumpPoint (GameID, WarpPointID, SystemID, WPLink, Distance, Xcor, Ycor, JumpGateStrength);
  create table FCT_RaceJumpPointSurvey (GameID, RaceID, WarpPointID, Charted, Explored, MilitaryRestricted, IgnoreForDistance);
  insert into FCT_RaceSysSurvey values (1, 2, 7, 'Known'), (1, 3, 8, 'Unknown to race'), (1, 2, 9, 'Known, no buoy'), (2, 2, 7, 'Other game');
  insert into FCT_MissileType values (1, 1, 'Active only', 0, 0, 0.4, 0, 0, 0), (1, 2, 'Passive only', 0, 0, 0, 0.3, 0.2, 0), (1, 3, 'Geo only', 0, 0, 0, 0, 0, 1), (1, 4, 'Mine', 2, 0, 1, 0, 0, 0), (1, 5, 'Stored only', 0, 0, 1, 1, 0, 0);
  insert into FCT_MissileSalvo values
    (1, 2, 11, 7, 999, 999, 1, 0, 0, 0, null, 1),
    (1, 2, 12, 7, 0, 0, 2, 0, 0, 0, null, 1),
    (1, 2, 13, 7, 2000, 0, 3, 0, 0, 0, null, 1),
    (1, 2, 14, 7, 2000, 0, 4, 0, 0, 0, null, 1),
    (1, 2, 15, 7, 2000, 0, 1, 900, 0, 0, null, 1),
    (1, 2, 16, 7, 2000, 0, 1, 0, 99, 2, null, 1),
    (1, 3, 17, 7, 2000, 0, 1, 0, 0, 0, null, 1),
    (1, 2, 18, 8, 2000, 0, 1, 0, 0, 0, null, 1),
    (2, 2, 19, 7, 2000, 0, 1, 0, 0, 0, null, 1);
  insert into FCT_Missile values (1, 11), (1, 11), (1, 12), (1, 13), (2, 11);
  insert into FCT_ShipWeapon values (1, 1, 5, 6);
  insert into FCT_PopulationWeapon values (1, 1, 5, 8);
  insert into FCT_Fleet values (1, 2, 21, 7, 'Fleet A', 3000, 4000), (1, 2, 22, 7, 'Empty fleet', 0, 0), (1, 3, 23, 7, 'Foreign fleet', 0, 0), (1, 2, 24, 9, 'Elsewhere', 0, 0);
  insert into FCT_Ship values (1, 2, 21), (1, 3, 23), (1, 2, 24), (2, 2, 22);
  insert into FCT_JumpPoint values (1, 31, 7, 0, 1, 0, 0, 0), (1, 32, 7, 0, 2, 0, 0, 0), (1, 33, 7, 0, 3, 2000, 0, 0), (1, 34, 9, 0, 4, null, 0, 0);
  insert into FCT_RaceJumpPointSurvey values (1, 2, 31, 1, 0, 0, 0), (1, 2, 32, 0, 0, 0, 0), (1, 3, 32, 1, 0, 0, 0), (1, 2, 33, 1, 0, 0, 0), (1, 2, 34, 1, 0, 0, 0);
`

const main = async () => {
  const { 'buoy-inventory': { buoyRows, guardExposure, loadBuoyInventory }, 'jump-graph': { loadJumpPoints } } = await loadUtilities(['buoy-inventory', 'jump-graph'])
  const db = new Database(':memory:')
  const database = queries(db)
  const cases = []
  const check = (name, run) => cases.push([name, run])

  try {
    db.exec(fixture)
    const { salvos, fleets } = await loadBuoyInventory(database, scope)
    const points = await loadJumpPoints(database, scope)
    const rows = buoyRows(salvos)
    const figures = (radius, ships = fleets, buoys = rows) => guardExposure(points, buoys, ships, radius).map(({ point, count, distanceKm, status }) => [point.WarpPointID, count, distanceKm, status])

    check('only owned deployed salvos appear, not stored rounds, mines, alien buoys or in-flight salvos', () => {
      assert.deepEqual(rows.map(({ MissileSalvoID, SystemName, Count, capabilities }) => [MissileSalvoID, SystemName, Count, capabilities]), [
        [11, 'Known', 2, { active: true, thermal: false, em: false, geological: false }],
        [13, 'Known', 1, { active: false, thermal: false, em: false, geological: true }],
        [12, 'Known', 1, { active: false, thermal: true, em: true, geological: false }],
      ])
    })
    check('only a charted monitored point appears and the same-system fleet exactly at radius counts as within', () => {
      assert.deepEqual(figures(4999), [[31, 2, 5000, 'outside']])
      assert.deepEqual(figures(5000), [[31, 2, 5000, 'within']])
      assert.deepEqual(figures(null), [[31, 2, 5000, 'unset']])
      assert.deepEqual(figures(-1), [[31, 2, 5000, 'unknown']])
    })
    check('an unplaced fleet cannot prove no guard, but does not disprove a placed guard', () => {
      const unplaced = [...fleets, { SystemID: 7, FleetID: 25, Xcor: null, Ycor: 0 }]

      assert.deepEqual(figures(4999, unplaced), [[31, 2, 5000, 'unknown']])
      assert.deepEqual(figures(5000, unplaced), [[31, 2, 5000, 'within']])
      assert.deepEqual(figures(0, []), [[31, 2, null, 'outside']])
    })
    check('a missing buoy design near a point leaves its monitoring unknown, not zero', () => {
      const [untyped] = buoyRows([{ MissileSalvoID: 20, SystemID: 7, Xcor: 2000, Ycor: 0 }])

      assert.deepEqual(figures(5000, fleets, [...rows, untyped]), [[31, 2, 5000, 'within'], [33, null, Math.hypot(1000, 4000), 'unknown']])
    })

    let passed = 0

    for (const [name, run] of cases) {
      try {
        run()
        passed += 1
      } catch (error) {
        console.error(`FAIL ${name}: ${error.message}`)
      }
    }
    console.log(`${passed} of ${cases.length} checks passed`)
    if (passed !== cases.length) process.exitCode = 1
  } finally {
    db.close()
  }
}

main().catch((error) => { console.error(error); process.exitCode = 1 })
