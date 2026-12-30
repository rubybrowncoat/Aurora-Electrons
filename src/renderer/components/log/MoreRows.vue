<template>
  <v-btn v-if="total > shown" small text class="mt-1" data-more-rows :data-shown="shown" :data-total="total" @click="$emit('more')">Show {{ count(Math.min(step, total - shown)) }} more of {{ count(total) }}</v-btn>
</template>

<script>
import countFormat from '../../mixins/count-format'

// The button that ends a list shown a stretch at a time: how many of `total` rows the next `step` adds to the `shown` ones. Nothing once all are shown.
export default {
  mixins: [countFormat],
  props: {
    shown: { type: Number, required: true },
    total: { type: Number, required: true },
    step: { type: Number, required: true },
  },
}
</script>
