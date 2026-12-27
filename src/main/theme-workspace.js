import fs from 'fs'
import path from 'path'
import { randomUUID } from 'crypto'
import { Database, OPEN_READONLY } from 'sqlite3'
import { databaseKey } from './launch'

// A picture can be in use by another game in this installation. No renderer-supplied SQL or table name reaches the live save.
const PICTURES = new Map([
  ['Flags', ['FCT_Race', 'FlagPic']],
  ['Races', ['FCT_Species', 'RacePic']],
  ['Medals', ['FCT_RaceMedals', 'MedalFileName']],
  ['ShipIcons', ['FCT_Race', 'HullPic']],
  ['StationIcons', ['FCT_Race', 'SpaceStationPic']],
])

export const pictureNames = async (file, area) => {
  const fields = PICTURES.get(area)

  if (!fields) throw new Error('Unknown image folder.')
  const [table, column] = fields
  const db = await new Promise((resolve, reject) => {
    const handle = new Database(file, OPEN_READONLY, (error) => error ? reject(error) : resolve(handle))
  })

  try {
    const rows = await new Promise((resolve, reject) => db.all(`SELECT DISTINCT ${column} AS picture FROM ${table}`, (error, rows) => error ? reject(error) : resolve(rows)))

    return rows.map(({ picture }) => path.win32.basename((picture || '').trim())).filter(Boolean)
  } finally {
    await new Promise((resolve, reject) => db.close((error) => error ? reject(error) : resolve()))
  }
}

const OPERATIONS = new Set(['read', 'list', 'write', 'remove', 'restore', 'backup', 'restoreOriginals', 'placeholders', 'log'])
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
      const session = { token: randomUUID(), tail: Promise.resolve() }
      const assertCurrent = () => {
        if (sessions.get(id) !== session || !allowed() || windows.databaseOf(id) !== database) throw new Error('The active save or window changed. Open the theme folder again.')
      }

      sessions.set(id, session)
      try {
        const root = await fs.promises.realpath(folder)

        assertCurrent()
        if (keyOf(root) !== keyOf(folder) || root === path.parse(root).root) throw new Error('Choose a save in an Aurora folder, not a linked folder or a drive root.')
        if (!await confirm(windows.parent(id), root)) {
          if (sessions.get(id) === session) revoke(id)
          return null
        }
        assertCurrent()
        session.key = keyOf(root)
        if (folders.has(session.key)) throw new Error('This Aurora folder is already in use by another Theme Manager window.')
        folders.set(session.key, session)
        const backupDatabases = () => windows.list().map((window) => window.database)
        const references = async (area) => {
          assertCurrent()
          const files = new Set([database, ...backupDatabases().filter((file) => keyOf(path.dirname(file)) === session.key)])
          const original = path.join(root, 'AuroraDB.db')

          if (keyOf(original) !== keyOf(database) && fs.existsSync(original)) files.add(original)
          const names = new Map()

          for (const file of files) {
            if (keyOf(await fs.promises.realpath(file)) !== keyOf(file)) throw new Error('Image references cannot be checked in a linked save.')
            for (const name of await pictureNames(file, area)) {
              const key = name.normalize('NFC').toUpperCase()

              if (!names.has(key)) names.set(key, name)
            }
          }
          assertCurrent()
          return [...names.values()]
        }

        session.storage = await enqueue(session, () => openStorage({ root, assertCurrent, references, validateIcon, backupDatabases }))
        assertCurrent()
        session.assertCurrent = assertCurrent
        session.references = references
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

    if (!session || token !== session.token || !session.storage) throw new Error('The theme folder is no longer open.')
    if (op === 'close') return revoke(id)
    if (!OPERATIONS.has(op) && op !== 'references') throw new Error('Unknown theme operation.')
    return enqueue(session, async () => {
      session.assertCurrent()
      const result = await (op === 'references' ? session.references(args[0]) : session.storage[op](...args))

      session.assertCurrent()
      return result
    })
  }

  return { invoke, revoke }
}
