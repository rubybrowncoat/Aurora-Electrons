/*
  Checks the comparison of engineering and storage packages (src/renderer/utilities/class-packages.js) on classes of the played save: the military Germany (76207), Gabon (76212) and Czech Republic (76214), and the commercial 40K Civ (76198).

  bun scripts/check-class-packages.js

  The oracle takes nothing from the module. The packages are every multiset of the designs SQL gives, and each class is worked out from the SQL rows of its components:
  - The parts outside the package, the package, and quarters of 50, 10, 5 and 2 t taken from the largest down for crew x months^(1/3) x efficiency. From 5 t of demand up the 2 t design is not used. A class has a crew of 1 or more.
  - Armour by bisection of S = bare + layers x surface(S) / 4 / rating, at the cost of its design for each HS.
  - Failure rate = S / 2 x S x 0.04 / engineering HS, or S x 10 without engineering. Supplies = cost / 2 x engineering / (S x 0.04) cut to a whole number, plus each row of storage cut to a whole number.
  - The average repair is the cost of the parts that can fail, each weighted by its HS rounded up. Year n takes n times the first year, until the supplies are spent.
  - A class is commercial with no military part, 3 months or more, no thermal, EM or active sensor above 1 HS and 1 HS of engineering or more.
  Worked out this way with its own package, each class gives the Size, Cost and MaintSupplies the save stores for it.
  A package is efficient when no other one that reaches the target in a class of the same type is as good on cost, supplies and life and better on one of them.

  Reads the save read-only. Prints `N of N class package checks passed`; exit code 1 when a check fails.
*/
import path from 'node:path'
import { Database } from 'bun:sqlite'
import { PACKAGE_METHOD, arrangePackages, judgePackages, packagesRun } from '../src/renderer/utilities/class-packages'
import { blankPlan, evaluatePlan, loadPlanContext, planOf } from '../src/renderer/utilities/class-plan'
import { emptyBrief, withField } from '../src/renderer/utilities/mission-briefs'
import assert from './lib/bounded-assert'
import { FIXTURE, PLAYED } from './lib/fixtures'

const MILITARY = 76207
const COMMERCIAL = 76198
// Its jump drive holds the class as saved, and none with a package for 4 years.
const SMALL_DRIVE = 76214
const NO_DRIVE = 76212
// Composite Armour, the best plate of the race.
const PLATE = 3138
const ENGINEERING = 31
const STORAGE = 47
const PACKAGE = [ENGINEERING, STORAGE]
const SENSORS = [8, 24, 41]
const FITTED = [2, 11]
const { EVERY, LEAST_STORAGE } = PACKAGE_METHOD

let checks = 0
let passed = 0
const check = async (name, test) => {
  checks++
  try {
    const started = performance.now()

    await test()
    passed++
    console.log(`PASS  ${name} (${Math.round(performance.now() - started)} ms)`)
  } catch (error) {
    console.error(`FAIL  ${name}: ${error.message}`)
    process.exitCode = 1
  }
}

const closeTo = (actual, expected, what, tolerance = 1e-9) => assert.ok(typeof actual === 'number' && Math.abs(actual - expected) <= tolerance * Math.max(1, Math.abs(expected)), `${what}: ${actual} != ${expected}`)

const saved = new Database(path.resolve(import.meta.dir, '..', PLAYED.file), { readonly: true })
const database = { query: async (sql, { replacements = {} } = {}) => [saved.query(sql).all(Object.fromEntries(Object.entries(replacements).map(([name, value]) => [`:${name}`, value])))] }
const context = await loadPlanContext(database, { GameID: PLAYED.gameId, RaceID: PLAYED.raceId })
const planFor = (id) => planOf(context.classById.get(id))

// ---- The oracle ----

const services = saved.query('select c.* from FCT_ShipDesignComponents c inner join FCT_RaceTech t on t.TechID = c.SDComponentID where t.RaceID = ? and t.GameID = ? and t.Obsolete = 0 and c.ComponentTypeID in (31, 47) order by c.SDComponentID').all(PLAYED.raceId, PLAYED.gameId)
const quarters = saved.query('select * from FCT_ShipDesignComponents where ComponentTypeID = 2 and GameID in (0, ?) order by ComponentValue desc').all(PLAYED.gameId)
const rowsOf = (id) => saved.query('select c.*, p.NumComponent from FCT_ClassComponent p inner join FCT_ShipDesignComponents c on c.SDComponentID = p.ComponentID where p.ClassID = ?').all(id)
const classOf = (id) => ({ ...saved.query('select * from FCT_ShipClass where ShipClassID = ?').get(id), rows: rowsOf(id) })
const sum = (rows, of) => rows.reduce((total, item) => total + of(item) * item.NumComponent, 0)
const cut = (value) => Math.floor(value + 1e-9)

const housing = (demand) => {
  const offered = demand < 5 ? quarters : quarters.filter(({ Cost }) => Cost >= 1)
  let left = demand

  return offered.map((design, index) => {
    const count = index === offered.length - 1 ? Math.ceil(left / design.ComponentValue) : Math.floor(left / design.ComponentValue)

    left -= count * design.ComponentValue

    return { ...design, NumComponent: count }
  }).filter(({ NumComponent }) => NumComponent)
}

const coreOf = ({ rows }) => rows.filter(({ ComponentTypeID }) => ![...FITTED, ...PACKAGE].includes(ComponentTypeID))

const classWith = (ship, swept) => {
  const fitted = [...coreOf(ship), ...swept]
  const plate = ship.rows.find(({ ComponentTypeID }) => ComponentTypeID === 11)
  const crew = Math.max(1, sum(fitted, ({ Crew }) => Crew))
  const all = [...fitted, ...housing(crew * ship.PlannedDeployment ** (1 / 3) * ship.CrewDesignEfficiency)]
  const bare = sum(all, ({ Size }) => Size)
  let low = bare
  let high = bare * 5

  for (let step = 0; step < 100; step++) {
    const middle = (low + high) / 2

    if (bare + ship.ArmourThickness * Math.PI * (middle * 0.75 / Math.PI) ** (2 / 3) / plate.ComponentValue > middle) low = middle
    else high = middle
  }

  const cost = sum(all, ({ Cost }) => Cost) + (low - bare) / plate.Size * plate.Cost
  const engineering = sum(swept.filter(({ ComponentTypeID }) => ComponentTypeID === ENGINEERING), ({ ComponentValue }) => ComponentValue)
  const failureRate = engineering ? low / 2 * low * 0.04 / engineering : low * 10
  const supplies = (engineering ? cut(cost / 2 * engineering / (low * 0.04)) : 0) + swept.filter(({ ComponentTypeID }) => ComponentTypeID === STORAGE).reduce((total, { ComponentValue, NumComponent }) => total + cut(ComponentValue * NumComponent), 0)
  const slices = all.filter(({ NoMaintFailure }) => !NoMaintFailure).map(({ Size, Cost, NumComponent }) => ({ Cost, width: Math.ceil(Size * NumComponent - 1e-9) }))
  const firstYear = slices.reduce((total, { Cost, width }) => total + Cost * width, 0) / slices.reduce((total, { width }) => total + width, 0) * failureRate / 100
  const commercial = ship.PlannedDeployment >= 3 && engineering >= 1 - 1e-9 && !all.some(({ MilitarySystem, ComponentTypeID, Size }) => MilitarySystem || (SENSORS.includes(ComponentTypeID) && Size > 1))
  let years = 0
  let spent = 0

  while (spent + firstYear * (years + 1) <= supplies && years < 200) spent += firstYear * ++years

  return { sizeHS: low, costBP: cost, crew, failureRate, msp: supplies, commercial, outlasts: !commercial && years >= 200, life: commercial || years >= 200 ? null : years + (supplies - spent) / (firstYear * (years + 1)) }
}

const every = (left, picks = [], from = 0) => [picks, ...services.slice(from).flatMap((design, index) => Array.from({ length: left }, (_item, less) => every(left - less - 1, [...picks, { ...design, NumComponent: less + 1 }], from + index + 1)).flat())]

const idsOf = (rows) => rows.map(({ SDComponentID, NumComponent }) => `${SDComponentID}x${NumComponent}`).sort().join()
const pickRows = ({ picks }) => picks.map(({ component, count }) => ({ ...services.find(({ SDComponentID }) => SDComponentID === component.id), NumComponent: count }))
// The life the game shows has two decimals.
const shown = (value) => (value === null ? null : Math.round(value * 100) / 100)
const grid = (value) => (value === null ? null : Number(value.toPrecision(9)))
const reaching = (fits, target) => fits.filter(({ commercial, outlasts, life }) => commercial || outlasts || (life !== null && shown(life) >= target))
// The unbeaten fits of a list, by plain comparison of every pair. `least` and `most` name the figures wanted low and high.
const unbeaten = (fits, least, most) => fits.filter((one) => !fits.some((other) => {
  if (other.commercial !== one.commercial) return false
  const ahead = [...least.map((key) => grid(one[key]) - grid(other[key])), ...most.map((key) => grid(shownFigure(other, key)) - grid(shownFigure(one, key)))]

  return ahead.every((gap) => gap >= 0) && ahead.some((gap) => gap > 0)
}))
const shownFigure = (fit, key) => (key === 'life' ? shown(fit.life) ?? (fit.commercial ? 0 : 200) : fit[key])
// Fits alike in all four figures are one entry, since a player gains nothing by their difference.
const figuresOf = (fits) => [...new Set(fits.map((fit) => JSON.stringify([fit.commercial, grid(fit.costBP), fit.msp, shown(fit.life)])))].sort()

const finish = (run) => {
  while (run.running) run.advance()

  return run.outcome()
}
const finished = new Map()
// A search without options gives the same result each time, so it is run once.
const search = (plan, targetYears, maxParts, options = null) => {
  if (options) return finish(packagesRun(plan, options.context || context, { targetYears, maxParts, ...options }))
  const key = JSON.stringify([plan, targetYears, maxParts])

  if (!finished.has(key)) finished.set(key, finish(packagesRun(plan, context, { targetYears, maxParts })))

  return finished.get(key)
}
const readOf = ({ evaluation: { figures, classification } }) => ({ sizeHS: figures.sizeHS.value, costBP: figures.costBP.value, crew: figures.crew.value, failureRate: figures.failureRate.value, msp: figures.msp.value, commercial: classification.commercial, life: figures.maintenanceLife.value })

const sameClass = (ship, item) => {
  const expected = classWith(ship, pickRows(item))
  const actual = readOf(item)

  for (const key of ['sizeHS', 'costBP', 'crew', 'failureRate']) closeTo(actual[key], expected[key], `${item.key} ${key}`)
  assert.strictEqual(actual.msp, expected.msp)
  assert.strictEqual(actual.commercial, expected.commercial)
  if (expected.life === null) assert.strictEqual(actual.life, null)
  else assert.ok(Math.abs(actual.life - expected.life) <= 0.00501, `${item.key} life: ${actual.life} != ${expected.life}`)
}

// ---- The module ----

const germany = classOf(MILITARY)
const civ = classOf(COMMERCIAL)
const SMALL = 3
const TARGET = 4
const multisets = every(SMALL)

const ownPackage = ({ rows }) => rows.filter(({ ComponentTypeID }) => PACKAGE.includes(ComponentTypeID))

await check('oracle: with its own package it gives the size, cost and supplies the save stores for each class', () => {
  for (const id of [MILITARY, COMMERCIAL, NO_DRIVE, SMALL_DRIVE]) {
    const ship = classOf(id)
    const { sizeHS, costBP, msp } = classWith(ship, ownPackage(ship))

    closeTo(sizeHS, ship.Size, `${id} size`, 1e-6)
    closeTo(costBP, ship.Cost, `${id} cost`, 1e-6)
    assert.strictEqual(msp, ship.MaintSupplies)
  }
})

await check('small domain: a military class gets exactly the efficient packages of an exhaustive calculation, with its figures', () => {
  const { status, result } = search(planFor(MILITARY), TARGET, SMALL)
  const fits = reaching(multisets.map((rows) => classWith(germany, rows)), TARGET)
  const efficient = result.packages.filter((item) => item.efficient)

  assert.deepStrictEqual([status, result.method, result.counts.evaluated, result.counts.total, result.counts.feasible], ['complete', EVERY, multisets.length, multisets.length, fits.length])
  assert.ok(efficient.length > 5 && fits.length > efficient.length, `${efficient.length} of ${fits.length}`)
  assert.deepStrictEqual(figuresOf(efficient.map(readOf)), figuresOf(unbeaten(fits, ['costBP'], ['msp', 'life'])))
  result.packages.forEach((item) => sameClass(germany, item))
  closeTo(readOf(result.packages.find(({ lightest }) => lightest)).sizeHS, Math.min(...fits.map(({ sizeHS }) => sizeHS)), 'lightest')
})

await check('small domain: the other packages listed are those that only their size makes worth it', () => {
  const { result } = search(planFor(MILITARY), TARGET, SMALL)
  const fits = reaching(multisets.map((rows) => classWith(germany, rows)), TARGET)
  const listed = result.packages.map(readOf)

  assert.deepStrictEqual(figuresOf(listed), figuresOf(unbeaten(fits, ['costBP', 'sizeHS'], ['msp', 'life'])))
})

await check('type: packages with less than 1 HS of engineering turn a commercial class military, and both types have their own efficient packages', () => {
  const { result } = search(planFor(COMMERCIAL), TARGET, SMALL)
  const fits = reaching(multisets.map((rows) => classWith(civ, rows)), TARGET)
  const efficient = result.packages.filter((item) => item.efficient)
  const types = new Set(efficient.map((item) => readOf(item).commercial))

  assert.strictEqual(context.classById.get(COMMERCIAL).commercial, true)
  assert.strictEqual(types.size, 2)
  assert.deepStrictEqual(figuresOf(efficient.map(readOf)), figuresOf(unbeaten(fits, ['costBP'], ['msp', 'life'])))
  result.packages.forEach((item) => sameClass(civ, item))
})

await check('type: a class that is military only for want of engineering turns commercial with 1 HS of it, in a large domain too', () => {
  const plan = planFor(COMMERCIAL)
  const bare = { ...plan, parts: plan.parts.filter(({ id }) => !services.some(({ SDComponentID }) => SDComponentID === id)) }

  assert.strictEqual(classWith(civ, []).commercial, false)
  for (const parts of [SMALL, 40]) {
    const commercial = search(bare, TARGET, parts).result.packages.filter((item) => readOf(item).commercial)

    assert.ok(commercial.length > 0)
    commercial.forEach((item) => sameClass(civ, item))
  }
})

await check('core: every package replaces the engineering and storage of the plan and keeps the other parts, the armour, the deployment and the drives', () => {
  for (const [id, parts] of [[MILITARY, SMALL], [MILITARY, 40], [COMMERCIAL, 40]]) {
    const own = planFor(id)
    const bay = services.find(({ ComponentTypeID }) => ComponentTypeID === STORAGE)
    const plan = { ...own, layers: 5, months: 14, parts: [...own.parts, { id: bay.SDComponentID, count: 7 }] }
    const { packages } = search(plan, TARGET, parts).result

    assert.ok(packages.length > 0)
    for (const item of packages) {
      const listed = new Map(item.plan.parts.map(({ id: part, count }) => [part, count]))

      assert.deepStrictEqual({ ...item.plan, parts: null }, { ...plan, parts: null })
      item.picks.forEach(({ component, count }) => {
        assert.strictEqual(listed.get(component.id), count)
        listed.delete(component.id)
      })
      assert.deepStrictEqual([...listed].sort(([a], [b]) => a - b), coreOf(classOf(id)).map(({ SDComponentID, NumComponent }) => [SDComponentID, NumComponent]).sort(([a], [b]) => a - b))
    }
  }
})

await check('designs: only researched designs that are not obsolete are fitted', () => {
  const owned = new Set(services.map(({ SDComponentID }) => SDComponentID))
  const used = (outcome) => new Set(outcome.result.packages.flatMap(({ picks }) => picks.map(({ component }) => component.id)))
  const all = [...used(search(planFor(MILITARY), TARGET, SMALL)), ...used(search(planFor(MILITARY), TARGET, 40))]
  const [dropped] = all
  const without = { ...context, fixed: context.fixed.map((component) => (component.id === dropped ? { ...component, tech: { ...component.tech, obsolete: true } } : component)) }

  assert.ok(all.every((id) => owned.has(id)))
  for (const parts of [SMALL, 40]) {
    const ids = used(search(planFor(MILITARY), TARGET, parts, { context: without }))

    assert.ok(ids.size > 0 && !ids.has(dropped))
  }
})

// The fewest parts for an amount in twentieths of a HS, from the largest design down.
const greedy = (type, twentieths) => {
  let left = twentieths

  return services.filter(({ ComponentTypeID, Size }) => ComponentTypeID === type && Number.isInteger(Number((Size * 20).toFixed(6)))).sort((a, b) => b.Size - a.Size).map((design) => {
    const size = Math.round(design.Size * 20)
    const count = Math.floor(left / size)

    left -= count * size

    return { ...design, NumComponent: count }
  }).filter(({ NumComponent }) => NumComponent)
}

const inHS = (rows, type) => sum(rows.filter(({ ComponentTypeID }) => ComponentTypeID === type), ({ Size }) => Size)

// Every mix of a grid of engineering and storage, in twentieths of a HS, that stays in the part limit.
const mixesOf = (ship, limit, storageSteps) => {
  const mixes = []

  for (let engineering = 0; engineering <= 160; engineering += 5) {
    for (const storage of storageSteps) {
      const rows = [...greedy(ENGINEERING, engineering), ...greedy(STORAGE, storage)]

      if (sum(rows, () => 1) <= limit) mixes.push({ rows, ...classWith(ship, rows) })
    }
  }

  return mixes
}
const steps = (to, by) => Array.from({ length: to / by + 1 }, (_item, index) => index * by)

await check('large domain: every package reaches the target within the part limit, no mix of a wide grid is lighter than all, and none beats a listed efficient one on cost and supplies', () => {
  const limit = 40

  for (const [id, storageSteps] of [[MILITARY, steps(600, 4)], [NO_DRIVE, steps(1000, 8)]]) {
    const ship = classOf(id)
    const { status, result } = search(planFor(id), TARGET, limit)
    const listed = result.packages.map(readOf)
    const efficient = result.packages.filter((item) => item.efficient)
    const mixes = mixesOf(ship, limit, storageSteps)
    const good = reaching(mixes, TARGET)

    assert.deepStrictEqual([status, result.method, result.counts.total], ['complete', LEAST_STORAGE, null])
    assert.ok(efficient.length > 4 && good.length > 200, `${efficient.length} packages, ${good.length} of ${mixes.length} mixes`)
    for (const item of result.packages) {
      sameClass(ship, item)
      assert.ok(readOf(item).life >= TARGET && sum(pickRows(item), () => 1) <= limit)
    }
    for (const fit of good) {
      assert.ok(fit.sizeHS >= Math.min(...listed.map(({ sizeHS }) => sizeHS)) - 1e-6, `${idsOf(fit.rows)} is lighter`)
      for (const item of efficient) {
        const { costBP, msp } = readOf(item)

        assert.ok(fit.costBP >= costBP - 1e-6 || fit.msp < msp, `${id}: ${idsOf(fit.rows)} (${fit.costBP} BP, ${fit.msp} MSP) beats ${item.key} (${costBP} BP, ${msp} MSP)`)
      }
    }
  }
})

await check('large domain: where the part limit binds, every mix within it is tried by the oracle and none beats a listed efficient package', () => {
  for (const [id, limit] of [[MILITARY, 6], [NO_DRIVE, 8], [MILITARY, 8]]) {
    const ship = classOf(id)
    const { result } = search(planFor(id), TARGET, limit)
    const efficient = result.packages.filter((item) => item.efficient)
    const good = reaching(every(limit).map((rows) => ({ rows, ...classWith(ship, rows) })), TARGET)

    assert.strictEqual(result.method, LEAST_STORAGE)
    assert.ok(efficient.length > 4 && good.length > 100, `${efficient.length} packages, ${good.length} mixes`)
    assert.ok(efficient.some((item) => sum(pickRows(item), () => 1) === limit), `${id}: no package uses all ${limit} parts`)
    for (const item of efficient) {
      const { costBP, msp } = readOf(item)
      const better = good.find((fit) => fit.costBP < costBP - 1e-6 && fit.msp >= msp)

      assert.ok(!better, better && `${id} with ${limit} parts: ${idsOf(better.rows)} (${better.costBP} BP, ${better.msp} MSP) beats ${item.key} (${costBP} BP, ${msp} MSP)`)
    }
  }
})

await check('large domain: the least storage on each amount of engineering has none to spare', () => {
  const { found } = search(planFor(MILITARY), TARGET, 40).result
  const least = new Map()

  found.map(pickRows).forEach((rows) => {
    const key = inHS(rows, ENGINEERING).toFixed(3)
    const storage = inHS(rows, STORAGE)

    if (!least.has(key) || storage < least.get(key).storage) least.set(key, { rows, storage })
  })
  assert.ok(least.size > 5)
  for (const { rows, storage } of least.values()) {
    const less = Math.floor(storage * 20 + 1e-6) - 1

    if (less >= 0) assert.ok(shown(classWith(germany, [...rows.filter(({ ComponentTypeID }) => ComponentTypeID === ENGINEERING), ...greedy(STORAGE, less)]).life) < TARGET, `${idsOf(rows)} has storage to spare`)
  }
})

await check('none: a target no package reaches gives an empty list, complete in a small domain and unproved in a large one', () => {
  for (const [parts, method] of [[SMALL, EVERY], [20, LEAST_STORAGE]]) {
    const { status, result } = search(planFor(MILITARY), 99, parts)

    assert.deepStrictEqual([status, result.method, result.packages.length, result.counts.feasible], ['complete', method, 0, 0])
  }
  assert.strictEqual(reaching(multisets.map((rows) => classWith(germany, rows)), 99).length, 0)
  const mixes = mixesOf(germany, 20, steps(2000, 20))

  assert.ok(mixes.length > 300, `${mixes.length} mixes`)
  assert.strictEqual(reaching(mixes, 99).length, 0)
})

await check('stop: a cancelled run and one out of time are incomplete and keep only packages that reach the target', () => {
  for (const parts of [SMALL, 40]) {
    // A clock that stands still ends each advance after one step.
    const start = () => packagesRun(planFor(MILITARY), context, { targetYears: TARGET, maxParts: parts, now: () => 0 })
    const whole = start()
    const stopped = start()
    let steps = 0
    let time = 0

    for (; whole.running; steps++) whole.advance(0)
    for (let step = 0; step < steps * 0.6; step++) stopped.advance(0)
    assert.ok(stopped.running)
    stopped.cancel()
    const late = search(planFor(MILITARY), TARGET, parts, { budget: { candidates: null, ms: steps * 0.6 }, now: () => ++time })

    for (const [outcome, status] of [[stopped.outcome(), 'cancelled'], [late, 'truncated']]) {
      assert.deepStrictEqual([outcome.status, outcome.incomplete, outcome.result.proved], [status, true, false])
      assert.ok(outcome.counts.evaluated > 0 && outcome.counts.evaluated < whole.outcome().counts.evaluated, `${outcome.counts.evaluated} of ${whole.outcome().counts.evaluated}`)
      outcome.result.packages.forEach((item) => assert.ok(shown(classWith(germany, pickRows(item)).life) >= TARGET))
    }
    assert.ok(stopped.outcome().result.packages.length > 0)
  }
})

await check('200 years: supplies that outlast the life rule reach any target, are listed without a figure, and only the hull without parts is unknown', () => {
  const plate = saved.query('select * from FCT_ShipDesignComponents where SDComponentID = ?').get(PLATE)
  const { CrewDesignEfficiency } = saved.query('select CrewDesignEfficiency from FCT_Race where RaceID = ?').get(PLAYED.raceId)
  const blank = { rows: [plate], ArmourThickness: 1, PlannedDeployment: 12, CrewDesignEfficiency }
  const fits = reaching(multisets.filter(({ length }) => length).map((rows) => ({ rows, ...classWith(blank, rows) })), TARGET)
  const lasting = fits.filter((fit) => fit.outlasts)
  const { result } = search(blankPlan(context), TARGET, SMALL)
  const listed = result.packages.filter((item) => !readOf(item).commercial && readOf(item).life === null)

  assert.deepStrictEqual([result.counts.feasible, result.unknown.count], [fits.length, 1])
  assert.ok(lasting.length > 0 && listed.length > 0, `${lasting.length} last, ${listed.length} listed`)
  assert.deepStrictEqual(figuresOf(result.packages.filter((item) => item.efficient).map(readOf)), figuresOf(unbeaten(fits, ['costBP'], ['msp', 'life'])))
  listed.forEach((item) => assert.ok(lasting.some(({ rows }) => idsOf(rows) === idsOf(pickRows(item))), `${item.key} does not outlast it`))
})

await check('unknown: a hull with a missing part gives no package and names it', () => {
  const plan = planFor(MILITARY)
  const open = search({ ...plan, parts: [...plan.parts, { id: 999999999, count: 1 }] }, TARGET, SMALL).result

  assert.deepStrictEqual([open.unresolved, open.packages.length, open.unknown.missing.length], [true, 0, 1])
})

const arranged = (plan, parts, brief) => {
  const { result } = search(plan, TARGET, parts)

  return { found: result.found, ...arrangePackages(result, { evaluation: evaluatePlan(plan, context), brief }) }
}

await check('recommended: the cheapest package of an exhaustive calculation that is within the size limit and keeps the type', () => {
  for (const [id, share] of [[MILITARY, null], [MILITARY, 0.05], [MILITARY, 0.5], [COMMERCIAL, null]]) {
    const ship = classOf(id)
    const fits = reaching(multisets.map((rows) => classWith(ship, rows)), TARGET)
    const sizes = fits.map(({ sizeHS }) => sizeHS)
    const limit = share === null ? Infinity : Math.min(...sizes) + (Math.max(...sizes) - Math.min(...sizes)) * share
    const wanted = fits.filter(({ sizeHS, commercial }) => sizeHS <= limit && commercial === (id === COMMERCIAL))
    const { recommended, groups } = arranged(planFor(id), SMALL, share === null ? emptyBrief() : withField(emptyBrief(), 'maxSizeHS', limit))
    const ranks = groups.map(({ tier }) => ['fits', 'brief', 'type'].indexOf(tier))

    assert.ok(wanted.length > 0 && (share === null || wanted.length < fits.length))
    closeTo(readOf(recommended).costBP, Math.min(...wanted.map(({ costBP }) => costBP)), `${id} at ${limit} HS`)
    assert.ok(readOf(recommended).sizeHS <= limit)
    assert.strictEqual(readOf(recommended).commercial, id === COMMERCIAL)
    assert.deepStrictEqual(ranks, [...ranks].sort())
    for (const { tier, rows } of groups) {
      for (const item of rows) {
        const { sizeHS, commercial } = readOf(item)

        assert.strictEqual(tier, commercial !== (id === COMMERCIAL) ? 'type' : sizeHS > limit ? 'brief' : 'fits')
        assert.notStrictEqual(item.key, recommended.key)
      }
    }
  }
})

await check('recommended: none when every package breaks one condition, which is the one that is named', () => {
  const small = arranged(planFor(MILITARY), SMALL, withField(emptyBrief(), 'maxSizeHS', 100))

  assert.deepStrictEqual([small.recommended, small.failing.brief, small.failing.type], [null, small.found.length, 0])
  assert.ok(small.failing.warnings < small.found.length)
  const jump = classOf(SMALL_DRIVE).rows.find(({ ComponentTypeID }) => ComponentTypeID === 16)
  const ship = arranged(planFor(SMALL_DRIVE), 40, emptyBrief())
  const sizes = ship.found.map((item) => classWith(classOf(SMALL_DRIVE), pickRows(item)).sizeHS)

  assert.ok(sizes.length > 0 && jump.ComponentValue >= classOf(SMALL_DRIVE).Size && sizes.every((size) => size > jump.ComponentValue), `the drive holds ${jump.ComponentValue} HS`)
  assert.deepStrictEqual([ship.recommended, ship.failing.warnings, ship.failing.type], [null, sizes.length, 0])
})

await check('open brief: a requirement that cannot be judged is neither met nor missed, and is named', () => {
  const brief = withField(emptyBrief(), 'minEnduranceDays', 1)
  const open = arranged(planFor(MILITARY), SMALL, brief)

  assert.strictEqual(brief.cruiseShare, null)
  assert.deepStrictEqual([open.recommended, open.failing.open, open.failing.brief], [null, open.found.length, 0])
  assert.deepStrictEqual([open.unjudged.map(({ key }) => key), open.steps], [['minEnduranceDays'], [{ key: 'cruise' }]])
  assert.deepStrictEqual([...new Set(open.groups.map(({ tier }) => tier))], ['open'])
  const judged = arranged(planFor(MILITARY), SMALL, withField(brief, 'cruiseShare', 1))

  assert.deepStrictEqual([judged.failing.open, judged.unjudged, judged.steps], [0, [], []])
  assert.ok(judged.recommended)
})

await check('mixed: a brief for a military class on a commercial hull recommends nothing, and no single condition fails every package', () => {
  const fits = reaching(multisets.map((rows) => classWith(civ, rows)), TARGET)
  const commercial = fits.filter((fit) => fit.commercial).length
  const { recommended, found, failing, steps: next } = arranged(planFor(COMMERCIAL), SMALL, withField(emptyBrief(), 'classification', 'military'))

  assert.ok(commercial > 0 && commercial < fits.length)
  assert.deepStrictEqual([recommended, found.length, next], [null, fits.length, []])
  assert.deepStrictEqual(failing, { brief: commercial, open: 0, type: fits.length - commercial, warnings: 0 })
})

await check('next step: the new drive it names gives a recommended package', () => {
  const plan = planFor(SMALL_DRIVE)
  const [step, ...others] = arranged(plan, 40, emptyBrief()).steps

  assert.deepStrictEqual([step, others], [{ key: 'jump', kind: 'military' }, []])
  assert.ok(arranged({ ...plan, jump: { mode: 'sized', kind: step.kind } }, 40, emptyBrief()).recommended)
})

await check('brief: each package is met or failed by its own size, with the HS over the limit', () => {
  const { packages } = search(planFor(MILITARY), TARGET, 40).result
  const sizes = packages.map((item) => classWith(germany, pickRows(item)).sizeHS)
  const limit = (Math.min(...sizes) + Math.max(...sizes)) / 2
  const judged = judgePackages(withField(emptyBrief(), 'maxSizeHS', limit), packages)

  assert.strictEqual(judgePackages(emptyBrief(), packages), null)
  assert.deepStrictEqual(judged.map(({ verdict }) => verdict), sizes.map((size) => (size <= limit ? 'meets' : 'fails')))
  judged.forEach(({ verdict, text }, index) => verdict === 'fails' && assert.ok(Math.abs(Number(text.match(/[\d.]+/)[0]) - (sizes[index] - limit)) <= 0.00501, text))
})

const sameAdvertised = (item, ctx, label) => {
  const applied = evaluatePlan(item.plan, ctx)
  const want = item.evaluation.figures
  const got = applied.figures

  closeTo(got.costBP.value, want.costBP.value, `${label} costBP`)
  assert.strictEqual(got.crew.value, want.crew.value, `${label} crew`)
  assert.strictEqual(got.msp.value, want.msp.value, `${label} msp`)
  assert.strictEqual(got.maintenanceLife.value, want.maintenanceLife.value, `${label} maintenanceLife`)
}

const cloneContext = (base, mutate) => {
  const components = new Map(base.components)
  const fixed = mutate(base.fixed, components)

  return { ...base, components, fixed }
}

await check('AE-106-02: Germany with 8 parts recovers the 1,011.27 BP fit with preserved inputs and matching applied figures', () => {
  const plan = planFor(MILITARY)
  const { result } = search(plan, TARGET, 8)
  const { recommended } = arrangePackages(result, { evaluation: evaluatePlan(plan, context), brief: emptyBrief() })

  assert.ok(recommended)
  assert.deepStrictEqual({ ...recommended.plan, parts: null }, { ...plan, parts: null })
  const keptCore = recommended.plan.parts.filter(({ id }) => !services.some(({ SDComponentID }) => SDComponentID === id)).map(({ id, count }) => [id, count]).sort(([a], [b]) => a - b)

  assert.deepStrictEqual(keptCore, coreOf(germany).map(({ SDComponentID, NumComponent }) => [SDComponentID, NumComponent]).sort(([a], [b]) => a - b))
  assert.ok(readOf(recommended).costBP <= 1011.27, `${readOf(recommended).costBP} > 1011.27`)
  sameClass(germany, recommended)
  sameAdvertised(recommended, context, recommended.key)
})

await check('unequal MSP prices: real Shogunate save selects 0.006 BP/MSP storage over 0.008 BP/MSP designs', async () => {
  const fixtureDb = new Database(path.resolve(import.meta.dir, '..', FIXTURE.file), { readonly: true })

  try {
    const fixtureQuery = { query: async (sql, { replacements = {} } = {}) => [fixtureDb.query(sql).all(Object.fromEntries(Object.entries(replacements).map(([name, value]) => [`:${name}`, value])))] }
    const fixtureServices = fixtureDb.query('select c.SDComponentID, c.Cost, c.ComponentValue from FCT_ShipDesignComponents c inner join FCT_RaceTech t on t.TechID = c.SDComponentID where t.RaceID = ? and t.GameID = ? and t.Obsolete = 0 and c.ComponentTypeID = 47').all(FIXTURE.raceId, FIXTURE.gameId)
    const rates = fixtureServices.map((row) => Number((row.Cost / row.ComponentValue).toFixed(6)))

    assert.ok(rates.includes(0.006) && rates.includes(0.008), `expected 0.006 and 0.008 BP/MSP, got ${rates.join(', ')}`)
    const fctx = await loadPlanContext(fixtureQuery, { GameID: FIXTURE.gameId, RaceID: FIXTURE.raceId })
    const fctxNoCheap = cloneContext(fctx, (fixed) => fixed.map((component) => ([500109, 500110].includes(component.id) ? { ...component, tech: { ...component.tech, obsolete: true } } : component)))
    const rahanasPlan = planOf(fctx.classById.get(62926))
    const smallOut = finish(packagesRun(rahanasPlan, fctx, { targetYears: TARGET, maxParts: SMALL }))
    const largeFull = finish(packagesRun(rahanasPlan, fctx, { targetYears: TARGET, maxParts: 8 }))
    const largeNoCheap = finish(packagesRun(rahanasPlan, fctxNoCheap, { targetYears: TARGET, maxParts: 8 }))

    assert.deepStrictEqual([smallOut.result.proved, largeFull.result.proved], [true, false])
    const cheapHit = largeFull.result.packages.filter((item) => item.efficient).find((item) => item.picks.some(({ component }) => component.id === 500109 || component.id === 500110))

    assert.ok(cheapHit, 'expected 0.006 BP/MSP storage design on the efficient front')
    const matchNoCheap = largeNoCheap.result.packages.filter((item) => item.efficient && readOf(item).commercial === readOf(cheapHit).commercial && readOf(item).msp >= readOf(cheapHit).msp).sort((a, b) => readOf(a).costBP - readOf(b).costBP)[0]

    assert.ok(matchNoCheap, 'expected a 0.008 BP/MSP comparison package')
    assert.ok(readOf(cheapHit).costBP < readOf(matchNoCheap).costBP - 1, `${readOf(cheapHit).costBP} not cheaper than ${readOf(matchNoCheap).costBP}`)
    for (const item of [...smallOut.result.packages, ...largeFull.result.packages]) sameAdvertised(item, fctx, item.key)
  } finally {
    fixtureDb.close()
  }
})

await check('unequal MSP prices: smaller or lower-density cheaper storage designs are kept and beat unmodified cost', () => {
  const plan = planFor(MILITARY)
  const baseEval = evaluatePlan(plan, context)
  const baseRec = arrangePackages(search(plan, TARGET, 12).result, { evaluation: baseEval, brief: emptyBrief() }).recommended
  const cheaperSmallCtx = cloneContext(context, (fixed, components) => fixed.map((component) => {
    if (component.id !== 76179) return component
    const edited = { ...component, cost: component.cost / 2 }

    components.set(edited.id, edited)
    return edited
  }))
  const smallRec = arrangePackages(search(plan, TARGET, 12, { context: cheaperSmallCtx }).result, { evaluation: evaluatePlan(plan, cheaperSmallCtx), brief: emptyBrief() }).recommended

  assert.ok(smallRec.picks.some(({ component }) => component.id === 76179), `expected 76179 in ${smallRec.key}`)
  assert.ok(readOf(smallRec).costBP < readOf(baseRec).costBP - 0.1, `${readOf(smallRec).costBP} >= ${readOf(baseRec).costBP}`)
  sameAdvertised(smallRec, cheaperSmallCtx, smallRec.key)

  // Exhaustive small domain with unequal MSP prices verified against the independent SQL/formula oracle.
  const cheapSmallExact = search(plan, TARGET, SMALL, { context: cheaperSmallCtx }).result
  const cheapOracleShip = { ...germany, rows: germany.rows.map((row) => (row.SDComponentID === 76179 ? { ...row, Cost: row.Cost / 2 } : row)) }
  const cheapMultisets = multisets.map((rows) => rows.map((row) => (row.SDComponentID === 76179 ? { ...row, Cost: row.Cost / 2 } : row)))
  const cheapFits = reaching(cheapMultisets.map((rows) => classWith(cheapOracleShip, rows)), TARGET)

  assert.strictEqual(cheapSmallExact.proved, true)
  assert.deepStrictEqual(figuresOf(cheapSmallExact.packages.filter((item) => item.efficient).map(readOf)), figuresOf(unbeaten(cheapFits, ['costBP'], ['msp', 'life'])))

  const template = context.components.get(76178)
  const bulky = { ...template, id: 990001, name: 'Bulk Maintenance Storage', size: { family: 'hs', value: 2 }, cost: 1.6, quantities: { ...template.quantities, maintenanceMSP: 800 } }
  const bulkyCtx = cloneContext(context, (fixed, components) => {
    components.set(bulky.id, bulky)
    return [...fixed, bulky]
  })
  const bulkyRec = arrangePackages(search(plan, TARGET, 12, { context: bulkyCtx }).result, { evaluation: evaluatePlan(plan, bulkyCtx), brief: emptyBrief() }).recommended

  assert.ok(bulkyRec.picks.some(({ component }) => component.id === 990001), `expected 990001 in ${bulkyRec.key}`)
  assert.ok(readOf(bulkyRec).costBP < readOf(baseRec).costBP - 0.1, `${readOf(bulkyRec).costBP} >= ${readOf(baseRec).costBP}`)
  sameAdvertised(bulkyRec, bulkyCtx, bulkyRec.key)
})

await check('type: a military-flagged service design yields both commercial and military packages in a large domain', () => {
  const baseEng = context.components.get(25147)
  const milEng = { ...baseEng, id: 990002, name: 'Military Engineering', cost: 2, flags: { ...baseEng.flags, military: true } }
  const milCtx = cloneContext(context, (fixed, components) => {
    components.set(milEng.id, milEng)
    return [...fixed, milEng]
  })
  const { result } = search(planFor(COMMERCIAL), TARGET, 10, { context: milCtx })
  const commercial = result.packages.filter((item) => readOf(item).commercial)
  const military = result.packages.filter((item) => !readOf(item).commercial)

  assert.ok(commercial.length > 0 && military.length > 0, `commercial=${commercial.length}, military=${military.length}`)
  assert.ok(military.some((item) => item.picks.some(({ component }) => component.id === 990002)), 'expected military-flagged engineering package')
  for (const item of result.packages) sameAdvertised(item, milCtx, item.key)
})

await check('search limits: proved flag, candidate budget truncation, and apply-reproduces-advertised invariant', () => {
  const smallExact = search(planFor(MILITARY), TARGET, SMALL)
  const smallUnknown = search(blankPlan(context), TARGET, SMALL)
  const largeBounded = search(planFor(MILITARY), TARGET, 8)
  const capped = search(planFor(MILITARY), TARGET, 40, { budget: { candidates: 35, ms: 20000 } })

  assert.deepStrictEqual([smallExact.result.proved, smallExact.result.exhaustive, smallExact.result.limits.maxParts, smallExact.result.limits.targetYears], [true, true, SMALL, TARGET])
  assert.deepStrictEqual([smallUnknown.result.proved, smallUnknown.result.exhaustive, smallUnknown.result.unknown.count], [false, true, 1])
  assert.deepStrictEqual([largeBounded.result.proved, largeBounded.result.exhaustive, largeBounded.result.limits.maxParts], [false, false, 8])
  assert.deepStrictEqual([capped.status, capped.incomplete, capped.termination, capped.result.proved], ['truncated', true, 'candidate-budget', false])
  assert.ok(capped.counts.evaluated <= 35, `${capped.counts.evaluated} > 35`)
  capped.result.packages.forEach((item) => assert.ok(shown(classWith(germany, pickRows(item)).life) >= TARGET))

  for (const [id, parts] of [[MILITARY, 8], [MILITARY, 40], [COMMERCIAL, SMALL], [COMMERCIAL, 12]]) {
    for (const item of search(planFor(id), TARGET, parts).result.packages) sameAdvertised(item, context, `${id}:${parts}:${item.key}`)
  }
})

await check('regressions: sized military jump drive keeps commercial search, and non-screener fallback pairs storage', () => {
  const commWithMilJump = { ...planFor(COMMERCIAL), jump: { mode: 'sized', kind: 'military' } }
  const jumpOut = search(commWithMilJump, TARGET, 10)
  const commPkgs = jumpOut.result.packages.filter((item) => readOf(item).commercial)

  assert.ok(commPkgs.length > 0, 'expected commercial packages with a sized military jump drive')
  for (const item of commPkgs) sameAdvertised(item, context, `milJump:${item.key}`)

  // `noArmour` and Swarm (`specialNprId === 2`) bypass `screeningBase`; both must still pair engineering with storage.
  const shellOut = search({ ...planFor(MILITARY), noArmour: true }, TARGET, 10)
  const swarmCtx = { ...context, classById: new Map([...context.classById, [MILITARY, { ...context.classById.get(MILITARY), specialNprId: 2 }]]) }
  const swarmOut = search(planFor(MILITARY), TARGET, 10, { context: swarmCtx })

  assert.ok(shellOut.result.packages.length > 0, 'expected packages for noArmour fallback path')
  assert.ok(swarmOut.result.packages.length > 0, 'expected packages for Swarm fallback path')
  for (const item of shellOut.result.packages) sameAdvertised(item, context, `noArmour:${item.key}`)
  for (const item of swarmOut.result.packages) {
    assert.ok(item.evaluation.figures.maintenanceLife.value >= TARGET)
    sameAdvertised(item, swarmCtx, `swarm:${item.key}`)
  }
})

saved.close()
console.log(`${passed} of ${checks} class package checks passed`)
