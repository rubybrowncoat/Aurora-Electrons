<template>
  <v-navigation-drawer :value="value" fixed right temporary width="360" class="sections-drawer" role="dialog" aria-label="Sections of the page" data-sections-drawer @input="$emit('input', $event)" @keydown.native.esc="$emit('input', false)">
    <div class="sections-drawer__head">
      <span class="sections-drawer__title">Sections<help-marker subject="Sections" :prose="HELP" /></span>
      <v-btn icon small aria-label="Close the sections" data-sections-close @click="$emit('input', false)"><v-icon small>mdi-close</v-icon></v-btn>
    </div>
    <ol ref="list" class="sections-drawer__list" aria-label="Sections of the page">
      <li v-for="(row, index) in rows" :key="row.key" class="sections-drawer__row" :class="{ 'sections-drawer__row--hidden': row.hidden, 'sections-drawer__row--dragged': dragging === row.key }" :style="dragging === row.key ? { transform: `translateY(${lift}px)` } : null" :data-section-row="row.key" @pointerdown="grab(row.key, $event)">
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
import { focusFirst } from './focus-first'

const HELP = 'Lists the sections of this page in their order. The eye shows or hides a section, the arrows move it up or down (a row can also be dragged: the other rows make room as it moves, and it lands in the gap), and the fold mark makes a section open folded every time the page opens. A section folded with the arrow in its title, or with a double-click on its title bar, stays folded until the app closes. [[ui:Reset the page]] brings back the designed order, every section shown and none folded at the start. The grid button adds a section to a custom page, a new one or one made before, with the page\'s current focus if chosen.'

// The Sections drawer opened from the button below the help button: the open page's sections in their order, each shown or hidden, starting folded or not, and moved by the arrows or by dragging. Every choice is stored at once, app-wide (store/sections.js).
export default {
  components: { CustomPageDialog, HelpMarker },
  props: {
    value: { type: Boolean, default: false },
    page: { type: String, default: null },
  },
  // While a row is dragged: its key, the order shown with the row in the gap it would land in, and how far the row is lifted from that gap to follow the pointer.
  data: () => ({ HELP, dragging: null, preview: null, lift: 0, adding: null }),
  computed: {
    choices () { return this.$store.getters['sections/choicesOf'](this.page) },
    // Whether a custom page can show this page's sections (utilities/sections.js `hostable`).
    hostable () { return Boolean(SECTION_PAGES[this.page] && SECTION_PAGES[this.page].hostable) },
    order () { return this.$store.getters['sections/orderOf'](this.page) },
    shown () { return this.preview || this.order },
    rows () {
      const titles = Object.fromEntries(sectionsOf(this.page).map((one) => [one.key, one.title]))

      return this.shown.map((key) => ({ key, title: titles[key], hidden: this.choices.hidden.includes(key), startsFolded: this.choices.startsFolded.includes(key) }))
    },
    untouched () { return !this.choices.order && !this.choices.hidden.length && !this.choices.startsFolded.length },
  },
  watch: {
    // Focus goes into the drawer as it opens, and back to the Sections button as it closes; a drag still going when it closes is dropped.
    value (open) {
      if (!open) this.cancel()
      this.$nextTick(() => {
        const target = open ? this.$el.querySelector('[data-sections-close]') : document.querySelector('[data-sections-button]')

        if (target) target.focus()
      })
    },
  },
  created () {
    // The pointer that drags a row and where it holds the row, below the row's top.
    this.held = null
  },
  beforeDestroy () {
    this.cancel()
  },
  methods: {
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

        focusFirst(this.$el, [`${row} [data-section-${step < 0 ? 'up' : 'down'}]`, `${row} [data-section-${step < 0 ? 'down' : 'up'}]`, `${row} [data-section-shown]`])
      })
    },
    // A drag starts with a press anywhere on a row but on its buttons. The row follows the pointer, and the other rows make room at once, each sliding from where it was, so the gap is where the row lands on release.
    grab (key, event) {
      if (event.button !== 0 || event.target.closest('button, .v-btn')) return

      event.preventDefault()
      this.held = { pointer: event.pointerId, below: event.clientY - event.currentTarget.getBoundingClientRect().top }
      this.dragging = key
      this.preview = this.order.slice()
      this.lift = 0
      window.addEventListener('pointermove', this.drift)
      window.addEventListener('pointerup', this.release)
      window.addEventListener('pointercancel', this.cancel)
    },
    // The rows of the list as drawn, by key.
    rowElements () {
      return Object.fromEntries([...this.$refs.list.querySelectorAll('[data-section-row]')].map((element) => [element.dataset.sectionRow, element]))
    },
    // The dragged row goes after every other row whose middle, in the list laid out without it, is above the dragged row's top: going down it passes a row once its bottom passes that row's middle, going up once its top does.
    drift (event) {
      if (!this.held || event.pointerId !== this.held.pointer) return

      const elements = this.rowElements()
      const others = this.preview.filter((key) => key !== this.dragging)
      const top = event.clientY - this.$refs.list.getBoundingClientRect().top - this.held.below
      let edge = Math.min(...Object.values(elements).map((element) => element.offsetTop))
      let place = 0

      for (const key of others) {
        if (edge + elements[key].offsetHeight / 2 >= top) break
        edge += elements[key].offsetHeight
        place += 1
      }

      const order = [...others.slice(0, place), this.dragging, ...others.slice(place)]

      if (order.join(' ') === this.preview.join(' ')) {
        this.follow(top)
        return
      }

      const before = Object.fromEntries(others.map((key) => [key, elements[key].getBoundingClientRect().top]))

      this.preview = order
      this.$nextTick(() => {
        this.slide(before)
        this.follow(top)
      })
    },
    // The dragged row lifted from its gap to the pointer, kept within the list.
    follow (top) {
      const rows = [...this.$refs.list.querySelectorAll('[data-section-row]')]
      const dragged = rows.find((element) => element.dataset.sectionRow === this.dragging)

      if (!dragged) return

      const last = rows[rows.length - 1]

      this.lift = Math.min(Math.max(top, rows[0].offsetTop), last.offsetTop + last.offsetHeight - dragged.offsetHeight) - dragged.offsetTop
    },
    // Each row that moved is put back where it was seen, then slides to its new place.
    slide (before) {
      const listTop = this.$refs.list.getBoundingClientRect().top
      const moved = Object.entries(this.rowElements()).filter(([key]) => key in before).map(([key, element]) => [element, before[key] - listTop - element.offsetTop]).filter(([, shift]) => Math.abs(shift) >= 1)

      moved.forEach(([element, shift]) => {
        element.style.transition = 'none'
        element.style.transform = `translateY(${shift}px)`
      })
      this.$refs.list.getBoundingClientRect()
      moved.forEach(([element]) => {
        element.style.transition = ''
        element.style.transform = ''
      })
    },
    // The row lands in the gap it was shown in.
    release (event) {
      if (!this.held || event.pointerId !== this.held.pointer) return

      const order = this.preview

      if (order.join(' ') !== this.order.join(' ')) this.choose({ order })
      this.cancel()
    },
    cancel () {
      window.removeEventListener('pointermove', this.drift)
      window.removeEventListener('pointerup', this.release)
      window.removeEventListener('pointercancel', this.cancel)
      this.held = null
      this.dragging = null
      this.preview = null
      this.lift = 0
    },
    reset () {
      this.$store.dispatch('sections/reset', this.page)
      this.$nextTick(() => focusFirst(this.$el, ['[data-sections-reset]', '[data-section-row] [data-section-shown]', '[data-sections-close]']))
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
  position: relative;
  margin: 0;
  padding: 4px 0;
  list-style: none;
}

.sections-drawer__row {
  display: flex;
  align-items: center;
  gap: 2px;
  padding: 2px 8px 2px 4px;
  transition: transform .15s ease-out;
  user-select: none;
  cursor: grab;
}

// The dragged row rides above the others and follows the pointer without delay.
.sections-drawer__row--dragged {
  position: relative;
  z-index: 1;
  background: var(--ae-card);
  box-shadow: 0 2px 8px rgba(0, 0, 0, .2);
  transition: none;
  cursor: grabbing;
}

@media (prefers-reduced-motion: reduce) {
  .sections-drawer__row {
    transition: none;
  }
}

.sections-drawer__row--hidden .sections-drawer__name {
  color: var(--ae-muted);
  text-decoration: line-through;
}

.sections-drawer__handle {
  touch-action: none;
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
