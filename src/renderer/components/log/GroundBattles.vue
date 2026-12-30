<template>
  <v-card is="page-section" section="log.ground" class="panel ground" data-ground data-summary="Review the ground battles the race's messages report, with what was lost, what was credited destroyed and how far the log covers each." elevation="1" :data-state="pending ? 'pending' : failed ? 'failed' : 'ready'">
    <div class="panel-head">
      <div class="subtitle-2">Ground battles <span v-if="model && model.battles.length" class="caption text--secondary"><span data-ground-count>{{ count(model.battles.length) }}</span> {{ model.battles.length === 1 ? 'battle' : 'battles' }}</span></div>
    </div>
    <section-guide topic="log.ground" />

    <div v-if="pending" class="pa-4 text--secondary" role="status" data-ground-pending>Reading the ground combat messages.</div>
    <div v-else-if="failed" class="pa-4 text--secondary" role="status" data-ground-failed>The ground combat messages could not be read: {{ failed }}</div>
    <template v-else>
      <div v-guide-anchor="'log.ground.coverage'" class="px-4 pb-2 caption text--secondary" data-ground-horizon>
        <span v-if="windowFailure" data-ground-save-failed>The log of the open save could not be read: {{ windowFailure }}.{{ model.horizon ? ' Only what the event archive holds is shown.' : '' }} </span>
        <span v-if="!model.horizon">No read of the log observed any game time, so nothing can be said of ground combat.</span>
        <template v-else>
          <span>{{ model.battles.length ? 'Observed' : 'No ground battle report' }} from <span data-ground-from>{{ day(model.horizon.from) }}</span> to <span data-ground-to>{{ day(model.horizon.to) }}</span>. Before that nothing is known<template v-if="model.horizon.cut !== null">, since the event archive dropped its oldest events</template>.</span>
          <span v-for="(gap, index) in model.horizon.gaps" :key="`gap-${index}`" data-ground-gap> Not observed: {{ day(gap.from) }} to {{ day(gap.to) }}.</span>
          <span v-if="model.horizon.failures.length" data-ground-failures> {{ count(model.horizon.failures.length) }} {{ model.horizon.failures.length === 1 ? 'read' : 'reads' }} of the log failed.</span>
        </template>
      </div>

      <div v-if="model.battles.length" v-guide-anchor="'log.ground.battles'" class="ground-battles">
        <wide-table label="Ground battles">
          <table class="ground-table">
            <colgroup><col v-for="width in widths" :key="width.id" :style="{ width: width.share }"></colgroup>
            <thead>
              <tr>
                <th scope="col">Battle</th>
                <th scope="col">Dates</th>
                <th scope="col" class="text-right">Rounds</th>
                <th scope="col" class="text-right">Units lost<div class="ground-tier">linked by name</div></th>
                <th scope="col" class="text-right">Enemy units credited destroyed (ground)</th>
                <th scope="col" class="text-right">Enemy units credited destroyed (orbital)</th>
                <th scope="col">Coverage</th>
              </tr>
            </thead>
            <tbody>
              <template v-for="battle in shown">
                <tr :key="battle.key" class="ground-row" :class="{ 'ground-row--open': battle.key === opened }" data-battle :data-key="battle.key" :data-kind="battle.kind" :data-identity="battle.identity" @click="toggle(battle)">
                  <td>
                    <div class="ground-place">
                      <v-btn icon x-small :aria-label="`${battle.key === opened ? 'Close' : 'Open'} ${titleOf(battle)}, ${datesOf(battle)}`" :aria-expanded="String(battle.key === opened)" data-battle-toggle @click.stop="toggle(battle)"><v-icon small>{{ battle.key === opened ? 'mdi-chevron-down' : 'mdi-chevron-right' }}</v-icon></v-btn>
                      <div>
                        <div class="ground-name" data-battle-name>{{ titleOf(battle) }}</div>
                        <div class="caption text--secondary">{{ systemOf(battle) }}<page-link v-if="names.systems.has(battle.system)" :to="mapLink(battle)" :name="systemOf(battle)" /></div>
                        <div class="caption" data-battle-opponent :data-known="String(Boolean(opponents.get(battle)))"><template v-if="opponents.get(battle)"><span class="text--secondary">Opponent by class:</span> {{ opponents.get(battle).name }} <span class="text--secondary text-no-wrap">({{ count(opponents.get(battle).matched) }} of {{ count(opponents.get(battle).classes) }})</span></template><span v-else class="text--secondary">Opponent not known</span></div>
                      </div>
                    </div>
                  </td>
                  <td class="ground-dates"><span data-battle-dates>{{ datesOf(battle) }}</span><div v-for="(outcome, index) in battle.outcomes" :key="index" class="caption" data-battle-outcome>{{ outcome.text }}</div></td>
                  <td class="text-right" data-battle-rounds><template v-if="battle.kind !== 'battle'">—</template><template v-else-if="battle.rounds === null">Not observed</template><template v-else>{{ count(battle.rounds) }}<div v-if="battle.unseenRounds" class="ground-tier">{{ count(battle.unseenRounds) }} {{ battle.unseenRounds === 1 ? 'increment' : 'increments' }} not observed</div></template></td>
                  <td v-for="figure in figures" :key="figure" class="text-right" :data-figure="figure" :data-value="battle.figures[figure]"><span v-if="battle.figures[figure] !== null" class="ground-value">{{ count(battle.figures[figure]) }}</span><span v-else class="caption text--secondary">No report</span><div v-if="battle.figures[figure] === 0 && battle.coverage.state !== 'observed'" class="ground-tier" data-battle-observed-zero>observed only</div><template v-if="figure === 'lost'"><button v-for="note in lossNotes(battle)" :key="note.id" type="button" class="ground-note" :data-battle-note="note.id" @click.stop="openLosses(battle, note.id)">{{ note.text }}</button></template></td>
                  <td data-battle-state :data-state="battle.coverage.state" :data-reasons="battle.coverage.reasons.join(' ')"><span class="ground-state" :class="{ 'ground-state--partial': battle.coverage.state !== 'observed' }"><v-icon x-small class="mr-1" :color="battle.coverage.state === 'observed' ? null : 'warning'">{{ battle.coverage.state === 'observed' ? 'mdi-eye-outline' : 'mdi-circle-half-full' }}</v-icon>{{ stateText[battle.coverage.state] }}</span></td>
                </tr>
                <tr v-if="battle.key === opened" :key="`${battle.key}-detail`" class="ground-detail-row">
                  <td colspan="7"><ground-battle-detail :battle="battle" :opponent="opponents.get(battle)" :asked="asked" :period="names.period" :window="rows.logWindow || null" :start-year="startYear" @source="(source) => $emit('source', source)" /></td>
                </tr>
              </template>
            </tbody>
          </table>
        </wide-table>
        <more-rows :shown="shown.length" :total="model.battles.length" :step="step" data-ground-more @more="limit += step" />
      </div>

      <div v-if="model.apart.length || model.boarding" v-guide-anchor="'log.ground.apart'" class="ground-apart">
        <template v-if="model.apart.length">
          <div class="subtitle-2">Messages in no total</div>
          <ul class="ground-list">
            <li v-for="group in model.apart" :key="group.cause" data-apart :data-cause="group.cause" :data-messages="group.messages">
              <div>{{ apartText[group.cause] }}. <span class="text--secondary">{{ count(group.messages) }} {{ group.messages === 1 ? 'message' : 'messages' }}, {{ spanOf(group.from, group.to) }}: {{ typesText(group.types) }}.<template v-if="group.lost !== null"> They report {{ count(group.lost) }} units lost.</template></span> <v-btn x-small text :aria-expanded="String(openCause === group.cause)" data-apart-toggle @click="openCause = openCause === group.cause ? null : group.cause">{{ openCause === group.cause ? 'Hide messages' : 'Show messages' }}</v-btn></div>
              <log-messages v-if="openCause === group.cause" :rows="causeMessages" :type-names="typeLabels" :start-year="startYear" />
            </li>
          </ul>
        </template>
        <div v-if="model.boarding" class="caption text--secondary" :class="{ 'mt-2': model.apart.length }" data-ground-boarding>{{ count(model.boarding) }} boarding {{ model.boarding === 1 ? 'message is' : 'messages are' }} not part of any ground battle.</div>
      </div>
    </template>
  </v-card>
</template>

<script>
import SectionGuide from '../guide/SectionGuide.vue'
import PageLink from '../page/PageLink.vue'
import PageSection from '../page/PageSection.vue'
import WideTable from '../page/WideTable.vue'
import countFormat from '../../mixins/count-format'
import logReading from '../../mixins/log-reading'
import { linkTo } from '../../utilities/deep-links'
import { APART_TEXT, GROUND_TYPES, TYPE_LABELS, TYPE_NAMES, messageRows, opponentOf, readGroundBattles, readGroundNames } from '../../utilities/ground-battles'
import { gameDateText } from '../../utilities/history-milestones'
import { STATE_TEXT } from '../../utilities/log-diagnostics'
import { raceRecord } from '../../utilities/log-record'
import GroundBattleDetail from './GroundBattleDetail.vue'
import LogMessages from './LogMessages.vue'
import MoreRows from './MoreRows.vue'

const STEP = 12

// The columns' shares of the table, fixed so that an opened battle never moves them.
const WIDTHS = [['battle', 28.5], ['dates', 17], ['rounds', 14], ['lost', 10.2], ['ground', 11.3], ['orbital', 11.3], ['coverage', 7.7]].map(([id, share]) => ({ id, share: `${share}%` }))

// The Ground battles panel of the Game Log (utilities/ground-battles.js), worked out as the sections of the log are (mixins/log-reading.js): only for the rows, the archive, the race and the save open now, and not at all while the section is hidden or folded. It emits `source` with the stretch of the log a battle came from.
export default {
  components: { GroundBattleDetail, LogMessages, MoreRows, PageLink, PageSection, SectionGuide, WideTable },
  mixins: [countFormat, logReading('log.ground')],
  props: {
    startYear: { type: Number, required: true },
  },
  data() {
    return { opened: null, asked: null, openCause: null, limit: STEP, step: STEP, widths: WIDTHS, figures: ['lost', 'ground', 'orbital'], stateText: STATE_TEXT, apartText: APART_TEXT, typeLabels: TYPE_LABELS }
  },
  computed: {
    model() {
      return this.reading ? this.reading.model : null
    },

    names() {
      return this.reading ? this.reading.names : null
    },

    shown() {
      const { battles } = this.model
      const at = battles.findIndex((battle) => battle.key === this.opened)

      return battles.slice(0, Math.max(this.limit, at + 1))
    },

    // The messages of the reason opened under Messages in no total.
    causeMessages() {
      const group = this.model.apart.find(({ cause }) => cause === this.openCause)

      return group ? messageRows(group.rows) : []
    },

    opponents() {
      return new Map(this.shown.map((battle) => [battle, opponentOf(battle, this.names.aliens)]))
    },
  },
  watch: {
    // A battle opened by hand stays open when the same race's log is read again.
    source(source, before) {
      if (before.RaceID !== source.RaceID || before.GameID !== source.GameID) {
        this.opened = null
        this.openCause = null
        this.limit = STEP
      }
    },
  },
  methods: {
    async readLog(source, pause) {
      const names = await readGroundNames(source.database, source.GameID, source.RaceID)

      await pause(true)

      return { names, model: await readGroundBattles(raceRecord(GROUND_TYPES, source), { period: names.period, pause }) }
    },

    toggle(battle) {
      this.opened = this.opened === battle.key ? null : battle.key
      this.asked = null
    },

    // Opens a battle with its messages in no total listed; `run` tells a second request from the first.
    openLosses(battle, id) {
      this.opened = battle.key
      this.asked = { id, run: (this.asked ? this.asked.run : 0) + 1 }
    },

    // What a battle's own row says of the losses in no total beside it. Messages that report 0 units lost need no word there.
    lossNotes(battle) {
      const text = (aside, place) => (aside.lost === null ? `${this.count(aside.losses)} loss ${aside.losses === 1 ? 'message' : 'messages'}${place}` : `${this.count(aside.lost)} more${place}`)

      return [['aside', battle.aside, ' in no total'], ['shared', battle.shared, ', also near another battle']].filter(([, aside]) => aside && aside.losses && aside.lost !== 0).map(([id, aside, place]) => ({ id, text: text(aside, place) }))
    },

    titleOf(battle) {
      return battle.name !== null ? battle.name : battle.kind === 'orbital' ? 'Orbital support, body not named' : 'Body not known'
    },

    systemOf(battle) {
      return this.names.systems.get(battle.system) || `System ${battle.system}`
    },

    mapLink(battle) {
      return linkTo.map(battle.system)
    },

    day(seconds) {
      return gameDateText(this.startYear, seconds).slice(0, 10)
    },

    spanOf(from, to) {
      return this.day(from) === this.day(to) ? this.day(from) : `${this.day(from)} to ${this.day(to)}`
    },

    datesOf(battle) {
      return this.spanOf(battle.from, battle.to)
    },

    typesText(types) {
      return types.map(({ type, count }) => `${TYPE_NAMES[type]} (${this.count(count)})`).join(', ')
    },
  },
}
</script>

<style lang="scss" scoped>
.ground {
  .panel-head {
    gap: 8px 20px;
    padding: 10px 56px 10px 16px;
    font-size: inherit;
    line-height: inherit;
  }

  .ground-battles {
    border-top: 1px solid var(--ae-border);
  }

  .ground-table {
    width: 100%;
    min-width: 1040px;
    table-layout: fixed;
    border-collapse: collapse;
    font-size: calc(13px * var(--ae-font-scale));
    font-variant-numeric: tabular-nums;

    > thead > tr > th {
      padding: 8px;
      font-weight: 500;
      font-size: calc(12px * var(--ae-font-scale));
      line-height: 1.3;
      color: var(--ae-muted);
      text-align: left;
      vertical-align: bottom;

      &.text-right {
        text-align: right;
      }
    }

    > tbody > tr > td {
      padding: 8px;
      border-top: 1px solid var(--ae-border);
      vertical-align: top;
    }

    > tbody > .ground-detail-row > td {
      padding: 0;
      border-top: 0;
    }
  }

  .ground-row {
    cursor: pointer;
  }

  .ground-place {
    display: flex;
    align-items: flex-start;
    gap: 6px;
  }

  .ground-name {
    font-weight: 500;
  }

  .ground-note {
    display: block;
    margin-left: auto;
    text-align: right;
    font-size: calc(12px * var(--ae-font-scale));
    color: var(--ae-primary);

    &:hover {
      text-decoration: underline;
    }
  }

  .ground-value {
    font-size: calc(16px * var(--ae-font-scale));
    line-height: 1.25;
  }

  .ground-tier {
    font-weight: 400;
    font-size: calc(12px * var(--ae-font-scale));
    color: var(--ae-muted);
  }

  .ground-state {
    white-space: nowrap;
  }

  .ground-state--partial {
    font-weight: 500;
  }

  .ground-apart {
    border-top: 1px solid var(--ae-border);
    padding: 12px 16px;
  }

  .ground-list {
    margin: 4px 0 0;
    padding-left: 20px;
    font-size: calc(13px * var(--ae-font-scale));

    > li + li {
      margin-top: 6px;
    }
  }
}
</style>
