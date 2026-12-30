<template>
  <v-card is="page-section" section="logistics.replenishment" class="panel replenishment-sources" data-summary="Rank the known sources a chosen fleet can reach and take fuel or maintenance supplies from, with the nearer sources that cannot serve it." elevation="1" data-replenish-panel>
    <div class="panel-head">
      <span>Replenishment sources<provenance-mark rule="replenish.elapsed" label /></span>
      <v-chip v-if="ranking && ranking.status === 'ok'" small data-replenish-chip><span data-replenish-count="ranked">{{ ranking.ranked.length }}</span>&nbsp;can serve · <span data-replenish-count="rejected">{{ ranking.rejected.length }}</span>&nbsp;cannot</v-chip>
    </div>
    <section-guide topic="logistics.replenishment" />
    <div v-guide-anchor="'logistics.replenishment.controls'" class="panel-body d-flex flex-wrap align-center replenish-controls">
      <v-autocomplete v-model="fleetId" :items="fleetChoices" item-text="text" item-value="value" label="Fleet" dense outlined hide-details clearable class="replenish-fleet" data-replenish-fleet />
      <v-btn-toggle v-model="service" mandatory dense data-replenish-service>
        <v-btn value="fuel" small><v-icon small left>mdi-gas-station</v-icon>Fuel</v-btn>
        <v-btn value="msp" small><v-icon small left>mdi-wrench</v-icon>Maintenance supplies</v-btn>
      </v-btn-toggle>
      <v-text-field v-model="amountText" :label="`Amount (${unit})`" placeholder="Fill" type="number" min="0" dense outlined hide-details clearable class="replenish-amount" data-replenish-amount />
      <avoid-options :options="avoidOptionList" :settings="avoidSettings" :count="avoidCount" @change="setAvoid" />
    </div>
    <div class="px-4 pb-2">
      <load-state :failed="readState.failed" :error="readState.error" :loading="readState.loading" @retry="retryReads" />
      <div v-if="avoidNote" class="caption" :class="avoidNote.tone" data-replenish-avoid-note>{{ avoidNote.text }}</div>
      <div v-if="reserveNote" class="caption text--secondary" data-replenish-reserve-note>{{ reserveNote }}</div>
    </div>
    <fuel-reserve-reader :key="`${GameID}-${RaceID}`" @reserves="reserveRead = $event" />
    <div v-if="!fleetId" class="px-4 pb-3 caption text--secondary" data-replenish-empty>Pick a fleet to rank the sources it can reach.</div>
    <div v-else-if="replenishSources && !chosenFleet" class="px-4 pb-3 caption warning--text" data-replenish-gone>Fleet {{ fleetId }} is not among the race's fleets in this save. Pick another to rank the sources it can reach.</div>
    <template v-else-if="ranking">
      <div v-if="ranking.status !== 'ok'" class="px-4 pb-3 caption" :class="ranking.status === 'nothing-wanted' ? 'text--secondary' : 'warning--text'" :data-replenish-status="ranking.status">{{ statusText }}</div>
      <template v-else>
        <div class="px-4 pb-2 caption" data-replenish-summary>
          <span>Asked for <span data-replenish-value="asked">{{ amount(ranking.asked) }}</span><template v-if="isAmountSet"> (set)</template><template v-else> (to fill every ship)</template>.</span>
          <span v-if="ranking.excess > 0" class="text--secondary" data-replenish-excess> Of that, <span data-replenish-value="excess">{{ amount(ranking.excess) }}</span> is beyond what the ships can hold and is not counted.</span>
          <span v-if="ranking.best"> Fastest: <span class="font-weight-medium" data-replenish-best>{{ ranking.best.name }}</span>, {{ span(ranking.best.elapsedSeconds) }}<template v-if="ranking.best.conditions.length"> (conditional)</template>.</span>
          <span v-if="ranking.best && ranking.best.conditions.length" data-replenish-firm> {{ firmText }}</span>
          <span v-if="!ranking.ranked.length" class="warning--text"> No known source can serve the fleet.</span>
        </div>
        <div v-if="service === 'msp' && ranking.upkeepRuled.length" class="px-4 pb-2 caption text--secondary" data-replenish-upkeep-ruled>Upkeep on the way: not applicable for {{ ranking.upkeepRuled.length }} {{ ranking.upkeepRuled.length === 1 ? 'ship' : 'ships' }}, whose maintenance clock is reset: {{ upkeepRuledReason }}.</div>
        <v-data-table v-guide-anchor="'logistics.replenishment.ranked'" :headers="rankedHeaders" :items="ranking.ranked" item-key="key" disable-sort :items-per-page="10" :footer-props="{ itemsPerPageOptions: [10, 30, -1] }" dense no-data-text="No source can serve the fleet." data-replenish-ranked>
          <template #[`item.rank`]="{ item }"><span :data-replenish-row="item.key" :data-replenish-rank="item.rank">{{ item.rank }}</span></template>
          <template #[`item.name`]="{ item }">
            <div class="py-1">
              <div class="font-weight-medium text-no-wrap">{{ item.name }}<page-link :to="routeLink(item)" :name="`the route of ${fleetName} to ${item.name}`" class="ml-1" /><page-link :to="linkTo.deployment({ fleet: fleetId, to: item.key })" :name="`${fleetName} to ${item.name}`" data-link="deployment" /></div>
              <div class="caption text--secondary text-no-wrap">{{ kindText(item) }}<template v-if="item.SystemName"> · {{ item.SystemName }}</template></div>
            </div>
          </template>
          <template #[`item.km`]="{ item }">
            <div class="text-no-wrap" data-replenish-figure="km">{{ km(item.km) }}</div>
            <div class="caption text--secondary text-no-wrap">{{ item.jumps }} {{ item.jumps === 1 ? 'jump' : 'jumps' }}<template v-if="item.detour"> · detour</template></div>
            <div v-if="item.saved" class="caption text--secondary text-no-wrap" data-replenish-figure="saved-km">{{ km(item.saved.km) }} saved</div>
          </template>
          <template #[`item.travelSeconds`]="{ item }">
            <div class="text-no-wrap" data-replenish-figure="travel">{{ span(item.travelSeconds) }}</div>
            <div v-if="item.saved" class="caption text--secondary text-no-wrap" data-replenish-figure="saved-travel">{{ span(item.saved.seconds) }} saved</div>
          </template>
          <template #[`item.transferHours`]="{ item }"><span class="text-no-wrap" data-replenish-figure="transfer">{{ item.bound === 'at-least' ? 'at least ' : '' }}{{ span(item.transferHours * 3600) }}</span></template>
          <template #[`item.elapsedSeconds`]="{ item }"><span class="text-no-wrap font-weight-medium" data-replenish-figure="elapsed">{{ span(item.elapsedSeconds) }}<provenance-mark :result="item.result" /></span></template>
          <template #[`item.received`]="{ item }">
            <div class="text-no-wrap" :data-replenish-fulfilment="item.fulfilment"><span data-replenish-figure="received">{{ amount(item.received) }}</span> of <span data-replenish-figure="requested">{{ amount(item.requested) }}</span></div>
            <div v-if="item.fulfilment === 'partial'" class="caption warning--text text-no-wrap">Partial: {{ amount(item.shortfall) }} short</div>
          </template>
          <template #[`item.residual`]="{ item }">
            <div class="text-no-wrap" data-replenish-figure="residual">{{ amount(item.residual) }}</div>
            <div v-if="item.reserve" class="caption text--secondary text-no-wrap">{{ amount(item.reserve) }} kept back</div>
          </template>
          <template #[`item.basis`]="{ item }">
            <div :data-replenish-conditional="item.conditions.length ? item.conditions.join(' ') : 'none'">
              <div :class="item.conditions.length ? 'warning--text' : 'success--text'">{{ item.conditions.length ? 'Conditional' : 'Firm' }}</div>
              <div v-if="item.onArrival" class="caption text--secondary" data-replenish-arrival>at its position on arrival</div>
              <div v-for="code in item.conditions" :key="code" class="caption text--secondary">{{ conditionText(code) }}</div>
              <div v-for="code in item.reasons" :key="`kept-${code}`" class="caption text--secondary" :data-replenish-kept="code">Saved position kept: {{ keptText(code) }}</div>
            </div>
          </template>
        </v-data-table>
        <div v-if="ranking.nearby.length" v-guide-anchor="'logistics.replenishment.rejected'" class="px-4 pt-3 pb-1 subtitle-2">{{ ranking.best ? 'Nearer sources, or at an unknown distance, that cannot serve' : 'Nearest sources that cannot serve' }}</div>
        <v-simple-table v-if="ranking.nearby.length" dense data-replenish-rejected-table>
          <thead>
            <tr>
              <th>Source</th>
              <th class="text-end">Distance</th>
              <th>Why not</th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="item in ranking.nearby" :key="item.key" :data-replenish-rejected="item.key" :data-replenish-reason="item.reason" :data-replenish-permission="item.permission">
              <td><span class="font-weight-medium">{{ item.name }}</span><span class="caption text--secondary"> · {{ kindText(item) }}</span></td>
              <td class="text-end text-no-wrap"><span v-if="isUnlearnt(item.gap)" class="unlearnt" data-unlearnt>Not learnt</span><template v-else>{{ km(item.km) }}</template><provenance-mark v-if="item.gap" :result="item.gap" /><div v-if="item.saved" class="caption text--secondary">{{ km(item.saved.km) }} saved</div></td>
              <td>
                <span :class="item.permission === 'unknown' ? 'text--secondary' : 'warning--text'">{{ item.permission === 'unknown' ? 'Not known: ' : '' }}{{ reasonText(item) }}</span>
                <span v-if="item.stock !== undefined && item.stock !== null" class="caption text--secondary"> · holds {{ amount(item.stock) }}</span>
              </td>
            </tr>
          </tbody>
        </v-simple-table>
        <div v-if="ranking.nearbyLeft" class="px-4 pt-1 caption text--secondary" data-replenish-nearby-left>{{ count(ranking.nearbyLeft) }} more {{ ranking.nearbyLeft === 1 ? 'source' : 'sources' }} not shown.</div>
      </template>
      <div class="px-4 pb-3 pt-2 caption text--secondary" data-guide-notice>Distances and times are to where each source will be when the fleet arrives at its maximum speed, without jump shock waits or nebula caps. The figure for the saved position is beside one that differs from it by more than 1%. A tanker or supply ship transfer time is a lower bound. A conditional source may not be the closest feasible one: it moves in a way that is not worked out and is held at its saved position, or its transfer rate is not validated.</div>
    </template>
  </v-card>
</template>

<script>
import { mapGetters } from 'vuex'

import AvoidOptions from '../page/AvoidOptions.vue'
import FuelReserveReader from '../page/FuelReserveReader.vue'
import LoadState from '../page/LoadState.vue'
import PageLink from '../page/PageLink.vue'
import ProvenanceMark from '../page/ProvenanceMark.vue'
import SectionGuide from '../guide/SectionGuide.vue'
import PageSection from '../page/PageSection.vue'
import avoidRoutes from '../../mixins/avoid-routes'
import countFormat from '../../mixins/count-format'
import persistedView, { oneOf } from '../../mixins/persisted-view'
import routePosition, { POSITION_LABELS } from '../../mixins/route-position'
import { linkTo, place } from '../../utilities/deep-links'
import { loadFleetShips } from '../../utilities/fleet-profile'
import { SERVICE_REASONS, loadFuelSites } from '../../utilities/fuel-ledger'
import { loadJumpPoints } from '../../utilities/jump-graph'
import { allLoaded, joinLabels, tracked } from '../../utilities/load-tracking'
import { compact } from '../../utilities/logistics'
import { UNKNOWN_TEXT, isKnownNumber } from '../../utilities/math'
import { isUnlearnt } from '../../utilities/provenance'
import { derive } from '../../utilities/query-cache'
import { CONDITIONS, SERVICES, SOURCE_KINDS, SOURCE_REASONS, loadReplenishmentSources, loadResupplyPriorities, rankSources } from '../../utilities/replenishment-sources'
import { CONDITIONS as POSITION_CONDITIONS, colonyPlaceEndpoint } from '../../utilities/route-position'
import { avoidFields, loadAvoidSystems } from '../../utilities/safe-routes'
import { loadShipRuntime } from '../../utilities/ship-runtime'

// The reads of the panel and the words that name each when it fails.
const LABELS = {
  replenishSources: 'the colonies and fleets that hold fuel or supplies',
  fuelSites: 'the refuelling sites',
  jumpPoints: 'the jump points',
  ...POSITION_LABELS,
  fleetShips: 'the ships of the fleet',
}
// The reads every ranking waits on; the danger and control of the systems are waited on only while an avoid setting is on (mixins/avoid-routes.js).
const RANK_INPUTS = Object.keys(LABELS)

export default {
  name: 'ReplenishmentSources',
  components: { AvoidOptions, FuelReserveReader, LoadState, PageLink, PageSection, ProvenanceMark, SectionGuide },
  mixins: [
    avoidRoutes,
    countFormat,
    routePosition,
    persistedView({
      fleetId: { key: 'logisticsReplenishFleet', default: null, scope: 'race', valid: (value) => value === null || Number.isInteger(value) },
      service: { key: 'logisticsReplenishService', default: 'fuel', valid: oneOf(Object.keys(SERVICES)) },
      ...avoidFields('replenish'),
    }),
  ],
  props: {
    // The fleet and the service a link names: { fleet, service }, each null when it names none. Null without a link.
    linked: { type: Object, default: null },
  },
  data() {
    return {
      linkTo,
      // The link shown until another pick, the picks last shown as text, and whether the picks kept for the race are read.
      given: null,
      shown: '',
      settled: false,
      loadErrors: {},
      amountText: null,
      // What the reserve reader reports ({ ready, reader, … }), null until it has.
      reserveRead: null,
    }
  },
  computed: {
    ...mapGetters(['database', 'GameID', 'RaceID']),

    // What a link back to this view names.
    picked() {
      return { fleet: this.fleetId, service: this.service }
    },

    unit() {
      return this.service === 'fuel' ? 'L' : 'MSP'
    },

    // The amount asked for, null when the field is blank (fill every ship).
    amountValue() {
      const value = this.amountText === null || this.amountText === '' ? null : Number(this.amountText)

      return isKnownNumber(value) && value >= 0 ? value : null
    },

    isAmountSet() {
      return this.amountValue !== null
    },

    fleetChoices() {
      return (this.replenishSources ? this.replenishSources.fleets : []).map((fleet) => ({ value: fleet.FleetID, text: `${fleet.FleetName}${fleet.SystemName ? ` · ${fleet.SystemName}` : ''}` }))
    },

    chosenFleet() {
      return this.replenishSources ? this.replenishSources.fleets.find((fleet) => fleet.FleetID === this.fleetId) || null : null
    },

    fleetName() {
      return this.chosenFleet ? this.chosenFleet.FleetName : ''
    },

    // The places whose orbits say whether a source moves: every colony and fleet of the race (mixins/route-position.js).
    orbitEndpoints() {
      const sources = this.replenishSources

      return sources ? [...sources.colonies.filter((colony) => colony.SystemBodyID > 0).map(colonyPlaceEndpoint), ...sources.fleets.map((fleet) => ({ family: 'fleet', key: place.fleet(fleet.FleetID), id: fleet.FleetID, name: fleet.FleetName, SystemID: fleet.SystemID, Xcor: fleet.Xcor, Ycor: fleet.Ycor }))] : []
    },

    // The reads the ranking waits on, as LoadState shows them.
    readState() {
      const keys = this.fleetId ? RANK_INPUTS : RANK_INPUTS.filter((key) => key !== 'fleetShips')
      const failed = keys.filter((key) => this.loadErrors[key])

      return { loading: failed.length === 0 && !allLoaded(this.loadErrors, keys), failed: joinLabels(failed.map((key) => LABELS[key])), error: failed.length ? this.loadErrors[failed[0]] : '' }
    },

    // The reserve reader once the records are read, null while they are not: a colony's stock above its reserve is then not known.
    reserves() {
      return this.reserveRead && this.reserveRead.ready ? this.reserveRead.reader : null
    },

    reserveNote() {
      return !this.reserveRead || this.reserveRead.ready ? '' : this.reserveRead.failed ? `The reserve records could not be read (${this.reserveRead.error}), so what a colony keeps back is not known.` : 'The reserve records are being read.'
    },

    // The ranking of the chosen fleet's sources, null until every read it rests on is in.
    ranking() {
      if (!this.fleetId || !this.chosenFleet || this.readState.loading || this.readState.failed || this.avoidPending || !this.fleetShips) {
        return null
      }

      const { service, chosenFleet: fleet, fleetShips, amountValue: amount, fuelSites: sites, replenishSources: sources, jumpPoints, avoid, positionRead: facts, reserves } = this

      return derive(this.database, 'logistics.replenish', [service, fleet, fleetShips, amount, sites, sources, jumpPoints, avoid, facts, reserves], () => rankSources({ service, fleet, ships: fleetShips.ships, runtime: fleetShips.runtime, amount, sites, sources, jumpPoints, avoid, facts, reserves }))
    },

    statusText() {
      return this.ranking.status === 'nothing-wanted' ? `Every ship of the fleet is full of ${this.service === 'fuel' ? 'fuel' : 'maintenance supplies'}; set an amount to rank the sources anyway.` : `The fleet cannot be planned: ${this.ranking.reasons.map((reason) => reason.text).join('; ') || this.ranking.status}.`
    },

    // Where the fastest source is conditional: the first firm one, or that none is.
    firmText() {
      const firm = this.ranking.firstFirm

      return firm ? `The fastest firm source is ${firm.name}, ${this.span(firm.elapsedSeconds)}.` : 'No ranked source is firm.'
    },

    // The reasons the upkeep of the fleet's ships is not applicable, each once.
    upkeepRuledReason() {
      return [...new Set(this.ranking.upkeepRuled.map((ship) => ship.reason))].join('; ')
    },

    rankedHeaders() {
      return [
        { text: '#', value: 'rank', width: 40 },
        { text: 'Source', value: 'name' },
        { text: 'Distance', value: 'km', align: 'end' },
        { text: 'Travel', value: 'travelSeconds', align: 'end' },
        { text: 'Transfer', value: 'transferHours', align: 'end' },
        { text: 'Total', value: 'elapsedSeconds', align: 'end' },
        { text: 'Takes', value: 'received', align: 'end' },
        { text: 'Left at source', value: 'residual', align: 'end' },
        { text: 'Basis', value: 'basis' },
      ]
    },
  },
  watch: {
    linked: 'applyLinked',
    // A view opened before the campaign is settled gets the picks kept for it only now. That is no pick by hand, and the link goes before it.
    persistedViewPrefix(prefix) {
      if (!prefix || this.settled) return
      this.settled = true
      if (this.given) this.showGiven()
      this.shown = this.pickKey()
      this.tellPicked()
    },
    picked() {
      const changed = this.pickKey() !== this.shown

      if (changed) {
        this.given = null
        this.shown = this.pickKey()
      }
      this.tellPicked(changed)
    },
  },
  created() {
    this.settled = Boolean(this.persistedViewPrefix)
    this.shown = this.pickKey()
    this.applyLinked()
    this.tellPicked()
  },
  methods: {
    isUnlearnt,
    // The picks of a link are the visit's, so those kept for the view stay. What a link leaves out is the one kept.
    applyLinked() {
      if (!this.linked) return
      this.given = this.linked
      this.showGiven()
      this.shown = this.pickKey()
      this.tellPicked()
    },

    showGiven() {
      const { fleet, service } = this.given

      this.setUnsaved('fleetId', fleet || this.restoredView('fleetId', this.persistedViewPrefix))
      this.setUnsaved('service', service || this.restoredView('service', this.persistedViewPrefix))
    },

    pickKey() {
      return `${this.fleetId} ${this.service}`
    },

    tellPicked(changed = false) {
      this.$emit('picked', this.picked, changed)
    },

    amount(value) {
      return isKnownNumber(value) ? `${this.count(value)} ${this.unit}` : UNKNOWN_TEXT
    },

    km(value) {
      return isKnownNumber(value) ? `${compact(value)} km` : UNKNOWN_TEXT
    },

    kindText(item) {
      return SOURCE_KINDS[item.kind]
    },

    conditionText(code) {
      return CONDITIONS[code]
    },

    // Why a source that moves is timed to its saved position.
    keptText(code) {
      return POSITION_CONDITIONS[code]
    },

    reasonText(item) {
      const text = SOURCE_REASONS[item.reason] || SERVICE_REASONS[item.reason] || item.reason

      return item.reason === 'cut-off' && item.cutOff && item.cutOff.length ? `${text}: ${item.cutOff.map((entry) => entry.name).join(', ')}` : item.reason === 'out-of-range' && item.dry && item.dry.length ? `${text}: ${item.dry.join(', ')} runs dry` : text
    },

    // Route Finder with the fleet and the source as the stops.
    routeLink(item) {
      return linkTo.routes({ stops: [place.fleet(this.fleetId), item.key], fleet: place.fleet(this.fleetId) })
    },

    retryReads() {
      RANK_INPUTS.filter((key) => this.loadErrors[key]).forEach((key) => this.$asyncComputed[key].update())
    },
  },
  asyncComputed: {
    // The colonies with their position, fuel, supplies and resupply support, and the fleets with their supply ships (`loadReplenishmentSources`).
    replenishSources: {
      get: tracked('replenishSources', async function () {
        if (!this.database || !this.GameID || !this.RaceID) {
          return null
        }

        return await loadReplenishmentSources(this.database, { GameID: this.GameID, RaceID: this.RaceID })
      }),
      default: null,
    },
    // The colonies with their refuelling points and fuel, the stationary tanker fleets and the race's refuelling rates (`loadFuelSites`).
    fuelSites: {
      get: tracked('fuelSites', async function () {
        if (!this.database || !this.GameID || !this.RaceID) {
          return null
        }

        return await loadFuelSites(this.database, { GameID: this.GameID, RaceID: this.RaceID })
      }),
      default: null,
    },
    jumpPoints: {
      get: tracked('jumpPoints', async function () {
        if (!this.database || !this.GameID || !this.RaceID) {
          return []
        }

        return await loadJumpPoints(this.database, { GameID: this.GameID, RaceID: this.RaceID })
      }),
      default: [],
    },
    // The known systems with the danger and control the avoid settings read.
    avoidSystems: {
      get: tracked('avoidSystems', async function () {
        if (!this.database || !this.GameID || !this.RaceID) {
          return []
        }

        return await loadAvoidSystems(this.database, { GameID: this.GameID, RaceID: this.RaceID })
      }),
      default: [],
    },
    // The chosen fleet's ships as the fleet profile reads them, with their resupply priorities, and the runtime record of each (its maintenance clock and supply draw): { ships, runtime (Map of ShipID to the record) }.
    fleetShips: {
      get: tracked('fleetShips', async function () {
        const { database, GameID, RaceID, fleetId } = this

        if (!database || !GameID || !RaceID || !fleetId) {
          return null
        }

        const [rows, priorities] = await Promise.all([loadFleetShips(database, { GameID, RaceID, fleetWhere: `FCT_Fleet.FleetID = ${Number(fleetId)}` }), loadResupplyPriorities(database, { GameID, RaceID, FleetID: fleetId })])
        const projection = await loadShipRuntime(database, { GameID, RaceID, classIds: [...new Set(rows.map((row) => row.ShipClassID))] })
        const ids = new Set(rows.map((row) => row.ShipID))

        return Object.freeze({ ships: Object.freeze(rows.map((row) => Object.freeze({ ...row, ...priorities.get(row.ShipID) }))), runtime: new Map(projection.ships.filter((ship) => ids.has(ship.ShipID)).map((ship) => [ship.ShipID, ship])) })
      }),
      default: null,
    },
  },
}
</script>

<style lang="scss">
.replenishment-sources {
  .replenish-controls {
    gap: 12px;
  }

  .replenish-fleet {
    flex: 1 1 280px;
    max-width: 420px;
  }

  .replenish-amount {
    flex: 0 1 180px;
  }

  td {
    font-variant-numeric: tabular-nums;
  }
}
</style>
