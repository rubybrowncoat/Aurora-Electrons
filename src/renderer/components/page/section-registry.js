import Vue from 'vue'

// The page sections mounted now, by key (components/page/PageSection.vue registers each). Reactive, so the section grid (components/page/SectionGrid.vue) redraws as sections come and go.
export const sectionRegistry = Vue.observable({ sections: {} })

// A section of a page that a custom page hosts (pages/custom.vue provides `sectionHost` to the page) registers with that host instead, so it is drawn there and never taken for a section of the open route's page.
export const registerSection = (key, vm) => {
  if (vm.sectionHost) {
    vm.sectionHost.register(key, vm)
  } else {
    Vue.set(sectionRegistry.sections, key, vm)
  }
}

export const unregisterSection = (key, vm) => {
  if (vm.sectionHost) {
    vm.sectionHost.unregister(key, vm)
  } else if (sectionRegistry.sections[key] === vm) {
    Vue.delete(sectionRegistry.sections, key)
  }
}
