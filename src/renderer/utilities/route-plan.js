// A route through several stops, as Route Finder plans it: each leg is the route from one stop to the next over the explored jump points (utilities/jump-graph.js `searchRoutes`), and a cycle adds one back to the first stop.

import { flyRoute, routeLegs, routeObstacle, routeResults, searchRoutes } from './jump-graph'
import { ARRIVAL_MAX_EVALUATIONS, ARRIVAL_TOLERANCE_SECONDS, REASONS } from './orbit-propagation'
import { combine, envelope, isAvailable, isUnlearnt, joinAssumptions, ofRule, registerRule, sumLearnt, unavailable, weakestStatus } from './provenance'
import { NO_ADAPTERS, POSITION_BASIS, ROUTE_MODE, isServed, jumpEndpoint, lagrangeEndpoint, placeEndpoint, positionName, positionRecord, routePositions, summarisePositions, viaEndpoints, withPositions } from './route-position'
import { NEBULA_GAP, carriedDelay, elapsedResult, rangeWalk, routeClock, routeEvents, searchTiming, timingGaps, waitResult, walkEvents } from './route-time'

// A system's own place is its centre, (0, 0); any other place is where the save has it, and a place with no position there reaches nothing (`searchRoutes`).
const positionOf = (place) => (place.kind === 'system' ? { SystemID: place.SystemID, Xcor: 0, Ycor: 0 } : { SystemID: place.SystemID, Xcor: place.Xcor, Ycor: place.Ycor })

// Where a minimum-distance order arrives, or null when its minimum is unread: offset the destination towards the position the fleet leaves, without clamping an offset larger than the gap. A coincident destination is first moved 100 km on both axes to give the offset its bearing.
export const offsetOrderPosition = (from, target, minimum) => {
  if (!Number.isFinite(minimum)) {
    return null
  }

  if (!(minimum > 0)) {
    return target
  }

  const coincident = from.Xcor === target.Xcor && from.Ycor === target.Ycor
  const Xcor = target.Xcor + (coincident ? 100 : 0)
  const Ycor = target.Ycor + (coincident ? 100 : 0)
  const fraction = minimum / Math.hypot(Xcor - from.Xcor, Ycor - from.Ycor)

  return { ...target, Xcor: Xcor - (Xcor - from.Xcor) * fraction, Ycor: Ycor - (Ycor - from.Ycor) * fraction }
}

// `stops`: places ({ key, kind, name, SystemID, Xcor, Ycor }) in order, or for a stop that can't be told `{ key, name, unavailable: true }`. `options` are `searchRoutes`'s (`order`, `canTransit`, `canEnter`, `lagrangePoints`). A leg runs from where the fleet is after the one before: a place is its own position, but a system is where its route arrives, the jump point it comes in through (a leg that starts at a system centre is only the first). A leg into or out of an unavailable stop has no route, and neither joins the stops either side of it. Returns:
// - `legs`: one per leg, { index, from, to, start, route, steps, unavailable, closing }, `index` being that of the stop it leaves, `start` the position it is flown from (null out of an unavailable stop), `route` { jumps, km, from, end } or null when no explored route joins them, and `steps` its `routeLegs`.
// - `jumps` and `km`: the totals of the legs that have a route; `missing` counts the ones that haven't, those of unavailable stops too.
// - `systems`: the SystemIDs the route passes through in order, with a break (null) at each gap so the map draws only explored legs.
// - `positions`: the positions the plan's figures rest on (utilities/route-position.js `routePositions`), one summary for the whole plan and, on each leg, its own (null for a leg with no endpoints to state). A leg's endpoints are where it is flown from (the stop before it, or the jump point a system stop was reached at, or where the fleet already was when the system is the one it is in) and where it goes, with the Lagrange points it jumps between. `facts` is `loadPositionFacts`' read (null while it is not in); with none the age of a moving endpoint is unknown.
// With no `adapters` the search and the distances use the positions the save stores, so the plan is static. With `adapters` (route-position.js `ADAPTERS`), the read clock and a `speed` (km/s) the plan is flown: each leg leaves at the time the one before arrives, the places that move are where they are when the fleet reaches them (`searchRoutes`' `motion`), a stop that moves is left from the position the fleet met it at, and the legs, the totals and the positions are those of that flight. The plan then also has `static` ({ jumps, km, missing, positions }, the same plan on the saved positions) and each leg its `staticKm`, so both read side by side; an endpoint no adapter moves keeps its saved position and states why in `positions`. With a `timing` that gives the plan an elapsed time the clock counts the waits for the jump shock and the nebula caps, so an arrival is a range: every leg is searched at the longest time and flown at both ends of it (`flyFoundRoute`), `km` and `route.km` are those of the longest time, and the plan has `low` ({ km }) and each leg and flight its `kmLow` where the shortest time meets the bodies elsewhere (absent where the two ends are one). The elapsed time on the saved positions is `static.time` and `staticTime`, null where there is none. A leg that cannot be worked out at either end keeps its saved positions at both and says why. Nothing changes without adapters or a read clock.
export const planRoute = (stops, { cycle, jumpPoints, facts = null, adapters = NO_ADAPTERS, speed = null, timing = null, ...options }) => {
  const held = walkPlan(stops, { cycle, jumpPoints, facts, options, timing, flight: null })
  const flight = held.missing ? null : flightOf({ facts, adapters, speed })
  const clocked = Boolean(held.time && held.time.total)

  // The time order ranks by the elapsed time, so a plan with none has no fastest route to fly.
  if (!flight || (options.order === 'time' && !clocked)) {
    return held
  }

  const moved = walkPlan(stops, { cycle, jumpPoints, facts, options, timing, flight, clocked })

  if (options.order === 'time' || (clocked && !flightClock(held, speed))) {
    // Nothing on the route moves, so the plan on the saved positions is the whole answer.
    if (!moved.positions.records.some((record) => record.basis === POSITION_BASIS.PROPAGATED || record.conditions.includes('propagation-unavailable'))) {
      return held
    }
  }

  return { ...moved, legs: moved.legs.map((leg, index) => ({ ...leg, staticKm: held.legs[index].route ? held.legs[index].route.km : null, staticTime: held.legs[index].time ? held.legs[index].time.total : null })), static: { jumps: held.jumps, km: held.km, missing: held.missing, positions: held.positions, time: held.time ? held.time.total : null } }
}

// Whether the elapsed time of a plan is the distance over the speed: it has none (nothing is claimed as time), or no jump waits and every flight is at `speed`.
const flightClock = (plan, speed) => !plan.time || !plan.time.total || (plan.time.wait.hi === 0 && plan.time.flightHi === plan.time.flight && Math.abs(plan.time.flight * speed - plan.km) <= 1e-9 * plan.km)

const isPositive = (value) => typeof value === 'number' && Number.isFinite(value) && value > 0

// What the flight of a plan needs: the adapters (at least one), the facts with the read body clock and the speed, which may be missing (the adapters then give no arrival and say 'speed-unknown'). Null when the plan is the static one.
export const flightOf = ({ facts, adapters = NO_ADAPTERS, speed = null }) => {
  const clock = facts && facts.clock

  if (!Object.values(adapters).some((adapter) => typeof adapter === 'function') || !clock || !Number.isFinite(clock.gameTime)) {
    return null
  }

  return { facts, adapters, speed: isPositive(speed) ? speed : null, gameTime: clock.gameTime }
}

const endpointCache = new WeakMap()

// The endpoint of a point a search flies to: an endpoint as it is, a Lagrange point row, a place; a jump point has none (it never moves).
const endpointOf = (point) => {
  if (point.family) {
    return point
  } else if (point.WarpPointID !== undefined) {
    return null
  }

  if (!endpointCache.has(point)) {
    endpointCache.set(point, point.kind ? placeEndpoint(point) : point.LagrangePointID !== undefined ? lagrangeEndpoint(point) : null)
  }

  return endpointCache.get(point)
}

const distanceTo = (from, position) => Math.hypot(position.Xcor - from.Xcor, position.Ycor - from.Ycor)

// The record of an endpoint that keeps the saved position where an arrival was to be worked out, with the reasons.
const keptRecord = (endpoint, facts, reasons, details = []) => {
  const base = positionRecord(endpoint, { facts })

  return Object.freeze({ ...base, conditions: [...new Set([...base.conditions, 'propagation-unavailable', ...reasons])], ...(details.length ? { details } : {}), unknown: true })
}

// The record of an endpoint flown to from `from` at `time` (no `from`: where it is at `time`). The adapters solve an arrival at one speed; where the flight's own `pace` (the seconds of its first km) runs at several, because a cap it carries runs out under way, the speed is the average that pace gives over the distance the arrival has, worked out again until the two agree.
const arrivalRecord = (endpoint, flight, from, time, pace) => {
  const recordAt = (speed) => positionRecord(endpoint, { facts: flight.facts, adapters: flight.adapters, at: time, from, speed })

  if (!Number.isFinite(time)) {
    return keptRecord(endpoint, flight.facts, ['speed-unknown'])
  } else if (!from || !pace) {
    return recordAt(flight.speed)
  }

  const averageOver = (km) => {
    const seconds = pace(km)

    return seconds === null ? null : !(km > 0) || Math.abs(seconds * flight.speed - km) <= 1e-9 * km ? flight.speed : km / seconds
  }
  let speed = averageOver(distanceTo(from, endpoint))

  for (let round = 0; round < ARRIVAL_MAX_EVALUATIONS; round += 1) {
    const record = recordAt(speed)

    if (record.basis !== POSITION_BASIS.PROPAGATED) {
      return record
    }

    const km = distanceTo(from, record.position)
    const average = averageOver(km)

    if (average !== null && Math.abs(km / average - km / speed) <= ARRIVAL_TOLERANCE_SECONDS) {
      return record
    }

    speed = average
  }

  return keptRecord(endpoint, flight.facts, ['arrival-diverged'])
}

// Where the fleet meets `point`, as `searchRoutes`' `motion` and `flyRoute` take it: { Xcor, Ycor, time, record }. A point no adapter serves is where the save has it (and has no record); one that is served is the position record of its endpoint (propagated or, with the reasons on it, static), and the time is the arrival from `from` at the flight's speed, or by `pace` (the seconds of the first km of this flight) where the clock is not the distance over the speed. A flight with `kept` (`keptWith`) leaves every endpoint that moves at its saved position and says why.
export const reachPoint = (flight, point, from, time, pace = null) => {
  const endpoint = endpointOf(point)
  const seconds = (position) => (!from ? 0 : pace ? pace(distanceTo(from, position)) || 0 : flight.speed ? distanceTo(from, position) / flight.speed : 0)

  if (!endpoint || !isServed(endpoint, flight)) {
    return { Xcor: point.Xcor, Ycor: point.Ycor, time: time + seconds(point), record: null }
  }

  const found = flight.kept ? positionRecord(endpoint, { facts: flight.facts }) : arrivalRecord(endpoint, flight, from, time, pace)
  const record = flight.kept && (found.moves !== false || found.anchor) ? flight.kept(endpoint) : found

  if (record.basis === POSITION_BASIS.PROPAGATED) {
    return { Xcor: record.position.Xcor, Ycor: record.position.Ycor, time: from ? record.observedAt : time, record }
  }

  return { Xcor: point.Xcor, Ycor: point.Ycor, time: time + seconds(point), record }
}

// The `motion` of a flight started at `start` (game seconds), or null for the static plan. Without a speed a flight takes no time, and the adapters then decline each arrival. `clock` (`routeClock`) counts the waits and the caps where the flight is timed with them.
export const motionOf = (flight, start, clock = null) => (flight ? { speed: flight.speed || Infinity, start, clock, reach: (point, from, time, pace) => reachPoint(flight, point, from, time, pace) } : null)

// A record that kept the saved position where an arrival was to be worked out. The departure, validated at the game time, is where a flight sets out from and refuses nothing, and a place that never moves has no arrival to work out.
const refused = (record) => record.basis !== POSITION_BASIS.PROPAGATED && !record.departure && record.moves !== false

// Why the records that were refused keep their saved positions, each code once.
const refusalsOf = (records) => [...new Set(records.filter(refused).flatMap((record) => record.conditions).filter((code) => code === 'propagation-unavailable' || REASONS.includes(code)))].sort()

// The records of places that keep their saved positions together because some of `records` were refused: a function of an endpoint. One that was refused states its own reasons, and any other names the places it is held with. `shared` are reasons that hold for every one of them.
const keptWith = (records, facts, shared = []) => {
  const own = new Map()

  records.filter(refused).forEach((record) => {
    const { reasons, details, name } = own.get(record.identity.key) || { reasons: [], details: [], name: positionName(record.identity) }

    own.set(record.identity.key, { name, reasons: [...reasons, ...refusalsOf([record])], details: [...new Set([...details, ...(record.details || [])])] })
  })

  const others = own.size ? [`the place that cannot be worked out: ${[...own.values()].map(({ name }) => name).join(', ')}`] : []

  return (endpoint) => {
    const found = own.get(endpoint.key)

    return found ? keptRecord(endpoint, facts, [...shared, ...found.reasons], found.details) : keptRecord(endpoint, facts, own.size ? [...shared, 'other-place-held'] : shared, others)
  }
}

const rangeOf = (value) => (value !== null && typeof value === 'object' && 'hi' in value ? value : { lo: value, hi: value })

// A route found on the saved positions (`steps`, its `routeLegs`) flown by a fleet that leaves `from` ({ Xcor, Ycor }) at `depart` (game seconds), every place that moves being where it is when the fleet reaches it. Every page that states a flown route takes it from here, and nothing is kept between calls: a walk of several legs passes the position and the time it has reached. `flight` is `flightOf`'s. `timing` ({ speed, speedIn, holdsSpeed, shock, retry }) counts the waits for the jump shock and the nebula caps, with the `startDelay` and the caps (`slow`) the fleet starts with; without it the time is the distance over the speed.
// An elapsed time with a wait or a cap is a range, and so is the arrival. The route is then flown at both ends: `from` and `depart` may be { lo, hi } where a leg before left a range. Where an endpoint cannot be worked out at either end, both ends keep the saved positions, and the records tell it from the places held with it.
// Gives { km, savedKm (the found route's own distance), seconds, end ({ Xcor, Ycor, time, record }), flights, steps, records (the position records of both ends), low }: the figures are those of the longest time, `low` is { km, seconds, end, flights, steps } at the shortest, null where the two are one. Null for no flight.
export const flyFoundRoute = (steps, { flight, from, depart, lagrangePoints = [], timing = null, startDelay = 0, slow = [] }) => {
  if (!flight) {
    return null
  }

  const start = rangeOf(from)
  const leaves = rangeOf(depart)
  const flyEnd = (end, kept) => {
    const clock = timing ? routeClock(timing, end, { startDelay, slow }) : null
    const run = flyRoute(steps, { from: start[end], time: leaves[end], lagrangePoints, motion: motionOf(kept ? { ...flight, kept } : flight, leaves[end], clock) })

    return { ...run, exact: !clock || clock.exact }
  }
  const flyEnds = (kept) => {
    const high = flyEnd('hi', kept)

    return { high, low: high.exact && start.lo === start.hi && leaves.lo === leaves.hi ? null : flyEnd('lo', kept) }
  }
  const found = flyEnds(null)
  const met = found.low ? [...found.high.records, ...found.low.records] : []
  const { high, low } = met.some(refused) ? flyEnds(keptWith(met, flight.facts)) : found

  return {
    km: high.km,
    savedKm: steps.reduce((total, step) => (step.kind === 'fly' ? total + step.km : total), 0),
    seconds: high.seconds,
    end: high.end,
    flights: high.flights,
    steps: high.steps,
    records: [...high.records, ...(low ? low.records : [])],
    low: low && { km: low.km, seconds: low.seconds, end: low.end, flights: low.flights, steps: low.steps },
  }
}

// Whether a fleet that stays at `point` goes round with it: on a body, a colony or a waypoint on a body, and beside a fleet that a Lagrange point carries once that fleet has `served` it with fuel or supplies.
const carriesFleet = (point, facts, served = false) => {
  const endpoint = endpointOf(point)

  if (endpoint && endpoint.family === 'fleet') {
    return served && Boolean(positionRecord(endpoint, { facts }).anchor)
  }

  return Boolean(endpoint) && (endpoint.family === 'body' || endpoint.family === 'colony' || Boolean(endpoint.family === 'waypoint' && facts && facts.waypoints && facts.waypoints[endpoint.id] && facts.waypoints[endpoint.id].orbit > 0))
}

// Where a fleet that has stayed at `place` leaves it at `time` (game seconds): { Xcor, Ycor, record }, or null where the place does not take the fleet along, which then leaves from where it arrived.
export const carriedTo = (flight, place, time, served = false) => (carriesFleet(place, flight.facts, served) ? reachPoint(flight, place, null, time) : null)

// Whether the place of a record was moved on. One that never moves is where the save has it, unless a Lagrange point carries it there.
export const isMovedOn = (record) => record.basis === POSITION_BASIS.PROPAGATED && !record.departure && (record.moves !== false || Boolean(record.anchor))

// Whether a record says something of an arrival: the place was moved on, or kept its saved position with the reason.
export const statesArrival = (record) => isMovedOn(record) || record.conditions.includes('propagation-unavailable')

// The positions of legs that are not flown, each place whose arrival would have been worked out at its saved position with `reasons`; the same positions where there is none.
export const unflownPositions = (positions, flight, reasons) => {
  const waits = (record) => record.moves !== false && isServed({ ...record.identity, ...record.position }, flight)

  return positions.records.some(waits) ? summarisePositions(positions.records.map((record) => (waits(record) ? Object.freeze({ ...record, conditions: [...new Set([...record.conditions, 'propagation-unavailable', ...reasons])], unknown: true }) : record)), { merge: true }) : positions
}

// A gap restarts at the next available stop without advancing the flight clock.
const restartDeparture = (departure, to, facts, flight, time) => {
  departure.arrivalGap = null
  departure.start = to.unavailable ? null : positionOf(to)
  departure.low = null
  departure.origin = to.unavailable ? null : placeEndpoint(to)
  departure.originRecord = flight && departure.origin ? positionRecord(departure.origin, { facts, adapters: flight.adapters, at: time.hi }) : null
}

// A system arrival keeps the current departure unless the route comes in through a jump point.
const advanceDeparture = (departure, to, route, run, facts, flight) => {
  if (to.kind === 'system' && route) {
    const arrival = route.end && route.end.at

    if (!arrival) {
      return
    }

    departure.start = { SystemID: to.SystemID, Xcor: arrival.Xcor, Ycor: arrival.Ycor }
    departure.low = null
    departure.origin = jumpEndpoint(arrival)
    departure.originRecord = flight ? positionRecord(departure.origin, { facts }) : null
    return
  }

  const reached = run && run.end.record ? run.end : null
  const met = reached && reached.record.basis === POSITION_BASIS.PROPAGATED ? reached : null

  departure.start = met ? { SystemID: to.SystemID, Xcor: met.Xcor, Ycor: met.Ycor } : positionOf(to)
  departure.low = met && run.low ? { Xcor: run.low.end.Xcor, Ycor: run.low.end.Ycor } : null
  departure.origin = placeEndpoint(to)
  departure.originRecord = flight ? (reached ? reached.record : positionRecord(departure.origin, { facts })) : null
}

// The positions a flown route rests on: its departure, the records of its flight, and the destination where the flight has none for it. A flown arrival stays ahead of the saved placeholder of the same place.
export const flownPositionsOf = (departed, records, destination, facts) => {
  const flown = summarisePositions([departed, ...records].filter(Boolean), { merge: true })

  return summarisePositions([...flown.records, positionRecord(destination, { facts })])
}

// A leg without steps contributes its departure system instead of a visited system.
const appendLegSystems = (systems, steps, start) => {
  if (!steps.length) {
    systems.push(start.SystemID)
    return
  }

  for (const step of steps) {
    systems.push(step.kind === 'jump' ? step.to.SystemID : step.SystemID)
  }
}

const walkPlan = (stops, { cycle, jumpPoints, facts, options, timing, flight, clocked = false }) => {
  const targets = stops.slice(1)

  if (cycle && stops.length > 1) {
    targets.push(stops[0])
  }

  const searches = new Map()
  // The fastest-time order searches with the fleet's timing, the delay it carries into the leg (the retry's allowance on it once, `searchTiming`) and the cap it carries. A flown plan with an elapsed time searches every order with it, so the bodies are where the longest time meets them; otherwise the waits are worked out over the route found without it.
  const searchFrom = (start, time, delay, slow) => {
    const priced = options.order === 'time' || (flight && clocked) ? searchTiming({ ...timing, startDelay: delay, slow }) : null
    const id = `${start.SystemID}:${start.Xcor}:${start.Ycor}@${time.hi}#${priced ? `${priced.startDelay}~${priced.slow.map((cap) => `${cap.speed}/${cap.budget}`).join(',')}` : ''}`

    if (!searches.has(id)) {
      const searched = priced ? { ...options, timing: priced } : options

      searches.set(id, searchRoutes(jumpPoints, [start], flight ? { ...searched, motion: motionOf(flight, time.hi) } : searched))
    }

    return searches.get(id)
  }
  const legs = []
  const systems = []
  const first = stops[0]
  // The game time each end of the elapsed time has reached.
  let time = rangeOf(flight ? flight.gameTime : 0)
  const departure = {
    start: first && !first.unavailable ? positionOf(first) : null,
    low: null,
    origin: first && !first.unavailable ? placeEndpoint(first) : null,
    originRecord: null,
  }

  departure.originRecord = flight && departure.origin ? positionRecord(departure.origin, { facts, adapters: flight.adapters, at: time.hi }) : null
  let jumps = 0
  let km = 0
  let kmLow = 0
  let missing = 0
  let delay = timing ? timing.startDelay : null
  let slow = []
  const timeLegs = []

  targets.forEach((to, index) => {
    const { start, origin, originRecord } = departure
    const closing = Boolean(cycle) && index === targets.length - 1

    if (!start || to.unavailable) {
      legs.push({ index, from: stops[index], to, start, route: null, gap: routeResults(null, 'both stops of the leg').km, steps: [], unavailable: true, closing, positions: null })
      missing += 1

      if (start) {
        systems.push(start.SystemID)
      }

      systems.push(null)
      restartDeparture(departure, to, facts, flight, time)
      delay = null
      slow = []

      return
    }

    // Only the first system stop starts at its centre. After a gap, a flight from a system depends on its unobserved entry point until a concrete stop restores a position.
    const search = departure.arrivalGap ? null : searchFrom(start, time, delay, slow)
    const chosen = !search ? null : to.kind === 'system' ? search.toSystem(to.SystemID) : search.toPlace(to)
    const found = chosen ? routeLegs(chosen) : []
    const run = chosen ? flyFoundRoute(found, { flight, from: departure.low ? { lo: departure.low, hi: start } : start, depart: time, lagrangePoints: options.lagrangePoints, timing: clocked ? timing : null, startDelay: delay, slow }) : null
    const route = run ? { ...chosen, km: run.km } : chosen
    const steps = !run ? found : run.low ? run.steps.map((step, number) => (step.kind === 'fly' ? { ...step, kmLow: run.low.steps[number].km } : step)) : run.steps
    const walkOf = (flights) => walkEvents(routeEvents(found, timing, flights), timing.shock, { startDelay: delay, retry: timing.retry, slow })
    const walk = !timing || !route ? null : run && run.low ? rangeWalk(walkOf(run.low.flights), walkOf(run.flights)) : walkOf(run ? run.flights : null)
    const leaves = flight && route ? { departs: time.hi, startDelay: delay, slow } : {}

    delay = walk ? carriedDelay(walk) : null
    slow = walk ? walk.slow : []

    if (walk) {
      timeLegs.push(walk)
    }

    const positions = flight ? flownPositionsOf(originRecord, run ? run.records : [], placeEndpoint(to), facts) : routePositions([origin, !route && to.kind === 'system' ? null : placeEndpoint(to), ...viaEndpoints(route)], { facts, adapters: NO_ADAPTERS })
    let gap = null

    if (!route) {
      const absent = !to.SystemID || (to.kind !== 'system' && (!Number.isFinite(to.Xcor) || !Number.isFinite(to.Ycor)))
      const barred = start.SystemID !== to.SystemID && options.canEnter && !options.canEnter(to.SystemID)

      if (absent || barred) {
        gap = routeResults(null, absent ? 'the destination and its position' : 'a destination the options allow').km
      } else if (departure.arrivalGap) {
        gap = departure.arrivalGap
        if (isUnlearnt(gap) && start.SystemID !== to.SystemID) {
          // A system centre can test connectivity, never the distance from an unobserved arrival.
          const origin = positionOf(stops[index])
          const reachable = searchRoutes(jumpPoints, [origin], { canEnter: options.canEnter, canTransit: options.canTransit }).toSystem(to.SystemID)

          if (!reachable) gap = routeResults(null, routeObstacle(jumpPoints, [origin])(to)).km
        }
      } else {
        gap = routeResults(null, routeObstacle(jumpPoints, [start])(to)).km
      }
    }

    legs.push({ index, from: stops[index], to, start, route, gap, steps, unavailable: false, closing, positions, ...(run ? { seconds: flight.speed ? run.seconds : null } : {}), ...leaves, ...(run && run.low ? { kmLow: run.low.km } : {}), ...(timing ? { time: walk } : {}) })

    if (route) {
      jumps += route.jumps
      km += route.km
      kmLow += run && run.low ? run.low.km : route.km
      time = run ? { lo: run.low ? run.low.end.time : run.end.time, hi: run.end.time } : time
    } else {
      missing += 1
    }

    appendLegSystems(systems, steps, start)
    if (!route) systems.push(null)
    departure.arrivalGap = to.kind === 'system' ? gap : null
    if (departure.arrivalGap) {
      departure.start = { SystemID: to.SystemID, Xcor: null, Ycor: null }
      departure.low = null
      departure.origin = null
      departure.originRecord = null
    } else {
      advanceDeparture(departure, to, route, run, facts, flight)
    }
  })

  if (targets.length) {
    if (departure.start) {
      systems.push(departure.start.SystemID)
    }
  } else if (first && !first.unavailable) {
    systems.push(first.SystemID)
  }

  const positions = summarisePositions(legs.flatMap((leg) => (leg.positions ? leg.positions.records : [])), { merge: true })

  return { legs, jumps, km, ...(legs.some((leg) => leg.kmLow !== undefined) ? { low: { km: kmLow } } : {}), missing, systems: systems.filter((id, index) => id !== systems[index - 1]), positions, ...(timing ? { time: timeTotals(timeLegs, timing, delay) } : {}) }
}

// The time of a whole plan from the walks of its routed legs: { flight (at the lowest case), flightHi (at the highest), handling, transit, wait, total } as `walkEvents` gives them summed (null when a leg's is), `startDelay` what the fleet carried into the plan and `remaining` ({ lo, hi, ready }) what it still carries at the end. `missing` is what the total lacks: the nebula's cap where a flight has no highest case (a nebula the armour cannot weigh caps it, or holds it after it), else `timingGaps`.
const timeTotals = (walks, timing, remaining) => {
  const summed = (read) => walks.reduce((total, walk) => (total === null || read(walk) === null ? null : total + read(walk)), 0)
  const range = (key) => (summed((walk) => (walk.total ? walk.total[key] : null)))
  const waits = (key) => summed((walk) => (walk.wait ? walk.wait[key] : null))
  const total = range('lo') === null ? null : { lo: range('lo'), hi: range('hi') }
  const flightHi = summed((walk) => walk.flightHi)

  return { flight: summed((walk) => walk.flight), flightHi, handling: summed((walk) => walk.handling), transit: summed((walk) => walk.transit), wait: waits('lo') === null ? null : { lo: waits('lo'), hi: waits('hi') }, total, startDelay: timing.startDelay, remaining, missing: flightHi === null ? [NEBULA_GAP] : timingGaps(timing) }
}

// The distance of each leg of a plan for what the fleet burns, null for a leg with no route: that of the end of the elapsed time that flies farther on it, because a leg after a refuelling has to be covered by itself.
export const burnedKms = (plan) => plan.legs.map((leg) => (!leg.route ? null : leg.kmLow === undefined ? leg.route.km : Math.max(leg.kmLow, leg.route.km)))

// The search from where a leg of a plan starts, at the time and with the jump shock and the caps the fleet leaves with (`options` as `planRoute` takes them), so a place off the plan is reached where it will be. A leg of a plan on the saved positions is searched on them.
export const searchFromLeg = (leg, { jumpPoints, facts = null, adapters = NO_ADAPTERS, speed = null, timing = null, ...options }) => {
  const flight = leg.departs === undefined ? null : flightOf({ facts, adapters, speed })
  const priced = timing && (options.order === 'time' || (flight && leg.time && leg.time.total)) ? searchTiming({ ...timing, startDelay: leg.startDelay === undefined ? timing.startDelay : leg.startDelay, slow: leg.slow }) : null

  return searchRoutes(jumpPoints, [leg.start], { ...options, timing: priced, motion: motionOf(flight, leg.departs) })
}

const YEAR_SECONDS = 31536000

// What the mean of a simulated year is the mean of, for `annual` of `simulateCycles`: { mean (the words for it), note (what is said of a last cycle that is left out, or an empty text) }. `format`: { count(trips), days(seconds), longest (whether the page shows the longest trip, so the note says what the last one is to it) }.
export const yearWords = (annual, { count, days, longest = true }) => {
  const ends = annual.low ? [[annual, 'longest'], [annual.low, 'shortest']] : [[annual, '']]
  const short = ends.filter(([year]) => year.leftOut)
  const trips = ({ cycles, covered }, within = 'the year') => (cycles === 1 ? `the one trip that ends within ${within}, ${days(covered)} long` : `the mean of the ${count(cycles)} trips that end within ${within}, ${days(covered)} together`)

  if (!short.length) {
    return { mean: 'the mean of the year', note: '' }
  }

  const [[year, time]] = short
  const one = short.length < ends.length
  const mean = ends.length === 1 ? trips(year) : one ? `the mean of the year, at the ${time} time ${trips(year, 'it')}` : `the mean of the trips that end within the year (${ends.map(([end, name]) => `at the ${name} time ${count(end.cycles)}, ${days(end.covered)} together`).join('; ')})`
  const last = `${one ? `At the ${time} time the` : 'The'} last trip ends after the year and`
  const { last: counted } = annual.longest

  return { mean, note: !longest ? `${last} does not count for the mean.` : counted === 'none' ? `${last} counts for neither the mean nor the longest trip.` : `${last} does not count for the mean. ${counted === 'whole' ? 'It' : 'Its way out'} still counts for the longest trip.` }
}

const MAX_CYCLES = 1000

// The last flight of `steps` made to `to` (the endpoint itself, which moves), so a route arrives at a place and not at a bare position.
export const retarget = (steps, to) => {
  const last = steps.map((step) => step.kind).lastIndexOf('fly')

  return steps.map((step, index) => (index === last ? { ...step, to } : step))
}

// A repeated trip flown cycle after cycle for `horizon` seconds (a year): `hops` is the cycle, [{ steps (a found route's `routeLegs`, or `reverseSteps` of one), from, to (endpoints or places with a position, the saved one), wait (seconds spent at `to` before the next hop), leave (optional: the endpoint the fleet leaves from after the wait, when an order exits somewhere other than where it arrived; `to` by default), transit (optional: { shock } where the fleet jumps out after the wait, the window that jump draws, `timing`'s own when absent) }], the last hop's `to` being the first hop's `from`. The fleet leaves the first stop at the game time, and each hop is flown (`flyRoute`) from where the fleet is when it starts and at the time it starts: it arrives at the body where it will be, waits there, carried by the body, and leaves from where the body is by then, so the next hop starts from the arrival position and not from the saved one. `flightOf`'s `facts`, `adapters` and `speed` are the same as a plan's. Returns null for a static plan (no adapters, or the clock unread), else:
// - `first`: the first cycle, { km (per hop), kmTotal, seconds (the cycle's time, flights and waits), positions }.
// - `annual`: the cycles within the horizon, { status ('propagated' when a moving endpoint was moved on to its arrival and none that moves was refused, else 'static': the status follows the mode of the year's positions, so a year in which nothing moves is static), reasons (the condition codes behind a static one; none for a year in which nothing moves), compared (whether the year says anything about propagation: it flew on moved positions, or it states why the saved ones stand; false when no endpoint moves, and a figure beside it has no comparison to show), cycles, hops, meanKm (the mean flight of a hop: the propagated mean, or the static when the status is static), covered (seconds of the cycles counted), leftOut (whether a last cycle was left out at this end, because a place was met past the end of the year and past what its orbit is worked out for: the mean and `cycles` are then of the cycles before it; `low` has its own), longest ({ ways, the longest km of each hop in the year at either end of the time, those of a cycle that is left out among them as far as they were worked out, trip, their sum, at least the longest whole cycle because the ways can be of different ones, and last, whether the 'whole' of a cycle that is left out is among them, its first ways ('part') or 'none' of it, null where none is left out }: what a tank has to cover, where the means are what a year adds up to), positions }. One endpoint that no adapter moves, in any hop of any cycle, makes the annual figure static and says why; the first cycle states its own.
// - `static`: { km (per hop), meanKm }, the same cycle on the saved positions.
// `annual.flights` and `static.flights` give, for each hop, the km of each flight inside it in the order of its steps (the mean over the cycles of the year for the first): a body that moved changes the flights that end at it and never a flight between two jump points.
// `timing` ({ speed, speedIn, holdsSpeed, shock, retry }) counts the waits for the jump shock and the nebula caps, the cycle before the first one having left its delay. Where that makes the elapsed time a range the year is flown at both ends of it: the figures are those of the longest time, and `first` and `annual` have `low`, the same figures at the shortest (null where the two are one). An endpoint refused at either end makes both static.
export const simulateCycles = ({ hops, facts = null, adapters = NO_ADAPTERS, speed = null, lagrangePoints = [], horizon = YEAR_SECONDS, timing = null }) => {
  const flight = flightOf({ facts, adapters, speed })

  if (!flight || !hops.length) {
    return null
  }

  const walks = hops.map((hop) => ({ ...hop, steps: retarget(hop.steps, hop.to) }))
  const heldRuns = walks.map((hop) => flyRoute(hop.steps, { from: hop.from, time: 0, lagrangePoints }))
  const held = heldRuns.map((run) => run.km)
  const staticMean = held.reduce((sum, value) => sum + value, 0) / held.length
  const start = endpointOf(hops[0].from)
  const departure = start && isServed(start, { facts, adapters }) ? [positionRecord(start, { facts, adapters, at: flight.gameTime })] : []
  const unserved = [...new Map(walks.flatMap((hop) => [hop.from, hop.to, hop.leave]).map((point) => (point ? endpointOf(point) : null)).filter((endpoint) => endpoint && !isServed(endpoint, { facts, adapters })).map((endpoint) => [endpoint.key, endpoint])).values()].map((endpoint) => positionRecord(endpoint, { facts }))

  // Whether `record` was refused for nothing within the year: the fleet left for the place after the year's end (`leaves`), or the place is only past the limit of its orbit, which it is not yet at that end.
  const yearEnd = flight.gameTime + horizon
  const pastYear = (record, leaves) => leaves >= yearEnd || (record.conditions.includes('orbit-horizon') && positionRecord({ ...record.identity, ...record.position }, { facts, adapters, at: yearEnd }).basis === POSITION_BASIS.PROPAGATED)

  // The year at one end of the elapsed time.
  const flyYear = (end) => {
    const clock = timing ? routeClock(timing, end) : null
    const records = []
    const cycles = []
    let time = flight.gameTime
    let at = { Xcor: hops[0].from.Xcor, Ycor: hops[0].from.Ycor }
    let firstSeconds = 0
    let covered = 0
    // The ways of a cycle that is left out, null for one that is not worked out from end to end.
    let last = null

    // A stop always takes its seconds; only a timed cycle waits before it jumps out.
    const stop = (seconds) => (clock ? clock.stop(seconds) : seconds)
    const jumpOut = (hop) => (clock && hop.transit ? clock.transit(hop.transit.shock) : 0)

    // Association is assigned by the arrival action, not merely by the destination's motion. A body-associated waypoint uses the game's body guard; point-only waypoints assign nothing. Nonzero-time Salvage (107) copies wreck associations. The stationary-fleet branch copies associations for ordnance hub actions 191/192/194 and refuel/resupply actions 210/224/230/231/233/234.
    const carries = (point, action, wait) => {
      const endpoint = endpointOf(point)

      if (endpoint && (endpoint.family === 'wreck' || endpoint.family === 'fleet')) {
        const record = positionRecord(endpoint, { facts })

        if (!record.anchor) {
          return false
        }

        if (!Number.isInteger(action)) {
          records.push(Object.freeze({ ...record, moves: null, conditions: [...record.conditions, 'propagation-unavailable', 'visitor-association-unread'], unknown: true }))

          return false
        }

        return endpoint.family === 'wreck' ? action === 107 && wait > 0 : carriesFleet(point, facts, [191, 192, 194, 210, 224, 230, 231, 233, 234].includes(action))
      }

      return carriesFleet(point, facts)
    }

    if (clock) {
      walks.forEach((hop, index) => {
        let number = 0

        if (hop.delay > 0) {
          clock.stop(hop.delay)
        }

        hop.steps.forEach((step) => {
          if (step.kind === 'jump') {
            clock.transit()
          } else {
            clock.fly(heldRuns[index].flights[number], step.SystemID)
            number += 1
          }
        })
        clock.stop(hop.wait || 0)
        jumpOut(hop)
      })
      clock.exact = true
    }

    for (let cycle = 0; cycle < MAX_CYCLES && (!cycle || time - flight.gameTime < horizon); cycle += 1) {
      const kms = []
      const flown = []
      const mark = records.length
      const reached = []
      let within = false
      let lost = false

      walks.forEach((hop, index) => {
        const previous = walks[(index + walks.length - 1) % walks.length]
        const leaves = time
        const flownTo = records.length
        // A delay is spent where the visiting fleet is; only an association assigned by arrival carries it on.
        if (hop.delay > 0) {
          time += stop(hop.delay)

          const waited = carries(hop.from, previous.action, previous.wait) && endpointOf(hop.from) && isServed(endpointOf(hop.from), { facts, adapters }) ? reachPoint(flight, hop.from, null, time) : null

          if (waited) {
            at = { Xcor: waited.Xcor, Ycor: waited.Ycor }

            if (waited.record) {
              records.push(waited.record)
            }
          }
        }

        const run = flyRoute(hop.steps, { from: at, time, lagrangePoints, motion: motionOf(flight, time, clock) })

        kms.push(run.km)
        flown.push(run.flights)
        records.push(...run.records)
        lost = lost || records.slice(flownTo).some(refused)
        reached.push(lost ? null : run.km)
        time = run.end.time + stop(hop.wait || 0)

        // A different exit is resolved at arrival (e.g. an intra-system jump). Otherwise a visitor without an assigned orbit/point keeps its arrival coordinates through waits as well as delays.
        const target = hop.leave || hop.to
        const stay = hop.wait > 0 && carries(target, hop.action, hop.wait) ? reachPoint(flight, target, null, time) : hop.leave && hop.leave.key !== hop.to.key ? reachPoint(flight, hop.leave, null, run.end.time) : run.end

        at = { Xcor: stay.Xcor, Ycor: stay.Ycor }

        if (stay !== run.end && stay.record) {
          records.push(stay.record)
        }

        time += jumpOut(hop)
        // The fleet leaves for the next place from one that is not worked out.
        lost = lost || records.slice(flownTo).some(refused)
        within = within || records.slice(flownTo).some((record) => refused(record) && !pastYear(record, leaves))
      })

      cycles.push({ km: kms, flights: flown, records: records.slice(mark) })

      if (cycle === 0) {
        firstSeconds = time - flight.gameTime
      }

      // A cycle that kept a saved position makes the year static (its mean is the saved one), so the cycles after it add no figure. One that only a place past the end of the year stops is left out instead: the year rests on the whole cycles before it, and only the ways of it that were flown still count for the longest.
      if (cycles[cycles.length - 1].records.some(refused)) {
        if (cycle && !within) {
          cycles.pop()
          records.length = mark
          last = reached
        }

        break
      }

      covered = time - flight.gameTime
    }

    return { records, cycles, firstSeconds, covered: last ? covered : time - flight.gameTime, last, exact: !clock || clock.exact }
  }

  const high = flyYear('hi')
  const low = high.exact ? null : flyYear('lo')
  const years = low ? [high, low] : [high]
  const unmovedFirst = (list) => [...list.filter((record) => record.basis !== POSITION_BASIS.PROPAGATED), ...list.filter((record) => record.basis === POSITION_BASIS.PROPAGATED)]
  const everything = [...departure, ...years.flatMap((year) => year.records)]
  const capped = everything.some((record) => record.moves !== false) && years.some((year) => year.cycles.length >= MAX_CYCLES && year.covered < horizon)
  const unmoved = capped || everything.some(refused)
  const reasons = [...new Set([...(capped ? ['cycles-capped'] : []), ...refusalsOf(everything)])].sort()
  const served = [...new Map([...walks.flatMap((hop) => [hop.from, hop.to, hop.leave]), ...heldRuns.flatMap((run) => run.points)].map((point) => (point ? endpointOf(point) : null)).filter((endpoint) => endpoint && isServed(endpoint, { facts, adapters })).map((endpoint) => [endpoint.key, endpoint])).values()]
  const kept = unmoved ? served.map(keptWith(everything, facts, capped ? ['cycles-capped'] : [])) : []
  const flownPositions = summarisePositions(unmoved ? [...unserved, ...kept] : [...unserved, ...unmovedFirst(everything)], { merge: true })
  const status = unmoved || flownPositions.mode === ROUTE_MODE.STATIC ? 'static' : 'propagated'
  // A first cycle that is a range stands on one basis at both ends: the saved positions where the year keeps them.
  const firstHeld = Boolean(low) && unmoved
  const sum = (list) => list.reduce((total, value) => total + value, 0)
  const firstOf = (year) => ({ km: year.cycles[0].km, kmTotal: sum(year.cycles[0].km), seconds: year.firstSeconds })
  const heldFlights = heldRuns.map((run) => run.flights)
  const yearOf = (year) => {
    const all = year.cycles.flatMap((cycle) => cycle.km)

    return { cycles: year.cycles.length, hops: all.length, meanKm: status === 'static' ? staticMean : sum(all) / all.length, flights: status === 'static' ? heldFlights : heldFlights.map((flights, hop) => flights.map((_km, flight) => year.cycles.reduce((total, cycle) => total + cycle.flights[hop][flight], 0) / year.cycles.length)), covered: year.covered, leftOut: status === 'propagated' && year.last !== null }
  }
  const moving = low && status === 'propagated' ? low : null
  const leftOver = status === 'propagated' ? years.flatMap((year) => (year.last ? [year.last] : [])) : []
  const flownCycles = status === 'propagated' ? [...years.flatMap((year) => year.cycles.map((cycle) => cycle.km)), ...leftOver] : [held]
  const longestWays = held.map((_km, hop) => flownCycles.reduce((most, kms) => Math.max(most, kms[hop]), 0))
  const longest = { ways: longestWays, trip: sum(longestWays), last: !leftOver.length ? null : leftOver.every((ways) => !ways.includes(null)) ? 'whole' : leftOver.some((ways) => ways[0] !== null) ? 'part' : 'none' }

  return {
    speed: flight.speed,
    first: { ...firstOf(high), ...(firstHeld ? { km: held, kmTotal: sum(held) } : {}), low: moving && firstOf(moving), positions: firstHeld ? flownPositions : summarisePositions([...unserved, ...unmovedFirst([...departure, ...years.flatMap((year) => year.cycles[0].records)])], { merge: true }) },
    annual: { status, reasons: unmoved ? (reasons.length ? reasons : ['propagation-unavailable']) : [], compared: status === 'propagated' || unmoved, ...yearOf(high), low: moving && yearOf(moving), longest, positions: flownPositions },
    static: { km: held, flights: heldFlights, meanKm: staticMean },
  }
}

// The rules of a planned route: its totals, the speed and time it is flown at, the stops' options and the figures drawn from them. The rules of one route's jumps and distance are in utilities/jump-graph.js.
const PLAN_VERSIONS = ['3.3.x']
const SECONDS_PER_DAY = 86400
const ROUTE_INPUTS = ['the explored jump points', 'their positions']

registerRule({
  id: 'route.travelTime',
  versions: ['x'],
  units: 'days',
  verification: 'estimated',
  structure: ['route.distanceKm', 'route.effectiveSpeed'],
  note: 'The route\'s distance divided by one speed, in the unit that reads best. A transit takes no time, and the jump shock a fleet waits out after each and the nebula speed caps are not in this figure: the jump wait and the elapsed time count them where the fleet\'s crew is read. Refuelling is left out, so the figure is not compared with times the game stores.',
  assumptions: ['one speed all the way', 'no nebula limits or refuelling stops'],
})

registerRule({
  id: 'route.effectiveSpeed',
  versions: PLAN_VERSIONS,
  units: 'km/s',
  verification: 'assumed',
  structure: ['FCT_ShipClass.MaxSpeed', 'FCT_Fleet.Speed'],
  note: 'The speed a route is flown at: the one entered here or taken from a fleet, otherwise the middle top speed of the ship classes in service that can move, or the slower of the middle two when there is an even number of classes. With neither there is no speed and no travel time.',
  assumptions: ['the speed entered here, or the middle top speed of the classes in service that can move, or the slower of the middle two when there is an even number of classes'],
})

registerRule({
  id: 'route.stabilisedJumps',
  versions: PLAN_VERSIONS,
  units: 'jumps',
  verification: 'confirmed',
  structure: ['FCT_JumpPoint.JumpGateStrength', 'FCT_LagrangePoint'],
  note: 'Counts of the route\'s steps from the save: the jumps made through a stabilised jump point (gate strength above 0) and the systems where the route jumps between Lagrange points.',
})

registerRule({
  id: 'route.reachableCount',
  versions: PLAN_VERSIONS,
  units: 'systems',
  verification: 'confirmed',
  structure: ['FCT_RaceSysSurvey', 'FCT_JumpPoint', 'FCT_RaceJumpPointSurvey.Explored'],
  note: 'Counts of the known systems by how an explored route from the first stop meets them: reached, avoided by an option, cut off by an option or out of reach. Which systems an option avoids is its own rule.',
  assumptions: ['the avoid and transit options chosen here'],
})

registerRule({
  id: 'route.avoidance',
  versions: PLAN_VERSIONS,
  units: 'systems',
  verification: 'assumed',
  structure: ['FCT_RaceSysSurvey.DangerRating, NoAutoRoute, MilitaryRestrictedSystem, ControlRaceID', 'FCT_ShipClass.ProtectionValue', 'FCT_AlienRace.TradeTreaty', 'FCT_RaceJumpPointSurvey.MilitaryRestricted', 'FCT_JumpPoint.JumpGateStrength'],
  note: 'The movement settings of a fleet applied to a route: a system is avoided for a danger rating the protection value of the race\'s ships there does not outweigh, for an alien owner without a trade treaty, for the no auto-route flag or, for civilian shipping, for military restriction; a jump point is left out unless stabilised or unrestricted when those options are on. The settings are the player\'s choice, and the danger rule itself is not checked against saved routes.',
  assumptions: ['a system or jump point whose flag or rating the save does not hold is avoided, since a fleet entering it unchecked could be unsafe', 'a system with no ships of the race has a protection value of 0'],
})

registerRule({
  id: 'route.detailTotal',
  versions: PLAN_VERSIONS,
  units: 'km',
  verification: 'confirmed',
  structure: ['route.distanceKm'],
  note: 'The distance flown so far. Where exploration is incomplete, the subtotal counts only the legs with a known route. A missing stop or an excluded leg leaves the total unavailable.',
})

registerRule({
  id: 'route.reachShade',
  versions: PLAN_VERSIONS,
  units: 'shade',
  verification: 'assumed',
  note: 'A display scale, not a game rule: a reachable system\'s shade fades with its distance (or jumps) from the first stop as a share of the farthest reachable system\'s, and a stop, a system on the route, an avoided system and one out of reach each have their own colour or size.',
  assumptions: ['shades and sizes are a display choice'],
})

// A distance in km as a result: the confirmed arithmetic over the route's positions, unavailable for a figure that is not a number. `positions` (a summary of utilities/route-position.js) makes it an estimate when an endpoint moves or is not known.
export const distanceResult = (km, missing = 'the route\'s distance', positions = null) => withPositions(Number.isFinite(km) ? ofRule({ rule: 'route.distanceKm', value: km, inputs: { present: ROUTE_INPUTS } }) : unavailable({ rule: 'route.distanceKm', missing: [missing] }), positions)

// The speed a route is flown at, as a result: `speed` is the one entered or taken from a fleet (a number above 0), else the median of `classSpeeds` (the top speeds of the classes in service that move, fastest first). With neither, unavailable: there is no default speed.
export const flightSpeed = (speed, classSpeeds) => {
  if (speed > 0) {
    return ofRule({ rule: 'route.effectiveSpeed', value: speed, inputs: { present: ['the speed entered'] }, assumptions: ['the speed entered here is flown the whole way'] })
  }

  const speeds = classSpeeds.filter((value) => Number.isFinite(value) && value > 0)

  if (!speeds.length) {
    return unavailable({ rule: 'route.effectiveSpeed', missing: ['a speed (none entered, and the race has no ship class in service that moves)'] })
  }

  return ofRule({ rule: 'route.effectiveSpeed', value: speeds[Math.floor(speeds.length / 2)], inputs: { present: ['the ship classes\' top speeds'] }, assumptions: ['the median top speed of the classes in service'] })
}

// The time to fly `distance` (a result in km) at `speed` (`effectiveSpeed`'s result), in days; unavailable when either is. A distance of 0 is a real 0 days.
export const travelTime = (distance, speed) => combine({ rule: 'route.travelTime', parts: { distance, speed }, compute: (values) => values.distance / values.speed / SECONDS_PER_DAY })

// The options of a plan as a search takes them, from `options` { gatesOnly, civilian } and the jump points: `canTransit(jumpPoint)` and `assumptions`, the jump points whose gate strength or restriction the save lacks being treated as not transitable while an option that reads it is on.
export const transitOptions = (options, jumpPoints) => {
  const { gatesOnly, civilian } = options
  const unknownGates = gatesOnly ? jumpPoints.filter((jumpPoint) => !Number.isFinite(jumpPoint.JumpGateStrength)).length : 0
  const unknownRestrictions = civilian ? jumpPoints.filter((jumpPoint) => jumpPoint.MilitaryRestricted === null || jumpPoint.MilitaryRestricted === undefined).length : 0
  const assumptions = []

  if (unknownGates) {
    assumptions.push(`${unknownGates} ${unknownGates === 1 ? 'jump point has' : 'jump points have'} no gate strength in the save and ${unknownGates === 1 ? 'is' : 'are'} not taken as stabilised`)
  }

  if (unknownRestrictions) {
    assumptions.push(`${unknownRestrictions} ${unknownRestrictions === 1 ? 'jump point has' : 'jump points have'} no restriction flag in the save and ${unknownRestrictions === 1 ? 'is' : 'are'} taken as restricted`)
  }

  return {
    canTransit: (jumpPoint) => (!gatesOnly || jumpPoint.JumpGateStrength > 0) && (!civilian || jumpPoint.MilitaryRestricted === 0 || jumpPoint.MilitaryRestricted === false),
    assumptions,
  }
}

const flagOf = (value) => (value === null || value === undefined ? null : Boolean(value))

// The protection value of the race's ships in a system, or null when it is not known: 0 for a system with none of the race's ships, the sum when every ship's class has a value, null when some do not. `system`: { Protection, ProtectionShips, ProtectionKnown }, the sum and the counts of the race's ships there and of those whose class has a protection value.
const systemProtection = (system) => {
  if (!Number.isFinite(system.ProtectionShips)) {
    return null
  } else if (!system.ProtectionShips) {
    return 0
  }

  return system.ProtectionKnown >= system.ProtectionShips && Number.isFinite(system.Protection) ? system.Protection : null
}

// Why a route may not enter a system with `options` { avoidDanger, avoidAlien, skipNoAutoRoute, civilian }, as { reason, assumed, option }, or null when it may. `reason` is the text; `assumed` is true when the save lacks what the test reads, so the system is avoided on an assumption; `option` is the key of the option responsible. `number(n)` writes a rating. `system`: { NoAutoRoute, DangerRating, Controller, ControlKnown, TradeTreaty, MilitaryRestrictedSystem } and what `systemProtection` reads.
export const avoidance = (system, options, number = String) => {
  if (options.skipNoAutoRoute) {
    const flag = flagOf(system.NoAutoRoute)

    if (flag === null) {
      return { reason: 'No auto-route flag not in the save', assumed: true, option: 'skipNoAutoRoute' }
    } else if (flag) {
      return { reason: 'No auto-route', assumed: false, option: 'skipNoAutoRoute' }
    }
  }

  if (options.avoidDanger) {
    if (!Number.isFinite(system.DangerRating)) {
      return { reason: 'Danger rating not in the save', assumed: true, option: 'avoidDanger' }
    } else if (system.DangerRating > 0) {
      const protection = systemProtection(system)

      if (protection === null) {
        return { reason: `Danger rating ${number(system.DangerRating)}, protection of the race's ships not known`, assumed: true, option: 'avoidDanger' }
      } else if (protection <= system.DangerRating) {
        return { reason: `Danger rating ${number(system.DangerRating)}`, assumed: false, option: 'avoidDanger' }
      }
    }
  }

  if (options.avoidAlien) {
    if (system.ControlKnown === false || system.ControlKnown === 0) {
      return { reason: 'Owner not in the save', assumed: true, option: 'avoidAlien' }
    } else if (system.Controller) {
      const treaty = flagOf(system.TradeTreaty)

      if (treaty === null) {
        return { reason: `Held by ${system.Controller}, trade treaty not in the save`, assumed: true, option: 'avoidAlien' }
      } else if (!treaty) {
        return { reason: `Held by ${system.Controller}`, assumed: false, option: 'avoidAlien' }
      }
    }
  }

  if (options.civilian) {
    const flag = flagOf(system.MilitaryRestrictedSystem)

    if (flag === null) {
      return { reason: 'Military restriction not in the save', assumed: true, option: 'civilian' }
    } else if (flag) {
      return { reason: 'Military restricted', assumed: false, option: 'civilian' }
    }
  }

  return null
}

// Only routed legs contribute to the lower bound. An unavailable leg invalidates it even when other legs are merely unexplored.
const routeTotal = (rule, known, gaps, assumptions = []) => gaps.length ? sumLearnt({ rule, results: known ? [known, ...gaps] : gaps, assumptions }) : known

export const planResults = (plan, assumptions = []) => {
  if (!plan.legs.length) return null

  const gaps = plan.missing ? plan.legs.filter((leg) => !leg.route).map((leg) => leg.gap) : []
  const routed = plan.legs.length > gaps.length
  const made = (rule, value) => routeTotal(rule, routed ? ofRule({ rule, value, inputs: { present: ROUTE_INPUTS }, assumptions }) : null, gaps, routed ? [] : assumptions)
  const jumps = made('route.jumps', plan.jumps)
  const km = withPositions(made('route.distanceKm', plan.km), plan.positions)

  if (!plan.time) return { jumps, km }

  const timed = (result) => withPositions(routeTotal(result.rule.id, routed ? result : null, gaps), plan.positions)
  const time = plan.time

  const end = gaps.length ? 'lo' : 'hi'

  return { jumps, km, time: { wait: timed(waitResult(time.wait, time.missing, end)), elapsed: timed(elapsedResult(time.total, time.missing, end)) } }
}

// A flight without a known wait stays an estimate, with its hidden legs intact.
export const withoutWaits = (result, missing) => (!isAvailable(result) ? result : envelope({ value: result.value, status: weakestStatus([result.status, 'estimated']), rule: result.rule.id, inputs: { ...result.inputs, missing: [...result.inputs.missing, ...missing] }, units: result.units, assumptions: joinAssumptions(result.assumptions, 'the waits for the jump shock are not counted') }))

// The route's stabilised jumps and Lagrange steps as results: `steps` are the plan's steps. A jump point with no gate strength in the save is not counted as stabilised, which the result of the count says.
export const stepCounts = (steps) => {
  const jumps = steps.filter((step) => step.kind === 'jump')
  const unknown = jumps.filter((step) => !Number.isFinite(step.from.JumpGateStrength)).length
  const stabilised = jumps.filter((step) => step.from.JumpGateStrength > 0).length
  const lagrange = steps.filter((step) => step.via).length
  const make = (value) => (unknown ? envelope({ value, status: 'estimated', rule: 'route.stabilisedJumps', inputs: { present: ['the jump points\' positions'], missing: [`the gate strength of ${unknown} ${unknown === 1 ? 'jump point' : 'jump points'}`] }, assumptions: ['a jump point with no gate strength is not stabilised'] }) : ofRule({ rule: 'route.stabilisedJumps', value, inputs: { present: ['the jump points\' gate strengths'] } }))

  return { stabilised: make(stabilised), lagrange: ofRule({ rule: 'route.stabilisedJumps', value: lagrange, inputs: { present: ['the Lagrange points'] } }) }
}

// `skipped` holds the results of earlier legs that could not be flown.
export const detailTotal = (total, skipped, positions = null) => withPositions(routeTotal('route.detailTotal', ofRule({ rule: 'route.detailTotal', value: total, inputs: { present: ROUTE_INPUTS } }), skipped), positions)
