// One section drawn away from its page, by the section grid (components/page/SectionGrid.vue) or a custom page (pages/custom.vue): the section's own panel, made in this render (components/page/PageSection.vue `drawn`), with the guide topics of the page it comes from (a section guide finds them by the owner its parents provide, and these parents are the grid's) and, on a custom page, the page's `sectionHost`, so a component inside the section reads under the page's route as the page does.
export const SectionOutlet = {
  name: 'SectionOutlet',
  props: { section: { type: Object, required: true } },
  provide () {
    let vm = this.section.$parent

    while (vm && !vm.guideOwner) vm = vm.$parent

    return { guideOwner: vm ? vm.guideOwner : null, sectionHost: this.section.sectionHost || null }
  },
  render (h) {
    // Drawn again whenever the page gives the section new content.
    return this.section.renders >= 0 ? this.section.drawn(h, true) : null
  },
}

// A page's root class (`finances-page` and the like), from the container the page draws, from which the page's styles hang; '' when the page has none.
export const rootClassOf = (instance) => {
  const element = instance && instance.$el
  const container = element && element.querySelector && (element.classList.contains('container') ? element : element.querySelector('.container'))

  return container ? [...container.classList].filter((name) => !name.startsWith('container')).join(' ') : ''
}
