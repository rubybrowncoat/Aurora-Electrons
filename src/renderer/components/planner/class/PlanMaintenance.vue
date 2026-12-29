<template>
  <v-card is="page-section" section="class-planner.maintenance" class="panel" data-summary="See what more or fewer engineering spaces do to the failure rate, supplies and expected life of the ship." elevation="1">
    <div class="panel-head">
      <span>Engineering and maintenance</span>
      <span class="body-2 text--secondary">{{ fit.name }}</span>
    </div>
    <section-guide topic="class-planner.maintenance" />
    <template v-if="open">
      <div v-if="commercial" class="panel-body" data-plan="no-failures">The fit is commercial, so it has no maintenance failures and no expected life to plan.</div>
      <template v-else>
        <div v-if="unknown.length" class="panel-body warning--text" data-plan="life-unknown">Expected maintenance life not known: {{ unknown.join('; ') }}.</div>
        <template v-if="main">
          <div class="panel-body pb-0 body-2">Count of {{ main.name }}</div>
          <plan-sweep v-guide-anchor="'class-planner.maintenance.table'" :table="tables.engineering" input-label="Count" :columns="columns" :current="mainCount" :editable="editable" data-plan="engineering" @apply="useCount" />
        </template>
        <div v-else class="panel-body text--secondary">The race has no engineering spaces to fit.</div>
      </template>
    </template>
  </v-card>
</template>

<script>
import { engineeringTable, mainEngineering } from '../../../utilities/class-plan'
import { SWEEP_COLUMNS, around, withCount } from '../../../utilities/class-plan-view'
import SectionGuide from '../../guide/SectionGuide.vue'
import PageSection from '../../page/PageSection.vue'
import PlanSweep from './PlanSweep.vue'
import planSection from './plan-section'

export default {
  name: 'PlanMaintenance',
  components: { PageSection, PlanSweep, SectionGuide },
  mixins: [planSection('class-planner.maintenance', {
    engineering() {
      const { plan, context, evaluation, mainCount } = this

      return this.main && !this.commercial ? around(mainCount, 0).map((count) => () => (count === mainCount ? { input: count, evaluation } : engineeringTable(plan, context, [count])[0])) : []
    },
  })],
  data: () => ({ columns: ['tons', 'costBP', 'speedKmS', 'failureRate', 'msp', 'maintenanceLife'].map((key) => SWEEP_COLUMNS[key]) }),
  computed: {
    commercial() {
      return Boolean(this.evaluation.classification) && this.evaluation.classification.commercial === true
    },
    unknown() {
      const { value, inputs } = this.evaluation.figures.maintenanceLife

      return value === null ? inputs.missing : []
    },
    main() {
      return mainEngineering(this.plan, this.context)
    },
    mainCount() {
      const fitted = this.main && this.plan.parts.find(({ id }) => id === this.main.id)

      return fitted ? fitted.count : 0
    },
  },
  methods: {
    useCount(count) {
      this.$emit('change', withCount(this.plan, this.main.id, count))
    },
  },
}
</script>
