<template>
  <span class="mission-figure">
    <span v-if="words" class="text--secondary">{{ words }}</span>
    <template v-else-if="known">{{ boundWords }}{{ text }}{{ unit }}</template>
    <span v-else class="mission-figure__unknown" data-unknown>Unknown<provenance-mark v-if="result" :result="result" /></span>
  </span>
</template>

<script>
import { isAvailable } from '../../../utilities/provenance'
import ProvenanceMark from '../../page/ProvenanceMark.vue'
import planFormat from '../class/plan-format'

// One figure of the mission. One that is not known reads "Unknown" beside the mark that names what is missing. `words` stand in where the figure does not apply to the ship. `bound` 'most' or 'least' marks one that is only a limit of the figure. With `trace` one that is above zero but too small for its digits says so.
export default {
  name: 'MissionFigure',
  components: { ProvenanceMark },
  mixins: [planFormat],
  props: {
    result: { type: Object, default: null },
    words: { type: String, default: '' },
    scale: { type: Number, default: 1 },
    digits: { type: Number, default: 0 },
    unit: { type: String, default: '' },
    trace: { type: Boolean, default: false },
    bound: { type: String, default: null },
  },
  computed: {
    boundWords() {
      return this.bound ? `at ${this.bound} ` : ''
    },
    known() {
      return isAvailable(this.result)
    },
    text() {
      const value = this.result.value * this.scale
      const least = 10 ** -this.digits

      return this.trace && value > 0 && value < least / 2 ? `under ${this.padded(least, this.digits)}` : this.padded(value, this.digits)
    },
  },
}
</script>

<style lang="scss">
.mission-figure {
  white-space: nowrap;
  font-variant-numeric: tabular-nums;
}

.mission-figure__unknown {
  color: var(--ae-muted);
}
</style>
