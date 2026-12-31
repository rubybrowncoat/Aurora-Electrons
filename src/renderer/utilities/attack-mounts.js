const profile = (kind, label, role, shipAttack, defence) => Object.freeze({ kind, label, role, shipAttack, defence })
const unknown = profile('unknown', 'Unknown mount', 'Unconfirmed', null, null)
const other = profile('other', 'Other component', 'Not a weapon', false, false)
const controls = {
  0: profile('beam-control', 'Direct fire control', 'Fire control', false, false),
  1: profile('fast-control', 'High-tracking fire control', 'Fire control', false, false),
  6: profile('single-control', 'Single-weapon fire control', 'Fire control', false, false),
}
const missileControl = profile('missile-control', 'Missile fire control', 'Fire control', false, false)
const ciws = profile('ciws', 'CIWS', 'Self-defence', false, true)
const decoy = profile('decoy', 'Decoy launcher', 'Self-defence', false, true)
const launcher = profile('launcher', 'Missile launcher', 'Depends on ordnance', null, null)
const box = profile('box-launcher', 'Box launcher', 'Depends on ordnance', null, null)
const sto = profile('sto', 'Surface-to-orbit weapon', 'Ground fire', true, true)

const beamLabels = {
  laser: 'Laser',
  'spinal-laser': 'Spinal laser',
  'turret-laser': 'Laser turret',
  'bio-acid': 'Bio-acid weapon',
  'spinal-bio-acid': 'Spinal bio-acid weapon',
  'turret-bio-acid': 'Bio-acid turret',
  particle: 'Particle beam',
  'spinal-particle': 'Spinal particle beam',
  'turret-particle': 'Particle beam turret',
  lance: 'Particle lance',
  'spinal-lance': 'Spinal particle lance',
  'turret-lance': 'Particle lance turret',
  railgun: 'Railgun',
  gauss: 'Gauss cannon',
  'turret-gauss': 'Gauss turret',
  carronade: 'Plasma carronade',
  'spinal-carronade': 'Spinal plasma carronade',
  microwave: 'High-power microwave',
  'bio-electric': 'Bio-electric cannon',
  meson: 'Meson cannon',
  'turret-meson': 'Meson turret with retardation',
  'meson-zero': 'Meson cannon without retardation',
  'turret-meson-zero': 'Meson turret without retardation',
}
const beams = Object.fromEntries(Object.entries(beamLabels).map(([kind, label]) => [kind, profile(kind, label, 'Direct fire', true, true)]))

export const ATTACK_MOUNTS = Object.freeze([...Object.values(beams), launcher, box, decoy, ciws, sto].map(({ kind, label, role, shipAttack, defence }) => Object.freeze({ value: kind, text: label, role, shipAttack, defence })))

const families = {
  15: { 0: 'laser', 5: 'bio-acid' },
  30: { 0: 'particle', 3: 'lance' },
  34: { 0: 'meson' },
  35: { 0: 'railgun' },
  36: { 0: 'carronade' },
  44: { 0: 'microwave', 4: 'bio-electric' },
  45: { 0: 'gauss' },
}

const number = (value) => typeof value === 'string' && value.trim() ? Number(value) : typeof value === 'number' ? value : NaN
const flag = (value) => {
  if (typeof value === 'string') value = value.trim().toUpperCase()
  if (value === true || value === 1 || value === '1' || value === 'TRUE') return true
  if (value === false || value === 0 || value === '0' || value === 'FALSE') return false
  return null
}

// A turret supplies its own damage flags. In particular, a meson turret can ignore shields without inheriting the base cannon's retardation.
export const classifyAttackMount = (design) => {
  if (!design) return unknown
  const type = number(design.ComponentTypeID)
  const special = number(design.SpecialFunction)
  const weapon = flag(design.Weapon)
  const direct = flag(design.BeamWeapon)

  if (!Number.isInteger(type) || type <= 0 || weapon === null || direct === null) return unknown
  if (!weapon && !direct) {
    if (type === 19) return controls[special] || unknown
    if (type === 25) return special === 0 ? missileControl : unknown
    return families[type] || type === 22 || type === 51 || type === 71 ? unknown : other
  }
  if (!weapon) return unknown
  if (!direct) {
    if (special !== 0) return unknown
    if (type === 71) return decoy
    if (type !== 22) return unknown
    const hangar = flag(design.HangarReloadOnly)

    return hangar === null ? unknown : hangar ? box : launcher
  }
  if (type === 51) return special === 0 ? ciws : unknown

  const family = families[type]?.[special]
  const spinal = flag(design.SpinalWeapon)
  const base = number(design.TurretWeaponID)
  const retardation = number(design.ArmourRetardation)

  if (!family || spinal === null || !Number.isInteger(base) || base < 0 || (spinal && base > 0)) return unknown
  if (flag(design.IgnoreShields) !== (type === 34) || flag(design.IgnoreArmour) !== (type === 44) || flag(design.ElectronicOnly) !== (type === 44)) return unknown
  if (!(retardation >= 0 && retardation <= 1) || (type !== 34 && retardation !== 0)) return unknown
  const mount = spinal ? 'spinal-' : base > 0 ? 'turret-' : ''
  const variant = type === 34 && retardation === 0 ? 'meson-zero' : family

  return beams[mount + variant] || unknown
}
