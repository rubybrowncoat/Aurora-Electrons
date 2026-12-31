import { loadArmourShips } from './armour-replay-data'
import { loadAttackClass, loadAttackShip } from './attack-ship-data'
import { createClassInput } from './class-inputs'
import { combatChoices } from './combat-class-source'
import { HELD_CONTACT } from './contacts'

export const ATTACK_SOURCES = [
  { value: 'manual', text: 'Manual' },
  { value: 'ship', text: 'Saved ship' },
  { value: 'own', text: 'Own class' },
  { value: 'observed', text: 'Observed class' },
  { value: 'contact', text: 'Ship contact' },
]

const methods = ['Unknown', 'Active', 'Thermal', 'EM', 'Shield', 'Transponder', 'Environmental']

// A track is one detection method, not the ship behind the contact. Only the observer's record can link it to an observed class.
const trackSql = `select FCT_Contacts.UniqueID as id, FCT_Contacts.ContactName as name, FCT_Contacts.ContactMethod as method, FCT_Contacts.SystemID as systemId, FCT_Contacts.Xcor as x, FCT_Contacts.Ycor as y, FCT_Contacts.Speed as speed, FCT_Contacts.CreationTime as created, FCT_Contacts.Reestablished as reestablished, FCT_Contacts.LastUpdate as updated, FCT_Contacts.ContinualContactTime as continuousSeconds, ${HELD_CONTACT} as held, a.AlienClassID as classId from FCT_Contacts join FCT_Game on FCT_Game.GameID = FCT_Contacts.GameID left join FCT_AlienShip a on a.GameID = FCT_Contacts.GameID and a.ViewRaceID = FCT_Contacts.DetectRaceID and a.ShipID = FCT_Contacts.ContactID where FCT_Contacts.GameID = :GameID and FCT_Contacts.DetectRaceID = :RaceID and FCT_Contacts.ContactType = 1 order by FCT_Contacts.LastUpdate desc, FCT_Contacts.UniqueID`

export const attackChoices = async (scope, source) => {
  const { database, GameID, RaceID } = scope

  if (!database || !Number.isInteger(GameID) || !Number.isInteger(RaceID)) return []
  if (source === 'ship') return loadArmourShips(database, scope)
  if (source !== 'contact') return combatChoices(scope, source)

  const [tracks] = await database.query(trackSql, { replacements: { GameID, RaceID } })

  return tracks.map((track) => ({ ...track, channel: methods[track.method] || 'Unknown', established: track.reestablished > 0 ? track.reestablished : track.created }))
}

const observedRecord = async (scope, classId) => {
  if (!Number.isInteger(classId)) return null

  const input = await createClassInput(scope).loadObserved(classId)
  if (!input?.fields) return null

  const { name, sizeHS, maxSpeed, armourStrength, shieldStrength } = input.fields
  const weapons = input.weapons.map(({ count, rangeKm, intervalSeconds }) => ({ count: count.value, rangeKm: rangeKm.value, intervalSeconds: intervalSeconds.value, lastFired: count.observedAt }))

  return { classId, name: name.value, firstDetected: name.observedAt, sizeHS: sizeHS.value, maxSpeed: maxSpeed.value, armourStrength: armourStrength.value, shieldStrength: shieldStrength.value, weapons }
}

export const attackSource = async (scope, source, choice) => {
  const { database } = scope
  const { id, name } = choice

  if (source === 'ship' || source === 'own') {
    const load = source === 'ship' ? loadAttackShip : loadAttackClass
    const fit = await load(database, scope, id)

    return fit ? Object.freeze({ id, name, fit }) : null
  }

  const track = source === 'contact' ? choice : null
  const observed = await observedRecord(scope, track ? track.classId : id)

  return observed || track ? Object.freeze({ id, name, observed, track }) : null
}

export const newAttackSide = (source = 'manual') => ({ source, id: null, choices: [], loading: false, error: '', basis: null, edits: {}, mounts: [] })

// A new selection gets a fresh side, even on an A to B to A switch. Late reads can only populate their detached object.
export const readAttackSide = async (scope, side) => {
  if (side.source === 'manual') return
  side.loading = true
  try {
    if (side.id === null) {
      side.choices = Object.freeze(await attackChoices(scope, side.source))
    } else {
      const choice = side.choices.find((item) => item.id === side.id)

      side.basis = choice ? await attackSource(scope, side.source, choice) : null
      if (!side.basis) side.error = 'This selection is no longer available.'
    }
  } catch (error) {
    console.warn('Could not read the attack inputs', error)
    side.error = 'Could not read the selected attack inputs.'
  } finally {
    side.loading = false
  }
}
