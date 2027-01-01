<template>
  <v-card is="page-section" section="propulsion.research" class="panel engine-research" data-engine-research data-summary="Compare selected technologies with current levels and estimate the research for a new engine design." elevation="1">
    <div class="panel-head flex-wrap">
      <span>Engine research</span>
      <span v-if="schedule" class="body-2 font-weight-medium" data-research-total>Hypothetical · {{ rp(schedule.remaining) }} including design · {{ schedule.years === null ? 'Lead time unknown' : time(schedule.years) }}</span>
    </div>
    <section-guide topic="propulsion.research" />
    <div class="panel-body">
      <div v-for="choice in choices" :key="choice.type" class="body-2">
        Current: {{ choice.current || 'No researched level' }} · Selected: <strong>{{ choice.name }}</strong>
        <span v-if="choice.issue" class="warning--text">{{ choice.issue }}</span>
      </div>
      <div v-if="engine" class="body-2 mt-1">
        At {{ count(engine.sizeHS, 3) }} HS and ×{{ count(engine.thrust, 3) }} thrust · Current: {{ baseline ? performance(baseline) : 'Outside current capabilities' }} · Selected: {{ performance(engine) }}
      </div>
      <div v-if="error" class="body-2 mt-2" role="alert">Research inputs unavailable. {{ error }} <v-btn small text @click="load">Retry</v-btn></div>
      <div v-else-if="!options" class="body-2 mt-2" role="status">Reading research facilities and scientists…</div>
      <div v-else v-guide-anchor="'propulsion.research.team'">
        <v-row v-if="options.colonies.length && options.scientists.length" dense align="center" class="mt-2">
          <v-col cols="12" md="4">
            <v-autocomplete v-model="populationId" :items="options.colonies" item-value="PopulationID" :item-text="colonyName" label="Research colony" dense outlined hide-details />
          </v-col>
          <v-col cols="12" md="4">
            <v-autocomplete v-model="scientistId" :items="options.scientists" item-value="CommanderID" :item-text="scientistName" label="Scientist" dense outlined hide-details>
              <template #item="{ item }">
                <v-list-item-content>
                  <v-list-item-title>{{ scientistName(item) }}</v-list-item-title>
                  <v-list-item-subtitle>{{ options.fields.get(item.ResSpecID) || 'Unknown field' }}</v-list-item-subtitle>
                </v-list-item-content>
              </template>
            </v-autocomplete>
          </v-col>
          <v-col cols="4" md="2">
            <v-text-field v-model.number="labs" type="number" min="1" step="1" label="Labs" dense outlined hide-details />
          </v-col>
          <v-col cols="8" md="2">
            <v-checkbox v-model="reassign" label="Reassign labs" dense hide-details class="mt-0" />
          </v-col>
        </v-row>
        <div v-else class="mt-2 body-2">{{ options.colonies.length ? 'No free scientist can take the project.' : 'No colony has research labs.' }}</div>
        <div v-if="scientist" class="body-2 mt-1">Specialty: {{ options.fields.get(scientist.ResSpecID) || 'Unknown' }}<span v-if="reassign"> · Assumes the colony releases assigned labs first. Pausing a project does not release labs.</span></div>
        <div v-if="searching" class="body-2 mt-1" role="status">Searching for a matching engine…</div>
        <div v-else-if="schedule.issues.length" class="body-2 mt-1" role="status"><v-icon small color="warning" class="mr-1">mdi-alert-outline</v-icon>{{ schedule.issues.join(' ') }}</div>
      </div>
    </div>
    <div v-if="schedule" v-guide-anchor="'propulsion.research.stages'">
      <v-simple-table dense>
        <colgroup>
          <col style="width: 36%">
          <col style="width: 13%">
          <col style="width: 21%">
          <col span="3" style="width: 10%">
        </colgroup>
        <thead>
          <tr>
            <th>Research order</th>
            <th>State</th>
            <th>Field</th>
            <th class="text-right">RP left</th>
            <th class="text-right">RP/year</th>
            <th class="text-right">Duration</th>
          </tr>
        </thead>
        <tbody>
          <tr v-for="stage in schedule.stages" :key="stage.id" :data-research-step="stage.id">
            <td class="py-2">
              <template v-if="stage.custom">
                <strong>{{ stage.name }}</strong>
                <span v-if="engine"> · {{ count(engine.cost, 3) }} BP per engine</span>
              </template>
              <template v-else>{{ stage.name }}<page-link :to="linkTo.techTree({ tech: stage.id })" :name="stage.name" /></template>
            </td>
            <td>{{ stage.custom ? 'New project' : status(stage) }}</td>
            <td>{{ options.fields.get(stage.fieldId) || 'Unknown' }}</td>
            <td class="text-right">{{ points(stage.remaining) }}</td>
            <td class="text-right">{{ points(stage.rate) }}</td>
            <td class="text-right text-no-wrap">{{ time(stage.duration) }}</td>
          </tr>
        </tbody>
      </v-simple-table>
      <div class="body-2 px-4 py-2" data-engine-basis>One team researches each selected level once, including higher design limits. The estimate keeps earned RP and assumes fixed bonuses, immediate restarts and a replacement queue. The cost of one new design uses the game's research speed setting ({{ count(options.speed) }}%). Prototype conversion and construction are excluded.</div>
    </div>
  </v-card>
</template>

<script>
import { mapGetters } from 'vuex'
import SectionGuide from '../guide/SectionGuide.vue'
import PageLink from '../page/PageLink.vue'
import PageSection from '../page/PageSection.vue'
import countFormat from '../../mixins/count-format'
import { linkTo } from '../../utilities/deep-links'
import { engineSchedule, engineWorksheet, loadEngineResearch } from '../../utilities/engine-research'
import { durationLabel } from '../../utilities/research'
import { worksheetPoints, worksheetStatus } from '../../utilities/research-worksheet'

export default {
  components: { PageLink, PageSection, SectionGuide },
  mixins: [countFormat],
  props: {
    research: { type: Object, required: true },
    choices: { type: Array, required: true },
    engine: { type: Object, default: null },
    baseline: { type: Object, default: null },
    searching: Boolean,
  },
  data: () => ({ options: null, error: null, populationId: null, scientistId: null, labs: 1, reassign: false, linkTo }),
  computed: {
    ...mapGetters(['database', 'GameID', 'RaceID']),
    scope() {
      return { database: this.database, GameID: this.GameID, RaceID: this.RaceID }
    },
    scientist() {
      return this.options?.scientists.find((person) => person.CommanderID === this.scientistId)
    },
    sheet() {
      return engineWorksheet(this.research, this.choices)
    },
    schedule() {
      return this.options && engineSchedule(this.sheet, this.engine, this.options, { populationId: this.populationId, scientistId: this.scientistId, labs: this.labs, reassign: this.reassign })
    },
  },
  watch: {
    scope: { immediate: true, handler: 'load' },
  },
  methods: {
    async load() {
      const scope = this.scope

      this.options = null
      this.error = null
      this.reassign = false
      this.labs = 1
      try {
        const options = await loadEngineResearch(scope.database, scope)

        if (scope !== this.scope || this._isDestroyed) return
        const colony = options.colonies.find((item) => item.IdleLabs > 0) || options.colonies[0]
        const scientist = options.scientists.find((item) => item.ResSpecID === options.fieldId && item.MaxLabs > 0) || options.scientists.find((item) => item.MaxLabs > 0) || options.scientists[0]

        this.populationId = colony?.PopulationID ?? null
        this.scientistId = scientist?.CommanderID ?? null
        this.options = options
      } catch (error) {
        if (scope === this.scope) this.error = error.message
      }
    },
    colonyName(row) {
      return `${row.PopName} · ${this.count(row.IdleLabs)} of ${this.count(row.Labs)} labs idle`
    },
    scientistName(row) {
      return `${row.Name} · ${this.count(row.MaxLabs)} labs max`
    },
    performance(engine) {
      return `${this.count(engine.power, 2)} EP, ${this.count(engine.fuelPerHour, 2)} L/h, ${this.count(engine.thermal, 2)} heat`
    },
    status: worksheetStatus,
    points(value) {
      return worksheetPoints(value, this.count)
    },
    rp(value) {
      return value === null ? 'RP unknown' : `${this.points(value)} RP`
    },
    time(years) {
      return years === null ? 'Unknown' : years === 0 ? '0 h' : durationLabel(years, this.separator)
    },
  },
}
</script>
