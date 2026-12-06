<template>
  <div>
    <v-container fluid class="custom-page">
      <v-alert v-if="!customPage" type="info" outlined dense class="mt-3" data-custom-missing><ui-prose text="This custom page was removed, or its link names no custom page. A custom page is made with the add button of a section in the [[ui:Sections]] drawer of its page." /></v-alert>

      <template v-else>
        <page-action icon="mdi-pencil-outline" label="Edit the page" :pressed="editing" data-custom-edit @click="editing = !editing" />

        <v-card is="page-section" v-if="editing" section="custom.editor" class="panel mb-3" data-summary="Set the custom page's name, category, icon and layout, and its sections and containers with their widths and order." elevation="1">
          <div class="panel-head">
            <span>Edit the page</span>
          </div>
          <section-guide topic="custom.editor" />
          <div class="panel-body custom-editor">
            <div v-guide-anchor="'custom.editor.page'" class="custom-editor__page">
              <v-text-field :value="customPage.name" label="Name" dense outlined hide-details data-custom-name @change="rename" />
              <v-select :value="customPage.category" :items="categories" label="Category" dense outlined hide-details data-custom-category @change="(category) => change({ category })">
                <template #item="{ item }"><v-icon small class="mr-2">{{ item.icon }}</v-icon>{{ item.text }}</template>
                <template #selection="{ item }"><v-icon small class="mr-2">{{ item.icon }}</v-icon>{{ item.text }}</template>
              </v-select>
              <icon-picker :value="customPage.icon" :fallback="DEFAULT_PAGE_ICON" data-custom-icon @change="(icon) => change({ icon })" />
              <v-select :value="customPage.layout" :items="LAYOUTS" label="Layout" dense outlined hide-details data-custom-layout @change="(layout) => change({ layout })" />
              <v-btn small text data-custom-export @click="exportPage"><v-icon small left>mdi-file-export-outline</v-icon>Export the page</v-btn>
              <v-btn small text color="error" data-custom-delete @click="confirmDelete = true">Delete the page</v-btn>
            </div>
            <ol v-guide-anchor="'custom.editor.sections'" class="custom-editor__list" aria-label="Sections of the custom page">
              <li v-for="row in rows" :key="row.id" class="custom-editor__row" :class="{ 'custom-editor__row--inner': row.depth, 'custom-editor__row--tile': row.kind === 'tile', 'custom-editor__row--container': row.kind === 'container' }" v-bind="rowAttrs(row)">
                <template v-if="row.kind === 'container'">
                  <span class="custom-editor__name"><v-icon small class="mr-1">mdi-view-split-vertical</v-icon>{{ row.title }}<span class="text--secondary"> · {{ row.count }} {{ row.count === 1 ? 'entry' : 'entries' }}</span></span>
                  <v-select :value="row.layout" :items="CONTAINER_LAYOUTS" label="Layout" dense outlined hide-details class="custom-editor__width" data-custom-container-layout @change="(layout) => changeEntry(row.id, { layout })" />
                  <v-select :value="row.width" :items="WIDTHS" label="Width" dense outlined hide-details class="custom-editor__width" data-custom-row-width @change="(width) => changeEntry(row.id, { width })" />
                </template>
                <template v-else-if="row.kind === 'tiles'">
                  <span class="custom-editor__name"><v-icon small class="mr-1">mdi-view-week-outline</v-icon>{{ row.title }}<span class="text--secondary"> · {{ row.count }} {{ row.count === 1 ? 'tile' : 'tiles' }}</span></span>
                  <v-btn small text :aria-expanded="openStrip === row.id ? 'true' : 'false'" data-custom-strip-open @click="openStrip = openStrip === row.id ? null : row.id">{{ openStrip === row.id ? 'Close the tiles' : 'Edit the tiles' }}</v-btn>
                  <v-select v-if="!row.depth || row.layout === 'row'" :value="row.width" :items="WIDTHS" :label="row.depth ? 'Width in the container' : 'Width'" dense outlined hide-details class="custom-editor__width" data-custom-row-width data-custom-strip-width @change="(width) => changeEntry(row.id, { width })" />
                </template>
                <template v-else-if="row.kind === 'tile'">
                  <span class="custom-editor__name">{{ row.title }}<span class="text--secondary"> · {{ row.pageTitle }}</span></span>
                  <v-btn icon x-small :aria-label="`Move ${row.title} up in the strip`" :disabled="row.first" data-custom-tile-up @click="moveTile(row, -1)"><v-icon small>mdi-arrow-up</v-icon></v-btn>
                  <v-btn icon x-small :aria-label="`Move ${row.title} down in the strip`" :disabled="row.last" data-custom-tile-down @click="moveTile(row, 1)"><v-icon small>mdi-arrow-down</v-icon></v-btn>
                  <v-btn icon x-small :aria-label="`Remove ${row.title} from the strip`" data-custom-tile-remove @click="removeTile(row)"><v-icon small>mdi-close</v-icon></v-btn>
                </template>
                <template v-else>
                  <span class="custom-editor__name">{{ row.title }}<span class="text--secondary"> · {{ row.pageTitle }}</span></span>
                  <v-select v-if="!row.depth || row.layout === 'row'" :value="row.width" :items="WIDTHS" :label="row.depth ? 'Width in the container' : 'Width'" dense outlined hide-details class="custom-editor__width" data-custom-row-width @change="(width) => changeEntry(row.id, { width })" />
                </template>
                <template v-if="row.kind !== 'tile'">
                  <v-btn icon x-small :aria-label="`Move ${row.title} up`" :disabled="row.first" data-custom-row-up @click="move(row.id, -1)"><v-icon small>mdi-arrow-up</v-icon></v-btn>
                  <v-btn icon x-small :aria-label="`Move ${row.title} down`" :disabled="row.last" data-custom-row-down @click="move(row.id, 1)"><v-icon small>mdi-arrow-down</v-icon></v-btn>
                  <template v-if="row.kind !== 'container'">
                    <v-btn v-if="row.depth" icon x-small :aria-label="`Move ${row.title} out of the container`" data-custom-row-out @click="out(row.id)"><v-icon small>mdi-tray-arrow-up</v-icon></v-btn>
                    <v-menu v-else-if="containers.length" offset-y>
                      <template #activator="{ on, attrs }"><v-btn icon x-small :aria-label="`Move ${row.title} into a container`" data-custom-row-into v-bind="attrs" v-on="on"><v-icon small>mdi-tray-arrow-down</v-icon></v-btn></template>
                      <v-list dense>
                        <v-list-item v-for="box in containers" :key="box.id" :data-custom-into="box.id" @click="into(row.id, box.id)"><v-list-item-title>Into {{ box.title }}</v-list-item-title></v-list-item>
                      </v-list>
                    </v-menu>
                    <v-btn v-if="row.kind === 'section'" icon x-small :aria-label="`Start ${row.title} folded`" :aria-pressed="row.startsFolded ? 'true' : 'false'" :color="row.startsFolded ? 'primary' : null" data-custom-row-folded @click="changeEntry(row.id, { startsFolded: !row.startsFolded })"><v-icon small>{{ row.startsFolded ? 'mdi-arrow-collapse-vertical' : 'mdi-arrow-expand-vertical' }}</v-icon></v-btn>
                  </template>
                  <v-btn icon x-small :aria-label="`Remove ${row.title}`" data-custom-row-remove @click="remove(row)"><v-icon small>mdi-close</v-icon></v-btn>
                </template>
              </li>
            </ol>
            <div class="custom-editor__add">
              <v-autocomplete ref="addPick" :items="offered" item-value="key" :item-text="(item) => `${item.title} · ${item.pageTitle}`" label="Add a section" dense outlined hide-details clearable data-custom-add-section @change="add" />
              <v-btn small outlined data-custom-add-container @click="addContainer"><v-icon small left>mdi-view-split-vertical</v-icon>Add a container</v-btn>
              <v-btn small outlined data-custom-add-strip @click="addStrip"><v-icon small left>mdi-view-week-outline</v-icon>Add a tile strip</v-btn>
            </div>
            <div v-if="openStripRow" class="custom-editor__add">
              <v-autocomplete ref="tilePick" :items="tilesOffered" item-value="key" :item-text="(item) => `${item.label} · ${item.pageTitle}`" :label="`Add a tile to ${openStripRow.title}`" dense outlined hide-details clearable data-custom-add-tile @change="addTile" />
            </div>
          </div>
        </v-card>

        <v-alert v-if="!customPage.entries.length" type="info" outlined dense class="mt-3" data-custom-empty><ui-prose text="The page has no section yet. Add sections under [[ui:Edit the page]], or with the add button of a section in the [[ui:Sections]] drawer of its page." /></v-alert>

        <section-layout :cells="layoutCells" :layout="customPage.layout" data-custom-grid />
      </template>

      <div class="custom-page__mounts" aria-hidden="true" data-custom-mounts>
        <hosted-page v-for="mount in liveMounts" :key="mount.id" :host="hosts[mount.id]" :component="componentOf(mount.page)" />
      </div>
    </v-container>

    <v-dialog v-model="confirmDelete" max-width="380">
      <v-card>
        <v-card-title class="text-subtitle-1">Delete the page?</v-card-title>
        <v-card-text>The custom page leaves the navigation. The pages its sections come from keep every choice made on them.</v-card-text>
        <v-card-actions>
          <v-spacer />
          <v-btn text @click="confirmDelete = false">Cancel</v-btn>
          <v-btn text color="error" data-custom-delete-confirm @click="deletePage">Delete</v-btn>
        </v-card-actions>
      </v-card>
    </v-dialog>

    <v-dialog :value="containerToRemove !== null" max-width="420" @input="(open) => open || (containerToRemove = null)">
      <v-card data-custom-container-dialog>
        <v-card-title class="text-subtitle-1">Remove the container?</v-card-title>
        <v-card-text>The sections it holds can stay on the page, in its place, or go with it.</v-card-text>
        <v-card-actions>
          <v-spacer />
          <v-btn text @click="containerToRemove = null">Cancel</v-btn>
          <v-btn text color="error" data-custom-container-drop @click="removeContainer(false)">Remove with its sections</v-btn>
          <v-btn text color="primary" data-custom-container-keep @click="removeContainer(true)">Keep the sections</v-btn>
        </v-card-actions>
      </v-card>
    </v-dialog>
  </div>
</template>

<script>
import Vue from 'vue'

import SectionGuide from '../components/guide/SectionGuide.vue'
import UiProse from '../components/help/UiProse.vue'
import SectionLayout from '../components/page/SectionLayout.vue'
import StatTiles from '../components/page/StatTiles.vue'
import { focusFirst } from '../components/page/focus-first'
import PageAction from '../components/page/PageAction.vue'
import PageSection from '../components/page/PageSection.vue'
import { SectionOutlet, rootClassOf } from '../components/page/section-outlet'
import guideTopics from '../mixins/guide-topics'
import { CUSTOM_TOPICS } from '../utilities/guide/custom'
import IconPicker from '../components/page/IconPicker.vue'
import { CONTAINER_LAYOUT_CHOICES, CUSTOM_LAYOUT_CHOICES, CUSTOM_WIDTH_CHOICES, DEFAULT_PAGE_ICON, categoryChoicesOf, cellsOf, customEntry, customPageFile, customPageFileName, hostableSections, hostableTiles, mountsOf, pageOfKey, pageTitleOf, routeOfPage, sectionEntriesOf, withEntryChanged, withEntryInContainer, withEntryMoved, withEntryOutOfContainer, withNewContainer, withNewStrip, withTileAdded, withTileMoved, withoutContainer, withoutEntry, withoutTile } from '../utilities/sections'
import { liveTileOf } from '../utilities/tile-registry'
import { downloadText } from '../utilities/download'

// The page files, loaded as the router loads them (app/router.js): each source page once, on its first mount.
const PAGE_FILES = import.meta.glob('./*.vue')
const factories = {}
const factoryOf = (name) => factories[name] || (factories[name] = () => PAGE_FILES[`./${name}.vue`]())

const BREAKPOINTS = ['xs', 'sm', 'md', 'lg', 'xl']
const SHARE = { full: 1, '1/2': 1 / 2, '1/3': 1 / 3, '2/3': 2 / 3 }
// Below this breakpoint every section takes the whole row.
const WIDE_FROM = 'lg'

// One source page mounted for the custom page, out of sight: it reads as on its own route and draws none of its sections itself; each registers with `host` (components/page/section-registry.js), which the page and the components of its sections inject as `sectionHost`.
const HostedPage = {
  name: 'HostedPage',
  props: {
    host: { type: Object, required: true },
    component: { type: Function, required: true },
  },
  provide () {
    return { sectionHost: this.host }
  },
  render (h) {
    const { state } = this.host

    return h(this.component, {
      hook: {
        insert: (vnode) => {
          state.vm = vnode.componentInstance
          state.rootClass = rootClassOf(vnode.componentInstance)
        },
        destroy: () => {
          state.vm = null
        },
      },
    })
  },
}

// A custom page (`/custom?page=<id>`): the sections chosen from other pages (utilities/sections.js `customPages`, store/sections.js), drawn in its own grid at their widths, in rows or balanced columns; a container takes a width of the grid and draws its own sections inside it, stacked or side by side. Each distinct source page and focus is mounted once, hidden, and draws its chosen sections here through an outlet, so they show the same figures as on their own page; the page reads under its own route (freshness, capability gates) and takes its focus from the entry, never from this route. A tile strip draws single tiles of those pages in one row: each the tile object the hosted page's own row holds (StatTiles registers its rows with the host), its label linking to its page.
export default {
  components: { HostedPage, IconPicker, PageAction, PageSection, SectionGuide, SectionLayout, UiProse },
  mixins: [guideTopics],
  data () {
    return {
      LAYOUTS: CUSTOM_LAYOUT_CHOICES,
      WIDTHS: CUSTOM_WIDTH_CHOICES,
      CONTAINER_LAYOUTS: CONTAINER_LAYOUT_CHOICES,
      DEFAULT_PAGE_ICON,
      editing: false,
      confirmDelete: false,
      // The id of the container whose removal is being asked about, or null.
      containerToRemove: null,
      // The id of the strip whose tiles the editor lists, or null.
      openStrip: null,
    }
  },
  computed: {
    guideTopics () { return CUSTOM_TOPICS },
    pageId () { return this.$route.query.page || null },
    customPage () { return this.$store.getters['sections/customPage'](this.pageId) },
    categories () { return categoryChoicesOf(this.$store.state.sections.custom) },
    mounts () { return mountsOf(this.customPage) },
    // The mounts whose page the save can be read for: a page the capability check finds unsupported is not mounted, and its sections say so.
    liveMounts () { return this.mounts.filter((mount) => !this.unsupported(mount.route)) },
    cells () { return cellsOf(this.customPage) },
    // The containers in their order, each named by its place among them.
    containers () { return this.customPage.entries.filter((entry) => entry.kind === 'container').map((entry, index) => ({ id: entry.id, title: `Container ${index + 1}` })) },
    // The strips in their order across the page, a container's in its place, each named by its place among them.
    strips () { return this.customPage.entries.flatMap((entry) => (entry.kind === 'container' ? entry.entries : [entry])).filter((entry) => entry.kind === 'tiles').map((entry, index) => ({ id: entry.id, title: `Tile strip ${index + 1}`, tiles: entry.tiles })) },
    openStripRow () { return this.strips.find((one) => one.id === this.openStrip) || null },
    // The editor's rows: each entry of the page, a container's entries right after it, indented (`depth` 1), with whether each is first or last in its list; the strip whose tiles are open is followed by a row for each of its tiles.
    rows () {
      const section = (entry, depth, first, last, layout) => ({ id: entry.key, kind: 'section', title: entry.title, pageTitle: pageTitleOf(pageOfKey(entry.key)), width: entry.width, startsFolded: entry.startsFolded, depth, first, last, layout })
      const strip = (entry, depth, first, last, layout) => {
        const own = this.strips.find((one) => one.id === entry.id)
        const tiles = this.openStrip === entry.id ? entry.tiles.map((tile, index) => ({ id: `${entry.id}/${tile.key}`, kind: 'tile', strip: entry.id, key: tile.key, title: tile.title, pageTitle: pageTitleOf(pageOfKey(tile.key)), depth: depth + 1, first: index === 0, last: index === entry.tiles.length - 1 })) : []

        return [{ id: entry.id, kind: 'tiles', title: own.title, count: entry.tiles.length, width: entry.width, depth, first, last, layout }, ...tiles]
      }
      const entryRows = (entry, depth, first, last, layout) => (entry.kind === 'tiles' ? strip(entry, depth, first, last, layout) : [section(entry, depth, first, last, layout)])
      const shown = this.customPage.entries

      return shown.flatMap((entry, index) => {
        const first = index === 0
        const last = index === shown.length - 1

        if (entry.kind !== 'container') return entryRows(entry, 0, first, last, null)

        const title = this.containers.find((one) => one.id === entry.id).title

        return [{ id: entry.id, kind: 'container', title, count: entry.entries.length, width: entry.width, layout: entry.layout, depth: 0, first, last }, ...entry.entries.flatMap((child, inner) => entryRows(child, 1, inner === 0, inner === entry.entries.length - 1, entry.layout))]
      })
    },
    offered () { const taken = new Set(sectionEntriesOf(this.customPage).map((entry) => entry.key)); return hostableSections().filter((one) => !taken.has(one.key)) },
    tilesOffered () { const taken = new Set(this.openStripRow ? this.openStripRow.tiles.map((tile) => tile.key) : []); return hostableTiles().filter((one) => !taken.has(one.key)) },
    wide () { return BREAKPOINTS.indexOf(this.$vuetify.breakpoint.name) >= BREAKPOINTS.indexOf(WIDE_FROM) },
    // A section takes its width of the row from the large breakpoint up, as does a container; inside a container, a section takes its width of the container side by side, and the whole of it stacked.
    layoutCells () {
      return this.cells.map((cell) => (cell.kind === 'container' ? { key: cell.key, share: this.wide ? SHARE[cell.width] : 1, rootClass: '', draw: (h) => this.drawContainer(h, cell) } : this.layoutCellOf(cell, this.wide ? SHARE[cell.width] : 1)))
    },
    // The host of each live mount by its id: made once per mount, and kept while the mount stays.
    hosts () { return Object.fromEntries(this.liveMounts.map((mount) => [mount.id, this.hostOf(mount)])) },
    linkStep () { return { path: this.$route.fullPath, label: this.customPage ? this.customPage.name : null } },
  },
  watch: {
    linkStep: { immediate: true, handler (step) { this.$store.commit('navigation/label', step) } },
  },
  created () {
    // Every host made so far, by mount id; each keeps what its page registered. And how many readers of each route the mounts hold (`retain`, `release`).
    this.hostCache = new Map()
    this.routeUsers = {}
  },
  methods: {
    unsupported (route) {
      const report = this.$store.getters['capabilities/report'](route)

      return Boolean(report) && report.status === 'unsupported'
    },
    componentOf (name) { return factoryOf(name) },
    hostOf (mount) {
      if (!this.hostCache.has(mount.id)) {
        const owner = this

        this.hostCache.set(mount.id, {
          route: mount.route,
          pins: Object.freeze({ ...mount.pins }),
          views: Object.freeze({ ...mount.views }),
          state: Vue.observable({ sections: {}, rootClass: '', vm: null, tiles: [] }),
          register (key, vm) { Vue.set(this.state.sections, key, vm) },
          unregister (key, vm) { if (this.state.sections[key] === vm) Vue.delete(this.state.sections, key) },
          // Every StatTiles row drawn under the mount, the page's own and those of components inside it (StatTiles.vue).
          registerTiles (vm) { this.state.tiles.push(vm) },
          unregisterTiles (vm) { const at = this.state.tiles.indexOf(vm); if (at >= 0) this.state.tiles.splice(at, 1) },
          // A fold by hand on the custom page is its own, apart from the page's (store/sections.js keeps it for the session); it starts as the entry says.
          foldKey: (key) => owner.foldKeyOf(key),
          folded (key) {
            const hand = this.startHand(key)

            return hand === null ? false : hand
          },
          // For a section that folds itself (the Game Log checklist): the fold it opens with on this custom page, as `sections/startHand` answers on its own page: the fold by hand here, else folded when the entry starts folded, else null (its own rule decides).
          startHand (key) {
            const hand = owner.$store.getters['sections/handFold'](this.foldKey(key))
            const entry = owner.customPage && sectionEntriesOf(owner.customPage).find((one) => one.key === key)

            return hand !== null ? hand : entry && entry.startsFolded ? true : null
          },
          // The readers of the route this host's page reads under, across the mounts of the custom page: the last to close closes the route's inputs (mixins/load-state.js).
          retain () { owner.routeUsers[mount.route] = (owner.routeUsers[mount.route] || 0) + 1 },
          release () {
            owner.routeUsers[mount.route] = Math.max(0, (owner.routeUsers[mount.route] || 0) - 1)

            return owner.routeUsers[mount.route] === 0
          },
        })
      }

      return this.hostCache.get(mount.id)
    },
    foldKeyOf (key) { return `${this.pageId}/${key}` },
    // Whether a mount's page is still being made or still reading.
    hostLoading (host) {
      const vm = host.state.vm

      return !vm || Object.values(vm.$asyncComputed || {}).some((one) => one.updating)
    },
    // Whether any page the custom page draws from is still being made or reading (scripts/page-loading.js asks it).
    hostsLoading () {
      return this.liveMounts.some((mount) => this.hostLoading(this.hosts[mount.id]))
    },
    // The tile lists of the rows a mount's page draws in its own template, not those of a component inside it.
    tileRowsOf (host) {
      return host.state.tiles.filter((row) => row.$vnode && row.$vnode.context === host.state.vm).map((row) => row.tiles)
    },
    layoutCellOf (cell, share) {
      if (cell.kind === 'tiles') return { key: cell.key, share, rootClass: '', draw: (h) => this.drawStrip(h, cell) }

      const host = cell.mount ? this.hosts[cell.mount] || null : null

      return { key: cell.key, share, rootClass: host ? host.state.rootClass : '', draw: (h) => this.drawCell(h, cell, host) }
    },
    // A strip: its tiles in one row, each as `stripTileOf` gives it; while the page is edited, an empty strip says so.
    drawStrip (h, strip) {
      if (strip.tiles.length) return [h(StatTiles, { props: { tiles: strip.tiles.map((tile) => this.stripTileOf(tile)), fit: true }, attrs: { 'data-custom-strip': strip.id } })]

      return this.editing ? [h('v-card', { staticClass: 'custom-page__note', props: { outlined: true }, attrs: { 'data-custom-strip': strip.id, 'data-custom-cell-state': 'empty' } }, [h('div', { staticClass: 'text--secondary' }, [h(UiProse, { props: { text: 'The strip holds no tile yet. Add tiles under [[ui:Edit the page]] with [[ui:Edit the tiles]].' } })])])] : []
    },
    // A tile of a strip: the tile object its page's own row holds, its label linking to the page under the view the tile is drawn in; else the stored title with why no figure is shown: removed from the page, the page cannot read the save, reading, or not drawn for the race and save open.
    stripTileOf (tile) {
      const pageTitle = pageTitleOf(tile.page)
      const to = { path: routeOfPage(tile.page), query: { ...tile.pins } }
      const stand = (stripState, value, noteProse) => ({ tileKey: tile.key, stripState, label: tile.title, value, noteProse, to: tile.entry ? to : null })

      if (!tile.mount) return stand('removed', '—', `No longer a tile of [[ui:${pageTitle}]]. Remove it under [[ui:Edit the page]].`)

      const host = this.hosts[tile.mount] || null

      if (!host) return stand('unsupported', '—', `[[ui:${pageTitle}]] cannot read this save.`)

      const live = liveTileOf(this.tileRowsOf(host), tile.entry)

      if (live) return { ...live, selectable: false, active: false, tileKey: tile.key, stripState: null, to }
      if (this.hostLoading(host)) return stand('loading', '…', 'Reading…')

      return stand('absent', '—', `[[ui:${pageTitle}]] does not draw this tile for the race and save open.`)
    },
    // A container: its sections in a grid of its own, the whole of its cell wide; while the page is edited, an empty container says so.
    drawContainer (h, container) {
      const cells = container.cells.map((cell) => this.layoutCellOf(cell, container.layout === 'row' && this.wide ? SHARE[cell.width] : 1))
      const empty = !cells.length && this.editing ? [h('v-card', { staticClass: 'custom-page__note', props: { outlined: true }, attrs: { 'data-custom-cell-state': 'empty' } }, [h('div', { staticClass: 'text--secondary' }, [h(UiProse, { props: { text: 'The container holds no section yet. Move sections into it under [[ui:Edit the page]].' } })])])] : []

      return [h(SectionLayout, { props: { cells, layout: 'flex', nested: true }, attrs: { 'data-custom-container': container.id, 'data-container-layout': container.layout } }), ...empty]
    },
    drawCell (h, cell, host) {
      const pageTitle = pageTitleOf(cell.page)
      const mount = this.mounts.find((one) => one.id === cell.mount)
      // While the page is edited, a line above each section names its page and opens it with the entry's focus; otherwise the section stands alone.
      const source = this.editing ? [h('router-link', { staticClass: 'custom-page__source caption', props: { to: { path: routeOfPage(cell.page), query: mount ? { ...mount.pins } : {} } }, attrs: { 'data-custom-source': cell.page } }, `From ${pageTitle}`)] : []
      const section = host && host.state.sections[cell.key]

      if (section) return [...source, h(SectionOutlet, { props: { section } })]

      const note = (state, text) => h('v-card', { staticClass: 'custom-page__note', props: { outlined: true }, attrs: { 'data-custom-cell-state': state, 'data-custom-title': cell.title } }, [h('div', { staticClass: 'custom-page__note-title' }, cell.title), h('div', { staticClass: 'text--secondary' }, [h(UiProse, { props: { text } })])])

      if (!cell.mount) return [note('removed', `${cell.title} is no longer a section of [[ui:${pageTitle}]]. Remove it under [[ui:Edit the page]].`)]
      if (!host) return [...source, note('unsupported', `[[ui:${pageTitle}]] cannot read this save, so the section is not drawn.`)]
      if (this.hostLoading(host)) return [...source, note('loading', 'Reading…')]

      return [...source, note('absent', `[[ui:${pageTitle}]] does not draw this section for the race and save open.`)]
    },
    save (page) {
      return this.$store.dispatch('sections/putCustomPage', page)
    },
    change (fields) {
      this.save({ ...this.customPage, ...fields })
    },
    rename (name) {
      if (String(name || '').trim()) this.change({ name: String(name).trim() })
    },
    // A change of "starts folded" drops the fold made by hand on this page, so the section shows the choice at once.
    changeEntry (id, fields) {
      const key = id

      this.save(withEntryChanged(this.customPage, id, fields))
      if ('startsFolded' in fields) this.$store.dispatch('sections/unfold', this.foldKeyOf(key))
    },
    // The attributes that name an editor row for the page's own focus moves and for checks.
    rowAttrs (row) {
      const name = { container: 'data-custom-container-row', tiles: 'data-custom-strip-row', tile: 'data-custom-tile-row', section: 'data-custom-row' }[row.kind]

      return { [name]: row.kind === 'tile' ? row.key : row.id }
    },
    // Puts the focus back on a row's control after a change, the first of `controls` that is there and enabled, else the section picker.
    refocus (id, controls) {
      this.$nextTick(() => {
        const rows = ['data-custom-row', 'data-custom-container-row', 'data-custom-strip-row'].map((name) => `[${name}="${CSS.escape(id)}"]`)

        focusFirst(this.$el, [...controls.map((control) => rows.map((row) => `${row} [data-custom-row-${control}]`).join(', ')), 'input[data-custom-add-section]'])
      })
    },
    move (id, step) {
      this.save(withEntryMoved(this.customPage, id, step))
      this.refocus(id, [step < 0 ? 'up' : 'down', step < 0 ? 'down' : 'up', 'remove'])
    },
    into (id, container) {
      this.save(withEntryInContainer(this.customPage, id, container))
      this.refocus(id, ['out', 'remove'])
    },
    out (id) {
      this.save(withEntryOutOfContainer(this.customPage, id))
      this.refocus(id, ['into', 'remove'])
    },
    // A section is removed at once, and its fold by hand with it; a container asks first whether its sections stay.
    remove (row) {
      if (row.kind === 'container') {
        this.containerToRemove = row.id

        return
      }

      const next = this.rows[this.rows.findIndex((one) => one.id === row.id) + 1] || this.rows[this.rows.findIndex((one) => one.id === row.id) - 1]

      this.save(withoutEntry(this.customPage, row.id))
      this.$store.dispatch('sections/unfold', this.foldKeyOf(row.id))
      if (next) this.refocus(next.id, ['remove'])
    },
    removeContainer (keep) {
      const container = this.customPage.entries.find((entry) => entry.kind === 'container' && entry.id === this.containerToRemove)

      this.containerToRemove = null
      if (!container) return

      this.save(withoutContainer(this.customPage, container.id, keep))
      if (!keep) container.entries.filter((entry) => entry.kind === undefined).forEach((entry) => this.$store.dispatch('sections/unfold', this.foldKeyOf(entry.key)))
    },
    addContainer () {
      this.save(withNewContainer(this.customPage))
    },
    // A new strip, last, with its tiles open in the editor.
    addStrip () {
      const page = withNewStrip(this.customPage)

      this.save(page)
      this.openStrip = page.entries[page.entries.length - 1].id
    },
    add (key) {
      if (!key) return

      this.change({ entries: [...this.customPage.entries, customEntry(key)] })
      this.$refs.addPick.resetPick()
    },
    addTile (key) {
      if (!key || !this.openStripRow) return

      this.save(withTileAdded(this.customPage, this.openStripRow.id, key))
      this.$refs.tilePick.resetPick()
    },
    moveTile (row, step) {
      this.save(withTileMoved(this.customPage, row.strip, row.key, step))
      this.$nextTick(() => {
        const at = `[data-custom-tile-row="${CSS.escape(row.key)}"]`

        focusFirst(this.$el, [`${at} [data-custom-tile-${step < 0 ? 'up' : 'down'}]`, `${at} [data-custom-tile-${step < 0 ? 'down' : 'up'}]`, `${at} [data-custom-tile-remove]`])
      })
    },
    removeTile (row) {
      const strip = this.strips.find((one) => one.id === row.strip)
      const tiles = strip ? strip.tiles : []
      const at = tiles.findIndex((tile) => tile.key === row.key)
      const next = tiles[at + 1] || tiles[at - 1]

      this.save(withoutTile(this.customPage, row.strip, row.key))
      this.$nextTick(() => focusFirst(this.$el, [next ? `[data-custom-tile-row="${CSS.escape(next.key)}"] [data-custom-tile-remove]` : null, 'input[data-custom-add-tile]'].filter(Boolean)))
    },
    // Saves the page to a file of its own (utilities/sections.js `customPageFile`), which Settings imports as a new page.
    exportPage () {
      downloadText(JSON.stringify(customPageFile(this.customPage, new Date(), this.$store.state.sections.custom.categories), null, 2), customPageFileName(this.customPage))
    },
    deletePage () {
      this.confirmDelete = false
      sectionEntriesOf(this.customPage).forEach((entry) => this.$store.dispatch('sections/unfold', this.foldKeyOf(entry.key)))
      this.$store.dispatch('sections/removeCustomPage', this.pageId)
    },
  },
}
</script>

<style lang="scss">
.custom-page__mounts {
  display: none;
}

// The grid follows the page's own controls rather than a page's last section, so it keeps the room the section grid of a page takes back; a container's grid sits flush in its cell.
.custom-page .section-grid {
  margin-top: 4px;
}

.custom-page .section-grid--nested {
  margin-top: 0;
}

.custom-page__source {
  display: inline-block;
  margin: 0 0 2px 2px;
  color: var(--ae-muted) !important;
  text-decoration: none;

  &:hover {
    color: var(--ae-ink) !important;
    text-decoration: underline;
  }
}

.custom-page__note {
  margin-bottom: 12px;
  padding: 12px 16px;
}

.custom-page__note-title {
  font-weight: 600;
}

// A strip's row sits where a section's panel would, and a tile's label links to its page in the page's ink.
.custom-page [data-custom-strip] {
  margin-top: 8px;
  margin-bottom: 0;
}

.custom-page .stat-tile__link {
  color: inherit !important;
  text-decoration: none;

  &:hover {
    text-decoration: underline;
  }
}

.custom-editor {
  display: grid;
  gap: 12px;
  padding: 12px 16px;
}

.custom-editor__page {
  display: grid;
  grid-template-columns: minmax(160px, 2fr) minmax(140px, 1fr) minmax(160px, 1fr) minmax(120px, 1fr) auto auto;
  align-items: center;
  gap: 12px;
}

.custom-editor__list {
  margin: 0;
  padding: 0;
  list-style: none;
}

.custom-editor__row {
  display: flex;
  align-items: center;
  gap: 4px;
  padding: 4px 0;
  border-top: 1px solid var(--ae-border);
}

.custom-editor__name {
  flex: 1 1 auto;
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.custom-editor__width {
  flex: 0 0 150px;
  margin-right: 8px;
}

.custom-editor__row--container {
  font-weight: 500;
}

.custom-editor__row--inner {
  padding-left: 28px;
}

.custom-editor__row--tile {
  padding-left: 56px;
}

.custom-editor__add {
  display: flex;
  align-items: center;
  gap: 12px;
  max-width: 720px;

  .v-autocomplete {
    flex: 1 1 auto;
  }
}
</style>
