<template>
  <v-card is="page-section" section="sensors.lead-time" class="panel" data-summary="See how long before its arrival a missile salvo is detected, and how often one weapon can fire at it." elevation="1" data-sensors="lead-time">
    <div class="panel-head">
      <span>Time to respond</span>
      <fleet-basis v-if="basis" :chips="basis" mode="lead" />
    </div>
    <section-guide topic="sensors.lead-time" />
    <div v-if="!read" class="panel-body caption text--secondary" data-lead-answer="empty"><ui-prose :text="emptyText" /></div>
    <template v-else>
      <div class="panel-body">
        <table v-guide-anchor="'sensors.lead-time.answers'" class="lead-answers" aria-label="Time to respond to the salvo">
          <tbody>
            <tr v-for="row in rows" :key="row.key" :data-lead-row="row.key" :data-state="row.state">
              <th scope="row">{{ row.label }}</th>
              <td class="lead-answers__value" :class="{ 'text--secondary': row.state === 'unknown' }">{{ row.text }}<provenance-mark v-if="row.result || row.rule" :result="row.result" :rule="row.rule" /></td>
              <td class="caption text--secondary">{{ row.note }}</td>
            </tr>
          </tbody>
        </table>
        <div class="caption text--secondary mt-2" data-guide-notice>These are {{ moments.toLowerCase() }}, not hits. The salvo and the ship fly on one line at constant speed, and the weapon starts charged.</div>
        <div v-if="read.scenario.increment > 5" class="caption text--secondary mt-2" data-lead-answer="interrupted">The game ends an increment above 5 s early when something interrupts it. The detection of the salvo does so, unless interruptions are switched off. The counts leave that out.</div>
      </div>
      <template v-if="counts.length || passes.length">
        <div class="panel-body pb-0 subtitle-2">{{ moments }} {{ plan.opportunities ? 'from the start distance' : 'from detection to arrival' }}</div>
        <div class="panel-body pt-0 caption text--secondary" :class="{ 'pb-0': passes.length }" data-lead-answer="counts"><template v-if="counts.length">Of {{ firingsText(total, count) }} {{ total[0] === 1 && total[1] === 1 ? 'moment' : 'moments' }}: <span v-for="(entry, index) in counts" :key="entry.outcome" :data-count-of="entry.outcome">{{ index ? ', ' : '' }}{{ entry.text.toLowerCase() }} {{ firingsText(entry.span, count) }}</span></template></div>
        <wide-table v-if="passes.length" :label="moments">
          <v-data-table v-guide-anchor="'sensors.lead-time.moments'" :headers="headers" :items="passes" item-key="key" :items-per-page.sync="perPage" :footer-props="{ itemsPerPageOptions: pageSizes }" :hide-default-footer="passes.length <= 15" dense data-lead-answer="moments">
            <template #[`item.second`]="{ item }"><span :data-moment="item.second" :data-outcome="item.outcome">{{ count(item.second) }} s</span></template>
            <template #[`item.km`]="{ item }"><span class="text-no-wrap">{{ count(item.km) }} km</span></template>
            <template #[`item.tracked`]="{ item }"><span :class="{ 'text--secondary': item.tracked === null }">{{ item.tracked === null ? '—' : `${count(item.tracked)} s` }}</span></template>
            <template #[`item.text`]="{ item }"><v-icon small class="mr-1" :color="item.outcome === 'fires' ? 'success' : undefined" aria-hidden="true">{{ item.outcome === 'fires' ? 'mdi-check' : item.outcome ? 'mdi-minus' : 'mdi-help' }}</v-icon>{{ item.text }}</template>
          </v-data-table>
        </wide-table>
      </template>
    </template>
  </v-card>
</template>

<script>
import countFormat from '../../mixins/count-format'
import { answerRows, firingsText, passCounts, passRows, passTotal, planOf } from '../../utilities/lead-time-view'
import { DEFENCE_MODES } from '../../utilities/pd-lead-time'
import SectionGuide from '../guide/SectionGuide.vue'
import UiProse from '../help/UiProse.vue'
import PageSection from '../page/PageSection.vue'
import ProvenanceMark from '../page/ProvenanceMark.vue'
import WideTable from '../page/WideTable.vue'
import FleetBasis from './FleetBasis.vue'

const headersOf = (outcome) => Object.freeze([
  Object.freeze({ text: 'After', value: 'second', align: 'end', width: '15%' }),
  Object.freeze({ text: 'Distance', value: 'km', align: 'end', width: '20%' }),
  Object.freeze({ text: 'In contact for', value: 'tracked', align: 'end', width: '20%', sortable: false }),
  Object.freeze({ text: outcome, value: 'text' }),
])
const WEAPON_HEADERS = headersOf('One weapon')
const LAUNCHER_HEADERS = headersOf('One launcher')

// The answer of the Lead time mode for one scenario (`read`, of `leadScenario` in utilities/lead-time-view.js, null until the game's settings are read): how often a weapon can fire, when the salvo is seen, what the other moments are lost to, and with a start distance each moment the weapon is tested at.
export default {
  name: 'LeadTimeAnswer',
  components: { FleetBasis, PageSection, ProvenanceMark, SectionGuide, UiProse, WideTable },
  mixins: [countFormat],
  props: {
    read: { type: Object, default: null },
    // On a custom page what the section rests on (components/sensors/FleetBasis.vue), else null.
    basis: { type: Array, default: null },
    // Why there is no scenario, as runs of prose.
    emptyText: { type: Array, default: () => [] },
  },
  data() {
    return { pageSizes: [15, 50], perPage: 15 }
  },
  computed: {
    plan() {
      return this.read ? planOf(this.read) : null
    },

    rows() {
      return answerRows({ ...this.read, plan: this.plan }, { count: this.count, span: this.span })
    },

    launches() {
      return this.read.scenario.mode === DEFENCE_MODES.interceptor
    },

    moments() {
      return this.launches ? 'Moments to launch' : 'Moments to fire'
    },

    headers() {
      return this.launches ? LAUNCHER_HEADERS : WEAPON_HEADERS
    },

    total() {
      return passTotal(this.plan)
    },

    // Without a start distance only where something is lost, as the firings alone repeat the first answer.
    counts() {
      const counts = this.read.missingCount.length || !this.total || this.total[1] === 0 ? [] : passCounts(this.plan, this.read.scenario)

      return counts.length > 1 || this.plan.opportunities ? counts : []
    },

    passes() {
      return this.plan ? passRows(this.plan, this.read.scenario) : []
    },
  },
  methods: { firingsText },
}
</script>

<style lang="scss" scoped>
.lead-answers {
  width: 100%;
  border-collapse: collapse;
  font-variant-numeric: tabular-nums;

  th,
  td {
    padding: 6px 12px 6px 0;
    text-align: left;
    vertical-align: baseline;
  }

  th {
    width: 280px;
    font-weight: 400;
  }

  tr + tr th,
  tr + tr td {
    border-top: 1px solid var(--ae-border);
  }

  .lead-answers__value {
    width: 220px;
    font-weight: 500;
    white-space: nowrap;
  }
}
</style>
