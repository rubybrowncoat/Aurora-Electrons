import { preflight } from '../utilities/capabilities'
import { failureWords } from '../utilities/provenance'
import { isRetired } from '../utilities/retired'

// Check the line once per opened copy. A result from a replaced copy cannot refuse the current save.

// The check of each copy of the save, so that every page asking for it shares the one that is running or done.
const checks = new WeakMap()

export const state = () => {
  return {
    // The freshness generation the latest check ran on; null until there is one.
    generation: null,
    // 'waiting' (no check yet), 'checking', 'ok' or 'failed'.
    outcome: 'waiting',
    // The latest successful line check; it is kept while a retry of the same copy runs or fails.
    result: null,
    // The freshness generation `result` belongs to; null while there is no result.
    resultGeneration: null,
    // Why the latest check failed, null otherwise.
    message: null,
    // When the latest check started, then when it ended.
    at: null,
  }
}

export const getters = {
  // The state of the check as it applies to the copy now open: 'waiting' while the latest check is for an earlier copy.
  status (state, _getters, rootState) {
    return state.generation === rootState.freshness.generation ? state.outcome : 'waiting'
  },
  // The result for the copy now open, or null until a check of that copy succeeds.
  line (state, _getters, rootState) {
    return state.resultGeneration === rootState.freshness.generation ? state.result : null
  },
  // Whether the copy now open is known to be refused: true only for a result of this copy whose line is refused. While the check is running or has failed (no result) nothing is refused, as a page is never held back for a check that has not answered.
  refused (_state, getters) {
    return getters.line !== null && getters.line.status === 'refused'
  },
}

export const mutations = {
  started (state, { generation, at }) {
    state.generation = generation
    state.outcome = 'checking'

    if (state.resultGeneration !== generation) {
      state.result = null
      state.resultGeneration = null
    }

    state.message = null
    state.at = at
  },
  settled (state, { result, at }) {
    state.outcome = 'ok'
    state.result = result
    state.resultGeneration = state.generation
    state.at = at
  },
  failed (state, { message, at }) {
    state.outcome = 'failed'
    state.message = message
    state.at = at
  },
}

const run = ({ commit, rootState }, { force }) => {
  const { database } = rootState
  const { generation } = rootState.freshness

  if (!database) {
    return Promise.resolve(null)
  } else if (!force && checks.has(database)) {
    return checks.get(database)
  }

  commit('started', { generation, at: Date.now() })

  let check = null

  // Only the latest check of the copy that is still the current one is taken: a retry supersedes the check it was started over, and a newer copy supersedes both.
  const settle = (mutation, payload) => {
    if (checks.get(database) === check && generation === rootState.freshness.generation && database === rootState.database) {
      commit(mutation, { ...payload, at: Date.now() })
    }
  }

  check = preflight(database).then((result) => {
    settle('settled', { result })

    return result
  }, (error) => {
    // A read that was refused because the copy it ran on has been replaced is not a failure of the check; only the failure of the check that is still current is reported.
    if (!isRetired(error) && checks.get(database) === check && generation === rootState.freshness.generation && database === rootState.database) {
      console.error('The capability preflight failed', error)
    }

    settle('failed', { message: failureWords(error) })

    return null
  })

  checks.set(database, check)

  return check
}

export const actions = {
  // Check the copy of the save now open, once: pages that need the answer before they read share it. Never rejects; resolves to the result, or null when the check failed or no save is open.
  preflight (context) {
    return run(context, { force: false })
  },
  // Check the copy now open again, after a failed check or to see a save altered since. Runs on the current generation, whatever the earlier check was on.
  async retry (context) {
    const { dispatch, getters, rootState } = context
    const { database } = rootState
    const refused = getters.refused
    const result = await run(context, { force: true })

    if (refused && rootState.database === database && result?.status === 'accepted' && getters.line === result) {
      await dispatch('empires/load', null, { root: true })
    }

    return result
  },
}
