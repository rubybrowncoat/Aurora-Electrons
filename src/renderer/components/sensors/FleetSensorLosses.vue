<template>
  <v-card is="page-section" section="sensors.fleet-losses" class="panel fleet-losses" data-summary="Remove one sensor or one ship at a time and compare the range that is left against the target." elevation="1" data-sensors="fleet-losses">
    <div class="panel-head">
      <span>Losses</span>
      <span v-if="redundancy" v-guide-anchor="'sensors.fleet-losses.view'" class="d-flex align-center flex-wrap fleet-losses__controls">
        <v-select v-if="lossView === 'sensors'" v-model="lossKind" :items="kindItems" item-text="text" item-value="value" aria-label="Kind of sensor listed" dense outlined hide-details class="fleet-losses__kind" data-fleet-losses="kind" />
        <v-btn-toggle v-model="lossView" mandatory dense aria-label="What is lost" data-fleet-losses="view">
          <v-btn value="sensors" small>One sensor</v-btn>
          <v-btn value="ships" small>One ship</v-btn>
        </v-btn-toggle>
      </span>
      <fleet-basis v-if="basis" :chips="basis" />
    </div>
    <section-guide topic="sensors.fleet-losses" />
    <div v-if="!redundancy" class="panel-body caption text--secondary" data-fleet-losses="empty"><ui-prose :text="emptyText" /></div>
    <div v-else v-guide-anchor="'sensors.fleet-losses.table'">
      <wide-table v-if="lossView === 'sensors'" key="sensors" label="Range left without one sensor">
        <v-data-table :headers="sensorHeaders" :items="shownSensors" item-key="key" :sort-by.sync="sensorsTable.sortBy" :sort-desc.sync="sensorsTable.sortDesc" :items-per-page.sync="sensorsTable.itemsPerPage" :footer-props="{ itemsPerPageOptions: pageSizes }" dense no-data-text="No sensor to show." data-fleet-losses="sensors">
          <template #[`item.shipName`]="{ item }">
            <div class="py-1" :data-fleet-sensor="item.key" :data-effect="item.effect"><div class="font-weight-medium text-no-wrap">{{ item.shipName }}</div><div class="caption text--secondary">{{ item.className }}</div></div>
          </template>
          <template #[`item.name`]="{ item }">{{ item.nameStart }}<span class="text-no-wrap">{{ item.nameEnd }}<span v-if="item.copies > 1" class="caption text--secondary"> × {{ count(item.copies, 0) }}</span><page-link v-if="item.componentId !== null" :to="linkTo.designedTech({ design: item.componentId })" :name="item.name" class="ml-1" /></span></template>
          <template #[`item.kindLabel`]="{ item }"><span class="text-no-wrap">{{ item.kindLabel }}</span></template>
          <template #[`item.state`]="{ item }"><span class="text-no-wrap" :class="item.counted ? '' : 'text--secondary'" :data-state="item.condition">{{ item.state }}</span></template>
          <template #[`item.rating`]="{ item }"><span class="text-no-wrap">{{ item.ratingText }}<provenance-mark :result="item.ratingResult" /></span></template>
          <template #[`item.resolution`]="{ item }"><span :class="{ 'text--secondary': item.resolution === null }">{{ item.resolution === null ? '—' : count(item.resolution, 0) }}</span><div v-if="item.eccm" class="caption text--secondary text-no-wrap">ECCM {{ count(item.eccm, 0) }}</div></template>
          <template #[`item.km`]="{ item }"><span class="text-no-wrap" :class="{ 'text--secondary': !item.counted }">{{ item.rangeText }}<provenance-mark :result="item.range" /></span></template>
          <template #[`item.order`]="{ item }"><loss-cell :loss="item.loss" :dropped="item.dropped" /></template>
        </v-data-table>
      </wide-table>
      <wide-table v-else key="ships" label="Range left without one ship">
        <v-data-table :headers="shipHeaders" :items="ships" item-key="key" :sort-by.sync="shipsTable.sortBy" :sort-desc.sync="shipsTable.sortDesc" :items-per-page.sync="shipsTable.itemsPerPage" :footer-props="{ itemsPerPageOptions: pageSizes }" dense no-data-text="No ship carries a sensor that counts." data-fleet-losses="ships">
          <template #[`item.shipName`]="{ item }">
            <div class="py-1" :data-fleet-ship="item.key"><div class="font-weight-medium">{{ item.shipName }}</div><div class="caption text--secondary">{{ item.className }}</div></div>
          </template>
          <template v-for="kind in shownKinds" #[`item.${kind.value}`]="{ item }"><loss-cell v-if="item.losses[kind.value]" :key="kind.value" :loss="item.losses[kind.value]" :dropped="item.losses[kind.value].dropped" /><span v-else :key="kind.value" class="text--secondary">None aboard</span></template>
        </v-data-table>
      </wide-table>
    </div>
    <div v-if="redundancy && lossView === 'sensors' && redundancy.unread.length" class="panel-body pt-2 caption text--secondary" data-fleet-losses="unread">Not listed, as the save does not hold all their components: {{ redundancy.unread.join(', ') }}.</div>
    <div v-if="redundancy" class="panel-body pt-2 caption text--secondary" data-guide-notice>The range of a sensor that is damaged, switched off or in a hangar is what it would reach, and it is not counted.</div>
  </v-card>
</template>

<script>
import countFormat from '../../mixins/count-format'
import persistedView, { oneOf, tableView } from '../../mixins/persisted-view'
import { linkTo } from '../../utilities/deep-links'
import { FLEET_KINDS, sensorRows, shipLossRows } from '../../utilities/sensor-view'
import SectionGuide from '../guide/SectionGuide.vue'
import UiProse from '../help/UiProse.vue'
import PageLink from '../page/PageLink.vue'
import PageSection from '../page/PageSection.vue'
import ProvenanceMark from '../page/ProvenanceMark.vue'
import WideTable from '../page/WideTable.vue'
import FleetBasis from './FleetBasis.vue'
import LossCell from './LossCell.vue'

const ALL = 'all'
const VIEWS = ['sensors', 'ships']
const PAGE_SIZES = [15, 30, -1]

// The losses of a fleet one at a time: every sensor and fire control its ships carry with its state, its figures and what is left when one copy of it is gone, or every ship with what is left when all its sensors go at once. `redundancy` is `fleetRedundancy` of utilities/sensor-redundancy.js, whose order (the gravest loss first) the tables start in; null on a custom page while there is none.
export default {
  name: 'FleetSensorLosses',
  components: { FleetBasis, LossCell, PageLink, PageSection, ProvenanceMark, SectionGuide, UiProse, WideTable },
  mixins: [
    countFormat,
    persistedView({
      lossView: { key: 'sensorsFleetLossView', default: 'sensors', valid: oneOf(VIEWS) },
      lossKind: { key: 'sensorsFleetLossKind', default: ALL, valid: oneOf([ALL, ...Object.keys(FLEET_KINDS)]) },
      sensorsTable: { ...tableView('sensorsFleetSensorsTable', { itemsPerPage: 15, itemsPerPageOptions: PAGE_SIZES }), scope: 'race' },
      shipsTable: { ...tableView('sensorsFleetShipsTable', { itemsPerPage: 15, itemsPerPageOptions: PAGE_SIZES }), scope: 'race' },
    }),
  ],
  props: {
    redundancy: { type: Object, default: null },
    // On a custom page what the section rests on (components/sensors/FleetBasis.vue), else null.
    basis: { type: Array, default: null },
    // Why there is no redundancy, as runs of prose.
    emptyText: { type: Array, default: () => [] },
  },
  data() {
    return { linkTo, pageSizes: PAGE_SIZES }
  },
  computed: {
    sensors() {
      return sensorRows(this.redundancy, this.count)
    },

    shownSensors() {
      return this.lossKind === ALL ? this.sensors : this.sensors.filter((row) => row.kind === this.lossKind)
    },

    ships() {
      return shipLossRows(this.redundancy, this.count)
    },

    kindItems() {
      return [{ text: 'All kinds', value: ALL }, ...Object.entries(FLEET_KINDS).map(([value, { label }]) => ({ text: label, value }))]
    },

    // The kinds a ship can lose something of: those the fleet has aboard or might have.
    shownKinds() {
      return this.redundancy.kinds.filter((kind) => kind.mounted || kind.unread).map(({ key }) => ({ value: key, text: FLEET_KINDS[key].label }))
    },

    sensorHeaders() {
      return [
        { text: 'Ship', value: 'shipName' },
        // The names take the width the other columns leave.
        { text: 'Sensor', value: 'name', width: '40%' },
        { text: 'Kind', value: 'kindLabel' },
        { text: 'State', value: 'state' },
        { text: 'Rating', value: 'rating', align: 'end', sortable: false },
        { text: 'Resolution (HS)', value: 'resolution', align: 'end' },
        { text: 'Against the target', value: 'km', align: 'end' },
        { text: 'If one is lost', value: 'order' },
      ]
    },

    shipHeaders() {
      return [{ text: 'Ship', value: 'shipName' }, ...this.shownKinds.map(({ text, value }) => ({ text, value, sortable: false }))]
    },
  },
}
</script>

<style lang="scss">
.fleet-losses {
  .fleet-losses__controls {
    gap: 8px;
  }

  .fleet-losses__kind {
    flex: 0 0 210px;
    max-width: 210px;
  }

  td {
    font-variant-numeric: tabular-nums;
  }
}
</style>
