<template>
  <span class="text-no-wrap" :data-value="figure.value" :data-at-least="figure.atLeast ? '' : null"><template v-if="figure.value === null"><span class="text--secondary">{{ inline ? 'not known' : 'Not known' }}</span></template><template v-else>{{ figure.atLeast ? (inline ? 'at least ' : 'At least ') : '' }}{{ count(figure.value) }}<provenance-mark v-if="figure.result" :result="figure.result" /></template></span>
</template>

<script>
import countFormat from '../../mixins/count-format'
import ProvenanceMark from '../page/ProvenanceMark.vue'

// A figure of utilities/defence-view.js: its count with its status mark, the least there is, or that it is not known.
export default {
  name: 'DefenceFigure',
  components: { ProvenanceMark },
  mixins: [countFormat],
  props: {
    figure: { type: Object, required: true },
    // Inside a sentence, so that its words start small.
    inline: { type: Boolean, default: false },
  },
}
</script>
