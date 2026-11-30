<script>
const GAP = 24

// The flex basis of a share of the row, the gaps between shares taken off.
const basis = (share) => (share === 1 ? '0 0 100%' : `0 0 calc(${(share * 100).toFixed(4)}% - ${(GAP * (1 - share)).toFixed(2)}px)`)

// Sections laid out in a grid, as the section grid (components/page/SectionGrid.vue) draws a page in a chosen order and a custom page (pages/custom.vue) draws its sections: in rows (`flex`) or in balanced columns (`masonry`). A container of a custom page draws a grid of its own inside a cell (`nested`). Each cell `{ key, share, rootClass, draw }` takes `share` of the row (1 for the full width), carries the root class of the page its section comes from, from which that page's styles hang, and holds what `draw(h)` makes.
export default {
  name: 'SectionLayout',
  props: {
    cells: { type: Array, required: true },
    layout: { type: String, default: 'flex' },
    // A grid inside a cell of another (a container of a custom page): no gutter of its own.
    nested: { type: Boolean, default: false },
  },
  data: () => ({ heights: {} }),
  mounted () {
    this.resizes = new ResizeObserver(() => this.measure())
    this.observeCells()
  },
  beforeDestroy () {
    this.resizes.disconnect()
  },
  updated () {
    this.observeCells()
  },
  methods: {
    observeCells () {
      this.resizes.disconnect()
      ;(this.$refs.cell || []).forEach((cell) => this.resizes.observe(cell))
      this.measure()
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
      return h('div', { key: entry.key, ref: 'cell', refInFor: true, class: ['section-grid__cell', entry.rootClass], attrs: { 'data-cell': entry.key }, style: flex ? { flex: basis(entry.share) } : null }, [].concat(entry.draw(h)))
    },
    // Runs of sections of one width narrower than the page go into as many columns of that width as fit (a 2/3 run is one column), each into the shortest so far, in order; a full-width section stands alone between runs, and a change of width starts a new run. The document order, and so the tab order, runs down each column and then across, while the section navigation's ticks run by the top of each section: packing by height has no row order to keep, and a column read top to bottom is the order a column layout is read in.
    masonry (h) {
      const blocks = []
      let run = []
      const flush = () => {
        if (!run.length) return

        const share = run[0].share
        const count = Math.max(1, Math.floor(1 / share + 1e-9))
        const columns = Array.from({ length: count }, () => ({ height: 0, entries: [] }))

        run.forEach((entry) => {
          const column = columns.reduce((low, one) => (one.height < low.height ? one : low), columns[0])

          column.entries.push(entry)
          column.height += (this.heights[entry.key] || 1) + GAP
        })
        blocks.push(h('div', { key: `run-${blocks.length}`, class: 'section-grid__run' }, columns.map((column, index) => h('div', { key: index, class: 'section-grid__column', style: { flex: basis(share) } }, column.entries.map((entry) => this.cell(h, entry, false))))))
        run = []
      }

      this.cells.forEach((entry) => {
        if (entry.share === 1) {
          flush()
          blocks.push(this.cell(h, entry, false))
        } else {
          if (run.length && run[0].share !== entry.share) flush()
          run.push(entry)
        }
      })
      flush()

      return blocks
    },
  },
  render (h) {
    const flex = this.layout !== 'masonry'

    return h('div', { class: ['section-grid', this.nested ? 'section-grid--nested' : 'px-3', `section-grid--${this.layout}`] }, flex ? this.cells.map((entry) => this.cell(h, entry, true)) : this.masonry(h))
  },
}
</script>

<style lang="scss">
// Not scoped: a scope of the layout's own would land on every panel it draws, which carries the scopes of its page alone.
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
  min-width: 0;
}
</style>
