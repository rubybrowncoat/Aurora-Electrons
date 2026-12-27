<template>
  <div class="event-editor body-2">
    <div class="event-tools">
      <input ref="file" type="file" hidden accept=".csv,text/csv" @change="readFile">
      <v-btn outlined small :disabled="busy" @click="$refs.file.click()">Import CSV</v-btn>
      <v-btn small depressed color="primary" :disabled="busy" @click="download">Export CSV</v-btn>
      <v-btn text small :disabled="busy" @click="resetAll">Start from scratch</v-btn>
      <span class="ml-auto" role="status">{{ status }}</span>
      <v-btn v-if="workspace" text small :disabled="busy" @click="reload">Reload file</v-btn>
    </div>
    <div v-if="catalogueError" role="alert" class="warning--text">{{ catalogueError }}</div>
    <div v-if="saveError" role="alert" class="error--text">
      {{ saveError }}
      <v-btn v-if="dirty && previous !== undefined" small text :disabled="busy" @click="save">Retry save</v-btn>
    </div>
    <div class="event-message">
      <div v-if="inputError" role="alert" class="error--text"><v-icon small color="error">mdi-alert-circle</v-icon> {{ inputError }}</div>
      <span v-else role="status">{{ notice }}</span>
    </div>
    <div class="event-tools my-2">
      <span aria-live="polite">{{ selected.size }} of {{ ids.length }} selected</span>
      <div v-for="(caption, key) in channels" :key="key" class="event-colour">
        <label>{{ caption }} <input type="color" :aria-label="caption" :value="first[key]" :disabled="!selected.size || busy" @change="paint(selected, { [key]: $event.target.value })"></label>
        <input type="text" :aria-label="`${caption} hex`" maxlength="7" :value="channelValue(key)" :disabled="!selected.size || busy" @change="setHex(key, $event.target)" @keydown.enter.prevent="$event.target.blur()">
      </div>
      <v-btn small text :disabled="!canCopy" @click="copy(firstId)">Copy</v-btn>
      <v-btn small text :disabled="!selected.size || !copied || busy" @click="paint(selected, copied)">Paste</v-btn>
      <v-btn small text :disabled="!selected.size || busy" @click="paint(selected, defaults)">Reset selection</v-btn>
      <v-btn small text @click="select(ids)">Select all</v-btn>
      <v-btn small text :disabled="!selected.size" @click="select([])">Clear</v-btn>
    </div>
    <div ref="scroll" class="event-scroll" :style="{ maxHeight: `${gridHeight}px` }" @keydown.ctrl.a.prevent.stop="select(ids)" @keydown.esc.stop="select([])">
      <div class="event-grid">
        <div v-for="group in groups" :key="group.name" class="event-group">
          <button type="button" class="event-heading" :aria-label="`Select ${group.name}`" @click="selectGroup(group, $event.ctrlKey || $event.metaKey)" @keydown.space.prevent="selectGroup(group, $event.ctrlKey || $event.metaKey)" @contextmenu.prevent="openMenu($event, group)">
            <span>{{ group.name }}</span><span>{{ group.events.length }}</span>
          </button>
          <button v-for="entry in group.events" :key="entry.id" type="button" class="event-row" :data-event-id="entry.id" :aria-pressed="String(selected.has(entry.id))" :aria-label="`${entry.name}, event ${entry.id}`" @click="choose(entry.id, $event)" @keydown.space.prevent="choose(entry.id, $event)" @contextmenu.prevent="openMenu($event, group, entry)">
            <span class="event-mark"><v-icon v-if="selected.has(entry.id)" small>mdi-check-bold</v-icon></span>
            <span class="event-sample" :style="{ color: palette[entry.id].foreground, backgroundColor: palette[entry.id].background }">{{ entry.name }}</span>
          </button>
        </div>
      </div>
    </div>
    <v-menu v-model="menu.open" :position-x="menu.x" :position-y="menu.y" absolute offset-y :transition="false">
      <v-list v-if="menu.group" dense>
        <template v-if="menu.entry">
          <v-list-item @click="copy(menu.entry.id)">Copy colours</v-list-item>
          <v-list-item :disabled="!copied || busy" @click="paint(selected, copied)">Paste to selection ({{ selected.size }})</v-list-item>
          <v-list-item :disabled="busy" @click="paint(selected, defaults)">Reset selection ({{ selected.size }})</v-list-item>
        </template>
        <template v-else>
          <v-list-item @click="selectGroup(menu.group)">Select {{ menu.group.name }}</v-list-item>
          <v-list-item @click="selectGroup(menu.group, true)">Add {{ menu.group.name }} to selection</v-list-item>
          <v-list-item :disabled="busy" @click="paintGroup(defaults)">Reset {{ menu.group.name }}</v-list-item>
        </template>
        <v-list-item :disabled="!copied || busy" @click="paintGroup(copied)">Paste to {{ menu.group.name }}</v-list-item>
      </v-list>
    </v-menu>
  </div>
</template>

<script>
import { eventDefaults, eventGroups, exportEvents, importEvents, selectEvent, workingFile } from '../../utilities/atm/events'
import { downloadText } from '../../utilities/download'

export default {
  props: {
    workspace: { type: Object, default: null },
    theme: { type: Object, required: true },
    active: Boolean,
  },
  data () {
    return {
      channels: { foreground: 'Foreground', background: 'Background' },
      groups: eventGroups([]),
      selected: new Set(),
      anchor: null,
      copied: null,
      menu: { open: false, x: 0, y: 0 },
      colours: {},
      previous: undefined,
      busy: false,
      refreshPending: false,
      dirty: false,
      notice: '',
      inputError: '',
      gridHeight: 280,
      saveError: '',
      catalogueError: '',
    }
  },
  computed: {
    database () {
      return this.$store.state.database
    },
    ids () {
      return this.groups.flatMap((group) => group.events.map((event) => event.id))
    },
    defaults () {
      return eventDefaults(this.theme.colors)
    },
    palette () {
      const palette = { ...this.colours }
      for (const id of this.ids) {
        palette[id] ??= this.defaults
      }
      return palette
    },
    firstId () {
      return this.selected.values().next().value
    },
    first () {
      return this.palette[this.firstId] || this.defaults
    },
    canCopy () {
      if (!this.selected.size) {
        return false
      }
      for (const id of this.selected) {
        const pair = this.palette[id]
        if (pair.foreground !== this.first.foreground || pair.background !== this.first.background) {
          return false
        }
      }
      return true
    },
    status () {
      if (this.busy) {
        return 'Updating event colours…'
      }
      if (!this.workspace) {
        return 'No folder open. Export to keep changes.'
      }
      if (this.dirty || this.saveError) {
        return 'Working copy not saved'
      }
      return this.previous ? `Working copy: ATM/${workingFile}` : 'Theme defaults. Edits save to the working copy.'
    },
  },
  watch: {
    database: 'loadCatalogue',
    busy (busy) {
      if (!busy && this.refreshPending) {
        this.refreshPending = false
        if (!this.dirty) {
          this.reload()
        }
      }
    },
    active (active) {
      if (!active) {
        this.menu.open = false
      }
    },
  },
  async created () {
    this.busy = true
    if (this.workspace) {
      this.unsubscribe = this.workspace.onChange((area, name) => {
        if (area === 'Working' && (!name || name.toLowerCase() === workingFile.toLowerCase())) {
          if (this.busy) {
            this.refreshPending = true
          } else if (!this.dirty) {
            this.reload()
          }
        }
      })
    }
    await this.loadCatalogue()
    await this.reload()
  },
  mounted () {
    this.observer = new ResizeObserver(this.fitGrid)
    for (const row of this.$el.querySelectorAll('.event-tools, .event-message')) {
      this.observer.observe(row)
    }
    window.addEventListener('resize', this.fitGrid)
    this.fitGrid()
  },
  beforeDestroy () {
    this.observer.disconnect()
    window.removeEventListener('resize', this.fitGrid)
    this.unsubscribe?.()
  },
  methods: {
    fitGrid () {
      if (this.active) {
        // Ignore slide transitions when measuring the space above the grid. A section further down Settings still gets a viewport-sized catalogue after scrolling to it.
        let top = 0
        for (let node = this.$refs.scroll; node; node = node.offsetParent) {
          top += node.offsetTop
        }
        this.gridHeight = Math.max(280, window.innerHeight - Math.min(440, top + 68))
      }
    },
    async loadCatalogue () {
      const database = this.database
      if (!database) {
        return
      }
      try {
        const [rows] = await database.query('SELECT EventTypeID, Description FROM DIM_EventType')
        if (database === this.database) {
          this.groups = eventGroups(rows)
          this.selected = new Set(this.ids.filter((id) => this.selected.has(id)))
          this.catalogueError = ''
        }
      } catch (error) {
        if (database === this.database) {
          this.catalogueError = `Could not read the event catalogue. Using the last available list. ${error.message}`
        }
      }
    },
    channelValue (key) {
      if (!this.selected.size) {
        return '—'
      }
      for (const id of this.selected) {
        if (this.palette[id][key] !== this.first[key]) {
          return 'Mixed'
        }
      }
      return this.first[key]
    },
    setHex (key, input) {
      if (!/^#?[\da-f]{6}$/i.test(input.value)) {
        input.value = this.channelValue(key)
        this.inputError = 'Enter six hexadecimal digits for the colour.'
        return
      }
      return this.paint(this.selected, { [key]: `#${input.value.slice(-6).toLowerCase()}` })
    },
    select (ids) {
      this.selected = new Set(ids)
      this.anchor = null
    },
    selectGroup (group, add) {
      const ids = group.events.map((event) => event.id)
      this.select(add ? [...this.selected, ...ids] : ids)
    },
    choose (id, event) {
      Object.assign(this, selectEvent(this.ids, this.selected, this.anchor, id, event))
    },
    openMenu (event, group, entry) {
      if (entry && !this.selected.has(entry.id)) {
        this.choose(entry.id, {})
      }
      this.menu = { open: false, x: event.clientX, y: event.clientY, group, entry }
      this.$nextTick(() => { this.menu.open = true })
    },
    copy (id) {
      this.copied = this.palette[id]
      this.inputError = ''
      this.notice = `Copied foreground ${this.copied.foreground} and background ${this.copied.background}.`
    },
    paintGroup (pair) {
      return this.paint(this.menu.group.events.map((event) => event.id), pair)
    },
    paint (ids, patch) {
      const colours = { ...this.palette }
      for (const id of ids) {
        colours[id] = { ...colours[id], ...patch }
      }
      this.colours = colours
      this.notice = ''
      return this.save()
    },
    resetAll () {
      if (window.confirm('Replace all event colours with the current theme colours?')) {
        this.colours = Object.fromEntries(this.ids.map((id) => [id, this.defaults]))
        this.notice = ''
        return this.save()
      }
    },
    async reload () {
      if (this.dirty && !window.confirm('Discard unsaved event colours and reload the working copy?')) {
        return
      }
      this.busy = true
      try {
        if (this.workspace) {
          const bytes = await this.workspace.read('Working', workingFile)
          if (!this.dirty && bytes && bytes.length === this.previous?.length && bytes.every((byte, i) => byte === this.previous[i])) {
            return
          }
          const result = bytes && importEvents(new TextDecoder().decode(bytes), this.ids, this.defaults)
          if (result?.skipped) {
            throw new Error(`${result.skipped} invalid rows. Import the file separately to review it.`)
          }
          this.previous = bytes
          this.colours = result ? result.colours : {}
          this.inputError = ''
          this.dirty = false
          this.saveError = ''
          this.notice = ''
        }
      } catch (error) {
        this.previous = undefined
        this.saveError = `Cannot load the working copy. Correct the file and reload, or export edits separately. ${error.message}`
      } finally {
        this.busy = false
      }
    },
    async save () {
      this.dirty = true
      this.inputError = ''
      if (!this.workspace || this.previous === undefined) {
        return
      }
      this.busy = true
      try {
        const bytes = new TextEncoder().encode(exportEvents(this.palette))
        await this.workspace.write('Working', workingFile, bytes, { previous: this.previous })
        this.previous = bytes
        this.dirty = false
        this.saveError = ''
      } catch (error) {
        this.saveError = `Cannot save the working copy. Export edits before reloading. ${error.message}`
      } finally {
        this.busy = false
      }
    },
    async readFile (event) {
      const [file] = event.target.files
      event.target.value = ''
      if (!file) {
        return
      }
      this.busy = true
      try {
        if (file.size > 8 * 1024 * 1024) {
          throw new Error('The event file exceeds 8 MiB.')
        }
        const result = importEvents(await file.text(), this.ids, this.defaults)
        const retained = Object.keys(result.colours).length - this.ids.length
        const summary = `${result.known} matching events, ${result.filled} using theme colours, ${result.skipped} invalid rows skipped.${retained ? ` Unlisted IDs retained: ${retained}.` : ''}`
        if ((this.dirty || this.previous || result.skipped) && !window.confirm(`${summary}\nReplace the current event colours?`)) {
          return
        }
        this.colours = result.colours
        this.notice = summary
        await this.save()
      } catch (error) {
        this.inputError = `Import failed. ${error.message}`
      } finally {
        this.busy = false
      }
    },
    download () {
      const name = 'Event Colors.csv'
      downloadText(exportEvents(this.palette), name, 'text/csv')
      this.inputError = ''
      this.notice = `Requested download: ${name} (${Object.keys(this.palette).length} rows).`
      if (!this.workspace) {
        this.dirty = false
      }
    },
    async canLeave () {
      return !this.busy && (!this.dirty || window.confirm('Leave without saving event colours?'))
    },
  },
}
</script>

<style scoped>
.event-tools, .event-colour, .event-heading, .event-row {
  display: flex;
  align-items: center;
  gap: 8px;
}
.event-tools { flex-wrap: wrap; }
.event-colour { gap: 4px; }
.event-colour input[type=color] { cursor: pointer; width: 40px; height: 32px; vertical-align: middle; }
.event-colour input[type=text] { width: 8ch; color: inherit; font-family: monospace; text-align: center; border-bottom: 1px solid currentColor; }
.event-colour input:disabled { cursor: default; opacity: .5; }
.event-message { min-height: 24px; padding-top: 4px; }
.event-scroll { overflow: auto; }
.event-grid {
  columns: 260px;
  column-gap: 20px;
  padding: 4px;
  user-select: none;
}
.event-group { break-inside: avoid; margin-bottom: 12px; }
.event-heading, .event-row { width: 100%; text-align: left; min-height: 28px; color: inherit; }
.event-heading { justify-content: space-between; font-weight: 500; padding: 4px; }
.event-row { gap: 4px; margin-bottom: 2px; }
.event-mark { width: 20px; flex: none; text-align: center; }
.event-sample { flex: 1; padding: 4px 8px; overflow-wrap: anywhere; }
.event-row:hover, .event-heading:hover, .event-row:focus-visible, .event-heading:focus-visible { outline: 2px solid currentColor; }
.event-row[aria-pressed=true] { box-shadow: inset 3px 0 currentColor; }
</style>
