<template>
  <div v-if="next.length" class="panel-body pt-3 body-2" data-plan="next-tech">
    <span class="text--secondary">Next technology:</span>
    <span v-for="tech in next" :key="tech.id" class="text-no-wrap mr-3"> {{ tech.name }}<page-link :to="linkTo.techTree({ tech: tech.id })" :name="tech.name" /></span>
  </div>
</template>

<script>
import { linkTo } from '../../../utilities/deep-links'
import PageLink from '../../page/PageLink.vue'

// The next level of each of the tech lines `types`, one the race can research now where there is one, linked to the Tech Tree. `techs` is a loadTechChoices result.
export default {
  name: 'PlanNextTech',
  components: { PageLink },
  props: {
    techs: { type: Object, required: true },
    types: { type: Array, required: true },
  },
  data: () => ({ linkTo }),
  computed: {
    next() {
      return this.types.map((type) => this.techs.lines[type]).map(({ next, pick, candidates }) => next || candidates.find(({ cost }) => !pick || cost > pick.cost)).filter(Boolean)
    },
  },
}
</script>
