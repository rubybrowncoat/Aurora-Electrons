import { CLASSIFICATION_CLAUSE, PACKAGE_CLASS, classifyClass, packageClassifier } from './class-classification'
import { ZERO, add, compare, fromDouble, toNumber } from './decimal'
import { COMPONENT_TYPES, compareSources, componentTotals } from './design-data'
import { ENGINEERING_COMPONENT_TYPE, MAINTENANCE_STORAGE_COMPONENT_TYPE, annualFailureRate, averageRepairCost, classMaintenanceSupplies, damageAllocation, engineeringMsp, maintenanceLifeSeries, maintenanceStorage } from './design-rules'
import { STATUS, envelope, joinAssumptions, unavailable, weakestStatus } from './provenance'
import { TERMINATION, createRun, packageCount } from './search-run'

const EDIT = 'Hypothetical fit: the component counts include the specified armour and quarters. The class type follows from the fittings and planned deployment.'

// A second copy of the same design enlarges one damage slice. Rounding two separate slices up would change the repair weights and storage truncation.
const grouped = (entries) => {
  const rows = []
  const designs = new Map()

  for (const { component, count, componentId } of entries) {
    if (!component) {
      rows.push({ component, componentId, count })
      continue
    }

    const key = component.source.origin === 'imported' ? component.id : component
    const prior = designs.get(key)

    if (prior) {
      prior.count += count
    } else {
      const row = { component, count }

      designs.set(key, row)
      rows.push(row)
    }
  }

  return rows
}

const maintenanceInputs = (rows) => {
  const parts = []
  const storage = []
  let engineeringValue = 0

  for (const { component, count } of rows) {
    const type = component?.type.id
    const coverage = COMPONENT_TYPES[type]?.damageAllocation
    const mounted = component?.size.family === 'hs'
    const manual = component?.source.origin === 'manual'

    parts.push({
      sizeHS: mounted && (coverage || manual) ? component.size.value : null,
      count,
      armour: coverage === 'armour',
      cost: component?.cost,
      noMaintFailure: manual ? null : component?.flags.noMaintFailure,
    })

    if (!component) {
      engineeringValue = null
      storage.push({ value: null, count })
    } else if (type === ENGINEERING_COMPONENT_TYPE) {
      const value = component.quantities.engineeringHS

      engineeringValue = engineeringValue !== null && Number.isFinite(value) ? engineeringValue + value * count : null
    } else if (type === MAINTENANCE_STORAGE_COMPONENT_TYPE) {
      storage.push({ value: component.quantities.maintenanceMSP, count })
    }
  }

  return { parts, storage, engineeringValue }
}

// The search and a single class use the same physical inputs. Only the local repair rows acquire thresholds, never the saved entries.
const evaluate = (inputs, commercial) => {
  const { parts } = inputs
  const allocation = damageAllocation({ components: parts })

  for (let i = 0; i < parts.length; i++) {
    parts[i].chanceToHit = allocation.value?.chanceToHit[i]
  }

  const afr = annualFailureRate(inputs)
  const supplies = classMaintenanceSupplies(inputs)
  const repair = averageRepairCost({ components: parts, maxDacRoll: allocation.value?.maxDacRoll })
  const life = maintenanceLifeSeries({ commercial, baseFailureChance: afr.value, averageRepairCost: repair.value, maintSupplies: supplies.value })

  return { allocation, afr, supplies, repair, life }
}

const prepare = (shipClass, entries) => {
  const active = entries.filter((row) => row.count !== 0)
  const totals = componentTotals(active)
  const rows = grouped(active)
  const { sizeHS, cost } = totals.results
  const missing = []

  if (!rows.length) missing.push('class components')
  if (totals.conflicts.length) missing.push(...sizeHS.inputs.missing)
  else if (shipClass.source && active.some(({ component }) => component?.source.pinned && compareSources(shipClass.source, component.source) !== 'same')) missing.push('components from the selected class’s race and save')

  const inputs = { sizeHS: sizeHS.value, cost: cost.value, ...maintenanceInputs(rows) }

  return { rows, totals, inputs, missing }
}

const scenario = (result, edited, missing, sourceStatus) => {
  const rule = result.rule.id
  const assumptions = edited ? joinAssumptions(result.assumptions, [EDIT]) : result.assumptions

  if (missing.length) {
    return unavailable({ rule, missing, assumptions })
  }

  const status = weakestStatus([result.status, sourceStatus, edited ? STATUS.ASSUMED : STATUS.CONFIRMED])

  return edited || status !== result.status ? envelope({ ...result, rule, status, assumptions }) : result
}

// Only the original rows have observed thresholds. Passing a replacement list is an edit even when it contains entries copied directly from the save. The stored class type belongs to the saved fit alone, so an edit is judged by its own classification, returned as `classification` (null for the saved fit).
export const classMaintenance = (shipClass, entries, { plannedDeployment = shipClass.plannedDeployment } = {}) => {
  const edited = entries !== undefined || plannedDeployment !== shipClass.plannedDeployment
  const fitted = entries === undefined ? shipClass.entries : entries
  const { rows, totals, inputs, missing } = prepare(shipClass, fitted)
  const classification = edited ? classifyClass(shipClass, { entries: fitted, plannedDeployment }) : null
  const { allocation, afr, supplies, repair, life } = evaluate(inputs, edited ? classification.commercial : shipClass.commercial)
  const sourceStatus = rows.reduce((status, { component }) => component && component.source.origin !== 'imported' ? STATUS.ASSUMED : status, STATUS.CONFIRMED)
  const adapt = (result) => scenario(result, edited, missing, sourceStatus)
  const storedAllocation = { maxDacRoll: shipClass.maxDacRoll, chanceToHit: shipClass.entries.map((entry) => entry.chanceToHit) }
  const matches = !edited && !missing.length && allocation.value && allocation.value.maxDacRoll === storedAllocation.maxDacRoll && allocation.value.chanceToHit.length === storedAllocation.chanceToHit.length && allocation.value.chanceToHit.every((threshold, index) => threshold === storedAllocation.chanceToHit[index])

  return {
    basis: edited ? 'hypothetical' : 'saved',
    classification,
    entries: rows,
    totals,
    storedAllocation,
    allocation: adapt(allocation),
    allocationMatches: edited ? null : matches,
    engineeringValue: missing.length ? null : inputs.engineeringValue,
    engineeringMsp: adapt(engineeringMsp(inputs)),
    storage: adapt(maintenanceStorage({ components: inputs.storage })),
    supplies: adapt(supplies),
    afr: adapt(afr),
    repair: adapt(repair),
    life: adapt(life),
  }
}

const isServicePart = (component) => component?.type.id === ENGINEERING_COMPONENT_TYPE || component?.type.id === MAINTENANCE_STORAGE_COMPONENT_TYPE
const DEFAULT_BUDGET = { candidates: 20000, ms: 5000 }

// Why no package of a finished answer can win: every fit is commercial, which has no maintenance life, or is military only for lack of engineering. The first also covers a mix of the two. LARGEST_FIRST marks a finished search of largestFirstRun, which proves nothing.
export const ENGINEERING_REASON = Object.freeze({ COMMERCIAL: 'commercial', SHORTFALL: 'engineeringShortfall', LARGEST_FIRST: 'largestFirst' })

// Visit each multiset once. A larger package might shorten life, so prune only on size, never on a maintenance estimate. Recursion depth is the number of designs, not the number of parts.
function* combinations(catalogue, picks, best, remaining, size = ZERO, from = 0) {
  yield size

  if (!remaining) return

  for (let i = from; i < catalogue.length; i++) {
    const { component, sizeHS } = catalogue[i]
    const pick = { component, count: 0 }
    let next = size

    picks.push(pick)
    for (let count = 1; count <= remaining; count++) {
      next = add(next, sizeHS)
      if (best.size && compare(next, best.size) > 0) break

      pick.count = count
      yield * combinations(catalogue, picks, best, remaining - count, next, i + 1)
    }
    picks.pop()
  }
}

function* searchEngineering({ shipClass, entries = shipClass.entries, plannedDeployment = shipClass.plannedDeployment, catalogue, maxParts, targetYears }, total, limit, pace) {
  const fixed = entries.filter(({ component }) => !isServicePart(component))
  const { classOf, neverMilitary } = packageClassifier(shipClass, { entries: fixed, plannedDeployment, catalogue })
  const { inputs, missing } = prepare(shipClass, fixed)
  const source = shipClass.source || fixed.find(({ component }) => component?.source.pinned)?.component.source
  const best = { size: null, package: null }
  let evaluated = 0
  let feasible = 0
  let unknown = 0
  let commercial = 0
  let engineeringShortfall = 0
  let smallestUnknown = null
  const snapshot = (termination = null) => {
    const done = termination === TERMINATION.EXHAUSTED
    const pruned = total === null ? null : done ? total - evaluated : 0
    // Nothing left unexplored can win on a hull that no package makes military.
    const incomplete = missing.length || (!neverMilitary && (!done || (smallestUnknown && (!best.size || compare(smallestUnknown, best.size) <= 0))))
    const reason = incomplete || !neverMilitary ? null : done && !commercial ? ENGINEERING_REASON.SHORTFALL : ENGINEERING_REASON.COMMERCIAL
    const counts = { total, evaluated, pruned, unexplored: total === null ? null : total - evaluated - pruned, feasible, commercial, engineeringShortfall, retained: best.package ? 1 : 0, prunedBy: pruned === null ? null : { [missing.length ? 'input' : 'size']: pruned } }

    return { status: incomplete ? 'incomplete' : best.package ? 'optimal' : 'infeasible', reason, package: best.package, unknown, missing, counts, termination }
  }

  const options = []
  const ids = new Set()

  for (const component of catalogue) {
    if (!isServicePart(component) || ids.has(component.id)) throw new TypeError('Choose each engineering or maintenance storage design only once.')
    ids.add(component.id)
    if (component.size.family !== 'hs' || !(component.size.value > 0) || !Number.isFinite(component.cost) || (source && component.source.pinned && compareSources(source, component.source) !== 'same')) {
      missing.push(`Size, cost and matching class source for ${component.name}`)
    } else {
      options.push({ component, sizeHS: fromDouble(component.size.value) })
    }
  }

  if (missing.length) return snapshot(TERMINATION.EXHAUSTED)

  // Compute the fixed component totals once. Only the winning fits need full mineral, crew and provenance records.
  const picks = []

  for (const size of combinations(options, picks, best, maxParts)) {
    if (limit != null && evaluated >= limit) return snapshot(TERMINATION.CANDIDATE_BUDGET)

    const kind = classOf(picks)

    evaluated++
    // Neither kind can win or leave the optimum in doubt: a commercial fit has no maintenance life, and a shortfall would only trade the commercial class for one.
    if (kind === PACKAGE_CLASS.COMMERCIAL || kind === PACKAGE_CLASS.SHORTFALL) {
      if (kind === PACKAGE_CLASS.COMMERCIAL) commercial++
      else engineeringShortfall++
      if (pace.expired()) yield { counts: snapshot().counts, progress: total ? evaluated / total : 0, snapshot }
      continue
    }

    const added = maintenanceInputs(picks)
    const sizeHS = toNumber(size)
    // Add each row in the same order as componentTotals so a truncation boundary cannot move when the chosen package is applied.
    let hull = inputs.sizeHS
    let bp = inputs.cost
    let cost = 0

    for (const { component, count } of picks) {
      cost += component.cost * count
      if (bp !== null) bp += component.cost * count
      if (hull !== null) hull += component.size.value * count
    }

    const parts = inputs.parts.concat(added.parts)
    const { life } = evaluate({ parts, sizeHS: hull, cost: bp, engineeringValue: inputs.engineeringValue === null ? null : added.engineeringValue, storage: added.storage }, kind === PACKAGE_CLASS.UNKNOWN ? null : false)

    if (!life.value) {
      unknown++
      if (!smallestUnknown || compare(size, smallestUnknown) < 0) smallestUnknown = size
    } else if (life.value.life >= targetYears) {
      feasible++
      if (!best.size || compare(size, best.size) < 0 || cost < best.package.cost) {
        const chosen = picks.map(({ component, count }) => ({ component, count }))

        best.size = size
        best.package = { picks: chosen, sizeHS, cost, fit: classMaintenance(shipClass, fixed.concat(chosen), { plannedDeployment }) }
      }
    }

    if (pace.expired()) yield { counts: snapshot().counts, progress: total ? evaluated / total : 0, snapshot }
  }

  return snapshot(TERMINATION.EXHAUSTED)
}

const requireLimits = ({ maxParts, targetYears }) => {
  if (!Number.isSafeInteger(maxParts) || maxParts < 0 || !Number.isFinite(targetYears) || targetYears <= 0) throw new RangeError('Set a whole non-negative component limit and a positive target life in years.')
}

// Replace all engineering and maintenance storage with up to maxParts items from the supplied researched catalogue. Minimise package HS, then BP. A stopped search or a smaller package with unknown life cannot certify an optimum. An infeasible result has a `reason` (ENGINEERING_REASON) when the hull itself rules out every package, however much was explored.
export const engineeringRun = (input, { budget = DEFAULT_BUDGET, now } = {}) => {
  const { catalogue, maxParts, targetYears } = input

  requireLimits(input)

  const total = packageCount(maxParts, catalogue.length)
  const domain = { signature: `engineering:${catalogue.length}:${maxParts}`, total, maxParts, targetYears }

  return createRun({ kind: 'engineering', input, domain, budget, now, search: (pace) => searchEngineering(input, total, budget.candidates, pace) })
}

const COARSE_STEPS = 16
const MAX_REMAINDERS = 4096
const rounded = (sizeHS) => Number(sizeHS.toFixed(9))

// The amounts a type can add in the fewest parts, by index from none upwards: whole copies of its largest design and one mix of smaller ones for the rest. Only the designs that give most for each HS take part, and of the smaller ones those of `least` HS or more. Null when the type has none.
export const ladderOf = (catalogue, type, quantity, least = 0) => {
  const density = ({ quantities, size }) => quantities[quantity] / size.value
  const usable = catalogue.filter((component) => component.type.id === type && component.size.value > 0 && density(component) > 0)
  const most = Math.max(...usable.map(density))
  const [large, ...smaller] = usable.filter((component) => density(component) >= most * (1 - 1e-9)).sort((a, b) => b.size.value - a.size.value)

  if (!large) return null
  let rests = [{ size: 0, parts: 0, picks: [] }]

  for (const component of smaller.filter(({ size }) => size.value >= least)) {
    const next = new Map()

    for (const rest of rests) {
      for (let count = 0; rounded(rest.size + count * component.size.value) < large.size.value; count++) {
        const size = rounded(rest.size + count * component.size.value)
        const parts = rest.parts + count

        if (!next.has(size) || parts < next.get(size).parts) next.set(size, { size, parts, picks: count ? [...rest.picks, { component, count }] : rest.picks })
      }
    }
    if (next.size > MAX_REMAINDERS) break
    rests = [...next.values()]
  }
  rests.sort((a, b) => a.size - b.size)

  const at = (index) => {
    const count = Math.floor(index / rests.length)
    const rest = rests[index % rests.length]

    return { size: rounded(count * large.size.value + rest.size), parts: count + rest.parts, picks: count ? [{ component: large, count }, ...rest.picks] : rest.picks }
  }

  return { rungs: rests.length, at }
}

// Supplies that outlast the life rule have no figure for the life, but more storage is not needed.
export const outlastsSeries = ({ life, afr, repair, supplies }) => life.value === null && afr.value > 0 && repair.value > 0 && supplies.value !== null

const withStorage = (part, storage, index) => {
  const more = storage?.at(index)

  return more ? { size: rounded(part.size + more.size), parts: part.parts + more.parts, picks: [...part.picks, ...more.picks] } : part
}

// The least storage, up to the step `high` of its ladder, with which one amount of engineering is enough, as { size, parts, picks } of both together, or null for none. More storage is taken to lengthen the life. `allowed` rules out a package by its size or parts, `enough(picks)` judges one, and `step` is yielded after each.
export function* leastStorage(part, storage, high, allowed, enough, step, spent = () => false) {
  while (high >= 0 && !allowed(withStorage(part, storage, high))) high--
  if (high < 0) return null
  const top = enough(withStorage(part, storage, high).picks)

  yield step()
  if (!top) return null
  let low = 0
  let end = high

  while (low < end && !spent()) {
    const middle = Math.floor((low + end) / 2)

    if (enough(withStorage(part, storage, middle).picks)) end = middle
    else low = middle + 1
    yield step()
  }
  while (!allowed(withStorage(part, storage, end))) end++

  return withStorage(part, storage, end)
}

// Each amount of engineering needs one least amount of storage, and the lightest pair is found by narrowing the steps.
function* searchLargestFirst({ shipClass, entries, plannedDeployment, catalogue, maxParts, targetYears }, fitOf, limit) {
  const engineering = ladderOf(catalogue, ENGINEERING_COMPONENT_TYPE, 'engineeringHS')
  const storage = ladderOf(catalogue, MAINTENANCE_STORAGE_COMPONENT_TYPE, 'maintenanceMSP')
  const tried = new Set()
  let evaluated = 0
  let feasible = 0
  let best = null
  let missing = []
  const spent = () => limit != null && evaluated >= limit
  const counts = () => ({ total: null, evaluated, pruned: null, unexplored: null, feasible, retained: best ? 1 : 0, prunedBy: null })
  const answer = (status, reason, termination) => ({ status, reason, package: best && best.package, missing: best ? [] : missing, counts: counts(), termination })
  const step = () => ({ progress: 0, counts: counts(), snapshot: () => answer('incomplete', null, null) })
  // A fit of { life, reaches }, or null when unknown or military only for lack of engineering.
  const judge = (picks) => {
    const fit = fitOf(picks)

    evaluated++
    missing = fit.missing || fit.maintenance.classification.missing
    if (!fit.maintenance?.classification.reasons.some(({ clause }) => clause !== CLASSIFICATION_CLAUSE.ENGINEERING)) return null
    const { life } = fit.maintenance
    const enough = outlastsSeries(fit.maintenance)

    missing = enough || life.value ? [] : life.inputs.missing
    return { maintenance: fit.maintenance, life: life.value?.life ?? null, reaches: enough || life.value?.life >= targetYears }
  }

  // Tries one amount of engineering with the least storage that reaches the target in less than the best size so far.
  function* tryEngineering(index) {
    if (index < 0 || tried.has(index) || spent()) return
    tried.add(index)
    const part = engineering ? engineering.at(index) : { size: 0, parts: 0, picks: [] }
    const allowed = ({ size, parts }) => parts <= maxParts && (!best || size < best.size)
    let high = storage ? (maxParts - part.parts + 1) * storage.rungs - 1 : 0

    if (storage && best) high = Math.min(high, Math.ceil((best.size - part.size) / storage.at(storage.rungs).size) * storage.rungs)

    const found = yield * leastStorage(part, storage, high, allowed, (picks) => judge(picks)?.reaches, step, spent)

    if (!found) return
    const fit = judge(found.picks)

    if (fit?.life >= targetYears) {
      feasible++
      best = { index, size: found.size, package: { picks: found.picks, sizeHS: found.size, cost: found.picks.reduce((sum, { component, count }) => sum + component.cost * count, 0), fit: fit.maintenance } }
    }
    yield step()
  }

  if (packageClassifier(shipClass, { entries: entries.filter(({ component }) => !isServicePart(component)), plannedDeployment, catalogue }).neverMilitary) return answer('infeasible', ENGINEERING_REASON.COMMERCIAL, TERMINATION.EXHAUSTED)

  const rungs = engineering?.rungs ?? 1
  const last = engineering ? maxParts : 0
  let stride = Math.max(1, Math.ceil(last / COARSE_STEPS))

  for (let count = 0; count <= last; count += stride) yield * tryEngineering(count * rungs)
  // Without a match so far, every whole count is tried with as much storage as the parts allow.
  if (!best) for (let count = 0; count <= last; count++) yield * tryEngineering(count * rungs)
  while (best && stride > 1) {
    stride = Math.ceil(stride / 2)
    for (let from = -1; from !== best.index;) {
      from = best.index
      yield * tryEngineering(from - stride * rungs)
      yield * tryEngineering(from + stride * rungs)
    }
  }
  if (best && engineering) {
    for (let from = -1; from !== best.index;) {
      from = best.index
      for (let away = 1; away <= rungs; away++) {
        yield * tryEngineering(from - away)
        yield * tryEngineering(from + away)
      }
    }
  }

  return spent() ? answer('incomplete', null, TERMINATION.CANDIDATE_BUDGET) : answer('incomplete', ENGINEERING_REASON.LARGEST_FIRST, TERMINATION.EXHAUSTED)
}

// The search for a domain too large for engineeringRun, with the same input and result. It uses the largest design of each type and one mix of smaller ones for the rest, so its package reaches the target but is never proved the lightest, and finding none proves nothing. `fitOf(picks)` gives { maintenance } of the class with a package, or { missing }, for a caller whose hull changes with it. By default the other entries stay as they are.
export const largestFirstRun = (input, { budget = DEFAULT_BUDGET, now, fitOf } = {}) => {
  const { shipClass, entries = shipClass.entries, plannedDeployment = shipClass.plannedDeployment, catalogue, maxParts, targetYears } = input
  const fixed = entries.filter(({ component }) => !isServicePart(component))
  const onFixedHull = (picks) => ({ maintenance: classMaintenance(shipClass, fixed.concat(picks), { plannedDeployment }) })

  requireLimits(input)

  return createRun({ kind: 'engineeringLargestFirst', input, domain: { signature: `engineeringLargestFirst:${catalogue.length}:${maxParts}`, total: null, maxParts, targetYears }, budget, now, search: () => searchLargestFirst({ shipClass, entries, plannedDeployment, catalogue, maxParts, targetYears }, fitOf || onFixedHull, budget.candidates) })
}
