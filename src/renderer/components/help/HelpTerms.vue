<template>
  <dl class="help-terms"><div v-for="term in terms" :key="term.id" :data-term="term.id"><dt>{{ term.term }}<span v-if="term.units"> · {{ term.units }}</span></dt><dd><ui-prose :text="term.definition" /></dd></div></dl>
</template>
<script>
import { termById } from '../../utilities/glossary'
import UiProse from './UiProse.vue'
export default {
  name: 'HelpTerms',
  components: { UiProse },
  props: { ids: { type: Array, required: true } },
  computed: { terms () { return this.ids.map((id) => termById[id]).filter(Boolean) } },
}
</script>
<style scoped>
.help-terms { margin: 8px 0; }
.help-terms dt { font-weight: 600; }
.help-terms dd { margin: 0 0 8px; }
</style>
