<template>
  <v-card data-guide-host class="panel allocation-view" data-summary="Compare project completion times under different lab assignments and scientist handovers." elevation="1">
    <div class="panel-head">
      <span>Research allocation</span>
      <span class="caption" :class="plan.valid ? 'text--secondary' : 'warning--text'">Hypothetical · {{ count(plan.assigned) }} of {{ count(context.built) }} labs</span>
    </div>
    <section-guide topic="technologies.allocation" />
    <div v-guide-anchor="'technologies.allocation.assignments'" class="panel-body">
      <v-row dense align="center">
        <v-col v-if="plans.items.length" cols="12" md="4">
          <v-autocomplete :value="savedId" :items="plans.items" item-text="name" item-value="id" label="Saved plan" dense outlined hide-details clearable :disabled="saving" @change="restore" />
        </v-col>
        <v-col v-if="projects.length" cols="12" sm="6" md="4">
          <v-text-field v-model="name" dense outlined hide-details label="Plan name" :disabled="saving" />
        </v-col>
        <v-col v-if="projects.length" cols="auto">
          <v-btn small color="primary" :disabled="!canSave" :loading="saving" @click="save">Save plan</v-btn>
          <v-btn small text :disabled="saving" @click="reset">Reset</v-btn>
        </v-col>
      </v-row>
      <div v-if="plans.error || notice || duplicateName" role="status" class="caption mt-2">{{ plans.error || (duplicateName ? 'Choose a different name to keep a separate plan.' : notice) }}</div>
      <div v-if="!projects.length" class="py-3">No research projects in the save.<span v-if="noResearch.value === false"> Start a project in the game to compare assignments.</span></div>
      <template v-else-if="selected">
        <v-row dense class="mt-3">
          <v-col cols="12" md="6">
            <v-autocomplete :value="selected.project.ProjectID" :items="projectOptions" item-text="text" item-value="id" label="Project" dense outlined hide-details @change="projectId = $event" />
            <div class="caption mt-1">Field: {{ field(selected.project.FieldID) }} · All projects at {{ selected.project.PopName }}: {{ count(selected.demand) }} of {{ count(selected.capacity) }} labs planned</div>
          </v-col>
          <v-col cols="12" sm="8" md="4">
            <v-autocomplete :value="choice.scientistId" :items="people" item-text="text" item-value="id" label="Lead scientist" dense outlined hide-details @change="change({ scientistId: $event })">
              <template #item="{ item }">
                <v-list-item-content>
                  <v-list-item-title>{{ item.text }}</v-list-item-title>
                  <v-list-item-subtitle>{{ item.detail }}</v-list-item-subtitle>
                </v-list-item-content>
              </template>
            </v-autocomplete>
            <div class="caption mt-1">{{ details(selected.lead) }}</div>
          </v-col>
          <v-col cols="12" sm="4" md="2">
            <v-text-field :value="choice.labs" type="number" min="1" step="1" label="Labs" dense outlined hide-details @input="change({ labs: numeric($event) })" />
          </v-col>
          <v-col cols="12" md="6" class="body-2">
            <div>In save: {{ selected.project.ScientistName || 'No lead' }} · {{ count(selected.project.Facilities) }} labs</div>
            <div class="caption text--secondary">{{ details(context.roster.get(selected.project.CommanderID)) }}</div>
          </v-col>
          <v-col cols="12" sm="8" md="4">
            <v-autocomplete :value="choice.successorId" :items="people" item-text="text" item-value="id" label="Reserve successor" dense outlined hide-details clearable @change="reserve">
              <template #item="{ item }">
                <v-list-item-content>
                  <v-list-item-title>{{ item.text }}</v-list-item-title>
                  <v-list-item-subtitle>{{ item.detail }}</v-list-item-subtitle>
                </v-list-item-content>
              </template>
            </v-autocomplete>
            <div v-if="choice.successorId" class="caption mt-1">{{ details(selected.successor) }}</div>
          </v-col>
          <v-col cols="12" sm="4" md="2">
            <v-text-field :value="choice.after" :disabled="!choice.successorId" type="number" min="0" step="any" label="Handover after (years)" dense outlined hide-details @input="change({ after: numeric($event) })" />
          </v-col>
        </v-row>
        <div v-if="conflicts.length" role="alert" class="warning--text body-2 mt-3">{{ conflicts.join(' ') }}</div>
        <div class="caption text--secondary mt-3">Completion times run from now, with fixed labs and bonuses, no automatic expansion and no change of specialty. A replacement assumes an immediate restart with earned RP retained and the queue rebuilt. A reservation holds a scientist now, with no output before handover. Age and health risk do not set the date.</div>
      </template>
    </div>
    <div v-guide-anchor="'technologies.allocation.comparison'">
      <v-simple-table v-if="plan.rows.length" dense>
        <template #default>
          <thead>
            <tr>
              <th scope="col">Project and queue</th>
              <th scope="col" class="text-end">RP left</th>
              <th scope="col" class="text-end">Labs</th>
              <th scope="col">Lead · RP/year</th>
              <th scope="col">Reserved · RP/year</th>
              <th scope="col" class="text-end">In save</th>
              <th scope="col" class="text-end">Lead only</th>
              <th scope="col" class="text-end">With handover</th>
            </tr>
          </thead>
          <tbody v-for="(row, index) in plan.rows" :key="row.project.ProjectID">
            <tr v-for="(step, position) in row.stages" :key="position">
              <td class="py-2">
                <div class="font-weight-medium">{{ position ? `Queue ${position} · ` : '' }}{{ step.stage.Name || `Technology ${step.stage.TechID}` }}</div>
                <div class="caption text--secondary">{{ row.project.PopName }} · {{ field(step.stage.FieldID) }}</div>
                <div v-if="step.local !== 1 || step.racial !== 1" class="caption text--secondary">Local construct ×{{ count(step.local, 2) }} · race ×{{ count(step.racial, 3) }}</div>
                <div v-if="!position && row.conflicts.length" class="caption warning--text">{{ row.lead && row.assignment.labs > row.lead.MaxLabs ? 'Over scientist limit' : row.demand > row.capacity ? 'Colony over capacity' : 'Assignment conflict' }}</div>
                <div v-else-if="step.issues.length" class="caption">{{ step.issues.join(' ') }}</div>
              </td>
              <td class="text-end">{{ count(step.remaining, 1) }}</td>
              <td class="text-end">{{ count(row.assignment.labs) }}</td>
              <td>
                {{ row.lead ? row.lead.Name : 'Unassigned' }}
                <div v-if="row.lead" class="caption text--secondary">{{ rateText(row, step.first) }}</div>
              </td>
              <td>
                <template v-if="row.successor">
                  {{ row.successor.Name }}
                  <div class="caption text--secondary">{{ rateText(row, step.next) }}</div>
                  <div v-if="step.handover && step.years !== null" class="caption">From {{ spanYears(Math.max(step.start, row.assignment.after)) }} · {{ count(step.remaining - step.leadRP, 1) }} RP</div>
                  <div v-else-if="step.years !== null" class="caption">No handover needed</div>
                </template>
                <span v-else class="text--secondary">None</span>
              </td>
              <td class="text-end text-no-wrap">{{ spanYears(baseline.rows[index].stages[position].years) }}</td>
              <td class="text-end text-no-wrap">{{ spanYears(step.uninterrupted) }}</td>
              <td class="text-end text-no-wrap">{{ row.successor ? spanYears(step.years) : '—' }}</td>
            </tr>
          </tbody>
        </template>
      </v-simple-table>
    </div>
  </v-card>
</template>

<script>
import { mapGetters } from 'vuex'
import SectionGuide from '../guide/SectionGuide.vue'
import countFormat from '../../mixins/count-format'
import { durationLabel } from '../../utilities/research'
import { allocationContext, allocationSchedule, readAllocations, registerResearchAllocations, saveAllocation } from '../../utilities/research-allocation'
import { scopeOf } from '../../utilities/tech-scenarios'

export default {
  name: 'AllocationView',
  components: { SectionGuide },
  mixins: [countFormat],
  props: {
    research: { type: Object, required: true },
    projects: { type: Array, required: true },
    labs: { type: Array, required: true },
    constructs: { type: Array, required: true },
    scientists: { type: Array, required: true },
    queue: { type: Array, required: true },
    noResearch: { type: Object, required: true },
  },
  data() {
    return { projectId: null, edits: {}, name: '', savedId: null, notice: '', revision: 0, saving: false }
  },
  computed: {
    ...mapGetters(['RaceID', 'GameTime']),
    scope() {
      return scopeOf({ campaign: this.$store.getters['history/campaign'], RaceID: this.RaceID, gameTime: this.GameTime })
    },
    context() {
      return allocationContext(this.$props)
    },
    baseline() {
      return allocationSchedule(this.context)
    },
    plan() {
      return Object.keys(this.edits).length ? allocationSchedule(this.context, Object.values(this.edits)) : this.baseline
    },
    selected() {
      return this.plan.rows.find((row) => row.project.ProjectID === this.projectId) || this.plan.rows[0]
    },
    choice() {
      return this.selected.assignment
    },
    projectOptions() {
      return this.plan.rows.map(({ project, conflicts }) => ({ id: project.ProjectID, text: `${project.Name || project.TechID} · ${project.PopName}${conflicts.length ? ' · Conflict' : ''}` }))
    },
    conflicts() {
      return [...new Set(this.plan.rows.flatMap((row) => row.conflicts))]
    },
    people() {
      const roles = new Map()

      for (const { assignment, project } of this.plan.rows) {
        roles.set(assignment.scientistId, `Lead: ${project.Name}`)
        if (assignment.successorId) roles.set(assignment.successorId, `Reserved: ${project.Name}`)
      }

      return [...this.context.roster.values()].map((person) => ({ id: person.CommanderID, text: `${person.Name} · ${roles.get(person.CommanderID)?.split(':')[0] || 'Free'}`, detail: `${this.field(person.ResSpecID)} · ${this.count(person.MaxLabs)} labs · ${roles.get(person.CommanderID) || 'Free'}` }))
    },
    plans() {
      if (!this.records || !this.scope) return { items: [], error: 'Saved plans need an open campaign and branch.' }
      if (this.records.error) return { items: [], error: this.records.error }
      try {
        return { items: readAllocations(this.records.repository, this.scope, this.context), revision: this.revision }
      } catch (error) {
        return { items: [], error: error.message }
      }
    },
    duplicateName() {
      return this.plans.items.some((item) => item.name === this.name.trim())
    },
    canSave() {
      return !this.plans.error && this.plan.valid && !!this.name.trim() && !this.duplicateName
    },
  },
  watch: {
    context: 'reset',
    scope: 'reset',
  },
  methods: {
    numeric(value) {
      return value === '' || value == null ? null : Number(value)
    },
    spanYears(years) {
      return years === null ? 'Unknown' : years === 0 ? 'Now' : durationLabel(years, this.separator)
    },
    field(id) {
      return this.research.fields.find((field) => field.ResearchFieldID === id)?.FieldName || (id ? `Field ${id}` : 'Unknown field')
    },
    details(person) {
      return person ? `${this.field(person.ResSpecID)} · ${this.count(person.MaxLabs)} labs max · age ${this.count(person.age)} · health risk ${this.count(person.HealthRisk)}` : 'Scientist details unknown'
    },
    rateText(row, rate) {
      return `${row.conflicts.length || row.project.Pause ? '—' : this.count(rate.rate, 1)} · ×${this.count(rate.multiplier, 2)}`
    },
    reserve(id) {
      this.change({ successorId: id || null, after: id ? this.choice.after ?? 0 : null })
    },
    change(patch) {
      this.edits = { ...this.edits, [this.choice.projectId]: { ...this.choice, ...patch } }
      this.notice = ''
      this.savedId = null
    },
    reset() {
      this.edits = {}
      this.savedId = null
      this.name = ''
      this.notice = ''
      this.projectId = null
    },
    restore(id) {
      const item = this.plans.items.find((plan) => plan.id === id)

      this.reset()
      if (!item) return
      this.savedId = id
      if (!item.assignments) this.notice = `Plan not applied. ${item.issues.join(' ')}`
      else this.edits = Object.fromEntries(item.assignments.map((entry) => [entry.projectId, entry]))
    },
    async save() {
      const context = this.context
      const scope = this.scope
      const plan = this.plan

      this.saving = true
      try {
        const record = await saveAllocation(this.records.repository, scope, context, plan, this.name)

        this.revision += 1
        if (context === this.context && scope === this.scope && plan === this.plan) {
          this.savedId = record.uuid
          this.name = ''
          this.notice = 'Plan saved for the branch. The game save is unchanged.'
        }
      } catch (error) {
        if (context === this.context && scope === this.scope) this.notice = error.message
      } finally {
        this.saving = false
      }
    },
  },
  asyncComputed: {
    records: {
      async get() {
        try {
          const records = await import('../../utilities/scenario-records')

          registerResearchAllocations(records.registerAdapter)

          return Object.freeze({ repository: records.openScenarioRecords() })
        } catch (error) {
          return Object.freeze({ error: error.message })
        }
      },
      default: null,
    },
  },
}
</script>
