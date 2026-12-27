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

const pair = (background, foreground) => ({ foreground: rgb(foreground), background: rgb(background) })

// Keep absence distinct from an explicit override equal to the current theme.
export async function playerPalettes (database) {
  const [rows] = await database.query(`SELECT g.GameID, g.GameName, r.RaceID, r.RaceName, c.EventTypeID, c.AlertColour, c.TextColour
    FROM FCT_Game g JOIN FCT_Race r ON g.GameID = r.GameID
    LEFT JOIN FCT_EventColour c ON c.GameID = r.GameID AND c.RaceID = r.RaceID AND c.EventTypeID IN (SELECT EventTypeID FROM DIM_EventType)
    WHERE r.NPR = 0 AND r.SpecialNPRID = 0
    ORDER BY g.GameName, g.GameID, r.RaceName, r.RaceID`)
  const palettes = new Map()
  for (const { GameID, GameName, RaceID, RaceName, EventTypeID, AlertColour, TextColour } of rows) {
    const value = `${GameID}:${RaceID}`
    if (!palettes.has(value)) {
      palettes.set(value, { value, text: `${GameName} (${GameID}) / ${RaceName} (${RaceID})`, colours: {} })
    }
    if (EventTypeID === null) continue
    const palette = palettes.get(value)
    if (![EventTypeID, AlertColour, TextColour].every((n) => Number.isInteger(n) && integer(n)) || palette.colours[EventTypeID]) {
      palette.unavailable = true
    } else {
      palette.colours[EventTypeID] = pair(AlertColour, TextColour)
    }
  }
  return [...palettes.values()]
}

export function importEvents (text, ids) {
  const colours = {}
  const duplicates = []
  const invalid = []
  let number = 0
  for (const line of text.split(/\r\n?|\n/)) {
    number++
    if (!line.trim()) {
      continue
    }
    const fields = line.split(',', 3).map((s) => s.trim())
    if (fields.length !== 3 || !fields.every(integer)) {
      invalid.push(number)
      continue
    }
    const [id, background, foreground] = fields.map(Number)
    if (colours[id]) duplicates.push({ id, line: number })
    colours[id] = pair(background, foreground)
  }
  const known = ids.filter((id) => colours[id]).length
  if (!known) {
    throw new Error(`No matching event colours. Unlisted IDs: ${Object.keys(colours).length}. Invalid lines: ${invalid.length}. Each row needs an event ID, a background and a foreground as signed integers.`)
  }
  const listed = new Set(ids)
  const unlisted = Object.keys(colours).map(Number).filter((id) => !listed.has(id))
  return { colours, known, filled: ids.length - known, skipped: invalid.length, invalid, duplicates, unlisted }
}

export function compareEvents (events, from, against, defaults, targetDefaults = defaults) {
  return events.map(({ id, name }) => {
    const source = from[id] || defaults
    const target = against[id] || targetDefaults
    const foreground = source.foreground !== target.foreground
    const background = source.background !== target.background
    return { id, name, source, target, foreground, background, different: foreground || background, sourceDefault: !from[id], targetDefault: !against[id] }
  })
}

export function changedEvents (colours, baseline, ids, defaults) {
  const listed = new Set(ids)
  return Object.keys(colours).map(Number).filter((id) => {
    const previous = baseline[id] || (listed.has(id) && defaults)
    return !previous || previous.foreground !== colours[id].foreground || previous.background !== colours[id].background
  })
}

export function exportEvents (colours, ids = Object.keys(colours)) {
  return Array.from(ids).sort((a, b) => a - b).map((id) => `${id},${argb(colours[id].background)},${argb(colours[id].foreground)}\r\n`).join('')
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
