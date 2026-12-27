// Conditions, default awards and name vocabulary: Aurora Theme Manager, Scott Carter (MIT).
import data from './medals-data.json'

const GROUPS = ['Ship combat', 'Ground combat', 'Exploration', 'Salvage and engineering', 'Research', 'Service', 'Other']
const TYPES = [null, [2, 'Star systems'], [2, 'Alien ruins'], [0, 'Damage suffered'], [0, 'Hostile ships'], [0, 'Commercial shipping'], [0, 'Hostile missiles'], [0, 'Military shipping'], [0, 'Damage suffered'], [0, 'Damage suffered'], [1, 'Hostile ground forces'], [2, 'System bodies with minerals'], [2, 'Jump points'], [4, 'Research points'], [4, 'Research projects'], [5, 'Years of service'], [1, 'Boarding combat'], [2, 'Habitable worlds'], [1, 'Combat drops (formation)'], [1, 'Combat drops (transport)'], [3, 'Abandoned installations'], [3, 'Salvage'], [3, 'Jump point stabilization'], [2, 'Ancient constructs']]

export function medalGroups (conditions = data.conditions) {
  const groups = GROUPS.map((name) => ({ name, parts: new Map() }))
  for (const row of conditions.slice().sort((a, b) => a.order - b.order || a.id - b.id)) {
    const [group, part] = TYPES[row.type] || [6, `Type ${row.type}`]
    const { parts } = groups[group]
    if (!parts.has(part)) {
      parts.set(part, { name: part, rows: [] })
    }
    parts.get(part).rows.push(row)
  }
  return groups.filter((group) => group.parts.size).map(({ name, parts }) => {
    const sections = [...parts.values()].sort((a, b) => Number(a.rows.length > 1) - Number(b.rows.length > 1) || a.rows[0].order - b.rows[0].order || a.name.localeCompare(b.name))
    return { name, sections, rows: sections.flatMap((part) => part.rows) }
  })
}

const clean = (value) => String(value || '').replace(/,/g, '').replace(/[\r\n]/g, ' ').trim()
const integer = (value) => /^[+-]?\d+$/.test(value) && Number(value) >= -2147483648 && Number(value) <= 2147483647
export const medalFile = (value) => typeof value === 'string' && !/[\\/:*?"<>|,\r\n]/.test(value) && /.+\.(png|jpe?g|bmp|gif|tiff?)$/i.test(value)

// Aurora splits on literal commas. An unknown condition stops the importer advancing to the next field.
export function readMedals (csv, conditions) {
  const known = new Set(conditions.map((c) => c.id))
  const awards = {}
  let skipped = 0
  let duplicates = 0
  const issues = []
  const report = (line, reason, id) => {
    if (issues.length < 100) {
      issues.push({ line, reason, id })
    }
  }
  for (const [index, line] of csv.split(/\r\n?|\n/).entries()) {
    if (!line.trim()) {
      continue
    }
    const [name, description, abbreviation, points, multiple, file, ...ids] = line.split(',').map((field) => field.trim())
    if (!name || !integer(points) || !medalFile(file) || !/^[yn]$/i.test(multiple) || !ids.length) {
      report(index + 1, 'Invalid definition')
      skipped++
      continue
    }
    for (const id of ids) {
      if (!integer(id) || !known.has(+id)) {
        report(index + 1, 'Unknown condition', id.slice(0, 40))
        skipped++
        continue
      }
      if (awards[+id]) {
        report(index + 1, 'Repeated condition', +id)
        duplicates++
      }
      awards[+id] = { name, description, abbreviation, points: +points, multiple: /^y$/i.test(multiple), file }
    }
  }
  return { awards, skipped, duplicates, issues }
}

export function medalDefaults (conditions, csv) {
  const native = csv && readMedals(csv, conditions).awards
  const defaults = native && Object.keys(native).length ? native : readMedals(data.defaults.join('\n'), conditions).awards
  for (const { id, description, order } of conditions) {
    if (!defaults[id]) {
      defaults[id] = { name: clean(description), description: clean(description), abbreviation: '', points: order, multiple: false, file: `${id}.png` }
    }
  }
  return defaults
}

const validAward = (award) => !!clean(award.name) && integer(award.points) && medalFile(award.file)
const fields = { name: 'Name', description: 'Description', abbreviation: 'Abbreviation', points: 'Points', multiple: 'Multiple awards', file: 'Ribbon' }

export function medalReview (conditions, current, incoming, defaults, files) {
  const available = files && new Set(files.map((file) => file.toLowerCase()))
  const required = new Map()
  const rows = conditions.map(({ id, description }) => {
    const award = incoming[id] || defaults[id]
    const before = current[id]
    const changes = []
    for (const [key, label] of Object.entries(fields)) {
      if (String(before[key]) !== String(award[key])) {
        changes.push(`${label}: ${before[key]} → ${award[key]}`)
      }
    }
    const key = award.file.toLowerCase()
    const invalid = !validAward(award)
    if (!invalid) {
      required.set(key, award.file)
    }
    return { id, description, award, changes, invalid, defaulted: !incoming[id], missing: available ? !available.has(key) : null }
  })
  const pictures = [...required.values()].sort()
  return { rows, pictures, missing: available && pictures.filter((file) => !available.has(file.toLowerCase())), changed: rows.filter((r) => r.changes.length).length, invalid: rows.filter((r) => r.invalid).length, filled: rows.filter((r) => r.defaulted).length }
}

export function medalCSV (awards, conditions) {
  const rows = conditions.filter((c) => awards[c.id]).sort((a, b) => awards[b.id].points - awards[a.id].points || a.id - b.id)
  return rows.map(({ id, description }) => {
    const award = awards[id]
    if (!validAward(award)) {
      throw new Error(`${description}: enter a name, whole points and a ribbon filename.`)
    }
    return [clean(award.name), clean(award.description), clean(award.abbreviation), +award.points, award.multiple ? 'Y' : 'N', award.file, id].join(',') + '\r\n'
  }).join('')
}

export const medalConditionsSQL = 'SELECT MedalConditionID AS id, MeasurementType AS type, DisplayOrder AS `order`, Description AS description FROM DIM_MedalCondition'
export const medalPlayersSQL = `SELECT g.GameID, r.RaceID, g.GameName, r.RaceName, COUNT(*) AS medals
  FROM FCT_Game g JOIN FCT_Race r ON g.GameID = r.GameID JOIN FCT_RaceMedals m ON m.GameID = r.GameID AND m.RaceID = r.RaceID
  WHERE r.NPR = 0 AND r.SpecialNPRID = 0 GROUP BY g.GameID, r.RaceID ORDER BY g.GameName, r.RaceName`

export function playerMedalsSQL ({ GameID, RaceID }) {
  if (!Number.isSafeInteger(GameID) || !Number.isSafeInteger(RaceID)) {
    throw new TypeError('Invalid game or race.')
  }
  return `SELECT m.MedalID, m.MedalName, m.MedalDescription, m.Abbreviation, m.MedalPoints, m.MultipleAwards, m.MedalFileName, a.MedalConditionID
    FROM FCT_RaceMedals m JOIN FCT_Race r ON m.GameID = r.GameID AND m.RaceID = r.RaceID
    LEFT JOIN FCT_MedalConditionAssignment a ON m.GameID = a.GameID AND m.MedalID = a.MedalID
    WHERE m.GameID = ${GameID} AND m.RaceID = ${RaceID} AND r.NPR = 0 AND r.SpecialNPRID = 0 ORDER BY m.MedalID`
}

export function gameMedals (rows, conditions) {
  const known = new Set(conditions.map((c) => c.id))
  const awards = {}
  const users = {}
  let skipped = 0
  let duplicates = 0
  for (const row of rows) {
    const file = (row.MedalFileName || '').trim().split(/[\\/]/).pop()
    const id = row.MedalConditionID
    if (medalFile(file)) {
      const key = file.toLowerCase()
      if (!users[key]) {
        users[key] = []
      }
      users[key].push(row.MedalName)
    }
    if (!known.has(id) || !medalFile(file)) {
      skipped++
      continue
    }
    if (awards[id]) {
      duplicates++
    }
    awards[id] = { name: clean(row.MedalName), description: clean(row.MedalDescription), abbreviation: clean(row.Abbreviation), points: row.MedalPoints, multiple: !!row.MultipleAwards, file }
  }
  return { awards, users, skipped, duplicates }
}

const forms = [['Ribbon', 'Badge'], ['Medal', 'Commendation Medal'], ['Star'], ['Cross'], ['Order', 'Cross']]
const adjectives = [[''], [''], ['', 'Meritorious ', 'Valorous '], ['Distinguished ', 'Superior ', 'Exemplary '], ['Supreme ', 'Grand ', 'Stellar ', 'Exalted ']]
const pick = (list) => list[Math.floor(Math.random() * list.length)]

function abbreviationFor (name, taken) {
  const words = name.toUpperCase().replace(/'S/g, '').split(' ').filter((word) => !['OF', 'THE', 'AND'].includes(word))
  const initials = words.map((word) => word[0]).join('')
  const stem = words.length === 2 ? words[0].slice(0, 2) + words[1][0] : initials.slice(0, 3)
  const candidates = [stem, initials.slice(0, 6), ...[2, 3, 4].map((n) => stem.slice(0, 2) + words[words.length - 1].slice(0, n))]
  let suffix = 2
  let code = candidates.find((code) => code.length >= 3 && !taken.has(code))
  while (!code || taken.has(code)) {
    code = stem + suffix++
  }
  taken.add(code)
  return code
}

export function medalNames (conditions, awards, ids) {
  const targets = new Set(ids)
  const names = new Set()
  const abbreviations = new Set()
  const ladders = new Map()
  const edits = {}
  for (const { type, id } of conditions) {
    if (!ladders.has(type)) {
      ladders.set(type, [])
    }
    ladders.get(type).push(id)
    if (!targets.has(id)) {
      names.add(awards[id].name.toUpperCase())
      abbreviations.add(awards[id].abbreviation.toUpperCase())
    }
  }
  for (const [type, ladder] of ladders) {
    const [themes, orders] = data.themes[type] || [['Merit', 'Service', 'Achievement'], ['Golden Star', 'Steadfast']]
    const theme = pick(themes)
    ladder.forEach((id, rank) => {
      if (!targets.has(id)) {
        return
      }
      const level = ladder.length === 1 ? 2 : ladder.length === 2 ? 1 + rank * 2 : Math.round(4 * rank / (ladder.length - 1))
      let name
      let attempt = 0
      do {
        const form = pick(forms[level])
        const base = form === 'Order' ? `Order of the ${pick(orders)}` : pick(adjectives[level]) + (attempt < 12 ? theme : pick(themes)) + ' ' + form
        name = attempt < 36 ? base : `${base} ${attempt - 34}`
        attempt++
      } while (names.has(name.toUpperCase()) || awards[id].name === name)
      names.add(name.toUpperCase())
      edits[id] = { name, abbreviation: abbreviationFor(name, abbreviations) }
    })
  }
  return edits
}
