<template>
  <div class="plan-found mt-4" data-plan="found">
    <div class="plan-found__line"><strong>{{ label }}</strong> {{ text }}</div>
    <v-simple-table dense class="plan-found__table">
      <thead>
        <tr><th scope="col"><span class="d-sr-only">Fit</span></th><th v-for="row in rows" :key="row.label" class="text-right">{{ row.label }}<span v-if="row.unit" class="text--secondary"> ({{ row.unit }})</span></th></tr>
      </thead>
      <tbody>
        <tr><th scope="row">Now</th><td v-for="(row, index) in rows" :key="row.label" class="text-right">{{ padded(shown(before, row), digits[index]) }}</td></tr>
        <tr><th scope="row">With the package</th><td v-for="(row, index) in rows" :key="row.label" class="text-right"><plan-figure :value="shown(after, row)" :from="shown(before, row)" :digits="digits[index]" /></td></tr>
      </tbody>
    </v-simple-table>
    <v-btn small color="primary" depressed class="mt-2" data-plan-action="apply-found" @click="$emit('apply')">Apply the package</v-btn>
  </div>
</template>

<script>
import { decimalsOf, shownFigure } from '../../../utilities/class-plan-view'
import PlanFigure from './PlanFigure.vue'
import planFormat from './plan-format'

// The package a search found, with the fit as it is and as it would be. Nothing changes until it is applied.
export default {
  name: 'PlanFound',
  components: { PlanFigure },
  mixins: [planFormat],
  props: {
    label: { type: String, required: true },
    text: { type: String, required: true },
    before: { type: Object, required: true },
    after: { type: Object, required: true },
    rows: { type: Array, required: true },
  },
  computed: {
    digits() {
      return this.rows.map((row) => decimalsOf([shownFigure(this.before, row), shownFigure(this.after, row)], row.digits))
    },
  },
  methods: {
    shown: shownFigure,
  },
}
</script>

<style lang="scss">
.plan-found {
  th,
  td {
    white-space: nowrap;
    font-variant-numeric: tabular-nums;
  }

  tbody th {
    font-weight: 400;
  }
}
</style>
