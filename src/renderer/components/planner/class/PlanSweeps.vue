<template>
  <v-card is="page-section" section="class-planner.sweeps" class="panel" data-summary="Try a range of fuel loads or sensor counts on the fit, with armour, crew quarters and speed following each one." elevation="1">
    <div class="panel-head">
      <span>Fuel and sensor sweeps<v-chip v-if="hypothetical" x-small outlined color="warning" class="ml-2">Hypothetical parts</v-chip></span>
      <span class="body-2 text--secondary">{{ fit.name }}</span>
    </div>
    <section-guide topic="class-planner.sweeps" />
    <template v-if="open">
      <div class="panel-body plan-sweeps" data-plan="sweeps">
        <div v-guide-anchor="'class-planner.sweeps.range'">
          <div class="plan-sweeps__bar">
            <v-select :value="sweep.family" :items="families" label="Sweep" aria-label="What to sweep" dense outlined hide-details class="plan-sweeps__family" data-plan-field="sweep-family" @change="(family) => (sweep = { ...sweep, family })" />
            <v-autocomplete v-if="!isFuel" :value="sensor ? sensor.id : null" :items="sensorItems" label="Sensor" aria-label="Sensor design to sweep" no-data-text="No sensor design" dense outlined hide-details class="plan-sweeps__sensor" data-plan-field="sweep-sensor" @change="(sensorId) => (sweep = { ...sweep, sensorId })" />
            <v-text-field v-for="field in fields" :key="field.key" :value="range[field.key]" :label="field.label" :aria-label="field.name" :suffix="isFuel ? 'L' : undefined" :error-messages="domain.errors[field.key]" :inputmode="isFuel ? 'decimal' : 'numeric'" dense outlined hide-details="auto" autocomplete="off" class="plan-sweeps__number" :data-plan-field="`sweep-${field.key}`" @input="(text) => type(field.key, text)" />
            <v-btn ref="run" color="primary" depressed class="plan-sweeps__button" :class="{ 'v-btn--disabled': search.running }" :aria-disabled="String(search.running)" :disabled="!ready" data-plan-action="run-sweep" @click="run">Run sweep</v-btn>
            <v-btn v-if="search.running" ref="stop" outlined class="plan-sweeps__button" data-plan-action="stop-sweep" @click="stopSearch">Stop</v-btn>
            <v-btn v-if="typed" text class="plan-sweeps__button" data-plan-action="reset-sweep" @click="reset">Reset range</v-btn>
          </div>
          <div class="mt-3" data-plan="sweep-domain">
            <span v-if="problem" class="warning--text">{{ problem }}</span>
            <span v-else-if="domain.ok"><strong>Points to try:</strong> {{ preview.text }}. {{ preview.notes.join(' ') }}</span>
            <span v-else class="error--text">{{ domain.errors.domain || 'Correct the range to see its points.' }}</span>
          </div>
        </div>
        <dl v-guide-anchor="'class-planner.sweeps.fixed'" class="plan-sweeps__fixed mt-3" data-plan="sweep-fixed">
          <dt>Fixed in this sweep</dt>
          <dd v-for="item in fixed" :key="item.key"><span class="text--secondary">{{ item.label }}:</span> {{ item.text }}</dd>
        </dl>
        <div v-if="!isFuel" class="mt-3" data-plan="sweep-sensor-note">More copies add size, BP and crew. If one is destroyed, the others keep the capability. The detection range and emission stay those of a single sensor.</div>
        <div v-if="search.running" class="mt-3" data-plan="sweep-running">
          <v-progress-linear :value="search.progress * 100" height="3" aria-label="Sweep progress" />
          <div class="caption text--secondary mt-1">{{ count(Math.round(search.progress * domain.count)) }} of {{ count(domain.count) }} points worked out</div>
        </div>
        <div class="plan-sweeps__outcome" :class="{ 'mt-3': search.error || found }">
          <div role="status">
            <span v-if="search.error" class="error--text">The sweep failed: {{ search.error }}.</span>
            <span v-else-if="found" :class="{ 'warning--text': search.outcome.incomplete }" data-plan="sweep-status" :data-complete="String(!search.outcome.incomplete)"><v-icon v-if="search.outcome.incomplete" small color="warning" class="mr-1">mdi-alert-outline</v-icon>{{ statusLine }}</span>
          </div>
          <span v-if="points.length && !verdicts" class="text--secondary">The mission brief has no requirements to judge the points by.</span>
          <v-btn v-if="points.length" small text aria-label="Download the points as CSV" data-plan-action="sweep-csv" @click="exportCsv"><v-icon small left>mdi-download</v-icon>CSV</v-btn>
        </div>
      </div>
      <plan-sweep v-if="points.length" v-guide-anchor="'class-planner.sweeps.table'" :table="table" :input-label="isFuel ? 'Fuel asked for' : 'Copies'" :input-unit="isFuel ? 'L' : ''" :columns="columns" :current="current" :editable="editable" class="plan-sweeps__table" data-plan="sweep-table" @apply="use" />
    </template>
  </v-card>
</template>

<script>
import persistedView from '../../../mixins/persisted-view'
import { planText } from '../../../utilities/class-plan-view'
import { SWEEP_FAMILY, classSweepDomain, classSweepRun, judgeSweep, newWarnings, suggestedRange, sweepColumns, sweepContext, sweepCsv, sweepLine, sweepProblem, sweepSensors } from '../../../utilities/class-sweeps'
import { downloadText } from '../../../utilities/download'
import { describeSweep } from '../../../utilities/sweep-domain'
import SectionGuide from '../../guide/SectionGuide.vue'
import PageSection from '../../page/PageSection.vue'
import PlanSweep from './PlanSweep.vue'
import planSearch from './plan-search'
import planSection from './plan-section'

const FAMILIES = Object.freeze([{ text: 'Fuel carried', value: SWEEP_FAMILY.FUEL }, { text: 'Sensor count', value: SWEEP_FAMILY.SENSORS }])
const FIELDS = Object.freeze([{ key: 'min', label: 'From', name: 'From, the first value of the sweep' }, { key: 'max', label: 'To', name: 'To, the last value of the sweep' }, { key: 'step', label: 'Step', name: 'Step of the sweep' }])
// A field that was never typed in is null and follows the fit.
const UNTYPED = Object.freeze({ min: null, max: null, step: null })

const readSweep = (value) => {
  const textOrNull = (text) => text === null || (typeof text === 'string' && text.length <= 40)
  const range = (given) => given && FIELDS.every(({ key }) => textOrNull(given[key]))

  return value && Object.values(SWEEP_FAMILY).includes(value.family) && (value.sensorId === null || Number.isInteger(value.sensorId)) && range(value.fuel) && range(value.sensors) ? value : undefined
}

// `brief` is the draft of the page's mission brief. The points of a run are kept until the plan, the range, the family or the save changes.
export default {
  name: 'PlanSweeps',
  components: { PageSection, PlanSweep, SectionGuide },
  mixins: [
    planSearch,
    planSection('class-planner.sweeps'),
    persistedView({
      sweep: { key: 'classPlannerSweep', default: { family: SWEEP_FAMILY.FUEL, sensorId: null, fuel: { ...UNTYPED }, sensors: { ...UNTYPED } }, scope: 'race', normalise: readSweep },
    }),
  ],
  props: {
    brief: { type: Object, required: true },
  },
  data: () => ({ families: FAMILIES, fields: FIELDS }),
  computed: {
    isFuel() {
      return this.sweep.family === SWEEP_FAMILY.FUEL
    },
    hypothetical() {
      return this.plan.manual.length > 0 || this.plan.jump.mode === 'sized' || this.plan.cloak.mode === 'sized'
    },
    sensors() {
      return sweepSensors(this.plan, this.context)
    },
    sensor() {
      return this.isFuel ? null : this.sensors.find(({ id }) => id === this.sweep.sensorId) || this.sensors[0] || null
    },
    sensorItems() {
      return this.sensors.map(({ id, name, size, cost, tech }) => ({ value: id, text: `${name} · ${this.count(size.value, 2)} HS · ${this.count(cost, 1)} BP${tech && tech.obsolete ? ' · obsolete' : ''}` }))
    },
    subject() {
      return { family: this.sweep.family, plan: this.plan, context: this.context, sensor: this.sensor }
    },
    range() {
      const suggested = suggestedRange(this.subject)
      const typed = this.sweep[this.sweep.family]

      return Object.fromEntries(FIELDS.map(({ key }) => [key, typed[key] ?? suggested[key]]))
    },
    typed() {
      return Object.values(this.sweep[this.sweep.family]).some((text) => text !== null)
    },
    domain() {
      return classSweepDomain(this.sweep.family, this.range)
    },
    preview() {
      return describeSweep(this.domain, { format: (value) => this.count(value, 3) })
    },
    problem() {
      return sweepProblem(this.subject)
    },
    ready() {
      return this.domain.ok && !this.problem
    },
    // What a result belongs to beside the plan and the save.
    requested() {
      return JSON.stringify([this.sweep.family, this.sensor && this.sensor.id, this.domain.ok ? this.domain.signature : null])
    },
    fixed() {
      return sweepContext({ ...this.subject, evaluation: this.evaluation }, (value) => this.count(value, 2))
    },
    points() {
      return this.found ? this.found.points : []
    },
    table() {
      return { rows: this.points, stale: false, error: '' }
    },
    verdicts() {
      const judged = this.points.length ? judgeSweep(this.brief, this.points) : null

      return judged && new Map(this.points.map((point, index) => [point, judged[index]]))
    },
    columns() {
      const { verdicts, evaluation } = this
      const warned = this.points.some((point) => newWarnings(point.evaluation, evaluation))

      return [
        ...sweepColumns(this.sweep.family, (value) => this.count(value)),
        ...(warned ? [{ label: 'New warnings', wide: true, warn: true, text: (swept) => newWarnings(swept, evaluation) }] : []),
        ...(verdicts ? [{ label: 'Mission brief', wide: true, verdict: (point) => verdicts.get(point).verdict, text: (_evaluation, point) => (verdicts.get(point).verdict === 'meets' ? '' : verdicts.get(point).text) }] : []),
      ]
    },
    current() {
      const unnamed = (plan) => planText({ ...plan, name: '' })
      const text = unnamed(this.plan)
      const point = this.points.find(({ plan }) => plan && unnamed(plan) === text)

      return point ? point.input : -1
    },
    statusLine() {
      return sweepLine(this.search.outcome, (value) => this.count(value))
    },
  },
  watch: {
    requested() {
      this.dropSearch()
    },
  },
  methods: {
    type(key, text) {
      const { family } = this.sweep

      this.sweep = { ...this.sweep, [family]: { ...this.sweep[family], [key]: text } }
    },
    reset() {
      this.sweep = { ...this.sweep, [this.sweep.family]: { ...UNTYPED } }
    },
    run() {
      return this.runSearch(() => classSweepRun({ ...this.subject, domain: this.domain }))
    },
    use(input) {
      this.$emit('change', this.points.find((point) => point.input === input).plan)
      this.focusRun()
    },
    exportCsv() {
      downloadText(sweepCsv({ family: this.sweep.family, name: this.fit.name, sensor: this.sensor, outcome: this.search.outcome, fixed: this.fixed, brief: this.brief }), `class-${this.sweep.family}-sweep.csv`, 'text/csv;charset=utf-8')
    },
  },
}
</script>

<style lang="scss">
.plan-sweeps__bar {
  display: flex;
  flex-wrap: wrap;
  align-items: flex-start;
  gap: 12px;
}

.plan-sweeps__family {
  flex: 0 0 170px;
}

.plan-sweeps__sensor {
  flex: 1 1 280px;
  max-width: 460px;
}

.plan-sweeps__number {
  flex: 0 0 160px;
}

.plan-sweeps__button.v-btn {
  height: 40px;
}

.plan-sweeps__fixed {
  display: flex;
  flex-wrap: wrap;
  gap: 2px 24px;

  dt {
    flex: 1 1 100%;
    font-weight: 600;
  }

  dd {
    margin: 0;
  }
}

.plan-sweeps__outcome {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 4px 16px;
}

.plan-sweeps__table .v-data-table__wrapper {
  max-height: 560px;
  overflow: auto;

  thead th {
    max-width: 130px;
    white-space: normal;
    position: sticky;
    top: 0;
    z-index: 1;
    background: var(--ae-card);

    // A unit goes to the next line whole.
    span {
      display: inline-block;
      margin-left: 4px;
      white-space: nowrap;
    }
  }
}
</style>
