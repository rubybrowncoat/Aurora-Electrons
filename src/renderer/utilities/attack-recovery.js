import { capacity, effectiveSpeed, known, partOf } from './attack-state'
import { add, divide, floor, fromDouble, greater, minimum, multiply, round, subtract, toNumber, ZERO } from './decimal'
import { engineering } from './attack-engineering'

const swarm = (ctx, a) => known(ctx, a.rules?.SpecialNPRID, 'special-race') === 2
const supplies = (ctx, a) => known(ctx, a.ship.CurrentMaintSupplies, 'repair-supplies')
const difference = (left, right) => toNumber(subtract(fromDouble(left), fromDouble(right)))
const surplus = (ctx, mother) => mother ? difference(supplies(ctx, mother), known(ctx, mother.shipClass.MinimumSupplies, 'repair-reserve')) : 0
const budget = (ctx, a, available) => toNumber(add(fromDouble(supplies(ctx, a)), fromDouble(Math.max(0, available))))
const componentType = (ctx, part) => known(ctx, part.design?.ComponentTypeID, 'component-type')

const recharge = (ctx, a, seconds) => {
  const ship = a.ship
  if (ship.ShieldsActive === 0 || ship.MaintenanceState === 2) return
  const maximum = capacity(ctx, a, 12)
  if (maximum === 0 || known(ctx, ship.CurrentShieldStrength, 'shield-strength') >= maximum) return
  if (!known(ctx, ship.ShieldsActive, 'shield-activity') || known(ctx, ship.MaintenanceState, 'maintenance-state') !== 0) return
  let first
  let count = 0
  for (const part of a.components) {
    if (componentType(ctx, part) !== 12) continue
    if (!first) first = part.design
    count += known(ctx, part.working, 'shield-count')
  }
  const rate = known(ctx, first?.RechargeRate, 'shield-recharge')
  if (rate <= 0) ctx.stop('shield-recharge')
  const before = ship.CurrentShieldStrength
  const amount = multiply(multiply(fromDouble(count), fromDouble(known(ctx, first.ComponentValue, 'shield-value'))), divide(fromDouble(seconds), fromDouble(rate)))
  const limit = multiply(fromDouble(maximum), fromDouble(known(ctx, ship.OverhaulFactor, 'overhaul-factor')))
  ship.CurrentShieldStrength = toNumber(minimum(add(fromDouble(before), amount), limit))
  ctx.emit('recovery-shields', { actor: a.id, before, strength: ship.CurrentShieldStrength, seconds })
}

const support = (ctx, a) => {
  const id = known(ctx, a.ship.MothershipID, 'mothership-id')
  if (!id) return null
  const mother = ctx.ships.find((other) => other.id === id && !other.ship.Destroyed)
  if (!mother) ctx.stop('repair-mothership', { actor: a.id, mother: id })

  return known(ctx, a.shipClass.Commercial, 'commercial') || capacity(ctx, mother, 43) > 0 ? mother : null
}

const rating = (ctx, a) => {
  if (swarm(ctx, a)) return known(ctx, a.shipClass.Size, 'ship-size') / 100
  const base = capacity(ctx, a, 26) + capacity(ctx, a, 59) + capacity(ctx, a, 31)
  if (!base) return 1

  return Math.max(1, base * (1 + 5 * (engineering(ctx, a) - 1)))
}

const repairRoll = (ctx, a, mother, seconds, design, cost, tag) => {
  if (cost <= 0) ctx.stop('repair-cost', { actor: a.id, component: design.SDComponentID })
  const combined = add(fromDouble(rating(ctx, a)), mother ? fromDouble(rating(ctx, mother)) : ZERO)
  const chance = multiply(divide(fromDouble(seconds), fromDouble(cost)), combined)
  const details = { actor: a.id, component: design.SDComponentID, mother: mother?.id, threshold: toNumber(chance), seconds }
  const success = greater(chance, fromDouble(1000)) || ctx.roll(1000, tag, details) <= toNumber(floor(chance))
  ctx.emit(tag, { ...details, success })

  return success
}

const damaged = (ctx, part) => known(ctx, part.mounted, 'mounted-count') - known(ctx, part.working, 'working-count')

const autoQueue = (ctx, a) => {
  if (!a.components) ctx.stop('repair-components', { actor: a.id })
  const parts = a.components.filter((part) => damaged(ctx, part) > 0)
  if (!parts.length) return
  const order = new Map(a.damageOrder?.map((id, i) => [id, i]))
  parts.sort((left, right) => {
    const priority = known(ctx, left.design?.RepairPriority, 'repair-priority') - known(ctx, right.design?.RepairPriority, 'repair-priority')
    if (priority) return priority

    return known(ctx, order.get(left.id), 'damage-order') - known(ctx, order.get(right.id), 'damage-order')
  })
  a.repairQueue = []
  for (const part of parts) {
    for (let n = damaged(ctx, part); n > 0; n--) {
      ctx.check()
      a.repairQueue.push(part.id)
    }
  }
}

const repairComponent = (ctx, a, seconds) => {
  if (!a.repairQueue?.length && a.components && !a.components.some((part) => damaged(ctx, part) > 0)) return
  if (known(ctx, a.ship.AutomatedDamageControl, 'automatic-repairs')) autoQueue(ctx, a)
  if (!a.repairQueue) ctx.stop('repair-queue', { actor: a.id })
  if (!a.repairQueue.length) return
  const mother = support(ctx, a)
  const available = surplus(ctx, mother)
  const free = swarm(ctx, a)
  const funds = free ? Infinity : budget(ctx, a, available)
  for (const [index, id] of a.repairQueue.entries()) {
    const part = partOf(a, id)
    const cost = 2 * known(ctx, part?.design?.Cost, 'repair-cost')
    if (cost > funds) {
      ctx.emit('recovery-unaffordable', { actor: a.id, component: id, cost })
      continue
    }
    if (damaged(ctx, part) < 1) ctx.stop('repair-undamaged', { actor: a.id, component: id })
    if (!repairRoll(ctx, a, mother, seconds, part.design, cost, 'recovery-component-roll')) break
    const contribution = Math.min(cost, available)
    const bill = free ? 0 : difference(cost, contribution)
    if (mother) mother.ship.CurrentMaintSupplies = difference(mother.ship.CurrentMaintSupplies, contribution)
    if (!free) a.ship.CurrentMaintSupplies = Math.max(0, difference(a.ship.CurrentMaintSupplies, bill))
    part.working++
    a.repairQueue.splice(index, 1)
    if (part.working === part.mounted && a.damageOrder) {
      const position = a.damageOrder.indexOf(id)
      if (position >= 0) a.damageOrder.splice(position, 1)
    }
    ctx.emit('recovery-component', { actor: a.id, component: id, working: part.working, cost: bill, mother: mother?.id, contribution })
    break
  }
}

const repairArmour = (ctx, a, mother, seconds) => {
  const design = a.armourDesign || a.components?.find((part) => componentType(ctx, part) === 11)?.design
  const cost = known(ctx, design?.Cost, 'armour-cost')
  let available = budget(ctx, a, surplus(ctx, mother))
  if (available < cost * 2) {
    ctx.emit('recovery-unaffordable', { actor: a.id, component: design.SDComponentID, cost: cost * 2 })
    return
  }
  if (!repairRoll(ctx, a, mother, seconds, design, cost, 'recovery-armour-roll')) return
  const limit = known(ctx, design.ComponentValue, 'armour-value')
  let count = 0
  for (const row of [...a.damage].sort((left, right) => right.depth - left.depth)) {
    row.depth--
    count++
    available = difference(available, cost * 2)
    ctx.emit('recovery-armour', { actor: a.id, column: row.column, depth: row.depth, cost: cost * 2, mother: mother.id })
    if (count === limit || available < cost * 2) break
  }
  a.damage = a.damage.filter((row) => row.depth > 0)
  mother.ship.CurrentMaintSupplies = difference(mother.ship.CurrentMaintSupplies, count * cost * 2)
  if (mother.ship.CurrentMaintSupplies < 0) {
    a.ship.CurrentMaintSupplies = difference(a.ship.CurrentMaintSupplies, -mother.ship.CurrentMaintSupplies)
    mother.ship.CurrentMaintSupplies = 0
  }
}

const regenerate = (ctx, a, seconds) => {
  const size = known(ctx, a.shipClass.ArmourWidth, 'armour-width') * known(ctx, a.shipClass.ArmourThickness, 'armour-thickness')
  const cells = toNumber(floor(multiply(fromDouble(size), divide(fromDouble(seconds), fromDouble(432000)))))
  if (!cells) return
  // Lower all the deepest columns together, then spend the last partial layer in the original order.
  let lower = 0
  let upper = a.shipClass.ArmourThickness
  const above = (depth) => a.damage.reduce((sum, row) => sum + Math.max(0, row.depth - depth), 0)
  while (lower < upper) {
    ctx.check()
    const mid = Math.floor((lower + upper) / 2)
    if (above(mid) > cells) lower = mid + 1
    else upper = mid
  }
  let remaining = cells - above(lower)
  for (const row of a.damage) {
    if (row.depth < lower) continue
    const before = row.depth
    row.depth = lower
    if (remaining > 0 && lower > 0) {
      row.depth--
      remaining--
    }
    if (before !== row.depth) ctx.emit('recovery-regeneration', { actor: a.id, column: row.column, before, depth: row.depth })
  }
  a.damage = a.damage.filter((row) => row.depth > 0)
}

export const recover = (ctx, a, seconds, phase) => {
  if (a.ship.Destroyed || !seconds) return
  if (phase !== 'armour') {
    recharge(ctx, a, seconds)
    repairComponent(ctx, a, seconds)
  }
  if (phase === 'components' || a.damage?.length === 0) return
  const carried = known(ctx, a.ship.MothershipID, 'mothership-id') !== 0
  const grows = swarm(ctx, a) && known(ctx, a.shipClass.OtherRaceClassID, 'other-race-class') === 0
  if (!carried && !grows) return
  if (!a.damage) ctx.stop('armour-damage', { actor: a.id })
  const mother = carried && support(ctx, a)
  if (mother) repairArmour(ctx, a, mother, seconds)
  if (grows && a.damage.length) regenerate(ctx, a, seconds)
}

const fleetMembers = (ctx, a) => ctx.ships.filter((other) => !other.ship.Destroyed && other.ship.RaceID === a.ship.RaceID && (other === a || known(ctx, a.fleet?.FleetID, 'fleet-id') === known(ctx, other.fleet?.FleetID, 'fleet-id')))
const independent = (ctx, a) => !known(ctx, a.ship.MothershipID, 'mothership-id') && !known(ctx, a.ship.TractorParentShipID, 'tractor-parent')

const setSpeed = (ctx, group, speed) => {
  for (const a of group) {
    const before = a.fleet.Speed
    a.fleet.Speed = speed
    if (speed === before) continue
    if (speed < before && a.velocity) {
      const length = Math.hypot(a.velocity.x, a.velocity.y)
      if (length > speed) a.velocity = { x: a.velocity.x * speed / length, y: a.velocity.y * speed / length }
    }
    ctx.emit('recovery-speed', { actor: a.id, before, speed })
  }
}

const recalculate = (ctx, group, force) => {
  if (!group.length) return
  let slowest = Infinity
  for (const member of group) {
    if (independent(ctx, member)) slowest = Math.min(slowest, effectiveSpeed(ctx, member))
  }
  const fleet = group[0].fleet
  const maximum = slowest === Infinity ? 1 : slowest
  setSpeed(ctx, group, force || known(ctx, fleet.UseMaximumSpeed, 'maximum-speed-order') ? maximum : Math.min(maximum, known(ctx, fleet.Speed, 'fleet-speed')))
}

const detach = (ctx, a, group) => {
  const id = ctx.ships.reduce((max, other) => Math.max(max, other.fleet?.FleetID ?? 0), 0) + 1
  const moved = new Set([a])
  for (const ship of moved) {
    for (const other of group) {
      if (other.ship.MothershipID === ship.id || other.id === ship.ship.TractorTargetShipID) moved.add(other)
    }
  }
  const parent = group.find((other) => other.id === a.ship.TractorParentShipID)
  if (parent && !moved.has(parent)) {
    parent.ship.TractorTargetShipID = 0
    parent.towHS = 0
    a.ship.TractorParentShipID = 0
  }
  for (const member of moved) {
    ctx.emit('recovery-detached', { actor: member.id, from: member.fleet.FleetID, to: id })
    const { IncrementStartX, IncrementStartY } = member.fleet
    member.fleet = { ...member.fleet, FleetID: id, UseMaximumSpeed: 1, LastFleetDamageTime: 0, Xcor: IncrementStartX, Ycor: IncrementStartY, LastXcor: IncrementStartX, LastYcor: IncrementStartY }
    member.ship.FleetID = id
    member.orders = []
    member.fleetOrder = 0
  }
  recalculate(ctx, [...moved], true)
  recalculate(ctx, group.filter((member) => !moved.has(member)), false)
}

export const afterRecord = (ctx, a, record) => {
  const group = fleetMembers(ctx, a)
  if (record.count > 0 && known(ctx, a.rules?.NPR, 'npr')) {
    a.ship.LastShipDamageTime = ctx.now
    a.fleet.LastFleetDamageTime = ctx.now
    for (const member of group) member.fleet.LastFleetDamageTime = ctx.now
    if (record.weapon) a.ship.LastBeamHitTime = ctx.now
    else if (record.missile) a.ship.LastMissileHitTime = ctx.now
    if (record.penetratedAlive || (record.inward > 0 && !a.ship.Destroyed)) a.ship.LastPenetratingDamageTime = ctx.now
  }
  if (a.ship.Destroyed && !record.acid && (record.actor || record.ground)) {
    const attacker = ctx.ships.find((ship) => ship.id === record.actor)
    const commander = attacker ? attacker.officers?.find((officer) => officer.CommandType === 1)?.CommanderID : ctx.ground.find((ground) => ground.id === record.ground)?.commanderId
    ctx.emit('recovery-kill', { actor: record.actor, ground: record.ground, commander, targetId: a.id, commercial: a.shipClass.Commercial, tonnes: known(ctx, a.shipClass.Size, 'ship-size') * 50 })
  }
  if (a.ship.Destroyed || a.ship.TractorParentShipID > 0) return
  const ordered = known(ctx, group[0].fleet.Speed, 'fleet-speed')
  if (ordered <= 1 || known(ctx, a.ship.TractorParentShipID, 'tractor-parent')) return
  const maximum = effectiveSpeed(ctx, a)
  if (maximum >= ordered) return
  if (group.length > 1) detach(ctx, a, group)
  else setSpeed(ctx, group, maximum)
}

const splitSlowShip = (ctx, a) => {
  const group = fleetMembers(ctx, a)
  if (group.length < 2) return
  if (!a.components) ctx.stop('damaged-components', { actor: a.id })
  if (!a.components.some((part) => damaged(ctx, part) > 0)) return
  const free = group.filter((member) => independent(ctx, member))
  if (free.length < 2) return
  if (ctx.now - known(ctx, a.ship.LastShipDamageTime, 'last-ship-damage') >= 90000) return
  const maximum = effectiveSpeed(ctx, a)
  if (maximum === known(ctx, a.shipClass.MaxSpeed, 'class-speed')) return
  if (free.some((member) => maximum * 10 < effectiveSpeed(ctx, member) * 9)) detach(ctx, a, group)
}

const cap = (ctx, a, field, limit) => {
  const before = known(ctx, a.ship[field], field)
  if (before <= limit) return
  a.ship[field] = limit
  ctx.emit('recovery-capacity', { actor: a.id, field, before, limit })
}

const colonistLoss = (ctx, a) => {
  if (!a.colonists) ctx.stop('colonist-load', { actor: a.id })
  const total = a.colonists.reduce((n, row) => n + known(ctx, row.amount, 'colonist-count'), 0)
  const limit = capacity(ctx, a, 17) + capacity(ctx, a, 50)
  if (total <= limit) return
  const retained = subtract(fromDouble(1), divide(subtract(fromDouble(total), fromDouble(limit)), fromDouble(total)))
  let survivors = 0
  for (const row of a.colonists) {
    row.amount = toNumber(floor(multiply(fromDouble(row.amount), retained)))
    survivors += row.amount
  }
  ctx.emit('recovery-colonists', { actor: a.id, total, limit, survivors })
}

const loseFormations = (ctx, a) => {
  for (const formation of a.formations) {
    ctx.emit('recovery-formation-lost', { actor: a.id, formation: formation.id, commander: formation.commanderId })
    if (formation.commanderId && a.officers) a.officers = a.officers.filter((officer) => officer.CommanderID !== formation.commanderId)
  }
  a.formations.length = 0
}

const troopLoss = (ctx, a) => {
  if (!a.formations) ctx.stop('troop-load', { actor: a.id })
  let total = ZERO
  for (const formation of a.formations) {
    for (const element of formation.elements) total = add(total, multiply(fromDouble(known(ctx, element.units, 'troop-units')), fromDouble(known(ctx, element.size, 'troop-size'))))
  }
  const limit = capacity(ctx, a, 27)
  if (!greater(total, fromDouble(limit))) return
  if (limit === 0) return loseFormations(ctx, a)
  const fraction = divide(subtract(total, fromDouble(limit)), total)
  for (const formation of a.formations) {
    for (const element of formation.elements) {
      const lost = toNumber(round(multiply(fromDouble(element.units), fraction), 0))
      element.units -= lost
      ctx.emit('recovery-troops', { actor: a.id, formation: formation.id, lost, remaining: element.units })
    }
    formation.elements = formation.elements.filter((element) => element.units > 0)
  }
}

const cargoLoss = (ctx, a) => {
  if (!a.cargo) ctx.stop('cargo-load', { actor: a.id })
  let loaded = ZERO
  let measured = ZERO
  for (const row of a.cargo) {
    const tonnes = fromDouble(row.kind === 'trade' ? 2500 : row.kind === 'mineral' ? 2 : known(ctx, row.unitTonnes, 'cargo-unit-tonnes'))
    const weight = multiply(tonnes, fromDouble(known(ctx, row.amount, 'cargo-quantity')))
    loaded = add(loaded, weight)
    measured = add(measured, row.kind === 'component' ? tonnes : weight)
  }
  const available = subtract(fromDouble(capacity(ctx, a, 4)), loaded)
  const space = greater(available, ZERO) ? floor(available) : ZERO
  if (!greater(measured, space)) return
  const retained = subtract(fromDouble(1), divide(subtract(measured, space), measured))
  for (const row of a.cargo) {
    const before = row.amount
    row.amount = toNumber(multiply(fromDouble(before), retained))
    ctx.emit('recovery-cargo', { actor: a.id, kind: row.kind, before, remaining: row.amount })
  }
  a.cargo = a.cargo.filter((row) => row.amount !== 0 || row.kind === 'mineral')
}

export const finishDamage = (ctx, a, phase) => {
  if (phase !== 'speed') {
    if (!a.ship.Destroyed) {
      for (const id of a.losses) {
        if (a.damageOrder && !a.damageOrder.includes(id)) a.damageOrder.push(id)
      }
      if (a.lossFlags.has(17)) colonistLoss(ctx, a)
      if (a.lossFlags.has(12)) cap(ctx, a, 'CurrentShieldStrength', toNumber(multiply(fromDouble(capacity(ctx, a, 12)), fromDouble(known(ctx, a.ship.OverhaulFactor, 'overhaul-factor')))))
      if (a.lossFlags.has(3)) cap(ctx, a, 'Fuel', capacity(ctx, a, 3))
      if (a.lossFlags.has(27) && !ctx.boarding) troopLoss(ctx, a)
      if (a.lossFlags.has(4)) cargoLoss(ctx, a)
      if (a.shipClass.ShieldStrength > 0 && (a.losses.length || ctx.hits.some((record) => record.targetId === a.id))) cap(ctx, a, 'CurrentShieldStrength', a.shipClass.ShieldStrength)
    }
    a.lossFlags.clear()
    a.losses.length = 0
  }
  if (phase !== 'losses' && !a.ship.Destroyed) splitSlowShip(ctx, a)
}

const posts = [12, 1, 8, 9, 10, 11, 15]

const evacuate = (ctx, a) => {
  if (!a.officers) ctx.stop('evacuation-officers', { actor: a.id })
  const aboard = known(ctx, a.ship.CurrentCrew, 'crew')
  const crew = Math.floor(aboard * (25 + ctx.roll(50, 'recovery-crew', { actor: a.id })) / 100)
  const officers = []
  const seen = new Set()
  const order = (officer) => officer.TransportShipID === a.id ? -1 : posts.indexOf(officer.CommandType)
  const eligible = a.officers.filter((officer) => officer.TransportShipID === a.id || posts.includes(known(ctx, officer.CommandType, 'officer-post')))
  eligible.sort((left, right) => order(left) - order(right))
  for (const officer of eligible) {
    const id = known(ctx, officer.CommanderID, 'commander-id')
    if (seen.has(id)) continue
    seen.add(id)
    const escaped = ctx.roll(2, 'recovery-officer', { actor: a.id, commander: id }) === 1
    if (escaped) officers.push(id)
    ctx.emit('recovery-officer-escape', { actor: a.id, commander: id, escaped })
  }
  if (crew || officers.length) a.pod = { crew, officers, x: a.fleet.IncrementStartX, y: a.fleet.IncrementStartY, time: ctx.now }
  ctx.emit('recovery-escape', { actor: a.id, crew, deaths: aboard - crew, officers: officers.length })
}

const cancelOrders = (ctx, other, a) => {
  if (!other.orders?.length) return
  let first = Infinity
  for (const order of other.orders) {
    const fleet = order.DestinationType === 10 && order.DestinationID === a.fleet.FleetID
    const contact = order.DestinationType === 6 && order.DestinationID > 0 && a.contacts?.[other.ship.RaceID]?.UniqueID === order.DestinationID
    if (fleet || contact) first = Math.min(first, known(ctx, order.MoveOrderID, 'move-order-id'))
  }
  if (first === Infinity) return
  other.orders = known(ctx, other.rules?.NPR, 'npr') ? [] : other.orders.filter((order) => known(ctx, order.MoveOrderID, 'move-order-id') < first)
  if (!other.orders.length) other.fleetOrder = 0
  ctx.emit('recovery-orders-cancelled', { actor: other.id, targetId: a.id, remaining: other.orders.length })
}

export const destroyShip = (ctx, a) => {
  if (a.ship.Destroyed) return
  a.ship.Destroyed = 1
  a.operational = false
  a.pod = null
  ctx.emit('recovery-destroyed', { actor: a.id, acid: a.acid?.length })
  a.acid = []
  ctx.detach(a)
  for (const other of ctx.ships) {
    if (other.ship.Destroyed) continue
    cancelOrders(ctx, other, a)
    if (other.ship.MothershipID === a.id) destroyShip(ctx, other)
    if (other.ship.AssignedMSID === a.id) other.ship.AssignedMSID = 0
    if (other.ship.TractorParentShipID === a.id) other.ship.TractorParentShipID = 0
    if (other.ship.TractorTargetShipID === a.id) {
      other.ship.TractorTargetShipID = 0
      other.towHS = 0
    }
  }
  a.contacts = {}
  a.orders = []
  a.fleetOrder = 0
  if (known(ctx, a.rules?.SpecialNPRID, 'special-race') === 0) evacuate(ctx, a)
  if (a.formations) loseFormations(ctx, a)
  a.officers = []
  a.ship.CurrentCrew = 0
  a.cargo = []
  a.colonists = []
  a.ship.TractorTargetShipID = 0
  a.ship.TractorTargetShipyardID = 0
  a.towHS = 0
  recalculate(ctx, fleetMembers(ctx, a), true)
}
