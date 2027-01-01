// Only the pending navigation carries an alternative. A reopened URL cannot apply it to a ship with the same ID in a different save.
export const state = () => ({ pending: null })

export const mutations = {
  offer(state, selection) {
    state.pending = Object.freeze(selection)
  },
  clear(state) {
    state.pending = null
  },
}

export const actions = {
  async open({ commit, rootState, rootGetters, state }, { fleet, ship, changes }) {
    const campaign = rootGetters['history/campaign']
    const selection = { fleet, ship, changes, GameID: rootState.GameID, RaceID: rootState.RaceID, GameTime: rootState.GameTime, generation: rootState.freshness.generation, campaignId: campaign?.campaignId || null, branchId: campaign?.branchId || null, spy: rootState.config.get('spyNPR', false) === true }
    commit('offer', selection)
    try {
      await this.$router.push({ path: '/armour-replay', query: { find: 'armour-replay.attack', defender: String(ship) } })
    } catch (error) {
      if (state.pending === selection) commit('clear')
      throw error
    }
  },
}
