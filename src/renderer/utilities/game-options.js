import { registerRule } from './provenance'

// The game's option switches the app reads, each named by its stored column as 'Table.Column': the game's own (FCT_Game) and the one a race carries (FCT_Race). A reader passes the switches it uses, by these names, so what each page reads of the save stays its own.
export const SHIPPING_LINES = 'FCT_Game.CivilianShippingLinesActive'
export const CIVILIAN_MINING = 'FCT_Game.AllowCMC'
export const NO_OVERHAULS = 'FCT_Game.NoOverhauls'
export const ORBITAL_MOTION = 'FCT_Game.OrbitalMotion'
export const SUB_PULSE_MOTION = 'FCT_Game.OrbitalMovementInSubPulse'
export const ONE_SECOND_SUB_PULSES = 'FCT_Game.OneSecondSubPulse'
export const NO_RESEARCH = 'FCT_Race.NoResearchProjects'
export const NO_SHIELD_TECHNOLOGY = 'FCT_Game.NoShieldTechnology'
export const LOST_COLONIES = 'FCT_Game.LostColonies'

// Every switch above, for a reader of all of them.
export const OPTION_SWITCHES = Object.freeze([SHIPPING_LINES, CIVILIAN_MINING, NO_OVERHAULS, ORBITAL_MOTION, SUB_PULSE_MOTION, ONE_SECOND_SUB_PULSES, NO_RESEARCH, NO_SHIELD_TECHNOLOGY, LOST_COLONIES])

// The row each table keeps a switch on, by the columns that pick it out.
const SCOPE_COLUMNS = Object.freeze({ FCT_Game: Object.freeze(['GameID']), FCT_Race: Object.freeze(['GameID', 'RaceID']) })

const FLAG_WORDS = new Map([['1', true], ['TRUE', true], ['YES', true], ['0', false], ['FALSE', false], ['NO', false]])

// A stored switch as true (on) or false (off), null when it is not stored or is no flag: 1 and 0, a boolean, or a flag word.
export const flagOfStored = (raw) => (typeof raw === 'boolean' ? raw : typeof raw === 'number' && (raw === 0 || raw === 1) ? raw === 1 : typeof raw === 'string' && FLAG_WORDS.has(raw.trim().toUpperCase()) ? FLAG_WORDS.get(raw.trim().toUpperCase()) : null)

const idOf = (value) => ((typeof value === 'number' || typeof value === 'string') && Number.isInteger(Number(value)) && Number(value) > 0 ? Number(value) : null)

// The game's row (FCT_Game) or the race's (FCT_Race) with `columns`, null when the save holds no such row.
const rowOf = async (database, table, columns, { GameID, RaceID }) => {
  const list = columns.map((column) => `${table}.${column}`).join(', ')
  const [rows] = table === 'FCT_Race' ? await database.query(`select ${list} from FCT_Race where FCT_Race.GameID = ${GameID} and FCT_Race.RaceID = ${RaceID}`) : await database.query(`select ${list} from FCT_Game where FCT_Game.GameID = ${GameID}`)

  return rows.length ? rows[0] : null
}

// Switches on the selected game or race: true for on, false for off, null if no row or no stored flag. Read only the columns the caller asks for.
export const loadGameOptions = async (database, { GameID, RaceID = null }, fields) => {
  const scope = { GameID: idOf(GameID), RaceID: idOf(RaceID) }
  const values = Object.fromEntries(fields.map((field) => [field, null]))
  const byTable = new Map()

  fields.forEach((field) => {
    const [table, column] = field.split('.')

    if (!OPTION_SWITCHES.includes(field)) {
      throw new Error(`${field} is no game option the reader knows`)
    }

    if (!byTable.has(table)) {
      byTable.set(table, [])
    }

    byTable.get(table).push(column)
  })

  await Promise.all([...byTable].map(async ([table, wanted]) => {
    if (SCOPE_COLUMNS[table].some((column) => scope[column] === null)) {
      return
    }

    const row = await rowOf(database, table, wanted, scope)

    wanted.forEach((column) => {
      values[`${table}.${column}`] = row ? flagOfStored(row[column]) : null
    })
  }))

  return Object.freeze(values)
}

// One switch of `loadGameOptions`: true, false or null.
export const loadGameOption = async (database, scope, field) => (await loadGameOptions(database, scope, [field]))[field]

// The rule the statement of the Lost Colonies option rests on: stated from the game's rules for the line, and not compared with a save that was made with the option on, as no such save is held.
registerRule({
  id: 'intelligence.lostColonies',
  versions: ['3.3.x'],
  verification: 'estimated',
  structure: ['FCT_Game.LostColonies'],
  note: 'With the option on, exploring a system can found a colony of the exploring race on a habitable body whose gas the race breathes, in place of a native race, on a roll of 4 or less on a d10. The save stores only the option itself, with no mark on a colony that it founded.',
})

// What a page says of the Lost Colonies option: nothing while it is off, and a line while it is on or not stored. The save keeps no mark of which colonies the option founded, so the line never names one.
export const lostColoniesStatement = (option) => {
  if (option === false) {
    return null
  }

  if (option === null) {
    return 'The Lost Colonies game option is not stored in the save.'
  }

  return 'The Lost Colonies game option is on: exploring a system can found a colony of the exploring race on a habitable body. The save stores nothing that marks such a colony, so no colony is labelled as one.'
}
