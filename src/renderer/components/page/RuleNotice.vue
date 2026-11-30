<template>
  <v-alert :type="unknown ? 'warning' : 'info'" text dense :icon="unknown ? 'mdi-help-circle-outline' : 'mdi-toggle-switch-off-outline'" class="rule-notice" :class="{ 'rule-notice--panel': panel }" role="note" data-rule-notice :data-rule-state="unknown ? 'unknown' : 'off'">
    <span class="body-2"><ui-prose :text="text" /></span>
  </v-alert>
</template>

<script>
import UiProse from '../help/UiProse.vue'

// The one notice of a game rule that switches a mechanic off for the game or the race (civilian shipping lines, civilian mining complexes, research projects): what the rule leaves out of the section it heads. With `unknown` it says instead that the save does not tell whether the rule is on. With `panel` it sits inside a section panel, under the panel's head.
export default {
  name: 'RuleNotice',
  components: { UiProse },
  props: {
    // The statement, as UI prose.
    text: {
      type: String,
      required: true,
    },
    // The save does not tell whether the rule is on.
    unknown: {
      type: Boolean,
      default: false,
    },
    // A notice inside a section panel, not above the page's content.
    panel: {
      type: Boolean,
      default: false,
    },
  },
}
</script>

<style lang="scss" scoped>
.rule-notice {
  margin-bottom: 0;
}

.rule-notice--panel {
  margin: 8px 16px;
}
</style>
