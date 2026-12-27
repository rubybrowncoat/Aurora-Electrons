<template>
  <div class="game-images body-2">
    <div v-if="!workspace">
      <ui-prose v-if="desktop" text="Select [[ui:Edit Aurora folder]] above the tabs to browse and change flags, race portraits, medals, ships and stations." />
      <span v-else>Flags, race portraits, medals, ships and stations are available in the desktop app.</span>
    </div>
    <template v-else>
      <div class="image-tools">
        <v-select v-model="area" :items="choices" label="Image folder" dense outlined hide-details class="image-choice" :disabled="busy" @change="switchFolder" />
        <input ref="files" type="file" hidden multiple :accept="accept" @change="add">
        <input ref="folder" type="file" hidden multiple webkitdirectory @change="add">
        <v-btn small depressed color="primary" :disabled="locked" @click="$refs.files.click()">Add image</v-btn>
        <v-btn small outlined :disabled="locked" @click="$refs.folder.click()">Add folder</v-btn>
        <v-btn small outlined :disabled="locked || names.length < 2" @click="shuffle">Randomize</v-btn>
        <div class="image-tools ml-auto">
          <v-btn small text :disabled="busy || !names.length" @click="backup">Back up</v-btn>
          <v-btn small text :disabled="locked" @click="restore(area)">Restore backup</v-btn>
          <v-btn small text :disabled="busy || !!warnings.length" @click="restore(null)">Restore all originals</v-btn>
        </div>
      </div>
      <div v-if="warnings.length" role="alert" class="my-2">
        <div v-for="warning in warnings" :key="warning" class="image-warning"><v-icon small color="warning" class="mr-1">mdi-alert-outline</v-icon>{{ warning }}</div>
        <v-btn small outlined :disabled="busy" @click="checkAll">Retry checks</v-btn>
      </div>
      <div v-if="error" role="alert" class="error--text my-2">{{ error }}</div>
      <div v-if="progress || notice" role="status" class="my-2">{{ progress || notice }}</div>
      <div class="image-tools my-3">
        <v-text-field v-model="search" dense outlined hide-details clearable label="Filter by filename" class="image-choice" @input="filterSelection" />
        <span>{{ filtered.length }} of {{ names.length }} · Imports saved as {{ spec.format }}</span>
        <span v-if="selected.length" aria-live="polite">{{ selected.length }} selected<span v-if="offPage"> ({{ offPage }} on other pages)</span></span>
        <v-btn v-if="spec.player" small outlined :disabled="locked || !canSetPlayer" @click="setPlayer">Set player default</v-btn>
        <v-btn small text :disabled="locked || !selected.length" @click="remove">Delete</v-btn>
        <v-btn v-if="selected.length" small text :disabled="busy" @click="clearSelection">Clear selection</v-btn>
        <div v-if="pages > 1" class="image-tools ml-auto">
          <v-btn small outlined :disabled="page === 1" @click="page--">Previous</v-btn>
          <span>{{ page }} / {{ pages }}</span>
          <v-btn small outlined :disabled="page === pages" @click="page++">Next</v-btn>
        </div>
      </div>
      <div v-if="spec.player && !canSetPlayer && names.length" class="mb-2"><ui-prose :text="`For [[ui:Set player default]], select one other ${spec.format} image.`" /></div>
      <div v-if="loading">Reading {{ area }}…</div>
      <div v-else-if="!names.length && !issues[area]">No images in {{ area }}. <ui-prose text="Use [[ui:Add image]] or [[ui:Add folder]] to import pictures." /></div>
      <div v-else-if="!filtered.length && names.length">No matching filenames.</div>
      <div v-else class="image-sheet" :class="{ ribbons: area === 'Medals' }">
        <button v-for="name in visible" :key="name" type="button" class="picture" :class="{ player: isPlayer(name) }" :aria-pressed="selected.includes(name)" :disabled="busy" @click="select(name, $event)">
          <span class="frame">
            <img v-if="thumbs[name]" :src="thumbs[name]" alt="">
            <span v-else>{{ thumbs[name] === null ? 'No preview' : 'Loading…' }}</span>
          </span>
          <span class="filename"><v-icon v-if="selected.includes(name)" small color="primary" class="mr-1">mdi-check</v-icon>{{ name }}</span>
          <span v-if="isPlayer(name)" class="player-label">Player default</span>
          <span v-if="replacements[name]">Repaired · {{ replacements[name].label }}</span>
        </button>
      </div>
      <v-dialog :value="!!question" max-width="500" aria-labelledby="image-confirm-title" @input="answer(false)">
        <v-card v-if="question">
          <v-card-title id="image-confirm-title">{{ question.title }}</v-card-title>
          <v-card-text class="image-message">{{ question.message }}</v-card-text>
          <v-card-actions>
            <v-spacer />
            <v-btn text @click="answer(false)">Cancel</v-btn>
            <v-btn outlined @click="answer(true)">{{ question.action }}</v-btn>
          </v-card-actions>
        </v-card>
      </v-dialog>
    </template>
  </div>
</template>

<script>
import UiProse from '../help/UiProse.vue'
import { desktopThemes } from '../../utilities/atm/workspace'
import { digest, imageFolders, importImages, listImages, playerDefault, repairImages, restoreImages, shuffleImages } from '../../utilities/atm/images'
import { extension, imageAccept, imageThumbnail } from '../../utilities/atm/images-codec'

const pageSize = 36

export default {
  name: 'GameImages',
  components: { UiProse },
  props: {
    workspace: { type: Object, default: null },
    theme: { type: Object, required: true },
    active: Boolean,
  },
  data () {
    return {
      area: 'Flags',
      desktop: desktopThemes,
      question: null,
      replacements: {},
      choices: Object.entries(imageFolders).map(([value, spec]) => ({ value, text: spec.title })),
      accept: imageAccept,
      names: [],
      thumbs: {},
      selected: [],
      anchor: null,
      search: '',
      page: 1,
      loading: false,
      progress: '',
      notice: '',
      error: '',
      issues: {},
    }
  },
  computed: {
    spec () {
      return imageFolders[this.area]
    },
    busy () {
      return !!this.progress || !!this.question
    },
    locked () {
      return this.busy || this.loading || !!this.issues[this.area]
    },
    warnings () {
      return Object.entries(this.issues).map(([area, reason]) => `${area}: ${reason}${/[.!?]$/.test(reason) ? '' : '.'}`)
    },
    offPage () {
      return this.selected.filter((name) => !this.visible.includes(name)).length
    },
    canSetPlayer () {
      return this.selected.length === 1 && !this.isPlayer(this.selected[0]) && !this.replacements[this.selected[0]]?.placeholder && extension(this.selected[0]) === this.spec.format
    },
    filtered () {
      const filter = this.search?.trim().toLowerCase()
      return filter ? this.names.filter((name) => name.toLowerCase().includes(filter)) : this.names
    },
    pages () {
      return Math.max(1, Math.ceil(this.filtered.length / pageSize))
    },
    visible () {
      return this.active ? this.filtered.slice((this.page - 1) * pageSize, this.page * pageSize) : []
    },
  },
  watch: {
    progress (message) {
      this.$emit('progress', message)
    },
    visible: 'previews',
    active (active) {
      if (active && this.workspace && !this.busy) this.refresh()
    },
    '$store.state.database' () {
      if (this.workspace) this.changed(null)
    },
  },
  mounted () {
    if (!this.workspace) return
    this.pending = new Set()
    this.repairs = new Map()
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
    canLeave () {
      return !this.busy
    },
    isPlayer (name) {
      return name.toLowerCase() === this.spec.player
    },
    ask (title, message, action) {
      return new Promise((resolve) => { this.question = { title, message, action, resolve } })
    },
    answer (accepted) {
      this.question?.resolve(accepted)
      this.question = null
      this.schedule()
    },
    filterSelection () {
      this.page = 1
      this.selected = this.selected.filter((name) => this.filtered.includes(name))
      if (!this.selected.includes(this.anchor)) this.anchor = null
    },
    async recordRepair (area, name, bytes, source) {
      const placeholder = !source && area !== 'Medals'
      const label = source ? `From ${source}` : placeholder ? 'Placeholder' : 'Generated ribbon'
      this.repairs.set(`${area}/${name.toLowerCase()}`, { hash: await digest(bytes), label, placeholder })
    },
    clearSelection () {
      this.selected = []
      this.anchor = null
    },
    select (name, event) {
      const multi = event.ctrlKey || event.metaKey
      const start = this.filtered.indexOf(this.anchor)
      if (event.shiftKey && start >= 0) {
        const end = this.filtered.indexOf(name)
        const range = this.filtered.slice(Math.min(start, end), Math.max(start, end) + 1)
        this.selected = multi ? [...new Set([...this.selected, ...range])] : range
      } else {
        this.selected = multi ? this.selected.filter((item) => item !== name).concat(this.selected.includes(name) ? [] : [name]) : [name]
        this.anchor = name
      }
    },
    release () {
      for (const url of Object.values(this.thumbs)) {
        if (url) URL.revokeObjectURL(url)
      }
      this.thumbs = {}
      this.replacements = {}
    },
    async previews (visible) {
      this.release()
      const current = this.thumbs
      const area = this.area
      for (const name of visible) {
        try {
          const bytes = await this.workspace.read(area, name)
          if (current !== this.thumbs) return
          const repair = this.repairs.get(`${area}/${name.toLowerCase()}`)
          if (bytes && repair && repair.hash === await digest(bytes) && current === this.thumbs) this.$set(this.replacements, name, repair)
          const blob = bytes && await imageThumbnail(bytes)
          if (current !== this.thumbs) return
          this.$set(current, name, blob ? URL.createObjectURL(blob) : null)
        } catch {
          if (current !== this.thumbs) return
          this.$set(current, name, null)
        }
      }
    },
    switchFolder () {
      this.names = []
      this.clearSelection()
      this.search = ''
      this.notice = ''
      this.error = ''
      this.page = 1
      this.refresh()
    },
    async refresh (focus) {
      if (!this.active || this.disposed) return
      const request = Symbol('image folder refresh')
      this.request = request
      this.loading = true
      try {
        const names = await listImages(this.workspace, this.area)
        if (request !== this.request || this.disposed) return
        this.names = names
        if (focus?.length) this.search = ''
        this.selected = (focus || this.selected).filter((name) => names.includes(name))
        this.page = focus?.length ? Math.max(1, 1 + Math.floor(names.indexOf(focus[0]) / pageSize)) : Math.min(this.page, this.pages)
      } catch (error) {
        if (request === this.request) this.$set(this.issues, this.area, error.message)
      } finally {
        if (request === this.request) this.loading = false
      }
    },
    changed (area) {
      if (area && !Object.hasOwn(imageFolders, area)) return
      for (const folder of area ? [area] : Object.keys(imageFolders)) this.pending.add(folder)
      this.schedule()
    },
    schedule () {
      if (this.busy || this.disposed || !this.pending.size) return
      clearTimeout(this.timer)
      this.timer = setTimeout(this.checkPending, 350)
    },
    checkAll () {
      for (const area of Object.keys(imageFolders)) this.pending.add(area)
      this.checkPending()
    },
    async checkPending () {
      if (this.busy || this.disposed) return
      const folders = [...this.pending]
      this.pending.clear()
      this.progress = 'Checking required images…'
      let repaired = 0
      try {
        for (const area of folders) {
          if (this.disposed) return
          try {
            repaired += await repairImages(this.workspace, area, this.theme, [], this.recordRepair)
            this.$delete(this.issues, area)
          } catch (error) {
            this.$set(this.issues, area, `The live image check failed. Changes to this folder are blocked. ${error.message}`)
          }
        }
        if (repaired) this.notice = `Required images replaced: ${repaired}. Filenames are in ATM/ATM.log in the Aurora folder.`
        if (folders.includes(this.area) || !this.names.length) await this.refresh()
      } finally {
        this.progress = ''
        this.schedule()
      }
    },
    async run (label, action) {
      if (this.busy) return
      this.progress = label
      this.error = ''
      this.notice = ''
      let focus
      try {
        focus = await action()
      } catch (error) {
        this.error = error.message
      } finally {
        await this.refresh(focus)
        this.progress = ''
        this.schedule()
      }
    },
    add (event) {
      const files = Array.from(event.target.files)
      event.target.value = ''
      if (!files.length) return
      this.run('Importing images…', async () => {
        const { added, failed } = await importImages(this.workspace, this.area, files)
        this.notice = `Imported: ${added.length}. Skipped: ${failed.length}.`
        this.error = failed.slice(0, 3).join(' · ')
        return added
      })
    },
    async remove () {
      const targets = this.selected
      const label = targets.length === 1 ? targets[0] : `${targets.length} images`
      if (!await this.ask(`Delete from ${this.area}?`, `Delete ${label}? Required filenames will receive replacement images. Other selected files will be removed.`, 'Delete')) return
      this.run('Deleting images…', async () => {
        const replaced = await repairImages(this.workspace, this.area, this.theme, targets, this.recordRepair)
        this.notice = `Deleted: ${targets.length}. Replacements: ${replaced}.`
        return []
      })
    },
    async shuffle () {
      if (!await this.ask(`Shuffle ${this.area}?`, 'Saved games will show the new images. Player defaults and placeholders stay in place.', 'Randomize')) return
      this.run('Shuffling images…', async () => {
        const count = await shuffleImages(this.workspace, this.area)
        this.notice = count ? `Images shuffled: ${count}.` : 'Fewer than two images can be shuffled.'
        return []
      })
    },
    async setPlayer () {
      if (!await this.ask('Change the player default?', `Swap ${this.selected[0]} with ${this.spec.player}? Saved games using either name will show the other image.`, 'Swap images')) return
      this.run('Swapping images…', async () => [await playerDefault(this.workspace, this.area, this.selected[0])])
    },
    async backup () {
      if (!await this.ask(`Back up ${this.area}?`, 'The current folder will replace its backup. The original archive stays unchanged.', 'Back up')) return
      this.run('Backing up images…', async () => {
        await this.workspace.backup(this.area)
        this.notice = `Backed up ${this.area}.`
      })
    },
    async restore (area) {
      const title = area ? `Restore ${area}?` : 'Restore all five image folders?'
      const message = area ? `Replace the current images in ${area} with the last folder backup?` : 'Replace flags, race portraits, medals, ships and stations with the originals in ATM/Backups/Originals.zip?'
      if (!await this.ask(title, `${message} Changes made since the backup may be lost.`, area ? 'Restore backup' : 'Restore all originals')) return
      this.run('Restoring images…', async () => {
        await restoreImages(this.workspace, area, this.theme, this.recordRepair)
        this.notice = area ? `Restored ${area} from the folder backup.` : 'Restored all five image folders from Originals.zip.'
        return []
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
.image-warning {
  color: var(--ae-ink);
  margin-bottom: 8px;
}
.image-message {
  overflow-wrap: anywhere;
}
.image-tools {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  align-items: center;
}
.image-choice {
  flex: 0 1 200px;
  min-width: 144px;
}
.image-sheet {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(min(144px, 100%), 1fr));
  gap: 12px 8px;
}
.picture {
  position: relative;
  display: flex;
  align-items: center;
  flex-direction: column;
  gap: 4px;
  padding: 8px;
  min-width: 0;
  color: var(--ae-ink);
  font-size: calc(12px * var(--ae-font-scale));
}
.frame {
  display: grid;
  place-items: center;
  width: 100%;
  height: 96px;
  background: var(--ae-chrome);
}
.frame img {
  width: 100%;
  height: 96px;
  object-fit: contain;
}
.ribbons .frame,
.ribbons img {
  height: 40px;
}
.filename {
  font-family: var(--ae-mono);
  max-width: 100%;
}
.player .frame {
  outline: 2px solid #d5a12b;
}
.player-label {
  font-weight: 500;
}
.picture:hover .filename {
  text-decoration: underline;
}
.picture[aria-pressed="true"] {
  box-shadow: inset 0 0 0 3px var(--ae-primary);
}
.picture[aria-pressed="true"] .filename {
  font-weight: 600;
}
.picture:focus-visible {
  outline: 2px dashed currentColor;
  outline-offset: 2px;
}
</style>
