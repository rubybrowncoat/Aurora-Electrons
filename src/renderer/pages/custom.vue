<template>
  <div>
    <v-container fluid class="custom-page">
      <v-alert v-if="!customPage" type="info" outlined dense class="mt-3" data-custom-missing><ui-prose text="This custom page was removed, or its link names no custom page. A custom page is made with the add button of a section in the [[ui:Sections]] drawer of its page." /></v-alert>

      <template v-else>
        <v-row dense align="center" class="mb-1">
          <v-col cols="auto">
            <v-btn small outlined :input-value="editing" :aria-pressed="editing ? 'true' : 'false'" data-custom-edit @click="editing = !editing"><v-icon small left>mdi-pencil-outline</v-icon>Edit the page</v-btn>
          </v-col>
        </v-row>

        <v-card is="page-section" v-if="editing" section="custom.editor" class="panel mb-3" data-summary="Set the custom page's name, category and layout, and its sections with their widths and order." elevation="1">
          <div class="panel-head">
            <span>Edit the page</span>
          </div>
          <section-guide topic="custom.editor" />
          <div class="panel-body custom-editor">
            <div v-guide-anchor="'custom.editor.page'" class="custom-editor__page">
              <v-text-field :value="customPage.name" label="Name" dense outlined hide-details data-custom-name @change="rename" />
              <v-select :value="customPage.category" :items="categories" label="Category" dense outlined hide-details data-custom-category @change="(category) => change({ category })" />
              <v-select :value="customPage.layout" :items="LAYOUTS" label="Layout" dense outlined hide-details data-custom-layout @change="(layout) => change({ layout })" />
              <v-btn small text data-custom-export @click="exportPage"><v-icon small left>mdi-file-export-outline</v-icon>Export the page</v-btn>
              <v-btn small text color="error" data-custom-delete @click="confirmDelete = true">Delete the page</v-btn>
            </div>
            <ol v-guide-anchor="'custom.editor.sections'" class="custom-editor__list" aria-label="Sections of the custom page">
              <li v-for="(row, index) in rows" :key="row.key" class="custom-editor__row" :data-custom-row="row.key">
                <span class="custom-editor__name">{{ row.title }}<span class="text--secondary"> · {{ row.pageTitle }}</span></span>
                <v-select :value="row.width" :items="WIDTHS" label="Width" dense outlined hide-details class="custom-editor__width" data-custom-row-width @change="(width) => changeEntry(index, { width })" />
                <v-btn icon x-small :aria-label="`Move ${row.title} up`" :disabled="index === 0" data-custom-row-up @click="move(index, -1)"><v-icon small>mdi-arrow-up</v-icon></v-btn>
                <v-btn icon x-small :aria-label="`Move ${row.title} down`" :disabled="index === rows.length - 1" data-custom-row-down @click="move(index, 1)"><v-icon small>mdi-arrow-down</v-icon></v-btn>
                <v-btn icon x-small :aria-label="`Start ${row.title} folded`" :aria-pressed="row.startsFolded ? 'true' : 'false'" :color="row.startsFolded ? 'primary' : null" data-custom-row-folded @click="changeEntry(index, { startsFolded: !row.startsFolded })"><v-icon small>{{ row.startsFolded ? 'mdi-arrow-collapse-vertical' : 'mdi-arrow-expand-vertical' }}</v-icon></v-btn>
                <v-btn icon x-small :aria-label="`Remove ${row.title}`" data-custom-row-remove @click="remove(index)"><v-icon small>mdi-close</v-icon></v-btn>
              </li>
            </ol>
            <v-autocomplete ref="addPick" :items="offered" item-value="key" :item-text="(item) => `${item.title} · ${item.pageTitle}`" label="Add a section" dense outlined hide-details clearable class="custom-editor__add" data-custom-add-section @change="add" />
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
  </div>
</template>

<script>
import Vue from 'vue'

import SectionGuide from '../components/guide/SectionGuide.vue'
import UiProse from '../components/help/UiProse.vue'
import SectionLayout from '../components/page/SectionLayout.vue'
import { focusFirst } from '../components/page/focus-first'
import PageSection from '../components/page/PageSection.vue'
import { SectionOutlet, rootClassOf } from '../components/page/section-outlet'
import guideTopics from '../mixins/guide-topics'
import { CUSTOM_TOPICS } from '../utilities/guide/custom'
import { SECTIONS } from '../utilities/navigation'
import { CUSTOM_LAYOUT_CHOICES, CUSTOM_WIDTH_CHOICES, cellsOf, customEntry, customPageFile, customPageFileName, hostableSections, mountsOf, pageTitleOf, routeOfPage } from '../utilities/sections'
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

// A custom page (`/custom?page=<id>`): the sections chosen from other pages (utilities/sections.js `customPages`, store/sections.js), drawn in its own grid at their widths, in rows or balanced columns. Each distinct source page and focus is mounted once, hidden, and draws its chosen sections here through an outlet, so they show the same figures as on their own page; the page reads under its own route (freshness, capability gates) and takes its focus from the entry, never from this route.
export default {
  components: { HostedPage, PageSection, SectionGuide, SectionLayout, UiProse },
  mixins: [guideTopics],
  data () {
    return {
      LAYOUTS: CUSTOM_LAYOUT_CHOICES,
      WIDTHS: CUSTOM_WIDTH_CHOICES,
      editing: false,
      confirmDelete: false,
    }
  },
  computed: {
    guideTopics () { return CUSTOM_TOPICS },
    pageId () { return this.$route.query.page || null },
    customPage () { return this.$store.getters['sections/customPage'](this.pageId) },
    categories () { return SECTIONS.map((one) => ({ value: one.id, text: one.title })) },
    mounts () { return mountsOf(this.customPage) },
    // The mounts whose page the save can be read for: a page the capability check finds unsupported is not mounted, and its sections say so.
    liveMounts () { return this.mounts.filter((mount) => !this.unsupported(mount.route)) },
    cells () { return cellsOf(this.customPage) },
    rows () { return this.cells.map((cell) => ({ ...cell, pageTitle: pageTitleOf(cell.page) })) },
    offered () { const taken = new Set(this.cells.map((cell) => cell.key)); return hostableSections().filter((one) => !taken.has(one.key)) },
    wide () { return BREAKPOINTS.indexOf(this.$vuetify.breakpoint.name) >= BREAKPOINTS.indexOf(WIDE_FROM) },
    layoutCells () {
      return this.cells.map((cell) => {
        const host = cell.mount ? this.hosts[cell.mount] || null : null

        return { key: cell.key, share: this.wide ? SHARE[cell.width] : 1, rootClass: host ? host.state.rootClass : '', draw: (h) => this.drawCell(h, cell, host) }
      })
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
          state: Vue.observable({ sections: {}, rootClass: '', vm: null }),
          register (key, vm) { Vue.set(this.state.sections, key, vm) },
          unregister (key, vm) { if (this.state.sections[key] === vm) Vue.delete(this.state.sections, key) },
          // A fold by hand on the custom page is its own, apart from the page's (store/sections.js keeps it for the session); it starts as the entry says.
          foldKey: (key) => owner.foldKeyOf(key),
          folded (key) {
            const hand = this.startHand(key)

            return hand === null ? false : hand
          },
          // For a section that folds itself (the Game Log checklist): the fold it opens with on this custom page, as `sections/startHand` answers on its own page: the fold by hand here, else folded when the entry starts folded, else null (its own rule decides).
          startHand (key) {
            const hand = owner.$store.getters['sections/handFold'](this.foldKey(key))
            const entry = owner.customPage && owner.customPage.entries.find((one) => one.key === key)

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
    changeEntry (index, fields) {
      const key = this.customPage.entries[index].key

      this.change({ entries: this.customPage.entries.map((entry, place) => (place === index ? { ...entry, ...fields } : entry)) })
      if ('startsFolded' in fields) this.$store.dispatch('sections/unfold', this.foldKeyOf(key))
    },
    move (index, step) {
      const entries = this.customPage.entries.slice()
      const [entry] = entries.splice(index, 1)

      entries.splice(index + step, 0, entry)
      this.change({ entries })
      this.$nextTick(() => {
        const row = `[data-custom-row="${CSS.escape(entry.key)}"]`

        focusFirst(this.$el, [`${row} [data-custom-row-${step < 0 ? 'up' : 'down'}]`, `${row} [data-custom-row-${step < 0 ? 'down' : 'up'}]`, `${row} [data-custom-row-remove]`])
      })
    },
    remove (index) {
      const entries = this.customPage.entries
      const next = entries[index + 1] || entries[index - 1]

      this.change({ entries: entries.filter((_entry, place) => place !== index) })
      this.$store.dispatch('sections/unfold', this.foldKeyOf(entries[index].key))
      this.$nextTick(() => focusFirst(this.$el, [next ? `[data-custom-row="${CSS.escape(next.key)}"] [data-custom-row-remove]` : null, 'input[data-custom-add-section]'].filter(Boolean)))
    },
    add (key) {
      if (!key) return

      this.change({ entries: [...this.customPage.entries, customEntry(key)] })
      this.$refs.addPick.resetPick()
    },
    // Saves the page to a file of its own (utilities/sections.js `customPageFile`), which Settings imports as a new page.
    exportPage () {
      downloadText(JSON.stringify(customPageFile(this.customPage), null, 2), customPageFileName(this.customPage))
    },
    deletePage () {
      this.confirmDelete = false
      this.customPage.entries.forEach((entry) => this.$store.dispatch('sections/unfold', this.foldKeyOf(entry.key)))
      this.$store.dispatch('sections/removeCustomPage', this.pageId)
    },
  },
}
</script>

<style lang="scss">
.custom-page__mounts {
  display: none;
}

// The grid follows the page's own controls rather than a page's last section, so it keeps the room the section grid of a page takes back.
.custom-page .section-grid {
  margin-top: 4px;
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

.custom-editor {
  display: grid;
  gap: 12px;
  padding: 12px 16px;
}

.custom-editor__page {
  display: grid;
  grid-template-columns: minmax(160px, 2fr) minmax(140px, 1fr) minmax(120px, 1fr) auto auto;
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

.custom-editor__add {
  max-width: 520px;
}
</style>
