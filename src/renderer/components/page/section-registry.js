import Vue from 'vue'

// The page sections mounted now, by key (components/page/PageSection.vue registers each). Reactive, so the section grid (components/page/SectionGrid.vue) redraws as sections come and go.
export const sectionRegistry = Vue.observable({ sections: {} })

export const registerSection = (key, vm) => {
  Vue.set(sectionRegistry.sections, key, vm)
}

export const unregisterSection = (key, vm) => {
  if (sectionRegistry.sections[key] === vm) Vue.delete(sectionRegistry.sections, key)
}
