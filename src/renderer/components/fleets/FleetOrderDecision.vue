<template>
  <section class="my-3" data-order-decision data-summary="Read the fleet's saved standing orders and trace its conditional rules in priority order." tabindex="-1" aria-label="Saved order policy">
    <h3 class="subtitle-2">Saved order policy</h3>
    <div v-for="key in pendingInputs" :key="key" class="caption text--secondary">{{ labels[key] }}: <template v-if="loadErrors[key]">unavailable. {{ loadErrors[key] }} <v-btn x-small text color="primary" @click="$asyncComputed[key].update()">Retry</v-btn></template><template v-else>reading…</template></div>
    <template v-if="model">
      <p v-if="model.shape === 'unavailable'" class="caption">The fleet or its order lists are unavailable. The order sequence is unknown.</p>
      <template v-else>
        <p class="caption text--secondary mb-2">Saved fleet flags: <span v-for="(flag, i) in model.flags" :key="flag.name">{{ i ? ' · ' : '' }}{{ flag.name }} {{ raw(flag.value) }}</span><provenance-mark status="confirmed" /></p>
        <template v-if="model.shape === 'legacy'">
          <p class="caption">This save stores orders in slots. The order in which the game checks them is unknown.</p>
          <div v-for="slot in model.slots" :key="`${slot.conditional}-${slot.index}`" class="caption">{{ slot.conditional ? 'Conditional' : 'Standing' }} slot {{ slot.index }}: <template v-if="slot.conditional">{{ nameId(slot.conditionLabel, slot.conditionId) }} → </template>{{ nameId(slot.orderLabel, slot.orderId) }}<provenance-mark status="confirmed" /><span v-if="slot.hub"> · Removed refuelling-hub order</span></div>
        </template>
        <template v-else>
          <h4 class="body-2 font-weight-medium">Conditional orders</h4>
          <div class="caption">Scan based on saved data: {{ model.conditionalGate.state }}. {{ model.conditionalGate.reason }} An active diversion blocks the scan, but the save does not record whether one is in progress.</div>
          <div v-if="!model.conditional.length" class="caption text--secondary">No conditional rules stored.</div>
          <template v-else>
            <div v-if="model.ambiguous" class="caption warning--text">Missing or duplicate priorities prevent a decision path.</div>
            <div v-else-if="model.unresolved" class="caption">Priority {{ raw(model.unresolved.Priority) }} is the first rule whose outcome is unknown.</div>
            <div v-else-if="!model.firstTrue && model.conditionalGate.state === 'open'" class="caption">No rule triggers on stored values.</div>
            <v-simple-table dense>
              <thead><tr><th>Priority</th><th>Condition → action</th><th>Stored evidence</th><th>Decision path</th></tr></thead>
              <tbody>
                <tr v-for="(row, i) in model.conditional" :key="i" :data-order-priority="row.Priority" :data-order-state="row.state" :data-order-path="row.path">
                  <td>{{ raw(row.Priority) }}<provenance-mark status="confirmed" /></td>
                  <td>{{ nameId(row.conditionLabel, row.ConditionID) }} → {{ nameId(row.orderLabel, row.ConditionalOrderID) }}<provenance-mark status="confirmed" /><div class="caption text--secondary">{{ actionFlags(row.action) }} · CreateFWP {{ raw(row.CreateFWP) }}{{ row.CreateFWP === 1 ? ' (sets a waypoint at the fleet’s position)' : '' }}</div></td>
                  <td><strong>{{ row.estimated ? 'Estimated ' : '' }}{{ row.state }}</strong><provenance-mark :status="row.state === 'unknown' || row.state === 'unsupported' ? 'unavailable' : row.estimated ? 'estimated' : 'confirmed'" /><div class="caption">{{ row.reason }}</div></td>
                  <td>{{ pathWords[row.path] }}<div v-if="row.ConditionalOrderID >= 35 && row.ConditionalOrderID <= 39" class="caption">Immediate action; no diversion route.</div></td>
                </tr>
              </tbody>
            </v-simple-table>
            <div class="caption text--secondary">Each row is an alternative. The first true condition ends the scan even if its action finds no route.</div>
          </template>
          <h4 class="body-2 font-weight-medium mt-3">Standing orders</h4>
          <div class="caption">Scan based on saved data: {{ model.standingGate.state }}. {{ model.standingGate.reason }} With an empty move queue, the game tries standing orders in priority order until one assigns work or leaves a route.</div>
          <div v-if="!model.standing.length" class="caption text--secondary">No standing orders stored.</div>
          <div v-for="(row, i) in model.standing" :key="i" class="caption">Priority {{ raw(row.Priority) }}: {{ nameId(row.orderLabel, row.StandingOrderID) }}<provenance-mark status="confirmed" /> · {{ actionFlags(row.action) }}<span v-if="!row.supported"> · Unsupported entry</span></div>
          <p class="caption text--secondary mt-2 mb-1">The game checks conditional orders before movement each increment. It checks standing orders only on increments longer than one minute. The published change notes give that time limit for both scans.</p>
          <div class="caption"><router-link :to="route">Inspect route constraints</router-link> · <router-link :to="service">Inspect replenishment sources and exclusions</router-link></div>
          <div class="caption mt-1">In the game, open the fleet, compare its move queue with these priorities, and check the destination and available services before assigning an order.</div>
        </template>
      </template>
    </template>
  </section>
</template>

<script>
import ProvenanceMark from '../page/ProvenanceMark.vue'
import { linkTo, place } from '../../utilities/deep-links'
import { decodeOrderPolicy, loadOrderContacts, loadOrderPolicy, loadOrderShips, loadOrderYards } from '../../utilities/order-explainer'
import { fleetProfile, loadFleetShips } from '../../utilities/fleet-profile'
import { loadFormulaVersion } from '../../utilities/capabilities'
import { tracked } from '../../utilities/load-tracking'

const INPUT_LABELS = { orderPolicy: 'Saved order lists', orderShips: 'Ship inputs', orderContacts: 'Contact standing', orderYards: 'Shipyard tasks', orderProfile: 'Fleet speed profile' }
const PATH_WORDS = { open: '', closed: 'Scan blocked', unknown: 'Fleet gate unresolved', ambiguous: 'Order unresolved', false: 'Condition false', unresolved: 'Unresolved', 'not-reached': 'Not reached: an earlier condition is true', 'if-earlier-false': 'Ends the scan if earlier unresolved rules are false', 'ends-scan': 'First true; ends the scan' }
const input = (key, read) => ({
  default: null,
  get: tracked(key, async function () {
    const { database, gameId: GameID, raceId: RaceID, fleetId: FleetID } = this
    if (!database || !GameID || !RaceID || !FleetID || !this.neededInputs.includes(key)) { return null }
    return await read(database, { GameID, RaceID, FleetID })
  }),
})

export default {
  name: 'FleetOrderDecision',
  components: { ProvenanceMark },
  props: {
    database: { type: Object, required: true },
    gameId: { type: Number, required: true },
    raceId: { type: Number, required: true },
    fleetId: { type: Number, required: true },
    queueLength: { type: Number, default: null },
    profile: { type: Object, default: null },
    routeLink: { type: Object, default: null },
  },
  data() { return { loadErrors: {}, labels: INPUT_LABELS, pathWords: PATH_WORDS, service: linkTo.logistics('replenish') } },
  computed: {
    route() { return this.routeLink || linkTo.routes({ from: place.fleet(this.fleetId), fleet: this.fleetId }) },
    neededInputs() {
      const keys = ['orderPolicy']
      if (this.orderPolicy && this.orderPolicy.shape === 'rules') {
        keys.push('orderShips', 'orderYards')
        const rows = this.orderPolicy.conditionals.get(this.fleetId) || []
        if (rows.some((row) => row.ConditionID === 9)) { keys.push('orderContacts') }
        if (!this.profile && rows.some((row) => row.ConditionID === 6)) { keys.push('orderProfile') }
      }
      return keys
    },
    pendingInputs() { return this.neededInputs.filter((key) => this.loadErrors[key] !== null) },
    model() {
      const ready = (key) => this.loadErrors[key] === null ? this[key] : null
      const policy = ready('orderPolicy')
      return policy && decodeOrderPolicy(policy, this.fleetId, { ships: ready('orderShips'), contacts: ready('orderContacts'), yards: ready('orderYards'), profile: this.profile || ready('orderProfile'), queueLength: this.queueLength })
    },
  },
  asyncComputed: {
    orderPolicy: {
      default: null,
      get: tracked('orderPolicy', async function () {
        const { database, gameId: GameID, raceId: RaceID, fleetId: FleetID } = this
        return await loadOrderPolicy(database, { GameID, RaceID, FleetID })
      }),
    },
    orderShips: input('orderShips', loadOrderShips),
    orderContacts: input('orderContacts', loadOrderContacts),
    orderYards: input('orderYards', loadOrderYards),
    orderProfile: input('orderProfile', async (database, { GameID, RaceID, FleetID }) => {
      const [ships, version] = await Promise.all([loadFleetShips(database, { GameID, RaceID, fleetWhere: `FCT_Fleet.FleetID = ${Number(FleetID)}` }), loadFormulaVersion(database)])
      return fleetProfile(ships, null, { version })
    }),
  },
  methods: {
    raw(value) { return value == null ? 'unknown' : String(value) },
    nameId(name, id) { return `${name == null ? 'Unlabelled' : name} (${this.raw(id)})` },
    actionFlags(action) { return ['Standing', 'Conditional', 'NPROnly'].map((name) => `${name} ${this.raw(action && action[name])}`).join(' · ') },
  },
}
</script>
