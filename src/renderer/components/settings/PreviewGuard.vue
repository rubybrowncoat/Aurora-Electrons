<template>
  <div class="preview-guard" data-contrast-bar role="group" aria-label="Electrons preview">
    <button ref="cancel" type="button" class="cancel" :disabled="busy" aria-keyshortcuts="Escape" :data-cancel-electrons="outer ? null : ''" :data-preset-action="outer ? 'cancel' : null" @click="$emit('cancel')">Cancel<span>{{ transferring ? ' transfer' : ' preview' }}</span> <kbd>Esc</kbd></button>
    <button v-if="!compact" type="button" data-jump-review @click="jump">{{ report.blocking.length ? 'Blocked' : 'Contrast' }}<span> · {{ report.findings.length }}</span></button>
  </div>
</template>

<script>
export default {
  props: {
    report: { type: Object, default: null },
    busy: Boolean,
    transferring: Boolean,
    outer: Boolean,
    compact: Boolean,
  },
  mounted () {
    // Use the app bar's flexible space. A floating control covers fields and a folded Settings panel hides even fixed-position children.
    const search = document.querySelector('.app-bar .search-button')
    search?.before(this.$el)
    window.addEventListener('keydown', this.escape, true)
    if (this.compact) return
    const focus = () => this.$refs.cancel.focus({ preventScroll: true })
    if (!this.busy) return focus()
    // The editor mounts this guard before the preview command releases its busy state. A disabled button cannot take focus.
    const stop = this.$watch('busy', () => {
      stop()
      this.$nextTick(focus)
    })
  },
  beforeDestroy () {
    window.removeEventListener('keydown', this.escape, true)
    this.$el.remove()
  },
  methods: {
    async jump () {
      const key = 'settings.display'
      if (this.$store.getters['sections/isFolded'](key)) {
        await this.$store.dispatch('sections/fold', { key, folded: false })
        await this.$nextTick()
      }
      this.$emit('jump')
    },
    escape (event) {
      if (event.key !== 'Escape' || event.defaultPrevented || event.isComposing || event.repeat || this.busy) return
      // Inspect the layers before their own handlers can remove them. A plain editable field is not an overlay.
      if (document.querySelector('.v-dialog__content--active, .v-menu__content.menuable__content__active, dialog[open], .rail__item--peek, .rail__empire--peek, .sections-drawer.v-navigation-drawer--open')) return
      event.preventDefault()
      event.stopPropagation()
      const details = event.target.closest?.('details[open]')
      if (details) {
        details.open = false
        details.querySelector('summary').focus()
      } else {
        this.$emit('escape')
      }
    },
  },
}
</script>

<style scoped>
/* Even a file that sets every role to the page colour must leave a way out. */
.preview-guard { display: flex; flex: none; align-items: center; gap: 8px; margin-right: 16px; font-size: .875rem; line-height: 1.4; white-space: nowrap; }
.preview-guard button { padding: 4px 8px; min-height: 32px; border: 1px solid #536576; border-radius: 3px; color: #172635; background: #fff; font: inherit; cursor: pointer; }
.preview-guard button:hover { background: #e4eef8; }
.preview-guard .cancel { background: #172635; color: #fff; }
.preview-guard .cancel:hover { background: #153f63; }
.preview-guard button:disabled { cursor: not-allowed; }
.preview-guard :focus-visible { outline: 2px solid #fff; outline-offset: 0; box-shadow: 0 0 0 4px #153f63; }
.preview-guard .cancel kbd { font: inherit; margin-left: 4px; color: #fff; padding: 0 4px; background: transparent; border: 1px solid #fff; }
@media (max-width: 960px) {
  .preview-guard { gap: 4px; margin-right: 8px; }
  .preview-guard kbd, .preview-guard span { position: absolute; width: 1px; height: 1px; padding: 0; border: 0; overflow: hidden; clip-path: inset(50%); }
}
</style>
