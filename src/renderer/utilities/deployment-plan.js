// What a mission does to a fleet, or to one ship of a class: the maintenance clock, failure chance, supplies, deployment and fuel of every ship now, at the destination and at the end, with the ship that limits each budget. `loadDeploymentBasis` reads what flies, `missionRoute` works out the way there, and `evaluateDeployment` joins the two without the database.
//
// Speed, burn and carried or towed ships come from utilities/fleet-profile.js, the clocks and stocks from utilities/ship-runtime.js, the maintenance arithmetic from utilities/design-rules.js and the figures of a class plan from utilities/class-plan.js. This module only runs them through the time the mission takes.
//
// - The mission is a list of `segments`, flown one after the other. Every segment is a flight for now, and only a flight burns fuel (`flownAt`). A wait, a refill or a service stop is another kind of segment.
// - A fleet moves together, so it gets no further when the first ship that burns runs dry (`stopOf`), and nobody burns after that. The game holds it to 1 km/s, and with an empty tank it covers no distance at that speed. A route is then not finished, and nothing is told of an arrival it does not make. In a mission of a set duration the clocks run on.
// - One function, `stateAt`, gives a ship's state at a moment. The end figures and the charts both read it, so they cannot differ.
// - Present tanks and full tanks are two results. Full tanks are hypothetical and never count towards the verdict.
// - A figure the save cannot tell is unavailable with its reason. It leaves the check of that budget unknown, never met.
// - The supplies a mission is expected to use follow the class window's yearly series from the ship's own clock. That is a heuristic. Nothing here is a chance of getting home.

import { quartersFor } from './class-crew'
import { evaluatePlan, planOf } from './class-plan'
import { place } from './deep-links'
import { classLifeAge, classLifeSpend, clockStep, enduranceHours, incrementFailureChance } from './design-rules'
import { fleetProfile, loadFleetShips } from './fleet-profile'
import { NO_OVERHAULS, loadGameOption } from './game-options'
import { combine, envelope, isAvailable, joinAssumptions, ofRule, registerRule, sumResults, unavailable } from './provenance'
import { distanceResult, planResults, planRoute, transitOptions, travelTime, withoutWaits } from './route-plan'
import { ageResult } from './route-position'
import { clockModeOf, deploymentModeOf, loadShipRuntime } from './ship-runtime'
import { SECONDS_PER_YEAR, fleetCanTransit } from './transport'
import { TRAINING_COMMAND, TRAINING_JOINS } from './warnings/common'

const SECONDS_PER_HOUR = 3600
const SECONDS_PER_DAY = 86400
const HOURS_PER_DAY = 24
const DAYS_PER_YEAR = SECONDS_PER_YEAR / SECONDS_PER_DAY
// The game's month of deployment.
const DAYS_PER_MONTH = 30
const UNDER_OVERHAUL = 2
const CREW_QUARTERS = 2
const HANGARS = [43, 58]
// The berths the game counts for every hangar of a damaged ship, whatever the size of the hangar.
const HANGAR_BERTHS = 20
const GRAVITATIONAL_SURVEY = 6
const GEOLOGICAL_SURVEY = 7
const TOLERANCE = 1e-9
const SERIES_POINTS = 48

const VERSIONS = ['3.3.x']

const RULE = Object.freeze({
  STATED: 'deployment.stated',
  CRUISE: 'deployment.cruise',
  DURATION: 'deployment.duration',
  BURN: 'deployment.burn',
  FUEL: 'deployment.fuel',
  FUEL_NEED: 'deployment.fuelNeed',
  ENDURANCE: 'deployment.endurance',
  STOP: 'deployment.stop',
  RANGE: 'deployment.range',
  CLOCK: 'deployment.clock',
  LIFE: 'deployment.classLife',
  FAILURE: 'deployment.failureRate',
  PASS: 'deployment.cycle',
  SUPPLY_USE: 'deployment.supplyUse',
  SUPPLIES: 'deployment.supplies',
  SUPPLY_REACH: 'deployment.supplyReach',
  AGE: 'deployment.age',
  SHARE: 'deployment.share',
  CROSSING: 'deployment.crossing',
})

const rule = (id, verification, units, note, structure = [], assumptions = []) => registerRule({ id, versions: VERSIONS, verification, units, note, structure, assumptions })

rule(RULE.STATED, 'assumed', '', 'A clock, stock or limit stated for the plan. It is not read from the save.')
rule(RULE.CRUISE, 'estimated', 'km/s', 'The chosen share of the top speed, cut to the whole km/s a fleet can be set to and never under 1. The top speed is that of the slowest ship under its own power.', ['transport.fleetSpeed'])
rule(RULE.DURATION, 'assumed', 'days', 'The length of the mission as entered.', [], ['The fleet flies at the cruise speed for the whole of the duration, as long as its fuel lasts'])
rule(RULE.BURN, 'estimated', 'L a day', 'What the ship burns in a day at the cruise speed. A ship burns at the share of its own top speed the fleet sails at. A carried or towed ship burns nothing.', ['transport.fleetBurn'])
rule(RULE.FUEL, 'estimated', 'L', 'The fuel at the start less the burn over the time flown, and never under 0. Tanks are not shared between ships. Once the first ship under its own power runs dry, the fleet covers no more distance and no ship burns.', ['FCT_Ship.Fuel', 'deployment.burn'], ['No ship is refuelled on the way'])
rule(RULE.FUEL_NEED, 'estimated', 'L', 'The burn over the time flown, with the reserve that must be left at the end.', ['deployment.burn'])
rule(RULE.ENDURANCE, 'estimated', 'days', 'How long the fuel above the reserve lasts at the cruise speed.', ['deployment.burn'])
rule(RULE.STOP, 'estimated', 'days', 'When the first ship under its own power runs out of fuel. That holds the whole fleet to 1 km/s, and with an empty tank it covers no distance at that speed.', ['deployment.burn'], ['No ship is refuelled on the way'])
rule(RULE.RANGE, 'estimated', 'km', 'How far all of the fuel takes the ship at the cruise speed. The speed does not change it, because a slower ship burns less in proportion.', ['deployment.burn'])
rule(RULE.CLOCK, 'estimated', 'years', 'The maintenance clock at the end. Away from maintenance it grows with time. A commercial class has its clock set to now, and a military hangar takes four years off a carried ship\'s clock each year.', ['FCT_Ship.LastOverhaul', 'design.maintenanceClock'], ['The mission leaves now and no maintenance facility or module covers the ship on the way'])
rule(RULE.LIFE, 'estimated', '×', 'The clock at the end over the class\'s maintenance life. The class life starts from a fresh clock and the full supplies of the class, so it is a yardstick and not this ship\'s own limit.', ['design.maintenanceLifeSeries'])
rule(RULE.FAILURE, 'estimated', '% a year', 'The annual failure rate times the maintenance clock. It is the rate before the crew, the officers and the length of the construction cycle count.', ['FCT_ShipClass.BaseFailureChance', 'FCT_Ship.LastOverhaul'])
rule(RULE.PASS, 'confirmed', 'days', 'The shortest construction cycle of this game. Ships are tested for failures once a cycle.', ['FCT_Game.MinConstructionPeriod'])
rule(RULE.SUPPLY_USE, 'estimated', 'MSP', 'A heuristic: the supplies the class window\'s yearly series spends between the ship\'s clock now and at the end. Real failures come at random and cost the price of the part that fails.', ['design.maintenanceLifeSeries'], ['The crew and the officers do not change the expected use', 'Every failure costs the average repair'])
rule(RULE.SUPPLIES, 'estimated', 'MSP', 'The supplies aboard less the expected use, and never under 0.', ['FCT_Ship.CurrentMaintSupplies', 'deployment.supplyUse'], ['No supplies are taken aboard on the way'])
rule(RULE.SUPPLY_REACH, 'estimated', 'days', 'How long the supplies above the reserve last at the expected use.', ['deployment.supplyUse'])
rule(RULE.AGE, 'estimated', 'months', 'The months since shore leave at the end. Away from a colony or a recreational module they grow with time.', ['FCT_Ship.LastShoreLeave'], ['The mission leaves now and gives no shore leave on the way'])
rule(RULE.SHARE, 'estimated', '×', 'The months since shore leave over the planned deployment of the class. Morale starts to fall above 1.', ['FCT_Ship.LastShoreLeave', 'FCT_ShipClass.PlannedDeployment'])
rule(RULE.CROSSING, 'estimated', 'days', 'How long until the months since shore leave pass the planned deployment, or the share of it chosen as the limit. It is 0 for a ship that is past it.', ['deployment.share'])

const known = (value) => Number.isFinite(value)
const lacks = (id, reasons, units) => unavailable({ rule: id, missing: Array.isArray(reasons) ? reasons : [reasons], units })
const stated = (value, what, units) => ofRule({ rule: RULE.STATED, value, units, inputs: { present: [what] } })
const missingOf = (result) => (isAvailable(result) ? [] : result.inputs.missing)
const within = (required, actual) => required <= actual + TOLERANCE * Math.max(1, Math.abs(actual))

// ---- What flies --------------------------------------------------------------------------------------------------------

export const LIMIT_DEFAULTS = Object.freeze({ fuelReserve: 0, supplyReserve: 0, deploymentShare: 1 })
// What can be stated about the ship of a class or a plan. A part left null is unknown.
export const NO_STATE = Object.freeze({ clockYears: null, deploymentMonths: null, fuelShare: null, supplyShare: null })

const TRAINING_REASON = 'the fleet is under a Training command, which ages its clocks twice as fast and burns extra fuel; this is not worked out here'
const OVERHAUL_REASON = 'the ship is under overhaul, and its clock when it leaves is not known'
const YARD_REASON = 'the ship is in a shipyard task, and when it can leave is not known'

const nothing = (status, subject, problem, name = '') => Object.freeze({ status, subject, name, problem, notes: [], ships: [], place: null })

// The ships of `rows` whose people may not fit their quarters, which makes their deployment run faster. The game looks only at ships with damage or survivors. It counts the crew aboard and `HANGAR_BERTHS` for every working hangar, though a class sizes its quarters by the space of its hangars, so a ship with a boat bay can be crowded after damage to any other part. The cryogenic berths that can take survivors are not read, so a ship with survivors is always among them.
const crowdedShips = (rows) => new Set(rows.filter(({ Survivors, Crew, Hangars, Quarters, Months, Efficiency }) => Survivors || quartersFor({ people: Crew + Hangars * HANGAR_BERTHS, months: Months, efficiency: Efficiency }) > Quarters).map(({ ShipID }) => ShipID))

const crowdingSql = (fleetId, GameID) => {
  const working = '(FCT_ClassComponent.NumComponent - coalesce((select FCT_DamagedComponent.Number from FCT_DamagedComponent where FCT_DamagedComponent.ShipID = FCT_Ship.ShipID and FCT_DamagedComponent.GameID = FCT_Ship.GameID and FCT_DamagedComponent.ComponentID = FCT_ClassComponent.ComponentID), 0))'
  const total = (what, types) => `coalesce((select sum(${what}) from FCT_ClassComponent inner join FCT_ShipDesignComponents on FCT_ShipDesignComponents.SDComponentID = FCT_ClassComponent.ComponentID where FCT_ClassComponent.ClassID = FCT_Ship.ShipClassID and FCT_ShipDesignComponents.ComponentTypeID in (${types.join(', ')})), 0)`
  const survivors = 'exists (select 1 from FCT_Survivors where FCT_Survivors.ShipID = FCT_Ship.ShipID and FCT_Survivors.GameID = FCT_Ship.GameID)'

  return `select FCT_Ship.ShipID, FCT_Ship.CurrentCrew as Crew, FCT_ShipClass.PlannedDeployment as Months, FCT_ShipClass.CrewDesignEfficiency as Efficiency, ${survivors} as Survivors, ${total(working, HANGARS)} as Hangars, ${total(`${working} * FCT_ShipDesignComponents.ComponentValue`, [CREW_QUARTERS])} as Quarters from FCT_Ship inner join FCT_ShipClass on FCT_ShipClass.ShipClassID = FCT_Ship.ShipClassID where FCT_Ship.FleetID = ${fleetId} and FCT_Ship.GameID = ${GameID} and (${survivors} or exists (select 1 from FCT_DamagedComponent where FCT_DamagedComponent.ShipID = FCT_Ship.ShipID and FCT_DamagedComponent.GameID = FCT_Ship.GameID))`
}

// Why a ship's clock cannot be run forward, or null. `training` is the reason its fleet's command gives, if any.
const clockStop = (mode, reason, { training, overhaul, yardTask }) => {
  if (training) {
    return training
  } else if (yardTask === 'active') {
    return YARD_REASON
  } else if (overhaul && (mode === 'support' || mode === 'supply')) {
    return OVERHAUL_REASON
  }

  return mode === 'unknown' ? reason : null
}

const UNTESTED = {
  reset: 'the clock of the ship is always now, so the game does not test it for failures',
  supply: 'the game does not test a supply ship away from maintenance for failures',
  advanced: 'the game does not test a ship in a military hangar for failures',
}

const shipOf = (row, record, { training, noOverhauls, crowded }) => {
  const { support, maintenance, deployment } = record
  // The game's maintenance pass has no case of its own for a ship under tow: its clock runs as it would alone.
  const { mode, reason } = support.towed === true && support.hangared === false ? clockModeOf(row, false, support.yardTask, { noOverhauls, npr: row.RaceNPR === 1 }) : { mode: maintenance.clockMode, reason: maintenance.clockReason }
  const overhaul = row.MaintenanceState === UNDER_OVERHAUL
  const stop = support.case === 'unknown' ? support.reason : clockStop(mode, reason, { training, overhaul, yardTask: support.yardTask })
  const carried = support.hangared === true
  const deploymentStop = deployment.mode === 'unknown' ? deployment.reason : training || (carried ? 'the ship is carried: its months since shore leave do not rise, but how fast they fall follows the carrier\'s deployment, which is not worked out here' : crowded.has(row.ShipID) ? 'the ship has survivors aboard, or more people than its undamaged quarters hold, and crowding speeds up its deployment' : null)

  return {
    key: row.ShipID,
    name: record.ShipName || record.ClassName,
    ShipClassID: record.ShipClassID,
    className: record.ClassName,
    row,
    fuel: record.stocks.fuel,
    fuelCapacity: ofRule({ rule: 'shipRuntime.observed', value: row.FuelCapacity, inputs: { present: ['the fuel capacity less damaged tanks'] }, units: 'L' }),
    supplies: record.stocks.maintSupplies,
    supplyCapacity: record.class.maintSupplies,
    clock: { mode, stop, commercial: record.class.commercial, age: maintenance.age, hangarRate: mode === 'advanced' ? maintenance.ageRate.value : null, untested: UNTESTED[mode] || null, failureRate: maintenance.failureRate, repairCost: record.class.repairCost, life: record.class.life, crewPerformance: record.crew.performance },
    deployment: { mode: deployment.mode, reason: deployment.reason, stop: deploymentStop, falls: carried && !training, age: deployment.age, planned: deployment.planned },
  }
}

const loadFleetBasis = async (database, scope, subject, { generation }) => {
  const { GameID, RaceID } = scope
  const id = Number(subject.id)
  const [[[fleet]], rows, runtime, noOverhauls, [crowding]] = await Promise.all([
    database.query(`select FCT_Fleet.FleetID, FCT_Fleet.FleetName, FCT_Fleet.SystemID, FCT_Fleet.Xcor, FCT_Fleet.Ycor, FCT_Fleet.ShippingLine, FCT_Fleet.Speed, FCT_Fleet.UseMaximumSpeed, FCT_Game.MinConstructionPeriod as CycleSeconds, ${TRAINING_COMMAND} as Training from FCT_Fleet inner join FCT_Game on FCT_Game.GameID = FCT_Fleet.GameID ${TRAINING_JOINS} where FCT_Fleet.FleetID = ${id} and FCT_Fleet.GameID = ${GameID} and FCT_Fleet.RaceID = ${RaceID}`),
    loadFleetShips(database, { GameID, RaceID, fleetWhere: `FCT_Fleet.FleetID = ${id}` }),
    loadShipRuntime(database, { GameID, RaceID, fleetIds: [id], generation }),
    loadGameOption(database, { GameID }, NO_OVERHAULS),
    database.query(crowdingSql(id, GameID)),
  ])

  if (!fleet) {
    return nothing('missing', subject, 'The race has no such fleet in this save.')
  } else if (!rows.length) {
    return nothing('empty', subject, `${fleet.FleetName} has no ships.`, fleet.FleetName)
  }

  const records = new Map(runtime.ships.map((ship) => [ship.ShipID, ship]))
  const training = fleet.Training === 0 ? null : fleet.Training === 1 ? TRAINING_REASON : 'the command of the fleet is not in the save, and a Training command changes how its ships age'
  const context = { training, noOverhauls, crowded: crowdedShips(crowding) }

  return Object.freeze({
    status: 'ok',
    subject,
    name: fleet.FleetName,
    problem: null,
    notes: [],
    revision: runtime.revision,
    fleet: { FleetID: fleet.FleetID, FleetName: fleet.FleetName, Speed: fleet.Speed, UseMaximumSpeed: fleet.UseMaximumSpeed },
    // A shipping line flies its ships without fuel, and a trainee burns more than its flight.
    fuelStop: fleet.ShippingLine > 0 ? 'the fleet belongs to a shipping line, whose fuel is not worked out here' : training,
    motionStop: null,
    cycleDays: fleet.CycleSeconds / SECONDS_PER_DAY,
    canTransit: fleetCanTransit(rows),
    place: Object.freeze({ key: place.fleet(fleet.FleetID), kind: 'fleet', group: 'fleet', name: fleet.FleetName, SystemID: fleet.SystemID, Xcor: fleet.Xcor, Ycor: fleet.Ycor }),
    ships: rows.map((row) => shipOf(row, records.get(row.ShipID), context)),
  })
}

// A stock or clock of a planned ship: what the scenario states, else unknown. A class has none of its own.
const statedPart = (value, what, units, of = null) => {
  if (value === null || value === undefined) {
    return lacks(RULE.STATED, `${what}: a class has none of its own, and the scenario states none`, units)
  }

  return of ? combine({ rule: RULE.STATED, units, parts: { capacity: of }, compute: ({ capacity }) => capacity * value }) : stated(value, what, units)
}

// A class is checked for deployment when it has a military component or a survey sensor.
const moraleChecked = (entries) => {
  const parts = entries.filter(({ count }) => count !== 0).map(({ component }) => component)

  return parts.some(({ type, flags }) => flags.military === true || type.id === GRAVITATIONAL_SURVEY || type.id === GEOLOGICAL_SURVEY) ? true : parts.some(({ flags }) => flags.military === null) ? null : false
}

const planOfSubject = (subject, planContext, planEntries) => {
  if (subject.type === 'class') {
    const shipClass = planContext.classById.get(subject.id)

    return shipClass ? { plan: planOf(shipClass), name: shipClass.name, notes: [] } : { problem: 'The race has no such class in this save.' }
  }

  const entry = planEntries.find(({ uuid }) => uuid === subject.uuid)
  const plan = entry && entry.payload.alternatives[subject.alternative - 1]

  if (!entry) {
    return { problem: 'The saved class plan is not among the records of this campaign and race.' }
  }

  return plan ? { plan, name: `${entry.name}: ${plan.name}`, notes: entry.issues.map(({ text }) => text) } : { problem: `${entry.name} has no alternative ${subject.alternative}.`, name: entry.name }
}

const loadClassBasis = async (database, scope, subject, { planContext, planEntries, state }) => {
  const { plan, name, notes, problem } = planOfSubject(subject, planContext, planEntries)

  if (problem) {
    return nothing('missing', subject, problem, name)
  }

  const evaluation = evaluatePlan(plan, planContext)

  if (evaluation.status !== 'resolved') {
    return { ...nothing('unresolved', subject, `The class cannot be worked out. Missing: ${evaluation.missing.join(', ')}.`, name), notes }
  }

  const { GameID, RaceID } = scope
  const [[[game]], noOverhauls] = await Promise.all([
    database.query(`select FCT_Game.MinConstructionPeriod as CycleSeconds, FCT_Race.NPR, coalesce((select FCT_ShipClass.SupplyShip from FCT_ShipClass where FCT_ShipClass.ShipClassID = ${plan.baseId === null ? 0 : Number(plan.baseId)} and FCT_ShipClass.GameID = FCT_Game.GameID and FCT_ShipClass.RaceID = FCT_Race.RaceID), 0) as SupplyShip from FCT_Game inner join FCT_Race on FCT_Race.GameID = FCT_Game.GameID and FCT_Race.RaceID = ${RaceID} where FCT_Game.GameID = ${GameID}`),
    loadGameOption(database, { GameID }, NO_OVERHAULS),
  ])
  const { figures, maintenance, jump, entries } = evaluation
  const power = figures.enginePower.value
  // A saved class keeps the type it is stored with.
  const commercial = maintenance.basis === 'saved' ? planContext.classById.get(plan.baseId).commercial : evaluation.classification.commercial
  const context = { noOverhauls, npr: game.NPR === 1 }
  const { mode, reason } = clockModeOf({ Commercial: commercial, SupplyShip: game.SupplyShip }, false, 'none', context)
  const deployment = deploymentModeOf({ MoraleCheckRequired: moraleChecked(entries), PlannedDeployment: plan.months }, context)
  const own = { ...NO_STATE, ...state }
  const row = { ShipID: 0, ShipName: name, ClassName: name, FleetID: 0, FleetName: name, Size: figures.sizeHS.value, EnginePower: power, UndamagedEnginePower: power, MaxSpeed: figures.speedKmS.value, OverhaulFactor: 1, MaintenanceState: 0, FuelEfficiency: power > 0 && isAvailable(figures.burnPerHour) ? figures.burnPerHour.value / power : power === 0 ? 0 : null, FuelCapacity: figures.fuelLitres.value, Fuel: null, CargoCapacity: 0, ColonistCapacity: 0, MothershipID: 0, TractorTargetShipID: 0, TractorParentShipID: 0, TractorTargetShipyardID: 0 }

  return Object.freeze({
    status: 'ok',
    subject,
    name,
    problem: null,
    notes,
    revision: null,
    fleet: { FleetID: 0, FleetName: name },
    fuelStop: null,
    motionStop: missingOf(figures.burnPerHour).join(', ') || null,
    cycleDays: game.CycleSeconds / SECONDS_PER_DAY,
    canTransit: Boolean(jump) && jump.fits.value === true && jump.accepts.value === true,
    place: null,
    ships: [{
      key: 0,
      name,
      ShipClassID: plan.baseId,
      className: name,
      row,
      fuel: statedPart(own.fuelShare, 'the fuel aboard', 'L', figures.fuelLitres),
      fuelCapacity: figures.fuelLitres,
      supplies: statedPart(own.supplyShare, 'the supplies aboard', 'MSP', figures.msp),
      supplyCapacity: figures.msp,
      clock: { mode, stop: clockStop(mode, reason, { training: null, overhaul: false, yardTask: 'none' }), commercial, age: mode === 'reset' ? ofRule({ rule: RULE.CLOCK, value: 0, inputs: { present: ['the class type'] } }) : statedPart(own.clockYears, 'the maintenance clock', 'years'), hangarRate: null, untested: UNTESTED[mode] || null, failureRate: maintenance.afr, repairCost: maintenance.repair, life: maintenance.life, crewPerformance: ofRule({ rule: RULE.STATED, value: 1, inputs: { present: ['an average crew'] }, assumptions: ['A planned ship has an average crew at full morale'] }) },
      deployment: { mode: deployment.mode, reason: deployment.reason, stop: deployment.mode === 'unknown' ? deployment.reason : null, falls: false, age: statedPart(own.deploymentMonths, 'the months since shore leave', 'months'), planned: figures.deploymentMonths },
    }],
  })
}

// What `evaluateDeployment` flies: { status, subject, name, problem, notes, place, canTransit, ships, ... }. `status` is 'ok', 'missing' (a fleet, class or plan that is not there, or is another race's), 'empty' (a fleet with no ships) or 'unresolved' (a plan with a part this save cannot price), and `problem` says so in words. `place` is where a fleet is now and null for a class.
// `subject` is that of `queryDeployment` (utilities/deep-links.js) other than a scenario. A class or a plan needs `planContext` (loadPlanContext), a plan also `planEntries` (the entries of readClassPlans). `state` is what a scenario states about the ship of a class or a plan ({ clockYears, deploymentMonths, fuelShare, supplyShare }).
export const loadDeploymentBasis = (database, scope, subject, { generation = null, planContext = null, planEntries = [], state = null } = {}) => (subject.type === 'fleet' ? loadFleetBasis(database, scope, subject, { generation }) : loadClassBasis(database, scope, subject, { planContext, planEntries, state }))

// ---- The way there -----------------------------------------------------------------------------------------------------

const noRoute = (status, reason) => Object.freeze({ status, reason, segments: [], plan: null, positions: null, km: null, jumps: null, age: null })

// The route of a mission on the saved positions (the static mode of utilities/route-position.js): { status, reason, segments, plan, positions, km, jumps, age }. `origin`, `destination` and `returnTo` are places as Route Finder has them; `returnTo` is also 'none' or 'origin'. `basis` is that of `loadDeploymentBasis`: a fleet or class that cannot open a jump point uses stabilised ones only. `options` are `planRoute`'s `order`, `canEnter` and `lagrangePoints`. `status` is 'ok', 'incomplete' (an end is not picked), 'unavailable' (an end is not in the save) or 'noroute'.
// Each segment is { kind: 'flight', phase: 'out' or 'back', from, to, km, jumps, steps, positions }. A speed turns them into times in `evaluateDeployment`.
export const missionRoute = (basis, { origin = basis.place, destination, returnTo = 'none', jumpPoints, facts = null, options = {} }) => {
  if (!origin || !destination) {
    return noRoute('incomplete', origin ? 'No destination is picked.' : 'A class has no position of its own. Pick where the mission starts.')
  }

  const home = returnTo === 'none' ? null : returnTo === 'origin' ? origin : returnTo
  const stops = [origin, destination, ...(home ? [home] : [])]
  const gone = stops.find((stop) => stop.unavailable)

  if (gone) {
    return noRoute('unavailable', `${gone.name || gone.key} is not in this save.`)
  }

  const transit = transitOptions({ gatesOnly: !basis.canTransit, civilian: false }, jumpPoints)
  const plan = planRoute(stops, { cycle: false, jumpPoints, facts, order: 'km', canTransit: transit.canTransit, ...options })
  const figures = planResults(plan, [...transit.assumptions, ...(basis.canTransit ? [] : ['Only stabilised jump points are used, because the ships cannot open one'])])
  const broken = plan.legs.find((leg) => !leg.route)

  if (broken) {
    return Object.freeze({ ...noRoute('noroute', `No explored route leads from ${broken.from.name} to ${broken.to.name}.`), plan, km: figures.km, jumps: figures.jumps, positions: plan.positions, age: ageResult(plan.positions) })
  }

  const segments = plan.legs.map((leg, index) => Object.freeze({ kind: 'flight', phase: index ? 'back' : 'out', from: leg.from, to: leg.to, km: leg.route.km, jumps: leg.route.jumps, steps: leg.steps, positions: leg.positions }))

  return Object.freeze({ status: 'ok', reason: null, segments, plan, positions: plan.positions, km: figures.km, jumps: figures.jumps, age: ageResult(plan.positions) })
}

// A mission of `days` with no place to go: one flight out, or out for half of the time and back for the rest.
const durationSegments = (days, returnTo) => (returnTo === 'origin' ? ['out', 'back'] : ['out']).map((phase, _index, phases) => ({ kind: 'flight', phase, from: null, to: null, km: null, jumps: null, steps: [], positions: null, seconds: days * SECONDS_PER_DAY / phases.length }))

// ---- A ship through the mission ----------------------------------------------------------------------------------------

// The seconds flown by `seconds` into the mission.
const flownAt = (segments, seconds) => segments.reduce((flown, { kind, startSeconds, endSeconds }) => (kind === 'flight' ? flown + Math.min(Math.max(seconds - startSeconds, 0), endSeconds - startSeconds) : flown), 0)

const clockAt = ({ mode, clockStop: stop, hangarRate, age }, seconds) => {
  if (stop || age === null) {
    return null
  }

  const years = seconds / SECONDS_PER_YEAR

  if (mode === 'advanced') {
    return Math.max(0, age + hangarRate * years)
  }

  const step = clockStep({ mode, overhaul: false, ageYears: age, elapsedYears: years, support: 0 })

  return step && step.ageYears
}

const suppliesUsed = ({ untested, firstYear, age }, clock) => (clock === null ? null : untested ? 0 : firstYear === null ? null : classLifeSpend({ firstYear, ageYears: clock }) - classLifeSpend({ firstYear, ageYears: age }))

// Whether the fleet has run dry (`stopOf`, null when it does not) before `seconds`.
const comesBefore = (stop, seconds) => stop !== null && !within(seconds, stop.seconds)
const burning = (flown, stop) => (stop ? Math.min(flown, stop.flown) : flown)

// Where the first ship under its own power runs dry, and the fleet gets no further, when each leaves with `stockOf(ship)`, or null when every ship has the fuel for the whole mission: { ship, flown, seconds, days, leg, phase, to, reason }. `flown` are the seconds of flight until then, `seconds` those since the start, `leg` the segment it is on.
const stopOf = (ships, participants, { segments, stockOf, time, tanks = '' }) => {
  const whole = flownAt(segments, segments[segments.length - 1].endSeconds)
  const first = ships.reduce((soonest, ship, index) => {
    const { role, burn } = participants[index]
    const stock = stockOf(ship)

    if (role !== 'independent' || !(burn > 0) || !isAvailable(stock) || within(burn * whole / SECONDS_PER_HOUR, stock.value)) return soonest
    const flown = stock.value / burn * SECONDS_PER_HOUR

    return !soonest || flown < soonest.flown ? { ship, stock, flown } : soonest
  }, null)

  if (!first) return null
  const { ship, stock, flown } = first
  const ends = segments.map(({ endSeconds }) => flownAt(segments, endSeconds))
  const leg = ends.findIndex((end) => flown < end)
  const { phase, to, endSeconds } = segments[leg]
  const seconds = endSeconds - (ends[leg] - flown)
  const days = seconds / SECONDS_PER_DAY

  return Object.freeze({ ship: { key: ship.key, name: ship.name }, flown, seconds, days: combine({ rule: RULE.STOP, parts: { stock, time }, compute: () => days }), leg, phase, to: to && to.name, reason: `${tanks}${ship.name} runs out of fuel ${flown > 0 ? `after ${Number(days.toFixed(1))} days` : 'at the start'}${to ? ` on the way to ${to.name}` : ''}, which holds the fleet to 1 km/s, and without fuel it covers no distance at that speed` })
}

// The state of a ship `seconds` into the mission, null for a part that is not known: fuel and full-tank fuel in L, supplies in MSP, the clock in years, and the months and share of its deployment.
// `voyage` is { segments, route, stop, stopFull }: nothing is known of a route after the fleet has run dry, and in a duration the tanks stay as they are then.
const stateAt = ({ segments, route, stop, stopFull }, flow, seconds) => {
  const flown = flownAt(segments, seconds)
  const over = (halt) => route && comesBefore(halt, seconds)
  const left = (stock, used) => (stock === null || used === null ? null : Math.max(0, stock - used))
  const burnt = (halt) => (flow.burnHour === null || over(halt) ? null : flow.burnHour * burning(flown, halt) / SECONDS_PER_HOUR)
  const clock = over(stop) ? null : clockAt(flow, seconds)
  const months = over(stop) || flow.deploymentStop || flow.deploymentAge === null ? null : flow.deploymentAge + seconds / SECONDS_PER_DAY / DAYS_PER_MONTH

  return { fuel: left(flow.fuel, burnt(stop)), fuelFull: left(flow.fuelCapacity, burnt(stopFull)), clock, supplies: left(flow.supplies, suppliesUsed(flow, clock)), months: flow.deploymentLimited ? months : null, share: flow.deploymentLimited && months !== null ? months / flow.planned : null }
}

// ---- The evaluation ----------------------------------------------------------------------------------------------------

// The budgets, in the order the checklist lists them. A `hypothetical` one never counts towards the verdict, nor does a `yardstick`.
export const BUDGETS = Object.freeze([
  Object.freeze({ key: 'fuel', units: 'L' }),
  Object.freeze({ key: 'fuelFull', units: 'L', hypothetical: true }),
  Object.freeze({ key: 'supplies', units: 'MSP' }),
  Object.freeze({ key: 'deployment', units: 'months' }),
  Object.freeze({ key: 'classLife', units: 'years', yardstick: true }),
])

// One budget of one ship. `state` is 'limited', 'unlimited' (the mission takes nothing of it, with `reason`) or 'unknown'; `status` 'met', 'not-met', 'none' (nothing is required) or 'unknown'; `lasts` the days until it runs out.
const budgetOf = ({ required, actual, lasts, unlimited = null }) => {
  if (unlimited) {
    return { state: 'unlimited', status: 'none', reason: unlimited, required, actual, lasts: null }
  }

  const status = !isAvailable(required) || !isAvailable(actual) ? 'unknown' : within(required.value, actual.value) ? 'met' : 'not-met'

  return { state: isAvailable(lasts) ? 'limited' : 'unknown', status, reason: isAvailable(lasts) ? null : missingOf(lasts).join('; '), required, actual, lasts }
}

// What `required` asks is of the whole mission as planned, so a budget still answers when the fleet runs dry on the way. The figures at an arrival are of what happens, so they are not known for one the fleet does not make.
const evaluateShip = (ship, participant, { limits, elapsed, voyage, cruise, fuelStop, motionStop, cycle }) => {
  const { row, clock, deployment } = ship
  const role = participant.role
  const { segments, stop, stopFull } = voyage
  const seconds = segments ? segments[segments.length - 1].endSeconds : null
  const flown = segments ? flownAt(segments, seconds) : null
  // What stops the fleet hides the fuel of its carried and towed ships too, because nothing in it moves them.
  const burnStop = fuelStop || motionStop
  const runs = role === 'independent' && !burnStop
  const burnHour = burnStop ? null : role === 'independent' ? participant.burn : 0
  const burn = burnHour === null ? lacks(RULE.BURN, burnStop) : ofRule({ rule: RULE.BURN, value: burnHour * HOURS_PER_DAY, inputs: { present: [role === 'independent' ? 'the engines, the fuel use and the cruise speed' : 'the carrier or tug that moves the ship'] } })
  const checked = deployment.mode === 'checked'
  const yearOne = combine({ rule: RULE.SUPPLY_USE, parts: { repairCost: clock.repairCost, failureRate: clock.failureRate }, compute: (values) => values.repairCost * values.failureRate / 100 })
  const flow = { burnHour, fuel: ship.fuel.value, fuelCapacity: ship.fuelCapacity.value, supplies: ship.supplies.value, mode: clock.mode, clockStop: clock.stop, hangarRate: clock.hangarRate, age: clock.age.value, untested: clock.untested, firstYear: yearOne.value, deploymentLimited: checked, deploymentStop: deployment.stop, deploymentAge: deployment.age.value, planned: deployment.planned.value }
  const planned = segments ? stateAt({ ...voyage, stop: null, stopFull: null }, flow, seconds) : null
  const end = segments ? stateAt(voyage, flow, seconds) : null
  const turn = segments ? stateAt(voyage, flow, segments[0].endSeconds) : null
  // A figure at `time`, unless the fleet has run dry on its route before then.
  const arrived = (result, halt = stop, time = seconds) => (voyage.route && comesBefore(halt, time) && isAvailable(result) ? lacks(result.rule.id, halt.reason, result.units) : result)

  // ---- Fuel
  const tank = (stock, key, halt) => {
    const at = (state, time, moment) => (isAvailable(stock) && voyage.route && segments && comesBefore(halt, moment) ? lacks(RULE.FUEL, halt.reason) : combine({ rule: RULE.FUEL, parts: { stock, burn, time }, compute: () => state[key] }))
    const reserve = combine({ rule: RULE.FUEL, parts: { capacity: ship.fuelCapacity }, compute: ({ capacity }) => capacity * limits.fuelReserve })
    const lasting = (kept) => combine({ rule: RULE.ENDURANCE, parts: { stock, burn, reserve }, compute: (values) => enduranceHours({ fuel: Math.max(0, values.stock - (kept ? values.reserve : 0)), enginePower: row.UndamagedEnginePower, fuelPerEph: row.FuelEfficiency, fraction: participant.fraction }) / HOURS_PER_DAY })
    const lasts = runs ? lasting(true) : null

    return {
      now: stock,
      destination: at(turn, elapsed.destination, segments && segments[0].endSeconds),
      home: segments && segments.length > 1 ? at(end, elapsed.end, seconds) : null,
      end: at(end, elapsed.end, seconds),
      range: runs ? combine({ rule: RULE.RANGE, parts: { days: lasting(false), cruise }, compute: (values) => values.days * SECONDS_PER_DAY * values.cruise }) : null,
      budget: budgetOf({
        required: combine({ rule: RULE.FUEL_NEED, parts: { burn, time: elapsed.end, reserve }, compute: (values) => values.burn / HOURS_PER_DAY * flown / SECONDS_PER_HOUR + values.reserve }),
        actual: stock,
        lasts: burnStop ? lacks(RULE.ENDURANCE, burnStop) : lasts,
        unlimited: burnStop || role === 'independent' ? null : role === 'hangared' ? 'A carried ship burns nothing.' : 'A towed ship burns nothing.',
      }),
    }
  }
  const present = tank(ship.fuel, 'fuel', stop)
  const full = tank(ship.fuelCapacity, 'fuelFull', stopFull)
  const used = arrived(combine({ rule: RULE.FUEL_NEED, parts: { burn, time: elapsed.end }, compute: (values) => values.burn / HOURS_PER_DAY * burning(flown, stop) / SECONDS_PER_HOUR }))

  // ---- Clock and failures
  const clockNeed = clock.stop ? lacks(RULE.CLOCK, clock.stop) : combine({ rule: RULE.CLOCK, parts: { age: clock.age, time: elapsed.end }, compute: () => planned.clock })
  const clockEnd = arrived(clockNeed)
  const lifeYears = combine({ rule: 'design.maintenanceLifeSeries', parts: { life: clock.life }, compute: ({ life }) => life.life, units: 'years' })
  const lifeless = clock.commercial ? 'The game gives a commercial class no maintenance life.' : clock.stop || clock.mode === 'supply' ? null : clock.untested
  const rateAt = (age) => (clock.untested || !isAvailable(age) ? lacks(RULE.FAILURE, clock.untested ? clock.untested : missingOf(age)) : combine({ rule: RULE.FAILURE, parts: { failureRate: clock.failureRate, age }, compute: (values) => values.failureRate * values.age }))
  const chanceAt = (age, { crewStop = [], crew = [] } = {}) => {
    const stopped = clock.untested ? [clock.untested] : clock.stop ? [clock.stop] : [...crewStop, ...missingOf(age), ...missingOf(clock.failureRate), ...missingOf(clock.crewPerformance)]

    if (stopped.length) {
      return lacks('design.incrementFailureChance', stopped)
    }

    const chance = incrementFailureChance({ baseFailureChance: clock.failureRate.value, clockYears: age.value, elapsedYears: cycle.value / DAYS_PER_YEAR, uncoveredFraction: 1, crewPerformance: clock.crewPerformance.value, engineeringBonus: 1, training: false })

    return envelope({ ...chance, rule: chance.rule.id, assumptions: joinAssumptions(chance.assumptions, clock.crewPerformance.assumptions, crew, ['One construction cycle of the shortest length this game runs; a longer one raises the chance in proportion', 'No engineering bonus of a commander is counted; one lowers the chance']) })
  }

  // ---- Supplies
  const useNeed = clock.stop ? lacks(RULE.SUPPLY_USE, clock.stop) : clock.untested ? ofRule({ rule: RULE.SUPPLY_USE, value: 0, inputs: { present: ['the class type and the carrier'] } }) : combine({ rule: RULE.SUPPLY_USE, parts: { yearOne, clockEnd: clockNeed }, compute: () => suppliesUsed(flow, planned.clock) })
  const use = arrived(useNeed)
  const suppliesEnd = combine({ rule: RULE.SUPPLIES, parts: { stock: ship.supplies, use, time: elapsed.end }, compute: () => end.supplies })
  const supplyReserve = combine({ rule: RULE.SUPPLIES, parts: { capacity: ship.supplyCapacity }, compute: ({ capacity }) => capacity * limits.supplyReserve })
  const costless = !clock.stop && (clock.untested || (flow.firstYear === 0 ? 'No failure of this ship costs supplies.' : null))
  const supplyLasts = clock.stop ? lacks(RULE.SUPPLY_REACH, clock.stop) : combine({ rule: RULE.SUPPLY_REACH, parts: { stock: ship.supplies, reserve: supplyReserve, yearOne, age: clock.age }, compute: (values) => Math.max(0, classLifeAge({ firstYear: values.yearOne, spend: classLifeSpend({ firstYear: values.yearOne, ageYears: values.age }) + Math.max(0, values.stock - values.reserve) }) - values.age) * DAYS_PER_YEAR })

  // ---- Deployment
  const free = checked || deployment.mode === 'unknown' ? null : deployment.reason
  const allowed = combine({ rule: RULE.AGE, parts: { planned: deployment.planned }, compute: ({ planned }) => planned * limits.deploymentShare })
  const rests = checked && deployment.falls && deployment.age.value <= allowed.value ? 'A carried ship uses up none of its deployment.' : null
  const monthsNeed = deployment.stop ? lacks(RULE.AGE, deployment.stop) : free ? lacks(RULE.AGE, free) : combine({ rule: RULE.AGE, parts: { age: deployment.age, time: elapsed.end }, compute: () => planned.months })
  const monthsEnd = arrived(monthsNeed)
  const shareOf = (months) => (free ? lacks(RULE.SHARE, free) : combine({ rule: RULE.SHARE, parts: { months, planned: deployment.planned }, compute: (values) => values.months / values.planned }))
  const shareEnd = shareOf(monthsEnd)
  // Crew performance counts morale, which falls once the deployment is over.
  const tired = free ? [] : !isAvailable(shareEnd) ? missingOf(shareEnd) : within(shareEnd.value, 1) ? [] : ['the ship is past its planned deployment by then, so its morale and crew performance have fallen']
  const crossing = (limit) => (deployment.stop || free ? lacks(RULE.CROSSING, deployment.stop || free) : combine({ rule: RULE.CROSSING, parts: { age: deployment.age, planned: deployment.planned }, compute: (values) => Math.max(0, values.planned * limit - values.age) * DAYS_PER_MONTH }))

  return {
    key: ship.key,
    name: ship.name,
    ShipClassID: ship.ShipClassID,
    className: ship.className,
    role,
    roleText: participant.roleText,
    speed: participant.engine ? participant.engine.speed : null,
    fraction: known(participant.fraction) ? participant.fraction : null,
    conditions: participant.conditions,
    fuel: { capacity: ship.fuelCapacity, burn, used, now: present.now, destination: present.destination, home: present.home, end: present.end, range: present.range, full: { destination: full.destination, home: full.home, end: full.end, range: full.range } },
    clock: { mode: clock.mode, now: clock.age, end: clockEnd, life: lifeYears, lifeShare: combine({ rule: RULE.LIFE, parts: { clockEnd, life: lifeYears }, compute: (values) => values.clockEnd / values.life }) },
    failure: { state: clock.untested ? 'untested' : clock.stop || !isAvailable(clock.failureRate) || !isAvailable(clock.age) ? 'unknown' : 'tested', reason: clock.untested || clock.stop || null, rateNow: rateAt(clock.age), rateEnd: rateAt(clockEnd), chanceNow: chanceAt(clock.age), chanceEnd: chanceAt(clockEnd, { crewStop: tired, crew: ['Crew performance stays as it is now'] }) },
    supplies: { capacity: ship.supplyCapacity, now: ship.supplies, use, end: suppliesEnd },
    deployment: { mode: deployment.mode, reason: free, now: deployment.age, end: monthsEnd, planned: deployment.planned, shareNow: shareOf(deployment.age), shareEnd, crossing: crossing(1) },
    budgets: {
      fuel: present.budget,
      fuelFull: full.budget,
      supplies: budgetOf({ required: combine({ rule: RULE.SUPPLY_USE, parts: { use: useNeed, reserve: supplyReserve, time: elapsed.end }, compute: (values) => values.use + values.reserve }), actual: ship.supplies, lasts: supplyLasts, unlimited: costless || null }),
      deployment: budgetOf({ required: monthsNeed, actual: allowed, lasts: crossing(limits.deploymentShare), unlimited: free || rests }),
      classLife: budgetOf({ required: clockNeed, actual: lifeYears, lasts: clock.stop ? lacks(RULE.LIFE, clock.stop, 'days') : combine({ rule: RULE.LIFE, units: 'days', parts: { age: clock.age, life: lifeYears }, compute: (values) => Math.max(0, values.life - values.age) * DAYS_PER_YEAR }), unlimited: lifeless }),
    },
    flow,
  }
}

// The ship whose budget runs out first, with the names of the ships it cannot be told for. `complete` is false while there is one, because it could run out sooner.
const limitOf = (ships, { key }) => {
  const limited = ships.filter(({ budgets }) => budgets[key].state === 'limited')
  const unknown = ships.filter(({ budgets }) => budgets[key].state === 'unknown').map(({ name }) => name)
  const first = limited.reduce((worst, ship) => (!worst || ship.budgets[key].lasts.value < worst.budgets[key].lasts.value ? ship : worst), null)

  return { budget: key, state: first ? 'limited' : unknown.length ? 'unknown' : 'unlimited', ship: first ? { key: first.key, name: first.name } : null, lasts: first ? first.budgets[key].lasts : null, unknown, complete: !unknown.length }
}

// One line of the checklist: what the limiting ship needs and has, or the first ship that cannot be told when there is none. A ship that falls short decides the status, then a ship that cannot be told.
const checkOf = (ships, budget, limit) => {
  const statuses = ships.map((ship) => ship.budgets[budget.key].status)
  const status = ['not-met', 'unknown', 'met'].find((value) => statuses.includes(value)) || 'none'
  const shown = ships.find(({ key, budgets }) => (limit.ship ? key === limit.ship.key : budgets[budget.key].state === 'unknown'))

  return { ...budget, status, ship: shown ? { key: shown.key, name: shown.name } : null, required: shown ? shown.budgets[budget.key].required : null, actual: shown ? shown.budgets[budget.key].actual : null, short: ships.filter((ship) => ship.budgets[budget.key].status === 'not-met').map(({ name }) => name), unknown: ships.filter((ship) => ship.budgets[budget.key].status === 'unknown').map(({ name, budgets }) => ({ name, reason: budgets[budget.key].reason || [...missingOf(budgets[budget.key].required), ...missingOf(budgets[budget.key].actual)].join('; ') })) }
}

const profileOf = (basis, share) => {
  const rows = basis.ships.map(({ row }) => row)
  const top = fleetProfile(rows, basis.fleet)

  if (top.status !== 'ok' || share === 1) {
    return { top, profile: top }
  }

  return { top, profile: fleetProfile(rows, { ...basis.fleet, Speed: Math.max(1, Math.floor(top.cruise * share + TOLERANCE)), UseMaximumSpeed: 0 }, { basis: 'saved' }) }
}

// What the mission does to the ships of `basis` (loadDeploymentBasis). `cruise` is a share of the top speed above 0 to 1. The mission is a `route` (missionRoute) or a number of `days`, for which `returnTo` 'origin' turns back half-way; `limits` are { fuelReserve, supplyReserve, deploymentShare }.
// - `status`: 'ok', the basis's own when it is not, 'incomplete', 'unavailable' or 'noroute' for a mission with no time, or the fleet profile's ('unsupported', 'unknown', 'immobile') when the fleet cannot be flown. `reasons` says why. What the save holds now is given in every case with ships, and a mission in days still runs the clocks.
// - `speed`: { top, cruise, share, limiting }; `mission`: { mode, segments (each with its startSeconds, endSeconds and `arrival` in days), days, destinationDays, km, jumps, positions, age, returns }.
// - `ships`: one record a ship, every figure a provenance result; `fleet`: the totals of the ships' figures.
// - `limiting` by budget, `checklist` and `verdict` ('met', 'not-met' or 'unknown').
// - `reaches`: { destination, home }, whether the fuel aboard takes every ship there; null when it is not known, or when there is no such place.
// - `stop` and `stopFull`: where the fleet runs dry on the tanks of now and on full ones (`stopOf`), or null. On a route the figures at an arrival after it are unavailable with its `reason`, which is that of `stopFull` while the fuel aboard is not known; `days`, `arrival` and what a budget requires stay those of the planned mission.
export const evaluateDeployment = (basis, { cruise: share = 1, route = null, days = null, returnTo = 'none', limits: chosen = {} } = {}) => {
  const limits = { ...LIMIT_DEFAULTS, ...chosen }

  if (basis.status !== 'ok') {
    return { status: basis.status, reasons: [basis.problem], notes: basis.notes, speed: null, mission: null, ships: [], fleet: null, limiting: {}, checklist: [], verdict: 'unknown', reaches: { destination: null, home: null }, stop: null, stopFull: null }
  }

  const { top, profile } = profileOf(basis, share)
  const sails = profile.status === 'ok'
  const stops = sails ? [] : basis.motionStop ? [basis.motionStop] : profile.reasons.map(({ text }) => text)
  const cruise = sails ? ofRule({ rule: RULE.CRUISE, value: profile.cruise, inputs: { present: ['the top speed of every ship under its own power', 'the cruise share'] } }) : lacks(RULE.CRUISE, stops)
  const mode = route ? 'route' : days === null ? 'none' : 'duration'
  const missionStop = mode === 'none' ? 'a destination or a duration' : mode === 'route' && route.status !== 'ok' ? route.reason : null
  const flights = missionStop ? null : mode === 'duration' ? durationSegments(days, returnTo) : sails ? route.segments : null
  let clock = 0
  let km = 0
  const planned = flights && flights.map((segment) => {
    const startSeconds = clock
    const distance = segment.km === null ? (sails ? segment.seconds * profile.cruise : null) : segment.km

    clock += segment.km === null ? segment.seconds : segment.km / profile.cruise
    km += distance === null ? 0 : distance

    // The positions of the whole route, because a later leg starts from where an earlier one ends.
    return { ...segment, km: distance, startSeconds, endSeconds: clock, arrival: mode === 'duration' ? ofRule({ rule: RULE.DURATION, value: clock / SECONDS_PER_DAY, inputs: { present: ['the duration entered'] } }) : withoutWaits(travelTime(distanceResult(km, undefined, route.positions), cruise), []) }
  })
  const none = () => lacks(mode === 'duration' ? RULE.DURATION : 'route.travelTime', missionStop || stops, 'days')
  const elapsed = planned ? { destination: planned[0].arrival, end: planned[planned.length - 1].arrival } : { destination: none(), end: none() }
  const cycle = ofRule({ rule: RULE.PASS, value: basis.cycleDays, inputs: { present: ['the construction cycle of the game'] } })
  const motionStop = sails ? null : stops.join('; ')
  const stopWith = (stockOf, tanks) => (planned && sails && !basis.fuelStop ? stopOf(basis.ships, profile.participants, { segments: planned, stockOf, time: elapsed.end, tanks }) : null)
  const stop = stopWith(({ fuel }) => fuel)
  const stopFull = stopWith(({ fuelCapacity }) => fuelCapacity, 'even with full tanks, ')
  // A duration says how long the fleet is away. It covers no distance once it is dry.
  const segments = stop && mode === 'duration' ? planned.map((segment) => ({ ...segment, km: Math.min(Math.max(stop.seconds - segment.startSeconds, 0), segment.seconds) * profile.cruise })) : planned
  const covered = segments && sails ? segments.reduce((total, segment) => total + segment.km, 0) : null
  const unstated = basis.ships.some(({ fuel }, index) => profile.participants[index].burn > 0 && !isAvailable(fuel))
  // A ship whose fuel is not known gets no further than its full tanks take it.
  const voyage = { segments, route: mode === 'route', stop: stop || (mode === 'route' && unstated ? stopFull : null), stopFull }
  const ships = basis.ships.map((ship, index) => evaluateShip(ship, profile.participants[index], { limits, elapsed, voyage, cruise, fuelStop: basis.fuelStop, motionStop, cycle }))
  const limiting = Object.fromEntries(BUDGETS.map((budget) => [budget.key, limitOf(ships, budget)]))
  const checklist = BUDGETS.filter(({ yardstick }) => !yardstick).map((budget) => checkOf(ships, budget, limiting[budget.key]))
  const counted = checklist.filter(({ hypothetical }) => !hypothetical).map(({ status }) => status)
  const total = (read, id, units) => sumResults({ rule: id, units, results: ships.map(read) })
  const returns = Boolean(segments) && segments.length > 1
  // A ship gets there while its fuel lasts, whatever reserve is asked for.
  const reached = (seconds) => (ships.some(({ flow }) => flow.burnHour === null || (flow.burnHour > 0 && flow.fuel === null)) ? null : !comesBefore(stop, seconds))

  return {
    status: !sails ? profile.status : mode === 'none' ? 'incomplete' : missionStop ? route.status : 'ok',
    reasons: [...stops, ...(missionStop && mode === 'route' ? [missionStop] : [])],
    notes: [...basis.notes, ...profile.notes.map(({ text }) => text)],
    limits,
    cycle,
    speed: { top: top.effectiveMax, cruise, share: sails ? profile.cruise / top.cruise : null, limiting: top.limiting ? { key: top.limiting.ship.ShipID, name: top.limiting.name } : null },
    mission: { mode, segments, days: elapsed.end, destinationDays: elapsed.destination, returns, km: route ? route.km : covered === null ? null : distanceResult(covered), jumps: route ? route.jumps : null, positions: route ? route.positions : null, age: route ? route.age : null },
    ships,
    fleet: {
      fuel: { now: total(({ fuel }) => fuel.now, RULE.FUEL), capacity: total(({ fuel }) => fuel.capacity, RULE.FUEL), burn: total(({ fuel }) => fuel.burn, RULE.BURN), used: total(({ fuel }) => fuel.used, RULE.FUEL_NEED), destination: total(({ fuel }) => fuel.destination, RULE.FUEL), home: returns ? total(({ fuel }) => fuel.home, RULE.FUEL) : null, end: total(({ fuel }) => fuel.end, RULE.FUEL), full: { destination: total(({ fuel }) => fuel.full.destination, RULE.FUEL), home: returns ? total(({ fuel }) => fuel.full.home, RULE.FUEL) : null, end: total(({ fuel }) => fuel.full.end, RULE.FUEL) } },
      supplies: { now: total(({ supplies }) => supplies.now, RULE.SUPPLIES), capacity: total(({ supplies }) => supplies.capacity, RULE.SUPPLIES), use: total(({ supplies }) => supplies.use, RULE.SUPPLY_USE), end: total(({ supplies }) => supplies.end, RULE.SUPPLIES) },
    },
    limiting,
    checklist,
    verdict: !sails ? 'unknown' : counted.includes('not-met') ? 'not-met' : !segments || counted.includes('unknown') ? 'unknown' : 'met',
    reaches: { destination: segments ? reached(segments[0].endSeconds) : null, home: returns ? reached(segments[segments.length - 1].endSeconds) : null },
    stop,
    stopFull,
    voyage,
  }
}

// ---- The charts --------------------------------------------------------------------------------------------------------

const TOTALS = Object.freeze(['fuel', 'fuelFull', 'supplies'])
const TRACKS = Object.freeze([...TOTALS, 'clock', 'months', 'share'])

// The points to chart an evaluation by, or null while the mission has no time: { days, marks, fleet, ships }. `days` are the times, evenly spread with the ends of the segments and every moment a drawn ship runs out of a budget added, so a line bends where it should. `marks` are { key, days } for the destination, the way home, `stop` where the fleet runs dry, and the end of each limiting budget inside the mission. A moment the fleet does not get to has none, and on a route the tracks are null after the stop. `fleet` has the totals of fuel, full-tank fuel and supplies, `ships` one list a track (L, L, MSP, years, months and share) for the ships in `keys`, or for the limiting ships when it is null. A point that is not known is null.
export const deploymentSeries = (evaluation, { keys = null, points = SERIES_POINTS } = {}) => {
  const { mission, ships, limiting, stop, stopFull, voyage } = evaluation

  if (!mission || !mission.segments) {
    return null
  }

  const { segments } = mission
  const end = segments[segments.length - 1].endSeconds
  const wanted = new Set(keys || BUDGETS.map(({ key }) => limiting[key].ship?.key).filter((key) => key !== undefined))
  const drawn = ships.filter(({ key }) => wanted.has(key))
  const moments = drawn.flatMap(({ budgets }) => Object.values(budgets).filter(({ lasts }) => lasts && isAvailable(lasts)).map(({ lasts }) => lasts.value * SECONDS_PER_DAY)).filter((seconds) => seconds > 0 && seconds < end)
  const halts = [stop, stopFull].filter(Boolean).map(({ seconds }) => seconds)
  const times = [...new Set([...Array.from({ length: points + 1 }, (_empty, index) => end * index / points), ...segments.map(({ endSeconds }) => endSeconds), ...moments, ...halts])].sort((a, b) => a - b)
  const linesOf = ({ flow }) => {
    const states = times.map((seconds) => stateAt(voyage, flow, seconds))

    return Object.fromEntries(TRACKS.map((track) => [track, states.map((state) => state[track])]))
  }
  const totals = Object.fromEntries(TOTALS.map((track) => [track, times.map(() => 0)]))

  ships.forEach(({ flow }) => times.forEach((seconds, index) => {
    const state = stateAt(voyage, flow, seconds)

    TOTALS.forEach((track) => {
      const list = totals[track]

      list[index] = list[index] === null || state[track] === null ? null : list[index] + state[track]
    })
  }))

  // An arrival takes place unless the fleet runs dry first. The end of a one-way duration comes in any case.
  const arrivals = [{ key: 'destination', seconds: segments[0].endSeconds }, ...(mission.returns ? [{ key: 'home', seconds: end }] : [])].filter(({ seconds }) => !comesBefore(voyage.stop, seconds) || (!voyage.route && !mission.returns))
  // Without a reserve the first ship reaches its limit where the fleet runs dry, which has its own mark.
  const happens = ({ key, seconds }) => seconds < end && !(voyage.route && comesBefore(key === 'fuelFull' ? stopFull : voyage.stop, seconds)) && !(key === 'fuel' && stop && within(stop.seconds, seconds))
  const limits = BUDGETS.filter(({ key }) => limiting[key].lasts).map(({ key }) => ({ key, seconds: limiting[key].lasts.value * SECONDS_PER_DAY })).filter(happens)

  return {
    days: times.map((seconds) => seconds / SECONDS_PER_DAY),
    marks: [...arrivals, ...(stop ? [{ key: 'stop', seconds: stop.seconds }] : []), ...limits].map(({ key, seconds }) => ({ key, days: seconds / SECONDS_PER_DAY })),
    fleet: totals,
    ships: drawn.map((ship) => ({ key: ship.key, name: ship.name, ...linesOf(ship) })),
  }
}
