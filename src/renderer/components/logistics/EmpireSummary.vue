<template>
  <v-card is="page-section" section="logistics.empire-summary" class="panel empire-summary" data-summary="Review each colony's maintenance capacity, supplies, fuel and services as the game's empire logistics list gives them." elevation="1">
    <div class="panel-head">
      <span class="text-no-wrap">Empire summary<provenance-mark rule="logistics.empireSummary" label /></span>
      <v-select v-guide-anchor="'logistics.empire-summary.order'" :value="order" :items="orders" item-text="text" item-value="key" label="Order by" dense outlined hide-details class="summary-order" data-summary-order @change="$emit('order', $event)" />
    </div>
    <section-guide topic="logistics.empire-summary" />
    <div v-if="unread" class="px-4 py-2" data-summary-state>
      <load-state :failed="state.failed" :error="state.error" :loading="state.loading" @retry="$emit('retry')" />
    </div>
    <template v-else>
      <v-simple-table v-if="rows.length" v-guide-anchor="'logistics.empire-summary.table'" dense class="empire-summary-table">
        <thead>
          <tr>
            <th class="text-left">Colony</th>
            <th v-for="column in columns" :key="column.key" class="text-right" :data-column="column.key">{{ column.abbreviation }}<help-marker :subject="column.name" :prose="column.hint" /></th>
            <th v-for="service in services" :key="service.key" class="text-center" :data-column="service.key">{{ service.abbreviation }}<help-marker :subject="service.abbreviation" :prose="service.hint" /></th>
          </tr>
        </thead>
        <tbody>
          <tr v-for="row in rows" :key="row.PopulationID" :data-colony="row.PopulationID">
            <td class="py-1">
              <div class="font-weight-medium text-no-wrap" data-summary-name>{{ row.name }}</div>
              <div v-if="row.place" class="caption text--secondary text-no-wrap">{{ row.place }}</div>
            </td>
            <td v-for="column in columns" :key="column.key" class="text-right">
              <help-tooltip :prose="titleOf(row, column.key)" :disabled="!titleOf(row, column.key)" dedicated><template #activator="{ on, attrs }"><span class="text-no-wrap" :class="classOf(row, column.key)" :data-figure="column.key" v-bind="attrs" v-on="on">{{ figureText(row, column.key) }}<provenance-mark v-if="row.missing[column.key]" :result="row.missing[column.key]" /></span></template></help-tooltip>
            </td>
            <td v-for="service in services" :key="service.key" class="text-center">
              <span class="text-no-wrap" :class="{ 'text--secondary': !row[service.key] }" :data-service="service.key">{{ row[service.key] ? 'Yes' : UNKNOWN_TEXT }}<provenance-mark v-if="row.missing[service.key]" :result="row.missing[service.key]" /></span>
            </td>
          </tr>
        </tbody>
      </v-simple-table>
      <div v-else class="px-4 py-3 caption text--secondary" data-summary-empty>No colony has a figure or a service to show.</div>
      <div class="px-4 pb-3 pt-2 caption text--secondary" data-guide-notice data-summary-legend>Amber marks maintained tonnage above capacity including orbital or active supply production below annual need; red marks maintenance supply or fuel production switched off despite capacity. A dash is zero or less; a dash with a mark is unknown.</div>
    </template>
  </v-card>
</template>

<script>
import SectionGuide from '../guide/SectionGuide.vue'
import HelpMarker from '../help/HelpMarker.vue'
import HelpTooltip from '../help/HelpTooltip.vue'
import LoadState from '../page/LoadState.vue'
import ProvenanceMark from '../page/ProvenanceMark.vue'
import PageSection from '../page/PageSection.vue'
import countFormat from '../../mixins/count-format'
import { FUEL_UNIT, SUMMARY_COLUMNS, SUMMARY_SERVICES, roundedFigure } from '../../utilities/empire-logistics'
import { UNKNOWN_TEXT } from '../../utilities/math'

// The fuel columns count in millions of litres.
const FUEL_KEYS = ['fuel', 'fuelProduction']

export default {
  name: 'EmpireSummary',
  components: { HelpMarker, HelpTooltip, LoadState, PageSection, ProvenanceMark, SectionGuide },
  mixins: [countFormat],
  props: {
    // The rows of `summaryRows` (utilities/empire-logistics.js), each with the page's `name` and `place`; null while the read is not in.
    rows: {
      type: Array,
      default: null,
    },
    // The read's own state: { loading, failed, error }.
    state: {
      type: Object,
      required: true,
    },
    // The column the rows are ordered by.
    order: {
      type: String,
      required: true,
    },
  },
  data() {
    return {
      columns: SUMMARY_COLUMNS,
      services: SUMMARY_SERVICES,
      UNKNOWN_TEXT,
    }
  },
  computed: {
    unread() {
      return Boolean(this.state.loading || this.state.failed || !this.rows)
    },

    orders() {
      return SUMMARY_COLUMNS.map((column) => ({ key: column.key, text: `${column.abbreviation} ${column.name}` }))
    },
  },
  methods: {
    // A figure as the game writes it: a dash for a figure of nothing or less and for one the save does not give, the whole figure otherwise, and the fuel in millions of litres to one place with an m.
    figureText(row, key) {
      const value = row[key]

      if (!(value > 0)) {
        return UNKNOWN_TEXT
      }

      return FUEL_KEYS.includes(key) ? `${this.count(roundedFigure(value / FUEL_UNIT, 1), 1)}m` : this.count(roundedFigure(value, 0))
    },

    // The colour the game gives the figure: amber for a tonnage above the capacity including orbital and for production that is on and short, red for production or fuel production that is off.
    classOf(row, key) {
      if (key === 'tons' && row.tonsAbove) {
        return 'warning--text'
      } else if (key === 'production' && row.productionState) {
        return row.productionState === 'short' ? 'warning--text' : 'error--text'
      } else if (key === 'fuelProduction' && row.fuelProductionOff) {
        return 'error--text'
      }

      return row[key] === null || !(row[key] > 0) ? 'text--secondary' : ''
    },

    titleOf(row, key) {
      if (key === 'tons' && row.tonsAbove) {
        return 'The maintained tonnage is above the capacity including orbital'
      } else if (key === 'production' && row.productionState === 'short') {
        return 'Production is on and below the maintenance supplies the ships need in a year'
      } else if (key === 'production' && row.productionState === 'off') {
        return 'Production is switched off though the colony could make maintenance supplies'
      } else if (key === 'fuelProduction' && row.fuelProductionOff) {
        return 'Fuel production is switched off though the colony could make fuel'
      }

      return ''
    },
  },
}
</script>

<style lang="scss">
.empire-summary {
  .summary-order {
    max-width: 22rem;
  }
}
</style>
