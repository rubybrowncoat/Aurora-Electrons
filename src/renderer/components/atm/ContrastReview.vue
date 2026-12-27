<template>
  <div data-contrast-review>
    <preview-guard :report="entry.report" :busy="busy" :transferring="transferring" @cancel="$emit('cancel')" @escape="proposal ? reject() : $emit('cancel')" @jump="reveal" />
    <div v-if="proposal" ref="proposal" class="repair mb-3" tabindex="-1" data-repair-proposal>
      <div class="row-head">
        <strong>Proposed changes · Electrons draft only</strong>
        <button type="button" data-reject-repair @click="reject">Reject</button>
        <button v-if="proposal.edits.length" type="button" data-accept-repair :disabled="busy || !proposal.resolved || document !== proposal.original" @click="accept">Accept {{ proposal.edits.length === 1 ? 'repair' : 'set' }}</button>
      </div>
      <div v-if="proposal.skipped.length">No single lightness change met every target at the current opacity for {{ proposal.skipped.map(inkLabel).join(', ') }}.</div>
      <div v-if="proposal.edits.length">
        <div class="edits">
          <span v-for="edit in proposal.edits" :key="edit.path" :data-repair-path="edit.path">{{ inkLabel(edit.path) }} <span class="swatch" :style="{ backgroundColor: edit.from }" /> {{ edit.from }} → <span class="swatch" :style="{ backgroundColor: edit.to }" /> {{ edit.to }}</span>
        </div>
        <div role="status">{{ count(proposal.resolved) }} resolved · {{ count(proposal.outstanding) }} below target ({{ count(proposal.added) }} new) · {{ count(proposal.blocking) }} blocking</div>
        <ul class="effects">
          <li v-for="(row, index) in proposal.comparisons" :key="index">
            <span>{{ row.label }}<template v-if="row.surfacePath"> · {{ inkLabel(row.surfacePath) }}</template> {{ row.state }}</span>
            <span>{{ ratioText(row.previous) }} → {{ ratioText(row.ratio) }} · target {{ row.minimum }}:1</span>
            <strong>{{ row.pass === null ? 'Exempt' : row.pass ? row.failed ? 'Resolved' : 'Pass' : row.failed ? 'Below target' : 'New failure' }}</strong>
          </li>
        </ul>
      </div>
    </div>
    <appearance-file v-show="!proposal" ref="file" :entry="entry" editable :transferring="transferring" :disabled="busy || !!proposal" @suggest="suggest" @locate="$emit('locate', $event)" @use-font="!transferring && $emit('use-font', $event)">
      <button v-if="undoable" type="button" data-undo-repair :disabled="busy" @click="undo">Undo repair</button>
      <button v-if="transferring" type="button" data-keep-transfer :disabled="busy" @click="$emit('keep')">Keep changes</button>
      <template v-else>
        <label v-if="needsAcknowledgement"><input type="checkbox" data-theme-acknowledge :checked="acknowledged" :disabled="busy || !!proposal" @change="$emit('acknowledge', $event.target.checked)">{{ acknowledgement }}</label>
        <button type="button" data-apply-electrons :disabled="blocked" @click="!blocked && $emit('apply')">Apply to Electrons</button>
      </template>
    </appearance-file>
  </div>
</template>

<script>
import AppearanceFile from '../settings/AppearanceFile.vue'
import PreviewGuard from '../settings/PreviewGuard.vue'
import countFormat from '../../mixins/count-format'
import { activeAppearance } from '../../utilities/appearance'
import { ACKNOWLEDGEMENT_WORDS } from '../../utilities/appearance-contrast'
import { proposeRepairs, repairedDocument } from '../../utilities/atm/contrast-repair'
import { inkLabel } from '../../utilities/atm/preview-vision'

export default {
  components: { AppearanceFile, PreviewGuard },
  mixins: [countFormat],
  props: {
    entry: { type: Object, required: true },
    document: { type: Object, required: true },
    acknowledged: Boolean,
    busy: Boolean,
    transferring: Boolean,
  },
  data () {
    return { proposal: null, history: [] }
  },
  computed: {
    needsAcknowledgement () {
      return this.entry.report.findings.length && !this.entry.report.blocking.length
    },
    acknowledgement () {
      const n = this.entry.report.findings.length
      return `${ACKNOWLEDGEMENT_WORDS.before} ${this.count(n)} ${n === 1 ? ACKNOWLEDGEMENT_WORDS.one : ACKNOWLEDGEMENT_WORDS.many}`
    },
    blocked () {
      return this.busy || !!this.proposal || !!this.entry.report.blocking.length || (this.needsAcknowledgement && !this.acknowledged) || activeAppearance() !== this.entry.appearance
    },
    undoable () {
      return !this.proposal && this.history.length && this.history[this.history.length - 1].next === this.document
    },
  },
  watch: {
    document () {
      this.proposal = null
      if (!this.undoable) this.history = []
    },
    transferring () {
      this.proposal = null
    },
  },
  methods: {
    inkLabel,
    ratioText (ratio) {
      return ratio == null ? 'exempt' : `${(Math.floor(ratio * 100) / 100).toFixed(2)}:1`
    },
    reveal () {
      if (!this.proposal) return this.$refs.file.reveal()
      this.$refs.proposal.focus({ preventScroll: true })
      this.$refs.proposal.scrollIntoView({ block: 'center' })
    },
    suggest (path) {
      this.proposal = proposeRepairs(this.document, path)
      this.$nextTick(this.reveal)
    },
    reject () {
      this.proposal = null
      this.$nextTick(this.reveal)
    },
    accept () {
      const next = repairedDocument(this.document, this.proposal)
      if (!next || !this.proposal.resolved || this.busy) return
      this.history.push(Object.freeze({ original: this.document, next, edits: this.proposal.edits }))
      this.change(next)
    },
    undo () {
      if (!this.undoable || this.busy) return
      this.change(repairedDocument(this.document, this.history.pop(), true))
    },
    change (next) {
      this.proposal = null
      this.$emit('acknowledge', false)
      this.$emit('change', next)
      this.$nextTick(this.reveal)
    },
  },
}
</script>

<style scoped>
.repair { color: #172635; background: #fff; padding: 12px; border: 1px solid #536576; font-size: .875rem; overflow-wrap: anywhere; font-variant-numeric: tabular-nums; }
.row-head, .edits, .effects li { display: flex; flex-wrap: wrap; align-items: baseline; gap: 4px 16px; }
.row-head strong, .effects li > :first-child { flex: 1 1 16em; }
.edits { margin: 8px 0; max-height: 16vh; overflow: auto; }
.effects { padding: 0; max-height: 28vh; overflow: auto; }
.effects li { padding: 4px 0; border-top: 1px solid #c6d1da; }
.swatch { display: inline-block; vertical-align: middle; width: 16px; height: 16px; border: 1px solid #536576; }
.repair button { padding: 4px 8px; border: 1px solid #536576; border-radius: 3px; cursor: pointer; color: #153f63; }
.repair button:hover { background: #e4eef8; }
.repair button:disabled { cursor: not-allowed; background: #e7edf2; color: #475b6d; border-color: #778897; }
.repair:focus-visible, .repair :focus-visible { outline: 2px solid #153f63; outline-offset: 2px; }
</style>
