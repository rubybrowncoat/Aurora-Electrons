import fs from 'node:fs'
import { Database } from 'bun:sqlite'
import { loadAttackClass, loadAttackShip } from '../src/renderer/utilities/attack-ship-data'
import assert from './lib/bounded-assert'

let passed = 0
let total = 0
const check = async (name, test) => {
  total++
  try {
    await test()
    passed++
  } catch (error) {
    process.exitCode = 1
    console.error(`FAIL ${name}`, error)
  }
}

const fresh = 'saves/AuroraDB-330-fresh.db'
if (!fs.existsSync(fresh)) {
  console.log(`SKIP ${fresh} is missing`)
} else {
  const db = Database.deserialize(fs.readFileSync(fresh))
  const database = {
    async query(sql, { replacements }) {
      const params = {}
      const statement = sql.replace(/:(\w+)/g, (key, name) => {
        if (Array.isArray(replacements[name])) return replacements[name].join(',')
        params[key] = replacements[name]

        return key
      })

      return [db.query(statement).all(params)]
    },
  }
  const scope = { GameID: 700, RaceID: 7 }
  const load = (shipId = 11) => loadAttackShip(database, scope, shipId)
  const part = (data, id) => data.components.find((row) => row.id === id)
  const ids = (rows) => rows.map((row) => row.MissileID).sort((a, b) => a - b)

  try {
    await check('The saved launcher line, control chart and stock agree with the fresh game export', async () => {
      const data = await loadAttackShip(database, { GameID: 160, RaceID: 904 }, 271278)
      assert.deepEqual([data.ship.ShipClassID, data.fleet.FleetID, data.ship.CurrentCrew, data.ship.CurrentMaintSupplies], [75854, 623868, 449, 617])
      assert.deepEqual([data.rules.NPR, data.rules.SpecialNPRID, data.rules.NoOverhauls, data.towHS], [1, 0, 0, 0])
      assert.deepEqual([part(data, 174594).working, part(data, 174594).design.ComponentTypeID], [76, 22])
      assert.deepEqual([part(data, 174582).ChanceToHit, part(data, 174582).ElectronicCTH], [39, 29])
      assert.equal(part(data, 18).design.GameID, 0)
      assert.deepEqual([data.rules.GameID, data.rules.RaceID, data.rules.NoOverhauls], [160, 904, 0])
      assert.deepEqual(data.stock.map((row) => [row.MissileID, row.Amount]).sort(), [[174629, 3849], [174631, 5]])
    })

    // Copy the column definitions without unique indexes so two games can reuse every ID.
    for (const table of ['Ship', 'ShipClass', 'Fleet', 'TechSystem', 'RaceTech', 'ShipDesignComponents', 'MissileType', 'Commander', 'CommanderBonuses', 'ClassComponent', 'DamagedComponent', 'ArmourDamage', 'AcidAttack', 'WeaponAssignment', 'FireControlAssignment', 'WeaponRecharge', 'MissileAssignment', 'ShipWeapon', 'ClassOrdnanceTemplate', 'ShipOrdnanceTemplate']) db.exec(`create temp table FCT_${table} as select * from main.FCT_${table} where 0`)
    db.exec(`
      insert into FCT_Ship (GameID, RaceID, ShipID, FleetID, ShipClassID, CurrentCrew, CurrentMaintSupplies, CurrentShieldStrength, CrewMorale, FireDelay, SensorDelay, GradePoints, OverhaulFactor, Fuel, ShipNotes) values
        (700,7,11,15,20,17,5.75,0.5,0.9,5,11,120,0.7,100,'private'), (701,7,11,15,20,66,8,2,1,0,0,0,1,1,null);
      insert into FCT_Ship (GameID, RaceID, ShipID, FleetID, ShipClassID) values (700,8,12,16,21), (700,7,13,16,21), (700,7,14,16,20), (700,7,15,15,20), (700,8,15,16,21);
      insert into FCT_ShipClass (GameID, RaceID, ShipClassID, Crew, ArmourWidth, ArmourThickness, MaxDACRoll, ESMaxDACRoll) values (700,7,20,40,9,3,15,6), (700,8,21,55,12,5,10,4), (701,7,20,90,4,8,22,10);
      insert into FCT_Fleet (GameID, RaceID, FleetID, SystemID, Xcor, Ycor, Speed) values (700,7,15,4,-1.5,0,3200), (700,8,16,5,7,9,4400), (701,7,15,6,8,9,5000);
      insert into FCT_ClassComponent (GameID, ClassID, ComponentID, NumComponent, ChanceToHit, ElectronicCTH) values (700,20,40,2.75,3,2), (700,20,42,1,6,4), (700,20,43,1,7,5), (700,20,44,null,8,6), (700,21,45,9,9,8), (701,20,40,8,22,10);
      insert into FCT_TechSystem (GameID, RaceID, TechSystemID, TechTypeID, AdditionalInfo) values (700,7,40,111,0), (0,0,41,112,0), (700,7,42,109,0), (700,8,43,111,0), (701,7,40,111,0), (700,7,50,122,0), (700,7,51,122,0), (700,7,52,122,0), (700,8,53,122,0), (701,7,53,122,0), (700,7,54,122,0), (700,7,55,122,0), (0,0,60,5,4000), (0,0,61,165,90);
      insert into FCT_RaceTech (GameID, RaceID, TechID) values (700,7,60), (700,8,61), (701,7,61);
      insert into FCT_ShipDesignComponents (GameID, SDComponentID, ComponentTypeID, Name, TurretWeaponID, IgnoreArmour, IgnoreShields, BeamWeapon, Weapon, PowerRequirement, NumberOfShots, HTK, Size) values
        (700,40,28,'Same',41,0,0,1,1,6,3,2,1.5), (0,41,25,'Same',0,1,1,1,1,2,1,1,0.5), (700,42,22,'Tube',0,0,0,0,1,0,1,0,1), (700,43,28,'Enemy',0,1,1,1,1,500,9,9,9), (701,40,28,'Other',0,1,1,1,1,900,9,9,9);
      insert into FCT_DamagedComponent (GameID, ShipID, ComponentID, Number) values (700,11,40,1), (701,11,40,2), (700,11,42,null);
      insert into FCT_ArmourDamage (GameID, ShipID, ArmourColumn, Damage) values (700,11,9,3), (700,11,2,1), (701,11,4,2), (700,12,6,5);
      insert into FCT_AcidAttack (GameID, TargetShipID, ArmourColumn, PointOfDamageTime, RemainingDamage, LastDamageTime) values (700,11,0,5,2,12.5), (700,11,0,5,2,12.5), (700,12,8,9,2,2), (701,11,3,9,1,1);
      insert into FCT_WeaponAssignment (GameID, ShipID, WeaponID, WeaponNum, FCTypeID, FCNum) values (700,11,40,1,35,2);
      insert into FCT_FireControlAssignment (GameID, ShipID, FCTypeID, FCNum, TargetID, TargetType, OpenFire, FiredThisPhase, PointDefenceMode) values (700,11,35,2,12,1,1,0,3);
      insert into FCT_WeaponRecharge (GameID, ShipID, WeaponID, WeaponNumber, RechargeRemaining) values (700,11,40,1,1.25), (700,11,42,1,5.5), (701,11,40,1,40);
      insert into FCT_MissileAssignment (GameID, ShipID, WeaponID, WeaponNum, MissileID) values (700,11,42,1,50), (700,11,42,2,53);
      insert into FCT_ShipWeapon (GameID, ShipID, MissileID, Amount) values (700,11,52,2), (700,12,53,60), (701,11,52,55);
      insert into FCT_ClassOrdnanceTemplate (GameID, ShipClassID, MissileID, Amount) values (700,20,54,9), (701,20,52,11);
      insert into FCT_ShipOrdnanceTemplate (GameID, ShipID, MissileID, Amount) values (700,11,55,6);
      insert into FCT_MissileType (GameID, MissileID, Speed, SecondStageID, NumSS, WarheadStrength) values (700,50,345.5,51,3,0), (700,51,520,50,1,2.25), (700,52,160,0,0,1), (700,53,900,0,0,8), (700,54,20,53,5,1), (700,55,55,0,0,4);
      insert into FCT_Commander (GameID, RaceID, CommanderID, CommandType, CommandID, Notes) values (700,7,80,11,11,'private'), (700,8,81,1,11,null), (700,7,82,12,11,null), (701,7,80,1,11,null);
      insert into FCT_CommanderBonuses (GameID, CommanderID, BonusID, BonusValue) values (700,80,21,1.2), (701,80,21,1.5), (700,81,39,1.4);
      update FCT_Ship set MaintenanceState = 2, TractorTargetShipID = 12, TractorTargetShipyardID = 0, TractorParentShipID = 0 where GameID = 700 and ShipID = 11;
      update FCT_Ship set TractorTargetShipID = 11 where GameID = 700 and ShipID = 14;
      update FCT_ShipClass set Size = 30.75 where GameID = 700 and ShipClassID = 20;
      insert into FCT_Ship (GameID, RaceID, ShipID, ShipClassID, TractorTargetShipyardID, TractorParentShipID, TractorTargetShipID) values (700,7,90,20,900100,0,0), (700,7,91,20,0,14,0);
      insert into FCT_Shipyard (GameID, RaceID, ShipyardID, Capacity, Slipways) values (700,7,900100,500,3);
      insert into FCT_DamageControlQueue (GameID,ShipID,ComponentID,RepairOrder) values (700,11,40,1),(701,11,50,1),(700,11,42,2);
      insert into FCT_ShipCargo (GameID,ShipID,CargoTypeID,CargoID,Amount) values (700,11,1,1,47),(700,11,6,40,4),(700,11,6,43,3),(701,11,3,1,999);
      insert into FCT_MoveOrders (GameID,RaceID,FleetID,MoveActionID) values (700,7,15,217),(700,8,15,64);
      update FCT_Commander set TransportShipID = 11 where GameID = 700;
      update FCT_MissileType set EngineID = case MissileID when 50 then 40 else 43 end where GameID = 700;
      update FCT_ShipDesignComponents set ComponentValue = 15 where GameID = 700;
      drop table FCT_ECCMAssignment;
      pragma query_only = on;
    `)
    await check('Foreign ships and classes, including stale own links, cannot supply private data', async () => {
      assert.equal(await load(12), null)
      assert.equal(await load(13), null)
      assert.equal(await load(15), null)
      assert.equal(await load(999), null)
      assert.equal(await loadAttackClass(database, scope, 21), null)
      assert.equal(await loadAttackShip(database, { GameID: 700, RaceID: 8 }, 11), null)
      assert.equal((await load(14)).fleet, null)
      const other = await loadAttackShip(database, { GameID: 701, RaceID: 7 }, 11)
      assert.deepEqual([other.ship.CurrentCrew, other.shipClass.Crew, other.fleet.Speed, other.stock[0].Amount], [66, 90, 5000, 55])
      assert.deepEqual(other.damage, [{ column: 4, depth: 2 }])
    })
    await check('maintenance and tow mass distinguish an unresolved tow, a ship, a yard and being towed', async () => {
      const current = await load()
      assert.deepEqual([current.ship.MaintenanceState, current.ship.TractorTargetShipID, current.towHS], [2, 12, null])
      assert.equal((await load(14)).towHS, 30.75)
      const yard = await load(90)
      assert.deepEqual([yard.ship.TractorTargetShipyardID, yard.towHS], [900100, 60])
      assert.equal((await load(91)).ship.TractorParentShipID, 14)
    })
    await check('Current stores, location, timed damage and officers belong to this ship and game', async () => {
      const { ship, fleet, damage, acid, officers, technologies } = await load()
      assert.deepEqual([ship.CurrentCrew, ship.CurrentMaintSupplies, ship.CurrentShieldStrength, ship.FireDelay, ship.SensorDelay, ship.GradePoints, ship.OverhaulFactor, ship.Fuel], [17, 5.75, 0.5, 5, 11, 120, 0.7, 100])
      assert.deepEqual([fleet.SystemID, fleet.Xcor, fleet.Ycor, fleet.Speed], [4, -1.5, 0, 3200])
      assert.deepEqual(damage, [{ column: 2, depth: 1 }, { column: 9, depth: 3 }])
      assert.deepEqual(acid.map((row) => [row.ArmourColumn, row.PointOfDamageTime, row.RemainingDamage, row.LastDamageTime]), [[0, 5, 2, 12.5], [0, 5, 2, 12.5]])
      assert.deepEqual(officers.map((row) => [row.CommanderID, row.CommandType, row.bonuses.map((b) => [b.BonusID, b.BonusValue])]), [[80, 11, [[21, 1.2]]]])
      assert.deepEqual(technologies.map((row) => row.AdditionalInfo), [4000])
      assert.equal('ShipNotes' in ship || 'Notes' in officers[0], false)
    })
    await check('Repair, hold, passenger and engine state is scoped to the participant', async () => {
      const { runtime, missiles } = await load()

      assert.deepEqual(runtime.damageOrder, [40, 42])
      assert.deepEqual(runtime.repairQueue, [40, 42])
      assert.deepEqual(runtime.orders.map((row) => row.MoveActionID), [217])
      assert.deepEqual(runtime.colonists, [{ amount: 47 }])
      assert.deepEqual(runtime.cargo.map(({ amount, unitTonnes }) => [amount, unitTonnes]), [[4, 75], [3, null]])
      assert.deepEqual(runtime.passengers.map((row) => row.CommanderID), [80, 82])
      assert.equal(missiles.find((row) => row.MissileID === 50).EngineValue, 15)
      assert.equal(missiles.find((row) => row.MissileID === 51).EngineValue, null)
      assert.equal((await loadAttackClass(database, scope, 20)).runtime, null)
    })
    await check('The turret keeps its own flags, shots and chart after a loss', async () => {
      const data = await load()
      const gun = part(data, 40)
      assert.deepEqual([gun.NumComponent, gun.mounted, gun.working, gun.ChanceToHit, gun.ElectronicCTH], [2.75, 2, 1, 3, 2])
      assert.deepEqual([gun.design.IgnoreArmour, gun.design.IgnoreShields, gun.design.NumberOfShots, gun.design.PowerRequirement, gun.design.HTK, gun.design.Size], [0, 0, 3, 6, 2, 1.5])
      assert.deepEqual([gun.turretWeapon.IgnoreArmour, gun.turretWeapon.IgnoreShields, gun.turretWeapon.NumberOfShots], [1, 1, 1])
      assert.equal(part(data, 43).design, null)
      assert.equal(part(data, 44).mounted, null)
      assert.equal(part(data, 42).working, null)
      assert.deepEqual(data.recharges.map((row) => [row.WeaponID, row.WeaponNumber, row.RechargeRemaining]).sort(), [[40, 1, 1.25], [42, 1, 5.5]])
      assert.deepEqual([data.assignments[0].WeaponNum, data.assignments[0].FCNum, data.controls[0].OpenFire, data.controls[0].FiredThisPhase, data.controls[0].PointDefenceMode], [1, 2, 1, 0, 3])
    })
    await check('Only aboard rounds count as stock; stage links stop at foreign designs and cycles', async () => {
      const data = await load()
      assert.deepEqual(ids(data.chosen), [50, 53])
      assert.deepEqual(ids(data.missiles), [50, 51, 52, 54, 55])
      assert.deepEqual(data.stock.map((row) => [row.MissileID, row.Amount]), [[52, 2]])
      assert.deepEqual(data.shipLoadout.map((row) => [row.MissileID, row.Amount]), [[55, 6]])
      const carrier = data.missiles.find((row) => row.MissileID === 50)
      assert.deepEqual([carrier.NumSS, carrier.Speed, carrier.SecondStageID, data.missiles.find((row) => row.MissileID === 51).WarheadStrength], [3, 345.5, 51, 2.25])
    })
    await check('A class has a plan but no current crew, armour losses, working count or magazine contents', async () => {
      const data = await loadAttackClass(database, scope, 20)
      assert.deepEqual([data.ship, data.fleet, data.damage, part(data, 40).working], [null, null, null, null])
      assert.deepEqual([data.shipClass.Crew, data.shipClass.MaxDACRoll, data.shipClass.ESMaxDACRoll, part(data, 40).mounted], [40, 15, 6, 2])
      assert.deepEqual(data.classLoadout.map((row) => [row.MissileID, row.Amount]), [[54, 9]])
      assert.deepEqual(ids(data.missiles), [54])
      for (const key of ['stock', 'shipLoadout', 'chosen', 'officers', 'recharges', 'assignments', 'controls', 'acid']) assert.deepEqual(data[key], [])
    })
    await check('A shared technology key or duplicate design cannot authorise an engine, mount or stage', async () => {
      db.exec(`
        pragma query_only = off;
        insert into FCT_TechSystem (GameID,RaceID,TechSystemID,TechTypeID) values (700,8,40,111),(700,8,51,122);
        insert into FCT_ShipDesignComponents (GameID,SDComponentID,Name) values (700,42,'Private duplicate');
        insert into FCT_MissileType (GameID,MissileID,Name) values (700,52,'Private duplicate');
        pragma query_only = on;
      `)
      const data = await load()

      assert.equal(part(data, 40).design, null)
      assert.equal(part(data, 42).design, null)
      assert.equal(data.runtime.cargo[0].unitTonnes, null)
      assert.deepEqual(ids(data.missiles), [50, 54, 55])
      assert.equal(data.missiles.find((row) => row.MissileID === 50).EngineValue, null)
    })
    await check('Embarked units retain their counts but not a size from an ambiguous class or technology', async () => {
      db.exec(`
        pragma query_only = off;
        create temp table FCT_GroundUnitClass as select * from main.FCT_GroundUnitClass where 0;
        insert into FCT_GroundUnitFormation (GameID,RaceID,ShipID,FormationID,BoardingStatus) values (700,7,11,900005,0),(700,8,11,900006,1);
        insert into FCT_GroundUnitFormationElement (GameID,FormationID,ClassID,Units) values (700,900005,1,7),(700,900005,2,11),(700,900005,3,13),(700,900006,4,99);
        insert into FCT_TechSystem (GameID,RaceID,TechSystemID) values (700,7,91),(700,7,92),(700,8,92),(700,7,93);
        insert into FCT_GroundUnitClass (GameID,GroundUnitClassID,TechSystemID,Size) values (700,1,91,5),(700,2,92,50),(700,3,93,13),(700,3,93,99);
        pragma query_only = on;
      `)
      const { runtime } = await load()

      assert.deepEqual(runtime.formations.map((row) => row.elements), [[{ units: 7, size: 5 }, { units: 11, size: null }, { units: 13, size: null }]])
    })
    await check('A failed magazine read rejects rather than reporting an empty ship', async () => {
      db.exec('pragma query_only = off; alter table temp.FCT_ShipWeapon rename column Amount to Absent; pragma query_only = on;')
      await assert.rejects(load(), /no such column: .*Amount/i)
    })
  } finally {
    db.close()
  }
}
console.log(`${passed} of ${total} attack ship data checks passed`)
