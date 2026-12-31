import { shipParts } from './weapon-readiness'

const SHIP = 'GameID, RaceID, ShipID, ShipName, ShipClassID, FleetID, MothershipID, Destroyed, ActiveSensorsOn, ActiveJammerOn, Autofire, SyncFire, FireDelay, SensorDelay, LastFiringTime, LastTransitTime, ShieldsActive, CurrentShieldStrength, CurrentCrew, CrewMorale, GradePoints, TFPoints, Fuel, OverhaulFactor, CurrentMaintSupplies, AutomatedDamageControl, MaintenanceState, TractorParentShipID, TractorTargetShipID, TractorTargetShipyardID, BioEnergy, DecoyThreshold'
const CLASS = 'GameID, RaceID, ShipClassID, ClassName, Size, Commercial, Crew, MaxSpeed, ClassCrossSection, ClassThermal, ControlRating, ReactorPower, RequiredPower, MagazineCapacity, DecoyCapacity, ShieldStrength, ArmourWidth, ArmourThickness, NoArmour, MaxDACRoll, ESMaxDACRoll, DCRating, MaintSupplies, PDProtectionPriority, ActiveJammerStrength, FireControlJammerStrength, MissileJammerStrength, MissileJammerCount'
const FLEET = 'GameID, RaceID, FleetID, FleetName, SystemID, Xcor, Ycor, Speed, LastXcor, LastYcor, LastMoveTime, IncrementStartX, IncrementStartY, TFTraining, UseMaximumSpeed, MaxNebulaSpeed'
const DESIGN = 'd.GameID, d.SDComponentID, d.Name, d.ComponentTypeID, d.ComponentValue, d.Size, d.Cost, d.Crew, d.HTK, d.ExtraHTK, d.ElectronicSystem, d.ElectronicCTD, d.NoMaintFailure, d.ExplosionChance, d.MaxExplosionSize, d.Weapon, d.BeamWeapon, d.SpecialFunction, d.SingleSystemOnly, d.SpinalWeapon, d.TurretWeaponID, d.IgnoreShields, d.IgnoreArmour, d.ElectronicOnly, d.ArmourRetardation, d.DamageOutput, d.MaxWeaponRange, d.RangeModifier, d.NumberOfShots, d.WeaponToHitModifier, d.TrackingSpeed, d.ECCM, d.MaxSensorRange, d.Resolution, d.FCRangeModifier, d.FCSpeedModifier, d.PowerRequirement, d.RechargeRate, d.RateOfFire, d.HangarReloadOnly, d.BGTech1, t.TechTypeID'
const MISSILE = 'm.GameID, m.MissileID, m.Name, m.Size, m.Speed, m.MaxRange, m.Endurance, m.FuelRequired, m.TotalFlightTime, m.WarheadStrength, m.MultipleWarheads, m.RadDamage, m.LaserWarhead, m.LaserWarheadRangeModifier, m.MinDetonationRange, m.MaxDetonationRange, m.SecondStageID, m.NumSS, m.SeparationRange, m.ShipDecoy, m.NumDecoys, m.Lurker, m.Retargeting, m.ECM, m.ECCM, m.MissileECM, m.MR, m.SensorStrength, m.SensorResolution, m.SensorRange, m.ThermalStrength, m.EMStrength, m.Geostrength, m.ATG, m.GroundDamage, m.GroundBaseDamage, m.GroundAP, m.GroundShots'

// Ship and class detail tables have no RaceID. An ambiguous key in one game cannot identify whose detail rows they hold.
const ownRow = async (read, table, columns, key, id) => {
  if (id == null) return null
  const [row] = await read(`select ${columns} from ${table} where GameID = :GameID and RaceID = :RaceID and ${key} = :id and (select count(*) from ${table} where GameID = :GameID and ${key} = :id) = 1`, { id })

  return row || null
}

const ofShip = (table, columns) => `select GameID, ShipID, ${columns} from ${table} where GameID = :GameID and ShipID = :ShipID`
const OFFICERS = 'from FCT_Commander c where c.GameID = :GameID and c.RaceID = :RaceID and c.CommandID = :ShipID and c.CommandType in (1, 8, 9, 10, 11, 15)'
const SHIP_READS = {
  assignments: ofShip('FCT_WeaponAssignment', 'WeaponID, WeaponNum, FCTypeID, FCNum'),
  controls: ofShip('FCT_FireControlAssignment', 'FCTypeID, FCNum, TargetID, TargetType, OpenFire, FiredThisPhase, PointDefenceMode, PointDefenceRange, PointDefencePriority, PDFireConcentration, MinimumAMMRange'),
  recharges: ofShip('FCT_WeaponRecharge', 'WeaponID, WeaponNumber, RechargeRemaining'),
  chosen: ofShip('FCT_MissileAssignment', 'WeaponID, WeaponNum, MissileID'),
  stock: ofShip('FCT_ShipWeapon', 'MissileID, Amount'),
  shipLoadout: ofShip('FCT_ShipOrdnanceTemplate', 'MissileID, Amount'),
  decoys: ofShip('FCT_DecoyAssignment', 'LauncherID, LauncherNum'),
  losses: ofShip('FCT_DamagedComponent', 'ComponentID, Number'),
  acid: 'select GameID, TargetShipID, ArmourColumn, PointOfDamageTime, RemainingDamage, LastDamageTime from FCT_AcidAttack where GameID = :GameID and TargetShipID = :ShipID',
  officers: `select c.GameID, c.RaceID, c.CommanderID, c.Name, c.CommandType, c.CommandID ${OFFICERS} order by c.CommandType`,
  bonuses: `select GameID, CommanderID, BonusID, BonusValue from FCT_CommanderBonuses where GameID = :GameID and CommanderID in (select c.CommanderID ${OFFICERS} and (select count(*) from FCT_Commander where GameID = :GameID and CommanderID = c.CommanderID) = 1) and BonusID in (1, 7, 13, 21, 28, 37, 39) order by BonusID`,
}

// Follow only links from the race's own designs. A stage can itself carry another stage, and several launchers can share a payload.
const linkedDesigns = async (read, sql, ids, key, link) => {
  const seen = new Set()
  const designs = new Map()
  let pending = ids

  while (pending.size) {
    const batch = []
    for (const id of pending) {
      if (Number.isSafeInteger(id) && id > 0 && !seen.has(id)) {
        seen.add(id)
        batch.push(id)
      }
    }
    if (!batch.length) break
    pending = new Set()
    for (const row of await read(sql, { ids: batch })) {
      designs.set(row[key], row)
      if (row[link] > 0) pending.add(row[link])
    }
  }

  return designs
}

const COMPONENT_SQL = `select ${DESIGN} from FCT_ShipDesignComponents d join FCT_TechSystem t on t.GameID = d.GameID and t.TechSystemID = d.SDComponentID where d.SDComponentID in (:ids) and ((d.GameID = 0 and t.RaceID = 0) or (d.GameID = :GameID and t.RaceID = :RaceID))`
const MISSILE_SQL = `select ${MISSILE} from FCT_MissileType m join FCT_TechSystem t on t.GameID = m.GameID and t.TechSystemID = m.MissileID where m.GameID = :GameID and t.RaceID = :RaceID and t.TechTypeID = 122 and m.MissileID in (:ids)`
const TRACKING_SQL = 'select t.TechSystemID, t.TechTypeID, t.DevelopCost, t.AdditionalInfo, t.AdditionalInfo2 from FCT_RaceTech r join FCT_TechSystem t on t.TechSystemID = r.TechID where r.GameID = :GameID and r.RaceID = :RaceID and t.TechTypeID in (5, 165) and ((t.GameID = 0 and t.RaceID = 0) or (t.GameID = :GameID and t.RaceID = :RaceID))'

const towSize = async (read, ship) => {
  if (ship.TractorTargetShipID > 0) {
    const tow = await ownRow(read, 'FCT_Ship', 'ShipClassID', 'ShipID', ship.TractorTargetShipID)
    const hull = tow && await ownRow(read, 'FCT_ShipClass', 'Size', 'ShipClassID', tow.ShipClassID)

    return hull?.Size ?? null
  }
  if (ship.TractorTargetShipyardID > 0) {
    const yard = await ownRow(read, 'FCT_Shipyard', 'Capacity, Slipways', 'ShipyardID', ship.TractorTargetShipyardID)

    return Number.isFinite(yard?.Capacity) && Number.isFinite(yard.Slipways) ? yard.Capacity / 25 * yard.Slipways : null
  }

  return ship.TractorTargetShipID === 0 && ship.TractorTargetShipyardID === 0 ? 0 : null
}

const snapshot = async (read, classId, ship) => {
  const shipClass = await ownRow(read, 'FCT_ShipClass', CLASS, 'ShipClassID', classId)
  if (!shipClass) return null

  const [lines, classLoadout, technologies, towHS, [rules], fleet, damage, details] = await Promise.all([
    read('select ComponentID, NumComponent, ChanceToHit, ElectronicCTH from FCT_ClassComponent where GameID = :GameID and ClassID = :classId order by rowid', { classId }),
    read('select GameID, ShipClassID, MissileID, Amount from FCT_ClassOrdnanceTemplate where GameID = :GameID and ShipClassID = :classId', { classId }),
    read(TRACKING_SQL),
    ship && towSize(read, ship),
    read('select g.GameID, g.GameTime, g.SubPulseLength, g.NoOverhauls, r.RaceID, r.NPR, r.SpecialNPRID from FCT_Game g join FCT_Race r on r.GameID = g.GameID where g.GameID = :GameID and r.RaceID = :RaceID'),
    ship && ownRow(read, 'FCT_Fleet', FLEET, 'FleetID', ship.FleetID),
    ship && read('select ArmourColumn as "column", Damage as depth from FCT_ArmourDamage where GameID = :GameID and ShipID = :ShipID order by ArmourColumn'),
    Promise.all(Object.entries(SHIP_READS).map(async ([name, sql]) => [name, ship ? await read(sql) : []])),
  ])
  const { losses, officers, bonuses, ...weapons } = Object.fromEntries(details)
  const missileIds = new Set()
  for (const rows of [classLoadout, weapons.shipLoadout, weapons.stock, weapons.chosen]) {
    for (const row of rows) missileIds.add(row.MissileID)
  }
  const [designs, missiles] = await Promise.all([
    linkedDesigns(read, COMPONENT_SQL, new Set(lines.map((line) => line.ComponentID)), 'SDComponentID', 'TurretWeaponID'),
    linkedDesigns(read, MISSILE_SQL, missileIds, 'MissileID', 'SecondStageID'),
  ])
  const components = shipParts({ components: lines, damage: losses, designs })
  for (const [index, part] of components.entries()) {
    const { NumComponent, ChanceToHit, ElectronicCTH } = lines[index]
    const lost = losses.find((row) => row.ComponentID === part.id)
    if (!Number.isFinite(NumComponent) || NumComponent < 0) part.mounted = null
    if (!ship || part.mounted === null || (lost && (!Number.isInteger(lost.Number) || lost.Number < 0))) part.working = null
    Object.assign(part, { NumComponent, ChanceToHit, ElectronicCTH, turretWeapon: designs.get(part.design?.TurretWeaponID) || null })
  }
  for (const officer of officers) officer.bonuses = bonuses.filter((bonus) => bonus.CommanderID === officer.CommanderID)

  return { ship, shipClass, fleet, towHS, components, ...weapons, classLoadout, missiles: Array.from(missiles.values()), officers, damage, technologies, rules: rules || null }
}

const reader = (database, scope) => async (sql, params) => (await database.query(sql, { replacements: { ...scope, ...params } }))[0]

export const loadAttackShip = async (database, { GameID, RaceID }, shipId) => {
  const read = reader(database, { GameID, RaceID, ShipID: shipId })
  const ship = await ownRow(read, 'FCT_Ship', SHIP, 'ShipID', shipId)

  return ship ? snapshot(read, ship.ShipClassID, ship) : null
}

export const loadAttackClass = (database, { GameID, RaceID }, classId) => snapshot(reader(database, { GameID, RaceID }), classId, null)
