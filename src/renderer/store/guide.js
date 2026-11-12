import { markRaw } from 'vue'

// The contextual guide's session state. The guide is off until the reader opens it; nothing here persists between sessions.
//
// `topics` belongs to the one owner that registered it (the page or panel composing the current context), so a departing owner's teardown can never clear a replacement's registration. Anchors are DOM references kept out of reactivity (`markRaw`) and scoped to their owner.

export const state = () => ({
  open: false,
  collapsed: false,
  topicId: null,
  activeCard: 0,
  topics: [],
  owner: null,
  key: null,
  anchors: {},
  // The topic last chosen on each context key; remembered only while that context still has it.
  memory: {},
})

const cardsOf = (state) => {
  const topic = state.topics.find(({ id }) => id === state.topicId) || state.topics[0]

  return (topic && topic.cards) || []
}

export const mutations = {
  setOpen (state, value) { state.open = value },
  setCollapsed (state, value) { state.collapsed = value },
  setTopicId (state, value) {
    if (state.topics.some(({ id }) => id === value)) {
      state.topicId = value
      if (state.key) state.memory = { ...state.memory, [state.key]: value }
    }
    state.activeCard = 0
  },
  setActiveCard (state, value) { state.activeCard = value },
  // The context key (the route path) tells which remembered topic still means the same thing here.
  setTopics (state, { topics, owner, key }) {
    state.topics = topics
    state.owner = owner
    state.key = key || null

    const remembered = state.key && state.topics.some(({ id }) => id === state.memory[state.key]) ? state.memory[state.key] : null

    state.topicId = remembered || (state.topics[0] && state.topics[0].id) || null
    state.activeCard = 0
  },
  clearTopics (state, owner) {
    if (state.owner === owner) {
      state.topics = []
      state.owner = null
      state.topicId = null
      state.activeCard = 0
    }
  },
  registerAnchor (state, { id, el, owner }) {
    state.anchors = { ...state.anchors, [id]: markRaw({ el, owner }) }
  },
  unregisterAnchor (state, { id, owner }) {
    const current = state.anchors[id]

    if (current && current.owner === owner) {
      const next = { ...state.anchors }

      delete next[id]
      state.anchors = next
    }
  },
  clearAnchors (state, owner) {
    const next = {}

    Object.entries(state.anchors).forEach(([id, entry]) => {
      if (entry.owner !== owner) next[id] = entry
    })
    state.anchors = next
  },
}

export const actions = {
  toggle ({ commit, state }) { commit('setOpen', !state.open) },
  // Closing the guide clears the minimized surface and any highlights with it; the guide stays closed until opened again.
  close ({ commit }) { commit('setOpen', false); commit('setCollapsed', false); commit('setActiveCard', 0) },
  // Section-level entry points open one topic directly by its stable id.
  openTopic ({ commit, state }, { topicId, card = 0 } = {}) {
    if (topicId && !state.topics.some(({ id }) => id === topicId)) return

    commit('setOpen', true)
    commit('setCollapsed', false)
    if (topicId) commit('setTopicId', topicId)
    commit('setActiveCard', card)
  },
}

export const getters = {
  open: (state) => state.open,
  collapsed: (state) => state.collapsed,
  topics: (state) => state.topics,
  // The selected topic's index in `topics`, for prev/next and the view count.
  topicIndex (state) {
    const index = state.topics.findIndex(({ id }) => id === state.topicId)

    return index === -1 ? 0 : index
  },
  currentTopic (state) {
    return state.topics.find(({ id }) => id === state.topicId) || state.topics[0] || null
  },
  cards: (state) => cardsOf(state),
  anchors: (state) => state.anchors,
  anchorOf: (state) => (id) => (state.anchors[id] || {}).el || null,
}
