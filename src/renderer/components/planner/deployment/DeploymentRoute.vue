<template>
  <v-card is="page-section" section="deployment.route" class="panel" data-summary="Review the legs of the mission, when each one ends and the positions they rest on." elevation="1">
    <div class="panel-head">
      <span>Route legs<provenance-mark status="estimated" label /></span>
      <span class="deployment-route__tools">
        <v-btn-toggle v-if="evaluation.mission.mode !== 'duration'" v-guide-anchor="'deployment.route.order'" :value="order" mandatory dense aria-label="Route by" @change="(value) => $emit('order', value)">
          <v-btn value="jumps" small data-order="jumps">Fewest jumps</v-btn>
          <v-btn value="km" small data-order="km">Shortest</v-btn>
        </v-btn-toggle>
        <v-btn v-if="routeLink" small outlined :to="routeLink" data-mission-link="routes"><v-icon small left>mdi-sign-direction</v-icon>Open in Route Finder</v-btn>
      </span>
    </div>
    <section-guide topic="deployment.route" />
    <v-simple-table v-if="legs.length" v-guide-anchor="'deployment.route.legs'" dense class="deployment-route">
      <thead>
        <tr>
          <th scope="col">System</th>
          <th scope="col">Flight</th>
          <th scope="col" class="text-right">Distance</th>
          <th scope="col" class="text-right">{{ halted ? 'Planned arrival (day)' : 'Arrives (day)' }}</th>
          <th scope="col" class="text-right">{{ evaluation.ships.length > 1 ? 'Fleet fuel' : 'Fuel' }} left (L)</th>
        </tr>
      </thead>
      <tbody v-for="leg in legs" :key="leg.key" :data-leg="leg.stop === null ? leg.phase : 'stop'">
        <tr v-if="leg.stop !== null" class="deployment-route__leg">
          <th scope="row" colspan="3"><v-icon x-small class="mr-1">mdi-map-marker-outline</v-icon>Stop {{ leg.stop + 1 }}: {{ leg.title }}<span class="text--secondary font-weight-regular">, {{ leg.days === null ? 'for an unknown time' : `for ${duration(leg.days)}` }}</span></th>
          <td class="text-right" data-cell="departure"><span class="text--secondary font-weight-regular">leaves </span><mission-figure :result="leg.departure" :digits="1" /><div v-if="leg.planned" class="caption text--secondary font-weight-regular" data-planned>as planned</div></td>
          <td class="text-right" data-cell="fuel"><mission-figure :result="leg.fuel" :bound="leg.mostFuel ? 'most' : null" /></td>
        </tr>
        <tr v-else class="deployment-route__leg">
          <th scope="row" colspan="2">{{ leg.title }}<span class="text--secondary font-weight-regular">, {{ leg.jumps }} {{ leg.jumps === 1 ? 'jump' : 'jumps' }}</span></th>
          <td class="text-right" data-cell="km">{{ distanceRange(leg.kmLow, leg.km) }}<div v-if="leg.savedKm !== null && distance(leg.savedKm) !== distanceRange(leg.kmLow, leg.km)" class="caption text--secondary font-weight-regular" data-saved-km>{{ distance(leg.savedKm) }} on the saved positions</div></td>
          <td class="text-right" data-cell="arrival"><mission-figure :result="leg.arrival" :digits="1" /><div v-if="leg.planned" class="caption text--secondary font-weight-regular" data-planned>as planned</div></td>
          <td class="text-right" data-cell="fuel"><mission-figure :result="leg.fuel" :bound="leg.mostFuel ? 'most' : null" /></td>
        </tr>
        <tr v-for="step in leg.steps" :key="step.key">
          <td>{{ step.system }}<page-link :to="linkTo.map(step.SystemID)" :name="step.system" class="ml-1" /></td>
          <td>{{ step.from }} to {{ step.to }}<div v-if="step.via" class="caption text--secondary">Lagrange jump from {{ step.via }}</div></td>
          <td class="text-right">{{ distanceRange(step.kmLow, step.km) }}</td>
          <td />
          <td />
        </tr>
        <tr v-if="leg.stop === null && !leg.steps.length"><td colspan="5" class="text--secondary">Already there.</td></tr>
      </tbody>
    </v-simple-table>
    <div v-else class="panel-body text--secondary" data-mission="no-legs">{{ emptyText }}</div>
    <div v-if="evaluation.mission.positions || settings || support" class="panel-body pt-3">
      <div v-if="totalText" class="body-2 mb-2" data-mission="distance">{{ totalText }}</div>
      <route-positions v-if="evaluation.mission.positions" v-guide-anchor="'deployment.route.positions'" :positions="evaluation.mission.positions" :state="positionState" data-mission="positions" @retry="$emit('retry')" />
      <div v-if="settings" class="body-2 mt-2" data-mission="settings">{{ settings }}</div>
      <div v-if="support" class="body-2 mt-2" data-mission="support" :data-support="support.state">{{ support.text }}<page-link :to="linkTo.logistics('stations')" :name="support.name" class="ml-1" /></div>
    </div>
  </v-card>
</template>

<script>
import { linkTo } from '../../../utilities/deep-links'
import { haltOf, legRows } from '../../../utilities/deployment-view'
import { isAvailable } from '../../../utilities/provenance'
import SectionGuide from '../../guide/SectionGuide.vue'
import PageLink from '../../page/PageLink.vue'
import PageSection from '../../page/PageSection.vue'
import ProvenanceMark from '../../page/ProvenanceMark.vue'
import RoutePositions from '../../page/RoutePositions.vue'
import planFormat from '../class/plan-format'
import MissionFigure from './MissionFigure.vue'

// The legs of the mission with the flight in each system, the positions they rest on, the settings the route keeps to and the way to the pages that go on from here. `names` is what `legRows` reads places by.
export default {
  name: 'DeploymentRoute',
  components: { MissionFigure, PageLink, PageSection, ProvenanceMark, RoutePositions, SectionGuide },
  mixins: [planFormat],
  props: {
    evaluation: { type: Object, required: true },
    names: { type: Object, required: true },
    order: { type: String, required: true },
    positionState: { type: Object, required: true },
    routeLink: { type: Object, default: null },
    settings: { type: String, default: '' },
    support: { type: Object, default: null },
  },
  data: () => ({ linkTo }),
  computed: {
    legs() {
      return legRows(this.evaluation, this.names)
    },
    halted() {
      return haltOf(this.evaluation) !== null
    },
    // The whole distance beside the one on the saved positions, where a place of the route was moved on.
    totalText() {
      const { km, low, saved } = this.evaluation.mission

      return saved && isAvailable(km) ? `Distance: ${this.distanceRange(low ? low.km : km.value, km.value)}${isAvailable(saved.km) ? `; ${this.distance(saved.km.value)} on the saved positions` : ''}.` : ''
    },
    emptyText() {
      const { mission: { mode, km }, stop } = this.evaluation

      if (mode !== 'duration') return mode === 'none' ? 'No destination is selected.' : 'There are no legs to list.'

      return isAvailable(km) ? `A set duration has no route. At the cruise speed it covers ${this.distance(km.value)}${stop ? ' before the fuel runs out' : ''}.` : 'A set duration has no route.'
    },
  },
  methods: {
    // A distance the waits make uncertain, from its shorter end to its longer one. The longest wait can give either.
    distanceRange(a, b) {
      const ends = [Math.min(a, b), Math.max(a, b)].map((km) => this.distance(km))

      return ends[0] === ends[1] ? ends[0] : ends.join(' to ')
    },
    distance(km) {
      if (!Number.isFinite(km)) return 'Unknown'

      return km >= 1e9 ? `${this.count(km / 1e9, 2)} bn km` : km >= 1e6 ? `${this.count(km / 1e6, 1)} M km` : `${this.count(km)} km`
    },
  },
}
</script>

<style lang="scss">
.deployment-route__tools {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
}

.deployment-route {
  td {
    font-variant-numeric: tabular-nums;
  }

  td.text-right {
    white-space: nowrap;
  }

  .deployment-route__leg > * {
    font-weight: 500;
  }

  th:first-child,
  td:first-child {
    padding-left: 24px !important;
  }

  th:last-child,
  td:last-child {
    padding-right: 24px !important;
  }
}
</style>
