// Engineering spaces and maintenance storage compared on a planned class (utilities/class-plan.js). The core, every other part of the plan, stays as it is. Each package replaces the engineering and storage of the plan and is evaluated as a whole class, so armour, quarters, cost and class type follow it.

import { outlastsSeries } from './class-maintenance'
import { SERVICE_TYPES, briefAlternative, evaluatePlan, fittedPackage, partsWith, screeningBase, serviceDesigns } from './class-plan'
import { addedWarnings } from './class-sweeps'
import { ENGINEERING_COMPONENT_TYPE, MAINTENANCE_LIFE_YEARS, MAINTENANCE_STORAGE_COMPONENT_TYPE, annualFailureRate, classMaintenanceSupplies, maintenanceLifeSeries } from './design-rules'
import { describeAmount, evaluateBrief, requirementOf } from './mission-briefs'
import { createFront } from './pareto'
import { TERMINATION, createRun, packageCount } from './search-run'

// How the packages were chosen: every one the part limit allows, or a cost-aware bounded search over engineering and storage designs.
export const PACKAGE_METHOD = Object.freeze({ EVERY: 'every', LEAST_STORAGE: 'leastStorage' })

const BUDGET = Object.freeze({ candidates: null, ms: 20000 })
// The most parts a search takes.
export const MOST_PARTS = 200
const EVERY_PACKAGE = 1000
const STORAGE_BNB_NODES = 450
const ENG_BNB_NODES = 350
const REFINE_LIMIT = 140
const COMMERCIAL_SUPPLY_STEPS = 14
const ARMOUR_TYPE = 11
const MISC_TYPE = 69
const EPS = 1e-9

const figureOf = (key) => ({ evaluation }) => evaluation.figures[key].value
const costOf = figureOf('costBP')
const sizeOf = figureOf('sizeHS')
const suppliesOf = figureOf('msp')
// Whether the supplies outlast the years the life rule covers, which leaves the life without a figure.
export const outlasts = ({ classification, maintenance }) => classification?.commercial === false && outlastsSeries(maintenance)
const lifeOf = ({ evaluation }) => (outlasts(evaluation) ? MAINTENANCE_LIFE_YEARS : evaluation.figures.maintenanceLife.value)
const axis = (label, noun, goal, read) => Object.freeze({ label, noun, goal, read })

const AXES = Object.freeze({
  cost: axis('Cost', 'cost', 'min', costOf),
  supplies: axis('Supplies', 'supplies', 'max', suppliesOf),
  life: axis('Life', 'life', 'max', lifeOf),
  size: axis('Size', 'size', 'min', sizeOf),
})

const keyOf = (picks) => picks.map(({ component, count }) => `${component.id}x${count}`).sort().join()
const partsIn = (picks) => picks.reduce((sum, { count }) => sum + count, 0)
const rounded = (value) => Number(value.toFixed(9))
const isCommercial = ({ evaluation }) => evaluation.classification.commercial
const byCost = (a, b) => costOf(a) - costOf(b) || sizeOf(a) - sizeOf(b) || partsIn(a.picks) - partsIn(b.picks)
const bySize = (a, b) => sizeOf(a) - sizeOf(b) || byCost(a, b)

// The packages of a list that no other one beats on some axes. Of packages alike on every axis the front keeps the first.
const unbeaten = (list, keys) => {
  const front = createFront(keys.map((key) => ({ key, goal: AXES[key].goal })), { name: ({ key }) => key, catalogue: AXES })

  list.forEach((item) => front.offer(item))

  return front.result({ explored: true, feasible: list.length }).members.map(({ set }) => set)
}

// The packages to show: the efficient ones, which no other found package beats on cost, supplies and life, and then those that are only worth their cost for being lighter, each group from the cheapest up. A military class and a commercial one are never compared with each other. Life is no axis for a commercial class, which has no failures, nor under LEAST_STORAGE, where not every package was tried.
const rankPackages = (found, method) => {
  const efficient = []
  const lighter = []

  for (const commercial of [false, true]) {
    const group = found.filter((item) => isCommercial(item) === commercial).sort(byCost)
    const axes = commercial || method === PACKAGE_METHOD.LEAST_STORAGE ? ['cost', 'supplies'] : ['cost', 'supplies', 'life']
    const best = unbeaten(group, axes)

    efficient.push(...best)
    lighter.push(...unbeaten(group, [...axes, 'size']).filter((item) => !best.includes(item)))
  }

  const [lightest] = [...efficient, ...lighter].sort(bySize)
  const shown = (list, isEfficient) => list.sort(byCost).map((item) => Object.freeze({ ...item, efficient: isEfficient, lightest: item === lightest }))

  return Object.freeze([...shown(efficient, true), ...shown(lighter, false)])
}

// Every package of up to `left` parts, each once.
function* everyPackage(catalogue, left, picks = [], from = 0) {
  yield picks
  for (let index = from; index < catalogue.length; index++) {
    for (let count = 1; count <= left; count++) yield * everyPackage(catalogue, left - count, [...picks, { component: catalogue[index], count }], index + 1)
  }
}

const dummyPart = (sizeHS, crew, source) => ({
  id: -1,
  name: 'Package placeholder',
  type: { id: MISC_TYPE, key: 'miscellaneous' },
  stock: false,
  size: { family: 'hs', value: sizeHS },
  cost: 0,
  crew,
  powerDemand: 0,
  htk: 0,
  minerals: {},
  quantities: {},
  flags: { military: false, shippingLine: false, noMaintFailure: true, singleSystemOnly: false, shipyardRepairOnly: false },
  tech: null,
  capabilities: ['size', 'cost', 'crew', 'powerDemand', 'minerals'],
  source: { ...source, origin: 'imported', pinned: true, rule: null },
})

// Builds a fast exact maintenance screener backed by settled-hull caching on (pkgSizeHS, pkgCrew).
const createScreener = (plan, context, targetYears) => {
  const base = screeningBase(plan, context)

  if (!base) return null
  const hullCache = new Map()
  const hullFor = (pkgSizeHS, pkgCrew) => {
    const key = `${pkgSizeHS.toFixed(9)}|${pkgCrew}`

    if (hullCache.has(key)) return hullCache.get(key)
    const settled = base.settleWith(pkgSizeHS > 0 || pkgCrew > 0 ? [{ componentId: -1, component: dummyPart(pkgSizeHS, pkgCrew, context.source), count: 1 }] : [])

    if (!settled) {
      hullCache.set(key, null)
      return null
    }
    const { hull } = settled
    let nonPkgCost = 0
    let nonPkgCrew = 0
    let hullMilitary = false
    let dacWidth = 0
    let dacWeighted = 0

    for (const { component, count } of hull.entries) {
      if (component.id === -1) continue
      nonPkgCost += component.cost * count
      nonPkgCrew += component.crew * count
      if (component.flags.military === true || ([8, 24, 41].includes(component.type.id) && component.size.value > 1)) hullMilitary = true
      if (component.type.id !== ARMOUR_TYPE && component.flags.noMaintFailure !== true) {
        const width = Math.ceil(component.size.value * count - EPS)

        dacWidth += width
        dacWeighted += component.cost * width
      }
    }
    const info = { sizeHS: hull.sizeHS, nonPkgCost, nonPkgCrew, hullMilitary, dacWidth, dacWeighted }

    hullCache.set(key, info)
    return info
  }
  const baseInfo = hullFor(0, 0)
  const plusSize = hullFor(1, 0)
  const plusCrew = hullFor(0, 10)
  const alphaBP = baseInfo && plusSize ? Math.max(0, plusSize.nonPkgCost - baseInfo.nonPkgCost) : 0
  const alphaCrew = baseInfo && plusCrew ? Math.max(0, (plusCrew.nonPkgCost - baseInfo.nonPkgCost) / 10) : 0

  // Evaluates a package quickly using the cached settled hull and shared maintenance rules; returns null if unresolved.
  const screen = (picks) => {
    let pkgSizeHS = 0
    let pkgCrew = 0
    let pkgCost = 0
    let engHS = 0
    let pkgMilitary = false
    let pkgDacWidth = 0
    let pkgDacWeighted = 0
    const storage = []

    for (const { component, count } of picks) {
      if (component.flags.military === null || component.flags.noMaintFailure === null) return null
      pkgSizeHS += component.size.value * count
      pkgCrew += component.crew * count
      pkgCost += component.cost * count
      if (component.flags.military === true) pkgMilitary = true
      if (component.flags.noMaintFailure !== true) {
        const width = Math.ceil(component.size.value * count - EPS)

        pkgDacWidth += width
        pkgDacWeighted += component.cost * width
      }
      if (component.type.id === ENGINEERING_COMPONENT_TYPE) {
        const value = component.quantities.engineeringHS

        if (!Number.isFinite(value)) return null
        engHS += value * count
      } else if (component.type.id === MAINTENANCE_STORAGE_COMPONENT_TYPE) {
        storage.push({ value: component.quantities.maintenanceMSP, count })
      }
    }
    const info = hullFor(rounded(pkgSizeHS), pkgCrew)

    if (!info) return null
    const costBP = info.nonPkgCost + pkgCost
    const totalWidth = info.dacWidth + pkgDacWidth
    const repair = totalWidth > 0 ? (info.dacWeighted + pkgDacWeighted) / totalWidth : 0
    const commercial = base.commercialEligible && !info.hullMilitary && !pkgMilitary && engHS >= 1 - EPS
    const afr = annualFailureRate({ sizeHS: info.sizeHS, engineeringValue: engHS }).value
    const msp = classMaintenanceSupplies({ sizeHS: info.sizeHS, cost: costBP, engineeringValue: engHS, storage }).value

    if (afr === null || msp === null) return null
    const lifeRes = commercial ? null : maintenanceLifeSeries({ commercial: false, baseFailureChance: afr, averageRepairCost: repair, maintSupplies: msp })
    const outlastsRule = !commercial && lifeRes.value === null && afr > 0 && repair > 0 && msp !== null
    const life = commercial ? null : lifeRes.value ? lifeRes.value.life : null
    const reaches = commercial || outlastsRule || (life !== null && life >= targetYears)
    const engMsp = engHS > 0 ? msp - storage.reduce((sum, { value, count }) => sum + Math.floor(value * count + EPS), 0) : 0

    return { sizeHS: info.sizeHS, costBP, crew: info.nonPkgCrew + pkgCrew, msp, engMsp, engHS, afr, repair, commercial, outlasts: outlastsRule, life, reaches, picks }
  }

  return { baseInfo, alphaBP, alphaCrew, screen, commercialEligible: base.commercialEligible }
}

// Minimum storage MSP needed to achieve `targetYears` given current AFR, average repair cost, and engineering MSP.
const neededStorageFor = (screened, targetYears) => {
  if (screened.commercial || screened.outlasts || screened.afr <= 0 || screened.repair <= 0) return 0
  const firstYear = screened.repair * screened.afr / 100
  const whole = Math.floor(targetYears)
  const frac = targetYears - whole
  const requiredTotal = firstYear * (whole * (whole + 1) / 2 + frac * (whole + 1))

  return Math.max(0, Math.ceil(requiredTotal - screened.engMsp - EPS))
}

const suffixMins = (items, valueOf) => {
  const mins = new Array(items.length)

  for (let i = items.length - 1; i >= 0; i--) {
    const v = valueOf(items[i])

    mins[i] = i === items.length - 1 ? v : Math.min(v, mins[i + 1])
  }
  return mins
}

// Part-bounded branch-and-bound solver for reaching >= `wanted` of a quantity (`msp` or `engHS`) across ALL designs without dropping smaller or lower-density parts.
const makeBoundedSolver = (designs, valueOf, metricOf) => {
  if (!designs.length) return () => null
  const ordered = [...designs].sort((a, b) => {
    const ra = metricOf(a) / valueOf(a)
    const rb = metricOf(b) / valueOf(b)

    if (Math.abs(ra - rb) > 1e-9 * Math.max(1, Math.abs(ra), Math.abs(rb))) return ra - rb
    return valueOf(b) - valueOf(a) || a.size - b.size
  })
  const maxVal = suffixMins(ordered, (d) => -valueOf(d)).map((v) => -v)
  const minRatio = suffixMins(ordered, (d) => metricOf(d) / valueOf(d))

  return (wanted, leftParts, maxNodes, tieBreak = 'parts') => {
    if (wanted <= EPS) return []
    if (leftParts <= 0) return null
    let best = null
    let bestMetric = Infinity
    let bestParts = Infinity
    let bestSize = Infinity
    let bestCost = Infinity
    const consider = (picks, metric, parts, size, cost) => {
      const better = metric < bestMetric - EPS || (Math.abs(metric - bestMetric) <= EPS && (tieBreak === 'size' ? size < bestSize - EPS || (Math.abs(size - bestSize) <= EPS && parts < bestParts) : parts < bestParts || (parts === bestParts && (size < bestSize - EPS || (Math.abs(size - bestSize) <= EPS && cost < bestCost - EPS)))))

      if (better) {
        best = picks.filter(({ count }) => count > 0)
        bestMetric = metric
        bestParts = parts
        bestSize = size
        bestCost = cost
      }
    }

    // Seed with every single-design overshoot that fits within `leftParts`.
    for (const d of ordered) {
      const v = valueOf(d)
      const c = Math.ceil((wanted - EPS) / v)

      if (c <= leftParts) consider([{ component: d.component, count: c }], metricOf(d) * c, c, d.size * c, d.cost * c)
    }

    // Seed with greedy ordered-order pass plus single-step overshoot at each index so exact and near-exact mixes start with a tight bound.
    {
      let rem = wanted
      let left = leftParts
      let metric = 0
      let size = 0
      let cost = 0
      const gPicks = []

      for (let i = 0; i < ordered.length && left > 0 && rem > EPS; i++) {
        const d = ordered[i]
        const v = valueOf(d)
        const m = metricOf(d)
        const c = Math.min(left, Math.floor((rem + EPS) / v))
        const over = Math.min(left, c + 1)

        if (over > c && rem - v * over <= EPS) consider([...gPicks, { component: d.component, count: over }], metric + m * over, leftParts - left + over, size + d.size * over, cost + d.cost * over)
        if (c > 0) {
          gPicks.push({ component: d.component, count: c })
          rem -= v * c
          left -= c
          metric += m * c
          size += d.size * c
          cost += d.cost * c
        }
      }
      if (rem <= EPS) consider(gPicks, metric, leftParts - left, size, cost)
    }

    let nodes = 0
    const cur = []
    const walk = (idx, rem, partsLeft, metric, size, cost) => {
      if (nodes++ > maxNodes) return
      if (rem <= EPS) {
        consider(cur.slice(), metric, leftParts - partsLeft, size, cost)
        return
      }
      if (idx >= ordered.length || partsLeft <= 0) return
      if (rem > maxVal[idx] * partsLeft + EPS) return
      const lb = metric + rem * minRatio[idx]

      if (lb > bestMetric + EPS) return
      if (lb >= bestMetric - EPS && tieBreak === 'parts' && leftParts - partsLeft >= bestParts) return

      const d = ordered[idx]
      const v = valueOf(d)
      const m = metricOf(d)
      const maxCount = Math.min(partsLeft, Math.ceil((rem - EPS) / v))

      for (let count = maxCount; count >= 0; count--) {
        if (nodes > maxNodes) return
        const nextMetric = metric + m * count

        if (nextMetric > bestMetric + EPS) continue
        if (count > 0) cur.push({ component: d.component, count })
        walk(idx + 1, rem - v * count, partsLeft - count, nextMetric, size + d.size * count, cost + d.cost * count)
        if (count > 0) cur.pop()
      }
    }

    walk(0, wanted, leftParts, 0, 0, 0)
    return best
  }
}

const wrapDesign = (component, quantityName, alphaBP, alphaCrew, whole = false) => {
  const rawVal = component.quantities[quantityName]
  const value = whole ? Math.floor(rawVal + EPS) : rawVal

  return { component, value, size: component.size.value, cost: component.cost, crew: component.crew, effCost: component.cost + component.size.value * alphaBP + component.crew * alphaCrew }
}

const uniquePicks = (list) => {
  const seen = new Map()

  for (const picks of list) if (picks) seen.set(keyOf(picks), picks)
  return [...seen.values()]
}

// Generates engineering mixes reaching >= targetHS under multiple objectives (cost, size, crew, fewest parts).
const makeEngineeringSolvers = (engDesigns) => {
  const items = engDesigns.filter(({ value }) => value > 0)
  const byEff = makeBoundedSolver(items, (d) => d.value, (d) => d.effCost)
  const byRaw = makeBoundedSolver(items, (d) => d.value, (d) => d.cost)
  const bySize = makeBoundedSolver(items, (d) => d.value, (d) => d.size)
  const byCrew = makeBoundedSolver(items, (d) => d.value, (d) => Math.max(0.01, d.crew + d.effCost * 0.001))
  const byParts = makeBoundedSolver(items, (d) => d.value, () => 1)
  const unequal = items.some((d) => Math.abs(d.cost / d.value - items[0].cost / items[0].value) > 1e-6)
  const mixesFor = (targetHS, maxParts) => {
    if (targetHS <= EPS) return [[]]
    return uniquePicks([
      byEff(targetHS, maxParts, ENG_BNB_NODES),
      bySize(targetHS, maxParts, ENG_BNB_NODES, 'size'),
      byParts(targetHS, maxParts, ENG_BNB_NODES),
      byCrew(targetHS, maxParts, ENG_BNB_NODES),
      ...(unequal ? [byRaw(targetHS, maxParts, ENG_BNB_NODES)] : []),
    ])
  }

  return { items, mixesFor, byEff, bySize, byParts }
}

// Generates distinct engineering multisets with engineeringHS inside [lo, hi] within `maxParts`, capped at `limit`.
const refineEngineering = (items, lo, hi, maxParts, limit, { belowOne = false } = {}) => {
  if (!items.length || maxParts <= 0) return []
  const ordered = [...items].sort((a, b) => a.value - b.value || a.effCost - b.effCost)
  const smallFirst = ordered.filter((d) => d.value <= Math.max(1, hi - lo + 0.05))
  const pool = smallFirst.length ? smallFirst : ordered
  const maxStep = Math.max(...pool.map((d) => d.value))
  const byAmount = new Map()
  const cap = hi
  const walk = (idx, left, engHS, cost, crew, picks) => {
    if (byAmount.size >= limit * 4) return
    if (engHS >= lo - EPS && engHS <= cap + EPS && (!belowOne || engHS < 1 - EPS)) {
      const k = `${engHS.toFixed(4)}|${crew}`
      const prev = byAmount.get(k)

      if (!prev || cost < prev.cost - EPS || (Math.abs(cost - prev.cost) <= EPS && partsIn(picks) < partsIn(prev.picks))) {
        byAmount.set(k, { engHS, cost, crew, picks: picks.filter(({ count }) => count > 0) })
      }
    }
    if (idx >= pool.length || left <= 0 || engHS > cap + EPS) return
    const d = pool[idx]
    const maxCount = Math.min(left, Math.floor((cap - engHS + EPS) / d.value))

    for (let count = 0; count <= maxCount; count++) {
      if (engHS + d.value * count + maxStep * (left - count) < lo - EPS) continue
      if (count > 0) picks.push({ component: d.component, count })
      walk(idx + 1, left - count, engHS + d.value * count, cost + d.effCost * count, crew + d.crew * count, picks)
      if (count > 0) picks.pop()
    }
  }

  // First seed with all combinations of up to 3 parts of the whole engineering catalogue around [lo, hi] (covers e.g. 1x1 HS + 1x0.1 HS).
  const seedBase = (idx, left, engHS, cost, crew, picks) => {
    if (byAmount.size >= limit * 3) return
    if (engHS >= lo - EPS && engHS <= cap + EPS && (!belowOne || engHS < 1 - EPS)) {
      const k = `${engHS.toFixed(4)}|${crew}`
      const prev = byAmount.get(k)

      if (!prev || cost < prev.cost - EPS) byAmount.set(k, { engHS, cost, crew, picks: picks.filter(({ count }) => count > 0) })
    }
    if (idx >= ordered.length || left <= 0 || engHS > cap + EPS) return
    const d = ordered[idx]
    const maxCount = Math.min(left, Math.floor((cap - engHS + EPS) / d.value))

    for (let count = 0; count <= maxCount; count++) {
      if (count > 0) picks.push({ component: d.component, count })
      seedBase(idx + 1, left - count, engHS + d.value * count, cost + d.effCost * count, crew + d.crew * count, picks)
      if (count > 0) picks.pop()
    }
  }

  seedBase(0, Math.min(maxParts, 3), 0, 0, 0, [])
  if (hi <= 2.5) walk(0, Math.min(maxParts, 4), 0, 0, 0, [])

  return [...byAmount.values()].sort((a, b) => a.cost - b.cost || a.crew - b.crew).slice(0, limit).map(({ picks }) => picks)
}

const paretoCostMsp = (list) => {
  const sorted = [...list].sort((a, b) => a.costBP - b.costBP || b.msp - a.msp)
  const front = []
  let bestMsp = -Infinity

  for (const item of sorted) {
    if (item.msp > bestMsp) {
      front.push(item)
      bestMsp = item.msp
    }
  }
  return front
}

const pareto3D = (list) => {
  const sorted = [...list].sort((a, b) => a.costBP - b.costBP || a.sizeHS - b.sizeHS || b.msp - a.msp || partsIn(a.picks) - partsIn(b.picks))
  const front = []

  for (const item of sorted) {
    if (!front.some((p) => p.costBP <= item.costBP + EPS && p.sizeHS <= item.sizeHS + EPS && p.msp >= item.msp)) front.push(item)
  }
  return front
}

function* searchPackages(plan, context, { targetYears, maxParts, budget = BUDGET }, pace = { expired: () => false }) {
  const catalogue = serviceDesigns(context)
  const start = evaluatePlan(plan, context)
  const total = packageCount(maxParts, catalogue.length)
  const every = total !== null && total <= EVERY_PACKAGE
  const method = every ? PACKAGE_METHOD.EVERY : PACKAGE_METHOD.LEAST_STORAGE
  const judged = new Map()
  const found = new Map()
  const keptPicks = new Map()
  const missing = new Set()
  let fittedKey = null
  let unknown = 0
  let progress = 0

  const counts = () => ({ total: every ? total : null, evaluated: judged.size, pruned: every ? 0 : null, unexplored: every ? Math.max(0, total - judged.size) : null, feasible: found.size, retained: found.size, prunedBy: null })
  const limits = Object.freeze({ targetYears, maxParts, timeMs: budget.ms ?? null, candidates: budget.candidates ?? null })
  // Finalizes the screened Pareto fronts, least-storage engineering representatives, and fitted package lazily so hot search loops skip full evaluation while stopped or finished outcomes stay exact.
  const materializeFront = () => {
    if (every || !keptPicks.size) return
    const all = [...keptPicks.values()]
    const toFinalize = new Map()
    const keep = (res) => { if (res) toFinalize.set(keyOf(res.picks), res) }

    for (const commercial of [false, true]) {
      const regime = all.filter((r) => r.commercial === commercial)

      if (!regime.length) continue
      paretoCostMsp(regime).forEach(keep)
      pareto3D(regime).forEach(keep)
    }
    const minStorByEng = new Map()

    for (const res of all) {
      const k = res.engHS.toFixed(4)
      const storHS = res.picks.filter(({ component }) => component.type.id === MAINTENANCE_STORAGE_COMPONENT_TYPE).reduce((sum, { component, count }) => sum + component.size.value * count, 0)
      const prev = minStorByEng.get(k)

      if (!prev || storHS < prev.storHS - EPS || (Math.abs(storHS - prev.storHS) <= EPS && res.costBP < prev.res.costBP - EPS)) minStorByEng.set(k, { storHS, res })
    }
    for (const { res } of minStorByEng.values()) keep(res)
    if (fittedKey !== null && keptPicks.has(fittedKey)) keep(keptPicks.get(fittedKey))
    for (const [key, res] of toFinalize) if (!found.has(key)) finalize(res.picks)
  }
  const answer = (termination) => {
    materializeFront()
    const proved = every && termination === TERMINATION.EXHAUSTED && unknown === 0

    return { found: Object.freeze([...found.values()]), packages: rankPackages([...found.values()], method), method, exhaustive: every, proved, limits, unresolved: false, unknown: { count: unknown, missing: Object.freeze([...missing]) }, counts: counts(), termination }
  }
  const step = () => ({ progress, counts: counts(), snapshot: () => answer(null) })
  const outOfCandidates = () => budget.candidates != null && judged.size >= budget.candidates

  // Full evaluation via `evaluatePlan`, guaranteeing advertised figures match applying the package.
  const finalize = (picks) => {
    const key = keyOf(picks)

    if (found.has(key)) return found.get(key)
    const next = partsWith(plan, context, SERVICE_TYPES, picks)
    const evaluation = evaluatePlan(next, context)
    const { classification, figures } = evaluation
    const commercial = classification && classification.commercial
    const life = figures.maintenanceLife
    const lasts = commercial === true || outlasts(evaluation)
    const known = lasts || (commercial === false && life.value !== null)

    if (!known) {
      unknown++
      ;(!classification ? evaluation.missing : commercial === null ? classification.missing : life.inputs.missing).forEach((name) => missing.add(name))
    }
    const item = known && (lasts || life.value >= targetYears) ? Object.freeze({ key, picks: Object.freeze(picks), plan: next, evaluation }) : null

    judged.set(key, item)
    if (item) found.set(key, item)
    return item
  }

  if (start.status !== 'resolved') return { ...answer(TERMINATION.EXHAUSTED), unresolved: true, unknown: { count: 0, missing: start.missing } }

  if (every) {
    for (const picks of everyPackage(catalogue, maxParts)) {
      if (outOfCandidates()) return answer(TERMINATION.CANDIDATE_BUDGET)
      finalize(picks)
      progress = total ? judged.size / total : 0
      yield step()
    }
    return answer(TERMINATION.EXHAUSTED)
  }

  const screener = createScreener(plan, context, targetYears)
  const screenedCache = new Map()

  // Screens a package quickly via cached settled-hull sizing; reaching candidates are queued in `keptPicks` and finalized lazily in `materializeFront()`.
  const screenPkg = (picks) => {
    const key = keyOf(picks)

    if (screenedCache.has(key)) return screenedCache.get(key)
    if (outOfCandidates()) return null
    if (!screener) {
      const next = partsWith(plan, context, SERVICE_TYPES, picks)
      const evaluation = evaluatePlan(next, context)
      const { classification, figures } = evaluation
      const commercial = classification && classification.commercial
      const life = figures.maintenanceLife
      const lasts = commercial === true || outlasts(evaluation)
      const known = lasts || (commercial === false && life.value !== null)

      if (!known) {
        unknown++
        ;(!classification ? evaluation.missing : commercial === null ? classification.missing : life.inputs.missing).forEach((name) => missing.add(name))
        judged.set(key, null)
        screenedCache.set(key, null)
        return null
      }
      const reaches = lasts || life.value >= targetYears
      const item = reaches ? Object.freeze({ key, picks: Object.freeze(picks), plan: next, evaluation }) : null

      judged.set(key, item)
      if (item) found.set(key, item)
      const engHS = picks.filter(({ component }) => component.type.id === ENGINEERING_COMPONENT_TYPE).reduce((sum, { component, count }) => sum + component.quantities.engineeringHS * count, 0)
      const storMsp = picks.filter(({ component }) => component.type.id === MAINTENANCE_STORAGE_COMPONENT_TYPE).reduce((sum, { component, count }) => sum + Math.floor((component.quantities.maintenanceMSP || 0) * count + EPS), 0)
      const msp = figures.msp.value
      const res = {
        sizeHS: figures.sizeHS.value,
        costBP: figures.costBP.value,
        crew: figures.crew.value,
        msp,
        engMsp: engHS > 0 && msp !== null ? msp - storMsp : 0,
        engHS,
        afr: figures.failureRate.value,
        repair: figures.repairCost.value,
        commercial,
        outlasts: outlasts(evaluation),
        life: life.value,
        reaches,
        picks,
      }

      screenedCache.set(key, res)
      return res
    }
    const res = screener.screen(picks)

    screenedCache.set(key, res)
    if (!res) {
      finalize(picks)
      return null
    }
    judged.set(key, res.reaches ? res : null)
    return res
  }
  const keepResult = (res) => {
    if (res && res.reaches) keptPicks.set(keyOf(res.picks), res)
    return res
  }

  // Always retain the currently fitted package if it fits within `maxParts` and uses only catalogue designs.
  const fitted = fittedPackage(plan, context)

  fittedKey = partsIn(fitted) <= maxParts && fitted.every(({ component }) => catalogue.some(({ id }) => id === component.id)) ? keyOf(fitted) : null
  if (fittedKey !== null) keepResult(screenPkg(fitted))

  const plain = catalogue.filter(({ flags }) => flags.military !== true)
  const passes = plain.length < catalogue.length ? [plain, catalogue] : [catalogue]
  const alphaBP = screener ? screener.alphaBP : 0
  const alphaCrew = screener ? screener.alphaCrew : 0

  for (const designs of passes) {
    if (outOfCandidates()) break
    // Keep ALL designs in both categories (no density filter, no SMALLEST_SHARE drop).
    const engDesigns = designs.filter((d) => d.type.id === ENGINEERING_COMPONENT_TYPE).map((d) => wrapDesign(d, 'engineeringHS', alphaBP, alphaCrew, false)).filter(({ value }) => value > 0)
    const storDesigns = designs.filter((d) => d.type.id === MAINTENANCE_STORAGE_COMPONENT_TYPE).map((d) => wrapDesign(d, 'maintenanceMSP', alphaBP, alphaCrew, true)).filter(({ value }) => value > 0)
    const storUnequalRaw = storDesigns.length > 1 && storDesigns.some((d) => Math.abs(d.cost / d.value - storDesigns[0].cost / storDesigns[0].value) > 1e-6)
    const storByEff = makeBoundedSolver(storDesigns, (d) => d.value, (d) => d.effCost)
    const storByRaw = makeBoundedSolver(storDesigns, (d) => d.value, (d) => d.cost)
    const storBySize = makeBoundedSolver(storDesigns, (d) => d.value, (d) => d.size)
    const storModes = storUnequalRaw ? [['cost', storByEff], ['raw', storByRaw], ['size', storBySize]] : [['cost', storByEff], ['size', storBySize]]
    const engSolvers = makeEngineeringSolvers(engDesigns)
    const minStorEffRate = storDesigns.length ? Math.min(...storDesigns.map((d) => d.effCost / d.value)) : 0
    const phaseResults = new Map()
    const storMspOf = (picks) => picks.reduce((sum, { component, count }) => sum + Math.floor((component.quantities.maintenanceMSP || 0) * count + EPS), 0)
    const minStorStep = storDesigns.length ? Math.min(...storDesigns.map((d) => d.value)) : 1
    const recordResult = (res) => {
      if (res && res.reaches) {
        keepResult(res)
        phaseResults.set(keyOf(res.picks), res)
      }
      return res
    }
    const record = (picks) => recordResult(screenPkg(picks))

    // Pairs one engineering mix with storage across cost, raw-cost (when unequal), and size objectives, using bracket-then-bisect so the kept military fit has no storage to spare.
    function* pairWithStorage(engPicks) {
      const engParts = partsIn(engPicks)

      if (engParts > maxParts || outOfCandidates()) return
      const alone = record(engPicks)

      if (pace.expired()) yield step()
      if (!alone || alone.commercial || alone.reaches || !storDesigns.length) return
      const left = maxParts - engParts

      if (left <= 0) return

      for (const [, solver] of storModes) {
        if (outOfCandidates()) return
        let loFail = 0
        let hiOk = Infinity
        let best = null
        let lastGot = -1
        let wanted = neededStorageFor(alone, targetYears)

        for (let iter = 0; iter < 10 && !outOfCandidates(); iter++) {
          const storPicks = solver(wanted, left, STORAGE_BNB_NODES)

          if (pace.expired()) yield step()
          if (!storPicks) break
          const gotMsp = storMspOf(storPicks)
          const res = screenPkg([...engPicks, ...storPicks])

          if (pace.expired()) yield step()
          if (!res) break
          if (res.reaches || res.commercial) {
            best = res
            hiOk = gotMsp
            break
          }
          loFail = Math.max(loFail, gotMsp)
          const nextWanted = neededStorageFor(res, targetYears)

          if (gotMsp <= lastGot && nextWanted <= wanted) break
          lastGot = gotMsp
          wanted = nextWanted > gotMsp ? nextWanted : gotMsp + Math.max(minStorStep, Math.ceil(gotMsp * 0.03))
        }
        if (!best) continue
        if (loFail === 0 && hiOk > minStorStep && !outOfCandidates()) {
          const probeTarget = Math.max(0, hiOk - Math.max(minStorStep, Math.ceil(hiOk * 0.05)))
          const storPicks = solver(probeTarget, left, STORAGE_BNB_NODES)

          if (storPicks) {
            const gotMsp = storMspOf(storPicks)

            if (gotMsp < hiOk) {
              const res = screenPkg([...engPicks, ...storPicks])

              if (res && (res.reaches || res.commercial)) {
                best = res
                hiOk = gotMsp
              } else {
                loFail = Math.max(loFail, gotMsp)
              }
            }
          }
        }
        for (let stepIdx = 0; stepIdx < 10 && hiOk - loFail > minStorStep && !outOfCandidates(); stepIdx++) {
          const mid = Math.floor((loFail + hiOk) / 2)
          const storPicks = solver(mid, left, STORAGE_BNB_NODES)

          if (pace.expired()) yield step()
          if (!storPicks) {
            loFail = mid
            continue
          }
          const gotMsp = storMspOf(storPicks)

          if (gotMsp >= hiOk) {
            loFail = mid
            continue
          }
          const res = screenPkg([...engPicks, ...storPicks])

          if (pace.expired()) yield step()
          if (res && (res.reaches || res.commercial)) {
            best = res
            hiOk = gotMsp
          } else {
            loFail = Math.max(loFail, gotMsp, mid)
          }
        }
        recordResult(best)
      }
    }

    // Phase 1: Coarse sweep of engineering HS from 0 up to the point needing no storage.
    const maxEngAvail = engDesigns.reduce((m, d) => Math.max(m, d.value * maxParts), 0)
    let noStorHS = 0

    if (engDesigns.length) {
      let lo = 0
      let hi = maxEngAvail

      for (let i = 0; i < 14 && hi - lo > 0.25 && !outOfCandidates(); i++) {
        const mid = rounded((lo + hi) / 2)
        const picks = engSolvers.byParts(mid, maxParts, ENG_BNB_NODES)
        const res = picks ? record(picks) : null

        if (pace.expired()) yield step()
        if (res && res.reaches) hi = mid
        else lo = mid
      }
      noStorHS = hi
    }

    const targets = new Set([0])
    const commercialEligible = screener ? screener.commercialEligible : start.classification.commercial || plan.months >= 3

    if (commercialEligible) {
      for (const t of [0.1, 0.25, 0.5, 0.75, 0.9, 1.0]) if (t <= maxEngAvail + EPS) targets.add(t)
    }
    const denseEnd = Math.min(noStorHS, 4)

    for (let t = 0.25; t <= denseEnd + EPS; t += 0.25) targets.add(rounded(t))
    if (noStorHS > denseEnd) {
      const span = noStorHS - denseEnd
      const stride = Math.max(0.5, span / 20)

      for (let t = denseEnd + stride; t < noStorHS; t += stride) targets.add(rounded(t))
      targets.add(rounded(noStorHS))
    }

    const targetList = [...targets].sort((a, b) => a - b)

    for (let i = 0; i < targetList.length; i++) {
      if (outOfCandidates()) break
      progress = Math.min(0.45, i / Math.max(1, targetList.length) * 0.45)
      for (const engPicks of engSolvers.mixesFor(targetList[i], maxParts)) {
        if (outOfCandidates()) break
        yield * pairWithStorage(engPicks)
      }
      yield step()
    }

    // Commercial regime: explore multiple >= 1 HS engineering bases and sweep storage targets across ALL storage designs.
    progress = 0.45
    const commBases = uniquePicks([...engSolvers.mixesFor(1.0, maxParts), ...[...phaseResults.values()].filter((r) => r.commercial).map((r) => r.picks.filter(({ component }) => component.type.id === ENGINEERING_COMPONENT_TYPE))])

    if (storDesigns.length && commBases.length) {
      const maxStorMSP = Math.max(...storDesigns.map((d) => d.value * maxParts))

      for (const engPicks of commBases.slice(0, 4)) {
        if (outOfCandidates()) break
        const left = maxParts - partsIn(engPicks)

        if (left <= 0) continue
        // Try single-bay counts of each storage design (up to a few evenly spaced steps).
        for (const d of storDesigns) {
          const stride = Math.max(1, Math.ceil(left / 6))

          for (let c = 1; c <= left; c += stride) {
            record([...engPicks, { component: d.component, count: c }])
            if (pace.expired()) yield step()
          }
          if (left > 1) record([...engPicks, { component: d.component, count: left }])
        }
        // Also sweep MSP targets with cost/raw/size solvers to catch multi-design mixes.
        const maxReach = Math.min(maxStorMSP, Math.max(...storDesigns.map((d) => d.value)) * left)

        for (let s = 1; s <= COMMERCIAL_SUPPLY_STEPS; s++) {
          const mspGoal = Math.round(maxReach * s / COMMERCIAL_SUPPLY_STEPS)

          if (mspGoal <= 0) continue
          for (const [, solver] of storModes) {
            const storPicks = solver(mspGoal, left, STORAGE_BNB_NODES)

            if (storPicks) record([...engPicks, ...storPicks])
            if (pace.expired()) yield step()
          }
        }
      }
    }

    // Phase 2: Fine neighborhood refinement using ALL small engineering parts (e.g. 0.1 HS, 0.25 HS, 0.5 HS).
    progress = 0.55
    const milFound = [...phaseResults.values()].filter((r) => !r.commercial)

    if (milFound.length && engDesigns.length) {
      const byBP = [...milFound].sort((a, b) => a.costBP - b.costBP)
      const byHS = [...milFound].sort((a, b) => a.sizeHS - b.sizeHS)
      const byNet = [...milFound].sort((a, b) => (a.costBP - a.msp * minStorEffRate) - (b.costBP - b.msp * minStorEffRate))
      const seeds = [...new Set([...byBP.slice(0, 5), ...byHS.slice(0, 3), ...byNet.slice(0, 3)].map((r) => rounded(r.engHS)))]
      const refined = new Map()

      for (const seed of seeds) {
        const lo = Math.max(0, rounded(seed - 0.6))
        const hi = rounded(seed + 0.6)

        for (const picks of refineEngineering(engSolvers.items, lo, hi, maxParts, Math.ceil(REFINE_LIMIT / Math.max(1, seeds.length)))) {
          refined.set(keyOf(picks), picks)
        }
      }
      if (commercialEligible) {
        for (const picks of refineEngineering(engSolvers.items, 0, 0.99, Math.min(maxParts, 4), 24, { belowOne: true })) {
          refined.set(keyOf(picks), picks)
        }
      }

      const refinedList = [...refined.values()]

      for (let i = 0; i < refinedList.length; i++) {
        if (outOfCandidates()) break
        progress = Math.min(0.8, 0.55 + i / Math.max(1, refinedList.length) * 0.25)
        yield * pairWithStorage(refinedList[i])
      }
      yield step()

      // Local 1-for-1 engineering swap around the cheapest valid military package to catch crew-quarters step cliffs.
      let improved = true

      for (let pass = 0; pass < 4 && improved && !outOfCandidates(); pass++) {
        improved = false
        const currentBest = [...phaseResults.values()].filter((r) => !r.commercial).sort((a, b) => a.costBP - b.costBP)[0]

        if (!currentBest) break
        const prevCost = currentBest.costBP
        const engOnly = currentBest.picks.filter(({ component }) => component.type.id === ENGINEERING_COMPONENT_TYPE)
        const neighbors = []

        for (const d of engSolvers.items) neighbors.push([...engOnly, { component: d.component, count: 1 }].reduce((acc, p) => { const f = acc.find((x) => x.component.id === p.component.id); if (f) f.count += p.count; else acc.push({ ...p }); return acc }, []))
        for (let idx = 0; idx < engOnly.length; idx++) {
          const reduced = engOnly.map((p, i) => (i === idx ? { ...p, count: p.count - 1 } : { ...p })).filter(({ count }) => count > 0)

          neighbors.push(reduced)
          for (const d of engSolvers.items) {
            if (d.component.id === engOnly[idx].component.id) continue
            const swapped = [...reduced]
            const existing = swapped.find((p) => p.component.id === d.component.id)

            if (existing) existing.count += 1
            else swapped.push({ component: d.component, count: 1 })
            neighbors.push(swapped)
          }
        }
        for (const n of uniquePicks(neighbors)) {
          if (outOfCandidates()) break
          yield * pairWithStorage(n)
        }
        const nextBest = [...phaseResults.values()].filter((r) => !r.commercial).sort((a, b) => a.costBP - b.costBP)[0]

        if (nextBest && nextBest.costBP < prevCost - EPS) improved = true
      }
    }

    // Cost-vs-MSP Pareto top-up pass across both regimes using actual part-bounded storage costs, admitting only candidates that strictly beat a current front point so dominated overshoots never pollute the front.
    progress = 0.8
    if (storDesigns.length && !outOfCandidates()) {
      const topUpSolvers = storUnequalRaw ? [storByEff, storByRaw] : [storByEff]

      for (const commercial of [false, true]) {
        for (let pass = 0; pass < 8 && !outOfCandidates(); pass++) {
          const regimeItems = [...phaseResults.values()].filter((r) => r.commercial === commercial)

          if (!regimeItems.length) break
          const front = paretoCostMsp(regimeItems)
          const baseMap = new Map()
          const addBase = (engPicks, engMsp) => {
            if (partsIn(engPicks) >= maxParts) return
            const k = keyOf(engPicks)

            if (baseMap.has(k)) return
            const base = screenPkg(engPicks)

            if (base) baseMap.set(k, { engPicks, engMsp, baseCost: base.costBP })
          }

          for (const r of front) addBase(r.picks.filter(({ component }) => component.type.id === ENGINEERING_COMPONENT_TYPE), r.engMsp)
          let added = 0

          for (const r of [...regimeItems].sort((a, b) => (a.costBP - a.msp * minStorEffRate) - (b.costBP - b.msp * minStorEffRate))) {
            const ep = r.picks.filter(({ component }) => component.type.id === ENGINEERING_COMPONENT_TYPE)
            const k = keyOf(ep)

            if (partsIn(ep) < maxParts && !baseMap.has(k)) {
              addBase(ep, r.engMsp)
              if (++added >= 12) break
            }
          }
          added = 0
          for (const r of [...regimeItems].sort((a, b) => a.costBP - b.costBP)) {
            const ep = r.picks.filter(({ component }) => component.type.id === ENGINEERING_COMPONENT_TYPE)
            const k = keyOf(ep)

            if (partsIn(ep) < maxParts && !baseMap.has(k)) {
              addBase(ep, r.engMsp)
              if (++added >= 8) break
            }
          }
          if (!commercial) {
            if (maxParts > 0) addBase([], 0)
          } else {
            for (const ep of commBases.slice(0, 6)) {
              const screened = screenPkg(ep)

              if (screened) addBase(ep, screened.engMsp)
            }
          }

          const bases = [...baseMap.values()].sort((a, b) => a.baseCost - b.baseCost || partsIn(a.engPicks) - partsIn(b.engPicks))
          let improved = false

          for (const f of front) {
            if (outOfCandidates()) break
            const targetMsp = f.msp
            let bestCost = f.costBP

            for (const { engPicks, engMsp, baseCost } of bases) {
              if (targetMsp <= engMsp || outOfCandidates()) continue
              const left = maxParts - partsIn(engPicks)
              const need = targetMsp - engMsp

              if (baseCost + Math.max(0, need) * minStorEffRate * 0.85 >= bestCost) continue
              for (const solver of topUpSolvers) {
                const storPicks = solver(need, left, STORAGE_BNB_NODES)

                if (storPicks) {
                  const res = screenPkg([...engPicks, ...storPicks])

                  if (res && res.reaches && res.commercial === commercial && res.costBP < bestCost - EPS && res.msp >= targetMsp) {
                    recordResult(res)
                    bestCost = res.costBP
                    improved = true
                  } else if (res && res.msp < targetMsp) {
                    const corrected = solver(need + (targetMsp - res.msp), left, STORAGE_BNB_NODES)

                    if (corrected) {
                      const res2 = screenPkg([...engPicks, ...corrected])

                      if (res2 && res2.reaches && res2.commercial === commercial && res2.costBP < bestCost - EPS && res2.msp >= targetMsp) {
                        recordResult(res2)
                        bestCost = res2.costBP
                        improved = true
                      }
                    }
                  }
                }
                if (pace.expired()) yield step()
              }
            }
          }

          if (!improved) break
        }
      }
    }
    progress = 0.95
    yield step()
  }

  return answer(outOfCandidates() ? TERMINATION.CANDIDATE_BUDGET : TERMINATION.EXHAUSTED)
}

// A run (utilities/search-run.js) whose result is { found, packages, method, exhaustive, proved, limits, unresolved, unknown, counts, termination }. `found` has every feasible package kept, as { key, picks, plan, evaluation }, and `packages` those worth listing with { efficient, lightest }, as `rankPackages` orders them. `unknown` counts packages without a life figure and names what is missing. `proved` is true only when every package in the part limit was tried with zero unknowns.
export const packagesRun = (plan, context, { targetYears, maxParts, budget = BUDGET, now }) => createRun({
  kind: 'classPackages',
  input: { plan, targetYears, maxParts, selection: context.selection, componentState: context.source.componentState },
  domain: { signature: `classPackages:${targetYears}:${maxParts}`, total: null },
  budget,
  now,
  search: (pace) => searchPackages(plan, context, { targetYears, maxParts, budget }, pace),
})

const counted = (count, format) => `${format(count)} ${count === 1 ? 'package' : 'packages'}`
const partsOf = (count, format) => `${format(count)} ${count === 1 ? 'part' : 'parts'}`
const joined = (words) => (words.length < 2 ? words.join('') : `${words.slice(0, -1).join(', ')} and ${words[words.length - 1]}`)
const goalOf = ({ targetYears }, format) => `${format(targetYears)} ${targetYears === 1 ? 'year' : 'years'}`
const limitsSummary = ({ incomplete, termination, descriptor, result, counts }, format) => {
  const { maxParts } = descriptor.input
  const partsLimit = `up to ${format(maxParts)} ${maxParts === 1 ? 'part' : 'parts'}`
  const timeCap = descriptor.budget.ms != null ? `, ${format(descriptor.budget.ms / 1000)} s limit` : ''
  const candCap = descriptor.budget.candidates != null ? `, ${format(descriptor.budget.candidates)} candidate limit` : ''
  const triedOf = counts.total != null ? `${format(counts.evaluated)} of ${format(counts.total)} tried` : `${format(counts.evaluated)} evaluated`

  if (incomplete) {
    const why = termination === TERMINATION.TIME_BUDGET ? `${format(descriptor.budget.ms / 1000)} s time limit` : termination === TERMINATION.CANDIDATE_BUDGET ? `${format(descriptor.budget.candidates)} candidate limit` : 'stopped'

    return `Incomplete (${why}): ${partsLimit}, ${triedOf}`
  }
  if (result?.proved) return `Exhaustive: ${partsLimit}, ${triedOf}`
  if (result?.exhaustive) return `Not proved (${format(result.unknown.count)} unknown): ${partsLimit}, ${triedOf}`
  return `Bounded search (not proved optimal): ${partsLimit}, ${triedOf}${timeCap}${candCap}`
}

// What a finished or stopped run tried, in words, with explicit search limits and next steps. An incomplete or unproved run never claims a global optimum or proved infeasibility.
export const packagesLine = (outcome, format = String) => {
  const { incomplete, termination, descriptor, result, counts } = outcome
  const { maxParts } = descriptor.input
  const goal = goalOf(descriptor.input, format)
  const some = Boolean(result) && result.packages.length > 0

  if (incomplete) {
    const why = termination === TERMINATION.TIME_BUDGET ? `the limit of ${format(descriptor.budget.ms / 1000)} seconds` : termination === TERMINATION.CANDIDATE_BUDGET ? `the limit of ${format(descriptor.budget.candidates)} candidates` : 'the search was stopped'
    const hint = termination === TERMINATION.TIME_BUDGET ? 'Lower the most parts to finish within the limit.' : termination === TERMINATION.CANDIDATE_BUDGET ? 'Lower the most parts or raise the candidate limit to explore further.' : 'Compare packages again and let the search run to its end to finish it.'

    return `Incomplete: ${counted(counts.evaluated, format)} tried (up to ${partsOf(maxParts, format)}) before ${why}. ${some ? 'Better ones may exist.' : 'None found so far.'} ${hint}`
  }
  if (result.unresolved) return `The hull cannot be worked out. Missing: ${result.unknown.missing.join('; ')}.`

  const every = result.exhaustive
  const sentences = []

  if (!some) {
    if (every && !result.unknown.count) sentences.push(`No package of up to ${partsOf(maxParts, format)} reaches ${goal}. All ${format(counts.evaluated)} were tried.`)
    else if (every) sentences.push(`No package of up to ${partsOf(maxParts, format)} was found that reaches ${goal}. All ${format(counts.evaluated)} were tried, but ${counted(result.unknown.count, format)} could not be checked, so infeasibility is not proved.`)
    else sentences.push(`No package of up to ${partsOf(maxParts, format)} was found that reaches ${goal}. ${limitsSummary(outcome, format)}. Not every mix was tried, so a valid fit may exist.`)
  } else if (every && !result.unknown.count) sentences.push(`Complete: all ${counted(counts.evaluated, format)} of up to ${partsOf(maxParts, format)} were tried.`)
  else if (every) sentences.push(`All ${counted(counts.evaluated, format)} of up to ${partsOf(maxParts, format)} were tried, though ${counted(result.unknown.count, format)} could not be checked, so a global optimum is not proved.`)
  else {
    sentences.push(`${limitsSummary(outcome, format)}.`)
    if (result.packages.some((item) => !isCommercial(item)) && result.packages.some(isCommercial)) sentences.push('Both military and commercial packages were searched at actual BP cost.')
    else if (result.packages.some((item) => !isCommercial(item))) sentences.push('Engineering and storage designs were priced at actual BP cost on the settled hull.')
    else sentences.push('Commercial engineering and storage options were searched at actual BP cost.')
    sentences.push('Not every mix was tried, so a cheaper or lighter valid fit may exist.')
  }
  if (result.unknown.count) sentences.push(`${counted(result.unknown.count, format)} left out for want of a figure: ${result.unknown.missing.join('; ')}.`)
  if (!some) sentences.push(`${maxParts < MOST_PARTS ? 'Raise the most parts or lower the target life' : 'Lower the target life'}, then compare again.`)

  return sentences.join(' ')
}

// ---- What to look at first -------------------------------------------------------------------------------------------------

// The verdict of a mission brief on every package, in their order, as { verdict, text, unknown } with each shortfall as an amount and `unknown` the requirements that cannot be judged. Null when the brief requires nothing. `format(value, digits)` writes a figure.
export const judgePackages = (brief, packages, format) => {
  const { required, alternatives } = evaluateBrief(brief, packages.map(({ key, evaluation }, index) => briefAlternative(index, key, evaluation)))

  if (!required.length) return null
  const judged = []
  const shortfall = ({ key, label, comparison, actual, required: wanted }) => (comparison === 'is' ? `${label} is ${actual}` : `${label} ${describeAmount(requirementOf(key), Math.abs(actual - wanted), format)} ${comparison === 'atLeast' ? 'short' : 'over'}`)

  for (const { id, verdict, violated, unknown } of alternatives) judged[id] = { verdict, unknown, text: [...violated.map(shortfall), ...unknown.map(({ label }) => `${label} unknown`)].join(', ') }

  return judged
}

// What keeps a package from being recommended, by name. `open` is a brief that no package breaks as far as known, with a requirement that cannot be judged.
const CONDITIONS = Object.freeze(['brief', 'open', 'type', 'warnings'])

// What would change when every package fails for the same reason, as { key, kind }: a cruise power for the brief, a new drive or cloak that is resized with the hull, or a brief that asks for less.
const stepsOf = ({ always, found, brief, unjudged, added }) => {
  const [{ plan, evaluation }] = found
  const warned = (key) => found.every((item) => added.get(item.key).some((warning) => warning.key === key))
  const steps = []

  if (always.includes('open') && brief.cruiseShare === null && unjudged.some(({ key }) => requirementOf(key).needs === 'cruiseShare')) steps.push({ key: 'cruise' })
  if (plan.jump.mode !== 'sized' && warned('jumpCapacity')) steps.push({ key: 'jump', kind: evaluation.jump.accepts.value === false ? 'military' : evaluation.jump.kind })
  if (plan.cloak.mode !== 'sized' && warned('cloakCapacity')) steps.push({ key: 'cloak' })
  if (always.includes('brief')) steps.push({ key: 'brief' })

  return steps
}

// Requirements by label, each once.
const once = (requirements) => [...new Map(requirements.map((item) => [item.label, item])).values()]

// The packages of a result as the page shows them for a fit (its `evaluation`) and a mission brief: { recommended, failing, unjudged, warnings, steps, groups, verdicts }.
export const arrangePackages = ({ found, packages }, { evaluation, brief, format }) => {
  const judged = judgePackages(brief, found, format)
  const verdicts = judged && new Map(found.map(({ key }, index) => [key, judged[index]]))
  const added = new Map(found.map((item) => [item.key, addedWarnings(item.evaluation, evaluation)]))
  const isJudged = (verdict) => ({ key }) => verdicts !== null && verdicts.get(key).verdict === verdict
  const misses = {
    brief: isJudged('fails'),
    open: isJudged('open'),
    type: (item) => item.evaluation.classification.status !== evaluation.classification.status,
    warnings: ({ key }) => added.get(key).length > 0,
  }
  const unjudgedOf = (items) => once(items.filter(misses.open).flatMap(({ key }) => verdicts.get(key).unknown))
  const cheapest = found.filter((item) => !CONDITIONS.some((name) => misses[name](item))).sort(byCost)[0] || null
  const recommended = (cheapest && packages.find(({ key }) => key === cheapest.key)) || cheapest
  const failing = Object.fromEntries(CONDITIONS.map((name) => [name, found.filter(misses[name]).length]))
  const always = CONDITIONS.filter((name) => failing[name] === found.length)
  const unjudged = unjudgedOf(found)
  const tierOf = (item) => ['type', 'brief', 'open'].find((name) => misses[name](item)) || 'fits'
  const rest = packages.filter(({ key }) => key !== recommended?.key)
  const groups = ['fits', 'open', 'brief', 'type'].flatMap((tier) => [true, false].map((efficient) => {
    const rows = rest.filter((item) => item.efficient === efficient && tierOf(item) === tier)

    return { key: `${tier}-${efficient ? 'efficient' : 'lighter'}`, tier, efficient, rows, unjudged: tier === 'open' ? unjudgedOf(rows) : [] }
  })).filter(({ rows }) => rows.length)

  return { recommended, failing, unjudged, warnings: [...new Set([...added.values()].flat().map(({ text }) => text))], steps: recommended ? [] : stepsOf({ always, found, brief, unjudged, added }), groups, verdicts }
}

const STEP_WORDS = Object.freeze({
  cruise: () => 'Set the cruise power of the mission brief.',
  jump: ({ kind }) => `Use the new ${kind} drive in Jump drives, which is resized with the hull, and compare again.`,
  cloak: () => 'Use the new cloak in Signatures, which is resized with the hull, and compare again.',
  brief: () => 'Ask for less in the mission brief, or change other parts of the fit.',
})

// Why the recommended package is that, or which conditions keep every package from being it and what to do about it, alongside the search limits.
export const recommendationLine = ({ recommended, failing, unjudged, warnings, steps, verdicts }, outcome, evaluation, format = String) => {
  const { incomplete, descriptor, result } = outcome
  const total = result.found.length
  const so = incomplete ? ' so far' : ''
  const scope = limitsSummary(outcome, format)

  if (recommended) {
    const { status } = evaluation.classification

    return `Recommended${so}: the cheapest package found${so} that ${joined([status === 'commercial' ? 'has no failures' : `reaches ${goalOf(descriptor.input, format)}`, ...(verdicts ? ['meets the mission brief'] : []), `keeps the class ${status}`, 'adds no warning'])}. ${scope}.`
  }

  const labels = joined(unjudged.map(({ label }) => label))
  const said = {
    brief: 'none meets the mission brief',
    open: `the mission brief cannot be judged (${unjudged.map(({ reason }) => reason).join('; ')})`,
    type: 'each one changes the class type',
    warnings: `each one adds a warning (${warnings.map((text) => text.replace(/\.$/, '')).join('; ')})`,
  }
  const partly = { brief: 'miss the mission brief', open: `cannot be judged on ${labels}`, type: 'change the class type', warnings: 'add a warning' }
  const always = CONDITIONS.filter((name) => failing[name] === total)
  const why = always.length ? joined(always.map((name) => said[name])) : `of all ${counted(total, format)} found${so}, ${joined(CONDITIONS.filter((name) => failing[name]).map((name) => `${format(failing[name])} ${partly[name]}`))}`

  return [`No package is recommended${so}: ${why}. ${scope}.`, ...steps.map((step) => STEP_WORDS[step.key](step))].join(' ')
}

const TIER_WORDS = Object.freeze({
  fits: () => '',
  open: (labels) => `, but the mission brief cannot be judged on ${labels}`,
  brief: () => ', but not within the mission brief',
  type: () => ', but the class changes type',
})

// The title of a group of `arrangePackages`. Efficiency on life is claimed only where every package of the part limit was tried and none of the group is commercial.
export const groupTitle = ({ tier, efficient, rows, unjudged }, { incomplete, result }) => {
  const life = result.method === PACKAGE_METHOD.EVERY && !rows.some(isCommercial)
  const text = efficient ? `Efficient on ${life ? 'cost, supplies and life' : 'cost and supplies'}` : `Lighter, for more BP${life ? ', fewer supplies or a shorter life' : ' or fewer supplies'}`
  const caveat = incomplete ? ' (only of the packages tried so far)' : !result.proved ? ' (only of the mixes tried)' : ''

  return `${text}${TIER_WORDS[tier](joined(unjudged.map(({ label }) => label)))}${caveat}`
}
