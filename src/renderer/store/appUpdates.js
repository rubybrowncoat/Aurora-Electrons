import { ipcRenderer } from 'electron'

import { isDismissed, newerRelease, olderLineRelease } from '../utilities/app-updates'
import { version } from '../../../package.json'

// The published releases of the app, as the main process keeps them from its last answer (src/main/app-updates.js), and which of them this window offers.
export const state = () => {
  return {
    releases: [],
    dismissed: [],
    answeredAt: null,
    // The latest request, { at, byPlayer, result }, or null before the first. Only Settings tells how it ended.
    asked: null,
    // Why the app cannot ask by itself: its kept record cannot be read ('read') or written ('write'), else null.
    fault: null,
    // `<platform>-<arch>`, null in web mode.
    system: null,
    // Whether this build asks by itself.
    automatic: false,
    // The major Aurora version a release has to read (utilities/app-updates.js `lineToRead`), as components/navigation/UpdateNotice.vue follows it.
    line: null,
    checking: false,
    // When GitHub can be asked again, after a request by hand that came too soon to be sent.
    wait: null,
  }
}

export const getters = {
  // The newest release to offer, dismissed or not.
  newer ({ releases, system, line }) {
    return newerRelease({ releases, running: version, system, line })
  },
  // The release the footer announces.
  notice ({ dismissed }, { newer }) {
    return newer && !isDismissed(newer, dismissed) ? newer : null
  },
  // The release for a save of Aurora 2.7.
  older ({ releases, system }) {
    return olderLineRelease(releases, system)
  },
}

export const mutations = {
  loaded (state, { releases, dismissed, answeredAt, asked, fault, system, automatic }) {
    Object.assign(state, { releases, dismissed, answeredAt, asked, fault, system, automatic })
  },
  line (state, line) {
    state.line = line
  },
  checking (state) {
    state.checking = true
  },
  checked (state, wait) {
    state.checking = false
    state.wait = wait
  },
}

export const actions = {
  // Reads what the main process keeps and follows it from then on. Called once, by the layout's notice.
  async start ({ commit }) {
    ipcRenderer.on('app-updates:changed', (_event, answer) => commit('loaded', answer))

    commit('loaded', await ipcRenderer.invoke('app-updates:state'))
  },

  // The request by hand.
  async check ({ commit }) {
    commit('checking')

    const { wait, state: answer } = await ipcRenderer.invoke('app-updates:check')

    commit('loaded', answer)
    commit('checked', wait)
  },

  async dismiss ({ commit }, tag) {
    commit('loaded', await ipcRenderer.invoke('app-updates:dismiss', tag))
  },
}
