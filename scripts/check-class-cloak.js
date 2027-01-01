/*
  Checks the cloak of a planned class (utilities/class-cloak.js): the construction rule against every stored cloak of the line's saves and hand-worked figures, the size that settles with the hull against bisection and beside the jump drive and quarters providers, a saved cloak that differs from the rule beside a hypothetical one, the choices that stay unknown, and the signatures against the stored class figures.

  bun scripts/check-class-cloak.js

  Reads the saves of saves/ read-only; one that is not there is reported as skipped. Prints `N of N class cloak checks passed`; exit code 1 when a check fails.
*/
import fs from 'node:fs'
import path from 'node:path'
import { Database } from 'bun:sqlite'
import { NO_CLOAK, cloakDesign, fitCloak, hullSignatures, hypotheticalCloak, importedCloak } from '../src/renderer/utilities/class-cloak'
import { classCrew } from '../src/renderer/utilities/class-crew'
import { sizeClassHull } from '../src/renderer/utilities/class-hull'
import { jumpDriveProvider } from '../src/renderer/utilities/class-jump'
import { COMPONENT_TYPES, MINERALS, loadClassDesigns, loadQuartersDesigns, manualComponent, recomputedComponent } from '../src/renderer/utilities/design-data'
import { quartersProvider } from '../src/renderer/utilities/quarters-packages'
import { NO_RACE_TECH, buildRaceTech, loadRaceTech } from '../src/renderer/utilities/race-tech'
import { loadTechChoices } from '../src/renderer/utilities/tech-scenarios'
import assert from './lib/bounded-assert'
import { LINE_SAVE_FILES } from './lib/fixtures'

const source = { gameId: 1, raceId: 2, openId: 3 }
const part = (id, typeId, sizeHS, cost, quantities = {}) => recomputedComponent({ id, typeId, sizeHS, cost, quantities, crew: 0, powerDemand: 0 }, { source, rule: 'component.recomputed' })
const row = (component, count = 1) => Object.freeze({ component, count })
const plate = part(11, 11, 1, 5, { armourRating: 4 })
const shipOf = (bareHS, extra = []) => Object.freeze({ source, sizeHS: bareHS, cost: 50, armourThickness: 1, entries: Object.freeze([row(part(1, 69, bareHS, 50)), ...extra, row(plate)]) })
const near = (actual, expected, tolerance = 1e-9) => assert.ok(typeof actual === 'number' && Math.abs(actual - expected) <= tolerance * Math.max(1, Math.abs(expected)), `${actual} != ${expected}`)
const unknown = (result) => {
  assert.equal(result.status, 'unavailable')
  assert.equal(result.value, null)
}

const techRow = (TechTypeID, TechSystemID, AdditionalInfo, DevelopCost = AdditionalInfo) => ({ TechTypeID, TechSystemID, AdditionalInfo, DevelopCost, Name: `Level ${TechSystemID}`, GameID: 0, Obsolete: 0 })
const researched = [techRow(153, 1, 3), techRow(153, 2, 6), techRow(154, 3, 0.2, 1), techRow(154, 4, 0.1, 2), techRow(155, 5, 25, 1), techRow(155, 6, 12, 2)]
const tech = buildRaceTech(researched)

// The hull of one layer of rating 4 plate at 1 HS each over `bare`: S = bare + π r² / 4 for a sphere of S × 3 / 4π, by bisection.
const settled = (bare) => {
  let low = bare
  let high = bare * 3

  for (let step = 0; step < 200; step++) {
    const middle = (low + high) / 2

    if (bare + Math.PI * (middle * 0.75 / Math.PI) ** (2 / 3) / 4 > middle) low = middle
    else high = middle
  }

  return low
}

let checks = 0
let passed = 0
const check = (name, test) => {
  checks++
  try {
    test()
    passed++
  } catch (error) {
    console.error(`FAIL ${name}`, error)
    process.exitCode = 1
  }
}

check('Hand-worked cloaks: BP to one decimal, crew ties to the even number and HTK per full 5 HS', () => {
  const figures = (sizeHS) => {
    const { value } = cloakDesign({ sizeHS, efficiency: 6, reduction: 0.1 })

    return [value.capacityHS, value.cost, value.crew, value.htk, value.minerals.Corbomite, value.minerals.Duranium]
  }

  assert.deepEqual(figures(31), [186, 480.5, 62, 6, 480.5, 0])
  assert.deepEqual(figures(4.9), [29.4, 12, 10, 0, 12, 0])
  assert.deepEqual(figures(1.25), [7.5, 0.8, 2, 0, 0.8, 0])
  assert.deepEqual(figures(0.75), [4.5, 0.3, 2, 0, 0.3, 0])
  assert.deepEqual(figures(5), [30, 12.5, 10, 1, 12.5, 0])
})

check('The cloak is sized for the hull that includes it, not the one before it was fitted', () => {
  const { hull, cloak, covers, signatures } = fitCloak(shipOf(100), hypotheticalCloak(tech, { source }))
  let size = 12

  while (6 * size < settled(100 + size)) size++
  assert.equal(size, 22)
  assert.ok(6 * 18 >= settled(100), '18 HS would cover the hull without a cloak')
  assert.equal(cloak.size.value, 22)
  near(hull.result.value.sizeHS, settled(122))
  near(hull.result.value.cost, 50 + 242 + 5 * (settled(122) - 122))
  assert.equal(covers.value, true)
  assert.equal(covers.status, 'assumed')
  near(signatures.crossSection.value, settled(122) * 0.1)
  near(signatures.uncloaked.value, settled(122))
  assert.equal(signatures.crossSection.status, 'assumed')
  assert.equal(signatures.cloaked, true)
})

check('A hull beyond the largest cloak settles, but is not covered and shows its full size', () => {
  const { hull, cloak, covers, signatures } = fitCloak(shipOf(1000), hypotheticalCloak(tech, { source }))

  assert.equal(cloak.size.value, 100)
  near(hull.result.value.sizeHS, settled(1100))
  assert.equal(covers.value, false)
  near(signatures.crossSection.value, settled(1100))
  assert.equal(signatures.cloaked, false)
})

check('Sizes run from the minimum in steps of 1 HS and stay below 101 HS. No researched minimum is 30 HS', () => {
  const fractional = hypotheticalCloak(buildRaceTech([...researched, techRow(155, 7, 0.1, 9)]), { source })
  const none = hypotheticalCloak(buildRaceTech(researched.filter(({ TechTypeID }) => TechTypeID !== 155)), { source })

  assert.deepEqual([fractional.minimumHS, fractional.maximumHS], [0.1, 100.1])
  assert.equal(fitCloak(shipOf(1), fractional).cloak.size.value, 1.1)
  assert.deepEqual([none.minimumHS, none.maximumHS], [30, 100])
  assert.equal(fitCloak(shipOf(1), none).cloak.size.value, 30)
})

check('A missing level or figure, or technology that was not read, leaves the hull, cover and signatures unknown', () => {
  const without = (type) => buildRaceTech(researched.filter(({ TechTypeID }) => TechTypeID !== type))

  for (const raceTech of [without(153), without(154), NO_RACE_TECH, buildRaceTech([...researched, techRow(155, 8, null, 9)])]) {
    const choice = hypotheticalCloak(raceTech, { source })
    const { hull, cloak, covers, signatures } = fitCloak(shipOf(100), choice)

    assert.equal(choice.minimumHS, null)
    assert.equal(hull.status, 'unresolved')
    assert.equal(cloak, null)
    for (const result of [hull.result, covers, signatures.crossSection, signatures.uncloaked, signatures.thermal.full, signatures.em.shields]) unknown(result)
    assert.equal(signatures.cloaked, null)
  }
})

check('The floor holds under a strong cloak, and an unknown rating, engine or untyped part is not read as none', () => {
  const engine = part(2, 1, 5, 10, { enginePower: 50, thermalRating: 0.5 })
  const ship = shipOf(20, [row(engine, 2)])
  const strong = fitCloak(ship, hypotheticalCloak(buildRaceTech([...researched, techRow(154, 9, 0.005, 9)]), { source })).signatures
  const plain = fitCloak(ship, NO_CLOAK)
  const unrated = fitCloak(ship, importedCloak(part(3, 46, 20, 1, { cloakCapacityHS: 500 }))).signatures
  const cold = hullSignatures(sizeClassHull(shipOf(20, [row(part(4, 1, 5, 10, { enginePower: 50 }))])))
  const untyped = hullSignatures(sizeClassHull(shipOf(20, [row(manualComponent({ id: 'm', sizeHS: 1, cost: 1 }))])))

  assert.equal(strong.crossSection.value, 0.3)
  assert.equal(strong.thermal.full.value, 50)
  assert.equal(plain.covers, null)
  assert.equal(plain.signatures.cloaked, false)
  near(plain.signatures.crossSection.value, settled(30))
  unknown(unrated.crossSection)
  assert.equal(unrated.cloaked, null)
  near(unrated.uncloaked.value, settled(50))
  unknown(cold.thermal.full)
  near(cold.crossSection.value, settled(25))
  unknown(untyped.thermal.full)
  unknown(untyped.crossSection)
  near(untyped.uncloaked.value, settled(21))
})

const databaseOf = (raw) => ({ query: async (sql, { replacements } = {}) => [replacements ? raw.query(sql).all(replacements) : raw.query(sql).all()] })

// A made-up save of one class of 100 HS whose race holds a single cloak, which covers 250 per HS where its level gives 600.
const invented = new Database(':memory:', { strict: true })
const context = { GameID: 1, RaceID: 2 }
// The columns the loader reads for typed quantities, which grow with the component contract.
const typed = [...new Set(Object.values(COMPONENT_TYPES).flatMap(({ quantities }) => quantities.map(({ column }) => column)))].join(', ')

invented.exec(`
  create table FCT_System (SystemID, SystemNumber, Age, AbundanceModifier, Stars, DustDensity, SystemTypeID, GameID, SolSystem);
  create table FCT_Increments (IncrementID, GameTime, GameID);
  create table FCT_Game (GameID, GameTime);
  create table FCT_Race (GameID, RaceID, CrewDesignEfficiency, SpecialNPRID);
  create table FCT_RaceTech (GameID, RaceID, TechID, Obsolete);
  create table FCT_TechSystem (TechSystemID, GameID, TechTypeID, Name, ComponentName, AdditionalInfo, AdditionalInfo2, DevelopCost);
  create table FCT_ShipClass (ShipClassID, GameID, RaceID, OtherRaceClassID, ClassName, Size, Cost, Crew, Commercial, PlannedDeployment, CrewQuartersHS, CrewDesignEfficiency, RequiredPower, ReactorPower, ArmourThickness, ArmourWidth, NoArmour, BaseFailureChance, MaintSupplies, MaxDACRoll, FuelTanker, MinimumFuel);
  create table FCT_ClassOrdnanceTemplate (GameID, ShipClassID, MissileID, Amount);
  create table FCT_MissileType (GameID, MissileID, Name, Size, ShipDecoy);
  create table FCT_ClassComponent (GameID, ClassID, ComponentID, NumComponent, ChanceToHit);
  create table FCT_ShipDesignComponents (SDComponentID, GameID, Name, ComponentTypeID, Size, Cost, Crew, PowerRequirement, HTK, ${MINERALS.map((mineral) => `${mineral} default 0`).join(', ')}, MilitarySystem, ShippingLineSystem, NoMaintFailure, SingleSystemOnly, ShipyardRepairOnly, BGTech1, BGTech2, BGTech3, BGTech4, BGTech5, BGTech6, BGTech7, ${typed});
  insert into FCT_ShipClass (ShipClassID, GameID, RaceID, ClassName, ArmourThickness) values (1, 1, 2, 'Invented', 1);
  insert into FCT_TechSystem values (10, 0, 153, 'Efficiency 600', null, 600, 0, 1), (11, 0, 154, 'Reduction 99.5%', null, 0.005, 0, 1);
  insert into FCT_RaceTech values (1, 2, 10, 0), (1, 2, 11, 0), (1, 2, 21, 0);
  insert into FCT_ShipDesignComponents (SDComponentID, GameID, Name, ComponentTypeID, Size, Cost, Crew, HTK, Corbomite, BGTech1, BGTech2, ComponentValue, CloakRating) values (21, 1, 'Altered', 46, 20, 200, 40, 4, 200, 10, 11, 5000, 0.005), (30, 1, 'Hull', 69, 100, 50, 0, 1, 0, 0, 0, 0, 0), (31, 1, 'Plate', 11, 1, 5, 0, 1, 0, 0, 0, 4, 0);
  insert into FCT_ClassComponent values (1, 1, 31, 7, 0), (1, 1, 30, 1, 100), (1, 1, 21, 1, 120);
`)

const inventedFit = async () => {
  const database = databaseOf(invented)
  const [[shipClass], raceTech] = await Promise.all([loadClassDesigns(database, context), loadRaceTech(database, context)])
  const { hull, cloak, covers } = fitCloak(shipClass, hypotheticalCloak(raceTech, { source: shipClass.source }))

  return { mounted: shipClass.entries.filter(({ component }) => component.type.id === 46).length, sizeHS: hull.result.value.sizeHS, covers: covers.value, cloak: { ...cloak, source: null } }
}
const beside = await inventedFit()

invented.exec('delete from FCT_ClassComponent where ComponentID = 21; delete from FCT_RaceTech where TechID = 21; delete from FCT_ShipDesignComponents where SDComponentID = 21')
const alone = await inventedFit()

invented.close()

check('A saved cloak that covers 250 per HS against a level of 600 changes nothing in the hypothetical one', () => {
  assert.deepEqual([beside.mounted, alone.mounted], [1, 0])
  assert.deepEqual([alone.cloak.size.value, alone.cloak.quantities.cloakCapacityHS, alone.covers], [30, 18000, true])
  near(alone.sizeHS, settled(130))
  assert.deepEqual({ ...beside, mounted: 0 }, alone)
})

const CLOAKS_SQL = 'select c.*, e.AdditionalInfo as Efficiency, e.TechTypeID as EfficiencyType, r.AdditionalInfo as Reduction, r.TechTypeID as ReductionType from FCT_ShipDesignComponents c left join FCT_TechSystem e on e.TechSystemID = c.BGTech1 left join FCT_TechSystem r on r.TechSystemID = c.BGTech2 where c.ComponentTypeID = 46 order by c.SDComponentID'
const CLASSES_SQL = 'select distinct s.GameID, s.RaceID, s.ShipClassID, s.Size, s.Cost, s.ClassCrossSection, s.ClassThermal, s.ShieldStrength, c.SDComponentID as CloakID, c.Size as CloakSize, (select count(*) from FCT_RaceTech t where t.GameID = s.GameID and t.RaceID = s.RaceID and t.TechID in (c.BGTech1, c.BGTech2)) as Researched from FCT_ShipClass s inner join FCT_ClassComponent p on p.ClassID = s.ShipClassID inner join FCT_ShipDesignComponents c on c.SDComponentID = p.ComponentID where c.ComponentTypeID = 46 order by s.GameID, s.RaceID, s.ShipClassID'

// The stored cloaks the rule does not give, each with its reason: a modded design with 0.1 BP and one crew where 0.02 HS gives none of either.
const EXCEPTIONS = Object.freeze({ 'AuroraDB-310-spookyerol-migrated.db 500421': 'cost, crew, Corbomite' })
const totals = { cloaks: 0, classes: 0, captured: 0, oversized: 0, resized: 0, exceptions: [] }

for (const file of LINE_SAVE_FILES) {
  const location = path.resolve(__dirname, '..', 'saves', file)

  if (!fs.existsSync(location)) {
    console.log(`SKIP ${file} is not present`)
    continue
  }

  const raw = new Database(location, { readonly: true, strict: true })
  const database = databaseOf(raw)

  try {
    const cloaks = raw.query(CLOAKS_SQL).all()
    const odd = new Set()

    check(`${file}: every stored cloak follows from its size and two levels, or is a listed exception`, () => {
      for (const stored of cloaks) {
        const key = `${file} ${stored.SDComponentID}`
        const { value } = cloakDesign({ sizeHS: stored.Size, efficiency: stored.Efficiency, reduction: stored.Reduction })
        const pairs = { type: [stored.EfficiencyType * 1000 + stored.ReductionType, 153154], capacity: [stored.ComponentValue, value.capacityHS], rating: [stored.CloakRating, value.rating], cost: [stored.Cost, value.cost], crew: [stored.Crew, value.crew], HTK: [stored.HTK, value.htk], Corbomite: [stored.Corbomite, value.minerals.Corbomite], military: [stored.MilitarySystem, 1], power: [stored.PowerRequirement, 0] }
        const differences = Object.entries(pairs).filter(([, [actual, expected]]) => Math.abs(actual - expected) > 1e-9).map(([name]) => name).join(', ')

        assert.equal(differences, EXCEPTIONS[key] || '', key)
        if (differences) {
          odd.add(stored.SDComponentID)
          totals.exceptions.push(`${key}: ${differences}`)
        }
        totals.cloaks++
      }
    })

    const stored = raw.query(CLASSES_SQL).all()
    const races = new Map()

    for (const { GameID, RaceID } of stored) {
      const key = `${GameID}:${RaceID}`

      if (!races.has(key)) races.set(key, { raceTech: await loadRaceTech(database, { GameID, RaceID }), designs: await loadClassDesigns(database, { GameID, RaceID }) })
    }

    check(`${file}: saved cloaked classes keep their stored signatures, HS and BP`, () => {
      for (const saved of stored) {
        const { raceTech, designs } = races.get(`${saved.GameID}:${saved.RaceID}`)
        const shipClass = designs.find(({ id }) => id === saved.ShipClassID)
        const { component } = shipClass.entries.find(({ componentId }) => componentId === saved.CloakID)
        const signatures = hullSignatures(sizeClassHull(shipClass))
        const same = fitCloak(shipClass, importedCloak(component))
        const bare = fitCloak(shipClass, NO_CLOAK)

        assert.equal(signatures.crossSection.status, 'confirmed')
        near(signatures.crossSection.value, saved.ClassCrossSection, 1e-6)
        near(signatures.uncloaked.value, Math.max(0.3, saved.Size), 1e-6)
        near(signatures.thermal.full.value, saved.ClassThermal, 1e-6)
        near(signatures.em.shields.value, saved.ShieldStrength * 30)
        assert.equal(same.cloak, component)
        assert.equal(same.covers.value, true)
        near(same.hull.result.value.sizeHS, saved.Size, 1e-6)
        near(same.hull.result.value.cost, saved.Cost, 1e-6)
        near(same.signatures.crossSection.value, saved.ClassCrossSection, 1e-6)
        assert.ok(bare.hull.result.value.sizeHS <= saved.Size - saved.CloakSize + 1e-6)
        assert.equal(bare.signatures.crossSection.value, bare.signatures.uncloaked.value)
        totals.classes++

        // A captured class can carry a cloak whose levels the race has not researched.
        if (saved.Researched < 2) {
          totals.captured++
          continue
        }

        const choice = hypotheticalCloak(raceTech, { source: shipClass.source })

        if (odd.has(saved.CloakID) || !component.tech.designedFrom.includes(choice.levels.efficiency.id)) continue

        // Where the next smaller cloak falls short of the saved hull less 1 HS and its armour, the smallest that covers is the stored one. An automatic design can exceed 100 HS, which a new one cannot.
        const resized = fitCloak(shipClass, choice)
        const smaller = choice.levels.efficiency.info * (saved.CloakSize - 1)

        if (saved.CloakSize > 100) {
          assert.equal(resized.cloak.size.value, 100)
          assert.equal(resized.covers.value, choice.levels.efficiency.info * 100 >= resized.hull.result.value.sizeHS)
          totals.oversized++
          continue
        }
        assert.equal(resized.covers.value, true)
        if (smaller < saved.Size - 2) {
          assert.equal(resized.cloak.size.value, saved.CloakSize)
          near(resized.hull.result.value.sizeHS, saved.Size, 1e-6)
          near(resized.hull.result.value.cost, saved.Cost, 1e-6)
          totals.resized++
        }
      }
    })
  } finally {
    raw.close()
  }
}

const PLANNED = Object.freeze({ file: 'AuroraDB-330-thexruler-terraforming.db', context: Object.freeze({ GameID: 161, RaceID: 909 }) })
const plannedLocation = path.resolve(__dirname, '..', 'saves', PLANNED.file)

// The quarters a class update fits for a demand, from the stock designs: 2 t ones only below 5 t, and the smallest rounds up.
const allocated = (demand) => {
  let left = demand

  return (demand < 5 ? [50, 10, 5, 2] : [50, 10, 5]).map((tons, index, sizes) => {
    const whole = Math.floor(left / tons)

    left -= whole * tons
    return [tons, index === sizes.length - 1 && left > 0 ? whole + 1 : whole]
  }).filter(([, count]) => count)
}

if (fs.existsSync(plannedLocation)) {
  const raw = new Database(plannedLocation, { readonly: true, strict: true })
  const database = databaseOf(raw)

  try {
    const [classes, choices, catalogue] = await Promise.all([loadClassDesigns(database, PLANNED.context), loadTechChoices(database, PLANNED.context), loadQuartersDesigns(database, PLANNED.context)])

    // The race has no cloak levels, so the hand-made ones stand in: 6 HS per HS from 12 HS up.
    check(`${PLANNED.file}: a cloak, a jump drive and quarters sized together each serve the finished hull`, () => {
      const outcomes = { covered: 0, exceeded: 0, grown: 0 }

      for (const shipClass of classes) {
        const { hull, covers } = fitCloak(shipClass, hypotheticalCloak(tech, { source: shipClass.source }), { jumpDrive: jumpDriveProvider(shipClass, { tech: choices, selection: {} }).provider, quarters: quartersProvider(shipClass, { catalogue }) })

        assert.equal(hull.status, 'resolved', shipClass.name)
        const { entries } = hull.result.value
        const of = (type) => entries.filter(({ component }) => component.type.id === type)
        const sizeHS = entries.reduce((total, { component, count }) => total + component.size.value * count, 0)
        const [[cloak], [drive]] = [of(46), of(16)]

        assert.deepEqual([of(46).length, cloak.count, of(16).length, drive.count], [1, 1, 1, 1])
        assert.ok(drive.component.quantities.jumpCapacityHS >= sizeHS - 1e-9, shipClass.name)
        assert.deepEqual(of(2).map(({ component, count }) => [component.quantities.crewHoused, count]), allocated(classCrew(shipClass, { entries }).quarters.value), shipClass.name)
        assert.equal(covers.value, cloak.component.size.value * 6 >= sizeHS, shipClass.name)
        if (covers.value) {
          outcomes.covered++
          if (cloak.component.size.value > 12) {
            outcomes.grown++
            assert.ok((cloak.component.size.value - 1) * 6 < sizeHS, `${shipClass.name}: a smaller cloak would do`)
          }
        } else {
          outcomes.exceeded++
          assert.equal(cloak.component.size.value, 100)
        }
      }
      assert.ok(outcomes.covered && outcomes.exceeded && outcomes.grown, JSON.stringify(outcomes))
      console.log(`${classes.length} classes sized with a cloak, a jump drive and quarters: ${JSON.stringify(outcomes)}`)
    })
  } finally {
    raw.close()
  }
} else {
  console.log(`SKIP ${PLANNED.file} is not present`)
}

check('The saves exercised the rule, the exception and the sizing', () => {
  assert.ok(totals.cloaks > 0 && totals.classes > 0 && totals.resized > 0, JSON.stringify(totals))
})

console.log(`${totals.cloaks} stored cloaks, ${totals.exceptions.length} listed exceptions (${totals.exceptions.join('; ')}), ${totals.classes} cloaked classes, ${totals.captured} captured without the levels, ${totals.oversized} above 100 HS, ${totals.resized} resized to their stored cloak`)
console.log(`${passed} of ${checks} class cloak checks passed`)
