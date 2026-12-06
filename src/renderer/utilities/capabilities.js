// What the opened save supports: which of the tables and columns each report reads it has, and whether the lookup rows the planners key on mean what they expect. A save carries no version label, so structure (the columns a report reads) and meaning (what an ID stands for, the formula version) are checked apart, and neither stands in for the other. Whether the save is of the Aurora line the app reads at all is decided by its shape alone (`lineResult`): a save without the seven columns Aurora 3.0 added over the releases before it is refused as a save from before Aurora 3.0, while a save of 3.0, 3.1, 3.2 or 3.3 is of the 3.3 line, the four being schema-identical. The formula version rests on the same seven (`formulaResult`): a save with all of them is the stated one, assumed, and a save missing any of them states none.
//
// The reads of every report come from utilities/capability-reads.js, written by `node scripts/check-capabilities.js --write` from the pages' own queries, one entry per tracked input (`tracked('<key>', ...)` in a page, a check of the warnings page, the app shell's reads). This module adds what the scan cannot know: the columns a query builds by name or lists without its table (`EXTRA_READS`, `MARKER_COLUMNS`, and `MARKER_USES` where a page uses a known part of what it builds), the reads that guard themselves (`TOLERATED`), which inputs a page can really do without (`OPTIONAL`), the column groups a report can lose without the rest (`SOFT`), the lookup rows whose meaning is checked (`BONUS_NAMES`, `COMPONENT_TYPES`) and the 3.1 tables and columns declared before a page reads them (`DECLARED`, which gate nothing).
//
// A report is 'supported' (every input it reads is there), 'degraded' (an optional input, a soft column group or a lookup row is not, and each is named) or 'unsupported' (an input it cannot do without is missing). A page holds back its content while any input it tracks fails, so an input is required unless the page really goes on without it. `preflight` only selects: from `pragma_table_xinfo` (so generated and hidden columns count) and the lookup tables, never writing to the save.
import { READS } from './capability-reads'
import { fieldWords, isAvailable, ofRule, registerRule, unavailable, valueOrNull } from './provenance'

export const STATED_FORMULA_VERSION = '3.3.x'

// The columns Aurora 3.0 added over the releases before it, by table, which tell a save of the 3.3 line from one from before it: every save of the line has all of them, and a save without all of them is from before it, so one that lacks some but not all is still read as the line, damaged. Aurora 3.0, 3.1, 3.2 and 3.3 are not told apart, since the shipped 3.0.0, 3.1.0, 3.2.0 and fresh 3.3.0 databases are identical in tables and columns and a save holds no version string, so all four are read as the 3.3 line. Read from the diff of the shipped databases of the last release before it and of 3.0.0: every other table and column is the same. The fields are built from the pairs, not written out, so that the scan of the pages does not take them for reads of the pages.
const SIGNATURE_COLUMNS = Object.freeze({
  FCT_Game: Object.freeze(['LostColonies', 'GenerateNonOxygenRaces', 'NoShieldTechnology', 'OrbitalMovementInSubPulse']),
  FCT_Ship: Object.freeze(['ShipSeniorCO']),
  FCT_Race: Object.freeze(['NoResearchProjects']),
  FCT_Population: Object.freeze(['AlienArtifacts']),
})

export const LINE_SIGNATURE = Object.freeze(Object.entries(SIGNATURE_COLUMNS).flatMap(([table, columns]) => columns.map((column) => [table, column].join('.'))))

// The columns the formula version rests on: the same seven, since a save has all of them only when it is of the line, and a save that is not is not known to be played under the rules the app states.
const FORMULA_COLUMNS = LINE_SIGNATURE

const FORMULA = 'capability.formulaVersion'
const BONUS = 'capability.bonusName'
const COMPONENT = 'capability.componentType'

registerRule({
  id: FORMULA,
  versions: [STATED_FORMULA_VERSION],
  verification: 'assumed',
  structure: FORMULA_COLUMNS,
  note: 'A save carries no explicit game version stamp. A save that has all seven signature fields is taken to use the supported rule set; any missing signature field leaves the rule set unconfirmed.',
})

registerRule({
  id: BONUS,
  versions: [STATED_FORMULA_VERSION],
  verification: 'confirmed',
  structure: ['DIM_CommanderBonusType.BonusID', 'DIM_CommanderBonusType.Description', 'DIM_CommanderBonusType.Percentage'],
  note: 'Checks that commander bonus lookup rows in the save carry their expected names and kind (a multiplier or a rating), including Light Tactical for light naval captains and Communications for diplomacy ships. The figures that depend on a row that differs are left out.',
})

registerRule({
  id: COMPONENT,
  versions: [STATED_FORMULA_VERSION],
  verification: 'confirmed',
  structure: ['DIM_ComponentType.ComponentTypeID', 'DIM_ComponentType.TypeDescription'],
  note: 'Checks that the component type for Jump Point Stabilisation still has that name in the save; if it does not, the figures that depend on it are left out.',
})

// The inputs a page really goes on without, which only degrade its report when a table or column is missing: the checks of the Warnings page and its other reads (each check shows its own failure in place, the idle fleets check among them, whose key the scan cannot read, and a snooze stamp that cannot be read is left as no stamp), the ships, the jump point infrastructure and the gate builders of the Lagrange page (its map and saved points do not read them, and the infrastructure table marks the figures it cannot give as unknown), the mine bootstrap and colonist source reads of the Colony Outlook page (each panel names what it could not read; the outlook itself does not rest on them), the surveyed deposits and the routes for new sites of the Mineral Outlook (the sites panel names what it could not read; the runway and the supply do not rest on them), the shipping-line tax rate and race kind of the Finances page (the shipping scenarios name what they could not read; the treasury runway does not rest on them), the incoming minerals, the fleet stations' fleets, bodies and orders and the panel's own picker of bodies on the Logistics page (each panel names what it could not read, with its own Retry; the fuel and stock-only maintenance figures do not rest on them), the ships' fuel service of the Logistics page (the tanker panel and the harvesters' fuel service column name what they could not read, with a Retry; the stock figures do not rest on it), the resource reserves panel of Logistics and Hauling (every read of it names its failure in the panel, with its own Retry, and the rest of the page does not rest on it), the danger and control of the known systems on Transport and Hauling (read only for the avoid settings, which plan nothing while it is not in; the baseline routes do not rest on it), the officers' Logistics bonuses there (the handling times count an unread officer as unknown and say so), the ships of the participating fleets on Transport (the fleet profile names what it could not read; the class figures do not rest on them), the position facts and the orbit facts of Route Finder, Transport and Hauling (the position strip names what it could not read, and every route figure stays an estimate with its age unknown until it is in, and a save that lacks an orbit column keeps the saved positions with the reason stated), the colony costs of the Galaxy Map (the habitability layer and the habitable mark say that the costs could not be worked out; no other layer or figure of the map rests on them), the bodies the notes of the Notebook page link to (a failed read is kept as an error that the form names, and a link to a body then reads as not checked, never as gone; the notes do not rest on it), the ground formations of the Galaxy Map and Survey Progress (the loader checks its own columns and the remote formations mark and the formations table say what could not be read; the rest of either page does not rest on them, and the template Obsolete column is one the loader goes without) and the ruins, the ancient constructs and the troop ships of Survey Progress (a formation whose work cannot be told because its ruins or constructs are unread shows "Activity not known", and an unread troop ship read leaves the lifts unknown; the surveys do not rest on any of them). Every other input is required, as the page holds its content back while one fails.
const OPTIONAL = Object.freeze({
  '/warnings': (key) => key.startsWith('check:') || key === 'page' || key === 'CrewRecovery',
  '/notebook': (key) => key === 'page',
  '/lagrange': (key) => key === 'ships' || key === 'jumpInfrastructure' || key === 'jumpBuilders',
  '/colony-outlook': (key) => key === 'bootstrapSources' || key === 'colonistSources',
  '/mineral-outlook': (key) => key === 'siteDeposits' || key === 'deploymentSources',
  '/finances': (key) => key === 'shippingTax',
  '/logistics': (key) => key === 'mspSupply' || key === 'fuelDonors' || key === 'summarySources' || key === 'FleetStations' || key === 'stationObjects' || key === 'stationBodies' || key === 'stationOrders' || key === 'ResourceReserves' || key === 'FuelReserves' || key === 'harvesterFleets' || key === 'noOverhauls' || key === 'ReplenishmentSources' || key === 'BaseChecklist' || key === 'ForwardRepairSites',
  '/routes': (key) => key === 'positionFacts' || key === 'orbitFacts' || key === 'fuelSites' || key === 'FuelReserveReader',
  '/information': (key) => key === 'avoidSystems' || key === 'handlingSupport' || key === 'fleetShips' || key === 'tugClasses' || key === 'manifestInputs' || key === 'manifestSites' || key === 'manifestStock' || key === 'fuelSites' || key === 'shippingTax' || key === 'FuelReserveReader' || key === 'positionFacts' || key === 'orbitFacts',
  '/hauling': (key) => key === 'avoidSystems' || key === 'handlingSupport' || key === 'routeQueues' || key === 'positionFacts' || key === 'orbitFacts' || key === 'ResourceReserves' || key === 'FleetOrderDecision',
  '/map': (key) => key === 'groundFormations' || key === 'habitability' || key === 'recoveryObjects' || key === 'observationRead',
  // The life pods and wrecks of the recovery ledger of the Galaxy Map (`recoveryObjects`) are read only when the ledger is opened: a save that lacks a table or column of them leaves the ledger without them, and the ledger says so in place. The formations read for an observation (`observationRead`) are reached through the choice of the ledger's observation, which names every observed kind; the map reads no formation for it.
  // The formations read for the observation (`observationRead`) are an opt-in feature of Survey Progress and of the recorder behind History: a save without a column of that read leaves the observation unavailable (Survey Progress says so in place of the switch, and the recorder notes the failed read in the record), and nothing else of either page.
  '/survey-progress': (key) => ['formations', 'groundCommanders', 'ruinSites', 'constructSites', 'troopBays', 'xenoCommanders', 'xenoColonies', 'recoveryElements', 'observationRead', 'policy', 'SurveyPolicy'].includes(key),
  '/history': (key) => key === 'observationRead',
  // The command structure panel of the Commanders page reads the naval admin commands, fleets and ships and the ground formations with their commanders, each loader checking its own columns; the roster does not rest on them, and the panel names what could not be read. The naval command review (`navalReview`) checks its own columns the same way and names what the save lacks in its panel.
  '/commanders': (key) => key === 'navalTree' || key === 'groundTree' || key === 'navalReview' || key === 'noResearch',
  // The race's No Research Projects setting is read by a loader that names its column first (`loadNoResearchProjects`): a save without the column leaves the setting unknown, and the Research page and the Commanders suggestions say so and go on as for any race. The items of the Engineering, Ordnance and Ground Unit Projects of the Industry jobs (`developments`) are read the same way: a save without a table of them leaves the line under those jobs saying so, and the jobs stay.
  '/technologies': (key) => key === 'noResearch',
  '/production': (key) => key === 'developments',
  // The class summary of the Designed Tech page's class view (`ClassSummary`) reads the class, its templates, the race's rates and ranks and its fire control speed itself: a save without a table or column of them leaves the summary saying in place that the class could not be read, and the rest of the page stays.
  '/designed-tech': (key) => key === 'ClassSummary',
  // The Lost Colonies game option of the Intelligence page (`lostColonies`) is read by the game options reader, which names its column first (utilities/game-options.js `loadGameOption`): a save without it leaves the option stated as not stored, and the rest of the page stays.
  '/intelligence': (key) => key === 'lostColonies',
})

// The life pods and wrecks read for the observation (`recoveryObservationRead`) are an opt-in of the Galaxy Map's recovery ledger and of the recorder behind History, which any page that switches observation on or reads a record reaches: a save without a column of that read leaves the observation unavailable, in place of its switch, and nothing else of any page.
export const isOptional = (route, key) => key === 'recoveryObservationRead' || Boolean(OPTIONAL[route] && OPTIONAL[route](key))

// The ranks of the naval admin commanders decide whether a command's bonus applies down its chain, so a report that reads them keeps its stock figures and leaves only the rates that need the chain unknown (`loadNavalAdmins` takes `ranks`).
const navalRank = (affects) => Object.freeze({ key: 'navalRank', label: 'Naval admin ranks', affects, fields: Object.freeze(['FCT_Commander.RankID', 'FCT_Ranks.*']) })

// The reads of the panels the Logistics page mounts beside its own, each with its own loading, failure and Retry: the fleet stations and their picker, the station objects and bodies, the resource reserves and the fuel reserves. The scan cannot tell a component's reads from the page's own, so these fields stay in its `page` input, which is required; the group takes them out of what the page cannot do without, so a save without one degrades the report and each panel names what it could not read instead of the page being withheld. The fields are the page's reads that an optional input of the page also names and no required input does: the six tables only these panels read, and the one column each of FCT_RaceSysSurvey and FCT_SystemBodyName that their queries add to the columns the page's own reads name.
const STATION_PANEL_READS = Object.freeze({ key: 'stationPanels', label: 'The station and reserve panels', affects: 'the fleet stations, the station objects and bodies, the resource reserves and the fuel reserves, each of which names what it could not read in its own panel, with its own Retry', fields: Object.freeze(['DIM_TechType.*', 'FCT_FleetHistory.*', 'FCT_RaceSysSurvey.DiscoveredTime', 'FCT_RaceTech.*', 'FCT_System.*', 'FCT_SystemBodyName.GameID', 'FCT_TechSystem.*', 'FCT_Waypoint.*']) })

const YARD_TOW = Object.freeze({ key: 'yardTow', label: 'Shipyard tow mass', affects: 'the speed of fleets towing a shipyard', fields: Object.freeze(['FCT_Shipyard.*']) })

// The column groups a report can lose without the rest of it. `fields` are 'Table.Column', or 'Table.*' for a whole table that only the group reads. A group's columns still count as missing for the report's inputs, but degrade the report instead of making it unsupported, and the page leaves them out of its queries (`groupsOf`).
export const SOFT = Object.freeze({
  '/commanders': Object.freeze([
    Object.freeze({ key: 'rank', label: 'Officer ranks', affects: 'rank names and levels, the order by rank and the specialist ship suggestions, which need the rank a class requires', fields: Object.freeze(['FCT_Commander.RankID', 'FCT_Ranks.*', 'FCT_ShipClass.RankRequired']) }),
    Object.freeze({ key: 'age', label: 'Officer ages', affects: 'officer ages', fields: Object.freeze(['FCT_Species.*', 'FCT_Commander.SpeciesID']) }),
    Object.freeze({ key: 'seniorCO', label: 'Ship Senior CO', affects: 'the Senior CO mark of the ships table and of the roster, and the captain rank of the specialist ship suggestions, which is unknown while the save does not store the setting: the game raises the class rank by one for a ship set to Senior CO', fields: Object.freeze(['FCT_Ship.ShipSeniorCO']) }),
  ]),
  '/production': Object.freeze([navalRank('the orbital terraforming rates of the colonies, which rest on the ranks of the naval admin commanders')]),
  '/mineral-outlook': Object.freeze([navalRank('the mining rates of the orbital miners, which rest on the ranks of the naval admin commanders')]),
  '/minerals': Object.freeze([navalRank('the orbital mining rates that fill local reserves, which rest on the ranks of the naval admin commanders')]),
  '/habitability': Object.freeze([navalRank('the mining outlook of the mass-driver colonies, which rests on the ranks of the naval admin commanders')]),
  '/logistics': Object.freeze([navalRank('the fuel output of the Sorium harvesters, which rests on the ranks of the naval admin commanders'), STATION_PANEL_READS]),
  '/survey-progress': Object.freeze([navalRank('the survey rates of the fleets, which rest on the ranks of the naval admin commanders')]),
  '/routes': Object.freeze([YARD_TOW]),
  '/hauling': Object.freeze([navalRank('the naval admin term of the cargo handling rates, which rests on the ranks of the naval admin commanders'), YARD_TOW]),
  '/information': Object.freeze([navalRank('the naval admin term of the cargo handling rates, which rests on the ranks of the naval admin commanders'), YARD_TOW]),
  '/designed-tech': Object.freeze([Object.freeze({ key: 'assignedMothership', label: 'Assigned motherships', affects: 'the Assigned mothership column of the class\'s ship list, which shows unknown while the save does not store the column', fields: Object.freeze(['FCT_Ship.AssignedMSID']) })]),
})

const MINERAL_NAMES = Object.freeze(['Duranium', 'Neutronium', 'Corbomite', 'Tritanium', 'Boronide', 'Mercassium', 'Vendarite', 'Sorium', 'Uridium', 'Corundium', 'Gallicite'])
const MINERAL_LIST = MINERAL_NAMES.join(' ')
const STOCKPILES = 'FCT_Population(FuelStockpile MaintenanceStockpile)'
export const SHARE_NAMES = Object.freeze(['Industrial', 'Survey', 'Logistics', 'Engineering', 'CrewTraining', 'Tactical', 'Reaction', 'FleetTraining'])

// The columns a query names by building them (`Table.${name}`, which the generated reads show as a bare `*` or as `prefix*`), by table: a column per mineral, a column per command-type share. A bare `*` stands for these names, a `prefix*` for the prefix before each of them (`Reserve*` for `ReserveDuranium` and the other reserves), and each marker of an input is resolved on its own: an input that builds only the stocks does not read the reserves. A table with no entry here has its built-by-name columns named in `EXTRA_READS`.
export const MARKER_COLUMNS = Object.freeze({
  FCT_Population: MINERAL_NAMES,
  FCT_IndustrialProjects: MINERAL_NAMES,
  FCT_ShipyardTask: MINERAL_NAMES,
  FCT_MassDriverPackets: MINERAL_NAMES,
  FCT_ShipDesignComponents: MINERAL_NAMES,
  DIM_NavalAdminCommandType: SHARE_NAMES,
})

// The columns an input uses of a table whose bare `*` marker stands for more than the page needs: { [route]: { [input]: { [table]: [column] } } }, which replace that marker's list in `MARKER_COLUMNS`. Each page loads the naval admin commands of one share (`loadNavalAdmins(..., { share })`; the production modifiers every colony capacity page shares read the Industrial share for the orbital term of the ordnance capacity), the Colonization Planner through utilities/colonization-data.js and the handling times of Transport and Hauling through utilities/handling-support.js.
export const MARKER_USES = Object.freeze({
  '/production': Object.freeze({ navalAdmins: Object.freeze({ DIM_NavalAdminCommandType: Object.freeze(['Industrial']) }), populationProductionModifiers: Object.freeze({ DIM_NavalAdminCommandType: Object.freeze(['Industrial']) }) }),
  '/mineral-outlook': Object.freeze({ navalAdmins: Object.freeze({ DIM_NavalAdminCommandType: Object.freeze(['Industrial']) }), populationProductionModifiers: Object.freeze({ DIM_NavalAdminCommandType: Object.freeze(['Industrial']) }) }),
  '/minerals': Object.freeze({ policy: Object.freeze({ DIM_NavalAdminCommandType: Object.freeze(['Industrial']) }) }),
  '/habitability': Object.freeze({ outlook: Object.freeze({ DIM_NavalAdminCommandType: Object.freeze(['Industrial']) }), navalAdmins: Object.freeze({ DIM_NavalAdminCommandType: Object.freeze(['Industrial']) }) }),
  '/logistics': Object.freeze({ navalAdmins: Object.freeze({ DIM_NavalAdminCommandType: Object.freeze(['Industrial']) }), populationProductionModifiers: Object.freeze({ DIM_NavalAdminCommandType: Object.freeze(['Industrial']) }) }),
  '/colony-outlook': Object.freeze({ populationProductionModifiers: Object.freeze({ DIM_NavalAdminCommandType: Object.freeze(['Industrial']) }) }),
  '/shipyards': Object.freeze({ populationProductionModifiers: Object.freeze({ DIM_NavalAdminCommandType: Object.freeze(['Industrial']) }) }),
  '/hauling': Object.freeze({ handlingSupport: Object.freeze({ DIM_NavalAdminCommandType: Object.freeze(['Logistics']) }) }),
  '/information': Object.freeze({ handlingSupport: Object.freeze({ DIM_NavalAdminCommandType: Object.freeze(['Logistics']) }) }),
  '/survey-progress': Object.freeze({ navalAdmins: Object.freeze({ DIM_NavalAdminCommandType: Object.freeze(['Survey']) }) }),
})

// What the resource reserves panel reads through the mixins and helpers the scan of its component does not follow (`reserveClasses`, `reservePackets` and `reserveSupply` of mixins/resource-reserves.js, the production modifiers of mixins/production-modifiers.js): the ship classes with ships (`loadClassMinimums`), the supply state of the colonies (`loadSupplyState`: the stockpiles, the production switches, the racial rates, the refineries and the maintenance facilities), the packets in flight (`loadPacketRows`, whose mineral columns are built by name) and the colonies' production rates.
const RESERVE_PANEL_READS = [
  'DIM_PlanetaryInstallation(ConstructionValue FighterProductionValue MaintenanceValue OrdnanceProductionValue PlanetaryInstallationID RefineryProductionValue)',
  'DIM_PopPoliticalStatus(ProductionMod StatusID)',
  'FCT_Commander(CommandID CommandType CommanderID CommanderType)',
  'FCT_CommanderBonuses(BonusID BonusValue CommanderID)',
  'FCT_Game(GameID MinConstructionPeriod ResearchSpeed)',
  'FCT_GroundUnitClass(ConstructionRating GroundUnitClassID)',
  'FCT_GroundUnitFormation(FormationID PopulationID)',
  'FCT_GroundUnitFormationElement(ClassID FormationID Units)',
  'FCT_MassDriverPackets(* DestID GameID PacketID RaceID Speed Xcor Ycor)',
  'FCT_Population(Duranium Efficiency FuelProdStatus FuelStockpile Gallicite GameID MaintProdStatus MaintenanceStockpile PoliticalStatus PopName PopulationID RaceID Sorium SpeciesID SystemBodyID SystemID UnrestPoints Uridium)',
  'FCT_PopulationInstallations(Amount GameID PlanetaryInstallationID PopID)',
  'FCT_Race(ConstructionProduction EconomicProdModifier FighterProduction FuelProduction GroundFormationConstructionRate MSPProduction OrdnanceProduction RaceID Research ShipBuilding ShipyardOperations)',
  'FCT_RaceSysSurvey(Name RaceID SectorID SystemID)',
  'FCT_Ship(GameID ShipClassID ShipID)',
  'FCT_ShipClass(ClassName GameID MinimumFuel MinimumSupplies RaceID ShipClassID)',
  'FCT_Species(ProductionRateModifier ResearchRateModifier SpeciesID)',
  'FCT_Star(ComponentNumber StarID)',
  'FCT_SystemBody(BodyClass OrbitNumber PlanetNumber RadiationLevel StarID SystemBodyID Xcor Ycor)',
  'FCT_SystemBodyName(Name RaceID SystemBodyID)',
].join(' ')

// What the tanker panel reads through `loadFuelDonors` (utilities/fuel-donors.js), whose class columns are built by name: the ships with the class's minimum fuel, rate, designation and engines, its Transfer - Fuel and harvester components, and the damage rows of the ship's own components.
const FUEL_DONOR_READS = [
  'FCT_ClassComponent(ClassID ComponentID NumComponent)',
  'FCT_DamagedComponent(ComponentID GameID Number ShipID)',
  'FCT_Fleet(FleetID FleetName SystemID)',
  'FCT_RaceSysSurvey(GameID Name RaceID SystemID)',
  'FCT_Ship(Fuel FleetID GameID RaceID ShipClassID ShipID ShipName ShippingLineID)',
  'FCT_ShipClass(ClassName EnginePower FuelCapacity FuelTanker Harvesters MinimumFuel RefuellingRate ShipClassID Size)',
  'FCT_ShipDesignComponents(ComponentTypeID SDComponentID)',
].join(' ')

// What the drain of the harvesters reads through `loadHarvesterFleets` (utilities/fuel-donors.js), whose ship, class and game columns are built by name: every ship of the fleets that hold a harvester with its refuel status, subfleet and fuel, the class's designation, minimum, rate, size and tanks, its Transfer - Fuel, harvester and fuel storage components, the damage rows and the construction cycle.
const HARVESTER_FLEET_READS = [
  'FCT_ClassComponent(ClassID ComponentID NumComponent)',
  'FCT_DamagedComponent(ComponentID GameID Number ShipID)',
  'FCT_Fleet(FleetID FleetName)',
  'FCT_Game(GameID MinConstructionPeriod)',
  'FCT_Ship(Fuel FleetID GameID RaceID RefuelStatus ShipClassID ShipID ShipName ShippingLineID SubFleetID)',
  'FCT_ShipClass(FuelCapacity FuelTanker Harvesters MinimumFuel RefuellingRate ShipClassID Size)',
  'FCT_ShipDesignComponents(ComponentTypeID ComponentValue SDComponentID)',
].join(' ')

// What the fuel service of the Transport page reads through `loadFuelSites` (utilities/fuel-ledger.js) beside the tanker rows of `loadFuelDonors`: the colonies' refuelling points and refineries, the fleets' position, last move and first order, and the race's refuelling rates and the game clock.
const FUEL_SITE_READS = [
  FUEL_DONOR_READS,
  'DIM_MoveAction(MoveActionID StationaryAction)',
  'DIM_PlanetaryInstallation(MassRefuelling PlanetaryInstallationID RefineryProductionValue)',
  'FCT_Fleet(GameID LastMoveTime OrbitBodyID Xcor Ycor)',
  'FCT_Game(GameID GameTime)',
  'FCT_MoveOrders(FleetID GameID MoveActionID MoveOrder MoveOrderID)',
  'FCT_Population(FuelProdStatus FuelStockpile GameID PopName Population PopulationID RaceID SystemBodyID SystemID)',
  'FCT_PopulationInstallations(Amount GameID PlanetaryInstallationID PopID)',
  'FCT_Race(GameID MaxRefuellingRate RaceID UnderwayReplenishmentRate)',
].join(' ')

// What the mass driver and mineral stock loaders of the colonies read (utilities/mineral-supply.js, utilities/msp-supply.js, utilities/colony-minerals.js), whose queries build their columns by name.
const spaced = (name) => name.replace(/([a-z0-9])([A-Z])/g, '$1 $2').toLowerCase()

const BUILDABILITY_READS = 'DIM_PlanetaryInstallation(CivilianInstallation NoBuild)'

const START_DELAY_READS = 'FCT_Ship(SensorDelay)'

const FLEET_COMMAND_READS = 'FCT_Fleet(ParentCommandID)'

const MASS_DRIVER_READS = 'DIM_PlanetaryInstallation(MassDriverValue) FCT_MassDriverPackets(* DestID GameID RaceID) FCT_Population(* GameID MassDriverDest PopulationID RaceID) FCT_PopulationInstallations(Amount)'

// The wrecks and life pods a Lagrange point carries are read for the position facts by one statement built from the name of each table (route-position.js), so the scan finds the whole table and none of its columns: these are the columns the two reads name.
const ANCHORED_OBJECT_READS = 'FCT_Lifepods(LifepodID GameID SystemID OrbitLagrangeID Xcor Ycor) FCT_Wrecks(WreckID GameID SystemID OrbitLagrangeID Xcor Ycor)'

// The columns the shared orbital colonist census reads; every input that consumes it names them.
const ORBITAL_CENSUS_READS = 'FCT_ClassComponent(ClassID ComponentID GameID NumComponent) FCT_DamagedComponent(ComponentID GameID Number ShipID) FCT_Fleet(AssignedPopulationID CivilianFunction FleetID GameID RaceID Xcor Ycor) FCT_MoveOrders(FleetID GameID) FCT_Population(GameID Population PopulationID RaceID SystemBodyID) FCT_Ship(FleetID GameID ShipClassID ShipID) FCT_ShipCargo(Amount CargoTypeID GameID ShipID SpeciesID) FCT_ShipClass(ArkShip GameID ShipClassID) FCT_ShipDesignComponents(ComponentTypeID ComponentValue GameID SDComponentID SpecialFunction) FCT_Species(GameID SpeciesID) FCT_SystemBody(GameID SystemBodyID Xcor Ycor)'

// The installation amount the naval headquarters level and the factory categories are summed from: the shared helper that builds their decimal terms names the column through its table alias, where the scan does not see it.
const INSTALLATION_AMOUNT_READS = 'FCT_PopulationInstallations(Amount)'

// Order lists and ship predicates select fields by name after checking the save's shape.
const ORDER_POLICY_READS = 'DIM_Condition(ConditionID Description) DIM_StandingOrders(OrderID Description Standing Conditional NPROnly) FCT_Fleet(GameID RaceID FleetID Speed SystemID IgnoreConditional IgnoreStanding ShippingLine DetachedStanding DetachedConditional IncludeSquadrons) FCT_Game(GameID GameTime) FCT_FleetConditionalOrder(GameID FleetID Priority ConditionID ConditionalOrderID CreateFWP) FCT_FleetStandingOrder(GameID FleetID Priority StandingOrderID)'
const ORDER_PREDICATE_READS = 'FCT_Ship(GameID RaceID FleetID ShipID ShipClassID MothershipID Fuel CurrentMaintSupplies LastShoreLeave MaintenanceState) FCT_ShipClass(GameID ShipClassID FuelCapacity MaintSupplies PlannedDeployment) FCT_Contacts(GameID DetectRaceID ContactRaceID SystemID ContactID) FCT_AlienRace(GameID ViewRaceID AlienRaceID ContactStatus) FCT_ShipyardTask(GameID RaceID ShipID)'

// Reads the scan of the pages cannot see, as 'Table(Column Column)', added to the generated ones: a query that names its columns without the table, a column built by name through a helper, a column named by a value (`DIM_PlanetaryInstallation.${value}`). An input whose scan finds a table and no column of it needs an entry here, or one in `TOLERATED`.
const EXTRA_READS = Object.freeze({
  shell: Object.freeze({ probe: 'FCT_Game(GameID StartYear GameTime)' }),
  '/production': Object.freeze({
    colonyFacilities: 'DIM_PlanetaryInstallation(ResearchValue)',
    researches: ORBITAL_CENSUS_READS,
    procurementSources: 'FCT_ShipDesignComponents(Size Cost)',
    page: FLEET_COMMAND_READS,
    navalAdmins: INSTALLATION_AMOUNT_READS,
    populationProductionModifiers: INSTALLATION_AMOUNT_READS,
  }),
  '/warnings': Object.freeze({
    CrewRecovery: ORBITAL_CENSUS_READS,
    page: `DIM_PlanetaryInstallation(ConstructionValue OrdnanceProductionValue FighterProductionValue) ${STOCKPILES}`,
    'check:dangerous-rifts': STOCKPILES,
    'check:idle-research-labs': ORBITAL_CENSUS_READS,
    'check:undermanned-ships': ORBITAL_CENSUS_READS,
    'check:free-construction-capacity': 'DIM_PlanetaryInstallation(ConstructionValue)',
    'check:free-ordnance-capacity': 'DIM_PlanetaryInstallation(OrdnanceProductionValue)',
    'check:free-fighter-capacity': 'DIM_PlanetaryInstallation(FighterProductionValue)',
    'check:known-unexploited-constructs': ORBITAL_CENSUS_READS,
  }),
  '/habitability': Object.freeze({
    gases: 'DIM_Gases(GasID Name FreezingPoint GHGas AntiGHGas DangerousOxygen DangerousPPMOxygen DangerousMethane DangerousPPMMethane DangerousSulphur DangerousPPMSulphur DangerousAmmonia DangerousPPMAmmonia)',
    outlook: `FCT_MassDriverPackets(GameID RaceID ${MINERAL_LIST})`,
    BodyDetail: FLEET_COMMAND_READS,
    navalAdmins: INSTALLATION_AMOUNT_READS,
  }),
  '/logistics': Object.freeze({ page: START_DELAY_READS, colonies: `FCT_MineralDeposit(SystemBodyID MaterialID Amount GameID) ${ORBITAL_CENSUS_READS}`, fuelDonors: FUEL_DONOR_READS, harvesterFleets: HARVESTER_FLEET_READS, ResourceReserves: RESERVE_PANEL_READS, mspSupply: MASS_DRIVER_READS, navalAdmins: INSTALLATION_AMOUNT_READS, populationProductionModifiers: INSTALLATION_AMOUNT_READS, ReplenishmentSources: 'FCT_ShipyardTask(GameID ShipID Paused)', FleetStations: `${ORDER_POLICY_READS} ${ORDER_PREDICATE_READS}`, ForwardRepairSites: `${ANCHORED_OBJECT_READS} FCT_Population(${MINERAL_LIST}) FCT_ShipDesignComponents(${MINERAL_LIST})` }),
  '/minerals': Object.freeze({ page: 'FCT_IndustrialProjects(* Amount GameID PopulationID RaceID) FCT_MassDriverPackets(* DestID GameID RaceID) FCT_Population(* Reserve* GameID PopulationID RaceID) FCT_ShipyardTask(* CompletedBP GameID PopulationID RaceID TaskTypeID TotalBP)' }),
  '/colony-outlook': Object.freeze({ bootstrapSources: BUILDABILITY_READS, page: START_DELAY_READS, populationProductionModifiers: INSTALLATION_AMOUNT_READS }),
  '/routes': Object.freeze({ page: START_DELAY_READS, positionFacts: ANCHORED_OBJECT_READS, fuelSites: FUEL_SITE_READS }),
  '/mineral-outlook': Object.freeze({ DeficitSites: 'DIM_PlanetaryInstallation(MiningProductionValue Workers) FCT_MineralDeposit(Accessibility Amount) FCT_SystemBody(Xcor)', deploymentSources: BUILDABILITY_READS, page: MASS_DRIVER_READS, navalAdmins: INSTALLATION_AMOUNT_READS, populationProductionModifiers: INSTALLATION_AMOUNT_READS }),
  '/hauling': Object.freeze({ FleetOrderDecision: `${ORDER_POLICY_READS} ${ORDER_PREDICATE_READS}`, ResourceReserves: RESERVE_PANEL_READS, page: START_DELAY_READS, positionFacts: ANCHORED_OBJECT_READS, handlingSupport: INSTALLATION_AMOUNT_READS }),
  '/information': Object.freeze({ page: START_DELAY_READS, shipments: 'FCT_MoveOrders(FleetID DestinationItemID DestinationItemType PopulationID GameID MoveActionID)', fuelSites: FUEL_SITE_READS, shippingTax: 'FCT_Race(GameID RaceID ShippingLineTax NPR)', positionFacts: ANCHORED_OBJECT_READS, handlingSupport: INSTALLATION_AMOUNT_READS }),
  '/technologies': Object.freeze({ constructs: ORBITAL_CENSUS_READS }),
  '/designed-tech': Object.freeze({
    categories: 'DIM_ResearchCategories(CategoryID Name)',
    classUsage: 'FCT_Ship(ShipClassID GameID RaceID Destroyed)',
    shipClasses: 'FCT_Ship(ShipClassID GameID RaceID Destroyed)',
  }),
  '/finances': Object.freeze({ shippingTax: 'FCT_Race(GameID RaceID ShippingLineTax NPR)' }),
  '/survey-progress': Object.freeze({ policy: ORDER_POLICY_READS, SurveyPolicy: `${ORDER_PREDICATE_READS} DIM_PlanetaryInstallation(MassRefuelling CargoShuttleValue MaintenanceValue) FCT_Population(AutoRefuel) FCT_Fleet(MaxStandingOrderDistance AvoidDanger AvoidAlienSystems AssumeJumpCapable ShippingLine) FCT_ShipyardTask(Paused)`, navalAdmins: INSTALLATION_AMOUNT_READS }),
  '/shipyards': Object.freeze({ populationProductionModifiers: INSTALLATION_AMOUNT_READS }),
})

const PLAIN_COMPONENT_READS = Object.freeze({
  FCT_Game: 'the component read here skips the save revision (identify: false), and the read that checks it names its columns first (utilities/design-data.js)',
  FCT_Increments: 'the component read here skips the save revision (identify: false), and the read that checks it names its columns first (utilities/design-data.js)',
  FCT_System: 'the component read here skips the system fingerprint (identify: false), and the read that checks it names its columns first (utilities/design-data.js)',
})

// Reads of an input that guard themselves, so the preflight does not check their columns: { [route]: { [input]: { [table]: why } } }. The table still has to exist.
const TOLERATED = Object.freeze({
  '/production': Object.freeze({ procurementSources: PLAIN_COMPONENT_READS }),
  '/information': Object.freeze({ manifestInputs: PLAIN_COMPONENT_READS }),
  '/warnings': Object.freeze({
    'check:mining-redeployment': Object.freeze({
      FCT_Fleet: 'the fleet speed is read only when the save has the column (warnings/common.js readRedeploymentSites) and is listed as an unknown travel input otherwise; the other columns of the table are read, and so checked, by the mining checks beside it',
    }),
  }),
  '/propulsion': Object.freeze({
    tanks: Object.freeze({
      FCT_Game: 'the save revision read checks the columns it needs first (utilities/design-data.js)',
      FCT_Increments: 'the save revision read checks the columns it needs first (utilities/design-data.js)',
      FCT_System: 'the system fingerprint read checks the columns it needs first (utilities/design-data.js)',
    }),
  }),
  shell: Object.freeze({
    flyout: Object.freeze(Object.fromEntries(['FCT_BannedBodies', 'FCT_GroundUnitTraining', 'FCT_IndustrialProjects', 'FCT_RaceSurveyLocation', 'FCT_ResearchProject', 'FCT_Shipyard', 'FCT_ShipyardTask', 'FCT_SurveyLocation'].map((table) => [table, 'a line of the section flyout is read on hover and left out when its query fails (store/peeks.js)']))),
  }),
})

// The commander bonuses the planners read by ID, with the name the save's DIM_CommanderBonusType holds for each, whether it is a multiplier (`percentage`) or a rating, what a page leaves out when the row differs (`effect`, a text or { default, [route] } texts, on each of `routes`).
const MIXIN_REPORTS = ['/production', '/colony-outlook', '/logistics', '/mineral-outlook', '/shipyards']
const OFFICERS = 'the officer bonuses shown as unknown, and the suggestions and rankings that rest on them'

export const BONUS_NAMES = Object.freeze({
  2: Object.freeze({ name: 'Survey', percentage: true, routes: Object.freeze(['/survey-progress', '/commanders']), effect: Object.freeze({ default: 'the survey rates of the fleets', '/commanders': OFFICERS }) }),
  3: Object.freeze({ name: 'Research', percentage: true, routes: Object.freeze(['/production', '/technologies', '/commanders']), effect: Object.freeze({ '/production': 'the research rates of projects with a scientist', '/technologies': 'the research bonus of the scientists', '/commanders': OFFICERS }) }),
  4: Object.freeze({ name: 'Shipbuilding', percentage: true, routes: Object.freeze(MIXIN_REPORTS), effect: 'the shipyard build rates of the colonies' }),
  5: Object.freeze({ name: 'Production', percentage: true, routes: Object.freeze([...MIXIN_REPORTS, '/hauling', '/lagrange', '/survey-progress']), effect: Object.freeze({ default: 'the construction, ordnance and light naval capacity of the colonies', '/hauling': 'the maintenance supplies and fuel the colonies make in the reserve ledger', '/lagrange': 'the stabilisation ships and the stabilisation times', '/survey-progress': 'the construction ratings of the commanded formations that dig the ruins, and the dig forecast that rests on them' }) }),
  6: Object.freeze({ name: 'Mining', percentage: true, routes: Object.freeze(['/commanders', '/mineral-outlook', '/habitability', '/logistics', '/minerals']), effect: Object.freeze({ '/commanders': OFFICERS, '/mineral-outlook': 'the mining rates of the colonies and the orbital miners', '/habitability': 'the mineral runway that sets the plan\'s mineral weights', '/logistics': 'the fuel output of the Sorium harvesters', '/minerals': 'the output of the civilian mining policy' }) }),
  8: Object.freeze({ name: 'Population Growth', percentage: true, routes: Object.freeze(['/colony-outlook', '/commanders']), effect: Object.freeze({ default: 'the growth rates of the colonies', '/commanders': OFFICERS }) }),
  9: Object.freeze({ name: 'Terraforming', percentage: true, routes: Object.freeze(['/production', '/habitability', '/commanders']), effect: Object.freeze({ default: 'the terraforming capacity and rates of the colonies, with the commanders and naval admin chain behind them', '/commanders': OFFICERS }) }),
  11: Object.freeze({ name: 'Ground Construction', percentage: true, routes: Object.freeze(MIXIN_REPORTS), effect: 'the ground unit construction rates of the colonies' }),
  16: Object.freeze({ name: 'Xenoarchaeology', percentage: true, routes: Object.freeze(['/survey-progress']), effect: 'the xenoarchaeology ratings of the formations with a commander, and the research and odds that rest on them' }),
  21: Object.freeze({ name: 'Tactical', percentage: true, routes: Object.freeze(['/commanders']), effect: 'the Tactical bonus shown beside the Light Tactical ranking of a light naval ship over 20 hull spaces' }),
  22: Object.freeze({ name: 'Communications', percentage: true, routes: Object.freeze(['/intelligence']), effect: 'the contact rating that the captains of the ships with a Diplomacy Module give an attempt at communication' }),
  24: Object.freeze({ name: 'Logistics', percentage: true, routes: Object.freeze(['/hauling', '/information']), effect: 'the commander, naval admin, governor and sector terms of the cargo handling times' }),
  25: Object.freeze({ name: 'Colony Administration', percentage: false, routes: Object.freeze(['/commanders']), effect: OFFICERS }),
  27: Object.freeze({ name: 'Research Admin', percentage: false, routes: Object.freeze(['/technologies', '/commanders']), effect: Object.freeze({ '/technologies': 'the labs the scientists may run', '/commanders': OFFICERS }) }),
  39: Object.freeze({ name: 'Light Tactical', percentage: true, routes: Object.freeze(['/commanders']), effect: OFFICERS }),
})

export const COMPONENT_TYPES = Object.freeze({
  29: Object.freeze({ name: 'Jump Point Stabilisation', routes: Object.freeze(['/lagrange']), effect: 'the stabilisation ships and the stabilisation times' }),
})

const IDENTIFIER = /^[A-Za-z_][A-Za-z0-9_]*$/

// The generated and extra text of an input as { reads: { [table]: [column] }, markers: { [table]: ['*' or 'prefix*'] } }: a marker stands for columns the scan saw a query build by name.
const parseReads = (text) => {
  const reads = {}
  const markers = {}

  text.split(/\s+(?![^(]*\))/).filter(Boolean).forEach((entry) => {
    const [, table, columns] = /^([A-Za-z0-9_]+)(?:\(([^)]*)\))?$/.exec(entry)
    const names = columns ? columns.split(' ').filter(Boolean) : []

    reads[table] = names.filter((name) => !name.endsWith('*'))

    if (names.some((name) => name.endsWith('*'))) {
      markers[table] = names.filter((name) => name.endsWith('*'))
    }
  })

  return { reads, markers }
}

const merged = (first, second) => {
  const reads = { ...first }

  Object.entries(second).forEach(([table, columns]) => {
    reads[table] = [...new Set([...(reads[table] || []), ...columns])]
  })

  return reads
}

// The columns one marker of an input stands for: the columns `MARKER_USES` gives that input for a bare `*`, else `MARKER_COLUMNS` of the table behind the marker's prefix.
const markerColumns = (route, key, table, marker) => {
  const used = marker === '*' && MARKER_USES[route] && MARKER_USES[route][key] && MARKER_USES[route][key][table]

  return used || (MARKER_COLUMNS[table] || []).map((name) => `${marker.slice(0, -1)}${name}`)
}

// The labels of the inputs that only the reads above hold, for a key the generated reads do not list because the scan finds no read of it: { [key]: label }.
const EXTRA_ONLY_LABELS = Object.freeze({ page: 'the page\'s other reads', BodyDetail: 'the body detail', DeficitSites: 'the deficit sites' })

const inputsOf = (route, inputs) => [...Object.entries(inputs), ...Object.keys(EXTRA_READS[route] || {}).filter((key) => !(key in inputs) && EXTRA_ONLY_LABELS[key]).map((key) => [key, { label: EXTRA_ONLY_LABELS[key], reads: '' }])]

const inputOf = (route, key, input) => {
  const generated = parseReads(input.reads)
  const extra = EXTRA_READS[route] && EXTRA_READS[route][key] ? parseReads(EXTRA_READS[route][key]).reads : {}
  const reads = merged(generated.reads, extra)
  const resolved = {}

  Object.entries(generated.markers).forEach(([table, markers]) => {
    resolved[table] = Object.fromEntries(markers.map((marker) => [marker, markerColumns(route, key, table, marker)]))
    reads[table] = [...new Set([...(reads[table] || []), ...Object.values(resolved[table]).flat()])]
  })

  return Object.freeze({ key, label: input.label, reads, markers: generated.markers, resolved, tolerated: (TOLERATED[route] && TOLERATED[route][key]) || {}, optional: isOptional(route, key) })
}

// Every input of every report: { [route]: [{ key, label, reads: { [table]: [column] }, markers, resolved: { [table]: { [marker]: [column] } }, tolerated, optional }] }, the app shell's reads under 'shell'.
export const INPUTS = Object.freeze(Object.fromEntries(Object.entries(READS).map(([route, inputs]) => [route, inputsOf(route, inputs).map(([key, input]) => inputOf(route, key, input))])))

export const REPORT_ROUTES = Object.freeze(Object.keys(INPUTS).filter((route) => route !== 'shell'))

const GATE_TABLES = Object.freeze({
  DIM_CommanderBonusType: ['BonusID', 'Description', 'Percentage'],
  DIM_ComponentType: ['ComponentTypeID', 'TypeDescription'],
})

// The Aurora 3.1 tables and columns the catalogue knows before a page reads them: the two ordnance series tables (AE-308-05), the Lagrange anchor columns, with the two columns the line kept although their behaviour is replaced (AE-308-06), and the option, archaeology and light-naval columns (AE-308-07). `item` is the item that declares the structure and `readBy` the item the ledger gives the read to, which turns the declaration into an ordinary input of its route when it lands. `retained` marks a column the line kept from the header before it, so a save from before the line holds it too. A declared field is never an input of a report, and no model carries one for a page that does not read the column: the preflight reads every declared table's schema and says whether the save holds each column, and a save that lacks one changes no report's status, so a declaration gates, degrades and withholds nothing of its own.
export const DECLARED = Object.freeze([
  Object.freeze({ item: 'AE-308-05', readBy: 'AE-303-03', table: 'FCT_OrdnanceSeries', columns: Object.freeze(['OrdnanceSeriesID', 'Description', 'GameID', 'RaceID']) }),
  Object.freeze({ item: 'AE-308-05', readBy: 'AE-303-03', table: 'FCT_OrdnanceSeriesMissileType', columns: Object.freeze(['OrdnanceSeriesID', 'MissileTypeID', 'GameID', 'Priority', 'RaceID']) }),
  Object.freeze({ item: 'AE-308-06', readBy: 'AE-302-04', table: 'FCT_Fleet', columns: Object.freeze(['AutoLP']), retained: true, note: 'kept in the 3.1 header although its behaviour is replaced, and in the header before it; the game reads a fleet\'s Lagrange mode from LagrangeStatus and this column from nothing, so the app reads it nowhere' }),
  Object.freeze({ item: 'AE-308-06', readBy: 'AE-302-05', table: 'FCT_SystemBody', columns: Object.freeze(['FixedBodyLagrangePointID']) }),
  Object.freeze({ item: 'AE-308-06', readBy: 'AE-302-04', table: 'FCT_Game', columns: Object.freeze(['OrbitalMotionAst']), retained: true, note: 'kept in the 3.1 header although its behaviour is replaced, and in the header before it; the game gates no body by it, so the app reads it nowhere' }),
  Object.freeze({ item: 'AE-308-07', readBy: 'AE-301-06', table: 'FCT_Game', columns: Object.freeze(['GenerateNonOxygenRaces']) }),
  Object.freeze({ item: 'AE-308-07', readBy: 'AE-302-01', table: 'FCT_Race', columns: Object.freeze(['chkShowBodyColours', 'chkCCIncludeLowG', 'chkGasGiantColour']) }),

])

// The saves the app says it reads, as About, the refusal notice, the release title and the first line of the release notes word them ('3.x'): every minor of the stated major, since a 3.0, 3.1, 3.2 and 3.3 save is read as one line (owner decision 2026-11-07). It is the stated version's major, so a move of the line moves it, while `STATED_FORMULA_VERSION` stays what the formula and the package line are checked against.
export const READ_SAVES = `${STATED_FORMULA_VERSION.split('.')[0]}.x`

// The words of a refusal, by the reason of `lineResult`: `notice` is the sentence the Unsupported save panel opens with, `status` the line the save status says.
export const REFUSALS = Object.freeze({
  'not-aurora': Object.freeze({ notice: 'The file has no game table, so it is not an Aurora save.', status: 'refused: no game table' }),
  'pre-3.0': Object.freeze({ notice: `The save is not shaped like an Aurora ${READ_SAVES} save: none of the ${LINE_SIGNATURE.length} columns Aurora 3.0 added is in it. A save of Aurora 2.7 is read by the Aurora Electrons 2.7.x line, releases 2.7.N from the release/2.7 branch (2.7.11 as of this release); a save from before Aurora 2.7 is read by Aurora Electrons 0.11.0.`, status: `refused: not a ${READ_SAVES} save (none of the ${LINE_SIGNATURE.length} columns Aurora 3.0 added)` }),
})

const allTables = () => {
  const tables = new Set(Object.keys(GATE_TABLES))

  Object.values(INPUTS).forEach((inputs) => inputs.forEach((input) => Object.keys(input.reads).forEach((table) => tables.add(table))))
  DECLARED.forEach((entry) => tables.add(entry.table))
  tables.add('FCT_Game')
  LINE_SIGNATURE.forEach((field) => tables.add(field.split('.')[0]))

  return [...tables].sort()
}

const CHUNK = 100

// The schema query of some tables: one row per column. `pragma_table_xinfo` also lists generated and hidden columns, which a plain `table_info` leaves out. A table the save lacks gives no rows.
const schemaSql = (tables) => tables.map((table) => {
  if (!IDENTIFIER.test(table)) {
    throw new Error(`${table} is not a table name`)
  }

  return `select '${table}' as tbl, name from pragma_table_xinfo('${table}')`
}).join(' union all ')

// { [lower-case table]: Set of lower-case column names } from the rows of `schemaSql`.
export const schemaOf = (rows) => {
  const schema = new Map()

  rows.forEach(({ tbl, name }) => {
    const key = tbl.toLowerCase()

    if (!schema.has(key)) {
      schema.set(key, new Set())
    }

    schema.get(key).add(String(name).toLowerCase())
  })

  return schema
}

const hasTable = (schema, table) => schema.has(table.toLowerCase())

const hasColumn = (schema, table, column) => hasTable(schema, table) && schema.get(table.toLowerCase()).has(column.toLowerCase())

// The formula version of the save as a result of 'capability.formulaVersion': the stated one, assumed, when the save has every column of the line's signature, unavailable (naming the absent columns in words) otherwise, so a save from before 3.0 and a damaged 3.x save state no formula version. Separate from the structure checks: a save can have every column a report reads and still be of another game version.
export const formulaResult = (schema) => {
  const missing = FORMULA_COLUMNS.filter((field) => {
    const [table, column] = field.split('.')

    return !hasColumn(schema, table, column)
  })

  if (missing.length) {
    return unavailable({ rule: FORMULA, missing: missing.map(fieldWords), present: FORMULA_COLUMNS.filter((field) => !missing.includes(field)) })
  }

  return ofRule({ rule: FORMULA, value: STATED_FORMULA_VERSION, inputs: { present: FORMULA_COLUMNS } })
}

// Which Aurora line the save is of, from its schema: { status: 'refused' | 'accepted', reason: 'not-aurora' | 'pre-3.0' | null, line, missing }. A schema with no FCT_Game table is no Aurora save, and one with none of LINE_SIGNATURE is a save from before Aurora 3.0: both are refused. A schema with any of it is of the stated line (`line`), whichever of the columns it lacks (`missing`): a damaged 3.3 save is not refused, and `formulaResult` and the report gating say what it lacks. Aurora 3.0, 3.1, 3.2 and 3.3 are not told apart: the shipped 3.0.0, 3.1.0, 3.2.0 and fresh 3.3.0 databases are identical in schema, and all read as the 3.3 line.
export const lineResult = (schema) => {
  if (!hasTable(schema, 'FCT_Game')) {
    return Object.freeze({ status: 'refused', reason: 'not-aurora', line: null, missing: Object.freeze([]) })
  }

  const missing = LINE_SIGNATURE.filter((field) => {
    const [table, column] = field.split('.')

    return !hasColumn(schema, table, column)
  })

  if (missing.length === LINE_SIGNATURE.length) {
    return Object.freeze({ status: 'refused', reason: 'pre-3.0', line: null, missing: Object.freeze(missing) })
  }

  return Object.freeze({ status: 'accepted', reason: null, line: STATED_FORMULA_VERSION, missing: Object.freeze(missing) })
}

// The formula version the save's schema stands for: the stated one ('3.3.x') for a save with every column of the line's signature, null for any other shape, and the loading rules are then not settled (`loadingRulesHold`). The signature spans four tables, so all of them are read here.
export const loadFormulaResult = async (database) => {
  const tables = [...new Set(FORMULA_COLUMNS.map((field) => field.split('.')[0]))]
  const [rows] = await database.query(schemaSql(tables))

  return formulaResult(schemaOf(rows))
}

// The same read as the version alone, null when the save states none, for the reports that need only the string.
export const loadFormulaVersion = async (database) => valueOrNull(await loadFormulaResult(database))

const fieldText = (gap) => (gap.column ? `${gap.table}.${gap.column}` : `${gap.table} (table)`)

// What an input reads that the schema lacks: [{ table, column, columns }], `column` null for a table the save lacks (`columns` the columns read of it).
const gapsOf = (reads, schema) => Object.entries(reads).flatMap(([table, columns]) => {
  if (!hasTable(schema, table)) {
    return [{ table, column: null, columns }]
  }

  return columns.filter((column) => !hasColumn(schema, table, column)).map((column) => ({ table, column, columns: [column] }))
})

const covers = (group, gap) => group.fields.some((field) => {
  const [table, column] = field.split('.')

  return table === gap.table && (column === '*' || (gap.column ? column === gap.column : gap.columns.length > 0 && gap.columns.every((read) => read === column)))
})

const uniqueFields = (gaps) => [...new Set(gaps.map(fieldText))]

const STATUS_ORDER = { supported: 0, degraded: 1, unsupported: 2 }

const worse = (first, second) => (STATUS_ORDER[second] > STATUS_ORDER[first] ? second : first)

const evaluateInputs = (route, schema) => {
  const groups = SOFT[route] || []
  const missing = []
  const degraded = []
  const softFields = new Map(groups.map((group) => [group.key, new Set()]))
  const inputs = INPUTS[route] || []

  inputs.forEach((input) => {
    const gaps = gapsOf(input.reads, schema)

    if (!gaps.length) {
      return
    }

    const hard = []

    gaps.forEach((gap) => {
      const group = groups.find((candidate) => covers(candidate, gap))

      if (group) {
        softFields.get(group.key).add(fieldText(gap))
      } else {
        hard.push(gap)
      }
    })

    if (!hard.length) {
      return
    }

    if (input.optional) {
      degraded.push({ key: input.key, label: input.label, affects: input.label, fields: uniqueFields(hard) })
    } else {
      missing.push({ key: input.key, label: input.label, fields: uniqueFields(hard) })
    }
  })

  groups.forEach((group) => {
    if (softFields.get(group.key).size) {
      degraded.push({ key: group.key, label: group.label, affects: group.affects, fields: [...softFields.get(group.key)], group: true })
    }
  })

  const unchecked = inputs.flatMap((input) => Object.entries(input.tolerated).filter(([table]) => Object.keys(input.reads).includes(table)).map(([table, why]) => ({ key: input.key, label: input.label, table, why })))
  const status = missing.length ? 'unsupported' : degraded.length ? 'degraded' : 'supported'

  return { status, missing, degraded, unchecked, groups: Object.fromEntries(groups.map((group) => [group.key, softFields.get(group.key).size === 0])) }
}

const bonusGate = (id, expected, row, schema) => {
  const missingColumns = GATE_TABLES.DIM_CommanderBonusType.filter((column) => !hasColumn(schema, 'DIM_CommanderBonusType', column)).map((column) => `the ${spaced(column)} of the commander bonus types`)

  if (missingColumns.length) {
    return unavailable({ rule: BONUS, missing: missingColumns })
  } else if (!row) {
    return unavailable({ rule: BONUS, missing: [`the commander bonus type ${id} (${expected.name})`] })
  }

  const kind = (value) => (Number(value) === 1 ? 'a multiplier' : 'a rating')
  const problems = []

  if (String(row.Description || '').trim().toLowerCase() !== expected.name.toLowerCase()) {
    problems.push(`bonus ${id} is named "${row.Description}", not "${expected.name}"`)
  }

  if ((Number(row.Percentage) === 1) !== expected.percentage) {
    problems.push(`bonus ${id} is ${kind(row.Percentage)}, not ${expected.percentage ? 'a multiplier' : 'a rating'}`)
  }

  return problems.length ? unavailable({ rule: BONUS, missing: problems }) : ofRule({ rule: BONUS, value: expected.name, inputs: { present: [`DIM_CommanderBonusType row ${id}`] } })
}

const componentGate = (id, expected, row, schema) => {
  const missingColumns = GATE_TABLES.DIM_ComponentType.filter((column) => !hasColumn(schema, 'DIM_ComponentType', column)).map((column) => `the ${spaced(column)} of the component types`)

  if (missingColumns.length) {
    return unavailable({ rule: COMPONENT, missing: missingColumns })
  } else if (!row) {
    return unavailable({ rule: COMPONENT, missing: [`the component type ${id} (${expected.name})`] })
  }

  return String(row.TypeDescription || '').trim().toLowerCase() === expected.name.toLowerCase() ? ofRule({ rule: COMPONENT, value: expected.name, inputs: { present: [`DIM_ComponentType row ${id}`] } }) : unavailable({ rule: COMPONENT, missing: [`component type ${id} is named "${row.TypeDescription}", not "${expected.name}"`] })
}

// The lookup rows the planners key on, as results: { bonuses: { [bonus ID]: result of 'capability.bonusName' }, components: { [component type ID]: result of 'capability.componentType' } }. A result is unavailable when the row differs from what the planners expect, or the table, column or row is missing, and names why.
export const gatesOf = (schema, rows = {}) => ({
  bonuses: Object.fromEntries(Object.entries(BONUS_NAMES).map(([id, expected]) => [id, bonusGate(id, expected, (rows.bonuses || {})[id], schema)])),
  components: Object.fromEntries(Object.entries(COMPONENT_TYPES).map(([id, expected]) => [id, componentGate(id, expected, (rows.components || {})[id], schema)])),
})

const gateEntries = (gates) => [
  ...Object.entries(gates.bonuses).map(([id, result]) => ({ key: `bonus ${id}`, label: `Commander bonus ${id}, ${BONUS_NAMES[id].name}`, gate: BONUS_NAMES[id], result })),
  ...Object.entries(gates.components).map(([id, result]) => ({ key: `component type ${id}`, label: `Component type ${id}, ${COMPONENT_TYPES[id].name}`, gate: COMPONENT_TYPES[id], result })),
]

// The bonus IDs whose row does not read as the planners expect, as a Set of numbers: what a page leaves its derived figures out for. Without gates (the check has not answered for the copy now open) every ID the planners read is in it: an assessment not made never releases a figure that depends on a lookup row.
export const blockedBonuses = (gates) => new Set(Object.entries(gates ? gates.bonuses : BONUS_NAMES).filter(([, result]) => !gates || !isAvailable(result)).map(([id]) => Number(id)))

const UNCONFIRMED = 'the capability check of the save has not confirmed the lookup rows these figures depend on'
// Why the lookup rows a figure depends on are not confirmed, as a list of texts: [] when every one of `bonuses` (commander bonus IDs) and `components` (component type IDs) reads as expected, what each lookup says it differs in when the check answered, and one text when it has not (`gates` null).
export const gateGaps = (gates, { bonuses = [], components = [] }) => {
  if (!gates) {
    return [UNCONFIRMED]
  }

  const gapsOfGate = (result, id, kind) => (result ? (isAvailable(result) ? [] : result.inputs.missing) : [`${kind} ${id} was not checked`])

  return [...bonuses.flatMap((id) => gapsOfGate(gates.bonuses[id], id, 'commander bonus')), ...components.flatMap((id) => gapsOfGate(gates.components[id], id, 'component type'))]
}

// What the catalogue declares beyond the pages' reads, as `DECLARED`'s entries with `present` and `absent`: the columns of the entry the save holds and those it lacks. A declared field is no report's input, so none of them gates, degrades or withholds a report, and a save from before the line names every one as absent without changing a status.
const declaredOf = (schema) => DECLARED.map((entry) => {
  const absent = entry.columns.filter((column) => !hasColumn(schema, entry.table, column))

  return Object.freeze({ ...entry, present: Object.freeze(entry.columns.filter((column) => !absent.includes(column))), absent: Object.freeze(absent) })
})

// The save's capabilities from its schema (`schemaOf`) and lookup rows (`rows`: { bonuses, components } keyed by ID): { line, formula, gates, declared, reports: { [route]: { status, missing, degraded, unchecked, groups } }, shell, tables, columns }. `line` is `lineResult`'s: whether the save is of the Aurora line the app reads at all; every report is evaluated whatever it says, and the layout decides what a refused save is shown.
//  - `declared` are the structures the catalogue knows before a page reads them, by entry, with the columns the save holds and those it lacks ({ item, readBy, table, columns, note?, present, absent }); they gate nothing.
//  - `missing` are the required inputs with a missing field: [{ key, label, fields }].
//  - `degraded` are the optional inputs and soft groups with a missing field, [{ key, label, affects, fields, group? }], and the lookup rows that differ, as { key, label, affects, fields: [why], gate: true }.
//  - `unchecked` are the reads whose columns the preflight does not check because the read guards itself, [{ key, label, table, why }].
//  - `groups` is { [soft group key]: whether the report has every column of the group }, for a page to choose its queries by.
export const evaluate = (schema, rows = {}) => {
  const gates = gatesOf(schema, rows)
  const entries = gateEntries(gates)
  const reports = {}

  REPORT_ROUTES.forEach((route) => {
    const report = evaluateInputs(route, schema)
    const failed = entries.filter((entry) => (entry.gate.routes.includes(route)) && !isAvailable(entry.result))

    failed.forEach((entry) => {
      report.degraded.push({ key: entry.key, label: entry.label, affects: typeof entry.gate.effect === 'string' ? entry.gate.effect : entry.gate.effect[route] || entry.gate.effect.default, fields: entry.result.inputs.missing, gate: true })
    })

    reports[route] = { route, ...report, status: failed.length ? worse(report.status, 'degraded') : report.status }
  })

  const shell = evaluateInputs('shell', schema)
  const columns = [...schema.values()].reduce((total, set) => total + set.size, 0)

  return { line: lineResult(schema), formula: formulaResult(schema), gates, declared: declaredOf(schema), reports, shell: { ...shell, status: shell.status === 'unsupported' ? 'degraded' : shell.status }, tables: schema.size, columns }
}

const asRows = (rows) => (Array.isArray(rows) ? rows : [])

const readGateRows = async (database, schema) => {
  const rows = { bonuses: {}, components: {} }

  if (GATE_TABLES.DIM_CommanderBonusType.slice(0, 2).every((column) => hasColumn(schema, 'DIM_CommanderBonusType', column))) {
    const percentage = hasColumn(schema, 'DIM_CommanderBonusType', 'Percentage') ? 'Percentage' : 'null as Percentage'
    const [bonuses] = await database.query(`select BonusID, Description, ${percentage} from DIM_CommanderBonusType where BonusID in (${Object.keys(BONUS_NAMES).join(', ')})`, { raw: true })

    asRows(bonuses).forEach((row) => {
      rows.bonuses[row.BonusID] = row
    })
  }

  if (GATE_TABLES.DIM_ComponentType.every((column) => hasColumn(schema, 'DIM_ComponentType', column))) {
    const [components] = await database.query(`select ComponentTypeID, TypeDescription from DIM_ComponentType where ComponentTypeID in (${Object.keys(COMPONENT_TYPES).join(', ')})`, { raw: true })

    asRows(components).forEach((row) => {
      rows.components[row.ComponentTypeID] = row
    })
  }

  return rows
}

// Checks the opened save: reads its schema and the lookup rows, and returns `evaluate`'s result. Only selects, and none of it is cached, so a retry reads the copy now open.
export const preflight = async (database) => {
  const tables = allTables()
  const rows = []

  for (let start = 0; start < tables.length; start += CHUNK) {
    const [chunk] = await database.query(schemaSql(tables.slice(start, start + CHUNK)), { raw: true })

    rows.push(...asRows(chunk))
  }

  const schema = schemaOf(rows)

  return evaluate(schema, await readGateRows(database, schema))
}

// What a report's missing and degraded parts say, for a notice: { missing: [{ text, fields }], degraded: [{ text, fields, gate }] }. A missing part is what the report cannot do without, a degraded one what is left out of it, and `fields` what the save lacks in words (or, for a lookup row, how it differs).
export const describeReport = (report) => ({
  unchecked: report.unchecked.map((entry) => ({ text: entry.label, fields: [fieldWords(entry.table)], why: entry.why })),
  missing: report.missing.map((entry) => ({ text: entry.label, fields: entry.fields.map(fieldWords) })),
  degraded: report.degraded.map((entry) => ({ text: entry.gate ? `${entry.label} does not read as expected` : entry.affects, fields: entry.gate ? entry.fields : entry.fields.map(fieldWords), gate: Boolean(entry.gate), effect: entry.gate ? `Left out: ${entry.affects}.` : '' })),
})
