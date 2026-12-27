<template>
  <div class="medals" :aria-busy="busy" @keydown.esc="closeMenu">
    <div v-if="error" role="alert" class="error--text">{{ error }}</div>
    <div v-if="notice" role="status">{{ notice }}</div>
    <div v-if="!workspace">Export the CSV to keep medal edits. Saving a working set requires the game folder.</div>
    <div v-if="linked" class="line">
      <strong>{{ linked.label }}</strong>
      <span><template v-if="workspace">Ribbon changes replace game images. </template>Import a CSV in Aurora to add medals with edited details.</span>
      <v-btn small outlined :disabled="busy" @click="linked = null">Unlink game</v-btn>
    </div>
    <div class="line">
      <v-autocomplete v-model="player" :items="players" item-text="label" item-value="key" label="Game and player race" return-object dense outlined hide-details class="player" :disabled="busy || !players.length" />
      <v-btn small outlined :disabled="busy || !player" @click="run(fromGame)">Read medals from game</v-btn>
      <v-btn small outlined :disabled="busy || !conditions.length" @click="generateNames = true">Generate names</v-btn>
      <input ref="csv" type="file" accept=".csv,text/csv" hidden @change="importCSV">
      <v-btn small outlined :disabled="busy || !conditions.length" @click="$refs.csv.click()">Import CSV</v-btn>
      <v-btn small outlined :disabled="busy || !conditions.length" @click="run(exportCSV)">Export CSV</v-btn>
      <template v-if="workspace">
        <v-btn small outlined :disabled="busy || !conditions.length" @click="run(save)">Save working set</v-btn>
        <v-btn small text :disabled="busy" @click="run(reload)">Reload</v-btn>
      </template>
      <span v-if="dirty">Unsaved changes</span>
    </div>
    <div v-if="conditions.length" class="desk" :inert="busy ? '' : null">
      <section>
        <div class="line">
          <h3>Active medals</h3>
          <span>{{ selected.length }} of {{ conditions.length }} selected</span>
          <v-btn small text @click="selected = conditions.map(c => c.id)">Select all</v-btn>
          <v-btn small outlined :disabled="!selected.length" @click="showMenu($event, 'active')">Medal actions</v-btn>
        </div>
        <div class="roster scroll">
          <div v-for="group in groups" :key="group.name">
            <button type="button" class="heading" @click="selectGroup(group, $event)" @contextmenu.prevent="groupMenu(group, $event)">{{ group.name }} · {{ group.rows.length }}</button>
            <div v-for="part in group.sections" :key="part.name">
              <button v-if="part.rows.length > 1" type="button" class="heading sub" @click="selectGroup(part, $event)" @contextmenu.prevent="groupMenu(part, $event)">{{ part.name }}</button>
              <button v-for="row in part.rows" :key="row.id" type="button" :data-condition="row.id" :aria-pressed="selected.includes(row.id)" class="award" @click="select(row.id, $event)" @contextmenu.prevent="context(row.id, $event)" @dblclick="quick(row.id, $event)" @dragover.prevent @drop.prevent="drop(row.id, $event)">
                <medal-picture :workspace="workspace" :file="awards[row.id].file" :revision="revision" />
                <span>
                  <strong>{{ awards[row.id].name || 'Unnamed' }}</strong> {{ awards[row.id].abbreviation }}
                  <span class="condition">{{ row.description }}<template v-if="linked"> · {{ linked.awards[row.id] ? 'In game' : 'Not in game' }}</template></span>
                  <span v-if="workspace" class="condition filename">{{ awards[row.id].file }}</span>
                </span>
                <span class="points">{{ awards[row.id].points }} pt<template v-if="awards[row.id].multiple"> · repeat</template></span>
              </button>
            </div>
          </div>
        </div>
        <div v-if="current" class="details">
          <div class="line">
            <v-text-field :value="current.name" class="wide" dense outlined hide-details label="Medal name" @input="edit('name', $event)" />
            <v-text-field :value="current.abbreviation" class="short" dense outlined hide-details label="Abbreviation" @input="edit('abbreviation', $event)" />
            <v-text-field :value="current.points" class="amount" dense outlined hide-details label="Points" type="number" step="1" @input="edit('points', $event)" />
          </div>
          <div class="line">
            <v-text-field :value="current.description" class="wide" dense outlined hide-details label="Description" @input="edit('description', $event)" />
            <v-text-field :value="current.file" class="wide" dense outlined hide-details label="Ribbon file" :readonly="!!linked && !!linked.awards[selected[0]]" @change="edit('file', $event.trim())" />
            <v-checkbox :input-value="current.multiple" dense hide-details class="ma-0 flex-grow-0" label="Multiple awards" @change="edit('multiple', $event)" />
          </div>
        </div>
        <div class="line">
          <v-btn small text :disabled="!selected.length" @click="rename(selected)">New name</v-btn>
          <v-btn small text :disabled="!nameUndo" @click="undoNames">Undo names</v-btn>
          <v-btn small text :disabled="!selected.length" @click="reset(selected)">Reset to defaults</v-btn>
        </div>
      </section>
      <section>
        <div class="line">
          <h3>{{ workspace ? 'Available medals' : 'Medal generator' }}</h3>
          <v-btn v-if="workspace" small outlined @click="openGenerator">Medal generator</v-btn>
          <v-btn v-else small outlined @click="run(downloadRibbon)">Download PNG</v-btn>
          <v-btn v-if="workspace" small text :disabled="!picked.length" @click="showMenu($event, 'available')">Ribbon actions</v-btn>
        </div>
        <template v-if="workspace">
          <div class="scroll bank">
            <div v-for="shelf in shelves" :key="shelf.area">
              <div class="heading">{{ shelf.label }} · {{ shelf.files.length }}</div>
              <div class="rack">
                <button v-for="item in shelf.files" :key="item.key" type="button" :data-ribbon="item.key" class="ribbon" :aria-pressed="picked.includes(item.key)" :aria-label="usage(item)" :class="{ assigned: marked.has(item.key) }" draggable="true" @mouseenter="hoveredItem = item" @mouseleave="hoveredItem = null" @focus="focusedItem = item" @blur="focusedItem = null" @dragstart="drag(item, $event)" @click="select(item.key, $event, true)" @contextmenu.prevent="context(item.key, $event, true)" @dblclick="quick(item.key, $event, true)">
                  <medal-picture :workspace="workspace" :area="item.area" :file="item.file" :revision="revision" />
                  <span class="tile-name">{{ item.file }}</span>
                </button>
              </div>
            </div>
          </div>
          <div class="line">
            <v-btn small outlined :disabled="picked.length !== 1 || !selected.length" @click="use(chosen[0])">Use for selected medals</v-btn>
            <v-btn small text :disabled="!owners.length" @click="goToMedals">Go to medal</v-btn>
          </div>
          <div v-if="inspection" class="inspection">{{ usage(inspection) }}</div>
          <div v-else-if="!items.length">No PNG files in the folder. Generate ribbons or add images.</div>
        </template>
        <template v-else>
          <div class="mt-2">Open the game folder to see available ribbons and favourites.</div>
          <ribbon-generator v-model="preview" />
        </template>
      </section>
    </div>
    <v-menu v-model="menu.open" :position-x="menu.x" :position-y="menu.y" absolute offset-y>
      <v-list v-if="menu.open" v-focus-actions dense @keydown.native.esc.prevent.stop="closeMenu">
        <v-list-item v-for="item in actions" :key="item.name" :disabled="item.disabled" @click="item.action()">
          <v-list-item-title>{{ item.name }}</v-list-item-title>
        </v-list-item>
      </v-list>
    </v-menu>
    <v-dialog v-model="generateNames" max-width="440">
      <v-card>
        <v-card-title>Generate names and abbreviations</v-card-title>
        <v-card-text>Choose which medals to rename. A medal named after its condition counts as unnamed.</v-card-text>
        <v-card-actions class="line">
          <v-btn text @click="generateNames = false">Cancel</v-btn>
          <v-btn text :disabled="!unnamed.length" @click="rename(unnamed)">Unnamed ({{ unnamed.length }})</v-btn>
          <v-btn outlined @click="rename(conditions.map(c => c.id))">All medals</v-btn>
        </v-card-actions>
      </v-card>
    </v-dialog>
    <v-dialog :value="!!editor" max-width="1120" persistent>
      <v-card v-if="editor">
        <v-card-title>{{ editor.file ? `Edit ${editor.file}` : 'Medal generator' }}</v-card-title>
        <v-card-text>
          <div v-if="editor.targets.length > 1">Only new devices apply to all {{ editor.targets.length }} ribbons. Each keeps its colours and layout.</div>
          <div :inert="busy ? '' : null"><ribbon-generator v-model="editor.design" :source="editor.source" :devices-only="editor.targets.length > 1" /></div>
          <div v-if="!editor.file && workspace" class="line mt-4">
            <v-text-field v-model.number="count" type="number" min="1" max="500" dense outlined hide-details label="Ribbons to generate" style="max-width: 180px" :disabled="busy" />
            <v-checkbox v-model="replace" dense hide-details class="ma-0" label="Replace unused images first" :disabled="busy" />
          </div>
          <div v-if="error" role="alert" class="error--text">{{ error }}</div>
          <div v-if="busy" role="status">{{ notice }}</div>
        </v-card-text>
        <v-card-actions>
          <v-spacer />
          <v-btn text :disabled="busy" @click="editor = null">Close</v-btn>
          <v-btn v-if="workspace" outlined :disabled="busy || !editor.design || (!editor.file && !validCount) || (editor.targets.length > 1 && !editor.design.devices.length)" @click="run(applyEditor)">{{ editor.file ? 'Apply changes' : 'Generate PNG files' }}</v-btn>
        </v-card-actions>
      </v-card>
    </v-dialog>
    <v-dialog :value="!!question" max-width="540" @input="answer(false)">
      <v-card v-if="question">
        <v-card-title>{{ question.title }}</v-card-title>
        <v-card-text style="white-space: pre-line; overflow-wrap: anywhere">{{ question.message }}</v-card-text>
        <v-card-actions>
          <v-spacer />
          <v-btn text @click="answer(false)">Cancel</v-btn>
          <v-btn outlined @click="answer(true)">{{ question.action }}</v-btn>
        </v-card-actions>
      </v-card>
    </v-dialog>
  </div>
</template>

<script>
import { downloadText } from '../../utilities/download'
import { gameMedals, medalConditionsSQL, medalCSV, medalDefaults, medalFile, medalGroups, medalNames, medalPlayersSQL, playerMedalsSQL, readMedals } from '../../utilities/atm/medals'
import { ribbonBytes, ribbonHistory, ribbonKey, ribbonOrder, sameRibbon, writeRibbons } from '../../utilities/atm/medals-files'
import { assignRibbon, editRibbons, generateMedals, openDesign } from '../../utilities/atm/medals-ribbons'
import { generateRibbon, ribbonPNG } from '../../utilities/atm/ribbons'
import { focusFirst } from '../page/focus-first'
import RibbonGenerator from './RibbonGenerator.vue'
import MedalPicture from './MedalPicture.vue'

const decoder = new TextDecoder()
const workingFile = 'Medals.csv'
const imageKey = (area, file) => `${area}/${ribbonKey(file)}`
const png = (file) => /\.png$/i.test(file) && medalFile(file)
const byId = (rows, get) => Object.fromEntries(rows.map((row) => [row.id, get(row)]))

export default {
  components: { RibbonGenerator, MedalPicture },
  directives: {
    focusActions: {
      inserted (element) {
        const observer = new IntersectionObserver(([entry]) => {
          if (entry.isIntersecting) {
            observer.disconnect()
            focusFirst(element, ['[tabindex="0"]'])
          }
        })
        element.actionsObserver = observer
        observer.observe(element)
      },
      unbind (element) {
        element.actionsObserver.disconnect()
      },
    },
  },
  props: {
    workspace: { type: Object, default: null },
    active: Boolean,
  },
  data () {
    return {
      error: '',
      notice: '',
      busy: false,
      dirty: false,
      question: null,
      groups: [],
      awards: {},
      defaults: {},
      nameUndo: null,
      generateNames: false,
      players: [],
      player: null,
      linked: null,
      selected: [],
      picked: [],
      hoveredItem: null,
      focusedItem: null,
      copied: null,
      menu: { open: false, x: 0, y: 0, kind: '', group: null },
      shelves: [],
      revision: 0,
      editor: null,
      preview: this.workspace ? null : generateRibbon(),
      count: 48,
      replace: false,
    }
  },
  computed: {
    database () { return this.$store.state.database },
    conditions () { return this.groups.flatMap((group) => group.rows) },
    current () { return this.selected.length === 1 ? this.awards[this.selected[0]] : null },
    unnamed () { return this.conditions.filter((c) => !this.awards[c.id].name.trim() || this.awards[c.id].name === c.description.replace(/,/g, '')).map((c) => c.id) },
    items () { return this.shelves.flatMap((shelf) => shelf.files) },
    chosen () { return this.items.filter((item) => this.picked.includes(item.key)) },
    marked () { return new Set(this.selected.map((id) => imageKey('Medals', this.awards[id].file))) },
    owners () { return this.conditions.filter((c) => this.picked.includes(imageKey('Medals', this.awards[c.id].file))) },
    validCount () { return Number.isInteger(this.count) && this.count > 0 && this.count <= 500 },
    inspection () { return this.hoveredItem || this.focusedItem || (this.chosen.length === 1 && this.chosen[0]) },
    assignments () {
      const result = new Map()
      for (const { file, name } of Object.values(this.awards)) {
        const key = imageKey('Medals', file)
        if (!result.has(key)) {
          result.set(key, [])
        }
        result.get(key).push(name)
      }
      return result
    },
    actions () {
      const { group, kind } = this.menu
      const actions = []
      const add = (name, action, disabled = false) => actions.push({ name, action, disabled })
      if (kind === 'group') {
        const ids = group.rows.map((c) => c.id)
        add(`Select ${group.name}`, () => { this.selected = ids })
        add('Add to selection', () => this.selectGroup(group, { ctrlKey: true }))
        add('Paste ribbon to group', () => this.use(this.copied, ids), !this.copied)
        add('Reset group to defaults', () => this.reset(ids))
        return actions
      }
      const active = kind === 'active'
      const targets = active ? this.selected.map((id) => ({ id, file: this.awards[id].file })) : this.chosen
      if (!targets.length) {
        return actions
      }
      if (active) {
        add('Copy ribbon', () => { this.copied = { file: targets[0].file, area: 'Medals' } }, targets.length !== 1)
        add('Paste ribbon', () => this.use(this.copied), !this.copied)
        add('New name', () => this.rename(this.selected))
        add('Undo names', this.undoNames, !this.nameUndo)
        add('Reset to defaults', () => this.reset(this.selected))
      } else {
        add('Use for selected medals', () => this.use(targets[0]), targets.length !== 1 || !this.selected.length)
        add('Go to medal', this.goToMedals, !this.owners.length)
      }
      const favorites = targets.filter((t) => t.area === 'Favorites')
      if (favorites.length) {
        add('Remove from favourites', () => this.run(() => this.removeFavorites(favorites)))
      } else if (this.workspace && targets.every((t) => png(t.file))) {
        add('Randomize colours', () => this.modify(targets, 'recolour'))
        add('Re-roll ribbon', () => this.modify(targets, 'reroll'))
        add('Devices and ribbon editor', () => this.run(() => this.openEditor(targets)))
        add('Set as favourite', () => this.run(() => this.favorite(targets)))
        add('Undo ribbon edit', () => this.run(() => this.undo(targets)), !targets.some((t) => this.history.canUndo(t.file)))
      }
      return actions
    },
  },
  watch: {
    database () {
      this.linked = this.player = null
      this.players = []
      this.loadPlayers()
    },
    active (active) {
      if (active && this.stale) {
        this.refresh()
      }
    },
  },
  created () {
    this.history = ribbonHistory()
    this.run(this.initialize)
    this.loadPlayers()
    this.unsubscribe = this.workspace?.onChange((area) => {
      if (area === 'Medals' || area === 'Favorites') {
        this.stale = true
        if (this.active && !this.busy) {
          this.refresh()
        }
      }
    })
  },
  beforeDestroy () {
    this.disposed = true
    this.unsubscribe?.()
    this.answer(false)
  },
  methods: {
    async run (operation) {
      if (this.busy) {
        return
      }
      this.error = this.notice = ''
      this.busy = true
      try {
        await operation()
      } catch (error) {
        this.error = error.message
      } finally {
        this.busy = false
        if (this.stale && this.active) {
          this.refresh()
        }
      }
    },
    ask (title, message, action) {
      return new Promise((resolve) => { this.question = { title, message, action, resolve } })
    },
    answer (result) {
      this.question?.resolve(result)
      this.question = null
    },
    async canLeave () {
      if (this.busy || this.question) {
        return false
      }
      return (!this.dirty && !this.editor) || await this.ask('Discard changes?', 'Unsaved medal edits and the open ribbon preview will be lost.', 'Discard')
    },
    async initialize () {
      const [rows] = this.database ? await this.database.query(medalConditionsSQL) : [[]]
      const native = await this.workspace?.read('Medals', 'medals.csv')
      const saved = await this.workspace?.read('Working', workingFile)
      const groups = medalGroups(rows.length ? rows : undefined)
      const conditions = groups.flatMap((group) => group.rows)
      this.defaults = medalDefaults(conditions, native && decoder.decode(native))
      this.groups = groups
      this.previous = saved
      this.take(saved ? readMedals(decoder.decode(saved), conditions) : { awards: this.defaults }, false)
      this.selected = [conditions[0].id]
      await this.refresh()
    },
    async loadPlayers () {
      const db = this.database
      if (!db) {
        return
      }
      try {
        const [players] = await db.query(medalPlayersSQL)
        if (db === this.database) {
          this.players = players.map((p) => ({ ...p, key: `${p.GameID}:${p.RaceID}`, label: `${p.GameName} · ${p.RaceName} (${p.medals})` }))
          const { GameID, RaceID } = this.$store.state
          this.player = this.players.find((p) => p.GameID === GameID && p.RaceID === RaceID) || this.players[0] || null
        }
      } catch (error) {
        if (db === this.database) {
          this.error = error.message
        }
      }
    },
    async refresh () {
      if (!this.workspace || this.disposed) {
        return
      }
      this.stale = false
      const request = this.request = Symbol('refresh')
      try {
        const shelves = await Promise.all(['Favorites', 'Medals'].map(async (area) => {
          const names = await this.workspace.list(area)
          const files = names.filter(png).sort(ribbonOrder).map((file) => ({ area, file, key: imageKey(area, file) }))
          return { area, label: area === 'Favorites' ? 'Favourite medals' : 'Medals folder', files }
        }))
        if (request === this.request) {
          this.shelves = shelves
          this.picked = this.picked.filter((key) => this.items.some((item) => item.key === key))
          this.revision++
          if (this.generated) {
            const file = this.generated
            this.generated = null
            this.$nextTick(() => this.$el.querySelector(`[data-ribbon="${CSS.escape(file)}"]`)?.scrollIntoView({ block: 'nearest' }))
          }
        }
      } catch (error) {
        this.error = error.message
      }
    },
    async reload () {
      if (!this.dirty || await this.ask('Reload working set?', 'Discard the unsaved medal details and assignments?', 'Reload')) {
        await this.initialize()
      }
    },
    async save () {
      const csv = medalCSV(this.awards, this.conditions)
      const bytes = new TextEncoder().encode(csv)
      await this.workspace.write('Working', workingFile, bytes, { previous: this.previous })
      this.previous = bytes
      this.dirty = false
      this.notice = 'Saved ATM/Medals.csv. Import the file in Aurora to add the medals to a race.'
    },
    take ({ awards, skipped = 0, duplicates = 0 }, dirty = true) {
      const count = Object.keys(awards).length
      if (dirty && !count) {
        throw new Error('No medals matched the known conditions.')
      }
      this.awards = byId(this.conditions, (c) => ({ ...(awards[c.id] || this.defaults[c.id]) }))
      this.nameUndo = this.linked = null
      this.dirty = dirty
      if (dirty || skipped || duplicates) {
        this.notice = `${count} conditions loaded, ${this.conditions.length - count} filled from defaults. ${skipped} invalid or unassigned entries skipped. ${duplicates} duplicate assignments replaced by the last entry.`
      }
    },
    async fromGame () {
      const db = this.database
      const player = this.player
      if (!await this.ask('Read medals from game?', `Replace the working list with ${player.label}? Ribbon edits can change the images the game uses. The database stays read-only.`, 'Read medals')) {
        return
      }
      const [rows] = await db.query(playerMedalsSQL(player))
      if (this.database !== db) {
        return
      }
      const result = gameMedals(rows, this.conditions)
      this.take(result)
      this.linked = { ...result, label: player.label }
    },
    importCSV (event) {
      const file = event.target.files[0]
      event.target.value = ''
      if (file) {
        this.run(async () => {
          const result = readMedals(await file.text(), this.conditions)
          if (!this.dirty || await this.ask('Replace working set?', 'Discard unsaved medal details and assignments?', 'Import')) {
            this.take(result)
          }
        })
      }
    },
    async exportCSV () {
      const csv = medalCSV(this.awards, this.conditions)
      if (this.workspace) {
        const files = new Set((await this.workspace.list('Medals')).map(ribbonKey))
        const missing = Object.values(this.awards).filter((a) => !files.has(ribbonKey(a.file)))
        if (missing.length && !await this.ask('Missing ribbons', `Aurora stops importing at a missing file. ${missing.length} medals need images:\n${missing.map((a) => a.file).join(', ')}`, 'Export anyway')) {
          return
        }
      }
      downloadText(csv, workingFile, 'text/csv')
      if (!this.workspace) {
        this.dirty = false
      }
      this.notice = 'Import the CSV in Aurora to add medals. Existing medals stay unchanged.'
    },
    edit (field, value) {
      this.current[field] = typeof value === 'string' ? value.replace(/,/g, '') : value
      this.changed()
    },
    changed () {
      this.dirty = true
      this.notice = this.error = ''
    },
    rename (ids) {
      this.generateNames = false
      this.nameUndo = {}
      const edits = medalNames(this.conditions, this.awards, ids)
      for (const id of ids) {
        const { name, abbreviation } = this.awards[id]
        this.nameUndo[id] = { name, abbreviation }
        Object.assign(this.awards[id], edits[id])
      }
      this.changed()
    },
    undoNames () {
      for (const [id, fields] of Object.entries(this.nameUndo)) {
        Object.assign(this.awards[id], fields)
      }
      this.nameUndo = null
      this.changed()
    },
    reset (ids) {
      for (const id of ids) {
        this.$set(this.awards, id, { ...this.defaults[id] })
      }
      this.nameUndo = this.linked = null
      this.changed()
    },
    selectGroup (group, event) {
      const ids = group.rows.map((row) => row.id)
      this.selected = event.ctrlKey || event.metaKey ? [...new Set([...this.selected, ...ids])] : ids
      this.anchor = ids[0]
    },
    select (id, event, available = false) {
      const key = available ? 'picked' : 'selected'
      const anchor = available ? 'fileAnchor' : 'anchor'
      const prior = this[key]
      const add = event.ctrlKey || event.metaKey
      if (event.shiftKey && this[anchor] != null) {
        const list = available ? this.items.map((item) => item.key) : this.conditions.map((row) => row.id)
        const a = list.indexOf(this[anchor])
        const b = list.indexOf(id)
        if (a >= 0) {
          const range = list.slice(Math.min(a, b), Math.max(a, b) + 1)
          this[key] = add ? [...new Set([...prior, ...range])] : range
          return
        }
      }
      this[anchor] = id
      this[key] = add ? (prior.includes(id) ? prior.filter((value) => value !== id) : [...prior, id]) : [id]
    },
    showMenu (event, kind, group = null) {
      const rect = event.currentTarget.getBoundingClientRect()
      this.menu = { open: true, x: event.clientX || rect.left, y: event.clientY || rect.bottom, kind, group }
      this.activator = event.currentTarget
    },
    closeMenu () {
      if (this.menu.open) {
        this.menu.open = false
        this.activator.focus({ preventScroll: true })
      }
    },
    groupMenu (group, event) { this.showMenu(event, 'group', group) },
    context (id, event, available = false) {
      if (!(available ? this.picked : this.selected).includes(id)) {
        this.select(id, {}, available)
      }
      this.showMenu(event, available ? 'available' : 'active')
    },
    usage (item) {
      const names = this.assignments.get(item.key)
      return names ? `${item.file}: ${names.join(', ')}` : item.file
    },
    goToMedals () {
      this.selected = this.owners.map((row) => row.id)
      this.$el.querySelector(`[data-condition="${this.selected[0]}"]`)?.focus()
    },
    drag (item, event) { event.dataTransfer.setData('application/x-medal', item.key) },
    drop (id, event) {
      const item = this.items.find((item) => item.key === event.dataTransfer.getData('application/x-medal'))
      if (item) {
        if (!this.selected.includes(id)) {
          this.selected = [id]
        }
        this.use(item)
      }
    },
    quick (id, _event, available = false) {
      const item = available ? this.items.find((item) => item.key === id) : { id, file: this.awards[id].file }
      if (this.workspace && item.area !== 'Favorites' && png(item.file)) {
        this.modify([item], 'recolour')
      }
    },
    async applyFiles (changes) {
      const replaced = changes.filter((change) => change.before)
      if (replaced.length) {
        const refs = new Set((await this.workspace.references('Medals')).map(ribbonKey))
        const used = replaced.filter((c) => refs.has(ribbonKey(c.file)))
        if (used.length) {
          const affected = used.map(({ file }) => [file, ...new Set(this.linked?.users[ribbonKey(file)] || [])].join(' · '))
          if (!await this.ask('Replace game ribbons?', `All games and races sharing these files will show the new images. The database stays unchanged.\n\n${affected.join('\n')}`, 'Replace images')) {
            return null
          }
        }
        for (const change of replaced) {
          change.unused = !refs.has(ribbonKey(change.file))
        }
      }
      this.stale = true
      return await writeRibbons(this.workspace, changes)
    },
    async applyPlan ({ edits, changes, swap }) {
      const written = await this.applyFiles(changes)
      if (!written) {
        return false
      }
      this.history.record(written, swap)
      if (Object.keys(edits).length) {
        for (const [id, file] of Object.entries(edits)) {
          this.awards[id].file = file
        }
        this.changed()
      }
      this.notice = `${written.length} ribbon files written. ${Object.keys(edits).length} assignments changed.`
      return true
    },
    use (item, ids = this.selected) {
      this.run(async () => {
        if (!this.workspace) {
          this.linked = null
          for (const id of ids) {
            this.awards[id].file = item.file
          }
          this.changed()
        } else {
          await this.applyPlan(await assignRibbon(this.workspace, this.awards, ids, this.linked, item))
        }
      })
    },
    modify (targets, operation) {
      this.run(async () => this.applyPlan(await editRibbons(this.workspace, this.awards, this.linked, targets, operation)))
    },
    async undo (targets) {
      await this.history.undo(targets.map((t) => t.file), this.applyFiles)
    },
    async favorite (targets) {
      this.stale = true
      const files = new Set((await this.workspace.list('Favorites')).map(ribbonKey))
      for (const file of new Set(targets.map((t) => t.file))) {
        const bytes = await ribbonBytes(this.workspace, file)
        let name = file
        let index = 1
        while (files.has(ribbonKey(name))) {
          if (sameRibbon(bytes, await this.workspace.read('Favorites', name))) {
            break
          }
          name = `${file.slice(0, -4)}-${++index}.png`
        }
        if (!files.has(ribbonKey(name))) {
          await this.workspace.write('Favorites', name, bytes, { createOnly: true })
          files.add(ribbonKey(name))
        }
      }
    },
    async removeFavorites (targets) {
      if (await this.ask('Remove favourites?', targets.map((t) => t.file).join(', '), 'Remove')) {
        this.stale = true
        for (const { file } of targets) {
          const previous = await ribbonBytes(this.workspace, file, 'Favorites')
          await this.workspace.remove('Favorites', file, { previous })
        }
      }
    },
    async downloadRibbon () {
      downloadText(await ribbonPNG(this.preview), 'Ribbon.png', 'image/png')
    },
    openGenerator () {
      this.error = ''
      this.editor = { targets: [], design: generateRibbon(), source: null }
    },
    async openEditor (targets) {
      const file = targets[0].file
      const source = await ribbonBytes(this.workspace, file)
      const design = openDesign(source)
      if (targets.length > 1) {
        design.devices = []
      }
      this.editor = { targets, file, source, design }
    },
    async applyEditor () {
      const { targets, design } = this.editor
      if (targets.length) {
        const plan = await editRibbons(this.workspace, this.awards, this.linked, targets, 'edit', this.editor)
        if (!await this.applyPlan(plan)) {
          return
        }
      } else {
        if (this.replace && !await this.ask('Replace unused images?', 'Replace unassigned PNG files in numerical order, then add new files. Game references and favourites are protected.', 'Generate')) {
          return
        }
        this.stale = true
        const first = await generateMedals(this.workspace, this.awards, design, this.count, this.replace, this.history, (done, replaced) => { this.notice = `${done} of ${this.count} ribbons written, ${replaced} replaced.` })
        this.generated = imageKey('Medals', first)
        this.picked = [this.generated]
      }
      this.editor = null
    },
  },
}
</script>

<style scoped>
.medals { display: grid; gap: 12px; font-size: calc(13px * var(--ae-font-scale)); }
.line { display: flex; align-items: center; flex-wrap: wrap; gap: 8px; }
.player { max-width: 24rem; min-width: min(100%, 16rem); }
.desk { display: grid; grid-template-columns: minmax(0, 3fr) minmax(0, 2fr); gap: 20px; }
section { min-width: 0; }
strong, h3, .heading { font-weight: 500; }
h3 { font-size: calc(16px * var(--ae-font-scale)); margin-right: auto; }
.scroll { height: clamp(264px, 42vh, 640px); overflow: auto; margin: 8px 0 12px; border-block: 1px solid var(--ae-border); }
.ribbon-editor { margin-top: 12px; }
.heading { display: block; width: 100%; text-align: left; padding: 8px; background: var(--ae-track-soft); }
.sub { background: transparent; padding: 12px 8px 4px; }
.award { display: grid; align-items: center; gap: 12px; grid-template-columns: minmax(68px, 18%) 1fr auto; width: 100%; padding: 6px 8px; text-align: left; overflow-wrap: anywhere; border-bottom: 1px solid var(--ae-border); }
.points { font-variant-numeric: tabular-nums; }
.condition { display: block; font-size: calc(12px * var(--ae-font-scale)); }
.inspection { overflow-wrap: anywhere; }
.filename { color: var(--ae-muted); }
.details { display: grid; gap: 12px; margin-bottom: 8px; }
.details .wide { flex: 1 1 200px; min-width: 0; }
.details .short { flex: 0 1 144px; }
.details .amount { flex: 0 1 104px; }
.tile-name { display: block; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.rack { display: grid; grid-template-columns: repeat(auto-fill, minmax(108px, 1fr)); gap: 8px; padding: 8px 4px; }
.ribbon { padding: 4px; overflow-wrap: anywhere; min-width: 0; font-size: calc(12px * var(--ae-font-scale)); }
.ribbon.assigned { text-decoration: underline; text-underline-offset: 3px; }
button:hover { background-color: var(--ae-track-soft); }
button[aria-pressed="true"] { background: color-mix(in srgb, var(--ae-primary) 16%, transparent); box-shadow: inset 3px 0 var(--ae-primary); }
button:focus-visible { outline: 2px solid currentColor; outline-offset: -2px; }
@media (max-width: 1100px) {
  .desk { grid-template-columns: minmax(0, 1fr); }
}
@media (max-height: 780px) {
  .scroll { height: 32vh; min-height: 208px; }
}
@media (max-width: 720px) {
  .award { grid-template-columns: 68px minmax(0, 1fr); }
  .points { grid-column: 2; }
}
</style>
