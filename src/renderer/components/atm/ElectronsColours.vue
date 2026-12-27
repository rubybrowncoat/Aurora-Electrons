<template>
  <div class="electrons-colours" data-electrons-colours>
    <label class="ink-filter">Filter colours<input v-model="query" type="search" data-ink-filter :disabled="disabled"></label>
    <div class="ink-hint">Opacity: 0 is transparent, 1 is opaque.</div>
    <div ref="list" class="ink-list">
      <div v-for="group in groups" :key="group.title">
        <h3>{{ group.title }}</h3>
        <div v-for="field in group.fields" :key="field.path" :data-ink="field.path" class="ink-row" :class="{ 'ink-blend': field.kind === 'color' }">
          <label v-if="field.kind === 'line'" class="ink-line">
            <input type="checkbox" data-ink-line :checked="field.checked" :disabled="disabled || inheritedLine" @change="commit(field, 'checked', $event.target)">
            {{ field.label }}<span v-if="inheritedLine">(required by the base theme)</span>
          </label>
          <template v-else>
            <label v-if="field.rgb" class="ink-swatch">
              <input type="color" data-ink-rgb :value="field.rgb" :aria-label="field.name" :disabled="disabled" @input="commit(field, 'rgb', $event.target)">
              {{ field.label }}
            </label>
            <span v-else class="ink-opacity">{{ field.label }}</span>
            <input v-if="field.rgb" type="text" data-ink-hex spellcheck="false" :value="field.rgb" :aria-label="field.name + ' hex'" :disabled="disabled" @change="commit(field, 'rgb', $event.target)" @keydown.enter.prevent="$event.target.blur()">
            <input v-if="field.alpha !== undefined" type="number" data-ink-alpha min="0" max="1" step="any" :value="field.alpha" :aria-label="field.name + ' opacity'" :disabled="disabled" @change="commit(field, 'alpha', $event.target)" @keydown.enter.prevent="$event.target.blur()">
          </template>
          <div v-if="error && field.path === error.path" role="alert" class="ink-error">{{ error.message }}</div>
        </div>
      </div>
      <div v-if="!groups.length" class="ink-hint" role="status">No matching colours. Clear the filter to show all colours.</div>
    </div>
  </div>
</template>

<script>
import { PRESETS } from '../../utilities/appearance'
import { editInk, inkGroups, inkValue } from '../../utilities/atm/inks'

export default {
  props: {
    document: { type: Object, required: true },
    disabled: Boolean,
  },
  data() {
    return { query: '', error: null }
  },
  computed: {
    inheritedLine() {
      return this.document.base && PRESETS[this.document.base].focus.linkLine === 'underline'
    },
    filtered() {
      const query = this.query.trim().toLowerCase()
      if (!query) return inkGroups
      const words = query.split(/\s+/)
      return inkGroups.map(({ title, fields }) => ({ title, fields: fields.filter((field) => words.every((word) => field.search.includes(word))) })).filter(({ fields }) => fields.length)
    },
    groups() {
      return this.filtered.map(({ title, fields }) => ({
        title,
        fields: fields.map((field) => ({ ...field, name: `${title}: ${field.label}`, ...inkValue(this.document, field) })),
      }))
    },
  },
  watch: {
    query() {
      this.$refs.list.scrollTop = 0
      this.error = null
    },
    document() {
      this.error = null
    },
  },
  methods: {
    async locate(path) {
      this.query = ''
      await this.$nextTick()
      const row = this.$refs.list?.querySelector(`[data-ink="${CSS.escape(path)}"]`)
      const input = row?.querySelector('[data-ink-hex], [data-ink-alpha], [data-ink-line]')
      if (!input) return false
      input.focus({ preventScroll: true })
      row.scrollIntoView({ block: 'center', inline: 'nearest' })
      return true
    },
    commit(field, channel, input) {
      const checked = channel === 'checked'
      let next
      try {
        next = editInk(this.document, field, channel, checked ? input.checked : input.value)
      } catch (error) {
        input.value = field[channel]
        this.error = { path: field.path, message: error.message }
        return
      }
      this.error = null
      if (!checked) input.value = inkValue(next, field)[channel]
      if (next !== this.document) this.$emit('change', next)
    },
  },
}
</script>

<style scoped>
.electrons-colours { container-type: inline-size; color: var(--ae-ink); overflow-wrap: anywhere; }
.ink-filter, .ink-swatch, .ink-line { display: flex; align-items: center; gap: 8px; }
.ink-filter { margin: 12px 4px 4px; flex-wrap: wrap; }
.ink-filter input { flex: 1 1 9em; min-width: 0; }
.ink-hint { color: var(--ae-muted); padding: 4px; }
.ink-list { overflow: auto; max-height: clamp(300px, 60vh, 760px); scrollbar-gutter: stable; }
h3 { font-size: inherit; font-weight: 500; border-bottom: 1px solid var(--ae-border); padding: 8px 4px 4px; }
.ink-row { display: grid; grid-template-columns: minmax(0, 1fr) 6em 6em; gap: 8px; align-items: center; padding: 4px; }
.ink-row:focus-within { background: var(--ae-hover); }
.ink-line, .ink-error { grid-column: 1 / -1; }
.ink-line { flex-wrap: wrap; min-height: 28px; }
.ink-swatch, .ink-line, input[type=color], input[type=checkbox] { cursor: pointer; }
.ink-opacity { grid-column: span 2; }
.ink-error { font-weight: 500; }
input { color: var(--ae-ink); background: var(--ae-bg); border: 1px solid var(--ae-muted); width: 100%; height: max(28px, 1.8em); padding: 0 4px; font: inherit; }
input[type=text], input[type=number] { font-family: var(--ae-mono); }
input[type=color] { width: 34px; padding: 0; flex-shrink: 0; }
input[type=checkbox] { width: 20px; accent-color: var(--ae-primary); }
input:disabled { opacity: .6; cursor: default; }
input:focus-visible { outline: 2px solid var(--ae-primary); outline-offset: 1px; }
@container (max-width: 26em) {
  .ink-row { grid-template-columns: minmax(0, 1fr) 6em; gap: 4px 8px; }
  .ink-blend .ink-swatch { grid-column: 1 / -1; }
  .ink-opacity { grid-column: 1; }
}
@container (max-width: 17em) {
  .ink-row { grid-template-columns: repeat(2, minmax(0, 1fr)); }
  .ink-swatch { grid-column: 1 / -1; }
  .ink-row:not(.ink-blend) [data-ink-hex] { grid-column: 1 / -1; }
}
</style>
