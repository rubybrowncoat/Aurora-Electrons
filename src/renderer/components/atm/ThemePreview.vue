<template>
  <div class="atm-theme-preview">
    <preview-deck v-bind="sample" v-on="actions">
      <button ref="open" type="button" class="atm-preview-pop" @click="openWindow">{{ detached ? 'Show preview window' : 'Open preview window' }}</button>
    </preview-deck>
    <p v-if="blocked" role="alert">The preview window could not open. Allow pop-ups or use the preview on this page.</p>
    <div hidden>
      <preview-deck v-if="detached" ref="popup" v-bind="sample" v-on="actions" />
    </div>
  </div>
</template>

<script>
import { iconUrl } from '../../utilities/atm/icons-svg'
import { isElectrons, previewColors, suggestPair } from '../../utilities/atm/preview-vision'
import PreviewDeck from './PreviewDeck.vue'
import styles from './preview.css?raw'

const filenames = ['fleet.svg', 'colonysummary.svg', 'research.svg', 'class.svg', 'commanders.svg', 'galactic.svg']

async function toolbarSamples (workspace) {
  let files

  try {
    files = await workspace.list('Icons')
  } catch {
    return []
  }
  const available = new Map(files.map((file) => [file.toLowerCase(), file]))
  const preferred = filenames.map((name) => {
    const file = available.get(name)

    available.delete(name)
    return file
  })
  const spare = preferred.includes(undefined) ? [...available.values()].sort((a, b) => a.localeCompare(b)) : []
  let next = 0

  return Promise.all(preferred.map(async (preferredFile) => {
    const file = preferredFile || spare[next++]

    if (!file) return null
    try {
      const bytes = await workspace.read('Icons', file)

      return bytes && iconUrl(bytes)
    } catch {
      // Unavailable or unsafe icons use the built-in sample drawings.
      return null
    }
  }))
}

export default {
  components: { PreviewDeck },
  props: {
    theme: { type: Object, required: true },
    document: { type: Object, default: null },
    electrons: Boolean,
    disabled: Boolean,
    workspace: { type: Object, default: null },
    active: Boolean,
  },
  data () {
    return {
      icons: [],
      detached: false,
      blocked: false,
      proposal: null,
      history: { theme: null, document: null },
      view: { scene: null, selected: null, first: 'normal', second: 'deuteranopia', compare: false, aids: true, advice: false, conflict: null },
    }
  },
  computed: {
    scene () { return this.view.scene || (this.electrons && this.document ? 'interface' : 'windows') },
    target () { return isElectrons(this.scene) ? 'document' : 'theme' },
    actions () { return { setting: this.setting, edit: this.edit, suggest: this.suggest, reject: this.reject, accept: this.accept, undo: this.undo } },
    sample () {
      const proposal = this.proposal
      const draft = proposal ? proposal.next : this[this.target]
      const colors = this.target === 'document' ? previewColors(draft) : draft.colors
      return { theme: this.theme, icons: this.icons, colors, scene: this.scene, view: this.view, hasDocument: Boolean(this.document), proposal, undo: this.history[this.target], disabled: this.disabled }
    },
  },
  watch: {
    theme () { this.changed('theme') },
    document () { this.changed('document') },
    scene () {
      this.view.selected = null
      this.reject()
    },
    workspace: {
      immediate: true,
      handler (workspace) {
        this.unsubscribe?.()
        this.unsubscribe = null
        this.iconRequest = null
        this.icons = []
        if (!workspace) return
        this.unsubscribe = workspace.onChange((area) => {
          if (area === 'Icons' && (this.active || this.detached)) this.readIcons()
        })
        if (this.active || this.detached) this.readIcons()
      },
    },
    active (active) {
      if (active && !this.detached) this.readIcons()
    },
  },
  mounted () {
    window.addEventListener('pagehide', this.closeWindow)
  },
  beforeDestroy () {
    window.removeEventListener('pagehide', this.closeWindow)
    this.closeWindow()
    this.unsubscribe?.()
    this.iconRequest = null
  },
  methods: {
    async readIcons () {
      if (!this.workspace) return
      const request = this.iconRequest = toolbarSamples(this.workspace)
      const icons = await request

      if (request === this.iconRequest) this.icons = icons
    },
    openWindow () {
      if (this.popup && !this.popup.closed) {
        this.popup.focus()
        return
      }
      const popup = window.open('about:blank', 'atm-preview', 'popup,width=1060,height=760')

      this.blocked = !popup
      if (!popup) return
      popup.opener = null
      const doc = popup.document
      const style = doc.createElement('style')
      const parent = getComputedStyle(this.$el)

      style.textContent = styles
      doc.head.appendChild(style)
      doc.title = 'Theme preview'
      doc.documentElement.lang = 'en'
      doc.body.style.color = parent.color
      doc.body.style.backgroundColor = parent.getPropertyValue('--ae-card')
      doc.body.style.fontFamily = parent.fontFamily
      doc.body.style.setProperty('--ae-font-scale', parent.getPropertyValue('--ae-font-scale'))
      doc.body.style.setProperty('--ae-mono', parent.getPropertyValue('--ae-mono'))
      this.popup = popup
      this.detached = true
      popup.addEventListener('pagehide', this.forgetWindow, { once: true })
      // Both scenes remain Vue children of this editor. No HTML, scripts or theme data are sent to a second application.
      this.$nextTick(() => {
        if (this.popup === popup && !popup.closed) doc.body.appendChild(this.$refs.popup.$el)
      })
    },
    setting (key, value) {
      this.reject()
      this.view[key] = value
    },
    changed (target) {
      if (this.target === target) this.reject()
      if (this.history[target]?.next !== this[target]) this.history[target] = null
    },
    suggest (pair, key) {
      if (this.disabled) return
      this.view.scene = this.scene
      this.proposal = suggestPair(this[this.target], pair, key)
      this.view.conflict = this.proposal ? null : key
    },
    reject () {
      this.proposal = null
      this.view.conflict = null
    },
    accept () {
      const proposal = this.proposal
      if (this.disabled || !proposal || proposal.source !== this[this.target]) return
      this.history[this.target] = Object.freeze({ key: proposal.key, source: proposal.source, next: proposal.next, prior: this.history[this.target] })
      this.view.selected = proposal.key
      this.reject()
      this.$emit(this.target, proposal.next)
    },
    undo () {
      const entry = this.history[this.target]
      if (this.disabled || !entry || entry.next !== this[this.target]) return
      this.history[this.target] = entry.prior
      this.reject()
      this.$emit(this.target, entry.source)
    },
    edit (ink) {
      this.reject()
      this.view.scene = this.scene
      this.view.selected = ink
      if (this.detached) window.focus()
      this.$emit(this.target === 'document' ? 'locate' : 'edit', ink)
    },
    forgetWindow () {
      if (this.active && this.detached) this.$refs.open?.focus({ preventScroll: true })
      this.popup = null
      this.detached = false
    },
    closeWindow () {
      this.popup?.close()
      this.forgetWindow()
    },
  },
}
</script>

<style src="./preview.css"></style>
