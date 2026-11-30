// The rules a game runs under, as the Empires page states them: only the rules that differ from the game's New Game defaults, each in plain words, and the race's No Research Projects setting. The switches come from the game options reader (utilities/game-options.js); the speeds, the construction cycle, the difficulty and the two commander rules are the game's own numbers and flags in FCT_Game.

import { CIVILIAN_MINING, LOST_COLONIES, NO_OVERHAULS, NO_SHIELD_TECHNOLOGY, ORBITAL_MOTION, SHIPPING_LINES, SUB_PULSE_MOTION, loadGameOptions } from './game-options'

// The switches the list states, each with its New Game default and what the other value means. A switch the save does not settle (null) is left out: the list names only what the game is known to run under.
const SWITCH_RULES = Object.freeze([
  Object.freeze({ key: SHIPPING_LINES, normal: true, words: 'Civilian shipping lines are off' }),
  Object.freeze({ key: CIVILIAN_MINING, normal: true, words: 'Civilian mining complexes are off' }),
  Object.freeze({ key: NO_OVERHAULS, normal: false, words: 'No overhauls: ships do not age, draw no upkeep and suffer no maintenance failures; damage repairs still use maintenance supplies' }),
  Object.freeze({ key: ORBITAL_MOTION, normal: true, words: 'Planets and moons stay in place' }),
  Object.freeze({ key: SUB_PULSE_MOTION, normal: false, words: 'Planets and moons move in every sub-pulse' }),
  Object.freeze({ key: NO_SHIELD_TECHNOLOGY, normal: false, words: 'No shield technology' }),
  Object.freeze({ key: LOST_COLONIES, normal: false, words: 'Lost colonies: exploring can find colonies of the exploring race' }),
])

const SECONDS_PER_DAY = 86400

const days = (seconds) => {
  const value = Math.round(seconds / SECONDS_PER_DAY * 10) / 10

  return `${value} ${value === 1 ? 'day' : 'days'}`
}

// The game's numbers and flags the list states, each with its New Game default and its words for another value.
const SETTING_RULES = Object.freeze([
  Object.freeze({ key: 'FCT_Game.ResearchSpeed', column: 'ResearchSpeed', normal: 100, words: (value) => `Research at ${value}% speed` }),
  Object.freeze({ key: 'FCT_Game.TerraformingSpeed', column: 'TerraformingSpeed', normal: 100, words: (value) => `Terraforming at ${value}% speed` }),
  Object.freeze({ key: 'FCT_Game.SurveySpeed', column: 'SurveySpeed', normal: 100, words: (value) => `Surveys at ${value}% speed` }),
  Object.freeze({ key: 'FCT_Game.MinConstructionPeriod', column: 'MinConstructionPeriod', normal: 430000, words: (value) => `Production cycle of ${days(value)} instead of ${days(430000)}` }),
  Object.freeze({ key: 'FCT_Game.DifficultyModifier', column: 'DifficultyModifier', normal: 100, words: (value) => `Difficulty ${value}%` }),
  Object.freeze({ key: 'FCT_Game.LimitedLabs', column: 'LimitedLabs', normal: 0, words: () => 'Limited research administration: new scientists run fewer labs' }),
  Object.freeze({ key: 'FCT_Game.PoliticalAdmirals', column: 'PoliticalAdmirals', normal: 0, words: () => 'Political bonuses for commanders' }),
])

// What the Empires page says of a race whose No Research Projects setting is on.
export const NO_RESEARCH_RULE = 'Starts no research projects'

// The non-default rules of the game `GameID`, in the order above, as [{ key, text }]: `key` is the stored 'Table.Column' the rule rests on. A game the save holds no row of has none.
export const loadGameRules = async (database, GameID) => {
  const [[settings], switches] = await Promise.all([database.query(`select FCT_Game.ResearchSpeed, FCT_Game.TerraformingSpeed, FCT_Game.SurveySpeed, FCT_Game.MinConstructionPeriod, FCT_Game.DifficultyModifier, FCT_Game.LimitedLabs, FCT_Game.PoliticalAdmirals from FCT_Game where FCT_Game.GameID = ${Number(GameID)}`), loadGameOptions(database, { GameID }, SWITCH_RULES.map((rule) => rule.key))])
  const [row] = settings

  if (!row) {
    return []
  }

  return [
    ...SETTING_RULES.filter((rule) => row[rule.column] !== rule.normal).map((rule) => ({ key: rule.key, text: rule.words(row[rule.column]) })),
    ...SWITCH_RULES.filter((rule) => switches[rule.key] === !rule.normal).map((rule) => ({ key: rule.key, text: rule.words })),
  ]
}
