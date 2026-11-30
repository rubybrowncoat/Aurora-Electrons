/*
  The planted specimens of the game options that no save in saves/ sets: a copy of a save with one option switch planted, for the checks of the pages that work under the option. No save stores a race with No Research Projects on, a game with planet and moon motion off, Lost Colonies on or No Shield Technology on; the Aurora 3.3 saves store the orbit update after the increment (sub-pulse motion off), so sub-pulse motion is planted on one of them. Planting is allowed by the owner's decision Q7 on planted rows.

  `SPECIMENS` names each: the save it is planted in (`file` relative to the repository root, `gameId`, `raceId`), the switch (`table`, `column`) and the value planted. `specimenStatements(name)` gives the SQL that plants it, for a check that makes its copy in memory; `plantedSpecimen(name, folder)` copies the save into `folder` (a temporary folder the check owns, never saves/), plants the switch and gives `{ ...specimen, copy }`. The checks read the planted copy with the loaders of the pages and take their expected values from the save in SQL of their own.
*/
const fs = require('fs')
const path = require('path')
const { Database } = require('bun:sqlite')
const { FIXTURE } = require('./fixtures')

const root = path.resolve(__dirname, '..', '..')

// The fresh database of Aurora 3.3.0: its game stores the orbit update after the increment.
const FRESH_330 = Object.freeze({ file: 'saves/AuroraDB-330-fresh.db', gameId: 160, raceId: 903 })
const ON_FIXTURE = Object.freeze({ file: FIXTURE.file, gameId: FIXTURE.gameId, raceId: FIXTURE.raceId })

const SPECIMENS = Object.freeze({
  'no-research': Object.freeze({ ...ON_FIXTURE, table: 'FCT_Race', column: 'NoResearchProjects', value: 1 }),
  'orbital-motion-off': Object.freeze({ ...ON_FIXTURE, table: 'FCT_Game', column: 'OrbitalMotion', value: 0 }),
  'sub-pulse-motion-on': Object.freeze({ ...FRESH_330, table: 'FCT_Game', column: 'OrbitalMovementInSubPulse', value: 1 }),
  'lost-colonies-on': Object.freeze({ ...ON_FIXTURE, table: 'FCT_Game', column: 'LostColonies', value: 1 }),
  'no-shield-technology': Object.freeze({ ...ON_FIXTURE, table: 'FCT_Game', column: 'NoShieldTechnology', value: 1 }),
})

const specimenOf = (name) => {
  if (!SPECIMENS[name]) {
    throw new Error(`no planted specimen named ${name}`)
  }

  return SPECIMENS[name]
}

// The statements that plant the specimen `name` in a copy of its save.
const specimenStatements = (name) => {
  const { table, column, value, gameId, raceId } = specimenOf(name)

  return [`update ${table} set ${column} = ${value} where GameID = ${gameId}${table === 'FCT_Race' ? ` and RaceID = ${raceId}` : ''}`]
}

// A copy of the specimen's save in `folder` with the switch planted: { ...specimen, copy }.
const plantedSpecimen = (name, folder) => {
  const specimen = specimenOf(name)
  const copy = path.join(folder, `${name}.db`)

  fs.copyFileSync(path.join(root, specimen.file), copy)

  const database = new Database(copy)

  try {
    specimenStatements(name).forEach((statement) => database.run(statement))
  } finally {
    database.close()
  }

  return { ...specimen, copy }
}

module.exports = { SPECIMENS, specimenStatements, plantedSpecimen }
