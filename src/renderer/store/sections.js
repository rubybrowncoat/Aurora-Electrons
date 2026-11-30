import { CUSTOM_VERSION, choicesIn, customPageOf, foldedOf, ordered, saveChoices, saveCustomPages, storedCustomPages, storedRecord, withCustomCategory, withCustomPage, withoutCustomCategory, withoutCustomPage } from '../utilities/sections'

// The section choices of every page and the custom pages (utilities/sections.js), as the settings hold them, and the folds made by hand in this session, which are never stored: a fold lasts past a restart only as a page's "starts folded" choice. Pages, the section navigation, the Sections drawer and Settings all read this one copy.
export const state = () => ({
  record: { version: 1, pages: {} },
  // The custom pages (pages/custom.vue) and their custom categories, `customPages` as the settings hold it.
  custom: { version: CUSTOM_VERSION, categories: [], pages: [] },
  // Key → folded, for each section folded or unfolded by hand since the app started.
  session: {},
})

export const getters = {
  choicesOf: (state) => (name) => choicesIn(state.record, name),
  orderOf: (state) => (name) => ordered(name, choicesIn(state.record, name).order),
  isHidden: (state) => (key) => choicesIn(state.record, key.split('.')[0]).hidden.includes(key),
  isFolded: (state) => (key) => foldedOf(key, state.record, state.session),
  hiddenCount: (state) => (name) => choicesIn(state.record, name).hidden.length,
  customPage: (state) => (id) => customPageOf(state.custom, id),
  // The fold made by hand this session under a key, null for none: a custom page folds its sections under keys of its own (`<page id>/<key>`).
  handFold: (state) => (key) => (Object.prototype.hasOwnProperty.call(state.session, key) ? state.session[key] : null),
  // For a section that folds itself: the fold it opens with, as its own `hand` choice: the fold by hand of this session, else folded when it is stored as starting folded, else null (its own rule decides).
  startHand: (state) => (key) => {
    if (Object.prototype.hasOwnProperty.call(state.session, key)) return state.session[key]

    return choicesIn(state.record, key.split('.')[0]).startsFolded.includes(key) ? true : null
  },
}

export const mutations = {
  setRecord (state, record) {
    state.record = record
  },
  setCustom (state, record) {
    state.custom = record
  },
  setFold (state, { key, folded }) {
    state.session = { ...state.session, [key]: folded }
  },
  clearFold (state, key) {
    state.session = Object.fromEntries(Object.entries(state.session).filter(([one]) => one !== key))
  },
}

export const actions = {
  // Reads the stored choices again: when the app starts and whenever the settings store is replaced.
  load ({ commit, rootGetters }) {
    commit('setRecord', storedRecord(rootGetters.config))
    commit('setCustom', storedCustomPages(rootGetters.config))
  },
  // Stores a custom page whole, in place of the page of its id or as a new one.
  putCustomPage ({ commit, state, rootGetters }, page) {
    commit('setCustom', saveCustomPages(rootGetters.config, withCustomPage(state.custom, page)))
  },
  removeCustomPage ({ commit, state, rootGetters }, id) {
    commit('setCustom', saveCustomPages(rootGetters.config, withoutCustomPage(state.custom, id)))
  },
  // Stores a custom category, `{ id, name, icon }`, in place of the category of its id or as a new one.
  putCustomCategory ({ commit, state, rootGetters }, category) {
    commit('setCustom', saveCustomPages(rootGetters.config, withCustomCategory(state.custom, category)))
  },
  // Deletes a custom category that no page is in, and says whether it did: a category in use is kept.
  removeCustomCategory ({ commit, state, rootGetters }, id) {
    const record = withoutCustomCategory(state.custom, id)

    if (record) commit('setCustom', saveCustomPages(rootGetters.config, record))

    return Boolean(record)
  },
  // Stores a page's choices, `{ order, hidden, startsFolded }`. A section whose "starts folded" choice changes drops its fold by hand, so it shows the choice at once.
  choose ({ commit, state, rootGetters }, { page, choices }) {
    const before = choicesIn(state.record, page).startsFolded

    commit('setRecord', saveChoices(rootGetters.config, page, choices))
    choices.startsFolded.filter((key) => !before.includes(key)).concat(before.filter((key) => !choices.startsFolded.includes(key))).forEach((key) => commit('clearFold', key))
  },
  // The designed order, every section shown and none folded, neither at the start nor by hand.
  reset ({ commit, dispatch, state }, page) {
    dispatch('choose', { page, choices: { order: null, hidden: [], startsFolded: [] } })
    Object.keys(state.session).filter((key) => key.split('.')[0] === page).forEach((key) => commit('clearFold', key))
  },
  fold ({ commit }, { key, folded }) {
    commit('setFold', { key, folded })
  },
  unfold ({ commit }, key) {
    commit('clearFold', key)
  },
}
