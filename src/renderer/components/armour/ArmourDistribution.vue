<template>
  <div class="distribution" data-armour-distribution>
    <div class="run-line body-2" role="status" data-sample-status>
      <strong>{{ status }}: {{ count(outcome.counts.evaluated) }} of {{ count(input.count) }} {{ input.b ? 'paired ' : '' }}{{ input.count === 1 ? 'trial' : 'trials' }}</strong>
      <span class="caption">Seed {{ input.seed }}</span>
      <span class="caption">Model {{ input.model }}</span>
      <span class="caption">Stream {{ input.stream }}</span>
    </div>
    <div v-if="!result || !result.a" class="body-2 mt-1">No estimates available.</div>
    <template v-else>
      <v-simple-table dense data-sample-summary>
        <thead>
          <tr>
            <th scope="col">Sample estimates</th>
            <th v-for="side in sides" :key="side" scope="col" class="text-right">{{ result.b ? side.toUpperCase() : 'Result' }}</th>
            <th v-if="result.b" scope="col" class="text-right">B − A</th>
          </tr>
        </thead>
        <tbody>
          <tr v-for="(label, key) in events" :key="key" :data-sample-metric="key">
            <th scope="row" class="text-left py-2">
              {{ label }}
              <div class="caption text--secondary">95% Wilson interval</div>
            </th>
            <td v-for="side in sides" :key="side" :data-sample-side="side" class="text-right py-2">
              <strong>{{ count(100 * result[side][key].value, 3) }}%</strong> ({{ count(result[side][key].events) }})
              <div class="caption text--secondary">{{ interval(result[side][key]) }}</div>
            </td>
            <td v-if="result.b" data-sample-delta class="text-right py-2">
              {{ signed(100 * result.delta[key].value, 3) }} pp
              <div class="caption text--secondary">Paired SE: {{ standardError(result.delta[key]) }} · Discordant pairs: {{ count(result.delta[key].discordant) }}</div>
            </td>
          </tr>
          <tr data-sample-metric="mean">
            <th scope="row" class="text-left">Mean grid penetration (points)</th>
            <td v-for="side in sides" :key="side" class="text-right">{{ count(result[side].mean, 5) }}</td>
            <td v-if="result.b" data-sample-delta class="text-right">{{ signed(result.delta.mean, 5) }}</td>
          </tr>
          <tr v-for="(points, rank) in result.a.percentiles" :key="rank" :data-sample-percentile="rank">
            <th scope="row" class="text-left">P{{ rank }} grid penetration (points)</th>
            <td class="text-right">{{ count(points) }}</td>
            <td v-if="result.b" class="text-right">{{ count(result.b.percentiles[rank]) }}</td>
            <td v-if="result.b" data-sample-delta class="text-right">{{ signed(result.delta.percentiles[rank]) }}</td>
          </tr>
          <tr v-if="hasUnarmouredBypass" data-sample-metric="unarmoured-bypass">
            <th scope="row" class="text-left">Unarmoured bypass (points)</th>
            <td v-for="side in sides" :key="side" class="text-right">{{ count(unarmouredBypassOf(side)) }}</td>
            <td v-if="result.b" data-sample-delta class="text-right">{{ signed(unarmouredBypassOf('b') - unarmouredBypassOf('a')) }}</td>
          </tr>
          <tr data-sample-metric="electronic-bypass">
            <th scope="row" class="text-left">Electronic bypass (points)</th>
            <td v-for="side in sides" :key="side" class="text-right">{{ count(electronicBypassOf(side)) }}</td>
            <td v-if="result.b" data-sample-delta class="text-right">{{ signed(electronicBypassOf('b') - electronicBypassOf('a')) }}</td>
          </tr>
        </tbody>
      </v-simple-table>
      <div class="caption text--secondary mt-1">Counts in brackets are trials with the event. Percentiles use the nearest rank.<span v-if="result.b"> Differences and paired standard errors (SE) for probabilities are in percentage points (pp).</span> This calculation stops at the hull and does not allocate component losses, extra intensity damage, repairs or ship survival. A breach opens a hole and is not itself internal damage.</div>
      <details class="mt-2" data-sample-histogram @toggle="expanded = $event.target.open">
        <summary class="text-subtitle-2 py-1">Grid penetration histogram · {{ result.b ? 'Pairs' : 'Trials' }}: {{ count(result.completed) }}</summary>
        <v-simple-table v-if="expanded" dense>
          <thead>
            <tr>
              <th scope="col">Points</th>
              <th v-for="side in sides" :key="side" class="text-right" scope="col">{{ result.b ? `${side.toUpperCase()} trials` : 'Trials' }}</th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="bin in visibleBins" :key="bin[0]" :data-sample-bin="bin[0]">
              <th scope="row" class="text-left">{{ count(bin[0]) }}</th>
              <td v-for="(side, index) in sides" :key="side" :data-sample-side="side" class="text-right frequency">
                <div class="bar-line">
                  <span aria-hidden="true"><i class="primary" :style="{ width: `${100 * bin[index + 1] / result.completed}%` }" /></span>
                  {{ count(bin[index + 1]) }}
                </div>
              </td>
            </tr>
          </tbody>
        </v-simple-table>
        <v-pagination v-if="expanded && pages > 1" v-model="page" :length="pages" :total-visible="5" />
      </details>
    </template>
  </div>
</template>

<script>
import countFormat from '../../mixins/count-format'
import { rangeFigure, rangeText } from '../../utilities/math'
import { TERMINATION } from '../../utilities/search-run'

const pageSize = 8
const events = { breach: 'Any newly breached column', penetration: 'Any grid penetration' }

export default {
  name: 'ArmourDistribution',
  mixins: [countFormat],
  props: { outcome: { type: Object, required: true } },
  data: () => ({ page: 1, expanded: false, events }),
  computed: {
    input() { return this.outcome.descriptor.input },
    result() { return this.outcome.result },
    status() {
      if (!this.outcome.incomplete) return 'Complete'
      const reason = this.outcome.termination === TERMINATION.TIME_BUDGET ? 'time limit reached' : this.outcome.status

      return `Incomplete (${reason})`
    },
    sides() { return this.result.b ? ['a', 'b'] : ['a'] },
    hasUnarmouredBypass() {
      return this.unarmouredBypassOf('a') > 0 || (this.result.b && this.unarmouredBypassOf('b') > 0)
    },
    bins() {
      const left = this.result.a.histogram
      if (!this.result.b) return left
      const right = this.result.b.histogram
      const rows = []
      let a = 0
      let b = 0

      while (a < left.length || b < right.length) {
        const points = Math.min(left[a]?.[0] ?? Infinity, right[b]?.[0] ?? Infinity)

        rows.push([points, left[a]?.[0] === points ? left[a++][1] : 0, right[b]?.[0] === points ? right[b++][1] : 0])
      }
      return rows
    },
    pages() { return Math.ceil(this.bins.length / pageSize) },
    visibleBins() { return this.bins.slice((this.page - 1) * pageSize, this.page * pageSize) },
  },
  watch: {
    outcome() { this.page = 1 },
  },
  methods: {
    electronicBypassOf(side) { return this.result[side].electronicBypass ?? this.result[side].bypass },
    unarmouredBypassOf(side) { return this.result[side].bypass - this.electronicBypassOf(side) },
    interval({ low, high }) {
      return rangeText(low, high, { format: (value) => rangeFigure(this.count(100 * value, 4), { unit: '%' }) })
    },
    signed(value, decimals = 0) { return `${value > 0 ? '+' : ''}${this.count(value, decimals)}` },
    standardError({ standardError }) { return standardError === null ? 'unavailable' : `${this.count(100 * standardError, 3)} pp` },
  },
}
</script>

<style scoped>
.distribution {
  font-variant-numeric: tabular-nums;
}
.run-line {
  display: flex;
  flex-wrap: wrap;
  gap: 4px 16px;
  align-items: baseline;
}
summary {
  cursor: pointer;
}
.frequency {
  width: 40%;
}
.bar-line {
  display: grid;
  grid-template-columns: 1fr 8ch;
  align-items: center;
  gap: 8px;
}
.bar-line i {
  display: block;
  height: 8px;
}
</style>
