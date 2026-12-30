<template>
  <help-tooltip v-if="listed" prose="Filters the [[ui:Events]] list to the days and the event types of these messages, so it can hold others as well.">
    <template #activator="{ on, attrs }"><v-btn small text v-bind="{ ...$attrs, ...attrs }" v-on="on" @click="$emit('click')"><v-icon small left>mdi-text-box-search-outline</v-icon>Show in Events</v-btn></template>
  </help-tooltip>
</template>

<script>
import HelpTooltip from '../help/HelpTooltip.vue'

// The button of a Game Log section that shows its messages in the page's Events list, there only while that list is: a custom page may lack it or hold it folded, and only the page itself unfolds it. The list has no filter for the messages of one battle or of one kind, which the tooltip says. Attributes go to the button.
export default {
  components: { HelpTooltip },
  inject: { sectionHost: { default: null } },
  inheritAttrs: false,
  computed: {
    listed() {
      return this.sectionHost ? this.sectionHost.placed('log.events') && !this.sectionHost.folded('log.events') : !this.$store.getters['sections/isHidden']('log.events')
    },
  },
}
</script>
