import { surveyShipSql } from './survey'

// A location number belongs to one system. An exit belongs to the system on the other side, which must also be known to the race. Keep an unread destination in sequence with null coordinates.
export const loadSurveyOrders = async (database, { GameID, RaceID }) => {
  const [[schema]] = await database.query("select exists(select 1 from pragma_table_xinfo('FCT_AetherGates') where name = 'AetherGateID') as Gates, exists(select 1 from pragma_table_xinfo('FCT_MoveOrders') where name = 'OrderDelayRemaining') as Delays")
  const gate = schema.Gates ? 'left join FCT_AetherGates gate on o.DestinationType = 14 and gate.GameID = o.GameID and gate.SystemID = known.SystemID and gate.AetherGateID = o.DestinationID' : ''
  const point = (column) => `coalesce(jp.${column}, lp.${column}, b.${column}, loc.${column}, w.${column}, other.${column}, c.${column}, pod.${column}, wreck.${column}${gate ? `, gate.${column}` : ''})`
  const [orders] = await database.query(`select o.MoveOrderID, o.FleetID, o.MoveOrder, o.MoveActionID, o.Description, o.Arrived, o.SurveyPointsRequired, ${schema.Delays ? 'o.OrderDelayRemaining' : 'null as OrderDelayRemaining'}, o.MinDistance, o.DestinationType, o.DestinationID, o.StartSystemID, o.PopulationID,
    f.SystemID as FleetSystemID, f.Xcor as FleetX, f.Ycor as FleetY, f.OrbitBodyID as FleetOrbitBody, known.Name as SystemName, loc.SurveyLocationID, c.LastUpdate,
    ${point('SystemID')} as SystemID, ${point('Xcor')} as X, ${point('Ycor')} as Y,
    case when o.MoveActionID in (1, 124) then 1 else 0 end as Jumps,
    coalesce(far.WarpPointID, lpOut.LagrangePointID) as ExitDestinationID, coalesce(far.SystemID, lpOut.SystemID) as ExitSystemID, coalesce(far.Xcor, lpOut.Xcor) as ExitX, coalesce(far.Ycor, lpOut.Ycor) as ExitY, farSystem.Name as ExitName,
    case when o.MoveActionID = 12 then exists (select 1 from FCT_RaceSurveyLocation r where r.GameID = o.GameID and r.RaceID = o.RaceID and r.SystemID = loc.SystemID and r.LocationNumber = loc.LocationNumber)
      when o.MoveActionID = 9 then exists (select 1 from FCT_SystemBodySurveys s where s.GameID = o.GameID and s.RaceID = o.RaceID and s.SystemBodyID = b.SystemBodyID) end as Surveyed
    from FCT_MoveOrders o
    inner join FCT_Fleet f on f.GameID = o.GameID and f.RaceID = o.RaceID and f.FleetID = o.FleetID
    left join FCT_RaceSysSurvey known on known.GameID = o.GameID and known.RaceID = o.RaceID and known.SystemID = o.StartSystemID
    left join FCT_SystemBody b on o.DestinationType in (2, 15) and b.GameID = o.GameID and b.SystemID = known.SystemID and b.SystemBodyID = o.DestinationID
    left join FCT_SurveyLocation loc on o.DestinationType = 4 and loc.GameID = o.GameID and loc.SystemID = known.SystemID and loc.LocationNumber = o.DestinationID
    left join FCT_Waypoint w on o.DestinationType = 5 and w.GameID = o.GameID and w.RaceID = o.RaceID and w.SystemID = known.SystemID and w.WaypointID = o.DestinationID
    left join FCT_Contacts c on o.DestinationType = 6 and c.GameID = o.GameID and c.DetectRaceID = o.RaceID and c.SystemID = known.SystemID and c.UniqueID = o.DestinationID
    left join FCT_Lifepods pod on o.DestinationType = 7 and pod.GameID = o.GameID and pod.SystemID = known.SystemID and pod.LifepodID = o.DestinationID
    left join FCT_Wrecks wreck on o.DestinationType = 8 and wreck.GameID = o.GameID and wreck.SystemID = known.SystemID and wreck.WreckID = o.DestinationID
    left join FCT_Fleet other on o.DestinationType = 10 and other.GameID = o.GameID and other.RaceID = o.RaceID and other.SystemID = known.SystemID and other.FleetID = o.DestinationID
    left join FCT_LagrangePoint lp on o.DestinationType = 12 and lp.GameID = o.GameID and lp.SystemID = known.SystemID and lp.LagrangePointID = o.DestinationID
    left join FCT_LagrangePoint lpOut on lp.LagrangePointID is not null and o.MoveActionID = 124 and lpOut.GameID = o.GameID and lpOut.SystemID = known.SystemID and lpOut.LagrangePointID = o.DestinationItemID
    left join FCT_RaceJumpPointSurvey nearSurvey on o.DestinationType = 1 and nearSurvey.GameID = o.GameID and nearSurvey.RaceID = o.RaceID and nearSurvey.WarpPointID = o.DestinationID and nearSurvey.Charted = 1
    left join FCT_JumpPoint jp on jp.GameID = o.GameID and jp.SystemID = known.SystemID and jp.WarpPointID = nearSurvey.WarpPointID
    left join FCT_RaceJumpPointSurvey farSurvey on jp.WarpPointID is not null and o.MoveActionID = 1 and farSurvey.GameID = o.GameID and farSurvey.RaceID = o.RaceID and farSurvey.Charted = 1 and farSurvey.WarpPointID = case when o.NewWarpPointID > 0 then o.NewWarpPointID else jp.WPLink end
    left join FCT_JumpPoint far on far.GameID = o.GameID and far.WarpPointID = farSurvey.WarpPointID and (nearSurvey.Explored = 1 or farSurvey.Explored = 1) and exists (select 1 from FCT_RaceSysSurvey r where r.GameID = o.GameID and r.RaceID = o.RaceID and r.SystemID = far.SystemID)
    left join FCT_RaceSysSurvey farSystem on farSystem.GameID = o.GameID and farSystem.RaceID = o.RaceID and farSystem.SystemID = far.SystemID
    ${gate}
    where o.GameID = ${GameID} and o.RaceID = ${RaceID} and o.FleetID in (select FCT_Ship.FleetID from FCT_Ship where FCT_Ship.GameID = ${GameID} and FCT_Ship.RaceID = ${RaceID} and FCT_Ship.ShippingLineID = 0 and ${surveyShipSql()})
    order by o.FleetID, o.MoveOrder, o.MoveOrderID`)

  return Object.freeze(orders)
}
