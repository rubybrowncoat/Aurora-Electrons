<template>
  <v-card is="page-section" section="deployment.ships" class="panel" data-summary="List each ship's stocks, clocks and deployment now and at the end of the mission." elevation="1">
    <div class="panel-head">
      <span>Ships<provenance-mark status="estimated" label /></span>
      <span class="deployment-ships__tools">
        <v-btn-toggle v-model="view" v-guide-anchor="'deployment.ships.view'" mandatory dense aria-label="Figures of the ships">
          <v-btn value="stocks" small data-ships-view="stocks">Fuel and supplies</v-btn>
          <v-btn value="clocks" small data-ships-view="clocks">Clocks and deployment</v-btn>
        </v-btn-toggle>
        <v-text-field v-if="searchable" :value="search" label="Search" prepend-inner-icon="mdi-magnify" dense outlined hide-details clearable class="deployment-ships__search" @input="(text) => (search = text || '')" />
      </span>
    </div>
    <section-guide topic="deployment.ships" />
    <template v-if="open">
      <v-data-table :key="linked" v-guide-anchor="'deployment.ships.table'" :headers="headers" :items="rows" item-key="id" :search="searchable ? search : ''" :custom-filter="matches" :custom-sort="sorted" :sort-by.sync="table.sortBy" :sort-desc.sync="table.sortDesc" :items-per-page.sync="table.itemsPerPage" :footer-props="{ itemsPerPageOptions: pageSizes }" :hide-default-footer="!searchable" dense class="deployment-ships" :class="{ 'deployment-ships--clocks': view === 'clocks' }" :data-ships="view">
        <template #item="{ item: { id, name, ship, first, limits, crossingMost, crossingPlanned } }">
          <tr :data-ship="id" :data-role="ship.role" :data-linked="id === linked ? '' : null" :class="{ 'deployment-ships__linked': id === linked }">
            <td>
              <div class="text-no-wrap">{{ name }}<page-link v-if="classLink(ship)" :to="classLink(ship)" :name="planName || shipClassLabel(ship.className, ship.ShipClassID)" class="ml-1" /><page-link v-if="subject.type === 'fleet'" :to="linkTo.weaponReadiness({ fleet: subject.id, ship: id })" :name="name" data-ship-readiness /></div>
              <div v-if="ship.className !== name" class="caption text--secondary text-no-wrap">{{ shipClassLabel(ship.className, ship.ShipClassID) }}</div>
              <div v-if="id === linked || ship.role !== 'independent' || ship.clock.mode === 'reset' || subject.type === 'plan'" class="deployment-ships__chips">
                <v-chip v-if="subject.type === 'plan'" x-small label outlined data-chip="proposed">Proposed class</v-chip>
                <v-chip v-if="id === linked" x-small label outlined color="primary">From the link</v-chip>
                <v-chip v-if="ship.role !== 'independent'" x-small label outlined data-chip="role">{{ ship.roleText }}</v-chip>
                <v-chip v-if="ship.clock.mode === 'reset'" x-small label outlined data-chip="no-clock">No clock</v-chip>
              </div>
            </td>
            <td data-cell="first">
              <template v-if="first.key"><span class="text-no-wrap">{{ budgetWords[first.key].short }}, {{ first.most ? 'at most ' : '' }}{{ count(first.days, 1) }} d</span><span v-if="first.planned" class="d-block caption text--secondary" data-planned>As planned</span></template>
              <span v-else-if="!first.unknown.length" class="text--secondary">{{ first.level ? 'Keeps its fuel' : 'Not limited' }}</span>
              <span v-if="first.unknown.length" class="text--secondary" :class="{ 'd-block caption': first.key }">{{ first.key ? `${sentence(first.unknown.join(', '))} unknown` : 'Unknown' }}</span>
              <span v-if="limits.length" class="d-block caption warning--text" data-limiting>Limits the {{ rows.length > 1 ? 'fleet' : 'mission' }}: {{ limits.map((key) => budgetWords[key].short.toLowerCase()).join(', ') }}</span>
            </td>
            <template v-if="view === 'stocks'">
              <td class="text-right" data-cell="burn"><mission-figure :result="ship.fuel.burn" :words="ship.budgets.fuel.state === 'unlimited' ? 'None' : ''" /></td>
              <td class="text-right" data-cell="fuel-now"><mission-figure :result="ship.fuel.now" /></td>
              <td v-if="returns" class="text-right" data-cell="fuel-there"><mission-figure :result="ship.fuel.destination" /></td>
              <td v-if="takes.refuel" class="text-right" data-cell="fuel-received"><mission-figure :result="ship.fuel.received" /></td>
              <td class="text-right" data-cell="fuel-end"><mission-figure :result="ship.fuel.end" /></td>
              <td class="text-right" data-cell="full-end"><mission-figure :result="ship.fuel.full.end" /></td>
              <td class="text-right" data-cell="supplies-now"><mission-figure :result="ship.supplies.now" :digits="1" /></td>
              <td class="text-right" data-cell="supplies-use"><mission-figure :result="ship.supplies.use" :digits="1" /></td>
              <td v-if="takes.resupply" class="text-right" data-cell="supplies-received"><mission-figure :result="ship.supplies.received" :digits="1" /></td>
              <td class="text-right" data-cell="supplies-end"><mission-figure :result="ship.supplies.end" :digits="1" /></td>
            </template>
            <template v-else>
              <td class="text-right" data-cell="clock"><now-end :now="ship.clock.now" :end="ship.clock.end" :digits="2" /></td>
              <td class="text-right" data-cell="life"><mission-figure :result="ship.clock.life" :digits="2" :words="isExempt(ship) ? 'Not tested' : ship.budgets.classLife.state === 'unlimited' ? 'None' : ''" /><div v-if="known(ship.clock.lifeShare)" class="caption text--secondary">{{ count(ship.clock.lifeShare.value * 100) }}% at the end</div></td>
              <td class="text-right" data-cell="rate"><now-end :now="ship.failure.rateNow" :end="ship.failure.rateEnd" :digits="1" :words="ship.failure.state === 'untested' ? 'Not tested' : ''" /><div v-if="peaks(ship)" class="caption text--secondary text-no-wrap" data-peak>Worst {{ count(ship.failure.rateWorst.value, 1) }} on day {{ count(ship.failure.worstDay, 1) }}</div></td>
              <td class="text-right" data-cell="chance"><now-end :now="ship.failure.chanceNow" :end="ship.failure.chanceEnd" :digits="2" :words="ship.failure.state === 'untested' ? 'Not tested' : ''" /></td>
              <td class="text-right" data-cell="months"><now-end :now="ship.deployment.now" :end="ship.deployment.end" :digits="1" :words="ship.budgets.deployment.state === 'unlimited' ? 'Not limited' : ''" /><div v-if="ship.budgets.deployment.state !== 'unlimited' && known(ship.deployment.planned)" class="caption text--secondary">of {{ count(ship.deployment.planned.value, 1) }} planned</div></td>
              <td class="text-right" data-cell="share"><now-end :now="ship.deployment.shareNow" :end="ship.deployment.shareEnd" :scale="100" :digits="1" :words="ship.budgets.deployment.state === 'unlimited' ? 'Not limited' : ''" /></td>
              <td class="text-right" data-cell="crossing"><mission-figure :result="ship.deployment.crossing" :digits="1" :bound="crossingMost ? 'most' : null" :words="ship.budgets.deployment.state === 'unlimited' ? 'Not limited' : ''" /><div v-if="crossingPlanned && ship.budgets.deployment.state !== 'unlimited'" class="caption text--secondary" data-planned>As planned</div></td>
            </template>
          </tr>
        </template>
        <template v-if="view === 'stocks' && rows.length > 1" #[`body.append`]>
          <tr class="deployment-ships__total" data-ship="fleet">
            <th scope="row" colspan="2">All {{ count(rows.length) }} ships</th>
            <td v-for="cell in totals" :key="cell.key" class="text-right" :data-cell="cell.key"><mission-figure :result="cell.result" :digits="cell.digits" /></td>
          </tr>
        </template>
      </v-data-table>
      <div v-if="view === 'stocks'" class="panel-body pt-3 body-2" data-mission="stock-notes">
        <div class="text--secondary">Fuel end and MSP end are what is left at the end of the mission, and Full tanks is what would be left had each ship set out with full ones. MSP use is expected from the yearly series of the class window. It is a yardstick, and real failures come at random.</div>
      </div>
      <div v-else class="panel-body pt-3 body-2" data-mission="clock-notes">
        <div class="text--secondary">An arrow leads from now to the end of the mission. The failure rate is what the clock gives in a year. The chance is for one construction cycle of {{ count(evaluation.cycle.value, 1) }} days without officers<provenance-mark :result="evaluation.cycle" />. Neither says how likely the ships are to come home.<span v-if="evaluation.cycleNote" data-cycle-note> The clocks and months are {{ evaluation.cycleNote }}.</span></div>
        <div v-for="note in notes" :key="note.key" class="mt-1" :data-note="note.key"><strong>{{ note.title }}.</strong> <span v-for="group in note.groups" :key="group.reason">{{ rows.length > 1 ? group.text : `${sentence(group.reason.replace(/\.$/, ''))}.` }} </span></div>
      </div>
    </template>
  </v-card>
</template>

<script>
import persistedView, { oneOf, tableView } from '../../../mixins/persisted-view'
import classLabels from '../../../mixins/ship-class-label'
import { linkTo } from '../../../utilities/deep-links'
import { shipClassLink } from '../../../utilities/deployment-links'
import { BUDGET_WORDS, clockNotes, isExempt, sentence, shipRows } from '../../../utilities/deployment-view'
import { sortNullLast } from '../../../utilities/production'
import { isAvailable } from '../../../utilities/provenance'
import SectionGuide from '../../guide/SectionGuide.vue'
import PageLink from '../../page/PageLink.vue'
import PageSection from '../../page/PageSection.vue'
import ProvenanceMark from '../../page/ProvenanceMark.vue'
import planFormat from '../class/plan-format'
import { openSection } from '../class/plan-section'
import MissionFigure from './MissionFigure.vue'
import NowEnd from './NowEnd.vue'

const SHIP_PAGE_SIZES = Object.freeze([15, 50, 100])

const shipsTable = (key) => tableView(key, { sortBy: 'firstDays', sortDesc: false, itemsPerPage: SHIP_PAGE_SIZES[0], itemsPerPageOptions: SHIP_PAGE_SIZES })
const end = (text, value) => ({ text, value, align: 'end' })

// Every ship now and at the end, the first to run out on top. The stocks and the clocks are two views of one table, because together they are wider than a window.
export default {
  name: 'DeploymentShips',
  components: { MissionFigure, NowEnd, PageLink, PageSection, ProvenanceMark, SectionGuide },
  mixins: [
    planFormat,
    classLabels,
    openSection('deployment.ships'),
    persistedView({
      view: { key: 'deploymentShipView', default: 'stocks', valid: oneOf(['stocks', 'clocks']) },
      search: { key: 'deploymentShipSearch', default: '', scope: 'race', valid: (value) => typeof value === 'string' },
      stocksTable: shipsTable('deploymentStocksTable'),
      clocksTable: shipsTable('deploymentClocksTable'),
    }),
  ],
  props: {
    evaluation: { type: Object, required: true },
    subject: { type: Object, required: true },
    // The alternative of a class plan that is flown, empty for a fleet or a class.
    planName: { type: String, default: '' },
    // The ship a link was made for, which stays on top whatever the order is.
    linked: { type: Number, default: null },
  },
  data: () => ({ budgetWords: BUDGET_WORDS, linkTo, pageSizes: SHIP_PAGE_SIZES }),
  computed: {
    table() {
      return this.view === 'stocks' ? this.stocksTable : this.clocksTable
    },
    rows() {
      return Object.freeze(shipRows(this.evaluation))
    },
    searchable() {
      return this.rows.length > this.pageSizes[0]
    },
    // Whether the turning point has a figure of its own. With stops the fuel at each place is in the timeline and the legs, and the table needs the room. Without them, a fleet that runs dry before the turn of a duration never gets there.
    returns() {
      const { mission, reaches } = this.evaluation

      return !this.stops && mission.returns && (mission.mode === 'route' || reaches.destination !== false)
    },
    stops() {
      return (this.evaluation.mission.segments || []).some(({ kind }) => kind === 'stop')
    },
    // What is ordered at any stop, because a column for what nobody takes would only cost room.
    takes() {
      const asked = (this.evaluation.mission.segments || []).flatMap((segment) => segment.asked || [])

      return { refuel: asked.includes('refuel'), resupply: asked.includes('resupply') }
    },
    headers() {
      const shared = [{ text: 'Ship', value: 'name' }, { text: 'Runs out first', value: 'firstDays' }]

      const { fuelBound, fuelFullBound, suppliesBound, doubt } = this.evaluation
      const [fuelMost, fullMost, storesMost, leftMost] = [fuelBound, fuelFullBound, suppliesBound, suppliesBound && !doubt].map((bound) => (bound ? ', at most' : ''))

      if (this.view === 'stocks') return [...shared, end('Burn a day (L)', 'burn'), end('Fuel now (L)', 'fuelNow'), ...(this.returns ? [end(this.evaluation.mission.mode === 'route' ? 'At destination (L)' : 'At the turn (L)', 'fuelThere')] : []), ...(this.takes.refuel ? [end(`Fuel taken${fuelMost} (L)`, 'fuelReceived')] : []), end(`Fuel end${fuelMost} (L)`, 'fuelEnd'), end(`Full tanks${fullMost} (L)`, 'fullEnd'), end('MSP now', 'suppliesNow'), end('MSP use', 'suppliesUse'), ...(this.takes.resupply ? [end(`MSP taken${storesMost}`, 'suppliesReceived')] : []), end(`MSP end${leftMost}`, 'suppliesEnd')]

      return [...shared, end('Clock (years)', 'clock'), end('Class life (years)', 'life'), end('Failures (% a year)', 'rate'), end('Failure chance per cycle (%)', 'chance'), end('Months away', 'months'), end('Of the plan (%)', 'share'), end('100% on day', 'crossing')]
    },
    notes() {
      return clockNotes(this.evaluation)
    },
    totals() {
      const { fuel, supplies } = this.evaluation.fleet
      const cell = (key, result, digits = 0) => ({ key, result, digits })

      return [cell('burn', fuel.burn), cell('fuel-now', fuel.now), ...(this.returns ? [cell('fuel-there', fuel.destination)] : []), ...(this.takes.refuel ? [cell('fuel-received', fuel.received)] : []), cell('fuel-end', fuel.end), cell('full-end', fuel.full.end), cell('supplies-now', supplies.now, 1), cell('supplies-use', supplies.use, 1), ...(this.takes.resupply ? [cell('supplies-received', supplies.received, 1)] : []), cell('supplies-end', supplies.end, 1)]
    },
  },
  methods: {
    isExempt,
    sentence,
    sorted(items, sortBy, sortDesc) {
      const list = sortNullLast(items, sortBy, sortDesc)

      return this.linked === null ? list : [...list.filter(({ id }) => id === this.linked), ...list.filter(({ id }) => id !== this.linked)]
    },
    classLink(ship) {
      return shipClassLink(this.subject, ship, this.planName || null)
    },
    known: isAvailable,
    // Whether the rate was higher on the way than at the end, as it is after an overhaul.
    peaks({ failure: { rateWorst, rateEnd, worstDay } }) {
      return isAvailable(rateWorst) && isAvailable(rateEnd) && worstDay !== null && rateWorst.value > rateEnd.value * (1 + 1e-6)
    },
    matches(_value, query, { id, ship }) {
      return id === this.linked || `${ship.name} ${ship.className}`.toLowerCase().includes(query.toLowerCase())
    },
  },
}
</script>

<style lang="scss">
.deployment-ships__tools {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
}

.deployment-ships__search {
  width: 220px;
}

.deployment-ships__chips {
  display: flex;
  gap: 4px;
  padding: 2px 0;
}

.deployment-ships {
  td {
    height: auto !important;
    padding-top: 4px !important;
    padding-bottom: 4px !important;
    font-variant-numeric: tabular-nums;
  }

  // Where the window is narrow the headings take two lines, and the figures keep one.
  thead th {
    white-space: normal !important;
  }

  .deployment-ships__linked > td:first-child {
    box-shadow: inset 3px 0 0 var(--v-primary-base);
  }

  .deployment-ships__total > * {
    border-top: 2px solid var(--ae-border);
    font-weight: 500;
  }

  td,
  th {
    padding-left: 4px !important;
    padding-right: 4px !important;
  }

  td[data-cell^='supplies'] {
    padding-left: 12px !important;
  }

  // An arrow with an unknown end is wide, and two of them side by side need air.
  &--clocks {
    td + td,
    th + th {
      padding-left: 12px !important;
    }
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
