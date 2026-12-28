import { manualProblems } from './manual-components'

export const MANUAL_KIND = 'planner.manualComponents'
const registered = new WeakSet()

export const registerManualScenarios = (register) => {
  if (registered.has(register)) return
  register({ kind: MANUAL_KIND, schema: 1, validate: manualProblems })
  registered.add(register)
}

const portable = (record) => record.association?.policy === 'campaign' && record.links?.length === 0
const readable = ({ record, flags }) => record.kind === MANUAL_KIND && portable(record) && !flags.some((flag) => ['newer-schema', 'invalid-payload', 'no-adapter'].includes(flag))

export const readManualScenarios = (repository, scope) => {
  const entries = []
  const notes = []
  let records

  try {
    records = repository.list(scope, { kind: MANUAL_KIND })
  } catch (error) {
    return { entries, notes, error: 'The campaign’s manual scenarios could not be read.' }
  }

  for (const item of records) {
    const { record, payload, status } = item

    if (!readable(item)) {
      notes.push('A saved manual scenario has an unsupported format.')
      continue
    }

    entries.push({ uuid: record.uuid, name: payload.name, payload, revision: record.revision, ahead: status === 'ahead', gameTime: record.base.gameTime, source: record.provenance.from?.source })
  }

  return { entries, notes, error: null }
}

const write = async (repository, scope, current, action) => {
  const target = { ...scope }

  if (!target.campaignId || !await repository.writable(target.campaignId)) throw new Error('The campaign is read-only in this tab.')
  if (!current()) throw new Error('The open save or race has changed. Select the scenario again.')

  try {
    return action(target)
  } catch (error) {
    if (error.code === 'revision-conflict' || error.code === 'not-found') throw new Error('The saved scenario has changed. Reload it before editing.')
    if (error.code === 'preview-mismatch' || error.code === 'preview-required') throw new Error('Preview the file again for this campaign and race.')
    throw error
  }
}

// A revision alone does not distinguish an editable scenario from another planner’s record or one from a later save.
const requireEditable = (repository, scope, uuid) => {
  const item = repository.read(scope, uuid)

  if (!item || !readable(item)) throw new Error('The manual scenario is unavailable. Reload the list.')
  if (item.status === 'ahead') throw new Error('The scenario is from a later game time. Save a new scenario instead.')
}

export const saveManualScenario = async (repository, scope, { entry, payload }, current) => {
  const problems = manualProblems(payload)

  if (problems.length) throw new Error(problems[0])
  const { uuid, revision } = entry || {}
  const snapshot = JSON.parse(JSON.stringify(payload))

  return write(repository, scope, current, (target) => {
    if (!entry) return repository.create(target, { kind: MANUAL_KIND, policy: 'campaign', payload: snapshot })
    requireEditable(repository, target, uuid)

    return repository.update(target, uuid, revision, { payload: snapshot })
  })
}

export const deleteManualScenario = (repository, scope, { uuid, revision }, current) => write(repository, scope, current, (target) => {
  requireEditable(repository, target, uuid)

  return repository.delete(target, uuid, revision)
})

const importTarget = (scope, bundle) => {
  const records = bundle?.records

  if (!Array.isArray(records) || records.length !== 1 || records[0]?.kind !== MANUAL_KIND || !portable(records[0])) throw new Error('Choose a file containing one campaign-wide manual scenario without save links.')
  if (!Number.isFinite(scope?.gameTime)) throw new Error('Open a campaign before importing a scenario.')

  return { campaignId: scope.campaignId, RaceID: scope.RaceID, branch: scope.branchId }
}

export const previewManualImport = (repository, scope, bundle) => {
  const plan = repository.previewImport(bundle, importTarget(scope, bundle))

  if (!plan.importable) throw new Error('The manual scenario is incomplete or uses an unsupported format.')

  return plan
}

export const importManualScenario = (repository, scope, bundle, preview, current) => write(repository, scope, current, (target) => {
  const { imported } = repository.importRecords(bundle, importTarget(target, bundle), { preview })

  if (!imported.length) throw new Error('The manual scenario could not be imported. Check the file and preview it again.')

  return imported[0]
})
