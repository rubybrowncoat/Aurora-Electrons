import { chiefEngineering, engineeringDecimal } from './attack-engineering'
import { destroyShip } from './attack-recovery'
import { installedCapacity, known } from './attack-state'
import { add, ceilRatio, divide, floor, fromDouble, greater, less, minimum, multiply, positive, subtract, toInteger, toNumber } from './decimal'

const ONE = fromDouble(1)
const TWO = fromDouble(2)
const HUNDRED = fromDouble(100)
const SAVE_SCALE = fromDouble(200)
const SAVE_CAP = fromDouble(50)
const whole = (value) => toInteger(floor(value))
const percentage = (amount, total) => whole(multiply(divide(fromDouble(amount), fromDouble(total)), HUNDRED))
const posts = { 18: [1, 10], 65736: [8], 65737: [9], 65738: [11], 225: [12] }

const pick = (ctx, a, electronic, maximum, points) => {
  const actor = a.id
  for (let attempt = 1; attempt <= 20; attempt++) {
    const roll = ctx.roll(maximum, 'internal-chart', { actor, electronic, attempt, points })
    let part
    for (const line of a.components) {
      const threshold = electronic ? line.ElectronicCTH : line.ChanceToHit
      if (threshold >= roll && (!part || line.ChanceToHit < part.ChanceToHit)) part = line
    }
    if (!part) ctx.stop('incomplete-damage-chart', { actor, electronic, roll })
    const working = known(ctx, part.working, 'unknown-component-losses')
    const details = { actor, component: part.id, working, attempt, points, electronic }
    if (working > 0) {
      const quantity = known(ctx, part.NumComponent, 'unknown-design-quantity')
      if (quantity < working) ctx.stop('invalid-design-quantity', details)
      const threshold = percentage(working, quantity)
      if (ctx.roll(100, 'internal-availability', { ...details, threshold }) <= threshold) return part
    }
    ctx.emit('internal-rejected', details)
  }
  ctx.emit('internal-exhausted', { actor, electronic, points })
  if (!electronic) destroyShip(ctx, a)
}

const saved = (ctx, a, part, points) => {
  const cost = known(ctx, part.design.Cost, 'unknown-component-cost')
  const msp = known(ctx, a.ship.CurrentMaintSupplies, 'unknown-msp')
  const details = { actor: a.id, component: part.id, msp, cost, points }
  const supplies = fromDouble(msp)
  const price = fromDouble(cost)
  if (less(supplies, price)) {
    ctx.emit('internal-insufficient-msp', details)

    return false
  }
  const rating = add(add(installedCapacity(ctx, a, 26), installedCapacity(ctx, a, 59)), installedCapacity(ctx, a, 31))
  let threshold = 0
  if (!less(rating, ONE)) {
    const scale = divide(SAVE_SCALE, fromDouble(known(ctx, a.shipClass.Size, 'unknown-ship-size')))
    const base = minimum(SAVE_CAP, floor(multiply(rating, scale)))
    threshold = whole(multiply(base, engineeringDecimal(ctx, a)))
  }
  if (ctx.roll(100, 'internal-damage-control', { ...details, threshold }) > threshold) return false
  a.ship.CurrentMaintSupplies = toNumber(subtract(supplies, price))
  ctx.emit('internal-saved', { ...details, threshold, remainingMSP: a.ship.CurrentMaintSupplies })

  return true
}

const casualties = (ctx, a, part) => {
  const actor = a.id
  if (known(ctx, a.shipClass.Crew, 'unknown-design-crew') > 0) {
    const crew = known(ctx, a.ship.CurrentCrew, 'unknown-crew')
    if (crew < 1) ctx.stop('empty-crewed-ship', { actor })
    const complement = known(ctx, part.design.Crew, 'unknown-component-crew')
    const roll = ctx.roll(10, 'internal-crew', { actor, component: part.id })
    const killed = Math.min(crew - 1, Math.trunc(complement * (0.25 + 0.05 * roll)))
    a.ship.CurrentCrew -= killed
    ctx.emit('internal-casualties', { actor, component: part.id, killed, crew: a.ship.CurrentCrew })
  }
  a.losses.push(part.id)
  if (!a.formations) ctx.stop('unknown-formations', { actor })
  if (!a.formations.some((row) => known(ctx, row.status, 'unknown-boarding-status') === 1)) return
  let fraction = divide(fromDouble(known(ctx, part.design.Size, 'unknown-component-size')), fromDouble(known(ctx, a.shipClass.Size, 'unknown-ship-size')))
  for (const status of [1, 0]) {
    for (const row of a.formations) {
      if (known(ctx, row.status, 'unknown-boarding-status') !== status || (!status && known(ctx, row.raceId, 'unknown-formation-race') !== a.ship.RaceID)) continue
      if (!row.elements) ctx.stop('unknown-formation-elements', { actor, formation: row.id })
      const roll = ctx.roll(10, 'internal-boarding', { actor, formation: row.id })
      fraction = multiply(fraction, fromDouble((5 + roll) / 20))
      for (const element of row.elements) {
        const killed = whole(multiply(fromDouble(known(ctx, element.units, 'unknown-formation-units')), fraction))
        element.units -= killed
        ctx.emit('internal-boarding-loss', { actor, formation: row.id, killed, remaining: element.units })
      }
    }
  }
}

const stationLoss = (ctx, a, component) => {
  if (!posts[component]) return
  if (!a.officers) ctx.stop('unknown-officers', { actor: a.id })
  for (const post of posts[component]) {
    for (let i = 0; i < a.officers.length; i++) {
      const officer = a.officers[i]
      if (known(ctx, officer.CommandType, 'unknown-post') !== post) continue
      const details = { actor: a.id, component, post, commander: officer.CommanderID }
      const killed = ctx.roll(2, 'internal-station', details) === 1
      if (killed) {
        a.officers.splice(i, 1)
        i--
      }
      ctx.emit('internal-officer', { ...details, killed })
    }
  }
}

const missileDesign = (ctx, a, id) => {
  const missile = a.missiles?.find((row) => row.MissileID === id)
  if (!missile) ctx.stop('unknown-stock-design', { actor: a.id, design: id })

  return missile
}

const magazineLoss = (ctx, a, part, exploded) => {
  if (!a.stock) ctx.stop('unknown-stock', { actor: a.id })
  if (!a.stock.some((row) => known(ctx, row.Amount, 'unknown-stock-amount') > 0 && known(ctx, missileDesign(ctx, a, row.MissileID).Size, 'unknown-missile-size') > 0)) return 0
  const remaining = add(installedCapacity(ctx, a, 5), installedCapacity(ctx, a, 22))
  const before = add(remaining, fromDouble(known(ctx, part.design.ComponentValue, 'unknown-magazine-size')))
  if (!positive(before)) ctx.stop('invalid-magazine-capacity', { actor: a.id })
  const fraction = subtract(ONE, divide(remaining, before))
  let damage = 0
  for (const row of a.stock) {
    const amount = known(ctx, row.Amount, 'unknown-stock-amount')
    if (!amount) continue
    const missile = missileDesign(ctx, a, row.MissileID)
    if (known(ctx, missile.ShipDecoy, 'unknown-ship-decoy')) continue
    const count = ceilRatio(multiply(fromDouble(amount), fraction), ONE)
    if (!count) continue
    const primary = exploded ? whole(multiply(fromDouble(count), fromDouble(known(ctx, missile.WarheadStrength, 'unknown-warhead')))) : 0
    let secondary = 0
    // Only the parent warhead needs a successful explosion roll.
    if (known(ctx, missile.SecondStageID, 'unknown-stage-link') > 0) {
      const child = missileDesign(ctx, a, missile.SecondStageID)
      const stages = count * known(ctx, missile.NumSS, 'unknown-stage-count')
      secondary = whole(multiply(fromDouble(stages), fromDouble(known(ctx, child.WarheadStrength, 'unknown-stage-warhead'))))
    }
    row.Amount -= count
    damage += primary + secondary
    ctx.emit('internal-ordnance', { actor: a.id, design: row.MissileID, count, remaining: row.Amount, primary, secondary })
  }
  a.stock = a.stock.filter((row) => row.Amount > 0)

  return damage
}

const componentLoss = (ctx, a, part) => {
  const { design, id } = part
  const type = known(ctx, design.ComponentTypeID, 'unknown-component-type')
  const details = { actor: a.id, component: id, componentType: type }
  casualties(ctx, a, part)
  part.working--
  const chance = known(ctx, design.ExplosionChance, 'unknown-explosion-chance')
  let exploded = false
  if (chance > 0) {
    const threshold = multiply(multiply(fromDouble(chance), HUNDRED), subtract(TWO, chiefEngineering(ctx, a)))
    const roll = ctx.roll(10000, 'internal-explosion', { ...details, threshold: toNumber(threshold) })
    exploded = !greater(fromDouble(roll), threshold)
  }
  let damage = 0
  if (known(ctx, design.Weapon, 'unknown-weapon-flag')) {
    ctx.pruneMount(a, part)
  } else if (type === 19 || type === 25) {
    if (!a.controls) ctx.stop('unknown-controls', details)
    const controls = a.controls.filter((row) => known(ctx, row.FCTypeID, 'unknown-control-design') === id)
    for (const row of controls) known(ctx, row.FCNum, 'unknown-control-number')
    controls.sort((left, right) => left.FCNum - right.FCNum)
    for (let i = part.working; i < controls.length; i++) {
      ctx.removeControl(a, controls[i])
      ctx.emit('internal-control-lost', { actor: a.id, control: id, controlSlot: controls[i].FCNum })
    }
  } else if (type === 5 || type === 1 || type === 18) {
    if (type === 5) damage = magazineLoss(ctx, a, part, exploded)
    else if (exploded) damage = ctx.roll(known(ctx, design.MaxExplosionSize, 'unknown-explosion-size'), 'internal-power', details)
    if (exploded) ctx.emit('internal-secondary-contact', { ...details, damage, x: known(ctx, a.fleet?.IncrementStartX, 'unknown-start-x'), y: known(ctx, a.fleet?.IncrementStartY, 'unknown-start-y') })
  } else if (type === 10) {
    stationLoss(ctx, a, id)
  } else if (type === 29) {
    if (!a.orders) ctx.stop('unknown-fleet-orders', details)
    if (a.orders.some((row) => [64, 217].includes(known(ctx, row.MoveActionID, 'unknown-move-action')))) {
      const fleet = known(ctx, a.fleet?.FleetID, 'unknown-fleet')
      for (const member of ctx.ships) {
        if (member.ship.RaceID !== a.ship.RaceID || member.fleet?.FleetID !== fleet) continue
        member.orders = []
        member.fleetOrder = 0
      }
      ctx.emit('internal-orders-cleared', { ...details, fleet })
    }
  } else if ([3, 4, 12, 17, 27].includes(type)) {
    a.lossFlags.add(type)
  }
  ctx.emit('internal-loss', { ...details, working: part.working, exploded, damage })

  return damage
}

export const penetrate = (ctx, a, points, electronic) => {
  if (a.ship.Destroyed || !(known(ctx, points, 'unknown-penetration') > 0)) return
  if (!a.components?.length || !a.shipClass) ctx.stop('unknown-damage-chart', { actor: a.id, electronic })
  const maximum = known(ctx, electronic ? a.shipClass.ESMaxDACRoll : a.shipClass.MaxDACRoll, 'unknown-chart-maximum')
  for (const line of a.components) {
    known(ctx, line.ChanceToHit, 'unknown-chart-threshold')
    if (electronic) known(ctx, line.ElectronicCTH, 'unknown-electronic-threshold')
  }
  while (points > 0) {
    ctx.check()
    const part = pick(ctx, a, electronic, maximum, points)
    if (!part) return
    if (!part.design) ctx.stop('unknown-component', { actor: a.id, component: part.id })
    const htk = known(ctx, part.design.HTK, 'unknown-htk')
    const details = { actor: a.id, component: part.id, points, htk }
    if (electronic) {
      const threshold = known(ctx, part.design.ElectronicCTD, 'unknown-electronic-resistance')
      if (threshold < 100 && ctx.roll(100, 'internal-resistance', { ...details, threshold }) > threshold) {
        points = Math.max(0, points - htk)
        ctx.emit('internal-resisted', { ...details, remaining: points })
        continue
      }
    }
    if (points < htk) {
      const threshold = percentage(points, htk)
      if (ctx.roll(100, 'internal-partial', { ...details, threshold }) > threshold) {
        ctx.emit('internal-hit', details)

        return
      }
      points = 0
    } else {
      points -= htk
    }
    if (!saved(ctx, a, part, points)) points += componentLoss(ctx, a, part)
  }
}
