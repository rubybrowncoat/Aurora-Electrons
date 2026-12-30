<template>
  <v-card is="page-section" section="class-planner.jump" class="panel" data-summary="Compare the fitted jump drive with new drives for the fit and for a jump tender." elevation="1">
    <div class="panel-head">
      <span>Jump drives</span>
      <span class="body-2 text--secondary">{{ fit.name }}</span>
    </div>
    <section-guide topic="class-planner.jump" />
    <template v-if="open">
      <div v-guide-anchor="'class-planner.jump.tender'" class="panel-body plan-jump__fields">
        <v-autocomplete :value="largest ? largest.id : null" :items="classItems" label="Largest class to take through" aria-label="Largest class to take through a jump point" placeholder="None" clearable dense outlined hide-details class="plan-jump__class" data-plan-field="largest" @change="(id) => $emit('tender', { largestId: id || null })" />
        <v-checkbox :input-value="tenderStays" :disabled="!largest" label="The tender stays at the jump point" dense hide-details class="mt-0 pt-1" data-plan-field="stays" @change="(value) => $emit('tender', { tenderStays: Boolean(value) })" />
      </div>
      <div v-if="tables.options.error" class="panel-body error--text" role="alert">The drives could not be worked out: {{ tables.options.error }}</div>
      <div v-else-if="!tables.options.rows" class="panel-body text--secondary">Working out the drives…</div>
      <v-simple-table v-else v-guide-anchor="'class-planner.jump.table'" dense class="plan-jump__table" :class="{ 'is-stale': tables.options.stale }" data-plan="jump">
        <thead>
          <tr>
            <th scope="col">Drive</th>
            <th v-for="column in columns" :key="column.label" scope="col" class="text-right">{{ column.label }}<span v-if="column.unit" class="text--secondary"> ({{ column.unit }})</span></th>
            <th scope="col">Moves</th>
            <th v-if="editable" scope="col"><span class="d-sr-only">Apply</span></th>
          </tr>
        </thead>
        <tbody>
          <tr v-for="row in rows" :key="row.key" :class="{ 'is-selected-row': row.current }" :data-drive="row.key">
            <td class="plan-jump__name" :class="{ 'plan-jump__name--long': row.long }"><div v-bind="row.current ? { tabindex: -1, 'data-current': true } : {}">{{ row.label }}</div><div class="caption text--secondary">{{ row.name }}</div></td>
            <td v-for="(column, index) in columns" :key="column.label" class="text-right">{{ padded(scaled(row, index), digits[index]) }}</td>
            <td class="plan-jump__moves"><div v-for="line in row.moves" :key="line.text" :class="{ 'warning--text': !line.good }"><v-icon x-small :color="line.good ? undefined : 'warning'" class="mr-1">{{ line.good ? 'mdi-check' : 'mdi-alert-outline' }}</v-icon>{{ line.text }}</div></td>
            <td v-if="editable" class="text-right"><v-btn v-if="row.kind" x-small outlined :disabled="tables.options.stale" :aria-label="`Use a ${row.label.toLowerCase()}`" data-plan-action="apply-row" @click="applyRow({ jump: { mode: 'sized', kind: row.kind } })">Use</v-btn></td>
          </tr>
        </tbody>
      </v-simple-table>
      <plan-next-tech :techs="context.techs" :types="techTypes" />
    </template>
  </v-card>
</template>

<script>
import { jumpOptions } from '../../../utilities/class-plan'
import { decimalsOf } from '../../../utilities/class-plan-view'
import { TONS_PER_HS } from '../../../utilities/design-rules'
import { valueOrNull } from '../../../utilities/provenance'
import { JUMP_DRIVE_TECH_TYPES } from '../../../utilities/race-tech'
import SectionGuide from '../../guide/SectionGuide.vue'
import PageSection from '../../page/PageSection.vue'
import PlanNextTech from './PlanNextTech.vue'
import planSection from './plan-section'

// In the order of the `values` of a row.
const COLUMNS = Object.freeze([
  { label: 'Size', unit: 'HS', digits: 2, scale: 1 },
  { label: 'Share', unit: '%', digits: 1, scale: 100 },
  { label: 'Capacity', unit: 't', digits: 0, scale: TONS_PER_HS },
  { label: 'Cost', unit: 'BP', digits: 1, scale: 1 },
  { label: 'Crew', unit: '', digits: 0, scale: 1 },
  { label: 'Squadron', unit: '', digits: 0, scale: 1 },
  { label: 'Radius', unit: 'km', digits: 0, scale: 1 },
  { label: 'Ship', unit: 't', digits: 0, scale: TONS_PER_HS },
])
const TOO_SMALL = 'capacity below the ship'
const WRONG_KIND = 'a commercial drive does not move military engines'

export default {
  name: 'PlanJump',
  components: { PageSection, PlanNextTech, SectionGuide },
  mixins: [planSection('class-planner.jump', {
    options() {
      const { plan, context, largest, tenderStays } = this

      return [() => jumpOptions(plan, context, { largest, tenderStays })]
    },
  })],
  props: {
    largest: { type: Object, default: null },
    tenderStays: { type: Boolean, default: false },
    classItems: { type: Array, required: true },
  },
  data: () => ({ columns: COLUMNS, techTypes: JUMP_DRIVE_TECH_TYPES }),
  computed: {
    digits() {
      return COLUMNS.map((column, index) => decimalsOf(this.rows.map((row) => this.scaled(row, index)), column.digits))
    },
    tableInputs() {
      return [this.largest, this.tenderStays]
    },
    rows() {
      const [options] = this.tables.options.rows
      const rows = [this.fittedRow()]

      if (options) {
        for (const kind of ['military', 'commercial']) {
          if (!(this.plan.jump.mode === 'sized' && this.plan.jump.kind === kind)) rows.push(this.optionRow(options.self[kind], { key: `self-${kind}`, label: `New ${kind} drive`, kind }))
        }
        for (const kind of options.tender ? ['military', 'commercial'] : []) {
          const row = this.optionRow(options.tender[kind], { key: `tender-${kind}`, label: `${kind === 'military' ? 'Military' : 'Commercial'} tender drive`, kind: null })

          if (options.tender[kind].largest) row.moves = [...(this.tenderStays ? [] : row.moves), this.moves(options.tender[kind].largest, this.largest.name)]
          rows.push(row)
        }
      }

      return rows
    },
  },
  methods: {
    scaled({ values }, index) {
      return values[index] === null ? null : values[index] * COLUMNS[index].scale
    },
    moves({ fits, accepts }, name) {
      const reasons = [valueOrNull(fits) === false ? TOO_SMALL : '', valueOrNull(accepts) === false ? WRONG_KIND : ''].filter(Boolean)
      const unknown = valueOrNull(fits) === null || valueOrNull(accepts) === null

      return { good: !reasons.length && !unknown, text: reasons.length ? `${name}: ${reasons.join(', ')}` : unknown ? `${name}: unknown` : name }
    },
    // The drive of the finished fit, a new one of the plan included.
    fittedRow() {
      const { jump, figures } = this.evaluation
      const hull = valueOrNull(figures.sizeHS)
      const label = this.plan.jump.mode === 'sized' ? `New ${this.plan.jump.kind} drive` : 'As fitted'

      if (!jump) return { key: 'fitted', label, long: this.evaluation.status !== 'resolved', name: this.evaluation.status === 'resolved' ? 'No jump drive' : `Unknown: ${this.evaluation.missing.join('; ')}`, values: [null, null, null, null, null, null, null, hull], moves: [{ good: false, text: 'Needs a stabilised jump point or a tender' }], kind: null, current: true }
      const { component } = jump

      return { key: 'fitted', label, name: component.name, values: [component.size.value, hull ? component.size.value / hull : null, valueOrNull(figures.jumpCapacityHS), component.cost, component.crew, valueOrNull(figures.squadronSize), valueOrNull(figures.jumpRadiusKm), hull], moves: [this.moves(jump, 'This ship')], kind: null, current: true }
    },
    optionRow(option, given) {
      if (option.status !== 'resolved') return { ...given, name: `Not possible: ${option.missing.join('; ')}`, long: true, values: Array(8).fill(null), moves: [], kind: null }
      const { sizeHS, share, capacityHS, cost, crew, squadronSize, radiusKm, hullHS } = option.figures

      return { ...given, name: option.component.name, values: [sizeHS, share, capacityHS, cost, crew, squadronSize, radiusKm, hullHS].map(valueOrNull), moves: [this.moves(option.ship, 'This ship')] }
    },
  },
}
</script>

<style lang="scss">
.plan-jump__fields {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 12px 24px;
}

.plan-jump__class {
  flex: 1 1 260px;
  max-width: 420px;
}

.plan-jump__table {
  td,
  th {
    white-space: nowrap;
    font-variant-numeric: tabular-nums;
  }

  td.plan-jump__name,
  td.plan-jump__moves {
    padding-top: 4px;
    padding-bottom: 4px;
  }

  td.plan-jump__name--long,
  td.plan-jump__moves {
    min-width: 170px;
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
