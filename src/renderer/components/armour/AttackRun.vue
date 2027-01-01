<template>
  <div class="attack-run" data-attack-run>
    <attack-orders v-if="!archive && scenario.canExport" :value="orders" :scenario="scenario" :comparing="comparing" @input="$emit('orders', $event)" />
    <div v-guide-anchor="'armour-replay.attack.run'" class="attack-run-head">
      <div class="attack-toolbar mb-3">
        <h3 ref="heading" tabindex="-1" class="subtitle-1 font-weight-medium">Replay and trials</h3>
        <v-spacer />
        <v-btn v-if="archive" small text data-attack-file-close @click="closeFile">Close report</v-btn>
        <v-btn v-else small text @click="$emit('edit')">Edit setup</v-btn>
        <v-btn small text :disabled="running" data-attack-import @click="$refs.file.click()">Open report</v-btn>
        <input ref="file" class="d-none" type="file" accept=".json,application/json" data-attack-file @change="readFile">
        <v-btn v-if="published" small outlined :disabled="running" data-attack-download @click="download">Export report</v-btn>
      </div>
      <template v-if="!archive">
        <div class="attack-toolbar attack-run-options">
          <v-select v-model="mode" dense outlined hide-details label="Calculation" :items="calculations" data-attack-mode />
          <v-text-field v-if="sampling" v-model="trials" type="number" min="2" :max="maximum" dense outlined hide-details label="Trials" data-attack-trials />
          <v-text-field v-if="mode !== 'rolls'" v-model="seed" type="number" min="0" max="4294967295" dense outlined hide-details label="Seed" data-attack-seed />
          <v-text-field v-else v-model="supplied" dense outlined hide-details label="Rolls in order" class="attack-rolls" data-attack-rolls />
          <v-btn v-if="!running" ref="start" small color="primary" :disabled="!prepared.plan" data-attack-start @click="run">{{ comparing ? 'Compare defences' : sampling ? saved ? 'Compare A and B' : 'Run trials' : 'Replay attack' }}</v-btn>
          <v-btn v-else ref="cancel" small outlined data-attack-cancel @click="cancel">Cancel</v-btn>
          <v-btn v-if="!comparing" small outlined :disabled="running || !prepared.plan" data-attack-keep @click="keep">{{ saved ? 'Replace A' : 'Keep as A' }}</v-btn>
          <v-btn v-if="saved && !comparing" small text :disabled="running" data-attack-forget @click="forget">Clear A</v-btn>
        </div>
        <p v-if="!scenario.canExport" class="body-2 mt-2 mb-0">{{ scenario.support === null ? 'Select the supporting ship or remove support.' : 'Select a source for each ship. For a manual ship, start with the hull size and armour, then add any weapons. Correct any marked inputs or load a worked example.' }} A report can be opened without changing the setup.</p>
        <p v-else-if="prepared.problem" class="body-2 mt-2 mb-0" role="status" data-attack-problem>{{ prepared.problem }}</p>
        <p v-else-if="mode === 'rolls'" class="caption text--secondary mt-2 mb-0">Separate rolls with commas. The calculation stops at the first missing or invalid roll.</p>
        <p v-else class="caption text--secondary mt-2 mb-0">A seed repeats the modelled draws, not a battle from the save. {{ sampling ? 'Each trial starts from the same ship states.' : '' }}</p>
        <div v-if="comparing" class="mt-2 body-2" data-defence-pair>
          <strong>A · Saved assignments</strong> and <strong>B · Proposed assignments</strong> face the same attack. B uses the hypothetical column from Weapon Readiness. Matching events use the same rolls.
        </div>
        <div v-else-if="saved" class="mt-3 body-2" data-attack-pair>
          <div><strong>A · Kept</strong> · {{ description(saved) }}</div>
          <div v-if="prepared.plan"><strong>B · Current</strong> · {{ description(prepared.plan) }}</div>
          <div class="caption text--secondary">{{ sampling ? 'Change the setup for B. Both attacks use the same seed and match draws by event.' : 'The single replay uses the current setup. A is kept for the next comparison.' }}</div>
        </div>
      </template>
      <div v-else class="body-2" data-attack-archive>
        <strong>Recalculated from a report</strong> · Game {{ request.a.scenario.scope.GameID }}, race {{ request.a.scenario.scope.RaceID }}
        <div>These inputs come from the file, not the open save. The recalculated results match the report.</div>
        <div v-for="key in variants" :key="key"><strong v-if="request.b">{{ key.toUpperCase() }} · </strong>{{ description(request[key]) }}</div>
        <v-btn v-if="running" ref="cancel" small outlined class="mt-2" data-attack-cancel @click="cancel">Cancel</v-btn>
      </div>
      <div v-if="running" class="mt-3" role="status" data-attack-progress>
        <div class="caption">{{ importing ? 'Checking report' : 'Calculating attack' }}<span v-if="total > 1"> · {{ count(done) }} of {{ count(total) }} trials</span></div>
        <v-progress-linear v-if="total > 1" :value="100 * done / total" aria-label="Attack trials calculated" />
      </div>
      <v-alert v-if="problem" type="warning" dense outlined class="mt-3 mb-0" role="alert" data-attack-error>{{ problem }}</v-alert>
    </div>
    <div v-if="published" :key="resultKey" v-guide-anchor="'armour-replay.attack.result'" class="attack-result" data-attack-result>
      <div class="body-2" role="status" data-attack-status>
        <strong :class="{ 'warning--text': outcome.incomplete }">{{ status }}</strong>
        <span v-if="request.rolls"> · {{ count(replay.draws.length) }} of {{ count(request.rolls.length) }} supplied rolls used</span>
        <span v-else> · Seed {{ request.seed }}</span>
        <span v-if="outcome.incomplete"> · An unfinished attack cannot establish survival.</span>
        <span v-else-if="request.count === 1"> · {{ endReason }}</span>
      </div>
      <attack-statistics v-if="request.count > 1" :outcome="outcome" />
      <div v-if="request.count > 1" class="attack-toolbar my-3">
        <v-select v-if="request.b" v-model="selected" :items="comparing && !archive ? defenceChoices : choices" label="Inspect attack" dense outlined hide-details data-attack-variant />
        <v-checkbox v-if="side.partial" v-model="showPartial" dense hide-details class="mt-0" label="Inspect unfinished trial" data-attack-partial />
        <strong class="body-2">Trial {{ count(trialNumber) }} of {{ count(request.count) }}</strong>
      </div>
      <p v-if="fire" class="body-2 mt-2 mb-0" data-defence-outcome>
        <strong>Target's beam and CIWS fire this trial:</strong> {{ count(fire.shots) }} shots · {{ count(fire.misses) }} misses · {{ count(fire.decoys) }} decoy hits · {{ count(fire.surplus) }} surplus shots · {{ count(fire.kills) }} missiles destroyed.
        <br>Warheads reaching the target: {{ count(fire.warheads) }} · Hits: {{ count(fire.landed) }}.
      </p>
      <div v-if="replay.pending.salvos || replay.pending.burns || replay.pending.hits" class="body-2 mt-2" data-attack-pending>
        <strong>{{ replay.stopped ? 'Pending when the attack stopped' : 'Still pending at the end of the planned increments' }}</strong> · Salvos: {{ count(replay.pending.salvos) }} · Acid burns: {{ count(replay.pending.burns) }} · Hit records: {{ count(replay.pending.hits) }}
      </div>
      <attack-chronology :key="`${selected}:${trialNumber}`" :plan="request[selected]" :replay="replay" />
    </div>
  </div>
</template>

<script>
import countFormat from '../../mixins/count-format'
import { prepareAttackPlan } from '../../utilities/attack-plan'
import { exportAttackReport, MAX_ATTACK_REPORT_BYTES } from '../../utilities/attack-report'
import { attackJob, attackRequest } from '../../utilities/attack-run'
import { MAX_ATTACK_TRIALS } from '../../utilities/attack-trials'
import { defencePair, defensiveFire } from '../../utilities/defence-replay'
import { downloadText } from '../../utilities/download'
import { createRunSlot, TERMINATION } from '../../utilities/search-run'
import AttackChronology from './AttackChronology.vue'
import AttackOrders from './AttackOrders.vue'
import AttackStatistics from './AttackStatistics.vue'

const label = (side) => side.basis?.name || (side.source === 'manual' ? 'Manual' : 'Unknown')

export default {
  name: 'AttackRun',
  components: { AttackChronology, AttackOrders, AttackStatistics },
  mixins: [countFormat],
  props: {
    scenario: { type: Object, required: true },
    orders: { type: Object, required: true },
    example: { type: Object, default: null },
    defender: { type: Object, default: null },
  },
  data() {
    return {
      modes: [{ value: 'seed', text: 'Seeded attack' }, { value: 'rolls', text: 'Supplied rolls' }, { value: 'trials', text: 'Trials' }],
      mode: this.defender?.changes ? 'defence' : this.example ? 'rolls' : 'seed',
      defenceChoices: [{ value: 'a', text: 'A · Saved' }, { value: 'b', text: 'B · Proposed' }],
      seed: String(this.example?.seed ?? 1),
      supplied: this.example?.rolls.join(', ') ?? '',
      trials: '1000',
      maximum: MAX_ATTACK_TRIALS,
      saved: null,
      live: null,
      archive: null,
      problem: '',
      running: false,
      importing: false,
      done: 0,
      total: 0,
      resultKey: 0,
      selected: 'a',
      showPartial: true,
      choices: [{ value: 'a', text: 'A · Kept' }, { value: 'b', text: 'B · Current' }],
    }
  },
  computed: {
    comparing() { return this.mode === 'defence' && Boolean(this.defender?.changes) },
    calculations() { return this.defender?.changes ? [{ value: 'defence', text: 'Defence trials' }, ...this.modes] : this.modes },
    prepared() {
      if (!this.scenario.canExport) return { plan: null }

      return this.comparing ? defencePair(this.scenario, this.orders, this.defender) : prepareAttackPlan(this.scenario, this.orders)
    },
    sampling() { return this.mode === 'trials' || this.comparing },
    fire() {
      if (!this.published || this.replay.stopped || !this.replay.ships[1]) return null
      if (this.archive ? !this.replay.events.some(({ type }) => type === 'launch-fired' || type === 'defence-blocked') : !this.defender) return null

      return defensiveFire(this.replay)
    },
    published() { return this.archive || this.live },
    request() { return this.published.request },
    outcome() { return this.published.outcome },
    variants() { return this.request.b ? ['a', 'b'] : ['a'] },
    side() { return this.outcome[this.selected] },
    replay() { return (this.showPartial && this.side.partial) || this.side.replay },
    trialNumber() { return this.showPartial && this.side.partial ? this.outcome.completed + 1 : 1 },
    endReason() {
      const [firer, target] = this.replay.ships
      if (target.ship.Destroyed) return 'Target destroyed'
      if (firer.ship.Destroyed) return 'Firing ship destroyed'

      return 'End of the planned increments'
    },
    status() {
      if (this.request.count === 1) return this.outcome.incomplete ? 'Attack incomplete' : 'Attack complete'

      return `${this.outcome.incomplete ? 'Stopped' : 'Finished'} · ${this.count(this.outcome.completed)} of ${this.count(this.request.count)} ${this.request.b ? 'pairs' : 'trials'} complete`
    },
  },
  watch: {
    scenario: 'reset',
    defender(value) {
      if (this.mode === 'defence' || value?.changes) this.mode = value?.changes ? 'defence' : 'seed'
      this.forget()
    },
    example(value) {
      this.supplied = value?.rolls.join(', ') ?? ''
      if (this.saved) this.mode = 'trials'
      else if (value) {
        this.mode = 'rolls'
        this.seed = String(value.seed)
      } else if (this.mode === 'rolls') this.mode = 'seed'
    },
    orders: { deep: true, handler: 'reset' },
    mode: 'reset',
    seed: 'reset',
    trials: 'reset',
    supplied: 'reset',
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
    focusControls() {
      this.$refs.heading.focus()
      this.$refs.heading.scrollIntoView({ block: 'center' })
    },
    description({ scenario, options }) {
      const { attacker, target, support, geometry } = scenario
      const grid = target.armour === 'none' ? 'No armour' : target.values.width && target.values.thickness ? `${this.count(target.values.width)} × ${this.count(target.values.thickness)} armour` : 'Armour unknown'
      const seconds = options.increments.reduce((total, step) => total + step.seconds, 0)

      return `${label(attacker)} to ${label(target)}${support ? ` · Supporting ship: ${label(support)}` : ''} · ${this.count(geometry.rangeKm, 2)} km · ${grid} · ${this.span(seconds)}`
    },
    reset() {
      this.fileGeneration++
      this.slot.invalidate()
      this.slot.clear()
      this.running = this.importing = false
      this.problem = ''
      this.live = this.archive = null
      this.selected = 'a'
      this.showPartial = true
    },
    keep() {
      this.reset()
      this.saved = Object.freeze(structuredClone(this.prepared.plan))
      this.mode = 'trials'
    },
    forget() {
      this.reset()
      this.saved = null
    },
    run() {
      this.reset()
      try {
        const request = attackRequest({ current: this.prepared.plan, saved: this.comparing ? this.prepared.baseline : this.saved, mode: this.comparing ? 'trials' : this.mode, seed: this.seed, trials: this.trials, supplied: this.supplied })
        this.start({ request })
      } catch (error) {
        this.problem = error.message
      }
    },
    async start(input) {
      const file = input.text != null
      this.running = true
      this.importing = file
      this.problem = ''
      this.done = 0
      this.total = input.request?.count ?? 0
      let job
      try {
        job = this.slot.start(attackJob(input, (done, total) => {
          this.done = done
          this.total = total
        }))
      } catch (error) {
        this.running = this.importing = false
        this.problem = 'The calculation could not start. Check the inputs and try again.'
        return
      }
      this.$nextTick(() => { this.$refs.cancel?.$el.focus() })
      await job.finished
      const result = this.slot.publish(job)
      if (!result) return
      this.slot.clear()
      const focus = document.activeElement === this.$refs.cancel?.$el
      this.running = this.importing = false
      if (result.error) {
        this.problem = file ? `Report not opened. ${result.error}` : result.error
      } else {
        const value = Object.freeze({ request: result.request || input.request, outcome: result.outcome })
        if (file) this.archive = value
        else this.live = value
        this.selectResult()
      }
      if (focus) this.$nextTick(() => (this.$refs.start?.$el || this.$refs.heading).focus())
    },
    selectResult() {
      const result = this.published?.outcome
      const first = result?.a.partial || result?.a.replay
      const leftStopped = first && (first.stopped || Object.values(first.pending).some(Boolean))
      this.selected = result?.b && result.incomplete && !leftStopped ? 'b' : 'a'
      this.showPartial = true
      this.resultKey++
    },
    cancel() {
      this.slot.cancel()
    },
    download() {
      try {
        downloadText(exportAttackReport(this.request, this.outcome), 'ship-attack.json')
      } catch (error) {
        this.problem = error.message
      }
    },
    async readFile(event) {
      const file = event.target.files[0]
      if (!file) return
      event.target.value = ''
      const generation = ++this.fileGeneration
      try {
        if (file.size > MAX_ATTACK_REPORT_BYTES) throw new RangeError(`Choose a report up to ${MAX_ATTACK_REPORT_BYTES / 1048576} MiB.`)
        const text = await file.text()
        if (generation === this.fileGeneration) await this.start({ text })
      } catch (error) {
        if (generation === this.fileGeneration) this.problem = `Report not opened. ${error.message}`
      }
    },
    closeFile() {
      this.fileGeneration++
      this.slot.invalidate()
      this.running = this.importing = false
      this.archive = null
      this.problem = ''
      this.selectResult()
      this.$nextTick(() => this.$refs.heading.focus())
    },
  },
}
</script>

<style lang="scss">
.attack-setup .attack-run {
  margin-top: 20px;
  .attack-run-head, .attack-result { border-top: 1px solid var(--ae-border); margin-top: 16px; padding-top: 16px; }
  .attack-run-options {
    gap: 12px;
    .v-text-field:not(.v-select) { flex: 0 1 152px; }
    .v-text-field.attack-rolls { flex: 1 1 280px; }
  }
  .attack-result { min-width: 0; overflow-wrap: anywhere; }
  [tabindex="-1"] { scroll-margin-block: 100px; }
}
</style>
