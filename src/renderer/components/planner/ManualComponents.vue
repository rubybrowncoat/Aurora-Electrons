<template>
  <v-card is="page-section" section="designed-tech.manual" class="panel manual-parts" data-summary="Budget the space, crew and cost of proposed fittings before designing them in the game." elevation="1">
    <div class="panel-head">
      <span>Manual components</span>
      <span class="manual-parts__bar body-2 text--secondary">
        {{ dirty ? 'Unsaved changes' : entry ? `Saved locally · revision ${entry.revision}` : 'Local scenario' }}
        <design-comparison kind="manual" :build="comparisonReport" :columns="comparisonColumns" :summary-lines="summaryLines" :check-row="checkFit" />
      </span>
    </div>
    <section-guide topic="designed-tech.manual" />
    <div class="panel-body">
      <div v-guide-anchor="'designed-tech.manual.scenario'" class="manual-parts__bar">
        <v-autocomplete :value="entry && entry.uuid" class="manual-parts__field" label="Saved scenario" aria-label="Saved scenario" :items="choices" item-text="text" item-value="uuid" :disabled="busy || dirty || !!plans.error" dense outlined hide-details @change="open" />
        <v-text-field v-model="name" class="manual-parts__field" label="Scenario name" aria-label="Scenario name" :disabled="busy" dense outlined hide-details />
        <v-btn :disabled="!canSave || !!entry && entry.ahead || !dirty" color="primary" depressed @click="save(entry)">Save</v-btn>
        <v-btn v-if="entry" :disabled="!canSave" outlined @click="save(null)">Save copy</v-btn>
        <v-btn v-if="dirty" :disabled="busy" text @click="confirm = 'discard'">Discard changes</v-btn>
        <template v-else-if="entry">
          <v-btn :disabled="busy" text @click="reset()">New</v-btn>
          <v-btn :disabled="busy || entry.ahead || !!plans.error" text @click="confirm = 'delete'">Delete</v-btn>
        </template>
        <v-spacer />
        <v-btn :disabled="busy || dirty || !entry || !!plans.error" text @click="download">Export JSON</v-btn>
        <v-btn :disabled="busy || dirty || !!plans.error" text @click="$refs.file.click()">Import JSON</v-btn>
        <input ref="file" type="file" hidden accept=".json,application/json" aria-label="Manual scenario file" @change="previewFile">
      </div>
      <div v-if="plans.error" class="body-2 mt-2" role="status">{{ plans.error }} Unsaved components can still be compared.</div>
      <div v-for="(note, index) in plans.notes" :key="index" class="body-2 mt-2">{{ note }}</div>
      <div v-if="entry && entry.ahead" class="body-2 mt-2" role="status">This scenario comes from a later game date. Changes can only be saved as a copy.</div>
      <div v-if="notice" class="body-2 mt-2" :class="{ 'error--text': failed }" role="status">{{ notice }}</div>
      <div v-guide-anchor="'designed-tech.manual.fittings'" class="mt-4">
        <div class="manual-parts__bar">
          <v-btn ref="add" color="primary" outlined :disabled="busy" @click="edit(null, $event)"><v-icon small left>mdi-plus</v-icon>Add component</v-btn>
          <span v-if="!rows.length" class="body-2 text--secondary">No components in this scenario.</span>
          <span v-else class="body-2 text--secondary">Estimates only. Weapon performance, sensor coverage and reactor output are unknown.</span>
        </div>
        <v-simple-table v-if="rows.length" class="manual-parts__table mt-2" dense>
          <thead>
            <tr>
              <th scope="col">Component</th>
              <th scope="col" class="text-right">Count</th>
              <th scope="col" class="text-right">Size each</th>
              <th scope="col" class="text-right">HS</th>
              <th scope="col" class="text-right">Tons</th>
              <th scope="col" class="text-right">Cost (BP)</th>
              <th scope="col" class="text-right">Crew</th>
              <th scope="col" class="text-right">Power per shot</th>
              <th scope="col" class="text-right">Actions</th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="item in lines" :key="item.row.id">
              <td class="manual-parts__name">
                <strong>{{ item.row.name }}</strong>
                <div class="caption text--secondary">{{ description(item.row) }}</div>
              </td>
              <td class="text-right">{{ count(item.row.count) }}</td>
              <td class="text-right">{{ figure(item.row.size) }} {{ item.row.unit.toUpperCase() }}</td>
              <td v-for="key in figures" :key="key" class="text-right">{{ figure(value(item.results[key])) }}</td>
              <td class="text-right">
                <v-btn small icon :aria-label="`Edit ${item.row.name}`" :disabled="busy" @click="edit(item.row, $event)"><v-icon small>mdi-pencil</v-icon></v-btn>
                <v-btn small icon :aria-label="`Remove ${item.row.name}`" :disabled="busy" @click="remove(item.row)"><v-icon small>mdi-delete-outline</v-icon></v-btn>
              </td>
            </tr>
          </tbody>
          <tfoot>
            <tr>
              <th scope="row">Total</th>
              <td class="text-right">{{ count(totals.count) }}</td>
              <td />
              <td v-for="key in figures" :key="key" class="text-right">{{ figure(value(totals.results[key])) }}<provenance-mark :result="totals.results[key]" /></td>
              <td />
            </tr>
          </tfoot>
        </v-simple-table>
        <details v-if="rows.length" class="mt-3 body-2">
          <summary>Mineral totals</summary>
          <div class="manual-parts__minerals mt-2">
            <div v-for="mineral in minerals" :key="mineral.name" class="d-flex justify-space-between">
              <span class="text--secondary mr-2">{{ mineral.name }}</span>
              <span>{{ figure(mineral.amount) }}</span>
            </div>
          </div>
        </details>
      </div>
    </div>
    <manual-component-editor v-if="editor" :existing="editor.row" :types="types" :problem="editor.problem" @close="closeEditor" @apply="apply" />
    <v-dialog :value="!!confirm" max-width="470" @input="!$event && (confirm = '')">
      <v-card v-if="confirm">
        <v-card-title>{{ confirm === 'delete' ? 'Delete saved scenario?' : 'Discard unsaved changes?' }}</v-card-title>
        <v-card-text>{{ confirm === 'delete' ? `Remove ${entry.name} from this campaign on every branch.` : 'The saved scenarios will not change.' }}</v-card-text>
        <v-card-actions>
          <v-spacer />
          <v-btn text @click="confirm = ''">Cancel</v-btn>
          <v-btn color="error" text @click="proceed">{{ confirm === 'delete' ? 'Delete scenario' : 'Discard changes' }}</v-btn>
        </v-card-actions>
      </v-card>
    </v-dialog>
    <v-dialog :value="!!preview" max-width="600" scrollable @input="!$event && (preview = null)">
      <v-card v-if="preview">
        <v-card-title>Import a copy?</v-card-title>
        <v-card-text>
          <div class="subtitle-1 text--primary">{{ preview.record.payload.name }}</div>
          <div class="mt-2">From <strong>{{ preview.from }}</strong></div>
          <div>To <strong>{{ empireDate(destination) }}</strong> on all branches</div>
          <div v-if="preview.record.base.gameTime > scope.gameTime" class="mt-2">This scenario comes from a later game date.</div>
          <ul class="mt-3">
            <li v-for="row in preview.record.payload.rows" :key="row.id">{{ count(row.count) }} × {{ row.name }}, {{ figure(row.size) }} {{ row.unit.toUpperCase() }} each</li>
          </ul>
        </v-card-text>
        <v-card-actions>
          <v-spacer />
          <v-btn text @click="preview = null">Cancel</v-btn>
          <v-btn color="primary" depressed @click="importCopy">Import copy</v-btn>
        </v-card-actions>
      </v-card>
    </v-dialog>
  </v-card>
</template>

<script>
import { mapGetters, mapState } from 'vuex'
import countFormat from '../../mixins/count-format'
import { gameTime } from '../../utilities/aurora'
import { COMPONENT_TYPES } from '../../utilities/design-data'
import { manualProblems, manualTotals } from '../../utilities/manual-components'
import { MANUAL_COLUMNS, checkManualFit, manualMinerals, manualReport, manualSummaryLines } from '../../utilities/manual-report'
import { MANUAL_KIND, deleteManualScenario, importManualScenario, previewManualImport, readManualScenarios, registerManualScenarios, saveManualScenario } from '../../utilities/manual-scenarios'
import { valueOrNull } from '../../utilities/provenance'
import { scopeOf } from '../../utilities/tech-scenarios'
import SectionGuide from '../guide/SectionGuide.vue'
import PageSection from '../page/PageSection.vue'
import ProvenanceMark from '../page/ProvenanceMark.vue'
import DesignComparison from './DesignComparison.vue'
import ManualComponentEditor from './ManualComponentEditor.vue'

const initial = () => ({ name: '', rows: [], entry: null, preview: null, confirm: '', editor: null, notice: '', failed: false, busy: false })
const typeLabel = (key) => key.replace(/([a-z])([A-Z])/g, '$1 $2').replace(/^./, (letter) => letter.toUpperCase()).replace(/^(Em|Ciws|Elint)\b/, (word) => word.toUpperCase())
const types = Object.freeze(Object.entries(COMPONENT_TYPES).map(([id, type]) => ({ value: Number(id), text: typeLabel(type.key) })).sort((a, b) => a.text.localeCompare(b.text)))

export default {
  components: { DesignComparison, ManualComponentEditor, PageSection, ProvenanceMark, SectionGuide },
  mixins: [countFormat],
  data: () => ({ ...initial(), types, comparisonColumns: MANUAL_COLUMNS, figures: ['sizeHS', 'tons', 'cost', 'crew', 'powerDemand'], refresh: 0 }),
  computed: {
    ...mapState('empires', ['games']),
    ...mapGetters(['database', 'RaceID', 'GameID', 'GameTime', 'StartYear']),
    destination() {
      const game = this.games.find(({ GameID }) => GameID === this.GameID)
      const race = game?.Races.find(({ RaceID }) => RaceID === this.RaceID)

      return { empireName: race?.RaceTitle || null, startYear: this.StartYear, gameTime: this.GameTime }
    },
    scope() {
      return scopeOf({ campaign: this.$store.getters['history/campaign'], RaceID: this.RaceID, gameTime: this.GameTime })
    },
    owner() {
      return { database: this.database, race: this.RaceID, game: this.GameID, scope: this.scope }
    },
    plans() {
      const error = !this.scope ? 'Saving requires an open campaign.' : !this.records ? 'Opening local scenarios.' : this.records.error

      if (error) return { error, notes: [], entries: [] }
      return { ...readManualScenarios(this.records.repository, this.scope), refresh: this.refresh }
    },
    choices() {
      const counts = new Map()
      const seen = new Map()

      for (const { name } of this.plans.entries) counts.set(name, (counts.get(name) || 0) + 1)
      return this.plans.entries.map(({ uuid, name, source, gameTime, ahead }) => {
        let text = name

        if (counts.get(name) > 1) {
          const index = (seen.get(name) || 0) + 1

          seen.set(name, index)
          text += ` (${index}) · ${this.empireDate(source || { ...this.destination, gameTime })}`
        }
        return { uuid, text: ahead ? `${text} (later save)` : text }
      })
    },
    dirty() {
      return this.entry ? this.rows !== this.entry.payload.rows || this.name !== this.entry.name : !!(this.name || this.rows.length)
    },
    canSave() {
      return !!(this.scope && !this.plans.error && !this.busy && this.rows.length && this.name.trim())
    },
    lines() {
      return this.rows.map((row) => ({ row, results: manualTotals([row]).results }))
    },
    totals() {
      return manualTotals(this.rows)
    },
    minerals() {
      return manualMinerals(this.rows)
    },
  },
  watch: {
    owner(next, previous) {
      if (previous.database !== next.database || previous.game !== next.game || previous.race !== next.race || (previous.scope && previous.scope.campaignId !== next.scope?.campaignId)) {
        this.reset()
        return
      }
      this.busy = false
      this.preview = null
      this.confirm = ''
      if (this.entry) this.entry = { ...this.entry, ahead: this.plans.entries.find((item) => item.uuid === this.entry.uuid)?.ahead ?? this.entry.ahead }
    },
  },
  methods: {
    value: valueOrNull,
    summaryLines: manualSummaryLines,
    checkFit: checkManualFit,
    comparisonReport() {
      return manualReport({ entry: this.entry, entries: this.plans.entries, rows: this.rows, name: this.name, dirty: this.dirty, destination: this.destination })
    },
    figure(n) {
      if (n === null) return 'Unknown'
      return n > 0 && n < 0.001 ? String(n) : this.count(n, 3)
    },
    empireDate({ empireName, startYear, gameTime: seconds }) {
      const empire = typeof empireName === 'string' && empireName.trim() ? empireName.trim() : 'Unknown empire'
      const date = Number.isInteger(startYear) && Number.isFinite(seconds) ? gameTime(startYear, seconds) : null

      return `${empire} · ${date?.isValid() ? date.format('YYYY-MM-DD HH:mm') : 'Unknown game date'}`
    },
    description({ typeId, military }) {
      const type = this.types.find((item) => item.value === typeId)

      return [type?.text || 'Unspecified type', military === null ? '' : military ? 'Military' : 'Commercial'].filter(Boolean).join(' · ')
    },
    reset() {
      Object.assign(this, initial())
      this.refresh++
    },
    open(id) {
      this.reset()
      const entry = this.plans.entries.find((item) => item.uuid === id)

      if (!entry) {
        this.message('The scenario is no longer available.', true)
        return
      }
      this.entry = entry
      this.name = entry.name
      this.rows = entry.payload.rows
    },
    edit(row, event) {
      this.editor = { row, opener: event.currentTarget, problem: '' }
    },
    closeEditor() {
      const { opener } = this.editor

      this.editor = null
      this.$nextTick(() => opener.focus())
    },
    apply(row) {
      const rows = this.editor.row ? this.rows.map((item) => item.id === row.id ? row : item) : [...this.rows, row]
      const [problem] = manualProblems({ name: this.name.trim() || row.name, rows })

      if (problem) {
        this.editor.problem = problem
        return
      }
      this.rows = rows
      this.closeEditor()
      this.message('')
    },
    remove(row) {
      this.rows = this.rows.filter((item) => item.id !== row.id)
      this.message('')
      this.$refs.add.$el.focus()
    },
    message(text, failed = false) {
      this.notice = text
      this.failed = failed
    },
    async run(action) {
      const { owner, records } = this
      const current = () => !this._isDestroyed && owner === this.owner && records === this.records

      this.busy = true
      this.message('')
      try {
        const result = await action(records.repository, owner.scope, current)

        if (!current()) return
        if (result?.uuid) this.open(result.uuid)
        else this.reset()
      } catch (error) {
        if (current()) {
          this.refresh++
          this.message(error.message, true)
        }
      } finally {
        if (current()) this.busy = false
      }
    },
    save(entry) {
      const payload = { name: this.name.trim(), rows: this.rows }

      this.run((repository, scope, current) => saveManualScenario(repository, scope, { entry, payload }, current))
    },
    proceed() {
      const { entry, confirm } = this

      this.confirm = ''
      if (confirm === 'discard') {
        if (entry) this.open(entry.uuid)
        else this.reset()
      } else {
        this.run(async (repository, scope, current) => {
          await deleteManualScenario(repository, scope, entry, current)
        })
      }
    },
    download() {
      try {
        const bundle = this.records.repository.exportRecords(this.scope, { kind: MANUAL_KIND, uuids: [this.entry.uuid] })

        if (bundle.records[0]?.revision !== this.entry.revision) throw new Error('The saved scenario has changed. Open it again before exporting.')
        Object.assign(bundle.source, this.destination)
        const link = document.createElement('a')
        const filename = this.empireDate(this.destination).replace(/[<>:"/\\|?*]/g, '-')

        link.href = URL.createObjectURL(new Blob([JSON.stringify(bundle, null, 2)], { type: 'application/json' }))
        link.download = `manual-components-${filename}.json`
        link.click()
        URL.revokeObjectURL(link.href)
      } catch (error) {
        this.message(error.message, true)
      }
    },
    async previewFile(event) {
      const [file] = event.target.files
      const { owner } = this

      event.target.value = ''
      if (!file) return
      this.busy = true
      this.message('')
      try {
        const text = await file.text()

        if (owner !== this.owner || this._isDestroyed) return
        const bundle = JSON.parse(text)
        const plan = previewManualImport(this.records.repository, this.scope, bundle)
        const record = bundle.records[0]
        const local = record.campaignId === this.scope.campaignId && record.RaceID === this.RaceID
        const source = bundle.source || {}
        const from = this.empireDate({ empireName: source.empireName ?? (local ? this.destination.empireName : null), startYear: source.startYear ?? (local ? this.StartYear : null), gameTime: source.gameTime ?? record.base.gameTime })

        this.preview = Object.freeze({ bundle, plan, record, from })
      } catch (error) {
        if (owner === this.owner) this.message(error instanceof SyntaxError ? 'The file does not contain valid JSON.' : error.message, true)
      } finally {
        if (owner === this.owner) this.busy = false
      }
    },
    importCopy() {
      const { bundle, plan } = this.preview

      this.preview = null
      this.run((repository, scope, current) => importManualScenario(repository, scope, bundle, plan, current))
    },
  },
  asyncComputed: {
    records: {
      async get() {
        try {
          const records = await import('../../utilities/scenario-records')

          registerManualScenarios(records.registerAdapter)
          return Object.freeze({ repository: records.openScenarioRecords() })
        } catch (error) {
          return { error: error.message }
        }
      },
      default: null,
    },
  },
}
</script>

<style scoped>
.manual-parts__bar {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 12px 8px;
}
.manual-parts__field {
  flex: 1 1 200px;
  max-width: 360px;
}
.manual-parts__table,
.manual-parts__minerals {
  font-variant-numeric: tabular-nums;
  white-space: nowrap;
}
.manual-parts__table .manual-parts__name {
  min-width: 150px;
  max-width: 380px;
  white-space: normal;
  overflow-wrap: anywhere;
  padding-top: 6px;
  padding-bottom: 6px;
}
.manual-parts__table tfoot td,
.manual-parts__table tfoot th {
  font-weight: 600;
  color: inherit;
  border-top: 1px solid var(--v-primary-base);
}
.manual-parts__minerals {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(195px, 1fr));
  gap: 4px 32px;
}
.manual-parts summary {
  cursor: pointer;
}
@media (max-width: 1000px) {
  .manual-parts__table.v-data-table ::v-deep .v-data-table__wrapper > table > * > tr > :is(td, th) {
    padding-inline: 5px;
  }
  .manual-parts__table .manual-parts__name {
    min-width: 115px;
  }
}
</style>
