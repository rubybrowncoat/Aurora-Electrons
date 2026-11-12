<template>
  <v-menu v-model="open"
          :close-on-content-click="false"
          offset-y
          max-width="360"
          content-class="ae-help-popover">
    <template #activator="{ on, attrs }">
      <button type="button"
              class="ae-help-popover__trigger"
              v-bind="attrs"
              :aria-label="title || 'Help'"
              :aria-expanded="open ? 'true' : 'false'"
              v-on="on">
        <slot name="activator">
          <v-icon small>mdi-help-circle-outline</v-icon>
        </slot>
      </button>
    </template>
    <div class="ae-help-popover__body">
      <h3 v-if="title" class="ae-help-popover__title">{{ title }}</h3>
      <div class="ae-help-popover__content"><slot /></div>
      <div v-if="guideTopic !== null" class="ae-help-popover__foot">
        <button class="text-button" @click="openGuide">Open in guide</button>
      </div>
    </div>
  </v-menu>
</template>

<script>
import { mapActions } from 'vuex'

import { pushHelpSurface, removeHelpSurface } from '../../utilities/help-surfaces'

export default {
  name: 'HelpPopover',
  props: {
    title: { type: String, default: '' },
    // The stable id of the guide topic this explanation belongs to; when set, the popover offers to open it.
    guideTopic: { type: String, default: null },
  },
  data () { return { open: false } },
  watch: {
    open (open) {
      // The popover is the topmost help surface while it is open, so one Escape closes it and not the guide.
      if (open) pushHelpSurface(this)
      else removeHelpSurface(this)
    },
  },
  beforeDestroy () {
    removeHelpSurface(this)
  },
  methods: {
    ...mapActions('guide', ['openTopic']),
    openGuide () {
      this.open = false
      this.openTopic({ topicId: this.guideTopic })
    },
  },
}
</script>

<style lang="scss" scoped>
.ae-help-popover__trigger {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 22px;
  height: 22px;
  padding: 0;
  border: 1px solid var(--ae-border);
  border-radius: 50%;
  background: var(--ae-bg);
  color: var(--ae-muted);
  cursor: pointer;
}
.ae-help-popover__trigger:hover,
.ae-help-popover__trigger:focus-visible {
  color: var(--ae-ink);
  border-color: var(--ae-primary);
}
.ae-help-popover__body { padding: 10px 12px; }
.ae-help-popover__title { margin: 0 0 6px; font-size: calc(13px * var(--ae-font-scale)); font-weight: 600; }
.ae-help-popover__content { font-size: calc(12px * var(--ae-font-scale)); line-height: 1.4; }
.ae-help-popover__foot { margin-top: 8px; }
</style>
