<template>
  <v-card is="page-section" section="sensors.fleet-coverage" class="panel" data-summary="See how far a fleet's sensors and fire controls reach the target now, and the gravest loss of a single one." elevation="1" data-sensors="fleet-coverage">
    <div class="panel-head">
      <span>Fleet coverage<v-chip v-if="fleetName && !basis" x-small outlined class="ml-2">{{ fleetName }}</v-chip></span>
      <v-chip v-if="redundancy && !basis" small outlined>{{ targetLabel }}</v-chip>
      <fleet-basis v-if="basis" :chips="basis" />
    </div>
    <section-guide topic="sensors.fleet-coverage" />
    <div v-if="!redundancy" class="panel-body caption text--secondary" data-fleet-coverage="empty"><ui-prose :text="emptyText" /></div>
    <div v-else class="panel-body">
      <wide-table label="Range of the fleet against the target">
        <v-simple-table v-guide-anchor="'sensors.fleet-coverage.table'" dense>
          <thead>
            <tr>
              <th>Kind</th>
              <th class="text-right">Working</th>
              <th class="text-right">Longest range against the target</th>
              <th v-if="hasDistance">At the target's distance</th>
              <th>Gravest loss of one sensor</th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="row in rows" :key="row.key" :data-fleet-kind="row.key">
              <td class="text-no-wrap">{{ row.label }}</td>
              <td class="text-right py-1">
                <span class="text-no-wrap" :class="{ 'text--secondary': !row.counted }" data-fleet-coverage="working">{{ row.workingText }}</span><div v-if="row.others" class="caption text--secondary" data-fleet-coverage="others">{{ row.others }}</div>
              </td>
              <td class="text-right text-no-wrap" :class="{ 'text--secondary': !row.range.result }" data-fleet-coverage="range">{{ row.range.text }}<provenance-mark v-if="row.range.result" :result="row.range.result" /></td>
              <td v-if="hasDistance" data-fleet-coverage="held">{{ row.heldText }}</td>
              <td class="py-1" data-fleet-coverage="worst">
                <template v-if="row.worst">
                  <span :class="row.worst.tone ? `${row.worst.tone}--text` : ''">{{ row.worst.text }}</span><provenance-mark v-if="row.worst.result" :result="row.worst.result" /><v-chip v-if="row.dropped" x-small outlined color="error" class="ml-2">Loses the target</v-chip>
                  <div v-if="row.worstName" class="caption text--secondary">{{ row.worst.detail ? `${row.worst.detail}: ` : '' }}{{ row.worstName }}</div>
                </template>
                <span v-else class="text--secondary">Nothing to lose</span>
              </td>
            </tr>
          </tbody>
        </v-simple-table>
      </wide-table>
      <div class="caption text--secondary mt-2">The ships of a fleet stand at one point, so the target is at the same distance from every sensor. Contacts belong to the race: a source outside the fleet can still hold the target.</div>
      <div class="caption text--secondary mt-2" data-guide-notice>No kind stands in for another. Thermal and EM awareness show that a target is there, and automatic fire takes only targets held by an active contact.</div>
    </div>
  </v-card>
</template>

<script>
import countFormat from '../../mixins/count-format'
import { coverageRows } from '../../utilities/sensor-view'
import SectionGuide from '../guide/SectionGuide.vue'
import UiProse from '../help/UiProse.vue'
import PageSection from '../page/PageSection.vue'
import ProvenanceMark from '../page/ProvenanceMark.vue'
import WideTable from '../page/WideTable.vue'
import FleetBasis from './FleetBasis.vue'

// The coverage of a fleet by kind: active detection, thermal and EM awareness and the two fire controls, each with the sensors that count, the longest range against the target and what the gravest loss of one sensor leaves. `redundancy` is `fleetRedundancy` of utilities/sensor-redundancy.js, null until a fleet is picked and read.
export default {
  name: 'FleetCoverage',
  components: { FleetBasis, PageSection, ProvenanceMark, SectionGuide, UiProse, WideTable },
  mixins: [countFormat],
  props: {
    redundancy: { type: Object, default: null },
    fleetName: { type: String, default: '' },
    targetLabel: { type: String, default: '' },
    hasDistance: { type: Boolean, default: false },
    // On a custom page what the section rests on (components/sensors/FleetBasis.vue), else null.
    basis: { type: Array, default: null },
    // Why there is no redundancy, as runs of prose.
    emptyText: { type: Array, default: () => [] },
  },
  computed: {
    rows() {
      return coverageRows(this.redundancy, this.count)
    },
  },
}
</script>

<style lang="scss" scoped>
td {
  font-variant-numeric: tabular-nums;
}
</style>
