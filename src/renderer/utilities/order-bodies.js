// The body of the colony a move order names. An order that goes to a colony stores the colony (`FCT_MoveOrders.PopulationID`) and, for a body destination, the body (`DestinationID`); its description holds the colony's name but not the body. The body is shown only for such an order: an order with no stored colony (a jump point, a Lagrange point, a waypoint, a fleet, a bare body) shows nothing, a colony the read does not hold shows nothing, and an order whose stored body is another than its colony's is not given the colony's body. A body is named as the game names it for the race: the name the race gave it, else the system, the star letter and the planet or moon number.

import { systemBodyName } from './aurora'

// DIM_DestinationType: a system body.
export const SYSTEM_BODY_DESTINATION = 2

// The bodies of the colonies the race's orders name, by colony: `{ PopulationID: { SystemBodyID, name } }`.
export const loadOrderBodies = async (database, { GameID, RaceID }) => {
  const [rows] = await database.query('select FCT_Population.PopulationID, FCT_Population.SystemBodyID, FCT_SystemBodyName.Name as SystemBodyName, FCT_RaceSysSurvey.Name as SystemName, FCT_Star.ComponentNumber, FCT_SystemBody.PlanetNumber, FCT_SystemBody.OrbitNumber, FCT_SystemBody.BodyClass from FCT_Population inner join FCT_SystemBody on FCT_SystemBody.SystemBodyID = FCT_Population.SystemBodyID left join FCT_Star on FCT_Star.StarID = FCT_SystemBody.StarID left join FCT_SystemBodyName on FCT_SystemBodyName.SystemBodyID = FCT_SystemBody.SystemBodyID and FCT_SystemBodyName.RaceID = :RaceID left join FCT_RaceSysSurvey on FCT_RaceSysSurvey.SystemID = FCT_Population.SystemID and FCT_RaceSysSurvey.RaceID = :RaceID where FCT_Population.PopulationID in (select FCT_MoveOrders.PopulationID from FCT_MoveOrders inner join FCT_Fleet on FCT_Fleet.FleetID = FCT_MoveOrders.FleetID where FCT_Fleet.GameID = :GameID and FCT_Fleet.RaceID = :RaceID and FCT_MoveOrders.PopulationID > 0)', { replacements: { GameID, RaceID } })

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
