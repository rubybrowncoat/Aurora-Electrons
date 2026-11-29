<template>
  <v-tooltip ref="surface" v-model="open" :attach="attachTarget" transition="none" :bottom="placement === 'bottom'" :top="placement === 'top'" :left="placement === 'left'" :right="placement === 'right'" :max-width="maxWidth" :open-on-hover="false" :open-on-focus="false" :open-on-click="false" :disabled="disabled" content-class="ae-help-tooltip">
    <template #activator="{ attrs }"><slot name="activator" v-bind="{ on: helpListeners(dedicated), attrs: describedAttrs(attrs) }" /></template>
    <span :id="tooltipId" role="tooltip"><ui-prose v-if="prose !== null" :text="prose" /><template v-else-if="text">{{ text }}</template><slot v-else /></span>
  </v-tooltip>
</template>

<script>
import { helpTrigger } from '../../utilities/help-surfaces'
import UiProse from './UiProse.vue'

// Vuetify's detachable moves a tooltip's activator out beside the tooltip's own empty root, so a menu or dialog that takes this component as its activator would measure that root (a box of no size at the top left) and place itself there. Vuetify hands the lookup to a component it recognises by the name `activatable` on the `options` of one of its mixins; this one carries the name and answers with the control the tooltip wraps.
const ActivatorOwner = { options: { name: 'activatable' } }

// The passive help shell: text only, never a control inside. When it opens and closes is the shared trigger policy of utilities/help-surfaces.js.
export default {
  name: 'HelpTooltip',
  components: { UiProse },
  mixins: [helpTrigger, ActivatorOwner],
  props: {
    text: { type: String, default: null },
    prose: { type: [String, Array], default: null },
    dedicated: { type: Boolean, default: false },
    placement: { type: String, default: 'top', validator: (value) => ['top', 'bottom', 'left', 'right'].includes(value) },
    maxWidth: { type: [Number, String], default: 320 },
    disabled: { type: Boolean, default: false },
  },
  data () { return { originalDescription: null, attachTarget: false } },
  computed: { tooltipId () { return `ae-help-tip-${this._uid}` } },
  watch: {
    open (value) {
      if (!value) return
      const trigger = this.$refs.surface.getActivator()
      this.originalDescription = trigger ? (trigger.getAttribute('aria-describedby') || '').split(/\s+/).filter((id) => id && id !== this.tooltipId).join(' ') : ''
    },
    disabled (value) {
      if (!value) return
      this.helpClear()
      this.open = false
    },
  },
  mounted () { const trigger = this.$refs.surface.getActivator(); this.attachTarget = (trigger && trigger.closest('.v-dialog')) || false },
  methods: {
    getActivator () { return this.$refs.surface ? this.$refs.surface.getActivator() : null },
    describedAttrs (attrs) {
      const result = { ...attrs }
      if (!this.disabled) result['data-help-trigger'] = ''
      delete result['aria-haspopup']
      delete result['aria-expanded']
      if (this.open) result['aria-describedby'] = [this.originalDescription, this.tooltipId].filter(Boolean).join(' ')
      else if (this.originalDescription !== null) result['aria-describedby'] = this.originalDescription || null
      return result
    },
  },
}
</script>
