<template>
  <div class="toolbar-art" :aria-busy="loading || busy ? 'true' : 'false'">
    <div class="comparison">
      <div v-if="current && current.backupUrl" class="sample">
        <span class="button-face" :style="face"><span :style="mask(current.backupUrl)" /></span>
        <div>
          <div class="caption">Original backup</div>
          <strong>{{ current.backup }}</strong>
        </div>
      </div>
      <div v-if="current" class="sample">
        <span v-if="current.url" class="button-face" :style="face"><span :style="mask(current.url)" /></span>
        <div>
          <div class="caption">{{ current.original ? 'Installed · original' : 'Installed' }}</div>
          <strong>{{ current.name }}</strong>
          <div v-if="!current.url">{{ current.error || 'File missing.' }}</div>
          <div v-if="current.backupError" role="alert">Cannot read the backup. {{ current.backupError }}</div>
        </div>
      </div>
      <div v-else class="sample">
        <span v-if="!workspace && desktop"><ui-prose text="Choose [[ui:Edit Aurora folder]] above the tabs to replace or restore toolbar icons." /></span>
        <span v-else-if="!workspace">Preview only. Replacing and restoring icons requires the desktop app.</span>
        <span v-else>{{ loading ? 'Reading toolbar icons…' : 'No SVG files in the Icons folder.' }}</span>
      </div>
      <div class="sample" aria-live="polite">
        <template v-if="candidate">
          <span class="button-face" :style="face"><span :style="mask(candidate.url)" /></span>
          <div>
            <div class="caption">Replacement</div>
            <strong>{{ candidate.name }}</strong>
            <div v-if="candidate.author" class="caption">{{ candidate.author }} · {{ candidate.license }}</div>
          </div>
        </template>
        <span v-else>Choose a replacement from the catalogue or a custom SVG.</span>
      </div>
      <div class="actions">
        <input ref="custom" type="file" hidden accept=".svg,image/svg+xml" @change="importFile">
        <v-btn outlined small :disabled="busy" @click="$refs.custom.click()">Choose custom SVG</v-btn>
        <v-btn v-if="workspace" small depressed color="primary" :disabled="!current || !current.url || !!current.backupError || !candidate || busy || loading" @click="update">Update icon</v-btn>
      </div>
    </div>
    <div v-if="error || loadError" role="alert" class="feedback"><v-icon small color="error">mdi-alert-circle</v-icon> {{ error || loadError }}</div>
    <div v-if="busy || loading" role="status" class="feedback">{{ loading ? 'Refreshing toolbar icons…' : 'Processing icon files…' }}</div>
    <div v-else-if="notice" role="status" class="feedback">{{ notice }}</div>
    <div class="collections" :class="{ connected: workspace }">
      <div v-if="workspace" class="installed">
        <div class="tools">
          <strong>Toolbar files ({{ files.length }})</strong>
          <v-btn small text :disabled="busy || loading" @click="reload">Refresh</v-btn>
        </div>
        <div class="actions">
          <v-btn small outlined :disabled="busy || loading || !current || !current.backupUrl" @click="restore(false)">Restore original</v-btn>
          <v-btn small text :disabled="busy || loading || !restorable.length" @click="restore(true)">Restore all ({{ restorable.length }})</v-btn>
        </div>
        <div class="file-list" role="group" aria-label="Installed toolbar icons" @keydown="moveFocus">
          <button v-for="file in files" :key="file.name" type="button" class="choice file" :aria-pressed="file === current ? 'true' : 'false'" :tabindex="file === current ? 0 : -1" :disabled="busy" @click="selectFile(file)">
            <span v-if="file.url" class="glyph" :style="mask(file.url)" />
            <span>{{ file.name }}<span v-if="!file.url"> · {{ file.error ? 'Unavailable' : 'Missing' }}</span></span>
            <span v-if="file.backup" class="caption">{{ file.backupError ? 'Backup error' : file.original ? 'Original' : file.bytes ? 'Modified' : 'Backup available' }}</span>
          </button>
        </div>
      </div>
      <div class="gallery">
        <div class="tools">
          <strong>Game-icons.net</strong>
          <span v-if="icons.length" class="caption">{{ icons.length }} bundled icons</span>
          <v-text-field v-model="query" label="Icon name or artist" clearable dense outlined hide-details maxlength="120" />
        </div>
        <div v-if="catalogueError" role="alert">
          {{ catalogueError }}
          <v-btn small outlined @click="loadIcons">Retry</v-btn>
        </div>
        <div v-else-if="!icons.length" role="status">Loading the local catalogue…</div>
        <div v-else-if="!matches.length" role="status">No matching icons. Try a shorter name or clear the search.</div>
        <template v-else>
          <div class="tools">
            <span class="caption" role="status">{{ start + 1 }}–{{ start + tiles.length }} of {{ matches.length }}</span>
            <v-pagination v-if="pages > 1" v-model="page" :length="pages" :total-visible="5" />
          </div>
          <div ref="grid" class="catalogue" role="group" aria-label="Replacement icons" @keydown="moveFocus" @mouseleave="hovered = null" @focusout="hovered = null">
            <button v-for="(item, index) in tiles" :key="item.key" type="button" class="choice tile" :disabled="busy" :aria-label="credit(item)" :aria-pressed="candidate && item.key === candidate.key ? 'true' : 'false'" :tabindex="index === tileIndex ? 0 : -1" @click="selectIcon(item)" @focus="hovered = item" @mouseenter="hovered = item">
              <span class="glyph" :style="mask(item.url)" />
            </button>
          </div>
          <div class="caption credit">{{ hovered ? credit(hovered) : 'Icons made by Game-icons.net contributors · CC BY 3.0 or CC0 · Transparent backgrounds' }}</div>
        </template>
      </div>
    </div>
  </div>
</template>

<script>
import UiProse from '../help/UiProse.vue'
import { desktopThemes } from '../../utilities/atm/workspace'
import persistedView from '../../mixins/persisted-view'
import catalogueUrl from '../../utilities/atm/icons-catalogue.bin?url'
import { catalogue, catalogueBytes, filterIcons, replaceIcon, restoreIcons, toolbarFiles } from '../../utilities/atm/icons'
import { ICON_LIMIT, iconUrl } from '../../utilities/atm/icons-svg'

const pageSize = 96

// Use the local asset protocol in the packaged app as well as HTTP in web mode.
function localCatalogue () {
  return new Promise((resolve, reject) => {
    const request = new XMLHttpRequest()

    request.open('GET', catalogueUrl)
    request.responseType = 'blob'
    request.onload = () => resolve(request.response)
    request.onerror = reject
    request.send()
  })
}

export default {
  name: 'ToolbarIcons',
  components: { UiProse },
  mixins: [persistedView({ query: { key: 'themeManager.iconSearch', default: '', valid: (value) => typeof value === 'string' && value.length <= 120 } })],
  props: {
    workspace: { type: Object, default: null },
    theme: { type: Object, required: true },
    active: Boolean,
  },
  data () {
    return { desktop: desktopThemes, files: [], icons: [], selected: null, candidate: null, hovered: null, page: 1, busy: false, loading: false, dirty: true, error: '', notice: '', loadError: '', catalogueError: '' }
  },
  computed: {
    current () {
      return this.files.find((file) => file.name === this.selected) || this.files[0]
    },
    restorable () {
      return this.files.filter((file) => file.backupUrl)
    },
    face () {
      return { backgroundColor: this.theme.colors.ToolbarButtonColour, color: this.theme.colors.IconColour.slice(0, 7) }
    },
    matches () {
      return filterIcons(this.icons, this.query)
    },
    pages () {
      return Math.ceil(this.matches.length / pageSize)
    },
    start () {
      return (this.page - 1) * pageSize
    },
    tiles () {
      return Object.freeze(this.matches.slice(this.start, this.start + pageSize).map((icon) => {
        const bytes = catalogueBytes(icon)

        return { ...icon, bytes, url: iconUrl(bytes) }
      }))
    },
    tileIndex () {
      return Math.max(0, this.tiles.findIndex((tile) => tile.key === this.candidate?.key))
    },
  },
  watch: {
    active (active) {
      if (active && this.dirty) {
        this.reload()
      }
    },
    query () {
      this.page = 1
      this.resetGrid()
    },
    page () {
      this.resetGrid()
    },
  },
  mounted () {
    this.loadIcons()
    if (this.workspace) {
      this.unsubscribe = this.workspace.onChange((area) => {
        if (area === 'Icons' || area === 'IconBackups') {
          this.reload()
        }
      })
      this.reload()
    }
  },
  beforeDestroy () {
    this.unsubscribe?.()
  },
  methods: {
    async canLeave () {
      return !this.busy
    },
    async loadIcons () {
      this.catalogueError = ''
      try {
        this.icons = await catalogue(await localCatalogue())
      } catch {
        this.catalogueError = 'Could not load the local Game-icons.net catalogue.'
      }
    },
    async reload () {
      this.dirty = true
      if (!this.workspace || !this.active || this.loading || this.busy) {
        return
      }
      this.loading = true
      this.loadError = ''
      try {
        do {
          this.dirty = false
          this.files = await toolbarFiles(this.workspace)
        } while (this.dirty && this.active)
      } catch (error) {
        this.files = []
        this.loadError = error.message
      } finally {
        this.loading = false
      }
    },
    moveFocus (event) {
      const container = event.currentTarget
      const buttons = container.children
      const index = Array.prototype.indexOf.call(buttons, event.target)
      const columns = container === this.$refs.grid ? getComputedStyle(container).gridTemplateColumns.split(' ').length : 1
      const target = { ArrowRight: index + 1, ArrowLeft: index - 1, ArrowDown: index + columns, ArrowUp: index - columns, Home: 0, End: buttons.length - 1 }[event.key]

      if (target !== undefined) {
        event.preventDefault()
        buttons[target]?.focus()
      }
    },
    resetGrid () {
      this.hovered = null
      if (this.$refs.grid) {
        this.$refs.grid.scrollTop = 0
      }
    },
    credit (icon) {
      return `${icon.name} · ${icon.author} · ${icon.license}`
    },
    mask (url) {
      return { mask: `url("${url}") center / contain no-repeat` }
    },
    selectFile (file) {
      this.error = this.notice = ''
      this.selected = file.name
    },
    selectIcon (item) {
      this.error = this.notice = ''
      this.candidate = item
    },
    async importFile (event) {
      const file = event.target.files[0]

      if (!file) {
        return
      }
      event.target.value = ''
      this.busy = true
      this.selectIcon(null)
      try {
        if (!/\.svg$/i.test(file.name) || file.size > ICON_LIMIT) {
          throw new Error('Choose an SVG up to 256 KiB.')
        }
        const bytes = new Uint8Array(await file.arrayBuffer())

        this.selectIcon({ name: file.name, bytes, url: iconUrl(bytes) })
      } catch (error) {
        this.error = `${file.name} was not used: ${error.message}`
      } finally {
        this.busy = false
        if (this.dirty) {
          this.reload()
        }
      }
    },
    async update () {
      const file = this.current

      this.busy = true
      this.error = this.notice = ''
      try {
        await replaceIcon(this.workspace, file, this.candidate.bytes)
        this.notice = `Updated ${file.name}. The original is in ATM/Backups/Icons.`
      } catch (error) {
        this.error = error.message
      } finally {
        this.busy = false
        this.reload()
      }
    },
    async restore (all) {
      const files = all ? this.restorable : [this.current]

      if (!window.confirm(all ? `Restore all changed or missing toolbar icons with valid backups (${files.length})?` : `Replace ${this.current.name} with its backed-up original?`)) {
        return
      }
      this.busy = true
      this.error = this.notice = ''
      try {
        const { restored, failures } = await restoreIcons(this.workspace, files)

        this.notice = `Restored ${restored} toolbar ${restored === 1 ? 'icon' : 'icons'}. Original backups retained.`
        this.error = failures.join(' ')
      } finally {
        this.busy = false
        this.reload()
      }
    },
  },
}
</script>

<style scoped>
.toolbar-art { container-type: inline-size; font-size: 0.875rem; overflow-wrap: anywhere; }
.comparison, .sample, .tools, .actions, .file { display: flex; align-items: center; gap: 12px; }
.comparison, .tools, .actions { flex-wrap: wrap; }
.comparison { padding-bottom: 16px; }
.sample { flex: 1 1 224px; min-width: 0; }
.button-face { display: grid; place-items: center; width: 48px; height: 48px; flex: none; }
.button-face span, .glyph { display: block; width: 40px; height: 40px; background: currentColor; flex: none; }
.feedback { padding-bottom: 12px; }
[role="alert"] { font-weight: 500; }
.collections { display: grid; gap: 24px; }
.collections.connected { grid-template-columns: minmax(312px, 26%) minmax(0, 1fr); }
.tools { justify-content: space-between; min-height: 48px; }
.tools .v-input { flex: 1 1 208px; min-width: 0; }
.actions { gap: 8px; min-height: 48px; }
.gallery, .installed { min-width: 0; }
.catalogue, .file-list { max-height: clamp(224px, 100vh - 440px, 960px); overflow-y: auto; margin-top: 8px; }
.catalogue::-webkit-scrollbar, .file-list::-webkit-scrollbar { width: 12px; }
.catalogue::-webkit-scrollbar-thumb, .file-list::-webkit-scrollbar-thumb { background: currentColor; border: 4px solid transparent; background-clip: padding-box; }
.catalogue { display: grid; grid-template-columns: repeat(auto-fill, minmax(60px, 1fr)); gap: 4px; }
.choice { color: inherit; border-radius: 4px; padding: 8px; }
.choice:enabled:hover { background: rgba(128, 128, 128, 0.16); }
.choice:enabled:active { background: rgba(128, 128, 128, 0.32); }
.choice[aria-pressed="true"] { box-shadow: inset 0 0 0 2px currentColor; }
.choice:focus-visible { outline: 2px dashed currentColor; outline-offset: -5px; }
.choice:disabled { opacity: 0.55; }
.file { width: 100%; min-height: 48px; text-align: left; }
.file .glyph { width: 32px; height: 32px; }
.file .caption { margin-left: auto; flex: none; }
.tile { display: grid; place-items: center; height: 60px; }
.credit { margin-top: 8px; }
@container (max-width: 760px) {
  .collections.connected { grid-template-columns: minmax(0, 1fr); }
  .file-list { max-height: 160px; }
  .tools { gap: 8px; }
}
@media (pointer: coarse) {
  .v-btn { min-height: 44px; }
}
</style>
