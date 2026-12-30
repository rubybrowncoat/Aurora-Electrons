// What a fleet still detects after it loses a sensor: the sensors and fire controls its ships really carry, the range each reaches a stated target at, and the range that is left when one of them, or a whole ship, is gone.
//
// The rules it follows:
// - The contacts belong to the race. Every source of the race in a star system is tried against a target by itself, and one that reaches it gives the contact to the whole race; no other race's sensors count. A fleet is therefore no boundary of sharing, and what else the race has in the system is named by `otherSources`. A target is stated by its distance from the fleet alone, so only a source at the fleet's own point has a known distance to it: the race's other fleets there can be counted as backing, everything elsewhere never is.
// - Sources are not added up. The longest range decides, and two copies of one sensor on a ship reach no further than one.
// - A ship is one source for each sensor design it has at least one undamaged copy of. The ELINT modules of a ship are the exception: their ratings are added up and the sum, cut to a whole number, listens as one more EM sensor.
// - An active sensor searches only while the ship's active sensors are switched on and its resolution is not above the ship's highest active resolution. A computer-run race's sensors of resolution 1 search with the switch off as well, then without their ECCM. A passive sensor has no switch, and neither setting touches a fire control.
// - A ship in a hangar is no source of any kind and fires at nothing.
// - The ships of a fleet stand at one point, so a target is at one distance from all of them.
//
// Active detection, thermal and EM awareness and the two fire controls are five kinds kept apart: one never stands in for another. A sensor whose state the save cannot tell is unknown, and so is every kind on a ship whose class or components it does not hold: it adds nothing to a range that is known, and a range it could lengthen is unknown.

import { SENSOR_COMPONENT_TYPES } from './design-data'
import { SENSOR_RULES } from './design-rules'
import { DAMAGE_ROWS } from './fleet-profile'
import { LAUNCH_ROLES, launchSensorOfComponent, reaches, sensorCoverage } from './launcher-coverage'
import { combine, isAvailable, ofRule, unavailable, valueOrNull } from './provenance'
import { inputsOf } from './sensor-planner'
import { passiveReach } from './signatures'

// DIM_ComponentType: Passive - ELINT. DIM_PlanetaryInstallation: Deep Space Tracking Station, and the tech type of its strength.
const ELINT = 66
const TRACKING_STATION = 11
const STATION_TECH = 28

// The five kinds, in the order they are listed, by the component type that provides each. An ELINT module provides EM awareness as well.
const PROVIDER_KINDS = Object.freeze([
  Object.freeze({ key: 'active', typeId: SENSOR_COMPONENT_TYPES.active }),
  Object.freeze({ key: 'thermal', typeId: SENSOR_COMPONENT_TYPES.thermal }),
  Object.freeze({ key: 'em', typeId: SENSOR_COMPONENT_TYPES.em }),
  Object.freeze({ key: 'missileFireControl', typeId: SENSOR_COMPONENT_TYPES.missileFireControl }),
  Object.freeze({ key: 'beamFireControl', typeId: SENSOR_COMPONENT_TYPES.beamFireControl }),
])

// The kinds that find a target, as other sources of the race share them.
const DETECTION_KINDS = Object.freeze(['active', 'thermal', 'em'])

const KIND_OF_TYPE = Object.freeze({ ...Object.fromEntries(PROVIDER_KINDS.map(({ key, typeId }) => [typeId, key])), [ELINT]: 'em' })

// The state of a sensor. `weak` is a ship's ELINT modules that work and are rated under 1 together, which cuts to nothing.
export const CONDITIONS = Object.freeze({ working: 'working', damaged: 'damaged', carried: 'carried', off: 'off', limit: 'limit', weak: 'weak', unknown: 'unknown' })

// How the active sensors of the fleet are taken: as each ship has them switched in the save, or all switched on.
export const SWITCHES = Object.freeze({ saved: 'saved', on: 'on' })

export const EFFECTS = Object.freeze({ idle: 'idle', none: 'none', shorter: 'shorter', lost: 'lost', unknown: 'unknown' })

// ---------- the reads ----------

const rowsOf = async (database, sql, replacements) => (await database.query(sql, { replacements }))[0]

// The race's fleets that hold a ship, by name, with the system each is in.
export const loadSensorFleets = async (database, { GameID, RaceID }) => Object.freeze(await rowsOf(database, 'select FCT_Fleet.FleetID, FCT_Fleet.FleetName, FCT_Fleet.SystemID, FCT_Fleet.Xcor, FCT_Fleet.Ycor, FCT_RaceSysSurvey.Name as SystemName, count(FCT_Ship.ShipID) as Ships from FCT_Fleet inner join FCT_Ship on FCT_Ship.FleetID = FCT_Fleet.FleetID and FCT_Ship.GameID = FCT_Fleet.GameID and FCT_Ship.RaceID = FCT_Fleet.RaceID left join FCT_RaceSysSurvey on FCT_RaceSysSurvey.SystemID = FCT_Fleet.SystemID and FCT_RaceSysSurvey.RaceID = FCT_Fleet.RaceID and FCT_RaceSysSurvey.GameID = FCT_Fleet.GameID where FCT_Fleet.GameID = :GameID and FCT_Fleet.RaceID = :RaceID group by FCT_Fleet.FleetID order by FCT_Fleet.FleetName, FCT_Fleet.FleetID', { GameID, RaceID }))

// What both reads of the ships give of a ship, and the ships of the race in one system. A fleet is the race's own, as `loadSensorFleets` lists it.
const SHIP_COLUMNS = 'FCT_Ship.ShipID, FCT_Ship.ShipName, FCT_Ship.FleetID, FCT_Ship.ActiveSensorsOn, FCT_Ship.MaxActiveResolution, FCT_Ship.MothershipID, exists (select 1 from FCT_Ship as VIR_Carrier where VIR_Carrier.ShipID = FCT_Ship.MothershipID and VIR_Carrier.GameID = FCT_Ship.GameID) as CarrierKnown, FCT_ShipClass.ClassName, FCT_Race.NPR'
const SHIPS = 'FCT_Ship inner join FCT_Fleet on FCT_Fleet.FleetID = FCT_Ship.FleetID and FCT_Fleet.GameID = FCT_Ship.GameID and FCT_Fleet.RaceID = FCT_Ship.RaceID inner join FCT_Race on FCT_Race.RaceID = FCT_Ship.RaceID and FCT_Race.GameID = FCT_Ship.GameID'
const IN_SYSTEM = 'FCT_Ship.GameID = :GameID and FCT_Ship.RaceID = :RaceID and FCT_Fleet.SystemID = :SystemID'

// The sensors and fire controls on the race's ships in one system, a row for each design a ship's class mounts, with what is damaged of it (`DamageRows` 0 where nothing is). The designs are read from the class and not from the race's research, so a sensor of a captured ship is there too.
const loadShipSensors = (database, scope) => rowsOf(database, `select ${SHIP_COLUMNS}, FCT_ClassComponent.NumComponent, (select count(*) ${DAMAGE_ROWS}) as DamageRows, (select FCT_DamagedComponent.Number ${DAMAGE_ROWS}) as Damaged, FCT_ShipDesignComponents.SDComponentID, FCT_ShipDesignComponents.Name, FCT_ShipDesignComponents.ComponentTypeID, FCT_ShipDesignComponents.ComponentValue, FCT_ShipDesignComponents.MaxSensorRange, FCT_ShipDesignComponents.Resolution, FCT_ShipDesignComponents.ECCM from ${SHIPS} inner join FCT_ShipClass on FCT_ShipClass.ShipClassID = FCT_Ship.ShipClassID inner join FCT_ClassComponent on FCT_ClassComponent.ClassID = FCT_Ship.ShipClassID inner join FCT_ShipDesignComponents on FCT_ShipDesignComponents.SDComponentID = FCT_ClassComponent.ComponentID where ${IN_SYSTEM} and FCT_ShipDesignComponents.ComponentTypeID in (${Object.keys(KIND_OF_TYPE).join(', ')}) order by FCT_Ship.ShipName, FCT_Ship.ShipID, FCT_ShipDesignComponents.ComponentTypeID, FCT_ShipDesignComponents.SDComponentID`, scope)

// The race's ships in one system the save does not say everything about: the class is missing, has no component at all, or mounts a design that is missing. A row for each, without a component (`ComponentTypeID` null).
const loadUnreadShips = (database, scope) => rowsOf(database, `select ${SHIP_COLUMNS}, null as ComponentTypeID from ${SHIPS} left join FCT_ShipClass on FCT_ShipClass.ShipClassID = FCT_Ship.ShipClassID where ${IN_SYSTEM} and (FCT_ShipClass.ShipClassID is null or FCT_Ship.ShipClassID not in (select FCT_ClassComponent.ClassID from FCT_ClassComponent where FCT_ClassComponent.ClassID is not null) or FCT_Ship.ShipClassID in (select FCT_ClassComponent.ClassID from FCT_ClassComponent left join FCT_ShipDesignComponents on FCT_ShipDesignComponents.SDComponentID = FCT_ClassComponent.ComponentID where FCT_ShipDesignComponents.SDComponentID is null))`, scope)

// The race's colonies in one system with tracking stations, and with ground units that carry an active sensor (the longest range among them).
const loadColonySources = (database, scope) => rowsOf(database, `select * from (select FCT_Population.PopulationID, FCT_Population.PopName, FCT_SystemBody.Xcor, FCT_SystemBody.Ycor, coalesce((select sum(FCT_PopulationInstallations.Amount) from FCT_PopulationInstallations where FCT_PopulationInstallations.PopID = FCT_Population.PopulationID and FCT_PopulationInstallations.GameID = FCT_Population.GameID and FCT_PopulationInstallations.PlanetaryInstallationID = ${TRACKING_STATION}), 0) as Stations, coalesce((select max(FCT_TechSystem.AdditionalInfo) from FCT_RaceTech inner join FCT_TechSystem on FCT_TechSystem.TechSystemID = FCT_RaceTech.TechID where FCT_RaceTech.GameID = FCT_Population.GameID and FCT_RaceTech.RaceID = FCT_Population.RaceID and FCT_TechSystem.TechTypeID = ${STATION_TECH}), 0) as StationStrength, (select max(FCT_GroundUnitClass.ActiveSensorRange) from FCT_GroundUnitFormation inner join FCT_GroundUnitFormationElement on FCT_GroundUnitFormationElement.FormationID = FCT_GroundUnitFormation.FormationID and FCT_GroundUnitFormationElement.GameID = FCT_GroundUnitFormation.GameID inner join FCT_GroundUnitClass on FCT_GroundUnitClass.GroundUnitClassID = FCT_GroundUnitFormationElement.ClassID where FCT_GroundUnitFormation.PopulationID = FCT_Population.PopulationID and FCT_GroundUnitFormation.GameID = FCT_Population.GameID and FCT_GroundUnitFormation.RaceID = FCT_Population.RaceID) as GroundRange from FCT_Population inner join FCT_SystemBody on FCT_SystemBody.SystemBodyID = FCT_Population.SystemBodyID where FCT_Population.GameID = :GameID and FCT_Population.RaceID = :RaceID and FCT_Population.SystemID = :SystemID) where Stations * StationStrength > 0 or GroundRange > 0`, scope)

// The race's missiles in flight in one system whose type carries a sensor of its own.
const loadMissileSources = (database, scope) => rowsOf(database, 'select FCT_MissileSalvo.MissileSalvoID, FCT_MissileSalvo.Xcor, FCT_MissileSalvo.Ycor, FCT_MissileType.Name, FCT_MissileType.SensorRange, FCT_MissileType.ThermalStrength, FCT_MissileType.EMStrength from FCT_MissileSalvo inner join FCT_MissileType on FCT_MissileType.MissileID = FCT_MissileSalvo.MissileID where FCT_MissileSalvo.GameID = :GameID and FCT_MissileSalvo.RaceID = :RaceID and FCT_MissileSalvo.SystemID = :SystemID and (FCT_MissileType.SensorRange > 0 or FCT_MissileType.ThermalStrength > 0 or FCT_MissileType.EMStrength > 0)', scope)

// What a page holds before a system is read.
export const NO_SENSOR_SYSTEM = Object.freeze({ ships: Object.freeze([]), colonies: Object.freeze([]), missiles: Object.freeze([]) })

// Everything of the race that can be a sensor source in one system: `{ ships, colonies, missiles }`, the rows of the reads above, with the ships that cannot be read in full after the sensors of the others.
export const loadSystemSensors = async (database, { GameID, RaceID, SystemID }) => {
  const scope = { GameID, RaceID, SystemID }
  const [sensors, unread, colonies, missiles] = await Promise.all([loadShipSensors(database, scope), loadUnreadShips(database, scope), loadColonySources(database, scope), loadMissileSources(database, scope)])

  return Object.freeze({ ships: [...sensors, ...unread], colonies, missiles })
}

// ---------- the sensors aboard ----------

// How many copies of a design a ship has undamaged: null where the save does not say how many are damaged.
const workingOf = (row) => (row.DamageRows === 0 ? Math.trunc(row.NumComponent) : Number.isInteger(row.Damaged) ? Math.max(0, Math.trunc(row.NumComponent) - row.Damaged) : null)

// The state of a design aboard a ship. What rules a source out for certain comes before what the save cannot tell.
const conditionOf = ({ row, working, active, on, always }) => {
  if (row.MothershipID > 0 && row.CarrierKnown) return CONDITIONS.carried
  if (working === 0) return CONDITIONS.damaged
  if (active && !on && !always) return CONDITIONS.off
  if (active && on && row.Resolution > row.MaxActiveResolution) return CONDITIONS.limit

  return working === null || row.MothershipID > 0 ? CONDITIONS.unknown : CONDITIONS.working
}

const providerOf = (row, switches) => {
  const kind = KIND_OF_TYPE[row.ComponentTypeID]
  const active = kind === 'active'
  const on = switches === SWITCHES.on || Boolean(row.ActiveSensorsOn)
  const always = active && !on && Boolean(row.NPR) && row.Resolution === 1
  const working = workingOf(row)
  const passive = kind === 'thermal' || kind === 'em'

  return {
    key: `${row.ShipID}-${row.SDComponentID}`,
    shipId: row.ShipID,
    shipName: row.ShipName,
    className: row.ClassName,
    fleetId: row.FleetID,
    componentId: row.SDComponentID,
    name: row.Name,
    kind,
    mounted: Math.trunc(row.NumComponent),
    working,
    condition: conditionOf({ row, working, active, on, always }),
    rangeKm: passive ? null : kind === 'beamFireControl' ? row.ComponentValue : row.MaxSensorRange,
    // A search sensor's resolution is read as a whole number, a fire control's as it is stored.
    resolution: active ? Math.trunc(row.Resolution) : kind === 'missileFireControl' ? row.Resolution : null,
    eccm: active || kind === 'missileFireControl' ? (always ? 0 : row.ECCM) : null,
    sensitivity: passive ? row.ComponentValue : null,
    // The sensitivity left after one copy is lost; another copy of the same sensor listens as well as the first.
    spareSensitivity: passive ? row.ComponentValue : null,
  }
}

// The game adds the ratings up as decimals and cuts the sum: 15 digits take the noise of a binary sum out before the cut.
const wholeOf = (sum) => Math.trunc(Number(sum.toPrecision(15)))

// The ELINT modules of one ship as one EM source: the ratings of the undamaged ones added up and cut to a whole number, and the same after the strongest of them is lost.
const elintOf = (rows, switches) => {
  const parts = rows.map((row) => providerOf(row, switches))
  const [first] = parts
  const known = parts.every((entry) => entry.working !== null)
  const working = known ? parts.reduce((total, entry) => total + entry.working, 0) : null
  const state = conditionOf({ row: rows[0], working, active: false })
  // Modules that are all damaged keep the rating they would have together, as a damaged sensor keeps its own.
  const sumOf = (copies) => parts.reduce((total, entry) => total + entry[copies] * entry.sensitivity, 0)
  const sum = known ? sumOf('working') : null
  const largest = known ? Math.max(0, ...parts.filter((entry) => entry.working > 0).map((entry) => entry.sensitivity)) : null

  return { ...first, key: `${first.shipId}-elint`, name: [...new Set(parts.map((entry) => entry.name))].join(', '), elint: true, mounted: parts.reduce((total, entry) => total + entry.mounted, 0), working, condition: state === CONDITIONS.working && wholeOf(sum) === 0 ? CONDITIONS.weak : state, sensitivity: known ? wholeOf(working === 0 ? sumOf('mounted') : sum) : null, spareSensitivity: known ? wholeOf(sum - largest) : null }
}

// What a ship the save does not say everything about could add: one entry of each kind, of unknown state and range unless the ship is certain to be none of that kind now.
const unreadOf = (row, switches) => {
  const on = switches === SWITCHES.on || Boolean(row.ActiveSensorsOn)

  return PROVIDER_KINDS.map(({ key: kind }) => Object.freeze({ key: `${row.ShipID}-unread-${kind}`, unread: true, shipId: row.ShipID, shipName: row.ShipName, className: row.ClassName, fleetId: row.FleetID, componentId: null, name: '', kind, mounted: null, working: null, condition: conditionOf({ row, working: null, active: kind === 'active', on, always: Boolean(row.NPR) }), rangeKm: null, resolution: null, eccm: null, sensitivity: null, spareSensitivity: null }))
}

// The sensors and fire controls of `rows` (the `ships` of `loadSystemSensors`), one for each design aboard each ship: `{ key, shipId, shipName, className, fleetId, componentId, name, kind, elint, mounted, working (null when not known), condition, rangeKm, resolution, eccm, sensitivity, spareSensitivity }`, a figure null where the kind has none. A ship that cannot be read in full adds an entry of each kind marked `unread`, with no component.
const sensorProviders = (rows, { switches = SWITCHES.saved } = {}) => {
  const modules = new Map()
  const providers = []

  rows.forEach((row) => {
    if (row.ComponentTypeID === null) {
      providers.push(...unreadOf(row, switches))
    } else if (row.ComponentTypeID !== ELINT) {
      providers.push(Object.freeze(providerOf(row, switches)))
    } else if (modules.has(row.ShipID)) {
      modules.get(row.ShipID).push(row)
    } else {
      modules.set(row.ShipID, [row])
    }
  })
  modules.forEach((held) => providers.push(Object.freeze(elintOf(held, switches))))

  return Object.freeze(providers)
}

// ---------- the range against the target ----------

// The range of an active sensor or a missile fire control against a signature (a result), with the signature's provenance.
const searchRange = ({ provider, role, signature, jammer }) => {
  if (!isAvailable(signature)) {
    return unavailable({ rule: SENSOR_RULES.detection, missing: signature.inputs.missing, units: 'km' })
  }

  const sensor = launchSensorOfComponent({ id: provider.componentId, row: { Name: provider.name, MaxSensorRange: provider.rangeKm, Resolution: provider.resolution, ECCM: provider.eccm } }, role)

  return combine({ rule: SENSOR_RULES.detection, parts: { reach: sensorCoverage({ sensor, target: { signature: signature.value, jammer } }), 'target signature': signature }, compute: (values) => values.reach, units: 'km' })
}

// The range of a provider at a sensitivity (its own, or the one left after a loss) against the scenario.
const rangeOf = (provider, sensitivity, { search, fireControl, thermal, em }) => {
  if (provider.unread) return unavailable({ rule: SENSOR_RULES.detection, missing: ['what the ship carries, which the save does not hold in full'], units: 'km' })
  if (provider.kind === 'active') return searchRange({ provider, role: LAUNCH_ROLES.search, ...search })
  if (provider.kind === 'missileFireControl') return searchRange({ provider, role: LAUNCH_ROLES.missileFireControl, ...fireControl })
  if (provider.kind === 'beamFireControl') return ofRule({ rule: SENSOR_RULES.beam, value: provider.rangeKm, units: 'km', inputs: { present: ['the stored range of the fire control'] } })

  return passiveReach({ sensitivity, signature: provider.kind === 'thermal' ? thermal : em })
}

const contributes = (entry) => entry.condition === CONDITIONS.working || entry.condition === CONDITIONS.unknown

// The providers with the range each has against `scenario`, `{ target (an entry of `targetOf` of sensor-planner.js), jammer, thermal, em (the target's signatures as results, or null) }`: `range` the result, `km` its value or null, and `spare` the entry that stays when one copy of it is lost, null when nothing of it does.
const rangedProviders = (providers, { target, jammer, thermal, em }) => {
  const inputs = { ...inputsOf(target, jammer), thermal, em }
  const ranges = new Map()
  const cached = (provider, sensitivity) => {
    const key = [provider.kind, provider.componentId, provider.eccm, sensitivity].join(' ')

    if (!ranges.has(key)) ranges.set(key, rangeOf(provider, sensitivity, inputs))

    return ranges.get(key)
  }

  return providers.map((provider) => {
    const at = (sensitivity) => {
      const range = cached(provider, sensitivity)

      return { ...provider, range, km: valueOrNull(range) }
    }
    const entry = at(provider.sensitivity)

    entry.spare = provider.condition === CONDITIONS.working && provider.working > 1 && provider.spareSensitivity !== 0 ? at(provider.spareSensitivity) : null

    return entry
  })
}

// ---------- the coverage and its losses ----------

// What a set of providers of one kind reaches: `best` the working one of the longest range (null when none has a known range), `openEntry` the one of unknown state or range that could reach furthest, `openKm` that range (null when there is none, Infinity when its range is not known), `open` whether it could reach past `best`, and `any` whether anything is left that could detect at all.
const standingOf = (entries) => {
  let best = null
  let openKm = null
  let openEntry = null

  for (const entry of entries) {
    if (contributes(entry)) {
      const km = entry.km === null ? Infinity : entry.km

      if (entry.condition === CONDITIONS.working && entry.km !== null) {
        best = best === null || km > best.km ? entry : best
      } else if (openKm === null || km > openKm) {
        openKm = km
        openEntry = entry
      }
    }
  }

  return { best, km: best ? best.km : null, openKm, openEntry, any: best !== null || openKm !== null, open: openKm !== null && (best === null || openKm > best.km) }
}

// Whether a standing reaches a distance: 'covers', 'short', 'none' (nothing left) or 'unknown'; null when no distance is stated.
const heldAt = (standing, distanceKm) => {
  if (distanceKm === null) return null
  if (!standing.any) return 'none'
  if (standing.best && reaches(standing.best.range, distanceKm, 'The target\'s distance').verdict === 'covers') return 'covers'

  return standing.open && standing.openKm >= distanceKm ? 'unknown' : 'short'
}

// What the loss of `removed` does to a kind that stands at `before`, where `rest()` is what it leaves: nothing when what stays is known to reach as far as each of them, unknown while a provider of unknown state could decide it, otherwise a shorter range (`byKm` a result) or none at all. A provider that contributes nothing now is idle: its loss is not a question. Only the two providers a standing names make it, so it is worked out again only when one of them goes.
const lossOf = ({ before, rest, removed, distanceKm }) => {
  const after = removed.includes(before.best) || removed.includes(before.openEntry) ? standingOf(rest()) : before
  const gone = removed.filter(contributes)
  const held = { before: heldAt(before, distanceKm), after: heldAt(after, distanceKm) }
  const result = (effect, byKm = null) => Object.freeze({ effect, before, after, byKm, held, dropped: held.before === 'covers' && (held.after === 'short' || held.after === 'none') })

  if (!gone.length) return result(EFFECTS.idle)
  if (after.best && gone.every((entry) => entry.km !== null && entry.km <= after.km)) return result(EFFECTS.none)
  if (before.openKm !== null && (after.best === null || before.openKm > after.km)) return result(EFFECTS.unknown)
  if (!after.best) return result(EFFECTS.lost)

  return result(EFFECTS.shorter, combine({ rule: before.best.range.rule.id, parts: { 'the range now': before.best.range, 'the range left': after.best.range }, compute: (values) => values['the range now'] - values['the range left'], units: 'km' }))
}

const SEVERITY = Object.freeze({ lost: 4, shorter: 3, unknown: 2, none: 1, idle: 0 })

// Orders losses with the gravest first: nothing left, then the shortest range left, then unknown, then no change.
const compareLosses = (a, b) => SEVERITY[b.effect] - SEVERITY[a.effect] || (a.effect === EFFECTS.shorter ? a.after.km - b.after.km : 0)

const byName = (a, b) => a.shipName.localeCompare(b.shipName) || a.name.localeCompare(b.name)

// The coverage of a fleet and what each loss leaves. `rows` are the `ships` of `loadSystemSensors` that belong to it and `backing` those of the race's fleets at the same point when they are to count, with their switches as saved: they hold up detection, not fire control, and are never lost themselves. `scenario` is as `rangedProviders` takes it with `distanceKm` (null when not stated). Returns:
// - `sensors`: the providers, each with its `loss` (one copy of it gone), gravest first;
// - `kinds`: per kind the fleet mounts or not, `{ key, mounted, unread (how many ships might mount more of it), backing (`{ unknown, unread }`, the sensors of unknown state and the ships that might mount one among `backing`), conditions (a count of each), standing, held, worst (the gravest loss of one sensor, null when nothing contributes), worstEntry }`;
// - `ships`: per ship with a contributing provider, `{ shipId, shipName, className, losses, conditions }`, both by the kinds it has aboard: the loss of all its sensors at once and the states they are in; gravest first;
// - `unread`: the names of the ships the save does not say everything about, whose unknown sensors are not among `sensors`.
export const fleetRedundancy = (rows, { switches = SWITCHES.saved, distanceKm = null, backing = [], ...scenario }) => {
  const entries = rangedProviders(sensorProviders(rows, { switches }), scenario)
  const others = rangedProviders(sensorProviders(backing), scenario).filter((entry) => contributes(entry) && DETECTION_KINDS.includes(entry.kind))
  const grouped = Object.fromEntries(PROVIDER_KINDS.map(({ key }) => [key, [...entries, ...others].filter((entry) => entry.kind === key)]))
  const standings = Object.fromEntries(PROVIDER_KINDS.map(({ key }) => [key, standingOf(grouped[key])]))
  const lossIn = (kind, removed, rest) => lossOf({ before: standings[kind], rest, removed, distanceKm })
  const aboard = entries.map((entry) => Object.assign(entry, { loss: lossIn(entry.kind, [entry], () => [...grouped[entry.kind].filter((other) => other !== entry), ...(entry.spare ? [entry.spare] : [])]) })).sort((a, b) => compareLosses(a.loss, b.loss) || byName(a, b))

  const kinds = PROVIDER_KINDS.map(({ key }) => {
    const group = aboard.filter((entry) => entry.kind === key)
    const sensors = group.filter((entry) => !entry.unread)
    const lent = others.filter((entry) => entry.kind === key && entry.condition === CONDITIONS.unknown)
    const worst = group.find((entry) => entry.loss.effect !== EFFECTS.idle) || null

    return Object.freeze({
      key,
      mounted: sensors.length,
      unread: group.length - sensors.length,
      backing: Object.freeze({ unknown: lent.filter((entry) => !entry.unread).length, unread: lent.filter((entry) => entry.unread).length }),
      conditions: Object.freeze(Object.fromEntries(Object.values(CONDITIONS).map((condition) => [condition, sensors.filter((entry) => entry.condition === condition).length]))),
      standing: standings[key],
      held: heldAt(standings[key], distanceKm),
      worst: worst ? worst.loss : null,
      worstEntry: worst,
    })
  })

  const crews = new Map()

  aboard.forEach((entry) => {
    if (!crews.has(entry.shipId)) crews.set(entry.shipId, [])
    crews.get(entry.shipId).push(entry)
  })

  const ships = [...crews.values()].filter((own) => own.some(contributes)).map((own) => {
    const [{ shipId, shipName, className }] = own
    const byKind = [...new Set(own.map((entry) => entry.kind))].map((kind) => [kind, own.filter((entry) => entry.kind === kind)])
    const losses = Object.fromEntries(byKind.map(([kind, removed]) => [kind, lossIn(kind, removed, () => grouped[kind].filter((entry) => entry.shipId !== shipId))]))
    const [gravest] = Object.values(losses).sort(compareLosses)

    return Object.freeze({ shipId, shipName, className, losses, conditions: Object.fromEntries(byKind.map(([kind, held]) => [kind, [...new Set(held.map((entry) => entry.condition))]])), gravest })
  }).sort((a, b) => compareLosses(a.gravest, b.gravest) || a.shipName.localeCompare(b.shipName))

  return Object.freeze({ sensors: Object.freeze(aboard.filter((entry) => !entry.unread)), kinds: Object.freeze(kinds), ships: Object.freeze(ships), unread: Object.freeze([...new Map(aboard.filter((entry) => entry.unread).map((entry) => [entry.shipId, entry.shipName])).values()]) })
}

// ---------- the other sources of the race ----------

// The IDs of the race's other fleets at the fleet's own point, to within a kilometre.
export const fleetsAtPoint = (sources) => sources.filter(({ place, distanceKm }) => place === 'fleet' && distanceKm < 1).map(({ id }) => id)

const longest = (values) => values.reduce((best, value) => (value > (best === null ? 0 : best) ? value : best), null)

// Everything else of the race in the fleet's system that shares its contacts: other fleets with a working sensor as saved, colonies with tracking stations or ground units with an active sensor, and missiles in flight with a sensor of their own. `{ key, place ('fleet', 'colony' or 'missile'), id, name, active, thermal, em, open, activeRangeKm (the longest stored range), distanceKm (from the fleet) }`, nearest first; `open` lists the kinds only a sensor of unknown state would add.
export const otherSources = ({ system, fleets, fleet }) => {
  const gap = ({ Xcor, Ycor }) => Math.hypot(Xcor - fleet.Xcor, Ycor - fleet.Ycor)
  const named = new Map(fleets.map((entry) => [entry.FleetID, entry]))
  const held = new Map()

  sensorProviders(system.ships.filter((row) => row.FleetID !== fleet.FleetID)).forEach((provider) => {
    if (contributes(provider) && DETECTION_KINDS.includes(provider.kind) && named.has(provider.fleetId)) {
      if (!held.has(provider.fleetId)) held.set(provider.fleetId, [])
      held.get(provider.fleetId).push(provider)
    }
  })

  const others = [...held].map(([id, providers]) => {
    const sure = providers.filter((provider) => provider.condition === CONDITIONS.working)
    const has = (kind) => sure.some((provider) => provider.kind === kind)

    return { key: `fleet-${id}`, place: 'fleet', id, name: named.get(id).FleetName, active: has('active'), thermal: has('thermal'), em: has('em'), open: DETECTION_KINDS.filter((kind) => !has(kind) && providers.some((provider) => provider.kind === kind)), activeRangeKm: longest(sure.filter((provider) => provider.kind === 'active').map((provider) => provider.rangeKm)), distanceKm: gap(named.get(id)) }
  })
  const colonies = system.colonies.map((row) => ({ key: `colony-${row.PopulationID}`, place: 'colony', id: row.PopulationID, name: row.PopName, active: row.GroundRange > 0, thermal: row.Stations * row.StationStrength > 0, em: row.Stations * row.StationStrength > 0, open: [], activeRangeKm: row.GroundRange > 0 ? row.GroundRange : null, distanceKm: gap(row) }))
  const missiles = system.missiles.map((row) => ({ key: `missile-${row.MissileSalvoID}`, place: 'missile', id: row.MissileSalvoID, name: row.Name, active: row.SensorRange > 0, thermal: row.ThermalStrength > 0, em: row.EMStrength > 0, open: [], activeRangeKm: row.SensorRange > 0 ? row.SensorRange : null, distanceKm: gap(row) }))

  return Object.freeze([...others, ...colonies, ...missiles].sort((a, b) => a.distanceKm - b.distanceKm || a.name.localeCompare(b.name) || a.key.localeCompare(b.key)))
}
