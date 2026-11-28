<template>
  <span class="ae-help-popover-anchor">
    <v-menu ref="surface" v-model="open" :attach="attachTarget" :transition="false" :open-on-click="false" :close-on-click="false" :close-on-content-click="false" disable-keys :max-width="maxWidth" max-height="calc(100vh - 24px)" offset-y content-class="ae-help-popover">
      <template #activator="{ attrs }">
        <button ref="trigger" type="button" class="ae-help-popover__trigger" :class="{ 'ae-help-popover__trigger--compact': compact }" data-help-trigger v-bind="attrs" :aria-label="label" aria-haspopup="dialog" :aria-expanded="open ? 'true' : 'false'" :tabindex="tabIndex" v-on="helpListeners(true)" @click.stop.prevent="enter"><slot name="activator"><v-icon small>mdi-help-circle-outline</v-icon></slot></button>
      </template>
      <div ref="content" class="ae-help-popover__body" role="dialog" aria-modal="false" tabindex="-1" :aria-label="label">
        <h3 v-if="title" class="ae-help-popover__title">{{ title }}</h3>
        <div class="ae-help-popover__content"><slot /><template v-if="termIds.length"><div class="ae-help-popover__glossary-title">Glossary</div><help-terms :ids="termIds" class="ae-help-popover__glossary" /></template></div>
      </div>
    </v-menu>
  </span>
</template>

<script>
import { helpTrigger } from '../../utilities/help-surfaces'
import HelpTerms from './HelpTerms.vue'

// The structured help shell: a nonmodal surface whose content may hold controls. It opens like the passive shell (utilities/help-surfaces.js); Enter or Space on the trigger also keeps it open and moves focus into it. The trigger's click never reaches the host it sits in. A surface taller than the window scrolls. The glossary terms it lists follow its own content under a heading of their own, a little smaller and fainter.
export default {
  name: 'HelpPopover',
  components: { HelpTerms },
  mixins: [helpTrigger],
  props: {
    label: { type: String, required: true },
    tabIndex: { type: Number, default: 0 },
    compact: { type: Boolean, default: false },
    title: { type: String, default: '' },
    maxWidth: { type: [Number, String], default: 420 },
    termIds: { type: Array, default: () => [] },
  },
  data () { return { attachTarget: false } },
  mounted () { this.attachTarget = this.$refs.trigger.closest('.v-dialog') || false },
  methods: {
    // A click from the keyboard (Enter or Space) carries no pointer detail; a mouse click opens nothing and a tap opens on its pointerup.
    enter (event) {
      if (event.detail !== 0) return
      this.helpPin()
      this.helpFocusWhenShown(() => this.$refs.content)
    },
  },
}
</script>

<style lang="scss" scoped>
.ae-help-popover__trigger { display: inline-flex; align-items: center; justify-content: center; min-width: 24px; height: 24px; padding: 0; border: 0; background: none; color: var(--ae-muted); vertical-align: middle; cursor: help; }
.ae-help-popover__trigger--compact { min-width: 0; height: auto; }
.ae-help-popover__trigger:focus-visible { outline: 2px solid var(--ae-primary); outline-offset: 1px; }
.ae-help-popover__body { padding: 10px 12px; }
.ae-help-popover__title { margin: 0 0 6px; font-size: calc(13px * var(--ae-font-scale)); }
.ae-help-popover__content { white-space: pre-line; font-size: calc(12px * var(--ae-font-scale)); line-height: 1.4; }
.ae-help-popover__glossary-title { margin: 12px 0 4px; padding-top: 8px; border-top: 1px solid var(--ae-border); color: var(--ae-muted); font-size: calc(11px * var(--ae-font-scale)); font-weight: 700; letter-spacing: 0.04em; text-transform: uppercase; }
.ae-help-popover__glossary { margin-top: 0; color: var(--ae-muted); font-size: calc(11px * var(--ae-font-scale)); }
</style>
