<template>
  <div class="attack-statistics">
    <div v-if="!outcome.completed" class="caption warning--text">No complete {{ outcome.b ? 'pairs' : 'trials' }}. The outcome for the target is unknown.</div>
    <template v-else>
      <div class="body-2 font-weight-medium">Target outcomes</div>
      <div v-if="outcome.incomplete" class="caption warning--text">Only {{ outcome.b ? 'pairs in which both attacks finished' : 'trials that finished' }} before the stop count. This can bias the figures. They do not estimate the chance of survival.</div>
      <div class="armour-ledger" tabindex="0" role="region" aria-label="Target outcomes and trial counts">
        <table>
          <thead>
            <tr>
              <th scope="col">Outcome</th>
              <th v-for="column in columns" :key="column.name" scope="col">{{ column.name }}</th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="(row, index) in outcome.a.rows" :key="row.id">
              <th scope="row">{{ row.label }}</th>
              <td v-for="column in columns" :key="column.name">
                <template v-if="column.rows[index].denominator">
                  <span :class="{ 'font-weight-medium': column.change }">{{ value(column.rows[index], column.change) }}</span>
                  <span class="caption text--secondary"> · {{ exposure(column.rows[index], column.change) }}</span>
                  <div v-if="column.rows[index].low !== null" class="caption text--secondary">{{ interval(column.rows[index]) }}</div>
                </template>
                <span v-else class="text--secondary">{{ column.change ? 'No comparison' : 'None recorded (0 / 0)' }}</span>
              </td>
            </tr>
          </tbody>
        </table>
      </div>
      <div class="caption text--secondary">All direct hits count, even if the first destroys the target. Each incoming salvo counts once, including its later stages and repeat attacks. Component losses include failed mounts and copies repaired later.</div>
      <div v-if="outcome.b" class="caption text--secondary">Rate changes are in percentage points (pp). The change in average losses is in components per trial. A range for a change requires at least two trials with the relevant shots or salvos on each side.</div>
      <div v-if="outcome.completed > 1 && !outcome.incomplete" class="caption text--secondary">Approximate 95% intervals group shots and salvos by trial. Small samples give less reliable ranges. Where a mean or paired change shows no variation, the sampling error cannot be estimated.</div>
      <div v-else-if="!outcome.incomplete" class="caption text--secondary">One {{ outcome.b ? 'pair' : 'trial' }} gives no estimate of sampling error.</div>
    </template>
  </div>
</template>

<script>
import countFormat from '../../mixins/count-format'
import { figureText, rangeFigure, rangeText } from '../../utilities/math'

export default {
  name: 'AttackStatistics',
  mixins: [countFormat],
  props: { outcome: { type: Object, required: true } },
  computed: {
    columns() {
      const { a, b, differences } = this.outcome
      if (!b) return [{ name: 'Result', rows: a.rows }]

      return [{ name: 'A', rows: a.rows }, { name: 'B', rows: b.rows }, { name: 'B minus A', rows: differences, change: true }]
    },
  },
  methods: {
    exposure(row, change) {
      if (change) return `${this.count(row.denominator)} ${row.denominator === 1 ? 'pair' : 'pairs'}`

      return `${this.count(row.numerator)} / ${this.count(row.denominator)}`
    },
    figure(value, unit) {
      const amount = unit === 'mean' ? value : value * 100
      const suffix = unit === 'mean' ? '' : unit === 'difference' ? ' pp' : '%'
      const decimals = Math.abs(amount) < 0.01 && amount ? Math.ceil(-Math.log10(Math.abs(amount))) + 1 : 2
      const number = unit === 'probability' && amount < 100 && amount >= 99.995 ? '>99.99' : this.count(amount, decimals)

      return rangeFigure(number, { unit: suffix, negative: value < 0 })
    },
    value(row, change) {
      return `${change && row.value > 0 ? '+' : ''}${figureText(this.figure(row.value, row.unit))}`
    },
    interval(row) {
      return rangeText(row.low, row.high, { format: (value) => this.figure(value, row.unit) })
    },
  },
}
</script>

<style>
.attack-statistics { margin: 16px 0; min-width: 0; font-variant-numeric: tabular-nums; }
.attack-setup .attack-statistics .armour-ledger { margin: 4px 0 8px; max-height: 420px; }
.attack-statistics .armour-ledger:focus-visible { outline: 2px solid currentColor; outline-offset: 2px; }
.attack-setup .attack-statistics .armour-ledger th:first-child { text-align: left; min-width: 144px; white-space: normal; }
.attack-statistics .armour-ledger tbody th { position: static; font-weight: 400; }
.attack-setup .attack-statistics .armour-ledger :is(td, th):not(:first-child) { text-align: right; }
</style>
