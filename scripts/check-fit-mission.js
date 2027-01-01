/*
  Checks that a chosen class alternative carries its exact fit through Shipyards and Deployment Planner (utilities/class-packages.js, class-links.js, deployment-plan.js, deployment-scenarios.js).

  bun scripts/check-fit-mission.js

  Verifies on the played save (read-only):
  - Applying an engineering/storage package to one of two named alternatives (`Baseline` vs `Longer`) produces distinct figures reconciled across `evaluatePlan`, `loadVariant`, `refitTotal`, `classReadiness` (`design`, `DESIGN_FIRST`), and `loadDeploymentBasis` / `evaluateDeployment`, without leaking between alternatives.
  - A manual cargo shuttle bay (`id: 'm1'`) in an alternative does not break `loadDeploymentBasis`.
  - Saved deployment records against `ahead`, `renamed`, `shared`, and `missing` class plan alternatives report the exact `reason` tags, `saveDeployment` refuses new links to an `ahead` class plan, `loadDeploymentBasis` refuses `ahead` plans, and `acceptPlan: true` rebinds only the plan link while preserving unrelated place issues.

  Prints `N of N fit-mission checks passed`; exit code 1 when a check fails.
*/
import path from 'node:path'
import { Database } from 'bun:sqlite'
import { PLAN_LINK, loadVariant, planLinkState } from '../src/renderer/utilities/class-links'
import { arrangePackages, packagesRun } from '../src/renderer/utilities/class-packages'
import { evaluatePlan, loadPlanContext, planOf } from '../src/renderer/utilities/class-plan'
import { readClassPlans, registerClassPlans, saveClassPlans } from '../src/renderer/utilities/class-plans'
import { evaluateDeployment, loadDeploymentBasis } from '../src/renderer/utilities/deployment-plan'
import { deleteDeployment, loadDeploymentObjects, readDeployments, registerDeployments, saveDeployment } from '../src/renderer/utilities/deployment-scenarios'
import { MINERALS } from '../src/renderer/utilities/design-data'
import { emptyBrief } from '../src/renderer/utilities/mission-briefs'
import { loadRefitClasses, loadYards, refitTotal } from '../src/renderer/utilities/refits'
import { createAdapterRegistry, createRepository } from '../src/renderer/utilities/scenario-records'
import { DESIGN_FIRST, classReadiness } from '../src/renderer/utilities/shipyard-readiness'
import { loadPlatformSources } from '../src/renderer/utilities/platform-paths'
import { loadShipyardOperations, shipyardOperations } from '../src/renderer/utilities/shipyard-growth'
import assert from './lib/bounded-assert'
import { PLAYED } from './lib/fixtures'

const CLASS = 76214
const EARTH = 52443
const EPSILON = 52577
const RACE_SCOPE = { GameID: PLAYED.gameId, RaceID: PLAYED.raceId }
const HERE = { campaignId: 'cmp-fit-mission', RaceID: PLAYED.raceId, branchId: 'branch-1', gameTime: 1000 }
const EARLIER = { ...HERE, gameTime: 500 }

const copy = (value) => JSON.parse(JSON.stringify(value))
const closeTo = (actual, expected, what, tolerance = 1e-6) => assert.ok(typeof actual === 'number' && Math.abs(actual - expected) <= tolerance * Math.max(1, Math.abs(expected)), `${what}: ${actual} != ${expected}`)

const memoryStorage = () => {
  const files = new Map()

  return {
    open: (campaign) => ({
      get store() { return copy(files.get(campaign) || {}) },
      set store(value) { files.set(campaign, copy(value)) },
      update(change) {
        const next = change(this.store)

        this.store = next
        return next
      },
    }),
    registry: () => ({}),
  }
}

const places = [
  { key: `colony:${EARTH}`, kind: 'colony', id: EARTH, name: 'Earth', SystemID: 1, unavailable: false },
  { key: `colony:${EPSILON}`, kind: 'colony', id: EPSILON, name: 'Epsilon Eridani III', SystemID: 2, unavailable: false },
]

let checks = 0
let passed = 0
const check = async (name, test) => {
  checks++
  try {
    await test()
    passed++
    console.log(`PASS  ${name}`)
  } catch (error) {
    console.error(`FAIL  ${name}: ${error.stack}`)
    process.exitCode = 1
  }
}

const main = async () => {
  const saved = new Database(path.resolve(import.meta.dir, '..', PLAYED.file), { readonly: true })
  const database = { query: async (sql, { replacements = {} } = {}) => [saved.query(sql).all(Object.fromEntries(Object.entries(replacements).map(([name, value]) => [`:${name}`, value])))] }
  const registry = createAdapterRegistry()

  registerClassPlans(registry.register)
  registerDeployments(registry.register)
  const repository = createRepository({ storage: memoryStorage(), adapters: registry })

  try {
    const [context, refitData, yards, platformSources, opRows] = await Promise.all([
      loadPlanContext(database, RACE_SCOPE),
      loadRefitClasses(database, RACE_SCOPE),
      loadYards(database, RACE_SCOPE),
      loadPlatformSources(database, RACE_SCOPE),
      loadShipyardOperations(database, RACE_SCOPE),
    ])
    const base = context.classById.get(CLASS)
    const baselinePlan = { ...planOf(base), name: 'Baseline' }
    const baselineEval = evaluatePlan(baselinePlan, context)
    const run = packagesRun(baselinePlan, context, { targetYears: 4, maxParts: 40 })

    while (run.running) run.advance()
    const outcome = run.outcome()
    const arranged = arrangePackages(outcome.result, { evaluation: baselineEval, brief: emptyBrief(), format: String })
    const picked = arranged.recommended || arranged.groups.flatMap(({ rows }) => rows)[0]
    const longerPlan = { ...picked.plan, name: 'Longer' }
    const longerEval = evaluatePlan(longerPlan, context)

    const savedPlan = await saveClassPlans(repository, HERE, context, {
      payload: { name: 'Fit mission study', baseId: base.id, alternatives: [baselinePlan, longerPlan] },
    })

    assert.strictEqual(savedPlan.ok, true, JSON.stringify(savedPlan))
    const planUuid = savedPlan.record.uuid
    const planEntries = () => readClassPlans(repository, HERE, context).entries
    const earlierPlanEntries = () => readClassPlans(repository, EARLIER, context).entries
    const operations = shipyardOperations(opRows)
    const modifiersOf = Object.fromEntries(yards.map(({ populationId }) => [populationId, { ShipyardOperations: operations.value, ShipyardBuildRate: 100 }]))

    await check('package applied to one of two named alternatives reconciles across Plan, Shipyards and Deployment', async () => {
      assert.notStrictEqual(longerEval.figures.msp.value, baselineEval.figures.msp.value)
      const list = readClassPlans(repository, HERE, context)
      const linkState = planLinkState({ uuid: planUuid, alternative: 2, name: 'Longer' }, list)
      const baseLinkState = planLinkState({ uuid: planUuid, alternative: 1, name: 'Baseline' }, list)

      assert.strictEqual(linkState.state, PLAN_LINK.HELD)
      assert.strictEqual(baseLinkState.state, PLAN_LINK.HELD)
      const [longerVariant, baselineVariant] = await Promise.all([
        loadVariant(database, RACE_SCOPE, linkState, context),
        loadVariant(database, RACE_SCOPE, baseLinkState, context),
      ])

      assert.strictEqual(longerVariant.applies, true)
      assert.strictEqual(baselineVariant.applies, true)
      closeTo(longerVariant.variant.sizeHS, longerEval.figures.sizeHS.value, 'variant sizeHS')
      closeTo(longerVariant.variant.cost, longerEval.figures.costBP.value, 'variant costBP')
      closeTo(longerVariant.variant.crew, longerEval.figures.crew.value, 'variant crew')
      closeTo(baselineVariant.variant.sizeHS, baselineEval.figures.sizeHS.value, 'baseline sizeHS')
      closeTo(baselineVariant.variant.cost, baselineEval.figures.costBP.value, 'baseline costBP')

      const source = refitData.classes.find((item) => item.id === base.id)
      const refit = refitTotal(source, longerVariant.variant, { ...refitData.components, ...longerVariant.components })

      assert.strictEqual(refit.total.status, 'assumed')
      assert.ok(refit.total.value > 0)

      const readiness = classReadiness({
        yards,
        shipClass: longerVariant.variant,
        colonies: platformSources.colonies,
        modifiersOf,
        operations,
        components: { ...refitData.components, ...longerVariant.components },
        researched: longerVariant.researched,
        context: {},
      })
      const yardAlts = readiness.flatMap((row) => row.alternatives)

      assert.ok(yardAlts.every(({ state }) => state !== 'now'))
      assert.ok(yardAlts.some(({ state, start }) => state === 'design' || (start && start.assumptions.includes(DESIGN_FIRST))))

      const state = { clockYears: 0, deploymentMonths: 0, fuelShare: 0.5, supplyShare: 1 }
      const [longerBasis, baselineBasis] = await Promise.all([
        loadDeploymentBasis(database, RACE_SCOPE, { type: 'plan', uuid: planUuid, alternative: 2 }, { planContext: context, planEntries: list.entries, state }),
        loadDeploymentBasis(database, RACE_SCOPE, { type: 'plan', uuid: planUuid, alternative: 1 }, { planContext: context, planEntries: list.entries, state }),
      ])

      assert.strictEqual(longerBasis.status, 'ok')
      assert.strictEqual(baselineBasis.status, 'ok')
      closeTo(longerBasis.ships[0].row.Size, longerEval.figures.sizeHS.value, 'deployment sizeHS')
      closeTo(longerBasis.ships[0].row.MaxSpeed, longerEval.figures.speedKmS.value, 'deployment speedKmS')
      closeTo(longerBasis.ships[0].fuelCapacity.value, longerEval.figures.fuelLitres.value, 'deployment fuel')
      closeTo(longerBasis.ships[0].supplyCapacity.value, longerEval.figures.msp.value, 'deployment msp')
      closeTo(longerBasis.ships[0].deployment.planned.value, longerEval.figures.deploymentMonths.value, 'deployment months')
      assert.notStrictEqual(longerBasis.ships[0].supplyCapacity.value, baselineBasis.ships[0].supplyCapacity.value)

      const deployed = evaluateDeployment(longerBasis, { mode: 'duration', days: 30, cruise: 1, returnTo: 'none', limits: { fuelReserve: 0, supplyReserve: 0, deploymentShare: 1 } })

      closeTo(deployed.ships[0].fuel.now.value, longerEval.figures.fuelLitres.value * 0.5, 'stated fuel now')
      closeTo(deployed.ships[0].supplies.now.value, longerEval.figures.msp.value, 'stated supplies now')
    })

    await check('manual cargo shuttle bay does not crash loadDeploymentBasis', async () => {
      const manualShuttle = { id: 'm1', name: 'Manual shuttle bay', typeId: 14, unit: 'hs', size: 1, count: 1, cost: 2, crew: 1, powerDemand: 0, military: false, minerals: Object.fromEntries(MINERALS.map((name) => [name, 0])) }
      const savedManual = await saveClassPlans(repository, HERE, context, {
        payload: { name: 'Manual bay plan', baseId: base.id, alternatives: [{ ...baselinePlan, name: 'With manual bay', manual: [manualShuttle] }] },
      })

      assert.strictEqual(savedManual.ok, true, JSON.stringify(savedManual))
      const basis = await loadDeploymentBasis(database, RACE_SCOPE, { type: 'plan', uuid: savedManual.record.uuid, alternative: 1 }, { planContext: context, planEntries: planEntries(), state: { clockYears: 0, deploymentMonths: 0, fuelShare: 1, supplyShare: 1 } })

      assert.strictEqual(basis.status, 'ok')
      assert.strictEqual(basis.ships[0].row.ShuttleStrength, 0)
    })

    await check('ahead, renamed, shared and missing alternatives report exact reasons without silent substitution', async () => {
      const objects = await loadDeploymentObjects(database, RACE_SCOPE, { planEntries: planEntries(), places })
      const basePayload = {
        name: 'Longer patrol',
        subject: { type: 'plan', uuid: planUuid, alternative: 2 },
        cruise: 1,
        from: `colony:${EARTH}`,
        to: `colony:${EPSILON}`,
        days: null,
        returnTo: 'none',
        limits: { fuelReserve: 0, supplyReserve: 0, deploymentShare: 1 },
        state: { clockYears: 0, deploymentMonths: 0, fuelShare: 1, supplyShare: 1 },
      }
      const created = await saveDeployment(repository, HERE, objects, { payload: basePayload })

      assert.strictEqual(created.ok, true, JSON.stringify(created))
      const depUuid = created.record.uuid

      // Ahead class plan: readDeployments reports reason 'ahead', loadDeploymentBasis refuses, and saveDeployment refuses linking to it.
      const earlierObjects = await loadDeploymentObjects(database, RACE_SCOPE, { planEntries: earlierPlanEntries(), places })
      const aheadEntry = readDeployments(repository, HERE, earlierObjects).entries.find(({ uuid }) => uuid === depUuid)
      const aheadPlanIssue = aheadEntry.issues.find(({ type }) => type === 'plan')

      assert.deepStrictEqual([aheadPlanIssue.status, aheadPlanIssue.reason], ['changed', 'ahead'])
      const aheadBasis = await loadDeploymentBasis(database, RACE_SCOPE, { type: 'plan', uuid: planUuid, alternative: 2 }, { planContext: context, planEntries: earlierPlanEntries(), state: basePayload.state })

      assert.strictEqual(aheadBasis.status, 'missing')
      const refusedAhead = await saveDeployment(repository, HERE, earlierObjects, { payload: { ...basePayload, name: 'Should fail' } })

      assert.strictEqual(refusedAhead.ok, false)
      assert.strictEqual(refusedAhead.code, 'unknown-part')

      // Renamed: reason 'renamed', and default saveDeployment keeps the broken issue while acceptPlan: true rebinds only the plan link (preserving place issue).
      const renamedPlans = [{ ...planEntries().find(({ uuid }) => uuid === planUuid), payload: { name: 'Fit mission study', baseId: base.id, alternatives: [baselinePlan, { ...longerPlan, name: 'Longer Mk II' }] } }]
      const renamedPlaces = [places[1]]
      const renamedObjects = await loadDeploymentObjects(database, RACE_SCOPE, { planEntries: renamedPlans, places: renamedPlaces })
      const renamedEntry = readDeployments(repository, HERE, renamedObjects).entries.find(({ uuid }) => uuid === depUuid)
      const renamedIssue = renamedEntry.issues.find(({ type }) => type === 'plan')

      assert.deepStrictEqual([renamedIssue.status, renamedIssue.reason], ['changed', 'renamed'])
      const savedNoAccept = await saveDeployment(repository, HERE, renamedObjects, { entry: renamedEntry, payload: { ...basePayload, cruise: 0.8 } })

      assert.strictEqual(savedNoAccept.ok, true)
      const stillBroken = readDeployments(repository, HERE, renamedObjects).entries.find(({ uuid }) => uuid === depUuid)

      assert.strictEqual(stillBroken.issues.find(({ type }) => type === 'plan').reason, 'renamed')
      const savedAcceptPlan = await saveDeployment(repository, HERE, renamedObjects, { entry: stillBroken, payload: { ...basePayload, cruise: 0.8 }, acceptPlan: true })

      assert.strictEqual(savedAcceptPlan.ok, true)
      const rebound = readDeployments(repository, HERE, renamedObjects).entries.find(({ uuid }) => uuid === depUuid)

      assert.strictEqual(rebound.issues.some(({ type }) => type === 'plan'), false)
      assert.strictEqual(rebound.payload.names.alternative, 'Longer Mk II')
      assert.strictEqual(rebound.issues.some(({ type, id }) => type === 'place' && id === `colony:${EARTH}`), true)

      // Shared name: reason 'shared'.
      const sharedPlans = [{ ...renamedPlans[0], payload: { name: 'Fit mission study', baseId: base.id, alternatives: [{ ...baselinePlan, name: 'Longer Mk II' }, { ...longerPlan, name: 'Longer Mk II' }] } }]
      const sharedObjects = await loadDeploymentObjects(database, RACE_SCOPE, { planEntries: sharedPlans, places })
      const sharedEntry = readDeployments(repository, HERE, sharedObjects).entries.find(({ uuid }) => uuid === depUuid)

      assert.deepStrictEqual([sharedEntry.issues.find(({ type }) => type === 'plan').status, sharedEntry.issues.find(({ type }) => type === 'plan').reason], ['changed', 'shared'])

      // Missing alternative: reason 'missing'.
      const cutPlans = [{ ...renamedPlans[0], payload: { name: 'Fit mission study', baseId: base.id, alternatives: [baselinePlan] } }]
      const cutObjects = await loadDeploymentObjects(database, RACE_SCOPE, { planEntries: cutPlans, places })
      const cutEntry = readDeployments(repository, HERE, cutObjects).entries.find(({ uuid }) => uuid === depUuid)

      assert.deepStrictEqual([cutEntry.issues.find(({ type }) => type === 'plan').status, cutEntry.issues.find(({ type }) => type === 'plan').reason], ['missing', 'missing'])

      assert.strictEqual((await deleteDeployment(repository, HERE, cutEntry)).ok, true)
    })
  } finally {
    saved.close()
  }

  console.log(`${passed} of ${checks} fit-mission checks passed`)
}

main().catch((error) => {
  console.error(error)
  process.exitCode = 2
})
