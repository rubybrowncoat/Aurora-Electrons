<template>
  <v-card is="page-section" section="log.combat" class="panel combat" data-combat data-summary="Add up what the combat messages of an interval report, by launches, point defence, hits and damage." elevation="1" :data-state="pending ? 'pending' : failed ? 'failed' : summary ? summary.state : 'none'">
    <div class="panel-head">
      <div class="subtitle-2">Combat summary <span v-if="summary && summary.messages" class="caption text--secondary"><span data-combat-messages>{{ count(summary.messages) }}</span> {{ summary.messages === 1 ? 'message' : 'messages' }}</span></div>
    </div>
    <section-guide topic="log.combat" />
    <div v-if="window" v-guide-anchor="'log.combat.interval'">
      <div class="combat-controls">
        <v-autocomplete :value="periodKey" :items="periodItems" label="Combat period" hint="A pause of more than a day starts a new period." persistent-hint dense outlined class="combat-period" data-combat-period @change="pickPeriod" />
        <div class="combat-dates">
          <v-text-field :value="inputOf(window.from)" type="datetime-local" step="1" label="From" dense outlined hide-details class="combat-date" data-combat-from @change="(value) => setBound('from', value)" />
          <v-text-field :value="inputOf(window.to)" type="datetime-local" step="1" label="Through" dense outlined hide-details class="combat-date" data-combat-to @change="(value) => setBound('to', value)" />
        </div>
        <v-autocomplete v-model="system" :items="systemItems" label="System" clearable dense outlined hide-details class="combat-system" data-combat-system />
      </div>
      <div class="px-4 pb-2 caption text--secondary" data-combat-follows>{{ followsText }} <v-btn v-if="filterWindow && !following" x-small text data-combat-filters @click="useFilters">{{ sectionHost ? 'Use the Game Log\'s filters' : 'Use the page\'s filters' }}</v-btn></div>
    </div>

    <div v-if="pending" class="pa-4 text--secondary" role="status" data-combat-pending>Reading the combat messages.</div>
    <div v-else-if="failed" class="pa-4 text--secondary" role="status" data-combat-failed>The combat messages could not be read: {{ failed }}.</div>
    <template v-else>
      <div v-if="windowFailure" class="px-4 pb-2 error--text" role="alert" data-combat-window-failed>The log of the open save could not be read: {{ windowFailure }}.{{ reading.horizon ? ' Only what the event archive holds is shown.' : '' }}</div>
      <div v-if="!reading.horizon" class="px-4 pb-2 caption text--secondary" data-combat-none>No read of the log observed any game time, so nothing can be said of combat.</div>
      <div v-else-if="!window" class="px-4 pb-2 caption text--secondary" data-combat-none>No combat message from {{ date(reading.horizon.from) }} to {{ date(reading.horizon.to) }}. Before that nothing is known.</div>
      <template v-if="window">
        <div v-if="!summary" class="pa-4 error--text" role="alert" data-combat-order>From is later than Through.</div>
        <div v-else-if="summary.state === 'unavailable'" class="pa-4 text--secondary" data-combat-unavailable>Nothing observed the log in this interval, so it has no figures. The log and the archive reach from {{ date(reading.horizon.from) }} to {{ date(reading.horizon.to) }}.</div>
        <template v-else>
          <div v-guide-anchor="'log.combat.coverage'" class="combat-coverage">
            <div><span class="combat-state" data-combat-state><v-icon x-small class="mr-1" :color="summary.state === 'observed' ? null : 'warning'">{{ summary.state === 'observed' ? 'mdi-eye-outline' : 'mdi-circle-half-full' }}</v-icon>{{ stateText[summary.state] }}</span><span v-if="summary.state === 'partial'">: no figure is complete, and no rate is given.</span></div>
            <ul v-if="summary.reasons.length || summary.unplaced" class="combat-list">
              <li v-for="reason in summary.reasons" :key="reason" :data-reason="reason">{{ partialText[reason] }}.</li>
              <li v-if="summary.unplaced" data-reason="unplaced">{{ count(summary.unplaced) }} {{ summary.unplaced === 1 ? 'message names' : 'messages name' }} no system and may belong to this one.</li>
            </ul>
            <div class="caption text--secondary" data-combat-scope>The figures cover the combat messages the race recorded and that could be read. The game can leave out attacks on targets already destroyed.</div>
          </div>

          <div v-guide-anchor="'log.combat.figures'">
            <section v-for="group in drawn" :key="group.id" class="combat-group" :data-group="group.id">
              <h3 class="subtitle-2">{{ group.title }}<span v-if="group.repeats" class="caption text--secondary"> · in no figure</span></h3>
              <wide-table v-if="group.rows.length" :label="group.title">
                <table class="combat-table" :class="{ 'combat-table--few': widthsOf(group).few }" :style="widthsOf(group).table">
                  <colgroup><col v-for="(width, index) in widthsOf(group).cols" :key="index" :style="{ width }"><col></colgroup>
                  <thead>
                    <tr>
                      <th scope="col">Messages about</th>
                      <th scope="col" class="text-right">Messages</th>
                      <th v-for="column in group.columns" :key="column.id" scope="col" class="text-right">{{ column.title }}</th>
                      <td aria-hidden="true" />
                    </tr>
                  </thead>
                  <tbody>
                    <template v-for="row in group.rows">
                      <combat-row :key="row.kind" :row="row" :columns="group.columns" :open="opened === row.kind" @toggle="opened = opened === row.kind ? null : row.kind" />
                      <tr v-if="opened === row.kind" :key="`${row.kind}-detail`" class="combat-detail">
                        <td :colspan="group.columns.length + 3"><combat-kind :row="row" :group="group" :scope="summary.scope" :type-names="reading.names.types" :start-year="startYear" @source="show(row.records)" /></td>
                      </tr>
                    </template>
                  </tbody>
                </table>
              </wide-table>
              <div v-if="group.unread" class="caption combat-note" data-combat-group-unread>{{ count(group.unread) }} {{ group.unread === 1 ? 'message' : 'messages' }} of this group could not be read and {{ group.unread === 1 ? 'is' : 'are' }} in no figure or rate.</div>
            </section>
            <div v-if="missing.length || summary.silent.length" class="combat-group">
              <div v-if="missing.length" data-combat-missing>Unknown: {{ missing.join(', ') }}. <span class="text--secondary">No message is there, and a destroyed target or a lost ship can keep them out of the log.</span></div>
              <div v-if="summary.silent.length" data-combat-silent>{{ summary.state === 'observed' ? 'None recorded' : 'No message found, and the log is incomplete' }}: {{ summary.silent.join(', ') }}.</div>
            </div>
          </div>

          <section v-if="summary.unread.events" v-guide-anchor="'log.combat.unread'" class="combat-group" data-combat-unread :data-events="summary.unread.events">
            <h3 class="subtitle-2">Messages not read <span class="caption text--secondary">{{ count(summary.unread.events) }}, in no figure</span></h3>
            <ul class="combat-list">
              <li v-for="entry in summary.unread.reasons" :key="entry.reason" :data-unread="entry.reason" :data-events="entry.events">
                {{ reasonText[entry.reason] }}: {{ count(entry.events) }} <v-btn x-small text :aria-expanded="String(openReason === entry.reason)" data-unread-toggle @click="openReason = openReason === entry.reason ? null : entry.reason">{{ openReason === entry.reason ? 'Hide messages' : 'Show messages' }}</v-btn> <events-button x-small data-unread-source @click="show(entry.records)" />
                <log-messages v-if="openReason === entry.reason" :rows="unreadMessages" :type-names="reading.names.types" :start-year="startYear" />
              </li>
            </ul>
          </section>

          <combat-reports v-if="summary.reports.length" v-guide-anchor="'log.combat.reports'" class="combat-group" :reports="summary.reports" :start-year="startYear" />
        </template>
      </template>
    </template>
  </v-card>
</template>

<script>
import SectionGuide from '../guide/SectionGuide.vue'
import PageSection from '../page/PageSection.vue'
import WideTable from '../page/WideTable.vue'
import countFormat from '../../mixins/count-format'
import logReading from '../../mixins/log-reading'
import persistedView from '../../mixins/persisted-view'
import { gameDateText, gameSecondsOf } from '../../utilities/history-milestones'
import { readArchiveNames } from '../../utilities/log-archive-view'
import { STATE_TEXT } from '../../utilities/log-diagnostics'
import { PARTIAL, REASONS, combatRecord, messageRows, readCombat, summaryOf, tableWidths } from '../../utilities/saturation-view'
import CombatKind from './CombatKind.vue'
import CombatReports from './CombatReports.vue'
import CombatRow from './CombatRow.vue'
import EventsButton from './EventsButton.vue'
import LogMessages from './LogMessages.vue'

const isInterval = (stored) => Boolean(stored) && Number.isFinite(stored.from) && Number.isFinite(stored.to)

// The Combat summary of the Game Log (utilities/saturation-view.js) over the messages mixins/log-reading.js reads. `filters` are the page's own ({ from, to, system }: dates as `YYYY-MM-DD` or '', a SystemID or null), which the section can take over. It emits `source` with the stretch of the log a row came from.
export default {
  components: { CombatKind, CombatReports, CombatRow, EventsButton, LogMessages, PageSection, SectionGuide, WideTable },
  mixins: [
    countFormat,
    logReading('log.combat'),
    persistedView({
      // The interval picked, in game seconds and with both ends in it, or null for the newest combat period.
      interval: { key: 'logCombatInterval', default: null, scope: 'race', normalise: (stored) => (isInterval(stored) ? { from: stored.from, to: stored.to } : null) },
      system: { key: 'logCombatSystem', default: null, scope: 'race', normalise: (stored) => (Number.isInteger(stored) ? stored : null) },
    }),
  ],
  props: {
    startYear: { type: Number, required: true },
    filters: { type: Object, default: () => ({ from: '', to: '', system: null }) },
  },
  data() {
    return { opened: null, openReason: null, stateText: STATE_TEXT, partialText: PARTIAL, reasonText: REASONS }
  },
  computed: {
    // Whether the interval and the system are already those the page is filtered by.
    following() {
      const { interval, system, filterWindow } = this

      return Boolean(interval && filterWindow) && interval.from === filterWindow.from && interval.to === filterWindow.to && system === filterWindow.system
    },

    // What the figures are of, in words, and on a custom page the filters of the Game Log, which are not in view there.
    followsText() {
      const { from, to } = this.window
      const own = `${this.interval ? 'Interval' : 'Newest combat period'}: ${this.date(from)} to ${this.date(to)}, ${this.placeText(this.system)}.`

      if (!this.sectionHost || !this.filterWindow) {
        return own
      }

      return this.following ? `${own} The Game Log is filtered to the same.` : `${own} The Game Log is filtered to ${this.date(this.filterWindow.from)} to ${this.date(this.filterWindow.to)}, ${this.placeText(this.filterWindow.system)}, which this section does not follow by itself.`
    },

    // The interval shown, or null while there is no combat message to show one of.
    window() {
      const [newest] = this.reading ? this.reading.periods : []

      return newest ? this.interval || { from: newest.from, to: newest.to } : null
    },

    // What the interval's messages add to, or null where its start is after its end. Time after the open save has not been played, so it is no gap, and an interval that lies wholly in it was not observed.
    summary() {
      const { reading, window, system } = this

      if (!window || window.from > window.to) {
        return null
      }

      return summaryOf(reading, { from: window.from - 1, to: Math.min(window.to, Math.max(this.GameTime, reading.horizon.to)), system })
    },

    // The groups with something to show, and the kinds the losses may have kept out of the log, in one line for all groups.
    drawn() {
      return this.summary.groups.filter((group) => group.rows.length || group.unread)
    },

    missing() {
      return this.summary.groups.flatMap((group) => group.missing)
    },

    // The unread messages of the reason that is open. Kept, so a list shown further stays so while the rest of the section changes.
    unreadMessages() {
      const entry = this.summary && this.summary.unread ? this.summary.unread.reasons.find(({ reason }) => reason === this.openReason) : null

      return entry ? messageRows(entry.records) : []
    },

    periodItems() {
      const items = this.reading.periods.map((period) => ({ value: this.keyOf(period), text: `${this.date(period.from)} to ${this.date(period.to)} (${this.count(period.events)})` }))

      return this.periodKey && !items.some(({ value }) => value === this.periodKey) ? [{ value: this.periodKey, text: 'Own interval' }, ...items] : items
    },

    periodKey() {
      return this.window ? this.keyOf(this.window) : null
    },

    systemItems() {
      const ids = new Set(this.reading.records.map(({ SystemID }) => SystemID).filter(Boolean))

      if (this.system !== null) {
        ids.add(this.system)
      }

      return [...ids].map((id) => ({ value: id, text: this.systemName(id) })).sort((a, b) => a.text.localeCompare(b.text))
    },

    // The page's dates and system as an interval, or null when it filters by neither. A date left open is the end of what was observed.
    filterWindow() {
      const { from, to, system } = this.filters

      if (!this.reading || !this.reading.horizon || !(from || to || system)) {
        return null
      }

      const [start, end] = [from ? gameSecondsOf(this.startYear, from) : null, to ? gameSecondsOf(this.startYear, `${to} 23:59:59`) : null]

      return { from: start && start.ok ? start.seconds : this.reading.horizon.from, to: end && end.ok ? end.seconds : this.reading.horizon.to, system: system || null }
    },
  },
  watch: {
    RaceID() {
      this.opened = null
      this.openReason = null
    },
  },
  methods: {
    async readLog(source, pause) {
      const { database, GameID, RaceID } = source
      const record = combatRecord(source)
      const names = record ? await readArchiveNames(database, GameID, RaceID, record) : { types: new Map(), systems: new Map() }

      await pause(true)

      return Object.freeze({ ...await readCombat(record, { pause }), names })
    },

    systemName(id) {
      return this.reading.names.systems.get(id) || `System ${id}`
    },

    placeText(id) {
      return id === null ? 'every system' : this.systemName(id)
    },

    widthsOf(group) {
      return tableWidths(group.columns.length + 1)
    },

    keyOf({ from, to }) {
      return `${from}-${to}`
    },

    pickPeriod(key) {
      const at = this.reading.periods.findIndex((period) => this.keyOf(period) === key)

      if (at !== -1) {
        // The newest period is kept as "the newest", so a later save shows the fighting since.
        this.interval = at === 0 ? null : { from: this.reading.periods[at].from, to: this.reading.periods[at].to }
      }
    },

    setBound(bound, value) {
      const typed = gameSecondsOf(this.startYear, String(value || '').replace('T', ' '))

      if (typed.ok) {
        this.interval = { ...this.window, [bound]: typed.seconds }
      }
    },

    useFilters() {
      const { from, to, system } = this.filterWindow

      this.interval = { from, to }
      this.system = system
    },

    // The place of a set of messages in the page's list: their time, their types and, when all of them are of one, their system.
    show(records) {
      const systems = [...new Set(records.map(({ SystemID }) => SystemID))]
      const times = records.map(({ Time }) => Time)

      this.$emit('source', { from: times.reduce((a, b) => Math.min(a, b)), to: times.reduce((a, b) => Math.max(a, b)), types: [...new Set(records.map(({ type }) => type))], system: systems.length === 1 && systems[0] ? systems[0] : null })
    },

    date(seconds) {
      return gameDateText(this.startYear, seconds)
    },

    inputOf(seconds) {
      return this.date(seconds).replace(' ', 'T')
    },
  },
}
</script>

<style lang="scss" scoped>
.combat {
  .panel-head {
    flex-wrap: wrap;
    gap: 8px 20px;
    padding: 10px 56px 10px 16px;
    font-size: inherit;
    line-height: inherit;
  }

  .combat-controls {
    display: flex;
    flex-wrap: wrap;
    align-items: flex-start;
    gap: 8px;
    padding: 4px 16px 6px;
  }

  .combat-period {
    flex: 0 1 26.875rem;
  }

  // The two ends of the interval stay together while there is room for both.
  .combat-dates {
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
  }

  .combat-date {
    flex: 0 0 13.125rem;
  }

  .combat-system {
    flex: 1 1 240px;
    max-width: 420px;

    ::v-deep input {
      text-overflow: ellipsis;
    }
  }

  .combat-coverage,
  .combat-group {
    border-top: 1px solid var(--ae-border);
    padding: 12px 16px;
    font-size: calc(13px * var(--ae-font-scale));
  }

  .combat-state {
    font-weight: 500;
  }

  .combat-list {
    margin: 4px 0;
    padding-left: 20px;
  }

  .combat-note {
    margin-top: 6px;
  }
}
</style>

<style lang="scss">
.combat-table {
  --combat-name: calc(var(--combat-base) * var(--ae-font-scale));

  width: 100%;
  table-layout: fixed;
  border-collapse: collapse;
  font-size: calc(13px * var(--ae-font-scale));
  font-variant-numeric: tabular-nums;

  > thead > tr > th {
    padding: 6px 12px 6px 0;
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

  // An opened row's parts stand in the columns of the row itself.
  > tbody > tr.combat-detail > td {
    padding: 0 0 12px;
    border-top: 0;
  }

  > tbody > tr > td,
  > tbody > tr > th {
    padding: 6px 12px 6px 0;
    border-top: 1px solid var(--ae-border);
    text-align: left;
    vertical-align: top;

    &.text-right {
      text-align: right;
    }
  }

  // The names of a row's parts stand under its own name.
  &--parts > thead > tr > th:first-child,
  &--parts > tbody > tr > th {
    padding-left: 26px;
  }
}

// Where the panel has room for it at the text size in force, the names stand on one line.
@container (min-width: 68.75rem) {
  .combat-table--few {
    --combat-name: calc(380px * var(--ae-font-scale));
  }
}

@container (min-width: 93.75rem) {
  .combat-table {
    --combat-name: calc(380px * var(--ae-font-scale));
  }
}
</style>
