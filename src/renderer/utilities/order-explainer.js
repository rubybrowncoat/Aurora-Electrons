import { columnsOf, selectedColumns } from './mine-bootstrap-data'
import { FUEL_PERCENT, fuelMatches } from './order-fuel'

const FLAGS = ['IgnoreConditional', 'IgnoreStanding', 'ShippingLine', 'DetachedStanding', 'DetachedConditional', 'IncludeSquadrons']
const LEGACY = ['ConditionOne', 'ConditionalOrderOne', 'ConditionTwo', 'ConditionalOrderTwo', 'SpecialOrderID', 'SpecialOrderID2']
const SUPPLY_PERCENT = { 7: 20, 8: 10, 14: 30 }
const conditionName = (id) => ({ 0: 'No Condition', 1: 'Fuel: 100%', 6: 'Speed: Less than 100%', 9: 'Hostile Active Ship Contact in System', 13: 'Deployment Exceeded' }[id] || (FUEL_PERCENT[id] ? `Fuel: ${FUEL_PERCENT[id]}% or Less` : SUPPLY_PERCENT[id] ? `MSP: ${SUPPLY_PERCENT[id]}% or Less` : null))
const ORDER_IDS = new Set([0, 1, 2, 3, 4, 5, 6, 7, 9, 10, 13, 14, 15, 16, 17, 20, 21, 22, 23, 24, 26, 27, 28, 29, 30, 31, 32, 33, 35, 36, 37, 38, 39, 41, 42, 43, 46, 47, 48, 49, 50, 51, 52, 53, 54, 55, 56, 57])
const rowsOf = async (database, sql, replacements) => (await database.query(sql, { replacements }))[0]
const fleetScope = ({ FleetID }, table) => FleetID == null ? '' : ` and ${table}.FleetID = :FleetID`
const indexed = (rows, key) => new Map(rows.map((row) => [row[key], row]))
const grouped = (rows) => {
  const map = new Map()
  for (const row of rows) {
    if (!map.has(row.FleetID)) { map.set(row.FleetID, []) }
    map.get(row.FleetID).push(row)
  }
  return map
}

// A fleet pick limits reads in the expanded detail; omitting it serves a race-wide fleet list.
export const loadOrderPolicy = async (database, scope) => {
  const [fleetCols, conditionalCols, standingCols, gameCols] = await Promise.all(['FCT_Fleet', 'FCT_FleetConditionalOrder', 'FCT_FleetStandingOrder', 'FCT_Game'].map((table) => columnsOf(database, table)))
  const shape = conditionalCols.size && standingCols.size ? 'rules' : !conditionalCols.size && !standingCols.size && fleetCols.has('ConditionOne') ? 'legacy' : 'unavailable'
  if (shape === 'unavailable') { return { shape } }
  const where = `FCT_Fleet.GameID = :GameID and FCT_Fleet.RaceID = :RaceID${fleetScope(scope, 'FCT_Fleet')}`
  const clock = gameCols.has('GameTime') && gameCols.has('GameID')
  const readList = (table, fields) => rowsOf(database, `select ${fields.map((field) => `${table}.${field}`).join(', ')} from ${table} inner join FCT_Fleet on FCT_Fleet.FleetID = ${table}.FleetID and FCT_Fleet.GameID = ${table}.GameID where ${where} order by ${table}.FleetID, ${table}.Priority`, scope)
  const [fleets, conditionals, standing, conditions, orders] = await Promise.all([
    rowsOf(database, `select FCT_Fleet.FleetID, ${selectedColumns('FCT_Fleet', fleetCols, ['Speed', 'SystemID', ...FLAGS, ...LEGACY])}, ${clock ? 'FCT_Game.GameTime' : 'null as GameTime'} from FCT_Fleet ${clock ? 'left join FCT_Game on FCT_Game.GameID = FCT_Fleet.GameID' : ''} where ${where}`, scope),
    shape === 'rules' ? readList('FCT_FleetConditionalOrder', ['FleetID', 'Priority', 'ConditionID', 'ConditionalOrderID', 'CreateFWP']) : [],
    shape === 'rules' ? readList('FCT_FleetStandingOrder', ['FleetID', 'Priority', 'StandingOrderID']) : [],
    rowsOf(database, 'select ConditionID, Description from DIM_Condition', scope),
    rowsOf(database, 'select OrderID, Description, Standing, Conditional, NPROnly from DIM_StandingOrders', scope),
  ])
  return { shape, fleets: indexed(fleets, 'FleetID'), conditionals: grouped(conditionals), standing: grouped(standing), conditions: indexed(conditions, 'ConditionID'), orders: indexed(orders, 'OrderID'), legacyColumns: fleetCols }
}

// Left join: a missing class is an unknown input, not a missing ship. FuelCapacity here is the class's design capacity, not its remaining undamaged storage.
export const loadOrderShips = async (database, scope) => {
  const [ships, classes] = await Promise.all(['FCT_Ship', 'FCT_ShipClass'].map((table) => columnsOf(database, table)))
  return rowsOf(database, `select FCT_Ship.ShipID, FCT_Ship.FleetID, ${selectedColumns('FCT_Ship', ships, ['MothershipID', 'Fuel', 'CurrentMaintSupplies', 'LastShoreLeave', 'MaintenanceState'])}, ${selectedColumns('FCT_ShipClass', classes, ['FuelCapacity', 'MaintSupplies', 'PlannedDeployment'])} from FCT_Ship left join FCT_ShipClass on FCT_ShipClass.ShipClassID = FCT_Ship.ShipClassID and FCT_ShipClass.GameID = FCT_Ship.GameID where FCT_Ship.GameID = :GameID and FCT_Ship.RaceID = :RaceID${fleetScope(scope, 'FCT_Ship')} order by FCT_Ship.ShipID`, scope)
}

export const loadOrderContacts = (database, scope) => rowsOf(database, 'select FCT_Contacts.SystemID, FCT_Contacts.ContactID, FCT_AlienRace.ContactStatus from FCT_Contacts left join FCT_AlienRace on FCT_AlienRace.AlienRaceID = FCT_Contacts.ContactRaceID and FCT_AlienRace.ViewRaceID = FCT_Contacts.DetectRaceID and FCT_AlienRace.GameID = FCT_Contacts.GameID where FCT_Contacts.GameID = :GameID and FCT_Contacts.DetectRaceID = :RaceID', scope)
export const loadOrderYards = async (database, scope) => new Set((await rowsOf(database, 'select distinct ShipID from FCT_ShipyardTask where GameID = :GameID and RaceID = :RaceID', scope)).map((row) => row.ShipID))

const gate = (state, reason) => ({ state, reason })
const runGate = (flag, ships, yards, standing, queueLength) => {
  if (flag === 1) { return gate('closed', 'The fleet ignores this list.') }
  if (ships && !ships.length) { return gate('closed', 'The fleet has no ships.') }
  if (standing && queueLength > 0) { return gate('closed', 'The saved move queue is not empty.') }
  if (ships && ships.some((ship) => ship.MaintenanceState === 2)) { return gate('closed', 'A ship is under maintenance.') }
  if (ships && yards && ships.some((ship) => yards.has(ship.ShipID))) { return gate('closed', 'A ship is in a shipyard task.') }
  if (flag !== 0) { return gate('unknown', 'The ignore flag is unknown.') }
  if (!ships || ships.some((ship) => !Number.isFinite(ship.MaintenanceState))) { return gate('unknown', 'Ship maintenance state is unavailable.') }
  if (!yards) { return gate('unknown', 'Shipyard tasks are unavailable.') }
  if (standing && !Number.isFinite(queueLength)) { return gate('unknown', 'The move queue is unavailable.') }
  return gate('open', 'Nothing in the saved fleet data blocks this list.')
}
const result = (state, reason, estimated = false) => ({ state, reason, estimated })
const known = Number.isFinite
const predicate = (id, fleet, { ships, contacts, profile, gameTime }) => {
  if (id === 0) { return result('false', 'A rule set to “No Condition” never triggers.') }
  if (id === 6) {
    return profile && profile.status === 'ok' && known(fleet.Speed) && known(profile.effectiveMax) ? result(String(fleet.Speed < profile.effectiveMax), `Saved speed ${fleet.Speed} km/s; fleet profile maximum ${profile.effectiveMax} km/s.`, true) : result('unknown', 'The saved speed or the fleet profile maximum is unavailable.')
  }
  if (id === 9) {
    if (!contacts || !known(fleet.SystemID)) { return result('unknown', 'The contacts or the fleet system are unavailable.') }
    const local = contacts.filter((row) => row.SystemID === fleet.SystemID)
    const hostile = local.find((row) => row.ContactStatus === 0)
    if (hostile) { return result('true', `Contact ${hostile.ContactID} has hostile standing in the save.`, true) }
    return local.some((row) => !Number.isInteger(row.ContactStatus) || row.ContactStatus < 0 || row.ContactStatus > 6) || contacts.some((row) => !known(row.SystemID) && ![1, 2, 3, 4, 5, 6].includes(row.ContactStatus)) ? result('unknown', 'A contact’s standing or system is unknown.') : result('false', `${local.length} contacts in the system; none has saved hostile standing.`, true)
  }
  if (!ships || !ships.length) { return result('unknown', 'No ship inputs are available.') }
  let first = null
  let unresolved = null
  let matched = null
  let count = 0
  for (const ship of ships) {
    if (ship.MothershipID > 0) { continue }
    if (!known(ship.MothershipID)) {
      unresolved ||= `Ship ${ship.ShipID}: carrier link unknown.`
      continue
    }
    const fuel = FUEL_PERCENT[id] !== undefined
    const deployment = id === 13
    const capacity = deployment ? ship.PlannedDeployment : fuel ? ship.FuelCapacity : ship.MaintSupplies
    if (fuel && capacity === 0) { continue }
    const stock = deployment ? known(gameTime) && known(ship.LastShoreLeave) ? (gameTime - ship.LastShoreLeave) / 2592000 : null : fuel ? ship.Fuel : ship.CurrentMaintSupplies
    if (!known(stock) || !known(capacity)) {
      unresolved ||= `Ship ${ship.ShipID}: ${deployment ? 'deployment clock or planned months' : fuel ? 'fuel or class capacity' : 'supplies or class capacity'} unknown.`
      continue
    }
    const met = deployment ? stock > capacity : fuel ? fuelMatches(id, stock, capacity) : stock <= capacity * SUPPLY_PERCENT[id] / 100
    const sample = { ship, stock, capacity }
    if (!first) { first = sample }
    if (met) {
      matched = sample
      break
    }
    count++
  }
  if (!matched && unresolved) return result('unknown', unresolved)
  const sample = matched || first
  if (!sample) { return result('false', 'No eligible ship for this condition.') }
  const evidence = id === 13 ? `${Number(sample.stock.toFixed(3))} months against ${sample.capacity} planned` : `${sample.stock} of ${sample.capacity} ${FUEL_PERCENT[id] ? 'L' : 'MSP'}`
  return result(String(Boolean(matched)), `${matched ? '' : `None of ${count} eligible ships meets the condition. `}Ship ${sample.ship.ShipID}: ${evidence}.`)
}

const label = (row) => row && row.Description != null ? row.Description : null
const ordered = (map, id) => [...(map.get(id) || [])].sort((a, b) => a.Priority - b.Priority)
const legacySlot = (policy, fleet, index, condition, action) => {
  const orderId = fleet[action]
  const orderLabel = label(policy.orders.get(orderId))
  return { index, conditionId: condition ? fleet[condition] : null, conditionLabel: condition ? label(policy.conditions.get(fleet[condition])) : null, orderId, orderLabel, conditional: Boolean(condition), hub: [8, 34, 40].includes(orderId) && /hub/i.test(orderLabel || '') }
}

export const decodeOrderPolicy = (policy, FleetID, { ships = null, contacts = null, yards = null, gameTime, profile = null, queueLength = null } = {}) => {
  const fleet = policy && policy.fleets && policy.fleets.get(FleetID)
  if (!fleet) { return { shape: 'unavailable' } }
  const flags = FLAGS.map((name) => ({ name, value: fleet[name] }))
  if (policy.shape === 'legacy') {
    const slots = [legacySlot(policy, fleet, 1, 'ConditionOne', 'ConditionalOrderOne'), legacySlot(policy, fleet, 2, 'ConditionTwo', 'ConditionalOrderTwo')]
    for (const [index, column] of ['SpecialOrderID', 'SpecialOrderID2'].entries()) {
      if (policy.legacyColumns.has(column)) { slots.push(legacySlot(policy, fleet, index + 1, null, column)) }
    }
    return { shape: 'legacy', slots, flags }
  }
  const members = ships && ships.filter((ship) => ship.FleetID === FleetID)
  const conditionalGate = runGate(fleet.IgnoreConditional, members, yards, false, queueLength)
  const standingGate = runGate(fleet.IgnoreStanding, members, yards, true, queueLength)
  const inputs = { ships: members, contacts, profile, gameTime: gameTime === undefined ? fleet.GameTime : gameTime }
  const conditional = ordered(policy.conditionals, FleetID).map((row) => {
    const action = policy.orders.get(row.ConditionalOrderID)
    const orderLabel = label(action)
    const conditionLabel = label(policy.conditions.get(row.ConditionID))
    const expected = conditionName(row.ConditionID)
    const evaluation = !expected || expected !== conditionLabel ? result('unsupported', 'The condition ID and saved label do not match a supported condition.') : !action || !ORDER_IDS.has(row.ConditionalOrderID) || action.Conditional !== 1 ? result('unsupported', 'The action is missing, unrecognised or not flagged conditional in the saved list.') : predicate(row.ConditionID, fleet, inputs)
    return { ...row, orderLabel, conditionLabel, action, ...evaluation, path: null }
  })
  const standing = ordered(policy.standing, FleetID).map((row) => {
    const action = policy.orders.get(row.StandingOrderID)
    return { ...row, action, orderLabel: label(action), supported: Boolean(action && ORDER_IDS.has(row.StandingOrderID) && action.Standing === 1) }
  })
  const ambiguous = conditional.some((row, i) => !known(row.Priority) || (i > 0 && row.Priority === conditional[i - 1].Priority))
  let firstTrue = null
  let unresolved = null
  for (const row of conditional) {
    if (conditionalGate.state !== 'open') {
      row.path = conditionalGate.state
    } else if (ambiguous) {
      row.path = 'ambiguous'
    } else if (firstTrue) {
      row.path = 'not-reached'
    } else if (row.state === 'true') {
      firstTrue = row
      row.path = unresolved ? 'if-earlier-false' : 'ends-scan'
    } else if (row.state !== 'false') {
      if (!unresolved) { unresolved = row }
      row.path = 'unresolved'
    } else { row.path = 'false' }
  }
  return { shape: 'rules', flags, conditional, standing, conditionalGate, standingGate, firstTrue, winner: unresolved ? null : firstTrue, unresolved, ambiguous }
}
