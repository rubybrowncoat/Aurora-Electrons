// The designs of civilian shipping lines among the race's own: a line's ship class carries a shipping line id, and a line's engine is flagged as a shipping line system. A class or engine of a line is not the race's to build from, so the pickers leave them out; the race's own commercial classes and engines stay.

import { toBoolean } from './aurora'

const COMPONENT_ENGINE = 1

// The engines read are the game's own components and the catalogue's (GameID 0), never another game's of a file that holds several. The flag is coerced as the project's saves store it (0 or 1, or text).

// The ids of the race's classes that belong to a shipping line and of the engines flagged for one.
export const loadShippingLineDesigns = async (database, { GameID, RaceID }) => {
  const [[classes], [engines]] = await Promise.all([
    database.query('select FCT_ShipClass.ShipClassID from FCT_ShipClass where FCT_ShipClass.GameID = :GameID and FCT_ShipClass.RaceID = :RaceID and FCT_ShipClass.ClassShippingLineID > 0', { replacements: { GameID, RaceID } }),
    database.query(`select FCT_ShipDesignComponents.SDComponentID, FCT_ShipDesignComponents.ShippingLineSystem from FCT_ShipDesignComponents where (FCT_ShipDesignComponents.GameID = :GameID or FCT_ShipDesignComponents.GameID = 0) and FCT_ShipDesignComponents.ComponentTypeID = ${COMPONENT_ENGINE}`, { replacements: { GameID } }),
  ])

  return Object.freeze({ classIds: new Set(classes.map((row) => row.ShipClassID)), engineIds: new Set(engines.filter((row) => toBoolean(row.ShippingLineSystem)).map((row) => row.SDComponentID)) })
}

export const NO_SHIPPING_LINE_DESIGNS = Object.freeze({ classIds: null, engineIds: null })

// The items without the shipping line's designs. `ids` is a Set, or null when unknown (nothing is left out). A design in `held` stays and its text says whose design it is, so a choice already made is neither dropped nor silently changed.
export const withoutShippingLines = (items, ids, { idOf, held = [], mark = (item) => ({ ...item, text: `${item.text} (shipping line)` }) }) => {
  if (!ids) {
    return items
  }

  return items.flatMap((item) => (!ids.has(idOf(item)) ? [item] : held.includes(idOf(item)) ? [mark(item)] : []))
}
