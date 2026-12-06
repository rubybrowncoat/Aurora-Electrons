<template>
  <div data-guide-host class="mt-4" data-forward-repair>
    <div class="subtitle-1 font-weight-medium">Forward repair sites</div>
    <section-guide topic="logistics.forward-repair" />
    <load-state :failed="failed" :error="error" :loading="loadErrors.repairSites === undefined || Boolean(ship && (loadErrors.repairWork === undefined || loadErrors.repairRoutes === undefined))" @retry="retry" />
    <template v-if="loadErrors.repairSites === null && repairSites">
      <v-autocomplete v-if="choices.length" v-model="shipId" :items="choices" item-text="text" item-value="id" dense outlined hide-details clearable label="Damaged ship" class="my-2" />
      <p v-else class="caption">No damaged ships recorded.</p>
      <template v-if="ship">
        <p class="caption mb-2">{{ ship.ClassName || 'Class not known' }} · {{ count(ship.Size, 2) }} HS · Repair work: {{ count(work && work.bp, 3) }} BP. Queue and repair rate are not known.</p>
        <v-data-table :headers="headers" :items="sites" item-key="yard.id" :items-per-page="5" dense no-data-text="No shipyards recorded.">
          <template #[`item.site`]="{ item }">
            <div class="font-weight-medium">{{ item.yard.name || `Yard #${item.yard.id}` }}</div>
            <div class="caption">{{ item.yard.shipBased ? (item.parent && item.parent.ShipName) || 'Platform not known' : item.colony && item.colony.PopName || 'Colony not known' }}</div>
            <div v-if="item.site" class="caption text--secondary">{{ item.site.SystemName || 'Unnamed system' }}<template v-if="item.yard.shipBased"> · {{ item.site.FleetName || 'Unnamed fleet' }} · ({{ count(item.site.Xcor, 2) }}, {{ count(item.site.Ycor, 2) }}) km</template></div>
          </template>
          <template #[`item.fit`]="{ item }">
            <div>{{ count(item.yard.capacity, 2) }} t per ship</div>
            <div class="caption">{{ item.gap === null ? 'Size fit not known' : item.gap > 0 ? `${item.gap < 0.001 ? '<0.001' : count(item.gap, 3)} t over limit` : 'Within size limit' }}</div>
            <div class="caption">Free slipways: {{ count(item.fit.slipways.free) }}</div>
          </template>
          <template #[`item.route`]="{ item }">{{ item.unassigned ? 'No assigned site' : item.atSite ? 'At site' : item.route ? `${item.route.jumps} ${item.route.jumps === 1 ? 'jump' : 'jumps'} · ${count(item.route.km)} km` : item.routeKnown ? 'No permitted route on charted links' : 'Route unknown' }}</template>
          <template #[`item.status`]="{ item }">
            <div class="font-weight-medium">{{ statusText[item.status] }}</div>
            <div v-for="reason in item.reasons" :key="reason" class="caption">{{ reason }}</div>
          </template>
          <template #[`item.stock`]="{ item }">
            <details>
              <summary>Repair minerals</summary>
              <div v-if="item.colony" class="caption">{{ item.colony.PopName }}</div>
              <div class="caption">Required / in stock (t)</div>
              <div v-for="name in mineralNames" :key="name" class="caption text-no-wrap">{{ name }}: {{ count(work && work.minerals[name], 3) }} / {{ count(item.stock && item.stock[name], 3) }}</div>
              <div class="caption">Active tasks sharing stock: {{ count(item.stock && item.stock.Active) }}</div>
            </details>
          </template>
        </v-data-table>
      </template>
    </template>
  </div>
</template>

<script>
import { mapGetters } from 'vuex'

import countFormat from '../../mixins/count-format'
import { loadRepairRoutes, loadRepairSites, loadRepairStocks, loadRepairWork, repairSite } from '../../utilities/forward-repair'
import { tracked } from '../../utilities/load-tracking'
import { MINERALS } from '../../utilities/minerals'
import { loadPositionFacts } from '../../utilities/route-position'
import SectionGuide from '../guide/SectionGuide.vue'
import LoadState from '../page/LoadState.vue'

const labels = { repairSites: 'the damaged ships and repair yards', repairRoutes: 'the fleet routes', repairPositions: 'the platform positions', repairStocks: 'the colony mineral stocks', repairWork: 'the repair work' }
const headers = Object.entries({ site: 'Repair site', fit: 'Displacement limit', route: 'Route from ship', status: 'Admission', stock: 'Colony stock' }).map(([value, text]) => ({ text, value, sortable: false }))
const rank = { confirmed: 0, conditional: 1, unknown: 2, blocked: 3 }

export default {
  name: 'ForwardRepairSites',
  components: { LoadState, SectionGuide },
  mixins: [countFormat],
  props: {
    colonies: { type: Array, required: true },
    location: { type: Object, required: true },
    version: { type: String, default: null },
  },
  data: () => ({ shipId: null, loadErrors: {}, headers, mineralNames: MINERALS.map(({ name }) => name), statusText: { confirmed: 'Eligible here', conditional: 'Conditional', unknown: 'Not established', blocked: 'Blocked' } }),
  computed: {
    ...mapGetters(['database', 'GameID', 'RaceID']),
    ids() { return { GameID: this.GameID, RaceID: this.RaceID } },
    failed() { return Object.keys(labels).filter((key) => this.loadErrors[key]).map((key) => labels[key]).join(', ') },
    error() { return Object.values(this.loadErrors).find(Boolean) || '' },
    choices() {
      const local = new Set(this.location.shipRows.map((row) => row.ShipID))
      return this.repairSites.ships.map((row) => ({ id: row.ShipID, here: local.has(row.ShipID), text: `${row.ShipName || `Ship #${row.ShipID}`} · ${row.FleetName || 'Fleet not known'}${local.has(row.ShipID) ? ' · in this maintenance group' : ''}` })).sort((a, b) => Number(b.here) - Number(a.here))
    },
    ship() { return this.loadErrors.repairSites === null ? this.repairSites?.ships.find((row) => row.ShipID === this.shipId) || null : null },
    work() { return this.loadErrors.repairWork === null ? this.repairWork : null },
    sites() {
      if (!this.ship) return []
      const colonies = new Map(this.colonies.map((colony) => [colony.PopulationID, colony]))
      const { yards, parents, occupiedFleets } = this.repairSites
      const facts = this.loadErrors.repairPositions === null ? this.repairPositions : null
      const routes = this.loadErrors.repairRoutes === null ? this.repairRoutes : null
      return yards.map((yard) => {
        const colony = colonies.get(yard.populationId)
        const parent = parents.get(yard.id)
        const stock = this.loadErrors.repairStocks === null ? this.repairStocks?.get(yard.populationId) : null
        return { ...repairSite({ yard, parent, occupiedFleets, ship: this.ship, colony, version: this.version, facts, routes }), parent, colony, stock }
      }).sort((a, b) => rank[a.status] - rank[b.status] || (a.route?.jumps ?? Infinity) - (b.route?.jumps ?? Infinity) || (a.route?.km ?? Infinity) - (b.route?.km ?? Infinity))
    },
  },
  methods: {
    retry() { Object.keys(labels).filter((key) => this.loadErrors[key]).forEach((key) => this.$asyncComputed[key].update()) },
  },
  asyncComputed: {
    repairSites: { default: null, get: tracked('repairSites', async function () { return this.database && this.GameID && this.RaceID ? await loadRepairSites(this.database, this.ids) : null }) },
    repairPositions: { default: null, get: tracked('repairPositions', async function () { return this.database && this.repairSites?.parents.size ? await loadPositionFacts(this.database, this.ids) : null }) },
    repairStocks: { default: null, get: tracked('repairStocks', async function () { return this.database && this.repairSites?.ships.length ? await loadRepairStocks(this.database, this.ids) : null }) },
    repairRoutes: { default: null, get: tracked('repairRoutes', async function () { return this.database && this.ship ? await loadRepairRoutes(this.database, this.ids, this.ship) : null }) },
    repairWork: { default: null, get: tracked('repairWork', async function () { return this.database && this.ship ? await loadRepairWork(this.database, { ...this.ids, ShipID: this.ship.ShipID, ClassID: this.ship.ShipClassID }) : null }) },
  },
}
</script>
