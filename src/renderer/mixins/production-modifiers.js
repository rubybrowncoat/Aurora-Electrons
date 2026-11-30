import { tracked } from '../utilities/load-tracking'
import { registerRule, ofRule, unavailable } from '../utilities/provenance'
import { wholeCapacity } from '../utilities/minerals'
import { capacityTerms } from '../utilities/mining-data'
import { loadNavalAdmins } from '../utilities/naval-admins'
import { PRODUCTION_BONUS, loadOrbitalOrdnance, orbitalOrdnanceTerms, withOrbitalTerm } from '../utilities/ordnance-modules'
import capabilityGates from './capability-gates'

// The engineer share: the game adds the construction production times the ground formations' construction modifier times their construction rating to a colony's construction capacity, and nothing in the game ever changes that modifier from its starting value of 1, so the share is the race's construction rate times the rating and no economic or radiation factor scales it. The rating is the ground formations' own, read as mineBootstrap.groundAssistance reads it.
registerRule({
  id: 'production.populationCapacity',
  versions: ['3.3.x'],
  units: 'BP/yr',
  verification: 'estimated',
  structure: ['FCT_Race.ConstructionProduction, OrdnanceProduction, FighterProduction, EconomicProdModifier', 'FCT_Population.Efficiency, UnrestPoints', 'FCT_SystemBody.RadiationLevel', 'DIM_PlanetaryInstallation.ConstructionValue, OrdnanceProductionValue, FighterProductionValue (the Light Naval Factory, installation 35)', 'FCT_PopulationInstallations.Amount', 'FCT_GroundUnitFormation (population, ship and parent)', 'FCT_GroundUnitFormationElement.Units', 'FCT_Commander, FCT_CommanderBonuses', 'FCT_GroundUnitClass.ConstructionRating'],
  note: 'A colony\'s yearly capacity for construction, ordnance or light naval units: the race\'s production rate times the installations\' rating times the colony\'s overall modifier (governor and sector bonus, species rate, economy, efficiency, radiation, stability and political status). The installations\' rating is each category summed in decimal from the saved amounts and values and cut to a whole number, as the game takes it. Construction also adds the race\'s construction rate times the engineer formations\' construction rating without economic or radiation scaling, and ordnance adds any orbital ordnance module capacity. Only ordnance capacity has been verified against saved project build rates; construction and light naval follow the same formula using Light Naval Factory and construction ratings. Colonies without readable modifier inputs have no figure.',
})

// The columns each capacity multiplies together; a null one leaves the capacity unknown.
const CAPACITY_TERMS = {
  construction: ['ConstructionProduction', 'OverallProductionModifier', 'ConstructionPower', 'GroundConstructionPower'],
  ordnance: ['OrdnanceProduction', 'OverallProductionModifier', 'OrdnanceProductionPower'],
  fighter: ['FighterProduction', 'OverallProductionModifier', 'FighterProductionPower'],
}

// The words for the terms a capacity lacks, by the column of the modifier row that holds them.
const TERM_WORDS = { ConstructionProduction: 'the race\'s construction production', OrdnanceProduction: 'the race\'s ordnance production', FighterProduction: 'the race\'s light naval production', OverallProductionModifier: 'the colony\'s overall production modifier', ConstructionPower: 'the construction rating of the installations', GroundConstructionPower: 'the ground construction rating of the installations', OrdnanceProductionPower: 'the ordnance rating of the installations', FighterProductionPower: 'the light naval rating of the installations' }

const CAPACITY = {
  construction: (modifiers) => (modifiers.ConstructionProduction * modifiers.OverallProductionModifier * modifiers.ConstructionPower) + (modifiers.ConstructionProduction * modifiers.GroundConstructionPower),
  ordnance: (modifiers) => modifiers.OrdnanceProduction * modifiers.OverallProductionModifier * modifiers.OrdnanceProductionPower,
  fighter: (modifiers) => modifiers.FighterProduction * modifiers.OverallProductionModifier * modifiers.FighterProductionPower,
}

const isNumber = (value) => typeof value === 'number' && Number.isFinite(value)

// An installation category of the capacities as the game takes it: the terms (mining-data.js `capacityTerms`) summed in decimal and cut to a whole count. A colony without installations of the category has none (0); an amount or value of the category the save does not give leaves the count unknown (null), never 0.
const categoryCount = (terms) => {
  if (terms === null || terms === undefined) {
    return 0
  }

  const count = wholeCapacity(null, terms)

  return isNumber(count) ? count : null
}

// The modifier column each commander bonus ID the query reads goes into. A bonus the save's lookup row does not confirm (`blockedBonuses` of utilities/capabilities.js) leaves its column unknown, so that nothing built on it is given.
export const GATED_COLUMNS = Object.freeze({ 4: 'ShipyardBuildRate', 5: 'OverallProductionModifier', 11: 'OverallGroundUnitModifier' })

// A population's modifier row with the columns of the `blocked` bonuses made null.
export const gateModifier = (modifier, blocked) => Object.entries(GATED_COLUMNS).reduce((gated, [id, column]) => (blocked.has(Number(id)) ? { ...gated, [column]: null } : gated), modifier)

// The result of 'production.populationCapacity' of a population's `modifiers` row (undefined for a colony the read does not cover) and a capacity `kind`: unavailable, naming what is missing, when the row, a column or the commander bonus lookup it needs is not there. An ordnance capacity of a row the mixin read adds the orbital term (`OrbitalOrdnance`, a result of 'production.orbitalOrdnance') after the installations' product; a row without it, as a caller builds one, is the installations' capacity alone.
export const capacityResult = (modifiers, kind, blocked) => {
  const terms = CAPACITY_TERMS[kind]
  const lookup = blocked.has(5) ? ['commander bonus 5, Production (the save\'s lookup row is not confirmed)'] : []

  if (!modifiers) {
    return unavailable({ rule: 'production.populationCapacity', missing: ['the colony\'s production modifiers', ...lookup] })
  }

  const missing = terms.filter((term) => !isNumber(modifiers[term])).map((term) => TERM_WORDS[term] || term)
  const present = terms.filter((term) => isNumber(modifiers[term]))
  const installations = missing.length || lookup.length ? unavailable({ rule: 'production.populationCapacity', missing: [...missing, ...lookup], present }) : ofRule({ rule: 'production.populationCapacity', value: CAPACITY[kind](modifiers), inputs: { present } })

  return kind === 'ordnance' && modifiers.OrbitalOrdnance ? withOrbitalTerm({ rule: 'production.populationCapacity', installations, orbital: modifiers.OrbitalOrdnance }) : installations
}

// Per-population production modifiers and the capacity helpers built on them, shared by the Production, Mineral Outlook, Colony Outlook and Logistics pages. The host component provides `database`, `GameID` and `RaceID` (mapGetters), and can list `populationProductionModifiers` among its tracked reads (`loadErrors`).
// `populationCapacityResult(populationId, kind)` ('construction', 'ordnance' or 'fighter', the last being the light naval capacity under the name of its columns) is a provenance result of 'production.populationCapacity': unavailable, naming what is missing, for a colony without a modifier row or with a null column. A caller that sums or shows the figure reads the result, never a 0 for a colony without one.
export default {
  mixins: [capabilityGates],
  // A page a custom page hosts (pages/custom.vue) reads its gates under its own route.
  inject: { sectionHost: { default: null } },
  methods: {
    populationCapacityResult (populationId, kind) {
      return capacityResult(this.populationProductionModifiers[populationId], kind, this.blockedBonuses)
    },
  },
  asyncComputed: {
    populationProductionModifiers: {
      get: tracked('populationProductionModifiers', async function () {
        const blocked = this.blockedBonuses

        if (!this.database || !this.GameID || !this.RaceID) {
          return {}
        }

        // The check of the open copy is asked for before the first await, so the read runs again when it answers; the ranks of the naval admin commanders decide the admin chain of the orbital term.
        const gates = this.capabilityGates(this.sectionHost ? this.sectionHost.route : this.$route ? this.$route.path : '')

        // The save has no indexes, so every join to FCT_CommanderBonuses builds a temporary one over the whole table. VIR_CommanderBonuses reads it once, pivoted by bonus type, and only for the governors of this race's colonies and of the sectors they lie in; the ground formations are read only for its colonies.
        const [modifiers] = await this.database.query(`with VIR_RacePopulations as materialized (select FCT_Population.PopulationID, FCT_Population.SystemID from FCT_Population where FCT_Population.GameID = ${this.GameID} and FCT_Population.RaceID = ${this.RaceID}), VIR_CommanderBonuses as materialized (select FCT_Commander.CommandID, FCT_Commander.CommandType, max(case when FCT_CommanderBonuses.BonusID = 5 then FCT_CommanderBonuses.BonusValue end) as ConstructionBonus, max(case when FCT_CommanderBonuses.BonusID = 4 then FCT_CommanderBonuses.BonusValue end) as ShipbuildingBonus, max(case when FCT_CommanderBonuses.BonusID = 11 then FCT_CommanderBonuses.BonusValue end) as GroundUnitBonus from FCT_Commander left join FCT_CommanderBonuses on FCT_CommanderBonuses.CommanderID = FCT_Commander.CommanderID and FCT_CommanderBonuses.BonusID in (4, 5, 11) where FCT_Commander.CommanderType in (2,4) and FCT_Commander.CommandID <> 0 and ((FCT_Commander.CommandType = 3 and FCT_Commander.CommandID in (select VIR_RacePopulations.PopulationID from VIR_RacePopulations)) or (FCT_Commander.CommandType = 4 and FCT_Commander.CommandID in (select FCT_RaceSysSurvey.SectorID from FCT_RaceSysSurvey where FCT_RaceSysSurvey.SystemID in (select VIR_RacePopulations.SystemID from VIR_RacePopulations)))) group by FCT_Commander.CommanderID) select VIR_PopulationModifiers.PopulationID, VIR_PopulationModifiers.PopName, VIR_PopulationModifiers.ShipyardOperations, VIR_PopulationModifiers.MinConstructionPeriod, VIR_PopulationModifiers.FighterProduction, VIR_PopulationModifiers.FighterProductionTerms, VIR_PopulationModifiers.OrdnanceProduction, VIR_PopulationModifiers.OrdnanceProductionTerms, VIR_PopulationModifiers.ConstructionProduction, VIR_PopulationModifiers.ConstructionTerms, VIR_PopulationModifiers.GroundConstructionPower, VIR_PopulationModifiers.ActualPlanetCommanderConstructionBonus * VIR_PopulationModifiers.ActualSectorCommanderConstructionBonus * VIR_PopulationModifiers.ProductionRateModifier * VIR_PopulationModifiers.EconomicProdModifier * VIR_PopulationModifiers.Efficiency * VIR_PopulationModifiers.RadiationProductionModifier * VIR_PopulationModifiers.PoliticalStability * VIR_PopulationModifiers.ProductionMod as OverallProductionModifier, VIR_PopulationModifiers.ActualPlanetCommanderShipbuildingBonus * VIR_PopulationModifiers.ActualSectorCommanderShipbuildingBonus * VIR_PopulationModifiers.ProductionRateModifier * VIR_PopulationModifiers.ShipBuilding * VIR_PopulationModifiers.EconomicProdModifier * VIR_PopulationModifiers.Efficiency * VIR_PopulationModifiers.RadiationProductionModifier * VIR_PopulationModifiers.PoliticalStability * VIR_PopulationModifiers.ProductionMod as ShipyardBuildRate, VIR_PopulationModifiers.ResearchRateModifier * VIR_PopulationModifiers.Research * VIR_PopulationModifiers.EconomicProdModifier * VIR_PopulationModifiers.Efficiency * VIR_PopulationModifiers.RadiationProductionModifier * VIR_PopulationModifiers.PoliticalStability * VIR_PopulationModifiers.ProductionMod * VIR_PopulationModifiers.ResearchSpeed as OverallResearchModifier, VIR_PopulationModifiers.GroundFormationConstructionRate * VIR_PopulationModifiers.ActualPlanetCommanderGroundUnitBonus * VIR_PopulationModifiers.ActualSectorCommanderGroundUnitBonus * VIR_PopulationModifiers.ProductionRateModifier * VIR_PopulationModifiers.EconomicProdModifier * VIR_PopulationModifiers.Efficiency * VIR_PopulationModifiers.RadiationProductionModifier * VIR_PopulationModifiers.PoliticalStability * VIR_PopulationModifiers.ProductionMod as OverallGroundUnitModifier, FCT_RaceSysSurvey.Name as SystemName, FCT_SystemBody.SystemBodyID, FCT_SystemBody.PlanetNumber, FCT_SystemBody.OrbitNumber, FCT_SystemBody.BodyClass, FCT_SystemBodyName.Name as SystemBodyName, FCT_Star.ComponentNumber from (select FCT_Population.PopulationID, FCT_Population.PopName, FCT_Population.SystemID, FCT_Population.SystemBodyID, FCT_Population.RaceID, (FCT_Game.ResearchSpeed / 100.0) as ResearchSpeed, FCT_Game.MinConstructionPeriod, FCT_Race.ConstructionProduction, FCT_Race.OrdnanceProduction, FCT_Race.FighterProduction, FCT_Race.Research, FCT_Race.ShipBuilding, FCT_Race.GroundFormationConstructionRate, coalesce(VIR_PlanetProduction.PlanetCommanderConstructionBonus, 1.0) as ActualPlanetCommanderConstructionBonus, coalesce(VIR_PlanetProduction.PlanetCommanderShipbuildingBonus, 1.0) as ActualPlanetCommanderShipbuildingBonus, coalesce(VIR_PlanetProduction.PlanetCommanderGroundUnitBonus, 1.0) as ActualPlanetCommanderGroundUnitBonus, coalesce(VIR_SectorProduction.SectorCommanderConstructionBonus, 1.0) as ActualSectorCommanderConstructionBonus, coalesce(VIR_SectorProduction.SectorCommanderShipbuildingBonus, 1.0) as ActualSectorCommanderShipbuildingBonus, coalesce(VIR_SectorProduction.SectorCommanderGroundUnitBonus, 1.0) as ActualSectorCommanderGroundUnitBonus, FCT_Species.ProductionRateModifier, FCT_Species.ResearchRateModifier, FCT_Race.EconomicProdModifier, FCT_Race.ShipyardOperations, FCT_Population.Efficiency, (1 - (FCT_SystemBody.RadiationLevel / 10000)) as RadiationProductionModifier, (1 - (FCT_Population.UnrestPoints / 100)) as PoliticalStability, DIM_PopPoliticalStatus.ProductionMod, VIR_InstallationProduction.ConstructionTerms as ConstructionTerms, VIR_InstallationProduction.OrdnanceProductionTerms as OrdnanceProductionTerms, VIR_InstallationProduction.FighterProductionTerms as FighterProductionTerms, coalesce(VIR_GroundPopulationConstruction.GroundConstructionPower, 0) as GroundConstructionPower from FCT_Population left join (select VIR_CommanderBonuses.CommandID, VIR_CommanderBonuses.ConstructionBonus as PlanetCommanderConstructionBonus, VIR_CommanderBonuses.ShipbuildingBonus as PlanetCommanderShipbuildingBonus, VIR_CommanderBonuses.GroundUnitBonus as PlanetCommanderGroundUnitBonus from VIR_CommanderBonuses where VIR_CommanderBonuses.CommandType = 3) as VIR_PlanetProduction on VIR_PlanetProduction.CommandID = FCT_Population.PopulationID left join (select VIR_RacePopulations.PopulationID, 1 + (COALESCE(VIR_CommanderBonuses.ConstructionBonus, 1) - 1) * 0.25 as SectorCommanderConstructionBonus, 1 + (COALESCE(VIR_CommanderBonuses.ShipbuildingBonus, 1) - 1) * 0.25 as SectorCommanderShipbuildingBonus, 1 + (COALESCE(VIR_CommanderBonuses.GroundUnitBonus, 1) - 1) * 0.25 as SectorCommanderGroundUnitBonus from VIR_CommanderBonuses inner join FCT_RaceSysSurvey on VIR_CommanderBonuses.CommandID = FCT_RaceSysSurvey.SectorID and FCT_RaceSysSurvey.SectorID <> 0 inner join VIR_RacePopulations on FCT_RaceSysSurvey.SystemID = VIR_RacePopulations.SystemID where VIR_CommanderBonuses.CommandType = 4) as VIR_SectorProduction on VIR_SectorProduction.PopulationID = FCT_Population.PopulationID left join (select FCT_PopulationInstallations.PopID, ${capacityTerms('DIM_PlanetaryInstallation.ConstructionValue')} as ConstructionTerms, ${capacityTerms('DIM_PlanetaryInstallation.OrdnanceProductionValue')} as OrdnanceProductionTerms, ${capacityTerms('DIM_PlanetaryInstallation.FighterProductionValue')} as FighterProductionTerms from DIM_PlanetaryInstallation left join FCT_PopulationInstallations on FCT_PopulationInstallations.PlanetaryInstallationID = DIM_PlanetaryInstallation.PlanetaryInstallationID group by FCT_PopulationInstallations.PopID) as VIR_InstallationProduction on VIR_InstallationProduction.PopID = FCT_Population.PopulationID left join (select FCT_GroundUnitFormation.PopulationID, SUM(VIR_FormationConstruction.FormationConstructionRating * COALESCE(FCT_CommanderBonuses.BonusValue, 1)) as GroundConstructionPower from FCT_GroundUnitFormation left join (select FCT_GroundUnitFormationElement.FormationID, SUM(FCT_GroundUnitFormationElement.Units * FCT_GroundUnitClass.ConstructionRating) as FormationConstructionRating from FCT_GroundUnitFormationElement left join FCT_GroundUnitClass on FCT_GroundUnitFormationElement.ClassID = FCT_GroundUnitClass.GroundUnitClassID where FCT_GroundUnitFormationElement.FormationID in (select FCT_GroundUnitFormation.FormationID from FCT_GroundUnitFormation where FCT_GroundUnitFormation.PopulationID in (select VIR_RacePopulations.PopulationID from VIR_RacePopulations)) group by FCT_GroundUnitFormationElement.FormationID) as VIR_FormationConstruction on FCT_GroundUnitFormation.FormationID = VIR_FormationConstruction.FormationID left join FCT_Commander on FCT_Commander.CommandID = FCT_GroundUnitFormation.FormationID and FCT_Commander.CommanderType in (1,4) and FCT_Commander.CommandType = 5 left join FCT_CommanderBonuses on FCT_CommanderBonuses.BonusID = 5 and FCT_CommanderBonuses.CommanderID = FCT_Commander.CommanderID where FCT_GroundUnitFormation.PopulationID in (select VIR_RacePopulations.PopulationID from VIR_RacePopulations) group by FCT_GroundUnitFormation.PopulationID) as VIR_GroundPopulationConstruction on VIR_GroundPopulationConstruction.PopulationID = FCT_Population.PopulationID left join FCT_Race on FCT_Race.RaceID = FCT_Population.RaceID left join FCT_Species on FCT_Species.SpeciesID = FCT_Population.SpeciesID left join FCT_SystemBody on FCT_Population.SystemBodyID = FCT_SystemBody.SystemBodyID left join DIM_PopPoliticalStatus on FCT_Population.PoliticalStatus = DIM_PopPoliticalStatus.StatusID left join FCT_Game on FCT_Population.GameID = FCT_Game.GameID where FCT_Population.GameID = ${this.GameID} and FCT_Population.RaceID = ${this.RaceID}) as VIR_PopulationModifiers left join FCT_SystemBody on VIR_PopulationModifiers.SystemBodyID = FCT_SystemBody.SystemBodyID left join FCT_SystemBodyName on FCT_SystemBody.SystemBodyID = FCT_SystemBodyName.SystemBodyID and VIR_PopulationModifiers.RaceID = FCT_SystemBodyName.RaceID left join FCT_RaceSysSurvey on VIR_PopulationModifiers.SystemID = FCT_RaceSysSurvey.SystemID and VIR_PopulationModifiers.RaceID = FCT_RaceSysSurvey.RaceID left join FCT_Star on FCT_SystemBody.StarID = FCT_Star.StarID`)

        const { ranks } = await gates
        const source = await loadOrbitalOrdnance(this.database, { GameID: this.GameID, RaceID: this.RaceID, blocked })
        // The naval admin chain of the orbital term is the Production bonus at the Industrial share; it is read only when a fleet with orbital mining modules is at a colony the game counts it for (or may count it for).
        const admins = Object.keys(source.colonies).length ? await loadNavalAdmins(this.database, { GameID: this.GameID, RaceID: this.RaceID, bonusId: PRODUCTION_BONUS, share: 'Industrial', ranks, blocked }) : {}
        const orbital = orbitalOrdnanceTerms({ source, admins, populationIds: modifiers.map((modifier) => modifier.PopulationID) })

        return modifiers.reduce((map, modifier) => {
          const { ConstructionTerms, OrdnanceProductionTerms, FighterProductionTerms, ...row } = modifier
          const counts = { ConstructionPower: categoryCount(ConstructionTerms), OrdnanceProductionPower: categoryCount(OrdnanceProductionTerms), FighterProductionPower: categoryCount(FighterProductionTerms) }

          map[modifier.PopulationID] = { ...gateModifier({ ...row, ...counts }, blocked), OrbitalOrdnance: orbital[modifier.PopulationID] }

          return map
        }, {})
      }),
      default: {},
    },
  },
}
