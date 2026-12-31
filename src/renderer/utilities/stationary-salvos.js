// The inventory lists known systems only. History must also notice a missing survey or an incomplete target so that neither can appear as an empty inventory.
export const readStationarySalvos = (database, replacements, { history = false, ...options } = {}) => {
  const stationary = history ? 'coalesce(s.MissileSpeed, 0) = 0 and coalesce(s.TargetID, 0) = 0 and coalesce(s.TargetType, 0) = 0' : 's.MissileSpeed = 0 and s.TargetID = 0 and s.TargetType = 0'

  return database.query(`select s.MissileSalvoID, s.SystemID, s.Xcor, s.Ycor, ${history ? 's.MissileID, s.LaunchTime, s.MissileSpeed, s.TargetID, s.TargetType,' : ''} t.Name as DesignName, t.SecondStageID, t.Speed as TypeSpeed, t.SensorStrength, t.ThermalStrength, t.EMStrength, t.Geostrength, known.Name as SystemName,
      (select count(*) from FCT_Missile m where m.GameID = s.GameID and m.SalvoID = s.MissileSalvoID) as Count
      from FCT_MissileSalvo s
      ${history ? 'left' : ''} join FCT_RaceSysSurvey known on known.GameID = s.GameID and known.RaceID = s.RaceID and known.SystemID = s.SystemID
      left join FCT_MissileType t on t.GameID = s.GameID and t.MissileID = s.MissileID
      where s.GameID = :GameID and s.RaceID = :RaceID and ${stationary} and (t.SecondStageID = 0 or t.SecondStageID is null)
      order by known.Name, t.Name, s.MissileSalvoID`, { ...options, replacements })
}
