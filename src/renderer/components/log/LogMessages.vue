<template>
  <div data-messages>
    <ol class="log-messages" aria-label="Messages as logged">
      <li v-for="(row, index) in shown" :key="index" data-message :data-type="row.type">
        <div class="log-messages__head">
          <v-icon small class="mr-1">{{ icons[row.type] || 'mdi-text-box-outline' }}</v-icon>
          <span class="log-messages__type">{{ (typeNames.get(row.type) || '').trim() || `Event type ${row.type}` }}</span>
          <span v-if="row.copies > 1" class="log-messages__chip">{{ count(row.copies) }} identical messages</span>
          <span v-for="chip in row.chips" :key="chip" class="log-messages__chip">{{ chip }}</span>
          <span class="log-messages__date">{{ date(row.time) }} · increment {{ row.increment }}</span>
        </div>
        <div v-if="row.text" class="log-messages__text">{{ row.text }}</div>
        <div v-else class="text--secondary">The game wrote no text.</div>
      </li>
    </ol>
    <more-rows :shown="messagesOf(shown)" :total="messagesOf(rows)" :step="messagesOf(next)" @more="limit += step" />
  </div>
</template>

<script>
import countFormat from '../../mixins/count-format'
import { EVENT_ICONS } from '../../utilities/event-icons'
import { gameDateText } from '../../utilities/history-milestones'
import MoreRows from './MoreRows.vue'

// The rows shown at first, and how many more each request adds.
const ROWS = 12
const STEP = 50

// Messages of the log as the game wrote them, in the order given: a stretch at a time, since a battle can hold thousands. A row is { type, text, copies, time, increment, chips }, identical messages of one increment being one row with their number (the count under the list is of messages, not of rows), and `typeNames` a Map(event type -> name).
export default {
  components: { MoreRows },
  mixins: [countFormat],
  props: {
    rows: { type: Array, required: true },
    typeNames: { type: Map, required: true },
    startYear: { type: Number, required: true },
  },
  data() {
    return { limit: ROWS, step: STEP, icons: EVENT_ICONS }
  },
  computed: {
    shown() {
      return this.rows.slice(0, this.limit)
    },

    next() {
      return this.rows.slice(this.limit, this.limit + this.step)
    },
  },
  watch: {
    rows() {
      this.limit = ROWS
    },
  },
  methods: {
    messagesOf(rows) {
      return rows.reduce((sum, row) => sum + row.copies, 0)
    },

    date(seconds) {
      return gameDateText(this.startYear, seconds)
    },
  },
}
</script>

<style lang="scss" scoped>
.log-messages {
  margin: 6px 0 0;
  padding: 0;
  list-style: none;
  border-top: 1px solid var(--ae-border);
  font-size: calc(13px * var(--ae-font-scale));

  > li {
    padding: 6px 0;
    border-bottom: 1px solid var(--ae-border);
  }
}

.log-messages__head {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 2px 8px;
}

.log-messages__type {
  font-weight: 500;
}

.log-messages__chip {
  border: 1px solid var(--ae-border);
  border-radius: 4px;
  padding: 0 6px;
  font-size: calc(12px * var(--ae-font-scale));
}

.log-messages__date {
  margin-left: auto;
  padding-right: 8px;
  font-size: calc(12px * var(--ae-font-scale));
  font-variant-numeric: tabular-nums;
  color: var(--ae-muted);
}

.log-messages__text {
  overflow-wrap: anywhere;
}
</style>
