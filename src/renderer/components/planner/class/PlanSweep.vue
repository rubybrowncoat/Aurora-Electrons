<template>
  <div>
    <div v-if="table.error" class="panel-body error--text" role="alert">The table could not be worked out: {{ table.error }}</div>
    <div v-else-if="!table.rows" class="panel-body text--secondary">Working out the table…</div>
    <v-simple-table v-else dense class="plan-sweep" :class="{ 'is-stale': table.stale }" :aria-busy="String(table.stale)">
      <thead>
        <tr>
          <th scope="col" class="text-right">{{ inputLabel }}<span v-if="inputUnit" class="text--secondary"> ({{ inputUnit }})</span></th>
          <th v-for="column in columns" :key="`${column.label}-${column.unit}`" scope="col" :class="{ 'text-right': !column.wide }">{{ column.label }}<span v-if="column.unit" class="text--secondary"> ({{ column.unit }})</span></th>
          <th v-if="editable" scope="col"><span class="d-sr-only">Apply</span></th>
        </tr>
      </thead>
      <tbody>
        <tr v-for="row in table.rows" :key="row.input" :class="{ 'is-selected-row': row.input === current }" :data-input="row.input">
          <th scope="row" class="text-right">{{ padded(row.input, digits.input) }}</th>
          <td v-for="(column, index) in columns" :key="`${column.label}-${column.unit}`" :class="column.wide ? 'plan-sweep__wide' : 'text-right'">
            <brief-verdict v-if="column.verdict && column.verdict(row)" :verdict="column.verdict(row)" class="mr-2" /><warning-text v-if="column.warn" :text="column.text(row.evaluation, row)" /><template v-else-if="column.text">{{ column.text(row.evaluation, row) }}</template>
            <plan-figure v-else :value="valueOf(column, row)" :digits="digits.columns[index]" :result="column.read ? null : row.evaluation.figures[column.key]" />
          </td>
          <td v-if="editable" class="text-right plan-sweep__action">
            <span v-if="row.input === current" class="caption text--secondary" tabindex="-1" data-current>In the fit</span>
            <v-btn v-else-if="row.plan !== null" x-small outlined :disabled="table.stale" :aria-label="`Use ${count(row.input, 2)} for ${inputLabel.toLowerCase()}`" data-plan-action="apply-row" @click="use(row.input)">Use</v-btn>
          </td>
        </tr>
      </tbody>
    </v-simple-table>
    <div v-if="table.rows && columns.some(({ key }) => key === 'maintenanceLife')" class="panel-body pt-2 caption text--secondary">{{ lifeNote }}</div>
  </div>
</template>

<script>
import { LIFE_NOTE, decimalsOf, shownFigure } from '../../../utilities/class-plan-view'
import BriefVerdict from '../BriefVerdict.vue'
import PlanFigure from './PlanFigure.vue'
import WarningText from './WarningText.vue'
import planFormat from './plan-format'

// The selected fit with one input swept, a full fit on every row. A column reads a figure by `key`, a number by `read(evaluation, row)` or words by `text(evaluation, row)`, which wrap in a `wide` column and are drawn as a warning in a `warn` one, after the chip of a brief's `verdict(row)` where it gives one. A row whose `plan` is null has nothing to apply. `apply` carries the input of the row picked.
export default {
  name: 'PlanSweep',
  components: { BriefVerdict, PlanFigure, WarningText },
  mixins: [planFormat],
  props: {
    table: { type: Object, required: true },
    inputLabel: { type: String, required: true },
    inputUnit: { type: String, default: '' },
    columns: { type: Array, required: true },
    current: { type: Number, required: true },
    editable: { type: Boolean, default: false },
  },
  data: () => ({ lifeNote: LIFE_NOTE }),
  computed: {
    digits() {
      const { rows } = this.table

      return { input: decimalsOf(rows.map(({ input }) => input), 2), columns: this.columns.map((column) => (column.text ? 0 : decimalsOf(rows.map((row) => this.valueOf(column, row)), column.digits))) }
    },
  },
  // New rows around the one in the fit move it in the page, which takes the focus from it.
  beforeUpdate() {
    this.$_focused = this.$el.contains(document.activeElement) && document.activeElement.hasAttribute('data-current')
  },
  updated() {
    if (this.$_focused && document.activeElement === document.body) this.focusCurrent()
  },
  methods: {
    focusCurrent() {
      const current = this.$el.querySelector('[data-current]')

      if (current) current.focus()
    },
    // The row used becomes the one in the fit, whose words take the focus its button had.
    use(input) {
      this.$emit('apply', input)
      this.$nextTick(this.focusCurrent)
    },
    valueOf(column, row) {
      return column.read ? column.read(row.evaluation, row) : shownFigure(row.evaluation, column)
    },
  },
}
</script>

<style lang="scss">
.plan-sweep {
  td,
  th {
    white-space: nowrap;
    font-variant-numeric: tabular-nums;
  }

  // Below the 1080p layout the columns of words need the room of the heads.
  @media (max-width: 1903px) {
    thead th {
      white-space: normal !important;
    }
  }

  tbody th {
    font-weight: 400;
  }

  tr.is-selected-row {
    background: var(--ae-row-selected);
  }

  &.is-stale tbody {
    opacity: 0.55;
  }

  td.plan-sweep__wide {
    min-width: 150px;
    padding-top: 4px !important;
    padding-bottom: 4px !important;
    white-space: normal;
  }

  .plan-sweep__action {
    width: 84px;
    padding-left: 8px !important;
  }
}
</style>
