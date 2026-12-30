<template>
  <div class="py-3 px-2">
    <load-state :failed="failed" :error="loadErrors[failedKey]" :loading="loadErrors.context !== null" @retry="retry" />
    <template v-if="loadErrors.context === null && context && context.decoded.shape === 'rules'">
      <div v-if="context.missing.length">Unavailable: {{ context.missing.join(', ') }}. <v-btn small text @click="$asyncComputed.context.update()">Retry</v-btn></div>
      <div class="subtitle-2">Standing orders · {{ context.decoded.standingGate.state }}</div>
      <div>{{ context.decoded.standingGate.reason }} Future survey targets are not stored.</div>
      <div v-for="(row, index) in context.decoded.standing" :key="`s${index}`">{{ row.Priority }}. {{ row.orderLabel || `Order #${row.StandingOrderID}` }}</div>
      <div v-if="!context.decoded.standing.length">No standing orders.</div>
      <div>Geological body search: saved limit {{ quantity(rawLimit, 'km') }}. Effective limit (distance must be less): {{ quantity(limit, 'km') }}. This limit does not apply to survey locations or service routes.</div>
      <div class="subtitle-2 mt-3">Conditional orders · {{ decision.gate }}</div>
      <div>{{ context.decoded.conditionalGate.reason }} An active diversion is not saved.</div>
      <div v-for="(row, index) in context.decoded.conditional" :key="`c${index}`" class="mt-1">
        <strong>{{ row.Priority }}. {{ row.conditionLabel || `Condition #${row.ConditionID}` }} → {{ row.orderLabel || `Order #${row.ConditionalOrderID}` }}</strong>
        <div>{{ row.state }}{{ row.estimated ? ' (estimate)' : '' }} · {{ row.reason }} {{ row.ConditionalOrderID === 5 ? 'Survey order in a conditional slot; it does not refuel.' : '' }}</div>
        <div v-if="row.CreateFWP === 1" class="caption">Creates a waypoint at the fleet if the rule fires.</div>
      </div>
      <div v-if="decision.refuel === 'absent'">No conditional refuelling rule is stored.</div>
      <div v-if="context.decoded.ambiguous">The saved priorities do not establish a scan order.</div>
      <div v-for="({ row, earlier }) in decision.shadows" :key="row.Priority" class="font-weight-medium mt-1">Rule {{ row.Priority }} never runs: rule {{ earlier.Priority }} ({{ earlier.orderLabel }}) tests a wider or equal threshold first. An unsuccessful search still ends the scan.</div>
      <div v-if="decision.action" class="mt-3">
        <div class="subtitle-2">Estimated return if the scan runs</div>
        <div>Rule {{ decision.action.Priority }}: {{ decision.action.orderLabel }}. {{ decision.future ? 'No rule is known to trigger now. The estimate uses the next threshold reached as fuel falls and keeps all other conditions at their saved values.' : 'This is the first condition that is true in the save.' }}</div>
        <template v-if="loadErrors.route === null && route">
          <div v-if="route.status !== 'found'">No return estimate: {{ route.reason }}</div>
          <template v-else>
            <div>{{ route.site.Name || `Site #${route.site.PopulationID || route.site.FleetID}` }}{{ route.site.FleetID === fleetId ? ' (self-service)' : '' }} · {{ route.systems.join(' → ') }} · {{ route.jumps }} jumps <page-link :to="siteLink" name="Service route" /></div>
            <div v-if="route.site.FleetID === fleetId">The fleet selects itself, so this route identifies no external fuel source.</div>
            <div>{{ quantity(route.km, 'km') }} · {{ quantity(route.budget.hours / 24, 'days') }} · {{ quantity(route.budget.totalFuel, 'L') }} total fleet fuel</div>
            <div>{{ route.budget.limiting.name }} limits the return: {{ quantity(route.budget.limiting.required, 'L') }} needed; margin {{ quantity(route.budget.limiting.currentMargin, 'L') }} at saved fuel<span v-if="decision.future">, {{ quantity(route.budget.limiting.margin, 'L') }} at the trigger</span>.</div>
            <div>{{ route.budget.status === 'may-fall-short' ? 'The estimate exceeds this ship’s fuel budget. Review its return threshold and servicing options.' : 'The estimated return is within this ship’s fuel budget.' }}</div>
            <div class="caption text--secondary">The estimate uses saved positions, even for moving endpoints or a future fuel trigger. It assumes straight legs, constant speed and constant fuel burn for each ship. Lagrange jumps can shorten a leg.</div>
          </template>
        </template>
        <div v-else-if="!loadErrors.route">Reading the return route…</div>
      </div>
      <div v-else-if="context.decoded.conditional.length" class="mt-1">No resolved return scenario.</div>
      <div class="subtitle-2 mt-3">Ship limits</div>
      <template v-if="loadErrors.runtime === null && runtime">
        <div v-for="ship in runtime.ships.filter(member)" :key="ship.ShipID" class="mt-1">
          <strong>{{ ship.ShipName }}</strong> · {{ quantity(ship.stocks.fuel.value, 'L') }} fuel · {{ quantity(ship.stocks.maintSupplies.value, 'MSP') }} · maintenance age {{ quantity(ship.maintenance.age.value, 'years') }} · deployed {{ quantity(ship.deployment.age.value, 'months') }} / {{ quantity(ship.deployment.planned.value, 'months') }} planned
          <div v-if="ship.maintenance.clockMode === 'skipped'" data-exempt>{{ exempt }}: {{ ship.maintenance.clockReason }}.<span v-if="overhauled(ship)" data-endless> An overhaul ordered by these rules never ends for this ship, and holds the fleet to almost no speed.</span></div>
          <div v-else-if="ship.class.life.value" data-life>Class maintenance-life estimate: {{ quantity(ship.class.life.value.life, 'years') }} at full supplies and coverage. <span v-if="ship.maintenance.age.value > ship.class.life.value.life">The maintenance clock exceeds that estimate. Review remaining supplies and overhaul options.</span></div>
          <div v-if="ship.deployment.overdue">Deployment exceeds the class plan. Review shore leave and the return policy.</div>
        </div>
      </template>
      <div v-else-if="!context.hulls">Ship limits unavailable.</div>
      <div v-else-if="!loadErrors.runtime">Reading ship limits…</div>
    </template>
    <div v-else-if="loadErrors.context === null && context">The saved order lists do not support survey fallback analysis.</div>
  </div>
</template>

<script>
import LoadState from '../page/LoadState.vue'
import PageLink from '../page/PageLink.vue'
import { linkTo, place } from '../../utilities/deep-links'
import { tracked } from '../../utilities/load-tracking'
import { EXEMPT } from '../../utilities/maintenance-pools'
import { loadShipRuntime } from '../../utilities/ship-runtime'
import { distanceLimit, ordersOverhaul } from '../../utilities/survey-policy'
import { loadSurveyContext, loadSurveyReturn } from '../../utilities/survey-policy-data'

const labels = { context: 'the fleet’s policy inputs', route: 'the servicing sites and return route', runtime: 'the ship limits' }
export default {
  name: 'SurveyPolicy',
  components: { LoadState, PageLink },
  props: {
    database: { type: Object, required: true },
    gameId: { type: Number, required: true },
    raceId: { type: Number, required: true },
    fleetId: { type: Number, required: true },
    policy: { type: Object, required: true },
    queueLength: { type: Number, required: true },
  },
  data: () => ({ exempt: EXEMPT, loadErrors: {} }),
  computed: {
    scope() { return { GameID: this.gameId, RaceID: this.raceId, FleetID: this.fleetId } },
    decision() { return this.context.decision },
    rawLimit() { return this.context.fleet?.MaxStandingOrderDistance },
    limit() { return distanceLimit(this.rawLimit) },
    failedKey() { return Object.keys(labels).find((key) => this.loadErrors[key]) },
    failed() { return labels[this.failedKey] || '' },
    siteLink() {
      const site = this.route.site
      return linkTo.routes({ from: place.fleet(this.fleetId), to: site.FleetID ? place.fleet(site.FleetID) : place.colony(site.PopulationID) })
    },
  },
  asyncComputed: {
    context: { get: tracked('context', async function () { return Object.freeze(await loadSurveyContext(this.database, this.scope, this.policy, this.queueLength)) }), default: null },
    route: { get: tracked('route', async function () { return this.context?.decision?.action ? await loadSurveyReturn(this.database, this.scope, this.context) : null }), default: null },
    runtime: { get: tracked('runtime', async function () { return this.context?.hulls ? await loadShipRuntime(this.database, { ...this.scope, classIds: [...new Set(this.context.hulls.map((s) => s.ShipClassID))] }) : null }), default: null },
  },
  methods: {
    quantity(n, unit) { return Number.isFinite(n) ? `${n.toLocaleString(undefined, { maximumFractionDigits: 2 })} ${unit}` : 'unknown' },
    // The order takes neither a commercial nor a carried ship.
    overhauled(ship) { return ordersOverhaul(this.context.decoded) && ship.class.commercial === false && ship.support.hangared !== true },
    member(ship) { return ship.FleetID === this.fleetId },
    retry() { this.$asyncComputed[this.failedKey].update() },
  },
}
</script>
