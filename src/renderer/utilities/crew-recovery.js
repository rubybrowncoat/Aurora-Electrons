import { compare, fromString } from './decimal'
import { burnPerHour } from './design-rules'
import { EVENT_FIELDS, eventFields } from './event-archive'
import { loadFleetShips, shipSpeed } from './fleet-profile'
import { loadJumpPoints, searchRoutes } from './jump-graph'
import { loadOrbitalCensus } from './orbital-census'
import { avoidRules, loadAvoidSystems } from './safe-routes'
import { fleetCanTransit } from './transport'
import { TRAINING_COMMAND, TRAINING_JOINS } from './warnings/common'
import { replacementPopulation } from './warnings/ships'

const known = Number.isFinite
const month = 2592000
const leaveMinimum = fromString('0.05')
const noCapture = () => ({ status: 'unknown', source: null, time: null })
const unpriced = (status) => ({ status, jumps: null, km: null, seconds: null, fuel: null })
const positioned = (place) => [place.SystemID, place.Xcor, place.Ycor].every(known)
const rows = async (database, sql) => (await database.query(sql))[0]

// The receiving race logs the observed hull abbreviation followed by the name it assigns on transfer, not the ship's new hull number. The spelling in the message is the game's.
const eventCapture = (ship, events, hulls, archiveRecord) => {
  if (!ship.ShipName || ship.NameCount !== 1 || !known(ship.GameTime)) return null
  const suffix = ` ${ship.ShipName} has surrended to our forces`
  const prefix = 'The alien ship '
  const matches = (time, text) => known(time) && time >= (known(ship.Constructed) ? ship.Constructed : 0) && time <= ship.GameTime && typeof text === 'string' && text.startsWith(prefix) && text.endsWith(suffix) && hulls.some(({ HullAbbr }) => !/\s/.test(HullAbbr) && text === prefix + HullAbbr + suffix)
  let match = null
  let matchedIncrement = null
  let identity = null
  const take = (increment, fields, source) => {
    if (match) return source === 'archive' && match.source === 'log' && increment === matchedIncrement && identity.every((cell, index) => cell === fields[index])
    match = { status: 'evidenced', source, time: fields[0] }
    matchedIncrement = increment
    identity = fields
    return true
  }
  for (const event of events) {
    if (matches(event.Time, event.MessageText) && !take(event.IncrementID, eventFields(event), 'log')) return null
  }
  if (archiveRecord) {
    const type = EVENT_FIELDS.indexOf('EventType')
    const time = EVENT_FIELDS.indexOf('Time')
    const message = EVENT_FIELDS.indexOf('MessageText')
    const master = EVENT_FIELDS.indexOf('SMOnly')
    for (const [increment, , , groups] of archiveRecord.increments) {
      for (const group of groups) {
        if (group[master] !== 0 || group[type] !== 178 || !matches(group[time], group[message])) continue
        if (archiveRecord.conflicts?.some((conflict) => conflict.increment[0] === increment && (!conflict.group || conflict.group.every((cell, index) => cell === group[index])))) continue
        if (group[EVENT_FIELDS.length] !== 1 || !take(increment, group, 'archive')) return null
      }
    }
  }
  return match
}

// Whether a colony has the people for shore leave, by its row of the orbital census: null while the save cannot tell.
export const populationGivesLeave = (population) => {
  const total = population?.totalPopulation

  return !total ? null : compare(total.hi, leaveMinimum) < 0 ? false : compare(total.lo, leaveMinimum) < 0 ? null : true
}

export const colonyShoreLeave = (ship, population) => {
  const enough = populationGivesLeave(population)
  if (ship.RaceNPR === 1 || ship.SpecialNPRID > 0 || ship.MoraleCheckRequired === 0 || ship.Training === 1 || (known(ship.PlannedDeployment) && ship.PlannedDeployment <= 0) || enough === false) return false
  if (ship.RaceNPR !== 0 || ship.SpecialNPRID !== 0 || ship.MoraleCheckRequired !== 1 || ship.Training !== 0 || !(ship.PlannedDeployment > 0)) return null
  return enough
}

const routesFrom = (ship, points, systems) => {
  if (!positioned(ship)) return null
  const selfTransit = ship.DriveDamaged === 0 && known(ship.MilitaryEngines) && fleetCanTransit([ship])
  const avoid = avoidRules(systems, { avoidDanger: ship.AvoidDanger, avoidAlien: ship.AvoidAlienSystems })
  const permitted = new Set(systems.filter((system) => ship.ShippingLine === 0 || system.MilitaryRestrictedSystem === 0).map((system) => system.SystemID))
  const flagsKnown = [ship.AvoidDanger, ship.AvoidAlienSystems, ship.ShippingLine].every(known)
  return searchRoutes(points, [ship], { order: 'km', canEnter: (id) => flagsKnown && permitted.has(id) && avoid.canEnter(id), canTransit: (point) => (selfTransit || point.JumpGateStrength > 0) && (ship.ShippingLine === 0 || point.MilitaryRestricted === 0) })
}

const price = (ship, site, routes, independent, engine) => {
  if (!routes || !positioned(site)) return unpriced('unknown')
  const path = routes.toPlace(site)
  if (path && path.km === 0 && path.jumps === 0) return { status: 'reachable', jumps: 0, km: 0, seconds: 0, fuel: 0 }
  if (!independent || ship.MaintenanceState !== 0) return unpriced('unknown')
  if (engine.propulsion === false) return unpriced('blocked')
  if (!path || !engine.propulsion || !known(ship.FuelEfficiency) || !known(ship.RaceNPR) || (ship.RaceNPR === 0 && !known(ship.Fuel))) return unpriced('unknown')
  const seconds = path.km / engine.speed
  const fuel = seconds / 3600 * burnPerHour({ enginePower: ship.UndamagedEnginePower, fuelPerEph: ship.FuelEfficiency })
  return { status: ship.RaceNPR === 0 && (fuel > ship.Fuel || ship.Fuel <= 0) ? 'out-of-fuel' : 'reachable', jumps: path.jumps, km: path.km, seconds, fuel }
}

export const loadCrewRecovery = async (database, { GameID, RaceID, ShipID }, archiveRecord = null) => {
  const ids = { GameID, RaceID }
  const where = `FCT_Ship.GameID = ${Number(GameID)} and FCT_Ship.RaceID = ${Number(RaceID)} and FCT_Ship.ShipID = ${Number(ShipID)} and FCT_Ship.Destroyed = 0`
  const [[state], [location]] = await Promise.all([
    loadFleetShips(database, { ...ids, fleetWhere: where }),
    rows(database, `select FCT_Game.GameTime, FCT_Ship.Constructed, FCT_Race.SpecialNPRID, FCT_RaceSysSurvey.SystemID, FCT_Fleet.Xcor, FCT_Fleet.Ycor, FCT_Fleet.ShippingLine, FCT_Fleet.AvoidDanger, FCT_Fleet.AvoidAlienSystems, ${TRAINING_COMMAND} as Training, (select count(*) from FCT_Ship as other where other.GameID = FCT_Ship.GameID and other.RaceID = FCT_Ship.RaceID and other.ShipName = FCT_Ship.ShipName) as NameCount, exists(select 1 from FCT_DamagedComponent join FCT_ShipDesignComponents on FCT_ShipDesignComponents.SDComponentID = FCT_DamagedComponent.ComponentID where FCT_DamagedComponent.ShipID = FCT_Ship.ShipID and FCT_DamagedComponent.GameID = FCT_Ship.GameID and FCT_ShipDesignComponents.ComponentTypeID = 16 and FCT_DamagedComponent.Number is not 0) as DriveDamaged from FCT_Ship join FCT_Game on FCT_Game.GameID = FCT_Ship.GameID join FCT_Race on FCT_Race.RaceID = FCT_Ship.RaceID and FCT_Race.GameID = FCT_Ship.GameID left join FCT_Fleet on FCT_Fleet.FleetID = FCT_Ship.FleetID and FCT_Fleet.RaceID = FCT_Ship.RaceID and FCT_Fleet.GameID = FCT_Ship.GameID ${TRAINING_JOINS} left join FCT_RaceSysSurvey on FCT_RaceSysSurvey.SystemID = FCT_Fleet.SystemID and FCT_RaceSysSurvey.RaceID = FCT_Ship.RaceID and FCT_RaceSysSurvey.GameID = FCT_Ship.GameID where ${where}`),
  ])
  if (!state || !location) return { capture: noCapture(), crewMissing: null, overhaulFactor: null, deployedSeconds: null, captureResetSeconds: null, cruise: null, candidates: [], notes: ['The ship or its class and fleet could not be read.'] }
  const ship = { ...state, ...location }
  const [events, hulls, colonies, census, points, systems] = await Promise.all([
    rows(database, `select FCT_GameLog.IncrementID, FCT_GameLog.Time, FCT_GameLog.EventType, FCT_GameLog.MessageText, FCT_GameLog.SystemID, FCT_GameLog.PopulationID, FCT_GameLog.Xcor, FCT_GameLog.Ycor, FCT_GameLog.IDType, FCT_GameLog.SMOnly from FCT_GameLog where FCT_GameLog.GameID = ${Number(GameID)} and FCT_GameLog.RaceID = ${Number(RaceID)} and FCT_GameLog.EventType = 178 and FCT_GameLog.SMOnly = 0`),
    rows(database, 'select distinct FCT_HullDescription.HullAbbr from FCT_HullDescription where FCT_HullDescription.HullAbbr is not null'),
    rows(database, `select FCT_Population.PopulationID, FCT_Population.PopName, FCT_Population.SystemID, FCT_RaceSysSurvey.Name as SystemName, FCT_SystemBody.Xcor, FCT_SystemBody.Ycor from FCT_Population join FCT_RaceSysSurvey on FCT_RaceSysSurvey.SystemID = FCT_Population.SystemID and FCT_RaceSysSurvey.RaceID = FCT_Population.RaceID and FCT_RaceSysSurvey.GameID = FCT_Population.GameID left join FCT_SystemBody on FCT_SystemBody.SystemBodyID = FCT_Population.SystemBodyID and FCT_SystemBody.GameID = FCT_Population.GameID and FCT_SystemBody.SystemID = FCT_Population.SystemID where FCT_Population.GameID = ${Number(GameID)} and FCT_Population.RaceID = ${Number(RaceID)}`),
    loadOrbitalCensus(database, ids),
    loadJumpPoints(database, ids),
    loadAvoidSystems(database, ids),
  ])
  const deployedSeconds = known(ship.GameTime) && known(ship.LastShoreLeave) && ship.GameTime >= ship.LastShoreLeave ? ship.GameTime - ship.LastShoreLeave : null
  const doubled = ship.PlannedDeployment > 0 ? 2 * month * ship.PlannedDeployment : null
  const reset = ship.RaceNPR === 0 && ship.OverhaulFactor === 0.01 && ship.CurrentCrew === 1 && doubled !== null && deployedSeconds === doubled
  const capture = eventCapture(ship, events, hulls, archiveRecord) || (reset ? { status: 'inferred', source: 'reset', time: null } : noCapture())
  const engine = shipSpeed(ship)
  const independent = [ship.MothershipID, ship.TractorParentShipID, ship.TractorTargetShipID, ship.TractorTargetShipyardID].every((link) => link === 0)
  const routes = routesFrom(ship, points, systems)
  const candidates = []
  for (const colony of colonies) {
    const population = census.get(colony.PopulationID)
    const eligible = replacementPopulation(population).Eligible
    if (eligible === false) continue
    candidates.push({ id: colony.PopulationID, name: colony.PopName || `Colony #${colony.PopulationID}`, system: colony.SystemName || `System #${colony.SystemID}`, eligible, shoreLeave: colonyShoreLeave(ship, population), route: price(ship, colony, routes, independent, engine) })
  }
  candidates.sort((a, b) => Number(b.eligible === true) - Number(a.eligible === true) || Number(b.route.status === 'reachable') - Number(a.route.status === 'reachable') || (a.route.seconds ?? Infinity) - (b.route.seconds ?? Infinity) || a.name.localeCompare(b.name) || a.id - b.id)
  const notes = []
  if (capture.status === 'evidenced') notes.push('The surrender event has no ship ID. A renamed ship may not match.')
  else if (ship.NameCount > 1) notes.push('More than one ship has this name. A surrender event cannot identify this hull.')
  notes.push('Academy crew availability affects the grade of replacements, not their number.')
  if (ship.Training === 1) notes.push('The fleet cannot take shore leave while assigned to a Training command.')
  else if (ship.MoraleCheckRequired === 0 || ship.RaceNPR === 1 || ship.SpecialNPRID > 0 || ship.PlannedDeployment === 0) notes.push('Deployment morale recovery does not apply to this ship.')
  else notes.push('After replacement, a full crew recovers at the full shore leave rate. A colony with at least 50,000 residents or a fleet with a working recreational module can provide leave.')
  if (!positioned(ship)) notes.push('The ship has no known starting position.')
  if (!independent) notes.push('Carrier and tow movements are not estimated.')
  else if (ship.MaintenanceState !== 0) notes.push('Departure depends on the ship being out of maintenance.')
  if (candidates.some((site) => site.route.status === 'unknown')) notes.push('No flight estimate is available where the positions, permitted jump route, propulsion or fuel are not established.')
  if (candidates.some((site) => site.route.status === 'blocked')) notes.push('The ship has no working propulsion for this flight.')
  if (candidates.length) notes.push('Flight estimates use this ship alone at its working maximum speed, current fuel and saved positions. They exclude refuelling, Lagrange shortcuts, jump delays and nebula speed limits.')
  return { capture, crewMissing: known(ship.ClassCrew) && known(ship.CurrentCrew) ? Math.max(0, ship.ClassCrew - ship.CurrentCrew) : null, overhaulFactor: ship.OverhaulFactor, deployedSeconds, captureResetSeconds: capture.status === 'unknown' ? null : doubled, cruise: independent && engine.propulsion ? engine.speed : null, candidates, notes }
}
