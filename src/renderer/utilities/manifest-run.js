import { freightRunProblem, SECONDS_PER_YEAR } from './transport'
import { freighterRoute } from './tug-packages'
import { outpostInventory, outpostStages } from './outpost-kit'

const empty = (status, note = '') => ({ status, note, timeLow: null, time: null, handlingSeconds: null, fuel: null, pointsPerYearPerBP: null })

// A load order times the free points before it runs; an unload order times the points actually on board. On arrival, unload minerals together and installations together.
const ordersOf = (loads) => {
  const load = []
  let minerals = 0
  let installations = 0

  for (const item of loads) {
    load.push(item.freeBefore)
    if (item.kind === 'mineral') {
      minerals += item.points
    } else {
      installations += item.points
    }
  }

  return { load, unload: [installations, minerals].filter((points) => points > 0) }
}

const timeManifest = (plan, route, build, stages = plan.groups, { ship, endpoints } = {}) => {
  if (plan.status === 'empty') {
    return { ...empty('empty'), timeLow: 0, time: 0, handlingSeconds: 0, fuel: 0 }
  } else if (plan.status !== 'ok') {
    return empty(plan.status)
  } else if (!route.tripFor) {
    return empty(route.status, route.note)
  }

  let timeLow = 0
  let time = 0
  let handlingSeconds = 0
  let fuel = 0

  let firstTrip = 1
  for (const stage of stages) {
    const stops = endpoints && { origin: { ...endpoints.origin, service: stage.origin }, destination: { ...endpoints.destination, service: stage.destination } }
    const problem = stops && freightRunProblem([ship], stops)

    if (problem) return empty(problem.status, `Trip ${firstTrip}: ${problem.note}`)

    const trip = route.tripFor(ordersOf(stage.loads), stops)

    if (trip.status === 'range') {
      return empty('range', 'The round trip needs more fuel than the hull can carry.')
    } else if (trip.status !== 'ok') {
      return empty(trip.status === 'none' || trip.status === 'unsupported' ? 'unknown' : trip.status, trip.problems.map(({ text }) => text).join('; '))
    }

    timeLow += trip.tripSecondsLow * stage.count
    time += trip.tripSeconds * stage.count
    handlingSeconds += trip.handlingSeconds * stage.count
    fuel += trip.fuelPerTrip * stage.count
    firstTrip += stage.count
  }

  const efficiency = (plan.points / time) * SECONDS_PER_YEAR / build

  return { status: 'ok', note: '', timeLow, time, handlingSeconds, fuel, pointsPerYearPerBP: build > 0 && Number.isFinite(efficiency) ? efficiency : null }
}

export const manifestRuns = (cls, plans, options) => {
  const { whole, fractional } = plans
  const route = whole.status === 'ok' || fractional.status === 'ok' ? freighterRoute({ ...cls, CargoCapacity: cls.CargoHoldPoints }, options) : null

  return { whole: timeManifest(whole, route, cls.Cost), fractional: timeManifest(fractional, route, cls.Cost) }
}

export const outpostRuns = (cls, plans, options, stock) => {
  const ship = { ...cls, CargoCapacity: cls.CargoHoldPoints }
  const { endpoints } = options
  const run = (plan) => {
    if (plan.status === 'empty') return timeManifest(plan, null, cls.Cost)
    if (endpoints.destination?.colony === false) return empty('blocked', `${endpoints.destination.place} has no colony. Cargo cannot found one, and a cargo shuttle station cannot help unload the shipment carrying it.`)
    if (!plan.groups.length) return empty(plan.status)
    if (!endpoints.origin || !endpoints.destination) return empty('unknown', 'Select a colony at each end of the run.')

    const inventory = outpostInventory(plan, stock?.origin).filter((_, i) => plan.lines[i].quantity > 0)
    const stages = outpostStages(plan, stock)
    const current = { origin: endpoints.origin && { ...endpoints.origin, service: stages[0].origin }, destination: endpoints.destination && { ...endpoints.destination, service: stages[0].destination } }
    const initial = freightRunProblem([ship], current)
    if (initial?.status === 'blocked') return empty('blocked', `Trip 1: ${initial.note} A cargo shuttle station in the hold cannot provide service on this trip.`)
    if (inventory.some(({ short }) => short > 0)) return empty('blocked', 'The origin has fewer installations than the kit requests.')
    if (inventory.some(({ available }) => !Number.isFinite(available))) return empty('unknown', 'The origin’s installation stock is not known.')
    if (plan.status !== 'ok') return empty(plan.status)

    const route = freighterRoute(ship, { ...options, endpoints: current })
    const result = timeManifest(plan, route, cls.Cost, stages, { ship, endpoints: current })
    if (result.status !== 'ok' || stages[0].destination !== false) return result

    let trip = 1
    for (const stage of stages) {
      if (stage.destination === true) return { ...result, note: `Shuttle service at the destination starts on trip ${trip}.` }
      trip += stage.count
    }

    return result
  }

  return { whole: run(plans.whole), fractional: run(plans.fractional) }
}
