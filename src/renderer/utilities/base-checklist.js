// The frontier support checklist of a prospective base: for a body the player names and a roster of ships the player means to station there, what the location gives now and what it lacks, item by item, against the player's own thresholds. Maintenance capacity is weighed against the tonnage of the whole roster with the ships already there, repair against the largest single ship, and the supplies, the shore leave, the protection and the services each on their own: a shortfall of one is never made good by another. A service the player plans, or one the colony has queued, is prospective and never counts as present; a deposit the race has not surveyed and a protection the save cannot settle stay unknown.
//
// The roster and the thresholds are a typed record of the scenario repository (utilities/scenario-records.js) of kind `base.checklist`, kept in the campaign's scenario file for the race and by default for the branch only. Its payload is `{ base, roster, thresholds, planned, note }`: `base` is the body (a reference `{ type, id, name, systemId, systemName, origin, confirmed }` in the shape the reserve records keep, utilities/resource-reserves.js), `roster` the lines `{ class, count }` with `class` a reference of the same shape, `thresholds` `{ coverage, runwayYears, fuel }` and `planned` the services the player means to add. The record's links are the body, then each line's class, in order. A body is held by the time the race discovered it, as a station's body is (utilities/fleet-stations.js); a class, which the save dates nowhere, by the player's confirmation alone. A class that is not held leaves its line unknown, never empty. Nothing here gives the game an order or writes to the save.
//
// The rules of the game it rests on: a ship is maintained where a colony with maintenance facilities or a ship with an undamaged maintenance module lies within one unit on both axes, in its system (utilities/maintenance-pools.js); a ship that tracks deployment (planned deployment above 0) recovers its shore leave clock ten times faster, scaled by the crew aboard, while it sits at a colony of its race of at least 0.05 million people or by a fleet of its race holding a ship with an undamaged recreational module, in the same system within one unit on both axes and not under a Training command; and with the No Overhauls option on, no ship draws upkeep. Evidence: docs/plans/backlog/evidence/AE-099-01.md.

import { MINERALS } from './minerals'
import { MSP_MINERALS } from './logistics'
import { isSkipped, shipFigures, skippedColumn, undamagedCount, withinUnits } from './maintenance-pools'
import { checkLink, failure, mayWrite, resolveLink } from './history-milestones'
import { STATION_TARGETS, VERDICTS, verdictOf } from './fleet-stations'
import { RESERVE_TARGETS } from './resource-reserves'
import { yardEligibility } from './refits'
import { avoidance } from './route-plan'
import { linkTo } from './deep-links'
import { registerRule } from './provenance'

export { scopeOf } from './history-milestones'

export const CHECKLIST_KIND = 'base.checklist'
const CHECKLIST_SCHEMA = 1
export const NOTE_LENGTH = 200
export const ROSTER_LINES = 20
export const MAX_COUNT = 9999
export const MAX_RUNWAY_YEARS = 100

// DIM_ComponentType: Recreational Module.
export const RECREATIONAL_MODULE = 57
// The population, in millions, of a colony that is a shore leave location.
export const SHORE_LEAVE_POPULATION = 0.05

// The services a base can offer, in the order the checklist lists them.
export const SERVICE_KEYS = Object.freeze(['maintenance', 'resupply', 'refuel', 'ordnance', 'repair', 'recreation'])

// The player's thresholds when none are kept: every ton maintained, a year of supplies, and no fuel figure asked for.
export const THRESHOLD_DEFAULTS = Object.freeze({ coverage: 1, runwayYears: 1, fuel: null })

// The kinds of object a record names, in the shape of the milestones' `LINK_TYPES`, which the link check reads.
export const BASE_TARGETS = Object.freeze({ body: STATION_TARGETS.body, class: RESERVE_TARGETS.class })

const VERSIONS = ['3.3.x']

registerRule({
  id: 'baseChecklist.verdict',
  versions: VERSIONS,
  units: 't, MSP, L',
  verification: 'estimated',
  structure: ['logistics.maintenancePool', 'FCT_ShipClass.Size, Cost, Commercial, ProtectionValue, PlannedDeployment', 'FCT_PopulationInstallations and DIM_PlanetaryInstallation (MassRefuelling, MaintenanceValue, CargoShuttleValue, MassOrdnanceTransfer)', 'FCT_IndustrialProjects (installations queued)', 'FCT_Shipyard', 'FCT_RaceSysSurvey.DangerRating', 'FCT_MineralDeposit and FCT_SystemBodySurveys'],
  note: 'The checklist of a prospective base: the maintenance capacity of the location against the tonnage of the ships there and the whole roster, the repair yards against the largest ship of the roster alone, the supplies against the player\'s runway and fuel thresholds, shore leave by a populated colony or a recreational module nearby, and the protection value of the race\'s ships in the system against its danger rating. A service planned or queued is prospective and does not count.',
  assumptions: ['The roster sits at the body\'s saved coordinates', 'The maintenance figures are those of the location now, with the roster added at ordinary upkeep'],
})

const hasOwn = (object, key) => Object.prototype.hasOwnProperty.call(object, key)

const isObject = (value) => value !== null && typeof value === 'object' && !Array.isArray(value)

const isText = (value) => typeof value === 'string' && value.trim() !== ''

const isNumber = (value) => typeof value === 'number' && Number.isFinite(value)

const copyOf = (value) => JSON.parse(JSON.stringify(value))

const numberOrNull = (value) => (isNumber(value) ? value : null)

const flagOf = (value) => (value === null || value === undefined ? null : Number(value) > 0)

// ---- The reads -------------------------------------------------------------------------------------------------------

const CLASS_SQL = `select FCT_ShipClass.ShipClassID, FCT_ShipClass.ClassName, FCT_ShipClass.HullDescriptionID, FCT_ShipClass.Size, FCT_ShipClass.Cost, FCT_ShipClass.Commercial, FCT_ShipClass.ProtectionValue, FCT_ShipClass.PlannedDeployment, ${skippedColumn()} from FCT_ShipClass where FCT_ShipClass.GameID = :GameID and FCT_ShipClass.RaceID = :RaceID order by FCT_ShipClass.ClassName`

// The race's ship classes, as a Map of id to the row a roster line names: the link row of a class (`RESERVE_TARGETS.class`) with the size in hull spaces, the cost, the commercial flag, the protection value and the planned deployment in months, null where the save gives none, and `skipped`, whether maintenance leaves its ships out.
export const loadChecklistClasses = async (database, { GameID, RaceID }) => {
  const [rows] = await database.query(CLASS_SQL, { replacements: { GameID, RaceID } })

  return new Map(rows.map((source) => {
    const row = { ...RESERVE_TARGETS.class.row(source), sizeHS: numberOrNull(source.Size), cost: numberOrNull(source.Cost), commercial: source.Commercial === null || source.Commercial === undefined ? null : Number(source.Commercial) === 1, protection: numberOrNull(source.ProtectionValue), deployment: numberOrNull(source.PlannedDeployment), skipped: isSkipped(source) }

    return [row.id, Object.freeze(row)]
  }))
}

const SERVICE_COLUMNS = 'max(case when DIM_PlanetaryInstallation.MassRefuelling > 0 then 1 else 0 end) as Refuel, max(case when DIM_PlanetaryInstallation.MaintenanceValue > 0 then 1 else 0 end) as Maintenance, max(case when DIM_PlanetaryInstallation.MaintenanceValue > 0 or DIM_PlanetaryInstallation.CargoShuttleValue > 0 then 1 else 0 end) as Resupply, max(case when DIM_PlanetaryInstallation.MassOrdnanceTransfer > 0 then 1 else 0 end) as Ordnance'

const servicesOf = (row) => ({ maintenance: flagOf(row.Maintenance), resupply: flagOf(row.Resupply), refuel: flagOf(row.Refuel), ordnance: flagOf(row.Ordnance) })

const RECREATION_SQL = `select FCT_Ship.ShipID, FCT_Fleet.FleetID, FCT_Fleet.FleetName, FCT_Fleet.SystemID, FCT_Fleet.Xcor, FCT_Fleet.Ycor, ${undamagedCount(RECREATIONAL_MODULE)} as Modules from FCT_Ship inner join FCT_ShipClass on FCT_ShipClass.ShipClassID = FCT_Ship.ShipClassID inner join FCT_Fleet on FCT_Fleet.FleetID = FCT_Ship.FleetID where FCT_Ship.GameID = :GameID and FCT_Ship.RaceID = :RaceID and FCT_Ship.ShipClassID in (select FCT_ClassComponent.ClassID from FCT_ClassComponent inner join FCT_ShipDesignComponents on FCT_ShipDesignComponents.SDComponentID = FCT_ClassComponent.ComponentID where FCT_ClassComponent.GameID = :GameID and FCT_ShipDesignComponents.ComponentTypeID = ${RECREATIONAL_MODULE})`

const MSP_MINERAL_IDS = MSP_MINERALS.map((mineral) => MINERALS.find((item) => item.name === mineral.name).id)

// The fleets of the race with ships of a class that has a recreational module: { FleetID, FleetName, SystemID, Xcor, Ycor, modules }. `modules` are the undamaged ones, null where the save cannot tell.
export const loadRecreation = async (database, { GameID, RaceID }) => {
  const [ships] = await database.query(RECREATION_SQL, { replacements: { GameID, RaceID } })
  const fleets = new Map()

  ships.forEach((ship) => {
    const fleet = fleets.get(ship.FleetID) || { FleetID: ship.FleetID, FleetName: ship.FleetName, SystemID: ship.SystemID, Xcor: ship.Xcor, Ycor: ship.Ycor, modules: 0 }

    fleet.modules = fleet.modules === null || !isNumber(ship.Modules) ? null : fleet.modules + ship.Modules
    fleets.set(ship.FleetID, fleet)
  })

  return Object.freeze([...fleets.values()])
}

// What the save holds at and around a body that the checklist reads beyond the page's colonies and ships: the services the installations of the colonies `colonyIds` give (`services`, a Map of PopulationID to { maintenance, resupply, refuel, ordnance }) and the ones their construction queues hold (`queued`, the same shape), the deposits of the minerals of maintenance supplies on the body when the race has surveyed it (`deposits`: { surveyed, minerals: [{ name, amount, accessibility }] }, the amounts withheld while it has not), and the ships of the race with a recreational module, by fleet (`recreation`: [{ FleetID, FleetName, SystemID, Xcor, Ycor, modules }], `modules` null when a ship's count is not given). Every read is a select.
export const loadBaseSite = async (database, { GameID, RaceID, bodyId, colonyIds = [] }) => {
  const replacements = { GameID, RaceID, SystemBodyID: bodyId }
  const ids = colonyIds.filter((id) => Number.isInteger(id))
  const list = ids.length ? ids.join(', ') : 'null'
  const [[installed], [queued], [surveys], [deposits], recreation] = await Promise.all([
    database.query(`select FCT_PopulationInstallations.PopID as PopulationID, ${SERVICE_COLUMNS} from FCT_PopulationInstallations inner join DIM_PlanetaryInstallation on DIM_PlanetaryInstallation.PlanetaryInstallationID = FCT_PopulationInstallations.PlanetaryInstallationID where FCT_PopulationInstallations.GameID = :GameID and FCT_PopulationInstallations.Amount > 0 and FCT_PopulationInstallations.PopID in (${list}) group by FCT_PopulationInstallations.PopID`, { replacements }),
    database.query(`select FCT_IndustrialProjects.PopulationID, ${SERVICE_COLUMNS} from FCT_IndustrialProjects inner join DIM_PlanetaryInstallation on DIM_PlanetaryInstallation.PlanetaryInstallationID = FCT_IndustrialProjects.ProductionID where FCT_IndustrialProjects.GameID = :GameID and FCT_IndustrialProjects.RaceID = :RaceID and FCT_IndustrialProjects.ProductionType = 0 and FCT_IndustrialProjects.PopulationID in (${list}) group by FCT_IndustrialProjects.PopulationID`, { replacements }),
    database.query('select FCT_SystemBodySurveys.SystemBodyID from FCT_SystemBodySurveys where FCT_SystemBodySurveys.GameID = :GameID and FCT_SystemBodySurveys.RaceID = :RaceID and FCT_SystemBodySurveys.SystemBodyID = :SystemBodyID', { replacements }),
    database.query(`select FCT_MineralDeposit.MaterialID, FCT_MineralDeposit.Amount, FCT_MineralDeposit.Accessibility from FCT_MineralDeposit where FCT_MineralDeposit.GameID = :GameID and FCT_MineralDeposit.SystemBodyID = :SystemBodyID and FCT_MineralDeposit.MaterialID in (${MSP_MINERAL_IDS.join(', ')})`, { replacements }),
    loadRecreation(database, { GameID, RaceID }),
  ])
  const surveyed = surveys.length > 0

  return Object.freeze({
    services: new Map(installed.map((row) => [row.PopulationID, servicesOf(row)])),
    queued: new Map(queued.map((row) => [row.PopulationID, servicesOf(row)])),
    deposits: Object.freeze({
      surveyed,
      minerals: MSP_MINERALS.map((mineral, index) => {
        const row = surveyed ? deposits.find((deposit) => deposit.MaterialID === MSP_MINERAL_IDS[index]) : null

        return { name: mineral.name, amount: surveyed ? (row ? row.Amount : 0) : null, accessibility: surveyed ? (row ? row.Accessibility : 0) : null }
      }),
    }),
    recreation,
  })
}

// ---- The checklist ---------------------------------------------------------------------------------------------------

// A ship row of a class as the maintenance step reads one at ordinary upkeep, so a roster line's tonnage and cost are those `shipFigures` gives a ship of it.
const shipOfClass = (cls) => ({ Size: cls.sizeHS, Cost: cls.cost, Commercial: cls.commercial === null ? null : cls.commercial ? 1 : 0, SupplyShip: 0, MaintenanceSkipped: cls.skipped ? 1 : 0, MaintenanceState: 0, MothershipID: 0, CurrentMaintSupplies: 0, MinimumSupplies: 0 })

// The tonnage, the yearly upkeep at full support and the counts of the roster: a line whose class is not known (not held, or not in the save) or whose figures the save does not give leaves the total unknown.
export const rosterFigures = (roster) => {
  let tons = 0
  let annual = 0
  let ships = 0
  let unknown = 0

  roster.forEach((line) => {
    ships += line.count

    if (!line.cls) {
      unknown += 1

      return
    }

    const figures = shipFigures(shipOfClass(line.cls))

    tons += figures.MaintainedTons * line.count
    annual += figures.AnnualMSP * line.count
  })

  return { ships, tons: unknown ? null : tons, annual: unknown ? null : annual, unknown }
}

const placeOf = (body) => ({ SystemID: body.systemId, Xcor: body.x, Ycor: body.y })

// The colonies of the race at the base: in its system and within one unit of it on both axes.
export const baseColonies = (body, colonies) => (body ? colonies.filter((colony) => colony.SystemID === body.systemId && withinUnits(placeOf(body), colony)) : [])

// The maintenance location a ship at the body would join: the pool whose anchor lies within one unit of it in its system, or null when none does.
export const poolAt = (body, locations) => (body ? locations.find((location) => location.pool && location.pool.SystemID === body.systemId && withinUnits(location.pool, placeOf(body))) || null : null)

const sumOrNull = (values) => (values.includes(null) ? null : values.reduce((total, value) => total + value, 0))

// The state of a service: present when the save shows it at the base now, prospective when it is queued at a colony there or the player plans it (never counted as present), missing otherwise, and unknown when what would show it is not known.
const serviceState = ({ present, queued, planned }) => (present === true ? 'present' : queued || planned ? 'prospective' : present === null ? 'unknown' : 'missing')

const anyFlag = (maps, ids, key) => {
  const values = ids.map((id) => (maps.has(id) ? maps.get(id)[key] : false))

  return values.includes(true) ? true : values.includes(null) ? null : false
}

// The maintenance item: the capacity of the location against the tonnage of the ships there and the roster together, at the race's economic modifier. Overhauls off: no ship draws upkeep or ages, so the capacity is not needed for overhaul.
const maintenanceItem = ({ pool, nearby, roster, threshold, noOverhauls, economicModifier }) => {
  const capacity = pool ? pool.capacity : 0
  const existing = pool ? pool.tons : sumOrNull(nearby.map((ship) => (shipFigures(ship).MaintainedUnknown ? null : shipFigures(ship).MaintainedTons)))
  const total = existing === null || roster.tons === null ? null : existing + roster.tons
  const modifier = numberOrNull(economicModifier)
  const coverage = total === null ? null : total === 0 ? 1 : capacity === null || modifier === null ? null : Math.min(1, Math.max(0, capacity * modifier / total))
  const needed = total === null || modifier === null || modifier <= 0 || threshold === null ? null : total * threshold / modifier
  const short = needed === null || capacity === null ? null : Math.max(0, needed - capacity)
  const state = noOverhauls === true ? 'not-needed' : threshold === null ? 'not-set' : coverage === null ? 'unknown' : coverage + 1e-9 >= threshold ? 'met' : 'short'

  return { key: 'maintenance', state, capacity, existing, roster: roster.tons, total, coverage, threshold, short: state === 'short' ? short : 0, noOverhauls: noOverhauls === true }
}

// The yearly upkeep and supply of the location with the roster added, and how long the stock above the player's reserves lasts: production is the firm supplied output of the colonies of the pool under incoming minerals when the page has it, else the output of their stocked minerals.
const supplyItem = ({ pool, located, roster, coverage, threshold, noOverhauls, supplied, years, reserves }) => {
  const required = pool ? pool.required : 0
  const annual = required === null || roster.annual === null ? null : required + roster.annual
  const upkeep = noOverhauls === true ? 0 : annual === null || coverage === null ? null : annual * coverage
  const colonies = pool ? pool.colonies : []
  const suppliedRows = supplied ? colonies.map((colony) => supplied.find((row) => row.populationId === colony.PopulationID) || null) : null
  const incoming = suppliedRows && suppliedRows.every((row) => row && row.low && row.low.result && row.low.result.status !== 'unavailable') ? suppliedRows.reduce((total, row) => total + row.low.result.value, 0) / years : null
  const basis = suppliedRows ? 'incoming' : 'stock'
  const production = !pool ? 0 : basis === 'incoming' ? incoming : pool.production
  // With no maintenance location at the base, no stock is drawn from there and none is kept back: what the ships there would have to draw on is not known.
  const kept = !pool ? null : reserves ? sumOrNull(colonies.map((colony) => reserves.supplies(colony.PopulationID) ?? 0)) : null
  const stock = !pool ? null : pool.stock === null || pool.stockUnknown > 0 || pool.supply === null ? null : pool.stock + pool.supply
  const usable = stock === null || kept === null ? null : Math.max(0, stock - kept)
  const net = production === null || upkeep === null ? null : production - upkeep
  const runway = net === null || usable === null ? null : net >= 0 ? Infinity : usable / -net
  const state = noOverhauls === true ? 'not-needed' : threshold === null ? 'not-set' : runway === null ? 'unknown' : runway >= threshold ? 'met' : 'short'

  return { key: 'supplies', state, basis, stock, kept, usable, production, upkeep, net, runway, threshold, located: located.length }
}

// The fuel the colonies at the base hold above the player's reserves, against the player's threshold (none set: the figure stands alone).
const fuelItem = ({ located, threshold, reserves }) => {
  const stock = sumOrNull(located.map((colony) => numberOrNull(colony.FuelStockpile)))
  const kept = reserves ? sumOrNull(located.map((colony) => reserves.colony(colony.PopulationID) ?? 0)) : null
  const usable = stock === null || kept === null ? null : Math.max(0, stock - kept)
  const state = threshold === null ? 'not-set' : usable === null ? 'unknown' : usable >= threshold ? 'met' : 'short'

  return { key: 'fuel', state, stock, kept, usable, threshold }
}

// Repair: whether a yard at the base takes the largest ship of the roster, by size alone (`yardEligibility` 'repair'). A busy yard fits but has no free slipway now.
const repairItem = ({ roster, yards }) => {
  const known = roster.filter((line) => line.cls && isNumber(line.cls.sizeHS))
  const largest = roster.length && known.length === roster.length ? known.slice().sort((a, b) => b.cls.sizeHS - a.cls.sizeHS)[0].cls : null

  if (!roster.length) {
    return { key: 'repair', state: 'no-roster', largest: null, yards: [] }
  }

  if (!largest) {
    return { key: 'repair', state: 'unknown', largest: null, yards: [] }
  }

  const checked = yards.map((yard) => ({ yard, eligibility: yardEligibility(yard, largest, 'repair') }))
  const states = checked.map((entry) => entry.eligibility.state)
  const state = !yards.length ? 'none' : states.includes('capable') ? 'fits' : states.includes('busy') ? 'busy' : states.some((value) => value === 'unknown' || value === 'unsupported') ? 'unknown' : 'no-fit'

  return { key: 'repair', state, largest, yards: checked }
}

// Shore leave: a colony of the race of at least 0.05 million at the base, or a fleet of the race holding an undamaged recreational module within one unit of it in its system. Only ships that track deployment need it.
const recreationItem = ({ body, located, fleets, roster, planned }) => {
  const populated = located.filter((colony) => isNumber(colony.Population) && colony.Population >= SHORE_LEAVE_POPULATION)
  const near = fleets.filter((fleet) => fleet.SystemID === body.systemId && withinUnits(placeOf(body), fleet))
  const modules = near.some((fleet) => fleet.modules > 0) ? true : near.some((fleet) => fleet.modules === null) ? null : false
  const present = populated.length > 0 || modules === true ? true : modules === null ? null : false
  const needs = roster.some((line) => line.cls && line.cls.deployment > 0) ? true : roster.some((line) => !line.cls || line.cls.deployment === null) ? null : false
  const state = serviceState({ present, queued: false, planned: planned.includes('recreation') })

  // Whether the roster needs shore leave at all is not known while a class of it, or its planned deployment, is not: a location that is not there is then not known to be missing.
  return { key: 'recreation', state: needs === null && state === 'missing' ? 'unknown' : state, needed: needs, colonies: populated.map((colony) => colony.PopulationID), fleets: near.filter((fleet) => fleet.modules > 0).map((fleet) => fleet.FleetID) }
}

// The protection of the race's ships in the system now against its danger rating, as the Route Finder's danger test reads it; the roster's protection is prospective, shown beside and never counted. No danger known is not safety: it says only that the race knows of none.
const protectionItem = ({ system, roster }) => {
  if (!system) {
    return { key: 'protection', state: 'unknown', danger: null, withRoster: 'unknown' }
  }

  const verdict = (row) => {
    const found = avoidance(row, { avoidDanger: true })

    return found ? (found.assumed ? 'unknown' : 'short') : row.DangerRating > 0 ? 'outweighs' : 'no-danger'
  }
  const rosterKnown = roster.every((line) => line.cls && isNumber(line.cls.protection))
  const added = roster.reduce((total, line) => total + (line.cls && isNumber(line.cls.protection) ? line.cls.protection * line.count : 0), 0)
  const ships = roster.reduce((total, line) => total + line.count, 0)
  const counted = roster.reduce((total, line) => total + (line.cls && isNumber(line.cls.protection) ? line.count : 0), 0)
  const withRoster = { ...system, Protection: (numberOrNull(system.Protection) ?? 0) + added, ProtectionShips: (numberOrNull(system.ProtectionShips) ?? 0) + ships, ProtectionKnown: (numberOrNull(system.ProtectionKnown) ?? 0) + counted }

  return { key: 'protection', state: verdict(system), danger: numberOrNull(system.DangerRating), withRoster: rosterKnown || !roster.length ? verdict(withRoster) : 'unknown' }
}

// The services, each with its state at the base: the maintenance and resupply of the location, refuelling, ordnance transfer and repair yards.
const servicesItem = ({ pool, located, site, yards, planned }) => {
  const ids = located.map((colony) => colony.PopulationID)
  const queuedOf = (key) => anyFlag(site.queued, ids, key) === true
  const plannedOf = (key) => planned.includes(key)

  return [
    { key: 'maintenance', state: serviceState({ present: pool ? (pool.capacity === null ? null : pool.capacity > 0) : false, queued: queuedOf('maintenance'), planned: plannedOf('maintenance') }) },
    { key: 'resupply', state: serviceState({ present: pool ? true : anyFlag(site.services, ids, 'resupply'), queued: queuedOf('resupply'), planned: plannedOf('resupply') }) },
    { key: 'refuel', state: serviceState({ present: anyFlag(site.services, ids, 'refuel'), queued: queuedOf('refuel'), planned: plannedOf('refuel') }) },
    { key: 'ordnance', state: serviceState({ present: anyFlag(site.services, ids, 'ordnance'), queued: queuedOf('ordnance'), planned: plannedOf('ordnance') }) },
    { key: 'repair', state: serviceState({ present: yards.length > 0, queued: false, planned: plannedOf('repair') }) },
  ]
}

// The minerals of maintenance supplies: the deposit on the body (unknown while the race has not surveyed it) and the stock the colonies at the base hold; and the supplies the base depends on others for: minerals for its maintenance supplies and fuel when no refinery is there.
const mineralsItem = ({ site, located }) => site.deposits.minerals.map((mineral) => ({ name: mineral.name, amount: mineral.amount, accessibility: mineral.accessibility, surveyed: site.deposits.surveyed, stock: sumOrNull(located.map((colony) => numberOrNull(colony[mineral.name]))) }))

const dependenciesOf = ({ minerals, located, pool }) => {
  const local = minerals.map((mineral) => (mineral.amount === null ? null : mineral.amount > 0))
  const mspLocal = local.every((value) => value === true) ? true : local.includes(false) ? false : null
  const refineries = located.some((colony) => colony.Refineries > 0)

  return [
    { key: 'msp-minerals', state: !pool ? 'none' : mspLocal === true ? 'local' : mspLocal === false ? 'delivered' : 'unknown' },
    { key: 'fuel', state: refineries ? 'local' : 'delivered' },
  ]
}

// The checklist of a base. `body`: the body as `loadStationBodies` gives it ({ id, name, systemId, x, y }), null for none picked; `roster`: [{ classId, name, count, cls }] with `cls` the class row (`loadChecklistClasses`) or null where the line's class is not known; `thresholds`, `planned` as the record keeps them; `colonies`, `locations` and `ships`: the Logistics page's colonies, maintenance locations and maintenance ships; `noOverhauls`; `economicModifier`; `supplied` and `years`: the page's supplied output of the colonies under incoming minerals and its period (null while it is not in); `reserves`: the reserve reader of utilities/resource-reserves.js records (null while not read); `site`: `loadBaseSite`; `yards`: the race's yards (`loadYards`); `system`: the system's row of `loadAvoidSystems`, null when not read.
export const baseChecklist = ({ body, roster, thresholds, planned = [], colonies, locations, ships, noOverhauls, economicModifier, supplied = null, years = 1, reserves = null, site, yards, system }) => {
  const located = baseColonies(body, colonies)
  const ids = new Set(located.map((colony) => colony.PopulationID))
  const pool = poolAt(body, locations)
  const nearby = pool ? [] : ships.filter((ship) => ship.SystemID === body.systemId && withinUnits(placeOf(body), ship))
  const figures = rosterFigures(roster)
  const limits = { ...THRESHOLD_DEFAULTS, ...thresholds }
  const maintenance = maintenanceItem({ pool, nearby, roster: figures, threshold: limits.coverage, noOverhauls, economicModifier })
  const baseYards = yards.filter((yard) => ids.has(yard.populationId))
  const supplies = supplyItem({ pool, located, roster: figures, coverage: maintenance.coverage, threshold: limits.runwayYears, noOverhauls, supplied, years, reserves })
  const fuel = fuelItem({ located, threshold: limits.fuel, reserves })
  const repair = repairItem({ roster, yards: baseYards })
  const recreation = recreationItem({ body, located, fleets: site.recreation, roster, planned })
  const protection = protectionItem({ system, roster })
  const services = [...servicesItem({ pool, located, site, yards: baseYards, planned }), { key: 'recreation', state: recreation.state }]
  const minerals = mineralsItem({ site, located })
  const shortOf = (states) => (states.includes('short') ? true : states.includes('unknown') ? null : false)
  const recreationShort = recreation.needed === false ? false : recreation.state === 'present' ? false : recreation.state === 'unknown' || recreation.needed === null ? null : true

  return {
    located: located.map((colony) => colony.PopulationID),
    pool: pool ? pool.key : null,
    roster: figures,
    maintenance,
    supplies,
    fuel,
    repair,
    recreation,
    protection,
    services,
    minerals,
    dependencies: dependenciesOf({ minerals, located, pool }),
    // The shortfalls, each on its own: true short, false not, null not known.
    shortfalls: {
      maintenance: maintenance.state === 'not-needed' ? false : shortOf([maintenance.state]),
      recreation: recreationShort,
      protection: protection.state === 'short' ? true : protection.state === 'unknown' ? null : false,
      supply: shortOf([supplies.state === 'not-needed' ? 'met' : supplies.state, fuel.state === 'not-set' ? 'met' : fuel.state]),
    },
  }
}

// Where each item and service of the checklist is taken further: its own page.
export const itemLinks = ({ body, colonyId = null, largestId = null }) => ({
  maintenance: linkTo.logistics('maintenance'),
  supplies: linkTo.logistics('maintenance'),
  reserves: linkTo.logistics('reserves'),
  resupply: linkTo.logistics('replenish'),
  fuel: linkTo.logistics('fuel'),
  refuel: linkTo.logistics('fuel'),
  ordnance: colonyId ? linkTo.production(colonyId) : null,
  repair: largestId ? linkTo.shipyards({ class: largestId, operation: 'repair' }) : linkTo.shipyards({ colony: colonyId }),
  recreation: colonyId ? linkTo.colonyOutlook(colonyId) : null,
  colony: colonyId ? linkTo.colonyOutlook(colonyId) : null,
  protection: body ? linkTo.map(body.systemId) : null,
  minerals: body ? linkTo.minerals({ bodies: [{ SystemBodyID: body.id, SystemBodyName: null, SystemName: body.systemName, BodyClass: body.bodyClass, ComponentNumber: null, PlanetNumber: body.planetNumber, OrbitNumber: body.orbitNumber }] }) : null,
})

// ---- The record ------------------------------------------------------------------------------------------------------

const PAYLOAD_KEYS = ['base', 'roster', 'thresholds', 'planned', 'note']

const refOk = (ref, type) => isObject(ref) && ref.type === type && (isText(ref.id) || isNumber(ref.id)) && typeof ref.name === 'string' && (ref.systemId === null || Number.isInteger(ref.systemId)) && typeof ref.systemName === 'string' && isObject(ref.origin) && isText(ref.origin.campaignId) && isText(ref.origin.branchId) && isObject(ref.confirmed) && typeof ref.confirmed.fingerprint === 'string' && typeof ref.confirmed.name === 'string' && ref.confirmed.classes === null && isNumber(ref.confirmed.gameTime)

// What is wrong with a record to be kept: a list of problems, empty when it is valid.
export const problemsOf = (payload) => {
  if (!isObject(payload)) {
    return ['the record is an object']
  }

  const problems = []
  const extra = Object.keys(payload).filter((key) => !PAYLOAD_KEYS.includes(key))

  if (extra.length) {
    problems.push(`unknown keys ${extra.join(', ')}`)
  }

  if (!refOk(payload.base, 'body')) {
    problems.push('the base is a body')
  }

  if (!Array.isArray(payload.roster) || payload.roster.length > ROSTER_LINES) {
    problems.push(`the roster is a list of at most ${ROSTER_LINES} lines`)
  } else {
    payload.roster.forEach((line, index) => {
      if (!isObject(line) || Object.keys(line).some((key) => !['class', 'count'].includes(key)) || !refOk(line.class, 'class')) {
        problems.push(`line ${index + 1} names a ship class`)
      } else if (!Number.isInteger(line.count) || line.count < 1 || line.count > MAX_COUNT) {
        problems.push(`line ${index + 1} has a count from 1 to ${MAX_COUNT}`)
      }
    })

    const classes = payload.roster.filter((line) => isObject(line) && isObject(line.class)).map((line) => line.class.id)

    if (new Set(classes).size !== classes.length) {
      problems.push('each ship class is on one line')
    }
  }

  const limits = payload.thresholds

  if (!isObject(limits) || Object.keys(limits).some((key) => !hasOwn(THRESHOLD_DEFAULTS, key)) || Object.keys(THRESHOLD_DEFAULTS).some((key) => !hasOwn(limits, key))) {
    problems.push('the thresholds are coverage, runway and fuel')
  } else {
    if (limits.coverage !== null && (!isNumber(limits.coverage) || limits.coverage <= 0 || limits.coverage > 1)) {
      problems.push('the coverage is none or above 0 and at most 100%')
    }

    if (limits.runwayYears !== null && (!isNumber(limits.runwayYears) || limits.runwayYears < 0 || limits.runwayYears > MAX_RUNWAY_YEARS)) {
      problems.push(`the runway is none or from 0 to ${MAX_RUNWAY_YEARS} years`)
    }

    if (limits.fuel !== null && (!isNumber(limits.fuel) || limits.fuel < 0)) {
      problems.push('the fuel is none or 0 litres or more')
    }
  }

  if (!Array.isArray(payload.planned) || payload.planned.some((key) => !SERVICE_KEYS.includes(key)) || new Set(payload.planned).size !== payload.planned.length) {
    problems.push('the planned services are services of the checklist, each once')
  }

  if (typeof payload.note !== 'string' || payload.note.length > NOTE_LENGTH) {
    problems.push(`the note is at most ${NOTE_LENGTH} characters`)
  }

  return problems
}

// A link that is not read is told apart from one that is not there: the adapter answers with this when the objects of its kind were not given, and the repository takes the link as not known.
const UNREAD = Object.freeze({ unread: true })

// The adapter of the scenario repository for the checklist records. A link is resolved against `context.objects[type]`: an object that is not there is missing, and with no objects of its kind given the link is unknown.
export const checklistAdapter = Object.freeze({
  kind: CHECKLIST_KIND,
  schema: CHECKLIST_SCHEMA,
  validate: problemsOf,
  fingerprint: (type, row) => {
    if (!hasOwn(BASE_TARGETS, type)) {
      throw new Error(`${type} is not a kind of object a base checklist names`)
    }

    if (row === UNREAD) {
      throw new Error(`the ${type} objects of the save were not read`)
    }

    return BASE_TARGETS[type].fingerprint(row)
  },
  resolve: (links, context) => links.map((link) => {
    const objects = context && context.objects ? context.objects[link.type] : null

    return objects instanceof Map ? objects.get(link.id) || null : UNREAD
  }),
})

const registered = new WeakSet()

// Registers the adapter with a repository's `registerAdapter`, once per function.
export const registerBaseChecklists = (register) => {
  if (registered.has(register)) {
    return
  }

  try {
    register(checklistAdapter)
  } catch (error) {
    if (!/registered already/.test(String(error && error.message))) {
      throw error
    }
  }

  registered.add(register)
}

const NOT_SHOWN = ['newer-schema', 'no-adapter', 'invalid-payload']

// A reference as the list shows it: what the player kept, the verdict on the link against the open save and the object now under the ID when it is the one named.
const viewOf = (ref, stored, context) => {
  const link = resolveLink(stored, ref, context, BASE_TARGETS)
  const objects = context && context.objects ? context.objects[ref.type] : null
  const row = objects instanceof Map ? objects.get(stored.id) || null : null
  const verdict = verdictOf(ref, link, row, context, BASE_TARGETS)

  return { type: ref.type, id: ref.id, name: ref.name, systemId: ref.systemId, systemName: ref.systemName, origin: copyOf(ref.origin), confirmed: copyOf(ref.confirmed), stored, verdict, row: verdict.state === VERDICTS.HELD ? row : null }
}

const entryOf = (item, context) => {
  const payload = item.payload

  if (item.links.length !== 1 + payload.roster.length || item.links[0].type !== 'body' || payload.roster.some((line, index) => item.links[index + 1].type !== 'class' || item.links[index + 1].id !== line.class.id)) {
    return null
  }

  const base = viewOf(payload.base, item.links[0], context)
  const ahead = item.status === 'ahead'

  return {
    uuid: item.record.uuid,
    revision: item.record.revision,
    policy: item.record.association.policy,
    otherBranch: item.flags.includes('other-branch'),
    madeAt: item.record.base.gameTime,
    ahead,
    base,
    roster: payload.roster.map((line, index) => ({ count: line.count, class: viewOf(line.class, item.links[index + 1], context) })),
    thresholds: copyOf(payload.thresholds),
    planned: [...payload.planned],
    note: payload.note,
    applied: !ahead && base.verdict.state === VERDICTS.HELD,
  }
}

const refusal = (error) => ({ code: error.code, message: error.message })

// The checklist records of the race in the campaign as the open branch reads them: `{ entries, notes, error }`. `context` is `{ objects: { body, class }, ... }` of the open save, or null while they are not read: the links are then not read, and no record applies. Nothing is written.
export const readChecklists = (repository, scope, context = null) => {
  const empty = { entries: [], notes: [], error: null }

  if (!repository || !scope) {
    return empty
  }

  let listed

  try {
    listed = repository.list(scope, { kind: CHECKLIST_KIND, context: context || undefined })
  } catch (error) {
    if (error && error.name === 'RecordsRefused') {
      return { ...empty, error: refusal(error) }
    }

    throw error
  }

  const entries = []
  const notes = []

  listed.forEach((item) => {
    const entry = item.flags.some((flag) => NOT_SHOWN.includes(flag)) ? null : entryOf(item, context)

    if (entry) {
      entries.push(entry)
    } else {
      notes.push({ uuid: item.record.uuid, flags: item.flags })
    }
  })

  return { entries: entries.sort((a, b) => a.base.name.localeCompare(b.base.name) || (a.uuid < b.uuid ? -1 : 1)), notes, error: null }
}

// The roster of an entry as the checklist takes it: a line whose class is held carries the class as the open save has it, any other line carries none and is unknown.
export const rosterOf = (entry) => entry.roster.map((line) => ({ classId: line.class.id, name: line.class.name, count: line.count, cls: line.class.row }))

// ---- Writes ----------------------------------------------------------------------------------------------------------

const ASSUMPTIONS = Object.freeze(['The record is the player\'s own: it gives no order to the game and writes nothing to the save', 'A ship class it names stays the one the record was made for only while the player confirmed that very class'])

const gameTimeOf = (scope) => (Number.isFinite(scope.gameTime) ? scope.gameTime : 0)

const refOf = (type, row, scope) => ({ type, id: row.id, name: row.name, systemId: row.systemId || null, systemName: row.systemName || '', origin: { campaignId: scope.campaignId, branchId: scope.branchId }, confirmed: { fingerprint: BASE_TARGETS[type].fingerprint(row), name: row.name, classes: null, gameTime: gameTimeOf(scope) } })

const refOfView = (view) => ({ type: view.type, id: view.id, name: view.name, systemId: view.systemId, systemName: view.systemName, origin: copyOf(view.origin), confirmed: copyOf(view.confirmed) })

// Keeps a record: a new one when `entry` is null, else the record `entry` names, edited over the revision the entry was read at. A new record needs `body` (the body's row as `loadStationBodies` gave it); a record belongs to one body for good. `roster` is [{ classId, count }]: a line of a class the entry holds keeps its reference, any other is made from the class as `context` has it now, and a line of the entry that is not held and not given again is dropped. A pick is made only against `context`, the objects of the open save for this race, campaign and branch: an object that is not in it as picked is refused. A body has one record in this campaign and branch. A stale edit is refused with the stored record unless `overwrite` says it is to be written over.
export const saveChecklist = async (repository, scope, { entry = null, body, roster = [], thresholds, planned = [], note = '', context = null, policy, overwrite = false }) => {
  try {
    const allowed = await mayWrite(repository, scope, 'base checklist')

    if (!allowed.ok) {
      return allowed
    }

    const invalid = (message) => ({ ok: false, code: 'invalid-checklist', message })
    let base

    if (entry) {
      if (body !== undefined) {
        return invalid('A record belongs to one body for good: delete it and make another for a different body.')
      }

      base = { ref: refOfView(entry.base), link: { type: 'body', id: entry.base.id, fingerprint: entry.base.stored.fingerprint } }
    } else {
      if (!isObject(body)) {
        return invalid('A checklist is about one body: pick it.')
      }

      const checked = checkLink(context, scope, { type: 'body', row: body }, BASE_TARGETS, 'base checklist')

      if (!checked.ok) {
        return checked
      }

      base = { ref: refOf('body', checked.row, scope), link: { type: 'body', id: checked.row.id, row: checked.row } }

      if (repository.list(scope, { kind: CHECKLIST_KIND }).some((item) => item.payload && item.payload.base && item.payload.base.id === checked.row.id)) {
        return { ok: false, code: 'exists', message: 'This body has a checklist already in this campaign and branch: edit it.' }
      }
    }

    const lines = []

    for (const line of roster) {
      const kept = entry ? entry.roster.find((old) => old.class.id === line.classId && old.class.verdict.state === VERDICTS.HELD) : null

      if (kept) {
        lines.push({ ref: refOfView(kept.class), link: { type: 'class', id: kept.class.id, fingerprint: kept.class.stored.fingerprint }, count: line.count })
      } else {
        const row = context && context.objects && context.objects.class instanceof Map ? context.objects.class.get(line.classId) : null
        const checked = row ? checkLink(context, scope, { type: 'class', row }, BASE_TARGETS, 'base checklist') : { ok: false, code: 'link-stale', message: 'A ship class of the roster is not in the save: pick it again.' }

        if (!checked.ok) {
          return checked
        }

        lines.push({ ref: refOf('class', checked.row, scope), link: { type: 'class', id: checked.row.id, row: checked.row }, count: line.count })
      }
    }

    const payload = { base: base.ref, roster: lines.map((line) => ({ class: line.ref, count: line.count })), thresholds: { ...THRESHOLD_DEFAULTS, ...thresholds }, planned: SERVICE_KEYS.filter((key) => planned.includes(key)), note: typeof note === 'string' ? note.trim() : note }
    const problems = problemsOf(payload)

    if (problems.length) {
      return invalid(`The checklist is not valid: ${problems.join('; ')}`)
    }

    const links = [base.link, ...lines.map((line) => line.link)]

    if (!entry) {
      return { ok: true, record: repository.create(scope, { kind: CHECKLIST_KIND, policy: policy || 'branch', links, assumptions: [...ASSUMPTIONS], payload }) }
    }

    const patch = { payload, links, ...(policy && policy !== entry.policy ? { policy } : {}) }

    try {
      return { ok: true, record: repository.update(scope, entry.uuid, entry.revision, patch) }
    } catch (error) {
      if (!error || error.name !== 'RevisionConflict') {
        throw error
      }

      if (!overwrite) {
        return { ok: false, code: 'revision-conflict', message: error.message, revision: error.stored.revision }
      }

      return { ok: true, record: repository.reconcile(scope, error, patch) }
    }
  } catch (error) {
    return failure(error)
  }
}

// Deletes a record over the revision the entry was read at; a stale revision is refused and nothing is deleted.
export const deleteChecklist = async (repository, scope, entry) => {
  try {
    const allowed = await mayWrite(repository, scope, 'base checklist')

    if (!allowed.ok) {
      return allowed
    }

    repository.delete(scope, entry.uuid, entry.revision)

    return { ok: true }
  } catch (error) {
    return failure(error)
  }
}
