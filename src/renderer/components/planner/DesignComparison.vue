<template>
  <span class="design-comparison">
    <v-btn ref="trigger" small text data-compare-open @click="open"><v-icon small left>mdi-compare-horizontal</v-icon>Compare results</v-btn>
    <v-dialog :value="visible" max-width="1500" scrollable aria-label="Compare results" @input="!$event && close()">
      <v-card v-if="visible" data-comparison>
        <v-card-title class="comparison-bar">
          <span>{{ title }}</span>
          <span v-if="imported" class="body-2 text--secondary">Imported · read only</span>
          <v-spacer />
          <v-btn v-if="imported" small text @click="show(live, false)">Current results</v-btn>
          <v-btn ref="openFile" small text retain-focus-on-click :disabled="reading" @click="$refs.file.click()">Open JSON</v-btn>
          <input ref="file" type="file" hidden accept=".json,application/json" aria-label="Design comparison file" @change="readFile">
          <v-btn small text retain-focus-on-click :disabled="!report || reading" @click="download('json')">Export JSON</v-btn>
          <v-btn small text retain-focus-on-click :disabled="!report || reading" @click="download('csv')">Export CSV</v-btn>
          <v-btn icon aria-label="Close comparison" @click="close"><v-icon>mdi-close</v-icon></v-btn>
        </v-card-title>
        <v-divider />
        <v-card-text class="pt-4">
          <v-alert v-if="error" type="error" outlined dense role="alert">{{ error }}</v-alert>
          <template v-if="report">
            <div class="comparison-bar">
              <v-text-field ref="search" v-model="query" class="comparison-search" label="Search results" aria-label="Search results" prepend-inner-icon="mdi-magnify" clearable dense outlined hide-details @input="page = 1" />
              <v-select v-if="origins.length > 1" v-model="origin" class="comparison-origin" label="Source" aria-label="Filter by source" clearable dense outlined hide-details :items="origins" @change="page = 1" />
              <span class="body-2" :class="report.run && report.run.incomplete ? 'warning--text font-weight-medium' : 'text--primary'" data-compare-status>{{ status }}</span>
            </div>
            <div v-for="(line, index) in report.assumptions" :key="index" class="mt-1 caption">{{ line }}</div>
            <div v-if="report.baseline" class="caption mt-2">Changes are relative to {{ report.baseline.name }}. A blank change means one of the figures is unknown.</div>
            <v-simple-table ref="table" dense fixed-header class="comparison-table mt-2">
              <thead>
                <tr>
                  <th scope="col">Design</th>
                  <th v-for="column in columns" :key="column.key" class="text-right" scope="col">{{ column.label }}<span v-if="column.unit"> ({{ column.unit }})</span></th>
                </tr>
              </thead>
              <tbody>
                <tr v-for="row in displayed" :key="row.id" :class="{ 'is-selected-row': selected === row, 'comparison-baseline': report.baseline === row }">
                  <td>
                    <button class="comparison-pick text-left" type="button" :aria-pressed="selected === row" @click="select(row)">
                      <span class="font-weight-medium">{{ row.name }}</span>
                      <span class="d-block caption text--secondary"><template v-if="row === report.baseline">Baseline · </template>{{ row.origin }}</span>
                    </button>
                  </td>
                  <td v-for="{ key } in columns" :key="key" class="text-right">
                    <span :class="{ 'text--secondary': row.fields[key].value === null }">{{ number(row.fields[key].value) }}</span>
                    <span v-if="row.fields[key].value !== null && row.fields[key].status !== 'confirmed'" class="caption text--secondary">{{ row.fields[key].status === 'estimated' ? '≈' : '*' }}</span>
                    <div v-if="row !== report.baseline && report.baseline" class="caption text--secondary comparison-delta">{{ delta(row, key) }}</div>
                  </td>
                </tr>
              </tbody>
            </v-simple-table>
            <div v-if="!view.matches.length" class="body-2 my-3" role="status">{{ report.rows.length ? 'No alternatives match the filters.' : 'No alternatives in this comparison.' }}</div>
            <div class="comparison-bar mt-2">
              <span class="caption">* Assumed · ≈ Estimated</span>
              <v-spacer />
              <span v-if="view.page" data-compare-count>{{ count(view.start + 1) }}–{{ count(view.start + view.rows.length) }} of {{ count(view.matches.length) }}</span>
              <v-btn ref="previous" icon retain-focus-on-click :disabled="view.page <= 1" aria-label="Previous results" @click="changePage(-1)"><v-icon>mdi-chevron-left</v-icon></v-btn>
              <v-btn ref="next" icon retain-focus-on-click :disabled="view.page >= view.pages" aria-label="Next results" @click="changePage(1)"><v-icon>mdi-chevron-right</v-icon></v-btn>
            </div>
            <template v-if="selected">
              <v-divider class="mt-2 mb-3" />
              <div class="comparison-bar">
                <div class="subtitle-1 text--primary">Summary</div>
                <span v-if="report.run" class="caption comparison-id">Design ID: {{ selected.id }}</span>
                <v-spacer />
                <span role="status" class="caption">{{ copyNotice }}</span>
                <v-btn small outlined retain-focus-on-click @click="copy"><v-icon small left>mdi-content-copy</v-icon>Copy summary</v-btn>
              </div>
              <div class="comparison-summary mt-2 body-2 text--primary" data-compare-summary>{{ summary }}</div>
              <details class="mt-3">
                <summary>Basis of the figures</summary>
                <div v-for="column in columns" :key="column.key" class="caption mt-2 comparison-basis"><strong>{{ column.label }}</strong> · {{ basis(selected.fields[column.key]) }}</div>
              </details>
            </template>
          </template>
          <p v-else-if="!error" class="body-2 my-3">No current results. Open a comparison exported from this planner.</p>
        </v-card-text>
      </v-card>
    </v-dialog>
  </span>
</template>

<script>
import countFormat from '../../mixins/count-format'
import { comparisonCsv, comparisonPage, comparisonSummary, difference, readReport, searchStatus } from '../../utilities/design-export'
import { separatedNumber } from '../../utilities/math'

const TITLES = { propulsion: 'Propulsion comparison', missile: 'Missile comparison', manual: 'Manual fittings comparison', class: 'Class comparison' }

export default {
  mixins: [countFormat],
  props: {
    kind: { type: String, required: true },
    build: { type: Function, required: true },
    columns: { type: Array, required: true },
    summaryLines: { type: Function, required: true },
    checkRow: { type: Function, default: null },
  },
  data: () => ({ visible: false, live: null, report: null, imported: false, reading: false, error: '', query: '', origin: null, page: 1, pick: null, copyNotice: '', generation: 0 }),
  computed: {
    title() {
      return TITLES[this.kind]
    },
    currentSave() {
      const { database, GameID, RaceID } = this.$store.getters

      return { database, GameID, RaceID }
    },
    view() {
      return comparisonPage(this.report.rows, { query: this.query || '', origin: this.origin, page: this.page })
    },
    origins() {
      return [...new Set(this.report.rows.map((row) => row.origin))]
    },
    displayed() {
      return this.report.baseline ? [this.report.baseline, ...this.view.rows] : this.view.rows
    },
    selected() {
      return this.displayed.find((row) => row.id === this.pick) || this.view.rows[0] || this.report.baseline
    },
    status() {
      return searchStatus(this.report, this.count)
    },
    summary() {
      return comparisonSummary(this.report, this.selected, this.summaryLines, (value) => separatedNumber(value, this.separator))
    },
  },
  watch: {
    currentSave() {
      if (this.visible) this.close()
    },
    query() {
      this.select(null)
    },
    origin() {
      this.select(null)
    },
  },
  beforeDestroy() {
    this.generation++
  },
  methods: {
    open() {
      this.visible = true
      try {
        this.live = this.build()
        this.show(this.live, false)
      } catch (error) {
        this.error = error.message
      }
    },
    close() {
      this.generation++
      this.visible = false
      this.live = null
      this.report = null
      this.reading = false
      this.error = ''
      this.$nextTick(() => this.$refs.trigger?.$el.focus())
    },
    show(report, imported) {
      this.report = report
      this.imported = imported
      this.error = ''
      this.page = 1
      this.query = ''
      this.origin = null
      this.select(null)
      this.$nextTick(() => this.$refs.search?.focus())
    },
    select(row) {
      this.pick = row?.id || null
      this.copyNotice = ''
      if (!row) this.$refs.table?.$el.querySelector('.v-data-table__wrapper')?.scrollTo(0, 0)
    },
    changePage(step) {
      this.page = this.view.page + step
      this.select(null)
      if (this.page === 1 || this.page === this.view.pages) this.$nextTick(() => this.$refs[this.page === 1 ? 'next' : 'previous'].$el.focus())
    },
    number(value) {
      if (value === null) return 'Unknown'
      return value && Math.abs(value) < 0.0001 ? String(Number(value.toPrecision(4))) : this.count(value, 4)
    },
    delta(row, key) {
      const value = difference(row, this.report.baseline, key)

      return value === null ? '' : `${value > 0 ? '+' : ''}${this.number(value)}`
    },
    basis(field) {
      return [field.status, field.rule, ...field.missing, ...field.assumptions].join(' · ')
    },
    async copy() {
      const { summary, generation } = this

      try {
        await navigator.clipboard.writeText(summary)
        if (generation === this.generation && this.report && this.selected && this.summary === summary) this.copyNotice = 'Copied'
      } catch (error) {
        if (generation === this.generation) this.copyNotice = 'Could not copy. Select the summary text directly.'
      }
    },
    download(format) {
      const csv = format === 'csv'
      const text = csv ? comparisonCsv(this.report, this.view.matches) : JSON.stringify(this.report)
      const link = document.createElement('a')

      link.href = URL.createObjectURL(new Blob([text], { type: csv ? 'text/csv;charset=utf-8' : 'application/json' }))
      link.download = `${this.kind}-comparison.${format}`
      link.click()
      URL.revokeObjectURL(link.href)
    },
    async readFile(event) {
      const [file] = event.target.files

      event.target.value = ''
      if (!file) return
      const generation = ++this.generation

      this.reading = true
      try {
        const source = await file.text()

        if (generation !== this.generation) return
        const report = readReport(source, this.kind, this.columns)

        if (this.checkRow) {
          if (report.baseline) this.checkRow(report.baseline)
          report.rows.forEach(this.checkRow)
        }
        this.show(report, true)
      } catch (error) {
        if (generation === this.generation) this.error = error.message
      } finally {
        if (generation === this.generation) {
          this.reading = false
          if (this.error) this.$nextTick(() => this.$refs.openFile?.$el.focus())
        }
      }
    },
  },
}
</script>

<style scoped>
.comparison-bar {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 8px;
  overflow-wrap: anywhere;
}
.comparison-search {
  flex: 1 1 210px;
  max-width: 360px;
}
.comparison-origin {
  flex: 0 1 200px;
}
.comparison-table {
  font-variant-numeric: tabular-nums;
  white-space: nowrap;
}
.comparison-table ::v-deep .v-data-table__wrapper {
  max-height: max(320px, 42vh);
}
.comparison-table ::v-deep table > thead > tr > th {
  height: 40px;
}
.comparison-table .comparison-baseline td {
  position: sticky;
  top: 40px;
  background: var(--ae-bg);
  z-index: 1;
}
.comparison-table .comparison-baseline td:first-child {
  z-index: 2;
}
.comparison-table ::v-deep table > thead > tr > th:first-child {
  z-index: 4;
}
.comparison-pick {
  display: block;
  width: clamp(165px, 18vw, 260px);
  padding: 6px 0;
  white-space: normal;
  overflow-wrap: anywhere;
}
.comparison-table th:first-child,
.comparison-table td:first-child {
  position: sticky;
  left: 0;
  background: var(--ae-bg);
  z-index: 1;
}
.comparison-table .is-selected-row {
  background: var(--ae-row-selected);
}
.comparison-table .is-selected-row td:first-child,
.comparison-table .comparison-baseline.is-selected-row td {
  background: linear-gradient(var(--ae-row-selected), var(--ae-row-selected)), var(--ae-bg);
}
.comparison-delta {
  min-height: 20px;
}
.comparison-pick[aria-pressed="true"] {
  color: var(--ae-primary);
}
.comparison-baseline td {
  border-bottom: 1px solid var(--ae-muted) !important;
}
.comparison-summary {
  white-space: pre-wrap;
  overflow-wrap: anywhere;
  font-variant-numeric: tabular-nums;
  user-select: text;
}
.comparison-basis,
.comparison-id {
  overflow-wrap: anywhere;
}
summary {
  cursor: pointer;
}
</style>
