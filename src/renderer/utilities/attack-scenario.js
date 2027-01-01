import { classifyAttackMount } from './attack-mounts'
import { classifyAttackPayload } from './attack-payloads'
import { SENSOR_COMPONENT_TYPES } from './design-data'
import { weaponReach } from './weapon-readiness'

export const SHIP_FIELDS = [
  { key: 'sizeHS', label: 'Size (HS)', positive: true },
  { key: 'crew', label: 'Crew aboard', whole: true },
  { key: 'msp', label: 'MSP aboard' },
  { key: 'width', label: 'Columns', whole: true, positive: true, armour: true },
  { key: 'thickness', label: 'Layers', whole: true, positive: true, armour: true },
  { key: 'shields', label: 'Current shields' },
  { key: 'damage', label: 'Lost cells (column:depth)', armour: true },
]

export const MOTION_FIELDS = [
  { key: 'x', label: 'X (km)', signed: true },
  { key: 'y', label: 'Y (km)', signed: true },
  { key: 'vx', label: 'X velocity (km/s)', signed: true },
  { key: 'vy', label: 'Y velocity (km/s)', signed: true },
  { key: 'contactSeconds', label: 'Contact age (s)' },
]

const MOUNT_FIELDS = [
  { key: 'count', label: 'Mounts', whole: true, positive: true },
  { key: 'shots', label: 'Shots per mount', whole: true, positive: true },
  { key: 'damage', label: 'Damage' },
  { key: 'rangeKm', label: 'Range (km)' },
  { key: 'tracking', label: 'Tracking (km/s)' },
  { key: 'controlRangeKm', label: 'Control range (km)' },
  { key: 'powerDeficit', label: 'Power still needed', beam: true },
  { key: 'reload', label: 'Reload left (s)', timer: true },
  { key: 'rounds', label: 'Rounds aboard', missile: true, whole: true },
  { key: 'speed', label: 'Missile speed (km/s)', missile: true },
  { key: 'endurance', label: 'Endurance (s)', missile: true },
  { key: 'warheads', label: 'Warheads per round', whole: true, min: 2, multiple: true },
  { key: 'retardation', label: 'Retardation (0 < r ≤ 1)', meson: true, positive: true, max: 1 },
]

export const isLauncher = (kind) => kind === 'launcher' || kind === 'box-launcher' || kind === 'decoy'
export const mountFields = (kind, payload) => MOUNT_FIELDS.filter((field) => {
  if (field.timer) return isLauncher(kind) || kind === 'sto'
  if (field.beam) return !isLauncher(kind) && kind !== 'sto' && kind !== 'ciws'
  if (field.multiple) return isLauncher(kind) && payload?.startsWith('multiple')
  if (field.meson) return kind === 'meson' || kind === 'turret-meson'

  return !field.missile || isLauncher(kind)
})

// Older reports include unused fields. Keep their input shape, but ask only for figures the mount consumes.
export const editableFields = ({ kind, payload }) => mountFields(kind, payload).filter(({ key }) => {
  if (kind === 'ciws') return ['count', 'shots', 'tracking'].includes(key)
  if (isLauncher(kind)) return key !== 'shots' && key !== 'tracking' && !(kind === 'decoy' && key === 'controlRangeKm')

  return true
})

const parseNumber = (raw, { signed, whole, positive, min = -Infinity, max = Infinity } = {}) => {
  const text = String(raw ?? '').trim()
  if (!text) return null
  if (!/^[+-]?(?:\d+\.?\d*|\.\d+)$/.test(text)) return NaN
  const value = Number(text)

  return !Number.isFinite(value) || (!signed && value < 0) || (whole && !Number.isSafeInteger(value)) || (positive && !value) || value < min || value > max ? NaN : value
}

const parseDamage = (raw) => {
  const text = String(raw ?? '').trim()
  if (!text) return null
  if (text === '0') return []

  const damage = []
  for (const pair of text.split(',')) {
    const parts = pair.split(':')
    const [column, depth] = parts.map((value) => parseNumber(value, { whole: true, positive: true }))

    if (parts.length !== 2 || !column || !depth) return NaN
    damage.push({ column, depth })
  }
  return damage
}

const gridFits = ({ width, thickness, damage }) => {
  if (!Array.isArray(damage)) return true
  const seen = new Set()

  for (const { column, depth } of damage) {
    if (!Number.isSafeInteger(column) || !Number.isSafeInteger(depth) || column < 1 || depth < 1 || (width !== null && column > width) || (thickness !== null && depth > thickness) || seen.has(column)) return false
    seen.add(column)
  }
  return true
}

const manualMount = ({ kind, payload, values }) => {
  const result = { kind, platform: kind === 'sto' ? 'surface' : 'ship', payload: isLauncher(kind) ? payload : null, origin: 'assumed', errors: [] }

  for (const field of mountFields(kind, payload)) {
    const value = parseNumber(values[field.key], field)

    if (Number.isNaN(value)) result.errors.push(field.key)
    result[field.key] = value
  }
  return result
}

export const attackFit = (fit) => {
  const mounts = []
  const controls = []
  const equipment = new Map()

  for (const part of fit.components) {
    equipment.set(part.id, part)
    const design = part.design
    if (!design) continue
    const profile = classifyAttackMount(design)
    const type = design.ComponentTypeID
    if (type === SENSOR_COMPONENT_TYPES.beamFireControl || type === SENSOR_COMPONENT_TYPES.missileFireControl) {
      const km = type === SENSOR_COMPONENT_TYPES.beamFireControl ? design.ComponentValue : design.MaxSensorRange

      controls.push({ ...part, rangeKm: Number.isFinite(km) ? Math.trunc(km) : null })
    } else if (profile.kind !== 'other' && (profile.kind !== 'unknown' || design.Weapon === 1 || design.BeamWeapon === 1)) {
      const knownRange = design.MaxWeaponRange > 0 || [design.MaxWeaponRange, design.DamageOutput, design.RangeModifier].every(Number.isFinite)
      const reach = profile.kind === 'ciws' ? 10000 : !isLauncher(profile.kind) && knownRange ? weaponReach(design) : null

      mounts.push({ ...part, profile, rangeKm: reach, shots: profile.kind === 'ciws' ? design.ComponentValue : design.NumberOfShots })
    }
  }

  const payloads = fit.missiles.map((row) => ({ row, profile: classifyAttackPayload(row) }))

  return { mounts, controls, equipment, payloads }
}

// A class maximum, the last point of a lost track and a fleet's scalar speed cannot establish the present velocity vector.
const startingValues = (basis) => {
  const { fit, observed, track } = basis || {}
  const { ship, shipClass, fleet, damage } = fit || {}
  const current = track?.held === 1 ? track : null

  return {
    sizeHS: shipClass?.Size ?? observed?.sizeHS ?? null,
    width: shipClass?.ArmourWidth ?? null,
    thickness: shipClass?.ArmourThickness ?? null,
    shields: ship?.CurrentShieldStrength ?? null,
    damage: damage ?? null,
    crew: ship?.CurrentCrew ?? null,
    msp: ship?.CurrentMaintSupplies ?? null,
    x: fleet?.Xcor ?? current?.x ?? null,
    y: fleet?.Ycor ?? current?.y ?? null,
    vx: null,
    vy: null,
    contactSeconds: current && Number.isFinite(current.established) && current.updated >= current.established ? current.updated - current.established : null,
  }
}

const fields = [...SHIP_FIELDS, ...MOTION_FIELDS]

export const attackParticipant = ({ source, basis, edits, mounts }) => {
  if (source !== 'manual' && !basis) return null
  const original = startingValues(basis)
  const values = {}
  const origins = {}
  const errors = []
  const noArmour = basis?.fit?.shipClass?.NoArmour
  const armour = edits.armour ?? (noArmour === 1 ? 'none' : noArmour === 0 ? 'grid' : null)
  const assumed = armour === 'none' && edits.armour === 'none'

  for (const field of fields) {
    const key = field.key
    const changed = Object.hasOwn(edits, key)
    const value = changed ? key === 'damage' ? parseDamage(edits[key]) : parseNumber(edits[key], field) : original[key]

    if (field.armour && armour === 'none') {
      values[key] = key === 'damage' ? [] : null
      origins[key] = assumed ? 'assumed' : 'saved'
      continue
    }
    if (Number.isNaN(value)) errors.push(key)
    values[key] = value
    origins[key] = value === null ? 'unknown' : changed ? 'assumed' : basis?.fit ? 'saved' : 'observed'
  }
  if (!gridFits(values)) errors.push('damage')
  if (values.width > 10000) errors.push('width')
  const extra = mounts.map(manualMount)
  const grid = !armour && (values.width || values.thickness || values.damage?.length)
  const systemId = basis?.fit?.fleet?.SystemID ?? (basis?.track?.held === 1 ? basis.track.systemId : null)

  return { source, basis, systemId, armour: grid ? 'grid' : armour, armourOrigin: edits.armour || grid ? 'assumed' : armour ? 'saved' : 'unknown', original, values, origins, errors, mounts: extra }
}

const difference = (a, b) => Number.isFinite(a) && Number.isFinite(b) ? b - a : null
const magnitude = (x, y) => x === null || y === null ? null : Math.hypot(x, y)
const valid = (side) => side && !side.errors.length && side.mounts.every((mount) => mount.kind && !mount.errors.length)
const populated = (side) => side.basis || side.mounts.length || side.armour || Object.values(side.values).some((value) => value !== null)

export const attackScenario = (scope, attacker, target, range, support) => {
  const distance = parseNumber(range)
  const invalidRange = Number.isNaN(distance)
  const a = attacker?.values || {}
  const b = target?.values || {}
  const differentSystems = attacker?.systemId != null && target?.systemId != null && attacker.systemId !== target.systemId
  const dx = differentSystems ? null : difference(a.x, b.x)
  const dy = differentSystems ? null : difference(a.y, b.y)
  const dvx = difference(a.vx, b.vx)
  const dvy = difference(a.vy, b.vy)
  const rangeKm = distance ?? magnitude(dx, dy)
  const relativeSpeed = magnitude(dvx, dvy)
  const rangeOrigin = invalidRange || rangeKm === null ? 'unknown' : distance !== null || [attacker, target].some((side) => side.origins.x === 'assumed' || side.origins.y === 'assumed') ? 'assumed' : 'positions'
  const geometry = { dx, dy, dvx, dvy, relativeSpeed, rangeKm, rangeOrigin, differentSystems }
  const canExport = Boolean(!invalidRange && valid(attacker) && valid(target) && populated(attacker) && populated(target) && (support === undefined || (valid(support) && populated(support))))

  return { canExport, invalidRange, geometry, scope, attacker, target, ...(support !== undefined && { support }) }
}

export const attackInputFile = (scenario) => {
  if (!scenario.canExport) return null
  const { scope, attacker, target, geometry, support } = scenario
  const { GameID, RaceID, GameTime, campaignId, branchId, spy, generation } = scope

  return JSON.stringify({ format: 'aurora-electrons-attack-input', version: support ? 2 : 1, scope: { GameID, RaceID, GameTime, campaignId, branchId, spy, generation }, attacker, target, geometry, support }, null, 2)
}
