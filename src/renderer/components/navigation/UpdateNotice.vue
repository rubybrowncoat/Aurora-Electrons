<template>
  <div class="update-notice" tabindex="-1">
    <span class="d-sr-only" role="status" data-update-status>{{ status }}</span>
    <div v-if="notice || previous" class="update-notice__bar" data-update-notice>
      <v-menu ref="menu" v-model="open" top offset-y nudge-top="8" :close-on-content-click="false" max-width="480" min-width="480" content-class="update-notice__surface">
        <template #activator="{ on, attrs }">
          <button type="button" class="update-notice__open" v-bind="attrs" aria-haspopup="dialog" data-update-open v-on="on"><v-icon x-small class="update-notice__icon">mdi-arrow-up-circle-outline</v-icon>Version {{ version }} {{ summary }}</button>
        </template>
        <div ref="details" class="update-notice__details" role="dialog" aria-modal="false" :aria-label="`Version ${version}`" tabindex="-1" data-update-details>
          <div v-if="notice" class="update-notice__head">
            <div class="update-notice__version">Version {{ version }}<span v-if="published" class="update-notice__date">{{ published }}</span></div>
            <div v-if="notice.title" class="update-notice__title" data-update-title>{{ notice.title }}</div>
          </div>
          <div v-if="notice && lines.length" class="update-notice__notes" tabindex="0" role="region" aria-label="Release notes" data-update-notes>
            <div v-for="(entry, index) in lines" :key="index" :class="`update-notice__line update-notice__line--${entry.kind}`"><template v-for="(run, position) in entry.runs"><strong v-if="run.kind === 'strong'" :key="position">{{ run.text }}</strong><code v-else-if="run.kind === 'code'" :key="position">{{ run.text }}</code><template v-else>{{ run.text }}</template></template></div>
          </div>
          <div v-if="notice" class="update-notice__download" data-update-download>
            <template v-if="asset">
              <div class="update-notice__file">
                <span>{{ asset.name }} ({{ size }})</span>
                <v-btn v-if="phase !== 'saved'" ref="action" small outlined :ripple="false" :aria-disabled="String(phase === 'saving')" data-update-action @click="toggleDownload">{{ busy ? 'Cancel' : phase ? 'Retry' : 'Download' }}</v-btn>
              </div>
              <div v-if="busy" role="progressbar" :aria-label="asset.name" :aria-valuenow="percent">{{ message }} {{ percent }}%</div>
              <div v-else>{{ message }}</div>
              <div v-if="transfer && transfer.leftover">Could not delete the temporary file in Downloads: {{ transfer.leftover }}</div>
            </template>
            <template v-else>The file size or SHA-256 is missing or invalid. Check the release page for the file.</template>
          </div>
          <div v-if="previous" class="update-notice__download" data-update-previous>
            <div class="update-notice__file">Previous download: {{ previous.asset.name }}</div>
            <div v-if="notice && notice.tag === previous.tag">The file now on offer differs from the previous download.</div>
            <div>{{ outcome(previous) }}</div>
            <div v-if="previous.leftover">Could not delete the temporary file in Downloads: {{ previous.leftover }}</div>
          </div>
          <div class="update-notice__foot">
            <external-link :href="url" data-update-link>Open the release page</external-link>
            <v-btn small text :disabled="busy" data-update-dismiss @click="dismissNotice">{{ notice ? 'Dismiss this version' : 'Dismiss result' }}</v-btn>
          </div>
        </div>
      </v-menu>
      <button v-if="!busy" type="button" class="update-notice__close" :aria-label="notice ? `Dismiss version ${version}` : 'Dismiss download result'" data-update-close @click="dismissNotice"><v-icon size="14">mdi-close</v-icon></button>
    </div>
  </div>
</template>

<script>
import { mapActions, mapGetters } from 'vuex'

import ExternalLink from '../ExternalLink.vue'
import { lineToRead, noteLines, releaseUrl, versionOf } from '../../utilities/app-updates'

const FAILURES = {
  network: 'Download failed.',
  disk: 'Cannot save the file in Downloads.',
  exists: 'A file with this name already exists in Downloads.',
  timeout: 'Download timed out.',
  size: 'File size does not match GitHub.',
  digest: 'SHA-256 does not match GitHub.',
  cancelled: 'Download cancelled.',
}

// How long a start has to open its save before the app counts as having none.
const OPENING_MS = 5000

// The footer's word that a newer release is out (store/appUpdates.js `notice`). It appears without taking focus or covering anything; the release's title, notes and link open from it. The notes are drawn as text, never as markup.
export default {
  name: 'UpdateNotice',
  components: { ExternalLink },
  data () {
    return {
      open: false,
      // Whether the app has had its time to open a save.
      started: false,
      // The version dismissed last, for the status line.
      dismissed: null,
    }
  },
  computed: {
    ...mapGetters(['database']),
    ...mapGetters('appUpdates', ['notice', 'delivery']),
    ...mapGetters('capabilities', {
      saveLine: 'line',
      saveStatus: 'status',
    }),

    // The line a release has to read, or undefined while a save is being opened or checked: the previous one then stays, so a reload of the save does not take the notice away and bring it back.
    line () {
      return this.saveLine || this.saveStatus === 'failed' || (this.started && !this.database) ? lineToRead(this.saveLine) : undefined
    },
    version () {
      return versionOf(this.notice || this.previous)
    },
    asset () {
      return this.delivery.asset
    },
    size () {
      return this.asset.size < 100000 ? `${this.asset.size.toLocaleString('en-GB')} bytes` : `${(this.asset.size / 1000000).toFixed(1)} MB`
    },
    transfer () {
      return this.delivery.transfer
    },
    previous () {
      return this.delivery.previous
    },
    phase () {
      return this.transfer?.phase
    },
    busy () {
      return this.phase === 'downloading' || this.phase === 'saving'
    },
    percent () {
      return Math.floor(this.transfer.received * 100 / this.asset.size)
    },
    summary () {
      if (this.busy) return `at ${this.percent}%`
      if (this.previous?.leftover) return this.notice ? 'is out. Check previous download' : 'cleanup failed'
      if (!this.notice) return 'download result'
      if (this.transfer?.leftover) return 'cleanup failed'
      if (this.phase === 'saved') return 'saved'
      if (this.phase === 'failed') return 'download failed'

      return 'is out'
    },
    message () {
      if (!this.transfer) return 'Save to Downloads without installing.'
      if (this.busy) return this.phase === 'saving' ? 'Saving to Downloads:' : 'Downloading:'

      return this.outcome(this.transfer)
    },
    // The line a screen reader hears when it changes; its element is always there, as one that arrives with its text is not read out.
    status () {
      if (this.transfer) return `${this.asset.name}: ${this.message}${this.transfer.leftover ? ' Could not delete the temporary file.' : ''}`

      const offer = this.notice ? `Version ${this.version} of Aurora Electrons is out.` : ''

      if (this.previous) return `${offer} Previous download: ${this.previous.asset.name}. ${this.outcome(this.previous)}${this.previous.leftover ? ' Could not delete the temporary file.' : ''}`

      return offer || (this.dismissed ? `Version ${this.dismissed} is dismissed.` : '')
    },
    published () {
      return this.notice.publishedAt ? new Date(this.notice.publishedAt).toISOString().slice(0, 10) : ''
    },
    lines () {
      return noteLines(this.notice.notes)
    },
    url () {
      return releaseUrl((this.notice || this.previous).tag)
    },
  },
  watch: {
    line: {
      immediate: true,
      handler (line) {
        if (line !== undefined) {
          this.$store.commit('appUpdates/line', line)
        }
      },
    },
    // Opened by the player: the keyboard goes on inside, and Escape closes it.
    open (open) {
      if (open) {
        this.focusDetails()
      }
    },
    phase (phase) {
      if ((phase === 'saved' || this.previous) && this.$refs.action?.$el === document.activeElement) this.$refs.details.focus({ preventScroll: true })
      this.fitNotice()
    },
    notice: 'fitNotice',
    previous: 'fitNotice',
  },
  created () {
    this.timer = setTimeout(() => { this.started = true }, OPENING_MS)
    this.start()
  },
  beforeDestroy () {
    clearTimeout(this.timer)
  },
  methods: {
    ...mapActions('appUpdates', [
      'download',
      'cancel',
      'dismiss',
      'dismissResult',
      'start',
    ]),

    // A new offer or a result can change the height. Keep the lower edge above the footer.
    fitNotice () {
      if (!this.notice && !this.previous) this.open = false
      else if (this.open) this.$nextTick(() => this.$refs.menu?.updateDimensions())
    },

    outcome (result) {
      if (result.phase === 'saved') return 'Size and SHA-256 verified. Saved to Downloads.'

      return FAILURES[result.reason] + (result.removed ? ' Temporary file deleted.' : '')
    },

    toggleDownload () {
      if (this.phase === 'downloading') this.cancel(this.notice.tag)
      else if (!this.busy) this.download(this.notice.tag)
    },

    // The menu makes and shows its content a few frames after it opens, and an element not shown yet takes no focus.
    focusDetails (frames = 30) {
      const { details } = this.$refs

      if (details && details.getClientRects().length) {
        details.focus({ preventScroll: true })
      } else if (this.open && frames) {
        requestAnimationFrame(() => this.focusDetails(frames - 1))
      }
    },

    // The control pressed goes away with the notice. The focus stays at its place in the footer, so the next Tab goes on from there.
    async dismissNotice () {
      if (this.notice) {
        this.dismissed = this.version
        await this.dismiss(this.notice.tag)
      } else {
        this.dismissed = null
        await this.dismissResult(this.previous.asset.digest)
      }
      this.open = false
      this.$el.focus({ preventScroll: true })
    },
  },
}
</script>

<style lang="scss" scoped>
.update-notice {
  position: relative;
  flex: none;
  outline: none;
}

.update-notice__bar {
  display: flex;
  align-items: center;
  margin-inline-start: 12px;
  font-size: calc(11px * var(--ae-font-scale));
  line-height: 1;
  white-space: nowrap;
}

.update-notice__open,
.update-notice__close {
  display: inline-flex;
  align-items: center;
  height: 24px;
  border-radius: 4px;
  color: var(--ae-ink);

  &:hover {
    background: var(--ae-hover);
  }

  &:focus-visible {
    outline: 2px solid var(--ae-primary);
    outline-offset: -2px;
  }
}

.update-notice__open {
  gap: 5px;
  padding-inline: 6px;
}

.update-notice__close {
  justify-content: center;
  width: 24px;

  .v-icon.v-icon {
    color: inherit;
  }
}

.update-notice__icon.v-icon {
  color: var(--ae-primary);
}

.update-notice__details {
  display: flex;
  flex-direction: column;
  max-height: min(520px, calc(100vh - 80px));
  border: 1px solid var(--ae-border);
  border-radius: 4px;
  background: var(--ae-card);
  color: var(--ae-ink);
  font-size: calc(13px * var(--ae-font-scale));
  line-height: 1.5;
  outline: none;
}

.update-notice__head {
  padding: 14px 16px 12px;
}

.update-notice__version {
  color: var(--ae-muted);
  font-size: calc(12px * var(--ae-font-scale));
}

.update-notice__date {
  margin-inline-start: 8px;
}

.update-notice__title {
  margin-top: 2px;
  font-size: calc(15px * var(--ae-font-scale));
  font-weight: 500;
  overflow-wrap: anywhere;
}

.update-notice__notes {
  flex: 1 1 auto;
  min-height: 0;
  padding: 12px 16px;
  overflow-y: auto;
  overflow-wrap: anywhere;
  border-top: 1px solid var(--ae-border);

  &:focus-visible {
    outline: 2px solid var(--ae-primary);
    outline-offset: -2px;
  }
}

.update-notice__line + .update-notice__line {
  margin-top: 6px;
}

.update-notice__line--heading {
  font-weight: 700;

  .update-notice__line + & {
    margin-top: 14px;
  }
}

.update-notice__line--item {
  padding-inline-start: 14px;
  text-indent: -10px;

  &::before {
    content: '• ';
  }
}

.update-notice__notes code {
  padding: 0 4px;
  background: var(--ae-chrome);
  color: var(--ae-ink);
  font-family: var(--ae-mono);
  font-size: .92em;
}

.update-notice__download {
  padding: 8px 16px;
  border-top: 1px solid var(--ae-border);
  overflow-wrap: anywhere;
  font-variant-numeric: tabular-nums;
}

.update-notice__file {
  display: flex;
  align-items: center;
  justify-content: space-between;
  flex-wrap: wrap;
  min-height: 28px;
  gap: 8px;
  margin-bottom: 4px;
  font-weight: 500;
}

.update-notice__foot {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 16px;
  padding: 8px 8px 8px 16px;
  border-top: 1px solid var(--ae-border);
}
</style>
