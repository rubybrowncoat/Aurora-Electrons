// Whether each weapon of a race's ships can fire at the end of the next increment, and what stops it. `loadFleetWeapons` and `loadSurfaceWeapons` read the save; everything else is a pure rule over the rows, so a page and a check share one reading.
//
// The rules it follows:
// - Three answers are kept apart: the weapon itself (`ready`, `blocked` or `unknown`), its target and order, and the holds on the whole ship. An unknown target never makes a weapon unready, and an open fire order never makes one ready.
// - The next increment is taken as the shortest, 5 s. Weapons recharge once, at its start, so what clears in one step is ready.
// - The copies of a component are numbered from 1, and damage takes the highest numbers first.
// - A weapon without an assignment row is unassigned: the game writes every assignment on each save. A row that points at a design the save does not hold is unknown, never unassigned.
// - What the save cannot tell never blocks a weapon by itself: it leaves the weapon unknown where it decides the answer, and changes nothing where it does not.
// - Beam weapons recharge from the ship's reactors, one shared amount, the weapon with the lowest power requirement first. Launchers reload by the clock, faster aboard a carrier by its Carrier Operations bonus. A box launcher reloads only aboard one, or at a tenth of the speed at an ordnance transfer point.
// - Of a target only what the race itself holds is read, its contacts and its waypoints. A target without a contact held now is unknown, and whether it still exists is never looked up.
//
// A read that fails rejects. It never comes back as a ship without weapons, assignments or missiles.

import { HELD_CONTACT } from './contacts'
import { SENSOR_COMPONENT_TYPES } from './design-data'
import { missileFireControlSignature, sensorEffectiveRange } from './design-rules'
import { derive } from './query-cache'

// The shortest increment, in seconds.
export const STEP_SECONDS = 5

// DIM_ComponentType.
const [BRIDGE, REACTOR, LAUNCHER, CIWS, DECOY_LAUNCHER] = [10, 18, 22, 51, 71]
const { beamFireControl: BEAM_CONTROL, missileFireControl: MISSILE_CONTROL } = SENSOR_COMPONENT_TYPES
// The weapons that are no beam weapon on a fire control.
export const WEAPON_TYPES = Object.freeze({ launcher: LAUNCHER, ciws: CIWS, decoyLauncher: DECOY_LAUNCHER })
// SDComponentID of the Primary Flight Control and the Ordnance Transfer Hub.
const FLIGHT_CONTROL = 65740
const TRANSFER_HUB = 65776
// FCT_Commander.CommandType and FCT_CommanderBonuses.BonusID.
const [CAPTAIN, STRIKE_GROUP_COMMANDER, CARRIER_OPERATIONS] = [1, 15, 7]
// A class of up to this many hull spaces needs no bridge, and its captain's bonus counts in full.
const SMALL_CLASS_HS = 20
const TRANSFER_POINT_SHARE = 0.1
// The highest bonus an officer can have.
const MOST_BONUS = 1.5
// Stored amounts are binary fractions of decimal sums.
const TOLERANCE = 1e-9

// FCT_FireControlAssignment.TargetType.
const [SHIP, SALVO, POPULATION, GROUND_FORCES, SURFACE_WEAPONS, SHIPYARD, WAYPOINT] = [1, 3, 4, 12, 14, 16, 22]
const BODY_TARGETS = [POPULATION, GROUND_FORCES, SURFACE_WEAPONS, SHIPYARD]
const ACTIVE_CONTACT = 1

export const STATES = Object.freeze({ ready: 'ready', blocked: 'blocked', unknown: 'unknown' })

// ---------- the reads ----------

const rowsOf = async (database, sql, replacements, transaction = null) => (await database.query(sql, transaction ? { replacements, transaction } : { replacements }))[0]

const MAX_SNAPSHOT_ATTEMPTS = 3

const dataVersionOf = async (database, transaction) => {
  const result = await database.query('pragma data_version', transaction ? { transaction } : {})
  const row = result && result[0] && result[0][0]

  return row && Number.isInteger(row.data_version) ? row.data_version : null
}

// Runs `work(transaction)` inside a database transaction when available and checks `pragma data_version` before and after to guard against non-transactional cross-connection writes.
const readSnapshot = async (database, work) => {
  const runOnce = async (transaction) => {
    const before = await dataVersionOf(database, transaction)
    const value = await work(transaction)
    const after = await dataVersionOf(database, transaction)

    return { before, after, value }
  }

  for (let attempt = 1; attempt <= MAX_SNAPSHOT_ATTEMPTS; attempt++) {
    const { before, after, value } = typeof database.transaction === 'function' ? await database.transaction(runOnce) : await runOnce(null)

    if (before === null || after === null || before === after) return { dataVersion: after ?? before, value }
  }

  throw new Error('The save changed while the fleet was being read.')
}

const FLEETS_SQL = 'select FCT_Fleet.FleetID, FCT_Fleet.FleetName, FCT_Fleet.ShippingLine, count(FCT_Ship.ShipID) as Ships from FCT_Fleet left join FCT_Ship on FCT_Ship.FleetID = FCT_Fleet.FleetID and FCT_Ship.GameID = FCT_Fleet.GameID and FCT_Ship.RaceID = FCT_Fleet.RaceID where FCT_Fleet.GameID = :GameID and FCT_Fleet.RaceID = :RaceID group by FCT_Fleet.FleetID order by FCT_Fleet.FleetName, FCT_Fleet.FleetID'
const SHIPS_SQL = 'select FCT_Ship.ShipID, FCT_Ship.ShipName, FCT_Ship.ShipClassID, FCT_Ship.FleetID, FCT_ShipClass.ClassName from FCT_Ship left join FCT_ShipClass on FCT_ShipClass.ShipClassID = FCT_Ship.ShipClassID and FCT_ShipClass.GameID = FCT_Ship.GameID where FCT_Ship.GameID = :GameID and FCT_Ship.RaceID = :RaceID order by FCT_Ship.ShipName, FCT_Ship.ShipID'

// The race's own ships in the game. Every read of a ship keeps it, whatever selects the IDs.
const OWN = 'FCT_Ship.GameID = :GameID and FCT_Ship.RaceID = :RaceID'
const FLEET_SHIPS = `(select FCT_Ship.ShipID from FCT_Ship where ${OWN} and FCT_Ship.FleetID = :FleetID)`
// The fleet's ships and the race's own ships that carry them.
const SHIPS_AND_CARRIERS = `(select FCT_Ship.ShipID from FCT_Ship where ${OWN} and (FCT_Ship.FleetID = :FleetID or FCT_Ship.ShipID in (select VIR_Craft.MothershipID from FCT_Ship as VIR_Craft where VIR_Craft.GameID = :GameID and VIR_Craft.RaceID = :RaceID and VIR_Craft.FleetID = :FleetID)))`
const CLASSES = `(select FCT_Ship.ShipClassID from FCT_Ship where ${OWN} and FCT_Ship.ShipID in ${SHIPS_AND_CARRIERS})`
// The game loads a design or a missile type only with a technology of the same ID.
const withTech = (column) => `exists (select 1 from FCT_TechSystem where FCT_TechSystem.TechSystemID = ${column} and FCT_TechSystem.GameID in (0, :GameID))`
const ofFleet = (table, columns) => `select ${columns} from ${table} where ${table}.GameID = :GameID and ${table}.ShipID in ${FLEET_SHIPS}`

const DESIGN_COLUMNS = ['SDComponentID', 'Name', 'ComponentTypeID', 'Weapon', 'BeamWeapon', 'ComponentValue', 'PowerRequirement', 'RechargeRate', 'RateOfFire', 'HangarReloadOnly', 'NumberOfShots', 'MaxWeaponRange', 'DamageOutput', 'RangeModifier', 'ElectronicOnly', 'SpecialFunction', 'TrackingSpeed', 'MaxSensorRange', 'Resolution'].map((name) => `FCT_ShipDesignComponents.${name}`).join(', ')
// The targets the fleet's controls name, as one set.
const TARGETS = `(${ofFleet('FCT_FireControlAssignment', 'FCT_FireControlAssignment.TargetID, FCT_FireControlAssignment.TargetType')} and FCT_FireControlAssignment.TargetID > 0)`

const SQL = Object.freeze({
  fleet: 'select FCT_Fleet.FleetID, FCT_Fleet.FleetName, FCT_Fleet.SystemID, FCT_Fleet.Xcor, FCT_Fleet.Ycor, FCT_Game.GameTime from FCT_Fleet left join FCT_Game on FCT_Game.GameID = FCT_Fleet.GameID where FCT_Fleet.GameID = :GameID and FCT_Fleet.RaceID = :RaceID and FCT_Fleet.FleetID = :FleetID',
  ships: `select FCT_Ship.ShipID, FCT_Ship.ShipName, FCT_Ship.ShipClassID, FCT_Ship.FleetID, FCT_Ship.MothershipID, FCT_Ship.FireDelay, FCT_Ship.SensorDelay, FCT_Ship.SyncFire, FCT_Ship.CrewMorale, FCT_ShipClass.ClassName, FCT_ShipClass.Size from FCT_Ship left join FCT_ShipClass on FCT_ShipClass.ShipClassID = FCT_Ship.ShipClassID and FCT_ShipClass.GameID = FCT_Ship.GameID where ${OWN} and FCT_Ship.ShipID in ${SHIPS_AND_CARRIERS} order by FCT_Ship.ShipName, FCT_Ship.ShipID`,
  components: `select FCT_ClassComponent.ClassID, FCT_ClassComponent.ComponentID, FCT_ClassComponent.NumComponent from FCT_ClassComponent where FCT_ClassComponent.GameID = :GameID and FCT_ClassComponent.ClassID in ${CLASSES}`,
  damage: `select FCT_DamagedComponent.ShipID, FCT_DamagedComponent.ComponentID, FCT_DamagedComponent.Number from FCT_DamagedComponent where FCT_DamagedComponent.GameID = :GameID and FCT_DamagedComponent.ShipID in ${SHIPS_AND_CARRIERS}`,
  // The designs the classes mount and those the assignments name, which can be aboard no longer.
  designs: `select ${DESIGN_COLUMNS} from FCT_ShipDesignComponents where FCT_ShipDesignComponents.GameID in (0, :GameID) and FCT_ShipDesignComponents.SDComponentID in (select FCT_ClassComponent.ComponentID from FCT_ClassComponent where FCT_ClassComponent.GameID = :GameID and FCT_ClassComponent.ClassID in ${CLASSES} union ${ofFleet('FCT_WeaponAssignment', 'FCT_WeaponAssignment.FCTypeID')}) and ${withTech('FCT_ShipDesignComponents.SDComponentID')}`,
  assignments: ofFleet('FCT_WeaponAssignment', 'FCT_WeaponAssignment.ShipID, FCT_WeaponAssignment.WeaponID, FCT_WeaponAssignment.WeaponNum, FCT_WeaponAssignment.FCTypeID, FCT_WeaponAssignment.FCNum'),
  // Every control, those without weapons too.
  controls: ofFleet('FCT_FireControlAssignment', 'FCT_FireControlAssignment.ShipID, FCT_FireControlAssignment.FCTypeID, FCT_FireControlAssignment.FCNum, FCT_FireControlAssignment.TargetID, FCT_FireControlAssignment.TargetType, FCT_FireControlAssignment.OpenFire, FCT_FireControlAssignment.PointDefenceMode, FCT_FireControlAssignment.PDFireConcentration, FCT_FireControlAssignment.PointDefencePriority, FCT_FireControlAssignment.MinimumAMMRange'),
  chosen: ofFleet('FCT_MissileAssignment', 'FCT_MissileAssignment.ShipID, FCT_MissileAssignment.WeaponID, FCT_MissileAssignment.WeaponNum, FCT_MissileAssignment.MissileID'),
  missiles: `select FCT_MissileType.MissileID, FCT_MissileType.Name, FCT_MissileType.Size from FCT_MissileType where FCT_MissileType.GameID = :GameID and FCT_MissileType.MissileID in (${ofFleet('FCT_MissileAssignment', 'FCT_MissileAssignment.MissileID')}) and ${withTech('FCT_MissileType.MissileID')}`,
  stock: ofFleet('FCT_ShipWeapon', 'FCT_ShipWeapon.ShipID, FCT_ShipWeapon.MissileID, FCT_ShipWeapon.Amount'),
  recharges: ofFleet('FCT_WeaponRecharge', 'FCT_WeaponRecharge.ShipID, FCT_WeaponRecharge.WeaponID, FCT_WeaponRecharge.WeaponNumber, FCT_WeaponRecharge.RechargeRemaining'),
  decoys: ofFleet('FCT_DecoyAssignment', 'FCT_DecoyAssignment.ShipID, FCT_DecoyAssignment.LauncherID, FCT_DecoyAssignment.LauncherNum'),
  officers: `select FCT_Commander.CommandID as ShipID, FCT_Commander.CommandType, coalesce(FCT_CommanderBonuses.BonusValue, 1) as Bonus from FCT_Commander left join FCT_CommanderBonuses on FCT_CommanderBonuses.CommanderID = FCT_Commander.CommanderID and FCT_CommanderBonuses.GameID = FCT_Commander.GameID and FCT_CommanderBonuses.BonusID = ${CARRIER_OPERATIONS} where FCT_Commander.GameID = :GameID and FCT_Commander.RaceID = :RaceID and FCT_Commander.CommandType in (${CAPTAIN}, ${STRIKE_GROUP_COMMANDER}) and FCT_Commander.CommandID in ${SHIPS_AND_CARRIERS}`,
  // The race's colonies with a transfer station or a spaceport, and its ships with a working transfer hub, in the fleet's system. `Here` is 1 at exactly the fleet's point, 0 elsewhere and null where the save does not say where the colony is.
  transferPoints: `select FCT_SystemBody.Xcor = FCT_Fleet.Xcor and FCT_SystemBody.Ycor = FCT_Fleet.Ycor as Here from FCT_Fleet inner join FCT_Population on FCT_Population.GameID = FCT_Fleet.GameID and FCT_Population.RaceID = FCT_Fleet.RaceID and FCT_Population.SystemID = FCT_Fleet.SystemID left join FCT_SystemBody on FCT_SystemBody.SystemBodyID = FCT_Population.SystemBodyID and FCT_SystemBody.GameID = FCT_Population.GameID inner join FCT_PopulationInstallations on FCT_PopulationInstallations.PopID = FCT_Population.PopulationID and FCT_PopulationInstallations.GameID = FCT_Population.GameID inner join DIM_PlanetaryInstallation on DIM_PlanetaryInstallation.PlanetaryInstallationID = FCT_PopulationInstallations.PlanetaryInstallationID where FCT_Fleet.GameID = :GameID and FCT_Fleet.RaceID = :RaceID and FCT_Fleet.FleetID = :FleetID and DIM_PlanetaryInstallation.MassOrdnanceTransfer * FCT_PopulationInstallations.Amount > 0 union all select 1 from FCT_Fleet inner join FCT_Fleet as VIR_Host on VIR_Host.GameID = FCT_Fleet.GameID and VIR_Host.RaceID = FCT_Fleet.RaceID and VIR_Host.SystemID = FCT_Fleet.SystemID and VIR_Host.Xcor = FCT_Fleet.Xcor and VIR_Host.Ycor = FCT_Fleet.Ycor inner join FCT_Ship on FCT_Ship.FleetID = VIR_Host.FleetID and FCT_Ship.GameID = VIR_Host.GameID and FCT_Ship.RaceID = VIR_Host.RaceID inner join FCT_ClassComponent on FCT_ClassComponent.ClassID = FCT_Ship.ShipClassID and FCT_ClassComponent.GameID = FCT_Ship.GameID and FCT_ClassComponent.ComponentID = ${TRANSFER_HUB} left join FCT_DamagedComponent on FCT_DamagedComponent.ShipID = FCT_Ship.ShipID and FCT_DamagedComponent.GameID = FCT_Ship.GameID and FCT_DamagedComponent.ComponentID = FCT_ClassComponent.ComponentID where FCT_Fleet.GameID = :GameID and FCT_Fleet.RaceID = :RaceID and FCT_Fleet.FleetID = :FleetID and FCT_ClassComponent.NumComponent > coalesce(FCT_DamagedComponent.Number, 0)`,
  // What the race itself holds of the targets its controls name. No target is joined to the ships, colonies or salvos of the save.
  contacts: `select FCT_Contacts.ContactID, FCT_Contacts.ContactType, FCT_Contacts.ContactMethod, FCT_Contacts.SystemID, FCT_Contacts.Xcor, FCT_Contacts.Ycor from FCT_Contacts inner join FCT_Game on FCT_Game.GameID = FCT_Contacts.GameID where FCT_Contacts.GameID = :GameID and FCT_Contacts.DetectRaceID = :RaceID and ${HELD_CONTACT} and (FCT_Contacts.ContactID, FCT_Contacts.ContactType) in ${TARGETS}`,
  waypoints: `select FCT_Waypoint.WaypointID, FCT_Waypoint.SystemID, FCT_Waypoint.Xcor, FCT_Waypoint.Ycor from FCT_Waypoint where FCT_Waypoint.GameID = :GameID and FCT_Waypoint.RaceID = :RaceID and (FCT_Waypoint.WaypointID, ${WAYPOINT}) in ${TARGETS}`,
})

const SURFACE_SQL = `select FCT_GroundUnitFormationElement.ElementID, FCT_GroundUnitFormationElement.Units, FCT_GroundUnitFormationElement.TargetSelection, FCT_GroundUnitFormation.FormationID, FCT_GroundUnitFormation.Name as FormationName, FCT_GroundUnitFormation.PopulationID, FCT_GroundUnitClass.ClassName, FCT_GroundUnitClass.MaxWeaponRange, FCT_GroundUnitClass.RechargeTime, exists (select 1 from FCT_ShipDesignComponents where FCT_ShipDesignComponents.SDComponentID = FCT_GroundUnitClass.STOWeapon and FCT_ShipDesignComponents.GameID in (0, :GameID) and ${withTech('FCT_ShipDesignComponents.SDComponentID')}) as WeaponKnown, (select count(*) from FCT_ElementRecharge where FCT_ElementRecharge.ElementID = FCT_GroundUnitFormationElement.ElementID and FCT_ElementRecharge.GameID = FCT_GroundUnitFormationElement.GameID and FCT_ElementRecharge.RechargeRemaining > ${STEP_SECONDS}) as Reloading from FCT_GroundUnitFormationElement inner join FCT_GroundUnitFormation on FCT_GroundUnitFormation.FormationID = FCT_GroundUnitFormationElement.FormationID and FCT_GroundUnitFormation.GameID = FCT_GroundUnitFormationElement.GameID inner join FCT_GroundUnitClass on FCT_GroundUnitClass.GroundUnitClassID = FCT_GroundUnitFormationElement.ClassID and FCT_GroundUnitClass.GameID = FCT_GroundUnitFormationElement.GameID where FCT_GroundUnitFormationElement.GameID = :GameID and FCT_GroundUnitFormation.RaceID = :RaceID and FCT_GroundUnitClass.STOWeapon > 0 order by FCT_GroundUnitFormation.Name, FCT_GroundUnitFormationElement.ElementID`

// Everything the rules need of one fleet of the race, as `fleetReadiness` takes it, or null when the race has no such fleet. Wrapped in `derive` and a version-checked snapshot so every mounted section receives the same revision of the fleet.
export const loadFleetWeapons = (database, { GameID, RaceID, FleetID }) => derive(database, `weapon-readiness:fleet:${GameID}:${RaceID}:${FleetID}`, [GameID, RaceID, FleetID], async () => {
  const names = Object.keys(SQL)
  const { value, dataVersion } = await readSnapshot(database, async (transaction) => {
    const entries = await Promise.all(names.map(async (name) => [name, await rowsOf(database, SQL[name], { GameID, RaceID, FleetID }, transaction)]))

    return Object.fromEntries(entries)
  })
  const { fleet, ...rows } = value

  if (!fleet.length) return null
  const revision = Object.freeze({ GameID, RaceID, FleetID, gameTime: fleet[0].GameTime ?? null, dataVersion })

  return Object.freeze({ fleet: fleet[0], ...rows, revision })
})

// The race's fleets and ships from one consistent snapshot, shared via `derive`.
export const loadFleetList = (database, { GameID, RaceID }) => derive(database, `weapon-readiness:forces:${GameID}:${RaceID}`, [GameID, RaceID], async () => {
  const { value, dataVersion } = await readSnapshot(database, async (transaction) => {
    const [fleets, ships] = await Promise.all([FLEETS_SQL, SHIPS_SQL].map((sql) => rowsOf(database, sql, { GameID, RaceID }, transaction)))

    return { fleets, ships }
  })

  return Object.freeze({ ...value, dataVersion })
})

// The race's surface-to-orbit elements, a row each, as `surfaceReadiness` takes them.
export const loadSurfaceWeapons = (database, { GameID, RaceID }) => rowsOf(database, SURFACE_SQL, { GameID, RaceID })

// ---------- parts and slots ----------

const keyOf = (...ids) => ids.join(':')

const groupBy = (rows, column) => rows.reduce((groups, row) => {
  const group = groups.get(row[column])

  if (group) group.push(row)
  else groups.set(row[column], [row])

  return groups
}, new Map())

// The components of one ship: { id, design, mounted, working }, with a null `design` where the save does not hold it. The working copies are the numbers from 1 to `working`.
export const shipParts = ({ components, damage, designs }) => components.map(({ ComponentID, NumComponent }) => {
  const mounted = Math.trunc(NumComponent)
  const lost = damage.find((row) => row.ComponentID === ComponentID)

  return { id: ComponentID, design: designs.get(ComponentID) || null, mounted, working: Math.max(0, mounted - (lost ? lost.Number : 0)) }
})

// The weapons that take a fire control: neither CIWS, which needs none, nor decoy launchers, which have assignments of their own.
const takesControl = ({ design }) => Boolean(design && design.Weapon) && design.ComponentTypeID !== CIWS && design.ComponentTypeID !== DECOY_LAUNCHER

const range = (count) => Array.from({ length: count }, (_, index) => index + 1)

// Where each working weapon of a ship stands with its fire control: { slots: [{ weaponId, number, slot, reasons, control }], stale }. `slot` is assigned, unassigned, unknown or incompatible, and every working weapon has exactly one. `control` is { id, number, design, row }, null without a single control. `stale` counts the weapons with a row that are not aboard or do not work: they lower no count. One the class mounts whose design the save does not hold is not among them.
export const weaponSlots = ({ parts, designs, assignments, controls }) => {
  const rows = new Map()

  assignments.forEach(({ WeaponID, WeaponNum, FCTypeID, FCNum }) => {
    const key = keyOf(WeaponID, WeaponNum)

    if (!rows.has(key)) rows.set(key, new Map())
    // The same row twice is one assignment.
    rows.get(key).set(keyOf(FCTypeID, FCNum), { id: FCTypeID, number: FCNum })
  })

  const controlRows = new Map(controls.map((row) => [keyOf(row.FCTypeID, row.FCNum), row]))
  const working = new Map(parts.map((part) => [part.id, part.working]))
  const slotOf = (part, number) => {
    const key = keyOf(part.id, number)
    const found = rows.get(key)

    if (!found) return { slot: 'unassigned', reasons: ['unassigned'], control: null }
    if (found.size > 1) return { slot: 'unknown', reasons: ['assigned-twice'], control: null }

    const [{ id, number: controlNumber }] = found.values()
    const design = designs.get(id) || null
    const control = { id, number: controlNumber, design, row: controlRows.get(keyOf(id, controlNumber)) || null }

    if (!design) return { slot: 'unknown', reasons: ['control-not-in-save'], control }
    if (design.ComponentTypeID !== (part.design.BeamWeapon ? BEAM_CONTROL : MISSILE_CONTROL)) return { slot: 'incompatible', reasons: ['incompatible'], control }

    const reasons = [...(controlNumber >= 1 && controlNumber <= (working.get(id) || 0) ? [] : ['control-not-aboard']), ...(control.row ? [] : ['control-row-missing'])]

    return { slot: reasons.length ? 'unknown' : 'assigned', reasons, control }
  }
  const slots = parts.filter(takesControl).flatMap((part) => range(part.working).map((number) => ({ weaponId: part.id, number, ...slotOf(part, number) })))

  const stale = assignments.filter(({ WeaponID, WeaponNum }) => WeaponNum < 1 || WeaponNum > (working.get(WeaponID) || 0))

  return { slots, stale: new Set(stale.map(({ WeaponID, WeaponNum }) => keyOf(WeaponID, WeaponNum))).size }
}

// ---------- recharge ----------

// The steps of 5 s after which each recharging beam weapon can fire, by weapon and number: null when it never does. `recharges` are the ship's rows of beam weapons with their design.
export const beamSteps = (recharges, power) => {
  const waiting = recharges.map(({ design, key, remaining }) => ({ design, key, remaining, steps: remaining > TOLERANCE ? null : 0 })).sort((a, b) => a.design.PowerRequirement - b.design.PowerRequirement)
  let moved = true

  for (let step = 1; moved; step++) {
    let left = power

    moved = false
    waiting.forEach((weapon) => {
      if (weapon.steps !== null) return
      const taken = Math.min(weapon.design.RechargeRate, left, weapon.remaining)

      if (!(taken > 0)) return
      moved = true
      left -= taken
      weapon.remaining -= taken
      if (weapon.remaining <= TOLERANCE) weapon.steps = step
    })
  }

  return new Map(waiting.map(({ key, steps }) => [key, steps]))
}

// The Carrier Operations bonus a carrier gives the launchers aboard it. The two officers count apart: the strike group commander in full with a working Primary Flight Control, the captain by half with a working bridge. A class of up to 20 HS needs no bridge and has its captain's bonus in full. Null only where a bonus is there and what the save lacks decides it: the parts, the size of the class, or a part that may be the bridge.
export const carrierRate = ({ size, parts, officers }) => {
  const bonusOf = (post) => officers.find(({ CommandType }) => CommandType === post)?.Bonus ?? 1
  const commander = bonusOf(STRIKE_GROUP_COMMANDER)
  const captain = bonusOf(CAPTAIN)

  if (commander === 1 && captain === 1) return 1
  if (!parts.length) return null
  const strike = parts.some(({ id, working }) => id === FLIGHT_CONTROL && working > 0) ? commander : 1

  if (captain === 1) return strike
  if (!Number.isFinite(size)) return null
  if (size <= SMALL_CLASS_HS) return strike * captain
  const bridges = parts.reduce((total, { design, working }) => total + (design && design.ComponentTypeID === BRIDGE ? working * design.ComponentValue : 0), 0)

  if (bridges >= 1) return strike * (1 + (captain - 1) / 2)

  return parts.some(({ design, working }) => !design && working > 0) ? null : strike
}

// The seconds of reload a launcher gains in one step, as { least, most }: 0 where it does not reload, two figures where the save leaves it open. No officer slows a carrier down, both together have at most their two highest bonuses, and a transfer point is there or not.
const reloadPerStep = ({ design, docked, carrierBonus, atTransferPoint }) => {
  const exact = (gain) => ({ least: gain, most: gain })

  if (docked) return carrierBonus === null ? { least: STEP_SECONDS, most: STEP_SECONDS * MOST_BONUS ** 2 } : exact(STEP_SECONDS * carrierBonus)
  if (!design.HangarReloadOnly) return exact(STEP_SECONDS)
  const slow = STEP_SECONDS * TRANSFER_POINT_SHARE

  return atTransferPoint === null ? { least: 0, most: slow } : exact(atTransferPoint ? slow : 0)
}

// ---------- the weapon itself ----------

// The state of every weapon of a ship: [{ weaponId, number, name, typeId, state, reasons, notes, missileId, readyInSeconds, control }]. A damaged weapon is listed by its number. A design the save does not hold gives one entry without a number, because whether it is a weapon is not known either.
// `readyInSeconds` is the length of the increments of 5 s until the recharge or reload is done: 0 with nothing left of it, null when it never is, is not known, or may take a step more than the figures say. `carrierBonus` and `atTransferPoint` are null when unknown and matter to launchers alone, and so does `docked`, whether the ship is aboard a carrier.
export const weaponStates = ({ ship, parts, slots, chosen, missiles, stock, recharges, decoys, docked = false, carrierBonus, atTransferPoint }) => {
  const slotAt = new Map(slots.map((slot) => [keyOf(slot.weaponId, slot.number), slot]))
  const missileAt = new Map([...chosen].reverse().map(({ WeaponID, WeaponNum, MissileID }) => [keyOf(WeaponID, WeaponNum), MissileID]))
  const aboard = new Map(stock.map(({ MissileID, Amount }) => [MissileID, Amount]))
  const loaded = stock.some(({ Amount }) => Amount > 0)
  const decoyAt = new Set(decoys.map(({ LauncherID, LauncherNum }) => keyOf(LauncherID, LauncherNum)))
  const left = new Map(recharges.map(({ WeaponID, WeaponNumber, RechargeRemaining }) => [keyOf(WeaponID, WeaponNumber), RechargeRemaining]))
  const designAt = new Map(parts.map(({ id, design }) => [id, design]))
  const workingAt = new Map(parts.map(({ id, working }) => [id, working]))
  const power = parts.reduce((total, { design, working }) => total + (design && design.ComponentTypeID === REACTOR ? working * design.ComponentValue : 0), 0)
  // A part the save does not hold may be a reactor unless it recharges itself, and the recharge row of such a part may take power first, at most what it still owes. The steps are worked out for the most and the least power that leaves.
  const powerOpen = parts.some(({ id, design, working }) => !design && working > 0 && !recharges.some(({ WeaponID }) => WeaponID === id))
  const rivals = recharges.reduce((total, { WeaponID, RechargeRemaining }) => total + (designAt.get(WeaponID) ? 0 : Math.max(0, RechargeRemaining)), 0)
  const beams = recharges.filter(({ WeaponID, WeaponNumber }) => designAt.get(WeaponID)?.BeamWeapon && WeaponNumber >= 1 && WeaponNumber <= (workingAt.get(WeaponID) || 0)).map(({ WeaponID, WeaponNumber, RechargeRemaining }) => ({ design: designAt.get(WeaponID), key: keyOf(WeaponID, WeaponNumber), remaining: RechargeRemaining }))
  const soonest = beamSteps(beams, powerOpen ? Infinity : power)
  const latest = powerOpen || rivals > 0 ? beamSteps(beams, Math.max(0, power - rivals)) : soonest

  const ordnance = (key, design, blocked, unknown) => {
    const missileId = missileAt.get(key) ?? null
    const missile = missiles.get(missileId)

    if (missileId === null) blocked.push('no-missile-chosen')
    else if (!missile) unknown.push('missile-not-in-save')
    else {
      if (missile.Size > design.ComponentValue) blocked.push('missile-too-large')
      if (!(aboard.get(missileId) > 0)) blocked.push(loaded ? 'out-of-ammunition' : 'magazine-empty')
    }

    return missileId
  }

  // The seconds until a launcher is loaded.
  const reload = (remaining, design, blocked, unknown) => {
    const { least, most } = reloadPerStep({ design, docked, carrierBonus, atTransferPoint })

    if (least !== most) {
      if (remaining <= least + TOLERANCE) return STEP_SECONDS
      // With nothing certain to gain, whether it reloads at all is open.
      if (remaining > most + TOLERANCE) blocked.push(least > 0 ? 'reloading' : 'not-loaded')
      else unknown.push('reload-rate-unknown')
      return null
    }
    const gain = most
    if (gain === 0) {
      blocked.push('reload-needs-hangar-or-transfer-point')
      return null
    }
    // The game rounds the bonus as a decimal, so a reload that ends exactly on a step of a carrier may be done with it or take one more.
    const rounded = Math.round(remaining / gain)
    const doubtful = docked && gain !== STEP_SECONDS && rounded >= 1 && Math.abs(remaining - rounded * gain) <= TOLERANCE

    if (doubtful && remaining <= gain + TOLERANCE) unknown.push('reload-boundary')
    else if (remaining > gain + TOLERANCE) blocked.push('reloading')

    return doubtful ? null : Math.ceil((remaining - TOLERANCE) / gain) * STEP_SECONDS
  }

  // The seconds until a beam weapon is charged. What the most power cannot do is certain, and so is what the least does.
  const recharge = (key, blocked, unknown) => {
    const first = soonest.get(key)
    const last = latest.get(key)

    if (first === null) blocked.push('no-power')
    else if (first > 1) blocked.push('recharging')
    else if (last !== 1) unknown.push('recharge-rate-unknown')

    return first === null || first !== last ? null : first * STEP_SECONDS
  }

  const stateOf = ({ id, design, working }, number) => {
    const key = keyOf(id, number)
    const entry = { weaponId: id, number, name: design.Name, typeId: design.ComponentTypeID, reasons: ['damaged'], notes: [], missileId: null, readyInSeconds: null, control: null }

    if (number > working) return { ...entry, state: STATES.blocked }
    const noMorale = ship.CrewMorale <= 0

    if (design.ComponentTypeID === CIWS) return { ...entry, state: STATES.ready, reasons: [], notes: noMorale ? ['cannot-hit'] : [], readyInSeconds: 0 }
    const slot = slotAt.get(key)
    const blocked = []
    const unknown = []

    if (design.ComponentTypeID === DECOY_LAUNCHER) {
      if (!decoyAt.has(key)) blocked.push('unassigned')
    } else (slot.slot === 'unknown' ? unknown : blocked).push(...slot.reasons)

    const missileId = design.BeamWeapon ? null : ordnance(key, design, blocked, unknown)
    const remaining = left.get(key) || 0
    let readyInSeconds = 0

    if (remaining > 0 && !design.BeamWeapon) readyInSeconds = reload(remaining, design, blocked, unknown)
    // A weapon that needs no power is charged again at the next step, with or without a reactor.
    else if (remaining > 0 && design.PowerRequirement > 0) readyInSeconds = recharge(key, blocked, unknown)
    if (design.BeamWeapon && noMorale) blocked.push('no-crew-morale')

    return { ...entry, state: blocked.length ? STATES.blocked : unknown.length ? STATES.unknown : STATES.ready, reasons: [...blocked, ...unknown], missileId, readyInSeconds, control: slot ? slot.control : null }
  }

  return parts.flatMap((part) => {
    if (!part.design) return [{ weaponId: part.id, number: null, name: null, typeId: null, state: STATES.unknown, reasons: ['component-not-in-save'], notes: [], missileId: null, readyInSeconds: null, control: null }]

    return part.design.Weapon ? range(part.mounted).map((number) => stateOf(part, number)) : []
  })
}

// ---------- target and order ----------

// How far a beam weapon reaches, in km: its stored range, or its damage times its range modifier where none is stored.
export const weaponReach = (design) => (design.MaxWeaponRange > 0 ? design.MaxWeaponRange : Math.trunc(design.DamageOutput * design.RangeModifier))

// How far a missile fire control reaches the smallest missile there is, in km.
const leastMissileReach = (control) => sensorEffectiveRange({ rangeKm: control.MaxSensorRange, resolution: control.Resolution, signature: missileFireControlSignature({ sizeMsp: 0 }) }).value

const controlReachState = (control, type, distanceKm) => {
  if (distanceKm > control.MaxSensorRange) return 'out-of-range'
  if (BODY_TARGETS.includes(type)) return 'in-range'
  if (type === SALVO && distanceKm <= leastMissileReach(control)) return 'in-range'

  // The size and the jammer of a ship, and the size of a missile, shorten the range by what the race may not know.
  return 'unknown'
}

const distanceTo = (fleet, place) => (place.SystemID === fleet.SystemID ? Math.hypot(place.Xcor - fleet.Xcor, place.Ycor - fleet.Ycor) : null)

// The target and order of an assigned weapon: { state, order, distanceKm, reachKm }. `state` is none, in-range, out-of-range, wrong-target or unknown; `order` open, closed or unknown. `contacts` are the ones the race holds now, `waypoints` its own.
export const targetState = ({ control, weapon, contacts, waypoints, fleet }) => {
  const { row, design } = control

  if (!row) return { state: 'unknown', order: 'unknown', distanceKm: null, reachKm: null }
  const { TargetID: id, TargetType: type } = row
  const beam = Boolean(weapon.BeamWeapon)
  // A beam control's range is not included: at it the chance to hit is 0.
  const reachKm = beam ? Math.min(weaponReach(weapon), design.ComponentValue) : design.MaxSensorRange
  const answer = (state, distanceKm = null) => ({ state, order: row.OpenFire ? 'open' : 'closed', distanceKm, reachKm })

  if (!(id > 0)) return answer('none')
  if (weapon.ElectronicOnly && type !== SHIP && type !== SALVO) return answer('wrong-target')
  if (type === WAYPOINT) {
    const waypoint = beam ? null : waypoints.find(({ WaypointID }) => WaypointID === id)
    const distanceKm = waypoint ? distanceTo(fleet, waypoint) : null

    // No range is tested against a waypoint.
    return answer(distanceKm === null ? 'unknown' : 'in-range', distanceKm)
  }
  if (type !== SHIP && type !== SALVO && !BODY_TARGETS.includes(type)) return answer('unknown')
  const contact = contacts.find((held) => held.ContactID === id && held.ContactType === type && (type === POPULATION || held.ContactMethod === ACTIVE_CONTACT))
  const distanceKm = contact ? distanceTo(fleet, contact) : null

  if (distanceKm === null) return answer('unknown')
  if (beam) return answer(distanceKm <= weaponReach(weapon) && distanceKm < design.ComponentValue ? 'in-range' : 'out-of-range', distanceKm)

  return answer(controlReachState(design, type, distanceKm), distanceKm)
}

// ---------- the whole ship ----------

// Whether a sensor delay lets controlled weapons meet an arrival in a subpulse of an increment, counted from 1. CIWS and decoys never wait for it.
export const arrivalDefended = ({ sensorDelay, subpulse, subpulseSeconds }) => sensorDelay - (subpulse - 1) * subpulseSeconds <= 0

const delaysOthers = ({ SyncFire, FireDelay }) => Boolean(SyncFire) && FireDelay > STEP_SECONDS

// How many ships of a fleet the others wait for under synchronous fire: { all, open }, `open` those with a control set to open fire. `ships` are { ShipID, SyncFire, FireDelay } and `openShips` the IDs of those with an open control.
export const syncDelays = (ships, openShips) => {
  const delayed = ships.filter(delaysOthers)

  return { all: delayed.length, open: delayed.filter(({ ShipID }) => openShips.has(ShipID)).length }
}

// What holds the controlled weapons of a whole ship. `delays` are those of its fleet, itself included, and `open` whether it has a control set to open fire. Beams wait for every delayed synchronous partner, missiles only for those that are open. `arrivalHeldSeconds` is how long from now arrivals are not met; at the end of the increment defence is held only by a delay that outlasts it.
export const shipHolds = ({ ship, docked, open, delays }) => {
  const own = delaysOthers(ship) ? 1 : 0
  const attack = (others) => [...(docked ? ['docked'] : []), ...(ship.FireDelay > STEP_SECONDS ? ['fire-delay'] : []), ...(ship.SyncFire && others > 0 ? ['sync-wait'] : [])]

  return {
    attack: { beams: attack(delays.all - own), launchers: attack(delays.open - (open ? own : 0)) },
    defence: { docked, arrivalHeldSeconds: Math.max(0, ship.SensorDelay), end: ship.SensorDelay > STEP_SECONDS },
  }
}

// The launchers of a ship that are ready for each missile beside the missiles aboard, since they share one stock: [{ missileId, readyLaunchers, aboard }].
export const sharedStock = ({ states, stock }) => {
  const ready = groupBy(states.filter(({ state, typeId, missileId }) => state === STATES.ready && typeId === LAUNCHER && missileId !== null), 'missileId')

  return [...ready].map(([missileId, launchers]) => ({ missileId, readyLaunchers: launchers.length, aboard: stock.find((row) => row.MissileID === missileId).Amount }))
}

// The weapons of a fleet as `loadFleetWeapons` read it, by ship: [{ shipId, name, classId, className, holds, weapons, parts, slots, stale, controls, stock, partsKnown, carrierMissing }]. Each weapon has its state and, on a control, its `target`. A ship whose class or components the save does not hold has no weapons and `partsKnown` false: that is unknown, not a ship without weapons. It is false as well where a part of the ship is missing from the save, with the weapons that are known listed. `carrierMissing` marks a ship whose carrier the save does not hold: the game takes it as not docked, and so do its holds and its reload.
export const fleetReadiness = (loaded) => {
  if (!loaded) return []
  const { fleet, ships, contacts, waypoints } = loaded
  const designs = new Map(loaded.designs.map((design) => [design.SDComponentID, design]))
  const missiles = new Map(loaded.missiles.map((missile) => [missile.MissileID, missile]))
  const byShip = Object.fromEntries(['damage', 'assignments', 'controls', 'chosen', 'stock', 'recharges', 'decoys', 'officers'].map((name) => [name, groupBy(loaded[name], 'ShipID')]))
  const components = groupBy(loaded.components, 'ClassID')
  const of = (name, ship) => byShip[name].get(ship.ShipID) || []
  const partsOf = (ship) => shipParts({ components: components.get(ship.ShipClassID) || [], damage: of('damage', ship), designs })
  const shipAt = new Map(ships.map((ship) => [ship.ShipID, ship]))
  const rates = new Map()
  const rateOf = (id) => {
    if (!rates.has(id)) {
      const carrier = shipAt.get(id)

      rates.set(id, carrierRate({ size: carrier.Size, parts: partsOf(carrier), officers: of('officers', carrier) }))
    }

    return rates.get(id)
  }
  const members = ships.filter(({ FleetID }) => FleetID === fleet.FleetID)
  const openShips = new Set(loaded.controls.filter(({ OpenFire }) => OpenFire).map(({ ShipID }) => ShipID))
  const delays = syncDelays(members, openShips)
  // Null where the save does not say where the fleet or a colony with a transfer point stands.
  const atTransferPoint = loaded.transferPoints.some(({ Here }) => Here === 1) || (fleet.SystemID === null || loaded.transferPoints.some(({ Here }) => Here === null) ? null : false)

  return members.map((ship) => {
    const parts = partsOf(ship)
    const docked = shipAt.has(ship.MothershipID)
    const controls = of('controls', ship)
    const stock = of('stock', ship)
    const { slots, stale } = weaponSlots({ parts, designs, assignments: of('assignments', ship), controls })
    const states = weaponStates({ ship, parts, slots, chosen: of('chosen', ship), missiles, stock, recharges: of('recharges', ship), decoys: of('decoys', ship), docked, carrierBonus: docked ? rateOf(ship.MothershipID) : null, atTransferPoint })
    // A control of the wrong kind, or one the save does not hold, says nothing about reach.
    const targetOf = ({ weaponId, control, reasons }) => (control && control.design && !reasons.includes('incompatible') ? targetState({ control, weapon: designs.get(weaponId), contacts, waypoints, fleet }) : null)

    return {
      shipId: ship.ShipID,
      name: ship.ShipName,
      classId: ship.ShipClassID,
      className: ship.ClassName,
      partsKnown: parts.length > 0 && parts.every(({ design }) => design),
      holds: shipHolds({ ship, docked, open: openShips.has(ship.ShipID), delays }),
      carrierMissing: ship.MothershipID > 0 && !docked,
      weapons: states.map((state) => ({ ...state, target: targetOf(state) })),
      parts,
      slots,
      stale,
      controls,
      stock: sharedStock({ states, stock }),
    }
  })
}

// ---------- surface-to-orbit weapons ----------

// FCT_GroundUnitFormationElement.TargetSelection: what an element fires at. 0 is never, and 14 has no target.
const FIRES_AT = Object.freeze({ ...Object.fromEntries(range(6).map((selection) => [selection, 'ships'])), 7: 'shipyards', 8: 'area-defence', 9: 'arrival-defence', 10: 'arrival-defence', 11: 'arrival-defence', 12: 'populations', 13: 'ground-forces' })
const NEVER_FIRES = Object.freeze({ 0: 'do-not-fire', 14: 'selection-never-fires' })

// The state of each surface-to-orbit element: { elementId, formationId, formation, name, units, readyMounts, firesAt, state, reasons }. A mount is ready when its recharge ends with the next step. A formation aboard a ship does not fire.
export const surfaceReadiness = (rows) => rows.map((row) => {
  const { ElementID, FormationID, FormationName, ClassName, Units, TargetSelection, PopulationID, WeaponKnown, Reloading } = row
  const firesAt = FIRES_AT[TargetSelection] || null
  const never = NEVER_FIRES[TargetSelection]
  const readyMounts = Math.max(0, Units - Reloading)
  const blocked = [...(PopulationID > 0 ? [] : ['embarked']), ...(never ? [never] : []), ...(readyMounts ? [] : ['recharging'])]
  const unknown = [...(WeaponKnown ? [] : ['component-not-in-save']), ...(firesAt || never ? [] : ['selection-not-known'])]

  return { elementId: ElementID, formationId: FormationID, formation: FormationName, name: ClassName, units: Units, readyMounts, firesAt, state: blocked.length ? STATES.blocked : unknown.length ? STATES.unknown : STATES.ready, reasons: [...blocked, ...unknown] }
})
