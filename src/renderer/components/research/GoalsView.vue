<template>
  <v-card class="panel goals-view" data-guide-host data-summary="Compare research goals and the cost of shared prerequisites." elevation="1">
    <div class="panel-head flex-wrap">
      <span>Research goals</span>
      <v-btn v-if="sheet.goals.length" small outlined @click="exportSheet">Export CSV</v-btn>
    </div>
    <section-guide topic="technologies.goals" />
    <div v-guide-anchor="'technologies.goals.selection'" class="px-4 pb-3">
      <div v-if="!records" role="status">Loading saved research goals…</div>
      <div v-else-if="records.error || selection.error" role="alert">
        Cannot read saved research goals. {{ records.error || selection.error }}
        <v-btn small text @click="reload">Retry</v-btn>
      </div>
      <div v-else-if="!scope" role="status">Research goals require a campaign, race, branch and game clock.</div>
      <template v-else>
        <v-row dense align="center">
          <v-col cols="12" md="6">
            <v-autocomplete ref="picker" :items="options" item-value="id" :item-text="optionText" label="Add goal" prepend-inner-icon="mdi-magnify" dense outlined hide-details auto-select-first :readonly="busy" @change="pick" />
          </v-col>
          <v-col v-if="target" cols="12" md="6" class="d-flex align-center flex-wrap">
            <v-btn small text class="mr-2" :disabled="busy" @click="edit({ add: target.id })">Add from Path</v-btn>
            <span class="text-body-2">{{ target.name }}</span>
          </v-col>
        </v-row>
        <div v-for="note in selection.notes" :key="note" class="text-body-2 mt-2">{{ note }}</div>
        <div v-if="failure" class="mt-2" role="alert">Change not saved. {{ failure }}</div>
        <div v-else class="caption text--secondary mt-2" role="status">{{ busy ? 'Saving goals…' : sheet.goals.length ? 'Goals saved for this race and branch.' : 'No goals on this branch. Select a technology to start the worksheet.' }}</div>
      </template>
    </div>
    <v-simple-table v-if="sheet.goals.length" dense>
      <thead>
        <tr>
          <th>Goal</th>
          <th>Research status</th>
          <th class="text-right">Path RP left</th>
          <th class="text-right">Actions</th>
        </tr>
      </thead>
      <tbody>
        <tr v-for="goal in sheet.goals" :key="goal.id">
          <td>
            <span class="font-weight-medium">{{ goal.name }}</span>
            <span v-if="goal.unresolved"> #{{ goal.id }}</span>
            <div v-if="goal.issues.length" class="caption">{{ goal.issues.join('; ') }}</div>
          </td>
          <td>{{ status(goal) }}</td>
          <td class="text-right text-no-wrap">{{ rp(goal.remaining) }}</td>
          <td class="text-right text-no-wrap">
            <v-btn v-if="!goal.unresolved && !goal.cycle" small text :disabled="busy" :aria-label="`Path for ${goal.name}`" @click="$emit('select-tech', goal.id)">Path</v-btn>
            <v-btn small text :disabled="busy" :aria-label="`Remove ${goal.name}`" @click="edit({ remove: goal.id })">Remove</v-btn>
          </td>
        </tr>
      </tbody>
    </v-simple-table>
    <template v-if="sheet.goals.length">
      <div v-guide-anchor="'technologies.goals.order'">
        <div class="pa-4" aria-live="polite">
          <div class="d-flex align-baseline flex-wrap">
            <span class="text-h6 mr-4">{{ sheet.complete ? `${rp(sheet.remaining)} nominal RP left` : 'Total RP unknown' }}</span>
            <span v-if="!sheet.complete" class="text-body-2"><v-icon small color="warning">mdi-alert</v-icon> Incomplete path</span>
            <span v-else-if="!sheet.nodes.length" class="text-body-2">All goals researched</span>
            <span v-else class="text-body-2">Ideal time: {{ time }}</span>
          </div>
          <div v-for="line in sheet.assumptions" :key="line" class="caption text--secondary">{{ line }}</div>
        </div>
        <v-simple-table v-if="sheet.nodes.length" dense>
          <thead>
            <tr>
              <th>{{ sheet.complete ? 'Research order' : 'Unmet technologies' }}</th>
              <th>Research status</th>
              <th>Needed for</th>
              <th class="text-right">RP left</th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="node in sheet.nodes" :key="node.id">
              <td>
                <span class="font-weight-medium">{{ node.name }}</span>
                <div v-if="node.issues.length" class="caption">{{ node.issues.join('; ') }}</div>
              </td>
              <td>{{ status(node) }}</td>
              <td>{{ node.goalIds.map(goalName).join('; ') }}</td>
              <td class="text-right text-no-wrap">{{ rp(node.remaining) }}</td>
            </tr>
          </tbody>
        </v-simple-table>
      </div>
    </template>
  </v-card>
</template>

<script>
import countFormat from '../../mixins/count-format'
import { downloadText } from '../../utilities/download'
import { durationLabel, STATUS_LABELS } from '../../utilities/research'
import { changeResearchGoal, readResearchGoals, registerResearchGoals } from '../../utilities/research-goals'
import { researchWorksheet, worksheetCsv, worksheetPoints, worksheetStatus } from '../../utilities/research-worksheet'
import { scopeOf } from '../../utilities/tech-scenarios'
import SectionGuide from '../guide/SectionGuide.vue'

export default {
  name: 'GoalsView',
  components: { SectionGuide },
  mixins: [countFormat],
  props: {
    research: { type: Object, required: true },
    targetId: { type: Number, default: null },
  },
  data: () => ({ records: null, revision: 0, busy: false, failure: null }),
  computed: {
    scope() {
      return scopeOf({ campaign: this.$store.getters['history/campaign'], RaceID: this.research.state.raceId, gameTime: this.research.game.GameTime })
    },
    selection() {
      if (!this.scope || !this.records || !this.records.repository) return { goals: [] }
      try {
        return { ...readResearchGoals(this.records.repository, this.scope, this.research.graph), revision: this.revision }
      } catch (error) {
        return { goals: [], error: error.message }
      }
    },
    sheet() {
      return researchWorksheet(this.research, this.selection.goals)
    },
    selected() {
      return new Set(this.sheet.goals.map((goal) => goal.id))
    },
    catalogue() {
      return [...this.research.graph.techs.values()].filter((tech) => this.research.shown.has(tech.fieldId)).sort((a, b) => a.name.localeCompare(b.name))
    },
    options() {
      return this.catalogue.filter((tech) => !this.selected.has(tech.id))
    },
    target() {
      return this.selected.has(this.targetId) ? null : this.research.graph.techs.get(this.targetId)
    },
    time() {
      const { years, timingIssue, rate } = this.sheet

      if (timingIssue) return `unknown (${timingIssue})`

      return `${years === 0 ? '0 h' : durationLabel(years, this.separator)} at ${this.rp(rate)} RP a year`
    },
  },
  watch: {
    scope() {
      this.failure = null
    },
  },
  created() {
    this.reload()
  },
  methods: {
    async reload() {
      this.records = null
      try {
        const records = await import('../../utilities/scenario-records')

        registerResearchGoals(records.registerAdapter)
        this.records = Object.freeze({ repository: records.openScenarioRecords() })
      } catch (error) {
        this.records = { error: error.message }
      }
    },
    optionText(tech) {
      return `${tech.name} · ${tech.typeName} · ${STATUS_LABELS[this.research.info.get(tech.id).status]} · #${tech.id}`
    },
    goalName(id) {
      return this.research.graph.techs.get(id).name
    },
    status(item) {
      return item.saved === null || item.saved === undefined ? worksheetStatus(item) : `${worksheetStatus(item)} · ${this.rp(item.saved)} RP banked`
    },
    rp(value) {
      return worksheetPoints(value, this.count)
    },
    pick(id) {
      this.$refs.picker.resetPick()
      this.edit({ add: id })
    },
    async edit(change) {
      const scope = this.scope

      this.failure = null
      this.busy = true
      try {
        await changeResearchGoal(this.records.repository, scope, this.research.graph, this.selection.entry, change)
      } catch (error) {
        if (scope === this.scope) this.failure = error.message
      } finally {
        this.revision++
        this.busy = false
      }
    },
    exportSheet() {
      downloadText(worksheetCsv(this.sheet), 'research-goals.csv', 'text/csv;charset=utf-8')
    },
  },
}
</script>

<style scoped>
.goals-view {
  overflow-wrap: anywhere;
}
</style>
