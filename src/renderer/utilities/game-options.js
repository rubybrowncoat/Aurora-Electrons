import { registerRule } from './provenance'

// The game options a page states. Each is the stored value of one FCT_Game column, read three-valued: true (on), false (off) or null (the save does not hold it).

const LOST_COLONIES_COLUMN = 'LostColonies'

// The rule the statement of the option rests on: stated from the game's rules for the line, and not compared with a save that was made with the option on, as no such save is held.
registerRule({
  id: 'intelligence.lostColonies',
  versions: ['3.3.x'],
  verification: 'estimated',
  structure: ['FCT_Game.LostColonies'],
  note: 'With the option on, exploring a system can found a colony of the exploring race on a habitable body whose gas the race breathes, in place of a native race, on a roll of 4 or less on a d10. The save stores only the option itself, with no mark on a colony that it founded.',
})

// The Lost Colonies option of the game: 1 stored is on and 0 is off; a save without the column, without the game's row or with another value gives null.
export const loadLostColoniesOption = async (database, gameId) => {
  const [columns] = await database.query(`select name from pragma_table_xinfo('FCT_Game') where name = '${LOST_COLONIES_COLUMN}'`)

  if (!columns.length) {
    return null
  }

  const [rows] = await database.query(`select FCT_Game.LostColonies from FCT_Game where FCT_Game.GameID = ${Number(gameId)}`)
  const stored = rows.length && rows[0].LostColonies !== null ? Number(rows[0].LostColonies) : NaN

  return stored === 1 ? true : stored === 0 ? false : null
}

// What a page says of the option: nothing while it is off, and a line while it is on or not stored. The save keeps no mark of which colonies the option founded, so the line never names one.
export const lostColoniesStatement = (option) => {
  if (option === false) {
    return null
  }

  if (option === null) {
    return 'The Lost Colonies game option is not stored in the save.'
  }

  return 'The Lost Colonies game option is on: exploring a system can found a colony of the exploring race on a habitable body. The save stores nothing that marks such a colony, so no colony is labelled as one.'
}
