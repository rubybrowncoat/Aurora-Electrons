import { TONS_PER_HS } from './design-rules'
import { entered } from './missile-hit'

const CHOICES = {
  own: 'select ShipClassID as id, ClassName as name, MaxSpeed, MissileJammerStrength from FCT_ShipClass where GameID = :GameID and RaceID = :RaceID order by ClassName, ShipClassID',
  observed: 'select AlienClassID as id, ClassName as name, MissileJammerStrength from FCT_AlienClass where GameID = :GameID and ViewRaceID = :RaceID order by ClassName, AlienClassID',
}

export const combatChoices = async ({ database, GameID, RaceID }, origin) => {
  if (!database || !Number.isInteger(GameID) || !Number.isInteger(RaceID)) return []

  const [rows] = await database.query(CHOICES[origin], { replacements: { GameID, RaceID } })

  return rows
}

const KEYS = { armour: ['width', 'thickness', 'noArmour', 'sizeHS', 'shields'], missile: ['speed', 'jammer', 'tons'], sensor: ['tons'] }
const UNITS = { width: 'columns', thickness: 'layers', noArmour: null, sizeHS: 'HS', shields: 'points', speed: 'km/s', jammer: 'level', tons: 't' }

const figure = (key, raw) => {
  if (key === 'noArmour') return typeof raw === 'boolean' ? raw : null

  const number = entered(raw)

  if (number === null || number < 0) return null
  if (key === 'width' || key === 'thickness') return Number.isSafeInteger(number) && number > 0 ? number : null
  if (key === 'sizeHS' || key === 'tons') return number > 0 ? number : null

  return number
}

const sameViewer = (a, b) => a.GameID === b.GameID && a.RaceID === b.RaceID && a.spy === b.spy

export const startCombatClass = (purpose, { GameID, RaceID, spy, campaignId, branchId }, origin, classId) => ({
  purpose,
  origin,
  classId,
  GameID,
  RaceID,
  spy,
  campaignId,
  branchId,
  pending: true,
  name: null,
  firstDetected: null,
  importedAt: null,
  fields: {},
  values: Object.fromEntries(KEYS[purpose].map((key) => [key, null])),
})

// A fresh copy can arrive before its campaign is settled. Only the selection and edits may wait for that decision, never the old live figures.
export const pendingClass = (source, scope, purpose) => {
  if (!source || !sameViewer(source, scope) || !source.campaignId || !source.branchId || source.purpose !== purpose) return null
  if (scope.campaignId && (source.campaignId !== scope.campaignId || source.branchId !== scope.branchId)) return null

  const pending = startCombatClass(purpose, source, source.origin, source.classId)

  for (const [key, field] of Object.entries(source.fields)) {
    if (field.edited) pending.fields[key] = field
  }

  return pending
}

export const projectCombatClass = (purpose, scope, input, choice, previous = null) => {
  const cells = input?.fields

  if (!cells || cells.id.value !== choice.id || cells.id.GameID !== scope.GameID || cells.id.RaceID !== scope.RaceID) return null

  const { origin } = input
  const { GameID, RaceID, spy, campaignId, branchId, GameTime: importedAt } = scope
  const { observedAt: firstDetected, timeSource } = cells.id
  const observed = origin === 'observed'
  const sizeHS = figure('sizeHS', cells.sizeHS.value)
  const originals = {
    width: cells.armourWidth.value,
    thickness: cells.armourThickness.value,
    noArmour: cells.noArmour?.value,
    sizeHS,
    shields: null,
    speed: observed ? cells.maxSpeed.value : choice.MaxSpeed,
    jammer: observed && !(choice.MissileJammerStrength > 0) ? null : choice.MissileJammerStrength,
    tons: sizeHS === null ? null : sizeHS * TONS_PER_HS,
  }
  const fields = {}
  const values = {}
  const keep = previous && previous.classId === choice.id && previous.origin === origin && campaignId && previous.campaignId === campaignId && previous.branchId === branchId && previous.purpose === purpose && sameViewer(previous, scope)

  for (const key of KEYS[purpose]) {
    const original = figure(key, originals[key])
    const assumedArmour = observed && key === 'noArmour'
    const value = assumedArmour ? false : original

    fields[key] = keep && previous.fields[key]?.edited ? previous.fields[key] : { value, original, origin: assumedArmour ? 'assumed' : value === null ? 'unknown' : origin, observedAt: firstDetected, timeSource, importedAt, unit: UNITS[key], GameID, RaceID, spy }
    values[key] = fields[key].value
  }

  return { purpose, origin, classId: choice.id, name: cells.name.value, GameID, RaceID, spy, campaignId, branchId, importedAt, firstDetected, values, fields }
}

export const editCombatClass = (source, key, raw) => {
  const value = figure(key, raw)
  const field = { ...source.fields[key], value, origin: value === null ? 'unknown' : 'assumed', edited: true }

  return { ...source, values: { ...source.values, [key]: value }, fields: { ...source.fields, [key]: field } }
}
