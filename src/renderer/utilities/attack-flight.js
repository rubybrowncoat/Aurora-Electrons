import { crossSection, distance, effectiveSpeed, jammer, known, position } from './attack-state'

export const missileChance = (design, speed, modifier, jam = 1) => speed === 0 ? 100 : design.Speed / speed * 10 * modifier * Math.max(1, design.ATG) * jam

const activeReach = (range, resolution, signature) => range * Math.min(1, signature / resolution) ** 2
const passiveReach = (strength, signature) => 250000 * Math.sqrt(strength * signature)
const linkedShip = (s) => s.linkedShipId ?? s.targetId
const canSearch = (ctx, d) => known(ctx, d.SensorStrength, 'active-strength') > 0 || known(ctx, d.ThermalStrength, 'thermal-strength') > 0 || known(ctx, d.EMStrength, 'em-strength') > 0
const channels = [['active'], ['thermal'], ['em', 'shield']]
const strengthFields = ['SensorStrength', 'ThermalStrength', 'EMStrength']

const contactDistance = (ctx, s, a, row, channel) => {
  const x = row[`${channel}X`]
  const y = row[`${channel}Y`]
  if (x != null && y != null) return known(ctx, distance(s, { x, y }), 'contact-position')
  if (row[channel] === ctx.now) return known(ctx, distance(s, position(a)), 'contact-position')
  if (row[channel] !== ctx.now - ctx.seconds) ctx.stop('stale-contact-position', { actor: a.id, raceId: s.raceId, channel })

  return distance(s, { x: known(ctx, a.fleet.IncrementStartX, 'contact-x'), y: known(ctx, a.fleet.IncrementStartY, 'contact-y') })
}

const candidates = (ctx, s, method) => {
  const d = s.design
  const strength = known(ctx, d[strengthFields[method - 1]], 'seeker-strength')
  const found = []
  if (strength <= 0) return found
  for (const a of ctx.ships) {
    ctx.check()
    if (a.ship.Destroyed || a.ship.RaceID === s.raceId || a.fleet.SystemID !== s.systemId) continue
    if (!a.contacts) ctx.stop('ship-contacts', { actor: a.id })
    const row = a.contacts[s.raceId]
    if (!row) continue
    for (const channel of channels[method - 1]) {
      if (row[channel] == null) continue
      if (channel === 'em' && row.emitters?.length) {
        for (const emitter of row.emitters) {
          ctx.check()
          const km = contactDistance(ctx, s, a, emitter, channel)
          if (km <= passiveReach(strength, known(ctx, emitter.emStrength, 'contact-strength'))) found.push({ a, row, km })
        }
        continue
      }
      const km = contactDistance(ctx, s, a, row, channel)
      if (method === 1) {
        const range = known(ctx, d.SensorRange, 'seeker-range')
        if (km > range || km > activeReach(range, known(ctx, d.SensorResolution, 'seeker-resolution'), crossSection(ctx, a))) continue
      } else if (km > passiveReach(strength, known(ctx, row[`${channel}Strength`], 'contact-strength'))) continue
      found.push({ a, row, km })
    }
  }

  return found.sort((left, right) => left.km - right.km)
}

const selection = (ctx, s, options, method) => {
  let total = 0
  for (const option of options) {
    total += option.weight
    option.limit = total
  }
  if (!total) return false
  const roll = ctx.roll(total, method ? 'flight-acquire' : 'flight-stage-target', { salvo: s.id, method })
  const { a, weight } = options.find((option) => option.limit >= roll)
  if (method) {
    s.method = method
    s.lurker = false
    delete s.linkedShipId
  } else {
    // An autonomous stage changes the order but keeps the parent's ship link.
    s.linkedShipId = s.targetType === 1 ? linkedShip(s) : 0
  }
  s.targetType = 1
  s.targetId = a.id
  ctx.emit('flight-target', { salvo: s.id, targetId: a.id, linkedShipId: linkedShip(s), method, weight, total })

  return true
}

const acquire = (ctx, s) => {
  const d = s.design
  for (let method = 1; method <= 3; method++) {
    const options = []
    for (const option of candidates(ctx, s, method)) {
      const speed = effectiveSpeed(ctx, option.a)
      let factor = 1
      if (speed) {
        if (!known(ctx, d.Speed, 'design-speed')) continue
        known(ctx, d.ATG, 'terminal-guidance')
        const j = Math.trunc(jammer(ctx, option.a, 192))
        if (j > 0 && j > known(ctx, d.ECCM, 'missile-eccm')) factor = 0.75 ** j
      }
      const chance = missileChance(d, speed, known(ctx, s.modifier, 'launch-modifier'), factor)
      if (chance <= 0) continue
      option.weight = Math.max(1, Math.trunc(Math.min(100, chance)))
      options.push(option)
    }
    if (selection(ctx, s, options, method)) return true
  }

  return false
}

const assignStage = (ctx, s) => {
  const reach = s.speed * s.endurance
  if (!reach) return
  const seen = new Set()
  const options = []
  for (let method = 1; method <= 3; method++) {
    for (const option of candidates(ctx, s, method)) {
      const { a, row } = option
      if (seen.has(a.id)) continue
      seen.add(a.id)
      if (row.excluded || a.formations?.some((formation) => formation.raceId === s.raceId)) continue
      const km = distance(s, position(a))
      if (km >= reach || km >= reach - known(ctx, a.shipClass.MaxSpeed, 'target-class-speed') * s.endurance) continue
      if (row.excluded == null && !a.formations) ctx.stop('stage-exclusion', { actor: a.id })
      option.weight = Math.max(1, Math.floor(known(ctx, a.shipClass.Size, 'target-size') * 10000000 / Math.max(10000, km) * (row.commercial ? 0.1 : 1)))
      options.push(option)
    }
  }
  selection(ctx, s, options, 0)
}

export const deploy = (ctx, parent) => {
  const id = known(ctx, parent.design.SecondStageID, 'stage-id')
  const design = parent.designs?.find((row) => row.MissileID === id)
  const count = known(ctx, parent.design.NumSS, 'stage-count') * parent.rounds.length
  if (!design || !id || !Number.isSafeInteger(count) || count <= 0) ctx.stop('invalid-stage', { salvo: parent.id, design: id })
  const ancestry = parent.ancestry ? [...parent.ancestry, parent.design.MissileID] : [parent.design.MissileID]
  if (ancestry.includes(id)) ctx.stop('stage-cycle', { salvo: parent.id, design: id })
  const { x, y, raceId, systemId, origin, control, modifier, targetType, targetId, method, lurker, detonation, aim, designs } = parent
  const speed = known(ctx, design.Speed, 'stage-speed')
  const endurance = known(ctx, design.Endurance, 'stage-endurance')
  const child = ctx.newSalvo({ design, designs, ancestry, x, y, raceId, systemId, origin, control, modifier, targetType, targetId, method, lurker, detonation, aim, speed, endurance }, count, parent)
  if (parent.linkedShipId != null) child.linkedShipId = parent.linkedShipId
  if (!control) assignStage(ctx, child)
  if (!speed || lurker) {
    child.targetType = 0
    child.targetId = 0
    delete child.linkedShipId
  }
  ctx.emit('flight-deploy', { salvo: parent.id, child: child.id, count, design: id, targetId: child.targetId, x, y })
  ctx.removeSalvo(parent, 'deployed')

  return child
}

const project = (ctx, s, point, previous, speed, againstShip, moved) => {
  const range = distance(s, point)
  const standoff = againstShip ? s.detonation : 0
  const pursuit = againstShip ? Math.trunc(s.speed) : s.speed
  if (!speed || !pursuit || range <= (againstShip ? standoff : speed * ctx.seconds)) return point
  const interval = Math.max(ctx.seconds, range / (againstShip ? pursuit : speed) / 100)
  const length = distance(point, previous)
  const dx = length ? (point.x - previous.x) / length : -1
  const dy = length ? (point.y - previous.y) / length : 0
  let best = point
  let gap = range
  for (let i = 1; i < 200; i++) {
    const t = i * interval
    const elapsed = moved ? t - ctx.seconds : t
    const travel = speed * elapsed
    const candidate = { x: point.x + dx * travel, y: point.y + dy * travel }
    const short = distance(s, candidate) - (pursuit * (againstShip ? t : elapsed) + standoff)
    if (short <= 0) return candidate
    if (short >= gap) break
    gap = short
    best = candidate
  }

  return best
}

const offset = (s, point, gap) => ({ x: point.x + (s.x - point.x) * (s.detonation / gap), y: point.y + (s.y - point.y) * (s.detonation / gap) })

const shipAim = (ctx, s, a, time) => {
  if (!a.contacts) ctx.stop('ship-contacts', { actor: a.id })
  const row = a.contacts[s.raceId]
  if (!row || !channels[Math.max(1, s.method) - 1]?.some((channel) => row[channel] === time)) return null
  const point = position(a)
  const previous = { x: known(ctx, a.fleet.IncrementStartX, 'previous-x'), y: known(ctx, a.fleet.IncrementStartY, 'previous-y') }
  const moved = time !== ctx.now && (previous.x !== point.x || previous.y !== point.y)
  let aim = point
  if (moved) aim = project(ctx, s, point, previous, known(ctx, a.fleet.Speed, 'target-speed'), true, true)
  else if (s.detonation > 0) {
    const gap = distance(s, point)
    if (gap) aim = offset(s, point, gap)
  }
  if (!(s.detonation > 0)) return aim
  if (aim.x === s.x && aim.y === s.y) aim = { x: aim.x + 100, y: aim.y + 100 }

  return offset(s, aim, distance(s, aim))
}

const guidance = (ctx, s, time) => {
  if (s.targetType === 1) {
    const a = ctx.ships.find((ship) => ship.id === linkedShip(s))
    if (!a && linkedShip(s)) ctx.stop('missing-flight-target', { salvo: s.id, targetId: linkedShip(s) })
    if (!a || a.ship.Destroyed || a.fleet.SystemID !== s.systemId) return null

    return shipAim(ctx, s, a, time)
  }
  if (s.targetType !== 3) ctx.stop('flight-target-kind', { salvo: s.id })
  const target = ctx.salvos.find((other) => other.id === s.targetId)
  if (!target || target.systemId !== s.systemId || target.contacts[s.raceId]?.updated !== time) return null

  return project(ctx, s, { x: target.x, y: target.y }, { x: target.lastX, y: target.lastY }, target.speed, false, time !== ctx.now && target.moved)
}

const validAim = (point) => point && (point.x !== 0 || point.y !== 0)

export const arrivalSeconds = (ctx, s) => {
  if (!s.targetId || !s.speed || !s.rounds.length) return null
  const aim = guidance(ctx, s, ctx.now)

  return validAim(aim) ? known(ctx, distance(s, aim), 'aim-distance') / s.speed : null
}

const advance = (ctx, s, arrivals) => {
  const d = s.design
  const carrier = known(ctx, d.SecondStageID, 'stage-id') > 0
  if (carrier && !s.designs?.some((row) => row.MissileID === d.SecondStageID)) ctx.stop('missing-stage', { salvo: s.id, design: d.SecondStageID })
  if (!s.speed && !carrier) {
    if (!canSearch(ctx, d) && !known(ctx, d.Geostrength, 'geo-strength')) ctx.removeSalvo(s, 'inert')

    return
  }
  if (!s.targetId && !acquire(ctx, s)) {
    if (s.speed > 0 && !s.lurker) s.endurance -= ctx.seconds
    ctx.emit('flight-search', { salvo: s.id, endurance: s.endurance, lurker: s.lurker })
    if (s.speed > 0 && !s.lurker && s.endurance <= 0) ctx.removeSalvo(s, 'exhausted')

    return
  }
  let aim = guidance(ctx, s, ctx.now - ctx.seconds)
  if (!validAim(aim)) {
    if (!canSearch(ctx, d)) return ctx.removeSalvo(s, 'lost-guidance')
    ctx.emit('flight-lost', { salvo: s.id, targetId: s.targetId })
    if (!s.speed) return
    aim = s.aim ?? { x: 0, y: 0 }
  }
  s.aim = aim
  s.moved = true
  const gap = known(ctx, distance(s, aim), 'aim-distance')
  const shortFuel = s.speed > 0 && s.endurance < ctx.seconds
  const travel = s.speed * (shortFuel ? s.endurance : ctx.seconds)
  if (s.speed > 0 && !shortFuel) s.endurance -= ctx.seconds
  if (travel >= gap) {
    const ship = s.targetType === 1 && known(ctx, d.MaxDetonationRange, 'maximum-standoff') === 0 && ctx.ships.find((a) => a.id === linkedShip(s))
    const end = ship ? position(ship) : aim
    s.x = end.x
    s.y = end.y
    ctx.emit('flight-arrive', { salvo: s.id, targetId: s.targetId, x: s.x, y: s.y, endurance: s.endurance })
    arrivals.push(s)

    return
  }
  if (s.speed > 0) {
    s.lastX = s.x
    s.lastY = s.y
    const fraction = travel / gap
    s.x += (aim.x - s.x) * fraction
    s.y += (aim.y - s.y) * fraction
  }
  const remaining = gap - travel
  ctx.emit('flight-move', { salvo: s.id, x: s.x, y: s.y, aimX: aim.x, aimY: aim.y, remaining, endurance: s.endurance })
  if (carrier && remaining <= known(ctx, d.SeparationRange, 'separation-range')) deploy(ctx, s)
  else if (shortFuel) ctx.removeSalvo(s, 'exhausted')
}

const category = (s) => s.design.ShipDecoy === 1 ? 2 : s.targetType === 3 && s.targetId ? 1 : 0

export const moveSalvos = (ctx) => {
  const arrivals = []
  const pending = ctx.salvos.filter((s) => s.rounds.length)
  for (const s of pending) {
    s.moved = false
    known(ctx, s.design.ShipDecoy, 'ship-decoy')
    known(ctx, s.design.Size, 'missile-size')
    known(ctx, s.speed, 'flight-speed')
    if (s.speed) known(ctx, s.endurance, 'endurance')
  }
  pending.sort((a, b) => category(b) - category(a) || b.design.Size - a.design.Size || b.rounds.length - a.rounds.length)
  for (const s of pending) {
    ctx.check()
    advance(ctx, s, arrivals)
  }

  return arrivals
}

const sensorSources = (ctx, ships) => {
  const sources = []
  const emissions = new Map()
  for (const a of ships) {
    const base = { ...position(a), raceId: a.ship.RaceID, systemId: a.fleet.SystemID }
    let thermal = 0
    let em = 0
    if (!a.components) ctx.stop('ship-sensors', { actor: a.id })
    let elint = 0
    for (const part of a.components) {
      ctx.check()
      const d = part.design
      const type = known(ctx, d?.ComponentTypeID, 'sensor-type')
      if (![8, 24, 41, 66].includes(type) || !known(ctx, part.working, 'working-sensors')) continue
      if (type === 24) {
        const on = known(ctx, a.ship.ActiveSensorsOn, 'active-switch')
        const resolution = known(ctx, d.Resolution, 'sensor-resolution')
        if (on ? resolution > known(ctx, a.ship.MaxActiveResolution, 'active-resolution-limit') : resolution !== 1 || !known(ctx, a.rules?.NPR, 'sensor-npr')) continue
        sources.push({ ...base, thermal: 0, em: 0, activeRange: d.MaxSensorRange, resolution: Math.trunc(resolution), eccm: on ? d.ECCM : 0 })
        if (!emissions.has(a)) emissions.set(a, [])
        emissions.get(a).push(d)
      } else {
        const strength = known(ctx, d.ComponentValue, 'passive-strength')
        if (type === 66) elint += strength * part.working
        else if (type === 8) thermal = Math.max(thermal, strength)
        else em = Math.max(em, strength)
      }
    }
    em = Math.max(em, Math.trunc(elint))
    if (em || thermal) sources.push({ ...base, activeRange: 0, em, thermal })
  }
  for (const s of ctx.salvos) {
    const { SensorRange: activeRange, SensorResolution: resolution, ECCM: eccm, ThermalStrength: thermal, EMStrength: em } = s.design
    if (activeRange === 0 && thermal === 0 && em === 0) continue
    sources.push({ raceId: s.raceId, systemId: s.systemId, x: s.x, y: s.y, activeRange, resolution, eccm, thermal, em })
  }
  for (const sensor of ctx.sensors) sources.push(sensor)

  return { sources, emissions }
}

const shipHeat = (ctx, a) => {
  if (a.modifiers?.thermalSignature != null) return known(ctx, a.modifiers.thermalSignature, 'thermal-signature')
  const size = known(ctx, a.shipClass.Size, 'ship-size')
  if (!a.orders?.length && !a.velocity?.x && !a.velocity?.y) return size / 20
  const engine = a.components.find((part) => part.design.ComponentTypeID === 1)
  if (!engine) return 0
  const power = known(ctx, engine.design.ComponentValue, 'engine-power') * known(ctx, engine.NumComponent, 'engine-count')
  const maximum = Math.trunc(power / (size + known(ctx, a.towHS, 'tow-size')) * 1000)
  if (!maximum) return 0

  return Math.max(size / 20, power * known(ctx, engine.design.StealthRating, 'engine-stealth') * (known(ctx, a.fleet.Speed, 'fleet-speed') / maximum))
}

const salvoHeat = (ctx, d) => known(ctx, d.EngineID, 'missile-engine') ? known(ctx, d.EngineValue, 'engine-value') * known(ctx, d.NumEngines, 'engine-count') : known(ctx, d.Size, 'missile-size') / 400

const record = (ctx, target, raceId, channel, strength, ship, resolution = null) => {
  const key = !ship && channel === 'active' ? 'updated' : channel
  if (!target.contacts) ctx.stop('missing-contacts', { raceId })
  const row = target.contacts[raceId] ?? (target.contacts[raceId] = ship ? {} : { updated: null, seconds: 0, hostile: true })
  if (resolution != null) {
    const emitters = row.emitters ?? (row.emitters = [])
    let contact = emitters.find((item) => item.resolution === resolution && item.emStrength === strength)
    if (!contact) {
      contact = { resolution, emStrength: strength }
      emitters.push(contact)
    }
    if (contact.em === ctx.now) return
    const point = position(target)
    Object.assign(contact, { em: ctx.now, emX: point.x, emY: point.y })
    if (row.em === ctx.now && row.emStrength >= strength) return
  } else if (row[key] === ctx.now) return
  if (key === 'updated') row.seconds = row.updated === ctx.now - ctx.seconds ? known(ctx, row.seconds, 'tracking-seconds') + ctx.seconds : 0
  row[key] = ctx.now
  if (ship) {
    const { x, y } = position(target)
    row[`${channel}X`] = x
    row[`${channel}Y`] = y
  }
  if (channel !== 'active') row[`${channel}Strength`] = strength
  ctx.emit('flight-detect', { raceId, channel, strength, ...(ship ? { actor: target.id } : { salvo: target.id, seconds: row.seconds }) })
}

const detect = (ctx, source, target, ship, emissions) => {
  ctx.check()
  const { raceId, systemId, activeRange, resolution, thermal, em } = source
  if (systemId !== (ship ? target.fleet.SystemID : target.systemId) || raceId === (ship ? target.ship.RaceID : target.raceId)) return
  const km = known(ctx, distance(source, ship ? position(target) : target), 'sensor-distance')
  const d = target.design
  if (known(ctx, activeRange, 'active-range') > 0 && km <= activeRange) {
    const signature = ship ? crossSection(ctx, target) : Math.max(0.3, known(ctx, d.Size, 'missile-size') / 20)
    let reach = activeReach(activeRange, known(ctx, resolution, 'sensor-resolution'), signature)
    if (ship && km <= reach) {
      const j = jammer(ctx, target, 82)
      if (j > 0) reach *= 0.75 ** Math.max(0, j - known(ctx, source.eccm, 'sensor-eccm'))
    }
    if (km <= reach) record(ctx, target, raceId, 'active', signature, ship)
  }
  if (known(ctx, thermal, 'thermal-strength') > 0) {
    const heat = ship ? shipHeat(ctx, target) : salvoHeat(ctx, d)
    if (heat > 0 && km <= passiveReach(thermal, heat)) record(ctx, target, raceId, 'thermal', heat, ship)
  }
  if (known(ctx, em, 'em-strength') <= 0) return
  let emission
  if (ship) {
    const shield = target.modifiers?.shieldSignature ?? (target.ship.CurrentShieldStrength !== 0 && known(ctx, target.ship.ShieldsActive, 'shield-switch') ? known(ctx, target.ship.CurrentShieldStrength, 'shield-strength') * 30 : 0)
    if (shield > 0 && km <= passiveReach(em, shield)) record(ctx, target, raceId, 'shield', shield, true)
    if (target.modifiers?.emSignature == null) {
      for (const sensor of emissions.get(target) || []) {
        const resolution = Math.trunc(sensor.Resolution)
        const signature = Math.max(1, Math.trunc(known(ctx, sensor.ComponentValue, 'active-strength')) * resolution)
        if (km <= passiveReach(em, signature)) record(ctx, target, raceId, 'em', signature, true, resolution)
      }

      return
    }
    emission = known(ctx, target.modifiers.emSignature, 'em-signature')
  } else {
    if (known(ctx, d.SensorStrength, 'active-strength') <= 0) return
    emission = d.SensorStrength * known(ctx, d.SensorResolution, 'sensor-resolution')
  }
  if (emission > 0 && km <= passiveReach(em, emission)) record(ctx, target, raceId, 'em', emission, ship)
}

export const sweep = (ctx, launchesOnly = false) => {
  const targets = launchesOnly ? ctx.salvos.filter((s) => s.launched === ctx.now) : ctx.salvos
  if (launchesOnly && !targets.length) return
  const ships = ctx.ships.filter((a) => !a.ship.Destroyed && !known(ctx, a.ship.MothershipID, 'mothership'))
  if (!launchesOnly) {
    // Preserve a supplied track's position before its first missed sweep.
    for (const a of ships) {
      if (!a.contacts) ctx.stop('ship-contacts', { actor: a.id })
      for (const row of Object.values(a.contacts)) {
        if (!row) continue
        for (const channel of ['active', 'thermal', 'em', 'shield']) {
          if (row[channel] !== ctx.now - ctx.seconds || row[`${channel}X`] != null) continue
          row[`${channel}X`] = a.fleet.IncrementStartX
          row[`${channel}Y`] = a.fleet.IncrementStartY
        }
      }
    }
  }
  const { sources, emissions } = sensorSources(ctx, ships)
  const active = new Set()
  for (const sensor of sources) {
    let source = sensor
    if (sensor.activeRange > 0) {
      const key = `${sensor.raceId}:${sensor.systemId}:${sensor.x}:${sensor.y}:${sensor.activeRange}:${sensor.resolution}`
      if (active.has(key)) source = { ...sensor, activeRange: 0 }
      else active.add(key)
    }
    if (!launchesOnly) {
      for (const ship of ships) detect(ctx, source, ship, true, emissions)
    }
    for (const salvo of targets) detect(ctx, source, salvo, false, emissions)
  }
}
