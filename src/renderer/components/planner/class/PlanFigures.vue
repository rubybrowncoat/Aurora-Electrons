<template>
  <v-card is="page-section" section="class-planner.summary" class="panel plan-figures" data-summary="Compare every figure of the saved class and its alternatives side by side." elevation="1">
    <div class="panel-head">
      <span>Figures</span>
      <design-comparison kind="class" :build="report" :columns="columns" :summary-lines="summaryLines" :check-row="checkRow" />
    </div>
    <section-guide topic="class-planner.summary" />
    <template v-if="open">
      <v-simple-table v-guide-anchor="'class-planner.summary.table'" dense class="plan-figures__table" data-plan="figures">
        <thead>
          <tr>
            <th scope="col">Figure</th>
            <th v-for="column in fits" :key="column.key" scope="col" class="text-right" :class="{ 'is-current': column.key === fit.key }" :data-fit-head="column.key">{{ column.name }}<provenance-mark v-if="!column.saved" :result="column.evaluation.figures.sizeHS" /><div v-if="column.plan.manual.length" class="caption warning--text" data-plan="manual-fit">Manual parts</div></th>
          </tr>
        </thead>
        <tbody v-for="group in groups" :key="group.key">
          <tr class="plan-figures__group">
            <th scope="rowgroup" :colspan="fits.length + 1">{{ group.title }}<page-link v-if="group.key === 'propulsion' && savedFit" :to="propulsionLink" :name="savedFit.name" class="ml-1" /></th>
          </tr>
          <tr v-for="row in group.rows" :key="row.name" :data-figure="row.name">
            <th scope="row">{{ row.label }}<span v-if="row.unit" class="text--secondary"> ({{ row.unit }})</span></th>
            <td v-for="column in fits" :key="column.key" class="text-right" :class="{ 'is-current': column.key === fit.key }" :data-fit="column.key">
              <plan-figure :value="shown(column, row)" :from="baseline && baseline.key !== column.key ? shown(baseline, row) : null" :digits="digits[row.name]" :result="column.evaluation.figures[row.key]" />
              <div v-if="column.saved && storedText(column, row)" class="caption warning--text" data-plan="disagrees">Save: {{ storedText(column, row) }}</div>
            </td>
          </tr>
          <tr v-if="group.key === 'hull'" data-figure="type">
            <th scope="row">Type</th>
            <td v-for="column in fits" :key="column.key" class="text-right" :class="{ 'is-current': column.key === fit.key }" :data-fit="column.key">
              {{ typeOf(column) }}
              <div v-if="column.saved && column.evaluation.classification && column.evaluation.classification.differs" class="caption warning--text">Save: {{ storedType(column) }}</div>
            </td>
          </tr>
        </tbody>
      </v-simple-table>
    </template>
  </v-card>
</template>

<script>
import { FIGURE_GROUPS, TYPE_WORDS, decimalsOf, disagrees, shownFigure } from '../../../utilities/class-plan-view'
import { CLASS_COLUMNS, checkClassRow, classReport, classSummaryLines } from '../../../utilities/class-report'
import { linkTo } from '../../../utilities/deep-links'
import SectionGuide from '../../guide/SectionGuide.vue'
import PageLink from '../../page/PageLink.vue'
import PageSection from '../../page/PageSection.vue'
import ProvenanceMark from '../../page/ProvenanceMark.vue'
import DesignComparison from '../DesignComparison.vue'
import PlanFigure from './PlanFigure.vue'
import planSection from './plan-section'

// `baseline` here is the fit every column is compared with, the selected one included. `stored` holds the figures the save gives the base class, by figure key.
export default {
  name: 'PlanFigures',
  components: { DesignComparison, PageLink, PageSection, PlanFigure, ProvenanceMark, SectionGuide },
  mixins: [planSection('class-planner.summary')],
  props: {
    fits: { type: Array, required: true },
    stored: { type: Object, default: null },
    scenario: { type: Object, required: true },
  },
  data: () => ({ groups: FIGURE_GROUPS, columns: CLASS_COLUMNS }),
  computed: {
    savedFit() {
      return this.fits.find(({ saved }) => saved) || null
    },
    propulsionLink() {
      return linkTo.propulsion({ class: this.savedFit.plan.baseId })
    },
    digits() {
      return Object.fromEntries(FIGURE_GROUPS.flatMap(({ rows }) => rows).map((row) => [row.name, decimalsOf(this.fits.map((column) => this.shown(column, row)), row.digits)]))
    },
  },
  methods: {
    summaryLines: classSummaryLines,
    checkRow: checkClassRow,
    report() {
      return classReport({ designs: this.fits.map(({ key, name, saved, plan, evaluation }) => ({ id: key, name, saved, plan, evaluation })), scenario: this.scenario, assumptions: [] })
    },
    shown({ evaluation }, row) {
      return shownFigure(evaluation, row)
    },
    storedText({ evaluation }, { key, scale, digits }) {
      const stored = this.stored && this.stored[key]

      return disagrees(evaluation.figures[key], stored) ? this.count(stored / scale, digits) : ''
    },
    typeOf({ evaluation }) {
      return evaluation.classification ? TYPE_WORDS[evaluation.classification.status] : TYPE_WORDS.unavailable
    },
    storedType({ evaluation }) {
      return TYPE_WORDS[evaluation.classification.stored.value] || TYPE_WORDS.unavailable
    },
  },
}
</script>

<style lang="scss">
.plan-figures__table {
  // As wide as its figures, so that a value stays near its label when few fits are compared.
  &.v-data-table > .v-data-table__wrapper > table {
    width: auto;
  }

  thead th {
    white-space: normal !important;
    overflow-wrap: anywhere;
    vertical-align: bottom;
    padding-bottom: 6px !important;
  }

  thead th:first-child {
    min-width: 180px;
  }

  tbody th[scope='row'] {
    white-space: normal !important;
  }

  thead th:not(:first-child) {
    width: 160px;
    min-width: 120px;
  }

  tbody th {
    font-weight: 400;
    text-align: left;
  }

  tbody th,
  tbody td {
    padding-top: 3px !important;
    padding-bottom: 3px !important;
    height: 32px !important;
  }

  .plan-figures__group th {
    padding-top: 14px !important;
    font-weight: 600;
    font-size: calc(13px * var(--ae-font-scale)) !important;
  }

  .is-current {
    background: var(--ae-row-selected);
  }
}
</style>
