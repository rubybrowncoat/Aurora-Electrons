// How the Mineral Outlook page's figures are built as provenance results (utilities/provenance.js): what the race holds, what its mines take, a mineral's production, use, net and runway, a deposit's forecast, the stockpile projection and the industry queue's demand. The plain numbers stay in minerals.js (`surfaceRate`, `orbitalMinerRate`, `depositForecast`, `stockProjection`, `annualQueueDemand`); each builder here checks that the inputs it reads are there, calls them, and returns a result that names its rule, its missing inputs and its assumptions. A figure with a missing input is unavailable (a dash on screen), never 0.

import { CATEGORIES, UNMODELLED } from './legacy-consumption'
import { CRITICAL_RUNWAY_YEARS, WARNING_RUNWAY_YEARS, depositForecast, orbitalChainGap, orbitalMinerRate, stockProjection, surfaceRate } from './minerals'
import { STATUS, combine, envelope, isAvailable, ofRule, registerRule, sumResults, unavailable, valueOrNull } from './provenance'

const VERSIONS = ['3.3.x']
// The two rates a played save of the line reproduces against the game's own mineral ledger (scripts/check-orbital-mining.js on the played saves).
const LEDGER_VERSIONS = ['3.3.x']

registerRule({
  id: 'mineral.stock',
  versions: VERSIONS,
  units: 't',
  verification: 'confirmed',
  structure: ['FCT_Population (a column per mineral)', 'FCT_ShipCargo.CargoTypeID, CargoID, Amount', 'FCT_MassDriverPackets (a column per mineral)'],
  note: 'Sums the race\'s colony stockpiles, freighter cargo holds, and mass-driver packets in flight. Any colony missing a stored stockpile leaves the total unknown.',
})

registerRule({
  id: 'mineral.surfaceRate',
  versions: LEDGER_VERSIONS,
  units: 't/yr',
  verification: 'confirmed',
  structure: ['DIM_PlanetaryInstallation.MiningProductionValue, Workers, CivilianInstallation', 'FCT_PopulationInstallations.Amount', 'FCT_Race.MineProduction', 'FCT_MineralDeposit.Accessibility', 'FCT_Population.Efficiency, UnrestPoints', 'FCT_SystemBody.RadiationLevel', 'DIM_PopPoliticalStatus.ProductionMod', 'FCT_Commander, FCT_CommanderBonuses'],
  note: 'Yearly tonnage mined by a colony\'s mines from a deposit at current accessibility. Manned mines scale with colony efficiency, stability, and political status; automated mines and civilian complexes do not; radiation, the governor\'s Mining bonus and a quarter of the sector commander\'s scale every kind of mine. The capacity of each kind of mine is rounded down to a whole number.',
})

registerRule({
  id: 'mineral.orbitalRate',
  versions: LEDGER_VERSIONS,
  units: 't/yr',
  verification: 'estimated',
  structure: ['FCT_ShipClass.MiningModules, Crew', 'FCT_Ship.CurrentCrew', 'FCT_Race.MineProduction, MaximumOrbitalMiningDiameter', 'FCT_MineralDeposit.Accessibility', 'FCT_SystemBody.Radius', 'FCT_Commander, FCT_CommanderBonuses', 'FCT_NavalAdminCommand'],
  note: 'Estimated yearly tonnage mined by an orbital miner: mining modules times race mine production, commander and naval-admin Mining bonuses, crew ratio, and deposit accessibility, provided the body diameter does not exceed the orbital mining limit. Class module counts are used without subtracting damaged modules, and on a deposit mined below half of its original amount the estimate may read slightly low.',
})

registerRule({
  id: 'mineral.miningRate',
  versions: ['x'],
  units: 't/yr',
  verification: 'confirmed',
  structure: ['the colonies\' and orbital miners\' rows of one deposit or mineral'],
  note: 'The sum of the rates of the colonies and orbital miners on one deposit, or of one mineral\'s deposits: as certain as the least certain rate in the sum, and unavailable while any of them is.',
})

registerRule({
  id: 'mineral.flowPerYear',
  versions: VERSIONS,
  units: 't/yr',
  verification: 'estimated',
  structure: ['FCT_RaceMineralData.MineralID, MineralDataType, Amount, Time', 'FCT_Game.GameTime'],
  note: 'Annual production or use over the chosen ledger window, scaled to 365 days and adding unlogged mining where colonies buy civilian output for mass-driver export; inter-colony transfers are excluded. For a save without a ledger, production is the output of the mines, and use is modelled from the industry queue, the refineries, the maintenance facilities and the shipyards; ground unit training is not counted.',
  assumptions: ['the rate of the ledger window holds for a year'],
})

registerRule({
  id: 'mineral.net',
  versions: ['x'],
  units: 't/yr',
  verification: 'estimated',
  structure: ['production and use of the same mineral'],
  note: 'A mineral\'s yearly production less its use, each at the rate of the ledger window, or as modelled when the save has no ledger.',
})

registerRule({
  id: 'mineral.runway',
  versions: ['x'],
  units: 'years',
  verification: 'estimated',
  structure: ['the mineral\'s stock and cargo in transit', 'its yearly net'],
  note: 'Total stock plus minerals in transit divided by yearly net drain. Minerals breaking even or growing have an unlimited runway.',
})

registerRule({
  id: 'mineral.runwayStatus',
  versions: ['x'],
  units: '',
  verification: 'assumed',
  structure: ['the mineral\'s runway, production and use'],
  note: `The page's own bands over the runway: critical under ${CRITICAL_RUNWAY_YEARS} years, a warning under ${WARNING_RUNWAY_YEARS}, otherwise falling; a mineral that holds or grows is growing, and one with no production or use shows No activity. The bands are a planning choice, not a game rule.`,
})

registerRule({
  id: 'mineral.depositForecast',
  versions: ['2.7.x'],
  units: 'years',
  verification: 'estimated',
  structure: ['FCT_MineralDeposit.Amount, Accessibility, HalfOriginalAmount, OriginalAcc', 'the deposit\'s mining rate'],
  note: 'Projected deposit lifetime assuming fixed mining capacity: output stays flat above half the original deposit, then falls as accessibility drops toward 0.1. Ground surveys can raise accessibility without updating original tonnage.',
  assumptions: ['Mining capability and other flows hold; the decline is worked as a smooth curve, not replayed increment by increment for each mine', 'Per-increment accessibility rounding is omitted; no error bound is proven'],
})

registerRule({
  id: 'mineral.stockProjection',
  versions: ['2.7.x'],
  units: 't',
  verification: 'estimated',
  structure: ['the mineral\'s stock and cargo in transit', 'its deposits\' forecasts', 'its other production and its use'],
  note: 'The stockpile over the coming years: today\'s stock and minerals in transit, plus what the mines deliver as their deposits run down, plus other production less use at today\'s rates.',
  assumptions: ['Mining capability, other production and all use stay fixed', 'The deposits decline along a smooth curve, without the game\'s rounding for each increment and each mine, and no error bound is proven'],
})

registerRule({
  id: 'mineral.queueDemand',
  versions: ['3.3.x'],
  units: 't',
  verification: 'estimated',
  structure: ['FCT_IndustrialProjects.ProjectID, Pause, Amount, ProdPerUnit, Percentage, Queue, <mineral>', 'each colony\'s production capacity (production.populationCapacity)', 'FCT_Game.MinConstructionPeriod'],
  note: 'Estimated mineral demand from queued and active industrial projects across complete minimum construction periods in the next year.',
  assumptions: ['The minimum construction period, capacities and project shares stay fixed for the year', 'Input minerals, fuel and conversion-source installations are unlimited: the figure is what the capacity would use, not a forecast of what the stock lets finish', 'No project is added; the final incomplete increment of the year is not counted'],
})

const finite = (value) => typeof value === 'number' && Number.isFinite(value)

const LABELS = {
  ManualMineCount: 'manned mines',
  AutomatedMineCount: 'automated mines',
  CivilianMineCount: 'civilian mining complexes',
  MineProduction: 'the race\'s mine production',
  Accessibility: 'accessibility',
  GovernorBonus: 'the governor\'s Mining bonus',
  SectorBonus: 'the sector commander\'s Mining bonus',
  Efficiency: 'colony efficiency',
  StabilityModifier: 'colony stability',
  RadiationModifier: 'radiation',
  PoliticalModifier: 'political status',
  MiningModules: 'mining modules',
  CommanderBonus: 'the commander\'s Mining bonus',
  Diameter: 'body diameter',
  MaximumOrbitalMiningDiameter: 'the race\'s orbital mining limit',
  ClassCrew: 'the class crew',
  CurrentCrew: 'the ship\'s crew',
  Amount: 'deposit amount',
  HalfOriginalAmount: 'half the original amount',
  OriginalAcc: 'original accessibility',
}

const BONUS_FIELDS = ['GovernorBonus', 'SectorBonus', 'CommanderBonus']

const labelled = (fields, row) => fields.filter((field) => !finite(row[field])).map((field) => `${LABELS[field] || field}${row.BonusWithheld && BONUS_FIELDS.includes(field) ? ` (${row.BonusWithheld})` : ''}`)

const SURFACE_FIELDS = ['ManualMineCount', 'AutomatedMineCount', 'CivilianMineCount', 'MineProduction', 'Accessibility', 'GovernorBonus', 'SectorBonus', 'Efficiency', 'StabilityModifier', 'RadiationModifier', 'PoliticalModifier']

// What a colony's mines take a year from the deposit its row names, as a result of 'mineral.surfaceRate': `owned` leaves out civilian complexes the race does not buy from (`surfaceRate`). A column the row lacks makes it unavailable. It is confirmed unless radiation is not neutral (it scales every kind of mine), stability or political status is not neutral for manned mines, or automated mines work at a colony below full efficiency, which the rule was not checked on.
export const surfaceRateResult = (row, owned = true) => {
  const missing = labelled(SURFACE_FIELDS, row)

  if (missing.length) {
    return unavailable({ rule: 'mineral.surfaceRate', missing })
  }

  const value = surfaceRate(row, owned)
  if (!finite(value)) return unavailable({ rule: 'mineral.surfaceRate', missing: ['the installation amounts or mining values of the colony'] })

  const assumptions = []
  const manned = row.ManualMineCount > 0
  const mines = manned || row.AutomatedMineCount > 0 || row.CivilianMineCount > 0

  if (mines && row.RadiationModifier !== 1) {
    assumptions.push('radiation scales the mines\' output as the game documents, a case no saved game has checked')
  }

  if (manned && (row.StabilityModifier !== 1 || row.PoliticalModifier !== 1)) {
    assumptions.push('stability and political status scale manned mines as the game documents, a case no saved game has checked')
  }

  if (row.AutomatedMineCount > 0 && row.Efficiency < 1) {
    assumptions.push('automated mines are not slowed by a colony below full efficiency')
  }

  return envelope({ value, status: assumptions.length ? STATUS.ESTIMATED : STATUS.CONFIRMED, rule: 'mineral.surfaceRate', inputs: { present: ['the colony\'s mines and modifiers'] }, assumptions })
}

const ORBITAL_FIELDS = ['MiningModules', 'MineProduction', 'CommanderBonus', 'Accessibility', 'Diameter', 'MaximumOrbitalMiningDiameter', 'ClassCrew']

// What an orbital miner takes a year from the deposit its row names, as a result of 'mineral.orbitalRate' (`orbitalMinerRate`, with the naval admins' chain bonus). A column the row lacks makes it unavailable.
export const orbitalRateResult = (row, navalAdmins) => {
  const chain = orbitalChainGap(row, navalAdmins)
  const missing = [...labelled(ORBITAL_FIELDS, row), ...(row.ClassCrew > 0 ? labelled(['CurrentCrew'], row) : []), ...(chain ? [chain] : []), ...(row.LocationUnknown ? (row.LocationInputs ? row.LocationInputs.split('|').filter(Boolean) : ['the orbital miner\'s coordinate-associated colony']) : [])]

  return missing.length ? unavailable({ rule: 'mineral.orbitalRate', missing }) : ofRule({ rule: 'mineral.orbitalRate', value: orbitalMinerRate(row, navalAdmins), inputs: { present: ['the ship\'s mining modules and crew'] } })
}

// The rates of a deposit's sources, or of a mineral's, as one result of 'mineral.miningRate'; an empty list is a real 0.
export const miningSum = (results) => sumResults({ rule: 'mineral.miningRate', results })

// A mineral's holdings as `{ stock, transit, held }` results of 'mineral.stock'. `stockpile`: the summed colony row by mineral name, null where no colony row exists or a colony records none (the read leaves a partial sum out); a value that is not a number is unavailable. `cargo`: tonnes in ships' holds by material id, null for a material whose hold amount is not recorded; a material with no key has no cargo (0). `packets`: `{ Packets, <mineral name> }` for the mass-driver packets in flight, `Packets` their count, the mineral's tonnes null where a packet records none; no packets (`Packets` 0) is 0 in transit.
export const holdingsResult = ({ stockpile, cargo, packets, mineral }) => {
  const stored = stockpile ? stockpile[mineral.name] : null
  const stock = finite(stored) ? ofRule({ rule: 'mineral.stock', value: stored, inputs: { present: [`${mineral.name} stockpile`] } }) : unavailable({ rule: 'mineral.stock', missing: [`${mineral.name} stockpile`] })
  const held = cargo || {}
  const missing = []
  let carried = 0
  let packed = 0

  if (Object.prototype.hasOwnProperty.call(held, mineral.id)) {
    carried = held[mineral.id]

    if (!finite(carried)) {
      missing.push(`${mineral.name} in ships' holds`)
    }
  }

  if (!packets) {
    missing.push('the mass-driver packets in flight')
  } else if (finite(packets[mineral.name])) {
    packed = packets[mineral.name]
  } else if (packets.Packets !== 0) {
    missing.push(`${mineral.name} in mass-driver packets`)
  }

  const transit = missing.length ? unavailable({ rule: 'mineral.stock', missing }) : ofRule({ rule: 'mineral.stock', value: carried + packed, inputs: { present: ['cargo and packets in transit'] } })

  return { stock, transit, held: sumResults({ rule: 'mineral.stock', results: [stock, transit] }) }
}

// `queue`: `annualQueueDemand`'s result, `name` a mineral's name: the 12-month demand as a result of 'mineral.queueDemand', unavailable while a colony with queued projects that use it has no known capacity or a queued project lacks an input that sets what it takes in the year.
export const queueDemandResult = (queue, name) => {
  const colonies = queue.unknown[name].length
  const lacking = queue.incomplete ? queue.incomplete[name] : []
  const missing = [...(colonies ? [`the production capacity of ${colonies === 1 ? 'a colony' : `${colonies} colonies`} with queued projects`] : []), ...lacking]

  if (missing.length) {
    return unavailable({ rule: 'mineral.queueDemand', missing })
  }

  return ofRule({ rule: 'mineral.queueDemand', value: queue.demand[name], inputs: { present: ['the industry queue', 'the colonies\' production capacity'] } })
}

const NO_LEDGER_USE = 'without a ledger, use is modelled from the industry queue, the refineries, the maintenance facilities and the shipyards, not measured; ground unit training is not counted'
const NO_LEDGER_PRODUCTION = 'without a ledger, production is the mines\' output alone'

// The modelled uses of one mineral for `flowResults`, by category: `modelled` is the page's `{ [category key]: { byMineral } }` (null with a ledger, which observes the uses) and `disabled` the keys of the categories switched off. `result` is null where the category does not take the mineral.
export const categoryUses = ({ modelled, disabled, mineralName }) => CATEGORIES.map((category) => ({ key: category.key, label: category.label, groups: category.groups, enabled: !disabled.includes(category.key), result: modelled && modelled[category.key] ? modelled[category.key].byMineral[mineralName] || null : null }))

const switchedOff = (uses) => uses.filter((use) => !use.enabled).map((use) => `${use.label} is switched off and not counted`)

// A figure the ledger gives per year: `value` t/yr over `coverageDays` of ledger, unavailable when the ledger covers none.
const ledgerFlow = (value, coverageDays, assumptions = []) => {
  if (!(coverageDays > 0)) {
    return unavailable({ rule: 'mineral.flowPerYear', missing: ['the days the ledger covers'] })
  }

  return ofRule({ rule: 'mineral.flowPerYear', value, inputs: { present: ['the mineral ledger'] }, assumptions: [`the last ${Math.round(coverageDays)} days of the ledger repeat for a year`, ...assumptions] })
}

const netResult = (produced, used) => combine({ rule: 'mineral.net', parts: { production: produced, use: used }, compute: (values) => values.production - values.use })

// One mineral's yearly flows as results of 'mineral.flowPerYear' and 'mineral.net': `{ mining, otherIncome, produced, used, net }`. With a ledger, `ledger` holds its t/yr by flow group (mining excludes the mining the ledger leaves out, which is `unlogged`, a mining-rate result or null for none), over `coverageDays`. Without one (`hasLedger` false) production is `mined`, the mines' rate result. `uses` (`categoryUses`) are the categories that can be switched off: with a ledger a category switched off leaves its flow groups out of the use, and without one the use is the modelled results of the categories switched on, a category with no result for the mineral taking none of it. A save with a ledger never gets modelled use on top of the observed one.
export const flowResults = ({ hasLedger, coverageDays, ledger, incomeGroups, spendGroups, unlogged = null, mined, uses = [] }) => {
  const sum = (groups) => groups.reduce((total, key) => total + ledger[key], 0)

  if (!hasLedger) {
    const produced = combine({ rule: 'mineral.flowPerYear', parts: { 'mines\' output': mined }, compute: (values) => values['mines\' output'], assumptions: [NO_LEDGER_PRODUCTION] })
    const counted = uses.filter((use) => use.enabled && use.result)
    const assumptions = [NO_LEDGER_USE, ...switchedOff(uses)]
    const used = counted.length ? combine({ rule: 'mineral.flowPerYear', parts: Object.fromEntries(counted.map((use) => [use.label, use.result])), compute: (values) => Object.values(values).reduce((total, value) => total + value, 0), assumptions }) : ofRule({ rule: 'mineral.flowPerYear', value: 0, inputs: { present: ['no use switched on takes this mineral'] }, assumptions })
    const otherIncome = ofRule({ rule: 'mineral.flowPerYear', value: 0, inputs: { present: ['no ledger'] }, assumptions: [NO_LEDGER_PRODUCTION] })

    return { mining: produced, otherIncome, produced, used, net: netResult(produced, used) }
  }

  const loggedMining = ledgerFlow(ledger.mining, coverageDays)
  const mining = unlogged ? combine({ rule: 'mineral.flowPerYear', parts: { ledger: loggedMining, 'unlogged mining': unlogged }, compute: (values) => values.ledger + values['unlogged mining'] }) : loggedMining
  const otherIncome = ledgerFlow(sum(incomeGroups.filter((key) => key !== 'mining')), coverageDays)
  const produced = combine({ rule: 'mineral.flowPerYear', parts: { mining, 'other income': otherIncome }, compute: (values) => values.mining + values['other income'] })
  const left = uses.filter((use) => !use.enabled).flatMap((use) => use.groups)
  const used = ledgerFlow(sum(spendGroups.filter((key) => !left.includes(key))), coverageDays, switchedOff(uses))

  return { mining, otherIncome, produced, used, net: netResult(produced, used) }
}

const sumFlows = (flows, groups) => groups.reduce((total, key) => total + flows[key], 0)

// The table of what the race's uses are made of, one row per category and the unmodelled ground training: `{ key, label, toggle, enabled, coverage, basis, total, focus, result, reason, forecast }`. `coverage` is 'observed' (the ledger holds it), 'modelled' (worked out from the save without a ledger, a forecast) or 'missing' (not known, `reason` says why and `total` is null, never 0). `total` is t/yr over every mineral, `focus` the t/yr of the mineral `focus` ({ id, name }), null when not known; `result` a provenance result of the total. `ledgerFlows`: `{ [MaterialID]: { [group key]: t/yr } }`; `modelled`: as `categoryUses` (null with a ledger); `disabled`: the keys switched off.
export const categoryRows = ({ hasLedger, coverageDays, ledgerFlows, minerals, modelled, disabled, focus }) => [...CATEGORIES, UNMODELLED].map((category) => {
  const toggle = category !== UNMODELLED
  const base = { key: category.key, label: category.label, toggle, enabled: !toggle || !disabled.includes(category.key) }
  let result
  let focused = null
  let basis = ''

  if (hasLedger) {
    const total = minerals.reduce((sum, mineral) => sum + sumFlows(ledgerFlows[mineral.id], category.groups), 0)

    result = ledgerFlow(total, coverageDays)
    focused = focus && isAvailable(result) ? sumFlows(ledgerFlows[focus.id], category.groups) : null
    basis = isAvailable(result) ? `the mineral ledger, last ${Math.round(coverageDays)} days` : ''
  } else if (!toggle) {
    result = unavailable({ rule: 'mineral.flowPerYear', missing: [UNMODELLED.reason] })
  } else {
    const model = modelled[category.key]

    result = sumResults({ rule: category.rule, results: Object.values(model.byMineral) })
    focused = focus ? (focus.name in model.byMineral ? valueOrNull(model.byMineral[focus.name]) : 0) : null
    basis = model.basis
  }

  const known = isAvailable(result)

  return { ...base, coverage: known ? (hasLedger ? 'observed' : 'modelled') : 'missing', basis, total: valueOrNull(result), focus: focused, result, reason: known ? '' : [...new Set(result.inputs.missing)].join('; '), forecast: known && !hasLedger }
})

// A mineral's runway as a result of 'mineral.runway': the years the held stock lasts at the yearly net, Infinity when the net is not a loss.
export const runwayResult = (held, net) => combine({ rule: 'mineral.runway', parts: { 'stock and transit': held, 'yearly net': net }, compute: (values) => (values['yearly net'] < 0 ? values['stock and transit'] / -values['yearly net'] : Infinity) })

// The runway as the page's states, a result of 'mineral.runwayStatus': 'critical', 'warning', 'ok' (falling, but past the bands), 'growing' (net not a loss), 'idle' (no production and no use), unavailable when the runway is.
export const runwayStateResult = (runway, produced, used) => combine({
  rule: 'mineral.runwayStatus',
  parts: { runway, production: produced, use: used },
  compute: (values) => {
    if (values.runway === Infinity) {
      return values.production === 0 && values.use === 0 ? 'idle' : 'growing'
    }

    return values.runway < CRITICAL_RUNWAY_YEARS ? 'critical' : values.runway < WARNING_RUNWAY_YEARS ? 'warning' : 'ok'
  },
})

// A deposit's forecast as a result of 'mineral.depositForecast' whose value is `depositForecast`'s (years to half, years to depletion, idle, upgraded). Unavailable when the deposit lacks an amount or accessibility, or its mining rate (`rate`, a mining-rate result) is not known. A deposit nothing is mining is a real, idle forecast.
export const depositForecastResult = (deposit, rate) => {
  const missing = labelled(['Amount', 'Accessibility', 'HalfOriginalAmount', 'OriginalAcc'], deposit)

  if (missing.length) {
    return unavailable({ rule: 'mineral.depositForecast', missing: [...missing, ...(isAvailable(rate) ? [] : ['mining rate'])] })
  }

  const forecast = isAvailable(rate) ? depositForecast(deposit, rate.value) : null

  return combine({
    rule: 'mineral.depositForecast',
    parts: { 'mining rate': rate },
    compute: () => forecast,
    assumptions: forecast && forecast.upgraded ? ['a ground survey raised the accessibility, so the forecast uses the stored decline values as they are'] : [],
  })
}

// The stockpile over `steps` (years) as a result of 'mineral.stockProjection' whose value is `stockProjection`'s ({ stock, output, runOut }). `held`, `otherIncome` and `used` are results (the other yearly net is the income that is not mining less the use); `deposits`: [{ deposit, rate (a mining-rate result), forecast (a deposit-forecast result), share }]. Unavailable when any of them is.
export const projectionResult = ({ held, otherIncome, used, deposits, steps }) => {
  const rates = Object.fromEntries(deposits.map(({ rate }, index) => [`mining rate ${index + 1}`, rate]))
  const forecasts = Object.fromEntries(deposits.map(({ forecast }, index) => [`forecast ${index + 1}`, forecast]))

  return combine({
    rule: 'mineral.stockProjection',
    parts: { 'stock and transit': held, 'other production': otherIncome, use: used, ...rates, ...forecasts },
    compute: (values) => stockProjection({ start: values['stock and transit'], otherNet: values['other production'] - values.use, deposits: deposits.map(({ deposit, share }, index) => ({ deposit, rate: values[`mining rate ${index + 1}`], share })), steps }),
  })
}
