<template>
  <v-card is="page-section" section="class-planner.packages" class="panel" data-summary="Compare mixes of engineering spaces and maintenance storage that reach a target life on the same ship." elevation="1">
    <div class="panel-head">
      <span>Engineering and storage packages</span>
      <span class="body-2 text--secondary">{{ fit.name }}</span>
    </div>
    <section-guide topic="class-planner.packages" />
    <template v-if="open">
      <div class="panel-body plan-packages" data-plan="packages">
        <div v-guide-anchor="'class-planner.packages.search'" class="plan-packages__bar">
          <plan-number :value="years" name="Target life in years" label="Target life" suffix="years" above :max="100" class="plan-packages__field" data-plan-field="years" @change="(value) => $emit('target', { years: value })" />
          <plan-number :value="parts" name="Most parts of engineering and storage" label="Most parts" :min="1" :max="mostParts" whole class="plan-packages__field" data-plan-field="parts" @change="(value) => $emit('target', { parts: value })" />
          <v-btn ref="run" color="primary" depressed class="plan-packages__button" :class="{ 'v-btn--disabled': search.running }" :aria-disabled="String(search.running)" :disabled="evaluation.status !== 'resolved'" data-plan-action="compare-packages" @click="compare">Compare packages</v-btn>
          <v-btn v-if="search.running" ref="stop" outlined class="plan-packages__button" data-plan-action="stop-packages" @click="stopSearch">Stop</v-btn>
          <template v-if="deployment">
            <v-btn v-if="deployment.to" text class="plan-packages__button" :to="deployment.to" data-plan-action="open-deployment"><v-icon small left>mdi-map-marker-distance</v-icon>Plan a deployment</v-btn>
            <span v-else-if="ahead" class="body-2 text--secondary plan-packages__save" data-plan="deployment-ahead">This plan was saved at a later game time than this save. Use it on this save to open it in the Deployment Planner.<v-btn small text class="ml-2" data-plan-action="move" @click="$emit('move')">Use on this save</v-btn></span>
            <span v-else-if="changed" class="body-2 text--secondary plan-packages__save" data-plan="deployment-changed">The plan was changed elsewhere since it was opened here. Open it again to use this fit in the Deployment Planner.<v-btn small text class="ml-2" data-plan-action="reopen" @click="$emit('reopen')">Open again</v-btn></span>
            <span v-else class="body-2 text--secondary plan-packages__save" data-plan="deployment-unsaved">Save the plan to use this fit in the Deployment Planner.</span>
          </template>
        </div>
        <v-progress-linear v-if="search.running" :value="search.progress * 100" height="3" class="mt-3" aria-label="Package search progress" />
        <div v-if="!found" class="mt-3 text--secondary" data-plan="packages-scope">Compares mixes of engineering spaces and maintenance storage that reach the target life. All other parts, the armour layers and the deployment stay the same{{ resized }}.</div>
        <div role="status" :class="{ 'mt-3': search.error || found }">
          <span v-if="search.error" class="error--text">The search failed: {{ search.error }}.</span>
          <template v-else-if="found">
            <div :class="{ 'warning--text': search.outcome.incomplete }" data-plan="packages-status" :data-complete="String(!search.outcome.incomplete)" :data-proved="String(Boolean(found.proved))" :data-exhaustive="String(Boolean(found.exhaustive))"><v-icon v-if="search.outcome.incomplete" small color="warning" class="mr-1">mdi-alert-outline</v-icon><v-icon v-else-if="!found.proved" small color="info" class="mr-1">mdi-information-outline</v-icon>{{ statusLine }}</div>
            <div v-if="arranged && !arranged.recommended" class="mt-1" data-plan="no-recommendation"><strong>{{ adviceLine }}</strong></div>
          </template>
        </div>
      </div>
      <v-data-table v-if="arranged" v-guide-anchor="'class-planner.packages.table'" :headers="headers" :items="listed" item-key="key" :page.sync="page" :items-per-page="pageSize" :footer-props="{ itemsPerPageOptions: [pageSize, 3 * pageSize, -1] }" :hide-default-footer="listed.length <= pageSize" :mobile-breakpoint="0" disable-sort dense class="plan-packages__table" data-plan="packages-table">
        <template #[`body.prepend`]>
          <template v-for="row in first">
            <tr :key="`${row.key}-title`" class="plan-packages__group"><th scope="rowgroup" :colspan="headers.length" :data-plan="row.recommended ? 'recommendation' : null"><v-icon v-if="row.recommended" small color="primary" class="mr-1">mdi-star</v-icon>{{ row.title }}</th></tr>
            <plan-package-row :key="row.key" :item="row" v-bind="shared" @use="use" />
          </template>
        </template>
        <template #item="{ item, index }">
          <tr v-if="item.first || index === 0" :key="`${item.key}-title`" class="plan-packages__group"><th scope="rowgroup" :colspan="headers.length" :data-group="item.group">{{ item.title }}</th></tr>
          <plan-package-row :key="item.key" :item="item" v-bind="shared" @use="use" />
        </template>
        <template #no-data><span /></template>
      </v-data-table>
      <div v-if="arranged" class="panel-body pt-2 caption text--secondary">{{ lifeNote }}</div>
    </template>
  </v-card>
</template>

<script>
import { MOST_PARTS, arrangePackages, groupTitle, packagesLine, packagesRun, recommendationLine } from '../../../utilities/class-packages'
import { fittedPackage } from '../../../utilities/class-plan'
import { LIFE_NOTE, SWEEP_COLUMNS, decimalsOf, planText, shownFigure } from '../../../utilities/class-plan-view'
import { newWarnings } from '../../../utilities/class-sweeps'
import SectionGuide from '../../guide/SectionGuide.vue'
import PageSection from '../../page/PageSection.vue'
import PlanNumber from './PlanNumber.vue'
import PlanPackageRow from './PlanPackageRow.vue'
import planSearch from './plan-search'
import planSection from './plan-section'

// A page with its header and the two rows above it fits a screen of 1080 px.
const PAGE_SIZE = 10
const COLUMNS = Object.freeze(['costBP', 'tons', 'crew', 'failureRate', 'msp', 'maintenanceLife'].map((name) => (name === 'costBP' ? { ...SWEEP_COLUMNS[name], digits: 2 } : SWEEP_COLUMNS[name])))
const plain = (plan) => planText({ ...plan, name: '' })

// `brief` is the draft of the page's mission brief. `deployment` is null while there is no Deployment Planner, else { to } with the link to the fit there, null while the plan is not saved. The packages of a run are kept until the plan, the target or the save changes.
export default {
  name: 'PlanPackages',
  components: { PageSection, PlanNumber, PlanPackageRow, SectionGuide },
  mixins: [planSearch, planSection('class-planner.packages')],
  props: {
    years: { type: Number, required: true },
    parts: { type: Number, required: true },
    brief: { type: Object, required: true },
    deployment: { type: Object, default: null },
    changed: { type: Boolean, default: false },
    ahead: { type: Boolean, default: false },
  },
  data: () => ({ lifeNote: LIFE_NOTE, mostParts: MOST_PARTS, page: 1, pageSize: PAGE_SIZE }),
  computed: {
    resized() {
      const drives = [this.plan.jump.mode === 'sized' ? 'jump drive' : '', this.plan.cloak.mode === 'sized' ? 'cloak' : ''].filter(Boolean)

      return drives.length ? `, and the new ${drives.join(' and ')} ${drives.length > 1 ? 'are' : 'is'} resized with the hull` : ''
    },
    // Null while there is nothing to list.
    arranged() {
      return this.found && this.found.packages.length ? arrangePackages(this.found, { evaluation: this.evaluation, brief: this.brief, format: this.count }) : null
    },
    adviceLine() {
      return recommendationLine(this.arranged, this.search.outcome, this.evaluation, (value) => this.count(value, 2))
    },
    // The recommended package and the one in the fit, which are on every page of the table.
    first() {
      const { recommended } = this.arranged
      const same = Boolean(recommended) && this.isFitted(recommended)
      const fitted = { key: 'now', picks: fittedPackage(this.plan, this.context), evaluation: this.evaluation, current: true, recommended: same, title: same ? `${this.adviceLine} It is already in the fit.` : 'Current fit' }

      return recommended && !same ? [{ ...recommended, recommended: true, title: this.adviceLine }, fitted] : [fitted]
    },
    listed() {
      return this.arranged.groups.flatMap((group) => {
        const title = groupTitle(group, this.search.outcome)

        return group.rows.filter((item) => !this.isFitted(item)).map((item, index) => ({ ...item, group: group.key, title, first: index === 0 }))
      })
    },
    rows() {
      return [...this.first, ...this.listed]
    },
    warned() {
      return this.rows.some((item) => newWarnings(item.evaluation, this.evaluation))
    },
    digits() {
      return COLUMNS.map((column) => decimalsOf(this.rows.map(({ evaluation }) => shownFigure(evaluation, column)), column.digits))
    },
    headers() {
      const header = (text, align = 'start') => ({ text, value: text, align, class: 'plan-packages__head' })

      return [header('Package'), ...COLUMNS.map(({ label, unit }) => header(unit ? `${label} (${unit})` : label, 'end')), header('Type'), ...(this.arranged.verdicts ? [header('Mission brief')] : []), ...(this.warned ? [header('New warnings')] : []), ...(this.editable ? [header('')] : [])]
    },
    // What every row of the table takes. The package in the fit is judged by the brief like the others.
    shared() {
      return { columns: COLUMNS, digits: this.digits, fit: this.fit, verdicts: this.arranged.verdicts, brief: this.brief, warned: this.warned, editable: this.editable }
    },
    statusLine() {
      return packagesLine(this.search.outcome, (value) => this.count(value, 2))
    },
  },
  watch: {
    // Another brief or run puts other packages first.
    arranged() {
      this.page = 1
    },
    years() {
      this.dropSearch()
    },
    parts() {
      this.dropSearch()
    },
  },
  methods: {
    isFitted({ plan }) {
      return plain(plan) === plain(this.plan)
    },
    compare() {
      return this.runSearch(() => packagesRun(this.plan, this.context, { targetYears: this.years, maxParts: this.parts }))
    },
    use({ plan }) {
      this.$emit('change', plan)
      this.focusRun()
    },
  },
}
</script>

<style lang="scss">
.plan-packages__bar {
  display: flex;
  flex-wrap: wrap;
  align-items: flex-start;
  gap: 12px;
}

.plan-packages__field {
  flex: 0 0 150px;
}

.plan-packages__button.v-btn {
  height: 40px;
}

.plan-packages__save {
  align-self: center;
}

.plan-packages__table {
  td,
  th {
    font-variant-numeric: tabular-nums;
  }

  thead th.plan-packages__head {
    vertical-align: bottom;
  }

  tbody th {
    font-size: calc(14px * var(--ae-font-scale)) !important;
    font-weight: 400;
    text-align: left;
    white-space: normal !important;
  }

  tbody td,
  tbody th {
    padding-top: 4px !important;
    padding-bottom: 4px !important;
  }

  // Below the 1080p layout the heads give their room to the columns of words, and the row heads take the side padding the layout gives the other cells.
  @media (max-width: 1903px) {
    thead th.plan-packages__head {
      white-space: normal;
    }
    tbody th {
      padding-inline: 10px !important;
    }
  }

  .plan-packages__group th {
    padding-top: 14px !important;
    font-weight: 600;
  }

  .plan-packages__pick {
    display: inline-block;
    margin-right: 4px;
    white-space: nowrap;
  }

  .plan-packages__words {
    min-width: 130px;
  }

  .plan-packages__action {
    width: 92px;
    white-space: nowrap;
  }

  tr.is-selected-row {
    background: var(--ae-row-selected);
  }
}
</style>
