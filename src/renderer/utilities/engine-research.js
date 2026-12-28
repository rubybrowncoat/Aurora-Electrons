import { fromDouble, toDouble } from './decimal'
import { loadGameOption, NO_SHIELD_TECHNOLOGY } from './game-options'
import { SHIELD_TECH_TYPES } from './research'
import { allocationRate, loadAllocationOptions } from './research-allocation'
import { researchWorksheet, worksheetSchedule } from './research-worksheet'

// A fresh ship engine is a single design project, regardless of how many copies a propulsion set uses. Never reprice an existing or prototype project from its BP.
const ENGINE_PROJECT_TYPE = 119

export const engineProjectRP = (cost, speed) => {
  if (!Number.isFinite(cost) || cost < 5 || cost > 2147483647 || !Number.isFinite(speed) || speed < 0) return null

  // Remove binary multiplication residue from the decimal BP calculation before the square root and whole-RP truncation.
  const bp = toDouble(fromDouble(cost))
  const rp = Math.trunc(Math.max(bp, Math.sqrt(bp * 5000) * (speed / 100)))

  return rp <= 2147483647 ? rp : null
}

export const loadEngineResearch = async (database, scope) => {
  const [options, [fields], [game], noShield] = await Promise.all([
    loadAllocationOptions(database, scope),
    database.query('select ResearchFieldID, FieldName from DIM_ResearchField'),
    database.query(`select FCT_Game.ResearchSpeed, DIM_TechType.FieldID from FCT_Game left join DIM_TechType on DIM_TechType.TechTypeID = ${ENGINE_PROJECT_TYPE} where FCT_Game.GameID = ${scope.GameID}`),
    loadGameOption(database, scope, NO_SHIELD_TECHNOLOGY),
  ])

  return Object.freeze({ ...options, fields: new Map(fields.map((row) => [row.ResearchFieldID, row.FieldName])), speed: game[0]?.ResearchSpeed, fieldId: game[0]?.FieldID, noShield })
}

export const engineWorksheet = (research, choices) => researchWorksheet(research, choices.map(({ id, name, issue }) => ({ id, name, link: issue ? 'unknown' : 'linked' })))

export const engineSchedule = (sheet, engine, options, allocation) => {
  const remaining = engine && engine.id === undefined && sheet.complete ? engineProjectRP(engine.cost, options.speed) : null
  const issues = []

  if (!engine) issues.push('No new engine design selected.')
  else if (sheet.complete && remaining === null) issues.push('The new engine project has no supported development cost.')

  const project = { id: 'engine', name: 'New engine design', fieldId: options.fieldId, remaining, issues, custom: true }
  const result = worksheetSchedule(sheet, [project], (fieldId) => options.fields.has(fieldId) ? allocationRate(options, { ...allocation, fieldId }) : { rate: null, multiplier: null, issues: ['The research field of a stage is unknown.'] })

  if (options.noShield !== false && sheet.nodes.some((node) => SHIELD_TECH_TYPES.includes(node.typeId))) {
    result.years = null
    result.remaining = null
    result.issues.push('The path requires shield technology, which is disabled or not confirmed available.')
  }
  return result
}
