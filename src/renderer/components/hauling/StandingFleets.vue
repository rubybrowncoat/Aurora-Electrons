<template>
  <v-card is="page-section" section="hauling.standing-fleets" class="panel standing-fleets" data-summary="Review the fleets that hold standing orders and filter those on the Civilian Contract, with the fuel and payment of that order." elevation="1" data-standing-fleets>
    <div class="panel-head">
      <span>Standing-order fleets</span>
      <span v-if="ready" class="d-flex align-center flex-wrap">
        <v-switch v-model="contractOnly" v-guide-anchor="'hauling.standing.filter'" label="Civilian Contract only" dense hide-details class="mt-0 mr-3" data-standing-contract-only />
        <v-chip small data-standing-count>{{ contractCount }} on the Civilian Contract of {{ rows.length }} {{ rows.length === 1 ? 'fleet' : 'fleets' }}</v-chip>
      </span>
    </div>
    <section-guide topic="hauling.standing" />
    <div v-if="state.loading || state.failed" class="px-4 py-2" data-standing-state>
      <load-state :failed="state.failed" :error="state.error" :loading="state.loading" @retry="$emit('retry')" />
    </div>
    <div v-else-if="!read" class="px-4 py-2" data-standing-state><v-progress-linear indeterminate height="2" /></div>
    <div v-else-if="!read.supported" class="px-4 py-3 caption text--secondary" data-standing-unsupported>{{ read.reason }}</div>
    <template v-else>
      <div v-if="!rows.length" class="px-4 py-3 caption text--secondary" data-standing-none>No fleet of the race holds a standing order.</div>
      <v-data-table v-else v-guide-anchor="'hauling.standing.table'" :headers="headers" :items="items" item-key="FleetID" :items-per-page.sync="standingTable.itemsPerPage" :footer-props="{ itemsPerPageOptions: pageSizes }" dense>
        <template #[`item.FleetName`]="{ item }">
          <span :data-standing-fleet="item.FleetID">{{ item.FleetName }}</span><page-link v-if="fleetLink" :to="fleetLink(item.FleetID)" :name="item.FleetName" class="ml-1" />
          <div v-if="item.contract" class="caption" data-standing-mark><v-chip x-small label color="primary" outlined>Civilian Contract</v-chip></div>
        </template>
        <template #[`item.orderText`]="{ item }">
          <div class="caption" data-standing-orders>{{ item.orderText }}</div>
        </template>
        <template #[`item.status`]="{ item }">
          <span class="text-no-wrap" :data-standing-status="item.status">{{ statusText(item) }}</span>
        </template>
        <template #[`item.fuel`]="{ item }">
          <template v-if="item.fuel">
            <div class="text-no-wrap" data-standing-fuel>{{ item.fuel.onBoard === null ? 'Fuel on board not in the save' : item.ships === 0 ? 'No ships, 0 L on board' : `${number(item.fuel.onBoard)} L on board` }}</div>
            <div class="caption text--secondary">{{ item.fuel.refuelQueued ? 'Refuel from colony queued after the last job' : 'No refuel queued' }}<provenance-mark rule="hauling.contractFuel" /></div>
          </template>
          <span v-else class="text--secondary">—</span>
        </template>
        <template #[`item.payment`]="{ item }">
          <span v-if="item.payment === 'none'" data-standing-payment="none">Not paid<provenance-mark rule="hauling.contractPayment" /></span>
          <span v-else-if="item.payment === 'unknown'" data-standing-payment="unknown">Not known<provenance-mark rule="hauling.contractPayment" /></span>
          <span v-else class="text--secondary">—</span>
        </template>
      </v-data-table>
    </template>
  </v-card>
</template>

<script>
import SectionGuide from '../guide/SectionGuide.vue'
import LoadState from '../page/LoadState.vue'
import PageLink from '../page/PageLink.vue'
import ProvenanceMark from '../page/ProvenanceMark.vue'
import PageSection from '../page/PageSection.vue'
import persistedView, { tableView } from '../../mixins/persisted-view'
import { roundToDecimal, separatedNumber } from '../../utilities/math'
import { standingRows } from '../../utilities/civilian-contract'

const PAGE_SIZES = [10, 25, -1]

const HEADERS = [
  { text: 'Fleet', value: 'FleetName' },
  { text: 'Standing orders', value: 'orderText', sortable: false },
  { text: 'Status', value: 'status' },
  { text: 'Fuel', value: 'fuel', sortable: false },
  { text: 'Payment', value: 'payment', sortable: false },
]

// The race's fleets with standing orders (utilities/civilian-contract.js): `read` is what `loadStandingFleets` gives, `state` the read's own `{ loading, failed, error }`.
export default {
  name: 'StandingFleets',
  components: { LoadState, PageLink, PageSection, ProvenanceMark, SectionGuide },
  mixins: [
    persistedView({
      contractOnly: { key: 'haulingStandingContractOnly', default: false, valid: (value) => typeof value === 'boolean' },
      standingTable: tableView('haulingStandingTable', { itemsPerPage: 10, itemsPerPageOptions: PAGE_SIZES }),
    }),
  ],
  props: {
    read: {
      type: Object,
      default: null,
    },
    state: {
      type: Object,
      required: true,
    },
    separator: {
      type: String,
      default: ',',
    },
    fleetLink: {
      type: Function,
      default: null,
    },
  },
  data() {
    return { headers: HEADERS, pageSizes: PAGE_SIZES }
  },
  computed: {
    ready() {
      return !this.state.loading && !this.state.failed && Boolean(this.read) && this.read.supported
    },
    rows() {
      return this.read && this.read.supported ? standingRows(this.read.fleets, { lineFiltered: this.read.lineFiltered }).map((row) => ({ ...row, orderText: row.orders.map((order) => `${order.priority}. ${order.name}`).join('; ') })) : []
    },
    items() {
      return this.contractOnly ? this.rows.filter((row) => row.contract) : this.rows
    },
    contractCount() {
      return this.rows.filter((row) => row.contract).length
    },
  },
  methods: {
    number(value) {
      return separatedNumber(roundToDecimal(value, 0), this.separator)
    },
    statusText(row) {
      const jobs = row.jobs.load + row.jobs.unload

      return { ignored: 'Set to ignore standing orders', unknown: 'Whether it ignores standing orders is not in the save', 'job-queued': `${jobs} ${jobs === 1 ? 'job' : 'jobs'} queued`, waiting: 'No job queued', other: 'Other standing orders' }[row.status]
    },
  },
}
</script>
