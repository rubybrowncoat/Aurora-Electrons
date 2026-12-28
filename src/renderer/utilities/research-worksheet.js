import { csvLine } from './csv-cell'
import { ACTIVE, BLOCK_REASONS, BLOCKED, DONE, STATUS_LABELS } from './research'

export const WORKSHEET_ASSUMPTIONS = Object.freeze([
  'The total counts each unmet technology once and deducts project progress and banked points. Custom projects and prototype conversion are outside the estimate.',
  'Ideal time assumes one scientist can direct every lab at the full current output without interruption. The estimate does not predict queue completion.',
])

const unresolvedReasons = {
  missing: 'Technology missing from the catalogue',
  changed: 'Technology ID reused or details changed',
  unknown: 'Saved identity could not be verified',
}

const balance = (value) => Number.isFinite(value) && value >= 0

// evaluateResearch already orders the unmet prerequisites. Check each node once, including edges a missing catalogue row or a cycle can leave out of the cost.
const unmetNode = ({ graph, info, state }, id) => {
  const tech = graph.techs.get(id)
  const entry = info.get(id)
  const issues = []
  const cycle = entry.cycle
  const paused = entry.status === ACTIVE && state.pausedProjects.has(id)

  if (cycle) issues.push('Prerequisite cycle')
  for (const prerequisite of tech.prerequisites) {
    if (!graph.techs.has(prerequisite) && !state.researched.has(prerequisite)) issues.push(`Missing prerequisite #${prerequisite}`)
  }
  if (entry.status === BLOCKED && !issues.length) issues.push(BLOCK_REASONS[entry.reason])
  if (tech.gameId > 0) issues.push('Game-specific project: custom development and prototype requirements are not modelled')

  const valid = balance(entry.remaining) && balance(tech.cost) && (!entry.hasSaved || balance(entry.saved))

  if (!valid) issues.push('RP balance unknown')

  return { id, name: tech.name, typeId: tech.typeId, fieldId: tech.fieldId, status: entry.status, paused, saved: entry.saved, remaining: valid ? entry.remaining : null, cycle, issues, goalIds: [] }
}

// A numeric goal comes directly from a planner. A saved goal also carries its original name and the link status, so an ID reused in another save never buys the new technology.
export const researchWorksheet = (research, goalIds) => {
  const { graph, info, totalRate, noResearch } = research
  const goals = []
  const selected = new Set()
  const union = new Map()
  const issues = []
  let sum = 0

  for (const choice of goalIds) {
    const { id, name, link } = typeof choice === 'number' ? { id: choice } : choice

    if (selected.has(id)) continue
    selected.add(id)
    const tech = graph.techs.get(id)
    const entry = info.get(id)
    const unresolved = !tech || !entry ? 'missing' : link && link !== 'linked' ? link : null

    if (unresolved) {
      const label = name || `Technology #${id}`
      const reason = unresolvedReasons[unresolved]

      goals.push({ id, name: label, status: 'unresolved', unresolved, remaining: null, issues: [reason] })
      issues.push(`${label}: ${reason}`)
      continue
    }

    const goal = { id, name: tech.name, status: entry.status, remaining: 0, paused: false, saved: entry.saved, cycle: false, issues: [] }

    goals.push(goal)
    if (entry.status === DONE) continue

    const include = (nodeId) => {
      let node = union.get(nodeId)

      if (!node) {
        node = unmetNode(research, nodeId)
        union.set(nodeId, node)
        if (node.remaining !== null) sum += node.remaining
        for (const reason of node.issues) issues.push(`${node.name}: ${reason}`)
      }
      if (node.goalIds[node.goalIds.length - 1] === id) return
      node.goalIds.push(id)
      if (node.cycle) goal.cycle = true
      if (nodeId === id) goal.paused = node.paused
      for (const reason of node.issues) goal.issues.push(nodeId === id ? reason : `${node.name}: ${reason}`)
    }

    for (const prerequisite of entry.missing) include(prerequisite)
    include(id)
    goal.remaining = goal.issues.length ? null : entry.pathRp
  }

  const nodes = [...union.values()]
  const complete = !issues.length
  const remaining = !complete ? null : goals.length === 1 ? goals[0].remaining : sum
  const rate = Number.isFinite(totalRate) ? totalRate : null
  const timingIssue = !complete ? 'Incomplete research path' : noResearch === true ? 'Research projects disabled' : rate === null ? 'Current output unknown' : rate <= 0 ? 'No current research output' : null
  const years = timingIssue ? null : remaining / rate

  return { goals, nodes, complete, remaining, years, rate, timingIssue, issues, assumptions: WORKSHEET_ASSUMPTIONS }
}

// One proposed team works through the union in order. A gap prevents a completion date, not the independent estimate for a later step.
export const worksheetSchedule = (sheet, extraStages, rateFor) => {
  const issues = new Set(sheet.issues)
  const rates = new Map()
  let years = 0
  let remaining = 0
  const stages = [...sheet.nodes, ...extraStages].map((node) => {
    if (!rates.has(node.fieldId)) rates.set(node.fieldId, rateFor(node.fieldId))
    const { rate, multiplier, issues: rateIssues } = rates.get(node.fieldId)
    const duration = node.remaining === 0 ? 0 : node.remaining > 0 && rate > 0 && !rateIssues.length ? node.remaining / rate : null

    if (node.custom) {
      for (const reason of node.issues) issues.add(reason)
    }
    if (node.remaining !== 0) {
      for (const reason of rateIssues) issues.add(reason)
    }
    if (remaining !== null) remaining = node.remaining === null ? null : remaining + node.remaining
    if (years !== null) years = duration === null ? null : years + duration

    return { ...node, rate, multiplier, duration }
  })

  return { stages, remaining: sheet.complete ? remaining : null, years: issues.size ? null : years, issues: [...issues] }
}

export const worksheetStatus = (item) => item.unresolved ? 'Unresolved' : item.paused ? 'Project paused' : STATUS_LABELS[item.status]

export const worksheetPoints = (value, count) => {
  if (!balance(value)) return 'Unknown'

  return value > 0 && value < 0.01 ? '<0.01' : count(value, Number.isInteger(value) ? 0 : 2)
}

export const worksheetCsv = (sheet) => {
  const lines = [csvLine(['Row', 'Technology ID', 'Technology', 'State', 'Banked RP', 'Nominal RP left', 'Goal IDs', 'RP/year', 'Ideal years', 'Notes'])]
  const add = (kind, item) => lines.push(csvLine([kind, item.id, item.name, worksheetStatus(item), item.saved, item.remaining, item.goalIds && item.goalIds.join('; '), null, null, item.issues.join('; ')]))

  for (const goal of sheet.goals) add('Goal path', goal)
  for (const node of sheet.nodes) add('Technology', node)
  lines.push(csvLine(['Union', null, null, sheet.complete ? 'Complete' : 'Incomplete', null, sheet.remaining, null, sheet.rate, sheet.years, sheet.timingIssue]))
  for (const assumption of sheet.assumptions) lines.push(csvLine(['Assumption', null, null, null, null, null, null, null, null, assumption]))

  return lines.join('\r\n')
}
