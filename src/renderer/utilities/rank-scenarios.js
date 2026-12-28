import { OFFICER_PROFILES } from './officer-profiles'

const KIND = 'planner.rankPreview'
const registered = new WeakSet()
const positive = (value) => Number.isSafeInteger(value) && value > 0
const validVector = (values, size, maximum) => {
  if (!Array.isArray(values) || values.length !== size) return false
  let nonzero = false

  for (const value of values) {
    if (!Number.isInteger(value) || value < 0 || value > maximum) return false
    if (value) nonzero = true
  }

  return nonzero
}

const validate = ({ name, type, profileId, weights, rankIds, shares }) => {
  const profile = OFFICER_PROFILES.find((item) => item.id === profileId && item.type === type)

  if (typeof name !== 'string' || !name.trim()) return ['Enter a name for the rank plan.']
  if (!profile) return ['Choose an officer profile for this service.']
  if (!validVector(weights, profile.terms.length, 100)) return ['Use whole weights from 0 to 100 with at least one positive weight.']
  if (!Array.isArray(rankIds) || !rankIds.every(positive) || new Set(rankIds).size !== rankIds.length || !validVector(shares, rankIds.length, 1000000)) return ['Give each rank a whole share from 0 to 1,000,000 with at least one positive share.']

  return []
}

const identity = (rank) => JSON.stringify([rank.RankType, rank.Priority, rank.RankName, rank.RankAbbrev])

export const registerRankScenarios = (register) => {
  if (registered.has(register)) return
  register({
    kind: KIND,
    schema: 1,
    validate,
    fingerprint: (_type, rank) => identity(rank),
    resolve: (links, context) => links.map(({ type, id }) => type === 'rank' ? context.byId.get(id) : null),
  })
  registered.add(register)
}

const validLadder = (ranks) => ranks.length > 0 && ranks.every((rank, index) => rank.RankType === ranks[0].RankType && positive(rank.Priority) && (!index || rank.Priority > ranks[index - 1].Priority) && typeof rank.RankName === 'string' && rank.RankName.trim() && typeof rank.RankAbbrev === 'string')

// Only the ordered recipe survives a reload. A changed ladder cannot silently shift a share onto a different rank.
export const readRankScenarios = (repository, scope, ranks) => {
  if (!ranks.length) return []
  const context = { byId: new Map(ranks.map((rank) => [rank.RankID, rank])) }
  const entries = repository.list(scope, { kind: KIND, context })
  const complete = validLadder(ranks)
  const plans = []

  for (const { record, payload, links, flags, status } of entries) {
    if (record.association.policy !== 'branch' || payload.type !== ranks[0].RankType) continue
    const issues = []
    const unsupported = flags.some((flag) => ['newer-schema', 'invalid-payload', 'no-adapter'].includes(flag))

    if (unsupported) issues.push('The rank plan format is unsupported.')
    else if (status === 'ahead') issues.push('The rank plan is from a later game time.')
    else if (!complete || payload.rankIds.length !== ranks.length || links.length !== ranks.length || ranks.some(({ RankID }, index) => payload.rankIds[index] !== RankID || links[index].type !== 'rank' || links[index].id !== RankID || links[index].status !== 'linked')) issues.push('The saved ranks do not match the current rank ladder.')

    plans.push({ id: record.uuid, name: unsupported ? record.uuid : payload.name, profileId: unsupported ? null : payload.profileId, weights: issues.length ? null : payload.weights, shares: issues.length ? null : payload.shares, issues })
  }

  return plans
}

export const saveRankScenario = async (repository, scope, ranks, { name, profileId, weights, shares }) => {
  if (!validLadder(ranks)) throw new Error('The rank ladder is incomplete or out of order.')
  const payload = { name: typeof name === 'string' ? name.trim() : '', type: ranks[0].RankType, profileId, weights, rankIds: ranks.map((rank) => rank.RankID), shares }
  const problems = validate(payload)

  if (problems.length) throw new Error(problems[0])

  // Take the inputs before waiting for this tab's write lock.
  payload.weights = weights.slice()
  payload.shares = shares.slice()
  const links = ranks.map((rank) => ({ type: 'rank', id: rank.RankID, fingerprint: identity(rank) }))
  const target = { ...scope }

  if (!(await repository.writable(target.campaignId))) throw new Error('The campaign is read-only in this tab.')

  return repository.create(target, {
    kind: KIND,
    policy: 'branch',
    payload,
    links,
    precondition(entries) {
      if (entries.some((entry) => entry.record.association.policy === 'branch' && entry.payload.type === payload.type && entry.payload.name === payload.name)) throw new Error('The plan name is already in use for this service on this branch.')
    },
  })
}
