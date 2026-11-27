import { consume, refuse, listOf, NONE } from '../utilities/guide/registration'

// Topics are stored per owner (a route page, or the page overview) so that several pages mounted on one route, as the sections of a custom page are, never replace each other. Open state is local to each section guide.
export const state = () => ({ lists: {}, revision: 0 })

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
}

export const getters = {
  topicsOf: (state) => (owner) => read(state, owner),
  topicOf: (state) => (owner, id) => read(state, owner).find((topic) => topic.id === id) || null,
}
