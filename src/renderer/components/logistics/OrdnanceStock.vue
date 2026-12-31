<template>
  <v-card is="page-section" section="logistics.ordnance" class="panel ordnance-stock" data-summary="Compare saved loadouts and rounds aboard with stock at a colony or on a collier." elevation="1">
    <div class="panel-head">
      <span>Ordnance coverage<provenance-mark rule="logistics.ordnance" label /></span>
    </div>
    <section-guide topic="logistics.ordnance" />
    <load-state v-if="!ready" :failed="failedInputsText" :error="loadErrors.ordnance" :loading="!ready" class="ma-3" @retry="retryFailedInputs" />
    <template v-else-if="ordnance && ordnance.groups.length">
      <v-row dense class="px-4 py-2">
        <v-col cols="12" sm="5">
          <v-autocomplete :value="fleetId" :items="ordnance.fleets" item-text="name" item-value="id" label="Fleet" placeholder="All ships" persistent-placeholder dense outlined hide-details clearable @input="pickFleet" />
        </v-col>
        <v-col cols="12" sm="7">
          <v-autocomplete v-model="sourceKey" :items="ordnance.sources" item-text="name" item-value="key" label="Colony or collier" placeholder="Stock not selected" persistent-placeholder dense outlined hide-details clearable />
        </v-col>
      </v-row>
      <div class="px-4 pb-2 caption" aria-live="polite">
        <span v-if="!ordnance.sources.length">No colony or collier holds a stockpile.</span>
        <span v-else-if="!source">Select a colony or collier to compare stock with the shortages.</span>
        <span v-else-if="!source.transfer" class="warning--text">No ordnance transfer point at this colony. Stock cannot be loaded here.</span>
        <span v-else-if="source.fleet != null">The collier can supply only non-colliers in its fleet.</span>
        <span v-else>Stock is shared across the listed ships, assuming they rearm at this colony.</span>
      </div>
      <v-simple-table dense>
        <thead>
          <tr>
            <th>Loadout</th>
            <th class="text-right">Per ship</th>
            <th>Requested and fallbacks</th>
            <th class="text-right">Size</th>
            <th class="text-right">Aboard</th>
            <th class="text-right">Short</th>
            <th v-if="source" class="text-right">In stock</th>
            <th v-if="source" class="text-right">Can load</th>
          </tr>
        </thead>
        <tbody v-for="row in rows" :key="row.key">
          <tr v-for="(line, index) in row.counts" :key="line.option.MissileID">
            <td v-if="!index" :rowspan="row.counts.length" class="py-2">
              <div class="font-weight-medium">{{ row.override ? row.override.ShipName : row.hull.ClassName }}</div>
              <div v-if="row.override" class="caption text--secondary">{{ row.hull.ClassName }} class, ship loadout</div>
              <div v-if="row.request.item.seriesId != null" class="caption text--secondary">{{ row.request.item.series }}</div>
              <v-btn v-if="row.ships.length" text small color="primary" class="ml-n2" :aria-expanded="String(open === row.key)" :aria-label="`Ships requesting ${row.request.item.Name}, ${row.hull.ClassName} class`" @click="open = open === row.key ? null : row.key">
                {{ row.ships.length }} {{ row.ships.length === 1 ? 'ship' : 'ships' }}<v-icon small right>{{ open === row.key ? 'mdi-chevron-up' : 'mdi-chevron-down' }}</v-icon>
              </v-btn>
              <div v-else class="caption text--secondary">No ships use this loadout</div>
            </td>
            <td v-if="!index" :rowspan="row.counts.length" class="text-right">{{ row.request.amount }}</td>
            <td class="py-1">
              <div :class="{ 'font-weight-medium': !index }">{{ line.option.Name }}</div>
              <div v-if="line.option.seriesId != null" class="caption text--secondary">{{ index ? 'Fallback' : 'Requested' }}, priority {{ line.option.priority }}</div>
            </td>
            <td class="text-right">{{ line.option.Size }}</td>
            <td class="text-right">{{ row.ships.length ? line.loaded : '–' }}</td>
            <td v-if="!index" :rowspan="row.counts.length" class="text-right font-weight-medium" :class="{ 'warning--text': row.short }">{{ row.ships.length ? row.short : '–' }}</td>
            <td v-if="source" class="text-right">{{ line.stock }}</td>
            <td v-if="source" class="text-right">{{ row.ships.length && !row.request.item.ShipDecoy ? line.supply : '–' }}</td>
          </tr>
          <tr v-if="open === row.key" class="ordnance-detail">
            <td :colspan="source ? 8 : 6" class="py-2">
              <v-simple-table dense>
                <thead>
                  <tr>
                    <th>Ship and fleet</th>
                    <th v-for="line in row.counts" :key="line.option.MissileID" class="text-right">{{ line.option.Name }} aboard</th>
                    <th class="text-right">Short</th>
                    <th v-if="source" class="text-right">Can load</th>
                  </tr>
                </thead>
                <tbody>
                  <tr v-for="detail in row.ships" :key="detail.ship.ShipID">
                    <td>{{ detail.ship.ShipName }}<div class="caption text--secondary">{{ detail.ship.FleetName }}</div></td>
                    <td v-for="(count, i) in detail.counts" :key="i" class="text-right">{{ count.loaded }}<div v-if="count.credit" class="caption text--secondary">{{ count.credit }} as fallback</div></td>
                    <td class="text-right">{{ detail.short }}</td>
                    <td v-if="source" class="text-right">{{ row.request.item.ShipDecoy ? '–' : detail.supply }}</td>
                  </tr>
                </tbody>
              </v-simple-table>
            </td>
          </tr>
        </tbody>
      </v-simple-table>
      <div v-if="source && rows.some(row => row.request.item.ShipDecoy)" class="px-4 py-2 caption text--secondary">Decoys use separate storage. Their loading capacity is not estimated.</div>
    </template>
    <div v-else class="px-4 py-3 text--secondary">No class or ship has a saved ordnance loadout.</div>
  </v-card>
</template>

<script>
import { mapGetters } from 'vuex'
import SectionGuide from '../guide/SectionGuide.vue'
import LoadState from '../page/LoadState.vue'
import PageSection from '../page/PageSection.vue'
import ProvenanceMark from '../page/ProvenanceMark.vue'
import { tracked } from '../../utilities/load-tracking'
import { loadOrdnance, localSource, ordnanceRows } from '../../utilities/ordnance-stock'

export default {
  name: 'OrdnanceStock',
  components: { SectionGuide, LoadState, PageSection, ProvenanceMark },
  data() {
    return { loadErrors: {}, fleetId: null, sourceKey: null, open: null }
  },
  computed: {
    ...mapGetters(['database', 'GameID', 'RaceID']),
    ready() {
      return this.loadErrors.ordnance === null && !!this.ordnance
    },
    failedInputsText() {
      return this.loadErrors.ordnance ? 'ordnance loadouts and stocks' : ''
    },
    source() {
      return this.ordnance.sources.find((source) => source.key === this.sourceKey)
    },
    rows() {
      return ordnanceRows(this.ordnance, this.fleetId, this.source)
    },
  },
  watch: {
    ordnance(data) {
      if (data) this.pickFleet(data.fleets.length === 1 ? data.fleets[0].id : null)
    },
  },
  methods: {
    pickFleet(id) {
      this.fleetId = id
      this.sourceKey = localSource(this.ordnance, id)
      this.open = null
    },
    retryFailedInputs() {
      this.$asyncComputed.ordnance.update()
    },
  },
  asyncComputed: {
    ordnance: {
      get: tracked('ordnance', async function () {
        return await loadOrdnance(this.database, { GameID: this.GameID, RaceID: this.RaceID })
      }),
      default: null,
    },
  },
}
</script>

<style lang="scss" scoped>
.ordnance-stock {
  td, th {
    overflow-wrap: anywhere;
  }

  .ordnance-detail > td {
    padding-inline: 24px;
  }
}
</style>
