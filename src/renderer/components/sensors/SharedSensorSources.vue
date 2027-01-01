<template>
  <v-card is="page-section" section="sensors.fleet-sources" class="panel" data-summary="List the other fleets, colonies and missiles in the fleet's system whose contacts the race shares." elevation="1" data-sensors="fleet-sources">
    <div class="panel-head">
      <span>Other sources in the system<v-chip v-if="systemName" x-small outlined class="ml-2">{{ systemName }}</v-chip></span>
      <v-chip v-if="sources && !basis" small outlined>{{ counted.length ? `${counted.length} counted` : 'Not counted' }}</v-chip>
      <fleet-basis v-if="basis" :chips="ownBasis" />
    </div>
    <section-guide topic="sensors.fleet-sources" />
    <div v-if="!sources" class="panel-body caption text--secondary" data-fleet-sources="empty"><ui-prose :text="emptyText" /></div>
    <v-data-table v-else v-guide-anchor="'sensors.fleet-sources.table'" :headers="headers" :items="rows" item-key="key" :sort-by.sync="sourcesTable.sortBy" :sort-desc.sync="sourcesTable.sortDesc" :items-per-page.sync="sourcesTable.itemsPerPage" :footer-props="{ itemsPerPageOptions: pageSizes }" dense no-data-text="Nothing else of the race searches in this system." data-fleet-sources="table">
      <template #[`item.name`]="{ item }"><span class="font-weight-medium" :data-fleet-source="item.key">{{ item.name }}</span><v-chip v-if="item.place === 'fleet' && counted.includes(item.id)" x-small outlined class="ml-2">Counted</v-chip></template>
      <template #[`item.activeRangeKm`]="{ item }"><span class="text-no-wrap" :class="{ 'text--secondary': item.activeRangeKm === null }">{{ item.activeText }}</span></template>
      <template #[`item.distanceKm`]="{ item }"><span class="text-no-wrap">{{ item.distanceText }}</span></template>
    </v-data-table>
    <div v-if="sources" class="panel-body pt-2 caption text--secondary">A contact any of these holds is a contact of the whole race. Those away from the fleet are excluded from fleet coverage: the target is stated by its distance from the fleet and not by a direction, so its distance from them is not known.</div>
  </v-card>
</template>

<script>
import countFormat from '../../mixins/count-format'
import persistedView, { tableView } from '../../mixins/persisted-view'
import { sourceRows } from '../../utilities/sensor-view'
import SectionGuide from '../guide/SectionGuide.vue'
import UiProse from '../help/UiProse.vue'
import PageSection from '../page/PageSection.vue'
import FleetBasis from './FleetBasis.vue'

const PAGE_SIZES = [15, 30, -1]

// What else of the race gives it contacts in the system of a fleet: `sources` of `otherSources` in utilities/sensor-redundancy.js, named beside the fleet's own coverage, which counts only the fleets of `counted`.
export default {
  name: 'SharedSensorSources',
  components: { FleetBasis, PageSection, SectionGuide, UiProse },
  mixins: [
    countFormat,
    persistedView({
      sourcesTable: { ...tableView('sensorsFleetSourcesTable', { itemsPerPage: 15, itemsPerPageOptions: PAGE_SIZES }), scope: 'race' },
    }),
  ],
  props: {
    // Null on a custom page while there is no fleet or its system is not read.
    sources: { type: Array, default: null },
    // The IDs of the fleets at the same point that the coverage counts.
    counted: { type: Array, default: () => [] },
    systemName: { type: String, default: '' },
    // On a custom page what the sections rest on (components/sensors/FleetBasis.vue), else null.
    basis: { type: Array, default: null },
    // Why there are no sources, as runs of prose.
    emptyText: { type: Array, default: () => [] },
  },
  data() {
    return {
      pageSizes: PAGE_SIZES,
      headers: [
        { text: 'Source', value: 'name' },
        { text: 'Place', value: 'placeText' },
        { text: 'Shares', value: 'shares' },
        { text: 'Longest active range', value: 'activeRangeKm', align: 'end' },
        { text: 'Distance from the fleet', value: 'distanceKm', align: 'end' },
      ],
    }
  },
  computed: {
    rows() {
      return sourceRows(this.sources, this.count)
    },

    // The parts of the basis this section reads: the target and the switches of the fleet itself change nothing here.
    ownBasis() {
      return this.basis.filter(({ key }) => key === 'fleet' || key === 'counted')
    },
  },
}
</script>

<style lang="scss" scoped>
td {
  font-variant-numeric: tabular-nums;
}
</style>
