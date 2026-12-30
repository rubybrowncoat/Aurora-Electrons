// What the Lead time mode of the Sensor Planner takes and shows: the typed inputs read into a scenario of utilities/pd-lead-time.js, and its results as rows, table lines and chart series. A figure that is not known says why and never reads as 0, and a least and a most stay a range.

import { rangeFigure, rangeText } from './math'
import { entered } from './missile-hit'
import { DEFENCE_MODES, LEAD_TIME_RULES, PHASES, SWEEP_POINT_LIMIT, automaticPulse, leadTimePlan, leadTimeSweep, trackingBonus } from './pd-lead-time'
import { isAvailable, ofRule } from './provenance'
import { describeSweep, sweepDomain } from './sweep-domain'
import { markHypothetical } from './tech-scenarios'

export const DEFENCES = Object.freeze([
  Object.freeze({ value: DEFENCE_MODES.arrival, text: 'Point defence on arrival' }),
  Object.freeze({ value: DEFENCE_MODES.area, text: 'Area defence' }),
  Object.freeze({ value: DEFENCE_MODES.interceptor, text: 'Interceptor missiles' }),
  Object.freeze({ value: DEFENCE_MODES.closeIn, text: 'CIWS' }),
])
export const DETECTIONS = Object.freeze({ sensor: 'sensor', distance: 'distance' })
export const COURSES = Object.freeze({ away: 'away', closing: 'closing' })

// The typed inputs: what each is called, its unit, whether 0 is a figure, and what a blank one stands for (an input without `blank` is then not known). `defences` are those that read it, all of them without the list.
const field = (label, suffix, hint, extra = {}) => Object.freeze({ label, suffix, hint, zero: false, defences: null, ...extra })
const { arrival, area, interceptor } = DEFENCE_MODES

export const LEAD_FIELDS = Object.freeze({
  salvoSpeed: field('Salvo speed', 'km/s', 'Speed of the salvo in km/s, blank when unknown'),
  missileMsp: field('Missile size', 'MSP', 'Size of one missile in MSP, blank when unknown'),
  detectionKm: field('Detection distance', 'km', 'Distance the salvo is seen at in km, blank when unknown', { zero: true }),
  shipSpeed: field('Ship speed', 'km/s', 'Speed of the defending ship in km/s, 0 at rest, blank when unknown', { zero: true }),
  weaponKm: field('Weapon range', 'km', 'Range of the weapon in km, blank when unknown', { defences: [area] }),
  controlKm: field('Fire control range', 'km', 'Range of the beam fire control in km, blank when unknown', { defences: [area, arrival] }),
  interceptorSpeed: field('Interceptor speed', 'km/s', 'Speed of the interceptor in km/s, blank when unknown', { defences: [interceptor] }),
  missileKm: field('Interceptor range', 'km', 'Range of the interceptor in km, blank when unknown', { defences: [interceptor] }),
  minimumKm: field('Minimum range', 'km', 'Minimum firing range set on the fire control in km, 0 for none', { zero: true, defences: [interceptor] }),
  recharge: field('Recharge time', 's', 'Seconds the weapon needs between two firings, 0 for none, blank when unknown', { zero: true, defences: [area, interceptor] }),
  increment: field('Increment', 's', 'Length of the increments the game runs in seconds, 5 to 120'),
  sensorDelay: field('Sensor delay', 's', 'Seconds after detection the ship may not fire yet, 0 for none', { zero: true }),
  startKm: field('Start distance', 'km', 'Distance the salvo starts at in km, blank when not stated', { blank: 'Not stated' }),
  trackedBefore: field('Contact so far', 's', 'Seconds of contact the race already has with the salvo', { zero: true }),
  endurance: field('Flight time left', 's', 'Seconds of fuel the missile has left, blank for enough', { zero: true, blank: 'Enough' }),
})

const known = (value) => value !== null

// Power to fill at no rate.
const NEVER_RECHARGES = Object.freeze({ power: 1, rate: 0 })

// The game cuts an increment above 120 s to the first arrival of a missile, so none is worked out.
const INCREMENTS = Object.freeze([5, 120])

// A typed input as { value, runs, problem, note }: the number, or null with the problem in words where what is typed is no figure of the field. `runs` is the figure the game takes for it, which only differs for an increment that is no whole number of subpulses, with a `note` then.
export const readLeadField = (key, typed) => {
  const { zero } = LEAD_FIELDS[key]
  const value = entered(typed)
  const refused = (problem) => ({ value: null, runs: null, problem, note: '' })

  if (String(typed).trim() === '') return refused('')
  if (key === 'increment') {
    const [least, most] = INCREMENTS

    if (value === null || value < least || value > most) return refused(`Enter ${least} to ${most}`)
    // The setting for subpulses of a second changes the steps, not the length.
    const { increment } = automaticPulse({ increment: value, oneSecondSubpulses: false })

    return { value, runs: increment, problem: '', note: increment === value ? '' : `Runs as ${increment} s` }
  }
  if (value === null || value < 0 || (value === 0 && !zero)) return refused(zero ? 'Enter 0 or more' : 'Enter a number above 0')

  return { value, runs: value, problem: '', note: '' }
}

// A distance in words: millions of km as the other modes tell it, and km where it is so short that this would hide it.
export const distanceText = (km, count) => (km < 10000 ? `${count(km)} km` : `${count(km / 1e6, 3)} million km`)

// What the figure of a field of LEAD_FIELDS reads as beside its label.
export const fieldText = (key, value, count) => (LEAD_FIELDS[key].suffix === 'km' ? distanceText(value, count) : `${count(value, 2)} ${LEAD_FIELDS[key].suffix}`)

// The scenario of the typed `inputs` with the picked `sensor` and `missileControl` (rows of `ownedActiveSensors`, or null): { scenario, trackingLimit, missingLead, missingCount }. `missingLead` are the keys of what the lead time still needs and `missingCount` of what the count needs beside it. `oneSecondSubpulses` is the game's setting, null while it is not known. `trackingLimit` are the seconds of contact that still earn the race a bonus, 0 without the technology and null while not known, and `trackingAssumption` the hypothetical level they come from, in words. `inputs.noRecharge` is a weapon that fires once and never recharges.
export const leadScenario = ({ inputs, sensor, missileControl, oneSecondSubpulses, trackingLimit, trackingAssumption = '' }) => {
  const figures = Object.fromEntries(Object.keys(LEAD_FIELDS).map((key) => [key, readLeadField(key, inputs[key]).value]))
  const { defence } = inputs
  const bySensor = inputs.detection === DETECTIONS.sensor
  const pulse = automaticPulse({ increment: figures.increment, oneSecondSubpulses })
  const need = (test, key) => (test ? [] : [key])
  const typedFor = (key) => (LEAD_FIELDS[key].defences || []).includes(defence)
  const missingLead = [
    ...need(known(figures.salvoSpeed), 'salvoSpeed'),
    ...(bySensor ? [...need(sensor, 'sensor'), ...need(known(figures.missileMsp), 'missileMsp')] : need(known(figures.detectionKm), 'detectionKm')),
    ...need(known(figures.shipSpeed), 'shipSpeed'),
  ]
  const missingCount = [
    ...['weaponKm', 'controlKm', 'interceptorSpeed', 'missileKm', 'minimumKm', 'recharge'].filter((key) => typedFor(key) && !known(figures[key]) && !(key === 'recharge' && inputs.noRecharge)),
    ...(defence === interceptor ? [...need(missileControl, 'control'), ...(bySensor ? [] : need(known(figures.missileMsp), 'missileMsp'))] : []),
    ...['increment', 'sensorDelay'].filter((key) => !known(figures[key])),
  ]
  const inFlight = inputs.phase === PHASES.inFlight

  return {
    scenario: {
      sensor: bySensor ? sensor : null,
      missileControl: defence === interceptor ? missileControl : null,
      missileMsp: figures.missileMsp,
      detectionKm: bySensor ? null : figures.detectionKm,
      salvoSpeed: figures.salvoSpeed,
      defenderVelocity: known(figures.shipSpeed) ? (inputs.course === COURSES.closing ? -figures.shipSpeed : figures.shipSpeed) : null,
      mode: defence,
      reach: defence === interceptor ? { minimumKm: figures.minimumKm, missileKm: figures.missileKm, controlKm: null } : { weaponKm: figures.weaponKm, controlKm: figures.controlKm },
      recharge: inputs.noRecharge ? NEVER_RECHARGES : known(figures.recharge) ? { seconds: figures.recharge } : null,
      interceptorSpeed: figures.interceptorSpeed,
      sensorDelay: figures.sensorDelay,
      increment: pulse ? pulse.increment : null,
      subpulse: pulse ? pulse.subpulse : null,
      startKm: figures.startKm,
      phase: inFlight ? PHASES.inFlight : PHASES.launched,
      trackedBefore: inFlight ? figures.trackedBefore : 0,
      endurance: figures.endurance,
    },
    trackingLimit,
    trackingAssumption,
    missingLead,
    missingCount: [...missingCount, ...(known(figures.startKm) && inFlight ? need(known(figures.trackedBefore), 'trackedBefore') : []), ...(oneSecondSubpulses === null ? ['gameSetting'] : [])],
  }
}

export const planOf = ({ scenario }) => leadTimePlan(scenario)

const OUTCOMES = Object.freeze({
  fires: 'Can fire',
  'no-contact': 'Not seen yet',
  'sensor-delay': 'Sensor delay',
  'beyond-weapon-range': 'Beyond weapon range',
  'beyond-control-range': 'Beyond fire control range',
  'beyond-missile-range': 'Beyond interceptor range',
  'below-minimum-range': 'Inside minimum range',
  recharging: 'Recharging',
})

// What came of a moment, in words for the defence and the recharge of the scenario.
export const outcomeText = (outcome, { mode, recharge } = {}) => {
  if (outcome === 'fires' && mode === interceptor) return 'Can launch'

  return outcome === 'recharging' && recharge === NEVER_RECHARGES ? 'Already fired' : OUTCOMES[outcome]
}

const NOT_KNOWN = 'Not known'

// From here on a lead time is told in minutes and hours as well.
const LONG_SECONDS = 120
const PICKED = Object.freeze({ sensor: 'Sensor', control: 'Missile fire control', gameSetting: 'the game\'s setting for subpulses of a second, which the save does not hold' })

// The inputs still missing, in words.
export const needs = (keys) => `Needs: ${keys.map((key) => PICKED[key] || LEAD_FIELDS[key].label).join(', ')}.`

const REASONS = Object.freeze({
  'non-arriving': 'The salvo never arrives: the ship flies away as fast as it or faster.',
  'bounds-not-proven': 'The ship closes faster than the salvo flies, so a count needs a start distance.',
  'not-computed': 'The flight takes too many steps to work out. A longer increment takes fewer.',
  endurance: 'The missile runs out of fuel before it arrives.',
  unsupported: 'Not known on this course: the ship closes faster than the salvo flies.',
  'arrives-before-pass': 'The salvo arrives before the end of an increment, when this weapon could fire.',
})
const UNSEEN = 'The salvo arrives before the sensor sees it.'
const MAY_BE_UNSEEN = 'The salvo can arrive before the sensor sees it.'

const spanOf = ([least, most], format, unit = '') => rangeText(least, most, { format: (value) => rangeFigure(format(value), { unit }) })

// The seconds the salvo is tracked for by the time it arrives, as [least, most], or null.
const trackedOf = (plan) => (plan.flight ? (known(plan.flight.trackedAtArrival) ? [plan.flight.trackedAtArrival, plan.flight.trackedAtArrival] : null) : plan.bounds.trackedSeconds)

// Why the count of a plan is not there or is what it is, by its code: null for a plain one.
export const countReason = (plan) => (plan.opportunities ? plan.flight.reason || (plan.opportunities.reasons.includes('arrives-before-pass') ? 'arrives-before-pass' : null) : plan.bounds.reason)

// Whether the salvo strikes without being seen: 'always', 'maybe' or null.
const unseenOf = (plan) => {
  if (plan.opportunities) return plan.flight.arrival && plan.flight.detectedAt === null ? 'always' : null
  if (!plan.bounds.subpulsesToArrival) return null
  const [least, most] = plan.bounds.subpulsesToArrival

  return most === 0 ? 'always' : least === 0 ? 'maybe' : null
}

// Why the least count from the detection distance alone (`bounds`) is 0, in words for the scenario; empty where it is more.
const zeroNote = (plan, scenario) => {
  const { firings, passes, lost } = plan.bounds

  if (!firings || firings[0] > 0) return ''
  const unseen = unseenOf(plan)

  const reasons = Object.keys(lost).map((reason) => outcomeText(reason, scenario).toLowerCase()).join(', ')

  if (unseen === 'always') return UNSEEN
  if (firings[1] === 0 && reasons) return `At no moment: ${reasons}.`
  if (unseen) return MAY_BE_UNSEEN
  if (scenario.mode === arrival) return `Can be lost to: ${reasons}.`

  return passes[0] === 0 ? 'The salvo can arrive before the end of an increment, when this weapon could fire.' : 'An increment does not always end while the salvo is in reach.'
}

// The answers of a scenario as rows: { key, label, text, state, result, rule, note }. `state` is 'known', 'range', 'none' for a salvo that never arrives or is never seen, or 'unknown'. `result` is the provenance result of a plain figure and `rule` the rule of a range. `count(value, decimals)` writes a number and `span` a number of seconds.
export const answerRows = ({ plan, missingLead, missingCount, trackingLimit, trackingAssumption = '', scenario }, { count, span: spanText }) => {
  const never = plan.lead.reason === 'non-arriving'
  const isInterceptor = scenario.mode === DEFENCE_MODES.interceptor
  const row = (key, label, text, state, extra = {}) => ({ key, label, text, state, result: null, rule: '', note: '', ...extra })
  const range = (span, unit = '') => ({ text: spanOf(span, (value) => count(value), unit), state: span[0] === span[1] ? 'known' : 'range' })
  const { firings } = plan
  const reason = countReason(plan)
  const bounded = plan.opportunities ? null : plan.bounds.firings
  const unseen = unseenOf(plan)
  // The time that applies stands first: that from the start where the salvo starts inside the detection distance.
  const inside = scenario.startKm !== null && isAvailable(plan.detection) && scenario.startKm < plan.detection.value
  const tracked = trackedOf(plan)
  const missing = [...missingLead, ...missingCount]
  const why = missing.length ? needs(missing) : REASONS[reason] || ''
  const seenNote = unseen === 'always' ? UNSEEN : unseen ? MAY_BE_UNSEEN : ''
  const zero = plan.opportunities ? '' : zeroNote(plan, scenario)
  const times = (span) => (span.every((value) => value === 1) ? ' time' : ' times')
  const countRow = () => {
    const label = isInterceptor ? 'One launcher can launch' : 'One weapon can fire'

    if (missing.length) return row('firings', label, NOT_KNOWN, 'unknown', { note: why })
    if (firings) return row('firings', label, `${count(firings.value)}${times([firings.value, firings.value])}`, 'known', { result: firings, note: why || zero || seenNote })
    if (bounded) return row('firings', label, range(bounded, times(bounded)).text, 'range', { rule: LEAD_TIME_RULES.opportunities, note: `${zero || seenNote || 'It depends on where in an increment the salvo is seen.'} A start distance gives one count.` })
    if (never || reason === 'non-arriving') return row('firings', label, 'No arrival', 'none', { note: REASONS['non-arriving'] })

    return row('firings', label, NOT_KNOWN, 'unknown', { note: why })
  }
  const inTime = () => {
    // The rule that follows an interceptor knows no fuel, so a salvo that ran dry has none.
    if (!plan.inTime || !plan.flight.arrival) return []
    const { inTime: value, reason: open } = plan.inTime

    return [value === null ? row('in-time', 'Launches that meet the salvo in time', NOT_KNOWN, 'unknown', { note: REASONS[open] || '' }) : row('in-time', 'Launches that meet the salvo in time', count(value), 'known', { rule: LEAD_TIME_RULES.opportunities })]
  }
  const trackedRows = () => {
    const label = 'Tracked before arrival'

    if (never) return [row('tracked', label, 'No arrival', 'none')]
    if (unseen === 'always') return [row('tracked', label, 'Not seen', 'none')]
    if (!tracked) return [row('tracked', label, NOT_KNOWN, 'unknown')]
    const seconds = unseen ? row('tracked', label, `${range(tracked, ' s').text} or not seen`, 'range', { rule: LEAD_TIME_RULES.opportunities, note: MAY_BE_UNSEEN }) : row('tracked', label, range(tracked, ' s').text, tracked[0] === tracked[1] ? 'known' : 'range', { rule: LEAD_TIME_RULES.opportunities })

    // The bonus goes to beam fire controls and ground weapons, not to missiles or CIWS.
    if (isInterceptor || scenario.mode === DEFENCE_MODES.closeIn) return [seconds]
    const share = tracked.map((value) => trackingBonus({ trackedSeconds: value, limitSeconds: trackingLimit }))
    const known100 = share.every((value) => value !== null)
    const limitNote = trackingLimit === null ? 'The race\'s tracking time is not known.' : trackingLimit === 0 ? 'The race has no technology for the bonus.' : trackingAssumption ? `${trackingAssumption}. It counts up to ${count(trackingLimit)} s.` : `The race tracks for up to ${count(trackingLimit)} s.`

    const bonusMark = known100 && trackingAssumption && share[0] === share[1] ? { result: markHypothetical(ofRule({ rule: LEAD_TIME_RULES.opportunities, value: share[0], units: '', inputs: { present: ['the seconds of contact'] } }), [trackingAssumption]) } : { rule: known100 ? LEAD_TIME_RULES.opportunities : '' }

    return [
      seconds,
      row('bonus', 'Tracking speed bonus on arrival', known100 ? spanOf(share.map((value) => value * 100), (value) => count(value, 1), '%') : NOT_KNOWN, known100 ? (share[0] === share[1] ? 'known' : 'range') : 'unknown', { ...bonusMark, note: limitNote }),
    ]
  }

  const arrival = plan.flight && plan.flight.arrival ? [row('arrival', 'Arrives after the start', `${count(plan.flight.arrival.second)} s`, 'known', { rule: LEAD_TIME_RULES.leadTime, note: [unseen ? '' : `Seen ${plan.flight.detectedAt > 0 ? `after ${count(plan.flight.detectedAt)} s` : 'from the start'}.`, scenario.trackedBefore > 0 && !inside && scenario.startKm > plan.detection.value ? 'The contact so far is left out, as the salvo starts beyond the detection distance.' : ''].filter(Boolean).join(' ') })] : []

  return [
    countRow(),
    ...inTime(),
    ...(inside ? arrival : []),
    isAvailable(plan.detection) ? row('detection', 'Seen at', distanceText(plan.detection.value, count), 'known', { result: plan.detection }) : row('detection', 'Seen at', NOT_KNOWN, 'unknown'),
    never ? row('lead', 'Lead time', 'No arrival', 'none', { note: REASONS['non-arriving'] }) : isAvailable(plan.lead.seconds) ? row('lead', 'Lead time', `${count(plan.lead.seconds.value, 1)} s`, 'known', { result: plan.lead.seconds, note: inside ? 'From the distance above. The salvo starts inside it.' : plan.lead.seconds.value >= LONG_SECONDS ? `${spanText(Math.round(plan.lead.seconds.value))}.` : '' }) : row('lead', 'Lead time', NOT_KNOWN, 'unknown', { note: missingLead.length ? needs(missingLead) : '' }),
    ...(inside ? [] : arrival),
    ...trackedRows(),
  ]
}

// The moments the weapon is tested at in a flight from a stated start: { key, second, km, tracked, outcome, text }, empty without one. `outcome` is null while what the weapon reaches is not known. The words are those of `scenario`.
export const passRows = (plan, scenario) => {
  if (!plan.opportunities) return []
  const contact = new Map(plan.flight.passes.map(({ second, contact: seen, trackedSeconds }) => [second, seen ? trackedSeconds : null]))

  return plan.opportunities.moments.map(({ second, km, outcome }) => ({ key: second, second, km, tracked: plan.flight.arrival && plan.flight.arrival.second === second ? plan.flight.trackedAtArrival : contact.get(second) ?? null, outcome, text: outcome ? outcomeText(outcome, scenario) : NOT_KNOWN }))
}

// The moments of a scenario by what comes of each, as [{ outcome, span, text }], the firings first and `span` [least, most]: those of the flight, or without a start distance those from detection to arrival. Empty while a count is not known.
export const passCounts = (plan, scenario) => {
  const { opportunities, bounds } = plan
  const spans = opportunities ? { firings: opportunities.firings, lost: opportunities.lost } : bounds
  const spanned = (value) => (Array.isArray(value) ? value : [value, value])

  if (!spans.firings && spans.firings !== 0) return []

  return [['fires', spans.firings], ...Object.entries(spans.lost)].map(([outcome, value]) => ({ outcome, span: spanned(value), text: outcomeText(outcome, scenario) }))
}

// How many moments `passCounts` is about, as [least, most], or null: the least and the most of its parts do not add up by themselves.
export const passTotal = ({ opportunities, bounds }) => (opportunities ? opportunities.passes !== null && [opportunities.passes, opportunities.passes] : bounds.passes) || null

// ---------- the sweep ----------

// What a sweep can run over: the unit of its axis, the kind of sweep-domain.js that reads it, and the range tried until another is typed. A distance and a speed are whole numbers.
export const LEAD_SWEEPS = Object.freeze({
  salvoSpeed: Object.freeze({ label: 'Salvo speed', unit: 'km/s', kind: 'count', range: Object.freeze({ min: '10000', max: '60000', step: '2500' }) }),
  detectionKm: Object.freeze({ label: 'Detection distance', unit: 'km', kind: 'count', range: Object.freeze({ min: '100000', max: '3000000', step: '100000' }) }),
  missileMsp: Object.freeze({ label: 'Missile size', unit: 'MSP', kind: 'sizeMSP', range: Object.freeze({ min: '1', max: '24', step: '1' }) }),
  defenderAway: Object.freeze({ label: 'Ship speed, away', unit: 'km/s', kind: 'count', range: Object.freeze({ min: '0', max: '20000', step: '1000' }) }),
  defenderClosing: Object.freeze({ label: 'Ship speed, closing', unit: 'km/s', kind: 'count', range: Object.freeze({ min: '0', max: '20000', step: '1000' }) }),
})

// The inputs a sweep gives itself and so does not wait for.
const GIVEN = Object.freeze({ salvoSpeed: ['salvoSpeed'], detectionKm: ['detectionKm', 'sensor', 'missileMsp'], missileMsp: ['missileMsp'], defenderAway: ['shipSpeed'], defenderClosing: ['shipSpeed'] })

// One input tried over a range, the rest as in the scenario: { ok, errors, problem, missing, missingCount, text, notes, rows }. Each row is { key, value, detection, lead, firings, reason, note }: `firings` is [least, most], `reason` the code of a figure that is not there and `note` why the least is 0. `missing` are the inputs the lead time still needs; without them, or with a range that cannot run, there are no rows. `missingCount` are those the count needs beside them.
export const sweepRows = ({ input, range, read, count }) => {
  const { kind, unit } = LEAD_SWEEPS[input]
  const domain = sweepDomain({ kind, min: range.min, max: range.max, step: range.step })
  const without = (problem, waits = []) => ({ ok: false, errors: domain.errors, problem, missing: waits, missingCount: [], text: '', notes: [], rows: [] })

  if (!domain.ok) return without(domain.errors.domain || '')
  // A missile's size changes nothing about a detection distance that is typed.
  if (input === 'missileMsp' && !read.scenario.sensor) return without('The missile size is tried against a sensor. Pick one under Detected by.')
  // Tried against an interceptor, a missile's size changes what the fire control reaches as well.
  const missing = [...read.missingLead.filter((key) => !GIVEN[input].includes(key)), ...(input === 'missileMsp' ? read.missingCount.filter((key) => key === 'control') : [])]

  if (missing.length) return without(needs(missing), missing)
  if (domain.count > SWEEP_POINT_LIMIT) return without(`The range has ${count(domain.count)} values, and at most ${count(SWEEP_POINT_LIMIT)} are tried. A larger step gives fewer.`)
  // A distance tried in place of the sensor's leaves the missile's size to the fire control of an interceptor.
  const missingCount = [...read.missingCount, ...(input === 'detectionKm' && read.scenario.mode === interceptor && read.missingLead.includes('missileMsp') ? ['missileMsp'] : [])]
  const { points } = leadTimeSweep({ ...read.scenario, input, domain })
  const preview = describeSweep(domain, { format: (value) => count(value, 3) })

  return {
    ok: true,
    errors: domain.errors,
    problem: '',
    missing: [],
    missingCount,
    text: `${LEAD_SWEEPS[input].label}${kind === 'count' ? ` in ${unit}` : ''}: ${preview.text}`,
    notes: preview.notes,
    rows: points.map(({ value, plan }) => ({ key: value, value, detection: plan.detection, lead: plan.lead.seconds, firings: missingCount.length ? null : plan.bounds.firings, reason: plan.lead.reason || (missingCount.length ? 'unknown-input' : plan.bounds.reason), note: missingCount.length ? '' : zeroNote(plan, read.scenario) })),
  }
}

// What a sweep of `input` rests on, from the chips of the scenario (`basis`, { key, text, missing }): the input tried is named as varied, and what a sweep does not read is left out.
export const sweepBasis = (basis, input) => {
  const given = GIVEN[input]
  const needsSize = basis.some(({ key }) => key === 'control')
  const varied = { key: input, text: `${LEAD_SWEEPS[input].label} varied`, missing: false }
  const place = basis.findIndex(({ key }) => given[0] === key || (input === 'detectionKm' && key === 'sensor'))
  const dropped = ['startKm', ...given.filter((key) => key !== 'missileMsp' || input === 'missileMsp' || !needsSize)]

  return basis.flatMap((chip, index) => (index === place ? [varied] : dropped.includes(chip.key) ? [] : [chip]))
}

export const sweepReason = (code) => (code === 'unknown-input' ? NOT_KNOWN : REASONS[code] || '')

export const firingsText = (firings, count) => (firings ? spanOf(firings, (value) => count(value)) : null)
