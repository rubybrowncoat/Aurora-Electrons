// Commander assignments, bonuses and better candidates for the Commanders page.

import { gameTime } from './aurora'
import { UNKNOWN_TEXT, isKnownNumber } from './math'
import { STATUS, combine, envelope, getRule, isAvailable, ofRule, registerRule, unavailable, weakestStatus } from './provenance'
import { NO_RESEARCH_WORDS } from './research-data'

export const COMMANDER_TYPES = [
  { id: 0, label: 'Naval', singular: 'Naval officer', plural: 'Naval officers', flag: 'Naval' },
  { id: 1, label: 'Ground', singular: 'Ground officer', plural: 'Ground officers', flag: 'Ground' },
  { id: 2, label: 'Administrator', singular: 'Administrator', plural: 'Administrators', flag: 'Civilian' },
  { id: 3, label: 'Scientist', singular: 'Scientist', plural: 'Scientists', flag: 'Scientist' },
]

// FCT_Commander.CommandType. The ship posts (8–15) were matched in the saves examined: every officer in a post has its required bonus and serves on a ship with its command module (docs `crew-and-commanders`).
export const POSTS = {
  0: 'Unassigned',
  1: 'Captain',
  3: 'Governor',
  4: 'Sector governor',
  5: 'Ground formation',
  7: 'Research project',
  8: 'Executive officer',
  9: 'Chief engineer',
  10: 'Science officer',
  11: 'Tactical officer',
  12: 'Naval admin command',
  15: 'Commander, air group',
  17: 'Academy commandant',
}

// Bonuses stored as ratings, not multipliers.
const RATINGS = new Set([25, 27])

export const COLONY_ADMINISTRATION = 25
export const RESEARCH_ADMINISTRATION = 27
export const RESEARCH = 3
export const SURVEY = 2
export const MINING = 6
export const TERRAFORMING = 9
// A ship class this small (FCT_ShipClass.Size, in hull spaces, 1,000 t) or smaller is a light naval unit, and its captain's bonus counts in full where a larger ship's counts halved. The limit is inclusive.
const LIGHT_NAVAL_SIZE = 20

// FCT_ShipClass.MainFunction, the function the game ranks a ship's officers by and names as the class's role. The game works it out from the class's armament, sensors and size each time it loads a class unless the player picked it (`UserDefinedFunction` set, in the class design window), so a function that is stored and not declared is the game's own reading. Names as the game words them.
export const MAIN_FUNCTIONS = Object.freeze({ 0: 'None', 1: 'Carrier', 2: 'Warship', 3: 'Light Naval', 5: 'Scout', 6: 'Survey Ship', 7: 'Survey Ship', 8: 'Freighter', 9: 'Colony Ship', 10: 'Troop Transport', 11: 'Stabilisation Ship', 12: 'Fuel Harvester', 13: 'Terraformer', 14: 'Orbital Miner', 15: 'Salvager', 16: 'Liner', 17: 'Supply Ship', 18: 'Maintenance Ship', 19: 'Tanker', 20: 'Orbital Habitat', 21: 'Worker', 22: 'Recreational Ship', 23: 'Space Station', 24: 'Intelligence Ship', 26: 'Diplomatic Ship', 27: 'Tug', 28: 'Ordnance Production' })
const LIGHT_NAVAL_FUNCTION = 3
// Light Tactical, the bonus the game ranks the captain of a Light Naval ship by.
export const LIGHT_TACTICAL = 39
// Tactical, the bonus a captain's combat effect takes on a ship over `LIGHT_NAVAL_SIZE` hull spaces (half of it).
export const TACTICAL = 21

// FCT_Ranks.RankType of the naval ranks (the game's commander type Naval, the first of its enumeration).
const NAVAL_RANK_TYPE = 0

// `FCT_Commander.RetireStatus` values. `kind` sorts them for the Former panel.
export const RETIRE_STATUSES = {
  1: { label: 'Killed in naval combat', kind: 'dead' },
  2: { label: 'Retired: old age', kind: 'retired' },
  3: { label: 'Retired: medical condition', kind: 'retired' },
  4: { label: 'Retired when their ship was decommissioned', kind: 'retired' },
  5: { label: 'Retired by order of High Command', kind: 'retired' },
  6: { label: 'Captured', kind: 'prisoner' },
  7: { label: 'Honourable discharge', kind: 'retired' },
  8: { label: 'Killed in an accident', kind: 'dead' },
  9: { label: 'Died of natural causes', kind: 'dead' },
  10: { label: 'Died of life support failure', kind: 'dead' },
  11: { label: 'Killed in ground combat', kind: 'dead' },
  12: { label: 'Died in a life pod', kind: 'dead' },
  13: { label: 'Killed in boarding combat', kind: 'dead' },
  14: { label: 'Executed', kind: 'dead' },
}

// SQL condition for the commanders still serving. The game saves a retired or dead commander only when the player keeps them (`RetainRetired`) or they are a prisoner; `RetireStatus` is 0 while they serve, and a captured one keeps 0 with `Prisoner` set.
export const SERVING_COMMANDER = 'FCT_Commander.RetireStatus = 0 and FCT_Commander.Prisoner = 0'

// The roster joins preserve officers without a matching rank or species. The count of naval ranks tells captainRank whether a flagged ship can require a rank above its class's.
export const rosterParts = ({ GameID, RaceID }) => ({
  rankColumns: 'FCT_Ranks.RankName, FCT_Ranks.RankAbbrev',
  rankLevel: 'VIR_Levels.Lowest - FCT_Ranks.Priority + 1 as RankLevel',
  classRank: `FCT_ShipClass.RankRequired, FCT_Ship.ShipSeniorCO, (select count(*) from FCT_Ranks where FCT_Ranks.GameID = ${GameID} and FCT_Ranks.RaceID = ${RaceID} and FCT_Ranks.RankType = ${NAVAL_RANK_TYPE}) as NavalRanks`,
  shipFlag: 'VIR_Ship.ShipSeniorCO as AssignmentSeniorCO',
  ageColumn: 'FCT_Species.GraduationAge',
  ageJoin: 'left join FCT_Species on FCT_Species.SpeciesID = FCT_Commander.SpeciesID',
  rankJoin: 'left join FCT_Ranks on FCT_Ranks.RankID = FCT_Commander.RankID',
  levelJoin: `left join (select FCT_Ranks.RankType, max(FCT_Ranks.Priority) as Lowest from FCT_Ranks where FCT_Ranks.GameID = ${GameID} and FCT_Ranks.RaceID = ${RaceID} group by FCT_Ranks.RankType) as VIR_Levels on VIR_Levels.RankType = FCT_Ranks.RankType`,
  namedFunctions: Object.keys(MAIN_FUNCTIONS).join(', '),
})

// 'prisoner', 'dead' or 'retired' for an FCT_Commander row. A prisoner who is discharged or executed in captivity keeps the flag, so the status decides first.
export const formerKind = ({ RetireStatus, Prisoner }) => (RETIRE_STATUSES[RetireStatus] || {}).kind || (Prisoner ? 'prisoner' : 'retired')

const EPSILON = 1e-9
const SECONDS_PER_YEAR = 31536000
const VERSIONS = ['3.3.x']
const COUNT = 'commanders.count'
const UNASSIGNED = 'commanders.unassigned'
const VACANT = 'commanders.vacantGovernor'
const CAPTAINLESS = 'commanders.captainless'
const GOVERNOR = 'commanders.governorBonus'
const POST = 'commanders.specialistPost'
const SHIP = 'commanders.shipBonus'
const MULTIPLIER = 'commanders.researchMultiplier'
const PROJECT = 'commanders.researchSuggestion'
const SUGGESTIONS = 'commanders.bonusSuggestion'
const KILLS = 'commanders.kills'
const AGE = 'commanders.age'
const MEDALS = 'commanders.medals'
const GROUP = 'commanders.groupCount'
const BONUS_VALUE = 'commanders.bonusValue'
const RECORD_DATE = 'commanders.recordDate'
const NO_BONUS = 'A commander with no stored row for a bonus has none: 1 for a multiplier, 0 for a rating'

registerRule({
  id: COUNT,
  versions: VERSIONS,
  units: 'commanders',
  verification: 'confirmed',
  structure: ['FCT_Commander.CommanderType, RetireStatus, Prisoner'],
  note: 'Serving commanders of the race: the stored rows that are neither retired, dead nor prisoners, by commander type.',
})

registerRule({
  id: UNASSIGNED,
  versions: VERSIONS,
  units: 'commanders',
  verification: 'confirmed',
  structure: ['FCT_Commander.CommandType'],
  note: 'Serving commanders whose stored post is 0, unassigned.',
})

registerRule({
  id: VACANT,
  versions: VERSIONS,
  units: 'colonies',
  verification: 'confirmed',
  structure: ['FCT_Population.Population', 'FCT_Commander.CommandType, CommandID, Deceased (governor post 3)'],
  note: 'Colonies of the race with people that have no serving commander in the governor post.',
})

registerRule({
  id: CAPTAINLESS,
  versions: VERSIONS,
  units: 'ships',
  verification: 'confirmed',
  structure: ['FCT_ShipClass.Terraformers, MiningModules, Harvesters, GeoSurvey, GravSurvey', 'FCT_Commander.CommandType, CommandID (captain post 1)'],
  note: 'Specialist ships (terraformers, miners, harvesters and survey ships, by their class modules) with no captain among the stored commanders.',
})

registerRule({
  id: GOVERNOR,
  versions: VERSIONS,
  units: 'bonus ranking',
  verification: 'estimated',
  structure: ['FCT_Population.BonusOne, BonusTwo, BonusThree', 'FCT_CommanderBonuses.BonusID, BonusValue', 'FCT_Commander.CommandType'],
  assumptions: [NO_BONUS],
  note: 'Whether an unassigned administrator would govern a colony better than its governor: the colony\'s required bonuses (set on the Governor / Misc tab of the game\'s Economics window) compared in order, the first, then the second, then the third. The order follows the game\'s documented automated assignment and is not compared with an assignment the game made. The game\'s assignment also needs a Colony Administration rating that meets the level the colony requires, which the page does not check.',
})

// The post rule: the game ranks the captain of a ship by the bonus of its stored main function, Light Naval by Light Tactical, whatever the size; it chooses Light Naval only for a class of at most 20 hull spaces unless the player declared the function (`UserDefinedFunction`), and loads a class with the function only when it was not declared; in combat the ship's tactical multiplier takes the captain's Light Tactical for a ship of at most 20 hull spaces and the captain's Tactical halved for a larger one, and skips Light Tactical above 20 hull spaces. So the ranking of a declared Light Naval class over 20 hull spaces by Light Tactical is the game's assignment order and not its effect in combat.
registerRule({
  id: POST,
  versions: ['3.3.x'],
  units: 'post',
  verification: 'estimated',
  structure: ['FCT_ShipClass.Terraformers, MiningModules, Harvesters, GeoSurvey, GravSurvey, RankRequired, Size', 'FCT_ShipClass.MainFunction, UserDefinedFunction, NoOfficers', 'FCT_Ship.ShipSeniorCO', 'FCT_Ranks.RankType (the count of the naval ranks)', 'FCT_ClassComponent, FCT_ShipDesignComponents.Name (Science Department)', 'FCT_CommanderBonuses.BonusID, BonusValue (Light Tactical, Tactical)'],
  note: 'The post and bonus that matter on a ship, from its class: terraformers and miners use the captain\'s bonus, survey ships the science officer\'s Survey bonus when the class has a Science Department and otherwise the captain\'s, in full for a class of 20 hull spaces or less and halved for a larger one. On a survey ship with a Science Department the captain\'s Survey bonus counts as well, in full or halved by the same size limit, and the page rates only the science officer\'s post. A ship of a class whose stored main function is Light Naval and that has officers is a light naval ship: its captain is ranked by Light Tactical, the bonus the game\'s assignment order uses for that function. That ranking is not the effect on the ship: in combat the ship\'s own tactical multiplier takes the captain\'s Light Tactical in full for a class of 20 hull spaces or less and half of the captain\'s Tactical for a larger one, so for a class declared Light Naval over 20 hull spaces Light Tactical counts for nothing in combat, and the post carries the Tactical bonus beside it. The game works the main function out from the class\'s size, armament and sensors unless the player declared it, so a stored Light Naval function counts for a class over 20 hull spaces only when it was declared. A class whose main function is one the game does not name, may be a light naval class, so it has no post. Two kinds of class are the exception, because they cannot be light naval whatever their function: a class with no officers, and a class over 20 hull spaces whose function was not declared. Their post follows the class\'s modules. A declared function is shown beside the post; only Light Naval is ranked by its own bonus, the other posts follow the class\'s modules. The captain\'s rank is the rank the class requires, which already carries the class\'s own Senior CO option, and one rank higher for a ship that is flagged Senior CO itself, as the game asks the ship for its rank; the science officer ranks one below the class rank whatever the flag. The post-to-bonus match was observed on a sample of saved assignments; the captain\'s share is the game\'s rule and is not checked against a save. A flagged ship whose class already requires the highest naval rank has no rank above it.',
})

registerRule({
  id: SHIP,
  versions: VERSIONS,
  units: 'bonus',
  verification: 'estimated',
  structure: ['FCT_CommanderBonuses.BonusID, BonusValue', 'FCT_Commander.CommandType, RankID', 'FCT_Ranks.Priority', 'FCT_Ship, FCT_Commander (captain and science officer posts)'],
  assumptions: [NO_BONUS],
  note: 'Whether an unassigned naval officer of the post\'s exact rank has a better bonus than the officer in a specialist or light naval ship\'s post, or the post is vacant. Better officers at other ranks are counted apart. The ranking is a planner rule that is not compared with the game\'s own assignments. A candidate whose rank is not known cannot be rated.',
})

registerRule({
  id: MULTIPLIER,
  versions: VERSIONS,
  units: '×',
  verification: 'estimated',
  structure: ['FCT_CommanderBonuses.BonusValue (Research, bonus 3)', 'FCT_Commander.ResSpecID', 'FCT_ResearchProject.ResSpecID'],
  assumptions: [NO_BONUS, 'A project with no scientist researches at ×1'],
  note: 'A scientist\'s research multiplier: the Research bonus counts four times in the scientist\'s own field (1.15 becomes 1.60) and once outside it. This is the game\'s rule; it is not compared with a stored research output.',
})

registerRule({
  id: PROJECT,
  versions: VERSIONS,
  units: 'research multiplier',
  verification: 'estimated',
  structure: ['FCT_ResearchProject.Facilities, ResSpecID', 'FCT_CommanderBonuses.BonusValue (Research and Research Administration, bonuses 3 and 27)', 'FCT_Commander.ResSpecID, CommandType'],
  assumptions: [NO_BONUS],
  note: 'Whether an unassigned scientist of the project\'s field, with a Research Administration rating of at least its labs, would research faster than the scientist on it. It rests on the research multiplier rule and is not compared with a stored output.',
})

registerRule({
  id: SUGGESTIONS,
  versions: ['x'],
  units: 'assignments',
  verification: 'estimated',
  structure: ['the governor, specialist ship and research suggestion rules'],
  note: 'The [[ui:Better assignments]] total adds the rows for [[ui:Governor improvements]], [[ui:Specialist ships]], [[ui:Light naval ships]] and [[ui:Research]]. Each row counts a post, and one officer can be the best candidate of many posts, so the count is of posts and is neither a number of officers nor an allocation. A vacant post on a specialist or light naval ship is counted even when no officer is offered for it. Each rests on an estimated rule; assignments that cannot be rated for a missing value are left out and counted apart.',
})

registerRule({
  id: KILLS,
  versions: VERSIONS,
  units: 't',
  verification: 'confirmed',
  structure: ['FCT_Commander.KillTonnageMilitary, KillTonnageCommercial'],
  note: 'Tonnage a commander destroyed: the stored military and commercial kill tonnage added.',
})

registerRule({
  id: AGE,
  versions: ['3.3.x'],
  units: 'years',
  verification: 'estimated',
  structure: ['FCT_Species.GraduationAge', 'FCT_Commander.CareerStart', 'FCT_Game.GameTime', 'FCT_CommanderHistory.GameTime (last record, for the dead)'],
  note: 'Age in whole years: the species\' graduation age plus the elapsed career years rounded down, to the game time or, for a commander who died, to the last career record. A commander with no stored graduation age has no age.',
})

registerRule({
  id: MEDALS,
  versions: VERSIONS,
  units: 'medals',
  verification: 'confirmed',
  structure: ['FCT_CommanderMedal.NumAwarded'],
  note: 'Medals a commander holds: the stored awards added. A commander with no award rows holds none.',
})

registerRule({
  id: GROUP,
  versions: VERSIONS,
  units: 'commanders',
  verification: 'confirmed',
  structure: ['FCT_Commander.RetireStatus, Prisoner, RaceID, TransportShipID, PopLocationID'],
  note: 'Former commanders by group (prisoners of other races, retired, dead) and the alien prisoners the race holds, counted from the stored rows. A retirement status outside the known list counts as retired.',
})

registerRule({
  id: BONUS_VALUE,
  versions: VERSIONS,
  units: 'bonus',
  verification: 'confirmed',
  structure: ['FCT_CommanderBonuses.BonusID, BonusValue'],
  note: 'A stored bonus shown as its percentage over neutral for a multiplier, or as its rating.',
})

registerRule({
  id: RECORD_DATE,
  versions: VERSIONS,
  units: 'date',
  verification: 'estimated',
  structure: ['FCT_CommanderHistory.GameTime', 'FCT_Game.StartYear'],
  note: 'The calendar date of a career record: the game\'s start year plus the stored time in seconds. The date needs a game start year.',
})

// A commander with no bonus rows has no entries.
export const parseBonuses = (text) => Object.fromEntries((text || '').split(',').filter(Boolean).map((pair) => pair.split(':').map(Number)))

export const formatBonus = (bonusId, value) => (RATINGS.has(bonusId) ? `${Math.round(value)}` : `${value >= 1 ? '+' : '−'}${Math.round(Math.abs(value - 1) * 100)}%`)

// The commander's career tag for a roster: the abbreviation of the rank, the field of a scientist, 'Administrator' for an administrator and a dash for an officer whose rank is not stored.
export const rankLabel = (person) => person.RankAbbrev || (person.CommanderType === 3 ? person.FieldName || 'Scientist' : person.CommanderType === 2 ? 'Administrator' : UNKNOWN_TEXT)

const unique = (list) => [...new Set(list)]

const NAMED_LIMIT = 4

// A list of names for a result's missing inputs: the first few and the number left over, so a save with many gaps does not fill a tooltip.
const named = (list) => {
  const names = unique(list)

  return names.length > NAMED_LIMIT ? [...names.slice(0, NAMED_LIMIT), `${names.length - NAMED_LIMIT} more`] : names
}

// What a bonus a commander holds no row for is worth: none, which is 1 for a multiplier and 0 for a rating (the game's own reading).
export const neutralBonus = (bonusId) => (RATINGS.has(bonusId) ? 0 : 1)

const heldBonus = (person, bonusId) => {
  const value = person.bonuses[bonusId]

  return value === undefined ? neutralBonus(bonusId) : value
}

// Commanders with no post.
const idleOf = (people) => people.filter((person) => person.CommandType === 0)

// A count of stored rows at the rule's own verification. Rows whose test cannot be decided are left out of it, so it is then only a lower bound: estimated, naming `missing`.
const countOf = ({ rule, value, unknown = 0, missing = '', units }) => {
  if (!unknown) {
    return ofRule({ rule, value, units })
  }

  return envelope({ value, status: weakestStatus([getRule(rule).verification, STATUS.ESTIMATED]), rule, inputs: { missing: Array.isArray(missing) ? missing : [missing] }, units })
}

// Serving and unassigned commanders by type.
export const commanderCounts = (people) => {
  const types = COMMANDER_TYPES.map((type) => {
    const rows = people.filter((person) => person.CommanderType === type.id)
    const idle = idleOf(rows).length

    return {
      ...type,
      total: rows.length,
      idle,
      totalResult: ofRule({ rule: COUNT, value: rows.length, units: 'commanders' }),
      idleResult: ofRule({ rule: UNASSIGNED, value: idle, units: 'commanders' }),
    }
  })

  return {
    total: people.length,
    idle: idleOf(people).length,
    totalResult: ofRule({ rule: COUNT, value: people.length, units: 'commanders' }),
    idleResult: ofRule({ rule: UNASSIGNED, value: idleOf(people).length, units: 'commanders' }),
    types,
  }
}

// A selected bonus may be absent from a focused commander outside the roster filters.
export const bonusValueResult = (person, bonusId, description) => {
  const value = person.bonuses[bonusId]

  return value !== undefined ? ofRule({ rule: BONUS_VALUE, value, inputs: { present: [description] } }) : unavailable({ rule: BONUS_VALUE, missing: [`${description} of ${person.Name}`] })
}

// Lexicographic comparison of bonus tuples; positive when `a` ranks above `b`.
const compareKeys = (a, b) => {
  for (let index = 0; index < a.length; index++) {
    if (Math.abs(a[index] - b[index]) > EPSILON) {
      return a[index] - b[index]
    }
  }

  return 0
}

const keyOf = (person, required) => required.map((bonusId) => (bonusId > 0 ? heldBonus(person, bonusId) : 1))

const REQUIRED_COLUMNS = ['BonusOne', 'BonusTwo', 'BonusThree']

const governorOutcome = (colony, byId, idle) => {
  const name = colony.PopName
  const vacant = !colony.GovernorID

  if (!(colony.BonusOne > 0)) {
    return { colony, status: 'unrated' }
  }

  const governor = vacant ? null : byId[colony.GovernorID] || null

  if (!vacant && !governor) {
    return { colony, status: 'unknown', gaps: [`the governor of ${name} (commander ${colony.GovernorID}) is not among the serving administrators`] }
  }

  const required = REQUIRED_COLUMNS.map((column) => colony[column])
  const current = governor ? keyOf(governor, required) : null
  const candidates = idle.filter((admin) => admin.bonuses[colony.BonusOne] !== undefined).map((admin) => ({ admin, key: keyOf(admin, required) })).sort((a, b) => compareKeys(b.key, a.key))
  const best = candidates[0]

  if (!best) {
    return { colony, status: 'no-candidate' }
  } else if (!governor || compareKeys(best.key, current) > 0) {
    return { colony, status: 'improvement', governor, current, candidate: best.admin, candidateKey: best.key }
  }

  return { colony, status: 'not-stronger' }
}

const tally = () => ({ assigned: 0, vacant: 0 })

// Governors (docs `crew-and-commanders`, automated assignment): a candidate must have the colony's required bonus and ranks by it, then the secondary, then the tertiary bonus. For each colony with a required bonus: the best unassigned administrator, when they beat the governor (or there is none). A candidate can be the best for several colonies; `alsoBestFor` counts the others.
// Returns { rows, unrated, coverage }. `rows` are the improvements, each with a result of 'commanders.governorBonus'. `unrated` are the colonies that cannot be rated, each { colony, result } with the result unavailable and naming what is missing. `coverage` is what the rows leave out: per colony `status` is 'improvement', 'unrated' (no required bonus, not evaluated), 'no-candidate' (no unassigned administrator holds the required bonus), 'not-stronger' (the best unassigned candidate does not beat the governor) or 'unknown' (cannot be rated). `improvements` is only the colonies where an unassigned administrator beats the governor, so it can be zero while every colony is staffed. `eligibleIdle` counts unassigned administrators holding the required bonus of at least one colony; `candidates` counts the distinct administrators proposed; `results` gives the counts the page shows as results.
export const governorReview = (colonies, administrators) => {
  const idle = idleOf(administrators)
  const byId = Object.fromEntries(administrators.map((admin) => [admin.CommanderID, admin]))
  const outcomes = colonies.map((colony) => governorOutcome(colony, byId, idle))
  const improved = outcomes.filter((outcome) => outcome.status === 'improvement')
  const rows = improved.map((outcome) => ({
    colony: outcome.colony,
    governor: outcome.governor,
    current: outcome.current,
    candidate: outcome.candidate,
    candidateKey: outcome.candidateKey,
    alsoBestFor: improved.filter((other) => other !== outcome && other.candidate === outcome.candidate).length,
    result: ofRule({ rule: GOVERNOR, value: { current: outcome.current, candidate: outcome.candidateKey }, inputs: { present: [`bonuses of ${outcome.candidate.Name}`] } }),
  }))
  const unrated = outcomes.filter((outcome) => outcome.status === 'unknown').map((outcome) => ({ colony: outcome.colony, result: unavailable({ rule: GOVERNOR, missing: named(outcome.gaps) }) }))
  const status = {}
  const coverage = {
    colonies: colonies.length,
    assigned: 0,
    vacant: 0,
    unrated: tally(),
    noCandidate: tally(),
    unknown: tally(),
    notStronger: 0,
    improvements: rows.length,
    candidates: new Set(rows.map((row) => row.candidate.CommanderID)).size,
    idleAdmins: idle.length,
    eligibleIdle: 0,
    status,
  }
  const wanted = new Set(colonies.filter((colony) => colony.BonusOne > 0).map((colony) => colony.BonusOne))

  coverage.eligibleIdle = idle.filter((admin) => [...wanted].some((bonusId) => admin.bonuses[bonusId] !== undefined)).length

  outcomes.forEach((outcome) => {
    const side = outcome.colony.GovernorID ? 'assigned' : 'vacant'

    status[outcome.colony.PopulationID] = outcome.status

    coverage[side]++

    if (outcome.status === 'unrated') {
      coverage.unrated[side]++
    } else if (outcome.status === 'unknown') {
      coverage.unknown[side]++
    } else if (outcome.status === 'no-candidate') {
      coverage.noCandidate[side]++
    } else if (outcome.status === 'not-stronger') {
      coverage.notStronger++
    }
  })

  coverage.results = {
    vacant: ofRule({ rule: VACANT, value: coverage.vacant, units: 'colonies' }),
    improvements: countOf({ rule: GOVERNOR, value: rows.length, unknown: unrated.length, missing: `the values needed to rate ${unrated.length} ${unrated.length === 1 ? 'colony' : 'colonies'}`, units: 'colonies' }),
    idle: ofRule({ rule: UNASSIGNED, value: idle.length, units: 'administrators' }),
    eligible: ofRule({ rule: GOVERNOR, value: coverage.eligibleIdle, units: 'administrators' }),
  }

  return { rows, unrated, coverage }
}

// The class modules that make a ship a specialist ship.
const SPECIALIST_COLUMNS = ['Terraformers', 'MiningModules', 'Harvesters', 'GeoSurvey', 'GravSurvey']

// Specialist ships with no captain.
export const captainlessShips = (ships) => {
  const value = ships.filter((ship) => !ship.CaptainID && SPECIALIST_COLUMNS.some((column) => ship[column] > 0)).length

  return { value, result: ofRule({ rule: CAPTAINLESS, value, units: 'ships' }) }
}

// The name of a main function code, or its number if not named.
export const mainFunctionLabel = (code) => MAIN_FUNCTIONS[code] || `Function ${code}`

export const declaredFunction = (ship) => (ship.UserDefinedFunction ? { code: ship.MainFunction, label: mainFunctionLabel(ship.MainFunction) } : null)

// Whether a main function code is one the game names (`MAIN_FUNCTIONS`): a stored code of another kind, or none, is not a function the page can tell from Light Naval.
const namedFunction = (ship) => MAIN_FUNCTIONS[ship.MainFunction] !== undefined

// An unnamed function is undecidable unless the class is ineligible for Light Naval.
export const isLightNavalPost = (ship) => {
  const named = namedFunction(ship)

  if (named && ship.MainFunction !== LIGHT_NAVAL_FUNCTION) {
    return false
  }

  const fit = !ship.NoOfficers && (Boolean(ship.UserDefinedFunction) || ship.ClassSize <= LIGHT_NAVAL_SIZE)

  return named || fit === false ? fit : null
}

// A flagged captain needs a rank above the class rank.
export const captainRank = (ship, className = ship.ClassName) => {
  const where = className || `class of ship ${ship.ShipID}`
  const missing = []
  const flagged = ship.ShipSeniorCO === 1

  if (!flagged) {
    return { level: ship.RankRequired, flagged, missing }
  } else if (ship.RankRequired + 1 > ship.NavalRanks) {
    return { level: null, flagged, missing: [`a naval rank above the rank the class requires of ${where}`] }
  }

  return { level: ship.RankRequired + 1, flagged, missing }
}

// The specialist post's bonus, required rank and share. Light Naval captains are ranked by Light Tactical even above the size limit, where combat takes half of Tactical instead. Miners and terraformers take the captain's full bonus. Survey uses the science officer's full bonus where there is a Science Department, otherwise the captain's bonus, halved above the size limit.
export const specialistPost = (ship, className = ship.ClassName) => {
  const where = className || `class of ship ${ship.ShipID}`
  const post = (value) => {
    const science = value.post === 'science'
    const rank = science ? null : captainRank(ship, className)
    const missing = science ? [] : rank.missing

    return missing.length ? unavailable({ rule: POST, missing }) : ofRule({ rule: POST, value: { ...value, level: science ? Math.max(1, ship.RankRequired - 1) : rank.level, seniorCO: science ? false : rank.flagged }, inputs: { present: science ? ['class modules', 'RankRequired'] : ['class modules', 'RankRequired', 'Senior CO setting'] } })
  }
  // The captain of a light naval ship: ranked by Light Tactical whatever the size, which counts in the ship's tactical multiplier only up to `LIGHT_NAVAL_SIZE` hull spaces and gives way to half of Tactical above.
  const lightNavalPost = () => {
    const base = { post: 'captain', bonusId: LIGHT_TACTICAL, label: 'Light Tactical' }

    const over = ship.ClassSize > LIGHT_NAVAL_SIZE

    return over ? post({ ...base, share: 0, combat: { bonusId: TACTICAL, label: 'Tactical', share: 0.5 } }) : post({ ...base, share: 1 })
  }

  const lightNaval = isLightNavalPost(ship)

  if (lightNaval === null) {
    return unavailable({ rule: POST, missing: [`the main function of the class of ${where}, stored as ${ship.MainFunction}, which the game does not name`] })
  } else if (lightNaval) {
    return lightNavalPost()
  } else if (ship.Terraformers > 0) {
    return post({ post: 'captain', bonusId: TERRAFORMING, label: 'Terraforming', share: 1 })
  } else if (ship.MiningModules > 0) {
    return post({ post: 'captain', bonusId: MINING, label: 'Mining', share: 1 })
  } else if (ship.Harvesters > 0) {
    return post({ post: 'captain', bonusId: MINING, label: 'Mining (harvesting)', share: 1 })
  } else if (ship.SciencePosts > 0) {
    return post({ post: 'science', bonusId: SURVEY, label: 'Survey', share: 1 })
  }

  return ship.ClassSize <= LIGHT_NAVAL_SIZE ? post({ post: 'captain', bonusId: SURVEY, label: 'Survey', share: 1 }) : post({ post: 'captain', bonusId: SURVEY, label: 'Survey (half for a captain)', share: 0.5 })
}

// Each vacant or improvable post gets its best available officer at the required rank. An officer can be best for several posts; alsoBestFor counts the alternatives, not simultaneous assignments. Unresolved holders and ranks are reported separately from vacancies and neutral bonuses.
export const shipSuggestions = (ships, officers, classLabel = (name) => name) => {
  const idle = idleOf(officers)
  const byId = Object.fromEntries(officers.map((officer) => [officer.CommanderID, officer]))
  const ranking = new Map()
  const rows = []
  const unrated = []

  // Unassigned officers, best bonus first.
  const rankedBy = (bonusId) => {
    if (!ranking.has(bonusId)) {
      const ranked = idle.map((officer) => ({ officer, value: heldBonus(officer, bonusId) }))

      ranking.set(bonusId, ranked.sort((a, b) => b.value - a.value))
    }

    return ranking.get(bonusId)
  }

  ships.forEach((ship) => {
    const postResult = specialistPost(ship, classLabel(ship.ClassName, ship.ShipClassID))

    if (!isAvailable(postResult)) {
      unrated.push({ ship, result: postResult })

      return
    }

    const post = postResult.value
    const holderId = post.post === 'science' ? ship.ScienceOfficerID : ship.CaptainID
    const holder = holderId ? byId[holderId] || null : null
    const heldValue = holder ? heldBonus(holder, post.bonusId) : null

    if (holderId && !holder) {
      unrated.push({ ship, result: unavailable({ rule: SHIP, missing: [`the ${post.post === 'science' ? 'science officer' : 'captain'} of ${ship.ShipName} (commander ${holderId}) is not among the serving naval officers`] }) })

      return
    }

    const current = holder ? heldValue : null
    const known = rankedBy(post.bonusId)
    const better = []

    for (const entry of known) {
      if (!(entry.value > (current ?? 1) + EPSILON)) {
        break
      }

      better.push(entry)
    }

    const atRank = better.filter(({ officer }) => officer.RankLevel === post.level)
    const unranked = better.filter(({ officer }) => !isKnownNumber(officer.RankLevel))
    const best = atRank[0]
    const gaps = unranked.map(({ officer }) => `the rank level of ${officer.Name}`)

    if (!best && holder) {
      if (gaps.length) {
        unrated.push({ ship, result: unavailable({ rule: SHIP, missing: named(gaps) }) })
      }

      return
    }

    // Above the light naval size limit combat uses Tactical, even though the officers are ranked by Light Tactical.
    const combat = post.combat ? { ...post.combat, current: holder ? heldBonus(holder, post.combat.bonusId) : null, candidate: best ? heldBonus(best.officer, post.combat.bonusId) : null } : null

    rows.push({
      ship,
      post,
      postResult,
      holder,
      current,
      candidate: best ? best.officer : null,
      combat,
      alsoBestFor: 0,
      otherRanks: better.length - atRank.length - unranked.length,
      unknownCandidates: gaps.length,
      result: combine({ rule: SHIP, parts: { post: postResult }, compute: () => ({ current, candidate: best ? best.value : null }), inputs: { present: ['officer bonuses'], missing: named(gaps) } }),
    })
  })

  // The rows that name the same officer are alternatives for that one officer, not a simultaneous allocation.
  const rowsOf = new Map()

  rows.forEach((row) => row.candidate && rowsOf.set(row.candidate, (rowsOf.get(row.candidate) || 0) + 1))
  rows.forEach((row) => {
    row.alsoBestFor = row.candidate ? rowsOf.get(row.candidate) - 1 : 0
  })

  return { rows, unrated }
}

// A scientist's research multiplier, as a result of 'commanders.researchMultiplier': in their own field the bonus counts four times (1.15 -> 1.60), outside it once (production.vue's rule; the docs: changing field cuts the bonus by 75%).
export const researchMultiplier = (scientist, inField) => {
  const bonus = heldBonus(scientist, RESEARCH)

  return ofRule({ rule: MULTIPLIER, value: inField ? 4 * bonus - 3 : bonus, inputs: { present: ['Research bonus', 'research field'] } })
}

// Research projects where an unassigned scientist of the project's field, able to run its labs, would research faster than the holder. A project with no scientist researches at ×1. Projects that cannot be rated go in unrated; a race that starts no research projects gets no suggestions and a reason in skipped.
export const researchSuggestions = (projects, scientists, { noResearch = false } = {}) => {
  if (noResearch === true) {
    return { rows: [], unrated: [], skipped: NO_RESEARCH_WORDS }
  }

  const idle = idleOf(scientists)
  const byId = Object.fromEntries(scientists.map((scientist) => [scientist.CommanderID, scientist]))
  const rows = []
  const unrated = []

  projects.forEach((project) => {
    const label = project.ProjectName || `project ${project.ProjectID}`
    const holder = project.ScientistID ? byId[project.ScientistID] || null : null
    const fieldOf = (scientist) => scientist.ResSpecID === project.ResSpecID
    const currentResult = !project.ScientistID ? ofRule({ rule: MULTIPLIER, value: 1, inputs: { present: ['no scientist'] }, assumptions: ['A project with no scientist researches at ×1'] }) : holder ? researchMultiplier(holder, fieldOf(holder)) : unavailable({ rule: MULTIPLIER, missing: [`the scientist of ${label} (commander ${project.ScientistID}) is not among the serving scientists`] })
    const eligible = []

    idle.forEach((scientist) => {
      const field = fieldOf(scientist)
      const rating = heldBonus(scientist, RESEARCH_ADMINISTRATION)

      if (field && rating >= project.Facilities) {
        eligible.push({ scientist, multiplier: researchMultiplier(scientist, true), labs: rating })
      }
    })

    const best = eligible.sort((a, b) => b.multiplier.value - a.multiplier.value)[0]

    if (!isAvailable(currentResult)) {
      if (best) {
        unrated.push({ project, result: unavailable({ rule: PROJECT, missing: currentResult.inputs.missing }) })
      }
    } else if (best && best.multiplier.value > currentResult.value + EPSILON) {
      rows.push({
        project,
        holder,
        current: currentResult.value,
        currentResult,
        candidate: best.scientist,
        candidateMultiplier: best.multiplier.value,
        candidateResult: best.multiplier,
        candidateLabs: Math.round(best.labs),
        result: combine({ rule: PROJECT, parts: { current: currentResult, candidate: best.multiplier }, compute: ({ current, candidate }) => ({ current, candidate }) }),
      })
    }
  })

  return { rows, unrated, skipped: null }
}

// The assignments an unassigned officer would improve, as a result of 'commanders.bonusSuggestion': the governor, ship, research and light naval rows added (`light` as `ships`, for the light naval ships). `unrated` is the number of assignments left out because they cannot be rated.
export const bonusSuggestionCount = (governors, ships, research, light = { rows: [], unrated: [] }) => {
  const unknown = governors.unrated.length + ships.unrated.length + research.unrated.length + light.unrated.length
  const value = governors.rows.length + ships.rows.length + research.rows.length + light.rows.length

  return { value, unknown, result: countOf({ rule: SUGGESTIONS, value, unknown, missing: `the values needed to rate ${unknown} ${unknown === 1 ? 'assignment' : 'assignments'}`, units: 'assignments' }) }
}

export const killsResult = (person) => ofRule({ rule: KILLS, value: person.KillTonnageMilitary + person.KillTonnageCommercial, inputs: { present: ['KillTonnageMilitary', 'KillTonnageCommercial'] } })

// A commander with no award rows holds no medals.
export const medalsResult = (person) => ofRule({ rule: MEDALS, value: person.MedalCount ?? 0, inputs: { present: [person.MedalCount == null ? 'no award rows' : 'NumAwarded'] } })

// A commander's age in whole years, as a result of 'commanders.age': graduation age plus elapsed career years rounded down. `untilName` names the end time.
export const ageResult = (person, until, untilName = 'the game time') => {
  return isKnownNumber(person.GraduationAge) ? ofRule({ rule: AGE, value: person.GraduationAge + Math.floor((until - person.CareerStart) / SECONDS_PER_YEAR), inputs: { present: ['graduation age', 'CareerStart', untilName] } }) : unavailable({ rule: AGE, missing: [`the graduation age of ${person.Name}`] })
}

// A bound of the age range as a number, or null when it is off: a field left empty, text that is not a number and a negative figure are no bound.
export const ageBound = (value) => {
  const number = typeof value === 'string' && value.trim() === '' ? NaN : Number(value)

  return value !== null && value !== undefined && Number.isFinite(number) && number >= 0 ? number : null
}

// The posts and ranks the commanders of one type hold, as the choices of the roster's filters: `posts` are { value (CommandType), text } by post, `ranks` { value (RankLevel), text } by level. A missing rank adds no rank choice.
export const rosterChoices = (people) => {
  const posts = new Map()
  const ranks = new Map()

  people.forEach((person) => {
    if (!posts.has(person.CommandType)) {
      posts.set(person.CommandType, POSTS[person.CommandType] || `Post ${person.CommandType}`)
    }

    if (isKnownNumber(person.RankLevel) && !ranks.has(person.RankLevel)) {
      ranks.set(person.RankLevel, person.RankName || person.RankAbbrev || `Rank ${person.RankLevel}`)
    }
  })

  return {
    posts: Array.from(posts.entries()).map(([value, text]) => ({ value, text })).sort((a, b) => a.value - b.value),
    ranks: Array.from(ranks.entries()).map(([value, text]) => ({ value, text })).sort((a, b) => b.value - a.value),
  }
}

// The commanders of the roster that pass its filters. `people` are the commanders of the chosen type; the filters are the search over names and assignments, the unassigned-only switch, the research field (scientists), a bonus held, the post (CommandType), the rank (RankLevel) and the age range (both bounds inclusive, on the age as the roster shows it in whole years). A filter that is off passes everyone.
// A commander whose value is not stored for an active filter (no rank, an age that cannot be worked out) is neither inside nor outside it: left out of the rows and counted, never read as 0 or as another post. Gives { kept: [{ person, age }] (age the result of `ageResult`), notRated: { rank, age } }. A commander who falls outside another filter on a stored value is not counted: `notRated` is of those who would otherwise show.
export const rosterFilter = (people, { search = '', unassignedOnly = false, fieldId = null, typeId = null, bonusId = null, post = null, rank = null, ageMin = null, ageMax = null }) => {
  const text = (search || '').toLowerCase()
  const low = ageBound(ageMin)
  const high = ageBound(ageMax)
  const notRated = { rank: 0, age: 0 }
  const kept = []

  people.forEach((person) => {
    if ((unassignedOnly && person.CommandType !== 0) || (fieldId !== null && typeId === 3 && person.ResSpecID !== fieldId) || (text && !`${person.Name} ${person.AssignmentName || ''}`.toLowerCase().includes(text)) || (bonusId !== null && person.bonuses[bonusId] === undefined)) {
      return
    }

    const age = ageResult(person, person.GameTime)
    const value = isAvailable(age) ? age.value : null
    const verdicts = {
      post: post === null || person.CommandType === post,
      rank: rank === null ? true : isKnownNumber(person.RankLevel) ? person.RankLevel === rank : null,
      age: low === null && high === null ? true : value === null ? null : (low === null || value >= low) && (high === null || value <= high),
    }

    if (Object.values(verdicts).includes(false)) {
      return
    }

    if (Object.values(verdicts).includes(null)) {
      Object.keys(verdicts).filter((name) => verdicts[name] === null).forEach((name) => notRated[name]++)

      return
    }

    kept.push({ person, age })
  })

  return { kept, notRated }
}

// The store holds a start year of 0 until the clock is read.
export const recordDate = (startYear, seconds) => {
  return isKnownNumber(startYear) && startYear > 0 ? ofRule({ rule: RECORD_DATE, value: gameTime(startYear, seconds).format('YYYY-MM-DD'), inputs: { present: ['the time of the record', 'the game\'s start year'] } }) : unavailable({ rule: RECORD_DATE, missing: ['the game\'s start year'] })
}

// The former-commander group counts, each a result of 'commanders.groupCount': `former` rows carry their `kind` ('prisoner', 'retired' or 'dead'), `held` is the alien prisoners the race holds.
export const formerGroupCounts = (former, held) => {
  const counts = { prisoner: 0, retired: 0, dead: 0 }

  former.forEach((person) => counts[person.kind]++)

  const own = (kind) => ofRule({ rule: GROUP, value: counts[kind], units: 'commanders' })

  return { prisoner: own('prisoner'), retired: own('retired'), dead: own('dead'), held: ofRule({ rule: GROUP, value: held.length, units: 'commanders' }) }
}
