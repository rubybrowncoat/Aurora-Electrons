import { SECONDS_PER_YEAR } from './transport'
import { freighterRoute } from './tug-packages'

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

const timeManifest = (plan, route, build) => {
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

  for (const group of plan.groups) {
    const trip = route.tripFor(ordersOf(group.loads))

    if (trip.status === 'range') {
      return empty('range', 'The round trip needs more fuel than the hull can carry.')
    } else if (trip.status !== 'ok') {
      return empty(trip.status === 'none' || trip.status === 'unsupported' ? 'unknown' : trip.status, trip.problems.map(({ text }) => text).join('; '))
    }

    timeLow += trip.tripSecondsLow * group.count
    time += trip.tripSeconds * group.count
    handlingSeconds += trip.handlingSeconds * group.count
    fuel += trip.fuelPerTrip * group.count
  }

  const efficiency = (plan.points / time) * SECONDS_PER_YEAR / build

  return { status: 'ok', note: '', timeLow, time, handlingSeconds, fuel, pointsPerYearPerBP: build > 0 && Number.isFinite(efficiency) ? efficiency : null }
}

export const manifestRuns = (cls, plans, options) => {
  const { whole, fractional } = plans
  const route = whole.status === 'ok' || fractional.status === 'ok' ? freighterRoute({ ...cls, CargoCapacity: cls.CargoHoldPoints }, options) : null

  return { whole: timeManifest(whole, route, cls.Cost), fractional: timeManifest(fractional, route, cls.Cost) }
}
