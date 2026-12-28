<template>
  <span class="plan-figure"><span :class="{ 'text--secondary': value === null }">{{ padded(value, digits) }}</span><provenance-mark v-if="result && value === null" :result="result" /><span v-if="change !== null" class="plan-figure__change caption text--secondary">{{ signed(change, digits) }}</span></span>
</template>

<script>
import { changeOf } from '../../../utilities/class-plan-view'
import ProvenanceMark from '../../page/ProvenanceMark.vue'
import planFormat from './plan-format'

// A figure of a plan with its change from another fit's (`from`) under it. A figure that is not known is a dash with the mark that names what is missing.
export default {
  name: 'PlanFigure',
  components: { ProvenanceMark },
  mixins: [planFormat],
  props: {
    value: { type: Number, default: null },
    from: { type: Number, default: null },
    digits: { type: Number, default: 0 },
    result: { type: Object, default: null },
  },
  computed: {
    change() {
      return changeOf(this.value, this.from, this.digits)
    },
  },
}
</script>

<style lang="scss">
.plan-figure {
  white-space: nowrap;
  font-variant-numeric: tabular-nums;
}

.plan-figure__change {
  display: block;
  line-height: 1.2;
}
</style>
