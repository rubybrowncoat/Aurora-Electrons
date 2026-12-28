import { loadJumpPoints, searchRoutes } from './jump-graph'
import { MINERALS } from './minerals'
import { flagOf } from './production'
import { valueOrNull } from './provenance'
import { loadYards, yardEligibility } from './refits'
import { positionRecord } from './route-position'
import { avoidRules, loadAvoidSystems } from './safe-routes'
import { JUMP_DRIVE_COLUMNS, fleetCanTransit } from './transport'

const rows = async (database, replacements, sql) => (await database.query(sql, { replacements }))[0]
const byId = (list, key) => new Map(list.map((row) => [row[key], row]))
const known = Number.isFinite
const mineralColumns = (table) => MINERALS.map(({ name }) => `${table}.${name}`).join(', ')
const ownFleet = 'left join FCT_Fleet on FCT_Fleet.GameID = FCT_Ship.GameID and FCT_Fleet.RaceID = FCT_Ship.RaceID and FCT_Fleet.FleetID = FCT_Ship.FleetID'
const survey = 'left join FCT_RaceSysSurvey on FCT_RaceSysSurvey.GameID = FCT_Fleet.GameID and FCT_RaceSysSurvey.RaceID = FCT_Fleet.RaceID and FCT_RaceSysSurvey.SystemID = FCT_Fleet.SystemID'
const place = 'FCT_Fleet.FleetID, FCT_Fleet.FleetName, FCT_RaceSysSurvey.SystemID, FCT_RaceSysSurvey.Name as SystemName, FCT_Fleet.Xcor, FCT_Fleet.Ycor'
const inGame = 'FCT_Ship.GameID = :GameID and FCT_Ship.RaceID = :RaceID and FCT_Ship.Destroyed = 0'

// The ships that carry the race's ship-based yards, with their fleet and place, by ShipyardID. A yard whose ship is gone keeps a row of nulls.
export const loadYardParents = async (database, ids) => byId(await rows(database, ids, `select FCT_Shipyard.ShipyardID, FCT_Ship.ShipName, FCT_Ship.MothershipID, FCT_Ship.TractorParentShipID, FCT_Fleet.AssignedPopulationID, ${place} from FCT_Shipyard left join FCT_Ship on FCT_Ship.ShipID = FCT_Shipyard.ParentShipID and FCT_Ship.GameID = FCT_Shipyard.GameID and FCT_Ship.RaceID = FCT_Shipyard.RaceID and FCT_Ship.Destroyed = 0 ${ownFleet} ${survey} where FCT_Shipyard.GameID = :GameID and FCT_Shipyard.RaceID = :RaceID and FCT_Shipyard.ParentShipID > 0`), 'ShipyardID')

export const loadRepairSites = async (database, ids) => {
  const [yards, parents, ships] = await Promise.all([
    loadYards(database, ids),
    loadYardParents(database, ids),
    rows(database, ids, `select FCT_Ship.ShipID, FCT_Ship.ShipName, FCT_ShipClass.ClassName, FCT_ShipClass.Size, FCT_ShipClass.Commercial, FCT_Ship.ShipClassID, ${place}, FCT_Fleet.ShippingLine, FCT_Fleet.AvoidDanger, FCT_Fleet.AvoidAlienSystems, FCT_Race.NPR, exists(select 1 from FCT_ShipyardTask where FCT_ShipyardTask.GameID = :GameID and FCT_ShipyardTask.RaceID = :RaceID and FCT_ShipyardTask.ShipID = FCT_Ship.ShipID) as HasTask from (select FCT_DamagedComponent.ShipID from FCT_DamagedComponent where FCT_DamagedComponent.GameID = :GameID union select FCT_ArmourDamage.ShipID from FCT_ArmourDamage where FCT_ArmourDamage.GameID = :GameID) damaged join FCT_Ship on FCT_Ship.ShipID = damaged.ShipID left join FCT_ShipClass on FCT_ShipClass.GameID = :GameID and FCT_ShipClass.RaceID = :RaceID and FCT_ShipClass.ShipClassID = FCT_Ship.ShipClassID left join FCT_Race on FCT_Race.GameID = :GameID and FCT_Race.RaceID = :RaceID ${ownFleet} ${survey} where ${inGame} order by FCT_Ship.ShipName`),
  ])
  const occupiedFleets = new Set(yards.filter((yard) => yard.shipBased && yard.tasks > 0).map((yard) => parents.get(yard.id)?.FleetID).filter(known))
  return Object.freeze({ yards, parents, ships, occupiedFleets })
}

export const loadRepairStocks = async (database, ids) => {
  const active = 'case when FCT_ShipyardTask.Paused = 1 or FCT_ShipyardTask.TaskTypeID = 3 then 0 when FCT_ShipyardTask.Paused = 0 and FCT_ShipyardTask.TaskTypeID in (0, 1, 2, 4) then 1 end'
  const stocks = await rows(database, ids, `select FCT_Population.PopulationID, ${mineralColumns('FCT_Population')}, (select case when count(*) = count(${active}) then coalesce(sum(${active}), 0) end from FCT_ShipyardTask where FCT_ShipyardTask.GameID = :GameID and FCT_ShipyardTask.RaceID = :RaceID and FCT_ShipyardTask.PopulationID = FCT_Population.PopulationID) as Active from FCT_Population where FCT_Population.GameID = :GameID and FCT_Population.RaceID = :RaceID`)
  return byId(stocks, 'PopulationID')
}

export const loadRepairWork = async (database, ids) => {
  const part = `FCT_ShipDesignComponents.Cost, FCT_ShipDesignComponents.ComponentValue, ${mineralColumns('FCT_ShipDesignComponents')}`
  const [components, armour, [cells]] = await Promise.all([
    rows(database, ids, `select FCT_DamagedComponent.Number, ${part} from FCT_DamagedComponent left join FCT_ShipDesignComponents on FCT_ShipDesignComponents.SDComponentID = FCT_DamagedComponent.ComponentID and FCT_ShipDesignComponents.GameID in (0, :GameID) where FCT_DamagedComponent.GameID = :GameID and FCT_DamagedComponent.ShipID = :ShipID`),
    rows(database, ids, `select ${part} from FCT_ClassComponent join FCT_ShipDesignComponents on FCT_ShipDesignComponents.SDComponentID = FCT_ClassComponent.ComponentID and FCT_ShipDesignComponents.GameID in (0, :GameID) where FCT_ClassComponent.GameID = :GameID and FCT_ClassComponent.ClassID = :ClassID and FCT_ShipDesignComponents.ComponentTypeID = 11`),
    rows(database, ids, 'select case when count(*) = count(FCT_ArmourDamage.Damage) then coalesce(sum(FCT_ArmourDamage.Damage), 0) end as Cells from FCT_ArmourDamage where FCT_ArmourDamage.GameID = :GameID and FCT_ArmourDamage.ShipID = :ShipID'),
  ])
  return repairWork(components, armour.length === 1 ? armour[0] : null, cells.Cells)
}

export const repairWork = (parts, armour, cells) => {
  const units = cells === 0 ? 0 : known(cells) && armour?.ComponentValue > 0 ? cells / armour.ComponentValue : null
  const total = (column, bp) => {
    let amount = 0
    for (const part of parts) {
      if (!known(part[column]) || (bp && !known(part.Number))) return null
      amount += part[column] * (bp ? part.Number : 0.5)
    }
    if (units === 0) return amount
    return units === null || !known(armour?.[column]) ? null : amount + units * armour[column] * (bp ? 1 : 0.5)
  }
  return { bp: total('Cost', true), minerals: Object.fromEntries(MINERALS.map(({ name }) => [name, total(name, false)])) }
}

export const loadRepairRoutes = async (database, ids, ship) => {
  const [points, systems, members] = await Promise.all([
    loadJumpPoints(database, ids),
    loadAvoidSystems(database, ids),
    rows(database, { ...ids, FleetID: ship.FleetID }, `select FCT_Ship.MothershipID, FCT_ShipClass.Size, FCT_ShipClass.MilitaryEngines, ${JUMP_DRIVE_COLUMNS} from FCT_Ship left join FCT_ShipClass on FCT_ShipClass.ShipClassID = FCT_Ship.ShipClassID and FCT_ShipClass.GameID = :GameID and FCT_ShipClass.RaceID = :RaceID where ${inGame} and FCT_Ship.FleetID = :FleetID`),
  ])
  const profileKnown = members.length && members.every((member) => known(member.MothershipID) && (member.MothershipID > 0 || (known(member.Size) && known(member.MilitaryEngines)))) && [ship.ShippingLine, ship.AvoidDanger, ship.AvoidAlienSystems].every(known)
  if (!profileKnown || !positioned(ship)) return null
  const selfTransit = fleetCanTransit(members)
  const avoid = avoidRules(systems, { avoidDanger: ship.AvoidDanger, avoidAlien: ship.AvoidAlienSystems })
  const permitted = new Set(systems.filter((system) => !ship.ShippingLine || system.MilitaryRestrictedSystem === 0).map((system) => system.SystemID))
  return searchRoutes(points, [ship], { canTransit: (point) => (selfTransit || point.JumpGateStrength > 0) && (!ship.ShippingLine || point.MilitaryRestricted === 0), canEnter: (id) => permitted.has(id) && avoid.canEnter(id) })
}

const positioned = (place) => place && [place.SystemID, place.Xcor, place.Ycor].every(known)
const local = (a, b) => positioned(a) && positioned(b) && a.SystemID === b.SystemID && Math.abs(a.Xcor - b.Xcor) < 1 && Math.abs(a.Ycor - b.Ycor) < 1

// Whether the fleet of the ship that carries a ship-based yard is assigned to the yard's colony, without which the yard does no work: 'assigned', 'elsewhere' (another colony, or none) or 'unknown'. `parent`: the yard's row of loadYardParents.
export const platformAssignment = (yard, parent) => (!parent || !known(parent.AssignedPopulationID) || !known(yard.populationId) ? 'unknown' : yard.populationId && parent.AssignedPopulationID === yard.populationId ? 'assigned' : 'elsewhere')

export const repairSite = ({ yard, parent, occupiedFleets, ship, colony, facts, routes }) => {
  const target = { name: ship.ClassName, sizeHS: ship.Size, commercial: flagOf(ship.Commercial) }
  const fit = yardEligibility(yard, target, 'repair')
  const gap = known(ship.Size) && known(yard.capacity) ? Math.max(0, ship.Size - yard.capacity / 50) * 50 : null
  const site = yard.shipBased === true ? parent : yard.shipBased === false ? colony : null
  const position = positioned(site) ? site : null
  const assignment = yard.shipBased === true ? platformAssignment(yard, parent) : null
  const unassigned = assignment !== null && (assignment === 'elsewhere' || yard.populationId === 0)
  const routeKnown = Boolean(!unassigned && routes && position && positioned(ship))
  const route = routeKnown ? routes.toPlace(position) : null
  const populated = colony?.MspPopulated ? valueOrNull(colony.MspPopulated) : null
  const reasons = []
  let status = 'confirmed'
  const rank = { confirmed: 0, conditional: 1, unknown: 2, blocked: 3 }
  const note = (kind, why) => {
    reasons.push(why)
    if (rank[kind] > rank[status]) status = kind
  }
  if (fit.state === 'busy') note('blocked', 'No free slipway')
  else if (fit.state !== 'capable') note(fit.state === 'ineligible' ? 'blocked' : 'unknown', fit.reasons.join('; '))
  if (ship.HasTask) note('blocked', 'Ship already in a yard task')
  if (ship.NPR !== 0) note('unknown', 'Player repair rules not established for this selection')
  if (!position) note('unknown', 'Site position not known')
  if (yard.shipBased === true) {
    if (assignment === 'unknown') note('unknown', 'Platform assignment not known')
    else if (assignment === 'elsewhere') note('blocked', 'No matching colony assignment')
    else if (position && positioned(colony) && !local(position, colony)) note('conditional', 'Platform away from assigned colony')
    if (parent) {
      if (![parent.MothershipID, parent.TractorParentShipID].every(known)) note('unknown', 'Carrier or tow not known')
      else if (parent.MothershipID || parent.TractorParentShipID) note('unknown', 'Carried or towed platform')
      if (occupiedFleets.has(parent.FleetID)) note('conditional', 'Platform fleet has a yard task')
      const record = positionRecord({ family: 'fleet', id: parent.FleetID, ...parent }, { facts })
      if (!record.supported || !record.position || record.conditions.some((key) => key !== 'fleet-orders' && key !== 'fleet-anchored')) note('unknown', 'Platform position unsupported')
      if (record.conditions.includes('fleet-orders')) note('conditional', 'Platform fleet has orders')
      if (record.conditions.includes('fleet-anchored')) note('conditional', 'Platform fleet is anchored')
    }
  }
  if (!positioned(colony)) note('unknown', 'Colony position not known')
  if (populated === false) note('blocked', 'No effective population')
  else if (populated !== true) note('unknown', 'Effective population not known')
  if (!positioned(ship)) note('unknown', 'Ship position not known')
  else if (positioned(colony) && !local(ship, colony)) note('conditional', 'Ship must reach the colony')
  if (routeKnown && !route) note('blocked', 'No permitted route on charted links')
  else if (!unassigned && !routeKnown && !local(ship, position)) note('unknown', 'Route unknown')
  return { yard, fit, gap, site: position, route, routeKnown, unassigned, atSite: !unassigned && Boolean(local(ship, position)), populated, status, reasons }
}
