import { consume, refuse, listOf, NONE } from '../utilities/guide/registration'

const owners = new WeakMap()

export const state = () => ({ open: false, collapsed: false, topicId: null, activeCard: 0, topics: NONE, key: null, memory: {}, revision: 0 })
const topicOf = (state) => {
  const topics = listOf(state.topics)
  return topics.find(({ id }) => id === state.topicId) || topics[0] || null
}

export const mutations = {
  bumpRevision (state, revision) { state.revision = revision },
  setOpen (state, value) { state.open = value },
  setCollapsed (state, value) { state.collapsed = value },
  setTopicId (state, value) {
    if (listOf(state.topics).some(({ id }) => id === value)) {
      state.topicId = value
      if (state.key) state.memory = { ...state.memory, [state.key]: value }
    }
    state.activeCard = 0
  },
  setActiveCard (state, value) { state.activeCard = value },
  setTopics (state, payload) {
    if (!consume(payload)) { refuse(payload); return }
    const { topics, owner, key } = payload
    const previousTopic = state.key === key ? state.topicId : null
    const previousCard = state.activeCard
    owners.set(state, owner)
    state.topics = topics
    state.key = key || null
    const remembered = state.key && topics.some(({ id }) => id === state.memory[state.key]) ? state.memory[state.key] : null
    state.topicId = remembered || (topics[0] && topics[0].id) || null
    state.activeCard = previousTopic === state.topicId ? Math.min(previousCard, Math.max(0, ((topicOf(state) || {}).cards || []).length - 1)) : 0
  },
  clearTopics (state, owner) {
    if (owners.get(state) !== owner) return
    owners.delete(state)
    state.topics = NONE
    state.key = null
    state.topicId = null
    state.activeCard = 0
  },
}

export const actions = {
  toggle ({ commit, dispatch, state }) { return state.open ? dispatch('close') : commit('setOpen', true) },
  close ({ commit }) { commit('setOpen', false); commit('setCollapsed', false); commit('setActiveCard', 0) },
  openTopic ({ commit, state }, { topicId, card = 0 } = {}) {
    if (topicId && !listOf(state.topics).some(({ id }) => id === topicId)) return
    commit('setOpen', true)
    commit('setCollapsed', false)
    if (topicId) commit('setTopicId', topicId)
    commit('setActiveCard', card)
  },
}

export const getters = {
  open: (state) => state.open,
  collapsed: (state) => state.collapsed,
  topics: (state) => listOf(state.topics),
  topicIndex: (state) => Math.max(0, listOf(state.topics).findIndex(({ id }) => id === state.topicId)),
  currentTopic: topicOf,
  cards: (state) => (topicOf(state) || {}).cards || [],
}
