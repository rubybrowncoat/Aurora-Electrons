<template>
  <span class="text-no-wrap" :data-readiness="state"><v-icon small class="mr-1" :color="view.color" aria-hidden="true">{{ view.icon }}</v-icon><template v-if="count !== null">{{ count }} {{ view.label.toLowerCase() }}</template><template v-else>{{ view.label }}</template></span>
</template>

<script>
import { STATE_VIEW } from '../../utilities/readiness-view'

// Whether a weapon is ready, blocked or unknown, by mark and word, or how many are.
export default {
  name: 'StateMark',
  props: {
    state: { type: String, required: true },
    // The number as the page writes it; null for the state alone.
    count: { type: String, default: null },
  },
  computed: {
    view() {
      return STATE_VIEW[this.state]
    },
  },
}
</script>
