<template>
  <span v-if="text" class="warning--text"><v-icon small color="warning" class="mr-1">mdi-alert-outline</v-icon>{{ text }}</span>
</template>

<script>
// A warning in a cell of a table, nothing without one.
export default {
  name: 'WarningText',
  props: {
    text: { type: String, default: '' },
  },
}
</script>
