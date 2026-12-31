import { floorRatio, fromDouble, less, multiply, subtract } from './decimal'
import { registerRule } from './provenance'

registerRule({
  id: 'logistics.ordnance',
  versions: ['3.3.x'],
  units: 'rounds',
  verification: 'estimated',
  structure: ['FCT_ClassOrdnanceTemplate and FCT_ShipOrdnanceTemplate, MissileID and Amount', 'FCT_OrdnanceSeries and FCT_OrdnanceSeriesMissileType.Priority', 'FCT_ShipWeapon and FCT_PopulationWeapon, MissileID and Amount', 'FCT_ShipClass.MagazineCapacity and Collier, FCT_MissileType.Size', 'FCT_PopulationInstallations.Amount and DIM_PlanetaryInstallation.MassOrdnanceTransfer'],
  note: 'A ship loadout replaces the class loadout. A lower priority number marks a fallback. Only spare rounds count towards another request. Each round uses its own size in the magazine.',
  assumptions: ['Ships draw on one stockpile in ship ID order. A colony needs an ordnance transfer point. A collier supplies non-colliers in its fleet.', 'The comparison uses saved class magazine capacity, without damage, transfer times, routes or changes to obsolete designs.'],
})

const inventories = (rows, key) => {
  const result = new Map()
  for (const row of rows) {
    if (!Number.isInteger(row.Amount) || row.Amount < 0) throw new Error('Missing or invalid ordnance quantity')
    if (!result.has(row[key])) result.set(row[key], new Map())
    const stock = result.get(row[key])
    stock.set(row.MissileID, (stock.get(row.MissileID) || 0) + row.Amount)
  }
  return result
}

export const loadOrdnance = async (database, { GameID, RaceID }) => {
  const read = async (sql) => (await database.query(sql, { replacements: { GameID, RaceID } }))[0]
  const owned = 'where GameID = :GameID and RaceID = :RaceID'
  const inventory = (table, owner, key) => read(`select ${key}, MissileID, Amount from ${table} where GameID = :GameID and ${key} in (select ${key} from ${owner} ${owned})`)
  const [classes, ships, colonies, series, classRows, shipRows, aboard, stores] = await Promise.all([
    read(`select ShipClassID, ClassName, MagazineCapacity, Collier from FCT_ShipClass ${owned} order by ClassName`),
    read(`select ShipID, ShipName, ShipClassID, FleetID, FleetName, OrbitBodyID from FCT_Ship join FCT_Fleet using (GameID, RaceID, FleetID) ${owned} order by ShipID`),
    read(`select PopulationID, PopName, SystemBodyID, (select sum(i.Amount * d.MassOrdnanceTransfer) from FCT_PopulationInstallations i join DIM_PlanetaryInstallation d using (PlanetaryInstallationID) where i.GameID = p.GameID and i.PopID = p.PopulationID) as Points from FCT_Population p ${owned} order by PopName`),
    read(`select Description, OrdnanceSeriesID, MissileTypeID, Priority from FCT_OrdnanceSeries join FCT_OrdnanceSeriesMissileType using (GameID, RaceID, OrdnanceSeriesID) ${owned} order by Priority desc`),
    inventory('FCT_ClassOrdnanceTemplate', 'FCT_ShipClass', 'ShipClassID'),
    inventory('FCT_ShipOrdnanceTemplate', 'FCT_Ship', 'ShipID'),
    inventory('FCT_ShipWeapon', 'FCT_Ship', 'ShipID'),
    inventory('FCT_PopulationWeapon', 'FCT_Population', 'PopulationID'),
  ])
  const ids = new Set(series.map((row) => row.MissileTypeID))
  for (const rows of [classRows, shipRows, aboard]) {
    for (const row of rows) ids.add(row.MissileID)
  }
  const [designs] = ids.size ? await database.query('select MissileID, Name, Size, ShipDecoy from FCT_MissileType where GameID = :GameID and MissileID in (:ids)', { replacements: { GameID, ids: Array.from(ids) } }) : [[]]
  const missiles = new Map(designs.map((row) => [row.MissileID, row]))
  const missile = (id) => {
    const item = missiles.get(id)
    if (!(item?.Size > 0)) throw new Error(`Missing design or size for ordnance ${id}`)
    if (!item.size) item.size = fromDouble(item.Size)
    return item
  }
  const members = new Map()
  for (const { OrdnanceSeriesID, Description, Priority, MissileTypeID } of series) {
    if (Priority === null) throw new Error('Missing ordnance priority')
    if (!members.has(OrdnanceSeriesID)) members.set(OrdnanceSeriesID, [])
    const list = members.get(OrdnanceSeriesID)
    const item = missile(MissileTypeID)
    Object.assign(item, { series: Description, priority: Priority, seriesId: OrdnanceSeriesID })
    list.push(item)
  }
  const templates = inventories(classRows, 'ShipClassID')
  const overrides = inventories(shipRows, 'ShipID')
  const weapons = inventories(aboard, 'ShipID')
  const stockpiles = inventories(stores, 'PopulationID')
  const byClass = new Map(classes.map((row) => [row.ShipClassID, row]))
  const fleets = new Map()
  const sources = colonies.map((row) => ({ key: `colony:${row.PopulationID}`, name: row.PopName, body: row.SystemBodyID, stock: stockpiles.get(row.PopulationID), transfer: row.Points > 0 }))
  const groups = []
  const classGroups = new Map()
  const groupOf = (hull, template, ship = null) => {
    const requests = Array.from(template, ([id, amount]) => {
      const item = missile(id)
      const list = members.get(item.seriesId)
      return { item, amount, options: list ? list.slice(list.indexOf(item)) : [item] }
    }).sort((a, b) => b.item.MissileID - a.item.MissileID)
    const group = { hull, ship, requests, template }
    groups.push(group)
    return group
  }
  for (const hull of classes) {
    const template = templates.get(hull.ShipClassID)
    if (template) classGroups.set(hull.ShipClassID, groupOf(hull, template))
  }
  const recipients = []
  for (const ship of ships) {
    const hull = byClass.get(ship.ShipClassID)
    if (!hull) continue
    const stock = weapons.get(ship.ShipID)
    if (hull.Collier) {
      const colony = sources.find((source) => source.body && source.body === ship.OrbitBodyID)
      sources.push({ key: `ship:${ship.ShipID}`, name: `${ship.ShipName} (collier, ${ship.FleetName}${colony ? ` at ${colony.name}` : ''})`, fleet: ship.FleetID, stock, transfer: true })
    }
    const override = overrides.get(ship.ShipID)
    const group = override ? groupOf(hull, override, ship) : classGroups.get(hull.ShipClassID)
    if (!group) continue
    if (hull.MagazineCapacity == null) throw new Error(`Missing magazine capacity for ${hull.ClassName}`)
    let free = fromDouble(hull.MagazineCapacity)
    for (const [id, count] of stock || []) {
      const item = missile(id)
      if (!item.ShipDecoy) free = subtract(free, multiply(item.size, fromDouble(count)))
    }
    fleets.set(ship.FleetID, { id: ship.FleetID, name: ship.FleetName, body: ship.OrbitBodyID })
    recipients.push({ ship, group, stock, free })
  }
  return Object.freeze({ sources, fleets: Array.from(fleets.values()).sort((a, b) => a.name.localeCompare(b.name)), groups, recipients })
}

export const localSource = (data, fleetId) => {
  const body = data.fleets.find((fleet) => fleet.id === fleetId)?.body
  return data.sources.find((source) => body && source.body === body)?.key ?? null
}

// A saved round can cover at most one request. Reserve the exact matches before assigning any surplus, even if a newer request is visited first.
const coverage = ({ ship, group, stock, free }, source, available) => {
  const balance = new Map(stock)
  for (const [id, amount] of group.template) balance.set(id, (balance.get(id) || 0) - amount)
  const collier = source?.fleet != null
  const eligible = source?.transfer && (!collier || (source.fleet === ship.FleetID && !group.hull.Collier))
  const requests = collier ? [...group.requests].sort((a, b) => b.item.Size - a.item.Size) : group.requests
  const results = new Map()
  for (const request of requests) {
    const { item, options, amount } = request
    let short = Math.max(0, amount - (stock?.get(item.MissileID) || 0))
    let excess = options.reduce((total, option) => option === item ? total : total + (balance.get(option.MissileID) || 0), 0)
    const counts = options.map(({ MissileID }) => {
      const left = balance.get(MissileID) || 0
      const credit = Math.max(0, Math.min(short, excess, left))
      if (credit) {
        short -= credit
        excess -= credit
        balance.set(MissileID, left - credit)
        balance.set(item.MissileID, -short)
      }
      return { loaded: stock?.get(MissileID) || 0, credit, supply: 0 }
    })
    let supply = 0
    if (eligible && !item.ShipDecoy && !less(free, item.size)) {
      for (const [index, option] of options.entries()) {
        if (supply === short) break
        const stored = available.get(option.MissileID) || 0
        if (!stored || option.ShipDecoy) continue
        const take = Math.min(short - supply, stored, floorRatio(free, option.size))
        available.set(option.MissileID, stored - take)
        free = subtract(free, multiply(option.size, fromDouble(take)))
        counts[index].supply = take
        supply += take
      }
    }
    results.set(request, { ship, counts, short, supply })
  }
  return results
}

export const ordnanceRows = (data, fleetId, source) => {
  const available = new Map(source?.stock)
  const details = new Map()
  for (const recipient of data.recipients) {
    if (fleetId != null && recipient.ship.FleetID !== fleetId) continue
    for (const [request, result] of coverage(recipient, source, available)) {
      if (!details.has(request)) details.set(request, [])
      details.get(request).push(result)
    }
  }
  const rows = []
  for (const group of data.groups) {
    for (const request of group.requests) {
      const ships = details.get(request) || []
      if (!ships.length && fleetId != null) continue
      const counts = request.options.map((option, index) => ({ option, stock: source?.stock?.get(option.MissileID) || 0, loaded: ships.reduce((total, ship) => total + ship.counts[index].loaded, 0), supply: ships.reduce((total, ship) => total + ship.counts[index].supply, 0) }))
      const key = `${group.ship ? `ship:${group.ship.ShipID}` : `class:${group.hull.ShipClassID}`}:${request.item.MissileID}`
      rows.push({ key, hull: group.hull, override: group.ship, request, ships, counts, short: ships.reduce((total, ship) => total + ship.short, 0), supply: ships.reduce((total, ship) => total + ship.supply, 0) })
    }
  }
  return rows.sort((a, b) => Number(b.request.item.seriesId != null) - Number(a.request.item.seriesId != null))
}
