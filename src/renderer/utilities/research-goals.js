import { TECH_LINK_TYPE, techScenarioAdapter } from './tech-scenarios'
import { WORKSHEET_ASSUMPTIONS } from './research-worksheet'

const KIND = 'planner.researchGoals'
const registered = new WeakSet()

const validate = ({ goals }) => {
  if (!Array.isArray(goals) || goals.some((goal) => !goal || !Number.isInteger(goal.id) || goal.id <= 0 || typeof goal.name !== 'string' || !goal.name)) return ['A goal needs a technology ID and name.']

  return new Set(goals.map((goal) => goal.id)).size === goals.length ? [] : ['A technology can appear only once.']
}

export const registerResearchGoals = (register) => {
  if (registered.has(register)) return
  register({
    kind: KIND,
    schema: 1,
    validate,
    fingerprint: techScenarioAdapter.fingerprint,
    resolve: (links, context) => links.map((link) => context.techs.get(link.id)),
  })
  registered.add(register)
}

const applicable = (entry) => entry.status === 'current' && entry.record.association.policy === 'branch' && !entry.flags.some((flag) => ['newer-schema', 'invalid-payload', 'no-adapter'].includes(flag))

// A rewind can leave a later selection on this branch. Keep it intact and resume it when the clock catches up. Only a branch record can be the active selection.
const currentEntry = (entries) => {
  let entry = null

  for (const candidate of entries) {
    if (!applicable(candidate)) continue
    if (!entry || candidate.record.base.gameTime >= entry.record.base.gameTime) entry = candidate
  }

  return entry
}

export const readResearchGoals = (repository, scope, graph) => {
  const entries = repository.list(scope, { kind: KIND, context: graph })
  const entry = currentEntry(entries)
  const notes = new Set()

  for (const other of entries) {
    if (other === entry) continue
    if (other.status === 'ahead') notes.add('A goal selection from a later game time remains saved but does not apply yet.')
    else if (applicable(other)) notes.add('An older selection also exists. Only the latest selection applies.')
    else notes.add('A saved selection cannot be applied to this branch or has an unsupported format.')
  }

  const links = new Map(entry ? entry.links.filter((link) => link.type === TECH_LINK_TYPE).map((link) => [link.id, link.status]) : [])
  const goals = entry ? entry.payload.goals.map((goal) => ({ ...goal, link: links.get(goal.id) || 'unknown' })) : []

  return { entry, goals, notes: [...notes] }
}

// One explicit change per write. Keep even a missing or changed fingerprint unchanged on edits to other goals; only a newly added goal takes the current row.
export const changeResearchGoal = async (repository, scope, graph, entry, { add, remove }) => {
  if (!await repository.writable(scope.campaignId)) throw new Error('No write access to the scenario file. Close other tabs using this campaign and try again.')

  const record = entry && entry.record
  const goals = entry ? entry.payload.goals.filter((goal) => goal.id !== remove) : []
  const links = record ? record.links.filter((link) => link.id !== remove) : []

  if (add !== undefined) {
    const tech = graph.techs.get(add)

    goals.push({ id: add, name: tech.name })
    links.push({ type: TECH_LINK_TYPE, id: add, fingerprint: techScenarioAdapter.fingerprint(TECH_LINK_TYPE, tech) })
  }

  const patch = { payload: { goals }, links, assumptions: WORKSHEET_ASSUMPTIONS }

  if (record) return repository.update(scope, record.uuid, record.revision, { ...patch, rebase: true })

  return repository.create(scope, {
    kind: KIND,
    policy: 'branch',
    ...patch,
    precondition: (entries) => {
      if (currentEntry(entries)) throw new Error('Another window saved a goal selection. Review the current goals before editing.')
    },
  })
}
