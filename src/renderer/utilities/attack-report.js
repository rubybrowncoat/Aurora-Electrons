import { ATTACK_MOUNTS } from './attack-mounts'
import { ATTACK_PAYLOADS } from './attack-payloads'
import { prepareAttackPlan } from './attack-plan'
import { attackParticipant, attackScenario, isLauncher, mountFields, MOTION_FIELDS, SHIP_FIELDS } from './attack-scenario'
import { ATTACK_MODEL, ATTACK_STREAM, MAX_ATTACK_TRIALS } from './attack-trials'

const FORMAT = 'aurora-electrons-attack-report'
const VERSION = 1
export const MAX_ATTACK_REPORT_BYTES = 16 * 1024 * 1024
const WORK = 30000
const MAX_DEPTH = 20
const MAX_NODES = 1500000
const MAX_COLUMNS = 10000
const record = (value) => value !== null && typeof value === 'object' && Object.getPrototypeOf(value) === Object.prototype
const integer = (value, min = 0, max = Number.MAX_SAFE_INTEGER) => Number.isSafeInteger(value) && value >= min && value <= max
const text = (value) => typeof value === 'string' && value.trim().length > 0
const ensure = (ok, message = 'The attack report contains an invalid or missing record.') => {
  if (!ok) throw new RangeError(message)
}
const shape = (value, keys) => ensure(record(value) && Object.keys(value).length === keys.length && keys.every((key) => Object.hasOwn(value, key)))
const list = (value, limit, check) => {
  ensure(Array.isArray(value) && value.length <= limit)
  for (const item of value) check(item)
}

const checkSize = (body) => {
  ensure(typeof body === 'string' && body.length <= MAX_ATTACK_REPORT_BYTES && (body.length * 3 <= MAX_ATTACK_REPORT_BYTES || new TextEncoder().encode(body).length <= MAX_ATTACK_REPORT_BYTES), 'Choose an attack report no larger than 16 MiB.')
}

// Refuse excessive nesting and very large collections before the JSON parser allocates them. Leave syntax and escaping to JSON.parse.
const parse = (body) => {
  checkSize(body)
  const separators = []
  let depth = 0
  let items = 0
  let quoted = false
  for (let i = 0; i < body.length; i++) {
    const c = body[i]
    if (quoted && c === '\\') i++
    else if (c === '"') quoted = !quoted
    else if (!quoted) {
      if (c === '[' || c === '{') {
        ensure(++depth <= MAX_DEPTH)
        separators[depth] = 0
        items++
      } else if (c === ']' || c === '}') ensure(--depth >= 0)
      else if (c === ',') {
        ensure(++separators[depth] < WORK)
        items++
      }
      ensure(items <= 2 * MAX_NODES)
    }
  }
  try {
    return JSON.parse(body)
  } catch {
    throw new RangeError('The file is not valid JSON.')
  }
}

// Count repeated references each time they would be serialised. Optional event details with no value disappear from JSON objects.
const bounded = (root, nodes, result = false) => {
  let characters = MAX_ATTACK_REPORT_BYTES
  const visit = (value, depth) => {
    ensure(--nodes >= 0 && depth <= MAX_DEPTH, 'The attack report contains too many entries or nested records.')
    if (value === null || typeof value === 'boolean') return
    if (typeof value === 'number') {
      ensure(Number.isFinite(value) && (result || Math.abs(value) <= Number.MAX_SAFE_INTEGER))
    } else if (typeof value === 'string') {
      characters -= value.length
      ensure(value.length <= 4096 && characters >= 0)
    } else if (Array.isArray(value)) {
      ensure(value.length <= WORK)
      for (const item of value) visit(item, depth + 1)
    } else {
      ensure(record(value))
      const keys = Object.keys(value)
      ensure(keys.length <= 1024)
      for (const key of keys) {
        ensure(key.length <= 96 && key !== '__proto__' && key !== 'constructor' && key !== 'prototype' && key !== '__ob__' && key !== 'toJSON')
        characters -= key.length
        ensure(characters >= 0)
        if (!result || value[key] !== undefined) visit(value[key], depth + 1)
      }
    }
  }
  visit(root, 1)
}

// JSON object order is immaterial. Arrays, including draws within the same second, retain their order.
const equal = (stored, actual) => {
  if (stored === actual) return true
  if (Array.isArray(stored)) return Array.isArray(actual) && stored.length === actual.length && stored.every((item, index) => equal(item, actual[index]))
  if (!record(stored) || !record(actual)) return false
  const keys = Object.keys(stored)
  let count = 0
  for (const key of Object.keys(actual)) {
    if (actual[key] !== undefined) count++
  }
  return count === keys.length && keys.every((key) => Object.hasOwn(actual, key) && equal(stored[key], actual[key]))
}

const damage = (rows, width, thickness, minDepth = 1) => {
  if (rows === null) return
  const seen = new Set()
  list(rows, MAX_COLUMNS, (row) => {
    shape(row, ['column', 'depth'])
    ensure(integer(row.column, 1, width ?? MAX_COLUMNS) && integer(row.depth, minDepth, thickness ?? MAX_COLUMNS) && !seen.has(row.column))
    seen.add(row.column)
  })
}

// Snapshot rows have a fixed projection. The engine merges the fit and its runtime fields into the actor, so neither can admit extra actor settings.
const columns = (fields) => {
  const keys = fields.split(' ')
  return (row) => {
    shape(row, keys)
    for (const key of keys) {
      const value = row[key]
      if (value === null) continue
      if (key === 'ActiveJammerOn' && (value === 'TRUE' || value === 'FALSE')) continue
      if (key.endsWith('Name') || ['kind', 'name', 'channel'].includes(key)) ensure(typeof value === 'string')
      else ensure(Number.isFinite(value))
    }
  }
}
const shipRow = columns('GameID RaceID ShipID ShipName ShipClassID FleetID MothershipID AssignedMSID Destroyed ActiveSensorsOn MaxActiveResolution ActiveJammerOn Autofire SyncFire FireDelay SensorDelay LastFiringTime LastTransitTime LastShipDamageTime LastBeamHitTime LastMissileHitTime LastPenetratingDamageTime ShieldsActive CurrentShieldStrength CurrentCrew CrewMorale GradePoints TFPoints Fuel OverhaulFactor CurrentMaintSupplies AutomatedDamageControl MaintenanceState TractorParentShipID TractorTargetShipID TractorTargetShipyardID BioEnergy DecoyThreshold')
const classRow = columns('GameID RaceID ShipClassID ClassName Size Commercial Crew MaxSpeed ClassCrossSection ClassThermal ControlRating ReactorPower RequiredPower MagazineCapacity DecoyCapacity ShieldStrength ArmourWidth ArmourThickness NoArmour MaxDACRoll ESMaxDACRoll DCRating MaintSupplies MinimumSupplies OtherRaceClassID PDProtectionPriority ActiveJammerStrength FireControlJammerStrength MissileJammerStrength MissileJammerCount MissileType')
const fleetRow = columns('GameID RaceID FleetID FleetName SystemID Xcor Ycor Speed LastXcor LastYcor LastMoveTime IncrementStartX IncrementStartY TFTraining UseMaximumSpeed MaxNebulaSpeed OrbitBodyID OrbitLagrangeID LastFleetDamageTime')
const designRow = columns('GameID SDComponentID Name ComponentTypeID ComponentValue Size Cost Crew HTK ExtraHTK ElectronicSystem ElectronicCTD NoMaintFailure NoScrap StealthRating ExplosionChance MaxExplosionSize Weapon BeamWeapon SpecialFunction SingleSystemOnly SpinalWeapon TurretWeaponID IgnoreShields IgnoreArmour ElectronicOnly ArmourRetardation DamageOutput MaxWeaponRange RangeModifier NumberOfShots WeaponToHitModifier TrackingSpeed ECCM MaxSensorRange Resolution FCRangeModifier FCSpeedModifier PowerRequirement RechargeRate RateOfFire HangarReloadOnly BGTech1 TechTypeID RepairPriority')
const missileRow = columns('GameID MissileID Name Size Speed EngineID NumEngines MaxRange Endurance FuelRequired TotalFlightTime WarheadStrength MultipleWarheads RadDamage LaserWarhead LaserWarheadRangeModifier MinDetonationRange MaxDetonationRange SecondStageID NumSS SeparationRange ShipDecoy NumDecoys Lurker Retargeting ECM ECCM MissileECM MR SensorStrength SensorResolution SensorRange ThermalStrength EMStrength Geostrength ATG GroundDamage GroundBaseDamage GroundAP GroundShots EngineValue')
const shipLists = {
  assignments: columns('GameID ShipID WeaponID WeaponNum FCTypeID FCNum'),
  controls: columns('GameID ShipID FCTypeID FCNum TargetID TargetType OpenFire FiredThisPhase PointDefenceMode PointDefenceRange PointDefencePriority PDFireConcentration MinimumAMMRange'),
  recharges: columns('GameID ShipID WeaponID WeaponNumber RechargeRemaining'),
  chosen: columns('GameID ShipID WeaponID WeaponNum MissileID'),
  stock: columns('GameID ShipID MissileID Amount'),
  shipLoadout: columns('GameID ShipID MissileID Amount'),
  decoys: columns('GameID ShipID LauncherID LauncherNum'),
  acid: columns('GameID TargetShipID ArmourColumn PointOfDamageTime RemainingDamage LastDamageTime BurnOrder'),
}
const orderRow = columns('MoveOrderID MoveActionID DestinationType DestinationID')
const techRow = columns('TechSystemID TechTypeID DevelopCost AdditionalInfo AdditionalInfo2')
const bonusRow = columns('GameID CommanderID BonusID BonusValue')
const passengerRow = columns('CommanderID CommandType CommandID TransportShipID NavalAdminCommandID')
const classLoadoutRow = columns('GameID ShipClassID MissileID Amount')
const rulesRow = columns('GameID GameTime SubPulseLength OneSecondSubPulse NoOverhauls RaceID NPR SpecialNPRID')
const officerRow = columns('GameID RaceID CommanderID Name CommandType CommandID TransportShipID')
const savedFit = (basis, scope, current) => {
  shape(basis, ['id', 'name', 'fit'])
  const { fit } = basis
  shape(fit, ['ship', 'shipClass', 'fleet', 'towHS', 'components', ...Object.keys(shipLists), 'classLoadout', 'missiles', 'officers', 'damage', 'technologies', 'rules', 'runtime'])
  const { ship, shipClass, fleet, runtime, rules } = fit
  const own = (row) => ensure(row.GameID === scope.GameID && row.RaceID === scope.RaceID)
  classRow(shipClass)
  own(shipClass)
  ensure((current ? ship?.ShipID : shipClass.ShipClassID) === basis.id)
  if (rules !== null) {
    rulesRow(rules)
    own(rules)
    ensure(rules.GameTime === scope.GameTime)
  }
  if (current) {
    shipRow(ship)
    own(ship)
    ensure(ship.ShipClassID === shipClass.ShipClassID && (fit.towHS === null || Number.isFinite(fit.towHS)))
    if (fleet !== null) {
      fleetRow(fleet)
      own(fleet)
      ensure(fleet.FleetID === ship.FleetID)
    }
    damage(fit.damage, shipClass.ArmourWidth, shipClass.ArmourThickness)
    shape(runtime, ['cargo', 'colonists', 'formations', 'orders', 'passengers', 'damageOrder', 'repairQueue'])
    list(runtime.cargo, 4096, columns('kind amount unitTonnes'))
    list(runtime.colonists, 4096, columns('amount'))
    list(runtime.formations, 1024, (formation) => {
      shape(formation, ['id', 'raceId', 'status', 'commanderId', 'elements'])
      const { elements, ...fields } = formation
      columns('id raceId status commanderId')(fields)
      ensure(fields.raceId === scope.RaceID)
      list(elements, 4096, columns('units size'))
    })
    if (runtime.orders !== null) list(runtime.orders, 4096, orderRow)
    list(runtime.passengers, 1024, passengerRow)
    for (const ids of [runtime.damageOrder, runtime.repairQueue]) list(ids, WORK, (id) => ensure(integer(id, 1)))
  } else ensure([ship, fleet, fit.towHS, fit.damage, runtime].every((item) => item === null))
  for (const [key, check] of Object.entries(shipLists)) {
    list(fit[key], current ? 4096 : 0, (row) => {
      check(row)
      ensure(row.GameID === scope.GameID && (key === 'acid' ? row.TargetShipID : row.ShipID) === ship.ShipID)
    })
  }
  list(fit.officers, current ? 1024 : 0, (officer) => {
    ensure(record(officer))
    const { bonuses, ...fields } = officer
    officerRow(fields)
    own(fields)
    ensure(fields.CommandID === ship.ShipID)
    list(bonuses, 64, (row) => {
      bonusRow(row)
      ensure(row.GameID === scope.GameID && row.CommanderID === fields.CommanderID)
    })
  })
  list(fit.technologies, 1024, techRow)
  list(fit.classLoadout, 1024, (row) => {
    classLoadoutRow(row)
    ensure(row.GameID === scope.GameID && row.ShipClassID === shipClass.ShipClassID)
  })
  list(fit.missiles, 1024, (missile) => {
    missileRow(missile)
    ensure(missile.GameID === scope.GameID)
    for (const key of ['MultipleWarheads', 'NumDecoys', 'NumSS']) ensure(missile[key] === null || integer(missile[key], 0, WORK))
  })
  let copies = 0
  list(fit.components, 1024, (part) => {
    shape(part, ['id', 'design', 'mounted', 'working', 'NumComponent', 'ChanceToHit', 'ElectronicCTH', 'turretWeapon'])
    ensure(integer(part.id, 1) && [part.NumComponent, part.ChanceToHit, part.ElectronicCTH].every((v) => v === null || Number.isFinite(v)))
    ensure(part.mounted === null || (integer(part.mounted, 0, WORK) && part.mounted === Math.trunc(part.NumComponent)))
    ensure(part.working === null || (current && integer(part.working, 0, part.mounted)))
    copies += part.mounted ?? 0
    ensure(copies <= WORK, 'The ship has too many components for one attack.')
    for (const design of [part.design, part.turretWeapon]) {
      if (design === null) continue
      designRow(design)
      ensure((design.GameID === 0 || design.GameID === scope.GameID) && (design.NumberOfShots === null || integer(design.NumberOfShots, 0, WORK)))
      if (design.ComponentTypeID === 51) ensure(integer(design.ComponentValue, 0, WORK))
    }
    if (part.design !== null) ensure(part.design.SDComponentID === part.id)
    if (part.turretWeapon !== null) ensure(part.turretWeapon.SDComponentID === part.design?.TurretWeaponID)
  })
  return copies
}

const observation = (basis, contact) => {
  shape(basis, ['id', 'name', 'observed', 'track'])
  const { observed, track } = basis
  if (contact) {
    columns('id name method systemId x y speed created reestablished updated continuousSeconds held classId channel established')(track)
    ensure(track.id === basis.id && [0, 1].includes(track.held))
  } else ensure(track === null && record(observed))
  if (observed !== null) {
    ensure(record(observed))
    const { weapons, ...fields } = observed
    columns('classId name firstDetected sizeHS maxSpeed armourStrength shieldStrength')(fields)
    ensure(fields.classId === (contact ? track.classId : basis.id))
    list(weapons, 1024, columns('count rangeKm intervalSeconds lastFired'))
  }
}

const fields = [...SHIP_FIELDS, ...MOTION_FIELDS]
const participant = (side, scope) => {
  shape(side, ['source', 'basis', 'systemId', 'armour', 'armourOrigin', 'original', 'values', 'origins', 'errors', 'mounts'])
  const { source, basis, values, origins, armour, armourOrigin } = side
  let copies = 0
  if (source === 'manual') ensure(basis === null)
  else {
    ensure(integer(basis?.id, 1) && typeof basis.name === 'string')
    if (source === 'ship' || source === 'own') copies = savedFit(basis, scope, source === 'ship')
    else {
      ensure(source === 'observed' || source === 'contact')
      observation(basis, source === 'contact')
    }
  }
  const base = attackParticipant({ source, basis, edits: {}, mounts: [] })
  ensure(equal(side.original, base.original) && side.systemId === base.systemId && equal(side.errors, []))
  ensure(armour === null ? armourOrigin === 'unknown' && base.armour === null : ['none', 'grid'].includes(armour) && (armourOrigin === 'assumed' || (armourOrigin === 'saved' && base.armourOrigin === 'saved' && base.armour === armour)))
  shape(values, Object.keys(base.values))
  shape(origins, Object.keys(base.origins))
  for (const { key, signed, whole, positive, armour: grid } of fields) {
    const value = values[key]
    if (grid && armour === 'none') {
      ensure(origins[key] === armourOrigin && equal(value, key === 'damage' ? [] : null))
      continue
    }
    if (key === 'damage') damage(value, values.width, values.thickness)
    else if (value !== null) ensure(Number.isFinite(value) && (signed || value >= 0) && (!whole || integer(value)) && (!positive || value > 0))
    ensure(value === null ? origins[key] === 'unknown' : origins[key] === 'assumed' || (origins[key] === base.origins[key] && equal(value, base.original[key])))
  }
  ensure(values.width <= MAX_COLUMNS && values.thickness <= MAX_COLUMNS)
  list(side.mounts, 100, (mount) => {
    ensure(record(mount) && ATTACK_MOUNTS.some(({ value }) => value === mount.kind))
    const { kind, payload } = mount
    ensure(isLauncher(kind) ? ATTACK_PAYLOADS.some(({ value }) => value === payload) : payload === null)
    const specs = mountFields(kind, payload)
    shape(mount, ['kind', 'platform', 'payload', 'origin', 'errors', ...specs.map(({ key }) => key)])
    ensure(mount.origin === 'assumed' && mount.platform === (kind === 'sto' ? 'surface' : 'ship') && equal(mount.errors, []))
    for (const { key, whole, positive, min = 0, max = Number.MAX_SAFE_INTEGER } of specs) {
      const value = mount[key]
      if (value !== null) ensure(Number.isFinite(value) && value >= min && value <= max && (!positive || value > 0) && (!whole || integer(value, 0, WORK)))
    }
    copies += mount.count ?? 0
    ensure(copies <= WORK, 'The attack exceeds the limit of 30,000 fitted components per ship.')
  })
}

const validatePlan = (plan) => {
  shape(plan, ['scenario', 'orders', 'options', 'assumptions'])
  const { scenario, orders, options, assumptions } = plan
  ensure(scenario?.format === 'aurora-electrons-attack-input' && [1, 2].includes(scenario.version), 'The attack input format is not supported.')
  const sides = scenario.version === 2 ? ['attacker', 'target', 'support'] : ['attacker', 'target']
  shape(scenario, ['format', 'version', 'scope', ...sides, 'geometry'])
  const { scope, attacker, target, support, geometry } = scenario
  shape(scope, ['GameID', 'RaceID', 'GameTime', 'campaignId', 'branchId', 'spy', 'generation'])
  ensure(integer(scope.GameID) && integer(scope.RaceID) && Number.isFinite(scope.GameTime) && scope.GameTime >= 0 && integer(scope.generation) && typeof scope.spy === 'boolean')
  for (const id of [scope.campaignId, scope.branchId]) ensure(id === null || text(id))
  for (const side of sides) participant(scenario[side], scope)
  const expected = attackScenario(scope, attacker, target, '', support)
  if (geometry?.rangeOrigin === 'assumed') {
    ensure(Number.isFinite(geometry.rangeKm) && geometry.rangeKm >= 0)
    expected.geometry.rangeKm = geometry.rangeKm
    expected.geometry.rangeOrigin = 'assumed'
  }
  ensure(expected.canExport && equal(geometry, expected.geometry))
  ensure(record(options) && record(orders) && Array.isArray(options.increments) && options.increments.length > 0)
  let horizon = 0
  list(options.increments, 720, (step) => {
    ensure(record(step) && integer(step.seconds, 5, 3600))
    horizon += step.seconds
  })
  ensure(horizon <= 3600)
  list(assumptions, 12000, (value) => ensure(text(value)))
  // Rebuild every overlay from the recorded orders. An extra field could otherwise replace an actor's equipment or change the execution budget.
  const prepared = prepareAttackPlan(scenario, orders)
  ensure(prepared.plan, prepared.problem)
  ensure(equal(plan, prepared.plan), 'The recorded attack settings do not match the scenario and orders.')
  for (const side of sides) {
    const parts = (side === 'support' ? options.support[0].inputs : options[side]).components
    if (!parts) continue
    const mounted = scenario[side].mounts.reduce((sum, mount) => sum + mount.count, 0)
    ensure(parts.reduce((sum, part) => sum + part.mounted, mounted) <= WORK, 'The attack exceeds the limit of 30,000 fitted components per ship.')
  }
  return horizon
}

export const validateAttackRequest = (request) => {
  bounded(request, 300000)
  shape(request, ['a', 'b', 'seed', 'rolls', 'count'])
  const { a, b, seed, rolls, count } = request
  ensure(integer(seed, 0, 0xffffffff) && integer(count, 1, MAX_ATTACK_TRIALS), 'The seed or trial count is outside the supported range.')
  if (rolls !== null) {
    ensure(count === 1 && b === null, 'Supplied rolls apply to one attack only.')
    list(rolls, WORK, (roll) => ensure(integer(roll, 1) || (Number.isFinite(roll) && roll >= 0 && roll < 1)))
  }
  const horizon = validatePlan(a)
  if (b !== null) {
    ensure(count > 1, 'A comparison requires at least two trials.')
    ensure(validatePlan(b) === horizon && equal(a.scenario.scope, b.scenario.scope), 'Both attacks must use the same save, race and duration.')
  }
}

const flat = (row) => {
  ensure(record(row))
  for (const key of Object.keys(row)) ensure(row[key] === null || typeof row[key] !== 'object')
}

const endShip = (actor) => {
  shape(actor, ['id', 'ship', 'shipClass', 'damage', 'components', 'stock', 'recharges', 'acid', 'pod'])
  const { id, ship, shipClass, pod } = actor
  flat(ship)
  flat(shipClass)
  ensure(integer(id, 1) && ship.ShipID === id && integer(ship.Destroyed, 0, 1) && Object.hasOwn(shipClass, 'Size'))
  damage(actor.damage, shipClass.ArmourWidth, shipClass.ArmourThickness, 0)
  list(actor.components, 2048, (part) => {
    shape(part, ['id', 'mounted', 'working', 'design'])
    ensure(Number.isSafeInteger(part.id) && integer(part.mounted, 0, WORK) && integer(part.working, 0, part.mounted))
    shape(part.design, ['Name', 'SDComponentID', 'ComponentTypeID'])
    ensure(part.design.SDComponentID === part.id && (part.design.Name === null || typeof part.design.Name === 'string') && (part.design.ComponentTypeID === null || integer(part.design.ComponentTypeID)))
  })
  list(actor.stock, WORK, (row) => {
    flat(row)
    ensure(Number.isSafeInteger(row.MissileID) && Number.isFinite(row.Amount))
  })
  list(actor.recharges, WORK, (row) => {
    flat(row)
    ensure(Number.isSafeInteger(row.WeaponID) && integer(row.WeaponNumber, 1) && Number.isFinite(row.RechargeRemaining))
  })
  list(actor.acid, WORK, (row) => {
    flat(row)
    ensure(integer(row.ArmourColumn, 0, MAX_COLUMNS) && Number.isFinite(row.RemainingDamage))
  })
  if (pod !== null) {
    shape(pod, ['crew', 'officers', 'x', 'y', 'time'])
    ensure(integer(pod.crew) && [pod.x, pod.y, pod.time].every(Number.isFinite))
    list(pod.officers, 2048, (officer) => ensure(integer(officer)))
  }
}

const replayReason = (replay, request, plan) => {
  shape(replay, ['now', 'events', 'draws', 'stopped', 'pending', 'ships'])
  const { now, events, draws, stopped, pending, ships } = replay
  const start = request.a.scenario.scope.GameTime
  ensure(Number.isFinite(now) && now >= start)
  shape(pending, ['salvos', 'burns', 'hits'])
  for (const value of Object.values(pending)) ensure(integer(value))
  const participants = plan.scenario.support ? 3 : 2
  list(ships, participants, endShip)
  if (stopped !== null) {
    flat(stopped)
    ensure(text(stopped.reason) && stopped.reason !== 'cancelled' && stopped.time === now)
  } else ensure(ships.length === participants)
  let time = start
  let index = 0
  list(draws, WORK, (draw) => {
    flat(draw)
    ensure(draw.index === index && text(draw.tag) && Number.isFinite(draw.time) && draw.time >= time && draw.time <= now)
    ensure(draw.sides === null ? Number.isFinite(draw.value) && draw.value >= 0 && draw.value < 1 : integer(draw.sides, 1) && integer(draw.value, 1, draw.sides))
    if (request.rolls !== null) ensure(draw.value === request.rolls[index])
    time = draw.time
    index++
  })
  time = start
  index = 0
  list(events, WORK - draws.length, (event) => {
    flat(event)
    ensure(text(event.type) && Number.isFinite(event.time) && event.time >= time && event.time <= now && integer(event.draws, index, draws.length))
    time = event.time
    index = event.draws
  })
  if (stopped !== null) return stopped.reason

  return pending.salvos || pending.burns || pending.hits ? 'pending' : null
}

const statistics = (rows) => {
  const ids = new Set()
  list(rows, 256, (row) => {
    shape(row, ['id', 'label', 'numerator', 'denominator', 'value', 'low', 'high', 'unit'])
    ensure(text(row.id) && !ids.has(row.id) && text(row.label) && ['probability', 'difference', 'mean'].includes(row.unit))
    ids.add(row.id)
    ensure(Number.isFinite(row.numerator) && integer(row.denominator) && [row.value, row.low, row.high].every((v) => v === null || Number.isFinite(v)))
  })
}

const validateOutcome = (request, outcome) => {
  bounded(outcome, MAX_NODES, true)
  shape(outcome, ['completed', 'requested', 'incomplete', 'reason', 'a', 'b', 'differences'])
  const { requested, completed, incomplete, reason, b, differences } = outcome
  ensure(requested === request.count && integer(completed, 0, requested) && incomplete === (completed < requested))
  ensure(incomplete ? text(reason) && reason !== 'cancelled' : reason === null, 'A cancelled attack cannot be exported or replayed.')
  ensure((request.b === null) === (b === null))
  statistics(differences)
  ensure(b === null ? !differences.length : differences.length > 0)
  const reasons = []
  for (const key of b === null ? ['a'] : ['a', 'b']) {
    const side = outcome[key]
    shape(side, ['replay', 'partial', 'rows'])
    statistics(side.rows)
    ensure(side.rows.length > 0)
    const first = replayReason(side.replay, request, request[key])
    if (completed) ensure(first === null)
    if (incomplete && completed) reasons.push(replayReason(side.partial, request, request[key]))
    else {
      ensure(side.partial === null)
      reasons.push(first)
    }
  }
  ensure(reasons.includes(reason))
}

const report = (body) => {
  const file = parse(body)
  shape(file, ['format', 'version', 'model', 'stream', 'request', 'outcome'])
  ensure(file.format === FORMAT && file.version === VERSION, 'The attack report format is not supported.')
  ensure(file.model === ATTACK_MODEL, `This report needs a different attack model. Only ${ATTACK_MODEL} can be replayed.`)
  ensure(file.stream === ATTACK_STREAM, `This report needs a different random stream. Only ${ATTACK_STREAM} can be replayed.`)
  validateAttackRequest(file.request)
  validateOutcome(file.request, file.outcome)
  return file
}

export const exportAttackReport = (request, outcome) => {
  validateAttackRequest(request)
  validateOutcome(request, outcome)
  const body = JSON.stringify({ format: FORMAT, version: VERSION, model: ATTACK_MODEL, stream: ATTACK_STREAM, request, outcome })
  checkSize(body)
  return body
}

// The worker runs only the inputs. No recorded event or statistic becomes a result until the whole encounter agrees.
export const readAttackReport = (body) => report(body).request

export const verifyAttackReport = (body, outcome) => {
  const file = report(body)
  ensure(equal(file.outcome, outcome), 'The recorded results do not match the replay of these orders.')
}
