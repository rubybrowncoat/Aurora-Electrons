// Who holds a post, for the hierarchies that list posts (the ground formations, the naval admin commands and the ships): the serving commanders of a race whose `CommandType` is the kind of post and whose `CommandID` is the post. The serving test is the roster's (`SERVING_COMMANDER` of utilities/commanders.js), so a retired, dead or captured commander never holds a post.
//
// A post is in one state:
// - `held`: one or more serving commanders. More than one is `shared`, which the game never makes and the save can still hold.
// - `vacant`: no serving commander.
// - `unread`: the caller did not request commanders, so nothing is said of the post.
// - `none`: the thing is not a post (a fleet).

import { SERVING_COMMANDER } from './commanders'

// Serving holders of the requested posts in this game and race.
export const holderSql = ({ GameID, RaceID }, commandTypes) => {
  if (!Number.isInteger(GameID) || !Number.isInteger(RaceID) || !commandTypes.every(Number.isInteger)) {
    throw new TypeError('The post holders are read for a game, a race and post types given as whole numbers')
  }

  return `select FCT_Commander.CommanderID, FCT_Commander.Name, FCT_Commander.CommandType, FCT_Commander.CommandID from FCT_Commander where FCT_Commander.GameID = ${GameID} and FCT_Commander.RaceID = ${RaceID} and FCT_Commander.CommandType in (${commandTypes.join(', ')}) and ${SERVING_COMMANDER} order by FCT_Commander.CommanderID`
}

// Serving holders by post ID, or null when the rows were not read.
export const holderIndex = (rows, commandType) => {
  if (rows === undefined || rows === null) {
    return null
  }

  const index = new Map()

  rows.filter((row) => row.CommandType === commandType).forEach((row) => {
    const holders = index.get(row.CommandID) || []

    holders.push({ id: row.CommanderID, name: row.Name ?? null })
    index.set(row.CommandID, holders)
  })

  index.forEach((holders) => holders.sort((a, b) => a.id - b.id))

  return index
}

// The state of the post `id`: { state, holders }. `index` is null for commanders that were not read.
export const postOf = (index, id) => {
  if (index === null) {
    return { state: 'unread', holders: [] }
  }

  const holders = index.get(id) || []

  return { state: holders.length > 1 ? 'shared' : holders.length ? 'held' : 'vacant', holders }
}

// A thing that is not a post.
export const notAPost = () => ({ state: 'none', holders: [] })

// Several serving holders of one post.
export const postProblems = (post) => [
  ...(post.state === 'shared' ? [{ kind: 'post-shared', message: `The post has ${post.holders.length} serving commanders: ${post.holders.map((holder) => holder.id).join(', ')}` }] : []),
]

// The serving holders in the index whose post is not among `ids` (a Set of post ids): commanders who hold a post this model does not list.
export const strayHolders = (index, ids) => (index === null ? 0 : Array.from(index.entries()).filter(([id, entry]) => entry.length && !ids.has(id)).reduce((sum, [, entry]) => sum + entry.length, 0))

// The posts of a model counted by state: { held, vacant, shared, unread }, over the nodes that are posts.
export const postCounts = (nodes) => {
  const counts = { held: 0, vacant: 0, shared: 0, unread: 0 }

  nodes.forEach((node) => {
    if (node.post.state !== 'none') {
      counts[node.post.state]++
    }
  })

  return counts
}
