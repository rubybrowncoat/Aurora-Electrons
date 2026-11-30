/*
  Checks the comparison of ordinary upkeep against overhaul at a maintenance location on the Logistics page: the clock steps of the daily draw and the two scenario runs (src/renderer/utilities/maintenance-pools.js `simulatePool` with a clock, `clockScenarios`, `switchDay`), the maintenance clock rule they step by (utilities/design-rules.js `clockStep`, the plain step of `maintenanceClock`) and the drill-down block that shows them (components/logistics/MaintenanceClock.vue).

  Run: bun scripts/check-maintenance-clock.js [--no-mutations] [--detail] [--resume] [--only=<text>[|<text>...]] [--variants=<key>[,<key>...]]

  Three parts, each with a head and planted faults (scripts/lib/suite-runner.js):
  - `pure`: constructed locations worked by hand (full ordinary support holds the age, half adds half the elapsed time, none adds all of it; a full overhaul of a one-year clock ends on day 92 after 92 days at the whole cost, half cover ends it on day 244 and lets the age grow again after, a fifth of the need holds it), and a location whose stock runs out, set against a day-by-day oracle written here: the age after, the day each overhaul ends, the MSP drawn at each rate and the day the overhaul run stops being ahead on clock age, per ship and for the location. A game time not read leaves the comparison unavailable, never an age of 0, and the draw without a clock is the draw as it was.
  - `render`: the block rendered in this process (scripts/lib/vue-render.js) for a location with runtime records built here: the figures of the summary rows and of each ship's row against the oracle; with overhauls switched off it says the comparison does not apply and shows no figure; a ship with no runtime record shows an unknown allowance, never 0.
  - `pairs`: saved pairs. The consecutive saves of the passive campaign (artifacts/passive-campaign-20261013/snapshots, a few days apart), when present: every military ship in ordinary upkeep in both saves holds its age, as full ordinary support does (SKIP, not counted, when the folder is absent). The shipped consecutive saves of one played 3.2 campaign (saves/AuroraDB-320-fetterkrolle-1 to -3, a year apart, too far apart to show one maintenance pass): no ship of the player's race in ordinary upkeep in both saves ages faster than the time that passed, the bound the rule gives with no support.
  Every planted fault must fail the checks it names by an assertion.

  Prints `N of N checks passed`; any failed check sets exit code 1, a defect of the harness 2.
*/
const fs = require('fs')
const path = require('path')
const sqlite3 = require('sqlite3')
const { runSuite } = require('./lib/suite-runner')
const { assert, boundary, subjectModule, runChecks, judged, caughtAll, notCaught } = require('./lib/fault-credit')
const { loadUtilities } = require('./lib/utilities')
const { loadPage, instantiate } = require('./lib/page-loader')
const { renderTree, treeOf, attrsOf } = require('./lib/vue-render')
const { mutating: canMutate } = require('./lib/no-mutations')

const root = path.resolve(__dirname, '..')
const POOLS_FILE = 'src/renderer/utilities/maintenance-pools.js'
const RULES_FILE = 'src/renderer/utilities/design-rules.js'
const CLOCK_FILE = 'src/renderer/components/logistics/MaintenanceClock.vue'
const PASSIVE = 'artifacts/passive-campaign-20261013/snapshots'
const PLAYED = ['saves/AuroraDB-320-fetterkrolle-1.db', 'saves/AuroraDB-320-fetterkrolle-2.db', 'saves/AuroraDB-320-fetterkrolle-3.db']
const PLAYED_GAME = 161
const DETAIL = process.argv.includes('--detail')
const YEAR = 31536000
// The game time the constructed locations start at, and a ship that asks 60 MSP a day in ordinary upkeep and 240 under overhaul (a class cost of 365 x 4 x 60).
const NOW = 100 * YEAR
const DAILY_60 = 87600
const TOLERANCE = 1e-9

const swap = (from, to) => (text) => {
  if (text.split(from).length !== 2) {
    throw new Error(`The variant must apply exactly once to the source: ${from}`)
  }

  return text.replace(from, () => to)
}

const near = (actual, expected, message, tolerance = TOLERANCE) => assert.ok(typeof actual === 'number' && Math.abs(actual - expected) <= tolerance * Math.max(1, Math.abs(expected)), `${message}: ${actual} against ${expected}`)

// ---------- constructed locations ----------

const SHIP = { ShipName: 'Ship', SystemID: 1, Xcor: 0, Ycor: 0, AssignedPopulationID: 0, ShipClassID: 1, ClassName: 'Class', Size: 2, Cost: DAILY_60, Commercial: 0, SupplyShip: 0, MinimumSupplies: 0, MaintPriority: 5, CurrentMaintSupplies: 0, MaintenanceState: 0, MothershipID: 0, Modules: 0, Bays: 0 }
const ship = (id, ageYears, changes = {}) => ({ ...SHIP, ShipID: id, ShipName: `Ship ${id}`, FleetID: id, FleetName: `Fleet ${id}`, LastOverhaul: NOW - ageYears * YEAR, ...changes })
const colony = (stock) => ({ PopulationID: 1, PopName: 'Colony 1', SystemID: 1, Xcor: 0, Ycor: 0, MaintenanceFacilities: 1, MaintenanceStockpile: stock })
const poolOf = (m, stock, ships) => m.maintenanceClusters({ colonies: [colony(stock)], ships, capacityOf: () => 1e6, racialCapacity: 50 }).clusters[0]
const rowOf = (run, id) => run.ships.find((row) => row.ShipID === id)

// Every ship's clock follows its support (a stand-in for the runtime modes: only `get` is read).
const SUPPORTED = { get: () => 'support' }

// The location whose stock runs out: ship 4 has the oldest clock and the highest id, so once every overhaul has ended it is served last; the faster overhaul draw empties the colony first.
const DRY = { stock: 6000, days: 60, ships: () => [ship(1, 0), ship(2, 0), ship(3, 0), ship(4, 0.02)] }

// A day-by-day oracle of one colony's stock drawn by the ships of a location, written apart from the module. `modes` gives a ship's clock mode by id ('support' when not given). A ship whose clock follows its support starts every ship in ordinary upkeep, or under overhaul when `overhaul`; each day it draws its day's need (a quarter of its cost a year, the whole cost under overhaul) or what the colony has left, and its age then moves by the day less the day times the share it drew, five times that under overhaul, never below 0, and an overhaul at 0 ends. Any other ship keeps the state it was saved in: in a shipyard task ('yard') its age stays as saved, with a clock set to now ('reset') it is 0, and in a military hangar ('advanced') or with a clock not known ('unknown') it has no age. Each day the ships are served by class priority, overhaul first, the oldest clock first (no age last), then by id.
const oracle = ({ ships, stock, days, overhaul, modes = {} }) => {
  const ageAt = (mode, entry) => (mode === 'unknown' || mode === 'advanced' ? null : mode === 'reset' ? 0 : (NOW - entry.LastOverhaul) / YEAR)
  const rows = ships.map((entry) => {
    const mode = modes[entry.ShipID] || 'support'

    return { id: entry.ShipID, mode, cost: entry.Cost, priority: entry.MaintPriority, age: ageAt(mode, entry), state: mode === 'support' ? (overhaul ? 2 : 0) : entry.MaintenanceState, ordinary: 0, overhaul: 0, completed: null, ages: [] }
  })
  const ageOf = (row) => (row.age === null ? -Infinity : row.age)
  let left = stock

  for (let day = 1; day <= days; day++) {
    rows.sort((a, b) => a.priority - b.priority || b.state - a.state || ageOf(b) - ageOf(a) || a.id - b.id)

    for (const row of rows) {
      const need = (row.state === 2 ? row.cost : row.cost / 4) / 365
      const take = Math.min(need, left)

      left -= take
      row[row.state === 2 ? 'overhaul' : 'ordinary'] += take
      row.age = row.mode === 'support' ? Math.max(0, row.age + (1 - (take / need) * (row.state === 2 ? 5 : 1)) / 365) : row.mode === 'reset' ? 0 : row.age
      row.ages.push(row.age)

      if (row.mode === 'support' && row.state === 2 && row.age === 0) {
        row.state = 0
        row.completed = day
      }
    }
  }

  return new Map(rows.map((row) => [row.id, row]))
}

// The first day the first series stops being below the second, after a day it was below; null when it never is or stays below.
const stopsAhead = (first, second) => {
  let below = false

  for (let index = 0; index < first.length; index++) {
    if (first[index] < second[index] - 1e-12) {
      below = true
    } else if (below) {
      return index + 1
    }
  }

  return null
}

const addedUp = (rows, days) => Array.from({ length: days }, (_, index) => [...rows.values()].reduce((total, row) => total + row.ages[index], 0))

const ordinaryCheck = {
  id: 'ordinary',
  name: 'ordinary upkeep: full support holds a two-year clock over a year, half adds half a year, no stock adds the whole year, a request above the need counts as full support, and the draw is at the ordinary rate',
  run: ({ pools: m }) => {
    const full = m.clockScenarios(poolOf(m, 1e6, [ship(1, 2)]), { days: 365, coverage: 1, gameTime: NOW, modes: SUPPORTED })

    assert.equal(full.available, true, 'the comparison of a location with ample stock is worked out')
    assert.equal(rowOf(full.ordinary, 1).ageEnd, 2, 'full ordinary support holds the age exactly')
    near(rowOf(full.ordinary, 1).drawnOrdinary, 60 * 365, 'a year of ordinary upkeep at 60 MSP a day')
    assert.equal(rowOf(full.ordinary, 1).drawnOverhaul, 0, 'and nothing at the overhaul rate')
    near(rowOf(m.clockScenarios(poolOf(m, 1e6, [ship(1, 2)]), { days: 365, coverage: 0.5, gameTime: NOW, modes: SUPPORTED }).ordinary, 1).ageEnd, 2.5, 'half the capacity adds half a year to the clock')
    near(rowOf(m.clockScenarios(poolOf(m, 0, [ship(1, 2)]), { days: 365, coverage: 1, gameTime: NOW, modes: SUPPORTED }).ordinary, 1).ageEnd, 3, 'no stock adds the whole year')
    assert.equal(rowOf(m.clockScenarios(poolOf(m, 1e6, [ship(1, 2)]), { days: 365, coverage: 1.5, gameTime: NOW, modes: SUPPORTED }).ordinary, 1).ageEnd, 2, 'a ship that draws more than its need is fully supported: its age holds, not falls or goes unknown')
  },
}

const overhaulCheck = {
  id: 'overhaul',
  name: 'overhaul: a one-year clock at full support ends on day 92 after 92 days at the whole cost and draws ordinary upkeep after; at half support it ends on day 244 and grows again by half the time after; at a fifth of its need the age holds',
  run: ({ pools: m }) => {
    const full = rowOf(m.clockScenarios(poolOf(m, 1e6, [ship(1, 1)]), { days: 365, coverage: 1, gameTime: NOW, modes: SUPPORTED }).overhaul, 1)

    assert.equal(full.completedDay, 92, 'the overhaul of a one-year clock ends on day 92 (four years of age off a year: 91.25 days)')
    assert.equal(full.ageEnd, 0, 'and the clock is at 0 after it')
    near(full.drawnOverhaul, 240 * 92, '92 days at the whole cost of 240 MSP a day')
    near(full.drawnOrdinary, 60 * 273, 'then 273 days of ordinary upkeep')

    const half = rowOf(m.clockScenarios(poolOf(m, 1e6, [ship(1, 1)]), { days: 365, coverage: 0.5, gameTime: NOW, modes: SUPPORTED }).overhaul, 1)

    assert.equal(half.completedDay, 244, 'at half support the age falls 1.5 years a year and reaches 0 on day 244')
    near(half.drawnOverhaul, 120 * 244, '244 days at half the whole cost')
    near(half.drawnOrdinary, 30 * 121, 'then 121 days at half the ordinary upkeep')
    near(half.ageEnd, 0.5 * 121 / 365, 'and the age grows by half of those 121 days')

    const fifth = rowOf(m.clockScenarios(poolOf(m, 1e6, [ship(1, 1)]), { days: 365, coverage: 0.2, gameTime: NOW, modes: SUPPORTED }).overhaul, 1)

    near(fifth.ageEnd, 1, 'an overhaul at a fifth of its need holds the age', 1e-6)
    assert.equal(fifth.completedDay, null, 'and does not end')
  },
}

const stockCheck = {
  id: 'stock',
  name: 'a location whose stock runs out: per ship and for the location, the age after each run, the day each overhaul ends, the MSP drawn at each rate and the day the overhaul run stops being ahead on clock age agree with a day-by-day oracle',
  run: ({ pools: m }) => {
    const ships = DRY.ships()
    const result = m.clockScenarios(poolOf(m, DRY.stock, ships), { days: DRY.days, coverage: 1, gameTime: NOW, modes: SUPPORTED })
    const expected = { ordinary: oracle({ ships, stock: DRY.stock, days: DRY.days, overhaul: false }), overhaul: oracle({ ships, stock: DRY.stock, days: DRY.days, overhaul: true }) }

    assert.equal(result.available, true, 'the comparison is worked out')

    for (const run of ['ordinary', 'overhaul']) {
      for (const entry of ships) {
        const seen = rowOf(result[run], entry.ShipID)
        const truth = expected[run].get(entry.ShipID)

        near(seen.ageEnd, truth.age, `${run} run, ship ${entry.ShipID}: the age after`)
        assert.equal(seen.completedDay, truth.completed, `${run} run, ship ${entry.ShipID}: the day its overhaul ends`)
        near(seen.drawnOrdinary, truth.ordinary, `${run} run, ship ${entry.ShipID}: drawn at the ordinary rate`)
        near(seen.drawnOverhaul, truth.overhaul, `${run} run, ship ${entry.ShipID}: drawn at the overhaul rate`)
      }
    }

    for (const entry of ships) {
      assert.equal(result.ships.find((row) => row.ShipID === entry.ShipID).switchDay, stopsAhead(expected.overhaul.get(entry.ShipID).ages, expected.ordinary.get(entry.ShipID).ages), `ship ${entry.ShipID}: the day the overhaul run stops being ahead`)
    }

    const location = stopsAhead(addedUp(expected.overhaul, DRY.days), addedUp(expected.ordinary, DRY.days))

    assert.ok(location !== null, `the oracle's location switches within the period (harness: ${location})`)
    assert.equal(result.switchDay, location, 'the location: the day the overhaul run stops being ahead on the ships\' clocks added up')
    assert.equal(result.completedDay, Math.max(...ships.map((entry) => expected.overhaul.get(entry.ShipID).completed)), 'the day the last overhaul ends')
  },
}

const unknownCheck = {
  id: 'unknown',
  name: 'a game time not read leaves the comparison unavailable, naming it, with no age; the draw without a clock is the draw as it was, with no clock figures',
  run: ({ pools: m }) => {
    const pool = poolOf(m, 1e6, [ship(1, 2)])
    const none = m.clockScenarios(pool, { days: 30, coverage: 1, gameTime: null })

    assert.equal(none.available, false, 'a game time not read leaves it unavailable')
    assert.deepEqual(none.missing, ['the game time'], 'and names the game time')
    assert.deepEqual([none.ordinary, none.overhaul, none.switchDay, none.completedDay], [null, null, null, null], 'with no run, no switch and no day an overhaul ends')
    assert.equal(m.clockScenarios(poolOf(m, 1e6, [ship(1, 2, { Cost: null })]), { days: 30, coverage: 1, gameTime: NOW, modes: SUPPORTED }).available, false, 'a ship of no cost leaves it unavailable too')

    const plain = m.simulatePool(pool, { days: 30, coverage: 1 })

    assert.deepEqual(Object.keys(plain.ships[0]).sort(), ['ShipID', 'drawn', 'fromColonies', 'fromOwn', 'fromSupply', 'full', 'need', 'requested', 'shortfall', 'support'], 'the draw without a clock has the figures it had')
    near(plain.totals.fromColonies, 60 * 30, 'and draws the saved state\'s upkeep')
  },
}

const locationCheck = {
  id: 'location',
  name: 'the location\'s switch day and last overhaul day count only the ships whose clock follows their support: a ship in a shipyard task stays in its saved state in the overhaul run and does not hold back the last overhaul day, a location with no such ship has none (not day 0), and while a ship\'s age is not known (no clock mode, a military hangar) both are not known',
  run: ({ pools: m }) => {
    const pool = poolOf(m, 1e6, [ship(1, 1), ship(2, 3)])
    const run = (modes) => m.clockScenarios(pool, { days: 365, coverage: 1, gameTime: NOW, modes: new Map(modes) })
    const yard = run([[1, 'support'], [2, 'yard']])

    assert.equal(yard.completedDay, 92, 'with ship 2 in a shipyard task the last overhaul is ship 1\'s, on day 92')
    assert.equal(rowOf(yard.overhaul, 2).ageEnd, 3, 'the ship in the shipyard task keeps its age of 3 under the rule')
    assert.equal(rowOf(yard.overhaul, 2).drawnOverhaul, 0, 'and stays in its saved ordinary upkeep in the overhaul run, drawing nothing at the overhaul rate')
    near(rowOf(yard.overhaul, 2).drawnOrdinary, 60 * 365, 'but its ordinary upkeep')
    assert.deepEqual(yard.unknownShips, [], 'and no clock is unknown')

    const none = run([[1, 'yard'], [2, 'reset']])

    assert.equal(none.completedDay, null, 'with no ship whose clock follows its support there is no last overhaul day')
    assert.equal(none.switchDay, null, 'and no switch day')

    const lost = run([[1, 'support']])

    assert.deepEqual(lost.unknownShips, [2], 'a ship with no clock mode is a clock not known')
    assert.equal(rowOf(lost.overhaul, 2).ageEnd, null, 'whose age after is not known')
    assert.deepEqual([lost.completedDay, lost.switchDay], [null, null], 'and the location\'s days are not known')
    assert.equal(lost.ships.find((row) => row.ShipID === 1).switchDay, yard.ships.find((row) => row.ShipID === 1).switchDay, 'while ship 1\'s own switch day stands')

    const carried = run([[1, 'support'], [2, 'advanced']])

    assert.deepEqual(carried.unknownShips, [2], 'a ship in a military hangar has no age under the rule and counts as not known')
    assert.deepEqual([carried.completedDay, carried.switchDay], [null, null], 'and the location\'s days are not known')
  },
}

const PURE_CHECKS = [ordinaryCheck, overhaulCheck, stockCheck, unknownCheck, locationCheck]

/* eslint-disable no-template-curly-in-string */
const PURE_FAULTS = [
  { name: 'the clock moves as if every ship drew its whole need', file: POOLS_FILE, module: 'maintenance-pools', change: swap('const support = full > 0 ? Math.min(1, drawn / full) : 1', 'const support = 1'), fails: ['ordinary', 'stock'] },
  { name: 'an overhaul never ends', file: POOLS_FILE, module: 'maintenance-pools', change: swap('if (overhaul && step !== null && step.completed) {', 'if (false) {'), fails: ['overhaul', 'stock'] },
  { name: 'the ships are not served again in the game\'s order every day', file: POOLS_FILE, module: 'maintenance-pools', change: swap('owners.sort(byClock)', 'owners.length'), fails: ['stock'] },
  { name: 'the switch is the day before the overhaul run stops being ahead', file: POOLS_FILE, module: 'maintenance-pools', change: swap('    } else if (ahead) {\n      return index + 1', '    } else if (ahead) {\n      return index'), fails: ['stock'] },
  { name: 'the overhaul run leaves the ships in their saved states', file: POOLS_FILE, module: 'maintenance-pools', change: swap('state: OVERHAUL_STATE, clock: gameTime', 'state: null, clock: gameTime'), fails: ['overhaul', 'stock'] },
  { name: 'the overhaul clock moves four times as fast as time', file: RULES_FILE, module: 'design-rules', change: swap('export const OVERHAUL_CLOCK_PROGRESS = 5', 'export const OVERHAUL_CLOCK_PROGRESS = 4'), fails: ['overhaul', 'stock'] },
  { name: 'the last overhaul day counts a ship in a shipyard task', file: POOLS_FILE, module: 'maintenance-pools', change: swap('stepped.every((row) => row.completedDay !== null) ? Math.max(...stepped.map((row) => row.completedDay))', 'overhaul.ships.every((row) => row.completedDay !== null) ? Math.max(...overhaul.ships.map((row) => row.completedDay))'), fails: ['location'] },
  { name: 'a clock not known left out of the location\'s days', file: POOLS_FILE, module: 'maintenance-pools', change: swap('const settled = unknownShips.length === 0', 'const settled = true'), fails: ['location'] },
  { name: 'a location with no stepped ship given a last overhaul on day 0', file: POOLS_FILE, module: 'maintenance-pools', change: swap('completedDay: settled && stepped.length > 0 &&', 'completedDay: stepped.length === 0 ? 0 : settled &&'), fails: ['location'] },
  { name: 'the share drawn not held at 1', file: POOLS_FILE, module: 'maintenance-pools', change: swap('Math.min(1, drawn / full)', 'drawn / full'), fails: ['ordinary'] },
  { name: 'a ship in a shipyard task put into overhaul', file: POOLS_FILE, module: 'maintenance-pools', change: swap('const forced = (ship) => state !== null && STEPPED_MODES.includes(modes.get(ship.ShipID))', 'const forced = () => state !== null'), fails: ['location'] },
  { name: 'a ship in a military hangar left out of the unknown ships', file: POOLS_FILE, module: 'maintenance-pools', change: swap('const unknownShips = overhaul.ships.filter((row) => !known(row))', "const unknownShips = overhaul.ships.filter((row) => modeOf(row) === 'unknown' && !known(row))"), fails: ['location'] },
  { name: 'a game time not read left unnamed', file: POOLS_FILE, module: 'maintenance-pools', change: swap("return { ...none, available: false, missing: ['the game time'] }", 'return { ...none, available: false, missing: [] }'), fails: ['unknown'] },
]
/* eslint-enable no-template-curly-in-string */

// ---------- the block, rendered in this process ----------

const envelope = (value) => ({ value, status: 'estimated', rule: 'shipRuntime.observed', inputs: { present: ['a stored figure'], missing: [] }, units: '', assumptions: [] })
// Ships 1 and 4 have records whose clock follows their support; ship 3's record says it is in a shipyard task; ship 2 has no record. Repair cost 50 MSP and a failure rate of 20% a year at a clock of one year.
const record = (id, mode = 'support') => ({ ShipID: id, maintenance: { clockMode: mode, clockReason: mode === 'support' ? '' : 'a ship in a shipyard task that is not paused is out of maintenance and failure testing', failureRate: envelope(20) }, class: { repairCost: envelope(50) }, crew: { performance: envelope(1) } })
// The clock modes the runtime records above give, for the oracle: ship 2 has no record.
const RENDER_MODES = { 2: 'unknown', 3: 'yard' }
const RUNTIME = { status: 'ok', revision: { gameTime: NOW }, ships: [record(1), record(3, 'yard'), record(4)] }

const textOf = (node) => (typeof node === 'string' ? node : node && typeof node === 'object' ? (Array.isArray(node) ? node.map(textOf).join('') : textOf(node.children)) : '')
// A figure as the block draws it (the apostrophe groups thousands); null for the unknown dash or no figure.
const figureOf = (text) => {
  const match = String(text).replace(/'/g, '').match(/-?\d+(?:\.\d+)?/)

  return match ? Number(match[0]) : null
}

const renderOf = async (text, data) => {
  const options = await loadPage('components/logistics/MaintenanceClock', { sources: { 'components/logistics/MaintenanceClock': text } })
  const vm = instantiate(options, { $store: { getters: {} }, boundary, data: { loadErrors: { runtime: null }, runtime: RUNTIME, days: DRY.days, period: 'in 60 days', ...data } })
  const { tree, errors } = renderTree(text, vm)

  if (errors.length) {
    assert.fail(`the template does not compile: ${errors.join('; ')}`)
  }

  const nodes = treeOf(tree)
  const table = nodes.find((node) => attrsOf(node)['data-clock-ships'] !== undefined)
  const shipNodes = table ? (attrsOf(table).items || []).flatMap((item) => treeOf(table.data.scopedSlots.item({ item }))) : []

  return { nodes: [...nodes, ...shipNodes], vm }
}

const cellsOf = (nodes, rowAttr, key) => {
  const row = nodes.find((node) => String(attrsOf(node)[rowAttr]) === String(key))

  return row ? Object.fromEntries(treeOf(row.children).filter((node) => attrsOf(node)['data-cell']).map((node) => [attrsOf(node)['data-cell'], textOf(node)])) : null
}

// The location the block is rendered for: as the location whose stock runs out, with ship 3 (in a shipyard task in the runtime records) at a clock of half a year, so a kept clock and a clock set to now differ.
const renderShips = () => DRY.ships().map((entry) => (entry.ShipID === 3 ? ship(3, 0.5) : entry))

const locationOf = (m, noOverhauls = false) => {
  const pool = poolOf(m, DRY.stock, renderShips())

  return { key: 'pool-colony-1', pool, rate: 1, noOverhauls }
}

const renderCheck = {
  id: 'render',
  name: 'the block draws, for each scenario, the MSP drawn of the oracle in all and at each rate, and for each ship its clock after each run, the day its overhaul ends, the day the overhaul run stops being ahead and the failure allowance at the end clock (repair cost times rate times age over 100)',
  run: async ({ pools: m, text }) => {
    const { nodes } = await renderOf(text, { location: locationOf(m) })
    const ships = renderShips()
    const expected = { ordinary: oracle({ ships, stock: DRY.stock, days: DRY.days, overhaul: false, modes: RENDER_MODES }), overhaul: oracle({ ships, stock: DRY.stock, days: DRY.days, overhaul: true, modes: RENDER_MODES }) }
    const compared = [1, 4]

    for (const run of ['ordinary', 'overhaul']) {
      const rows = cellsOf(nodes, 'data-clock-row', 'drawn')

      assert.ok(rows, 'the summary has a row of the MSP drawn')
      near(figureOf(rows[run]), [...expected[run].values()].reduce((total, row) => total + row.ordinary + row.overhaul, 0), `${run}: the MSP drawn`, 0.05 / 1000)

      for (const [key, part] of [['drawnOrdinary', 'ordinary'], ['drawnOverhaul', 'overhaul']]) {
        const split = cellsOf(nodes, 'data-clock-row', key)

        assert.ok(split, `the summary has a row of the MSP drawn at the ${part} rate`)
        near(figureOf(split[run]), [...expected[run].values()].reduce((total, row) => total + row[part], 0), `${run}: the MSP drawn at the ${part} rate`, 0.05 / 1000)
      }
    }

    for (const id of compared) {
      const cells = cellsOf(nodes, 'data-clock-ship', id)

      assert.ok(cells, `ship ${id} has a row`)
      near(figureOf(cells.ordinaryAge), expected.ordinary.get(id).age, `ship ${id}: the clock after ordinary upkeep`, 0.006)
      near(figureOf(cells.overhaulAge), expected.overhaul.get(id).age, `ship ${id}: the clock after overhaul`, 0.006)
      assert.equal(figureOf(cells.completed), expected.overhaul.get(id).completed, `ship ${id}: the day its overhaul ends`)
      assert.equal(figureOf(cells.switch), stopsAhead(expected.overhaul.get(id).ages, expected.ordinary.get(id).ages), `ship ${id}: the day the overhaul run stops being ahead`)
      near(figureOf(cells.overhaulAllowance), 50 * 20 * expected.overhaul.get(id).age / 100, `ship ${id}: the allowance at the end clock of the overhaul run`, 0.06)
    }
  },
}

const offCheck = {
  id: 'render-off',
  name: 'with overhauls switched off the block says the comparison does not apply and draws no figure',
  run: async ({ pools: m, text }) => {
    const { nodes } = await renderOf(text, { location: locationOf(m, true) })

    assert.ok(nodes.some((node) => attrsOf(node)['data-clock-state'] === 'not-applicable'), 'the block says the comparison does not apply')
    assert.ok(!nodes.some((node) => attrsOf(node)['data-clock-summary'] !== undefined || attrsOf(node)['data-clock-ships'] !== undefined), 'and draws no comparison')
  },
}

const unknownRenderCheck = {
  id: 'render-unknown',
  name: 'a ship with no runtime record shows its clocks after each run, its days and its allowances as unknown, never 0, and the location\'s allowance, mean clock age, last overhaul day and switch are unknown with it; a ship in a shipyard task keeps its clock of half a year in both runs and has no allowance',
  run: async ({ pools: m, text, unknown }) => {
    const { nodes } = await renderOf(text, { location: locationOf(m) })
    const lost = cellsOf(nodes, 'data-clock-ship', 2)

    assert.ok(lost, 'ship 2 has a row')

    for (const cell of ['ordinaryAge', 'overhaulAge', 'completed', 'switch', 'ordinaryAllowance', 'overhaulAllowance']) {
      assert.equal(lost[cell], unknown, `ship 2: ${cell} is the unknown mark, not ${lost[cell]}`)
    }

    const yard = cellsOf(nodes, 'data-clock-ship', 3)

    assert.deepEqual([figureOf(yard.ordinaryAge), figureOf(yard.overhaulAge)], [0.5, 0.5], 'a ship in a shipyard task keeps its clock of half a year in both runs, not 0')
    assert.equal(figureOf(yard.completed), null, 'and its overhaul does not end')
    assert.deepEqual([yard.ordinaryAllowance, yard.overhaulAllowance], [unknown, unknown], 'and, being out of failure testing, has no failure allowance')

    const line = nodes.find((node) => attrsOf(node)['data-clock-line'] === 'switch')

    assert.equal(line && attrsOf(line)['data-clock-switch'], 'unknown', 'the location\'s switch is not known while a ship\'s clock is not known')
    assert.equal(cellsOf(nodes, 'data-clock-row', 'completed').overhaul, unknown, 'the location\'s last overhaul day is the unknown mark while a ship\'s clock is not known')

    const allowance = cellsOf(nodes, 'data-clock-row', 'allowance')

    assert.equal(figureOf(allowance.ordinary), null, `the location's allowance is unknown, not ${allowance.ordinary}`)
    assert.equal(figureOf(cellsOf(nodes, 'data-clock-row', 'age').ordinary), null, 'the location\'s mean clock age is unknown while a ship\'s clock is')
  },
}

const RENDER_CHECKS = [renderCheck, offCheck, unknownRenderCheck]

const RENDER_FAULTS = [
  { name: 'the comparison drawn with overhauls switched off', file: CLOCK_FILE, change: swap('<rule-notice v-if="location.noOverhauls === true"', '<rule-notice v-if="false"'), fails: ['render-off'] },
  { name: 'each ship\'s clock after the overhaul run drawn from the ordinary run', file: CLOCK_FILE, change: swap('{{ years(item.overhaulAge) }}', '{{ years(item.ordinaryAge) }}'), fails: ['render'] },
  { name: 'the days of a ship whose clock is not known drawn as known', file: CLOCK_FILE, change: swap('clockKnown: ord.ageEnd !== null && ovh.ageEnd !== null,', 'clockKnown: true,'), fails: ['render-unknown'] },
  { name: 'the location\'s last overhaul day drawn while a ship\'s clock is not known', file: CLOCK_FILE, change: swap('overhaul: scenarios.unknownShips.length ? UNKNOWN_TEXT : this.dayText(scenarios.completedDay)', 'overhaul: this.dayText(scenarios.completedDay)'), fails: ['render-unknown'] },
  { name: 'the location\'s switch read as known while a ship\'s clock is not known', file: CLOCK_FILE, change: swap("return scenarios.unknownShips.length ? { kind: 'unknown', day: null } : ", 'return '), fails: ['render-unknown'] },
  { name: 'a ship in a shipyard task given a failure allowance', file: CLOCK_FILE, change: swap('if (!record || !stepped || !isKnownNumber(age)) {', 'if (!record || !isKnownNumber(age)) {'), fails: ['render-unknown'] },
  { name: 'an allowance not known drawn as 0', file: CLOCK_FILE, change: swap("return unavailable({ rule: 'shipRuntime.supplyDraw', missing: [reason || 'the ship\\'s clock after the period'], units: 'MSP a year' })", "return { value: 0, status: 'estimated', rule: 'shipRuntime.supplyDraw', inputs: { present: [], missing: [] }, units: 'MSP a year', assumptions: [] }"), fails: ['render-unknown'] },
  { name: 'the MSP drawn at the overhaul rate shown from the ordinary run', file: CLOCK_FILE, change: swap("...both((key) => this.msp(drawn(key, 'drawnOverhaul')))", "...both(() => this.msp(drawn('ordinary', 'drawnOverhaul')))"), fails: ['render'] },
]

// ---------- saved pairs ----------

const open = (file) => new Promise((resolve, reject) => {
  const raw = new sqlite3.Database(file, sqlite3.OPEN_READONLY, (error) => (error ? reject(error) : resolve(raw)))
})
const all = (raw, sql) => new Promise((resolve, reject) => raw.all(sql, (error, rows) => (error ? reject(error) : resolve(rows))))
const close = (raw) => new Promise((resolve) => raw.close(resolve))

// The ships of a game in a save, with the time of the game's last production cycle (the strategic pass that moves the clocks), by ShipID.
const savedShips = async (file, game) => {
  const raw = await open(file)

  try {
    const [cycle] = await all(raw, `select LastGrowthTime from FCT_Game where GameID = ${game}`)
    const rows = await all(raw, `select FCT_Ship.ShipID, FCT_Ship.LastOverhaul, FCT_Ship.MaintenanceState, FCT_Ship.MothershipID, FCT_ShipClass.Commercial, FCT_Race.NPR from FCT_Ship inner join FCT_ShipClass on FCT_ShipClass.ShipClassID = FCT_Ship.ShipClassID inner join FCT_Race on FCT_Race.RaceID = FCT_Ship.RaceID where FCT_Ship.GameID = ${game}`)

    return { cycle: cycle.LastGrowthTime, ships: new Map(rows.map((row) => [row.ShipID, row])) }
  } finally {
    await close(raw)
  }
}

// The ships in ordinary upkeep in both saves of a pair, not carried and of a class that is not commercial, with their age at each cycle and the time between: { elapsed, ships: [{ ShipID, before, after }] } in seconds.
const ordinaryPairs = (first, second, { player }) => ({
  elapsed: second.cycle - first.cycle,
  ships: [...first.ships.values()].filter((row) => second.ships.has(row.ShipID)).filter((row) => {
    const later = second.ships.get(row.ShipID)

    return row.MaintenanceState === 0 && later.MaintenanceState === 0 && Number(row.Commercial) === 0 && !(row.MothershipID > 0) && (!player || Number(row.NPR) === 0)
  }).map((row) => ({ ShipID: row.ShipID, before: first.cycle - row.LastOverhaul, after: second.cycle - second.ships.get(row.ShipID).LastOverhaul })),
})

const ruleAge = (rules, ageSeconds, elapsedSeconds, support) => {
  const result = rules.maintenanceClock({ mode: 'support', overhaul: false, ageYears: ageSeconds / YEAR, elapsedYears: elapsedSeconds / YEAR, support })

  assert.equal(result.status === 'unavailable', false, `the rule gives an age for a ship in ordinary upkeep of ${ageSeconds} s`)

  return result.value.ageYears * YEAR
}

const PLAYED_PAIRS = []
let PASSIVE_PAIRS = null

const readPairs = async () => {
  for (let index = 0; index + 1 < PLAYED.length; index++) {
    PLAYED_PAIRS.push({ label: `${path.basename(PLAYED[index])} to ${path.basename(PLAYED[index + 1])}`, ...ordinaryPairs(await savedShips(path.join(root, PLAYED[index]), PLAYED_GAME), await savedShips(path.join(root, PLAYED[index + 1]), PLAYED_GAME), { player: true }) })
  }

  const folder = path.join(root, PASSIVE)

  if (fs.existsSync(folder)) {
    const files = fs.readdirSync(folder).filter((name) => name.endsWith('.db')).map((name) => path.join(folder, name))
    const saves = []

    for (const file of files) {
      const raw = await open(file)
      const [game] = await all(raw, 'select GameID from FCT_Game where GameTime > 0 order by GameTime desc limit 1')

      await close(raw)
      saves.push(await savedShips(file, game.GameID))
    }

    saves.sort((a, b) => a.cycle - b.cycle)
    PASSIVE_PAIRS = saves.slice(1).map((save, index) => ({ label: `cycle ${saves[index].cycle} to ${save.cycle}`, ...ordinaryPairs(saves[index], save, { player: false }) }))
  }
}

const playedCheck = {
  id: 'pairs',
  name: 'the shipped consecutive saves of a played 3.2 campaign: no ship of the player\'s race in ordinary upkeep in both saves ages faster than the time between them, the age the rule gives with no support, and some reach that bound',
  run: ({ rules }) => {
    let atBound = 0

    for (const pair of PLAYED_PAIRS) {
      assert.ok(pair.ships.length > 0, `${pair.label}: ships in ordinary upkeep in both saves (harness)`)

      for (const entry of pair.ships) {
        const bound = ruleAge(rules, entry.before, pair.elapsed, 0)

        assert.ok(entry.after <= bound + 1, `${pair.label}, ship ${entry.ShipID}: saved age ${entry.after} s above the age the rule gives with no support, ${bound} s`)
        atBound += Math.abs(entry.after - bound) <= 1 ? 1 : 0
      }
    }

    assert.ok(atBound > 0, 'some ships of the pairs aged by the whole time between, so the bound is reached')
  },
}

const passiveCheck = {
  id: 'passive',
  name: 'the consecutive saves of the passive campaign: every military ship in ordinary upkeep in both saves holds its age, as full ordinary support does',
  run: ({ rules }) => {
    for (const pair of PASSIVE_PAIRS) {
      for (const entry of pair.ships) {
        const held = ruleAge(rules, entry.before, pair.elapsed, 1)

        assert.ok(Math.abs(entry.after - held) <= 1, `${pair.label}, ship ${entry.ShipID}: saved age ${entry.after} s against ${held} s, the age held`)
      }
    }
  },
}

const PAIR_FAULTS = [
  { name: 'a ship with no support does not age', file: RULES_FILE, module: 'design-rules', change: swap('(1 - support * (overhaul ?', '(1 - 1 * (overhaul ?'), fails: ['pairs'] },
]

// ---------- the run ----------

let checks = 0
let failures = 0

const report = (name, ok, detail = '') => {
  checks++

  if (!ok) {
    failures++
  }

  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${ok ? '' : `\n         ${detail || 'false'}`}`)
}

const reportFault = (fault, results) => {
  report(`fault caught: ${fault.name}`, caughtAll(results, { name: fault.name }), notCaught(results))

  if (DETAIL) {
    results.forEach((result) => console.log(`         ${result.id}: ${result.ok ? 'holds' : result.detail}`))
  }
}

const read = (file) => fs.readFileSync(path.join(root, file), 'utf8')

const modulesOf = async (variant) => {
  const sources = variant && variant.module ? { [variant.module]: variant.change(read(variant.file)) } : {}
  const loaded = await loadUtilities(['maintenance-pools', 'design-rules', 'math'], { sources })

  return { pools: subjectModule(loaded['maintenance-pools'], 'module'), rules: subjectModule(loaded['design-rules'], 'module'), unknown: loaded.math.UNKNOWN_TEXT }
}

const resultsOf = async (list, variant, ids) => {
  const ctx = { ...(await modulesOf(variant)), text: variant && variant.file === CLOCK_FILE ? variant.change(read(CLOCK_FILE)) : read(CLOCK_FILE) }

  return await runChecks(list.filter(({ id }) => !ids || ids.includes(id)), ctx)
}

const head = (list, what) => async () => {
  const results = await resultsOf(list, null)

  judged(results, what)
  results.forEach((result) => report(result.name, result.ok, result.detail))
}

const fault = (list) => (planted) => async () => {
  const results = await resultsOf(list, planted, planted.fails)

  judged(results, planted.name)
  reportFault(planted, results)
}

const pairsHead = async () => {
  await readPairs()
  await head([playedCheck], 'the saved pairs')()

  if (PASSIVE_PAIRS === null) {
    console.log(`SKIP  ${passiveCheck.name}: ${PASSIVE} is not in the checkout (not counted)`)
  } else {
    await head([passiveCheck], 'the passive campaign')()
  }
}

const pairsFault = (planted) => async () => {
  await readPairs()
  await fault([playedCheck])(planted)()
}

const DEADLINE = 300

const variantsOf = (mutating) => [
  { key: 'pure', name: 'the head: the clock steps and the scenario runs as they are', head: true, heading: 'The clock steps and the two scenario runs (utilities/maintenance-pools.js, utilities/design-rules.js)', deadline: DEADLINE, run: head(PURE_CHECKS, 'the modules') },
  ...(mutating ? PURE_FAULTS.map((planted, index) => ({ key: `pure-fault:${index}`, name: `fault caught: ${planted.name}`, heading: '\nplanted faults of the modules', deadline: DEADLINE, run: fault(PURE_CHECKS)(planted) })) : []),
  { key: 'render', name: 'the head: the block as it is', head: true, heading: '\nThe block of the drill-down (components/logistics/MaintenanceClock.vue), rendered in this process', deadline: DEADLINE, run: head(RENDER_CHECKS, 'the block') },
  ...(mutating ? RENDER_FAULTS.map((planted, index) => ({ key: `render-fault:${index}`, name: `fault caught: ${planted.name}`, heading: '\nplanted faults of the block', deadline: DEADLINE, run: fault(RENDER_CHECKS)(planted) })) : []),
  { key: 'pairs', name: 'the head: the saved pairs', head: true, heading: '\nSaved pairs', deadline: DEADLINE, run: pairsHead },
  ...(mutating ? PAIR_FAULTS.map((planted, index) => ({ key: `pairs-fault:${index}`, name: `fault caught: ${planted.name}`, heading: '\nplanted faults against the saved pairs', deadline: DEADLINE, run: pairsFault(planted) })) : []),
]

const main = async () => {
  const totals = await runSuite({
    script: __filename,
    inputs: PLAYED,
    variants: variantsOf(canMutate()),
    counts: () => ({ checks, failures }),
  })

  console.log(`\n${totals.checks - totals.failures} of ${totals.checks} checks passed`)
  process.exit(totals.harness.length ? 2 : totals.failures ? 1 : 0)
}

main().catch((error) => {
  console.error(error)
  process.exit(2)
})
