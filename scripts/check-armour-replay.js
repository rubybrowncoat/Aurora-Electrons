const { Database } = require('bun:sqlite')
const assert = require('./lib/bounded-assert')
const { loadUtilities } = require('./lib/utilities')

const grid = (changes = {}) => ({ width: 3, thickness: 2, noArmour: false, damage: [], shields: 0, sizeHS: 200, ...changes })
const hit = (family, damage, column, changes = {}) => ({ family, damage, column, intensityRolls: null, retardation: null, retardationRolls: [], ...changes })
const meson = (...retardationRolls) => hit('meson', 1, 1, { retardation: 0.5, retardationRolls })
const sum = (values) => values.reduce((total, value) => total + value, 0)

const fixture = `
  create table FCT_Ship (GameID, RaceID, ShipID, ShipName, ShipClassID, CurrentShieldStrength);
  create table FCT_ShipClass (GameID, ShipClassID, ArmourWidth, ArmourThickness, NoArmour, Size);
  create table FCT_ArmourDamage (GameID, ShipID, ArmourColumn, Damage);
  insert into FCT_Ship values (1, 2, 10, 'A', 7, 1.25), (1, 3, 11, 'Foreign', 7, 0), (2, 2, 12, 'Elsewhere', 7, 0), (1, 2, 13, 'B', 8, null), (1, 2, 14, 'C', 9, 0), (1, 2, 15, 'D', 10, 0);
  insert into FCT_ShipClass values (2, 7, 80, 8, 0, 1000), (1, 7, 3, 2, 0, 150.5), (1, 8, 2, 1, 1, 0), (1, 9, 3, 2, 2, 200), (2, 10, 3, 2, 0, 200);
  insert into FCT_ArmourDamage values (1, 10, 3, 2), (1, 10, 1, 1), (2, 10, 2, 2), (1, 11, 2, 1);
`

const main = async () => {
  const { 'armour-replay': { replayArmour }, 'armour-replay-data': { loadArmourShips, loadArmourShip } } = await loadUtilities(['armour-replay', 'armour-replay-data'])
  const cases = []
  const check = (name, run) => cases.push([name, run])
  const replay = (target, shots) => {
    const result = replayArmour({ target, shots })

    assert.equal(result.ok, true, result.reason)
    const { initial, final, rows } = result

    assert.equal(rows.length, shots.length)
    for (const row of rows) {
      assert.equal(row.armourPoints, Math.floor(row.overflow), 'whole points after shields')
      assert.equal(row.absorbed + row.penetration + row.bypass + row.unresolved, row.armourPoints, 'post-shield points conserved without the bonus')
      assert.equal(sum(row.visits.map(({ after, before }) => after - before)), row.absorbed, 'cells lost per hit')
    }
    assert.equal(sum(final.depths) - sum(initial.depths), sum(rows.map((row) => row.absorbed)), 'cells lost over the sequence')
    assert.equal(final.breached - initial.breached, sum(rows.map((row) => row.newBreaches)), 'distinct new holes')

    return result
  }
  const rejected = (target, shots, index) => {
    const result = replayArmour({ target, shots })

    assert.equal(result.ok, false)
    assert.equal(result.hitIndex, index)
    assert.equal(result.rows, undefined)
  }

  check('zero shots preserve existing holes, partial losses and shields', () => {
    const { initial, final } = replay(grid({ damage: [{ column: 1, depth: 2 }, { column: 3, depth: 1 }], shields: 3.25 }), [])

    assert.deepEqual(initial.depths, [2, 0, 1])
    assert.deepEqual([final.depths, final.shields, final.breached], [[2, 0, 1], 3.25, 1])
  })
  check('a laser opens a hole before further hits penetrate', () => {
    const { rows, final } = replay(grid(), [2, 1, 3].map((damage) => hit('laser', damage, 2)))

    assert.deepEqual(rows.map(({ absorbed, newBreaches, penetration }) => [absorbed, newBreaches, penetration]), [[2, 1, 0], [0, 0, 1], [0, 0, 3]])
    assert.deepEqual(final.depths, [0, 2, 0])
    assert.equal(final.breached, 1)
  })
  check('spread wraps and revisits the updated column, then passes through exhausted armour', () => {
    const target = grid({ width: 2 })
    const shots = [hit('conventional', 5, 2), hit('conventional', 5, 2)]
    const result = replay(target, shots)

    assert.deepEqual(result.rows[0].visits.map(({ column, points, before, after, penetration }) => [column, points, before, after, penetration]), [[2, 1, 0, 1, 0], [1, 1, 0, 1, 0], [2, 2, 1, 2, 1], [1, 1, 1, 2, 0]])
    assert.deepEqual(result.rows.map(({ absorbed, penetration, newBreaches }) => [absorbed, penetration, newBreaches]), [[4, 1, 2], [0, 5, 0]])
    assert.deepEqual(result.final.depths, [2, 2])
    assert.deepEqual(replay(target, shots), result)
  })
  check('a laser starting in a hole still loses two points to the next column', () => {
    const { rows: [row], final } = replay(grid({ damage: [{ column: 1, depth: 2 }] }), [hit('laser', 4, 1)])

    assert.deepEqual(row.visits.map(({ points, penetration }) => [points, penetration]), [[1, 1], [3, 1]])
    assert.deepEqual([row.absorbed, row.penetration, row.newBreaches, final.depths], [2, 2, 1, [2, 2, 0]])
  })
  check('family spread and tie direction', () => {
    for (const [family, damage, pattern] of [['railgun', 3, [1, 2]], ['particle', 3, [1, 2]], ['conventional', 4, [1, 2, 1]], ['laser', 6, [1, 4, 1]], ['lance', 6, [6]]]) {
      const { rows: [row] } = replay(grid(), [hit(family, damage, 1)])

      assert.deepEqual(row.visits.map(({ points }) => points), pattern, family)
    }
  })
  check('fractional damage is discarded per hit', () => {
    const { rows, final } = replay(grid(), [hit('laser', 0, null), hit('laser', 0.9, null), hit('laser', 1.9, 1), hit('laser', 1.9, 1)])

    assert.deepEqual(rows.map(({ visits }) => visits.map(({ points }) => points)), [[], [], [1], [1]])
    assert.deepEqual(final.depths, [2, 0, 0])
  })
  check('an unarmoured class bypasses even positive stored dimensions', () => {
    const { rows: [row], final } = replay(grid({ noArmour: true }), [hit('laser', 4.8, null)])

    assert.deepEqual([row.absorbed, row.penetration, row.bypass, row.inward, row.visits, final.depths, final.breached], [0, 0, 4, 4, [], [], 0])
  })
  check('an electronic hit leaves a decimal remainder in damage units', () => {
    const { rows: [row] } = replay(grid({ shields: 9 }), [hit('hpm', 4.1, null)])

    assert.deepEqual([row.overflow, row.bypass, row.electronic], [1.1, 1, true])
  })
  check('missing records and conflicting family modifiers are refused before reporting results', () => {
    rejected(null, [], null)
    rejected(grid({ damage: [null] }), [], null)
    rejected(grid(), [null], 0)
    rejected(grid(), [hit(['meson'], 1, 1)], 0)
    rejected(grid(), [hit('laser', 1, 1, { retardation: 0.5 })], 0)
  })
  check('an invalid hit rejects the entire sequence', () => {
    for (const shot of [hit('unknown', 1, 1), hit('laser', -1, 1), hit('laser', 1, 0), hit('laser', 1, 4), hit('laser', 1, null)]) {
      rejected(grid(), [hit('laser', 2, 1), shot], 1)
    }
  })
  check('unknown armour and invalid saved depths cannot establish a grid', () => {
    for (const change of [{ width: 0 }, { thickness: 0 }, { noArmour: null }, { damage: null }, { damage: [{ column: 1, depth: 1 }, { column: 1, depth: 1 }] }]) {
      rejected(grid(change), [], null)
    }
    for (const [column, depth] of [[0, 1], [4, 1], [1.5, 1], [null, 1], [1, 0], [1, 3], [1, 1.5], [1, null]]) {
      rejected(grid({ damage: [{ column, depth }] }), [], null)
    }
  })
  check('S: shields carry fractions through spill and stop a hit at equality', () => {
    const { rows, final } = replay(grid({ thickness: 1, shields: 3.25 }), [hit('conventional', 1.5, null), hit('laser', 3.5, 1)])

    assert.deepEqual(rows.map(({ shieldSpent, shieldAfter, overflow, visits, penetration }) => [shieldSpent, shieldAfter, overflow, visits.map(({ points }) => points), penetration]), [[1.5, 1.75, 0, [], 0], [1.75, 0, 1.75, [1], 0]])
    assert.deepEqual(final.depths, [1, 0, 0])
    const stop = replay(grid({ shields: 3.5, sizeHS: null }), [hit('laser', 3.5, null)])

    assert.deepEqual([stop.rows[0].shieldSpent, stop.final.shields, stop.rows[0].visits, stop.rows[0].inward], [3.5, 0, [], 0])
    const decimal = replay(grid({ shields: 0.3 }), [hit('laser', 0.1, null), hit('laser', 1.2, 1)])

    assert.deepEqual(decimal.rows.map(({ shieldAfter, overflow }) => [shieldAfter, overflow]), [[0.2, 0], [0, 1]])
    assert.deepEqual(decimal.final.depths, [1, 0, 0])
    rejected(grid({ shields: null }), [hit('laser', 1, 1)], 0)
  })
  check('B: HPM drains triple strength but only the unshielded damage bypasses armour', () => {
    for (const [shields, spent, overflow, points] of [[5, 5, 7 / 3, 2], [12, 12, 0, 0], [0, 0, 4, 4]]) {
      const { rows: [row], final } = replay(grid({ shields, sizeHS: null }), [hit('hpm', 4, null)])

      assert.deepEqual([row.shieldSpent, row.shieldAfter, row.overflow, row.bypass, row.intensityBonus], [spent, 0, overflow, points, 0])
      assert.deepEqual([row.electronic, row.penetration, row.inward], [true, 0, points])
      assert.deepEqual([row.visits, final.depths], [[], [0, 0, 0]])
    }
  })
  check('I: strict intensity threshold, inclusive d100 and bounded bonus die', () => {
    const target = grid({ thickness: 5, sizeHS: 150 })
    const laser = (intensityRolls) => hit('laser', 7.5, 1, { intensityRolls })

    for (const [rolls, bonus] of [[[50], 0], [[49, 50, 2], 2], [[49, 51, 1], 1], [null, null]]) {
      const { rows: [row], final } = replay(target, [laser(rolls)])

      assert.deepEqual(final.depths, [2, 4, 1])
      assert.deepEqual([row.absorbed, row.penetration, row.intensityBonus, row.inward], [7, 0, bonus, bonus])
    }
    for (const rolls of [[49, 51, 2], [49, 50, 0], [0], [1001], [49, 50], [50, 1]]) rejected(target, [laser(rolls)], 0)
    assert.equal(replay({ ...target, shields: 0.1 }, [laser(null)]).rows[0].inward, 0)
    assert.equal(replay(grid({ sizeHS: null }), [hit('laser', 1, 1)]).rows[0].inward, null)
  })
  check('R: meson thresholds follow remaining cells and exhausted columns need no roll', () => {
    const { rows, final } = replay(grid({ shields: 5 }), [meson(249), meson(250), meson(500), meson()])

    assert.deepEqual(rows.map(({ visits, penetration, newBreaches, shieldAfter }) => [visits[0].after, penetration, newBreaches, shieldAfter]), [[0, 1, 0, 5], [1, 0, 0, 5], [2, 0, 1, 5], [2, 1, 0, 5]])
    assert.deepEqual(final.depths, [2, 0, 0])
    rejected(grid(), [meson()], 0)
    rejected(grid(), [meson(0)], 0)
    rejected(grid(), [meson(1001)], 0)
    assert.equal(replay(grid(), [{ ...meson(), retardation: 0 }]).rows[0].absorbed, 1)
    const unknownShields = replay(grid({ shields: null }), [meson(249)])

    assert.deepEqual([unknownShields.rows[0].penetration, unknownShields.final.shields], [1, null])
  })
  check('synthetic meson spread leaves one unresolved point only on a protected visit', () => {
    const target = grid({ thickness: 1, damage: [{ column: 1, depth: 1 }, { column: 3, depth: 1 }] })
    const { rows } = replay(target, [{ ...meson(500), damage: 4 }, { ...meson(), damage: 4 }])

    assert.deepEqual(rows[0].visits.map(({ points, unresolved }) => [points, unresolved]), [[1, 0], [2, 1], [1, 0]])
    assert.deepEqual(rows.map(({ absorbed, penetration, unresolved }) => [absorbed, penetration, unresolved]), [[1, 2, 1], [0, 4, 0]])
  })

  const scope = { GameID: 1, RaceID: 2 }
  const db = new Database(':memory:')
  const database = { query: async (sql, { replacements }) => [db.query(sql).all(Object.fromEntries(Object.entries(replacements).map(([key, value]) => [`:${key}`, value])))] }
  const ship = (id) => loadArmourShip(database, scope, id)

  check('ship picker and direct lookup exclude other games and races', async () => {
    assert.deepEqual(await loadArmourShips(database, scope), [{ id: 10, name: 'A' }, { id: 13, name: 'B' }, { id: 14, name: 'C' }, { id: 15, name: 'D' }])
    assert.equal(await ship(11), null)
    assert.equal(await ship(12), null)
  })
  check('saved and manual grids agree including fractional HS, current shields and sparse damage', async () => {
    const manual = grid({ shields: 1.25, sizeHS: 150.5, damage: [{ column: 1, depth: 1 }, { column: 3, depth: 2 }] })
    const saved = await ship(10)
    const shots = [hit('conventional', 5.25, 3)]

    assert.deepEqual(saved, { id: 10, name: 'A', target: manual })
    const result = replay(saved.target, shots)

    assert.deepEqual(result.initial.depths, [1, 0, 2])
    assert.deepEqual(result.final.depths, [2, 1, 2])
    assert.equal(result.rows[0].penetration, 2)
    assert.deepEqual(result, replay(manual, shots))
  })
  check('unarmoured is distinct from an unknown flag or missing class', async () => {
    const { target } = await ship(13)

    assert.deepEqual([target.noArmour, target.shields, target.sizeHS], [true, null, null])
    for (const id of [14, 15]) {
      const saved = await ship(id)

      assert.equal(saved.target.noArmour, null)
      rejected(saved.target, [], null)
    }
  })
  check('a failed damage read cannot produce intact armour', async () => {
    db.exec('drop table FCT_ArmourDamage')
    await assert.rejects(ship(10))
  })

  try {
    db.exec(fixture)
    let passed = 0

    for (const [name, run] of cases) {
      try {
        await run()
        passed += 1
      } catch (error) {
        console.error(`FAIL ${name}: ${error.message}`)
      }
    }
    console.log(`${passed} of ${cases.length} checks passed`)
    if (passed !== cases.length) process.exitCode = 1
  } finally {
    db.close()
  }
}

main().catch((error) => { console.error(error); process.exitCode = 1 })
