// The command structure of the Commanders page as a tree that folds: the rows of `hierarchyRows` (utilities/hierarchy-export.js, one per entry in tree order, each with its `Depth`, its `key` (the path of ids from the top) and its post `state`) indexed once, then the rows a reader sees for the branches that are open, or for a search, which shows each match with every entry above it. A branch is always whole and in one place: its rows follow its head, deeper than it, and a folded head hides exactly the rows of its branch.

// The kinds a branch's counts name, in order: the entries, and the colonies that group ground formations (`placeRows`), whose fleets and ships are counted as fleets and ships.
export const STRUCTURE_KINDS = ['command', 'colony', 'fleet', 'ship', 'formation']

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

// The kinds of the rows that group the top-level ground formations by where they are, outermost first. They are not entries of the structure: they hold no post and the exports leave them out.
export const PLACE_KINDS = ['system', 'colony', 'fleet', 'ship', 'place']

const byName = (a, b) => String(a.name ?? '').localeCompare(String(b.name ?? '')) || a.id - b.id

// The steps of the groups a top-level formation sits under, from its location (utilities/ground-formations.js `locate`): its system, then its colony, or the fleet and the ship that hold it. A system that is not stored is the group of id 0; a ship with no fleet in the save sits under its system with no fleet step; a formation stored neither at a colony nor aboard a ship is under the one group of kind `place`.
const placeSteps = (location) => {
  if (!location || (location.kind !== 'colony' && location.kind !== 'ship')) {
    return [{ kind: 'place', id: 0, name: 'No colony or ship' }]
  }

  const system = location.system ? { kind: 'system', id: location.system.id, name: location.system.name ?? `System ${location.system.id}` } : { kind: 'system', id: 0, name: 'System not stored' }

  if (location.kind === 'colony') {
    return [system, { kind: 'colony', id: location.population.id, name: location.population.name ?? `Colony ${location.population.id}` }]
  }

  const fleet = location.fleet ? [{ kind: 'fleet', id: location.fleet.id, name: location.fleet.name ?? `Fleet ${location.fleet.id}` }] : []

  return [system, ...fleet, { kind: 'ship', id: location.ship.id, name: location.ship.name ?? `Ship ${location.ship.id}` }]
}

// The ground rows (`rows` of `hierarchyRows` with `key` and `state`, in tree order) with their top-level formations grouped under where they are: a system, then a colony, or a fleet and a ship, each a row of its own that folds (Kind the place's kind, `state` 'none', `place` true), with the formations' branches whole under the innermost group, one level deeper and keyed by the group's key before their own. `locationOf(row)` gives the location of a top-level formation's row. Groups follow one another by kind (colonies before fleets, the system not stored and the formations with no place last) and then by name; the formations keep their order.
export const placeRows = (rows, locationOf) => {
  const top = { children: new Map(), branches: [] }

  for (let at = 0; at < rows.length;) {
    let end = at + 1

    while (end < rows.length && rows[end].Depth > rows[at].Depth) {
      end++
    }

    let group = top

    placeSteps(locationOf(rows[at])).forEach((step) => {
      const key = `${step.kind}:${step.id}`

      if (!group.children.has(key)) {
        group.children.set(key, { ...step, key: group === top ? `place:${key}` : `${group.key}/place:${key}`, children: new Map(), branches: [] })
      }

      group = group.children.get(key)
    })
    group.branches.push(rows.slice(at, end))
    at = end
  }

  const out = []
  const order = (a, b) => (a.kind === 'place') - (b.kind === 'place') || (a.kind === 'system' && b.kind === 'system' ? (a.id === 0) - (b.id === 0) : 0) || PLACE_KINDS.indexOf(a.kind) - PLACE_KINDS.indexOf(b.kind) || byName(a, b)
  const emit = (group, depth) => {
    ;[...group.children.values()].sort(order).forEach((child) => {
      out.push({ Kind: child.kind, ID: child.id, Name: child.name, Depth: depth, Holder: '', Vacancy: '', Note: '', key: child.key, state: 'none', place: true })
      emit(child, depth + 1)
    })
    group.branches.forEach((branch) => branch.forEach((row) => out.push({ ...row, Depth: row.Depth + depth, key: `${group.key}/${row.key}` })))
  }

  emit(top, 0)

  return out
}
