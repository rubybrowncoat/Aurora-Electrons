/*
  Checks what a fleet still detects after it loses a sensor (src/renderer/utilities/sensor-redundancy.js): the sensors its ships carry, the range of each kind against a stated target, and what every loss of one sensor or one ship leaves.

  bun scripts/check-sensor-redundancy.js

  The oracle is SQL on two played saves and the arithmetic below, never the module:
  - An active sensor or missile fire control reaches its stored range, times (signature / resolution) squared while the signature is under the resolution, times 0.75 for each jammer level above its ECCM. A passive sensor reaches 250,000 km times the square root of sensitivity times signature. A beam fire control has its stored range.
  - A ship is one source for each design it has an undamaged copy of. A ship in a hangar is none. An active sensor needs the ship's switch on and a resolution not above the ship's limit; a computer-run race's sensors of resolution 1 search with the switch off, without ECCM.
  - The ELINT modules of a ship are one EM source of their summed rating, cut to a whole number.
  - A ship whose class is not in the save, has no component there or mounts a design that is not there is unknown in every kind.
  - The longest source decides. The oracle takes one copy, or one ship, away and works the whole fleet out again.

  Every planted row is written to a copy of a save in the temp folder and rolled back after its check. A save that is not there is reported as skipped. Prints `N of N sensor redundancy checks passed`; exit code 1 when a check fails.
*/
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { Database } from 'bun:sqlite'
import { targetOf } from '../src/renderer/utilities/sensor-planner'
import { fleetRedundancy, fleetsAtPoint, loadSensorFleets, loadSystemSensors, otherSources } from '../src/renderer/utilities/sensor-redundancy'
import { coverageRows, typedFigure } from '../src/renderer/utilities/sensor-view'
import assert from './lib/bounded-assert'

const [THERMAL, EM, ACTIVE, MISSILE_FC, BEAM_FC, ELINT] = [8, 41, 24, 25, 19, 66]
const KIND = { [THERMAL]: 'thermal', [EM]: 'em', [ELINT]: 'em', [ACTIVE]: 'active', [MISSILE_FC]: 'missileFireControl', [BEAM_FC]: 'beamFireControl' }
const KINDS = ['active', 'thermal', 'em', 'missileFireControl', 'beamFireControl']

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

const near = (actual, expected, message) => assert.ok(actual === expected || (typeof actual === 'number' && typeof expected === 'number' && Math.abs(actual - expected) <= 1e-9 * Math.max(1, Math.abs(expected))), `${message}: ${actual} is not ${expected}`)

// ---------- hand-worked fleets ----------

const row = (fields) => ({ ShipID: 1, ShipName: `Ship ${fields.ShipID || 1}`, FleetID: 5, ShipClassID: 9, ClassName: 'Class', ActiveSensorsOn: 1, MaxActiveResolution: 1000, MothershipID: 0, CarrierKnown: 0, NPR: 0, NumComponent: 1, DamageRows: 0, Damaged: null, SDComponentID: 100, Name: 'Sensor', ComponentTypeID: ACTIVE, ComponentValue: 20, MaxSensorRange: 100e6, Resolution: 100, ECCM: 0, ...fields })
const thermalRow = (fields) => row({ SDComponentID: 200, ComponentTypeID: THERMAL, ComponentValue: 25, MaxSensorRange: 0, Resolution: 0, ...fields })
const elintRow = (fields) => row({ SDComponentID: 300, ComponentTypeID: ELINT, ComponentValue: 10.5, MaxSensorRange: 0, Resolution: 0, ...fields })

// A ship of 2,500 t: a cross-section of 50 HS.
const SHIP = targetOf({ kind: 'tons', tons: '2500' })
const signature = (value) => typedFigure(value, 'a signature', '')
const run = (rows, fields = {}) => fleetRedundancy(rows, { target: SHIP.results[0], jammer: 0, thermal: signature(100), em: signature(100), ...fields })
const kindOf = (result, key) => result.kinds.find((kind) => kind.key === key)
const lossesOf = (result, key) => result.sensors.filter((sensor) => sensor.kind === key).map(({ loss }) => loss)
const effects = (result, key) => lossesOf(result, key).map(({ effect }) => effect)

await check('two ships with one sensor each keep the range after either is lost', () => {
  const result = run([row({ ShipID: 1 }), row({ ShipID: 2 })])

  // 100 million km x (50 / 100) squared.
  near(kindOf(result, 'active').standing.km, 25e6, 'range')
  assert.deepEqual(effects(result, 'active'), ['none', 'none'])
  assert.deepEqual(result.ships.map(({ losses }) => losses.active.effect), ['none', 'none'])
  lossesOf(result, 'active').forEach((loss) => near(loss.after.km, 25e6, 'range left'))
})

await check('two copies on one ship survive the loss of one and not that of the ship', () => {
  const result = run([row({ NumComponent: 2 })])

  assert.deepEqual(effects(result, 'active'), ['none'])
  assert.deepEqual(result.ships.map(({ losses }) => losses.active.effect), ['lost'])
})

await check('of two mounted with one damaged the other counts, and its loss leaves none', () => {
  const result = run([row({ NumComponent: 2, DamageRows: 1, Damaged: 1 })])
  const [sensor] = result.sensors

  near(kindOf(result, 'active').standing.km, 25e6, 'range')
  assert.deepEqual([sensor.mounted, sensor.working, sensor.condition, sensor.loss.effect], [2, 1, 'working', 'lost'])
})

await check('a ship lost with a sensor that does not count says so and why, and a kind it has not is left out', () => {
  const result = run([row({ ShipID: 1 }), row({ ShipID: 2, ActiveSensorsOn: 0 }), thermalRow({ ShipID: 2 }), row({ ShipID: 3, DamageRows: 1, Damaged: 1 })])
  const ship = (id) => result.ships.find(({ shipId }) => shipId === id)

  assert.deepEqual([ship(2).losses.active.effect, ship(2).conditions.active, ship(2).losses.thermal.effect, 'em' in ship(2).losses], ['idle', ['off'], 'lost', false])
  // Nothing of the third counts, so it is no loss to list.
  assert.deepEqual(result.ships.map(({ shipId }) => shipId).sort(), [1, 2])
})

await check('a ship that cannot be read is unknown in every kind, not none', () => {
  const unread = { ...row({ ShipID: 2, ClassName: null }), SDComponentID: undefined, ComponentTypeID: null }
  const alone = run([unread])
  const ofKind = (result, read) => result.kinds.map(read)

  assert.deepEqual(ofKind(alone, ({ mounted, unread: ships, standing, worst }) => [mounted, ships, standing.any, standing.km, worst.effect].join()), KINDS.map(() => '0,1,true,,unknown'))
  assert.deepEqual([alone.unread, alone.sensors.length, alone.ships.length], [['Ship 2'], 0, 1])
  assert.ok(Object.values(alone.ships[0].losses).every(({ effect }) => effect === 'unknown'))
  coverageRows(alone, String).forEach((entry) => assert.ok(entry.range.result && entry.range.result.value === null))
  // Beside a known sensor the range is a lower bound, and the loss of that sensor is unknown.
  const beside = run([row({}), unread])

  assert.deepEqual([kindOf(beside, 'active').standing.km, kindOf(beside, 'active').standing.open, effects(beside, 'active').join()], [25e6, true, 'unknown'])
  // In a hangar it is no source for certain, and with the switch off no active one, unless a computer runs the race.
  assert.ok(run([{ ...unread, MothershipID: 7, CarrierKnown: 1 }]).kinds.every(({ standing, unread: ships }) => !standing.any && ships === 1))
  assert.deepEqual([{ NPR: 0 }, { NPR: 1 }].map((race) => ofKind(run([{ ...unread, ActiveSensorsOn: 0, ...race }]), ({ standing }) => standing.any)), [[false, true, true, true, true], [true, true, true, true, true]])
})

await check('the only active sensor lost leaves none, and the thermal sensor beside it stays thermal', () => {
  const result = run([row({}), thermalRow({})])
  const [loss] = lossesOf(result, 'active')

  assert.deepEqual([loss.effect, loss.after.any, loss.after.km, loss.byKm], ['lost', false, null, null])
  // 250,000 km x the root of 25 x 100.
  near(kindOf(result, 'thermal').standing.km, 12.5e6, 'thermal range')
  assert.deepEqual([kindOf(result, 'em').standing.any, kindOf(result, 'missileFireControl').standing.any], [false, false])
})

await check('a fleet with passive sensors alone has no active range, never a figure', () => {
  const result = run([thermalRow({})])
  const rows = coverageRows(result, String)

  assert.deepEqual([kindOf(result, 'active').standing.any, kindOf(result, 'active').worst], [false, null])
  assert.equal(rows.find(({ key }) => key === 'active').range.result, null)
  near(rows.find(({ key }) => key === 'thermal').range.result.value, 12.5e6, 'thermal row')
})

await check('the loss of the longer of two sensors shortens the range by their difference', () => {
  // 100 million km at R100 reaches 25 million km, 8 million km at R20 its whole range.
  const result = run([row({}), row({ ShipID: 2, SDComponentID: 101, MaxSensorRange: 8e6, Resolution: 20 })])

  assert.deepEqual(effects(result, 'active'), ['shorter', 'none'])
  near(lossesOf(result, 'active')[0].byKm.value, 17e6, 'shorter by')
  near(lossesOf(result, 'active')[0].after.km, 8e6, 'left')
})

await check('a jammer changes which sensor reaches furthest, and no passive or beam range', () => {
  const rows = [row({}), row({ ShipID: 2, SDComponentID: 101, MaxSensorRange: 80e6, ECCM: 2 }), thermalRow({}), row({ SDComponentID: 400, ComponentTypeID: BEAM_FC, ComponentValue: 192000 })]
  const [clear, jammed] = [0, 3].map((jammer) => run(rows, { jammer }))

  near(kindOf(clear, 'active').standing.km, 25e6, 'clear')
  // ECCM 2 leaves one level: 80 million km x 0.25 x 0.75. Without it three: 100 x 0.25 x 0.421875.
  near(kindOf(jammed, 'active').standing.km, 15e6, 'jammed')
  near(lossesOf(jammed, 'active')[0].after.km, 10.546875e6, 'jammed, best lost')
  ;[clear, jammed].forEach((result) => {
    near(kindOf(result, 'thermal').standing.km, 12.5e6, 'thermal')
    near(kindOf(result, 'beamFireControl').standing.km, 192000, 'beam')
  })
})

await check('a missile is 0.3 HS to a search sensor, its size in MSP to a fire control, and takes no jammer', () => {
  const rows = [row({ Resolution: 1 }), row({ SDComponentID: 500, ComponentTypeID: MISSILE_FC, Resolution: 10 })]
  const result = run(rows, { target: targetOf({ kind: 'missile', msp: '5' }).results[0], jammer: 4 })

  near(kindOf(result, 'active').standing.km, 9e6, 'search')
  near(kindOf(result, 'missileFireControl').standing.km, 25e6, 'fire control')
})

await check('what does not count: a sensor switched off, above the limit, in a hangar or damaged', () => {
  const states = [
    ['off', { ActiveSensorsOn: 0 }],
    ['limit', { MaxActiveResolution: 99 }],
    ['carried', { MothershipID: 7, CarrierKnown: 1 }],
    ['damaged', { DamageRows: 1, Damaged: 1 }],
  ]

  states.forEach(([condition, fields]) => {
    const result = run([row({ ShipID: 1, ...fields }), row({ ShipID: 2, SDComponentID: 101, MaxSensorRange: 40e6 })])

    near(kindOf(result, 'active').standing.km, 10e6, condition)
    assert.equal(result.sensors.find(({ shipId }) => shipId === 1).condition, condition)
    assert.deepEqual(effects(result, 'active').sort(), ['idle', 'lost'])
  })
  // The limit is inclusive.
  near(kindOf(run([row({ MaxActiveResolution: 100 })]), 'active').standing.km, 25e6, 'at the limit')
})

await check('all switched on counts a sensor that is off and still not one above the limit', () => {
  const result = run([row({ ActiveSensorsOn: 0 }), row({ ShipID: 2, SDComponentID: 101, MaxSensorRange: 200e6, ActiveSensorsOn: 0, MaxActiveResolution: 50 })], { switches: 'on' })

  near(kindOf(result, 'active').standing.km, 25e6, 'range')
  assert.equal(kindOf(result, 'active').conditions.limit, 1)
})

await check('the switch and the limit touch no passive sensor and no fire control', () => {
  const silent = { ActiveSensorsOn: 0, MaxActiveResolution: 1 }
  const result = run([thermalRow(silent), row({ SDComponentID: 500, ComponentTypeID: MISSILE_FC, ...silent })])

  near(kindOf(result, 'thermal').standing.km, 12.5e6, 'thermal')
  near(kindOf(result, 'missileFireControl').standing.km, 25e6, 'fire control')
})

await check('a computer-run race searches at resolution 1 with the switch off, without its ECCM', () => {
  const rows = [row({ NPR: 1, ActiveSensorsOn: 0, Resolution: 1, ECCM: 5 }), row({ NPR: 1, ShipID: 2, ActiveSensorsOn: 0, SDComponentID: 101, MaxSensorRange: 900e6 })]

  near(kindOf(run(rows, { jammer: 1 }), 'active').standing.km, 75e6, 'range')
  assert.equal(kindOf(run(rows.map((entry) => ({ ...entry, NPR: 0 }))), 'active').standing.any, false)
})

await check('a sensor of unknown state is unknown alone, a lower bound beside a shorter one, and no matter beside a longer one', () => {
  const open = { DamageRows: 1, Damaged: null }
  const alone = run([row(open)])
  const beside = run([row(open), row({ ShipID: 2, SDComponentID: 101, MaxSensorRange: 40e6 })])
  const under = run([row({ ...open, SDComponentID: 101, MaxSensorRange: 40e6 }), row({ ShipID: 2 })])

  assert.deepEqual([kindOf(alone, 'active').standing.km, kindOf(alone, 'active').standing.open, effects(alone, 'active').join()], [null, true, 'unknown'])
  assert.equal(coverageRows(alone, String)[0].range.result.value, null)
  assert.deepEqual([kindOf(beside, 'active').standing.km, kindOf(beside, 'active').standing.open, effects(beside, 'active').join()], [10e6, true, 'unknown,unknown'])
  assert.deepEqual([kindOf(under, 'active').standing.km, kindOf(under, 'active').standing.open], [25e6, false])
  assert.equal(under.sensors.find(({ shipId }) => shipId === 1).loss.effect, 'none')
  // The longer one lost: the other may or may not work.
  assert.equal(under.sensors.find(({ shipId }) => shipId === 2).loss.effect, 'unknown')
  // A carrier the save does not hold leaves the ship's place unknown.
  assert.equal(run([row({ MothershipID: 7, CarrierKnown: 0 })]).sensors[0].condition, 'unknown')
})

await check('the ELINT modules of a ship add up and are cut to a whole number', () => {
  const result = run([elintRow({ NumComponent: 2 })], { em: signature(100) })

  near(kindOf(result, 'em').standing.km, 250000 * Math.sqrt(21 * 100), 'two modules')
  near(lossesOf(result, 'em')[0].after.km, 250000 * Math.sqrt(10 * 100), 'one module left')
  // Beside an EM sensor of 30 the longer decides, not the sum.
  near(kindOf(run([elintRow({ NumComponent: 2 }), row({ SDComponentID: 201, ComponentTypeID: EM, ComponentValue: 30 })]), 'em').standing.km, 250000 * Math.sqrt(3000), 'beside a sensor')
})

await check('a damaged ELINT module leaves the sum, and one of unknown state leaves it unknown', () => {
  const other = elintRow({ SDComponentID: 301, ComponentValue: 8 })
  const damaged = run([elintRow({ DamageRows: 1, Damaged: 1 }), other])
  const unknown = run([elintRow({ DamageRows: 1, Damaged: null }), other])
  const all = run([elintRow({ DamageRows: 1, Damaged: 1 })])

  near(kindOf(damaged, 'em').standing.km, 250000 * Math.sqrt(8 * 100), 'the other module')
  assert.deepEqual([damaged.sensors[0].mounted, damaged.sensors[0].working, ...effects(damaged, 'em')], [2, 1, 'lost'])
  assert.deepEqual([unknown.sensors[0].condition, kindOf(unknown, 'em').standing.km, ...effects(unknown, 'em')], ['unknown', null, 'unknown'])
  assert.deepEqual([all.sensors[0].condition, kindOf(all, 'em').standing.any], ['damaged', false])
})

await check('ELINT ratings are added as decimals, and a sum under 1 is nothing without being damaged', () => {
  const modules = [0.2, 0.7, 0.1].map((ComponentValue, index) => elintRow({ SDComponentID: 300 + index, ComponentValue }))
  const one = run(modules)
  const none = run([elintRow({ ComponentValue: 0.4, NumComponent: 2 })])

  // 0.2 + 0.7 + 0.1 is 1 as decimals and 0.9999999999999999 as doubles.
  near(kindOf(one, 'em').standing.km, 250000 * Math.sqrt(100), 'a sum of 1')
  assert.deepEqual(effects(one, 'em'), ['lost'])
  assert.deepEqual([kindOf(none, 'em').standing.any, effects(none, 'em').join(), kindOf(none, 'em').conditions.damaged], [false, 'idle', 0])
})

await check('a blank signature leaves its kind unknown and the others alone', () => {
  const result = run([row({}), thermalRow({})], { thermal: null })

  assert.deepEqual([kindOf(result, 'thermal').standing.km, kindOf(result, 'thermal').standing.any], [null, true])
  near(kindOf(result, 'active').standing.km, 25e6, 'active')
  assert.equal(run([row({})], { target: targetOf({ kind: 'tons', tons: '' }).results[0] }).kinds[0].standing.km, null)
})

await check('the stated distance is reached up to the range itself, and a loss that ends that is marked', () => {
  const rows = [row({}), row({ ShipID: 2, SDComponentID: 101, MaxSensorRange: 40e6 })]
  const held = (distanceKm) => run(rows, { distanceKm })
  const dropped = (result) => lossesOf(result, 'active').map((loss) => loss.dropped)

  assert.deepEqual([25e6, 25e6 + 1, 10e6].map((distance) => kindOf(held(distance), 'active').held), ['covers', 'short', 'covers'])
  assert.deepEqual([dropped(held(25e6)), dropped(held(10e6)), dropped(held(25e6 + 1))], [[true, false], [false, false], [false, false]])
  assert.equal(kindOf(held(25e6), 'thermal').held, 'none')
  assert.equal(kindOf(run(rows), 'active').held, null)
  assert.equal(kindOf(run([row({ DamageRows: 1, Damaged: null })], { distanceKm: 1 }), 'active').held, 'unknown')
})

await check('fleets at the same point hold up detection and no fire control, and are not listed as losses', () => {
  const rows = [row({}), row({ SDComponentID: 500, ComponentTypeID: MISSILE_FC })]
  const backing = rows.map((entry) => ({ ...entry, ShipID: 2, FleetID: 6 }))
  const result = run(rows, { backing })

  assert.deepEqual([effects(result, 'active'), effects(result, 'missileFireControl')], [['none'], ['lost']])
  assert.deepEqual([result.sensors.length, result.ships.length], [2, 1])
  // Backing counts as saved, whatever the fleet is taken with.
  assert.deepEqual(effects(run(rows, { switches: 'on', backing: backing.map((entry) => ({ ...entry, ActiveSensorsOn: 0 })) }), 'active'), ['lost'])
  // What of the backing leaves a kind open is counted by kind: a sensor of unknown state, and a ship that cannot be read, whose switch is off.
  const open = run(rows, { backing: [{ ...backing[0], DamageRows: 1, Damaged: null }, { ...backing[0], ShipID: 3, ActiveSensorsOn: 0, SDComponentID: undefined, ComponentTypeID: null }] })

  assert.deepEqual(open.kinds.map(({ backing: { unknown, unread } }) => [unknown, unread]), [[1, 0], [0, 1], [0, 1], [0, 0], [0, 0]])
  // The backing alone sets the range where the fleet itself has nothing.
  const lent = run([], { backing })

  near(kindOf(lent, 'active').standing.km, 25e6, 'range of the backing')
  assert.deepEqual([kindOf(lent, 'active').mounted, kindOf(lent, 'active').worst, kindOf(lent, 'missileFireControl').standing.any], [0, null, false])
})

// ---------- the saves ----------

const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'ae-sensor-redundancy-'))
const copies = []

const openCopy = ({ file, scope }) => {
  const source = path.resolve(import.meta.dir, '..', 'saves', file)

  if (!fs.existsSync(source)) return null

  const target = path.join(folder, file)

  fs.copyFileSync(source, target)

  const db = new Database(target)

  copies.push([db, target])

  return { db, file, scope, database: { query: async (sql, { replacements = {} } = {}) => [db.query(sql).all(Object.fromEntries(Object.entries(replacements).map(([name, value]) => [`:${name}`, value])))] } }
}

// The oracle's fleet: each ship's designs with their mounted and undamaged copies, read table by table.
const oracleShips = ({ db, scope }, fleetId) => {
  const ships = db.query('select * from FCT_Ship where GameID = ? and RaceID = ? and FleetID = ?').all(scope.GameID, scope.RaceID, fleetId)
  const npr = db.query('select NPR from FCT_Race where RaceID = ? and GameID = ?').get(scope.RaceID, scope.GameID).NPR === 1

  return ships.map((ship) => ({
    ship,
    npr,
    parts: db.query(`select c.*, cc.NumComponent from FCT_ClassComponent cc join FCT_ShipDesignComponents c on c.SDComponentID = cc.ComponentID where cc.ClassID = ? and c.ComponentTypeID in (${Object.keys(KIND).join()})`).all(ship.ShipClassID).map((part) => {
      const damage = db.query('select Number from FCT_DamagedComponent where ShipID = ? and ComponentID = ? and GameID = ?').get(ship.ShipID, part.SDComponentID, scope.GameID)

      return { part, left: part.NumComponent - (damage ? damage.Number : 0) }
    }),
  }))
}

// The longest range of each kind of those ships against the scenario, null for none.
const oracleRanges = (ships, { hs, jammer, thermal, em }) => {
  const best = Object.fromEntries(KINDS.map((kind) => [kind, null]))
  const offer = (kind, km) => { best[kind] = Math.max(best[kind] ?? 0, km) }

  ships.forEach(({ ship, npr, parts }) => {
    if (ship.MothershipID > 0) return

    let elint = 0

    parts.filter(({ left }) => left > 0).forEach(({ part, left }) => {
      const seen = (eccm) => part.MaxSensorRange * Math.min(1, hs / part.Resolution) ** 2 * 0.75 ** Math.max(0, jammer - eccm)
      const type = part.ComponentTypeID

      if (type === ACTIVE && ship.ActiveSensorsOn && part.Resolution <= ship.MaxActiveResolution) offer('active', seen(part.ECCM))
      if (type === ACTIVE && !ship.ActiveSensorsOn && npr && part.Resolution === 1) offer('active', seen(0))
      if (type === MISSILE_FC) offer('missileFireControl', seen(part.ECCM))
      if (type === BEAM_FC) offer('beamFireControl', part.ComponentValue)
      if (type === THERMAL) offer('thermal', 250000 * Math.sqrt(part.ComponentValue * thermal))
      if (type === EM) offer('em', 250000 * Math.sqrt(part.ComponentValue * em))
      if (type === ELINT) elint += left * part.ComponentValue
    })
    if (Math.floor(elint) > 0) offer('em', 250000 * Math.sqrt(Math.floor(elint) * em))
  })

  return best
}

// The ships with one copy of a design gone from one of them; of a ship's ELINT modules the strongest goes.
const without = (ships, shipId, componentId) => ships.map((entry) => (entry.ship.ShipID !== shipId ? entry : { ...entry, parts: entry.parts.map((item) => (item.part.SDComponentID === componentId ? { ...item, left: item.left - 1 } : item)) }))
const strongestElint = (ships, shipId) => ships.find(({ ship }) => ship.ShipID === shipId).parts.filter(({ part, left }) => part.ComponentTypeID === ELINT && left > 0).sort((a, b) => b.part.ComponentValue - a.part.ComponentValue)[0].part.SDComponentID

const SCENARIO = { hs: 50, jammer: 1, thermal: 350, em: 1200 }

const redundancyOf = async (save, fleet) => {
  const system = await loadSystemSensors(save.database, { ...save.scope, SystemID: fleet.SystemID })

  return { system, result: run(system.ships.filter(({ FleetID }) => FleetID === fleet.FleetID), { jammer: SCENARIO.jammer, thermal: signature(SCENARIO.thermal), em: signature(SCENARIO.em) }) }
}

const verdictOf = (before, after) => (after === null ? 'lost' : after === before ? 'none' : 'shorter')

// Every range now, and after every loss of one sensor and of one ship, against the oracle. Returns how many losses of each effect it compared.
const compareFleet = async (save, fleet) => {
  const { result } = await redundancyOf(save, fleet)
  const ships = oracleShips(save, fleet.FleetID)
  const now = oracleRanges(ships, SCENARIO)
  const seen = { idle: 0, none: 0, shorter: 0, lost: 0, unknown: 0 }
  const mounted = ships.flatMap(({ ship, parts }) => [...new Set(parts.map(({ part }) => (part.ComponentTypeID === ELINT ? `${ship.ShipID}-elint` : `${ship.ShipID}-${part.SDComponentID}`)))])

  assert.deepEqual(result.sensors.map(({ key }) => key).sort(), mounted.sort())
  KINDS.forEach((kind) => near(kindOf(result, kind).standing.km, now[kind], `${fleet.FleetName}: ${kind}`))
  result.sensors.forEach((sensor) => {
    seen[sensor.loss.effect]++
    if (sensor.loss.effect === 'idle') {
      // Alone in the fleet, a sensor that is not counted must give nothing.
      const alone = ships.filter(({ ship }) => ship.ShipID === sensor.shipId).map((entry) => ({ ...entry, parts: entry.parts.filter(({ part }) => (sensor.elint ? part.ComponentTypeID === ELINT : part.SDComponentID === sensor.componentId)) }))

      assert.equal(oracleRanges(alone, SCENARIO)[sensor.kind], null)
    } else {
      const left = oracleRanges(without(ships, sensor.shipId, sensor.elint ? strongestElint(ships, sensor.shipId) : sensor.componentId), SCENARIO)[sensor.kind]

      near(sensor.loss.after.km, left, `${sensor.shipName}: ${sensor.name} lost`)
      assert.equal(sensor.loss.effect, verdictOf(now[sensor.kind], left))
      if (sensor.loss.effect === 'shorter') near(sensor.loss.byKm.value, now[sensor.kind] - left, 'shorter by')
    }
  })

  const alone = new Map(ships.map((entry) => [entry.ship.ShipID, oracleRanges([entry], SCENARIO)]))
  const kindsOf = ({ parts }) => [...new Set(parts.map(({ part }) => KIND[part.ComponentTypeID]))].sort()

  // The ships listed are those that give something of a kind by themselves, each with every kind it has aboard.
  assert.deepEqual(result.ships.map(({ shipId, losses }) => [shipId, ...Object.keys(losses).sort()].join()).sort(), ships.filter(({ ship }) => Object.values(alone.get(ship.ShipID)).some((km) => km !== null)).map((entry) => [entry.ship.ShipID, ...kindsOf(entry)].join()).sort())
  result.ships.forEach(({ shipId, losses }) => {
    const left = oracleRanges(ships.filter(({ ship }) => ship.ShipID !== shipId), SCENARIO)

    Object.entries(losses).forEach(([kind, loss]) => {
      near(loss.after.km, left[kind], `ship ${shipId} lost: ${kind}`)
      assert.equal(loss.effect, alone.get(shipId)[kind] === null ? 'idle' : verdictOf(now[kind], left[kind]))
    })
  })

  return seen
}

const SAVES = [
  { file: 'AuroraDB-320-spookyerol-contacts.db', scope: { GameID: 141, RaceID: 784 }, fleets: 40 },
  { file: 'AuroraDB-skoormit-unknown.db', scope: { GameID: 138, RaceID: 785 }, fleets: 40 },
]

try {
  for (const entry of SAVES) {
    const save = openCopy(entry)

    if (!save) {
      console.log(`SKIP ${entry.file}: the save is not there`)
      continue
    }

    const { db, scope } = save
    const fleets = await loadSensorFleets(save.database, scope)
    const byId = new Map(fleets.map((fleet) => [fleet.FleetID, fleet]))
    // The fleets with the most sensor designs of a kind, those that search now, and every fleet with a damaged sensor.
    const chosen = db.query(`select FleetID from (select s.FleetID, count(distinct c.SDComponentID) as Designs, max(s.ActiveSensorsOn) as Searches, max(exists (select 1 from FCT_DamagedComponent d where d.ShipID = s.ShipID and d.ComponentID = c.SDComponentID)) as Hurt from FCT_Ship s join FCT_ClassComponent cc on cc.ClassID = s.ShipClassID join FCT_ShipDesignComponents c on c.SDComponentID = cc.ComponentID where s.GameID = ${scope.GameID} and s.RaceID = ${scope.RaceID} and c.ComponentTypeID in (${Object.keys(KIND).join()}) group by s.FleetID) order by Hurt desc, Searches desc, Designs desc, FleetID limit ${entry.fleets}`).all().map(({ FleetID }) => byId.get(FleetID))

    await check(`${entry.file}: the fleets listed are the race's fleets with a ship`, () => {
      const held = db.query('select FleetID, count(*) as Ships from FCT_Ship where GameID = ? and RaceID = ? group by FleetID').all(scope.GameID, scope.RaceID)

      assert.deepEqual([...fleets].map(({ FleetID, Ships }) => [FleetID, Ships]).sort(([a], [b]) => a - b), held.map(({ FleetID, Ships }) => [FleetID, Ships]).sort(([a], [b]) => a - b))
    })

    await check(`${entry.file}: every range and every loss of ${chosen.length} fleets as the oracle gives them`, async () => {
      const total = { idle: 0, none: 0, shorter: 0, lost: 0, unknown: 0 }

      for (const fleet of chosen) {
        const seen = await compareFleet(save, fleet)

        Object.keys(total).forEach((effect) => { total[effect] += seen[effect] })
      }
      console.log(`${entry.file}: ${chosen.length} fleets, losses of one sensor: ${Object.entries(total).map(([effect, number]) => `${number} ${effect}`).join(', ')}`)
      assert.ok(total.idle > 0 && total.none > 0 && total.shorter > 0 && total.lost > 0 && total.unknown === 0)
    })

    await check(`${entry.file}: the other sources are those of the race in the system`, async () => {
      const fleet = chosen.find(({ SystemID }) => db.query('select count(*) as n from FCT_PopulationInstallations i join FCT_Population p on p.PopulationID = i.PopID where p.GameID = ? and p.RaceID = ? and p.SystemID = ? and i.PlanetaryInstallationID = 11').get(scope.GameID, scope.RaceID, SystemID).n > 0) || chosen[0]
      const { system } = await redundancyOf(save, fleet)
      const sources = otherSources({ system, fleets, fleet })
      const others = db.query('select distinct f.FleetID, f.Xcor, f.Ycor from FCT_Fleet f join FCT_Ship s on s.FleetID = f.FleetID where f.GameID = ? and f.RaceID = ? and f.SystemID = ? and f.FleetID <> ?').all(scope.GameID, scope.RaceID, fleet.SystemID, fleet.FleetID)
      const expected = others.map((other) => ({ other, ranges: oracleRanges(oracleShips(save, other.FleetID), { hs: 1e9, jammer: 0, thermal: 1, em: 1 }) })).filter(({ ranges }) => ranges.active !== null || ranges.thermal !== null || ranges.em !== null)
      const listed = new Map(sources.filter(({ place }) => place === 'fleet').map((source) => [source.id, source]))

      assert.deepEqual([...listed.keys()].sort(), expected.map(({ other }) => other.FleetID).sort())
      expected.forEach(({ other, ranges }) => {
        const source = listed.get(other.FleetID)

        assert.deepEqual([source.active, source.thermal, source.em], [ranges.active !== null, ranges.thermal !== null, ranges.em !== null])
        near(source.activeRangeKm, ranges.active, 'the longest active range')
        near(source.distanceKm, Math.sqrt((other.Xcor - fleet.Xcor) ** 2 + (other.Ycor - fleet.Ycor) ** 2), 'the distance')
      })

      const stations = db.query('select distinct p.PopulationID from FCT_PopulationInstallations i join FCT_Population p on p.PopulationID = i.PopID where p.GameID = ? and p.RaceID = ? and p.SystemID = ? and i.PlanetaryInstallationID = 11 and i.Amount > 0').all(scope.GameID, scope.RaceID, fleet.SystemID).map(({ PopulationID }) => PopulationID)

      assert.deepEqual(sources.filter(({ place, thermal }) => place === 'colony' && thermal).map(({ id }) => id).sort(), stations.sort())
      console.log(`${entry.file}: ${listed.size} other fleets and ${stations.length} colonies with tracking stations beside ${fleet.FleetName}`)
    })

    await check(`${entry.file}: the fleets at the same point are those with a sensor that counts there`, async () => {
      const crowded = db.query('select f.FleetID, count(distinct o.FleetID) as n from FCT_Fleet f join FCT_Fleet o on o.SystemID = f.SystemID and o.Xcor = f.Xcor and o.Ycor = f.Ycor and o.FleetID <> f.FleetID and o.RaceID = f.RaceID and o.GameID = f.GameID where f.GameID = ? and f.RaceID = ? group by f.FleetID order by n desc, f.FleetID').all(scope.GameID, scope.RaceID).find(({ FleetID }) => byId.has(FleetID))
      const fleet = byId.get(crowded.FleetID)
      const near1 = db.query('select FleetID from FCT_Fleet where GameID = ? and RaceID = ? and SystemID = ? and FleetID <> ? and (Xcor - ?) * (Xcor - ?) + (Ycor - ?) * (Ycor - ?) < 1').all(scope.GameID, scope.RaceID, fleet.SystemID, fleet.FleetID, fleet.Xcor, fleet.Xcor, fleet.Ycor, fleet.Ycor)
      const expected = near1.filter(({ FleetID }) => { const ranges = oracleRanges(oracleShips(save, FleetID), SCENARIO); return ranges.active !== null || ranges.thermal !== null || ranges.em !== null }).map(({ FleetID }) => FleetID)
      const { system } = await redundancyOf(save, fleet)

      assert.ok(expected.length > 0)
      assert.deepEqual([...fleetsAtPoint(otherSources({ system, fleets, fleet }))].sort(), expected.sort())
      console.log(`${entry.file}: ${expected.length} of ${near1.length} fleets at the point of ${fleet.FleetName} count`)
    })

    // A point of its own in a system, so that every fleet of the race there is another one.
    const pointIn = (SystemID) => ({ FleetID: -1, SystemID, Xcor: 0, Ycor: 0 })
    const sourcesIn = async (SystemID) => otherSources({ system: await loadSystemSensors(save.database, { ...scope, SystemID }), fleets, fleet: pointIn(SystemID) })
    // The oracle's searching colonies and missiles of the race in a system, read table by table: the ID, the longest active range and, for a missile, which passive sensors its type has.
    const groundOf = (SystemID) => db.query('select PopulationID from FCT_Population where GameID = ? and RaceID = ? and SystemID = ?').all(scope.GameID, scope.RaceID, SystemID).map(({ PopulationID }) => {
      const formations = db.query('select FormationID from FCT_GroundUnitFormation where GameID = ? and RaceID = ? and PopulationID = ?').all(scope.GameID, scope.RaceID, PopulationID)
      const units = formations.flatMap(({ FormationID }) => db.query('select ClassID from FCT_GroundUnitFormationElement where FormationID = ?').all(FormationID))

      return [PopulationID, Math.max(0, ...units.map(({ ClassID }) => db.query('select ActiveSensorRange from FCT_GroundUnitClass where GroundUnitClassID = ?').get(ClassID).ActiveSensorRange))]
    }).filter(([, range]) => range > 0)
    const missilesOf = (SystemID) => db.query('select MissileSalvoID, MissileID from FCT_MissileSalvo where GameID = ? and RaceID = ? and SystemID = ?').all(scope.GameID, scope.RaceID, SystemID).map(({ MissileSalvoID, MissileID }) => [MissileSalvoID, db.query('select SensorRange, ThermalStrength, EMStrength from FCT_MissileType where MissileID = ?').get(MissileID)]).filter(([, type]) => type.SensorRange > 0 || type.ThermalStrength > 0 || type.EMStrength > 0).map(([id, type]) => [id, type.SensorRange, type.ThermalStrength > 0, type.EMStrength > 0].join())
    const groundSystems = db.query('select distinct p.SystemID from FCT_GroundUnitClass c join FCT_GroundUnitFormationElement e on e.ClassID = c.GroundUnitClassID join FCT_GroundUnitFormation f on f.FormationID = e.FormationID join FCT_Population p on p.PopulationID = f.PopulationID where c.ActiveSensorRange > 0 and p.GameID = ? and p.RaceID = ? order by p.SystemID').all(scope.GameID, scope.RaceID).map(({ SystemID }) => SystemID)
    const missileText = (sources) => sources.filter(({ place }) => place === 'missile').map(({ id, activeRangeKm, thermal, em }) => [id, activeRangeKm, thermal, em].join()).sort()

    await check(`${entry.file}: the colonies whose ground units search, with their longest range`, async () => {
      let colonies = 0

      for (const SystemID of groundSystems) {
        const listed = (await sourcesIn(SystemID)).filter(({ place, active }) => place === 'colony' && active)
        const expected = groundOf(SystemID)

        colonies += expected.length
        assert.deepEqual(listed.map(({ id, activeRangeKm }) => [id, activeRangeKm].join()).sort(), expected.map((pair) => pair.join()).sort())
      }
      assert.ok(colonies > 0)
      console.log(`${entry.file}: ${colonies} colonies with ground units that search, in ${groundSystems.length} systems`)
    })

    // The planted rows: a ship on its own in space whose class has one active sensor, in a fleet where it is the best.
    const planted = (name, edits, test) => check(`${entry.file}: ${name}`, async () => {
      db.run('begin')
      try {
        edits()
        await test()
      } finally {
        db.run('rollback')
      }
    })
    const subject = db.query(`select s.ShipID, s.FleetID, c.SDComponentID, cc.NumComponent from FCT_Ship s join FCT_ClassComponent cc on cc.ClassID = s.ShipClassID join FCT_ShipDesignComponents c on c.SDComponentID = cc.ComponentID where s.GameID = ${scope.GameID} and s.RaceID = ${scope.RaceID} and s.MothershipID = 0 and c.ComponentTypeID = ${ACTIVE} and c.Resolution > 1 and cc.NumComponent = 1 and not exists (select 1 from FCT_DamagedComponent d where d.ShipID = s.ShipID) order by s.ShipID limit 1`).get()
    const fleet = byId.get(subject.FleetID)
    const stateNow = async () => (await redundancyOf(save, fleet)).result.sensors.find(({ key }) => key === `${subject.ShipID}-${subject.SDComponentID}`)
    const switchOn = () => db.run('update FCT_Ship set ActiveSensorsOn = 1 where ShipID = ?', [subject.ShipID])
    const damage = (number) => db.run('insert into FCT_DamagedComponent (ShipID, ComponentID, GameID, Number) values (?, ?, ?, ?)', [subject.ShipID, subject.SDComponentID, scope.GameID, number])

    // A missile type of the save with an active and a thermal sensor, and one salvo of it for each of two races.
    const salvo = (id, RaceID, SystemID, MissileID) => db.run('insert into FCT_MissileSalvo (MissileSalvoID, GameID, RaceID, SystemID, MissileID, MissileNum, Xcor, Ycor) values (?, ?, ?, ?, ?, 1, 3000, 4000)', [id, scope.GameID, RaceID, SystemID, MissileID])
    const plantedType = () => db.run('insert into FCT_MissileType (MissileID, GameID, Name, SensorRange, ThermalStrength, EMStrength) values (-7, ?, \'Planted\', 1234567, 0.5, 0)', [scope.GameID])
    const missileSystems = db.query('select distinct SystemID from FCT_MissileSalvo where GameID = ? and RaceID = ?').all(scope.GameID, scope.RaceID).map(({ SystemID }) => SystemID)

    await planted('missiles in flight that search are listed with what they carry', () => { plantedType(); salvo(-1, scope.RaceID, fleet.SystemID, -7) }, async () => {
      for (const SystemID of new Set([fleet.SystemID, ...missileSystems])) assert.deepEqual(missileText(await sourcesIn(SystemID)), missilesOf(SystemID).sort())

      const own = (await sourcesIn(fleet.SystemID)).find(({ key }) => key === 'missile--1')

      assert.deepEqual([own.active, own.activeRangeKm, own.thermal, own.em, own.distanceKm], [true, 1234567, true, false, 5000])
    })

    // A fleet, a colony and a salvo of another race in the fleet's system, each with sensors that would count.
    const foreign = db.query('select RaceID from FCT_Race where GameID = ? and RaceID <> ? and exists (select 1 from FCT_GroundUnitClass c join FCT_GroundUnitFormationElement e on e.ClassID = c.GroundUnitClassID join FCT_GroundUnitFormation f on f.FormationID = e.FormationID where c.ActiveSensorRange > 0 and f.RaceID = FCT_Race.RaceID and f.PopulationID > 0) order by RaceID limit 1').get(scope.GameID, scope.RaceID).RaceID
    const alienFleet = db.query(`select s.FleetID from FCT_Ship s join FCT_ClassComponent cc on cc.ClassID = s.ShipClassID join FCT_ShipDesignComponents c on c.SDComponentID = cc.ComponentID where s.GameID = ? and s.RaceID = ? and s.MothershipID = 0 and c.ComponentTypeID in (${ACTIVE}, ${THERMAL}) limit 1`).get(scope.GameID, foreign).FleetID
    const alienColony = db.query('select f.PopulationID from FCT_GroundUnitClass c join FCT_GroundUnitFormationElement e on e.ClassID = c.GroundUnitClassID join FCT_GroundUnitFormation f on f.FormationID = e.FormationID where c.ActiveSensorRange > 0 and f.RaceID = ? and f.PopulationID > 0 limit 1').get(foreign).PopulationID
    const before = (await sourcesIn(fleet.SystemID)).map(({ key }) => key).sort()

    await planted('a fleet, a colony and a salvo of another race in the system are not listed', () => {
      plantedType()
      salvo(-2, foreign, fleet.SystemID, -7)
      db.run('update FCT_Fleet set SystemID = ?, Xcor = ?, Ycor = ? where FleetID = ?', [fleet.SystemID, fleet.Xcor, fleet.Ycor, alienFleet])
      db.run('update FCT_Population set SystemID = ? where PopulationID = ?', [fleet.SystemID, alienColony])
    }, async () => {
      assert.deepEqual((await sourcesIn(fleet.SystemID)).map(({ key }) => key).sort(), before)
    })
    await planted('a ship of the race under a fleet of another race is in no fleet and breaks nothing', () => {
      switchOn()
      db.run('update FCT_Fleet set SystemID = ? where FleetID = ?', [fleet.SystemID, alienFleet])
      db.run('update FCT_Ship set FleetID = ? where ShipID = ?', [alienFleet, subject.ShipID])
    }, async () => {
      assert.ok(!(await sourcesIn(fleet.SystemID)).some(({ id, place }) => place === 'fleet' && id === alienFleet))
      assert.equal(await stateNow(), undefined)
    })

    // The only ship of a fleet with sensors, and what is missing of it in the save.
    const lone = db.query(`select FleetID, ShipID, ShipClassID, SDComponentID from (select s.FleetID, s.ShipID, s.ShipClassID, max(c.SDComponentID) as SDComponentID, count(distinct s.ShipID) as Ships from FCT_Ship s join FCT_ClassComponent cc on cc.ClassID = s.ShipClassID join FCT_ShipDesignComponents c on c.SDComponentID = cc.ComponentID where s.GameID = ${scope.GameID} and s.RaceID = ${scope.RaceID} and s.MothershipID = 0 and c.ComponentTypeID in (${Object.keys(KIND).join()}) group by s.FleetID) where Ships = 1 order by FleetID limit 1`).get()
    const missing = {
      'its component rows': () => db.run('delete from FCT_ClassComponent where ClassID = ?', [lone.ShipClassID]),
      'its class': () => db.run('delete from FCT_ShipClass where ShipClassID = ?', [lone.ShipClassID]),
      'the design of a sensor': () => db.run('delete from FCT_ShipDesignComponents where SDComponentID = ?', [lone.SDComponentID]),
    }

    for (const [name, remove] of Object.entries(missing)) {
      await planted(`the only ship with sensors, without ${name}, leaves every passive kind and fire control unknown`, remove, async () => {
        const { result } = await redundancyOf(save, byId.get(lone.FleetID))

        assert.equal(result.unread.length, 1)
        assert.ok(result.kinds.every(({ unread }) => unread === 1))
        assert.ok(result.kinds.filter(({ key }) => key !== 'active').every(({ standing }) => standing.any && standing.open))
        assert.equal(result.ships.find(({ shipId }) => shipId === lone.ShipID).losses.thermal.effect, 'unknown')
      })
    }
    await check(`${entry.file}: a fleet whose classes are in the save and mount no sensor has none`, async () => {
      const bare = fleets.find(({ FleetID }) => oracleShips(save, FleetID).every(({ parts }) => !parts.length))
      const { result } = await redundancyOf(save, bare)

      assert.ok(result.kinds.every(({ standing, unread, worst }) => !standing.any && unread === 0 && worst === null))
    })

    await planted('a sensor switched on searches', switchOn, async () => {
      assert.equal((await stateNow()).condition, 'working')
      await compareFleet(save, fleet)
    })
    await planted('a damaged sensor is left out', () => { switchOn(); damage(1) }, async () => {
      assert.deepEqual([(await stateNow()).condition, (await stateNow()).loss.effect], ['damaged', 'idle'])
      await compareFleet(save, fleet)
    })
    await planted('a sensor whose damage has no number is unknown', () => { switchOn(); damage(null) }, async () => {
      assert.deepEqual([(await stateNow()).condition, (await stateNow()).working], ['unknown', null])
    })
    await planted('a sensor above the ship\'s highest active resolution is left out', () => { switchOn(); db.run('update FCT_Ship set MaxActiveResolution = 1 where ShipID = ?', [subject.ShipID]) }, async () => {
      assert.equal((await stateNow()).condition, 'limit')
      await compareFleet(save, fleet)
    })
    await planted('a ship in a hangar is left out with every sensor it has', () => { switchOn(); db.run('update FCT_Ship set MothershipID = (select ShipID from FCT_Ship where GameID = ? and ShipID <> ? limit 1) where ShipID = ?', [scope.GameID, subject.ShipID, subject.ShipID]) }, async () => {
      const { result } = await redundancyOf(save, fleet)

      assert.ok(result.sensors.filter(({ shipId }) => shipId === subject.ShipID).every(({ condition, loss }) => condition === 'carried' && loss.effect === 'idle'))
      await compareFleet(save, fleet)
    })
  }
} finally {
  copies.forEach(([db, file]) => {
    db.close()
    fs.unlinkSync(file)
  })
  fs.rmdirSync(folder)
}

console.log(`${passed} of ${checks} sensor redundancy checks passed`)
