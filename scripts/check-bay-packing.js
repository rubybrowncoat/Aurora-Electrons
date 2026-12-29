/*
  Checks the craft roster and the bay packages of the Class Planner (utilities/bay-packing.js).

  bun scripts/check-bay-packing.js

  The oracles are independent of the module: the hangar capacity and flag the save stores for each class, the craft docked in each carrier, read by SQL, a search through every mix of bays on small rosters, and hand-worked rosters (one Hangar Deck holds 20 HS, one Boat Bay 5 HS and one small Boat Bay 1 HS). The saves of LINE_SAVE_FILES are read-only, and one that is not there is reported as skipped. One case needs other prices, which are written to a copy in the temp folder.

  Prints `N of N bay packing checks passed`; exit code 1 when a check fails.
*/
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { Database } from 'bun:sqlite'
import { MAX_CRAFT, MAX_ROSTER, bayPackages, craftOf, packRoster, rosterProblems } from '../src/renderer/utilities/bay-packing'
import { blankPlan, evaluatePlan, loadPlanContext, planOf, planProblems } from '../src/renderer/utilities/class-plan'
import { classPlanProblems } from '../src/renderer/utilities/class-plans'
import { blankManualRow } from '../src/renderer/utilities/manual-components'
import { markHypothetical } from '../src/renderer/utilities/tech-scenarios'
import assert from './lib/bounded-assert'
import { FIXTURE, LINE_SAVE_FILES, PLAYED } from './lib/fixtures'

const DECK = 26276
const BOAT_BAY = 33433
const SMALL_BAY = 62489
const COMMERCIAL_DECK = 65297
const KIND_TYPES = { military: 43, commercial: 58 }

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

const root = path.resolve(import.meta.dir, '..')
const near = (actual, expected) => typeof actual === 'number' && Math.abs(actual - expected) <= 1e-9 * Math.max(1, Math.abs(expected))
const closeTo = (actual, expected, what = '') => assert.ok(near(actual, expected), `${what} ${actual} != ${expected}`)
const open = (file) => {
  const saved = new Database(file, { readonly: true })

  return { saved, database: { query: async (sql, { replacements = {} } = {}) => [saved.query(sql).all(Object.fromEntries(Object.entries(replacements).map(([name, value]) => [`:${name}`, value])))] } }
}

const craft = (sizeHS, count = 1, extra = {}) => ({ key: `class:${sizeHS}`, name: `Craft of ${sizeHS} HS`, sizeHS, count, missing: sizeHS === null ? ['size of the craft'] : [], self: false, ...extra })
const takenOf = ({ rows }) => rows.map(({ taken, reason }) => [taken, reason])

// ---- The saves ---------------------------------------------------------------------------------------------------------

const HANGAR_CLASSES = 'select distinct s.GameID, s.RaceID, s.ShipClassID, s.ParasiteCapacity, s.CommercialHangar from FCT_ShipClass s inner join FCT_ClassComponent p on p.ClassID = s.ShipClassID inner join FCT_ShipDesignComponents c on c.SDComponentID = p.ComponentID where c.ComponentTypeID in (43, 58) and p.NumComponent > 0'
const ABOARD = 'select s.MothershipID as host, h.ShipClassID as carrier, h.GameID, h.RaceID, c.ShipClassID as id, c.Size as size, count(*) as count from FCT_Ship s inner join FCT_Ship h on h.ShipID = s.MothershipID and h.GameID = s.GameID inner join FCT_ShipClass c on c.ShipClassID = s.ShipClassID group by s.MothershipID, c.ShipClassID order by s.MothershipID, c.ShipClassID'
const DAMAGED = 'select distinct d.ShipID as host from FCT_DamagedComponent d inner join FCT_ShipDesignComponents c on c.SDComponentID = d.ComponentID where c.ComponentTypeID in (43, 58)'
const seen = { classes: 0, hosts: 0, ships: 0, commercial: 0 }

// The line saves hold no commercial carrier, and this one does.
for (const file of [...LINE_SAVE_FILES, 'AuroraDB-331-watem-harvestbalance.db']) {
  const full = path.join(root, 'saves', file)

  if (!fs.existsSync(full)) {
    console.log(`SKIP ${file} is not present`)
    continue
  }

  await check(`The bays of ${file} hold what the save stores, and each carrier takes what is aboard and no more`, async () => {
    const { saved, database } = open(full)

    try {
      const carriers = saved.query(HANGAR_CLASSES).all()
      const damaged = new Set(saved.query(DAMAGED).all().map(({ host }) => host))
      const hosts = Map.groupBy(saved.query(ABOARD).all(), ({ host }) => host)
      const evaluations = new Map()

      for (const [key, rows] of Map.groupBy(carriers, ({ GameID, RaceID }) => `${GameID}:${RaceID}`)) {
        const [GameID, RaceID] = key.split(':').map(Number)
        const context = await loadPlanContext(database, { GameID, RaceID })

        for (const { ShipClassID, ParasiteCapacity, CommercialHangar } of rows) {
          const evaluation = evaluatePlan(planOf(context.classById.get(ShipClassID)), context)
          const { bays, capacityHS, status } = packRoster(evaluation, [])

          closeTo(capacityHS, ParasiteCapacity, `class ${ShipClassID}`)
          assert.equal(bays.kind, CommercialHangar ? 'commercial' : 'military')
          assert.equal(status, 'empty')
          evaluations.set(ShipClassID, { evaluation, context, capacity: ParasiteCapacity })
          seen.classes++
          if (CommercialHangar) seen.commercial++
        }
      }

      for (const [host, rows] of hosts) {
        if (damaged.has(host)) continue
        const { evaluation, context, capacity } = evaluations.get(rows[0].carrier)
        const roster = rows.map(({ id, count }) => ({ type: 'class', id, count }))
        const rosterCraft = craftOf(roster, { classById: context.classById, fits: [], carrier: null, nameOf: String })
        const packing = packRoster(evaluation, rosterCraft)
        const used = rows.reduce((sum, { size, count }) => sum + size * count, 0)

        assert.ok(packing.status === 'fits' || packing.status === 'exact', `host ${host} ${packing.status}`)
        assert.deepEqual(packing.rows.map(({ taken }) => taken), rows.map(({ count }) => count))
        closeTo(packing.usedHS, used, `host ${host}`)
        closeTo(packing.freeHS + used, capacity, `host ${host}`)

        // More of the first craft than the carrier can hold: only what the space allows is taken.
        const [first] = rows
        const most = Math.floor(capacity / first.size + 1e-9)
        const over = packRoster(evaluation, [{ ...rosterCraft[0], count: most + 3 }])

        assert.equal(over.status, 'over-capacity')
        assert.deepEqual(takenOf(over), [[most, 'full']])
        seen.hosts++
        seen.ships += rows.reduce((sum, { count }) => sum + count, 0)
      }
    } finally {
      saved.close()
    }
  })
}

await check('The saves hold carriers with craft aboard', () => assert.ok(seen.classes > 0 && seen.hosts > 0))
if (!seen.commercial) console.log('SKIP no save with a commercial carrier is present')

// ---- Hand-worked rosters -------------------------------------------------------------------------------------------------

const fixture = path.join(root, FIXTURE.file)

if (fs.existsSync(fixture)) {
  const { saved, database } = open(fixture)
  const scope = { GameID: FIXTURE.gameId, RaceID: FIXTURE.raceId }
  const context = await loadPlanContext(database, scope)
  const blank = blankPlan(context)
  const withBays = (...bays) => ({ ...blank, parts: [...blank.parts, ...bays.map(([id, count]) => ({ id, count }))] })
  const pack = (plan, roster) => packRoster(evaluatePlan(plan, context), roster)
  const carrier = withBays([DECK, 1], [BOAT_BAY, 1])

  await check('Empty roster: said as such, with the whole capacity left', () => {
    const { status, capacityHS, neededHS, usedHS, freeHS, rows } = pack(carrier, [])

    assert.deepEqual({ status, capacityHS, neededHS, usedHS, freeHS, rows }, { status: 'empty', capacityHS: 25, neededHS: 0, usedHS: 0, freeHS: 25, rows: [] })
    assert.equal(pack(blank, []).capacityHS, 0)
  })

  await check('Exact fit: a craft spans two bays, and nothing is left', () => {
    const one = pack(carrier, [craft(25)])
    const several = pack(carrier, [craft(0.1, 3), craft(4.7), craft(20)])

    for (const packing of [one, several]) {
      assert.equal(packing.status, 'exact')
      assert.equal(packing.freeHS, 0)
    }
    assert.deepEqual(takenOf(several), [[3, null], [1, null], [1, null]])
    assert.equal(pack(carrier, [craft(24.99)]).status, 'fits')
  })

  await check('Nearly full is not exact: four Raiders of 249.91 t in 1,000 t leave 0.36 t', () => {
    const { size } = saved.query('select Size as size from FCT_ShipClass where ShipClassID = 63035').get()
    const packing = pack(withBays([DECK, 1]), [craft(size, 4)])

    assert.equal((size * 50).toFixed(2), '249.91')
    assert.equal(packing.status, 'fits')
    assert.deepEqual(takenOf(packing), [[4, null]])
    closeTo(packing.freeHS, 20 - 4 * size)
    assert.equal((packing.freeHS * 50).toFixed(2), '0.36')
  })

  await check('One craft larger than all bays is turned away, and the others still fit', () => {
    const packing = pack(carrier, [craft(25.01), craft(5, 2)])

    assert.equal(packing.status, 'oversized')
    assert.deepEqual(takenOf(packing), [[0, 'oversized'], [2, null]])
    assert.deepEqual([packing.usedHS, packing.freeHS], [10, 15])
    closeTo(packing.spareHS, 25 - 35.01)
  })

  await check('Unknown: a craft without a size leaves the roster open, and no result says a craft can launch, land or recover', () => {
    const packing = pack(carrier, [craft(5), craft(null), craft(5, 2), craft(30)])

    assert.equal(packing.status, 'oversized')
    assert.deepEqual(takenOf(packing), [[1, null], [null, 'size'], [null, 'space'], [0, 'oversized']])
    assert.deepEqual([packing.neededHS, packing.usedHS, packing.freeHS, packing.spareHS], [null, null, null, null])
    assert.equal(pack(carrier, [craft(5), craft(null)]).status, 'unknown')
    assert.equal(pack(carrier, [craft(null), craft(13, 2)]).status, 'over-capacity')
    for (const roster of [[], [craft(25)], [craft(5)], [craft(null)]]) {
      const { docking } = pack(carrier, roster)

      assert.equal(docking.status, 'unavailable')
      assert.equal(docking.value, null)
      assert.ok(docking.inputs.missing.length > 0)
    }
  })

  await check('Unknown: a manual bay has no known capacity, so nothing is judged', () => {
    const plan = { ...carrier, manual: [{ ...blankManualRow(), id: 'manual-1', name: 'Large deck', typeId: 43, unit: 'hs', size: 30, cost: 150, crew: 10, count: 1 }] }

    assert.deepEqual(planProblems(plan), [])
    const packing = pack(plan, [craft(5)])

    assert.equal(packing.status, 'unknown')
    assert.deepEqual([packing.capacityHS, packing.freeHS], [null, null])
    assert.deepEqual(takenOf(packing), [[null, 'bays']])
    assert.ok(packing.missing.some((text) => text.includes('Large deck')))
    assert.equal(bayPackages(plan, context, [craft(5)], 'military').reason, 'unknown')
  })

  await check('Unknown: a bay that stores no capacity leaves every row unknown', () => {
    const evaluation = evaluatePlan(carrier, context)
    const empty = { ...evaluation, entries: evaluation.entries.map((entry) => (entry.component.id === DECK ? { ...entry, component: { ...entry.component, quantities: { ...entry.component.quantities, hangarHS: 0 } } } : entry)) }
    const packing = packRoster(empty, [craft(1), craft(null), craft(30)])

    assert.equal(packing.status, 'unknown')
    assert.deepEqual(takenOf(packing), [[null, 'bays'], [null, 'bays'], [null, 'bays']])
    assert.deepEqual([packing.capacityHS, packing.usedHS, packing.freeHS, packing.spareHS], [null, null, null, null])
    assert.deepEqual(packing.rows.map(({ leftHS }) => leftHS), [null, null, null])
  })

  await check('Beside a craft of unknown size no row gives a space left', () => {
    const packing = pack(carrier, [craft(8, 4), craft(null)])

    assert.deepEqual(takenOf(packing), [[3, 'full'], [null, 'size']])
    assert.deepEqual(packing.rows.map(({ leftHS }) => leftHS), [null, null])
    assert.equal(pack(carrier, [craft(8, 4)]).rows[0].leftHS, 1)
    assert.equal(packing.rows[1].fit.value, null)
  })

  await check('A fit is no stronger than the size of a planned craft, and names what that rests on', () => {
    const boat = { ...blank, armourId: null, layers: 1 }
    const evaluation = evaluatePlan(boat, context)
    const ahead = { ...evaluation, figures: { ...evaluation.figures, sizeHS: markHypothetical(evaluation.figures.sizeHS, ['Level to be researched']) } }
    const read = craftOf([{ type: 'class', id: 63035, count: 1 }, { type: 'alternative', id: 'a2', count: 1 }], { classById: context.classById, fits: [{ key: 'a2', name: 'Boat', evaluation: ahead }], carrier: 'a1', nameOf: String })
    const packing = pack(carrier, read)

    assert.equal(packing.status, 'fits')
    assert.deepEqual([packing.fit.value, packing.fit.status], [true, 'assumed'])
    assert.ok(packing.fit.assumptions.includes('Level to be researched'))
    assert.deepEqual(packing.rows.map(({ fit }) => fit.status), ['confirmed', 'assumed'])
    assert.equal(pack(carrier, read.slice(0, 1)).fit.status, 'confirmed')
    // Behind the planned craft, one that fits rests on its size, and one larger than all bays does not.
    assert.deepEqual(pack(carrier, [read[1], read[0], craft(30)]).rows.map(({ fit }) => fit.status), ['assumed', 'assumed', 'confirmed'])
  })

  await check('No bays and mixed bays are results of their own', () => {
    assert.equal(pack(blank, [craft(5)]).status, 'none')
    assert.deepEqual(takenOf(pack(blank, [craft(5), craft(null)])), [[0, 'none'], [0, 'none']])
    const mixed = pack(withBays([DECK, 1], [COMMERCIAL_DECK, 1]), [craft(5)])

    assert.equal(mixed.status, 'unsupported')
    assert.deepEqual(takenOf(mixed), [[null, 'unsupported']])
  })

  await check('Craft are loaded in the order of the list', () => {
    const [large, small] = [craft(8, 3), craft(5, 3)]

    // 25 HS: three of 8 leave 1, or three of 5 leave 10, which takes one of 8.
    assert.deepEqual(takenOf(pack(carrier, [large, small])), [[3, null], [0, 'full']])
    assert.deepEqual(takenOf(pack(carrier, [small, large])), [[3, null], [1, 'full']])
  })

  await check('A class, an alternative and a class that is gone read as craft with their own size', () => {
    const [shipClass] = context.classes
    const evaluation = evaluatePlan(carrier, context)
    const fits = [{ key: 'a1', name: 'Boat', evaluation }, { key: 'a2', name: 'Lost', evaluation: evaluatePlan({ ...carrier, parts: [{ id: 999999999, count: 1 }] }, context) }]
    const read = craftOf([{ type: 'class', id: shipClass.id, count: 2 }, { type: 'class', id: 999999999, count: 1 }, { type: 'alternative', id: 'a1', count: 1 }, { type: 'alternative', id: 'a2', count: 1 }], { classById: context.classById, fits, carrier: 'a1', nameOf: String })
    const stored = saved.query('select Size from FCT_ShipClass where ShipClassID = ?').get(shipClass.id).Size

    assert.deepEqual(read.map(({ sizeHS, count, self }) => [sizeHS, count, self]), [[stored, 2, false], [null, 1, false], [evaluation.figures.sizeHS.value, 1, true], [null, 1, false]])
    assert.ok(read[1].missing.length && read[3].missing.length)
  })

  // ---- Packages ----------------------------------------------------------------------------------------------------------

  const OFFERED = 'select c.SDComponentID as id, c.Size as hs, c.ComponentValue as holds, c.Cost as bp from FCT_ShipDesignComponents c inner join FCT_RaceTech t on t.TechID = c.SDComponentID and t.GameID = ? and t.RaceID = ? and t.Obsolete = 0 where c.ComponentTypeID = ? and c.GameID in (0, ?)'

  // Every mix that holds `need`, none with a bay more than would be needed of its design alone.
  const everyMix = (designs, need) => designs.reduce((mixes, design) => mixes.flatMap((mix) => Array.from({ length: Math.ceil(need / design.holds) + 1 }, (_item, count) => ({ counts: [...mix.counts, [design.id, count]], hs: mix.hs + count * design.hs, bp: mix.bp + count * design.bp, holds: mix.holds + count * design.holds, number: mix.number + count }))), [{ counts: [], hs: 0, bp: 0, holds: 0, number: 0 }]).filter(({ holds }) => holds >= need)
  const least = (mixes, keys) => mixes.reduce((best, mix) => {
    const key = keys.find((name) => !near(mix[name], best[name]))

    return key && mix[key] < best[key] ? mix : best
  })
  const ROSTERS = [[craft(0.4)], [craft(1)], [craft(2.5, 3)], [craft(5, 2), craft(1.2)], [craft(4.99845166586403, 5)], [craft(19.9993754585703, 2)], [craft(20.5)], [craft(7.3, 7), craft(2.1, 2)]]

  // Compares the packages of a plan with the search through every mix, on the rows the save offers.
  const compare = (database_, context_, plan) => {
    let apart = 0

    for (const roster of ROSTERS) {
      const need = roster.reduce((sum, { sizeHS, count }) => sum + sizeHS * count, 0)

      for (const [kind, typeId] of Object.entries(KIND_TYPES)) {
        const designs = database_.query(OFFERED).all(scope.GameID, scope.RaceID, typeId, scope.GameID)
        const mixes = everyMix(designs, need)
        const { packages, reason } = bayPackages(plan, context_, roster, kind)

        assert.ok(designs.length > 0)
        assert.equal(reason, null)
        for (const [goal, keys] of [['lightest', ['hs', 'bp', 'number']], ['cheapest', ['bp', 'hs', 'number']]]) {
          const best = least(mixes, keys)
          const given = packages.filter(({ goals }) => goals.includes(goal))

          assert.equal(given.length, 1)
          const [{ picks, proved, packing, evaluation, plan: next }] = given
          const count = (id) => picks.find(({ component }) => component.id === id)?.count ?? 0
          const total = (key) => designs.reduce((sum, design) => sum + design[key] * count(design.id), 0)

          for (const key of ['hs', 'bp']) closeTo(total(key), best[key], `${goal} ${kind} ${need} ${key}`)
          assert.equal(picks.reduce((sum, item) => sum + item.count, 0), best.number)
          assert.ok(proved)
          assert.ok(total('holds') >= need)
          closeTo(evaluation.figures.hangarHS.value, total('holds'))
          closeTo(packing.spareHS, total('holds') - need)
          assert.equal(packing.bays.kind, kind)
          // Every other part of the plan stays.
          assert.deepEqual(next.parts.filter(({ id }) => !designs.some((design) => design.id === id)), plan.parts.filter(({ id }) => ![DECK, BOAT_BAY, SMALL_BAY, COMMERCIAL_DECK].includes(id)))
        }
        if (packages.length > 1) apart++
      }
    }

    return apart
  }

  await check('The lightest and the cheapest bays are those of a search through every mix', () => compare(saved, context, withBays([DECK, 3], [BOAT_BAY, 1])))

  await check('With a light dear bay and a heavy cheap one the two packages part, and each is still the best', async () => {
    const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'ae-bay-packing-'))
    const copy = path.join(folder, 'prices.db')

    try {
      fs.copyFileSync(fixture, copy)
      const edit = new Database(copy)

      edit.query('update FCT_ShipDesignComponents set Size = 6.5, Cost = 11 where SDComponentID = ?').run(BOAT_BAY)
      edit.close()
      const priced = open(copy)

      try {
        assert.ok(compare(priced.saved, await loadPlanContext(priced.database, scope), withBays([DECK, 1])) > 0)
      } finally {
        priced.saved.close()
      }
    } finally {
      fs.rmSync(folder, { recursive: true, force: true })
    }
  })

  await check('A package on a saved carrier is the whole ship anew: its speed follows its size', () => {
    const { id, power } = saved.query('select s.ShipClassID as id, sum(p.NumComponent * c.ComponentValue) as power from FCT_ShipClass s inner join FCT_ClassComponent p on p.ClassID = s.ShipClassID inner join FCT_ShipDesignComponents c on c.SDComponentID = p.ComponentID where s.GameID = ? and s.RaceID = ? and s.ParasiteCapacity > 0 and c.ComponentTypeID = 1 group by s.ShipClassID order by s.ParasiteCapacity limit 1').get(scope.GameID, scope.RaceID)
    const shipClass = context.classById.get(id)
    const { packages: [{ evaluation }] } = bayPackages(planOf(shipClass), context, [craft(20, 30)], 'military')
    const { sizeHS, speedKmS, crew, armourHS } = evaluation.figures
    const before = evaluatePlan(planOf(shipClass), context).figures
    // The hull by hand: the parts at their stored sizes, and armour that covers a sphere of the hull's volume, a quarter of its surface for each layer.
    const partOf = (part) => saved.query('select Size, ComponentTypeID as type, ComponentValue as rating from FCT_ShipDesignComponents where SDComponentID = ?').get(part)
    const parts = evaluation.entries.map(({ component, count }) => ({ ...partOf(component.id), count }))
    const bare = parts.filter(({ type }) => type !== 11).reduce((sum, { Size, count }) => sum + Size * count, 0)
    const armour = parts.find(({ type }) => type === 11)
    const { layers } = saved.query('select ArmourThickness as layers from FCT_ShipClass where ShipClassID = ?').get(id)
    let hull = bare

    for (let pass = 0; pass < 500; pass++) hull = bare + layers * 4 * Math.PI * (0.75 * hull / Math.PI) ** (2 / 3) / 4 / armour.rating * armour.Size

    assert.ok(Math.abs(sizeHS.value - hull) < 1e-6 * hull, `${sizeHS.value} != ${hull}`)
    assert.ok(hull > shipClass.sizeHS + 500 && crew.value > shipClass.crew && armourHS.value > before.armourHS.value)
    assert.equal(speedKmS.value, Math.min(270000, Math.floor(power / hull * 1000)))
  })

  await check('A package can change the type of the class: a military bay makes it military, a commercial one leaves it commercial', () => {
    const militaryFlag = (id) => saved.query('select MilitarySystem as military from FCT_ShipDesignComponents where SDComponentID = ?').get(id).military
    const { id } = saved.query('select ShipClassID as id from FCT_ShipClass where GameID = ? and RaceID = ? and Commercial = 1 and Size > 5 order by ShipClassID limit 1').get(scope.GameID, scope.RaceID)
    const typeOf = (plan, kind) => bayPackages(plan, context, [craft(5)], kind).packages.map(({ evaluation }) => evaluation.classification.commercial)
    const hauler = planOf(context.classById.get(id))

    assert.deepEqual([DECK, BOAT_BAY, SMALL_BAY, COMMERCIAL_DECK].map(militaryFlag), [1, 1, 1, 0])
    assert.deepEqual([typeOf(hauler, 'military'), typeOf(hauler, 'commercial')], [[false], [true]])
    assert.equal(evaluatePlan(carrier, context).classification.commercial, false)
    assert.deepEqual(typeOf(carrier, 'commercial'), [true])
  })

  await check('Without a package the reason is given', () => {
    const reasonOf = (plan, roster, kind = 'military') => {
      const { packages, reason, missing } = bayPackages(plan, context, roster, kind)

      assert.equal(packages.length, 0)

      return [reason, missing.length > 0]
    }

    assert.deepEqual(reasonOf(carrier, []), ['empty', false])
    assert.deepEqual(reasonOf(carrier, [craft(5, 1, { self: true })]), ['self', false])
    assert.deepEqual(reasonOf(carrier, [craft(5), craft(null)]), ['unknown', true])
    assert.deepEqual(reasonOf({ ...carrier, noArmour: true }, [craft(5)]), ['shell', false])
    assert.equal(bayPackages({ ...carrier, noArmour: true }, context, [craft(5)], 'commercial').packages.length, 1)
  })
  saved.close()
} else {
  console.log(`SKIP ${FIXTURE.file} is not present`)
}

const played = path.join(root, PLAYED.file)

if (fs.existsSync(played)) {
  await check('A race without a researched bay is offered none', async () => {
    const { saved, database } = open(played)

    try {
      const context = await loadPlanContext(database, { GameID: PLAYED.gameId, RaceID: PLAYED.raceId })
      const known = saved.query('select count(*) as n from FCT_RaceTech where GameID = ? and RaceID = ? and TechID in (26276, 33433, 62489, 65297)').get(PLAYED.gameId, PLAYED.raceId).n

      assert.equal(known, 0)
      for (const kind of Object.keys(KIND_TYPES)) assert.equal(bayPackages(blankPlan(context), context, [craft(5)], kind).reason, 'research')
    } finally {
      saved.close()
    }
  })
} else {
  console.log(`SKIP ${PLAYED.file} is not present`)
}

// ---- The stored roster -----------------------------------------------------------------------------------------------------

await check('A stored roster is validated, and a plan saved before there was one still opens', () => {
  const plan = { name: 'Alternative 1', baseId: null, noArmour: false, armourId: null, layers: 1, months: 12, parts: [], manual: [], jump: { mode: 'fitted' }, cloak: { mode: 'fitted' } }
  const payload = { name: 'Carrier', baseId: null, alternatives: [plan] }
  const row = { type: 'class', id: 7, count: 2 }
  const roster = (...rows) => ({ version: 1, craft: rows })

  assert.deepEqual(classPlanProblems(payload), [])
  assert.deepEqual(classPlanProblems({ ...payload, roster: roster(row, { type: 'alternative', id: 1, count: 1 }) }), [])
  assert.deepEqual(rosterProblems(roster(), 1), [])
  const refused = [null, [], { craft: [] }, { version: 2, craft: [] }, { ...roster(), more: 1 }, roster(null), roster({ ...row, count: 0 }), roster({ ...row, count: 1.5 }), roster({ ...row, count: MAX_CRAFT + 1 }), roster({ ...row, id: 0 }), roster({ ...row, type: 'fleet' }), roster({ ...row, name: 'x' }), roster({ type: 'alternative', id: 2, count: 1 }), roster(row, row), roster(...Array.from({ length: MAX_ROSTER + 1 }, (_item, index) => ({ ...row, id: index + 1 })))]

  for (const given of refused) assert.ok(classPlanProblems({ ...payload, roster: given }).length > 0, JSON.stringify(given))
})

console.log(`Read ${seen.classes} classes with bays (${seen.commercial} commercial) and ${seen.hosts} carriers with ${seen.ships} craft aboard`)
console.log(`${passed} of ${checks} bay packing checks passed`)
