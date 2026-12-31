import path from 'node:path'
import { Database } from 'bun:sqlite'
import { attackRequest } from '../src/renderer/utilities/attack-run'
import { attackChoices, attackSource, newAttackSide } from '../src/renderer/utilities/attack-sources'
import { attackFit, attackInputFile, attackParticipant, attackScenario } from '../src/renderer/utilities/attack-scenario'
import assert from './lib/bounded-assert'
import { instantiate, loadPage } from './lib/page-loader'

let total = 0
let passed = 0
const check = async (label, run) => {
  total++
  try {
    await run()
    passed++
  } catch (error) {
    console.error(`FAIL ${label}`, error)
    process.exitCode = 1
  }
}

// No true alien ship, class, weapon, crew or damage table exists in this database.
const db = new Database(':memory:')
db.exec(`
  create table FCT_Game (GameID,GameTime);
  insert into FCT_Game values (1,900),(2,900);
  create table FCT_Contacts (GameID,DetectRaceID,UniqueID,ContactID,ContactName,ContactType,ContactMethod,SystemID,Xcor,Ycor,Speed,CreationTime,Reestablished,LastUpdate,ContinualContactTime);
  insert into FCT_Contacts values (1,7,10,40,'Alpha',1,1,6,3,-4,40,400,850,900,50),(1,7,11,40,'Old',1,2,6,400,500,40,400,0,500,100),(1,7,12,41,'Unidentified',1,1,7,6,8,0,900,0,900,0),(1,7,13,40,'Not a ship',3,1,6,4,0,10,500,0,900,400),(1,8,14,40,'Secret',1,1,7,6,2,1,0,0,900,900),(2,7,15,40,'Other',1,1,6,1,7,1,0,0,900,900);
  create table FCT_AlienShip (GameID,ViewRaceID,ShipID,AlienClassID);
  insert into FCT_AlienShip values (1,7,40,20),(1,8,40,21),(2,7,40,20);
  create table FCT_AlienClass (GameID,ViewRaceID,AlienClassID,AlienRaceID,ClassName,TCS,MaxSpeed,MissileJammerStrength,EngineType,AlienClassType,AlienClassRole,ArmourStrength,ShieldStrength,ShipCount,FirstDetected,DiplomaticShip,ObservedMissileDefence);
  insert into FCT_AlienClass values (1,7,20,90,'Dove',400,2500,0,0,0,0,11,27,1,60,0,0),(1,8,21,91,'Secret',600,4500,0,0,0,0,7,5,1,120,0,0),(2,7,20,90,'Other',190,1000,0,0,0,0,9,10,2,50,0,0);
  create table FCT_AlienClassWeapon (GameID,AlienClassID,WeaponID,Amount,Range,ROF,LastFired);
  insert into FCT_AlienClassWeapon values (1,20,1234567,2,30000,10,620),(2,20,999,20,90000,5,750);
  pragma query_only = on;
`)
const database = {
  async query(sql, { replacements = {} } = {}) {
    return [db.query(sql).all(Object.fromEntries(Object.entries(replacements).map(([key, value]) => [`:${key}`, value])))]
  },
}
const scope = { database, GameID: 1, RaceID: 7, GameTime: 900, generation: 1, scopeGeneration: 1, campaignId: 'C', branchId: 'A', spy: false }
const tracks = await attackChoices(scope, 'contact')
const track = async (id) => attackParticipant({ ...newAttackSide('contact'), basis: await attackSource(scope, 'contact', tracks.find((row) => row.id === id)) })
const manual = (edits, mounts = []) => attackParticipant({ ...newAttackSide(), edits, mounts })
const firer = manual({ x: '0', y: '0', vx: '-3', vy: '10', msp: '0' })
const live = await track(10)
const stale = await track(11)
const unknown = await track(12)
const scene = (target, range = '') => attackScenario(scope, firer, target, range)
const exported = (target) => JSON.parse(attackInputFile(scene(target)))

await check('held track, class and weapon carry different observation dates without disclosing a design', () => {
  assert.deepEqual(tracks.map((row) => row.id).sort(), [10, 11, 12])
  const file = exported(live)
  const { observed, track } = file.target.basis
  assert.deepEqual([track.established, track.updated, observed.firstDetected, observed.name], [850, 900, 60, 'Dove'])
  assert.deepEqual(observed.weapons, [{ count: 2, rangeKm: 30000, intervalSeconds: 10, lastFired: 620 }])
  assert.deepEqual([file.target.values.sizeHS, file.target.values.width, file.target.values.thickness, file.target.values.shields, file.target.values.damage], [400, null, null, null, null])
  assert.deepEqual([file.target.values.contactSeconds, file.geometry.rangeKm, file.geometry.relativeSpeed], [50, 5, null])
  assert.doesNotMatch(JSON.stringify(file), /1234567|Secret|Other|database/)
})
await check('lost positions never become current range and a contact without class data stays useful', () => {
  assert.equal(scene(stale).geometry.rangeKm, null)
  assert.deepEqual([stale.values.x, stale.values.y, stale.values.contactSeconds, stale.basis.track.x], [null, null, null, 400])
  assert.deepEqual([unknown.values.contactSeconds, unknown.values.sizeHS, scene(unknown).geometry.rangeKm], [0, null, 10])
  assert.equal(attackScenario(scope, live, unknown, '').geometry.rangeKm, null)
  assert.equal(attackScenario(scope, live, unknown, '123').geometry.rangeKm, 123)
})
await check('an assumption preserves the original, a cleared observation is unknown, and explicit zeros survive', () => {
  const edited = attackParticipant({ ...newAttackSide('contact'), basis: live.basis, edits: { sizeHS: '500', shields: '0', x: '', msp: '0', damage: '0' } })
  const file = exported(edited)
  assert.deepEqual([file.target.original.sizeHS, file.target.values.sizeHS, file.target.origins.sizeHS], [400, 500, 'assumed'])
  assert.deepEqual([file.target.values.shields, file.target.values.msp, file.target.values.damage, file.geometry.rangeKm], [0, 0, [], null])
  assert.equal(file.target.origins.x, 'unknown')
  assert.deepEqual([live.values.sizeHS, live.values.x, live.origins.sizeHS], [400, 3, 'observed'])
})
await check('relative motion is vector subtraction, not a difference of speed magnitudes', () => {
  const moving = scene(manual({ x: '-12', y: '5', vx: '0', vy: '6' }))
  assert.deepEqual([moving.geometry.dx, moving.geometry.dy, moving.geometry.rangeKm, moving.geometry.dvx, moving.geometry.dvy, moving.geometry.relativeSpeed], [-12, 5, 13, 3, -4, 5])
  assert.equal(scene(live, '0').geometry.rangeKm, 0)
  assert.equal(scene(live, '0').geometry.rangeOrigin, 'assumed')
  for (const bad of ['Infinity', '-1', '2 km']) assert.equal(attackInputFile(scene(live, bad)), null)
})
await check('invalid edits remove the export rather than retaining the preceding hull', () => {
  const values = { width: '12', thickness: '3', damage: '12:3, 5:2', shields: '1.5' }
  assert.deepEqual(exported(manual(values)).target.values.damage, [{ column: 12, depth: 3 }, { column: 5, depth: 2 }])
  for (const edit of [{ width: '11' }, { damage: '2:1,2:2' }, { damage: '0:1' }, { damage: '1:4' }, { damage: 'bad' }, { crew: '2.5' }, { shields: '-1' }]) assert.equal(attackInputFile(scene(manual({ ...values, ...edit }))), null)
  assert.equal(attackInputFile(scene(null)), null)
})
await check('a box launcher has its own reload and payload, not a beam power deficit', () => {
  const mount = { kind: 'box-launcher', payload: 'carrier', values: { rounds: '0', count: '3', reload: '2.5', powerDeficit: '20' } }
  const [record] = exported(manual({}, [mount])).target.mounts
  assert.deepEqual([record.payload, record.rounds, record.count, record.reload, record.powerDeficit], ['carrier', 0, 3, 2.5, undefined])
  assert.equal(attackInputFile(scene(manual({}, [{ ...mount, values: { rounds: '0.5' } }]))), null)
})
await check('a gauss turret uses its damage range, a lance its fixed range and beam control its own limit', () => {
  const d = { Weapon: 1, BeamWeapon: 1, IgnoreShields: 0, IgnoreArmour: 0, ElectronicOnly: 0, SpecialFunction: 0, SpinalWeapon: 0, ArmourRetardation: 0 }
  const components = [
    { id: 1, design: { ...d, ComponentTypeID: 45, TurretWeaponID: 500317, DamageOutput: 1, RangeModifier: 480000, MaxWeaponRange: 0, NumberOfShots: 64 } },
    { id: 2, design: { ...d, ComponentTypeID: 30, SpecialFunction: 3, TurretWeaponID: 500331, DamageOutput: 192, MaxWeaponRange: 12000000, NumberOfShots: 3 } },
    { id: 3, design: { ComponentTypeID: 19, ComponentValue: 700000, MaxSensorRange: 0 } },
  ]
  const fit = attackFit({ components, missiles: [] })

  assert.deepEqual(fit.mounts.map((row) => [row.profile.kind, row.rangeKm, row.shots]), [['turret-gauss', 480000, 64], ['turret-lance', 12000000, 3]])
  assert.equal(fit.controls[0].rangeKm, 700000)
})
await check('zero retardation and multiple warheads cannot masquerade as other manual profiles', () => {
  const profile = (kind, payload, values) => manual({}, [{ kind, payload, values }])

  assert.equal(attackInputFile(scene(profile('meson', null, { retardation: '1.01' }))), null)
  assert.equal(attackInputFile(scene(profile('meson', null, { retardation: '0' }))), null)
  assert.equal(exported(profile('meson', null, { retardation: '0.5' })).target.mounts[0].retardation, 0.5)
  assert.equal(exported(profile('launcher', 'multiple', { warheads: '3' })).target.mounts[0].warheads, 3)
  for (const payload of ['multiple', 'multiple-enhanced-radiation']) {
    assert.equal(attackInputFile(scene(profile('launcher', payload, { warheads: '1' }))), null)
    assert.equal(exported(profile('launcher', payload, { warheads: '' })).target.mounts[0].warheads, null)
  }
  assert.equal(exported(profile('launcher', 'laser', { warheads: '3' })).target.mounts[0].warheads, undefined)
})
await check('a surface mount uses a timer, not reactor power or launcher ammunition', () => {
  const [sto] = exported(manual({}, [{ kind: 'sto', values: { reload: '6', powerDeficit: '42', rounds: '7' } }])).target.mounts

  assert.deepEqual([sto.platform, sto.reload, sto.powerDeficit, sto.rounds], ['surface', 6, undefined, undefined])
})
await check('a damaged turret remains one fitted mount with its own firing flags', () => {
  const design = { ComponentTypeID: 34, Weapon: 1, BeamWeapon: 1, IgnoreShields: 1, IgnoreArmour: 0, ElectronicOnly: 0, SpecialFunction: 0, SpinalWeapon: 0, TurretWeaponID: 4, ArmourRetardation: 0, NumberOfShots: 6 }
  const fit = attackFit({ components: [{ id: 1, design, mounted: 1, working: 0, turretWeapon: { ArmourRetardation: 0.5 } }, { id: 2, design: { ComponentTypeID: 19, Weapon: 0, BeamWeapon: 0, SpecialFunction: 0 } }], missiles: [] })
  assert.deepEqual(fit.mounts.map((mount) => [mount.profile.kind, mount.working, mount.design.NumberOfShots]), [['turret-meson-zero', 0, 6]])
  assert.deepEqual(fit.controls.map((control) => control.id), [2])
})
await check('roll mode separates one-based dice from fractional draws and never starts a comparison', () => {
  const values = { current: { options: { increments: [{ seconds: 5 }] } }, saved: { options: { increments: [{ seconds: 10 }] } }, mode: 'rolls', supplied: '0, 0.125  1, 10000' }
  const input = attackRequest(values)
  assert.deepEqual([input.rolls, input.count, input.b], [[0, 0.125, 1, 10000], 1, null])
  for (const supplied of ['', '1,,3', '4,', '1.1', 'Infinity', '-1', '0x10', '1 '.repeat(30001)]) assert.throws(() => attackRequest({ ...values, supplied }), RangeError)
})

await check('trials reject a mixed time horizon, empty seed, fractional count or over-budget batch', () => {
  const current = { options: { increments: [{ seconds: 5 }, { seconds: 5 }] } }
  const values = { current, saved: { options: { increments: [{ seconds: 10 }] } }, mode: 'trials', trials: '100000', seed: '4294967295' }
  const input = attackRequest(values)
  assert.deepEqual([input.a.options.increments, input.b.options.increments, input.count, input.seed, input.rolls], [[{ seconds: 10 }], [{ seconds: 5 }, { seconds: 5 }], 100000, 4294967295, null])
  for (const edit of [{ trials: '1' }, { trials: '2.5' }, { trials: '100001' }, { seed: '' }, { seed: '-1' }, { seed: '4294967296' }, { saved: { options: { increments: [{ seconds: 15 }] } } }]) assert.throws(() => attackRequest({ ...values, ...edit }), RangeError)
})

await check('repeat IDs cannot republish inputs after changing viewer, fork, spy setting or save generation', async () => {
  const stubs = Object.fromEntries(['dayjs', 'dayjs/plugin/utc.js', 'romanum'].map((name) => [name, `import { createRequire } from 'node:module'\nexport default createRequire(${JSON.stringify(path.resolve('package.json'))})(${JSON.stringify(name)})`]))
  const options = await loadPage('components/armour/AttackSetup', { stubs })
  const vm = instantiate(options, { $store: { getters: {} } })
  let notify
  vm.$store.watch = (read, update) => {
    notify = (changes = {}) => {
      const current = { ...scope, ...changes }
      update(read({ ...current, freshness: { generation: current.generation }, config: { get: () => current.spy } }, { 'history/campaign': current }))
    }
    notify()
    return () => { notify = null }
  }
  options.created.call(vm)
  for (const change of [{ RaceID: 8 }, { GameID: 2 }, { branchId: 'B' }, { campaignId: 'other' }, { generation: 2 }, { spy: true }]) {
    vm.exampleId = 'missile'
    vm.loadExample()
    assert.equal(vm.target.mounts[0].kind, 'ciws')
    const previous = vm.scope.scopeGeneration
    vm.sides.attacker.edits.crew = 20
    vm.sides.target = { ...newAttackSide('contact'), id: 10, choices: tracks, basis: live.basis }
    vm.range = '17'
    assert.equal(JSON.parse(attackInputFile(vm.scenario)).target.basis.observed.name, 'Dove')
    const pending = vm.select('target', 'contact', 10)
    assert.equal(attackInputFile(vm.scenario), null)
    notify(change)
    notify()
    await pending
    assert.equal(attackInputFile(vm.scenario), null)
    assert.equal(vm.target.basis, null)
    assert.deepEqual([vm.orders.attacker.confirmed, vm.orders.target.confirmed, vm.example, vm.scope.scopeGeneration > previous], [false, false, null, true])
    assert.equal(vm.attacker.values.crew, null)
    assert.equal(vm.scenario.geometry.rangeKm, null)
  }
  options.beforeDestroy.call(vm)
})
db.close()
console.log(`${passed} of ${total} attack scenario checks passed`)
