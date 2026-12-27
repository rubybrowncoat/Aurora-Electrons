<template>
  <div class="portable body-2 mb-4" data-portable>
    <div class="portable-line mb-3">
      <strong>Complete theme</strong>
      <span class="caption">.aurora-theme.json · Text only, up to 2 MiB</span>
      <v-spacer />
      <input ref="file" hidden type="file" accept=".json,application/json" data-portable-file @change="load">
      <v-btn outlined small :disabled="locked" @click="$refs.file.click()">Open theme file</v-btn>
      <v-btn small text :disabled="locked" @click="$emit('close')">Close</v-btn>
    </div>
    <template v-if="!review">
      <div class="portable-grid mb-2">
        <v-text-field v-model="name" label="Theme name" maxlength="60" dense hide-details outlined :disabled="locked" data-portable-name />
        <v-text-field v-model="author" label="Author" maxlength="80" dense hide-details outlined :disabled="locked" />
        <v-text-field v-model="version" label="Theme version" maxlength="40" dense hide-details outlined :disabled="locked" />
        <v-text-field v-model="description" label="Description" maxlength="280" dense hide-details outlined :disabled="locked" />
        <v-text-field v-model="attribution" label="Attribution" maxlength="1024" dense hide-details outlined :disabled="locked" />
        <v-textarea v-model="references" label="References (one HTTPS link per line)" rows="1" auto-grow dense hide-details outlined :disabled="locked" />
      </div>
      <div class="portable-grid mb-3">
        <v-select v-for="section in sections" :key="section.id" v-model="sources[section.id]" :label="section.label" :items="options(section.id)" dense hide-details outlined :disabled="locked" :data-portable-source="section.id" />
      </div>
      <div class="portable-line">
        <v-btn color="primary" depressed small :disabled="locked || !name.trim()" data-portable-review @click="run(prepare)">Review export</v-btn>
        <span>Includes the current Electrons appearance and AuroraConfig.xml.</span>
      </div>
      <template v-if="savedSections.length">
        <v-divider class="my-3" />
        <div class="portable-line">
          <span>Open a saved section for review in its tool:</span>
          <v-btn v-for="section in savedSections" :key="section.id" small outlined :disabled="locked" :data-portable-restore="section.id" @click="run(() => restore(section.id))">{{ section.label }}</v-btn>
          <v-btn v-if="extras.medals && extras.ribbons" small outlined :disabled="locked" data-portable-restore="both" @click="run(() => restore('both'))">Medals and ribbons</v-btn>
        </div>
      </template>
    </template>
    <template v-else>
      <div ref="summary" tabindex="-1" class="mb-3">
        <div class="portable-line">
          <strong>{{ review.document.name }}</strong>
          <span v-if="review.extras.version">Version {{ review.extras.version }}</span>
          <span v-if="review.document.author">Author: {{ review.document.author }}</span>
        </div>
        <div v-if="review.document.description">{{ review.document.description }}</div>
        <div v-if="review.extras.attribution">Attribution: {{ review.extras.attribution }}</div>
        <div v-for="(link, index) in review.extras.references" :key="index">{{ link }}</div>
        <div v-if="reference">Source: {{ reference }}</div>
        <div class="portable-line mt-2">
          <span v-for="pair in samples" :key="pair.label" class="portable-sample">
            <span aria-hidden="true" class="portable-colours"><span :style="{backgroundColor: pair.background}" /><span :style="{backgroundColor: pair.ink}" /></span>
            {{ pair.label }} · {{ pair.detail }}
          </span>
        </div>
        <div class="mt-2">{{ included }}</div>
        <div v-if="missing.length" class="mt-1">Artwork needed separately: {{ missing.join(', ') }}</div>
      </div>
      <div v-if="!download" class="mb-2">A new library entry leaves both active themes and working files unchanged. Open saved sections separately to review them in their tools.</div>
      <div class="portable-line">
        <v-btn small text :disabled="locked" @click="back">Back</v-btn>
        <v-btn v-if="download" color="primary" depressed small :disabled="locked" data-portable-download @click="saveFile">Download theme</v-btn>
        <template v-else>
          <v-text-field v-model="name" class="portable-name" label="Library name" dense outlined hide-details="auto" maxlength="60" :error-messages="nameError" :disabled="locked" data-portable-name />
          <v-btn color="primary" depressed small :disabled="locked || !!nameError" data-portable-import @click="run(add)">Add to library</v-btn>
        </template>
      </div>
    </template>
    <div v-if="pending" role="status" class="mt-2">Reading theme sections…</div>
    <v-alert v-if="error" class="mt-2 mb-0" type="error" text dense data-portable-error>{{ error }}</v-alert>
  </div>
</template>

<script>
import { availableThemeName, exportPortableTheme, readLibrary, readPortableTheme, saveTheme } from '../../utilities/atm/library'
import { externalArtwork, PORTABLE_BYTES, workingSections } from '../../utilities/atm/portable'
import { downloadText } from '../../utilities/download'

const sections = Object.freeze([
  { id: 'events', label: 'Event colours' },
  { id: 'medals', label: 'Medal definitions' },
  { id: 'ribbons', label: 'Ribbon designs' },
])

export default {
  name: 'PortableTheme',
  props: {
    config: { type: Object, required: true },
    document: { type: Object, required: true },
    theme: { type: Object, required: true },
    xml: { type: String, required: true },
    extras: { type: Object, default: () => ({}) },
    busy: Boolean,
    beforeImport: { type: Function, required: true },
    tool: { type: Function, required: true },
  },
  data () {
    return {
      sections,
      name: this.document.name,
      description: this.document.description || '',
      author: this.document.author || '',
      version: this.extras.version || '',
      attribution: this.extras.attribution || '',
      references: (this.extras.references || []).join('\n'),
      sources: Object.fromEntries(sections.map(({ id }) => [id, this.extras[id] ? 'saved' : 'omit'])),
      review: null,
      library: [],
      download: '',
      pending: false,
      error: '',
    }
  },
  computed: {
    locked () { return this.pending || this.busy },
    savedSections () { return sections.filter(({ id }) => this.extras[id]) },
    reference () {
      const { title, source } = this.review.document.provenance?.reference || {}
      return [title, source?.name, source?.author, source?.repository, source?.revision, source?.revisionDate, source?.license].filter(Boolean).join(' · ')
    },
    samples () {
      const { document, theme } = this.review
      return [
        { label: 'Electrons', detail: document.mode, ink: document.roles.inks.body, background: document.roles.surfaces.background },
        { label: 'AuroraConfig.xml', detail: theme.font, ink: theme.colors.StandardTextColour, background: theme.colors.Background },
      ]
    },
    included () {
      const { extras } = this.review
      return sections.filter(({ id }) => extras[id]).map(({ id, label }) => `${label}: ${id === 'ribbons' ? extras[id].length : extras[id].trimEnd().split(/\r\n?|\n/).length}`).join(' · ') || 'No optional sections.'
    },
    missing () { return externalArtwork(this.review.extras) },
    nameError () {
      try {
        availableThemeName(this.name, this.library)
        return ''
      } catch (error) {
        return error.message
      }
    },
  },
  beforeDestroy () { this.closed = true },
  methods: {
    options (id) {
      const items = [{ text: 'Omit', value: 'omit' }]
      if (this.extras[id]) items.push({ text: 'Saved theme', value: 'saved' })
      items.push({ text: 'Working tool', value: 'working' })
      return items
    },
    async run (action) {
      if (this.locked) return
      this.error = ''
      this.pending = true
      try {
        await action()
        if (!this.closed && this.review) this.$nextTick(() => this.$refs.summary?.focus())
      } catch (error) {
        if (!this.closed) this.error = error.message
      } finally {
        if (!this.closed) this.pending = false
      }
    },
    back () {
      if (!this.download) this.name = this.exportName
      this.review = null
      this.download = this.error = ''
    },
    load ({ target }) {
      const [file] = target.files
      target.value = ''
      if (!file) return
      this.run(async () => {
        if (this.review) this.back()
        if (!/\.aurora-theme\.json$/i.test(file.name) || file.size > PORTABLE_BYTES) throw new Error('Choose a .aurora-theme.json file of up to 2 MiB.')
        const bytes = await file.arrayBuffer()
        if (this.closed) return
        const review = readPortableTheme(new TextDecoder('utf-8', { fatal: true }).decode(bytes))
        this.library = readLibrary(this.config)
        this.exportName = this.name
        this.name = review.document.name
        this.review = review
      })
    },
    async prepare () {
      const { document: original, xml, theme, extras: saved } = this
      const current = () => !this.closed && this.document === original && this.theme === theme && this.xml === xml && this.extras === saved
      const document = { ...original, name: this.name.trim() }
      const extras = {}
      for (const key of ['description', 'author']) {
        if (this[key].trim()) document[key] = this[key]
        else delete document[key]
      }
      for (const key of ['version', 'attribution']) {
        if (this[key].trim()) extras[key] = this[key]
      }
      if (this.references.trim()) extras.references = this.references.split('\n').map((line) => line.trim()).filter(Boolean)
      for (const { id } of this.savedSections) {
        if (this.sources[id] === 'saved') extras[id] = this.extras[id]
      }
      const working = await workingSections(this.sources, this.tool, current)
      if (!working || !current()) throw new Error('The theme changed. Review the export again.')
      Object.assign(extras, working)
      const { fields, text } = exportPortableTheme({ document, extras, theme, xml })
      this.review = fields
      this.download = text
    },
    saveFile () {
      downloadText(this.download, `Theme-${this.review.document.name.replace(/[<>:"/\\|?*]/g, '-')}.aurora-theme.json`)
    },
    async add () {
      const name = availableThemeName(this.name, readLibrary(this.config))
      const review = this.review
      if (!await this.beforeImport() || this.closed) return
      this.$emit('imported', saveTheme(this.config, { ...review, name }))
    },
    async restore (id) {
      const events = id === 'events'
      const target = events ? 'events' : 'medals'
      const saved = this.extras
      const editor = await this.tool(target, true)
      if (this.closed || saved !== this.extras) return
      const accepted = events ? await editor.importPortableEvents(saved.events) : await editor.importPortableMedals(id === 'both' ? { medals: saved.medals, ribbons: saved.ribbons } : { [id]: saved[id] })
      if (accepted && !this.closed && saved === this.extras) this.$emit('activate', target)
    },
  },
}
</script>

<style scoped>
.portable { overflow-wrap: anywhere; }
.portable-line, .portable-sample { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; }
.portable-grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(min(100%, 17rem), 1fr)); gap: 8px; }
.portable-grid > *, .portable-name { min-width: 0; }
.portable-name { max-width: 28rem; flex: 1 1 16rem; }
.portable-colours { display: inline-flex; border: 1px solid currentColor; }
.portable-colours span { width: 1rem; height: 1rem; }
</style>
