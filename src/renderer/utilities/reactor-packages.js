import { classPower } from './class-power'
import { ZERO, add, ceilRatio, compare, fromDouble, fromString, multiply, subtract, toNumber } from './decimal'
import { compareSources, componentTotals } from './design-data'
import { combine, ofRule, registerRule, unavailable } from './provenance'
import { isPlannedReactor, reactorLevels } from './reactor-design'
import { TERMINATION, createRun, packageCount } from './search-run'

const TARGET = 'design.reactorTarget'
const DEFAULT_BUDGET = { candidates: 100000, ms: 5000 }

registerRule({
  id: TARGET,
  versions: ['x'],
  units: 'power per 5 s',
  verification: 'assumed',
  note: 'The reserve is a planning choice. It increases the required output by a share of peak demand. Surplus power is not stored.',
})

const nonNegative = (value) => Number.isFinite(value) && value >= 0
const copies = (count, value) => multiply({ m: BigInt(count), s: 0 }, value)

// A manual target does not resolve an unknown weapon load. Keep the actual class reading alongside the request even when overridden.
const requestOf = ({ shipClass, entries, manualDemand = null, reserve = 0 }) => {
  const power = shipClass ? classPower(shipClass, entries) : null
  const manual = manualDemand !== null
  const demand = manual ? (nonNegative(manualDemand) ? ofRule({ rule: TARGET, value: manualDemand, inputs: { present: ['manual power demand'] }, assumptions: ['The target uses a manually specified load.'] }) : null) : power?.demand
  const assumptions = [`The reserve is ${reserve} times the selected demand.`]
  const missing = []

  if (manual && !demand) missing.push('non-negative manual demand')
  if (!manual && !power) missing.push('a class or manual demand')
  if (!nonNegative(reserve)) missing.push('non-negative reserve fraction')

  let target
  let required = null

  if (!missing.length) {
    try {
      target = combine({
        rule: TARGET,
        parts: { demand },
        inputs: { present: ['reserve fraction'] },
        assumptions,
        compute: ({ demand }) => {
          const peak = fromString(demand)

          required = add(peak, multiply(peak, fromString(reserve)))
          if ((demand > 0 && !peak.m) || (demand > 0 && reserve > 0 && compare(required, peak) === 0)) throw new RangeError('Power target outside decimal precision')
          return toNumber(required)
        },
      })
    } catch (error) {
      if (!(error instanceof RangeError)) throw error
      missing.push('power target within decimal range')
    }
  }

  return { request: { power, manual, reserve, demand, target: target || unavailable({ rule: TARGET, missing }) }, required }
}

const catalogueOf = ({ catalogue, proposals = [], shipClass }) => {
  const rows = []
  const excluded = []
  const ids = new Set()
  const include = (component, admitted) => {
    const { id, cost, size, quantities } = component
    const output = quantities.powerOutput

    if (!admitted || component.type.id !== 18 || compareSources(catalogue.source, component.source) !== 'same') {
      excluded.push({ id, reason: 'unverified-design' })
    } else if (size.family !== 'hs' || !nonNegative(size.value) || !size.value || !nonNegative(cost) || !nonNegative(output) || !output) {
      excluded.push({ id, reason: 'missing-size-cost-or-output' })
    } else if (!ids.has(id)) {
      ids.add(id)
      rows.push({ component, size: fromDouble(size.value), bp: fromDouble(cost), output: fromDouble(output) })
    }
  }

  if (shipClass?.source && compareSources(shipClass.source, catalogue.source) !== 'same') return { rows, excluded: [{ reason: 'different-class-source' }] }
  for (const component of catalogue.reactors) include(component, component.source.origin === 'imported')
  for (const component of proposals) include(component, isPlannedReactor(component))
  rows.sort((a, b) => compare(b.output, a.output) || compare(a.size, b.size) || compare(a.bp, b.bp))
  return { rows, excluded }
}

const ahead = (a, b, first, second) => !b || (compare(a[first], b[first]) || compare(a[second], b[second]) || a.count - b.count || compare(a.output, b.output)) < 0

const packageOf = (candidate, picks, request, required) => {
  const entries = picks.map(({ component, count }) => ({ component, count, levels: reactorLevels(component), explosionChance: component.quantities.explosionChance, maxExplosionSize: component.quantities.maxExplosionSize }))
  const { crew, minerals } = componentTotals(entries).results

  return {
    count: candidate.count,
    output: toNumber(candidate.output),
    spare: toNumber(subtract(candidate.output, fromString(request.demand.value))),
    aboveTarget: toNumber(subtract(candidate.output, required)),
    sizeHS: toNumber(candidate.size),
    cost: toNumber(candidate.bp),
    crew: crew.value,
    minerals: minerals.value,
    entries,
    coversPeak: request.manual ? null : true,
  }
}

// Visit a multiset once, in descending output order. Even filling every remaining slot with the strongest remaining design must reach the target. Once covered, adding another reactor cannot improve either objective.
function* combinations(rows, picks, required, minCount, maxCount, prior, from = 0) {
  const slots = maxCount - prior.count
  const need = subtract(required, prior.output)

  for (let i = from; i < rows.length; i++) {
    const { component, size, bp, output } = rows[i]

    if (compare(copies(slots, output), need) < 0) break
    const next = rows[i + 1]?.output || ZERO
    const deficit = subtract(need, copies(slots, next))
    const least = deficit.m > 0n ? ceilRatio(deficit, subtract(output, next)) : 1
    const most = Math.min(slots, Math.max(minCount - prior.count, need.m > 0n ? ceilRatio(need, output) : 0))
    const pick = { component, count: 0 }

    picks.push(pick)
    for (let n = least; n <= most; n++) {
      pick.count = n
      const candidate = { count: prior.count + n, output: add(prior.output, copies(n, output)), size: add(prior.size, copies(n, size)), bp: add(prior.bp, copies(n, bp)) }
      const covered = candidate.count >= minCount && compare(candidate.output, required) >= 0

      yield { candidate, covered }
      if (!covered && candidate.count < maxCount) yield * combinations(rows, picks, required, minCount, maxCount, candidate, i + 1)
    }
    picks.pop()
  }
}

const EMPTY = { count: 0, output: ZERO, size: ZERO, bp: ZERO }

function* search({ request, required, rows, excluded, minCount, maxCount, total }, limit, pace) {
  const picks = []
  let evaluated = 0
  let feasible = 0
  let lightest = null
  let cheapest = null
  let spaceBest = null
  let costBest = null
  const snapshot = (termination = null) => {
    const done = termination === TERMINATION.EXHAUSTED
    const pruned = total === null ? null : done ? total - evaluated : 0
    const counts = { total, evaluated, pruned, unexplored: total === null ? null : total - evaluated - pruned, feasible, retained: lightest ? (lightest === cheapest ? 1 : 2) : 0, prunedBy: pruned === null ? null : { coverage: pruned } }
    const incomplete = !done || excluded.length > 0
    const status = !required ? 'unavailable' : incomplete ? 'incomplete' : lightest ? 'optimal' : 'infeasible'

    return { status, request, excluded, lightest, cheapest, counts, termination }
  }

  if (!required) return snapshot(TERMINATION.EXHAUSTED)
  if (!required.m) {
    evaluated = feasible = 1
    lightest = cheapest = packageOf(EMPTY, picks, request, required)
    return snapshot(TERMINATION.EXHAUSTED)
  }

  for (const { candidate, covered } of combinations(rows, picks, required, minCount, maxCount, EMPTY)) {
    if (limit != null && evaluated >= limit) return snapshot(TERMINATION.CANDIDATE_BUDGET)
    evaluated++
    if (covered) {
      feasible++
      const space = ahead(candidate, spaceBest, 'size', 'bp')
      const cost = ahead(candidate, costBest, 'bp', 'size')

      if (space || cost) {
        const fit = packageOf(candidate, picks, request, required)

        if (space) {
          spaceBest = candidate
          lightest = fit
        }
        if (cost) {
          costBest = candidate
          cheapest = fit
        }
      }
    }
    if (pace.expired()) yield { counts: snapshot().counts, progress: total ? evaluated / total : 0, snapshot }
  }

  return snapshot(TERMINATION.EXHAUSTED)
}

// Apply the package to the same list that supplied its demand. A manual target may cover less than the actual load, so recheck the complete fit.
export const fitReactors = (shipClass, chosen, entries) => {
  // Missing saved fittings are not a blank hull. Only an explicit empty proposal establishes that there are no weapons.
  const base = entries === undefined ? shipClass.entries : entries

  if (!base || (entries === undefined && !base.length)) return { entries: null, power: classPower(shipClass, entries) }

  const fitted = base.filter(({ component }) => component?.type.id !== 18).concat(chosen.entries)

  return { entries: fitted, power: classPower(shipClass, fitted) }
}

// The count domain includes the smaller prefixes examined to reach minCount. A zero load always takes the empty package, regardless of the limits for powered designs.
export const reactorRun = (input, { budget = DEFAULT_BUDGET, now } = {}) => {
  const { minCount = 1, maxCount } = input

  if (!Number.isSafeInteger(maxCount) || maxCount < 0 || !Number.isSafeInteger(minCount) || minCount < 1 || minCount > Math.max(1, maxCount)) throw new RangeError('Choose whole reactor count limits in ascending order.')
  const { request, required } = requestOf(input)
  const { rows, excluded } = required?.m ? catalogueOf(input) : { rows: [], excluded: [] }
  const size = packageCount(maxCount, rows.length)
  const total = !required ? 0 : !required.m ? 1 : size === null ? null : size - 1
  const domain = { signature: `reactors:${rows.length}:${minCount}:${maxCount}`, total, minCount, maxCount }

  return createRun({ kind: 'reactors', input, domain, budget, now, search: (pace) => search({ request, required, rows, excluded, minCount, maxCount, total }, budget.candidates, pace) })
}
