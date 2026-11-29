// Which known systems an Aether Gate monitoring station covers, what a station costs and how far the race is toward the two ruin-only techs that go with it. A figure the save cannot give is unknown, never 0.

import { ofRule, registerRule, unavailable } from './provenance'

const VERSIONS = ['3.3.x']

// DIM_TechType of the two techs: Aether Gate Detection, which the station needs, and Aether Gate Prevention, which stops new gates where a station covers a colony.
const DETECTION_TYPE = 287
const PREVENTION_TYPE = 288

// The mineral columns of an installation's cost, in the game's order.
const MINERALS = ['Duranium', 'Neutronium', 'Corbomite', 'Tritanium', 'Boronide', 'Mercassium', 'Vendarite', 'Sorium', 'Uridium', 'Corundium', 'Gallicite']

const STRUCTURE = ['DIM_PlanetaryInstallation.AetherGateMonitoringValue', 'DIM_PlanetaryInstallation.Cost', ...MINERALS.map((mineral) => `DIM_PlanetaryInstallation.${mineral}`), 'FCT_PopulationInstallations.Amount', 'FCT_Population.SystemID', 'FCT_RaceSysSurvey.SystemID', 'FCT_AetherGates.SystemID']

registerRule({
  id: 'aetherMonitoring.coverage',
  versions: VERSIONS,
  verification: 'confirmed',
  structure: STRUCTURE,
  note: 'A station covers the system it stands in and no other: no range and no list of gates. A system is covered when the monitoring values of the installations of the race\'s colonies there, each times its amount, add up to 1 or more. A system with no colony of the race cannot be covered, and one with colonies and no station is uncovered. Gates of other systems are not seen.',
})

registerRule({
  id: 'aetherMonitoring.techs',
  versions: VERSIONS,
  verification: 'confirmed',
  structure: ['FCT_RaceTech.TechID', 'FCT_PausedResearch.PointsAccumulated', 'FCT_ResearchProject.ResearchPointsRequired', 'FCT_TechSystem.DevelopCost', 'FCT_TechSystem.TechTypeID'],
  note: 'Both techs come from ruins only and cannot be researched from the start. Researched is a saved tech of the race; partial is research points held in a paused project or an active project with points still required below its cost; none is neither. The points counted are those already put in.',
})

const isNumber = (value) => typeof value === 'number' && Number.isFinite(value)

// The station's row (the installation with a monitoring value), the race's colonies with the monitoring they hold, its known systems, the two techs and the race's progress on them, and the gates of the game, read once: { station, colonies, systems, techs, raceTech, paused, projects, gates }.
export const loadAetherMonitoring = async (database, { GameID, RaceID }) => {
  const [[station], [colonies], [systems], [techs], [raceTech], [paused], [projects], [gates]] = await Promise.all([
    database.query(`select PlanetaryInstallationID, Name, Cost, ${MINERALS.join(', ')}, AetherGateMonitoringValue, RequiredTechID from DIM_PlanetaryInstallation where AetherGateMonitoringValue > 0`),
    database.query(`select FCT_Population.PopulationID, FCT_Population.SystemID, coalesce(sum(FCT_PopulationInstallations.Amount * DIM_PlanetaryInstallation.AetherGateMonitoringValue), 0) as Monitoring
from FCT_Population
left join FCT_PopulationInstallations on FCT_PopulationInstallations.PopID = FCT_Population.PopulationID and FCT_PopulationInstallations.GameID = FCT_Population.GameID
left join DIM_PlanetaryInstallation on DIM_PlanetaryInstallation.PlanetaryInstallationID = FCT_PopulationInstallations.PlanetaryInstallationID and DIM_PlanetaryInstallation.AetherGateMonitoringValue > 0
where FCT_Population.GameID = ${GameID} and FCT_Population.RaceID = ${RaceID}
group by FCT_Population.PopulationID, FCT_Population.SystemID`),
    database.query(`select FCT_RaceSysSurvey.SystemID, FCT_RaceSysSurvey.Name from FCT_RaceSysSurvey where FCT_RaceSysSurvey.GameID = ${GameID} and FCT_RaceSysSurvey.RaceID = ${RaceID}`),
    database.query(`select FCT_TechSystem.TechSystemID, FCT_TechSystem.Name, FCT_TechSystem.TechTypeID, FCT_TechSystem.DevelopCost from FCT_TechSystem where FCT_TechSystem.TechTypeID in (${DETECTION_TYPE}, ${PREVENTION_TYPE})`),
    database.query(`select FCT_RaceTech.TechID from FCT_RaceTech where FCT_RaceTech.GameID = ${GameID} and FCT_RaceTech.RaceID = ${RaceID}`),
    database.query(`select FCT_PausedResearch.TechSystemID, FCT_PausedResearch.PointsAccumulated from FCT_PausedResearch where FCT_PausedResearch.GameID = ${GameID} and FCT_PausedResearch.RaceID = ${RaceID}`),
    database.query(`select FCT_ResearchProject.TechID, FCT_ResearchProject.ResearchPointsRequired from FCT_ResearchProject where FCT_ResearchProject.GameID = ${GameID} and FCT_ResearchProject.RaceID = ${RaceID}`),
    database.query(`select FCT_AetherGates.SystemID, count(*) as Gates from FCT_AetherGates where FCT_AetherGates.GameID = ${GameID} group by FCT_AetherGates.SystemID`),
  ])

  return Object.freeze({ station: station[0] || null, colonies: Object.freeze(colonies), systems: Object.freeze(systems), techs: Object.freeze(techs), raceTech: Object.freeze(raceTech), paused: Object.freeze(paused), projects: Object.freeze(projects), gates: Object.freeze(gates) })
}

// The classes of a known system.
export const COVERAGE = Object.freeze({ COVERED: 'covered', UNCOVERED: 'uncovered', NO_COLONY: 'no-colony' })

const ORDER = [COVERAGE.UNCOVERED, COVERAGE.COVERED, COVERAGE.NO_COLONY]

// The state of a tech: 'researched', 'partial' (with the points put in) or 'none'.
export const TECH_STATE = Object.freeze({ RESEARCHED: 'researched', PARTIAL: 'partial', NONE: 'none' })

// The station: its name, cost in build points, the minerals of that cost ([{ mineral, amount }], the columns of its row that are above 0), the monitoring value it adds and the tech that unlocks it. Null where the save has no such installation.
export const stationOf = (facts) => {
  const row = facts && facts.station

  return row ? { id: row.PlanetaryInstallationID, name: row.Name, cost: row.Cost, minerals: MINERALS.filter((mineral) => row[mineral] > 0).map((mineral) => ({ mineral, amount: row[mineral] })), value: row.AetherGateMonitoringValue, techId: row.RequiredTechID } : null
}

// One row for each known system, the uncovered ones first by their colonies (the places a station would help most), then the covered and those with no colony, each in name order: { SystemID, name, coverage, colonies, monitoring, gates, rank }. `gates` is the number of gates the race can see there, which is 0 or more only where the system is covered and unknown (null) elsewhere. Sums over colonies; a colony row the save has more than once counts once.
export const coverageRows = (facts) => {
  if (!facts) {
    return []
  }

  const seen = new Set()
  const bySystem = new Map()

  facts.colonies.forEach((colony) => {
    if (seen.has(colony.PopulationID)) {
      return
    }

    seen.add(colony.PopulationID)

    const kept = bySystem.get(colony.SystemID) || { colonies: 0, monitoring: 0 }

    kept.colonies += 1
    kept.monitoring += colony.Monitoring || 0
    bySystem.set(colony.SystemID, kept)
  })

  const gates = new Map(facts.gates.map((entry) => [entry.SystemID, entry.Gates]))

  return facts.systems.map((system) => {
    const held = bySystem.get(system.SystemID) || { colonies: 0, monitoring: 0 }
    const coverage = held.monitoring >= 1 ? COVERAGE.COVERED : held.colonies > 0 ? COVERAGE.UNCOVERED : COVERAGE.NO_COLONY

    return { SystemID: system.SystemID, name: system.Name, coverage, colonies: held.colonies, monitoring: held.monitoring, gates: coverage === COVERAGE.COVERED ? gates.get(system.SystemID) || 0 : null, rank: ORDER.indexOf(coverage) }
  }).sort((a, b) => a.rank - b.rank || (a.coverage === COVERAGE.UNCOVERED ? b.colonies - a.colonies : 0) || a.name.localeCompare(b.name))
}

// The count of each class of `rows`.
export const coverageCounts = (rows) => Object.fromEntries(Object.values(COVERAGE).map((key) => [key, rows.filter((row) => row.coverage === key).length]))

// The two techs: [{ TechSystemID, name, kind ('detection' or 'prevention'), cost, state, points (put in, for partial) }], detection first. A tech the save does not list is left out; with no row of either the list is empty.
export const techRows = (facts) => {
  if (!facts) {
    return []
  }

  const researched = new Set(facts.raceTech.map((row) => row.TechID))

  return facts.techs.slice().sort((a, b) => a.TechTypeID - b.TechTypeID).map((tech) => {
    const paused = facts.paused.filter((row) => row.TechSystemID === tech.TechSystemID && isNumber(row.PointsAccumulated)).map((row) => row.PointsAccumulated)
    const projects = facts.projects.filter((row) => row.TechID === tech.TechSystemID && isNumber(row.ResearchPointsRequired) && isNumber(tech.DevelopCost) && row.ResearchPointsRequired < tech.DevelopCost).map((row) => tech.DevelopCost - row.ResearchPointsRequired)
    const put = [...paused, ...projects].reduce((best, points) => Math.max(best, points), 0)
    const state = researched.has(tech.TechSystemID) ? TECH_STATE.RESEARCHED : put > 0 ? TECH_STATE.PARTIAL : TECH_STATE.NONE

    return {
      TechSystemID: tech.TechSystemID,
      name: tech.Name,
      kind: tech.TechTypeID === DETECTION_TYPE ? 'detection' : 'prevention',
      cost: tech.DevelopCost,
      state,
      points: state === TECH_STATE.PARTIAL ? put : null,
      result: isNumber(tech.DevelopCost) ? ofRule({ rule: 'aetherMonitoring.techs', value: state, inputs: { present: ['the race\'s saved research'] } }) : unavailable({ rule: 'aetherMonitoring.techs', missing: ['the cost of the tech'] }),
    }
  })
}
