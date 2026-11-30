<template>
  <v-dialog :value="value" max-width="460" content-class="custom-page-dialog" data-custom-dialog @input="$emit('input', $event)">
    <v-card>
      <v-card-title class="text-subtitle-1">Add to a custom page</v-card-title>
      <v-card-text class="custom-page-dialog__body">
        <div class="custom-page-dialog__section">{{ sectionTitle }}<span class="text--secondary"> · {{ pageTitle }}</span></div>
        <v-autocomplete v-model="target" :items="targets" label="Custom page" dense outlined hide-details data-custom-target />
        <template v-if="target === NEW">
          <v-text-field v-model="name" label="Name" dense outlined hide-details data-custom-name />
          <v-select v-model="category" :items="categories" label="Category" dense outlined hide-details data-custom-category>
            <template #item="{ item }"><v-icon small class="mr-2">{{ item.icon }}</v-icon>{{ item.text }}</template>
            <template #selection="{ item }"><v-icon small class="mr-2">{{ item.icon }}</v-icon>{{ item.text }}</template>
          </v-select>
          <v-select v-model="layout" :items="LAYOUTS" label="Layout" dense outlined hide-details data-custom-layout />
        </template>
        <v-select v-model="width" :items="WIDTHS" label="Width" dense outlined hide-details data-custom-width />
        <v-checkbox v-if="focusShown" v-model="keepFocus" label="Keep the page's current focus" dense hide-details class="mt-0" data-custom-keep-focus />
        <div v-if="taken" class="text--secondary" role="status">The page holds this section already.</div>
      </v-card-text>
      <v-card-actions>
        <v-spacer />
        <v-btn text data-custom-cancel @click="$emit('input', false)">Cancel</v-btn>
        <v-btn text color="primary" :disabled="!ready" data-custom-add @click="add">Add</v-btn>
      </v-card-actions>
    </v-card>
  </v-dialog>
</template>

<script>
import { SECTIONS } from '../../utilities/navigation'
import { CUSTOM_LAYOUT_CHOICES, CUSTOM_WIDTH_CHOICES, categoryChoicesOf, customEntry, customPageOf, newCustomPageId, pageOfKey, pageTitleOf, sectionOf } from '../../utilities/sections'

const NEW = '__new__'

// Adds a section of the open page to a custom page (store/sections.js), an existing one or a new one named here, at a width, with the page's current focus (its link query) if chosen, and then opens that custom page.
export default {
  props: {
    value: { type: Boolean, default: false },
    section: { type: String, default: null },
  },
  data: () => ({ NEW, WIDTHS: CUSTOM_WIDTH_CHOICES, LAYOUTS: CUSTOM_LAYOUT_CHOICES, target: NEW, name: '', category: SECTIONS[0].id, layout: 'flex', width: 'full', keepFocus: true }),
  computed: {
    record () { return this.$store.state.sections.custom },
    targets () { return [...this.record.pages.map((one) => ({ value: one.id, text: one.name })), { value: NEW, text: 'A new page' }] },
    categories () { return categoryChoicesOf(this.record) },
    sectionTitle () { return this.section && sectionOf(this.section) ? sectionOf(this.section).title : '' },
    pageTitle () { return this.section ? pageTitleOf(pageOfKey(this.section)) : '' },
    // The open page's focus, as its route's query: none for a page with no focus.
    focus () { return { ...this.$route.query } },
    focusShown () { return Object.keys(this.focus).length > 0 },
    taken () { const one = customPageOf(this.record, this.target); return Boolean(one) && one.entries.some((entry) => entry.key === this.section) },
    ready () { return Boolean(this.section) && !this.taken && (this.target !== NEW || Boolean(this.name.trim())) },
  },
  watch: {
    // Each opening starts from the last custom page, or a new one when there is none, named after the open page.
    value (open) {
      if (!open) return

      const last = this.record.pages[this.record.pages.length - 1]

      this.target = last ? last.id : NEW
      this.name = this.pageTitle
      this.width = 'full'
      this.keepFocus = true
    },
  },
  methods: {
    async add () {
      const entry = customEntry(this.section, this.width, this.keepFocus ? this.focus : {})
      const existing = customPageOf(this.record, this.target)
      const page = existing ? { ...existing, entries: [...existing.entries, entry] } : { id: newCustomPageId(this.record), name: this.name.trim(), category: this.category, icon: null, layout: this.layout, entries: [entry] }

      await this.$store.dispatch('sections/putCustomPage', page)
      this.$emit('input', false)
      this.$emit('added', page.id)
      this.$router.push({ path: '/custom', query: { page: page.id } })
    },
  },
}
</script>

<style lang="scss" scoped>
.custom-page-dialog__body {
  display: grid;
  gap: 12px;
}

.custom-page-dialog__section {
  font-weight: 500;
}
</style>
