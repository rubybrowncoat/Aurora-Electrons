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
          <div class="caption">Installed · {{ states[current.state] }}</div>
          <strong>{{ current.name }}</strong>
          <template v-if="installedDesign">
            <div class="caption">{{ credit(installedDesign) }}</div>
            <v-btn small text aria-label="Copy installed icon credit" @click="copyCredit(installedDesign)">Copy credit</v-btn>
          </template>
          <div v-else-if="current.url && icons.length" class="caption">Unknown rights</div>
          <div v-if="!current.url">{{ current.error || 'File missing.' }}</div>
          <div v-if="current.backupError" role="alert">Cannot read the backup. {{ current.backupError }}</div>
        </div>
      </div>
      <div v-else class="sample">
        <span v-if="!workspace && desktop">Connect an Aurora folder to compare installed toolbar icons.</span>
        <span v-else-if="!workspace">Preview only. Replacing and restoring icons requires the desktop app.</span>
        <span v-else-if="loading">Reading toolbar icons…</span>
        <span v-else-if="visibleFiles.length">Select an installed toolbar icon.</span>
        <span v-else-if="!loadError">{{ files.length ? 'No toolbar files match this status.' : 'No SVG files in the Icons folder.' }}</span>
      </div>
      <div class="sample" aria-live="polite">
        <template v-if="candidate">
          <span class="button-face" :style="face"><span :style="mask(candidate.url)" /></span>
          <div>
            <div class="caption">Replacement</div>
            <strong>{{ candidate.name }}</strong>
            <div v-if="candidate.key" class="caption">{{ candidate.author }} · {{ candidate.license }}</div>
            <div v-else class="caption">Custom SVG · Rights not verified</div>
            <div v-if="candidate.key" class="candidate-actions">
              <v-btn icon small aria-label="Favourite replacement" :aria-pressed="String(favourites.has(candidate.key))" @click="toggleFavourite"><v-icon small>{{ favourites.has(candidate.key) ? 'mdi-star' : 'mdi-star-outline' }}</v-icon></v-btn>
              <v-btn small text aria-label="Copy replacement credit" @click="copyCredit(candidate)">Copy credit</v-btn>
            </div>
          </div>
        </template>
        <span v-else>Choose a replacement from the catalogue or a custom SVG.</span>
      </div>
      <div class="actions">
        <input ref="custom" type="file" hidden accept=".svg,image/svg+xml" @change="importFile">
        <v-btn outlined small :disabled="busy" @click="$refs.custom.click()">Choose custom SVG</v-btn>
        <v-btn v-if="workspace" small depressed color="primary" :disabled="!canWrite || !current || !current.url || !!current.backupError || !candidate" @click="update">Update icon</v-btn>
      </div>
    </div>
    <div v-if="candidate && !candidate.key && workspace" class="tools feedback">
      <strong>Local history</strong>
      <v-text-field v-model="candidate.author" label="Author (optional)" dense outlined hide-details maxlength="2048" :disabled="busy" />
      <v-text-field v-model="candidate.licence" label="Licence (optional)" dense outlined hide-details maxlength="2048" :disabled="busy" />
    </div>
    <div v-if="error || loadError" role="alert" class="feedback"><v-icon small color="error">mdi-alert-circle</v-icon> {{ error || loadError }}</div>
    <div v-if="busy || loading" role="status" class="feedback">{{ loading ? 'Refreshing toolbar icons…' : 'Processing icon files…' }}</div>
    <div v-else-if="notice" role="status" class="feedback">{{ notice }}</div>
    <div class="collections" :class="{ connected: workspace }">
      <div v-if="workspace" class="installed">
        <div class="tools">
          <v-select v-model="status" label="Toolbar files" :items="statusOptions" dense outlined hide-details :disabled="busy" @change="selectFile(null)" />
          <v-btn small text :disabled="busy || loading" @click="reload">Refresh</v-btn>
        </div>
        <div class="actions">
          <v-btn small outlined :disabled="!canWrite || !current || !current.restorable" @click="restore(false)">Restore this icon</v-btn>
          <v-btn small text :disabled="!canWrite || !restorable.length" @click="restore(true)">Restore all icons ({{ restorable.length }})</v-btn>
        </div>
        <div ref="fileList" class="file-list" role="group" aria-label="Installed toolbar icons" @keydown="moveFocus">
          <button v-for="file in visibleFiles" :key="file.name" type="button" class="choice file" :aria-pressed="file === current ? 'true' : 'false'" :tabindex="file === (current || visibleFiles[0]) ? 0 : -1" :disabled="busy" @click="selectFile(file)">
            <span v-if="file.url" class="glyph" :style="mask(file.url)" />
            <v-icon v-else small>{{ file.error ? 'mdi-alert-circle-outline' : 'mdi-file-remove-outline' }}</v-icon>
            <span>{{ file.name }}</span>
            <span class="caption">{{ states[file.state] }}</span>
          </button>
        </div>
      </div>
      <div class="gallery">
        <div class="tools">
          <strong>Game-icons.net</strong>
          <v-text-field v-model="query" label="Icon name or artist" clearable dense outlined hide-details maxlength="120" />
          <v-select v-model="license" class="licence" :items="['CC BY 3.0', 'CC0']" label="Licence" clearable dense outlined hide-details />
          <v-btn small text :aria-pressed="String(onlyFavourites)" @click="onlyFavourites = !onlyFavourites"><v-icon left small>{{ onlyFavourites ? 'mdi-star' : 'mdi-star-outline' }}</v-icon>Favourites ({{ favourites.size }})</v-btn>
        </div>
        <div v-if="catalogueError" role="alert">
          {{ catalogueError }}
          <v-btn small outlined @click="loadIcons">Retry</v-btn>
        </div>
        <div v-else-if="!icons.length" role="status">Loading the local catalogue…</div>
        <div v-else-if="!matches.length" role="status">{{ onlyFavourites && !favourites.size ? 'No favourites yet. Select a catalogue icon and mark it with the star.' : 'No matching icons. Clear a filter or try another search.' }}</div>
        <template v-else>
          <div class="tools">
            <span class="caption" role="status">{{ start + 1 }}–{{ start + tiles.length }} of {{ matches.length }}</span>
            <v-pagination v-if="pages > 1" v-model="page" :length="pages" :total-visible="5" />
          </div>
          <div ref="grid" class="catalogue" role="group" aria-label="Replacement icons" @keydown="moveFocus" @mouseleave="hovered = null" @focusout="hovered = null">
            <button v-for="(item, index) in tiles" :key="item.key" type="button" class="choice tile" :disabled="busy" :aria-label="credit(item)" :aria-pressed="candidate && item.key === candidate.key ? 'true' : 'false'" :tabindex="index === tileIndex ? 0 : -1" @click="selectIcon(item)" @focus="hovered = item" @mouseenter="hovered = item">
              <span class="glyph" :style="mask(item.url)" />
              <v-icon v-if="favourites.has(item.key)" small color="primary" class="saved-star">mdi-star</v-icon>
            </button>
          </div>
          <div class="caption credit">{{ hovered ? credit(hovered) : 'Icons made by Game-icons.net contributors · CC BY 3.0 or CC0 · Transparent backgrounds' }}</div>
        </template>
      </div>
    </div>
  </div>
</template>

<script>
import { desktopThemes } from '../../utilities/atm/workspace'
import persistedView from '../../mixins/persisted-view'
import catalogueUrl from '../../utilities/atm/icons-catalogue.bin?url'
import { catalogue, catalogueBytes, filterIcons, filterToolbar, iconCredit, iconStates, matchIcon, readFavourites, replaceIcon, restoreIcons, setFavourite, toolbarFiles } from '../../utilities/atm/icons'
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
  mixins: [persistedView({ query: { key: 'themeManager.iconSearch', default: '', valid: (value) => typeof value === 'string' && value.length <= 120 } })],
  props: {
    workspace: { type: Object, default: null },
    config: { type: Object, required: true },
    theme: { type: Object, required: true },
    active: Boolean,
  },
  data () {
    return { desktop: desktopThemes, files: [], icons: [], states: iconStates, status: 'all', license: null, favourites: readFavourites(this.config), onlyFavourites: false, selected: null, candidate: null, hovered: null, page: 1, busy: false, loading: false, dirty: true, error: '', notice: '', loadError: '', catalogueError: '' }
  },
  computed: {
    canWrite () {
      return this.workspace?.writable && !this.busy && !this.loading
    },
    statusOptions () {
      const counts = { all: this.files.length }
      for (const { state } of this.files) counts[state] = (counts[state] || 0) + 1
      return Object.entries(iconStates).map(([value, label]) => ({ value, text: `${label} (${counts[value] || 0})` }))
    },
    visibleFiles () {
      return filterToolbar(this.files, this.status)
    },
    current () {
      if (!this.selected) return this.visibleFiles[0]
      const key = this.selected.toLowerCase()
      return this.visibleFiles.find((file) => file.name.toLowerCase() === key)
    },
    installedDesign () {
      return matchIcon(this.icons, this.current?.bytes)
    },
    restorable () {
      return this.files.filter((file) => file.restorable)
    },
    face () {
      return { backgroundColor: this.theme.colors.ToolbarButtonColour, color: this.theme.colors.IconColour.slice(0, 7) }
    },
    matches () {
      return filterIcons(this.icons, this.query, this.license, this.onlyFavourites ? this.favourites : null)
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
    matches () {
      this.page = 1
      this.resetGrid()
    },
    status () {
      if (this.$refs.fileList) this.$refs.fileList.scrollTop = 0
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
    async reveal (filter) {
      const name = typeof filter === 'string' && /\.svg$/i.test(filter) ? filter : filter?.name
      this.status = typeof filter === 'string' && Object.hasOwn(iconStates, filter) ? filter : 'all'
      this.error = this.notice = ''
      this.selected = name || null
      await this.$nextTick()
      if (this.loading) {
        this.focusAfterLoad = true
      } else {
        this.focusFile()
      }
    },
    focusFile () {
      if (!this.active) return
      if (this.selected && !this.current && !this.loadError) this.error = `${this.selected} is no longer in the toolbar files.`
      this.$refs.fileList?.querySelector('[tabindex="0"]')?.focus()
    },
    toggleFavourite () {
      const { key } = this.candidate
      this.error = this.notice = ''
      try {
        this.favourites = setFavourite(this.config, key, !this.favourites.has(key))
      } catch (error) {
        this.error = `Cannot save favourites. ${error.message}`
      }
    },
    async copyCredit (icon) {
      this.error = this.notice = ''
      try {
        await navigator.clipboard.writeText(iconCredit(icon))
        this.notice = `Copied the credit for ${icon.name}.`
      } catch {
        this.error = `Cannot access the clipboard. ${iconCredit(icon)}`
      }
    },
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
        if (this.focusAfterLoad) {
          this.focusAfterLoad = false
          this.$nextTick(this.focusFile)
        }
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
      this.selected = file?.name || null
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

        this.selectIcon({ name: file.name, bytes, url: iconUrl(bytes), author: '', licence: '' })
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
        const changed = await replaceIcon(this.workspace, file, this.candidate)
        this.notice = changed ? `Updated ${file.name}. The original is in ATM/Backups/Icons.` : `${file.name} already contains this icon.`
      } catch (error) {
        this.error = error.message
      } finally {
        this.busy = false
        this.reload()
      }
    },
    async restore (all) {
      const files = all ? this.restorable : [this.current]

      if (!window.confirm(all ? `Restore all toolbar icons with usable backups, including files outside the filter (${files.length})?\n\n${files.map((file) => file.name).join('\n')}` : `Replace ${this.current.name} with its backed-up original?`)) {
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
.tools .licence { flex: 1 1 144px; }
.installed .tools .v-input { flex-basis: 180px; }
.candidate-actions { display: flex; flex-wrap: wrap; align-items: center; }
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
.tile { display: grid; place-items: center; height: 60px; position: relative; }
.saved-star { position: absolute; top: 4px; right: 4px; background: var(--ae-card); }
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
