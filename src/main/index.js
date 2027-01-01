import path from 'path'
import fs, { promises as fsPromises } from 'fs'

import { app, BrowserWindow, dialog, ipcMain, nativeTheme, net } from 'electron'
import Store from 'electron-store'
import envPaths from 'env-paths'

// Before the window and its handlers, so their errors are reported too.
import './sentry'
import { version } from '../../package.json'
import { validateIcon } from '../renderer/utilities/atm/icons-svg'
import { createUpdateService } from './app-updates'
import { RENDERER_URL } from './boot'
import { createThemeHost } from './theme-workspace'
import { openThemeStorage, WATCH_AREAS } from './theme-storage'
import { databaseOf, handleLaunch, launchDatabase, openWindow, windowRegistry } from './mainWindow'
import { createRecent, createSaveService } from './saves'
import { createStoreHost } from './store-host'

// Only windows of the same process share the browser locks that protect the campaign registry and history. The installed Linux launcher names no save; other launches pass the database beside the executable.
const resumeRecent = app.isPackaged && process.platform === 'linux'
const primary = app.requestSingleInstanceLock(resumeRecent ? {} : { database: launchDatabase() })

if (!primary) {
  app.quit()
} else if (!resumeRecent) {
  app.on('second-instance', (_event, _argv, _workingDirectory, additionalData) => handleLaunch(additionalData && additionalData.database))
  openWindow()
}

// The settings store's folder is the user-data folder (electron-store's default). Without it, settings fell back to conf's own default (electron-store-nodejs) and the history files couldn't be written at all. A packaged build carries the settings it kept there over once. Other apps with the same omission share that file, so it's only taken when it holds one of this app's keys, and a failed copy only costs the old settings, never the launch.
const settingsPath = path.join(app.getPath('userData'), 'config.json')
const legacySettingsPath = path.join(envPaths('electron-store', { suffix: 'nodejs' }).config, 'config.json')
const isOwnSettings = (settings) => Object.keys(settings).some((key) => ['appearance', 'darkMode', 'spyNPR', 'selectedSeparator'].includes(key) || key.startsWith('game.'))

if (app.isPackaged && !fs.existsSync(settingsPath) && fs.existsSync(legacySettingsPath)) {
  try {
    if (isOwnSettings(JSON.parse(fs.readFileSync(legacySettingsPath, 'utf8')))) {
      fs.mkdirSync(path.dirname(settingsPath), { recursive: true })
      fs.copyFileSync(legacySettingsPath, settingsPath)
    }
  } catch (error) {
    console.error(`Couldn't carry the settings over from ${legacySettingsPath}`, error)
  }
}

// Every window's settings and history files are read and written here, one request at a time (store-host.js; the window's electron-store is src/preload/store-client.js): two windows writing config.json from their own processes would drop each other's keys.
const storeHost = createStoreHost((options) => new Store(options))

ipcMain.on('aurora-store', (event, request) => {
  event.returnValue = storeHost.handle(request)
})

// The saves a window can switch to (src/main/saves.js): the recent ones live in their own file beside config.json, opened when first needed so that a damaged one cannot stop the launch.
const recentStore = { read: () => storeHost.store({ name: 'recent-saves' }).store, write: (value) => { storeHost.store({ name: 'recent-saves' }).store = value } }
// Keep release notices in a separate file so their update history does not affect app settings.
const updates = createUpdateService({
  fetch: (url, options) => net.fetch(url, options),
  // Node's fetch exposes the Location header for manual redirects.
  fetchFile: (url, options) => fetch(url, options),
  downloads: () => app.getPath('downloads'),
  version,
  progress: (transfer) => BrowserWindow.getAllWindows().forEach((window) => window.webContents.send('app-updates:progress', transfer)),
  store: { read: () => storeHost.store({ name: 'app-updates' }).store, write: (value) => { storeHost.store({ name: 'app-updates' }).store = value } },
  system: `${process.platform}-${process.arch}`,
  automatic: app.isPackaged,
  allowed: () => storeHost.store({}).get('checkForUpdates', true) === true,
  changed: (state) => BrowserWindow.getAllWindows().forEach((window) => window.webContents.send('app-updates:changed', state)),
})

ipcMain.handle('app-updates:state', () => updates.state())
ipcMain.handle('app-updates:check', () => updates.checkNow())
ipcMain.handle('app-updates:dismiss', (_event, tag) => updates.dismiss(tag))
ipcMain.handle('app-updates:dismissResult', (_event, digest) => updates.dismissResult(digest))
ipcMain.handle('app-updates:download', (_event, tag) => updates.download(tag))
ipcMain.handle('app-updates:cancel', (_event, tag) => updates.cancel(tag))

app.on('before-quit', (event) => {
  const cleanup = updates.stop()

  if (cleanup) {
    event.preventDefault()
    cleanup.then(() => app.quit())
  }
})

if (primary) {
  app.whenReady().then(() => {
    updates.check({ startup: true })
    setInterval(updates.check, 60 * 60 * 1000)
  })
}

const themes = createThemeHost({
  windows: windowRegistry,
  entry: RENDERER_URL,
  openStorage: openThemeStorage,
  areas: WATCH_AREAS,
  validateIcon,
  async confirm (parent, folder, write) {
    const { response } = await dialog.showMessageBox(parent, {
      type: 'question',
      title: 'Theme Manager',
      message: write ? 'Allow changes to Aurora’s appearance in this folder?' : 'Inspect Aurora’s appearance in this folder?',
      detail: write ? `${folder}\n\nClose Aurora first. Changes to pictures, icons and AuroraConfig.xml affect every game in this folder. If automatic repairs are enabled for this installation, missing pictures may be added immediately. Theme Manager can also save backups, working files and local history here. Saves and the game program remain unchanged.` : `${folder}\n\nRead configuration, pictures, backups and picture references in local saves. Watch for changes until disconnection. Saving changes requires separate approval.`,
      buttons: ['Cancel', write ? 'Allow changes' : 'Inspect folder'],
      defaultId: 0,
      cancelId: 0,
      noLink: true,
    })

    return response === 1
  },
})

// Electron only preserves the message of a rejected invoke. Return recovery details separately.
ipcMain.handle('theme-folder', async (...args) => {
  try {
    return await themes.invoke(...args)
  } catch ({ message, code = 'THEME', details }) {
    return { themeError: { message, code, details } }
  }
})
app.on('browser-window-created', (_event, window) => {
  const contents = window.webContents
  const id = contents.id

  contents.on('did-start-navigation', ({ isMainFrame, isSameDocument }) => {
    if (isMainFrame && !isSameDocument) themes.revoke(id)
  })
  contents.on('did-navigate-in-page', (_event, url, main) => {
    if (main && new URL(url).hash.split('?')[0] !== '#/settings') themes.revoke(id)
  })
  contents.on('render-process-gone', () => themes.revoke(id))
  contents.once('destroyed', () => themes.revoke(id))

  // The preview uses its opener's DOM, never an external page or another app window.
  contents.setWindowOpenHandler(({ url, frameName }) => windowRegistry.has(id) && new URL(contents.getURL()).hash.split('?')[0] === '#/settings' && url === 'about:blank' && frameName === 'atm-preview' ? { action: 'allow' } : { action: 'deny' })
  contents.on('did-create-window', (child) => {
    child.webContents.on('will-navigate', (event) => event.preventDefault())
    child.webContents.setWindowOpenHandler(() => ({ action: 'deny' }))
  })
})

const saveWindows = {
  ...windowRegistry,
  switchTo (id, database) {
    themes.revoke(id)
    windowRegistry.switchTo(id, database)
  },
}
const saves = createSaveService({ windows: saveWindows, recent: createRecent({ store: recentStore }), dialog, fs: fsPromises })

if (primary && resumeRecent) {
  // A second click during a slow file probe must not open another window on the installation folder.
  const opening = saves.latestAvailable(launchDatabase()).then((database) => openWindow(database))

  app.on('second-instance', () => opening.then(() => handleLaunch()))
}

// The database of the window that asks: the one it was opened for, or the save it has switched to. It is the most recent save once the file proves to be one.
ipcMain.handle('request-storage-path', async (event) => {
  const database = databaseOf(event.sender.id)

  saves.opened(database)

  return database
})

// The application's native theme (the colour scheme the native dialogs and the colour scheme query report) follows the renderer: the mode it draws with, or the system. The answer says whether the system is dark now, which the System policy reads once it asks for `system` again.
ipcMain.handle('theme:source', (_event, source) => {
  if (!['light', 'dark', 'system'].includes(source)) {
    throw new Error(`Unknown theme source: ${source}`)
  }

  nativeTheme.themeSource = source

  return { dark: nativeTheme.shouldUseDarkColors }
})

// The active save and the recent ones with the state of each file; the open dialog and switching (`saves:choose` and `saves:select` answer { ok, action, path, active, reason }, see src/main/saves.js); and taking a save off the recent list.
ipcMain.handle('saves:state', (event) => saves.state(event.sender.id))
ipcMain.handle('saves:choose', (event) => saves.choose(event.sender.id))
ipcMain.handle('saves:select', (event, file) => saves.select(event.sender.id, file))
ipcMain.handle('saves:forget', (event, file) => saves.forget(event.sender.id, file))

const FLAG_TYPES = { '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.gif': 'image/gif', '.bmp': 'image/bmp', '.webp': 'image/webp' }

// A race's flag from Aurora's `Flags` folder, beside the asking window's save, as a data URL; null when it is missing or unreadable. The name comes from the save, so only its base name is used and it never leaves that folder. On a case-sensitive file system, a name that differs only in case still matches. `database` is the save the asker took the name from: a request for the save a window has since left is not answered, so one save's flag is never taken for another's.
ipcMain.handle('read-flag', async (event, name, database) => {
  const file = typeof name === 'string' ? path.basename(name) : ''
  const type = FLAG_TYPES[path.extname(file).toLowerCase()]

  if (!type || !saves.flagsBelongTo(event.sender.id, database)) {
    return null
  }

  try {
    const folder = path.join(path.dirname(databaseOf(event.sender.id)), 'Flags')
    let data = await fsPromises.readFile(path.join(folder, file)).catch(() => null)

    if (!data) {
      const match = (await fsPromises.readdir(folder)).find((entry) => entry.toLowerCase() === file.toLowerCase())

      data = match ? await fsPromises.readFile(path.join(folder, match)) : null
    }

    return data ? `data:${type};base64,${data.toString('base64')}` : null
  } catch (error) {
    return null
  }
})

ipcMain.handle('save-png', (_event, imageData, filePath, title = 'Save Map as PNG') => {
  return dialog.showSaveDialog({
    title,
    defaultPath: filePath,
    filters: [
      { name: 'PNG Image', extensions: ['png'] },
    ],
  }).then((result) => {
    if (!result.canceled && result.filePath) {
      console.log('Saving PNG to', result.filePath, imageData.length)

      return fsPromises.writeFile(result.filePath, imageData, 'base64')
    }

    return result
  })
})

// A text file the renderer made (the Galaxy Map's positions as an SQL file), written where the save dialog says, as UTF-8. `filter` is the dialog's file type, { name, extensions }. Answers { canceled, filePath }, with the path written.
ipcMain.handle('save-text', async (_event, text, filePath, title, filter) => {
  const result = await dialog.showSaveDialog({ title, defaultPath: filePath, filters: [filter] })

  if (result.canceled || !result.filePath) {
    return { canceled: true, filePath: null }
  }

  await fsPromises.writeFile(result.filePath, text, 'utf8')

  return { canceled: false, filePath: result.filePath }
})

// Quit when all windows are closed.
app.on('window-all-closed', function () {
  // On macOS it is common for applications and their menu bar to stay active until the user quits explicitly with Cmd + Q
  if (process.platform !== 'darwin') app.quit()
})
