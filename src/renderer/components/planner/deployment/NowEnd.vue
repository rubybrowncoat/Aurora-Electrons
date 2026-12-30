<template>
  <span class="now-end" :class="{ 'text-no-wrap': endKnown }">
    <span v-if="words" class="text--secondary">{{ words }}</span>
    <template v-else><span data-at="now"><mission-figure :result="now" :scale="scale" :digits="digits" /></span><template v-if="!bothUnknown"><span aria-hidden="true" class="now-end__arrow">→</span><span class="d-sr-only"> to </span><wbr><span data-at="end"><mission-figure :result="end" :scale="scale" :digits="digits" /></span></template></template>
  </span>
</template>

<script>
import { isAvailable } from '../../../utilities/provenance'
import MissionFigure from './MissionFigure.vue'

// A figure now and at the end of the mission. Two unknown ends are one "Unknown", and a single one goes on a second line where the column is narrow.
export default {
  name: 'NowEnd',
  components: { MissionFigure },
  props: {
    now: { type: Object, required: true },
    end: { type: Object, required: true },
    words: { type: String, default: '' },
    scale: { type: Number, default: 1 },
    digits: { type: Number, default: 0 },
  },
  computed: {
    endKnown() {
      return isAvailable(this.end)
    },
    bothUnknown() {
      return !isAvailable(this.now) && !isAvailable(this.end)
    },
  },
}
</script>

<style lang="scss">
.now-end__arrow {
  margin: 0 2px;
  color: var(--ae-muted);
}
</style>
