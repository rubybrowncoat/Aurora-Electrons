<template>
  <div class="theme-manager" data-theme-editor>
    <div v-if="desktop" class="theme-line folder-tools">
      <template v-if="workspace">
        <span class="theme-folder" data-atm-folder><strong>{{ writable ? 'Changes enabled' : 'Read only' }}</strong> · {{ workspace.path }}</span>
        <span v-if="automatic" class="caption">{{ writable ? 'Automatic repairs on' : 'Missing pictures will be repaired when changes are enabled.' }}</span>
        <v-btn v-if="!writable" outlined small :disabled="locked || !!progress" data-atm-authorize @click="run(authorize)">Enable changes</v-btn>
        <v-btn small text :disabled="locked || !!progress" data-atm-audit :aria-expanded="String(auditing)" @click="auditing = !auditing">Installation audit</v-btn>
      </template>
      <span v-else class="theme-folder">Inspect the open save’s folder without changing any files.</span>
      <v-btn outlined small :loading="connecting" :disabled="locked || !!progress || !savePath" data-atm-connect @click="run(toggleFolder)">{{ workspace ? 'Disconnect folder' : 'Inspect Aurora folder' }}</v-btn>
    </div>
    <div v-if="connecting" role="status" class="caption">Reading the installation…</div>
    <div v-else-if="progress && tab !== 3" role="status" class="caption">{{ progress }}</div>
    <div v-else-if="workspace && repairs && tab !== 3" class="theme-line body-2" role="status">
      Missing pictures: {{ repairs }}
      <v-btn small outlined :disabled="locked" @click="run(() => inspect({ tool: 'images', filter: 'missing' }))">Review repairs</v-btn>
    </div>
    <v-alert v-if="problem" type="error" text dense class="mt-2 mb-0" data-atm-error>{{ problem }}</v-alert>
    <div v-if="notice" class="body-2 mt-2" role="status">{{ notice }}</div>
    <installation-audit v-if="workspace && auditing" :workspace="workspace" :theme="theme" :files="files" :config="config" @close="auditing = false" @inspect="openInspection" @progress="progress = $event" />
    <v-tabs v-model="tab" show-arrows class="mb-3" data-atm-tabs>
      <v-tab>Theme</v-tab>
      <v-tab v-for="entry in tools" :key="entry.id" :disabled="!!transfer">{{ entry.title }}</v-tab>
    </v-tabs>
    <div v-show="tab === 0">
      <div class="theme-line mb-2">
        <v-autocomplete v-model="picked" :items="choices" label="Theme to edit" class="theme-picker" dense outlined hide-details :disabled="locked || portable" data-theme-picker @change="choose" />
        <span class="caption" role="status" data-source-state>{{ sourceKind }}{{ dirty ? ' · Modified' : '' }}</span>
        <v-btn small depressed color="primary" :disabled="locked || portable || !dirty" data-theme-save @click="run(save)">{{ saveLabel }}</v-btn>
        <v-btn small text :disabled="locked || portable || !dirty" data-theme-reset @click="run(reset)">Discard draft</v-btn>
        <theme-actions :disabled="locked || portable" :removable="editable" :preset="!!source.preset" :connected="!!workspace" :writable="writable" :missing="missing && !outside" @command="command" />
        <input ref="xml" type="file" hidden accept=".xml,.txt,application/xml,text/xml,text/plain" data-theme-xml @change="loadXML">
      </div>
      <div v-if="!portable" class="theme-targets mb-2">
        <div class="theme-line">
          <span><strong>Electrons</strong> · {{ applied }}</span>
          <v-btn v-if="!review" small outlined :disabled="busy" data-preview-electrons @click="run(preview)">Preview in Electrons</v-btn>
          <span v-else class="caption">Preview active</span>
        </div>
        <div class="theme-line">
          <span><strong>Aurora</strong> · {{ auroraName }}</span>
          <v-btn v-if="workspace && missing" small outlined :disabled="locked || outside || !writable" data-theme-initialize @click="run(initialize)">Create AuroraConfig.xml…</v-btn>
          <v-btn v-else-if="workspace" small outlined :disabled="locked || outside || !writable" data-apply-aurora @click="run(applyAurora)">Apply to Aurora…</v-btn>
          <span v-else-if="!desktop" class="caption">Desktop access only</span>
          <v-btn small text :disabled="busy || !!review" data-copy-aurora @click="run(copyColours)">Copy Aurora colours to Electrons…</v-btn>
        </div>
      </div>
      <config-conflict v-if="outside && files && !portable" :files="files" :theme="theme" :common="common" :busy="locked" @save="run(saveDraftCopy)" @reload="run(loadInstalled)" @resolved="resolveConflict" />
      <portable-theme v-if="portable" :key="`${revision}:${savePath}`" :config="config" :document="document" :theme="theme" :xml="draftXML" :extras="source.extras" :busy="locked" :tool="tool" :before-import="beforeImport" @imported="imported" @activate="activateTool" @close="portable = false" />
      <colour-transfer v-if="transfer" :plan="transfer.plan" :selected="transfer.selected" :document="document" :background="theme.colors.Background" @change="selectTransfer" />
    </div>
    <contrast-review v-if="review" :entry="review" :document="document" :busy="busy || !!question" :acknowledged="acknowledged" :transferring="!!transfer" @acknowledge="acknowledged = $event" @apply="run(applyElectrons)" @cancel="cancelReview" @keep="keepTransfer" @locate="locate" @change="reviewEdit" @use-font="useFont" />
    <theme-editor v-show="tab === 0 && !portable" ref="editor" :theme="theme" :document="document" :workspace="workspace" :active="tab === 0 && !portable" :disabled="locked || portable" @theme="paint" @document="paintElectrons" @activate="activateEditor" @locate="locate">
      <template #electrons><electrons-colours ref="inks" :document="document" :disabled="busy" @change="paintElectrons" /></template>
    </theme-editor>
    <div :key="revision">
      <component :is="editor.component" v-for="editor in mountedTools" v-show="tab === editor.index" :key="editor.id" :ref="editor.id" :workspace="workspace" :config="config" :theme="theme" :active="tab === editor.index" @progress="progress = $event" @repairs="repairs = $event" @automatic="automatic = $event" />
    </div>
    <v-dialog :value="Boolean(question)" max-width="470" @input="answer(null)">
      <v-card v-if="question">
        <v-card-title>{{ question.heading }}</v-card-title>
        <v-card-text>
          <v-text-field v-if="question.naming" v-model="newName" autofocus dense outlined hide-details maxlength="60" label="Theme name" data-theme-name @keydown.enter.prevent="newName.trim() && answer('yes')" />
          <template v-else>{{ question.message }}</template>
          <strong v-if="question.path" class="d-block mt-2 theme-folder">{{ question.path }}</strong>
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
import { activeAppearance, appliedPresetId, applyPreset, exportAppearanceFile, importedAppearances, listAppearances, resolveAppearance, reviewAppearance } from '../../utilities/appearance'
import { transferDocument, transferPlan } from '../../utilities/atm/transfer'
import { previewFont } from '../../utilities/appearance-font'
import { CONFIG_NAME } from '../../utilities/aurora-palette'
import { MAX_CONFIG_BYTES } from '../../utilities/aurora-xml'
import { configBytes, defaultTheme, equalTheme, parseConfig, serializeConfig } from '../../utilities/atm/config'
import { appearanceFromTheme, readLibrary, removeTheme, saveTheme, themeFromAppearance } from '../../utilities/atm/library'
import { ThemeFiles } from '../../utilities/atm/theme-files'
import { desktopThemes, openWorkspace } from '../../utilities/atm/workspace'
import { downloadText } from '../../utilities/download'
import ColourTransfer from './ColourTransfer.vue'
import ConfigConflict from './ConfigConflict.vue'
import ContrastReview from './ContrastReview.vue'
import ThemeActions from './ThemeActions.vue'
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
  components: { ColourTransfer, ConfigConflict, ContrastReview, ElectronsColours, ThemeActions, ThemeEditor, InstallationAudit: () => import('./InstallationAudit.vue'), PortableTheme: () => import('./PortableTheme.vue') },
  props: {
    config: { type: Object, required: true },
    initial: { type: Object, required: true },
    sourceXml: { type: String, default: null },
  },
  data () {
    return {
      tools,
      tab: 0,
      loaded: {},
      auditing: false,
      portable: false,
      repairs: 0,
      automatic: false,
      files: null,
      common: false,
      transfer: null,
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
    writable () { return Boolean(this.workspace?.writable) },
    locked () { return this.busy || Boolean(this.transfer) },
    mountedTools () { return tools.map(({ id }, index) => ({ id, index: index + 1, component: this.loaded[id] })).filter(({ component }) => component) },
    editable () { return Boolean(this.source.saved || (this.source.preset && this.writable)) },
    saveLabel () { return !this.editable || (this.source.preset && this.editedRoles) ? 'Save as…' : this.source.preset ? 'Save XML preset' : 'Save' },
    draftXML () { return serializeConfig(this.theme, this.source.template) },
    sourceKind () {
      if (this.source.saved) return 'Library'
      if (this.source.preset) return 'XML preset'
      if (this.source.id === 'active') return 'Installed XML'
      if (this.source.builtIn || this.source.id === 'native') return 'Built-in'
      return 'Imported'
    },
    editedRoles () { return this.document !== this.source.document && JSON.stringify(this.document.roles) !== JSON.stringify(this.source.document.roles) },
    dirty () { return !equalTheme(this.theme, this.source.theme) || this.editedRoles },
    blocked () { return this.review.report.blocking.length > 0 || (this.review.report.findings.length > 0 && !this.acknowledged) },
  },
  watch: {
    tab (index) {
      if (index) this.ensureTool(tools[index - 1])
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
    async ensureTool (entry) {
      if (this.loaded[entry.id]) return
      try {
        const { default: component } = await entry.component()
        this.$set(this.loaded, entry.id, component)
      } catch (error) {
        this.problem = error.message
      }
    },
    activateTool (id) {
      this.portable = false
      this.tab = tools.findIndex((entry) => entry.id === id) + 1
    },
    async tool (id, activate = false) {
      const revision = this.revision
      const entry = tools.find((entry) => entry.id === id)
      if (activate) this.tab = tools.indexOf(entry) + 1
      await this.ensureTool(entry)
      await this.$nextTick()
      const instance = this.$refs[id]?.[0]
      if (!instance || revision !== this.revision) throw new Error('The active tool changed. Open it again.')
      return instance
    },
    openInspection (target) { this.run(() => this.inspect(target)) },
    async inspect ({ tool, area, filter, name, hash }) {
      if (tool === 'theme') {
        this.tab = 0
        if (filter === 'backup') {
          const files = this.files
          const { digest } = await import('../../utilities/atm/images')
          const bytes = await files.workspace.read('Config', `${CONFIG_NAME}.bak`)
          if (!bytes || await digest(bytes) !== hash) throw new Error('The configuration backup changed. Refresh the audit.')
          const parsed = parseConfig(bytes)
          if (!await this.keepChanges() || this.files !== files) return
          this.fromXML(`${CONFIG_NAME}.bak`, parsed)
        }
      } else {
        const editor = await this.tool(tool, true)
        if (tool === 'images') await editor.reveal(area, filter)
        if (tool === 'icons') await editor.reveal(name ? { name } : filter)
      }
      this.auditing = false
    },
    beforeImport () { return this.run(this.keepChanges) },
    imported (saved) {
      this.portable = false
      this.library = readLibrary(this.config)
      this.fromLibrary(saved)
      this.$emit('saved')
    },
    command (id) {
      if (id === 'xml') return this.$refs.xml.click()
      if (id === 'portable') {
        this.endReview()
        this.portable = true
        return
      }
      this.run({ new: this.create, duplicate: this.duplicate, reload: this.loadInstalled, export: this.exportXML, preset: this.savePreset, delete: this.remove }[id])
    },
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
      const answer = await this.ask({ heading: 'Keep theme changes?', message: this.source.name, action: this.saveLabel, discard: true, path: this.source.preset && this.writable && !this.editedRoles ? this.workspace.path : null })
      return answer === 'yes' ? this.save() : answer === 'discard'
    },
    async leaveTools () {
      for (const { id } of this.mountedTools) {
        const editor = this.$refs[id]?.[0]
        if (editor?.canLeave && !await editor.canLeave()) return false
      }
      return true
    },
    canLeave () {
      return this.run(async () => {
        if (this.transfer) {
          this.problem = 'Keep or cancel the colour transfer before closing the editor.'
          return false
        }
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
      this.common = source.id === 'active'
      this.source = Object.freeze(source)
      this.picked = source.id
      this.theme = source.theme
      this.document = source.document
    },
    fromAppearance (id) {
      const document = exportAppearanceFile(id)
      this.load({ id, name: document.name, document, theme: themeFromAppearance(document), builtIn: listAppearances().some((appearance) => appearance.id === id) })
    },
    fromXML (name, parsed, id = 'import') {
      if (parsed.blank) throw new Error('The theme file is empty.')
      const theme = parsed.theme
      const document = { ...appearanceFromTheme(theme), name: shortName(name).slice(0, 60) }
      this.load({ id, name, theme, document, template: parsed, preset: id.startsWith('preset:') ? parsed : null })
    },
    fromLibrary (saved) {
      this.load({ ...saved, saved, template: xmlTemplate(saved.xml) })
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
          this.load({ id, name: 'Aurora defaults', theme, document: { ...appearanceFromTheme(theme), name: 'Aurora defaults' } })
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
      return { theme: this.theme, document: this.document, xml: this.draftXML, extras: this.source.extras }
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
      if (!await this.ask({ heading: 'Save Aurora XML preset', naming: true, action: 'Save', path: `${this.workspace.path}/ATM/Presets` })) return
      const preset = await this.files.save(this.theme, this.newName.trim(), null, this.source.template)
      this.presets = await this.files.list()
      this.notice = `Saved ${preset.name}. XML keeps Aurora settings only.`
    },
    async reset () {
      if (await this.ask({ heading: 'Discard draft edits?', message: this.source.name, action: 'Discard draft' })) this.load(this.source)
    },
    async remove () {
      if (!this.editable || !await this.ask({ heading: `Delete ${this.source.name}?`, message: 'Applied colours stay in use. Unsaved edits to this theme will be lost.', action: this.source.preset ? 'Delete XML preset' : 'Delete library theme', path: this.source.preset ? this.workspace.path : null, destructive: true })) return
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
    activateEditor () {
      this.portable = false
      this.tab = 0
    },
    async locate (path) {
      this.activateEditor()
      this.$refs.editor.showElectrons()
      await this.$nextTick()
      this.$refs.inks.locate(path)
    },
    paintElectrons (document) {
      if (this.review) return this.reviewEdit(document)
      this.notice = ''
      this.document = document
    },
    reviewEdit (document) {
      this.endReview()
      this.document = document
      this.preview()
    },
    copyColours () {
      const target = this.source.template && !this.source.saved && !this.editedRoles ? exportAppearanceFile(appliedPresetId()) : this.document
      const plan = transferPlan(this.theme, target)
      const selected = plan.fields.map(({ path }) => path)
      const next = transferDocument(plan, selected)
      const original = this.document
      this.reviewEdit({ ...next, name: this.source.document.name })
      this.transfer = { plan, selected, original }
      this.auditing = false
    },
    selectTransfer (selected) {
      const next = transferDocument(this.transfer.plan, selected, this.document, this.transfer.selected)
      this.transfer.selected = selected
      this.reviewEdit(next)
    },
    keepTransfer () {
      this.transfer = null
      this.acknowledged = false
      this.notice = 'Transfer kept in the draft. Neither application has changed its saved theme.'
    },
    cancelReview () {
      const trigger = this.transfer ? '[data-copy-aurora]' : '[data-preview-electrons]'
      if (this.transfer) this.document = this.transfer.original
      this.transfer = null
      this.endReview()
      this.$nextTick(() => {
        const target = this.tab ? '[data-atm-tabs] [aria-selected="true"]' : trigger
        this.$el.querySelector(target)?.focus()
      })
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
      if (!await this.ask({ heading: 'Apply to Aurora?', message: 'Replace the colours, button styles, map font and event retention? The first change this session replaces the previous session backup.', path: `${this.workspace.path}/${CONFIG_NAME}`, action: 'Apply to Aurora' })) return
      const { changed, backup } = await this.writeInstalled(files)
      if (files !== this.files) return
      this.missing = false
      this.common = true
      this.installed = CONFIG_NAME
      const preset = this.source.preset && equalTheme(this.source.preset.theme, this.theme) ? this.source.preset : null
      if (changed || preset || files.selected) await files.select(preset)
      if (files !== this.files) return
      if (preset) this.installed = shortName(preset.name)
      if (backup && !this.presets.includes(backup)) this.presets = [...this.presets, backup]
      this.notice = changed ? `AuroraConfig.xml saved. Restart Aurora to load the changes.${backup ? ` Original preset: ${backup}.` : ''}` : 'Aurora already uses these settings.'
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
      downloadText(this.draftXML, CONFIG_NAME, 'application/xml')
    },
    async writeInstalled (files) {
      try {
        return await files.write(this.theme)
      } catch (error) {
        if (this.files === files) this.changed('Config')
        throw error
      }
    },
    async initialize () {
      const files = this.files
      if (!await this.ask({ heading: 'Create AuroraConfig.xml?', message: 'Create the missing configuration from the current Aurora draft. Electrons is unchanged.', path: `${this.workspace.path}/${CONFIG_NAME}`, action: 'Create file' })) return
      await this.writeInstalled(files)
      if (files !== this.files) return
      // Retain the bytes that were published. A subsequent external change is not the draft’s common base.
      this.missing = false
      this.common = true
      this.installed = CONFIG_NAME
      this.notice = 'AuroraConfig.xml created from the draft. Restart Aurora to load it.'
      this.changed('Config')
    },
    async saveDraftCopy () {
      const snapshot = this.snapshot()
      if (!await this.ask({ heading: `Save a copy of ${this.source.name}`, naming: true, action: 'Save to library' })) return
      saveTheme(this.config, { ...snapshot, name: this.newName.trim() })
      this.library = readLibrary(this.config)
      this.$emit('saved')
      this.notice = 'Draft saved in the library. The installed configuration is unchanged.'
    },
    resolveConflict ({ files, theme, missing }) {
      if (files !== this.files) return
      this.endReview()
      this.outside = false
      this.missing = missing
      this.installed = missing ? 'No configuration' : CONFIG_NAME
      if (missing) {
        this.common = false
      } else {
        const { document, source } = this
        this.load({ id: 'active', name: CONFIG_NAME, template: files.template, theme: files.template.theme, document: source.document, extras: source.extras })
        this.document = document
      }
      this.theme = theme
      this.notice = 'Comparison accepted into the draft. The installed file is unchanged.'
    },
    async loadInstalled () {
      if (await this.keepChanges()) await this.readInstalled(true)
    },
    async readInstalled (edit) {
      const files = this.files
      let result
      try {
        result = await files.open()
      } catch (error) {
        if (files === this.files) this.outside = true
        throw error
      }
      const { theme, names, warning, missing } = result
      if (files !== this.files) return
      this.presets = names
      this.outside = false
      this.missing = missing
      this.installed = missing ? 'No configuration' : files.selected && equalTheme(theme, files.selected.theme) ? shortName(files.selected.name) : CONFIG_NAME
      if (edit && !missing) this.fromXML(CONFIG_NAME, files.template, 'active')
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
          if (this.files === files) {
            this.outside = true
            this.problem = error.message
          }
        }
      }, 150)
    },
    detach () {
      clearTimeout(this.timer)
      if (this.transfer) this.cancelReview()
      this.workspace?.disconnect()
      this.workspace = this.files = null
      this.common = this.auditing = this.portable = false
      this.repairs = 0
      this.automatic = false
      this.progress = ''
      this.installed = ''
      this.outside = false
      this.presets = []
      if (this.source.preset || this.source.id === 'active') this.source = Object.freeze({ ...this.source, preset: null, id: 'import' })
      this.picked = this.source.id
      this.revision++
    },
    async authorize () {
      const workspace = this.workspace
      if (await workspace.authorize() && this.workspace === workspace) this.notice = 'Changes enabled for this session. Disconnecting ends access and keeps saved files.'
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
        this.workspace = workspace
        this.revision++
        workspace.onChange(this.changed)
        try {
          await this.readInstalled(false)
        } catch (error) {
          if (this.workspace === workspace) this.problem = error.message
        }
        if (this.workspace !== workspace) return
        await this.ensureTool(tools.find(({ id }) => id === 'images'))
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
  align-items: center;
  flex-wrap: wrap;
  gap: 8px 16px;
  padding: 8px 0;
  border-block: 1px solid rgba(128, 128, 128, .35);
  font-size: calc(14px * var(--ae-font-scale));
  overflow-wrap: anywhere;
}
.theme-targets .theme-line { flex: 1 1 auto; }
.theme-targets .theme-line > span { min-width: 0; }
.theme-picker { flex: 1 1 260px; min-width: 0; }
.theme-folder { overflow-wrap: anywhere; flex: 1 1 240px; font-size: calc(13px * var(--ae-font-scale)); }
.folder-tools { margin-bottom: 8px; }
.theme-manager ::v-deep .v-btn { max-width: 100%; }
.theme-manager ::v-deep .v-btn__content { white-space: normal; line-height: 1.25; }
</style>
