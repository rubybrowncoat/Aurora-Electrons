<template>
  <span><v-chip v-if="dirty" x-small color="warning" outlined class="ml-2" data-brief="dirty-chip">{{ unsaved }}</v-chip><v-chip v-if="preset" x-small outlined class="ml-2" data-brief="preset-chip">From {{ presetLabel }}</v-chip></span>
</template>

<script>
import { BRIEF_WORDS, PRESETS } from '../../utilities/mission-briefs'

// The state of a mission brief beside the title of its section: whether it has unsaved changes and the preset it started from.
export default {
  name: 'MissionBriefChips',
  props: {
    dirty: { type: Boolean, default: false },
    preset: { type: String, default: null },
  },
  computed: {
    unsaved() {
      return BRIEF_WORDS.unsaved
    },
    presetLabel() {
      return PRESETS[this.preset] ? PRESETS[this.preset].label : this.preset
    },
  },
}
</script>
