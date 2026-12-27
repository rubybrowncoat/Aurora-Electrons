<template>
  <v-row :dense="dense || compact" :class="{ 'stat-tiles--compact': compact, 'stat-tiles--fit': fit }">
    <v-col v-for="tile in tiles" :key="tile.tileKey || tile.label" cols="12" sm="6" lg="3">
      <help-tooltip :text="tile.selectTitle || null" :prose="tile.selectProse || null" :disabled="!tile.selectable || !(tile.selectProse || tile.selectTitle)">
        <template #activator="{ on: selectOn, attrs: selectAttrs }">
          <v-card class="stat-tile" :class="{ 'stat-tile--selectable': tile.selectable, 'stat-tile--active': tile.selectable && tile.active }" :style="tile.selectable ? { '--stat-tile-accent': accentOf(tile) } : null" :ripple="false" elevation="1" v-bind="cardAttrs(tile, selectAttrs)" v-on="cardListeners(tile, selectOn)">
            <v-icon v-if="tile.selectable && tile.active" small class="stat-tile__pressed" aria-hidden="true">mdi-check-circle</v-icon>
            <div class="caption text--secondary"><router-link v-if="tile.to" :to="tile.to" class="stat-tile__link" data-tile-link>{{ tile.label }}</router-link><template v-else>{{ tile.label }}</template></div>
            <div class="stat-value"><v-icon v-if="tile.icon" :color="tile.iconColor" class="mr-1">{{ tile.icon }}</v-icon><span class="stat-value__text" :class="{ unlearnt: isUnlearnt(tile.result) }" :data-unlearnt="isUnlearnt(tile.result) || null" :data-tile="tile.hook">{{ tile.value }}</span><provenance-mark v-if="tile.result || tile.rule" :result="tile.result || null" :rule="tile.rule || ''" /><help-marker v-if="tile.titleProse || tile.title" :subject="tile.label" :text="tile.title || ''" :prose="tile.titleProse || null" /></div>
            <div class="stat-note caption text--secondary" :data-tile-note="tile.hook"><ui-prose v-if="tile.noteProse" :text="tile.noteProse" /><template v-else-if="Array.isArray(tile.note)"><span v-for="(piece, index) in tile.note" :key="index" :data-part="piece.part"><ui-prose v-if="piece.prose" :text="piece.prose" /><template v-else>{{ piece.text }}</template></span></template><template v-else>{{ tile.note }}</template></div>
          </v-card>
        </template>
      </help-tooltip>
    </v-col>
  </v-row>
</template>

<script>
import { activeAppearance, vuetifyColors } from '../../utilities/appearance'
import { isUnlearnt } from '../../utilities/provenance'
import HelpMarker from '../help/HelpMarker.vue'
import HelpTooltip from '../help/HelpTooltip.vue'
import UiProse from '../help/UiProse.vue'
import ProvenanceMark from './ProvenanceMark.vue'

// The row of stat tiles that opens a page, four to a row from 1264 px, or with `fit` every tile on one line while each keeps a minimum width. Each tile is { label, value, note }, with an optional icon (and iconColor, a theme colour name or a CSS colour) before the value and an optional title shown as a help marker when no provenance mark is present. A note is text, or a list of pieces ({ text, part }) drawn in a row, a piece with `part` in an element with that `data-part`, the role a page check finds a figure of the note by. A tile with `hook` gives its value that `data-tile` and its note that `data-tile-note`, the role a page check finds them by. A tile with `result` (a provenance envelope) or `rule` (a registered rule id) shows that mark after its value. A tile with `selectable` is a toggle button in its icon's colour: a click, Enter or Space emits `select` with the tile, `active` shows it pressed (a border, a wash and a check), and `selectTitle` is its tooltip. The styles are in styles/page-chrome.scss.
// Use selectProse, titleProse, noteProse or a note piece's prose for authored copy or explicit label/text runs; the ordinary fields can carry unrestricted data.
// A custom page's tile strip (pages/custom.vue) draws tiles of other pages: a tile with `to` (a route location) links its label there, `tileKey` names it in the row (`data-strip-tile`) and `stripState` says why it shows no figure of its page (`data-strip-state`). Under a hosted page (`sectionHost`), each row registers with the host, which reads the page's own rows from there.
export default {
  name: 'StatTiles',
  components: { HelpMarker, HelpTooltip, ProvenanceMark, UiProse },
  inject: { sectionHost: { default: null } },
  props: {
    tiles: {
      type: Array,
      required: true,
    },
    dense: {
      type: Boolean,
      default: false,
    },
    // Shorter tiles with the note cut at two lines; implies dense.
    compact: {
      type: Boolean,
      default: false,
    },
    // Every tile on one line while each keeps a minimum width, in even columns when they wrap, in place of four to a row from 1264 px.
    fit: {
      type: Boolean,
      default: false,
    },
  },
  created() {
    if (this.sectionHost && this.sectionHost.registerTiles) {
      this.sectionHost.registerTiles(this)
    }
  },
  beforeDestroy() {
    if (this.sectionHost && this.sectionHost.unregisterTiles) {
      this.sectionHost.unregisterTiles(this)
    }
  },
  methods: {
    isUnlearnt,
    // The colour a selectable tile is drawn in: its icon's, a theme colour name resolved from the appearance in force, or the primary colour without one.
    accentOf(tile) {
      const color = tile.iconColor

      return (color && vuetifyColors(activeAppearance())[color]) || color || 'var(--ae-primary)'
    },
    cardAttrs(tile, attrs) {
      const own = { ...(tile.tileKey ? { 'data-strip-tile': tile.tileKey } : {}), ...(tile.stripState ? { 'data-strip-state': tile.stripState } : {}) }

      return tile.selectable ? { ...attrs, role: 'button', tabindex: 0, 'aria-pressed': String(Boolean(tile.active)), ...own } : own
    },
    cardListeners(tile, on) {
      if (!tile.selectable) {
        return {}
      }

      const listeners = this.selectListeners(tile)
      const combined = { ...on }

      Object.entries(listeners).forEach(([event, handler]) => {
        const previous = combined[event]

        combined[event] = previous ? (...args) => { previous(...args); handler(...args) } : handler
      })

      return combined
    },
    selectListeners(tile) {
      return {
        click: () => this.$emit('select', tile),
        keydown: (event) => {
          if (event.key === 'Enter' || event.key === ' ') {
            event.preventDefault()
            this.$emit('select', tile)
          }
        },
      }
    },
  },
}
</script>
