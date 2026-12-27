import builtIn from './events-data'

export const workingFile = 'EventColours.csv'

export function eventGroups (rows) {
  const types = new Map(builtIn.map(([id, category, name]) => [id, { id, category, name }]))
  for (const { EventTypeID: id, Description } of rows) {
    const category = types.get(id)?.category || 'Other'
    types.set(id, { id, category, name: (Description || '').trim() })
  }
  const groups = new Map()
  for (const type of types.values()) {
    if (!type.name || type.name.toLowerCase() === 'message continued') {
      continue
    }
    if (!groups.has(type.category)) {
      groups.set(type.category, { name: type.category, events: [] })
    }
    groups.get(type.category).events.push(type)
  }
  const byName = (a, b) => a.name.localeCompare(b.name, 'en')
  for (const group of groups.values()) {
    group.events.sort(byName)
  }
  return [...groups.values()].sort(byName)
}

export const eventDefaults = ({ StandardTextColour, Background }) => ({ foreground: StandardTextColour.slice(0, 7).toLowerCase(), background: Background.slice(0, 7).toLowerCase() })

// The Events window expects signed ARGB integers but always paints the colours opaque.
const rgb = (n) => `#${(n & 0xffffff).toString(16).padStart(6, '0')}`
const argb = (colour) => parseInt(colour.slice(1), 16) | 0xff000000
const integer = (field) => /^[+-]?\d+$/.test(field) && Number(field) >= -2147483648 && Number(field) <= 2147483647

export function importEvents (text, ids, defaults) {
  const colours = {}
  let skipped = 0
  for (const line of text.split(/\r\n?|\n/)) {
    if (!line.trim()) {
      continue
    }
    const fields = line.split(',', 3).map((s) => s.trim())
    if (fields.length !== 3 || !fields.every(integer)) {
      skipped++
      continue
    }
    const [id, background, foreground] = fields.map(Number)
    colours[id] = { foreground: rgb(foreground), background: rgb(background) }
  }
  const known = ids.filter((id) => colours[id]).length
  if (!known) {
    throw new Error('No matching event colours. Each row needs an event ID, a background and a foreground as signed integers.')
  }
  // Retain valid unlisted IDs, including continuation rows, for round trips.
  for (const id of ids) {
    colours[id] ??= defaults
  }
  return { colours, known, filled: ids.length - known, skipped }
}

export function exportEvents (colours) {
  return Object.keys(colours).sort((a, b) => a - b).map((id) => `${id},${argb(colours[id].background)},${argb(colours[id].foreground)}\r\n`).join('')
}

export function selectEvent (ids, selected, anchor, id, { ctrlKey, metaKey, shiftKey }) {
  const add = ctrlKey || metaKey
  const next = new Set(add ? selected : [])
  const from = ids.indexOf(anchor)
  if (shiftKey && from >= 0) {
    const to = ids.indexOf(id)
    for (let i = Math.min(from, to); i <= Math.max(from, to); i++) {
      next.add(ids[i])
    }
  } else {
    anchor = id
    if (!next.delete(id)) {
      next.add(id)
    }
  }
  return { selected: next, anchor }
}
