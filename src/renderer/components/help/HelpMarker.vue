<template>
  <help-popover v-if="structured" :label="`Explain ${subject}`" :title="subject" class="ae-help-marker"><template #activator><v-icon small>mdi-help-circle-outline</v-icon></template><slot><ui-prose v-if="prose !== null" :text="prose" /><template v-else>{{ text }}</template></slot></help-popover>
  <help-tooltip v-else :text="text" :prose="prose" dedicated><template #activator="{ on, attrs }"><button type="button" class="ae-help-marker" v-bind="attrs" :aria-label="`Explain ${subject}`" v-on="on" @click.prevent><v-icon small>mdi-help-circle-outline</v-icon></button></template></help-tooltip>
</template>

<script>
import { labelRefWords, stripLabelRefs } from '../../utilities/label-ref'
import HelpPopover from './HelpPopover.vue'
import HelpTooltip from './HelpTooltip.vue'
import UiProse from './UiProse.vue'

export default {
  name: 'HelpMarker',
  components: { HelpPopover, HelpTooltip, UiProse },
  props: {
    subject: { type: String, required: true },
    text: { type: String, default: '' },
    prose: { type: [String, Array], default: null },
  },
  computed: {
    structured () {
      if (this.$slots.default) return true

      const content = this.prose === null ? this.text : typeof this.prose === 'string' ? stripLabelRefs(this.prose) : labelRefWords(this.prose)

      return content.length > 48 || /\n|https?:/.test(content)
    },
  },
}
</script>

<style lang="scss">
.ae-help-marker { display: inline-flex; align-items: center; justify-content: center; flex: 0 0 24px; width: 24px; height: 24px; margin: -4px 0 -4px 3px; padding: 0; border: 0; background: none; color: var(--ae-muted); vertical-align: middle; cursor: help; }
.ae-help-marker:focus-visible { outline: 2px solid var(--ae-primary); outline-offset: 1px; }
.ae-help-marker .v-icon { color: inherit; }
</style>
