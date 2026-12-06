<template>
  <div class="save-status" :class="{ 'error--text': tone === 'bad' }" data-save-status>
    <help-tooltip :text="detail" :disabled="!detail" placement="bottom" dedicated>
      <template #activator="{ on, attrs }"><span class="save-status__summary" tabindex="0" v-bind="attrs" v-on="on"><v-icon x-small :color="tone === 'bad' ? 'error' : null" class="save-status__icon">{{ icon }}</v-icon><span class="save-status__text">{{ text }}</span></span></template>
    </help-tooltip>
    <v-btn v-if="status === 'failed' || recovery.state !== 'ok'" x-small text color="error" class="save-status__retry" data-save-reopen @click="reopen">Reopen save</v-btn>
    <v-btn v-if="capabilityStatus === 'failed'" x-small text color="error" class="save-status__retry" data-capability-retry @click="recheck">Check again</v-btn>
  </div>
</template>

<script>
import { mapGetters, mapState } from 'vuex'

import HelpTooltip from '../help/HelpTooltip.vue'
import { gameTime } from '../../utilities/aurora'
import { describeRecovery } from '../../store/freshness'
import { REFUSALS } from '../../utilities/capabilities'
import { customRoutes } from '../../utilities/sections'

const TICK_MS = 5000

// The wall-clock age of a moment, as the app measured it ("40 s", "3 min", "2 h", "5 d"; null under 5 s, which the caller words as "just now"); the caller adds "ago".
const ageLabel = (ms) => {
  const seconds = Math.max(0, Math.floor(ms / 1000))

  if (seconds < 5) {
    return null
  } else if (seconds < 60) {
    return `${seconds} s`
  } else if (seconds < 3600) {
    return `${Math.floor(seconds / 60)} min`
  } else if (seconds < 86400) {
    return `${Math.floor(seconds / 3600)} h`
  }

  return `${Math.floor(seconds / 86400)} d`
}

// The last successful read, latest refresh, and any inputs whose last read failed.
export default {
  name: 'SaveStatus',
  components: { HelpTooltip },
  data () {
    return {
      now: Date.now(),
      timer: null,
    }
  },
  computed: {
    ...mapState('freshness', {
      read: 'read',
      refresh: 'refresh',
      file: 'file',
      inputs: 'inputs',
      recovery: 'recovery',
    }),
    ...mapGetters('freshness', [
      'status',
      'gameClock',
    ]),
    ...mapState('capabilities', {
      capabilityGeneration: 'generation',
      capabilityMessage: 'message',
    }),
    ...mapGetters('capabilities', {
      capabilityStatus: 'status',
      capabilityLine: 'line',
      refused: 'refused',
    }),
    // The selected game's date at the last successful read, from its own StartYear and seconds, or null when no game is picked.
    gameDate () {
      return this.gameClock ? gameTime(this.gameClock.StartYear, this.gameClock.GameTime).format('YYYY-MM-DD HH:mm') : null
    },
    // The routes whose reads the open page shows: its own, or for a custom page those of the pages it draws from (utilities/sections.js `customRoutes`).
    pageRoutes () {
      return this.$route.path === '/custom' ? customRoutes(this.$store.getters['sections/customPage'](this.$route.query.page)) : [this.$route.path]
    },
    // The open page's inputs whose latest read failed: [{ label, readAt }], `readAt` null when the input never read.
    failedInputs () {
      return this.pageRoutes.flatMap((route) => Object.values(this.inputs[route] || {})).filter(({ failedAt }) => failedAt !== null)
    },
    // The words a refusal of the save is told in: null while the save is not refused.
    refusal () {
      return this.refused ? REFUSALS[this.capabilityLine.reason] : null
    },
    capabilityText () {
      if (this.refusal) {
        return this.refusal.status
      }

      return this.capabilityStatus === 'failed' ? 'the save line could not be checked' : null
    },
    tone () {
      if (this.status === 'failed' || this.recovery.state === 'missing' || this.recovery.state === 'unreadable' || this.failedInputs.length || this.refused || this.capabilityStatus === 'failed') {
        return 'bad'
      }

      return this.status === 'ok' && this.recovery.state === 'ok' ? 'ok' : 'wait'
    },
    icon () {
      if (this.tone === 'bad') {
        return 'mdi-alert-outline'
      }

      return this.tone === 'ok' ? 'mdi-check-circle-outline' : 'mdi-timer-sand'
    },
    readAge () {
      return this.read ? ageLabel(this.now - this.read.at) : null
    },
    readText () {
      if (!this.read) {
        return 'No successful read of the save yet'
      }

      const when = this.readAge ? `${this.readAge} ago` : 'just now'

      return `Read ${when} (wall clock)${this.gameDate ? ` · game date ${this.gameDate}` : ''}`
    },
    // What the watcher's recovery says (missing, unreadable, reopening), in place of the plain refresh line.
    recoveryText () {
      return describeRecovery(this.recovery, this.now)
    },
    refreshText () {
      if (this.recoveryText) {
        return this.recoveryText
      }

      if (this.status === 'reading') {
        return this.read ? 'refreshing, so this read is the previous one' : 'reading'
      } else if (this.status === 'failed') {
        return `stale: the latest refresh failed (${this.refresh.message})`
      }

      return null
    },
    inputsText () {
      if (!this.failedInputs.length) {
        return null
      }

      const parts = this.failedInputs.map(({ label, readAt }) => {
        const age = readAt === null ? null : ageLabel(this.now - readAt)

        return readAt === null ? `${label} never read` : `${label} stale, last read ${age ? `${age} ago` : 'just now'}`
      })

      return `page inputs failed: ${parts.join('; ')}`
    },
    text () {
      return [this.readText, this.refreshText, this.inputsText, this.capabilityText].filter(Boolean).join(' · ')
    },
    // The full account, for the hover text: each fact with its own clock.
    detail () {
      const lines = [this.text]

      if (this.read) {
        lines.push(`Last successful read: ${new Date(this.read.at).toLocaleString()} (wall clock), database copy ${this.read.generation}`)
      }

      if (this.refresh) {
        lines.push(`Latest refresh: ${this.refresh.outcome}, started or ended ${new Date(this.refresh.at).toLocaleString()}, database copy ${this.refresh.generation}`)
      }

      if (this.file) {
        lines.push(`Last file notification: ${this.file.kind}${this.file.message ? ` (${this.file.message})` : ''} at ${new Date(this.file.at).toLocaleString()}. A notification alone is not a read.`)
      }

      if (this.capabilityStatus === 'failed') {
        lines.push(`Save line check of database copy ${this.capabilityGeneration} failed (${this.capabilityMessage}).`)
      }

      return lines.join('\n')
    },
  },
  created () {
    this.timer = setInterval(() => {
      this.now = Date.now()
    }, TICK_MS)
  },
  beforeDestroy () {
    clearInterval(this.timer)
  },
  methods: {
    // Runs the capability check again on the copy now open.
    recheck () {
      this.$store.dispatch('capabilities/retry')
    },
    // Opens the save again now, the automatic retries starting over: the refresh then ends in a probe that succeeds or fails.
    reopen () {
      this.$store.commit('freshness/retryRequested')
    },
  },
}
</script>

<style lang="scss" scoped>
.save-status {
  display: flex;
  flex: none;
  align-items: center;
  gap: 6px;
  min-width: 0;
  margin-inline-start: 12px;
  max-width: 70%;
  font-size: calc(11px * var(--ae-font-scale));
  line-height: 1;
  white-space: nowrap;
  color: var(--ae-muted);
}

.save-status__summary {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  min-width: 0;
}

.save-status__text {
  overflow: hidden;
  text-overflow: ellipsis;
}
</style>
