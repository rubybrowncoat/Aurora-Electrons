<template>
  <div class="tool tool--figure">
    <div class="tool__label caption text--secondary">{{ field.label }}</div>
    <v-text-field :value="value" type="text" :suffix="field.suffix" :placeholder="disabled ? '' : field.blank || 'Unknown'" :error-messages="read.problem" :messages="read.note" :disabled="disabled" :aria-label="field.hint" dense outlined hide-details="auto" :data-lead-input="name" @input="$emit('input', $event || '')" />
  </div>
</template>

<script>
import { LEAD_FIELDS, readLeadField } from '../../utilities/lead-time-view'

// One typed input of the Lead time mode, `name` a key of LEAD_FIELDS, with what is wrong with it, or what it runs as, under it.
export default {
  name: 'LeadField',
  props: {
    name: { type: String, required: true },
    value: { type: String, required: true },
    disabled: { type: Boolean, default: false },
  },
  computed: {
    field() {
      return LEAD_FIELDS[this.name]
    },

    read() {
      return readLeadField(this.name, this.value)
    },
  },
}
</script>
