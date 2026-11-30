<template>
  <div class="structure-tree" data-structure-tree>
    <div class="d-flex align-center flex-wrap structure-tree__tools">
      <v-text-field :value="search" label="Search" placeholder="Name or holder" prepend-inner-icon="mdi-magnify" dense outlined hide-details clearable class="structure-tree__search" aria-label="Search the structure by name or holder" data-structure-search @input="$emit('update:search', $event || '')" />
      <span v-if="searched" class="caption text--secondary ml-3" role="status" data-structure-matches>{{ matchText }}</span>
      <v-spacer />
      <v-btn small text aria-label="Open every branch" data-structure-expand @click="expandAll"><v-icon small left>mdi-arrow-expand-vertical</v-icon>Expand all</v-btn>
      <v-btn small text aria-label="Fold every branch" data-structure-collapse @click="collapseAll"><v-icon small left>mdi-arrow-collapse-vertical</v-icon>Collapse all</v-btn>
    </div>
    <div class="structure-tree__scroll">
      <div role="treegrid" aria-readonly="true" tabindex="0" :aria-label="label" :aria-rowcount="shown.length + 1" class="structure-tree__grid" :style="{ minWidth: `${minWidth}px` }" data-structure-grid @focus="enterGrid">
        <div role="row" aria-rowindex="1" class="structure-tree__row structure-tree__header" :style="columnStyle">
          <div v-for="header in headers" :key="header.value" role="columnheader" class="structure-tree__cell" :class="{ 'text-right': header.align === 'end' }">{{ header.text }}</div>
        </div>
        <window-virtual-scroll ref="list" :items="shown" :item-height="rowHeight" :bench="8" :item-key="rowKeyOf">
          <template #default="{ item: at, index: place }">
            <div role="row" :aria-rowindex="place + 2" :aria-level="items[at].Depth + 1" :aria-expanded="expandedState(at)" :aria-selected="String(items[at].key === activeKey)" tabindex="-1" class="structure-tree__row" :class="{ 'structure-selected': items[at].key === activeKey }" :style="columnStyle" :data-structure-row="items[at].key" @click="choose(at)" @focus="activeKey = items[at].key" @keydown="onKey($event, at, place)">
              <div v-for="header in headers" :key="header.value" role="gridcell" class="structure-tree__cell" :class="{ 'text-right': header.align === 'end' }">
                <template v-if="header.value === 'Name'">
                  <span class="structure-tree__indent" :style="{ width: `${Math.min(items[at].Depth, 12) * 16}px` }" />
                  <v-icon v-if="isHead(at)" small tabindex="-1" class="structure-tree__toggle" :disabled="forced(at)" :aria-label="expandedState(at) === 'true' ? 'Fold the branch' : 'Open the branch'" data-structure-toggle @click.stop="toggle(at); choose(at)">{{ expandedState(at) === 'true' ? 'mdi-chevron-down' : 'mdi-chevron-right' }}</v-icon>
                  <span v-else class="structure-tree__toggle" />
                  <help-tooltip :text="rowSummary(at)" placement="bottom" :max-width="480">
                    <template #activator="{ on, attrs }">
                      <span class="structure-tree__text" v-bind="attrs" :data-structure-name="items[at].key" v-on="on">{{ items[at].Name === null || items[at].Name === '' ? '—' : items[at].Name }}</span>
                    </template>
                  </help-tooltip>
                </template>
                <template v-else-if="header.value === 'Holder'">
                  <span v-for="cell in [holderCell(at)]" :key="cell.state" class="structure-tree__text structure-tree__fill" data-structure-holder :data-structure-holder-state="cell.state"><span v-if="cell.names" class="structure-tree__names">{{ cell.names }}</span><span v-if="cell.mark" class="structure-tree__mark" :class="cell.tone" data-structure-holder-mark>{{ cell.mark }}</span></span>
                </template>
                <template v-else-if="header.value === 'Below'">
                  <span class="structure-tree__text"><span v-for="part in belowParts(at)" :key="part.hook" class="structure-tree__part" :class="part.tone" :data-structure-below="part.hook">{{ part.text }}</span></span>
                </template>
                <span v-else class="structure-tree__text">{{ items[at][header.value] }}</span>
              </div>
            </div>
          </template>
        </window-virtual-scroll>
      </div>
    </div>
    <div v-if="copyNote" class="caption text--secondary pt-2" role="status" data-structure-copy>{{ copyNote }}</div>
  </div>
</template>

<script>
import HelpTooltip from '../help/HelpTooltip.vue'
import WindowVirtualScroll from '../page/WindowVirtualScroll.vue'
import { countText } from '../../utilities/math'
import { copyRequest, isCopyShortcut } from '../../utilities/naval-tree-copy'
import { STRUCTURE_KINDS, ancestorsOf, defaultOpen, headKeys, isHead, searchRows, treeIndex, visibleRows } from '../../utilities/structure-tree'

// The height of one row in pixels: every row is one line, so the list draws only the rows in or near the window.
const ROW_HEIGHT = 32

// The width of each column of the grid; a column the table does not name is as wide as its text needs.
const COLUMN_WIDTHS = { Name: ['minmax(300px, 4fr)', 300], Kind: ['80px', 80], 'Shipping line': ['96px', 96], Holder: ['minmax(170px, 2fr)', 170], Below: ['minmax(280px, 3.5fr)', 280], Note: ['minmax(80px, 0.8fr)', 80] }

const NOUNS = { command: ['command', 'commands'], colony: ['colony', 'colonies'], fleet: ['fleet', 'fleets'], ship: ['ship', 'ships'], formation: ['formation', 'formations'] }

// The command structure as a tree grid that folds: one row per entry of `items` (the rows of `hierarchyRows` with their `key` and post `state`), each head with a chevron and the counts of its branch, a search that shows each match with every entry above it, and keyboard focus that moves through the rows (arrows, Home, End, Enter) with Ctrl-C copying the focused row's stored name. Only the rows in or near the window are drawn, so a branch of thousands of entries costs no more than one screen. The open heads and the search are the page's (`open`, `search`, each with an update event), so they outlive a read of the structure.
export default {
  name: 'StructureTree',
  components: { HelpTooltip, WindowVirtualScroll },
  props: {
    items: {
      type: Array,
      required: true,
    },
    headers: {
      type: Array,
      required: true,
    },
    // 'naval' or 'ground'.
    tree: {
      type: String,
      required: true,
    },
    // The keys of the open heads, or null for the tree as first shown.
    open: {
      type: Array,
      default: null,
    },
    search: {
      type: String,
      default: '',
    },
    // The digit grouping of the counts.
    separator: {
      type: String,
      default: '\'',
    },
    label: {
      type: String,
      default: 'Command structure',
    },
  },
  data() {
    return {
      rowHeight: ROW_HEIGHT,
      activeKey: null,
      copyNote: null,
    }
  },
  computed: {
    index() {
      return treeIndex(this.items)
    },
    openSet() {
      return new Set(this.open === null ? defaultOpen(this.index, this.tree) : this.open)
    },
    searched() {
      return searchRows(this.index, this.search, this.openSet)
    },
    shown() {
      return this.searched ? this.searched.shown : visibleRows(this.index, this.openSet)
    },
    // The place of each row by its key.
    placeOfKey() {
      return new Map(this.items.map((row, at) => [row.key, at]))
    },
    shownSet() {
      return new Set(this.shown)
    },
    // The row the grid passes the keyboard focus to when Tab reaches it: the selected one while it is listed, else the first.
    focusKey() {
      return this.activeKey !== null && this.shownSet.has(this.placeOfKey.get(this.activeKey)) ? this.activeKey : this.shown.length ? this.items[this.shown[0]].key : null
    },
    matchText() {
      const count = this.searched ? this.searched.matches : 0

      return count === 0 ? 'No entry matches' : `${countText(count, 0, this.separator)} ${count === 1 ? 'match' : 'matches'}`
    },
    columnStyle() {
      return { gridTemplateColumns: this.headers.map((header) => (COLUMN_WIDTHS[header.value] || ['auto'])[0]).join(' ') }
    },
    minWidth() {
      return this.headers.reduce((sum, header) => sum + (COLUMN_WIDTHS[header.value] || [null, 80])[1], 0)
    },
  },
  methods: {
    rowKeyOf(at) {
      return this.items[at].key
    },
    // Tab into the grid (from outside it) goes on to the row that holds the focus, brought into view when it is scrolled away; Shift-Tab out of a row stops on the grid itself.
    enterGrid(event) {
      if (event.target !== event.currentTarget || (event.relatedTarget && event.currentTarget.contains(event.relatedTarget)) || this.focusKey === null) {
        return
      }

      this.activeKey = this.focusKey
      this.focusRow(this.focusKey)
    },
    isHead(at) {
      return isHead(this.index, at)
    },
    forced(at) {
      return Boolean(this.searched && this.searched.forced.has(at))
    },
    // 'true' or 'false' for a head (open, or held open by a search), null for a row with nothing below.
    expandedState(at) {
      if (!this.isHead(at)) {
        return null
      }

      return String(this.forced(at) || this.openSet.has(this.items[at].key))
    },
    // The whole of a row in one line, for the tooltip of its name: the cells cut short in the grid read here in full.
    rowSummary(at) {
      const row = this.items[at]
      const below = this.belowParts(at).map((part) => part.text).join(', ')
      const holder = this.holderCell(at)

      return [row.Name === null || row.Name === '' ? '—' : row.Name, `${row.Kind} ${row.ID}`, [holder.names, holder.mark].filter(Boolean).join(', '), below, row['Shipping line'] === 'yes' ? 'shipping line' : '', row.Note].filter(Boolean).join(' · ')
    },
    // What the Holder cell of a row draws: the names of its serving holders, and a mark of the post's state where the names do not say it (vacant in the warning colour, several holders, not settled, not read, a holder whose name is not stored); nothing for a row that is not a post. A post in a state the tree does not know reads as not settled, never as a dash.
    holderCell(at) {
      const row = this.items[at]
      const names = row.Holder || ''

      if (row.state === 'none') {
        return { state: 'none', names: '', mark: '', tone: '' }
      }

      if (row.state === 'held') {
        return { state: 'held', names, mark: names ? '' : 'name not stored', tone: 'text--secondary' }
      }

      if (row.state === 'shared') {
        return { state: 'shared', names, mark: row.Vacancy || 'several holders', tone: 'text--secondary' }
      }

      if (row.state === 'vacant') {
        return { state: 'vacant', names: '', mark: row.Vacancy || 'vacant', tone: 'warning--text' }
      }

      if (row.state === 'unread') {
        return { state: 'unread', names: '', mark: row.Vacancy || 'not read', tone: 'text--secondary' }
      }

      return { state: 'unknown', names: '', mark: (row.state === 'unknown' && row.Vacancy) || 'not settled', tone: 'text--secondary' }
    },
    count(value, noun) {
      return `${countText(value, 0, this.separator)} ${value === 1 ? noun[0] : noun[1]}`
    },
    // What the Below cell of a head says: first its posts (how many are vacant when every one is known, at least how many when some are not settled or not read, with how many are unknown, and that the holders are not read when none is), so a narrow cell keeps them, then the entries of its branch by kind.
    belowParts(at) {
      const sum = this.index.below[at]

      if (!sum) {
        return []
      }

      const parts = STRUCTURE_KINDS.filter((kind) => sum.kinds[kind] > 0).map((kind) => ({ hook: kind, text: this.count(sum.kinds[kind], NOUNS[kind]), tone: '' }))
      const { held, shared, vacant, unknown, unread } = sum.posts
      const posts = held + shared + vacant + unknown + unread
      const unsure = unknown + unread

      if (posts === 0) {
        return parts
      }

      if (unread === posts) {
        return [{ hook: 'unread', text: 'holders not read', tone: 'text--secondary' }, ...parts]
      }

      if (unsure === 0) {
        return [{ hook: 'vacant', text: `${countText(vacant, 0, this.separator)} vacant`, tone: vacant ? 'warning--text' : 'text--secondary' }, ...parts]
      }

      return [...(vacant ? [{ hook: 'vacant', text: `at least ${countText(vacant, 0, this.separator)} vacant`, tone: 'warning--text' }] : []), { hook: 'unknown', text: `${countText(unsure, 0, this.separator)} unknown`, tone: 'text--secondary' }, ...parts]
    },
    setOpen(keys) {
      this.$emit('update:open', keys)
    },
    toggle(at) {
      if (!this.isHead(at) || this.forced(at)) {
        return
      }

      const key = this.items[at].key
      const keys = new Set(this.openSet)

      if (keys.has(key)) {
        keys.delete(key)
      } else {
        keys.add(key)
      }

      this.setOpen([...keys])
    },
    expandAll() {
      this.setOpen(headKeys(this.index))
    },
    collapseAll() {
      this.setOpen([])
    },
    choose(at) {
      this.activeKey = this.items[at].key
      this.copyNote = null
      this.focusRow(this.activeKey)
    },
    // Puts the focus on the row of `key` once it is drawn: the window is scrolled to bring it in when it is out of view.
    focusRow(key) {
      this.$nextTick(() => {
        const at = this.placeOfKey.get(key)
        const place = this.shown.indexOf(at)
        const list = this.$refs.list

        if (place === -1 || !list) {
          return
        }

        const top = list.$el.getBoundingClientRect().top + place * ROW_HEIGHT
        const covered = Math.max(0, ...[...document.querySelectorAll('.v-app-bar')].map((bar) => bar.getBoundingClientRect().bottom))

        if (top < covered + ROW_HEIGHT) {
          window.scrollBy(0, top - covered - ROW_HEIGHT * 3)
        } else if (top + ROW_HEIGHT * 2 > window.innerHeight) {
          window.scrollBy(0, top + ROW_HEIGHT * 4 - window.innerHeight)
        }

        list.measure()
        this.$nextTick(() => {
          const row = [...this.$el.querySelectorAll('[data-structure-row]')].find((element) => element.getAttribute('data-structure-row') === key)

          if (row && document.activeElement !== row) {
            row.focus({ preventScroll: true })
          }
        })
      })
    },
    moveTo(place) {
      const target = this.shown[Math.max(0, Math.min(this.shown.length - 1, place))]

      if (target !== undefined) {
        this.activeKey = this.items[target].key
        this.copyNote = null
        this.focusRow(this.activeKey)
      }
    },
    // Brings the entry `entryKey` (`command:12`) into view: the search is cleared when it hides the entry, every head above it is opened, and the row is selected and focused.
    reveal(entryKey) {
      const at = this.index.byEntry.get(entryKey)

      if (at === undefined) {
        return
      }

      if (this.searched && !this.searched.shown.includes(at)) {
        this.$emit('update:search', '')
      }

      const above = ancestorsOf(this.index, at).map((up) => this.items[up].key)

      if (above.some((key) => !this.openSet.has(key))) {
        this.setOpen([...new Set([...this.openSet, ...above])])
      }

      this.activeKey = this.items[at].key
      this.copyNote = null
      this.$nextTick(() => this.focusRow(this.activeKey))
    },
    // The keys of the grid (the treegrid pattern): Up and Down move, Home and End go to the first and last row, Right opens a head or steps into it, Left folds it or steps to the row above it, Enter and Space open or fold. Ctrl-C copies the name of the selected row as the save stores it; text the reader selected is left to the browser.
    async onKey(event, at, place) {
      const head = this.isHead(at)
      const open = this.expandedState(at) === 'true'
      const moves = {
        ArrowDown: () => this.moveTo(place + 1),
        ArrowUp: () => this.moveTo(place - 1),
        Home: () => this.moveTo(0),
        End: () => this.moveTo(this.shown.length - 1),
        ArrowRight: () => (head && !open ? this.toggle(at) : head ? this.moveTo(place + 1) : null),
        ArrowLeft: () => (head && open && !this.forced(at) ? this.toggle(at) : this.index.parent[at] !== -1 ? this.moveTo(this.shown.indexOf(this.index.parent[at])) : null),
        Enter: () => this.toggle(at),
        ' ': () => this.toggle(at),
      }

      if (event.target === event.currentTarget && !event.ctrlKey && !event.metaKey && !event.altKey && moves[event.key]) {
        event.preventDefault()
        moves[event.key]()

        return
      }

      const selection = window.getSelection()

      if (!isCopyShortcut(event) || (selection && !selection.isCollapsed)) {
        return
      }

      const request = copyRequest(this.items, this.activeKey)

      event.preventDefault()

      if (request.state === 'none') {
        this.copyNote = 'Select a row first: Ctrl-C copies the name of the selected row.'
      } else if (request.state === 'unnamed') {
        this.copyNote = 'The selected row has no stored name, so nothing was copied.'
      } else {
        try {
          await navigator.clipboard.writeText(request.text)
          this.copyNote = `Copied the name of the selected row: ${request.text}`
        } catch (error) {
          this.copyNote = `The name could not be copied (${error && error.message ? error.message : 'the clipboard is not available'}).`
        }
      }
    },
  },
}
</script>

<style lang="scss" scoped>
.structure-tree__tools {
  padding-bottom: 8px;
}

.structure-tree__search {
  flex: 0 1 320px;
  min-width: 200px;
}

.structure-tree__scroll {
  overflow-x: auto;
}

.structure-tree__row {
  display: grid;
  align-items: center;
  height: 32px;
  border-bottom: thin solid var(--ae-track-soft);
  font-size: calc(13px * var(--ae-font-scale));
  cursor: default;
}

.structure-tree__row:focus {
  outline: 2px solid var(--v-primary-base);
  outline-offset: -2px;
}

.structure-tree__header {
  font-size: calc(12px * var(--ae-font-scale));
  font-weight: 500;
  opacity: 0.7;
}

.structure-tree__cell {
  display: flex;
  align-items: center;
  min-width: 0;
  padding: 0 8px;
  overflow: hidden;
  white-space: nowrap;
}

.structure-tree__cell.text-right {
  justify-content: flex-end;
}

.structure-tree__text {
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
}

.structure-tree__fill {
  flex: 1 1 auto;
  min-height: 24px;
  line-height: 24px;
}

.structure-tree__names + .structure-tree__mark::before {
  content: '·';
  margin: 0 4px;
  opacity: 0.6;
}

.structure-tree__indent {
  flex: 0 0 auto;
}

.structure-tree__toggle {
  flex: 0 0 20px;
  width: 20px;
  margin-right: 4px;
}

.structure-tree__part + .structure-tree__part::before {
  content: '·';
  margin: 0 4px;
  opacity: 0.6;
}

.structure-selected {
  background: var(--ae-track-soft);
}
</style>
