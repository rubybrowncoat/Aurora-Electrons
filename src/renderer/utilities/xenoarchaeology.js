// The race's xenoarchaeology research by colony, as the Survey Progress page lists it: the alien artifacts a colony holds, what its xenoarchaeology formations turn into research points a year from an active ancient construct and from the artifacts, and the share of the formations the construct leaves for the artifacts. The rules are the game's own:
// - A colony's rating Q is the sum of its stationed formations' xenoarchaeology ratings, each the units times their equipment rating times the formation commander's effective Xenoarchaeology multiplier (utilities/specialist-deployments.js `colonyXenoTeams`).
// - The research factor is the race's research rate over 200, times the radiation factor max(0, 1 - radiation / 10,000) of the colony's body, times the game's research speed over 100.
// - A colony takes part in the study of the construct on its body when its construct priority is set, it holds no artifacts, or the construct is not active. On an active construct it accrues Q times the research factor a year in full (no cap); the whole part of (bonus - 1) × the race's research rate × 20 × the radiation factor × the research speed over 100 is the threshold that fixes the share of the formations left for the artifacts: none when the construct's output is at most the threshold, otherwise 1 - threshold / output. On a construct that is not active the formations try to activate it and leave nothing for the artifacts.
// - Artifact study consumes the artifacts at Q times the share left times 2 times the research factor a year, never more than the colony holds, and accrues the same in research points; the share is worked out afresh each time the game works the study, and a colony whose formations leave nothing is skipped. A technology it gives costs at most 2^(ruin level + 1) × 1,000 research points.
// - An exhausted ruin keeps a hidden reserve of artifacts that construction formations dig out: the reserve is never shown as a figure, only that the site holds one.

import { systemBodyName } from './aurora'
import { floor, fromDouble, fromString, multiply, subtract, toNumber } from './decimal'
import { columnsOf, gaps } from './mine-bootstrap-data'
import { ofRule, registerRule, unavailable } from './provenance'

const VERSIONS = ['3.3.x']
// Research points, and artifacts consumed, a year for each point of rating in artifact study.
export const ARTIFACT_RATE = 2
// The radiation level at which a body's research factor reaches 0.
const RADIATION_LIMIT = 10000
// FCT_CommanderBonuses.BonusID of the Xenoarchaeology bonus.
export const XENOARCHAEOLOGY_BONUS = 16

registerRule({
  id: 'xeno.constructRate',
  versions: VERSIONS,
  units: 'RP/year',
  verification: 'estimated',
  structure: ['FCT_GroundUnitFormationElement.Units', 'DIM_GroundComponentType.Xenoarchaeology', 'FCT_CommanderBonuses.BonusValue', 'FCT_Race.Research', 'FCT_Game.ResearchSpeed', 'FCT_SystemBody.RadiationLevel', 'FCT_AncientConstruct.Active', 'FCT_Population.ConstructPriority, AlienArtifacts'],
  note: 'Research points a year a colony accrues from the active ancient construct on its body: the colony\'s xenoarchaeology rating times the race\'s research rate over 200, the body\'s radiation factor and the game\'s research speed over 100, in full. A colony that holds artifacts with its construct priority off on an active construct studies the artifacts only and accrues nothing from it.',
})

registerRule({
  id: 'xeno.constructThreshold',
  versions: VERSIONS,
  units: 'RP/year',
  verification: 'estimated',
  structure: ['FCT_AncientConstruct.ResearchBonus', 'FCT_Race.Research', 'FCT_Game.ResearchSpeed', 'FCT_SystemBody.RadiationLevel'],
  note: 'The whole part of the construct\'s research bonus less 1, times the race\'s research rate times 20, the body\'s radiation factor and the game\'s research speed over 100: construct output up to it takes all the formations\' time, and only output above it leaves a share for the artifacts.',
})

registerRule({
  id: 'xeno.artifactShare',
  versions: VERSIONS,
  units: '',
  verification: 'estimated',
  structure: ['FCT_AncientConstruct.Active, ResearchBonus', 'FCT_Population.ConstructPriority, AlienArtifacts'],
  note: 'The share of the formations\' time left for the artifacts: all of it with no construct or when the colony does not take part in the construct\'s study, none while the construct is not active or its output is at most the threshold, else 1 less the threshold over the output.',
})

registerRule({
  id: 'xeno.artifactRate',
  versions: VERSIONS,
  units: 'RP/year',
  verification: 'estimated',
  structure: ['FCT_Population.AlienArtifacts', 'FCT_GroundUnitFormationElement.Units', 'DIM_GroundComponentType.Xenoarchaeology', 'FCT_CommanderBonuses.BonusValue', 'FCT_Race.Research', 'FCT_Game.ResearchSpeed', 'FCT_SystemBody.RadiationLevel'],
  note: 'Artifacts studied a year, each worth one research point: the colony\'s xenoarchaeology rating times the share left for the artifacts, times 2 and the research factor. A year never consumes more than the colony holds.',
})

registerRule({
  id: 'xeno.studyTime',
  versions: VERSIONS,
  units: 'years',
  verification: 'estimated',
  structure: ['FCT_Population.AlienArtifacts'],
  note: 'The artifacts held over the artifacts studied a year, at today\'s formations, commanders and construct.',
})

registerRule({
  id: 'xeno.techCap',
  versions: VERSIONS,
  units: 'RP',
  verification: 'confirmed',
  structure: ['FCT_SystemBody.RuinLevel'],
  note: 'The most a technology given by artifact study may cost: 2 raised to the body\'s ruin level plus 1, times 1,000 research points.',
})

// The columns the colony read needs; a save that lacks one has no xenoarchaeology research ledger, and the read says which.
const COLUMNS = {
  FCT_Population: ['PopulationID', 'PopName', 'RaceID', 'GameID', 'SystemID', 'SystemBodyID', 'AlienArtifacts', 'AccruedArtifactPoints', 'AccruedConstructPoints', 'ConstructPriority'],
  FCT_SystemBody: ['SystemBodyID', 'StarID', 'BodyClass', 'PlanetNumber', 'OrbitNumber', 'RadiationLevel', 'RuinLevel', 'RuinID'],
  FCT_Star: ['StarID', 'ComponentNumber'],
  FCT_SystemBodyName: ['SystemBodyID', 'RaceID', 'Name'],
  FCT_RaceSysSurvey: ['SystemID', 'RaceID', 'GameID', 'Name'],
  FCT_AncientConstruct: ['SystemBodyID', 'GameID', 'Active', 'ResearchField', 'ResearchBonus'],
  FCT_SystemBodySurveys: ['SystemBodyID', 'RaceID', 'GameID'],
  DIM_ResearchField: ['ResearchFieldID', 'FieldName'],
  FCT_Race: ['RaceID', 'GameID', 'Research'],
  FCT_Game: ['GameID', 'ResearchSpeed'],
  FCT_GroundUnitFormation: ['PopulationID', 'GameID', 'RaceID'],
}

// The colonies of the race that hold artifacts, research points accrued from artifacts or a construct, a construct on their body or a ground formation, one row each: { supported: true, rows } or { supported: false, missing }. A row holds the colony and its body, the artifact columns, the construct (null columns when there is none), the body's radiation, ruin and ruin level, `Surveyed` (1 when the race has surveyed the body, so knows a ruin on it) and the race's research rate and the game's research speed. The artifact reserve the game keeps on a body is hidden from the race and is not read.
export const loadXenoColonies = async (database, { GameID, RaceID }) => {
  const missing = []

  for (const [table, wanted] of Object.entries(COLUMNS)) {
    missing.push(...gaps(table, await columnsOf(database, table), wanted))
  }

  if (missing.length) {
    return { supported: false, missing }
  }

  const [rows] = await database.query(`select FCT_Population.PopulationID, FCT_Population.PopName, FCT_Population.SystemBodyID, FCT_Population.SystemID, FCT_SystemBody.BodyClass, FCT_SystemBody.PlanetNumber, FCT_SystemBody.OrbitNumber, FCT_Star.ComponentNumber, FCT_SystemBodyName.Name as SystemBodyName, FCT_RaceSysSurvey.Name as SystemName, FCT_Population.AlienArtifacts, FCT_Population.AccruedArtifactPoints, FCT_Population.AccruedConstructPoints, FCT_Population.ConstructPriority, FCT_SystemBody.RadiationLevel, FCT_SystemBody.RuinLevel, FCT_SystemBody.RuinID, case when exists (select 1 from FCT_SystemBodySurveys where FCT_SystemBodySurveys.SystemBodyID = FCT_Population.SystemBodyID and FCT_SystemBodySurveys.RaceID = ${RaceID} and FCT_SystemBodySurveys.GameID = ${GameID}) then 1 else 0 end as Surveyed, FCT_AncientConstruct.SystemBodyID as ConstructBodyID, FCT_AncientConstruct.Active, FCT_AncientConstruct.ResearchField, DIM_ResearchField.FieldName, FCT_AncientConstruct.ResearchBonus, FCT_Race.Research, FCT_Game.ResearchSpeed from FCT_Population inner join FCT_SystemBody on FCT_SystemBody.SystemBodyID = FCT_Population.SystemBodyID inner join FCT_Star on FCT_Star.StarID = FCT_SystemBody.StarID left join FCT_SystemBodyName on FCT_SystemBodyName.SystemBodyID = FCT_SystemBody.SystemBodyID and FCT_SystemBodyName.RaceID = ${RaceID} left join FCT_RaceSysSurvey on FCT_RaceSysSurvey.SystemID = FCT_Population.SystemID and FCT_RaceSysSurvey.RaceID = ${RaceID} and FCT_RaceSysSurvey.GameID = ${GameID} left join FCT_AncientConstruct on FCT_AncientConstruct.SystemBodyID = FCT_Population.SystemBodyID and FCT_AncientConstruct.GameID = ${GameID} left join DIM_ResearchField on DIM_ResearchField.ResearchFieldID = FCT_AncientConstruct.ResearchField left join FCT_Race on FCT_Race.RaceID = FCT_Population.RaceID and FCT_Race.GameID = ${GameID} left join FCT_Game on FCT_Game.GameID = ${GameID} where FCT_Population.GameID = ${GameID} and FCT_Population.RaceID = ${RaceID} and (FCT_Population.AlienArtifacts > 0 or FCT_Population.AccruedArtifactPoints > 0 or FCT_Population.AccruedConstructPoints > 0 or FCT_AncientConstruct.SystemBodyID is not null or FCT_Population.PopulationID in (select FCT_GroundUnitFormation.PopulationID from FCT_GroundUnitFormation where FCT_GroundUnitFormation.GameID = ${GameID} and FCT_GroundUnitFormation.RaceID = ${RaceID})) order by FCT_Population.PopulationID`)

  return { supported: true, rows }
}

const isNumber = (value) => typeof value === 'number' && Number.isFinite(value)
const ONE = fromString('1')
const HUNDREDTH = fromString('0.01')
const TWENTY = fromString('20')
const RADIATION_STEP = fromString('0.0001')

// The radiation factor of a body: max(0, 1 - radiation / 10,000), or null when the radiation is not stored.
export const radiationFactor = (level) => (isNumber(level) ? Math.max(0, 1 - level / RADIATION_LIMIT) : null)

// The research factor of a colony: the race's research rate over 200, times the radiation factor and the research speed over 100, in the game's order; null when an input is not stored.
export const researchFactor = ({ research, radiation, speed }) => {
  const factor = radiationFactor(radiation)

  return isNumber(research) && factor !== null && isNumber(speed) ? research / 200 * factor * (speed / 100) : null
}

// The construct's threshold, worked as the game works it in its exact decimal type and cut to a whole number: (bonus - 1) × research × 20 × radiation factor × speed / 100. Null when an input is not stored.
export const constructThreshold = ({ bonus, research, radiation, speed }) => {
  if (![bonus, research, radiation, speed].every(isNumber)) {
    return null
  }

  const raw = subtract(ONE, multiply(fromDouble(radiation), RADIATION_STEP))
  const factor = raw.m < 0n ? fromString('0') : raw
  const product = multiply(multiply(multiply(subtract(fromDouble(bonus), ONE), multiply(fromDouble(research), TWENTY)), factor), multiply(fromDouble(speed), HUNDREDTH))

  return Math.max(0, toNumber(floor(product)))
}

// The most a technology from artifact study may cost at a ruin level, or null when the level is not stored.
export const techCostCap = (level) => (Number.isInteger(level) ? Math.trunc(2 ** (level + 1)) * 1000 : null)

// Whether a colony takes part in the study of the construct on its body: true, false, or null when the save does not settle it.
export const takesPart = ({ priority, artifacts, active }) => {
  if (priority === 1 || artifacts === 0 || active === false) {
    return true
  }

  return priority === 0 && isNumber(artifacts) && artifacts > 0 && active === true ? false : null
}

// The study of one colony: { constructRate, threshold, share, artifactRate, studyTime, techCap }, each a provenance result. `colony` is { rating (Q, null when not known), artifacts, priority (1, 0 or null), construct (null, or { active: true, false or null, bonus }), research, radiation, speed, ruinLevel }.
export const colonyStudy = (colony) => {
  const { rating, artifacts, priority, construct, research, radiation, speed, ruinLevel } = colony
  const factor = researchFactor({ research, radiation, speed })
  const factorMissing = [!isNumber(research) && 'the race\'s research rate', !isNumber(radiation) && 'the radiation of the body', !isNumber(speed) && 'the game\'s research speed'].filter(Boolean)
  const ratingMissing = rating === null ? ['the xenoarchaeology rating of a formation or the multiplier of its commander'] : []
  const active = construct ? construct.active : null
  const part = construct ? takesPart({ priority, artifacts, active }) : false
  const present = ['the colony\'s formations', 'the research rate', 'the radiation', 'the research speed']

  let constructRate = null
  let threshold = null
  let share

  if (!construct) {
    share = ofRule({ rule: 'xeno.artifactShare', value: 1, inputs: { present: ['no construct on the body'] } })
  } else {
    const bonusMissing = isNumber(construct.bonus) ? [] : ['the construct\'s research bonus']
    const cap = constructThreshold({ bonus: construct.bonus, research, radiation, speed })

    threshold = cap === null ? unavailable({ rule: 'xeno.constructThreshold', missing: [...bonusMissing, ...factorMissing] }) : ofRule({ rule: 'xeno.constructThreshold', value: cap, inputs: { present: ['the construct\'s bonus', 'the research rate', 'the radiation', 'the research speed'] } })

    if (active === null) {
      constructRate = unavailable({ rule: 'xeno.constructRate', missing: ['whether the construct is active'] })
      share = unavailable({ rule: 'xeno.artifactShare', missing: ['whether the construct is active'] })
    } else if (!active) {
      share = ofRule({ rule: 'xeno.artifactShare', value: 0, inputs: { present: ['the construct is not active'] }, assumptions: ['The formations try to activate the construct and leave nothing for the artifacts.'] })
    } else if (part === null) {
      constructRate = unavailable({ rule: 'xeno.constructRate', missing: ['the colony\'s construct priority'] })
      share = unavailable({ rule: 'xeno.artifactShare', missing: ['the colony\'s construct priority'] })
    } else if (!part) {
      constructRate = ofRule({ rule: 'xeno.constructRate', value: 0, inputs: { present: ['the construct priority is off', 'the colony holds artifacts'] }, assumptions: ['The colony studies its artifacts and not the construct.'] })
      share = ofRule({ rule: 'xeno.artifactShare', value: 1, inputs: { present: ['the construct priority is off', 'the colony holds artifacts'] } })
    } else if (rating === null || factor === null) {
      constructRate = unavailable({ rule: 'xeno.constructRate', missing: [...ratingMissing, ...factorMissing] })
      share = unavailable({ rule: 'xeno.artifactShare', missing: [...ratingMissing, ...factorMissing] })
    } else {
      const annual = rating * factor

      constructRate = ofRule({ rule: 'xeno.constructRate', value: annual, inputs: { present } })
      share = cap === null ? unavailable({ rule: 'xeno.artifactShare', missing: [...bonusMissing, ...factorMissing] }) : ofRule({ rule: 'xeno.artifactShare', value: annual <= cap ? 0 : 1 - cap / annual, inputs: { present: ['the construct\'s output', 'the threshold'] } })
    }
  }

  let artifactRate = null
  let studyTime = null

  if (isNumber(artifacts) && artifacts > 0) {
    const shareValue = share.status === 'unavailable' ? null : share.value
    const missing = [...ratingMissing, ...factorMissing, ...(shareValue === null ? share.inputs.missing : [])]

    if (missing.length) {
      artifactRate = unavailable({ rule: 'xeno.artifactRate', missing })
      studyTime = unavailable({ rule: 'xeno.studyTime', missing })
    } else {
      const rate = rating * shareValue * ARTIFACT_RATE * factor

      artifactRate = ofRule({ rule: 'xeno.artifactRate', value: Math.min(rate, artifacts), inputs: { present: [...present, 'the share left for the artifacts', 'the artifacts held'] } })
      studyTime = rate > 0 ? ofRule({ rule: 'xeno.studyTime', value: artifacts / rate, inputs: { present: ['the artifacts held', 'the artifact study rate'] } }) : null
    }
  } else if (!isNumber(artifacts)) {
    artifactRate = unavailable({ rule: 'xeno.artifactRate', missing: ['the artifacts the colony holds'] })
  }

  const cap = techCostCap(ruinLevel)
  const techCap = cap === null ? unavailable({ rule: 'xeno.techCap', missing: ['the ruin level of the body'] }) : ofRule({ rule: 'xeno.techCap', value: cap, inputs: { present: ['the ruin level of the body'] } })

  return { constructRate, threshold, share, artifactRate, studyTime, techCap, takesPart: part }
}

const numberOrNull = (value) => (isNumber(value) ? value : null)
const flagOf = (value) => (value === null || value === undefined ? null : Number(value) !== 0)

// One row per colony of the ledger, from the read's rows (`loadXenoColonies`) and the colonies' xenoarchaeology teams (`colonyXenoTeams`): { id, name, bodyId, bodyName, systemId, systemName, artifacts, accruedArtifacts, accruedConstruct, priority, rating, formations, construct, ...colonyStudy }. A colony is listed when it holds artifacts, has accrued research points or stands on a construct; one with xenoarchaeology formations and none of these has no research to show and is left to the ruin forecast. The tech cost cap is null where the race knows no ruin on the body (none there, or the body not surveyed by the race), as the game shows no ruin level. `teams` null (the formations could not be read) leaves every rating unknown.
export const xenoLedgerRows = (rows, teams) => {
  const seen = new Set()

  return rows.flatMap((row) => {
    if (seen.has(row.PopulationID)) {
      return []
    }

    seen.add(row.PopulationID)

    const artifacts = numberOrNull(row.AlienArtifacts)
    const accruedArtifacts = numberOrNull(row.AccruedArtifactPoints)
    const accruedConstruct = numberOrNull(row.AccruedConstructPoints)
    const construct = row.ConstructBodyID === null || row.ConstructBodyID === undefined ? null : { active: flagOf(row.Active), field: row.FieldName ?? null, bonus: numberOrNull(row.ResearchBonus) }

    if (!(artifacts !== 0 || accruedArtifacts > 0 || accruedConstruct > 0 || construct)) {
      return []
    }

    const team = teams === null ? null : teams.get(row.PopulationID) || { base: 0, rating: 0, formations: [], unknown: [] }
    const rating = team === null ? null : team.rating
    const priority = row.ConstructPriority === null || row.ConstructPriority === undefined ? null : Number(row.ConstructPriority) === 1 ? 1 : 0
    const study = colonyStudy({ rating, artifacts, priority, construct, research: numberOrNull(row.Research), radiation: numberOrNull(row.RadiationLevel), speed: numberOrNull(row.ResearchSpeed), ruinLevel: Number.isInteger(row.RuinLevel) ? row.RuinLevel : null })
    const ruinKnown = row.RuinID > 0 && Number(row.Surveyed) === 1

    return [{ id: row.PopulationID, name: row.PopName || `Colony ${row.PopulationID}`, bodyId: row.SystemBodyID, bodyName: systemBodyName(row, { Name: row.SystemName }), systemId: row.SystemID ?? null, systemName: row.SystemName ?? null, artifacts, accruedArtifacts, accruedConstruct, priority, rating, formations: team ? team.formations.length : null, construct, ...study, techCap: ruinKnown ? study.techCap : null }]
  })
}
