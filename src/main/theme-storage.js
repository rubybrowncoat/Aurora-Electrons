import { createHash, randomUUID } from 'node:crypto'
import { eachBatch, themeFiles } from './theme-storage-files'
import { accepts, checkContent, checkImage, FILE_LIMIT, folder, FOLDERS, IMAGE_AREAS, IMAGE_LIMIT, key, medalCSV, raster, sizeCheck, SNAPSHOT_LIMIT, text, TEXT_LIMIT } from './theme-storage-policy'
import { originalsZip, readOriginals, ZIP_LIMIT } from './theme-storage-zip'

export const WATCH_AREAS = FOLDERS

const BACKUPS = 'ATM/Backups'
const ORIGINALS = 'Originals.zip'
const LEGACY = 'ATM/IconBackups'
const CONFIG_BACKUP = 'AuroraConfig.xml.bak'
const backupFolder = (area) => `${BACKUPS}/${area}`
const imageArea = (area) => {
  if (!IMAGE_AREAS.includes(area)) { throw new Error('Expected an image folder') }
  return area
}

function buffer (value) {
  if (!(value instanceof Uint8Array) || !(value.buffer instanceof ArrayBuffer)) { throw new TypeError('Expected file bytes') }
  return Buffer.from(value.buffer, value.byteOffset, value.byteLength)
}

function expected (opts) {
  if (opts.createOnly === true || opts.previous === null) { return null }
  if (opts.previous !== undefined) { return buffer(opts.previous) }
}

// The workspace serializes this whole service per canonical Aurora directory, including initialization.
export async function openThemeStorage ({ root, assertCurrent, references, validateIcon, backupDatabases }) {
  const files = await themeFiles({ root, assertCurrent, backupDatabases })
  const inUse = async (area) => new Set((await references(area)).map(key))
  let archiveStamp
  let configSaved = false
  let configStamp = await files.stamp('', CONFIG_BACKUP)

  async function list (area) {
    const dir = folder(area)
    return await files.names(dir, (name) => accepts(area, name))
  }

  async function read (area, name) {
    const dir = folder(area)
    if (typeof name === 'string' && medalCSV(area, name)) { return await files.read(dir, name, TEXT_LIMIT) }
    if (!accepts(area, name)) { throw new Error('Invalid theme file name') }
    return await files.read(dir, name, raster(area) ? IMAGE_LIMIT : TEXT_LIMIT)
  }

  async function requireOriginals () {
    if (!archiveStamp || await files.stamp(BACKUPS, ORIGINALS) !== archiveStamp) {
      throw new Error('Originals.zip has changed or is missing. Check the backup and reopen the folder.')
    }
  }

  async function writeConfig (name, bytes, previous) {
    if (previous === undefined) { throw new Error('Reload the configuration before editing') }
    if (configSaved || !previous || !text(previous).trim() || previous.equals(bytes)) {
      return await files.save('', name, bytes, previous, TEXT_LIMIT)
    }
    const current = await read('Config', name)
    if (!current?.equals(previous)) { throw new Error('Configuration changed outside the editor') }
    const old = await read('Config', CONFIG_BACKUP)
    if (await files.stamp('', CONFIG_BACKUP) !== configStamp) { throw new Error('Configuration backup changed outside the editor') }
    const change = await files.prepare('', name, bytes, previous, TEXT_LIMIT)
    try {
      await files.save('', CONFIG_BACKUP, current, old, TEXT_LIMIT)
      try {
        await change.publish()
        configSaved = true
      } catch (error) {
        await files.save('', CONFIG_BACKUP, old, current, TEXT_LIMIT)
        configStamp = await files.stamp('', CONFIG_BACKUP)
        throw error
      }
    } finally {
      await change.discard()
    }
  }

  async function writeIcon (name, bytes, previous) {
    if (previous === undefined) { throw new Error('Reload the icon before editing') }
    const backup = await read('IconBackups', name)
    if (backup) { validateIcon(backup) }
    if (previous === null) {
      if (!backup?.equals(bytes)) { throw new Error('A missing icon can only be restored from its backup') }
    } else if (!backup) {
      const current = await read('Icons', name)
      if (!current?.equals(previous)) { throw new Error('Icon changed outside the editor') }
      validateIcon(current)
      await files.save(folder('IconBackups'), name, current, null, TEXT_LIMIT)
    }
    await files.save(folder('Icons'), name, bytes, previous, TEXT_LIMIT)
  }

  async function edit (area, name, bytes, opts) {
    const dir = folder(area)
    if (!accepts(area, name)) { throw new Error('Invalid theme file name') }
    const previous = expected(opts)
    const image = IMAGE_AREAS.includes(area)
    const limit = raster(area) ? IMAGE_LIMIT : TEXT_LIMIT
    if (previous) { sizeCheck(previous.length, limit) }
    if (bytes === null && ['Config', 'Icons', 'IconBackups'].includes(area)) { throw new Error('Cannot remove this file') }
    if (area === 'IconBackups' || (area === 'Config' && key(name) === key(CONFIG_BACKUP))) { throw new Error('Backups are read-only') }
    if (bytes !== null) { checkContent(area, name, bytes, validateIcon) }
    if (area === 'Config') { return await writeConfig(name, bytes, previous) }
    if (area === 'Icons') { return await writeIcon(name, bytes, previous) }
    const compare = raster(area) && previous === undefined ? null : previous
    if (bytes === null && raster(area) && !previous) { throw new Error('Reload the image before deleting') }
    async function guard () {
      if ((bytes === null || opts.unused === true) && (await inUse(area)).has(key(name))) {
        throw new Error(`${name} is in use`)
      }
      await requireOriginals()
    }
    await files.save(dir, name, bytes, compare, limit, image ? guard : null)
  }

  async function snapshot (areas, directory) {
    const result = new Map()
    let total = 0
    let count = 0
    for (const area of areas) {
      const entries = new Map()
      const dir = directory(area)
      const names = await files.names(dir, (name) => accepts(area, name))
      count += names.length
      if (count > FILE_LIMIT) { throw new Error('Too many images to back up') }
      await eachBatch(names, async (name) => {
        const bytes = await files.read(dir, name, IMAGE_LIMIT)
        if (!bytes) { throw new Error(`Missing image: ${name}`) }
        total += bytes.length
        sizeCheck(total, SNAPSHOT_LIMIT)
        checkImage(name, bytes)
        entries.set(name, bytes)
      })
      result.set(area, entries)
    }
    return result
  }

  // Keep the entire pre-change set on disk until the last publication. If the grant expires or rollback itself fails, the named archive is left for manual recovery.
  async function synchronize (source, restoring, removeExtras = true) {
    const destination = restoring ? folder : backupFolder
    const before = await snapshot(source.keys(), destination)
    const changes = []
    const applied = []
    const recovery = `${restoring ? 'Restore' : 'Backup'}-recovery-${randomUUID()}.zip`
    let archive
    try {
      for (const [area, entries] of source) {
        const current = before.get(area)
        const remaining = new Map([...current.keys()].map((name) => [key(name), name]))
        const dir = destination(area)
        for (const [name, bytes] of entries) {
          const target = remaining.get(key(name)) || name
          remaining.delete(key(name))
          const previous = current.get(target) || null
          if (!previous?.equals(bytes)) {
            changes.push({ area, dir, name: target, bytes, previous, staged: await files.prepare(dir, target, bytes, previous, IMAGE_LIMIT) })
          }
        }
        if (!removeExtras || !entries.size) { continue }
        for (const name of remaining.values()) {
          const previous = current.get(name)
          changes.push({ area, dir, name, bytes: null, previous, staged: await files.prepare(dir, name, null, previous, IMAGE_LIMIT) })
        }
      }
      if (!changes.length) { return }
      if ([...before.values()].some((entries) => entries.size)) {
        archive = originalsZip(before)
        await files.save(BACKUPS, recovery, archive, null, ZIP_LIMIT)
      }
      await requireOriginals()
      let lastArea
      let keep
      for (const change of changes) {
        if (restoring && change.bytes === null) {
          if (lastArea !== change.area) {
            keep = await inUse(change.area)
            lastArea = change.area
          }
          if (keep.has(key(change.name))) { continue }
        }
        await change.staged.publish()
        applied.push(change)
        await change.staged.discard()
      }
    } catch (error) {
      try {
        for (const { area, dir, name, previous, bytes } of applied.reverse()) {
          if (restoring && !previous && (await inUse(area)).has(key(name))) { continue }
          await files.save(dir, name, previous, bytes, IMAGE_LIMIT)
        }
        for (const change of changes) { await change.staged.discard() }
      } catch (rollback) {
        const location = archive ? ` Recovery copy: ${BACKUPS}/${recovery}.` : ''
        throw new Error(`${error.message}. Rollback interrupted: ${rollback.message}.${location}`)
      }
      throw error
    }
    if (archive) { await files.save(BACKUPS, recovery, null, archive, ZIP_LIMIT) }
  }

  async function backup (area) {
    await requireOriginals()
    const source = await snapshot([imageArea(area)], folder)
    if (!source.get(area).size) { throw new Error('No images to back up') }
    await synchronize(source, false)
  }

  async function restore (area) {
    await requireOriginals()
    const source = await snapshot([imageArea(area)], backupFolder)
    if (!source.get(area).size) { throw new Error('No images in this backup') }
    await synchronize(source, true)
  }

  async function restoreOriginals () {
    await requireOriginals()
    const { snapshot: source, complete } = readOriginals(await files.read(BACKUPS, ORIGINALS, ZIP_LIMIT))
    if (![...source.values()].some((entries) => entries.size)) { throw new Error('No original images to restore') }
    await synchronize(source, true, complete)
  }

  async function migrateIcons () {
    for (const name of await files.names(LEGACY, (name) => accepts('IconBackups', name))) {
      const bytes = await files.read(LEGACY, name, TEXT_LIMIT)
      const original = await read('IconBackups', name)
      if (original && !original.equals(bytes)) { continue }
      checkContent('IconBackups', name, bytes, validateIcon)
      if (!original) { await files.save(folder('IconBackups'), name, bytes, null, TEXT_LIMIT) }
      await files.save(LEGACY, name, null, bytes, TEXT_LIMIT)
    }
    await files.removeEmpty(LEGACY)
  }

  async function initialize () {
    let source
    archiveStamp = await files.stamp(BACKUPS, ORIGINALS)
    if (!archiveStamp) {
      const pending = `${BACKUPS}/Originals`
      const interrupted = await files.directory(pending)
      source = await snapshot(IMAGE_AREAS, interrupted ? (area) => `${pending}/${area}` : folder)
      if (interrupted) {
        for (const [area, entries] of source) {
          const captured = new Set([...entries.keys()].map(key))
          if (!await files.directory(`${pending}/${area}`) || (await list(area)).some((name) => !captured.has(key(name)))) {
            throw new Error(`Incomplete originals in ${pending}/${area}. Check the interrupted backup before continuing.`)
          }
        }
      }
      const zip = originalsZip(source)
      readOriginals(zip)
      await files.save(BACKUPS, ORIGINALS, zip, null, ZIP_LIMIT)
      archiveStamp = await files.stamp(BACKUPS, ORIGINALS)
      if (interrupted) { source = null }
    } else {
      readOriginals(await files.read(BACKUPS, ORIGINALS, ZIP_LIMIT))
      await requireOriginals()
    }
    for (const area of IMAGE_AREAS) {
      if (await files.directory(backupFolder(area))) { continue }
      const entries = source ? source.get(area) : (await snapshot([area], folder)).get(area)
      if (entries.size) { await files.firstBackup(backupFolder(area), entries) }
    }
    await requireOriginals()
    await migrateIcons()
  }

  async function placeholders (area) {
    imageArea(area)
    const index = await files.read('ATM', 'Placeholders.txt', TEXT_LIMIT)
    if (!index) { return [] }
    const hashes = new Set(text(index).split('\n').map((line) => line.trim().toLowerCase()).filter((line) => /^[a-f\d]{32}$/.test(line)))
    const matches = []
    if (hashes.size) {
      await eachBatch(await list(area), async (name) => {
        const bytes = await read(area, name)
        if (bytes && hashes.has(createHash('md5').update(bytes).digest('hex'))) { matches.push(name) }
      })
    }
    return matches
  }

  async function log (message) {
    if (typeof message !== 'string' || message.length > 4096) { throw new Error('Invalid repair log entry') }
    const previous = await files.read('ATM', 'ATM.log', TEXT_LIMIT)
    const line = Buffer.from(`${new Date().toISOString()} ${message.replace(/\p{Cc}/gu, ' ')}\r\n`)
    const bytes = previous ? Buffer.concat([previous, line]) : line
    sizeCheck(bytes.length, TEXT_LIMIT)
    await files.save('ATM', 'ATM.log', bytes, previous, TEXT_LIMIT)
  }

  await initialize()
  assertCurrent()
  return { list, read, write: async (area, name, bytes, opts = {}) => await edit(area, name, buffer(bytes), opts), remove: async (area, name, opts = {}) => await edit(area, name, null, opts), backup, restore, restoreOriginals, placeholders, log }
}
