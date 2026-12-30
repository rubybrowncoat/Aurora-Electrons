<template>
  <v-card is="page-section" section="class-planner.armour" class="panel" data-summary="Compare armour layers by their effect on size, cost, speed, range and expected maintenance life." elevation="1">
    <div class="panel-head">
      <span>Armour layers</span>
      <span class="body-2 text--secondary">{{ fit.name }}</span>
    </div>
    <section-guide topic="class-planner.armour" />
    <template v-if="open">
      <div v-if="plan.noArmour" class="panel-body text--secondary">The hull has no armour, so it has one layer of structural shell.</div>
      <plan-sweep v-else v-guide-anchor="'class-planner.armour.table'" :table="tables.layers" input-label="Layers" :columns="columns" :current="plan.layers" :editable="editable" data-plan="armour" @apply="(layers) => change({ layers })" />
    </template>
  </v-card>
</template>

<script>
import { armourTable } from '../../../utilities/class-plan'
import { SWEEP_COLUMNS, around } from '../../../utilities/class-plan-view'
import SectionGuide from '../../guide/SectionGuide.vue'
import PageSection from '../../page/PageSection.vue'
import PlanSweep from './PlanSweep.vue'
import planSection from './plan-section'

export default {
  name: 'PlanArmour',
  components: { PageSection, PlanSweep, SectionGuide },
  mixins: [planSection('class-planner.armour', {
    layers() {
      const { plan, context, evaluation } = this

      return plan.noArmour ? [] : around(plan.layers, 1).map((layers) => () => (layers === plan.layers ? { input: layers, evaluation } : armourTable(plan, context, [layers])[0]))
    },
  })],
  data: () => ({ columns: ['armourHS', 'armourBP', 'tons', 'costBP', 'speedKmS', 'rangeKm', 'maintenanceLife'].map((key) => SWEEP_COLUMNS[key]) }),
}
</script>
