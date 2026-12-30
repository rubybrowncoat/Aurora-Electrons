<template>
  <v-alert :type="held ? 'info' : pending ? undefined : 'warning'" :icon="held ? 'mdi-flask-outline' : pending ? 'mdi-progress-clock' : undefined" outlined dense class="variant-notice" role="status" data-variant="notice" :data-variant-state="link.state">
    <div class="variant-notice__row">
      <div class="variant-notice__text">
        <template v-if="held">
          <div><strong>{{ variant.plan.name }}</strong> is a hypothetical class from the plan {{ variant.planName }}, based on {{ variant.baseName ? `the saved class ${variant.baseName}` : 'a blank hull' }}<template v-if="engines">, with {{ engines }}</template>.</div>
          <div class="body-2">The game holds no such class, so no yard can be assigned it until it is {{ awaited }} there.<template v-if="variant.undesigned.length"> Parts to design and research first: {{ variant.undesigned.map(({ name }) => name).join(', ') }}.</template></div>
          <div v-if="link.text" class="body-2 warning--text" data-variant="changed">{{ link.text }}</div>
        </template>
        <template v-else>
          <div>{{ pending ? 'Reading the class plan of the link.' : link.text }}</div>
          <div v-if="!pending" class="body-2" data-variant="next">{{ link.entry ? 'Open the plan in the Class Planner and follow the Shipyards link of the alternative again, or pick a class on this page.' : 'Pick a class on this page, or open a saved plan in the Class Planner and follow its Shipyards link.' }}</div>
        </template>
      </div>
      <div class="variant-notice__actions">
        <v-btn v-if="planner" small text :to="planner" data-variant="planner"><v-icon small left>{{ plannerIcon }}</v-icon>Class Planner</v-btn>
        <v-btn v-if="!pending" small text data-variant="close" @click="$emit('close')">{{ held ? 'Remove' : 'Dismiss' }}</v-btn>
      </div>
    </div>
  </v-alert>
</template>

<script>
import { classPlannerLink } from '../../utilities/class-links'
import { linkTo } from '../../utilities/deep-links'
import { pageByRoute } from '../../utilities/navigation'
import { awaitedOf } from '../../utilities/refits'

// What the yards are judged against when a link names an alternative of a class plan: the alternative and the saved class it came from, or why it is not opened. `link` is what `loadVariant` or `planLinkState` of utilities/class-links.js gives.
export default {
  name: 'VariantNotice',
  props: {
    link: { type: Object, required: true },
  },
  data: () => ({ plannerIcon: pageByRoute['/class-planner'].icon }),
  computed: {
    variant() {
      return this.link.variant || null
    },
    engines() {
      return this.variant.engines.map(({ name, count }) => `${count} × ${name}`).join(' and ')
    },
    awaited() {
      return awaitedOf('build', this.variant).words
    },
    held() {
      return this.variant !== null
    },
    pending() {
      return this.link.state === 'pending'
    },
    // The alternative, or the plan it is gone from where that is still saved.
    planner() {
      return this.held ? classPlannerLink(this.variant) : this.link.entry ? linkTo.classPlanner({ plan: this.link.entry.uuid }) : null
    },
  },
}
</script>

<style lang="scss">
.variant-notice__row {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px 16px;
}

.variant-notice__text {
  flex: 1 1 480px;
  min-width: 0;
}

.variant-notice__actions {
  display: flex;
  flex-wrap: wrap;
  gap: 4px;
}
</style>
