<template>
  <v-text-field :value="text" :label="label" :aria-label="name" :suffix="suffix" :disabled="disabled" :error-messages="error" :inputmode="whole ? 'numeric' : 'decimal'" :class="{ 'plan-number--right': right }" class="plan-number" dense outlined hide-details="auto" autocomplete="off" @input="type" @blur="settle" @keydown.enter="settle" @keydown.up.prevent="nudge(1)" @keydown.down.prevent="nudge(-1)" />
</template>

<script>
import { parseNumber } from '../../../utilities/sweep-domain'

// How long typing rests before the figure is taken, so that the digits of one count are not each worked out as a fit.
const REST_MS = 180

// A figure of a plan, typed. `change` is emitted with a figure the field accepts, once typing rests, the field is left or Enter is pressed; anything else stays in the field with its error and the plan keeps its last good figure. A figure set from outside replaces the text.
export default {
  name: 'PlanNumber',
  props: {
    value: { type: Number, default: null },
    name: { type: String, required: true },
    label: { type: String, default: undefined },
    suffix: { type: String, default: undefined },
    min: { type: Number, default: 0 },
    // Whether `min` itself is refused, for a figure that has to be above it.
    above: { type: Boolean, default: false },
    max: { type: Number, default: 100000 },
    whole: { type: Boolean, default: false },
    disabled: { type: Boolean, default: false },
    right: { type: Boolean, default: false },
  },
  data() {
    return { text: this.value === null ? '' : String(this.value), error: '' }
  },
  watch: {
    value(value) {
      const read = this.read(this.text)

      if (read.error || read.value !== value) {
        this.text = value === null ? '' : String(value)
        this.error = ''
      }
    },
  },
  beforeDestroy() {
    clearTimeout(this.timer)
  },
  methods: {
    read(text) {
      const { value, error } = parseNumber(String(text ?? ''))

      if (error) return { error }
      if (this.whole && !Number.isInteger(value)) return { error: 'Enter a whole number.' }
      if (this.above ? value <= this.min : value < this.min) return { error: this.above ? `Enter more than ${this.min}.` : `Enter ${this.min} or more.` }
      if (value > this.max) return { error: `Enter ${this.max} or less.` }

      return { value }
    },
    type(text) {
      this.text = text
      clearTimeout(this.timer)
      this.timer = setTimeout(this.settle, REST_MS)
    },
    settle() {
      clearTimeout(this.timer)
      const { value, error } = this.read(this.text)

      this.error = error || ''
      if (!error && value !== this.value) this.$emit('change', value)
    },
    nudge(step) {
      if (!this.whole) return
      const { value, error } = this.read(this.text)

      if (error) return
      const next = Math.min(this.max, Math.max(this.min, value + step))

      this.text = String(next)
      this.settle()
    },
  },
}
</script>

<style lang="scss">
.plan-number--right input {
  text-align: right;
}
</style>
