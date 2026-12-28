import { createHash, randomUUID } from 'node:crypto'
import { extension } from '../renderer/utilities/atm/image-format'
import { backupFolder, BACKUPS, CONFIG_BACKUP, digest, inspectTheme, LEGACY, ORIGINALS, unpack } from './theme-audit'
import { createHistory } from './theme-history'
import { eachBatch, themeFiles } from './theme-storage-files'
import { accepts, checkContent, checkImage, configuration, FILE_LIMIT, folder, FOLDERS, IMAGE_AREAS, IMAGE_LIMIT, key, medalCSV, raster, sizeCheck, SNAPSHOT_LIMIT, text, TEXT_LIMIT, themeError } from './theme-storage-policy'
import { originalsZip, ZIP_LIMIT } from './theme-storage-zip'

export const WATCH_AREAS = FOLDERS

const same = (a, b) => a === b || Boolean(a && b && a.equals(b))
const stale = (name) => themeError('STALE', `${name} changed outside the editor. Reload before saving.`)
const readOnly = () => { throw themeError('READ_ONLY', 'Enable changes for this folder first.') }
const progress = () => ({ completed: [], failed: [], reversed: [], retained: [], recovery: null })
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

// Only observe versions on open. An unsafe or unreadable image archive must not block unrelated work.
export async function openThemeStorage ({ root, assertCurrent, assertWritable = readOnly, references, usage, validateIcon, backupDatabases }) {
  const files = await themeFiles({ root, assertCurrent, assertWritable, backupDatabases })
  const history = createHistory(files)
  const inUse = async (area) => new Set((await references(area)).map(key))
  const initialStamp = async (dir, name) => {
    try {
      return await files.stamp(dir, name)
    } catch (error) {
      if (error.code === 'REVOKED') throw error
      return undefined
    }
  }
  let archiveStamp = await initialStamp(BACKUPS, ORIGINALS)
  let reviewedStamp
  let prepared = false
  const verified = new Map()
  // Only a picture actually displaced at this path in this session may be put back with a nonmatching extension.
  const displaced = new Map()
  const sessionId = randomUUID()
  let configSaved = false
  let configStamp = await initialStamp('', CONFIG_BACKUP)
  const audit = async () => {
    const report = await inspectTheme({ files, history, usage, list, read, validateIcon })
    reviewedStamp = report.archive.revision
    return report
  }

  async function list (area) {
    const dir = folder(area)
    const names = await files.names(dir, (name) => accepts(area, name))
    if (area !== 'IconBackups') return names
    const known = new Set(names.map(key))
    const legacy = await files.names(LEGACY, (name) => accepts(area, name) && !known.has(key(name)))
    return names.concat(legacy)
  }

  async function read (area, name) {
    const dir = folder(area)
    if (typeof name === 'string' && medalCSV(area, name)) { return await files.read(dir, name, TEXT_LIMIT) }
    if (!accepts(area, name)) { throw new Error('Invalid theme file name') }
    const data = await files.read(dir, name, raster(area) ? IMAGE_LIMIT : TEXT_LIMIT)
    return data || area !== 'IconBackups' ? data : await files.read(LEGACY, name, TEXT_LIMIT)
  }

  async function requireOriginals () {
    const current = await files.stamp(BACKUPS, ORIGINALS)
    if (!current) throw themeError('ARCHIVE_MISSING', 'Originals.zip is missing. Inspect the backups before changing pictures.')
    if (current !== archiveStamp) throw stale(ORIGINALS)
  }

  async function writeConfig (name, bytes, previous, { origin, blank }) {
    if (!previous || !text(previous).trim()) return await files.save('', name, bytes, previous, TEXT_LIMIT)
    const { children } = configuration(previous)
    if (blank === true) {
      if (children.length && !(children.length === 1 && children[0].name === 'Colours' && !children[0].children.length)) throw stale(name)
      return await files.save('', name, bytes, previous, TEXT_LIMIT)
    }
    const marker = await read('Meta', 'theme.json')
    const pending = !marker || JSON.parse(text(marker)).pending === true
    if (origin && !pending) throw stale('theme.json')
    if (configSaved && !pending) return await files.save('', name, bytes, previous, TEXT_LIMIT)
    const old = configSaved ? null : await read('Config', CONFIG_BACKUP)
    if (!configSaved && await files.stamp('', CONFIG_BACKUP) !== configStamp) throw stale(CONFIG_BACKUP)
    const change = await files.prepare('', name, bytes, previous, TEXT_LIMIT)
    const saved = []
    const details = progress()
    const preserve = async (dir, target, data, before) => {
      if (same(data, before)) return
      await files.save(dir, target, data, before, TEXT_LIMIT)
      saved.push({ dir, target, data, before })
      details.completed.push(target)
    }
    try {
      if (pending) {
        const preset = origin ? origin.backup : `Backup - ${randomUUID()}.xml`
        if (preset !== null) {
          if (!accepts('Presets', preset)) throw new Error('Invalid configuration backup name.')
          await preserve(folder('Presets'), preset, previous, null)
        }
        await preserve(folder('Meta'), 'theme.json', Buffer.from('{"preset":null}'), marker)
      }
      if (!configSaved) await preserve('', CONFIG_BACKUP, previous, old)
      await change.publish(async () => {
        for (const { dir, target, data } of saved) {
          if (!same(await files.read(dir, target, TEXT_LIMIT), data)) throw stale(target)
        }
        if (!configSaved && same(old, previous) && !same(await read('Config', CONFIG_BACKUP), previous)) throw stale(CONFIG_BACKUP)
      })
      configSaved = true
    } catch (error) {
      details.failed.push(name)
      try {
        for (const { dir, target, data, before } of saved.reverse()) {
          await files.save(dir, target, before, data, TEXT_LIMIT)
          details.reversed.push(target)
          if (target === CONFIG_BACKUP) configStamp = await files.stamp('', CONFIG_BACKUP)
        }
      } catch (rollback) {
        throw themeError('ROLLBACK', `${error.message} Backup rollback stopped: ${rollback.message}`, details)
      }
      throw Object.assign(error, { details })
    } finally {
      await change.discard()
    }
  }

  async function writeIcon (name, bytes, previous, opts) {
    const dir = folder('IconBackups')
    const modern = await files.read(dir, name, TEXT_LIMIT)
    const backup = modern || await files.read(LEGACY, name, TEXT_LIMIT)
    if (opts.backup !== undefined && !same(backup, opts.backup === null ? null : buffer(opts.backup))) throw stale(`Backup for ${name}`)
    if (backup) validateIcon(backup)
    if ((!previous || opts.origin?.kind === 'restore') && !backup?.equals(bytes)) throw themeError('BACKUP', 'Restore requires the original icon bytes.')
    const original = backup || previous
    if (!modern) {
      validateIcon(original)
      await files.save(dir, name, original, null, TEXT_LIMIT)
      if (backup) await files.save(LEGACY, name, null, backup, TEXT_LIMIT)
    }
    await files.save(folder('Icons'), name, bytes, previous, TEXT_LIMIT, async () => {
      if (!same(await files.read(dir, name, TEXT_LIMIT), original)) throw stale(`Backup for ${name}`)
    })
  }

  async function edit (area, name, bytes, opts) {
    assertWritable()
    const dir = folder(area)
    if (!accepts(area, name)) throw new Error('Invalid theme file name')
    const image = IMAGE_AREAS.includes(area)
    const limit = raster(area) ? IMAGE_LIMIT : TEXT_LIMIT
    if (bytes === null && ['Config', 'Icons', 'IconBackups'].includes(area)) throw new Error('Cannot remove this file')
    if (area === 'IconBackups' || (area === 'Config' && key(name) === key(CONFIG_BACKUP))) throw new Error('Backups are read-only')
    const picture = image && `${area}/${key(name)}`
    const undoOriginal = picture && bytes && opts.origin?.kind === 'rollback' && displaced.has(picture) && displaced.get(picture) === digest(bytes)
    if (bytes !== null) checkContent(area, name, bytes, validateIcon, undoOriginal)
    if (bytes === null && !opts.previous) throw new Error('Reload the file before deleting.')
    const supplied = expected(opts)
    if (supplied === undefined && !raster(area)) throw themeError('EXPECTED_BYTES', 'Reload the file before saving.')
    const previous = supplied ?? null
    if (previous) sizeCheck(previous.length, limit)
    if (!same(await read(area, name), previous)) throw stale(name)
    if (same(bytes, previous)) return
    const keepOriginal = previous && image && checkImage(name, previous) !== extension(name)
    const operation = opts.origin?.kind === 'rollback' ? 'rollback' : bytes === null ? 'remove' : opts.origin?.kind === 'restore' ? 'restore' : 'write'
    async function guard () {
      if (bytes === null || opts.unused || opts.spare || opts.required) {
        const used = await inUse(area)
        if ((bytes === null || opts.unused) && used.has(key(name))) throw themeError('IN_USE', `${name} is in use`)
        if (opts.required && !used.has(key(name))) throw stale(`References to ${name}`)
        if (opts.spare) {
          const spare = await read(area, opts.spare.name)
          if (!spare || used.has(key(opts.spare.name)) || digest(spare) !== opts.spare.hash || !same(bytes, spare)) throw stale(opts.spare.name)
        }
      }
      if (opts.notFavorite && (await files.names(folder('Favorites'), (file) => key(file) === key(name))).length) throw themeError('FAVORITE', `${name} is a favourite.`)
      if (area === 'Medals' && opts.working !== undefined && !same(await read('Working', 'Medals.csv'), opts.working === null ? null : buffer(opts.working))) throw stale('Medals.csv')
      await checkCoverage(area, name)
      await requireOriginals()
    }
    try {
      if (area === 'Config') await writeConfig(name, bytes, previous, opts)
      else if (area === 'Icons') await writeIcon(name, bytes, previous, opts)
      else {
        if (image) await prepareImages([area])
        await files.save(dir, name, bytes, previous, limit, image ? guard : null)
      }
    } catch (error) {
      if (error.details?.completed || operation === 'rollback') await history.record({ operation, area, name, outcome: error.code === 'ROLLBACK' ? 'partial' : 'failed', details: error.details })
      throw error
    }
    if (keepOriginal) displaced.set(picture, digest(previous))
    else if (undoOriginal) displaced.delete(picture)
    return await history.record({ operation, area, name, previous, bytes, origin: area === 'Config' ? null : opts.origin, outcome: operation === 'rollback' ? 'reversed' : 'success' })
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

  function differences (source, before, restoring, removeExtras) {
    const changes = []
    for (const [area, entries] of source) {
      const current = before.get(area)
      const remaining = new Map([...current.keys()].map((name) => [key(name), name]))
      const dir = restoring ? folder(area) : backupFolder(area)
      for (const [name, bytes] of entries) {
        const target = remaining.get(key(name)) || name
        remaining.delete(key(name))
        const previous = current.get(target) || null
        if (!previous?.equals(bytes)) changes.push({ area, dir, name: target, bytes, previous, action: previous ? 'replace' : 'add' })
      }
      if (!removeExtras || !entries.size) continue
      for (const name of remaining.values()) changes.push({ area, dir, name, bytes: null, previous: current.get(name), action: 'remove' })
    }
    return changes
  }

  // Bind the review to this session, the exact old and new contents, and every name that might be retired.
  async function review (scope, changes) {
    const entries = []
    const used = new Map()
    const signature = createHash('sha256').update(sessionId).update(scope || '*')
    changes.sort((a, b) => a.area.localeCompare(b.area) || a.name.localeCompare(b.name))
    for (const change of changes) {
      const { area, name, previous, bytes } = change
      if (change.action === 'remove') {
        if (!used.has(area)) used.set(area, await inUse(area))
        if (used.get(area).has(key(name))) change.action = 'retain'
      }
      entries.push({ area, name, action: change.action })
      signature.update(JSON.stringify([area, name, change.action, previous && digest(previous), bytes && digest(bytes)]))
    }
    return { token: signature.digest('hex'), changes: entries }
  }

  async function restoreSource (area) {
    if (area !== null) {
      const source = await snapshot([imageArea(area)], backupFolder)
      if (!source.get(area).size) throw themeError('EMPTY', 'No images in this backup')
      return { source, complete: true }
    }
    if (!archiveStamp && await files.directory(`${BACKUPS}/Originals`)) return { source: await interruptedOriginals(), complete: true }
    await requireOriginals()
    const { snapshot: source, complete } = unpack(await files.read(BACKUPS, ORIGINALS, ZIP_LIMIT))
    if (![...source.values()].some((entries) => entries.size)) throw themeError('EMPTY', 'No original images to restore')
    return { source, complete }
  }

  async function planRestore (area) {
    const { source, complete } = await restoreSource(area)
    const before = await snapshot(source.keys(), folder)
    return await review(area, differences(source, before, true, complete))
  }

  // Keep the entire pre-change set on disk until the last publication. If the grant expires or rollback itself fails, the named archive is left for manual recovery.
  async function synchronize (source, restorePlan = null) {
    const restoring = !!restorePlan
    const before = await snapshot(source.keys(), restoring ? folder : backupFolder)
    const changes = differences(source, before, restoring, restorePlan?.complete ?? true)
    const details = progress()
    if (restoring) {
      const { token } = await review(restorePlan.area, changes)
      if (token !== restorePlan.token) throw stale('Restore targets')
      await prepareImages([...source.keys()])
    }
    const applied = []
    const recovery = `${restoring ? 'Restore' : 'Backup'}-recovery-${randomUUID()}.zip`
    let archive
    let currentFile
    try {
      for (const change of changes) {
        currentFile = `${change.area}/${change.name}`
        if (change.action === 'retain') {
          details.retained.push(currentFile)
          continue
        }
        change.staged = await files.prepare(change.dir, change.name, change.bytes, change.previous, IMAGE_LIMIT)
      }
      if (!changes.some((change) => change.staged)) return details
      currentFile = `${BACKUPS}/${recovery}`
      if ([...before.values()].some((entries) => entries.size)) {
        archive = originalsZip(before)
        await files.save(BACKUPS, recovery, archive, null, ZIP_LIMIT)
        details.recovery = currentFile
      }
      await requireOriginals()
      let lastArea
      let keep
      for (const change of changes) {
        currentFile = `${change.area}/${change.name}`
        if (!change.staged) continue
        if (restoring && change.bytes === null) {
          if (lastArea !== change.area) {
            keep = await inUse(change.area)
            lastArea = change.area
          }
          if (keep.has(key(change.name))) throw stale(`References to ${change.name}`)
        }
        await change.staged.publish(async () => {
          if (restoring) await checkCoverage(change.area, change.name)
          await requireOriginals()
        })
        details.completed.push(currentFile)
        applied.push(change)
        await change.staged.discard()
      }
    } catch (error) {
      details.failed.push(currentFile)
      try {
        for (const { area, dir, name, previous, bytes } of applied.reverse()) {
          if (restoring && !previous && (await inUse(area)).has(key(name))) {
            details.retained.push(`${area}/${name}`)
            continue
          }
          await files.save(dir, name, previous, bytes, IMAGE_LIMIT)
          details.reversed.push(`${area}/${name}`)
        }
        for (const change of changes) await change.staged?.discard()
      } catch (rollback) {
        const location = details.recovery ? ` Recovery copy: ${details.recovery}.` : ''
        throw themeError('ROLLBACK', `${error.message}. Rollback interrupted: ${rollback.message}.${location}`, details)
      }
      throw Object.assign(error, { details })
    }
    if (archive) {
      try {
        await files.save(BACKUPS, recovery, null, archive, ZIP_LIMIT)
        details.recovery = null
      } catch (error) {
        details.failed.push(details.recovery)
        throw themeError('CLEANUP', `Files saved. Recovery copy retained: ${details.recovery}. ${error.message}`, details)
      }
    }
    return details
  }

  async function batch (operation, area, work) {
    assertWritable()
    try {
      const details = await work()
      if (details.completed.length) await history.record({ operation, area, name: '*', outcome: 'success', details })
      return details
    } catch (error) {
      const details = error.details?.completed ? error.details : { ...progress(), failed: [area] }
      const outcome = details.completed.length > details.reversed.length ? 'partial' : details.reversed.length ? 'reversed' : 'failed'
      await history.record({ operation, area, name: '*', outcome, details })
      throw Object.assign(error, { details })
    }
  }

  async function backup (area) {
    return await batch('backup', imageArea(area), async () => {
      const source = await snapshot([area], folder)
      if (!source.get(area).size) throw themeError('EMPTY', 'No images to back up')
      await prepareImages([])
      const details = await synchronize(source)
      verified.delete(area)
      return details
    })
  }

  async function restoreReviewed (area, token) {
    return await batch(area ? 'restore' : 'restoreOriginals', area || '*', async () => {
      const { source, complete } = await restoreSource(area)
      return await synchronize(source, { area, complete, token })
    })
  }

  async function readBackup (area, name, original = false) {
    if (!accepts(imageArea(area), name)) throw new Error('Invalid image name.')
    if (!original) return await files.read(backupFolder(area), name, IMAGE_LIMIT)
    const bytes = await files.read(BACKUPS, ORIGINALS, ZIP_LIMIT)
    if (!bytes) return null
    const entries = unpack(bytes).snapshot.get(area)
    const target = [...entries.keys()].find((item) => key(item) === key(name))
    return entries.get(target) || null
  }

  async function recoverArchive (revision = reviewedStamp) {
    return await batch('recoverArchive', '*', async () => {
      if (revision === undefined || revision !== reviewedStamp || revision !== await files.stamp(BACKUPS, ORIGINALS)) throw stale(ORIGINALS)
      const previous = await files.read(BACKUPS, ORIGINALS, ZIP_LIMIT)
      if (previous) {
        let corrupt = false
        try {
          unpack(previous)
        } catch (error) {
          if (error.code !== 'ARCHIVE_CORRUPT') throw error
          corrupt = true
        }
        if (!corrupt) throw themeError('ARCHIVE_VALID', 'The existing archive is valid.')
      }
      const zip = originalsZip(await snapshot(IMAGE_AREAS, folder))
      unpack(zip)
      const details = progress()
      if (previous) {
        const name = `Originals-damaged-${randomUUID()}.zip`
        await files.save(BACKUPS, name, previous, null, ZIP_LIMIT)
        details.recovery = `${BACKUPS}/${name}`
        details.completed.push(details.recovery)
      }
      try {
        await files.save(BACKUPS, ORIGINALS, zip, previous, ZIP_LIMIT)
        details.completed.push(`${BACKUPS}/${ORIGINALS}`)
        archiveStamp = await files.stamp(BACKUPS, ORIGINALS)
        reviewedStamp = undefined
        prepared = false
        verified.clear()
        return details
      } catch (error) {
        details.failed.push(`${BACKUPS}/${ORIGINALS}`)
        throw Object.assign(error, { details })
      }
    })
  }

  async function interruptedOriginals () {
    const pending = `${BACKUPS}/Originals`
    const source = await snapshot(IMAGE_AREAS, (area) => `${pending}/${area}`)
    for (const [area, entries] of source) {
      const captured = new Set([...entries.keys()].map(key))
      if (!await files.directory(`${pending}/${area}`) || (await list(area)).some((name) => !captured.has(key(name)))) {
        throw themeError('ARCHIVE_INCOMPLETE', `Incomplete originals in ${pending}/${area}. Check the interrupted backup before continuing.`)
      }
    }
    return source
  }

  async function initializeImages () {
    let source
    const stamp = await files.stamp(BACKUPS, ORIGINALS)
    if (archiveStamp !== stamp) throw stale(ORIGINALS)
    if (!stamp) {
      const pending = `${BACKUPS}/Originals`
      const interrupted = await files.directory(pending)
      if (!interrupted) {
        const old = (await history.read()).some((entry) => entry.outcome === 'success' && (IMAGE_AREAS.includes(entry.area) || entry.area === '*'))
        const folders = await Promise.all(IMAGE_AREAS.map((area) => files.directory(backupFolder(area))))
        if (old || folders.some(Boolean)) throw themeError('ARCHIVE_MISSING', 'The previous archive is missing. Inspect the backups before capturing a new baseline.')
      }
      source = interrupted ? await interruptedOriginals() : await snapshot(IMAGE_AREAS, folder)
      const zip = originalsZip(source)
      unpack(zip)
      await files.save(BACKUPS, ORIGINALS, zip, null, ZIP_LIMIT)
      archiveStamp = await files.stamp(BACKUPS, ORIGINALS)
      await history.record({ operation: 'snapshot', area: '*', name: ORIGINALS, outcome: 'success' })
      if (interrupted) { source = null }
    } else {
      unpack(await files.read(BACKUPS, ORIGINALS, ZIP_LIMIT))
      await requireOriginals()
    }
    for (const area of IMAGE_AREAS) {
      if (await files.directory(backupFolder(area))) { continue }
      const entries = source ? source.get(area) : (await snapshot([area], folder)).get(area)
      if (entries.size) { await files.firstBackup(backupFolder(area), entries) }
    }
    await requireOriginals()
    prepared = true
  }

  async function checkCoverage (area, name) {
    const baseline = verified.get(area)
    if (!baseline) return
    const dir = backupFolder(area)
    if (baseline.stamp !== await files.stamp(dir)) throw stale(dir)
    const item = baseline.entries.get(key(name))
    if (item && item.stamp !== await files.stamp(dir, item.name)) throw stale(`${dir}/${item.name}`)
  }

  async function prepareImages (areas) {
    assertWritable()
    if (!prepared) await initializeImages()
    await requireOriginals()
    for (const area of areas) {
      if (verified.has(area)) continue
      const dir = backupFolder(area)
      if (!await files.directory(dir)) {
        const current = (await snapshot([area], folder)).get(area)
        if (!current.size) continue
        await files.firstBackup(dir, current)
      }
      const stamp = await files.stamp(dir)
      const names = await files.names(dir, (name) => accepts(area, name))
      if (!names.length || names.length > FILE_LIMIT) throw themeError('BACKUP', `Check ${dir}. The folder has no usable backup.`)
      const entries = new Map()
      await eachBatch(names, async (name) => {
        const version = await files.stamp(dir, name)
        const bytes = await files.read(dir, name, IMAGE_LIMIT)
        if (!bytes || version !== await files.stamp(dir, name)) throw stale(`${dir}/${name}`)
        try {
          checkImage(name, bytes)
        } catch (error) {
          throw themeError('BACKUP', `${dir}/${name}: ${error.message}`)
        }
        entries.set(key(name), { name, stamp: version })
      })
      if (stamp !== await files.stamp(dir)) throw stale(dir)
      verified.set(area, { stamp, entries })
    }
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
    assertWritable()
    if (typeof message !== 'string' || message.length > 4096) { throw new Error('Invalid repair log entry') }
    const previous = await files.read('ATM', 'ATM.log', TEXT_LIMIT)
    const line = Buffer.from(`${new Date().toISOString()} ${message.replace(/\p{Cc}/gu, ' ')}\r\n`)
    const bytes = previous ? Buffer.concat([previous, line]) : line
    sizeCheck(bytes.length, TEXT_LIMIT)
    await files.save('ATM', 'ATM.log', bytes, previous, TEXT_LIMIT)
  }

  assertCurrent()
  const write = (area, name, bytes, opts = {}) => edit(area, name, buffer(bytes), opts)
  const remove = (area, name, opts = {}) => edit(area, name, null, opts)
  const restore = async (area, token) => await restoreReviewed(imageArea(area), token)
  const restoreOriginals = (token) => restoreReviewed(null, token)
  return { list, read, readBackup, write, remove, backup, planRestore, restore, restoreOriginals, recoverArchive, audit, placeholders, log, checkRoot: () => files.directory('') }
}
