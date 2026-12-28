<template>
  <v-card is="page-section" section="class-planner.maintenance" class="panel" data-summary="Fit engineering spaces and maintenance storage for a target maintenance life." elevation="1">
    <div class="panel-head">
      <span>Engineering and maintenance</span>
      <span class="body-2 text--secondary">{{ fit.name }}</span>
    </div>
    <section-guide topic="class-planner.maintenance" />
    <template v-if="open">
      <div v-if="commercial" class="panel-body" data-plan="no-failures">The fit is commercial, so it has no maintenance failures and no maintenance life to plan.</div>
      <template v-else>
        <div v-if="editable" v-guide-anchor="'class-planner.maintenance.search'" class="panel-body">
          <div class="plan-search__bar">
            <plan-number :value="years" name="Target life in years" label="Target life" suffix="years" above :max="100" class="plan-search__field" data-plan-field="years" @change="(value) => $emit('target', { years: value })" />
            <plan-number :value="parts" name="Most parts of engineering and storage" label="Most parts" :min="1" :max="200" whole class="plan-search__field" data-plan-field="parts" @change="(value) => $emit('target', { parts: value })" />
            <v-btn ref="run" color="primary" depressed class="plan-search__button" :class="{ 'v-btn--disabled': search.running }" :aria-disabled="String(search.running)" :disabled="evaluation.status !== 'resolved'" data-plan-action="fit-engineering" @click="fitEngineering">Fit engineering</v-btn>
            <v-btn v-if="search.running" ref="stop" outlined class="plan-search__button" data-plan-action="stop" @click="stopSearch">Stop</v-btn>
          </div>
          <v-progress-linear v-if="search.running" indeterminate height="3" class="mt-3" aria-label="Searching engineering packages" />
          <div role="status">
            <div v-if="search.error" class="error--text mt-3">The search failed: {{ search.error }}</div>
            <div v-else-if="message" class="mt-3" data-plan="search-message">{{ message }}</div>
            <div v-else-if="unknown.length" class="warning--text mt-3" data-plan="life-unknown">Maintenance life not known: {{ unknown.join('; ') }}.</div>
          </div>
          <plan-found v-if="found && found.plan" label="Package:" :text="packageText(found.package.picks)" :before="evaluation" :after="found.evaluation" :rows="foundRows" @apply="applyFound" />
        </div>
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
import { engineeringTable, mainEngineering, planEngineering } from '../../../utilities/class-plan'
import { SWEEP_COLUMNS, around, withCount } from '../../../utilities/class-plan-view'
import SectionGuide from '../../guide/SectionGuide.vue'
import PageSection from '../../page/PageSection.vue'
import PlanFound from './PlanFound.vue'
import PlanNumber from './PlanNumber.vue'
import PlanSweep from './PlanSweep.vue'
import planSearch from './plan-search'
import planSection from './plan-section'

const REASONS = Object.freeze({
  commercial: 'Every package leaves the class commercial, which has no maintenance life.',
  engineeringShortfall: 'With 1 HS of engineering or more the class becomes commercial, and with less no package reaches the target life.',
  largestFirst: 'The package uses the largest designs first. A slightly lighter mix may exist.',
  unsettled: 'The package keeps changing the hull it is sized for, so no lightest package was settled.',
})

export default {
  name: 'PlanMaintenance',
  components: { PageSection, PlanFound, PlanNumber, PlanSweep, SectionGuide },
  mixins: [planSearch, planSection('class-planner.maintenance', {
    engineering() {
      const { plan, context, evaluation, mainCount } = this

      return this.main && !this.commercial ? around(mainCount, 0).map((count) => () => (count === mainCount ? { input: count, evaluation } : engineeringTable(plan, context, [count])[0])) : []
    },
  })],
  props: {
    years: { type: Number, required: true },
    parts: { type: Number, required: true },
  },
  data: () => ({ columns: ['tons', 'costBP', 'speedKmS', 'failureRate', 'msp', 'maintenanceLife'].map((key) => SWEEP_COLUMNS[key]), foundRows: ['maintenanceLife', 'failureRate', 'msp', 'tons', 'costBP', 'speedKmS'].map((key) => SWEEP_COLUMNS[key]) }),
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
    message() {
      const { found } = this

      if (!found) return this.search.outcome ? 'The search stopped before it found a package.' : ''
      if (found.outcome === 'optimal') return ''
      if (found.missing.length) return `The search needs figures that are not known: ${found.missing.join('; ')}.`
      if (found.reason === 'largestFirst' && !found.plan) return `No package of ${this.count(this.parts)} parts or fewer was found that reaches ${this.count(this.years, 2)} years. The search did not try every mix.`
      if (REASONS[found.reason]) return REASONS[found.reason]
      if (found.plan) return 'The search stopped early. A lighter package may exist.'

      return found.outcome === 'infeasible' ? `No package of ${this.count(this.parts)} parts or fewer reaches ${this.count(this.years, 2)} years.` : 'The search stopped before it found a package that reaches the target.'
    },
  },
  watch: {
    years() {
      this.dropSearch()
    },
    parts() {
      this.dropSearch()
    },
  },
  methods: {
    fitEngineering() {
      return this.runSearch(() => planEngineering(this.plan, this.context, { targetYears: this.years, maxParts: this.parts }))
    },
    useCount(count) {
      this.$emit('change', withCount(this.plan, this.main.id, count))
    },
  },
}
</script>

<style lang="scss">
.plan-search__bar {
  display: flex;
  flex-wrap: wrap;
  align-items: flex-start;
  gap: 12px;
}

.plan-search__field {
  flex: 0 0 150px;
}

.plan-search__button.v-btn {
  height: 40px;
}
</style>
