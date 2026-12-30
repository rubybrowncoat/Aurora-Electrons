<template>
  <v-card is="page-section" section="class-planner.ships" class="panel" data-summary="List the ships built to the saved class with their clocks, supplies and crew." elevation="1">
    <div class="panel-head">
      <span>Ships of this class</span>
      <span v-if="classId" class="body-2 text--secondary">{{ label }}</span>
    </div>
    <section-guide topic="class-planner.ships" />
    <template v-if="open">
      <div v-if="!classId" class="panel-body text--secondary" data-plan="ships-blank">No saved class is chosen, so there are no ships to list.</div>
      <template v-else>
        <div v-guide-anchor="'class-planner.ships.estimate'" class="panel-body" data-plan="ships-estimate">
          <div class="body-2 text--secondary">Estimate for a new ship of the saved class<provenance-mark status="estimated" label /></div>
          <dl class="plan-ships__estimate">
            <div v-for="line in estimate" :key="line.key" :data-estimate="line.key" :data-state="line.state">
              <dt class="caption text--secondary">{{ line.label }}</dt>
              <dd><span v-if="line.text">{{ line.text }}</span><template v-else><plan-figure :value="line.value" :digits="line.digits" :result="line.result" />{{ line.unit }}</template></dd>
            </div>
          </dl>
          <div v-if="exempt && projection && !rows.length" class="mt-2 body-2" data-plan="ships-exempt"><strong>{{ exemptWords.lead }}.</strong> {{ exemptWords.reason }}. {{ exemptWords.plan }}</div>
        </div>
        <div v-if="loadErrors.runtime || !projection" class="panel-body"><load-state :failed="loadErrors.runtime ? 'the ships of the class' : ''" :error="loadErrors.runtime || ''" loading @retry="$asyncComputed.runtime.update()" /></div>
        <div v-else-if="!rows.length" class="panel-body text--secondary" data-plan="ships-none">The race has no ship of this class in the save at {{ saveDate }}.</div>
        <template v-else>
          <div class="panel-body pb-2" data-plan="ships-date">{{ count(rows.length) }} {{ rows.length === 1 ? 'ship' : 'ships' }}, as stored in the save at {{ saveDate }}</div>
          <v-data-table v-guide-anchor="'class-planner.ships.table'" :headers="headers" :items="rows" item-key="id" :custom-sort="sortNullLast" :sort-by.sync="shipsTable.sortBy" :sort-desc.sync="shipsTable.sortDesc" fixed-header disable-pagination hide-default-footer dense class="plan-ships" data-plan="ships">
            <template #item="{ item }">
              <tr :data-ship="item.id">
                <td class="text-no-wrap"><div>{{ item.name }}</div><div v-if="item.state" class="caption text--secondary">{{ item.state }}</div></td>
                <td>{{ item.fleet }}<page-link v-if="item.fleetLink" :to="item.fleetLink" :name="item.fleet" class="ml-1" /><page-link v-if="item.deploymentLink" :to="item.deploymentLink" :name="`${item.fleet}, for ${item.name}`" data-link="deployment" /></td>
                <td class="text-right" data-cell="clock">{{ padded(item.clock, 2) }}</td>
                <td class="text-right" data-cell="supplies">{{ count(item.supplies) }} of {{ count(item.capacity) }}</td>
                <td class="text-right" :class="{ 'text--secondary': item.gap }" :data-failure="item.gap ? item.gap.state : 'rate'">{{ item.gap ? gapWords[item.gap.state] : padded(item.failure, 1) }}</td>
                <td class="text-right" data-cell="deployment"><div>{{ padded(item.deployment, 1) }} of {{ padded(item.planned, 1) }}</div><div v-if="item.overdue" class="caption warning--text">Overdue</div><div v-else-if="item.deploymentNote" class="caption text--secondary">{{ item.deploymentNote }}</div></td>
                <td class="text-right" data-cell="crew">{{ count(item.crew) }} of {{ count(item.crewNeeded) }}</td>
                <td class="text-right" data-cell="morale">{{ item.morale === null ? count(null) : `${count(item.morale)}%` }}</td>
              </tr>
            </template>
          </v-data-table>
          <div v-guide-anchor="'class-planner.ships.failures'" class="panel-body pt-3 body-2" data-plan="ships-failures">
            <div v-if="tested"><strong>Failure rate without support</strong> is an estimate for a year at the present clock. A ship with full support has no failures. Crew performance is left out. The officers' engineering bonus, training and support at the ship's location are unknown here.</div>
            <div v-for="note in failureNotes" :key="note.text" class="mt-1" :data-exempt="note.exempt ? note.ships : null"><strong>{{ note.lead || gapWords[note.state] }}, {{ count(note.ships) }} {{ note.ships === 1 ? 'ship' : 'ships' }}.</strong> {{ note.text }}.{{ note.exempt ? ` ${exemptWords.plan}` : '' }}</div>
          </div>
        </template>
      </template>
    </template>
  </v-card>
</template>

<script>
import { mapGetters } from 'vuex'

import persistedView, { tableView } from '../../../mixins/persisted-view'
import { gameTime } from '../../../utilities/aurora'
import { FIGURES, shownFigure } from '../../../utilities/class-plan-view'
import { linkTo, place } from '../../../utilities/deep-links'
import { tracked } from '../../../utilities/load-tracking'
import { EXEMPT, SKIPPED_REASON } from '../../../utilities/maintenance-pools'
import { sortNullLast } from '../../../utilities/production'
import { valueOrNull } from '../../../utilities/provenance'
import { createRuntimeReader, isCurrentRuntime } from '../../../utilities/ship-runtime'
import SectionGuide from '../../guide/SectionGuide.vue'
import LoadState from '../../page/LoadState.vue'
import PageLink from '../../page/PageLink.vue'
import PageSection from '../../page/PageSection.vue'
import ProvenanceMark from '../../page/ProvenanceMark.vue'
import PlanFigure from './PlanFigure.vue'
import planFormat from './plan-format'
import { openSection } from './plan-section'

// The clock modes under which the game does not test a ship for maintenance failures.
const UNTESTED = ['reset', 'yard', 'advanced', 'skipped']
const sentence = (text) => text.replace(/^./, (letter) => letter.toUpperCase())

const GAP_WORDS = Object.freeze({ untested: 'Not tested', unknown: 'Unknown' })

// Why a ship has no failure rate, null when it has one.
const failureGap = ({ support, maintenance, class: { failureRate } }) => {
  const exempt = maintenance.clockMode === 'skipped'

  if (UNTESTED.includes(maintenance.clockMode)) return { state: 'untested', exempt, lead: exempt ? EXEMPT : GAP_WORDS.untested, text: sentence(maintenance.clockReason) }
  if (support.case === 'towed') return { state: 'unknown', text: `${sentence(maintenance.clockReason)}. The Deployment Planner takes its clock to run as it would without the tow` }
  if (support.case === 'unknown' || maintenance.clockMode !== 'support') return { state: 'unknown', text: sentence(support.reason || maintenance.clockReason) }
  if (failureRate.value === null || maintenance.age.value === null) return { state: 'unknown', text: 'The save lacks the failure rate of the class or the game date the maintenance clock is counted to' }

  return maintenance.failureNow.value === null ? { state: 'unknown', text: 'Damaged engineering makes a ship fail more often than its class. How much more is not worked out until it is repaired' } : null
}

const stateOf = ({ support }) => [support.case === 'normal' ? '' : support.text, support.yardTask === 'active' ? 'In a shipyard task' : ''].filter(Boolean).join(', ')

// The race's own ships of the saved class as the save has them, under the class's own estimate from `evaluation`, that of the saved class. `classId` is null for a blank hull. It comes apart from the fits of the page, which are made again with every edit of the plan and would have the ships read again. No alternative reaches this section, and no ship's state reaches a fit.
export default {
  name: 'PlanShips',
  components: { LoadState, PageLink, PageSection, PlanFigure, ProvenanceMark, SectionGuide },
  mixins: [planFormat, openSection('class-planner.ships'), persistedView({ shipsTable: tableView('classPlannerShips', { sortBy: 'name' }) })],
  props: {
    classId: { type: Number, default: null },
    label: { type: String, default: '' },
    evaluation: { type: Object, default: null },
    // Whether maintenance leaves the ships of the class out.
    exempt: { type: Boolean, default: false },
  },
  data: () => ({
    gapWords: GAP_WORDS,
    exemptWords: Object.freeze({ lead: EXEMPT, reason: sentence(SKIPPED_REASON), plan: 'A plan that starts from this class is an ordinary class, so its ships are maintained and tested.' }),
    loadErrors: {},
    headers: [
      { text: 'Ship', value: 'name' },
      { text: 'Fleet', value: 'fleet' },
      { text: 'Maintenance clock (years)', value: 'clock', align: 'end' },
      { text: 'Supplies (MSP)', value: 'supplies', align: 'end' },
      { text: 'Failure rate without support (% a year)', value: 'failure', align: 'end' },
      { text: 'Deployment (months)', value: 'deployment', align: 'end' },
      { text: 'Crew', value: 'crew', align: 'end' },
      { text: 'Morale', value: 'morale', align: 'end' },
    ],
  }),
  computed: {
    ...mapGetters(['database', 'GameID', 'RaceID', 'StartYear']),
    generation() {
      return this.$store.state.freshness.generation
    },
    // The last read keeps its value until the next one settles, so it is shown only while it is of the class, race and copy of the save now open.
    projection() {
      const { runtime } = this

      return runtime && runtime.classId === this.classId && runtime.database === this.database && isCurrentRuntime(runtime.projection, this) ? runtime.projection : null
    },
    saveDate() {
      const { gameTime: seconds } = this.projection.revision

      return seconds === null ? 'an unknown date' : gameTime(this.StartYear, seconds).format('YYYY-MM-DD')
    },
    estimate() {
      const { evaluation } = this
      const { failureRate, maintenanceLife, msp } = FIGURES
      const line = (column, label, unit) => ({ key: column.key, label, unit, digits: column.digits, value: shownFigure(evaluation, column), result: evaluation.figures[column.key] })
      const supplies = line(msp, 'Supplies when full', ' MSP')
      const [life, rate] = [line(maintenanceLife, FIGURES.maintenanceLife.label, ' years'), line(failureRate, 'Failure rate at a clock of 1 year', '% a year')]

      if (this.exempt) return [life, rate].map(({ key, label }) => ({ key, label, state: 'untested', text: GAP_WORDS.untested })).concat(supplies)

      return evaluation.classification && evaluation.classification.commercial ? [{ key: maintenanceLife.key, label: FIGURES.maintenanceLife.label, text: 'No failures' }, supplies] : [life, rate, supplies]
    },
    rows() {
      return Object.freeze(this.projection.ships.map((ship) => {
        const { maintenance, deployment, crew } = ship
        const gap = failureGap(ship)
        const morale = valueOrNull(crew.morale)

        return {
          id: ship.ShipID,
          name: ship.ShipName,
          state: stateOf(ship),
          fleet: ship.FleetName,
          deploymentLink: ship.FleetID ? linkTo.deployment({ fleet: ship.FleetID, ship: ship.ShipID }) : null,
          fleetLink: ship.FleetID ? linkTo.routes({ from: place.fleet(ship.FleetID) }) : null,
          clock: valueOrNull(maintenance.age),
          supplies: valueOrNull(ship.stocks.maintSupplies),
          capacity: valueOrNull(ship.class.maintSupplies),
          failure: gap ? null : maintenance.failureNow.value,
          gap,
          deployment: valueOrNull(deployment.age),
          planned: valueOrNull(deployment.planned),
          overdue: deployment.overdue === true,
          deploymentNote: deployment.mode === 'checked' ? '' : deployment.mode === 'unknown' ? 'Unknown if checked' : 'Not checked',
          crew: valueOrNull(crew.current),
          crewNeeded: valueOrNull(crew.required),
          morale: morale === null ? null : morale * 100,
        }
      }))
    },
    tested() {
      return this.rows.some(({ gap }) => !gap)
    },
    failureNotes() {
      const notes = new Map()

      for (const { gap } of this.rows) {
        if (gap) notes.set(gap.text, { ...gap, ships: (notes.has(gap.text) ? notes.get(gap.text).ships : 0) + 1 })
      }

      return [...notes.values()]
    },
  },
  methods: {
    sortNullLast,
  },
  asyncComputed: {
    runtime: {
      get: tracked('runtime', async function () {
        const { classId, database } = this

        if (!this.open || !classId) return null
        this.$_reader = this.$_reader || createRuntimeReader(() => ({ database: this.database, GameID: this.GameID, RaceID: this.RaceID, generation: this.generation }))

        return Object.freeze({ classId, database, projection: await this.$_reader.read({ classIds: [classId] }) })
      }),
      default: null,
    },
  },
}
</script>

<style lang="scss">
.plan-ships__estimate {
  display: flex;
  flex-wrap: wrap;
  gap: 12px 40px;
  margin-top: 8px;

  dd {
    margin: 0;
    font-size: calc(18px * var(--ae-font-scale));
    line-height: 1.5;
  }
}

.plan-ships {
  .v-data-table__wrapper {
    max-height: max(320px, 50vh);
    overflow-y: auto;
  }

  td {
    padding-top: 4px !important;
    padding-bottom: 4px !important;
    font-variant-numeric: tabular-nums;
  }

  td.text-right {
    white-space: nowrap;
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
