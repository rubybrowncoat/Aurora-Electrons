import { createHash } from 'node:crypto'
import { eachBatch } from './theme-storage-files'
import { accepts, checkContent, checkImage, FILE_LIMIT, folder, IMAGE_AREAS, IMAGE_LIMIT, key, text, TEXT_LIMIT, themeError } from './theme-storage-policy'
import { readOriginals, ZIP_LIMIT } from './theme-storage-zip'

export const BACKUPS = 'ATM/Backups'
export const ORIGINALS = 'Originals.zip'
export const LEGACY = 'ATM/IconBackups'
export const CONFIG_BACKUP = 'AuroraConfig.xml.bak'
export const backupFolder = (area) => `${BACKUPS}/${area}`
export const digest = (bytes) => createHash('sha256').update(bytes).digest('hex')
const absent = () => ({ status: 'absent', date: null, size: null, coverage: {}, message: '' })
const installation = (date, backup) => ({ kind: 'installation', date, backup })

export function unpack (bytes) {
  try {
    return readOriginals(bytes)
  } catch (error) {
    throw themeError('ARCHIVE_CORRUPT', `Cannot use ${BACKUPS}/${ORIGINALS}. ${error.message}`)
  }
}

// Keep only hashes, not the combined live, original and backup snapshots, while scanning the installation.
export async function inspectTheme ({ files, history, usage, list, read, validateIcon }) {
  const date = new Date().toISOString()
  const errors = []
  const report = (area, error, state) => {
    if (error.code === 'REVOKED') throw error
    const { message, code = 'UNVERIFIED' } = error
    errors.push({ area, code, message })
    if (state) {
      state.status = code === 'ARCHIVE_CORRUPT' || code === 'CORRUPT' ? 'corrupt' : 'unverified'
      state.message = message
    }
  }
  const inspect = async (area, work, fallback, state) => {
    try {
      return await work()
    } catch (error) {
      report(area, error, state)
      return fallback
    }
  }
  const records = await inspect('History', () => history.read(), [])
  if (history.warning()) report('History', new Error(history.warning()))
  const archive = { ...absent(), complete: false }
  const originals = new Map()
  await inspect(ORIGINALS, async () => {
    const info = await files.info(BACKUPS, ORIGINALS)
    archive.revision = info?.stamp ?? null
    if (!info) return
    archive.size = info.size
    archive.date = info.date
    const bytes = await files.read(BACKUPS, ORIGINALS, ZIP_LIMIT)
    if (!bytes || info.stamp !== await files.stamp(BACKUPS, ORIGINALS)) throw themeError('STALE', 'Archive changed during inspection.')
    const { snapshot, complete } = unpack(bytes)
    archive.status = 'valid'
    archive.complete = complete
    for (const [area, entries] of snapshot) {
      archive.coverage[area] = entries.size
      originals.set(area, new Map([...entries].map(([name, data]) => [name, digest(data)])))
    }
  }, null, archive)
  const legacy = await inspect('Placeholders', async () => {
    const bytes = await files.read('ATM', 'Placeholders.txt', TEXT_LIMIT)
    return bytes && new Set(text(bytes).split('\n').map((line) => line.trim().toLowerCase()).filter((line) => /^[a-f\d]{32}$/.test(line)))
  }, null)

  const folders = []
  for (const area of IMAGE_AREAS) {
    const references = await usage(area)
    const backup = absent()
    const rows = new Map()
    const row = (name) => {
      const id = key(name)
      if (!rows.has(id)) rows.set(id, { name, size: null, date: null, hash: null, originalHash: null, backupHash: null, unavailable: false, placeholder: false, origin: null })
      return rows.get(id)
    }
    for (const [name, hash] of originals.get(area) || []) row(name).originalHash = hash
    for (const { name } of references.files) row(name)
    const markers = await inspect(area, async () => {
      const bytes = await read('Meta', `placeholders-${area}.json`)
      return bytes && JSON.parse(text(bytes))
    }, null)
    const scan = async (dir, state) => {
      if (!await files.directory(dir)) return true
      const names = await files.names(dir, (name) => accepts(area, name))
      if (names.length > FILE_LIMIT) throw themeError('LIMIT', `Too many images in ${dir}.`)
      if (state) {
        state.size = 0
        state.coverage[area] = 0
        state.status = names.length ? 'valid' : 'absent'
      }
      await eachBatch(names, async (name) => {
        const file = row(name)
        if (!state) file.unavailable = true
        await inspect(`${dir}/${name}`, async () => {
          const info = await files.info(dir, name)
          const bytes = await files.read(dir, name, IMAGE_LIMIT)
          if (!info || !bytes || info.stamp !== await files.stamp(dir, name)) throw themeError('STALE', `${name} changed during inspection.`)
          if (state) {
            state.size += info.size
            if (!state.date || info.date > state.date) state.date = info.date
            try {
              checkImage(name, bytes)
            } catch (error) {
              throw themeError('CORRUPT', error.message)
            }
            state.coverage[area]++
            file.backupHash = digest(bytes)
          } else {
            const hash = digest(bytes)
            const matched = hash === file.originalHash ? installation(archive.date, `${BACKUPS}/${ORIGINALS}`) : null
            const origin = history.origin(records, area, name, hash) || matched
            const known = markers?.[name.toLowerCase()]
            const placeholder = origin?.kind === 'placeholder' || (Array.isArray(known) && known.includes(hash)) || Boolean(legacy?.size && legacy.has(createHash('md5').update(bytes).digest('hex')))
            Object.assign(file, { name, size: info.size, date: info.date, hash, origin, placeholder })
            file.format = checkImage(name, bytes)
            file.unavailable = false
          }
        }, null, state)
      })
      return true
    }
    const available = await inspect(area, () => scan(folder(area)), false)
    await inspect(backupFolder(area), () => scan(backupFolder(area), backup), null, backup)
    if (!available) {
      for (const file of rows.values()) file.unavailable = true
    }
    folders.push({ area, backup, usage: references, files: [...rows.values()] })
  }

  async function single (area, name, directory, source) {
    const backup = absent()
    const result = { name, hash: null, backupHash: null, backup, origin: null }
    await inspect(`${directory}/${source}`, async () => {
      let info = await files.info(directory, source)
      if (!info && area === 'Icons') {
        directory = LEGACY
        info = await files.info(directory, source)
      }
      if (!info) return
      backup.size = info.size
      backup.date = info.date
      const bytes = await files.read(directory, source, TEXT_LIMIT)
      if (!bytes || info.stamp !== await files.stamp(directory, source)) throw themeError('STALE', `${source} changed during inspection.`)
      try {
        checkContent(area, name, bytes, validateIcon)
      } catch (error) {
        throw themeError('CORRUPT', error.message)
      }
      backup.status = 'valid'
      backup.coverage[area] = 1
      result.backupHash = digest(bytes)
    }, null, backup)
    const available = await inspect(`${area}/${name}`, async () => {
      const bytes = await read(area, name)
      if (!bytes) return true
      result.hash = digest(bytes)
      if (area === 'Icons') {
        const matched = result.hash === result.backupHash ? installation(backup.date, `${directory}/${source}`) : null
        result.origin = history.origin(records, area, name, result.hash) || matched
        validateIcon(bytes)
      }
      return true
    }, false)
    result.unavailable = !available || ['corrupt', 'unverified'].includes(backup.status)
    return result
  }
  const xml = await single('Config', 'AuroraConfig.xml', '', CONFIG_BACKUP)
  const icons = []
  const names = new Map()
  for (const area of ['IconBackups', 'Icons']) {
    for (const name of await inspect(area, () => list(area), [])) names.set(key(name), name)
  }
  await eachBatch([...names.values()], async (name) => icons.push(await single('Icons', name, folder('IconBackups'), name)))
  icons.sort((a, b) => a.name.localeCompare(b.name))
  const recoveries = []
  const found = await inspect(BACKUPS, () => files.names(BACKUPS, (name) => /^(?:Restore-recovery|Backup-recovery|Originals-damaged)-[a-f0-9-]+\.zip$/i.test(name)), [])
  for (const name of found) {
    await inspect(name, async () => {
      const info = await files.info(BACKUPS, name)
      if (info) recoveries.push({ name, size: info.size, date: info.date })
    })
  }
  return { date, archive, folders, xml, icons, recoveries, history: records, errors }
}
