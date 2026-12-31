import { Database } from 'bun:sqlite'
import { createClassInput } from '../src/renderer/utilities/class-inputs'
import { combatChoices, editCombatClass, pendingClass, projectCombatClass } from '../src/renderer/utilities/combat-class-source'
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

// The observer has no ship class or component tables. The same class number occurs in two games.
const db = new Database(':memory:')
db.exec(`
  create table FCT_AlienClass (GameID, ViewRaceID, AlienClassID, AlienRaceID, ClassName, TCS, MaxSpeed, MissileJammerStrength, EngineType, AlienClassType, AlienClassRole, ArmourStrength, ShieldStrength, ShipCount, FirstDetected, DiplomaticShip, ObservedMissileDefence);
  insert into FCT_AlienClass values
    (1, 7, 42, 9, 'Delta', 12.5, 4600, 0, 0, 0, 0, 11, 6, 2, 100, 0, 0),
    (1, 7, 43, 9, 'Echo', 0, 0, 3, 0, 0, 0, 0, 0, 1, 0, 0, 0),
    (1, 8, 44, 9, 'Bravo', 20, 3200, 5, 0, 0, 0, 0, 0, 1, 50, 0, 0),
    (2, 7, 42, 9, 'Beta', 50, 9000, 9, 0, 0, 0, 1, 6, 1, 300, 0, 0);
  create table FCT_AlienClassWeapon (GameID, AlienClassID, WeaponID, Amount, Range, ROF, LastFired);
`)
const database = {
  async query(sql, { replacements = {} } = {}) {
    const params = Object.fromEntries(Object.entries(replacements).map(([name, value]) => [`:${name}`, value]))

    return [db.query(sql).all(params)]
  },
}
const scope = { database, GameID: 1, RaceID: 7, spy: false, GameTime: 800, campaignId: 'a', branchId: 'b', scopeGeneration: 1 }
const side = createClassInput(scope)
const choices = await combatChoices(scope, 'observed')
const observed = async (purpose, id = 42) => projectCombatClass(purpose, scope, await side.loadObserved(id), choices.find((row) => row.id === id))

await check('Only the viewer’s two observations are offered, and only positive jammer reports carry through', async () => {
  assert.deepEqual(choices.map((row) => row.id), [42, 43])
  const known = await observed('missile')
  const unseen = await observed('missile', 43)

  assert.deepEqual(known.values, { speed: 4600, jammer: null, tons: 625 })
  assert.deepEqual(unseen.values, { speed: null, jammer: 3, tons: null })
  assert.equal(unseen.firstDetected, 0)
  assert.equal(known.fields.jammer.origin, 'unknown')
  const none = editCombatClass(known, 'jammer', '0')

  assert.equal(none.values.jammer, 0)
  assert.equal(none.fields.jammer.origin, 'assumed')
  assert.equal(none.fields.jammer.original, null)
  assert.equal(known.values.jammer, null)
  for (const raw of [null, '', '  ', 'NaN', '-1', 'Infinity']) assert.equal(editCombatClass(none, 'jammer', raw).values.jammer, null)
})

await check('Neither armour strength nor shield capacity fills the grid or the current shield state', async () => {
  const armour = await observed('armour')

  assert.deepEqual(armour.values, { width: null, thickness: null, noArmour: false, sizeHS: 12.5, shields: null })
  assert.equal(armour.fields.noArmour.origin, 'assumed')
  assert.equal(armour.fields.noArmour.original, null)
  for (const raw of ['0', '1.5', '-2']) assert.equal(editCombatClass(armour, 'width', raw).values.width, null)
  const grid = editCombatClass(editCombatClass(armour, 'width', '18'), 'thickness', '4')

  assert.deepEqual(editCombatClass(grid, 'shields', '0').values, { width: 18, thickness: 4, noArmour: false, sizeHS: 12.5, shields: 0 })
  assert.equal(grid.values.shields, null)
})

await check('An exported sensor assumption keeps the observed tonnage, date and viewer separately from the import time', async () => {
  const sensor = editCombatClass(await observed('sensor'), 'tons', '740.5')
  const field = JSON.parse(JSON.stringify(sensor)).fields.tons

  assert.deepEqual(sensor.values, { tons: 740.5 })
  assert.deepEqual([field.value, field.original, field.unit, field.origin], [740.5, 625, 't', 'assumed'])
  assert.deepEqual([field.observedAt, field.timeSource, field.importedAt, field.GameID, field.RaceID, field.spy], [100, 'FirstDetected', 800, 1, 7, false])
  assert.equal(editCombatClass(sensor, 'tons', '0').values.tons, null)
})

await check('Reopening keeps edits only on the same branch and never carries over live measurements', async () => {
  const edited = editCombatClass(await observed('missile'), 'speed', '5000')
  const pending = pendingClass(edited, { ...scope, campaignId: null, branchId: null }, 'missile')

  assert.deepEqual(pending.values, { speed: null, jammer: null, tons: null })
  assert.equal(pending.fields.tons, undefined)
  for (const change of [{ GameID: 2 }, { RaceID: 8 }, { spy: true }, { campaignId: 'c' }, { branchId: 'c' }]) {
    assert.equal(pendingClass(pending, { ...scope, ...change }, 'missile'), null, JSON.stringify(change))
  }

  db.exec('update FCT_AlienClass set MaxSpeed = 4700, TCS = 14, FirstDetected = 90 where GameID = 1 and AlienClassID = 42')
  const fresh = projectCombatClass('missile', { ...scope, GameTime: 1200 }, await side.loadObserved(42), choices[0], pending)

  assert.deepEqual(fresh.values, { speed: 5000, jammer: null, tons: 700 })
  assert.deepEqual([fresh.fields.speed.original, fresh.fields.speed.observedAt, fresh.fields.speed.importedAt], [4600, 100, 800])
  assert.deepEqual([fresh.fields.tons.observedAt, fresh.fields.tons.importedAt], [90, 1200])
})

await check('A returned view and a pending read expire on switching spy mode away and back', async () => {
  const viewer = { ...scope }
  const input = createClassInput(viewer)
  const expire = () => {
    viewer.spy = !viewer.spy
    viewer.scopeGeneration++
  }
  const view = await input.loadObserved(42)

  expire()
  expire()
  assert.equal(projectCombatClass('sensor', viewer, view, choices[0]), null)
  const read = input.loadObserved(42)

  expire()
  expire()
  assert.equal(await read, null)
})

await check('Own class speed and jammer can be zero and only the selected race and game supply them', async () => {
  db.exec(`create table FCT_ShipClass (GameID, RaceID, ShipClassID, ClassName, MaxSpeed, MissileJammerStrength);
    insert into FCT_ShipClass values (1, 7, 12, 'Base', 0, 0), (1, 8, 14, 'Escort', 5000, 1), (2, 7, 12, 'Escort', 6000, 5);`)
  const own = await combatChoices(scope, 'own')
  const input = { origin: 'own', fields: { id: { value: 12, GameID: 1, RaceID: 7, timeSource: null, observedAt: null }, name: { value: 'Base' }, sizeHS: { value: 24 }, armourWidth: { value: 17 }, armourThickness: { value: 2 }, noArmour: { value: false } } }

  assert.deepEqual(own.map((row) => row.id), [12])
  assert.deepEqual(projectCombatClass('missile', scope, input, own[0]).values, { speed: 0, jammer: 0, tons: 1200 })
  assert.deepEqual(projectCombatClass('armour', scope, input, own[0]).values, { width: 17, thickness: 2, noArmour: false, sizeHS: 24, shields: null })
  assert.equal(projectCombatClass('sensor', { ...scope, RaceID: 8 }, input, own[0]), null)
})

db.close()
console.log(`${passed} of ${total} checks passed`)
