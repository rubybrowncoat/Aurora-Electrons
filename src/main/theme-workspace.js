import fs from 'fs'
import path from 'path'
import { randomUUID } from 'crypto'
import { pathToFileURL } from 'url'
import { Database, OPEN_READONLY, OPEN_URI } from 'sqlite3'
import { accepts, key, themeError } from './theme-storage-policy'
import { databaseKey } from './launch'

// A picture can be in use by another game in this installation. No renderer-supplied SQL or table name reaches the live save.
const PICTURES = new Map([
  ['Flags', ['FCT_Race', 'FlagPic']],
  ['Races', ['FCT_Species', 'RacePic']],
  ['Medals', ['FCT_RaceMedals', 'MedalFileName']],
  ['ShipIcons', ['FCT_Race', 'HullPic']],
  ['StationIcons', ['FCT_Race', 'SpaceStationPic']],
])

// Immutable connections never create WAL sidecars. Do not ignore a pending transaction or trust a moving save.
async function saveVersion (file) {
  const stat = await fs.promises.lstat(file, { bigint: true })
  if (!stat.isFile() || stat.nlink !== 1n || keyOf(await fs.promises.realpath(file)) !== keyOf(file)) throw themeError('LINKED', 'Expected an independent save file.')
  for (const suffix of ['-wal', '-journal']) {
    if (fs.lstatSync(file + suffix, { throwIfNoEntry: false })) throw themeError('BUSY', 'Close Aurora before scanning this save.')
  }
  return `${stat.dev}:${stat.ino}:${stat.size}:${stat.mtimeNs}:${stat.ctimeNs}`
}

async function pictureUsers (file, area) {
  const version = await saveVersion(file)
  const [table, column] = PICTURES.get(area)
  const race = area === 'Races' ? 'NULL' : 'CASE WHEN r.NPR = 0 AND r.SpecialNPRID = 0 THEN r.RaceName END'
  const source = area === 'Medals' ? `${table} p LEFT JOIN FCT_Race r ON r.GameID = p.GameID AND r.RaceID = p.RaceID` : `${table} ${area === 'Races' ? 'p' : 'r'}`
  const alias = table === 'FCT_Race' ? 'r' : 'p'
  const query = `SELECT DISTINCT ${alias}.${column} AS picture, ${alias}.GameID AS id, g.GameName AS game, ${race} AS race FROM ${source} LEFT JOIN FCT_Game g ON ${alias}.GameID = g.GameID`
  const db = await new Promise((resolve, reject) => {
    const handle = new Database(`${pathToFileURL(file).href}?immutable=1`, OPEN_READONLY | OPEN_URI, (error) => error ? reject(error) : resolve(handle))
  })

  try {
    const rows = await new Promise((resolve, reject) => db.all(query, (error, rows) => error ? reject(error) : resolve(rows)))
    if (version !== await saveVersion(file)) throw themeError('STALE', 'Save changed during scan.')
    return rows
  } finally {
    await new Promise((resolve, reject) => db.close((error) => error ? reject(error) : resolve()))
  }
}

const READS = new Set(['read', 'list', 'readBackup', 'audit', 'planRestore', 'placeholders', 'references', 'usage'])
const WRITES = new Set(['write', 'remove', 'restore', 'backup', 'restoreOriginals', 'recoverArchive', 'log'])
const keyOf = (file) => databaseKey(file)
const trusted = (url, entry) => {
  const target = new URL(url)
  const source = new URL(entry)

  if (target.hash.split('?')[0] !== '#/settings') return false
  target.hash = ''
  source.hash = ''
  return target.href === source.href
}

// Watch individual folders, never the whole installation recursively. A restore may replace a directory, so renew the watch on a parent rename.
const watchFolders = (root, areas, notify, failed) => {
  const watches = new Map()
  const attach = (area, relative) => {
    const folder = path.join(root, relative)

    watches.get(area)?.close()
    watches.delete(area)
    const stat = fs.lstatSync(folder, { throwIfNoEntry: false })

    if (!stat || !stat.isDirectory() || keyOf(fs.realpathSync(folder)) !== keyOf(folder)) return
    const watcher = fs.watch(folder, { persistent: false }, (event, name) => {
      if (area === 'Config' && name && name.toLowerCase() !== 'auroraconfig.xml') {
        if (event === 'rename') {
          for (const [other, sub] of Object.entries(areas)) {
            if (sub && sub.split(/[\\/]/)[0].toLowerCase() === name.toLowerCase()) {
              try {
                attach(other, sub)
                notify(other, null)
              } catch (error) {
                failed(error)
              }
            }
          }
        }
        return
      }
      notify(area, name)
    })

    watcher.on('error', failed)
    watches.set(area, watcher)
  }
  const close = () => {
    for (const watcher of watches.values()) watcher.close()
    watches.clear()
  }

  try {
    for (const [area, sub] of Object.entries(areas)) attach(area, sub)
  } catch (error) {
    close()
    throw error
  }
  return close
}

export const createThemeHost = ({ windows, entry, confirm, openStorage, areas, validateIcon }) => {
  const sessions = new Map()
  const folders = new Map()
  const revoke = (id) => {
    const session = sessions.get(id)

    if (!session) return
    sessions.delete(id)
    session.stop?.()
    // A replacement session must not race a write already in its commit or rollback phase.
    session.tail.then(() => {
      if (folders.get(session.key) === session) folders.delete(session.key)
    })
    return session.tail
  }
  const enqueue = (session, work) => {
    const result = session.tail.then(work)

    // Rejection belongs to the individual IPC caller, not to the next queued operation.
    session.tail = result.then(() => undefined, () => undefined)
    return result
  }
  const invoke = async ({ sender, senderFrame }, op, token, ...args) => {
    const id = sender.id
    const allowed = () => windows.has(id) && !sender.isDestroyed() && senderFrame === sender.mainFrame && trusted(senderFrame.url, entry)

    if (!allowed()) throw new Error('Open Theme Manager in the save window first.')
    if (op === 'open') {
      if (sessions.has(id)) throw new Error('This window already has a theme folder open.')
      const database = windows.databaseOf(id)
      const folder = path.dirname(database)
      const session = { token: randomUUID(), tail: Promise.resolve(), writable: false }
      const assertCurrent = () => {
        if (sessions.get(id) !== session || !allowed() || windows.databaseOf(id) !== database) throw themeError('REVOKED', 'The active save or window changed. Open the theme folder again.')
      }
      const assertWritable = () => {
        assertCurrent()
        if (!session.writable) throw themeError('READ_ONLY', 'Enable changes for this folder first.')
      }

      sessions.set(id, session)
      try {
        const root = await fs.promises.realpath(folder)

        assertCurrent()
        if (keyOf(root) !== keyOf(folder) || root === path.parse(root).root) throw new Error('Choose a save in an Aurora folder, not a linked folder or a drive root.')
        if (!await confirm(windows.parent(id), root, false)) {
          if (sessions.get(id) === session) revoke(id)
          return null
        }
        assertCurrent()
        session.key = keyOf(root)
        if (folders.has(session.key)) throw new Error('This Aurora folder is already in use by another Theme Manager window.')
        folders.set(session.key, session)
        const backupDatabases = () => windows.list().map((window) => window.database)
        const usage = async (area) => {
          assertCurrent()
          if (!PICTURES.has(area)) throw new Error('Unknown image folder.')
          const files = new Map([[keyOf(database), database]])
          for (const file of backupDatabases()) {
            if (keyOf(path.dirname(file)) === session.key) files.set(keyOf(file), file)
          }
          const original = path.join(root, 'AuroraDB.db')
          if (fs.lstatSync(original, { throwIfNoEntry: false })) files.set(keyOf(original), original)
          const names = new Map()
          const scanned = []
          const unavailable = []
          for (const file of files.values()) {
            assertCurrent()
            const save = path.basename(file)
            let rows
            try {
              rows = await pictureUsers(file, area)
            } catch {
              unavailable.push(save)
              continue
            }
            let complete = true
            for (const row of rows) {
              const name = path.win32.basename(String(row.picture ?? '').trim())
              if (!name) continue
              if (!accepts(area, name)) {
                complete = false
                continue
              }
              const id = key(name)
              if (!names.has(id)) names.set(id, { name, users: [] })
              names.get(id).users.push({ save, game: String(row.game || row.id || ''), race: String(row.race || '') })
            }
            if (complete) scanned.push(save)
            else unavailable.push(save)
          }
          assertCurrent()
          return { files: [...names.values()], scanned, unavailable }
        }
        const references = async (area) => {
          const result = await usage(area)
          if (result.unavailable.length) throw themeError('SAVE_UNAVAILABLE', `Cannot verify picture use in ${result.unavailable.join(', ')}. Close Aurora and retry.`, result)
          return result.files.map(({ name }) => name)
        }

        session.storage = await enqueue(session, () => openStorage({ root, assertCurrent, assertWritable, references, usage, validateIcon, backupDatabases }))
        assertCurrent()
        Object.assign(session, { assertCurrent, assertWritable, references, usage, root })
        const send = (area, name, error) => {
          if (sessions.get(id) === session && !sender.isDestroyed()) sender.send('theme-folder:changed', session.token, area, name, error)
        }

        session.stop = watchFolders(root, areas, (area, name) => send(area, name), (error) => {
          send(null, null, error.message)
          revoke(id)
        })
        return { token: session.token, path: root }
      } catch (error) {
        if (sessions.get(id) === session) revoke(id)
        throw error
      }
    }
    const session = sessions.get(id)

    if (!session || token !== session.token || !session.storage) throw themeError('REVOKED', 'The theme folder is no longer open.')
    if (op === 'close') return revoke(id)
    if (WRITES.has(op)) session.assertWritable()
    else if (!READS.has(op) && op !== 'authorize') throw new Error('Unknown theme operation.')
    return enqueue(session, async () => {
      session.assertCurrent()
      if (op === 'authorize') {
        if (!session.writable) {
          const accepted = await confirm(windows.parent(id), session.root, true)
          session.assertCurrent()
          await session.storage.checkRoot()
          session.assertCurrent()
          session.writable = accepted === true
        }
        return session.writable
      }
      if (WRITES.has(op)) session.assertWritable()
      const result = await (op === 'references' || op === 'usage' ? session[op](args[0]) : session.storage[op](...args))

      session.assertCurrent()
      return result
    })
  }

  return { invoke, revoke }
}
