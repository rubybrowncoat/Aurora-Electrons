import { STATED_FORMULA_VERSION } from './capabilities'
import { currentRequirement, growthBeforeCrowding, shortfallCost } from './colonies'
import { isUnlearnt, ofRule, registerRule, ruleSupports, sumResults, unavailable, unlearnt } from './provenance'

const TOTAL = 'emigration.pressure'
const VERSIONS = ['3.3.x']
const POINTS = 'percentage points'

const termRule = (name, structure, note) => {
  const id = `emigration.${name}`

  registerRule({ id, versions: VERSIONS, units: POINTS, verification: 'estimated', structure, note })

  return id
}

const START = termRule('start', ['the colony cost rule'], 'The starting pressure is two points plus the current colony cost. The Economics window uses the highest cost over the orbit instead.')
const RADIATION = termRule('radiation', ['FCT_SystemBody.RadiationLevel'], 'Every 50 radiation units add one percentage point.')
const INFRASTRUCTURE = termRule('infrastructure', ['FCT_Population.Population', 'FCT_PopulationInstallations.Amount', 'DIM_PlanetaryInstallation.InfrastructureValue', 'the current colony cost, gravity and species density'], 'The fraction of required infrastructure missing, multiplied by 25 times the current colony cost. Only installations already built count.')
const CAPACITY = termRule('capacity', ['the surface growth and body capacity rules', 'FCT_Population.Population'], 'If growth is positive before crowding, the excess surface population divided by all surface residents on the body adds that many points. The Economics window can reuse a capacity that the save does not record.')
const PROTECTION = termRule('protection', ['FCT_Population.Population, Capital', 'FCT_Race.NPR', 'FCT_Species.Militancy', 'DIM_PopPoliticalStatus.ProtectionRequired', 'FCT_Fleet.CivilianFunction', 'FCT_ShipClass.Commercial', 'FCT_ClassComponent.NumComponent', 'FCT_DamagedComponent.Number', 'FCT_ShipDesignComponents.Weapon, Size, ComponentTypeID'], 'For a player colony above 10 million surface residents outside the capital, divide the unmet fraction of required protection by ten. The Economics window multiplies it by ten instead. Protection counts undamaged weapon size on non-commercial ships in non-civilian fleets in the system, excluding close-in weapon systems and decoy launchers.')

registerRule({ id: TOTAL, versions: VERSIONS, units: '%', verification: 'estimated', structure: ['the five emigration pressure terms'], note: 'Pressure calculated from the saved conditions. Only the combined pressure is stored. The inputs may have changed since the last calculation.' })

// A class or component reference that does not resolve makes that system's protection unknown. Stock components belong to game zero. Damage counts once per ship and component, from the first record.
export const loadPressureSources = async (database, { GameID, RaceID }) => {
  const damage = 'coalesce((select FCT_DamagedComponent.Number from FCT_DamagedComponent where FCT_DamagedComponent.GameID = FCT_Ship.GameID and FCT_DamagedComponent.ShipID = FCT_Ship.ShipID and FCT_DamagedComponent.ComponentID = FCT_ClassComponent.ComponentID order by FCT_DamagedComponent.rowid limit 1), 0)'
  const weapons = `case when FCT_ShipDesignComponents.Weapon = 1 and FCT_ShipDesignComponents.ComponentTypeID not in (51, 71) then (cast(FCT_ClassComponent.NumComponent as integer) - ${damage}) * FCT_ShipDesignComponents.Size else 0 end`
  const fleets = `select FCT_Fleet.SystemID, sum(${weapons}) as Protection, max(case when FCT_ShipClass.ShipClassID is null or (FCT_ClassComponent.ComponentID is not null and FCT_ShipDesignComponents.SDComponentID is null) then 1 else 0 end) as Incomplete from FCT_Fleet inner join FCT_Ship on FCT_Ship.FleetID = FCT_Fleet.FleetID and FCT_Ship.GameID = FCT_Fleet.GameID and FCT_Ship.RaceID = FCT_Fleet.RaceID left join FCT_ShipClass on FCT_ShipClass.ShipClassID = FCT_Ship.ShipClassID and FCT_ShipClass.GameID = FCT_Ship.GameID and FCT_ShipClass.RaceID = FCT_Ship.RaceID left join FCT_ClassComponent on FCT_ClassComponent.ClassID = FCT_ShipClass.ShipClassID and FCT_ClassComponent.GameID = FCT_ShipClass.GameID and FCT_ShipClass.Commercial = 0 left join FCT_ShipDesignComponents on FCT_ShipDesignComponents.SDComponentID = FCT_ClassComponent.ComponentID and FCT_ShipDesignComponents.GameID in (0, ${GameID}) where FCT_Fleet.GameID = ${GameID} and FCT_Fleet.RaceID = ${RaceID} and FCT_Fleet.CivilianFunction = 0 group by FCT_Fleet.SystemID`
  const incomplete = 'exists (select 1 from FCT_PopulationInstallations left join DIM_PlanetaryInstallation on DIM_PlanetaryInstallation.PlanetaryInstallationID = FCT_PopulationInstallations.PlanetaryInstallationID where FCT_PopulationInstallations.GameID = FCT_Population.GameID and FCT_PopulationInstallations.PopID = FCT_Population.PopulationID and DIM_PlanetaryInstallation.PlanetaryInstallationID is null)'
  const [rows] = await database.query(`select FCT_Population.PopulationID, FCT_Race.NPR, FCT_Race.SpecialNPRID, FCT_Species.Militancy, DIM_PopPoliticalStatus.ProtectionRequired, ${incomplete} as MissingInstallation, case when VIR_Fleet.Incomplete = 1 then null else coalesce(VIR_Fleet.Protection, 0) end as FleetProtection from FCT_Population inner join FCT_Race on FCT_Race.GameID = FCT_Population.GameID and FCT_Race.RaceID = FCT_Population.RaceID left join FCT_Species on FCT_Species.SpeciesID = FCT_Population.SpeciesID and FCT_Species.GameID = FCT_Population.GameID left join DIM_PopPoliticalStatus on DIM_PopPoliticalStatus.StatusID = FCT_Population.PoliticalStatus left join (${fleets}) as VIR_Fleet on VIR_Fleet.SystemID = FCT_Population.SystemID where FCT_Population.GameID = ${GameID} and FCT_Population.RaceID = ${RaceID} and FCT_Population.Population > 0`)

  return Object.fromEntries(rows.map((row) => [row.PopulationID, row]))
}

const known = (rule, value, ...present) => ofRule({ rule, value, inputs: { present } })
const missing = (rule, input) => unavailable({ rule, missing: [input] })
const climateGap = (rule, colony) => isUnlearnt(colony.EnvironmentCost) ? unlearnt({ rule, hidden: colony.EnvironmentCost.inputs.hidden }) : missing(rule, 'colony cost')

const protectionTerms = (colony, source) => {
  const { Population, Capital } = colony
  const { NPR, ProtectionRequired, Militancy, FleetProtection } = source
  const exempt = Capital ? 'Capital' : NPR ? 'Non-player race' : Population <= 10 ? 'At most 10 M surface residents' : null

  if (exempt) return { exempt, increment: known(PROTECTION, 0, exempt) }
  if (!Number.isFinite(ProtectionRequired)) return { increment: missing(PROTECTION, 'political status') }
  if (!Number.isFinite(Militancy)) return { increment: missing(PROTECTION, 'species militancy') }

  const required = Population * (Militancy / 100) * ProtectionRequired

  if (required > 0 && !Number.isFinite(FleetProtection)) return { required, increment: missing(PROTECTION, 'a ship class or weapon design') }

  const gap = required > 0 ? Math.max(0, 1 - FleetProtection / required) : 0
  const inputs = ['surface population', 'species militancy', 'political status', 'system fleet protection']

  return { required, increment: known(PROTECTION, gap / 10, ...inputs), economics: known(PROTECTION, gap * 10, ...inputs) }
}

// Only the increment refresh recalculates capacity before testing crowding. Never infer the Economics window's cached capacity from the stored sum.
export const pressureBreakdown = (colony, source, version = STATED_FORMULA_VERSION) => {
  if (!ruleSupports(TOTAL, version)) return { limitation: 'The pressure rules do not cover this save version.' }
  if (!source) return { limitation: 'The colony has no matching pressure inputs.' }
  if (source.SpecialNPRID === 6) return { limitation: 'The Ancients skip the population refresh.' }

  const { Population, CurrentColonyCost: cost, MaximumColonyCost: worst, RadiationLevel: level, Infrastructure, BodyPopulation: census, capacity } = colony
  const start = (value, input) => Number.isFinite(value) ? known(START, value + 2, input) : climateGap(START, colony)
  const radiation = Number.isFinite(level) ? known(RADIATION, level / 50, 'body radiation level') : missing(RADIATION, 'radiation level')
  const built = source.MissingInstallation ? null : Infrastructure
  const requirement = !Number.isFinite(cost) || (cost > 0 && ![colony.LowGravity, colony.PopulationDensityModifier].every(Number.isFinite)) ? null : currentRequirement(colony, Population)
  let infrastructure
  let growth = null

  if (!Number.isFinite(cost)) infrastructure = climateGap(INFRASTRUCTURE, colony)
  else if (requirement === null) infrastructure = missing(INFRASTRUCTURE, 'gravity or species density')
  else if (requirement > 0 && !Number.isFinite(built)) infrastructure = missing(INFRASTRUCTURE, 'built infrastructure')
  else {
    const shortfall = requirement > 0 ? shortfallCost(cost, requirement, built) : 0

    infrastructure = known(INFRASTRUCTURE, shortfall * 25, 'current infrastructure requirement', 'built infrastructure')
    if (Number.isFinite(level) && (shortfall > 0 || cost === -1 || [colony.PopulationGrowthModifier, colony.PopulationGrowthBonus].every(Number.isFinite))) growth = growthBeforeCrowding(colony, Population, shortfall)
  }

  let crowding
  let windowCrowding

  if (growth === null) crowding = isUnlearnt(infrastructure) ? climateGap(CAPACITY, colony) : missing(CAPACITY, 'growth before crowding')
  else if (growth <= 0) crowding = known(CAPACITY, 0, 'non-positive growth before crowding')
  else {
    crowding = [census, capacity].every(Number.isFinite) ? known(CAPACITY, census > capacity ? (census - capacity) / census : 0, 'body surface population', 'species capacity', 'growth before crowding') : missing(CAPACITY, 'body surface population or capacity')
    windowCrowding = missing(CAPACITY, 'the capacity last used in the Economics window')
  }

  const protection = protectionTerms(colony, source)
  const terms = [
    { key: 'start', increment: start(cost, 'current colony cost'), economics: start(worst, 'maximum colony cost') },
    { key: 'radiation', increment: radiation },
    { key: 'infrastructure', increment: infrastructure },
    { key: 'capacity', increment: crowding, economics: windowCrowding },
    { key: 'protection', increment: protection.increment, economics: protection.economics },
  ]
  const total = (column) => sumResults({ rule: TOTAL, results: terms.map((term) => term[column] || term.increment) })

  return { terms, cost, worst, level, built, requirement, growth, census, capacity, protection, fleet: source.FleetProtection, increment: total('increment'), economics: total('economics') }
}
