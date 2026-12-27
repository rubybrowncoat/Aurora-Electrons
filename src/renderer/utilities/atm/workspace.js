import { ipcRenderer } from 'electron'

export const desktopThemes = typeof ipcRenderer.on === 'function'

export const openWorkspace = async (onError) => {
  const grant = await ipcRenderer.invoke('theme-folder', 'open')

  if (!grant) return null
  const listeners = new Set()
  const changed = (_event, token, area, name, error) => {
    if (token !== grant.token) return
    if (error) {
      disconnect()
      onError(error)
      return
    }
    for (const listener of listeners) listener(area, name)
  }
  const disconnect = () => {
    ipcRenderer.removeListener('theme-folder:changed', changed)
    listeners.clear()
  }
  const invoke = (op) => (...args) => ipcRenderer.invoke('theme-folder', op, grant.token, ...args)

  ipcRenderer.on('theme-folder:changed', changed)
  return Object.freeze({
    path: grant.path,
    read: invoke('read'),
    list: invoke('list'),
    write: invoke('write'),
    remove: invoke('remove'),
    references: invoke('references'),
    placeholders: invoke('placeholders'),
    log: invoke('log'),
    backup: invoke('backup'),
    restore: invoke('restore'),
    restoreOriginals: invoke('restoreOriginals'),
    onChange (listener) {
      listeners.add(listener)
      return () => listeners.delete(listener)
    },
    async close () {
      disconnect()
      await invoke('close')()
    },
    disconnect,
  })
}
