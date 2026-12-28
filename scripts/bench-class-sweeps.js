/*
  Benchmark and pruning oracle for class component sweeps over engine counts, fuel packages and sensor counts (AE-133-02; evidence in docs/plans/backlog/evidence/AE-133-02.md).

  Run from the repo root with Node 22.12 or newer (the renderer is V8, so Bun's timings and heap do not transfer): `node scripts/bench-class-sweeps.js [--quick] [--json FILE] [--budget-ms N] [--stock FILE GAME RACE] [--modded FILE GAME RACE]`. The saves are opened read-only and only the `--json` file is written. A save that is not there is reported as skipped. Exit code 2 when a self-check fails. Times are observations of this machine at this moment and none is asserted.

  Part A sizes a candidate by addition: the saved hull with its armour and quarters as they are, plus the engines, tanks and sensors. Part B finishes the hull of the same candidate: `sizeClassHull` puts the armour on the finished size and a quarters provider packs what `classCrew` asks for, pass after pass until both settle. Part B is also run with each finished hull kept for the later candidates of the same size before armour, since nothing else decides the armour. Those rows are named "shared hulls" and need no change to the shared modules.

  Both parts run one search (`searchClassFits`) through `createRun`. It walks engine, engine count, fuel package and sensor fit in that order, and drops candidates only by the rules named in `PRUNES`. `UNSOUND` holds the rules that were tried and lose candidates: they are off in every measured run, and each has a counterexample below that must keep failing.

  The oracle (`enumerate`) walks every candidate with none skipped and shares no figure with the code under test: its own sums, its own root of the armour equation by bisection, its own quarters packing and its own dominance test.
*/
const fs = require('fs')
const os = require('os')
const path = require('path')
const v8 = require('v8')
const vm = require('vm')
const { loadUtilities } = require('./lib/utilities')
const { PLAYED, fixtureSave } = require('./lib/fixtures')

const root = path.resolve(__dirname, '..')
const EPSILON = 1e-9
const MIB = 1024 * 1024
const ENGINE = 1
const QUARTERS = 2
const TANK = 3
const ARMOUR = 11
const HANGARS = [43, 58]
const SENSORS = Object.freeze({ thermal: 8, active: 24, em: 41 })
const REPLACED = [ENGINE, TANK, ...Object.values(SENSORS)]
// A played save of the 3.3 line. Its baseline component rows are compared with those of the fresh 3.3 save before it is called stock-like.
const STOCK = Object.freeze({ file: 'saves/AuroraDB-330-thexruler-terraforming.db', game: 161, race: 909 })
const FRESH = 'saves/AuroraDB-330-fresh.db'

const PRUNES = Object.freeze({
  size: 'the hull is over the size limit, and every later candidate on the axis is at least as heavy',
  speed: 'the power of these engines cannot reach the speed at the least size left',
  range: 'the litres cannot reach the range at the best speed left',
  cost: 'the least BP left is over the limit',
})
const UNSOUND = Object.freeze(['topCount', 'fullestPackage', 'packageCost', 'blindSize', 'copyCost'])

const options = (() => {
  const parsed = { quick: false, json: null, budgetMs: null, stock: STOCK, modded: fixtureSave() }
  const argv = process.argv.slice(2)
  const refuse = (message) => {
    console.error(message)
    process.exit(2)
  }

  for (let index = 0; index < argv.length; index++) {
    const name = argv[index]

    if (name === '--quick') {
      parsed.quick = true
    } else if (name === '--json') {
      parsed.json = argv[++index]
      if (!parsed.json) refuse('--json needs a file')
    } else if (name === '--budget-ms') {
      parsed.budgetMs = Number(argv[++index])
      if (!(parsed.budgetMs > 0)) refuse('--budget-ms needs a number above 0')
    } else if (name === '--stock' || name === '--modded') {
      const [file, game, race] = argv.slice(index + 1, index + 4)

      if (!file || !Number.isInteger(Number(game)) || !Number.isInteger(Number(race))) refuse(`${name} needs FILE GAME RACE`)
      parsed[name.slice(2)] = { file, game: Number(game), race: Number(race) }
      index += 3
    } else {
      refuse(`Unknown option ${name}`)
    }
  }

  parsed.budgetMs = parsed.budgetMs || (parsed.quick ? 800 : 30000)

  return parsed
})()

const SAMPLE = options.quick ? 250 : 5000
const RANDOM_CASES = options.quick ? 120 : 600
const CANCEL_POINTS = [0.1, 0.5, 0.9]

let failures = 0
let checks = 0

const check = (name, ok, detail = '') => {
  checks++
  if (!ok) failures++
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? `  [${detail}]` : ''}`)
}

const heading = (text) => console.log(`\n== ${text}`)
const fmt = (value, decimals = 1) => (value === null || value === undefined || Number.isNaN(value) ? 'n/a' : value.toLocaleString('en-GB', { minimumFractionDigits: decimals, maximumFractionDigits: decimals }))
const whole = (value) => fmt(value, 0)
const percentile = (sorted, share) => (sorted.length ? sorted[Math.min(sorted.length - 1, Math.floor(share * sorted.length))] : NaN)
const near = (a, b, relative = 1e-9) => Math.abs(a - b) <= Math.max(1e-9, relative * Math.max(Math.abs(a), Math.abs(b)))

// Equal but for the last digits of a double.
const alike = (a, b) => Math.abs(a - b) <= 1e-12 * Math.max(Math.abs(a), Math.abs(b))

const collect = (() => {
  v8.setFlagsFromString('--expose-gc')

  return vm.runInNewContext('gc')
})()

const usedBytes = () => {
  const usage = process.memoryUsage()

  return usage.heapUsed + usage.arrayBuffers
}

// A new task once the event loop has had its turn, as a page yields between slices.
const nextTask = () => new Promise((resolve) => {
  const channel = new MessageChannel()

  channel.port1.onmessage = () => {
    channel.port1.close()
    resolve()
  }
  channel.port2.postMessage(null)
})

// The buffers of a collected typed array are given back after the collection, so one pass is not enough for a baseline.
const settledBytes = async () => {
  for (let pass = 0; pass < 4; pass++) {
    collect()
    await nextTask()
  }

  return usedBytes()
}

const randomOf = (seed) => {
  let state = seed

  return () => {
    state = (state * 1664525 + 1013904223) % 4294967296

    return state / 4294967296
  }
}

// ---------- the domain ----------

const spreadCounts = (axes) => axes.reduce((fits, axis) => fits.flatMap((fit) => axis.toArray().map((count) => [...fit, count])), [[]])

// The least figure from each place of a list to its end.
const leastFrom = (values) => {
  const least = new Float64Array(values.length + 1).fill(Infinity)

  for (let index = values.length - 1; index >= 0; index--) {
    least[index] = Math.min(values[index], least[index + 1])
  }

  return least
}

// A sweep over the engines of a race, how many are fitted, the lightest fuel package for each step of litres, and how many of each sensor design. Sensor fits run from the lightest up, whatever counts make them.
const buildDomain = ({ sweep, packing }, { engines, counts, fuel, tanks, sensors }) => {
  // `classCrew` drops the fraction of each row. Sums of crew times count follow it only for whole crew, and the crew condition and the key of the shared hulls rest on those sums.
  if ([...engines, ...tanks, ...sensors.map(({ component }) => component)].some(({ crew }) => !Number.isInteger(crew))) throw new Error('A swept component has a crew that is not a whole number')
  const byId = new Map(tanks.map((tank) => [tank.id, tank]))
  const packer = packing.packerFor(tanks)
  const packages = fuel.toArray().map((litres) => packer.pack(litres))
  const fuels = packages.filter((pack) => pack.status === packing.PACKAGE_STATUS.OPTIMAL).map((pack) => ({
    litres: pack.litres,
    sizeHS: pack.sizeHS,
    cost: pack.cost,
    crew: pack.crew,
    rows: pack.picks.map(({ id, count }) => ({ component: byId.get(id).component, count })),
  }))

  if (fuels.length !== packages.length || fuels.some(({ crew }) => crew === null)) throw new Error('A step of fuel has no proved package with a known crew')
  if (fuels.some((pack, index) => index > 0 && (pack.sizeHS < fuels[index - 1].sizeHS || pack.litres < fuels[index - 1].litres))) throw new Error('A larger request gave a lighter or smaller fuel package')

  const fits = spreadCounts(sensors.map(({ domain }) => domain)).map((copies) => {
    const fit = { copies, total: 0, sizeHS: 0, cost: 0, crew: 0, rows: [] }

    sensors.forEach(({ component }, index) => {
      const count = copies[index]

      fit.total += count
      fit.sizeHS += component.size.value * count
      fit.cost += component.cost * count
      fit.crew += component.crew * count
      if (count > 0) fit.rows.push({ component, count })
    })

    return fit
  }).sort((a, b) => a.sizeHS - b.sizeHS || a.crew - b.crew || a.cost - b.cost)

  const axes = [{ ok: true, count: engines.length }, counts, fuel, ...sensors.map(({ domain }) => domain)]
  const total = sweep.combinationCount(axes)

  return Object.freeze({
    engines,
    counts,
    fuels,
    fits,
    sensors,
    total,
    points: engines.length * counts.count * fuels.length,
    axes: { engines: engines.length, counts: sweep.describeSweep(counts).text, fuel: sweep.describeSweep(fuel).text, sensors: sensors.map(({ component, domain }) => `${component.name}: ${sweep.describeSweep(domain).text}`) },
    signature: [engines.map(({ id }) => id).join(','), counts.signature, fuel.signature, ...sensors.map(({ component, domain }) => `${component.id}:${domain.signature}`)].join('|'),
    leastFuelHS: fuels[0].sizeHS,
    leastFitHS: fits[0].sizeHS,
    leastFuelCost: leastFrom(fuels.map(({ cost }) => cost)),
    leastFitCost: leastFrom(fits.map(({ cost }) => cost)),
    leastFuelCrew: leastFrom(fuels.map(({ crew }) => crew)),
    leastFitCrew: leastFrom(fits.map(({ crew }) => crew)),
  })
}

// ---------- the two evaluators ----------

const LONG_ROOT = 3 ** (1 / 3)
const typeOf = ({ component }) => component.type.id
const sumOf = (rows, value) => rows.reduce((total, row) => total + value(row.component) * row.count, 0)

// Part A. Everything but the engines, tanks and sensors stays as the class has it.
const plainEvaluator = (shipClass) => {
  const fixed = shipClass.entries.filter((row) => row.count > 0 && !REPLACED.includes(typeOf(row)))
  const sizeHS = sumOf(fixed, ({ size }) => size.value)
  const cost = sumOf(fixed, (component) => component.cost)
  const crew = fixed.reduce((total, { component, count }) => total + Math.floor(component.crew * count), 0)
  const months = shipClass.plannedDeployment
  const scale = months < 3 ? months ** (1 / 3) / LONG_ROOT : null

  return {
    part: 'A',
    coupled: false,
    clockEvery: 16,
    baseHS: sizeHS,
    baseCost: cost,
    slack: 1,
    evaluate(engine, count, fuel, fit, out) {
      const people = crew + engine.crew * count + fuel.crew + fit.crew

      out.sizeHS = sizeHS + engine.sizeHS * count + fuel.sizeHS + fit.sizeHS
      out.cost = cost + engine.cost * count + fuel.cost + fit.cost
      out.crew = Math.max(1, scale === null ? people : Math.floor(people * scale))

      return true
    },
  }
}

// Part B. `perPass` asks `classCrew` again on every pass, as a provider written straight against the shared modules would. Otherwise the demand is asked for once per candidate, which is the same answer whenever neither the armour nor the quarters carry crew, the only rows that change between passes. `share` goes further on the same condition: one crew total has one demand, and one size before armour has one finished size.
const coupledEvaluator = ({ hull, crew, packing }, shipClass, quarterDesigns, { perPass = false, share = false, maxPasses, layers = shipClass.armourThickness } = {}) => {
  const fixed = shipClass.entries.filter((row) => row.count > 0 && !REPLACED.includes(typeOf(row)) && typeOf(row) !== QUARTERS)
  const bare = fixed.filter((row) => typeOf(row) !== ARMOUR)
  const steady = !perPass && [...quarterDesigns, ...fixed.filter((row) => typeOf(row) === ARMOUR).map(({ component }) => component)].every((component) => component.crew === 0)
  const packer = packing.packerFor(quarterDesigns.map((component) => ({ id: component.id, name: component.name, component, litres: component.quantities.crewHoused, sizeHS: component.size.value, cost: component.cost, crew: component.crew })))
  const byId = new Map(quarterDesigns.map((component) => [component.id, component]))
  const packed = new Map()
  const housed = new Map()
  const finished = new Map()
  const baseHS = sumOf(bare, ({ size }) => size.value)
  const baseCost = sumOf(bare, (component) => component.cost)
  const stats = { evaluated: 0, unresolved: 0, reasons: {}, updates: 0, mostUpdates: 0 }
  let people = null

  const rowsFor = (demand) => {
    if (demand === null) return null

    let rows = packed.get(demand)

    if (rows === undefined) {
      const pack = packer.pack(demand)

      rows = pack.status === packing.PACKAGE_STATUS.OPTIMAL ? pack.picks.map(({ id, count }) => ({ component: byId.get(id), count })) : null
      packed.set(demand, rows)
    }

    return rows
  }

  const evaluator = {
    part: share ? 'B, shared hulls' : 'B',
    coupled: true,
    clockEvery: 1,
    baseHS,
    baseCost,
    // The shared hull adds decimals and this bound adds floats. The bound is held back by more than their difference.
    slack: 1 - 1e-12,
    steady,
    stats,
    passes: 0,
    last: null,
    // The size the last pass started from, for a hull that never settled.
    lastHS: null,
    get hulls() {
      return finished.size
    },
    evaluate(engine, count, fuel, fit, out) {
      const aboard = engine.crew * count + fuel.crew + fit.crew
      const partsHS = baseHS + engine.sizeHS * count + fuel.sizeHS + fit.sizeHS
      const partsCost = baseCost + engine.cost * count + fuel.cost + fit.cost
      const home = share && steady ? housed.get(aboard) : undefined
      // Component sizes are stored to a few decimals, so sums that agree to a ten-millionth of an HS are one size.
      const known = home && finished.get(Math.round((partsHS + home.sizeHS) * 1e7))

      if (known) {
        if (known.unsettledHS !== undefined) {
          evaluator.lastHS = known.unsettledHS

          return false
        }
        out.sizeHS = known.sizeHS
        out.cost = partsCost + home.cost + known.armourCost
        out.crew = home.crew

        return true
      }

      const entries = [...fixed, { component: engine.component, count }, ...fuel.rows, ...fit.rows]
      let rows = null

      people = null

      const quarters = (state) => {
        evaluator.lastHS = state.sizeHS

        if (people === null || !steady) {
          people = crew.classCrew(shipClass, { entries: state.entries })
          rows = rowsFor(people.quarters.value)
        }

        return rows
      }

      const { status, iterations, result } = hull.sizeClassHull(shipClass, { entries, quarters, layers, ...(maxPasses ? { maxPasses } : {}) })

      stats.evaluated++
      stats.updates += iterations
      stats.mostUpdates = Math.max(stats.mostUpdates, iterations)
      evaluator.passes = iterations
      evaluator.last = result.value

      const quartersHS = share && steady && rows ? sumOf(rows, ({ size }) => size.value) : null

      if (quartersHS !== null && !home) housed.set(aboard, { crew: people.crew.value, sizeHS: quartersHS, cost: sumOf(rows, (component) => component.cost) })

      if (status !== 'resolved') {
        const reason = result.inputs.missing.join(', ')

        stats.unresolved++
        stats.reasons[reason] = (stats.reasons[reason] || 0) + 1
        if (quartersHS !== null) finished.set(Math.round((partsHS + quartersHS) * 1e7), { unsettledHS: evaluator.lastHS })

        return false
      }

      out.sizeHS = result.value.sizeHS
      out.cost = result.value.cost
      out.crew = people.crew.value

      if (quartersHS !== null) finished.set(Math.round((partsHS + quartersHS) * 1e7), { sizeHS: out.sizeHS, armourCost: result.value.armourCost })

      return true
    },
  }

  return evaluator
}

// ---------- the search ----------

// The front compares five figures. The sensor total stands for redundancy, the only thing beyond size, BP and crew a further copy brings.
const AXES = Object.freeze({
  sizeHS: { label: 'Size', noun: 'size', goal: 'min', read: (set) => set.sizeHS },
  cost: { label: 'BP', noun: 'BP', goal: 'min', read: (set) => set.cost },
  speed: { label: 'Speed', noun: 'speed', goal: 'max', read: (set) => set.speed },
  rangeKm: { label: 'Range', noun: 'range', goal: 'max', read: (set) => set.rangeKm },
  sensors: { label: 'Sensors', noun: 'sensors', goal: 'max', read: (set) => set.sensors },
})
const FRONT = Object.freeze(Object.entries(AXES).map(([key, { goal }]) => ({ key, goal })))
const SLICE = 2000
const FRONT_WORK = 0.01

function* searchClassFits({ rules, pareto, runs }, { domain, evaluator, need, maxCandidates = null, unsound = {}, compare = true, frontLimit = pareto.FRONT_LIMIT, seen = null, unsettled = null, slice = SLICE, pace = runs.UNPACED }) {
  const { engines, counts, fuels, fits } = domain
  const { classSpeed, fullPowerRangeKm } = rules
  const { baseHS, baseCost, slack, coupled } = evaluator
  const countTotal = counts.count
  const perCount = fuels.length * fits.length
  const front = pareto.createFront(FRONT, { limit: frontLimit, identityLimit: seen ? Infinity : undefined, name: (set) => set.name, catalogue: AXES })
  const maxHS = need.maxHS + EPSILON
  const maxCost = need.maxCost + EPSILON
  const pruned = { size: 0, speed: 0, range: 0, cost: 0 }
  const rejected = { size: 0, speed: 0, range: 0, cost: 0, unresolved: 0 }
  const out = { sizeHS: 0, cost: 0, crew: 0 }
  // Where the walk stands in the product. `unexplored` is read from it rather than from the other counts, so a lost or doubled candidate shows as a sum that is not the total.
  let cursor = 0
  let evaluated = 0
  let feasible = 0
  let work = 0
  let looks = 0

  const countsNow = () => ({ total: domain.total, evaluated, pruned: pruned.size + pruned.speed + pruned.range + pruned.cost, unexplored: domain.total - cursor, feasible, retained: front.sets().length, prunedBy: { ...pruned } })
  const resultOf = (termination) => ({ counts: countsNow(), front: front.result({ explored: termination === runs.TERMINATION.EXHAUSTED, feasible }), rejected: { ...rejected }, termination })
  const stepOf = () => ({ progress: cursor / domain.total, counts: countsNow(), snapshot: () => resultOf(null) })
  const drop = (rule, to) => {
    pruned[rule] += to - cursor
    cursor = to
  }
  const due = () => {
    if (work < slice) {
      if (++looks < evaluator.clockEvery) return false
      looks = 0
      if (!pace.expired()) return false
    }

    work = 0

    return true
  }
  const rangeOf = (engine, power, fuel, speed) => fullPowerRangeKm({ fuel: fuel.litres, enginePower: power, fuelPerEph: engine.fuelPerEph, speed })

  for (let engineIndex = 0; engineIndex < engines.length; engineIndex++) {
    const engine = engines[engineIndex]
    const engineEnd = (engineIndex + 1) * countTotal * perCount

    // More engines of one design are faster on a fixed hull, so the largest count speaks for all. On a finished hull the further engine can open another quarters module.
    if ((!coupled || unsound.topCount) && evaluator.evaluate(engine, counts.last, fuels[0], fits[0], out) && classSpeed({ enginePower: engine.power * counts.last, sizeHS: out.sizeHS }) < need.minSpeed) {
      work++
      drop('speed', engineEnd)
    }

    for (let countIndex = 0; countIndex < countTotal && cursor < engineEnd; countIndex++) {
      const count = counts.at(countIndex)
      const power = engine.power * count
      const engineHS = baseHS + engine.sizeHS * count
      const engineCost = baseCost + engine.cost * count
      const countStart = (engineIndex * countTotal + countIndex) * perCount
      const countEnd = countStart + perCount
      const leastHS = (engineHS + domain.leastFuelHS + domain.leastFitHS) * slack

      if (due()) yield stepOf()
      work++

      if (leastHS > maxHS) {
        drop('size', engineEnd)
        break
      }

      if ((engineCost + domain.leastFuelCost[0] + domain.leastFitCost[0]) * slack > maxCost) {
        drop('cost', engineEnd)
        break
      }

      const bestSpeed = classSpeed({ enginePower: power, sizeHS: leastHS })

      if (bestSpeed < need.minSpeed) {
        drop('speed', countEnd)
        continue
      }

      if (unsound.fullestPackage && evaluator.evaluate(engine, count, fuels[fuels.length - 1], fits[0], out) && rangeOf(engine, power, fuels[fuels.length - 1], classSpeed({ enginePower: power, sizeHS: out.sizeHS })) < need.minRangeKm) {
        drop('range', countEnd)
        continue
      }

      // At one speed the range rises with the litres, so the packages that miss at the best speed come first.
      let low = 0
      let high = fuels.length

      while (low < high) {
        const middle = (low + high) >> 1

        if (rangeOf(engine, power, fuels[middle], bestSpeed) < need.minRangeKm) low = middle + 1
        else high = middle
      }

      if (low > 0) drop('range', countStart + low * fits.length)

      for (let fuelIndex = low; fuelIndex < fuels.length && cursor < countEnd; fuelIndex++) {
        const fuel = fuels[fuelIndex]
        const fuelStart = countStart + fuelIndex * fits.length
        const fuelEnd = fuelStart + fits.length
        const fuelHS = engineHS + fuel.sizeHS
        const fuelCost = engineCost + fuel.cost
        const boundHS = (fuelHS + domain.leastFitHS) * slack

        if (due()) yield stepOf()
        work++

        if (boundHS > maxHS) {
          drop('size', countEnd)
          break
        }

        const boundSpeed = classSpeed({ enginePower: power, sizeHS: boundHS })

        if (boundSpeed < need.minSpeed) {
          drop('speed', countEnd)
          break
        }

        // A larger package can cost less than a smaller one, so only the least cost of the packages left may close the axis.
        if ((engineCost + domain.leastFuelCost[fuelIndex] + domain.leastFitCost[0]) * slack > maxCost) {
          drop('cost', countEnd)
          break
        }

        if ((fuelCost + domain.leastFitCost[0]) * slack > maxCost) {
          drop('cost', unsound.packageCost ? countEnd : fuelEnd)
          continue
        }

        if (rangeOf(engine, power, fuel, boundSpeed) < need.minRangeKm) {
          drop('range', fuelEnd)
          continue
        }

        for (let fitIndex = 0; fitIndex < fits.length; fitIndex++) {
          const fit = fits[fitIndex]

          if (coupled) {
            const fitHS = (fuelHS + fit.sizeHS) * slack
            const fitSpeed = classSpeed({ enginePower: power, sizeHS: fitHS })
            const missed = fitHS > maxHS ? 'size' : fitSpeed < need.minSpeed ? 'speed' : rangeOf(engine, power, fuel, fitSpeed) < need.minRangeKm ? 'range' : null

            if (missed) {
              drop(missed, fuelEnd)
              break
            }
          }

          if ((fuelCost + domain.leastFitCost[fitIndex]) * slack > maxCost) {
            drop('cost', fuelEnd)
            break
          }

          if ((fuelCost + fit.cost) * slack > maxCost) {
            drop('cost', cursor + 1)
            continue
          }

          if (maxCandidates !== null && evaluated >= maxCandidates) return resultOf(runs.TERMINATION.CANDIDATE_BUDGET)
          if (due()) yield stepOf()

          const known = evaluator.evaluate(engine, count, fuel, fit, out)

          work++
          evaluated++
          cursor++

          // An unresolved hull says nothing about its neighbours.
          if (!known) {
            rejected.unresolved++
            if (unsettled) unsettled.push({ name: `${engineIndex}:${count}:${fuelIndex}:${fitIndex}`, sizeHS: evaluator.lastHS })
            continue
          }

          const speed = classSpeed({ enginePower: power, sizeHS: out.sizeHS })
          const rangeKm = rangeOf(engine, power, fuel, speed)
          const missed = out.sizeHS > maxHS ? 'size' : speed < need.minSpeed ? 'speed' : rangeKm < need.minRangeKm ? 'range' : null

          if (missed) {
            rejected[missed]++

            // The later candidates are at least as heavy on a finished hull only while they carry at least as much crew: fewer crew need fewer quarters.
            const steadyFit = !coupled || unsound.blindSize || domain.leastFitCrew[fitIndex] >= fit.crew

            if (fitIndex === 0 && missed !== 'range' && steadyFit && (!coupled || unsound.blindSize || domain.leastFuelCrew[fuelIndex] >= fuel.crew)) {
              drop(missed, countEnd)
              break
            }

            if (steadyFit) {
              drop(missed, fuelEnd)
              break
            }

            continue
          }

          if (out.cost > maxCost) {
            rejected.cost++

            if (unsound.copyCost) {
              drop('cost', fuelEnd)
              break
            }

            continue
          }

          feasible++
          if (!compare) continue

          const set = { name: `${engineIndex}:${count}:${fuelIndex}:${fitIndex}`, sizeHS: out.sizeHS, cost: out.cost, crew: out.crew, speed, rangeKm, sensors: fit.total }

          if (seen) seen.push(set.name)
          front.offer(set)
          work += front.scanned * FRONT_WORK
        }
      }
    }
  }

  return resultOf(rejected.unresolved ? runs.TERMINATION.SIZING_BUDGET : runs.TERMINATION.EXHAUSTED)
}

const classRun = (modules, spec, { budget = { candidates: null, ms: null }, now } = {}) => modules.runs.createRun({
  kind: spec.evaluator.coupled ? 'class-sweep-coupled' : 'class-sweep',
  input: { classId: spec.classId, need: spec.need, part: spec.evaluator.part },
  domain: { signature: spec.domain.signature, total: spec.domain.total },
  budget,
  now,
  search: (pace) => searchClassFits(modules, { ...spec, maxCandidates: budget.candidates, pace }),
})

const balanced = ({ total, evaluated, pruned, unexplored }) => evaluated + pruned + unexplored === total && unexplored >= 0

// ---------- the oracle ----------

// The least HS, then BP, that houses a demand, by the plain recurrence over whole tons.
const housingOracle = (designs) => {
  const best = [{ sizeHS: 0, cost: 0 }]
  const lighter = (a, b) => !b || a.sizeHS < b.sizeHS - EPSILON || (Math.abs(a.sizeHS - b.sizeHS) <= EPSILON && a.cost < b.cost - EPSILON)

  return (demand) => {
    const need = Math.ceil(demand * (1 - EPSILON))

    for (let tons = best.length; tons <= need; tons++) {
      let chosen = null

      for (const { quantities, size, cost } of designs) {
        const from = best[Math.max(0, tons - quantities.crewHoused)]
        const next = { sizeHS: from.sizeHS + size.value, cost: from.cost + cost }

        if (lighter(next, chosen)) chosen = next
      }

      best.push(chosen)
    }

    return best[need]
  }
}

// The finished size of a hull of `bareHS` under `layers` of a plate: the root above it of S = B + k S^(2/3), where a layer covers a quarter of the sphere of the hull's volume.
const finishedHull = (bareHS, plate, layers) => {
  const strength = Math.floor(plate.quantities.armourRating)
  const k = plate.size.value * Math.max(1, layers) / 4 / strength * 4 * Math.PI * (3 / (4 * Math.PI)) ** (2 / 3)
  let low = bareHS
  let high = Math.max(1, bareHS)

  while (bareHS + k * high ** (2 / 3) > high) high *= 2

  for (let step = 0; step < 200 && low < high; step++) {
    const middle = low + (high - low) / 2

    if (middle === low || middle === high) break
    if (bareHS + k * middle ** (2 / 3) > middle) low = middle
    else high = middle
  }

  return { sizeHS: high, plates: (high - bareHS) / plate.size.value }
}

const oracleFigures = (shipClass, quarterDesigns, coupled) => {
  const kept = shipClass.entries.filter((row) => row.count > 0 && !REPLACED.includes(typeOf(row)) && !(coupled && [QUARTERS, ARMOUR].includes(typeOf(row))))
  const plate = shipClass.entries.find((row) => typeOf(row) === ARMOUR).component
  const housing = housingOracle(quarterDesigns)
  const months = shipClass.plannedDeployment
  const berths = Math.floor(sumOf(kept.filter((row) => HANGARS.includes(typeOf(row))), ({ quantities }) => quantities.hangarHS))

  return (engine, count, fuel, fit) => {
    const rows = [...kept, { component: engine.component, count }, ...fuel.rows, ...fit.rows]
    let sizeHS = sumOf(rows, ({ size }) => size.value)
    let cost = sumOf(rows, (component) => component.cost)
    const people = rows.reduce((total, row) => total + Math.floor(row.component.crew * row.count), 0)
    const crew = Math.max(1, months < 3 ? Math.floor(people * (months ** (1 / 3) / 3 ** (1 / 3))) : people)

    if (coupled) {
      const demand = months < 3 ? (crew + berths) * 3 ** (1 / 3) * shipClass.raceCrewDesignEfficiency : Math.max(1, (crew + berths) * months ** (1 / 3) * shipClass.crewDesignEfficiency)
      const quarters = housing(demand)
      const finished = finishedHull(sizeHS + quarters.sizeHS, plate, shipClass.armourThickness)

      sizeHS = finished.sizeHS
      cost += quarters.cost + finished.plates * plate.cost
    }

    const power = engine.power * count
    const speed = Math.min(270000, Math.floor(power / sizeHS * 1000 + 1e-9))

    return { sizeHS, cost, crew, speed, rangeKm: fuel.litres / (power * engine.fuelPerEph) * speed * 3600, sensors: fit.total }
  }
}

const enumerate = (shipClass, quarterDesigns, domain, coupled) => {
  const figures = oracleFigures(shipClass, quarterDesigns, coupled)
  const sets = []

  domain.engines.forEach((engine, engineIndex) => domain.counts.toArray().forEach((count) => domain.fuels.forEach((fuel, fuelIndex) => domain.fits.forEach((fit, fitIndex) => {
    sets.push({ name: `${engineIndex}:${count}:${fuelIndex}:${fitIndex}`, ...figures(engine, count, fuel, fit) })
  }))))

  return sets
}

const meets = (set, need) => set.sizeHS <= need.maxHS + EPSILON && set.speed >= need.minSpeed && set.rangeKm >= need.minRangeKm && set.cost <= need.maxCost + EPSILON

const oracleFront = (sets) => {
  const read = (set) => [-set.sizeHS, -set.cost, set.speed, set.rangeKm, set.sensors].map((value) => Number(value.toPrecision(10)))
  const vectors = sets.map(read)

  return sets.filter((_set, index) => !vectors.some((other) => other.every((value, axis) => value >= vectors[index][axis]) && other.some((value, axis) => value > vectors[index][axis]))).map(({ name }) => name)
}

// Limits cut through the middle of what the domain holds, so every rule has something to drop and something to keep.
const cuttingNeed = (sets, random) => {
  const at = (key, share) => sets.map((set) => set[key]).sort((a, b) => a - b)[Math.floor(share * (sets.length - 1))]

  return { maxHS: at('sizeHS', 0.3 + 0.7 * random()), minSpeed: at('speed', 0.6 * random()), minRangeKm: at('rangeKm', 0.6 * random()), maxCost: at('cost', 0.3 + 0.7 * random()) }
}

// Each limit alone, at the figure of one candidate with the lightest sensors, so that no other limit hides what a rule loses.
const singleNeeds = (sets, random) => {
  const lightest = sets.filter(({ name }) => name.endsWith(':0'))

  return [['maxHS', 'sizeHS'], ['minSpeed', 'speed'], ['minRangeKm', 'rangeKm'], ['maxCost', 'cost']].map(([limit, key]) => ({ ...NO_LIMIT, [limit]: lightest[Math.floor(random() * lightest.length)][key] }))
}

const compareWithOracle = (modules, { shipClass, quarters, domain, need, coupled, share = false, unsound, slice = 7 }, all = enumerate(shipClass, quarters, domain, coupled), { feasibleOnly = false, evaluator = coupled ? coupledEvaluator(modules, shipClass, quarters, { share }) : plainEvaluator(shipClass) } = {}) => {
  const seen = []
  const unsettled = []
  const run = classRun(modules, { classId: shipClass.id, domain, evaluator, need, unsound, seen, unsettled, slice, frontLimit: 20000 })
  let steady = true

  while (run.running) {
    run.advance(feasibleOnly ? Infinity : 0)
    steady = steady && balanced(run.outcome().counts)
  }

  const outcome = run.outcome()

  if (!outcome.result) throw new Error(`The search failed: ${outcome.error}`)

  // A hull the shared rule cannot settle is reported as unresolved, not as rejected, so it is left out of both sides and its size is checked instead.
  const open = new Set(unsettled.map(({ name }) => name))
  const sizes = new Map(all.map(({ name, sizeHS }) => [name, sizeHS]))
  const expected = all.filter((set) => !open.has(set.name) && meets(set, need))
  const front = outcome.result.front.members.flatMap(({ name, identities }) => [name, ...identities]).sort()
  const sameList = (a, b) => a.length === b.length && a.every((value, index) => value === b[index])

  return {
    counts: outcome.counts,
    balanced: steady && outcome.counts.unexplored === 0,
    feasible: sameList([...seen].sort(), expected.map(({ name }) => name).sort()),
    front: feasibleOnly ? null : sameList(front, oracleFront(expected).sort()),
    found: seen.length,
    expected: expected.length,
    unresolved: open.size,
    cycling: unsettled.every(({ name, sizeHS }) => alike(sizeHS, sizes.get(name))),
  }
}

// ---------- synthetic classes ----------

const synthetic = (modules) => {
  const source = { gameId: 1, raceId: 2, openId: 3 }
  let nextId = 1

  const part = (typeId, sizeHS, cost, crew = 0, quantities = {}) => modules.data.recomputedComponent({ id: nextId++, typeId, sizeHS, cost, crew, quantities }, { source, rule: 'component.recomputed' })
  const engine = (sizeHS, cost, crew, power, fuelPerEph) => ({ ...engineFigures(part(ENGINE, sizeHS, cost, crew, { enginePower: power }), fuelPerEph) })
  const tank = (sizeHS, litres, cost, crew = 0) => tankFigures(part(TANK, sizeHS, cost, crew, { fuelLitres: litres }))
  const quarters = (sizeHS, tons, cost) => part(QUARTERS, sizeHS, cost, 0, { crewHoused: tons })
  const shipClass = ({ hullHS, hullCost = 10, crew = 0, layers = 1, rating = 5, plateHS = 1, plateCost = 5, months = 3, efficiency = 1, saved = [] }) => Object.freeze({ id: 'synthetic', source, commercial: false, armourThickness: layers, plannedDeployment: months, crewDesignEfficiency: efficiency, raceCrewDesignEfficiency: efficiency, specialNprId: 0, entries: Object.freeze([{ component: part(69, hullHS, hullCost, crew), count: 1 }, { component: part(ARMOUR, plateHS, plateCost, 0, { armourRating: rating }), count: 1.5 }, ...saved]) })
  const counted = (kind, min, max) => modules.sweep.sweepDomain({ kind, min, max, step: 1 })
  const domain = ({ engines, counts, litres, tanks, sensors }) => buildDomain(modules, { engines, counts: counted('count', ...counts), fuel: modules.sweep.sweepDomain({ kind: 'fuel', min: litres[0], max: litres[1], step: litres[2] }), tanks, sensors: sensors.map(([component, min, max]) => ({ component, domain: counted('sensorCount', min, max) })) })

  return { part, engine, tank, quarters, shipClass, domain }
}

const engineFigures = (component, fuelPerEph) => ({ id: component.id, name: component.name, component, sizeHS: component.size.value, cost: component.cost, crew: component.crew, power: component.quantities.enginePower, fuelPerEph })
const tankFigures = (component) => ({ id: component.id, name: component.name, component, sizeHS: component.size.value, litres: component.quantities.fuelLitres, cost: component.cost, crew: component.crew })

const NO_LIMIT = Object.freeze({ maxHS: 1e9, minSpeed: 1, minRangeKm: 0, maxCost: 1e9 })

// One case for each rule that was tried and dropped. `rule` must lose a candidate in the parts it names and the kept rules must not.
const counterexamples = (modules) => {
  const make = synthetic(modules)
  const berth = [make.quarters(1, 50, 10), make.quarters(0.2, 10, 2)]
  const sensor = make.part(SENSORS.active, 0.5, 5, 1)
  const stockTanks = [make.tank(1, 50000, 2), make.tank(0.2, 10000, 0.5), make.tank(0.1, 5000, 0.3)]
  const cases = []

  // Speed is cut to a whole km/s. One more tank takes a slow ship from 2 km/s to 1 and halves its range.
  for (const coupled of [false, true]) {
    const shipClass = make.shipClass({ hullHS: 980 })
    const slow = make.engine(10, 20, 5, 1, 1)
    const domain = make.domain({ engines: [slow], counts: [1, 1], litres: [10000, 11000, 1000], tanks: [make.tank(1, 1000, 1)], sensors: [[sensor, 1, 1]] })
    const [first, second] = enumerate(shipClass, berth, domain, coupled)

    slow.power = (first.sizeHS + second.sizeHS) / 2 / 500

    const [full] = enumerate(shipClass, berth, domain, coupled)

    cases.push({ rule: 'fullestPackage', coupled, shipClass, quarters: berth, domain, need: { ...NO_LIMIT, minRangeKm: full.rangeKm * 0.9 }, says: 'the fullest package decides the range' })
  }

  // Stock tanks: 45,000 L takes four 10,000 L tanks and a 5,000 L one, 2.3 BP. 50,000 L is one tank of 2 BP.
  for (const coupled of [false, true]) {
    const shipClass = make.shipClass({ hullHS: 50 })
    const domain = make.domain({ engines: [make.engine(5, 20, 5, 100, 0.5)], counts: [1, 1], litres: [45000, 50000, 5000], tanks: stockTanks, sensors: [[sensor, 1, 1]] })
    const sets = enumerate(shipClass, berth, domain, coupled)

    // In Part B the plate and the quarters are free, so the limit can lie between the two packages on the BP of the hull, engine, sensor and tanks alone.
    const bareCost = 10 + 20 + 5

    cases.push({ rule: 'packageCost', coupled, shipClass: coupled ? make.shipClass({ hullHS: 50, plateCost: 0 }) : shipClass, quarters: coupled ? [make.quarters(1, 50, 0)] : berth, domain, need: { ...NO_LIMIT, maxCost: coupled ? bareCost + 2.1 : sets[1].cost + 0.1 }, says: 'BP rises with the litres' })
  }

  // The fourth engine's crew opens a second module of 20 HS, so three engines are faster than four.
  {
    const shipClass = make.shipClass({ hullHS: 20 })
    const module = [make.quarters(20, 50, 10)]
    const domain = make.domain({ engines: [make.engine(5, 20, 10, 100, 0.5)], counts: [1, 4], litres: [5000, 5000, 5000], tanks: stockTanks, sensors: [[make.part(SENSORS.active, 0.1, 1, 0), 1, 1]] })
    const sets = enumerate(shipClass, module, domain, true)

    cases.push({ rule: 'topCount', coupled: true, shipClass, quarters: module, domain, need: { ...NO_LIMIT, minSpeed: sets[2].speed }, says: 'the largest engine count is the fastest' })
  }

  // A 1,000 L tank crewed by 40 needs more quarters than the slightly heavier 2,000 L tank that needs none.
  {
    const shipClass = make.shipClass({ hullHS: 20 })
    const domain = make.domain({ engines: [make.engine(5, 20, 5, 100, 0.5)], counts: [1, 1], litres: [1000, 2000, 1000], tanks: [make.tank(1, 1000, 1, 40), make.tank(1.9, 2000, 1, 0)], sensors: [[sensor, 1, 1]] })
    const module = [make.quarters(2, 10, 1)]
    const sets = enumerate(shipClass, module, domain, true)

    cases.push({ rule: 'blindSize', coupled: true, shipClass, quarters: module, domain, need: { ...NO_LIMIT, maxHS: (sets[0].sizeHS + sets[1].sizeHS) / 2 }, says: 'a heavier package makes a heavier ship' })
  }

  // One more sensor moves the lightest quarters from four small modules at 80 BP to one large one at 10 BP.
  {
    const shipClass = make.shipClass({ hullHS: 20 })
    const modulesHeld = [make.quarters(1, 10, 20), make.quarters(4.5, 50, 10)]
    const domain = make.domain({ engines: [make.engine(5, 20, 20, 100, 0.5)], counts: [1, 1], litres: [5000, 5000, 5000], tanks: stockTanks, sensors: [[make.part(SENSORS.active, 0.1, 1, 5), 1, 2]] })
    const sets = enumerate(shipClass, modulesHeld, domain, true)

    cases.push({ rule: 'copyCost', coupled: true, shipClass, quarters: modulesHeld, domain, need: { ...NO_LIMIT, maxCost: (sets[0].cost + sets[1].cost) / 2 }, says: 'a further sensor costs more' })
  }

  return cases
}

// The parts each dropped rule fails in.
const FAILS_IN = Object.freeze({ fullestPackage: ['A', 'B'], packageCost: ['A', 'B'], topCount: ['B'], blindSize: ['B'], copyCost: ['B'] })

// The shapes that the dropped rules get wrong are all drawn on purpose: slow ships with heavy tanks, where one more tank costs a whole km/s; one large quarters module, on a small hull half the time, where one more engine opens the next; crewed tanks; and tanks whose BP has nothing to do with their litres, at times dear enough to outweigh the armour and quarters. The fuel starts up to nine steps in, so that the change to a larger tank falls inside the axis.
const randomCase = (make, random) => {
  const pick = (list) => list[Math.floor(random() * list.length)]
  const between = (low, high, decimals) => Number((low + (high - low) * random()).toFixed(decimals))
  const crewed = random() < 0.4
  const slow = random() < 0.25
  const price = random() < 0.3 ? 30 : 1
  const light = [[1, 50000, 2], [0.2, 10000, 0.5], [0.1, 5000, 0.3], [0.3, 14000, 0.7], [between(0.2, 3, 2), 1000 * Math.ceil(random() * 60), between(0.1, 5, 1)], [between(0.1, 0.5, 2), 25000, between(0.1, 20, 1)]].filter(() => random() < 0.7).concat([[0.1, 5000, between(0.1, 6, 1)]])
  const heavy = [[between(1, 6, 1), 5000, between(0.1, 5, 1)], [between(2, 12, 1), 10000, between(0.1, 5, 1)]]
  const tanks = (slow ? heavy : light).map(([sizeHS, litres, cost]) => make.tank(sizeHS, litres, Number((cost * price).toFixed(2)), crewed ? Math.floor(random() * 12) : 0))
  const engines = Array.from({ length: 1 + Math.floor(random() * 3) }, () => make.engine(between(0.2, 12, 1), between(1, 60, 1), Math.floor(random() * 14), slow ? between(0.02, 0.5, 2) : between(5, 200, 1), between(0.05, 2, 3)))
  const kinds = Object.values(SENSORS).slice(0, 1 + Math.floor(random() * 2))
  const sensors = kinds.map((typeId) => [make.part(typeId, between(0.1, 3, 1), between(0.5, 40, 1), Math.floor(random() * 6)), Math.floor(random() * 2), 2 + Math.floor(random() * 2)])
  const housing = random()
  const small = housing >= 1 / 3 && housing < 1 / 2
  const quarters = housing < 1 / 3 ? [make.quarters(1, 50, 10), make.quarters(0.2, 10, 2), make.quarters(0.04, 2, 0.4)] : housing < 2 / 3 ? [make.quarters(small ? between(8, 25, 1) : between(3, 20, 1), 20 + Math.floor(random() * 60), between(1, 30, 1))] : [make.quarters(between(0.3, 6, 1), 10 + Math.floor(random() * 60), between(1, 30, 1)), make.quarters(between(0.1, 1, 1), 1 + Math.floor(random() * 12), between(0.1, 9, 1))]
  const shipClass = make.shipClass({ hullHS: between(0.5, small ? 10 : 90, 1), crew: Math.floor(random() * 60), layers: pick([1, 2, 5, 12]), rating: pick([1, 3.9, 5, 21.5]), plateHS: pick([1, 0.7]), plateCost: between(0, 9, 1), months: pick([0.1, 1.5, 2.99999999999999, 3, 12, 40]), efficiency: pick([1, 0.75]), saved: [{ component: quarters[0], count: 2 }] })
  const step = pick([5000, 10000])
  const from = step * (1 + Math.floor(random() * 9))
  const domain = make.domain({ engines, counts: [1, 2 + Math.floor(random() * 4)], litres: [from, from + step * (2 + Math.floor(random() * 5)), step], tanks, sensors })

  return { shipClass, quarters, domain }
}

const judge = (label, results) => {
  const bad = (key) => results.filter((result) => !result[key]).length
  const found = results.reduce((total, result) => total + result.expected, 0)

  check(`${label}: same feasible set as the enumeration`, bad('feasible') === 0, `${results.length} domains, ${whole(found)} feasible candidates, ${bad('feasible')} differ`)
  check(`${label}: same Pareto front as the enumeration`, bad('front') === 0, `${bad('front')} differ`)
  check(`${label}: evaluated + pruned + unexplored is the product at every step`, bad('balanced') === 0, `${bad('balanced')} differ`)
}

const runSyntheticChecks = (modules) => {
  heading('Pruning against the enumeration: synthetic classes')

  const make = synthetic(modules)
  const sensitivity = []

  for (const { part, coupled, share, seed } of [{ part: 'Part A', coupled: false, seed: 1332 }, { part: 'Part B', coupled: true, seed: 20261 }, { part: 'Part B, shared hulls', coupled: true, share: true, seed: 90210 }]) {
    const random = randomOf(seed)
    const fired = { size: 0, speed: 0, range: 0, cost: 0 }
    const letter = coupled ? 'B' : 'A'
    const missed = Object.fromEntries(share ? [] : UNSOUND.filter((rule) => FAILS_IN[rule].includes(letter)).map((rule) => [rule, 0]))
    const results = Array.from({ length: RANDOM_CASES }, () => {
      const made = randomCase(make, random)
      const all = enumerate(made.shipClass, made.quarters, made.domain, coupled)
      const need = cuttingNeed(all, random)
      const needs = [need, ...singleNeeds(all, random)]
      // One evaluator with shared hulls serves all the runs of a domain, or finishing the same hulls again would take most of the time.
      const evaluator = coupled ? coupledEvaluator(modules, made.shipClass, made.quarters, { share: true }) : plainEvaluator(made.shipClass)
      const matches = (tried, unsound) => compareWithOracle(modules, { ...made, need: tried, coupled, unsound }, all, { feasibleOnly: true, evaluator }).feasible
      const result = compareWithOracle(modules, { ...made, need, coupled, share }, all)

      result.feasible = result.feasible && needs.slice(1).every((single) => matches(single))
      Object.keys(missed).forEach((rule) => (missed[rule] += needs.every((tried) => matches(tried, { [rule]: true })) ? 0 : 1))
      Object.keys(fired).forEach((rule) => (fired[rule] += result.counts.prunedBy[rule]))

      return result
    })

    judge(`${part}, random classes`, results)
    check(`${part}, random classes: every rule dropped candidates`, Object.values(fired).every((count) => count > 0), Object.entries(fired).map(([rule, count]) => `${rule} ${whole(count)}`).join(', '))
    Object.entries(missed).forEach(([rule, differ]) => {
      check(`${part}, random classes: the enumeration notices ${rule}`, differ > 0, `with rule ${rule} on, ${differ} of ${results.length} domains differ`)
      sensitivity.push({ rule, part: letter, differ, domains: results.length })
    })
    if (coupled) check(`${part}, random classes: a hull that never settles stands at the independent root`, results.every(({ cycling }) => cycling), `${results.reduce((total, { unresolved }) => total + unresolved, 0)} of ${whole(results.reduce((total, { counts }) => total + counts.evaluated, 0))} evaluated`)
  }

  heading('Rules that were tried and dropped')

  const cases = counterexamples(modules).map(({ rule, says, ...made }) => {
    const part = made.coupled ? 'B' : 'A'
    const kept = compareWithOracle(modules, made)
    const broken = compareWithOracle(modules, { ...made, unsound: { [rule]: true } })

    check(`Part ${part}, "${says}": the counterexample stands and the kept rules pass it`, kept.feasible && kept.front && !broken.feasible, `${kept.expected} feasible, ${broken.found} found with the rule`)

    return { rule, part, says, expected: kept.expected, foundWithRule: broken.found }
  })

  return { cases, sensitivity }
}

// Armour ratings and layers from bare steel to the Shogunate's best plate.
const PLATES = Object.freeze([[1, 1], [4, 1], [5, 1], [6, 2], [8, 1], [8, 4], [10, 4], [25, 18], [90, 36], [270, 36]])
const PLAIN_HULLS = 3000

// How many plain hulls, every 0.2 HS up to 600 under each plate, never settle.
const countSwinging = (modules, make) => {
  const found = []

  for (const [rating, layers] of PLATES) {
    const plated = make.shipClass({ hullHS: 1, layers, rating, plateCost: rating })
    const plate = plated.entries.find((row) => typeOf(row) === ARMOUR)

    for (let step = 1; step <= PLAIN_HULLS; step++) {
      const bareHS = step / 5
      const entries = [{ component: make.part(69, bareHS, 1), count: 1 }, plate]
      let lastHS = null

      if (modules.hull.sizeClassHull(plated, { entries }).status === 'resolved') continue

      const watch = ({ sizeHS }) => {
        lastHS = sizeHS

        return []
      }

      modules.hull.sizeClassHull(plated, { entries, quarters: watch })
      found.push({ rating, layers, bareHS, atRoot: alike(lastHS, finishedHull(bareHS, plate.component, layers).sizeHS) })
    }
  }

  check('plain hulls: those that never settle stand at the independent root', found.every(({ atRoot }) => atRoot), `${found.length} of ${whole(PLATES.length * PLAIN_HULLS)} hulls over ${PLATES.length} plates never settle${found.map(({ bareHS, layers, rating }) => `; ${bareHS} HS, ${layers} layers, rating ${rating}`).join('')}`)

  return { hulls: PLATES.length * PLAIN_HULLS, found }
}

// ---------- the runner ----------

const runLifecycleChecks = (modules) => {
  heading('The sweep as a run')

  const make = synthetic(modules)
  const made = randomCase(make, randomOf(77))
  const spec = (evaluator) => ({ classId: 'synthetic', domain: made.domain, evaluator, need: NO_LIMIT, slice: 3 })
  const { TERMINATION } = modules.runs
  const finish = (run, slice = Infinity) => {
    while (run.running) run.advance(slice)

    return run.outcome()
  }
  const limited = finish(classRun(modules, spec(plainEvaluator(made.shipClass)), { budget: { candidates: 10, ms: null } }))
  let time = 0
  const timed = finish(classRun(modules, spec(plainEvaluator(made.shipClass)), { budget: { candidates: null, ms: 5 }, now: () => time++ }), 1)
  const stopped = classRun(modules, spec(plainEvaluator(made.shipClass)))

  stopped.advance(0)
  stopped.cancel()

  const { counts } = stopped.outcome()
  const starved = coupledEvaluator(modules, made.shipClass, made.quarters, { maxPasses: 2 })
  const unresolved = finish(classRun(modules, spec(starved)))

  // 466.2 HS under 36 layers of a plate rated 270: the last digit of the armour count swings between two values, and the shared rule asks for an exact repeat.
  const swinging = make.shipClass({ hullHS: 466.2, layers: 36, rating: 270, plateCost: 150 })
  const plate = swinging.entries.find((row) => typeOf(row) === ARMOUR).component
  let lastHS = null
  const plates = []
  const noQuarters = ({ sizeHS, entries }) => {
    lastHS = sizeHS
    plates.push(entries.filter((row) => typeOf(row) === ARMOUR).map(({ count }) => count)[0])

    return []
  }
  const swing = modules.hull.sizeClassHull(swinging, { quarters: noQuarters })

  check('a hull that never settles is unresolved, although it stands at the independent root', swing.status === 'unresolved' && alike(lastHS, finishedHull(466.2, plate, 36).sizeHS), `${swing.iterations} updates, ${lastHS} HS, armour counts ${plates.slice(-4).join(', ')}`)

  const plainHulls = countSwinging(modules, make)
  let refused = null

  try {
    make.domain({ engines: [make.engine(5, 20, 5, 100, 0.5)], counts: [1, 1], litres: [5000, 5000, 5000], tanks: [make.tank(0.1, 5000, 0.3)], sensors: [[make.part(SENSORS.active, 0.5, 5, 0.5), 1, 1]] })
  } catch (error) {
    refused = error.message
  }

  check('a sensor with half a crew member is refused', refused === 'A swept component has a crew that is not a whole number')
  check('a candidate budget ends the run with the rest unexplored', limited.termination === TERMINATION.CANDIDATE_BUDGET && limited.counts.evaluated === 10 && limited.counts.unexplored > 0 && balanced(limited.counts))
  check('a time budget ends the run with the rest unexplored', timed.termination === TERMINATION.TIME_BUDGET && timed.counts.unexplored > 0 && balanced(timed.counts))
  check('a cancelled run keeps its counts', stopped.status === 'cancelled' && counts.unexplored > 0 && balanced(counts))
  check('unresolved hulls are never feasible, never prune and leave the run incomplete', unresolved.incomplete && unresolved.counts.feasible === 0 && unresolved.counts.evaluated === made.domain.total && starved.stats.unresolved === made.domain.total, `${whole(starved.stats.unresolved)} hulls held to 2 updates`)

  return plainHulls
}

// ---------- the saves ----------

const openSave = (file) => new Promise((resolve, reject) => {
  const resolved = path.resolve(root, file)

  if (!fs.existsSync(resolved)) {
    resolve(null)

    return
  }

  const sqlite3 = require('sqlite3')
  const raw = new sqlite3.Database(resolved, sqlite3.OPEN_READONLY, (error) => {
    if (error) {
      reject(error)

      return
    }

    resolve({
      file: path.basename(resolved),
      query: (sql, { replacements = {} } = {}) => new Promise((resolve, reject) => {
        const names = [...new Set([...sql.matchAll(/:(\w+)/g)].map((match) => match[1]))]

        raw.all(sql, Object.fromEntries(names.map((name) => [`:${name}`, replacements[name]])), (queryError, rows) => (queryError ? reject(queryError) : resolve([rows])))
      }),
      close: () => raw.close(),
    })
  })
})

const BASELINE_SQL = 'select SDComponentID, Name, ComponentTypeID, Size, Cost, Crew, ComponentValue from FCT_ShipDesignComponents where GameID = 0 order by SDComponentID'
const SPEEDS_SQL = 'select ShipClassID, MaxSpeed from FCT_ShipClass where GameID = :GameID and RaceID = :RaceID'
const STRENGTHS_SQL = `select s.ShipClassID, c.ComponentTypeID as Type, max(c.ComponentValue) as Strongest, sum(p.NumComponent) as Mounted, case c.ComponentTypeID when 8 then s.PassiveSensorStrength when 41 then s.EMSensorStrength else s.ActiveSensorStrength end as Stored from FCT_ClassComponent p join FCT_ShipClass s on s.ShipClassID = p.ClassID and s.GameID = p.GameID join FCT_ShipDesignComponents c on c.SDComponentID = p.ComponentID where s.GameID = :GameID and c.ComponentTypeID in (${Object.values(SENSORS).join(', ')}) group by s.ShipClassID, c.ComponentTypeID`

const median = (list) => list[Math.floor(list.length / 2)]

// The hull a sweep is for: of the race's military classes that mount an engine, a tank, armour and one of each sensor kind, the middle one by size.
const chooseClass = (classes) => {
  const mounts = (shipClass, type) => shipClass.entries.some((row) => row.component && row.count > 0 && typeOf(row) === type)
  const known = ({ component }) => component && component.size.value !== null && component.cost !== null && component.crew !== null
  const able = classes.filter((shipClass) => shipClass.commercial === false && shipClass.entries.every(known) && [...REPLACED, ARMOUR, QUARTERS].every((type) => mounts(shipClass, type)) && shipClass.entries.filter((row) => typeOf(row) === ENGINE).length === 1)

  return median(able.sort((a, b) => a.sizeHS - b.sizeHS || a.id - b.id)) || null
}

// Shipping lines hold copies of one engine under their own names. One of each set of figures is swept.
const distinctEngines = (raceEngines, components) => {
  const byId = new Map(components.map((component) => [component.id, component]))
  const held = new Map()

  for (const engine of raceEngines) {
    const component = byId.get(engine.id)

    if (engine.obsolete || !component || ![engine.power, engine.fuelPerEph, component.size.value, component.cost, component.crew].every(Number.isFinite) || !(engine.power > 0 && engine.fuelPerEph > 0)) continue

    const figures = [component.size.value, component.cost, component.crew, engine.power, engine.fuelPerEph].join('|')

    if (!held.has(figures)) held.set(figures, engineFigures(component, engine.fuelPerEph))
  }

  return [...held.values()].sort((a, b) => a.sizeHS - b.sizeHS || a.id - b.id)
}

const loadCatalogue = async (modules, name, save, baseline) => {
  const database = await openSave(save.file)

  if (!database) {
    console.log(`SKIP  ${name}: ${save.file} is not there`)

    return null
  }

  const context = { GameID: save.game, RaceID: save.race }
  const source = await modules.data.loadComponentSource(database, context)
  const components = await modules.data.loadOwnComponents(database, context, { source })
  const classes = await modules.data.loadClassDesigns(database, context, { source })
  const raceEngines = await modules.data.loadRaceEngines(database, context)
  const [rows] = await database.query(BASELINE_SQL)
  const [speeds] = await database.query(SPEEDS_SQL, { replacements: context })
  const [strengths] = await database.query(STRENGTHS_SQL, { replacements: context })

  database.close()

  const shipClass = chooseClass(classes)

  if (!shipClass) {
    console.log(`SKIP  ${name}: no military class of the race mounts one engine design, tanks, armour, quarters and each kind of sensor`)

    return null
  }

  const ownEngine = shipClass.entries.find((row) => typeOf(row) === ENGINE)
  const tanks = components.filter((component) => component.type.id === TANK).map(tankFigures)
  const altered = baseline ? rows.filter((row) => JSON.stringify(row) !== baseline.get(row.SDComponentID)).length : null

  return {
    name,
    file: database.file,
    game: save.game,
    race: save.race,
    components,
    shipClass,
    classes,
    speeds: new Map(speeds.map((row) => [row.ShipClassID, row.MaxSpeed])),
    strengths,
    engineRates: new Map(raceEngines.map((engine) => [engine.id, engine.fuelPerEph])),
    engines: distinctEngines(raceEngines, components),
    ownEngine: { ...engineFigures(ownEngine.component, (raceEngines.find((engine) => engine.id === ownEngine.component.id) || {}).fuelPerEph), count: ownEngine.count },
    raceEngines: raceEngines.length,
    tanks,
    quarters: components.filter((component) => component.type.id === QUARTERS),
    baselineRows: rows.length,
    altered,
  }
}

const loadBaseline = async () => {
  const database = await openSave(FRESH)

  if (!database) {
    console.log(`SKIP  ${FRESH} is not there, so altered baseline rows are not counted`)

    return null
  }

  const [rows] = await database.query(BASELINE_SQL)

  database.close()

  return new Map(rows.map((row) => [row.SDComponentID, JSON.stringify(row)]))
}

const ownFit = ({ shipClass, ownEngine }) => {
  const rows = (types) => shipClass.entries.filter((row) => row.count > 0 && types.includes(typeOf(row)))
  const packageOf = (list) => ({ sizeHS: sumOf(list, ({ size }) => size.value), cost: sumOf(list, (component) => component.cost), crew: sumOf(list, (component) => component.crew), rows: list.map(({ component, count }) => ({ component, count })) })
  const tankRows = rows([TANK])
  const sensorRows = rows(Object.values(SENSORS))

  return { engine: ownEngine, count: ownEngine.count, fuel: { ...packageOf(tankRows), litres: sumOf(tankRows, ({ quantities }) => quantities.fuelLitres) }, fit: { ...packageOf(sensorRows), total: sensorRows.reduce((total, { count }) => total + count, 0) } }
}

// The figures of the class as saved, and as Part B finishes it with its own engines, tanks and sensors.
const describeCatalogue = (modules, catalogue) => {
  const { shipClass, engines, tanks, quarters, strengths, speeds } = catalogue
  const own = ownFit(catalogue)
  const out = { sizeHS: 0, cost: 0, crew: 0 }
  const layers = shipClass.armourThickness

  plainEvaluator(shipClass).evaluate(own.engine, own.count, own.fuel, own.fit, out)

  const speed = modules.rules.classSpeed({ enginePower: own.engine.power * own.count, sizeHS: out.sizeHS })
  const base = { sizeHS: out.sizeHS, cost: out.cost, crew: out.crew, speed, litres: own.fuel.litres, rangeKm: modules.rules.fullPowerRangeKm({ fuel: own.fuel.litres, enginePower: own.engine.power * own.count, fuelPerEph: own.engine.fuelPerEph, speed }), shellCost: sumOf(shipClass.entries.filter((row) => [QUARTERS, ARMOUR].includes(typeOf(row))), (component) => component.cost) }

  console.log(`${catalogue.name}: ${catalogue.file}, game ${catalogue.game}, race ${catalogue.race}`)
  console.log(`  baseline rows ${catalogue.baselineRows}, ${catalogue.altered === null ? 'not compared' : `${catalogue.altered} altered or added against the fresh 3.3 save`}; the race holds ${catalogue.components.length} components, ${catalogue.raceEngines} engines (${engines.length} distinct and current), ${tanks.length} tanks (crew ${[...new Set(tanks.map(({ crew }) => crew))].join(', ')}), ${quarters.length} quarters`)
  console.log(`  hull: ${shipClass.name}, ${fmt(base.sizeHS)} HS, ${layers} armour ${layers === 1 ? 'layer' : 'layers'}, ${shipClass.plannedDeployment} months, ${whole(base.cost)} BP, crew ${base.crew}, ${whole(speed)} km/s, ${whole(base.litres)} L, ${own.count} engines, ${own.fit.total} sensors`)

  check(`${catalogue.name}: Part A gives the saved size, BP, crew and speed for the class's own fit`, near(out.sizeHS, shipClass.sizeHS, 1e-6) && near(out.cost, shipClass.cost, 1e-6) && out.crew === shipClass.crew && speed === speeds.get(shipClass.id), `${fmt(out.sizeHS, 4)} HS, ${fmt(out.cost, 2)} BP, crew ${out.crew}, ${speed} km/s`)

  const coupled = coupledEvaluator(modules, shipClass, quarters)
  const known = coupled.evaluate(own.engine, own.count, own.fuel, own.fit, out)
  const finished = oracleFigures(shipClass, quarters, true)(own.engine, own.count, own.fuel, own.fit)

  check(`${catalogue.name}: Part B finishes the class's own fit as the independent root and packing do`, known && near(out.sizeHS, finished.sizeHS) && near(out.cost, finished.cost) && out.crew === finished.crew, `${fmt(out.sizeHS, 4)} HS, ${fmt(out.cost, 2)} BP, ${coupled.passes} updates`)

  const multiple = strengths.filter(({ Mounted }) => Mounted > 1)
  const wrong = strengths.filter(({ Strongest, Stored }) => Math.trunc(Strongest) !== Stored)

  check(`${catalogue.name}: a saved class's sensor strength is that of its strongest design, whatever the count`, wrong.length === 0, `${strengths.length} class and kind pairs, ${multiple.length} with more than one sensor`)

  return base
}

// Component types the race holds and what the shared modules can say of them.
const describeFamilies = (catalogue) => {
  const families = new Map()

  for (const component of catalogue.components) {
    const { id, key } = component.type
    const row = families.get(id) || { type: id, key, held: 0, unpriced: 0, figures: Object.keys(component.quantities) }

    row.held++
    if (component.size.family !== 'hs' || [component.size.value, component.cost, component.crew].includes(null)) row.unpriced++
    families.set(id, row)
  }

  const rows = [...families.values()]
  const silent = rows.filter(({ figures }) => !figures.length)

  console.log(`${catalogue.name}: ${rows.length} types held, ${rows.filter(({ unpriced }) => unpriced).length} with a row that lacks size in HS, BP or crew`)
  console.log(`  no figure beyond size, BP and crew: ${silent.map(({ key, type, held }) => `${key || `type ${type}`} (${held})`).join(', ')}`)

  return rows
}

// ---------- measured domains ----------

const FUEL_STEPS = 80
const COUNT_LIMIT = 40
const SENSOR_LIMIT = 5

const largeDomain = (modules, catalogue, base) => {
  const { sweepDomain } = modules.sweep
  const step = Math.max(1000, Math.round(base.litres / 20 / 1000) * 1000)
  const mounted = Object.values(SENSORS).map((type) => catalogue.shipClass.entries.find((row) => row.count > 0 && typeOf(row) === type).component)

  return buildDomain(modules, {
    engines: catalogue.engines,
    counts: sweepDomain({ kind: 'count', min: 1, max: COUNT_LIMIT, step: 1 }),
    fuel: sweepDomain({ kind: 'fuel', min: step, max: step * FUEL_STEPS, step }),
    tanks: catalogue.tanks,
    sensors: mounted.map((component) => ({ component, domain: sweepDomain({ kind: 'sensorCount', min: 1, max: SENSOR_LIMIT, step: 1 }) })),
  })
}

// `tight` rejects nearly the whole product, and the bounds see it coming. `late` caps the BP inside what the armour and quarters add, which only a finished hull shows, so Part B pays for what it rejects.
const NEEDS = [
  ['broad', (base) => ({ maxHS: base.sizeHS * 2, minSpeed: Math.floor(base.speed / 2), minRangeKm: base.rangeKm / 2, maxCost: base.cost * 3 })],
  ['tight', (base) => ({ maxHS: base.sizeHS * 1.25, minSpeed: Math.floor(base.speed * 0.9), minRangeKm: base.rangeKm * 0.9, maxCost: base.cost * 1.25 })],
  ['late', (base) => ({ maxHS: base.sizeHS * 2, minSpeed: Math.floor(base.speed / 2), minRangeKm: base.rangeKm / 2, maxCost: base.cost - base.shellCost / 2 })],
]

const smallDomain = (modules, catalogue, large, base) => {
  const { sweepDomain } = modules.sweep
  const nearest = [...catalogue.engines].sort((a, b) => Math.abs(a.sizeHS - catalogue.ownEngine.sizeHS) - Math.abs(b.sizeHS - catalogue.ownEngine.sizeHS)).slice(0, 3)
  const step = Math.max(1000, Math.round(base.litres / 4 / 1000) * 1000)

  return buildDomain(modules, {
    engines: nearest,
    counts: sweepDomain({ kind: 'count', min: 1, max: 6, step: 1 }),
    fuel: sweepDomain({ kind: 'fuel', min: step, max: step * 7, step }),
    tanks: catalogue.tanks,
    sensors: large.sensors.map(({ component }, index) => ({ component, domain: sweepDomain({ kind: 'sensorCount', min: 0, max: index === 0 ? 2 : 1, step: 1 }) })),
  })
}

const runSliceChecks = (modules, catalogue, large, base) => {
  const domain = smallDomain(modules, catalogue, large, base)
  const { shipClass, quarters } = catalogue

  for (const [part, coupled, share] of [['A', false, false], ['B', true, false], ['B, shared hulls', true, true]]) {
    const random = randomOf(4242)
    const all = enumerate(shipClass, quarters, domain, coupled)
    const needs = [NO_LIMIT, ...Array.from({ length: options.quick ? 5 : 20 }, () => cuttingNeed(all, random))]

    judge(`Part ${part}, slice of ${catalogue.name}`, needs.map((need) => compareWithOracle(modules, { shipClass, quarters, domain, need, coupled, share }, all)))
  }
}

// How many different things a set of numbers holds, by a 64-bit fingerprint of each in an open table. Two different entries among ten million share one with a chance of about 3 in a million.
const distinctCounter = (expected) => {
  const slots = 2 ** Math.ceil(Math.log2(expected * 2))
  const high = new Uint32Array(slots)
  const low = new Uint32Array(slots)
  let count = 0

  return {
    add(...values) {
      let first = 0xdeadbeef
      let second = 0x41c6ce57

      for (const value of values) {
        const scaled = Math.round(value * 1e6)
        const top = Math.floor(scaled / 4294967296)

        for (const word of [scaled >>> 0, top >>> 0]) {
          first = Math.imul(first ^ word, 2654435761)
          first ^= first >>> 15
          second = Math.imul(second ^ word, 1597334677)
          second ^= second >>> 13
        }
      }

      first = Math.imul(first ^ (first >>> 16), 2246822507) ^ Math.imul(second ^ (second >>> 13), 3266489909)
      second = Math.imul(second ^ (second >>> 16), 2246822507) ^ Math.imul(first ^ (first >>> 13), 3266489909)
      first = first >>> 0
      second = (second >>> 0) || 1

      let slot = first & (slots - 1)

      while (low[slot] !== 0 && (high[slot] !== first || low[slot] !== second)) slot = (slot + 1) & (slots - 1)

      if (low[slot] === 0) {
        high[slot] = first
        low[slot] = second
        count++
      }
    },
    get count() {
      return count
    },
  }
}

// What the raw product comes down to: different (size, BP, crew) outcomes, and different hulls before armour once each has its quarters, which is all the finished size depends on.
const countOutcomes = (catalogue, domain) => {
  const { shipClass, quarters } = catalogue
  const plain = plainEvaluator(shipClass)
  const housing = housingOracle(quarters)
  const months = shipClass.plannedDeployment
  const kept = shipClass.entries.filter((row) => row.count > 0 && !REPLACED.includes(typeOf(row)))
  const removedHS = sumOf(kept.filter((row) => [QUARTERS, ARMOUR].includes(typeOf(row))), ({ size }) => size.value)
  const berths = Math.floor(sumOf(kept.filter((row) => HANGARS.includes(typeOf(row))), ({ quantities }) => quantities.hangarHS))
  const quartersHS = new Map()
  const outcomes = distinctCounter(domain.total)
  const hulls = distinctCounter(domain.total)
  const fits = distinctCounter(domain.fits.length)
  const out = { sizeHS: 0, cost: 0, crew: 0 }

  domain.fits.forEach((fit) => fits.add(fit.sizeHS, fit.cost, fit.crew))

  for (const engine of domain.engines) {
    for (const count of domain.counts.values()) {
      for (const fuel of domain.fuels) {
        for (const fit of domain.fits) {
          plain.evaluate(engine, count, fuel, fit, out)
          outcomes.add(out.sizeHS, out.cost, out.crew)

          if (!quartersHS.has(out.crew)) quartersHS.set(out.crew, housing((out.crew + berths) * (months < 3 ? LONG_ROOT * shipClass.raceCrewDesignEfficiency : months ** (1 / 3) * shipClass.crewDesignEfficiency)).sizeHS)

          hulls.add(out.sizeHS - removedHS + quartersHS.get(out.crew))
        }
      }
    }
  }

  return { points: domain.points, sensorFits: domain.fits.length, distinctSensorFits: fits.count, outcomes: outcomes.count, bareHulls: hulls.count }
}

// The time a busy loop that allocates nothing goes without the thread: the floor under every maximum beside it.
const hostJitter = (ms) => {
  const start = performance.now()
  let last = start
  let longest = 0
  let over5 = 0
  let over50 = 0
  let reads = 0

  while (last < start + ms) {
    const now = performance.now()
    const gap = now - last

    longest = Math.max(longest, gap)
    over5 += gap > 5 ? 1 : 0
    over50 += gap > 50 ? 1 : 0
    last = now
    reads++
  }

  console.log(`  host reference, a busy loop that allocates nothing for ${fmt(ms / 1000, 0)} s: longest gap ${fmt(longest, 2)} ms, ${over5} gaps over 5 ms, ${over50} over 50 ms, ${fmt(reads / ms / 1000, 1)} M clock reads a second`)

  return { ms, longestGapMs: longest, over5, over50, readsPerMs: reads / ms }
}

// Drives a run as the page does. `elapsed` counts the time inside `advance()`. A cancel is asked for at a scheduled instant, wherever in a slice that falls, and honoured in the first turn after it, as a click is.
const driveRun = async (run, { cancelAtMs = null, baseline = null } = {}) => {
  const advances = []
  const start = performance.now()
  let peak = 0
  let latency = null

  while (run.running) {
    const begin = performance.now()

    run.advance()
    advances.push(performance.now() - begin)

    if (baseline !== null) peak = Math.max(peak, usedBytes() - baseline)
    if (!run.running) break
    await nextTask()

    if (cancelAtMs !== null && performance.now() >= start + cancelAtMs) {
      run.cancel()
      latency = performance.now() - start - cancelAtMs
    }
  }

  return { advances, elapsed: advances.reduce((total, time) => total + time, 0), latency, peak }
}

const measureRun = async (modules, label, makeSpec) => {
  const budget = { candidates: modules.search.SEARCH_BUDGET.candidates, ms: options.budgetMs }

  // One cancelled run first, so the measured one is not the one that compiles the search.
  await driveRun(classRun(modules, makeSpec(), { budget }), { cancelAtMs: 100 })

  const baseline = await settledBytes()
  const spec = makeSpec()
  const run = classRun(modules, spec, { budget })
  const { advances, elapsed, peak } = await driveRun(run, { baseline })
  const outcome = run.outcome()
  // The run and its evaluator are still held here, as a page holds them while it shows the result.
  const retained = await settledBytes() - baseline
  const { counts, result } = outcome
  const sorted = [...advances].sort((a, b) => a - b)
  const cancels = []
  let steady = balanced(run.outcome().counts)

  for (const share of CANCEL_POINTS) {
    const stopped = classRun(modules, makeSpec(), { budget })
    const { latency } = await driveRun(stopped, { cancelAtMs: elapsed * share })

    cancels.push({ share, ms: latency })
    steady = steady && balanced(stopped.outcome().counts)
  }

  const row = {
    label,
    status: outcome.status,
    termination: outcome.termination,
    total: counts.total,
    evaluated: counts.evaluated,
    pruned: counts.pruned,
    prunedBy: counts.prunedBy,
    unexplored: counts.unexplored,
    feasible: counts.feasible,
    rejected: result.rejected,
    front: spec.compare === false ? null : { status: result.front.status, reasons: result.front.reasons, members: result.front.members.length, leftOut: result.front.overflow.count },
    hulls: spec.evaluator.hulls || null,
    elapsedMs: elapsed,
    evaluatedPerSecond: counts.evaluated / elapsed * 1000,
    advance: { calls: sorted.length, medianMs: percentile(sorted, 0.5), p99Ms: percentile(sorted, 0.99), maxMs: sorted[sorted.length - 1], overBudget: sorted.filter((time) => time > modules.runs.RESPONSIVENESS.budgetMs).length },
    cancels,
    retainedBytes: retained,
    peakBytes: peak,
  }

  console.log(`  ${label}: ${row.status} (${row.termination}) in ${fmt(elapsed / 1000, 2)} s`)
  console.log(`    ${whole(row.total)} candidates: ${whole(row.evaluated)} evaluated, ${whole(row.pruned)} pruned (${Object.entries(row.prunedBy).map(([rule, count]) => `${rule} ${whole(count)}`).join(', ')}), ${whole(row.unexplored)} unexplored`)
  console.log(`    ${whole(row.feasible)} feasible; evaluated and rejected: ${Object.entries(row.rejected).map(([rule, count]) => `${rule} ${whole(count)}`).join(', ')}; ${row.front ? `front ${row.front.members} members, ${row.front.status}${row.front.leftOut ? `, ${whole(row.front.leftOut)} left out` : ''}` : 'no front kept'}${row.hulls ? `; ${whole(row.hulls)} hulls finished` : ''}`)
  console.log(`    ${whole(row.evaluatedPerSecond)} evaluated a second; advance(): ${row.advance.calls} calls, median ${fmt(row.advance.medianMs, 2)}, p99 ${fmt(row.advance.p99Ms, 2)}, max ${fmt(row.advance.maxMs, 2)} ms, ${row.advance.overBudget} over ${modules.runs.RESPONSIVENESS.budgetMs} ms`)
  console.log(`    cancel honoured after ${cancels.map(({ share, ms }) => `${ms === null ? 'the end' : `${fmt(ms, 2)} ms`} at ${share * 100}%`).join(', ')}; heap: retained ${fmt(retained / MIB, 2)} MiB after a collection, peak ${fmt(peak / MIB)} MiB`)

  check(`${label}: the counts add up to the product at the end and at every cancel`, steady && balanced(counts) && (outcome.status !== 'complete' || counts.unexplored === 0))

  return row
}

const spreadOf = (times) => {
  const sorted = [...times].sort((a, b) => a - b)

  return { mean: times.reduce((total, value) => total + value, 0) / times.length, median: percentile(sorted, 0.5), p99: percentile(sorted, 0.99), max: sorted[sorted.length - 1] }
}

// Both parts on the same candidates, drawn evenly from the whole product.
const measurePairs = (modules, catalogue, domain, needs) => {
  const { shipClass, quarters } = catalogue
  const random = randomOf(133)
  const pick = (list) => list[Math.floor(random() * list.length)]
  const counts = domain.counts.toArray()
  const sample = Array.from({ length: SAMPLE }, () => [pick(domain.engines), pick(counts), pick(domain.fuels), pick(domain.fits)])
  const plain = plainEvaluator(shipClass)
  const steady = coupledEvaluator(modules, shipClass, quarters)
  const direct = coupledEvaluator(modules, shipClass, quarters, { perPass: true })
  const sharing = coupledEvaluator(modules, shipClass, quarters, { share: true })
  const figures = oracleFigures(shipClass, quarters, true)
  const plate = shipClass.entries.find((row) => typeOf(row) === ARMOUR).component
  const out = { sizeHS: 0, cost: 0, crew: 0 }
  const again = { sizeHS: 0, cost: 0, crew: 0 }
  const updates = []
  const steadyTimes = []
  const directTimes = []
  const maintenanceTimes = []
  const verdicts = Object.fromEntries(needs.map(([name]) => [name, { both: 0, onlyPlain: 0, onlyCoupled: 0 }]))
  let worst = 0
  let worstShared = 0
  let agreed = true
  let sink = 0
  const rounds = Math.ceil(200000 / SAMPLE)

  for (const candidate of sample) {
    plain.evaluate(...candidate, out)
    steady.evaluate(...candidate, again)
  }

  let start = performance.now()

  for (let round = 0; round < rounds; round++) {
    for (const candidate of sample) {
      plain.evaluate(...candidate, out)
      sink += out.sizeHS
    }
  }

  const plainUs = (performance.now() - start) / rounds / SAMPLE * 1000

  steady.stats.updates = 0
  steady.stats.unresolved = 0
  steady.stats.mostUpdates = 0

  for (const candidate of sample) {
    start = performance.now()

    const known = steady.evaluate(...candidate, out)

    steadyTimes.push((performance.now() - start) * 1000)
    updates.push(steady.passes)

    const finished = steady.last

    start = performance.now()

    const knownAgain = direct.evaluate(...candidate, again)

    directTimes.push((performance.now() - start) * 1000)
    agreed = agreed && known === knownAgain && (!known || (out.sizeHS === again.sizeHS && out.cost === again.cost && out.crew === again.crew))

    if (!known) {
      worst = Math.max(worst, Math.abs(steady.lastHS / figures(...candidate).sizeHS - 1))
      continue
    }

    // Twice, so that the second answer comes from the kept hull.
    sharing.evaluate(...candidate, again)
    sharing.evaluate(...candidate, again)
    worstShared = Math.max(worstShared, Math.abs(out.sizeHS - again.sizeHS) / out.sizeHS, Math.abs(out.cost - again.cost) / out.cost, Math.abs(out.crew - again.crew))

    if (maintenanceTimes.length < 100) {
      start = performance.now()
      sink += modules.maintenance.classMaintenance(shipClass, finished.entries).totals.count
      maintenanceTimes.push((performance.now() - start) * 1000)
    }

    const independent = figures(...candidate)

    worst = Math.max(worst, Math.abs(out.sizeHS - independent.sizeHS) / independent.sizeHS, Math.abs(out.cost - independent.cost) / independent.cost)
    plain.evaluate(...candidate, again)

    const [engine, count, fuel] = candidate
    const judged = (figure) => {
      const speed = modules.rules.classSpeed({ enginePower: engine.power * count, sizeHS: figure.sizeHS })

      return { ...figure, speed, rangeKm: modules.rules.fullPowerRangeKm({ fuel: fuel.litres, enginePower: engine.power * count, fuelPerEph: engine.fuelPerEph, speed }) }
    }
    const [a, b] = [judged(again), judged(out)]

    for (const [name, need] of needs) {
      const [first, second] = [meets(a, need), meets(b, need)]

      if (first && second) verdicts[name].both++
      else if (first) verdicts[name].onlyPlain++
      else if (second) verdicts[name].onlyCoupled++
    }
  }

  start = performance.now()

  for (let round = 0; round < 20; round++) {
    for (const [engine, count, fuel, fit] of sample) sink += finishedHull(steady.baseHS + engine.sizeHS * count + fuel.sizeHS + fit.sizeHS, plate, shipClass.armourThickness).sizeHS
  }

  const floatUs = (performance.now() - start) / 20 / SAMPLE * 1000
  const row = { sample: SAMPLE, plainUs, coupledUs: spreadOf(steadyTimes), perPassUs: spreadOf(directTimes), updates: spreadOf(updates), unresolved: steady.stats.unresolved, reasons: steady.stats.reasons, maintenanceUs: spreadOf(maintenanceTimes), floatRootUs: floatUs, worstRelative: worst, verdicts }

  if (!Number.isFinite(sink)) throw new Error('A sampled figure is not finite')

  console.log(`  ${catalogue.name}, ${whole(SAMPLE)} candidates drawn from the product, ${shipClass.armourThickness} armour layers`)
  console.log(`    Part A ${fmt(plainUs, 3)} us a candidate; Part B ${fmt(row.coupledUs.mean, 0)} us mean, ${fmt(row.coupledUs.median, 0)} median, ${fmt(row.coupledUs.p99, 0)} p99 (${whole(row.coupledUs.mean / plainUs)} times Part A); asking classCrew on every pass ${fmt(row.perPassUs.mean, 0)} us mean`)
  console.log(`    updates a candidate: ${fmt(row.updates.mean)} mean, ${row.updates.median} median, ${row.updates.max} most; ${fmt(row.coupledUs.mean / row.updates.mean, 2)} us an update; ${row.unresolved} unresolved`)
  console.log(`    beside it: classMaintenance on the finished hull ${fmt(row.maintenanceUs.mean, 0)} us; the armour equation solved by bisection in floats ${fmt(floatUs, 2)} us, no figure off by more than ${worst.toExponential(1)} of itself`)
  needs.forEach(([name]) => console.log(`    ${name} limits: ${verdicts[name].both} meet them in both parts, ${verdicts[name].onlyPlain} only in Part A, ${verdicts[name].onlyCoupled} only in Part B`))

  check(`${catalogue.name}: asking for the crew once per candidate changes no finished figure`, agreed && steady.steady, `${SAMPLE} candidates`)
  check(`${catalogue.name}: a kept hull gives the figures of a fresh one`, worstShared < 1e-12, `${worstShared.toExponential(1)} relative at most`)
  check(`${catalogue.name}: Part B agrees with the independent root and packing on the sample`, worst < 1e-12, `${worst.toExponential(1)} relative at most, ${row.unresolved} unresolved`)

  // The same candidates under other armour, since the updates grow with the layers.
  row.layers = [1, 4, 12, 36, 96].map((layers) => {
    const evaluator = coupledEvaluator(modules, shipClass, quarters, { layers })
    const some = sample.slice(0, options.quick ? 40 : 400)
    const begin = performance.now()

    some.forEach((candidate) => evaluator.evaluate(...candidate, out))

    return { layers, us: (performance.now() - begin) / some.length * 1000, updates: evaluator.stats.updates / some.length, unresolved: evaluator.stats.unresolved }
  })
  console.log(`    by armour layers: ${row.layers.map(({ layers, us, updates: passes, unresolved }) => `${layers}: ${fmt(passes, 0)} updates, ${fmt(us, 0)} us${unresolved ? `, ${unresolved} unresolved` : ''}`).join('; ')}`)

  return row
}

const measureCatalogue = async (modules, { catalogue, base, domain }) => {
  const { shipClass, quarters } = catalogue
  const needs = NEEDS.map(([name, make]) => [name, make(base)])

  heading(`${catalogue.name}: the domain`)
  console.log(`  engines ${domain.axes.engines}; engine count ${domain.axes.counts}; fuel ${domain.axes.fuel}`)
  domain.axes.sensors.forEach((text) => console.log(`  ${text}`))

  const outcomes = countOutcomes(catalogue, domain)

  console.log(`  product ${whole(domain.total)}: ${whole(outcomes.points)} engine and fuel points times ${outcomes.sensorFits} sensor fits (${outcomes.distinctSensorFits} different in size, BP and crew)`)
  console.log(`  different (size, BP, crew) outcomes ${whole(outcomes.outcomes)}, ${fmt(100 * outcomes.outcomes / domain.total)}% of the product; different hulls before armour ${whole(outcomes.bareHulls)}, ${fmt(100 * outcomes.bareHulls / domain.total)}%`)
  needs.forEach(([name, need]) => console.log(`  ${name} limits: at most ${fmt(need.maxHS)} HS and ${whole(need.maxCost)} BP, at least ${whole(need.minSpeed)} km/s and ${whole(need.minRangeKm)} km`))

  heading(`${catalogue.name}: Part A and Part B on identical candidates`)

  const pairs = measurePairs(modules, catalogue, domain, needs)
  const runs = []

  const parts = [
    ['A, no front', 'the saved hull, feasible candidates counted and not compared', { compare: false }, () => plainEvaluator(shipClass)],
    ['A', 'the saved hull', {}, () => plainEvaluator(shipClass)],
    ['B', 'the hull finished for each candidate', {}, () => coupledEvaluator(modules, shipClass, quarters)],
    ['B, shared hulls', 'one finished hull for every candidate of one size before armour', {}, () => coupledEvaluator(modules, shipClass, quarters, { share: true })],
    ['B, shared hulls, no front', 'the same, feasible candidates counted and not compared', { compare: false }, () => coupledEvaluator(modules, shipClass, quarters, { share: true })],
  ]

  for (const [part, says, extra, evaluatorOf] of parts) {
    heading(`${catalogue.name}, Part ${part}: ${says}`)

    for (const [name, need] of needs) {
      runs.push({ part, limits: name, need, ...await measureRun(modules, `${catalogue.name}, Part ${part}, ${name}`, () => ({ classId: shipClass.id, domain, need, evaluator: evaluatorOf(), ...extra })) })
    }
  }

  // A projection, not a measurement: what Part B would take over the candidates Part A had to evaluate.
  const projected = needs.map(([name]) => {
    const { evaluated, elapsedMs, status } = runs.find((run) => run.part === 'A, no front' && run.limits === name)

    return { limits: name, evaluated, plainMs: elapsedMs, complete: status === 'complete', coupledMs: evaluated * pairs.coupledUs.mean / 1000 }
  })

  projected.forEach(({ limits, evaluated, coupledMs }) => console.log(`  projected, ${limits}: ${whole(evaluated)} candidates at the sampled Part B cost take ${fmt(coupledMs / 1000, 0)} s`))

  return { name: catalogue.name, file: catalogue.file, game: catalogue.game, race: catalogue.race, altered: catalogue.altered, shipClass: { id: shipClass.id, name: shipClass.name, layers: shipClass.armourThickness, months: shipClass.plannedDeployment, ...base }, axes: domain.axes, product: domain.total, outcomes, pairs, runs, projected }
}

// The played save holds classes with thousands of one sensor, the strongest evidence for the count rule.
const checkManyCopies = async (modules) => {
  const database = await openSave(PLAYED.file)

  if (!database) {
    console.log(`SKIP  many copies of one sensor: ${PLAYED.file} is not there`)

    return null
  }

  const [rows] = await database.query(STRENGTHS_SQL, { replacements: { GameID: PLAYED.gameId } })
  const context = { GameID: PLAYED.gameId, RaceID: PLAYED.raceId }
  const raceEngines = await modules.data.loadRaceEngines(database, context)
  const engines = distinctEngines(raceEngines, await modules.data.loadOwnComponents(database, context))

  database.close()

  console.log(`default played save: ${PLAYED.file} holds ${raceEngines.length} engines, ${engines.length} distinct and current`)

  const most = rows.reduce((best, row) => (row.Mounted > best.Mounted ? row : best))

  check('played save: a class with thousands of one sensor stores the strength of one', rows.every(({ Strongest, Stored }) => Math.trunc(Strongest) === Stored) && most.Mounted > 1000, `${whole(most.Mounted)} mounted, strength ${most.Stored}`)

  return { mounted: most.Mounted, strength: most.Stored, engines: raceEngines.length, distinctEngines: engines.length }
}

const main = async () => {
  const begin = performance.now()
  const names = { rules: 'design-rules', data: 'design-data', search: 'design-search', runs: 'search-run', sweep: 'sweep-domain', packing: 'tank-packing', pareto: 'pareto', hull: 'class-hull', crew: 'class-crew', maintenance: 'class-maintenance' }
  const loaded = await loadUtilities(Object.values(names))
  const modules = Object.fromEntries(Object.entries(names).map(([key, name]) => [key, loaded[name]]))

  console.log(`Class sweeps, ${options.quick ? 'quick' : 'full'}: Node ${process.version}, ${os.cpus()[0].model.trim()}, ${options.budgetMs} ms a run`)
  console.log('Kept rules:')
  Object.entries(PRUNES).forEach(([rule, why]) => console.log(`  ${rule}: ${why}`))
  console.log(`Tried and dropped: ${UNSOUND.join(', ')}`)

  const { cases: dropped, sensitivity } = runSyntheticChecks(modules)
  const plainHulls = runLifecycleChecks(modules)
  heading('Catalogues')
  console.log('A sensor count changes size, BP, crew and redundancy. The range is that of the design: a class takes the strength of its strongest sensor and adds nothing for a further copy.')

  const baseline = await loadBaseline()
  const subjects = []

  for (const name of ['stock', 'modded']) {
    const catalogue = await loadCatalogue(modules, name, options[name], baseline)

    if (!catalogue) continue

    const base = describeCatalogue(modules, catalogue)

    subjects.push({ catalogue, base, domain: largeDomain(modules, catalogue, base) })
  }

  const manyCopies = await checkManyCopies(modules)

  heading('What the shared modules know of each component type held')

  const families = Object.fromEntries(subjects.map(({ catalogue }) => [catalogue.name, describeFamilies(catalogue)]))

  heading('Pruning against the enumeration: slices of the saves')
  subjects.forEach(({ catalogue, base, domain }) => runSliceChecks(modules, catalogue, domain, base))
  console.log(`\nThe self-checks took ${fmt((performance.now() - begin) / 1000, 0)} s`)
  heading('Timed part')

  const jitterMs = options.quick ? 1000 : 2000
  const host = [hostJitter(jitterMs)]
  const measured = []

  for (const subject of subjects) measured.push(await measureCatalogue(modules, subject))

  heading('Host')
  host.push(hostJitter(jitterMs))

  const totalMs = performance.now() - begin

  console.log(`\nTook ${fmt(totalMs / 1000, 0)} s`)
  console.log(`${checks - failures} of ${checks} checks passed`)

  if (options.json) fs.writeFileSync(path.resolve(options.json), `${JSON.stringify({ quick: options.quick, budgetMs: options.budgetMs, node: process.version, cpu: os.cpus()[0].model.trim(), date: new Date().toISOString(), totalMs, checks, failures, dropped, sensitivity, plainHulls, manyCopies, host, families, catalogues: measured }, null, 2)}\n`)

  process.exit(failures ? 2 : 0)
}

main().catch((error) => {
  console.error(error)
  process.exit(2)
})
