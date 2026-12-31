<template>
  <div class="body-2 px-4 pb-3" data-probe-coverage>
    <div v-guide-anchor="'survey-progress.coverage.controls'">
      <div class="coverage-controls my-1">
        <v-autocomplete :value="systemId" :items="systems" item-value="SystemID" item-text="Name" label="System" dense outlined hide-details clearable data-coverage-system @input="selectSystem" />
        <v-autocomplete :value="body ? body.id : null" :items="bodies" item-value="id" item-text="name" label="Body" dense outlined hide-details clearable :disabled="!bodies.length" data-coverage-body @input="set({ bodyId: $event })" />
        <v-select :value="choice.site" :items="sites" label="Fixed probe position" dense outlined hide-details @input="set({ site: $event })" />
        <template v-if="choice.site === 'manual'">
          <v-text-field :value="choice.x" label="X (km)" type="number" dense outlined hide-details @input="number('x', $event)" />
          <v-text-field :value="choice.y" label="Y (km)" type="number" dense outlined hide-details @input="number('y', $event)" />
        </template>
      </div>
      <div class="coverage-controls mt-3 mb-2">
        <v-autocomplete :value="sensor ? sensor.id : null" :items="sensors" item-value="id" :item-text="sensorName" label="Saved active sensor" dense outlined hide-details clearable :disabled="!sensors.length" data-coverage-sensor @input="set({ sensorId: $event })" />
        <v-text-field v-if="!sensor" :value="choice.radius" label="Hypothetical radius (km)" type="number" min="0" dense outlined hide-details :error="!(radius > 0)" @input="number('radius', $event)" />
        <v-text-field :value="choice.start" label="Start date" :placeholder="date(gameTime)" persistent-placeholder dense outlined clearable hide-details :error="!!dateError" @input="set({ start: $event || '' })" />
        <div class="coverage-controls time-controls">
          <v-select :value="choice.days" :items="days" label="Duration (days)" dense outlined hide-details @input="set({ days: $event })" />
          <v-select :value="choice.hours" :items="hours" label="Sample every (h)" dense outlined hide-details @input="set({ hours: $event })" />
        </div>
      </div>
      <div class="caption text--secondary">Hypothetical stationary probe. Coverage measures distance to the body's centre, not detection. A deployed probe may move with its anchor.</div>
      <div v-if="!systems.length">The race knows no systems yet.</div>
      <div v-else-if="systemId && bodyRead && !bodies.length && !loading && !failedKey">No known bodies in this system.</div>
      <div v-if="choice.sensorId && !sensor && !loading">The saved sensor is unavailable. <v-btn small text @click="set({ sensorId: null })">Use hypothetical radius</v-btn></div>
      <div v-else-if="!loading && !(radius > 0)" class="error--text" role="alert">{{ sensor ? 'The saved sensor lacks a usable range or resolution.' : 'Enter a positive radius.' }}</div>
      <div v-if="dateError" class="error--text" role="alert">{{ dateError }}</div>
      <div v-if="sampleCount > maxSamples" class="error--text" role="alert">Choose a shorter duration or a longer interval. The forecast covers up to {{ maxSamples }} samples.</div>
      <div v-if="body && !probe" class="error--text" role="alert">{{ choice.site === 'manual' ? 'Enter both probe coordinates.' : 'The saved position is unknown.' }}</div>
      <load-state :failed="labels[failedKey] || ''" :error="loadErrors[failedKey]" :loading="loading" @retry="$asyncComputed[failedKey].update()" />
    </div>
    <div v-guide-anchor="'survey-progress.coverage.samples'">
      <template v-if="result">
        <div class="d-flex flex-wrap justify-space-between mt-3">
          <strong>{{ body.name }} · {{ availableCount ? `${coveredCount} of ${availableCount} available samples in range` : 'Forecast unavailable' }}</strong>
          <span>{{ sensor ? 'Range at design resolution' : 'Hypothetical radius' }}: {{ count(radius, 2) }} km</span>
        </div>
        <div v-if="approximate" class="caption">Eccentric orbit estimate. The model uses 30-minute steps and a final partial step. The timing error in Aurora is unknown.</div>
        <div v-if="availableCount < sampleCount" class="caption" role="status">{{ sampleCount - availableCount }} unavailable. {{ gapReasons }}</div>
        <template v-if="availableCount">
          <div class="chart mt-3">
            <svg viewBox="0 0 1000 128" preserveAspectRatio="none" role="img" :aria-label="`Distance from the fixed probe to ${body.name} in kilometres. The dashed line marks the radius.`">
              <rect x="0" :y="plot.limit" width="1000" :height="128 - plot.limit" fill="currentColor" opacity="0.06" />
              <line :y1="plot.limit" :y2="plot.limit" x1="0" x2="1000" stroke="currentColor" stroke-dasharray="5 5" />
              <path :d="plot.path" class="primary--text" fill="none" stroke="currentColor" stroke-width="2" vector-effect="non-scaling-stroke" />
              <line :x1="plot.x(cursor)" :x2="plot.x(cursor)" y1="0" y2="128" stroke="currentColor" opacity="0.5" />
              <circle v-for="point in plot.points" :key="point.x" :cx="point.x" :cy="point.y" :r="point.index === cursor ? 5 : 2" fill="currentColor" />
            </svg>
          </div>
          <v-slider v-model="cursor" :min="0" :max="sampleCount - 1" step="1" dense hide-details aria-label="Forecast sample" />
          <div class="caption d-flex flex-wrap justify-space-between">
            <span>{{ date(start) }}</span>
            <strong aria-live="polite">{{ date(sample.at) }} · {{ sample.km === null ? reason(sample.reason) : `${count(sample.km, 2)} km · ${state(sample)}` }}</strong>
            <span>{{ date(result.samples[sampleCount - 1].at) }}</span>
          </div>
          <div class="caption text--secondary mt-2">The dashed line marks the radius. Crossings fall between adjacent model samples, up to {{ choice.hours }} h apart. Short visits can go unseen.</div>
          <v-simple-table dense class="coverage-runs">
            <thead><tr><th>Coverage</th><th>First sample</th><th>Last sample</th><th>Crossing between samples</th></tr></thead>
            <tbody>
              <tr v-for="run in result.runs" :key="run.first">
                <td>{{ state(run) }}</td>
                <td>{{ date(run.first) }}</td>
                <td>{{ date(run.last) }}</td>
                <td>{{ run.crossing ? `${run.covered ? 'Entry' : 'Exit'}: ${date(run.crossing[0])} to ${date(run.crossing[1])}` : run.reason ? reason(run.reason) : '' }}</td>
              </tr>
            </tbody>
          </v-simple-table>
        </template>
      </template>
    </div>
  </div>
</template>

<script>
import { mapGetters } from 'vuex'
import LoadState from '../page/LoadState.vue'
import countFormat from '../../mixins/count-format'
import persistedView from '../../mixins/persisted-view'
import { ownedActiveSensors } from '../../utilities/design-data'
import { ORBITAL_MOTION, loadGameOptions } from '../../utilities/game-options'
import { gameDateText, gameSecondsOf } from '../../utilities/history-milestones'
import { tracked } from '../../utilities/load-tracking'
import { loadOrbitFacts } from '../../utilities/orbit-propagation'
import { loadProbeTargets } from '../../utilities/probe-comparison-data'
import { MAX_SAMPLES, datedPositions, forecastScope, probeCoverage, sensorRadius } from '../../utilities/probe-coverage'
import { SHORT_REASONS } from '../../utilities/route-position'

const labels = { sensorRead: 'the active sensors', bodyRead: 'the bodies', orbitRead: 'the orbit' }
const defaults = { systemId: null, bodyId: null, site: 'body', x: null, y: null, radius: 10000000, sensorId: null, start: '', days: 30, hours: 24 }
const days = [1, 7, 30, 90, 365]
const hours = [1, 3, 6, 12, 24]
const valid = (choices) => Array.isArray(choices) && choices.every((item) => item && typeof item.scope === 'string' && days.includes(item.days) && hours.includes(item.hours) && typeof item.start === 'string' && ['body', 'manual'].includes(item.site) && ['systemId', 'bodyId', 'sensorId', 'radius', 'x', 'y'].every((key) => item[key] == null || Number.isFinite(item[key])))

export default {
  name: 'ProbeCoverage',
  components: { LoadState },
  mixins: [countFormat, persistedView({ choices: { key: 'surveyProbeCoverage', scope: 'race', default: [], valid } })],
  props: {
    branchId: { type: String, default: null },
    systems: { type: Array, required: true },
    gameTime: { type: Number, default: null },
  },
  data: () => ({
    labels,
    days,
    hours,
    sites: [{ text: 'Body at save', value: 'body' }, { text: 'Coordinates', value: 'manual' }],
    maxSamples: MAX_SAMPLES,
    cursor: 0,
    loadErrors: {},
    temporary: { ...defaults },
  }),
  computed: {
    ...mapGetters(['database', 'GameID', 'RaceID', 'StartYear', 'campaignId']),
    scope() { return forecastScope(this) },
    choice() { return this.scope ? this.choices.find((item) => item.scope === this.scope) || defaults : this.temporary },
    systemId() { return this.systems.find((system) => system.SystemID === this.choice.systemId)?.SystemID ?? null },
    bodies() { return this.loadErrors.bodyRead === null && this.bodyRead?.systemId === this.systemId ? this.bodyRead.rows : [] },
    body() { return this.bodies.find((body) => body.id === this.choice.bodyId) },
    sensors() { return this.loadErrors.sensorRead === null ? this.sensorRead : [] },
    sensor() { return this.sensors.find((sensor) => sensor.id === this.choice.sensorId) },
    radius() { return this.choice.sensorId ? sensorRadius(this.sensor) : this.choice.radius },
    probe() {
      const { x, y } = this.choice.site === 'body' ? this.body : this.choice

      return Number.isFinite(x) && Number.isFinite(y) ? { systemId: this.systemId, x, y } : null
    },
    failedKey() { return Object.keys(labels).find((key) => this.loadErrors[key]) },
    loading() { return Object.keys(labels).some((key) => this.loadErrors[key] === undefined) },
    parsed() { return this.choice.start ? gameSecondsOf(this.StartYear, this.choice.start) : { ok: true, seconds: this.gameTime } },
    start() { return this.parsed.seconds },
    dateError() {
      if (!Number.isFinite(this.gameTime) || !this.StartYear) return 'The game date is unknown.'
      if (!this.parsed.ok) return this.parsed.error

      return this.start < this.gameTime ? 'Choose a start date at or after the save.' : ''
    },
    sampleCount() { return 1 + this.choice.days * 24 / this.choice.hours },
    positions() {
      if (!this.body || this.dateError || this.loadErrors.orbitRead !== null || this.orbitRead?.body !== this.body) return []

      return datedPositions({ body: this.body, facts: this.orbitRead.facts, start: this.start, step: this.choice.hours * 3600, count: this.sampleCount })
    },
    result() { return this.positions.length && this.probe && this.radius > 0 ? probeCoverage(this.positions, this.probe, this.radius) : null },
    sample() { return this.result.samples[this.cursor] || this.result.samples[0] },
    approximate() { return this.positions.some((point) => point.approximate) },
    availableCount() { return this.result.samples.filter((point) => point.km !== null).length },
    coveredCount() { return this.result.samples.filter((point) => point.covered).length },
    gapReasons() { return [...new Set(this.result.runs.filter((run) => run.reason).map((run) => this.reason(run.reason)))].join('; ') },
    plot() {
      const values = this.result.samples.filter((point) => point.km !== null).map((point) => point.km)
      const top = Math.max(this.radius, ...values)
      const bottom = Math.min(this.radius, ...values)
      const x = (index) => 1000 * index / (this.sampleCount - 1)
      const y = (km) => top === bottom ? 64 : 6 + 116 * ((top - km) / (top - bottom))
      const points = []
      let path = ''

      this.result.samples.forEach(({ km }, index, list) => {
        if (km === null) return
        const point = { index, x: x(index), y: y(km) }

        points.push(point)
        path += `${index && list[index - 1].km !== null ? 'L' : 'M'}${point.x},${point.y}`
      })

      return { x, points, path, limit: y(this.radius) }
    },
  },
  watch: {
    positions() { this.cursor = 0 },
  },
  asyncComputed: {
    sensorRead: {
      get: tracked('sensorRead', async function () {
        const sensors = await ownedActiveSensors(this.database, this.GameID, this.RaceID)

        return Object.freeze(sensors.filter((row) => row.kind === 'search'))
      }),
      default: [],
    },
    bodyRead: {
      get: tracked('bodyRead', async function () {
        const { systemId } = this

        return systemId === null ? null : Object.freeze({ systemId, rows: await loadProbeTargets(this.database, this, systemId) })
      }),
      default: null,
    },
    orbitRead: {
      get: tracked('orbitRead', async function () {
        const { database, body, GameID, RaceID, gameTime } = this

        if (!body) return null
        const [orbits, motion] = await Promise.all([loadOrbitFacts(database, { GameID, RaceID }, [{ family: 'body', id: body.id }]), loadGameOptions(database, { GameID }, [ORBITAL_MOTION])])

        return Object.freeze({ body, facts: { orbits, clock: { gameTime, orbitalMotion: motion[ORBITAL_MOTION] } } })
      }),
      default: null,
    },
  },
  methods: {
    set(change) {
      if (this.choice === defaults) this.choices.push({ ...defaults, ...change, scope: this.scope })
      else Object.assign(this.choice, change)
    },
    number(key, value) { this.set({ [key]: value === '' || value === null ? null : Number(value) }) },
    selectSystem(id) { this.set({ systemId: id ?? null, bodyId: null, x: null, y: null }) },
    date(at) { return this.StartYear && Number.isFinite(at) ? gameDateText(this.StartYear, at) : '' },
    sensorName(row) { return row.obsolete ? `${row.name} (obsolete)` : row.name },
    state(sample) { return sample.covered === null ? 'Unavailable' : sample.covered ? 'In range' : 'Out of range' },
    reason(code) { return code === 'orbit-horizon' ? 'Eccentric forecasts stop before one full orbit.' : SHORT_REASONS[code] || 'Position unknown' },
  },
}
</script>

<style scoped lang="scss">
.coverage-controls {
  display: flex;
  flex-wrap: wrap;
  gap: 12px;

  > * {
    flex: 1 1 190px;
    min-width: 0;
  }

  .time-controls {
    flex-basis: 282px;

    > * {
      flex-basis: 135px;
    }
  }
}

.chart {
  margin-inline: 8px;
}

.coverage-controls ::v-deep input::placeholder {
  color: var(--ae-muted);
  opacity: 1;
}

.chart svg {
  display: block;
  width: 100%;
  height: 128px;
  overflow: visible;
}

.coverage-runs {
  max-height: 260px;
  overflow-y: auto;
  font-variant-numeric: tabular-nums;
}
</style>
