<template>
  <div data-combat-detail :data-kind="row.kind">
    <div class="combat-kind__bar combat-kind__still">
      <v-btn-toggle v-model="view" dense mandatory>
        <v-btn v-for="by in splits" :key="by" :value="by" small outlined :data-split="by">By {{ splitText[by].toLowerCase() }}</v-btn>
        <v-btn value="messages" small outlined data-split="messages">Messages</v-btn>
      </v-btn-toggle>
      <events-button data-combat-source @click="$emit('source')" />
    </div>
    <log-messages v-if="view === 'messages'" class="combat-kind__still" :rows="messages" :type-names="typeNames" :start-year="startYear" />
    <template v-else>
      <div>
        <table class="combat-table combat-table--parts" :class="{ 'combat-table--few': widths.few }" :style="widths.table">
          <colgroup><col v-for="(width, index) in widths.cols" :key="index" :style="{ width }"><col></colgroup>
          <thead>
            <tr>
              <th scope="col">{{ splitText[view] }}</th>
              <th scope="col" class="text-right">Messages</th>
              <th v-for="column in group.columns" :key="column.id" scope="col" class="text-right">{{ column.title }}</th>
              <td aria-hidden="true" />
            </tr>
          </thead>
          <tbody>
            <combat-row v-for="part in shown" :key="String(part.key)" :row="part" :columns="group.columns" :data-part="part.key === null ? 'unnamed' : part.name"><template v-if="part.key === null"><span class="text--secondary">Not named with certainty</span></template><template v-else-if="view === 'salvo'">Salvo {{ part.name }}<div class="combat-kind__time">{{ date(part.time) }}</div></template><template v-else>{{ part.name }}</template></combat-row>
          </tbody>
        </table>
      </div>
      <more-rows class="combat-kind__still" :shown="shown.length" :total="parts.length" :step="step" @more="limit += step" />
    </template>
  </div>
</template>

<script>
import countFormat from '../../mixins/count-format'
import { gameDateText } from '../../utilities/history-milestones'
import { SPLITS, messageRows, partRow, partsOf, splitsOf, tableWidths } from '../../utilities/saturation-view'
import CombatRow from './CombatRow.vue'
import EventsButton from './EventsButton.vue'
import LogMessages from './LogMessages.vue'
import MoreRows from './MoreRows.vue'

const STEP = 12

// One kind of message of the Combat summary in full: its figures by weapon, attacker, target or salvo, and the messages themselves. `scope` is the summary's, so a part is judged by the losses of the whole interval. It emits `source` to show the messages in the page's list.
export default {
  components: { CombatRow, EventsButton, LogMessages, MoreRows },
  mixins: [countFormat],
  props: {
    row: { type: Object, required: true },
    group: { type: Object, required: true },
    scope: { type: Object, required: true },
    typeNames: { type: Map, required: true },
    startYear: { type: Number, required: true },
  },
  data() {
    return { view: this.group.columns.length ? splitsOf(this.row.records)[0] || 'messages' : 'messages', limit: STEP, step: STEP, splitText: SPLITS }
  },
  computed: {
    widths() {
      return tableWidths(this.group.columns.length + 1)
    },

    splits() {
      return this.group.columns.length ? splitsOf(this.row.records) : []
    },

    parts() {
      return this.view === 'messages' ? [] : partsOf(this.row.records, this.view)
    },

    shown() {
      return this.parts.slice(0, this.limit).map((part) => partRow(this.row.kind, this.group.id, part, this.scope))
    },

    messages() {
      return messageRows(this.row.records)
    },
  },
  watch: {
    view() {
      this.limit = STEP
    },
    // A split the messages of another interval do not allow falls back to one they do.
    splits(splits) {
      if (this.view !== 'messages' && !splits.includes(this.view)) {
        this.view = splits[0] || 'messages'
      }
    },
  },
  methods: {
    date(seconds) {
      return gameDateText(this.startYear, seconds)
    },
  },
}
</script>

<style lang="scss" scoped>
.combat-kind__bar {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px 16px;
  margin-bottom: 6px;
  padding-left: 26px;
}

// What is no table keeps to the panel's width while the table around it scrolls.
.combat-kind__still {
  position: sticky;
  left: 0;
  max-width: 100cqi;
}

.combat-kind__time {
  font-weight: 400;
  font-size: calc(12px * var(--ae-font-scale));
  color: var(--ae-muted);
}
</style>
