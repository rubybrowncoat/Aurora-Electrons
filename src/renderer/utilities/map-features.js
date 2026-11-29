// What the Galaxy Map can mark at each system, read through what the race knows, as the game shows it: ruins and ancient constructs only on bodies the race has surveyed; aether rifts and wrecks in every system it knows (the game counts every one there, whoever left it, and the count says how many are the race's own); the race's own ships, shipyards and waypoints; the alien contacts it holds now; and how many bodies there its species could live on. Keyed by SystemID as a string, with only the systems that have something.

import groupBy from 'lodash/groupBy'
import { systemBodyName } from './aurora'
import { loadSpecies } from './colonization-data'
import { HELD_CONTACT } from './contacts'
import { add, fromDouble, less, ZERO } from './decimal'
import { BODY_CLASS, BODY_TYPE, costFactors, speciesLimits } from './habitability'
import { versionAssumptions } from './map-figures'
import { isKnownNumber, separatedNumber, UNKNOWN_TEXT } from './math'
import { ofRule, registerRule, unavailable } from './provenance'

const rows = (database, sql) => database.query(sql).then(([items]) => items)

// A body the race has surveyed in a system it knows, with what its name needs.
const surveyedBody = (GameID, RaceID) => `inner join FCT_RaceSysSurvey on FCT_RaceSysSurvey.SystemID = FCT_SystemBody.SystemID and FCT_RaceSysSurvey.GameID = ${GameID} and FCT_RaceSysSurvey.RaceID = ${RaceID}
inner join FCT_SystemBodySurveys on FCT_SystemBodySurveys.SystemBodyID = FCT_SystemBody.SystemBodyID and FCT_SystemBodySurveys.RaceID = ${RaceID}
inner join FCT_Star on FCT_Star.StarID = FCT_SystemBody.StarID
left join FCT_SystemBodyName on FCT_SystemBodyName.SystemBodyID = FCT_SystemBody.SystemBodyID and FCT_SystemBodyName.RaceID = ${RaceID}`

const BODY_COLUMNS = 'FCT_SystemBody.SystemID, FCT_SystemBody.SystemBodyID, FCT_SystemBody.BodyClass, FCT_SystemBody.PlanetNumber, FCT_SystemBody.OrbitNumber, FCT_Star.ComponentNumber, FCT_SystemBodyName.Name as SystemBodyName'

// The rules this module implements, each registered once with the game versions it holds for and how far it is checked (utilities/provenance.js).
const FEATURE_VERSIONS = ['3.3.x']

registerRule({
  id: 'map.ruinState',
  versions: FEATURE_VERSIONS,
  units: 'state',
  verification: 'confirmed',
  structure: ['FCT_SystemBody.AbandonedFactories, RuinRaceID', 'FCT_KnownRuinRace'],
  note: 'The state of a ruin as the stored values give it: "found" while the race has not identified the builders, whatever installations are left, as the game shows no count before then; once identified, "used" when no abandoned installations are left and otherwise "identified". An identified ruin with no stored count of installations has no state. What each state means for play is read from the stored values, not checked in the game.',
})

registerRule({
  id: 'map.constructBonus',
  versions: FEATURE_VERSIONS,
  units: '%',
  verification: 'confirmed',
  structure: ['FCT_AncientConstruct.ResearchBonus, Active'],
  note: 'The research bonus of an active ancient construct, the stored multiplier less one in percent. A construct with no stored bonus has none shown.',
})

registerRule({
  id: 'map.dangerFlag',
  versions: FEATURE_VERSIONS,
  units: 'flag',
  verification: 'confirmed',
  structure: ['FCT_RaceSysSurvey.DangerRating', 'FCT_ShipClass.ProtectionValue, MaxSpeed', 'FCT_Ship', 'FCT_Fleet.SystemID'],
  note: 'Whether the protection of the race\'s ships in a system falls short of its danger rating, the protection added as the game\'s decimal and compared without rounding. This is the danger the map shows, not the auto-route avoidance test. A ship that cannot move adds nothing. A system with no ships of the race has a protection of 0; a ship class with no stored protection or speed leaves the protection unknown.',
})

// A ruin's state as a result of 'map.ruinState' (value 'used', 'identified' or 'found'): 'found' while its builders are not known, whatever its hidden count of installations; once they are, unavailable when its installations left are not stored. A ruin with ground forces to study it is identified once its builders are known; construction brigades recover its installations until none are left.
export const ruinState = (ruin) => (!ruin.known ? ofRule({ rule: 'map.ruinState', value: 'found', inputs: { present: ['whether its builders are known'] } }) : Number.isFinite(ruin.factories) ? ofRule({ rule: 'map.ruinState', value: ruin.factories <= 0 ? 'used' : 'identified', inputs: { present: ['the installations left', 'whether its builders are known'] } }) : unavailable({ rule: 'map.ruinState', missing: ['the installations left on the ruin'] }))

// An active construct's research bonus as a result of 'map.constructBonus', in percent; unavailable when no bonus is stored.
export const constructBonus = (construct) => (Number.isFinite(construct.bonus) ? ofRule({ rule: 'map.constructBonus', value: Math.round((construct.bonus - 1) * 100), inputs: { present: ['the construct\'s research bonus'] } }) : unavailable({ rule: 'map.constructBonus', missing: ['the construct\'s research bonus'] }))

// Whether the race's ships in a system fall short of its danger, a result of 'map.dangerFlag' (value true or false): `protection` is the decimal the ships there add up to, null when a ship class there has no stored protection or speed, and the zero decimal where the race has no ships there. The stored protection values are added as the game's own decimal (protectionOf), so ten ships at 0.1 protect exactly 1 and never a float just under it.
export const dangerFlag = (danger, protection) => {
  const missing = [!Number.isFinite(danger) && 'the system\'s danger rating', (protection === null || protection === undefined) && 'the protection of the ships there'].filter(Boolean)

  return missing.length ? unavailable({ rule: 'map.dangerFlag', missing }) : ofRule({ rule: 'map.dangerFlag', value: less(protection, fromDouble(danger)), inputs: { present: ['the danger rating', 'the protection of the ships there'] } })
}

// The protection the ships of one system add up to, as the game adds it: the stored protection of every ship that is above 0 and can move, added as the game's own decimal rather than a floating-point number, so ten ships at 0.1 protect exactly 1. `unknown` counts the ships whose class stores no protection value, or protection above 0 and no speed; when any ship is unknown the protection is null, because the system's protection cannot be told.
const protectionOf = (ships) => {
  let total = ZERO
  let unknown = 0

  ships.forEach((ship) => {
    const protection = isKnownNumber(ship.ProtectionValue) ? Number(ship.ProtectionValue) : null
    const speed = isKnownNumber(ship.MaxSpeed) ? Number(ship.MaxSpeed) : null

    if (protection === null || (protection > 0 && speed === null)) {
      unknown += 1
    } else if (protection > 0 && speed > 0) {
      total = add(total, fromDouble(protection))
    }
  })

  return { protection: unknown ? null : total, unknown }
}

// A protection as the map writes it: the exact decimal the game adds, at every digit it holds, so a protection of 4.6 under a danger of 5 reads as the shortfall it is and never as the whole unit it would round to. The whole part carries the separator; a protection that is not stored reads as a dash.
export const protectionText = (protection, separator = '\'') => {
  if (!protection) {
    return UNKNOWN_TEXT
  }

  const digits = String(protection.m < 0n ? -protection.m : protection.m)
  const whole = protection.s === 0 ? digits : digits.length > protection.s ? digits.slice(0, -protection.s) : '0'
  const fraction = protection.s === 0 ? '' : digits.slice(-protection.s).padStart(protection.s, '0')

  return `${protection.m < 0n ? '-' : ''}${separatedNumber(whole, separator)}${fraction ? `.${fraction}` : ''}`
}

// Alien races as the race regards them, by FCT_AlienRace.ContactStatus, and the order a system with contacts of several shows them in: the most threatening first. A race not yet identified comes after the hostile.
const CONTACT_STATUSES = ['hostile', 'neutral', 'friendly', 'allied', 'civilian']

export const CONTACT_ORDER = ['hostile', 'unknown', 'neutral', 'friendly', 'allied', 'civilian']

export const NO_FEATURES = Object.freeze({ ruins: [], constructs: [], rifts: 0, wrecks: 0, ownWrecks: 0, protection: ZERO, military: 0, ships: 0, shipyards: 0, waypoints: 0, contacts: [] })

// The protection, military ship count and ship count of every system that holds ships of the race, from the stored ships and their classes. Military ships are those of a class not marked commercial, survey ships included; a ship of a civilian shipping line is no ship of the race's own fleets.
export const loadShipProtection = async (database, { GameID, RaceID }) => {
  const ships = await rows(database, `select FCT_Fleet.SystemID, FCT_Ship.ShippingLineID, FCT_ShipClass.ProtectionValue, FCT_ShipClass.MaxSpeed, FCT_ShipClass.Commercial
from FCT_Ship
inner join FCT_Fleet on FCT_Fleet.FleetID = FCT_Ship.FleetID
inner join FCT_ShipClass on FCT_ShipClass.ShipClassID = FCT_Ship.ShipClassID
where FCT_Ship.GameID = ${GameID} and FCT_Ship.RaceID = ${RaceID} and FCT_Ship.Destroyed = 0`)

  return Object.values(groupBy(ships, 'SystemID')).map((systemShips) => {
    const { protection, unknown } = protectionOf(systemShips)

    return { SystemID: systemShips[0].SystemID, protection: unknown ? null : protection, military: systemShips.filter((ship) => ship.ShippingLineID === 0 && ship.Commercial === 0).length, ships: systemShips.filter((ship) => ship.ShippingLineID === 0).length }
  })
}

export const loadMapFeatures = async (database, { GameID, RaceID }) => {
  const [ruins, constructs, rifts, wrecks, ships, shipyards, waypoints, contacts] = await Promise.all([
    rows(database, `select ${BODY_COLUMNS}, DIM_Ruin.Description as Ruin, FCT_SystemBody.AbandonedFactories, FCT_RuinRace.Name as RuinRaceName, FCT_KnownRuinRace.RuinRaceID is not null as Known
from FCT_SystemBody
${surveyedBody(GameID, RaceID)}
left join DIM_Ruin on DIM_Ruin.RuinID = FCT_SystemBody.RuinID
left join FCT_RuinRace on FCT_RuinRace.RuinRaceID = FCT_SystemBody.RuinRaceID and FCT_RuinRace.GameID = FCT_SystemBody.GameID
left join FCT_KnownRuinRace on FCT_KnownRuinRace.RuinRaceID = FCT_SystemBody.RuinRaceID and FCT_KnownRuinRace.GameID = FCT_SystemBody.GameID and FCT_KnownRuinRace.RaceID = ${RaceID}
where FCT_SystemBody.GameID = ${GameID} and FCT_SystemBody.RuinID > 0`),
    rows(database, `select ${BODY_COLUMNS}, FCT_AncientConstruct.Active, FCT_AncientConstruct.ResearchBonus, DIM_ResearchField.FieldName
from FCT_AncientConstruct
inner join FCT_SystemBody on FCT_SystemBody.SystemBodyID = FCT_AncientConstruct.SystemBodyID
${surveyedBody(GameID, RaceID)}
left join DIM_ResearchField on DIM_ResearchField.ResearchFieldID = FCT_AncientConstruct.ResearchField
where FCT_AncientConstruct.GameID = ${GameID}`),
    rows(database, `select FCT_AetherRift.SystemID, count(*) as Rifts
from FCT_AetherRift
inner join FCT_RaceSysSurvey on FCT_RaceSysSurvey.SystemID = FCT_AetherRift.SystemID and FCT_RaceSysSurvey.GameID = FCT_AetherRift.GameID and FCT_RaceSysSurvey.RaceID = ${RaceID}
where FCT_AetherRift.GameID = ${GameID}
group by FCT_AetherRift.SystemID`),
    rows(database, `select FCT_Wrecks.SystemID, count(*) as Wrecks, sum(FCT_Wrecks.RaceID = ${RaceID}) as Own
from FCT_Wrecks
inner join FCT_RaceSysSurvey on FCT_RaceSysSurvey.SystemID = FCT_Wrecks.SystemID and FCT_RaceSysSurvey.GameID = FCT_Wrecks.GameID and FCT_RaceSysSurvey.RaceID = ${RaceID}
where FCT_Wrecks.GameID = ${GameID}
group by FCT_Wrecks.SystemID`),
    // The game's protection for a system adds up the protection value of each ship there that has one and can move; the stored values are added as the game's decimal (loadShipProtection), not by SQLite's floating-point sum.
    loadShipProtection(database, { GameID, RaceID }),
    rows(database, `select FCT_Population.SystemID, count(*) as Shipyards
from FCT_Shipyard
inner join FCT_Population on FCT_Population.PopulationID = FCT_Shipyard.PopulationID
where FCT_Shipyard.GameID = ${GameID} and FCT_Shipyard.RaceID = ${RaceID}
group by FCT_Population.SystemID`),
    rows(database, `select FCT_Waypoint.SystemID, count(*) as Waypoints from FCT_Waypoint where FCT_Waypoint.GameID = ${GameID} and FCT_Waypoint.RaceID = ${RaceID} group by FCT_Waypoint.SystemID`),
    // Contacts the race holds now: the game updates each one it still detects to the current time. One contact can have a row for each way it is detected.
    rows(database, `select FCT_Contacts.SystemID, FCT_AlienRace.ContactStatus, count(distinct FCT_Contacts.ContactType || ':' || FCT_Contacts.ContactID) as Contacts
from FCT_Contacts
inner join FCT_Game on FCT_Game.GameID = FCT_Contacts.GameID
left join FCT_AlienRace on FCT_AlienRace.GameID = FCT_Contacts.GameID and FCT_AlienRace.ViewRaceID = ${RaceID} and FCT_AlienRace.AlienRaceID = FCT_Contacts.ContactRaceID
where FCT_Contacts.GameID = ${GameID} and FCT_Contacts.DetectRaceID = ${RaceID} and FCT_Contacts.ContactRaceID != ${RaceID} and ${HELD_CONTACT}
group by FCT_Contacts.SystemID, FCT_AlienRace.ContactStatus`),
  ])

  const features = {}
  const of = (systemId) => {
    const id = String(systemId)

    features[id] = features[id] || { ...NO_FEATURES, ruins: [], constructs: [], contacts: [] }

    return features[id]
  }

  ruins.forEach((row) => of(row.SystemID).ruins.push({ body: systemBodyName(row), ruin: row.Ruin || 'Ruins', race: row.Known ? row.RuinRaceName : null, known: Boolean(row.Known), factories: row.Known && Number.isFinite(row.AbandonedFactories) ? row.AbandonedFactories : null }))
  constructs.forEach((row) => of(row.SystemID).constructs.push({ body: systemBodyName(row), active: Boolean(row.Active), field: row.FieldName || 'an unknown field', bonus: Number.isFinite(row.ResearchBonus) ? row.ResearchBonus : null }))
  rifts.forEach((row) => {
    of(row.SystemID).rifts = row.Rifts
  })
  wrecks.forEach((row) => Object.assign(of(row.SystemID), { wrecks: row.Wrecks, ownWrecks: row.Own || 0 }))
  ships.forEach((row) => Object.assign(of(row.SystemID), { protection: row.protection, military: row.military, ships: row.ships }))
  shipyards.forEach((row) => {
    of(row.SystemID).shipyards = row.Shipyards
  })
  waypoints.forEach((row) => {
    of(row.SystemID).waypoints = row.Waypoints
  })
  contacts.forEach((row) => of(row.SystemID).contacts.push({ status: CONTACT_STATUSES[row.ContactStatus] || 'unknown', count: row.Contacts }))
  Object.values(features).forEach((system) => system.contacts.sort((a, b) => CONTACT_ORDER.indexOf(a.status) - CONTACT_ORDER.indexOf(b.status)))

  return Object.freeze(features)
}

// The bands of colony cost the game counts in a system's summary: habitable under 2, low cost under 3 and medium cost under 5. The game scales each by the race's colonisation tech; the costs here leave the tech out, which comes to the same.
export const COLONY_COST_BANDS = [2, 3, 5]

// The Galaxy Map's own options for each band, as the race stores them (FCT_Race, the normal-gravity column then the include-low-gravity one of each band): the game draws a band's count badge by them, and the layer follows them, not the tactical map's colouring options (chkShowBodyColours, chkCCIncludeLowG, chkGasGiantColour), which only paint body discs. The query in `loadHabitability` names the six columns in full, as the capability scan reads them from the text.
const BAND_OPTION_COLUMNS = Object.freeze([['chkHabRangeWorlds', 'chkHabRangeWorldsLowG'], ['chkLowCCNormalG', 'chkLowCCLowG'], ['chkMediumCCNormalG', 'chkMediumCCLowG']])

const flagOf = (value) => Number.isFinite(value) && value !== 0

const bandOptions = (row) => Object.freeze(BAND_OPTION_COLUMNS.map(([normalOnly, lowToo]) => Object.freeze({ normalGravityOnly: Boolean(row) && flagOf(row[normalOnly]), includeLowGravity: Boolean(row) && flagOf(row[lowToo]) })))

// Which of a band's two counts the game shows: the bodies at normal gravity (at or above the species' minimum) when that is the only option on, every body when the low-gravity option is on. With neither on the game draws no badge for the band; the layer then counts every body, so the band stays on the map.
const bandBasis = ({ normalGravityOnly, includeLowGravity }) => (normalGravityOnly && !includeLowGravity ? 'normal' : 'all')

const BASIS_WORDS = Object.freeze({ normal: 'normal gravity only', all: 'all gravities' })

const optionWords = (options) => (options.normalGravityOnly || options.includeLowGravity ? BASIS_WORDS[bandBasis(options)] : `${BASIS_WORDS.all}, neither option set`)

// The words for how the race's Galaxy Map options shape each band's count, for the legend: `options` is `loadHabitability`'s `options`.
export const bandBasisNote = ({ bands }) => `Each band follows the Galaxy Map's options for it (${COLONY_COST_BANDS.map((limit, band) => `under ${limit}: ${optionWords(bands[band])}`).join('; ')}); normal gravity is at or above the species' minimum, gas giants and bodies too heavy for the species are not counted, and the cost is the cost now, not the worst over the orbit that the game's own option can use`

// How many bodies of each known system fall in each band, as the game's Galaxy Map counts them for the species the race lives as (its capital's, else its largest): every body's cost now, but for the bodies it can't colonise at all (gas giants, fixed bodies and those too heavy for the species). Returns { species, systems, gaps, options }: the species' name, null for a race without one; per SystemID as a string { normal, all }, the count per band of the bodies at or above the species' minimum gravity and of all of them, only for systems with a body in a band; per SystemID as a string the number of bodies whose cost can't be told because the save lacks an input it needs (a body whose test the missing value leaves undecided, or a gas with no stored amount), only for systems with such a body (their counts and bands are lower bounds); and the race's Galaxy Map options { bands: [{ normalGravityOnly, includeLowGravity }] } per band, which choose between the two counts (`bandCounts`) and which `bandBasisNote` words.
export const loadHabitability = async (database, { GameID, RaceID }) => {
  const [species, [capital], [race]] = await Promise.all([
    loadSpecies(database, { GameID, RaceID }),
    rows(database, `select FCT_Population.SpeciesID from FCT_Population where FCT_Population.GameID = ${GameID} and FCT_Population.RaceID = ${RaceID} and FCT_Population.Capital = 1`),
    rows(database, `select FCT_Race.chkHabRangeWorlds, FCT_Race.chkHabRangeWorldsLowG, FCT_Race.chkLowCCNormalG, FCT_Race.chkLowCCLowG, FCT_Race.chkMediumCCNormalG, FCT_Race.chkMediumCCLowG from FCT_Race where FCT_Race.GameID = ${GameID} and FCT_Race.RaceID = ${RaceID}`),
  ])
  const options = Object.freeze({ bands: bandOptions(race) })
  const chosen = (capital && species.find((row) => row.SpeciesID === capital.SpeciesID)) || species[0]

  if (!chosen) {
    return Object.freeze({ species: null, systems: {}, gaps: {}, options })
  }

  const limits = speciesLimits(chosen)
  const top = COLONY_COST_BANDS[COLONY_COST_BANDS.length - 1]
  // The tidal multiplier of the filters (see costFactors): a moon never takes it and a body not tidally locked neither; a body whose lock or class the save lacks, and could be a locked planet, takes the widest reading (×5), so it is kept (and counted as a gap) unless even that excludes it.
  const tidal = `(case when FCT_SystemBody.BodyClass = ${BODY_CLASS.MOON} then 1 when FCT_SystemBody.TidalLock is not null and not FCT_SystemBody.TidalLock then 1 else 5 end)`
  // Besides the bodies the game can't colonise, this leaves out those whose temperature or pressure alone put them past the last band: each factor is a floor under the cost (see costFactors). On a 2,300-system galaxy that keeps a third of the bodies, and they come one row per system, packed in a string: 0.8 seconds, where a row per body took 4.
  // The filters keep a body below the species' minimum gravity: the Galaxy Map counts it when a band's low-gravity option is on, and the counts split on it afterwards.
  const filters = `FCT_SystemBody.BodyTypeID not in (${BODY_TYPE.GAS_GIANT}, ${BODY_TYPE.SUPERJOVIAN}) and FCT_SystemBody.FixedBody = 0 and FCT_SystemBody.Gravity <= ${limits.MaximumGravity}
and (FCT_SystemBody.AtmosPress <= ${limits.MaximumPressure} or FCT_SystemBody.AtmosPress < ${top * limits.MaximumPressure})
and FCT_SystemBody.SurfaceTemp > ${limits.MinimumTemperature} - ${top * limits.TemperatureDeviation} * ${tidal}
and FCT_SystemBody.SurfaceTemp < ${limits.MaximumTemperature} + ${top * limits.TemperatureDeviation} * ${tidal}`
  const where = `FCT_SystemBody.GameID = ${GameID} and ${filters}`
  // The fields a body is packed with: a null among them drops the body from the packed string. A moon's tidal lock cannot change its cost, so a moon with none stored is packed as not locked.
  const fields = `FCT_SystemBody.SystemBodyID || ',' || FCT_SystemBody.BodyClass || ',' || (case when FCT_SystemBody.BodyClass = ${BODY_CLASS.MOON} then coalesce(FCT_SystemBody.TidalLock, 0) else FCT_SystemBody.TidalLock end) || ',' || FCT_SystemBody.AtmosPress || ',' || FCT_SystemBody.HydroExt || ',' || FCT_SystemBody.HydroID || ',' || FCT_SystemBody.Gravity || ',' || FCT_SystemBody.SurfaceTemp`
  const known = `inner join FCT_RaceSysSurvey on FCT_RaceSysSurvey.SystemID = FCT_SystemBody.SystemID and FCT_RaceSysSurvey.GameID = ${GameID} and FCT_RaceSysSurvey.RaceID = ${RaceID}`
  const [packed, gases, undecided, gasGaps] = await Promise.all([
    rows(database, `select FCT_SystemBody.SystemID, group_concat(${fields}, ';') as Bodies
from FCT_SystemBody
${known}
where ${where}
group by FCT_SystemBody.SystemID`),
    rows(database, `select FCT_AtmosphericGas.SystemBodyID, FCT_AtmosphericGas.AtmosGasID, FCT_AtmosphericGas.AtmosGasPercentage, FCT_AtmosphericGas.GasAtm, FCT_AtmosphericGas.FrozenOut, DIM_Gases.DangerousOxygen, DIM_Gases.DangerousPPMOxygen, DIM_Gases.DangerousMethane, DIM_Gases.DangerousPPMMethane, DIM_Gases.DangerousSulphur, DIM_Gases.DangerousPPMSulphur, DIM_Gases.DangerousAmmonia, DIM_Gases.DangerousPPMAmmonia
from FCT_AtmosphericGas
inner join DIM_Gases on DIM_Gases.GasID = FCT_AtmosphericGas.AtmosGasID
inner join FCT_SystemBody on FCT_SystemBody.SystemBodyID = FCT_AtmosphericGas.SystemBodyID
${known}
where ${where}`),
    // Bodies the filters above neither keep nor drop: a missing value leaves a test undecided, or the packing loses a field.
    rows(database, `select FCT_SystemBody.SystemID, count(*) as Bodies
from FCT_SystemBody
${known}
where FCT_SystemBody.GameID = ${GameID} and (((${filters}) is null) or ((${filters}) and ((${fields}) is null)))
group by FCT_SystemBody.SystemID`),
    // The bodies that pass the filters, whole in every packed field, with a gas whose amounts or danger the save lacks: their cost is not told, so they stay out of the band counts.
    rows(database, `select distinct FCT_SystemBody.SystemID, FCT_SystemBody.SystemBodyID
from FCT_AtmosphericGas
left join DIM_Gases on DIM_Gases.GasID = FCT_AtmosphericGas.AtmosGasID
inner join FCT_SystemBody on FCT_SystemBody.SystemBodyID = FCT_AtmosphericGas.SystemBodyID
${known}
where ${where} and (${fields}) is not null and (FCT_AtmosphericGas.GasAtm is null or FCT_AtmosphericGas.AtmosGasPercentage is null or FCT_AtmosphericGas.FrozenOut is null or DIM_Gases.GasID is null or DIM_Gases.DangerousOxygen is null or DIM_Gases.DangerousPPMOxygen is null or DIM_Gases.DangerousMethane is null or DIM_Gases.DangerousPPMMethane is null or DIM_Gases.DangerousSulphur is null or DIM_Gases.DangerousPPMSulphur is null or DIM_Gases.DangerousAmmonia is null or DIM_Gases.DangerousPPMAmmonia is null)`),
  ])
  const gaps = {}
  const gasGapped = new Set(gasGaps.map(({ SystemBodyID }) => SystemBodyID))

  undecided.forEach(({ SystemID, Bodies }) => {
    gaps[SystemID] = (gaps[SystemID] || 0) + Bodies
  })
  gasGaps.forEach(({ SystemID }) => {
    gaps[SystemID] = (gaps[SystemID] || 0) + 1
  })
  const atmospheres = groupBy(gases, 'SystemBodyID')
  const systems = {}

  // A system whose every body lost a packed field comes back with nothing packed: its bodies are in `gaps`.
  packed.filter(({ Bodies }) => Bodies).forEach(({ SystemID, Bodies }) => {
    const all = COLONY_COST_BANDS.map(() => 0)
    const normal = COLONY_COST_BANDS.map(() => 0)

    Bodies.split(';').forEach((text) => {
      const [id, BodyClass, TidalLock, AtmosPress, HydroExt, HydroID, Gravity, SurfaceTemp] = text.split(',').map(Number)

      if (gasGapped.has(id)) {
        return
      }

      const { cost } = costFactors({ BodyClass, TidalLock, AtmosPress, HydroExt, HydroID, Gravity, Atmosphere: atmospheres[id] || [] }, limits, SurfaceTemp)
      const band = COLONY_COST_BANDS.findIndex((limit) => cost < limit)

      if (band >= 0) {
        all[band] += 1
        normal[band] += Gravity >= limits.MinimumGravity ? 1 : 0
      }
    })

    if (all.some(Boolean)) {
      systems[SystemID] = Object.freeze({ normal, all })
    }
  })

  return Object.freeze({ species: chosen.SpeciesName, systems: Object.freeze(systems), gaps: Object.freeze(gaps), options })
}

// The colony cost of the three rules below is the planner's own (utilities/habitability.js). The bands are counted as the game's Galaxy Map counts them, for the species the race lives as, by the Galaxy Map's own options for each band; the tactical map's gravity gate is not used. The game's option to count by the worst cost over the orbit is not followed: the cost is the cost now.
const COST_VERSIONS = ['3.3.x']

registerRule({
  id: 'map.bestBand',
  versions: COST_VERSIONS,
  units: 'band',
  verification: 'estimated',
  structure: ['FCT_SystemBody.Gravity, SurfaceTemp, AtmosPress, HydroExt, HydroID, TidalLock, BodyClass', 'FCT_AtmosphericGas', 'FCT_Species', 'FCT_Population.SpeciesID, Capital', 'FCT_Race.chkHabRangeWorlds, chkHabRangeWorldsLowG, chkLowCCNormalG, chkLowCCLowG, chkMediumCCNormalG, chkMediumCCLowG'],
  note: 'The lowest colony-cost band (under 2, 3 or 5) a system has a body in, for the species the race lives as, before colonisation technology. The cost is the planner\'s colony cost for the species\' breathing gas, which matches the infrastructure stored for populated colonies of every breathing gas the saves hold; the band counts themselves are not compared with the game\'s own. A band counts the bodies chosen by the options the game\'s Galactic Map has for that band: those at or above the species\' minimum gravity when only the normal-gravity option is on, every body when the low-gravity option is on or neither is. The cost is the cost now; the game\'s option to count by the worst cost over the orbit is not followed. The species falls back to the race\'s largest when its capital has none. While the colony costs are not read, or without a species, the band is unknown, which is not the same as no body under 5.',
})

registerRule({
  id: 'map.bodiesByCost',
  versions: COST_VERSIONS,
  units: 'bodies',
  verification: 'estimated',
  structure: ['FCT_SystemBody', 'FCT_AtmosphericGas', 'FCT_Species', 'FCT_Race.chkHabRangeWorlds, chkHabRangeWorldsLowG, chkLowCCNormalG, chkLowCCLowG, chkMediumCCNormalG, chkMediumCCLowG'],
  note: 'How many bodies of a system fall in each colony-cost band, each counted in the lowest band it fits. The cost and the game\'s Galactic Map options for each band are as for the best band; where a band counts every body and fewer are at normal gravity, the count at normal gravity follows in brackets.',
})

registerRule({
  id: 'map.legendCounts',
  versions: COST_VERSIONS,
  units: 'systems',
  verification: 'estimated',
  structure: ['FCT_SystemBody', 'FCT_AtmosphericGas', 'FCT_Species', 'FCT_Race.chkHabRangeWorlds, chkHabRangeWorldsLowG, chkLowCCNormalG, chkLowCCLowG, chkMediumCCNormalG, chkMediumCCLowG'],
  note: 'How many systems have each colony-cost band as their best, and how many have no body under the last band. The cost and the game\'s Galactic Map options for each band are as for the best band.',
})

// A system's count per band of COLONY_COST_BANDS as the Galaxy Map's options for each band choose it (`bandBasis`), null for a system with no body in a band: `habitability` is `loadHabitability`'s answer.
const bandCounts = (habitability, systemId) => {
  const counts = habitability.systems[systemId]

  return counts ? COLONY_COST_BANDS.map((_limit, band) => counts[bandBasis(habitability.options.bands[band])][band]) : null
}

// Every system's `bandCounts`, for the systems that have a body in a band.
export const allBandCounts = (habitability) => Object.fromEntries(Object.keys(habitability.systems).map((systemId) => [systemId, bandCounts(habitability, systemId)]))

// The index in COLONY_COST_BANDS of the lowest band system `systemId` has a body in (by `bandCounts`), -1 for none (no body under the last band), or null when the bands can't be told: `habitability` is `loadHabitability`'s answer. A system with a body whose cost can't be told (`gaps`) has a known band only when it already has a body in the lowest one, which nothing can beat. The markers read it once `legendCounts` is available (the 'map.bestBand' rule).
export const bestBandIndex = (habitability, systemId) => {
  const counts = bandCounts(habitability, systemId)
  const band = counts ? counts.findIndex(Boolean) : -1

  return habitability.gaps[systemId] && band !== 0 ? null : band
}

// What stops the colony costs being read, or null when they are: `habitability` is `loadHabitability`'s answer, or null while it loads or after it failed, and `reason` the page's words for it.
const costGap = (habitability, reason) => (habitability && habitability.species ? null : reason || 'the race\'s colony costs')

const COSTS_READ = ['the species\' colony costs']

const BODY_GAP = 'a stored value a body\'s colony cost needs (temperature, pressure, gravity, water, tidal lock or a gas\'s amounts)'

// A system's bodies by colony cost as a result of 'map.bodiesByCost': the value is the text, '' where no body falls in a band, and the result is unavailable while the costs are not read or for a system with a body whose cost can't be told. Each band counts the bodies not already in a lower one, by the Galaxy Map's options for the band: a band that counts the bodies at normal gravity only says so, and one that counts every body gives the count at normal gravity after it when that is fewer.
export const bodiesByCost = (habitability, systemId, { reason = null, version = null } = {}) => {
  const gap = costGap(habitability, reason)
  const assumptions = versionAssumptions('map.bodiesByCost', version)

  if (gap) {
    return unavailable({ rule: 'map.bodiesByCost', missing: [gap], assumptions })
  }

  if (habitability.gaps[systemId]) {
    return unavailable({ rule: 'map.bodiesByCost', missing: [BODY_GAP], present: COSTS_READ, assumptions })
  }

  const counts = habitability.systems[systemId]
  const parts = COLONY_COST_BANDS.map((limit, band) => {
    const basis = counts ? bandBasis(habitability.options.bands[band]) : 'all'
    const bodies = counts ? counts[basis][band] : 0
    const atNormal = counts ? counts.normal[band] : 0

    return { limit, bodies, suffix: basis === 'normal' ? ' at normal gravity' : bodies === atNormal ? '' : ` (${atNormal} at normal gravity)` }
  }).filter((part) => part.bodies)
  const text = parts.map((part, index) => `${part.bodies} ${index ? 'more ' : ''}under ${part.limit}${part.suffix}`).join(', ')

  return ofRule({ rule: 'map.bodiesByCost', value: text, inputs: { present: COSTS_READ }, assumptions })
}

// How many of `rows` (the map's systems, each with an `id`) have each band as their best, as a result of 'map.legendCounts' with the value { bands, none, unknown }: `unknown` counts the systems whose best band can't be told (`bestBandIndex`), which are in none of the others. Unavailable while the costs are not read.
export const legendCounts = (habitability, rows, { reason = null, version = null } = {}) => {
  const gap = costGap(habitability, reason)
  const assumptions = versionAssumptions('map.legendCounts', version)

  if (gap) {
    return unavailable({ rule: 'map.legendCounts', missing: [gap], assumptions })
  }

  const bands = COLONY_COST_BANDS.map(() => 0)
  let none = 0
  let unknown = 0

  rows.forEach((row) => {
    const band = bestBandIndex(habitability, row.id)

    if (band === null) {
      unknown += 1
    } else if (band < 0) {
      none += 1
    } else {
      bands[band] += 1
    }
  })

  return ofRule({ rule: 'map.legendCounts', value: { bands, none, unknown }, inputs: unknown ? { present: COSTS_READ, missing: [BODY_GAP] } : { present: COSTS_READ }, assumptions })
}
