/*
  Checks how a ship class or an alternative of a saved class plan goes from the Propulsion Planner and the Class Planner to Shipyards and back (src/renderer/utilities/class-links.js, and the keys of deep-links.js).

  bun scripts/check-class-links.js

  - keys: a link reads back as what it was made of, and a malformed one is refused with a reason.
  - identity: a plan that is saved, reordered, renamed, cut, duplicated, deleted, or of another race, campaign or branch, each has its own state and never opens another alternative. The records are kept in memory.
  - figures: every class of the race in two saves, against the size, cost and crew SQL gives; its unchanged alternative has the same ones and the parts of the class's SQL rows, a refit either way changes nothing, and every yard gives the same answer but for `design` in place of `capable`.
  - yards: with the colonies and production modifiers the page reads from the save, an unchanged alternative starts where its class does, as `design` where that is now and on the same day where it is later, and always on the assumption that it is designed today; one with a part that is not designed has no day, no first ship and no ships a year.
  - refit: an alternative with one more engine and one with a typed part. The parts, their counts and prices and the size of the source are SQL's; the size of the alternative is the planner's own, held to SQL for unchanged alternatives alone. The cost is the BP added x (1 + 0.2 + the change in size over the size of the source), and every cost is assumed.
  - propulsion: a set as an alternative holds its engines and tanks and nothing else of its kind.

  Reads the saves of saves/ read-only; one that is not there is reported as skipped. Prints `N of N checks passed`; exit code 1 when a check fails.
*/
const fs = require('fs')
const path = require('path')
const { Database } = require('bun:sqlite')
const assert = require('./lib/bounded-assert')
const { FIXTURE, PLAYED } = require('./lib/fixtures')
const { instantiate, loadPage } = require('./lib/page-loader')
const { loadUtilities } = require('./lib/utilities')

const ENGINE = 1
const FUEL = 3

const requireOf = (specifier) => `import { createRequire } from 'node:module'\nexport default createRequire(${JSON.stringify(path.resolve(__dirname, '..', 'package.json'))})(${JSON.stringify(specifier)})`
const STUBS = { 'electron-store': 'export default class {}', dayjs: requireOf('dayjs'), 'dayjs/plugin/utc.js': requireOf('dayjs/plugin/utc.js'), romanum: 'export default { toNumeral: String }' }

// The starts of unchanged alternatives over the saves, by state.
const starts = { design: 0, dated: 0 }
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

const near = (actual, expected) => typeof actual === 'number' && Math.abs(actual - expected) <= 1e-9 * Math.max(1, Math.abs(expected))
const closeTo = (actual, expected, what) => assert.ok(near(actual, expected), `${what}: ${actual} != ${expected}`)
const copy = (value) => JSON.parse(JSON.stringify(value))

// The stores of one installation, kept in memory.
const storageOf = () => {
  const files = new Map()

  return {
    open: (campaign) => ({
      get store() {
        return copy(files.get(campaign) || {})
      },
      set store(value) {
        files.set(campaign, copy(value))
      },
      update(change) {
        const next = change(this.store)

        this.store = next
        return next
      },
    }),
    registry: () => ({}),
  }
}

const UUID = '3f1c2b4a-0d5e-4f60-8a71-92b3c4d5e6f7'

const keys = async ({ links }) => {
  const { linkTo, queryClassPlan } = links

  await check('keys: the plan, alternative and name of a link read back on both pages, beside the class of the other end', () => {
    const kept = { plan: UUID, alternative: 2, name: 'Long range, 2 × Drive' }

    for (const { query } of [linkTo.classPlanner(kept), linkTo.shipyards({ view: 'readiness', ...kept }), linkTo.shipyards({ from: 12, ...kept }), linkTo.shipyards({ to: 12, ...kept })]) assert.deepEqual(queryClassPlan(query), { uuid: UUID, alternative: 2, name: kept.name, problems: [] })
    assert.deepEqual([linkTo.shipyards({ from: 12, ...kept }).query.from, linkTo.shipyards({ to: 12, ...kept }).query.to, linkTo.shipyards({ from: 12, ...kept }).query.to], ['12', '12', undefined])
  })
  await check('keys: a link to a saved class has only its ID, and one without a plan drops the alternative and its name', () => {
    assert.deepEqual(linkTo.classPlanner({ class: 12 }).query, { class: '12' })
    assert.deepEqual(linkTo.classPlanner({ class: 12, alternative: 2, name: 'Lost' }).query, { class: '12' })
    assert.strictEqual(queryClassPlan({ class: '12' }), null)
  })
  await check('keys: a plan that is no record ID, an alternative outside 1 to 3 and an alternative without a plan are refused', () => {
    for (const query of [{ plan: 'drop' }, { plan: UUID, alternative: '0' }, { plan: UUID, alternative: '4' }, { plan: UUID, alternative: 'two' }, { alternative: '1' }]) assert.strictEqual(queryClassPlan(query).problems.length, 1, JSON.stringify(query))
    assert.deepEqual(queryClassPlan({ plan: UUID }), { uuid: UUID, alternative: null, name: null, problems: [] })
  })
}

const saveChecks = async (m, page, { file, gameId, raceId }) => {
  const full = path.resolve(__dirname, '..', file)
  const label = path.basename(file)

  if (!fs.existsSync(full)) {
    console.log(`SKIP  ${label} is not there`)
    return
  }

  const saved = new Database(full, { readonly: true })
  const database = { query: async (sql, { replacements = {} } = {}) => [saved.query(sql).all(Object.fromEntries(Object.entries(replacements).map(([name, value]) => [`:${name}`, value])))] }

  try {
    const { class: classLinks, plan: planning, plans, refits, readiness, records } = m
    const { PLAN_LINK, loadClassStanding, loadVariant, planLinkState } = classLinks
    const race = { GameID: gameId, RaceID: raceId }
    const context = await planning.loadPlanContext(database, race)
    const { classes, components } = await refits.loadRefitClasses(database, race)
    const yards = await refits.loadYards(database, race)
    // The page as it reads the colonies, the production modifiers and the yards of the save.
    const planner = instantiate(page, { $store: { getters: { config: { get: (_key, fallback) => fallback } } }, database, ...race })

    for (const name of ['populationProductionModifiers', 'refitData', 'yards', 'yardParents', 'shipyardOperationsHeld', 'platformSources']) await planner.runAsync(name)
    const rows = new Map(saved.query('select ShipClassID, ClassName, Size, Cost, Crew, Commercial from FCT_ShipClass where GameID = ? and RaceID = ?').all(gameId, raceId).map((row) => [row.ShipClassID, row]))
    const registry = records.createAdapterRegistry()

    plans.registerClassPlans(registry.register)
    let clock = 1000
    const repository = records.createRepository({ storage: storageOf(), adapters: registry, now: () => ++clock })
    const scope = { campaignId: 'c1', RaceID: raceId, branchId: 'b1', gameTime: 1000 }
    const read = (where = scope) => plans.readClassPlans(repository, where, context)
    const save = async (payload, extra = {}) => {
      const outcome = await plans.saveClassPlans(repository, scope, context, { payload, ...extra })

      assert.strictEqual(outcome.ok, true, outcome.message)

      return outcome.record
    }
    const planned = (shipClass, name, extra = {}) => ({ ...planning.planOf(shipClass), name, ...extra })
    const variantOf = async (payload, position = 1) => {
      const record = await save(payload)
      const state = planLinkState({ uuid: record.uuid, alternative: position, name: payload.alternatives[position - 1].name }, read())
      const answer = await loadVariant(database, race, state, context)

      await repository.delete(scope, record.uuid, record.revision)

      return answer
    }
    const contextOf = ({ variant, components: own = {} } = {}) => ({ classesById: Object.fromEntries([...classes, ...(variant ? [variant] : [])].map((row) => [row.id, row])), components: { ...components, ...own }, cache: new Map() })

    await check(`figures: ${label}: every one of the race's ${rows.size} classes has the size, cost and crew of SQL on Shipyards, on the Class Planner and as an unchanged alternative`, async () => {
      assert.ok(rows.size > 0)
      assert.deepEqual(classes.map(({ id }) => id).sort(), [...rows.keys()].sort())

      for (const shipClass of classes) {
        const row = rows.get(shipClass.id)
        const { figures } = planning.evaluatePlan(planning.planOf(context.classById.get(shipClass.id)), context)
        const { variant, text } = await variantOf({ name: 'Unchanged', baseId: shipClass.id, alternatives: [planned(context.classById.get(shipClass.id), 'As it is')] })

        assert.ok(variant, `${row.ClassName}: ${text}`)
        for (const [what, figure] of [['Shipyards', shipClass], ['Class Planner', { sizeHS: figures.sizeHS.value, cost: figures.costBP.value, crew: figures.crew.value }], ['alternative', variant]]) {
          closeTo(figure.sizeHS, row.Size, `${row.ClassName} size, ${what}`)
          closeTo(figure.cost, row.Cost, `${row.ClassName} cost, ${what}`)
          closeTo(figure.crew, row.Crew, `${row.ClassName} crew, ${what}`)
        }
        assert.deepEqual([variant.commercial, variant.basis.status === 'confirmed'], [Boolean(row.Commercial), false])
      }
    })
    await check(`figures: ${label}: an unchanged alternative of every class has the parts of its SQL rows, and a refit to it or from it changes nothing and costs 0`, async () => {
      for (const shipClass of classes) {
        const { variant, components: own } = await variantOf({ name: 'Unchanged', baseId: shipClass.id, alternatives: [planned(context.classById.get(shipClass.id), 'As it is')] })
        const fitted = new Map(saved.query('select ComponentID as id, sum(NumComponent) as count from FCT_ClassComponent where ClassID = ? group by ComponentID').all(shipClass.id).map(({ id, count }) => [String(id), count]))

        assert.deepEqual(Object.keys(variant.counts).sort(), [...fitted.keys()].sort(), shipClass.name)
        for (const [id, count] of fitted) closeTo(variant.counts[id], count, `${shipClass.name}, component ${id}`)
        for (const [from, to] of [[shipClass, variant], [variant, shipClass]]) {
          const { changes, total } = refits.refitTotal(from, to, { ...components, ...own })

          assert.deepEqual([changes, total.value], [[], 0], shipClass.name)
        }
      }
    })
    await check(`yards: ${label}: an unchanged alternative of every class has its class's answer at each of ${yards.length} yards, design in place of capable, and is never ready now`, async () => {
      let compared = 0

      for (const shipClass of classes.filter(({ obsolete, shippingLine }) => !obsolete && !shippingLine)) {
        const answer = await variantOf({ name: 'Unchanged', baseId: shipClass.id, alternatives: [planned(context.classById.get(shipClass.id), 'As it is')] })

        for (const yard of yards) {
          const mine = refits.yardEligibility(yard, shipClass, 'build', contextOf())
          const its = refits.yardEligibility(yard, answer.variant, 'build', contextOf(answer))

          assert.notStrictEqual(its.state, 'capable')
          if (['design', 'busy', 'retool'].includes(its.state)) assert.ok(its.notes.length > 0, 'the yard does not say that the class must be designed first')
          if (yard.tooledId === shipClass.id) continue
          compared++
          assert.strictEqual(its.state === 'design' ? 'capable' : its.state, mine.state, `yard ${yard.id}, class ${shipClass.id}: ${its.reasons.join('; ')} | ${mine.reasons.join('; ')}`)
        }
      }
      assert.ok(compared > 0)
    })

    const { populationProductionModifiers: modifiersOf, yardParents: parents, operations, platformSources } = planner
    const readinessOf = (shipClass, answer = {}) => readiness.classReadiness({ yards, parents, shipClass, colonies: platformSources.colonies, modifiersOf, operations, components: { ...components, ...answer.components }, researched: { ...platformSources.researched, ...answer.researched }, context: contextOf(answer) })

    await check(`starts: ${label}: at every yard an unchanged alternative starts on its class's day, as design where that is today, and says that it is designed today`, async () => {
      for (const shipClass of classes.filter(({ obsolete, shippingLine }) => !obsolete && !shippingLine)) {
        const answer = await variantOf({ name: 'Unchanged', baseId: shipClass.id, alternatives: [planned(context.classById.get(shipClass.id), 'As it is')] })
        const mine = new Map(readinessOf(shipClass).map((row) => [row.yard.id, row]))

        for (const { yard, alternatives } of readinessOf(answer.variant, answer)) {
          assert.ok(alternatives.every(({ state }) => state !== 'now'), `${shipClass.name} is ready now at yard ${yard.id}`)
          const [standing] = alternatives

          if (yard.tooledId !== shipClass.id && yard.retoolId !== shipClass.id) {
            const [its] = mine.get(yard.id).alternatives

            assert.strictEqual(standing.state, its.state === 'now' ? 'design' : its.state, `yard ${yard.id}, class ${shipClass.id}`)
            if (its.state === 'dated') closeTo(standing.start.value, its.start.value, `yard ${yard.id}, class ${shipClass.id}`)
          }
          for (const { state, start, first, perYear } of alternatives.filter(({ state }) => state === 'design' || state === 'dated')) {
            starts[state]++
            for (const result of [start, first, perYear].filter((found) => found && found.status !== 'unavailable')) assert.ok(result.status !== 'confirmed' && result.assumptions.includes(readiness.DESIGN_FIRST), `yard ${yard.id}, class ${shipClass.id}: ${state} without the design as an assumption`)
          }
        }
      }
    })

    const base = context.classById.get(classes.find(({ id, obsolete }) => !obsolete && saved.query('select 1 from FCT_ClassComponent p join FCT_ShipDesignComponents c on c.SDComponentID = p.ComponentID where p.ClassID = ? and c.ComponentTypeID = ?').get(id, ENGINE)).id)
    const source = classes.find(({ id }) => id === base.id)
    const added = saved.query('select c.SDComponentID as id, c.Cost as cost, c.Size as size, p.NumComponent as count from FCT_ClassComponent p join FCT_ShipDesignComponents c on c.SDComponentID = p.ComponentID where p.ClassID = ? and c.ComponentTypeID = ? and c.Cost > 0').get(base.id, ENGINE)
    const more = planned(base, 'One more engine')

    more.parts = more.parts.map((part) => (part.id === added.id ? { ...part, count: part.count + 1 } : part))
    await check(`refit: ${label}: ${base.name} to the alternative with one more engine costs what the SQL rows give, and the way back is its own refit`, async () => {
      const answer = await variantOf({ name: 'Refit', baseId: base.id, alternatives: [more] })
      const { variant } = answer
      const all = { ...components, ...answer.components }
      const out = refits.refitTotal(source, variant, all)
      const back = refits.refitTotal(variant, source, all)
      const engines = out.changes.filter(({ id }) => id === added.id)

      assert.deepEqual([variant.baseId, variant.hypothetical, variant.counts[added.id]], [base.id, true, added.count + 1])
      assert.strictEqual(engines.length, 1)
      const addedBP = out.changes.filter(({ from, to }) => to > from).reduce((sum, { id, from, to }) => sum + (to - from) * saved.query('select Cost from FCT_ShipDesignComponents where SDComponentID = ?').get(id).Cost, 0)
      const grown = Math.abs(variant.sizeHS - rows.get(base.id).Size) / rows.get(base.id).Size

      assert.ok(addedBP >= added.cost - 1e-9 && variant.sizeHS > rows.get(base.id).Size)
      closeTo(out.total.value, addedBP * (1.2 + grown), 'the refit')
      for (const result of [out.added, out.overhead, out.surcharge, out.total, back.total, refits.refitCost(source, variant, all).minerals, refits.costShare(out.total, source)]) assert.strictEqual(result.status, 'assumed', result.rule.id)
      // The time rests on a rule that is an estimate, which is the weaker of the two.
      const time = refits.refitTime(out.total, m.provenance.envelope({ value: 100, status: 'confirmed', rule: 'production.shipRate', inputs: { present: ['a rate'] } }))

      assert.ok(time.status === 'estimated' && out.total.assumptions.every((text) => time.assumptions.includes(text)))
      assert.notStrictEqual(refits.refitTotal(source, classes.find(({ id }) => id !== source.id), components).total.status, 'assumed')
      assert.ok(back.total.value < out.total.value)
      assert.ok(!back.changes.some(({ id, addedBP: cost }) => id === added.id && cost > 0), 'the way back pays for an engine')
    })
    await check(`refit: ${label}: a part that is not designed yet goes at its typed cost and is named, and its minerals are not known`, async () => {
      const manual = { id: 'm1', name: 'Paper drive', typeId: ENGINE, unit: 'hs', size: 4, count: 2, cost: 30, crew: 1, powerDemand: null, military: true, minerals: Object.fromEntries(m.design.MINERALS.map((name) => [name, null])) }
      const answer = await variantOf({ name: 'Typed', baseId: base.id, alternatives: [planned(base, 'Typed part', { manual: [manual] })] })
      const { changes } = refits.refitTotal(source, answer.variant, { ...components, ...answer.components })
      const typed = changes.filter(({ name }) => name === 'Paper drive')

      const fresh = readinessOf(answer.variant, answer).flatMap(({ alternatives }) => alternatives)

      assert.deepEqual(answer.variant.undesigned.map(({ name }) => name), ['Paper drive'])
      assert.ok(fresh.some(({ state, start }) => state === 'undated' && start.inputs.missing.includes('research of Paper drive')), 'no yard waits for the research')
      for (const { state, start, first, perYear } of fresh) {
        assert.ok(['undated', 'blocked', 'unneeded'].includes(state), `an alternative with a part to research is ${state}`)
        assert.deepEqual([start, first].filter((result) => result && result.status !== 'unavailable').concat(perYear || []), [])
      }
      assert.deepEqual(typed.map(({ from, to, addedBP }) => [from, to, addedBP]), [[0, 2, 60]])
      assert.strictEqual(refits.refitCost(source, answer.variant, { ...components, ...answer.components }).minerals.status, 'unavailable')
    })
    await check(`propulsion: ${label}: a set replaces the engines and tanks of its class and leaves every other part`, async () => {
      const engine = context.components.get(added.id)
      const tank = [...context.components.values()].find(({ type }) => type.id === FUEL)
      const payload = classLinks.propulsionPayload(base, { engine, count: 3, tanks: [{ ...tank, count: 5 }] }, engine.name, context)
      const [plan] = payload.alternatives
      const typeOf = ({ id }) => context.components.get(id).type.id
      const rest = (parts) => parts.filter((part) => ![ENGINE, FUEL].includes(typeOf(part))).map(({ id, count }) => `${id} ${count}`).sort()

      assert.deepEqual(new Map(plan.parts.filter((part) => [ENGINE, FUEL].includes(typeOf(part))).map(({ id, count }) => [id, count])), new Map([[engine.id, 3], [tank.id, 5]]))
      assert.deepEqual(rest(plan.parts), rest(planning.planOf(base).parts))
      const { variant } = await variantOf(payload)

      assert.deepEqual([payload.baseId, plan.manual], [base.id, []])
      assert.deepEqual(variant.engines, [{ id: engine.id, name: engine.name, count: 3 }])
      assert.notStrictEqual(plan.name, engine.name)
    })
    await check(`propulsion: ${label}: an engine that is not designed yet keeps its size, BP and crew, and the speed is unknown, not 0`, async () => {
      const tank = [...context.components.values()].find(({ type }) => type.id === FUEL)
      const payload = classLinks.propulsionPayload(base, { engine: { sizeHS: 7, thrust: 1.5, cost: 44, crew: 9, commercial: false }, count: 2, tanks: [{ ...tank, count: 1 }] }, '7 HS x 1.5', context)
      const { variant } = await variantOf(payload)
      const evaluation = planning.evaluatePlan(payload.alternatives[0], context)

      assert.deepEqual(variant.undesigned.map(({ name }) => name), ['7 HS x 1.5'])
      assert.deepEqual(payload.alternatives[0].manual.map(({ size, count, cost, crew, military }) => [size, count, cost, crew, military]), [[7, 2, 44, 9, true]])
      assert.strictEqual(evaluation.figures.speedKmS.value, null)
    })

    const three = (...names) => ({ name: 'Study', baseId: base.id, alternatives: names.map((name) => planned(base, name)) })
    const record = await save(three('Fast', 'Long', 'Cheap'))
    const stateOf = (link, where) => planLinkState({ uuid: record.uuid, alternative: 2, name: 'Long', ...link }, read(where))
    const reworked = async (...names) => save(three(...names), { entry: read().entries.find(({ uuid }) => uuid === record.uuid) })
    const outline = ({ state, applies, position, name }) => [state, applies, position, name]

    await check(`identity: ${label}: an alternative is found where the link says, moved with a note, and by position when the link has no name`, async () => {
      assert.deepEqual(outline(stateOf({})), [PLAN_LINK.HELD, true, 2, 'Long'])
      await reworked('Long', 'Fast', 'Cheap')
      assert.deepEqual(outline(stateOf({})), [PLAN_LINK.MOVED, true, 1, 'Long'])
      assert.ok(stateOf({}).text)
      assert.deepEqual(outline(stateOf({ name: null })), [PLAN_LINK.HELD, true, 2, 'Fast'])
      assert.deepEqual(outline(stateOf({ alternative: null, name: null })), [PLAN_LINK.HELD, true, null, null])
    })
    await check(`identity: ${label}: no two links to an alternative share a class ID`, () => {
      const links = [{}, { alternative: 1 }, { name: 'Fast' }, { name: null }, { uuid: UUID }]

      assert.strictEqual(new Set(links.map((link) => stateOf(link).id)).size, links.length)
      assert.ok(links.every((link) => classLinks.isVariantId(stateOf(link).id)))
    })
    await check(`identity: ${label}: a renamed, a removed and an ambiguous alternative each has its own state and opens no other`, async () => {
      await reworked('Fast', 'Far', 'Cheap')
      assert.deepEqual(outline(stateOf({})).slice(0, 3), [PLAN_LINK.RENAMED, false, null])
      await reworked('Fast')
      assert.deepEqual(outline(stateOf({})).slice(0, 3), [PLAN_LINK.REMOVED, false, null])
      assert.deepEqual(outline(stateOf({ name: null })).slice(0, 3), [PLAN_LINK.REMOVED, false, null])
      await reworked('Long', 'Fast', 'Long')
      assert.deepEqual(outline(stateOf({})).slice(0, 3), [PLAN_LINK.SHARED, false, null])
    })
    await check(`identity: ${label}: another race, campaign or branch, an earlier save and a deleted plan are told`, async () => {
      for (const where of [{ ...scope, RaceID: raceId + 1 }, { ...scope, campaignId: 'c2' }, { ...scope, branchId: 'b2' }]) assert.deepEqual([stateOf({}, where).state, stateOf({}, where).applies], [PLAN_LINK.PLAN_MISSING, false])
      assert.deepEqual([stateOf({}, { ...scope, gameTime: 10 }).state, stateOf({}, { ...scope, gameTime: 10 }).applies], [PLAN_LINK.LATER, false])
      const { uuid, revision } = read().entries.find((entry) => entry.uuid === record.uuid)

      await repository.delete(scope, uuid, revision)
      assert.deepEqual([stateOf({}).state, stateOf({}).applies], [PLAN_LINK.PLAN_MISSING, false])
      assert.strictEqual(planLinkState({ uuid, alternative: 1, name: null }, { entries: [], error: 'damaged' }).state, PLAN_LINK.UNREADABLE)
    })
    await check(`identity: ${label}: an alternative whose saved class, or a part of it, is gone is not read as a class`, async () => {
      const extra = [...context.components.values()].find(({ id, type }) => type.id === FUEL && !base.entries.some(({ componentId }) => componentId === id))
      const payload = three('Fast')

      payload.alternatives[0].parts.push({ id: extra.id, count: 1 })
      const kept = await save(payload)
      const without = { ...context, classById: new Map([...context.classById].filter(([id]) => id !== base.id)) }
      const lacking = { ...context, components: new Map([...context.components].filter(([id]) => id !== extra.id)) }

      for (const [lost, state] of [[without, PLAN_LINK.CLASS_MISSING], [lacking, PLAN_LINK.UNRESOLVED]]) {
        const link = planLinkState({ uuid: kept.uuid, alternative: 1, name: 'Fast' }, plans.readClassPlans(repository, scope, lost))
        const answer = await loadVariant(database, race, link, lost)

        assert.deepEqual([answer.state, answer.applies, answer.variant], [state, false, null])
      }
    })
    await check(`identity: ${label}: a class that is gone and one of another race are told apart, and the other's name is not`, async () => {
      const other = saved.query('select ShipClassID as id, ClassName as name from FCT_ShipClass where GameID = ? and RaceID <> ? and length(ClassName) > 4').get(gameId, raceId)
      const states = await Promise.all([base.id, 999999999, other.id].map((id) => loadClassStanding(database, race, id)))

      assert.deepEqual(states.map(({ state }) => state), ['held', 'missing', 'other-race'])
      assert.ok(!JSON.stringify(states[2]).includes(other.name))
    })
  } finally {
    saved.close()
  }
}

const main = async () => {
  const names = { class: 'class-links', links: 'deep-links', design: 'design-data', plan: 'class-plan', plans: 'class-plans', provenance: 'provenance', refits: 'refits', readiness: 'shipyard-readiness', records: 'scenario-records' }
  const loaded = await loadUtilities(Object.values(names), { stubs: STUBS })
  const page = await loadPage('pages/shipyards', { stubs: STUBS })
  const m = Object.fromEntries(Object.entries(names).map(([key, name]) => [key, loaded[name]]))

  await keys(m)
  for (const save of [FIXTURE, PLAYED]) await saveChecks(m, page, save)
  if ([FIXTURE, PLAYED].every(({ file }) => fs.existsSync(path.resolve(__dirname, '..', file)))) await check('starts: the two saves have both a start that waits for the design alone and one on a later day', () => assert.ok(starts.design > 0 && starts.dated > 0, JSON.stringify(starts)))
  console.log(`\n${passed} of ${checks} checks passed`)
}

main().catch((error) => {
  console.error(error)
  process.exitCode = 1
})
