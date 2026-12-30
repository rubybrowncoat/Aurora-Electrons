<template>
  <div class="battle-detail" data-battle-detail>
    <div class="battle-notes">
      <ul v-if="battle.coverage.reasons.length" class="battle-reasons" data-battle-reasons>
        <li v-for="reason in battle.coverage.reasons" :key="reason" :data-reason="reason">{{ partialText[reason] }}.</li>
      </ul>
      <div v-if="battle.identity === 'name'" class="text--secondary">These increments share a body name. Names can repeat in the game, so the totals are those of the name.</div>
      <div v-else-if="battle.identity === 'collision'">The same body name appears at two places in one increment, so the messages cannot be tied to one body.</div>
      <div v-else-if="battle.identity === 'unknown' && battle.kind === 'battle'">No message ties these increments to one body.</div>
      <div v-if="battle.inferred" class="text--secondary">{{ count(battle.inferred) }} {{ battle.inferred === 1 ? 'increment names' : 'increments name' }} no body and {{ battle.inferred === 1 ? 'is' : 'are' }} placed by the increments around {{ battle.inferred === 1 ? 'it' : 'them' }}.</div>
      <div v-if="!battle.outcomes.length" class="text--secondary" data-no-outcome>No outcome is logged for this battle.</div>
      <div v-for="(outcome, index) in battle.outcomes" :key="`outcome-${index}`" data-outcome><span class="text--secondary">{{ date(outcome.time) }}</span> {{ outcome.message }}</div>
    </div>
    <ground-aside v-if="battle.aside" class="battle-aside" data-battle-aside :aside="battle.aside" place="in this system during the battle or within one combat round of it" :start-year="startYear" :asked="asked && asked.id === 'aside' ? asked.run : 0" />
    <ground-aside v-if="battle.shared" class="battle-aside" data-battle-shared :aside="battle.shared" place="lying as near to another battle in this system, and so tied to neither," :start-year="startYear" :asked="asked && asked.id === 'shared' ? asked.run : 0" />

    <div class="battle-tools">
      <v-btn-toggle v-model="view" mandatory dense color="primary" aria-label="Part of the battle shown">
        <v-btn v-for="option in views" :key="option.value" small :value="option.value" :data-view="option.value">{{ option.text }}</v-btn>
      </v-btn-toggle>
      <events-button data-battle-source @click="showEvents" />
    </div>

    <div v-if="view === 'timeline'" data-part="timeline">
      <template v-if="battle.increments.length > 1">
        <div class="battle-legend"><span v-for="series in bars" :key="series.label"><series-key :color="series.backgroundColor" />{{ series.label }}</span><span v-if="unreported" data-unreported><svg class="battle-mark" width="12" height="12" viewBox="0 0 12 12" aria-hidden="true"><path d="M2 2 L10 10 M10 2 L2 10" /></svg>No losses report</span></div>
        <chart-canvas type="bar" :data="chart" :options="chartOptions" :height="160" label="Units lost and enemy units credited destroyed, by increment. The table of increments lists the same figures and marks what was not reported." />
      </template>
      <wide-table label="Increments">
        <table class="battle-table">
          <thead>
            <tr><th scope="col">Increment ends</th><th scope="col">Rounds</th><th scope="col" class="text-right">Units lost</th><th scope="col" class="text-right">Credited (ground)</th><th scope="col" class="text-right">Credited (orbital)</th><th scope="col" class="text-right">Messages</th></tr>
          </thead>
          <tbody>
            <tr v-for="increment in part('increments', battle.increments)" :key="increment.id" data-increment :data-id="increment.id">
              <td>{{ date(increment.end) }}</td>
              <td data-increment-rounds>{{ roundsText(increment) }}</td>
              <td v-for="figure in ['lost', 'ground', 'orbital']" :key="figure" class="text-right" :data-figure="figure" :data-value="increment[figure]">{{ count(increment[figure]) }}</td>
              <td class="text-right"><v-btn x-small text color="primary" class="battle-count" :aria-label="`Show the ${count(increment.messages + increment.apart)} messages of ${date(increment.end)}`" data-increment-messages @click="showMessages(increment.id)">{{ count(increment.messages + increment.apart) }}</v-btn></td>
            </tr>
          </tbody>
        </table>
      </wide-table>
      <more-rows :shown="part('increments', battle.increments).length" :total="battle.increments.length" :step="step" @more="limits.increments += step" />
      <div class="caption text--secondary mt-1">A dash is an increment with no such report, not a count of 0.</div>
    </div>

    <div v-else-if="view === 'forces'" data-part="forces">
      <div class="battle-notes">
        <div v-if="opponent" data-opponent><span class="text--secondary">Opponent by class:</span> {{ opponent.name }}. <span class="text--secondary">The messages name no race. {{ count(opponent.matched) }} of the {{ count(opponent.classes) }} class names reported {{ opponent.matched === 1 ? 'is' : 'are' }} known, and no other known race has {{ opponent.matched === 1 ? 'it' : 'all of them' }}.</span></div>
        <div v-else class="text--secondary" data-opponent-unknown>Opponent not known: the messages name no race, and the class names reported match no single known alien race.</div>
      </div>
      <div v-if="parts.estimate" class="battle-estimate" data-estimate><span class="text--secondary">Last estimate, {{ date(parts.estimate.time) }}:</span> {{ parts.estimate.text.trim() }}</div>
      <div class="battle-columns">
        <div v-if="parts.targets.length">
          <div class="subtitle-2">Enemy unit classes fired on <span class="caption text--secondary">{{ count(parts.targets.length) }}</span></div>
          <wide-table label="Enemy unit classes fired on">
            <table class="battle-table">
              <thead><tr><th scope="col">Class as reported</th><th scope="col" class="text-right">Shots</th><th scope="col" class="text-right">Hits</th><th scope="col" class="text-right">Penetrated</th><th scope="col" class="text-right">Credited (ground)</th><th scope="col" class="text-right">Credited (orbital)</th></tr></thead>
              <tbody>
                <tr v-for="target in part('targets', parts.targets)" :key="target.name" data-target :data-name="target.name">
                  <td>{{ target.name }}</td>
                  <td class="text-right">{{ count(target.ground && target.ground.shots) }}</td>
                  <td class="text-right">{{ count(target.ground && target.ground.hits) }}</td>
                  <td class="text-right">{{ count(target.ground && target.ground.penetrated) }}</td>
                  <td class="text-right">{{ count(target.ground && target.ground.destroyed) }}</td>
                  <td class="text-right">{{ count(target.orbital && target.orbital.destroyed) }}</td>
                </tr>
              </tbody>
              <tfoot>
                <tr data-target-total>
                  <td>All {{ count(parts.targets.length) }} classes</td>
                  <td v-for="counter in ['shots', 'hits', 'penetrated', 'destroyed']" :key="counter" class="text-right">{{ count(parts.total.ground && parts.total.ground[counter]) }}</td>
                  <td class="text-right">{{ count(parts.total.orbital && parts.total.orbital.destroyed) }}</td>
                </tr>
              </tfoot>
            </table>
          </wide-table>
          <more-rows :shown="part('targets', parts.targets).length" :total="parts.targets.length" :step="step" @more="limits.targets += step" />
        </div>
        <div v-if="parts.attackers.length">
          <div class="subtitle-2">Unit classes that fired <span class="caption text--secondary">{{ count(parts.attackers.length) }}</span></div>
          <wide-table label="Unit classes that fired">
            <table class="battle-table">
              <thead><tr><th scope="col">Class</th><th scope="col" class="text-right">Shots</th><th scope="col" class="text-right">Hits</th><th scope="col" class="text-right">Penetrated</th></tr></thead>
              <tbody>
                <tr v-for="attacker in part('attackers', parts.attackers)" :key="attacker.name" data-attacker :data-name="attacker.name"><td>{{ attacker.name }}</td><td class="text-right">{{ count(attacker.shots) }}</td><td class="text-right">{{ count(attacker.hits) }}</td><td class="text-right">{{ count(attacker.penetrated) }}</td></tr>
              </tbody>
            </table>
          </wide-table>
          <more-rows :shown="part('attackers', parts.attackers).length" :total="parts.attackers.length" :step="step" @more="limits.attackers += step" />
          <div v-if="parts.unsplit" class="caption text--secondary">{{ count(parts.unsplit) }} messages are not listed, since a class name in them holds the word that parts the two classes.</div>
        </div>
        <div v-if="parts.formations.length">
          <div class="subtitle-2">Formations <span class="caption text--secondary">{{ count(parts.formations.length) }}, linked by name</span></div>
          <wide-table label="Formations">
            <table class="battle-table">
              <thead><tr><th scope="col">Formation name</th><th scope="col" class="text-right">Units lost</th><th scope="col" class="text-right">Credited to the formation</th></tr></thead>
              <tbody>
                <tr v-for="formation in part('formations', parts.formations)" :key="formation.name" data-formation :data-name="formation.name"><td>{{ formation.name }}</td><td class="text-right">{{ rangeOf(formation.lost) }}</td><td class="text-right">{{ rangeOf(formation.credited) }}</td></tr>
              </tbody>
            </table>
          </wide-table>
          <more-rows :shown="part('formations', parts.formations).length" :total="parts.formations.length" :step="step" @more="limits.formations += step" />
          <div class="caption text--secondary mt-1">Formations that share a name are one row. A range covers every way a list of several classes can be read.<template v-if="parts.wiped"> {{ count(parts.wiped) }} element {{ parts.wiped === 1 ? 'message reports' : 'messages report' }} a formation lost whole, for which the game writes no formation loss.</template></div>
        </div>
      </div>
    </div>

    <div v-else-if="view === 'checks'" data-part="checks">
      <wide-table label="Cross-checks">
        <table class="battle-table">
          <thead><tr><th scope="col">Figure</th><th scope="col" class="text-right">Shown</th><th scope="col">Compared with</th><th scope="col" class="text-right">Total</th><th scope="col">Agreement</th></tr></thead>
          <tbody>
            <tr v-for="check in battle.checks" :key="`${check.id}-${check.type}`" data-check :data-id="check.id" :data-type="check.type" :data-relation="check.relation">
              <td>{{ figureNames[check.id] }}</td>
              <td class="text-right">{{ count(battle.figures[check.id]) }}</td>
              <td>{{ typeNames[check.type] }}</td>
              <td class="text-right">{{ rangeOf(check) }}</td>
              <td>{{ agreementText[check.relation] }}</td>
            </tr>
          </tbody>
        </table>
      </wide-table>
      <div class="caption text--secondary mt-1">A range covers every way a list of several classes can be read, since a class name may itself hold a count.</div>
    </div>

    <div v-else-if="view === 'other'" data-part="other">
      <div v-if="!others" class="text--secondary" role="status">Reading the logs of the other races.</div>
      <div v-else-if="others.failed" role="status" data-other-failed>The logs of the other races could not be read: {{ others.failed }}</div>
      <div v-else-if="!others.sides.length" class="text--secondary" data-other-none>No other race's log in the open save holds ground combat messages for these increments and this system.</div>
      <template v-else>
        <div v-for="side in others.sides" :key="side.RaceID" class="battle-side" data-side :data-race="side.RaceID" :data-lost="side.lost" :data-state="side.coverage.state">
          <div class="subtitle-2">{{ side.name }} <span class="caption text--secondary">from its own log in the open save</span></div>
          <div>Units lost (linked by name): <span class="font-weight-medium">{{ side.lost === null ? 'No report' : count(side.lost) }}</span><span v-if="side.listed && side.listed.low !== null" class="text--secondary"> · losses summaries {{ rangeOf(side.listed) }}, {{ agreementText[side.listed.relation].toLowerCase() }}</span></div>
          <ground-aside v-if="side.aside" :aside="side.aside" place="of its own log in these increments" :start-year="startYear" />
          <div v-for="(outcome, index) in side.outcomes" :key="index"><span class="text--secondary">{{ date(outcome.time) }}</span> {{ outcome.message }}</div>
          <div>Coverage: {{ stateText[side.coverage.state] }}</div>
          <ul v-if="side.coverage.reasons.length" class="battle-reasons"><li v-for="reason in side.coverage.reasons" :key="reason" :data-reason="reason">{{ partialText[reason] }}.</li></ul>
        </div>
        <div v-if="comparison" class="mt-2" data-comparison>Credited by ground forces: {{ reported(battle.figures.ground) }}. Credited by supporting ships: {{ reported(battle.figures.orbital) }}. Reported lost by {{ comparison.name }}: {{ count(comparison.lost) }}. <span class="text--secondary">Mixed certainty: the credits are certain, the loss is linked by name, and credits can exceed it because they count every killing hit.</span></div>
      </template>
    </div>

    <div v-else data-part="messages">
      <div class="battle-filters">
        <v-select v-model="messageType" :items="typeOptions" label="Message type" dense outlined hide-details class="battle-filter" />
        <v-select v-model="messageIncrement" :items="incrementOptions" label="Increment" dense outlined hide-details class="battle-filter" />
      </div>
      <log-messages :rows="messages" :type-names="typeLabels" :start-year="startYear" />
    </div>
  </div>
</template>

<script>
import { mapGetters } from 'vuex'

import ChartCanvas from '../charts/ChartCanvas.vue'
import SeriesKey from '../charts/SeriesKey.vue'
import { chartTheme } from '../charts/theme'
import WideTable from '../page/WideTable.vue'
import countFormat from '../../mixins/count-format'
import { activeAppearance } from '../../utilities/appearance'
import { AGREEMENT_TEXT, GROUND_TYPES, PARTIAL_TEXT, ROUNDS_TEXT, TYPE_LABELS, TYPE_NAMES, battleParts, messageRows, otherSide, readOtherLog, readOtherRaces } from '../../utilities/ground-battles'
import { gameDateText } from '../../utilities/history-milestones'
import { STATE_TEXT } from '../../utilities/log-diagnostics'
import { pacer } from '../../utilities/log-record'
import { rangeFigure, rangeText } from '../../utilities/math'
import { failureWords } from '../../utilities/provenance'
import EventsButton from './EventsButton.vue'
import GroundAside from './GroundAside.vue'
import LogMessages from './LogMessages.vue'
import MoreRows from './MoreRows.vue'

const VIEWS = [{ value: 'timeline', text: 'Timeline' }, { value: 'forces', text: 'Forces' }, { value: 'checks', text: 'Cross-checks' }, { value: 'messages', text: 'Messages' }]
// The order an increment's messages are listed in, since the log keeps none: the outcome and the summaries before the reports they sum up.
const READING_ORDER = [75, 300, 303, 330, 302, 306, 309, 307, 308, 301, 304, 305, 314, 299]
// The rows a table shows at first, and how many more each request adds.
const ROWS = 12
const STEP = 50
const FIGURE_NAMES = { lost: 'Units lost', ground: 'Enemy units credited destroyed (ground)', orbital: 'Enemy units credited destroyed (orbital)' }

// One ground battle of the Game Log in full (utilities/ground-battles.js `battleParts`): its increments, the forces its messages name, how its summaries agree, and the messages themselves. `opponent` is the race its class names point at (`opponentOf`) or null, `asked` a request from the battle's row to list its messages in no total ({ id: 'aside' | 'shared', run }), `period` the game's time between two rounds, `window` the save's log window. With computer-run empires shown in Settings, another race's own messages of the same increments can be read beside it; nothing of them is stored.
export default {
  components: { ChartCanvas, EventsButton, GroundAside, LogMessages, MoreRows, SeriesKey, WideTable },
  mixins: [countFormat],
  props: {
    battle: { type: Object, required: true },
    opponent: { type: Object, default: null },
    asked: { type: Object, default: null },
    period: { type: Number, required: true },
    window: { type: Object, default: null },
    startYear: { type: Number, required: true },
  },
  data() {
    return { view: 'timeline', messageType: 0, messageIncrement: 0, spying: false, limits: { increments: ROWS, targets: ROWS, attackers: ROWS, formations: ROWS }, step: STEP, others: null, run: 0, stateText: STATE_TEXT, partialText: PARTIAL_TEXT, agreementText: AGREEMENT_TEXT, typeNames: TYPE_NAMES, typeLabels: TYPE_LABELS, figureNames: FIGURE_NAMES }
  },
  computed: {
    ...mapGetters(['database', 'GameID', 'GameTime', 'RaceID']),

    views() {
      return this.spying ? [...VIEWS.slice(0, 3), { value: 'other', text: 'Other side' }, VIEWS[3]] : VIEWS
    },

    parts() {
      return battleParts(this.battle)
    },

    // Every message of the battle's increments and system, the ones in no total among them, newest first.
    everyMessage() {
      return Object.freeze([...this.battle.rows, ...this.battle.left].sort((a, b) => b.increment[0] - a.increment[0] || READING_ORDER.indexOf(a.type) - READING_ORDER.indexOf(b.type)))
    },

    messages() {
      return messageRows(this.everyMessage.filter((row) => (!this.messageType || row.type === this.messageType) && (!this.messageIncrement || row.increment[0] === this.messageIncrement)))
    },

    typeOptions() {
      const counts = new Map()

      this.everyMessage.forEach((row) => counts.set(row.type, (counts.get(row.type) || 0) + row.copies))

      return [{ value: 0, text: 'Every type' }, ...GROUND_TYPES.filter((type) => counts.has(type)).map((type) => ({ value: type, text: `${TYPE_NAMES[type]} (${this.count(counts.get(type))})` }))]
    },

    incrementOptions() {
      return [{ value: 0, text: 'Every increment' }, ...this.battle.increments.map((increment) => ({ value: increment.id, text: this.date(increment.end) }))]
    },

    theme() {
      return chartTheme(activeAppearance())
    },

    // The bars, a reported 0 kept visible as a sliver.
    bars() {
      const { increments } = this.battle

      return ['lost', 'ground', 'orbital'].filter((id) => this.battle.figures[id] !== null).map((id) => ({ label: FIGURE_NAMES[id], data: increments.map((increment) => increment[id]), backgroundColor: this.theme.categorical[{ lost: 0, ground: 1, orbital: 2 }[id]], borderRadius: 2, minBarLength: 2 }))
    },

    // Whether an increment has no losses report, which must not read as no losses.
    unreported() {
      return this.battle.increments.some((increment) => increment.lost === null)
    },

    chart() {
      const { increments } = this.battle
      const marks = { type: 'line', label: 'No losses report', data: increments.map((increment) => (increment.lost === null ? 0 : null)), showLine: false, clip: false, pointStyle: 'crossRot', pointRadius: 5, pointHoverRadius: 5, pointBorderWidth: 2, borderColor: this.theme.inkMuted, backgroundColor: this.theme.inkMuted }

      return { labels: increments.map((increment) => this.date(increment.end).slice(0, 16)), datasets: this.unreported ? [...this.bars, marks] : this.bars }
    },

    chartOptions() {
      return { scales: { x: { offset: true, grid: { display: false }, ticks: { maxRotation: 0, maxTicksLimit: 8 } }, y: { beginAtZero: true, ticks: { precision: 0, callback: (value) => this.count(value) } } }, plugins: { tooltip: { callbacks: { label: ({ dataset, raw }) => (dataset.type === 'line' ? dataset.label : `${dataset.label}: ${this.count(raw)}`) } } } }
    },

    // The loss the opponent logged, to stand beside the two credits, only where the body is named, one other race logged ground combat there and it reports a loss: another attacker's credit would be missing. The credits are never added up: a missing report would count as 0.
    comparison() {
      const sides = this.others && this.others.sides ? this.others.sides : []
      const { ground, orbital } = this.battle.figures

      return this.battle.name !== null && sides.length === 1 && sides[0].lost !== null && (ground !== null || orbital !== null) ? { name: sides[0].name, lost: sides[0].lost } : null
    },
  },
  watch: {
    view() {
      this.readOthers()
    },
    // The same battle read again (a new copy of the save) may hold other increments.
    battle() {
      this.others = null
      this.messageIncrement = this.battle.increments.some((increment) => increment.id === this.messageIncrement) ? this.messageIncrement : 0
      this.readOthers()
    },
  },
  created() {
    // Set on Settings, which is another page.
    this.spying = this.config.get('spyNPR', false) === true
  },
  beforeDestroy() {
    this.run++
  },
  methods: {
    async readOthers() {
      if (this.view !== 'other' || !this.spying || this.others) {
        return
      }

      const run = ++this.run
      const { database, GameID, RaceID, GameTime, battle, period, window } = this
      const pause = pacer(() => run !== this.run)
      let others

      try {
        const sides = []

        for (const race of await readOtherRaces(database, GameID, RaceID, battle)) {
          const log = await readOtherLog(database, { GameID, RaceID: race.RaceID, GameTime, window, period, pause })

          if (log.failed) {
            throw log.failed
          }

          const side = log.record ? otherSide(battle, { ...log, period }) : null

          if (side) {
            sides.push({ ...race, ...side })
          }
        }

        others = { sides, failed: null }
      } catch (error) {
        others = { sides: null, failed: failureWords(error) }
      }

      if (run === this.run) {
        this.others = Object.freeze(others)
      }
    },

    showMessages(id) {
      this.messageIncrement = id
      this.messageType = 0
      this.view = 'messages'
    },

    // The page's own list, narrowed to the battle. The orbital totals carry no system, so a battle that holds some is not narrowed by place.
    showEvents() {
      const types = [...new Set(this.everyMessage.map((row) => row.type))]

      this.$emit('source', { from: this.battle.from, to: this.battle.to, types, system: types.some((type) => type === 309 || type === 330) ? null : this.battle.system })
    },

    // The rows of a table shown now.
    part(id, rows) {
      return rows.slice(0, this.limits[id])
    },

    reported(figure) {
      return figure === null ? 'No report' : this.count(figure)
    },

    date(seconds) {
      return gameDateText(this.startYear, seconds)
    },

    rangeOf(range) {
      return range ? rangeText(range.low, range.high, { format: (value) => rangeFigure(this.count(value)), unknown: '—' }) : '—'
    },

    roundsText({ rounds }) {
      return rounds.count !== null ? `${this.count(rounds.count)} ${rounds.count === 1 ? 'round' : 'rounds'}` : rounds.reason === null ? '—' : `Rounds not observed: ${ROUNDS_TEXT[rounds.reason]}`
    },
  },
}
</script>

<style lang="scss" scoped>
.battle-detail {
  padding: 4px 16px 16px 46px;
}

.battle-notes {
  max-width: 100ch;
  overflow-wrap: anywhere;

  > * + * {
    margin-top: 4px;
  }
}

.battle-reasons {
  margin: 0;
  padding-left: 20px;
}

.battle-tools,
.battle-filters {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px 12px;
  margin: 12px 0;
}

.battle-filter {
  max-width: 300px;
}

.battle-legend {
  display: flex;
  flex-wrap: wrap;
  gap: 4px 16px;
  margin-bottom: 4px;
  font-size: calc(12px * var(--ae-font-scale));
}

.battle-aside,
.battle-estimate {
  margin-top: 4px;
}

.battle-mark {
  margin-right: 4px;
  vertical-align: -1px;
  stroke: var(--ae-muted);
  stroke-width: 2;
}

.battle-count {
  font-size: inherit !important;
  letter-spacing: normal;
}

.battle-columns {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(min(100%, 440px), 1fr));
  gap: 16px 28px;
  margin-top: 12px;
}

.battle-side + .battle-side {
  margin-top: 12px;
}

.battle-table {
  width: 100%;
  border-collapse: collapse;

  th {
    padding: 4px 10px 4px 0;
    font-weight: 500;
    font-size: calc(12px * var(--ae-font-scale));
    color: var(--ae-muted);
    text-align: left;

    &.text-right {
      text-align: right;
    }
  }

  // A name keeps its line; the table scrolls where the names need more than it has.
  td:first-child {
    white-space: nowrap;
  }

  td {
    padding: 3px 10px 3px 0;
    border-top: 1px solid var(--ae-border);
  }

  tfoot td {
    font-weight: 500;
  }
}
</style>
