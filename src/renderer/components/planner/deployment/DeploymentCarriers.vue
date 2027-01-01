<template>
  <v-card is="page-section" section="deployment.carriers" class="panel deployment-carriers" data-summary="Compare the clocks and crew of each carrier and its craft, now and as planned, and see what holds back their recovery aboard." elevation="1">
    <div class="panel-head">
      <span>Carriers and craft<provenance-mark status="estimated" label /></span>
    </div>
    <section-guide topic="deployment.carriers" />
    <template v-if="open">
      <div v-if="planned" class="panel-body deployment-carriers__line" data-carriers="planned">
        <span>{{ subject.type === 'plan' ? 'A planned class' : 'A class' }} has no craft aboard. Whether a roster of craft would fit it is checked in the Class Planner.</span>
        <v-btn small outlined :to="bays" data-carriers-link="bays"><v-icon small left>{{ planner.icon }}</v-icon>Hangar bays</v-btn>
      </div>
      <div v-else-if="!readiness" class="panel-body"><load-state :failed="loadErrors.facts ? 'the hangars and craft of the fleet' : ''" :error="loadErrors.facts || ''" loading @retry="$asyncComputed.facts.update()" /></div>
      <div v-else-if="readiness.status === 'none'" class="panel-body deployment-carriers__line" data-carriers="none">
        <span>No ship of the fleet has a hangar or is carried in one. Hangar bays for a class are planned in the Class Planner.</span>
        <v-btn small outlined :to="linkTo.classPlanner()" data-carriers-link="planner"><v-icon small left>{{ planner.icon }}</v-icon>Class Planner</v-btn>
      </div>
      <template v-else>
        <div v-if="readiness.mission.pending" class="panel-body text--secondary pb-2" data-carriers="pending">{{ pendingText }}</div>
        <v-simple-table v-guide-anchor="'deployment.carriers.table'" dense class="deployment-carriers__table" :class="{ 'deployment-carriers__table--narrow': narrow }" data-carriers="table">
          <thead>
            <tr>
              <th scope="col" rowspan="2">Ship</th>
              <th scope="colgroup" colspan="3" class="text-center deployment-carriers__first">Now, from the save</th>
              <th v-for="moment in moments" :key="moment.key" scope="colgroup" colspan="2" class="text-center deployment-carriers__first" :data-moment="moment.key">Planned, {{ moment.label }}</th>
              <th scope="col" rowspan="2" class="deployment-carriers__first">Recovery aboard</th>
              <th scope="col" rowspan="2">Clocks at zero</th>
            </tr>
            <tr>
              <th scope="col" class="text-right deployment-carriers__first">Crew</th>
              <th scope="col" class="text-right">Clock (years)</th>
              <th scope="col" class="text-right">Months away</th>
              <template v-for="moment in moments">
                <th :key="`${moment.key}-clock`" scope="col" class="text-right deployment-carriers__first">Clock (years)</th>
                <th :key="`${moment.key}-months`" scope="col" class="text-right">Months away</th>
              </template>
            </tr>
          </thead>
          <tbody v-for="group in groups" :key="group.key" :data-carrier="group.key" :data-host="group.state">
            <tr v-if="group.state !== 'here'" class="deployment-carriers__host">
              <th scope="rowgroup" :colspan="columns"><v-icon small color="warning" class="mr-1">mdi-help-circle-outline</v-icon>{{ group.state === 'missing' ? 'Mothership not in the save' : `Aboard ${group.name}, in ${group.fleet || 'another fleet'}` }}</th>
            </tr>
            <template v-for="row in group.rows">
              <tr :key="row.key" :class="{ 'deployment-carriers__host': row.host, 'deployment-carriers__lead': narrow }" :data-ship="row.ship.key" :data-state="row.ship.state" :data-count="row.names.length">
                <th scope="row">
                  <div>{{ row.title }}<page-link v-if="row.ship.ShipClassID" :to="linkTo.classPlanner({ class: row.ship.ShipClassID })" :name="shipClassLabel(row.ship.className, row.ship.ShipClassID)" class="ml-1" /></div>
                  <div v-if="row.caption" class="caption text--secondary">{{ row.caption }}</div>
                </th>
                <td class="text-right text-no-wrap deployment-carriers__first" data-cell="crew"><div :class="{ 'warning--text': row.ship.crew.short }">{{ count(row.ship.crew.aboard) }}</div><div class="caption text--secondary">of {{ count(row.ship.crew.needed) }}</div></td>
                <td class="text-right" data-cell="clock-now"><mission-figure :result="row.ship.clock.now" :digits="2" :trace="row.falls" :words="row.ship.clock.free ? 'No clock' : ''" /></td>
                <td class="text-right" data-cell="months-now"><mission-figure :result="row.ship.rest.now" :digits="2" trace :words="row.ship.rest.free ? 'Not limited' : ''" /><div v-if="!row.ship.rest.free" class="caption text--secondary">of {{ count(row.ship.rest.limit.value, 2) }}</div></td>
                <template v-for="{ key } in moments">
                  <td :key="`${key}-clock`" class="text-right deployment-carriers__first" :data-cell="`clock-${key}`"><mission-figure :result="row.ship.clock.planned[key]" :digits="2" :trace="row.falls" :words="row.ship.clock.free ? 'No clock' : ''" /></td>
                  <td :key="`${key}-months`" class="text-right" :data-cell="`months-${key}`"><mission-figure :result="row.ship.rest.planned[key]" :digits="2" trace :words="row.ship.rest.free ? 'Not limited' : ''" /></td>
                </template>
                <td class="deployment-carriers__first deployment-carriers__recovery" :colspan="row.host ? 2 : 1" data-cell="recovery">
                  <div v-if="row.verdict" class="deployment-carriers__state" :class="{ 'error--text': row.verdict.color === 'error' }"><v-icon v-if="row.verdict.icon" small :color="row.verdict.color" class="mr-1">{{ row.verdict.icon }}</v-icon>{{ row.verdict.text }}</div>
                  <div v-for="line in narrow ? [] : row.lines" :key="line.text" class="caption" :class="line.warn ? 'warning--text' : 'text--secondary'" :data-line="line.key">{{ line.text }}</div>
                  <v-btn v-if="row.bays" x-small outlined :class="{ 'mt-1': !narrow }" :to="row.bays" data-carriers-link="bays"><v-icon x-small left>{{ planner.icon }}</v-icon>Hangar bays</v-btn>
                </td>
                <td v-if="!row.host" class="text-no-wrap" data-cell="ready">
                  <span v-if="row.ship.state === 'recovered'">Now</span>
                  <span v-else-if="row.ship.state === 'blocked' || row.ship.maintenance.state === 'exempt'" class="text--secondary">{{ row.ship.aboard ? 'None aboard' : 'None' }}<provenance-mark :result="row.ship.ready" /></span>
                  <template v-else-if="isKnown(row.ship.ready)"><div>{{ dateOf(row.ship.ready.value) }}<provenance-mark :result="row.ship.ready" /></div><div class="caption text--secondary">{{ inDays(row.ship.ready.value) }}</div></template>
                  <mission-figure v-else :result="row.ship.ready" />
                </td>
              </tr>
              <tr v-if="narrow" :key="`${row.key}-lines`" :class="{ 'deployment-carriers__lines--host': row.host }" class="deployment-carriers__lines">
                <td :colspan="columns"><span v-for="line in row.lines" :key="line.text" class="caption" :class="line.warn ? 'warning--text' : 'text--secondary'" :data-line="line.key">{{ line.text }}</span></td>
              </tr>
            </template>
          </tbody>
        </v-simple-table>
        <div v-guide-anchor="'deployment.carriers.limits'" class="panel-body pt-3 body-2 text--secondary" data-carriers="limits">Launching, landing in combat and whether an order can be carried out now are not judged here. Clocks at zero only mean that a craft has recovered.<template v-if="!readiness.mission.pending"> The planned clocks and months, the days, and whether a craft recovers by the end are estimates for construction cycles of {{ count(readiness.cycle / SECONDS_PER_DAY, 2) }} days, the shortest of this game. With longer ones a craft can recover earlier or later.</template></div>
      </template>
    </template>
  </v-card>
</template>

<script>
import { mapGetters } from 'vuex'

import classLabels from '../../../mixins/ship-class-label'
import { carrierReadiness, craftLines, loadCarrierFacts } from '../../../utilities/carrier-readiness'
import { linkTo } from '../../../utilities/deep-links'
import { nameList, sentence } from '../../../utilities/deployment-view'
import { TONS_PER_HS } from '../../../utilities/design-rules'
import { gameDateText } from '../../../utilities/history-milestones'
import { tracked } from '../../../utilities/load-tracking'
import { pageByRoute } from '../../../utilities/navigation'
import { EXEMPT } from '../../../utilities/maintenance-pools'
import { isAvailable } from '../../../utilities/provenance'
import SectionGuide from '../../guide/SectionGuide.vue'
import LoadState from '../../page/LoadState.vue'
import PageLink from '../../page/PageLink.vue'
import PageSection from '../../page/PageSection.vue'
import ProvenanceMark from '../../page/ProvenanceMark.vue'
import planFormat from '../class/plan-format'
import { openSection } from '../class/plan-section'
import MissionFigure from './MissionFigure.vue'

const SECONDS_PER_DAY = 86400

const STATES = Object.freeze({
  recovered: { text: 'Recovered', icon: 'mdi-check-circle-outline', color: 'success' },
  recovers: { text: 'Recovers aboard', icon: 'mdi-progress-clock', color: 'info' },
  late: { text: 'Not recovered by the end', icon: 'mdi-clock-alert-outline', color: 'warning' },
  blocked: { text: 'Cannot recover aboard', icon: 'mdi-alert-circle-outline', color: 'error' },
  unknown: { text: 'Unknown', icon: 'mdi-help-circle-outline', color: 'warning' },
  exempt: { text: EXEMPT },
  away: { text: 'Not aboard', icon: 'mdi-minus-circle-outline', color: undefined },
})
// A craft that is not aboard has no hangar that could fail it.
const STALLED = { ...STATES.blocked, text: 'Not aboard, cannot recover' }

const HANGAR_WORDS = Object.freeze({ military: 'Military hangar', commercial: 'Commercial hangar', none: 'No hangar' })

// The carriers of the fleet with their craft, whose clocks the hangar and the carrier's own shore leave move.
export default {
  name: 'DeploymentCarriers',
  components: { LoadState, MissionFigure, PageLink, PageSection, ProvenanceMark, SectionGuide },
  mixins: [planFormat, classLabels, openSection('deployment.carriers')],
  props: {
    basis: { type: Object, required: true },
    evaluation: { type: Object, required: true },
    planName: { type: String, default: '' },
  },
  data: () => ({ SECONDS_PER_DAY, linkTo, loadErrors: {}, planner: pageByRoute['/class-planner'] }),
  computed: {
    ...mapGetters(['database', 'GameID', 'RaceID', 'StartYear', 'GameTime']),

    subject() {
      return this.basis.subject
    },
    planned() {
      return this.subject.type !== 'fleet'
    },
    bays() {
      const { type, id, uuid, alternative } = this.subject

      return linkTo.classPlanner(type === 'plan' ? { plan: uuid, alternative, name: this.planName || null } : { class: id })
    },
    // The facts of another fleet or an earlier read of the save are not shown beside this deployment.
    readiness() {
      const { facts, basis } = this

      return !this.loadErrors.facts && facts && facts.basis === basis ? carrierReadiness(basis, this.evaluation, facts.read) : null
    },
    pendingText() {
      const { status, reasons } = this.evaluation

      return status === 'incomplete' && !reasons.length ? 'Planned clocks and dates need a destination or a duration.' : 'Planned clocks and dates are unknown, because the mission has no time.'
    },
    // Too narrow for the rules beside the figures: they go under each row.
    narrow() {
      return !this.$vuetify.breakpoint.xl
    },
    columns() {
      return 6 + 2 * this.moments.length
    },
    moments() {
      return this.readiness.mission.moments
    },
    groups() {
      return this.readiness.groups.map((group) => ({ ...group, rows: [this.hostRow(group), ...craftLines(group.craft).map((line) => this.craftRow(line, group))].filter(Boolean) }))
    },
  },
  methods: {
    isKnown: isAvailable,
    dateOf(days) {
      return gameDateText(this.StartYear, this.GameTime + days * SECONDS_PER_DAY).slice(0, 10)
    },
    inDays(days) {
      const whole = Math.round(days)

      return whole < 1 ? 'in less than a day' : `in about ${this.count(whole)} ${whole === 1 ? 'day' : 'days'}`
    },
    tons(sizeHS) {
      const value = sizeHS * TONS_PER_HS

      return `${this.padded(value, value > 0 && value < 1 ? 2 : 0)} t`
    },
    // The names of the places that give shore leave where the fleet is now.
    hereText() {
      return `at ${nameList(this.readiness.location.names, 2)}`
    },
    percent(share) {
      return `${this.count(share * 100, 1)}%`
    },
    // A rate rounded to nothing would read as none.
    rate(months) {
      return `${this.count(months, months > 0 && months < 0.1 ? 3 : 1)} ${months === 1 ? 'month' : 'months'} a month`
    },
    hostRow({ carrier }) {
      if (!carrier) return null
      const { hangar, absent, crew, here, overdue, rest } = carrier
      const line = (key, text, warn = false) => ({ key, text, warn })
      const lines = [line('hangar', this.hangarText(hangar), hangar.status !== 'fits')]

      if (hangar.damaged) lines.push(line('damage', `${this.count(hangar.damaged)} of ${this.count(hangar.count)} hangar bays damaged${hangar.lostHS === null ? '' : `, ${this.tons(hangar.lostHS)} lost`}`, true))
      if (overdue) lines.push(line('overdue', `Past its own deployment limit of ${this.count(rest.limit.value, 1)} months`, true))
      if (crew.short && here !== null && here <= 0) lines.push(line('stalled', `Its own shore leave now, ${this.hereText()}: none, because it takes more than 10% of the crew`, true))
      if (absent.length) lines.push(line('absent', `Assigned but not aboard: ${nameList(absent.map(({ name, fleet, aboard }) => `${name} (${aboard ? 'aboard another carrier' : fleet || 'fleet unknown'})`), 3)}`))

      return { key: `carrier-${carrier.key}`, host: true, falls: false, ship: { ...carrier, state: 'carrier' }, names: [carrier.name], title: carrier.name, caption: `Carrier, ${this.shipClassLabel(carrier.className, carrier.ShipClassID)}`, verdict: null, lines, bays: hangar.kind === 'none' ? null : linkTo.classPlanner({ class: carrier.ShipClassID }) }
    },
    hangarText({ kind, status, capacityHS, usedHS, freeHS, ships }) {
      const words = HANGAR_WORDS[kind]

      if (status === 'unsupported' || status === 'unknown') return `${words}, space unknown`
      const used = ships ? `${words}, ${this.tons(usedHS)} of ${this.tons(capacityHS)} used by ${this.count(ships)} craft` : `${words}, ${this.tons(capacityHS)}, no craft aboard`

      return freeHS < 0 ? `${used}. Over-full by ${this.tons(-freeHS)}, which does not stop the recovery of craft already aboard` : used
    },
    craftRow({ key, names, craft }, group) {
      const { className, ShipClassID, state, aboard, crew } = craft
      const label = this.shipClassLabel(className, ShipClassID)
      const single = names.length === 1
      const lines = [...this.linesOf(craft, group), ...(crew.short && state !== 'unknown' ? [{ key: 'crew', text: 'Crew short: shore leave brings none back', warn: true }] : []), ...(craft.assigned ? [{ key: 'assigned', text: `Assigned to ${craft.assigned.name || 'a ship that is not in the save'}`, warn: true }] : [])]

      return { key: `craft-${key}`, host: false, falls: craft.maintenance.state === 'falls', ship: craft, names, title: single ? names[0] : `${this.count(names.length)} × ${label}`, caption: single ? (label === names[0] ? '' : label) : nameList(names, 1).replace(/and (\d+) more$/, 'and\u00A0$1\u00A0more'), verdict: state === 'blocked' && !aboard ? STALLED : STATES[state], lines, bays: null }
    },
    // The rule each clock of a craft follows, and what holds it back.
    linesOf(craft, group) {
      const { state, maintenance, leave } = craft
      const { halt } = this.readiness.mission
      const line = (key, text, warn = false) => ({ key, text, warn })

      if (group.state !== 'here') return [line('host', 'Its recovery depends on the mothership', true)]
      if (!craft.aboard) return [line('place', leave.here === null ? `Assigned to ${group.name}. The hangar does nothing for it until it lands.` : leave.here > 0 ? `Shore leave now, ${this.hereText()}: ${this.rate(leave.here)}` : `Shore leave now, ${this.hereText()}: none, because it takes more than 10% of the crew`, leave.here !== null && leave.here <= 0)]
      const lines = []
      const hangar = HANGAR_WORDS[maintenance.hangar].toLowerCase()

      if (maintenance.state === 'clear') lines.push(line('maintenance', `Maintenance: ${hangar}, back to zero each construction cycle`))
      else if (maintenance.state === 'falls') lines.push(line('maintenance', `Maintenance: ${hangar}, falls 4 years a year`))
      else if (maintenance.state === 'free') lines.push(line('maintenance', maintenance.commercial ? 'Maintenance: none for a commercial craft' : 'Maintenance: the game keeps the clock at now'))
      else if (maintenance.state === 'runs') lines.push(line('maintenance', `Maintenance: a ${hangar} does nothing for a military craft, so its clock runs on`, true))
      else if (maintenance.state === 'exempt') lines.push(line('maintenance', `${state === 'exempt' ? 'Maintenance' : EXEMPT}: the class was copied from a Swarm class, so its clock runs on`))
      else lines.push(line('maintenance', `Maintenance: unknown, missing ${maintenance.reason}`, true))

      return [...lines, ...this.leaveLines(craft, group), ...(state === 'late' ? [line('late', this.lateText(craft), true)] : []), ...(halt && state === 'unknown' ? [line('halt', `Unknown after day ${this.count(halt.seconds / SECONDS_PER_DAY, 1)}: ${halt.reason}`, true)] : [])]
    },
    leaveLines({ state: whole, leave: { state, reason, here, way }, crew: { share } }, { name }) {
      const line = (key, text, warn = false) => ({ key, text, warn })

      const late = whole === 'late'

      if (state === 'free') return [line('leave', 'Shore leave: no deployment limit')]
      if (state === 'clear') return [line('leave', 'Shore leave: rested, and stays so aboard')]
      const lines = []

      if (here !== null && !this.readiness.module) lines.push(line('here', here > 0 ? `Shore leave now, ${this.hereText()}: ${this.rate(here)}${share < 1 ? ` with ${this.percent(share)} of the crew` : ''}` : `Shore leave now, ${this.hereText()}: none without a crew`, here <= 0))
      if (state === 'unknown') lines.push(line('leave', `Shore leave under way: unknown, missing ${reason}`, true))
      else if (way && this.readiness.module) lines.push(line('leave', way.rate > 0 ? `Shore leave, from the recreational module of the fleet: ${this.rate(way.rate)}${share < 1 ? ` with ${this.percent(share)} of the crew` : ''}` : 'Shore leave: none without a crew, though the fleet has a recreational module', way.rate <= 0))
      else if (way && way.uncounted) lines.push(line('leave', `Shore leave at ${way.place}: not counted, because the stay is shorter than a construction cycle`))
      else if (way && way.place) lines.push(line('leave', way.rate > 0 ? `Shore leave at ${way.place}: ${this.rate(way.rate)}${share < 1 ? ` with ${this.percent(share)} of the crew` : ''}` : `Shore leave at ${way.place}: none without a crew`, way.rate <= 0))
      else if (way) lines.push(line('leave', way.rate > 1 ? `Shore leave under way: ${this.rate(way.rate)} at first, less the longer ${name} is away` : `Shore leave under way: ${this.rate(way.rate)}, the slowest rate, because ${name} is away longer than the craft is planned for`, late))
      if (reason && state !== 'unknown') lines.push(line('later', `Shore leave later: unknown, missing ${reason}`, true))

      return lines
    },
    lateText({ maintenance, leave }) {
      const late = [maintenance.clearAt === null ? 'the maintenance clock' : '', leave.clearAt === null ? 'shore leave' : ''].filter(Boolean)

      return `${sentence(nameList(late))} ${late.length > 1 ? 'need' : 'needs'} longer than the mission`
    },
  },
  asyncComputed: {
    facts: {
      get: tracked('facts', async function () {
        const { basis, database, GameID, RaceID, planned, subject } = this

        return planned || !database || !GameID || !RaceID ? null : Object.freeze({ basis, read: await loadCarrierFacts(database, { GameID, RaceID }, subject.id) })
      }),
      default: null,
    },
  },
}
</script>

<style lang="scss">
.deployment-carriers__line {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px 16px;
}

.deployment-carriers__table {
  font-variant-numeric: tabular-nums;

  th,
  td {
    height: auto !important;
    padding: 5px 8px !important;
    vertical-align: top;
  }

  thead th {
    white-space: nowrap;
    vertical-align: bottom;
  }

  tbody th {
    width: 17%;
    min-width: 150px;
    font-weight: 400;
    padding-left: 36px !important;
  }

  tbody th > div {
    white-space: normal;
  }

  // The figures of one moment stand together.
  .deployment-carriers__first {
    border-left: 1px solid var(--ae-border);
  }

  .deployment-carriers__host > * {
    border-top: 2px solid var(--ae-border);
  }

  .deployment-carriers__host > th {
    padding-left: 24px !important;
    font-weight: 500;
  }

  thead tr:first-child > th:first-child {
    padding-left: 24px !important;
  }

  th:last-child,
  td:last-child {
    padding-right: 24px !important;
  }

  .deployment-carriers__recovery {
    min-width: 230px;
  }

  &.deployment-carriers__table--narrow tbody th {
    width: 19%;
  }

  &.deployment-carriers__table--narrow .deployment-carriers__recovery {
    min-width: 0;
    padding-right: 20px !important;
  }

  // The rules of a row stand under it, across the table.
  .deployment-carriers__lead > * {
    border-bottom: 0 !important;
  }

  .deployment-carriers__lines > td {
    padding: 0 24px 6px 36px !important;
  }

  .deployment-carriers__lines--host > td {
    padding-left: 24px !important;
  }

  .deployment-carriers__lines span {
    display: inline-block;
    margin-right: 24px;
  }

  .deployment-carriers__state {
    white-space: nowrap;
    font-weight: 500;
  }
}
</style>
