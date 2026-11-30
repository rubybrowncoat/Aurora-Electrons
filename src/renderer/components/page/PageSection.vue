<script>
import { pageOfKey, sectionOf } from '../../utilities/sections'
import SectionFold from './SectionFold.vue'
import { registerSection, sectionRegistry, unregisterSection } from './section-registry'

// A top-level section of a page: the panel itself, drawn as a `v-card` with the attributes it is given and its key as `data-section`. Written `<v-card is="page-section" section="<page>.<slug>" class="panel" ...>` in place of the panel's `v-card`, so the panel's content is a slot the page can draw elsewhere. It draws nothing while the section is hidden, or while the section grid draws the page in a chosen order (components/page/SectionGrid.vue calls `drawn` in its own render). A section that does not fold itself gets a fold toggle at the start of its title; a folded section keeps its head and hides the rest. Without a `section` it is a plain panel.
export default {
  name: 'PageSection',
  inheritAttrs: false,
  props: {
    section: { type: String, default: null },
    tag: { type: String, default: 'v-card' },
  },
  // How many times the page has given this section new content while the section grid draws it: the grid's outlet reads it, so it draws the new content as well.
  data: () => ({ renders: 0 }),
  computed: {
    page () { return this.section ? pageOfKey(this.section) : null },
    definition () { return this.section ? sectionOf(this.section) : null },
    // The choices of the store's sections module; a section mounted where the app's store is not (a component mounted on its own) draws as designed.
    choices () { const getters = this.$store && this.$store.getters; return getters && getters['sections/isHidden'] ? getters : null },
    hidden () { return Boolean(this.section) && Boolean(this.choices) && this.choices['sections/isHidden'](this.section) },
    folded () { return Boolean(this.definition) && !this.definition.ownFold && Boolean(this.choices) && this.choices['sections/isFolded'](this.section) },
    inGrid () { return Boolean(this.page) && Boolean(sectionRegistry.gridPages[this.page]) },
    regionId () { return this.section ? `section-${this.section.replace(/\./g, '-')}` : null },
  },
  watch: {
    section (key, previous) {
      if (previous) unregisterSection(previous, this)
      if (key) registerSection(key, this)
    },
  },
  created () {
    if (this.section) registerSection(this.section, this)
  },
  updated () {
    if (this.inGrid) this.renders += 1
  },
  beforeDestroy () {
    if (this.section) unregisterSection(this.section, this)
  },
  methods: {
    // The panel as drawn, made with `h` of whichever render calls it: this section's own, or, `elsewhere`, the section grid's, which also needs the class and style the page gave the section (Vue puts those on a component's own root only).
    drawn (h, elsewhere = false) {
      const slot = this.$scopedSlots.default ? this.$scopedSlots.default({}) || [] : []
      const children = this.definition && !this.definition.ownFold ? this.withToggle(h, slot) : slot

      const attrs = { ...this.$attrs }

      if (this.section) {
        attrs['data-section'] = this.section
        attrs.id = attrs.id || this.regionId
        if (this.folded) attrs['data-folded'] = ''
      }

      const placed = elsewhere && this.$vnode ? this.$vnode.data : {}

      return h(this.tag, { attrs, on: this.$listeners, staticClass: placed.staticClass, class: placed.class, staticStyle: placed.staticStyle, style: placed.style }, children)
    },
    // The slot's nodes with the toggle first in the title, the head's first element, so the head keeps its layout and the section navigation keeps reading the title. The head and title are made anew, never changed in place: a static part of a template is one node the page keeps between renders.
    withToggle (h, nodes) {
      const index = nodes.findIndex((node) => node.tag && node.data && /(^|\s)panel-head(\s|$)/.test(node.data.staticClass || ''))

      if (index < 0) return nodes

      const head = nodes[index]
      const toggle = h(SectionFold, { key: 'section-fold', props: { section: this.section, folded: this.folded, controls: this.regionId } })
      const inner = head.children || []
      const at = inner.findIndex((node) => node.tag && !node.componentOptions)
      const children = at < 0 ? [toggle, ...inner] : inner.map((node, place) => (place === at ? h(node.tag, node.data, [toggle, ...(node.children || [])]) : node))

      return nodes.map((node, place) => (place === index ? h(head.tag, head.data, children) : node))
    },
  },
  render (h) {
    if (this.hidden || this.inGrid) return h()

    return this.drawn(h)
  },
}

</script>

<style lang="scss">
// A folded section keeps its head and hides the rest; it takes its own height even where a row or column would stretch it.
.panel[data-folded] > :not(.panel-head) {
  display: none !important;
}

.panel[data-folded] {
  height: auto !important;
  flex-grow: 0 !important;
}
</style>
