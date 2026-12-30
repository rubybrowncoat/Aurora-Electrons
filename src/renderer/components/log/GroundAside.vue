<template>
  <div data-ground-aside :data-messages="aside.messages" :data-lost="aside.lost" :data-reasons="aside.reasons.join(' ')">
    <div>{{ count(aside.messages) }} {{ aside.messages === 1 ? 'message' : 'messages' }} {{ place }} {{ aside.messages === 1 ? 'is' : 'are' }} in no total<template v-if="aside.lost !== null">, with {{ count(aside.lost) }} units reported lost</template>. <v-btn x-small text color="primary" class="aside-toggle" :aria-expanded="String(shown)" data-aside-toggle @click="shown = !shown">{{ shown ? 'Hide messages' : 'Show messages' }}</v-btn></div>
    <ul class="aside-reasons text--secondary"><li v-for="reason in aside.reasons" :key="reason">{{ apartText[reason] }}.</li></ul>
    <log-messages v-if="shown" :rows="messages" :type-names="typeLabels" :start-year="startYear" />
  </div>
</template>

<script>
import countFormat from '../../mixins/count-format'
import { APART_TEXT, TYPE_LABELS, messageRows } from '../../utilities/ground-battles'
import LogMessages from './LogMessages.vue'

// The messages in no total beside a battle (utilities/ground-battles.js `asideOf`): how many, the units they report lost, why they are in no total, and the messages. `place` says where they stand, after the count. `asked` counts the requests from outside to show them.
export default {
  components: { LogMessages },
  mixins: [countFormat],
  props: {
    aside: { type: Object, required: true },
    place: { type: String, required: true },
    startYear: { type: Number, required: true },
    asked: { type: Number, default: 0 },
  },
  data() {
    return { shown: this.asked > 0, apartText: APART_TEXT, typeLabels: TYPE_LABELS }
  },
  computed: {
    messages() {
      return messageRows(this.aside.rows)
    },
  },
  watch: {
    asked(asked) {
      if (asked > 0) {
        this.shown = true
      }
    },
  },
}
</script>

<style lang="scss" scoped>
.aside-toggle {
  font-size: inherit !important;
  letter-spacing: normal;
  text-transform: none;
}

.aside-reasons {
  margin: 0;
  padding-left: 20px;
}
</style>
