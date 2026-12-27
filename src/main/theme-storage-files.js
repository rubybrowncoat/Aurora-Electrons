import { randomUUID } from 'node:crypto'
import fs from 'node:fs/promises'
import path from 'node:path'
import { key, rejectDatabase, sizeCheck, themeError } from './theme-storage-policy'

const options = { bigint: true }
// Limit simultaneous file handles and avoid leaving ongoing work behind a rejected batch.
export async function eachBatch (names, work) {
  for (let i = 0; i < names.length; i += 4) {
    const results = await Promise.allSettled(names.slice(i, i + 4).map(work))
    const failure = results.find((result) => result.status === 'rejected')
    if (failure) { throw failure.reason }
  }
}

const identity = (stat) => `${stat.dev}:${stat.ino}`
const version = (stat) => `${identity(stat)}:${stat.size}:${stat.mtimeNs}:${stat.ctimeNs}`
const missing = (error) => {
  if (error.code !== 'ENOENT') { throw error }
  return null
}

// Only the area policy supplies relative paths. Recheck every ancestor on the way to each commit, including staging and recovery paths.
export async function themeFiles ({ root, assertCurrent, assertWritable, backupDatabases }) {
  const initial = await fs.lstat(root, options)
  const protectedFiles = new Map()

  async function protect (file, stat) {
    for (const database of backupDatabases()) {
      const target = key(path.resolve(database))
      if (!protectedFiles.has(target)) {
        const info = await fs.stat(database, options).catch(missing)
        if (info) { protectedFiles.set(target, identity(info)) }
      }
      if (target === key(file) || (stat && protectedFiles.get(target) === identity(stat))) {
        throw new Error('This theme path is reserved for a save')
      }
    }
  }

  async function directory (relative, create = false) {
    assertCurrent()
    return await resolveDirectory(relative, create)
  }

  async function resolveDirectory (relative, create = false) {
    let dir = root
    const parts = relative ? relative.split('/') : []
    for (let i = -1; i < parts.length; i++) {
      if (i >= 0) { dir = path.join(dir, parts[i]) }
      let stat = await fs.lstat(dir, options).catch(missing)
      if (!stat && create && i >= 0) {
        await protect(dir)
        assertWritable()
        await fs.mkdir(dir)
        stat = await fs.lstat(dir, options)
      }
      if (!stat && i >= 0) { return null }
      if (!stat?.isDirectory() || (i === -1 && identity(stat) !== identity(initial)) || key(await fs.realpath(dir)) !== key(dir)) {
        throw themeError('LINKED', 'Theme folder is linked, missing or has changed')
      }
    }
    return dir
  }

  async function inspect (file) {
    const stat = await fs.lstat(file, options).catch(missing)
    await protect(file, stat)
    if (stat && (!stat.isFile() || stat.nlink !== 1n || key(await fs.realpath(file)) !== key(file))) {
      throw themeError('LINKED', `Not an independent theme file: ${path.basename(file)}`)
    }
    return stat
  }

  async function names (relative, matches) {
    const dir = await directory(relative)
    if (!dir) { return [] }
    const children = await fs.readdir(dir, { withFileTypes: true })
    const entries = []
    for (const child of children) {
      if (!matches(child.name)) { continue }
      if (!child.isFile()) { throw themeError('LINKED', `Not an independent theme file: ${child.name}`) }
      entries.push(child.name)
    }
    if (new Set(entries.map(key)).size !== entries.length) {
      throw new Error(`Conflicting file names in ${relative}`)
    }
    return entries
  }

  async function read (relative, name, limit) {
    const dir = await directory(relative)
    if (!dir) { return null }
    const file = path.join(dir, name)
    const stat = await inspect(file)
    if (!stat) { return null }
    sizeCheck(Number(stat.size), limit)
    const handle = await fs.open(file, 'r')
    try {
      const before = await handle.stat(options)
      if (version(before) !== version(stat)) { throw new Error(`Changed before reading: ${name}`) }
      const bytes = Buffer.allocUnsafeSlow(Number(stat.size))
      for (let offset = 0; offset < bytes.length;) {
        const { bytesRead } = await handle.read(bytes, offset, bytes.length - offset, offset)
        if (!bytesRead) { throw new Error(`Incomplete read: ${name}`) }
        offset += bytesRead
      }
      if (version(await handle.stat(options)) !== version(stat)) { throw new Error(`Changed while reading: ${name}`) }
      rejectDatabase(bytes)
      return bytes
    } finally {
      await handle.close()
    }
  }

  // Only for the first copy. The ZIP already holds the initial images; publish a missing folder as a unit so an interrupted copy is never mistaken for a backup.
  async function firstBackup (relative, entries) {
    const staging = `${relative}.partial-${randomUUID()}`
    const destination = path.join(root, relative)
    const temp = path.join(root, staging)
    await directory(path.posix.dirname(relative), true)
    assertWritable()
    await fs.mkdir(temp)
    const images = [...entries.keys()]
    await eachBatch(images, async (name) => {
      await directory(staging)
      const file = path.join(temp, name)
      await protect(file)
      assertWritable()
      await fs.writeFile(file, entries.get(name), { flag: 'wx', mode: 0o600 })
    })
    await directory(staging)
    const names = await fs.readdir(temp)
    if (names.length !== entries.size || names.some((name) => !entries.has(name))) { throw new Error('Staged folder changed') }
    await eachBatch(names, async (name) => {
      const expected = entries.get(name)
      if (!(await read(staging, name, expected.length))?.equals(expected)) { throw themeError('BACKUP', `Incomplete backup: ${name}`) }
      await protect(path.join(destination, name))
    })
    if (await directory(relative)) { throw new Error('Backup folder already exists') }
    await protect(destination)
    assertWritable()
    await fs.rename(temp, destination)
  }

  async function stage (relative, bytes) {
    const dir = await directory(relative, true)
    const temp = path.join(dir, `.atm-${randomUUID()}.tmp`)
    await protect(temp)
    assertWritable()
    const handle = await fs.open(temp, 'wx', 0o600)
    try {
      assertWritable()
      await handle.writeFile(bytes)
      await handle.sync()
      return { temp, stat: await handle.stat(options) }
    } finally {
      await handle.close()
    }
  }

  // A published hard link is unreadable until its temporary name is retired. Finish only this private staging identity, still under the folder lock, even if the session has ended.
  async function discard (relative, staged) {
    if (!staged) return
    if (!await resolveDirectory(relative)) return
    const stat = await fs.lstat(staged.temp, options).catch(missing)
    if (stat?.isFile() && identity(staged.stat) === identity(stat)) {
      await protect(staged.temp, stat)
      await fs.unlink(staged.temp)
    }
  }

  // prepare() and publish() are separate so a restore can finish every fallible write before touching a single live file.
  async function prepare (relative, name, bytes, previous, limit) {
    let staged = bytes === null ? null : await stage(relative, bytes)
    const file = path.join(root, relative, name)
    async function publish (guard) {
      if (guard) { await guard() }
      if (staged) {
        await directory(relative)
        const stat = await inspect(staged.temp)
        if (!stat || identity(stat) !== identity(staged.stat) || stat.size !== staged.stat.size || stat.mtimeNs !== staged.stat.mtimeNs) {
          throw new Error('Staged theme data changed')
        }
      }
      const current = await read(relative, name, limit)
      if (previous !== undefined && !(current === previous || (current && previous && current.equals(previous)))) {
        throw themeError('STALE', `${name} changed outside the editor. Reload before saving.`)
      }
      if (!current && bytes !== null) {
        if (process.platform !== 'win32' && (await names(relative, (entry) => key(entry) === key(name))).length) {
          throw new Error(`Conflicting name: ${name}`)
        }
        assertWritable()
        await fs.link(staged.temp, file)
        await discard(relative, staged)
        staged = null
      } else if (current && !bytes) {
        assertWritable()
        await fs.unlink(file)
      } else if (current) {
        assertWritable()
        await fs.rename(staged.temp, file)
        staged = null
      }
    }
    return { publish, discard: () => discard(relative, staged) }
  }

  async function save (relative, name, bytes, previous, limit, guard) {
    const change = await prepare(relative, name, bytes, previous, limit)
    try {
      await change.publish(guard)
    } finally {
      await change.discard()
    }
  }

  async function stamp (relative, name) {
    const dir = await directory(relative)
    const stat = dir && (name ? await inspect(path.join(dir, name)) : await fs.lstat(dir, options))
    return stat ? version(stat) : null
  }

  async function info (relative, name) {
    const dir = await directory(relative)
    const stat = dir && await inspect(path.join(dir, name))
    return stat ? { size: Number(stat.size), date: new Date(Number(stat.mtimeMs)).toISOString(), stamp: version(stat) } : null
  }

  await directory('')
  return { directory, names, read, prepare, save, stamp, info, firstBackup }
}
