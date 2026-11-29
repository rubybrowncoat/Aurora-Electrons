// The race's buoys (stationary salvos) in systems another race controls, and what the save can say of the two ways that race can act against them. A condition the save cannot show is unknown, never none.

import { ofRule, registerRule, unavailable } from './provenance'

const VERSIONS = ['3.3.x']

// FCT_AlienRace.ContactStatus.
export const CONTACT = Object.freeze({ hostile: 0, neutral: 1, friendly: 2, allied: 3 })

// FCT_RaceSysSurvey.SystemValue of a race for a system: the first value that counts for the two conditions and the first at which friendly contact stops counting.
export const VALUE = Object.freeze({ medium: 3, high: 4 })

// What a salvo adds to the territorial presence of its race in a system, per missile size point and missile, and the least a positive presence is raised to.
const PRESENCE_PER_SIZE = 2.5
export const PRESENCE_FLOOR = 1000

const STRUCTURE = ['FCT_MissileSalvo.RaceID', 'FCT_MissileSalvo.SystemID', 'FCT_MissileSalvo.MissileNum', 'FCT_MissileType.Speed', 'FCT_MissileType.Size', 'FCT_RaceSysSurvey.ControlRaceID', 'FCT_RaceSysSurvey.SystemValue', 'FCT_AlienRace.ContactStatus', 'FCT_AlienRace.FixedRelationship']

registerRule({
  id: 'buoyRisk.relations',
  versions: VERSIONS,
  units: 't',
  verification: 'confirmed',
  structure: STRUCTURE,
  note: 'Another race counts the race\'s salvos in a system it values as territorial presence: each distinct salvo adds its missile size times its missile count times 2.5, and a positive total is raised to 1,000. The presence costs the race standing with that race, each year, in proportion to the square root of the total. It does not count when that race\'s contact status toward the race is Allied or beyond, or Friendly in a system valued below High, or when the relationship is fixed, and only a system that race values at Medium or higher is assessed. The race\'s own colonies in the system can also exempt it, which the save does not show here.',
})

registerRule({
  id: 'buoyRisk.fire',
  versions: VERSIONS,
  verification: 'confirmed',
  structure: STRUCTURE,
  note: 'A race at Neutral status keeps the active-sensor contacts of stationary salvos it holds for a year and fires on them in a system it values at Medium or higher, but only in a system where it has a hostile contact that moment. A race at Hostile status treats them as an enemy\'s. Whether a hostile contact is there is not in the save. Allied and Friendly races do not fire on them. Treaties are not read.',
})

const isNumber = (value) => typeof value === 'number' && Number.isFinite(value)

// The one answer of a condition: 'yes', 'conditional' (holds if a live hostile contact is there), 'no' or 'unknown'.
export const CONDITION = Object.freeze({ YES: 'yes', CONDITIONAL: 'conditional', NO: 'no', UNKNOWN: 'unknown' })

// The race's own stationary salvos of a speed-0 missile type, the systems it knows another race controls, that race's record of the race and its valuation of each system, read once: { salvos, systems, records, values }. Rows stay as the save has them.
export const loadBuoyRisk = async (database, { GameID, RaceID }) => {
  const [[salvos], [systems], [records], [values]] = await Promise.all([
    database.query(`select FCT_MissileSalvo.MissileSalvoID, FCT_MissileSalvo.SystemID, FCT_MissileSalvo.MissileNum, FCT_MissileType.Name as TypeName, FCT_MissileType.Size as TypeSize
from FCT_MissileSalvo
left join FCT_MissileType on FCT_MissileType.MissileID = FCT_MissileSalvo.MissileID and FCT_MissileType.GameID = FCT_MissileSalvo.GameID
where FCT_MissileSalvo.GameID = ${GameID} and FCT_MissileSalvo.RaceID = ${RaceID} and FCT_MissileType.Speed = 0`),
    database.query(`select FCT_RaceSysSurvey.SystemID, FCT_RaceSysSurvey.Name, FCT_RaceSysSurvey.ControlRaceID, FCT_AlienRace.AlienRaceName
from FCT_RaceSysSurvey
left join FCT_AlienRace on FCT_AlienRace.GameID = FCT_RaceSysSurvey.GameID and FCT_AlienRace.ViewRaceID = FCT_RaceSysSurvey.RaceID and FCT_AlienRace.AlienRaceID = FCT_RaceSysSurvey.ControlRaceID
where FCT_RaceSysSurvey.GameID = ${GameID} and FCT_RaceSysSurvey.RaceID = ${RaceID} and FCT_RaceSysSurvey.ControlRaceID > 0 and FCT_RaceSysSurvey.ControlRaceID <> ${RaceID}`),
    database.query(`select FCT_AlienRace.AlienRaceID as RaceID, Theirs.ContactStatus, Theirs.FixedRelationship
from FCT_AlienRace
left join FCT_AlienRace as Theirs on Theirs.GameID = FCT_AlienRace.GameID and Theirs.ViewRaceID = FCT_AlienRace.AlienRaceID and Theirs.AlienRaceID = FCT_AlienRace.ViewRaceID
where FCT_AlienRace.GameID = ${GameID} and FCT_AlienRace.ViewRaceID = ${RaceID}`),
    database.query(`select FCT_RaceSysSurvey.SystemID, FCT_RaceSysSurvey.RaceID, FCT_RaceSysSurvey.SystemValue
from FCT_RaceSysSurvey
where FCT_RaceSysSurvey.GameID = ${GameID} and FCT_RaceSysSurvey.RaceID <> ${RaceID} and FCT_RaceSysSurvey.SystemID in (select Mine.SystemID from FCT_RaceSysSurvey as Mine where Mine.GameID = ${GameID} and Mine.RaceID = ${RaceID} and Mine.ControlRaceID > 0 and Mine.ControlRaceID <> ${RaceID})`),
  ])

  return Object.freeze({ salvos: Object.freeze(salvos), systems: Object.freeze(systems), records: Object.freeze(records), values: Object.freeze(values) })
}

// What the controlling race can do to a salvo of the race in a system, from its contact status toward the race (`status`), whether its relationship is fixed (`fixed`) and its valuation of the system (`value`); null stands for what the save does not give. Returns { relations, fire }.
export const conditionsOf = ({ status, fixed, value }) => {
  const known = isNumber(status)
  const valued = isNumber(value)
  let relations = CONDITION.UNKNOWN
  let fire = CONDITION.UNKNOWN

  if (known && status >= CONTACT.allied) {
    relations = CONDITION.NO
    fire = CONDITION.NO
  } else if (fixed === 1 || fixed === true) {
    relations = CONDITION.NO
  }

  if (known && status === CONTACT.hostile) {
    fire = CONDITION.YES
  }

  if (relations === CONDITION.UNKNOWN && known && valued) {
    relations = value >= VALUE.medium && !(status === CONTACT.friendly && value < VALUE.high) ? CONDITION.YES : CONDITION.NO
  }

  if (fire === CONDITION.UNKNOWN && known && status === CONTACT.friendly) {
    fire = CONDITION.NO
  }

  if (fire === CONDITION.UNKNOWN && known && status === CONTACT.neutral && valued) {
    fire = value >= VALUE.medium ? CONDITION.CONDITIONAL : CONDITION.NO
  }

  if (fire === CONDITION.UNKNOWN && known && status > CONTACT.neutral) {
    fire = CONDITION.NO
  }

  return { relations, fire }
}

// The part of a system's presence the race's salvos make: { value, atLeast }. A salvo whose missile count is not saved adds an unknown share, so the figure is then a least one; the floor holds either way.
const presenceOf = (salvos) => {
  const counted = salvos.filter((salvo) => isNumber(salvo.TypeSize) && isNumber(salvo.MissileNum))
  const sum = counted.reduce((total, salvo) => total + salvo.TypeSize * salvo.MissileNum * PRESENCE_PER_SIZE, 0)

  return { value: Math.max(sum, PRESENCE_FLOOR), atLeast: counted.length < salvos.length }
}

// One row for each buoy of the race in a system another race controls and acts against: { MissileSalvoID, name, SystemID, systemName, controlRaceID, controlName, relations, fire, presence, result }, in system then salvo order. A buoy where neither condition is 'no' on both sides is listed; one the controlling race cannot act against (an allied race, a fixed relationship and a friendly one in a system below High) is not, and a buoy in the race's own systems never is. `presence` is the system's `presenceOf` share for each row; `result` carries the rules.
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
    const record = records.get(system.ControlRaceID) || {}
    const valued = facts.values.find((entry) => entry.SystemID === systemId && entry.RaceID === system.ControlRaceID)
    const { relations, fire } = conditionsOf({ status: isNumber(record.ContactStatus) ? record.ContactStatus : null, fixed: record.FixedRelationship === undefined ? null : record.FixedRelationship, value: valued && isNumber(valued.SystemValue) ? valued.SystemValue : null })

    if (relations === CONDITION.NO && fire === CONDITION.NO) {
      return
    }

    const presence = presenceOf(bySystem.get(systemId))

    bySystem.get(systemId).slice().sort((a, b) => a.MissileSalvoID - b.MissileSalvoID).forEach((salvo) => {
      const result = (rule, value) => ofRule({ rule, value, inputs: { present: ['the controlling race\'s record of the race'] } })

      rows.push({
        MissileSalvoID: salvo.MissileSalvoID,
        name: `${salvo.TypeName || 'Salvo'} #${salvo.MissileSalvoID}`,
        SystemID: systemId,
        systemName: system.Name,
        controlRaceID: system.ControlRaceID,
        controlName: system.AlienRaceName || 'An unknown race',
        relations,
        fire,
        presence,
        result: relations === CONDITION.UNKNOWN || fire === CONDITION.UNKNOWN ? unavailable({ rule: 'buoyRisk.relations', missing: ['the controlling race\'s contact status or valuation of the system'] }) : result('buoyRisk.relations', relations),
      })
    })
  })

  return rows
}
