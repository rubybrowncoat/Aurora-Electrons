import { classifyAttackMount } from './attack-mounts'
import { classifyAttackPayload } from './attack-payloads'
import { known, partOf, sameControl } from './attack-state'

const types = { laser: 15, 'bio-acid': 15, particle: 30, lance: 30, meson: 34, 'meson-zero': 34, railgun: 35, carronade: 36, microwave: 44, 'bio-electric': 44, gauss: 45, ciws: 51, launcher: 22, 'box-launcher': 22, decoy: 71 }
const functions = { lance: 3, 'bio-electric': 4, 'bio-acid': 5 }
const channels = { 1: 'active', 2: 'thermal', 3: 'em', 4: 'shield' }

const addPart = (ctx, a, design, count, line) => {
  const id = design.SDComponentID
  if (partOf(a, id)) ctx.stop('duplicate-component', { actor: a.id, component: id })
  a.components.push({ ...line, design, id, NumComponent: count, mounted: count, working: count })
}

// A supplied range does not identify a laser's focusing distance or a launcher's reload rate.
const mountDesign = (ctx, mount, settings, id) => {
  const family = mount.kind.replace(/^(spinal|turret)-/, '')
  const type = types[family]
  if (!type) ctx.stop('mount-kind', { kind: mount.kind })
  const beam = type !== 22 && type !== 71
  const fixed = type === 30 || type === 44
  const design = {
    Weapon: 1,
    BeamWeapon: Number(beam),
    SpinalWeapon: Number(mount.kind.startsWith('spinal-')),
    SpecialFunction: functions[family] ?? 0,
    IgnoreShields: Number(type === 34),
    IgnoreArmour: Number(type === 44),
    ElectronicOnly: Number(type === 44),
    ArmourRetardation: mount.retardation ?? 0,
    TurretWeaponID: 0,
    HangarReloadOnly: Number(family === 'box-launcher' || family === 'decoy'),
    MaxWeaponRange: fixed ? mount.rangeKm : 0,
    RangeModifier: fixed ? 0 : null,
    DamageOutput: mount.damage,
    NumberOfShots: mount.shots,
    TrackingSpeed: mount.tracking,
    ...settings.weapon,
    ComponentTypeID: type,
    SDComponentID: id,
  }
  if (type === 51) design.ComponentValue = mount.shots
  if (type === 45) design.PowerRequirement = 0
  if (classifyAttackMount(design).kind !== mount.kind) ctx.stop('mount-profile', { weapon: id, kind: mount.kind })
  if (beam && type !== 51 && mount.rangeKm != null && !design.MaxWeaponRange) {
    const reach = Math.trunc(known(ctx, design.DamageOutput, 'damage') * known(ctx, design.RangeModifier, 'range-modifier'))
    if (reach !== mount.rangeKm) ctx.stop('mount-range', { weapon: id, reach })
  }

  return design
}

const addPayload = (ctx, a, mount, settings) => {
  const row = { Speed: mount.speed, Endurance: mount.endurance, WarheadStrength: mount.damage, MultipleWarheads: mount.warheads ?? 1, ...settings.missile }
  const id = known(ctx, row.MissileID, 'missile-id')
  const profile = classifyAttackPayload(row)
  if (profile.kind === 'unknown' || (mount.payload !== 'interceptor' && profile.kind !== mount.payload)) ctx.stop('payload-profile', { design: id })
  const previous = a.missiles.find((missile) => missile.MissileID === id)
  if (!previous) a.missiles.push(row)
  else if (Object.keys(row).some((key) => row[key] != null && row[key] !== previous[key])) ctx.stop('conflicting-payload', { design: id })
  const stock = a.stock.find((item) => item.MissileID === id)
  if (!stock) a.stock.push({ MissileID: id, Amount: known(ctx, mount.rounds, 'stock') })
  else if (mount.rounds != null && mount.rounds !== stock.Amount) ctx.stop('conflicting-stock', { design: id })

  return id
}

const addMount = (ctx, a, mount, settings, index) => {
  const count = known(ctx, mount.count, 'mount-count')
  if (count < 1 || !Number.isSafeInteger(count)) ctx.stop('mount-count')
  ctx.check(count)
  const id = settings.weapon?.SDComponentID ?? -(2 * index + 1)
  if (mount.kind === 'sto') {
    if (!settings.ground || !settings.weapon) ctx.stop('sto-design')
    const reload = known(ctx, mount.reload, 'sto-reload')

    const ground = structuredClone(settings.ground)
    if (ground.id == null || ctx.ground.some((item) => item.id === ground.id)) ctx.stop('ground-identity', { actor: a.id })
    ground.timers ??= reload ? Array(count).fill(reload) : []
    ctx.ground.push({ raceId: a.ship.RaceID, systemId: a.fleet.SystemID, rangeKm: mount.rangeKm, controlRangeKm: mount.controlRangeKm, tracking: mount.tracking, units: count, ...ground, design: settings.weapon })

    return
  }
  const design = mountDesign(ctx, mount, settings, id)
  addPart(ctx, a, design, count, settings.line)
  if (mount.kind === 'ciws') return
  const launcher = !design.BeamWeapon
  const decoy = mount.kind === 'decoy'
  const missileId = launcher ? addPayload(ctx, a, mount, settings) : null
  const timer = known(ctx, launcher ? mount.reload : mount.powerDeficit, 'mount-charge')
  const controlId = settings.control?.SDComponentID ?? -(2 * index + 2)
  const number = settings.order?.FCNum ?? 1
  if (!decoy && !partOf(a, controlId)) {
    if (!settings.control || !settings.order) ctx.stop('mount-order', { weapon: id })
    const control = { TrackingSpeed: mount.tracking, ComponentValue: mount.controlRangeKm, MaxSensorRange: mount.controlRangeKm, ...settings.control, SDComponentID: controlId, ComponentTypeID: launcher ? 25 : 19 }

    addPart(ctx, a, control, 1, settings.controlLine)
  }
  if (!decoy) {
    const current = a.controls.find((row) => row.FCTypeID === controlId && row.FCNum === number)
    if (current) {
      if (settings.order && Object.keys(settings.order).some((key) => current[key] !== settings.order[key])) ctx.stop('conflicting-order', { control: controlId, controlSlot: number })
    } else {
      if (!settings.order) ctx.stop('mount-order', { weapon: id })
      a.controls.push({ FiredThisPhase: 0, PointDefenceMode: 0, ...settings.order, FCTypeID: controlId, FCNum: number })
    }
  }
  for (let slot = 1; slot <= count; slot++) {
    if (decoy) a.decoys.push({ LauncherID: id, LauncherNum: slot })
    else a.assignments.push({ WeaponID: id, WeaponNum: slot, FCTypeID: controlId, FCNum: number })
    if (launcher) a.chosen.push({ WeaponID: id, WeaponNum: slot, MissileID: missileId })
    if (timer) a.recharges.push({ WeaponID: id, WeaponNumber: slot, RechargeRemaining: timer })
  }
}

const validateLinks = (ctx, a) => {
  const controls = new Set()
  const counts = new Map()
  for (const control of a.controls) {
    const { FCTypeID, FCNum } = control
    const key = `${FCTypeID}:${FCNum}`
    if (controls.has(key)) ctx.stop('duplicate-control', { actor: a.id, control: FCTypeID, controlSlot: FCNum })
    controls.add(key)
    const part = partOf(a, FCTypeID)
    const count = (counts.get(FCTypeID) ?? 0) + 1
    if (!part?.design || count > known(ctx, part.working, 'working-controls') || FCNum < 1 || FCNum > part.mounted) ctx.stop('invalid-control', { actor: a.id, control: FCTypeID })
    counts.set(FCTypeID, count)
  }
  for (const assignment of a.assignments) {
    const { WeaponID, WeaponNum, FCTypeID } = assignment
    const part = partOf(a, WeaponID)
    if (!part?.design) ctx.stop('unknown-weapon', { actor: a.id, weapon: WeaponID })
    if (WeaponNum < 1 || WeaponNum > part.working) continue
    if (!a.controls.some((row) => sameControl(row, assignment))) continue
    if (partOf(a, FCTypeID)?.design?.ComponentTypeID !== (part.design.BeamWeapon ? 19 : 25)) ctx.stop('incompatible-control', { actor: a.id, weapon: WeaponID })
  }
}

// Only the mutable encounter owns these rows. A saved class has no intact-count or ammunition assumption.
const makeActor = (ctx, side, supplied, id, systemId, viewer) => {
  const fit = side.basis?.fit
  const { runtime, ship: savedShip, shipClass: hull, fleet: location, rules: savedRules, ...data } = fit ?? {}
  const { mounts = [], ship: shipEdits, shipClass: hullEdits, fleet: fleetEdits, rules: ruleEdits, ...extra } = supplied
  const v = side.values
  const a = structuredClone({ ...data, ...runtime, damage: v.damage, ...extra })
  const ship = { ...savedShip, ShipID: id, CurrentCrew: v.crew, CurrentMaintSupplies: v.msp, CurrentShieldStrength: v.shields, ...shipEdits }
  const shipClass = { ...hull, Size: v.sizeHS, ArmourWidth: v.width, ArmourThickness: v.thickness, NoArmour: side.armour == null ? null : Number(side.armour === 'none'), ...hullEdits }
  const fleet = { ...location, Xcor: v.x, Ycor: v.y, ...fleetEdits, SystemID: systemId }
  const rules = { ...savedRules, ...ruleEdits }
  const velocity = a.velocity ?? (v.vx != null && v.vy != null ? { x: v.vx, y: v.vy } : null)
  if (!velocity) ctx.stop('unknown-velocity', { actor: id })
  if (ship.ShipID !== id || !Number.isSafeInteger(id) || id < 1 || ctx.ships.some((other) => other.id === id)) ctx.stop('participant-id', { actor: id })
  for (const field of ['RaceID', 'MothershipID', 'Destroyed', 'FireDelay', 'SensorDelay', 'MaintenanceState']) known(ctx, ship[field], field)
  if (ship.Destroyed) ctx.stop('ship-already-destroyed', { actor: id })
  if (!a.components) ctx.stop('unknown-equipment', { actor: id })
  for (const part of a.components) {
    if (extra.working && Object.hasOwn(extra.working, part.id)) part.working = extra.working[part.id]
    if (part.working == null || part.working < 0 || part.working > part.mounted) ctx.stop('working-copies', { actor: id, component: part.id })
  }
  Object.assign(a, { id, ship, shipClass, fleet, rules, velocity, operational: ship.MaintenanceState === 0, losses: [], lossFlags: new Set(), ciws: new Map() })
  if (a.contacts === undefined) a.contacts = {}
  if (!a.contacts) ctx.stop('unknown-contacts', { actor: id })
  const track = side.basis?.track
  if (track?.held === 1 && channels[track.method] && viewer != null) {
    const contact = a.contacts[viewer] ?? (a.contacts[viewer] = {})
    contact.UniqueID = track.id
    contact[channels[track.method]] = track.updated
  }
  if (!fit?.ship && extra.equipmentComplete !== true) ctx.stop('unconfirmed-loadout', { actor: id })
  for (const key of ['controls', 'assignments', 'recharges', 'missiles', 'stock', 'chosen', 'decoys', 'acid', 'damageOrder', 'repairQueue']) {
    if (a[key] === undefined && !savedShip) a[key] = []
    if (!Array.isArray(a[key])) ctx.stop(`unknown-${key}`, { actor: id })
  }
  if (a.passengers?.length) {
    if (!a.officers) ctx.stop('unknown-officers', { actor: id })
    for (const row of a.passengers) {
      if (!a.officers.some((officer) => officer.CommanderID === row.CommanderID)) a.officers.push({ ...row, CommandType: row.NavalAdminCommandID ? 12 : 0, assignedType: row.CommandType, bonuses: [] })
    }
  }
  side.mounts.forEach((mount, index) => addMount(ctx, a, mount, mounts[index] ?? {}, index))
  validateLinks(ctx, a)
  ctx.ships.push(a)

  return a
}

export const prepareActors = (ctx, scenario, options) => {
  const { attacker, target, geometry, scope } = scenario
  if (!attacker || !target || scenario.canExport === false || scenario.invalidRange) ctx.stop('invalid-scenario')
  const range = known(ctx, geometry.rangeKm, 'range')
  if (range < 0 || (geometry.differentSystems && geometry.rangeOrigin !== 'assumed')) ctx.stop('range')
  const system = options.systemId ?? attacker.systemId ?? target.systemId ?? 1
  const participants = [{ side: attacker, inputs: options.attacker }, { side: target, inputs: options.target }, ...(options.support ?? [])]
  for (const [index, { side, inputs = {} }] of participants.entries()) {
    const fit = side.basis?.fit
    if (fit && (fit.shipClass.GameID !== scope.GameID || fit.shipClass.RaceID !== scope.RaceID || (fit.ship && (fit.ship.GameID !== scope.GameID || fit.ship.RaceID !== scope.RaceID)))) ctx.stop('participant-scope')
    if (index >= 2 && side.systemId != null && side.systemId !== system) ctx.stop('support-system')
    makeActor(ctx, side, inputs, inputs.ship?.ShipID ?? fit?.ship?.ShipID ?? index + 1, system, scope.RaceID)
  }
  const [firer, victim] = ctx.ships
  const start = firer.fleet
  const end = victim.fleet
  const haveStart = Number.isFinite(start.Xcor) && Number.isFinite(start.Ycor)
  const haveEnd = Number.isFinite(end.Xcor) && Number.isFinite(end.Ycor)
  const length = haveStart && haveEnd && !geometry.differentSystems ? Math.hypot(end.Xcor - start.Xcor, end.Ycor - start.Ycor) : null
  if (length !== range) {
    if (geometry.rangeOrigin !== 'assumed') ctx.stop('missing-position')
    const needsBearing = ctx.ground.length || ctx.ships.length > 2 || ctx.salvos.length || ctx.sensors.length || ctx.ships.some((a) => a.velocity.x || a.velocity.y)
    if (range && !length && needsBearing && options.bearingDegrees == null) ctx.stop('missing-bearing')
    const angle = options.bearingDegrees == null ? null : known(ctx, options.bearingDegrees, 'bearing') * Math.PI / 180
    const dx = range * (angle != null ? Math.cos(angle) : length ? (end.Xcor - start.Xcor) / length : 1)
    const dy = range * (angle != null ? Math.sin(angle) : length ? (end.Ycor - start.Ycor) / length : 0)
    if (haveEnd && !haveStart) {
      start.Xcor = end.Xcor - dx
      start.Ycor = end.Ycor - dy
    } else {
      if (!haveStart && needsBearing) ctx.stop('missing-position')
      start.Xcor ??= 0
      start.Ycor ??= 0
      end.Xcor = start.Xcor + dx
      end.Ycor = start.Ycor + dy
    }
    ctx.emit('assumed-geometry', { range, dx, dy })
  }
  const supplied = ctx.ships.filter((a) => a.acid.length)
  const orders = new Set()
  for (const a of supplied) {
    for (const burn of a.acid) {
      if (supplied.length === 1) burn.BurnOrder = ++ctx.burnSequence
      else if (!Number.isSafeInteger(burn.BurnOrder) || orders.has(burn.BurnOrder)) ctx.stop('acid-order')
      orders.add(burn.BurnOrder)
      ctx.burnSequence = Math.max(ctx.burnSequence, burn.BurnOrder)
    }
    a.acid.sort((a, b) => a.BurnOrder - b.BurnOrder)
  }
  for (const a of ctx.ships) {
    a.fleet.IncrementStartX = known(ctx, a.fleet.Xcor, 'position-x')
    a.fleet.IncrementStartY = known(ctx, a.fleet.Ycor, 'position-y')
    known(ctx, a.velocity.x, 'velocity-x')
    known(ctx, a.velocity.y, 'velocity-y')
  }
}
