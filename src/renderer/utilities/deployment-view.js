// What the Deployment Planner draws of an evaluation (utilities/deployment-plan.js): the tiles, the checklist, the ships, the timeline and the legs. It picks figures, names the ships behind them and puts their states into words, so the page and a check read the same rows. The figures are those of the evaluation. One rule is added here: what can still be told once the fleet flies on fuel that only a tanker may have given (`withDoubt`).
//
// A figure stays a provenance result until a component writes it. One that is not known keeps its reason and is never written as 0.

import { doubtOf } from './carrier-readiness'
import { BUDGETS, checkOf, deploymentSeries, limitOf, limitingAfter } from './deployment-plan'
import { EXEMPT } from './maintenance-pools'
import { countText } from './math'
import { isAvailable, sumResults, unavailable, valueOrNull } from './provenance'

const NAMES_SHOWN = 3
// The ships that are exempt from maintenance are few, and the page has no other list of them.
export const EXEMPT_NAMES_SHOWN = 10

export const BUDGET_WORDS = Object.freeze({
  fuel: Object.freeze({ label: 'Fuel aboard', short: 'Fuel', digits: 0 }),
  supplies: Object.freeze({ label: 'Maintenance supplies', short: 'Supplies', digits: 1 }),
  deployment: Object.freeze({ label: 'Deployment', short: 'Deployment', digits: 1 }),
  fuelFull: Object.freeze({ label: 'Fuel from full tanks', short: 'Full tanks', digits: 0 }),
  classLife: Object.freeze({ label: 'Class life', short: 'Class life', digits: 2 }),
})

export const STATUS_WORDS = Object.freeze({
  met: Object.freeze({ text: 'Met', color: 'success', icon: 'mdi-check-circle-outline' }),
  'not-met': Object.freeze({ text: 'Not met', color: 'error', icon: 'mdi-alert-circle-outline' }),
  unknown: Object.freeze({ text: 'Unknown', color: 'warning', icon: 'mdi-help-circle-outline' }),
  none: Object.freeze({ text: 'Not limited', color: undefined, icon: 'mdi-minus-circle-outline' }),
})

// The budgets that count towards the verdict.
const COUNTED = BUDGETS.filter(({ hypothetical, yardstick }) => !hypothetical && !yardstick).map(({ key }) => key)

export const sentence = (text) => text.replace(/^./, (letter) => letter.toUpperCase())

// "A, B, C and 4 more", with every name where that is no longer.
export const nameList = (names, shown = NAMES_SHOWN) => {
  const full = names.length > 1 ? `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}` : names[0] || ''

  if (names.length <= shown) return full
  const short = `${names.slice(0, shown).join(', ')} and ${names.length - shown} more`

  return full.length <= short.length ? full : short
}

// The ships that share a reason under one line: [{ reason, names, text }].
export const byReason = (list, shown) => {
  const groups = new Map()

  list.filter(({ reason }) => reason).forEach(({ name, reason }) => groups.set(reason, [...(groups.get(reason) || []), name]))

  return [...groups].map(([reason, names]) => ({ reason, names, text: `${nameList(names, shown)}: ${reason.replace(/\.$/, '')}.` }))
}

// Whether maintenance leaves the ship out.
export const isExempt = ({ clock }) => clock.mode === 'skipped'

// Whether the page still waits for a destination, a start or a duration, which is no fault of the ships.
export const isPending = ({ status }) => status === 'incomplete'

// ---- Doubt -------------------------------------------------------------------------------------------------------------

const DAY = 86400
const TOLERANCE = 1e-9

// The bound a budget's figures rest on after a transfer that may not be done, or null.
const boundOf = ({ fuelBound, fuelFullBound, suppliesBound }, key) => (key === 'supplies' ? suppliesBound : key === 'fuelFull' ? fuelFullBound : key === 'fuel' ? fuelBound : null)

// Whether the day `days` of the mission is only planned, because nothing tells that the fleet gets past the doubt before it.
export const isPlanned = ({ doubt }, days) => Boolean(doubt) && days !== null && days > doubt.days * (1 + TOLERANCE)

// Whether a figure of the budget `key` on the day `days` is only the most it can be. The same goes for a day the budget runs out on. A fleet that is stranded in the doubt gets no leave, so its deployment limit comes no later than planned.
export const isMost = (evaluation, key, days) => {
  if (key === 'deployment') return isPlanned(evaluation, days)
  const bound = boundOf(evaluation, key)

  return Boolean(bound) && days !== null && days * DAY > bound.seconds * (1 + TOLERANCE)
}

// The evaluation as the page tells it, which every section reads. Once a ship needs fuel that only a tanker may have given (`doubtOf`), nothing says that the fleet gets on. From there on:
// - the clocks, rates, months and supplies are unknown with that reason, and so is what a later stop gives. The fuel stays an upper bound.
// - a budget that ran out before then stays not met. So does fuel that falls short with all the tanker can give, and a deployment limit the plan reaches, which a fleet without leave reaches no later. A stop on the way there that refuels and gives leave can last longer than planned, and leaves the limit unknown. Every other budget is unknown, with the ships that limit it and the checklist told anew.
// `doubt` is { seconds, days, reason, ship, drawn }, `drawn` the ship to draw for each budget up to there. A fleet that is dry or lost sight of before then keeps its evaluation.
export const withDoubt = (evaluation) => {
  const found = evaluation.ships.length ? doubtOf(evaluation) : null

  if (!found) return evaluation
  const { mission, voyage, blind, fleet } = evaluation
  const { segments } = mission
  const past = (seconds) => seconds === null || seconds > found.seconds * (1 + TOLERANCE)

  if ([segments[segments.length - 1].endSeconds, voyage.stop && voyage.stop.seconds, blind && blind.seconds].some((seconds) => seconds !== null && !past(seconds))) return evaluation
  const { reason } = found
  const lost = (result) => (isAvailable(result) ? unavailable({ rule: result.rule.id, missing: [reason], units: result.units }) : result)
  const lostIn = (figures, keys) => ({ ...figures, ...Object.fromEntries(keys.map((key) => [key, lost(figures[key])])) })
  const end = segments[segments.length - 1].endSeconds
  const inTime = (lasts) => isAvailable(lasts) && !past(lasts.value * DAY)
  const visits = segments.filter(({ kind }) => kind === 'stop')
  // Whether an earlier stop at the same place has a transfer that may not be done, so that what is left there then is not known.
  const isOpenBefore = (visit) => visits.slice(0, visits.indexOf(visit)).some(({ place, services }) => place.name === visit.place.name && services.some(({ permission, bound }) => permission === 'allowed' && bound === 'at-least'))
  // Whether a stop the fleet may never get to could give something for an order, which a place that cannot serve it does not.
  const mayGive = (visit, order) => past(visit.startSeconds) && visit.asked.includes(order) && (isOpenBefore(visit) || !visit.services.some(({ key, permission }) => key === order && permission === 'blocked'))
  // Whether a refill of more than is planned could bring the crews more leave before `seconds`.
  const mayRest = (seconds) => visits.some((visit) => mayGive(visit, 'refuel') && (visit.startSeconds === null || visit.startSeconds < seconds) && !(visit.leave && visit.leave.gives === false))
  // The day of a deployment limit is told too while the plan reaches it and nothing can move it back.
  const inPlan = (lasts) => isAvailable(lasts) && (inTime(lasts) || (end !== null && lasts.value * DAY <= end && !mayRest(lasts.value * DAY)))
  const standsAnyway = (key, lasts) => key === 'fuel' || (key === 'deployment' && inPlan(lasts))
  const budgetOf = (key, budget, now) => {
    const { state, status, required, actual, lasts } = budget
    const known = inTime(lasts)

    if (key === 'fuelFull' || state === 'unlimited' || (state === 'unknown' && status === 'unknown') || (status === 'not-met' && (known || standsAnyway(key, lasts)))) return budget

    return { state: known ? 'limited' : 'unknown', status: 'unknown', reason, required: key === 'fuel' ? required : lost(required), actual: key === 'supplies' ? now : actual, actualBound: key === 'fuel' && budget.actualBound, lasts: known ? lasts : lost(lasts) }
  }
  // What is taken in all is unknown where a stop the fleet may never get to could give more of it.
  const takenIn = (order) => (visits.some((visit) => mayGive(visit, order)) ? ['received'] : [])
  const stopOf = (stop, index) => {
    const { startSeconds, endSeconds } = visits[index]
    const comes = past(startSeconds)
    const keys = [...(comes ? ['arrival'] : []), ...(past(endSeconds) ? ['departure'] : [])]

    return {
      ...stop,
      fuel: lostIn(stop.fuel, mayGive(visits[index], 'refuel') ? ['received'] : []),
      supplies: lostIn(stop.supplies, [...keys, ...(mayGive(visits[index], 'resupply') ? ['received'] : [])]),
      clock: lostIn(stop.clock, keys),
      deployment: lostIn(stop.deployment, keys),
      budgets: Object.fromEntries(Object.entries(stop.budgets).map(([key, budget]) => [key, key !== 'fuelFull' && budget.state === 'limited' && !(key === 'deployment' ? inPlan : key === 'fuel' ? (lasts) => isAvailable(lasts) && (inTime(lasts) || (end !== null && lasts.value * DAY <= end)) : inTime)(budget.lasts) ? { state: 'unknown', reason, lasts: null } : budget])),
    }
  }
  const taken = takenIn('refuel')
  const stores = ['use', 'end', ...takenIn('resupply')]
  const ships = evaluation.ships.map((ship) => ({
    ...ship,
    fuel: lostIn(ship.fuel, taken),
    supplies: lostIn(ship.supplies, stores),
    clock: { ...lostIn(ship.clock, ['end', 'lifeShare']), clearAt: past(ship.clock.clearAt) ? null : ship.clock.clearAt },
    failure: lostIn(ship.failure, ['rateEnd', 'chanceEnd', 'rateWorst']),
    deployment: lostIn(ship.deployment, ['end', 'shareEnd', ...(inPlan(ship.deployment.crossing) ? [] : ['crossing'])]),
    budgets: Object.fromEntries(Object.entries(ship.budgets).map(([key, budget]) => [key, budgetOf(key, budget, ship.supplies.now)])),
    stops: ship.stops.map(stopOf),
  }))
  const limiting = Object.fromEntries(BUDGETS.map((budget) => [budget.key, limitOf(ships, budget)]))
  const checklist = BUDGETS.filter(({ yardstick }) => !yardstick).map((budget) => checkOf(ships, budget, limiting[budget.key]))
  const leftOpen = (visit) => visit.services.map((service) => {
    if (service.permission === 'blocked' && !isOpenBefore(visit)) return service

    return { ...service, ...(service.permission === 'blocked' ? { permission: 'unknown', reason } : {}), ...(service.left ? { left: { ...service.left, value: null, reason } } : {}) }
  })

  return {
    ...evaluation,
    doubt: { ...found, days: found.seconds / DAY, drawn: Object.fromEntries(BUDGETS.map(({ key }) => [key, evaluation.limiting[key].ship])) },
    mission: { ...mission, segments: segments.map((segment) => (segment.kind !== 'stop' ? segment : { ...segment, limiting: limitingAfter(ships, visits.indexOf(segment)), ...(segment.startSeconds !== null && past(segment.startSeconds) ? { reached: segment.reached && null, services: leftOpen(segment) } : {}) })) },
    ships,
    fleet: { fuel: lostIn(fleet.fuel, taken), supplies: lostIn(fleet.supplies, stores) },
    limiting,
    checklist,
    verdict: checklist.some(({ status, hypothetical }) => status === 'not-met' && !hypothetical) ? 'not-met' : 'unknown',
  }
}

const UNTOLD = Object.freeze(['supplies', 'clock', 'months', 'share'])

// The lines of the timeline, with the moment the doubt begins as an exact evaluated point and a mark of its own. Those of the supplies, the clocks and the months end there.
export const toldSeries = (evaluation) => {
  const { doubt } = evaluation
  const series = deploymentSeries(evaluation, { keys: timelineKeys(evaluation), extraTimes: doubt ? [doubt.seconds] : [] })

  if (!series || !doubt) return series
  const { days } = series
  const endMask = (values, ends) => (ends ? values.map((value, index) => (days[index] > doubt.days * (1 + TOLERANCE) ? null : value)) : values)
  const linesOf = (lines) => Object.fromEntries(Object.entries(lines).map(([key, values]) => [key, Array.isArray(values) ? endMask(values, UNTOLD.includes(key)) : values]))

  return { days, marks: [...series.marks, { key: 'doubt', days: doubt.days }], fleet: linesOf(series.fleet), ships: series.ships.map(linesOf) }
}

// The reasons a figure is unknown for, as one text.
const whyUnknown = ({ inputs: { missing } }) => missing.join('; ')

// ---- Checklist ---------------------------------------------------------------------------------------------------------

const ORDER = ['fuel', 'supplies', 'deployment', 'fuelFull']

// What nothing can be told after, a stop or a doubt, in the budgets that are unknown for it: { reason, names, all }, or null. The checklist tells it once for all of them.
export const checklistCause = (evaluation) => {
  const { checklist, ships, blind, doubt } = evaluation
  const cause = blind || doubt
  const without = cause ? checklist.filter(({ status }) => status === 'unknown').flatMap(({ unknown }) => unknown.filter(({ reason }) => reason === cause.reason).map(({ name }) => name)) : []
  const names = ships.map(({ name }) => name).filter((name) => without.includes(name))

  return names.length ? { reason: cause.reason, names, all: names.length === ships.length } : null
}

// The checklist with the full tanks last, each line with the days its limiting ship lasts and why a line is unknown or not limited.
export const checklistRows = (evaluation) => {
  const { checklist, limiting, ships } = evaluation
  const cause = checklistCause(evaluation)
  const classOf = new Map(ships.map(({ key, ShipClassID, className }) => [key, { ShipClassID, className }]))

  return ORDER.map((key) => checklist.find((item) => item.key === key)).filter(Boolean).map((item) => ({
    ...item,
    ...BUDGET_WORDS[item.key],
    ...STATUS_WORDS[item.status],
    failing: item.short,
    // The ships that need no supplies for upkeep or failures by a rule of the game.
    exempt: item.key === 'supplies' ? ships.filter(isExempt).length : 0,
    // Beside other ships a figure needs the name of the ship it is of.
    figures: item.ship !== null && (ships.length === 1 || limiting[item.key].state === 'limited'),
    // Without a ship that runs out nothing limits the budget, and `unsure` names the ones it cannot be told for.
    limiter: limiting[item.key].state === 'limited' ? item.ship : null,
    unsure: limiting[item.key].state === 'unknown' ? limiting[item.key].unknown : [],
    shipClass: item.ship ? classOf.get(item.ship.key) : null,
    lasts: limiting[item.key].lasts,
    mostLasts: isAvailable(limiting[item.key].lasts) && isMost(evaluation, item.key, limiting[item.key].lasts.value),
    // What a ship has on its tightest stretch is only the most it can be when that stretch depends on a tanker or a supply ship.
    mostActual: Boolean(item.ship && isAvailable(item.actual) && ships.find(({ key }) => key === item.ship.key)?.budgets[item.key]?.actualBound),
    // When a budget runs out can be unknown though the mission itself is met.
    reasons: isPending(evaluation) ? [] : item.status !== 'none' && item.status !== 'unknown' ? byReason(ships.map(({ name, budgets }) => ({ name, reason: budgets[item.key].state === 'unknown' ? budgets[item.key].reason : '' }))) : item.status === 'none' ? byReason(ships.map(({ name, budgets }) => ({ name, reason: budgets[item.key].reason }))) : byReason(item.unknown.filter(({ reason }) => !cause || reason !== cause.reason)),
  }))
}

// ---- Ships -------------------------------------------------------------------------------------------------------------

// Whether a day of a route is past the end of the fuel, so that only the plan has it.
const isPastHalt = ({ mission }, halt, days) => mission.mode === 'route' && halt !== null && days > halt.days.value * (1 + 1e-9)

// The budget that ends first. In a duration the tanks stay as they are once the first ship is dry, so the others never run out of fuel. `most` marks a day that can only be earlier. On a route that is cut short, `planned` marks a day past the end of it, which is only that of the plan.
const firstLimit = ({ budgets }, evaluation, halt) => {
  const { mission, stop } = evaluation
  const level = stop && mission.mode === 'duration' && budgets.fuel.state === 'limited' && budgets.fuel.lasts.value > stop.days.value * (1 + 1e-9)
  const limited = COUNTED.filter((key) => budgets[key].state === 'limited' && !(level && key === 'fuel')).sort((a, b) => budgets[a].lasts.value - budgets[b].lasts.value)
  const unknown = COUNTED.filter((key) => budgets[key].state === 'unknown').map((key) => BUDGET_WORDS[key].short.toLowerCase())
  const days = limited.length ? budgets[limited[0]].lasts.value : null

  return { key: limited[0] || null, days, unknown, level, most: days !== null && isMost(evaluation, limited[0], days), planned: days !== null && isPastHalt(evaluation, halt, days) }
}

// Where the fleet gets no further: { ship, days, reason, full }, or null when it finishes the mission. `full` marks the end of full tanks, which cuts a route short while the fuel aboard is not known.
export const haltOf = ({ mission, ships, stop, stopFull }) => {
  if (stop) return { ...stop, full: false }
  const unstated = ships.some(({ fuel }) => valueOrNull(fuel.burn) > 0 && !isAvailable(fuel.now))

  return stopFull && mission.mode === 'route' && unstated ? { ...stopFull, full: true } : null
}

const FIRST_WORDS = Object.freeze({ fuel: 'runs out of fuel first', supplies: 'runs out of supplies first', deployment: 'reaches its deployment limit first' })

// What a link opened for the ship `key` says of it, or an empty text when it is not one of the mission. Beside other ships it tells the ship's own budgets apart from those of the fleet. `count(value, digits)` writes a figure.
export const shipFirst = (evaluation, key, count) => {
  const { ships } = evaluation
  const ship = ships.find((item) => item.key === key)

  if (!ship) return ''
  const { key: budget, days, unknown, planned, most } = firstLimit(ship, evaluation, haltOf(evaluation))
  const day = budget && `on day ${count(days, 1)}${most ? ' at the latest' : ''}${planned ? ' as planned' : ''}`
  const open = nameList(unknown)

  if (ships.length === 1) return [budget ? `${ship.name} ${FIRST_WORDS[budget]}, ${day}.` : unknown.length ? '' : `${ship.name} runs out of nothing on this mission.`, unknown.length ? `${sentence(open)} cannot be told.` : ''].filter(Boolean).join(' ')
  const own = budget ? `Of its own budgets, ${BUDGET_WORDS[budget].short.toLowerCase()} ends first${unknown.length ? ' of those that are known' : ''}, ${day}.${unknown.length ? ` When it runs out of ${open} is unknown.` : ''}` : unknown.length ? 'Which of its own budgets ends first is unknown.' : 'None of its own budgets ends on this mission.'

  return `Opened for ${ship.name}. ${own} The figures below are for the whole fleet of ${count(ships.length)} ships.`
}

// One row a ship. The numbers beside `ship` are what the table sorts by, null for one that is not known.
export const shipRows = (evaluation) => evaluation.ships.map((ship) => {
  const { limiting } = evaluation
  const halt = haltOf(evaluation)
  const first = firstLimit(ship, evaluation, halt)

  return {
    id: ship.key,
    name: ship.name,
    ship,
    first,
    limits: COUNTED.filter((key) => limiting[key].ship && limiting[key].ship.key === ship.key),
    firstDays: first.key ? first.days : first.unknown.length ? null : Number.MAX_VALUE,
    role: ship.roleText,
    burn: valueOrNull(ship.fuel.burn),
    fuelNow: valueOrNull(ship.fuel.now),
    fuelThere: valueOrNull(ship.fuel.destination),
    fuelEnd: valueOrNull(ship.fuel.end),
    fullEnd: valueOrNull(ship.fuel.full.end),
    suppliesNow: valueOrNull(ship.supplies.now),
    suppliesUse: valueOrNull(ship.supplies.use),
    suppliesEnd: valueOrNull(ship.supplies.end),
    fuelReceived: valueOrNull(ship.fuel.received),
    suppliesReceived: valueOrNull(ship.supplies.received),
    clock: valueOrNull(ship.clock.end) ?? valueOrNull(ship.clock.now),
    life: valueOrNull(ship.clock.life),
    rate: valueOrNull(ship.failure.rateEnd) ?? valueOrNull(ship.failure.rateNow),
    chance: valueOrNull(ship.failure.chanceEnd) ?? valueOrNull(ship.failure.chanceNow),
    months: valueOrNull(ship.deployment.end) ?? valueOrNull(ship.deployment.now),
    share: valueOrNull(ship.deployment.shareEnd) ?? valueOrNull(ship.deployment.shareNow),
    crossing: valueOrNull(ship.deployment.crossing),
    crossingMost: isMost(evaluation, 'deployment', valueOrNull(ship.deployment.crossing)),
    crossingPlanned: isAvailable(ship.deployment.crossing) && isPastHalt(evaluation, halt, ship.deployment.crossing.value),
  }
})

const isFree = ({ budgets }) => budgets.deployment.state === 'unlimited'

// What the words of the clocks table stand for, the ships that share a reason under one line.
export const clockNotes = (evaluation) => {
  const { ships, blind } = evaluation
  // What cuts the whole mission short, or leaves all of it in doubt, is told once and not here.
  const told = [haltOf(evaluation), blind, evaluation.doubt].filter(Boolean).map(({ reason }) => reason)
  const noted = (key, title, list, shown) => {
    const groups = byReason(list, shown)

    return groups.length ? [{ key, title, groups }] : []
  }

  return [
    ...noted('exempt', EXEMPT, ships.filter(isExempt).map(({ name, failure }) => ({ name, reason: failure.reason })), EXEMPT_NAMES_SHOWN),
    ...noted('untested', 'Not tested for failures', ships.filter((ship) => ship.failure.state === 'untested' && !isExempt(ship)).map(({ name, failure }) => ({ name, reason: failure.reason }))),
    ...noted('clock', 'Clock unknown', ships.filter(({ clock }) => !isAvailable(clock.end) && !clock.end.inputs.missing.some((reason) => told.includes(reason))).map(({ name, clock }) => ({ name, reason: whyUnknown(clock.end) }))),
    ...noted('free', 'Deployment not limited', ships.filter(isFree).map(({ name, budgets }) => ({ name, reason: budgets.deployment.reason }))),
  ]
}

// The name of a ship beside its clock.
const clockName = (ship) => (isExempt(ship) ? `${ship.name}, exempt` : ship.name)

// The ship with the highest maintenance clock at `time`, 'end' or 'now', with the names of the ships whose clock is not known then and `among`, the ships it is looked for in. A ship that is exempt from maintenance is left out unless every ship is.
export const highestClock = (fleet, time = 'end') => {
  const ships = fleet.every(isExempt) ? fleet : fleet.filter((ship) => !isExempt(ship))
  const known = ships.filter(({ clock }) => isAvailable(clock[time]))

  return { among: ships, ship: known.reduce((highest, ship) => (!highest || ship.clock[time].value > highest.clock[time].value ? ship : highest), null), unknown: ships.filter((ship) => !known.includes(ship)).map(({ name }) => name) }
}

// ---- Tiles -------------------------------------------------------------------------------------------------------------

const unknownWords = (names) => (names.length ? `${nameList(names, 1)} unknown` : '')
const joined = (...parts) => parts.filter(Boolean).join(', ')

const TILES = Object.freeze({ duration: 'Duration', fuel: 'Fuel at the end', supplies: 'Supplies at the end', clock: 'Highest clock at the end', deployment: 'Deployment at the end', verdict: 'Checklist' })

// The six tiles with no figure, while there is none for what is stated now. `note` says why.
export const blankTiles = (note) => Object.entries(TILES).map(([hook, label]) => ({ hook, label, value: '—', note }))

// The six tiles. `format` has `count`, `duration` and `stock(value, unit)`. While the mission has no time the figures ahead are dashes that ask for one.
export const deploymentTiles = (evaluation, format) => {
  const { mission, speed, ships, fleet, limiting, checklist, verdict, blind, fuelBound, suppliesBound, doubt, cycleNote } = evaluation
  const halt = haltOf(evaluation)

  if (isPending(evaluation)) return blankTiles('Needs a destination or a duration')
  const single = ships.length === 1
  // Past a stop, a contact or a flight that cannot be told, or past fuel that only a tanker may give, there is one reason for every figure.
  const lost = blind && !halt ? `Not known after ${blind.place}` : doubt ? `Not known past day ${format.count(doubt.days, 1)}, without fuel from a tanker` : isAvailable(mission.days) ? '' : 'The mission has no known length'
  const figure = (hook, result, write, note, label = TILES[hook]) => ({ hook, label, value: isAvailable(result) ? write(result.value) : 'Unknown', result, note })
  // A budget that ran out before the figures end still names its ship.
  const reasoned = (key, note) => (limiting[key].state !== 'unknown' ? note : lost || unstated(key) || shared(ships.map(({ budgets }) => budgets[key].reason)) || note)
  // The ship of a class or a plan (key 0) has only the clocks and stocks that are stated.
  const unstated = (key) => (ships[0].key === 0 && !isAvailable(ships[0][key].now) ? 'Not stated for the start' : '')
  // The reason all ships are unknown for, empty when they differ.
  const shared = ([first, ...others]) => (first && others.every((reason) => reason === first) ? sentence(first) : '')
  // On a route that is cut short the days past the stop are those of the planned mission.
  const planned = halt && mission.mode === 'route'
  const lasting = (key, verb, bare) => {
    const { state, ship, lasts, unknown } = limiting[key]

    if (state === 'limited') return joined(`${ship.name} ${planned && lasts.value > halt.days.value * (1 + 1e-9) ? `would ${bare}` : verb} ${lasts.value > 0 ? `after ${isMost(evaluation, key, lasts.value) ? 'at most ' : ''}${format.duration(lasts.value)}` : 'already'}`, unknownWords(unknown))

    return state === 'unlimited' ? 'Nothing the mission uses up' : unknownWords(unknown)
  }
  const held = speed.limiting && !single ? `, held by ${speed.limiting.name}` : ''
  // Said where waits or stops make the mission longer than its flights.
  const { time } = mission
  const extra = time && isAvailable(time.total) && time.total.value - time.sea.value > 1e-6 * time.total.value ? `${format.duration(time.sea.value)} under way` : ''
  const clock = highestClock(ships)
  const untimed = clock.ship || halt ? '' : lost || unstated('clock') || shared(clock.among.map((ship) => whyUnknown(ship.clock.end)))
  const stays = ships.every(({ clock: { mode } }) => mode === 'reset')
  const { deployment } = limiting
  const away = deployment.ship && ships.find(({ key }) => key === deployment.ship.key)
  const { text, color, icon } = STATUS_WORDS[verdict]
  const short = checklist.filter(({ status, hypothetical }) => status === 'not-met' && !hypothetical).map(({ key, short: names }) => `${BUDGET_WORDS[key].short}: ${nameList(names, 1)}`)
  const open = checklist.filter(({ status, hypothetical }) => status === 'unknown' && !hypothetical).map(({ key }) => BUDGET_WORDS[key].short.toLowerCase())

  return [
    figure('duration', mission.days, format.duration, !isAvailable(mission.days) && lost ? lost : halt ? `${halt.full ? 'Full tanks last' : 'Out of fuel after'} ${isMost(evaluation, halt.full ? 'fuelFull' : 'fuel', halt.days.value) ? 'at most ' : ''}${format.duration(halt.days.value)}` : isAvailable(speed.cruise) ? joined(`${format.count(speed.cruise.value)} km/s${held}`, extra) : 'No speed to sail at', halt || doubt ? 'Planned duration' : TILES.duration),
    figure('fuel', fleet.fuel.end, (value) => format.stock(value, 'L'), reasoned('fuel', lasting('fuel', 'runs out', 'run out')), `${TILES.fuel}${fuelBound ? ', at most' : ''}`),
    figure('supplies', fleet.supplies.end, (value) => format.stock(value, 'MSP'), reasoned('supplies', lasting('supplies', 'runs out', 'run out')), `${TILES.supplies}${suppliesBound && !doubt ? ', at most' : ''}`),
    figure('clock', (clock.ship || clock.among[0]).clock.end, (value) => (value > 0 && value < 0.01 ? '< 0.01 years' : `${format.count(value, 2)} years`), stays ? 'The game keeps these clocks at now' : untimed || (halt && !clock.ship && mission.mode === 'route' ? 'The fleet does not get there' : joined(clock.ship && clockName(clock.ship), clock.ship && cycleNote && 'by construction cycles', unknownWords(clock.unknown)))),
    deployment.state === 'unlimited' ? { hook: 'deployment', label: TILES.deployment, value: 'Not limited', note: 'No ship has a deployment to use up' } : figure('deployment', away ? away.deployment.shareEnd : ships[0].deployment.shareEnd, (value) => `${format.count(value * 100, 1)}%`, reasoned('deployment', lasting('deployment', 'reaches the limit', 'reach the limit'))),
    { hook: 'verdict', label: TILES.verdict, value: text, icon, iconColor: color, note: short.length ? short.join('; ') : open.length ? `${sentence(nameList(open))} cannot be told` : 'Fuel, supplies and deployment' },
  ]
}

// ---- Timeline ----------------------------------------------------------------------------------------------------------

// The clock to draw: the highest at the end, or the highest now for a fleet that never gets there.
const drawnClock = (ships) => highestClock(ships).ship || highestClock(ships, 'now').ship

// The ship to draw for a budget: the one that limits it, the one that would where the doubt begins, or for the deployment the one furthest into its months now, because what is known before a stop that cannot be told is still drawn.
const drawnFor = ({ ships, limiting, doubt }, key) => {
  const furthest = () => ships.filter(({ budgets, deployment }) => budgets.deployment.state !== 'unlimited' && isAvailable(deployment.shareNow)).reduce((most, ship) => (!most || ship.deployment.shareNow.value > most.deployment.shareNow.value ? ship : most), null)

  return limiting[key].ship || (doubt && doubt.drawn[key]) || (key === 'deployment' ? furthest() : null)
}

// The ships the timeline draws: those that limit a budget, and the one with the highest clock.
export const timelineKeys = (evaluation) => [...new Set([...BUDGETS.map(({ key }) => drawnFor(evaluation, key)?.key), drawnClock(evaluation.ships)?.key].filter((key) => key !== undefined))]

const ENDS = Object.freeze({ fuel: 'runs out of fuel', fuelFull: 'would run out of fuel from full tanks', supplies: 'runs out of supplies', deployment: 'reaches its deployment limit', classLife: 'passes the life of its class' })
const RESERVED = Object.freeze({ fuel: 'reaches its fuel reserve', fuelFull: 'would reach its fuel reserve from full tanks', supplies: 'reaches its supply reserve' })

const arrivalName = (to) => (to.kind === 'fleet' ? `the position of ${to.name}` : to.name)

const momentText = ({ key, leg }, { mission, limiting, limits, stop, blind, fullBlind, doubt }) => {
  const { segments } = mission
  const out = segments[mission.destinationLeg]
  const back = mission.returns ? segments[segments.length - 1] : null

  if (key === 'visit') return `Stops at ${segments[leg].place.name}`
  if (key === 'leave') return `Leaves ${segments[leg].place.name}`
  if (key === 'blind') return `Nothing is known after this (${blind.place})`
  if (key === 'fullBlind') return `Fuel from full tanks is unknown after ${fullBlind.place}`
  if (key === 'doubt') return `${doubt.ship.name} needs fuel that only a tanker may have given`
  if (key === 'destination') return out.to ? `Arrives at ${arrivalName(out.to)}` : back ? 'Turns back' : 'End of the mission'
  if (key === 'home') return !back.to || (back.to.kind === 'fleet' && back.to.key === segments[0].from.key) ? 'Back at the start' : `Arrives at ${arrivalName(back.to)}`
  if (key === 'stop') return `${stop.ship.name} runs out of fuel, and the fleet gets no further`
  const reserve = key === 'supplies' ? limits.supplyReserve : key === 'deployment' || key === 'classLife' ? 0 : limits.fuelReserve

  return `${limiting[key].ship.name} ${reserve > 0 ? RESERVED[key] : ENDS[key]}`
}

// The timeline of a mission: `charts` (fuel and supplies as a share of what the tanks and stores hold, the clock in years, the deployment as a share of the plan), each with its lines or the reason it has none, and `moments`, the same series read at the start, the arrivals, the stops and wherever a budget runs out. Null while the mission has no time. `series` is `toldSeries`.
export const timelineOf = (evaluation, series) => {
  if (!series) return null
  const { ships, fleet, limiting, limits } = evaluation
  const drawn = new Map(series.ships.map((line) => [line.key, { ...line, ship: ships.find(({ key }) => key === line.key) }]))
  const lineOf = (key) => drawn.get(drawnFor(evaluation, key)?.key) || null
  const points = (values, scale) => values.map((value, index) => ({ x: series.days[index], y: value === null || scale === null ? null : value * scale }))
  const shareOf = (capacity) => (isAvailable(capacity) && capacity.value > 0 ? 100 / capacity.value : null)
  const line = (key, name, slot, values, scale = 1, dash = null) => ({ key, name, slot, dash, points: points(values, scale) })
  const known = (lines) => lines.filter(({ points: list }) => list.some(({ y }) => y !== null))
  const whyNot = (key) => {
    const { state } = limiting[key]
    const reasons = byReason(ships.map(({ name, budgets }) => ({ name, reason: budgets[key].reason })))

    return `${state === 'unlimited' ? 'Not limited' : 'Unknown'}. ${reasons.map(({ text }) => text).join(' ')}`
  }
  const single = ships.length === 1
  const fuel = lineOf('fuel')
  const supplies = lineOf('supplies')
  const deployment = lineOf('deployment')
  const top = drawnClock(ships)
  const clocks = [...new Set([top && drawn.get(top.key), supplies].filter(Boolean))]
  const charts = [
    { key: 'fuel', title: 'Fuel', unit: '% of the tanks', suffix: '%', digits: 1, max: 100, lines: known([...(single ? [] : [line('fleet', 'Fleet', 0, series.fleet.fuel, shareOf(fleet.fuel.capacity))]), ...(fuel ? [line('ship', fuel.name, 1, fuel.fuel, shareOf(fuel.ship.fuel.capacity))] : []), line('full', single ? 'From full tanks' : 'Fleet, from full tanks', 2, series.fleet.fuelFull, shareOf(fleet.fuel.capacity), [4, 4])]), reason: whyNot('fuel') },
    { key: 'supplies', title: 'Supplies', unit: '% of the stores', suffix: '%', digits: 1, max: 100, lines: known([...(single ? [] : [line('fleet', 'Fleet', 0, series.fleet.supplies, shareOf(fleet.supplies.capacity))]), ...(supplies ? [line('ship', supplies.name, 1, supplies.supplies, shareOf(supplies.ship.supplies.capacity))] : [])]), reason: whyNot('supplies') },
    { key: 'clock', title: 'Maintenance clock', unit: 'years', suffix: ' years', digits: 2, max: null, lines: known(clocks.map((ship, index) => line(`ship-${ship.key}`, clockName(ship.ship), index ? 3 : 1, ship.clock))), reason: `Unknown. ${byReason(ships.map(({ name, clock }) => ({ name, reason: isAvailable(clock.end) ? '' : whyUnknown(clock.end) }))).map(({ text }) => text).join(' ')}` },
    { key: 'deployment', title: 'Deployment', unit: '% of the planned months', suffix: '%', digits: 1, max: 100, level: { y: limits.deploymentShare * 100, label: 'Limit' }, lines: known(deployment ? [line('ship', deployment.name, 1, deployment.share, 100)] : []), reason: whyNot('deployment') },
  ]
  const at = (days) => series.days.reduce((nearest, day, index) => (Math.abs(day - days) < Math.abs(series.days[nearest] - days) ? index : nearest), 0)
  const first = clocks[0] || null
  // A fleet that turns back and runs dry has no arrival to end a duration by.
  const stranded = evaluation.stop && evaluation.mission.mode === 'duration' && evaluation.mission.returns
  // A stay that takes no time is one moment, and one at the destination begins with the arrival there.
  const leaves = series.marks.filter(({ key }) => key === 'visit').map(({ leg }) => ({ key: 'leave', leg, days: evaluation.mission.segments[leg].endSeconds === null ? null : evaluation.mission.segments[leg].endSeconds / 86400 })).filter(({ leg, days }) => days !== null && days > evaluation.mission.segments[leg].startSeconds / 86400 && !(evaluation.stop && days > evaluation.stop.days.value))
  const marked = (mark) => {
    const most = isMost(evaluation, mark.key === 'stop' ? 'fuel' : mark.key, mark.days)
    const planned = mark.key !== 'fuelFull' && isPlanned(evaluation, mark.days)

    return { ...mark, most, text: `${momentText(mark, evaluation)}${most ? ' (at the latest)' : planned ? ', as planned' : ''}` }
  }
  const moments = [{ key: 'start', days: 0, text: 'Departure' }, ...[...series.marks.filter(({ key, leg }) => !(key === 'visit' && leg === evaluation.mission.destinationLeg + 1 && evaluation.mission.segments[leg].place.name === evaluation.mission.segments[leg - 1].to.name)), ...leaves].map(marked), ...(stranded ? [{ key: 'end', days: evaluation.mission.days.value, text: 'End of the duration' }] : [])].map((moment) => ({ ...moment, id: moment.leg === undefined ? moment.key : `${moment.key}-${moment.leg}` })).sort((a, b) => a.days - b.days || (a.key === 'blind') - (b.key === 'blind') || (a.leg ?? 0) - (b.leg ?? 0)).map((moment) => {
    const index = at(moment.days)

    return { ...moment, mostFuel: isMost(evaluation, 'fuel', moment.days), mostSupplies: isMost(evaluation, 'supplies', moment.days), fuel: series.fleet.fuel[index], supplies: series.fleet.supplies[index], clock: first && first.clock[index], share: deployment && deployment.share[index] !== null ? deployment.share[index] * 100 : null }
  })

  const mostFrom = (key) => {
    const bound = boundOf(evaluation, key)

    return bound && series.days.at(-1) * DAY > bound.seconds ? bound.seconds / DAY : null
  }
  const fullFrom = mostFrom('fuelFull')
  const bounded = (chart) => {
    const start = mostFrom(chart.key)

    if (chart.key !== 'fuel' || start === fullFrom) return { ...chart, mostFrom: start }
    const lines = chart.lines.map((line) => {
      const day = line.key === 'full' ? fullFrom : start

      return day === null ? line : { ...line, name: `${line.name}, at most from day ${countText(day, 1)}` }
    })

    return { ...chart, lines, mostFrom: null }
  }

  return { charts: charts.map(bounded), moments, marks: series.marks, days: series.days[series.days.length - 1], clockShip: first && clockName(first.ship), clockHolder: first && first.ship, deploymentShip: deployment && deployment.name, free: limiting.deployment.state === 'unlimited' }
}

// ---- Route -------------------------------------------------------------------------------------------------------------

// The fleet's fuel at the stop with the number `index` among the stops, `when` it arrives or departs.
const fuelAtStop = (ships, index, when) => sumResults({ rule: 'deployment.fuel', units: 'L', results: ships.map(({ stops }) => stops[index].fuel[when]) })

// The legs with the flight inside each system they cross, and the stops between them (`stop` is the number of one, null for a flight), whose `departure` is the day the fleet leaves. `names` gives `system(SystemID)` and `beyond(jumpPoint)`, the system on the other side of a jump point or null, and `lagrange(point)`.
export const legRows = (evaluation, names) => (evaluation.mission.segments || []).filter(() => evaluation.mission.mode === 'route').map((segment, index, segments) => {
  const { mission, fleet, ships } = evaluation
  const passed = segments.slice(0, index).filter(({ kind }) => kind === 'stop').length

  if (segment.kind === 'stop') {
    const { phase, place, arrival, departure, startSeconds, endSeconds } = segment

    return { key: `stop-${index}`, stop: passed, phase, title: place.name, days: startSeconds === null || endSeconds === null ? null : (endSeconds - startSeconds) / 86400, arrival, departure, planned: isPlanned(evaluation, valueOrNull(departure)), mostFuel: isMost(evaluation, 'fuel', valueOrNull(departure)), fuel: fuelAtStop(ships, passed, 'departure'), steps: [] }
  }

  const { from, to, steps, phase, km, kmLow = km, savedKm = null, jumps, arrival } = segment
  const pointName = (point, end) => {
    if (point.WarpPointID) return names.beyond(point) ? `Jump point to ${names.beyond(point)}` : 'Jump point'
    if (end === 'to') return arrivalName(to)

    return from.kind === 'system' && !(point.Xcor === 0 && point.Ycor === 0) ? 'Where the last leg arrived' : from.name
  }

  return {
    key: `${phase}-${index}`,
    stop: null,
    phase,
    title: `${phase === 'out' ? 'Out' : 'Back'}: ${from.name} to ${arrivalName(to)}`,
    km,
    kmLow,
    savedKm,
    jumps,
    arrival,
    planned: isPlanned(evaluation, valueOrNull(arrival)),
    mostFuel: isMost(evaluation, 'fuel', valueOrNull(arrival)),
    fuel: index === mission.destinationLeg ? fleet.fuel.destination : segments[index + 1] && segments[index + 1].kind === 'stop' ? fuelAtStop(ships, passed, 'arrival') : fleet.fuel.home,
    steps: steps.filter(({ kind, km: flown }) => kind === 'fly' && flown > 0).map((step, number) => ({ key: number, system: names.system(step.SystemID), SystemID: step.SystemID, from: pointName(step.from, 'from'), to: pointName(step.to, 'to'), via: step.via ? step.via.map(({ name }) => name).join(' to ') : '', km: step.km, kmLow: step.kmLow ?? step.km })),
  }
})
