export const CLASS_LABEL_KEY = 'shipClassLabelMode'
export const CLASS_LABEL_MODES = Object.freeze(['name', 'short', 'full'])
export const classLabelMode = (mode) => (CLASS_LABEL_MODES.includes(mode) ? mode : 'short')

export const shortClassLabel = (name, abbreviation) => (name && abbreviation ? `${abbreviation} ${name}` : name)

export const classLabelOf = (name, mode, hull) => {
  const designation = mode === 'full' ? hull?.description : mode === 'name' ? null : hull?.abbreviation

  return shortClassLabel(name, designation)
}

// Keep observer and own IDs separate. A retained row with a different name must not take the designation of a reused ID.
export const hullFor = (index, id, name) => {
  const hull = index?.get(id)

  return hull?.name === name ? hull : null
}

export const loadClassHulls = async (database, GameID, RaceID) => {
  const [rows] = await database.query(`
    select 0 as alien, FCT_ShipClass.ShipClassID as id, FCT_ShipClass.ClassName as name, FCT_HullDescription.HullAbbr as abbreviation, FCT_HullDescription.Description as description
    from FCT_ShipClass join FCT_HullDescription on FCT_HullDescription.HullDescriptionID = FCT_ShipClass.HullDescriptionID
    where FCT_ShipClass.GameID = :GameID and FCT_ShipClass.RaceID = :RaceID
    union all
    select 1 as alien, FCT_AlienClass.AlienClassID as id, FCT_AlienClass.ClassName as name, FCT_HullDescription.HullAbbr as abbreviation, FCT_HullDescription.Description as description
    from FCT_AlienClass join FCT_HullDescription on FCT_HullDescription.HullDescriptionID = FCT_AlienClass.HullID
    where FCT_AlienClass.GameID = :GameID and FCT_AlienClass.ViewRaceID = :RaceID
  `, { replacements: { GameID, RaceID } })
  const own = new Map()
  const alien = new Map()

  for (const row of rows) {
    (row.alien ? alien : own).set(row.id, row)
  }

  return Object.freeze({ own, alien })
}
