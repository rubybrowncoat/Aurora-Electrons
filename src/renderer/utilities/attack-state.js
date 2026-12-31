import { ZERO, add, divide, floor, fromDouble, multiply, toNumber } from './decimal'

export class IncompleteAttack extends Error {
  constructor (reason, details) {
    super(reason)
    this.reason = reason
    this.details = details
  }
}

const stop = (reason, details = {}) => { throw new IncompleteAttack(reason, details) }
export const known = (ctx, value, reason) => Number.isFinite(value) ? value : ctx.stop(reason)
export const roundEven = (value) => {
  const below = Math.floor(value)

  return value - below === 0.5 && below % 2 === 0 ? below : Math.round(value)
}
export const position = (a) => ({ x: a.fleet.Xcor, y: a.fleet.Ycor })
export const distance = (p, q) => Math.sqrt((q.x - p.x) ** 2 + (q.y - p.y) ** 2)
export const sameControl = (row, control) => row.FCTypeID === control.FCTypeID && row.FCNum === control.FCNum
export const partOf = (a, id) => a.components?.find((part) => part.id === id)

const equipment = (ctx, a) => a.components ?? ctx.stop('unknown-equipment', { actor: a.id })
export const installedCapacity = (ctx, a, type) => {
  let value = ZERO
  for (const { id, working, design } of equipment(ctx, a)) {
    if (working === 0) continue
    if (!design) ctx.stop('unknown-component', { actor: a.id, component: id })
    if (design.ComponentTypeID !== type) continue
    value = add(value, multiply(fromDouble(known(ctx, working, 'working-copies')), fromDouble(known(ctx, design.ComponentValue, 'component-value'))))
  }

  return value
}
export const capacity = (ctx, a, type) => toNumber(installedCapacity(ctx, a, type))

export const effectiveSpeed = (ctx, a) => {
  if (a.modifiers?.effectiveSpeed != null) return known(ctx, a.modifiers.effectiveSpeed, 'speed')
  const { ship, shipClass, rules } = a
  if (known(ctx, ship.TractorParentShipID, 'tow-parent') > 0 || known(ctx, ship.MaintenanceState, 'maintenance-state') === 2 || (!known(ctx, rules.NPR, 'race-control') && known(ctx, ship.Fuel, 'fuel') === 0)) return 1
  const power = multiply(installedCapacity(ctx, a, 1), fromDouble(known(ctx, ship.OverhaulFactor, 'overhaul')))
  if (power.m <= 0n) return 1
  const size = add(fromDouble(known(ctx, shipClass.Size, 'size')), fromDouble(known(ctx, a.towHS, 'tow-size')))
  if (size.m <= 0n) ctx.stop('size', { actor: a.id })

  return Math.min(270000, Math.max(1, toNumber(floor(multiply(divide(power, size), fromDouble(1000))))))
}

export const tactical = (ctx, a) => {
  if (a.modifiers?.tactical != null) return known(ctx, a.modifiers.tactical, 'tactical')
  if (!a.officers) ctx.stop('unknown-officers', { actor: a.id })
  const bonus = (role, id) => {
    const officer = a.officers.find((person) => person.CommandType === role)
    const row = officer?.bonuses.find((item) => item.BonusID === id)

    return row ? known(ctx, row.BonusValue, 'officer-bonus') : 1
  }
  const grade = roundEven(Math.sqrt(known(ctx, a.ship.GradePoints, 'grade')) - 10)
  const morale = known(ctx, a.ship.CrewMorale, 'morale')
  const captain = known(ctx, a.shipClass.Size, 'size') <= 20 ? bonus(1, 39) : 1 + (bonus(1, 21) - 1) / 2

  return (1 + grade / 100) * morale * known(ctx, a.ship.OverhaulFactor, 'overhaul') * captain * bonus(11, 21) * morale
}

const technology = (ctx, a, type, fallback) => {
  if (!a.technologies) ctx.stop('unknown-technologies', { actor: a.id })
  let best = null
  for (const row of a.technologies) {
    if (row.TechTypeID === type && (!best || row.DevelopCost > best.DevelopCost)) best = row
  }

  return best ? known(ctx, best.AdditionalInfo, 'technology-rating') : fallback
}
export const racialTracking = (ctx, a) => Math.trunc(a.modifiers?.racialTracking ?? technology(ctx, a, 5, 1000))
export const trackingBonus = (ctx, a, salvo) => {
  const contact = salvo.contacts[a.ship.RaceID]
  if (contact?.updated == null) return 1
  const limit = a.modifiers?.trackingLimit ?? technology(ctx, a, 165, 0)

  return limit ? 1 + 0.002 * Math.min(known(ctx, contact.seconds, 'tracking-seconds'), Math.trunc(limit)) : 1
}

const jammerFields = { 82: 'sensorJammer', 192: 'missileJammer', 194: 'fireJammer' }
export const jammer = (ctx, a, techType) => {
  const supplied = a.modifiers?.[jammerFields[techType]]
  if (supplied != null) return known(ctx, supplied, 'jammer')
  for (const { design, working } of equipment(ctx, a)) {
    if (!design) ctx.stop('unknown-jammer', { actor: a.id })
    if (design.TechTypeID === techType) return known(ctx, working, 'jammer-copies') > 0 ? known(ctx, design.ComponentValue, 'jammer-strength') : 0
  }

  return 0
}

export const crossSection = (ctx, a) => {
  if (a.modifiers?.crossSection != null) return known(ctx, a.modifiers.crossSection, 'cross-section')
  const value = known(ctx, a.shipClass.ClassCrossSection, 'cross-section')
  if (value === a.shipClass.Size) return value
  const cloak = equipment(ctx, a).find((part) => part.design?.ComponentTypeID === 46)
  if (!cloak) ctx.stop('unknown-cloak', { actor: a.id })

  return known(ctx, cloak.working, 'cloak-copies') < cloak.mounted ? known(ctx, a.shipClass.Size, 'size') : value
}

export const readySlots = (ctx, a, control) => {
  const slots = []
  const fc = partOf(a, control.FCTypeID)
  if (!fc?.design) ctx.stop('unknown-control', { actor: a.id, control: control.FCTypeID })
  if (!known(ctx, fc.working, 'control-copies')) return slots
  const occupied = new Set()
  for (const assignment of a.assignments) {
    const { WeaponID, WeaponNum } = assignment
    const key = `${WeaponID}:${WeaponNum}`
    if (occupied.has(key)) ctx.stop('duplicate-slot', { actor: a.id, weapon: WeaponID, slot: WeaponNum })
    occupied.add(key)
    if (!sameControl(assignment, control)) continue
    const part = partOf(a, WeaponID)
    if (!part?.design) ctx.stop('unknown-weapon', { actor: a.id, weapon: WeaponID })
    if (WeaponNum < 1 || WeaponNum > known(ctx, part.working, 'weapon-copies')) continue
    if (a.recharges.some((row) => row.WeaponID === WeaponID && row.WeaponNumber === WeaponNum)) continue
    slots.push({ part, design: part.design, assignment })
  }

  return slots
}

const pruneMount = (a, part) => {
  const keep = (id, number) => id !== part.id || number <= part.working

  a.assignments = a.assignments.filter((row) => keep(row.WeaponID, row.WeaponNum))
  a.decoys = a.decoys.filter((row) => keep(row.LauncherID, row.LauncherNum))
  a.recharges = a.recharges.filter((row) => keep(row.WeaponID, row.WeaponNumber))
}
const loseMount = (a, part) => {
  if (part.working === part.mounted) a.damageOrder.push(part.id)
  part.working--
  pruneMount(a, part)
}

// A lost controller severs guidance. Destruction of a ship instead invalidates missiles aimed at it, not everything it fired.
const detach = (ctx, a, control) => {
  for (const salvo of ctx.salvos.slice()) {
    if (control ? salvo.origin !== a.id || !salvo.control || !sameControl(salvo.control, control) : salvo.targetType !== 1 || salvo.targetId !== a.id) continue
    const { SensorStrength, ThermalStrength, EMStrength } = salvo.design
    if ([SensorStrength, ThermalStrength, EMStrength].some((value) => value > 0)) {
      Object.assign(salvo, { origin: 0, control: null, targetId: 0, targetType: 0, linkedShipId: 0 })
      ctx.emit('guidance-lost', { salvo: salvo.id, actor: a.id })
    } else {
      if (![SensorStrength, ThermalStrength, EMStrength].every(Number.isFinite)) ctx.stop('unknown-seeker', { salvo: salvo.id })
      ctx.removeSalvo(salvo, 'guidance-lost')
    }
  }
  if (control) return
  a.controls.length = 0
  a.assignments.length = 0
  for (const other of ctx.ships) {
    for (const row of other.controls) {
      if (row.TargetType === 1 && row.TargetID === a.id) Object.assign(row, { TargetID: 0, TargetType: 0, OpenFire: 0 })
    }
  }
}

// Hit counts combine before any shield or armour work, but damage is always applied per hit.
const sameRecord = (left, right) => left.actor === right.actor && left.weapon?.SDComponentID === right.weapon?.SDComponentID && left.ground === right.ground && left.display === right.display && left.damage === right.damage && left.radiation === right.radiation && left.missile?.MissileID === right.missile?.MissileID && left.chance === right.chance && left.rangeKm === right.rangeKm && left.acid === right.acid && left.collateral === right.collateral && left.ram === right.ram && left.internal === right.internal

export const attackContext = ({ ships = [], ground = [], salvos = [], sensors = [], now = 0, rolls = [], draw, limit = 100000, cancelled } = {}) => {
  let remaining = Number.isSafeInteger(limit) && limit > 0 ? limit : 0
  let nextSalvo = 0
  let nextRound = 0
  for (const salvo of salvos) {
    nextSalvo = Math.max(nextSalvo, salvo.id)
    for (const round of salvo.rounds) nextRound = Math.max(nextRound, round.id)
  }
  const check = (count = 1) => {
    remaining -= count
    if (remaining < 0) stop('work-limit')
    if (cancelled?.()) stop('cancelled')
  }
  const sample = (sides, tag, details) => {
    check()
    const index = ctx.draws.length
    const value = draw ? draw(sides, tag, details, index, ctx) : rolls[index]
    if (value == null) stop('missing-roll', { index, tag, sides })
    if (sides === null ? !(Number.isFinite(value) && value >= 0 && value < 1) : !Number.isSafeInteger(value) || value < 1 || value > sides) stop('invalid-roll', { index, tag, sides, value })
    ctx.draws.push({ ...details, time: ctx.now, index, tag, sides, value })

    return value
  }
  let origins
  const ctx = {
    ships,
    ground,
    salvos,
    sensors,
    now,
    check,
    stop,
    pruneMount,
    loseMount,
    hits: [],
    events: [],
    draws: [],
    decoys: [],
    designRanges: new Map(),
    burnSequence: 0,
    roll (sides, tag, details) {
      if (!Number.isSafeInteger(sides) || sides < 0) stop('invalid-die', { tag, sides })

      return sides ? sample(sides, tag, details) : 0
    },
    unit: (tag, details) => sample(null, tag, details),
    emit (type, details) {
      check()
      ctx.events.push({ ...details, time: ctx.now, type, draws: ctx.draws.length })
      // A grouped damage record still needs the individual shots that landed, in firing order.
      if (draw && (type === 'impact-landed' || (type === 'direct-hit' && details.targetType !== 3))) (origins ??= []).push(details)
    },
    hit (record) {
      check()
      const target = ships.find((a) => a.id === record.targetId)
      const hit = { ...record, display: target?.display ?? target?.ship.ShipName ?? record.targetId }
      const previous = ctx.hits.find((held) => !held.salvo && sameRecord(held, hit))
      if (previous) previous.count += record.count
      else ctx.hits.push(hit)
      if (origins) {
        if (previous) {
          for (const origin of origins) previous.origins.push(origin)
        } else hit.origins = origins
        origins = undefined
      }
    },
    salvoHit (record) {
      check()
      ctx.hits.push(record)
    },
    detach: (a, control) => detach(ctx, a, control),
    removeControl (a, control) {
      detach(ctx, a, control)
      a.assignments = a.assignments.filter((row) => !sameControl(row, control))
      a.controls = a.controls.filter((row) => !sameControl(row, control))
    },
    addRounds (salvo, count, parent) {
      if (!Number.isSafeInteger(count) || count <= 0) stop('invalid-round-count', { count })
      check(count)
      const decoys = known(ctx, salvo.design.NumDecoys, 'missile-decoys')
      for (let i = 0; i < count; i++) salvo.rounds.push({ id: ++nextRound, decoys })
      draw?.registerRounds?.(salvo, count, false, parent)
    },
    newSalvo (fields, count, parent) {
      const salvo = { aim: null, method: 0, contacts: {}, moved: false, control: null, origin: 0, lurker: false, detonation: 0, launched: ctx.now, lastX: fields.x, lastY: fields.y, ...fields, id: ++nextSalvo, rounds: [], resolved: false }

      ctx.addRounds(salvo, count, parent)
      salvos.push(salvo)

      return salvo
    },
    removeSalvo (salvo, reason) {
      const index = salvos.indexOf(salvo)
      if (index < 0) return
      salvos.splice(index, 1)
      ctx.emit('salvo-removed', { salvo: salvo.id, reason, count: salvo.rounds.length })
    },
  }

  return ctx
}
