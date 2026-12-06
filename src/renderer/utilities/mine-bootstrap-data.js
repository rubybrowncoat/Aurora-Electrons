// The reads behind the mine bootstrap comparison (utilities/mine-bootstrap.js): the mine types a race can build, the colonies that could build or receive them, the race's freighter and troop classes, the projects that hold a colony's construction capacity, and the ground formations with their commanders.

import { loadConstructionFormations, loadTroopBays } from './ground-formations'
import { loadJumpPoints } from './jump-graph'
import { MINERALS } from './minerals'
import { failureWords } from './provenance'
import { JUMP_DRIVE_COLUMNS } from './transport'

// DIM_ComponentType: Cargo Shuttle Bay.
const CARGO_SHUTTLE_BAY = 14

// The cargo handling of a class and of a colony as the Hauling Planner reads them (`CLASS_SHUTTLE_STRENGTH_COLUMNS`, `SHUTTLE_SERVICE_COLUMNS` of utilities/transport.js), except that a figure is zero only when no row contributes to it: a bay whose count or strength is null, or a service installation whose amount or value is null, leaves the sum unknown (null) instead of counting as nothing. The shared columns keep their output for the pages that read them.
const BAYS = `from FCT_ClassComponent inner join FCT_ShipDesignComponents on FCT_ShipDesignComponents.SDComponentID = FCT_ClassComponent.ComponentID where FCT_ClassComponent.ClassID = FCT_ShipClass.ShipClassID and FCT_ShipDesignComponents.ComponentTypeID = ${CARGO_SHUTTLE_BAY}`
const KNOWN_SHUTTLE_STRENGTH = `case when exists (select 1 ${BAYS} and (FCT_ClassComponent.NumComponent is null or FCT_ShipDesignComponents.ComponentValue is null)) then null else coalesce((select sum(FCT_ClassComponent.NumComponent * FCT_ShipDesignComponents.ComponentValue) ${BAYS}), 0) end as ShuttleStrength`
const KNOWN_SERVICE_COLUMNS = 'case when VIR_Service.PopID is null then 0 else VIR_Service.ShuttleCapacity end as ShuttleCapacity, VIR_Service.ServiceNames'
const knownServiceJoin = (gameId, populationColumn) => `left join (select FCT_PopulationInstallations.PopID, case when count(*) > count(DIM_PlanetaryInstallation.CargoShuttleValue * FCT_PopulationInstallations.Amount) then null else sum(DIM_PlanetaryInstallation.CargoShuttleValue * FCT_PopulationInstallations.Amount) end as ShuttleCapacity, group_concat(DIM_PlanetaryInstallation.Name, ', ') as ServiceNames from FCT_PopulationInstallations inner join DIM_PlanetaryInstallation on DIM_PlanetaryInstallation.PlanetaryInstallationID = FCT_PopulationInstallations.PlanetaryInstallationID where FCT_PopulationInstallations.GameID = ${gameId} and (FCT_PopulationInstallations.Amount is null or FCT_PopulationInstallations.Amount > 0) and (DIM_PlanetaryInstallation.CargoShuttleValue is null or DIM_PlanetaryInstallation.CargoShuttleValue > 0) group by FCT_PopulationInstallations.PopID) as VIR_Service on VIR_Service.PopID = ${populationColumn}`

export { KNOWN_SERVICE_COLUMNS, knownServiceJoin }

// Whether a stored flag is set: null when the save does not say, never false.
const isSet = (value) => (value === null || value === undefined ? null : Number(value) !== 0)

// The installation types that mine and that the race can build, as [{ PlanetaryInstallationID, Name, Cost, CargoPoints, Workers, recipe: { [mineralId]: tonnes }, eligibility: [text] }]. A type needs a mining value above 0. One the save says is not buildable, is civilian or needs a technology the race lacks is left out. A flag the save does not say is unknown, never permission: the type stays listed and its `eligibility` names what is not said, so every figure of it is unavailable.
export const loadMineTypes = async (database, { GameID, RaceID }) => {
  const minerals = MINERALS.map((mineral) => `DIM_PlanetaryInstallation.${mineral.name} as Recipe${mineral.id}`).join(', ')
  const researched = `case when DIM_PlanetaryInstallation.RequiredTechID is null then null when DIM_PlanetaryInstallation.RequiredTechID = 0 then 1 when DIM_PlanetaryInstallation.RequiredTechID in (select FCT_RaceTech.TechID from FCT_RaceTech where FCT_RaceTech.GameID = ${GameID} and FCT_RaceTech.RaceID = ${RaceID}) then 1 else 0 end`
  const [rows] = await database.query(`select DIM_PlanetaryInstallation.PlanetaryInstallationID, DIM_PlanetaryInstallation.Name, DIM_PlanetaryInstallation.Cost, DIM_PlanetaryInstallation.CargoPoints, DIM_PlanetaryInstallation.Workers, DIM_PlanetaryInstallation.NoBuild, DIM_PlanetaryInstallation.CivilianInstallation, ${researched} as Researched, ${minerals} from DIM_PlanetaryInstallation where DIM_PlanetaryInstallation.MiningProductionValue > 0 order by DIM_PlanetaryInstallation.Name`)

  return rows.map((row) => {
    const verdicts = [
      { text: 'whether the installation is barred from building', blocks: isSet(row.NoBuild) },
      { text: 'whether the installation is a civilian one', blocks: isSet(row.CivilianInstallation) },
      { text: 'the race\'s technology for the installation', blocks: row.Researched === null || row.Researched === undefined ? null : Number(row.Researched) === 0 },
    ]

    return { row, verdicts }
  }).filter(({ verdicts }) => !verdicts.some((verdict) => verdict.blocks === true)).map(({ row, verdicts }) => ({ PlanetaryInstallationID: row.PlanetaryInstallationID, Name: row.Name, Cost: row.Cost, CargoPoints: row.CargoPoints, Workers: row.Workers, recipe: MINERALS.some((mineral) => row[`Recipe${mineral.id}`] === null || row[`Recipe${mineral.id}`] === undefined) ? null : Object.fromEntries(MINERALS.map((mineral) => [mineral.id, row[`Recipe${mineral.id}`]])), eligibility: verdicts.filter((verdict) => verdict.blocks === null).map((verdict) => `whether ${row.Name} can be built (${verdict.text})`) }))
}

// The race's colonies with their place, what serves their cargo handling and their mineral stock, as [{ PopulationID, PopName, SystemID, Xcor, Ycor, ShuttleCapacity, ServiceNames, stock: { [mineralId]: tonnes } | null }]. A colony whose body has no position is left out.
export const loadBootstrapColonies = async (database, { GameID, RaceID }) => {
  const stock = MINERALS.map((mineral) => `FCT_Population.${mineral.name} as Stock${mineral.id}`).join(', ')
  const [rows] = await database.query(`select FCT_Population.PopulationID, FCT_Population.PopName, FCT_Population.SystemID, FCT_SystemBody.Xcor, FCT_SystemBody.Ycor, ${KNOWN_SERVICE_COLUMNS}, ${stock} from FCT_Population inner join FCT_SystemBody on FCT_SystemBody.SystemBodyID = FCT_Population.SystemBodyID ${knownServiceJoin(GameID, 'FCT_Population.PopulationID')} where FCT_Population.GameID = ${GameID} and FCT_Population.RaceID = ${RaceID}`)

  return rows.map((row) => ({ PopulationID: row.PopulationID, PopName: row.PopName, SystemID: row.SystemID, Xcor: row.Xcor, Ycor: row.Ycor, ShuttleCapacity: row.ShuttleCapacity, ServiceNames: row.ServiceNames, stock: MINERALS.every((mineral) => row[`Stock${mineral.id}`] === null || row[`Stock${mineral.id}`] === undefined) ? null : Object.fromEntries(MINERALS.map((mineral) => [mineral.id, row[`Stock${mineral.id}`]])) }))
}

// The industrial projects of the race's colonies with the fields that say what share of a colony's capacity each holds (`industryUsage`): the colony, production type, share, queue place and pause flag.
export const loadBootstrapProjects = async (database, { GameID, RaceID }) => {
  const [rows] = await database.query(`select FCT_IndustrialProjects.PopulationID, FCT_IndustrialProjects.ProductionType, FCT_IndustrialProjects.Percentage, FCT_IndustrialProjects.Queue, FCT_IndustrialProjects.Pause as Paused, FCT_IndustrialProjects.Description as Name from FCT_IndustrialProjects where FCT_IndustrialProjects.PopulationID in (select FCT_Population.PopulationID from FCT_Population where FCT_Population.GameID = ${GameID} and FCT_Population.RaceID = ${RaceID})`)

  return rows
}

// The race's freighter classes with ships, cargo handling and jump drives, and the troop lift of its ships.
export const loadBootstrapFreight = async (database, { GameID, RaceID }) => {
  const [freighters] = await database.query(`select FCT_ShipClass.ShipClassID, FCT_ShipClass.ClassName, FCT_ShipClass.CargoCapacity, FCT_ShipClass.MaxSpeed, FCT_ShipClass.ColonistCapacity, FCT_ShipClass.Size, FCT_ShipClass.EnginePower, FCT_ShipClass.FuelEfficiency, FCT_ShipClass.FuelCapacity, FCT_ShipClass.MilitaryEngines, FCT_ShipClass.Crew as ClassCrew, FCT_ShipClass.EnginePower * FCT_ShipClass.FuelEfficiency as FuelPerHour, ${KNOWN_SHUTTLE_STRENGTH}, ${JUMP_DRIVE_COLUMNS}, count(FCT_Ship.ShipID) as Ships from FCT_ShipClass inner join FCT_Ship on FCT_Ship.ShipClassID = FCT_ShipClass.ShipClassID and FCT_Ship.ShippingLineID = 0 where FCT_ShipClass.GameID = ${GameID} and FCT_ShipClass.RaceID = ${RaceID} and FCT_ShipClass.CargoCapacity > 0 and FCT_ShipClass.MaxSpeed > 1 group by FCT_ShipClass.ShipClassID order by Ships desc`)

  const troops = await loadTroopBays(database, { GameID, RaceID })

  return { freighters, troops }
}

// The race's cargo shuttle technology, which speeds every load and unload. Null when the race row has none: the loading strength is then unknown, not 1.
export const loadShuttleTechnology = async (database, { RaceID }) => {
  const [[row]] = await database.query(`select FCT_Race.CargoShuttleLoadModifier from FCT_Race where FCT_Race.RaceID = ${RaceID}`)

  return row && row.CargoShuttleLoadModifier > 0 ? row.CargoShuttleLoadModifier : null
}

export const NO_BOOTSTRAP_SOURCES = Object.freeze({ types: [], colonies: [], projects: [], freighters: [], troops: null, ground: Object.freeze({ gaps: [], formations: [] }), jumpPoints: [], shuttleTechnology: null, problems: [] })

// The reads a route rests on, by source: what a failed read of the source leaves unknown.
const SOURCE_NAMES = { types: 'the mine types', colonies: 'the colonies\' places and stock', projects: 'the running projects', freight: 'the freighter and troop ship classes', ground: 'the ground formations', jumps: 'the charted jump points', handling: 'the cargo shuttle technology' }

// Everything the comparison reads, in one pass: { types, colonies, projects, freighters, troops, ground, jumpPoints, shuttleTechnology, problems }. Each source is read on its own: a read that fails leaves its own part empty and is named in `problems` ([{ source, retry, text }]) while the other sources stay, so a route that does not rest on it still stands. `retry` marks a read that failed, which a later read may make.
export const loadBootstrapSources = async (database, { GameID, RaceID }) => {
  const problems = []
  const attempt = async (source, read, fallback) => {
    try {
      return await read()
    } catch (error) {
      problems.push({ source, retry: true, text: `${SOURCE_NAMES[source]} could not be read (${failureWords(error)})` })

      return fallback
    }
  }
  const [types, colonies, projects, freight, ground, jumpPoints, shuttleTechnology] = await Promise.all([
    attempt('types', () => loadMineTypes(database, { GameID, RaceID }), []),
    attempt('colonies', () => loadBootstrapColonies(database, { GameID, RaceID }), []),
    attempt('projects', () => loadBootstrapProjects(database, { GameID, RaceID }), []),
    attempt('freight', () => loadBootstrapFreight(database, { GameID, RaceID }), { freighters: [], troops: null }),
    attempt('ground', async () => ({ formations: await loadConstructionFormations(database, { GameID, RaceID }), gaps: [] }), { gaps: [SOURCE_NAMES.ground], formations: [] }),
    attempt('jumps', () => loadJumpPoints(database, { GameID, RaceID }), []),
    attempt('handling', () => loadShuttleTechnology(database, { RaceID }), null),
  ])

  return { types, colonies, projects, freighters: freight.freighters, troops: freight.troops, ground, jumpPoints, shuttleTechnology, problems }
}
