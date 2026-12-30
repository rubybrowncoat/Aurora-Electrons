<template>
  <div class="update-notice" tabindex="-1">
    <span class="d-sr-only" role="status" data-update-status>{{ status }}</span>
    <div v-if="notice" class="update-notice__bar" data-update-notice>
      <v-menu v-model="open" top offset-y nudge-top="8" :close-on-content-click="false" max-width="480" content-class="update-notice__surface">
        <template #activator="{ on, attrs }">
          <button type="button" class="update-notice__open" v-bind="attrs" aria-haspopup="dialog" data-update-open v-on="on"><v-icon x-small class="update-notice__icon">mdi-arrow-up-circle-outline</v-icon>Version {{ version }} is out</button>
        </template>
        <div ref="details" class="update-notice__details" role="dialog" aria-modal="false" :aria-label="`Version ${version}`" tabindex="-1" data-update-details>
          <div class="update-notice__head">
            <div class="update-notice__version">Version {{ version }}<span v-if="published" class="update-notice__date">{{ published }}</span></div>
            <div v-if="notice.title" class="update-notice__title" data-update-title>{{ notice.title }}</div>
          </div>
          <div v-if="lines.length" class="update-notice__notes" tabindex="0" role="region" aria-label="Release notes" data-update-notes>
            <div v-for="(entry, index) in lines" :key="index" :class="`update-notice__line update-notice__line--${entry.kind}`"><template v-for="(run, position) in entry.runs"><strong v-if="run.kind === 'strong'" :key="position">{{ run.text }}</strong><code v-else-if="run.kind === 'code'" :key="position">{{ run.text }}</code><template v-else>{{ run.text }}</template></template></div>
          </div>
          <div class="update-notice__foot">
            <external-link :href="url" data-update-link>Open the release page</external-link>
            <v-btn small text data-update-dismiss @click="dismissNotice">Dismiss this version</v-btn>
          </div>
        </div>
      </v-menu>
      <button type="button" class="update-notice__close" :aria-label="`Dismiss version ${version}`" data-update-close @click="dismissNotice"><v-icon size="14">mdi-close</v-icon></button>
    </div>
  </div>
</template>

<script>
import { mapActions, mapGetters } from 'vuex'

import ExternalLink from '../ExternalLink.vue'
import { lineToRead, noteLines, releaseUrl, versionOf } from '../../utilities/app-updates'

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
    ...mapGetters('appUpdates', ['notice']),
    ...mapGetters('capabilities', {
      saveLine: 'line',
      saveStatus: 'status',
    }),

    // The line a release has to read, or undefined while a save is being opened or checked: the previous one then stays, so a reload of the save does not take the notice away and bring it back.
    line () {
      return this.saveLine || this.saveStatus === 'failed' || (this.started && !this.database) ? lineToRead(this.saveLine) : undefined
    },
    version () {
      return versionOf(this.notice)
    },
    // The line a screen reader hears when it changes; its element is always there, as one that arrives with its text is not read out.
    status () {
      return this.notice ? `Version ${this.version} of Aurora Electrons is out.` : this.dismissed ? `Version ${this.dismissed} is dismissed.` : ''
    },
    published () {
      return this.notice.publishedAt ? new Date(this.notice.publishedAt).toISOString().slice(0, 10) : ''
    },
    lines () {
      return noteLines(this.notice.notes)
    },
    url () {
      return releaseUrl(this.notice.tag)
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
    notice (notice) {
      if (!notice) {
        this.open = false
      }
    },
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
      'dismiss',
      'start',
    ]),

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
      this.dismissed = this.version
      await this.dismiss(this.notice.tag)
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

.update-notice__foot {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 16px;
  padding: 8px 8px 8px 16px;
  border-top: 1px solid var(--ae-border);
}
</style>
