import { ATTACK_MOUNTS } from './attack-mounts'
import { classifyAttackPayload } from './attack-payloads'
import { attackFit, attackInputFile, editableFields, isLauncher } from './attack-scenario'
import { newAttackSide } from './attack-sources'
import { add, fromDouble, multiply, toNumber } from './decimal'

const sideOrders = () => ({ confirmed: false, stationary: true, transfer: false, repair: false, shields: false, active: false, maintenance: false, sensor: 0, speed: '', grade: 100, morale: 1, fuel: 30, decoyThreshold: 1, mounts: [], parts: [], slots: [], controls: [], stock: [] })
export const newAttackOrders = (support = false) => ({ steps: 1, seconds: 5, bearing: 0, attacker: sideOrders(), target: sideOrders(), ...(support && { support: sideOrders() }) })
export const resetAttackMount = (orders, side, index, removed = false) => {
  const settings = orders[side]
  if (index >= settings.mounts.length) return orders
  const mounts = settings.mounts.slice()
  if (removed) mounts.splice(index, 1)
  else mounts[index] = {}

  return { ...orders, [side]: { ...settings, mounts } }
}

const choice = (value, text) => ({ value, text })
export const ATTACK_EXAMPLES = [choice('direct', 'Particle beam burst'), choice('missile', 'Multiple warheads against CIWS'), choice('support', 'Two salvos against an escort'), choice('acid', 'Delayed acid burn'), choice('electronic', 'Microwave hit on a sensor')]
export const ORDER_PARTS = [choice(31, 'Engineering'), choice(18, 'Reactor'), choice(1, 'Engine'), choice(12, 'Shield generator'), choice(24, 'Active sensor'), choice(8, 'Thermal sensor'), choice(41, 'EM sensor'), choice(5, 'Magazine'), choice(82, 'Sensor jammer'), choice(192, 'Missile jammer'), choice(194, 'Fire control jammer')]
const roles = [choice(-1, 'Fire at opposing ship'), choice(0, 'Hold fire'), choice(1, 'Area defence'), choice(2, 'Defend on arrival'), choice(3, 'Point-blank defence'), choice(4, 'Self-defence only'), ...Array.from({ length: 5 }, (_, i) => choice(i + 5, `Intercept: ${i + 1} per missile`))]
const beamRoles = roles.slice(0, 6)
const missileRoles = [...roles.slice(0, 2), ...roles.slice(6)]
const groundRoles = roles.slice(0, 5)
const numeric = (key, label, initial, min = 0, max = 1000000000, whole = false) => ({ key, label, initial, min, max, whole })
const integer = (key, label, initial, min, max) => numeric(key, label, initial, min, max, true)
const partStats = [integer('htk', 'HTK', 1), numeric('cost', 'Cost (BP)', 5, 0.000001), integer('crew', 'Crew per component', 4), integer('priority', 'Repair priority', 1), integer('weight', 'Chart points per copy', 1, 1), integer('electronics', 'Electronic points per copy', 0), integer('susceptibility', 'Electronic damage (%)', 100, 0, 100)]
const quantity = [integer('count', 'Installed', 1, 1, 2048), integer('damaged', 'Damaged', 0, 0, 2048)]
const eccm = integer('eccm', 'ECCM', 0)
const resolution = integer('resolution', 'Resolution', 1, 1)
const sensorRange = numeric('sensorRange', 'Active range (km)', 200000)
const launcherStats = [numeric('capacity', 'Launcher size', 4, 0.01), numeric('size', 'Missile size', 4, 0.01), numeric('reloadTime', 'Reload time (s)', 15, 1), integer('ecm', 'Missile ECM', 0)]
const guidance = [resolution, numeric('atg', 'Terminal guidance', 1), integer('missileECCM', 'Missile ECCM', 0), integer('decoys', 'Decoys per round', 0), integer('retarget', 'Retarget (0 or 1)', 0, 0, 1)]
const seekers = [sensorRange, numeric('strength', 'Active strength', 1, 0.01), integer('seekerResolution', 'Seeker resolution', 1, 1), integer('lurker', 'Lurker (0 or 1)', 0, 0, 1)]
const stage = [integer('children', 'Second stages', 2, 1, 1000), integer('separation', 'Release range (km)', 5000), integer('childSpeed', 'Stage speed (km/s)', 3000, 1), numeric('childLife', 'Stage endurance (s)', 60, 1), numeric('childDamage', 'Stage warhead', 1, 0.01), numeric('childSize', 'Stage size', 1, 0.01)]
const laser = [numeric('laser', 'Laser strength', 1, 0.01), integer('focus', 'Laser focus (km)', 10000, 1), numeric('minimum', 'Min. detonation (km)', 0), numeric('maximum', 'Max. detonation (km)', 0)]
const power = [numeric('power', 'Power per burst', 3), numeric('rate', 'Recharge per 5 s', 3, 0.000001)]
const pd = [integer('concentration', 'Shots per missile', 1), integer('precedence', 'Defence priority', 1)]
const amm = [numeric('minimumAMM', 'Min. AMM range (km)', 0)]
const hit = { ...numeric('accuracy', 'Hit multiplier', 1, 0, 1), positive: true }
const controlStats = [integer('controlHTK', 'Control HTK', 1), numeric('controlCost', 'Control cost (BP)', 5, 0.000001), integer('controlCrew', 'Control crew', 0), integer('controlWeight', 'Control chart points', 1, 1), integer('controlElectronic', 'Control electronic points', 1)]
const ordnanceFields = (payload) => {
  if (payload === 'carrier' || payload === 'mine') return stage
  if (payload === 'laser') return laser
  if (payload?.endsWith('enhanced-radiation')) return [numeric('radiation', 'Radiation damage', 10)]
  if (payload === 'sensor') return [sensorRange, numeric('strength', 'Active strength', 1, 0.01)]

  return []
}
const orderFields = (role) => role >= 5 ? amm : role > 0 ? pd : []
export const partFields = (type) => {
  const extra = []
  if (type === 24) extra.push(sensorRange, resolution, eccm)
  if (type === 12) extra.push(numeric('period', 'Full recharge (s)', 300, 1))
  if (type === 1 || type === 18 || type === 5) extra.push(numeric('explosion', 'Explosion chance (%)', 0, 0, 100), integer('blast', 'Maximum explosion', 1, 1))
  const label = { 1: 'Engine power', 12: 'Shield strength', 18: 'Power per 5 s', 5: 'Magazine capacity', 31: 'Engineering rating' }[type] || 'Strength'

  const stats = [8, 24, 41, 82, 192, 194].includes(type) ? partStats.map((field) => field.key === 'electronics' ? { ...field, initial: 1 } : field) : partStats

  return [...quantity, numeric('rating', label, 1), ...extra, ...stats]
}

const family = (kind) => kind.replace(/^(spinal|turret)-/, '')
const fixedRange = (kind) => ['particle', 'lance', 'microwave', 'bio-electric'].includes(family(kind))
const mountRow = (mount, side, edits = {}) => {
  const { kind, payload } = mount
  const launcher = isLauncher(kind)
  const surface = kind === 'sto'
  const automatic = kind === 'ciws' || kind === 'decoy'
  const items = automatic ? [] : surface ? groundRoles : launcher ? missileRoles : beamRoles
  const role = edits.role ?? (payload === 'interceptor' ? 5 : side === 'attacker' ? -1 : launcher ? 0 : 2)
  const fields = [eccm]
  const canSearch = launcher && !automatic && !['sensor', 'geo-survey', 'inert', 'ground'].includes(payload)
  if (launcher) {
    fields.push(...launcherStats)
    if (!automatic) fields.push(...guidance, ...ordnanceFields(payload))
    if (canSearch && edits.seeker) fields.push(...seekers)
  } else if (surface) {
    fields.push(numeric('period', 'Firing interval (s)', 10, 1), numeric('morale', 'Morale (%)', 100), numeric('offence', 'Offence multiplier', 1))
  } else if (!automatic) {
    fields.push(hit)
    if (family(kind) !== 'gauss') fields.push(...power)
    if (!fixedRange(kind)) fields.push(numeric('focus', 'Range modifier (km)', mount.damage > 0 && mount.rangeKm != null ? mount.rangeKm / mount.damage : '', 0.000001))
  }
  if (!surface) {
    if (!automatic) fields.push(...orderFields(role), ...controlStats)
    fields.push(...partStats)
  }

  return { items, role, fields, canSearch, label: ATTACK_MOUNTS.find((item) => item.value === kind)?.text }
}

const keyOf = (id, number) => `${id}:${number}`
const controlKey = (row) => keyOf(row.FCTypeID, row.FCNum)
const weaponKey = (row) => keyOf(row.WeaponID, row.WeaponNum)
const indexRows = (rows, key) => new Map(rows.map((row) => [key(row), row]))
const slotName = (part, slot) => `${part.design.Name || part.id} · ${slot}`
const sideName = { attacker: 'Firing ship', target: 'Target ship', support: 'Supporting ship' }
const blank = (value) => value === '' || value == null
const invalid = (message) => { throw new RangeError(message) }
const validCopies = (part, saved) => saved ? part.working : part.mounted

// Keep copy numbers from the save. In particular, a surviving control need not be copy 1.
const savedRows = (fit, orders) => {
  const { mounts, controls, payloads } = attackFit(fit)
  const byId = indexRows(controls, (part) => part.id)
  const active = []
  const seen = new Set()
  const addControl = (part, slot, saved) => {
    const key = keyOf(part.id, slot)
    const missile = part.design.ComponentTypeID === 25
    const edits = orders.controls[active.length] || {}
    const role = edits.role ?? (saved ? saved.PointDefenceMode : 0)
    const standard = missile ? missileRoles : beamRoles
    const savedMode = roles.find((item) => item.value === saved?.PointDefenceMode)
    const items = savedMode && !standard.includes(savedMode) ? [...standard, savedMode] : standard
    const fields = orderFields(role).map((field) => {
      const column = { precedence: 'PointDefencePriority', concentration: 'PDFireConcentration', minimumAMM: 'MinimumAMMRange' }[field.key]

      return { ...field, initial: saved?.PointDefenceMode === role ? saved[column] ?? '' : field.initial }
    })
    seen.add(key)
    active.push({ part, slot, key, saved, missile, items, fields, role, index: active.length, text: slotName(part, slot), value: key })
  }
  const used = new Map()
  for (const row of fit.controls) {
    const part = byId.get(row.FCTypeID)
    if (!part || validCopies(part, fit.ship) === 0 || !Number.isSafeInteger(row.FCNum) || row.FCNum < 1 || row.FCNum > part.mounted) continue
    if (seen.has(controlKey(row))) return { problem: 'A saved control is assigned twice.' }
    addControl(part, row.FCNum, row)
    used.set(part.id, (used.get(part.id) || 0) + 1)
  }
  for (const part of controls) {
    const count = validCopies(part, fit.ship)
    if (!Number.isSafeInteger(count) || count < (used.get(part.id) || 0)) return { problem: 'Check the number of working controls.' }
    if (count + active.length > 4096) return { problem: 'Too many controls. Use a smaller fit.' }
    let left = count - (used.get(part.id) || 0)
    for (let slot = 1; left > 0; slot++) {
      if (seen.has(keyOf(part.id, slot))) continue
      addControl(part, slot)
      left--
    }
  }
  if (active.length > 2048) return { problem: 'Too many controls. Use a smaller fit.' }
  const missiles = payloads.map(({ row, profile }) => ({ text: row.Name || String(row.MissileID), value: row.MissileID, profile }))
  const available = indexRows(active, (row) => row.key)
  const ordnance = indexRows(missiles, (row) => row.value)
  const groups = [active.filter((row) => !row.missile), active.filter((row) => row.missile)]
  const assignments = indexRows(fit.assignments, weaponKey)
  const selected = indexRows(fit.chosen, weaponKey)
  if (assignments.size !== fit.assignments.length || selected.size !== fit.chosen.length) return { problem: 'A saved weapon slot has conflicting assignments.' }
  const decoys = new Set(fit.decoys.map((row) => keyOf(row.LauncherID, row.LauncherNum)))
  const slots = []
  const automatic = []
  for (const part of mounts) {
    const kind = part.profile.kind
    const copies = validCopies(part, fit.ship)
    if (!Number.isSafeInteger(copies)) return { problem: 'The working weapon count is unknown.' }
    if (kind === 'ciws' || kind === 'unknown') {
      automatic.push({ name: part.design.Name, copies, kind })
      continue
    }
    if (slots.length + copies > 2048) return { problem: 'Too many weapons. Use a smaller fit.' }
    for (let slot = 1; slot <= copies; slot++) {
      const key = keyOf(part.id, slot)
      const order = orders.slots[slots.length] || {}
      const old = kind !== 'decoy' && assignments.get(key)
      const fc = old && available.get(controlKey(old))
      const launcher = isLauncher(kind)
      const original = !old || (old.FCTypeID === 0 && old.FCNum === 0) ? '' : fc?.missile === launcher ? fc.key : null
      const control = order.control ?? original
      const choice = launcher && selected.get(key)
      const round = choice && ordnance.get(choice.MissileID)
      const missile = order.missile ?? (!choice || choice.MissileID === 0 ? 0 : round && round.profile.kind !== 'unknown' ? round.value : null)
      const decoy = order.decoy ?? decoys.has(key)
      // A linked working copy without its saved order needs an explicit mode, unlike a spare control.
      if (fc && !fc.saved && control === fc.key && original === fc.key && orders.controls[fc.index]?.role == null) fc.role = null
      slots.push({ key, slot, part, kind, text: slotName(part, slot), control, original, missile, decoy, controls: groups[Number(launcher)] })
    }
  }

  return { controls: active, slots, automatic, missiles }
}

export const attackOrderRows = (actor, side, orders) => {
  const fit = actor?.basis?.fit
  const mounts = actor?.mounts.map((mount, index) => mount.kind ? mountRow(mount, side, orders.mounts[index]) : null) || []

  const rows = { name: sideName[side], fit, mounts, ...(fit && savedRows(fit, orders)) }
  if (side === 'support') {
    for (const row of [...mounts, ...(rows.controls || [])]) {
      if (row?.items.length) row.items = row.items.filter((item) => item.value !== -1)
    }
  }

  return rows
}

const number = (raw, { label, min = 0, max = 1000000000, whole, positive }) => {
  if (typeof raw !== 'number' && (typeof raw !== 'string' || !/^\d*\.?\d+$/.test(raw.trim()))) invalid(`Enter a number for ${label.toLowerCase()}.`)
  const n = Number(raw)
  if (positive && n === 0) invalid(`Enter a ${label.toLowerCase()} greater than zero and at most ${max}.`)
  if (!Number.isFinite(n) || n < min || n > max || (whole && !Number.isSafeInteger(n))) invalid(`Check ${label.toLowerCase()}. Enter ${whole ? 'a whole number' : 'a number'} from ${min} to ${max}.`)

  return n
}
const keys = (value, allowed) => {
  if (!value || typeof value !== 'object' || Array.isArray(value) || Object.keys(value).some((key) => !allowed.includes(key))) invalid('The attack orders contain an unknown setting.')
}
const valuesFor = (fields, row = {}, allowed = []) => {
  keys(row, [...fields.map((field) => field.key), ...allowed])
  const values = {}
  for (const field of fields) values[field.key] = number(Object.hasOwn(row, field.key) ? row[field.key] : field.initial, field)

  return values
}
const selectRole = ({ items, role }) => {
  const item = items.find((item) => item.value === role)
  if (!item) invalid('Choose an order that suits the fire control.')

  return item.text
}
const fieldsText = (fields, values) => fields.map(({ key, label }) => `${label}: ${values[key]}`).join(', ')
const orderFor = (role, values, targetId) => ({ TargetType: role === -1 ? 1 : 0, TargetID: role === -1 ? targetId : 0, OpenFire: Number(role === -1), PointDefenceMode: Math.max(0, role), PointDefencePriority: values.precedence ?? 1, PDFireConcentration: values.concentration ?? 1, MinimumAMMRange: values.minimumAMM ?? 0 })
const isClass = (fit) => fit && !fit.ship

const useInstalled = (actor, rows, orders, targetId, note) => {
  const { fit, controls, slots, missiles } = rows
  if (rows.problem) invalid(rows.problem)
  if (orders.controls.length > controls.length || orders.slots.length > slots.length || orders.stock.length > missiles.length) invalid('The weapon orders no longer match the selected fit.')
  const chosen = []
  const assignments = []
  const decoys = []
  const assigned = new Set()
  const byKey = indexRows(controls, (row) => row.key)
  const used = new Set()
  const occupied = new Set(slots.filter((slot) => slot.control && slot.control === slot.original).map((slot) => slot.control))
  for (const [index, slot] of slots.entries()) {
    const { part, control, kind, missile } = slot
    keys(orders.slots[index] ?? {}, ['control', 'missile', 'decoy'])
    if (control === null) invalid(`The saved control for ${slot.text} is unknown. Assign a working control or leave the weapon unassigned.`)
    if (missile === null) invalid(`The saved ordnance for ${slot.text} is unknown. Select a known design or leave the launcher empty.`)
    const weapon = { WeaponID: part.id, WeaponNum: slot.slot }
    let destination = 'Unassigned'
    if (kind === 'decoy') {
      if (typeof slot.decoy !== 'boolean') invalid('Check the decoy assignments.')
      if (slot.decoy) {
        decoys.push({ LauncherID: part.id, LauncherNum: slot.slot })
        destination = 'Decoy defence'
      }
    } else if (control !== '') {
      const fc = byKey.get(control)
      if (!fc || fc.missile !== isLauncher(kind)) invalid(`Select a compatible control for ${slot.text}.`)
      const single = slot.original ? ['1', 'TRUE'].includes(String(fc.part.design.SingleSystemOnly).trim().toUpperCase()) : fc.part.design.SpecialFunction === 6
      if (single && control !== slot.original && occupied.has(control)) invalid(`${fc.text} can control only one weapon.`)
      occupied.add(control)
      assignments.push({ ...weapon, FCTypeID: fc.part.id, FCNum: fc.slot })
      assigned.add(control)
      destination = fc.text
    }
    if (isLauncher(kind) && missile !== 0) {
      const round = missiles.find((item) => item.value === missile)
      if (!round || round.profile.kind === 'unknown') invalid(`Choose known ordnance for ${slot.text} or clear its selection.`)
      if ((round.profile.kind === 'ship-decoy') !== (kind === 'decoy')) invalid('Match ship decoys to decoy launchers.')
      chosen.push({ ...weapon, MissileID: missile })
      used.add(missile)
      destination += `, ${round.text}`
    }
    note(`${slot.text}: ${destination}.`)
  }
  const controlOrders = []
  for (const [index, row] of controls.entries()) {
    if (row.role == null) {
      if (!assigned.has(row.key)) continue
      invalid(`The saved defence mode for ${row.text} is unknown. Choose an order for this control.`)
    }
    const fields = valuesFor(row.fields, orders.controls[index], ['role'])
    const role = selectRole(row)
    if (!assigned.has(row.key) && row.role === 0 && !row.saved) continue
    const action = orderFor(row.role, fields, targetId)
    if (row.saved) {
      if (row.role < 5) delete action.MinimumAMMRange
      if (row.role <= 0 || row.role >= 5) {
        delete action.PointDefencePriority
        delete action.PDFireConcentration
      }
    }
    controlOrders.push({ FiredThisPhase: 0, ...row.saved, ...action, FCTypeID: row.part.id, FCNum: row.slot })
    note(`${row.text}: ${role}${row.fields.length ? `, ${fieldsText(row.fields, fields)}` : ''}.`)
  }
  // The stored order breaks ties between weapons of equal range and launchers sharing the last round.
  const retainOrder = (rows, original, key) => {
    const rank = new Map(original.map((row, i) => [key(row), i]))
    rows.sort((a, b) => (rank.get(key(a)) ?? original.length) - (rank.get(key(b)) ?? original.length))
  }
  retainOrder(assignments, fit.assignments, weaponKey)
  retainOrder(decoys, fit.decoys, (row) => keyOf(row.LauncherID, row.LauncherNum))
  Object.assign(actor, { controls: controlOrders, assignments, chosen, decoys })
  if (isClass(fit)) {
    actor.stock = []
    actor.working = {}
    for (const part of fit.components) {
      if (!Number.isFinite(part.mounted)) invalid('A class component has an unknown installed count.')
      actor.working[part.id] = part.mounted
    }
    for (const [index, missile] of missiles.entries()) {
      const row = orders.stock[index] || {}
      keys(row, ['amount'])
      if (!used.has(missile.value) && blank(row.amount)) continue
      const amount = number(row.amount, integer('amount', `rounds aboard (${missile.text})`))
      if (amount) actor.stock.push({ MissileID: missile.value, Amount: amount })
      note(`${missile.text}: ${amount} rounds aboard.`)
    }
  } else if (orders.stock.length) invalid('Use the stock aboard the selected ship.')
}

const partDesign = (v) => ({ HTK: v.htk, Crew: v.crew, Cost: v.cost, ElectronicCTD: v.susceptibility, ExplosionChance: v.explosion ?? 0, MaxExplosionSize: v.blast ?? 0, RepairPriority: v.priority, Weapon: 0, BeamWeapon: 0 })
const chart = (actor, v, count) => {
  const hull = actor.shipClass
  hull.MaxDACRoll += v.weight * count
  if (v.electronics) hull.ESMaxDACRoll += v.electronics * count

  return { ChanceToHit: hull.MaxDACRoll, ElectronicCTH: v.electronics ? hull.ESMaxDACRoll : 0 }
}
const addCapacity = (hull, field, value, count) => {
  if (!Number.isFinite(hull[field])) invalid('The installed ordnance capacity is unknown. Use a manual fit to add launchers.')
  hull[field] = toNumber(add(fromDouble(hull[field]), multiply(fromDouble(value), fromDouble(count))))
}
const addEquipment = (actor, parts, note) => {
  for (const [index, row] of parts.entries()) {
    const type = row.type
    const item = ORDER_PARTS.find((part) => part.value === type)
    if (!item) invalid('Select a component type.')
    const fields = partFields(type)
    const v = valuesFor(fields, row, ['type'])
    if (v.damaged > v.count) invalid('Damaged copies cannot exceed installed copies.')
    const id = -1001 - index
    const design = { ...partDesign(v), SDComponentID: id, ComponentTypeID: type >= 82 ? 20 : type, TechTypeID: type >= 82 ? type : 0, ComponentValue: v.rating, Name: item.text, StealthRating: 1 }
    if (type === 12) design.RechargeRate = v.period
    if (type === 24) Object.assign(design, { MaxSensorRange: v.sensorRange, Resolution: v.resolution, ECCM: v.eccm })
    actor.components.push({ id, design, mounted: v.count, working: v.count - v.damaged, NumComponent: v.count, ...chart(actor, v, v.count) })
    if (v.damaged) actor.damageOrder.push(id)
    if (type === 5) addCapacity(actor.shipClass, 'MagazineCapacity', v.rating, v.count)
    note(`${item.text}. ${fieldsText(fields, v)}.`)
  }
}

const missileDesign = (mount, v, id) => {
  const { payload, damage } = mount
  const decoy = payload === 'ship-decoy'
  const staged = payload === 'mine' || payload === 'carrier'
  const design = {
    MissileID: id,
    Size: v.size,
    MaxRange: mount.rangeKm,
    MaxDetonationRange: v.maximum ?? 0,
    MinDetonationRange: v.minimum ?? 0,
    Speed: mount.speed,
    Endurance: mount.endurance,
    WarheadStrength: damage,
    RadDamage: decoy ? 0 : v.radiation ?? damage,
    MultipleWarheads: mount.warheads ?? 1,
    NumDecoys: v.decoys ?? 0,
    ShipDecoy: Number(decoy),
    SecondStageID: staged ? id + 1 : 0,
    NumSS: v.children ?? 0,
    SeparationRange: v.separation ?? 0,
    GroundShots: Number(payload === 'ground'),
    LaserWarhead: v.laser ?? 0,
    LaserWarheadRangeModifier: v.focus ?? 0,
    ATG: v.atg ?? 1,
    Retargeting: v.retarget ?? 0,
    Lurker: v.lurker ?? 0,
    MissileECM: v.ecm,
    ECCM: v.missileECCM ?? 0,
    SensorRange: v.sensorRange ?? 0,
    SensorStrength: v.strength ?? 0,
    SensorResolution: v.seekerResolution ?? v.resolution ?? 1,
    ThermalStrength: 0,
    EMStrength: 0,
    Geostrength: Number(payload === 'geo-survey'),
    EngineID: 0,
  }
  const kind = classifyAttackPayload(design).kind
  if (kind === 'unknown' || kind !== (payload === 'interceptor' ? 'conventional' : payload)) invalid('Check the payload, speed and warhead strength. Mines and ship decoys need zero speed. Use zero damage for probes and ground pods.')

  return design
}

const supplement = (actor, mount, settings, row, index, targetId, point, range, side, note) => {
  const { kind, payload, count } = mount
  const launcher = isLauncher(kind)
  const surface = kind === 'sto'
  if (!row?.label) invalid('Select a weapon for each assumed mount.')
  if (launcher && (!payload || payload === 'unknown')) invalid('Choose a known payload for each launcher.')
  if ((kind === 'decoy') !== (payload === 'ship-decoy')) invalid('Use ship decoys only with a decoy launcher.')
  for (const field of editableFields(mount)) {
    if (!Number.isFinite(mount[field.key])) invalid(`Enter ${field.label.toLowerCase()} for assumed mount ${index + 1}.`)
  }
  const allowed = row.items.length ? ['role'] : []
  if (row.canSearch) {
    allowed.push('seeker')
    if (settings?.seeker !== undefined && typeof settings.seeker !== 'boolean') invalid('Check the missile seeker selection.')
  }
  const v = valuesFor(row.fields, settings, allowed)
  const role = row.items.length ? selectRole(row) : 'Automatic self-defence'
  note(`Assumed ${row.label} ${index + 1}: ${role}.`)
  note(`${row.label} ${index + 1}. ${fieldsText(row.fields, v)}.`)
  if (surface) {
    const weapon = { SDComponentID: -index - 1, ComponentTypeID: 30, SpecialFunction: 0, Weapon: 1, BeamWeapon: 1, SpinalWeapon: 0, TurretWeaponID: 0, IgnoreShields: 0, IgnoreArmour: 0, ElectronicOnly: 0, ArmourRetardation: 0, MaxWeaponRange: mount.rangeKm, DamageOutput: mount.damage, NumberOfShots: mount.shots, ECCM: v.eccm }
    const ground = { id: (side === 'attacker' ? 1 : side === 'target' ? 101 : 201) + index, targetId, selection: row.role === -1 ? 2 : row.role ? row.role + 7 : 0, ...point, active: true, hostile: true, atPopulation: true, contactRangeKm: range, morale: v.morale, offence: v.offence, eccm: v.eccm, rechargeTime: v.period }
    note('The surface battery uses particle beams at the initial ship position with an active hostile contact.')

    return { weapon, ground }
  }
  const weapon = { ...partDesign(v), Weapon: 1, BeamWeapon: Number(!launcher), Name: row.label, ECCM: v.eccm }
  const result = { weapon, line: chart(actor, v, count) }
  if (kind === 'ciws') return result
  if (launcher) {
    if (!actor.missiles) actor.missiles = []
    const id = (side === 'support' ? 1000000200 : 1000000000) + index * 2
    if (actor.missiles.some((m) => m.MissileID === id || m.MissileID === id + 1)) invalid('The assumed missile conflicts with a saved design.')
    const missile = missileDesign(mount, v, id)
    if (missile.SecondStageID) {
      actor.missiles.push({ ...missile, MissileID: id + 1, Size: v.childSize, Speed: v.childSpeed, Endurance: v.childLife, MaxRange: v.childSpeed * v.childLife, WarheadStrength: v.childDamage, RadDamage: v.childDamage, SecondStageID: 0, NumSS: 0, SeparationRange: 0 })
      note('The second stage has a conventional warhead and the same guidance as its carrier.')
    }
    result.missile = missile
    Object.assign(weapon, { ComponentValue: v.capacity, RateOfFire: v.reloadTime })
    addCapacity(actor.shipClass, kind === 'decoy' ? 'DecoyCapacity' : 'MagazineCapacity', v.capacity, count)
    if (kind === 'decoy') return result
  } else {
    if (kind.startsWith('turret-')) weapon.TurretWeaponID = index + 1
    Object.assign(weapon, { PowerRequirement: v.power ?? 0, RechargeRate: v.rate ?? 0, WeaponToHitModifier: v.accuracy })
    if (!fixedRange(kind)) {
      if (Math.trunc(mount.damage * v.focus) !== mount.rangeKm) invalid('The range must equal damage times the range modifier, rounded down.')
      weapon.RangeModifier = v.focus
    }
  }
  result.order = orderFor(row.role, v, targetId)
  result.control = { Name: launcher ? 'Missile fire control' : 'Beam fire control', ...partDesign({ ...v, htk: v.controlHTK, cost: v.controlCost, crew: v.controlCrew, susceptibility: 100 }), ECCM: v.eccm, Resolution: v.resolution ?? 1 }
  result.controlLine = chart(actor, { weight: v.controlWeight, electronics: v.controlElectronic }, 1)

  return result
}

const validateOrders = (orders, sides) => {
  keys(orders, ['steps', 'seconds', 'bearing', ...sides])
  const defaults = sideOrders()
  for (const side of sides) {
    const current = orders[side]
    const allowed = Object.keys(defaults)
    if (side === 'attacker') {
      allowed.push('readyOrdnance')
      if (current?.readyOrdnance !== undefined && typeof current.readyOrdnance !== 'boolean') invalid('Check the ready ordnance order.')
    }
    keys(current, allowed)
    for (const [key, value] of Object.entries(defaults)) {
      if (Array.isArray(value)) {
        const rows = current[key]
        if (!Array.isArray(rows) || rows.length > (key === 'parts' || key === 'mounts' ? 100 : 2048)) invalid('Check the number of components and orders.')
        for (const row of rows) {
          if (!row || typeof row !== 'object' || Array.isArray(row) || Object.values(row).some((item) => !['boolean', 'string', 'number'].includes(typeof item))) invalid('Check the equipment and weapon orders.')
        }
      } else if (typeof value === 'boolean') {
        if (typeof current[key] !== 'boolean') invalid('Check the operating conditions.')
      } else if (key !== 'speed' || current.speed !== '') number(current[key], { label: key === 'speed' ? 'effective speed' : key })
    }
  }
}

const assumedPositions = ({ attacker, target, geometry, support }, bearing) => {
  const point = ({ values: { x, y } }) => Number.isFinite(x) && Number.isFinite(y) ? { x, y } : null
  let start = point(attacker)
  const end = point(target)
  const range = geometry.rangeKm
  if (start && end && !geometry.differentSystems && Math.hypot(end.x - start.x, end.y - start.y) === range) return { attacker: start, target: end }
  const angle = bearing * Math.PI / 180
  const dx = range * Math.cos(angle)
  const dy = range * Math.sin(angle)
  if ((!start || support) && end) return { attacker: { x: end.x - dx, y: end.y - dy }, target: end }
  start ??= { x: attacker.values.x ?? (target.values.x == null ? 0 : target.values.x - dx), y: attacker.values.y ?? (target.values.y == null ? 0 : target.values.y - dy) }

  return { attacker: start, target: { x: start.x + dx, y: start.y + dy } }
}

const prepareSide = (scenario, options, orders, side, id, race, targetId, point, assumptions) => {
  const current = scenario[side]
  const { values, mounts } = current
  const rows = attackOrderRows(current, side, orders)
  const { fit } = rows
  const saved = fit?.ship
  const note = (text) => assumptions.push(`${rows.name}: ${text}`)
  if (!saved && !orders.confirmed) invalid('Confirm the assumed equipment and operating conditions.')
  if (fit && (fit.shipClass.GameID !== scenario.scope.GameID || fit.shipClass.RaceID !== scenario.scope.RaceID || (saved && (saved.GameID !== scenario.scope.GameID || saved.RaceID !== scenario.scope.RaceID)))) invalid('Select a ship or class from the current game and race.')
  if (fit && orders.parts.length) invalid('Use the component list of the selected ship or class.')
  if (!fit && (orders.controls.length || orders.slots.length || orders.stock.length)) invalid('Remove the orders for the previous fit.')
  if (mounts.length > 100 || orders.mounts.length > mounts.length) invalid('Use up to 100 assumed mounts and remove any obsolete orders.')
  if (values.vx == null || values.vy == null) {
    if (!orders.stationary) invalid('Enter both velocity components or assume zero for missing velocities.')
    note('Missing velocity components are zero.')
  }
  const velocity = { x: values.vx ?? 0, y: values.vy ?? 0 }
  const ship = { ShipID: id, RaceID: race }
  const shipClass = {}
  const fleet = {}
  const located = (participant) => Number.isFinite(participant.values.x) && Number.isFinite(participant.values.y)
  if (side === 'attacker' && !located(scenario.attacker) && !located(scenario.target)) Object.assign(fleet, { Xcor: point.x, Ycor: point.y })
  if (scenario.support && side === 'attacker' && located(scenario.target) && (scenario.geometry.differentSystems || Math.hypot(scenario.geometry.dx, scenario.geometry.dy) !== scenario.geometry.rangeKm)) {
    Object.assign(fleet, { Xcor: null, Ycor: null })
    note('The assumed range places the firing ship relative to the target, keeping the target and supporting ship in place.')
  }
  const actor = { ship, shipClass, fleet, velocity, transfer: orders.transfer, syncHeld: false }
  if (orders.readyOrdnance) {
    actor.fleetOrder = 133
    note('At the first movement step the fleet launches ready ordnance without a target, before normal fire. Missiles must acquire a target independently.')
  }
  note(`Velocity (${velocity.x}, ${velocity.y}) km/s. ${orders.transfer ? 'An ordnance transfer point is available' : 'No external ordnance transfer point'}. No external fleet holds fire.`)
  if (orders.speed !== '') {
    actor.modifiers = { effectiveSpeed: number(orders.speed, numeric('speed', 'effective speed', null, 1, 270000)) }
    note(`Effective speed fixed at ${actor.modifiers.effectiveSpeed} km/s, independent of engine losses.`)
  }
  if (!saved) {
    const grade = Number(orders.grade)
    const morale = Number(orders.morale)
    const fuel = Number(orders.fuel)
    Object.assign(ship, { FleetID: id, MothershipID: 0, TractorParentShipID: 0, Destroyed: 0, FireDelay: 0, SensorDelay: 0, SyncFire: 0, ShieldsActive: Number(orders.shields), ActiveSensorsOn: Number(orders.active), MaxActiveResolution: 1000000000, AutomatedDamageControl: Number(orders.repair), MaintenanceState: 0, OverhaulFactor: 1, GradePoints: grade, CrewMorale: morale, Fuel: fuel, DecoyThreshold: Number(orders.decoyThreshold) })
    Object.assign(fleet, { FleetID: id, Speed: Math.hypot(velocity.x, velocity.y), UseMaximumSpeed: 0 })
    Object.assign(actor, { equipmentComplete: true, officers: [], formations: [], orders: [], towHS: 0, cargo: [], colonists: [], damageOrder: [], repairQueue: [] })
    note(`Undocked and operational, no delay, tow, officers, carried units, cargo, pending repairs or existing burns. Grade ${grade}, morale ${morale}, fuel ${fuel}, decoy threshold ${ship.DecoyThreshold}.`)
    note(`Automatic repairs ${orders.repair ? 'on' : 'off'}, shields ${orders.shields ? 'on' : 'off'}, active sensors ${orders.active ? 'on at all resolutions' : 'off'}. Fleet speed follows the initial velocity.`)
    if (!fit) {
      actor.components = []
      actor.technologies = []
      actor.rules = { NoOverhauls: Number(!orders.maintenance), SpecialNPRID: 0, NPR: 0 }
      Object.assign(shipClass, { Commercial: 0, ClassCrossSection: values.sizeHS, Crew: values.crew, PDProtectionPriority: 1, MaxDACRoll: 0, ESMaxDACRoll: 0, MagazineCapacity: 0, DecoyCapacity: 0 })
      note(`Assumed military ship with the listed equipment only, no cloak, crew complement equal to crew aboard, normal race rules and ${orders.maintenance ? 'standard' : 'no'} maintenance failures. No extra tracking technology.`)
      addEquipment(actor, orders.parts, note)
    } else note('All installed class components work. Weapons start ready. Only entered stock is aboard, regardless of planned loadout.')
  }
  if (fit) {
    useInstalled(actor, rows, orders, targetId, note)
    if (mounts.some((mount) => mount.kind !== 'sto')) {
      for (const key of ['MaxDACRoll', 'ESMaxDACRoll']) {
        if (!Number.isSafeInteger(fit.shipClass[key])) invalid('The class damage chart is unknown. Use a manual fit to add equipment.')
        shipClass[key] = fit.shipClass[key]
      }
    }
    if (mounts.some((mount) => isLauncher(mount.kind))) {
      actor.missiles = fit.missiles.slice()
      if (mounts.some((mount) => mount.kind === 'decoy')) shipClass.DecoyCapacity = fit.shipClass.DecoyCapacity
      if (mounts.some((mount) => mount.kind === 'launcher' || mount.kind === 'box-launcher')) shipClass.MagazineCapacity = fit.shipClass.MagazineCapacity
    }
  }
  if (mounts.length) {
    actor.mounts = mounts.map((mount, index) => supplement(actor, mount, orders.mounts[index], rows.mounts[index], index, targetId, point, scenario.geometry.rangeKm, side, note))
    if (mounts.some((mount) => mount.kind !== 'sto')) note('Assumed weapons and their dedicated controls start intact. Their chart points follow all other components in mount order.')
    if (mounts.some((mount) => isLauncher(mount.kind))) note('Each launcher group has separate stock, one round per firing slot and no engine heat beyond the basic missile signature.')
  }
  if (!fit && !orders.parts.length && !mounts.some((mount) => mount.kind !== 'sto')) note('No internal chart supplied. An inward hit will stop the calculation.')
  const activeRange = Number(orders.sensor)
  if (activeRange) {
    options.sensors.push({ ...point, raceId: race, systemId: options.systemId, activeRange, resolution: 1, eccm: 0, thermal: 0, em: 0 })
    note(`An external active sensor stays at the starting position. Range ${activeRange} km, resolution 1, no ECCM.`)
  } else note('No external sensor coverage.')
  if (side === 'support') options.support = [{ side: current, inputs: actor }]
  else options[side] = actor
}

export const prepareAttackPlan = (input, orders) => {
  let prefix = ''
  try {
    if (!input?.scope || !input.attacker || !input.target || input.canExport === false) invalid('Complete both ships and correct any marked inputs.')
    if (!Number.isFinite(input.geometry.rangeKm) || input.geometry.rangeKm < 0) invalid('Enter a range or give both ships positions in the same system.')
    const sides = input.support ? ['attacker', 'target', 'support'] : ['attacker', 'target']
    validateOrders(orders, sides)
    const steps = number(orders.steps, integer('steps', 'increments', 1, 1, 720))
    const seconds = number(orders.seconds, integer('seconds', 'seconds per increment', 5, 5, 3600))
    if (steps * seconds > 3600) invalid('Reduce the number or length of increments to cover at most one hour.')
    const bearing = number(orders.bearing, numeric('bearing', 'bearing', 0, 0, 360))
    const scenario = input.canExport ? JSON.parse(attackInputFile(input)) : input
    const { attacker, target, support, scope, geometry } = scenario
    const ids = sides.map((side) => scenario[side].basis?.fit?.ship?.ShipID)
    const savedIds = ids.filter((id) => id != null)
    if (new Set(savedIds).size !== savedIds.length) invalid('Choose a different ship for each position.')
    let spare = sides.length + 1
    for (let i = 0; i < ids.length; i++) {
      if (ids[i] != null) continue
      while (ids.includes(spare)) spare++
      ids[i] = ids.includes(i + 1) ? spare : i + 1
    }
    const viewer = scope.RaceID
    const opposite = viewer === 2 ? 1 : 2
    const targetOwn = Boolean((target.basis?.fit || attacker.basis?.track) && !attacker.basis?.fit && !target.basis?.track)
    const points = assumedPositions(scenario, bearing)
    const systemId = support ? target.systemId ?? support.systemId ?? attacker.systemId ?? 1 : attacker.systemId ?? target.systemId ?? 1
    const options = { systemId, bearingDegrees: bearing, sensors: [], increments: Array.from({ length: steps }, () => ({ seconds })) }
    if (support) {
      if (!['manual', 'ship', 'own'].includes(support.source)) invalid('Choose a supporting ship from the selected race or enter an assumed fit.')
      if (support.systemId != null && support.systemId !== systemId) invalid('Choose a supporting ship in the target system.')
      const { x, y } = support.values
      if (!Number.isFinite(x) || !Number.isFinite(y)) invalid('Enter both coordinates for the supporting ship to determine defensive range.')
      points.support = { x, y }
    }
    const assumptions = [`${steps} increments of up to ${seconds} s with automatic timing. Only the ${support ? 'three' : 'two'} ships and listed batteries take part. No missiles start in flight.`, support ? 'The supporting ship shares detection and defence with the target. Both oppose the firing ship. Only the chosen orders apply, not saved targets. Ships follow the entered velocity vectors.' : 'The ships belong to opposing races for detection and defence, even if they share a saved fleet. Only the chosen orders apply, not saved targets. Ships follow the entered velocity vectors.']
    if (geometry.rangeOrigin === 'assumed') assumptions.push(`Assumed separation ${geometry.rangeKm} km. If positions do not give that distance, the target bears ${bearing} degrees from positive X in a single system. Missing coordinates without a reference start at zero on the firing ship.`)
    for (const [index, side] of sides.entries()) {
      prefix = `${sideName[side]}: `
      const fit = scenario[side].basis?.fit
      // An older two-ship report must still reproduce its recorded snapshot, even when the class has since lost a component line.
      if ((input.canExport || support) && fit?.runtime?.damageOrder.length) {
        const fitted = new Set(fit.components.map((part) => part.id))
        if (fit.runtime.damageOrder.some((id) => !fitted.has(id))) invalid('A damaged component is missing from this class. The working fit cannot be established.')
      }
      const firing = side === 'attacker'
      prepareSide(scenario, options, orders[side], side, ids[index], targetOwn === firing ? opposite : viewer, firing ? ids[1] : ids[0], points[side], assumptions)
    }

    return { plan: { scenario: input.canExport ? scenario : structuredClone(scenario), orders: structuredClone(orders), options: structuredClone(options), assumptions }, problem: null }
  } catch (error) {
    if (!(error instanceof RangeError)) throw error

    return { plan: null, problem: prefix + error.message }
  }
}

export const attackExample = (id) => {
  const example = ATTACK_EXAMPLES.find((entry) => entry.value === id)
  if (!example) invalid('Choose an attack example.')
  const orders = newAttackOrders()
  const draft = (x) => ({ ...newAttackSide(), edits: { armour: 'grid', width: 3, thickness: 2, sizeHS: 200, shields: 0, crew: 10, msp: 0, damage: '0', vx: 0, vy: 0, x, y: 0 } })
  const attacker = draft(0)
  const target = draft(10000)
  orders.attacker.confirmed = true
  orders.target.confirmed = true
  orders.target.parts.push({ type: 31 })
  let rolls
  const sides = { attacker, target }
  if (id === 'missile' || id === 'support') {
    attacker.mounts.push({ key: 1, kind: 'launcher', payload: 'multiple', values: { count: 2, rounds: 2, shots: 1, reload: 0, speed: 2000, endurance: 15, warheads: 2, damage: 4, rangeKm: 30000, controlRangeKm: 30000 } })
    target.mounts.push({ key: 2, kind: 'ciws', payload: null, values: { count: 1, shots: 1, tracking: 2000 } })
    orders.steps = 2
    orders.attacker.sensor = 200000
    orders.target.sensor = 200000
    orders.target.speed = 4000
    rolls = [5000, 5, 6, 3]
    if (id === 'support') {
      const launcher = attacker.mounts[0]
      launcher.values.count = 1
      launcher.values.rounds = 1
      attacker.mounts.push({ ...launcher, key: 3, values: { ...launcher.values } })
      sides.support = draft(15000)
      sides.support.mounts.push({ key: 4, kind: 'particle', payload: null, values: { count: 1, shots: 1, damage: 2, rangeKm: 20000, tracking: 2000, controlRangeKm: 20000, powerDeficit: 0 } })
      orders.target.sensor = 0
      orders.support = { ...sideOrders(), confirmed: true, active: true, parts: [{ type: 24, sensorRange: 200000 }] }
      rolls = [5000, 5000]
    }
  } else {
    const kind = { direct: 'particle', acid: 'bio-acid', electronic: 'microwave' }[id]
    attacker.mounts.push({ key: 1, kind, payload: null, values: { count: 1, shots: id === 'direct' ? 2 : 1, damage: 2, rangeKm: 20000, tracking: 2000, controlRangeKm: 20000, powerDeficit: 0 } })
    if (id === 'direct') {
      rolls = [5000, 5001, 3]
    } else if (id === 'acid') {
      target.edits.thickness = 3
      orders.steps = 25
      rolls = [1, 3, 1, 1, 5]
    } else {
      target.edits.shields = 3
      target.edits.msp = 10
      orders.target.parts.push({ type: 24, cost: 2, electronics: 1, susceptibility: 60 })
      orders.target.active = true
      orders.target.repair = true
      orders.steps = 2
      rolls = [5000, 1, 100, 60, 2, 5, 1]
    }
  }

  return { sides, range: 10000, orders, seed: 25, rolls }
}
