<template>
  <v-card is="page-section" section="class-planner.fittings" class="panel plan-fittings" data-summary="Set the armour, deployment, drives and parts of the selected fit." elevation="1">
    <div class="panel-head">
      <span>Fittings<v-chip v-if="plan.manual.length" x-small outlined color="warning" class="ml-2">Hypothetical parts</v-chip></span>
      <span class="body-2 text--secondary">{{ fit.name }}</span>
    </div>
    <section-guide topic="class-planner.fittings" />
    <template v-if="open">
      <div class="panel-body">
        <div v-if="!editable" class="plan-fittings__facts" data-plan="read-only">
          <span v-for="fact in facts" :key="fact.label"><span class="text--secondary">{{ fact.label }}</span> {{ fact.text }}</span>
        </div>
        <div v-else v-guide-anchor="'class-planner.fittings.hull'" class="plan-fittings__fields">
          <v-autocomplete :value="plan.armourId" :items="armourItems" label="Armour" aria-label="Armour design" placeholder="Best researched" persistent-placeholder :disabled="plan.noArmour" clearable dense outlined hide-details data-plan-field="armour" @change="(id) => change({ armourId: id || null })" />
          <plan-number :key="`layers-${fit.key}`" :value="plan.layers" name="Armour layers" label="Layers" :min="1" :max="maxLayers" whole :disabled="plan.noArmour" data-plan-field="layers" @change="(layers) => change({ layers })" />
          <plan-number :key="`months-${fit.key}`" :value="plan.months" name="Planned deployment in months" label="Deployment" suffix="months" above :max="maxMonths" data-plan-field="months" @change="(months) => change({ months })" />
          <v-select :value="jumpChoice" :items="jumpItems" label="Jump drive" aria-label="Jump drive" dense outlined hide-details data-plan-field="jump" @change="setJump" />
          <v-select :value="plan.cloak.mode" :items="cloakItems" label="Cloak" aria-label="Cloak" dense outlined hide-details data-plan-field="cloak" @change="(mode) => change({ cloak: { mode } })" />
        </div>
        <div v-guide-anchor="'class-planner.fittings.add'" class="plan-fittings__bar mt-4">
          <v-checkbox v-if="editable" :input-value="plan.noArmour" label="No armour" dense hide-details class="mt-0 pt-0 flex-grow-0" data-plan-field="noArmour" @change="(value) => change({ noArmour: Boolean(value) })" />
          <v-text-field :value="filter" label="Filter parts" aria-label="Filter parts by name or type" prepend-inner-icon="mdi-magnify" clearable dense outlined hide-details class="plan-fittings__filter" data-plan-field="filter" @input="(value) => $emit('filter', value || '')" />
          <template v-if="editable">
            <v-autocomplete ref="add" :items="choices" item-text="text" item-value="id" label="Add a part" aria-label="Add a part of the race's designs" prepend-inner-icon="mdi-plus" dense outlined hide-details class="plan-fittings__add" data-plan-field="add" @change="add" />
            <v-btn ref="manual" outlined class="plan-fittings__button" data-plan-action="manual" @click="edit(null, $event)"><v-icon small left>mdi-pencil-plus-outline</v-icon>Manual part</v-btn>
          </template>
        </div>
      </div>
      <v-simple-table v-guide-anchor="'class-planner.fittings.parts'" dense class="plan-fittings__table" data-plan="fittings">
        <thead>
          <tr>
            <th scope="col">Part</th>
            <th scope="col">Type</th>
            <th scope="col" :class="{ 'text-right': !editable }"><span :class="{ 'plan-fittings__fixed': editable }">Count</span></th>
            <th scope="col" class="text-right">HS</th>
            <th scope="col" class="text-right">BP</th>
            <th scope="col" class="text-right">Crew</th>
            <th scope="col" class="text-right">Power</th>
            <template v-if="baseline">
              <th scope="col" class="text-right">{{ baseline.saved ? 'Saved' : 'First' }}</th>
              <th scope="col" class="text-right">Change</th>
            </template>
          </tr>
        </thead>
        <tbody>
          <tr v-for="row in shown" :key="row.key" :class="{ 'plan-fittings__out': row.count === 0 || row.left }" :data-part="row.key">
            <td class="plan-fittings__name">{{ row.name }}<template v-if="editable && row.role === 'manual'"><v-btn icon x-small :aria-label="`Edit ${row.name}`" @click="edit(row.manual, $event)"><v-icon x-small>mdi-pencil</v-icon></v-btn><v-btn icon x-small :aria-label="`Remove ${row.name}`" data-plan-action="remove-manual" @click="removeManual(row)"><v-icon x-small>mdi-delete-outline</v-icon></v-btn></template><v-chip v-if="row.obsolete" x-small outlined class="ml-2">Obsolete</v-chip><div v-if="row.note" class="caption" :class="row.left ? 'warning--text' : 'text--secondary'">{{ row.note }}</div><div v-if="row.mark" class="caption warning--text" data-plan="changed">{{ row.mark }}</div></td>
            <td class="plan-fittings__type text--secondary">{{ row.type }}</td>
            <td :class="{ 'text-right': !editable }">
              <span v-if="editable && row.editable" class="plan-fittings__count">
                <v-btn icon small :aria-disabled="String(row.count === leastOf(row))" :class="{ 'plan-fittings__none': row.count === leastOf(row) }" :aria-label="`One less ${row.name}`" data-count="less" @click="setCount(row, Math.max(leastOf(row), row.count - 1))"><v-icon small>mdi-minus</v-icon></v-btn>
                <plan-number :key="`${fit.key}-${row.key}`" :value="row.count" :name="`Count of ${row.name}`" :min="leastOf(row)" whole right @change="(count) => setCount(row, count)" />
                <v-btn icon small :aria-label="`One more ${row.name}`" data-count="more" @click="setCount(row, row.count + 1)"><v-icon small>mdi-plus</v-icon></v-btn>
              </span>
              <span v-else :class="{ 'plan-fittings__fixed': editable }">{{ count(row.count) }}</span>
            </td>
            <td class="text-right">{{ row.left ? '—' : padded(row.sizeHS, digits.sizeHS) }}</td>
            <td class="text-right">{{ row.left ? '—' : padded(row.cost, digits.cost) }}</td>
            <td class="text-right">{{ row.left ? '—' : count(row.crew) }}</td>
            <td class="text-right">{{ powerText(row) }}</td>
            <template v-if="baseline">
              <td class="text-right text--secondary">{{ count(row.saved) }}</td>
              <td class="text-right">{{ changeText(row) }}</td>
            </template>
          </tr>
          <tr v-if="!shown.length"><td :colspan="baseline ? 9 : 7" class="text--secondary">{{ filter ? 'No part matches the filter.' : 'No parts yet.' }}</td></tr>
        </tbody>
      </v-simple-table>
    </template>
    <manual-component-editor v-if="editor" :existing="editor.row" :types="types" :problem="editor.problem" @close="closeEditor" @apply="applyManual" />
  </v-card>
</template>

<script>
import { planProblems } from '../../../utilities/class-plan'
import { changeOf, decimalsOf, fittingRows, withCount, withManual, withPart, withoutManual } from '../../../utilities/class-plan-view'
import { COMPONENT_TYPE_ITEMS } from '../../../utilities/design-data'
import SectionGuide from '../../guide/SectionGuide.vue'
import PageSection from '../../page/PageSection.vue'
import ManualComponentEditor from '../ManualComponentEditor.vue'
import PlanNumber from './PlanNumber.vue'
import planSection from './plan-section'

const JUMP_ITEMS = Object.freeze([{ text: 'As fitted', value: 'fitted' }, { text: 'New military', value: 'military' }, { text: 'New commercial', value: 'commercial' }])
const CLOAK_ITEMS = Object.freeze([{ text: 'As fitted', value: 'fitted' }, { text: 'New cloak', value: 'sized' }])

export default {
  name: 'PlanFittings',
  components: { ManualComponentEditor, PageSection, PlanNumber, SectionGuide },
  mixins: [planSection('class-planner.fittings')],
  props: {
    filter: { type: String, default: '' },
    // What the open save has changed since the plan was saved, by component id as { name, text }.
    marks: { type: Object, default: () => ({}) },
  },
  data() {
    return { types: COMPONENT_TYPE_ITEMS, jumpItems: JUMP_ITEMS, cloakItems: CLOAK_ITEMS, maxLayers: 500, maxMonths: 1200, editor: null, kept: [] }
  },
  computed: {
    armourItems() {
      return this.context.armours.map((armour) => ({ value: armour.id, text: `${armour.name} · ${this.count(armour.quantities.armourRating, 1)} per HS` }))
    },
    jumpChoice() {
      return this.plan.jump.mode === 'sized' ? this.plan.jump.kind : 'fitted'
    },
    choices() {
      return this.context.choices.map((part) => ({ id: part.id, text: `${part.name} · ${this.count(part.size.value, 2)} HS · ${this.count(part.cost, 1)} BP${part.tech && part.tech.obsolete ? ' · obsolete' : ''}` }))
    },
    facts() {
      const armour = this.context.components.get(this.plan.armourId)

      return [
        { label: 'Armour', text: this.plan.noArmour ? 'None' : `${armour ? armour.name : 'Best researched'}, ${this.count(this.plan.layers)} ${this.plan.layers === 1 ? 'layer' : 'layers'}` },
        { label: 'Deployment', text: `${this.count(this.plan.months, 2)} months` },
      ]
    },
    rows() {
      const { plan, evaluation, baseline } = this

      return this.open ? fittingRows({ plan, evaluation, base: baseline && baseline.plan, baseEvaluation: baseline && baseline.evaluation, components: this.context.components, kept: this.kept, marks: this.marks }) : []
    },
    digits() {
      const of = (key, most) => decimalsOf(this.shown.filter(({ left }) => !left).map((row) => row[key]), most)

      return { sizeHS: of('sizeHS', 2), cost: of('cost', 1), power: of('power', 2) }
    },
    shown() {
      const text = this.filter.trim().toLowerCase()

      return text ? this.rows.filter(({ name, type }) => name.toLowerCase().includes(text) || type.toLowerCase().includes(text)) : this.rows
    },
  },
  watch: {
    'fit.key'() {
      this.kept = []
    },
  },
  methods: {
    // A manual part is taken out with its own control, so that a description typed by hand is not lost to one step too many.
    leastOf({ role }) {
      return role === 'manual' ? 1 : 0
    },
    removeManual({ id }) {
      this.$emit('change', withoutManual(this.plan, id))
      this.$nextTick(() => this.$refs.manual.$el.focus())
    },
    setJump(choice) {
      this.change({ jump: choice === 'fitted' ? { mode: 'fitted' } : { mode: 'sized', kind: choice } })
    },
    setCount(row, count) {
      if (row.role === 'manual') {
        this.$emit('change', withManual(this.plan, { ...row.manual, count }))
      } else {
        if (!count && !this.kept.includes(row.id)) this.kept = [...this.kept, row.id]
        this.$emit('change', withCount(this.plan, row.id, count))
      }
    },
    add(id) {
      this.$refs.add.resetPick()
      if (id) this.$emit('change', withPart(this.plan, id))
    },
    edit(row, event) {
      this.editor = { row, opener: event.currentTarget, problem: '' }
    },
    closeEditor() {
      const { opener } = this.editor

      this.editor = null
      this.$nextTick(() => opener.focus())
    },
    applyManual(row) {
      const plan = withManual(this.plan, row)
      const problem = row.typeId === null ? 'Pick a component type. The hull cannot be worked out with a part of unknown type.' : planProblems(plan)[0]

      if (problem) {
        this.editor.problem = problem

        return
      }
      this.$emit('change', plan)
      this.closeEditor()
    },
    powerText({ power, left }) {
      if (power === null) return ''
      if (left || power === undefined) return '—'

      return power ? this.signed(power, this.digits.power) : this.padded(0, this.digits.power)
    },
    changeText({ count, saved }) {
      const change = changeOf(count, saved)

      return change === null ? '' : this.signed(change)
    },
  },
}
</script>

<style lang="scss">
.plan-fittings {
  .plan-fittings__facts {
    display: flex;
    flex-wrap: wrap;
    gap: 4px 24px;
  }

  .plan-fittings__fields {
    display: flex;
    flex-wrap: wrap;
    align-items: flex-start;
    gap: 12px;

    // The width each control needs for its longest value; what is left goes to the armour, the longest name.
    > * {
      flex: 0 1 auto;
    }

    > :nth-child(1) {
      flex: 1 1 290px;
      max-width: 460px;
    }

    > :nth-child(2) {
      width: 84px;
    }

    > :nth-child(3) {
      width: max(130px, 7.5rem);
    }

    > :nth-child(4) {
      width: 11rem;
    }

    > :nth-child(5) {
      width: max(128px, 7.25rem);
    }
  }

  // In the gap to the next line, so that an error that comes or goes moves nothing under the pointer.
  .plan-fittings__fields .v-text-field__details {
    position: absolute;
    top: 100%;
    left: 0;
    padding: 0;
    white-space: nowrap;
  }

  .plan-fittings__bar {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 12px;
  }

  .plan-fittings__filter {
    flex: 1 1 200px;
    max-width: 280px;
  }

  .plan-fittings__add {
    flex: 2 1 320px;
    max-width: 560px;
  }

  .plan-fittings__button.v-btn {
    height: 40px;
  }

  .plan-fittings__table td {
    font-variant-numeric: tabular-nums;
  }

  .plan-fittings__name,
  .plan-fittings__type {
    white-space: normal;
    overflow-wrap: anywhere;
    padding-top: 4px !important;
    padding-bottom: 4px !important;
  }

  .plan-fittings__name {
    min-width: 180px;
  }

  .plan-fittings__type {
    min-width: 7rem;
  }

  .plan-fittings__count {
    display: inline-flex;
    align-items: center;
    gap: 2px;

    .plan-number {
      width: 76px;
    }

    .v-input__slot {
      min-height: 30px !important;
    }

    .v-text-field__details {
      padding: 0;
    }

    input {
      padding: 4px 0;
    }
  }

  .plan-fittings__fixed {
    display: inline-block;
    width: 108px;
    padding-right: 12px;
    text-align: right;
  }

  // Not disabled at none left, so the keyboard keeps its place.
  .plan-fittings__none {
    opacity: 0.4;
  }

  .plan-fittings__out {
    color: var(--ae-muted);
  }
}
</style>
