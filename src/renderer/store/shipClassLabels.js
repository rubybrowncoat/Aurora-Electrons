export const state = () => ({ catalog: null })

export const mutations = {
  setCatalog(state, catalog) {
    state.catalog = catalog
  },
}
