<template>
  <div class="artwork">
    <div class="controls mb-2">
      <v-select v-model="area" :items="areas" dense outlined hide-details label="Artwork" @change="reset" />
      <v-select v-model="filter" :items="folder.filters" dense outlined hide-details label="Show" @change="first" />
      <v-text-field v-model="search" dense outlined hide-details clearable label="Filename" @input="first" />
      <v-btn outlined small @click="inspect()">{{ icons ? 'Open icons' : 'Open images' }}</v-btn>
    </div>
    <div v-if="folder.usage" class="mb-2">
      <div>Scanned: {{ folder.usage.scanned.join(', ') || 'No saves' }}</div>
      <div v-if="folder.usage.unavailable.length">Unavailable: {{ folder.usage.unavailable.join(', ') }}. Usage may be incomplete.</div>
    </div>
    <div class="columns">
      <div>
        <div class="controls mb-1">
          <span role="status">{{ results.length }} of {{ folder.rows.length }} entries</span>
          <template v-if="pages > 1">
            <v-btn small text :disabled="page === 1" @click="turn(-1)">Previous</v-btn>
            {{ page }} / {{ pages }}
            <v-btn small text :disabled="page === pages" @click="turn(1)">Next</v-btn>
          </template>
        </div>
        <button v-for="row in visible" :key="row.name" class="file" type="button" :aria-pressed="chosen === row" @click="select(row)">
          <span class="name">{{ row.name }}</span><span>{{ row.status || originLabel(row.origin) }}</span>
        </button>
        <div v-if="!results.length">No matching files.</div>
      </div>
      <div v-if="chosen" class="detail">
        <div class="name">{{ destination(workspace.path, `${area}/${chosen.name}`) }}</div>
        <div class="controls my-2">
          <span v-if="preview && icons" class="icon-preview" :style="{ maskImage: `url(${JSON.stringify(preview)})` }" />
          <img v-else-if="preview" :src="preview" alt="">
          <span v-if="message" role="status">{{ message }}</span>
          <div>
            <div>{{ chosen.status }}</div>
            <div v-if="chosen.size != null">{{ chosen.size.toLocaleString() }} bytes</div>
            <div v-if="chosen.date">{{ when(chosen.date) }}</div>
          </div>
        </div>
        <div v-if="icons">Icon backup: {{ chosen.backup.status }} {{ metadata(chosen.backup) }}</div>
        <template v-else>
          <div>First snapshot: {{ comparison(chosen.originalHash, archive.status) }}</div>
          <div>Folder backup: {{ comparison(chosen.backupHash, folder.backup.status) }}</div>
          <div v-if="chosen.duplicate">Identical bytes: {{ duplicates }}</div>
          <div v-for="(user, i) in chosen.users" :key="i">{{ [user.save, user.game, user.race].filter(Boolean).join(' · ') }}</div>
        </template>
        <template v-if="chosen.hash">
          <div class="mt-2">{{ originLabel(chosen.origin) }}<span v-if="chosen.origin && chosen.origin.date"> · {{ when(chosen.origin.date) }}</span></div>
          <div v-for="field in fields" :key="field.key">{{ field.label }}: {{ field.value }}</div>
          <div v-if="!chosen.origin || !chosen.origin.licence">Rights unknown.</div>
          <div v-if="embedded" class="mt-2">PNG record · {{ when(embedded.date) }} · {{ embedded.seed }} · {{ options(embedded.options) }}</div>
          <details class="mt-1"><summary>SHA-256</summary><span class="name">{{ chosen.hash }}</span></details>
        </template>
        <v-btn v-if="icons" small outlined class="mt-2" @click="inspect(chosen.name)">Review icon</v-btn>
      </div>
      <div v-else-if="results.length" class="mt-2">Select a file to inspect its artwork, origin and backup coverage.</div>
    </div>
    <div class="mt-2">Local records do not grant permission to redistribute artwork.</div>
  </div>
</template>

<script>
import { iconUrl } from '../../utilities/atm/icons-svg'
import { imageThumbnail } from '../../utilities/atm/images-codec'
import { destination, metadata, originLabel, readAuditFile, when } from '../../utilities/atm/installation-audit'

const pageSize = 10
const labels = { originalName: 'Original name', artist: 'Artist', author: 'Author', key: 'Design', source: 'Source', licence: 'Licence', modifications: 'Modifications', reason: 'Reason', backup: 'Backup', seed: 'Seed', options: 'Options' }

export default {
  name: 'AuditArtwork',
  props: {
    workspace: { type: Object, required: true },
    groups: { type: Array, required: true },
    archive: { type: Object, required: true },
  },
  data () {
    return { area: this.groups[0].area, filter: 'all', search: '', page: 1, chosen: null, preview: '', embedded: null, message: '', request: 0 }
  },
  computed: {
    areas () { return this.groups.map(({ area }) => area) },
    icons () { return this.area === 'Icons' },
    folder () { return this.groups.find(({ area }) => area === this.area) },
    results () {
      const query = this.search?.trim().toLowerCase()
      if (!query && this.filter === 'all') return this.folder.rows
      return this.folder.rows.filter((row) => (this.filter === 'all' || row[this.filter]) && (!query || row.name.toLowerCase().includes(query)))
    },
    pages () { return Math.ceil(this.results.length / pageSize) },
    visible () { return this.results.slice((this.page - 1) * pageSize, this.page * pageSize) },
    duplicates () { return this.folder.rows.filter((row) => row !== this.chosen && row.hash === this.chosen.hash).map((row) => row.name).join(', ') },
    fields () {
      const origin = this.chosen.origin
      if (!origin) return []
      return Object.entries(labels).filter(([key]) => origin[key]).map(([key, label]) => ({ key, label, value: key === 'options' ? this.options(origin[key]) : origin[key] }))
    },
  },
  beforeDestroy () { this.clear() },
  methods: {
    destination,
    metadata,
    when,
    originLabel,
    options (values) { return Object.entries(values).map(([name, value]) => `${name}: ${value}`).join(', ') },
    comparison (hash, status) {
      if (status !== 'valid') return status
      if (!hash) return 'Not captured'
      return this.chosen.hash ? this.chosen.hash === hash ? 'Identical' : 'Different' : 'Captured'
    },
    inspect (name) {
      const filter = this.filter === 'removed' || (!this.icons && this.filter === 'unavailable') ? 'all' : this.filter
      this.$emit('inspect', { tool: this.icons ? 'icons' : 'images', area: this.area, filter: name ? { name } : filter })
    },
    first () {
      this.clear()
      this.page = 1
    },
    turn (direction) {
      this.clear()
      this.page += direction
    },
    reset () {
      this.first()
      this.filter = 'all'
      this.search = ''
    },
    clear () {
      this.request++
      if (this.preview.startsWith('blob:')) URL.revokeObjectURL(this.preview)
      this.preview = this.message = ''
      this.chosen = this.embedded = null
    },
    async select (row) {
      this.clear()
      this.chosen = row
      if (!row.hash) return
      const request = this.request
      this.message = 'Reading artwork…'
      try {
        const bytes = await readAuditFile(this.workspace, this.area, row.name, row.hash)
        if (this.request !== request) return
        this.message = ''
        if (this.icons) {
          this.preview = iconUrl(bytes)
        } else {
          const image = await imageThumbnail(bytes)
          if (this.request !== request) return
          this.preview = URL.createObjectURL(image)
          if (this.area === 'Medals' && /\.png$/i.test(row.name)) {
            const { readRibbonOrigin } = await import('../../utilities/atm/ribbons')
            const embedded = await readRibbonOrigin(bytes)
            if (this.request === request) this.embedded = embedded
          }
        }
      } catch (error) {
        if (this.request === request) this.message = error.message
      }
    },
  },
}
</script>

<style scoped>
.controls { display: flex; align-items: center; flex-wrap: wrap; gap: 8px; }
.controls .v-input { min-width: 0; flex: 1 1 14em; }
.columns { display: grid; grid-template-columns: repeat(auto-fit, minmax(min(100%, 24em), 1fr)); gap: 16px; }
.file { display: flex; flex-wrap: wrap; align-items: baseline; justify-content: space-between; gap: 4px 12px; width: 100%; padding: 4px 8px; text-align: left; color: inherit; border-bottom: 1px solid var(--v-divider-base, rgba(128, 128, 128, .35)); }
.file:hover, .file[aria-pressed=true] { background: rgba(128, 128, 128, .12); }
.file[aria-pressed=true] { box-shadow: inset 3px 0 currentColor; }
.file:focus-visible, summary:focus-visible { outline: 2px dashed currentColor; outline-offset: -2px; }
.name { font-family: monospace; }
.detail { min-width: 0; }
img { max-width: min(100%, 176px); max-height: 96px; }
.icon-preview { width: 40px; height: 40px; mask: center / contain no-repeat; background: currentColor; }
summary { cursor: pointer; }
</style>
