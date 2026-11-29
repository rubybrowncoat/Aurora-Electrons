// The command structure of the Commanders page as a tree that folds: the rows of `hierarchyRows` (utilities/hierarchy-export.js, one per entry in tree order, each with its `Depth`, its `key` (the path of ids from the top) and its post `state`) indexed once, then the rows a reader sees for the branches that are open, or for a search, which shows each match with every entry above it. A branch is always whole and in one place: its rows follow its head, deeper than it, and a folded head hides exactly the rows of its branch.

// The kinds of entry, in the order a branch's counts name them.
export const STRUCTURE_KINDS = ['command', 'fleet', 'ship', 'formation']

const emptyCounts = () => ({ entries: 0, kinds: { command: 0, fleet: 0, ship: 0, formation: 0 }, posts: { held: 0, shared: 0, vacant: 0, unknown: 0, unread: 0 } })

// The index of `rows`: for each row (by place) the place of its parent (-1 at the top) and the place just past its branch, the counts of what lies below each head (null for a row with nothing below: { entries, kinds by kind, posts by state, a post's own state never counted for itself; a row that is not a post (`none`) is no post, and a post in a state other than the five is counted unknown, never dropped }), and the place of each entry by its entry key (`command:12`, as the branch picker names it).
export const treeIndex = (rows) => {
  const size = rows.length
  const parent = new Int32Array(size).fill(-1)
  const end = new Int32Array(size)
  const open = []
  const byEntry = new Map()

  rows.forEach((row, at) => {
    while (open.length && rows[open[open.length - 1]].Depth >= row.Depth) {
      end[open.pop()] = at
    }

    parent[at] = open.length ? open[open.length - 1] : -1
    open.push(at)
    byEntry.set(`${row.Kind}:${row.ID}`, at)
  })
  open.forEach((at) => {
    end[at] = size
  })

  const below = new Array(size).fill(null)

  for (let at = size - 1; at >= 0; at--) {
    const up = parent[at]

    if (up !== -1) {
      const sum = below[up] || (below[up] = emptyCounts())
      const row = rows[at]
      const mine = below[at]

      sum.entries += 1
      sum.kinds[row.Kind] = (sum.kinds[row.Kind] || 0) + 1

      if (row.state !== 'none') {
        sum.posts[Object.prototype.hasOwnProperty.call(sum.posts, row.state) ? row.state : 'unknown'] += 1
      }

      if (mine) {
        sum.entries += mine.entries
        Object.keys(mine.kinds).forEach((kind) => { sum.kinds[kind] = (sum.kinds[kind] || 0) + mine.kinds[kind] })
        Object.keys(mine.posts).forEach((state) => { sum.posts[state] += mine.posts[state] })
      }
    }
  }

  return { rows, parent, end, below, byEntry }
}

// Whether the row at `at` heads a branch (has rows below it).
export const isHead = (index, at) => index.end[at] > at + 1

// The places of the rows from `from` up to `to` that show when the heads whose keys are in `open` (a Set) are open, appended to `shown`.
const unfold = (index, open, from, to, shown) => {
  let at = from

  while (at < to) {
    shown.push(at)
    at = isHead(index, at) && !open.has(index.rows[at].key) ? index.end[at] : at + 1
  }

  return shown
}

// The places of the rows that show, in tree order, when the heads whose keys are in `open` are open.
export const visibleRows = (index, open) => unfold(index, open, 0, index.rows.length, [])

// Whether a row matches the text of a search (already trimmed and in lower case): its name or the names of its holders hold it.
export const matchesSearch = (row, needle) => String(row.Name ?? '').toLowerCase().includes(needle) || String(row.Holder ?? '').toLowerCase().includes(needle)

// The rows that show for the search `query`: each row that matches, with every row above it, which is open whatever `open` says (its other rows hidden); a match with no match below it is shown with its branch as `open` folds it. { shown: places in tree order, matches: how many rows match, forced: the places held open for a match below }, or null when the query is blank.
export const searchRows = (index, query, open) => {
  const needle = String(query ?? '').trim().toLowerCase()

  if (!needle) {
    return null
  }

  const { rows, parent, end } = index
  const mark = new Uint8Array(rows.length)
  let matches = 0

  rows.forEach((row, at) => {
    if (matchesSearch(row, needle)) {
      mark[at] |= 1
      matches += 1

      for (let up = parent[at]; up !== -1 && !(mark[up] & 2); up = parent[up]) {
        mark[up] |= 2
      }
    }
  })

  const shown = []
  const forced = new Set()
  let at = 0

  while (at < rows.length) {
    if (!mark[at]) {
      at = end[at]
    } else if (mark[at] & 2) {
      shown.push(at)
      forced.add(at)
      at += 1
    } else {
      shown.push(at)

      if (isHead(index, at) && open.has(rows[at].key)) {
        unfold(index, open, at + 1, end[at], shown)
      }

      at = end[at]
    }
  }

  return { shown, matches, forced }
}

// The places of the rows above the row at `at`, from the top.
export const ancestorsOf = (index, at) => {
  const above = []

  for (let up = index.parent[at]; up !== -1; up = index.parent[up]) {
    above.unshift(up)
  }

  return above
}

// The keys of every head.
export const headKeys = (index) => index.rows.filter((_row, at) => isHead(index, at)).map((row) => row.key)

// The keys of the heads open when the tree is first shown: every admin command of the naval tree (its fleets folded, so their ships are hidden), and none of the ground formations.
export const defaultOpen = (index, tree) => (tree === 'naval' ? index.rows.filter((row, at) => row.Kind === 'command' && isHead(index, at)).map((row) => row.key) : [])
