<template>
  <span class="sources">
    <span v-if="!finding.path">{{ finding.layers ? 'Mixed ink' : 'Fixed disabled ink' }}</span>
    <span v-if="finding.surfacePath === 'buttons.pressed'">Fixed button fill</span>
    <template v-for="path in paths">
      <button v-if="editable" :key="path" type="button" :data-locate-ink="path" :disabled="disabled" @click="$emit('locate', path)">{{ names[path] }}</button>
      <span v-else :key="path">{{ path }}</span>
    </template>
  </span>
</template>

<script>
import { inkGroups } from '../../utilities/atm/inks'

const names = Object.fromEntries(inkGroups.flatMap(({ fields }) => fields.map(({ path, label }) => [path, label])))

export default {
  props: {
    finding: { type: Object, required: true },
    editable: Boolean,
    disabled: Boolean,
  },
  computed: {
    names () { return names },
    paths () {
      const { path, layers = [], surfacePath } = this.finding
      return [...new Set([path, ...layers, surfacePath])].filter((source) => names[source])
    },
  },
}
</script>

<style scoped>
.sources { display: flex; flex-wrap: wrap; align-items: baseline; gap: 4px 12px; font-size: .875rem; }
.sources button { color: #153f63; text-decoration: underline; text-underline-offset: 3px; min-height: 28px; text-align: left; cursor: pointer; }
.sources button:hover { background: #e4eef8; }
.sources button:focus-visible { outline: 2px solid #153f63; outline-offset: 2px; }
</style>
