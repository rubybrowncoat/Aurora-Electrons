<template>
  <span class="picture">
    <img v-if="url && !failed" :src="url" alt="" draggable="false" @error="failed = true">
    <span v-else-if="failed">Unreadable</span>
    <span v-else-if="!workspace || missing">{{ missing ? 'Missing' : file }}</span>
  </span>
</template>

<script>
export default {
  props: {
    workspace: { type: Object, default: null },
    file: { type: String, required: true },
    area: { type: String, default: 'Medals' },
    revision: { type: Number, default: 0 },
    bytes: { type: Uint8Array, default: null },
  },
  data () {
    return { url: '', failed: false, missing: false }
  },
  watch: {
    file: 'refresh',
    revision: 'refresh',
    bytes: 'refresh',
  },
  mounted () {
    if (this.workspace || this.bytes) {
      this.observer = new IntersectionObserver(([entry]) => {
        this.visible = entry.isIntersecting
        this.refresh()
      })
      this.observer.observe(this.$el)
    }
  },
  beforeDestroy () {
    this.observer?.disconnect()
    this.release()
  },
  methods: {
    release () {
      this.pending = null
      if (this.url) {
        URL.revokeObjectURL(this.url)
        this.url = ''
      }
    },
    async refresh () {
      this.release()
      if (!this.visible) {
        return
      }
      this.failed = this.missing = false
      const read = this.bytes || this.workspace.read(this.area, this.file)
      this.pending = read
      try {
        const bytes = await read
        if (this.pending === read) {
          this.missing = !bytes
          if (bytes) {
            this.url = URL.createObjectURL(new Blob([bytes]))
          }
        }
      } catch {
        if (this.pending === read) {
          this.failed = true
        }
      }
    },
  },
}
</script>

<style scoped>
.picture { display: grid; place-items: center; width: 100%; min-height: 36px; font-size: calc(12px * var(--ae-font-scale)); overflow-wrap: anywhere; }
.picture img { width: 100%; height: 36px; object-fit: contain; }
</style>
