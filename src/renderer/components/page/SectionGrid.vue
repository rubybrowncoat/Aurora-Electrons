<script>
import { ordered, isDefaultOrder, SECTION_PAGES, sectionOf } from '../../utilities/sections'
import { sectionRegistry, setGridPage } from './section-registry'

const BREAKPOINTS = ['xs', 'sm', 'md', 'lg', 'xl']
const SHARE = { full: 1, '1/2': 1 / 2, '1/3': 1 / 3, '2/3': 2 / 3, '5/12': 5 / 12, '7/12': 7 / 12 }
const GAP = 24

// One section drawn by the grid: the section's own panel, made in this render, with the guide topics of the page it comes from (a section guide finds them by the owner its parents provide, and these parents are the grid's).
const SectionOutlet = {
  name: 'SectionOutlet',
  props: { section: { type: Object, required: true } },
  provide () {
    let vm = this.section.$parent

    while (vm && !vm.guideOwner) vm = vm.$parent

    return { guideOwner: vm ? vm.guideOwner : null }
  },
  render (h) {
    // Drawn again whenever the page gives the section new content.
    return this.section.renders >= 0 ? this.section.drawn(h, true) : null
  },
}

// The sections of the open page in the order chosen in the Sections drawer, each at its designed width from its breakpoint up, laid out in rows (`flex`) or in balanced columns (`masonry`) as the page's registry entry says. It draws only while the page's order is not the default one; the page then draws nothing of its sections in place (components/page/PageSection.vue). Each cell carries the page's own root class, from which the page's styles hang.
export default {
  name: 'SectionGrid',
  components: { SectionOutlet },
  props: {
    page: { type: String, default: null },
  },
  data: () => ({ heights: {}, rootClass: '' }),
  computed: {
    order () { return this.page ? this.$store.getters['sections/choicesOf'](this.page).order : null },
    active () { return Boolean(this.page) && Boolean(SECTION_PAGES[this.page]) && !isDefaultOrder(this.page, this.order) },
    entries () {
      if (!this.active) return []

      const at = BREAKPOINTS.indexOf(this.$vuetify.breakpoint.name)

      return ordered(this.page, this.order).filter((key) => sectionRegistry.sections[key] && !this.$store.getters['sections/isHidden'](key)).map((key) => {
        const definition = sectionOf(key)
        const wide = definition.width === 'full' || !definition.from || at < BREAKPOINTS.indexOf(definition.from)

        return { key, share: wide ? 1 : SHARE[definition.width] }
      })
    },
    layout () { return this.page && SECTION_PAGES[this.page] ? SECTION_PAGES[this.page].layout : 'flex' },
  },
  watch: {
    active: { immediate: true, handler (active) { this.mark(active, this.page) } },
    page (page, previous) {
      if (previous) setGridPage(previous, false)
      this.mark(this.active, page)
    },
  },
  mounted () {
    this.resizes = new ResizeObserver(() => this.measure())
  },
  beforeDestroy () {
    this.resizes.disconnect()
    if (this.page) setGridPage(this.page, false)
  },
  updated () {
    this.resizes.disconnect()
    ;(this.$refs.cell || []).forEach((cell) => this.resizes.observe(cell))
    this.measure()
  },
  methods: {
    mark (active, page) {
      if (page) setGridPage(page, active)
      if (active) this.$nextTick(this.readRootClass)
    },
    // The page's root class (`finances-page` and the like), from the container the page draws.
    readRootClass () {
      const match = this.$route.matched[0]
      const instance = match && match.instances.default
      const container = instance && instance.$el && instance.$el.querySelector && (instance.$el.classList.contains('container') ? instance.$el : instance.$el.querySelector('.container'))

      this.rootClass = container ? [...container.classList].filter((name) => !name.startsWith('container')).join(' ') : ''
    },
    // The drawn heights, which the masonry layout packs by on its next render.
    measure () {
      if (this.layout !== 'masonry') return

      const heights = {}

      ;(this.$refs.cell || []).forEach((cell) => {
        heights[cell.dataset.cell] = cell.offsetHeight
      })

      if (Object.keys(heights).some((key) => heights[key] !== this.heights[key])) this.heights = heights
    },
    cell (h, entry, flex) {
      return h('div', { key: entry.key, ref: 'cell', refInFor: true, class: ['section-grid__cell', this.rootClass], attrs: { 'data-cell': entry.key }, style: flex ? { flex: entry.share === 1 ? '0 0 100%' : `0 0 calc(${(entry.share * 100).toFixed(4)}% - ${(GAP * (1 - entry.share)).toFixed(2)}px)` } : null }, [h(SectionOutlet, { props: { section: sectionRegistry.sections[entry.key] } })])
    },
    // Runs of sections narrower than the page go into as many columns as fit, each into the shortest so far, in order; a full-width section stands alone between runs.
    masonry (h) {
      const blocks = []
      let run = []
      const flush = () => {
        if (!run.length) return

        const count = Math.max(1, Math.round(1 / run[0].share))
        const columns = Array.from({ length: count }, () => ({ height: 0, entries: [] }))

        run.forEach((entry) => {
          const column = columns.reduce((low, one) => (one.height < low.height ? one : low), columns[0])

          column.entries.push(entry)
          column.height += (this.heights[entry.key] || 1) + GAP
        })
        blocks.push(h('div', { key: `run-${blocks.length}`, class: 'section-grid__run' }, columns.map((column, index) => h('div', { key: index, class: 'section-grid__column' }, column.entries.map((entry) => this.cell(h, entry, false))))))
        run = []
      }

      this.entries.forEach((entry) => {
        if (entry.share === 1) {
          flush()
          blocks.push(this.cell(h, entry, false))
        } else {
          run.push(entry)
        }
      })
      flush()

      return blocks
    },
  },
  render (h) {
    if (!this.active) return h()

    const flex = this.layout !== 'masonry'

    return h('div', { class: ['section-grid', 'px-3', `section-grid--${this.layout}`], attrs: { 'data-section-grid': this.page } }, flex ? this.entries.map((entry) => this.cell(h, entry, true)) : this.masonry(h))
  },
}
</script>

<style lang="scss" scoped>
// The page's container ends in its bottom padding, which the page's own sections sit inside of; the grid follows the container, so it takes that padding back.
.section-grid {
  margin-top: -12px;
}

.section-grid--flex {
  display: flex;
  flex-wrap: wrap;
  align-items: flex-start;
  column-gap: 24px;
}

.section-grid__cell {
  min-width: 0;
}

.section-grid__run {
  display: flex;
  align-items: flex-start;
  gap: 24px;
}

.section-grid__column {
  flex: 1 1 0;
  min-width: 0;
}
</style>

<style lang="scss">
// While the grid draws the page (the grid follows the page in the layout), a column or row of the page left holding no section takes no room, so the grid starts where the page's first section would.
:has(~ [data-section-grid]) .row > :empty {
  display: none;
}

:has(~ [data-section-grid]) .row:not(:has(> :not(:empty))) {
  display: none;
}
</style>
