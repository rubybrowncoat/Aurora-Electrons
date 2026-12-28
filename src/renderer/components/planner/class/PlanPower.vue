<template>
  <v-card is="page-section" section="class-planner.power" class="panel" data-summary="Compare reactor output with what the weapons draw to recharge." elevation="1">
    <div class="panel-head">
      <span>Weapon power</span>
      <span class="body-2 text--secondary">{{ fit.name }}</span>
    </div>
    <section-guide topic="class-planner.power" />
    <template v-if="open">
      <div class="panel-body">
        <dl v-guide-anchor="'class-planner.power.balance'" class="plan-power" data-plan="power">
          <div v-for="line in lines" :key="line.label">
            <dt class="caption text--secondary">{{ line.label }}</dt>
            <dd :class="{ 'warning--text': line.short }"><plan-figure :value="line.value" :from="line.from" :digits="digits" :result="line.result" /></dd>
          </div>
        </dl>
        <div v-if="unknown.length" class="warning--text mt-2" data-plan="power-unknown">Not known: {{ unknown.join('; ') }}.</div>
        <div v-if="editable" v-guide-anchor="'class-planner.power.search'" class="mt-4">
          <v-btn ref="run" color="primary" depressed :class="{ 'v-btn--disabled': search.running }" :aria-disabled="String(search.running)" :disabled="!needsPower" data-plan-action="fit-reactors" @click="fitReactors">Fit reactors</v-btn>
          <v-btn v-if="search.running" ref="stop" outlined class="ml-2" data-plan-action="stop" @click="stopSearch">Stop</v-btn>
          <span v-if="noDemand" class="ml-3 text--secondary">No weapon of the fit draws power.</span>
          <div role="status">
            <div v-if="search.error" class="error--text mt-3">The search failed: {{ search.error }}</div>
            <div v-else-if="message" class="mt-3" data-plan="search-message">{{ message }}</div>
          </div>
          <plan-found v-if="found && found.plan" label="Package:" :text="packageText(found.package.entries)" :before="evaluation" :after="found.evaluation" :rows="foundRows" @apply="applyFound" />
        </div>
      </div>
    </template>
  </v-card>
</template>

<script>
import { planReactors } from '../../../utilities/class-plan'
import { FIGURES, SWEEP_COLUMNS, decimalsOf, shownFigure } from '../../../utilities/class-plan-view'
import SectionGuide from '../../guide/SectionGuide.vue'
import PageSection from '../../page/PageSection.vue'
import PlanFigure from './PlanFigure.vue'
import PlanFound from './PlanFound.vue'
import planSearch from './plan-search'
import planSection from './plan-section'

const read = (evaluation, key) => shownFigure(evaluation, FIGURES[key])
const spareOf = (evaluation) => {
  const output = read(evaluation, 'powerOutput')
  const demand = read(evaluation, 'powerDemand')

  return output === null || demand === null ? null : output - demand
}

export default {
  name: 'PlanPower',
  components: { PageSection, PlanFigure, PlanFound, SectionGuide },
  mixins: [planSearch, planSection('class-planner.power')],
  data: () => ({ foundRows: ['powerOutput', 'tons', 'costBP', 'speedKmS'].map((key) => SWEEP_COLUMNS[key]) }),
  computed: {
    lines() {
      const { evaluation } = this
      const from = this.baseline && this.baseline.evaluation
      const spare = spareOf(evaluation)
      const line = (key) => ({ label: `${FIGURES[key].label} ${FIGURES[key].unit}`, value: read(evaluation, key), from: read(from, key), result: evaluation.figures[key] })
      const demand = line('powerDemand')
      const output = line('powerOutput')

      return [demand, output, { label: 'Spare', value: spare, from: from ? spareOf(from) : null, result: demand.value === null ? demand.result : output.result, short: spare < 0 }]
    },
    digits() {
      return decimalsOf(this.lines.flatMap(({ value, from }) => [value, from]), FIGURES.powerDemand.digits)
    },
    unknown() {
      const { powerDemand, powerOutput } = this.evaluation.figures

      return [...new Set([...powerDemand.inputs.missing, ...powerOutput.inputs.missing])]
    },
    noDemand() {
      return read(this.evaluation, 'powerDemand') === 0
    },
    needsPower() {
      return read(this.evaluation, 'powerDemand') > 0
    },
    message() {
      const { found } = this

      if (!found) return this.search.outcome ? 'The search stopped before it found a package.' : ''
      if (found.outcome === 'optimal') return ''
      if (found.missing.length) return `The search needs figures that are not known: ${found.missing.join('; ')}.`
      if (found.plan) return 'The search did not judge every package. A lighter one may exist.'

      return found.outcome === 'infeasible' ? 'No package of ten reactors or fewer covers the demand with the designs of the race.' : 'The search stopped before it found a package.'
    },
  },
  methods: {
    fitReactors() {
      return this.runSearch(() => planReactors(this.plan, this.context))
    },
  },
}
</script>

<style lang="scss">
.plan-power {
  display: flex;
  flex-wrap: wrap;
  gap: 12px 40px;

  dd {
    margin: 0;
    font-size: calc(18px * var(--ae-font-scale));
    line-height: 1.5;
  }
}
</style>
