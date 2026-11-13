import { consume, refuse, listOf, NONE } from '../utilities/guide/registration'

// Topics are stored per owner (a route page, or the page overview) so that several pages mounted on one route, as the sections of a custom page are, never replace each other. Open state is local to each section guide; the store carries only the "open every guide" request.
export const state = () => ({ lists: {}, request: { seq: 0, open: false }, revision: 0 })

// Every read goes through the stored-list check: a list written by any path but the registration module's one-use commit reads as empty.
const read = (state, owner) => (Object.prototype.hasOwnProperty.call(state.lists, owner) ? listOf(state.lists[owner]) : NONE)

export const mutations = {
  bumpRevision (state, revision) { state.revision = revision },
  setTopics (state, payload) {
    if (!consume(payload)) { refuse(payload); return }
    const { topics, owner } = payload
    state.lists = { ...state.lists, [owner]: topics }
  },
  clearTopics (state, owner) {
    if (!Object.prototype.hasOwnProperty.call(state.lists, owner)) return
    const rest = { ...state.lists }
    delete rest[owner]
    state.lists = rest
  },
  requestGuides (state, open) { state.request = { seq: state.request.seq + 1, open } },
}

export const actions = {
  openAll ({ commit }) { commit('requestGuides', true) },
  closeAll ({ commit }) { commit('requestGuides', false) },
}

export const getters = {
  topicsOf: (state) => (owner) => read(state, owner),
  topicOf: (state) => (owner, id) => read(state, owner).find((topic) => topic.id === id) || null,
}
