<template>
  <v-dialog v-model="open" max-width="640" aria-labelledby="turn-preview-title">
    <template #activator="{ on, attrs }">
      <v-btn outlined v-bind="attrs" data-turn-preview v-on="on">Preview turn review</v-btn>
    </template>
    <v-card v-if="open" data-turn-layout>
      <v-card-title id="turn-preview-title" class="text-subtitle-1">Turn review layout</v-card-title>
      <v-card-text class="pb-2">
        <v-text-field v-model="name" label="Name" dense outlined hide-details data-turn-name />
        <div class="mt-2" role="status">
          <span v-if="!pageName">Enter a name for the custom page.</span>
          <span v-else-if="pageName !== name.trim()">Name in use. The new page will be called <strong>{{ pageName }}</strong>.</span>
          <ui-prose v-else text="Adds an editable page to [[ui:Command]] for all empires." />
        </div>
        <div class="turn-tiles text--primary">
          <span v-for="tile in strip.tiles" :key="tile.key">{{ tile.title }}</span>
        </div>
        <div v-for="entry in sections" :key="entry.key" class="turn-section">
          <span class="text--primary">{{ entry.title }}</span>
          <span class="caption">{{ sourceTitle(entry.key) }}</span>
        </div>
        <div class="mt-2"><ui-prose text="On the custom page, the tile labels open the full tools. Use [[ui:Edit the page]] to change the layout." /></div>
        <div v-if="!hasRace" class="mt-2">Select an empire to open the page after creation.</div>
      </v-card-text>
      <v-card-actions>
        <v-spacer />
        <v-btn text data-turn-cancel @click="open = false">Cancel</v-btn>
        <v-btn text color="primary" :disabled="!pageName" data-turn-create @click="create">{{ hasRace ? 'Create and open' : 'Create page' }}</v-btn>
      </v-card-actions>
    </v-card>
  </v-dialog>
</template>

<script>
import UiProse from '../help/UiProse.vue'
import { customEntry, freeCustomPageName, newCustomPageId, pageOfKey, pageTitleOf } from '../../utilities/sections'
import { tileOf } from '../../utilities/tile-registry'

// Only layout metadata belongs in the preview. The custom page hosts the live tiles and tables on opening.
export default {
  components: { UiProse },
  data: () => ({ open: false, name: '' }),
  computed: {
    record () { return this.$store.state.sections.custom },
    hasRace () { return Boolean(this.$store.getters.RaceID) },
    pageName () { return freeCustomPageName(this.record, this.name.trim()) },
    strip () {
      const tiles = ['production.jobs', 'production.slipways-idle', 'mineral-outlook.running-down', 'information.civilian-freight'].map((key) => ({ key, title: tileOf(key).label }))

      return { kind: 'tiles', id: 'tiles-turn', width: 'full', tiles }
    },
    sections () { return ['information.work-orders', 'production.work-in-progress', 'mineral-outlook.runway', 'production.idle-capacity'].map((key) => customEntry(key)) },
  },
  watch: {
    open (value) {
      if (value) this.name = freeCustomPageName(this.record, 'Turn review')
    },
  },
  methods: {
    sourceTitle (key) { return pageTitleOf(pageOfKey(key)) },
    async create () {
      const page = { id: newCustomPageId(this.record), name: this.pageName, category: 'command', icon: null, layout: 'flex', entries: [this.strip, ...this.sections] }

      await this.$store.dispatch('sections/putCustomPage', page)
      this.open = false
      if (this.hasRace) this.$emit('created', page)
    },
  },
}
</script>

<style lang="scss" scoped>
.turn-tiles {
  display: grid;
  grid-template-columns: repeat(4, auto);
  gap: 12px;
  padding: 16px 0 12px;
  font-weight: 500;
}

.turn-section {
  display: flex;
  flex-wrap: wrap;
  justify-content: space-between;
  column-gap: 12px;
  padding: 6px 0;
  border-top: 1px solid var(--ae-border);
}

@media (max-width: 560px) {
  .turn-tiles { grid-template-columns: repeat(2, 1fr); }
}
</style>
