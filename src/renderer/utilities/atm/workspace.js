import { ipcRenderer } from 'electron'
import Vue from 'vue'

export const desktopThemes = typeof ipcRenderer.on === 'function'

const request = async (...args) => {
  const result = await ipcRenderer.invoke('theme-folder', ...args)
  if (result?.themeError) throw Object.assign(new Error(result.themeError.message), result.themeError)
  return result
}

export const openWorkspace = async (onError) => {
  const grant = await request('open')

  if (!grant) return null
  const listeners = new Set()
  const state = Vue.observable({ writable: false, closed: false })
  let closing
  const changed = (_event, token, area, name, error) => {
    if (token !== grant.token) return
    if (error) {
      detach()
      onError(error)
      return
    }
    for (const listener of listeners) listener(area, name)
  }
  const detach = () => {
    state.closed = true
    state.writable = false
    ipcRenderer.removeListener('theme-folder:changed', changed)
    listeners.clear()
  }
  const invoke = (op) => async (...args) => {
    if (state.closed) throw Object.assign(new Error('The theme folder is closed.'), { code: 'REVOKED' })
    try {
      return await request(op, grant.token, ...args)
    } catch (error) {
      if (error.code === 'REVOKED' && !state.closed) {
        detach()
        onError(error.message)
      }
      throw error
    }
  }
  const close = () => {
    if (!state.closed) {
      detach()
      closing = request('close', grant.token)
    }
    return closing
  }

  ipcRenderer.on('theme-folder:changed', changed)
  return Object.freeze({
    path: grant.path,
    get writable () { return state.writable },
    async authorize () {
      const accepted = await invoke('authorize')()
      state.writable = !state.closed && accepted
      return state.writable
    },
    usage: invoke('usage'),
    audit: invoke('audit'),
    recoverArchive: invoke('recoverArchive'),
    readBackup: invoke('readBackup'),
    planRestore: invoke('planRestore'),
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
    close,
    disconnect () {
      close()?.catch((error) => {
        if (error.code !== 'REVOKED') onError(error.message)
      })
    },
  })
}
