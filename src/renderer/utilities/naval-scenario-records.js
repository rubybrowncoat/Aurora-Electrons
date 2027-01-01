const KIND = 'planner.naval'
const registered = new WeakSet()
const positive = (id) => Number.isSafeInteger(id) && id > 0
const command = (id) => positive(id) || (Number.isSafeInteger(id) && id < 0)

// Negative command IDs belong to this scenario only. A positive ID always refers to a row of the open save.
export const scenarioProblem = ({ edits }) => {
  if (!Array.isArray(edits) || !edits.length) return 'The naval scenario has no list of changes.'
  const fields = new Set()
  const officers = new Set()

  for (const edit of edits) {
    if (!edit || !command(edit.id)) return 'Select a command or fleet.'
    const { op, id, to, name, typeId } = edit
    const key = `${op}:${id}`

    if (fields.has(key)) return 'The scenario changes the same field twice.'
    fields.add(key)
    if (op === 'create') {
      if (id >= 0 || !Number.isSafeInteger(typeId) || typeId < 0 || !command(to)) return 'Select a command type and parent.'
      if (typeof name !== 'string' || !name.trim() || name !== name.trim() || /[\r\n]/.test(name)) return 'Enter a command name.'
    } else if (op === 'holder') {
      if (to !== null && (!positive(to) || officers.has(to))) return 'Choose a different serving officer for each command.'
      if (to !== null) officers.add(to)
    } else if (op === 'hq') {
      if (typeof to !== 'string' || !/^(population|ship):[1-9]\d*$/.test(to)) return 'Select a headquarters.'
    } else if (op === 'parent' || op === 'fleet') {
      if (!command(to) || !positive(id)) return 'Select the new command.'
    } else return 'The scenario contains an unknown change.'
  }

  return null
}

export const registerNavalScenarios = (register) => {
  if (registered.has(register)) return
  register({
    kind: KIND,
    schema: 1,
    validate: (payload) => {
      const problem = scenarioProblem(payload)

      return problem ? [problem] : []
    },
    fingerprint: (_type, row) => JSON.stringify([row.name]),
    resolve: (links, context) => links.map(({ type, id }) => context.objects.get(`${type}:${id}`) || null),
  })
  registered.add(register)
}

const references = (edits) => {
  const keys = new Set()

  for (const { op, id, to } of edits) {
    if (id > 0) keys.add(`${op === 'fleet' ? 'fleet' : 'command'}:${id}`)
    if (op === 'hq') keys.add(to)
    else if (to > 0) keys.add(`${op === 'holder' ? 'officer' : 'command'}:${to}`)
  }

  return keys
}

export const navalBudget = (repository, scope, measuredBytes) => {
  const entries = repository.list(scope, { kind: KIND })

  return { count: entries.length, bytes: entries.reduce((sum, { record }) => sum + measuredBytes(record), 0) }
}

export const readNavalScenario = (repository, scope, objects) => {
  const entries = repository.list(scope, { kind: KIND, context: { objects } }).sort((a, b) => b.record.updatedAt - a.record.updatedAt || a.record.uuid.localeCompare(b.record.uuid))

  if (!entries.length) return { record: null, edits: [], problem: null }
  const { record, payload, links, flags, status } = entries[0]
  let problem = null

  if (entries.length > 1) problem = 'More than one naval scenario is stored. Discard the newest to return to the previous one.'
  else if (flags.some((flag) => ['invalid-payload', 'newer-schema', 'no-adapter'].includes(flag))) problem = 'This naval scenario cannot be read by this version of the app.'
  else if (status === 'ahead') problem = 'This scenario belongs to a later game time.'
  else {
    const expected = references(payload.edits)

    if (links.length !== expected.size || links.some((link) => link.status !== 'linked' || !expected.delete(`${link.type}:${link.id}`))) problem = 'A command, fleet, officer or headquarters has changed or is missing from this save.'
  }

  return { record, edits: problem ? [] : payload.edits, problem }
}

export const keepNavalScenario = async (repository, scope, record, edits, objects) => {
  if (!(await repository.writable(scope.campaignId))) throw new Error('The campaign is read-only in this tab.')
  if (!edits.length) return record ? repository.delete(scope, record.uuid, record.revision) : null
  const links = [...references(edits)].map((key) => {
    const [type, id] = key.split(':')
    const row = objects.get(key)

    if (!row) throw new Error('The selection is no longer available.')

    return { type, id: Number(id), row: { name: row.name } }
  })
  const patch = { payload: { edits }, links, policy: 'campaign' }

  if (record) return repository.update(scope, record.uuid, record.revision, { ...patch, rebase: true })

  return repository.create(scope, {
    ...patch,
    kind: KIND,
    precondition: (entries) => {
      if (entries.length) throw new Error('Another window has saved a scenario. Reopen the scenario to read it.')
    },
  })
}
