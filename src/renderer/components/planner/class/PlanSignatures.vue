<template>
  <v-card is="page-section" section="class-planner.signatures" class="panel" data-summary="Compare cross-section, thermal and EM signatures with and without a cloak." elevation="1">
    <div class="panel-head">
      <span>Signatures<page-link :to="sensorLink" name="Passive mode" class="ml-1" /></span>
      <span class="body-2 text--secondary">{{ fit.name }}</span>
    </div>
    <section-guide topic="class-planner.signatures" />
    <template v-if="open">
      <div v-if="tables.cloaks.error" class="panel-body error--text" role="alert">The signatures could not be worked out: {{ tables.cloaks.error }}</div>
      <v-simple-table v-else v-guide-anchor="'class-planner.signatures.table'" dense class="plan-signatures" :class="{ 'is-stale': tables.cloaks.stale }" data-plan="signatures">
        <thead>
          <tr>
            <th scope="col">Cloak</th>
            <th v-for="column in columns" :key="column.label" scope="col" class="text-right">{{ column.label }}<span v-if="column.unit" class="text--secondary"> ({{ column.unit }})</span></th>
            <th v-if="editable" scope="col"><span class="d-sr-only">Apply</span></th>
          </tr>
        </thead>
        <tbody>
          <tr v-for="row in rows" :key="row.key" :class="{ 'is-selected-row': row.key === 'fitted' }" :data-cloak="row.key">
            <td class="plan-signatures__name"><div v-bind="row.plan ? {} : { tabindex: -1, 'data-current': true }">{{ row.label }}</div><div v-if="row.note" class="caption" :class="row.good ? 'text--secondary' : 'warning--text'">{{ row.note }}</div></td>
            <td v-for="(column, index) in columns" :key="column.label" class="text-right"><plan-figure :value="shown(row.evaluation, column)" :digits="digits[index]" :result="row.evaluation.figures[column.key]" /></td>
            <td v-if="editable" class="text-right"><v-btn v-if="row.plan && row.evaluation.status === 'resolved'" x-small outlined :disabled="tables.cloaks.stale" :aria-label="`Use the fit ${row.label.toLowerCase()}`" data-plan-action="apply-row" @click="applyRow({ cloak: row.plan.cloak, parts: row.plan.parts })">Use</v-btn></td>
          </tr>
        </tbody>
      </v-simple-table>
      <plan-next-tech :techs="context.techs" :types="techTypes" />
      <div v-if="plan.noArmour" class="panel-body pt-3 text--secondary">A hull without armour carries no cloak, since a cloak is a military part.</div>
    </template>
  </v-card>
</template>

<script>
import { evaluatePlan } from '../../../utilities/class-plan'
import { SWEEP_COLUMNS, decimalsOf, shownFigure } from '../../../utilities/class-plan-view'
import { linkTo } from '../../../utilities/deep-links'
import { CLOAK_TECH_TYPES } from '../../../utilities/race-tech'
import SectionGuide from '../../guide/SectionGuide.vue'
import PageLink from '../../page/PageLink.vue'
import PageSection from '../../page/PageSection.vue'
import PlanFigure from './PlanFigure.vue'
import PlanNextTech from './PlanNextTech.vue'
import planSection from './plan-section'

const isCloak = (component) => Boolean(component) && component.type.key === 'cloakingDevice'

export default {
  name: 'PlanSignatures',
  components: { PageLink, PageSection, PlanFigure, PlanNextTech, SectionGuide },
  mixins: [planSection('class-planner.signatures', {
    cloaks() {
      return this.variants.map(({ key, label, plan }) => () => ({ key, label, plan, evaluation: evaluatePlan(plan, this.context) }))
    },
  })],
  data: () => ({
    sensorLink: linkTo.sensors({ mode: 'passive' }),
    columns: ['crossSectionHS', 'thermal', 'em', 'tons', 'costBP', 'speedKmS'].map((key) => SWEEP_COLUMNS[key]),
    techTypes: CLOAK_TECH_TYPES,
  }),
  computed: {
    variants() {
      const { plan, context, evaluation } = this
      const variants = []

      if (evaluation.cloak || plan.cloak.mode === 'sized') variants.push({ key: 'none', label: 'Without a cloak', plan: { ...plan, cloak: { mode: 'fitted' }, parts: plan.parts.filter(({ id }) => !isCloak(context.components.get(id))) } })
      if (plan.cloak.mode !== 'sized' && !plan.noArmour) variants.push({ key: 'sized', label: 'With a new cloak', plan: { ...plan, cloak: { mode: 'sized' } } })

      return variants
    },
    digits() {
      return this.columns.map((column) => decimalsOf(this.rows.map((row) => shownFigure(row.evaluation, column)), column.digits))
    },
    rows() {
      const own = { key: 'fitted', label: this.evaluation.cloak ? this.plan.cloak.mode === 'sized' ? 'New cloak in the fit' : 'As fitted' : 'As fitted, no cloak', evaluation: this.evaluation, plan: null }

      return [own, ...(this.tables.cloaks.rows || [])].map((row) => ({ ...row, ...this.noteOf(row.evaluation) }))
    },
  },
  methods: {
    shown: shownFigure,
    noteOf({ status, missing, cloak }) {
      if (status !== 'resolved') return { good: false, note: `Not possible, missing: ${missing.join('; ')}` }
      if (!cloak) return { good: true, note: '' }

      return cloak.covers.value === false ? { good: false, note: `${cloak.component.name}, too small for the ship` } : { good: true, note: cloak.component.name }
    },
  },
}
</script>

<style lang="scss">
.plan-signatures {
  td,
  th {
    white-space: nowrap;
    font-variant-numeric: tabular-nums;
  }

  td.plan-signatures__name {
    min-width: 170px;
    padding-top: 4px;
    padding-bottom: 4px;
    white-space: normal;
  }

  tr.is-selected-row {
    background: var(--ae-row-selected);
  }

  &.is-stale tbody {
    opacity: 0.55;
  }
}
</style>
