<template>
  <v-card is="page-section" section="sensors.lead-sweep" class="panel lead-sweep" data-summary="Try one input of the scenario over a range and compare the lead time and the moments to fire." elevation="1" data-sensors="lead-sweep">
    <div class="panel-head">
      <span>Lead time sweep</span>
      <v-btn-toggle v-model="view" mandatory dense aria-label="How the sweep is shown" data-lead-sweep="view">
        <v-btn value="chart" small aria-label="Chart"><v-icon small>mdi-chart-line</v-icon></v-btn>
        <v-btn value="table" small aria-label="Table"><v-icon small>mdi-table</v-icon></v-btn>
      </v-btn-toggle>
      <fleet-basis v-if="hosted" :chips="rests" mode="lead" />
    </div>
    <section-guide topic="sensors.lead-sweep" />
    <div v-if="!read" class="panel-body caption text--secondary" data-lead-sweep="empty"><ui-prose :text="emptyText" /></div>
    <template v-else>
      <div class="panel-body">
        <div v-guide-anchor="'sensors.lead-sweep.range'" class="lead-sweep__bar">
          <v-select v-model="input" :items="inputItems" label="Sweep" aria-label="What to sweep" dense outlined hide-details class="lead-sweep__input" data-lead-sweep="input" />
          <v-text-field v-for="bound in bounds" :key="bound.key" :value="range[bound.key]" :label="bound.label" :aria-label="`${bound.name} of the sweep`" :suffix="unit" :error-messages="sweep.errors[bound.key]" dense outlined hide-details="auto" autocomplete="off" class="lead-sweep__number" :data-lead-sweep="bound.key" @input="type(bound.key, $event)" />
          <v-btn v-if="ranges[input]" text data-lead-sweep="reset" @click="reset">Reset range</v-btn>
        </div>
        <div v-if="sweep.problem" class="caption mt-2" data-lead-sweep="problem">{{ sweep.problem }}</div>
        <div v-else-if="sweep.ok" class="caption text--secondary mt-2" data-lead-sweep="domain">{{ sweep.text }}. {{ sweep.notes.join(' ') }}</div>
        <div v-if="sweep.ok && !hosted" class="caption text--secondary" data-lead-sweep="held">Held fixed: {{ held }}</div>
        <div v-if="sweep.ok && sweep.missingCount.length" class="caption mt-1" data-lead-sweep="missing">The moments to fire are not known. {{ needs(sweep.missingCount) }}</div>
      </div>
      <div v-if="sweep.ok && view === 'chart'" v-guide-anchor="'sensors.lead-sweep.plot'" class="panel-body pt-0">
        <template v-if="hasLead">
          <div class="legend"><span class="legend-item"><series-key :color="colors[0]" kind="line" />Lead time (s)</span></div>
          <chart-canvas type="line" :data="leadChart.data" :options="leadChart.options" :height="240" :label="`Lead time in seconds against ${axis}`" />
        </template>
        <template v-if="hasFirings">
          <div class="legend mt-3"><span class="legend-item mr-4"><series-key :color="colors[1]" kind="line" />{{ firesName }}, at least</span><span class="legend-item"><series-key :color="colors[2]" kind="line" />{{ firesName }}, at most</span></div>
          <chart-canvas type="line" :data="firingChart.data" :options="firingChart.options" :height="180" :label="`${firesName}, at least and at most, against ${axis}`" />
        </template>
        <div v-for="gap in gaps" :key="gap.code" class="caption mt-1" :data-lead-gap="gap.code">{{ gap.text }}</div>
      </div>
      <wide-table v-else-if="sweep.ok" label="Lead time sweep">
        <v-data-table :headers="headers" :items="sweep.rows" item-key="key" :items-per-page.sync="perPage" :footer-props="{ itemsPerPageOptions: pageSizes }" dense data-lead-sweep="table">
          <template #[`item.value`]="{ item }"><span class="text-no-wrap" :data-sweep-value="item.value">{{ count(item.value, 3) }} {{ unit }}</span></template>
          <template #[`item.detection`]="{ item }"><span class="text-no-wrap">{{ isAvailable(item.detection) ? distanceText(item.detection.value, count) : '—' }}</span></template>
          <template #[`item.lead`]="{ item }"><span class="text-no-wrap">{{ shown(item.lead, 1, ' s') }}</span></template>
          <template #[`item.firings`]="{ item }"><span class="text-no-wrap">{{ firingsText(item.firings, count) || '—' }}</span></template>
          <template #[`item.reason`]="{ item }"><div v-if="sweepReason(item.reason) || item.note" class="caption text--secondary lead-sweep__note">{{ sweepReason(item.reason) || item.note }}</div></template>
        </v-data-table>
      </wide-table>
    </template>
  </v-card>
</template>

<script>
import countFormat from '../../mixins/count-format'
import persistedView, { oneOf } from '../../mixins/persisted-view'
import { activeAppearance } from '../../utilities/appearance'
import { LEAD_SWEEPS, distanceText, firingsText, needs, sweepBasis, sweepReason, sweepRows } from '../../utilities/lead-time-view'
import { DEFENCE_MODES } from '../../utilities/pd-lead-time'
import { isAvailable } from '../../utilities/provenance'
import ChartCanvas from '../charts/ChartCanvas.vue'
import SeriesKey from '../charts/SeriesKey.vue'
import { chartTheme } from '../charts/theme'
import SectionGuide from '../guide/SectionGuide.vue'
import UiProse from '../help/UiProse.vue'
import PageSection from '../page/PageSection.vue'
import WideTable from '../page/WideTable.vue'
import FleetBasis from './FleetBasis.vue'

const BOUNDS = Object.freeze([Object.freeze({ key: 'min', label: 'From', name: 'First value' }), Object.freeze({ key: 'max', label: 'To', name: 'Last value' }), Object.freeze({ key: 'step', label: 'Step', name: 'Step' })])
const INPUT_ITEMS = Object.freeze(Object.entries(LEAD_SWEEPS).map(([value, { label }]) => Object.freeze({ value, text: label })))
const validRanges = (value) => Boolean(value) && typeof value === 'object' && Object.entries(value).every(([input, range]) => LEAD_SWEEPS[input] && range && BOUNDS.every(({ key }) => typeof range[key] === 'string'))

// The sweep of the Lead time mode: one input of the scenario `read` (as in LeadTimeAnswer.vue) tried over a range that is kept for each input, as a chart or a table. The start distance is not used, so the moments to fire are the least and the most.
export default {
  name: 'LeadTimeSweep',
  components: { ChartCanvas, FleetBasis, PageSection, SectionGuide, SeriesKey, UiProse, WideTable },
  mixins: [
    countFormat,
    persistedView({
      input: { key: 'sensorsLeadSweepInput', default: 'salvoSpeed', scope: 'race', valid: oneOf(Object.keys(LEAD_SWEEPS)) },
      ranges: { key: 'sensorsLeadSweepRanges', default: {}, scope: 'race', valid: validRanges },
      view: { key: 'sensorsLeadSweepView', default: 'chart', valid: oneOf(['chart', 'table']) },
    }),
  ],
  props: {
    read: { type: Object, default: null },
    // What the scenario rests on: chips in the heading on a custom page (`hosted`), else a line in the panel.
    basis: { type: Array, default: () => [] },
    hosted: { type: Boolean, default: false },
    emptyText: { type: Array, default: () => [] },
  },
  data() {
    return { bounds: BOUNDS, inputItems: INPUT_ITEMS, pageSizes: [15, 50, -1], perPage: 15 }
  },
  computed: {
    unit() {
      return LEAD_SWEEPS[this.input].unit
    },

    axis() {
      return `${LEAD_SWEEPS[this.input].label.toLowerCase()} (${this.unit})`
    },

    range() {
      return this.ranges[this.input] || LEAD_SWEEPS[this.input].range
    },

    sweep() {
      return sweepRows({ input: this.input, range: this.range, read: this.read, count: this.count })
    },

    rests() {
      return sweepBasis(this.basis, this.input)
    },

    held() {
      return this.rests.filter(({ key, missing }) => key !== this.input && !missing).map(({ text }) => text).join(' · ')
    },

    firesName() {
      return this.read.scenario.mode === DEFENCE_MODES.interceptor ? 'Launches of one launcher' : 'Firings of one weapon'
    },

    headers() {
      return [
        { text: LEAD_SWEEPS[this.input].label, value: 'value', align: 'end', width: '17%' },
        { text: 'Seen at', value: 'detection', align: 'end', width: '15%', sortable: false },
        { text: 'Lead time', value: 'lead', align: 'end', width: '13%', sortable: false },
        { text: this.firesName, value: 'firings', align: 'end', width: '20%', sortable: false },
        { text: 'Note', value: 'reason', sortable: false },
      ]
    },

    hasLead() {
      return this.sweep.rows.some(({ lead }) => isAvailable(lead))
    },

    hasFirings() {
      return this.sweep.rows.some(({ firings }) => firings)
    },

    colors() {
      return chartTheme(activeAppearance()).categorical
    },

    leadChart() {
      return this.chart([this.line('Lead time', 0, ({ lead }) => (isAvailable(lead) ? lead.value : null))], 'Lead time (s)', (value) => `${this.count(value, 1)} s`)
    },

    firingChart() {
      const { data, options } = this.chart([this.line('At least', 1, ({ firings }) => (firings ? firings[0] : null), true), this.line('At most', 2, ({ firings }) => (firings ? firings[1] : null), true)], this.firesName, (value) => this.count(value))

      return { data, options: { ...options, scales: { ...options.scales, y: { ...options.scales.y, ticks: { ...options.scales.y.ticks, precision: 0 } } } } }
    },

    // The stretches of the sweep without a figure, each by its reason with the first and the last value it holds for.
    gaps() {
      const groups = new Map()

      this.sweep.rows.filter(({ reason }) => reason && reason !== 'unknown-input').forEach(({ value, reason }) => {
        if (!groups.has(reason)) groups.set(reason, [])
        groups.get(reason).push(value)
      })

      return [...groups].map(([code, values]) => ({ code, text: `${this.count(Math.min(...values), 3)} to ${this.count(Math.max(...values), 3)} ${this.unit}: ${sweepReason(code)}` }))
    },
  },
  methods: {
    distanceText,
    firingsText,
    isAvailable,
    needs,
    sweepReason,

    type(key, value) {
      this.ranges = { ...this.ranges, [this.input]: { ...this.range, [key]: value || '' } }
    },

    reset() {
      this.ranges = Object.fromEntries(Object.entries(this.ranges).filter(([input]) => input !== this.input))
    },

    shown(result, decimals, unit) {
      return isAvailable(result) ? `${this.count(result.value, decimals)}${unit}` : '—'
    },

    line(label, slot, pick, stepped = false) {
      return { label, data: this.sweep.rows.map((row) => ({ x: row.value, y: pick(row) })), borderColor: this.colors[slot], backgroundColor: this.colors[slot], borderWidth: 2, pointRadius: 0, pointHoverRadius: 5, tension: 0, spanGaps: false, stepped: stepped ? 'middle' : false }
    },

    // Both charts run over the whole sweep, so that they stand under each other also where one has a gap.
    chart(datasets, title, format) {
      const { rows } = this.sweep

      return {
        data: { labels: [], datasets },
        options: {
          plugins: { tooltip: { callbacks: { title: ([item]) => (item ? `${this.count(item.parsed.x, 3)} ${this.unit}` : ''), label: ({ dataset, parsed }) => `${dataset.label}: ${format(parsed.y)}` } } },
          scales: {
            x: { type: 'linear', min: rows[0].value, max: rows[rows.length - 1].value, ticks: { callback: (value) => this.count(value, 3) }, title: { display: true, text: `${LEAD_SWEEPS[this.input].label} (${this.unit})` } },
            y: { type: 'linear', min: 0, ticks: { callback: (value) => this.count(value, 1) }, afterFit: (axis) => { axis.width = 72 }, title: { display: true, text: title } },
          },
        },
      }
    },
  },
}
</script>

<style lang="scss" scoped>
.lead-sweep {
  .lead-sweep__bar {
    display: flex;
    flex-wrap: wrap;
    align-items: flex-start;
    gap: 8px 12px;
  }

  .lead-sweep__input {
    flex: 0 0 220px;
  }

  .lead-sweep__number {
    flex: 0 0 170px;
  }

  // Two or three lines in a narrow panel, where the table scrolls instead.
  .lead-sweep__note {
    min-width: 220px;
  }
}
</style>
