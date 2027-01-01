<template>
  <div class="panel-body" data-armour-samples>
    <div v-guide-anchor="'armour-replay.samples.controls'" class="armour-line">
      <template v-if="!imported">
        <v-btn-toggle v-model="mode" mandatory dense aria-label="Hits to sample">
          <v-btn small value="replay">Replay hits</v-btn>
          <v-btn v-guide-anchor="'armour-replay.samples.mode'" small value="salvos">Weapon salvos</v-btn>
        </v-btn-toggle>
        <v-text-field v-model="trials" type="number" min="1" :max="maximum" label="Trials" dense outlined hide-details data-sample-count />
        <v-text-field v-model="seed" type="number" min="0" max="4294967295" label="Seed" dense outlined hide-details data-sample-seed />
        <template v-if="!salvos">
          <v-btn v-if="!running" small color="primary" :disabled="!current" data-sample-run @click="runCurrent">{{ saved ? 'Compare A and B' : 'Run samples' }}</v-btn>
          <v-btn small outlined :disabled="running || !current" data-sample-keep @click="keep">{{ saved ? 'Replace A' : 'Keep as A' }}</v-btn>
          <v-btn v-if="saved" small text :disabled="running" @click="clear">Clear A</v-btn>
        </template>
      </template>
      <v-btn v-if="running && !salvos" small outlined data-sample-cancel @click="cancel">Cancel</v-btn>
      <div v-if="!salvos" class="d-flex align-center ml-auto">
        <v-btn small text :disabled="running" data-sample-import @click="$refs.file.click()">Import JSON</v-btn>
        <input ref="file" type="file" accept=".json,application/json" class="d-none" @change="readFile">
        <v-btn v-if="outcome && !outcome.incomplete" small outlined data-sample-export @click="download">Export JSON</v-btn>
      </div>
    </div>
    <div v-if="salvos" v-guide-anchor="'armour-replay.samples.salvos'" class="salvo-editor mt-4">
      <div class="armour-line">
        <v-text-field v-model="batch.width" label="Columns" inputmode="numeric" dense outlined hide-details />
        <v-text-field v-model="batch.minLayers" label="Fewest layers" inputmode="numeric" dense outlined hide-details />
        <v-text-field v-model="batch.maxLayers" label="Most layers" inputmode="numeric" dense outlined hide-details />
        <v-text-field v-model="batch.shields" label="Full shields" inputmode="decimal" dense outlined hide-details />
        <v-text-field v-model="batch.recharge" label="Recharge (points/s)" inputmode="decimal" dense outlined hide-details />
      </div>
      <div class="caption text--secondary mt-2">Each trial starts with intact armour and full shields. All thicknesses face the same strikes. Only the time between salvos allows shields to recharge, up to full strength.</div>
      <div v-for="(group, index) in batch.groups" :key="group.id" class="salvo-group mt-4" role="group" :aria-label="`Salvo ${index + 1}`">
        <span class="subtitle-2">Salvo {{ index + 1 }}</span>
        <v-select v-model="group.weapon" :items="profiles" item-value="text" label="Weapon" class="salvo-weapon" dense outlined hide-details return-object />
        <v-text-field v-if="group.weapon.family !== 'meson'" v-model="group.damage" label="Damage per hit" inputmode="decimal" dense outlined hide-details />
        <v-text-field v-else v-model="group.retardation" label="Retardation" inputmode="decimal" dense outlined hide-details />
        <v-text-field v-model="group.hits" label="Hits" inputmode="numeric" dense outlined hide-details />
        <v-text-field v-if="index" v-model="group.delay" label="Gap before (s)" inputmode="numeric" dense outlined hide-details />
        <div v-if="batch.groups.length > 1" class="salvo-remove">
          <help-tooltip prose="Remove salvo"><template #activator="{ on, attrs }"><v-btn icon :aria-label="`Remove salvo ${index + 1}`" v-bind="attrs" v-on="on" @click="removeSalvo(index)"><v-icon>mdi-delete-outline</v-icon></v-btn></template></help-tooltip>
        </div>
      </div>
      <div v-if="batch.groups.some(group => group.weapon.family === 'meson')" class="caption mt-2">Meson hits do one point of damage each and ignore shields. Retardation is a fraction from 0 to 1.</div>
      <div class="armour-line mt-3">
        <v-btn small outlined :disabled="batch.groups.length >= maxSalvos" @click="addSalvo"><v-icon small left>mdi-plus</v-icon>Add salvo</v-btn>
        <span class="caption">{{ count(hitCount) }} of {{ count(maxHits) }} landed hits · Resolved in list order</span>
        <v-spacer />
        <v-btn v-if="running" small outlined data-sample-cancel @click="cancel">Cancel</v-btn>
        <v-btn v-else small color="primary" @click="compareLayers">Compare layers</v-btn>
      </div>
    </div>
    <v-alert v-if="problem" type="warning" dense outlined class="mt-2 mb-0" role="alert">{{ problem }}</v-alert>
    <div v-if="!salvos" class="caption text--secondary mt-2">Each trial resets the target and samples new impact columns and meson rolls. Only damage through the armour counts as penetration. Bypass and extra intensity damage are separate.</div>
    <div v-if="!salvos && !current && !imported" class="body-2 mt-2">Complete the target and hit sequence to run samples.</div>
    <div v-if="imported" class="mt-3">
      <strong>{{ outcome ? 'Replayed from file' : 'File preview' }} · {{ count(imported.count) }} trials · Seed {{ imported.seed }}</strong>
      <div class="caption">These are historical inputs from a file, not observations in the open save. The replay recalculates the figures.</div>
      <v-btn small outlined class="mr-2" :disabled="running" data-sample-replay @click="start(imported)">Replay file</v-btn>
      <v-btn small text :disabled="running" @click="dismiss">Close file</v-btn>
    </div>
    <div v-if="!salvos && (saved || imported)" class="mt-3" data-sample-variants>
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
    <div v-if="outcome" v-guide-anchor="'armour-replay.samples.results'" class="mt-3">
      <armour-distribution v-if="!salvos" :outcome="outcome" />
      <template v-else>
        <div class="body-2" role="status" data-sample-status>
          <strong>{{ salvoStatus }}: {{ count(outcome.counts.evaluated) }} of {{ count(outcome.descriptor.input.count) }} {{ outcome.descriptor.input.count === 1 ? 'trial' : 'trials' }}</strong>
          <span class="ml-3 caption">Seed {{ outcome.descriptor.input.seed }}</span>
        </div>
        <template v-if="layerRows.length">
          <v-simple-table dense class="salvo-results">
            <thead>
              <tr>
                <th scope="col">Layers</th>
                <th scope="col" class="text-right">Mean internal damage (points)</th>
                <th scope="col" class="text-right">Any penetration</th>
                <th scope="col" class="text-right">Any breach</th>
              </tr>
            </thead>
            <tbody>
              <tr v-for="row in layerRows" :key="row.layers" :data-salvo-layers="row.layers">
                <th scope="row">{{ count(row.layers) }}</th>
                <td>
                  <div class="salvo-mean">
                    <span aria-hidden="true"><i class="primary" :style="{ width: `${peak ? 100 * (row.mean + row.bypass) / peak : 0}%` }" /></span>
                    <strong>{{ count(row.mean + row.bypass, 5) }}</strong>
                  </div>
                </td>
                <td class="text-right">{{ count(row.penetration.value * 100, 3) }}%</td>
                <td class="text-right">{{ count(row.breach.value * 100, 3) }}%</td>
              </tr>
            </tbody>
          </v-simple-table>
          <div class="caption text--secondary mt-1">Estimates exclude extra intensity damage. <span v-if="layerRows[0].bypass">Each mean includes {{ count(layerRows[0].bypass) }} points of microwave damage to electronics. These bypass armour and do not count as penetration.</span></div>
        </template>
        <div v-else class="body-2 mt-1">No trial finished at every thickness.</div>
      </template>
    </div>
  </div>
</template>

<script>
import countFormat from '../../mixins/count-format'
import { armourReport, changedInputs, MAX_REPORT_BYTES, readArmourReport } from '../../utilities/armour-report'
import { armourSalvoRun, armourSampleRun, MAX_SALVO_HITS, MAX_SALVOS, MAX_TRIALS } from '../../utilities/armour-samples'
import { ARMOUR_FAMILIES } from '../../utilities/armour-replay'
import { downloadText } from '../../utilities/download'
import { createRunSlot, TERMINATION } from '../../utilities/search-run'
import HelpTooltip from '../help/HelpTooltip.vue'
import ArmourDistribution from './ArmourDistribution.vue'

const nextTask = () => new Promise((resolve) => setTimeout(resolve, 0))
const numberOf = (text) => text.trim() === '' ? null : Number(text)
const profiles = Object.entries(ARMOUR_FAMILIES).flatMap(([family, label]) => (family === 'conventional' ? ['Plasma carronade', 'Gauss cannon', 'Conventional missile'] : [label]).map((text) => ({ family, text })))
const salvo = (id, hits = '1') => ({ id, weapon: profiles[0], damage: '4', hits, delay: '0', retardation: '0' })
const labels = { width: 'Columns', thickness: 'Layers', shields: 'Shields', sizeHS: 'Size (HS)', damage: 'Existing damage', noArmour: 'No armour' }

export default {
  name: 'ArmourSamples',
  components: { ArmourDistribution, HelpTooltip },
  mixins: [countFormat],
  props: { current: { type: Object, default: null } },
  data: () => ({
    labels,
    profiles,
    maximum: MAX_TRIALS,
    maxSalvos: MAX_SALVOS,
    maxHits: MAX_SALVO_HITS,
    seed: '1',
    trials: '1000',
    mode: 'replay',
    batch: { width: '89', minLayers: '5', maxLayers: '6', shields: '0', recharge: '0', groups: [salvo(1, '120')] },
    nextSalvo: 2,
    saved: null,
    imported: null,
    outcome: null,
    problem: '',
    running: false,
    progress: 0,
  }),
  computed: {
    salvos() { return this.mode === 'salvos' },
    hitCount() {
      let total = 0

      for (const group of this.batch.groups) {
        const hits = numberOf(group.hits)

        if (!Number.isSafeInteger(hits) || hits < 1) return null
        total += hits
      }
      return total
    },
    layerRows() { return this.outcome.result?.rows || [] },
    peak() { return Math.max(...this.layerRows.map((row) => row.mean + row.bypass)) },
    salvoStatus() {
      if (!this.outcome.incomplete) return 'Complete'
      return this.outcome.termination === TERMINATION.TIME_BUDGET ? 'Incomplete (time limit reached)' : 'Incomplete (cancelled)'
    },
    variants() { return this.imported ? [this.imported.a, this.imported.b].filter(Boolean) : [this.saved, this.current].filter(Boolean) },
    changes() { return this.variants.length === 2 ? changedInputs(...this.variants) : [] },
  },
  watch: {
    current() { if (!this.salvos) this.dismiss() },
    mode: 'dismiss',
    batch: { deep: true, handler: 'dismiss' },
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
    addSalvo() {
      this.batch.groups.push(salvo(this.nextSalvo++))
    },
    removeSalvo(index) {
      this.batch.groups.splice(index, 1)
      if (!index) this.batch.groups[0].delay = '0'
    },
    compareLayers() {
      const { width, minLayers, maxLayers, shields, recharge, groups } = this.batch

      this.start({
        count: numberOf(this.trials),
        seed: numberOf(this.seed),
        width: numberOf(width),
        minLayers: numberOf(minLayers),
        maxLayers: numberOf(maxLayers),
        shields: numberOf(shields),
        recharge: numberOf(recharge),
        groups: groups.map(({ weapon: { family }, damage, hits, retardation, delay }) => ({ family, damage: family === 'meson' ? 1 : numberOf(damage), hits: numberOf(hits), retardation: family === 'meson' ? numberOf(retardation) : null, delay: numberOf(delay) })),
      })
    },
    async start(input) {
      this.problem = ''
      this.outcome = null
      this.progress = 0
      let run

      try {
        run = this.slot.start(this.salvos ? armourSalvoRun(input) : armourSampleRun(input))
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
.salvo-editor {
  container-type: inline-size;
}
.salvo-group {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 12px;
}
.salvo-group .subtitle-2 {
  flex: 0 0 68px;
}
.salvo-group .v-input {
  flex: 1 1 128px;
  max-width: 148px;
  min-width: 0;
}
.salvo-group .salvo-weapon {
  flex-basis: 232px;
  max-width: 280px;
}
@container (min-width: 756px) {
  .salvo-group {
    display: grid;
    grid-template-columns: 68px minmax(232px, 280px) repeat(3, minmax(120px, 148px)) 36px;
  }
  .salvo-group .salvo-remove {
    grid-column: -2;
  }
}
.salvo-results th:first-child {
  text-align: left;
}
.salvo-mean {
  display: grid;
  align-items: center;
  grid-template-columns: 1fr minmax(10ch, max-content);
  gap: 12px;
  text-align: right;
}
.salvo-mean i {
  display: block;
  height: 8px;
}
.sample-changes {
  max-height: 220px;
  overflow: auto;
}
</style>
