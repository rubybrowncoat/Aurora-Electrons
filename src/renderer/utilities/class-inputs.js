// One input per side of a combat scenario. Only the own-class path can read a fit. The observed path has no component resolver, even for weapons with a known ID.
import { loadClassDesigns, quantityOf } from './design-data'
import { loadObservedClasses } from './intelligence'
import { beginRead, isCurrentRead } from './planner-links'
import { STATUS } from './provenance'

const WEAPONS = new Set(['laser', 'missileLauncher', 'particleBeam', 'mesonCannon', 'railgun', 'plasmaCarronade', 'highPowerMicrowave', 'gaussCannon', 'ciws', 'decoyMissileLauncher'])
const positive = (value) => (Number.isFinite(value) && value > 0 ? value : null)

// FirstDetected dates the class record, not an individual measurement. LastFired belongs only to its weapon. Neither is the date of the last ship contact. An assumption keeps the date of its source, if any.
const field = ({ GameID, RaceID, timeSource = null, observedAt = null }, origin, value) => {
  const missing = value === null || value === undefined || value === ''

  return Object.freeze({ value: missing ? null : value, origin: missing ? 'unknown' : origin, status: missing ? STATUS.UNAVAILABLE : origin === 'assumed' ? STATUS.ASSUMED : STATUS.CONFIRMED, GameID, RaceID, timeSource, observedAt })
}

const fields = (context, origin, values) => Object.freeze(Object.fromEntries(Object.entries(values).map(([name, value]) => [name, field(context, origin, value)])))

const weapon = (context, origin, { id, name, type, count, rangeKm, intervalSeconds, powerDemand, rechargeRate, damage }) => fields(context, origin, { id, name, type, count, rangeKm, intervalSeconds, powerDemand, rechargeRate, damage })

const ownClass = (scope, row) => {
  const weapons = []
  let missingComponents = 0

  for (const { component, count } of row.entries) {
    if (!component) {
      missingComponents++
    } else if (WEAPONS.has(component.type.key)) {
      weapons.push(weapon(scope, 'own', { id: component.id, name: component.name, type: component.type.key, count, powerDemand: quantityOf(component, 'powerDemand').value, rechargeRate: quantityOf(component, 'rechargeRate').value }))
    }
  }

  return Object.freeze({
    origin: 'own',
    fields: fields(scope, 'own', { id: row.id, name: row.name, sizeHS: row.sizeHS, armourWidth: row.armourWidth, armourThickness: row.armourThickness, noArmour: row.noArmour, missingComponents }),
    weapons: Object.freeze(weapons),
  })
}

// Positive maxima are observations, not rated performance. No weapons seen does not mean unarmed. Armour strength never supplies either dimension of the grid.
const observedClass = (scope, row) => {
  const context = { ...scope, timeSource: 'FirstDetected', observedAt: row.FirstDetected }
  const weapons = row.weapons.map((item) => weapon({ ...scope, timeSource: 'LastFired', observedAt: item.LastFired }, 'observed', { id: item.WeaponID, count: positive(item.Amount), rangeKm: positive(item.Range), intervalSeconds: positive(item.ROF) }))

  return Object.freeze({
    origin: 'observed',
    fields: fields(context, 'observed', {
      id: row.AlienClassID,
      alienRaceId: row.AlienRaceID,
      name: row.ClassName,
      sizeHS: positive(row.TCS),
      maxSpeed: positive(row.MaxSpeed),
      engineType: positive(row.EngineType),
      role: positive(row.AlienClassRole),
      armourStrength: positive(row.ArmourStrength),
      shieldStrength: positive(row.ShieldStrength),
      shipCount: row.ShipCount,
      diplomaticShip: row.DiplomaticShip,
      observedMissileDefence: row.ObservedMissileDefence,
      armourWidth: null,
      armourThickness: null,
    }),
    weapons: Object.freeze(weapons),
  })
}

const ARMOUR_INPUTS = ['armourWidth', 'armourThickness']
const WEAPON_INPUTS = ['name', 'type', 'count', 'rangeKm', 'intervalSeconds', 'powerDemand', 'rechargeRate', 'damage']

const override = (source, changes, allowed) => {
  const result = { ...source }

  for (const [name, value] of Object.entries(changes)) {
    const text = name === 'name' || name === 'type'
    const integer = name === 'count' || ARMOUR_INPUTS.includes(name)
    const valid = text ? typeof value === 'string' && value.trim() : Number.isFinite(value) && value >= 0 && (!integer || Number.isSafeInteger(value)) && (name !== 'armourWidth' || value > 0)

    if (!allowed.includes(name) || (value !== null && !valid)) {
      throw new TypeError(`Invalid class assumption: ${name}`)
    }

    result[name] = field(source[name], 'assumed', value)
  }

  return Object.freeze(result)
}

// A null edit clears a value to unknown. An index equal to the weapon count adds a manual weapon, including when none was observed.
const assumeArmour = (input, changes) => Object.freeze({ ...input, fields: override(input.fields, changes, ARMOUR_INPUTS) })

const assumeWeapon = (input, index, changes) => {
  if (!Number.isInteger(index) || index < 0 || index > input.weapons.length) {
    throw new RangeError('No such weapon in the class input')
  }

  const weapons = input.weapons.slice()
  const { GameID, RaceID } = input.fields.id
  const source = weapons[index] || weapon({ GameID, RaceID }, 'assumed', {})

  weapons[index] = override(source, changes, WEAPON_INPUTS)
  return Object.freeze({ ...input, weapons: Object.freeze(weapons) })
}

// A detached, editable snapshot. IDs are historical assumptions, not links. Nothing is written to the campaign or carried forward automatically.
const manualFields = (source) => Object.freeze(Object.fromEntries(Object.entries(source).map(([name, cell]) => [name, field(cell, 'assumed', cell.value)])))

const manualInput = ({ fields, weapons }) => Object.freeze({
  origin: 'assumed',
  fields,
  weapons,
  assumeArmour: (changes) => manualInput(assumeArmour({ fields, weapons }, changes)),
  assumeWeapon: (index, changes) => manualInput(assumeWeapon({ fields, weapons }, index, changes)),
})

const retainClassInput = (input) => manualInput({ fields: manualFields(input.fields), weapons: Object.freeze(input.weapons.map(manualFields)) })

// The owner supplies live database, GameID and RaceID getters and increments scopeGeneration on each switch, including a return to the same race. A new selection supersedes pending reads on this side only.
export const createClassInput = (owner) => {
  if (!Number.isSafeInteger(owner.scopeGeneration)) {
    throw new TypeError('Class inputs require a live scope generation')
  }

  const side = Symbol('class input')
  let stamp = null
  let input = null

  const clear = () => {
    stamp = null
    input = null
  }

  const active = (read) => stamp === read && owner.scopeGeneration === read.scopeGeneration && isCurrentRead(owner, read)

  // A previously returned view expires too. Only retain() detaches a copy from its original scope.
  const view = (source, read) => Object.freeze({
    get origin() { return active(read) ? source.origin : null },
    get fields() { return active(read) ? source.fields : null },
    get weapons() { return active(read) ? source.weapons : null },
  })

  const current = () => {
    if (stamp && !active(stamp)) {
      clear()
    }

    return input
  }

  const edit = (apply, ...args) => {
    if (!current()) {
      return null
    }

    input = view(apply(input, ...args), stamp)
    return input
  }

  const load = async (id, reader, key, project) => {
    clear()
    const read = { ...beginRead(owner, side), scopeGeneration: owner.scopeGeneration }
    const scope = { GameID: read.game, RaceID: read.race }

    if (!read.database || !Number.isSafeInteger(read.scopeGeneration) || !Number.isInteger(read.game) || !Number.isInteger(read.race) || !Number.isInteger(id)) {
      return null
    }

    stamp = read
    let rows

    try {
      rows = await reader(read.database, scope)
    } catch (error) {
      if (active(read)) {
        throw error
      }

      return null
    }

    if (!active(read)) {
      return null
    }

    const row = rows.find((item) => item[key] === id)

    input = row ? view(project(scope, row), read) : null
    return input
  }

  return {
    loadOwn: (id) => load(id, loadClassDesigns, 'id', ownClass),
    loadObserved: (id) => load(id, loadObservedClasses, 'AlienClassID', observedClass),
    current,
    assumeArmour: (changes) => edit(assumeArmour, changes),
    assumeWeapon: (index, changes) => edit(assumeWeapon, index, changes),
    retain: () => current() && retainClassInput(input),
    clear,
  }
}
