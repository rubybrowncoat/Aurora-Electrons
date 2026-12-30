<template>
  <tr class="combat-row" :data-kind="row.kind">
    <th scope="row">
      <div class="combat-row__name">
        <v-btn v-if="open !== null" icon x-small :aria-label="`${open ? 'Close' : 'Open'} ${row.name}`" :aria-expanded="String(open)" data-combat-toggle @click="$emit('toggle')"><v-icon small>{{ open ? 'mdi-chevron-down' : 'mdi-chevron-right' }}</v-icon></v-btn>
        <div>
          <slot>{{ row.name }}</slot>
          <div v-if="row.without" class="combat-tier" data-row-without>{{ count(row.without) }} {{ row.without === 1 ? 'message lacks' : 'messages lack' }} a figure</div>
          <div v-if="row.hidden && open !== null" class="combat-tier" data-row-hidden>{{ count(row.hidden) }} {{ row.hidden === 1 ? 'loss' : 'losses' }} may hide messages</div>
        </div>
      </div>
    </th>
    <td class="text-right" data-row-events>{{ count(row.events) }}</td>
    <td v-for="column in columns" :key="column.id" class="text-right" :data-column="column.id">
      <template v-if="column.id === 'rate'"><span v-if="row.rate !== null" class="combat-figure" data-rate :data-value="row.rate">{{ percent(row.rate) }}</span><span v-else class="combat-tier" data-no-rate>No rate</span></template>
      <template v-else-if="row.states[column.id] !== undefined"><span :class="row.states[column.id] === null ? 'combat-tier' : 'combat-figure'" :data-state-figure="column.id" :data-value="row.states[column.id]">{{ row.states[column.id] === null ? 'Not stated' : count(row.states[column.id]) }}</span></template>
      <span v-else-if="!row.cells[column.id].length" class="combat-tier" data-not-stated>Not stated</span>
      <div v-for="figure in row.cells[column.id]" v-else :key="figure.metric" :data-metric="figure.metric" :data-reading="figure.reading" :data-value="figure.value">
        <span v-if="figure.reading === 'unknown'" class="combat-tier">Unknown</span>
        <template v-else><div v-if="figure.reading !== 'exact'" class="combat-tier">{{ words[figure.reading] }}</div><span class="combat-figure">{{ number(figure.value) }}</span></template>
        <span v-if="column.metrics.length > 1" class="combat-tier"> {{ units[figure.metric] }}</span>
        <div v-if="figure.reading === 'about-partial'" class="combat-tier">more may be missing</div>
      </div>
    </td>
    <td aria-hidden="true" />
  </tr>
</template>

<script>
import countFormat from '../../mixins/count-format'
import { UNITS } from '../../utilities/saturation-view'

// One row of the Combat summary's tables: a kind of message, or a part of one, with its figures as far as the messages carry them (utilities/saturation-view.js `rowOf`). A rounded figure is only ever "about", never "at least". `open` is null for a part, which does not open; what losses may hide is said on the row it is a part of, since they are those of the whole interval. The slot replaces the name.
export default {
  mixins: [countFormat],
  props: {
    row: { type: Object, required: true },
    columns: { type: Array, required: true },
    open: { type: Boolean, default: null },
  },
  data() {
    return { units: UNITS, words: { 'at-least': 'at least', about: 'about', 'about-partial': 'about' } }
  },
  methods: {
    // Damage is written with up to three decimals.
    number(value) {
      return this.count(value, Number.isInteger(value) ? 0 : 3)
    },

    percent(rate) {
      return `${this.count(rate * 100, 1)}%`
    },
  },
}
</script>

<style lang="scss" scoped>
.combat-row__name {
  display: flex;
  align-items: flex-start;
  gap: 6px;
  min-width: 170px;
  font-weight: 500;
  overflow-wrap: anywhere;
}

.combat-tier {
  font-weight: 400;
  font-size: calc(12px * var(--ae-font-scale));
  color: var(--ae-muted);
}

.combat-figure {
  font-size: calc(15px * var(--ae-font-scale));
  line-height: 1.25;
}
</style>
