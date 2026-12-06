import { fleetProfile, fleetTrip, fleetTripResult } from './fleet-profile'
import { CLASS_ONLY } from './handling-bonuses'
import { routeLegs } from './jump-graph'
import { fleetTimingOf } from './route-time'
import { fleetCanTransit, freightRunProblem, loadingRulesHold } from './transport'

const ENGINE = 1
const HOLD = 4
const SHUTTLE = 14
const DRIVE = 16
const TRACTOR = 37
const known = Number.isFinite
const label = (cls) => (cls && (cls.label || cls.ClassName)) || 'Unknown class'
const capacity = (parts, type) => {
  let sum = 0

  for (const part of parts) {
    if (part.ComponentTypeID === null || (part.ComponentTypeID === type && (!known(part.NumComponent) || !known(part.ComponentValue)))) {
      return null
    } else if (part.ComponentTypeID === type) {
      sum += part.NumComponent * part.ComponentValue
    }
  }

  return sum
}

// The first compatible drive need not be the largest. With no saved selection order, the smallest possible first drive is the safe rating; the largest possible one distinguishes an uncertain crossing from an impossible one. A drive of unknown kind can be first, but cannot prove an ordinary drive exists.
const driveBounds = (parts, ordinary) => {
  const possible = parts.filter((part) => (part.ComponentTypeID === DRIVE || part.ComponentTypeID === null) && (!ordinary || part.SpecialFunction === 0 || part.SpecialFunction === null))
  const mounted = possible.some((part) => part.NumComponent > 0 && part.ComponentTypeID === DRIVE && (!ordinary || part.SpecialFunction === 0))
  const ratings = possible.map((part) => part.ComponentTypeID === null ? null : part.ComponentValue)

  return { low: mounted ? Math.min(...ratings.map((rating) => known(rating) ? rating : 0)) : 0, high: ratings.every(known) ? Math.max(0, ...ratings) : null }
}

// Read designs directly, including those never commissioned. A missing mounted design is not evidence that the hull lacks a tractor, a bay or a drive. The stored shuttle strength admits an order; transfer speed uses the sum of the actual bays, before shuttle technology.
export const loadTugClasses = async (database, { GameID, RaceID }) => {
  const options = { replacements: { GameID, RaceID } }
  const [[classes], [parts]] = await Promise.all([
    database.query('select c.ShipClassID, c.ClassName, c.Cost, c.Size, c.Crew as ClassCrew, c.Crew as CurrentCrew, c.ArmourThickness, c.EnginePower, c.MaxSpeed, c.FuelEfficiency, c.FuelCapacity, c.CargoCapacity, c.ColonistCapacity, c.CargoShuttleStrength, c.MilitaryEngines, r.NPR as RaceNPR, r.CargoShuttleLoadModifier as ShuttleTechnology from FCT_ShipClass c left join FCT_Race r on r.GameID = c.GameID and r.RaceID = c.RaceID where c.GameID = :GameID and c.RaceID = :RaceID order by c.ClassName, c.ShipClassID', options),
    database.query(`select m.ClassID, m.NumComponent, p.ComponentTypeID, p.ComponentValue, p.SpecialFunction from FCT_ClassComponent m inner join FCT_ShipClass c on c.GameID = m.GameID and c.ShipClassID = m.ClassID left join FCT_ShipDesignComponents p on p.SDComponentID = m.ComponentID and p.GameID in (0, m.GameID) where c.GameID = :GameID and c.RaceID = :RaceID and (m.NumComponent > 0 or m.NumComponent is null) and (p.ComponentTypeID in (${ENGINE}, ${HOLD}, ${SHUTTLE}, ${DRIVE}, ${TRACTOR}) or p.ComponentTypeID is null)`, options),
  ])
  const byClass = new Map()

  for (const part of parts) {
    if (!byClass.has(part.ClassID)) { byClass.set(part.ClassID, []) }
    byClass.get(part.ClassID).push(part)
  }

  return classes.map((cls) => {
    const mounts = byClass.get(cls.ShipClassID) || []
    const ordinary = driveBounds(mounts, true)
    const any = driveBounds(mounts, false)

    return { ...cls, CargoHoldPoints: capacity(mounts, HOLD), UndamagedEnginePower: capacity(mounts, ENGINE), TractorCapacity: capacity(mounts, TRACTOR), ShuttleStrength: capacity(mounts, SHUTTLE), Drive: ordinary.low, AnyDrive: any.low, DriveUpper: ordinary.high, AnyDriveUpper: any.high }
  })
}

export const tugChoice = (cls) => cls.TractorCapacity > 0 && cls.UndamagedEnginePower > 0
export const bargeChoice = (cls) => cls.CargoCapacity > 0
export const freighterChoice = (cls) => bargeChoice(cls) && cls.UndamagedEnginePower > 0

// Local ship IDs identify the two hypothetical hulls, not the designs: a hull can tow another of its own class.
const fresh = (cls, id) => ({ ...cls, ShipID: id, ShipName: label(cls), FleetID: 1, GradePoints: 100, CrewMorale: 1, OverhaulFactor: 1, SensorDelay: 0, Fuel: cls.FuelCapacity, CurrentCrew: cls.ClassCrew, MothershipID: 0, TractorTargetShipID: 0, TractorParentShipID: 0, TractorTargetShipyardID: 0, TowedTargetShipID: 0 })

// At most two ships. Try both groups for an unread military-engine flag: only a crossing guaranteed in every grouping may use an unstabilised point. For the upper bound an unread rating could carry the largest hull.
const transitOf = (ships) => {
  if (ships.some((ship) => !(ship.Size > 0))) { return null }
  const largest = Math.max(...ships.map((ship) => ship.Size))
  let groups = [[]]

  for (const ship of ships) {
    const flags = [0, 1, false, true].includes(ship.MilitaryEngines) ? [ship.MilitaryEngines] : [0, 1]

    groups = groups.flatMap((group) => flags.map((MilitaryEngines) => [...group, { ...ship, MilitaryEngines }]))
  }
  if (groups.every((group) => fleetCanTransit(group))) { return true }
  if (groups.some((group) => fleetCanTransit(group.map((ship) => ({ ...ship, Drive: ship.DriveUpper ?? largest, AnyDrive: ship.AnyDriveUpper ?? largest }))))) { return null }

  return false
}

const emptyRow = (kind, key, name) => ({ key, kind, name, status: 'unknown', note: '', baylessBarge: false, canTransit: null, cargo: null, speed: null, cost: null, fuelPerHour: null, fuelPerTrip: null, handlingSeconds: null, tripSecondsLow: null, tripSeconds: null, tonsYear: null, provenance: null })

const designRoute = (row, ships, { version, endpoints, systemDust, reachOf }) => {
  const profile = fleetProfile(ships, null, { version })
  const valid = profile.status === 'ok' && !profile.cargo.left.ships.length
  const canTransit = transitOf(ships)
  const base = { ...row, canTransit, cost: ships.every((ship) => known(ship.Cost)) ? ships.reduce((total, ship) => total + ship.Cost, 0) : null, cargo: valid ? profile.cargo.counted.cargo : null, speed: profile.cruise, fuelPerHour: profile.fuelPerHour }

  if (!loadingRulesHold(version)) { return { ...base, note: 'Cargo handling is not verified for this save.' } }
  if (!valid) { return { ...base, status: profile.status === 'immobile' ? 'immobile' : 'unknown', note: [...profile.reasons, ...profile.notes].map((issue) => issue.text).join('; ') } }
  const problem = freightRunProblem(ships, endpoints)

  if (problem) { return { ...base, ...problem } }

  const reach = reachOf && reachOf({ canTransit: canTransit === true, civilian: false })

  if (!reach || reach.pending || reach.route === undefined) { return { ...base, note: 'The route is not yet known.' } }
  if (!reach.route) {
    const uncertain = canTransit === null
    const blockers = (reach.blockers || []).join('; ')

    return { ...base, status: uncertain ? 'unknown' : 'blocked', note: [uncertain ? 'Jump coverage is uncertain and no stabilised route is available.' : 'No usable route connects the endpoints.', blockers].filter(Boolean).join(' ') }
  }
  const { route } = reach

  if (!known(route.km) || route.km < 0 || !Number.isInteger(route.jumps) || !route.end || !route.end.at || !systemDust) { return { ...base, note: 'Route distances or system conditions are missing.' } }
  const steps = routeLegs(route)

  const flights = steps.filter((step) => step.kind === 'fly')

  if (steps.length - flights.length !== route.jumps || flights.some((step) => !known(step.SystemID) || !known(step.km) || step.km < 0) || flights.reduce((km, step) => km + step.km, 0) !== route.km) { return { ...base, note: 'The saved route legs are incomplete.' } }
  const timing = { ...fleetTimingOf(profile.participants, systemDust), steps }

  return { ...base, profile, tripFor: (freightOrders = null, stops = endpoints) => fleetTrip(profile, route.km, stops, { version, colonists: false, timing, support: CLASS_ONLY, freightOrders }) }
}

export const freighterRoute = (cls, route) => designRoute(emptyRow('freighter', `freighter:${cls.ShipClassID}`, label(cls)), [fresh(cls, 1)], route)

const compare = (row, ships, route) => {
  const { profile, tripFor, ...base } = designRoute(row, ships, route)

  if (!tripFor) { return base }

  const trip = tripFor()
  const timed = trip.status === 'ok' || trip.status === 'range'

  return { ...base, status: trip.status, handlingSeconds: trip.handlingSeconds, tripSecondsLow: trip.tripSecondsLow, tripSeconds: trip.tripSeconds, fuelPerTrip: timed ? trip.fuelPerTrip : null, tonsYear: trip.status === 'ok' ? trip.tonsYear : null, provenance: fleetTripResult(trip, profile), note: trip.problems.map((problem) => problem.text).join('; ') }
}

export const tugPackageRows = ({ classes, tugId, bargeIds, freighterId, ...route }) => {
  const byId = new Map(classes.map((cls) => [cls.ShipClassID, cls]))
  const tug = byId.get(tugId)
  const rows = []

  for (const id of new Set(bargeIds)) {
    const barge = byId.get(id)
    const base = { ...emptyRow('package', `tow:${tugId}:${id}`, `${label(tug)} + ${label(barge)}`), baylessBarge: Boolean(barge && barge.ShuttleStrength === 0) }

    if (tugId != null) {
      if (!tug || !barge || !tugChoice(tug) || !bargeChoice(barge)) {
        rows.push({ ...base, note: 'A powered tug with a tractor and a barge with a cargo hold are required.' })
      } else {
        rows.push(compare(base, [{ ...fresh(tug, 1), TractorTargetShipID: 2, TowedSize: barge.Size }, { ...fresh(barge, 2), TractorParentShipID: 1 }], route))
      }
    }
    if (barge && barge.UndamagedEnginePower === 0 && bargeChoice(barge)) {
      rows.push({ ...emptyRow('stationary', `alone:${id}`, label(barge)), status: 'stationary', cargo: barge.CargoCapacity, cost: barge.Cost ?? null, note: 'No engines; a tug is required to move this design.' })
    }
  }
  if (freighterId != null) {
    const cls = byId.get(freighterId)
    const row = emptyRow('freighter', `freighter:${freighterId}`, label(cls))

    rows.push(cls && freighterChoice(cls) ? compare(row, [fresh(cls, 1)], route) : { ...row, note: 'A freighter with engines and a cargo hold is required.' })
  }

  return rows
}
