// The fleets of the race that hold standing orders, and which of them are on the Civilian Contract standing order (DIM_StandingOrders row 57). The order is configured in FCT_FleetStandingOrder (fleet, order, priority), and that row alone says the order is set. The jobs it queues are ordinary move orders (Load Installation, Unload Installation and, after the last job, Refuel from Colony when the colony allows it), which look the same as manual orders, so a fleet is identified by its standing-order row, never by its move orders; the queued jobs are shown beside it as what the order has produced so far.
//
// How the order is run: it totals the fleet's free cargo space, looks for an installation transfer in the same system and then across systems, and on success may append a refuel from the colony. It uses no fuel of its own: the flight burns the ordinary movement fuel, and the only fuel step is the optional trailing refuel from the colony. It pays nothing: revenue and tax apply to the ships of a shipping line alone, and this read leaves out the fleets of shipping lines, whose standing orders are not run. A fleet set to ignore standing orders keeps the row but does not run it.

import { columnsOf } from './mine-bootstrap-data'

export const CIVILIAN_CONTRACT_ORDER = 57

// DIM_MoveAction: Refuel from Colony, Load Installation, Unload Installation.
export const REFUEL_FROM_COLONY = 7
export const LOAD_INSTALLATION = 176
export const UNLOAD_INSTALLATION = 177

const REQUIRED = { FCT_Fleet: ['FleetID', 'FleetName', 'GameID', 'RaceID'], FCT_FleetStandingOrder: ['FleetID', 'StandingOrderID', 'Priority'], DIM_StandingOrders: ['OrderID', 'Description'], FCT_MoveOrders: ['FleetID', 'MoveActionID'] }

// The race's fleets with a standing order, from a save: `{ supported, reason, fleets }`. Each fleet is { FleetID, FleetName, IgnoreStanding (true, false, or null when the save lacks the column), ships, fuel (litres on board, null when a ship's fuel is not in the save), orders: [{ id, name, priority }] by priority, jobs: { load, unload, refuel } counts of the move orders it holds }.
export const loadStandingFleets = async (database, { GameID, RaceID }) => {
  const tables = Object.keys(REQUIRED)
  const columns = await Promise.all([...tables, 'FCT_Ship'].map((table) => columnsOf(database, table)))
  const missing = tables.filter((table, index) => !REQUIRED[table].every((name) => columns[index].has(name)))

  if (missing.length) {
    return { supported: false, reason: `The save lacks what the standing orders are read from (${missing.join(', ')}).`, fleets: [] }
  }

  const fleetColumns = columns[0]
  const shipColumns = columns[tables.length]
  const replacements = { GameID, RaceID }
  const shipping = fleetColumns.has('ShippingLine') ? 'and FCT_Fleet.ShippingLine = 0' : ''
  const ignore = fleetColumns.has('IgnoreStanding') ? 'FCT_Fleet.IgnoreStanding' : 'null'
  const fuel = shipColumns.has('Fuel') && shipColumns.has('FleetID') ? '(select case when sum(case when FCT_Ship.Fuel is null then 1 else 0 end) > 0 then null else sum(FCT_Ship.Fuel) end from FCT_Ship where FCT_Ship.FleetID = FCT_Fleet.FleetID)' : 'null'
  const ships = shipColumns.has('FleetID') ? '(select count(*) from FCT_Ship where FCT_Ship.FleetID = FCT_Fleet.FleetID)' : 'null'
  const wanted = `FCT_Fleet.GameID = :GameID and FCT_Fleet.RaceID = :RaceID ${shipping} and exists (select 1 from FCT_FleetStandingOrder where FCT_FleetStandingOrder.FleetID = FCT_Fleet.FleetID)`
  const [fleets] = await database.query(`select FCT_Fleet.FleetID, FCT_Fleet.FleetName, ${ignore} as IgnoreStanding, ${ships} as Ships, ${fuel} as Fuel from FCT_Fleet where ${wanted} order by FCT_Fleet.FleetID`, { replacements })
  const [orders] = await database.query(`select FCT_FleetStandingOrder.FleetID, FCT_FleetStandingOrder.StandingOrderID, FCT_FleetStandingOrder.Priority, DIM_StandingOrders.Description from FCT_FleetStandingOrder inner join FCT_Fleet on FCT_Fleet.FleetID = FCT_FleetStandingOrder.FleetID left join DIM_StandingOrders on DIM_StandingOrders.OrderID = FCT_FleetStandingOrder.StandingOrderID where ${wanted} order by FCT_FleetStandingOrder.FleetID, FCT_FleetStandingOrder.Priority`, { replacements })
  const [jobs] = await database.query(`select FCT_MoveOrders.FleetID, FCT_MoveOrders.MoveActionID, count(*) as Orders from FCT_MoveOrders inner join FCT_Fleet on FCT_Fleet.FleetID = FCT_MoveOrders.FleetID where ${wanted} and FCT_MoveOrders.MoveActionID in (${REFUEL_FROM_COLONY}, ${LOAD_INSTALLATION}, ${UNLOAD_INSTALLATION}) group by FCT_MoveOrders.FleetID, FCT_MoveOrders.MoveActionID`, { replacements })
  const byFleet = new Map(fleets.map((fleet) => [fleet.FleetID, { FleetID: fleet.FleetID, FleetName: fleet.FleetName, IgnoreStanding: fleet.IgnoreStanding === null ? null : fleet.IgnoreStanding > 0, ships: fleet.Ships, fuel: fleet.Fuel, orders: [], jobs: { load: 0, unload: 0, refuel: 0 } }]))

  orders.forEach((order) => byFleet.get(order.FleetID).orders.push({ id: order.StandingOrderID, name: order.Description === null ? `Standing order ${order.StandingOrderID}` : order.Description, priority: order.Priority }))
  jobs.forEach((job) => {
    const held = byFleet.get(job.FleetID).jobs

    if (job.MoveActionID === LOAD_INSTALLATION) {
      held.load = job.Orders
    } else if (job.MoveActionID === UNLOAD_INSTALLATION) {
      held.unload = job.Orders
    } else {
      held.refuel = job.Orders
    }
  })

  return { supported: true, reason: '', fleets: [...byFleet.values()] }
}

// The statuses of a fleet's standing orders: `ignored` (the fleet is set to ignore them), `job-queued` (the Civilian Contract has queued an installation load or unload), `waiting` (it is set and has queued none), `other` (the fleet is not on the Civilian Contract).
export const STANDING_STATUSES = ['ignored', 'job-queued', 'waiting', 'other']

// The fleets as rows, in the order read: whether each is on the Civilian Contract, its status, its fuel and its payment. `payment` is `none` for a fleet on the Civilian Contract (the fleets read are never a shipping line's) and null otherwise: another order's payment is not this read's to say. `fuel` is `{ onBoard, refuelQueued }` for a fleet on the order.
export const standingRows = (fleets) => fleets.map((fleet) => {
  const contract = fleet.orders.some((order) => order.id === CIVILIAN_CONTRACT_ORDER)
  const queued = fleet.jobs.load + fleet.jobs.unload > 0
  const status = fleet.IgnoreStanding === true ? 'ignored' : !contract ? 'other' : queued ? 'job-queued' : 'waiting'

  return { ...fleet, contract, status, payment: contract ? 'none' : null, fuel: contract ? { onBoard: fleet.fuel, refuelQueued: fleet.jobs.refuel > 0 } : null }
})
