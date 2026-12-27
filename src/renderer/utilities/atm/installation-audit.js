import { CONFIG_NAME } from '../aurora-palette'
import { compareConfig, parseConfig } from './config'
import { iconState } from './icons'
import { digest, inspectImages } from './images'

const imageFilters = { missing: 'Missing required', modified: 'Modified', added: 'Added', removed: 'Removed', duplicate: 'Duplicate files', repaired: 'Repaired', placeholder: 'Placeholders', used: 'Known use', unreferenced: 'Unreferenced', unknown: 'Unknown', unavailable: 'Unavailable' }
const toolbarFilters = { modified: 'Modified', missing: 'Missing', original: 'Original', unverified: 'No baseline', unavailable: 'Unavailable' }
const labels = { catalogue: 'Catalogue', generated: 'Generated', imported: 'Imported', custom: 'Custom', placeholder: 'Placeholder', installation: 'First snapshot', repair: 'Repair', unknown: 'Unidentified' }
export const originLabel = (origin) => labels[origin?.kind] || labels.unknown
export const when = (date) => new Date(date).toLocaleString()
export const metadata = ({ size, date }) => [size == null ? '' : `${size.toLocaleString()} bytes`, date && when(date)].filter(Boolean).join(' · ')

export function destination (root, path) {
  const separator = root.includes('\\') ? '\\' : '/'
  return `${root.replace(/[/\\]$/, '')}${separator}${path.replaceAll('/', separator)}`
}

function summarize (area, rows, labels, backup, usage) {
  const counts = { installed: 0 }
  const fields = Object.keys(labels)
  for (const field of fields) counts[field] = 0
  for (const row of rows) {
    if (row.hash) counts.installed++
    const states = []
    for (const field of fields) {
      if (!row[field]) continue
      counts[field]++
      states.push(labels[field])
    }
    row.status = states.join(' · ')
  }
  const filters = [{ value: 'all', text: `All entries (${rows.length})` }, ...fields.map((value) => ({ value, text: `${labels[value]} (${counts[value]})` }))]
  return { area, rows, counts, filters, backup, usage }
}

export function inventory ({ archive, folders, icons }) {
  const groups = folders.map((folder) => {
    const rows = inspectImages(folder, archive)
    const seen = new Set(rows.map(({ name }) => name.toLowerCase()))
    for (const entry of folder.files) {
      if (!seen.has(entry.name.toLowerCase()) && !entry.hash && (entry.unavailable || entry.originalHash || entry.backupHash)) rows.push({ ...entry, users: [] })
    }
    for (const row of rows) {
      row.removed = !!row.originalHash && !row.hash && !row.unavailable
    }
    return summarize(folder.area, rows, imageFilters, folder.backup, folder.usage)
  })
  const toolbar = icons.map((icon) => {
    const state = iconState({ available: !icon.unavailable && ['absent', 'valid'].includes(icon.backup.status), missing: !icon.hash, hasBackup: !!icon.backupHash, original: icon.hash === icon.backupHash })
    return { ...icon, [state]: true }
  })
  groups.push(summarize('Icons', toolbar, toolbarFilters))
  return groups
}

export async function readAuditFile (workspace, area, name, hash) {
  const bytes = await workspace.read(area, name)
  if (!bytes || await digest(bytes) !== hash) throw new Error(`${name} changed after the scan. Refresh the audit.`)
  return bytes
}

// Read both files without advancing the editor's expected version, even if the draft has no installation base.
export async function auditConfig (workspace, xml) {
  const errors = []
  async function load (name, hash) {
    if (!hash) return null
    try {
      const parsed = parseConfig(await readAuditFile(workspace, 'Config', name, hash))
      if (parsed.blank) throw new Error('Empty configuration.')
      return parsed.theme
    } catch (error) {
      errors.push(`${name}: ${error.message}`)
      return null
    }
  }
  const disk = await load(CONFIG_NAME, xml.hash)
  const backup = await load(`${CONFIG_NAME}.bak`, xml.backupHash)
  return { disk, backup, errors, changes: disk && backup ? compareConfig(backup, disk) : [] }
}
