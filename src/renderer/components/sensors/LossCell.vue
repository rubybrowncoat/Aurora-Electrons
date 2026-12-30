<template>
  <div class="py-1">
    <div v-for="(line, index) in lines" :key="index" class="loss-cell">
      <span class="text-no-wrap" :class="index ? 'caption text--secondary' : ''"><span :class="index ? '' : tone">{{ line }}</span><provenance-mark v-if="!index && loss.result" :result="loss.result" /></span><v-chip v-if="dropped && index === lines.length - 1" x-small outlined color="error">Loses the target</v-chip>
    </div>
  </div>
</template>

<script>
import ProvenanceMark from '../page/ProvenanceMark.vue'

// What a loss leaves (`lossView` of utilities/sensor-view.js), as a table cell of one or two lines that never break. `dropped` marks a loss after which the target, reached now, is out of reach: beside the last line, or under it where the column is too narrow for both.
export default {
  name: 'LossCell',
  components: { ProvenanceMark },
  props: {
    loss: { type: Object, required: true },
    dropped: { type: Boolean, default: false },
  },
  computed: {
    lines() {
      return [this.loss.text, this.loss.detail].filter(Boolean)
    },

    tone() {
      return this.loss.idle ? 'text--secondary' : this.loss.tone ? `${this.loss.tone}--text` : ''
    },
  },
}
</script>

<style lang="scss" scoped>
.loss-cell {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  column-gap: 8px;
}
</style>
