// The carriers of a deployed fleet and the craft aboard them: the clocks and crew of each as the save has them, the clocks the mission leaves them with, which rule governs their recovery aboard, and when both clocks of a craft are back at zero. `loadCarrierFacts` reads what the deployment does not, and `carrierReadiness` joins it with an evaluation (utilities/deployment-plan.js) without the database.
//
// - Actual figures are the ones of the save. Planned ones come from the evaluation, but for the shore leave of a craft aboard, which follows its carrier and is run over the construction cycles here (utilities/cycle-clock.js).
// - A craft aboard follows the clock of its hangar and the shore leave of its carrier. Neither depends on whether the hangar is over-full or damaged, so the fit is a result of its own (utilities/bay-fit.js).
// - Shore leave aboard: with each construction cycle the months of the craft fall by the length of the cycle, and by up to ten times more the fresher the carrier is against the months planned for the craft. At a shore leave location the share of its crew decides instead, whether or not the stop there was planned for it.
// - A craft has a date only while every condition until then is known. Past the end of the mission none is.
// - Nothing here says that a craft can launch or land.

import { arkLayer, loadArks } from './arks'
import { RECREATIONAL_MODULE, SHORE_LEAVE_POPULATION } from './base-checklist'
import { bayFit } from './bay-fit'
import { orbitalPopulationResult } from './colony-environment'
import { crewFraction } from './crew'
import { carrierLeaveRate, cycleCourse, leftAt } from './cycle-clock'
import { deploymentSeries } from './deployment-plan'
import { undamagedCount, withinUnits } from './maintenance-pools'
import { combine, isAvailable, ofRule, registerRule, unavailable } from './provenance'
import { SECONDS_PER_YEAR } from './transport'
import { TRAINING_COMMAND, TRAINING_JOINS } from './warnings/common'

const SECONDS_PER_DAY = 86400
const SECONDS_PER_MONTH = 2592000
const HANGARS = [43, 58]
// How many times faster than time a full crew rests at a shore leave location, and how much a fresh carrier adds for its craft.
const SHORE_LEAVE = 10
const TOLERANCE = 1e-6

const VERSIONS = ['3.3.x']
const REST = 'carrier.shoreLeave'
const READY = 'carrier.clocksClear'

registerRule({
  id: REST,
  versions: VERSIONS,
  units: 'months',
  verification: 'estimated',
  structure: ['FCT_Ship.LastShoreLeave, MothershipID, CurrentCrew', 'FCT_ShipClass.PlannedDeployment, MoraleCheckRequired, Crew', 'FCT_Game.MinConstructionPeriod, LastGrowthTime'],
  note: 'The months since shore leave of a craft aboard. They never rise. In each construction cycle they fall by the length of the cycle, and by up to ten times that length on top: the full ten for a carrier just back from shore leave, nothing once the carrier has been away as long as the craft\'s own planned deployment. In a fleet with a working recreational module they fall by ten times the length of the cycle at a full crew, and by less in proportion for a smaller one. The rates are read from the rules and not measured between two saves.',
  assumptions: ['The craft stays aboard', 'Every construction cycle has the shortest length of this game', 'A carrier without a deployment limit counts as one cycle away', 'A stay gives shore leave for as many whole construction cycles of that length as fit in it'],
})

registerRule({
  id: READY,
  versions: VERSIONS,
  units: 'days',
  verification: 'estimated',
  structure: ['carrier.shoreLeave', 'deployment.clock'],
  note: 'The days until the maintenance clock and the months since shore leave of a craft are both back at zero. The game moves them once a construction cycle, so the day is that of a cycle, and longer cycles can make it earlier or later. It is not a day to launch on.',
  assumptions: ['The mission leaves now', 'The craft stays aboard', 'Every construction cycle has the shortest length of this game'],
})

const known = (value) => Number.isFinite(value)
const lacks = (id, reasons) => unavailable({ rule: id, missing: Array.isArray(reasons) ? reasons : [reasons] })

// ---- What the deployment does not read -----------------------------------------------------------------------------------

const rowsOf = async (database, sql) => (await database.query(sql))[0]

// Where the crew of a fleet gets shore leave now: `state` 'yes', 'no' or 'unknown' with `names` of the places or the `reason`. A Training command gives none.
const locationOf = async (database, { GameID, RaceID }, fleet, modules) => {
  if (fleet.Training !== 0) {
    return fleet.Training === 1 ? { state: 'no', names: [], reason: 'a fleet under a Training command gets no shore leave' } : { state: 'unknown', names: [], reason: 'the command of the fleet is not in the save' }
  }

  const colonies = (await rowsOf(database, `select FCT_Population.PopulationID, FCT_Population.PopName, FCT_Population.Population, FCT_SystemBody.Xcor, FCT_SystemBody.Ycor from FCT_Population inner join FCT_SystemBody on FCT_SystemBody.SystemBodyID = FCT_Population.SystemBodyID where FCT_Population.GameID = ${GameID} and FCT_Population.RaceID = ${RaceID} and FCT_Population.SystemID = ${fleet.SystemID}`)).filter((colony) => withinUnits(fleet, colony))
  const names = [...colonies.filter(({ Population }) => Population >= SHORE_LEAVE_POPULATION).map(({ PopName }) => PopName), ...modules.filter((other) => withinUnits(fleet, other)).map(({ FleetName }) => FleetName)]

  if (names.length || !colonies.length) return { state: names.length ? 'yes' : 'no', names, reason: null }
  // The people aboard Ark ships in orbit count towards a colony.
  const ark = arkLayer(await loadArks(database, { GameID, RaceID }))
  const totals = colonies.map((colony) => ({ colony, orbital: orbitalPopulationResult(ark, colony) }))
  const enough = totals.filter(({ colony, orbital }) => isAvailable(orbital) && colony.Population + orbital.value >= SHORE_LEAVE_POPULATION)

  if (enough.length) return { state: 'yes', names: enough.map(({ colony }) => colony.PopName), reason: null }
  const open = totals.find(({ orbital }) => !isAvailable(orbital))

  return open ? { state: 'unknown', names: [], reason: `the people in orbit at ${open.colony.PopName}` } : { state: 'no', names: [], reason: null }
}

// What `carrierReadiness` needs of a fleet beyond its deployment: { fleetId, location, module, hangars, commercial, roster, others }. `module` says whether a ship of the fleet has a working recreational module. `hangars` are the bays of its ships, by ship, as `bayFit` takes them, and `commercial` the ships whose class counts as having a commercial hangar. `roster` are the ships aboard its ships or assigned to them, wherever they are, and `others` the ships of the race outside the fleet that its craft name as their mothership.
export const loadCarrierFacts = async (database, scope, fleetId) => {
  const { GameID, RaceID } = scope
  const id = Number(fleetId)
  const members = `(select FCT_Ship.ShipID from FCT_Ship where FCT_Ship.GameID = ${GameID} and FCT_Ship.RaceID = ${RaceID} and FCT_Ship.FleetID = ${id})`
  const named = (column) => `select FCT_Ship.${column} from FCT_Ship where FCT_Ship.GameID = ${GameID} and FCT_Ship.RaceID = ${RaceID} and FCT_Ship.FleetID = ${id}`
  const place = 'FCT_Ship.ShipID, FCT_Ship.ShipName, FCT_Ship.FleetID, FCT_Fleet.FleetName'
  const [[fleet], bays, roster, others] = await Promise.all([
    rowsOf(database, `select FCT_Fleet.SystemID, FCT_Fleet.Xcor, FCT_Fleet.Ycor, ${TRAINING_COMMAND} as Training from FCT_Fleet ${TRAINING_JOINS} where FCT_Fleet.FleetID = ${id} and FCT_Fleet.GameID = ${GameID} and FCT_Fleet.RaceID = ${RaceID}`),
    rowsOf(database, `select FCT_Ship.ShipID, FCT_ShipDesignComponents.ComponentTypeID, FCT_ShipDesignComponents.ComponentValue, FCT_ClassComponent.NumComponent, FCT_ShipClass.CommercialHangar, coalesce((select FCT_DamagedComponent.Number from FCT_DamagedComponent where FCT_DamagedComponent.ShipID = FCT_Ship.ShipID and FCT_DamagedComponent.GameID = FCT_Ship.GameID and FCT_DamagedComponent.ComponentID = FCT_ClassComponent.ComponentID), 0) as Damaged from FCT_Ship inner join FCT_ShipClass on FCT_ShipClass.ShipClassID = FCT_Ship.ShipClassID inner join FCT_ClassComponent on FCT_ClassComponent.ClassID = FCT_Ship.ShipClassID inner join FCT_ShipDesignComponents on FCT_ShipDesignComponents.SDComponentID = FCT_ClassComponent.ComponentID where FCT_Ship.ShipID in ${members} and FCT_ShipDesignComponents.ComponentTypeID in (${HANGARS.join(', ')})`),
    rowsOf(database, `select ${place}, FCT_Ship.MothershipID, FCT_Ship.AssignedMSID, FCT_ShipClass.Size from FCT_Ship inner join FCT_ShipClass on FCT_ShipClass.ShipClassID = FCT_Ship.ShipClassID left join FCT_Fleet on FCT_Fleet.FleetID = FCT_Ship.FleetID where FCT_Ship.GameID = ${GameID} and (FCT_Ship.MothershipID in ${members} or FCT_Ship.AssignedMSID in ${members} or FCT_Ship.FleetID = ${id}) order by FCT_Ship.ShipName, FCT_Ship.ShipID`),
    rowsOf(database, `select ${place} from FCT_Ship left join FCT_Fleet on FCT_Fleet.FleetID = FCT_Ship.FleetID where FCT_Ship.GameID = ${GameID} and FCT_Ship.RaceID = ${RaceID} and FCT_Ship.FleetID <> ${id} and FCT_Ship.ShipID in (${named('MothershipID')} union ${named('AssignedMSID')})`),
  ])

  if (!fleet) return null
  const modules = await rowsOf(database, `select * from (select FCT_Fleet.FleetID, FCT_Fleet.FleetName, FCT_Fleet.Xcor, FCT_Fleet.Ycor, max(${undamagedCount(RECREATIONAL_MODULE)}) as Modules from FCT_Ship inner join FCT_ShipClass on FCT_ShipClass.ShipClassID = FCT_Ship.ShipClassID inner join FCT_Fleet on FCT_Fleet.FleetID = FCT_Ship.FleetID where FCT_Ship.GameID = ${GameID} and FCT_Ship.RaceID = ${RaceID} and FCT_Fleet.SystemID = ${fleet.SystemID} group by FCT_Fleet.FleetID) where Modules > 0`)
  const hangars = new Map()

  bays.forEach(({ ShipID, ComponentTypeID, ComponentValue, NumComponent, Damaged }) => hangars.set(ShipID, [...(hangars.get(ShipID) || []), { typeId: ComponentTypeID, count: NumComponent, damaged: Math.min(Damaged, NumComponent), capacityHS: ComponentValue }]))

  return Object.freeze({
    fleetId: id,
    location: Object.freeze(await locationOf(database, scope, fleet, modules)),
    module: fleet.Training === 0 && modules.some(({ FleetID }) => FleetID === id),
    training: fleet.Training !== 0,
    hangars,
    commercial: new Set(bays.filter(({ CommercialHangar }) => CommercialHangar !== 0).map(({ ShipID }) => ShipID)),
    roster,
    others: new Map(others.map((ship) => [ship.ShipID, ship])),
  })
}

// ---- Shore leave aboard ----------------------------------------------------------------------------------------------------

// The months a carrier has been away `seconds` into the mission, as { monthsAt, name }, or { reason } when they cannot be run forward. The game sets the clock of a class without a deployment check to now once a cycle, before or after it looks at the craft, so it counts with the whole cycle. A class that plans no deployment is not looked at, and its clock runs on.
const carrierClock = ({ name, deployment }, { cycle, training }) => {
  const { mode, stop, age, planned } = deployment

  if (training || stop) return { reason: `how long ${name} will have been away: ${stop || 'the command of the fleet changes how its ships age'}` }
  if (mode === 'exempt' && planned.value > 0) return { name, monthsAt: () => cycle / SECONDS_PER_MONTH }

  return isAvailable(age) ? { name, monthsAt: (seconds) => age.value + seconds / SECONDS_PER_MONTH } : { reason: `the months ${name} has been away` }
}

const NO_LEAVE = Object.freeze({ gives: false, reason: null })
// Whether the crews get shore leave during a segment. The game gives it to every ship at such a place, asked for or not.
const leaveIn = ({ kind, leave }) => (kind === 'stop' ? leave : NO_LEAVE)

// The rate of shore leave of a craft aboard at each moment of the mission, as `cycleCourse` asks for it, with the `place` of a stop that gives it. A stay counts the whole cycles of the shortest length that fit in it. One more that ends in it is `uncounted`: it is taken at the lower rate of the place and the way.
const rateUnderWay = ({ segments, cycle, module, carrier, crewShare, planned }) => (seconds) => {
  if (module) return { rate: SHORE_LEAVE * crewShare }
  // A segment whose end is not told holds every moment asked for past the one before it.
  const at = segments.findIndex(({ endSeconds }) => endSeconds === null || seconds <= endSeconds + TOLERANCE)
  const { gives, reason } = leaveIn(segments[at])
  const uncounted = gives !== false && Math.ceil((seconds - segments[at].startSeconds) / cycle - TOLERANCE) > segments[at].cycles

  if (gives && !uncounted) return { rate: SHORE_LEAVE * crewShare, place: segments[at].place.name }
  if (gives === null && !uncounted) return { reason }
  // The carrier may have rested too, and how far is not told by a clock that only runs on.
  const rested = segments.slice(0, at + 1).find((segment) => leaveIn(segment).gives !== false && segment.cycles > 0)

  if (uncounted) return { rate: Math.min(SHORE_LEAVE * crewShare, carrier.reason || rested ? 1 : carrierLeaveRate(carrier.monthsAt(seconds), planned)), place: segments[at].place.name, uncounted }
  if (carrier.reason) return { reason: carrier.reason }

  return rested ? { reason: `how rested ${carrier.name} is after its stay at ${rested.place.name}` } : { rate: carrierLeaveRate(carrier.monthsAt(seconds), planned) }
}

// ---- The mission -----------------------------------------------------------------------------------------------------------

// Where the fleet is at a moment of the mission, in the words of a column.
const labelOf = ({ segments, destinationLeg, returns }, key) => {
  const last = segments.length - 1
  const { to } = segments[key === 'end' ? last : destinationLeg]

  if (key === 'end' && returns) return to && to !== segments[0].from ? `back at ${to.name}` : 'back at the start'
  if (to) return key === 'end' && destinationLeg < last ? `leaving ${to.name}` : `at ${to.name}`

  return key === 'destination' ? 'at the turn' : 'at the end'
}

// From when on nothing tells that the fleet gets on: the first ship that would run dry without the fuel only a tanker may have given, as { seconds, reason, ship: { key, name } }, or null.
export const doubtOf = ({ ships, fuelBound }) => {
  const first = ships.reduce((soonest, ship) => (known(ship.fuel.doubtAt) && (!soonest || ship.fuel.doubtAt < soonest.fuel.doubtAt) ? ship : soonest), null)

  return first ? { seconds: first.fuel.doubtAt, reason: fuelBound.reason, ship: { key: first.key, name: first.name } } : null
}

// What the evaluation says of the way ahead: { pending, reasons, segments, horizon, halt, moments, clockAt, monthsAt, upkeep }. The conditions aboard are known until `horizon`: the end, or `halt` where the fleet runs dry on a route, where it would without fuel that only a tanker may have given, or where a stop leaves what follows unknown. `moments` are { key, seconds, time } for the destination, when the mission goes on from there, and the end, with `seconds` null for one that cannot be told. `upkeep` names what may maintain a craft its hangar does not, or is null.
const missionOf = (evaluation, keys) => {
  const { mission, reasons, voyage } = evaluation

  if (!mission.segments) return { pending: true, reasons: reasons.length ? reasons : ['a destination or a duration'], moments: [], horizon: 0 }
  const { segments, destinationLeg } = mission
  const last = segments.length - 1
  const end = segments[last].endSeconds
  const [halt] = [voyage.route ? voyage.stop : null, voyage.blind, doubtOf(evaluation)].filter((item) => item && (end === null || item.seconds < end - TOLERANCE * end)).sort((a, b) => a.seconds - b.seconds)
  const turn = destinationLeg < last ? segments[destinationLeg].endSeconds : null
  const series = turn === null ? null : deploymentSeries(evaluation, { keys, points: 1 })
  const index = series && series.days.findIndex((day) => Math.abs(day * SECONDS_PER_DAY - turn) <= TOLERANCE * Math.max(1, turn))
  const lines = new Map(series ? series.ships.map((line) => [line.key, line]) : [])
  const at = (track) => (key) => (lines.has(key) ? lines.get(key)[track][index] ?? null : null)

  return { pending: false, reasons: [], segments, horizon: halt ? halt.seconds : end, halt: halt || null, moments: [...(destinationLeg < last ? [{ key: 'destination', seconds: turn, time: mission.destinationDays }] : []), { key: 'end', seconds: end, time: mission.days }], clockAt: at('clock'), monthsAt: at('months'), upkeep: evaluation.modules.maintenance ? 'the maintenance modules of the fleet' : (segments.find(({ kind, upkeep, cycles }) => kind === 'stop' && cycles > 0 && upkeep.gives !== false) || { place: { name: null } }).place.name }
}

// Whether nothing is known at a moment, null for one that cannot be told.
const isPast = ({ halt }, seconds) => halt !== null && (seconds === null || seconds > halt.seconds)

// A figure of the evaluation at each moment, by the key of the moment. The one at the turn comes from the lines the charts draw.
const plannedOf = (mission, { now, end }, read) => Object.fromEntries(mission.moments.map(({ key, seconds, time }) => {
  if (isPast(mission, seconds)) return [key, lacks(end.rule.id, mission.halt.reason)]
  const value = key === 'destination' ? read() : null

  if (value === null) return [key, key === 'destination' && isAvailable(end) ? lacks(end.rule.id, 'the figure at the turn') : end]

  return [key, combine({ rule: end.rule.id, parts: { now, time }, compute: () => value })]
}))

// The months of a craft aboard at each moment, for as long as their course is known.
const plannedRest = (mission, { age, course, reason }) => Object.fromEntries(mission.moments.map(({ key, seconds, time }) => {
  if (isPast(mission, seconds)) return [key, lacks(REST, mission.halt.reason)]
  if (!course || (course.stop && seconds >= course.stop.seconds)) return [key, lacks(REST, reason)]

  return [key, combine({ rule: REST, parts: { age, time }, compute: () => leftAt(course, seconds) / SECONDS_PER_MONTH })]
}))

// ---- One ship --------------------------------------------------------------------------------------------------------------

const crewOf = ({ CurrentCrew, ClassCrew }) => ({ aboard: CurrentCrew, needed: ClassCrew, share: crewFraction({ CurrentCrew, ClassCrew }), short: CurrentCrew < ClassCrew })

// The rate of shore leave where the fleet is now, in months a month: null away from a location, or for a ship whose location is not known. A ship that is not aboard another loses a month a month to the time that passes, so at a tenth of its crew it stops to recover.
const rateHere = (location, crew, aboard) => (location.state === 'yes' ? SHORE_LEAVE * crew.share - (aboard ? 0 : 1) : null)

// Whether a maintenance clock is clear in the save. It runs between two construction cycles, so one set to the last cycle is as clear as it gets. The months since shore leave of a craft aboard do not, so any above zero are real.
const isClear = (seconds, { since }) => seconds <= since + 1

// The hangar of a ship as the rules take it, for the line of the carrier and for the clocks aboard: one commercial deck makes all of it commercial.
const hangarKind = ({ hangars, commercial }, key) => (!hangars.has(key) ? 'none' : commercial.has(key) ? 'commercial' : 'military')

// One carrier. `aboard` is its own record as a craft, when it is in a hangar itself: its planned clocks are then those.
const carrierOf = (ship, planned, mission, facts, craft, aboard) => {
  const { row, deployment, clock } = ship
  const crew = crewOf(row)
  const limited = deployment.mode === 'checked'
  const here = limited ? rateHere(facts.location, crew, row.MothershipID > 0) : null
  const bays = facts.hangars.get(ship.key) || []
  const roster = facts.roster.filter(({ MothershipID }) => MothershipID === ship.key)
  const fit = bayFit(bays, roster.map(({ Size }) => ({ sizeHS: Size, count: 1 })))
  const undamaged = bayFit(bays.map((bay) => ({ ...bay, damaged: 0 })), [])

  return {
    key: ship.key,
    name: ship.name,
    ShipClassID: ship.ShipClassID,
    className: ship.className,
    crew,
    clock: { now: clock.age, planned: aboard ? aboard.clock.planned : plannedOf(mission, planned.clock, () => mission.clockAt(ship.key)), free: clock.mode === 'reset' },
    rest: { now: deployment.age, planned: aboard ? aboard.rest.planned : plannedOf(mission, planned.deployment, () => mission.monthsAt(ship.key)), limit: deployment.planned, free: !limited },
    overdue: limited && isAvailable(deployment.age) ? deployment.age.value > deployment.planned.value : null,
    here,
    hangar: { kind: hangarKind(facts, ship.key), count: bays.reduce((total, { count }) => total + count, 0), damaged: bays.reduce((total, { damaged }) => total + damaged, 0), lostHS: known(fit.capacityHS) && known(undamaged.capacityHS) ? undamaged.capacityHS - fit.capacityHS : null, ships: roster.length, ...fit },
    // Craft assigned to the carrier that are neither aboard it nor among the rows of the panel.
    absent: facts.roster.filter(({ ShipID, AssignedMSID, MothershipID }) => AssignedMSID === ship.key && MothershipID !== ship.key && !craft.has(ShipID)).map(({ ShipName, FleetName, MothershipID }) => ({ name: ShipName, fleet: FleetName, aboard: MothershipID > 0 })),
  }
}

// How the maintenance clock of a craft moves aboard: 'clear', 'falls', 'free' (the game keeps it at now), 'runs' (nothing aboard moves it back), 'exempt' (maintenance leaves the class out, so nothing ever does) or 'unknown', with the `hangar` it is in. `clearAt` is that of the evaluation, null where the mission is not known that far.
const maintenanceOf = ({ clock, row }, planned, facts, mission) => {
  const hangar = hangarKind(facts, row.MothershipID)

  if (clock.stop) return { hangar, state: 'unknown', reason: clock.stop }
  if (clock.mode === 'reset') return { hangar, state: 'free', reason: null, clearAt: 0, commercial: clock.commercial === true }
  if (clock.mode === 'skipped') return { hangar, state: 'exempt', reason: 'a class that is not exempt from maintenance' }
  if (clock.mode === 'supply') return { hangar, state: 'unknown', reason: 'the maintenance the supply ship is assigned to' }
  if (clock.mode !== 'advanced') return mission.upkeep ? { hangar, state: 'unknown', reason: `how far the upkeep of ${mission.upkeep} takes it back` } : { hangar, state: 'runs', reason: 'a hangar that maintains a military craft' }
  const clear = isClear(clock.age.value * SECONDS_PER_YEAR, facts)
  const { clearAt } = planned.clock

  return { hangar, state: clear ? 'clear' : 'falls', reason: null, clearAt: clear ? 0 : known(clearAt) && !isPast(mission, clearAt) ? clearAt : null }
}

// How the months since shore leave of a craft aboard move: 'free' (no deployment limit), 'clear', 'falls', 'held' (no one aboard to rest) or 'unknown'. `here` is the rate where the fleet is now and `way` what holds at the first construction cycle of the mission: { rate, place, uncounted } with the stop it falls in, null when none ends in it.
const restOf = ({ deployment, row }, facts, mission, host, crew) => {
  const here = rateHere(facts.location, crew, true)

  if (deployment.mode !== 'checked') return deployment.mode === 'unknown' ? { state: 'unknown', reason: deployment.reason, here: null, way: null } : { state: 'free', reason: null, clearAt: 0, here: null, way: null }
  const seconds = deployment.age.value * SECONDS_PER_MONTH

  if (seconds <= 0) return { state: 'clear', reason: null, clearAt: 0, here, way: null, course: cycleCourse(0, facts, mission.horizon) }
  const carrier = carrierClock(host, facts)
  const planned = row.PlannedDeployment

  if (mission.pending) {
    if (here === null && !carrier.reason && facts.location.state === 'no') return { state: 'falls', reason: null, here, way: { rate: carrierLeaveRate(carrier.monthsAt(0), planned), place: null, uncounted: false } }

    return here === null ? { state: 'unknown', reason: carrier.reason || facts.location.reason, here, way: null } : { state: here > 0 ? 'falls' : 'held', reason: null, here, way: null }
  }

  const rateAt = rateUnderWay({ segments: mission.segments, cycle: facts.cycle, module: facts.module, carrier, crewShare: crew.share, planned })
  const first = Math.max(0, facts.cycle - facts.since)
  // A mission that is over before the next construction cycle moves nothing.
  const { rate, reason, place = null, uncounted = false } = first <= mission.horizon ? rateAt(first) : { rate: null }
  const course = cycleCourse(seconds, facts, mission.horizon, rateAt)
  const stopped = course.stop && course.stop.reason
  // No cycle of the mission gives anything back, not only the first.
  const held = facts.module ? crew.share === 0 : course.points.length > 1 && !stopped && course.points[course.points.length - 1].left === seconds

  return { state: reason ? 'unknown' : held ? 'held' : 'falls', reason: reason || stopped, clearAt: course.clearAt, here, way: reason || rate === null ? null : { rate, place, uncounted }, course }
}

// The state of a craft aboard. 'recovered': both clocks are clear and stay so. 'recovers': they get there, on a known day or, without a mission, on none. 'late': not by the end of the mission. 'blocked': the hangar or the crew does not let one of them fall. 'exempt': the maintenance clock never falls, by a rule of the game, and nothing is wrong with the shore leave. 'unknown', also for one that has not recovered by the moment the mission is known to.
const stateOf = (maintenance, rest, mission) => {
  if (maintenance.state === 'exempt') {
    const state = stateOf({ state: 'free', clearAt: 0 }, rest, mission)

    return state === 'recovered' || state === 'recovers' ? 'exempt' : state
  }

  if (maintenance.state === 'runs' || rest.state === 'held') return 'blocked'
  if (maintenance.state === 'unknown' || rest.state === 'unknown') return 'unknown'
  if (['clear', 'free'].includes(maintenance.state) && ['clear', 'free'].includes(rest.state)) return 'recovered'
  if (mission.pending) return 'recovers'
  if (rest.reason) return 'unknown'

  if (known(maintenance.clearAt) && known(rest.clearAt)) return 'recovers'

  return mission.halt ? 'unknown' : 'late'
}

const readyOf = (state, maintenance, rest, mission) => {
  if (maintenance.state === 'exempt') return lacks(READY, [maintenance.reason, ...(rest.state === 'held' ? ['a crew that can rest'] : [])])
  if (state === 'recovered') return ofRule({ rule: READY, value: 0, inputs: { present: ['the clocks of the save'] } })
  if (state === 'recovers' && !mission.pending) return ofRule({ rule: READY, value: Math.max(maintenance.clearAt, rest.clearAt) / SECONDS_PER_DAY, inputs: { present: ['the clocks of the save', 'the hangar and shore leave of the carrier', 'the length of the mission'] } })
  if (state === 'recovers') return lacks(READY, mission.reasons)
  if (state === 'late') return lacks(READY, 'where the carrier is after the mission')
  const blocked = [maintenance.state === 'runs' ? maintenance.reason : '', rest.state === 'held' ? 'a crew that can rest' : ''].filter(Boolean)

  return lacks(READY, blocked.length ? blocked : [maintenance.reason, rest.reason, mission.halt && mission.halt.reason].filter(Boolean))
}

const HOST_REASONS = { missing: 'its mothership, which is no ship of the race in this save', elsewhere: 'its mothership, which is in another fleet' }

// One craft. `host` is the basis record of its mothership, null when that ship is not in the fleet, `hostState` 'here', 'missing', 'elsewhere' or 'none' for a craft that is not aboard any.
const craftOf = (ship, planned, mission, facts, { host, hostState, assigned }) => {
  const { row, clock, deployment } = ship
  const crew = crewOf(row)
  const base = { key: ship.key, name: ship.name, ShipClassID: ship.ShipClassID, className: ship.className, crew, assigned, aboard: hostState !== 'none' }
  const free = { clock: clock.mode === 'reset', rest: deployment.mode === 'exempt' || deployment.mode === 'reset' }
  const evaluated = plannedOf(mission, planned.clock, () => mission.clockAt(ship.key))
  const clocks = (rest) => ({
    clock: { now: clock.age, planned: evaluated, free: free.clock },
    rest: { now: deployment.age, planned: rest, limit: deployment.planned, free: free.rest },
  })

  if (hostState === 'none') {
    const here = free.rest ? null : rateHere(facts.location, crew, false)
    const stalled = here !== null && here <= TOLERANCE

    return { ...base, ...clocks(plannedOf(mission, planned.deployment, () => mission.monthsAt(ship.key))), state: stalled ? 'blocked' : 'away', maintenance: { state: 'away', reason: null }, leave: { state: stalled ? 'held' : 'away', reason: null, here, way: null }, ready: lacks(READY, stalled ? 'a crew above a tenth of its class' : 'when the craft is aboard a carrier') }
  }

  if (hostState !== 'here') {
    const reason = HOST_REASONS[hostState]
    const unknown = Object.fromEntries(mission.moments.map(({ key }) => [key, lacks(REST, reason)]))

    return { ...base, clock: { now: clock.age, planned: Object.fromEntries(mission.moments.map(({ key }) => [key, lacks(planned.clock.end.rule.id, reason)])), free: free.clock }, rest: { now: deployment.age, planned: unknown, limit: deployment.planned, free: free.rest }, state: 'unknown', maintenance: { state: 'unknown', reason }, leave: { state: 'unknown', reason, here: null, way: null }, ready: lacks(READY, reason) }
  }

  const maintenance = maintenanceOf(ship, planned, facts, mission)
  const { course, ...leave } = restOf(ship, facts, mission, host, crew)
  const state = stateOf(maintenance, leave, mission)

  return { ...base, ...clocks(plannedRest(mission, { age: deployment.age, course, reason: leave.reason || deployment.reason })), state, maintenance, leave, ready: readyOf(state, maintenance, leave, mission) }
}

// ---- The readiness -----------------------------------------------------------------------------------------------------------

// The carriers of the fleet of `basis` (loadDeploymentBasis) with the craft of each, under `evaluation` (evaluateDeployment): { status, module, cycle, location, mission, groups }. `cycle` is the length in seconds that is assumed for every construction cycle. `status` is 'planned' for a class or a plan, which has no craft of its own, 'none' for a fleet with no hangar, no carried ship and no assigned one, or 'carriers'. Without the facts `loaded` for the fleet it is null.
//
// `mission` is { pending, halt, moments }, with { key, label } for each planned moment and `halt` the { seconds, reason } nothing is known after, or null. Each group is { key, state, name, fleet, carrier, craft }: `state` 'here', 'missing' (the craft name a ship the race does not have in this save) or 'elsewhere' (it is in another fleet), and `carrier` null for the last two. A carrier has `crew`, `clock` and `rest` (`now` from the save, `planned` by moment, `free` where the game sets no limit), `overdue`, `hangar` (the result of `bayFit` with what is damaged) and `absent`. A craft has the same clocks, `maintenance`, `leave`, `state` (`stateOf`, and 'away' for one assigned here that is not aboard) and `ready`, the days until both clocks are clear.
export const carrierReadiness = (basis, evaluation, loaded) => {
  if (basis.subject.type !== 'fleet') return { status: 'planned', groups: [] }
  if (!loaded || loaded.fleetId !== Number(basis.subject.id)) return null
  // The schedule is the one the evaluation runs on.
  const facts = { ...loaded, cycle: basis.cycle.seconds, since: basis.cycle.since }
  const byKey = new Map(basis.ships.map((ship) => [ship.key, ship]))
  const planned = new Map(evaluation.ships.map((ship) => [ship.key, ship]))
  const links = new Map(facts.roster.map((ship) => [ship.ShipID, ship]))
  const hosts = new Map(basis.ships.filter(({ key }) => facts.hangars.has(key) || facts.roster.some(({ MothershipID, AssignedMSID }) => MothershipID === key || AssignedMSID === key)).map(({ key }) => [key, []]))
  const outside = new Map()

  for (const ship of basis.ships) {
    const { MothershipID } = ship.row
    const { AssignedMSID } = links.get(ship.key)

    if (MothershipID > 0) {
      const list = hosts.get(MothershipID) || outside.get(MothershipID) || outside.set(MothershipID, []).get(MothershipID)

      list.push(ship)
    } else if (hosts.has(AssignedMSID)) hosts.get(AssignedMSID).push(ship)
  }

  if (!hosts.size && !outside.size) return { status: 'none', groups: [] }
  const listed = [...hosts, ...outside].flatMap(([key, craft]) => [key, ...craft.map((ship) => ship.key)])
  const mission = missionOf(evaluation, listed)
  const nameOf = (id) => (byKey.get(id) || {}).name || (facts.others.get(id) || {}).ShipName || null
  const craftIn = (list, hostKey, state) => list.map((ship) => {
    const { MothershipID } = ship.row
    const { AssignedMSID } = links.get(ship.key)
    // An assignment is told only where it differs from the ship the craft is listed under.
    const assigned = AssignedMSID > 0 && AssignedMSID !== hostKey ? { name: nameOf(AssignedMSID) } : null

    return craftOf(ship, planned.get(ship.key), mission, facts, { host: byKey.get(hostKey) || null, hostState: MothershipID > 0 ? state : 'none', assigned })
  })
  const shown = new Set(listed)
  const crews = new Map([...hosts].map(([key, craft]) => [key, craftIn(craft, key, 'here')]))
  const strays = new Map([...outside].map(([key, craft]) => [key, craftIn(craft, key, facts.others.has(key) ? 'elsewhere' : 'missing')]))
  const carried = new Map([...crews.values(), ...strays.values()].flat().filter(({ aboard }) => aboard).map((craft) => [craft.key, craft]))
  const groups = [
    ...[...crews].map(([key, craft]) => ({ key, state: 'here', name: byKey.get(key).name, fleet: null, carrier: carrierOf(byKey.get(key), planned.get(key), mission, facts, shown, carried.get(key)), craft })),
    ...[...strays].map(([key, craft]) => {
      const other = facts.others.get(key)

      return { key, state: other ? 'elsewhere' : 'missing', name: other ? other.ShipName : null, fleet: other ? other.FleetName : null, carrier: null, craft }
    }),
  ]

  // Craft without a mothership here come first, and carriers without craft last.
  const place = ({ state, craft }) => (state !== 'here' ? 0 : craft.length ? 1 : 2)

  return { status: 'carriers', module: facts.module, cycle: facts.cycle, location: facts.location, mission: { pending: mission.pending, halt: mission.halt || null, moments: mission.moments.map(({ key }) => ({ key, label: labelOf(evaluation.mission, key) })) }, groups: groups.sort((a, b) => place(a) - place(b)) }
}

const FIGURE_DIGITS = 6
const textOf = (result) => (isAvailable(result) ? result.value.toFixed(FIGURE_DIGITS) : result.inputs.missing.join())

// The craft of a group as lines of a table: craft of one class that agree in every figure and state share a line, as { key, names, craft }.
export const craftLines = (craft) => {
  const lines = new Map()

  craft.forEach((one) => {
    const { ShipClassID, crew, clock, rest, state, maintenance, leave, ready, assigned, aboard } = one
    const text = JSON.stringify([ShipClassID, crew.aboard, [clock, rest].map(({ now, planned }) => [textOf(now), Object.values(planned).map(textOf)]), state, maintenance, leave, textOf(ready), assigned, aboard])
    const line = lines.get(text)

    if (line) line.names.push(one.name)
    else lines.set(text, { key: one.key, names: [one.name], craft: one })
  })

  return [...lines.values()]
}
