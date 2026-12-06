import { STATED_FORMULA_VERSION } from './capabilities'
import { loadLagrangePoints } from './colonization-data'
import { fleetProfile, loadFleetShips } from './fleet-profile'
import { loadJumpPoints } from './jump-graph'
import { undamagedCount } from './maintenance-pools'
import { columnsOf, selectedColumns } from './mine-bootstrap-data'
import { decodeOrderPolicy, loadOrderContacts, loadOrderShips, loadOrderYards } from './order-explainer'
import { FUEL_PERCENT } from './order-fuel'
import { loadPlannedAvoidSystems } from './safe-routes'
import { colonyEligible, endurance, groupBy, mobileEligible, serviceRoute, surveyDecision, transitCoverage } from './survey-policy'

const rows = async (database, sql, scope) => (await database.query(sql, { replacements: scope }))[0]
const inputNames = ['ship stocks and clocks', 'contacts', 'shipyard tasks', 'sailing profile', 'fleet position and route settings']

export const loadSurveyContext = async (database, scope, policy, queueLength, version) => {
  const { FleetID } = scope
  const fleetColumns = await columnsOf(database, 'FCT_Fleet')
  const reads = await Promise.allSettled([
    loadOrderShips(database, scope),
    loadOrderContacts(database, scope),
    loadOrderYards(database, scope),
    loadFleetShips(database, { ...scope, fleetWhere: `FCT_Fleet.FleetID = ${Number(FleetID)}` }),
    rows(database, `select FCT_Fleet.FleetID, FCT_Fleet.FleetName, FCT_Fleet.SystemID, FCT_Fleet.Xcor, FCT_Fleet.Ycor, ${selectedColumns('FCT_Fleet', fleetColumns, ['MaxStandingOrderDistance', 'AvoidDanger', 'AvoidAlienSystems', 'AssumeJumpCapable', 'ShippingLine'])}, FCT_Race.NPR from FCT_Fleet left join FCT_Race on FCT_Race.GameID = FCT_Fleet.GameID and FCT_Race.RaceID = FCT_Fleet.RaceID where FCT_Fleet.GameID = :GameID and FCT_Fleet.RaceID = :RaceID and FCT_Fleet.FleetID = :FleetID`, scope),
  ])
  const [ships, contacts, yards, hulls, fleets] = reads.map((r) => r.status === 'fulfilled' ? r.value : null)
  const missing = inputNames.filter((_, i) => reads[i].status === 'rejected')
  const fleet = fleets?.[0]
  const profile = hulls ? fleetProfile(hulls, null, { basis: 'saved', version }) : null
  const decoded = decodeOrderPolicy(policy, FleetID, { ships, contacts, yards, profile, queueLength })
  if (decoded.shape !== 'rules') { return { decoded, missing } }
  return { decoded, fleet, ships, profile, hulls, missing, decision: surveyDecision(decoded) }
}

const installSum = (field) => `case when count(FCT_PopulationInstallations.PopID) <> count(FCT_PopulationInstallations.Amount * DIM_PlanetaryInstallation.${field}) then null else coalesce(sum(FCT_PopulationInstallations.Amount * DIM_PlanetaryInstallation.${field}), 0) end`

export const loadSurveyColonies = async (database, scope) => {
  const cols = await columnsOf(database, 'FCT_Population')
  return rows(database, `select FCT_Population.PopulationID, FCT_Population.PopName as Name, FCT_Population.SystemID, FCT_SystemBody.Xcor, FCT_SystemBody.Ycor, FCT_Population.FuelStockpile, FCT_Population.MaintenanceStockpile, ${selectedColumns('FCT_Population', cols, ['AutoRefuel'])}, ${installSum('MassRefuelling')} as Refuel, ${installSum('CargoShuttleValue')} as Shuttles, ${installSum('MaintenanceValue')} as Maintenance, (${installSum('MaintenanceValue')}) * FCT_Race.MaintenanceCapacity * FCT_Population.Efficiency * max(0, 1 - FCT_SystemBody.RadiationLevel / 10000.0) * (1 - FCT_Population.UnrestPoints / 100.0) * DIM_PopPoliticalStatus.ProductionMod * FCT_Race.EconomicProdModifier as OverhaulCapacity from FCT_Population left join FCT_SystemBody on FCT_SystemBody.GameID = FCT_Population.GameID and FCT_SystemBody.SystemBodyID = FCT_Population.SystemBodyID left join FCT_Race on FCT_Race.GameID = FCT_Population.GameID and FCT_Race.RaceID = FCT_Population.RaceID left join DIM_PopPoliticalStatus on DIM_PopPoliticalStatus.StatusID = FCT_Population.PoliticalStatus left join FCT_PopulationInstallations on FCT_PopulationInstallations.GameID = FCT_Population.GameID and FCT_PopulationInstallations.PopID = FCT_Population.PopulationID left join DIM_PlanetaryInstallation on DIM_PlanetaryInstallation.PlanetaryInstallationID = FCT_PopulationInstallations.PlanetaryInstallationID where FCT_Population.GameID = :GameID and FCT_Population.RaceID = :RaceID group by FCT_Population.PopulationID`, scope)
}

const designed = (type) => `(select sum(FCT_ClassComponent.NumComponent) from FCT_ClassComponent inner join FCT_ShipDesignComponents on FCT_ShipDesignComponents.SDComponentID = FCT_ClassComponent.ComponentID where FCT_ClassComponent.GameID = FCT_Ship.GameID and FCT_ClassComponent.ClassID = FCT_Ship.ShipClassID and FCT_ShipDesignComponents.ComponentTypeID = ${type})`
const hasDesign = (type) => `case when exists (select 1 from FCT_ClassComponent inner join FCT_ShipDesignComponents on FCT_ShipDesignComponents.SDComponentID = FCT_ClassComponent.ComponentID where FCT_ClassComponent.GameID = FCT_Ship.GameID and FCT_ClassComponent.ClassID = FCT_Ship.ShipClassID and FCT_ShipDesignComponents.ComponentTypeID = ${type} and FCT_ClassComponent.NumComponent is null) then null else coalesce(${designed(type)}, 0) end`

export const loadSurveyMobile = async (database, scope) => {
  const actors = await rows(database, `select FCT_Ship.FleetID, FCT_Fleet.FleetName as Name, FCT_Fleet.SystemID, FCT_Fleet.Xcor, FCT_Fleet.Ycor, (select count(*) from FCT_MoveOrders where FCT_MoveOrders.GameID = FCT_Fleet.GameID and FCT_MoveOrders.FleetID = FCT_Fleet.FleetID) as OrderCount, FCT_Ship.ShipID, FCT_ShipClass.FuelTanker, FCT_ShipClass.SupplyShip, FCT_ShipClass.MinimumFuel, FCT_ShipClass.FuelCapacity as DesignFuel, FCT_Ship.Fuel, FCT_Ship.CurrentMaintSupplies, ${undamagedCount(61)} as RefuelParts, ${undamagedCount(14)} as ShuttleParts, ${hasDesign(61)} as DesignedRefuel, ${hasDesign(14)} as DesignedShuttle from FCT_Ship inner join FCT_Fleet on FCT_Fleet.FleetID = FCT_Ship.FleetID and FCT_Fleet.GameID = FCT_Ship.GameID and FCT_Fleet.RaceID = FCT_Ship.RaceID left join FCT_ShipClass on FCT_ShipClass.ShipClassID = FCT_Ship.ShipClassID and FCT_ShipClass.GameID = FCT_Ship.GameID where FCT_Ship.GameID = :GameID and FCT_Ship.RaceID = :RaceID and (FCT_ShipClass.FuelTanker is not 0 or FCT_ShipClass.SupplyShip is not 0)`, scope)
  return Array.from(groupBy(actors, 'FleetID').values(), (members) => ({ ...members[0], members }))
}

const loadDrives = (database, scope) => rows(database, 'select FCT_Ship.ShipID, FCT_ShipDesignComponents.SpecialFunction, FCT_ShipDesignComponents.ComponentValue, case when FCT_DamagedComponent.ShipID is null then FCT_ClassComponent.NumComponent else max(0, FCT_ClassComponent.NumComponent - FCT_DamagedComponent.Number) end as Remaining from FCT_Ship inner join FCT_ClassComponent on FCT_ClassComponent.ClassID = FCT_Ship.ShipClassID and FCT_ClassComponent.GameID = FCT_Ship.GameID inner join FCT_ShipDesignComponents on FCT_ShipDesignComponents.SDComponentID = FCT_ClassComponent.ComponentID left join FCT_DamagedComponent on FCT_DamagedComponent.GameID = FCT_Ship.GameID and FCT_DamagedComponent.ShipID = FCT_Ship.ShipID and FCT_DamagedComponent.ComponentID = FCT_ClassComponent.ComponentID where FCT_Ship.GameID = :GameID and FCT_Ship.RaceID = :RaceID and FCT_Ship.FleetID = :FleetID and FCT_ShipDesignComponents.ComponentTypeID = 16', scope)

// The general protection read sums ships with a class. A ship whose class is missing cannot count as zero protection or be ruled out as a mobile source.
const unreadClasses = async (database, scope) => new Set((await rows(database, 'select distinct FCT_Fleet.SystemID from FCT_Fleet inner join FCT_Ship on FCT_Ship.FleetID = FCT_Fleet.FleetID left join FCT_ShipClass on FCT_ShipClass.ShipClassID = FCT_Ship.ShipClassID and FCT_ShipClass.GameID = FCT_Ship.GameID where FCT_Fleet.GameID = :GameID and FCT_Fleet.RaceID = :RaceID and (FCT_Ship.GameID <> FCT_Fleet.GameID or FCT_Ship.RaceID <> FCT_Fleet.RaceID or FCT_ShipClass.ShipClassID is null)', scope)).map((r) => r.SystemID))

export const loadSurveyReturn = async (database, scope, context, version) => {
  const { decision, fleet, hulls, profile, ships } = context
  if (!decision?.action) { return null }
  const action = decision.action.ConditionalOrderID
  if (![33, 41, 43, 51, 53, 55, 56].includes(action)) { return { status: 'review', reason: 'The winning rule does not select a supported servicing site.' } }
  if (version !== STATED_FORMULA_VERSION) { return { status: 'review', reason: 'The save’s formula version is not supported for this estimate.' } }
  if (!fleet) { return { status: 'review', reason: 'The fleet’s position and route settings are unknown.' } }
  if (!hulls || hulls.length !== ships.length) { return { status: 'review', reason: 'A ship or class is missing from the sailing profile.' } }
  const mobile = action === 55 || action === 56
  const [sites, systems, jumps, lagrange, drives, classGaps] = await Promise.all([mobile ? loadSurveyMobile(database, scope) : loadSurveyColonies(database, scope), loadPlannedAvoidSystems(database, scope), loadJumpPoints(database, scope), loadLagrangePoints(database, scope), fleet.AssumeJumpCapable === 1 ? null : loadDrives(database, scope), mobile || fleet.AvoidDanger === 1 ? unreadClasses(database, scope) : null])
  const coverage = fleet.AssumeJumpCapable === 1 || transitCoverage(hulls, drives)
  const transit = coverage === true || fleet.AssumeJumpCapable === 0 ? coverage : null
  const hullTons = hulls.every((s) => s.Commercial === 1 || (s.Commercial === 0 && Number.isFinite(s.Size))) ? hulls.reduce((sum, s) => sum + (s.Commercial ? 0 : s.Size), 0) * 50 : null
  const eligible = mobile ? (s) => mobileEligible(s, action, fleet.FleetID, decision.future) : (s) => colonyEligible(s, action, hullTons)
  const route = serviceRoute({ fleet, action, sites, eligible, systems, jumps, lagrange, transit, classGaps })
  if (route.status !== 'found') { return route }
  if (route.needsDrive && fleet.AssumeJumpCapable === 1 && transitCoverage(hulls, await loadDrives(database, scope)) !== true) { return { status: 'review', reason: 'The fleet assumes jump capability. Its selected route needs an unstabilised transit that the saved drives do not establish. Review transit support.' } }
  const budget = endurance(route.km, profile, ships, decision.future ? FUEL_PERCENT[decision.action.ConditionID] : null)
  return budget.status === 'review' ? budget : { ...route, budget }
}
