<template>
  <v-card is="page-section" section="class-planner.crew" class="panel" data-summary="Compare planned deployment times by crew, housing, size and class type." elevation="1">
    <div class="panel-head">
      <span>Deployment and crew</span>
      <span class="body-2 text--secondary">{{ fit.name }}</span>
    </div>
    <section-guide topic="class-planner.crew" />
    <template v-if="open">
      <div v-if="quarters" v-guide-anchor="'class-planner.crew.quarters'" class="panel-body" data-plan="quarters">
        <div><strong>Crew quarters:</strong> {{ quarters }}</div>
        <div v-if="lightest" class="text--secondary mt-1"><strong>Lightest that would house the crew:</strong> {{ lightest }}. For comparison only: the game picks the crew quarters again whenever the class is updated.</div>
      </div>
      <plan-sweep v-guide-anchor="'class-planner.crew.table'" :table="tables.months" input-label="Months" :columns="columns" :current="plan.months" :editable="editable" data-plan="crew" @apply="(months) => change({ months })" />
    </template>
  </v-card>
</template>

<script>
import { deploymentTable } from '../../../utilities/class-plan'
import { SWEEP_COLUMNS, TYPE_WORDS, countedNames } from '../../../utilities/class-plan-view'
import { valueOrNull } from '../../../utilities/provenance'
import SectionGuide from '../../guide/SectionGuide.vue'
import PageSection from '../../page/PageSection.vue'
import PlanSweep from './PlanSweep.vue'
import planSection from './plan-section'

const MONTHS = [1, 2, 3, 6, 9, 12, 18, 24, 36, 48, 60]
const fitted = (key) => ({ quarters }) => {
  const value = quarters && valueOrNull(quarters.fitted)

  return value ? value[key] : null
}

export default {
  name: 'PlanCrew',
  components: { PageSection, PlanSweep, SectionGuide },
  mixins: [planSection('class-planner.crew', {
    months() {
      const { plan, context, evaluation } = this

      return [...new Set([...MONTHS, plan.months])].sort((a, b) => a - b).map((months) => () => (months === plan.months ? { input: months, evaluation } : deploymentTable(plan, context, [months])[0]))
    },
  })],
  data: () => ({
    columns: [
      SWEEP_COLUMNS.crew,
      SWEEP_COLUMNS.quartersDemand,
      { label: 'Quarters', unit: 'HS', digits: 2, read: fitted('sizeHS') },
      { label: 'Quarters cost', unit: 'BP', digits: 1, read: fitted('cost') },
      SWEEP_COLUMNS.tons,
      { label: 'Type', text: ({ classification }) => TYPE_WORDS[classification ? classification.status : 'unavailable'] },
    ],
  }),
  computed: {
    quarters() {
      const { quarters } = this.evaluation

      return quarters && valueOrNull(quarters.fitted) ? this.describe(quarters.fitted.value) : ''
    },
    lightest() {
      const { quarters } = this.evaluation

      return quarters && quarters.fittedIsLightest === false && valueOrNull(quarters.lightest) ? this.describe(quarters.lightest.value) : ''
    },
  },
  methods: {
    describe({ entries, sizeHS, cost }) {
      return `${countedNames(entries, this.count) || 'none'} (${this.count(sizeHS, 2)} HS, ${this.count(cost, 1)} BP)`
    },
  },
}
</script>
