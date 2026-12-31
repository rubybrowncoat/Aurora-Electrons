<template>
  <div class="panel-body" data-armour-samples>
    <div v-guide-anchor="'armour-replay.samples.controls'" class="armour-line">
      <template v-if="!imported">
        <v-text-field v-model="trials" type="number" min="1" :max="maximum" label="Trials" dense outlined hide-details data-sample-count />
        <v-text-field v-model="seed" type="number" min="0" max="4294967295" label="Seed" dense outlined hide-details data-sample-seed />
        <v-btn v-if="!running" small color="primary" :disabled="!current" data-sample-run @click="runCurrent">{{ saved ? 'Compare A and B' : 'Run samples' }}</v-btn>
        <v-btn small outlined :disabled="running || !current" data-sample-keep @click="keep">{{ saved ? 'Replace A' : 'Keep as A' }}</v-btn>
        <v-btn v-if="saved" small text :disabled="running" @click="clear">Clear A</v-btn>
      </template>
      <v-btn v-if="running" small outlined data-sample-cancel @click="cancel">Cancel</v-btn>
      <div class="d-flex align-center ml-auto">
        <v-btn small text :disabled="running" data-sample-import @click="$refs.file.click()">Import JSON</v-btn>
        <input ref="file" type="file" accept=".json,application/json" class="d-none" @change="readFile">
        <v-btn v-if="outcome && !outcome.incomplete" small outlined data-sample-export @click="download">Export JSON</v-btn>
      </div>
    </div>
    <v-alert v-if="problem" type="warning" dense outlined class="mt-2 mb-0" role="alert">{{ problem }}</v-alert>
    <div class="caption text--secondary mt-2">Each trial resets the target and samples new impact columns and meson rolls. Only damage through the armour counts as penetration. Bypass and extra intensity damage are separate.</div>
    <div v-if="!current && !imported" class="body-2 mt-2">Complete the target and hit sequence to run samples.</div>
    <div v-if="imported" class="mt-3">
      <strong>{{ outcome ? 'Replayed from file' : 'File preview' }} · {{ count(imported.count) }} trials · Seed {{ imported.seed }}</strong>
      <div class="caption">These are historical inputs from a file, not observations in the open save. The replay recalculates the figures.</div>
      <v-btn small outlined class="mr-2" :disabled="running" data-sample-replay @click="start(imported)">Replay file</v-btn>
      <v-btn small text :disabled="running" @click="dismiss">Close file</v-btn>
    </div>
    <div v-if="saved || imported" class="mt-3" data-sample-variants>
      <div v-for="(variant, index) in variants" :key="index" class="body-2">
        <strong>{{ index ? 'B' : 'A' }} · {{ variant.provenance.kind }}</strong> · {{ description(variant) }}
      </div>
      <div v-if="changes.length" class="sample-changes">
        <v-simple-table dense>
          <thead><tr><th>Changed input</th><th>A</th><th>B</th></tr></thead>
          <tbody><tr v-for="change in changes" :key="change.field"><td>{{ labels[change.field] || change.field }}</td><td>{{ display(change.left) }}</td><td>{{ display(change.right) }}</td></tr></tbody>
        </v-simple-table>
      </div>
      <div v-else-if="variants.length === 2" class="caption text--secondary">Identical target and hits.</div>
    </div>
    <div v-if="running" class="mt-3">
      <div class="caption">Trials complete: {{ Math.floor(progress * 100) }}%</div>
      <v-progress-linear :value="100 * progress" aria-label="Trials complete" />
    </div>
    <armour-distribution v-if="outcome" v-guide-anchor="'armour-replay.samples.results'" :outcome="outcome" class="mt-3" />
  </div>
</template>

<script>
import countFormat from '../../mixins/count-format'
import { armourReport, changedInputs, MAX_REPORT_BYTES, readArmourReport } from '../../utilities/armour-report'
import { armourSampleRun, MAX_TRIALS } from '../../utilities/armour-samples'
import { ARMOUR_FAMILIES } from '../../utilities/armour-replay'
import { downloadText } from '../../utilities/download'
import { createRunSlot, TERMINATION } from '../../utilities/search-run'
import ArmourDistribution from './ArmourDistribution.vue'

const nextTask = () => new Promise((resolve) => setTimeout(resolve, 0))
const numberOf = (text) => text.trim() === '' ? null : Number(text)
const labels = { width: 'Columns', thickness: 'Layers', shields: 'Shields', sizeHS: 'Size (HS)', damage: 'Existing damage', noArmour: 'No armour' }

export default {
  name: 'ArmourSamples',
  components: { ArmourDistribution },
  mixins: [countFormat],
  props: { current: { type: Object, default: null } },
  data: () => ({ labels, maximum: MAX_TRIALS, seed: '1', trials: '1000', saved: null, imported: null, outcome: null, problem: '', running: false, progress: 0 }),
  computed: {
    variants() { return this.imported ? [this.imported.a, this.imported.b].filter(Boolean) : [this.saved, this.current].filter(Boolean) },
    changes() { return this.variants.length === 2 ? changedInputs(...this.variants) : [] },
  },
  watch: {
    current: 'dismiss',
    trials: 'dismiss',
    seed: 'dismiss',
  },
  created() {
    this.slot = createRunSlot()
    this.fileGeneration = 0
  },
  beforeDestroy() {
    this.fileGeneration++
    this.slot.invalidate(TERMINATION.CLOSED)
  },
  methods: {
    display(value) {
      if (value === null) return 'None'
      if (typeof value === 'boolean') return value ? 'Yes' : 'No'
      if (Array.isArray(value)) return value.map(({ column, depth }) => `${column}:${depth}`).join(', ') || 'Intact'
      if (typeof value === 'object') return `${ARMOUR_FAMILIES[value.family]} · ${value.damage} damage${value.retardation === null ? '' : ` · Retardation ${value.retardation}`}`
      return value
    },
    description({ target, shots }) {
      return `${target.noArmour ? 'No armour' : `${target.width} columns × ${target.thickness} layers`} · Shields ${target.shields ?? 'unknown'} · ${shots.length} ${shots.length === 1 ? 'hit' : 'hits'}`
    },
    dismiss() {
      this.fileGeneration++
      this.slot.invalidate()
      this.running = false
      this.outcome = null
      this.imported = null
      this.problem = ''
    },
    keep() {
      this.dismiss()
      this.saved = this.current
    },
    clear() {
      this.dismiss()
      this.saved = null
    },
    runCurrent() {
      this.dismiss()
      this.start({ a: this.saved || this.current, b: this.saved ? this.current : null, seed: numberOf(this.seed), count: numberOf(this.trials) })
    },
    async start(input) {
      this.problem = ''
      this.outcome = null
      this.progress = 0
      let run

      try {
        run = this.slot.start(armourSampleRun(input))
      } catch (error) {
        this.problem = error.message
        return
      }
      this.running = true
      while (run.running) {
        run.advance()
        this.progress = run.progress
        if (run.running) await nextTask()
        if (!this.slot.isCurrent(run)) return
      }
      this.running = false
      const outcome = this.slot.publish(run)
      if (outcome.error) this.problem = outcome.error
      else this.outcome = outcome
    },
    cancel() { this.slot.cancel() },
    download() { downloadText(JSON.stringify(armourReport(this.outcome)), 'armour-analysis.json') },
    async readFile(event) {
      const file = event.target.files[0]

      if (!file) return
      event.target.value = ''
      const generation = ++this.fileGeneration

      try {
        if (file.size > MAX_REPORT_BYTES) throw new RangeError('Choose an armour analysis file up to 8 MB.')
        const text = await file.text()

        if (generation !== this.fileGeneration) return
        const imported = readArmourReport(text)

        this.clear()
        this.imported = imported
      } catch (error) {
        if (generation === this.fileGeneration) this.problem = `File not opened: ${error.message}${this.imported ? ' The earlier file and its results are unchanged.' : this.saved || this.outcome ? ' The current analysis is unchanged.' : ''}`
      }
    },
  },
}
</script>

<style scoped>
.sample-changes {
  max-height: 220px;
  overflow: auto;
}
</style>
