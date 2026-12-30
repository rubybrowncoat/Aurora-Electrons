<template>
  <v-card is="page-section" section="deployment.gaps" class="panel" data-summary="See what the figures leave out and which way each gap bends them." elevation="1">
    <div class="panel-head">
      <span>What is not counted</span>
    </div>
    <section-guide topic="deployment.gaps" />
    <dl v-guide-anchor="'deployment.gaps.list'" class="panel-body deployment-gaps">
      <div v-for="gap in gaps" :key="gap.title">
        <dt>{{ gap.title }}</dt>
        <dd class="text--secondary">{{ gap.text }}</dd>
      </div>
    </dl>
  </v-card>
</template>

<script>
import SectionGuide from '../../guide/SectionGuide.vue'
import PageSection from '../../page/PageSection.vue'

const GAPS = Object.freeze([
  { title: 'Places without an arrival position', text: 'Every body is taken where the fleet meets it. A place that cannot be worked out keeps its saved position, and the note under the route legs gives the reason.' },
  { title: 'Longer construction cycles', text: 'Shore leave, maintenance and hangars move the clocks once a construction cycle, counted here at its shortest. Longer cycles move them later.' },
  { title: 'Other fleets at a stop', text: 'A stop finds the stocks, the capacity and the ships the place has now. What others draw or bring until then is not known.' },
  { title: 'Failures', text: 'Supplies follow an average. A single repair can cost more than a ship has aboard, and an early run of failures can empty its stores long before the day shown.' },
  { title: 'Officers, crew and training', text: 'The engineering bonus of an officer lowers the failure chance and is left out. Crew performance is taken as it is now. A fleet under a Training command ages and burns fuel faster, so its figures are unknown.' },
  { title: 'The odds of coming home', text: 'No figure here is a chance that the trip goes well, and a checklist that is met is no promise of one.' },
])

// What governs reading every figure of the page.
export default {
  name: 'DeploymentGaps',
  components: { PageSection, SectionGuide },
  data: () => ({ gaps: GAPS }),
}
</script>

<style lang="scss">
.deployment-gaps {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(min(100%, 320px), 1fr));
  gap: 12px 32px;
  margin: 0;

  dt {
    font-weight: 500;
  }

  dd {
    margin: 0;
  }
}
</style>
