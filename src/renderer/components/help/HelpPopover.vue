<template>
  <span class="ae-help-popover-anchor">
    <v-menu v-model="open" :attach="attachTarget" :transition="false" :close-on-content-click="false" :max-width="maxWidth" offset-y content-class="ae-help-popover">
      <template #activator="{ on, attrs }">
        <button ref="trigger" type="button" class="ae-help-popover__trigger" :class="{ 'ae-help-popover__trigger--compact': compact }" data-help-trigger v-bind="attrs" :aria-label="label" :aria-expanded="open ? 'true' : 'false'" :tabindex="tabIndex" v-on="on" @keydown="open && $event.stopPropagation()" @click.stop.prevent><slot name="activator"><v-icon small>mdi-help-circle-outline</v-icon></slot></button>
      </template>
      <div ref="content" class="ae-help-popover__body" role="dialog" aria-modal="false" tabindex="-1" :aria-label="label">
        <h3 v-if="title" class="ae-help-popover__title">{{ title }}</h3>
        <div class="ae-help-popover__content"><slot /><help-terms v-if="termIds.length" :ids="termIds" /></div>
        <div v-if="guideTopic" class="ae-help-popover__foot"><button type="button" class="text-button" @click="openGuide">Open in the guide</button></div>
      </div>
    </v-menu>
  </span>
</template>

<script>
import { pushHelpSurface, removeHelpSurface } from '../../utilities/help-surfaces'
import HelpTerms from './HelpTerms.vue'

export default {
  name: 'HelpPopover',
  components: { HelpTerms },
  props: {
    label: { type: String, required: true },
    tabIndex: { type: Number, default: 0 },
    compact: { type: Boolean, default: false },
    title: { type: String, default: '' },
    maxWidth: { type: [Number, String], default: 420 },
    guideTopic: { type: String, default: null },
    termIds: { type: Array, default: () => [] },
  },
  data () { return { open: false, attachTarget: false } },
  watch: {
    open (value) {
      if (value) { pushHelpSurface(this); this.$nextTick(() => this.$refs.content && this.$refs.content.focus()) } else removeHelpSurface(this)
    },
  },
  mounted () { this.attachTarget = this.$refs.trigger.closest('.v-dialog') || false },
  beforeDestroy () { removeHelpSurface(this) },
  methods: {
    onHelpEscape () { this.open = false; this.$nextTick(() => this.$refs.trigger && this.$refs.trigger.isConnected && this.$refs.trigger.focus()); return true },
    openGuide () { this.open = false; this.$store.dispatch('guide/openTopic', { topicId: this.guideTopic }) },
  },
}
</script>

<style lang="scss" scoped>
.ae-help-popover__trigger { display: inline-flex; align-items: center; justify-content: center; min-width: 24px; height: 24px; padding: 0; border: 0; background: none; color: var(--ae-muted); vertical-align: middle; cursor: pointer; }
.ae-help-popover__trigger--compact { min-width: 0; height: auto; }
.ae-help-popover__trigger:focus-visible { outline: 2px solid var(--ae-primary); outline-offset: 1px; }
.ae-help-popover__body { padding: 10px 12px; }
.ae-help-popover__title { margin: 0 0 6px; font-size: calc(13px * var(--ae-font-scale)); }
.ae-help-popover__content { white-space: pre-line; font-size: calc(12px * var(--ae-font-scale)); line-height: 1.4; }
.ae-help-popover__foot { margin-top: 8px; }
</style>
