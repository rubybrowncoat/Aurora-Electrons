<template>
  <v-card is="page-section" section="class-planner.minerals" class="panel" data-summary="Compare the minerals each fit takes to build." elevation="1">
    <div class="panel-head"><span>Minerals</span></div>
    <section-guide topic="class-planner.minerals" />
    <v-simple-table v-if="open" v-guide-anchor="'class-planner.minerals.table'" dense class="plan-minerals" data-plan="minerals">
      <thead>
        <tr><th scope="col">Fit</th><th v-for="mineral in minerals" :key="mineral" scope="col" class="text-right">{{ mineral }}</th><th scope="col" class="text-right">Total</th></tr>
      </thead>
      <tbody>
        <tr v-for="row in fits" :key="row.key" :class="{ 'is-selected-row': row.key === fit.key }" :data-fit="row.key">
          <th scope="row">{{ row.name }}</th>
          <td v-for="mineral in minerals" :key="mineral" class="text-right"><plan-figure :value="amount(row, mineral)" :from="from(row, mineral)" :digits="digits[mineral]" /></td>
          <td class="text-right"><plan-figure :value="total(row)" :from="baseline && baseline.key !== row.key ? total(baseline) : null" :digits="digits.total" /></td>
        </tr>
      </tbody>
    </v-simple-table>
  </v-card>
</template>

<script>
import { decimalsOf } from '../../../utilities/class-plan-view'
import { MINERALS } from '../../../utilities/design-data'
import SectionGuide from '../../guide/SectionGuide.vue'
import PageSection from '../../page/PageSection.vue'
import PlanFigure from './PlanFigure.vue'
import planSection from './plan-section'

export default {
  name: 'PlanMinerals',
  components: { PageSection, PlanFigure, SectionGuide },
  mixins: [planSection('class-planner.minerals')],
  props: {
    fits: { type: Array, required: true },
  },
  data: () => ({ minerals: MINERALS }),
  computed: {
    digits() {
      return { ...Object.fromEntries(MINERALS.map((mineral) => [mineral, decimalsOf(this.fits.map((row) => this.amount(row, mineral)), 1)])), total: decimalsOf(this.fits.map(this.total), 1) }
    },
  },
  methods: {
    amount({ evaluation: { minerals } }, mineral) {
      return minerals ? minerals[mineral] : null
    },
    from(row, mineral) {
      return this.baseline && this.baseline.key !== row.key ? this.amount(this.baseline, mineral) : null
    },
    total({ evaluation: { minerals } }) {
      return minerals ? MINERALS.reduce((sum, mineral) => sum + minerals[mineral], 0) : null
    },
  },
}
</script>

<style lang="scss">
.plan-minerals {
  th,
  td {
    white-space: nowrap;
    padding: 4px 8px !important;
  }

  th:first-child,
  td:first-child {
    padding-left: 24px !important;
  }

  th:last-child,
  td:last-child {
    padding-right: 24px !important;
  }

  tbody th {
    max-width: 200px;
    overflow: hidden;
    text-overflow: ellipsis;
    font-weight: 400;
  }

  tr.is-selected-row {
    background: var(--ae-row-selected);
  }
}
</style>
