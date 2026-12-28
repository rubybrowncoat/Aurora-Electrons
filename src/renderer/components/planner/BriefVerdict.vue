<template>
  <v-chip x-small label :color="color" outlined>{{ word }}</v-chip>
</template>

<script>
import { VERDICT_WORDS } from '../../utilities/mission-briefs'

const COLORS = { meets: 'success', open: 'warning', fails: 'error', none: undefined }

// The verdict of a mission brief on one alternative, wherever it is listed.
export default {
  name: 'BriefVerdict',
  props: {
    verdict: { type: String, required: true },
  },
  computed: {
    color() {
      return COLORS[this.verdict]
    },
    word() {
      return VERDICT_WORDS[this.verdict]
    },
  },
}
</script>
