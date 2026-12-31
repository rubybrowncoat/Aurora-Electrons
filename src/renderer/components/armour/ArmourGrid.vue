<template>
  <div class="armour-grid">
    <div v-if="initial.width > columns || initial.thickness > layers" class="armour-line mt-3">
      <template v-if="initial.width > columns">
        <v-text-field :value="left" type="number" min="1" :max="initial.width" label="Show from column" dense outlined hide-details @change="moveTo($event)" />
        <v-btn icon small aria-label="Previous columns" @click="moveTo((left - columns - 1 + initial.width) % initial.width + 1)"><v-icon small>mdi-chevron-left</v-icon></v-btn>
        <span class="caption">{{ view.length }} of {{ initial.width }} columns</span>
        <v-btn icon small aria-label="Next columns" @click="moveTo((left + columns - 1) % initial.width + 1)"><v-icon small>mdi-chevron-right</v-icon></v-btn>
      </template>
      <v-text-field v-if="initial.thickness > layers" :value="top" type="number" min="1" :max="initial.thickness" label="Show from layer" dense outlined hide-details @change="top = start($event, initial.thickness)" />
      <v-btn v-if="first" small text @click="focusHit">Show impact</v-btn>
    </div>
    <div ref="viewport" tabindex="0" class="armour-viewport" role="region" aria-label="Armour by column, from outermost layer inwards">
      <table :style="{ maxWidth: `${view.length * 60 + 68}px` }">
        <thead><tr><th scope="col">Layer</th><th v-for="col in view" :key="col.id" scope="col" :class="{ struck: col.struck }">{{ col.id }}</th></tr></thead>
        <tbody>
          <tr v-for="layer in visibleLayers" :key="layer">
            <th scope="row">{{ layer }}</th>
            <td v-for="col in view" :key="col.id" :class="cell(col, layer)" :aria-label="cellText(col, layer)" />
          </tr>
          <tr class="depth"><th scope="row">Lost</th><td v-for="col in view" :key="col.id" :class="{ struck: col.struck }">{{ col.after }}<span v-if="col.after === initial.thickness" aria-label="breached"> ×</span></td></tr>
        </tbody>
      </table>
    </div>
    <div class="armour-line mb-3">
      <span><i class="intact" />Intact</span>
      <span><i class="lost" />Earlier damage</span>
      <span v-if="first"><i class="new-loss" />Lost this hit</span>
      <span>× Breached column</span>
      <span v-if="first" class="struck">Column struck</span>
    </div>
  </div>
</template>

<script>
const layers = 12

export default {
  name: 'ArmourGrid',
  props: {
    initial: { type: Object, required: true },
    rows: { type: Array, required: true },
    selected: { type: Number, required: true },
  },
  data() {
    return { layers, left: 1, top: 1, available: 0, availableFont: 14 }
  },
  computed: {
    columns() {
      const digits = Math.max(String(this.initial.width).length, String(this.initial.thickness).length + 2)
      const width = Math.max(32, Math.ceil(digits * 0.6 * this.availableFont + 10))

      return Math.max(1, Math.min(48, Math.floor((this.available - 76) / (width + 3))))
    },
    first() { return this.rows[this.selected]?.visits[0] },
    visibleLayers() { return Array.from({ length: Math.min(layers, this.initial.thickness - this.top + 1) }, (_, index) => this.top + index) },
    view() {
      const { width } = this.initial
      const count = Math.min(this.columns, width)
      const result = Array.from({ length: count }, (_, index) => {
        const id = (this.left + index - 1) % width + 1
        const after = this.initial.depths[id - 1]

        return { id, before: after, after, struck: false }
      })

      for (let i = 0; i <= this.selected; i++) {
        for (const visit of this.rows[i].visits) {
          const col = result[(visit.column - this.left + width) % width]

          if (!col) continue
          col.after = visit.after
          if (i === this.selected) col.struck = true
          else col.before = visit.after
        }
      }

      return result
    },
  },
  watch: {
    rows: 'focusHit',
    selected: 'focusHit',
    columns: 'focusHit',
  },
  mounted() {
    this.observer = new ResizeObserver(([entry]) => {
      this.availableFont = parseFloat(getComputedStyle(entry.target).fontSize)
      this.available = entry.contentRect.width
    })
    this.observer.observe(this.$refs.viewport)
    this.focusHit()
  },
  beforeDestroy() {
    this.observer.disconnect()
  },
  methods: {
    start(value, size) { return Math.min(size, Math.max(1, Math.trunc(Number(value)) || 1)) },
    moveTo(value) {
      this.left = this.start(value, this.initial.width)
      this.$refs.viewport.scrollLeft = 0
    },
    focusHit() {
      const { width, thickness } = this.initial

      this.left = width > this.columns ? Math.max(1, (this.first?.column || 1) - Math.min(4, this.columns - 1)) : 1
      this.top = Math.max(1, Math.min((this.first?.before || 0) - 1, thickness - layers + 1))
      this.$nextTick(() => {
        const viewport = this.$refs.viewport
        const impact = viewport?.querySelector('th.struck')

        if (viewport) viewport.scrollLeft = impact ? impact.offsetLeft - viewport.clientWidth / 3 : 0
      })
    },
    cell(col, layer) { return layer <= col.before ? 'lost' : layer <= col.after ? 'new-loss' : 'intact' },
    cellText(col, layer) { return layer <= col.before ? 'Already lost' : layer <= col.after ? 'Lost this hit' : 'Intact' },
  },
}
</script>

<style lang="scss" scoped>
.armour-grid {
  .armour-viewport { position: relative; overflow: auto; margin: 4px 0 8px; }
  table { width: 100%; border-spacing: 3px; }
  th, td { min-width: 32px; height: 20px; padding: 0 4px; text-align: center; }
  th:first-child { width: 64px; position: sticky; left: 0; background: var(--ae-card); text-align: right; padding-right: 8px; }
  th { font-weight: 500; }
  .struck { box-shadow: inset 0 -2px var(--ae-primary); font-weight: 600; }
  .depth td { height: 28px; }
  i { display: inline-block; vertical-align: middle; width: 20px; height: 14px; margin-right: 6px; }
  .intact { background: color-mix(in srgb, var(--ae-primary) 40%, var(--ae-card)); }
  .lost { background: repeating-linear-gradient(-45deg, color-mix(in srgb, currentColor 32%, transparent) 0 2px, transparent 2px 6px); }
  .new-loss { background: var(--ae-shortfall); box-shadow: inset 0 0 0 2px currentColor; }
}
</style>
