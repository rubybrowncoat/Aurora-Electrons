<template>
  <v-card is="page-section" section="deployment.start" class="panel" data-summary="State the clocks and stocks the planned ship leaves with." elevation="1">
    <div class="panel-head">
      <span>Clocks and stocks at the start</span>
      <span class="deployment-start__tools">
        <v-btn small outlined data-mission-action="fresh" @click="set(fresh)">Fresh from the yard</v-btn>
        <v-btn small text :disabled="missing.length === fields.length" data-mission-action="clear-state" @click="set(blank)">Clear</v-btn>
      </span>
    </div>
    <section-guide topic="deployment.start" />
    <div class="panel-body">
      <div v-guide-anchor="'deployment.start.fields'" class="deployment-start__fields">
        <mission-number v-for="field in fields" :key="field.key" :value="shown(field)" :name="`${field.label} (${field.unit})`" :label="field.label" :suffix="field.unit" :max="field.max" :data-state="field.key" @change="(value) => set({ [field.key]: value === null ? null : value / field.scale })" />
      </div>
      <div v-if="missing.length" class="body-2 mt-3" data-mission="not-stated"><v-icon small color="warning" class="mr-1">mdi-help-circle-outline</v-icon>Not stated: {{ missing.join(', ') }}. The figures that rest on {{ missing.length === 1 ? 'it' : 'them' }} stay unknown.</div>
      <div v-else class="body-2 text--secondary mt-3">Every clock and stock is stated for the plan and not read from a ship.</div>
    </div>
  </v-card>
</template>

<script>
import { NO_STATE } from '../../../utilities/deployment-plan'
import SectionGuide from '../../guide/SectionGuide.vue'
import PageSection from '../../page/PageSection.vue'
import MissionNumber from './mission-number'

const FIELDS = Object.freeze([
  { key: 'clockYears', label: 'Maintenance clock', unit: 'years', scale: 1, max: 1000 },
  { key: 'deploymentMonths', label: 'Since shore leave', unit: 'months', scale: 1, max: 12000 },
  { key: 'fuelShare', label: 'Fuel aboard', unit: '% of tanks', scale: 100, max: 100 },
  { key: 'supplyShare', label: 'Supplies aboard', unit: '% of stores', scale: 100, max: 100 },
])
const FRESH = Object.freeze({ clockYears: 0, deploymentMonths: 0, fuelShare: 1, supplyShare: 1 })

// What the plan states about a ship that does not exist yet. A field left empty is not stated, and nothing fills it in.
export default {
  name: 'DeploymentStart',
  components: { MissionNumber, PageSection, SectionGuide },
  props: {
    state: { type: Object, required: true },
  },
  data: () => ({ fields: FIELDS, fresh: FRESH, blank: NO_STATE }),
  computed: {
    missing() {
      return FIELDS.filter(({ key }) => this.state[key] === null).map(({ label }) => label.toLowerCase())
    },
  },
  methods: {
    shown({ key, scale }) {
      return this.state[key] === null ? null : Number((this.state[key] * scale).toPrecision(12))
    },
    set(patch) {
      this.$emit('change', { ...this.state, ...patch })
    },
  },
}
</script>

<style lang="scss">
.deployment-start__tools {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
}

.deployment-start__fields {
  display: flex;
  flex-wrap: wrap;
  gap: 12px;
  padding-top: 6px;

  > .plan-number {
    flex: 0 1 250px;
  }
}
</style>
