import { ipcRenderer } from 'electron'

import { isDismissed, newerRelease, olderLineRelease, packageFor } from '../utilities/app-updates'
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
    transfer: null,
    transferring: null,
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
  notice ({ dismissed, transferring }, { newer }) {
    // Keep Cancel within reach if another check or a change of save replaces the offer.
    return transferring || (newer && !isDismissed(newer, dismissed) ? newer : null)
  },
  // A published file can change without a new tag. Show a previous result separately, even if a change of save leaves no current offer.
  delivery ({ system, transfer }, { notice }) {
    const asset = notice && packageFor(notice, system)
    const matches = transfer && asset && transfer.tag === notice.tag && transfer.asset.name === asset.name && transfer.asset.size === asset.size && transfer.asset.digest === asset.digest

    return { asset, transfer: matches ? transfer : null, previous: matches ? null : transfer }
  },
  // The release for a save of Aurora 2.7.
  older ({ releases, system }) {
    return olderLineRelease(releases, system)
  },
}

export const mutations = {
  loaded (state, { releases, dismissed, answeredAt, asked, fault, system, automatic, transfer = null, transferring = null }) {
    Object.assign(state, { releases, dismissed, answeredAt, asked, fault, system, automatic, transfer, transferring })
  },
  progress (state, transfer) {
    state.transfer = transfer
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
    ipcRenderer.on('app-updates:progress', (_event, transfer) => commit('progress', transfer))

    commit('loaded', await ipcRenderer.invoke('app-updates:state'))
  },

  // The request by hand.
  async check ({ commit }) {
    commit('checking')

    const { wait, state: answer } = await ipcRenderer.invoke('app-updates:check')

    commit('loaded', answer)
    commit('checked', wait)
  },

  download (_, tag) {
    return ipcRenderer.invoke('app-updates:download', tag)
  },

  cancel (_, tag) {
    return ipcRenderer.invoke('app-updates:cancel', tag)
  },

  async dismissResult ({ commit }, digest) {
    commit('loaded', await ipcRenderer.invoke('app-updates:dismissResult', digest))
  },

  async dismiss ({ commit }, tag) {
    commit('loaded', await ipcRenderer.invoke('app-updates:dismiss', tag))
  },
}
