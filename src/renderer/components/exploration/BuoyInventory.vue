<template>
  <div class="body-2">
    <load-state :failed="loadErrors.inventory ? 'the deployed buoys and fleet positions' : ''" :error="loadErrors.inventory || ''" :loading="!ready" @retry="$asyncComputed.inventory.update()" />
    <template v-if="ready">
      <div v-if="!buoys.length" class="px-4 pb-4" data-buoy-empty>No deployed buoys in known systems.</div>
      <template v-else>
        <v-data-table v-guide-anchor="'lagrange.deployed-buoys.assets'" :headers="buoyHeaders" :items="buoys" item-key="MissileSalvoID" :items-per-page="10" dense data-buoy-assets>
          <template #[`item.DesignName`]="{ item }">
            <span>{{ item.DesignName || 'Design unknown' }}</span><div class="caption text--secondary">Salvo {{ item.MissileSalvoID }}<span v-if="item.SecondStageID === null"> · Stage unknown</span></div>
          </template>
          <template #[`item.location`]="{ item }">{{ km(item.Xcor) }}, {{ km(item.Ycor) }}</template>
          <template #[`item.sensors`]="{ item }">{{ sensors(item.capabilities) }}</template>
        </v-data-table>
        <div v-guide-anchor="'lagrange.deployed-buoys.guard'" class="px-4 pt-3 pb-2">
          <div class="d-flex flex-wrap align-center mb-2">
            <h4 class="mr-4 mb-2">Jump point guard scenario</h4>
            <v-text-field v-model="guardInput" label="Guard radius (km)" type="number" min="0" dense outlined hide-details class="buoy-radius mb-2" :error="invalidGuard" data-buoy-radius />
          </div>
          <div v-if="invalidGuard" class="error--text" role="alert">Enter a non-negative distance in km.</div>
          <div class="caption text--secondary">Uses saved fleet positions at charted jump points with a nearby active or passive buoy. Distance does not show whether a fleet can defend the buoy or whether another race will fire on it.</div>
          <div v-if="jumpPoints === null" class="mt-2">Charted jump points unavailable.</div>
          <div v-else-if="!exposure.length" class="mt-2">No charted jump point has a nearby active or passive buoy.</div>
        </div>
        <v-data-table v-if="exposure.length" :headers="pointHeaders" :items="exposure" item-key="point.WarpPointID" :items-per-page="10" dense data-buoy-exposure>
          <template #[`item.point`]="{ item }">
            <div class="d-flex align-center justify-space-between"><span>{{ pointName(item.point) }}</span><page-link :to="linkTo.map(item.point.SystemID, item.point.WarpPointID)" :name="pointName(item.point)" /></div>
          </template>
          <template #[`item.count`]="{ item }">{{ item.count === null ? 'Unknown' : count(item.count) }}</template>
          <template #[`item.nearest`]="{ item }">{{ item.nearest ? item.nearest.FleetName || `Fleet #${item.nearest.FleetID}` : 'None with a saved position' }}</template>
          <template #[`item.distanceKm`]="{ item }">{{ km(item.distanceKm) }}</template>
          <template #[`item.status`]="{ item }"><span :data-buoy-guard="item.status">{{ statuses[item.status] }}</span></template>
        </v-data-table>
      </template>
    </template>
  </div>
</template>

<script>
import { mapGetters } from 'vuex'
import LoadState from '../page/LoadState.vue'
import PageLink from '../page/PageLink.vue'
import countFormat from '../../mixins/count-format'
import { buoyRows, guardExposure, loadBuoyInventory } from '../../utilities/buoy-inventory'
import { linkTo } from '../../utilities/deep-links'
import { tracked } from '../../utilities/load-tracking'
import { jumpPointLabel, jumpPointNumbers } from '../../utilities/places'

const BUOY_HEADERS = [
  { text: 'Design', value: 'DesignName' },
  { text: 'System', value: 'SystemName' },
  { text: 'Position', value: 'location', sortable: false },
  { text: 'Missiles', value: 'Count', align: 'end' },
  { text: 'Sensors', value: 'sensors', sortable: false },
]
const POINT_HEADERS = [
  { text: 'Jump point', value: 'point', sortable: false },
  { text: 'Buoys', value: 'count', align: 'end' },
  { text: 'Nearest placed fleet', value: 'nearest', sortable: false },
  { text: 'Distance', value: 'distanceKm', align: 'end' },
  { text: 'Guard scenario', value: 'status' },
]
const SENSOR_LABELS = { active: 'Active', thermal: 'Thermal', em: 'EM', geological: 'Geological' }

export default {
  name: 'BuoyInventory',
  components: { LoadState, PageLink },
  mixins: [countFormat],
  props: { jumpPoints: { type: Array, default: null } },
  data: () => ({ guardInput: '', loadErrors: {}, buoyHeaders: BUOY_HEADERS, pointHeaders: POINT_HEADERS, statuses: { within: 'Fleet within radius', outside: 'No fleet within radius', unknown: 'Unknown', unset: 'Enter a radius' }, linkTo }),
  computed: {
    ...mapGetters(['database', 'GameID', 'RaceID']),
    ready() { return this.loadErrors.inventory === null && this.inventory !== null },
    buoys() { return this.ready ? buoyRows(this.inventory.salvos) : [] },
    radius() { return this.guardInput === '' ? null : Number(this.guardInput) },
    invalidGuard() { return this.radius !== null && (!Number.isFinite(this.radius) || this.radius < 0) },
    pointNumbers() { return jumpPointNumbers(this.jumpPoints || []) },
    systemNames() { return new Map(this.buoys.map(({ SystemID, SystemName }) => [SystemID, SystemName])) },
    exposure() { return this.ready && this.jumpPoints ? guardExposure(this.jumpPoints, this.buoys, this.inventory.fleets, this.radius) : [] },
  },
  asyncComputed: {
    inventory: {
      get: tracked('inventory', async function () {
        return await loadBuoyInventory(this.database, { GameID: this.GameID, RaceID: this.RaceID })
      }),
      default: null,
    },
  },
  methods: {
    pointName(point) { return `${this.systemNames.get(point.SystemID) || `System #${point.SystemID}`} · ${jumpPointLabel(this.pointNumbers[point.WarpPointID])}` },
    km(value) { return Number.isFinite(value) ? `${this.count(value, 2)} km` : 'Unknown' },
    sensors(values) {
      const labels = Object.keys(SENSOR_LABELS).filter((key) => values[key] === true).map((key) => SENSOR_LABELS[key])

      if (Object.values(values).includes(null)) labels.push('Some unknown')
      return labels.join(' · ') || 'None'
    },
  },
}
</script>

<style scoped>
.buoy-radius {
  max-width: 14rem;
}
</style>
