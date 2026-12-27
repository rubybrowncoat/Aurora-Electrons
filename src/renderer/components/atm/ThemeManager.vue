<template>
  <div class="theme-manager" data-theme-editor>
    <div class="theme-line">
      <div class="theme-targets">
        <div><strong>Electrons:</strong> {{ applied }}</div>
        <div><strong>Aurora:</strong> {{ auroraName }}</div>
      </div>
      <div v-if="workspace" class="theme-folder caption" data-atm-folder>{{ workspace.path }}</div>
      <div v-else-if="!desktop" class="caption">The desktop app can also edit Aurora’s installed files.</div>
      <v-btn v-if="desktop" outlined small :loading="connecting" :disabled="busy || !!progress || !savePath" data-atm-connect @click="run(toggleFolder)">{{ workspace ? 'Disconnect' : 'Edit Aurora folder' }}</v-btn>
    </div>
    <div v-if="connecting" role="status" class="caption">Checking the original pictures and backups…</div>
    <div v-else-if="progress && tab !== 3" role="status" class="caption">{{ progress }}</div>
    <v-alert v-if="problem" type="error" text dense class="mt-2 mb-0" data-atm-error>{{ problem }}</v-alert>
    <div v-if="notice" class="body-2 mt-2" role="status">{{ notice }}</div>
    <v-tabs v-model="tab" show-arrows class="mt-2 mb-3" data-atm-tabs>
      <v-tab>Theme</v-tab>
      <v-tab v-for="entry in tools" :key="entry.id">{{ entry.title }}</v-tab>
    </v-tabs>
    <div v-show="tab === 0">
      <div class="theme-line mb-2">
        <v-autocomplete v-model="picked" :items="choices" label="Theme to edit" class="theme-picker" dense outlined hide-details :disabled="busy" data-theme-picker @change="choose" />
        <v-btn small outlined :disabled="busy" data-theme-new @click="run(create)">New</v-btn>
        <v-btn small outlined :disabled="busy" data-theme-duplicate @click="run(duplicate)">Duplicate</v-btn>
        <v-btn small depressed color="primary" :disabled="busy || !dirty" data-theme-save @click="run(save)">{{ editable ? 'Save' : 'Save as' }}</v-btn>
        <v-btn small text :disabled="busy || !dirty" data-theme-reset @click="run(reset)">Reset</v-btn>
        <v-btn small text color="error" :disabled="busy || !editable" data-theme-delete @click="run(remove)">Remove</v-btn>
      </div>
      <div class="theme-line mb-2">
        <input ref="xml" type="file" hidden accept=".xml,application/xml,text/xml" data-theme-xml @change="loadXML">
        <v-btn small outlined :disabled="busy" @click="$refs.xml.click()">Load XML</v-btn>
        <v-btn small outlined :disabled="busy" data-theme-export @click="run(exportXML)">Export AuroraConfig.xml</v-btn>
        <v-btn v-if="workspace && missing" small outlined :disabled="busy || outside" data-theme-initialize @click="run(initialize)">Create AuroraConfig.xml</v-btn>
        <v-btn v-if="workspace && (!missing || outside)" small outlined :disabled="busy" data-theme-reload @click="run(loadInstalled)">Load from Aurora</v-btn>
        <v-btn v-if="workspace" small text :disabled="busy" data-theme-preset @click="run(savePreset)">Save XML preset</v-btn>
        <v-spacer />
        <span class="caption">{{ dirty ? 'Unsaved changes' : source.note }}</span>
      </div>
      <v-alert v-if="outside" type="warning" text dense class="my-2">AuroraConfig.xml changed outside the editor. Save or export any edits, then load the file again before applying a theme to Aurora.</v-alert>
      <div class="theme-line theme-actions mb-3">
        <v-btn small text :disabled="busy" data-copy-aurora @click="run(copyColours)">Copy Aurora colours to Electrons</v-btn>
        <v-spacer />
        <v-btn v-if="workspace" small outlined :disabled="busy || outside" data-apply-aurora @click="run(applyAurora)">Apply to Aurora</v-btn>
        <v-btn v-if="!review" small outlined :disabled="busy" data-preview-electrons @click="run(preview)">Preview in Electrons</v-btn>
        <template v-else>
          <v-btn small text data-cancel-electrons @click="endReview">Cancel preview</v-btn>
          <v-btn small depressed color="primary" :disabled="busy || blocked" data-apply-electrons @click="run(applyElectrons)">Apply to Electrons</v-btn>
        </template>
      </div>
      <template v-if="review">
        <v-checkbox v-if="review.report.findings.length && !review.report.blocking.length" v-model="acknowledged" dense hide-details class="mt-0 mb-2" :label="acknowledgement" data-theme-acknowledge />
        <appearance-file :entry="review" :kept="false" @use-font="useFont" />
      </template>
      <theme-editor :theme="theme" :workspace="workspace" :active="tab === 0" :disabled="busy" @theme="paint" @activate="tab = 0">
        <template #electrons><electrons-colours :document="document" :disabled="busy" @change="paintElectrons" /></template>
      </theme-editor>
    </div>
    <div :key="revision">
      <template v-for="(entry, index) in tools">
        <component :is="entry.component" v-if="visited[entry.id] || index + 1 === tab || (workspace && entry.id === 'images')" v-show="index + 1 === tab" :key="entry.id" ref="editors" :workspace="workspace" :theme="theme" :active="index + 1 === tab" @progress="progress = $event" />
      </template>
    </div>
    <v-dialog :value="Boolean(question)" max-width="470" @input="answer(null)">
      <v-card v-if="question">
        <v-card-title>{{ question.heading }}</v-card-title>
        <v-card-text>
          <v-text-field v-if="question.naming" v-model="newName" autofocus dense outlined hide-details maxlength="60" label="Theme name" data-theme-name @keydown.enter.prevent="newName.trim() && answer('yes')" />
          <template v-else>{{ question.message }}</template>
        </v-card-text>
        <v-card-actions>
          <v-spacer />
          <v-btn small text data-theme-cancel @click="answer(null)">Cancel</v-btn>
          <v-btn v-if="question.discard" small text data-theme-discard @click="answer('discard')">Discard</v-btn>
          <v-btn small text :color="question.destructive ? 'error' : 'primary'" :disabled="question.naming && !newName.trim()" data-theme-confirm @click="answer('yes')">{{ question.action }}</v-btn>
        </v-card-actions>
      </v-card>
    </v-dialog>
  </div>
</template>

<script>
import AppearanceFile from '../settings/AppearanceFile.vue'
import { activeAppearance, appliedPresetId, applyPreset, exportAppearanceFile, importedAppearances, listAppearances, resolveAppearance, reviewAppearance } from '../../utilities/appearance'
import { ACKNOWLEDGEMENT_WORDS } from '../../utilities/appearance-contrast'
import { previewFont } from '../../utilities/appearance-font'
import { CONFIG_NAME, MAX_CONFIG_BYTES } from '../../utilities/aurora-palette'
import { configBytes, defaultTheme, equalTheme, parseConfig, serializeConfig } from '../../utilities/atm/config'
import { appearanceFromTheme, copyAuroraColours, readLibrary, removeTheme, saveTheme, themeFromAppearance } from '../../utilities/atm/library'
import { ThemeFiles } from '../../utilities/atm/theme-files'
import { desktopThemes, openWorkspace } from '../../utilities/atm/workspace'
import { downloadText } from '../../utilities/download'
import ElectronsColours from './ElectronsColours.vue'
import ThemeEditor from './ThemeEditor.vue'

const tools = Object.freeze([
  { id: 'events', title: 'Event colours', component: () => import('./EventColours.vue') },
  { id: 'icons', title: 'Toolbar icons', component: () => import('./ToolbarIcons.vue') },
  { id: 'images', title: 'Images', component: () => import('./GameImages.vue') },
  { id: 'medals', title: 'Medals', component: () => import('./Medals.vue') },
])
const nativeId = (name) => `preset:${name}`
const shortName = (name) => name.replace(/\.xml$/i, '')
const xmlTemplate = (xml) => xml ? parseConfig(configBytes(xml)) : null

export default {
  name: 'ThemeManager',
  components: { AppearanceFile, ElectronsColours, ThemeEditor },
  props: {
    config: { type: Object, required: true },
    initial: { type: Object, required: true },
    sourceXml: { type: String, default: null },
  },
  data () {
    return {
      tools,
      tab: 0,
      visited: {},
      desktop: desktopThemes,
      workspace: null,
      revision: 0,
      library: [],
      presets: [],
      source: null,
      picked: null,
      theme: null,
      document: null,
      outside: false,
      missing: false,
      installed: '',
      connecting: false,
      progress: '',
      busy: false,
      notice: '',
      problem: '',
      question: null,
      newName: '',
      review: null,
      acknowledged: false,
    }
  },
  computed: {
    savePath () { return this.$store.state.savePath },
    applied () { return resolveAppearance(appliedPresetId()).name },
    auroraName () { return this.outside ? 'File changed' : this.workspace ? this.installed : 'Not connected' },
    choices () {
      const builtIn = listAppearances().map(({ id, name }) => ({ value: id, text: `${name} · Default` }))
      const choices = [...builtIn, { value: 'native', text: 'Aurora defaults' }]
      if (importedAppearances().custom) choices.push({ value: 'custom', text: `${resolveAppearance('custom').name} · Electrons file` })
      for (const { id, name } of this.library) choices.push({ value: id, text: name })
      if (this.workspace) {
        if (!this.missing) choices.push({ value: 'active', text: CONFIG_NAME })
        for (const name of this.presets) choices.push({ value: nativeId(name), text: `${shortName(name)} · XML preset` })
      }
      if (!choices.some(({ value }) => value === this.source.id)) choices.push({ value: this.source.id, text: this.source.name })
      return choices
    },
    editable () { return Boolean(this.source.saved || (this.source.preset && this.workspace)) },
    editedRoles () { return this.document !== this.source.document && JSON.stringify(this.document.roles) !== JSON.stringify(this.source.document.roles) },
    dirty () { return !equalTheme(this.theme, this.source.theme) || this.editedRoles },
    blocked () { return this.review.report.blocking.length > 0 || (this.review.report.findings.length > 0 && !this.acknowledged) },
    acknowledgement () {
      const count = this.review.report.findings.length
      return `${ACKNOWLEDGEMENT_WORDS.before} ${count} ${count === 1 ? ACKNOWLEDGEMENT_WORDS.one : ACKNOWLEDGEMENT_WORDS.many}`
    },
  },
  watch: {
    tab (index) {
      if (index) this.$set(this.visited, tools[index - 1].id, true)
    },
    savePath () {
      if (this.workspace) this.detach()
    },
  },
  created () {
    this.fromAppearance(this.initial.id)
    try {
      this.library = readLibrary(this.config)
      if (this.sourceXml) this.fromXML(CONFIG_NAME, xmlTemplate(this.sourceXml))
    } catch (error) {
      this.problem = error.message
    }
  },
  mounted () {
    window.addEventListener('beforeunload', this.unload)
    this.$el.closest('[data-section]')?.scrollIntoView({ block: 'start' })
  },
  beforeDestroy () {
    window.removeEventListener('beforeunload', this.unload)
    this.answer(null)
    this.endReview()
    clearTimeout(this.timer)
    if (this.workspace) this.workspace.close().catch((error) => console.warn(error.message))
  },
  methods: {
    unload (event) {
      if (this.dirty || this.busy) {
        event.preventDefault()
        event.returnValue = ''
      }
    },
    async run (operation) {
      if (this.busy) return false
      this.busy = true
      this.notice = this.problem = ''
      try {
        return await operation()
      } catch (error) {
        this.problem = error.message
        return false
      } finally {
        this.busy = false
      }
    },
    ask (question) {
      this.newName = ''
      this.question = question
      return new Promise((resolve) => { this.resolve = resolve })
    },
    answer (choice) {
      this.question = null
      this.resolve?.(choice)
      this.resolve = null
    },
    async keepChanges () {
      if (!this.dirty) return true
      this.tab = 0
      const answer = await this.ask({ heading: 'Keep theme changes?', message: this.source.name, action: this.editable ? 'Save' : 'Save as', discard: true })
      return answer === 'yes' ? this.save() : answer === 'discard'
    },
    async leaveTools () {
      for (const editor of this.$refs.editors || []) {
        if (editor.canLeave && !await editor.canLeave()) return false
      }
      return true
    },
    canLeave () {
      return this.run(async () => {
        if (!await this.leaveTools() || !await this.keepChanges()) return false
        if (this.workspace) {
          await this.workspace.close()
          this.detach()
        }
        return true
      })
    },
    load (source) {
      this.endReview()
      this.source = Object.freeze(source)
      this.picked = source.id
      this.theme = source.theme
      this.document = source.document
    },
    fromAppearance (id) {
      const document = exportAppearanceFile(id)
      this.load({ id, name: document.name, document, theme: themeFromAppearance(document), builtIn: listAppearances().some((appearance) => appearance.id === id), note: 'Save a copy to keep edits.' })
    },
    fromXML (name, parsed, id = 'import') {
      if (parsed.blank) throw new Error('The theme file is empty.')
      const theme = parsed.theme
      const document = { ...appearanceFromTheme(theme), name: shortName(name).slice(0, 60) }
      this.load({ id, name, theme, document, template: parsed, preset: id.startsWith('preset:') ? parsed : null, note: 'Aurora XML' })
    },
    fromLibrary (saved) {
      this.load({ ...saved, saved, template: xmlTemplate(saved.xml), note: 'Saved theme' })
    },
    async choose (id) {
      if (id === this.source.id) return
      await this.run(async () => {
        if (!await this.keepChanges()) return
        if (id === 'active') return this.readInstalled(true)
        if (id.startsWith('preset:')) {
          const preset = await this.files.preset(id.slice(7))
          this.fromXML(preset.name, preset, id)
        } else if (id.startsWith('saved:')) {
          this.fromLibrary(this.library.find((entry) => entry.id === id))
        } else if (id === 'native') {
          const theme = defaultTheme()
          this.load({ id, name: 'Aurora defaults', theme, document: { ...appearanceFromTheme(theme), name: 'Aurora defaults' }, note: 'Save a copy to keep edits.' })
        } else {
          this.fromAppearance(id)
        }
      })
      this.picked = this.source.id
    },
    async create () {
      if (!await this.keepChanges()) return
      const theme = defaultTheme()
      await this.storeCopy('New theme', { theme, document: appearanceFromTheme(theme), xml: null })
    },
    duplicate () { return this.storeCopy('Duplicate theme', this.snapshot()) },
    snapshot () {
      return { theme: this.theme, document: this.document, xml: serializeConfig(this.theme, this.source.template) }
    },
    async storeCopy (heading, values) {
      if (!await this.ask({ heading, naming: true, action: 'Save' })) return false
      const saved = saveTheme(this.config, { ...values, name: this.newName.trim() })
      this.library = readLibrary(this.config)
      this.fromLibrary(saved)
      this.$emit('saved')
      return true
    },
    async save () {
      if (!this.editable) return this.storeCopy('Save theme as', this.snapshot())
      if (this.source.preset && this.editedRoles) return this.storeCopy('Save both sets of colours', this.snapshot())
      if (this.source.saved) {
        const saved = saveTheme(this.config, { ...this.snapshot(), name: this.source.name }, this.source.saved)
        this.library = readLibrary(this.config)
        this.fromLibrary(saved)
        this.$emit('saved')
      } else {
        const preset = await this.files.save(this.theme, this.source.name, this.source.preset)
        this.fromXML(preset.name, preset, nativeId(preset.name))
      }
      return true
    },
    async savePreset () {
      if (!await this.ask({ heading: 'Save Aurora XML preset', naming: true, action: 'Save' })) return
      const preset = await this.files.save(this.theme, this.newName.trim(), null, this.source.template)
      this.presets = await this.files.list()
      this.notice = `Saved ${preset.name}. XML keeps Aurora settings only.`
    },
    async reset () {
      if (await this.ask({ heading: 'Discard changes?', message: this.source.name, action: 'Reset' })) this.load(this.source)
    },
    async remove () {
      if (!this.editable || !await this.ask({ heading: `Remove ${this.source.name}?`, message: 'Applied colours stay in use. Unsaved edits to this theme will be lost.', action: 'Remove', destructive: true })) return
      if (this.source.saved) {
        removeTheme(this.config, this.source.saved)
        this.library = readLibrary(this.config)
        this.$emit('saved')
      } else {
        await this.files.remove(this.source.preset)
        this.presets = await this.files.list()
      }
      this.fromAppearance(appliedPresetId())
    },
    paint (theme) {
      this.endReview()
      this.notice = ''
      this.theme = theme
    },
    paintElectrons (document) {
      this.endReview()
      this.notice = ''
      this.document = document
    },
    copyColours () {
      this.endReview()
      const target = this.source.template && !this.source.saved && !this.editedRoles ? exportAppearanceFile(appliedPresetId()) : this.document
      this.document = { ...copyAuroraColours(this.theme, target), name: this.source.document.name }
      this.preview()
      this.notice = 'Matched Aurora colours copied to the Electrons preview. Other colours and the typeface are unchanged.'
    },
    preview () {
      const { entry, cancel } = reviewAppearance(this.document)
      this.review = entry
      this.stopReview = cancel
      this.acknowledged = false
    },
    endReview () {
      if (!this.review) return
      this.stopReview()
      this.stopReview = null
      this.review = null
      this.acknowledged = false
      this.notice = ''
    },
    applyElectrons () {
      if (this.blocked || activeAppearance() !== this.review.appearance) throw new Error('Preview the edited theme again before applying it.')
      // An unchanged preset keeps its revision, map calibration and the existing imported file, even if its Aurora colours were edited.
      applyPreset(this.config, this.source.builtIn && !this.editedRoles ? this.source.id : this.review.appearance.id)
      this.endReview()
      this.notice = `Applied ${this.applied} to Electrons. Aurora is unchanged.`
      this.$emit('saved')
    },
    useFont (id) { previewFont({ family: id }) },
    async applyAurora () {
      const files = this.files
      if (!await this.ask({ heading: 'Apply to Aurora?', message: `Replace the colours, button styles, font and event retention in ${this.workspace.path}/${CONFIG_NAME}? The first edit keeps a backup.`, action: 'Apply' })) return
      await files.write(this.theme)
      this.missing = false
      this.installed = this.source.name
      await files.select(this.source.preset || null)
      this.notice = 'AuroraConfig.xml saved. Restart Aurora to load the changes. Electrons is unchanged.'
    },
    loadXML (event) {
      const [file] = event.target.files
      event.target.value = ''
      if (!file) return
      this.run(async () => {
        if (file.size > MAX_CONFIG_BYTES) throw new Error('Select an XML file of at most 256 KiB.')
        const parsed = parseConfig(new Uint8Array(await file.arrayBuffer()))
        if (await this.keepChanges()) this.fromXML(file.name, parsed)
      })
    },
    exportXML () {
      downloadText(serializeConfig(this.theme, this.source.template), CONFIG_NAME, 'application/xml')
    },
    async initialize () {
      await this.files.write(defaultTheme())
      await this.readInstalled(false)
      this.notice = 'Created AuroraConfig.xml with Aurora defaults.'
    },
    async loadInstalled () {
      if (await this.keepChanges()) await this.readInstalled(true)
    },
    async readInstalled (edit) {
      const files = this.files
      const { theme, names, backup, warning, missing } = await files.open()
      if (files !== this.files) return
      this.presets = names
      this.outside = false
      this.missing = missing
      this.installed = missing ? 'No configuration' : files.selected && equalTheme(theme, files.selected.theme) ? shortName(files.selected.name) : CONFIG_NAME
      if (edit && !missing) this.fromXML(CONFIG_NAME, files.template, 'active')
      if (backup) this.notice = `Original colours saved as ${backup}.`
      if (warning) this.problem = warning
    },
    changed (area) {
      if (area !== 'Config' && area !== 'Presets') return
      clearTimeout(this.timer)
      this.timer = setTimeout(async () => {
        const files = this.files
        try {
          const changed = await files.changed()
          const names = await files.list()
          if (this.files !== files) return
          this.outside = changed
          this.presets = names
        } catch (error) {
          if (this.files === files) this.problem = error.message
        }
      }, 150)
    },
    detach () {
      clearTimeout(this.timer)
      this.workspace?.disconnect()
      this.workspace = this.files = null
      this.progress = ''
      this.installed = ''
      this.outside = false
      this.presets = []
      if (this.source.preset || this.source.id === 'active') this.source = Object.freeze({ ...this.source, preset: null, id: 'import' })
      this.picked = this.source.id
      this.revision++
    },
    async toggleFolder () {
      if (!await this.leaveTools()) return
      if (this.workspace) {
        await this.workspace.close()
        this.detach()
        return
      }
      this.connecting = true
      try {
        const workspace = await openWorkspace((message) => {
          this.problem = message
          this.detach()
        })
        if (!workspace) return
        this.files = new ThemeFiles(workspace)
        try {
          await this.readInstalled(false)
        } catch (error) {
          await workspace.close()
          throw error
        }
        this.workspace = workspace
        this.revision++
        workspace.onChange(this.changed)
      } finally {
        this.connecting = false
      }
    },
  },
}
</script>

<style scoped>
.theme-line {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
}
.theme-targets {
  display: flex;
  flex-wrap: wrap;
  gap: 4px 24px;
  margin-right: auto;
  font-size: calc(14px * var(--ae-font-scale));
  overflow-wrap: anywhere;
}
.theme-picker { flex: 1 1 260px; min-width: 0; }
.theme-folder { overflow-wrap: anywhere; }
.theme-actions { border-bottom: 1px solid var(--v-divider-base, rgba(128, 128, 128, .35)); padding-bottom: 12px; }
</style>
