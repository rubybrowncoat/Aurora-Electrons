// The exports of the shared hierarchies on the Commanders page: the naval administration (utilities/naval-hierarchy.js) and the ground formations (utilities/ground-formations.js), each as a CSV with one row per entry, as a Markdown document and as an SVG drawing. All walk the model from its top-level entries, so an entry appears once, under its parent, and an entry whose parent is missing, foreign or in a loop is a top-level entry that says so. Nothing is invented: a name or holder the save does not give is an empty cell, a post whose holders cannot be told is `not settled` or `not read`, never `vacant`, and the notes list only what the model reports.
//
// The Markdown document is titled with the empire's name and holds the organisation twice: as a Mermaid flowchart of its units (every admin command; the formations that head other formations), which GitHub and Obsidian draw with nothing installed, and as a list of every entry nested under its parent. The list is indented four spaces a level, which nests the same in every Markdown reader, the CommonMark ones and those that need four spaces alike. A branch (a unit and everything under it) is exported the same way as a document of its own, so an organisation too large for one Mermaid diagram is drawn a branch at a time.
//
// The SVG file draws the units of the Mermaid flowchart, the same boxes under the same names (`diagramUnits`), at any number, for the whole organisation or a branch. It has no list: the entries that are not units are in the other two.

import { csvCell } from './csv-cell'
import { fileSlug } from './file-slug'
import { hierarchySvg } from './hierarchy-svg'
import { navalOrderOfBattle } from './naval-order-of-battle'
import { POSTS } from './commanders'

export const HIERARCHY_TREES = ['naval', 'ground']

const TREE_NAMES = { naval: 'Naval command structure', ground: 'Ground command structure' }
const TREE_FILES = { naval: 'naval-structure', ground: 'ground-structure' }
const TREE_NOUNS = { naval: 'naval command structure', ground: 'ground command structure' }
const LIST_TITLES = { naval: 'Commands, fleets and ships', ground: 'Formations' }
const UNIT_NOUNS = { naval: ['admin command', 'admin commands'], ground: ['formation that heads others', 'formations that head others'] }
const UNIT_LEGENDS = { naval: 'Each admin command with the commander serving in it; an arrow leads to the commands under it.', ground: 'Each formation that heads other formations with its commander; an arrow leads to the formations under it.' }
const DRAWING_LEGENDS = { naval: 'each with the commander serving in it. A line leads to the commands under it, and a dashed box is a vacant post. Fleets and ships are listed in the CSV and Markdown exports.', ground: 'each with its commander. A line leads to the formations under it, and a dashed box is a vacant post. Formations that head no others are listed in the CSV and Markdown exports.' }

// The most units the Mermaid diagram draws. Past it the chart is too dense to read, and Mermaid's default configuration (`maxEdges`) refuses a flowchart of more than 500 arrows.
export const DIAGRAM_LIMIT = 150

// The indentation of one level of the list.
const LEVEL = '    '

// The columns of the CSV, in order.
const DETAILS = ['Hull or class summary', 'Parasites', 'System', 'Symbol', 'Echelon', 'Units']
export const HIERARCHY_COLUMNS = ['Tree', 'Game ID', 'Race ID', 'Kind', 'ID', 'Name', 'Shipping line', 'Senior CO', 'Depth', 'Path', 'Path IDs', 'Parent kind', 'Parent ID', 'Parent state', 'Post', 'Holder ID', 'Holder', 'Vacancy', 'Anchor', 'Note', ...DETAILS]

// The columns of numbers, which are never guarded against a spreadsheet formula.
const NUMBER_COLUMNS = new Set(['Game ID', 'Race ID', 'ID', 'Depth', 'Parent ID', 'Holder ID'])

// The problems that are about the structure or the posts, which the Note column and the outline list by kind.
const NOTE_KINDS = new Set(['orphan-parent', 'foreign-parent', 'parent-unknown', 'parent-cycle', 'post-shared', 'shipping-line-unknown', 'sub-fleet-unknown', 'sub-fleet-cycle'])

const VACANCIES = { held: 'held', vacant: 'vacant', shared: 'several holders', unread: 'not read', none: 'not a post' }

// Why a unit is drawn at the top when it is not one by its own parent link, by the state of that link.
const TOP_REASONS = {
  orphan: ({ kind, id }) => `Parent ${kind} ${id} is not in the save`,
  foreign: ({ kind, id }) => `Parent ${kind} ${id} belongs to another race or game`,
  unknown: () => 'Parent not stored in the save',
  cycle: ({ kind, id }) => `In a loop of parents, cut here; its own parent is ${kind} ${id}`,
}

const POST_OF_KIND = { formation: POSTS[5], command: POSTS[12], ship: POSTS[1] }

// The model as a list of entries in a common shape: { key, kind, id, name, parent: { kind, id, state }, children (keys), anchor (kind), post, problems }, with `roots` (keys).
const entriesOf = (model, tree) => {
  if (tree === 'naval') {
    return { entries: model.byKey, roots: model.roots }
  }

  const entries = new Map()

  model.formations.forEach((node) => {
    entries.set(`formation:${node.id}`, { key: `formation:${node.id}`, kind: 'formation', id: node.id, name: node.name, parent: { kind: node.parent.id === null ? null : 'formation', id: node.parent.id, state: node.parent.state }, children: node.children.map((id) => `formation:${id}`), anchor: node.anchor, post: node.post, problems: node.problems })
  })

  return { entries, roots: model.roots.map((id) => `formation:${id}`) }
}

// The rows of an export: one per entry, each walked from its top-level entry in tree order with its path from the top. `model` is a supported model of `tree` ('naval' or 'ground').
export const hierarchyRows = (model, tree) => {
  const { entries, roots } = entriesOf(model, tree)
  const rows = []
  const stack = roots.slice().reverse().map((key) => ({ key, path: [] }))

  while (stack.length) {
    const { key, path } = stack.pop()
    const entry = entries.get(key)
    const here = [...path, entry]
    const holders = entry.post.holders
    const anchor = entry.anchor ? entry.anchor.kind : ''

    rows.push({
      Tree: tree,
      'Game ID': model.GameID,
      'Race ID': model.RaceID,
      Kind: entry.kind,
      ID: entry.id,
      Name: entry.name,
      'Shipping line': entry.shippingLine ? 'yes' : '',
      'Senior CO': entry.seniorCO === true ? 'yes' : entry.seniorCO === false ? 'no' : '',
      Depth: path.length,
      Path: here.map((step) => step.name ?? '').join(' / '),
      'Path IDs': here.map((step) => step.key).join('/'),
      'Parent kind': entry.parent.kind,
      'Parent ID': entry.parent.id,
      'Parent state': entry.parent.state,
      Post: entry.post.state === 'none' ? '' : POST_OF_KIND[entry.kind],
      'Holder ID': holders.map((holder) => holder.id).join('; '),
      Holder: holders.map((holder) => holder.name ?? '').join('; '),
      Vacancy: VACANCIES[entry.post.state],
      Anchor: anchor,
      Note: entry.problems.filter((problem) => NOTE_KINDS.has(problem.kind)).map((problem) => problem.kind).join('; '),
    })

    for (let index = entry.children.length - 1; index >= 0; index--) {
      stack.push({ key: entry.children[index], path: here })
    }
  }

  return rows
}

// Elements of different species can belong to the same class. An unknown count leaves the whole class total unknown.
const formationUnits = (elements) => {
  const classes = new Map()

  for (const { classId, className, size, units } of elements) {
    const group = classes.get(classId) || { name: className || (classId ? `class ${classId} (not read)` : 'class not read'), units: 0, mass: 0 }

    group.units = units === null || group.units === null ? null : group.units + units
    group.mass = size === null || group.units === null ? -1 : size * group.units
    classes.set(classId, group)
  }

  return Array.from(classes.values()).sort((a, b) => b.mass - a.mass || a.name.localeCompare(b.name)).map(({ name, units }) => `${units ?? 'not read'} ${name}`).join('; ') || 'not read'
}

// Export options change the list and its paths, never the tree being browsed or the units drawn in a diagram.
const exportModel = (model, tree, options) => (tree === 'naval' && model.orderOfBattle ? navalOrderOfBattle(model, options) : model)

const exportRows = (model, tree, part = null) => {
  const all = hierarchyRows(model, tree)
  const rows = part ? all.slice(part.start, part.end) : all

  for (const row of rows) {
    if (tree === 'ground') {
      const { organisation, elements } = model.byId.get(row.ID)

      row.Symbol = organisation.symbol.value?.label ?? 'not read'
      row.Echelon = organisation.echelon.value?.label ?? 'not read'
      row.Units = formationUnits(elements)
    } else {
      const entry = model.byKey.get(`${row.Kind}:${row.ID}`)

      row['Hull or class summary'] = entry.shipSummary
      row.Parasites = entry.parasites
      row.System = entry.system
    }
  }

  return rows
}

export const hierarchyCsv = (model, tree, options = {}) => {
  const line = (row) => HIERARCHY_COLUMNS.map((column) => csvCell(row[column], { guard: !NUMBER_COLUMNS.has(column) })).join(',')
  const rows = exportRows(exportModel(model, tree, options), tree)

  return `${[HIERARCHY_COLUMNS.join(','), ...rows.map(line)].join('\n')}\n`
}

// A text made safe to read as Markdown: a line break is a space, and a character Markdown reads as markup (a backslash, a backtick, `*`, `_`, brackets, angle brackets, `|`, `#`, `&`) is escaped, as is a list marker or a number with a full stop at the start.
export const markdownText = (value) => String(value ?? '').replace(/\s*[\r\n]+\s*/g, ' ').replace(/[\\`*_[\]<>|#&]/g, (character) => `\\${character}`).replace(/^(\s*)([+-])/, '$1\\$2').replace(/^(\s*\d+)([.)])/, '$1\\$2')

const counted = (count, one, many) => `${count} ${count === 1 ? one : many}`

const navalCounts = ({ commands, fleets, subFleets, ships, shipsOmitted }) => {
  const sub = subFleets === undefined ? '' : subFleets === null ? 'sub-fleets not read, ' : `${counted(subFleets, 'sub-fleet', 'sub-fleets')}, `

  return `${counted(commands, 'command', 'commands')}, ${counted(fleets, 'fleet', 'fleets')}, ${sub}${shipsOmitted ? 'ships omitted' : counted(ships, 'ship', 'ships')}`
}

// One line on what a supported model holds: the entries, the entries left out (the shipping lines' fleets and ships, unless they are listed), the posts and the problems.
export const hierarchySummary = (model, tree) => {
  const { summary } = model
  const posts = summary.posts
  const postText = model.holders.read ? `, posts: ${posts.held} held, ${posts.vacant} vacant, ${posts.shared} with several holders` : ', serving commanders not read'

  if (tree === 'ground') {
    return `${counted(summary.formations, 'formation', 'formations')}${postText}; ${counted(summary.orphans + summary.foreignParents + summary.unknownParents, 'unresolved parent link', 'unresolved parent links')}, ${counted(summary.cycles, 'loop', 'loops')}`
  }

  const civilianShips = summary.shipsOmitted ? '' : ` and ${counted(summary.civilian.ships, 'shipping-line ship', 'shipping-line ships')}`
  const lineText = `${counted(summary.civilian.fleets, 'shipping-line fleet', 'shipping-line fleets')}${civilianShips} ${model.shippingLines ? 'included' : 'left out'}`

  return `${navalCounts(summary)}${postText}; ${lineText}; ${counted(summary.orphans + summary.foreignParents + summary.unknownParents, 'unresolved parent link', 'unresolved parent links')}, ${counted(summary.cycles, 'loop', 'loops')}`
}

// A unit of the diagram and a branch that can be exported on its own: an admin command of the naval tree, or a formation that heads other formations.
const isUnit = (entry, tree) => (tree === 'naval' ? entry.kind === 'command' : entry.children.length > 0)

// Every entry in tree order as { entry, depth }, without the paths of `hierarchyRows`, whose length grows with the square of the depth.
const placesOf = (model, tree) => {
  const { entries, roots } = entriesOf(model, tree)
  const places = []
  const stack = roots.slice().reverse().map((key) => ({ entry: entries.get(key), depth: 0 }))

  while (stack.length) {
    const place = stack.pop()

    places.push(place)
    place.entry.children.slice().reverse().forEach((key) => stack.push({ entry: entries.get(key), depth: place.depth + 1 }))
  }

  return places
}

const labelOf = ({ kind, id, name }) => name || `${kind} ${id}`

// The branch headed by the entry `key`, from `places` (of `placesOf`): the entry and every one after it that is deeper, where they start and end, and the names of the entries above it from the top. Null when the entry is not there.
const branchOf = (places, key) => {
  const start = places.findIndex((place) => place.entry.key === key)

  if (start === -1) {
    return null
  }

  const { depth } = places[start]
  const after = places.findIndex((place, index) => index > start && place.depth <= depth)
  const end = after === -1 ? places.length : after
  const above = []

  for (let index = start - 1, wanted = depth - 1; index >= 0 && wanted >= 0; index--) {
    if (places[index].depth === wanted) {
      above.push(labelOf(places[index].entry))
      wanted -= 1
    }
  }

  return { places: places.slice(start, end), start, end, depth, above: above.reverse() }
}

// The branches of a supported model that can be exported on their own, in tree order: each unit with its key, kind, id, name, its path from the top (names joined by ' / '), the names of the entries above it (every one a unit: a command's parent is a command, a formation's parent heads it), its depth, and the entries and the units of its branch, itself included (the units are what its diagram draws).
export const hierarchyBranches = (model, tree) => {
  const { entries } = entriesOf(model, tree)
  const branches = []
  const open = []

  hierarchyRows(model, tree).forEach((row) => {
    while (open.length && open[open.length - 1].depth >= row.Depth) {
      open.pop()
    }

    const entry = entries.get(`${row.Kind}:${row.ID}`)
    const unit = isUnit(entry, tree)

    open.forEach((branch) => {
      branch.entries += 1
      branch.units += unit ? 1 : 0
    })

    if (unit) {
      const branch = { key: entry.key, kind: entry.kind, id: entry.id, name: entry.name, path: row.Path, above: open.map((item) => item.name || `${item.kind} ${item.id}`).join(' / '), depth: row.Depth, entries: 1, units: 1 }

      branches.push(branch)
      open.push(branch)
    }
  })

  return branches
}

// One line on what a branch holds: where it sits, its entries by kind and its posts. `text` makes a name safe for the document it stands in.
const branchSummary = (model, tree, branch, text) => {
  const kinds = (kind) => branch.places.filter(({ entry }) => entry.kind === kind).length
  const posts = (state) => branch.places.filter(({ entry }) => entry.post.state === state).length
  const postText = model.holders.read ? `, posts: ${posts('held')} held, ${posts('vacant')} vacant, ${posts('shared')} with several holders` : ', serving commanders not read'
  const place = branch.above.length ? `under ${text(branch.above.join(' / '))}` : 'at the top'
  const subFleets = model.summary.subFleets == null ? model.summary.subFleets : kinds('sub-fleet')
  const counts = tree === 'ground' ? counted(kinds('formation'), 'formation', 'formations') : navalCounts({ commands: kinds('command'), fleets: kinds('fleet'), subFleets, ships: kinds('ship'), shipsOmitted: model.summary.shipsOmitted })

  return `A branch of the ${TREE_NOUNS[tree]}, ${place}: ${counts}${postText}`
}

// The title and the summary of the document of a supported model, or of its branch `part` (null for the whole), for the empire named `empire`. `text` makes a name safe for the document.
const headOf = (model, tree, empire, part, text) => {
  const name = String(empire ?? '').trim()
  const ids = name ? '' : `Game ${model.GameID}, race ${model.RaceID}: `

  if (part) {
    const { entry } = part.places[0]

    return { title: `${name ? `${text(name)}: ` : ''}${text(labelOf(entry))} (${entry.kind} ${entry.id})`, summary: `${ids}${branchSummary(model, tree, part, text)}.` }
  }

  return { title: name ? `${text(name)}: ${TREE_NOUNS[tree]}` : TREE_NAMES[tree], summary: `${ids}${hierarchySummary(model, tree)}.` }
}

// A text made safe to stand in a quoted Mermaid label: a line break is a space, and a character that would end the label, start an entity or markup, start a directive (`%%{init: …}%%`, which Mermaid reads even inside a label) or close the Markdown fence (a quote, `#`, `%`, angle brackets, `&`, a backtick) is written as Mermaid's entity code for it.
export const mermaidText = (value) => String(value ?? '').replace(/\s*[\r\n]+\s*/g, ' ').replace(/["#%<>&`]/g, (character) => `#${character.charCodeAt(0)};`)

// The units a diagram draws of `places` (of `placesOf`, the whole organisation or a branch), in tree order, with the plain text of each: { key, name, serving (every commander serving in the post, or what is known of it), state (of the post), parent (the key of the unit it is under, null at the top of the diagram), reason (why its own parent link does not place it, null where it does) }.
const diagramUnits = (tree, places) => {
  const units = places.map(({ entry }) => entry).filter((entry) => isUnit(entry, tree))
  const drawn = new Set(units.map((entry) => entry.key))

  return units.map(({ key, kind, id, name, parent, post }) => {
    const above = parent.state === 'resolved' ? `${parent.kind}:${parent.id}` : null
    const reason = TOP_REASONS[parent.state]

    return { key, name: labelOf({ kind, id, name }), serving: post.holders.length ? post.holders.map((holder) => holder.name || String(holder.id)).join(', ') : VACANCIES[post.state], state: post.state, parent: drawn.has(above) ? above : null, reason: reason ? reason(parent) : null }
  })
}

// The organisation, or the branch (`whole` false), as the lines of a Mermaid flowchart of its units (`diagramUnits`): each with its name and who serves in its post, and an arrow from each unit to each unit under it. Past DIAGRAM_LIMIT units a sentence says so in place of the chart and points to the branches, and an organisation with no unit has no diagram.
const diagramLines = (tree, units, whole) => {
  if (!units.length) {
    return []
  }

  if (units.length > DIAGRAM_LIMIT) {
    return ['', '## Organisation', '', `The ${whole ? 'organisation' : 'branch'} has ${counted(units.length, ...UNIT_NOUNS[tree])}, more than the ${DIAGRAM_LIMIT} one diagram draws legibly, so none is drawn; the list below holds every entry. Export a branch ${whole ? 'of it' : 'within it'} on its own to draw that branch.`]
  }

  const ids = new Map(units.map((unit, index) => [unit.key, `n${index + 1}`]))
  const nodes = units.map((unit) => `  ${ids.get(unit.key)}["${mermaidText(unit.name)}<br>${mermaidText(unit.serving)}"]`)
  const arrows = units.flatMap((unit) => units.filter((under) => under.parent === unit.key).map((under) => `  ${ids.get(unit.key)} --> ${ids.get(under.key)}`))

  return ['', '## Organisation', '', UNIT_LEGENDS[tree], '', '```mermaid', 'flowchart LR', ...nodes, ...arrows, '```']
}

// The Markdown document of a supported model for the empire named `empire` (the race's title; without one the game and the race are named by id): the title, the summary, the diagram of the organisation, one bullet per entry nested under its parent (with the post, the holders and the notes), then the loops and the serving commanders whose post is not an entry. With `branch` (the key of a unit, as `hierarchyBranches` gives it) the document is that branch alone: titled with the branch, placed under the entries above it, its own diagram and its entries nested from the branch down; null when the model has no such entry.
export const hierarchyMarkdown = (source, tree, empire = '', branch = null, options = {}) => {
  const model = exportModel(source, tree, options)
  const places = placesOf(model, tree)
  const part = branch === null ? null : branchOf(places, branch)

  if (branch !== null && !part) {
    return null
  }

  const rows = exportRows(model, tree, part)
  const base = part ? part.depth : 0
  const head = headOf(model, tree, empire, part, markdownText)
  const title = model.summary.shipsOmitted ? 'Commands and fleets' : LIST_TITLES[tree]
  const lines = [`# ${head.title}`, '', head.summary, ...diagramLines(tree, diagramUnits(tree, part ? part.places : places), !part), '', `## ${title}`, '']

  rows.forEach((row) => {
    const label = row.Name === null || row.Name === '' ? `${row.Kind} ${row.ID}` : markdownText(row.Name)
    const holder = row['Holder ID'] === '' ? '' : `, held by ${row.Holder === '' ? row['Holder ID'] : `${markdownText(row.Holder)} (${row['Holder ID']})`}`
    const post = row.Post === '' ? '' : ` — ${row.Post}: ${row.Vacancy}${holder}`
    const top = row.Depth > 0 || row.Anchor === 'root' ? '' : `, ${row.Anchor}`
    const notes = row.Note === '' ? '' : ` — ${row.Note.split('; ').map((note) => `\`${note}\``).join(' ')}`
    const line = row['Shipping line'] === '' ? '' : ', shipping line'
    const senior = row['Senior CO'] === 'yes' ? ', Senior CO' : ''
    const details = DETAILS.filter((column) => row[column]).map((column) => `${column}: ${markdownText(row[column])}`).join('; ')

    lines.push(`${LEVEL.repeat(row.Depth - base)}- ${label} (${row.Kind} ${row.ID}${line}${senior}${top})${post}${notes}${details ? `. ${details}` : ''}`)
  })

  if (part) {
    return `${lines.join('\n')}\n`
  }

  if (model.cycles.length) {
    lines.push('', '## Loops', '')
    model.cycles.forEach((cycle) => lines.push(`- ${cycle.members.join(', ')}, cut at ${cycle.cutAt}`))
  }

  const strays = tree === 'naval' ? model.summary.strayHolders.command + model.summary.strayHolders.ship : model.summary.strayHolders

  if (strays) {
    lines.push('', `${counted(strays, 'serving commander holds', 'serving commanders hold')} a post that is not in this outline.`)
  }

  return `${lines.join('\n')}\n`
}

// The SVG drawing of a supported model, or of its branch, under the same title and summary as the Markdown; null when the model has no such entry, or no unit to draw.
const hierarchyDrawing = (model, tree, empire, branch) => {
  const places = placesOf(model, tree)
  const part = branch === null ? null : branchOf(places, branch)
  const units = branch !== null && !part ? [] : diagramUnits(tree, part ? part.places : places)

  return units.length ? hierarchySvg({ ...headOf(model, tree, empire, part, (name) => name), legend: `Drawn: ${counted(units.length, ...UNIT_NOUNS[tree])}, ${DRAWING_LEGENDS[tree]}`, units }) : null
}

const FORMATS = {
  csv: { type: 'text/csv', extension: 'csv', text: (model, tree, _empire, _branch, options) => hierarchyCsv(model, tree, options) },
  markdown: { type: 'text/markdown', extension: 'md', text: hierarchyMarkdown },
  svg: { type: 'image/svg+xml', extension: 'svg', text: hierarchyDrawing },
}

// The text, the file name and the type of an export of a supported model: `format` is 'csv', 'markdown' or 'svg'. Each is named for the empire (`empire`, the race's title, made a file name by `fileSlug`), and for the game and the race by id when there is no name to use. With `branch` (a unit's key) the Markdown or the SVG is that branch, named with its kind and id after the structure; null when the model has no such entry, and for an SVG with no unit to draw. The CSV is always the whole structure.
export const hierarchyExport = (model, tree, format, empire = '', branch = null, options = {}) => {
  const { type, extension, text: textOf } = FORMATS[format]
  const slug = fileSlug(empire)
  const prefix = slug ? `${slug}-${TREE_FILES[tree]}` : `${TREE_FILES[tree]}-g${model.GameID}-r${model.RaceID}`
  const part = format === 'csv' ? null : branch
  const text = textOf(model, tree, empire, part, options)

  if (text === null) {
    return null
  }

  return { text, fileName: `${prefix}${part === null ? '' : `-${part.replace(':', '-')}`}.${extension}`, type }
}
