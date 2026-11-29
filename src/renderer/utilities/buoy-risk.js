// The race's buoys (stationary salvos) in systems another race controls, and what the save can say of the two ways that race can act against them. A condition the save cannot show is unknown, never none.

import { registerRule, unavailable } from './provenance'

const VERSIONS = ['3.3.x']

// What a salvo adds to the territorial presence of its race in a system, per missile size point and missile, and the least a positive presence is raised to.
const PRESENCE_PER_SIZE = 2.5
export const PRESENCE_FLOOR = 1000

const STRUCTURE = ['FCT_MissileSalvo.RaceID', 'FCT_MissileSalvo.SystemID', 'FCT_MissileSalvo.MissileNum', 'FCT_MissileType.Speed', 'FCT_MissileType.Size', 'FCT_RaceSysSurvey.ControlRaceID', 'FCT_AlienRace.ContactStatus']

registerRule({
  id: 'buoyRisk.relations',
  versions: VERSIONS,
  units: 't',
  verification: 'confirmed',
  structure: STRUCTURE,
  note: 'Another race counts the race\'s salvos in a system it values as territorial presence: each distinct salvo adds its missile size times its missile count times 2.5, and a positive total is raised to 1,000. The presence costs the race standing with that race, each year, in proportion to the square root of the total. It is assessed only in a system that race values at Medium or higher, it does not count when its contact status toward the race is Allied or beyond, Friendly in a system valued below High, or fixed, and the race\'s own colonies in the system can exempt it. That race\'s status, valuation and relationship are its own and not in the race\'s save, so the outcome is not known from the race\'s side.',
})

registerRule({
  id: 'buoyRisk.fire',
  versions: VERSIONS,
  verification: 'confirmed',
  structure: STRUCTURE,
  note: 'A race that regards the race as neutral keeps the active-sensor contacts of stationary salvos it holds for a year and fires on them in a system it values at Medium or higher, but only where it has a hostile contact that moment. A race that regards the race as hostile treats them as an enemy\'s; Allied and Friendly races do not fire on them. What the controlling race thinks of the race and how it values the system are its own, and a hostile contact is not in the save, so the outcome is conditional and not known from the race\'s side.',
})

const isNumber = (value) => typeof value === 'number' && Number.isFinite(value)

// The race's own stationary salvos of a speed-0 missile type, the systems it knows another race controls under its own name for that race, and its own recorded stance toward each race, read once: { salvos, systems, records }. Rows stay as the save has them. Nothing of the controlling race's own view is read.
export const loadBuoyRisk = async (database, { GameID, RaceID }) => {
  const [[salvos], [systems], [records]] = await Promise.all([
    database.query(`select FCT_MissileSalvo.MissileSalvoID, FCT_MissileSalvo.SystemID, FCT_MissileSalvo.MissileNum, FCT_MissileType.Name as TypeName, FCT_MissileType.Size as TypeSize
from FCT_MissileSalvo
left join FCT_MissileType on FCT_MissileType.MissileID = FCT_MissileSalvo.MissileID and FCT_MissileType.GameID = FCT_MissileSalvo.GameID
where FCT_MissileSalvo.GameID = ${GameID} and FCT_MissileSalvo.RaceID = ${RaceID} and FCT_MissileType.Speed = 0`),
    database.query(`select FCT_RaceSysSurvey.SystemID, FCT_RaceSysSurvey.Name, FCT_RaceSysSurvey.ControlRaceID, FCT_AlienRace.AlienRaceName
from FCT_RaceSysSurvey
left join FCT_AlienRace on FCT_AlienRace.GameID = FCT_RaceSysSurvey.GameID and FCT_AlienRace.ViewRaceID = FCT_RaceSysSurvey.RaceID and FCT_AlienRace.AlienRaceID = FCT_RaceSysSurvey.ControlRaceID
where FCT_RaceSysSurvey.GameID = ${GameID} and FCT_RaceSysSurvey.RaceID = ${RaceID} and FCT_RaceSysSurvey.ControlRaceID > 0 and FCT_RaceSysSurvey.ControlRaceID <> ${RaceID}`),
    database.query(`select FCT_AlienRace.AlienRaceID as RaceID, FCT_AlienRace.ContactStatus
from FCT_AlienRace
where FCT_AlienRace.GameID = ${GameID} and FCT_AlienRace.ViewRaceID = ${RaceID}`),
  ])

  return Object.freeze({ salvos: Object.freeze(salvos), systems: Object.freeze(systems), records: Object.freeze(records) })
}

// The part of a system's presence the race's salvos make: { value, atLeast }. A salvo whose missile count is not saved adds an unknown share, so the figure is then a least one; the floor holds either way.
const presenceOf = (salvos) => {
  const counted = salvos.filter((salvo) => isNumber(salvo.TypeSize) && isNumber(salvo.MissileNum))
  const sum = counted.reduce((total, salvo) => total + salvo.TypeSize * salvo.MissileNum * PRESENCE_PER_SIZE, 0)

  return { value: Math.max(sum, PRESENCE_FLOOR), atLeast: counted.length < salvos.length }
}

// One row for each buoy of the race in a system another race controls: { MissileSalvoID, name, SystemID, systemName, controlRaceID, controlName, stance, presence, result }, in system then salvo order. `stance` is the race's own recorded status toward the controlling race, or null when it has no record. Whether that race acts against the buoy turns on its own view, which the race does not know, so no verdict is given; `presence` is the race's salvos' share of the territorial presence in the system, the same on every row of it.
export const buoyRiskRows = (facts) => {
  if (!facts) {
    return []
  }

  const controlled = new Map(facts.systems.map((system) => [system.SystemID, system]))
  const records = new Map(facts.records.map((record) => [record.RaceID, record]))
  const bySystem = new Map()

  facts.salvos.forEach((salvo) => {
    if (controlled.has(salvo.SystemID)) {
      bySystem.set(salvo.SystemID, [...(bySystem.get(salvo.SystemID) || []), salvo])
    }
  })

  const rows = []

  ;[...bySystem.keys()].sort((a, b) => a - b).forEach((systemId) => {
    const system = controlled.get(systemId)
    const record = records.get(system.ControlRaceID)
    const presence = presenceOf(bySystem.get(systemId))

    bySystem.get(systemId).slice().sort((a, b) => a.MissileSalvoID - b.MissileSalvoID).forEach((salvo) => {
      rows.push({
        MissileSalvoID: salvo.MissileSalvoID,
        name: `${salvo.TypeName || 'Salvo'} #${salvo.MissileSalvoID}`,
        SystemID: systemId,
        systemName: system.Name,
        controlRaceID: system.ControlRaceID,
        controlName: system.AlienRaceName || 'An unknown race',
        stance: record && isNumber(record.ContactStatus) ? record.ContactStatus : null,
        presence,
        result: unavailable({ rule: 'buoyRisk.fire', missing: ['the controlling race\'s own view of the race and valuation of the system'] }),
      })
    })
  })

  return rows
}
