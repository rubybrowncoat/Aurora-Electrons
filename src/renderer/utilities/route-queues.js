// The read of the stored queues the route signatures (utilities/route-signatures.js) are worked out from: the race's fleets that repeat a route or hold a queue of two orders or more, their orders and conditional orders, the move actions' own flags, and the race's order templates.

const ORDER_COLUMNS = ['MoveOrderID', 'FleetID', 'MoveOrder', 'MoveActionID', 'StartSystemID', 'DestinationType', 'DestinationID', 'PopulationID', 'DestinationItemType', 'DestinationItemID', 'MaxItems', 'MinDistance', 'MinQuantity', 'OrderDelay', 'OrderDelayRemaining', 'Arrived', 'NewSystemID', 'NewWarpPointID', 'Description']
// The move actions' own flags by id: which order field each uses (an item, a quantity, a minimum) and whether it is a transit.
const loadActions = async (database) => {
  const [rows] = await database.query('select DIM_MoveAction.MoveActionID, DIM_MoveAction.Description, DIM_MoveAction.DestinationItemType as Item, DIM_MoveAction.SpecifyQuanitity as Quantity, DIM_MoveAction.MinQuantity as Minimum, DIM_MoveAction.TransitOrder as Transit from DIM_MoveAction')

  return Object.fromEntries(rows.map((row) => [row.MoveActionID, { name: row.Description, item: row.Item || 0, quantity: row.Quantity > 0, minimum: row.Minimum > 0, transit: row.Transit > 0 }]))
}

const loadTemplates = async (database, { GameID, RaceID }) => {
  const [heads] = await database.query('select FCT_OrderTemplate.OrderTemplateID, FCT_OrderTemplate.TemplateName from FCT_OrderTemplate where FCT_OrderTemplate.GameID = :GameID and FCT_OrderTemplate.RaceID = :RaceID', { replacements: { GameID, RaceID } })
  const [rows] = await database.query('select FCT_MoveOrderTemplate.OrderTemplateID, FCT_MoveOrderTemplate.MoveIndex, FCT_MoveOrderTemplate.MoveActionID, FCT_MoveOrderTemplate.StartSystemID, FCT_MoveOrderTemplate.DestinationType, FCT_MoveOrderTemplate.DestinationID, FCT_MoveOrderTemplate.PopulationID, FCT_MoveOrderTemplate.DestinationItemType, FCT_MoveOrderTemplate.DestinationItemID, FCT_MoveOrderTemplate.MaxItems, FCT_MoveOrderTemplate.MinDistance, FCT_MoveOrderTemplate.MinQuantity, FCT_MoveOrderTemplate.OrderDelay, FCT_MoveOrderTemplate.NewSystemID, FCT_MoveOrderTemplate.NewJumpPointID from FCT_MoveOrderTemplate where FCT_MoveOrderTemplate.GameID = :GameID and FCT_MoveOrderTemplate.OrderTemplateID in (select FCT_OrderTemplate.OrderTemplateID from FCT_OrderTemplate where FCT_OrderTemplate.GameID = :GameID and FCT_OrderTemplate.RaceID = :RaceID)', { replacements: { GameID, RaceID } })
  const byTemplate = new Map(heads.map((head) => [head.OrderTemplateID, { ...head, orders: [] }]))

  rows.forEach((row) => byTemplate.has(row.OrderTemplateID) && byTemplate.get(row.OrderTemplateID).orders.push(row))

  return [...byTemplate.values()]
}

// The stored queues of the race: `{ fleets, orders, actions, conditionals, standing, templates }`. `fleets` are the race's fleets (not a shipping line's) that repeat their orders or hold two or more; `orders` their rows of FCT_MoveOrders (with `PopulationRaceID`, the race that owns the colony an order names); `conditionals` the rows of FCT_FleetConditionalOrder with the condition's description; `standing` the number of standing orders by fleet.
export const loadRouteQueues = async (database, { GameID, RaceID }) => {
  const replacements = { GameID, RaceID }
  const orderColumns = ORDER_COLUMNS.map((name) => `FCT_MoveOrders.${name}`).join(', ')
  const wanted = 'FCT_Fleet.GameID = :GameID and FCT_Fleet.RaceID = :RaceID and FCT_Fleet.ShippingLine = 0 and (FCT_Fleet.CycleMoves = 1 or (select count(*) from FCT_MoveOrders where FCT_MoveOrders.FleetID = FCT_Fleet.FleetID) >= 2)'
  const [fleets] = await database.query(`select FCT_Fleet.FleetID, FCT_Fleet.FleetName, FCT_Fleet.CycleMoves, FCT_Fleet.Speed, FCT_Fleet.IgnoreConditional, FCT_Fleet.IgnoreStanding from FCT_Fleet where ${wanted} order by FCT_Fleet.FleetID`, { replacements })
  const [orders] = await database.query(`select ${orderColumns}, FCT_Population.RaceID as PopulationRaceID from FCT_MoveOrders inner join FCT_Fleet on FCT_Fleet.FleetID = FCT_MoveOrders.FleetID left join FCT_Population on FCT_Population.PopulationID = FCT_MoveOrders.PopulationID and FCT_MoveOrders.PopulationID > 0 where ${wanted} order by FCT_MoveOrders.FleetID, FCT_MoveOrders.MoveOrder`, { replacements })
  const [conditionals] = await database.query('select FCT_FleetConditionalOrder.FleetID, FCT_FleetConditionalOrder.ConditionalOrderID, FCT_FleetConditionalOrder.ConditionID, FCT_FleetConditionalOrder.Priority, FCT_FleetConditionalOrder.CreateFWP, DIM_Condition.Description as ConditionName from FCT_FleetConditionalOrder inner join FCT_Fleet on FCT_Fleet.FleetID = FCT_FleetConditionalOrder.FleetID left join DIM_Condition on DIM_Condition.ConditionID = FCT_FleetConditionalOrder.ConditionID where FCT_Fleet.GameID = :GameID and FCT_Fleet.RaceID = :RaceID', { replacements })
  const counts = {}

  const [rows] = await database.query('select FCT_FleetStandingOrder.FleetID, count(*) as Orders from FCT_FleetStandingOrder inner join FCT_Fleet on FCT_Fleet.FleetID = FCT_FleetStandingOrder.FleetID where FCT_Fleet.GameID = :GameID and FCT_Fleet.RaceID = :RaceID group by FCT_FleetStandingOrder.FleetID', { replacements })

  rows.forEach((row) => { counts[row.FleetID] = row.Orders })

  return { fleets, orders, actions: await loadActions(database), conditionals, standing: counts, templates: await loadTemplates(database, replacements) }
}
