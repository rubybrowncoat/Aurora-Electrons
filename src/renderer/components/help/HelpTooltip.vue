<template>
  <v-tooltip ref="surface" v-model="open" :attach="attachTarget" transition="none" :bottom="placement === 'bottom'" :top="placement === 'top'" :left="placement === 'left'" :right="placement === 'right'" :max-width="maxWidth" :open-delay="openDelay" :close-delay="closeDelay" :disabled="disabled" content-class="ae-help-tooltip">
    <template #activator="{ on, attrs }"><slot name="activator" v-bind="{ on, attrs: describedAttrs(attrs) }" /></template>
    <span :id="tooltipId" role="tooltip" @mouseenter="hold" @mouseleave="leave"><template v-if="text">{{ text }}</template><slot v-else /></span>
  </v-tooltip>
</template>

<script>
import { pushHelpSurface, removeHelpSurface } from '../../utilities/help-surfaces'

export default {
  name: 'HelpTooltip',
  props: {
    text: { type: String, default: null },
    placement: { type: String, default: 'top', validator: (value) => ['top', 'bottom', 'left', 'right'].includes(value) },
    maxWidth: { type: [Number, String], default: 320 },
    openDelay: { type: Number, default: 350 },
    closeDelay: { type: Number, default: 120 },
    disabled: { type: Boolean, default: false },
  },
  data () { return { open: false, originalDescription: null, attachTarget: false } },
  computed: { tooltipId () { return `ae-help-tip-${this._uid}` } },
  watch: {
    open (value) {
      if (value) {
        const trigger = this.$refs.surface.getActivator()
        this.originalDescription = trigger ? (trigger.getAttribute('aria-describedby') || '').split(/\s+/).filter((id) => id && id !== this.tooltipId).join(' ') : ''
        pushHelpSurface(this)
      } else removeHelpSurface(this)
    },
  },
  mounted () { const trigger = this.$refs.surface.getActivator(); this.attachTarget = (trigger && trigger.closest('.v-dialog')) || false },
  beforeDestroy () { removeHelpSurface(this) },
  methods: {
    describedAttrs (attrs) {
      const result = { ...attrs }
      if (!this.disabled) result['data-help-trigger'] = ''
      delete result['aria-haspopup']
      delete result['aria-expanded']
      if (this.open) result['aria-describedby'] = [this.originalDescription, this.tooltipId].filter(Boolean).join(' ')
      else if (this.originalDescription !== null) result['aria-describedby'] = this.originalDescription || null
      return result
    },
    hold () { this.$refs.surface.runDelay('open') },
    leave () { this.$refs.surface.runDelay('close') },
    onHelpEscape () { this.open = false; return true },
  },
}
</script>
