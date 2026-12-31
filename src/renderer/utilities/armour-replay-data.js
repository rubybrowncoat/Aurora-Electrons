const OWN_SHIP = 's.GameID = :GameID and s.RaceID = :RaceID'

export const loadArmourShips = async (database, { GameID, RaceID }) => {
  const [ships] = await database.query(`select s.ShipID as id, s.ShipName as name from FCT_Ship s where ${OWN_SHIP} order by s.ShipName, s.ShipID`, { replacements: { GameID, RaceID } })

  return ships
}

export const loadArmourShip = async (database, { GameID, RaceID }, shipId) => {
  const [[ship]] = await database.query(`select s.ShipID, s.ShipName, s.CurrentShieldStrength, c.ArmourWidth, c.ArmourThickness, c.NoArmour, c.Size from FCT_Ship s left join FCT_ShipClass c on c.GameID = s.GameID and c.ShipClassID = s.ShipClassID where ${OWN_SHIP} and s.ShipID = :shipId`, { replacements: { GameID, RaceID, shipId } })

  if (!ship) return null

  const [damage] = await database.query('select ArmourColumn as "column", Damage as depth from FCT_ArmourDamage where GameID = :GameID and ShipID = :shipId order by ArmourColumn', { replacements: { GameID, shipId } })

  return {
    id: ship.ShipID,
    name: ship.ShipName,
    target: {
      width: ship.ArmourWidth,
      thickness: ship.ArmourThickness,
      noArmour: ship.NoArmour === 0 ? false : ship.NoArmour === 1 ? true : null,
      damage,
      shields: ship.CurrentShieldStrength,
      sizeHS: Number.isFinite(ship.Size) && ship.Size > 0 ? ship.Size : null,
    },
  }
}
