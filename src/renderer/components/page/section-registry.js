import Vue from 'vue'

// The page sections mounted now, by key (components/page/PageSection.vue registers each), and the pages whose sections the section grid draws in a chosen order (components/page/SectionGrid.vue). Reactive, so the grid redraws as sections come and go.
export const sectionRegistry = Vue.observable({ sections: {}, gridPages: {} })

export const registerSection = (key, vm) => {
  Vue.set(sectionRegistry.sections, key, vm)
}

export const unregisterSection = (key, vm) => {
  if (sectionRegistry.sections[key] === vm) Vue.delete(sectionRegistry.sections, key)
}

export const setGridPage = (page, active) => {
  if (active) {
    Vue.set(sectionRegistry.gridPages, page, true)
  } else {
    Vue.delete(sectionRegistry.gridPages, page)
  }
}
