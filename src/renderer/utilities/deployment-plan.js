// What a mission does to a fleet, or to one ship of a class: the maintenance clock, failure chance, supplies, deployment and fuel of every ship now, at the destination and at the end, with the ship that limits each budget. `loadDeploymentBasis` reads what flies, `missionRoute` works out the way there with its stops, and `evaluateDeployment` joins the two without the database. What a stop gives is worked out in utilities/deployment-stops.js.
//
// Speed, burn and carried or towed ships come from utilities/fleet-profile.js, the clocks and stocks from utilities/ship-runtime.js, the maintenance arithmetic from utilities/design-rules.js and the figures of a class plan from utilities/class-plan.js. This module only runs them through the time the mission takes.
//
// - The mission is a list of `segments`, one after the other: flights, and the stops between them. Only a flight burns fuel (`flownAt`).
// - On a route a flight goes to where a place that moves will be when the fleet arrives, from the time the mission has reached, and to its saved position with the reason where that cannot be worked out. What a stop gives is found by the place itself, not by where it will be.
// - A flight takes its distance at the cruise speed, slower where a nebula caps it, and the waits for the jump shock. Both are taken at their longest, because that is what costs a ship more of every budget.
// - A stop changes the stocks and clocks of the ships once. From then on each ship is run from its state after the stop (`pieces`). A fleet with maintenance or recreational modules is served by them under way too.
// - Where a stop, a flight or the place it goes to cannot be told, nothing is told of the mission from there on (`blind`). The figures before it stay. Where only what moves the clocks or the supplies of a ship cannot be told, only those are unknown afterwards (`lost`).
// - What a tanker or a supply ship gives is the most it can be, because nothing tells when its transfer is done. A budget that is met only by it is unknown.
// - A fleet moves together, so it gets no further when the first ship that burns runs dry (`stopOf`), and nobody burns after that. The game holds it to 1 km/s, and with an empty tank it covers no distance at that speed. A route is then not finished, and nothing is told of an arrival it does not make. In a mission of a set duration the clocks run on.
// - One function, `stateAt`, gives a ship's state at a moment. The end figures and the charts both read it, so they cannot differ.
// - Present tanks and full tanks are two results. Full tanks are hypothetical and never count towards the verdict.
// - A figure the save cannot tell is unavailable with its reason. It leaves the check of that budget unknown, never met.
// - The supplies a mission is expected to use follow the class window's yearly series from the ship's own clock. That is a heuristic. Nothing here is a chance of getting home.

import { quartersFor } from './class-crew'
import { evaluatePlan, planOf } from './class-plan'
import { carrierLeaveRate, cycleCourse, leftAt, runningAt, sinceAt } from './cycle-clock'
import { place } from './deep-links'
import { coverFlight, flyLeg, loadMissionServices, modulesOf, placeGives, serveStop, startLevels, startTiming, stayStill } from './deployment-stops'
import { classLifeAge, classLifeSpend, clockStep, enduranceHours, incrementFailureChance } from './design-rules'
import { fleetProfile, loadFleetShips } from './fleet-profile'
import { SKIPPED_REASON } from './maintenance-pools'
import { NO_OVERHAULS, loadGameOption } from './game-options'
import { combine, envelope, isAvailable, joinAssumptions, ofRule, registerRule, sumResults, unavailable } from './provenance'
import { carriedTo, distanceResult, flightOf, flownPositionsOf, isMovedOn, planResults, planRoute, statesArrival, transitOptions, travelTime, unflownPositions, withoutWaits } from './route-plan'
import { ADAPTERS, ageResult, placeEndpoint, positionRecord, summarisePositions } from './route-position'
import { loadSystemDust } from './route-time'
import { loadResupplyPriorities } from './replenishment-sources'
import { clockModeOf, deploymentModeOf, loadShipRuntime, shoreLeaveRecovery } from './ship-runtime'
import { SECONDS_PER_YEAR, fleetCanTransit } from './transport'
import { TRAINING_COMMAND, TRAINING_JOINS } from './warnings/common'

const SECONDS_PER_HOUR = 3600
const SECONDS_PER_DAY = 86400
const HOURS_PER_DAY = 24
const DAYS_PER_YEAR = SECONDS_PER_YEAR / SECONDS_PER_DAY
// The game's month of deployment.
const DAYS_PER_MONTH = 30
const SECONDS_PER_MONTH = DAYS_PER_MONTH * SECONDS_PER_DAY
const UNDER_OVERHAUL = 2
const CREW_QUARTERS = 2
const HANGARS = [43, 58]
// The berths the game counts for every hangar of a damaged ship, whatever the size of the hangar.
const HANGAR_BERTHS = 20
const GRAVITATIONAL_SURVEY = 6
const GEOLOGICAL_SURVEY = 7
const CARGO_SHUTTLE_BAY = 14
const MAINTENANCE_MODULE = 48
const RECREATIONAL_MODULE = 57
const TOLERANCE = 1e-9
const CYCLE_TOLERANCE = 1e-6
// The grade points that change nothing about how a crew performs.
const AVERAGE_GRADE = 100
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
  ELAPSED: 'deployment.elapsed',
  RECEIVED: 'deployment.received',
  SUPPLIED: 'deployment.supplied',
})

const rule = (id, verification, units, note, structure = [], assumptions = []) => registerRule({ id, versions: VERSIONS, verification, units, note, structure, assumptions })

rule(RULE.STATED, 'assumed', '', 'A clock, stock or limit stated for the plan. It is not read from the save.')
rule(RULE.CRUISE, 'estimated', 'km/s', 'The chosen share of the top speed, cut to the whole km/s a fleet can be set to and never under 1. The top speed is that of the slowest ship under its own power.', ['transport.fleetSpeed'])
rule(RULE.DURATION, 'assumed', 'days', 'The length of the mission as entered.', [], ['The fleet flies at the cruise speed for the whole of the duration, as long as its fuel lasts'])
rule(RULE.ELAPSED, 'estimated', 'days', 'The time since the start: the flights at the cruise speed, slower where a nebula caps it, the waits for the jump shock at their longest, and the stops. A stop lasts as long as the longest of its orders and at least the days stated for it.', ['route.elapsedTime', 'fuelService.fillHours', 'logistics.clockScenarios', 'shipRuntime.shoreLeaveEta'], ['Every place is where the save has it now, with the stocks and the ships it has now'])
rule(RULE.RECEIVED, 'estimated', 'L', 'The fuel a ship takes aboard at the stops of the mission, up to its full tanks.', ['fuelService.colonyFill', 'fuelService.tankerFill'])
rule(RULE.SUPPLIED, 'estimated', 'MSP', 'The maintenance supplies a ship takes aboard at the stops of the mission, up to its full store.', ['replenish.mspColony', 'replenish.mspSupplyShips'])
rule(RULE.BURN, 'estimated', 'L a day', 'What the ship burns in a day at the cruise speed. A ship burns at the share of its own top speed the fleet sails at. A carried or towed ship burns nothing.', ['transport.fleetBurn'])
rule(RULE.FUEL, 'estimated', 'L', 'The fuel at the start less the burn over the time flown, and never under 0. Tanks are not shared between ships. Once the first ship under its own power runs dry, the fleet covers no more distance and no ship burns.', ['FCT_Ship.Fuel', 'deployment.burn'], ['Fuel is taken aboard only at the stops of the mission that order it'])
rule(RULE.FUEL_NEED, 'estimated', 'L', 'The burn over the time flown, with the reserve that must be left at the end.', ['deployment.burn'])
rule(RULE.ENDURANCE, 'estimated', 'days', 'How long the fuel above the reserve lasts at the cruise speed.', ['deployment.burn'])
rule(RULE.STOP, 'estimated', 'days', 'When the first ship under its own power runs out of fuel. That holds the whole fleet to 1 km/s, and with an empty tank it covers no distance at that speed.', ['deployment.burn'], ['Fuel is taken aboard only at the stops of the mission that order it'])
rule(RULE.RANGE, 'estimated', 'km', 'How far all of the fuel takes the ship at the cruise speed. The speed does not change it, because a slower ship burns less in proportion.', ['deployment.burn'])
rule(RULE.CLOCK, 'estimated', 'years', 'The maintenance clock at the end. Away from maintenance it grows with time. A maintenance facility or module where the ship stays, or one in its own fleet, holds it by the share it covers. A commercial class has its clock set to now, and a military hangar takes four years off a carried ship\'s clock each year. All of them act once a construction cycle.', ['FCT_Ship.LastOverhaul', 'FCT_Game.MinConstructionPeriod, LastGrowthTime', 'design.maintenanceClock'], ['The mission leaves now', 'Every construction cycle has the shortest length of this game'])
rule(RULE.LIFE, 'estimated', '×', 'The clock at the end over the class\'s maintenance life. The class life starts from a fresh clock and the full supplies of the class, so it is a yardstick and not this ship\'s own limit.', ['design.maintenanceLifeSeries'])
rule(RULE.FAILURE, 'estimated', '% a year', 'The annual failure rate times the maintenance clock. It is the rate before the crew, the officers and the length of the construction cycle count.', ['FCT_ShipClass.BaseFailureChance', 'FCT_Ship.LastOverhaul'])
rule(RULE.PASS, 'confirmed', 'days', 'The shortest construction cycle of this game. Ships are tested for failures once a cycle.', ['FCT_Game.MinConstructionPeriod'])
rule(RULE.SUPPLY_USE, 'estimated', 'MSP', 'A heuristic: the supplies the class window\'s yearly series spends between the ship\'s clock now and at the end, and what the ship gives for its upkeep where a place has none left. Real failures come at random and cost the price of the part that fails.', ['design.maintenanceLifeSeries'], ['The crew and the officers do not change the expected use', 'Every failure costs the average repair'])
rule(RULE.SUPPLIES, 'estimated', 'MSP', 'The supplies aboard less the expected use, and never under 0.', ['FCT_Ship.CurrentMaintSupplies', 'deployment.supplyUse'], ['Supplies are taken aboard only at the stops of the mission that order it'])
rule(RULE.SUPPLY_REACH, 'estimated', 'days', 'How long the supplies above the reserve last at the expected use.', ['deployment.supplyUse'])
rule(RULE.AGE, 'estimated', 'months', 'The months since shore leave at the end. Away from a colony or a recreational module they grow with time. Where the ship stays at one, or has one in its fleet, the crew rests once a construction cycle.', ['FCT_Ship.LastShoreLeave', 'FCT_Game.MinConstructionPeriod, LastGrowthTime'], ['The mission leaves now', 'Every construction cycle has the shortest length of this game'])
rule(RULE.SHARE, 'estimated', '×', 'The months since shore leave over the planned deployment of the class. Morale starts to fall above 1.', ['FCT_Ship.LastShoreLeave', 'FCT_ShipClass.PlannedDeployment'])
rule(RULE.CROSSING, 'estimated', 'days', 'How long until the months since shore leave pass the planned deployment, or the share of it chosen as the limit. It is 0 for a ship that is past it.', ['deployment.share'])

const known = (value) => Number.isFinite(value)
const lacks = (id, reasons, units) => unavailable({ rule: id, missing: Array.isArray(reasons) ? reasons : [reasons], units })
const stated = (value, what, units) => ofRule({ rule: RULE.STATED, value, units, inputs: { present: [what] } })
const missingOf = (result) => (isAvailable(result) ? [] : result.inputs.missing)
const same = (a, b) => Number.isFinite(a) && Number.isFinite(b) && Math.abs(a - b) <= TOLERANCE * Math.max(1, Math.abs(a))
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
  // Neither a Training command nor an overhaul moves the clock of a ship maintenance leaves out.
  if (mode === 'skipped') {
    return null
  } else if (training) {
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
  skipped: SKIPPED_REASON,
}

const shipOf = (row, record, { training, noOverhauls, crowded }) => {
  const { support, maintenance, deployment } = record
  // The game's maintenance pass has no case of its own for a ship under tow: its clock runs as it would alone.
  const { mode, reason } = support.towed === true && support.hangared === false ? clockModeOf(row, false, support.yardTask, { noOverhauls, npr: row.RaceNPR === 1 }) : { mode: maintenance.clockMode, reason: maintenance.clockReason }
  const overhaul = row.MaintenanceState === UNDER_OVERHAUL
  const stop = support.case === 'unknown' && mode !== 'skipped' ? support.reason : clockStop(mode, reason, { training, overhaul, yardTask: support.yardTask })
  const carried = support.hangared === true
  const deploymentStop = deployment.mode === 'unknown' ? deployment.reason : training || (carried ? 'the ship is carried and its recovery depends on the carrier' : crowded.has(row.ShipID) ? 'the ship has survivors aboard, or more people than its undamaged quarters hold, and crowding speeds up its deployment' : null)

  return {
    key: row.ShipID,
    name: record.ShipName || record.ClassName,
    ShipClassID: record.ShipClassID,
    className: record.ClassName,
    row,
    exemptOverhaul: mode === 'skipped' && !record.class.commercial && !carried && overhaul && !noOverhauls,
    fuel: record.stocks.fuel,
    fuelCapacity: ofRule({ rule: 'shipRuntime.observed', value: row.FuelCapacity, inputs: { present: ['the fuel capacity less damaged tanks'] }, units: 'L' }),
    supplies: record.stocks.maintSupplies,
    supplyCapacity: record.class.maintSupplies,
    clock: { mode, stop, commercial: record.class.commercial, age: maintenance.age, hangarRate: mode === 'advanced' ? maintenance.ageRate.value : null, untested: UNTESTED[mode] || null, failureRate: maintenance.failureRate, repairCost: record.class.repairCost, life: record.class.life, crewPerformance: record.crew.performance },
    deployment: { mode: deployment.mode, reason: deployment.reason, stop: deploymentStop, falls: carried && !training, age: deployment.age, planned: deployment.planned, recovery: deployment.recovery.value },
  }
}

const loadFleetBasis = async (database, scope, subject, { generation }) => {
  const { GameID, RaceID } = scope
  const id = Number(subject.id)
  const [[[fleet]], listed, runtime, noOverhauls, [crowding], dust, priorities] = await Promise.all([
    database.query(`select FCT_Fleet.FleetID, FCT_Fleet.FleetName, FCT_Fleet.SystemID, FCT_Fleet.Xcor, FCT_Fleet.Ycor, FCT_Fleet.ShippingLine, FCT_Fleet.Speed, FCT_Fleet.UseMaximumSpeed, FCT_Game.MinConstructionPeriod as CycleSeconds, FCT_Game.GameTime - FCT_Game.LastGrowthTime as SinceCycle, exists (select 1 from FCT_Ship inner join FCT_ClassComponent on FCT_ClassComponent.ClassID = FCT_Ship.ShipClassID inner join FCT_ShipDesignComponents on FCT_ShipDesignComponents.SDComponentID = FCT_ClassComponent.ComponentID where FCT_Ship.FleetID = FCT_Fleet.FleetID and FCT_Ship.GameID = FCT_Fleet.GameID and FCT_ShipDesignComponents.ComponentTypeID in (${MAINTENANCE_MODULE}, ${RECREATIONAL_MODULE})) as Modules, ${TRAINING_COMMAND} as Training from FCT_Fleet inner join FCT_Game on FCT_Game.GameID = FCT_Fleet.GameID ${TRAINING_JOINS} where FCT_Fleet.FleetID = ${id} and FCT_Fleet.GameID = ${GameID} and FCT_Fleet.RaceID = ${RaceID}`),
    loadFleetShips(database, { GameID, RaceID, fleetWhere: `FCT_Fleet.FleetID = ${id}` }),
    loadShipRuntime(database, { GameID, RaceID, fleetIds: [id], generation }),
    loadGameOption(database, { GameID }, NO_OVERHAULS),
    database.query(crowdingSql(id, GameID)),
    loadSystemDust(database, { GameID, RaceID }),
    loadResupplyPriorities(database, { GameID, RaceID, FleetID: id }),
  ])
  const rows = listed.map((row) => ({ ...row, ...priorities.get(row.ShipID) }))

  if (!fleet) {
    return nothing('missing', subject, 'The race has no such fleet in this save.')
  } else if (!rows.length) {
    return nothing('empty', subject, `${fleet.FleetName} has no ships.`, fleet.FleetName)
  }

  const records = new Map(runtime.ships.map((ship) => [ship.ShipID, ship]))
  const training = fleet.Training === 0 ? null : fleet.Training === 1 ? TRAINING_REASON : 'the command of the fleet is not in the save, and a Training command changes how its ships age'
  const context = { training, noOverhauls, crowded: crowdedShips(crowding) }
  const cycle = Object.freeze({ seconds: fleet.CycleSeconds, since: fleet.SinceCycle })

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
    cycle,
    training: fleet.Training === 0 ? false : fleet.Training === 1 ? true : null,
    // What every place gives, for a fleet that is one itself.
    services: fleet.Modules ? await loadMissionServices(database, { GameID, RaceID }) : null,
    dust,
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

const countOf = (entries, type) => entries.reduce((total, { component, count }) => (component.type.id === type ? total + count : total), 0)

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
  if (entry.ahead) {
    return { problem: `${entry.name} was saved at a later game time than this save.`, name: entry.name }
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
  const bays = evaluation.entries.filter(({ component }) => component.type.id === CARGO_SHUTTLE_BAY)
  const savedBays = bays.filter(({ component }) => typeof component.id === 'number')
  const [[[game]], noOverhauls, dust, [strengths]] = await Promise.all([
    database.query(`select FCT_Game.MinConstructionPeriod as CycleSeconds, FCT_Game.GameTime - FCT_Game.LastGrowthTime as SinceCycle, FCT_Race.NPR, FCT_Race.CargoShuttleLoadModifier as ShuttleTechnology, coalesce((select FCT_ShipClass.SupplyShip from FCT_ShipClass where FCT_ShipClass.ShipClassID = ${plan.baseId === null ? 0 : Number(plan.baseId)} and FCT_ShipClass.GameID = FCT_Game.GameID and FCT_ShipClass.RaceID = FCT_Race.RaceID), 0) as SupplyShip from FCT_Game inner join FCT_Race on FCT_Race.GameID = FCT_Game.GameID and FCT_Race.RaceID = ${RaceID} where FCT_Game.GameID = ${GameID}`),
    loadGameOption(database, { GameID }, NO_OVERHAULS),
    loadSystemDust(database, { GameID, RaceID }),
    savedBays.length ? database.query(`select FCT_ShipDesignComponents.SDComponentID as id, FCT_ShipDesignComponents.ComponentValue as strength from FCT_ShipDesignComponents where FCT_ShipDesignComponents.SDComponentID in (${savedBays.map(({ component }) => Number(component.id)).join(', ')})`) : [[]],
  ])
  const strengthOf = new Map(strengths.map(({ id, strength }) => [id, strength]))
  const { figures, maintenance, jump, entries } = evaluation
  const power = figures.enginePower.value
  // A saved class keeps the type it is stored with.
  const commercial = maintenance.basis === 'saved' ? planContext.classById.get(plan.baseId).commercial : evaluation.classification.commercial
  const context = { noOverhauls, npr: game.NPR === 1 }
  // A plan becomes a class of its own, which is no copy whatever it started from.
  const skipped = subject.type === 'class' && planContext.classById.get(plan.baseId).skipped ? 1 : 0
  const { mode, reason } = clockModeOf({ Commercial: commercial, SupplyShip: game.SupplyShip, MaintenanceSkipped: skipped }, false, 'none', context)
  const deployment = deploymentModeOf({ MoraleCheckRequired: moraleChecked(entries), PlannedDeployment: plan.months }, context)
  const own = { ...NO_STATE, ...state }
  // A planned ship at a maintenance location, in the shape of `loadMaintenanceShips`.
  const maintained = { Size: figures.sizeHS.value, Cost: figures.costBP.value, Commercial: commercial ? 1 : 0, SupplyShip: game.SupplyShip, MaintenanceSkipped: skipped, MinimumSupplies: 0, MaintPriority: null, Modules: countOf(entries, MAINTENANCE_MODULE), Bays: countOf(entries, CARGO_SHUTTLE_BAY) }
  const row = { ShipID: 0, ShipName: name, ClassName: name, FleetID: 0, FleetName: name, Size: figures.sizeHS.value, EnginePower: power, UndamagedEnginePower: power, MaxSpeed: figures.speedKmS.value, OverhaulFactor: 1, MaintenanceState: 0, FuelEfficiency: power > 0 && isAvailable(figures.burnPerHour) ? figures.burnPerHour.value / power : power === 0 ? 0 : null, FuelCapacity: figures.fuelLitres.value, Fuel: null, CargoCapacity: 0, ColonistCapacity: 0, MothershipID: 0, GradePoints: AVERAGE_GRADE, CrewMorale: 1, SensorDelay: 0, RaceNPR: game.NPR, ArmourThickness: plan.noArmour ? null : plan.layers, MaintSupplies: figures.msp.value, ShuttleTechnology: game.ShuttleTechnology, ShuttleStrength: bays.reduce((total, { component, count }) => total + count * (strengthOf.get(component.id) || 0), 0), TractorTargetShipID: 0, TractorParentShipID: 0, TractorTargetShipyardID: 0 }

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
    cycle: Object.freeze({ seconds: game.CycleSeconds, since: game.SinceCycle }),
    training: false,
    services: countOf(entries, RECREATIONAL_MODULE) || countOf(entries, MAINTENANCE_MODULE) ? await loadMissionServices(database, { GameID, RaceID }) : null,
    dust,
    canTransit: Boolean(jump) && jump.fits.value === true && jump.accepts.value === true,
    place: null,
    ownModules: countOf(entries, RECREATIONAL_MODULE) > 0,
    ships: [{
      key: 0,
      name,
      ShipClassID: plan.baseId,
      className: name,
      row,
      maintenance: maintained,
      fuel: statedPart(own.fuelShare, 'the fuel aboard', 'L', figures.fuelLitres),
      fuelCapacity: figures.fuelLitres,
      supplies: statedPart(own.supplyShare, 'the supplies aboard', 'MSP', figures.msp),
      supplyCapacity: figures.msp,
      clock: { mode, stop: clockStop(mode, reason, { training: null, overhaul: false, yardTask: 'none' }), commercial, age: mode === 'reset' ? ofRule({ rule: RULE.CLOCK, value: 0, inputs: { present: ['the class type'] } }) : statedPart(own.clockYears, 'the maintenance clock', 'years'), hangarRate: null, untested: UNTESTED[mode] || null, failureRate: maintenance.afr, repairCost: maintenance.repair, life: maintenance.life, crewPerformance: ofRule({ rule: RULE.STATED, value: 1, inputs: { present: ['an average crew'] }, assumptions: ['A planned ship has an average crew at full morale'] }) },
      deployment: { mode: deployment.mode, reason: deployment.reason, stop: deployment.mode === 'unknown' ? deployment.reason : null, falls: false, age: statedPart(own.deploymentMonths, 'the months since shore leave', 'months'), planned: figures.deploymentMonths, recovery: shoreLeaveRecovery(1) },
    }],
  })
}

// What `evaluateDeployment` flies: { status, subject, name, problem, notes, place, canTransit, ships, ... }. `status` is 'ok', 'missing' (a fleet, class or plan that is not there, or is another race's), 'empty' (a fleet with no ships) or 'unresolved' (a plan with a part this save cannot price), and `problem` says so in words. `place` is where a fleet is now and null for a class.
// `subject` is that of `queryDeployment` (utilities/deep-links.js) other than a scenario. A class or a plan needs `planContext` (loadPlanContext), a plan also `planEntries` (the entries of readClassPlans). `state` is what a scenario states about the ship of a class or a plan ({ clockYears, deploymentMonths, fuelShare, supplyShare }).
export const loadDeploymentBasis = (database, scope, subject, { generation = null, planContext = null, planEntries = [], state = null } = {}) => (subject.type === 'fleet' ? loadFleetBasis(database, scope, subject, { generation }) : loadClassBasis(database, scope, subject, { planContext, planEntries, state }))

// ---- The way there -----------------------------------------------------------------------------------------------------

const noRoute = (status, reason) => Object.freeze({ status, reason, segments: [], destinationLeg: 0, returns: false, stops: 0, plan: null, positions: null, km: null, jumps: null, age: null })

// The route of a mission, found on the saved positions; `evaluateDeployment` flies it to where the places will be: { status, reason, segments, destinationLeg, returns, stops, plan, positions, km, jumps, age, facts, lagrangePoints, assumptions }. `origin`, `destination` and `returnTo` are places as Route Finder has them; `returnTo` is also 'none' or 'origin'. `basis` is that of `loadDeploymentBasis`: a fleet or class that cannot open a jump point uses stabilised ones only. `options` are `planRoute`'s `order`, `canEnter` and `lagrangePoints`. `status` is 'ok', 'incomplete' (an end is not picked), 'unavailable' (an end is not in the save) or 'noroute'.
// `stops` are { place, phase, orders, days, rest } in the order of the mission. Those of `phase` 'out' come before the destination, those of 'back' after the fleet has arrived there, so one at the destination itself is a 'back' stop. `orders` are of `STOP_ORDERS` (utilities/deployment-scenarios.js), `days` is the least length of the stay, or null for as long as its orders take, and `rest` keeps the fleet there until its crews are rested.
// Each segment is { kind: 'flight', phase: 'out' or 'back', from, to, start (the saved position it is flown from), km, jumps, steps, positions }, or { kind: 'stop', phase, from, to, place, asked, declared, rest, km: 0, jumps: 0, steps: [] }. No flight leads to a stop that is where the fleet is already. `destinationLeg` is the segment that ends at the destination. A speed turns them into times in `evaluateDeployment`.
export const missionRoute = (basis, { origin = basis.place, destination, returnTo = 'none', stops: visits = [], jumpPoints, facts = null, options = {} }) => {
  if (!origin || !destination) {
    return noRoute('incomplete', origin ? 'No destination is picked.' : 'A class has no position of its own. Pick where the mission starts.')
  } else if (visits.some(({ place: at }) => !at)) {
    return noRoute('incomplete', 'A stop of the mission has no place.')
  }

  const home = returnTo === 'none' ? null : returnTo === 'origin' ? origin : returnTo
  const visitsOf = (phase) => visits.filter((visit) => visit.phase === phase).map((visit) => ({ phase, place: visit.place, visit }))
  const points = [...visitsOf('out'), { phase: 'out', place: destination, visit: null }, ...visitsOf('back'), ...(home ? [{ phase: 'back', place: home, visit: null }] : [])]
  const stops = [origin, ...points.map((point) => point.place)]
  const gone = stops.find((stop) => stop.unavailable)

  if (gone) {
    return noRoute('unavailable', `The route goes to a place that is not in this save: ${gone.name}.`)
  }

  const transit = transitOptions({ gatesOnly: !basis.canTransit, civilian: false }, jumpPoints)
  const plan = planRoute(stops, { cycle: false, jumpPoints, facts, order: 'km', canTransit: transit.canTransit, ...options })
  const assumptions = [...transit.assumptions, ...(basis.canTransit ? [] : ['Only stabilised jump points are used, because the ships cannot open one'])]
  const figures = planResults(plan, assumptions)
  const broken = plan.legs.find((leg) => !leg.route)

  if (broken) {
    return Object.freeze({ ...noRoute('noroute', `No explored route leads from ${broken.from.name} to ${broken.to.name}.`), plan, km: figures.km, jumps: figures.jumps, positions: plan.positions, age: ageResult(plan.positions) })
  }

  const segments = []
  let destinationLeg = 0

  plan.legs.forEach((leg, index) => {
    const { phase, place: at, visit } = points[index]

    if (!visit || leg.route.km > 0 || leg.route.jumps > 0) {
      segments.push(Object.freeze({ kind: 'flight', phase, from: leg.from, to: leg.to, start: leg.start, km: leg.route.km, jumps: leg.route.jumps, steps: leg.steps, positions: leg.positions }))
    }

    if (visit) {
      segments.push(Object.freeze({ kind: 'stop', phase, from: at, to: at, place: at, asked: visit.orders, declared: visit.days, rest: visit.rest, km: 0, jumps: 0, steps: [], positions: null }))
    } else if (phase === 'out') {
      destinationLeg = segments.length - 1
    }
  })

  return Object.freeze({ status: 'ok', reason: null, segments, destinationLeg, returns: Boolean(home), stops: visits.length, plan, positions: plan.positions, km: figures.km, jumps: figures.jumps, age: ageResult(plan.positions), facts, lagrangePoints: options.lagrangePoints || [], assumptions })
}

// A mission of `days` with no place to go: one flight out, or out for half of the time and back for the rest.
const durationSegments = (days, returnTo) => (returnTo === 'origin' ? ['out', 'back'] : ['out']).map((phase, _index, phases) => ({ kind: 'flight', phase, from: null, to: null, km: null, jumps: null, steps: [], positions: null, seconds: days * SECONDS_PER_DAY / phases.length }))

// ---- A ship through the mission ----------------------------------------------------------------------------------------

// The stretches of a segment under way, { startSeconds, endSeconds, flown }, with the seconds each would take at the cruise speed. A flight is one stretch unless it waits at a jump point or a nebula slows it (`moves`).
const movesOf = ({ kind, startSeconds, endSeconds, moves }) => (kind !== 'flight' || startSeconds === null || endSeconds === null ? [] : moves || [{ startSeconds, endSeconds, flown: endSeconds - startSeconds }])
const flownIn = ({ startSeconds, endSeconds, flown }, seconds) => {
  const length = endSeconds - startSeconds
  const gone = Math.min(Math.max(seconds - startSeconds, 0), length)

  return flown === length ? gone : length > 0 ? gone / length * flown : 0
}

// The seconds of flight at the cruise speed by `seconds` into the mission.
const flownAt = (segments, seconds) => segments.reduce((total, segment) => movesOf(segment).reduce((flown, move) => flown + flownIn(move, seconds), total), 0)

// When the fleet has flown for `flown` seconds, more than none and no more than the mission has: { leg, seconds }.
const momentOf = (segments, flown) => {
  let before = 0

  for (let leg = 0; leg < segments.length; leg++) {
    for (const move of movesOf(segments[leg])) {
      const end = before + move.flown
      const length = move.endSeconds - move.startSeconds

      if (flown < end) return { leg, seconds: move.endSeconds - (move.flown === length ? end - flown : (end - flown) / move.flown * length) }
      before = end
    }
  }

  return null
}

// A clock or the months of a ship on a list of points { at, value }, one for every cycle that moved them: what the last one left and the time since.
const sinceLast = (points, seconds, length) => {
  const { at, value } = points.reduce((latest, point) => (point.at <= seconds + CYCLE_TOLERANCE ? point : latest))

  return Math.max(0, value + (seconds - at) / length)
}

// The value on a line through points { at, value }, and that of the last one after it.
const onLine = (points, seconds) => {
  const next = points.findIndex(({ at }) => at > seconds)

  if (next < 1) return points[next === 0 ? 0 : points.length - 1].value
  const [from, to] = [points[next - 1], points[next]]

  return from.value + (to.value - from.value) * (seconds - from.at) / (to.at - from.at)
}

// The maintenance clock `since` seconds after a stretch began at `age`, and `seconds` into the mission. A hangar moves the clock of its craft on the cycles of the game, wherever the carrier is.
const clockAt = ({ mode, clockStop: stop, hangar, age }, since, seconds) => {
  if (stop || age === null) {
    return null
  }

  if (mode === 'advanced') {
    return runningAt(hangar.course, hangar.now, hangar.schedule, seconds) / SECONDS_PER_YEAR
  }

  const step = clockStep({ mode, overhaul: false, ageYears: age, elapsedYears: since / SECONDS_PER_YEAR, support: 0 })

  return step && step.ageYears
}

const suppliesUsed = ({ untested, firstYear, age }, clock, start = age) => (clock === null ? null : untested ? 0 : firstYear === null ? null : classLifeSpend({ firstYear, ageYears: clock }) - classLifeSpend({ firstYear, ageYears: start }))

// The stretches of the mission a ship is run through, each from a state that is known at its start: { startSeconds, flown, fuel, fuelFull, supplies, spent, age, months, stay }. `spent` are the supplies used since the start of the mission. A stop begins a stretch with its `stay` and another one behind it, and so does a flight on which the modules of the fleet serve it. A mission without either has one.
const piecesOf = (flow) => flow.pieces || [{ startSeconds: 0, flown: 0, fuel: flow.fuel, fuelFull: flow.fuelCapacity, supplies: flow.supplies, spent: 0, age: flow.age, months: flow.deploymentAge, stay: null }]

// Whether the fleet has run dry (`stopOf`, null when it does not) before `seconds`. A moment that is null comes after everything that is known.
const comesBefore = (stop, seconds) => stop !== null && (seconds === null || !within(seconds, stop.seconds))
const burning = (flown, stop) => (stop ? Math.min(flown, stop.flown) : flown)

// Where the first ship under its own power runs dry, and the fleet gets no further, when each leaves with `stockOf(ship)` and holds `piece[tank]` after a stop, or null when every ship has the fuel for all of the mission that is known: { ship, flown, seconds, days, leg, phase, to, reason }. `flown` are the seconds of flight until then, `seconds` those since the start, `leg` the segment it is on.
const stopOf = (ships, participants, { segments, end, flows, stockOf, tank, time, tanks = '' }) => {
  const whole = flownAt(segments, end)
  const first = ships.reduce((soonest, ship, index) => {
    const { role, burn } = participants[index]
    const stock = stockOf(ship)

    if (role !== 'independent' || !(burn > 0) || !isAvailable(stock)) return soonest
    const pieces = piecesOf(flows[index])
    const short = pieces.map((piece, at) => ({ piece, to: at + 1 < pieces.length ? pieces[at + 1].flown : whole })).find(({ piece, to }) => piece[tank] !== null && !within(burn * (to - piece.flown) / SECONDS_PER_HOUR, piece[tank]))

    if (!short) return soonest
    const flown = short.piece.flown + short.piece[tank] / burn * SECONDS_PER_HOUR

    return !soonest || flown < soonest.flown ? { ship, stock, flown } : soonest
  }, null)

  if (!first) return null
  const { ship, stock, flown } = first
  const { leg, seconds } = momentOf(segments, flown)
  const { phase, to } = segments[leg]
  const days = seconds / SECONDS_PER_DAY

  return Object.freeze({ ship: { key: ship.key, name: ship.name }, flown, seconds, days: combine({ rule: RULE.STOP, parts: { stock, time }, compute: () => days }), leg, phase, to: to && to.name, reason: `${tanks}${ship.name} runs out of fuel ${flown > 0 ? `after ${Number(days.toFixed(1))} days` : 'at the start'}${to ? ` on the way to ${to.name}` : ''}, which holds the fleet to 1 km/s, and without fuel it covers no distance at that speed` })
}

const monthsOf = (piece, since) => {
  if (piece.months === null || (since > 0 && piece.stay?.lost.months)) return null

  return piece.stay?.months ? sinceLast(piece.stay.months, since, SECONDS_PER_MONTH) : piece.months + since / SECONDS_PER_MONTH
}

const monthsAboard = (course, seconds) => (course.stop && seconds >= course.stop.seconds ? null : leftAt(course, seconds) / SECONDS_PER_MONTH)

// Work from the carrier's elapsed clock, including the rest it actually received. A carried craft's own deployment age is held between construction cycles.
const embark = (basis, flows, segments, horizon, recreation) => {
  if (basis.subject.type !== 'fleet' || !basis.ships.some(({ row }) => row.MothershipID > 0)) return
  const indices = new Map(basis.ships.map(({ key }, i) => [key, i]))
  const { seconds: cycle, since } = basis.cycle

  basis.ships.forEach(({ row, deployment }, index) => {
    const host = indices.get(row.MothershipID)
    if (host === undefined || deployment.mode !== 'checked' || !isAvailable(deployment.age)) return
    const carrier = basis.ships[host]
    const flow = flows[host]
    const parts = piecesOf(flow)
    let leg = 0
    let part = 0
    let way = null
    const atCycle = (seconds) => {
      while (leg < segments.length - 1 && segments[leg].endSeconds !== null && segments[leg].endSeconds < seconds) leg++
      const segment = segments[leg]
      const leave = segment.kind === 'stop' ? segment.leave : null
      if (basis.training !== false) return { reason: deployment.stop }
      const extra = leave && leave.gives !== false && segment.stay && seconds > segment.stay.start + segment.stay.cycles * cycle + CYCLE_TOLERANCE
      const rate = deployment.recovery
      if (recreation || leave?.gives) {
        if (rate === null) return { reason: 'the crew share of the carried ship' }
        if (recreation || !extra) return { rate, place: recreation ? null : segment.place.name }
      }
      if (leave?.gives === null && !extra) return { reason: leave.reason }
      if (recreation === null && !leave) return { reason: 'the recreational modules of the fleet' }

      while (part + 1 < parts.length && parts[part + 1].startSeconds <= seconds) part++
      const reset = carrier.deployment.mode === 'exempt' && carrier.deployment.planned.value > 0
      const months = flow.deploymentStop ? null : reset ? cycle / SECONDS_PER_MONTH : monthsOf(parts[part], seconds - parts[part].startSeconds)
      if (extra) {
        // Count no more than the slower recovery if the cycle may fall outside the stay.
        const arrival = parts.find((piece) => piece.stay?.leg === segment.stay.leg)
        const away = arrival?.months == null ? null : arrival.months + (seconds - segment.stay.start) / SECONDS_PER_MONTH
        const aboard = away === null || months === null ? 1 : carrierLeaveRate(Math.max(away, months), row.PlannedDeployment)

        return { rate: Math.min(rate ?? 0, aboard), place: segment.place.name, uncounted: true }
      }
      if (months === null) return { reason: `the months ${carrier.name} has been away: ${flow.deploymentStop || flow.lost?.months?.reason || 'the initial clock is unknown'}` }

      return { rate: carrierLeaveRate(months, row.PlannedDeployment) }
    }
    const course = cycleCourse(deployment.age.value * SECONDS_PER_MONTH, { cycle, since }, horizon, (seconds) => {
      const current = atCycle(seconds)
      if (!way) way = current

      return current
    })

    flows[index].aboard = { course, way }
  })
}

const spentDuring = (flow, piece, since, clock) => {
  if (piece.stay?.used) return onLine(piece.stay.used, since)
  const end = clock === undefined ? clockAt({ ...flow, age: piece.age }, since, piece.startSeconds + since) : clock

  return suppliesUsed(flow, end, piece.age)
}

// The state of a ship `seconds` into the mission, null for a part that is not known: fuel and full-tank fuel in L, supplies and those `spent` since the start in MSP, the clock in years, and the months and share of its deployment.
// `voyage` is { segments, destinationLeg, returns, route, stop, stopFull, blind }: nothing is known of a route after the fleet has run dry, and in a duration the tanks stay as they are then. `seconds` is never past `blind`.
const stateAt = ({ segments, route, stop, stopFull }, flow, seconds) => {
  const pieces = piecesOf(flow)
  const piece = pieces.reduce((latest, next) => (next.startSeconds <= seconds ? next : latest))
  const { stay } = piece
  const since = seconds - piece.startSeconds
  const flown = flownAt(segments, seconds)
  const over = (halt) => route && comesBefore(halt, seconds)
  const left = (stock, used) => (stock === null || used === null ? null : Math.max(0, stock - used))
  const burnt = (halt) => (flow.burnHour === null || over(halt) ? null : flow.burnHour * (burning(flown, halt) - piece.flown) / SECONDS_PER_HOUR)
  const taken = (stock, given, start, length) => (stock === null || !stay || since <= start ? stock : given === null ? null : stock + given * (length > 0 ? Math.min(1, (since - start) / length) : 1))
  const lost = stay && since > 0 ? stay.lost : {}
  const clock = over(stop) || lost.clock ? null : stay && stay.ages ? sinceLast(stay.ages, since, SECONDS_PER_YEAR) : clockAt({ ...flow, age: piece.age }, since, seconds)
  const months = over(stop) ? null : flow.aboard ? monthsAboard(flow.aboard.course, seconds) : flow.deploymentStop ? null : monthsOf(piece, since)
  const used = lost.supplies && !flow.untested ? null : spentDuring(flow, piece, since, clock)
  const spent = over(stop) || used === null || piece.spent === null ? null : piece.spent + used
  // A later resupply cannot pay for an earlier shortfall.
  const refilling = stay && since > stay.supplyStart
  const supplied = refilling && stay.supplied && stay.supplyStart > 0
  const stores = supplied ? left(piece.supplies, stay.beforeSupply) : piece.supplies
  const owing = supplied && used !== null ? used - stay.beforeSupply : used
  const supplies = over(stop) || lost.supplies || (refilling && stay.storeLost) ? null : left(taken(stores, stay && stay.supplied, stay?.supplyStart, stay?.supplying), owing)

  return { fuel: left(taken(piece.fuel, stay && stay.received, (stay && stay.fuelStart) || 0, stay && stay.fuelling), burnt(stop)), fuelFull: left(taken(piece.fuelFull, stay && stay.receivedFull, (stay && stay.fuelStart) || 0, stay && stay.fuelling), burnt(stopFull)), clock, spent, supplies, months: flow.deploymentLimited ? months : null, share: flow.deploymentLimited && months !== null ? months / flow.planned : null }
}

// ---- The mission with its stops ----------------------------------------------------------------------------------------

const yearOneOf = (clock) => combine({ rule: RULE.SUPPLY_USE, parts: { repairCost: clock.repairCost, failureRate: clock.failureRate }, compute: (values) => values.repairCost * values.failureRate / 100 })

// The clock of a craft in a military hangar over the cycles of the game, or null for any other ship.
const hangarOf = ({ mode, stop, age, hangarRate }, cycle) => {
  if (mode !== 'advanced' || stop || !isAvailable(age)) return null
  const now = age.value * SECONDS_PER_YEAR
  const schedule = { cycle: cycle.seconds, since: cycle.since }

  return { now, schedule, course: cycleCourse(Math.max(0, now - cycle.since), schedule, Infinity, () => ({ rate: -hangarRate })) }
}

// What a ship brings to the mission and how it runs, as plain values for `stateAt`.
const flowOf = ({ fuel, fuelCapacity, supplies, clock, deployment }, { role, burn }, burnStop, cycle) => ({ burnHour: burnStop ? null : role === 'independent' ? burn : 0, fuel: fuel.value, fuelCapacity: fuelCapacity.value, supplies: supplies.value, mode: clock.mode, clockStop: clock.stop, hangar: hangarOf(clock, cycle), age: clock.age.value, untested: clock.untested, firstYear: yearOneOf(clock).value, deploymentLimited: deployment.mode === 'checked', deploymentStop: deployment.stop, deploymentAge: deployment.age.value, planned: deployment.planned.value, recovery: deployment.stop ? null : deployment.recovery })

const NO_LOSS = Object.freeze({ clock: null, months: null, supplies: null })
const LOSSES = Object.freeze(['supplies', 'clock', 'months'])

// Runs the ships of `flows` through one stretch of `seconds` from `at` = { leg, clock, segments, place }, in which `stay` gives each ship `gives(key)`: what it takes aboard, the points of its clocks and what is lost of them. The stretch and the one behind it join the pieces of the ship.
const passStretch = (flows, keys, seconds, { leg, clock, segments, place }, gives) => {
  const flown = flownAt(segments.slice(0, leg), clock)
  const voyage = { segments, route: true, stop: null, stopFull: null }

  flows.forEach((flow, index) => {
    const state = stateAt(voyage, flow, clock)
    const stay = { leg, lost: NO_LOSS, fuelling: 0, supplying: 0, fuelStart: 0, supplyStart: 0, supplied: 0, doubtedSupplies: 0, received: 0, receivedFull: 0, doubtedFuel: 0, doubtedFuelFull: 0, ages: null, used: null, months: null, support: null, fuelBound: false, fuelFullBound: false, suppliesBound: false, ...gives(keys[index]) }
    const reasonOf = (what) => `${place ? `${place.name}: ` : ''}${stay.lost[what]}`

    flow.lost = { ...(flow.lost || NO_LOSS) }
    if (seconds > 0) LOSSES.filter((what) => stay.lost[what] && !flow.lost[what] && !(what === 'supplies' && flow.untested && stay.lost.clock)).forEach((what) => { flow.lost[what] = Object.freeze({ leg, seconds: clock, reason: reasonOf(what), place: place ? place.name : null }) })
    if (stay.storeLost && !flow.lost.supplies) flow.lost.supplies = Object.freeze({ leg, seconds: clock + stay.supplyStart, reason: `${place.name}: ${stay.storeLost}`, place: place.name })
    const piece = { startSeconds: clock, flown, fuel: state.fuel, fuelFull: state.fuelFull, supplies: state.supplies, spent: state.spent, age: state.clock, months: state.months, stay }

    stay.beforeSupply = stay.supplied && stay.supplyStart > 0 ? spentDuring(flow, piece, stay.supplyStart) : 0
    flow.pieces = [...flow.pieces, piece]
    const left = stateAt(voyage, flow, clock + seconds)

    flow.pieces = [...flow.pieces, { startSeconds: clock + seconds, flown: flownAt(segments, clock + seconds), fuel: left.fuel, fuelFull: left.fuelFull, supplies: stay.storeLost ? null : left.supplies, spent: left.spent, age: left.clock, months: left.months, stay: null }]
  })
}

const shipsAt = (basis, participants, flows, segments, clock) => basis.ships.map(({ key, name, row, maintenance }, index) => {
  const state = stateAt({ segments, route: true, stop: null, stopFull: null }, flows[index], clock)

  return { key, name, row, maintenance, participant: participants[index], flow: flows[index], state: { ...state, age: state.clock } }
})

// What a place or the modules of the fleet need to know of it, at `clock` seconds into the mission.
const servingOf = (basis, { services, reserves }, modules, clock = 0) => ({ services, reserves, modules, fleetId: basis.fleet.FleetID, training: basis.training, cycle: basis.cycle.seconds, since: sinceAt({ cycle: basis.cycle.seconds, since: basis.cycle.since }, clock) })

// A flight of the fleet with its own modules at work. `segments` are those up to and with the flight.
const coverLeg = (basis, participants, flows, segments, levels, serving) => {
  const leg = segments.length - 1
  const { startSeconds, endSeconds } = segments[leg]
  const cover = coverFlight(shipsAt(basis, participants, flows, segments.slice(0, leg), startSeconds), endSeconds - startSeconds, levels, serving)

  passStretch(flows, basis.ships.map(({ key }) => key), endSeconds - startSeconds, { leg, clock: startSeconds, segments, place: null }, (key) => cover.effects.get(key))
  flows.forEach((flow, index) => {
    flow.rests = cover.rests && flow.recovery > 0
    flow.maintained = cover.maintained.has(basis.ships[index].key)
  })
}

// Flies the segments of a route to where the places will be: `fly(segment, state, leg, times)` is `flyLeg` from where the fleet is, `stay(place, times, served)` moves it on with the place it stayed at (`served` is whether it was ordered to take fuel or supplies there), and `unflown(segment)` is a segment whose arrival has no time. `times` are { lo, hi }, the seconds into the mission at the shortest waits and at the longest. A segment that rests on an arrival has its `km` at the longest waits, `kmLow` at the shortest where that is another distance, `savedKm` and the position records of the flight. One to a fixed place from a fixed place is left as it is, and so is every one of a route with no read clock.
const pilotOf = (route, cruise) => {
  const flight = flightOf({ facts: route.facts, adapters: ADAPTERS, speed: cruise })
  // Where the fleet is when that is not where the save has the place: { from, record }.
  let met = null
  // The record of the place it leaves, null before the first flight.
  let departed = null
  const together = (lo, hi) => (lo.Xcor === hi.Xcor && lo.Ycor === hi.Ycor ? hi : { lo, hi })
  const gameTimes = ({ lo, hi }) => ({ lo: flight.gameTime + lo, hi: flight.gameTime + hi })

  return {
    fly(segment, state, { home, times }) {
      const flown = flyLeg({ ...segment, home }, state, { cruise, motion: flight && { flight, from: met ? met.from : segment.start, depart: gameTimes(times), lagrangePoints: route.lagrangePoints, rests: Boolean(met || (departed && statesArrival(departed))) } })
      const { run } = flown

      if (flown.reason || !flight) return { ...flown, segment }
      if (!run) {
        departed = positionRecord(placeEndpoint(segment.to), { facts: route.facts })

        return { ...flown, segment }
      }

      const leaves = departed || positionRecord(placeEndpoint(segment.from), { facts: route.facts, adapters: ADAPTERS, at: flight.gameTime })
      const { record } = run.end
      const moved = Boolean(record) && isMovedOn(record)

      departed = record || positionRecord(placeEndpoint(segment.to), { facts: route.facts })
      met = moved ? { from: run.low ? together(run.low.end, run.end) : run.end, record } : null

      return { ...flown, segment: { ...segment, km: run.km, ...(run.low ? { kmLow: run.low.km } : {}), savedKm: segment.km, steps: run.low ? run.steps.map((step, index) => (step.kind === 'fly' ? { ...step, kmLow: run.low.steps[index].km } : step)) : run.steps, positions: flownPositionsOf(leaves, run.records, placeEndpoint(segment.to), route.facts) } }
    },
    stay(place, times, served) {
      // A place whose arrival kept the saved position is left from there too.
      if (!flight || (departed && !met && statesArrival(departed))) return
      const { lo, hi } = gameTimes(times)
      const left = carriedTo(flight, place, hi, served)

      if (!left || !left.record) return
      const first = lo === hi ? left : carriedTo(flight, place, lo, served)
      const refused = [left, first].find(({ record }) => !isMovedOn(record))

      departed = (refused || left).record
      met = refused ? null : { from: together(first, left), record: left.record }
    },
    unflown: (segment) => (flight && segment.positions ? { ...segment, positions: unflownPositions(segment.positions, flight, ['arrival-unknown']) } : segment),
  }
}

// Runs the ships through a route: { segments, flows, blind, fuelBound, suppliesBound, shortest }. Each segment has its `startSeconds` and `endSeconds`, null from where nothing is known, and the parts of its time in seconds. `blind` is { leg, seconds, reason, place, needsDays } for the first segment whose end cannot be told, or null. A flow has under `lost` the same for the supplies, the clock and the months of its ship where only those cannot, and the bounds are where a transfer first counts as the most it can be. The ships are run as planned, with an empty tank where one runs dry, and `stopOf` says from where that does not happen.
const walkMission = (basis, route, participants, { flows: start, cruise, holdsSpeed, dust, services, reserves, modules }) => {
  const flows = start.map((flow) => ({ ...flow, pieces: piecesOf(flow) }))
  const keys = basis.ships.map(({ key }) => key)
  const segments = []
  const levels = startLevels()
  const travels = modules.recreation !== false || modules.maintenance
  const bounds = { fuelBound: null, fuelFullBound: null, suppliesBound: null }
  const pilot = pilotOf(route, cruise)
  let state = startTiming(participants, { dust, cruise, holdsSpeed })
  let clock = 0
  let shortest = 0
  let blind = null
  let stayChain = null

  route.segments.forEach((segment, leg) => {
    const stopHere = (reason, needsDays = null) => {
      blind = blind || { leg, seconds: clock, reason, place: segment.to.name, needsDays }
      const unread = { gives: null, reason: blind.reason }

      segments.push({ ...pilot.unflown(segment), ...(segment.kind === 'stop' ? { services: segment.asked.map((key) => ({ key, permission: 'unknown', reason: blind.reason, needsDays: null, ...(key === 'overhaul' ? {} : { left: { value: null, reserve: null, reason: blind.reason } }) })), leave: unread, upkeep: { ...unread, capacity: null, tons: null, coverage: null, ships: 0 }, cycles: null } : {}), startSeconds: blind.leg === leg ? clock : null, endSeconds: null })
    }

    if (blind || (segment.kind === 'stop' && !services)) {
      stopHere('what the stops give is not read')
      return
    }

    if (segment.kind === 'flight') {
      const flown = pilot.fly(segment, state, { home: basis.subject.type === 'fleet' && segment.to.key === route.segments[0].from.key, times: { lo: shortest, hi: clock } })

      if (flown.reason) {
        stopHere(flown.reason)
        return
      }

      segments.push({ ...flown.segment, startSeconds: clock, endSeconds: clock + flown.seconds, slack: clock + flown.seconds - shortest - flown.shortest, moves: flown.moves.map((move) => ({ ...move, startSeconds: clock + move.startSeconds, endSeconds: clock + move.endSeconds })), sea: flown.seconds - flown.waiting, transfer: 0, waiting: flown.waiting, recovery: 0 })
      if (travels) coverLeg(basis, participants, flows, segments, levels, servingOf(basis, { services: basis.services, reserves }, modules, clock))
      state = flown.state
      clock += flown.seconds
      shortest += flown.shortest
      if (flown.seconds > 0 || flown.segment.km > 0 || flown.segment.jumps > 0) stayChain = null
      return
    }

    const activeChain = stayChain && stayChain.placeKey === segment.place.key ? stayChain : null
    const stay = serveStop({ place: segment.place, orders: segment.asked, days: segment.declared, rest: segment.rest }, shipsAt(basis, participants, flows, segments, clock), levels, { ...servingOf(basis, { services, reserves }, modules, clock), stayChain: activeChain })
    const { leave, upkeep, seconds } = stay

    if (stay.reason) {
      stopHere(stay.reason, stay.needsDays)
      Object.assign(segments[leg], { services: stay.services, leave, upkeep })
      return
    }

    passStretch(flows, keys, seconds, { leg, clock, segments, place: segment.place }, (key) => ({ ...stay.effects.get(key), fuelling: stay.fuelling, supplying: stay.supplying, fuelStart: stay.fuelStart, supplyStart: stay.supplyStart, supplied: stay.supplied.get(key) || 0, doubtedSupplies: stay.doubtedSupplies.get(key) || 0, storeLost: stay.lost, received: stay.received.get(key) || 0, receivedFull: stay.receivedFull.get(key) || 0, doubtedFuel: stay.doubtedFuel.get(key) || 0, doubtedFuelFull: stay.doubtedFuelFull.get(key) || 0, fuelBound: stay.fuelBound !== null, fuelFullBound: stay.fuelFullBound !== null, suppliesBound: stay.suppliesBound !== null }))
    for (const key of Object.keys(bounds)) {
      if (!stay[key] || bounds[key]) continue
      const start = key === 'suppliesBound' ? stay.supplyStart : stay.fuelStart

      bounds[key] = Object.freeze({ leg, seconds: clock + start, reason: stay[key], place: segment.place.name })
    }
    // A fleet cycle can fall in the first of several stays that together cover a whole local cycle.
    stayChain = activeChain || { placeKey: segment.place.key, leg, start: clock, cycles: 0, elapsed: 0, charged: 0 }
    stayChain.elapsed += seconds
    stayChain.charged += stay.cyclesCharged
    stayChain.cycles += stay.cycles
    segments.push({ ...segment, services: stay.services, leave, upkeep, cycles: stay.cycles, stay: stayChain, assumptions: stay.assumptions, startSeconds: clock, endSeconds: clock + seconds, slack: clock - shortest, turns: [stay.fuelStart, stay.fuelStart + stay.fuelling, stay.supplyStart, stay.supplyStart + stay.supplying], sea: 0, transfer: stay.transfer, waiting: stay.waiting, recovery: stay.recovery })
    state = stayStill(state, segment.place.name, seconds)
    clock += seconds
    shortest += seconds
    pilot.stay(segment.place, { lo: shortest, hi: clock }, segment.asked.includes('refuel') || segment.asked.includes('resupply'))
  })

  return { segments, flows, blind: blind && Object.freeze(blind), ...bounds, shortest: blind ? null : shortest }
}

// The ships of a fleet with modules of its own through a mission of a set duration.
const walkDuration = (basis, segments, participants, { flows: start, modules, reserves }) => {
  const flows = start.map((flow) => ({ ...flow, pieces: piecesOf(flow) }))
  const levels = startLevels()

  segments.forEach((segment, leg) => coverLeg(basis, participants, flows, segments.slice(0, leg + 1), levels, servingOf(basis, { services: basis.services, reserves }, modules, segment.startSeconds)))

  return flows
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
const budgetOf = ({ required, actual, lasts, unlimited = null, actualBound = false }) => {
  if (unlimited) {
    return { state: 'unlimited', status: 'none', reason: unlimited, required, actual, lasts: null, actualBound: false }
  }

  const status = !isAvailable(required) || !isAvailable(actual) ? 'unknown' : within(required.value, actual.value) ? 'met' : 'not-met'

  return { state: isAvailable(lasts) ? 'limited' : 'unknown', status, reason: isAvailable(lasts) ? null : missingOf(lasts).join('; '), required, actual, lasts, actualBound: Boolean(actualBound) }
}

// The seconds from the start of a list of points until a line through them passes `limit`, or null when it does not.
const passes = (points, limit) => {
  const index = points.findIndex(({ value }) => value > limit)

  if (index < 1) return index === 0 ? 0 : null
  const [from, to] = [points[index - 1], points[index]]

  return from.at + (limit - from.value) / (to.value - from.value) * (to.at - from.at)
}

const RESTS_ABOARD = 'The crew rests on the way, because a recreational module travels with the fleet.'
const KEPT_ABOARD = 'how long it lasts after the mission: maintenance modules travel with the fleet, and what they draw on then is not worked out'

// The budgets of a ship on a mission with stops. For each of them: `ahead(state)`, the days it lasts from a state on when the fleet flies on without another stop (null when it cannot be told, Infinity when it is not used up), and `first`, the days since the start until it runs out, with the stops counted. `need` and `have` are those of the tightest stretch between two services: a refill starts a new stretch of the tanks, and shore leave or maintenance one of the clocks. `end` is where the mission ends or where it is not known any further. `doubt` is true for a stretch that only a transfer nothing tells the end of gets the ship through.
const stagedBudgets = (flow, { segments, blind, fullBlind, walkBlind, stop, stopFull, route }, { fuelReserve, fuelFullReserve, supplyReserve, allowed, planned, life, cutState, projection }) => {
  const end = walkBlind ? walkBlind.seconds : segments[segments.length - 1].endSeconds
  const whole = flownAt(segments, end)
  const cut = route && stop ? stop.seconds : null
  const cutFull = route && stopFull ? stopFull.seconds : null
  const at = (seconds) => stateAt({ segments, route: true, stop: null, stopFull: null }, flow, seconds)
  const last = at(end)
  const spans = flow.pieces.map((piece, index) => ({ piece, seconds: (flow.pieces[index + 1]?.startSeconds ?? end) - piece.startSeconds }))
  const days = (seconds) => seconds / SECONDS_PER_DAY
  const reachablePieces = (cutoff) => (cutoff === null ? flow.pieces : flow.pieces.filter(({ startSeconds }) => startSeconds <= cutoff + TOLERANCE))
  const momentSeconds = (flown) => {
    const found = momentOf(segments, flown)

    return found ? found.seconds : flown <= TOLERANCE ? 0 : end
  }
  const peak = (values) => (values.includes(null) ? null : Math.max(...values))
  // The first moment in the mission by `inSpan(piece)`, the days from the start of a piece or null, else the time left at its end.
  const firstOf = (inSpan, ahead, count = spans.length, cutoff = null) => {
    const limited = cutoff === null ? spans.slice(0, count) : spans.slice(0, count).filter(({ piece: { startSeconds } }) => startSeconds < cutoff + TOLERANCE)

    for (const { piece, seconds } of limited) {
      const span = cutoff === null ? seconds : Math.min(seconds, cutoff - piece.startSeconds)
      const passed = inSpan(piece, seconds)

      if (passed !== null && passed < days(span)) return days(piece.startSeconds) + passed
    }

    if (cutoff !== null) {
      const more = ahead(cutState)

      return more === null ? null : days(cutoff) + more
    }

    const more = ahead(last)

    return blind || more === null ? null : days(end) + more
  }
  const tankOf = (tank, received, doubtedKey, reserve, cutoff, lost) => {
    const burn = flow.burnHour
    const ahead = (state) => (burn === null || state[tank] === null || reserve === null ? null : burn > 0 ? Math.max(0, state[tank] - reserve) / burn / HOURS_PER_DAY : Infinity)
    const pieces = reachablePieces(cutoff)
    let starts = pieces.filter((_piece, index) => !index || pieces[index - 1].stay?.[received] > 0)

    if (starts.length > 1 && starts[0].flown === 0 && starts[1].flown === 0) starts = starts.slice(1)
    const stretches = starts.map((piece, index) => ({ fuel: piece[tank], from: piece.flown, to: starts[index + 1]?.flown ?? whole }))

    if (!(burn > 0) || reserve === null || stretches.some(({ fuel }) => fuel === null)) return { ahead, first: null, need: null, have: null, actualBound: false }
    const needs = stretches.map((stretch) => ({ ...stretch, need: burn * (stretch.to - stretch.from) / SECONDS_PER_HOUR + reserve }))
    const tightestIndex = needs.reduce((worst, stretch, index) => (stretch.fuel - stretch.need < needs[worst].fuel - needs[worst].need ? index : worst), 0)
    const tightest = needs[tightestIndex]
    const short = needs.find(({ fuel, need }) => !within(need, fuel))
    // The requirement covers the planned flight. After a halt, endurance counts only the fuel aboard then, with no later waits or refills.
    const empty = short ? momentSeconds(short.from + Math.max(0, short.fuel - reserve) / burn * SECONDS_PER_HOUR) : null
    let first = null

    if (empty !== null && (cutoff === null || within(empty, cutoff))) first = days(empty)
    else if (!lost) {
      const remaining = ahead(cutoff === null ? last : cutoff === cut ? cutState : at(cutoff))

      if (remaining !== null) first = days(cutoff ?? end) + remaining
    }
    const open = starts.map((start) => pieces.slice(0, pieces.indexOf(start)).reduce((total, { stay }) => total + ((stay && stay[doubtedKey]) || 0), 0))
    // When the ship runs dry without a transfer that may not be done, whatever reserve is asked for.
    const dry = needs.findIndex(({ fuel, need }, index) => open[index] > 0 && !within(need - reserve, fuel - open[index]))
    const doubtAt = dry < 0 ? null : momentSeconds(needs[dry].from + Math.max(0, needs[dry].fuel - open[dry]) / burn * SECONDS_PER_HOUR)

    return { ahead, doubtAt, first, need: tightest.need, have: tightest.fuel, doubt: needs.some(({ fuel, need }, index) => open[index] > 0 && !within(need, fuel - open[index])), actualBound: open[tightestIndex] > 0 }
  }
  const suppliesAhead = ({ supplies, clock: age }) => {
    if (supplies === null || supplyReserve === null || age === null || flow.maintained) return null
    if (flow.untested || flow.firstYear === 0) return supplies < supplyReserve ? 0 : Infinity

    return flow.firstYear === null ? null : Math.max(0, classLifeAge({ firstYear: flow.firstYear, spend: classLifeSpend({ firstYear: flow.firstYear, ageYears: age }) + Math.max(0, supplies - supplyReserve) }) - age) * DAYS_PER_YEAR
  }
  const inStay = ({ stay }, key) => (stay ? stay[key] : null)
  const dayOf = (points, limit) => {
    const seconds = passes(points, limit)

    return seconds === null ? null : days(seconds)
  }
  const suppliesIn = (piece, spanSeconds) => {
    const stay = piece.stay

    if (!stay || !stay.supplied) {
      if (piece.supplies < supplyReserve) return 0

      return inStay(piece, 'used') ? dayOf(stay.used, piece.supplies - supplyReserve) : suppliesAhead({ supplies: piece.supplies, clock: piece.age })
    }

    const sStart = stay.supplyStart || 0
    const sLen = stay.supplying || 0
    const spentAt = (at) => (at === sStart ? stay.beforeSupply : spentDuring(flow, piece, at))
    const gainedAt = (at) => (at <= sStart ? 0 : sLen > 0 ? stay.supplied * Math.min(1, (at - sStart) / sLen) : stay.supplied)
    const turns = new Set([0, sStart, sStart + sLen, spanSeconds])

    if (stay.used) {
      for (const { at } of stay.used) turns.add(at)
    } else if (!flow.untested && piece.age !== null) {
      // The class estimate changes rate on each anniversary of the last overhaul.
      for (let year = Math.floor(piece.age) + 1; year < piece.age + spanSeconds / SECONDS_PER_YEAR; year++) turns.add((year - piece.age) * SECONDS_PER_YEAR)
    }
    const times = [...turns].sort((a, b) => a - b)
    const netPts = []

    times.forEach((at) => {
      if (at === sStart && sLen === 0) {
        netPts.push({ at, value: spentAt(at) })
        netPts.push({ at, value: spentAt(at) - stay.supplied })
      } else {
        netPts.push({ at, value: spentAt(at) - gainedAt(at) })
      }
    })
    const skipOrigin = piece.startSeconds === 0 && sStart === 0 && piece.supplies + stay.supplied >= supplyReserve
    const checked = skipOrigin ? (sLen === 0 ? netPts.slice(1) : netPts.filter(({ at }) => at >= sStart + sLen)) : netPts

    if (!checked.length) return null

    return dayOf(checked, piece.supplies - supplyReserve)
  }
  // The stores as `tankOf` has the tanks, up to where they are not known or the fleet runs dry.
  const storeOf = () => {
    const lost = flow.lost && flow.lost.supplies
    const pieces = reachablePieces(lost ? lost.seconds : cut)
    const spentAt = lost ? at(lost.seconds).spent : cutState ? projection.spent : last.spent

    if (flow.supplies === null || spentAt === null || supplyReserve === null) return { ahead: suppliesAhead, first: null, need: null, have: null, actualBound: false }
    const starts = []
    const originResupplies = flow.pieces.length > 1 && flow.pieces[1].startSeconds === 0 && flow.pieces[1].stay && flow.pieces[1].stay.supplied > 0 && ((flow.pieces[1].stay.supplyStart || 0) === 0)

    if (!originResupplies) starts.push({ have: flow.supplies, spent: 0, doubtedAtStart: 0 })
    let doubtedSoFar = 0

    pieces.forEach((piece) => {
      if (piece.stay && piece.stay.supplied > 0) {
        const usedBefore = piece.stay.beforeSupply

        doubtedSoFar += piece.stay.doubtedSupplies || 0
        starts.push({ have: Math.max(0, piece.supplies - usedBefore) + piece.stay.supplied, spent: piece.spent + usedBefore, doubtedAtStart: doubtedSoFar })
      }
    })
    const needs = starts.map((stretch, index) => ({ have: stretch.have, need: (starts[index + 1]?.spent ?? spentAt) - stretch.spent + supplyReserve, doubted: stretch.doubtedAtStart }))
    const tightestIndex = needs.reduce((worst, stretch, index) => (stretch.have - stretch.need < needs[worst].have - needs[worst].need ? index : worst), 0)

    return { ahead: suppliesAhead, first: firstOf(suppliesIn, suppliesAhead, pieces.length, lost ? null : cut), ...needs[tightestIndex], doubt: needs.some(({ have, need, doubted }) => doubted > 0 && !within(need, have - doubted)), actualBound: needs[tightestIndex].doubted > 0 }
  }
  const monthsAhead = (limit) => ({ months }) => (months === null || limit === null ? null : flow.rests ? (within(months, limit) ? Infinity : 0) : Math.max(0, limit - months) * DAYS_PER_MONTH)
  // When the months pass `limit`, stopping any shore leave after a route halt.
  const crossingOf = (limit = planned) => {
    if (!route || !stop) return firstOf(monthsIn(limit), monthsAhead(limit))
    for (const { piece, seconds } of spans.filter(({ piece: { startSeconds } }) => startSeconds < stop.seconds)) {
      const passed = monthsIn(limit)(piece, seconds)

      if (passed !== null && passed < days(Math.min(seconds, stop.seconds - piece.startSeconds))) return days(piece.startSeconds) + passed
    }
    const more = monthsAhead(limit)(cutState)

    return more === null ? null : days(stop.seconds) + more
  }
  const clockAhead = ({ clock }) => (clock === null || life === null || flow.maintained ? null : flow.mode === 'support' || flow.mode === 'supply' ? Math.max(0, life - clock) * DAYS_PER_YEAR : Infinity)
  // The points of a clock in a stretch where a place or a module moves it, with its end, or null.
  const pointsIn = ({ stay }, key, seconds, length) => (stay && stay[key] ? [...stay[key], { at: seconds, value: sinceLast(stay[key], seconds, length) }] : null)
  const monthsIn = (limit) => (piece, seconds) => {
    const points = pointsIn(piece, 'months', seconds, SECONDS_PER_MONTH)

    return points && limit !== null ? dayOf(points, limit) : flow.rests ? null : monthsAhead(limit)(piece)
  }
  const agesIn = (piece, seconds) => {
    const points = pointsIn(piece, 'ages', seconds, SECONDS_PER_YEAR)

    return points && life !== null ? dayOf(points, life) : clockAhead({ clock: piece.age })
  }
  const deploymentNeed = cutState ? peak([...reachablePieces(cut).flatMap(({ months, stay }) => (stay?.months ? stay.months.map(({ value }) => value) : [months])), projection.months]) : peak([...flow.pieces.map(({ months }) => months), last.months])
  const classLifeNeed = peak([...reachablePieces(cut).flatMap(({ age, stay }) => (stay?.ages ? stay.ages.map(({ value }) => value) : [age])), cutState ? projection.clock : last.clock])

  return {
    fuel: tankOf('fuel', 'received', 'doubtedFuel', fuelReserve, cut, blind),
    fuelFull: tankOf('fuelFull', 'receivedFull', 'doubtedFuelFull', fuelFullReserve, cutFull, fullBlind),
    supplies: storeOf(),
    crossing: crossingOf(planned),
    deployment: { ahead: monthsAhead(allowed), first: crossingOf(allowed), need: deploymentNeed, have: allowed, actualBound: false },
    classLife: { ahead: clockAhead, first: firstOf(agesIn, clockAhead, spans.length, cut), need: classLifeNeed, have: life, actualBound: false },
  }
}

// Project the remaining time without shore leave, upkeep or transfers at stops the fleet cannot reach.
const afterHalt = (flow, state, elapsed, end) => {
  const run = { ...flow, age: state.clock }
  const clock = clockAt(run, elapsed, end)
  const used = flow.untested || flow.firstYear === 0 ? 0 : suppliesUsed(run, clock)

  return { clock, spent: state.spent === null || used === null ? null : state.spent + used, months: state.months === null ? null : state.months + elapsed / SECONDS_PER_MONTH }
}

// What `required` asks is of the whole mission as planned, so a budget still answers when the fleet runs dry on the way. The figures at an arrival are of what happens, so they are not known for one the fleet does not make.
const evaluateShip = (ship, participant, flow, { limits, elapsed, voyage, cruise, burnStop, cycle }) => {
  const { row, clock, deployment } = ship
  const role = participant.role
  const { segments, stop, stopFull, blind, fuelBound, fuelFullBound, suppliesBound } = voyage
  const { supplies: suppliesBlind, clock: clockBlind, months: monthsBlind } = flow.lost || NO_LOSS
  const seconds = segments ? segments[segments.length - 1].endSeconds : null
  const turnSeconds = segments ? segments[voyage.destinationLeg].endSeconds : null
  const ended = seconds !== null
  const staged = flow.pieces !== undefined
  // What is said of every figure after a transfer that may not be done.
  const openly = (bound, moment) => (bound && (moment === null || moment > bound.seconds) ? [bound.reason] : [])
  const flown = ended ? flownAt(segments, seconds) : null
  const runs = role === 'independent' && !burnStop
  const { burnHour } = flow
  const burn = burnHour === null ? lacks(RULE.BURN, burnStop) : ofRule({ rule: RULE.BURN, value: burnHour * HOURS_PER_DAY, inputs: { present: [role === 'independent' ? 'the engines, the fuel use and the cruise speed' : 'the carrier or tug that moves the ship'] } })
  const checked = deployment.mode === 'checked'
  const yearOne = yearOneOf(clock)
  const cutState = voyage.route && stop ? stateAt(voyage, flow, stop.seconds) : null
  const horizon = voyage.walkBlind ? voyage.walkBlind.seconds : seconds
  const planned = cutState ? afterHalt(flow, cutState, horizon - stop.seconds, horizon) : ended ? stateAt({ ...voyage, stop: null, stopFull: null }, flow, seconds) : null
  const end = ended ? stateAt(voyage, flow, seconds) : null
  const clearAt = flow.hangar ? flow.hangar.course.clearAt : null
  const turn = turnSeconds !== null ? stateAt(voyage, flow, turnSeconds) : null
  // A figure at `time`, unless the fleet has run dry on its route before then.
  const arrived = (result, halt = stop, time = seconds) => (voyage.route && comesBefore(halt, time) && isAvailable(result) ? lacks(result.rule.id, halt.reason, result.units) : result)

  // ---- Fuel
  const tank = (stock, key, halt) => {
    const bound = key === 'fuelFull' ? fuelFullBound : fuelBound
    const at = (state, time, moment) => (isAvailable(stock) && voyage.route && segments && comesBefore(halt, moment) ? lacks(RULE.FUEL, halt.reason) : combine({ rule: RULE.FUEL, parts: { stock, burn, time }, compute: () => state[key], assumptions: openly(bound, moment) }))
    const reserve = combine({ rule: RULE.FUEL, parts: { capacity: ship.fuelCapacity }, compute: ({ capacity }) => capacity * limits.fuelReserve })
    const lasting = (kept) => combine({ rule: RULE.ENDURANCE, parts: { stock, burn, reserve }, compute: (values) => enduranceHours({ fuel: Math.max(0, values.stock - (kept ? values.reserve : 0)), enginePower: row.UndamagedEnginePower, fuelPerEph: row.FuelEfficiency, fraction: participant.fraction }) / HOURS_PER_DAY })
    const lasts = runs ? lasting(true) : null

    return {
      reserve,
      now: stock,
      destination: at(turn, elapsed.destination, turnSeconds),
      home: segments && voyage.returns ? at(end, elapsed.end, seconds) : null,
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
  const received = staged && voyage.route ? arrived(combine({ rule: RULE.RECEIVED, parts: { stock: ship.fuel, time: elapsed.end }, compute: () => flow.pieces.reduce((total, { stay }) => total + (stay ? stay.received : 0), 0), assumptions: openly(fuelBound, seconds) })) : null

  // ---- Clock and failures
  const clockNeed = clock.stop || (clockBlind && ended) ? lacks(RULE.CLOCK, clock.stop || clockBlind.reason) : combine({ rule: RULE.CLOCK, parts: { age: clock.age, time: elapsed.end }, compute: () => planned.clock })
  const clockEnd = arrived(clockNeed)
  // The highest clock of the mission and its day. Between two cycles a clock that is held still rises.
  const oldest = !staged || !ended || !isAvailable(clockEnd) ? null : flow.pieces.flatMap((piece, index) => {
    const length = (flow.pieces[index + 1]?.startSeconds ?? seconds) - piece.startSeconds
    const points = piece.stay && piece.stay.ages ? piece.stay.ages : [{ at: 0, value: piece.age }]

    return points.flatMap(({ at, value }, step) => [{ at, value }, { at: points[step + 1]?.at ?? length, value: value + ((points[step + 1]?.at ?? length) - at) / SECONDS_PER_YEAR }]).map(({ at, value }) => ({ days: (piece.startSeconds + at) / SECONDS_PER_DAY, value }))
  }).reduce((worst, point) => (point.value > worst.value + TOLERANCE ? point : worst))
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
  const useNeed = clock.stop || (clockBlind && ended && !clock.untested) ? lacks(RULE.SUPPLY_USE, clock.stop || clockBlind.reason) : suppliesBlind && ended && planned.spent === null && clockNeed.value !== null ? lacks(RULE.SUPPLY_USE, suppliesBlind.reason) : staged ? combine({ rule: RULE.SUPPLY_USE, parts: { ...(clock.untested ? {} : { yearOne }), clockEnd: clockNeed }, compute: () => planned.spent }) : clock.untested ? ofRule({ rule: RULE.SUPPLY_USE, value: 0, inputs: { present: ['the class type and the carrier'] } }) : combine({ rule: RULE.SUPPLY_USE, parts: { yearOne, clockEnd: clockNeed }, compute: () => suppliesUsed(flow, planned.clock) })
  const use = arrived(useNeed)
  const suppliesEnd = suppliesBlind && ended && isAvailable(use) ? lacks(RULE.SUPPLIES, suppliesBlind.reason) : combine({ rule: RULE.SUPPLIES, parts: { stock: ship.supplies, use, time: elapsed.end }, compute: () => end.supplies, assumptions: openly(suppliesBound, seconds) })
  const supplied = !staged || !voyage.route ? null : suppliesBlind && ended && !comesBefore(stop, seconds) ? lacks(RULE.SUPPLIED, suppliesBlind.reason) : arrived(combine({ rule: RULE.SUPPLIED, parts: { time: elapsed.end }, compute: () => flow.pieces.reduce((total, { stay }) => total + (stay ? stay.supplied : 0), 0), assumptions: openly(suppliesBound, seconds) }))
  const supplyReserve = combine({ rule: RULE.SUPPLIES, parts: { capacity: ship.supplyCapacity }, compute: ({ capacity }) => capacity * limits.supplyReserve })
  const costless = !clock.stop && (clock.untested || (flow.firstYear === 0 ? 'No failure of this ship costs supplies.' : null))
  const supplyLasts = clock.stop || flow.firstYear === 0 ? lacks(RULE.SUPPLY_REACH, clock.stop || costless) : combine({ rule: RULE.SUPPLY_REACH, parts: { stock: ship.supplies, reserve: supplyReserve, yearOne, age: clock.age }, compute: (values) => Math.max(0, classLifeAge({ firstYear: values.yearOne, spend: classLifeSpend({ firstYear: values.yearOne, ageYears: values.age }) + Math.max(0, values.stock - values.reserve) }) - values.age) * DAYS_PER_YEAR })

  // ---- Deployment
  const free = checked || deployment.mode === 'unknown' ? null : deployment.reason
  const allowed = combine({ rule: RULE.AGE, parts: { planned: deployment.planned }, compute: ({ planned }) => planned * limits.deploymentShare })
  const rests = !checked || !(deployment.age.value <= allowed.value) ? null : deployment.falls ? 'A carried ship uses up none of its deployment.' : flow.rests ? RESTS_ABOARD : null
  const monthsNeed = deployment.stop ? lacks(RULE.AGE, deployment.stop) : monthsBlind && ended ? lacks(RULE.AGE, monthsBlind.reason) : free ? lacks(RULE.AGE, free) : combine({ rule: RULE.AGE, parts: { age: deployment.age, time: elapsed.end }, compute: () => planned.months })
  const aboard = flow.aboard?.course
  const projected = aboard && ended ? aboard.stop ? lacks(RULE.AGE, aboard.stop.reason) : combine({ rule: RULE.AGE, parts: { age: deployment.age, time: elapsed.end }, compute: () => planned.months }) : monthsNeed
  const monthsEnd = arrived(projected)
  const shareOf = (months) => (free ? lacks(RULE.SHARE, free) : combine({ rule: RULE.SHARE, parts: { months, planned: deployment.planned }, compute: (values) => values.months / values.planned }))
  const shareEnd = shareOf(monthsEnd)
  // Crew performance counts morale, which falls once the deployment is over.
  const tired = free ? [] : !isAvailable(shareEnd) ? missingOf(shareEnd) : within(shareEnd.value, 1) ? [] : ['the ship is past its planned deployment by then, so its morale and crew performance have fallen']
  const crossing = (limit) => (deployment.stop || free ? lacks(RULE.CROSSING, deployment.stop || free) : combine({ rule: RULE.CROSSING, parts: { age: deployment.age, planned: deployment.planned }, compute: (values) => Math.max(0, values.planned * limit - values.age) * DAYS_PER_MONTH }))

  const budgets = {
    fuel: present.budget,
    fuelFull: full.budget,
    supplies: budgetOf({ required: combine({ rule: RULE.SUPPLY_USE, parts: { use: useNeed, reserve: supplyReserve, time: elapsed.end }, compute: (values) => values.use + values.reserve }), actual: ship.supplies, lasts: supplyLasts, unlimited: costless || null }),
    deployment: budgetOf({ required: monthsNeed, actual: allowed, lasts: crossing(limits.deploymentShare), unlimited: free || rests }),
    classLife: budgetOf({ required: clockNeed, actual: lifeYears, lasts: clock.stop ? lacks(RULE.LIFE, clock.stop, 'days') : combine({ rule: RULE.LIFE, units: 'days', parts: { age: clock.age, life: lifeYears }, compute: (values) => Math.max(0, values.life - values.age) * DAYS_PER_YEAR }), unlimited: lifeless }),
  }

  // ---- Stops
  const stages = staged ? stagedBudgets(flow, voyage, { fuelReserve: present.reserve.value, fuelFullReserve: full.reserve.value, supplyReserve: supplyReserve.value, allowed: allowed.value, planned: deployment.planned.value, life: lifeYears.value, cutState, projection: planned }) : null
  // When the months pass the planned deployment, with the rest at the stops counted.
  const passing = () => {
    const base = crossing(1)

    if (!stages || !isAvailable(base) || same(stages.crossing, base.value)) return base
    if (stages.crossing === null) return lacks(RULE.CROSSING, (monthsBlind || blind).reason)
    if (stages.crossing === Infinity) return lacks(RULE.CROSSING, RESTS_ABOARD)

    return combine({ rule: RULE.CROSSING, parts: isAvailable(elapsed.end) ? { base, time: elapsed.end } : { base }, compute: () => stages.crossing })
  }
  const stageOf = ({ key, units }) => {
    const { need, have, first, doubt, actualBound } = stages[key]
    const budget = budgets[key]
    const { required, actual, lasts } = budget
    const short = need !== null && have !== null && !within(need, have)
    const lost = { supplies: suppliesBlind, deployment: monthsBlind, classLife: clockBlind }[key]
    const bound = key === 'supplies' ? suppliesBound : key === 'fuel' ? fuelBound : key === 'fuelFull' ? fuelFullBound : null

    // Supplies the ship draws for its own maintenance count even where no failure costs any.
    if (budget.state === 'unlimited' && !(key === 'supplies' && short)) return budget
    const dark = lost || (key === 'fuelFull' ? voyage.fullBlind : blind)

    if (dark && !short) return budgetOf({ required: lacks(required.rule.id, dark.reason, units), actual, lasts: lacks(lasts ? lasts.rule.id : RULE.SUPPLY_REACH, dark.reason, 'days') })
    if (need === null || have === null || (first === null && !flow.maintained) || (lasts && same(need, required.value) && same(have, actual.value) && same(first, lasts.value))) return { ...budget, actualBound: Boolean(actualBound) }
    const id = lasts ? lasts.rule.id : RULE.SUPPLY_REACH
    const resultOf = (rule, base, value, unit) => {
      const parts = Object.fromEntries(Object.entries({ base, time: elapsed.end }).filter(([, part]) => isAvailable(part)))

      return combine({ rule, parts, units: unit, compute: () => value, assumptions: openly(bound, unit === 'days' ? value * SECONDS_PER_DAY : seconds) })
    }
    const own = budgetOf({ required: resultOf(required.rule.id, required, need, units), actual: have === actual.value ? actual : ofRule({ rule: actual.rule.id, value: have, units, inputs: { present: ['the state of the ship after the stop'] } }), lasts: first === null ? lacks(id, KEPT_ABOARD, 'days') : resultOf(id, lasts, first, 'days'), actualBound: Boolean(actualBound) })

    return doubt && own.status === 'met' ? { ...own, status: 'unknown', reason: bound.reason } : own
  }
  const told = (id, value, units, moment) => (known(value) && moment !== null && !comesBefore(stop, moment) ? ofRule({ rule: id, value, units, inputs: { present: ['the state of the ship at the start and what every stop gives'] }, assumptions: openly(id === RULE.FUEL || id === RULE.RECEIVED ? fuelBound : units === 'MSP' ? suppliesBound : null, moment) }) : null)
  const visits = staged ? segments.map((segment, leg) => ({ segment, leg })).filter(({ segment }) => segment.kind === 'stop').map(({ segment: { startSeconds, endSeconds }, leg }) => {
    // Two stops can share a second, so the state before and after each is read from its own stretch.
    const at = flow.pieces.findIndex(({ stay }) => stay && stay.leg === leg)
    const piece = at < 0 ? null : flow.pieces[at]
    const stateOf = ({ fuel, fuelFull, supplies, age, months }) => ({ fuel, fuelFull, supplies, clock: age, months })
    const states = [startSeconds, endSeconds].map((moment, index) => (moment === null || comesBefore(stop, moment) ? null : piece ? stateOf(flow.pieces[at + index]) : stateAt(voyage, flow, moment)))
    if (aboard) {
      states.forEach((state, index) => {
        if (state) state.months = monthsAboard(aboard, index ? endSeconds : startSeconds)
      })
    }
    const fullDeparture = endSeconds === null || comesBefore(stopFull, endSeconds) ? null : states[1] || stateOf(flow.pieces[at + 1])
    const unread = { fuel: missingOf(ship.fuel), supplies: [...missingOf(ship.supplies), suppliesBlind && suppliesBlind.reason, ...missingOf(useNeed)], clock: [clock.stop, ...missingOf(clock.age), clockBlind && clockBlind.reason], months: [free, deployment.stop, ...missingOf(deployment.age), monthsBlind && monthsBlind.reason] }
    // A figure is not told after the fleet has run dry, after the mission is lost sight of, or for a part of the ship that was never known, in this order.
    const pair = (key, id, units) => Object.fromEntries(['arrival', 'departure'].map((when, index) => {
      const moment = [startSeconds, endSeconds][index]
      const reasons = comesBefore(stop, moment) ? [stop.reason] : moment === null ? [blind.reason] : [burnStop, ...unread[key]].filter(Boolean)

      return [when, told(id, states[index] && states[index][key], units, moment) || lacks(id, reasons, units)]
    }))
    const received = told(RULE.RECEIVED, piece && endSeconds !== null ? piece.stay.received : null, 'L', endSeconds) || lacks(RULE.RECEIVED, comesBefore(stop, startSeconds) ? stop.reason : blind.reason)

    return {
      leg,
      fuel: { ...pair('fuel', RULE.FUEL, 'L'), received },
      supplies: { ...pair('supplies', RULE.SUPPLIES, 'MSP'), received: told(RULE.SUPPLIED, piece && endSeconds !== null && !piece.stay.storeLost ? piece.stay.supplied : null, 'MSP', endSeconds) || lacks(RULE.SUPPLIED, comesBefore(stop, startSeconds) ? stop.reason : endSeconds === null ? blind.reason : `${segments[leg].place.name}: ${piece.stay.storeLost}`) },
      clock: pair('clock', RULE.CLOCK, 'years'),
      deployment: pair('months', RULE.AGE, 'months'),
      support: piece ? piece.stay.support : null,
      // What lasts how long from here, counted from the start, when the fleet flies on without another stop.
      budgets: Object.fromEntries(BUDGETS.map(({ key }) => {
        const { state, reason, lasts } = budgets[key]
        const halt = key === 'fuelFull' ? stopFull : stop
        const departure = key === 'fuelFull' ? fullDeparture : states[1]
        const left = departure ? stages[key].ahead(departure) : null
        const lost = { supplies: suppliesBlind, deployment: monthsBlind, classLife: clockBlind }[key]

        const bound = key === 'fuelFull' ? fuelFullBound : key === 'fuel' ? fuelBound : key === 'supplies' ? suppliesBound : null

        return [key, state === 'unlimited' || left === Infinity ? { state: 'unlimited', reason: reason || (key === 'deployment' ? RESTS_ABOARD : null), lasts: null } : left === null ? { state: 'unknown', reason: comesBefore(halt, endSeconds) ? halt.reason : endSeconds === null ? voyage.walkBlind.reason : lost ? lost.reason : reason || (flow.maintained ? KEPT_ABOARD : null), lasts: null } : { state: 'limited', reason: null, lasts: ofRule({ rule: lasts.rule.id, value: endSeconds / SECONDS_PER_DAY + left, units: 'days', inputs: { present: ['the state of the ship after the stop'] }, assumptions: openly(bound, endSeconds) }) }]
      })),
    }
  }) : []

  return {
    key: ship.key,
    name: ship.name,
    ShipClassID: ship.ShipClassID,
    className: ship.className,
    role,
    roleText: participant.roleText,
    speed: participant.engine ? participant.engine.speed : null,
    fraction: known(participant.fraction) ? participant.fraction : null,
    conditions: ship.exemptOverhaul ? participant.conditions.filter(({ code }) => code !== 'maintenance') : participant.conditions,
    fuel: { capacity: ship.fuelCapacity, burn, used, received, doubtAt: stages ? stages.fuel.doubtAt ?? null : null, now: present.now, destination: present.destination, home: present.home, end: present.end, range: present.range, full: { destination: full.destination, home: full.home, end: full.end, range: full.range } },
    clock: { mode: clock.mode, now: clock.age, end: clockEnd, clearAt: clearAt === null || !segments || clearAt > (blind ? blind.seconds : seconds) || (voyage.route && comesBefore(stop, clearAt)) ? null : clearAt, life: lifeYears, lifeShare: clock.mode === 'skipped' ? lacks(RULE.LIFE, clock.untested, '×') : lifeYears.value === 0 ? lacks(RULE.LIFE, 'a life above 0.00 years: the supplies of the class last no longer', '×') : combine({ rule: RULE.LIFE, parts: { clockEnd, life: lifeYears }, compute: (values) => values.clockEnd / values.life }) },
    failure: { state: clock.untested ? 'untested' : clock.stop || !isAvailable(clock.failureRate) || !isAvailable(clock.age) ? 'unknown' : 'tested', reason: clock.untested || clock.stop || null, rateNow: rateAt(clock.age), rateEnd: rateAt(clockEnd), rateWorst: rateAt(oldest ? { ...clockEnd, value: oldest.value } : clockEnd), worstDay: isAvailable(clockEnd) && !clock.untested ? (oldest ? oldest.days : seconds / SECONDS_PER_DAY) : null, chanceNow: chanceAt(clock.age), chanceEnd: chanceAt(clockEnd, { crewStop: tired, crew: ['Crew performance stays as it is now'] }) },
    supplies: { capacity: ship.supplyCapacity, now: ship.supplies, use, received: supplied, end: suppliesEnd },
    deployment: { mode: deployment.mode, reason: free, now: deployment.age, end: monthsEnd, planned: deployment.planned, shareNow: shareOf(deployment.age), shareEnd, crossing: passing() },
    budgets: staged ? Object.fromEntries(BUDGETS.map((budget) => [budget.key, stageOf(budget)])) : budgets,
    stops: visits,
    flow,
  }
}

// The ship whose budget runs out first, with the names of the ships it cannot be told for. `complete` is false while there is one, because it could run out sooner.
export const limitOf = (ships, { key }) => {
  const limited = ships.filter(({ budgets }) => budgets[key].state === 'limited')
  const unknown = ships.filter(({ budgets }) => budgets[key].state === 'unknown').map(({ name }) => name)
  const first = limited.reduce((worst, ship) => (!worst || ship.budgets[key].lasts.value < worst.budgets[key].lasts.value ? ship : worst), null)

  return { budget: key, state: first ? 'limited' : unknown.length ? 'unknown' : 'unlimited', ship: first ? { key: first.key, name: first.name } : null, lasts: first ? first.budgets[key].lasts : null, unknown, complete: !unknown.length }
}

// One line of the checklist: what the limiting ship needs and has, or the first ship that cannot be told when there is none. A ship that falls short decides the status, then a ship that cannot be told.
export const checkOf = (ships, budget, limit) => {
  const statuses = ships.map((ship) => ship.budgets[budget.key].status)
  const status = ['not-met', 'unknown', 'met'].find((value) => statuses.includes(value)) || 'none'
  const shown = ships.find(({ key, budgets }) => (limit.ship ? key === limit.ship.key : budgets[budget.key].state === 'unknown'))

  return { ...budget, status, ship: shown ? { key: shown.key, name: shown.name } : null, required: shown ? shown.budgets[budget.key].required : null, actual: shown ? shown.budgets[budget.key].actual : null, short: ships.filter((ship) => ship.budgets[budget.key].status === 'not-met').map(({ name }) => name), unknown: ships.filter((ship) => ship.budgets[budget.key].status === 'unknown').map(({ name, budgets }) => ({ name, reason: budgets[budget.key].reason || [...missingOf(budgets[budget.key].required), ...missingOf(budgets[budget.key].actual)].join('; ') })) }
}

// Which ship limits each budget from the stop `index` of the mission on, when the fleet flies on without another one.
export const limitingAfter = (ships, index) => Object.fromEntries(BUDGETS.map((budget) => [budget.key, limitOf(ships.map(({ key, name, stops }) => ({ key, name, budgets: stops[index].budgets })), budget)]))

// What a time says when the waits in it could be up to `slack` seconds shorter.
const waitNote = (slack) => (slack > TOLERANCE ? [`The waits on the way are taken at their longest, which can be up to ${Number((slack / SECONDS_PER_HOUR).toFixed(1))} hours more than they turn out to be`] : [])

// The segments of a route, with the moments of each as results. The positions are those of the whole route, because a later leg starts from where an earlier one ends.
const timedSegments = ({ segments, blind }, { positions, cruise }) => {
  let km = 0

  return segments.map((segment) => {
    km += segment.km
    const flight = travelTime(distanceResult(km, undefined, positions), cruise)
    const { startSeconds, endSeconds, slack } = segment
    const at = (seconds) => (seconds === null ? lacks(RULE.ELAPSED, blind.reason) : combine({ rule: RULE.ELAPSED, parts: { flight }, compute: () => seconds / SECONDS_PER_DAY, assumptions: waitNote(slack) }))

    return segment.kind === 'stop' ? { ...segment, arrival: at(startSeconds), departure: at(endSeconds) } : { ...segment, arrival: at(endSeconds) }
  })
}

// The parts of the time a route takes, in days: under way, the transfer of fuel and supplies, waiting at a jump point or at a stop, and recovery at a stop. `total` is their sum at the longest waits, `shortest` at the shortest, and `nominal` the distance at the cruise speed.
const timesOf = ({ segments, blind, shortest }, { positions, cruise }) => {
  const nominal = withoutWaits(travelTime(distanceResult(segments.reduce((total, { km }) => total + km, 0), undefined, positions), cruise), [])
  const part = (read) => (blind ? lacks(RULE.ELAPSED, blind.reason) : combine({ rule: RULE.ELAPSED, parts: { nominal }, compute: () => read() / SECONDS_PER_DAY }))
  const sum = (key) => part(() => segments.reduce((total, segment) => total + segment[key], 0))

  return { nominal, sea: sum('sea'), transfer: sum('transfer'), waiting: sum('waiting'), recovery: sum('recovery'), total: part(() => segments[segments.length - 1].endSeconds), shortest: part(() => shortest) }
}

const kmOf = (segments, read) => segments.reduce((total, segment) => total + read(segment), 0)

// The distance and the positions of a route as the mission flies it: { km, positions, age, low, saved }. `segments` are those of its walk, or null for a fleet that cannot be flown. `low` ({ km }) is the distance at the shortest waits where that is another one, and `saved` ({ km, positions }) the route on the saved positions where a place was moved on.
const flownRoute = (route, segments, cruise) => {
  const flight = flightOf({ facts: route.facts, adapters: ADAPTERS, speed: cruise })

  if (!flight || !route.plan || route.status !== 'ok') return { km: route.km, positions: route.positions, age: route.age, low: null, saved: null }
  if (!segments) {
    const positions = unflownPositions(route.positions, flight, ['speed-unknown'])

    return { km: planResults({ ...route.plan, positions }, route.assumptions).km, positions, age: ageResult(positions), low: null, saved: null }
  }

  const rests = segments.some((segment, leg) => segment.positions !== route.segments[leg].positions)

  if (!rests) return { km: route.km, positions: route.positions, age: route.age, low: null, saved: null }
  const positions = summarisePositions(segments.flatMap((segment) => (segment.positions ? segment.positions.records : [])), { merge: true })
  const km = kmOf(segments, (segment) => segment.km)
  const lowest = kmOf(segments, (segment) => (segment.kmLow === undefined ? segment.km : segment.kmLow))

  return { km: planResults({ ...route.plan, km, positions }, route.assumptions).km, positions, age: ageResult(positions), low: lowest === km ? null : { km: lowest }, saved: positions.records.some(isMovedOn) ? { km: route.km, positions: route.positions } : null }
}

const NO_BLINDS = Object.freeze({ fullBlind: null, suppliesBlind: null, clockBlind: null, monthsBlind: null, fuelBound: null, fuelFullBound: null, suppliesBound: null })
// The first moment from which on some ship has no figure of a kind.
const firstLoss = (flows, what) => flows.map(({ lost }) => lost && lost[what]).filter(Boolean).reduce((first, loss) => (!first || loss.seconds < first.seconds ? loss : first), null)
const maskAfter = (mark, halt, route) => (mark && route && comesBefore(halt, mark.seconds) ? null : mark)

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
// - `speed`: { top, cruise, share, limiting }; `mission`: { mode, segments (each with its startSeconds, endSeconds and `arrival` in days), days, destinationDays, km, low, saved, jumps, positions, age, returns } (`flownRoute`).
// - `ships`: one record a ship, every figure a provenance result; `fleet`: the totals of the ships' figures.
// - `limiting` by budget, `checklist` and `verdict` ('met', 'not-met' or 'unknown').
// - `reaches`: { destination, home }, whether the fuel aboard takes every ship there; null when it is not known, or when there is no such place.
// - `stop` and `stopFull`: where the fleet runs dry on the tanks of now and on full ones (`stopOf`), or null. On a route the figures at an arrival after it are unavailable with its `reason`, which is that of `stopFull` while the fuel aboard is not known; `days`, `arrival` and what a budget requires stay those of the planned mission.
export const evaluateDeployment = (basis, { cruise: share = 1, route = null, days = null, returnTo = 'none', limits: chosen = {}, services = null, reserves = null } = {}) => {
  const limits = { ...LIMIT_DEFAULTS, ...chosen }

  if (basis.status !== 'ok') {
    return { status: basis.status, reasons: [basis.problem], notes: basis.notes, speed: null, mission: null, ships: [], fleet: null, limiting: {}, checklist: [], verdict: 'unknown', reaches: { destination: null, home: null }, stop: null, stopFull: null, blind: null, ...NO_BLINDS, modules: null, cycleNote: null }
  }

  const { top, profile } = profileOf(basis, share)
  const exemptStuck = basis.ships.filter((ship) => ship.exemptOverhaul)
  const exemptNames = exemptStuck.map(({ name }) => name)
  const exemptReason = exemptStuck.length ? `${exemptNames.join(', ')} ${exemptStuck.length > 1 ? 'are' : 'is'} exempt from maintenance and already under overhaul, so ${exemptStuck.length > 1 ? 'their' : 'its'} overhaul never ends on its own. Leaving overhaul early holds a ship to almost no speed for a month.` : null
  const sails = profile.status === 'ok' && !exemptStuck.length
  const stops = exemptStuck.length ? [exemptReason] : sails ? [] : basis.motionStop ? [basis.motionStop] : profile.reasons.map(({ text }) => text)
  const cruise = sails ? ofRule({ rule: RULE.CRUISE, value: profile.cruise, inputs: { present: ['the top speed of every ship under its own power', 'the cruise share'] } }) : lacks(RULE.CRUISE, stops)
  const mode = route ? 'route' : days === null ? 'none' : 'duration'
  const missionStop = mode === 'none' ? 'a destination or a duration' : mode === 'route' && route.status !== 'ok' ? route.reason : null
  const burnStop = basis.fuelStop || (sails ? null : stops.join('; '))
  // What stops the fleet hides the fuel of its carried and towed ships too, because nothing in it moves them.
  const start = basis.ships.map((ship, index) => flowOf(ship, profile.participants[index], burnStop, basis.cycle))
  const modules = basis.services ? modulesOf(basis.ships, basis.services, { fleetId: basis.fleet.FleetID, ownModules: basis.ownModules === true }) : { recreation: false, maintenance: false }
  const flights = missionStop ? null : mode === 'duration' ? durationSegments(days, returnTo) : sails ? route.segments : null
  const walk = flights && mode === 'route' ? walkMission(basis, route, profile.participants, { flows: start, cruise: profile.cruise, holdsSpeed: share !== 1, dust: basis.dust, services, reserves, modules }) : null
  const blind = walk ? walk.blind : null
  const flownWay = route ? flownRoute(route, walk && walk.segments, sails ? profile.cruise : null) : null
  let clock = 0
  const planned = walk ? timedSegments(walk, { positions: flownWay.positions, cruise }) : flights && flights.map((segment) => {
    const startSeconds = clock

    clock += segment.seconds

    return { ...segment, km: sails ? segment.seconds * profile.cruise : null, startSeconds, endSeconds: clock, arrival: ofRule({ rule: RULE.DURATION, value: clock / SECONDS_PER_DAY, inputs: { present: ['the duration entered'] } }) }
  })
  const flows = walk ? walk.flows : planned && (modules.recreation !== false || modules.maintenance) ? walkDuration(basis, planned, profile.participants, { flows: start, modules, reserves }) : start
  const none = () => lacks(mode === 'duration' ? RULE.DURATION : 'route.travelTime', missionStop || stops, 'days')
  const destinationLeg = planned && walk ? route.destinationLeg : 0
  const elapsed = planned ? { destination: planned[destinationLeg].arrival, end: planned[planned.length - 1].departure || planned[planned.length - 1].arrival } : { destination: none(), end: none() }
  const cycle = ofRule({ rule: RULE.PASS, value: basis.cycle.seconds / SECONDS_PER_DAY, inputs: { present: ['the construction cycle of the game'] } })
  const cycleDays = Number(cycle.value.toFixed(2))
  const known = blind ? blind.seconds : planned && planned[planned.length - 1].endSeconds
  const stopWith = (stockOf, tank, tanks) => (planned && sails && !basis.fuelStop ? stopOf(basis.ships, profile.participants, { segments: planned, end: known, flows, stockOf, tank, time: blind ? stated(known / SECONDS_PER_DAY, 'the time that is known of the mission', 'days') : elapsed.end, tanks }) : null)
  const stop = stopWith(({ fuel }) => fuel, 'fuel')
  const stopFull = stopWith(({ fuelCapacity }) => fuelCapacity, 'fuelFull', 'even with full tanks, ')
  // A duration says how long the fleet is away. It covers no distance once it is dry.
  const segments = stop && mode === 'duration' ? planned.map((segment) => ({ ...segment, km: Math.min(Math.max(stop.seconds - segment.startSeconds, 0), segment.seconds) * profile.cruise })) : planned
  const covered = segments && sails ? segments.reduce((total, segment) => total + segment.km, 0) : null
  const unstated = basis.ships.some(({ fuel }, index) => profile.participants[index].burn > 0 && !isAvailable(fuel))
  // A ship whose fuel is not known gets no further than its full tanks take it.
  const returns = Boolean(segments) && (walk ? route.returns : segments.length > 1)
  const effectiveStop = stop || (mode === 'route' && unstated ? stopFull : null)
  const routeMode = mode === 'route'
  const effectiveBlind = maskAfter(blind, effectiveStop, routeMode)
  const voyage = { segments, destinationLeg, returns, blind: effectiveBlind, fullBlind: maskAfter(blind, stopFull, routeMode), walkBlind: blind, fuelBound: maskAfter(walk && walk.fuelBound, effectiveStop, routeMode), fuelFullBound: maskAfter(walk && walk.fuelFullBound, stopFull, routeMode), suppliesBound: maskAfter(walk && walk.suppliesBound, effectiveStop, routeMode), route: routeMode, stop: effectiveStop, stopFull }

  if (routeMode && effectiveStop) {
    for (const { lost } of flows) {
      if (lost) for (const key of LOSSES) lost[key] = maskAfter(lost[key], effectiveStop, routeMode)
    }
  }
  if (segments) embark(basis, flows, segments, routeMode && effectiveStop ? Math.min(known, effectiveStop.seconds) : known, modules.recreation)
  const ships = basis.ships.map((ship, index) => evaluateShip(ship, profile.participants[index], flows[index], { limits, elapsed, voyage, cruise, burnStop, cycle }))
  const limiting = Object.fromEntries(BUDGETS.map((budget) => [budget.key, limitOf(ships, budget)]))
  const checklist = BUDGETS.filter(({ yardstick }) => !yardstick).map((budget) => checkOf(ships, budget, limiting[budget.key]))
  const counted = checklist.filter(({ hypothetical }) => !hypothetical).map(({ status }) => status)
  const total = (read, id, units) => sumResults({ rule: id, units, results: ships.map(read) })
  // A ship gets there while its fuel lasts, whatever reserve is asked for.
  const reached = (seconds) => (ships.some(({ flow }) => flow.burnHour === null || (flow.burnHour > 0 && flow.fuel === null)) ? null : comesBefore(stop, seconds) ? false : seconds === null || ships.some(({ fuel }) => fuel.doubtAt !== null && !within(seconds, fuel.doubtAt)) ? null : true)
  // What the destination gives by itself, whether or not the fleet stays there.
  const there = walk && services ? placeGives(segments[destinationLeg].to, basis.ships.map(({ key, name, row, maintenance }, index) => ({ key, name, row, maintenance, flow: flows[index], state: { supplies: null, age: null } })), servingOf(basis, { services, reserves }, modules)) : null
  const unread = { gives: null, reason: 'what the destination gives is not read' }
  const visited = walk ? segments.filter(({ kind }) => kind === 'stop') : []
  const notes = exemptStuck.length ? [...basis.notes, ...profile.notes.filter(({ code, text }) => !(code === 'maintenance' && exemptNames.some((name) => text.startsWith(`${name} `)))).map(({ text }) => text)] : [...basis.notes, ...profile.notes.map(({ text }) => text)]

  return {
    status: exemptStuck.length ? 'immobile' : !sails ? profile.status : mode === 'none' ? 'incomplete' : missionStop ? route.status : 'ok',
    reasons: [...stops, ...(missionStop && mode === 'route' ? [missionStop] : [])],
    notes,
    limits,
    cycle,
    speed: { top: top.effectiveMax, cruise, share: sails ? profile.cruise / top.cruise : null, limiting: top.limiting ? { key: top.limiting.ship.ShipID, name: top.limiting.name } : null },
    mission: { mode, segments: walk ? segments.map((segment, leg) => (segment.kind === 'stop' ? { ...segment, limiting: limitingAfter(ships, visited.indexOf(segment)), reached: comesBefore(voyage.stop, segment.startSeconds) ? false : segment.startSeconds === null ? null : true, leg } : segment)) : segments, destinationLeg, destinationLeave: walk ? (there ? there.leave : unread) : null, destinationUpkeep: walk ? (there ? there.upkeep : unread) : null, time: walk ? timesOf(walk, { positions: flownWay.positions, cruise }) : null, days: elapsed.end, destinationDays: elapsed.destination, returns, km: route ? flownWay.km : covered === null ? null : distanceResult(covered), low: route ? flownWay.low : null, saved: route ? flownWay.saved : null, jumps: route ? route.jumps : null, positions: route ? flownWay.positions : null, age: route ? flownWay.age : null },
    ships,
    fleet: {
      fuel: { now: total(({ fuel }) => fuel.now, RULE.FUEL), capacity: total(({ fuel }) => fuel.capacity, RULE.FUEL), burn: total(({ fuel }) => fuel.burn, RULE.BURN), used: total(({ fuel }) => fuel.used, RULE.FUEL_NEED), received: walk ? total(({ fuel }) => fuel.received, RULE.RECEIVED) : null, destination: total(({ fuel }) => fuel.destination, RULE.FUEL), home: returns ? total(({ fuel }) => fuel.home, RULE.FUEL) : null, end: total(({ fuel }) => fuel.end, RULE.FUEL), full: { destination: total(({ fuel }) => fuel.full.destination, RULE.FUEL), home: returns ? total(({ fuel }) => fuel.full.home, RULE.FUEL) : null, end: total(({ fuel }) => fuel.full.end, RULE.FUEL) } },
      supplies: { now: total(({ supplies }) => supplies.now, RULE.SUPPLIES), capacity: total(({ supplies }) => supplies.capacity, RULE.SUPPLIES), use: total(({ supplies }) => supplies.use, RULE.SUPPLY_USE), received: walk ? total(({ supplies }) => supplies.received, RULE.SUPPLIED) : null, end: total(({ supplies }) => supplies.end, RULE.SUPPLIES) },
    },
    limiting,
    checklist,
    verdict: !sails ? 'unknown' : counted.includes('not-met') ? 'not-met' : !segments || effectiveBlind || counted.includes('unknown') ? 'unknown' : 'met',
    reaches: { destination: segments ? reached(segments[destinationLeg].endSeconds) : null, home: returns ? reached(segments[segments.length - 1].endSeconds) : null },
    stop,
    stopFull,
    blind: effectiveBlind,
    fullBlind: voyage.fullBlind,
    suppliesBlind: firstLoss(flows, 'supplies'),
    clockBlind: firstLoss(flows, 'clock'),
    monthsBlind: firstLoss(flows, 'months'),
    fuelBound: voyage.fuelBound,
    fuelFullBound: voyage.fuelFullBound,
    suppliesBound: voyage.suppliesBound,
    modules,
    cycleNote: flows.some(({ hangar, pieces = [] }) => hangar || pieces.some(({ stay }) => stay && (stay.ages || stay.months || stay.used))) ? `worked out for the shortest construction cycle in this game (${cycleDays} ${cycleDays === 1 ? 'day' : 'days'})` : null,
    voyage,
  }
}

// ---- The charts --------------------------------------------------------------------------------------------------------

const TOTALS = Object.freeze(['fuel', 'fuelFull', 'supplies'])
const TRACKS = Object.freeze([...TOTALS, 'clock', 'months', 'share'])

// The moments a line can bend at within a segment.
const bendsOf = ({ kind, endSeconds, startSeconds, turns = [], moves }) => [endSeconds, ...(kind === 'stop' && startSeconds !== null ? [startSeconds, ...turns.map((turn) => startSeconds + turn)] : moves ? moves.flatMap((move) => [move.startSeconds, move.endSeconds]) : [])].filter((seconds) => seconds !== null && Number.isFinite(seconds))

// The points to chart an evaluation by, or null while the mission has no time: { days, marks, fleet, ships }. `days` are the times, evenly spread with the ends of the segments and every moment a drawn ship runs out of a budget added, so a line bends where it should. `marks` are { key, days } for the destination, the way home, `visit` for each stop the fleet gets to (with its `leg`), `blind` where nothing more is known of the mission and the lines end, `stop` where the fleet runs dry, and the end of each limiting budget inside the mission. A moment the fleet does not get to has none, and on a route the tracks are null after the stop. `fleet` has the totals of fuel, full-tank fuel and supplies, `ships` one list a track (L, L, MSP, years, months and share) for the ships in `keys`, or for the limiting ships when it is null. A point that is not known is null.
export const deploymentSeries = (evaluation, { keys = null, points = SERIES_POINTS, extraTimes = [] } = {}) => {
  const { mission, ships, limiting, stop, stopFull, voyage, blind, fullBlind } = evaluation

  if (!mission || !mission.segments) {
    return null
  }

  const { segments } = mission
  const end = voyage.walkBlind ? voyage.walkBlind.seconds : segments[segments.length - 1].endSeconds

  if (voyage.walkBlind && !(end > 0)) return null
  const wanted = new Set(keys || BUDGETS.map(({ key }) => limiting[key].ship?.key).filter((key) => key !== undefined))
  const drawn = ships.filter(({ key }) => wanted.has(key))
  const moments = drawn.flatMap(({ budgets }) => Object.values(budgets).filter(({ lasts }) => lasts && isAvailable(lasts)).map(({ lasts }) => lasts.value * SECONDS_PER_DAY)).filter((seconds) => seconds > 0 && seconds < end)
  const halts = [stop, stopFull].filter(Boolean).map(({ seconds }) => seconds)
  const extras = extraTimes.filter((seconds) => Number.isFinite(seconds) && seconds > 0 && seconds < end)
  const times = [...new Set([...Array.from({ length: points + 1 }, (_empty, index) => end * index / points), ...segments.flatMap(bendsOf), ...moments, ...halts, ...extras])].sort((a, b) => a - b)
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
  const arrivals = [{ key: 'destination', seconds: segments[mission.destinationLeg].endSeconds }, ...(mission.returns ? [{ key: 'home', seconds: segments[segments.length - 1].endSeconds }] : [])].filter(({ seconds }) => seconds !== null).filter(({ seconds }) => !comesBefore(voyage.stop, seconds) || (!voyage.route && !mission.returns))
  const visits = segments.map(({ kind, startSeconds }, leg) => ({ key: 'visit', kind, seconds: startSeconds, leg })).filter(({ kind, seconds }) => kind === 'stop' && seconds !== null && !comesBefore(voyage.stop, seconds))
  // Without a reserve the first ship reaches its limit where the fleet runs dry, which has its own mark.
  const happens = ({ key, seconds }) => seconds < end && !(voyage.route && comesBefore(key === 'fuelFull' ? stopFull : voyage.stop, seconds)) && !(key === 'fuel' && stop && within(stop.seconds, seconds))
  const limits = BUDGETS.filter(({ key }) => limiting[key].lasts).map(({ key }) => ({ key, seconds: limiting[key].lasts.value * SECONDS_PER_DAY })).filter(happens)

  return {
    days: times.map((seconds) => seconds / SECONDS_PER_DAY),
    marks: [...arrivals, ...visits, ...(blind || fullBlind ? [{ key: blind ? 'blind' : 'fullBlind', seconds: end }] : []), ...(stop ? [{ key: 'stop', seconds: stop.seconds }] : []), ...limits].map(({ key, seconds, leg }) => ({ key, days: seconds / SECONDS_PER_DAY, ...(leg === undefined ? {} : { leg }) })),
    fleet: totals,
    ships: drawn.map((ship) => ({ key: ship.key, name: ship.name, ...linesOf(ship) })),
  }
}
