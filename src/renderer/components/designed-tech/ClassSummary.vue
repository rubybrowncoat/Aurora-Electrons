<template>
  <div class="class-summary" data-class-summary>
    <div class="class-summary__head">
      <span class="subtitle-2">Class summary<provenance-mark :rule="rule" /></span>
      <span class="class-summary__tools">
        <v-switch v-model="narrow" label="Narrow" aria-label="Narrow text form" dense hide-details class="mt-0 pt-0" data-class-summary-narrow />
        <v-btn small outlined :disabled="!summary" aria-label="Copy the class summary text" data-class-summary-copy @click="copy"><v-icon small left>mdi-content-copy</v-icon>Copy</v-btn>
      </span>
    </div>
    <div v-if="loading" class="body-2 text--secondary mt-2">Reading the class…</div>
    <div v-else-if="error" class="body-2 error--text mt-2" data-class-summary-error>The class could not be read ({{ error }}).</div>
    <template v-else-if="summary">
      <pre class="class-summary__text" data-class-summary-text>{{ summary.text }}</pre>
      <div class="caption text--secondary mt-1" data-class-summary-caveat>Stored figures; a class designed under older technology may differ from the game's own summary.</div>
      <div v-if="summary.unknown.length" class="caption text--secondary mt-1" data-class-summary-unknown>Shown as unknown, missing from the save: {{ summary.unknown.join('; ') }}.</div>
    </template>
    <div v-else-if="inputs === null" class="body-2 text--secondary mt-2">The class is not one of the race's.</div>
    <div v-if="message" class="caption text--secondary mt-1" data-class-summary-message>{{ message }}</div>
  </div>
</template>

<script>
import { mapGetters } from 'vuex'

import ProvenanceMark from '../page/ProvenanceMark.vue'
import { SUMMARY_RULE, classSummaryText, loadClassSummaryInputs } from '../../utilities/class-summary'

export default {
  name: 'ClassSummary',
  components: { ProvenanceMark },
  props: {
    classId: { type: Number, required: true },
  },
  data() {
    return {
      narrow: false,
      rule: SUMMARY_RULE,
      inputs: undefined,
      loading: false,
      error: '',
      message: '',
      request: 0,
    }
  },
  computed: {
    ...mapGetters(['database', 'GameID', 'RaceID']),

    summary() {
      return this.inputs ? Object.freeze(classSummaryText(this.inputs, { narrow: this.narrow })) : null
    },
  },
  watch: {
    classId: { handler: 'load', immediate: true },
    GameID: 'load',
    RaceID: 'load',
    narrow() {
      this.message = ''
    },
  },
  methods: {
    async load() {
      const request = ++this.request

      this.message = ''
      this.error = ''

      if (!this.database) {
        this.inputs = undefined

        return
      }

      this.loading = true

      try {
        const inputs = await loadClassSummaryInputs(this.database, this.GameID, this.RaceID, this.classId)

        if (request === this.request) {
          this.inputs = inputs === null ? null : Object.freeze(inputs)
        }
      } catch (error) {
        if (request === this.request) {
          this.inputs = undefined
          this.error = error && error.message ? error.message : String(error)
        }
      } finally {
        if (request === this.request) {
          this.loading = false
        }
      }
    },

    // Copies the text as shown, in the form shown.
    async copy() {
      try {
        await navigator.clipboard.writeText(this.summary.text)
        this.message = 'The summary was copied.'
      } catch (error) {
        this.message = `The summary could not be copied (${error && error.message ? error.message : 'the clipboard is not available'}).`
      }
    },
  },
}
</script>

<style lang="scss">
.class-summary {
  .class-summary__head {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: 8px 16px;
  }

  .class-summary__tools {
    display: flex;
    align-items: center;
    gap: 16px;
  }

  .class-summary__text {
    margin-top: 8px;
    padding: 8px 12px;
    overflow-x: auto;
    font-family: Consolas, 'Courier New', monospace;
    font-size: 0.75rem;
    line-height: 1.45;
    white-space: pre;
    border: 1px solid rgba(128, 128, 128, 0.35);
    border-radius: 4px;
  }
}
</style>
