// The forecast of the race's ruins and ancient constructs, as the Survey Progress page shows it: for each known ruin and each construct on a colony body, the formations of the race at work there, the chance that the next construction cycle identifies the ruin's builders or activates the construct, and the installations a year the construction formations are expected to recover from an identified ruin. Every figure is an estimate from the race's own stored ratings under the game's rules; the game keeps no progress between its rolls, so a long wait brings success no nearer, and a mean wait is no deadline. The artifact reserve of a ruin and the rolls themselves stay hidden. The rules:
// - The game rolls each test once a construction cycle, over the years the cycle spans (y): success when a roll of 1 to 10,000 falls strictly below a threshold T, so the chance is the count of the whole numbers 1 to 10,000 below T over 10,000 (none at T of 1 or less, 9,999 in 10,000 at T = 10,000 and certain above it), with T never rounded first.
// - Identification: one roll for the ruin and the race, T = the summed xenoarchaeology rating of the race's formations at colonies on the body × y × 100.
// - Activation of a construct that is not active: one roll for each colony of the race on the body with xenoarchaeology formations, T = that colony's rating × y × 100; the construct activates when any succeeds.
// - Recovery from an identified ruin with installations left: one roll for each element with a construction rating at a colony on the body whose No ruin recovery is unchecked and whose formation's Do not recover is off, T = the element's morale × its formation commander's Xenoarchaeology bonus × 500 × y × units × the class's construction rating × the commander's Production bonus (each bonus 1 without a commander or a bonus); a success recovers one installation.

import { systemBodyName } from './aurora'
import { equal, floor, fromDouble, fromString, less, multiply, toNumber } from './decimal'
import { columnsOf, gaps } from './mine-bootstrap-data'
import { ofRule, registerRule, unavailable } from './provenance'
import { XENOARCHAEOLOGY_BONUS } from './xenoarchaeology'

const VERSIONS = ['3.3.x']
export const SECONDS_PER_YEAR = 31536000
// The sides of the game's roll.
const ROLL = 10000
// FCT_Commander.CommandType of a commander who serves in a ground formation.
const GROUND_POST = 5
// FCT_CommanderBonuses.BonusID of the Production bonus, which a recovery reads with the Xenoarchaeology bonus.
export const PRODUCTION_BONUS = 5

const CYCLE_ASSUMPTION = 'The construction cycle is taken at the game\'s set construction period; a cycle runs at least that long, so the odds a year are at most what is shown.'
const DRIFT_ASSUMPTION = 'Each recovery may raise the element\'s morale and its commander\'s Xenoarchaeology bonus, so the figure is that of the state the save holds now.'

registerRule({
  id: 'ruinForecast.chance',
  versions: VERSIONS,
  units: 'chance',
  verification: 'estimated',
  structure: ['FCT_Game.MinConstructionPeriod', 'FCT_GroundUnitFormationElement.Units', 'DIM_GroundComponentType.Xenoarchaeology', 'FCT_CommanderBonuses.BonusValue'],
  note: 'The chance that one construction cycle identifies the ruin\'s builders or activates the construct: the count of whole numbers 1 to 10,000 strictly below the threshold, over 10,000, with the threshold the xenoarchaeology rating times the cycle\'s years times 100. Two colonies on one construct each roll, so the chance that either succeeds is 1 less the product of their chances of failing.',
  assumptions: [CYCLE_ASSUMPTION],
})

registerRule({
  id: 'ruinForecast.yearChance',
  versions: VERSIONS,
  units: 'chance',
  verification: 'estimated',
  structure: ['FCT_Game.MinConstructionPeriod'],
  note: 'The chance of at least one success in a year of construction cycles: 1 less the chance of failing a cycle raised to the cycles a year.',
  assumptions: [CYCLE_ASSUMPTION],
})

registerRule({
  id: 'ruinForecast.wait',
  versions: VERSIONS,
  units: 'years',
  verification: 'estimated',
  structure: ['FCT_Game.MinConstructionPeriod'],
  note: 'The mean wait for the first success: the cycle\'s length over the chance a cycle. The game keeps no progress between its rolls, so a wait already spent brings success no nearer.',
  assumptions: [CYCLE_ASSUMPTION],
})

registerRule({
  id: 'ruinForecast.digRate',
  versions: VERSIONS,
  units: 'installations/year',
  verification: 'estimated',
  structure: ['FCT_GroundUnitFormationElement.Units, Morale', 'FCT_GroundUnitClass.ConstructionRating', 'FCT_GroundUnitFormation.DoNotRecover', 'FCT_Population.NoRuinRecovery', 'FCT_CommanderBonuses.BonusValue', 'FCT_Game.MinConstructionPeriod'],
  note: 'The installations a year the construction elements are expected to recover: the sum of each element\'s chance a cycle (morale × the commander\'s Xenoarchaeology bonus × 500 × the cycle\'s years × units × construction rating × the commander\'s Production bonus, against a roll of 1 to 10,000), at most one installation each a cycle, times the cycles a year.',
  assumptions: [CYCLE_ASSUMPTION, DRIFT_ASSUMPTION],
})

registerRule({
  id: 'ruinForecast.digTime',
  versions: VERSIONS,
  units: 'years',
  verification: 'estimated',
  structure: ['FCT_SystemBody.AbandonedFactories'],
  note: 'The expected time to recover the installations left: the installations left over the installations expected a year. An expectation at today\'s formations, never a date.',
  assumptions: [CYCLE_ASSUMPTION, DRIFT_ASSUMPTION],
})

const isNumber = (value) => typeof value === 'number' && Number.isFinite(value)
const ONE = fromString('1')
const FIVE_HUNDRED = fromString('500')
const LIMIT = fromString(String(ROLL))

// The chance of a roll of 1 to 10,000 falling strictly below `threshold`, a number or an exact decimal: the count of the whole numbers below it over 10,000. Null when the threshold is not known.
export const rollChance = (threshold) => {
  if (threshold === null || threshold === undefined || (typeof threshold === 'number' && !Number.isFinite(threshold))) {
    return null
  }

  const exact = typeof threshold === 'number' ? fromDouble(threshold) : threshold

  if (!less(ONE, exact)) {
    return 0
  }

  if (less(LIMIT, exact)) {
    return 1
  }

  const whole = floor(exact)
  const above = equal(whole, exact) ? toNumber(whole) : toNumber(whole) + 1

  return (above - 1) / ROLL
}

// The chance that at least one of several rolls succeeds: 1 - Π(1 - p). Null when a chance is not known.
export const anyChance = (chances) => (chances.includes(null) ? null : 1 - chances.reduce((fail, chance) => fail * (1 - chance), 1))

// The threshold of identification or activation: the rating × the cycle's years × 100, in the game's order and floating point.
export const surveyThreshold = (rating, years) => (isNumber(rating) && isNumber(years) ? rating * years * 100 : null)

// The threshold of an element's recovery roll, worked in the game's exact decimal type: morale × Xenoarchaeology bonus × 500 × years × (units × construction rating × Production bonus). Null when an input is not known.
export const digThreshold = ({ morale, xeno, years, units, rating, production }) => {
  if (![morale, xeno, years, units, rating, production].every(isNumber)) {
    return null
  }

  const construction = multiply(multiply(fromDouble(units), fromDouble(rating)), fromDouble(production))

  return multiply(multiply(multiply(multiply(fromDouble(morale), fromDouble(xeno)), FIVE_HUNDRED), fromDouble(years)), construction)
}

// The odds of a chance a cycle over a year and the mean wait, as provenance results: { cycle, year, wait }; `chance` null leaves them unknown with `missing` named. `cyclesPerYear` is the year over the cycle's length.
export const oddsOf = (chance, cycleYears, missing = []) => {
  if (chance === null || !isNumber(cycleYears)) {
    const named = missing.length ? missing : ['the game\'s construction period']

    return { cycle: unavailable({ rule: 'ruinForecast.chance', missing: named }), year: unavailable({ rule: 'ruinForecast.yearChance', missing: named }), wait: unavailable({ rule: 'ruinForecast.wait', missing: named }) }
  }

  const present = { present: ['the xenoarchaeology ratings', 'the construction period'] }

  return {
    cycle: ofRule({ rule: 'ruinForecast.chance', value: chance, inputs: present }),
    year: ofRule({ rule: 'ruinForecast.yearChance', value: 1 - (1 - chance) ** (1 / cycleYears), inputs: present }),
    wait: chance > 0 ? ofRule({ rule: 'ruinForecast.wait', value: cycleYears / chance, inputs: present }) : null,
  }
}

// The columns the recovery read needs; a save that lacks one has no dig forecast, and the read says which.
const COLUMNS = {
  FCT_GroundUnitFormation: ['FormationID', 'Name', 'PopulationID', 'GameID', 'RaceID', 'DoNotRecover'],
  FCT_GroundUnitFormationElement: ['FormationID', 'ClassID', 'Units', 'Morale'],
  FCT_GroundUnitClass: ['GroundUnitClassID', 'ConstructionRating'],
  FCT_Commander: ['CommanderID', 'CommandID', 'CommandType', 'GameID', 'RaceID'],
  FCT_CommanderBonuses: ['CommanderID', 'BonusID', 'BonusValue'],
  FCT_Population: ['PopulationID', 'GameID', 'RaceID', 'NoRuinRecovery'],
  FCT_Game: ['GameID', 'MinConstructionPeriod'],
}

// The construction elements of the race's formations at colonies (a class with a construction rating above 0, or none stored), each with its formation's Do not recover, its morale and its commander's Xenoarchaeology and Production bonuses; the race's colonies with their No ruin recovery; and the game's construction period in seconds: { supported: true, elements, colonies, cycleSeconds } or { supported: false, missing }.
export const loadRecoveryElements = async (database, { GameID, RaceID }) => {
  const missing = []

  for (const [table, wanted] of Object.entries(COLUMNS)) {
    missing.push(...gaps(table, await columnsOf(database, table), wanted))
  }

  if (missing.length) {
    return { supported: false, missing }
  }

  const bonus = (id, name) => `(select FCT_CommanderBonuses.BonusValue from FCT_CommanderBonuses where FCT_CommanderBonuses.CommanderID = FCT_Commander.CommanderID and FCT_CommanderBonuses.BonusID = ${id} limit 1) as ${name}`
  const [elements] = await database.query(`select FCT_GroundUnitFormationElement.rowid as RowID, FCT_GroundUnitFormation.FormationID, FCT_GroundUnitFormation.Name as FormationName, FCT_GroundUnitFormation.PopulationID, FCT_GroundUnitFormation.DoNotRecover, FCT_GroundUnitFormationElement.Units, FCT_GroundUnitFormationElement.Morale, FCT_GroundUnitClass.ConstructionRating, case when FCT_Commander.CommanderID is null then 0 else 1 end as HasCommander, ${bonus(XENOARCHAEOLOGY_BONUS, 'XenoBonus')}, ${bonus(PRODUCTION_BONUS, 'ProductionBonus')} from FCT_GroundUnitFormation inner join FCT_GroundUnitFormationElement on FCT_GroundUnitFormationElement.FormationID = FCT_GroundUnitFormation.FormationID left join FCT_GroundUnitClass on FCT_GroundUnitClass.GroundUnitClassID = FCT_GroundUnitFormationElement.ClassID left join FCT_Commander on FCT_Commander.CommandID = FCT_GroundUnitFormation.FormationID and FCT_Commander.CommandType = ${GROUND_POST} and FCT_Commander.GameID = FCT_GroundUnitFormation.GameID and FCT_Commander.RaceID = FCT_GroundUnitFormation.RaceID where FCT_GroundUnitFormation.GameID = ${GameID} and FCT_GroundUnitFormation.RaceID = ${RaceID} and FCT_GroundUnitFormation.PopulationID > 0 and (FCT_GroundUnitClass.ConstructionRating > 0 or FCT_GroundUnitClass.ConstructionRating is null) order by FCT_GroundUnitFormation.FormationID, FCT_GroundUnitFormationElement.rowid`)
  const [colonies] = await database.query(`select FCT_Population.PopulationID, FCT_Population.NoRuinRecovery from FCT_Population where FCT_Population.GameID = ${GameID} and FCT_Population.RaceID = ${RaceID}`)
  const [game] = await database.query(`select FCT_Game.MinConstructionPeriod from FCT_Game where FCT_Game.GameID = ${GameID}`)
  const period = game.length ? game[0].MinConstructionPeriod : null

  return { supported: true, elements, colonies: new Map(colonies.map((row) => [row.PopulationID, row.NoRuinRecovery === null || row.NoRuinRecovery === undefined ? null : Number(row.NoRuinRecovery) !== 0])), cycleSeconds: isNumber(period) && period > 0 ? period : null }
}

// The chance a cycle of each construction element of one colony, as { elements: [{ formation, name, construction, chance }], unknown }: an element of a formation whose Do not recover is on adds nothing, and one whose morale, rating or a commander's bonus is not known leaves the colony's figure unknown. `blocked` is the set of commander bonus IDs whose lookup row the save does not confirm: a commanded element then has that bonus unknown.
export const colonyDig = (elements, years, blocked = new Set()) => {
  const out = []
  let unknown = false

  elements.forEach((row) => {
    if (row.DoNotRecover === null || row.DoNotRecover === undefined) {
      unknown = true

      return
    }

    if (Number(row.DoNotRecover) !== 0) {
      return
    }

    const commanded = Number(row.HasCommander) === 1
    const bonusOf = (value, id) => (!commanded ? 1 : blocked.has(id) ? null : value === null || value === undefined ? 1 : isNumber(value) ? value : null)
    const production = bonusOf(row.ProductionBonus, PRODUCTION_BONUS)
    const xeno = bonusOf(row.XenoBonus, XENOARCHAEOLOGY_BONUS)
    const construction = [row.Units, row.ConstructionRating, production].every(isNumber) ? row.Units * row.ConstructionRating * production : null

    if (construction !== null && construction <= 0) {
      return
    }

    const chance = rollChance(digThreshold({ morale: row.Morale, xeno, years, units: row.Units, rating: row.ConstructionRating, production }))

    unknown = unknown || chance === null
    out.push({ formation: row.FormationID, name: row.FormationName ?? null, construction, chance })
  })

  return { elements: out, unknown }
}

const sum = (values) => (values.includes(null) ? null : values.reduce((total, value) => total + value, 0))

// One row per site of the forecast: each known ruin on a body the race has surveyed in a system it knows, and each ancient construct on a body with a colony of the race. `ruins` are the rows of `loadRuinSites` (null when they could not be read), `ledger` the colonies of `xenoLedgerRows` (null when not read), `teams` the colonies' xenoarchaeology teams of `colonyXenoTeams` (null when the formations could not be read), `recovery` the result of `loadRecoveryElements` (null or unsupported leaves the dig unknown) and `blocked` the commander bonus IDs not confirmed. A row is { key, kind: 'ruin' or 'construct', bodyId, name, systemId, systemName, label, state, colonies: [{ id, name, xeno, construction, recovers }], identify, activate, dig, output }, where the parts that do not apply are null.
export const forecastRows = ({ ruins, ledger, teams, recovery, blocked = new Set() }) => {
  const supported = recovery && recovery.supported
  const cycleYears = supported && recovery.cycleSeconds ? recovery.cycleSeconds / SECONDS_PER_YEAR : null
  const cycleMissing = supported ? (cycleYears === null ? ['the game\'s construction period'] : []) : ['the construction elements and the construction period']
  const ratingOf = (id) => (teams === null ? null : teams.has(id) ? teams.get(id).rating : 0)
  const byColony = new Map()

  if (supported) {
    recovery.elements.forEach((row) => byColony.set(row.PopulationID, [...(byColony.get(row.PopulationID) || []), row]))
  }

  const digOf = (id) => (supported && cycleYears !== null ? colonyDig(byColony.get(id) || [], cycleYears, blocked) : null)
  const recoversOf = (id) => (supported ? (recovery.colonies.has(id) ? (recovery.colonies.get(id) === null ? null : !recovery.colonies.get(id)) : null) : null)
  const colonyOf = (id, name) => {
    const dig = digOf(id)

    return { id, name: name || `Colony ${id}`, xeno: ratingOf(id), construction: dig === null ? null : sum(dig.elements.map((element) => element.construction)), recovers: recoversOf(id), dig }
  }

  const rows = []
  const sites = new Map()

  ;(ruins || []).forEach((row) => {
    if (!(row.Surveyed && row.SystemKnown)) {
      return
    }

    const site = sites.get(row.SystemBodyID) || sites.set(row.SystemBodyID, { row, colonies: [] }).get(row.SystemBodyID)

    if (Number.isInteger(row.PopulationID) && row.PopulationID > 0 && !site.colonies.some((colony) => colony.id === row.PopulationID)) {
      site.colonies.push(colonyOf(row.PopulationID, row.PopName))
    }
  })

  sites.forEach(({ row, colonies }, bodyId) => {
    const left = isNumber(row.AbandonedFactories) ? row.AbandonedFactories : null
    const known = Boolean(row.Known)
    const state = !known ? 'found' : left === null ? 'unknown' : left <= 0 ? 'used' : 'identified'
    const rating = sum(colonies.map((colony) => colony.xeno))
    let identify = null
    let dig = null

    if (state === 'found') {
      const missing = [...(rating === null ? ['the xenoarchaeology rating of a formation or the multiplier of its commander'] : []), ...(cycleYears === null ? cycleMissing : [])]
      const usable = rating !== null && cycleYears !== null

      identify = { rating, none: rating === 0, ...oddsOf(usable ? rollChance(surveyThreshold(rating, cycleYears)) : null, cycleYears, missing) }
    }

    if (state === 'found') {
      dig = { waiting: true }
    } else if (state === 'used') {
      dig = { left: 0, nothing: true }
    } else if (state === 'identified') {
      const counted = colonies.filter((colony) => colony.recovers !== false)
      const unknown = !supported || cycleYears === null || counted.some((colony) => colony.recovers === null || colony.dig === null || colony.dig.unknown)
      const elements = counted.flatMap((colony) => (colony.dig ? colony.dig.elements : []))
      const perCycle = unknown ? null : elements.reduce((total, element) => total + element.chance, 0)
      const missing = unknown ? (supported ? ['the morale, construction rating or commander bonus of an element, or a colony\'s No ruin recovery'] : cycleMissing) : []
      const present = { present: ['the construction elements', 'the construction period', 'the installations left'] }
      const perYear = perCycle === null ? unavailable({ rule: 'ruinForecast.digRate', missing }) : ofRule({ rule: 'ruinForecast.digRate', value: perCycle / cycleYears, inputs: present })
      const time = perCycle === null ? unavailable({ rule: 'ruinForecast.digTime', missing }) : perCycle > 0 ? ofRule({ rule: 'ruinForecast.digTime', value: left / (perCycle / cycleYears), inputs: present }) : null

      dig = { left, elements: elements.length, perCycle: perCycle === null ? unavailable({ rule: 'ruinForecast.digRate', missing }) : ofRule({ rule: 'ruinForecast.digRate', value: perCycle, inputs: present }), perYear, time }
    }

    rows.push({ key: `ruin:${bodyId}`, kind: 'ruin', bodyId, name: systemBodyName(row, { Name: row.SystemName }), systemId: row.SystemID ?? null, systemName: row.SystemName ?? null, label: row.Ruin || 'Ruins', builders: known ? row.RuinRaceName ?? null : null, state, colonies, identify, activate: null, dig, output: null })
  })

  const constructs = new Map()

  ;(ledger || []).forEach((colony) => {
    if (!colony.construct) {
      return
    }

    const site = constructs.get(colony.bodyId) || constructs.set(colony.bodyId, { first: colony, colonies: [] }).get(colony.bodyId)

    site.colonies.push(colony)
  })

  constructs.forEach(({ first, colonies }, bodyId) => {
    const { active, field, bonus } = first.construct
    const state = active === true ? 'active' : active === false ? 'inactive' : 'unknown'
    const listed = colonies.map((colony) => ({ ...colonyOf(colony.id, colony.name), xeno: colony.rating }))
    let activate = null
    let output = null

    if (state === 'inactive') {
      const taking = listed.filter((colony) => colony.xeno !== 0)
      const chances = taking.map((colony) => (colony.xeno === null || cycleYears === null ? null : rollChance(surveyThreshold(colony.xeno, cycleYears))))
      const missing = [...(taking.some((colony) => colony.xeno === null) ? ['the xenoarchaeology rating of a formation or the multiplier of its commander'] : []), ...(cycleYears === null ? ['the game\'s construction period'] : [])]

      activate = { none: taking.length === 0, colonies: taking.map((colony, index) => ({ id: colony.id, name: colony.name, rating: colony.xeno, chance: chances[index] })), ...oddsOf(taking.length ? anyChance(chances) : 0, cycleYears, missing) }
    } else if (state === 'active') {
      output = { field, bonus, colonies: colonies.map((colony) => ({ id: colony.id, name: colony.name, constructRate: colony.constructRate })) }
    }

    rows.push({ key: `construct:${bodyId}`, kind: 'construct', bodyId, name: first.bodyName, systemId: first.systemId, systemName: first.systemName, label: 'Ancient construct', builders: null, state, field, bonus, colonies: listed, identify: null, activate, dig: null, output })
  })

  return rows
}
