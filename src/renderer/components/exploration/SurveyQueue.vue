<template>
  <div class="survey-queue">
    <load-state :failed="failed" :error="loadErrors.profile || positionState.error" :loading="loading" @retry="retry" />
    <template v-if="plan">
      <div class="px-4 pb-3 body-2">
        <div class="d-flex flex-wrap queue-totals">
          <span class="font-weight-medium">Queue estimate: {{ time(plan.total.value) }}<provenance-mark :result="plan.total" /></span>
          <span>Flight: {{ plan.flight === null && plan.flights ? `${time(plan.knownFlight)} known (${plan.flights}/${plan.legs.length} legs)` : time(plan.flight) }}</span>
          <span>Work: {{ plan.work === null && plan.knownWork ? `${time(plan.knownWork)} known` : time(plan.work) }}</span>
          <span v-if="plan.delay !== 0">Delay: {{ time(plan.delay) }}</span>
          <span>{{ plan.arrived }} in progress · {{ plan.surveys - plan.arrived - plan.uncertain }} awaiting approach</span>
          <span v-if="plan.uncertain">Arrival state unknown: {{ plan.uncertain }}</span>
        </div>
        <div class="mt-1">
          Limiting speed: {{ plan.speed ? `${count(plan.speed)} km/s (${profile.limiting.name})` : 'Unknown' }}<provenance-mark rule="transport.fleetSpeed" />
          · Saved speed: {{ profile.savedSpeed === null ? 'Unknown' : `${count(profile.savedSpeed)} km/s` }}
        </div>
        <div v-if="!plan.speed" class="warning--text">{{ profile.reasons.map((reason) => reason.text).join('; ') || 'No mobile fleet profile.' }}</div>
        <div class="caption text--secondary">Through the last saved survey only. All legs use the limiting speed and current fleet rates. Assumes enough fuel and jump capacity. No diversions, shock waits or nebula limits.</div>
      </div>
      <v-data-table :headers="headers" :items="plan.legs" item-key="order.MoveOrderID" disable-sort disable-pagination hide-default-footer dense>
        <template #[`item.order`]="{ item }">
          <div class="py-2">
            <div class="font-weight-medium">{{ item.order.MoveOrder }} · {{ item.order.Description || `Action #${item.order.MoveActionID}` }}</div>
            <div class="caption text--secondary">{{ item.order.SystemName || 'System unknown' }}{{ item.order.ExitName ? ` → ${item.order.ExitName}` : '' }}{{ item.underway ? ' · Arrived' : '' }}</div>
            <div v-if="item.order.Surveyed" class="caption warning--text">Already surveyed · order still queued</div>
            <div v-if="item.gaps.length" class="caption warning--text">Unknown: {{ item.gaps.join('; ') }}</div>
          </div>
        </template>
        <template #[`item.flight`]="{ item }">
          <div>
            <div>{{ time(item.flight) }}</div>
            <div v-if="item.km !== null" class="caption text--secondary">{{ count(item.km) }} km</div>
            <div v-if="item.order.OrderDelayRemaining > 0" class="caption">Delay: {{ time(item.order.OrderDelayRemaining) }}</div>
          </div>
        </template>
        <template #[`item.work`]="{ item }">
          <div v-if="item.kind">
            <div>{{ time(item.work) }} · {{ item.kind === 'geo' ? 'Geological' : 'Gravitational' }}</div>
            <div class="caption text--secondary">{{ points(item.points) }} pts at {{ points(item.rate.value) }} pts/day<provenance-mark :result="item.rate" /></div>
          </div>
          <span v-else class="text--secondary">—</span>
        </template>
        <template #[`item.target`]="{ item }">
          <details class="py-2 caption">
            <summary>
              From {{ basis(item.start) }} · To {{ basis(item.target) }}
              <span v-if="item.crossing"> · Exit {{ basis(item.crossing) }}</span>
            </summary>
            <div>Departure after save: {{ time(item.departure === null ? null : item.departure - positionRead.clock.gameTime) }}</div>
            <div v-for="point in places(item)" :key="point.label">
              <div>{{ point.label }}: {{ coordinates(point.record.position) }}</div>
              <div v-if="point.record.basis === 'propagated'" class="text--secondary">Saved: {{ coordinates(point.saved.position) }}</div>
              <div v-if="point.record.conditions.includes('eccentric-cadence')" class="text--secondary">Eccentric orbit · estimated half-hour steps</div>
            </div>
          </details>
        </template>
      </v-data-table>
    </template>
  </div>
</template>

<script>
import LoadState from '../page/LoadState.vue'
import ProvenanceMark from '../page/ProvenanceMark.vue'
import countFormat from '../../mixins/count-format'
import routePosition from '../../mixins/route-position'
import { fleetProfile, loadFleetShips } from '../../utilities/fleet-profile'
import { tracked } from '../../utilities/load-tracking'
import { ageText } from '../../utilities/route-position'
import { surveyOrbitEndpoints, surveyQueue, surveySteps } from '../../utilities/survey-queue'

export default {
  name: 'SurveyQueue',
  components: { LoadState, ProvenanceMark },
  mixins: [countFormat, routePosition],
  props: { fleet: { type: Object, required: true } },
  data: () => ({
    loadErrors: {},
    headers: [
      { text: 'Saved order', value: 'order' },
      { text: 'Flight', value: 'flight', align: 'end' },
      { text: 'Remaining work', value: 'work', align: 'end' },
      { text: 'Position basis and saved age', value: 'target' },
    ],
  }),
  computed: {
    steps() {
      return surveySteps(this.fleet.orders)
    },
    orbitEndpoints() {
      return surveyOrbitEndpoints(this.steps)
    },
    loading() {
      return this.loadErrors.profile === undefined || this.positionState.loading
    },
    failed() {
      return this.loadErrors.profile ? 'the fleet speed' : this.positionState.failed
    },
    plan() {
      return this.failed || this.loading || !this.profile || !this.positionRead ? null : surveyQueue({ fleet: this.fleet, profile: this.profile, facts: this.positionRead, steps: this.steps })
    },
  },
  asyncComputed: {
    profile: {
      get: tracked('profile', async function () {
        const ships = await loadFleetShips(this.database, { GameID: this.GameID, RaceID: this.RaceID, fleetWhere: `FCT_Fleet.FleetID = ${this.fleet.FleetID}` })

        return Object.freeze(fleetProfile(ships))
      }),
      default: null,
    },
  },
  methods: {
    retry() {
      if (this.loadErrors.profile) { this.$asyncComputed.profile.update() }
      if (this.positionState.failed) { this.retryPosition() }
    },
    time(seconds) {
      return seconds === null ? 'Unknown' : seconds > 0 && seconds < 1 ? '<1 s' : this.span(seconds)
    },
    points(value) {
      return value === null ? 'Unknown' : value > 0 && value < 0.01 ? '<0.01' : this.count(value, 2)
    },
    basis({ saved, record }) {
      const age = !saved.position ? 'unread' : saved.clock === 'none' && saved.moves === false ? 'fixed' : saved.age === null ? 'age unknown' : ageText(saved.age)

      return `${record.basis} (${age})`
    },
    places({ start, target, crossing }) {
      const points = [{ label: 'From', ...start }, { label: 'To', ...target }]
      if (crossing) { points.push({ label: 'Exit', ...crossing }) }

      return points
    },
    coordinates(position) {
      return position ? `${this.count(position.Xcor)}, ${this.count(position.Ycor)} km` : 'Unknown'
    },
  },
}
</script>

<style lang="scss" scoped>
.queue-totals {
  gap: 4px 20px;
}

summary {
  cursor: pointer;
}
</style>
