import { systemBodyName } from './aurora'
import { compare, fromDouble, subtract, toNumber } from './decimal'
import { roundToDecimal } from './math'
import { loadOrbitalCensus } from './orbital-census'
import { unavailable, valueOrNull } from './provenance'

// A body the race has surveyed in a system it knows, with what its name needs.
export const surveyedBody = (GameID, RaceID) => `inner join FCT_RaceSysSurvey on FCT_RaceSysSurvey.SystemID = FCT_SystemBody.SystemID and FCT_RaceSysSurvey.GameID = ${GameID} and FCT_RaceSysSurvey.RaceID = ${RaceID}
inner join FCT_SystemBodySurveys on FCT_SystemBodySurveys.SystemBodyID = FCT_SystemBody.SystemBodyID and FCT_SystemBodySurveys.GameID = ${GameID} and FCT_SystemBodySurveys.RaceID = ${RaceID}
left join FCT_Star on FCT_Star.StarID = FCT_SystemBody.StarID and FCT_Star.GameID = ${GameID}
left join FCT_SystemBodyName on FCT_SystemBodyName.SystemBodyID = FCT_SystemBody.SystemBodyID and FCT_SystemBodyName.GameID = ${GameID} and FCT_SystemBodyName.RaceID = ${RaceID}`

export const BODY_COLUMNS = 'FCT_SystemBody.SystemID, FCT_SystemBody.SystemBodyID, FCT_SystemBody.BodyClass, FCT_SystemBody.PlanetNumber, FCT_SystemBody.OrbitNumber, FCT_Star.ComponentNumber, FCT_SystemBodyName.Name as SystemBodyName'

const MILLION = fromDouble(1)

// The census can settle the threshold even if the exact number of people is unknown.
const settlement = (row, census) => {
  const knownOwner = census?.raceMatches === true
  const total = knownOwner && census.totalPopulation
  const exact = total && compare(total.lo, total.hi) === 0
  const gate = census ? valueOrNull(census.millionEligible) : null
  const eligible = knownOwner || gate === false ? gate : null

  return {
    id: row.PopulationID,
    name: knownOwner ? row.PopName : null,
    population: exact ? toNumber(total.lo) : null,
    gap: eligible === true ? 0 : exact ? toNumber(subtract(MILLION, total.lo)) : null,
    eligible,
    result: knownOwner ? census.millionEligible : unavailable({ rule: 'population.orbitalCensus', missing: [census ? 'the race of a colony on the construct\'s body' : 'the population of a colony on the construct\'s body'] }),
  }
}

// A completed xenoarchaeological survey activates the site globally. The separate racial field bonus counts qualifying colonies one at a time.
export const loadConstructChecklist = async (database, { GameID, RaceID }) => {
  const [rows] = await database.query(`select distinct ${BODY_COLUMNS}, FCT_RaceSysSurvey.Name as SystemName, FCT_AncientConstruct.AncientConstructID, FCT_AncientConstruct.Active,
case when FCT_AncientConstruct.Active = 1 then FCT_AncientConstruct.ResearchBonus end as ResearchBonus,
DIM_ResearchField.FieldName, FCT_Population.PopulationID, FCT_Population.PopName
from FCT_AncientConstruct
inner join FCT_SystemBody on FCT_SystemBody.SystemBodyID = FCT_AncientConstruct.SystemBodyID and FCT_SystemBody.GameID = FCT_AncientConstruct.GameID
${surveyedBody(GameID, RaceID)}
left join DIM_ResearchField on DIM_ResearchField.ResearchFieldID = FCT_AncientConstruct.ResearchField and FCT_AncientConstruct.Active = 1
left join FCT_Population on FCT_Population.SystemBodyID = FCT_SystemBody.SystemBodyID and FCT_Population.GameID = ${GameID} and (FCT_Population.RaceID = ${RaceID} or FCT_Population.RaceID is null)
where FCT_AncientConstruct.GameID = ${GameID}
order by FCT_AncientConstruct.AncientConstructID, FCT_Population.PopulationID`)
  const populations = rows.some((row) => row.PopulationID !== null) ? await loadOrbitalCensus(database, { GameID, RaceID }) : null
  const sites = new Map()

  for (const row of rows) {
    const id = row.AncientConstructID
    if (!sites.has(id)) {
      const active = row.Active === 1 ? true : row.Active === 0 ? false : null
      const bonus = active && Number.isFinite(row.ResearchBonus) ? row.ResearchBonus : null
      const { SystemBodyID, SystemBodyName, SystemName, BodyClass, ComponentNumber, PlanetNumber, OrbitNumber } = row
      const location = { SystemBodyID, SystemBodyName, SystemName, BodyClass, ComponentNumber, PlanetNumber, OrbitNumber }

      sites.set(id, {
        id,
        systemId: row.SystemID,
        location,
        body: systemBodyName(location),
        active,
        field: active && row.FieldName ? row.FieldName : null,
        bonus,
        racialPercent: bonus === null ? null : roundToDecimal((bonus - 1) * 10, 6),
        colonies: [],
      })
    }
    if (row.PopulationID !== null) {
      sites.get(id).colonies.push(settlement(row, populations.get(row.PopulationID)))
    }
  }

  return [...sites.values()]
}
