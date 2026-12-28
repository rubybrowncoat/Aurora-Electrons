// Two viewers, two games and a weapon seen without a hull size. The observed reader must also work against a database containing only the permitted observations.
import { existsSync } from 'fs'
import { Database } from 'bun:sqlite'
import { createClassInput } from '../src/renderer/utilities/class-inputs'
import { alienShipsSql, classTons, loadObservedClasses, rebuildFleet } from '../src/renderer/utilities/intelligence'
import assert from './lib/bounded-assert'

let total = 0
let passed = 0
const check = async (name, test) => {
  total++
  try {
    await test()
    passed++
  } catch (error) {
    console.error(`FAIL ${name}`, error)
    process.exitCode = 1
  }
}

const databaseOf = (db) => ({
  async query(sql, { replacements = {} } = {}) {
    const params = Object.fromEntries(Object.entries(replacements).map(([name, value]) => [`:${name}`, value]))

    return [db.query(sql).all(params)]
  },
})

const fixture = new Database(':memory:')
fixture.exec(`
  create table FCT_AlienClass (GameID, ViewRaceID, AlienClassID, AlienRaceID, ClassName, TCS, MaxSpeed, EngineType, AlienClassType, AlienClassRole, ArmourStrength, ShieldStrength, ShipCount, FirstDetected, DiplomaticShip, ObservedMissileDefence);
  insert into FCT_AlienClass values
    (1, 7, 42, 9, 'Delta', 0, 0, 0, 0, 0, 11, 0, 2, 100, 0, 0),
    (1, 8, 43, 9, 'Epsilon', 30, 4000, 1, 2, 1, 0, 3, 1, 200, 1, 0),
    (2, 7, 42, 9, 'Zeta', 50, 9000, 1, 2, 1, 1, 6, 1, 300, 0, 0);
  create table FCT_AlienClassWeapon (GameID, AlienClassID, WeaponID, Amount, Range, ROF, LastFired);
  insert into FCT_AlienClassWeapon values (1, 42, 10, 4, 8000, 0, 150), (1, 42, 11, 2, 0, 10, 160), (2, 42, 10, 99, 5000, 20, 350);
`)
const database = databaseOf(fixture)
const scope = () => ({ GameID: 1, RaceID: 7, database, scopeGeneration: 0 })
const cells = (input) => [...Object.values(input.fields), ...input.weapons.flatMap((item) => Object.values(item))]

await check('A viewer sees only the selected game and race, without access to designs or hidden columns', async () => {
  const side = createClassInput(scope())
  const input = await side.loadObserved(42)

  assert.equal(input.fields.name.value, 'Delta')
  assert.equal(input.fields.armourStrength.value, 11)
  for (const key of ['sizeHS', 'maxSpeed', 'engineType', 'shieldStrength', 'armourWidth', 'armourThickness']) {
    assert.equal(input.fields[key].value, null, key)
    assert.equal(input.fields[key].origin, 'unknown', key)
  }

  assert.deepEqual(input.weapons.map((item) => item.count.value).sort(), [2, 4])
  for (const cell of Object.values(input.fields)) {
    assert.deepEqual([cell.GameID, cell.RaceID, cell.timeSource, cell.observedAt], [1, 7, 'FirstDetected', 100])
  }
  for (const item of input.weapons) {
    const first = item.id.value === 10

    assert.equal(item.rangeKm.value, first ? 8000 : null)
    assert.equal(item.intervalSeconds.value, first ? null : 10)
    assert.equal(item.damage.origin, 'unknown')
    assert.equal(item.name.value, null)
    for (const cell of Object.values(item)) {
      assert.deepEqual([cell.GameID, cell.RaceID, cell.timeSource, cell.observedAt], [1, 7, 'LastFired', first ? 150 : 160])
    }
  }
  assert.equal(await side.loadObserved(43), null)
  assert.equal(side.current(), null)
})

await check('Armour and weapon edits are independent; only an explicit manual snapshot survives a race or opened-copy change', async () => {
  const owner = scope()
  const side = createClassInput(owner)
  const original = await side.loadObserved(42)
  const index = original.weapons.findIndex((item) => item.id.value === 10)
  side.assumeArmour({ armourWidth: 18, armourThickness: 3 })
  const edited = side.assumeWeapon(index, { rangeKm: 9000, damage: 4 })
  const manual = side.retain()

  assert.equal(original.fields.armourWidth.value, null)
  assert.equal(original.weapons[index].rangeKm.value, 8000)
  assert.equal(edited.fields.armourWidth.origin, 'assumed')
  assert.equal(edited.fields.armourThickness.value, 3)
  assert.equal(edited.fields.armourStrength.origin, 'observed')
  assert.equal(edited.weapons[index].count.origin, 'observed')
  assert.equal(edited.weapons[index].rangeKm.origin, 'assumed')
  assert.equal(edited.weapons[index].rangeKm.observedAt, 150)
  assert.equal(edited.weapons[index].damage.value, 4)
  assert.throws(() => side.assumeArmour({ armourWidth: 0 }))
  assert.throws(() => side.assumeWeapon(index, { count: 1.5 }))
  assert.throws(() => side.assumeWeapon(index, { id: 777 }))
  owner.RaceID = 8
  assert.equal(side.retain(), null)
  assert.equal(side.assumeArmour({ armourWidth: 3 }), null)
  assert.equal(side.current(), null)
  const other = await side.loadObserved(43)

  assert.equal(other.fields.sizeHS.value, 30)
  assert.equal(other.weapons.length, 0)
  const added = side.assumeWeapon(0, { name: 'Test', damage: 5, count: 1 })

  assert.equal(added.weapons[0].count.origin, 'assumed')
  assert.equal(added.weapons[0].count.observedAt, null)
  assert.equal(added.weapons[0].rangeKm.origin, 'unknown')
  owner.database = databaseOf(fixture)
  assert.equal(side.current(), null)
  assert.equal(manual.origin, 'assumed')
  for (const cell of cells(manual)) {
    assert.equal(cell.RaceID, 7)
    assert.equal(cell.origin, cell.value === null ? 'unknown' : 'assumed')
    assert.equal(cell.status, cell.value === null ? 'unavailable' : 'assumed')
  }
  assert.equal(manual.weapons[index].rangeKm.value, 9000)
  assert.equal(manual.assumeWeapon(index, { rangeKm: null }).weapons[index].rangeKm.origin, 'unknown')
  assert.equal(manual.assumeArmour({ armourWidth: 25 }).fields.armourWidth.value, 25)
  assert.equal(manual.fields.armourWidth.value, 18)
})

const switchBack = (owner, key) => {
  const previous = owner[key]

  owner[key] = key === 'database' ? databaseOf(fixture) : 8
  owner.scopeGeneration++
  owner[key] = previous
  owner.scopeGeneration++
}

await check('A completed import and its issued views expire on a switch away and back without a read or a clear in between', async () => {
  assert.throws(() => createClassInput({ database, GameID: 1, RaceID: 7 }))
  for (const key of ['RaceID', 'database']) {
    const owner = scope()
    const side = createClassInput(owner)
    const original = await side.loadObserved(42)
    const edited = side.assumeArmour({ armourWidth: 8 })
    const retained = side.retain()

    switchBack(owner, key)
    assert.equal(original.fields, null)
    assert.equal(edited.weapons, null)
    assert.equal(side.current(), null)
    assert.equal(side.retain(), null)
    assert.equal(retained.fields.armourWidth.value, 8)
    assert.equal(retained.fields.name.origin, 'assumed')
  }
})

await check('Late reads cannot restore a previous race, game, opened copy or selection, even after switching back', async () => {
  for (const change of ['RaceID', 'GameID', 'database', 'return-race', 'return-save', 'supersede']) {
    const owner = scope()
    const side = createClassInput(owner)
    let release
    const gate = new Promise((resolve) => { release = resolve })

    owner.database = { query: async (sql) => { await gate; return database.query(sql) } }
    const pending = side.loadObserved(42)

    if (change.startsWith('return-')) {
      switchBack(owner, change === 'return-race' ? 'RaceID' : 'database')
    } else if (change === 'supersede') {
      const newer = side.loadObserved(43)

      release()
      assert.equal(await newer, null)
    } else {
      owner[change] = change === 'database' ? database : 8
    }
    release()
    assert.equal(await pending, null, change)
    assert.equal(side.current(), null, change)
  }
})

await check('Only the observed type and count reach Intelligence, including stock designs and excluding labels from another game', async () => {
  fixture.exec(`
    create table FCT_ShipDesignComponents (GameID, SDComponentID, ComponentTypeID, Name);
    create table DIM_ComponentType (ComponentTypeID, TypeDescription);
    insert into FCT_ShipDesignComponents values (0, 10, 15, 'Private 1'), (1, 11, 22, 'Private 2'), (2, 11, 45, 'Private 3'), (1, 12, 15, 'Private 4'), (1, 13, 22, 'Private 5');
    insert into FCT_AlienClassWeapon values (1, 42, 12, 3, 0, 0, 180), (1, 42, 13, null, 0, 0, 180), (1, 42, 14, 6, 0, 0, 180);
    insert into DIM_ComponentType values (15, 'A'), (22, 'B'), (45, 'C');
  `)
  const rows = await loadObservedClasses(database, scope(), { labels: true })

  assert.deepEqual(rows.map((item) => item.AlienClassID), [42])
  const labels = rows[0].Weapons.split(', ')

  assert.ok(labels.includes('A ×7'))
  assert.ok(labels.includes('B ×?'))
  assert.equal(labels.filter((label) => label.endsWith(' ×6')).length, 1)
  assert.equal(labels.length, 3)
})

await check('Ship tonnage cannot use another game or viewer to fill a missing class observation', () => {
  fixture.exec(`
    create table FCT_AlienShip (GameID, ViewRaceID, AlienClassID, AlienRaceID, FirstDetected, Destroyed, GameTimeDamaged, LastContactTime);
    insert into FCT_AlienShip values (1, 7, 42, 9, 100, 0, 0, 140), (1, 7, 43, 9, 125, 0, 0, 160);
  `)
  const rows = fixture.query(alienShipsSql(1, 7)).all()

  assert.deepEqual(rows.map((row) => [row.AlienClassID, row.Tons]).sort(), [[42, null], [43, null]])
  assert.equal(classTons(0).value, null)
  assert.equal(rebuildFleet(rows, 160).value.at(-1).tons, null)
})
fixture.close()

const sample = 'AuroraDB.db'
if (existsSync(sample)) {
  const db = new Database(sample, { readonly: true })

  try {
    const witnesses = db.query('select ViewRaceID, AlienClassID, TCS from FCT_AlienClass where GameID = 140 and ViewRaceID in (784, 786) order by AlienClassID').all()

    if (!witnesses.length) {
      console.log(`SKIP ${sample}: no observations for the historical game 140 sample`)
    } else {
      await check('Two actual viewing races differ even though every unsized class has a real fit', async () => {
        const source = databaseOf(db)
        const hidden = db.query('select count(*) as n from FCT_AlienClass a where a.GameID = 140 and a.ViewRaceID = 786 and a.TCS = 0 and exists (select 1 from FCT_ClassComponent p where p.GameID = a.GameID and p.ClassID = a.ActualClassID)').get()

        assert.equal(hidden.n, 10)
        for (const RaceID of [784, 786]) {
          const owner = { database: source, GameID: 140, RaceID }
          const rows = await loadObservedClasses(source, owner)
          const expected = witnesses.filter((item) => item.ViewRaceID === RaceID)

          assert.deepEqual(rows.map((item) => item.AlienClassID).sort((a, b) => a - b), expected.map((item) => item.AlienClassID))
          for (const row of rows) {
            for (const key of ['ActualClassID', 'Summary', 'Notes']) assert.ok(!(key in row), key)
          }
        }
        const side = createClassInput({ database: source, GameID: 140, RaceID: 786, scopeGeneration: 0 })
        let seen = 0

        for (const row of witnesses.filter((item) => item.ViewRaceID === 786 && item.TCS === 0)) {
          const input = await side.loadObserved(row.AlienClassID)

          assert.equal(input.fields.sizeHS.value, null)
          assert.equal(input.fields.armourWidth.value, null)
          assert.equal(input.fields.armourThickness.value, null)
          seen += input.weapons.length
        }
        assert.equal(seen, 7)
      })
    }
  } finally {
    db.close()
  }
} else {
  console.log(`SKIP ${sample}: historical game 140 save not present`)
}

const save = 'saves/AuroraDB-310-spookyerol-migrated.db'
if (existsSync(save)) {
  const db = new Database(save, { readonly: true })

  try {
    await check('An own fit supplies the saved grid, quantities and real zeros; the same number does not grant another viewer access', async () => {
      const owner = { database: databaseOf(db), GameID: 141, RaceID: 784, scopeGeneration: 0 }
      const side = createClassInput(owner)
      const input = await side.loadOwn(62941)

      assert.equal(input.origin, 'own')
      assert.deepEqual([input.fields.armourWidth.value, input.fields.armourThickness.value], [44, 28])
      const gun = input.weapons.find((item) => item.id.value === 500318)

      assert.deepEqual([gun.type.value, gun.count.value, gun.rechargeRate.value], ['gaussCannon', 6, 0])
      for (const cell of cells(input)) {
        assert.deepEqual([cell.GameID, cell.RaceID, cell.observedAt, cell.origin], [141, 784, null, cell.value === null ? 'unknown' : 'own'])
      }
      assert.equal(await side.loadObserved(62941), null)
      owner.RaceID = 786
      assert.equal(await side.loadOwn(62941), null)
    })
  } finally {
    db.close()
  }
} else {
  console.log(`SKIP ${save}: own class fixture not present`)
}
console.log(`${passed} of ${total} checks passed`)
