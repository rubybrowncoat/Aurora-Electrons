<template>
  <div class="panel-body pt-0 naval-scenario" data-naval-scenario>
    <div v-if="!scope" class="body-2">A scenario needs an open campaign and race.</div>
    <div v-else-if="!bundle || bundle.review !== review" role="status">Reading the naval scenario…</div>
    <div v-else-if="bundle.error" role="alert">{{ bundle.error }} <v-btn small text @click="$asyncComputed.bundle.update()">Retry</v-btn></div>
    <template v-else>
      <div class="d-flex align-center flex-wrap scenario-row mb-3">
        <span class="body-2">Local scenario for this campaign and race. The save stays unchanged.</span>
        <div v-if="entry.record" class="ml-auto d-flex flex-wrap justify-end scenario-row">
          <v-btn v-if="plan.actions.length" small text data-naval-export @click="download"><v-icon small left>mdi-download</v-icon>Download checklist</v-btn>
          <v-btn v-if="!confirm" small text :disabled="busy" data-naval-discard @click="confirm = true">Discard scenario</v-btn>
          <template v-else>
            <v-btn small outlined :disabled="busy" data-naval-confirm @click="keep([])">Confirm discard</v-btn>
            <v-btn small text @click="confirm = false">Cancel</v-btn>
          </template>
        </div>
      </div>
      <div v-if="problem" role="alert" class="body-2">{{ problem }} No changes applied.</div>
      <template v-else>
        <div class="d-flex align-center flex-wrap scenario-row">
          <v-select v-model="op" :items="operations" label="Change" dense outlined hide-details class="scenario-mode" data-naval-op @change="reset" />
          <template v-if="op === 'create'">
            <v-text-field v-model.trim="name" label="Command name" dense outlined hide-details data-naval-name />
            <v-autocomplete v-model="typeId" :items="review.inputs.rows.types" item-text="name" item-value="id" label="Command type" dense outlined hide-details data-naval-type />
          </template>
          <v-autocomplete v-else v-model="id" :items="sources" :label="op === 'fleet' ? 'Fleet' : 'Command'" dense outlined hide-details data-naval-source @change="to = null" />
          <v-autocomplete v-if="op !== 'vacate'" :key="op" v-model="to" :items="targets" :label="targetLabel" dense outlined hide-details data-naval-target />
          <v-btn small outlined color="primary" :disabled="!ready || busy" data-naval-apply @click="apply">Apply to scenario</v-btn>
        </div>
        <div v-if="selected" class="caption mt-2">{{ selected.name }}: {{ selected.holder.name || selected.holder.state }}. Required rank: {{ current.rankName(selected.required.priority) }}. Parent: {{ current.commands.get(selected.parentId)?.name || 'none' }}. HQ: {{ selected.range.place || 'none' }}.</div>
        <div v-if="notice" role="alert" class="body-2 mt-2">{{ notice }}</div>
        <template v-if="entry.record">
          <div class="mt-3 body-2" role="status" data-naval-counts>{{ counts }}. Fleet chains changed: {{ plan.fleets.length }}. Not evaluated: {{ current.notEvaluated.length }}.</div>
          <details class="body-2 mt-2">
            <summary><v-icon small class="mr-1">mdi-chevron-right</v-icon>Game actions ({{ plan.actions.length }})</summary>
            <ol><li v-for="action in plan.actions" :key="`${action.op}:${action.id}`" :data-naval-action="action.op">{{ action.text }}</li></ol>
          </details>
          <div v-if="current.notEvaluated.length" class="body-2 mt-2">
            <div v-for="(row, index) in current.notEvaluated" :key="index">{{ row.name }}, {{ row.check }} not evaluated: {{ row.missing }}.</div>
          </div>
          <template v-if="plan.fleets.length">
            <div class="subtitle-2 mt-3">Changed fleet chains</div>
            <v-data-table :headers="fleetHeaders" :items="plan.fleets" item-key="id" dense :items-per-page="5" data-naval-chains>
              <template #[`item.before`]="{ item }"><span :data-naval-before="item.id">{{ chain(item.before, review) }}</span></template>
              <template #[`item.after`]="{ item }"><span :data-naval-after="item.id">{{ chain(item.after, current) }}</span></template>
            </v-data-table>
          </template>
          <div class="subtitle-2 mt-3">Findings</div>
          <v-data-table :headers="headers" :items="plan.findings" item-key="key" dense :items-per-page="10" no-data-text="Neither review found a problem." data-naval-diff>
            <template #[`item.state`]="{ item }"><strong :data-naval-state="item.state">{{ item.state }}</strong><br>{{ subject(item.after || item.before) }}</template>
            <template #[`item.before`]="{ item }">{{ item.before ? item.before.figures : 'None' }}</template>
            <template #[`item.after`]="{ item }">{{ item.after ? item.after.figures : 'Not reported' }}</template>
          </v-data-table>
        </template>
      </template>
      <div v-if="error" role="alert" class="body-2 mt-2">{{ error }} <v-btn small text @click="reload">Reload scenario</v-btn></div>
    </template>
  </div>
</template>

<script>
import { scopeOf } from '../../utilities/tech-scenarios'
import { REVIEW_BONUSES } from '../../utilities/naval-review'
import { changeNavalScenario, loadNavalHosts, navalChecklist, navalObjects, planNavalScenario } from '../../utilities/naval-scenario'
import { keepNavalScenario, readNavalScenario, registerNavalScenarios } from '../../utilities/naval-scenario-records'

const comparison = [{ text: 'Save', value: 'before', sortable: false, width: '36%' }, { text: 'Scenario', value: 'after', sortable: false, width: '36%' }]
const choice = ({ id, name }) => ({ text: `${name} (${id > 0 ? `#${id}` : 'new'})`, value: id })
const stops = { vacant: 'vacant', junior: 'junior holder', 'out-of-range': 'out of reach', 'no-location': 'no headquarters' }

export default {
  name: 'NavalScenario',
  props: { review: { type: Object, required: true } },
  data() {
    return {
      operations: [
        { value: 'holder', text: 'Assign officer' },
        { value: 'vacate', text: 'Vacate post' },
        { value: 'parent', text: 'Change parent' },
        { value: 'hq', text: 'Move HQ' },
        { value: 'fleet', text: 'Move fleet' },
        { value: 'create', text: 'Create command' },
      ],
      headers: [{ text: 'Finding', value: 'state', sortable: false }, ...comparison],
      fleetHeaders: [{ text: 'Fleet', value: 'name' }, ...comparison],
      op: 'holder',
      id: null,
      name: '',
      typeId: null,
      to: null,
      confirm: false,
      busy: false,
      notice: '',
      error: '',
      revision: 0,
    }
  },
  computed: {
    scope() {
      return scopeOf({ campaign: this.$store.getters['history/campaign'], RaceID: this.review.RaceID, gameTime: this.$store.getters.GameTime })
    },
    entry() {
      try {
        return { ...readNavalScenario(this.bundle.repository, this.scope, this.bundle.objects), revision: this.revision + this.$store.state.history.revision }
      } catch (error) {
        return { problem: error.message, edits: [] }
      }
    },
    plan() {
      const result = this.entry.edits.length ? planNavalScenario(this.review, this.entry.edits, this.bundle.objects) : null

      return result?.review ? result : { review: this.review, problem: result?.problem, actions: [] }
    },
    problem() {
      return this.entry.problem || this.plan.problem
    },
    current() {
      return this.plan.review
    },
    selected() {
      return this.op === 'fleet' ? null : this.current.commands.get(this.id)
    },
    commands() {
      return [...this.current.commands.values()]
    },
    sources() {
      if (this.op === 'fleet') return this.current.fleets.map(choice)

      return this.commands.filter((row) => this.op !== 'parent' || row.id !== this.current.summary.root?.id).map(choice)
    },
    targetLabel() {
      return { holder: 'Serving officer', hq: 'Headquarters', fleet: 'Command', parent: 'New parent', create: 'Parent command' }[this.op]
    },
    targets() {
      if (this.op === 'holder') return this.review.inputs.rows.officers.filter((row) => row.CommanderType === 0).map((row) => ({ value: row.id, text: `${this.review.rankName(row.Priority)} ${row.name} (#${row.id})` }))
      if (this.op === 'hq') {
        const hosts = []

        this.bundle.objects.forEach((row, key) => {
          if (key.startsWith('population:') || key.startsWith('ship:')) hosts.push({ value: key, text: `${row.name}, ${this.review.systemName(row.SystemID)} (${key.startsWith('ship:') ? 'flag bridge' : 'population'} #${row.id})` })
        })

        return hosts
      }

      return this.commands.filter((row) => this.op === 'fleet' || (row.id !== this.id && row.range.kind !== 'ship')).map(choice)
    },
    ready() {
      return (this.op === 'create' ? this.name && this.typeId != null : this.id != null) && (this.op === 'vacate' || this.to != null)
    },
    counts() {
      return ['New', 'Remaining', 'Gone'].map((state) => `${state}: ${this.plan.findings.filter((item) => item.state === state).length}`).join(', ')
    },
  },
  watch: {
    review: 'reset',
    scope: 'reset',
  },
  methods: {
    reset() {
      this.id = this.typeId = this.to = null
      this.name = this.notice = this.error = ''
      this.confirm = false
    },
    reload() {
      this.reset()
      this.revision++
    },
    apply() {
      const { id, op, name, typeId, to } = this
      const change = op === 'create' ? { op, id: Math.min(0, ...this.current.commands.keys()) - 1, name, typeId, to } : op === 'vacate' ? { op: 'holder', id, to: null } : { op, id, to }
      const edits = changeNavalScenario(this.entry.edits, change, this.current)
      const result = planNavalScenario(this.review, edits, this.bundle.objects)

      if (result.problem) this.notice = result.problem
      else this.keep(result.edits)
    },
    async keep(edits) {
      const { scope, bundle } = this

      this.busy = true
      try {
        await keepNavalScenario(bundle.repository, scope, this.entry.record, edits, bundle.objects)
        if (scope === this.scope && bundle === this.bundle) this.reload()
      } catch (error) {
        if (scope === this.scope && bundle === this.bundle) this.error = error.message
      } finally {
        this.busy = false
      }
    },
    subject(item) {
      return `${item.label}${item.estimated ? ' (estimated)' : ''}: ${item.fleet || item.command}`
    },
    chain(chain, review) {
      if (!chain || chain.missing) return `Not evaluated: ${chain?.missing || 'no command'}`
      const passed = chain.links.map((id) => review.commands.get(id).name).join(' → ')
      const end = chain.stop ? `Stops at ${review.commands.get(chain.stop.commandId).name} (${stops[chain.stop.reason]})` : 'Reaches the top'
      const bonuses = REVIEW_BONUSES.filter(({ key }) => chain.multipliers[key] !== 1).map(({ label, key }) => `${label} ${chain.multipliers[key] === null ? 'unknown' : `×${chain.multipliers[key].toFixed(3)}`}`)

      return [passed, end, bonuses.join(', ')].filter(Boolean).join('. ')
    },
    download() {
      const link = document.createElement('a')

      link.href = URL.createObjectURL(new Blob([navalChecklist(this.plan.actions)], { type: 'text/plain;charset=utf-8' }))
      link.download = `naval-checklist-${this.review.GameID}-${this.review.RaceID}.txt`
      link.click()
      URL.revokeObjectURL(link.href)
    },
  },
  asyncComputed: {
    bundle: {
      async get() {
        const { review } = this
        const database = this.$store.getters.database

        try {
          const records = await import('../../utilities/scenario-records')
          const hosts = await loadNavalHosts(database, review)

          registerNavalScenarios(records.registerAdapter)

          return Object.freeze({ review, repository: records.openScenarioRecords(), objects: navalObjects(review, hosts) })
        } catch (error) {
          return { review, error: error.message }
        }
      },
      default: null,
    },
  },
}
</script>

<style scoped>
.scenario-row { gap: 8px; }
.scenario-row .v-input { flex: 1 1 220px; min-width: 0; }
.scenario-row .scenario-mode { flex: 0 1 190px; }
.naval-scenario { overflow-wrap: anywhere; }
summary { cursor: pointer; list-style: none; }
details[open] summary .v-icon { transform: rotate(90deg); }
</style>
