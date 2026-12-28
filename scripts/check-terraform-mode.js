/*
  Checks the plan mode of the terraforming planner (AE-070-02): Best, the default, chooses the plan that leaves the lowest final whole-orbit colony cost, then holds the most people (`bodyCapacity` of colonies.js), then needs the least work; Fastest the plan that leaves the same lowest cost, then takes the least terraforming time at the colony's capacity, then holds the most people (src/renderer/utilities/terraforming.js, colonization.js, terraform-limits.js, components/planner/BodyDetail.vue and pages/habitability.vue).

  The statements:
  - `best` and `fastest`: Tau Cephei A I of saves/AuroraDB-320-thexruler.db (game 161, race 909, body 2485971, the Human species 878), a tide-locked planet with a 94.79 % liquid ocean. Best drains the ocean to 75 % with oxygen at 0.3 atm and about 0.241 atm of Frigusium, free to colonise, holding 1,180.5 M before and 5,666.2 M after; Fastest sets the same oxygen and about 0.24 atm of Frigusium, drains nothing and keeps the ocean at 94.8 %, free to colonise, with less work and a time from the capacity, not a minimum. The figures are held against a working of the game's climate, capacity and work rules from the save's own rows, with no call of the code under test.
  - `same plan`: bodies whose best and fastest plans are the same show the same plan in both modes (planted bodies, and every body of the save whose Best plan drains nothing).
  - `never costlier`: over every body of the save for every species of the race, the two modes leave the same colony cost and outcome, and Best's plan is never shown to take less time than Fastest's at the race's capacity (the times worked here from the work and the time basis: a plan that drains nothing takes its work over the capacity, a drain at least that).
  - `time order`: the ranking of two plans by their measures (cost, people, work, stated time) under each mode, on hand-made measures: Fastest takes a drain over a plan whose time is the terraformers' estimate only when the drain's minimum is shorter, never at an equal or unknown minimum.
  - `agreement`: the ranking (`assessBodies`, `rankBodies`), the plan state of the row, the header and the stage table of the body detail read the plan of the selected mode.
  - `toggle`: the body detail shows the Best or Fastest toggle only for a body whose two plans differ (Tau Cephei A I, where switching gives the other plan), and none for a body whose two plans are the same.
  - `switch`: the page assesses by its plan mode, so a switch of it re-ranks from the loaded reads without reading the save again; the toggle beside the blueprint emits the mode, the page keeps it, and the mode is a planner setting kept per campaign.

  Each planted fault (a copy of one source with one change, loaded in place of it) must fail the checks it names by a wrong value. Prints `N of N checks passed`; a check that fails, a fault that no named check catches and a fault whose anchor does not match each set exit code 1. `--no-mutations` skips the faults. The checks that read the save are skipped, with their faults, when the save is absent.

  bun scripts/check-terraform-mode.js [--no-mutations]
*/
const fs = require('fs')
const path = require('path')
const compiler = require('vue/compiler-sfc')
const { Database } = require('bun:sqlite')
const { assert, subjectModule, runChecks, judged, caughtAll } = require('./lib/fault-credit')
const { loadUtilities } = require('./lib/utilities')
const { loadModules, loadPage, instantiate } = require('./lib/page-loader')
const { plantedPatch } = require('./lib/mutant-source')
const { mutating, refusePlanting } = require('./lib/no-mutations')

const root = path.resolve(__dirname, '..')
const rendererDirectory = path.join(root, 'src', 'renderer')
const FILES = {
  terraforming: path.join(rendererDirectory, 'utilities', 'terraforming.js'),
  colonization: path.join(rendererDirectory, 'utilities', 'colonization.js'),
  vue: path.join(rendererDirectory, 'components', 'planner', 'BodyDetail.vue'),
  page: path.join(rendererDirectory, 'pages', 'habitability.vue'),
}
const ORIGINALS = Object.fromEntries(Object.entries(FILES).map(([name, file]) => [name, fs.readFileSync(file, 'utf8').replace(/\r\n/g, '\n')]))
const PERSISTED_VIEW = fs.readFileSync(path.join(rendererDirectory, 'mixins', 'persisted-view.js'), 'utf8').replace(/\r\n/g, '\n')

const GROUP_BY = 'export default (list, key) => list.reduce((groups, item) => { (groups[item[key]] = groups[item[key]] || []).push(item); return groups }, {})'
const STUBS = {
  dayjs: 'const dayjs = () => ({}); dayjs.extend = () => {}; export default dayjs',
  'dayjs/plugin/utc.js': 'export default {}',
  romanum: 'export default { toNumeral: String }',
  vue: 'export default { component: () => undefined }',
  'lodash/groupBy': GROUP_BY,
}
const MODULES = {
  'components/navigation/section-style': 'export const sectionStyle = () => ({})',
  'utilities/appearance': 'export const activeAppearance = () => ({}); export const toneColor = () => \'#000000\'',
}

// The body of the request, read from the save it was named on.
const REPORTED = Object.freeze({ file: 'saves/AuroraDB-320-thexruler.db', gameId: 161, raceId: 909, bodyId: 2485971, speciesId: 878 })
const OXYGEN_ID = 10
const VAPOUR_ID = 5
const COOLING_ID = 22
const POINTS = ['current', 'periapsis', 'apoapsis']
// The game's units: four times its pi of 3.1416 times the radius squared over the Earth's 511,187,128 is a body's surface in Earths, and an Earth holds 12,000 M people at a density of 1.
const EARTH_SURFACE = 511187128
const EARTH_PEOPLE = 12000

const close = (actual, expected, tolerance, name) => assert.ok(Math.abs(actual - expected) < tolerance, `${name}: ${actual} != ${expected}`)
const round = (value, places) => Math.round(value * 10 ** places) / 10 ** places

// The people a body holds by the game's capacity rule: its surface in Earths times 12,000 M times the species' density, times (100 - water) / 25 above 75 % of water (1 % at least), over 5 on a tide-locked planet (a moon is exempt).
const peopleOf = ({ Radius, TidalLock, BodyClass }, density, extent) => 4 * 3.1416 * Radius ** 2 / EARTH_SURFACE * EARTH_PEOPLE * density * (extent > 75 ? Math.max((100 - extent) / 25, 0.01) : 1) / (TidalLock && BodyClass !== 2 ? 5 : 1)

// The game's climate at `distance` AU from the star, from stored rows alone: 255 / sqrt(distance / sqrt(luminosity)) (4 K at least), blended toward the same at the orbital distance by the dampening (min(0.5, pressure / 10) + min(0.3, water / 100 * 0.3)) * min(1, 1 / sqrt(year / 8760)), times min(3, 1 + pressure / 10 + warming gas) times the albedo over min(3, 1 + dust / 20000 + cooling gas).
const climateAt = ({ body, luminosity, pressure, warming, cooling, extent }, distance) => {
  const equilibrium = (at) => Math.max(255 / Math.sqrt(at / Math.sqrt(luminosity)), 4)
  const dampening = body.Eccentricity > 0 && (pressure > 0 || extent > 0) ? (Math.min(0.5, pressure / 10) + Math.min(0.3, extent / 100 * 0.3)) * Math.min(1, 1 / Math.sqrt(body.Year / 8760)) : 0

  return (equilibrium(distance) * (1 - dampening) + equilibrium(body.OrbitalDistance) * dampening) * Math.min(3, 1 + pressure / 10 + warming) * body.Albedo / Math.min(3, 1 + body.DustLevel / 20000 + cooling)
}

const memo = (make) => {
  let made = null

  return () => made || (made = make())
}

const shim = (database) => ({ query: async (sql) => [database.query(sql).all()] })

// What the save holds for the oracle (its rows, read here by SQL) and for the planner (its own loaders' rows), read once.
const saved = memo(async () => {
  const file = path.join(root, REPORTED.file)

  if (!fs.existsSync(file)) {
    return null
  }

  const database = new Database(file, { readonly: true })

  try {
    const data = (await loadUtilities(['colonization-data'], { stubs: STUBS }))['colonization-data']
    const source = shim(database)
    const context = { GameID: REPORTED.gameId, RaceID: REPORTED.raceId }
    const bodies = await data.loadBodies(source, context)
    const species = await data.loadSpecies(source, context)
    const rules = await data.loadRaceRules(source, context)
    const gases = await data.loadGases(source)
    const stored = database.query('select Radius, Gravity, HydroExt, HydroID, Albedo, AtmosPress, DustLevel, OrbitalDistance, DistanceToParent, Eccentricity, Year, SurfaceTemp, StarID, TidalLock, BodyClass from FCT_SystemBody where SystemBodyID = ?').get(REPORTED.bodyId)
    const { Luminosity: luminosity } = database.query('select Luminosity from FCT_Star where StarID = ?').get(stored.StarID)
    const table = new Map(database.query('select GasID, FreezingPoint, GHGas, AntiGHGas from DIM_Gases').all().map((row) => [row.GasID, row]))
    const held = new Map(database.query('select AtmosGasID, GasAtm from FCT_AtmosphericGas where SystemBodyID = ?').all(REPORTED.bodyId).map((row) => [row.AtmosGasID, row.GasAtm]))
    const kind = database.query('select BreatheID, Oxygen, OxyDev, PressMax, Temperature, TempDev, PopulationDensityModifier from FCT_Species where SpeciesID = ?').get(REPORTED.speciesId)

    return { bodies, species, rules, gases, oracle: { stored, luminosity, table, held, kind } }
  } finally {
    database.close()
  }
})

// The modules under test, loaded from `text` (the sources as they are, or with one fault planted).
const worldOf = (text) => {
  // The terraforming module with its ranking of plan measures made reachable, so that `time order` reads it on hand-made measures.
  const sources = { terraforming: `${text.terraforming}\nexport { rankMeasures }`, colonization: text.colonization }
  const modules = memo(async () => {
    const loaded = await loadUtilities(['habitability', 'terraforming', 'terraform-limits', 'colonization', 'colonization-states', 'colonies'], { stubs: STUBS, sources })

    return { h: subjectModule(loaded.habitability), t: subjectModule(loaded.terraforming), l: subjectModule(loaded['terraform-limits']), z: subjectModule(loaded.colonization) }
  })
  const pageSources = { 'utilities/terraforming': text.terraforming, 'utilities/colonization': text.colonization }
  const detail = memo(() => loadPage('components/planner/BodyDetail', { stubs: STUBS, modules: MODULES, sources: { ...pageSources, 'components/planner/BodyDetail': text.vue } }))
  const page = memo(async () => {
    const loaded = await loadModules(['pages/habitability', 'utilities/query-cache'], { stubs: STUBS, modules: { ...MODULES, 'mixins/persisted-view': `${PERSISTED_VIEW}\nglobalThis.__terraformModeViews = declaredViews\n// ${Math.random()}\n` }, sources: { ...pageSources, 'pages/habitability': text.page } })

    return { options: loaded['pages/habitability'].default, cache: loaded['utilities/query-cache'], declared: globalThis.__terraformModeViews() }
  })

  return { text, modules, detail, page }
}

// The reported body and species as the planner reads them, with the information of a gas by its id.
const reported = async (w) => {
  const save = await saved()
  const { h } = await w.modules()
  const body = save.bodies.find((candidate) => candidate.SystemBodyID === REPORTED.bodyId)
  const row = save.species.find((candidate) => candidate.SpeciesID === REPORTED.speciesId)
  const info = (id) => save.gases.find((gas) => gas.GasID === id)

  return { save, body, row, species: h.speciesLimits(row), skill: save.rules.ColonizationSkill, info }
}

// The plan's atmosphere from the saved rows: a step sets the figure of its gas.
const atmosphereAfter = (held, plan) => {
  const after = new Map(held)

  plan.steps.forEach((step) => (step.set > 0 ? after.set(step.gasId, step.set) : after.delete(step.gasId)))

  return after
}

// The climate of an atmosphere (gas id to atm) under `extent` % of water at the three priced points, by the oracle.
const climateOf = ({ stored, luminosity, table }, amounts, extent) => {
  const sum = (keep) => [...amounts].reduce((total, [id, atm]) => total + (keep(table.get(id)) ? atm : 0), 0)
  const state = { body: stored, luminosity, pressure: sum(() => true), warming: sum((gas) => gas.GHGas), cooling: sum((gas) => gas.AntiGHGas), extent }

  return { pressure: state.pressure, current: climateAt(state, stored.DistanceToParent), periapsis: climateAt(state, stored.OrbitalDistance * (1 - stored.Eccentricity)), apoapsis: climateAt(state, stored.OrbitalDistance * (1 + stored.Eccentricity)) }
}

// The work of a plan by the game's rule: each step's change of its gas from the saved rows, and a drain at 1 atm for each 40 % of the surface, over the body's surface in Earths.
const workOf = ({ stored, held }, after, plan) => plan.steps.reduce((total, step) => total + Math.abs((after.get(step.gasId) || 0) - (held.get(step.gasId) || 0)) + step.drained / 40, 0) * 4 * 3.1416 * stored.Radius ** 2 / EARTH_SURFACE

const ZERO = { current: 0, periapsis: 0, apoapsis: 0 }

// ---- The checks -------------------------------------------------------------------------------------------------------------
const checks = []
const check = (id, name, run) => checks.push({ id, name, run })
const SKIP = new Set()

check('best', 'Best on Tau Cephei A I: the drain to 75 % with oxygen 0.3 and about 0.241 atm of Frigusium, free to colonise, 1,180.5 M before and 5,666.2 M after, held against the game\'s rules from the save\'s rows', async (w) => {
  const { save, body, species, skill, info } = await reported(w)
  const { t } = await w.modules()
  const { stored, held, kind } = save.oracle
  const assessment = t.assessTerraforming(body, species, skill, info, t.PLAN_MODE.BEST)
  const { plan } = assessment
  const after = atmosphereAfter(held, plan)
  const drained = plan.steps.reduce((total, step) => total + step.drained, 0)

  assert.equal(assessment.outcome, 'yes', 'Best leaves the body free to colonise')
  assert.deepEqual(assessment.after.raws, ZERO, 'nothing costs after the Best plan')
  close(drained, stored.HydroExt - 75, 1e-9, 'Best drains the ocean above 75 %')
  assert.equal(assessment.timeBasis, t.TIME_BASIS.MINIMUM, 'a drain has a minimum time')
  close(after.get(OXYGEN_ID), kind.Oxygen + kind.OxyDev, 1e-9, 'the oxygen is set to the species\' upper limit, 0.3 atm')
  assert.equal(round(after.get(COOLING_ID), 3), 0.241, `about 0.241 atm of Frigusium: ${after.get(COOLING_ID)}`)
  close(plan.work, workOf(save.oracle, after, plan), 1e-9, 'the work is the change of each gas and the drain at 1 atm for each 40 %')

  const before = peopleOf(stored, kind.PopulationDensityModifier, stored.HydroExt)
  const end = peopleOf(stored, kind.PopulationDensityModifier, 75)
  const [{ byspecies: [entry] }] = await (await w.modules()).z.assessBodies([body], [save.species.find((row) => row.SpeciesID === REPORTED.speciesId)], save.rules, info, t.PLAN_MODE.BEST)

  assert.equal(round(before, 1), 1180.5, `the body holds 1,180.5 M as saved: ${before}`)
  assert.equal(round(end, 1), 5666.2, `and 5,666.2 M with 75 % of water: ${end}`)
  close(entry.capacityNow, before, 1e-6, 'the planner holds the saved capacity')
  close(entry.capacityAfter, end, 1e-6, 'and the Best plan\'s capacity')
})

check('fastest', 'Fastest on Tau Cephei A I: oxygen 0.3 and about 0.24 atm of Frigusium with no drain, free to colonise, the ocean kept at 94.8 %, less work than Best and a time from the capacity, held against the game\'s rules from the save\'s rows', async (w) => {
  const { save, body, species, skill, info } = await reported(w)
  const { t } = await w.modules()
  const { stored, held, kind } = save.oracle
  const best = t.assessTerraforming(body, species, skill, info, t.PLAN_MODE.BEST)
  const assessment = t.assessTerraforming(body, species, skill, info, t.PLAN_MODE.FASTEST)
  const { plan } = assessment
  const after = atmosphereAfter(held, plan)
  const range = { minimum: kind.Temperature - kind.TempDev, maximum: kind.Temperature + kind.TempDev }

  assert.equal(assessment.outcome, 'yes', 'Fastest leaves the body free to colonise')
  assert.deepEqual(assessment.after.raws, ZERO, 'nothing costs after the Fastest plan')
  assert.deepEqual(plan.steps.map((step) => step.drained), plan.steps.map(() => 0), 'Fastest drains nothing')
  assert.equal(assessment.timeBasis, t.TIME_BASIS.CAPACITY, 'its time is the capacity\'s, not a minimum')
  close(plan.target.hydroExt, stored.HydroExt, 1e-9, 'the ocean stays as saved')
  assert.equal(round(plan.target.hydroExt, 1), 94.8, 'at 94.8 %')
  close(after.get(OXYGEN_ID), kind.Oxygen + kind.OxyDev, 1e-9, 'the oxygen is set to the species\' upper limit, 0.3 atm')
  assert.equal(round(after.get(COOLING_ID), 2), 0.24, `about 0.24 atm of Frigusium: ${after.get(COOLING_ID)}`)

  // The end state by the oracle: the vapour is the humidity of the liquid ocean held under the end pressure, and the whole orbit lies in the species' range with the ocean liquid.
  const planned = climateOf(save.oracle, after, stored.HydroExt)

  close(after.get(VAPOUR_ID), planned.pressure * stored.HydroExt / 100 * 0.01, 1e-8, 'the vapour is the humidity of the ocean held')
  POINTS.forEach((point) => assert.ok(planned[point] > range.minimum && planned[point] < range.maximum && planned[point] > 273.15 && planned[point] < 373.15, `the end temperature at ${point}, ${planned[point]} K, is in ${range.minimum} to ${range.maximum} K and liquid`))
  assert.ok(planned.pressure <= kind.PressMax, 'under the species\' pressure limit')
  close(plan.work, workOf(save.oracle, after, plan), 1e-9, 'the work is the change of each gas')
  assert.ok(plan.work < best.plan.work, `Fastest needs less work than Best: ${plan.work} against ${best.plan.work}`)
  assert.equal(round(peopleOf(stored, kind.PopulationDensityModifier, plan.target.hydroExt), 1), 1180.5, 'the ocean kept holds the saved 1,180.5 M')
})

// A planted world: a species that lives between 258 and 318 K, breathes its gas between 0.1 and 0.3 atm and bears 4 atm, and a planet whose climate is the game's (base temperature times 1 + pressure / 10 + greenhouse gas, albedo 1).
const GAS_ROWS = {
  3: { AtmosGasName: 'Methane', FreezingPoint: 91, GHGas: 1, AntiGHGas: 0 },
  5: { AtmosGasName: 'Water Vapour', FreezingPoint: 0, GHGas: 0, AntiGHGas: 0 },
  7: { AtmosGasName: 'Nitrogen', FreezingPoint: 63, GHGas: 0, AntiGHGas: 0 },
  10: { AtmosGasName: 'Oxygen', FreezingPoint: 54, GHGas: 0, AntiGHGas: 0 },
  20: { AtmosGasName: 'Aestusium', FreezingPoint: 0, GHGas: 1, AntiGHGas: 0 },
  22: { AtmosGasName: 'Frigusium', FreezingPoint: 0, GHGas: 0, AntiGHGas: 1 },
}
const DANGER = { DangerousOxygen: 0, DangerousPPMOxygen: 0, DangerousMethane: 0, DangerousPPMMethane: 0, DangerousSulphur: 0, DangerousPPMSulphur: 0, DangerousAmmonia: 0, DangerousPPMAmmonia: 0 }
const plantedInfo = (id) => (GAS_ROWS[id] ? { GasID: id, Name: GAS_ROWS[id].AtmosGasName, ...GAS_ROWS[id], ...DANGER } : null)
const gas = (id, atm, share) => ({ AtmosGasID: id, ...GAS_ROWS[id], ...DANGER, GasAtm: atm, AtmosGasPercentage: share, FrozenOut: 0 })
const speciesRow = (BreatheID) => ({ IdealTemperature: 288, TemperatureDeviation: 30, IdealBreathePressure: 0.2, BreathePressureDeviation: 0.1, IdealGravity: 1, GravityDeviation: 0.5, MaximumPressure: 4, BreatheID, PopulationDensityModifier: 1 })
const planet = (extra) => ({ BodyClass: 1, BodyTypeID: 1, FixedBody: 0, TidalLock: 0, Radius: 6371, Gravity: 1, BaseTemp: 255, Albedo: 1, StarLuminosity: 1, DustLevel: 0, Eccentricity: 0, OrbitalDistance: 1, Year: 8760, DistanceToParent: 1, ...extra })
// A warm oxygen planet with a 60 % ocean: no drain is asked for, so one plan serves both modes. A methane planet with a 50 % ocean: the drain clears the cost the water sets, so both modes drain.
const SAME = {
  'warm oxygen world': { row: speciesRow(OXYGEN_ID), body: planet({ SurfaceTemp: 331.5, HydroExt: 60, HydroID: 3, AtmosPress: 1, Atmosphere: [gas(OXYGEN_ID, 0.2, 20), gas(7, 0.7, 70), gas(20, 0.1, 10)] }) },
  'wet methane world': { row: speciesRow(3), body: planet({ SurfaceTemp: 280.5, HydroExt: 50, HydroID: 3, AtmosPress: 1, Atmosphere: [gas(3, 0.2, 20), gas(7, 0.8, 80)] }) },
}

const stepsOf = (plan) => plan && plan.steps.map(({ key, gasId, set, drained }) => [key, gasId, set, drained])

check('same plan', 'a body whose best and fastest plans are the same shows the same plan in both modes: planted bodies with and without a drain, and every body of the save whose Best plan drains nothing', async (w) => {
  const { h, t } = await w.modules()

  for (const [name, { row, body }] of Object.entries(SAME)) {
    const species = h.speciesLimits(row)
    const best = t.assessTerraforming(body, species, 1, plantedInfo, t.PLAN_MODE.BEST)
    const fastest = t.assessTerraforming(body, species, 1, plantedInfo, t.PLAN_MODE.FASTEST)

    assert.ok(best.plan, `${name}: there is a plan`)
    assert.deepEqual(stepsOf(fastest.plan), stepsOf(best.plan), `${name}: the same steps in both modes`)
    assert.deepEqual([fastest.outcome, fastest.work, fastest.timeBasis, fastest.after.raw], [best.outcome, best.work, best.timeBasis, best.after.raw], `${name}: the same outcome, work, time basis and cost`)
  }

  assert.ok(t.assessTerraforming(SAME['wet methane world'].body, h.speciesLimits(SAME['wet methane world'].row), 1, plantedInfo).plan.steps.some((step) => step.drained > 0), 'the methane world is a drain in both modes')

  const save = await saved()

  if (!save) {
    return
  }

  const info = (id) => save.gases.find((row) => row.GasID === id)
  const species = h.speciesLimits(save.species.find((row) => row.SpeciesID === REPORTED.speciesId))
  let compared = 0

  for (const body of save.bodies) {
    const best = t.assessTerraforming(body, species, save.rules.ColonizationSkill, info, t.PLAN_MODE.BEST)

    if (best.plan && best.plan.steps.every((step) => !(step.drained > 0))) {
      compared += 1
      assert.deepEqual(stepsOf(t.assessTerraforming(body, species, save.rules.ColonizationSkill, info, t.PLAN_MODE.FASTEST).plan), stepsOf(best.plan), `body ${body.SystemBodyID}: a Best plan that drains nothing is the Fastest plan too`)
    }
  }

  assert.ok(compared > 10, `the save has bodies whose Best plan drains nothing: ${compared}`)
})

check('never costlier', 'over every body of the save for every species of the race the two modes leave the same colony cost and outcome, and Best\'s plan is never shown to take less time than Fastest\'s at the race\'s capacity', async (w) => {
  const save = await saved()
  const { h, t } = await w.modules()
  const info = (id) => save.gases.find((row) => row.GasID === id)
  let compared = 0
  let priced = 0
  let drains = 0
  // The race's capacity at 10 terraformers, in Earth atm a year, and the time of a plan at it: a plan that drains nothing takes its work over the capacity (an estimate), a drain at least that (a lower bound). A plan is shown to take less time than another where its time, or its bound, is below the other's: an estimate below a drain's bound, a drain's bound below an estimate, two of a kind by their figures. A drain is not shown faster than an estimate equal to its bound.
  const capacity = save.rules.TerraformingRate * save.rules.TerraformingSpeed / 100 * 10
  const timeOf = (assessment) => ({ years: assessment.work / capacity, bound: assessment.timeBasis === t.TIME_BASIS.MINIMUM })

  assert.ok(capacity > 0, `the race has a capacity: ${capacity}`)

  for (const row of save.species) {
    const species = h.speciesLimits(row)

    for (const body of save.bodies) {
      const best = t.assessTerraforming(body, species, save.rules.ColonizationSkill, info, t.PLAN_MODE.BEST)
      const fastest = t.assessTerraforming(body, species, save.rules.ColonizationSkill, info, t.PLAN_MODE.FASTEST)
      const cost = (assessment) => (assessment.after ? assessment.after.raw : null)

      compared += 1
      priced += best.plan ? 1 : 0
      assert.equal(cost(fastest), cost(best), `body ${body.SystemBodyID}, species ${row.SpeciesID}: Fastest leaves the cost Best leaves`)
      assert.equal(fastest.outcome, best.outcome, `body ${body.SystemBodyID}, species ${row.SpeciesID}: and the same outcome`)

      const [x, y] = [timeOf(fastest), timeOf(best)]

      drains += x.bound !== y.bound ? 1 : 0
      assert.ok(!(y.years < x.years), `body ${body.SystemBodyID}, species ${row.SpeciesID}: Best's plan is not shown to be faster than Fastest's: ${y.years} years (${y.bound ? 'at least' : 'estimate'}) against ${x.years} (${x.bound ? 'at least' : 'estimate'})`)
      assert.ok(!(x.bound && !y.bound) || x.years < y.years, `body ${body.SystemBodyID}, species ${row.SpeciesID}: Fastest takes a drain over Best's estimate only when the drain's minimum is shorter`)
    }
  }

  assert.ok(compared > 1000 && priced > 30 && drains > 0, `the sweep covers the save: ${compared} assessments, ${priced} with a plan, ${drains} where one mode drains and the other does not`)
})

// Hand-made measures of plans of one body: `years` is the time at a capacity of 1, `minimum` whether it is only a lower bound (a drain).
const measure = (years, minimum, extra = {}) => ({ cost: 0, population: 100, work: years, years, minimum, ...extra })

check('time order', 'Fastest orders plans of the same cost by the time the planner states: a drain goes before a plan whose time is the terraformers\' estimate only when its minimum is shorter, after it at an equal, longer or unknown minimum; two estimates or two minimums by their figures; then the people. Best orders by the people, then the work; both by the cost first', async (w) => {
  const { t } = await w.modules()
  const first = (a, b, mode) => t.rankMeasures(a, b, mode) < 0 && t.rankMeasures(b, a, mode) > 0
  const F = t.PLAN_MODE.FASTEST
  const B = t.PLAN_MODE.BEST

  assert.ok(first(measure(1, true), measure(2, false), F), 'a drain whose minimum, 1 year, is below the estimate of 2 goes first')
  assert.ok(first(measure(1, false), measure(2, true), F), 'an estimate of 1 year goes before a drain of at least 2')
  assert.ok(first(measure(1, false), measure(1, true), F), 'at an equal time the estimate goes before the drain, which cannot be shown faster')
  assert.ok(first(measure(5, false), measure(Infinity, true), F), 'a drain whose minimum is unknown goes after an estimate')
  assert.ok(first(measure(1, true), measure(2, true), F), 'two drains by their minimums')
  assert.ok(first(measure(1, false), measure(2, false), F), 'two estimates by their years')
  assert.ok(first(measure(1, false, { population: 200 }), measure(1, false), F), 'at the same time the larger population')
  assert.ok(first(measure(9, true, { cost: 0 }), measure(1, false, { cost: 1 }), F), 'the lower cost before any time')
  assert.ok(first(measure(9, true, { population: 200 }), measure(1, false), B), 'Best: the larger population before the time')
  assert.ok(first(measure(1, true, { work: 1 }), measure(2, false, { work: 2 }), B), 'Best: at the same people the less work')
  assert.ok(first(measure(9, false, { cost: 0 }), measure(1, false, { cost: 1, population: 900 }), B), 'Best: the lower cost before the people')
})

check('agreement', 'the ranking, the plan state, the header and the stage table of Tau Cephei A I read the plan of the selected mode: its work, its years, its time basis, its capacity, its cost and its end state', async (w) => {
  const { save, body, row, species, skill, info } = await reported(w)
  const { t, z } = await w.modules()
  const { stored, kind } = save.oracle
  const options = await w.detail()
  const rules = { ...save.rules, TerraformingRate: 1, TerraformingSpeed: 100 }
  const terraformers = 10
  const ranked = {}

  for (const mode of [t.PLAN_MODE.BEST, t.PLAN_MODE.FASTEST]) {
    const direct = t.assessTerraforming(body, species, skill, info, mode)
    const after = atmosphereAfter(save.oracle.held, direct.plan)
    const work = workOf(save.oracle, after, direct.plan)
    const people = peopleOf(stored, kind.PopulationDensityModifier, direct.plan.target.hydroExt)
    const assessed = await z.assessBodies([body], [row], rules, info, mode)
    const [entry] = assessed[0].byspecies
    const [ranking] = await z.rankBodies(assessed, { speciesId: REPORTED.speciesId, goal: 'people', ranking: z.normaliseRanking(null), rules, terraformers, distanceOf: () => ({ km: 1.496e8, jumps: 1, from: null }), capitalDistanceOf: () => null, origins: { colonies: 1, capital: true } })
    const evaluation = ranking.evaluations.find((one) => one.species.SpeciesID === REPORTED.speciesId)

    // The ranking: the assessment it ranks is the mode's plan, with the work, basis and capacity the oracle gives.
    assert.deepEqual(stepsOf(entry.assessment.plan), stepsOf(direct.plan), `${mode}: the ranking assesses the mode's plan`)
    close(entry.assessment.work, work, 1e-9, `${mode}: the ranking's work`)
    assert.equal(entry.assessment.timeBasis, direct.plan.steps.some((step) => step.drained > 0) ? t.TIME_BASIS.MINIMUM : t.TIME_BASIS.CAPACITY, `${mode}: the ranking's time basis`)
    close(entry.capacityAfter, people, 1e-6, `${mode}: the ranking's capacity after the plan`)

    assert.equal(evaluation.strategy, 'terraform', `${mode}: the body ranks by its plan, free to colonise against 1.9 as it is`)
    close(evaluation.years, work / terraformers, 1e-9, `${mode}: the ranked years are the work over the capacity`)
    assert.equal(evaluation.yearsBasis, entry.assessment.timeBasis, `${mode}: the ranked years carry the plan's basis`)
    close(evaluation.capacity, people, 1e-6, `${mode}: the ranked capacity`)

    // The plan state of the row: a route with a plan carries the mode's years and basis.
    const route = ranking.facts.route

    if (route && route.plan) {
      close(route.plan.years, work / terraformers, 1e-9, `${mode}: the plan state's years`)
      assert.equal(route.plan.yearsBasis, entry.assessment.timeBasis, `${mode}: the plan state's basis`)
      close(route.plan.capacity, people, 1e-6, `${mode}: the plan state's capacity`)
    }

    // The body detail: its chip, header and stage table.
    const vm = instantiate(options, { $store: { getters: {}, state: {} }, data: { item: { body, row: ranking, best: evaluation }, shown: { ...evaluation, assessment: entry.assessment, capacityNow: entry.capacityNow, capacityAfter: entry.capacityAfter, missing: [] }, rules: { ColonizationSkill: skill }, gases: save.gases, separator: ',', terraformCapacity: terraformers, planMode: mode } })

    assert.equal(vm.outcome.label, t.OUTCOMES.yes.label, `${mode}: the verdict chip`)
    close(vm.afterCapacity, people, 1e-6, `${mode}: the header's capacity after the plan`)
    assert.equal(vm.assessment.after.worst, 0, `${mode}: the header's cost after the plan`)
    assert.ok((vm.planSummary.match(/\d+(?:\.\d+)?/g) || []).map(Number).includes(round(work, 3)), `${mode}: the header names the work, ${round(work, 3)}`)

    const stages = vm.limits.stages
    const last = stages[stages.length - 1]

    close(last.hydroExt, direct.plan.target.hydroExt, 1e-9, `${mode}: the stage table ends at the plan's water`)
    assert.equal(last.cost.raw, 0, `${mode}: and at no cost`)
    assert.deepEqual(stages.filter((stage) => stage.step).map((stage) => stage.step.gasId), direct.plan.steps.map((step) => step.gasId), `${mode}: one stage for each step of the plan`)
    ranked[mode] = { hydroExt: last.hydroExt, work: entry.assessment.work, value: ranking.best.value }
  }

  close(ranked.best.hydroExt, 75, 1e-9, 'the Best stages end at 75 %')
  close(ranked.fastest.hydroExt, stored.HydroExt, 1e-9, 'the Fastest stages end at the ocean held')
  assert.ok(ranked.fastest.work < ranked.best.work, 'the two rankings rank different plans')
})

// The template of a component as Vue compiles it: every element, the branches of a v-if and the scoped slots included.
const templateOf = (source, filename) => compiler.compileTemplate({ source: compiler.parse({ source, filename }).template.content, filename, id: filename }).ast
const elementsOf = (node) => [node, ...node.children.filter((child) => child.type === 1).flatMap(elementsOf), ...(node.ifConditions || []).slice(1).flatMap(({ block }) => elementsOf(block)), ...Object.values(node.scopedSlots || {}).flatMap(elementsOf)]
// eslint-disable-next-line no-new-func
const evaluated = (expression, scope) => new Function('scope', `with (scope) { return (${expression}) }`)(scope)

check('switch', 'the page assesses by its plan mode, so a switch re-ranks from the loaded reads without reading the save again; the toggle beside the blueprint shows and emits the mode, the page keeps what it emits, and the mode is kept with the campaign\'s planner settings', async (w) => {
  const { save, body, row, species, skill, info } = await reported(w)
  const { t } = await w.modules()
  const { options, declared } = await w.page()
  const field = declared.find((one) => one.key === 'habitabilityPlanMode')

  assert.ok(field, 'the page declares the plan mode as a kept setting')
  assert.equal(field.scope, 'race', 'kept per campaign and race, as the other planner settings of the campaign')
  assert.equal(field.default, t.PLAN_MODE.BEST, 'Best by default')
  assert.ok(field.valid(t.PLAN_MODE.FASTEST) && !field.valid('slowest'), 'only the two modes are kept')

  // The page's assessment, on loaded reads the harness hands it: nothing is read from a save, so a different result comes from the mode alone.
  const gases = save.gases.map((gas) => ({ ...gas }))
  const assess = async (planMode) => {
    const vm = { ready: true, bodies: [body], species: [row], raceRules: save.rules, gases, planMode, database: null, $nextTick: async () => {} }

    return options.asyncComputed.assessed.get.call(vm)
  }
  const workOfMode = async (planMode) => (await assess(planMode))[0].byspecies[0].assessment.work

  close(await workOfMode(t.PLAN_MODE.BEST), t.assessTerraforming(body, species, skill, info, t.PLAN_MODE.BEST).work, 1e-12, 'with Best the page assesses the Best plan')
  close(await workOfMode(t.PLAN_MODE.FASTEST), t.assessTerraforming(body, species, skill, info, t.PLAN_MODE.FASTEST).work, 1e-12, 'with Fastest the page assesses the Fastest plan')

  // The toggle: it shows the mode the page gives and emits the one picked; the page binds the mode and takes what is emitted.
  const toggle = elementsOf(templateOf(w.text.vue, 'BodyDetail.vue')).find((node) => node.attrsMap['data-detail'] === 'plan-mode')
  const emitted = []

  assert.ok(toggle, 'the body detail has the plan mode toggle')
  assert.equal(evaluated(toggle.attrsMap[':value'], { planMode: t.PLAN_MODE.FASTEST }), t.PLAN_MODE.FASTEST, 'the toggle shows the mode it is given')
  evaluated(toggle.attrsMap['@change'], { $emit: (...args) => emitted.push(args) })(t.PLAN_MODE.FASTEST)
  assert.deepEqual(emitted, [['plan-mode', t.PLAN_MODE.FASTEST]], 'a pick emits the mode')

  const host = elementsOf(templateOf(w.text.page, 'habitability.vue')).find((node) => node.tag === 'body-detail')
  const scope = { planMode: t.PLAN_MODE.BEST }

  assert.equal(evaluated(host.attrsMap[':plan-mode'], scope), t.PLAN_MODE.BEST, 'the page gives the body detail its mode')
  evaluated(host.attrsMap['@plan-mode'], scope)(t.PLAN_MODE.FASTEST)
  assert.equal(scope.planMode, t.PLAN_MODE.FASTEST, 'and keeps the mode the body detail emits')
})

check('large revisit', 'large campaigns retain assessments in order, refresh changed inputs and lose the results on a write', async (w) => {
  const { save, body, row } = await reported(w)
  const { options, cache } = await w.page()
  const { t } = await w.modules()
  const database = cache.cacheQueries({ query: async () => [[], {}] })
  const bodies = Array.from({ length: 5000 }, (_, index) => ({ SystemBodyID: index, Name: 'x'.repeat(3600), OwnPopulations: [], AlienPopulations: [], CmcBlockers: [] }))
  const target = { ...body, OwnPopulations: [], AlienPopulations: [] }

  bodies.push(target)
  assert.ok(cache.estimateBytes(bodies) > cache.ENTRY_BYTES)

  const vm = { database, ready: true, bodies, species: [row], raceRules: save.rules, gases: save.gases, planMode: t.PLAN_MODE.BEST, $nextTick: async () => {} }
  const assess = () => options.asyncComputed.assessed.get.call(vm)
  const first = await assess()
  const again = await assess()

  assert.deepEqual(again.map((item) => item.body.SystemBodyID), bodies.map((item) => item.SystemBodyID))
  assert.ok(first.every((item, i) => item.byspecies === again[i].byspecies), 'the unchanged assessment was recomputed')
  assert.ok(cache.queryCacheStats(database).derived.bytes < cache.ENTRY_BYTES, 'retaining the large body inputs twice evicts other pages')

  const work = (result) => result[result.length - 1].byspecies[0].assessment.work

  vm.planMode = t.PLAN_MODE.FASTEST
  const fastest = await assess()

  assert.ok(work(fastest) < work(first), 'the last body kept the old plan mode')
  vm.bodies = bodies.slice()
  vm.bodies[0] = { ...target, SystemBodyID: 0 }
  const changed = await assess()

  assert.equal(changed[0].byspecies[0].assessment.work, work(fastest))
  assert.equal(changed[changed.length - 1].byspecies, fastest[fastest.length - 1].byspecies, 'changing one body discarded unrelated assessments')

  // Two identical targets, one in the last group. A nearer target entering the first group must move the old leader to second place.
  const { z } = await w.modules()
  const rank = (assessed) => options.asyncComputed.rows.get.call({ ...vm, assessed, activeSpeciesId: row.SpeciesID, goal: 'people', ranking: z.normaliseRanking(null), routes: { colonies: [{}], capital: true }, terraformers: 10, distanceOf: (item) => ({ km: item.SystemBodyID ? 1.496e9 : 0 }), capitalDistanceOf: () => null })
  const before = await rank(fastest)
  const ranked = await rank(changed)

  assert.equal(before[before.length - 1].rank, 1)
  assert.equal(ranked[0].rank, 1)
  assert.equal(ranked[ranked.length - 1].rank, 2)
  assert.ok(ranked[ranked.length - 1].score < 100)
  await database.query('UPDATE FCT_SystemBody SET Gravity = 1')
  const after = await assess()

  assert.ok(after.every((item, i) => item.byspecies !== changed[i].byspecies), 'the write left an old assessment in use')
  cache.dropQueryCache(database)

  const pending = cache.cacheQueries({ query: async () => [[], {}] })

  vm.database = pending
  const started = assess()

  await new Promise((resolve) => setTimeout(resolve, 0))
  assert.ok(cache.queryCacheStats(pending).derived.pending > 0)
  await pending.query('UPDATE FCT_SystemBody SET Gravity = 1')
  await started
  assert.equal(cache.queryCacheStats(pending).derived.entries, 0, 'later parts of the old assessment survived a write during the calculation')
  cache.dropQueryCache(pending)
})

check('toggle', 'the body detail offers the Best or Fastest toggle only for a body whose two plans differ: on Tau Cephei A I it is shown in either mode, the other mode\'s plan it offers is that mode\'s plan, and switching gives the other plan; on a body whose two plans are the same it is not shown', async (w) => {
  const { save, body, species, skill, info } = await reported(w)
  const { t } = await w.modules()
  const options = await w.detail()
  const toggle = elementsOf(templateOf(w.text.vue, 'BodyDetail.vue')).find((node) => node.attrsMap['data-detail'] === 'plan-mode')
  const detailOf = (assessment, mode, item, shownSpecies, rules, gases) => instantiate(options, { $store: { getters: {}, state: {} }, data: { item, shown: { species: shownSpecies, assessment, capacityNow: 0, capacityAfter: null, missing: [] }, rules, gases, separator: ',', terraformCapacity: 1, planMode: mode } })
  const shown = (vm) => evaluated(toggle.attrsMap['v-if'], vm)
  const plans = Object.fromEntries([t.PLAN_MODE.BEST, t.PLAN_MODE.FASTEST].map((mode) => [mode, t.assessTerraforming(body, species, skill, info, mode)]))

  assert.ok(toggle && toggle.attrsMap['v-if'], 'the toggle is drawn on a condition')

  for (const [mode, other] of [[t.PLAN_MODE.BEST, t.PLAN_MODE.FASTEST], [t.PLAN_MODE.FASTEST, t.PLAN_MODE.BEST]]) {
    const vm = detailOf(plans[mode], mode, { body }, species, { ColonizationSkill: skill }, save.gases)

    assert.equal(shown(vm), true, `${mode}: Tau Cephei A I shows the toggle`)
    assert.deepEqual(stepsOf(vm.otherAssessment.plan), stepsOf(plans[other].plan), `${mode}: switching gives the ${other} plan`)
    close(vm.otherAssessment.work, plans[other].work, 1e-12, `${mode}: with the ${other} work`)
    assert.ok(Math.abs(vm.otherAssessment.work - vm.assessment.work) > 0.5, `${mode}: the two plans differ in work`)
  }

  const { row, body: same } = SAME['warm oxygen world']
  const sameSpecies = (await w.modules()).h.speciesLimits(row)
  const gases = Object.keys(GAS_ROWS).map((id) => plantedInfo(Number(id)))

  for (const mode of [t.PLAN_MODE.BEST, t.PLAN_MODE.FASTEST]) {
    const vm = detailOf(t.assessTerraforming(same, sameSpecies, 1, plantedInfo, mode), mode, { body: same }, sameSpecies, { ColonizationSkill: 1 }, gases)

    assert.ok(vm.assessment.plan, `${mode}: the warm oxygen world has a plan`)
    assert.equal(shown(vm), false, `${mode}: a body whose two plans are the same shows no toggle`)
  }
})

// ---- Planted faults ----------------------------------------------------------------------------------------------------------
const faults = [
  { name: 'Best ignores the population', file: 'terraforming', from: ': people || x.work - y.work', to: ': x.work - y.work', fails: ['best', 'agreement', 'time order'] },
  { name: 'Fastest ignores the time', file: 'terraforming', from: '? compareTimes(x, y) || people :', to: '? people :', fails: ['fastest', 'agreement', 'time order'] },
  { name: 'a drain whose minimum is longer than the estimate wins', file: 'terraforming', from: 'const drainFirst = Number.isFinite(drain.years) && drain.years < estimate.years', to: 'const drainFirst = Number.isFinite(drain.years)', fails: ['fastest', 'time order'] },
  { name: 'a drain wins at a minimum equal to the estimate', file: 'terraforming', from: 'drain.years < estimate.years', to: 'drain.years <= estimate.years', fails: ['time order'] },
  { name: 'Fastest orders by the work, not the stated time', file: 'terraforming', from: '? compareTimes(x, y) || people :', to: '? x.work - y.work || people :', fails: ['time order'] },
  { name: 'Fastest ranks the time before the colony cost, so it can cost more than Best', file: 'terraforming', from: '  if (x.cost !== y.cost) {', to: '  if (mode !== PLAN_MODE.FASTEST && x.cost !== y.cost) {', fails: ['never costlier'] },
  { name: 'Fastest is never offered the ocean kept', file: 'terraforming', from: 'const kept = planFor(body, species, gasInfo, targetMean, hold, false, lever, true)', to: 'const kept = null', fails: ['fastest', 'agreement'] },
  { name: 'the ranking assesses every body by Best', file: 'colonization', from: 'assessTerraforming(body, one, skill, gasInfo, mode)', to: 'assessTerraforming(body, one, skill, gasInfo)', fails: ['agreement', 'switch'] },
  { name: 'the page does not assess by its mode', file: 'page', from: '(id) => gasById.get(id), planMode))', to: '(id) => gasById.get(id)))', fails: ['switch'] },
  { name: 'the mode is kept for the app, not per campaign', file: 'page', from: "default: PLAN_MODE.BEST, scope: 'race',", to: 'default: PLAN_MODE.BEST,', fails: ['switch'] },
  { name: 'the toggle emits nothing', file: 'vue', from: '@change="(mode) => $emit(\'plan-mode\', mode)"', to: '@change="() => {}"', fails: ['switch'] },
  { name: 'the page drops the emitted mode', file: 'page', from: '@plan-mode="(mode) => (planMode = mode)"', to: '@plan-mode="() => {}"', fails: ['switch'] },
  { name: 'the toggle is always shown', file: 'vue', from: '<v-btn-toggle v-if="modesDiffer"', to: '<v-btn-toggle v-if="true"', fails: ['toggle'] },
  { name: 'two plans never differ', file: 'terraforming', from: '  return facts(a) !== facts(b)', to: '  return false', fails: ['toggle'] },
]

const main = async () => {
  if (!(await saved())) {
    console.log(`SKIP best, fastest, never costlier, agreement, switch, large revisit, toggle: ${REPORTED.file} is absent`)
    ;['best', 'fastest', 'never costlier', 'agreement', 'switch', 'large revisit', 'toggle'].forEach((id) => SKIP.add(id))
  }

  const active = checks.filter(({ id }) => !SKIP.has(id))
  const results = await runChecks(active, worldOf(ORIGINALS))

  results.filter(({ ok }) => !ok).forEach(({ name, detail }) => console.log(`FAIL ${name}: ${detail}`))
  let passed = results.filter(({ ok }) => ok).length
  let total = results.length

  for (const fault of mutating() ? faults : []) {
    if (fault.fails.some((id) => SKIP.has(id))) {
      console.log(`SKIP mutant ${fault.name}: ${REPORTED.file} is absent`)
      continue
    }

    total += 1
    refusePlanting(fault.name)
    const text = { ...ORIGINALS, [fault.file]: plantedPatch(path.basename(FILES[fault.file]), ORIGINALS[fault.file], fault.from, fault.to) }
    const found = await runChecks(checks.filter(({ id }) => fault.fails.includes(id)), worldOf(text))

    judged(found, fault.name)
    if (caughtAll(found, { name: fault.name })) {
      passed += 1
    } else {
      console.log(`FAIL mutant ${fault.name}: a named check still passes`)
    }
  }

  console.log(`${passed} of ${total} checks passed`)
  process.exitCode = passed === total ? 0 : 1
}

main().catch((error) => {
  console.error(error)
  process.exitCode = 1
})
