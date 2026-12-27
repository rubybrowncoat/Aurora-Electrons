<template>
  <div class="atm-theme-preview">
    <preview-scene ref="inline" :theme="theme" :icons="icons" :selected="selected" @edit="edit">
      <button type="button" class="atm-preview-pop" @click="openWindow">{{ detached ? 'Show preview window' : 'Open preview window' }}</button>
    </preview-scene>
    <p v-if="blocked" role="alert">The preview window could not open. Allow pop-ups or use the preview on this page.</p>
    <div hidden>
      <preview-scene v-if="detached" ref="popup" :theme="theme" :icons="icons" :initial="initial" :selected="selected" @edit="edit" />
    </div>
  </div>
</template>

<script>
import { iconUrl } from '../../utilities/atm/icons-svg'
import PreviewScene from './PreviewScene.vue'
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
  components: { PreviewScene },
  props: {
    theme: { type: Object, required: true },
    workspace: { type: Object, default: null },
    active: Boolean,
  },
  data () {
    return { icons: [], detached: false, initial: 'windows', blocked: false, selected: null }
  },
  watch: {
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
      this.initial = this.$refs.inline.scene
      this.detached = true
      popup.addEventListener('pagehide', this.forgetWindow, { once: true })
      // Both scenes remain Vue children of this editor. No HTML, scripts or theme data are sent to a second application.
      this.$nextTick(() => {
        if (this.popup === popup && !popup.closed) doc.body.appendChild(this.$refs.popup.$el)
      })
    },
    edit (ink) {
      this.selected = ink
      if (this.detached) window.focus()
      this.$emit('edit', ink)
    },
    forgetWindow () {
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
