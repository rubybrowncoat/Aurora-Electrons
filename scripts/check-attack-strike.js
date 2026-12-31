import { attackContext } from '../src/renderer/utilities/attack-state'
import { intercept, strike } from '../src/renderer/utilities/attack-strike'
import assert from './lib/bounded-assert'

const design = { MissileID: 201, Size: 40, Speed: 50000, Endurance: 60, ATG: 1, ECCM: 0, MissileECM: 0, NumDecoys: 0, MultipleWarheads: 1, WarheadStrength: 4, RadDamage: 4, LaserWarhead: 0, SecondStageID: 0, NumSS: 0, ShipDecoy: 0, Retargeting: 0, GroundShots: 0, Lurker: 0 }
const amm = { ...design, MissileID: 202, Size: 2, Speed: 20000, WarheadStrength: 1, RadDamage: 1, Retargeting: 1 }
const decoy = { ...design, MissileID: 203, ShipDecoy: 1, Speed: 0, WarheadStrength: 2500, RadDamage: 0 }
const ship = (id) => ({ id, ship: { ShipID: id, RaceID: id, Destroyed: 0, ShipName: `Ship ${id}` }, shipClass: { Size: 100 }, fleet: { SystemID: 1, Xcor: 1000, Ycor: 0 }, modifiers: { effectiveSpeed: 10000, missileJammer: 0 } })
const battle = (rolls) => attackContext({ ships: [ship(1), ship(2)], now: 50, rolls })
const fire = (ctx, changes = {}, count = 1, fields = {}) => ctx.newSalvo({ origin: 1, targetType: 1, targetId: 2, raceId: 1, systemId: 1, x: 1000, y: 0, design: { ...design, ...changes }, speed: 10000, modifier: 1, endurance: 20, designs: [], ...fields }, count)
const defend = (ctx, target, changes = {}, count = 1) => fire(ctx, { ...amm, ...changes }, count, { targetType: 3, targetId: target.id, origin: 2, raceId: 2, speed: 20000 })
const protect = (ctx, count = 2) => ctx.decoys.push({ targetId: 2, design: decoy, count })
const events = (ctx, type) => ctx.events.filter((event) => event.type === type)
const hits = (ctx) => ctx.hits.map((hit) => [hit.targetId, hit.count, hit.damage, hit.radiation, hit.chance, hit.rangeKm, hit.missile.LaserWarhead])

const cases = [
  ['Accurate interceptor spent without a kill', () => {
    const ctx = battle([2000, 501])
    const target = fire(ctx)
    const interceptor = defend(ctx, target)
    intercept(ctx, [interceptor, target])
    assert.deepEqual(ctx.salvos.map((s) => s.id), [target.id])
    assert.deepEqual(events(ctx, 'impact-interceptor').map((e) => [e.spent, e.killed]), [[true, false]])
  }],
  ['First strength gate fails without spending the interceptor', () => {
    const ctx = battle([1, 5, 251, 2001])
    const target = fire(ctx, { NumDecoys: 1 })
    const interceptor = defend(ctx, target, { MultipleWarheads: 2 })
    intercept(ctx, [interceptor])
    intercept(ctx, [interceptor])
    assert.deepEqual([interceptor.resolved, interceptor.rounds.length, interceptor.endurance, target.rounds[0].decoys, ctx.draws.length], [true, 1, 20, 1, 4])
  }],
  ['Acceptance survives a decoy selection on the next warhead', () => {
    const ctx = battle([2000, 5, 250, 501, 1, 6, 1, 500])
    const target = fire(ctx, { NumDecoys: 1 })
    const interceptor = defend(ctx, target, { MultipleWarheads: 2 })
    intercept(ctx, [interceptor])
    assert.deepEqual([ctx.salvos.length, ctx.draws.length], [0, 8])
    assert.deepEqual(events(ctx, 'impact-interceptor-salvo').map((e) => [e.spent, e.retained]), [[1, 0]])
  }],
  ['Acceptance crosses interceptor assignments but misses do not test strength', () => {
    const ctx = battle([1, 5, 500, 501, 2001, 1, 6, 1, 500])
    const target = fire(ctx, { NumDecoys: 1 })
    const interceptor = defend(ctx, target, { Retargeting: 2 }, 3)
    const first = interceptor.rounds[0].id
    intercept(ctx, [interceptor])
    assert.deepEqual(ctx.salvos.map((s) => [s.id, s.resolved, s.rounds.map((r) => r.id)]), [[interceptor.id, true, [first]]])
  }],
  ['Repeated index costs one decoy and two interceptors', () => {
    const ctx = battle([1, 15, 2, 1, 6, 2])
    const target = fire(ctx, { MissileECM: 2, NumDecoys: 2 })
    const interceptor = defend(ctx, target, {}, 2)
    intercept(ctx, [interceptor])
    assert.deepEqual(ctx.salvos.map((s) => [s.id, s.rounds[0].decoys]), [[target.id, 1]])
    assert.deepEqual(events(ctx, 'impact-interceptor-salvo').map((e) => e.spent), [2])
    assert.equal(ctx.draws[1].sides, 15)
  }],
  ['Two different indices exhaust decoys without a kill', () => {
    const ctx = battle([1, 13, 1, 2000, 6, 2])
    const target = fire(ctx, { NumDecoys: 2 })
    const interceptor = defend(ctx, target, { ECCM: 1, MultipleWarheads: 2 })
    intercept(ctx, [interceptor])
    assert.deepEqual([target.rounds[0].decoys, ctx.salvos.length], [0, 1])
  }],
  ['Largest interceptor salvo by size assigns first and cycles, then fewest assignments wins', () => {
    const ctx = battle([1, 2001, 1])
    const target = fire(ctx, { Size: 20 }, 2)
    const [a, b] = target.rounds.map((r) => r.id)
    const small = defend(ctx, target, { Size: 1 })
    const large = defend(ctx, target, {}, 3)
    intercept(ctx, [small, large])
    assert.deepEqual(events(ctx, 'impact-interceptor').map((e) => [e.salvo, e.targetMissile, e.killed]), [[large.id, a, true], [large.id, b, false], [small.id, b, true]])
    assert.deepEqual(events(ctx, 'impact-overkill').map((e) => e.targetMissile), [a])
    assert.deepEqual(ctx.salvos.map((s) => [s.id, s.rounds.length]), [[large.id, 2]])
  }],
  ['Five levels bypass decoys and use total strength even with a laser or child', () => {
    const ctx = battle([2000, 500])
    const target = fire(ctx, { NumDecoys: 2 })
    const interceptor = defend(ctx, target, { ECCM: 5, SecondStageID: 201, NumSS: 3, LaserWarhead: 12 })
    intercept(ctx, [interceptor])
    assert.deepEqual([ctx.salvos.length, ctx.hits.length, ctx.draws.length], [0, 0, 2])
  }],
  ['A missed interceptor with no retargeting is discarded', () => {
    const ctx = battle([2001])
    const target = fire(ctx)
    const interceptor = defend(ctx, target, { Retargeting: 0 })
    intercept(ctx, [interceptor])
    assert.deepEqual(ctx.salvos.map((s) => s.id), [target.id])
    assert.deepEqual(events(ctx, 'impact-interceptor-salvo').map((e) => [e.spent, e.discarded]), [[0, 1]])
  }],
  ['Jammer uses the whole truncated level, not the excess', () => {
    const ctx = battle([15, 16])
    ctx.ships[1].modifiers.missileJammer = 4.9
    strike(ctx, [fire(ctx, { ECCM: 3 }, 2)])
    assert.deepEqual(hits(ctx), [[2, 1, 4, 4, 15.8203125, 0, 0]])
    assert.equal(ctx.salvos.length, 0)
  }],
  ['Matching ECCM restores accuracy and radiation remains separate', () => {
    const ctx = battle([50, 51])
    ctx.ships[1].modifiers.missileJammer = 4
    strike(ctx, [fire(ctx, { MultipleWarheads: 2, RadDamage: 16, ECCM: 4, Retargeting: 1 })])
    assert.deepEqual(hits(ctx), [[2, 1, 2, 8, 50, 0, 0]])
    assert.equal(ctx.salvos.length, 0)
  }],
  ['Ship diversion follows every hit roll and keeps only all-miss parents', () => {
    const ctx = battle([50, 51, 1, 51, 80, 99, 0.5, 0.51])
    const salvo = fire(ctx, { Speed: 50900, MultipleWarheads: 3, WarheadStrength: 12, RadDamage: 12, Retargeting: 1 }, 2)
    const [a, b] = salvo.rounds.map((r) => r.id)
    protect(ctx)
    strike(ctx, [salvo])
    strike(ctx, [salvo])
    assert.deepEqual(ctx.hits.map((h) => [h.count, h.damage, h.radiation]), [[1, 4, 4]])
    assert.deepEqual(events(ctx, 'impact-parent').map((e) => [e.missile, e.accurate, e.spent]), [[a, 2, true], [b, 0, false]])
    assert.deepEqual(events(ctx, 'impact-diverted').map((e) => [e.missile, e.warhead]), [[a, 3]])
    assert.deepEqual([salvo.rounds.map((r) => r.id), salvo.resolved, salvo.endurance, ctx.draws.length], [[b], true, 20, 8])
  }],
  ['A fully diverted missile cannot try again and decoys still protect the next salvo', () => {
    const ctx = battle([1, 0.9, 1, 0.9])
    protect(ctx)
    strike(ctx, [fire(ctx, { Retargeting: 1 })])
    strike(ctx, [fire(ctx, { Retargeting: 1 })])
    assert.deepEqual([ctx.hits.length, ctx.salvos.length, events(ctx, 'impact-diverted').length], [0, 0, 2])
  }],
  ['Five levels erase attraction, and wrong targets and unflagged groups add nothing', () => {
    const ctx = battle([100])
    protect(ctx)
    ctx.decoys.push({ targetId: 1, design: { ...decoy, MissileECM: 5 }, count: 10 }, { targetId: 2, design: { ...design, MissileECM: 5 }, count: 10 })
    strike(ctx, [fire(ctx, { ECCM: 5, ATG: 3 })])
    assert.deepEqual(hits(ctx), [[2, 1, 4, 4, 100, 0, 0]])
  }],
  ['Attraction adds adjusted signatures from different groups', () => {
    const ctx = battle([1, 1, 0.5, 0.501])
    protect(ctx, 1)
    ctx.decoys.push({ targetId: 2, design: { ...decoy, WarheadStrength: 3000, MissileECM: 2 }, count: 1 })
    strike(ctx, [fire(ctx, { ECCM: 1 }, 2)])
    assert.deepEqual(hits(ctx), [[2, 1, 4, 4, 50, 0, 0]])
  }],
  ['Laser uses actual standoff, no radiation and its own spread profile', () => {
    const ctx = battle([50, 51, 1])
    const laser = { LaserWarhead: 6, LaserWarheadRangeModifier: 50000, RadDamage: 10.001, WarheadStrength: 10.001 }
    strike(ctx, [fire(ctx, laser, 2, { detonation: 75000 }), fire(ctx, laser, 1, { detonation: 50000 })])
    assert.deepEqual(hits(ctx), [[2, 1, 4, 0, 50, 75000, 6], [2, 1, 6, 0, 50, 50000, 6]])
    assert.equal(ctx.hits[0].weapon, null)
  }],
  ['Zero laser focus cannot revert to explosive strength', () => {
    const ctx = battle([1])
    strike(ctx, [fire(ctx, { LaserWarhead: 6, LaserWarheadRangeModifier: 0 }, 1, { detonation: 75000 })])
    assert.deepEqual(hits(ctx), [[2, 1, 0, 0, 50, 75000, 6]])
  }],
  ['Ship retargeting needs exactly one and never refunds fuel', () => {
    const ctx = battle([51, 51, 51])
    const retained = fire(ctx, { Retargeting: 1 }, 1, { endurance: 0 })
    strike(ctx, [retained, fire(ctx), fire(ctx, { Retargeting: 2 })])
    assert.deepEqual(ctx.salvos.map((s) => [s.id, s.endurance, s.resolved, s.targetId]), [[retained.id, 0, true, 2]])
    assert.equal(ctx.hits.length, 0)
  }],
  ['An entire all-miss salvo waits with its original fuel and launch modifier', () => {
    const ctx = battle([26, 100])
    const salvo = fire(ctx, { Retargeting: 1 }, 2, { endurance: 7, modifier: 0.5 })
    const ids = salvo.rounds.map((r) => r.id)
    strike(ctx, [salvo])
    strike(ctx, [salvo])
    assert.deepEqual(ctx.salvos.map((s) => [s.rounds.map((r) => r.id), s.resolved, s.endurance, s.modifier]), [[ids, true, 7, 0.5]])
    assert.deepEqual(events(ctx, 'impact-salvo').map((e) => [e.spent, e.missed, e.retained, e.discarded]), [[0, 2, 2, 0]])
    assert.equal(ctx.hits.length, 0)
  }],
  ['Attachment controls jamming while the numeric target receives the hit', () => {
    const ctx = battle([15])
    ctx.ships.push(ship(3))
    ctx.ships[2].modifiers.missileJammer = 4
    strike(ctx, [fire(ctx, {}, 1, { linkedShipId: 3 })])
    assert.deepEqual(hits(ctx), [[2, 1, 4, 4, 15.8203125, 0, 0]])
  }],
  ['Arrival deploys children from surviving parents without an immediate strike', () => {
    const ctx = battle([])
    const child = { ...design, MissileID: 204, NumDecoys: 2, Speed: 13822.2, Endurance: 37 }
    const carrier = fire(ctx, { NumSS: 3, SecondStageID: 204, SeparationRange: 5000 }, 2, { control: { FCTypeID: 11, FCNum: 1 }, designs: [child], detonation: 8000 })
    carrier.rounds.pop()
    strike(ctx, [carrier])
    assert.deepEqual(ctx.salvos.map((s) => [s.design.MissileID, s.rounds.map((r) => r.decoys), s.speed, s.endurance, s.detonation]), [[204, [2, 2, 2], 13822.2, 37, 8000]])
    assert.equal(ctx.hits.length, 0)
  }],
  ['A ground pod provides no ship warhead', () => {
    const ctx = battle([1])
    strike(ctx, [fire(ctx, { GroundShots: 4, GroundDamage: 12, WarheadStrength: 0, RadDamage: 0 })])
    assert.deepEqual([ctx.salvos.length, ctx.hits.length, events(ctx, 'impact-landed').length], [0, 0, 0])
  }],
  ['A fractional explosive split preserves both per-hit values', () => {
    const ctx = battle([50, 50])
    strike(ctx, [fire(ctx, { WarheadStrength: 3, RadDamage: 9, MultipleWarheads: 2 })])
    assert.deepEqual(hits(ctx), [[2, 2, 1.5, 4.5, 50, 0, 0]])
  }],
  ['An unlinked stage cannot use a numeric target as a live ship', () => {
    const ctx = battle([])
    assert.throws(() => strike(ctx, [fire(ctx, {}, 1, { linkedShipId: 0 })]), (error) => error.reason === 'strike-target')
    assert.equal(ctx.hits.length, 0)
  }],
  ['An unknown laser focus stops instead of supplying explosive damage', () => {
    const ctx = battle([1])
    assert.throws(() => strike(ctx, [fire(ctx, { LaserWarhead: 6 })]), (error) => error.reason === 'laser-focus')
    assert.equal(ctx.hits.length, 0)
  }],
]

let passed = 0
for (const [name, run] of cases) {
  try {
    run()
    passed++
  } catch (error) {
    console.error(name, error)
    process.exitCode = 1
  }
}
console.log(`${passed} of ${cases.length} strike checks passed`)
