import { POSTS } from './commanders'
import { csvLine } from './csv-cell'
import { loadRankPosts, rankPosts } from './rank-posts'

export const loadRankPreview = async (database, { GameID, RaceID }, type) => {
  const [posts, [ranks], [counts]] = await Promise.all([
    loadRankPosts(database, { GameID, RaceID }, type),
    database.query(`select RankID, RankName, RankAbbrev, Priority, RankType from FCT_Ranks where GameID = ${GameID} and RaceID = ${RaceID} and RankType = ${type} order by Priority, RankID`),
    database.query(`select count(*) as excluded from FCT_Commander where GameID = ${GameID} and RaceID = ${RaceID} and CommanderType = ${type} and (RetireStatus <> 0 or Prisoner <> 0 or Deceased <> 0)`),
  ])

  return Object.freeze({ type, ranks, posts, excluded: counts[0].excluded })
}

export const rankShape = (ranks, shape) => ranks.map((_, i) => shape === 'equal' ? 1 : 2 ** i)

export const validShare = (n) => Number.isInteger(n) && n >= 0 && n <= 1000000

// Largest remainders keep the roster whole. Equal fractions favour the junior rank rather than forcing a senior post on a tiny service.
export const rankQuotas = (count, shares) => {
  const total = shares.reduce((sum, n) => sum + n, 0)

  if (!total || !shares.every((n) => validShare(n) && Number.isSafeInteger(n * count))) return null
  const quotas = shares.map((share) => Math.floor(count * share / total))
  const seats = count - quotas.reduce((sum, n) => sum + n, 0)

  if (seats) {
    const order = shares.map((share, i) => ({ i, remainder: count * share % total })).sort((a, b) => b.remainder - a.remainder || b.i - a.i)

    for (let i = 0; i < seats; i++) quotas[order[i].i]++
  }
  return quotas
}

export const ladderIssue = ({ ranks, type }) => {
  if (!ranks.length) return 'No ranks are defined for this service.'
  if (new Set(ranks.map((rank) => rank.RankID)).size !== ranks.length || ranks.some((rank, index) => !Number.isSafeInteger(rank.RankID) || rank.RankID <= 0 || rank.RankType !== type || rank.Priority !== index + 1 || !rank.RankName?.trim())) return 'The rank ladder has a missing, repeated or mismatched rank. The preview needs one rank at each priority, starting at 1.'

  return null
}

const meets = (rank, priority, exact) => exact ? rank.Priority === priority : rank.Priority <= priority

const impact = ({ current, target }, post) => {
  if (post?.issue || !current || !post?.before || !post.after) return 'Unknown'
  const before = meets(current, post.before, post.exact)
  const after = meets(target, post.after, post.exact)

  return after ? before ? 'Meets rank' : 'Now meets rank' : before ? 'New mismatch' : 'Still mismatched'
}

// These are necessary bounds for covering fixed posts, not a feasibility claim for commands whose requirements change with their subordinates.
const shortages = (buckets) => {
  const issues = []
  let need = 0
  let available = 0
  let largestGap = 0

  for (const { rank, exact, minimum, target } of buckets) {
    need += exact + minimum
    available += target
    if (exact > target) issues.push(`${rank.RankName}: ${exact === 1 ? '1 post needs' : `${exact} posts need`} this exact rank, but the target has ${target}.`)
    if (need - available > largestGap) {
      largestGap = need - available
      if (exact <= target) issues.push(`${rank.RankName} or higher: ${need === 1 ? '1 post needs' : `${need} posts need`} these ranks, but the target has ${available}.`)
    }
  }
  return issues
}

export const rankPreview = (context, ranking, shares) => {
  const problem = ladderIssue(context) || ranking.issues[0]

  if (problem) return { problem }
  const { ranks, type, posts } = context
  const { rows } = ranking
  const quotas = rankQuotas(rows.length, shares)

  if (!quotas || quotas.length !== ranks.length) return { problem: 'Enter a whole share from 0 to 1,000,000 for every rank. At least one share must be positive.' }
  const buckets = ranks.map((rank, i) => ({ rank, actual: 0, target: quotas[i], exact: 0, minimum: 0 }))
  const byId = new Map(buckets.map((bucket) => [bucket.rank.RankID, bucket]))
  const assignments = []
  let unknown = 0
  let changed = 0
  let review = 0
  let failed = 0
  let unresolved = 0

  for (const bucket of buckets) {
    for (let n = 0; n < bucket.target; n++) {
      const { person, score, position } = rows[assignments.length]
      const actual = byId.get(person.RankID)
      const current = actual?.rank || null
      const target = bucket.rank
      const change = current ? current.Priority - target.Priority : null

      if (actual) actual.actual++
      else unknown++
      if (change) changed++
      assignments.push({ person, position, score, current, target, change })
    }
  }

  const requirements = rankPosts(posts, type, ranks, assignments)

  for (const row of assignments) {
    if (row.person.CommandType === 0) continue
    const post = requirements.get(row.person.CommanderID)

    row.post = post
    row.status = impact(row, post)
    row.review = !!row.change || row.status !== 'Meets rank' || post.before !== post.after
    if (row.review) review++
    if (row.status === 'New mismatch') failed++
    if (row.status === 'Unknown') unresolved++
    if (post?.fixed && post.after && !post.issue) {
      const bucket = buckets[post.after - 1]

      if (post.exact) bucket.exact++
      else bucket.minimum++
    }
  }

  return { assignments, buckets, changed, unknown, review, failed, unresolved, shortages: shortages(buckets) }
}

export const postName = (person) => [POSTS[person.CommandType] || `Post ${person.CommandType}`, person.AssignmentName].filter(Boolean).join(' · ')

export const rankCsv = (preview, profile, weights, shares, excluded) => {
  const lines = [csvLine(['Hypothetical rank preview', profile.name, 'Excluded', excluded]), csvLine(['Bonus', 'Weight'])]

  profile.terms.forEach((term, i) => lines.push(csvLine([term.name, weights[i]])))
  lines.push(csvLine(['Missing bonus value', profile.fallback]), csvLine(['Priority', 'Rank', 'Share', 'Actual', 'Target', 'Change']))
  preview.buckets.forEach(({ rank, actual, target }, i) => lines.push(csvLine([rank.Priority, rank.RankName, shares[i], actual, target, target - actual])))
  lines.push(csvLine(['Unknown current rank', preview.unknown]))
  for (const issue of preview.shortages) lines.push(csvLine(['Fixed post shortage', issue]))
  lines.push(csvLine(['Order', 'Officer ID', 'Officer', 'Score', 'Current', 'Proposed', 'Levels gained', 'Post', 'Post ID', 'Required priority before', 'Required priority after', 'Exact priority', 'Rank check', 'Issue']))
  for (const { person, position, score, current, target, change, post, status } of preview.assignments) {
    lines.push(csvLine([position, person.CommanderID, person.Name, score, current?.RankName, target.RankName, change, postName(person), person.CommandID, post?.before, post?.after, post?.exact, status, post?.issue]))
  }
  return lines.join('\r\n')
}
