<template>
  <div class="readiness-start">
    <template v-if="known">
      <div class="text-no-wrap"><v-icon small :color="view.color">{{ view.icon }}</v-icon> <span class="font-weight-medium">{{ view.label || date }}</span><provenance-mark :result="alternative.start" /></div>
      <div v-if="alternative.state === 'dated'" class="caption text--secondary text-no-wrap">in {{ alternative.approx ? '~' : '' }}{{ duration(alternative.start.value) }}</div>
      <div v-if="alternative.state === 'dated' && designFirst" class="caption text--secondary">if designed today</div>
    </template>
    <template v-else>
      <div class="text-no-wrap"><v-icon small :color="view.color">{{ view.icon }}</v-icon> {{ view.label }}<provenance-mark v-if="alternative.start" :result="alternative.start" /></div>
      <div v-for="gap in gaps" :key="gap" class="caption warning--text">{{ reasonText({ text: gap }) }}</div>
      <div v-for="reason in alternative.reasons" :key="reason.text" class="caption text--secondary">{{ reasonText(reason) }}<page-link :to="links[reason.subject].to" :name="links[reason.subject].name" /></div>
    </template>
  </div>
</template>

<script>
import PageLink from '../page/PageLink.vue'
import ProvenanceMark from '../page/ProvenanceMark.vue'
import countFormat from '../../mixins/count-format'

const VIEWS = {
  now: { icon: 'mdi-check-circle', color: 'success', label: 'Now' },
  design: { icon: 'mdi-pencil-ruler', color: 'info', label: 'Once designed' },
  dated: { icon: 'mdi-calendar-clock', color: 'info' },
  undated: { icon: 'mdi-help-circle-outline', color: 'warning', label: 'No known day' },
  blocked: { icon: 'mdi-close-circle-outline', color: '', label: 'Cannot' },
}

// When an alternative of utilities/shipyard-readiness.js first has a slipway for the class: the day, the steps that lack one, or the blockers, each with a link to the yard, the class or the colony it is about.
export default {
  name: 'ReadinessStart',
  components: { PageLink, ProvenanceMark },
  mixins: [countFormat],
  props: {
    alternative: { type: Object, required: true },
    // The day of the start as the page writes a date.
    date: { type: String, default: '' },
    // Whether the days hold only if the class is designed in the game today.
    designFirst: { type: Boolean, default: false },
    // { yard, class, colony }, each { to, name }.
    links: { type: Object, required: true },
    // The words of a reason: (reason) => text.
    reasonText: { type: Function, required: true },
  },
  computed: {
    view() {
      return VIEWS[this.alternative.state]
    },
    known() {
      return ['now', 'design', 'dated'].includes(this.alternative.state)
    },
    gaps() {
      return this.alternative.start ? this.alternative.start.inputs.missing : []
    },
  },
}
</script>
