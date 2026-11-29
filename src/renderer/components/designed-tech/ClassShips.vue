<template>
  <div class="class-ships" data-class-ships>
    <div class="subtitle-2 mb-1">Ships in service<provenance-mark rule="designedTech.shipName" /></div>
    <v-data-table class="class-ships__table" :headers="headers" :items="ships" item-key="ShipID" dense :sort-by="['name']" :items-per-page="15" :footer-props="{ itemsPerPageOptions: pageSizes }" no-data-text="The class has no ship in service.">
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
      <template #[`item.mothership`]="{ item }">
        <template v-if="item.Assigned.status === 'unavailable'"><span class="text--disabled" data-mothership :data-ship-id="item.ShipID">unknown</span><provenance-mark :result="item.Assigned" /></template>
        <span v-else-if="item.Assigned.value === false" data-mothership :data-ship-id="item.ShipID">—</span>
        <template v-else><span class="text-no-wrap" data-mothership :data-ship-id="item.ShipID" :data-mothership-id="item.Assigned.value.id">{{ item.Assigned.value.name }}</span><div class="caption text--secondary text-no-wrap" data-mothership-fleet :data-ship-id="item.ShipID">{{ item.Assigned.value.fleetName }}</div></template>
      </template>
    </v-data-table>
  </div>
</template>

<script>
import PageLink from '../page/PageLink.vue'
import ProvenanceMark from '../page/ProvenanceMark.vue'
import { hullNumberText } from '../../utilities/designed-tech'

const PAGE_SIZES = [15, 50, -1]

const HEADERS = [
  { text: 'Ship', value: 'name' },
  { text: 'Hull number', value: 'hullNumber', align: 'end' },
  { text: 'Fleet', value: 'FleetName' },
  { text: 'System', value: 'SystemName' },
  { text: 'Assigned mothership', value: 'mothership' },
]

// The ships in service of a class (utilities/designed-tech.js `classShip`, with `mapLink` the Galaxy Map link of the fleet's system and `mothership` the assigned mothership's name to sort by): each by the name the game displays, its stored hull number, its fleet and system with a link that centres the map on that system, and its assigned mothership with the mothership's fleet below, a dash for none, unknown with its mark where the save does not store it or the stored mothership is not a ship of the race in service.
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
    return { headers: HEADERS, pageSizes: PAGE_SIZES }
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
</style>
