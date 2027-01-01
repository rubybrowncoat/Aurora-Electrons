<template>
  <v-card is="page-section" section="deployment.stops" class="panel" data-summary="Set where the mission stops, what is ordered there and how long it stays, and see what each stop gives." elevation="1">
    <div class="panel-head">
      <span>Stops<provenance-mark status="estimated" label /></span>
      <stop-adder :groups="groups" :disabled="full" outlined @need="(group) => $emit('need', group)" @pick="add" />
    </div>
    <section-guide topic="deployment.stops" />
    <ol v-guide-anchor="'deployment.stops.list'" class="deployment-stops">
      <template v-for="item in items">
        <li v-if="item.destination" :key="item.key" class="deployment-stops__destination body-2" data-stop="destination">
          <v-icon small class="mr-2">mdi-flag-checkered</v-icon>
          <span><strong>{{ destination.name }}</strong><span class="text--secondary">, the destination.</span></span>
          <span v-for="gift in destinationGifts" :key="gift.key" class="text--secondary" :data-gift="gift.key" :data-state="gift.state">{{ gift.text }}</span>
          <v-btn v-if="!staysThere" small text :disabled="full" data-stop-action="stay" @click="add(destination)"><v-icon small left>mdi-plus</v-icon>Stop here</v-btn>
        </li>
        <li v-else :key="item.key" class="deployment-stops__stop" :data-stop="item.index" :data-phase="item.stop.phase">
          <div class="deployment-stops__controls">
            <span class="deployment-stops__number" aria-hidden="true">{{ item.index + 1 }}</span>
            <place-field :label="`Stop ${item.index + 1}`" :item="places[item.index]" :groups="groups" :clearable="false" class="deployment-stops__place" @need="(group) => $emit('need', group)" @pick="(place) => pick(item.index, place)" />
            <v-btn-toggle :value="item.stop.orders" multiple dense :aria-label="`Orders at stop ${item.index + 1}`" @change="(orders) => patch(item.index, { orders: sorted(orders, item.stop.orders) })">
              <v-btn v-for="order in orders" :key="order.key" :value="order.key" small :data-order="order.key">{{ order.text }}</v-btn>
            </v-btn-toggle>
            <v-btn v-if="canReorderOverhaul(item.stop.orders)" small outlined data-stop-action="order-sequence" @click="toggleOrderSequence(item.index)">{{ overhaulFirst(item.stop.orders) ? 'Overhaul first' : 'Overhaul after' }}</v-btn>
            <v-checkbox :input-value="Boolean(item.stop.rest)" label="Rest the crews" dense hide-details class="deployment-stops__rest" data-stop-rest @change="(rest) => patch(item.index, { rest: Boolean(rest) })" />
            <div class="deployment-stops__stay" data-stay>
              <template v-if="asks(item)">
                <mission-number :value="item.stop.days" :name="`Stay at stop ${item.index + 1} in days, as stated`" label="Stated stay" suffix="days" :min="0" above :max="36500" @change="(days) => patch(item.index, { days })" />
                <span class="caption text--secondary">{{ stayHint(item) }}</span>
              </template>
              <template v-else>
                <span class="body-2">{{ item.row && item.row.seconds !== null ? `Stays about ${stay(item.row.seconds / 86400)}, ${reasonOf(item)}.` : `Stays ${reasonOf(item)}.` }}</span>
                <v-btn x-small text data-stop-action="state-days" @click="stating = item.index">State the days</v-btn>
              </template>
            </div>
            <span class="deployment-stops__actions">
              <v-btn icon small :disabled="!canMove(stops, item.index, -1)" :aria-label="`Move stop ${item.index + 1} earlier`" data-stop-action="up" @click="move(item.index, -1)"><v-icon small>mdi-arrow-up</v-icon></v-btn>
              <v-btn icon small :disabled="!canMove(stops, item.index, 1)" :aria-label="`Move stop ${item.index + 1} later`" data-stop-action="down" @click="move(item.index, 1)"><v-icon small>mdi-arrow-down</v-icon></v-btn>
              <v-btn icon small :aria-label="`Remove stop ${item.index + 1}`" data-stop-action="remove" @click="remove(item.index)"><v-icon small>mdi-close</v-icon></v-btn>
            </span>
          </div>
          <div v-if="item.row" class="deployment-stops__result">
            <div v-for="reason in item.row.reasons" :key="reason" class="body-2 deployment-stops__reason" data-stop-reason><v-icon small color="warning" class="mr-1">{{ item.row.reached === false ? 'mdi-alert-outline' : 'mdi-help-circle-outline' }}</v-icon>{{ reason }}</div>
            <v-simple-table v-if="item.row.stocks.length" dense class="deployment-stops__table">
              <thead>
                <tr>
                  <th scope="col">{{ single ? 'Ship' : 'Fleet' }}</th>
                  <th scope="col" class="text-right" data-cell="arrives">Arrives, day <mission-figure :result="item.row.arrival" :digits="1" /><div v-if="item.row.planned.arrival" class="caption">as planned</div></th>
                  <th v-if="item.row.orders.length" scope="col" class="text-right">Taken aboard</th>
                  <th scope="col" class="text-right" data-cell="leaves">Leaves, day <mission-figure :result="item.row.departure" :digits="1" /><div v-if="item.row.planned.departure" class="caption">as planned</div></th>
                  <th v-if="item.row.orders.length" scope="col" class="text-right">Left at the place</th>
                </tr>
              </thead>
              <tbody>
                <tr v-for="stock in item.row.stocks" :key="stock.key" :data-stock="stock.key">
                  <th scope="row">{{ stock.label }}</th>
                  <td class="text-right" data-cell="before"><mission-figure :result="stock.before" :digits="stock.digits" :bound="stock.most.before ? 'most' : null" /></td>
                  <td v-if="item.row.orders.length" class="text-right" data-cell="taken"><mission-figure v-if="stock.taken" :result="stock.taken" :digits="stock.digits" :bound="stock.most.taken ? 'most' : null" /></td>
                  <td class="text-right" data-cell="after"><mission-figure :result="stock.after" :digits="stock.digits" :bound="stock.most.after ? 'most' : null" /></td>
                  <td v-if="item.row.orders.length" class="text-right" data-cell="left"><template v-if="stock.left"><template v-if="stock.left.value !== null">{{ stock.least ? 'at least ' : '' }}{{ padded(stock.left.value, stock.digits) }}</template><span v-else class="text--secondary" data-unknown>Unknown</span></template></td>
                </tr>
              </tbody>
            </v-simple-table>
            <ul class="deployment-stops__notes body-2">
              <li v-if="item.row.parts.length" data-stop-time>{{ timeText(item.row) }}</li>
              <li v-for="note in item.row.orders" :key="note.key" :data-order-result="note.key" :data-state="note.state"><v-icon x-small :color="colors[note.state]" class="mr-1">{{ icons[note.state] }}</v-icon>{{ note.text }}</li>
              <li v-for="gift in item.row.gifts" :key="gift.key" :data-gift="gift.key" :data-state="gift.state" class="text--secondary"><v-icon x-small class="mr-1">{{ icons[gift.state] }}</v-icon>{{ gift.text }}</li>
              <li v-if="item.row.brief" class="text--secondary" data-stop-brief>The stay may end before a construction cycle, and only a cycle brings shore leave and maintenance.</li>
              <li v-if="item.row.cycles" class="text--secondary" data-cycle-note>{{ item.row.cycles }}</li>
              <li v-if="item.row.limits.length" data-stop-lasts>{{ limitText(item.row.limits) }}</li>
            </ul>
          </div>
        </li>
      </template>
    </ol>
  </v-card>
</template>

<script>
import { ORDERS, canMove, isOpenStay, placeGifts, stopRows, withMoved, withStop } from '../../../utilities/deployment-stop-view'
import { BUDGET_WORDS, nameList } from '../../../utilities/deployment-view'
import SectionGuide from '../../guide/SectionGuide.vue'
import PageSection from '../../page/PageSection.vue'
import ProvenanceMark from '../../page/ProvenanceMark.vue'
import planFormat from '../class/plan-format'
import MissionFigure from './MissionFigure.vue'
import MissionNumber from './mission-number'
import PlaceField from './PlaceField.vue'
import StopAdder from './StopAdder.vue'

const PART_WORDS = Object.freeze({ transfer: 'transfer', waiting: 'waiting', recovery: 'recovery' })
const LIMIT_WORDS = Object.freeze({ fuel: 'fuel runs out', supplies: 'supplies run out', deployment: 'the deployment limit is reached' })
const ICONS = Object.freeze({ given: 'mdi-check-circle-outline', open: 'mdi-help-circle-outline', short: 'mdi-alert-outline', blocked: 'mdi-minus-circle-outline', unknown: 'mdi-help-circle-outline' })
const COLORS = Object.freeze({ given: 'success', open: 'warning', short: 'warning', blocked: 'warning', unknown: 'warning' })

// The stops of the mission in the order they are flown, with the destination between those on the way out and those after it. `stops` are { place, phase, orders, days, rest }, `places` the place of each and `destination` that of the mission. Every change is emitted as the whole new list (`change`), and a picked place as `keep`. `evaluation` is null while the figures are worked out.
export default {
  name: 'DeploymentStops',
  components: { MissionFigure, MissionNumber, PageSection, PlaceField, ProvenanceMark, SectionGuide, StopAdder },
  mixins: [planFormat],
  props: {
    stops: { type: Array, required: true },
    places: { type: Array, required: true },
    destination: { type: Object, required: true },
    groups: { type: Array, required: true },
    max: { type: Number, required: true },
    evaluation: { type: Object, default: null },
  },
  // `stating` is the stop whose days the player asked to state.
  data: () => ({ orders: ORDERS, icons: ICONS, colors: COLORS, stating: null, focus: null }),
  computed: {
    full() {
      return this.stops.length >= this.max
    },
    single() {
      return Boolean(this.evaluation) && this.evaluation.ships.length === 1
    },
    rows() {
      return this.evaluation ? stopRows(this.evaluation) : []
    },
    items() {
      const list = this.stops.map((stop, index) => ({ key: index, stop, index, row: this.rows[index] || null }))

      return [...list.filter(({ stop }) => stop.phase === 'out'), { key: 'destination', destination: true }, ...list.filter(({ stop }) => stop.phase === 'back')]
    },
    staysThere() {
      return this.stops.some(({ place, phase }) => phase === 'back' && place === this.destination.key)
    },
    destinationGifts() {
      const mission = this.evaluation && this.evaluation.mission

      return mission ? placeGifts({ leave: mission.destinationLeave, upkeep: mission.destinationUpkeep }) : []
    },
  },
  updated() {
    if (!this.focus) return
    const { index, action } = this.focus
    const find = (name) => this.$el.querySelector(`[data-stop="${index}"] [data-stop-action="${name}"]:not([disabled])`)
    const button = find(action) || find(action === 'up' ? 'down' : 'up')

    this.focus = null
    if (button) button.focus()
  },
  methods: {
    canMove,
    change(stops) {
      this.stating = null
      this.$emit('change', stops)
    },
    patch(index, given) {
      this.$emit('change', this.stops.map((stop, at) => (at === index ? { ...stop, ...given } : stop)))
    },
    add(place) {
      this.$emit('keep', place)
      this.change(withStop(this.stops, place.key, this.destination.key))
    },
    pick(index, place) {
      this.$emit('keep', place)
      this.patch(index, { place: place.key })
    },
    move(index, step) {
      const next = withMoved(this.stops, index, step)
      const crossed = next[index].phase !== this.stops[index].phase

      this.focus = { index: crossed ? index : index + step, action: step < 0 ? 'up' : 'down' }
      this.change(next)
    },
    remove(index) {
      this.change(this.stops.filter((_stop, at) => at !== index))
    },
    canReorderOverhaul(orders) {
      return orders.includes('overhaul') && (orders.includes('refuel') || orders.includes('resupply'))
    },
    overhaulFirst(orders) {
      return this.canReorderOverhaul(orders) && orders.indexOf('overhaul') < Math.min(...orders.filter((key) => key !== 'overhaul').map((key) => orders.indexOf(key)))
    },
    toggleOrderSequence(index) {
      const current = this.stops[index].orders
      const transfers = ['refuel', 'resupply'].filter((key) => current.includes(key))

      this.patch(index, { orders: this.overhaulFirst(current) ? [...transfers, 'overhaul'] : ['overhaul', ...transfers] })
    },
    // Preserve whether overhaul runs before or after transfers when toggling individual order buttons.
    sorted(orders, previous = []) {
      const transfers = ['refuel', 'resupply'].filter((key) => orders.includes(key))

      if (!orders.includes('overhaul')) return transfers

      return this.overhaulFirst(previous) && transfers.length ? ['overhaul', ...transfers] : [...transfers, 'overhaul']
    },
    // Whether only the player can tell the length of the stay.
    asks({ stop, index, row }) {
      return stop.days !== null || isOpenStay(stop) || this.stating === index || Boolean(row && row.needsDays)
    },
    stayHint({ stop, row }) {
      const needs = row && row.needsDays
      const least = needs ? needs.atLeast : null

      if (least && needs.kind === 'overhaul') return `The stop needs at least ${this.stay(least)} for the overhaul to finish.`
      if (least) return `The transfer takes at least ${this.stay(least)}. How much longer is not known.`

      return isOpenStay(stop) ? 'Nothing is ordered, so state how long the fleet stays.' : 'The days are stated for the plan.'
    },
    // What the length of a stay without stated days follows.
    reasonOf({ stop: { orders, rest } }) {
      return rest ? (orders.length ? 'until the orders are done and the crews are rested' : 'until the crews are rested') : 'as long as the orders take'
    },
    stay(days) {
      return this.duration(days)
    },
    timeText({ parts, reached, planned }) {
      return `${reached === false || planned.departure ? 'Planned time' : 'Time'}: ${parts.map(({ key, days, bound }) => `${PART_WORDS[key]} ${bound ? `at ${bound} ` : ''}${this.duration(days)}`).join(', ')}.`
    },
    limitText(limits) {
      return `Without another stop: ${limits.map(({ key, ship, lasts, unknown, most }) => (ship ? `${LIMIT_WORDS[key]} on day ${this.count(lasts.value, 1)}${most ? ' at the latest' : ''} (${ship.name}${unknown.length ? `, ${nameList(unknown, 1)} unknown` : ''})` : `${BUDGET_WORDS[key].short.toLowerCase()} unknown`)).join('; ')}.`
    },
  },
}
</script>

<style lang="scss">
.deployment-stops {
  margin: 0;
  padding: 0 !important;
  list-style: none;

  > li {
    padding: 10px 24px;
    border-top: 1px solid var(--ae-border);
  }

  > li:first-child {
    border-top: 0;
  }

  .deployment-stops__destination {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 4px 12px;
  }

  .deployment-stops__controls {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 8px 12px;
  }

  .deployment-stops__number {
    flex: none;
    width: calc(22px * var(--ae-font-scale));
    border: 1px solid currentColor;
    border-radius: 11px;
    font-size: calc(12px * var(--ae-font-scale));
    line-height: calc(20px * var(--ae-font-scale));
    text-align: center;
  }

  .deployment-stops__place {
    flex: 0 1 280px;
  }

  .v-btn-toggle .v-btn {
    height: 40px !important;
  }

  .deployment-stops__rest {
    margin: 0;
    padding: 0;
  }

  .deployment-stops__stay {
    display: flex;
    flex: 1 1 260px;
    flex-wrap: wrap;
    align-items: center;
    gap: 4px 8px;

    > .plan-number {
      flex: 0 0 150px;
    }
  }

  .deployment-stops__actions {
    flex: none;
    margin-left: auto;
  }

  .deployment-stops__result {
    display: flex;
    flex-wrap: wrap;
    align-items: flex-start;
    gap: 8px 32px;
    padding: 8px 0 0 34px;
  }

  .deployment-stops__reason {
    flex: 1 1 100%;
  }

  .deployment-stops__table {
    flex: 1 1 560px;
    min-width: 0;

    tbody th {
      font-weight: 400;
    }

    td {
      font-variant-numeric: tabular-nums;
    }

    th,
    td {
      padding: 0 8px !important;
    }

    th:first-child {
      padding-left: 0 !important;
    }
  }

  .deployment-stops__notes {
    flex: 1 1 320px;
    margin: 0;
    padding: 0 !important;
    list-style: none;
  }
}
</style>
