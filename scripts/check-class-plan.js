/*
  Checks the planned class (utilities/class-plan.js): every class of every race in LINE_SAVE_FILES against its stored figures, once as the saved class and once refitted from a blank hull with the same parts, and hand-worked edits on one save.

  bun scripts/check-class-plan.js [--timing]

  Reads the saves of saves/ read-only; one that is not there is reported as skipped. `--timing` also prints how long one evaluation of the larger classes takes. Prints `N of N class plan checks passed`; exit code 1 when a check fails.
*/
import fs from 'node:fs'
import path from 'node:path'
import { Database } from 'bun:sqlite'
import { blankPlan, briefAlternative, evaluatePlan, jumpOptions, loadPlanContext, planChanges, planEngineering, planOf, planProblems, planReactors } from '../src/renderer/utilities/class-plan'
import { addedWarnings } from '../src/renderer/utilities/class-sweeps'
import { MINERALS, recomputedComponent } from '../src/renderer/utilities/design-data'
import { blankManualRow } from '../src/renderer/utilities/manual-components'
import { emptyBrief, evaluateBrief } from '../src/renderer/utilities/mission-briefs'
import { selectionOf } from '../src/renderer/utilities/tech-scenarios'
import assert from './lib/bounded-assert'
import { LINE_SAVE_FILES, PLAYED } from './lib/fixtures'

let checks = 0
let passed = 0
const check = async (name, test) => {
  checks++
  try {
    await test()
    passed++
  } catch (error) {
    console.error(`FAIL ${name}`, error)
    process.exitCode = 1
  }
}

const near = (actual, expected, tolerance = 1e-9) => typeof actual === 'number' && Math.abs(actual - expected) <= tolerance * Math.max(1, Math.abs(expected))
const closeTo = (actual, expected, tolerance) => assert.ok(near(actual, expected, tolerance), `${actual} != ${expected}`)
const open = (file) => {
  const saved = new Database(file, { readonly: true })

  return { saved, database: { query: async (sql, { replacements = {} } = {}) => [saved.query(sql).all(Object.fromEntries(Object.entries(replacements).map(([name, value]) => [`:${name}`, value])))] } }
}

const CLASSES = 'select s.*, r.CrewDesignEfficiency as RaceEfficiency from FCT_ShipClass s inner join FCT_Race r on r.RaceID = s.RaceID and r.GameID = s.GameID'
const COMPONENT_TOTALS = `select p.ClassID, ${MINERALS.map((name) => `sum(c.${name} * p.NumComponent) as ${name}`).join(', ')}, sum(cast(round(c.HTK * p.NumComponent, 9) as integer)) as HTK, coalesce(sum(case when c.ComponentTypeID in (5, 22) then c.ComponentValue * p.NumComponent else 0 end), 0) as MagazineCapacity, coalesce(sum(case when c.ComponentTypeID in (17, 50) then cast(c.ComponentValue * p.NumComponent as integer) else 0 end), 0) as ColonistCapacity, coalesce(sum(case when c.ComponentTypeID = 27 then cast(c.ComponentValue * p.NumComponent as integer) else 0 end), 0) as TroopCapacity, coalesce(max(case when c.ComponentTypeID = 14 then cast(c.ComponentValue * p.NumComponent as integer) else 0 end), 0) as CargoShuttleStrength, coalesce(max(case when c.ComponentTypeID = 61 then cast(c.ComponentValue * p.NumComponent as integer) else 0 end), 0) as RefuellingRate from FCT_ClassComponent p inner join FCT_ShipDesignComponents c on c.SDComponentID = p.ComponentID group by p.ClassID`

const FIGURES = { Size: 'sizeHS', Cost: 'costBP', Crew: 'crew', ArmourWidth: 'armourWidth', MaxSpeed: 'speedKmS', FuelCapacity: 'fuelLitres', BaseFailureChance: 'failureRate', MaintSupplies: 'msp', ClassCrossSection: 'crossSectionHS', ClassThermal: 'thermal', ShieldStrength: 'shieldStrength', CargoCapacity: 'cargoTons', ParasiteCapacity: 'hangarHS', JumpRating: 'squadronSize' }
// The save keeps these as integers on some classes and in full on others.
const CUT_FIGURES = { EnginePower: 'enginePower', RequiredPower: 'powerDemand', ReactorPower: 'powerOutput' }

const fitQuantityDifferences = (stored, minerals) => {
  const effectiveRefuel = minerals.RefuellingRate > 0 && minerals.RefuellingRate < 20000 && stored.Size > 20 ? 0 : minerals.RefuellingRate
  const checks = [
    ['MagazineCapacity', stored.MagazineCapacity, minerals.MagazineCapacity],
    ['ColonistCapacity', stored.ColonistCapacity, minerals.ColonistCapacity],
    ['TroopCapacity', stored.TroopCapacity, minerals.TroopCapacity],
    ['CargoShuttleStrength', stored.CargoShuttleStrength, minerals.CargoShuttleStrength],
    ['RefuellingRate', stored.RefuellingRate, effectiveRefuel],
  ]

  return checks.filter(([, expected, actual]) => !near(actual, expected)).map(([name, expected, actual]) => `${name} ${expected} ${actual}`)
}

const differences = (stored, minerals, { status, missing, figures, classification, minerals: totals }) => {
  if (status !== 'resolved') return [missing.join(', ')]
  const cut = (column) => {
    const { value } = figures[CUT_FIGURES[column]]

    return near(value, stored[column]) || (typeof value === 'number' && Math.trunc(value) === stored[column])
  }

  return [
    ...Object.entries(FIGURES).filter(([column, key]) => !near(figures[key].value, stored[column])).map(([column, key]) => `${column} ${stored[column]} ${figures[key].value}`),
    ...Object.keys(CUT_FIGURES).filter((column) => !cut(column)).map((column) => `${column} ${stored[column]} ${figures[CUT_FIGURES[column]].value}`),
    ...(figures.jumpRadiusKm.value === stored.JumpDistance * 1000 ? [] : [`JumpDistance ${stored.JumpDistance}`]),
    ...(classification.commercial === Boolean(stored.Commercial) ? [] : [`Commercial ${stored.Commercial}`]),
    ...(figures.htk.value === minerals.HTK ? [] : [`HTK ${minerals.HTK} ${figures.htk.value}`]),
    ...fitQuantityDifferences(stored, minerals),
    ...MINERALS.filter((name) => !near(totals[name], minerals[name])),
  ]
}

const seen = { files: 0, classes: 0, refitted: 0, bridged: 0, otherEfficiency: 0 }

for (const file of LINE_SAVE_FILES) {
  const full = path.resolve(import.meta.dir, '..', 'saves', file)

  if (!fs.existsSync(full)) {
    console.log(`SKIP ${file} is not present`)
    continue
  }

  await check(`Every class of ${file} evaluates to its stored figures, as saved and refitted from its parts`, async () => {
    const { saved, database } = open(full)

    try {
      const stored = new Map(saved.query(CLASSES).all().map((row) => [row.ShipClassID, row]))
      const minerals = new Map(saved.query(COMPONENT_TOTALS).all().map((row) => [row.ClassID, row]))
      const failures = []
      let read = 0

      for (const { GameID, RaceID } of saved.query('select distinct GameID, RaceID from FCT_ShipClass').all()) {
        const context = await loadPlanContext(database, { GameID, RaceID })

        for (const shipClass of context.classes) {
          const row = stored.get(shipClass.id)
          const plan = planOf(shipClass)
          const evaluation = evaluatePlan(plan, context)
          const found = differences(row, minerals.get(shipClass.id), evaluation)

          read++
          assert.deepEqual(planProblems(plan), [])
          for (const key of ['sizeHS', 'speedKmS']) if (evaluation.figures[key].status !== 'confirmed') found.push(`${key} ${evaluation.figures[key].status}`)
          found.push(...Object.keys(evaluation.figures).filter((key) => evaluation.figures[key].status === 'assumed').map((key) => `${key} assumed`))
          if (found.length) failures.push([shipClass.id, 'saved', ...found])
          // A blank hull takes the efficiency of the race today, so only a class with the same one refits to the same quarters.
          if (row.CrewDesignEfficiency !== row.RaceEfficiency) {
            seen.otherEfficiency++
            continue
          }
          // The Bridge is left to the planner. A class just above 22 HS with one can settle below that without it, and then keeps it in the plan.
          const bridgeless = { ...plan, baseId: null, parts: plan.parts.filter(({ id }) => id !== 18) }
          const added = bridgeless.parts.length < plan.parts.length ? evaluatePlan(bridgeless, context) : null
          const regained = added?.entries.some(({ role }) => role === 'bridge')
          const refit = regained ? added : evaluatePlan({ ...plan, baseId: null }, context)
          const changed = differences(row, minerals.get(shipClass.id), refit)

          seen.refitted++
          if (regained) seen.bridged++
          else if (added && row.Size > 24) changed.push('no Bridge added')
          if (refit.figures.sizeHS.status !== 'assumed') changed.push('not assumed')
          if (changed.length) failures.push([shipClass.id, 'refit', ...changed])
        }
      }

      seen.files++
      seen.classes += read
      assert.ok(read > 0)
      assert.equal(read, stored.size)
      assert.deepEqual(failures, [])
    } finally {
      saved.close()
    }
  })
}

await check('The saves hold classes to refit, Bridges to add and classes of an older crew efficiency', () => {
  assert.ok(seen.files > 0)
  for (const [name, count] of Object.entries(seen)) assert.ok(count > 0 || (name === 'otherEfficiency' && seen.files < LINE_SAVE_FILES.length), name)
})

console.log(`${seen.classes} saved classes in ${seen.files} saves, ${seen.refitted} refitted from a blank hull, ${seen.bridged} of them with the Bridge added by the planner, ${seen.otherEfficiency} with an older crew efficiency than the race`)

const { saved, database } = open(path.resolve(import.meta.dir, '..', PLAYED.file))
const scope = { GameID: PLAYED.gameId, RaceID: PLAYED.raceId }
const context = await loadPlanContext(database, scope)
const finish = (run) => {
  while (run.running) run.advance()
  assert.equal(run.outcome().error, null)
  return run.outcome().result
}
const keys = ({ warnings }) => warnings.map(({ key }) => key)
const one = (sql, values = {}) => saved.query(sql).get({ ':game': scope.GameID, ':race': scope.RaceID, ...values })
const classWhere = (condition) => context.classById.get(one(`select s.ShipClassID from FCT_ShipClass s where s.GameID = :game and s.RaceID = :race and ${condition} order by s.ShipClassID limit 1`).ShipClassID)
const mounts = (type) => `exists (select 1 from FCT_ClassComponent p inner join FCT_ShipDesignComponents c on c.SDComponentID = p.ComponentID where p.ClassID = s.ShipClassID and c.ComponentTypeID in (${type}))`
const warship = classWhere(`s.Commercial = 0 and s.NoArmour = 0 and s.EnginePower > 0 and s.FuelCapacity > 0 and s.PlannedDeployment >= 6 and s.Size > 50 and s.ArmourThickness between 2 and 12 and ${mounts('31')} and ${mounts('18')} and ${mounts('15, 30, 34, 35, 36, 44, 45')} and not ${mounts('43, 58')}`)
const freighter = classWhere(`s.Commercial = 1 and s.NoArmour = 0 and s.PlannedDeployment >= 3 and s.Crew > 5 and s.EnginePower > 0 and not ${mounts('43, 58')} and not ${mounts('16')}`)
const station = classWhere('s.NoArmour = 1')
const rowsOf = (id) => saved.query('select c.*, p.NumComponent, p.ChanceToHit from FCT_ClassComponent p inner join FCT_ShipDesignComponents c on c.SDComponentID = p.ComponentID where p.ClassID = ? order by p.ChanceToHit').all(id)
const sumOf = (rows, of) => rows.reduce((sum, row) => sum + of(row) * row.NumComponent, 0)

// The size of a hull of `bare` HS under `layers` of armour of a rating, by bisection: S = bare + layers × area(S) / 4 / rating, for a sphere of S × 3 / 4π.
const settledSize = (bare, layers, rating) => {
  let low = bare
  let high = bare * 20

  for (let step = 0; step < 200; step++) {
    const middle = (low + high) / 2

    if (bare + layers * Math.PI * (middle * 0.75 / Math.PI) ** (2 / 3) / rating > middle) low = middle
    else high = middle
  }

  return low
}

await check('Two more armour layers change size, speed, range, failure rate and life as worked out from the component rows', () => {
  const plan = { ...planOf(warship), layers: warship.armourThickness + 2 }
  const { figures, status } = evaluatePlan(plan, context)
  const rows = rowsOf(warship.id)
  const plate = rows.find(({ ComponentTypeID }) => ComponentTypeID === 11)
  const others = rows.filter((row) => row !== plate)
  const engine = rows.find(({ ComponentTypeID }) => ComponentTypeID === 1)
  const bare = sumOf(others, ({ Size }) => Size)
  const size = settledSize(bare, plan.layers, plate.ComponentValue)
  const cost = sumOf(others, ({ Cost }) => Cost) + (size - bare) / plate.Size * plate.Cost
  const engineering = sumOf(rows.filter(({ ComponentTypeID }) => ComponentTypeID === 31), ({ ComponentValue }) => ComponentValue)
  const power = engine.ComponentValue * engine.NumComponent
  const speed = Math.trunc(power / size * 1000)
  const failure = size / 2 * size * 0.04 / engineering
  const supplies = Math.trunc(cost / 2 * engineering / (size * 0.04)) + Math.trunc(sumOf(rows.filter(({ ComponentTypeID }) => ComponentTypeID === 47), ({ ComponentValue }) => ComponentValue))
  // Armour takes no hit, so the saved thresholds still weigh the repairs.
  const slices = others.map((row, index) => ({ row, width: row.ChanceToHit - (index ? others[index - 1].ChanceToHit : 0) })).filter(({ row }) => !row.NoMaintFailure)
  const repair = slices.reduce((sum, { row, width }) => sum + row.Cost * width, 0) / slices.reduce((sum, { width }) => sum + width, 0)
  let years = 0
  let spent = 0

  while (spent + repair * failure * (years + 1) / 100 <= supplies) spent += repair * failure * ++years / 100

  assert.equal(status, 'resolved')
  assert.ok(size > warship.sizeHS + 1)
  closeTo(figures.sizeHS.value, size)
  closeTo(figures.costBP.value, cost)
  assert.equal(figures.speedKmS.value, speed)
  closeTo(figures.rangeKm.value, one('select FuelCapacity as fuel from FCT_ShipClass where ShipClassID = :id and :game > 0 and :race > 0', { ':id': warship.id }).fuel / (power * engine.FuelEfficiency) * speed * 3600)
  closeTo(figures.failureRate.value, failure)
  assert.equal(figures.msp.value, supplies)
  closeTo(figures.maintenanceLife.value, years + (supplies - spent) / (repair * failure * (years + 1) / 100), 0.006)
  for (const key of ['sizeHS', 'speedKmS', 'failureRate']) assert.equal(figures[key].status, 'assumed')
  console.log(`  ${warship.name}: ${plan.layers - 2} to ${plan.layers} layers, ${warship.sizeHS} to ${size} HS, ${speed} km/s, ${failure} % a year, ${figures.maintenanceLife.value} years`)
})

await check('Two months of deployment cut the crew, size the quarters for three months and make a commercial class military', () => {
  const before = evaluatePlan(planOf(freighter), context)
  const after = evaluatePlan({ ...planOf(freighter), months: 2 }, context)
  const people = sumOf(rowsOf(freighter.id), ({ Crew }) => Crew)
  const crew = Math.floor(people * (2 / 3) ** (1 / 3))
  const demand = crew * 3 ** (1 / 3) * context.race.crewDesignEfficiency

  assert.equal(before.classification.status, 'commercial')
  assert.equal(before.figures.crew.value, people)
  assert.equal(after.figures.crew.value, crew)
  closeTo(after.figures.quartersDemand.value, demand)
  assert.ok(after.figures.quartersCapacity.value >= demand && after.figures.quartersCapacity.value < demand + 5)
  assert.ok(after.figures.quartersDemand.value < before.figures.quartersDemand.value)
  assert.deepEqual(after.classification.reasons.map(({ clause, figure }) => [clause, figure]), [['deployment', 2]])
  assert.ok(after.figures.maintenanceLife.value !== null && before.figures.maintenanceLife.value === null)
})

const blank = { ...blankPlan(context), parts: [] }
const manual = (size, extra = {}) => ({ ...blankManualRow('m1'), name: 'Test part', typeId: 69, size, cost: 30, crew: 8, powerDemand: 5, military: false, ...extra })
const armour = context.armours[0].quantities.armourRating
// The HS of stock quarters for a demand of under 50 t: 10 t to 0.2 HS, then 0.1 HS for each 5 t begun. A demand under 5 t takes 0.04 HS for each 2 t begun.
const quartersHS = (tons) => (tons < 5 ? Math.ceil(tons / 2) * 0.04 : Math.floor(tons / 10) * 0.2 + Math.ceil(tons % 10 / 5) * 0.1)

await check('A blank hull with one manual part has size, BP and crew, all assumed, and no capability', () => {
  const { status, figures, classification } = evaluatePlan({ ...blank, manual: [manual(10)] }, context)
  const people = 8 * 12 ** (1 / 3) * context.race.crewDesignEfficiency
  const quarters = quartersHS(people)
  const size = settledSize(10 + quarters, 1, armour)

  assert.equal(status, 'resolved')
  closeTo(figures.sizeHS.value, size)
  closeTo(figures.costBP.value, 30 + quarters * 10 + (size - 10 - quarters) * context.armours[0].cost)
  assert.equal(figures.crew.value, 8)
  assert.equal(figures.speedKmS.value, 1)
  assert.deepEqual(['enginePower', 'fuelLitres', 'powerDemand', 'powerOutput', 'shieldStrength', 'em', 'cargoTons', 'hangarHS', 'jumpCapacityHS', 'msp'].map((key) => figures[key].value), [0, 0, 0, 0, 0, 0, 0, 0, 0, 0])
  assert.equal(figures.maintenanceLife.value, null)
  assert.equal(classification.status, 'military')
  assert.deepEqual([...new Set(Object.values(figures).map((figure) => figure.status))].sort(), ['assumed', 'estimated', 'unavailable'])
  assert.deepEqual(['sizeHS', 'costBP', 'crew'].map((key) => figures[key].status), ['assumed', 'assumed', 'assumed'])
})

await check('A manual engine gives no speed, and a part of unknown type or crew leaves the hull unresolved and named', () => {
  const engine = evaluatePlan({ ...blank, manual: [manual(10, { typeId: 1 })] }, context)

  assert.equal(engine.status, 'resolved')
  assert.deepEqual([engine.figures.enginePower.value, engine.figures.speedKmS.value, engine.figures.rangeKm.value], [null, null, null])
  for (const change of [{ typeId: null }, { crew: null }, { cost: null }]) {
    const { status, missing, figures } = evaluatePlan({ ...blank, manual: [manual(10, change)] }, context)

    assert.equal(status, 'unresolved')
    assert.ok(missing.length === 1 && missing[0].includes('Test part'), missing.join())
    assert.equal(figures.sizeHS.value, null)
  }
  assert.deepEqual(evaluatePlan({ ...blank, parts: [{ id: 999999999, count: 1 }] }, context).missing, ['component 999999999'])
  assert.equal(evaluatePlan(blank, context).status, 'unresolved')
})

const bridges = ({ entries }) => entries.filter(({ component }) => component.id === 18).map(({ count, role }) => [count, role])

await check('A hull above 22 HS gains one Bridge with its size, BP and crew. Between 20 and 22 HS it only warns', () => {
  const above = evaluatePlan({ ...blank, manual: [manual(22, { crew: 0 })] }, context)
  const between = evaluatePlan({ ...blank, manual: [manual(20, { crew: 0 })] }, context)
  const fitted = evaluatePlan({ ...blank, parts: [{ id: 18, count: 1 }], manual: [manual(22, { crew: 0 })] }, context)
  const people = 5 * 12 ** (1 / 3) * context.race.crewDesignEfficiency

  assert.deepEqual(bridges(above), [[1, 'bridge']])
  assert.equal(above.figures.crew.value, 5)
  closeTo(above.figures.sizeHS.value, settledSize(23 + quartersHS(people), 1, armour))
  assert.deepEqual(keys(above), ['bridgeAdded'])
  assert.deepEqual(bridges(fitted), [[1, 'part']])
  assert.equal(fitted.figures.sizeHS.value, above.figures.sizeHS.value)
  assert.ok(between.figures.sizeHS.value > 20 && between.figures.sizeHS.value <= 22)
  assert.deepEqual([bridges(between), keys(between)], [[], ['noBridge']])
})

const engineOf = (shipClass) => shipClass.entries.find(({ component }) => component.type.id === 1).component

await check('A structural shell leaves out an added engine and military part, keeps its figures and names both', () => {
  const plan = planOf(station)
  const reactor = warship.entries.find(({ component }) => component.type.id === 18).component
  const plain = evaluatePlan(plan, context)
  const { figures, entries, warnings } = evaluatePlan({ ...plan, layers: 3, parts: [...plan.parts, { id: engineOf(warship).id, count: 2 }, { id: reactor.id, count: 1 }] }, context)
  const warning = warnings.find(({ key }) => key === 'shellParts')

  assert.equal(reactor.flags.military, true)
  closeTo(figures.sizeHS.value, plain.figures.sizeHS.value)
  closeTo(figures.costBP.value, plain.figures.costBP.value)
  assert.deepEqual([figures.enginePower.value, figures.speedKmS.value], [0, 1])
  assert.equal(entries.length, plain.entries.length)
  assert.equal(entries.find(({ role }) => role === 'armour').component.id, 65275)
  assert.ok(warning.text.includes(engineOf(warship).name) && warning.text.includes(reactor.name))
  assert.ok(!keys(plain).includes('shellParts'))
  const cloaked = evaluatePlan({ ...plan, cloak: { mode: 'sized' } }, context)
  const undecided = evaluatePlan({ ...plan, manual: [manual(1, { military: null })] }, context)
  const driven = evaluatePlan({ ...plan, jump: { mode: 'sized', kind: 'military' } }, context)

  // No jump drive design in the saves carries the military flag, so the shell keeps one.
  assert.deepEqual([driven.entries.filter(({ role }) => role === 'jump').length, keys(driven).includes('shellParts')], [1, false])
  assert.deepEqual([keys(cloaked).includes('shellParts'), cloaked.cloak, cloaked.figures.sizeHS.value], [true, null, plain.figures.sizeHS.value])
  assert.equal(undecided.status, 'unresolved')
  assert.ok(undecided.missing.length === 1 && undecided.missing[0].includes('Test part'))
})

const synthetic = (id, typeId, quantities = {}, military = false, techTypeId = undefined) => recomputedComponent({ id: 9000000 + id, name: `Part ${id}`, typeId, sizeHS: 1, cost: 1, crew: 1, htk: 1, powerDemand: 0, minerals: {}, quantities, techTypeId, flags: { military, shippingLine: false, noMaintFailure: false, singleSystemOnly: false, shipyardRepairOnly: false } }, { source: context.source, rule: 'component.recomputed' })
const evaluateParts = (parts, extra = {}, shipOverrides = null) => {
  const ctx = { ...context, components: new Map([...context.components, ...parts.map(({ component }) => [component.id, component])]), ...(shipOverrides ? { blank: { ...context.blank, ...shipOverrides } } : {}) }

  return evaluatePlan({ ...blank, parts: parts.map(({ component, count = 1 }) => ({ id: component.id, count })), ...extra }, ctx)
}
const uncheckedKeys = ({ unchecked }) => unchecked.map(({ key }) => key)
const mounted = (...args) => ({ component: synthetic(...args) })

await check('A second engine or shield design leaves every figure that depends on a single one unknown, with a warning', () => {
  const engines = [mounted(1, 1, { enginePower: 100, thermalRating: 1, fuelPerEph: 0.5 }), mounted(2, 1, { enginePower: 50, thermalRating: 0.5, fuelPerEph: 0.1 })]
  const shields = [mounted(3, 12, { shieldStrength: 2 }), mounted(4, 12, { shieldStrength: 3 })]
  const alone = evaluateParts([engines[0], shields[0]])
  const mixed = evaluateParts([...engines, ...shields])
  const values = ({ figures }, names) => names.map((key) => figures[key].value)

  assert.deepEqual(values(alone, ['enginePower', 'burnPerHour', 'thermal', 'shieldStrength', 'em']), [100, 50, 100, 2, 60])
  assert.equal(mixed.figures.enginePower.value, 150)
  assert.equal(mixed.figures.speedKmS.value, Math.trunc(150 / mixed.figures.sizeHS.value * 1000))
  assert.deepEqual(values(mixed, ['burnPerHour', 'rangeKm', 'enduranceHours', 'thermal', 'shieldStrength', 'em']), [null, null, null, null, null, null])
  assert.deepEqual([keys(alone), keys(mixed)], [[], ['oneDesign', 'oneDesign']])
})

await check('Each warning comes with the fault and goes with its remedy', () => {
  const laser = mounted(10, 15, { rechargeRate: 0 }, true)
  const control = mounted(11, 19, {}, true)
  const launcher = mounted(12, 22, {}, true)
  const director = mounted(13, 25, {}, true)
  const cargo = mounted(14, 4, { cargoPoints: 25000 })
  const cases = [
    ['jumpCapacity', [mounted(15, 16, { jumpCapacityHS: 1, jumpSquadronSize: 3, jumpRadius: 50 })], [mounted(15, 16, { jumpCapacityHS: 10, jumpSquadronSize: 3, jumpRadius: 50 })]],
    ['cloakCapacity', [mounted(16, 46, { cloakCapacityHS: 1, cloakRating: 0.1 })], [mounted(16, 46, { cloakCapacityHS: 10, cloakRating: 0.1 })]],
    ['beamsWithoutControl', [laser], [laser, control]],
    ['controlWithoutBeams', [control], [laser, control]],
    ['launchersWithoutControl', [launcher], [launcher, director]],
    ['controlWithoutLaunchers', [director], [launcher, director]],
    ['cargoShuttles', [cargo], [cargo, mounted(18, 14, { cargoShuttleStrength: 1 })]],
    ['tractorBeams', [{ ...mounted(19, 37), count: 2 }], [mounted(19, 37)]],
  ]

  for (const [key, fault, remedy] of cases) assert.deepEqual([keys(evaluateParts(fault)), keys(evaluateParts(remedy))], [[key], []])
  const manualLaser = evaluateParts([control], { manual: [manual(1, { typeId: 15 })] })

  assert.deepEqual([keys(manualLaser), uncheckedKeys(manualLaser), manualLaser.figures.powerDemand.value], [[], ['power'], null])
  assert.ok(manualLaser.entries.some(({ role, component }) => role === 'manual' && component.name === 'Test part'))
})

await check('Missing equipment, refuelling, mixed troop bays, ordnance and tanker reserve warnings follow their exact thresholds and report uncheckable manual parts', () => {
  const shuttle = mounted(20, 14, { cargoShuttleStrength: 1 })
  const cargoBelow = mounted(21, 4, { cargoPoints: 24999 })
  const cargoAt = mounted(22, 4, { cargoPoints: 25000 })
  const colBelow = mounted(23, 17, { colonistCapacity: 9999 })
  const colAt = mounted(24, 17, { colonistCapacity: 10000 })
  const passengers = mounted(25, 50, { passengerCapacity: 25000 })
  const troopBelow = mounted(26, 27, { troopCapacity: 4999 }, false, 91)
  const troopAt = mounted(27, 27, { troopCapacity: 5000 }, false, 91)
  const troopDrop = mounted(28, 27, { troopCapacity: 5000 }, false, 170)
  const troopBoard = mounted(29, 27, { troopCapacity: 5000 }, false, 207)
  const troopStd2 = mounted(30, 27, { troopCapacity: 1000 }, false, 91)
  const smallRefuel = mounted(31, 61, { refuellingRate: 15000 })
  const stdRefuel = mounted(32, 61, { refuellingRate: 20000 })
  const magExact = mounted(33, 5, { magazineCapacity: 10 })
  const magShort = mounted(34, 5, { magazineCapacity: 9.5 })
  const launcherCap = mounted(35, 22, { magazineCapacity: 0.5 })
  const mfc = mounted(36, 25)
  const drive = mounted(37, 1, { enginePower: 100, thermalRating: 1, fuelPerEph: 0.5 })
  const spacer = mounted(38, 69)

  // Cargo, colonists (passengers excluded), and troops (no drop/boarding exemption)
  assert.deepEqual([keys(evaluateParts([cargoBelow])), keys(evaluateParts([cargoAt])), keys(evaluateParts([cargoAt, shuttle]))], [[], ['cargoShuttles'], []])
  assert.deepEqual([keys(evaluateParts([colBelow])), keys(evaluateParts([colAt])), keys(evaluateParts([colAt, shuttle])), keys(evaluateParts([passengers]))], [[], ['colonistShuttles'], [], []])
  assert.deepEqual([keys(evaluateParts([troopBelow])), keys(evaluateParts([troopAt])), keys(evaluateParts([troopAt, shuttle])), keys(evaluateParts([troopDrop])), keys(evaluateParts([troopBoard]))], [[], ['troopShuttles'], [], ['troopShuttles'], ['troopShuttles']])

  // Manual parts keep their row and emit unchecked notices instead of silently passing
  const manCargo = evaluateParts([], { manual: [manual(1, { typeId: 4, name: 'Manual Hold' })] })
  const manShuttle = evaluateParts([cargoAt], { manual: [manual(1, { typeId: 14, name: 'Manual Shuttle' })] })
  const manColonist = evaluateParts([], { manual: [manual(1, { typeId: 17, name: 'Manual Cryo' })] })
  const manTroop = evaluateParts([troopStd2], { manual: [manual(1, { typeId: 27, name: 'Manual Troop' })] })

  assert.deepEqual([keys(manCargo), uncheckedKeys(manCargo), manCargo.entries.some(({ role }) => role === 'manual')], [[], ['cargoShuttles'], true])
  assert.deepEqual([keys(manShuttle), uncheckedKeys(manShuttle)], [[], ['cargoShuttles']])
  assert.deepEqual([keys(manColonist), uncheckedKeys(manColonist)], [[], ['colonistShuttles']])
  assert.deepEqual([keys(manTroop), uncheckedKeys(manTroop)], [[], ['mixedTroopBays', 'troopShuttles']])

  // Mixed troop bays: compatible family sums, cross-family warns with names
  const sameFamily = evaluateParts([troopStd2, mounted(39, 27, { troopCapacity: 4000 }, false, 91)])

  assert.deepEqual(keys(sameFamily), ['troopShuttles'])
  for (const pair of [[troopStd2, troopDrop], [troopStd2, troopBoard], [troopDrop, troopBoard]]) {
    const res = evaluateParts([...pair, shuttle])

    assert.deepEqual(keys(res), ['mixedTroopBays'])
    assert.ok(res.warnings[0].text.includes(pair[0].component.name) && res.warnings[0].text.includes(pair[1].component.name))
  }

  // Small craft refuelling: <= 20 HS valid, > 20 HS with < 20,000 LPH warns, 2x15,000 = 30,000 and 20,000 LPH valid
  const refuelSmallHull = evaluateParts([smallRefuel, { ...spacer, count: 16 }])
  const refuelTooBig = evaluateParts([smallRefuel, { ...spacer, count: 25 }])
  const refuelDouble = evaluateParts([{ ...smallRefuel, count: 2 }, { ...spacer, count: 25 }])
  const refuelStd = evaluateParts([stdRefuel, { ...spacer, count: 25 }])
  const refuelManual = evaluateParts([{ ...spacer, count: 25 }], { manual: [manual(1, { typeId: 61, name: 'Manual Refueller' })] })

  assert.ok(refuelSmallHull.figures.sizeHS.value <= 20)
  assert.deepEqual(keys(refuelSmallHull).filter((k) => k === 'smallCraftRefuelling'), [])
  assert.ok(refuelTooBig.figures.sizeHS.value > 20)
  assert.deepEqual(keys(refuelTooBig).filter((k) => k === 'smallCraftRefuelling'), ['smallCraftRefuelling'])
  assert.deepEqual(keys(refuelDouble).filter((k) => k === 'smallCraftRefuelling'), [])
  assert.deepEqual(keys(refuelStd).filter((k) => k === 'smallCraftRefuelling'), [])
  assert.deepEqual(uncheckedKeys(refuelManual), ['smallCraftRefuelling'])
  // Same warning key across hull sizes is not treated as newly added in sweeps/packages
  assert.deepEqual(addedWarnings(evaluateParts([smallRefuel, { ...spacer, count: 28 }]), refuelTooBig), [])

  // Excess ordnance: non-decoy vs exact mag+launcher decimal sum, decoys ignored, manual/broken rows unchecked
  const ordShip = { ordnance: [{ missileId: 1, name: 'AShM', amount: 4, size: 2.5, shipDecoy: false }, { missileId: 2, name: 'Decoy', amount: 20, size: 2, shipDecoy: true }] }
  const ordBroken = { ordnance: [{ missileId: 3, name: 'Ghost Missile', amount: 2, size: null, shipDecoy: null }] }

  assert.deepEqual(keys(evaluateParts([magExact], {}, ordShip)), [])
  assert.deepEqual(keys(evaluateParts([magShort, launcherCap, mfc], {}, ordShip)), [])
  assert.deepEqual(keys(evaluateParts([magShort], {}, ordShip)), ['excessOrdnance'])
  assert.deepEqual(uncheckedKeys(evaluateParts([magShort], { manual: [manual(1, { typeId: 5, name: 'Manual Mag' })] }, ordShip)), ['excessOrdnance'])
  assert.deepEqual(uncheckedKeys(evaluateParts([magExact], {}, ordBroken)), ['excessOrdnance'])
  const pakistan = context.classById.get(76210)
  const pakistanMag = pakistan.entries.find(({ component }) => component.type.id === 5)

  assert.ok(pakistanMag, 'expected Pakistan magazine')
  const pakistanShort = evaluatePlan({ ...planOf(pakistan), parts: planOf(pakistan).parts.filter(({ id }) => id !== pakistanMag.componentId) }, context)

  assert.ok(keys(pakistanShort).includes('excessOrdnance'), 'Pakistan without magazine warns')
  assert.ok(!keys(evaluatePlan(planOf(pakistan), context)).includes('excessOrdnance'), 'Pakistan as saved is valid')

  // Real-DB checks through loadPlanContext + evaluatePlan for troop bays, small craft refueller, and tanker reserve
  const stdTroop = context.components.get(33426)
  const boardTroop = context.components.get(65454)
  const smallRefuelDb = context.components.get(97493)
  const dbMixedTroops = evaluatePlan({ ...blank, parts: [{ id: stdTroop.id, count: 1 }, { id: boardTroop.id, count: 1 }] }, context)
  const dbTroopShuttle = evaluatePlan({ ...blank, parts: [{ id: stdTroop.id, count: 5 }] }, context)
  const dbMixedManualShuttle = evaluatePlan({ ...blank, parts: [{ id: stdTroop.id, count: 4 }, { id: boardTroop.id, count: 1 }], manual: [manual(2, { typeId: 14, name: 'Manual Shuttle' })] }, context)
  const dbRefuelWarn = evaluatePlan({ ...blank, parts: [{ id: smallRefuelDb.id, count: 1 }, { id: context.fixed.find(({ type, size: { value } }) => type.id === 3 && value >= 20)?.id || engineOf(warship).id, count: 25 }] }, context)
  const dbRefuelOk = evaluatePlan({ ...blank, parts: [{ id: smallRefuelDb.id, count: 2 }, { id: context.fixed.find(({ type, size: { value } }) => type.id === 3 && value >= 20)?.id || engineOf(warship).id, count: 25 }] }, context)
  const maldives = context.classById.get(76202)
  const maldivesNoReserve = { ...context, classById: new Map([...context.classById, [76202, { ...maldives, minimumFuel: 0 }]]) }

  assert.ok(keys(dbMixedTroops).includes('mixedTroopBays'), 'real troop bays warn as mixed')
  assert.ok(keys(dbTroopShuttle).includes('troopShuttles'), '5x real troop bay warns for missing cargo shuttles')
  assert.ok(uncheckedKeys(dbMixedManualShuttle).includes('troopShuttles'), 'mixed troop bays with manual shuttle keep troopShuttles unchecked')
  assert.ok(keys(dbRefuelWarn).includes('smallCraftRefuelling'), 'real 15,000 L/h refueller warns above 20 HS')
  assert.ok(!keys(dbRefuelOk).includes('smallCraftRefuelling'), 'two real 15,000 L/h refuellers reach 30,000 L/h without warning')
  assert.ok(!keys(evaluatePlan(planOf(maldives), context)).includes('tankerNoReserve'), 'Maldives as saved has a reserve')
  assert.ok(keys(evaluatePlan(planOf(maldives), maldivesNoReserve)).includes('tankerNoReserve'), 'Maldives at minimumFuel 0 warns')

  // Tanker without reserve: FuelTanker=1 && MinimumFuel=0 && EnginePower>0 warns; engineless/non-tanker/reserve>0 valid
  assert.deepEqual(keys(evaluateParts([drive], {}, { fuelTanker: true, minimumFuel: 0 })), ['tankerNoReserve'])
  assert.deepEqual(keys(evaluateParts([drive], {}, { fuelTanker: true, minimumFuel: 1 })), [])
  assert.deepEqual(keys(evaluateParts([], {}, { fuelTanker: true, minimumFuel: 0 })), [])
  assert.deepEqual(keys(evaluateParts([drive], {}, { fuelTanker: false, minimumFuel: 0 })), [])
  assert.deepEqual(uncheckedKeys(evaluateParts([], { manual: [manual(1, { typeId: 1, name: 'Manual Drive' })] }, { fuelTanker: true, minimumFuel: 0 })), ['tankerNoReserve'])
})

await check('Blank hull and edited alternative reconcile size, BP, minerals, speed, range, signatures, power, jump and class type', () => {
  const quartersSql = saved.query('select * from FCT_ShipDesignComponents where ComponentTypeID = 2 and GameID in (0, ?) order by ComponentValue desc').all(scope.GameID)
  const bridgeSql = saved.query('select * from FCT_ShipDesignComponents where SDComponentID = 18').get()
  const raceEff = saved.query('select CrewDesignEfficiency as e from FCT_Race where RaceID = ? and GameID = ?').get(scope.RaceID, scope.GameID).e
  const rowSql = (id) => saved.query('select * from FCT_ShipDesignComponents where SDComponentID = ?').get(id)
  const fitQuarters = (demand) => {
    const offered = demand < 5 ? quartersSql : quartersSql.filter(({ Cost }) => Cost >= 1)
    let left = demand

    return offered.map((design, index) => {
      const count = index === offered.length - 1 ? Math.ceil(left / design.ComponentValue) : Math.floor(left / design.ComponentValue)

      left -= count * design.ComponentValue
      return { row: design, count }
    }).filter(({ count }) => count > 0)
  }
  // Independent SQL-only oracle for any plan whose parts are all concrete SQL component rows.
  const oracleFit = (plan, efficiency) => {
    const plate = rowSql(plan.armourId)
    const fitted = plan.parts.filter(({ count }) => count > 0).map(({ id, count }) => ({ row: rowSql(id), count }))
    const solve = (rows) => {
      const crew = Math.max(1, rows.reduce((sum, { row, count }) => sum + row.Crew * count, 0))
      const housed = [...rows, ...fitQuarters(crew * plan.months ** (1 / 3) * efficiency)]
      const bare = housed.reduce((sum, { row, count }) => sum + row.Size * count, 0)
      const sizeHS = settledSize(bare, plan.layers, plate.ComponentValue)

      return { crew, housed, bare, sizeHS }
    }
    let solved = solve(fitted)

    if (solved.sizeHS > 22 && !fitted.some(({ row }) => row.SDComponentID === 18)) solved = solve([...fitted, { row: bridgeSql, count: 1 }])
    const { crew, housed, bare, sizeHS } = solved
    const armourHS = sizeHS - bare
    const costBP = housed.reduce((sum, { row, count }) => sum + row.Cost * count, 0) + armourHS / plate.Size * plate.Cost
    const minerals = Object.fromEntries(MINERALS.map((name) => [name, housed.reduce((sum, { row, count }) => sum + (row[name] || 0) * count, 0) + armourHS / plate.Size * (plate[name] || 0)]))
    const engineRow = housed.find(({ row }) => row.ComponentTypeID === 1)?.row
    const enginePower = housed.filter(({ row }) => row.ComponentTypeID === 1).reduce((sum, { row, count }) => sum + row.ComponentValue * count, 0)
    const speedKmS = enginePower > 0 ? Math.trunc(enginePower / sizeHS * 1000) : 1
    const fuelLitres = Math.trunc(housed.filter(({ row }) => row.ComponentTypeID === 3).reduce((sum, { row, count }) => sum + row.ComponentValue * count, 0))
    const rangeKm = engineRow ? fuelLitres / (enginePower * engineRow.FuelEfficiency) * speedKmS * 3600 : 0
    const thermal = engineRow ? enginePower * engineRow.StealthRating : 0
    const em = housed.filter(({ row }) => row.ComponentTypeID === 12).reduce((sum, { row, count }) => sum + row.ComponentValue * count, 0) * 30
    const powerDemand = housed.filter(({ row }) => [15, 30, 34, 35, 36, 44, 45].includes(row.ComponentTypeID)).reduce((sum, { row, count }) => sum + row.RechargeRate * count, 0)
    const powerOutput = housed.filter(({ row }) => row.ComponentTypeID === 18).reduce((sum, { row, count }) => sum + row.ComponentValue * count, 0)
    const engHS = housed.filter(({ row }) => row.ComponentTypeID === 31).reduce((sum, { row, count }) => sum + row.ComponentValue * count, 0)
    const commercial = plan.months >= 3 && engHS >= 1 - 1e-9 && !housed.some(({ row }) => row.MilitarySystem || ([8, 24, 41].includes(row.ComponentTypeID) && row.Size > 1))
    const quartersCapacity = housed.filter(({ row }) => row.ComponentTypeID === 2).reduce((sum, { row, count }) => sum + row.ComponentValue * count, 0)

    return { sizeHS, costBP, crew, quartersCapacity, minerals, enginePower, speedKmS, fuelLitres, rangeKm, crossSectionHS: sizeHS, thermal, em, powerDemand, powerOutput, commercial }
  }
  const matchesOracle = (label, plan, efficiency) => {
    const res = evaluatePlan(plan, context)
    const exp = oracleFit(plan, efficiency)

    assert.equal(res.status, 'resolved', `${label} status`)
    closeTo(res.figures.sizeHS.value, exp.sizeHS, 1e-6)
    closeTo(res.figures.costBP.value, exp.costBP, 1e-6)
    assert.equal(res.figures.crew.value, exp.crew, `${label} crew`)
    closeTo(res.figures.quartersCapacity.value, exp.quartersCapacity, 1e-6)
    closeTo(res.figures.enginePower.value, exp.enginePower, 1e-6)
    assert.equal(res.figures.speedKmS.value, exp.speedKmS, `${label} speed`)
    assert.equal(res.figures.fuelLitres.value, exp.fuelLitres, `${label} fuel`)
    closeTo(res.figures.rangeKm.value, exp.rangeKm, 1e-6)
    closeTo(res.figures.crossSectionHS.value, exp.crossSectionHS, 1e-6)
    closeTo(res.figures.thermal.value, exp.thermal, 1e-6)
    closeTo(res.figures.em.value, exp.em, 1e-6)
    closeTo(res.figures.powerDemand.value, exp.powerDemand, 1e-6)
    closeTo(res.figures.powerOutput.value, exp.powerOutput, 1e-6)
    assert.equal(res.classification.commercial, exp.commercial, `${label} commercial`)
    for (const name of MINERALS) closeTo(res.minerals[name], exp.minerals[name], 1e-6)
    return res
  }

  const engine = engineOf(warship)
  const tank = context.fixed.find(({ type, size: { value } }) => type.id === 3 && value === 1)
  const reactor = warship.entries.find(({ component }) => component.type.id === 18).component
  const beam = warship.entries.find(({ component }) => [15, 30, 34, 35, 36, 44, 45].includes(component.type.id)).component
  const bfc = warship.entries.find(({ component }) => component.type.id === 19).component
  const chosenArmour = context.armours[0]
  const altArmour = context.armours.find(({ id }) => id !== chosenArmour.id) || chosenArmour
  const blankBase = {
    ...blank,
    armourId: chosenArmour.id,
    layers: 3,
    months: 6,
    parts: [
      { id: engine.id, count: 2 },
      { id: tank.id, count: 4 },
      { id: reactor.id, count: 1 },
      { id: beam.id, count: 1 },
      { id: bfc.id, count: 1 },
    ],
  }

  matchesOracle('blank baseline', blankBase, raceEff)
  matchesOracle('blank armour change', { ...blankBase, armourId: altArmour.id, layers: 5 }, raceEff)
  matchesOracle('blank deployment change', { ...blankBase, months: 12 }, raceEff)
  matchesOracle('blank propulsion change', { ...blankBase, parts: blankBase.parts.map((part) => (part.id === engine.id ? { ...part, count: 3 } : part)) }, raceEff)

  const blankJump = evaluatePlan({ ...blankBase, jump: { mode: 'sized', kind: 'military' } }, context)

  assert.ok(blankJump.jump && blankJump.jump.covers.value === true && blankJump.jump.accepts.value === true && blankJump.figures.jumpCapacityHS.value >= blankJump.figures.sizeHS.value)

  // Edited alternative from saved warship: change armour, deployment, and propulsion, reconciled against SQL oracle
  const warshipEff = saved.query('select CrewDesignEfficiency as e from FCT_ShipClass where ShipClassID = ?').get(warship.id).e
  const baseAlt = planOf(warship)
  const editedAlt = { ...baseAlt, layers: baseAlt.layers + 2, months: baseAlt.months === 6 ? 12 : 6, parts: baseAlt.parts.map((part) => (part.id === engine.id ? { ...part, count: part.count + 1 } : part)) }

  matchesOracle('edited warship', editedAlt, warshipEff)
  const editedAltJump = evaluatePlan({ ...editedAlt, jump: { mode: 'sized', kind: 'military' } }, context)

  assert.equal(editedAltJump.status, 'resolved')
  assert.ok(editedAltJump.jump && editedAltJump.jump.covers.value === true && editedAltJump.jump.accepts.value === true && editedAltJump.figures.jumpCapacityHS.value >= editedAltJump.figures.sizeHS.value)
  assert.equal(editedAltJump.classification.status, 'military')
})

await check('Planned engineering is the lightest package that reaches the target with every candidate settled in full', () => {
  const plan = planOf(warship)
  const maxParts = 3
  const services = context.fixed.filter(({ type, tech }) => (type.id === 31 || type.id === 47) && !tech.obsolete)
  const others = plan.parts.filter(({ id }) => ![31, 47].includes(context.components.get(id).type.id))
  const fits = []
  const visit = (from, left, picks) => {
    const evaluation = evaluatePlan({ ...plan, parts: [...others, ...picks.map(([id, count]) => ({ id, count }))] }, context)

    fits.push({ life: evaluation.figures.maintenanceLife.value ?? 0, size: Number(picks.reduce((sum, [id, count]) => sum + context.components.get(id).size.value * count, 0).toFixed(9)), cost: picks.reduce((sum, [id, count]) => sum + context.components.get(id).cost * count, 0) })
    for (let index = from; index < services.length; index++) for (let count = 1; count <= left; count++) visit(index + 1, left - count, [...picks, [services[index].id, count]])
  }

  visit(0, maxParts, [])
  const lives = fits.map(({ life }) => life).filter((life) => life > 0).sort((a, b) => a - b)
  const targetYears = lives[Math.floor(lives.length * 0.7)]
  const best = fits.filter(({ life }) => life >= targetYears).sort((a, b) => a.size - b.size || a.cost - b.cost)[0]
  const found = finish(planEngineering(plan, context, { targetYears, maxParts }))
  const beyond = finish(planEngineering(plan, context, { targetYears: 199, maxParts }))
  const cancelled = planEngineering(plan, context, { targetYears, maxParts: 8 })

  cancelled.advance(0)
  cancelled.cancel()
  assert.equal(found.outcome, 'optimal')
  assert.ok(found.life.value >= targetYears)
  closeTo(found.package.sizeHS, best.size)
  closeTo(found.package.cost, best.cost)
  assert.equal(evaluatePlan(found.plan, context).figures.maintenanceLife.value, found.life.value)
  assert.deepEqual([beyond.outcome, beyond.plan], ['infeasible', null])
  assert.equal(cancelled.outcome().status, 'cancelled')
  assert.deepEqual([finish(planEngineering(planOf(freighter), context, { targetYears: 1, maxParts })).reason, finish(planEngineering(blank, context, { targetYears: 1, maxParts })).outcome], ['commercial', 'unresolved'])
  console.log(`  ${warship.name}: ${fits.length} packages, target ${targetYears} years, ${found.package.sizeHS} HS for ${found.life.value} years`)
})

await check('A large class gets a package that reaches the target, and no mix of standard and small parts up to 1 HS lighter does', () => {
  const largest = classWhere(`s.Commercial = 0 and s.NoArmour = 0 and ${mounts('31')} and s.Size = (select max(b.Size) from FCT_ShipClass b where b.GameID = s.GameID and b.RaceID = s.RaceID and b.Commercial = 0 and b.NoArmour = 0)`)
  const [space, half, bay, small] = [1, 0.5].map((size) => context.fixed.find(({ type, size: { value } }) => type.id === 31 && value === size)).concat([1, 0.2].map((size) => context.fixed.find(({ type, size: { value } }) => type.id === 47 && value === size)))

  for (const [shipClass, targetYears, maxParts] of [[warship, 4, 40], [largest, 4, 40], [largest, 2, 60]]) {
    const plan = planOf(shipClass)
    const others = plan.parts.filter(({ id }) => ![31, 47].includes(context.components.get(id).type.id))
    const run = planEngineering(plan, context, { targetYears, maxParts })
    const { plan: next, package: found, life, outcome, reason } = finish(run)
    const lighter = []
    let tried = 0

    assert.deepEqual([outcome, reason], ['incomplete', 'largestFirst'])
    assert.ok(life.value >= targetYears && evaluatePlan(next, context).figures.maintenanceLife.value === life.value)
    assert.ok(found.picks.reduce((sum, { count }) => sum + count, 0) <= maxParts)
    for (let halves = 2; halves / 2 < found.sizeHS; halves++) {
      for (let fifths = Math.max(0, Math.ceil((found.sizeHS - 1 - halves / 2) * 5)); halves / 2 + fifths / 5 < found.sizeHS - 1e-9; fifths++) {
        const picks = [[space, Math.floor(halves / 2)], [half, halves % 2], [bay, Math.floor(fifths / 5)], [small, fifths % 5]].filter(([, count]) => count)

        tried++
        if (evaluatePlan({ ...plan, parts: [...others, ...picks.map(([{ id }, count]) => ({ id, count }))] }, context).figures.maintenanceLife.value >= targetYears) lighter.push(picks.map(([{ name }, count]) => `${count} ${name}`).join())
      }
    }
    assert.ok(tried > 20)
    assert.deepEqual(lighter, [])
    console.log(`  ${shipClass.name}: ${targetYears} years within ${maxParts} parts, ${found.sizeHS} HS, ${Math.round(run.outcome().elapsedMs)} ms, ${tried} lighter mixes tried`)
  }
  assert.equal(finish(planEngineering(planOf(freighter), context, { targetYears: 1, maxParts: 40 })).reason, 'commercial')
  const beyond = finish(planEngineering(planOf(largest), context, { targetYears: 199, maxParts: 10 }))

  assert.deepEqual([beyond.outcome, beyond.reason, beyond.plan], ['incomplete', 'largestFirst', null])
})

await check('A search is named by its technology choice, and reading a running one evaluates nothing', () => {
  let reads = 0
  const watched = {
    ...context,
    get classById() {
      reads++
      return context.classById
    },
  }
  const options = { targetYears: 4, maxParts: 40 }
  const run = planEngineering(planOf(warship), watched, options)

  while (run.running && !run.outcome().result?.plan) run.advance(0)
  const before = reads
  const { result } = run.outcome()

  assert.ok(run.running && result.plan && before > 0)
  assert.equal(reads, before)
  assert.ok(planEngineering(planOf(warship), context, options).descriptor.id !== planEngineering(planOf(warship), { ...context, selection: { 8: { techId: 1 } } }, options).descriptor.id)
})

await check('Planned reactors cover the recharge of the weapons SQL gives, and taking them all off warns', () => {
  const plan = planOf(warship)
  const without = { ...plan, parts: plan.parts.filter(({ id }) => context.components.get(id).type.id !== 18) }
  const demand = sumOf(rowsOf(warship.id).filter(({ ComponentTypeID }) => [15, 30, 34, 35, 36, 44, 45].includes(ComponentTypeID)), ({ RechargeRate }) => RechargeRate)
  const { plan: next, evaluation } = finish(planReactors(without, context))

  assert.ok(demand > 0 && keys(evaluatePlan(without, context)).includes('power'))
  closeTo(evaluation.figures.powerDemand.value, demand)
  assert.ok(evaluation.figures.powerOutput.value >= demand && !keys(evaluation).includes('power'))
  assert.deepEqual(planProblems(next), [])
})

await check('A new jump drive is sized for the hull that carries it, and the options agree with the plan', () => {
  const plan = { ...planOf(freighter), jump: { mode: 'sized', kind: 'commercial' } }
  const { figures, entries, jump } = evaluatePlan(plan, context)
  const { self, saved: own } = jumpOptions(planOf(freighter), context)

  assert.equal(entries.filter(({ component }) => component.type.id === 16).length, 1)
  assert.equal(entries.find(({ component }) => component.type.id === 16).role, 'jump')
  assert.ok(figures.jumpCapacityHS.value >= figures.sizeHS.value && figures.sizeHS.value > freighter.sizeHS)
  assert.deepEqual([jump.component.type.id, jump.covers.value, jump.accepts.value], [16, true, true])
  closeTo(self.commercial.figures.hullHS.value, figures.sizeHS.value)
  assert.equal(own === null, !freighter.entries.some(({ component }) => component.type.id === 16))
  assert.equal(engineOf(warship).flags.military, true)
  assert.equal(evaluatePlan({ ...planOf(warship), jump: plan.jump }, context).jump.accepts.value, false)
  assert.ok(keys(evaluatePlan({ ...planOf(warship), jump: plan.jump }, context)).includes('jumpKind'))
  assert.ok(!keys(evaluatePlan(plan, context)).includes('jumpKind'))
})

await check('A jump drive level still to be researched is named on every figure of the hull, and mixed engines leave the drive undecided', () => {
  const plan = { ...planOf(freighter), jump: { mode: 'sized', kind: 'commercial' } }
  const { next } = context.techs.lines[8]
  const { figures, status } = evaluatePlan(plan, { ...context, selection: selectionOf({}, { 8: { techId: next.id, name: next.name, source: 'scenario' } }) })
  const naval = { ...plan, parts: [...plan.parts, { id: engineOf(warship).id, count: 1 }] }

  assert.equal(status, 'resolved')
  assert.deepEqual(Object.entries(figures).filter(([, figure]) => !figure.assumptions.some((text) => text.includes(next.name)) || figure.status === 'confirmed').map(([key]) => key), [])
  assert.ok(figures.sizeHS.value < evaluatePlan(plan, context).figures.sizeHS.value)
  assert.equal(evaluatePlan(naval, context).jump.accepts.value, null)
})

await check('A plan reports its own faults and its changes from the base', () => {
  const plan = planOf(warship)
  const [part, ...rest] = plan.parts
  const edited = { ...plan, layers: plan.layers + 1, parts: [{ ...part, count: part.count + 1 }, ...rest.slice(1)] }

  assert.deepEqual(planChanges(edited, plan, context).map(({ key, component, from, to }) => [key, component?.id, from, to]), [['part', part.id, part.count, part.count + 1], ['part', rest[0].id, rest[0].count, 0], ['layers', undefined, plan.layers, plan.layers + 1]])
  assert.deepEqual([planChanges(plan, plan, context), planProblems(edited), planProblems({ ...blank, manual: [manual(1)] })], [[], [], []])
  for (const change of [{ name: '' }, { layers: 0 }, { months: 0 }, { parts: [part, part] }, { manual: [manual(1, { typeId: 2 })] }, { jump: { mode: 'sized' } }, { extra: 1 }]) assert.equal(planProblems({ ...plan, ...change }).length, 1)
})

await check('A brief judges the plan, with endurance at the cruise power it names', () => {
  const evaluation = evaluatePlan(planOf(warship), context)
  const base = emptyBrief('Test')
  const judge = (requirements) => evaluateBrief({ ...base, cruiseShare: 0.5, requirements: { ...base.requirements, ...requirements } }, [briefAlternative('a', 'A', evaluation)]).alternatives[0].verdict
  const { FuelCapacity: fuel } = one('select FuelCapacity from FCT_ShipClass where ShipClassID = :id and :game > 0 and :race > 0', { ':id': warship.id })
  const engine = rowsOf(warship.id).find(({ ComponentTypeID }) => ComponentTypeID === 1)
  const days = fuel / (engine.ComponentValue * engine.NumComponent * engine.FuelEfficiency) / 0.5 / 24

  assert.equal(judge({ classification: 'military', minEnduranceDays: days * 0.999, maxSizeHS: warship.sizeHS + 0.01 }), 'meets')
  assert.equal(judge({ minEnduranceDays: days * 1.001 }), 'fails')
})

if (process.argv.includes('--timing')) {
  const larger = [...context.classes].sort((a, b) => b.entries.length - a.entries.length).slice(0, 3)

  for (const shipClass of larger) {
    const plan = planOf(shipClass)

    for (const [label, tried] of [['saved', plan], ['edited', { ...plan, layers: plan.layers + 1 }]]) {
      for (let round = 0; round < 200; round++) evaluatePlan(tried, context)
      const started = performance.now()

      for (let round = 0; round < 200; round++) evaluatePlan(tried, context)
      console.log(`  ${shipClass.name}, ${shipClass.entries.length} rows, ${label}: ${((performance.now() - started) / 200).toFixed(2)} ms`)
    }
  }
}

saved.close()
console.log(`${passed} of ${checks} class plan checks passed`)
