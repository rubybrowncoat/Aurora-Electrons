<template>
  <div class="theme-editor">
    <div v-if="error" class="theme-status error--text" role="alert">{{ error }}</div>
    <div class="theme-workbench">
      <div class="theme-fields">
        <v-btn-toggle v-model="section" dense mandatory class="theme-mode" @change="scrollTop">
          <v-btn v-for="(label, i) in sections" :key="label" :value="i" :data-theme-mode="i" small text>{{ label }}</v-btn>
        </v-btn-toggle>
        <slot v-if="section === 3" name="electrons" />
        <template v-else-if="section !== 2">
          <v-checkbox v-model="alpha" label="Show transparency selectors" dense hide-details class="mt-1 mb-2" />
          <div v-if="alpha" class="mb-1">Alpha: 0 is transparent, 255 is opaque. Some controls need opaque colours.</div>
          <div ref="list" class="theme-list">
            <div v-for="group in groups" :key="group.title">
              <h3>{{ group.title }}</h3>
              <div v-for="key in group.keys" :key="key" :data-field="key" class="theme-row" :class="{ 'has-alpha': alpha }">
                <label class="theme-swatch">
                  <input type="color" :value="theme.colors[key].slice(0, 7)" :disabled="disabled" @input="rgb(key, $event.target.value)">
                  <span>{{ colorLabel(key) }}</span>
                </label>
                <input type="text" class="theme-hex" maxlength="7" :value="theme.colors[key].slice(0, 7)" :aria-label="colorLabel(key) + ' hex'" :disabled="disabled" @change="hex(key, $event.target)" @keydown.enter="$event.target.blur()">
                <input v-if="alpha && key !== 'Background'" class="theme-alpha" type="number" min="0" max="255" :aria-label="colorLabel(key) + ' alpha'" :value="alphaOf(theme.colors[key])" :disabled="disabled" @change="opacity(key, $event.target)" @keydown.enter="$event.target.blur()">
                <v-btn v-if="original.colors[key] && original.colors[key] !== theme.colors[key]" class="theme-default" small text :aria-label="'Field default: ' + colorLabel(key)" :disabled="disabled" @click="paint(key, original.colors[key])">Field default</v-btn>
              </div>
            </div>
          </div>
        </template>
        <div v-else class="theme-settings">
          <h3>Button styles</h3>
          <div v-for="(button, key) in theme.buttons" :key="key + numberRevision" class="theme-button">
            <v-select :label="key === 'ButtonStyle' ? 'Window buttons' : 'Toolbar buttons'" :value="button.style" :items="buttonStyles" dense outlined hide-details :disabled="disabled" @change="changeButton(key, { style: $event })" />
            <v-text-field type="number" label="Border (px)" :value="button.border" dense outlined hide-details min="0" :max="key === 'ToolbarButtonStyle' ? 23 : 2147483647" :disabled="disabled" @change="number(key, $event)" />
          </div>
          <h3>Map display</h3>
          <v-combobox :key="'font' + fontRevision" :items="fonts" :value="theme.font" label="Map font" dense outlined hide-details :disabled="disabled" @change="font" />
          <v-btn v-if="fontAccess" small text :disabled="disabled" @click="installedFonts">List installed fonts</v-btn>
          <div>Choose or type a font installed on the game computer.</div>
          <div v-if="notice" role="status">{{ notice }}</div>
          <h3>Event log</h3>
          <v-text-field :key="numberRevision" type="number" label="Minimum days to save" min="0" max="2147483647" :value="theme.days" dense outlined hide-details :disabled="disabled" @change="number('days', $event)" />
        </div>
      </div>
      <theme-preview class="theme-scene" :theme="theme" :document="document" :electrons="section === 3" :workspace="workspace" :active="active" :disabled="disabled" @edit="editColor" @locate="locate" @theme="update" @document="$emit('document', $event)" />
    </div>
  </div>
</template>

<script>
import { alphaOf, buttonStyles, channelHex, colorGroups, colorLabel, defaultTheme, equalTheme, readNumber, validFont } from '../../utilities/atm/config'
import ThemePreview from './ThemePreview.vue'

export default {
  components: { ThemePreview },
  props: {
    workspace: { type: Object, default: null },
    theme: { type: Object, required: true },
    document: { type: Object, default: null },
    active: Boolean,
    disabled: Boolean,
  },
  data() {
    return {
      section: 0,
      alpha: false,
      fonts: ['Microsoft Sans Serif', 'Segoe UI', 'Arial', 'Calibri', 'Verdana', 'Tahoma', 'Consolas', 'Times New Roman'],
      fontAccess: typeof window.queryLocalFonts === 'function',
      fontRevision: 0,
      numberRevision: 0,
      buttonStyles,
      original: defaultTheme(),
      notice: '',
      error: '',
    }
  },
  computed: {
    sections() {
      const modes = ['General colours', 'Map colours', 'Settings']
      if (this.$scopedSlots.electrons) modes.push('Electrons')
      return modes
    },
    groups() {
      const groups = colorGroups[this.section]
      if (this.section !== 0) return groups
      const keys = Object.keys(this.theme.colors).filter((key) => !Object.hasOwn(this.original.colors, key))
      return keys.length ? [...groups, { title: 'Additional colours', keys }] : groups
    },
  },
  methods: {
    alphaOf,
    colorLabel,
    update(theme) {
      this.error = ''
      if (!this.disabled && !equalTheme(this.theme, theme)) this.$emit('theme', theme)
    },
    scrollTop() {
      if (this.$refs.list) this.$refs.list.scrollTop = 0
    },
    showElectrons() {
      this.section = 3
    },
    locate(path) {
      this.$emit('activate')
      this.$emit('locate', path)
    },
    editColor(key) {
      if (!Object.hasOwn(this.theme.colors, key)) return
      this.$emit('activate')
      this.section = colorGroups[1].some((group) => group.keys.includes(key)) ? 1 : 0
      this.$nextTick(() => {
        const input = this.$refs.list.querySelector(`[data-field="${CSS.escape(key)}"] .theme-hex`)
        input.scrollIntoView({ block: 'center' })
        input.focus()
        input.select()
      })
    },
    paint(key, value) { this.update({ ...this.theme, colors: { ...this.theme.colors, [key]: value } }) },
    rgb(key, value) { this.paint(key, value + this.theme.colors[key].slice(7)) },
    hex(key, input) {
      const text = input.value.trim().replace(/^#/, '')
      if (/^[0-9a-f]{6}$/i.test(text)) this.rgb(key, `#${text.toLowerCase()}`)
      else this.error = 'Enter six hexadecimal digits for red, green and blue.'
      input.value = this.theme.colors[key].slice(0, 7)
    },
    opacity(key, input) {
      try {
        const alpha = readNumber(input.value, 255)
        this.paint(key, this.theme.colors[key].slice(0, 7) + (alpha === 255 ? '' : channelHex(alpha)))
      } catch (error) {
        input.value = alphaOf(this.theme.colors[key])
        this.error = error.message
      }
    },
    changeButton(key, patch) {
      const buttons = this.theme.buttons
      this.update({ ...this.theme, buttons: { ...buttons, [key]: { ...buttons[key], ...patch } } })
    },
    number(key, value) {
      try {
        const number = readNumber(value, key === 'ToolbarButtonStyle' ? 23 : 2147483647)
        if (key === 'days') this.update({ ...this.theme, days: number })
        else this.changeButton(key, { border: number })
      } catch (error) {
        this.error = error.message
        this.numberRevision++
      }
    },
    font(name) {
      if (validFont(name)) this.update({ ...this.theme, font: name.trim() })
      else {
        this.error = 'Choose a supported map font.'
        this.fontRevision++
      }
    },
    async installedFonts() {
      this.error = this.notice = ''
      try {
        const fonts = await window.queryLocalFonts()
        this.fonts = [...new Set(fonts.map((font) => font.family).filter(validFont))].sort()
        this.notice = `${this.fonts.length} installed font families available.`
      } catch (error) {
        this.error = `The installed fonts could not be listed. ${error.message}`
      }
    },
  },
}
</script>

<style scoped>
.theme-editor { font-size: calc(13px * var(--ae-font-scale)); container: theme-editor / inline-size; }
.theme-status { margin-bottom: 8px; overflow-wrap: anywhere; }
.theme-workbench { display: flex; flex-wrap: wrap; gap: 16px; }
.theme-fields { width: clamp(410px, 35%, 530px); max-width: 100%; display: flex; flex-direction: column; container-type: inline-size; }
.theme-scene { flex: 1 1 420px; min-width: 0; }
.theme-mode { width: 100%; display: flex; flex-wrap: wrap; flex-shrink: 0; }
.theme-mode .v-btn { flex: auto; padding: 0 6px; letter-spacing: normal; }
@container (max-width: 31em) {
  .theme-mode .v-btn { flex: 1 1 50%; text-transform: none; }
}
@container (max-width: 17em) {
  .theme-mode .v-btn { flex-basis: 100%; }
}
.theme-list { overflow: auto; max-height: clamp(300px, 60vh, 760px); scrollbar-gutter: stable; }
.theme-settings { display: grid; gap: 12px; }
.theme-button { display: grid; grid-template-columns: minmax(0, 2fr) minmax(100px, 1fr); gap: 12px; }
h3 { font-size: inherit; font-weight: 500; border-bottom: 1px solid var(--ae-border); padding: 8px 0 4px; }
.theme-row { display: grid; grid-template-columns: minmax(0, 1fr) 5.5em 7em; gap: 6px; align-items: center; padding: 3px 4px; }
.theme-row.has-alpha { grid-template-columns: minmax(0, 1fr) 5.5em 4.5em 7em; }
.theme-row:focus-within { background: var(--ae-surface-alt); outline: 1px solid var(--ae-primary); outline-offset: -1px; }
.theme-swatch { display: flex; align-items: center; gap: 8px; cursor: pointer; overflow-wrap: anywhere; }
.theme-swatch input { width: 34px; height: 28px; flex-shrink: 0; cursor: pointer; }
.theme-hex, .theme-alpha { border: 1px solid var(--ae-border); color: var(--ae-ink); background: var(--ae-bg); font: inherit; font-family: var(--ae-mono); width: 100%; height: 28px; padding: 0 3px; }
.theme-hex { font-size: calc(12px * var(--ae-font-scale)); }
.theme-default.v-btn { grid-column: -2; padding: 0 4px; letter-spacing: normal; text-transform: none; }
input:focus-visible { outline: 2px solid var(--ae-primary); outline-offset: 1px; }
@container (max-width: 850px) {
  .theme-fields { width: 100%; }
}
@container theme-editor (min-width: 851px) {
  .theme-fields :deep(.electrons-colours) { display: flex; flex-direction: column; flex: 1; }
  .theme-list, .theme-fields :deep(.ink-list) { flex: 1 1 0; min-height: 300px; max-height: none; }
}
@container (max-width: 29em) {
  .theme-row.has-alpha .theme-swatch { grid-column: 1 / -1; }
  .theme-row.has-alpha { grid-template-columns: minmax(0, 1fr) 4.5em 7em; }
}
@container (max-width: 23em) {
  .theme-swatch { grid-column: 1 / -1; }
  .theme-row { grid-template-columns: minmax(0, 1fr) 7em; }
}
</style>
