// The designs of civilian shipping lines among the race's own: a line's ship class carries a shipping line id, and a line's engine is flagged as a shipping line system. A class or engine of a line is not the race's to build from, so the pickers leave them out; the race's own commercial classes and engines stay. A save without the column does not say, so nothing is hidden (unknown never hides).

const columnsOf = async (database, table) => {
  const [rows] = await database.query(`select name from pragma_table_info('${table}')`)

  return new Set(rows.map((row) => row.name))
}

const COMPONENT_ENGINE = 1

// The ids of the race's classes that belong to a shipping line and of the engines flagged for one, each null when the save lacks the column that says.
export const loadShippingLineDesigns = async (database, { GameID, RaceID }) => {
  const [classColumns, componentColumns] = await Promise.all([columnsOf(database, 'FCT_ShipClass'), columnsOf(database, 'FCT_ShipDesignComponents')])
  let classIds = null
  let engineIds = null

  if (['ShipClassID', 'GameID', 'RaceID', 'ClassShippingLineID'].every((name) => classColumns.has(name))) {
    const [rows] = await database.query('select FCT_ShipClass.ShipClassID from FCT_ShipClass where FCT_ShipClass.GameID = :GameID and FCT_ShipClass.RaceID = :RaceID and FCT_ShipClass.ClassShippingLineID > 0', { replacements: { GameID, RaceID } })

    classIds = new Set(rows.map((row) => row.ShipClassID))
  }

  if (['SDComponentID', 'ComponentTypeID', 'ShippingLineSystem'].every((name) => componentColumns.has(name))) {
    const [rows] = await database.query(`select FCT_ShipDesignComponents.SDComponentID from FCT_ShipDesignComponents where FCT_ShipDesignComponents.ComponentTypeID = ${COMPONENT_ENGINE} and FCT_ShipDesignComponents.ShippingLineSystem = 1`)

    engineIds = new Set(rows.map((row) => row.SDComponentID))
  }

  return Object.freeze({ classIds, engineIds })
}

export const NO_SHIPPING_LINE_DESIGNS = Object.freeze({ classIds: null, engineIds: null })

// The items without the shipping line's designs. `ids` is a Set, or null when unknown (nothing is left out). A design in `held` stays and its text says whose design it is, so a choice already made is neither dropped nor silently changed.
export const withoutShippingLines = (items, ids, { idOf, held = [], mark = (item) => ({ ...item, text: `${item.text} (shipping line)` }) }) => {
  if (!ids) {
    return items
  }

  return items.flatMap((item) => (!ids.has(idOf(item)) ? [item] : held.includes(idOf(item)) ? [mark(item)] : []))
}
