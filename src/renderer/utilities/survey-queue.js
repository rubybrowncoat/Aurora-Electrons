import { ofRule, registerRule, unavailable } from './provenance'
import { ADAPTERS, CONDITIONS, ORBIT_FAMILIES, orderEndpoint, orderExitEndpoint, positionRecord } from './route-position'

const RULE = 'survey.queueTime'
registerRule({
  id: RULE,
  versions: ['3.3.x'],
  units: 's',
  verification: 'estimated',
  structure: ['FCT_MoveOrders.MoveOrder, Arrived, SurveyPointsRequired, OrderDelayRemaining, StartSystemID, DestinationID, DestinationType', 'FCT_Fleet.Xcor, Ycor', 'the fleet speed, survey rate and route position rules'],
  note: 'Time through the last saved survey is the sum of remaining delays, flight at the slowest independent ship’s effective maximum and work at the fleet’s current daily rates. Arrival ends the approach, not the survey. Each survey uses one rate at a time.',
  assumptions: ['Unchanged ships, rates and orders. Enough fuel and jump capacity. No extra time for shock, diversions or nebula speed limits.', 'Moving targets use estimated positions. The save does not predict future orbit updates or the next standing order selection.'],
})

export const surveyKind = (order) => order.MoveActionID === 9 ? 'geo' : order.MoveActionID === 12 ? 'grav' : null

// Count distinct open targets across the race, not order rows. A survey may remain in the queue after another fleet finishes the same target.
export const surveyCoverage = (systems, orders) => {
  const bodies = new Set()
  const locations = new Set()
  for (const order of orders) {
    if (order.Surveyed || !order.SystemID) { continue }
    if (surveyKind(order) === 'geo' && order.DestinationType === 2) {
      bodies.add(order.DestinationID)
    } else if (surveyKind(order) === 'grav' && order.SurveyLocationID) {
      locations.add(order.SurveyLocationID)
    }
  }

  let openBodies = 0
  let openLocations = 0
  for (const system of systems) {
    openLocations += Math.max(0, system.Locations - system.LocationsSurveyed)
    for (const body of system.unsurveyedBodies) {
      if (!bodies.has(body.SystemBodyID)) { openBodies++ }
    }
  }

  return { bodies: openBodies, locations: openLocations - locations.size }
}

// Orders arrive sorted by fleet, sequence and row id. Nothing after the final survey belongs to its estimate.
export const surveySteps = (orders) => {
  let end = orders.length

  while (end && !surveyKind(orders[end - 1])) { end-- }

  return orders.slice(0, end).map((order) => {
    const entry = orderEndpoint(order)
    if (entry.family === 'contact') { entry.lastUpdate = order.LastUpdate }

    return { order, entry, exit: order.Jumps ? orderExitEndpoint(order) : entry, kind: surveyKind(order) }
  })
}

export const surveyOrbitEndpoints = (steps) => {
  const endpoints = steps.flatMap(({ entry, exit }) => entry === exit ? [entry] : [entry, exit]).filter((point) => ORBIT_FAMILIES.includes(point.family))
  const first = steps[0]?.order

  if (first?.OrderDelayRemaining > 0) {
    endpoints.push({ family: 'fleet', id: first.FleetID })
    if (first.FleetOrbitBody > 0) { endpoints.push({ family: 'body', id: first.FleetOrbitBody }) }
  }

  return endpoints
}

// A propagated record dates its predicted position. Retain the saved timestamp separately rather than presenting a negative age as a fresh observation.
const locate = (endpoint, facts, at, from = null, speed = null) => {
  const saved = positionRecord(endpoint, { facts })
  const project = saved.position && saved.moves !== false && at !== null
  const record = project ? positionRecord(endpoint, { facts, adapters: ADAPTERS, at, from, speed }) : saved

  return { saved, record }
}

const placed = ({ record }) => record.position && Number.isInteger(record.position.SystemID)
const resolved = (point) => placed(point) && point.record.supported && (point.record.basis === 'propagated' || point.record.departure || (point.record.moves === false && !point.record.unknown))
const issue = ({ record }) => record.conditions.filter((code) => code !== 'propagation-unavailable').map((code) => CONDITIONS[code]).join('; ') || 'moving position unknown'
const allowed = ({ order, kind }) => {
  if (kind) { return order.DestinationType === (kind === 'geo' ? 2 : 4) }
  if (order.MoveActionID === 1) { return order.DestinationType === 1 }
  if (order.MoveActionID === 124) { return order.DestinationType === 12 }

  return order.MoveActionID === 2
}

// Walk only saved orders. A gap loses absolute time, not the distance between two later fixed points. Never restart a moving leg at the save clock after a gap.
export const surveyQueue = ({ fleet, profile, facts, steps }) => {
  if (!steps.length) { return null }

  const first = steps[0].order
  const origin = { family: 'fleet', id: fleet.FleetID, name: fleet.FleetName, SystemID: first.FleetSystemID, Xcor: first.FleetX, Ycor: first.FleetY }
  const speed = profile?.status === 'ok' && profile.effectiveMax > 1 ? profile.effectiveMax : null
  const missing = new Set()
  let at = facts?.clock?.gameTime ?? null
  let start = locate(origin, facts, null)
  let previous = null
  let knownFlight = 0
  let knownWork = 0
  let delay = 0
  let flights = 0
  let surveys = 0
  let arrived = 0
  let uncertain = 0
  let workKnown = true

  if (!speed) { missing.add('a mobile fleet with a known limiting speed') }

  const legs = steps.map((step, index) => {
    const { entry, exit, order, kind } = step
    const supported = allowed(step) && order.MinDistance === 0 && (order.Arrived === 0 || (index === 0 && kind !== null && order.Arrived === 1))
    const underway = supported && order.Arrived === 1
    const wait = order.OrderDelayRemaining
    const points = kind ? order.SurveyPointsRequired : null
    const rate = kind ? fleet[kind] : null
    const work = !kind ? 0 : Number.isFinite(points) && points >= 0 && rate?.value > 0 ? points * 86400 / rate.value : null
    const gaps = []

    if (kind) {
      surveys++
      if (underway) {
        arrived++
      } else if (order.Arrived !== 0) {
        uncertain++
      }
      if (work === null) {
        workKnown = false
        gaps.push(!Number.isFinite(points) || points < 0 ? 'remaining survey points unknown' : 'no available positive survey rate')
      } else {
        knownWork += work
      }
    }

    if (Number.isFinite(wait) && wait >= 0) {
      if (delay !== null) { delay += wait }
      if (at !== null) { at += wait }
    } else {
      gaps.push('order delay unknown')
      delay = null
      at = null
    }

    // Only a known zero wait preserves the previous moving arrival. With an unknown wait the saved record can still identify a fixed start, but cannot date a moving one.
    if (previous && start.saved.moves !== false && (wait !== 0 || steps[index - 1].kind)) {
      start = locate(previous, facts, at)
    } else if (index === 0 && wait !== 0) {
      const state = facts?.fleets?.[fleet.FleetID]
      if (state?.following) {
        const carrier = state.riding ? { family: 'lagrange-point', id: state.point } : { family: 'body', id: first.FleetOrbitBody }
        start = locate({ ...origin, ...carrier }, facts, at)
      }
    }

    const departure = at
    const source = start.record.position
    const initial = index === 0 && start.saved.family === 'fleet'
    const startKnown = initial ? placed(start) && (wait === 0 || facts?.fleets?.[fleet.FleetID]?.following === false) : resolved(start)
    const sameSystem = startKnown && source.SystemID === order.StartSystemID && entry.SystemID === order.StartSystemID
    const target = locate(entry, facts, sameSystem && supported && !underway ? departure : null, sameSystem && !underway ? source : null, speed)
    const end = target.record.position
    const approachKnown = sameSystem && supported && placed(target) && (underway || resolved(target))
    const km = underway ? 0 : approachKnown ? Math.hypot(end.Xcor - source.Xcor, end.Ycor - source.Ycor) : null
    const flight = underway ? 0 : km !== null && speed ? km / speed : null

    if (!supported) { gaps.push(order.MinDistance > 0 ? CONDITIONS['order-offset'] : 'unsupported action or arrival state') }
    if (!startKnown) { gaps.push(initial ? 'fleet departure position unknown' : `departure: ${issue(start)}`) }
    if (!placed(target)) {
      gaps.push('destination position unknown')
    } else if (startKnown && !sameSystem) {
      gaps.push('departure and destination systems differ')
    } else if (!underway && !resolved(target)) {
      gaps.push(departure === null ? 'departure time unknown for moving target' : issue(target))
    }
    if (!speed && !underway) { gaps.push('limiting speed unknown or fleet immobile') }
    if (flight !== null) {
      knownFlight += flight
      flights++
    }

    at = departure !== null && approachKnown && flight !== null && work !== null ? departure + flight + work : null
    const crossing = order.Jumps ? locate(exit, facts, at) : null
    if (crossing && !resolved(crossing)) {
      gaps.push(!placed(crossing) ? 'transit exit unknown' : `exit: ${issue(crossing)}`)
      at = null
    }

    const leg = { order, kind, underway, start, target, crossing, departure, km, flight, points, rate, work, gaps }
    for (const gap of gaps) { missing.add(`Order ${order.MoveOrder}: ${gap}`) }

    previous = supported ? exit : null
    if (!supported) {
      start = locate({ family: null }, facts, null)
    } else if (crossing) {
      start = crossing
    } else {
      start = target
    }

    return leg
  })

  const flight = flights === legs.length ? knownFlight : null
  const work = workKnown ? knownWork : null
  const present = ['saved order sequence', ...(speed ? ['limiting speed'] : []), ...(workKnown ? ['remaining points and current fleet rates'] : [])]
  const total = missing.size ? unavailable({ rule: RULE, present, missing: [...missing] }) : ofRule({ rule: RULE, value: flight + work + delay, inputs: { present } })

  return { legs, speed, delay, flight, work, knownFlight, knownWork, flights, surveys, arrived, uncertain, total }
}
