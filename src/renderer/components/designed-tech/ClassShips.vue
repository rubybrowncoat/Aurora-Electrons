<template>
  <div class="class-ships" data-class-ships>
    <div class="subtitle-2 mb-1">Ships in service<provenance-mark rule="designedTech.shipName" /></div>
    <v-data-table v-model="selected" class="class-ships__table" :headers="headers" :items="ships" item-key="ShipID" show-select dense :sort-by="['name']" :items-per-page="15" :footer-props="{ itemsPerPageOptions: pageSizes }" no-data-text="The class has no ship in service.">
      <template #[`item.name`]="{ item }">
        <span class="text-no-wrap" data-ship-name :data-ship-id="item.ShipID">{{ item.display.text }}</span><provenance-mark v-if="item.display.result.status === 'unavailable'" :result="item.display.result" />
        <span v-if="item.Docked" class="caption text--secondary ml-1">docked</span>
      </template>
      <template #[`item.hullNumber`]="{ item }">
        <span class="text-no-wrap" data-hull-number :data-ship-id="item.ShipID">{{ item.hull.status === 'unavailable' ? '—' : hullText(item.hull.value) }}</span><provenance-mark v-if="item.hull.status === 'unavailable'" :result="item.hull" />
      </template>
      <template #[`item.FleetName`]="{ item }">
        <span class="text-no-wrap">{{ item.FleetName == null ? '—' : item.FleetName }}</span>
      </template>
      <template #[`item.SystemName`]="{ item }">
        <span class="text-no-wrap">{{ item.SystemName == null ? '—' : item.SystemName }}</span><page-link v-if="item.mapLink" :to="item.mapLink" :name="item.SystemName || ''" class="ml-1" data-centre-map :data-ship-id="item.ShipID" :data-system-id="item.SystemID" />
      </template>
    </v-data-table>
    <div v-if="summary" class="class-ships__selection body-2" data-ship-selection>
      <span v-for="group in summary.groups" :key="group.classId" class="text-no-wrap" data-selection-group :data-class-id="group.classId" :data-count="group.count">{{ group.count }}x {{ group.abbreviation }} {{ group.className }}</span>
      <span v-if="summary.mothership" class="text-no-wrap" data-selection-mothership :data-ship-id="summary.mothership.id">Assigned Mothership: {{ summary.mothership.name }} ({{ summary.mothership.fleetName }})</span>
    </div>
  </div>
</template>

<script>
import PageLink from '../page/PageLink.vue'
import ProvenanceMark from '../page/ProvenanceMark.vue'
import { hullNumberText, selectionSummary } from '../../utilities/designed-tech'

const PAGE_SIZES = [15, 50, -1]

const HEADERS = [
  { text: 'Ship', value: 'name' },
  { text: 'Hull number', value: 'hullNumber', align: 'end' },
  { text: 'Fleet', value: 'FleetName' },
  { text: 'System', value: 'SystemName' },
]

// The ships in service of a class (utilities/designed-tech.js `classShip`, with `mapLink` the Galaxy Map link of the fleet's system): each by the name the game displays, its stored hull number, its fleet and system with a link that centres the map on that system. Picking ships shows the line the game writes for a selection (`selectionSummary`).
export default {
  name: 'ClassShips',
  components: { PageLink, ProvenanceMark },
  props: {
    ships: {
      type: Array,
      required: true,
    },
  },
  data() {
    return { headers: HEADERS, pageSizes: PAGE_SIZES, selected: [] }
  },
  computed: {
    summary() {
      return selectionSummary(this.selected)
    },
  },
  watch: {
    // A selection holds only ships the list still has.
    ships(ships) {
      const ids = new Set(this.selected.map((ship) => ship.ShipID))

      this.selected = ships.filter((ship) => ids.has(ship.ShipID))
    },
  },
  methods: {
    hullText(value) {
      return hullNumberText(value)
    },
  },
}
</script>

<style lang="scss">
.class-ships__table {
  background: transparent !important;
}

.class-ships__selection {
  display: flex;
  flex-wrap: wrap;
  gap: 4px 24px;
  padding: 8px 16px;
}
</style>
