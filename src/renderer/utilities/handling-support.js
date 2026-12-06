// The officers' Logistics bonuses the handling strength reads, from the save: ship commanders, colony governors, sector commanders and the naval admin commands. The pure adapters are in utilities/handling-bonuses.js. Evidence: docs/plans/backlog/evidence/AE-082-01.md.

import { LOGISTICS_BONUS } from './handling-bonuses'
import { loadNavalAdmins } from './naval-admins'

// FCT_Commander.CommandType: what a commander commands, by its CommandID.
const COMMAND_TYPES = { commander: 1, governor: 3, sector: 4 }

// A map { [id]: value } from rows; a row whose bonus has no value keeps null, so the officer is unknown rather than neutral.
const byId = (rows, idOf) => Object.fromEntries(rows.map((row) => [idOf(row), Number.isFinite(row.BonusValue) ? row.BonusValue : null]))

// The sector commanders' bonuses by system from the survey's rows: a system whose sector is not recorded (null) is unknown, one in no sector (0) has no sector commander, a sector whose commander has no Logistics row has no bonus, and a row with no value is unknown.
const sectorsOf = (rows) => Object.fromEntries(rows.flatMap((row) => (row.SectorID === null || row.SectorID === undefined ? [[row.SystemID, null]] : row.SectorID > 0 && row.BonusRow ? [[row.SystemID, Number.isFinite(row.BonusValue) ? row.BonusValue : null]] : [])))

// Logistics bonuses by ship, colony, sector and naval admin command. An officer with no Logistics entry has no bonus; an entry without a value is unknown.
export const loadHandlingSupport = async (database, { GameID, RaceID }) => {
  const officerRows = (type) => database.query(`select FCT_Commander.CommandID as ID, FCT_CommanderBonuses.BonusValue from FCT_CommanderBonuses inner join FCT_Commander on FCT_Commander.CommanderID = FCT_CommanderBonuses.CommanderID where FCT_CommanderBonuses.BonusID = ${LOGISTICS_BONUS} and FCT_Commander.RaceID = ${RaceID} and FCT_Commander.CommandType = ${type}`).then(([rows]) => rows)

  const [commanders, governors, sectorRows, admins] = await Promise.all([
    officerRows(COMMAND_TYPES.commander),
    officerRows(COMMAND_TYPES.governor),
    database.query(`select FCT_RaceSysSurvey.SystemID, FCT_RaceSysSurvey.SectorID, FCT_CommanderBonuses.CommanderID is not null as BonusRow, FCT_CommanderBonuses.BonusValue from FCT_RaceSysSurvey left join FCT_Commander on FCT_Commander.CommandType = ${COMMAND_TYPES.sector} and FCT_Commander.CommandID = FCT_RaceSysSurvey.SectorID and FCT_Commander.RaceID = FCT_RaceSysSurvey.RaceID left join FCT_CommanderBonuses on FCT_CommanderBonuses.CommanderID = FCT_Commander.CommanderID and FCT_CommanderBonuses.BonusID = ${LOGISTICS_BONUS} where FCT_RaceSysSurvey.RaceID = ${RaceID}`).then(([rows]) => rows),
    loadNavalAdmins(database, { GameID, RaceID, bonusId: LOGISTICS_BONUS, share: 'Logistics' }),
  ])

  return { mode: 'loaded', commanders: byId(commanders, (row) => row.ID), governors: byId(governors, (row) => row.ID), sectors: sectorsOf(sectorRows), admins }
}
