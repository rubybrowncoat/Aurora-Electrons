<template>
  <help-popover v-if="structured" :label="`Explain ${subject}`" :title="subject" :guide-topic="guideTopic" class="ae-help-marker"><template #activator><v-icon small>mdi-help-circle-outline</v-icon></template><slot>{{ text }}</slot></help-popover>
  <help-tooltip v-else ref="surface" :text="text"><template #activator="{ on, attrs }"><button type="button" class="ae-help-marker" v-bind="attrs" :aria-label="`Explain ${subject}`" v-on="on" @keydown="$refs.surface.open && $event.stopPropagation()" @click.stop.prevent><v-icon small>mdi-help-circle-outline</v-icon></button></template></help-tooltip>
</template>

<script>
import HelpPopover from './HelpPopover.vue'
import HelpTooltip from './HelpTooltip.vue'

export default {
  name: 'HelpMarker',
  components: { HelpPopover, HelpTooltip },
  props: {
    subject: { type: String, required: true },
    text: { type: String, default: '' },
    guideTopic: { type: String, default: null },
  },
  computed: {
    structured () { return Boolean(this.$slots.default || this.guideTopic || this.text.length > 48 || /\n|https?:/.test(this.text)) },
  },
}
</script>

<style lang="scss">
.ae-help-marker { display: inline-flex; align-items: center; justify-content: center; flex: 0 0 24px; width: 24px; height: 24px; margin: -4px 0 -4px 3px; padding: 0; border: 0; background: none; color: var(--ae-muted); vertical-align: middle; cursor: help; }
.ae-help-marker:focus-visible { outline: 2px solid var(--ae-primary); outline-offset: 1px; }
.ae-help-marker .v-icon { color: inherit; }
</style>
