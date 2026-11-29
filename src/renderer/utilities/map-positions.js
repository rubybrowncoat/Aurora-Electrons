// The Galaxy Map's Save positions: the systems that moved go to the race's survey rows as the whole numbers the game reads, either written to the save (`savePositions`) or as an SQL file the player applies to the save (`positionsSql`, with the `positionsAsSqlFile` switch of features.js). Both take each row's keys and coordinates from `positionRows`, so the file sets exactly what the write would.

// One row per moved system: the keys of the race's survey row and its coordinates rounded to whole numbers.
export const positionRows = ({ GameID, RaceID, ids, positions }) => ids.map((id) => ({ GameID: Number(GameID), RaceID: Number(RaceID), SystemID: Number(id), Xcor: Math.round(positions[id].x), Ycor: Math.round(positions[id].y) }))

// The write goes in one transaction, through the one `database` the caller names, which the caller took once before the first statement: the app replaces its database when the save is reloaded or switched, and a transaction begun on one copy must never carry its statements to another (a retired copy refuses them, and the transaction rolls back).
export const savePositions = (database, { GameID, RaceID, ids, positions }) => database.transaction(async (transaction) => {
  for (const row of positionRows({ GameID, RaceID, ids, positions })) {
    await database.query(`update FCT_RaceSysSurvey set Xcor = ${row.Xcor}, Ycor = ${row.Ycor} where FCT_RaceSysSurvey.GameID = ${row.GameID} and FCT_RaceSysSurvey.RaceID = ${row.RaceID} and FCT_RaceSysSurvey.SystemID = ${row.SystemID}`, { transaction })
  }
})

// A name as the text of a `--` comment: control characters and the Unicode line and paragraph separators become spaces, so a name never ends its comment line and never starts a statement. Names go into comments only, never into SQL strings.
const commentText = (value) => String(value === null || value === undefined ? '' : value).replace(/[\p{Cc}\u2028\u2029]/gu, ' ').replace(/ {2,}/g, ' ').trim()

// The text of the SQL file: `BEGIN TRANSACTION;` as the very first line and `COMMIT;` as the very last, a comment header, then one UPDATE per moved system under a comment naming it. The sqlite3 command line runs the file as one transaction. DB Browser for SQLite's Execute SQL runs a script inside a savepoint of its own and blanks out exactly a leading `BEGIN TRANSACTION;` and a trailing `COMMIT;` first, so the two lines must stay where they are: anywhere else, its savepoint would refuse the BEGIN. `names` maps a SystemID to its name; `game`, `race` and `date` (the in-game date) name the save for the header.
export const positionsSql = ({ GameID, RaceID, ids, positions, names = {}, game = '', race = '', date = '' }) => {
  const rows = positionRows({ GameID, RaceID, ids, positions })
  const header = [
    '-- Galaxy Map positions saved by Aurora Electrons.',
    `-- Game: ${commentText(game) || 'unnamed'} (GameID ${Number(GameID)}). Race: ${commentText(race) || 'unnamed'} (RaceID ${Number(RaceID)}). In-game date: ${commentText(date) || 'unknown'}.`,
    `-- ${rows.length} ${rows.length === 1 ? 'system' : 'systems'}. Close Aurora and back up AuroraDB.db before applying this file.`,
    '-- Apply it with DB Browser for SQLite (Execute SQL, then Write Changes) or with: sqlite3 -bail AuroraDB.db ".read <this file>"',
  ]
  const statements = rows.flatMap((row) => [`-- ${commentText(names[row.SystemID]) || 'unnamed system'}`, `UPDATE FCT_RaceSysSurvey SET Xcor = ${row.Xcor}, Ycor = ${row.Ycor} WHERE GameID = ${row.GameID} AND RaceID = ${row.RaceID} AND SystemID = ${row.SystemID};`])

  return ['BEGIN TRANSACTION;', ...header, '', ...statements, 'COMMIT;', ''].join('\n')
}
