// Mutually exclusive projects on one unworked deposit. Only this project's full loads count, never existing stock, ledger transfers or other minerals mined at the same time.
import { rankSites, yearsToDig } from './deficit-sites'
import { orbitalRateResult } from './mineral-outlook'
import { MINERALS, withinOrbitalReach } from './minerals'
import { comparePaths, loadPlatformSources } from './platform-paths'
import { failureWords, isUnlearnt, registerRule, unavailable, valueOrNull } from './provenance'
import { loadRefitClasses, loadYards } from './refits'

const YEAR = 365
const CAMP = 48

registerRule({
  id: 'miningInvestment.payback',
  versions: ['x'],
  units: 'days',
  verification: 'assumed',
  structure: ['deficitSites.firstDelivery', 'deficitSites.roundTrip', 'mineBootstrap.requirements', 'platformPaths.yard', 'platformPaths.industry', 'mineral.orbitalRate'],
  note: 'Time from the start of construction until full loads at the destination cover the mineral bill, build points, labour, support and freight at the entered prices. Each tonne of construction material counts as one tonne of the selected mineral.',
  assumptions: ['The colony, staff, crew, handling facilities and a free carrier are available. A separate ship deploys the equipment.', 'Only the project works the deposit. Its output is free to ship, without reserves or other buyers.'],
})

// Keep a failed class or yard read out of ground construction. The workshops also supply factory staffing and the builder’s stock for the ground rows.
export const loadInvestmentSources = async (database, ids) => {
  const problems = []
  const read = async (name, work) => {
    try {
      return await work
    } catch (error) {
      problems.push(`${name}: ${failureWords(error)}`)
      return null
    }
  }
  const [shops, designs, yards, crew] = await Promise.all([
    read('Factories and platform stock', loadPlatformSources(database, ids)),
    read('Ship designs', loadRefitClasses(database, ids)),
    read('Shipyards', loadYards(database, ids)),
    read('Platform crews', database.query('select FCT_ShipClass.ShipClassID, FCT_ShipClass.Crew, FCT_ShipClass.ArkShip from FCT_ShipClass where FCT_ShipClass.GameID = :GameID and FCT_ShipClass.RaceID = :RaceID and FCT_ShipClass.MiningModules > 0', { replacements: ids })),
  ])
  const crews = new Map(crew?.[0].map((row) => [row.ShipClassID, row]))
  const classes = designs?.classes || []
  const platforms = classes.filter(({ id }) => shops?.extras[id]?.miningModules > 0).map((shipClass) => ({ shipClass, ...shops.extras[shipClass.id], ...crews.get(shipClass.id) }))

  return Object.freeze({ shops, platforms, yards, components: designs?.components, classesById: Object.fromEntries(classes.map((item) => [item.id, item])), problems })
}

// One hull. Only the selected builder's yards and industry compete; a faster yard elsewhere would also need a different deployment route.
export const platformOptions = (sources, builder, platform) => {
  if (!builder || !platform) return []
  const { shops, yards, components, classesById } = sources
  const id = builder.colony.PopulationID
  const colony = shops.colonies[id]
  if (!colony) return []
  const local = (yards || []).filter((yard) => yard.populationId === id)
  const colonies = { [id]: { ...colony, modifiers: builder.modifiers, capacity: builder.capacity } }
  const { rows } = comparePaths({ shipClass: platform.shipClass, noArmour: platform.noArmour, components, researched: shops.researched, quantity: 1, yards: local, colonies, context: { classesById, components, cache: new Map() } })

  return rows.sort((a, b) => (a.days ?? Infinity) - (b.days ?? Infinity))
}

export const priceOf = (input) => {
  if (typeof input !== 'number' && (typeof input !== 'string' || !input.trim())) return null
  const value = Number(input)
  return Number.isFinite(value) && value >= 0 ? value : null
}

const factoryWorkers = (builder) => {
  const total = valueOrNull(builder?.capacity)
  const idle = valueOrNull(builder?.rate)
  return total > 0 && idle !== null && Number.isFinite(builder.factoryWorkers) ? builder.factoryWorkers * idle / total : null
}

const orbitalPlan = ({ site, sources, platform, path, speed }) => {
  const race = sources.race
  const fits = withinOrbitalReach(site.Diameter, race.MaximumOrbitalMiningDiameter)
  const build = path?.timeResult || unavailable({ rule: 'platformPaths.industry', missing: [platform ? 'a platform build path at the builder' : 'a mining platform class'] })
  const extraction = platform ? orbitalRateResult({ MiningModules: platform.miningModules, MineProduction: race.MineProduction, CommanderBonus: 1, Accessibility: site.Accessibility, Diameter: site.Diameter, MaximumOrbitalMiningDiameter: race.MaximumOrbitalMiningDiameter, ClassCrew: platform.Crew, CurrentCrew: platform.Crew, SystemID: site.SystemID, NavalAdminCommandID: 0 }, {}) : unavailable({ rule: 'mineral.orbitalRate', missing: ['a mining platform class'] })
  return { build, extraction, speed, fits }
}

const labourOfPath = (path, sources) => {
  if (!Number.isFinite(path?.labour.millions)) return null
  if (path.path === 'industry') return path.share === null ? null : path.labour.millions * path.share / 100
  const yard = sources.yards.find((yard) => yard.id === path.yardId)
  return yard.slipways > 0 ? path.labour.millions / yard.slipways : null
}

// A support consignment rides with ground installations. For an orbital project, deploy the hull first, then dispatch the consignment. The mineral carrier starts independently at the destination in both cases.
export const investmentPlans = ({ site, sources, builder, destination, basis, count, platform, path, speed, cargo, support }) => {
  const common = { candidates: [site], sources, builder, destination, basis, support: priceOf(cargo) }
  const ground = (kind, type) => {
    const [row] = rankSites({ ...common, count, type })
    const need = row.requirement
    const missing = []
    if (!type) missing.push(`a buildable ${kind} mine`)
    if (type?.PlanetaryInstallationID === CAMP) missing.push('camp completion batches and the cost of population loss and unrest')
    return { kind, row, bp: valueOrNull(need?.bp), recipe: need?.recipe, points: valueOrNull(need?.cargoPoints), workers: valueOrNull(need?.workers), builders: factoryWorkers(builder), missing }
  }
  const orbital = orbitalPlan({ site, sources, platform, path, speed })
  const [row] = rankSites({ ...common, platform: orbital })
  const missing = []
  if (platform && platform.ArkShip !== 0) missing.push(platform.ArkShip ? 'an independent valuation for the platform’s Ark capacity' : 'the platform’s Ark classification')
  if (path?.days === null) missing.push(...path.reasons, ...path.missing)
  if (path?.retoolDays > 0) missing.push('the BP and minerals for retooling')
  // The paths return a complete vector (all zero after full component credit) or null for a missing recipe. Check completeness before dropping zero lines.
  const complete = path?.minerals && MINERALS.every(({ name }) => Number.isFinite(path.minerals[name]))
  const recipe = complete ? MINERALS.filter(({ name }) => path.minerals[name] > 0).map(({ id, name }) => ({ id, name, tonnes: path.minerals[name] })) : null
  const plans = [
    ground('manned', sources.types.find((type) => type.Workers > 0 && type.PlanetaryInstallationID !== CAMP)),
    ground('automated', sources.types.find((type) => type.Workers === 0)),
    { kind: 'orbital', row, oversized: orbital.fits === false, bp: path?.bp ?? null, recipe, points: null, workers: Number.isFinite(platform?.Crew) ? platform.Crew / 1e6 : null, builders: labourOfPath(path, sources.investment), missing },
  ]
  const camp = sources.types.find((type) => type.PlanetaryInstallationID === CAMP)
  if (camp) plans.push(ground('camp', camp))

  for (const plan of plans) {
    const { row, recipe, missing } = plan
    if (support === 'ark') missing.push('a verified Ark valuation, separate from the cargo bill')
    if (support === 'community') missing.push('a verified community valuation')
    if (common.support === null) missing.push('support cargo')
    if (plan.oversized) missing.push(...row.deployment.inputs.missing, ...row.roundTrip.inputs.missing, ...row.load.inputs.missing)
    else if (row.eta === null) missing.push(...row.firstDelivery.inputs.missing)
    if (plan.bp === null) missing.push('build points')
    if (!recipe) missing.push('the mineral bill')
    if (plan.builders === null) missing.push('construction staffing')
    if (plan.workers === null) missing.push(plan.kind === 'orbital' ? 'a crew for the platform' : 'mine staffing')
    const stocks = builder?.colony.stock
    plan.stockState = 'unknown'
    if (recipe && recipe.some(({ id }) => !Number.isFinite(stocks?.[id]))) missing.push('the builder’s mineral stocks')
    else if (recipe) {
      const short = recipe.filter(({ id, tonnes }) => stocks[id] < tonnes)
      plan.stockState = short.length ? 'short' : 'covered'
      if (short.length) missing.push(`stock at the builder: ${short.map(({ name }) => name).join(', ')}`)
    }
    plan.unlearnt = isUnlearnt(row.firstDelivery)
    plan.tonnes = recipe ? recipe.reduce((sum, item) => sum + item.tonnes, 0) : null
    plan.build = valueOrNull(row.build)
    plan.deploy = valueOrNull(row.deployment)
    plan.carry = plan.deploy === null ? null : plan.deploy - plan.build
    plan.support = common.support
  }
  return plans
}

// Load n cannot arrive before the first arrival plus n−1 round trips, or before n loads have been dug and the last one flown home. These two bounds suffice: the time to dig successive loads never decreases in the decline model, so no intermediate pickup can delay it further.
const payback = (plan, rates) => {
  const { row, build, carry, deploy, builders, workers, tonnes, bp, kind } = plan
  const load = row.load.value
  const last = Math.floor(row.site.Amount / load)
  if (!Number.isSafeInteger(last)) return { state: 'unknown', missing: ['a measurable load size'] }
  const buildCost = bp * rates.bp
  const fixed = tonnes + buildCost + rates.support
  const start = kind === 'orbital' ? build : deploy
  const at = (trips) => {
    const delivered = trips * load
    const days = trips === 1 ? row.eta : Math.max(row.eta + (trips - 1) * row.roundTrip.value, deploy + YEAR * yearsToDig(row.site, row.extraction.value, delivered) + row.back.days)
    const freight = (carry + trips * row.roundTrip.value) * rates.freight
    const labour = (builders * build + workers * (days - start)) / YEAR * rates.labour
    const total = fixed + freight + labour
    // Allow a few rounding steps in the sum of products, relative to the bill rather than a fixed fraction of a tonne.
    const delta = delivered - total
    const margin = Number.isFinite(delta) && Math.abs(delta) <= 16 * Number.EPSILON * Math.max(delivered, total) ? 0 : delta
    return { trips, days, delivered, buildCost, supportCost: rates.support, freight, labour, total, margin }
  }

  const first = at(1)
  if (first.margin >= 0) return { state: 'paid', ...first }

  // Net proceeds are concave. Find their peak before searching the rising side: declining output can erase a profitable interval before the deposit runs out.
  let lo = 1
  let hi = last
  while (lo < hi) {
    const mid = lo + Math.floor((hi - lo) / 2)
    if (at(mid).margin < at(mid + 1).margin) lo = mid + 1
    else hi = mid
  }
  if (at(lo).margin < 0) return { state: 'unrecovered' }
  hi = lo
  lo = 1
  while (lo < hi) {
    const mid = lo + Math.floor((hi - lo) / 2)
    if (at(mid).margin < 0) lo = mid + 1
    else hi = mid
  }
  return { state: 'paid', ...at(lo) }
}

export const priceInvestment = (plan, prices) => {
  const rates = { bp: priceOf(prices.bp), labour: priceOf(prices.labour), freight: priceOf(prices.freight), support: plan.support === 0 ? 0 : priceOf(prices.support) }
  const missing = [...plan.missing]
  if (rates.bp === null) missing.push('BP price')
  if (rates.labour === null) missing.push('labour price')
  if (rates.freight === null) missing.push('freight price')
  if (rates.support === null) missing.push('support cost')
  if (missing.length || plan.oversized) return { state: 'unknown', missing: [...new Set(missing)] }
  return plan.unlearnt ? { state: 'unlearnt' } : payback(plan, rates)
}
