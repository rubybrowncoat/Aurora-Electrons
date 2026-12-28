<template>
  <div class="game-images body-2">
    <div v-if="!workspace">{{ desktop ? 'Connect an Aurora folder to inspect flags, race portraits, medals, ships and stations.' : 'Game pictures are available in the desktop app.' }}</div>
    <template v-else>
      <div class="image-tools">
        <v-btn small outlined :disabled="busy" data-images-repairs @click="toggleRepairs">Review repairs ({{ plans.length }})</v-btn>
        <v-btn small text :disabled="(!automatic && (busy || !workspace.writable)) || !!question" :aria-pressed="String(automatic)" data-images-auto @click="toggleAutomatic">Automatic repairs: {{ automatic ? 'on' : 'off' }}</v-btn>
        <v-btn small text :disabled="busy" @click="checkAll">Refresh checks</v-btn>
        <span v-if="automatic && !workspace.writable">Paused while read-only</span>
        <span v-if="progress" role="status">{{ progress }}</span>
      </div>
      <div v-for="(message, folder) in issues" :key="folder" role="alert" class="my-2"><v-icon small color="warning" class="mr-1">mdi-alert-outline</v-icon>{{ folder }}: {{ message }}</div>
      <div v-if="error" role="alert" class="my-2">{{ error }}</div>
      <div v-if="notice" role="status" class="my-2" data-image-results>{{ notice }}</div>
      <details v-if="outcome?.completed" class="my-2" :open="!!error">
        <summary>Completed: {{ outcome.completed.length }} · Failed: {{ outcome.failed.length }} · Reversed: {{ outcome.reversed.length }} · Retained: {{ outcome.retained.length }}</summary>
        <div v-for="field in ['completed', 'failed', 'reversed', 'retained']" :key="field">{{ field }}: {{ outcome[field].join(', ') || 'None' }}</div>
        <div v-if="outcome.recovery" class="filename">Recovery location: {{ workspace.path }}/{{ outcome.recovery }}</div>
        <div v-if="error">Check the current files and any recovery copy before retrying.</div>
      </details>
      <details v-if="failures.length" class="my-2"><summary>Problems ({{ failures.length }})</summary><div v-for="(failure, i) of failures" :key="i">{{ failure }}</div></details>
      <div v-if="reviewRepairs" data-repair-review class="mt-3">
        <div class="image-tools">
          <strong>Missing pictures</strong>
          <v-btn small outlined :disabled="!writable || !checked.length" data-repair-selected @click="repair(checked)">Repair selected ({{ checked.length }})</v-btn>
          <v-btn small outlined :disabled="!writable || !plans.length || !!warnings.length" @click="repair(plans)">Repair all</v-btn>
          <v-btn small text data-repair-close @click="toggleRepairs">Close review</v-btn>
        </div>
        <div v-if="!plans.length && !busy" class="my-2">{{ warnings.length ? 'No missing pictures identified in the available checks.' : 'All required pictures are present.' }}</div>
        <div v-for="areaName in areas" :key="areaName" class="my-2">
          <template v-if="reports[areaName]">
            <strong>{{ areaName }} · {{ reports[areaName].steps.length }} missing</strong>
            <span> · {{ coverage(reports[areaName].scan.usage) }}</span>
            <label v-for="step in reports[areaName].steps" :key="step.name" class="repair-line" :data-repair-area="areaName">
              <input v-model="checked" type="checkbox" :value="step" :disabled="busy || !!issues[areaName]">
              <span class="filename">{{ areaName }}/{{ step.name }}</span>
              <span>{{ source(step) }}</span>
              <span>{{ knownUsers(step) || 'Required by Aurora' }}</span>
            </label>
          </template>
        </div>
      </div>
      <template v-else>
        <div v-if="!basket" class="image-tools my-3">
          <v-select :value="area" :items="choices" label="Image folder" dense outlined hide-details class="image-choice" :disabled="busy" @change="reveal($event, 'all')" />
          <input ref="files" type="file" hidden multiple :accept="accept" @change="add">
          <input ref="folder" type="file" hidden multiple webkitdirectory @change="add">
          <v-btn small depressed color="primary" :disabled="locked" @click="$refs.files.click()">Add image</v-btn>
          <v-btn small outlined :disabled="locked" @click="$refs.folder.click()">Add folder</v-btn>
          <v-btn small outlined :disabled="locked || names.length < 2" @click="shuffle">Randomize</v-btn>
          <div class="image-tools ml-auto">
            <v-btn small text :disabled="locked || !names.length" @click="backup">Back up</v-btn>
            <v-btn small text :disabled="locked || report.backup.status !== 'valid'" @click="restore(area)">Restore {{ spec.title }} backup</v-btn>
            <v-btn small text :disabled="locked || !!warnings.length || archive.status !== 'valid'" @click="restore(null)">Restore all five image folders</v-btn>
          </div>
        </div>
        <div v-if="report?.backup" class="my-2">{{ coverage(report.scan.usage) }} · Folder backup: {{ report.backup.status }} · Initial archive: {{ archive.status }}</div>
        <div v-if="!basket" class="image-tools my-3">
          <v-text-field v-model="search" dense outlined hide-details clearable label="Filter by filename" class="image-choice" @input="resetPage" />
          <v-select v-model="filter" :items="filters" dense outlined hide-details label="Picture status" class="image-choice" @change="resetPage" />
          <span>{{ filtered.length }} of {{ names.length }} · Imports saved as {{ spec.format }}</span>
        </div>
        <div class="image-tools my-2" :data-image-basket="basket ? area : null">
          <strong v-if="basket">{{ area }} basket</strong>
          <span aria-live="polite" aria-atomic="true">{{ selected.length }} selected · {{ visibleSelected }} visible · {{ selected.length - visibleSelected }} hidden</span>
          <template v-if="basket">
            <v-btn small outlined :disabled="locked || stale || !selected.length" @click="remove">Delete</v-btn>
            <v-btn v-if="spec.player" small outlined :disabled="locked || stale || !canSetPlayer" @click="setPlayer">Set player default</v-btn>
            <v-btn small text data-basket-close @click="toggleBasket">Back to folder</v-btn>
          </template>
          <v-btn v-else small outlined :disabled="busy || !selected.length" data-basket-review @click="toggleBasket">Review basket</v-btn>
          <v-btn v-if="selected.length" small text :disabled="busy" data-basket-clear @click="clearSelection">Clear basket</v-btn>
          <div v-if="pages > 1" class="image-tools ml-auto">
            <v-btn small outlined :disabled="page === 1" @click="page--">Previous</v-btn>
            <span>{{ page }} / {{ pages }}</span>
            <v-btn small outlined :disabled="page === pages" @click="page++">Next</v-btn>
          </div>
        </div>
        <div v-if="stale" role="alert">A selected picture changed or disappeared. Remove it from the basket and select it again before making changes.</div>
        <div v-if="basket && spec.player && !canSetPlayer" class="mb-2">To swap the player default, select one other {{ spec.format }} picture. Placeholders cannot become the default.</div>
        <div v-if="!report && busy">Reading {{ area }}…</div>
        <div v-else-if="!names.length && !issues[area] && !basket">No images in {{ area }}. <ui-prose text="Use [[ui:Add image]] or [[ui:Add folder]] to import pictures." /></div>
        <div v-else-if="!filtered.length && names.length && !basket">No pictures match the filters.</div>
        <div v-else class="image-sheet" :class="{ ribbons: area === 'Medals' }">
          <div v-for="name in visible" :key="name" class="picture" :class="{ player: files.get(name)?.player, selected: selection.has(name) }">
            <button type="button" class="tile" :aria-pressed="basket ? null : String(selection.has(name))" :data-image-name="name" :disabled="busy" @click="select(name, $event)">
              <span class="frame">
                <img v-if="thumbs[name]" :src="thumbs[name].url" alt="">
                <span v-else>{{ thumbs[name] === null ? 'No preview' : 'Loading…' }}</span>
              </span>
              <span class="filename"><v-icon v-if="selection.has(name)" small color="primary" class="mr-1">mdi-check</v-icon>{{ name }}</span>
              <span v-if="basket" class="text-decoration-underline">Remove from basket</span>
              <span v-if="files.get(name)?.player">Player default</span>
              <span v-if="files.get(name)?.repaired">Repaired · {{ repairLabel(files.get(name)) }}</span>
            </button>
            <details v-if="files.has(name)" :open="basket">
              <summary :aria-label="`Inspect ${name}`">{{ thumbs[name] ? `${thumbs[name].width} × ${thumbs[name].height} px · ${thumbs[name].format}` : 'Details' }}</summary>
              <div>{{ status(files.get(name)) }}</div>
              <div>{{ knownUsers(files.get(name)) || (files.get(name).unreferenced ? 'No reference in scanned saves' : 'Usage unknown') }}</div>
              <div>{{ recovery(files.get(name)) }}</div>
            </details>
            <span v-if="isStale(name)">Changed or missing</span>
          </div>
        </div>
      </template>
      <v-dialog :value="!!question" max-width="640" aria-labelledby="image-confirm-title" @input="answer(false)">
        <v-card v-if="question">
          <v-card-title id="image-confirm-title">{{ question.title }}</v-card-title>
          <v-card-text class="image-message">
            <div class="filename mb-2">{{ workspace.path }}</div>
            {{ question.message }}
            <template v-if="question.credit">
              <v-text-field v-model.trim="question.credit.author" class="mt-4" dense outlined hide-details maxlength="2048" label="Author (optional)" />
              <v-text-field v-model.trim="question.credit.licence" class="mt-3" dense outlined hide-details maxlength="2048" label="Licence (optional)" />
              <div class="mt-2">These details apply to every imported file. They do not establish permission to redistribute the artwork.</div>
            </template>
            <div v-if="question.steps.length" class="affected mt-2" tabindex="0" aria-label="Affected pictures">
              <div v-for="step in question.steps" :key="`${step.area}/${step.name}`" class="mb-1"><span class="filename">{{ step.area }}/{{ step.name }}</span> · {{ question.restore ? restoreLabels[step.action] : step.action === 'remove' ? 'Delete' : source(step) }} {{ knownUsers(step) }}</div>
            </div>
          </v-card-text>
          <v-card-actions><v-spacer /><v-btn text data-image-cancel @click="answer(false)">Cancel</v-btn><v-btn outlined data-image-confirm @click="answer(true)">{{ question.action }}</v-btn></v-card-actions>
        </v-card>
      </v-dialog>
    </template>
  </div>
</template>

<script>
import UiProse from '../help/UiProse.vue'
import { desktopThemes } from '../../utilities/atm/workspace'
import { automaticRepairs, completeUsage, executeImages, imageFolders, importImages, inspectImages, planImages, planImports, playerDefault, restoreImages, scanImages, selectionRange, setAutomaticRepairs, shuffleImages } from '../../utilities/atm/images'
import { extension } from '../../utilities/atm/image-format'
import { imageAccept, imageThumbnail } from '../../utilities/atm/images-codec'

const pageSize = 36
const areas = Object.keys(imageFolders)
const filters = Object.entries({ all: 'All pictures', used: 'Known use', unreferenced: 'Unreferenced', modified: 'Modified', added: 'Added', placeholder: 'Placeholder', repaired: 'Repaired', player: 'Player default', duplicate: 'Byte-identical duplicates', unknown: 'Incomplete checks' }).map(([value, text]) => ({ value, text }))

export default {
  name: 'GameImages',
  components: { UiProse },
  props: {
    workspace: { type: Object, default: null },
    config: { type: Object, required: true },
    theme: { type: Object, required: true },
    active: Boolean,
  },
  data () {
    return {
      area: 'Flags',
      areas,
      filters,
      restoreLabels: { add: 'Add', replace: 'Replace', remove: 'Remove', retain: 'Keep in place' },
      desktop: desktopThemes,
      automatic: !!this.workspace && automaticRepairs(this.config, this.workspace.path),
      question: null,
      reports: {},
      archive: { status: 'unverified' },
      choices: Object.entries(imageFolders).map(([value, spec]) => ({ value, text: spec.title })),
      accept: imageAccept,
      thumbs: {},
      selected: [],
      checked: [],
      basket: false,
      reviewRepairs: false,
      anchor: null,
      search: '',
      filter: 'all',
      page: 1,
      progress: '',
      notice: '',
      error: '',
      failures: [],
      outcome: null,
      issues: {},
    }
  },
  computed: {
    report () { return this.reports[this.area] },
    names () { return this.report?.scan.names || [] },
    files () { return this.report?.files || new Map() },
    plans () { return areas.flatMap((area) => this.reports[area]?.steps || []) },
    spec () { return imageFolders[this.area] },
    busy () { return !!this.progress || !!this.question },
    writable () { return this.workspace?.writable && !this.busy },
    locked () { return !this.writable || !this.report?.backup || !!this.issues[this.area] },
    warnings () { return Object.keys(this.issues) },
    selection () { return new Map(this.selected.map((file) => [file.name, file])) },
    stale () { return this.selected.some(({ name }) => this.isStale(name)) },
    visibleSelected () { return this.visible.filter((name) => this.selection.has(name)).length },
    player () { return this.names.find((name) => name.toLowerCase() === this.spec.player) },
    canSetPlayer () {
      const file = this.selected[0]
      return this.player && this.selected.length === 1 && !file.player && !file.placeholder && extension(file.name) === this.spec.format
    },
    filtered () {
      const search = this.search?.trim().toLowerCase()
      return this.names.filter((name) => (!search || name.toLowerCase().includes(search)) && (this.filter === 'all' || this.files.get(name)?.[this.filter]))
    },
    listing () { return this.basket ? [...this.selection.keys()] : this.filtered },
    pages () { return Math.max(1, Math.ceil(this.listing.length / pageSize)) },
    visible () { return this.active && !this.reviewRepairs && this.report?.backup ? this.listing.slice((this.page - 1) * pageSize, this.page * pageSize) : [] },
  },
  watch: {
    progress (message) { this.$emit('progress', message) },
    automatic (enabled) { this.$emit('automatic', enabled) },
    visible: 'previews',
    active (active) {
      if (active && this.workspace) this.checkAll()
    },
    'workspace.writable' () {
      this.invalidate()
      if (this.workspace) this.changed(null)
    },
    '$store.state.database' () {
      if (this.workspace) {
        this.invalidate()
        this.checkAll()
      }
    },
  },
  mounted () {
    this.$emit('repairs', 0)
    this.$emit('automatic', this.automatic)
    if (!this.workspace) return
    this.epoch = 0
    this.pending = new Set()
    this.autoFolders = new Set()
    this.unsubscribe = this.workspace.onChange(this.changed)
    this.checkAll()
  },
  beforeDestroy () {
    this.disposed = true
    this.question?.resolve(false)
    this.unsubscribe?.()
    clearTimeout(this.timer)
    this.release()
  },
  methods: {
    canLeave () { return !this.busy },
    source (step) {
      if (step.action === 'shuffle') return 'Shuffle'
      if (step.file) return `${step.hash ? 'Replace placeholder with' : 'Add from'} ${step.file.name}`
      if (step.spare) return `Copy ${step.spare.name}`
      return step.area === 'Medals' ? 'Generate ribbon' : 'Generate placeholder'
    },
    knownUsers (file) { return file.users?.map(({ save, game, race }) => [save, game, race].filter(Boolean).join(' / ')).join('; ') },
    coverage (usage) {
      return `Scanned: ${usage.scanned.join(', ') || 'none'}${usage.unavailable.length ? ` · Unavailable: ${usage.unavailable.join(', ')}` : ''}`
    },
    repairLabel (file) {
      if (file.placeholder) return 'Placeholder'
      return file.origin.originalName ? `From ${file.origin.originalName}` : 'Generated ribbon'
    },
    status (file) {
      if (file.unavailable) return 'Unreadable'
      const change = file.modified ? 'Modified' : file.added ? 'Added' : this.archive.status === 'valid' && file.originalHash === file.hash ? 'Matches initial archive' : 'Baseline unknown'
      return [change, file.duplicate && 'Duplicate', file.required && 'Required', file.origin?.author, file.origin?.licence].filter(Boolean).join(' · ')
    },
    recovery (file) {
      const sources = [file.backupHash && this.report.backup.status === 'valid' && 'folder backup', file.originalHash && this.archive.status === 'valid' && 'initial archive'].filter(Boolean)
      return sources.length ? `Recovery: ${sources.join(', ')}` : 'No verified recovery copy'
    },
    invalidate () {
      this.epoch++
      this.answer(false)
      this.clearSelection()
      this.checked = []
      this.reviewRepairs = false
      this.pending.clear()
      this.autoFolders.clear()
    },
    ask (title, message, action, steps = [], options = {}) {
      if (!this.workspace.writable || this.disposed) return false
      return new Promise((resolve) => { this.question = { title, message, action, steps, ...options, resolve } })
    },
    answer (accepted) {
      this.question?.resolve(accepted && this.workspace.writable)
      this.question = null
      this.schedule()
    },
    resetPage () {
      this.page = 1
      this.anchor = null
    },
    clearSelection () {
      this.selected = []
      this.anchor = null
      if (this.basket) this.toggleBasket()
    },
    toggleBasket () {
      this.basket = !this.basket
      this.resetPage()
    },
    toggleRepairs () {
      this.reviewRepairs = !this.reviewRepairs
      this.checked = []
    },
    isStale (name) {
      const old = this.selection.get(name)
      const file = this.files.get(name)
      return !!old && (!file?.hash || old.hash !== file.hash || old.used !== file.used || JSON.stringify(old.users) !== JSON.stringify(file.users))
    },
    select (name, event) {
      const next = selectionRange([...this.selection.keys()], this.filtered, name, this.anchor, !this.basket && event.shiftKey, event.ctrlKey || event.metaKey)
      this.selected = next.map((key) => this.selection.get(key) || this.files.get(key))
      if (!event.shiftKey || !this.anchor) this.anchor = name
      if (!next.length) this.clearSelection()
      this.page = Math.min(this.page, this.pages)
    },
    release () {
      for (const thumb of Object.values(this.thumbs)) {
        if (thumb) URL.revokeObjectURL(thumb.url)
      }
      this.thumbs = {}
    },
    async previews (visible) {
      this.release()
      const current = this.thumbs
      const area = this.area
      for (const name of visible) {
        try {
          const bytes = await this.workspace.read(area, name)
          if (current !== this.thumbs) return
          const image = bytes && await imageThumbnail(bytes)
          if (current !== this.thumbs) return
          this.$set(current, name, image ? { width: image.width, height: image.height, format: image.format, url: URL.createObjectURL(image.blob) } : null)
        } catch {
          if (current !== this.thumbs) return
          this.$set(current, name, null)
        }
      }
    },
    reveal (area, filter = 'all') {
      if (area && Object.hasOwn(imageFolders, area) && this.area !== area) {
        this.clearSelection()
        this.area = area
      }
      this.basket = false
      this.reviewRepairs = filter === 'missing'
      this.filter = this.reviewRepairs ? 'all' : filter
      this.search = ''
      this.resetPage()
    },
    changed (area) {
      if (area && !areas.includes(area)) return
      for (const folder of area ? [area] : areas) {
        this.pending.add(folder)
        if (this.workspace.writable && this.automatic) this.autoFolders.add(folder)
      }
      this.schedule()
    },
    schedule () {
      if (this.busy || this.disposed || !this.pending.size) return
      clearTimeout(this.timer)
      this.timer = setTimeout(this.checkPending, 350)
    },
    checkAll () {
      for (const area of areas) this.pending.add(area)
      this.checkPending()
    },
    async checkPending () {
      if (this.busy || this.disposed || !this.pending.size) return
      const epoch = this.epoch
      const authorized = this.autoFolders
      this.autoFolders = new Set()
      const auto = () => authorized.size && this.automatic && this.workspace.writable && !this.disposed && this.epoch === epoch && automaticRepairs(this.config, this.workspace.path)
      const folders = [...this.pending]
      this.pending.clear()
      this.progress = 'Checking required pictures…'
      try {
        const audit = this.active || auto() ? await this.workspace.audit() : null
        if (audit) this.archive = audit.archive
        for (const area of audit ? areas : folders) {
          if (this.disposed || this.epoch !== epoch) return
          try {
            const folder = audit?.folders.find((item) => item.area === area)
            if (audit && !folder) throw new Error('The picture folder could not be checked.')
            const rows = folder && inspectImages(folder, audit.archive)
            const scan = await scanImages(this.workspace, area, folder?.usage, rows)
            const steps = await planImages(this.workspace, scan)
            const files = new Map(rows?.filter((file) => !file.missing).map((file) => [file.name, file]))
            this.$set(this.reports, area, Object.freeze({ steps, scan, files, backup: folder?.backup }))
            const issue = audit?.errors.find((error) => error.area === area || error.area === 'Placeholders')
            if (issue) throw new Error(issue.message)
            if (audit && ['corrupt', 'unverified'].includes(audit.archive.status)) throw new Error('The initial archive needs attention. Check the installation before changing pictures.')
            if (folder && ['corrupt', 'unverified'].includes(folder.backup.status)) throw new Error('The folder backup could not be verified. Check it before changing pictures.')
            if (rows?.some((file) => file.unavailable)) throw new Error('Some pictures could not be read. Changes are blocked.')
            if (!completeUsage(scan.usage)) throw new Error('Save coverage is incomplete. Usage may be unknown. Changes are blocked.')
            this.$delete(this.issues, area)
          } catch (error) {
            this.$set(this.issues, area, error.message)
          }
        }
        this.checked = []
        this.page = Math.min(this.page, this.pages)
        this.$emit('repairs', this.plans.length)
        if (auto()) {
          const plans = this.plans.filter((step) => authorized.has(step.area) && !this.issues[step.area])
          if (plans.length) await this.execute(plans, auto)
        }
      } catch (error) {
        for (const area of folders) this.$set(this.issues, area, error.message)
      } finally {
        this.progress = ''
        this.schedule()
      }
    },
    async toggleAutomatic () {
      const path = this.workspace.path
      if (!this.automatic && !await this.ask('Enable automatic repairs?', 'Whenever changes are enabled for this installation, fill missing required filenames in all five folders, including while another tab is open. Copy spare images without moving them or generate replacements. This preference stays in Electrons after disconnecting.', 'Enable')) return
      try {
        setAutomaticRepairs(this.config, path, !this.automatic)
        this.automatic = !this.automatic
        if (this.automatic) this.changed(null)
        else this.autoFolders.clear()
      } catch (error) {
        this.error = error.message
      }
    },
    async run (label, action) {
      if (!this.writable || this.disposed) return
      this.progress = label
      this.error = ''
      this.notice = ''
      this.failures = []
      this.outcome = null
      try {
        await action()
      } catch (error) {
        this.error = error.message
        this.outcome = error.details
      } finally {
        this.progress = ''
        this.checkAll()
      }
    },
    async execute (steps, current) {
      this.progress = 'Updating pictures…'
      const total = { add: 0, replace: 0, remove: 0, skipped: 0 }
      const failed = []
      for (const area of areas) {
        const group = steps.filter((step) => step.area === area)
        if (!group.length) continue
        try {
          const result = await executeImages(this.workspace, area, group, this.theme, current)
          for (const key of Object.keys(total)) total[key] += result[key]
          failed.push(...result.failed.map((message) => `${area}: ${message}`))
          if (current && result.add) this.pending.add(area)
        } catch (error) {
          failed.push(`${area}: ${error.message}`)
        }
      }
      this.notice = `Added: ${total.add}. Replaced: ${total.replace}. Deleted: ${total.remove}. Unchanged: ${total.skipped}.`
      this.failures = failed
      if (!failed.length && total.remove + total.replace) this.clearSelection()
    },
    async repair (steps) {
      if (!await this.ask('Add missing pictures?', `Add ${steps.length} pictures without moving the sources. Existing files will be skipped.`, 'Repair', steps)) return
      this.run('Repairing pictures…', () => this.execute(steps))
    },
    async add (event) {
      const files = Array.from(event.target.files)
      event.target.value = ''
      if (!files.length || this.locked) return
      let steps
      try {
        steps = planImports(this.report.scan, files)
      } catch (error) {
        this.error = error.message
        return
      }
      const credit = { author: '', licence: '' }
      if (!await this.ask(`Import into ${this.area}?`, `Import ${steps.length} pictures as ${this.spec.format}. Subfolders and unsupported files are excluded.`, 'Import', steps, { credit })) return
      this.run('Importing images…', async () => {
        const { added, replaced, unchanged, failed } = await importImages(this.workspace, this.area, steps, credit)
        this.notice = `Added: ${added}. Replaced: ${replaced}. Unchanged: ${unchanged}. Failed: ${failed.length}.`
        this.failures = failed
      })
    },
    async remove () {
      const epoch = this.epoch
      this.progress = 'Checking the basket…'
      let steps
      try {
        steps = await planImages(this.workspace, this.report.scan, this.selected)
      } catch (error) {
        this.error = error.message
        return
      } finally {
        this.progress = ''
        this.schedule()
      }
      if (epoch !== this.epoch || !await this.ask(`Delete from ${this.area}?`, 'Replace required pictures as listed. Delete the remaining files. Copies leave the source files in place.', 'Delete', steps)) return
      this.run('Deleting images…', () => this.execute(steps))
    },
    async shuffle () {
      const reviewed = this.names.map((name) => this.files.get(name)).filter((file) => !file.player && !file.placeholder)
      if (reviewed.length < 2) {
        this.notice = 'Fewer than two images can be shuffled.'
        return
      }
      const steps = reviewed.map(({ name, users }) => ({ area: this.area, name, users, action: 'shuffle' }))
      if (!await this.ask(`Shuffle all of ${this.area}?`, 'Saved games will show the new images. The shuffle includes pictures outside the current filter and basket. Player defaults and placeholders stay in place.', 'Randomize', steps)) return
      this.run('Shuffling images…', async () => {
        const count = await shuffleImages(this.workspace, this.area, reviewed)
        this.notice = count ? `Images shuffled: ${count}.` : 'Fewer than two images can be shuffled.'
        if (count) this.clearSelection()
      })
    },
    async setPlayer () {
      const files = [this.selected[0], this.files.get(this.player)]
      if (!await this.ask('Change the player default?', `Swap ${files[0].name} with ${files[1].name}? Saved games using either name will show the other image. ${files.map(this.knownUsers).filter(Boolean).join('; ')}`, 'Swap images')) return
      this.run('Swapping images…', async () => {
        await playerDefault(this.workspace, this.area, files[0].name, files)
        this.clearSelection()
      })
    },
    async backup () {
      if (!await this.ask(`Back up ${this.area}?`, 'The current folder will replace its backup. The initial archive stays unchanged.', 'Back up')) return
      this.run('Backing up images…', async () => {
        this.outcome = await this.workspace.backup(this.area)
        this.notice = `Backed up ${this.area}.`
      })
    },
    async restore (area) {
      const epoch = this.epoch
      this.progress = 'Comparing the backup with the current pictures…'
      let plan
      try {
        plan = await this.workspace.planRestore(area)
      } catch (error) {
        this.error = error.message
        this.outcome = error.details
        return
      } finally {
        this.progress = ''
        this.schedule()
      }
      if (epoch !== this.epoch || this.disposed) return
      if (!plan.changes.length) {
        this.notice = 'No pictures would change.'
        return
      }
      const title = area ? `Restore ${area}?` : 'Restore all five image folders?'
      const message = area ? `Replace the current pictures in ${area} with the last folder backup?` : 'Replace flags, race portraits, medals, ships and stations with the pictures in ATM/Backups/Originals.zip?'
      if (!await this.ask(title, `${message} Changes made since the backup may be lost. Referenced additions may remain.`, area ? `Restore ${this.spec.title} backup` : 'Restore all five folders', plan.changes, { restore: true })) return
      this.run('Restoring images…', async () => {
        this.outcome = await restoreImages(this.workspace, area, plan.token)
        this.notice = area ? `Restored ${area} from the folder backup.` : 'Restored all five image folders from Originals.zip.'
        this.clearSelection()
      })
    },
  },
}
</script>

<style scoped>
.game-images {
  padding-top: 8px;
  overflow-wrap: anywhere;
  font-variant-numeric: tabular-nums;
}
.image-message { overflow-wrap: anywhere; }
.affected { max-height: 36vh; overflow-y: auto; }
.image-tools {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  align-items: center;
}
.image-choice { flex: 0 1 232px; min-width: 144px; }
.repair-line {
  display: grid;
  grid-template-columns: auto repeat(2, minmax(0, 1fr)) minmax(0, 2fr);
  gap: 12px;
  padding: 8px 0;
  align-items: center;
  cursor: pointer;
}
.repair-line input { width: 18px; height: 18px; }
.image-sheet {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(min(160px, 100%), 1fr));
  gap: 12px 8px;
}
.picture {
  padding: 8px;
  min-width: 0;
  color: var(--ae-ink);
  font-size: calc(12px * var(--ae-font-scale));
  text-align: center;
}
.tile {
  width: 100%;
  display: flex;
  align-items: center;
  flex-direction: column;
  gap: 4px;
  color: inherit;
}
.frame {
  display: grid;
  place-items: center;
  width: 100%;
  height: 96px;
  background: var(--ae-chrome);
}
.frame img { width: 100%; height: 96px; object-fit: contain; }
.ribbons .frame,
.ribbons img { height: 40px; }
.filename { font-family: var(--ae-mono); max-width: 100%; }
.player .frame { outline: 2px solid #d5a12b; }
.tile:hover .filename,
summary:hover { text-decoration: underline; }
summary { cursor: pointer; }
.selected { box-shadow: inset 0 0 0 3px var(--ae-primary); }
.selected .filename { font-weight: 600; }
.tile:focus-visible,
summary:focus-visible,
.repair-line input:focus-visible { outline: 2px dashed currentColor; outline-offset: 2px; }
</style>
