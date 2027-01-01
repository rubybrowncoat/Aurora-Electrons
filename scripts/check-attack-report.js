import fs from 'node:fs'
import { Database } from 'bun:sqlite'
import { attackChronology } from '../src/renderer/utilities/attack-chronology'
import { attackExample, prepareAttackPlan } from '../src/renderer/utilities/attack-plan'
import { exportAttackReport, MAX_ATTACK_REPORT_BYTES, readAttackReport, validateAttackRequest, verifyAttackReport } from '../src/renderer/utilities/attack-report'
import { attackParticipant, attackScenario } from '../src/renderer/utilities/attack-scenario'
import { loadAttackShip } from '../src/renderer/utilities/attack-ship-data'
import { runAttackTrials } from '../src/renderer/utilities/attack-trials'
import assert from './lib/bounded-assert'

let passed = 0
let total = 0
const check = async (label, run) => {
  total++
  try {
    await run()
    passed++
  } catch (error) {
    process.exitCode = 1
    console.error(`FAIL ${label}`, error)
  }
}

const scope = { GameID: 160, RaceID: 904, GameTime: 100, campaignId: 'C', branchId: 'a', generation: 1, spy: false }
const example = (id = 'direct', edit = () => {}, origin = scope) => {
  const data = attackExample(id)
  edit(data)
  const { sides, range, orders, rolls } = data
  const scenario = attackScenario(origin, attackParticipant(sides.attacker), attackParticipant(sides.target), range, sides.support && attackParticipant(sides.support))
  const { plan, problem } = prepareAttackPlan(scenario, orders)
  assert.ok(plan, problem)

  return { a: plan, b: null, seed: 0xffffffff, rolls, count: 1 }
}
const paired = () => {
  const request = example('direct', ({ sides }) => { sides.target.edits.shields = 100 })

  return { ...request, b: structuredClone(request.a), count: 3, rolls: null }
}
const exported = (request) => exportAttackReport(request, runAttackTrials(request))
const altered = (body, change) => {
  const file = JSON.parse(body)
  change(file)

  return JSON.stringify(file)
}
const reopen = (body) => {
  const request = readAttackReport(body)
  const outcome = runAttackTrials(request)
  verifyAttackReport(body, outcome)

  return { request, outcome }
}

await check('a half-range two-shot burst preserves the threshold hit, miss and chosen column', () => {
  const input = example()
  input.rolls.push(99)
  const { request, outcome } = reopen(exported(input))
  assert.deepEqual(request.rolls, [5000, 5001, 3, 99])
  assert.equal(request.seed, 0xffffffff)
  assert.deepEqual([outcome.completed, outcome.incomplete], [1, false])
  assert.deepEqual(outcome.a.replay.draws.map(({ sides, value }) => [sides, value]), [[10000, 5000], [10000, 5001], [3, 3]])
  assert.deepEqual(outcome.a.replay.ships[1].damage, [{ column: 3, depth: 2 }])
  const shots = outcome.a.rows.find((row) => row.id === 'shots')
  assert.deepEqual([shots.numerator, shots.denominator, shots.value], [1, 2, 0.5])
})

await check('the defended salvo retains its two launches, one kill and surviving impact', () => {
  const { outcome } = reopen(exported(example('missile')))
  const { events, ships } = outcome.a.replay
  assert.deepEqual(events.filter((row) => row.type === 'launch-fired').map((row) => row.time), [105, 105])
  assert.equal(events.filter((row) => row.type === 'defence-kill').length, 1)
  assert.deepEqual(ships[1].damage, [{ column: 3, depth: 1 }, { column: 1, depth: 1 }])
})

await check('two arrivals share a single escort burst and one CIWS without spending either twice', () => {
  const body = exported(example('support'))
  const { request, outcome } = reopen(body)
  assert.equal(outcome.completed, 1)
  const { replay } = outcome.a
  const { actors, salvos } = attackChronology(request.a, replay)
  assert.equal(salvos.size, 2)
  assert.deepEqual(replay.draws.map((draw) => [draw.time, draw.tag, draw.value]), [[110, 'defence-shot', 5000], [110, 'defence-ciws-shot', 5000]])
  assert.deepEqual(Array.from(actors.values(), ({ spending: s }) => [s.rounds, s.assigned, s.power, s.ciws, s.kills]), [[2, 0, 0, 0, 0], [0, 0, 0, 1, 1], [0, 1, 3, 0, 1]])
  assert.deepEqual(replay.ships[1].damage, [])
  assert.deepEqual(replay.ships[2].recharges.map((r) => r.RechargeRemaining), [3])
  for (const change of [
    (file) => { file.request.a.options.support[0].inputs.ship.RaceID = 904 },
    (file) => { file.request.a.options.support[0].inputs.stock = [{ MissileID: 1, Amount: 1 }] },
    (file) => { file.request.a.scenario.support.origins.x = 'saved' },
    (file) => { file.outcome.a.replay.ships.pop() },
  ]) assert.throws(() => readAttackReport(altered(body, change)), RangeError)
})

await check('a comparison with an escort on one side accepts different ship counts but never includes an unfinished pair', () => {
  const a = example('missile').a
  const b = example('support').a
  const request = { a, b, count: 3, rolls: null, seed: 7 }
  const { outcome } = reopen(exported(request))
  assert.deepEqual([outcome.completed, outcome.a.replay.ships.length, outcome.b.replay.ships.length], [3, 2, 3])
  const slower = example('support', ({ sides }) => { sides.attacker.mounts[0].values.speed = 500 })
  const partial = reopen(exported({ ...request, b: slower.a })).outcome
  assert.deepEqual([partial.completed, partial.reason, partial.a.replay.pending.salvos, partial.b.replay.pending.salvos], [0, 'pending', 0, 1])
  for (const row of [...partial.a.rows, ...partial.b.rows, ...partial.differences]) assert.deepEqual([row.denominator, row.value, row.low, row.high], [0, null, null, null])
})

await check('a delayed burn retains its third point of damage and component loss', () => {
  const { outcome } = reopen(exported(example('acid')))
  assert.deepEqual(outcome.a.replay.ships[1].damage, [{ column: 3, depth: 3 }])
  assert.equal(outcome.a.rows.find((row) => row.id === 'losses').numerator, 1)
})

await check('a launched salvo at the time limit is pending, not evidence that the ship survived', () => {
  const request = example('missile', ({ orders }) => { orders.steps = 1 })
  const { outcome } = reopen(exported(request))
  assert.deepEqual([outcome.completed, outcome.reason, outcome.a.replay.stopped], [0, 'pending', null])
  assert.equal(outcome.a.replay.pending.salvos, 1)
  assert.equal(outcome.a.rows.find((row) => row.id === 'destruction').value, null)
})

await check('an electronics-only hit discharges shields, loses and repairs a sensor without stripping armour', () => {
  const { outcome } = reopen(exported(example('electronic')))
  const target = outcome.a.replay.ships[1]
  assert.deepEqual([target.ship.CurrentShieldStrength, target.damage, target.ship.CurrentMaintSupplies], [0, [], 6])
  assert.equal(target.components.find((part) => part.design.ComponentTypeID === 24).working, 1)
  assert.equal(outcome.a.rows.find((row) => row.id === 'losses').numerator, 1)
})

await check('missing rolls preserve the point of interruption, not a miss or a trial', () => {
  for (const rolls of [[], [5000]]) {
    const request = { ...example(), rolls }
    const body = exported(request)
    const { outcome } = reopen(body)
    assert.deepEqual([outcome.completed, outcome.incomplete, outcome.reason], [0, true, 'missing-roll'])
    assert.equal(outcome.a.replay.stopped.index, rolls.length)
    assert.equal(outcome.a.rows.find((row) => row.id === 'shots').value, null)
    assert.throws(() => readAttackReport(altered(body, (file) => { file.outcome.incomplete = false })), RangeError)
  }
})

await check('paired trial totals and all zero changes survive reordering of JSON object keys', () => {
  const request = paired()
  const body = exported(request)
  const reorder = (row) => Object.fromEntries(Object.entries(row).reverse())
  const changed = altered(body, (file) => {
    file.request.a.options = reorder(file.request.a.options)
    file.request.b.scenario.scope = reorder(file.request.b.scenario.scope)
    file.outcome = reorder(file.outcome)
    file.outcome.a.replay.events = file.outcome.a.replay.events.map(reorder)
  })
  const { outcome } = reopen(changed)
  assert.deepEqual([outcome.completed, outcome.requested], [3, 3])
  for (const side of [outcome.a, outcome.b]) assert.equal(side.rows.find((row) => row.id === 'shots').denominator, 6)
  assert.equal(outcome.differences.find((row) => row.id === 'shots').value, 0)
  for (const row of outcome.differences) assert.equal(row.value, 0)
})

await check('altered armour, draw order and sample estimates fail independent recalculation', () => {
  const body = exported(example())
  const outcome = runAttackTrials(example())
  for (const change of [
    (file) => { file.outcome.a.replay.ships[1].damage[0].depth = 1 },
    (file) => { file.outcome.a.replay.events.reverse() },
    (file) => { file.outcome.a.replay.draws.reverse() },
    (file) => { file.outcome.a.rows.find((row) => row.id === 'shots').value = 1 },
    (file) => { file.outcome.a.replay.events.find((event) => event.type === 'direct-hit').type = 'direct-miss' },
  ]) assert.throws(() => verifyAttackReport(altered(body, change), outcome), RangeError)
})

await check('format, input, model and stream versions are separate compatibility gates', () => {
  const body = exported(example())
  for (const change of [
    (file) => { file.format = 'aurora-electrons-armour-analysis' },
    (file) => { file.version++ },
    (file) => { file.model = 'other' },
    (file) => { file.stream = 'other' },
    (file) => { file.request.a.scenario.version++ },
    (file) => { file.request.a.scenario.format = 'other' },
  ]) assert.throws(() => readAttackReport(altered(body, change)), RangeError)
})

await check('malformed report and result containers fail before a replay starts', () => {
  const body = exported(example())
  for (const value of ['not JSON', '{}', '[]', 'null', 1, null, '['.repeat(50000) + ']'.repeat(50000)]) assert.throws(() => readAttackReport(value), RangeError)
  for (const change of [
    (file) => { file.request = [] },
    (file) => { file.outcome = null },
    (file) => { file.outcome.a = [] },
    (file) => { file.outcome.requested = 2 },
    (file) => { file.outcome.a.rows[0].denominator = -1 },
    (file) => { file.outcome.a.replay.draws[0] = null },
    (file) => { file.outcome.a.replay.events[0] = [] },
    (file) => { file.outcome.a.replay.pending = {} },
    (file) => { file.outcome.a.replay.ships[1].components = [null] },
    (file) => { file.outcome.a.replay.ships[1].ship = [] },
    (file) => { file.outcome.a.replay.ships[1].damage[0].column = 0 },
  ]) assert.throws(() => readAttackReport(altered(body, change)), RangeError)
})

await check('a file cannot inject execution options or relabel assumptions as observations', () => {
  const body = exported(example())
  for (const change of [
    (plan) => { plan.options.limit = 9000000 },
    (plan) => { plan.options.rolls = [1] },
    (plan) => { plan.options.attacker.components = [{ mounted: 1e12, working: 1e12 }] },
    (plan) => { plan.options.target.ship = [] },
    (plan) => { plan.options.salvos = [{ rounds: Array(5000).fill(null) }] },
    (plan) => { plan.orders = null },
    (plan) => { plan.orders.attacker = [] },
    (plan) => { plan.scenario.scope.database = {} },
    (plan) => { plan.scenario.attacker.mounts[0].count = 30001 },
    (plan) => { plan.scenario.target.values.width = 10001 },
    (plan) => { plan.scenario.target.values.damage = [{ column: 1, depth: 1 }, { column: 1, depth: 1 }] },
    (plan) => { plan.scenario.target.origins.width = 'observed' },
    (plan) => { plan.scenario.attacker.basis = { fit: {} } },
    (plan) => { plan.scenario.attacker.mounts[0].origin = 'saved' },
    (plan) => { plan.assumptions = [null] },
  ]) assert.throws(() => readAttackReport(altered(body, (file) => change(file.request.a))), RangeError)
  assert.throws(() => readAttackReport(body.replace('"options":{', '"options":{"__proto__":{"limit":1},')), RangeError)
  assert.throws(() => readAttackReport(body.replace('"seed":4294967295', '"seed":1e999')), RangeError)
})

await check('seeds, scripts and schedule lengths stay within a single run budget', () => {
  const input = example()
  for (const fields of [{ seed: -1 }, { seed: 2 ** 32 }, { count: 0 }, { count: 1.5 }, { count: 100001, rolls: null }, { count: 2 }, { rolls: [-1] }, { rolls: [1.5] }, { rolls: Array(30001).fill(1) }]) assert.throws(() => validateAttackRequest({ ...input, ...fields }), RangeError)
  for (const increments of [[], [{ seconds: 4 }], [{ seconds: 3600 }, { seconds: 5 }], Array(721).fill({ seconds: 5 })]) {
    const request = example()
    request.a.options.increments = increments
    assert.throws(() => validateAttackRequest(request), RangeError)
  }
})

await check('pairs cannot mix branches, clocks, visibility or supplied rolls', () => {
  const request = paired()
  assert.throws(() => validateAttackRequest({ ...request, count: 1, rolls: [1] }), RangeError)
  assert.throws(() => validateAttackRequest({ ...request, count: 1 }), RangeError)
  for (const fields of [{ branchId: 'b' }, { campaignId: 'D' }, { generation: 2 }, { GameTime: 101 }, { GameID: 1 }, { spy: true }, { RaceID: 3 }]) {
    const b = example('direct', undefined, { ...scope, ...fields }).a
    assert.throws(() => validateAttackRequest({ ...request, b }), RangeError)
  }
  assert.throws(() => validateAttackRequest({ ...request, b: example('missile').a }), RangeError)
})

await check('the file size limit counts UTF-8 bytes, including names with several bytes per character', () => {
  const body = exported(example())
  const unicode = altered(body, (file) => { file.request.a.scenario.scope.campaignId = '界' })
  assert.equal(readAttackReport(unicode).a.scenario.scope.campaignId, '界')
  assert.throws(() => readAttackReport(unicode.padEnd(MAX_ATTACK_REPORT_BYTES)), RangeError)
  assert.throws(() => readAttackReport(' '.repeat(MAX_ATTACK_REPORT_BYTES) + body), RangeError)
})

await check('a cancelled trial batch cannot be exported as a partial encounter', () => {
  const request = paired()
  let done = 0
  const result = runAttackTrials(request, { progress: (count) => { done = count }, cancelled: () => done === 1 })
  assert.equal(result.completed, 1)
  assert.throws(() => exportAttackReport(request, result), RangeError)
})

await check('the observed class keeps the known size separate from assumed armour and cannot supply a hidden fit', () => {
  const request = example('direct', ({ sides }) => {
    const observed = { classId: 7, name: 'Dove', firstDetected: 60, sizeHS: 200, maxSpeed: null, armourStrength: null, shieldStrength: null, weapons: [{ count: 2, rangeKm: 30000, intervalSeconds: 10, lastFired: 80 }] }
    sides.target.source = 'observed'
    sides.target.basis = { id: 7, name: 'Dove', observed, track: null }
    delete sides.target.edits.sizeHS
  })
  const body = exported(request)
  const { a } = readAttackReport(body)
  assert.deepEqual([a.scenario.target.origins.sizeHS, a.scenario.target.original.width, a.scenario.target.origins.width], ['observed', null, 'assumed'])
  assert.throws(() => readAttackReport(altered(body, (file) => { file.request.a.scenario.target.basis.fit = {} })), RangeError)
  assert.throws(() => readAttackReport(altered(body, (file) => { file.request.a.scenario.target.values.sizeHS = 300 })), RangeError)
})

const fresh = 'saves/AuroraDB-330-fresh.db'
if (!fs.existsSync(fresh)) {
  console.log(`SKIP ${fresh} is missing`)
} else {
  await check('a saved ship keeps its own equipment and cannot acquire a second runtime overlay on import', async () => {
    const db = new Database(fresh, { readonly: true })
    const database = {
      async query (sql, { replacements }) {
        const params = {}
        const query = sql.replace(/:(\w+)/g, (key, name) => {
          if (Array.isArray(replacements[name])) return replacements[name].join(',')
          params[key] = replacements[name]

          return key
        })

        return [db.query(query).all(params)]
      },
    }
    try {
      const fit = await loadAttackShip(database, scope, 271278)
      const input = example('direct', ({ sides, orders }) => {
        orders.target.parts = []
        sides.target = { source: 'ship', basis: { id: 271278, name: fit.ship.ShipName, fit }, edits: { x: 10000, y: 0, vx: 0, vy: 0 }, mounts: [] }
      }, { ...scope, GameTime: fit.rules.GameTime })
      const body = exported(input)
      const { request } = reopen(body)
      const saved = request.a.scenario.target.basis.fit
      assert.deepEqual([saved.ship.ShipID, saved.ship.CurrentCrew, saved.ship.CurrentMaintSupplies], [271278, 449, 617])
      assert.equal(saved.components.find((part) => part.id === 174594).working, 76)
      for (const change of [
        (snapshot) => { snapshot.ship.RaceID = 905 },
        (snapshot) => { snapshot.ship.ActiveJammerOn = 'unknown' },
        (snapshot) => { snapshot.officers[0].CommandID = 1 },
        (snapshot) => { snapshot.officers[0].bonuses = [{ GameID: 161, CommanderID: snapshot.officers[0].CommanderID, BonusID: 21, BonusValue: 1.1 }] },
        (snapshot) => { snapshot.officers[0].bonuses = [{ GameID: 160, CommanderID: 1, BonusID: 21, BonusValue: 1.1 }] },
        (snapshot) => { snapshot.classLoadout = [{ GameID: 161, ShipClassID: 75854, MissileID: 174629, Amount: 1 }] },
        (snapshot) => { snapshot.classLoadout = [{ GameID: 160, ShipClassID: 1, MissileID: 174629, Amount: 1 }] },
        (snapshot) => { snapshot.runtime.formations = [{ id: 8, raceId: 905, status: 0, commanderId: null, elements: [] }] },
        (snapshot) => { snapshot.components[0].mounted = 1e12 },
        (snapshot) => { snapshot.runtime.components = [] },
        (snapshot) => { snapshot.runtime.formations = [{ elements: null }] },
        (snapshot) => { snapshot.controls = [null] },
        (snapshot) => { snapshot.missiles[0].MultipleWarheads = 1e12 },
      ]) assert.throws(() => readAttackReport(altered(body, (file) => change(file.request.a.scenario.target.basis.fit))), RangeError)
    } finally {
      db.close()
    }
  })
}
console.log(`${passed} of ${total} attack report checks passed`)
