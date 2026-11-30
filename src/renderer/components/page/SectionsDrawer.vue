<template>
  <v-navigation-drawer :value="value" fixed right temporary width="360" class="sections-drawer" role="dialog" aria-label="Sections of the page" data-sections-drawer @input="$emit('input', $event)" @keydown.native.esc="$emit('input', false)">
    <div class="sections-drawer__head">
      <span class="sections-drawer__title">Sections<help-marker subject="Sections" :prose="HELP" /></span>
      <v-btn icon small aria-label="Close the sections" data-sections-close @click="$emit('input', false)"><v-icon small>mdi-close</v-icon></v-btn>
    </div>
    <ol class="sections-drawer__list" aria-label="Sections of the page">
      <li v-for="(row, index) in rows" :key="row.key" class="sections-drawer__row" :class="{ 'sections-drawer__row--hidden': row.hidden, 'sections-drawer__row--over': over === row.key }" :data-section-row="row.key" draggable="true" @dragstart="drag(row.key, $event)" @dragover.prevent="over = row.key" @dragleave="over = over === row.key ? null : over" @drop.prevent="drop(row.key)" @dragend="dragged = null; over = null">
        <v-icon small class="sections-drawer__handle" aria-hidden="true">mdi-drag-vertical</v-icon>
        <span class="sections-drawer__name">{{ row.title }}</span>
        <v-btn icon x-small :aria-label="`Move ${row.title} up`" :disabled="index === 0" data-section-up @click="move(index, -1)"><v-icon small>mdi-arrow-up</v-icon></v-btn>
        <v-btn icon x-small :aria-label="`Move ${row.title} down`" :disabled="index === rows.length - 1" data-section-down @click="move(index, 1)"><v-icon small>mdi-arrow-down</v-icon></v-btn>
        <v-btn icon x-small :aria-label="`Start ${row.title} folded`" :aria-pressed="row.startsFolded ? 'true' : 'false'" :color="row.startsFolded ? 'primary' : null" data-section-starts-folded @click="toggle(row.key, 'startsFolded')"><v-icon small>{{ row.startsFolded ? 'mdi-arrow-collapse-vertical' : 'mdi-arrow-expand-vertical' }}</v-icon></v-btn>
        <v-btn v-if="hostable" icon x-small :aria-label="`Add ${row.title} to a custom page`" data-section-add @click="adding = row.key"><v-icon small>mdi-view-grid-plus-outline</v-icon></v-btn>
        <v-btn icon x-small :aria-label="`Show ${row.title}`" :aria-pressed="row.hidden ? 'false' : 'true'" data-section-shown @click="toggle(row.key, 'hidden')"><v-icon small>{{ row.hidden ? 'mdi-eye-off-outline' : 'mdi-eye-outline' }}</v-icon></v-btn>
      </li>
    </ol>
    <custom-page-dialog :value="Boolean(adding)" :section="adding" @input="(open) => { if (!open) adding = null }" @added="$emit('input', false)" />
    <div class="sections-drawer__foot">
      <v-btn small text :disabled="untouched" data-sections-reset @click="reset">Reset the page</v-btn>
    </div>
  </v-navigation-drawer>
</template>

<script>
import HelpMarker from '../help/HelpMarker.vue'
import { SECTION_PAGES, sectionsOf } from '../../utilities/sections'
import CustomPageDialog from './CustomPageDialog.vue'

const HELP = 'Lists the sections of this page in their order. The eye shows or hides a section, the arrows move it up or down (a row can also be dragged), and the fold mark makes a section open folded every time the page opens. A section folded with the arrow in its title stays folded until the app closes. [[ui:Reset the page]] brings back the designed order, every section shown and none folded at the start. The grid button adds a section to a custom page, a new one or one made before, with the page\'s current focus if chosen.'

// The Sections drawer beside the help button: the open page's sections in their order, each shown or hidden, starting folded or not, and moved by the arrows or by dragging. Every choice is stored at once, app-wide (store/sections.js).
export default {
  components: { CustomPageDialog, HelpMarker },
  props: {
    value: { type: Boolean, default: false },
    page: { type: String, default: null },
  },
  data: () => ({ HELP, dragged: null, over: null, adding: null }),
  computed: {
    choices () { return this.$store.getters['sections/choicesOf'](this.page) },
    // Whether a custom page can show this page's sections (utilities/sections.js `hostable`).
    hostable () { return Boolean(SECTION_PAGES[this.page] && SECTION_PAGES[this.page].hostable) },
    order () { return this.$store.getters['sections/orderOf'](this.page) },
    rows () {
      const titles = Object.fromEntries(sectionsOf(this.page).map((one) => [one.key, one.title]))

      return this.order.map((key) => ({ key, title: titles[key], hidden: this.choices.hidden.includes(key), startsFolded: this.choices.startsFolded.includes(key) }))
    },
    untouched () { return !this.choices.order && !this.choices.hidden.length && !this.choices.startsFolded.length },
  },
  watch: {
    // Focus goes into the drawer as it opens, and back to the Sections button as it closes.
    value (open) {
      this.$nextTick(() => {
        const target = open ? this.$el.querySelector('[data-sections-close]') : document.querySelector('[data-sections-button]')

        if (target) target.focus()
      })
    },
  },
  methods: {
    // Focus on the first of the controls given that can take it: a control just pressed may have become disabled (an arrow at the end of the list, the reset once done).
    focusFirst (selectors) {
      const target = selectors.map((selector) => this.$el.querySelector(selector)).find((button) => button && !button.disabled)

      if (target) target.focus()
    },
    choose (change) {
      this.$store.dispatch('sections/choose', { page: this.page, choices: { order: this.choices.order, hidden: this.choices.hidden, startsFolded: this.choices.startsFolded, ...change } })
    },
    toggle (key, list) {
      const keys = this.choices[list]

      this.choose({ [list]: keys.includes(key) ? keys.filter((one) => one !== key) : [...keys, key] })
    },
    move (index, step) {
      const order = this.order.slice()
      const [key] = order.splice(index, 1)

      order.splice(index + step, 0, key)
      this.choose({ order })
      this.$nextTick(() => {
        const row = `[data-section-row="${key}"]`

        this.focusFirst([`${row} [data-section-${step < 0 ? 'up' : 'down'}]`, `${row} [data-section-${step < 0 ? 'down' : 'up'}]`, `${row} [data-section-shown]`])
      })
    },
    drag (key, event) {
      this.dragged = key
      event.dataTransfer.effectAllowed = 'move'
      event.dataTransfer.setData('text/plain', key)
    },
    drop (target) {
      const key = this.dragged

      this.dragged = null
      this.over = null

      if (!key || key === target) return

      const order = this.order.filter((one) => one !== key)

      order.splice(order.indexOf(target) + (this.order.indexOf(key) < this.order.indexOf(target) ? 1 : 0), 0, key)
      this.choose({ order })
    },
    reset () {
      this.$store.dispatch('sections/reset', this.page)
      this.$nextTick(() => this.focusFirst(['[data-sections-reset]', '[data-section-row] [data-section-shown]', '[data-sections-close]']))
    },
  },
}
</script>

<style lang="scss" scoped>
.sections-drawer__head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 12px 12px 8px 16px;
  border-bottom: 1px solid var(--ae-border);
}

.sections-drawer__title {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  font-weight: 600;
}

.sections-drawer__list {
  margin: 0;
  padding: 4px 0;
  list-style: none;
}

.sections-drawer__row {
  display: flex;
  align-items: center;
  gap: 2px;
  padding: 2px 8px 2px 4px;
  border-top: 2px solid transparent;
}

.sections-drawer__row--over {
  border-top-color: var(--ae-primary);
}

.sections-drawer__row--hidden .sections-drawer__name {
  color: var(--ae-muted);
  text-decoration: line-through;
}

.sections-drawer__handle {
  cursor: grab;
}

.sections-drawer__name {
  flex: 1 1 auto;
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.sections-drawer__foot {
  padding: 8px 12px;
  border-top: 1px solid var(--ae-border);
}
</style>
