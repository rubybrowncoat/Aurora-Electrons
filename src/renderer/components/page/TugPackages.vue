<template>
  <div>
    <v-row dense class="mx-3 mt-2">
      <v-col cols="12" sm="4"><v-autocomplete :value="tugId" :items="tugs" :item-text="classLabel" item-value="ShipClassID" label="Tug" no-data-text="No powered class has a known tractor beam" dense outlined hide-details clearable @change="$emit('update:tugId', $event)" /></v-col>
      <v-col cols="12" sm="4"><v-autocomplete :value="bargeIds" :items="barges" :item-text="classLabel" :search-input.sync="bargeSearch" item-value="ShipClassID" label="Barges" no-data-text="No class has a cargo hold" multiple dense outlined hide-details clearable @change="pickBarges" /></v-col>
      <v-col cols="12" sm="4"><v-autocomplete :value="freighterId" :items="freighters" :item-text="classLabel" item-value="ShipClassID" label="Conventional freighter" no-data-text="No powered class has a cargo hold" dense outlined hide-details clearable @change="$emit('update:freighterId', $event)" /></v-col>
    </v-row>
    <div class="px-4 py-2 caption text--secondary">Design estimates use the saved route positions in both directions. Each hull starts undamaged with full tanks and a full crew at standard readiness. No officer bonuses or refuelling stops are counted.</div>
    <v-simple-table v-if="rows.length" dense class="package-table">
      <thead><tr><th scope="col">Designs</th><th scope="col">Hold (cargo points)</th><th scope="col">Speed (km/s)</th><th scope="col">Handling</th><th scope="col">Round trip</th><th scope="col">Cargo points/yr</th><th scope="col">Build (BP)</th><th scope="col">Fuel</th><th scope="col">Status</th></tr></thead>
      <tbody>
        <tr v-for="row in rows" :key="row.key">
          <th scope="row" class="py-2 text-start"><div>{{ row.name }}</div><div class="caption text--secondary">{{ kinds[row.kind] }}</div></th>
          <td>{{ count(row.cargo) }}</td>
          <td>{{ count(row.speed) }}</td>
          <td>{{ span(row.handlingSeconds) }}</td>
          <td>{{ cycle(row) }}<provenance-mark v-if="row.provenance" :result="row.provenance" /></td>
          <td>{{ count(row.tonsYear) }}</td>
          <td>{{ count(row.cost, 1) }}</td>
          <td><span v-if="row.fuelPerTrip !== null">{{ count(row.fuelPerTrip, 1) }} L/trip</span><span v-else>—</span><div v-if="row.fuelPerHour !== null" class="caption text--secondary">{{ count(row.fuelPerHour, 1) }} L/h</div></td>
          <td class="package-status py-2"><div class="font-weight-medium">{{ statuses[row.status] }}</div><div v-if="row.note" class="caption">{{ row.note }}</div><div v-if="row.kind !== 'stationary' && row.speed !== null" class="caption text--secondary">{{ row.canTransit === true ? 'Unstabilised jumps permitted' : row.canTransit === false ? 'Stabilised jumps only' : 'Jump coverage unknown; stabilised jumps only' }}</div><div v-if="row.baylessBarge" class="caption text--secondary">Barge has no shuttle bay.</div></td>
        </tr>
      </tbody>
    </v-simple-table>
    <div v-else class="px-4 py-3 body-2">Select a tug and a barge, or a freighter to time on its own.</div>
  </div>
</template>

<script>
import CountFormat from '../../mixins/count-format'
import { rangeText } from '../../utilities/math'
import { bargeChoice, freighterChoice, tugChoice } from '../../utilities/tug-packages'
import ProvenanceMark from './ProvenanceMark.vue'

export default {
  components: { ProvenanceMark },
  mixins: [CountFormat],
  props: {
    classes: { type: Array, required: true },
    tugId: { type: Number, default: null },
    bargeIds: { type: Array, required: true },
    freighterId: { type: Number, default: null },
    rows: { type: Array, required: true },
  },
  data: () => ({
    bargeSearch: null,
    kinds: { package: 'Under tow', freighter: 'Under own power', stationary: 'Barge alone' },
    statuses: { ok: 'In range', range: 'Out of range', blocked: 'Blocked', unknown: 'Unknown', stationary: 'Stationary', immobile: 'Immobile', none: 'No cargo', unsupported: 'Unsupported' },
  }),
  computed: {
    tugs() { return this.classes.filter(tugChoice) },
    barges() { return this.classes.filter(bargeChoice) },
    freighters() { return this.classes.filter(freighterChoice) },
  },
  methods: {
    classLabel(cls) { return cls.label || cls.ClassName },
    cycle(row) { return rangeText(row.tripSecondsLow, row.tripSeconds, { format: this.spanFigure }) },
    pickBarges(ids) {
      this.$emit('update:bargeIds', ids || [])
      this.$nextTick(() => { this.bargeSearch = null })
    },
  },
}
</script>

<style scoped>
.package-table td:not(.package-status), .package-table thead th { white-space: nowrap; }
.package-table td:not(.package-status) { text-align: right; font-variant-numeric: tabular-nums; }
.package-table thead th:not(:first-child):not(:last-child) { text-align: right; }
.package-status { min-width: 13em; }
</style>
