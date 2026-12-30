// How long before a missile salvo arrives a sensor sees it, and how many moments that leaves one point defence weapon to fire. It counts moments and never says what is hit.
//
// The rules it follows:
// - Everything happens on one line. The salvo flies at its speed towards the defender, which holds its course: its speed is positive away from the salvo and negative towards it.
// - An increment is run in subpulses. In each one the defender moves first, then the salvo aims and arrives or moves, and only then the sensors look, at the positions of that moment. A salvo at exactly the sensor's range is seen. One that covers the range in a single subpulse strikes unseen.
// - Arrival defence fires in the subpulse the salvo arrives in, at a contact made before it. Area defence, interceptor launches and ground defence at a distance come once, at the end of an increment. A close-in weapon needs no contact.
// - Weapons recharge once an increment, at its start: beams by power, launchers and ground weapons by seconds.
// - The tracking bonus is 0.2% for each second of contact up to the race's limit. The first look counts 0.
// - A weapon reaches its own range included. A beam control has no chance at its range or beyond, nor at any distance when it reaches 10,000 km or less, because the chance is worked out for at least that distance.
//
// Counts for a stated start are stepped, not taken from a formula, because the salvo aims ahead of a moving ship. From a detection range alone the start is open, so a count is a least and a most. A figure that is missing is unknown and gives no count: null with a reason, never 0.
// Units are km, km/s and seconds.

import { combine, isAvailable, ofRule, registerRule, STATUS, unavailable } from './provenance'
import { existingDesigns, targetOf } from './sensor-planner'

export const LEAD_TIME_RULES = Object.freeze({ leadTime: 'combat.detectionLeadTime', opportunities: 'combat.defenceOpportunities' })

const FUELLED = 'The missile has fuel for the whole flight'

registerRule({
  id: LEAD_TIME_RULES.leadTime,
  versions: ['3.2.x', '3.3.x'],
  units: 's',
  verification: STATUS.ASSUMED,
  assumptions: ['The salvo and the ship move on one line at the speeds entered', FUELLED],
  note: 'The distance the sensor sees the missile at, over the speed the salvo closes at: the salvo\'s speed less the ship\'s speed away from it. It is a duration, not a number of shots. A ship as fast as the salvo or faster, flying away, is never reached.',
})

registerRule({
  id: LEAD_TIME_RULES.opportunities,
  versions: ['3.2.x', '3.3.x'],
  units: 'firings',
  verification: STATUS.ESTIMATED,
  assumptions: ['The salvo and the ship move on one line', 'The weapon is charged at the start and has full reactor power', 'The missile has no detonation distance'],
  note: 'How often one weapon, turret or launcher can fire at a salvo before it arrives, whatever its barrels and shots. The flight is worked out subpulse by subpulse in the order of the game. The chance to hit is not part of it.',
})

// What a weapon answers a salvo with. A ground weapon is `area` or `arrival` with a recharge in seconds.
export const DEFENCE_MODES = Object.freeze({ arrival: 'arrival', area: 'area', interceptor: 'interceptor', closeIn: 'closeIn' })

export const PHASES = Object.freeze({ launched: 'launched', inFlight: 'in-flight' })

// The subpulses one scenario is followed for, its interceptors included: almost 28 hours in steps of a second, and under 0.1 s of work.
const STEP_LIMIT = 100000

// The most points a sweep works out.
export const SWEEP_POINT_LIMIT = 500

const CHANCE_FLOOR_KM = 10000
const BONUS_PER_1000_SECONDS = 2
const RECHARGE_SECONDS = 5
const SHORTEST_INCREMENT = 5
const AIM_CANDIDATES = 200
const TOLERANCE = 1e-9

const known = (value) => typeof value === 'number' && Number.isFinite(value)
const positive = (value) => known(value) && value > 0
const notNegative = (value) => known(value) && value >= 0
// A range worked out from a signature carries the last digits of a float, which would decide whether a salvo at exactly that distance is seen.
const rangeKm = (value) => Math.round(value * 1e6) / 1e6

// ---------- increments ----------

// The longest increment each automatic subpulse is used for, in seconds.
const AUTOMATIC_SUBPULSES = Object.freeze([[60, 5], [200, 10], [400, 20], [1200, 60], [3600, 120], [10800, 360], [28800, 900], [86400, 1800], [432000, 7200], [Infinity, 21600]])

// The increment and the subpulse the game runs for the length asked, as { increment, subpulse }: cut to whole subpulses, and what is 5 seconds then in steps of 1 where the game is set to that. Null under 5 seconds or for a length that is not known.
export const automaticPulse = ({ increment, oneSecondSubpulses }) => {
  if (!known(increment) || increment < SHORTEST_INCREMENT || typeof oneSecondSubpulses !== 'boolean') return null
  const [, subpulse] = AUTOMATIC_SUBPULSES.find(([longest]) => increment <= longest)
  const length = Math.floor(increment / subpulse) * subpulse

  return { increment: length, subpulse: length === SHORTEST_INCREMENT && oneSecondSubpulses ? 1 : subpulse }
}

const validPulse = ({ increment, subpulse }) => positive(subpulse) && known(increment) && increment >= SHORTEST_INCREMENT && Number.isInteger(increment / subpulse)

// ---------- detection and lead time ----------

// The distance a sensor sees a missile of `missileMsp` at, or a missile fire control reaches it, as a provenance result in km. `sensor` is a stored sensor of `ownedActiveSensors` or a proposed one: { kind ('search' or 'fireControl'), rangeKm, resolution, eccm, source }. The two see one missile by different signatures.
export const missileDetection = ({ sensor, missileMsp }) => (sensor ? existingDesigns({ sensors: [sensor], target: targetOf({ kind: 'missile', msp: missileMsp }) })[0].reach : unavailable({ rule: LEAD_TIME_RULES.leadTime, missing: ['a sensor'], units: 'km' }))

// A detection distance entered in km instead, as a provenance result.
export const enteredDetection = (km) => (notNegative(km) ? ofRule({ rule: LEAD_TIME_RULES.leadTime, value: km, units: 'km', inputs: { present: ['the detection distance entered'] } }) : unavailable({ rule: LEAD_TIME_RULES.leadTime, missing: ['the detection distance'], units: 'km' }))

// The speed the salvo closes at, as { kmPerSecond, arrives }, or null while a speed is not known.
export const closure = ({ salvoSpeed, defenderVelocity }) => (positive(salvoSpeed) && known(defenderVelocity) ? { kmPerSecond: salvoSpeed - defenderVelocity, arrives: salvoSpeed > defenderVelocity } : null)

// The seconds from the detection distance (`detection`, a provenance result in km) to the ship, as { seconds, reason }: `seconds` a provenance result, or null with the reason 'non-arriving' for a salvo that never gets there.
export const leadTime = ({ detection, salvoSpeed, defenderVelocity }) => {
  const speed = closure({ salvoSpeed, defenderVelocity })

  if (!speed) return { seconds: unavailable({ rule: LEAD_TIME_RULES.leadTime, missing: ['the speeds of the salvo and the ship'] }), reason: 'unknown-input' }
  if (!speed.arrives) return { seconds: null, reason: 'non-arriving' }
  const seconds = combine({ rule: LEAD_TIME_RULES.leadTime, parts: { 'detection distance': detection }, compute: (values) => values['detection distance'] / speed.kmPerSecond, inputs: { present: ['the speeds of the salvo and the ship'] } })

  return { seconds, reason: isAvailable(seconds) ? null : 'unknown-input' }
}

// The tracking bonus as a share, 0 to 0.8 at the longest limit there is: null while either figure is not known.
export const trackingBonus = ({ trackedSeconds, limitSeconds }) => (notNegative(trackedSeconds) && notNegative(limitSeconds) ? (Math.min(trackedSeconds, limitSeconds) * BONUS_PER_1000_SECONDS) / 1000 : null)

// ---------- the flight ----------

// The search both missiles aim by: where a target with `velocity` is after up to 199 times, `step` seconds apart, less the `lag` it has moved already. The first one in reach by its time is taken, else the last that still came closer.
const aim = (from, speed, target, velocity, step, lag) => {
  let best = Math.abs(target - from)
  let point = target

  for (let index = 1; index < AIM_CANDIDATES; index++) {
    const time = step * index
    const candidate = target + velocity * (time - lag)
    const distance = Math.abs(candidate - from)
    const short = distance - speed * time

    if (short <= 0) return candidate
    if (short >= best) return point
    best = short
    point = candidate
  }

  return point
}

// Where a salvo steers. The ship has already moved in this subpulse, so the candidates lag by one.
const salvoAim = ({ salvo, ship, salvoSpeed, defenderVelocity, subpulse }) => {
  if (defenderVelocity === 0) return ship

  return aim(salvo, salvoSpeed, ship, defenderVelocity, Math.max(Math.abs(ship - salvo) / salvoSpeed / 100, subpulse), subpulse)
}

// Where an interceptor steers for a salvo that has not moved yet. The candidate times come from the salvo's speed.
const interceptorAim = ({ interceptor, salvo, salvoSpeed, interceptorSpeed, subpulse }) => {
  const distance = Math.abs(salvo - interceptor)

  if (salvoSpeed * subpulse >= distance) return salvo

  return aim(interceptor, interceptorSpeed, salvo, salvoSpeed, Math.max(distance / salvoSpeed / 100, subpulse), 0)
}

const moved = (from, to, reach) => from + Math.sign(to - from) * Math.min(reach, Math.abs(to - from))

const flightInputs = ({ startKm, salvoSpeed, defenderVelocity, detectionKm, phase, trackedBefore, endurance }) => positive(startKm) && positive(salvoSpeed) && known(defenderVelocity) && notNegative(detectionKm) && Object.values(PHASES).includes(phase) && notNegative(trackedBefore) && (endurance === null || notNegative(endurance))

// One salvo followed from a start `startKm` away at the end of an increment, second 0, until it arrives.
// `phase` says whether it was launched at that moment or was already flying, when the end of that increment counts as well. `trackedBefore` are the seconds of contact it had by then. `endurance` null is enough fuel. Every increment runs to its end, though the game cuts one above 5 seconds short at a new contact.
// Returns { arrival: { second, subpulse, lastLook } | null, reason, detectedAt, checks, trackedAtArrival, passes, incrementStarts, steps }. `detectedAt` is the second of the first look that saw it, below 0 by the contact it had before the start. `lastLook` is the second of the last look before the arrival. `checks` are the looks that saw it. `passes` are the ends of the increments before arrival: { second, km, contact, trackedSeconds }. `reason` without an arrival is 'non-arriving', 'endurance', 'not-computed' or 'unknown-input'.
export const flight = ({ startKm, salvoSpeed, defenderVelocity, detectionKm, increment, subpulse, phase = PHASES.launched, trackedBefore = 0, endurance = null }) => {
  const passes = []
  const incrementStarts = []
  let steps = 0
  let checks = 0
  let detectedAt = null
  let tracked = 0
  const done = (arrival, reason) => ({ arrival, reason, detectedAt, checks, trackedAtArrival: arrival && detectedAt !== null ? tracked : null, passes, incrementStarts, steps })

  if (!validPulse({ increment, subpulse }) || !flightInputs({ startKm, salvoSpeed, defenderVelocity, detectionKm, phase, trackedBefore, endurance })) return done(null, 'unknown-input')

  const range = rangeKm(detectionKm)
  let salvo = 0
  let ship = startKm
  let second = 0
  let fuel = endurance ?? Infinity
  let contact = startKm <= range
  const pass = () => passes.push({ second, km: Math.abs(ship - salvo), contact, trackedSeconds: detectedAt === null ? null : tracked })

  if (contact) {
    detectedAt = 0 - trackedBefore
    tracked = trackedBefore
    checks = 1
  }
  if (phase === PHASES.inFlight) pass()

  for (;;) {
    incrementStarts.push({ second, length: increment })

    for (let run = 0; run < increment; run += subpulse) {
      if (steps >= STEP_LIMIT) return done(null, 'not-computed')
      steps++
      second += subpulse
      ship += defenderVelocity * subpulse
      const burn = Math.min(fuel, subpulse)
      const reach = salvoSpeed * burn
      const target = salvoAim({ salvo, ship, salvoSpeed, defenderVelocity, subpulse })

      if (reach >= Math.abs(target - salvo)) return done({ second, subpulse: steps, lastLook: second - subpulse }, null)
      if ((ship > salvo ? defenderVelocity : -defenderVelocity) >= salvoSpeed) return done(null, 'non-arriving')
      if (burn < subpulse) return done(null, 'endurance')
      fuel -= burn
      salvo = moved(salvo, target, reach)
      const seen = Math.abs(ship - salvo) <= range

      if (seen) {
        checks++
        tracked = contact ? tracked + subpulse : 0
        if (detectedAt === null) detectedAt = second
      }
      contact = seen
    }

    pass()
  }
}

// Whether an interceptor launched at the ship, with the salvo `gapKm` away, meets it before it strikes: { meets: { second, subpulse } | null, reason }. The interceptor moves first, so it can meet the salvo in the very subpulse of its arrival. `reason` is 'struck-first', 'not-computed', 'unknown-input' or 'unsupported', for a ship that closes faster than the salvo flies: the salvo may turn round, which the search does not cover.
export const interception = ({ gapKm, salvoSpeed, interceptorSpeed, defenderVelocity, subpulse, limit = STEP_LIMIT }) => {
  const without = (reason, steps = 0) => ({ meets: null, reason, steps })

  if (!positive(gapKm) || !positive(salvoSpeed) || !positive(interceptorSpeed) || !known(defenderVelocity) || !positive(subpulse)) return without('unknown-input')
  if (-defenderVelocity > salvoSpeed) return without('unsupported')

  let salvo = 0
  let ship = gapKm
  let interceptor = gapKm

  for (let step = 1; step <= limit; step++) {
    ship += defenderVelocity * subpulse
    const meeting = interceptorAim({ interceptor, salvo, salvoSpeed, interceptorSpeed, subpulse })

    if (interceptorSpeed * subpulse >= Math.abs(meeting - interceptor)) return { meets: { second: step * subpulse, subpulse: step }, reason: null, steps: step }
    interceptor = moved(interceptor, meeting, interceptorSpeed * subpulse)
    const target = salvoAim({ salvo, ship, salvoSpeed, defenderVelocity, subpulse })

    if (salvoSpeed * subpulse >= Math.abs(target - salvo)) return without('struck-first', step)
    salvo = moved(salvo, target, salvoSpeed * subpulse)
  }

  return without('not-computed', limit)
}

// ---------- recharge ----------

const rechargeKnown = (recharge) => Boolean(recharge) && (notNegative(recharge.seconds) || (notNegative(recharge.power) && (recharge.power === 0 || notNegative(recharge.rate))))

// The share of a full charge one increment start gives. `recharge` is { power, rate }, the rate for each 5 seconds, or { seconds }, which goes first where both are known. A weapon that needs no power is charged at the next start.
const chargeShare = (recharge, length) => {
  if (notNegative(recharge.seconds)) return recharge.seconds <= length ? 1 : length / recharge.seconds

  return recharge.power === 0 ? 1 : (recharge.rate * length) / RECHARGE_SECONDS / recharge.power
}

// The increment starts between two firings: Infinity for a weapon that never recharges, null while its recharge is not known.
export const startsNeeded = ({ recharge, increment }) => {
  if (!rechargeKnown(recharge) || !positive(increment)) return null
  const share = chargeShare(recharge, increment)

  return share > 0 ? Math.max(1, Math.ceil(1 / share - TOLERANCE)) : Infinity
}

// Which of the moments (`seconds`, rising) one charged weapon fires at: a list of true and false. `incrementStarts` are { second, length }. A start at the very second of a firing comes after it.
export const firingMoments = ({ seconds, incrementStarts, recharge }) => {
  let charge = 1
  let next = 0

  return seconds.map((second) => {
    while (next < incrementStarts.length && incrementStarts[next].second < second) {
      charge += chargeShare(recharge, incrementStarts[next].length)
      next++
    }
    if (charge < 1 - TOLERANCE) return false
    charge = 0

    return true
  })
}

// ---------- opportunities ----------

const REACH_FIELDS = Object.freeze({ area: ['weaponKm', 'controlKm'], interceptor: ['minimumKm', 'controlKm', 'missileKm'], arrival: ['controlKm'], closeIn: [] })

const reachKnown = (mode, reach) => REACH_FIELDS[mode].every((field) => notNegative(reach?.[field]))

// Why a salvo `km` away is out of a weapon's reach, or null when it is in it. The arriving salvo is at the ship, in reach of any weapon.
const outOfReach = (mode, reach, km) => {
  if (mode === DEFENCE_MODES.closeIn) return null
  if (mode === DEFENCE_MODES.interceptor) return km < reach.minimumKm ? 'below-minimum-range' : km > reach.missileKm ? 'beyond-missile-range' : km > rangeKm(reach.controlKm) ? 'beyond-control-range' : null
  if (mode === DEFENCE_MODES.area && km > reach.weaponKm) return 'beyond-weapon-range'

  return Math.max(km, CHANCE_FLOOR_KM) >= reach.controlKm ? 'beyond-control-range' : null
}

const isArrival = (mode) => mode === DEFENCE_MODES.arrival || mode === DEFENCE_MODES.closeIn

// The moments the flight `flown` of `flight()` leaves one weapon, turret or launcher that is charged at the start.
// `reach` is { weaponKm, controlKm } for area defence, { controlKm } on arrival and { minimumKm, controlKm, missileKm } for an interceptor, whose control range is the one against this missile. `recharge` is not read on arrival, where there is one moment. `sensorDelay` are the seconds after detection a ship may not fire yet, contact before the start included.
// Returns { checks, passes, inReach, firings, lost, moments, reasons }. `checks` are looks that saw the salvo, `passes` the moments the mode is tested at, `inReach` those with a contact, the delay over and the salvo in reach, `firings` those the weapon is charged at. `lost` counts the other passes by reason. `moments` are { second, km, outcome }, the outcome 'fires' or that reason. A count that is not known is null, with the reason in `reasons`.
export const opportunities = ({ flown, mode, reach = null, recharge = null, sensorDelay = 0 }) => {
  if (!REACH_FIELDS[mode]) throw new TypeError(`Unknown defence mode: ${mode}`)
  const closeIn = mode === DEFENCE_MODES.closeIn

  if (['unknown-input', 'not-computed', 'non-arriving'].includes(flown.reason)) return { checks: null, passes: null, inReach: null, firings: null, lost: {}, moments: [], reasons: [flown.reason] }
  // On arrival the delay must have run out as the subpulse begins, at the last look before it.
  const tested = isArrival(mode) ? (flown.arrival ? [{ second: flown.arrival.second, km: 0, contact: flown.detectedAt !== null, delayOver: flown.arrival.lastLook }] : []) : flown.passes
  const counted = { checks: flown.checks, passes: tested.length }
  const none = flown.reason ? [flown.reason] : tested.length ? [] : ['arrives-before-pass']

  if (!reachKnown(mode, reach) || !notNegative(sensorDelay) || !(isArrival(mode) || rechargeKnown(recharge))) return { ...counted, inReach: null, firings: null, lost: {}, moments: tested.map(({ second, km }) => ({ second, km, outcome: null })), reasons: [...none, 'unknown-input'] }

  const outcomes = tested.map(({ second, km, contact, delayOver = second }) => {
    if (closeIn) return null
    if (!contact) return 'no-contact'
    if (delayOver - flown.detectedAt < sensorDelay) return 'sensor-delay'

    return outOfReach(mode, reach, km)
  })
  const open = tested.filter((_, index) => outcomes[index] === null)
  const fires = firingMoments({ seconds: open.map(({ second }) => second), incrementStarts: flown.incrementStarts, recharge: isArrival(mode) ? { power: 0 } : recharge })
  let place = 0
  const moments = tested.map(({ second, km }, index) => ({ second, km, outcome: outcomes[index] ?? (fires[place++] ? 'fires' : 'recharging') }))
  const lost = {}

  moments.forEach(({ outcome }) => {
    if (outcome !== 'fires') lost[outcome] = (lost[outcome] || 0) + 1
  })

  return { ...counted, inReach: open.length, firings: fires.filter(Boolean).length, lost, moments, reasons: [...none, ...Object.keys(lost)] }
}

// How many of the launches in `moments` (of `opportunities`) still meet the salvo before it strikes, as { inTime, reason }: null with the reason when one of them cannot be told. They share what the flight `flown` left of the steps.
export const launchesInTime = ({ flown, moments, salvoSpeed, defenderVelocity, interceptorSpeed, subpulse }) => {
  let left = STEP_LIMIT - flown.steps
  let inTime = 0

  for (const { km, outcome } of moments) {
    if (outcome === 'fires') {
      const { meets, reason, steps } = interception({ gapKm: km, salvoSpeed, interceptorSpeed, defenderVelocity, subpulse, limit: left })

      left -= steps
      if (!meets && reason !== 'struck-first') return { inTime: null, reason }
      if (meets) inTime++
    }
  }

  return { inTime, reason: null }
}

// ---------- bounds from the detection range alone ----------

// The least and the most points of a grid `spacing` apart in a window of `width`, by whether each end belongs to it.
const gridPoints = (width, spacing, lowIn, highIn) => {
  if (width < 0 || (width === 0 && !(lowIn && highIn))) return [0, 0]
  const steps = width / spacing

  if (lowIn && highIn) return [Math.floor(steps), Math.floor(steps) + 1]

  return lowIn || highIn ? [Math.floor(steps), Math.ceil(steps)] : [Math.ceil(steps) - 1, Math.ceil(steps)]
}

// What holds wherever beyond the detection range the salvo started: { subpulsesToArrival, trackedSeconds, passes, inReach, firings, lost, reason }, each figure [least, most]. `passes` are the moments the mode is tested at from detection on, and `lost` those of them without a firing by the reasons of `opportunities`, without the reasons that never hold. `subpulsesToArrival` are counted from detection, 0 for a salvo that strikes unseen, and `trackedSeconds` where it is seen, null where it never is. Every increment runs to its end, and the missile has fuel for the whole flight.
// No bounds are given for a ship that closes faster than the salvo flies ('bounds-not-proven'), where the salvo can turn round. `inReach`, `firings` and `lost` are null while reach or recharge is not known.
export const bounds = ({ detectionKm, salvoSpeed, defenderVelocity, increment, subpulse, mode, reach = null, recharge = null, sensorDelay = 0 }) => {
  if (!REACH_FIELDS[mode]) throw new TypeError(`Unknown defence mode: ${mode}`)
  const without = (reason) => ({ subpulsesToArrival: null, trackedSeconds: null, passes: null, inReach: null, firings: null, lost: null, reason })
  const speed = closure({ salvoSpeed, defenderVelocity })

  if (!speed || !notNegative(detectionKm) || !validPulse({ increment, subpulse }) || !notNegative(sensorDelay)) return without('unknown-input')
  if (!speed.arrives) return without('non-arriving')
  if (-defenderVelocity > salvoSpeed) return without('bounds-not-proven')

  const range = rangeKm(detectionKm)
  const perStep = speed.kmPerSecond * subpulse
  // A salvo aims ahead of a closing ship, so it arrives from this much further away than it flies.
  const ahead = Math.max(0, -defenderVelocity) * subpulse
  const least = range < perStep + ahead ? 0 : Math.floor((range - ahead) / perStep)
  const most = range <= ahead ? 0 : Math.max(1, Math.ceil((range - ahead) / perStep))
  const timing = { subpulsesToArrival: [least, most], trackedSeconds: most === 0 ? null : [Math.max(0, least - 1) * subpulse, (most - 1) * subpulse] }
  const delaySteps = Math.ceil(sensorDelay / subpulse)
  const closeIn = mode === DEFENCE_MODES.closeIn
  const needed = isArrival(mode) ? 1 : startsNeeded({ recharge, increment })

  if (!reachKnown(mode, reach)) return { ...timing, passes: null, inReach: null, firings: null, lost: null, reason: 'unknown-input' }

  let passes
  let inReach
  let zones

  if (isArrival(mode)) {
    const outcome = (subpulses) => (closeIn ? null : subpulses === 0 ? 'no-contact' : subpulses < 1 + delaySteps ? 'sensor-delay' : outOfReach(mode, reach, 0))
    const ends = [outcome(least), outcome(most)]
    const span = (test) => ends.map((entry) => (test(entry) ? 1 : 0)).sort()

    passes = [1, 1]
    inReach = span((entry) => entry === null)
    zones = [...new Set(ends)].filter(Boolean).map((reason) => [reason, span((entry) => entry === reason)])
  } else {
    const seenFrom = range - perStep * delaySteps
    const interceptor = mode === DEFENCE_MODES.interceptor
    const control = interceptor ? rangeKm(reach.controlKm) : reach.controlKm <= CHANCE_FLOOR_KM ? 0 : reach.controlKm
    const weapon = interceptor ? reach.missileKm : reach.weaponKm
    const spacing = speed.kmPerSecond * increment
    // The passes between two distances, each with whether it belongs to the stretch. A salvo no further than `ahead` has struck.
    const between = (low, lowIn, high, highIn) => gridPoints(high - Math.max(low, ahead), spacing, lowIn && low > ahead, highIn)
    // From detection inwards, in the order `outOfReach` tells the reasons.
    const near = interceptor ? reach.minimumKm : 0
    const held = Math.min(weapon, seenFrom)
    const far = Math.min(held, control)
    const controlIn = interceptor || control > far

    passes = between(0, false, range, true)
    inReach = between(near, interceptor, far, controlIn)
    zones = [
      ['sensor-delay', between(seenFrom, false, range, true)],
      [interceptor ? 'beyond-missile-range' : 'beyond-weapon-range', between(Math.max(weapon, near), interceptor && weapon < near, seenFrom, true)],
      ['beyond-control-range', between(Math.max(control, near), interceptor ? control < near : true, held, true)],
      ['below-minimum-range', interceptor ? between(0, false, Math.min(near, seenFrom), near > seenFrom) : [0, 0]],
    ]
  }

  if (needed === null) return { ...timing, passes, inReach, firings: null, lost: null, reason: 'unknown-input' }
  const firings = inReach.map((count) => (count === 0 ? 0 : Math.max(1, Math.ceil(count / needed))))
  const lost = Object.fromEntries([...zones, ['recharging', inReach.map((count, index) => count - firings[index])]].filter(([, [, longest]]) => longest > 0))

  return { ...timing, passes, inReach, firings, lost, reason: null }
}

// ---------- the scenario and the sweep ----------

// A scenario worked out: { detection, closure, lead, bounds, flight, opportunities, inTime, firings }.
// The detection distance is that of `sensor` against `missileMsp`, or the entered `detectionKm` without a sensor. `missileControl`, the missile fire control of an interceptor, gives the control range in the same way. The other inputs are those of `flight`, `opportunities` and `bounds`; the flight, the counts from it and `inTime` are null without a `startKm`. `inTime` is that of `launchesInTime`, for an interceptor alone. `firings` is a provenance result: the count from the start, or that of the bounds where the least is the most. It is null where there is no single count; a range stands in `bounds` alone.
export const leadTimePlan = ({ sensor = null, missileControl = null, missileMsp = null, detectionKm = null, startKm = null, interceptorSpeed = null, ...scenario }) => {
  const { salvoSpeed, defenderVelocity, mode, increment, subpulse, endurance = null } = scenario
  const detection = sensor ? missileDetection({ sensor, missileMsp }) : enteredDetection(detectionKm)
  const control = missileControl && mode === DEFENCE_MODES.interceptor ? missileDetection({ sensor: missileControl, missileMsp }) : null
  const inputs = { ...scenario, detectionKm: detection.value, reach: control ? { ...scenario.reach, controlKm: control.value } : scenario.reach }
  const range = bounds(inputs)
  const flown = startKm === null ? null : flight({ ...inputs, startKm })
  const counts = flown && opportunities({ ...inputs, flown })
  const inTime = counts && mode === DEFENCE_MODES.interceptor && counts.firings !== null ? launchesInTime({ flown, moments: counts.moments, salvoSpeed, defenderVelocity, interceptorSpeed, subpulse }) : null
  const [least, most] = range.firings || [null, null]
  const count = counts ? counts.firings : least === most ? least : null
  // The bounds do not know how far the missile has flown, so an endurance entered counts for a flight alone.
  const assumptions = [`Every increment has ${increment} seconds`, ...(increment > SHORTEST_INCREMENT ? ['No event cuts an increment short'] : []), ...(counts && endurance !== null ? [] : [FUELLED])]
  const firings = count === null ? null : combine({ rule: LEAD_TIME_RULES.opportunities, parts: { 'detection distance': detection, ...(control ? { 'missile control range': control } : {}) }, compute: () => count, assumptions })

  return { detection, closure: closure({ salvoSpeed, defenderVelocity }), lead: leadTime({ detection, salvoSpeed, defenderVelocity }), bounds: range, flight: flown, opportunities: counts, inTime, firings }
}

const SWEPT = Object.freeze({
  salvoSpeed: (value) => ({ salvoSpeed: value }),
  detectionKm: (value) => ({ detectionKm: value, sensor: null }),
  missileMsp: (value) => ({ missileMsp: value }),
  defenderAway: (value) => ({ defenderVelocity: value }),
  defenderClosing: (value) => ({ defenderVelocity: -value }),
})

// One input tried at every value of a sweep domain (sweep-domain.js), the others held: { points, reason }, each point { value, plan }. The plans are those from the detection range alone, so a sweep steps no flight and takes no start. `input` is a key of SWEPT; a domain has no negative figures, so the ship's speed away from the salvo and towards it are two inputs. No points for a domain with a problem or more than SWEEP_POINT_LIMIT values, nor for the missile's size without the sensor, and for an interceptor the missile fire control, that it changes the range of.
export const leadTimeSweep = ({ input, domain, ...scenario }) => {
  if (!SWEPT[input]) throw new TypeError(`Unknown sweep input: ${input}`)
  if (!domain.ok) return { points: [], reason: 'invalid-domain' }
  if (domain.count > SWEEP_POINT_LIMIT) return { points: [], reason: 'too-many-points' }
  if (input === 'missileMsp' && !(scenario.sensor && (scenario.missileControl || scenario.mode !== DEFENCE_MODES.interceptor))) return { points: [], reason: 'unknown-input' }

  return { points: domain.toArray().map((value) => ({ value, plan: leadTimePlan({ ...scenario, ...SWEPT[input](value), startKm: null }) })), reason: null }
}
