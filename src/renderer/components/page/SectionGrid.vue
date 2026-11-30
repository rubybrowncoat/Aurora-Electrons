<script>
import { ordered, isDefaultOrder, SECTION_PAGES, sectionOf } from '../../utilities/sections'
import SectionLayout from './SectionLayout.vue'
import { SectionOutlet, rootClassOf } from './section-outlet'
import { sectionRegistry } from './section-registry'

const BREAKPOINTS = ['xs', 'sm', 'md', 'lg', 'xl']
const SHARE = { full: 1, '1/2': 1 / 2, '1/3': 1 / 3, '2/3': 2 / 3, '5/12': 5 / 12, '7/12': 7 / 12 }

// The sections of the open page in the order chosen in the Sections drawer, each at its designed width from its breakpoint up, laid out in rows (`flex`) or in balanced columns (`masonry`) as the page's registry entry says (components/page/SectionLayout.vue). It draws only while the page's order is not the default one; the page then draws nothing of its sections in place (components/page/PageSection.vue). Each cell carries the page's own root class, from which the page's styles hang.
export default {
  name: 'SectionGrid',
  props: {
    page: { type: String, default: null },
  },
  data: () => ({ rootClass: '' }),
  computed: {
    order () { return this.page ? this.$store.getters['sections/choicesOf'](this.page).order : null },
    active () { return Boolean(this.page) && Boolean(SECTION_PAGES[this.page]) && !isDefaultOrder(this.page, this.order) },
    entries () {
      if (!this.active) return []

      const at = BREAKPOINTS.indexOf(this.$vuetify.breakpoint.name)

      return ordered(this.page, this.order).filter((key) => sectionRegistry.sections[key] && !this.$store.getters['sections/isHidden'](key)).map((key) => {
        const definition = sectionOf(key)
        const wide = definition.width === 'full' || !definition.from || at < BREAKPOINTS.indexOf(definition.from)
        const step = Object.keys(definition.wider || {}).filter((name) => BREAKPOINTS.indexOf(name) <= at).sort((a, b) => BREAKPOINTS.indexOf(b) - BREAKPOINTS.indexOf(a))[0]

        return { key, share: wide ? 1 : SHARE[step ? definition.wider[step] : definition.width], rootClass: this.rootClass, draw: (h) => h(SectionOutlet, { props: { section: sectionRegistry.sections[key] } }) }
      })
    },
    layout () { return this.page && SECTION_PAGES[this.page] ? SECTION_PAGES[this.page].layout : 'flex' },
  },
  watch: {
    active: { immediate: true, handler (active) { if (active) this.$nextTick(this.readRootClass) } },
  },
  methods: {
    readRootClass () {
      const match = this.$route.matched[0]

      this.rootClass = rootClassOf(match && match.instances.default)
    },
  },
  render (h) {
    if (!this.active) return h()

    return h(SectionLayout, { props: { cells: this.entries, layout: this.layout }, attrs: { 'data-section-grid': this.page } })
  },
}
</script>

<style lang="scss">
// While the grid draws the page (the grid follows the page in the layout), a column of the page that held only sections the grid now draws (each leaves a hidden `data-section-placed` marker) takes no room, so the grid starts where the page's first section would; a row left with no column shown has no height. A column that is empty by design keeps its place.
:has(~ [data-section-grid]) .row > :has(> [data-section-placed]):not(:has(> :not([data-section-placed]))) {
  display: none;
}
</style>
