<template>
  <div class="probe-comparison body-2">
    <div v-guide-anchor="'survey-progress.probes.controls'" class="px-4 pb-2">
      <div class="probe-controls d-flex flex-wrap align-center my-1">
        <v-autocomplete :value="launch" :items="launches" item-value="id" item-text="name" label="Launch fleet" return-object dense outlined hide-details clearable class="probe-picker" data-probe-launch :disabled="loadErrors.launches !== null || !launches.length" @input="selectLaunch" />
        <v-autocomplete v-model="targetId" :items="targets" item-value="id" :item-text="targetLabel" label="Survey body" dense outlined hide-details clearable class="probe-picker" data-probe-target :disabled="!targets.length" />
        <v-text-field v-model.number="probeCount" label="Probe count" type="number" min="1" step="1" dense outlined hide-details class="probe-count" data-probe-count :error="!validCount" />
      </div>
      <div v-if="!validCount" class="error--text" role="alert">Enter a positive whole number of probes.</div>
      <div v-if="loadErrors.launches === null && !launches.length">No fleets in known systems.</div>
      <div v-else-if="launch && targetsReady && !targets.length">No survey bodies in this system.</div>
    </div>
    <load-state :failed="failed" :error="loadErrors[failedKey]" :loading="loading" @retry="retry" />
    <div v-guide-anchor="'survey-progress.probes.results'">
      <template v-if="loadErrors.candidates === null && candidates">
        <div class="px-4 pb-2">
          <div class="caption text--secondary">
            Saved probe designs: {{ count(savedCount) }}
            <span v-if="!candidates.comparisonError || proposedCount"> · Proposed designs: {{ count(proposedCount) }}</span>
          </div>
          <div v-if="candidates.comparisonError" class="warning--text" role="alert">
            {{ candidates.comparisonError }}
            <v-btn small text @click="$asyncComputed.candidates.update()">Retry</v-btn>
          </div>
          <div v-if="!candidates.designs.length && !candidates.comparisonError">No geological probes in the save or in saved missile comparisons.</div>
          <template v-if="comparison">
            <div class="mt-1">
              Distance: {{ quantity(comparison.distanceKm, ' km') }} · Points left: {{ quantity(comparison.remainingPoints) }}
              <span v-if="target.complete"> · Already surveyed</span>
              <span v-else> · Probe points credited: {{ quantity(target.credited) }}</span>
              <v-btn v-if="!target.complete && target.credited === null" small text @click="$asyncComputed.targetRead.update()">Retry</v-btn>
            </div>
            <div v-if="comparison.remainingPoints !== 0" class="caption text--secondary">
              Travel to a normal waypoint uses saved positions, with no orbital motion. {{ pulseNote }} Continuous estimates assume all probes survive and stay with the body until Aurora credits the survey at construction updates.
            </div>
          </template>
        </div>
        <v-simple-table v-if="comparison && comparison.rows.length" dense>
          <thead>
            <tr>
              <th class="text-right">Rank</th>
              <th>Probe design</th>
              <th class="text-right">Total</th>
              <th class="text-right">Travel</th>
              <th class="text-right">Survey</th>
              <th class="text-right">Points/h</th>
              <th>Status</th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="row in comparison.rows" :key="`${row.source}:${row.id}`" :data-probe-row="row.id" :data-probe-source="row.source" :data-probe-status="row.status" :data-probe-rank="row.rank">
              <td class="text-right">{{ row.rank }}</td>
              <td class="py-1 probe-description">
                <div class="font-weight-medium">{{ row.name }}</div>
                <div class="caption text--secondary">{{ row.source === 'saved' ? 'Saved' : 'Proposed' }}{{ row.staged ? ' · Staged' : '' }}</div>
              </td>
              <td class="text-right font-weight-medium" data-probe-figure="total">{{ time(row.totalSeconds) }}</td>
              <td class="text-right" data-probe-figure="travel">{{ row.status === 'complete' ? 'Not needed' : time(row.travelSeconds) }}</td>
              <td class="text-right" data-probe-figure="survey">{{ time(row.surveySeconds) }}</td>
              <td class="text-right" data-probe-figure="rate">{{ quantity(row.ratePerHour) }}</td>
              <td class="py-1 probe-description">
                {{ statuses[row.status] }}
                <div v-if="row.reason" class="caption text--secondary">{{ row.reason }}</div>
              </td>
            </tr>
          </tbody>
        </v-simple-table>
      </template>
    </div>
  </div>
</template>

<script>
import { mapGetters } from 'vuex'
import LoadState from '../page/LoadState.vue'
import countFormat from '../../mixins/count-format'
import { tracked } from '../../utilities/load-tracking'
import { compareProbes } from '../../utilities/probe-comparison'
import { loadProbeDesigns, loadProbeLaunches, loadProbeTargets } from '../../utilities/probe-comparison-data'

const labels = { launches: 'the launch fleets', targetRead: 'the survey bodies', candidates: 'the probe designs' }

export default {
  name: 'ProbeComparison',
  components: { LoadState },
  mixins: [countFormat],
  props: {
    branchId: { type: String, default: null },
    game: { type: Object, default: null },
  },
  data: () => ({
    loadErrors: {},
    launch: null,
    systemId: null,
    targetId: null,
    probeCount: 1,
    statuses: { conditional: 'Conditional', complete: 'Complete', unreachable: 'Unreachable', unavailable: 'Unavailable' },
  }),
  computed: {
    ...mapGetters(['database', 'GameID', 'RaceID', 'campaignId']),
    scope() { return { GameID: this.GameID, RaceID: this.RaceID } },
    failedKey() { return Object.keys(labels).find((key) => this.loadErrors[key]) },
    failed() { return labels[this.failedKey] || '' },
    loading() { return Object.keys(labels).some((key) => this.loadErrors[key] === undefined) },
    validCount() { return Number.isSafeInteger(this.probeCount) && this.probeCount > 0 },
    targetsReady() { return this.loadErrors.targetRead === null && this.targetRead?.systemId === this.systemId },
    targets() { return this.targetsReady ? this.targetRead.targets : [] },
    target() { return this.targets.find((body) => body.id === this.targetId) },
    savedCount() { return this.candidates.designs.reduce((sum, design) => sum + (design.source === 'saved' ? 1 : 0), 0) },
    proposedCount() { return this.candidates.designs.length - this.savedCount },
    pulseSeconds() { return this.game?.SubPulseLength > 0 ? this.game.SubPulseLength : null },
    pulseNote() { return this.pulseSeconds === null ? 'The saved subpulse is unknown.' : `Arrival assumes the saved ${this.span(this.pulseSeconds)} subpulse.` },
    comparison() {
      if (!this.launch || !this.target || !this.validCount || this.loading || this.failed || !this.candidates) return null

      return compareProbes({ launch: this.launch, target: this.target, designs: this.candidates.designs, count: this.probeCount, surveySpeed: this.game?.SurveySpeed ?? null, pulseSeconds: this.pulseSeconds })
    },
  },
  watch: {
    database() { this.selectLaunch(null) },
  },
  asyncComputed: {
    launches: {
      get: tracked('launches', async function () {
        return Object.freeze(await loadProbeLaunches(this.database, this.scope))
      }),
      default: [],
    },
    candidates: {
      get: tracked('candidates', async function () {
        return Object.freeze(await loadProbeDesigns(this.database, { ...this.scope, campaignId: this.campaignId, branchId: this.branchId, gameTime: this.game?.GameTime ?? null }))
      }),
      default: null,
    },
    targetRead: {
      get: tracked('targetRead', async function () {
        const { systemId } = this

        return systemId === null ? null : Object.freeze({ systemId, targets: await loadProbeTargets(this.database, this.scope, systemId) })
      }),
      default: null,
    },
  },
  methods: {
    retry() { this.$asyncComputed[this.failedKey].update() },
    selectLaunch(launch) {
      const systemId = launch?.systemId ?? null

      if (systemId !== this.systemId) this.targetId = null
      this.systemId = systemId
      this.launch = launch
    },
    targetLabel(body) { return body.complete ? `${body.name} · Surveyed` : body.name },
    time(seconds) { return seconds === null ? 'Unknown' : seconds > 0 && seconds < 1 ? '<1 s' : this.span(seconds) },
    quantity(value, unit = '') { return value === null ? 'Unknown' : `${value > 0 && value < 0.01 ? '<0.01' : this.count(value, 2)}${unit}` },
  },
}
</script>

<style lang="scss" scoped>
.probe-controls {
  gap: 12px;
}

.probe-picker {
  flex: 1 1 240px;
  min-width: 0;
}

.probe-count {
  flex: 0 1 132px;
  min-width: 0;
}

.probe-description {
  overflow-wrap: anywhere;
  width: 24%;
}
</style>
