<template>
  <section data-combat-reports>
    <h3 class="subtitle-2">Latest report of each ship <span class="caption text--secondary">counted since the counters of the ship were last cleared, not for the interval</span></h3>
    <template v-for="side in sides">
      <div v-if="side.reports.length" :key="side.kind" class="combat-reports__side" :data-side="side.kind">
        <wide-table :label="side.title">
          <table class="combat-table" :class="{ 'combat-table--few': side.widths.few }" :style="side.widths.table">
            <colgroup><col v-for="(width, index) in side.widths.cols" :key="index" :style="{ width }"><col></colgroup>
            <thead>
              <tr>
                <th scope="col">{{ side.title }}</th>
                <th scope="col">Report of</th>
                <th v-for="counter in side.counters" :key="counter" scope="col" class="text-right">{{ counterText[counter] }}</th>
                <td aria-hidden="true" />
              </tr>
            </thead>
            <tbody>
              <tr v-for="line in side.lines" :key="line.key" data-report :data-ship="line.name">
                <th scope="row" class="combat-reports__ship">{{ line.name }}<div v-if="line.destroyed" class="combat-reports__tier">Destroyed. The hits that destroyed it are not in the counters</div><div v-if="line.together > 1" class="combat-reports__tier">One of {{ line.together }} reports at this time, in no known order</div></th>
                <td class="combat-reports__date">{{ date(line.time) }}</td>
                <td v-for="counter in side.counters" :key="counter" class="text-right" :data-counter="counter" :data-value="line.counts[counter]">{{ line.counts[counter] === undefined ? 'Not stated' : count(line.counts[counter], Number.isInteger(line.counts[counter]) ? 0 : 2) }}</td>
                <td aria-hidden="true" />
              </tr>
            </tbody>
          </table>
        </wide-table>
        <more-rows :shown="Math.min(limits[side.kind], side.reports.length)" :total="side.reports.length" :step="step" @more="limits[side.kind] += step" />
      </div>
    </template>
  </section>
</template>

<script>
import WideTable from '../page/WideTable.vue'
import countFormat from '../../mixins/count-format'
import { gameDateText } from '../../utilities/history-milestones'
import { COUNTERS, tableWidths } from '../../utilities/saturation-view'
import MoreRows from './MoreRows.vue'

const STEP = 8

// The widths of a ship's name and of the date of its report.
const WIDTHS = { name: 220, lead: [145] }

// The latest damage report of each ship in the interval (utilities/saturation-view.js `latestReports`), as observations: the counters as the game stated them at that time. Nothing is added over reports or ships. Ships are told apart by name alone.
export default {
  components: { MoreRows, WideTable },
  mixins: [countFormat],
  props: {
    reports: { type: Array, required: true },
    startYear: { type: Number, required: true },
  },
  data() {
    return { limits: { 'ship-report': STEP, 'target-report': STEP }, step: STEP, counterText: COUNTERS }
  },
  computed: {
    sides() {
      return [['ship-report', 'Ships of the race'], ['target-report', 'Targets, under fire from every attacker']].map(([kind, title]) => {
        const reports = this.reports.filter((report) => report.kind === kind)
        const lines = reports.slice(0, this.limits[kind]).flatMap((report) => report.records.map((record) => ({ key: record.key, name: report.name, time: report.time, counts: record.counts, destroyed: record.destroyed, together: report.records.length })))

        // A target's report has the hits alone.
        const counters = Object.keys(COUNTERS).filter((counter) => lines.some(({ counts }) => counts[counter] !== undefined))

        return { kind, title, reports, lines, counters, widths: tableWidths(counters.length, WIDTHS) }
      })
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
.combat-reports__side + .combat-reports__side {
  margin-top: 16px;
}

.combat-reports__ship {
  font-weight: 500;
  min-width: 170px;
}

.combat-reports__date {
  white-space: nowrap;
}

.combat-reports__tier {
  font-weight: 400;
  font-size: calc(12px * var(--ae-font-scale));
  color: var(--ae-muted);
}
</style>
