<template>
  <div class="curation">
    <div class="curation__setting" data-curation-all>
      <div class="curation__text">
        <div class="body-2">Every page</div>
        <div class="caption text--secondary">{{ allNote }}</div>
      </div>
      <v-btn outlined color="error" :disabled="!chosenPages.length" data-curation-reset-all @click="resetAll">Reset all</v-btn>
    </div>

    <div v-if="undo" class="curation__setting" data-curation-undo>
      <div class="curation__text">
        <div class="body-2">Undo the last reset or deletion</div>
        <div class="caption text--secondary"><ui-prose :text="undoNote" /></div>
      </div>
      <v-btn outlined data-curation-undo-action @click="undoReset">Undo</v-btn>
    </div>

    <div v-guide-anchor="'settings.sections.turn'" class="curation__setting">
      <div class="curation__text">
        <div class="body-2">Turn review</div>
        <div class="caption text--secondary">A custom page for stalled jobs, mineral shortages, civilian work orders and idle capacity.</div>
      </div>
      <turn-review-dialog @created="openCustom" />
    </div>

    <div v-guide-anchor="'settings.sections.categories'" class="curation__categories" data-curation-categories>
      <div class="curation__text">
        <div class="body-2">Custom categories</div>
        <div class="caption text--secondary">Categories of the sidebar for custom pages, drawn after the app's own. A category that holds a page cannot be deleted; move its pages to another category first.</div>
      </div>
      <div v-for="one in categoryRows" :key="one.id" class="curation__category-row" :data-curation-custom-category="one.id">
        <v-text-field :value="one.name" label="Name" dense outlined hide-details data-curation-category-name @change="(name) => renameCategory(one, name)" />
        <icon-picker :value="one.icon" :fallback="DEFAULT_CATEGORY_ICON" data-curation-category-icon @change="(icon) => putCategory({ ...one, icon })" />
        <span class="caption text--secondary curation__category-count" :data-pages="one.pages">{{ one.pages ? `${count(one.pages)} ${one.pages === 1 ? 'page' : 'pages'}` : 'No page' }}</span>
        <v-btn icon small :disabled="one.pages > 0" :aria-label="`Delete the category ${one.name}`" data-curation-category-delete @click="deleteCategory(one)"><v-icon small>mdi-delete-outline</v-icon></v-btn>
      </div>
      <div class="curation__category-row" data-curation-category-new>
        <v-text-field v-model="newCategory.name" label="New category" dense outlined hide-details data-curation-category-new-name @keydown.enter="addCategory" />
        <icon-picker :value="newCategory.icon" :fallback="DEFAULT_CATEGORY_ICON" data-curation-category-new-icon @change="(icon) => (newCategory.icon = icon)" />
        <span />
        <v-btn small outlined :disabled="!newCategory.name.trim()" data-curation-category-add @click="addCategory">Add</v-btn>
      </div>
    </div>

    <div v-guide-anchor="'settings.sections.pages'" class="curation__groups">
      <section v-for="group in groups" :key="group.id" class="curation__group" :aria-label="group.title" :data-curation-category="group.id">
        <div class="curation__category"><v-icon x-small class="mr-1">{{ group.icon }}</v-icon>{{ group.title }}</div>
        <div v-for="entry in group.pages" :key="entry.name" class="curation__page" :data-curation-page="entry.name">
          <div class="curation__page-head">
            <v-btn icon x-small :disabled="!entry.rows.length" :aria-expanded="String(expanded.includes(entry.name))" :aria-label="`Sections of ${entry.title}`" data-curation-expand @click="toggleExpanded(entry.name)"><v-icon small>{{ expanded.includes(entry.name) ? 'mdi-chevron-down' : 'mdi-chevron-right' }}</v-icon></v-btn>
            <span class="curation__page-name">{{ entry.title }}</span>
            <span class="curation__counts caption text--secondary" data-curation-counts :data-hidden="entry.hidden" :data-starts-folded="entry.startsFolded" :data-ordered="entry.ordered ? '' : null">{{ countsText(entry) }}</span>
            <v-btn icon x-small :aria-label="`Open ${entry.title}`" data-curation-open @click="openPage(entry)"><v-icon small>mdi-open-in-app</v-icon></v-btn>
          </div>
          <template v-if="expanded.includes(entry.name)">
            <ol class="curation__rows" :aria-label="`Sections of ${entry.title}`">
              <li v-for="(row, index) in entry.rows" :key="row.key" class="curation__row" :class="{ 'curation__row--hidden': row.hidden }" :data-curation-row="row.key">
                <span class="curation__name">{{ row.title }}</span>
                <v-btn icon x-small :aria-label="`Move ${row.title} up`" :disabled="index === 0" data-curation-up @click="move(entry.name, index, -1)"><v-icon small>mdi-arrow-up</v-icon></v-btn>
                <v-btn icon x-small :aria-label="`Move ${row.title} down`" :disabled="index === entry.rows.length - 1" data-curation-down @click="move(entry.name, index, 1)"><v-icon small>mdi-arrow-down</v-icon></v-btn>
                <v-btn icon x-small :aria-label="`Start ${row.title} folded`" :aria-pressed="row.startsFolded ? 'true' : 'false'" :color="row.startsFolded ? 'primary' : null" data-curation-starts-folded @click="toggle(entry.name, row.key, 'startsFolded')"><v-icon small>{{ row.startsFolded ? 'mdi-arrow-collapse-vertical' : 'mdi-arrow-expand-vertical' }}</v-icon></v-btn>
                <v-btn icon x-small :aria-label="`Show ${row.title}`" :aria-pressed="row.hidden ? 'false' : 'true'" data-curation-shown @click="toggle(entry.name, row.key, 'hidden')"><v-icon small>{{ row.hidden ? 'mdi-eye-off-outline' : 'mdi-eye-outline' }}</v-icon></v-btn>
              </li>
            </ol>
            <div class="curation__page-foot">
              <v-btn small text :disabled="entry.untouched" data-curation-reset @click="resetPage(entry.name)">Reset the page</v-btn>
            </div>
          </template>
        </div>
        <div v-for="one in group.custom" :key="one.id" class="curation__page" :data-curation-custom="one.id">
          <div class="curation__page-head">
            <v-btn icon x-small :aria-expanded="String(expanded.includes(`custom:${one.id}`))" :aria-label="`Name, category and icon of ${one.name}`" data-curation-expand @click="toggleExpanded(`custom:${one.id}`)"><v-icon small>{{ expanded.includes(`custom:${one.id}`) ? 'mdi-chevron-down' : 'mdi-chevron-right' }}</v-icon></v-btn>
            <v-icon small :data-curation-custom-icon="one.icon || DEFAULT_PAGE_ICON">{{ one.icon || DEFAULT_PAGE_ICON }}</v-icon>
            <span class="curation__page-name" data-curation-custom-name>{{ one.name }}</span>
            <span class="curation__counts caption text--secondary" :data-entries="one.entries.length">Custom page · {{ count(one.entries.length) }} {{ one.entries.length === 1 ? 'entry' : 'entries' }}</span>
            <v-btn icon x-small :aria-label="`Open ${one.name}`" data-curation-open @click="openCustom(one)"><v-icon small>mdi-open-in-app</v-icon></v-btn>
            <v-btn icon x-small :aria-label="`Delete ${one.name}`" data-curation-delete @click="deleteCustom(one)"><v-icon small>mdi-delete-outline</v-icon></v-btn>
          </div>
          <div v-if="expanded.includes(`custom:${one.id}`)" class="curation__custom">
            <v-text-field :value="one.name" label="Name" dense outlined hide-details data-curation-rename @change="(name) => renameCustom(one, name)" />
            <v-select :value="one.category" :items="categoryItems" label="Category" dense outlined hide-details data-curation-custom-category @change="(category) => putCustom({ ...one, category })">
              <template #item="{ item }"><v-icon small class="mr-2">{{ item.icon }}</v-icon>{{ item.text }}</template>
              <template #selection="{ item }"><v-icon small class="mr-2">{{ item.icon }}</v-icon>{{ item.text }}</template>
            </v-select>
            <icon-picker :value="one.icon" :fallback="DEFAULT_PAGE_ICON" class="curation__custom-icon" data-curation-custom-icon-pick @change="(icon) => putCustom({ ...one, icon })" />
          </div>
        </div>
      </section>
    </div>
  </div>
</template>

<script>
import Config from 'electron-store'

import UiProse from '../help/UiProse.vue'
import IconPicker from '../page/IconPicker.vue'
import countFormat from '../../mixins/count-format'
import { PAGES, SECTIONS } from '../../utilities/navigation'
import { CUSTOM_VERSION, DEFAULT_CATEGORY_ICON, DEFAULT_PAGE_ICON, SECTION_PAGES, categoryChoicesOf, choicesIn, customCategoriesOf, customRecordIn, newCategoryId, pageOfRoute, pagesInCategory, sectionsOf } from '../../utilities/sections'
import TurnReviewDialog from './TurnReviewDialog.vue'

// The pages of the navigation that the registry knows, by their sidebar category in the rail's order, then the custom categories (`groups`), then the app's own pages (Empires, Settings, About), which have none.
const CATEGORIES = SECTIONS.map(({ id, title, icon }) => ({ id, title, icon }))
const APP = { id: 'app', title: 'App', icon: 'mdi-application-outline' }
const LISTED = PAGES.filter((one) => !one.hidden && !one.planned && pageOfRoute(one.route)).map((one) => ({ name: pageOfRoute(one.route), title: one.title, route: one.route, category: one.section || 'app' }))

const plural = (number, one, many) => (number === 1 ? one : many)

const untouched = (choices) => !choices.order && !choices.hidden.length && !choices.startsFolded.length

// The undo as the file holds it, made whole: `{ at, pages: { <registry page>: choices }, custom: [custom page], categories: [custom category] }`, each page's choices and each custom page read as the store reads them (a key or a page they no longer know is dropped), a page under the custom categories that stood when it was kept. Anything else, or an undo left with nothing to put back, is null.
const backupIn = (stored) => {
  if (!stored || typeof stored !== 'object' || !Number.isFinite(stored.at) || !stored.pages || typeof stored.pages !== 'object' || Array.isArray(stored.pages)) return null

  const pages = Object.fromEntries(Object.keys(stored.pages).filter((name) => Object.prototype.hasOwnProperty.call(SECTION_PAGES, name)).map((name) => [name, choicesIn({ pages: stored.pages }, name)]).filter(([, choices]) => !untouched(choices)))
  const record = customRecordIn({ version: CUSTOM_VERSION, categories: Array.isArray(stored.categories) ? stored.categories : [], pages: Array.isArray(stored.custom) ? stored.custom : [] })

  return Object.keys(pages).length || record.pages.length ? { at: stored.at, pages, custom: record.pages, categories: record.categories } : null
}

// The Settings panel of every page's section choices: each page by its category with the controls of its Sections drawer (components/page/SectionsDrawer.vue), reading and writing the same store (store/sections.js), so a choice made here or in the drawer shows in both at once. The custom categories come first, each with its name, icon and delete (refused while a page is in it); the custom pages (pages/custom.vue) follow the built-in pages of their category, each with its icon, name, category, open and delete. A reset of a page or of every page, and the deletion of a custom page, keep one undo, what they replaced, in a file of its own beside the settings, as the preferences import does; a later reset or deletion replaces it.
export default {
  name: 'SectionsSettings',
  components: { IconPicker, TurnReviewDialog, UiProse },
  mixins: [countFormat],
  data: () => ({ DEFAULT_CATEGORY_ICON, DEFAULT_PAGE_ICON, expanded: [], undo: null, newCategory: { name: '', icon: null } }),
  computed: {
    record () { return this.$store.state.sections.record },
    customRecord () { return this.$store.state.sections.custom },
    customPages () { return this.customRecord.pages },
    categoryItems () { return categoryChoicesOf(this.customRecord) },
    // Each custom category with how many custom pages are in it.
    categoryRows () { return this.customRecord.categories.map((one) => ({ ...one, pages: pagesInCategory(this.customRecord, one.id).length })) },
    groups () {
      const custom = customCategoriesOf(this.customRecord).map(({ id, title, icon }) => ({ id, title, icon }))

      return [...CATEGORIES, ...custom, APP].map((category) => ({ ...category, pages: LISTED.filter((one) => one.category === category.id).map((one) => this.entryOf(one)), custom: this.customPages.filter((one) => one.category === category.id) })).filter((group) => group.pages.length || group.custom.length)
    },
    // The registry pages with any choice stored.
    chosenPages () {
      return Object.keys(SECTION_PAGES).filter((name) => !this.untouched(this.$store.getters['sections/choicesOf'](name)))
    },
    allNote () {
      const pages = this.chosenPages.length

      return pages ? `${this.count(pages)} ${plural(pages, 'page has choices of its own', 'pages have choices of their own')}; the rest are drawn as designed.` : 'Every page is drawn as designed.'
    },
    // A reset keeps the choices of pages, a deletion one custom page.
    undoNote () {
      const pages = Object.keys(this.undo.pages).length
      const deleted = this.undo.custom.map((one) => one.name)
      const at = new Date(this.undo.at).toLocaleString()

      return deleted.length ? `The custom page ${deleted.join(', ')}, deleted on ${at}. [[ui:Undo]] puts it back.` : `The choices of ${this.count(pages)} ${plural(pages, 'page', 'pages')}, as they stood before the reset on ${at}. [[ui:Undo]] puts them back.`
    },
  },
  created () {
    this.undoStore = new Config({ name: 'section-reset-undo' })
    this.undo = backupIn(this.undoStore.get('backup'))
  },
  methods: {
    untouched,
    entryOf (one) {
      const choices = this.$store.getters['sections/choicesOf'](one.name)
      const titles = Object.fromEntries(sectionsOf(one.name).map((section) => [section.key, section.title]))
      const rows = this.$store.getters['sections/orderOf'](one.name).map((key) => ({ key, title: titles[key], hidden: choices.hidden.includes(key), startsFolded: choices.startsFolded.includes(key) }))

      return { ...one, rows, hidden: choices.hidden.length, startsFolded: choices.startsFolded.length, ordered: Boolean(choices.order), untouched: this.untouched(choices) }
    },
    countsText (entry) {
      if (!entry.rows.length) return 'No sections'

      const parts = [`${this.count(entry.rows.length)} ${plural(entry.rows.length, 'section', 'sections')}`]

      if (entry.hidden) parts.push(`${this.count(entry.hidden)} hidden`)
      if (entry.startsFolded) parts.push(`${this.count(entry.startsFolded)} start folded`)
      if (entry.ordered) parts.push('order chosen')

      return parts.join(' · ')
    },
    toggleExpanded (name) {
      this.expanded = this.expanded.includes(name) ? this.expanded.filter((one) => one !== name) : [...this.expanded, name]
    },
    openPage (entry) {
      this.$router.push(entry.route, () => {}, () => {})
    },
    openCustom (one) {
      this.$router.push({ path: '/custom', query: { page: one.id } }, () => {}, () => {})
    },
    putCustom (one) {
      this.$store.dispatch('sections/putCustomPage', one)
    },
    renameCustom (one, name) {
      if (String(name || '').trim()) this.putCustom({ ...one, name: String(name).trim() })
    },
    // Deletes a custom page, keeping it whole as the undo, with the custom categories that stand now.
    deleteCustom (one) {
      this.keepUndo({}, [one])
      this.$store.dispatch('sections/removeCustomPage', one.id)
    },
    keepUndo (pages, custom) {
      this.undo = { at: Date.now(), pages, custom, categories: custom.length ? this.customRecord.categories : [] }
      this.undoStore.set('backup', this.undo)
    },
    putCategory (one) {
      this.$store.dispatch('sections/putCustomCategory', { id: one.id, name: one.name, icon: one.icon })
    },
    renameCategory (one, name) {
      if (String(name || '').trim()) this.putCategory({ ...one, name: String(name).trim() })
    },
    // A category no page is in; the store refuses any other.
    deleteCategory (one) {
      this.$store.dispatch('sections/removeCustomCategory', one.id)
    },
    addCategory () {
      const name = this.newCategory.name.trim()

      if (!name) return

      this.putCategory({ id: newCategoryId(this.customRecord), name, icon: this.newCategory.icon })
      this.newCategory = { name: '', icon: null }
    },
    choose (page, change) {
      const choices = this.$store.getters['sections/choicesOf'](page)

      this.$store.dispatch('sections/choose', { page, choices: { order: choices.order, hidden: choices.hidden, startsFolded: choices.startsFolded, ...change } })
    },
    toggle (page, key, list) {
      const keys = this.$store.getters['sections/choicesOf'](page)[list]

      this.choose(page, { [list]: keys.includes(key) ? keys.filter((one) => one !== key) : [...keys, key] })
    },
    move (page, index, step) {
      const order = this.$store.getters['sections/orderOf'](page).slice()
      const [key] = order.splice(index, 1)

      order.splice(index + step, 0, key)
      this.choose(page, { order })
      this.$nextTick(() => {
        const row = `[data-curation-row="${key}"]`
        const target = [`${row} [data-curation-${step < 0 ? 'up' : 'down'}]`, `${row} [data-curation-${step < 0 ? 'down' : 'up'}]`, `${row} [data-curation-shown]`].map((selector) => this.$el.querySelector(selector)).find((button) => button && !button.disabled)

        if (target) target.focus()
      })
    },
    // Keeps the choices of the pages given as the undo, then resets each page as its drawer does.
    reset (pages) {
      const kept = Object.fromEntries(pages.map((name) => [name, choicesIn(this.record, name)]).filter(([, choices]) => !this.untouched(choices)))

      if (Object.keys(kept).length) this.keepUndo(kept, [])

      pages.forEach((name) => this.$store.dispatch('sections/reset', name))
    },
    resetPage (name) {
      this.reset([name])
    },
    // Every page with choices, and every page with a fold made by hand this session.
    resetAll () {
      const folded = Object.keys(this.$store.state.sections.session).map((key) => key.split('.')[0])

      this.reset([...new Set([...this.chosenPages, ...folded])].filter((name) => SECTION_PAGES[name]))
    },
    // Puts back the choices the last reset replaced, page by page, over whatever was chosen since, and a deleted custom page, after the custom pages there are now, with its custom category if that has been deleted since.
    undoReset () {
      Object.entries(this.undo.pages).forEach(([page, choices]) => this.$store.dispatch('sections/choose', { page, choices }))
      this.undo.categories.filter((one) => this.undo.custom.some((page) => page.category === one.id) && !this.customRecord.categories.some((kept) => kept.id === one.id)).forEach((one) => this.$store.dispatch('sections/putCustomCategory', one))
      this.undo.custom.forEach((one) => this.$store.dispatch('sections/putCustomPage', one))
      this.undoStore.delete('backup')
      this.undo = null
    },
  },
}
</script>

<style lang="scss" scoped>
.curation__setting {
  display: flex;
  align-items: center;
  gap: 16px;
  padding: 12px 0;
  border-bottom: 1px solid var(--ae-border);
}

.curation__text {
  flex: 1 1 auto;
  min-width: 0;
}

.curation__groups {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(340px, 1fr));
  gap: 16px;
  padding-top: 12px;
  align-items: start;
}

.curation__category {
  padding: 0 4px 4px;
  font-size: 0.75rem;
  font-weight: 600;
  letter-spacing: 0.06em;
  text-transform: uppercase;
  color: var(--ae-muted);
  border-bottom: 1px solid var(--ae-border);
}

.curation__page + .curation__page {
  border-top: 1px solid var(--ae-border);
}

.curation__page-head {
  display: flex;
  align-items: center;
  gap: 6px;
  padding: 4px 0;
}

.curation__page-name {
  flex: 0 1 auto;
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.curation__counts {
  flex: 1 1 auto;
  min-width: 0;
  overflow: hidden;
  text-align: right;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.curation__rows {
  margin: 0;
  padding: 0 0 4px 28px;
  list-style: none;
}

.curation__row {
  display: flex;
  align-items: center;
  gap: 2px;
}

.curation__row--hidden .curation__name {
  color: var(--ae-muted);
  text-decoration: line-through;
}

.curation__name {
  flex: 1 1 auto;
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.curation__page-foot {
  padding: 0 0 8px 20px;
}

.curation__categories {
  display: grid;
  gap: 8px;
  padding: 12px 0;
  border-bottom: 1px solid var(--ae-border);
}

.curation__category-row {
  display: grid;
  grid-template-columns: minmax(160px, 1fr) minmax(200px, 1fr) 90px 64px;
  align-items: center;
  gap: 8px;
  max-width: 760px;
}

.curation__category-count {
  white-space: nowrap;
}

.curation__custom {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 8px;
  padding: 4px 0 8px 28px;
}

.curation__custom-icon {
  grid-column: 1 / -1;
}
</style>
