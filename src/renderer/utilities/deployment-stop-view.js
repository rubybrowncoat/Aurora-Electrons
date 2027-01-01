// What the Deployment Planner draws of the stops of a mission, and how the player arranges them. Nothing about the mission is worked out here: the figures are those of the evaluation as the page tells it (`withDoubt` of deployment-view.js), and one that is not known keeps its reason.
//
// The stops are one list, those on the way out first and those after the destination behind them, which is the order they are flown in.

import { haltOf, isMost, isPlanned, nameList, sentence } from './deployment-view'
import { isAvailable, sumResults, valueOrNull } from './provenance'

export const ORDERS = Object.freeze([
  Object.freeze({ key: 'refuel', text: 'Refuel' }),
  Object.freeze({ key: 'resupply', text: 'Resupply' }),
  Object.freeze({ key: 'overhaul', text: 'Overhaul' }),
])
const ORDER_TEXT = Object.freeze({ ...Object.fromEntries(ORDERS.map(({ key, text }) => [key, text])) })

// ---- Arranging ---------------------------------------------------------------------------------------------------------

const outOf = (stops) => stops.filter(({ phase }) => phase === 'out').length

// The stops with one more, the last before the destination, or the first after the arrival when it is at the destination itself.
export const withStop = (stops, place, destination) => {
  const at = outOf(stops)

  return [...stops.slice(0, at), { place, phase: place === destination ? 'back' : 'out', orders: ['refuel'], days: null, rest: false }, ...stops.slice(at)]
}

// The stops for a mission that goes to `to` and no more to `from`, without the stay at the old destination. A stop there on the way, or later on the way back, is kept.
export const withDestination = (stops, from, to) => {
  const at = outOf(stops)

  return from !== to && stops[at] && stops[at].place === from ? stops.filter((_stop, index) => index !== at) : stops
}

// Whether nothing tells how long the fleet stays: no order, no days and no rest.
export const isOpenStay = ({ orders, days, rest }) => !orders.length && days === null && !rest

// The stops with the one at `index` one step earlier or later (`step` -1 or 1). The destination counts as a step, so a stop passes from the way out to the way back.
export const withMoved = (stops, index, step) => {
  const at = outOf(stops)
  const stop = stops[index]

  if (step > 0 ? stop.phase === 'out' && index === at - 1 : stop.phase === 'back' && index === at) return stops.map((item, place) => (place === index ? { ...item, phase: step > 0 ? 'back' : 'out' } : item))
  const moved = [...stops]

  moved.splice(index + step, 0, moved.splice(index, 1)[0])

  return moved
}

export const canMove = (stops, index, step) => (step < 0 ? index > 0 || stops[index].phase === 'back' : index < stops.length - 1 || stops[index].phase === 'out')

// ---- Figures -----------------------------------------------------------------------------------------------------------

// The highest figure of the ships, or the first that is not known, because it could be higher.
const highest = (results) => results.find((result) => !isAvailable(result)) || results.reduce((top, result) => (!top || result.value > top.value ? result : top), null)

// Whether nothing tells that the transfer of an order is done when the fleet leaves.
const isOpenEnded = (services, order) => services.some(({ key, permission, bound }) => key === order && permission === 'allowed' && bound === 'at-least')

const isLimited = ({ budgets }) => budgets.deployment.state !== 'unlimited'

// The fuel, supplies, clocks and deployment of the fleet before and after the stop `index`: [{ key, label, digits, before, after, taken, left, most }]. `taken` and `left` are null where the stop gives none of it. `most` says which of `before`, `after` and `taken` are only the most they can be, and `least` whether `left` is the least.
const stockRows = (evaluation, index, { services, arrival, departure }) => {
  const { ships } = evaluation
  const at = ships.map((ship) => ({ ship, ...ship.stops[index] }))
  const total = (rule, units, read) => sumResults({ rule, units, results: at.map(read) })
  const leftOf = (key) => services.find((service) => service.key === key)?.left || null
  const stock = (key, label, digits, order, rules, units) => ({
    key,
    label,
    digits,
    before: total(rules[0], units, (row) => row[key].arrival),
    after: total(rules[0], units, (row) => row[key].departure),
    taken: services.some((service) => service.key === order) ? total(rules[1], units, (row) => row[key].received) : null,
    left: leftOf(order),
    most: { before: isMost(evaluation, key, valueOrNull(arrival)), after: isMost(evaluation, key, valueOrNull(departure)), taken: isOpenEnded(services, order) },
    least: isOpenEnded(services, order),
  })
  const crewed = at.filter(({ ship }) => isLimited(ship))

  return [
    stock('fuel', 'Fuel (L)', 0, 'refuel', ['deployment.fuel', 'deployment.received'], 'L'),
    stock('supplies', 'Supplies (MSP)', 1, 'resupply', ['deployment.supplies', 'deployment.supplied'], 'MSP'),
    { key: 'clock', label: ships.length > 1 ? 'Highest clock (years)' : 'Clock (years)', digits: 2, before: highest(at.map(({ clock }) => clock.arrival)), after: highest(at.map(({ clock }) => clock.departure)), taken: null, left: null, most: {} },
    ...(crewed.length ? [{ key: 'deployment', label: ships.length > 1 ? 'Longest away (months)' : 'Months away', digits: 1, before: highest(crewed.map(({ deployment }) => deployment.arrival)), after: highest(crewed.map(({ deployment }) => deployment.departure)), taken: null, left: null, most: {} }] : []),
  ]
}

const closed = (text) => `${sentence(text).replace(/\.$/, '')}.`

// What came of an order: { key, state: 'given', 'open', 'short', 'blocked' or 'unknown', text }. 'open' is one that is allowed and not known to be finished, or at a stop the fleet may not get to (`certain` false).
const orderNote = ({ key, permission, reason, short = [], left, bound }, certain) => {
  const label = ORDER_TEXT[key]

  if (permission !== 'allowed') return { key, state: permission, text: `${label}: ${permission === 'unknown' ? 'unknown. ' : ''}${closed(reason)}` }
  const kept = `${left && left.reserve > 0 ? ' The reserve kept there is left alone.' : ''}${left && left.value === null ? ` What is left there is unknown: ${left.reason}.` : ''}`

  if (!certain) return { key, state: 'open', text: `${label}: allowed. Whether it is done is unknown.` }

  if (bound === 'at-least') return { key, state: 'open', text: `${label}: the transfer may not finish${short.length ? `. Even a full transfer leaves ${nameList(short)} short` : ''}.${kept}` }
  if (short.length) return { key, state: 'short', text: `${label}: the transfer leaves ${nameList(short)} short.${kept}` }

  const result = key === 'overhaul' ? 'done for every ship that takes one' : key === 'resupply' ? 'all MSP stores are full at transfer' : 'all fuel tanks are full at transfer'

  return { key, state: 'given', text: `${label}: ${result}.${kept}` }
}

const GIFTS = Object.freeze([{ key: 'leave', label: 'Shore leave' }, { key: 'upkeep', label: 'Maintenance' }])

// What a place gives without being asked: { key, state: 'given', 'open', 'blocked' or 'unknown', text } for shore leave and for maintenance.
export const placeGifts = (given, certain = true) => GIFTS.filter(({ key }) => given[key]).map(({ key, label }) => {
  const { gives, reason, coverage } = given[key]

  return gives ? { key, state: certain ? 'given' : 'open', text: `${label}: given by the place${coverage < 1 ? `, for ${Number((coverage * 100).toFixed(1))}% of the tonnage there` : ''}${certain ? '' : ', if the fleet gets here'}.` } : { key, state: gives === null ? 'unknown' : 'blocked', text: `${label}: ${gives === null ? 'unknown' : 'none'}${reason ? `. ${closed(reason)}` : '.'}` }
})

// What cannot be told from a stop on while the rest of the mission can, and what is only an upper bound from there.
const DOUBTS = Object.freeze([
  ['suppliesBlind', 'The supplies are unknown from here on.'],
  ['clockBlind', 'The maintenance clocks are unknown from here on.'],
  ['monthsBlind', 'The months away are unknown from here on.'],
  ['fuelBound', 'The fuel from here on is at most the figure shown.'],
  ['suppliesBound', 'The supplies from here on are at most the figure shown.'],
])

// The doubts that start at the segment `leg`, those with the same reason on one line.
const doubtsAt = (evaluation, leg) => {
  const found = DOUBTS.filter(([key]) => evaluation[key] && evaluation[key].leg === leg).map(([key, text]) => ({ reason: closed(evaluation[key].reason), text }))

  return [...new Set(found.map(({ reason }) => reason))].map((reason) => `${reason} ${found.filter((doubt) => doubt.reason === reason).map(({ text }) => text).join(' ')}`)
}

// How a part of a stay is bounded where a transfer has no known end: it takes at least its time, and what follows it is at most the rest of the stated stay.
const boundOfPart = (part, services) => (services.some(({ bound, permission }) => permission === 'allowed' && bound === 'at-least') ? (part === 'transfer' ? 'least' : 'most') : null)

// One row a stop, in the order of the list, or none while the mission has no route: { leg, arrival, departure, parts, stocks, orders, gifts, limits, reached, reasons, brief, needsDays, seconds, cycles }.
// - `reasons` say why nothing, or one of the budgets, is known from this stop on. They stand at the first stop that is hit.
// - `brief` is a stay in which no construction cycle is counted, which is when a place gives leave and maintenance.
// - `cycles` says by which construction cycles the stay was worked out, empty where none counts.
// - `needsDays` is { atLeast } when only the days of the stay are missing.
export const stopRows = (evaluation) => {
  const { mission, blind } = evaluation
  const stop = haltOf(evaluation)
  const segments = (mission && mission.mode === 'route' && mission.segments) || []
  const visits = segments.filter(({ kind }) => kind === 'stop')
  const lost = blind && visits.find(({ leg }) => leg >= blind.leg)

  return visits.map((segment, index) => {
    const { leg, asked, services, arrival, departure, reached, limiting, startSeconds, endSeconds, transfer, waiting, recovery } = segment
    const reason = reached === false ? `${index ? '' : `${closed(stop.reason)} `}The fleet does not get here, and the stop is only planned.` : lost && leg === lost.leg ? closed(blind.reason) : lost && leg > lost.leg ? `Nothing is known after ${blind.place}.` : ''
    const { doubt } = evaluation
    const certain = !doubt || !(startSeconds > doubt.seconds)
    // An overhaul without stated days lasts until it is done.
    const waits = services.filter(({ key }) => key !== 'overhaul').map((service) => service.needsDays).filter(Boolean)
    const days = reached === false ? null : (blind && blind.leg === leg && blind.needsDays) || (waits.length ? { atLeast: Math.max(0, ...waits.map(({ atLeast }) => atLeast || 0)) || null } : null)

    return {
      leg,
      arrival,
      departure,
      planned: { arrival: isPlanned(evaluation, valueOrNull(arrival)), departure: isPlanned(evaluation, valueOrNull(departure)) },
      reached,
      reasons: reason ? [reason] : certain ? doubtsAt(evaluation, leg) : [`Whether the fleet gets here is unknown, because ${doubt.ship.name} needs fuel by then that only a tanker may have given.`],
      brief: reached !== false && segment.cycles === 0 && [segment.leave, segment.upkeep].some((given) => given && given.gives),
      seconds: startSeconds === null || endSeconds === null ? null : endSeconds - startSeconds,
      parts: endSeconds === null ? [] : [['transfer', transfer], ['waiting', waiting], ['recovery', recovery]].filter(([, seconds]) => seconds > 0).map(([key, seconds]) => ({ key, days: seconds / 86400, bound: boundOfPart(key, services) })),
      stocks: reached === false || startSeconds === null ? [] : stockRows(evaluation, index, segment),
      orders: reached === false ? [] : services.filter(({ key }) => ORDER_TEXT[key]).filter(({ reason }) => !lost || leg < lost.leg || reason !== blind.reason).map((service) => orderNote(service, certain && !(lost && leg === lost.leg))),
      gifts: reached === false || (lost && leg > lost.leg) ? [] : placeGifts(segment, certain),
      limits: reached === false || endSeconds === null ? [] : ['fuel', 'supplies', 'deployment'].map((key) => ({ key, ...limiting[key] })).filter(({ state }) => state !== 'unlimited').map((limit) => ({ ...limit, most: isAvailable(limit.lasts) && isMost(evaluation, limit.key, limit.lasts.value) })),
      needsDays: days,
      cycles: evaluation.cycleNote && reached !== false && !reason && (asked.includes('overhaul') || [segment.leave, segment.upkeep].some((given) => given && given.gives)) ? closed(evaluation.cycleNote) : '',
    }
  })
}

// ---- Time --------------------------------------------------------------------------------------------------------------

const PARTS = Object.freeze([['sea', 'Under way'], ['transfer', 'Transfer'], ['waiting', 'Waiting'], ['recovery', 'Recovery'], ['total', 'Total'], ['nominal', 'At the cruise speed alone']])
const SAME = 1e-6

// The time of a route in its parts, { planned, parts: [{ key, label, result, bound }], spare }, or null where all of it is spent under way at the cruise speed. `bound` is 'least' or 'most' behind a transfer whose end is not known, and `spare` are the days the mission can be shorter when its waits are.
export const missionTimes = (evaluation) => {
  const { mission } = evaluation
  const time = mission && mission.time

  if (!time) return null
  const { total, nominal, shortest } = time
  const plain = isAvailable(total) && isAvailable(nominal) && Math.abs(total.value - nominal.value) <= SAME * nominal.value

  if (plain && !mission.segments.some(({ kind }) => kind === 'stop')) return null

  const hasOpenTransfer = (segment) => (segment.services || []).some(({ bound, permission }) => permission === 'allowed' && bound === 'at-least')
  const partBound = (key) => {
    if (!['transfer', 'waiting', 'recovery'].includes(key) || !isAvailable(time[key]) || !(time[key].value > 0)) return null

    return mission.segments.some((segment) => segment.kind === 'stop' && segment[key] > 0 && hasOpenTransfer(segment)) ? (key === 'transfer' ? 'least' : 'most') : null
  }

  return { planned: Boolean(evaluation.doubt) || haltOf(evaluation) !== null, parts: PARTS.map(([key, label]) => ({ key, label, result: time[key], bound: partBound(key) })), spare: isAvailable(total) && isAvailable(shortest) && total.value - shortest.value > SAME * total.value ? total.value - shortest.value : 0 }
}
