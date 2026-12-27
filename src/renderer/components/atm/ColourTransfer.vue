<template>
  <section class="transfer" data-colour-transfer aria-label="Aurora colour transfer">
    <div class="transfer-heading">
      <strong>Electrons draft · {{ plan.target.name }}</strong>
      <span role="status">{{ selected.length }} of {{ plan.fields.length }} roles selected · {{ changes }} changed</span>
      <button type="button" data-transfer-all @click="toggle(plan.fields, true)">Select all</button>
      <button type="button" data-transfer-clear @click="toggle(plan.fields, false)">Clear</button>
    </div>
    <div class="transfer-groups">
      <div v-for="(group, index) in groups" :key="group.title" class="transfer-choice">
        <input type="checkbox" :aria-label="group.title" :checked="group.count === group.fields.length" :indeterminate.prop="group.count > 0 && group.count < group.fields.length" :data-transfer-group="index" @change="toggle(group.fields, $event.target.checked)">
        <button type="button" :aria-expanded="String(open === index)" :data-transfer-expand="index" @click="open = open === index ? -1 : index">
          {{ group.title }} ({{ group.count }}/{{ group.fields.length }}) <span aria-hidden="true">{{ open === index ? '▴' : '▾' }}</span>
        </button>
      </div>
    </div>
    <div v-if="open !== -1" class="transfer-rows">
      <label v-for="row in groups[open].fields" :key="row.path" class="transfer-row">
        <input type="checkbox" :data-transfer-role="row.path" :checked="selected.includes(row.path)" @change="toggle([row], $event.target.checked)">
        <span>{{ row.label }}<small>{{ row.path }}</small></span>
        <span class="transfer-values">
          <span><i :style="{ backgroundColor: row.before }" />{{ row.before }}</span>
          <span>→ <i :style="{ backgroundColor: row.after }" />{{ row.after }}</span>
          <span v-if="adjusted(row)">Adjusted to {{ document.roles[row.group][row.key] }}</span>
        </span>
        <span>Aurora: {{ row.source }}<small v-if="row.alpha !== 255">{{ row.raw.slice(0, 7) }} at alpha {{ row.alpha }}/255 over {{ background }} becomes opaque.</small><small v-if="row.why">{{ row.why }}</small></span>
      </label>
    </div>
    <div class="transfer-note">
      <span v-if="flattened.length">Converted to opaque: {{ flattened.join(', ') }}. </span>
      Focus: {{ document.roles.focus.primary }}. Typeface: {{ typeface }}. Keep changes to edit the draft without applying it.
    </div>
  </section>
</template>

<script>
import { appliedFont, familyOf } from '../../utilities/appearance-font'

export default {
  props: {
    plan: { type: Object, required: true },
    selected: { type: Array, required: true },
    document: { type: Object, required: true },
    background: { type: String, required: true },
  },
  data () {
    return { open: -1 }
  },
  computed: {
    typeface () { return this.plan.target.font?.family || familyOf(appliedFont().family).name },
    changes () { return this.plan.fields.filter((row) => row.before !== this.document.roles[row.group][row.key]).length },
    groups () {
      return this.plan.groups.map((group) => ({ ...group, count: group.fields.filter((row) => this.selected.includes(row.path)).length }))
    },
    flattened () {
      return [...new Set(this.plan.fields.filter((row) => row.alpha !== 255 && this.selected.includes(row.path)).map((row) => `${row.source} ${row.raw.slice(0, 7)} → ${row.after}`))]
    },
  },
  methods: {
    adjusted (row) { return this.document.roles[row.group][row.key] !== (this.selected.includes(row.path) ? row.after : row.before) },
    toggle (fields, checked) {
      const next = new Set(this.selected)
      for (const { path } of fields) {
        if (checked) next.add(path)
        else next.delete(path)
      }
      this.$emit('change', [...next])
    },
  },
}
</script>

<style scoped>
/* Transfer controls must stay legible even when the preview makes its own text invisible. */
.transfer { color-scheme: light; color: #182332; background: #f3f6fa; padding: 8px 12px; font-size: calc(13px * var(--ae-font-scale)); line-height: 1.45; overflow-wrap: anywhere; }
.transfer-heading, .transfer-groups, .transfer-choice, .transfer-values { display: flex; flex-wrap: wrap; align-items: center; gap: 4px 12px; }
.transfer-heading strong { margin-right: auto; font-size: calc(14px * var(--ae-font-scale)); }
.transfer button { color: #104d86; padding: 4px; min-height: 28px; text-align: left; }
.transfer button:hover, .transfer button[aria-expanded=true] { text-decoration: underline; }
.transfer :focus-visible { outline: 2px solid #104d86; outline-offset: 1px; }
.transfer-choice { flex-wrap: nowrap; gap: 2px; }
.transfer input { width: 18px; height: 18px; accent-color: #104d86; cursor: pointer; }
.transfer-rows { max-height: 42vh; overflow-y: auto; background-color: white; }
.transfer-row { display: grid; align-items: center; grid-template-columns: 24px minmax(0, 1fr) minmax(0, 1fr) minmax(0, 2fr); gap: 8px; padding: 6px; border-bottom: 1px solid #d5dce5; cursor: pointer; }
.transfer-row:hover { background-color: #e6eff9; }
.transfer-row small, .transfer-note { display: block; font-size: calc(12px * var(--ae-font-scale)); color: #394b60; }
.transfer-note { margin-top: 4px; }
.transfer-values i { display: inline-block; vertical-align: middle; width: 16px; height: 16px; border: 1px solid #758093; margin-right: 4px; }
@media (max-width: 860px) {
  .transfer-row { grid-template-columns: 24px minmax(0, 1fr); }
  .transfer-row > span { grid-column: 2; }
}
</style>
