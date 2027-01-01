import { ATTACK_MOUNTS, classifyAttackMount } from '../src/renderer/utilities/attack-mounts'
import assert from './lib/bounded-assert'

// The starting rows use the firing flags of designs 174606, 174611 and 174616 in the fresh game's export. Keep the name fixed when varying the flags.
const laser = { Name: 'Laser', ComponentTypeID: 15, Weapon: 1, BeamWeapon: 1, SpecialFunction: 0, SpinalWeapon: 0, TurretWeaponID: 0, IgnoreShields: 0, IgnoreArmour: 0, ElectronicOnly: 0, ArmourRetardation: 0 }
const meson = { ...laser, ComponentTypeID: 34, IgnoreShields: 1, ArmourRetardation: 0.4 }
const microwave = { ...laser, ComponentTypeID: 44, IgnoreArmour: 1, ElectronicOnly: 1 }
const particle = { ...laser, ComponentTypeID: 30 }
const launcher = { ...laser, ComponentTypeID: 22, BeamWeapon: 0, HangarReloadOnly: 0 }
const control = { ComponentTypeID: 19, Weapon: 0, BeamWeapon: 0, SpecialFunction: 0 }
let passed = 0
let total = 0
const compare = (name, actual, expected) => {
  total++
  try {
    assert.deepEqual(actual, expected, name)
    passed++
  } catch (error) {
    console.error(`FAIL ${name}`, error)
    process.exitCode = 1
  }
}
const check = (name, design, expected, attack = true, defence = true) => {
  const actual = classifyAttackMount(design)

  compare(name, [actual.kind, actual.shipAttack, actual.defence], [expected, attack, defence])
}
const unknown = (name, design) => check(name, design, 'unknown', null, null)

check('fixed laser', laser, 'laser')
check('spinal flag without a change of name', { ...laser, SpinalWeapon: 1 }, 'spinal-laser')
check('acid effect on a spinal laser', { ...laser, SpinalWeapon: 1, SpecialFunction: 5 }, 'spinal-bio-acid')
check('acid effect survives turret mounting', { ...laser, TurretWeaponID: 17, SpecialFunction: 5 }, 'turret-bio-acid')
check('plain particle beam', particle, 'particle')
check('lance overrides particle spread', { ...particle, SpecialFunction: 3 }, 'lance')
check('a turret firing a lance uses the lance effect even outside normal design choices', { ...particle, SpecialFunction: 3, TurretWeaponID: 500331 }, 'turret-lance')
check('spinal lance keeps both properties', { ...particle, SpinalWeapon: 1, SpecialFunction: 3 }, 'spinal-lance')
check('spinal carronade', { ...laser, ComponentTypeID: 36, SpinalWeapon: 1 }, 'spinal-carronade')
check('burst is not necessarily a turret', { ...laser, ComponentTypeID: 35, NumberOfShots: 4 }, 'railgun')
check('twin gauss turret can attack ships', { ...laser, ComponentTypeID: 45, NumberOfShots: 6, TurretWeaponID: 174615, TrackingSpeed: 12000 }, 'turret-gauss')
check('CIWS with the same tracking and shots cannot attack ships', { ...laser, ComponentTypeID: 51, NumberOfShots: 6, ComponentValue: 6, TrackingSpeed: 12000 }, 'ciws', false, true)
check('meson retardation', meson, 'meson')
check('meson turret does not inherit retardation', { ...meson, TurretWeaponID: 174611, ArmourRetardation: 0 }, 'turret-meson-zero')
check('positive retardation on the actual mount', { ...meson, TurretWeaponID: 174611 }, 'turret-meson')
check('known zero on a fixed mount', { ...meson, ArmourRetardation: '0' }, 'meson-zero')
check('electronic bypass', microwave, 'microwave')
check('bio-electric special function', { ...microwave, SpecialFunction: 4 }, 'bio-electric')
check('launcher needs a payload', launcher, 'launcher', null, null)
check('hangar reload does not mean decoy', { ...launcher, HangarReloadOnly: 1 }, 'box-launcher', null, null)
check('decoy launcher has no direct attack', { ...launcher, ComponentTypeID: 71, HangarReloadOnly: 1 }, 'decoy', false, true)
check('fast control is not a weapon', { ...control, SpecialFunction: 1 }, 'fast-control', false, false)
check('single mount limit belongs to the control', { ...control, SpecialFunction: 6 }, 'single-control', false, false)
check('commercial jump drive', { ...control, ComponentTypeID: 16, SpecialFunction: 2 }, 'other', false, false)
check('standard berths', { ...control, ComponentTypeID: 17, SpecialFunction: 7 }, 'other', false, false)
unknown('missing component', null)
unknown('unknown beam type', { ...laser, ComponentTypeID: 999 })
unknown('control special function on a weapon', { ...laser, SpecialFunction: 6 })
unknown('unsupported particle variant', { ...particle, SpecialFunction: 9 })
unknown('missing variant is not a plain particle beam', { ...particle, SpecialFunction: null })
unknown('spinal and turret conflict', { ...laser, TurretWeaponID: 8, SpinalWeapon: 1 })
unknown('missing base reference is not a fixed gun', { ...laser, TurretWeaponID: null })
unknown('weapon flag contradicts the beam flag', { ...laser, Weapon: 0 })
unknown('meson with missing retardation', { ...meson, ArmourRetardation: null })
unknown('missing shield flag', { ...meson, IgnoreShields: null })
unknown('retardation is a fraction', { ...meson, ArmourRetardation: 40 })
unknown('microwave type alone does not establish electronic damage', { ...microwave, ElectronicOnly: 0 })
unknown('armour bypass on a laser cannot become an ordinary hit', { ...laser, IgnoreArmour: 1 })

for (const [kind, attack, defence] of [['sto', true, true], ['ciws', false, true], ['decoy', false, true], ['launcher', null, null], ['turret-meson-zero', true, true]]) {
  const options = ATTACK_MOUNTS.filter((option) => option.value === kind)

  compare(`manual capability: ${kind}`, options.map((option) => [option.shipAttack, option.defence]), [[attack, defence]])
}
console.log(`${passed} of ${total} attack mount checks passed`)
