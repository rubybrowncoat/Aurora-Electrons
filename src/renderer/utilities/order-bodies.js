// The body of the colony a move order names. An order that goes to a colony stores the colony (`FCT_MoveOrders.PopulationID`) and, for a body destination, the body (`DestinationID`); its description holds the colony's name but not the body. The body is shown only for such an order: an order with no stored colony (a jump point, a Lagrange point, a waypoint, a fleet, a bare body) shows nothing, a colony the read does not hold shows nothing, and an order whose stored body is another than its colony's is not given the colony's body. A body is named as the game names it for the race: the name the race gave it, else the system, the star letter and the planet or moon number.

import { systemBodyName } from './aurora'
import { columnsOf, hasAll } from './mine-bootstrap-data'

// DIM_DestinationType: a system body.
export const SYSTEM_BODY_DESTINATION = 2

const REQUIRED = { FCT_Population: ['PopulationID', 'SystemBodyID', 'SystemID'], FCT_SystemBody: ['SystemBodyID', 'StarID', 'PlanetNumber', 'OrbitNumber', 'BodyClass'], FCT_Star: ['StarID', 'ComponentNumber'], FCT_MoveOrders: ['FleetID', 'PopulationID'], FCT_Fleet: ['FleetID', 'GameID', 'RaceID'] }

// The bodies of the colonies the race's orders name, by colony: `{ PopulationID: { SystemBodyID, name } }`. A save without the columns gives {}: no order is then given a body.
export const loadOrderBodies = async (database, { GameID, RaceID }) => {
  const tables = Object.keys(REQUIRED)
  const columns = await Promise.all([...tables, 'FCT_SystemBodyName', 'FCT_RaceSysSurvey'].map((table) => columnsOf(database, table)))

  if (!tables.every((table, index) => hasAll(columns[index], REQUIRED[table]))) {
    return {}
  }

  const named = hasAll(columns[tables.length], ['SystemBodyID', 'RaceID', 'Name'])
  const surveyed = hasAll(columns[tables.length + 1], ['SystemID', 'RaceID', 'Name'])
  const bodyName = named ? 'FCT_SystemBodyName.Name' : 'null'
  const bodyJoin = named ? 'left join FCT_SystemBodyName on FCT_SystemBodyName.SystemBodyID = FCT_SystemBody.SystemBodyID and FCT_SystemBodyName.RaceID = :RaceID' : ''
  const systemName = surveyed ? 'FCT_RaceSysSurvey.Name' : 'null'
  const systemJoin = surveyed ? 'left join FCT_RaceSysSurvey on FCT_RaceSysSurvey.SystemID = FCT_Population.SystemID and FCT_RaceSysSurvey.RaceID = :RaceID' : ''
  const [rows] = await database.query(`select FCT_Population.PopulationID, FCT_Population.SystemBodyID, ${bodyName} as SystemBodyName, ${systemName} as SystemName, FCT_Star.ComponentNumber, FCT_SystemBody.PlanetNumber, FCT_SystemBody.OrbitNumber, FCT_SystemBody.BodyClass from FCT_Population inner join FCT_SystemBody on FCT_SystemBody.SystemBodyID = FCT_Population.SystemBodyID left join FCT_Star on FCT_Star.StarID = FCT_SystemBody.StarID ${bodyJoin} ${systemJoin} where FCT_Population.PopulationID in (select FCT_MoveOrders.PopulationID from FCT_MoveOrders inner join FCT_Fleet on FCT_Fleet.FleetID = FCT_MoveOrders.FleetID where FCT_Fleet.GameID = :GameID and FCT_Fleet.RaceID = :RaceID and FCT_MoveOrders.PopulationID > 0)`, { replacements: { GameID, RaceID } })

  return Object.fromEntries(rows.map((row) => [row.PopulationID, { SystemBodyID: row.SystemBodyID, name: systemBodyName(row, row.SystemName ? { Name: row.SystemName } : null) }]))
}

// The body name an order shows, or null when it shows none: `order` has PopulationID, DestinationType and DestinationID, `bodies` is what `loadOrderBodies` gives.
export const orderBodyName = (order, bodies) => {
  if (!(order.PopulationID > 0)) {
    return null
  }

  const body = bodies[order.PopulationID]

  if (!body || (order.DestinationType === SYSTEM_BODY_DESTINATION && order.DestinationID !== body.SystemBodyID)) {
    return null
  }

  return body.name
}
