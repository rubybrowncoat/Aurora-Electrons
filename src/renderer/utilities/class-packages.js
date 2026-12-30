// Engineering spaces and maintenance storage compared on a planned class (utilities/class-plan.js). The core, every other part of the plan, stays as it is. Each package replaces the engineering and storage of the plan and is evaluated as a whole class, so armour, quarters, cost and class type follow it.

import { ladderOf, leastStorage, outlastsSeries } from './class-maintenance'
import { SERVICE_TYPES, briefAlternative, drive, evaluatePlan, fittedPackage, partsWith, planEngineering, serviceDesigns } from './class-plan'
import { addedWarnings } from './class-sweeps'
import { ENGINEERING_COMPONENT_TYPE, MAINTENANCE_LIFE_YEARS, MAINTENANCE_STORAGE_COMPONENT_TYPE } from './design-rules'
import { describeAmount, evaluateBrief, requirementOf } from './mission-briefs'
import { createFront } from './pareto'
import { TERMINATION, createRun, packageCount } from './search-run'

// How the packages were chosen: every one the part limit allows, or for each amount of engineering the least storage that reaches the target.
export const PACKAGE_METHOD = Object.freeze({ EVERY: 'every', LEAST_STORAGE: 'leastStorage' })

const BUDGET = Object.freeze({ candidates: null, ms: 20000 })
const NARROW_BUDGET = Object.freeze({ candidates: 50000, ms: null })
// The most parts a search takes.
export const MOST_PARTS = 200
const EVERY_PACKAGE = 1000
const MOST_AMOUNTS = 60
const SUPPLY_STEPS = 12
// Storage designs smaller than this share of the hull are left out of LEAST_STORAGE. Their supplies are too few to matter and they use up the part limit.
const SMALLEST_SHARE = 1 / 3000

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
const isCommercial = ({ evaluation }) => evaluation.classification.commercial
const byCost = (a, b) => costOf(a) - costOf(b) || sizeOf(a) - sizeOf(b) || partsIn(a.picks) - partsIn(b.picks)
const bySize = (a, b) => sizeOf(a) - sizeOf(b) || byCost(a, b)

// The packages of a list that no other one beats on some axes. Of packages alike on every axis the front keeps the first.
const unbeaten = (list, keys) => {
  const front = createFront(keys.map((key) => ({ key, goal: AXES[key].goal })), { name: ({ key }) => key, catalogue: AXES })

  list.forEach((item) => front.offer(item))

  return front.result({ explored: true, feasible: list.length }).members.map(({ set }) => set)
}

// The packages to show: the efficient ones, which no other found package beats on cost, supplies and life, and then those that are only worth their cost for being lighter, each group from the cheapest up. A military class and a commercial one are never compared with each other. Life is no axis for a commercial class, which has no failures, nor under LEAST_STORAGE, where every package has just enough for the target.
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

// The amounts of engineering up to the first that needs no storage, in the finest steps that keep them to MOST_AMOUNTS.
function* amountsOf(catalogue, maxParts, enough, step) {
  const designs = (least) => ladderOf(catalogue, ENGINEERING_COMPONENT_TYPE, 'engineeringHS', least)
  const whole = designs(Infinity)

  if (!whole) return [{ size: 0, parts: 0, picks: [] }]
  let low = 0
  let high = maxParts

  while (low < high) {
    const middle = Math.floor((low + high) / 2)

    if (enough(whole.at(middle).picks)) high = middle
    else low = middle + 1
    yield step()
  }

  const sizes = [...new Set(catalogue.filter(({ type }) => type.id === ENGINEERING_COMPONENT_TYPE).map(({ size }) => size.value))].sort((a, b) => a - b)
  const ladder = sizes.map(designs).find(({ rungs }) => rungs * high <= MOST_AMOUNTS) || whole
  const last = ladder.rungs * high
  const stride = Math.ceil(last / MOST_AMOUNTS) || 1

  return [...Array.from({ length: Math.ceil(last / stride) }, (_item, index) => index * stride), last].map(ladder.at).filter(({ parts }) => parts <= maxParts)
}

// More storage on one amount of engineering can beat the least storage on another. Each package is compared with the one that has the most supplies for its cost, given storage up to the same supplies, and that one is kept too when it is no dearer.
function* topUp(kept, storage, { maxParts, judge, keep, step }) {
  const [{ component }] = storage.at(storage.rungs).picks
  const rate = component.cost / component.quantities.maintenanceMSP
  const net = ({ item }) => costOf(item) - suppliesOf(item) * rate
  let best = null

  for (const row of [...kept].sort((a, b) => byCost(a.item, b.item))) {
    const wanted = suppliesOf(row.item)

    if (best && wanted > suppliesOf(best.item)) {
      const enough = (picks) => {
        const item = judge(picks)

        return item !== null && suppliesOf(item) >= wanted
      }
      const raised = yield * leastStorage(best.part, storage, (maxParts - best.part.parts + 1) * storage.rungs - 1, ({ parts }) => parts <= maxParts, enough, step)

      if (raised && costOf(judge(raised.picks)) <= costOf(row.item)) keep(raised.picks)
    }
    if (!best || net(row) < net(best)) best = row
  }
}

function* searchPackages(plan, context, { targetYears, maxParts }) {
  const catalogue = serviceDesigns(context)
  const start = evaluatePlan(plan, context)
  const total = packageCount(maxParts, catalogue.length)
  const every = total !== null && total <= EVERY_PACKAGE
  const method = every ? PACKAGE_METHOD.EVERY : PACKAGE_METHOD.LEAST_STORAGE
  const judged = new Map()
  const found = new Map()
  const missing = new Set()
  let unknown = 0
  let narrowed = 0
  let progress = 0

  const counts = () => ({ total: every ? total : null, evaluated: judged.size + narrowed, pruned: every ? 0 : null, unexplored: every ? total - judged.size : null, feasible: found.size, retained: found.size, prunedBy: null })
  const answer = (termination) => ({ found: Object.freeze([...found.values()]), packages: rankPackages([...found.values()], method), method, unresolved: false, unknown: { count: unknown, missing: Object.freeze([...missing]) }, counts: counts(), termination })
  const step = () => ({ progress, counts: counts(), snapshot: () => answer(null) })

  // Judges a package once, as the item to list, or null when it is not enough. It is enough when the class lives as long as wanted, outlasts the life rule, or is commercial and has no failures.
  const judge = (picks) => {
    const key = keyOf(picks)

    if (judged.has(key)) return judged.get(key)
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

    return item
  }
  const enough = (picks) => judge(picks) !== null
  const keep = (picks) => {
    const item = judge(picks)

    if (item) found.set(item.key, item)

    return item
  }
  const isFree = (item) => item !== null && isCommercial(item)

  if (start.status !== 'resolved') return { ...answer(TERMINATION.EXHAUSTED), unresolved: true, unknown: { count: 0, missing: start.missing } }

  if (every) {
    for (const picks of everyPackage(catalogue, maxParts)) {
      keep(picks)
      progress = judged.size / total
      yield step()
    }

    return answer(TERMINATION.EXHAUSTED)
  }

  const lightest = yield * drive(planEngineering(plan, context, { targetYears, maxParts, budget: NARROW_BUDGET }), (outcome) => {
    narrowed = outcome.counts.evaluated

    return step()
  })

  narrowed = lightest.counts.evaluated
  if (lightest.result.package) keep(lightest.result.package.picks)
  yield step()

  // The package in the fit counts too when it is one the search could offer.
  const fitted = fittedPackage(plan, context)

  if (partsIn(fitted) <= maxParts && fitted.every(({ component }) => catalogue.some(({ id }) => id === component.id))) keep(fitted)

  const least = sizeOf({ evaluation: start }) * SMALLEST_SHARE
  // A part flagged military makes any class military, so the packages without such parts are also tried on their own.
  const plain = catalogue.filter(({ flags }) => flags.military !== true)

  for (const designs of plain.length < catalogue.length ? [plain, catalogue] : [catalogue]) {
    const storage = ladderOf(designs, MAINTENANCE_STORAGE_COMPONENT_TYPE, 'maintenanceMSP', least)
    const steps = yield * amountsOf(designs, maxParts, enough, step)
    // With enough engineering for a commercial class, less of it would only make the class military and give it failures.
    let free = -1

    for (let index = 0; index < steps.length && free === -1; index++) {
      if (isFree(judge(steps[index].picks))) free = index
      yield step()
    }
    const amounts = free === -1 ? steps : steps.slice(free)

    const kept = []

    for (const [index, part] of amounts.entries()) {
      progress = index / amounts.length
      yield step()
      if (enough(part.picks)) {
        const item = keep(part.picks)

        if (!isFree(item)) kept.push({ part, item })
        // More supplies are all that is left to choose once the class has no failures.
        if (storage && isFree(item)) {
          const most = maxParts - part.parts
          const stride = Math.max(1, Math.ceil(most / SUPPLY_STEPS))

          for (let count = stride; count <= most; count += stride) {
            keep([...part.picks, ...storage.at(count * storage.rungs).picks])
            yield step()
          }
        }
        break
      }
      if (!storage) continue
      const allowed = ({ parts }) => parts <= maxParts
      const most = (maxParts - part.parts + 1) * storage.rungs - 1

      for (let high = Math.ceil(storage.rungs / 8); ; high *= 2) {
        const end = Math.min(high, most)
        const reached = end > 0 && (yield * leastStorage(part, storage, end, allowed, enough, step))

        if (reached) kept.push({ part, item: keep(reached.picks) })
        if (reached || end >= most) break
      }
    }
    if (storage) yield * topUp(kept, storage, { maxParts, judge, keep, step })
  }

  return answer(TERMINATION.EXHAUSTED)
}

// A run (utilities/search-run.js) whose result is { found, packages, method, unresolved, unknown, counts, termination }. `found` has every package that reaches the target or makes the class commercial, as { key, picks, plan, evaluation }, and `packages` those worth listing with { efficient, lightest }, as `rankPackages` orders them. `unknown` counts the packages without a life figure and names what is missing. With up to EVERY_PACKAGE packages in the part limit each one is tried. A larger domain gives the least storage for each amount of engineering, which proves nothing about the mixes it leaves out.
export const packagesRun = (plan, context, { targetYears, maxParts, budget = BUDGET, now }) => createRun({
  kind: 'classPackages',
  input: { plan, targetYears, maxParts, selection: context.selection, componentState: context.source.componentState },
  domain: { signature: `classPackages:${targetYears}:${maxParts}`, total: null },
  budget,
  now,
  search: () => searchPackages(plan, context, { targetYears, maxParts }),
})

const counted = (count, format) => `${format(count)} ${count === 1 ? 'package' : 'packages'}`
const joined = (words) => (words.length < 2 ? words.join('') : `${words.slice(0, -1).join(', ')} and ${words[words.length - 1]}`)
const goalOf = ({ targetYears }, format) => `${format(targetYears)} ${targetYears === 1 ? 'year' : 'years'}`

// What a finished or stopped run tried, in words, with a next step when it found nothing. An incomplete run says so first.
export const packagesLine = ({ incomplete, termination, descriptor, result, counts }, format = String) => {
  const { maxParts } = descriptor.input
  const goal = goalOf(descriptor.input, format)
  const some = Boolean(result) && result.packages.length > 0

  if (incomplete) {
    const late = termination === TERMINATION.TIME_BUDGET

    return `Incomplete: ${counted(counts.evaluated, format)} tried before ${late ? `the limit of ${format(descriptor.budget.ms / 1000)} seconds` : 'the search was stopped'}. ${some ? 'Better ones may exist.' : 'None found so far.'} ${late ? 'Lower the most parts to finish within the limit.' : 'Compare packages again and let the search run to its end to finish it.'}`
  }
  if (result.unresolved) return `The hull cannot be worked out. Missing: ${result.unknown.missing.join('; ')}.`

  const every = result.method === PACKAGE_METHOD.EVERY
  const sentences = []

  if (!some) sentences.push(every ? `No package of up to ${format(maxParts)} parts reaches ${goal}. All ${format(counts.evaluated)} were tried.` : `No package of up to ${format(maxParts)} parts was found that reaches ${goal}. Not every mix was tried.`)
  else if (every) sentences.push(`Complete: all ${counted(counts.evaluated, format)} of up to ${format(maxParts)} parts were tried.`)
  else {
    if (result.packages.some((item) => !isCommercial(item))) sentences.push(`Each amount of engineering was tried with the least storage that reaches ${goal}.`)
    if (result.packages.some(isCommercial)) sentences.push('The least engineering that makes the class commercial was tried with several amounts of storage. Packages with less engineering, which leave the class military, were not.')
    sentences.push('Not every mix was tried, so a slightly better one may exist.')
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
// - `recommended` is the cheapest package found that meets the brief, keeps the class type and adds no warning, or null. It is chosen from all found, since a brief can ask for more than the listed ones are compared on.
// - `failing` counts the packages found that miss each of CONDITIONS, `unjudged` has the requirements that leave a verdict open, `warnings` the new ones, and `steps` what to change when nothing is recommended (`stepsOf`).
// - `groups` holds the other listed packages as { key, tier, efficient, rows, unjudged }: `tier` 'fits' meets the brief and keeps the type, 'open' cannot be judged, 'brief' misses the brief, and 'type', always last, changes the type.
// - `verdicts` is a Map from the key of a package to its verdict, null without a requirement.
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

// Why the recommended package is that, or which conditions keep every package from being it and what to do about it. The counts are over all packages found.
export const recommendationLine = ({ recommended, failing, unjudged, warnings, steps, verdicts }, { incomplete, descriptor, result }, evaluation, format = String) => {
  const total = result.found.length
  const so = incomplete ? ' so far' : ''

  if (recommended) {
    const { status } = evaluation.classification

    return `Recommended${so}: the cheapest package found${so} that ${joined([status === 'commercial' ? 'has no failures' : `reaches ${goalOf(descriptor.input, format)}`, ...(verdicts ? ['meets the mission brief'] : []), `keeps the class ${status}`, 'adds no warning'])}`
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

  return [`No package is recommended${so}: ${why}.`, ...steps.map((step) => STEP_WORDS[step.key](step))].join(' ')
}

const TIER_WORDS = Object.freeze({
  fits: () => '',
  open: (labels) => `, but the mission brief cannot be judged on ${labels}`,
  brief: () => ', but not within the mission brief',
  type: () => ', but the class changes type',
})

// The title of a group of `arrangePackages`. Efficiency on life is claimed only where the lives were compared: every package of the part limit was tried and none of the group is commercial.
export const groupTitle = ({ tier, efficient, rows, unjudged }, { incomplete, result }) => {
  const life = result.method === PACKAGE_METHOD.EVERY && !rows.some(isCommercial)
  const text = efficient ? `Efficient on ${life ? 'cost, supplies and life' : 'cost and supplies'}` : `Lighter, for more BP${life ? ', fewer supplies or a shorter life' : ' or fewer supplies'}`

  return `${text}${TIER_WORDS[tier](joined(unjudged.map(({ label }) => label)))}${incomplete ? ' (only of the packages tried so far)' : ''}`
}
