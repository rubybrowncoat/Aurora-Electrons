// Fuel and maintenance-supply maths for the Logistics page. Sources and checks: docs/plans/aurcalcs/build-2.md § Logistics.

import { crewFraction } from './crew'
import { ZERO, add, fitsDouble, floorRatio, fromDouble, fromString, multiply, toNumber } from './decimal'
import { loadOrbitalCensus } from './orbital-census'
import { maintenanceClusters, shipFigures } from './maintenance-pools'
import { rangeFigure, roundToDecimal } from './math'
import { fleetCommandChain, wholeCapacity } from './minerals'
import { MINING_BONUS, MINING_WITHHELD } from './mining-data'
import { UNVERIFIED_SAVE, combine, envelope, getRule, isAvailable, ofRule, registerRule, ruleSupports, unavailable, valueOrNull } from './provenance'
import { totalOf } from './production'

// The racial "Maintenance Production Rate" is BP per facility per year; 1 MSP is 0.25 BP.
const MSP_PER_BP = 4
// A refinery turns 1 t of Sorium into 2,000 L of fuel.
export const LITRES_PER_TON = 2000
const HOURS_PER_YEAR = 8760
const SECONDS_PER_YEAR = HOURS_PER_YEAR * 3600
// Minerals behind 1 MSP (docs `maintenance`, confirmed by the mineral ledger). `name` is also the colony's stock column; `Deposit<name>` says whether its body holds that mineral.
export const MSP_MINERALS = [
  { name: 'Duranium', perMsp: 0.1 },
  { name: 'Uridium', perMsp: 0.05 },
  { name: 'Gallicite', perMsp: 0.1 },
]

const isNumber = (value) => typeof value === 'number' && Number.isFinite(value)

const MODIFIER_TEXT = 'the colony\'s production modifier'

// What a production figure lacks of the colony's modifier and the `terms` ([value, text]) it multiplies with it.
const productionGaps = (modifier, terms) => [...(isNumber(modifier) ? [] : [MODIFIER_TEXT]), ...terms.filter(([value]) => !isNumber(value)).map(([, text]) => text)]

const ONE = fromString('1')
const wholeFacilities = (colony) => colony.MspFacilityUnits === undefined ? (isNumber(colony.MaintenanceFacilities) && fitsDouble(colony.MaintenanceFacilities) ? floorRatio(fromDouble(colony.MaintenanceFacilities), ONE) : null) : colony.MspFacilityUnits

// Convert every saved installation amount before weighting and adding in decimal; keep the whole-unit count exact even when the displayed sum rounds to a nearby integer.
export const loadMspFacilities = async (database, { GameID, RaceID, colonies }) => {
  const [rows] = await database.query('select FCT_PopulationInstallations.PopID, FCT_PopulationInstallations.Amount, DIM_PlanetaryInstallation.MaintenanceValue from FCT_PopulationInstallations inner join FCT_Population on FCT_Population.PopulationID = FCT_PopulationInstallations.PopID and FCT_Population.GameID = FCT_PopulationInstallations.GameID left join DIM_PlanetaryInstallation on DIM_PlanetaryInstallation.PlanetaryInstallationID = FCT_PopulationInstallations.PlanetaryInstallationID where FCT_PopulationInstallations.GameID = :GameID and FCT_Population.RaceID = :RaceID order by FCT_PopulationInstallations.rowid', { replacements: { GameID, RaceID } })
  const sums = new Map()

  for (const row of rows) {
    if (row.MaintenanceValue === 0) continue
    const before = sums.has(row.PopID) ? sums.get(row.PopID) : ZERO

    try {
      sums.set(row.PopID, before !== null && isNumber(row.Amount) && isNumber(row.MaintenanceValue) ? add(before, multiply(fromDouble(row.Amount), fromDouble(row.MaintenanceValue))) : null)
    } catch (error) {
      if (!(error instanceof RangeError)) throw error
      sums.set(row.PopID, null)
    }
  }

  return colonies.map((colony) => {
    const sum = sums.has(colony.PopulationID) ? sums.get(colony.PopulationID) : ZERO

    return { ...colony, MaintenanceFacilities: sum === null ? null : toNumber(sum), MspFacilityUnits: sum === null ? null : floorRatio(sum, ONE) }
  })
}

// Current L/yr while production is on: whole refinery capacity x racial rate x the colony's production modifier, not a promise of a year's stock-limited output.
export const refineryOutput = (colony, modifier) => {
  const rule = 'logistics.refineryOutput'
  const refineries = isNumber(colony.Refineries) ? wholeCapacity(colony.Refineries, colony.RefineriesTerms) : null

  if (!isNumber(colony.FuelProdStatus)) {
    return unavailable({ rule, missing: ['whether fuel production is on'] })
  } else if (!colony.FuelProdStatus || refineries === 0) {
    return ofRule({ rule, value: 0, inputs: { present: [colony.FuelProdStatus ? 'the colony has no refineries' : 'fuel production is off'] } })
  }

  const missing = productionGaps(modifier, [[refineries, 'the colony\'s refineries'], [colony.FuelProduction, 'the race\'s fuel production rate']])

  return missing.length ? unavailable({ rule, missing }) : ofRule({ rule, value: refineries * colony.FuelProduction * modifier, inputs: { present: [MODIFIER_TEXT, 'the colony\'s refineries', 'the race\'s fuel production rate'] } })
}

// Current annualised refining rate while Sorium remains, including positive sub-tonne stocks. An increment's actual output can be stock-limited; its duration is not inferred here.
export const refineryYield = (colony, modifier) => {
  const output = refineryOutput(colony, modifier)

  if (isNumber(colony.Sorium)) {
    return colony.Sorium > 0 ? output : ofRule({ rule: 'logistics.refineryOutput', value: 0, inputs: { present: ['the colony has no Sorium'] } })
  }

  return isAvailable(output) && output.value === 0 ? output : unavailable({ rule: 'logistics.refineryOutput', missing: [...(isAvailable(output) ? [] : output.inputs.missing), 'the colony\'s Sorium stock'] })
}

// Years a colony's Sorium lasts at its refinery output (a result), as a 'logistics.soriumLasts' result: unavailable while the output or the stock is not known, and for a colony that refines nothing (the Sorium does not run down).
export const soriumLasts = (colony, output) => {
  const rule = 'logistics.soriumLasts'

  if (!isNumber(colony.Sorium)) {
    return unavailable({ rule, missing: ['the colony\'s Sorium stock'] })
  } else if (isAvailable(output) && !(output.value > 0)) {
    return unavailable({ rule, missing: ['a refinery output above 0 (the Sorium does not run down)'] })
  }

  return combine({ rule, parts: { output }, compute: (values) => colony.Sorium / (values.output / LITRES_PER_TON), inputs: { present: ['the colony\'s Sorium stock'] } })
}

// MSP/yr from whole facility units at the current rate; truncate the weighted unit sum before multiplying by the racial rate, modifier and MSP per BP. Fewer than one unit makes zero even when another production input is missing.
export const mspProduction = (colony, modifier) => {
  const rule = 'logistics.mspProduction'
  const facilities = wholeFacilities(colony)

  if (facilities === 0) {
    return ofRule({ rule, value: 0, inputs: { present: ['the colony has no whole maintenance facility units'] } })
  }

  const missing = productionGaps(modifier, [[facilities, 'the colony\'s maintenance facilities'], [colony.MSPProduction, 'the race\'s maintenance production rate']])

  return missing.length ? unavailable({ rule, missing }) : ofRule({ rule, value: facilities * colony.MSPProduction * MSP_PER_BP * modifier, inputs: { present: [MODIFIER_TEXT, 'the colony\'s maintenance facilities', 'the race\'s maintenance production rate'] } })
}

// NPR producers share their capital's minerals; these loaders do not provide that shared allocation.
export const mspStockGaps = (colony) => colony.NPR === 1 || colony.NPR === true ? ['the shared NPR capital mineral stock and its allocation across producing colonies'] : colony.NPR === 0 || colony.NPR === false ? [] : ['whether the race is an NPR']

// Actual output consumes the shared census gate, never a fresh surface-only or synthetic orbital total.
export const mspPopulated = (colony) => colony.MspPopulated || unavailable({ rule: 'logistics.mspPopulation', missing: ['the colony\'s shared population census'] })

// Actual production before the mineral draw; the potential rate remains mspProduction.
export const mspActiveProduction = (colony, modifier) => {
  const rule = 'logistics.mspProduction'
  const populated = mspPopulated(colony)

  if (colony.MaintProdStatus === 0) {
    return ofRule({ rule, value: 0, inputs: { present: ['maintenance production is off'] } })
  } else if (valueOrNull(populated) === false) {
    return combine({ rule, parts: { populated }, compute: () => 0 })
  } else if (!isNumber(colony.MaintProdStatus)) {
    return unavailable({ rule, missing: ['whether maintenance production is on'] })
  }

  const production = mspProduction(colony, modifier)

  return production.value === 0 ? production : combine({ rule, parts: { populated, production }, compute: (values) => values.populated ? values.production : 0 })
}

// Read the shared census once and retain both its population decision and selected-race attribution.
export const loadMspPopulation = async (database, { GameID, RaceID, colonies }) => {
  const census = await loadOrbitalCensus(database, { GameID, RaceID })
  const rule = 'logistics.mspPopulation'

  return colonies.map((colony) => {
    const entry = census.get(colony.PopulationID)
    let populated

    if (!entry) {
      populated = unavailable({ rule, missing: ['the colony\'s shared population census'] })
    } else if (valueOrNull(entry.hasPopulation) === false) {
      populated = combine({ rule, parts: { population: entry.hasPopulation }, compute: () => false })
    } else {
      const attribution = entry.raceMatches === true ? ofRule({ rule, value: true, inputs: { present: ['the colony belongs to the selected race'] } }) : unavailable({ rule, missing: ['the colony\'s race'] })

      populated = combine({ rule, parts: { population: entry.hasPopulation, attribution }, compute: (values) => values.population && values.attribution })
    }

    return { ...colony, MspPopulated: populated }
  })
}

// MSP a year the colony's present stock of each input mineral allows, null where the stockpile is not in the save. Mines on the colony's body add nothing here: a mine digs a finite amount a year from a deposit that may be slow or spent, so it is never read as unlimited supply (`allocateMsp`, msp-supply.js, counts what mining, packets and hauls add and when).
const mspMineralLimits = (colony) => MSP_MINERALS.map((mineral) => ({ name: mineral.name, msp: isNumber(colony[mineral.name]) ? Math.max(0, colony[mineral.name]) / mineral.perMsp : null }))

// The input mineral whose present stock holds a producing colony furthest below its production (the first on a tie), null while production or a stockpile is not known or no mineral holds it below production.
export const mspLimitingMineral = (colony, modifier) => {
  const production = mspActiveProduction(colony, modifier)

  if (!colony.MaintProdStatus || mspStockGaps(colony).length || !isAvailable(production)) {
    return null
  }

  const limits = mspMineralLimits(colony)

  if (limits.some((limit) => limit.msp === null)) {
    return null
  }

  const lowest = limits.reduce((best, limit) => (limit.msp < best.msp ? limit : best), limits[0])

  return lowest.msp < production.value ? lowest.name : null
}

// MSP/yr actually made, as a 'logistics.mspOutput' result: production on, and no more than the scarcest input mineral allows. Unavailable while the switch, the production or a stockpile that would limit it is not in the save; a colony making nothing makes 0.
export const mspOutput = (colony, modifier) => {
  const rule = 'logistics.mspOutput'

  const production = mspActiveProduction(colony, modifier)

  if (!isAvailable(production) || production.value === 0) {
    return combine({ rule, parts: { production }, compute: (values) => values.production })
  }

  const stockGaps = mspStockGaps(colony)

  if (stockGaps.length) {
    return unavailable({ rule, missing: stockGaps })
  }

  const limits = mspMineralLimits(colony)
  const unknown = limits.filter((limit) => limit.msp === null).map((limit) => `the colony's stock of ${limit.name}`)

  if (!isAvailable(production) || (production.value > 0 && unknown.length)) {
    return unavailable({ rule, missing: [...(isAvailable(production) ? [] : production.inputs.missing), ...unknown], present: production.inputs.present })
  }

  return combine({ rule, parts: { production }, compute: (values) => Math.min(values.production, ...limits.map(({ msp }) => (msp === null ? Infinity : msp))), inputs: { present: ['the colony\'s input mineral stock'] }, assumptions: ['The present stock alone: mines, orbital miners, packets and hauls are not counted', ...(mspLimitingMineral(colony, modifier) ? [`${mspLimitingMineral(colony, modifier)} limits the output to the stock held`] : [])] })
}

// The input minerals that hold a producing colony below full production; none while its production or a stockpile is not known.
export const mspMineralShortfall = (colony, modifier) => {
  const production = mspActiveProduction(colony, modifier)

  return colony.MaintProdStatus && !mspStockGaps(colony).length && isAvailable(production) ? mspMineralLimits(colony).filter(({ msp }) => msp !== null && msp < production.value).map(({ name }) => name) : []
}

// Keep the missing actual-output inputs when every colony is unavailable, rather than replacing them with an unnamed missing total.
const mspOutputTotal = (outputs) => {
  const total = totalOf('logistics.mspOutput', outputs, ['colony', 'colonies'])

  return total.unknown && !isAvailable(total.result) ? { ...total, result: unavailable({ rule: 'logistics.mspOutput', missing: [...new Set(outputs.flatMap((output) => output.inputs.missing))] }) } : total
}

// Tons the colony's facilities can maintain (docs `maintenance`, rule 6), as a number or null while any of its factors is not in the save (a colony with no facilities maintains 0 whatever else is missing). Never negative: a bombarded or rioting colony's modifier bottoms out at zero. The race's economic modifier is not a factor of the capacity: it multiplies the coverage of the tonnage there (`maintenanceLocations`).
export const facilityCapacity = (colony) => {
  if (colony.MaintenanceFacilities === 0) {
    return 0
  }

  const factors = [colony.MaintenanceFacilities, colony.MaintenanceCapacity, colony.Efficiency, colony.CapacityModifier]

  return factors.every(isNumber) ? Math.max(0, factors.reduce((product, factor) => product * factor, 1)) : null
}

// A stored column summed over rows, as { result, unknown, value, gap } under `rule`: a row whose figure is not a number, or whose `flags` (columns counting the ships behind it that the save does not describe) are above 0, is left out and counted. A row that is itself a sum may count, in `missingKey`, the members it left out: the row then stays in the sum as a partial figure, those members are counted as unknown and the result says so. `value` is the sum of the rest (null when no row has a figure), `gap` names what is missing, null when nothing is. Pass the singular and plural nouns as [one, many] for the count left out.
export const columnTotal = (rule, rows, key, label, nouns, flags = [], missingKey = null) => {
  const missingIn = (row) => (missingKey && row[missingKey] > 0 ? row[missingKey] : 0)
  const included = (row) => isNumber(row[key]) && !flags.some((flag) => row[flag] > 0)
  const results = rows.map((row) => {
    if (!included(row)) {
      return unavailable({ rule, missing: [label] })
    }

    const missing = missingIn(row)
    const assumptions = missing ? [`${missing} of the ${nouns[1]} ${missing === 1 ? 'has no figure and is not counted' : 'have no figure and are not counted'}`] : []

    return ofRule({ rule, value: row[key], inputs: { present: [label] }, assumptions })
  })
  const total = totalOf(rule, results, nouns)
  const unknown = rows.reduce((count, row) => count + (included(row) ? missingIn(row) : missingIn(row) || 1), 0)

  return { result: total.result, unknown, value: valueOrNull(total.result), gap: unknown ? `${label} of ${unknown} ${nouns[unknown === 1 ? 0 : 1]}` : null }
}

// The total only where every row has a figure: a partial sum would pass for the whole.
const wholeValue = (total) => (total.unknown ? null : total.value)

const CAPACITY_RULE = 'logistics.facilityCapacity'
const LOCATION_RULE = 'logistics.maintenanceLocation'
const STOCK_RULE = 'logistics.maintenanceStock'
const FLEET_RULE = 'logistics.maintainedFleet'

// Maintenance locations as the game groups them (`maintenanceClusters`, maintenance-pools.js): the pools of colonies with maintenance facilities and ships with undamaged maintenance modules, with the ships they maintain and the supply ships they draw on, and the places with no maintenance at all (colonies without facilities, ships with no pool). Ships use MSP where their pool is: its colonies by stock, then its supply ships, then their own. Commercial classes and craft in military hangars need none. Over capacity, every ship there is maintained at the coverage (capacity x the economic modifier / tons) and uses that share of its MSP. `ships`: the rows of `loadMaintenanceShips`; `modifierOf(PopulationID)`: the colony's overall production modifier, null where it is not in the save. A colony with no production figure stays out of the location's production, potential and blocked sums and is counted in `uncounted`; a location whose colonies all lack one has null for them (and for `net`) and unavailable `productionResult`, `potentialResult` and `netResult`. A ship whose class, cost, size or stock the save does not describe (`shipFigures`) leaves its figure out and is counted unknown. The tonnage, upkeep and capacity are whole figures or null: `capacity`, `tons`, `ships`, `required`, `rate`, `upkeep`, `net` and `runway` are null while an input is missing, each with a result (`capacityResult`, `tonsResult`, `upkeepResult`, `netResult`, `runwayResult`) that names it; `stock` and `supply` (the whole stock of the supply ships, which the maintenance step draws) are the sum of the rows that have a figure (null when none does) with `stockUnknown` and `supplyUnknown` counting the rest and a result saying so, and `supplyAbove` is the part of it above the class minimums. A colony that supports several pools is in each of them, so the rows' stock and production are summed over distinct colonies by the caller.
export const maintenanceLocations = ({ colonies, ships, modifierOf, maintenanceCapacity, economicModifier, noOverhauls = false }) => {
  const { clusters, places } = maintenanceClusters({ colonies, ships, capacityOf: facilityCapacity, racialCapacity: maintenanceCapacity })
  const groups = [
    ...clusters.map((cluster) => ({ key: cluster.key, pool: cluster, colonies: cluster.colonies, located: cluster.located, ships: cluster.ships, sources: cluster.sources })),
    ...places.map((place) => ({ key: place.key, pool: null, colonies: place.colonies, located: place.colonies, ships: place.ships, sources: [] })),
  ]

  return groups.map((location) => {
    const rows = (location.pool ? [...new Set([...location.pool.assigned, ...location.pool.supplyShips])] : location.ships).map((ship) => ({ ...ship, ...shipFigures(ship) }))
    const unknownSources = (kind) => location.sources.filter((source) => source.kind === kind && source.tons === null).length
    const surfaceUnknown = unknownSources('colony')
    const moduleUnknown = unknownSources('module')
    const surfaceCapacity = location.sources.filter((source) => source.kind === 'colony').reduce((total, source) => total + (source.tons ?? 0), 0)
    const capacityGaps = [...(surfaceUnknown ? [`the maintenance facility figures of ${surfaceUnknown} ${surfaceUnknown === 1 ? 'colony' : 'colonies'}`] : []), ...(moduleUnknown ? [`the undamaged maintenance modules of ${moduleUnknown} ${moduleUnknown === 1 ? 'ship' : 'ships'}${isNumber(maintenanceCapacity) ? '' : ' and the racial maintenance capacity'}`] : [])]
    const capacity = capacityGaps.length ? null : location.sources.reduce((total, source) => total + source.tons, 0)
    const capacityResult = capacity === null ? unavailable({ rule: CAPACITY_RULE, missing: capacityGaps }) : ofRule({ rule: CAPACITY_RULE, value: capacity, inputs: { present: ['the facilities and maintenance modules there'] } })
    const tonsTotal = columnTotal(FLEET_RULE, rows, 'MaintainedTons', 'the size of the maintained ships', ['ship', 'ships'], ['MaintainedUnknown', 'TonsUnknown'])
    const shipsTotal = columnTotal(FLEET_RULE, rows, 'MaintainedShips', 'the maintained ships', ['ship', 'ships'], ['MaintainedUnknown'])
    const requiredTotal = columnTotal(FLEET_RULE, rows, 'AnnualMSP', 'the maintenance cost of the ships', ['ship', 'ships'], ['MaintainedUnknown', 'AnnualUnknown'])
    const tons = wholeValue(tonsTotal)
    const required = wholeValue(requiredTotal)
    const modifierKnown = isNumber(economicModifier)
    const rate = tons === null ? null : tons > 0 ? (capacity === null || !modifierKnown ? null : Math.min(1, Math.max(0, capacity * economicModifier / tons))) : 1
    const rateGaps = tons === null ? [tonsTotal.gap] : tons > 0 && capacity === null ? capacityGaps : tons > 0 && !modifierKnown ? ['the race\'s economic modifier'] : []
    const upkeepGaps = [...(requiredTotal.gap ? [requiredTotal.gap] : []), ...rateGaps]
    const upkeepResult = noOverhauls === true ? ofRule({ rule: LOCATION_RULE, value: 0, inputs: { present: ['the game\'s No Overhauls option: the maintenance pass that draws upkeep does not run'] } }) : required === 0 ? ofRule({ rule: LOCATION_RULE, value: 0, inputs: { present: ['the ships there need no maintenance supplies'] } }) : upkeepGaps.length ? unavailable({ rule: LOCATION_RULE, missing: upkeepGaps }) : ofRule({ rule: LOCATION_RULE, value: required * rate, inputs: { present: ['the maintenance cost of the ships', 'the tonnage and the capacity there'] } })
    const upkeep = valueOrNull(upkeepResult)
    const outputs = location.colonies.map((colony) => mspOutput(colony, modifierOf(colony.PopulationID)))
    const potentials = location.colonies.map((colony) => mspProduction(colony, modifierOf(colony.PopulationID)))
    const made = mspOutputTotal(outputs)
    const possible = totalOf('logistics.mspProduction', potentials, ['colony', 'colonies'])
    const potential = valueOrNull(possible.result)
    const production = valueOrNull(made.result)
    // Output lost to input minerals running short, and which minerals.
    const blocked = location.colonies.reduce((total, colony, index) => total + (colony.MaintProdStatus && valueOrNull(mspPopulated(colony)) === true && isAvailable(potentials[index]) && isAvailable(outputs[index]) ? potentials[index].value - outputs[index].value : 0), 0)
    const missing = [...new Set(location.colonies.flatMap((colony) => mspMineralShortfall(colony, modifierOf(colony.PopulationID))))]
    const stock = columnTotal(STOCK_RULE, location.colonies, 'MaintenanceStockpile', 'the colony\'s maintenance stockpile', ['colony', 'colonies'])
    const supplyRows = rows.filter((row) => row.designated !== false)
    const supply = columnTotal(STOCK_RULE, supplyRows, 'SupplyMSP', 'the stock of the supply ships', ['ship', 'ships'], ['SupplyUnknown'])
    const supplyAbove = columnTotal(STOCK_RULE, supplyRows, 'SupplyAboveMinimum', 'the stock of the supply ships above their minimums', ['ship', 'ships'], ['SupplyUnknown'])
    const netResult = combine({ rule: LOCATION_RULE, parts: { production: made.result, upkeep: upkeepResult }, compute: (values) => values.production - values.upkeep, inputs: { present: ['the upkeep of the ships there'] } })
    const net = valueOrNull(netResult)
    const stockGaps = [stock.gap, supply.gap].filter(Boolean)
    // Years until the colonies' stock and the supply ships' stock run out; none to give while the net is not negative, unavailable while the stock is not whole.
    const runwayResult = net === null || net >= 0 ? null : stockGaps.length ? unavailable({ rule: LOCATION_RULE, missing: stockGaps }) : combine({ rule: LOCATION_RULE, parts: { stock: stock.result, supply: supply.result, net: netResult }, compute: (values) => (values.stock + values.supply) / -values.net, inputs: { present: ['the stock and the supply ships\' stock', 'the net MSP a year'] } })

    return {
      ...location,
      noOverhauls: noOverhauls === true,
      surfaceCapacity,
      capacity,
      economicModifier: modifierKnown ? economicModifier : null,
      capacityResult,
      tons,
      tonsResult: tons === null ? unavailable({ rule: FLEET_RULE, missing: [tonsTotal.gap || 'the size of the maintained ships'] }) : tonsTotal.result,
      ships: wholeValue(shipsTotal),
      shipRows: location.ships,
      required,
      rate,
      upkeep,
      upkeepResult,
      potential,
      production,
      potentialResult: possible.result,
      productionResult: made.result,
      netResult,
      uncounted: made.unknown,
      blocked,
      missing,
      stock: stock.value,
      stockResult: stock.result,
      stockUnknown: stock.unknown,
      supply: supply.value,
      supplyAbove: supplyAbove.value,
      supplyResult: supply.result,
      supplyUnknown: supply.unknown,
      net,
      runway: valueOrNull(runwayResult),
      runwayResult,
      // The warning level of the colonies that give one; a colony with none set does not warn.
      warningLevel: columnTotal(STOCK_RULE, location.colonies, 'WarningMSP', 'the warning level', ['colony', 'colonies']).value ?? 0,
    }
  })
}

// What the maintenance locations hold and make together. A colony can support several locations and a ship can be listed in more than one, so the stock, the production and the supply ships are summed over the distinct colonies and ships, never over the locations' own figures. Each figure comes with its result and the count of what the save does not give.
export const maintenanceSupplyTotals = (locations, modifierOf) => {
  const colonies = [...new Map(locations.flatMap((location) => location.colonies).map((colony) => [colony.PopulationID, colony])).values()]
  const ships = [...new Map(locations.flatMap((location) => location.shipRows).map((ship) => [ship.ShipID, { ...ship, ...shipFigures(ship) }])).values()]
  const made = mspOutputTotal(colonies.map((colony) => mspOutput(colony, modifierOf(colony.PopulationID))))
  const possible = totalOf('logistics.mspProduction', colonies.map((colony) => mspProduction(colony, modifierOf(colony.PopulationID))), ['colony', 'colonies'])
  const stock = columnTotal(STOCK_RULE, colonies, 'MaintenanceStockpile', 'the colony\'s maintenance stockpile', ['colony', 'colonies'])
  const supply = columnTotal(STOCK_RULE, ships.filter((ship) => ship.designated !== false), 'SupplyMSP', 'the stock of the supply ships', ['ship', 'ships'], ['SupplyUnknown'])
  const stocks = totalOf(STOCK_RULE, [stock.result, supply.result], ['stock', 'stocks'])

  return {
    stock: stock.value ?? 0,
    supply: supply.value ?? 0,
    stockResult: stocks.result,
    stockUnknown: stock.unknown + supply.unknown,
    production: valueOrNull(made.result),
    productionResult: made.result,
    uncounted: made.unknown,
    potential: valueOrNull(possible.result) ?? 0,
  }
}

// Fuel a class burns per ship and year at full power: engine power x litres per EP-hour.
export const fullPowerBurn = (shipClass) => shipClass.EnginePower * shipClass.FuelEfficiency * HOURS_PER_YEAR

// The rows of the page's harvesters query with the commander's Mining bonus left unknown (and `BonusWithheld` set to why) when `blocked` holds the Mining bonus, so no fuel rate rests on a bonus the save does not name as the planners expect.
export const gateHarvesterRows = (rows, blocked) => (blocked.has(MINING_BONUS) ? rows.map((row) => ({ ...row, MiningBonus: null, BonusWithheld: MINING_WITHHELD })) : rows)

// The naval admin Mining multiplier a harvester earns: its fleet's command up the chain, and for a fleet with no command the race's root command. `admins`: as `loadNavalAdmins` gives them; `ship`: { SystemID, NavalAdminCommandID }.
const harvesterChain = (admins, ship) => fleetCommandChain(admins, ship.SystemID, ship.NavalAdminCommandID)

// The multiplier, null while the chain is not known (`harvesterAdminGap` says why).
export const harvesterAdminBonus = (admins, ship) => harvesterChain(admins, ship).bonus

// Why the naval admin chain of a harvester is not known (a rank or a lookup row the save does not settle), as text, null when it is.
export const harvesterAdminGap = (admins, ship) => harvesterChain(admins, ship).unknown

// Reasons a harvester gives no fuel now, in the order the game tests them: no undamaged module, no room in the undamaged tanks (any room at all is filled), not at a gas giant or super-Jovian (found by the fleet's coordinates), no Sorium in the deposit. Null when it harvests.
// Three reasons mean an input is not known, and then the output is unknown rather than 0: modules or tanks the class rows do not give, and a body the race has not surveyed (the game harvests there; the deposit is not visible).
// `ship`: { Harvesters (undamaged modules, null when unknown), FuelCapacity (undamaged tanks, null when unknown), Fuel, SystemBodyID, Surveyed, SoriumAmount }.
const harvesterIdleReason = (ship) => {
  if (!Number.isFinite(ship.Harvesters)) {
    return 'Modules unknown'
  }

  if (ship.Harvesters <= 0) {
    return 'No working module'
  }

  if (!Number.isFinite(ship.FuelCapacity)) {
    return 'Tanks unknown'
  }

  if (!(ship.Fuel < ship.FuelCapacity)) {
    return 'Tanks full'
  }

  if (!ship.SystemBodyID) {
    return 'Not at a gas giant'
  }

  if (!ship.Surveyed) {
    return 'Not surveyed'
  }

  return ship.SoriumAmount > 0 ? null : 'No Sorium'
}

const UNKNOWN_REASONS = ['Modules unknown', 'Tanks unknown', 'Not surveyed']

// Whether an idle reason stands for a missing input (the output is then unknown, not 0).
const harvesterReasonIsUnknown = (reason) => UNKNOWN_REASONS.includes(reason)

// A rule's status for a save: the rule's own verification where it holds for the save's formula version (`loadFormulaVersion`, null when the save lacks the formula columns), otherwise an estimate.
const statusFor = (rule, version) => (ruleSupports(rule, version) === true ? getRule(rule).verification : 'estimated')

const assumptionsFor = (rule, version) => (ruleSupports(rule, version) === true ? [] : [UNVERIFIED_SAVE])

// What the commander's Mining bonus and the naval admin chain lack: the commander's bonus left unknown while the save's lookup row for it is not confirmed (`BonusWithheld`), and the chain's reason (`adminGap`).
const bonusGaps = (ship, adminGap) => [...(Number.isFinite(ship.MiningBonus) ? [] : [ship.BonusWithheld ? `the commander's Mining bonus (${ship.BonusWithheld})` : 'the commander\'s Mining bonus']), ...(adminGap ? [adminGap] : [])]

// The inputs of the unconstrained rate the save does not give.
const rateMissing = (ship, gaps = []) => [
  ...(Number.isFinite(ship.Harvesters) ? [] : ['the undamaged harvester modules']),
  ...(crewFraction(ship) === null ? ['the ship\'s crew'] : []),
  ...(!ship.SystemBodyID ? ['a gas giant or super-Jovian under the fleet'] : !ship.Surveyed ? ['the Sorium deposit (the body is not surveyed)'] : []),
  ...gaps,
]

// A harvester's unconstrained fuel per year, as a provenance result of 'logistics.harvesterOutput': undamaged modules x the racial rate x the commander's and naval admin Mining bonuses x the deposit's accessibility x the crew share. Unavailable (not 0) while the modules or the deposit are not known. Ignores the tanks: it is the rate at which the harvester works, not fuel that fits.
const harvesterRate = (ship, admin, version, gaps) => {
  const rule = 'logistics.harvesterOutput'
  const missing = rateMissing(ship, gaps)

  if (missing.length) {
    return unavailable({ rule, missing, present: ['the racial rate', 'the commander and naval admin bonuses', 'the crew'] })
  }

  const value = ship.Harvesters * ship.FuelProduction * ship.MiningBonus * admin * crewFraction(ship) * (ship.SoriumAccessibility || 0)

  return envelope({ value, status: statusFor(rule, version), rule, inputs: { present: ['the undamaged modules', 'the racial rate', 'the commander and naval admin bonuses', 'the crew', 'the deposit'] }, assumptions: assumptionsFor(rule, version) })
}

// One harvester's standing: why it works or not, its undamaged modules, tank room, unconstrained rate (a result and its value, null when unknown) and the years the rate takes to fill the room and the deposit's litres. `ship` is a row of the page's harvesters query; `admin` the naval admin multiplier (`harvesterAdminBonus`) and `adminGap` why it is not known (`harvesterAdminGap`); `version` the formula version.
export const harvesterBasis = (ship, { admin = 1, adminGap = null, version = null } = {}) => {
  const idle = harvesterIdleReason(ship)
  const crew = crewFraction(ship)
  const gaps = bonusGaps(ship, adminGap)
  const room = Number.isFinite(ship.FuelCapacity) ? Math.max(0, ship.FuelCapacity - ship.Fuel) : null
  const rate = harvesterRate(ship, admin, version, gaps)
  const perYear = rate.value
  const depositLitres = ship.Surveyed && Number.isFinite(ship.SoriumAmount) ? ship.SoriumAmount * LITRES_PER_TON : null

  return {
    idle,
    unknown: harvesterReasonIsUnknown(idle) || (idle === null && (crew === null || gaps.length > 0)),
    gaps,
    crew,
    modules: ship.Harvesters,
    classModules: ship.ClassHarvesters,
    capacity: ship.FuelCapacity,
    room,
    rate,
    perYear,
    depositLitres,
    fillYears: room === null || perYear === null ? null : room === 0 ? 0 : perYear > 0 ? room / perYear : null,
  }
}

// The fuel a harvester can add over `horizon` years, as { result, litres, limit }: its rate times the horizon, held first to the Sorium the deposit has and then to the room in its tanks (the game's order). `limit`: 'tanks', 'deposit' or 'rate' for what binds, null when the harvester gives nothing now. A harvester that cannot work for a known reason gives 0 litres; a missing module count, tank capacity or deposit gives an unavailable result with null litres, never 0. Each ship is taken against the whole deposit: `harvesterReport` holds a shared deposit to what it has.
// `drain` is the harvester's drain (`harvesterDrain` of utilities/fuel-donors.js). A drained harvester is emptied between harvests, so it is held instead to the room it can empty into: its own room now plus what its fleet passes on, the smaller of the free room of the ships it feeds (`drain.pool`) and its class rate over the horizon; and to its tanks once per construction cycle, the first lump into the room it has now and each later one into tanks emptied to the class minimum. Its `limit` is then 'tanks', 'fleet tanks', 'transfer rate', 'deposit' or 'rate'. Full tanks now do not stop it. Any other drain keeps the figure above.
export const harvesterObtainable = (basis, horizon, version = null, drain = null) => {
  const rule = 'logistics.harvesterObtainable'

  if (basis.unknown) {
    const missing = [
      ...(Number.isFinite(basis.modules) ? [] : ['the undamaged harvester modules']),
      ...(Number.isFinite(basis.capacity) ? [] : ['the undamaged tank capacity']),
      ...(basis.crew === null ? ['the ship\'s crew'] : []),
      ...basis.gaps,
      ...(basis.idle === 'Not surveyed' ? ['the Sorium deposit (the body is not surveyed)'] : []),
    ]

    return { result: unavailable({ rule, missing, present: ['the tank level', 'the harvester modules'] }), litres: null, limit: null }
  }

  const status = statusFor(rule, version)
  const assumptions = assumptionsFor(rule, version)
  const inputs = { present: ['the undamaged modules', 'the undamaged tanks', 'the tank level', 'the deposit'] }
  const drained = Boolean(drain) && drain.state === 'drained' && (basis.idle === null || basis.idle === 'Tanks full')
  // A harvester that works needs the deposit's Sorium and its rate: a deposit the save does not give (a drained harvester with full tanks over a body the race has not surveyed, say) leaves its fuel unknown, never held to 0.
  const noDeposit = () => ({ result: unavailable({ rule, missing: ['the Sorium deposit'], present: ['the tank level', 'the harvester modules'] }), litres: null, limit: null })

  if (drained) {
    if (basis.depositLitres === null || basis.perYear === null) {
      return noDeposit()
    }

    const transfer = Math.min(drain.pool, drain.rate * horizon * HOURS_PER_YEAR)
    const cycles = (horizon * SECONDS_PER_YEAR) / drain.cycleSeconds
    const bounds = [
      ['tanks', basis.room + Math.max(0, cycles - 1) * Math.max(0, basis.capacity - drain.minimum)],
      [drain.pool <= drain.rate * horizon * HOURS_PER_YEAR ? 'fleet tanks' : 'transfer rate', basis.room + transfer],
      ['deposit', basis.depositLitres],
      ['rate', basis.perYear * horizon],
    ]
    const litres = Math.min(...bounds.map(([, value]) => value))

    return { result: envelope({ value: litres, status, rule, inputs: { present: [...inputs.present, 'the drain into the fleet'] }, assumptions }), litres, limit: bounds.find(([, value]) => value === litres)[0] }
  }

  if (basis.idle) {
    return { result: envelope({ value: 0, status, rule, inputs, assumptions }), litres: 0, limit: null }
  }

  if (basis.depositLitres === null) {
    return noDeposit()
  }

  const litres = Math.min(basis.perYear * horizon, basis.depositLitres, basis.room)
  const limit = litres === basis.room ? 'tanks' : litres === basis.depositLitres ? 'deposit' : 'rate'

  return { result: envelope({ value: litres, status, rule, inputs, assumptions }), litres, limit }
}

// The fuel the harvesters of a fleet that are drained can add together: each is taken against the whole of the fleet's tanks, so their total is held to their own room plus the smaller of the free room of every ship they feed (each counted once) and their rates together over the horizon.
const fleetDrainCap = (entries, horizon) => {
  const pool = new Map(entries.flatMap(({ drain }) => drain.recipients.filter((recipient) => !recipient.harvester).map((recipient) => [recipient.ShipID, recipient.room])))
  const room = [...pool.values()].reduce((sum, value) => sum + value, 0)
  const rate = entries.reduce((sum, { drain }) => sum + drain.rate * horizon * HOURS_PER_YEAR, 0)

  return entries.reduce((sum, { basis }) => sum + basis.room, 0) + Math.min(room, rate)
}

// A race's harvesters over `horizon` years, one row per ship: the row of the query with `basis` fields, `obtainable` (a result), `obtainableLitres`, `limit`, `depositYears` (how long the body's deposit lasts at the rate of the ships that can fill their tanks now, null when any ship there is unknown) and `ships` and `overDeposit` for bodies shared by several. Ships over one body take from one deposit: the report's `knownLitres` holds each body's total to the deposit, of the ships whose output is known only. `unknown` counts ships whose output is unknown and `gaps` names what they lack (a lookup row, a rank, a crew); `litres` is the total of every ship and is null while any ship's output is unknown, never the lower bound of the known ones. `admins`: as `loadNavalAdmins` gives them; `version`: the formula version (`loadFormulaVersion`).
// `drains`: the drain of each harvester by ShipID (`harvesterDrains` of utilities/fuel-donors.js), null while it is not read. Each row has `drain` (null when not read or not given), `drained`, and for a drained ship `overFleet` when the drained ships of its fleet together would add more than the fleet's tanks take; their fleet's total is held to that. `drainUnknown` counts the harvesters whose drain is not known: they keep the figure held to their own tanks.
// `fullRate`: the harvesters' rate over the horizon held only to the deposits (shared per body as above), with no tank held against it: { litres (null while any rate is unknown), knownLitres, unknown }.
export const harvesterReport = (ships, { admins, horizon, version = null, drains = null }) => {
  const entries = ships.map((ship) => {
    const basis = harvesterBasis(ship, { admin: harvesterAdminBonus(admins, ship), adminGap: harvesterAdminGap(admins, ship), version })
    const drain = drains ? drains.get(ship.ShipID) || null : null
    const taken = harvesterObtainable(basis, horizon, version, drain)

    return { ship, basis, drain, taken, drained: taken.litres !== null && Boolean(drain) && drain.state === 'drained' && (basis.idle === null || basis.idle === 'Tanks full') }
  })
  const fleets = new Map()

  entries.filter((entry) => entry.drained).forEach((entry) => fleets.set(entry.ship.FleetID, [...(fleets.get(entry.ship.FleetID) || []), entry]))
  fleets.forEach((members, fleetId) => {
    const demand = members.reduce((sum, { taken }) => sum + taken.litres, 0)
    const cap = fleetDrainCap(members, horizon)

    fleets.set(fleetId, { members, demand, litres: Math.min(demand, cap), over: demand > cap })
  })

  const bodies = {}

  entries.filter(({ ship }) => ship.SystemBodyID).forEach(({ ship, basis, taken, drained }) => {
    const body = (bodies[ship.SystemBodyID] = bodies[ship.SystemBodyID] || { ships: 0, demand: 0, perYear: 0, unknown: 0, depositLitres: basis.depositLitres, full: 0, fullUnknown: 0 })

    body.ships++

    if (taken.litres === null) {
      body.unknown++
    } else if (!drained) {
      body.demand += taken.litres
    } else if (fleets.get(ship.FleetID).members[0].ship === ship) {
      body.demand += fleets.get(ship.FleetID).litres
    }

    if (basis.idle === null) {
      body.perYear += basis.perYear
    }

    if (basis.idle === null || basis.idle === 'Tanks full' || basis.idle === 'Tanks unknown') {
      if (basis.perYear === null || basis.depositLitres === null) {
        body.fullUnknown++
      } else {
        body.full += basis.perYear * horizon
      }
    } else if (harvesterReasonIsUnknown(basis.idle)) {
      body.fullUnknown++
    }
  })

  Object.values(bodies).forEach((body) => {
    body.litres = body.depositLitres === null ? body.demand : Math.min(body.demand, body.depositLitres)
    body.years = !body.unknown && body.depositLitres !== null && body.perYear > 0 ? body.depositLitres / body.perYear : null
    body.fullLitres = body.depositLitres === null ? body.full : Math.min(body.full, body.depositLitres)
  })

  const unknown = entries.filter(({ taken }) => taken.litres === null)
  const known = Object.values(bodies).reduce((sum, body) => sum + body.litres, 0)
  const fullKnown = Object.values(bodies).reduce((sum, body) => sum + body.fullLitres, 0)
  const fullUnknown = Object.values(bodies).reduce((sum, body) => sum + body.fullUnknown, 0)

  return {
    rows: entries.map(({ ship, basis, drain, taken, drained }) => {
      const body = bodies[ship.SystemBodyID] || null
      const fleet = drained ? fleets.get(ship.FleetID) : null

      return { ...ship, ...basis, fillYears: drained ? (basis.perYear > 0 ? (basis.room + drain.pool) / basis.perYear : null) : basis.fillYears, obtainable: taken.result, obtainableLitres: taken.litres, limit: taken.limit, depositYears: body ? body.years : null, ships: body ? body.ships : 0, overDeposit: body !== null && body.depositLitres !== null && body.demand > body.depositLitres, drain, drained, overFleet: fleet !== null && fleet.over }
    }),
    litres: unknown.length ? null : known,
    knownLitres: known,
    unknown: unknown.length,
    gaps: [...new Set(unknown.flatMap(({ taken }) => taken.result.inputs.missing))],
    drainUnknown: entries.filter(({ drain, taken }) => taken.litres !== null && (!drain || drain.state === 'unknown')).length,
    fullRate: { litres: fullUnknown ? null : fullKnown, knownLitres: fullKnown, unknown: fullUnknown },
  }
}

// The sum of `amount` over the class's components of one type: their count, or their count times each one's value (litres for fuel tanks).
const CLASS_PARTS = (type, amount) => `(select sum(${amount}) from FCT_ClassComponent inner join FCT_ShipDesignComponents on FCT_ShipDesignComponents.SDComponentID = FCT_ClassComponent.ComponentID where FCT_ClassComponent.ClassID = FCT_ShipClass.ShipClassID and FCT_ShipDesignComponents.ComponentTypeID = ${type})`
const PART_COUNT = 'FCT_ClassComponent.NumComponent'
const PART_LITRES = 'FCT_ClassComponent.NumComponent * FCT_ShipDesignComponents.ComponentValue'

// What the sizing of a harvester fleet reads of a saved harvester class: the race's classes with at least one harvester module, each with its modules, its fuel tanks in litres, its Transfer - Fuel systems, and its designation, refuelling rate and minimum fuel. The figures are the class's own: no ship's damage is applied.
export const loadSizingClasses = async (database, { GameID, RaceID }) => {
  const [rows] = await database.query(`select FCT_ShipClass.ShipClassID, FCT_ShipClass.ClassName, FCT_ShipClass.Obsolete, FCT_ShipClass.FuelTanker, FCT_ShipClass.RefuellingRate, FCT_ShipClass.MinimumFuel, ${CLASS_PARTS(32, PART_COUNT)} as Modules, coalesce(${CLASS_PARTS(3, PART_LITRES)}, 0) as Tanks, coalesce(${CLASS_PARTS(61, PART_COUNT)}, 0) as TransferSystems from FCT_ShipClass where FCT_ShipClass.GameID = ${GameID} and FCT_ShipClass.RaceID = ${RaceID} and ${CLASS_PARTS(32, PART_COUNT)} > 0 order by FCT_ShipClass.ClassName`)

  return Object.freeze(rows)
}

// The gas giants and super-Jovians of the systems the race knows, where a harvester can work, with the race's name for each and its Sorium: `Surveyed` 1 when the race has surveyed the body, and then `SoriumAmount` (t) and `SoriumAccessibility` (0 where the body holds none); a body the race has not surveyed keeps its deposit hidden (null), as the game hides it from the race.
export const loadSizingBodies = async (database, { GameID, RaceID }) => {
  const [rows] = await database.query(`select FCT_SystemBody.SystemBodyID, FCT_SystemBody.SystemID, FCT_SystemBody.BodyTypeID, FCT_SystemBody.BodyClass, FCT_SystemBody.PlanetNumber, FCT_SystemBody.OrbitNumber, FCT_Star.ComponentNumber, FCT_RaceSysSurvey.Name as SystemName, FCT_SystemBodyName.Name as SystemBodyName, case when FCT_SystemBodySurveys.SystemBodyID is null then 0 else 1 end as Surveyed, case when FCT_SystemBodySurveys.SystemBodyID is null then null else coalesce(FCT_MineralDeposit.Amount, 0) end as SoriumAmount, case when FCT_SystemBodySurveys.SystemBodyID is null then null else coalesce(FCT_MineralDeposit.Accessibility, 0) end as SoriumAccessibility from FCT_SystemBody inner join FCT_RaceSysSurvey on FCT_RaceSysSurvey.SystemID = FCT_SystemBody.SystemID and FCT_RaceSysSurvey.RaceID = ${RaceID} and FCT_RaceSysSurvey.GameID = ${GameID} left join FCT_Star on FCT_Star.StarID = FCT_SystemBody.StarID left join FCT_SystemBodyName on FCT_SystemBodyName.SystemBodyID = FCT_SystemBody.SystemBodyID and FCT_SystemBodyName.RaceID = ${RaceID} left join FCT_SystemBodySurveys on FCT_SystemBodySurveys.SystemBodyID = FCT_SystemBody.SystemBodyID and FCT_SystemBodySurveys.RaceID = ${RaceID} and FCT_SystemBodySurveys.GameID = ${GameID} left join FCT_MineralDeposit on FCT_MineralDeposit.SystemBodyID = FCT_SystemBody.SystemBodyID and FCT_MineralDeposit.MaterialID = 8 and FCT_MineralDeposit.GameID = ${GameID} where FCT_SystemBody.GameID = ${GameID} and FCT_SystemBody.BodyTypeID in (4, 5) order by FCT_RaceSysSurvey.Name, FCT_SystemBody.SystemBodyID`)

  return Object.freeze(rows)
}

// The race's Fuel Production rate (litres per harvester module per year) and the game's construction cycle in seconds, which a sizing rests on.
export const loadSizingRates = async (database, { GameID, RaceID }) => {
  const [rows] = await database.query(`select FCT_Race.FuelProduction, FCT_Game.MinConstructionPeriod as CycleSeconds from FCT_Race inner join FCT_Game on FCT_Game.GameID = FCT_Race.GameID where FCT_Race.GameID = ${GameID} and FCT_Race.RaceID = ${RaceID}`)

  return rows.length ? Object.freeze(rows[0]) : null
}

// A class rate under this many litres per hour serves recipients of 20 HS or less only, so storage ships larger than that take nothing from it.
const SIZING_LOW_RATE = 20000

// What keeps a harvester class from being emptied by the game into storage ships of its fleet that are not tankers (the Fleet refuel status), as condition codes: the class is not a tanker, has no Transfer - Fuel system, has no refuelling rate, or a rate under 20,000 LPH. Empty when the drain is automatic.
const cadenceGaps = (cls) => [...(Number(cls.FuelTanker) === 1 ? [] : ['not-tanker']), ...(cls.TransferSystems > 0 ? [] : ['no-transfer']), ...(cls.RefuellingRate > 0 ? [] : ['no-rate']), ...(cls.RefuellingRate > 0 && cls.RefuellingRate < SIZING_LOW_RATE ? ['low-rate'] : [])]

// The words of each condition and each reason a sizing gives.
export const SIZING_WORDS = Object.freeze({
  'deposit-hidden': 'The race has not surveyed the body: its deposit is not known, so the accessibility is the one entered and the deposit is not held against the output',
  'not-tanker': 'The class is not a tanker, so the game does not empty its tanks by itself; the figures assume they are emptied once per construction cycle',
  'no-transfer': 'The class has no Transfer - Fuel system, so the game does not empty its tanks by itself; the figures assume they are emptied once per construction cycle',
  'no-rate': 'The class refuelling rate is 0, so the game does not empty its tanks by itself; the figures assume they are emptied once per construction cycle',
  'low-rate': 'A class rate under 20,000 LPH serves storage ships of 20 HS or less only; the figures assume the storage ships are that small and take what the class rate passes',
  'made-unknown': 'Some production is not known, so the net demand is the most it can be',
  'draw-unknown': 'A harvester already at the body has a rate that is not known, so the deposit\'s runway is not given and the fuel over the horizon is the most it can be',
  'no-modules': 'The class has no harvester module',
  'no-accessibility': 'The body holds no Sorium the harvesters can reach',
  'no-rate-production': 'The race\'s fuel production rate is 0',
  'no-tank-room': 'The class keeps its whole tank as its minimum fuel, so nothing is harvested once per cycle',
})

// The size of a harvester fleet against a fuel demand, with a storage fleet to hold its surplus.
// `cls`: a row of `loadSizingClasses`. `racialRate`: FCT_Race.FuelProduction (L per module per year). `bonus`: the commander's and naval admin Mining bonuses multiplied. `deposit`: { litres, accessibility }, both null where the race has not surveyed the body, when `accessibility` (the one entered) stands in. `demand`: the fuel used per year; `made`: { litres, unknown } of what the race already makes (refineries and harvesters), taken off it. `storage`: the free room of the storage ships in litres. `existing`: the litres per year the other harvesters at the body are known to take from it, and `existingUnknown` how many of them take an amount that is not known. `cycleSeconds`: the construction cycle. `horizon`: years. `count`: the harvesters, null for the number the net demand needs.
// The result: `status` ('infeasible' when a harvester makes nothing, else 'sized'), `reasons` (why infeasible), `conditions` (what the figures rest on, as codes of SIZING_WORDS), `perShip` (the class's rate at the body) and `perShipHeld` with `heldBy` ('rate', 'tanks' or 'transfer rate'), `net` (the net demand per year), `required`, `count`, `gross` (the fleet's output per year), `surplus` (gross less net; negative is a shortfall), `fill` ({ state: 'fills', years } or { state: 'no-fill', shortfall }), `obtainable` ({ litres, limit } over the horizon: the fleet's output, held to the deposit left and, once the storage is full, to the net demand drawn from it) and `runway` (years the deposit lasts at this fleet's and the other harvesters' rate, null when not known or nothing draws). Fractions of a year are kept.
export const harvesterSizing = ({ cls, racialRate, bonus = 1, deposit, accessibility = null, demand, made = { litres: 0, unknown: false }, storage = 0, existing = 0, existingUnknown = 0, cycleSeconds, horizon = 1, count = null }) => {
  const hidden = deposit.accessibility === null
  const reach = hidden ? accessibility : deposit.accessibility
  const cadence = cadenceGaps(cls)
  const conditions = [...(hidden ? ['deposit-hidden'] : []), ...cadence, ...(made.unknown ? ['made-unknown'] : []), ...(existingUnknown > 0 && !hidden ? ['draw-unknown'] : [])]
  const cycles = SECONDS_PER_YEAR / cycleSeconds
  const perShip = cls.Modules * racialRate * bonus * reach
  const tanks = cycles * Math.max(0, cls.Tanks - (cls.MinimumFuel || 0))
  const transfer = cadence.some((code) => code !== 'low-rate') ? Infinity : cls.RefuellingRate * HOURS_PER_YEAR
  const caps = [['rate', perShip], ['tanks', tanks], ['transfer rate', transfer]]
  const perShipHeld = Math.min(...caps.map(([, value]) => value))
  const heldBy = caps.find(([, value]) => value === perShipHeld)[0]
  const net = Math.max(0, demand - made.litres)
  const reasons = [...(cls.Modules > 0 ? [] : ['no-modules']), ...(reach > 0 ? [] : ['no-accessibility']), ...(racialRate > 0 ? [] : ['no-rate-production']), ...(tanks > 0 ? [] : ['no-tank-room'])]

  if (reasons.length) {
    return { status: 'infeasible', reasons, conditions, perShip, perShipHeld: 0, heldBy, net, required: null, count: null, gross: 0, surplus: -net, fill: { state: 'no-fill', shortfall: net }, obtainable: { litres: 0, limit: null }, runway: null }
  }

  const required = Math.ceil(net / perShipHeld)
  const ships = count === null ? required : count
  const gross = ships * perShipHeld
  const surplus = gross - net
  const fill = surplus > 0 ? { state: 'fills', years: storage / surplus } : { state: 'no-fill', shortfall: -surplus }
  const left = deposit.litres === null ? null : Math.max(0, deposit.litres - existing * horizon)
  const bounds = [['rate', gross * horizon], ['storage', storage + Math.min(net, gross) * horizon], ...(left === null ? [] : [['deposit', left]])]
  const litres = Math.min(...bounds.map(([, value]) => value))
  const draw = gross + existing

  return { status: 'sized', reasons: [], conditions, perShip, perShipHeld, heldBy, net, required, count: ships, gross, surplus, fill, obtainable: { litres, limit: bounds.find(([, value]) => value === litres)[0] }, runway: deposit.litres === null || existingUnknown > 0 || draw <= 0 ? null : deposit.litres / draw }
}

// Litres or items at a readable precision, the number and its magnitude suffix apart for a range (`unit` is written beside it, its spacing included): { number: '5.3', magnitude: 'M', unit: ' L' }, so that `rangeText` writes the unit once.
export const compactFigure = (value, unit = '') => {
  const size = Math.abs(value)
  const negative = value < 0

  if (size >= 1e9) {
    return rangeFigure(roundToDecimal(value / 1e9, 2), { magnitude: 'bn', unit, negative })
  } else if (size >= 1e6) {
    return rangeFigure(roundToDecimal(value / 1e6, 1), { magnitude: 'M', unit, negative })
  } else if (size >= 1e3) {
    return rangeFigure(roundToDecimal(value / 1e3, 1), { magnitude: 'k', unit, negative })
  }

  return rangeFigure(roundToDecimal(value, 0), { unit, negative })
}

// Litres or items at a readable precision: 2.5 bn, 1.2 M, 3.4 k.
export const compact = (value) => {
  const figure = compactFigure(value)

  return figure.magnitude ? `${figure.number} ${figure.magnitude}` : figure.number
}

// The rule registry for the Logistics page's figures, with the evidence in docs/plans/aurcalcs/build-2.md § Logistics.
const LOGISTICS_VERSIONS = ['3.3.x']
// The two harvester rules a played save of the line reproduces: its stored tank levels equal the rule's fuel over the gap between two saves (scripts/check-harvesters.js with --since).
const HARVESTER_VERSIONS = ['3.3.x']
const LEDGER = 'matches the Sorium the game\'s mineral ledger logs for fuel refining'

registerRule({
  id: 'logistics.refineryOutput',
  versions: ['3.3.x'],
  units: 'L/yr',
  verification: 'confirmed',
  structure: ['FCT_Population.Refineries, FuelProduction, FuelProdStatus', 'the colony\'s production modifier'],
  note: `Whole refinery capacity times the racial rate times the colony's production modifier, while production is on and Sorium remains. The corresponding Sorium use ${LEDGER}. Positive stocks below one tonne still support refining. The annualised rate is not the fuel made over a stock-limited increment.`,
})

registerRule({
  id: 'logistics.soriumLasts',
  versions: LOGISTICS_VERSIONS,
  units: 'years',
  verification: 'estimated',
  structure: ['FCT_Population.Sorium', 'logistics.refineryOutput'],
  note: 'The colony\'s Sorium stock over the tonnes its refineries use a year (their output over 2,000 L a tonne). Sorium that is mined or delivered meanwhile is not counted; the figure is not compared with a stored value.',
  assumptions: ['No Sorium is mined or delivered to the colony meanwhile'],
})

registerRule({
  id: 'logistics.mspProduction',
  versions: LOGISTICS_VERSIONS,
  units: 'MSP/yr',
  verification: 'confirmed',
  structure: ['FCT_Population.MaintenanceFacilities, MSPProduction, MaintProdStatus', 'the colony\'s production modifier'],
  note: 'The colony\'s maintenance facilities are added up in exact decimal arithmetic, each installation\'s amount times its maintenance value. The weighted maintenance facility sum is truncated once to a whole count before multiplying by the racial BP rate, 4 MSP per BP and the production modifier. Whether production is on and what the available minerals allow are applied separately to the output.',
})

registerRule({
  id: 'logistics.mspPopulation',
  versions: LOGISTICS_VERSIONS,
  units: '',
  verification: 'estimated',
  structure: ['population.orbitalCensus', 'the colony\'s selected-race attribution'],
  note: 'Maintenance supply production runs only while the colony\'s surface and orbital population together is above 0 and the colony belongs to the selected race. Where the population or the colony\'s race cannot be read, the output is not known, unless production is switched off or the colony has less than one whole maintenance facility, which makes it 0.',
  assumptions: ['Ark fleets stay at the colonies where the save has them; population stays at its present level'],
})

registerRule({
  id: 'logistics.mspOutput',
  versions: LOGISTICS_VERSIONS,
  units: 'MSP/yr',
  verification: 'estimated',
  structure: ['FCT_Population stockpiles and surface population', 'FCT_Race.NPR', 'the Ark ships\' orbital population'],
  note: 'With production on and surface plus orbital population positive, a player race\'s production is held to what the present input mineral stock allows, naming the limiting mineral. An NPR needs the shared capital mineral stock and its allocation across producing colonies, which this forecast does not read. Mining, packets and hauls are kept apart from this figure.',
  assumptions: ['Only the present stockpile supplies the input minerals'],
})

registerRule({
  id: 'logistics.facilityCapacity',
  versions: LOGISTICS_VERSIONS,
  units: 't',
  verification: 'estimated',
  structure: ['FCT_Population.MaintenanceFacilities, MaintenanceCapacity, Efficiency, CapacityModifier'],
  note: 'Facilities times the racial capacity times the colony\'s efficiency and modifiers, never negative, from the game\'s documentation; the maintenance location cuts it to a whole number of tons. Not compared with a stored figure.',
})

registerRule({
  id: 'logistics.fuelStock',
  versions: LOGISTICS_VERSIONS,
  units: 'L',
  verification: 'confirmed',
  structure: ['FCT_Population.FuelStockpile', 'FCT_Ship.Fuel'],
  note: 'The stored fuel of the colonies, tankers and other ships, summed as stored.',
})

registerRule({
  id: 'logistics.maintenanceStock',
  versions: LOGISTICS_VERSIONS,
  units: 'MSP',
  verification: 'confirmed',
  structure: ['FCT_Population.MaintenanceStockpile, WarningMSP', 'FCT_Ship.CurrentMaintSupplies and FCT_ShipClass.MinimumSupplies of the supply ships'],
  note: 'The stored maintenance stockpiles of the colonies that support a location and the whole stock of the supply ships there, summed as stored. The class minimum of a supply ship is kept apart: the maintenance step draws the whole stock.',
})

registerRule({
  id: 'logistics.maintainedFleet',
  versions: LOGISTICS_VERSIONS,
  units: 't, MSP/yr',
  verification: 'estimated',
  structure: ['FCT_ShipClass.Commercial, Size, Cost, SupplyShip', 'FCT_Ship.MaintenanceState, MothershipID'],
  note: 'The tonnage and yearly supplies of the ships a location maintains. A ship counts when its class is not commercial and it is not in a military hangar; a non-commercial supply ship counts whether it is in a hangar or not. Each needs a quarter of its class\'s cost in MSP a year, or the whole cost while it is overhauling. A ship the save does not describe is left out of the sums.',
  assumptions: ['A military class in no hangar is maintained where its fleet is', 'Ships in a training command and ships in a yard task are maintained like the rest'],
})

registerRule({
  id: 'logistics.maintenanceLocation',
  versions: LOGISTICS_VERSIONS,
  units: 'MSP/yr, t, years',
  verification: 'estimated',
  structure: ['FCT_Fleet.Xcor, Ycor, SystemID', 'FCT_ShipClass.Commercial, Size', 'FCT_Population maintenance columns', 'logistics.maintenancePool'],
  note: 'Capacity, upkeep, net MSP and runway of the ships and colonies of one maintenance location, grouped as the game groups them. Ship upkeep is scaled by coverage. Runway divides the stock and supply ships\' stock by upkeep less the mineral-limited output from whole facility units. It is given only while the net is negative, and it is not known while the production or a stock is not known.',
  assumptions: ['Ships use the supplies of their location: its colonies, then its supply ships, then their own', 'A ship in a military hangar needs none'],
})

registerRule({
  id: 'logistics.fullPowerBurn',
  versions: LOGISTICS_VERSIONS,
  units: 'L/yr per ship',
  verification: 'estimated',
  structure: ['FCT_ShipClass.EnginePower, FuelEfficiency'],
  note: 'Engine power times the fuel per engine-power hour times the hours of a year: the burn of a ship at full power all year, an upper bound. The save does not hold how long fleets run their engines, so the figure shown is a range.',
  assumptions: ['The ship runs its engines at full power for every hour of the year'],
})

registerRule({
  id: 'logistics.harvesterOutput',
  versions: HARVESTER_VERSIONS,
  units: 'L/yr per ship',
  verification: 'confirmed',
  structure: ['FCT_ClassComponent and FCT_DamagedComponent (the undamaged harvester modules)', 'FCT_Race.FuelProduction', 'FCT_Ship.CurrentCrew, FCT_ShipClass.Crew', 'FCT_CommanderBonuses (Mining) and the naval admin chain', 'FCT_MineralDeposit.Accessibility of the body at the fleet\'s coordinates'],
  note: 'Undamaged modules times the racial Fuel Production rate (not the component value) times commander and naval administration Mining bonuses, deposit accessibility, and crew share when short-crewed; a fleet with no naval admin command uses the race\'s root command.',
})

registerRule({
  id: 'logistics.harvesterObtainable',
  versions: HARVESTER_VERSIONS,
  units: 'L',
  verification: 'confirmed',
  structure: ['logistics.harvesterOutput', 'FCT_Ship.Fuel and the undamaged FuelStorage components (FCT_ClassComponent, FCT_DamagedComponent)', 'FCT_MineralDeposit.Amount', 'fuelService.harvesterDrain'],
  note: 'Caps unconstrained harvester output over the chosen horizon by the Sorium left in the deposit (2,000 litres per tonne) and the free room in undamaged fuel tanks. Harvesting lands once per construction cycle into the room the ship has then, so a harvester the game drains into its fleet is capped instead by its own room plus the free room of the ships it feeds (counted once per fleet), by its class refuelling rate over the horizon, and by its tanks emptied to the class minimum once per cycle.',
  assumptions: ['The deposit\'s accessibility holds over the horizon: it falls once less than half of the original amount is left, and that is not applied', 'Ships over one deposit take it in turn, so a body\'s total is held to the deposit and each ship\'s own figure is taken against all of it', 'The ship stays where it is, with its modules, crew and commanders, over the horizon', 'Drained harvesters of one fleet share the free room of the ships they feed, so the fleet\'s total is held to it and each ship\'s own figure is taken against all of it'],
})

registerRule({
  id: 'logistics.harvesterSizing',
  versions: HARVESTER_VERSIONS,
  units: 'L',
  verification: 'estimated',
  structure: ['logistics.harvesterOutput', 'logistics.harvesterObtainable', 'fuelService.harvesterDrain', 'FCT_ClassComponent and FCT_ShipDesignComponents (the class\'s harvester modules, fuel tanks and Transfer - Fuel systems)', 'FCT_ShipClass.FuelTanker, RefuellingRate, MinimumFuel', 'FCT_Race.FuelProduction', 'FCT_SystemBodySurveys and FCT_MineralDeposit (the body\'s Sorium)', 'FCT_Game.MinConstructionPeriod'],
  note: 'Sizes a harvester fleet of one saved class at one body against a fuel demand. Each harvester makes its modules times the racial Fuel Production rate, the Mining bonuses entered and the deposit\'s accessibility, held to its tanks emptied to the class minimum once per construction cycle and, where the game empties them into the fleet, to its class refuelling rate. The net demand is the demand less what the race already makes; the harvesters needed are the net demand over one harvester\'s output, rounded up. The surplus fills the storage in its free room over the surplus per year, in fractions of a year; with no surplus the storage never fills. Over the horizon the output is held to the deposit left after the other harvesters there and, once the storage is full, to the demand drawn from it.',
  assumptions: ['The harvesters are fully crewed and undamaged, with the Mining bonuses entered', 'The harvesters hold the Fleet refuel status beside storage ships that are not tankers in the same fleet at the body, and the storage takes what the class rate passes; a class rate under 20,000 LPH serves storage ships of 20 HS or less only, so the sizing then marks itself conditional on storage that small', 'The deposit\'s accessibility holds over the horizon: its fall once less than half of the original amount is left is not applied', 'The demand is drawn from the storage at an even rate'],
})
