<template>
  <div class="event-editor body-2">
    <div v-if="catalogueError" role="alert" class="warning--text">{{ catalogueError }}</div>
    <div v-if="saveError" role="alert" class="error--text">{{ saveError }}</div>
    <div v-if="inputError" role="alert" class="error--text"><v-icon small color="error">mdi-alert-circle</v-icon> {{ inputError }}</div>
    <div v-else-if="notice" role="status" class="mb-2">{{ notice }}</div>
    <div v-if="review" class="event-review">
      <div class="event-tools mb-2">
        <strong>{{ review.name }} → working colours</strong>
        <v-select v-if="!review.copy" v-model="mode" dense outlined hide-details class="event-scope" label="Import mode" :items="['Merge', 'Replace']" />
        <v-btn depressed small color="primary" @click="acceptReview">Accept changes</v-btn>
        <v-btn outlined small @click="cancelReview">Cancel</v-btn>
      </div>
      <div role="status">
        {{ review.known }} matching events, {{ differences.length }} colour differences.
        <template v-if="!review.copy">
          {{ review.filled }} omitted events {{ mode === 'Merge' ? 'keep their working colours' : 'take the current theme defaults' }}.
          {{ review.unlisted.length }} unlisted IDs retained from the CSV.
          <span v-if="removed.length">Replacement removes {{ removed.length }} other unlisted IDs.</span>
          {{ review.duplicates.length }} duplicate rows (last valid row wins), {{ review.skipped }} invalid lines skipped.
        </template>
        {{ dirty ? 'This changes the unsaved draft.' : 'The working file stays unchanged until saved.' }}
      </div>
      <details v-if="!review.copy && (review.filled || review.skipped || review.duplicates.length || review.unlisted.length || removed.length)" class="my-2">
        <summary>CSV details</summary>
        <div v-if="review.filled">Omitted event IDs: {{ omitted.join(', ') }}</div>
        <div v-if="review.skipped">Invalid lines: {{ examples(review.invalid) }}</div>
        <div v-if="review.duplicates.length">Duplicates: {{ examples(review.duplicates) }}</div>
        <div v-if="review.unlisted.length">Unlisted IDs retained: {{ examples(review.unlisted) }}. New or changed pairs: {{ unlistedChanges }}.</div>
        <div v-if="removed.length">Unlisted IDs removed: {{ examples(removed) }}</div>
      </details>
      <event-pairs :rows="rows" from="After acceptance" against="Current working colours" :source-kind="review.copy ? 'Copy' : 'CSV'" target-kind="Working" />
    </div>
    <div v-else-if="comparing">
      <div class="event-tools mb-2">
        <v-autocomplete v-model="sourceKey" dense outlined clearable hide-details label="From" :items="players" :disabled="reading" @change="clearChoices" />
        <v-autocomplete v-model="targetKey" dense outlined hide-details label="Compare with" :items="targets" :disabled="reading" @change="clearChoices" />
        <v-btn text small @click="closeComparison">Back to working colours</v-btn>
      </div>
      <div v-if="reading" role="status">Reading player races…</div>
      <div v-else-if="comparisonError" role="alert">
        {{ comparisonError }}
        <v-btn v-if="database" text small @click="openComparison">Retry</v-btn>
      </div>
      <div v-else-if="!players.length">No player races in the open save.</div>
      <div v-else>
        <div>Save snapshot: {{ saveName }}. Events without an override use the current theme for comparison.</div>
        <div v-if="!source">Choose a game and player race.</div>
        <div v-else-if="source.unavailable || target.unavailable" role="alert">Comparison unavailable. A palette contains invalid or repeated event colours.</div>
        <template v-else>
          <div class="event-tools my-2">
            <span role="status">{{ differences.length }} differences · {{ chosen.size }} selected</span>
            <v-btn small text :disabled="!differences.length" @click="selectDifferences">Select differences</v-btn>
            <v-btn small text :disabled="!chosen.size" @click="clearChoices">Clear</v-btn>
            <v-btn small outlined :disabled="!chosen.size" @click="previewCopy">Preview copy</v-btn>
            <v-btn small depressed color="primary" :disabled="!chosen.size" @click="downloadDifferences">Export differences ({{ chosen.size }})</v-btn>
          </div>
          <div>Selected pairs come from {{ source.text }}. Copying changes only the working colours. Export a CSV to import in Aurora.</div>
          <event-pairs :rows="rows" :from="source.text" :against="target.text" source-kind="Stored" :target-kind="targetKey === 'working' ? 'Working' : 'Stored'" :chosen="chosen" @toggle="toggleDifference" />
        </template>
      </div>
    </div>
    <div v-show="!review && !comparing">
      <div class="event-tools">
        <input ref="file" type="file" hidden accept=".csv,text/csv" @change="readFile">
        <v-btn outlined small :disabled="busy" @click="$refs.file.click()">Import CSV</v-btn>
        <v-btn outlined small :disabled="busy" @click="openComparison">Compare races</v-btn>
        <v-btn v-if="workspace" outlined small :disabled="!canSave" @click="save">{{ saveError ? 'Retry save' : 'Save working file' }}</v-btn>
        <v-btn v-if="workspace" text small :disabled="busy" @click="reload()">Reload file</v-btn>
        <v-btn text small :disabled="busy" @click="resetAll">Start from scratch</v-btn>
        <v-btn v-if="undo" text small :disabled="busy" @click="undoReview">Undo</v-btn>
        <v-select v-model="scope" dense outlined hide-details class="event-scope ml-auto" :items="scopes" label="Export rows" />
        <v-btn small depressed color="primary" :disabled="busy || !exportIds.length" @click="download">Export CSV</v-btn>
      </div>
      <div class="event-message" role="status">
        {{ status }}
        <span v-if="scope === 'Changed'">Compared with {{ baselineName }}. Default fills excluded.</span>
        Import the CSV in Aurora’s Events window to change a race.
      </div>
      <div class="event-tools my-2">
        <span aria-live="polite">{{ selected.size }} of {{ ids.length }} selected</span>
        <div v-for="(caption, key) in channels" :key="key" class="event-colour">
          <label>{{ caption }} <input type="color" :aria-label="caption" :value="first[key]" :disabled="!selected.size || busy" @change="paint(selected, { [key]: $event.target.value })"></label>
          <input type="text" :aria-label="`${caption} hex`" maxlength="7" :value="channelValue(key)" :disabled="!selected.size || busy" @change="setHex(key, $event.target)" @keydown.enter.prevent="$event.target.blur()">
        </div>
        <v-btn small text :disabled="!canCopy" @click="copy(firstId)">Copy</v-btn>
        <v-btn small text :disabled="!selected.size || !copied || busy" @click="paint(selected, copied)">Paste</v-btn>
        <v-btn small text :disabled="!selected.size || busy" @click="paint(selected, defaults)">Reset selected events</v-btn>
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
            <v-list-item :disabled="busy" @click="paint(selected, defaults)">Reset selected events ({{ selected.size }})</v-list-item>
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
  </div>
</template>

<script>
import { changedEvents, compareEvents, eventDefaults, eventGroups, exportEvents, importEvents, playerPalettes, selectEvent, workingFile } from '../../utilities/atm/events'
import { downloadText } from '../../utilities/download'
import EventPairs from './EventPairs.vue'

const sameFile = (bytes, previous) => bytes === previous || (bytes && bytes.length === previous?.length && bytes.every((byte, i) => byte === previous[i]))

export default {
  components: { EventPairs },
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
      baseline: {},
      baselineName: 'the initial theme defaults',
      baselineDefaults: null,
      savedDefaults: null,
      scope: 'Full',
      comparing: false,
      reading: false,
      players: [],
      comparisonError: '',
      sourceKey: null,
      targetKey: 'working',
      chosen: new Set(),
      review: null,
      mode: 'Merge',
      undo: null,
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
    events () {
      return this.groups.flatMap((group) => group.events)
    },
    ids () {
      return this.events.map((event) => event.id)
    },
    saveName () {
      return this.$store.state.databasePath?.split(/[\\/]/).pop() || 'open save'
    },
    targets () {
      return [{ value: 'working', text: 'Working colours', colours: this.colours }, ...this.players]
    },
    source () {
      return this.players.find((p) => p.value === this.sourceKey)
    },
    target () {
      return this.targets.find((p) => p.value === this.targetKey)
    },
    omitted () {
      return this.ids.filter((id) => !this.review.colours[id])
    },
    unlistedChanges () {
      return this.review.unlisted.filter((id) => {
        const previous = this.colours[id]
        const next = this.review.colours[id]
        return !previous || previous.foreground !== next.foreground || previous.background !== next.background
      }).length
    },
    proposed () {
      return this.mode === 'Merge' ? { ...this.colours, ...this.review.colours } : this.review.colours
    },
    removed () {
      if (this.mode === 'Merge') return []
      const listed = new Set(this.ids)
      return Object.keys(this.colours).filter((id) => !listed.has(Number(id)) && !this.proposed[id])
    },
    rows () {
      if (this.review) {
        const events = this.mode === 'Merge' ? this.events.filter(({ id }) => this.review.colours[id]) : this.events
        return compareEvents(events, this.proposed, this.colours, this.defaults, this.savedDefaults || this.defaults).sort((a, b) => b.different - a.different)
      }
      if (!this.source || this.source.unavailable || this.target.unavailable) return []
      const targetDefaults = this.targetKey === 'working' && this.savedDefaults ? this.savedDefaults : this.defaults
      return compareEvents(this.events, this.source.colours, this.target.colours, this.defaults, targetDefaults).sort((a, b) => b.different - a.different)
    },
    differences () {
      return this.rows.filter((row) => row.different)
    },
    changed () {
      return changedEvents(this.colours, this.baseline, this.ids, this.baselineDefaults || this.defaults)
    },
    scopes () {
      return [
        { text: `Full (${Object.keys(this.palette).length})`, value: 'Full' },
        { text: `Changed (${this.changed.length})`, value: 'Changed' },
        { text: `Selected (${this.selected.size})`, value: 'Selected' },
      ]
    },
    exportIds () {
      if (this.scope === 'Changed') return this.changed
      if (this.scope === 'Selected') return [...this.selected]
      return Object.keys(this.palette)
    },
    canSave () {
      return !!this.workspace?.writable && this.previous !== undefined && !this.busy && !this.review && !this.comparing && this.dirty
    },
    defaults () {
      return eventDefaults(this.theme.colors)
    },
    palette () {
      const palette = { ...this.colours }
      for (const id of this.ids) {
        palette[id] ??= this.savedDefaults || this.defaults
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
      if (this.dirty || this.saveError) return 'Working colours not saved.'
      return this.previous ? `Working file: ATM/${workingFile}.` : 'No working file. Using theme defaults.'
    },
  },
  watch: {
    database: 'loadCatalogue',
    defaults () {
      this.clearChoices()
    },
    busy (busy) {
      if (!busy && this.refreshPending) {
        this.refreshPending = false
        this.refreshFile()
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
          this.refreshFile()
        }
      })
    }
    this.ready = this.loadCatalogue().then(() => this.reload())
    await this.ready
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
    this.disposed = true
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
      this.closeComparison()
      this.select([])
      this.menu.open = false
      this.copied = null
      this.review = null
      this.undo = null
      this.notice = ''
      this.groups = eventGroups([])
      this.catalogueError = ''
      if (!database) {
        return
      }
      try {
        const [rows] = await database.query('SELECT EventTypeID, Description FROM DIM_EventType')
        if (database === this.database) {
          this.groups = eventGroups(rows)
        }
      } catch (error) {
        if (database === this.database) {
          this.catalogueError = `Could not read the event catalogue. Using the built-in list. ${error.message}`
        }
      }
    },
    async openComparison () {
      this.closeComparison()
      this.comparing = true
      this.inputError = this.notice = ''
      const database = this.database
      if (!database) {
        this.comparisonError = 'Open a save to compare player races.'
        return
      }
      this.reading = true
      const request = this.readRequest = Symbol('player palettes')
      try {
        const palettes = await playerPalettes(database)
        if (database === this.database && request === this.readRequest) this.players = palettes
      } catch {
        if (database === this.database && request === this.readRequest) this.comparisonError = 'Could not read the player palettes from this save.'
      } finally {
        if (request === this.readRequest) this.reading = false
      }
    },
    closeComparison () {
      this.readRequest = null
      this.comparing = this.reading = false
      this.players = []
      this.sourceKey = null
      this.targetKey = 'working'
      this.comparisonError = ''
      this.clearChoices()
    },
    clearChoices () {
      this.chosen = new Set()
    },
    selectDifferences () {
      this.chosen = new Set(this.differences.map(({ id }) => id))
    },
    toggleDifference (id) {
      const chosen = new Set(this.chosen)
      if (!chosen.delete(id)) chosen.add(id)
      this.chosen = chosen
    },
    chosenPairs () {
      return Object.fromEntries(this.differences.filter(({ id }) => this.chosen.has(id)).map(({ id, source }) => [id, source]))
    },
    previewCopy () {
      const colours = this.chosenPairs()
      const known = Object.keys(colours).length
      if (!known) return
      this.mode = 'Merge'
      this.review = { copy: true, name: `${this.saveName}: ${this.source.text}`, colours, known, duplicates: [], unlisted: [] }
    },
    examples (items) {
      return items.slice(0, 40).map((item) => item.line ? `ID ${item.id} on line ${item.line}` : item).join(', ') + (items.length > 40 ? ` and ${items.length - 40} more` : '')
    },
    acceptReview () {
      this.undo = { colours: this.colours, dirty: this.dirty, savedDefaults: this.savedDefaults }
      this.colours = this.proposed
      if (this.mode === 'Replace') this.savedDefaults = null
      this.notice = `Working colours updated from ${this.review.name}.`
      this.dirty = true
      this.review = null
      this.closeComparison()
    },
    cancelReview () {
      this.review = null
    },
    undoReview () {
      Object.assign(this, this.undo)
      this.undo = null
      this.notice = ''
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
      const colours = { ...this.colours }
      for (const id of ids) {
        colours[id] = { ...(colours[id] || this.savedDefaults || this.defaults), ...patch }
      }
      this.colours = colours
      this.undo = null
      this.dirty = true
      this.notice = this.inputError = ''
    },
    resetAll () {
      if (window.confirm('Replace all event colours with the current theme colours and remove unlisted IDs?')) {
        this.undo = { colours: this.colours, dirty: this.dirty }
        this.colours = Object.fromEntries(this.ids.map((id) => [id, this.defaults]))
        this.dirty = true
        this.notice = this.inputError = ''
      }
    },
    refreshFile () {
      if (this.busy) {
        this.refreshPending = true
      } else if (!this.dirty && !this.review && !this.comparing) {
        this.reload(true)
      }
    },
    async reload (automatic = false) {
      if (this.dirty && !window.confirm('Discard unsaved event colours and reload the working copy?')) {
        return
      }
      this.busy = true
      try {
        if (this.workspace) {
          const bytes = await this.workspace.read('Working', workingFile)
          if (automatic && sameFile(bytes, this.previous)) {
            return
          }
          const result = bytes && importEvents(new TextDecoder().decode(bytes), this.ids)
          if (result?.skipped) {
            throw new Error(`${result.skipped} invalid rows. Import the file separately to review it.`)
          }
          this.previous = bytes
          this.colours = result ? result.colours : {}
          this.savedDefaults = null
          this.undo = null
          this.baselineName = bytes ? `ATM/${workingFile} at last load` : 'the initial theme defaults'
          this.inputError = ''
          this.dirty = false
          this.saveError = ''
          this.notice = ''
        }
        this.baseline = this.colours
        this.baselineDefaults = this.defaults
      } catch (error) {
        this.previous = undefined
        this.saveError = `Cannot load the working copy. Correct the file and reload, or export edits separately. ${error.message}`
      } finally {
        this.busy = false
      }
    },
    async save () {
      if (!this.canSave) return
      this.inputError = ''
      this.busy = true
      try {
        const defaults = this.savedDefaults || this.defaults
        const bytes = new TextEncoder().encode(exportEvents(this.palette))
        await this.workspace.write('Working', workingFile, bytes, { previous: this.previous })
        this.previous = bytes
        this.savedDefaults = defaults
        this.undo = null
        this.notice = ''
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
        const database = this.database
        const text = await file.text()
        if (database === this.database) this.stageImport(text, file.name)
      } catch (error) {
        this.inputError = `Import failed. ${error.message}`
      } finally {
        this.busy = false
      }
    },
    stageImport (text, name) {
      const result = importEvents(text, this.ids)
      this.closeComparison()
      this.inputError = this.notice = ''
      this.mode = 'Merge'
      this.review = { ...result, name }
    },
    async portableEvents () {
      const { workspace, database, ready } = this
      await ready
      const available = () => !this.disposed && workspace === this.workspace && database === this.database && ready === this.ready && !this.busy && !this.refreshPending && !this.catalogueError && !this.saveError
      if (!available() || (workspace && this.previous === undefined)) throw new Error('Working event colours are unavailable. Check the event catalogue and working file before exporting.')
      if (workspace) {
        const { previous, colours } = this
        const bytes = await workspace.read('Working', workingFile)
        if (!available() || previous !== this.previous || colours !== this.colours || !sameFile(bytes, previous)) throw new Error('The event colours changed. Review the working file before exporting.')
      }
      return exportEvents(this.palette)
    },
    async importPortableEvents (csv) {
      await this.ready
      if (this.busy) throw new Error('Wait for the event file to finish loading or saving.')
      if ((this.dirty || this.review || this.comparing) && !window.confirm('Open the portable event palette for review? This closes the current comparison or review. Working edits stay in place until acceptance.')) return false
      this.stageImport(csv, 'Portable theme')
      return true
    },
    downloadDifferences () {
      const pairs = this.chosenPairs()
      this.exportCsv(pairs, Object.keys(pairs))
    },
    download () {
      this.exportCsv(this.palette, this.exportIds)
    },
    exportCsv (palette, ids) {
      if (!ids.length) return
      const name = 'Event Colors.csv'
      downloadText(exportEvents(palette, ids), name, 'text/csv')
      this.inputError = ''
      this.notice = `Requested download: ${name} (${ids.length} rows).`
    },
    async canLeave () {
      return !this.busy && ((!this.dirty && !this.review) || window.confirm('Discard the event colour draft or pending review?'))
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
.event-editor { overflow-wrap: anywhere; }
.event-tools .event-scope { flex: 0 1 176px; }
.event-tools .v-autocomplete { flex: 1 1 240px; min-width: 0; }
.event-review summary { cursor: pointer; }
.event-colour { gap: 4px; }
.event-colour input[type=color] { cursor: pointer; width: 40px; height: 32px; vertical-align: middle; }
.event-colour input[type=text] { width: 8ch; color: inherit; font-family: monospace; text-align: center; border-bottom: 1px solid currentColor; }
.event-colour input:disabled { cursor: default; opacity: .5; }
.event-message { min-height: 24px; padding-top: 4px; }
.event-scroll { overflow: auto; }
.event-grid {
  columns: max(240px, 16em);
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
