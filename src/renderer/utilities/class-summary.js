// The game's class design summary: the text its class design window shows for a ship class, rebuilt from what the save stores, in the wide form and in the narrow form (its Narrow Text option). The text is the game's own data format, so its labels, spacing and number formats are the game's; only the line breaks are written as a single line feed.
//
// What the text takes from the save:
// - From the class row: the name and hull, the size, cost and crew, the armour, the stored base failure chance and maintenance supplies, the planned deployment, the crew quarters design efficiency, the senior commander flag and the main function. The game works these out again from the components each time the window opens (it reallocates the crew quarters, adds a bridge to a hull over 22 HS and redoes the armour), and the save keeps what it worked out when the class was last designed: a class designed under older crew quarters or armour technology shows the stored figures, which the game would show recalculated.
// - From the component rows, in the order the save stores them (the order the game reads them into the class): every other figure, by the game's own rule, including the figures the save does not store at all: the hit points, the flight crew berths, the maintenance life and the repair cost per failure, the highest component cost, the passengers and the rank of the commander.
// - From the race: its production rates for the module lines, its cargo shuttle load modifier, its naval ranks and its best fire control speed technology.
// - From the ordnance, small craft and ground force templates of the class, and for each missile its range including the later stages.
//
// Numbers follow the game's formats: grouped figures and the optional decimals of `#,0.#` round a midpoint away from zero at the 15 significant digits a stored number holds; the figures the game rounds itself round half to even; and a decimal the game writes without a format keeps the decimals of its stored value, a product keeping the decimals of both factors (0.75 times 100 is 75.00).
//
// An empty cell the text prints or works from is never read as 0: it is carried as NaN through the arithmetic, written `unknown`, and named in the summary's `unknown` list. Only flags read an empty cell as unset.
//
// The range band and target speed of the game's Show Bands option are values of the window, not of the save, and the option is off for a class read from a save: the band figures are never part of the text.

import { roundHalfEven } from './design-rules'
import { registerRule } from './provenance'

export const SUMMARY_RULE = 'classSummary.text'

registerRule({
  id: SUMMARY_RULE,
  versions: ['3.3.x'],
  verification: 'estimated',
  structure: ['FCT_ShipClass.Size, Cost, Crew, ArmourThickness, ArmourWidth, NoArmour, BaseFailureChance, MaintSupplies, PlannedDeployment, CrewDesignEfficiency, SeniorCO, MainFunction', 'FCT_ClassComponent.ComponentID, NumComponent, ChanceToHit', 'FCT_ShipDesignComponents', 'FCT_ClassOrdnanceTemplate', 'FCT_MissileType', 'FCT_ClassSC', 'FCT_ClassGroundTemplates', 'FCT_HullDescription', 'FCT_Race', 'FCT_Ranks', 'FCT_TechSystem'],
  note: 'The class design summary rebuilt from the save by the game\'s rules: the stored size, cost, crew, armour, failure chance, maintenance supplies, deployment, crew quarters efficiency, senior commander flag and main function of the class, and every other figure worked out from its stored components. The expected texts of the checks are worked out by hand from the rules and the stored columns; no text produced by the game is compared. A class designed under older technology shows its stored figures, which the game recalculates when its class design opens.',
})

// The component types the text reads.
export const TYPE = Object.freeze({
  engine: 1,
  crewQuarters: 2,
  fuel: 3,
  cargo: 4,
  magazine: 5,
  gravSurvey: 6,
  geoSurvey: 7,
  thermal: 8,
  command: 10,
  armour: 11,
  shields: 12,
  shuttleBay: 14,
  laser: 15,
  jumpDrive: 16,
  colonists: 17,
  powerPlant: 18,
  directFireControl: 19,
  electronicWarfare: 20,
  launcher: 22,
  activeSensor: 24,
  missileFireControl: 25,
  damageControl: 26,
  troopTransport: 27,
  stabilisation: 29,
  particleBeam: 30,
  engineering: 31,
  harvester: 32,
  terraformer: 33,
  meson: 34,
  railgun: 35,
  carronade: 36,
  tractor: 37,
  miner: 38,
  salvager: 39,
  em: 41,
  hangar: 43,
  microwave: 44,
  gauss: 45,
  cloak: 46,
  maintenanceStorage: 47,
  maintenanceModule: 48,
  passengers: 50,
  ciws: 51,
  recreation: 57,
  commercialHangar: 58,
  commercialDamageControl: 59,
  refuelling: 61,
  ordnanceTransfer: 63,
  ordnanceHub: 64,
  elint: 66,
  diplomacy: 67,
  bioEnergy: 68,
  miscellaneous: 69,
  repairBay: 70,
  decoyLauncher: 71,
  ordnanceFactory: 72,
})

const BEAM_TYPES = new Set([TYPE.laser, TYPE.particleBeam, TYPE.meson, TYPE.railgun, TYPE.carronade, TYPE.microwave, TYPE.gauss])

// The technology types that tell jammers and troop bays apart.
const TECH = Object.freeze({ fireControlSpeed: 5, sensorJammer: 82, missileJammer: 192, fireControlJammer: 194, dropBay: 170, boardingBay: 207 })

// The special functions of a component the text reads.
const COMMERCIAL_JUMP_DRIVE = 2
const STANDARD_BERTHS = 7

// The race type whose ships carry no crew quarters, rank or maintenance line.
const SWARM = 2

// The components the command line names, in the order it names them, with the rank grade each asks of the commander.
const BRIDGE = 18
const COMMAND_MODULES = Object.freeze([
  { id: 65736, label: 'AUX', grade: 2 },
  { id: 65737, label: 'ENG', grade: 3 },
  { id: 65738, label: 'CIC', grade: 3 },
  { id: 65739, label: 'SCI', grade: 2 },
  { id: 225, label: 'FLG', grade: 3 },
  { id: 65740, label: 'PFC', grade: 2 },
  { id: 65902, label: 'DIP', grade: 3 },
])

// The main functions as the classed-as line names them.
export const MAIN_FUNCTIONS = Object.freeze({ 0: 'None', 1: 'Carrier', 2: 'Warship', 3: 'LightNaval', 5: 'Scout', 6: 'Grav Survey Ship', 7: 'Geo Survey Ship', 8: 'Freighter', 9: 'Colony Ship', 10: 'Troop Transport', 11: 'Stabilisation Ship', 12: 'Fuel Harvester', 13: 'Terraformer', 14: 'Orbital Miner', 15: 'Salvager', 16: 'Liner', 17: 'Supply Ship', 18: 'Maintenance Ship', 19: 'Tanker', 20: 'Orbital Habitat', 21: 'Worker', 22: 'Recreational Ship', 23: 'Space Station', 24: 'Intelligence Ship', 26: 'Diplomatic Ship', 27: 'Tug', 28: 'Ordnance Production' })

// The game's constants: tons per hull space, the sensor range multiplier, the signature of a size 6 missile, the EM signature of a shield point and the missile hit chance multiplier.
const TONS_PER_HS = 50
const SENSOR_RANGE = 250000
const MISSILE_SIGNATURE = 0.3
const SHIELD_EM = 30
const HIT_MULTIPLIER = 10

// What the text writes where the save lacks a figure the game would show.
export const UNKNOWN = 'unknown'

const NL = '\n'

// ---------- numbers as the game writes them ----------

// The digits of a number at the 15 significant digits a stored number holds, as an integer part and a fraction (both without sign).
const digitsOf = (value) => {
  const [mantissa, exponent] = Math.abs(value).toExponential(14).split('e')
  const digits = mantissa.replace('.', '')
  const point = Number(exponent) + 1

  if (point <= 0) {
    return { whole: '0', fraction: `${'0'.repeat(-point)}${digits}`.replace(/0+$/, '') }
  }

  if (point >= digits.length) {
    return { whole: `${digits}${'0'.repeat(point - digits.length)}`.replace(/^0+(?=\d)/, ''), fraction: '' }
  }

  return { whole: digits.slice(0, point).replace(/^0+(?=\d)/, ''), fraction: digits.slice(point).replace(/0+$/, '') }
}

// A string of digits plus one in its last place.
const increment = (digits) => {
  const list = digits.split('')
  let at = list.length - 1

  while (at >= 0) {
    if (list[at] === '9') {
      list[at] = '0'
      at -= 1
    } else {
      list[at] = String(Number(list[at]) + 1)

      return list.join('')
    }
  }

  return `1${list.join('')}`
}

// A number as the game's grouped formats write it (`#,0`, `#,0.#` to `#,0.####`): at most `decimals` decimals, a midpoint rounded away from zero, no trailing zeros, thousands set apart by commas.
export const grouped = (value, decimals = 0) => {
  if (!Number.isFinite(value)) {
    return UNKNOWN
  }

  const { whole, fraction } = digitsOf(value)
  let kept = fraction.slice(0, decimals)
  let integer = whole

  if (fraction.length > decimals && Number(fraction[decimals]) >= 5) {
    const raised = increment(`${integer}${kept.padEnd(decimals, '0')}`)

    integer = raised.slice(0, raised.length - decimals) || '0'
    kept = decimals ? raised.slice(raised.length - decimals) : ''
  }

  kept = kept.replace(/0+$/, '')

  const text = `${integer.replace(/\B(?=(\d{3})+(?!\d))/g, ',')}${kept ? `.${kept}` : ''}`

  return value < 0 && /[1-9]/.test(text) ? `-${text}` : text
}

// The decimals of a stored number as the game reads it: those of its shortest form at 15 significant digits.
const scaleOf = (value) => (Number.isFinite(value) ? digitsOf(value).fraction.length : 0)

// A decimal as the game holds it: its value and the decimals it is written with (NaN when unknown).
export const decimal = (value, scale = scaleOf(value)) => ({ value: Number.isFinite(value) ? Number(Number(value).toFixed(Math.min(scale, 20))) : NaN, scale })

// The product of two decimals, written with the decimals of both factors.
export const times = (a, b) => decimal(a.value * b.value, Math.min(a.scale + b.scale, 28))

// The sum of two decimals, written with the decimals of the longer one.
const plus = (a, b) => decimal(a.value + b.value, Math.max(a.scale, b.scale))

// A decimal rounded as the game rounds it itself: half to even, and never more decimals than it had.
export const rounded = (a, digits = 0) => decimal(roundHalfEven(a.value, digits), Math.min(a.scale, digits))

// A decimal as the game writes it without a format.
export const plain = (a) => {
  if (!Number.isFinite(a.value)) {
    return UNKNOWN
  }

  const text = a.value.toFixed(Math.min(a.scale, 20))

  return /^-0(\.0*)?$/.test(text) ? text.slice(1) : text
}

// A stored number written as the game writes it without a format.
const raw = (value) => plain(decimal(value))

// A whole number written as it is, or unknown.
const whole = (value) => (Number.isFinite(value) ? String(value) : UNKNOWN)

// The game's integer cast of a decimal: the fraction cut off.
const int = (value) => Math.trunc(Number(Number(value).toPrecision(15)))

// A quotient the game takes in decimals and then rounds half to even: written with the decimals the rounding keeps, fewer when the quotient is exact with fewer.
const roundedQuotient = (value, digits) => {
  const exact = [0, 1, 2, 3, 4].find((places) => places <= digits && Math.abs(value * 10 ** places - Math.round(value * 10 ** places)) < 1e-9)

  return plain(decimal(roundHalfEven(value, digits), exact === undefined ? digits : exact))
}

// Whether a figure that shows a line when above zero shows it: an unknown figure shows its line, written unknown.
const shows = (value) => Number.isNaN(value) || value > 0

// ---------- the cells of the save ----------

// The cells the summary being built found empty, by name; set while `classSummaryText` runs.
let gaps = null

// A stored figure the text prints or works from: NaN, and named in the summary's unknown list, when the save leaves the cell empty.
const col = (row, column) => {
  const value = row ? row[column] : undefined

  if (value === null || value === undefined || value === '' || !Number.isFinite(Number(value))) {
    if (gaps) {
      gaps.add(`${column} of ${row && (row.Name || row.ClassName) ? row.Name || row.ClassName : 'the race'}`)
    }

    return NaN
  }

  return Number(value)
}

// A stored flag: an empty cell is unset.
const flag = (value) => (value === null || value === undefined ? 0 : Number(value))

// ---------- one component's line ----------

// The ECCM and electronic hardening suffixes of a sensor or fire control line.
const electronics = (part) => `${shows(col(part, 'ECCM')) ? `   ECCM-${grouped(col(part, 'ECCM'))}` : ''}${!(col(part, 'ElectronicCTD') >= 100) ? `   EH-${whole(100 - col(part, 'ElectronicCTD'))}` : ''}`

// The range of a passive sensor against a signature of 1,000: the root the game takes as a decimal (15 significant digits) times the sensor range multiplier.
const detection = (strength) => Number(Math.sqrt(strength * 1000).toPrecision(15)) * SENSOR_RANGE

const reload = (rate, per) => grouped(Math.trunc(rate / per), 1)

// The line a component writes in the summary, for the types that write one; `count` is the number of the component in the class.
export const componentLine = (part, count, narrow) => {
  const name = `${part.Name} (${raw(count)})`
  const value = decimal(col(part, 'ComponentValue'))
  const n = decimal(count)
  const range = col(part, 'MaxSensorRange')
  const resolution = raw(col(part, 'Resolution'))

  switch (part.ComponentTypeID) {
    case TYPE.thermal:
    case TYPE.em: {
      const reach = detection(col(part, 'ComponentValue')) / 1000000

      return narrow ? `${name}     SEN ${plain(value)}     D1K  ${grouped(reach)}m km${NL}` : `${name}     Sensitivity ${plain(value)}     Detect 1000  ${grouped(reach, 1)}m km${NL}`
    }
    case TYPE.engine: {
      const power = times(value, n)
      const fuel = times(decimal(col(part, 'FuelEfficiency')), decimal(100))
      const signature = plain(times(decimal(col(part, 'StealthRating')), value))
      const exp = raw(col(part, 'ExplosionChance'))

      return narrow ? `${name}    PW ${plain(rounded(power))}    FE ${plain(rounded(fuel))}%    SIG ${signature}    EX ${exp}%${NL}` : `${name}    Power ${plain(rounded(power, 1))}    Fuel Use ${plain(rounded(fuel, 2))}%    Signature ${signature}    Exp ${exp}%${NL}`
    }
    case TYPE.shields: {
      const perSecond = grouped(col(part, 'ComponentValue') / col(part, 'RechargeRate') * count, 1)

      return narrow ? `${name}     Strength ${plain(value)}     Recharge ${raw(col(part, 'RechargeRate'))} (${perSecond} per sec)${NL}` : `${name}     Strength ${plain(value)}     Recharge ${raw(col(part, 'RechargeRate'))} seconds (${perSecond} per second)${NL}`
    }
    case TYPE.missileFireControl: {
      const reach = range <= 1000000 ? `${grouped(range / 1000, narrow ? 0 : 1)}k km` : `${grouped(range / 1000000, narrow ? 0 : 1)}m km`

      return `${name}     ${narrow ? '' : 'Range '}${reach}    RES ${resolution}${electronics(part)}${NL}`
    }
    case TYPE.elint: {
      const reach = Number(Math.sqrt(col(part, 'ComponentValue') * count * 1000).toPrecision(15)) * SENSOR_RANGE / 1000000

      return narrow ? `ELINT Module (${raw(count)})     SEN ${plain(times(value, n))}     D1K  ${grouped(reach)}m km${NL}` : `ELINT Module (${raw(count)})     Sensitivity ${plain(times(value, n))}     Detect 1000:  ${grouped(reach, 1)}m km${NL}`
    }
    case TYPE.decoyLauncher:
      return narrow ? `${name}     Size: ${plain(value)}    HR ${reload(col(part, 'RateOfFire'), 60)}m    MFR ${reload(col(part, 'RateOfFire'), 360)}h${NL}` : `${name}     Decoy Size: ${plain(value)}    Hangar Reload ${reload(col(part, 'RateOfFire'), 60)} minutes    MF Reload ${reload(col(part, 'RateOfFire'), 360)} hours${NL}`
    case TYPE.gravSurvey:
    case TYPE.geoSurvey:
      return `${name}   ${plain(times(value, n))} Survey Points Per Hour${NL}`
    case TYPE.jumpDrive:
      return narrow ? `${part.Name}     ${plain(times(value, decimal(50)))} tons    Distance ${whole(col(part, 'JumpDistance'))}k km     Sqn Size ${whole(col(part, 'JumpRating'))}${NL}` : `${part.Name}     Max Ship Size ${plain(times(value, decimal(50)))} tons    Distance ${whole(col(part, 'JumpDistance'))}k km     Squadron Size ${whole(col(part, 'JumpRating'))}${NL}`
    case TYPE.powerPlant: {
      const output = col(part, 'ComponentValue') * count

      return narrow ? `${name}     PW ${grouped(output)}    EX ${raw(col(part, 'ExplosionChance'))}%${NL}` : `${name}     Total Power Output ${grouped(output, 1)}    Exp ${raw(col(part, 'ExplosionChance'))}%${NL}`
    }
    case TYPE.launcher:
      if (flag(part.HangarReloadOnly)) {
        return narrow ? `${name}     Size: ${plain(value)}    HR ${reload(col(part, 'RateOfFire'), 60)}m    MFR ${reload(col(part, 'RateOfFire'), 360)}h${NL}` : `${name}     Missile Size: ${plain(value)}    Hangar Reload ${reload(col(part, 'RateOfFire'), 60)} minutes    MF Reload ${reload(col(part, 'RateOfFire'), 360)} hours${NL}`
      }

      return narrow ? `${name}     Size: ${plain(value)}    ROF ${whole(col(part, 'RateOfFire'))}${NL}` : `${name}     Missile Size: ${plain(value)}    ROF ${whole(col(part, 'RateOfFire'))}${NL}`
    case TYPE.activeSensor: {
      const digits = narrow ? 0 : 1
      const reach = range <= 1000000 ? `${grouped(range / 1000, digits)}k km` : `${grouped(range / 1000000, digits)}m km`
      const missile = (MISSILE_SIGNATURE ** 2) * range
      const mcr = col(part, 'Resolution') === 1 ? `MCR ${missile < 1000000 ? `${grouped(missile / 1000, digits)}k km` : `${grouped(missile / 1000000, digits)}m km`}    ` : ''

      return narrow ? `${name}     ${reach}    ${mcr}RES ${resolution}${electronics(part)}${NL}` : `${name}     GPS ${whole(Math.ceil(col(part, 'ComponentValue') * col(part, 'Resolution') - 1e-9))}     Range ${reach}    ${mcr}RES ${resolution}${electronics(part)}${NL}`
    }
    default:
      return ''
  }
}

// The line of a beam fire control.
export const fireControlLine = (part, count, narrow) => `${part.Name} (${raw(count)})     ${narrow ? '' : 'Range '}${grouped(col(part, 'ComponentValue'))} km   TS ${grouped(col(part, 'TrackingSpeed'))} km/s    ECCM-${grouped(col(part, 'ECCM'))}    ${NL}`

// The damage of a beam weapon at a range in km, by the game's rule.
export const damageAtRange = (part, range) => {
  const reach = col(part, 'MaxWeaponRange')

  if (reach <= 0) {
    if (col(part, 'RangeModifier') === 0) {
      return 1
    }

    return Math.trunc(col(part, 'DamageOutput') / Math.max(range / col(part, 'RangeModifier'), 1) + 1e-9)
  }

  return range > reach ? 0 : col(part, 'DamageOutput')
}

// The line of a beam weapon or CIWS: `fireControlRange` is the longest beam fire control range of the class (0 without one), `trackingSpeed` the speed the weapon tracks at (the race's best fire control speed or the class's own speed, the higher).
export const weaponLine = (part, count, fireControlRange, trackingSpeed, narrow) => {
  const power = col(part, 'PowerRequirement')
  const cycle = power === 0 ? 1 : power / col(part, 'RechargeRate')
  const rof = Math.ceil(cycle - 1e-9) * 5
  let reach = col(part, 'MaxWeaponRange') === 0 ? col(part, 'DamageOutput') * col(part, 'RangeModifier') : col(part, 'MaxWeaponRange')

  if (fireControlRange < reach) {
    reach = fireControlRange
  }

  const n = raw(count)
  const shots = whole(col(part, 'NumberOfShots'))
  const modifier = col(part, 'WeaponToHitModifier')
  const accuracy = modifier > 0 && modifier < 1 ? plain(times(decimal(modifier), decimal(100))) : null
  const pw = `${raw(power)}-${raw(col(part, 'RechargeRate'))}`
  const ts = trackingSpeed === null ? UNKNOWN : grouped(trackingSpeed)
  const tracking = col(part, 'TrackingSpeed')
  const ciws = part.ComponentTypeID === TYPE.ciws
  const tail = `ROF ${whole(rof)}       ${NL}`

  if (narrow) {
    if (tracking > 0) {
      return ciws ? `${part.Name} (${n}x${shots})    TS ${grouped(tracking)} km/s     ${tail}` : `${part.Name} (${n}x${shots})    ${grouped(reach)}km     TS ${whole(tracking)} km/s     PW ${pw}    ${tail}`
    }

    if (col(part, 'MaxWeaponRange') > 0) {
      return `${part.Name} (${n})    ${grouped(reach)}km     TS ${ts} km/s     PW ${pw}    ${tail}`
    }

    if (col(part, 'NumberOfShots') > 1) {
      const head = `${part.Name} (${n}x${shots})    ${grouped(reach)}km     TS ${ts} km/s     `

      if (power === 0) {
        return accuracy === null ? `${head}PW ${pw}     ${tail}` : `${head}AM ${accuracy}%     ${tail}`
      }

      return accuracy === null ? `${head}PW ${pw}     ${tail}` : `${head}PW ${pw}     AM ${accuracy}%     ${tail}`
    }

    return `${part.Name} (${n})    ${grouped(reach)}km     TS ${ts} km/s     PW ${pw}     ${tail}`
  }

  if (tracking > 0) {
    return ciws ? `${part.Name} (${n}x${shots})    Range 1000 km     TS ${grouped(tracking)} km/s     ${tail}` : `${part.Name} (${n}x${shots})    Range ${grouped(reach)}km     TS ${whole(tracking)} km/s     Power ${pw}    ${tail}`
  }

  if (col(part, 'MaxWeaponRange') > 0) {
    return `${part.Name} (${n})    Range ${grouped(reach)}km     TS ${ts} km/s     Power ${pw}    ${tail}`
  }

  if (col(part, 'NumberOfShots') > 1) {
    const head = `${part.Name} (${n}x${shots})    Range ${grouped(reach)}km     TS ${ts} km/s     `

    if (power === 0) {
      return accuracy === null ? `${head}Power ${pw}     ${tail}` : `${head}Accuracy Modifier ${accuracy}%     ${tail}`
    }

    return accuracy === null ? `${head}Power ${pw}     ${tail}` : `${head}Power ${pw}     Accuracy Modifier ${accuracy}%     ${tail}`
  }

  return `${part.Name} (${n})    Range ${grouped(reach)}km     TS ${ts} km/s     Power ${pw}     ${tail}`
}

// The line of an ordnance template: `missile.TotalRange` is its range in km including the later stages.
export const ordnanceLine = (missile, amount, narrow) => {
  const name = `${missile.Name} (${amount})`

  if (col(missile, 'GroundShots') > 0) {
    return narrow ? `${name}   AP ${raw(col(missile, 'GroundAP'))}     DMG ${raw(col(missile, 'GroundDamage'))}     SH ${raw(col(missile, 'GroundShots'))}${NL}` : `${name}    Armour Penetration ${raw(col(missile, 'GroundAP'))}     Damage ${raw(col(missile, 'GroundDamage'))}     Shots ${raw(col(missile, 'GroundShots'))}${NL}`
  }

  if (flag(missile.ShipDecoy) === 1) {
    return narrow ? `${name}   SIG ${raw(col(missile, 'WarheadStrength'))} tons    ECM-${whole(col(missile, 'MissileECM'))}    SIZ ${raw(col(missile, 'Size'))}${NL}` : `${name}    Signature ${raw(col(missile, 'WarheadStrength'))} tons    ECM-${whole(col(missile, 'MissileECM'))}    Size ${raw(col(missile, 'Size'))}${NL}`
  }

  const reach = missile.TotalRange === null ? UNKNOWN : grouped(missile.TotalRange / 1000000, 1)

  if (narrow) {
    return `${name}   ${grouped(col(missile, 'Speed'))} km/s   Range ${reach}m km   WH ${raw(col(missile, 'WarheadStrength'))}   Size ${raw(col(missile, 'Size'))}${NL}`
  }

  const guidance = Math.max(col(missile, 'ATG'), 1)
  const speedFor = (chance) => grouped(col(missile, 'Speed') * HIT_MULTIPLIER * guidance / chance)

  return `${name}    Speed ${grouped(col(missile, 'Speed'))} km/s    Range ${reach}m km    WH ${raw(col(missile, 'WarheadStrength'))}    Size ${raw(col(missile, 'Size'))}    TH: ${speedFor(100)} / ${speedFor(50)} / ${speedFor(25)}${NL}`
}

// ---------- the figures the game works out from the components ----------

// The maintenance life in years and the average repair cost per failure, by the game's rule: the failure chance of each year grows with the year, every failure costs the average cost of a component weighted by its share of the damage table (components that never fail left out), and the life ends when the supplies run out (0 when they last 200 years). The life is NaN when a figure it rests on is unknown.
export const maintenanceLife = (components, baseFailure, supplies) => {
  let previous = 0
  let weight = 0
  let cost = 0

  ;[...components].sort((a, b) => col(a, 'ChanceToHit') - col(b, 'ChanceToHit')).forEach((part) => {
    const share = col(part, 'ChanceToHit') - previous

    previous = col(part, 'ChanceToHit')

    if (!flag(part.NoMaintFailure)) {
      weight += share
      cost += col(part, 'Cost') * share
    }
  })

  const average = weight > 0 ? cost / weight : Number.isNaN(weight) ? NaN : 0
  let spent = 0

  if (![average, baseFailure, supplies].every(Number.isFinite)) {
    return { life: NaN, average }
  }

  for (let year = 1; year < 201; year++) {
    const failures = baseFailure * year / 100
    const repair = average * failures

    if (spent + repair > supplies) {
      return { life: (year - 1) + (supplies - spent) / repair, average }
    }

    spent += repair
  }

  return { life: 0, average }
}

// The life as the game writes it: rounded to two decimals (half to even), written with the decimals the rounding keeps.
const lifeText = (life) => (life === 0 ? '0' : roundedQuotient(life, 2))

// ---------- the whole summary ----------

const total = (part) => col(part, 'ComponentValue') * col(part, 'NumComponent')

// The text of the summary, naming in `missing` what it shows as unknown.
const summaryOf = (inputs, narrow, missing) => {
  const { shipClass, components, ordnance = [], smallCraft = [], groundForces = [], ranks = [], fireControlSpeed = null } = inputs
  const race = inputs.race || null

  if (race === null) {
    missing.add('the race row')
  }

  const size = col(shipClass, 'Size')
  const deployment = col(shipClass, 'PlannedDeployment')
  const swarm = flag(race && race.SpecialNPRID) === SWARM
  const bio = Boolean(flag(race && race.BioShips))
  const parts = components.map((part) => ({ ...part, NumComponent: col(part, 'NumComponent') }))
  const ids = parts.map((part) => part.ComponentID)
  const bridge = ids.includes(BRIDGE) || size > 22
  let grade = 1
  let commercial = !(deployment < 3) && !parts.some((part) => flag(part.MilitarySystem))
  const morale = parts.some((part) => flag(part.MilitarySystem) || part.ComponentTypeID === TYPE.gravSurvey || part.ComponentTypeID === TYPE.geoSurvey)
  const baseFailure = col(shipClass, 'BaseFailureChance')
  const supplies = col(shipClass, 'MaintSupplies')
  const f = { engine: '', survey: '', passive: '', elint: '', shields: '', jump: '', reactors: '', fireControls: '', weapons: '', launchers: '', active: '', misc: '', missileControls: '', ordnance: '', craft: '', msp: `MSP 0    AFR ${whole(int(size * 10))}%    IFR ${roundedQuotient(size * 10 / 72, 1)}%` }
  let enginePower = 0
  let fuelEfficiency = 0
  let thermal = decimal(0)
  let fuel = 0
  let bioEnergy = 0
  let cargo = 0
  let magazine = 0
  let decoys = 0
  let gravSurvey = 0
  let geoSurvey = decimal(0)
  let passive = 0
  let emSensor = 0
  let control = 0
  let shieldStrength = 0
  let shuttles = 0
  let colonists = 0
  let protection = 0
  let jumpRating = 0
  let jumpDistance = 0
  let commercialJump = false
  let fireControlRange = 0
  let damageControl = 0
  let stabilisation = 0
  let engineering = 0
  let harvesters = 0
  let repairBays = 0
  let terraformers = 0
  let tractor = false
  let miners = 0
  let salvagers = 0
  let salvageRate = 0
  let parasites = 0
  let sensorReduction = decimal(1)
  let maintenanceModules = 0
  let troopType = null
  let troops = 0
  let passengers = 0
  let recreation = false
  let refuelling = 0
  let transferRate = 0
  let hub = 0
  let elint = 0
  let ordnanceModules = 0
  const jammers = { sensor: 0, fireControl: 0, missile: 0 }

  const mspLine = () => `MSP ${grouped(supplies)}${commercial && engineering > 0 ? '' : `    AFR ${grouped(roundHalfEven(baseFailure))}%    IFR ${roundedQuotient(baseFailure / 72, 1)}%`}`

  parts.forEach((part) => {
    const count = part.NumComponent
    const all = total(part)

    switch (part.ComponentTypeID) {
      case TYPE.ordnanceFactory:
        ordnanceModules += int(count)
        break
      case TYPE.engine:
        enginePower += all
        thermal = times(decimal(enginePower), decimal(col(part, 'StealthRating')))
        fuelEfficiency = col(part, 'FuelEfficiency')
        f.engine = componentLine(part, count, narrow)
        break
      case TYPE.fuel:
        fuel += int(all)
        break
      case TYPE.bioEnergy:
        bioEnergy += int(all)
        break
      case TYPE.cargo:
        cargo += int(all)
        break
      case TYPE.magazine:
        magazine += all
        break
      case TYPE.gravSurvey:
        gravSurvey += int(all)
        grade = Math.max(grade, 2)
        f.survey += componentLine(part, count, narrow)
        break
      case TYPE.geoSurvey:
        geoSurvey = plus(geoSurvey, times(decimal(col(part, 'ComponentValue')), decimal(count)))
        grade = Math.max(grade, 2)
        f.survey += componentLine(part, count, narrow)
        break
      case TYPE.thermal:
      case TYPE.em:
        if (part.ComponentTypeID === TYPE.thermal) {
          passive = Math.max(passive, int(part.ComponentValue))
        } else {
          emSensor = Math.max(emSensor, int(part.ComponentValue))
        }

        if (col(part, 'Size') > 1) {
          commercial = false
        }

        f.passive += componentLine(part, count, narrow)
        break
      case TYPE.command:
        control += int(part.ComponentValue)
        break
      case TYPE.shields:
        shieldStrength = int(all)
        f.shields = componentLine(part, count, narrow)
        break
      case TYPE.shuttleBay:
        shuttles = int(all)
        break
      case TYPE.jumpDrive:
        grade = Math.max(grade, 2)
        jumpRating = col(part, 'JumpRating')
        jumpDistance = col(part, 'JumpDistance')
        commercialJump = commercialJump || flag(part.SpecialFunction) === COMMERCIAL_JUMP_DRIVE
        f.jump = componentLine(part, count, narrow)
        break
      case TYPE.colonists:
        colonists += int(all)
        break
      case TYPE.powerPlant:
        f.reactors += componentLine(part, count, narrow)
        break
      case TYPE.directFireControl:
        f.fireControls += fireControlLine(part, count, narrow)
        fireControlRange = Math.max(fireControlRange, int(part.ComponentValue))
        break
      case TYPE.electronicWarfare:
        if (part.TechTypeID === TECH.sensorJammer) {
          jammers.sensor = Math.max(jammers.sensor, int(part.ComponentValue))
        } else if (part.TechTypeID === TECH.fireControlJammer) {
          jammers.fireControl = Math.max(jammers.fireControl, int(part.ComponentValue))
        }

        if (part.TechTypeID === TECH.missileJammer) {
          jammers.missile = Math.max(jammers.missile, int(part.ComponentValue))
        }
        break
      case TYPE.launcher:
        magazine += all
        protection += col(part, 'Size') * count
        f.launchers += componentLine(part, count, narrow)
        break
      case TYPE.decoyLauncher:
        decoys += all
        f.launchers += componentLine(part, count, narrow)
        break
      case TYPE.activeSensor:
        if (col(part, 'Size') > 1) {
          commercial = false
        }

        f.active += componentLine(part, count, narrow)
        break
      case TYPE.missileFireControl:
        f.missileControls += componentLine(part, count, narrow)
        break
      case TYPE.damageControl:
      case TYPE.commercialDamageControl:
        damageControl += int(all)
        break
      case TYPE.stabilisation:
        stabilisation = int(part.ComponentValue)
        break
      case TYPE.engineering:
        engineering += all
        damageControl += int(all)
        f.msp = mspLine()
        break
      case TYPE.maintenanceStorage:
        f.msp = mspLine()
        break
      case TYPE.harvester:
        harvesters = int(count)
        break
      case TYPE.repairBay:
        repairBays += int(all)
        break
      case TYPE.terraformer:
        terraformers = int(count)
        break
      case TYPE.tractor:
        tractor = true
        break
      case TYPE.miner:
        miners = int(count)
        break
      case TYPE.salvager:
        salvagers = int(count)
        salvageRate = int(all)
        break
      case TYPE.hangar:
        parasites += all
        grade = Math.max(grade, 2)
        break
      case TYPE.commercialHangar:
        parasites += all
        break
      case TYPE.cloak:
        if (col(part, 'ComponentValue') >= size) {
          sensorReduction = decimal(col(part, 'CloakRating'))
        }
        break
      case TYPE.maintenanceModule:
        maintenanceModules = int(count)
        break
      case TYPE.troopTransport:
        if (troopType === null || troopType === part.TechTypeID) {
          troops += int(all)
          troopType = part.TechTypeID
        }
        break
      case TYPE.passengers:
        passengers += int(all)
        break
      case TYPE.recreation:
        recreation = true
        break
      case TYPE.refuelling:
        refuelling = int(all)
        break
      case TYPE.ordnanceTransfer:
        transferRate = int(part.ComponentValue)
        break
      case TYPE.ordnanceHub:
        hub = Math.min(int(count), 1)
        break
      case TYPE.elint:
        elint = int(all)
        f.elint += componentLine(part, count, narrow)
        break
      case TYPE.miscellaneous:
        f.misc += count > 1 ? `${raw(count)}x ${part.Name}    ` : `${part.Name}    `
        break
      default:
        if (BEAM_TYPES.has(part.ComponentTypeID)) {
          protection += col(part, 'Size') * count
        }
    }
  })

  if (commercial && engineering < 1) {
    commercial = false
  }

  // The figures of the other rules: speed, hit points, flight crew berths, the highest component cost and the maintenance life.
  const maxSpeed = Number.isNaN(enginePower) ? NaN : enginePower > 0 ? Math.min(int(enginePower / size * 1000), 270000) : 1
  const htk = parts.reduce((sum, part) => sum + int(col(part, 'HTK') * part.NumComponent), 0)
  const berths = int(parts.filter((part) => part.ComponentTypeID === TYPE.hangar || part.ComponentTypeID === TYPE.commercialHangar).reduce((sum, part) => sum + total(part), 0))
  const highestCost = parts.filter((part) => part.ComponentTypeID !== TYPE.armour).reduce((most, part) => Math.max(most, col(part, 'Cost')), 0)
  const militaryMaintenance = !(!(deployment < 3) && !parts.some((part) => flag(part.MilitarySystem)) && !parts.some((part) => (part.ComponentTypeID === TYPE.thermal || part.ComponentTypeID === TYPE.em || part.ComponentTypeID === TYPE.activeSensor) && col(part, 'Size') > 1))
  const upkeep = militaryMaintenance ? maintenanceLife(parts, baseFailure, supplies) : { life: 0, average: 0 }
  const crossSection = Math.max(size * sensorReduction.value, MISSILE_SIGNATURE)

  // The beam weapons, from the most damage at 1,000 km to the least (equal ones in the order of the class).
  let trackingSpeed = fireControlSpeed

  if (trackingSpeed === null) {
    if (parts.some((part) => flag(part.BeamWeapon) || part.ComponentTypeID === TYPE.ciws)) {
      missing.add('the race\'s fire control speed technology')
    }
  } else if (maxSpeed > trackingSpeed) {
    trackingSpeed = maxSpeed
  }

  parts.filter((part) => flag(part.BeamWeapon) || part.ComponentTypeID === TYPE.ciws).map((part, at) => ({ part, at, damage: damageAtRange(part, 1000) })).sort((a, b) => b.damage - a.damage || a.at - b.at).forEach(({ part }) => {
    f.weapons += weaponLine(part, part.NumComponent, fireControlRange, trackingSpeed, narrow)
  })

  ordnance.forEach((template) => {
    f.ordnance += ordnanceLine(template, whole(col(template, 'Amount')), narrow)

    if (template.TotalRange === null && col(template, 'GroundShots') <= 0 && flag(template.ShipDecoy) !== 1) {
      missing.add(`the later stages of ${template.Name}`)
    }
  })

  smallCraft.forEach((craft) => {
    f.craft += `${whole(col(craft, 'Number'))}x ${craft.ClassName} ${craft.HullDescription}   Speed: ${whole(col(craft, 'MaxSpeed'))} km/s    Size: ${grouped(col(craft, 'Size'), 2)}${NL}`
  })

  const strikeGroup = f.craft !== ''
  const ground = [...groundForces].sort((a, b) => String(a.Name).localeCompare(String(b.Name), 'en'))

  ground.forEach((formation) => {
    f.craft += `${whole(col(formation, 'Number'))}x ${formation.Name}${NL}`
  })

  // The deployment line.
  let deploymentLine = ''

  if (bio) {
    deploymentLine = 'Biological Organism - No Crew, Maintenance or Fuel Required    '
  } else {
    deploymentLine = Number.isNaN(deployment) || deployment >= 1 ? `${narrow ? 'Deployment: ' : 'Intended Deployment Time: '}${raw(deployment)} months    ` : `${narrow ? 'Deployment: ' : 'Intended Deployment Time: '}${grouped(deployment * 30, 1)} days    `

    if (shows(berths)) {
      deploymentLine += `${narrow ? 'FCB ' : 'Flight Crew Berths '}${grouped(berths)}    `
    }

    if (!(col(shipClass, 'CrewDesignEfficiency') >= 1)) {
      deploymentLine += `CDE ${grouped((1 - col(shipClass, 'CrewDesignEfficiency')) * 100)}%    `
    }

    if (morale && !swarm) {
      deploymentLine += narrow ? 'Morale Check    ' : 'Morale Check Required    '
    }
  }

  // The command line and the rank of the commander.
  if (size <= 20 && control === 0) {
    control = 1
  }

  let command = `Control Rating ${whole(control)}   `

  if (bridge) {
    command += 'BRG   '
  }

  if (protection > 0) {
    grade = 2
  }

  if (size <= 20) {
    grade = 1
  }

  COMMAND_MODULES.forEach((module) => {
    if (ids.includes(module.id)) {
      command += `${module.label}   `
      grade = Math.max(grade, module.grade)
    }
  })

  const senior = col(shipClass, 'SeniorCO')

  if (senior === 1) {
    grade += 1
  }

  // The grade rests on the size, the PPV and the senior commander flag: an unknown one leaves the rank unknown.
  const rank = [size, protection, senior].some(Number.isNaN) ? undefined : ranks[grade - 1]

  if (rank === undefined && !swarm && ![size, protection, senior].some(Number.isNaN)) {
    missing.add(`the naval rank of grade ${grade}`)
  }

  command = `${rank === undefined ? UNKNOWN : rank}    ${command}`

  // The capacities line.
  let capacities = ''

  if (shows(parasites)) {
    capacities += `Hangar Deck Capacity ${grouped(parasites * TONS_PER_HS)} tons     `
  }

  if (shows(troops)) {
    capacities += `Troop Capacity ${grouped(troops)} tons     `
  }

  if (troopType === TECH.dropBay) {
    capacities += 'Drop Capable    '
  }

  if (troopType === TECH.boardingBay) {
    capacities += 'Boarding Capable    '
  }

  if (shows(magazine) || shows(decoys)) {
    capacities += `Magazine ${grouped(magazine, 2)} / ${grouped(decoys, 2)}    `
  }

  if (shows(cargo)) {
    capacities += `Cargo ${grouped(cargo)}    `
  }

  if (shows(colonists)) {
    const berthsOf = parts.filter((part) => part.ComponentTypeID === TYPE.colonists && flag(part.SpecialFunction) === STANDARD_BERTHS).reduce((sum, part) => sum + total(part), 0)

    if (berthsOf === 0) {
      capacities += `Cryogenic Berths ${grouped(colonists)}    `
    } else if (berthsOf === colonists) {
      capacities += `Colonist Berths ${grouped(colonists)}    `
    } else {
      capacities += `Colonist Berths ${grouped(berthsOf)}    Cryogenic Berths ${grouped(colonists - berthsOf)}    `
    }
  }

  if (shows(passengers)) {
    capacities += `Passengers ${whole(passengers)}    `
  }

  if (shows(shuttles)) {
    capacities += `Cargo Shuttle Multiplier ${grouped(shuttles * col(race, 'CargoShuttleLoadModifier'), 2)}    `
  }

  if (tractor) {
    capacities += 'Tractor Beam     '
  }

  if (capacities !== '') {
    capacities += NL
  }

  // The head: name, size, crew, cost and signatures; then speed, armour, shields and damage control.
  const prototype = parts.some((part) => flag(part.Prototype) !== 0) ? ' (P)' : ''
  const hull = shipClass.HullDescription === null || shipClass.HullDescription === undefined ? null : shipClass
  const tons = grouped(Math.ceil(size * TONS_PER_HS - 1e-9))
  const crew = bio ? 0 : col(shipClass, 'Crew')
  const em = grouped(shieldStrength * SHIELD_EM)

  if (hull === null) {
    missing.add('the hull type')
  }

  const title = narrow ? `${hull === null ? UNKNOWN : hull.HullAbbr} ${shipClass.ClassName}${prototype}` : `${shipClass.ClassName} class ${hull === null ? UNKNOWN : hull.HullDescription}${prototype}`
  let text = narrow ? `${title}     ${tons} tons      ${grouped(crew)} CR     ${grouped(col(shipClass, 'Cost'))} BP     SIG ${grouped(crossSection)} / ${grouped(thermal.value)} / ${em}${NL}` : `${title}      ${tons} tons       ${grouped(crew)} Crew       ${grouped(col(shipClass, 'Cost'), 1)} BP       TCS ${grouped(crossSection)}    TH ${grouped(thermal.value)}    EM ${em}${NL}`

  text += `${whole(maxSpeed)} km/s`

  if (shows(jumpRating)) {
    text += `    JR ${whole(jumpRating)}-${whole(jumpDistance)}`
  }

  if (commercialJump) {
    text += '(C)'
  }

  const shield = parts.find((part) => part.ComponentTypeID === TYPE.shields)
  const recharge = shield ? raw(col(shield, 'RechargeRate')) : '0'
  const instant = Math.min(Math.floor(damageControl * (200 / size) + 1e-9), 50)
  const noArmour = flag(shipClass.NoArmour) === 1

  if (elint > emSensor) {
    emSensor = elint
  }

  if (narrow) {
    text += noArmour ? `      No Armour       SH ${whole(shieldStrength)}-${recharge}` : `      AR ${whole(col(shipClass, 'ArmourThickness'))}-${whole(col(shipClass, 'ArmourWidth'))}       SH ${whole(shieldStrength)}-${recharge}`
    text += `      DCR ${whole(damageControl)}-${whole(instant)}      PPV ${grouped(protection)}`
  } else {
    text += noArmour ? `      No Armour       Shields ${whole(shieldStrength)}-${recharge}     ` : `      Armour ${whole(col(shipClass, 'ArmourThickness'))}-${whole(col(shipClass, 'ArmourWidth'))}       Shields ${whole(shieldStrength)}-${recharge}       `
    text += `HTK ${whole(htk)}      Sensors ${whole(passive)}/${whole(emSensor)}/${whole(gravSurvey)}/${plain(geoSurvey)}`
    text += `      DCR ${whole(damageControl)}-${whole(instant)}      PPV ${grouped(protection, 2)}`
  }

  text += NL

  if (!swarm) {
    if (!commercial) {
      const yearly = baseFailure / 100 * upkeep.average
      const repairs = narrow ? '' : `    1YR ${grouped(yearly)}    5YR ${grouped(yearly * 15)}`

      text += `Maint Life ${lifeText(upkeep.life)} Years     ${f.msp}${repairs}    Max Repair ${grouped(highestCost, 1)} MSP${NL}`
    } else {
      text += `${f.msp}    Max Repair ${grouped(highestCost, 1)} MSP${NL}`
    }
  }

  text += capacities

  if (!swarm) {
    text += `${command}${NL}`
  }

  text += `${deploymentLine}${NL}`

  // The lines of the special modules.
  if (shows(stabilisation)) {
    text += `Jump Point Stabilisation: ${whole(stabilisation)} days${NL}`
  }

  if (shows(repairBays)) {
    text += `Repair Capacity: ${whole(repairBays)} tons${NL}`
  }

  if (recreation) {
    text += `Recreational Facilities${NL}`
  }

  if (shows(harvesters)) {
    text += `Fuel Harvester: ${whole(harvesters)} modules producing ${grouped(col(race, 'FuelProduction') * harvesters)} litres per annum${NL}`
  }

  if (shows(terraformers)) {
    text += `Terraformer: ${whole(terraformers)} modules producing ${grouped(col(race, 'TerraformingRate') * terraformers, 4)} atm per annum${NL}`
  }

  if (shows(miners)) {
    text += `Orbital Miner: ${whole(miners)} modules producing ${grouped(col(race, 'MineProduction') * miners)} tons per mineral per annum${NL}`
  }

  if (shows(ordnanceModules)) {
    text += `Ordnance Production: ${whole(ordnanceModules)} modules producing ${grouped(col(race, 'OrdnanceProduction') * ordnanceModules)} build points per annum${NL}`
  }

  if (shows(maintenanceModules)) {
    text += `Maintenance Modules: ${whole(maintenanceModules)} module(s) capable of supporting ships of ${grouped(col(race, 'MaintenanceCapacity') * maintenanceModules)} tons${NL}`
  }

  if (shows(salvagers)) {
    text += `Salvager: ${whole(salvagers)} module(s) capable of salvaging ${whole(salvageRate)} tons per day${NL}`
  }

  if (hub > 0) {
    text += `Ordnance Transfer Hub - Capable of transferring ordnance to multiple ships simultaneously${NL}`
  }

  if (shows(bioEnergy)) {
    text += `Bio-Energy Capacity ${grouped(bioEnergy)} Bio-Joules${NL}`
  }

  if (f.misc !== '') {
    text += `${f.misc}${NL}`
  }

  text += NL

  // Propulsion, fuel and shields.
  text += f.jump
  text += f.engine

  if (shows(fuel)) {
    if (!(enginePower > 0) && !Number.isNaN(enginePower)) {
      text += `Fuel Capacity ${grouped(fuel)} Litres    Range N/A${NL}`
    } else {
      const hours = fuel / (enginePower * fuelEfficiency)
      const reach = hours * (maxSpeed * 3600) / 1000000000
      const days = Math.trunc(hours / 24 + 1e-12)

      text += days >= 3 ? `Fuel Capacity ${grouped(fuel)} Litres    Range ${grouped(reach, 1)} billion km (${days} days at full power)${NL}` : `Fuel Capacity ${grouped(fuel)} Litres    Range ${grouped(reach, 2)} billion km (${whole(Math.trunc(hours + 1e-12))} hours at full power)${NL}`
    }
  }

  if (refuelling > 0 && refuelling < 20000 && size > 20) {
    refuelling = 0
  }

  if (Number.isNaN(refuelling) || refuelling > 1000) {
    text += `Refuelling Capability: ${grouped(refuelling)} litres per hour${shows(fuel) ? `     Complete Refuel ${grouped(Math.trunc(fuel / refuelling), 1)} hours` : ''}${NL}`
  }

  text += f.shields
  text += NL

  // Weapons, fire controls, reactors, launchers and ordnance.
  text += f.weapons
  text += f.fireControls
  text += f.reactors

  if (f.fireControls !== '') {
    text += NL
  }

  text += f.launchers
  text += f.missileControls
  text += f.ordnance

  if (Number.isNaN(transferRate) || transferRate > 10) {
    text += `Ordnance Transfer Rate: ${grouped(transferRate)} MSP per hour${shows(magazine) ? `     Complete Transfer ${grouped(magazine / transferRate, 1)} hours` : ''}${NL}`
  }

  if (f.ordnance !== '' || f.launchers !== '' || f.missileControls !== '') {
    text += NL
  }

  // Sensors.
  text += f.active
  text += f.passive
  text += f.survey
  text += f.elint

  if (Number.isNaN(sensorReduction.value) || sensorReduction.value < 1) {
    text += `Cloaking Device: Class cross-section reduced to ${plain(times(sensorReduction, decimal(100)))}% of normal${NL}`
  }

  if (f.passive !== '' || f.active !== '' || f.survey !== '' || f.elint !== '') {
    text += NL
  }

  const jamming = `${shows(jammers.sensor) ? `Sensor ${whole(jammers.sensor)}    ` : ''}${shows(jammers.fireControl) ? `Fire Control ${whole(jammers.fireControl)}    ` : ''}${shows(jammers.missile) ? `Missile ${whole(jammers.missile)}    ` : ''}`

  if (jamming !== '') {
    text += `Electronic Warfare Jammers:   ${jamming}${NL}`
  }

  // Strike group and ground forces.
  if (strikeGroup || ground.length) {
    text += `${NL}${strikeGroup && ground.length ? 'Strike Group / Ground Forces' : strikeGroup ? 'Strike Group' : 'Ground Forces'}${NL}${f.craft}${NL}`
  }

  // The footnote and the classed-as lines, in the wide form only.
  if (!narrow) {
    if (f.ordnance !== '') {
      text += `${NL}Missile to hit values are target speeds in km/s for 100% / 50% / 25% chance to hit`
    }

    let classed = ''

    if (!commercial) {
      classed = size <= 20 ? `This design is classed as a Light Naval Unit for production, combat and planetary interaction${NL}` : `This design is classed as a Military Vessel for maintenance purposes${NL}`
    } else {
      classed = `This design is classed as a Commercial Vessel for maintenance purposes${NL}`

      if (noArmour) {
        classed += `This design is classed as a Space Station for construction purposes${NL}`
      }
    }

    const role = MAIN_FUNCTIONS[col(shipClass, 'MainFunction')]

    if (role === undefined && Number.isFinite(col(shipClass, 'MainFunction'))) {
      missing.add('the name of the main function')
    }

    text += `${NL}${classed}This design is classed as a ${role === undefined ? UNKNOWN : role} for auto-assignment purposes${NL}`
  }

  return text
}

// The class summary text of `inputs` (what `loadClassSummaryInputs` reads) in the wide form, or the narrow form when `narrow`. Returns { text, unknown }: `unknown` names what the text shows as unknown because the save lacks it (an empty cell, a missing row).
export const classSummaryText = (inputs, { narrow = false } = {}) => {
  const missing = new Set()

  gaps = missing

  try {
    return { text: summaryOf(inputs, narrow, missing), unknown: [...missing] }
  } finally {
    gaps = null
  }
}

// ---------- the reads ----------

const CLASS_COLUMNS = ['ShipClassID', 'ClassName', 'Size', 'Cost', 'Crew', 'ArmourThickness', 'ArmourWidth', 'NoArmour', 'BaseFailureChance', 'MaintSupplies', 'PlannedDeployment', 'CrewDesignEfficiency', 'SeniorCO', 'MainFunction', 'Obsolete'].map((column) => `FCT_ShipClass.${column}`).join(', ')

const COMPONENT_COLUMNS = ['Name', 'ComponentTypeID', 'ComponentValue', 'Size', 'Cost', 'HTK', 'MilitarySystem', 'BeamWeapon', 'NoMaintFailure', 'Prototype', 'SpecialFunction', 'PowerRequirement', 'RechargeRate', 'TrackingSpeed', 'DamageOutput', 'NumberOfShots', 'RangeModifier', 'MaxWeaponRange', 'WeaponToHitModifier', 'RateOfFire', 'HangarReloadOnly', 'MaxSensorRange', 'Resolution', 'ECCM', 'ElectronicCTD', 'ExplosionChance', 'StealthRating', 'FuelEfficiency', 'CloakRating', 'JumpDistance', 'JumpRating'].map((column) => `FCT_ShipDesignComponents.${column}`).join(', ')

// The range of each missile of the game including its later stages, as the game works it out when it loads: missiles in the order of their ID, each adding the range its next stage has at that point.
const totalRanges = (missiles) => {
  const byId = new Map(missiles.map((missile) => [missile.MissileID, { ...missile, total: col(missile, 'MaxRange') }]))

  byId.forEach((missile) => {
    const next = byId.get(missile.SecondStageID)

    if (flag(missile.SecondStageID) > 0 && next) {
      missile.total = col(missile, 'MaxRange') + next.total
    }
  })

  return byId
}

// Everything the summary of one class reads: the class with its hull, its components in the order the save stores them, its ordnance, small craft and ground force templates, the race's rates, naval ranks (from the lowest grade up) and best fire control speed. Null when the class is not the race's.
export const loadClassSummaryInputs = async (database, GameID, RaceID, ShipClassID) => {
  const replacements = { GameID, RaceID, ShipClassID }
  const [classes] = await database.query(`select ${CLASS_COLUMNS}, FCT_HullDescription.Description as HullDescription, FCT_HullDescription.HullAbbr from FCT_ShipClass left join FCT_HullDescription on FCT_HullDescription.HullDescriptionID = FCT_ShipClass.HullDescriptionID where FCT_ShipClass.GameID = :GameID and FCT_ShipClass.RaceID = :RaceID and FCT_ShipClass.ShipClassID = :ShipClassID`, { replacements })

  if (!classes.length) {
    return null
  }

  const [components] = await database.query(`select FCT_ClassComponent.ComponentID, FCT_ClassComponent.NumComponent, FCT_ClassComponent.ChanceToHit, ${COMPONENT_COLUMNS}, FCT_TechSystem.TechTypeID from FCT_ClassComponent inner join FCT_ShipDesignComponents on FCT_ShipDesignComponents.SDComponentID = FCT_ClassComponent.ComponentID left join FCT_TechSystem on FCT_TechSystem.TechSystemID = FCT_ClassComponent.ComponentID where FCT_ClassComponent.GameID = :GameID and FCT_ClassComponent.ClassID = :ShipClassID order by FCT_ClassComponent.rowid`, { replacements })
  const [templates] = await database.query('select FCT_ClassOrdnanceTemplate.MissileID, FCT_ClassOrdnanceTemplate.Amount, FCT_MissileType.Name, FCT_MissileType.Speed, FCT_MissileType.WarheadStrength, FCT_MissileType.Size, FCT_MissileType.ShipDecoy, FCT_MissileType.MissileECM, FCT_MissileType.GroundShots, FCT_MissileType.GroundAP, FCT_MissileType.GroundDamage, FCT_MissileType.ATG from FCT_ClassOrdnanceTemplate inner join FCT_MissileType on FCT_MissileType.MissileID = FCT_ClassOrdnanceTemplate.MissileID where FCT_ClassOrdnanceTemplate.GameID = :GameID and FCT_ClassOrdnanceTemplate.ShipClassID = :ShipClassID order by FCT_ClassOrdnanceTemplate.rowid', { replacements })
  const [missiles] = templates.length ? await database.query('select FCT_MissileType.MissileID, FCT_MissileType.MaxRange, FCT_MissileType.SecondStageID from FCT_MissileType where FCT_MissileType.GameID = :GameID order by FCT_MissileType.MissileID', { replacements }) : [[]]
  const [craft] = await database.query('select FCT_ClassSC.Number, FCT_ShipClass.ClassName, FCT_ShipClass.MaxSpeed, FCT_ShipClass.Size, FCT_HullDescription.Description as HullDescription from FCT_ClassSC inner join FCT_ShipClass on FCT_ShipClass.ShipClassID = FCT_ClassSC.FighterClassID left join FCT_HullDescription on FCT_HullDescription.HullDescriptionID = FCT_ShipClass.HullDescriptionID where FCT_ClassSC.GameID = :GameID and FCT_ClassSC.ShipClassID = :ShipClassID order by FCT_ClassSC.rowid', { replacements })
  const [ground] = await database.query('select FCT_ClassGroundTemplates.Number, FCT_GroundUnitFormationTemplate.Name from FCT_ClassGroundTemplates inner join FCT_GroundUnitFormationTemplate on FCT_GroundUnitFormationTemplate.TemplateID = FCT_ClassGroundTemplates.TemplateID where FCT_ClassGroundTemplates.GameID = :GameID and FCT_ClassGroundTemplates.ShipClassID = :ShipClassID order by FCT_ClassGroundTemplates.rowid', { replacements })
  const [races] = await database.query('select FCT_Race.SpecialNPRID, FCT_Race.BioShips, FCT_Race.CargoShuttleLoadModifier, FCT_Race.FuelProduction, FCT_Race.TerraformingRate, FCT_Race.MineProduction, FCT_Race.OrdnanceProduction, FCT_Race.MaintenanceCapacity from FCT_Race where FCT_Race.GameID = :GameID and FCT_Race.RaceID = :RaceID', { replacements })
  const [ranks] = await database.query('select FCT_Ranks.RankName from FCT_Ranks where FCT_Ranks.GameID = :GameID and FCT_Ranks.RaceID = :RaceID and FCT_Ranks.RankType = 0 order by FCT_Ranks.Priority desc', { replacements })
  const [speeds] = await database.query(`select FCT_TechSystem.AdditionalInfo from FCT_TechSystem inner join FCT_RaceTech on FCT_RaceTech.TechID = FCT_TechSystem.TechSystemID and FCT_RaceTech.GameID = :GameID and FCT_RaceTech.RaceID = :RaceID where FCT_TechSystem.TechTypeID = ${TECH.fireControlSpeed} order by FCT_TechSystem.DevelopCost desc limit 1`, { replacements })
  const ranges = totalRanges(missiles)

  return {
    shipClass: classes[0],
    components,
    ordnance: templates.map((template) => ({ ...template, TotalRange: ranges.has(template.MissileID) ? ranges.get(template.MissileID).total : null })),
    smallCraft: craft,
    groundForces: ground,
    race: races[0] || null,
    ranks: ranks.map((rank) => rank.RankName),
    fireControlSpeed: speeds.length ? int(speeds[0].AdditionalInfo) : null,
  }
}
