/*
  Checks how long before its arrival a missile salvo is seen and how often one point defence weapon can fire at it (src/renderer/utilities/pd-lead-time.js), and what the Lead time mode of the Sensor Planner reads from its inputs and shows of it (src/renderer/utilities/lead-time-view.js, src/renderer/components/sensors/LeadTime.vue).

  bun scripts/check-pd-lead-time.js

  Nothing is read from a save. The expected values are worked by hand from the order of an increment, stated beside each case:
  - In each subpulse the ship moves, the salvo arrives or moves, then the sensors look. Arrival defence fires in the subpulse of the arrival, the rest once at the end of an increment. Recharge comes once, at the start of an increment.
  - A distance equal to the range of a sensor, a weapon or a missile is in it. One equal to the range of a beam control is not, nor is any with a control of 10,000 km or less.
  - Seconds of contact are 0 at the first look, and each gives 0.2% up to the race's limit.
  - A blank input is not known: it is named by its key and leaves the figures that rest on it without a value, never at 0.
  The bounds from a detection range alone are held against flights stepped from random starts.

  Prints `N of N lead time checks passed`; exit code 1 when a check fails.
*/
import { answerRows, distanceText, leadScenario, passCounts, passRows, passTotal, planOf, readLeadField, sweepBasis, sweepRows } from '../src/renderer/utilities/lead-time-view'
import { automaticPulse, bounds, closure, firingMoments, flight, interception, launchesInTime, leadTime, leadTimePlan, leadTimeSweep, enteredDetection, missileDetection, opportunities, startsNeeded, trackingBonus } from '../src/renderer/utilities/pd-lead-time'
import { sweepDomain } from '../src/renderer/utilities/sweep-domain'
import assert from './lib/bounded-assert'
import { instantiate, loadPage } from './lib/page-loader'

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

const SPEED = 48200
// A salvo of 48,200 km/s at a ship that stands still, launched and seen at once, in increments of 5 s and subpulses of 1 s.
const fly = (startKm, fields = {}) => flight({ startKm, salvoSpeed: SPEED, defenderVelocity: 0, detectionKm: 1e10, increment: 5, subpulse: 1, ...fields })
const seenPasses = ({ passes }) => passes.filter(({ contact }) => contact).length
const summary = (flown) => [flown.arrival && flown.arrival.second, flown.detectedAt !== null, flown.trackedAtArrival, seenPasses(flown)]

await check('arrival before, at and after the end of an increment', () => {
  // 150,000 km are 3.1 subpulses, 241,000 exactly 5, one km more needs a sixth. The arrival at 5 s comes before the end of that increment.
  assert.deepEqual([150000, 241000, 241001].map((startKm) => summary(fly(startKm))), [[4, true, 3, 0], [5, true, 4, 0], [6, true, 5, 1]])
  // Already flying, the end of the increment it starts from counts too.
  assert.deepEqual(summary(fly(241000, { phase: 'in-flight' })), [5, true, 4, 1])
  assert.equal(fly(241000, { phase: 'in-flight', trackedBefore: 20 }).trackedAtArrival, 24)
})

await check('a salvo is seen at exactly the range and only at the end of a subpulse', () => {
  // From 241,000 km the looks are at 192,800, 144,600, 96,400 and 48,200 km.
  assert.deepEqual([96400, 96399, 48199].map((detectionKm) => summary(fly(241000, { detectionKm }))), [[5, true, 1, 0], [5, true, 0, 0], [5, false, null, 0]])
  assert.deepEqual([96400, 96399, 48199].map((detectionKm) => fly(241000, { detectionKm }).checks), [2, 1, 0])
  // Subpulses of 5 s cover 241,000 km: from 300,000 it is seen once, at 59,000, and from 241,000 it strikes unseen.
  assert.deepEqual([300000, 241000].map((startKm) => summary(fly(startKm, { subpulse: 5, detectionKm: 200000 }))), [[10, true, 0, 1], [5, false, null, 0]])
})

await check('a moving ship: as fast as the salvo is never reached, a closing one is reached a subpulse early', () => {
  const arrival = (startKm, defenderVelocity, fields = {}) => {
    const { arrival: at, reason } = fly(startKm, { defenderVelocity, ...fields })

    return [at && at.second, reason]
  }

  assert.deepEqual([arrival(241000, SPEED), arrival(241000, 50000)], [[null, 'non-arriving'], [null, 'non-arriving']])
  // Closing at 20,000 km/s 241,000 km take 12.05 s.
  assert.deepEqual(arrival(241000, 28200), [13, null])
  // Closing at 52,200 with the ship's 4,000 aimed ahead: 4 x 52,200 + 4,000 = 212,800.
  assert.deepEqual([211800, 212800, 212801].map((startKm) => arrival(startKm, -4000)[0]), [4, 4, 5])
  // Ship faster than the salvo. From 8,100 km it stands at 3,100 after 1 s. The second candidate lies 1,900 behind the salvo, which turns back 1,000 km and is met in the next second.
  assert.deepEqual(arrival(8100, -5000, { salvoSpeed: 1000 }), [2, null])
  // From 11,000 km at 9,000 the ship passes the salvo and flies away from it.
  assert.deepEqual(arrival(11000, -9000, { salvoSpeed: 1000 }), [null, 'non-arriving'])
})

await check('a salvo from just outside the range strikes unseen', () => {
  const scenario = { salvoSpeed: SPEED, defenderVelocity: -4000, increment: 5, subpulse: 1, mode: 'arrival', reach: { controlKm: 50000 }, recharge: { power: 0 } }

  // The ship comes to 50,500 km; aimed 4,000 ahead, 46,500 km are in reach of one subpulse.
  assert.deepEqual(summary(fly(54500, { defenderVelocity: -4000, detectionKm: 52200 })), [1, false, null, 0])
  assert.deepEqual([bounds({ ...scenario, detectionKm: 52200 }).subpulsesToArrival, bounds({ ...scenario, detectionKm: 52200 }).inReach], [[0, 1], [0, 1]])
  // From 56,200 km or less it arrives at once, so no look has it within 3,000 km.
  const never = bounds({ ...scenario, detectionKm: 3000 })

  assert.deepEqual([never.subpulsesToArrival, never.trackedSeconds, never.inReach, never.firings], [[0, 0], null, [0, 0], [0, 0]])
})

await check('endurance and the limit of the steps end a flight without an arrival', () => {
  assert.deepEqual([4, 5].map((endurance) => [fly(241000, { endurance }).arrival?.second ?? null, fly(241000, { endurance }).reason]), [[null, 'endurance'], [5, null]])
  const long = fly(150000000, { salvoSpeed: 1000 })

  assert.deepEqual([long.arrival, long.reason, long.steps], [null, 'not-computed', 100000])
  assert.equal(fly(100000000, { salvoSpeed: 1000 }).arrival.subpulse, 100000)
})

await check('the tracking bonus is 0.2% a second up to the limit', () => {
  // 3,036,599 km are 63 subpulses, 62 of them after the first look; 2,217,200 are 46, 2,169,000 are 45.
  const shares = [[3036599, 45], [3036599, 80], [2217200, 45], [2169000, 45], [2169000, 0]].map(([startKm, limitSeconds]) => Number(trackingBonus({ trackedSeconds: fly(startKm).trackedAtArrival, limitSeconds }).toFixed(9)))

  assert.deepEqual(shares, [0.09, 0.124, 0.09, 0.088, 0])
  assert.deepEqual([trackingBonus({ trackedSeconds: 10, limitSeconds: null }), trackingBonus({ trackedSeconds: null, limitSeconds: 45 })], [null, null])
})

// ---------- area defence ----------

// A salvo of 20,000 km/s from 700,000 km: 100,000 km an increment, so 600,000 to 100,000 km at 5 to 30 s and the arrival at 35 s.
const wave = (fields = {}) => fly(700000, { salvoSpeed: 20000, ...fields })
const ALWAYS = { power: 0 }
const area = (fields = {}) => opportunities({ flown: wave(), mode: 'area', reach: { weaponKm: 600000, controlKm: 1000000 }, recharge: ALWAYS, ...fields })
const firesAt = ({ moments }) => moments.filter(({ outcome }) => outcome === 'fires').map(({ second }) => second)

await check('a weapon reaches its own range and not quite its control\'s', () => {
  assert.deepEqual([wave().arrival.second, wave().passes.map(({ second, km }) => [second, km])], [35, [[5, 600000], [10, 500000], [15, 400000], [20, 300000], [25, 200000], [30, 100000]]])
  assert.deepEqual([firesAt(area()), firesAt(area({ reach: { weaponKm: 600000, controlKm: 600000 } }))], [[5, 10, 15, 20, 25, 30], [10, 15, 20, 25, 30]])
  // Within 10,000 km the chance is that at 10,000: a control of that range gives none, however near the salvo.
  const near = fly(20100, { salvoSpeed: 4000 })
  const outcome = (weaponKm, controlKm) => opportunities({ flown: near, mode: 'area', reach: { weaponKm, controlKm }, recharge: ALWAYS }).moments.map((moment) => moment.outcome)

  assert.deepEqual(near.passes.map(({ km }) => km), [100])
  assert.deepEqual([outcome(10000, 10000), outcome(10000, 10001), outcome(9999, 50000), outcome(99, 50000)], [['beyond-control-range'], ['fires'], ['fires'], ['beyond-weapon-range']])
})

await check('passes lost to range, to recharge and for want of a contact are counted apart', () => {
  // Seen from 500,000 km and in reach from 300,000, with 3 power at 1.5 for each 5 s: two increments between firings.
  const counted = opportunities({ flown: wave({ detectionKm: 500000 }), mode: 'area', reach: { weaponKm: 300000, controlKm: 1000000 }, recharge: { power: 3, rate: 1.5 } })

  assert.deepEqual([counted.passes, counted.inReach, counted.firings], [6, 3, 2])
  assert.deepEqual(counted.lost, { 'no-contact': 1, 'beyond-weapon-range': 2, recharging: 1 })
  // Looks at 500,000 km and every 20,000 down to 20,000.
  assert.equal(counted.checks, 25)
  assert.deepEqual(counted.moments.map(({ outcome }) => outcome), ['no-contact', 'beyond-weapon-range', 'beyond-weapon-range', 'fires', 'recharging', 'fires'])
  const short = opportunities({ flown: wave({ detectionKm: 500000 }), mode: 'area', reach: { weaponKm: 300000, controlKm: 200000 }, recharge: ALWAYS })

  assert.deepEqual(short.lost, { 'no-contact': 1, 'beyond-weapon-range': 2, 'beyond-control-range': 2 })
})

await check('one weapon fires as often as its recharge lets it', () => {
  const times = (recharge) => firesAt(area({ recharge }))

  assert.deepEqual([times({ power: 3, rate: 1 }), times({ power: 3, rate: 1.5 }), times({ power: 3, rate: 3 }).length, times(ALWAYS).length], [[5, 20], [5, 15, 25], 6, 6])
  assert.deepEqual([times({ power: 312, rate: 55 }), times({ power: 3, rate: 0 })], [[5], [5]])
  // By seconds: 15 s and 12 s both take three increments.
  assert.deepEqual([times({ seconds: 15 }), times({ seconds: 12 })], [[5, 20], [5, 20]])
  assert.deepEqual([startsNeeded({ recharge: { power: 3, rate: 1 }, increment: 5 }), startsNeeded({ recharge: { power: 3, rate: 1 }, increment: 30 }), startsNeeded({ recharge: { seconds: 45 }, increment: 30 }), startsNeeded({ recharge: { power: 3, rate: 0 }, increment: 5 })], [3, 1, 2, Infinity])
})

await check('arrivals in one increment share a charge', () => {
  const incrementStarts = [0, 5, 10, 15, 20, 25].map((second) => ({ second, length: 5 }))
  const seconds = [2, 4, 13, 24]
  const fired = (recharge) => seconds.filter((_, index) => firingMoments({ seconds, incrementStarts, recharge })[index])

  assert.deepEqual([fired({ power: 3, rate: 1.5 }), fired(ALWAYS), fired({ power: 3, rate: 1 })], [[2, 13, 24], [2, 13, 24], [2, 24]])
})

await check('a weapon with an unknown recharge is never taken as always charged', () => {
  // Without its seconds the power decides: 312 at 55 takes six increments, so of six passes it fires at one. With neither it is unknown.
  assert.deepEqual(firesAt(area({ recharge: { seconds: null, power: 312, rate: 55 } })), [5])
  assert.deepEqual([area({ recharge: { seconds: null, power: 312, rate: null } }).firings, area({ recharge: { seconds: null } }).firings], [null, null])
})

await check('a long increment has one pass', () => {
  const long = wave({ increment: 30, subpulse: 5 })

  assert.deepEqual([long.arrival.second, firesAt(area({ flown: long }))], [35, [30]])
})

// ---------- arrival ----------

await check('arrival defence needs a contact made before, the delay over and a control; a close-in weapon none of them', () => {
  const met = (startKm, fields = {}, flown = {}) => {
    const { firings, reasons } = opportunities({ flown: fly(startKm, flown), mode: 'arrival', reach: { controlKm: 50000 }, recharge: ALWAYS, ...fields })

    return [firings, reasons]
  }
  const unseen = { detectionKm: 48199 }

  assert.deepEqual([met(150000), met(241000, {}, unseen), met(241000, { mode: 'closeIn', reach: null, recharge: null }, unseen)], [[1, []], [0, ['no-contact']], [1, []]])
  assert.deepEqual(met(150000, { reach: { controlKm: 10000 } }), [0, ['beyond-control-range']])
  // A delay of 1 s from second 0: an arrival at 1 s is not met, one at 2 s is.
  assert.deepEqual([48200, 96400].map((startKm) => met(startKm, { sensorDelay: 1 })), [[0, ['sensor-delay']], [1, []]])
  assert.deepEqual(met(241000, {}, { endurance: 4 }), [0, ['endurance']])
  // Seen for 5 s before the start, a delay of 5 s is over at once; seen for 0 s it is over at 5 s, too late for the arrival at 5 s.
  assert.deepEqual([5, 0].map((trackedBefore) => met(241000, { sensorDelay: 5 }, { phase: 'in-flight', trackedBefore })), [[1, []], [0, ['sensor-delay']]])
  // A salvo that runs dry after 12 s still gave area defence two passes, and says that it ran dry.
  const dry = area({ flown: wave({ endurance: 12 }) })

  assert.deepEqual([firesAt(dry), dry.reasons], [[5, 10], ['endurance']])
  // Area defence has no pass before an arrival at 4 s.
  const early = opportunities({ flown: fly(150000), mode: 'area', reach: { weaponKm: 600000, controlKm: 1000000 }, recharge: ALWAYS })

  assert.deepEqual([early.checks, early.passes, early.firings, early.reasons], [4, 0, 0, ['arrives-before-pass']])
})

// ---------- interceptors ----------

await check('interceptors: the window of passes, the reload and the launches in time', () => {
  // 40,000 km/s from 1,000,000 km: 800,000, 600,000, 400,000 and 200,000 km at 5 to 20 s, arrival at 25 s.
  const flown = fly(1000000, { salvoSpeed: 40000 })
  const launches = (minimumKm) => opportunities({ flown, mode: 'interceptor', reach: { minimumKm, controlKm: 650000, missileKm: 1e9 }, recharge: { seconds: 10 } })

  assert.deepEqual([launches(0).inReach, firesAt(launches(0)), launches(250000).inReach, firesAt(launches(250000))], [3, [10, 20], 2, [10]])
  assert.deepEqual(launches(250000).lost, { 'beyond-control-range': 1, recharging: 1, 'below-minimum-range': 1 })
  // Both ends of the window belong to it.
  assert.equal(opportunities({ flown, mode: 'interceptor', reach: { minimumKm: 200000, controlKm: 1e9, missileKm: 600000 }, recharge: ALWAYS }).inReach, 3)
  const inTime = (interceptorSpeed, moments) => launchesInTime({ flown, moments, salvoSpeed: 40000, defenderVelocity: 0, interceptorSpeed, subpulse: 1 })
  const last = [{ second: 20, km: 35000, outcome: 'fires' }]

  assert.deepEqual([inTime(40000, launches(0).moments).inTime, inTime(40000, last).inTime, inTime(30000, last).inTime, inTime(null, last)], [2, 1, 0, { inTime: null, reason: 'unknown-input' }])
})

await check('an interceptor aims ahead, moves first and is refused a salvo that may turn round', () => {
  const meets = (gapKm, salvoSpeed, interceptorSpeed, defenderVelocity = 0) => {
    const { meets: at, reason } = interception({ gapKm, salvoSpeed, interceptorSpeed, defenderVelocity, subpulse: 1 })

    return at ? at.subpulse : reason
  }

  // 200,000 km apart at 40,000 each: the third candidate, 80,000 km out, is reached in 2.
  assert.deepEqual([meets(200000, 40000, 40000), meets(35000, 40000, 30000), meets(35000, 40000, 40000)], [2, 'struck-first', 1])
  // Salvo at 40,000, interceptor at 20,000: after two seconds the salvo is 10,000 km away, in reach of the first second.
  assert.equal(meets(90000, 40000, 20000), 1)
  assert.deepEqual([meets(8100, 1000, 2000, -5000), meets(300000000, 1000, 1000)], ['unsupported', 'not-computed'])
})

// ---------- detection and lead time ----------

const sensor = (kind) => ({ id: 1, name: 'Sensor', kind, rangeKm: 10000000, resolution: 1, eccm: 0 })

await check('a sensor and a missile fire control see one missile by two signatures', () => {
  const seen = (kind, missileMsp) => Math.round(missileDetection({ sensor: sensor(kind), missileMsp }).value)

  // 6 MSP: 6 / 20 is 0.3 HS for a sensor, 6 for a control, above its resolution. 0.2 MSP: the least of each, 0.3 and 0.33.
  assert.deepEqual([seen('search', 6), seen('fireControl', 6), seen('search', 0.2), seen('fireControl', 0.2), seen('search', 10)], [900000, 10000000, 900000, 1089000, 2500000])
  assert.deepEqual([missileDetection({ sensor: null, missileMsp: 6 }).value, missileDetection({ sensor: sensor('search'), missileMsp: null }).value], [null, null])
})

await check('double the closing speed halves the lead time, and no closing speed is no arrival', () => {
  const lead = (salvoSpeed, defenderVelocity, km = 900000) => leadTime({ detection: enteredDetection(km), salvoSpeed, defenderVelocity })

  assert.deepEqual([lead(20000, 0), lead(40000, 0), lead(20000, -20000), lead(30000, 10000)].map(({ seconds }) => seconds.value), [45, 22.5, 22.5, 45])
  assert.deepEqual([lead(20000, 20000), lead(20000, 30000)], [{ seconds: null, reason: 'non-arriving' }, { seconds: null, reason: 'non-arriving' }])
  assert.deepEqual([closure({ salvoSpeed: 20000, defenderVelocity: 20000 }), closure({ salvoSpeed: 20000, defenderVelocity: null })], [{ kmPerSecond: 0, arrives: false }, null])
  assert.deepEqual([lead(null, 0), lead(20000, 0, null)].map(({ seconds, reason }) => [seconds.value, reason]), [[null, 'unknown-input'], [null, 'unknown-input']])
})

await check('the automatic subpulse changes after the lengths the game names', () => {
  // 7 s are cut to 5, which then run in steps of 1.
  const pulse = (increment, oneSecondSubpulses = true) => {
    const found = automaticPulse({ increment, oneSecondSubpulses })

    return found && [found.increment, found.subpulse]
  }

  assert.deepEqual([pulse(7), pulse(7, false), pulse(12)], [[5, 1], [5, 5], [10, 5]])
  assert.deepEqual([pulse(5), pulse(5, false), pulse(60), pulse(61), pulse(200), pulse(201), pulse(1200), pulse(3600), pulse(10800), pulse(28800), pulse(86400), pulse(432000), pulse(2592000)], [[5, 1], [5, 5], [60, 5], [60, 10], [200, 10], [200, 20], [1200, 60], [3600, 120], [10800, 360], [28800, 900], [86400, 1800], [432000, 7200], [2592000, 21600]])
  assert.deepEqual([pulse(4), pulse(null), pulse(5, null)], [null, null, null])
})

// ---------- unknown figures ----------

await check('a figure that is missing gives no count, and what is known without it stands', () => {
  const blank = [['startKm', null], ['salvoSpeed', null], ['salvoSpeed', 0], ['defenderVelocity', null], ['detectionKm', null], ['increment', 7.5], ['subpulse', null], ['trackedBefore', null]]

  blank.forEach(([field, value]) => {
    const flown = fly(241000, { [field]: value })
    const counted = opportunities({ flown, mode: 'area', reach: { weaponKm: 1, controlKm: 1 }, recharge: ALWAYS })

    assert.deepEqual([flown.arrival, flown.reason, counted.checks, counted.passes, counted.firings, counted.reasons], [null, 'unknown-input', null, null, null, ['unknown-input']], field)
  })
  const without = [area({ reach: { weaponKm: null, controlKm: 1000000 } }), area({ recharge: null }), area({ recharge: { power: 3, rate: null } }), area({ sensorDelay: null })]

  without.forEach((counted) => assert.deepEqual([counted.passes, counted.inReach, counted.firings, counted.reasons], [6, null, null, ['unknown-input']]))
  const gone = opportunities({ flown: wave({ defenderVelocity: 20000 }), mode: 'area', reach: { weaponKm: 600000, controlKm: 1000000 }, recharge: ALWAYS })

  assert.deepEqual([gone.checks, gone.firings, gone.reasons], [null, null, ['non-arriving']])
})

// ---------- bounds ----------

await check('bounds by hand: what each end of the window adds', () => {
  const at = (fields) => bounds({ detectionKm: 10000000, salvoSpeed: 20000, defenderVelocity: 0, increment: 5, subpulse: 1, mode: 'area', reach: { weaponKm: 600000, controlKm: 1000000 }, recharge: { power: 3, rate: 1 }, ...fields })
  const counts = (fields) => [at(fields).inReach, at(fields).firings]

  // 100,000 km a pass, a firing each third pass. The weapon's range belongs to the window, the control's does not.
  assert.deepEqual([counts({}), counts({ reach: { weaponKm: 650000, controlKm: 1000000 } }), counts({ reach: { weaponKm: 1000000, controlKm: 600000 } })], [[[6, 6], [2, 2]], [[6, 7], [2, 3]], [[5, 6], [2, 2]]])
  assert.deepEqual(counts({ mode: 'interceptor', reach: { minimumKm: 200000, controlKm: 1000000, missileKm: 600000 }, recharge: { seconds: 10 } }), [[4, 5], [2, 3]])
  // Seen at 300,000 km, with a delay of 5 s: 200,000 km are left.
  assert.deepEqual(counts({ detectionKm: 300000, sensorDelay: 5 }), [[2, 2], [1, 1]])
  assert.deepEqual([at({ detectionKm: 300000 }).subpulsesToArrival, at({ detectionKm: 310000 }).subpulsesToArrival, at({ detectionKm: 310000 }).trackedSeconds], [[15, 15], [15, 16], [14, 15]])
  assert.deepEqual([at({ defenderVelocity: 20000 }).reason, at({ defenderVelocity: -20001 }).reason, at({ defenderVelocity: -20001 }).firings, at({ detectionKm: null }).reason], ['non-arriving', 'bounds-not-proven', null, 'unknown-input'])
  assert.deepEqual([at({ recharge: null }).inReach, at({ recharge: null }).firings, at({ reach: null }).inReach, at({ reach: null }).subpulsesToArrival], [[6, 6], null, null, [500, 500]])
})

await check('bounds by hand: what is lost from detection on, by reason', () => {
  const lost = (fields) => {
    const { passes, firings, lost: reasons } = bounds({ detectionKm: 900000, salvoSpeed: 20000, defenderVelocity: 0, increment: 5, subpulse: 1, mode: 'area', reach: { weaponKm: 250000, controlKm: 1000000 }, recharge: { seconds: 10 }, ...fields })

    return [passes, firings, reasons]
  }

  // 100,000 km a pass: nine within 900,000 km. Two or three of them in reach of 250,000, so six or seven beyond it; every second one recharges.
  assert.deepEqual(lost({}), [[9, 9], [1, 2], { 'beyond-weapon-range': [6, 7], recharging: [1, 1] }])
  // A delay of 10 s takes the 200,000 km after detection.
  assert.deepEqual(lost({ sensorDelay: 10 })[2], { 'sensor-delay': [2, 2], 'beyond-weapon-range': [4, 5], recharging: [1, 1] })
  // The control's own range is out of its reach: 200,000 km and the 50,000 beyond it. A weapon that never recharges fires once.
  assert.deepEqual(lost({ reach: { weaponKm: 250000, controlKm: 200000 }, recharge: { power: 1, rate: 0 } }), [[9, 9], [1, 1], { 'beyond-weapon-range': [6, 7], 'beyond-control-range': [0, 1], recharging: [0, 1] }])
  // Six passes lie above 300,000 km. From there down to 200,000 lie one or two: two where they stand on both ends, and the control reaches neither.
  assert.deepEqual(lost({ reach: { weaponKm: 300000, controlKm: 200000 }, recharge: ALWAYS })[2], { 'beyond-weapon-range': [6, 6], 'beyond-control-range': [1, 2] })
  // On arrival there is one moment. A salvo seen from 10,000 km is in reach of one subpulse and strikes unseen or a second after.
  assert.deepEqual([lost({ mode: 'arrival', detectionKm: 10000 }), lost({ mode: 'arrival', detectionKm: 0 }), lost({ mode: 'arrival', sensorDelay: 60 })], [[[1, 1], [0, 1], { 'no-contact': [0, 1] }], [[1, 1], [0, 0], { 'no-contact': [1, 1] }], [[1, 1], [0, 0], { 'sensor-delay': [1, 1] }]])
})

await check('every stepped flight stays inside the bounds of its detection range', () => {
  let seed = 143
  const random = (count) => {
    seed = (seed * 1103515245 + 12345) % 2147483648

    return Math.floor((seed / 2147483648) * count)
  }
  const pick = (list) => list[random(list.length)]
  const seen = { area: 0, arrival: 0, interceptor: 0, closeIn: 0 }
  let firing = 0
  const losses = new Set()

  for (let run = 0; run < 6000; run++) {
    const [subpulse, increment] = pick([[1, 5], [5, 5], [5, 30]])
    const salvoSpeed = 1000 + random(590) * 100
    const defenderVelocity = pick([0, random(salvoSpeed / 100) * 100, -random(salvoSpeed / 100 + 1) * 100])
    const step = (salvoSpeed - defenderVelocity) * subpulse
    const detectionKm = 1 + random(25 * step)
    const startKm = detectionKm + 1 + random(3 * (increment / subpulse) * step)
    const mode = pick(['area', 'area', 'interceptor', 'arrival', 'closeIn'])
    const reach = { weaponKm: random(2 * detectionKm), controlKm: random(2 * detectionKm), missileKm: random(2 * detectionKm), minimumKm: pick([0, random(detectionKm)]) }
    const scenario = { salvoSpeed, defenderVelocity, increment, subpulse, detectionKm, mode, reach, recharge: pick([{ power: 0 }, { power: 3, rate: 1 }, { seconds: 1 + random(60) }]), sensorDelay: pick([0, 0, random(20)]) }
    const flown = flight({ ...scenario, startKm })
    const counted = opportunities({ ...scenario, flown })
    const { subpulsesToArrival, trackedSeconds, passes, inReach, firings, lost } = bounds(scenario)
    const inside = (value, [least, most]) => [value, least, most].every(Number.isFinite) && value >= least && value <= most
    const after = flown.detectedAt === null ? 0 : (flown.arrival.second - flown.detectedAt) / subpulse

    assert.ok(inside(after, subpulsesToArrival) && inside(counted.inReach, inReach) && inside(counted.firings, firings) && (flown.trackedAtArrival === null || inside(flown.trackedAtArrival, trackedSeconds)), JSON.stringify({ scenario, startKm, after, subpulsesToArrival, inReach: [counted.inReach, inReach], firings: [counted.firings, firings] }))
    // The moments before detection have no bounds, as the start can be any distance beyond it. On arrival a salvo that is not seen is the one moment there is.
    const arrives = mode === 'arrival' || mode === 'closeIn'
    const unseen = arrives ? 0 : counted.lost['no-contact'] || 0

    assert.ok(inside(counted.passes - unseen, passes), JSON.stringify({ scenario, startKm, passes: [counted.passes - unseen, passes] }))
    new Set([...Object.keys(counted.lost), ...Object.keys(lost)]).forEach((reason) => {
      if (reason === 'no-contact' && !arrives) return
      assert.ok(inside(counted.lost[reason] || 0, lost[reason] || [0, 0]), JSON.stringify({ scenario, startKm, reason, lost: [counted.lost[reason], lost[reason]] }))
      losses.add(reason)
    })
    seen[mode]++
    firing += counted.firings > 0 ? 1 : 0
  }
  assert.ok(Object.values(seen).every((count) => count > 500) && firing > 1500, `drawn: ${JSON.stringify(seen)}, with a firing ${firing}`)
  assert.deepEqual([...losses].sort(), ['below-minimum-range', 'beyond-control-range', 'beyond-missile-range', 'beyond-weapon-range', 'no-contact', 'recharging', 'sensor-delay'])
})

// ---------- the scenario and the sweep ----------

const PLAN = { sensor: sensor('search'), missileMsp: 6, salvoSpeed: 20000, defenderVelocity: 0, increment: 5, subpulse: 1, mode: 'area', reach: { weaponKm: 600000, controlKm: 1000000 }, recharge: { power: 3, rate: 1 } }

await check('a scenario carries the detection range into the lead time and the counts', () => {
  const plan = leadTimePlan(PLAN)

  // Seen at 900,000 km: 45 s, and 6 passes from 600,000 km.
  assert.deepEqual([Math.round(plan.detection.value), Number(plan.lead.seconds.value.toFixed(6)), plan.bounds.inReach, plan.firings.value, plan.flight, plan.opportunities], [900000, 45, [6, 6], 2, null, null])
  const stepped = leadTimePlan({ ...PLAN, startKm: 700000 })

  assert.deepEqual([stepped.flight.arrival.second, stepped.opportunities.firings, stepped.firings.value, stepped.inTime], [35, 2, 2, null])
  // Reach of 650,000 km leaves 6 or 7 passes, so 2 or 3 firings: no single count. From a start there is one.
  const wide = { ...PLAN, reach: { weaponKm: 650000, controlKm: 1000000 } }

  assert.deepEqual([leadTimePlan(wide).bounds.firings, leadTimePlan(wide).firings, leadTimePlan({ ...wide, startKm: 700000 }).firings.value], [[2, 3], null, 2])
  // What a run assumes goes with its figure: fuel unless a flight has an endurance, and no interruption above 5 s.
  const assumed = (fields) => leadTimePlan({ ...PLAN, ...fields }).firings.assumptions.length
  const standing = assumed({ startKm: 700000, endurance: 100 })

  assert.deepEqual([assumed({ startKm: 700000 }), assumed({}), assumed({ endurance: 100 }), assumed({ startKm: 700000, endurance: 100, increment: 30, subpulse: 5 })].map((count) => count - standing), [1, 1, 1, 1])
  const unknown = leadTimePlan({ ...PLAN, missileMsp: null, startKm: 700000 })

  assert.deepEqual([unknown.detection.value, unknown.lead.seconds.value, unknown.bounds.firings, unknown.opportunities.firings, unknown.firings], [null, null, null, null, null])
  // The control's range follows the missile's size: 1,089,000 km for the smallest, 10 million for 6 MSP.
  const launch = (missileMsp) => leadTimePlan({ ...PLAN, detectionKm: 1e8, sensor: null, missileMsp, mode: 'interceptor', missileControl: sensor('fireControl'), reach: { minimumKm: 0, missileKm: 1e9 }, recharge: ALWAYS, startKm: 2000000, interceptorSpeed: 20000 })

  // 100,000 km an increment from 2,000,000: passes at 1,900,000 down to 100,000 km, 19 in all, 10 of them within 1,089,000. The last interceptor closes 40,000 km a second on 100,000 km and meets the salvo in the third of the five seconds left.
  assert.deepEqual([launch(0.2), launch(6)].map(({ opportunities: counted, inTime }) => [counted.inReach, inTime.inTime]), [[10, 10], [19, 19]])
})

await check('a sweep tries each value once, leaves a gap where nothing arrives and steps no flight', () => {
  const speeds = (min, max, step) => sweepDomain({ kind: 'count', min, max, step })
  const swept = (input, domain, fields = {}) => leadTimeSweep({ ...PLAN, sensor: null, detectionKm: 900000, input, domain, ...fields })
  const seconds = ({ points }) => points.map(({ value, plan }) => [value, plan.lead.seconds && plan.lead.seconds.value])

  assert.deepEqual(seconds(swept('salvoSpeed', speeds(10000, 40000, 10000))), [[10000, 90], [20000, 45], [30000, 30], [40000, 22.5]])
  assert.deepEqual([seconds(swept('defenderAway', speeds(0, 30000, 10000))), seconds(swept('defenderClosing', speeds(0, 10000, 10000)))], [[[0, 45], [10000, 90], [20000, null], [30000, null]], [[0, 45], [10000, 30]]])
  assert.equal(swept('defenderAway', speeds(20000, 20000, 1)).points[0].plan.lead.reason, 'non-arriving')
  assert.deepEqual(seconds(swept('detectionKm', speeds(0, 200000, 100000))), [[0, 0], [100000, 5], [200000, 10]])
  const sizes = sweepDomain({ kind: 'sizeMSP', min: 6, max: 12, step: 6 })

  assert.deepEqual(leadTimeSweep({ ...PLAN, input: 'missileMsp', domain: sizes }).points.map(({ plan }) => Math.round(plan.detection.value)), [900000, 3600000])
  assert.deepEqual([swept('missileMsp', sizes), swept('salvoSpeed', speeds(3, 1, 1)), swept('salvoSpeed', speeds(1, 501, 1))], [{ points: [], reason: 'unknown-input' }, { points: [], reason: 'invalid-domain' }, { points: [], reason: 'too-many-points' }])
  assert.equal(swept('salvoSpeed', speeds(1, 500, 1)).points.length, 500)
  assert.deepEqual(swept('salvoSpeed', speeds(10000, 20000, 10000), { startKm: 700000 }).points.map(({ plan }) => plan.flight), [null, null])
})

// ---------- the mode ----------

// A sensor typed as 900,000 km against a salvo of 20,000 km/s at a ship at rest: 45 s. The weapon reaches 250,000 km and recharges in 5 s.
const INPUTS = Object.freeze({ salvoSpeed: '20000', missileMsp: '', detection: 'distance', detectionKm: '900000', shipSpeed: '0', course: 'away', defence: 'area', weaponKm: '250000', controlKm: '400000', interceptorSpeed: '', missileKm: '', minimumKm: '0', recharge: '5', increment: '5', sensorDelay: '0', startKm: '', phase: 'launched', trackedBefore: '0', endurance: '' })
const scenarioOf = (fields = {}, picked = {}) => leadScenario({ inputs: { ...INPUTS, ...fields }, sensor: null, missileControl: null, oneSecondSubpulses: true, trackingLimit: 30, ...picked })
const FORMAT = { count: (value, decimals = 0) => String(Number(value.toFixed(decimals))), span: (value) => `${value} s` }
const answersOf = (read) => {
  const plan = planOf(read)

  return { plan, rows: Object.fromEntries(answerRows({ ...read, plan }, FORMAT).map((row) => [row.key, row])) }
}

await check('mode: a typed figure is read or refused, and a blank one is not known', () => {
  const read = (key, ...typed) => typed.map((text) => readLeadField(key, text).value)

  assert.deepEqual([read('salvoSpeed', '20000', ' ', '0', '-5', 'fast'), read('shipSpeed', '0', '-1'), read('increment', '4', '5')], [[20000, null, null, null, null], [0, null], [null, 5]])
  assert.deepEqual([['salvoSpeed', ''], ['salvoSpeed', '0'], ['increment', '4']].map(([key, typed]) => Boolean(readLeadField(key, typed).problem)), [false, true, true])
})

await check('mode: what is missing is named, for the lead time and for the count apart', () => {
  const missing = (fields, picked) => {
    const { missingLead, missingCount } = scenarioOf(fields, picked)

    return [missingLead, missingCount]
  }

  assert.deepEqual([missing({}), missing({ salvoSpeed: '' }), missing({ detection: 'sensor' })], [[[], []], [['salvoSpeed'], []], [['sensor', 'missileMsp'], []]])
  assert.deepEqual([missing({ weaponKm: '', recharge: '' }), missing({ defence: 'closeIn', weaponKm: '', recharge: '' }), missing({ defence: 'arrival', weaponKm: '', controlKm: '' })], [[[], ['weaponKm', 'recharge']], [[], []], [[], ['controlKm']]])
  assert.deepEqual([missing({ defence: 'interceptor' }), missing({}, { oneSecondSubpulses: null })], [[[], ['interceptorSpeed', 'missileKm', 'control', 'missileMsp']], [[], ['gameSetting']]])
  // The contact so far belongs to a salvo that is already flying from a stated distance.
  assert.deepEqual([missing({ trackedBefore: '' }), missing({ trackedBefore: '', startKm: '500000', phase: 'in-flight' })], [[[], []], [[], ['trackedBefore']]])
})

await check('mode: the lead time stands while the count is not known, and neither reads as 0', () => {
  const states = (fields, picked) => {
    const { rows } = answersOf(scenarioOf(fields, picked))

    return ['firings', 'lead', 'tracked'].map((key) => rows[key].state)
  }

  assert.deepEqual([states({}), states({ recharge: '' }), states({ salvoSpeed: '' }), states({}, { oneSecondSubpulses: null })], [['range', 'known', 'known'], ['unknown', 'known', 'known'], ['unknown', 'unknown', 'unknown'], ['unknown', 'known', 'unknown']])
  const { rows } = answersOf(scenarioOf({ salvoSpeed: '' }))

  assert.deepEqual([rows.firings, rows.lead].map(({ result, rule, text }) => [result, rule, /\d/.test(text)]), [[null, '', false], [null, '', false]])
  // A ship as fast as the salvo is never reached: that is no 0 either.
  const never = answersOf(scenarioOf({ shipSpeed: '20000' })).rows

  assert.deepEqual([never.firings.state, never.lead.state, never.tracked.state], ['none', 'none', 'none'])
  assert.equal(answersOf(scenarioOf({ shipSpeed: '30000', course: 'closing' })).rows.firings.state, 'unknown')
})

await check('mode: without a start the count is a least and a most, with one it is a figure with its passes', () => {
  // 100,000 km an increment: two or three ends of an increment fall within 250,000 km of the ship.
  const open = answersOf(scenarioOf())

  assert.deepEqual([open.plan.bounds.firings, open.rows.firings.result, open.rows.firings.rule !== '', passRows(open.plan)], [[2, 3], null, true, []])
  // From 500,000 km: ends at 400,000 to 100,000 km, the salvo arriving at the last. The two within reach fire.
  const { plan, rows } = answersOf(scenarioOf({ startKm: '500000' }))

  assert.deepEqual([rows.firings.result.value, rows.arrival.text, plan.flight.arrival.second], [2, '25 s', 25])
  assert.deepEqual(passRows(plan).map(({ second, km, tracked, outcome }) => [second, km, tracked, outcome]), [[5, 400000, 5, 'beyond-weapon-range'], [10, 300000, 10, 'beyond-weapon-range'], [15, 200000, 15, 'fires'], [20, 100000, 20, 'fires']])
  assert.deepEqual(passCounts(plan).map(({ outcome, span }) => [outcome, span]), [['fires', [2, 2]], ['beyond-weapon-range', [2, 2]]])
  // At 10 s of recharge the second of the two is lost to it.
  assert.deepEqual(passCounts(answersOf(scenarioOf({ startKm: '500000', recharge: '10' })).plan).map(({ outcome, span }) => [outcome, span]), [['fires', [1, 1]], ['beyond-weapon-range', [2, 2]], ['recharging', [1, 1]]])
  // Without the start, seen from 900,000 km: nine passes, two or three of them within 250,000. One of either number recharges.
  assert.deepEqual(passCounts(answersOf(scenarioOf({ recharge: '10' })).plan).map(({ outcome, span }) => [outcome, span]), [['fires', [1, 2]], ['beyond-weapon-range', [6, 7]], ['recharging', [1, 1]]])
  assert.deepEqual([passCounts(answersOf(scenarioOf({ recharge: '' })).plan), passCounts(answersOf(scenarioOf({ recharge: '', startKm: '500000' })).plan)], [[], []])
})

await check('mode: an increment is the one the game runs, up to 120 s, and a weapon can be set never to recharge', () => {
  const read = (typed) => {
    const { runs, problem, note } = readLeadField('increment', typed)
    const { increment, subpulse } = scenarioOf({ increment: typed }).scenario

    assert.equal(increment, runs)

    return [runs, subpulse, Boolean(problem), Boolean(note)]
  }

  // Cut to whole subpulses of 5 s, above 60 s of 10. What is typed decides the subpulse: 61 runs 60 s in steps of 10 and 60 in steps of 5. An increment of 5 s has steps of 1.
  assert.deepEqual(['5', '7', '60', '61', '120', '121', '4'].map(read), [[5, 1, false, false], [5, 1, false, true], [60, 5, false, false], [60, 10, false, true], [120, 10, false, false], [null, null, true, false], [null, null, true, false]])
  // From 500,000 km two ends of an increment lie within reach. A weapon that never recharges fires at the first alone, whatever time is typed.
  const never = scenarioOf({ startKm: '500000', recharge: '', noRecharge: true })

  assert.deepEqual([never.missingCount, answersOf(never).plan.firings.value, answersOf(scenarioOf({ noRecharge: true })).plan.bounds.firings], [[], 1, [1, 1]])
})

await check('mode: defence on arrival waits for no recharge, and a delay that may hold it is told', () => {
  const open = scenarioOf({ defence: 'arrival', recharge: '' })
  const from = scenarioOf({ defence: 'arrival', recharge: '', startKm: '500000' })

  assert.deepEqual([open, from].map((read) => [read.missingCount, answersOf(read).plan.firings.value]), [[[], 1], [[], 1]])
  // Seen from 310,000 km the salvo arrives in the 15th or the 16th second after, and a delay of 15 s holds the weapon in the first case. Seen for 0 s or not at all, no reason but the sight is told.
  const note = (fields) => answersOf(scenarioOf({ defence: 'arrival', ...fields })).rows.firings.note
  const [held, blind, reach] = [note({ detectionKm: '310000', sensorDelay: '15' }), note({ detectionKm: '10000' }), answersOf(scenarioOf({ detectionKm: '310000', weaponKm: '50000' })).rows.firings.note]

  assert.equal(new Set([held, blind, reach]).size, 3)
})

await check('mode: the moments have a total, as their ranges do not add up, and a weapon that never recharges has its own words', () => {
  const total = (fields) => passTotal(answersOf(scenarioOf(fields)).plan)

  // Nine passes from 900,000 km and four from 500,000. An arrival at 3 s leaves none.
  assert.deepEqual([total({}), total({ startKm: '500000' }), total({ startKm: '50000' }), total({ salvoSpeed: '' })], [[9, 9], [4, 4], [0, 0], null])
  const words = (fields) => {
    const read = scenarioOf({ startKm: '500000', ...fields })

    return passCounts(answersOf(read).plan, read.scenario).find(({ outcome }) => outcome === 'recharging').text
  }

  assert.notEqual(words({ noRecharge: true }), words({ recharge: '10' }))
})

await check('mode: from a start inside the detection distance the time from the start stands before the lead time', () => {
  const order = (startKm) => Object.keys(answersOf(scenarioOf({ startKm })).rows).filter((key) => key === 'arrival' || key === 'lead')

  assert.deepEqual([order('500000'), order('1500000')], [['arrival', 'lead'], ['lead', 'arrival']])
})

await check('mode: a salvo that may strike unseen has no plain time of contact', () => {
  // 10,000 km are less than one subpulse of 20,000 km/s: it is seen for 0 s or not at all.
  assert.deepEqual([scenarioOf({ detectionKm: '10000' }), scenarioOf({ detectionKm: '0' }), scenarioOf()].map((read) => answersOf(read).rows.tracked.state), ['range', 'none', 'known'])
})

await check('mode: the tracking bonus is one of beam weapons, 0 without the technology and marked at a hypothetical level', () => {
  const missile = { missileControl: sensor('fireControl') }
  const launch = { defence: 'interceptor', missileMsp: '6', interceptorSpeed: '20000', missileKm: '1000000' }
  const bonus = (fields, picked) => answersOf(scenarioOf(fields, picked)).rows.bonus

  assert.deepEqual([bonus(launch, missile), bonus({ defence: 'closeIn' })], [undefined, undefined])
  assert.deepEqual([bonus({}, { trackingLimit: 0 }).state, bonus({}, { trackingLimit: null }).state], ['known', 'unknown'])
  // 44 s of contact, 30 of them counted at 0.2%. An estimate stays one, as it is the weaker of the two.
  const { result } = bonus({}, { trackingAssumption: 'a level not researched' })

  assert.deepEqual([Number(result.value.toFixed(6)), result.status, result.assumptions.includes('a level not researched')], [0.06, 'estimated', true])
  assert.equal(result.units, '')
  // A salvo out of fuel gives launches and no word on which of them meet it.
  const dry = answersOf(scenarioOf({ ...launch, startKm: '900000', endurance: '12' }, missile))
  const whole = answersOf(scenarioOf({ ...launch, startKm: '900000' }, missile))

  assert.deepEqual([dry.plan.firings.value, 'in-time' in dry.rows, 'in-time' in whole.rows], [2, false, true])
})

await check('mode: a distance too short for millions of km is not shown as 0', () => {
  assert.deepEqual([0, 400, 9999, 10000].map((km) => Number.parseFloat(distanceText(km, FORMAT.count))), [0, 400, 9999, 0.01])
})

await check('mode: a sweep names what it holds, without the input tried and the start', () => {
  const basis = ['salvoSpeed', 'missileMsp', 'sensor', 'shipSpeed', 'defence', 'startKm'].map((key) => ({ key, text: key, missing: true }))
  const keys = (input, chips = basis) => sweepBasis(chips, input).map(({ key, missing }) => (missing ? key : `(${key})`))

  assert.deepEqual(keys('salvoSpeed'), ['(salvoSpeed)', 'missileMsp', 'sensor', 'shipSpeed', 'defence'])
  assert.deepEqual(keys('defenderClosing'), ['salvoSpeed', 'missileMsp', 'sensor', '(defenderClosing)', 'defence'])
  // A distance tried takes the sensor's place. The size then matters to a missile fire control alone.
  assert.deepEqual([keys('detectionKm'), keys('detectionKm', [...basis, { key: 'control', text: '', missing: true }])], [['salvoSpeed', '(detectionKm)', 'shipSpeed', 'defence'], ['salvoSpeed', 'missileMsp', '(detectionKm)', 'shipSpeed', 'defence', 'control']])
})

await check('mode: a sweep has a row for each value, waits for what it does not give itself and says why a figure is missing', () => {
  const swept = (input, range, fields) => sweepRows({ input, range, read: scenarioOf(fields), count: FORMAT.count })
  const lead = ({ rows }) => rows.map((row) => [row.value, row.lead && row.lead.value, row.reason])

  assert.deepEqual(lead(swept('salvoSpeed', { min: '10000', max: '30000', step: '10000' }, { salvoSpeed: '' })), [[10000, 90, null], [20000, 45, null], [30000, 30, null]])
  assert.deepEqual(lead(swept('defenderAway', { min: '10000', max: '20000', step: '10000' }, { shipSpeed: '' })), [[10000, 90, null], [20000, null, 'non-arriving']])
  const waits = swept('salvoSpeed', { min: '10000', max: '30000', step: '10000' }, { detectionKm: '' })

  assert.deepEqual([waits.ok, waits.missing, waits.rows], [false, ['detectionKm'], []])
  // With the count not known the lead time is still drawn.
  assert.deepEqual(swept('salvoSpeed', { min: '20000', max: '20000', step: '1' }, { recharge: '' }).rows.map((row) => [row.lead.value, row.firings, row.reason]), [[45, null, 'unknown-input']])
  // Tried over the distance with the sensor's missile size blank, the lead time stands and the fire control still needs the size.
  const interceptors = sweepRows({ input: 'detectionKm', range: { min: '900000', max: '900000', step: '1' }, read: scenarioOf({ detection: 'sensor', detectionKm: '', defence: 'interceptor', interceptorSpeed: '20000', missileKm: '1000000' }, { sensor: sensor('search'), missileControl: sensor('fireControl') }), count: FORMAT.count })

  assert.deepEqual([interceptors.missingCount, interceptors.rows.map((row) => [row.lead.value, row.firings])], [['missileMsp'], [[45, null]]])
  // A least of 0 has a reason: at 60,000 km/s the 50,000 km in reach fall between two passes 300,000 km apart, or not.
  assert.deepEqual(swept('salvoSpeed', { min: '5000', max: '60000', step: '55000' }, { weaponKm: '50000' }).rows.map((row) => [row.firings, row.note !== '']), [[[2, 2], false], [[0, 1], true]])
  assert.deepEqual(swept('salvoSpeed', { min: '20000', max: '20000', step: '1' }, { controlKm: '10000' }).rows.map((row) => [row.firings, row.note !== '']), [[[0, 0], true]])
  assert.deepEqual([swept('salvoSpeed', { min: '1', max: '501', step: '1' }), swept('salvoSpeed', { min: '9', max: '1', step: '1' }), swept('missileMsp', { min: '1', max: '3', step: '1' })].map(({ ok, rows }) => [ok, rows]), [[false, []], [false, []], [false, []]])
})

await check('mode: an own missile fills the speed and the size, and a figure typed over lets go of it', async () => {
  const $store = { getters: { database: {}, GameID: 1, RaceID: 2 } }
  const vm = instantiate(await loadPage('components/sensors/LeadTime'), { $store, data: { sensors: [], trackingLimit: 30, missiles: [{ MissileID: 7, Name: 'Arrow', Speed: 32000, Size: 6 }, { MissileID: 8, Name: 'Mine', Speed: 0, Size: 2 }] } })

  // A missile without a speed is no threat to time.
  assert.deepEqual(vm.missileItems.map(({ value }) => value), [7])
  vm.takeMissile(7)
  vm.dropMissile()
  assert.deepEqual([vm.missileId, vm.salvoSpeed, vm.missileMsp], [7, '32000', '6'])
  vm.salvoSpeed = '30000'
  vm.dropMissile()
  assert.deepEqual([vm.missileId, vm.missileMsp], [null, '6'])
})

await check('mode: nothing is worked out before the game\'s setting is read, and a failed read says so', async () => {
  const read = async (query) => {
    const vm = instantiate(await loadPage('components/sensors/LeadTime'), { $store: { getters: { database: { query }, GameID: 1, RaceID: 2 } }, data: { sensors: [], trackingLimit: 30 } })
    const before = vm.read

    await vm.runAsync('gameSetting').catch(() => {})

    return [before, vm.read && vm.read.scenario.subpulse, Boolean(vm.failed)]
  }

  assert.deepEqual([await read(async () => [[{ OneSecondSubPulse: 1 }]]), await read(async () => [[{ OneSecondSubPulse: 0 }]]), await read(async () => [[{ OneSecondSubPulse: null }]])], [[null, 1, false], [null, 5, false], [null, null, false]])
  assert.deepEqual(await read(async () => { throw new Error('disk') }), [null, null, true])
})

console.log(`${passed} of ${checks} lead time checks passed`)
