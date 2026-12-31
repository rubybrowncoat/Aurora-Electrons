import { shipParts } from './weapon-readiness'

const SHIP = 'GameID, RaceID, ShipID, ShipName, ShipClassID, FleetID, MothershipID, AssignedMSID, Destroyed, ActiveSensorsOn, MaxActiveResolution, ActiveJammerOn, Autofire, SyncFire, FireDelay, SensorDelay, LastFiringTime, LastTransitTime, LastShipDamageTime, LastBeamHitTime, LastMissileHitTime, LastPenetratingDamageTime, ShieldsActive, CurrentShieldStrength, CurrentCrew, CrewMorale, GradePoints, TFPoints, Fuel, OverhaulFactor, CurrentMaintSupplies, AutomatedDamageControl, MaintenanceState, TractorParentShipID, TractorTargetShipID, TractorTargetShipyardID, BioEnergy, DecoyThreshold'
const CLASS = 'GameID, RaceID, ShipClassID, ClassName, Size, Commercial, Crew, MaxSpeed, ClassCrossSection, ClassThermal, ControlRating, ReactorPower, RequiredPower, MagazineCapacity, DecoyCapacity, ShieldStrength, ArmourWidth, ArmourThickness, NoArmour, MaxDACRoll, ESMaxDACRoll, DCRating, MaintSupplies, MinimumSupplies, OtherRaceClassID, PDProtectionPriority, ActiveJammerStrength, FireControlJammerStrength, MissileJammerStrength, MissileJammerCount, (select MissileType from DIM_AutomatedClassDesign where AutomatedClassID = FCT_ShipClass.AutomatedDesignID) as MissileType'
const FLEET = 'GameID, RaceID, FleetID, FleetName, SystemID, Xcor, Ycor, Speed, LastXcor, LastYcor, LastMoveTime, IncrementStartX, IncrementStartY, TFTraining, UseMaximumSpeed, MaxNebulaSpeed, OrbitBodyID, OrbitLagrangeID, LastFleetDamageTime'
const DESIGN = 'd.GameID, d.SDComponentID, d.Name, d.ComponentTypeID, d.ComponentValue, d.Size, d.Cost, d.Crew, d.HTK, d.ExtraHTK, d.ElectronicSystem, d.ElectronicCTD, d.NoMaintFailure, d.NoScrap, d.StealthRating, d.ExplosionChance, d.MaxExplosionSize, d.Weapon, d.BeamWeapon, d.SpecialFunction, d.SingleSystemOnly, d.SpinalWeapon, d.TurretWeaponID, d.IgnoreShields, d.IgnoreArmour, d.ElectronicOnly, d.ArmourRetardation, d.DamageOutput, d.MaxWeaponRange, d.RangeModifier, d.NumberOfShots, d.WeaponToHitModifier, d.TrackingSpeed, d.ECCM, d.MaxSensorRange, d.Resolution, d.FCRangeModifier, d.FCSpeedModifier, d.PowerRequirement, d.RechargeRate, d.RateOfFire, d.HangarReloadOnly, d.BGTech1, t.TechTypeID, ct.RepairPriority'
const MISSILE = 'm.GameID, m.MissileID, m.Name, m.Size, m.Speed, m.EngineID, m.NumEngines, m.MaxRange, m.Endurance, m.FuelRequired, m.TotalFlightTime, m.WarheadStrength, m.MultipleWarheads, m.RadDamage, m.LaserWarhead, m.LaserWarheadRangeModifier, m.MinDetonationRange, m.MaxDetonationRange, m.SecondStageID, m.NumSS, m.SeparationRange, m.ShipDecoy, m.NumDecoys, m.Lurker, m.Retargeting, m.ECM, m.ECCM, m.MissileECM, m.MR, m.SensorStrength, m.SensorResolution, m.SensorRange, m.ThermalStrength, m.EMStrength, m.Geostrength, m.ATG, m.GroundDamage, m.GroundBaseDamage, m.GroundAP, m.GroundShots'

// Ship and class detail tables have no RaceID. An ambiguous key in one game cannot identify whose detail rows they hold.
const ownRow = async (read, table, columns, key, id) => {
  if (id == null) return null
  const [row] = await read(`select ${columns} from ${table} where GameID = :GameID and RaceID = :RaceID and ${key} = :id and (select count(*) from ${table} where GameID = :GameID and ${key} = :id) = 1`, { id })

  return row || null
}

const ofShip = (table, columns) => `select GameID, ShipID, ${columns} from ${table} where GameID = :GameID and ShipID = :ShipID`
const OFFICERS = 'from FCT_Commander c where c.GameID = :GameID and c.RaceID = :RaceID and c.CommandID = :ShipID and c.CommandType in (1, 8, 9, 10, 11, 15)'
const UNIQUE_TECH = 'not exists (select 1 from FCT_TechSystem other where other.GameID = t.GameID and other.TechSystemID = t.TechSystemID and other.rowid <> t.rowid)'
const SHIP_READS = {
  assignments: ofShip('FCT_WeaponAssignment', 'WeaponID, WeaponNum, FCTypeID, FCNum'),
  controls: ofShip('FCT_FireControlAssignment', 'FCTypeID, FCNum, TargetID, TargetType, OpenFire, FiredThisPhase, PointDefenceMode, PointDefenceRange, PointDefencePriority, PDFireConcentration, MinimumAMMRange'),
  recharges: ofShip('FCT_WeaponRecharge', 'WeaponID, WeaponNumber, RechargeRemaining'),
  chosen: ofShip('FCT_MissileAssignment', 'WeaponID, WeaponNum, MissileID'),
  stock: ofShip('FCT_ShipWeapon', 'MissileID, Amount'),
  shipLoadout: ofShip('FCT_ShipOrdnanceTemplate', 'MissileID, Amount'),
  decoys: ofShip('FCT_DecoyAssignment', 'LauncherID, LauncherNum'),
  losses: `${ofShip('FCT_DamagedComponent', 'ComponentID, Number')} order by rowid`,
  repairs: `${ofShip('FCT_DamageControlQueue', 'ComponentID, RepairOrder')} order by rowid`,
  loads: 'select s.CargoTypeID, s.CargoID, s.Amount, p.CargoPoints from FCT_ShipCargo s left join DIM_PlanetaryInstallation p on s.CargoTypeID = 2 and p.PlanetaryInstallationID = s.CargoID where s.GameID = :GameID and s.ShipID = :ShipID order by s.rowid',
  troops: `select f.FormationID, f.BoardingStatus, f.RaceID, e.Units, g.Size, c.CommanderID from FCT_GroundUnitFormation f left join FCT_GroundUnitFormationElement e on e.GameID = f.GameID and e.FormationID = f.FormationID left join FCT_GroundUnitClass g on g.GameID = e.GameID and g.GroundUnitClassID = e.ClassID and not exists (select 1 from FCT_GroundUnitClass other where other.GameID = g.GameID and other.GroundUnitClassID = g.GroundUnitClassID and other.rowid <> g.rowid) and exists (select 1 from FCT_TechSystem t where t.GameID = g.GameID and t.RaceID = f.RaceID and t.TechSystemID = g.TechSystemID and ${UNIQUE_TECH}) left join FCT_Commander c on c.GameID = f.GameID and c.RaceID = f.RaceID and c.CommandType = 5 and c.CommandID = f.FormationID where f.GameID = :GameID and f.RaceID = :RaceID and f.ShipID = :ShipID and (select count(*) from FCT_GroundUnitFormation u where u.GameID = f.GameID and u.FormationID = f.FormationID) = 1 order by f.rowid, e.rowid`,
  passengers: 'select c.CommanderID, c.CommandType, c.CommandID, c.TransportShipID, n.NavalAdminCommandID from FCT_Commander c left join FCT_NavalAdminCommand n on n.GameID = c.GameID and n.RaceID = c.RaceID and n.ShipID = :ShipID and c.CommandType = 12 and c.CommandID = n.NavalAdminCommandID where c.GameID = :GameID and c.RaceID = :RaceID and (c.TransportShipID = :ShipID or n.NavalAdminCommandID is not null) order by c.rowid',
  acid: 'select GameID, TargetShipID, ArmourColumn, PointOfDamageTime, RemainingDamage, LastDamageTime, rowid as BurnOrder from FCT_AcidAttack where GameID = :GameID and TargetShipID = :ShipID order by rowid',
  officers: `select c.GameID, c.RaceID, c.CommanderID, c.Name, c.CommandType, c.CommandID, c.TransportShipID ${OFFICERS} order by c.CommandType`,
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
      const id = row[key]
      designs.set(id, designs.has(id) ? null : row)
    }
    for (const id of batch) {
      const design = designs.get(id)
      if (!design) designs.delete(id)
      else if (link && design[link] > 0) pending.add(design[link])
    }
  }

  return designs
}

const OWN_DESIGN = `from FCT_ShipDesignComponents d join FCT_TechSystem t on t.GameID = d.GameID and t.TechSystemID = d.SDComponentID and ((d.GameID = 0 and t.RaceID = 0) or (d.GameID = :GameID and t.RaceID = :RaceID)) and ${UNIQUE_TECH}`
const COMPONENT_SQL = `select ${DESIGN} ${OWN_DESIGN} left join DIM_ComponentType ct on ct.ComponentTypeID = d.ComponentTypeID where d.SDComponentID in (:ids)`
const MISSILE_SQL = `select ${MISSILE} from FCT_MissileType m join FCT_TechSystem t on t.GameID = m.GameID and t.TechSystemID = m.MissileID where m.GameID = :GameID and t.RaceID = :RaceID and t.TechTypeID = 122 and m.MissileID in (:ids) and ${UNIQUE_TECH}`
const TRACKING_SQL = `select t.TechSystemID, t.TechTypeID, t.DevelopCost, t.AdditionalInfo, t.AdditionalInfo2 from FCT_RaceTech r join FCT_TechSystem t on t.TechSystemID = r.TechID where r.GameID = :GameID and r.RaceID = :RaceID and t.TechTypeID in (5, 165) and ((t.GameID = 0 and t.RaceID = 0) or (t.GameID = :GameID and t.RaceID = :RaceID)) and ${UNIQUE_TECH}`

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

const carried = (loads, troops, designs) => {
  const cargo = []
  const colonists = []
  const formations = new Map()
  for (const { CargoTypeID, CargoID, Amount, CargoPoints } of loads) {
    if (CargoTypeID === 1) colonists.push({ amount: Amount })
    if (CargoTypeID === 2) cargo.push({ kind: 'installation', amount: Amount, unitTonnes: CargoPoints })
    if (CargoTypeID === 3) cargo.push({ kind: 'mineral', amount: Amount, unitTonnes: 2 })
    if (CargoTypeID === 7) cargo.push({ kind: 'trade', amount: Amount, unitTonnes: 2500 })
    if (CargoTypeID === 6) {
      const size = designs.get(CargoID)?.Size

      cargo.push({ kind: 'component', amount: Amount, unitTonnes: Number.isFinite(size) ? size * 50 : null })
    }
  }
  for (const { FormationID, RaceID, BoardingStatus, CommanderID, Units, Size } of troops) {
    if (!formations.has(FormationID)) formations.set(FormationID, { id: FormationID, raceId: RaceID, status: BoardingStatus, commanderId: CommanderID, elements: [] })
    if (Units != null) formations.get(FormationID).elements.push({ units: Units, size: Size })
  }

  return { cargo, colonists, formations: Array.from(formations.values()) }
}

const snapshot = async (read, classId, ship) => {
  const shipClass = await ownRow(read, 'FCT_ShipClass', CLASS, 'ShipClassID', classId)
  if (!shipClass) return null

  const [lines, classLoadout, technologies, towHS, [rules], fleet, damage, details] = await Promise.all([
    read('select ComponentID, NumComponent, ChanceToHit, ElectronicCTH from FCT_ClassComponent where GameID = :GameID and ClassID = :classId order by rowid', { classId }),
    read('select GameID, ShipClassID, MissileID, Amount from FCT_ClassOrdnanceTemplate where GameID = :GameID and ShipClassID = :classId', { classId }),
    read(TRACKING_SQL),
    ship && towSize(read, ship),
    read('select g.GameID, g.GameTime, g.SubPulseLength, g.OneSecondSubPulse, g.NoOverhauls, r.RaceID, r.NPR, r.SpecialNPRID from FCT_Game g join FCT_Race r on r.GameID = g.GameID where g.GameID = :GameID and r.RaceID = :RaceID'),
    ship && ownRow(read, 'FCT_Fleet', FLEET, 'FleetID', ship.FleetID),
    ship && read('select ArmourColumn as "column", Damage as depth from FCT_ArmourDamage where GameID = :GameID and ShipID = :ShipID order by ArmourColumn'),
    Promise.all(Object.entries(SHIP_READS).map(async ([name, sql]) => [name, ship ? await read(sql) : []])),
  ])
  const { losses, repairs, loads, troops, passengers, officers, bonuses, ...weapons } = Object.fromEntries(details)
  const componentIds = new Set(lines.map((line) => line.ComponentID))
  for (const load of loads) {
    if (load.CargoTypeID === 6) componentIds.add(load.CargoID)
  }
  const missileIds = new Set()
  for (const rows of [classLoadout, weapons.shipLoadout, weapons.stock, weapons.chosen]) {
    for (const row of rows) missileIds.add(row.MissileID)
  }
  const [designs, missiles, orders] = await Promise.all([
    linkedDesigns(read, COMPONENT_SQL, componentIds, 'SDComponentID', 'TurretWeaponID'),
    linkedDesigns(read, MISSILE_SQL, missileIds, 'MissileID', 'SecondStageID'),
    fleet && read('select MoveOrderID, MoveActionID, DestinationType, DestinationID from FCT_MoveOrders where GameID = :GameID and RaceID = :RaceID and FleetID = :fleetId order by MoveOrder', { fleetId: fleet.FleetID }),
  ])
  const engineIds = new Set()
  for (const missile of missiles.values()) {
    if (missile.EngineID > 0) engineIds.add(missile.EngineID)
  }
  const engines = await linkedDesigns(read, `select d.SDComponentID, d.ComponentValue ${OWN_DESIGN} where d.SDComponentID in (:ids)`, engineIds, 'SDComponentID')
  for (const missile of missiles.values()) missile.EngineValue = engines.get(missile.EngineID)?.ComponentValue ?? null
  const components = shipParts({ components: lines, damage: losses, designs })
  for (const [index, part] of components.entries()) {
    const { NumComponent, ChanceToHit, ElectronicCTH } = lines[index]
    const lost = losses.find((row) => row.ComponentID === part.id)
    if (!Number.isFinite(NumComponent) || NumComponent < 0) part.mounted = null
    if (!ship || part.mounted === null || (lost && (!Number.isInteger(lost.Number) || lost.Number < 0))) part.working = null
    Object.assign(part, { NumComponent, ChanceToHit, ElectronicCTH, turretWeapon: designs.get(part.design?.TurretWeaponID) || null })
  }
  for (const officer of officers) officer.bonuses = bonuses.filter((bonus) => bonus.CommanderID === officer.CommanderID)

  const runtime = ship ? { ...carried(loads, troops, designs), orders, passengers, damageOrder: losses.map((row) => row.ComponentID), repairQueue: repairs.map((row) => row.ComponentID) } : null

  return { ship, shipClass, fleet, towHS, components, ...weapons, classLoadout, missiles: Array.from(missiles.values()), officers, damage, technologies, rules: rules || null, runtime }
}

const reader = (database, scope) => async (sql, params) => (await database.query(sql, { replacements: { ...scope, ...params } }))[0]

export const loadAttackShip = async (database, { GameID, RaceID }, shipId) => {
  const read = reader(database, { GameID, RaceID, ShipID: shipId })
  const ship = await ownRow(read, 'FCT_Ship', SHIP, 'ShipID', shipId)

  return ship ? snapshot(read, ship.ShipClassID, ship) : null
}

export const loadAttackClass = (database, { GameID, RaceID }, classId) => snapshot(reader(database, { GameID, RaceID }), classId, null)
