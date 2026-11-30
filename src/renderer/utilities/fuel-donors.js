// The donor side of the fuel service: what a tanker or harvester ship holds, what its class keeps back, what the player keeps back, and whether it may give the rest to a recipient, with the first gate that stops it named. Stored fuel is inventory and never changes with permission: a ship whose transfer system is damaged, whose class has none or whose recipient is too large keeps every litre aboard and only loses the permission. The rules and what the saves hold: docs/plans/backlog/evidence/AE-083-01.md (sections 2.3, 2.4, 5, 6 and 8) and docs/plans/backlog/evidence/AE-100-01.md.

import { columnTotal } from './logistics'
import { UNKNOWN_TEXT } from './math'
import { columnsOf } from './mine-bootstrap-data'
import { UNVERIFIED_SAVE, ofRule, registerRule, ruleSupports, unavailable } from './provenance'

// DIM_ComponentType: Transfer - Fuel, Harvester and Fuel Storage.
const TRANSFER_FUEL = 61
const HARVESTER = 32
const FUEL_STORAGE = 3
// A class rate below this serves only recipients up to the size below (hull spaces, inclusive).
export const LOW_RATE_LPH = 20000
export const LOW_RATE_RECIPIENT_HS = 20

const FUEL_SERVICE_VERSIONS = ['3.3.x']
registerRule({
  id: 'fuelService.stored',
  versions: FUEL_SERVICE_VERSIONS,
  units: 'L',
  verification: 'confirmed',
  structure: ['FCT_Ship.Fuel', 'FCT_ShipClass.FuelCapacity'],
  note: 'The fuel aboard now, as stored. It is inventory: a ship that cannot serve a recipient keeps every litre, and the figure never changes with permission.',
})

registerRule({
  id: 'fuelService.gameMinimum',
  versions: FUEL_SERVICE_VERSIONS,
  units: 'L',
  verification: 'confirmed',
  structure: ['FCT_ShipClass.MinimumFuel'],
  note: 'The class minimum fuel: the litres a donor keeps and never gives away. A stored class value kept apart from the player reserve.',
})

registerRule({
  id: 'fuelService.playerReserve',
  versions: FUEL_SERVICE_VERSIONS,
  units: 'L',
  verification: 'confirmed',
  structure: ['the scenario records of kind resource.reserve'],
  note: 'A level recorded locally to keep aboard a ship or ship class, with ship records overriding class records. It lowers transferable surplus without modifying stored fuel, class minimum, or game permission.',
})

registerRule({
  id: 'fuelService.eligibleSurplus',
  versions: FUEL_SERVICE_VERSIONS,
  units: 'L',
  verification: 'estimated',
  structure: ['FCT_Ship.Fuel', 'FCT_ShipClass.FuelTanker, MinimumFuel, RefuellingRate', 'FCT_ClassComponent', 'FCT_ShipDesignComponents.ComponentTypeID', 'FCT_DamagedComponent'],
  note: 'Whole litres aboard above the larger of the class minimum and local reserve when all donor checks pass, zero when blocked, or unavailable when a check cannot be decided.',
  assumptions: ['the rate is the class\'s nominal rate, however many transfer systems are undamaged', 'the ship refuel setting is left out: it governs only the automatic transfer within a fleet, not the ordered transfers this surplus serves'],
})

registerRule({
  id: 'fuelService.donor',
  versions: FUEL_SERVICE_VERSIONS,
  units: '',
  verification: 'estimated',
  structure: ['FCT_ShipClass.FuelTanker, MinimumFuel, RefuellingRate', 'FCT_ClassComponent', 'FCT_ShipDesignComponents.ComponentTypeID', 'FCT_DamagedComponent'],
  note: 'Determines whether a ship may serve fuel to a recipient (allowed, blocked, or unknown). A failing check blocks the ship even when another check cannot be decided.',
  assumptions: ['the class rate is the nominal rate of one undamaged system, not scaled by remaining undamaged systems'],
})

registerRule({
  id: 'fuelService.harvesterDrain',
  versions: FUEL_SERVICE_VERSIONS,
  units: '',
  verification: 'confirmed',
  structure: ['FCT_ShipClass.FuelTanker, RefuellingRate, MinimumFuel, Size, FuelCapacity', 'FCT_ClassComponent, FCT_ShipDesignComponents.ComponentTypeID and FCT_DamagedComponent (the Transfer - Fuel systems and the undamaged fuel tanks)', 'FCT_Ship.RefuelStatus, SubFleetID, FleetID, Fuel', 'FCT_MoveOrders.FleetID', 'FCT_FleetStandingOrder.FleetID', 'FCT_FleetConditionalOrder.FleetID', 'FCT_Game.MinConstructionPeriod'],
  note: 'Whether the game empties a harvester\'s tanks by itself between harvests. Every sub-pulse, a fleet with no queued orders passes fuel from each ship of a tanker class that holds a refuel status, an undamaged Transfer - Fuel system and a rate above 0, keeping its class minimum, to the ships its status serves in that fleet: Fleet serves the ships of classes that are not tankers, Subfleet those of them in its own subfleet, Fleet Tankers the other tanker ships; each recipient needs undamaged tanks, and a class rate under 20,000 LPH serves recipients of 20 HS or less only. No transfer runs when every ship of the fleet is a tanker with a refuel status. A fleet with standing or conditional orders can queue moves later, which stop the transfer while they are queued, so its drain is not known. Harvesting lands once per construction cycle, into the room the ship has then, so a drained harvester works at its full rate until the tanks it feeds are full.',
  assumptions: ['The fleet keeps its ships and refuel statuses over the horizon, and with no standing or conditional order its order list stays empty', 'A harvester that takes the fuel adds no room to the fleet\'s tanks: its room fills with its own harvest'],
})

export const GATES = Object.freeze(['designation', 'system', 'rate', 'litres', 'recipient'])

// What each reason says, by its code. A gate that fails or cannot be decided gives one of these.
export const REASONS = Object.freeze({
  'not-designated': 'Not designated as a tanker',
  'designation-unknown': 'Whether the class is a tanker is not in the save',
  'no-system': 'The class has no Transfer - Fuel system',
  'system-unknown': 'The class\'s Transfer - Fuel systems are not in the save',
  'system-damaged': 'Every Transfer - Fuel system is damaged',
  'damage-unknown': 'A damaged Transfer - Fuel system has no count in the save',
  'no-rate': 'The class refuelling rate is 0',
  'rate-unknown': 'The class refuelling rate is not in the save',
  'no-surplus': 'No fuel above the class minimum',
  'fuel-unknown': 'The fuel aboard or the class minimum is not in the save',
  'recipient-too-large': 'A rate under 20,000 LPH serves recipients of 20 HS or less only',
  'recipient-unknown': 'The recipient\'s size is not in the save',
})

export const PERMISSION_TEXT = Object.freeze({ allowed: 'Can serve', blocked: 'Cannot serve', unknown: 'Not known' })

const isNumber = (value) => typeof value === 'number' && Number.isFinite(value)

const pass = (gate) => ({ gate, status: 'pass', reason: null })
const fail = (gate, reason) => ({ gate, status: 'fail', reason })
const unknown = (gate, reason) => ({ gate, status: 'unknown', reason })

// Whether a class rate is one that serves small recipients only: positive and under the threshold.
export const isLowRate = (rate) => isNumber(rate) && rate > 0 && rate < LOW_RATE_LPH

// The gates in the order the game tests them. `ship`: { FuelTanker, TransferSystems (the class's Transfer - Fuel systems, null when unknown), UndamagedTransfer (the ones this ship has left, null when a damaged row has no count), RefuellingRate, Fuel, MinimumFuel }. `recipient`: undefined when no recipient is asked about, else { size } in hull spaces (null when not known).
const gatesOf = (ship, recipient) => {
  const designated = ship.FuelTanker === null || ship.FuelTanker === undefined ? null : Number(ship.FuelTanker) !== 0
  const abovesMinimum = isNumber(ship.Fuel) && isNumber(ship.MinimumFuel) ? Math.floor(ship.Fuel) - ship.MinimumFuel > 0 : null

  return [
    designated === null ? unknown('designation', 'designation-unknown') : designated ? pass('designation') : fail('designation', 'not-designated'),
    !isNumber(ship.TransferSystems) ? unknown('system', 'system-unknown') : ship.TransferSystems <= 0 ? fail('system', 'no-system') : !isNumber(ship.UndamagedTransfer) ? unknown('system', 'damage-unknown') : ship.UndamagedTransfer <= 0 ? fail('system', 'system-damaged') : pass('system'),
    !isNumber(ship.RefuellingRate) ? unknown('rate', 'rate-unknown') : ship.RefuellingRate <= 0 ? fail('rate', 'no-rate') : pass('rate'),
    abovesMinimum === null ? unknown('litres', 'fuel-unknown') : abovesMinimum ? pass('litres') : fail('litres', 'no-surplus'),
    recipient === undefined || !isNumber(ship.RefuellingRate) || !isLowRate(ship.RefuellingRate) ? pass('recipient') : !isNumber(recipient.size) ? unknown('recipient', 'recipient-unknown') : recipient.size > LOW_RATE_RECIPIENT_HS ? fail('recipient', 'recipient-too-large') : pass('recipient'),
  ]
}

// FCT_Ship.RefuelStatus: None, Fleet, Subfleet and Fleet Tankers. What a tanker with each status passes its fuel to inside its own fleet.
export const REFUEL_STATUS = Object.freeze({ none: 0, fleet: 1, subfleet: 2, tankers: 3 })

// The gates of the automatic transfer, in the order they are listed: the donor's own three (from `gatesOf`), its refuel status, the fleet's queued orders, its standing and conditional orders, a ship of the fleet that is not a tanker with a status, a recipient the status serves, and the class minimum and the construction cycle the figure needs.
export const DRAIN_GATES = Object.freeze(['designation', 'system', 'rate', 'status', 'orders', 'standing', 'fleet', 'recipient', 'limits'])
const DONOR_DRAIN_GATES = DRAIN_GATES.slice(0, 3)

// What each reason of the automatic transfer says, beside the donor reasons of `REASONS`.
export const DRAIN_REASONS = Object.freeze({
  'no-status': 'Its refuel status is None',
  'status-unknown': 'The refuel status is not in the save',
  'status-unmapped': 'The refuel status is not one the game\'s rules name',
  orders: 'The fleet has queued orders',
  'orders-unknown': 'The fleet\'s orders are not in the save',
  'standing-orders': 'The fleet has standing or conditional orders, which can queue moves that stop the transfer',
  'standing-unknown': 'The fleet\'s standing or conditional orders are not in the save',
  'only-tankers': 'Every ship of the fleet is a tanker with a refuel status',
  'fleet-unknown': 'Whether the fleet\'s ships are tankers with a refuel status is not in the save',
  'no-recipient': 'No ship of the fleet takes fuel under its refuel status',
  'recipient-unknown': 'A ship the refuel status may serve has a designation, subfleet, size or tank level the save does not give',
  'limits-unknown': 'The class minimum fuel or the construction cycle is not in the save',
})

export const DRAIN_TEXT = Object.freeze({ drained: 'Drained', not: 'Not drained', unknown: 'Not known' })

const designatedTanker = (ship) => (ship.FuelTanker === null || ship.FuelTanker === undefined ? null : Number(ship.FuelTanker) !== 0)

// Whether a ship of the fleet gives by itself: a tanker with a refuel status. Null when the save does not say.
export const holdsStatus = (ship) => {
  const tanker = designatedTanker(ship)

  return tanker === false || ship.RefuelStatus === REFUEL_STATUS.none ? false : tanker === null || !isNumber(ship.RefuelStatus) ? null : true
}

// Three-valued and: false when any part is false, null when any is not known, else true.
const allOf = (parts) => (parts.includes(false) ? false : parts.includes(null) ? null : true)

// Whether `donor`, with refuel status `status`, passes fuel to `ship` of its fleet: the class the status serves, undamaged tanks, and the 20 HS limit of a low rate. Null when the save does not say.
export const takesFrom = (donor, status, ship) => {
  const tanker = designatedTanker(ship)
  const sameSubfleet = isNumber(donor.SubFleetID) && isNumber(ship.SubFleetID) ? donor.SubFleetID === ship.SubFleetID : null
  const kind = status === REFUEL_STATUS.tankers ? tanker : tanker === null ? null : status === REFUEL_STATUS.subfleet ? allOf([!tanker, sameSubfleet]) : !tanker
  const tanks = isNumber(ship.FuelCapacity) ? ship.FuelCapacity > 0 : null
  const size = !isLowRate(donor.RefuellingRate) ? true : isNumber(ship.Size) ? ship.Size <= LOW_RATE_RECIPIENT_HS : null

  return allOf([kind, tanks, size])
}

const roomOf = (ship) => (isNumber(ship.FuelCapacity) && isNumber(ship.Fuel) ? Math.max(0, ship.FuelCapacity - ship.Fuel) : null)

// Whether the game empties one harvester's tanks by itself between harvests, and into what. `ship` and `fleet` (every ship of its fleet, itself included) are rows of `loadHarvesterFleets`; `version` the save's formula version.
// The result: `state` ('drained', 'not' or 'unknown'), `gate` and `reason` (the first gate that fails, or for an unknown state the first that cannot be decided, else null; the reason's words are in REASONS or DRAIN_REASONS), `gates`, `recipients` (the ships the status serves: { ShipID, ShipName, room, harvester }), `pool` (the free room of the recipients that are not harvesters, null unless drained), the class `rate` (L/h) and `minimum`, `cycleSeconds` (the construction cycle) and `result` (the state as a provenance result). A failing gate wins over one that cannot be decided.
export const harvesterDrain = (ship, fleet, version = null) => {
  const status = isNumber(ship.RefuelStatus) ? ship.RefuelStatus : null
  const mapped = Object.values(REFUEL_STATUS).includes(status)
  const statusGate = status === null ? unknown('status', 'status-unknown') : status === REFUEL_STATUS.none ? fail('status', 'no-status') : mapped ? pass('status') : unknown('status', 'status-unmapped')
  const ordersGate = !isNumber(ship.Orders) ? unknown('orders', 'orders-unknown') : ship.Orders > 0 ? fail('orders', 'orders') : pass('orders')
  const standingGate = !isNumber(ship.StandingOrders) || !isNumber(ship.ConditionalOrders) ? unknown('standing', 'standing-unknown') : ship.StandingOrders + ship.ConditionalOrders > 0 ? unknown('standing', 'standing-orders') : pass('standing')
  const holders = fleet.map(holdsStatus)
  const fleetGate = holders.includes(false) ? pass('fleet') : holders.includes(null) ? unknown('fleet', 'fleet-unknown') : fail('fleet', 'only-tankers')
  const served = statusGate.status === 'pass' ? fleet.filter((other) => other.ShipID !== ship.ShipID).map((other) => ({ other, takes: takesFrom(ship, status, other) })) : []
  const recipients = served.filter(({ takes }) => takes === true).map(({ other }) => ({ ShipID: other.ShipID, ShipName: other.ShipName, room: roomOf(other), harvester: other.Harvester === 1 }))
  const undecided = served.some(({ takes }) => takes === null) || recipients.some((recipient) => recipient.room === null)
  const recipientGate = statusGate.status !== 'pass' ? [] : [undecided ? unknown('recipient', 'recipient-unknown') : recipients.length ? pass('recipient') : fail('recipient', 'no-recipient')]
  const limitsGate = isNumber(ship.MinimumFuel) && isNumber(ship.CycleSeconds) && ship.CycleSeconds > 0 ? pass('limits') : unknown('limits', 'limits-unknown')
  const gates = [...gatesOf(ship).filter(({ gate }) => DONOR_DRAIN_GATES.includes(gate)), statusGate, ordersGate, standingGate, fleetGate, ...recipientGate, limitsGate]
  const failed = gates.find((gate) => gate.status === 'fail')
  const undecidedGate = gates.find((gate) => gate.status === 'unknown')
  const state = failed ? 'not' : undecidedGate ? 'unknown' : 'drained'
  const decisive = failed || undecidedGate || null
  const assumptions = ruleSupports('fuelService.harvesterDrain', version) === true ? [] : [UNVERIFIED_SAVE]
  const words = decisive ? REASONS[decisive.reason] || DRAIN_REASONS[decisive.reason] : null
  const present = ['the designation', 'the transfer systems', 'the class rate', 'the refuel status', 'the fleet\'s orders', 'the fleet\'s ships']

  return {
    state,
    gate: decisive ? decisive.gate : null,
    reason: decisive ? decisive.reason : null,
    gates,
    recipients,
    pool: state === 'drained' ? recipients.filter((recipient) => !recipient.harvester).reduce((sum, recipient) => sum + recipient.room, 0) : null,
    rate: isNumber(ship.RefuellingRate) ? ship.RefuellingRate : null,
    minimum: isNumber(ship.MinimumFuel) ? ship.MinimumFuel : null,
    cycleSeconds: isNumber(ship.CycleSeconds) ? ship.CycleSeconds : null,
    FleetID: ship.FleetID,
    FleetName: ship.FleetName,
    result: state === 'unknown' ? unavailable({ rule: 'fuelService.harvesterDrain', missing: [words], present, assumptions }) : ofRule({ rule: 'fuelService.harvesterDrain', value: state, inputs: { present }, assumptions }),
  }
}

// The drain of every harvester among the rows of `loadHarvesterFleets`, by its ShipID.
export const harvesterDrains = (ships, { version = null } = {}) => {
  const fleets = new Map()

  ships.forEach((ship) => fleets.set(ship.FleetID, [...(fleets.get(ship.FleetID) || []), ship]))

  return new Map(ships.filter((ship) => ship.Harvester === 1).map((ship) => [ship.ShipID, harvesterDrain(ship, fleets.get(ship.FleetID), version)]))
}

// The words a screen shows for a drain: its state, why it is not drained or not known (null when drained), and the ships it empties into.
export const drainTexts = (drain) => ({
  state: DRAIN_TEXT[drain.state],
  reason: drain.reason ? REASONS[drain.reason] || DRAIN_REASONS[drain.reason] : null,
  into: drain.state === 'drained' ? drain.recipients.map((recipient) => recipient.ShipName) : [],
})

// The donor side of one fuel service. `ship` is a row of `loadFuelDonors` (or the same fields); `recipient` is { size } of the recipient in hull spaces, left out when the result is for the donor alone; `playerReserve` the litres the player keeps aboard (a number of 0 or more, null when none is set); `version` the save's formula version (`loadFormulaVersion`, null when not stated).
// The result: `permission` ('allowed', 'blocked' or 'unknown'), `gate` (the first gate that fails, or for an unknown permission the first that cannot be decided, else null), `reason` (its code in REASONS, else null), `gates` (every gate with its status), the four figures (`stored`, `minimum`, `playerReserve`, `eligibleSurplus`) and `aboveFloors` (the whole litres above the larger of the minimum and the reserve, whatever the permission), `heldByReserve` (what the player's reserve holds back above the class minimum), `recipientLimit` (the largest recipient in hull spaces a low-rate class serves, null otherwise) and `results` (the figures as provenance results). `eligibleSurplus` is `aboveFloors` when allowed, 0 when blocked and null when unknown. The stored fuel is never changed by any gate.
export const fuelDonor = (ship, { recipient, playerReserve = null, reserveRead = true, version = null } = {}) => {
  const gates = gatesOf(ship, recipient)
  const failed = gates.find((gate) => gate.status === 'fail')
  const undecided = gates.find((gate) => gate.status === 'unknown')
  const permission = failed ? 'blocked' : undecided ? 'unknown' : 'allowed'
  const decisive = failed || undecided || null
  const stored = isNumber(ship.Fuel) ? ship.Fuel : null
  const minimum = isNumber(ship.MinimumFuel) ? ship.MinimumFuel : null
  const unread = reserveRead === false
  const reserve = !unread && isNumber(playerReserve) && playerReserve >= 0 ? playerReserve : null
  const supported = ruleSupports('fuelService.eligibleSurplus', version) === true
  const assumptions = supported ? [] : [UNVERIFIED_SAVE]
  const gameAvailable = stored === null || minimum === null ? null : Math.max(0, Math.floor(stored) - minimum)
  const aboveFloors = gameAvailable === null || unread ? null : Math.max(0, Math.floor(stored) - Math.max(minimum, reserve === null ? 0 : reserve))
  const heldByReserve = gameAvailable === null || unread ? null : gameAvailable - aboveFloors
  const eligibleSurplus = permission === 'allowed' ? aboveFloors : permission === 'blocked' ? 0 : null
  const results = {
    stored: stored === null ? unavailable({ rule: 'fuelService.stored', missing: ['the fuel aboard'] }) : ofRule({ rule: 'fuelService.stored', value: stored, inputs: { present: ['the fuel aboard'] } }),
    minimum: minimum === null ? unavailable({ rule: 'fuelService.gameMinimum', missing: ['the class minimum fuel'] }) : ofRule({ rule: 'fuelService.gameMinimum', value: minimum, inputs: { present: ['the class minimum fuel'] } }),
    playerReserve: reserve === null ? null : ofRule({ rule: 'fuelService.playerReserve', value: reserve, inputs: { present: ['the player\'s reserve record'] } }),
    eligibleSurplus: eligibleSurplus === null ? unavailable({ rule: 'fuelService.eligibleSurplus', missing: [decisive ? REASONS[decisive.reason] : 'the player\'s reserve record'], present: ['the fuel aboard', 'the class minimum fuel'], assumptions }) : ofRule({ rule: 'fuelService.eligibleSurplus', value: eligibleSurplus, inputs: { present: ['the fuel aboard', 'the class minimum fuel', 'the designation', 'the transfer systems', 'the class rate'] }, assumptions }),
    permission: permission === 'unknown' ? unavailable({ rule: 'fuelService.donor', missing: [REASONS[decisive.reason]], assumptions }) : ofRule({ rule: 'fuelService.donor', value: permission, inputs: { present: ['the designation', 'the transfer systems', 'the class rate', 'the fuel aboard', 'the class minimum fuel'] }, assumptions }),
  }

  return {
    permission,
    gate: decisive ? decisive.gate : null,
    reason: decisive ? decisive.reason : null,
    gates,
    stored,
    minimum,
    playerReserve: reserve,
    reserveRead: !unread,
    aboveFloors,
    heldByReserve,
    eligibleSurplus,
    recipientLimit: isLowRate(ship.RefuellingRate) ? LOW_RATE_RECIPIENT_HS : null,
    results,
  }
}

// The words of a ship's role, a table the screen and the checks read back through. A ship that is a tanker is a service site when its class has no engines: it stays where it is and no range of its own is worked out for it.
export const ROLE_TEXT = Object.freeze({ tanker: 'Tanker', harvester: 'Harvester', neither: 'Not a tanker', site: 'service site' })

const roleParts = (ship) => [ship.FuelTanker ? ROLE_TEXT.tanker : null, ship.Harvester ? ROLE_TEXT.harvester : null].filter(Boolean)

export const roleText = (ship) => {
  const parts = roleParts(ship)
  const base = parts.length ? parts.join(' and ') : ROLE_TEXT.neither

  return ship.EnginePower === 0 ? `${base}, ${ROLE_TEXT.site}` : base
}

// Whether a ship counts among the tankers whose fuel the Fuel stock figure counts as tankers: the class is designated and has tanks.
export const countsAsTanker = (ship) => Boolean(ship.FuelTanker) && ship.FuelCapacity > 0

// Whether a ship belongs in the tanker table: designated a tanker, with a refuelling rate or with a Transfer - Fuel system. A harvester that is none of these is shown with the harvesters only.
export const isServiceShip = (ship) => Boolean(ship.FuelTanker) || ship.RefuellingRate > 0 || ship.TransferSystems > 0

// The ships of `loadFuelDonors` with their donor result: one row per ship, `donor` its `fuelDonor`, `eligibleSurplus` its surplus as a top-level value for a table sort (null when not known), `role` its words, `counted` whether its fuel is in the tanker total, and `site` for an engine-less provider. `reserveOf(ship)` is the player's reserve for it in litres, null when none is set. `totals`: the stored fuel of the counted ships (a `columnTotal` of the same rule the Fuel stock figure sums by, so the two are one number), the counted ships with no fuel aboard, the surplus that can be served and the permissions among them.
export const tankerReport = (ships, { version = null, reserveOf = () => null, reserveRead = true } = {}) => {
  const rows = ships.map((ship) => {
    const donor = fuelDonor(ship, { playerReserve: reserveOf(ship), reserveRead, version })

    return { ...ship, donor, eligibleSurplus: donor.eligibleSurplus, role: roleText(ship), counted: countsAsTanker(ship), listed: isServiceShip(ship), site: ship.EnginePower === 0 }
  })
  const counted = rows.filter((row) => row.counted)
  const stored = columnTotal('logistics.fuelStock', counted, 'Fuel', 'the fuel aboard', ['tanker', 'tankers'])
  const known = counted.filter((row) => row.donor.eligibleSurplus !== null)
  const permissions = { allowed: 0, blocked: 0, unknown: 0 }

  counted.forEach((row) => permissions[row.donor.permission]++)

  return {
    rows,
    totals: {
      ships: counted.length,
      stored,
      empty: counted.filter((row) => row.Fuel === 0).length,
      eligible: known.length && reserveRead !== false ? known.reduce((sum, row) => sum + row.donor.eligibleSurplus, 0) : null,
      eligibleUnknown: counted.length - known.length,
      permissions,
    },
  }
}

// The component rows of a class that are of `type`, as a SQL fragment over FCT_ShipClass.
const componentRows = (type) => `from FCT_ClassComponent inner join FCT_ShipDesignComponents on FCT_ShipDesignComponents.SDComponentID = FCT_ClassComponent.ComponentID where FCT_ClassComponent.ClassID = FCT_ShipClass.ShipClassID and FCT_ShipDesignComponents.ComponentTypeID = ${type}`
const TRANSFER_ROWS = componentRows(TRANSFER_FUEL)
// The damage rows of the ship's component: the pattern of the engines of utilities/fleet-profile.js (a ship with no damage row has every system; a damaged row with no number leaves the count unknown).
const DAMAGE_ROWS = 'from FCT_DamagedComponent where FCT_DamagedComponent.ShipID = FCT_Ship.ShipID and FCT_DamagedComponent.GameID = FCT_Ship.GameID and FCT_DamagedComponent.ComponentID = FCT_ClassComponent.ComponentID'
// The Transfer - Fuel systems of the class, and those this ship has left: null where a mounted count, or a damaged row's number, is not stored.
const TRANSFER_SYSTEMS_SQL = `case when exists (select 1 ${TRANSFER_ROWS} and FCT_ClassComponent.NumComponent is null) then null else coalesce((select sum(FCT_ClassComponent.NumComponent) ${TRANSFER_ROWS}), 0) end`
const UNDAMAGED_TRANSFER_SQL = `case when exists (select 1 ${TRANSFER_ROWS} and (FCT_ClassComponent.NumComponent is null or exists (select 1 ${DAMAGE_ROWS} and FCT_DamagedComponent.Number is null))) then null else coalesce((select sum(max(FCT_ClassComponent.NumComponent - coalesce((select FCT_DamagedComponent.Number ${DAMAGE_ROWS}), 0), 0)) ${TRANSFER_ROWS}), 0) end`
// The columns of FCT_ShipClass the read takes by name: a column the save lacks reads as null (not known), never as 0.
const CLASS_COLUMNS = ['FuelCapacity', 'FuelTanker', 'MinimumFuel', 'RefuellingRate', 'EnginePower', 'Harvesters', 'Size']

// The race's ships that can serve, have fuel to offer or harvest: every ship of a class that is designated a tanker, has a refuelling rate, mounts a Transfer - Fuel system or harvests, whatever its tanks (a harvester with no tanks still has its fuel aboard and its reason), with the class's rate, minimum and designation, the systems it has and the ones it has left after damage, and the stored fuel. Whether a ship counts in the tanker total is `countsAsTanker`, not this read. One row per ship, the race's own ships only (never a shipping line's). A column the save lacks reads as null.
export const loadFuelDonors = async (database, { GameID, RaceID }) => {
  const [shipColumns, classColumns] = await Promise.all([columnsOf(database, 'FCT_Ship'), columnsOf(database, 'FCT_ShipClass')])
  const hasClass = (name) => classColumns.size === 0 || classColumns.has(name)
  const ofClass = (name) => (hasClass(name) ? `FCT_ShipClass.${name}` : 'null')
  const fuel = shipColumns.size === 0 || shipColumns.has('Fuel') ? 'FCT_Ship.Fuel' : 'null'
  const columns = CLASS_COLUMNS.map((name) => `${ofClass(name)} as ${name}`).join(', ')
  const sql = `select FCT_Ship.ShipID, FCT_Ship.ShipName, FCT_Ship.FleetID, FCT_Fleet.FleetName, FCT_Fleet.SystemID, FCT_RaceSysSurvey.Name as SystemName, FCT_Ship.ShipClassID, FCT_ShipClass.ClassName, ${fuel} as Fuel, ${columns}, ${TRANSFER_SYSTEMS_SQL} as TransferSystems, ${UNDAMAGED_TRANSFER_SQL} as UndamagedTransfer, case when ${ofClass('Harvesters')} > 0 or exists (select 1 ${componentRows(HARVESTER)}) then 1 else 0 end as Harvester from FCT_Ship inner join FCT_ShipClass on FCT_ShipClass.ShipClassID = FCT_Ship.ShipClassID inner join FCT_Fleet on FCT_Fleet.FleetID = FCT_Ship.FleetID left join FCT_RaceSysSurvey on FCT_RaceSysSurvey.SystemID = FCT_Fleet.SystemID and FCT_RaceSysSurvey.RaceID = FCT_Ship.RaceID and FCT_RaceSysSurvey.GameID = FCT_Ship.GameID where FCT_Ship.GameID = ${GameID} and FCT_Ship.RaceID = ${RaceID} and FCT_Ship.ShippingLineID = 0 and (${ofClass('FuelTanker')} = 1 or ${ofClass('RefuellingRate')} > 0 or ${ofClass('Harvesters')} > 0 or exists (select 1 ${TRANSFER_ROWS}) or exists (select 1 ${componentRows(HARVESTER)})) order by FCT_Fleet.FleetName, FCT_Ship.ShipName`
  const [rows] = await database.query(sql)

  return Object.freeze(rows)
}

const TANK_ROWS = componentRows(FUEL_STORAGE)
// The undamaged fuel tanks of the ship in litres: null where a mounted count or a damaged row's number is not stored, or where the class states tanks its component rows do not hold.
const undamagedTanksSql = (classCapacity) => `case when exists (select 1 ${TANK_ROWS} and (FCT_ClassComponent.NumComponent is null or exists (select 1 ${DAMAGE_ROWS} and FCT_DamagedComponent.Number is null))) then null when not exists (select 1 ${TANK_ROWS}) and ${classCapacity} > 0 then null else coalesce((select sum(max(FCT_ClassComponent.NumComponent - ifnull((select FCT_DamagedComponent.Number ${DAMAGE_ROWS}), 0), 0) * FCT_ShipDesignComponents.ComponentValue) ${TANK_ROWS}), 0) end`
const FLEET_SHIP_COLUMNS = ['Fuel', 'RefuelStatus', 'SubFleetID']
const FLEET_CLASS_COLUMNS = ['FuelTanker', 'MinimumFuel', 'RefuellingRate', 'Size', 'Harvesters']

// Every ship of the race's fleets that hold a harvester (its own ships, never a shipping line's), with what the automatic transfer reads: the refuel status and subfleet, the class's designation, minimum, rate and size, the Transfer - Fuel systems it has left, its undamaged tanks and fuel, whether it harvests, the queued, standing and conditional orders of its fleet and the game's construction cycle in seconds. A column or table the save lacks reads as null, never as 0.
export const loadHarvesterFleets = async (database, { GameID, RaceID }) => {
  const [shipColumns, classColumns, orderColumns, gameColumns, standingColumns, conditionalColumns] = await Promise.all(['FCT_Ship', 'FCT_ShipClass', 'FCT_MoveOrders', 'FCT_Game', 'FCT_FleetStandingOrder', 'FCT_FleetConditionalOrder'].map((table) => columnsOf(database, table)))
  const named = (columns, table) => (name) => (columns.has(name) ? `${table}.${name}` : 'null')
  const ship = named(shipColumns, 'FCT_Ship')
  const shipClass = named(classColumns, 'FCT_ShipClass')
  const selected = [...FLEET_SHIP_COLUMNS.map((name) => `${ship(name)} as ${name}`), ...FLEET_CLASS_COLUMNS.map((name) => `${shipClass(name)} as ${name}`)].join(', ')
  const orders = orderColumns.has('FleetID') && orderColumns.has('GameID') ? '(select count(*) from FCT_MoveOrders where FCT_MoveOrders.FleetID = FCT_Ship.FleetID and FCT_MoveOrders.GameID = FCT_Ship.GameID)' : 'null'
  const standing = standingColumns.has('FleetID') ? '(select count(*) from FCT_FleetStandingOrder where FCT_FleetStandingOrder.FleetID = FCT_Ship.FleetID)' : 'null'
  const conditional = conditionalColumns.has('FleetID') ? '(select count(*) from FCT_FleetConditionalOrder where FCT_FleetConditionalOrder.FleetID = FCT_Ship.FleetID)' : 'null'
  const cycle = gameColumns.has('MinConstructionPeriod') ? '(select FCT_Game.MinConstructionPeriod from FCT_Game where FCT_Game.GameID = FCT_Ship.GameID)' : 'null'
  const harvests = `case when ${shipClass('Harvesters')} > 0 or exists (select 1 ${componentRows(HARVESTER)}) then 1 else 0 end`
  const sql = `select FCT_Ship.ShipID, FCT_Ship.ShipName, FCT_Ship.FleetID, FCT_Fleet.FleetName, ${selected}, ${TRANSFER_SYSTEMS_SQL} as TransferSystems, ${UNDAMAGED_TRANSFER_SQL} as UndamagedTransfer, ${undamagedTanksSql(shipClass('FuelCapacity'))} as FuelCapacity, ${harvests} as Harvester, ${orders} as Orders, ${standing} as StandingOrders, ${conditional} as ConditionalOrders, ${cycle} as CycleSeconds from FCT_Ship inner join FCT_ShipClass on FCT_ShipClass.ShipClassID = FCT_Ship.ShipClassID inner join FCT_Fleet on FCT_Fleet.FleetID = FCT_Ship.FleetID where FCT_Ship.GameID = ${GameID} and FCT_Ship.RaceID = ${RaceID} and FCT_Ship.FleetID in (select VIR_Harvester.FleetID from FCT_Ship as VIR_Harvester inner join FCT_ClassComponent as VIR_Part on VIR_Part.ClassID = VIR_Harvester.ShipClassID inner join FCT_ShipDesignComponents as VIR_Type on VIR_Type.SDComponentID = VIR_Part.ComponentID and VIR_Type.ComponentTypeID = ${HARVESTER} where VIR_Harvester.GameID = ${GameID} and VIR_Harvester.RaceID = ${RaceID} and VIR_Harvester.ShippingLineID = 0) order by FCT_Ship.FleetID, FCT_Ship.ShipID`
  const [rows] = await database.query(sql)

  return Object.freeze(rows)
}

// What the reserve and the surplus read as while the player's reserve records are not read: the surplus of a ship that may serve is not worked out as if no reserve existed.
export const NOT_READ_TEXT = 'Not read'

// The words a screen shows for a donor result, from `fuelDonor`: the permission, the reason (null when the ship can serve), the restriction on recipients and the four figures. `litres(value)` writes a known figure with its unit. The surplus of a ship that cannot serve reads as a reason, "Blocked" (or 0 where only the minimum stops it), never as a bare 0 that would read as no fuel aboard; one that cannot be decided reads as unknown.
export const donorTexts = (donor, litres) => ({
  permission: PERMISSION_TEXT[donor.permission],
  reason: donor.reason ? REASONS[donor.reason] : null,
  limit: donor.recipientLimit ? `Serves recipients of ${donor.recipientLimit} HS or less only` : null,
  stored: donor.stored === null ? UNKNOWN_TEXT : litres(donor.stored),
  minimum: donor.minimum === null ? UNKNOWN_TEXT : litres(donor.minimum),
  reserve: donor.reserveRead === false ? NOT_READ_TEXT : donor.playerReserve === null ? 'None set' : litres(donor.playerReserve),
  surplus: donor.permission === 'unknown' ? UNKNOWN_TEXT : donor.permission === 'blocked' && donor.gate !== 'litres' ? 'Blocked' : donor.eligibleSurplus === null ? NOT_READ_TEXT : litres(donor.eligibleSurplus),
})

// The four figures of a donor, in the order a screen lists them, with their names.
export const FIGURES = Object.freeze([
  { key: 'stored', label: 'Stored fuel' },
  { key: 'minimum', label: 'Class minimum' },
  { key: 'reserve', label: 'Local reserve' },
  { key: 'surplus', label: 'Eligible surplus' },
])
