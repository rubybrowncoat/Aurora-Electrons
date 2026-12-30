<template>
  <v-card is="page-section" section="shipyards.batches" class="panel release-batches" data-summary="Keep the refits that wait for research and see what each one waits for next." elevation="1">
    <div class="panel-head">
      <span>Release batches<provenance-mark rule="shipyardReadiness.start" label /></span>
      <span class="d-flex align-center flex-wrap controls">
        <span v-for="turn in turnCounts" :key="turn.key" class="caption text-no-wrap" :data-batch-count="turn.key"><v-icon small :color="turn.color">{{ turn.icon }}</v-icon> {{ count(turn.count) }} {{ turn.text }}</span>
        <v-btn text small :to="linkTo.techTree({ view: 'goals' })">Research goals</v-btn>
        <v-btn small color="primary" depressed :disabled="!usable || Boolean(work)" data-batch-action="new" @click="edit(null)"><v-icon small left>mdi-plus</v-icon>New batch</v-btn>
      </span>
    </div>
    <section-guide topic="shipyards.batches" />
    <div v-if="!ready || !records" class="panel-body"><load-state :failed="loadErrors.batchData ? 'the technologies and components of the race' : ''" :error="loadErrors.batchData || ''" loading @retry="$asyncComputed.batchData.update()" /></div>
    <template v-else>
      <div v-if="notice || message" class="panel-body">
        <v-alert v-if="notice" type="warning" outlined dense class="mb-0">{{ notice }}</v-alert>
        <v-alert v-if="message" type="warning" outlined dense dismissible class="mb-0" :class="{ 'mt-2': notice }" data-batch="message" @input="message = ''">{{ message }}</v-alert>
      </div>

      <form v-if="work" v-guide-anchor="'shipyards.batches.editor'" class="panel-body batch-editor" data-batch="editor" @submit.prevent="save()">
        <div class="font-weight-medium mb-3">{{ work.record ? 'Edit batch' : 'New batch' }}</div>
        <v-row dense>
          <v-col cols="12" sm="6" xl="3"><v-text-field ref="name" :value="work.name" label="Batch name" :maxlength="nameLength" dense outlined hide-details data-batch="name" @input="(name) => change({ name: name || '' })" /></v-col>
          <v-col cols="12" sm="6" xl="3"><v-text-field :value="work.ships" label="Ships to refit" type="number" min="1" :max="maxShips" step="1" :suffix="heldText" dense outlined hide-details data-batch="ships" @input="(ships) => change({ ships })" /></v-col>
          <v-col cols="12" sm="6" xl="3"><v-autocomplete :value="work.sourceId" :items="classItems" label="Refit from" dense outlined hide-details clearable data-batch="source" @change="(id) => change({ sourceId: id || null })" /></v-col>
          <v-col cols="12" sm="6" xl="3"><v-autocomplete :value="work.targetId" :items="classItems" label="Refit to" placeholder="Not designed yet" persistent-placeholder dense outlined hide-details clearable data-batch="target" @change="(id) => change({ targetId: id || null })" /></v-col>
          <v-col cols="12">
            <v-autocomplete :value="work.techIds" :search-input.sync="techSearch" :items="techItems" :menu-props="techMenu" label="Technologies to wait for" multiple dense outlined hide-details data-batch="techs" @change="pickTechs">
              <template #selection="{ item }"><v-chip small close class="my-1" @click:close="change({ techIds: work.techIds.filter((id) => id !== item.value) })">{{ item.name }}</v-chip></template>
            </v-autocomplete>
          </v-col>
        </v-row>
        <v-alert v-if="gone" type="warning" outlined dense class="mt-3 mb-0" data-batch="gone">
          This batch was deleted in another window. What the form holds is not saved.
          <v-btn small text class="ml-2" :disabled="busy || Boolean(problem)" data-batch-action="save-new" @click="save({ asNew: true })">Save as a new batch</v-btn>
          <v-btn small text :disabled="busy" data-batch-action="drop" @click="close">Drop it</v-btn>
        </v-alert>
        <v-alert v-if="refusal && refusal.code !== 'not-found'" type="warning" outlined dense class="mt-3 mb-0" data-batch="refusal">
          Not saved. {{ refusal.message }}
          <template v-if="refusal.code === 'revision-conflict'">
            <v-btn small text class="ml-2" :disabled="busy" @click="save({ overwrite: true })">Save over the other change</v-btn>
            <v-btn small text :disabled="busy" @click="edit(entryOf(work.record.uuid))">Open the other version</v-btn>
          </template>
        </v-alert>
        <div class="d-flex align-center flex-wrap controls mt-3">
          <v-btn small color="primary" depressed type="submit" :disabled="busy || gone || Boolean(problem)" data-batch-action="save">Save</v-btn>
          <v-btn small text :disabled="busy" data-batch-action="cancel" @click="close">Cancel</v-btn>
          <v-btn v-if="newGoals.length" small outlined data-batch-action="goals" @click="change({ techIds: [...work.techIds, ...newGoals] })">Add {{ newGoals.length === 1 ? 'the research goal' : `the ${count(newGoals.length)} research goals` }}</v-btn>
          <span v-if="problem" class="caption text--secondary" role="status">{{ problem }}</span>
        </div>
      </form>

      <div v-if="!rows.length && !work" class="panel-body empty-batches">
        <div class="font-weight-medium">No batches yet</div>
        <div class="caption text--secondary">A batch follows a refit that waits for research and shows what it waits for next: a technology, a component, the refit itself or a shipyard. Select New batch to name the technologies, the classes and the ships. Batches are kept locally for the race on this branch.</div>
      </div>
      <v-data-table v-else-if="rows.length" v-guide-anchor="'shipyards.batches.table'" :headers="headers" :items="rows" item-key="uuid" :expanded.sync="expanded" show-expand disable-pagination hide-default-footer>
        <template #[`item.name`]="{ item }">
          <div class="py-2 batch-name">
            <div class="font-weight-medium">{{ item.name }}</div>
            <div class="caption text--secondary">{{ classText(item.source) }} → {{ item.target ? classText(item.target) : 'not designed yet' }}</div>
            <div class="caption" :class="item.states && item.states.fleet.short ? 'warning--text' : 'text--secondary'">{{ fleetText(item) }}</div>
          </div>
        </template>
        <template #[`item.rank`]="{ item }">
          <div class="py-2 batch-next">
            <template v-if="item.ahead">
              <div class="font-weight-medium"><v-icon small :color="turns.act.color">{{ turns.act.icon }}</v-icon> Saved at a later game time</div>
              <div class="caption text--secondary">Saved at {{ timeAt(item.gameTime) }}. This save is at {{ timeAt(GameTime) }}.</div>
              <v-btn x-small outlined class="mt-1" :disabled="busy" @click="move(item)">Use on this save</v-btn>
            </template>
            <template v-else>
              <div class="font-weight-medium" :data-batch-turn="item.states.turn"><v-icon small :color="turns[item.states.turn].color" :aria-label="turns[item.states.turn].label" role="img">{{ turns[item.states.turn].icon }}</v-icon> {{ item.next.title }}</div>
              <div v-if="item.next.note" class="caption text--secondary">{{ item.next.note }}</div>
            </template>
          </div>
        </template>
        <template v-for="part in parts" #[`item.${part}`]="{ item }">
          <div v-if="item.view" :key="part" class="py-2" :data-batch-state="item.states[part].state">
            <div class="text-no-wrap"><v-icon small :color="item.view[part].color">{{ item.view[part].icon }}</v-icon> {{ item.view[part].label }}<provenance-mark v-if="item.view[part].result" :result="item.view[part].result" /></div>
            <div v-if="item.view[part].note" class="caption text--secondary">{{ item.view[part].note }}</div>
          </div>
          <span v-else :key="part" class="text--secondary">—</span>
        </template>
        <template #[`item.actions`]="{ item }">
          <v-btn icon small :disabled="item.ahead || Boolean(work)" :aria-label="`Edit ${item.name}`" @click="edit(item)"><v-icon small>mdi-pencil-outline</v-icon></v-btn>
        </template>
        <template #expanded-item="{ headers: columns, item }">
          <td :colspan="columns.length" class="batch-detail">
            <div v-if="item.issues.length" class="mb-3">
              <div v-for="issue in item.issues" :key="`${issue.type}-${issue.id}`" class="warning--text">{{ issueText(issue) }}</div>
              <v-btn v-if="!item.ahead && item.issues.every(({ status }) => status === 'changed')" x-small outlined class="mt-1" :disabled="busy" @click="accept(item)">Use what this save holds</v-btn>
            </div>
            <v-row v-if="item.states">
              <v-col cols="12" lg="7">
                <v-simple-table dense class="batch-techs">
                  <thead>
                    <tr>
                      <th>Technology</th>
                      <th>Research</th>
                      <th>Ship components</th>
                    </tr>
                  </thead>
                  <tbody>
                    <tr v-for="tech in item.states.items" :key="tech.id">
                      <td class="py-1">{{ tech.name }}<page-link v-if="tech.status !== 'unresolved'" :to="linkTo.techTree({ tech: tech.id })" :name="tech.name" /></td>
                      <td class="py-1">{{ statusText(tech) }}<div v-if="tech.status === 'locked'" class="caption text--secondary">Needs {{ listText(tech.missing) }}</div></td>
                      <td class="py-1">{{ componentText(tech, item) }}<div v-if="tech.component && tech.component.parts.length" class="caption text--secondary">{{ listText(tech.component.parts.map(partText)) }}</div></td>
                    </tr>
                  </tbody>
                </v-simple-table>
                <div v-if="item.states.technology.time" class="caption text--secondary mt-2 px-4">
                  {{ item.states.technology.remaining === null ? 'Research left not known' : `${count(item.states.technology.remaining)} RP left with the prerequisites` }} · Research time not known<provenance-mark :result="item.states.technology.time" />
                </div>
              </v-col>
              <v-col cols="12" lg="5">
                <div class="font-weight-medium">Refit<page-link v-if="pairOf(item)" :to="linkTo.shipyards(pairOf(item))" :name="`${classText(item.source)} to ${classText(item.target)}`" /></div>
                <div v-if="costText(item)">{{ costText(item) }}<provenance-mark :result="item.states.refit.cost" /></div>
                <div v-for="line in refitLines(item)" :key="`refit-${line}`" class="caption text--secondary">{{ line }}</div>
                <div class="font-weight-medium mt-3">Yard<page-link v-if="pairOf(item)" :to="linkTo.shipyards({ view: 'readiness', to: item.target.id })" :name="`Readiness for ${classText(item.target)}`" /></div>
                <div v-for="{ text } in yardLines(item).slice(0, allReasons.includes(item.uuid) ? undefined : listed)" :key="`yard-${text}`" class="caption text--secondary">{{ text }}</div>
                <v-btn v-if="yardLines(item).length > listed" x-small outlined class="mt-1" :aria-expanded="String(allReasons.includes(item.uuid))" data-batch-action="reasons" @click="toggleReasons(item.uuid)">{{ allReasons.includes(item.uuid) ? 'Fewer shipyards' : moreYards(yardLines(item).slice(listed)) }}</v-btn>
              </v-col>
            </v-row>
            <div class="d-flex align-center flex-wrap controls mt-2">
              <template v-if="deleting === item.uuid">
                <span class="body-2">Delete {{ item.name }}?</span>
                <v-btn small outlined color="error" :disabled="busy" @click="remove(item)">Delete</v-btn>
                <v-btn small text @click="deleting = null">Keep</v-btn>
              </template>
              <v-btn v-else small text :disabled="Boolean(work)" @click="deleting = item.uuid"><v-icon small left>mdi-delete-outline</v-icon>Delete</v-btn>
            </div>
          </td>
        </template>
      </v-data-table>
      <div v-if="rows.length" class="panel-body pt-2 caption text--secondary" data-guide-notice>Each state is judged by itself. Yard dates are for the target class as it is designed now and do not wait for the research. Whether the ships are at the yard's colony, undamaged and free of other tasks is not checked.</div>
    </template>
  </v-card>
</template>

<script>
import { mapGetters } from 'vuex'
import SectionGuide from '../guide/SectionGuide.vue'
import LoadState from '../page/LoadState.vue'
import PageLink from '../page/PageLink.vue'
import PageSection from '../page/PageSection.vue'
import ProvenanceMark from '../page/ProvenanceMark.vue'
import countFormat from '../../mixins/count-format'
import { gameTime } from '../../utilities/aurora'
import { linkTo } from '../../utilities/deep-links'
import { tracked } from '../../utilities/load-tracking'
import { valueOrNull } from '../../utilities/provenance'
import { BATCH_NAME_LENGTH, MAX_BATCH_SHIPS, TURNS, batchEvaluator, batchScopeKey, deleteBatch, loadBatchData, moveBatch, readBatches, registerReleaseBatches, saveBatch, techStatusOf } from '../../utilities/release-batches'
import { STATUS_LABELS } from '../../utilities/research'
import { readResearchGoals, registerResearchGoals } from '../../utilities/research-goals'
import { scopeOf } from '../../utilities/tech-scenarios'

const SECONDS_PER_DAY = 86400
const PARTS = ['technology', 'components', 'refit', 'yard']
const HEADERS = [
  { text: 'Batch', value: 'name' },
  { text: 'Waits for next', value: 'rank' },
  { text: 'Technology', value: 'technology', sortable: false },
  { text: 'Components', value: 'components', sortable: false },
  { text: 'Refit', value: 'refit', sortable: false },
  { text: 'Yard', value: 'yard', sortable: false },
  { text: '', value: 'actions', sortable: false, width: 48 },
]
const NEXT_ORDER = ['order', 'check', 'yard', 'ships', 'refit', 'fit', 'target', 'component', 'technology', 'review']

const OK = { icon: 'mdi-check-circle', color: 'success' }
const WAIT = { icon: 'mdi-progress-clock', color: 'info' }
const WORK = { icon: 'mdi-wrench-outline', color: 'warning' }
const NO = { icon: 'mdi-close-circle-outline', color: 'error' }
const UNKNOWN = { icon: 'mdi-help-circle-outline', color: '' }
const NONE = { icon: 'mdi-minus-circle-outline', color: '' }
const UNSET = { ...NONE, label: 'No target class' }
const UNRESOLVED = { ...UNKNOWN, label: 'Not known' }
const VIEWS = {
  technology: { ready: { ...OK, label: 'Researched' }, waiting: { ...WAIT, label: 'Not researched' }, blocked: { ...NO, label: 'Out of reach' }, unresolved: UNRESOLVED },
  components: { fitted: { ...OK, label: 'Fitted' }, designed: { ...WORK, label: 'Not fitted' }, development: { ...WAIT, label: 'In development' }, pending: { ...WORK, label: 'Review pending' }, unneeded: { ...NONE, label: 'None needed' }, unknown: UNRESOLVED },
  refit: { legal: { ...OK, label: 'Allowed' }, illegal: { ...NO, label: 'Not allowed' }, unknown: UNRESOLVED, unset: UNSET, unresolved: UNRESOLVED },
  yard: { now: { ...OK, label: 'Free now' }, dated: { ...WAIT, label: '' }, undated: { ...UNKNOWN, label: 'No known day' }, blocked: { ...NO, label: 'None can take it' }, none: { ...NO, label: 'No shipyard' }, unset: UNSET, unresolved: UNRESOLVED },
}
// Whose turn a batch is, with the words after its count.
const TURN_VIEWS = {
  act: { icon: 'mdi-play-circle', color: 'primary', label: 'Act now', text: 'to act on now' },
  waiting: { ...WAIT, label: 'Waiting', text: 'waiting' },
  blocked: { ...NO, label: 'Blocked', text: 'blocked' },
  unknown: { ...UNKNOWN, label: 'Not known', text: 'not known' },
}
// The yard work to order, by its first step.
const STEP_TITLES = { assign: (yard) => `Assign the class to ${yard}`, retool: (yard) => `Retool ${yard}`, slipway: (yard) => `Add a slipway at ${yard}`, capacity: (yard) => `Add capacity at ${yard}`, continual: (yard) => `Start continual growth at ${yard}` }
const FROM_TODAY = 'counted from ordering it today'
// The longest reason a cell of the list holds.
const SHORT_REASON = 45
const YARD_WORK = { standing: 'as it stands', slipways: 'after an extra slipway', steps: 'after fixed capacity steps', continual: 'after continual growth', retool: 'after a retool' }
const LISTED = 3
// The menu stands off the field by the height its label rises above the border, above or below it.
const TECH_MENU = { contentClass: 'batch-techs-menu', nudgeBottom: 11 }

// The modernization batches of the race that wait for research, over the states of utilities/release-batches.js.
export default {
  name: 'ReleaseBatches',
  components: { LoadState, PageLink, PageSection, ProvenanceMark, SectionGuide },
  mixins: [countFormat],
  props: {
    // The race's saved classes with the names the page shows, and as the save names them.
    classes: { type: Array, required: true },
    savedClasses: { type: Array, required: true },
    shipCounts: { type: Object, required: true },
    // What `classReadiness` takes, as the page reads it for the Readiness view.
    components: { type: Object, required: true },
    yards: { type: Array, required: true },
    parents: { type: Map, required: true },
    colonies: { type: Object, required: true },
    researched: { type: Object, default: null },
    modifiers: { type: Object, required: true },
    operations: { type: Object, required: true },
    context: { type: Object, required: true },
    // The batch being edited, kept by the page so that a look at another view does not lose it; null for none.
    draft: { type: Object, default: null },
  },
  data() {
    return { loadErrors: {}, headers: HEADERS, parts: PARTS, nameLength: BATCH_NAME_LENGTH, maxShips: MAX_BATCH_SHIPS, expanded: [], turns: TURN_VIEWS, techMenu: TECH_MENU, listed: LISTED, allReasons: [], deleting: null, busy: false, refusal: null, message: '', techSearch: null, recordRevision: 0, linkTo }
  },
  computed: {
    ...mapGetters(['database', 'GameID', 'RaceID', 'StartYear', 'GameTime']),

    ready() {
      return this.loadErrors.batchData === null && this.batchData !== null
    },
    scope() {
      return scopeOf({ campaign: this.$store.getters['history/campaign'], RaceID: this.RaceID, gameTime: this.GameTime })
    },
    scopeKey() {
      return batchScopeKey(this.scope)
    },
    repository() {
      return this.records ? this.records.repository : null
    },
    graph() {
      return this.batchData ? this.batchData.research.graph : null
    },
    objects() {
      return this.graph && { techs: this.graph.techs, classes: new Map(this.savedClasses.map((shipClass) => [shipClass.id, shipClass])) }
    },
    batches() {
      return { ...readBatches(this.repository, this.scope, this.objects), revision: this.recordRevision }
    },
    usable() {
      return this.ready && Boolean(this.repository && this.scope && this.objects) && !this.batches.error
    },
    notice() {
      const { records, scope, batches } = this

      return [records.error ? `The local records cannot be opened (${records.error}).` : scope ? '' : 'The campaign of this save is not known yet, so no batch can be kept.', batches.error ? `The saved batches cannot be read (${batches.error}).` : '', ...batches.notes].filter(Boolean).join(' ')
    },
    // The draft while the campaign, branch and race it was made for are open.
    work() {
      return this.usable && this.draft && this.draft.scopeKey === this.scopeKey ? this.draft : null
    },
    evaluate() {
      return batchEvaluator({ data: this.batchData, shipCounts: this.shipCounts, yards: this.yards, components: this.components, context: this.context, parents: this.parents, colonies: this.colonies, researched: this.researched, modifiersOf: this.modifiers, operations: this.operations })
    },
    rows() {
      return this.batches.entries.map((entry) => {
        if (entry.ahead) return { ...entry, states: null, view: null, next: null, turn: 'act', rank: -1 }
        const states = this.evaluate(entry)
        const row = { ...entry, states }

        return { ...row, view: this.viewOf(row), next: this.nextText(row), turn: states.turn, rank: TURNS.indexOf(states.turn) * NEXT_ORDER.length + NEXT_ORDER.indexOf(states.next.kind) }
      }).sort((a, b) => a.rank - b.rank)
    },
    turnCounts() {
      return TURNS.map((key) => ({ ...TURN_VIEWS[key], key, count: this.rows.filter(({ turn }) => turn === key).length })).filter(({ count }) => count > 0)
    },
    classNames() {
      return new Map(this.classes.map(({ id, name }) => [id, name]))
    },
    workEntry() {
      return this.work && this.work.record ? this.entryOf(this.work.record.uuid) : null
    },
    // The edited batch is no longer there: another window deleted it.
    gone() {
      return Boolean(this.work && this.work.record) && this.workEntry === null
    },
    // The parts of the form the save does not hold stay in the pickers, so that they can be seen and taken out: by the name the edited batch keeps, or by ID.
    classItems() {
      const { work, workEntry, classNames } = this
      const kept = new Map(workEntry ? [workEntry.source, workEntry.target].filter(Boolean).map(({ id, name }) => [id, name]) : [])
      const gone = work ? [...new Set([work.sourceId, work.targetId, ...kept.keys()])].filter((id) => id && !classNames.has(id)) : []

      return [...gone.map((id) => ({ value: id, text: `${kept.get(id) || `Class ${id}`} (not in this save)` })), ...this.classes.map(({ id, name }) => ({ value: id, text: name }))]
    },
    goals() {
      const { repository, scope, graph } = this

      if (!repository || !scope || !graph) return []

      try {
        return readResearchGoals(repository, scope, graph).goals.filter(({ link }) => link === 'linked').map(({ id }) => id)
      } catch (error) {
        return []
      }
    },
    newGoals() {
      return this.goals.filter((id) => !this.work.techIds.includes(id))
    },
    techItems() {
      const { graph, work, workEntry } = this
      const { info } = this.batchData.research
      const goals = new Set(this.goals)
      const kept = new Map(workEntry ? workEntry.techs.map(({ id, name }) => [id, name]) : [])
      const picked = new Set(work ? work.techIds : [])
      const gone = [...new Set([...picked, ...kept.keys()])].filter((id) => !graph.techs.has(id)).map((id) => ({ id, name: kept.get(id) || `Technology ${id}` }))
      const listed = [...graph.techs.values()].filter(({ id }) => picked.has(id) || info.get(id).status !== 'blocked').sort((a, b) => Number(goals.has(b.id)) - Number(goals.has(a.id)) || a.name.localeCompare(b.name))

      return [...gone.map(({ id, name }) => ({ value: id, name, text: `${name} (not in this save)` })), ...listed.map(({ id, name, typeName }) => ({ value: id, name, text: [name, typeName, this.statusText({ status: techStatusOf(this.batchData, id) }), ...(goals.has(id) ? ['research goal'] : [])].join(' · ') }))]
    },
    shipNumber() {
      const number = Number(this.work.ships)

      return this.work.ships !== '' && this.work.ships !== null && Number.isInteger(number) && number >= 1 && number <= MAX_BATCH_SHIPS ? number : null
    },
    heldText() {
      const { sourceId } = this.work

      return sourceId && this.classNames.has(sourceId) ? `of ${this.count(this.shipCounts[sourceId] || 0)} now` : ''
    },
    // What keeps the batch from being saved, empty when it can be.
    problem() {
      const { name, techIds, sourceId, targetId } = this.work

      if (!name.trim()) return 'Enter a name.'
      if (!sourceId) return 'Select the class to refit from.'
      if (sourceId === targetId) return 'Select two different classes.'
      if (this.shipNumber === null) return `Enter 1 to ${MAX_BATCH_SHIPS} ships.`

      return techIds.length ? '' : 'Select a technology to wait for.'
    },
  },
  methods: {
    entryOf(uuid) {
      return this.batches.entries.find((entry) => entry.uuid === uuid) || null
    },
    edit(entry) {
      this.refusal = null
      this.deleting = null
      this.$emit('update:draft', Object.freeze({ scopeKey: this.scopeKey, record: entry && { uuid: entry.uuid, revision: entry.revision }, name: entry ? entry.name : '', techIds: entry ? entry.techs.map(({ id }) => id) : [], sourceId: entry ? entry.source.id : null, targetId: entry && entry.target ? entry.target.id : null, ships: entry ? String(entry.ships) : '1' }))
      this.$nextTick(() => {
        if (this.$refs.name) this.$refs.name.focus()
      })
    },
    change(patch) {
      this.$emit('update:draft', Object.freeze({ ...this.work, ...patch }))
    },
    // The text that found a technology goes once it is picked, so that the next can be typed.
    pickTechs(techIds) {
      this.techSearch = null
      this.change({ techIds })
    },
    close() {
      this.refusal = null
      this.$emit('update:draft', null)
    },

    // Runs a write and gives its answer, or null once another campaign, branch or race is open.
    async answer(action) {
      const { repository, scope, scopeKey } = this

      this.busy = true
      this.message = ''

      try {
        const outcome = await action(repository, scope)

        return scopeKey === this.scopeKey ? outcome : null
      } finally {
        this.busy = false
        this.recordRevision += 1
      }
    },
    // The draft stays as it is unless the batch was saved.
    async save({ overwrite = false, asNew = false } = {}) {
      if (this.problem || this.busy || (this.gone && !asNew)) return
      const { work, objects, workEntry, shipNumber } = this
      const { name, techIds, sourceId, targetId, record } = work
      const entry = workEntry && { ...workEntry, revision: record.revision }
      const outcome = await this.answer((repository, scope) => saveBatch(repository, scope, objects, { entry, payload: { name, techIds, sourceId, targetId, ships: shipNumber }, overwrite }))

      if (!outcome) return
      if (outcome.ok) this.close()
      else this.refusal = outcome
    },
    async accept(entry) {
      const { objects } = this
      const payload = { name: entry.name, techIds: entry.techs.map(({ id }) => id), sourceId: entry.source.id, targetId: entry.target && entry.target.id, ships: entry.ships }

      this.report(await this.answer((repository, scope) => saveBatch(repository, scope, objects, { entry, payload, accept: true })))
    },
    async move(entry) {
      this.report(await this.answer((repository, scope) => moveBatch(repository, scope, entry)))
    },
    async remove(entry) {
      this.report(await this.answer((repository, scope) => deleteBatch(repository, scope, entry)))
      this.deleting = null
    },
    report(outcome) {
      if (outcome && !outcome.ok) this.message = outcome.message
    },

    // ---- Words ---------------------------------------------------------------------------------------------------------

    partText({ name, obsolete }) {
      return obsolete ? `${name} (obsolete)` : name
    },
    toggleReasons(uuid) {
      this.allReasons = this.allReasons.includes(uuid) ? this.allReasons.filter((open) => open !== uuid) : [...this.allReasons, uuid]
    },
    classText({ id, name, link }) {
      return (link === 'linked' && this.classNames.get(id)) || name
    },
    shipsText(ships) {
      return `${this.count(ships)} ${ships === 1 ? 'ship' : 'ships'}`
    },
    fleetText({ ships, states }) {
      const planned = `${this.shipsText(ships)} planned`

      if (!states) return planned
      const { now, short } = states.fleet

      return now === null ? `${planned}, number now not known` : short ? `${planned}, only ${this.count(now)} exist now` : `${planned} of ${this.count(now)}`
    },
    dateAt(seconds) {
      return gameTime(this.StartYear, seconds).format('YYYY-MM-DD')
    },
    timeAt(seconds) {
      return gameTime(this.StartYear, seconds).format('YYYY-MM-DD HH:mm')
    },
    dateIn(result) {
      const days = valueOrNull(result)

      return days === null ? '' : this.dateAt(this.GameTime + days * SECONDS_PER_DAY)
    },
    listText(names) {
      return names.length > LISTED ? `${names.slice(0, LISTED).join(', ')} and ${this.count(names.length - LISTED)} more` : names.join(', ')
    },
    statusText({ status, paused }) {
      return status === 'unresolved' ? 'Not known' : status === 'prototype' ? 'Prototype, not researched' : paused ? 'Project paused' : STATUS_LABELS[status]
    },
    componentText({ component }, { target }) {
      if (!component) return 'Not known'

      return { fitted: 'On the target class', designed: target ? 'Designed, not on the target class' : 'Designed', development: 'In development or a prototype', pending: 'None designed: review pending', unneeded: 'None use it', unknown: 'The save does not say' }[component.state]
    },
    issueText({ type, name, status, now }) {
      if (status === 'missing') return `${name} is not ${type === 'class' ? 'a class of the race' : 'a technology of the race'} in this save.`

      return type === 'class' ? `The class saved as ${name} is called ${now} in this save.` : now === name ? `${name} has other figures in this save.` : `The technology saved as ${name} is ${now} in this save.`
    },
    pairOf({ source, target, states }) {
      return target && states && !['unset', 'unresolved'].includes(states.refit.state) ? { from: source.id, to: target.id } : null
    },
    costText({ ships, states: { refit } }) {
      const cost = valueOrNull(refit.cost)

      return !cost ? '' : `${this.count(cost, 1)} BP a ship${ships > 1 ? `, ${this.count(cost * ships, 0)} BP for ${this.shipsText(ships)}` : ''}`
    },
    refitLines({ states: { refit } }) {
      if (refit.state === 'unset') return ['No target class is chosen yet.']
      if (refit.state === 'unresolved') return ['The two classes are not both known in this save.']
      if (refit.state === 'unknown') return refit.missing.map((gap) => `Not known: ${gap}`)

      return refit.reasons
    },
    // The lines on the yard, each { text, yards (how many it stands for) }.
    yardLines({ states: { yard } }) {
      if (yard.state === 'blocked') {
        const seen = new Set()
        const lines = new Map()

        // The first reason of each yard. Yards that share a name and a reason share a line.
        yard.reasons.filter(({ yard: { id } }) => !seen.has(id) && seen.add(id)).forEach(({ yard: { name }, text }) => {
          const key = JSON.stringify([name, text])

          lines.set(key, { name, text, yards: (lines.has(key) ? lines.get(key).yards : 0) + 1 })
        })

        return [...lines.values()].map(({ name, text, yards }) => ({ text: `${name}${yards > 1 ? `, ${this.count(yards)} shipyards` : ''}: ${text}`, yards }))
      }

      return this.yardTexts(yard).map((text) => ({ text, yards: 1 }))
    },
    moreYards(lines) {
      const yards = lines.reduce((sum, line) => sum + line.yards, 0)

      return `${this.count(yards)} more ${yards === 1 ? 'shipyard' : 'shipyards'}`
    },
    yardTexts(yard) {
      if (yard.state === 'unset' || yard.state === 'unresolved') return this.refitLines({ states: { refit: yard } })
      if (yard.state === 'none') return ['The race has no shipyard.']
      if (yard.state === 'undated') return yard.busy ? [`${yard.yard.name} is busy with an activity whose rules are not known, so no day can be given.`] : yard.missing.map((gap) => `Not known at ${yard.yard.name}: ${gap}`)

      return [`${yard.yard.name} can start ${yard.state === 'now' ? 'now' : `on ${this.dateIn(yard.start)}`}, ${yard.step === 'assign' && yard.alternative === 'retool' ? 'once the class is assigned to it' : YARD_WORK[yard.alternative]}${yard.waits ? ', once its running upgrade has made room for the ships' : ''}${yard.step && yard.state === 'dated' ? `, ${FROM_TODAY}` : ''}.`]
    },
    // One line for the Yard cell.
    yardNote({ yard, start, state, step, waits, reasons }) {
      if (state === 'blocked') {
        const texts = [...new Set(reasons.map(({ text }) => text))]
        const refusing = new Set(reasons.map(({ yard: { id } }) => id)).size

        return texts.length === 1 && texts[0].length <= SHORT_REASON ? texts[0] : refusing === 1 ? 'The only shipyard does not fit' : `${this.count(refusing)} shipyards, none fits`
      }
      if (!yard) return ''

      return `${yard.name}${start && step ? (state === 'dated' ? `, ${FROM_TODAY}` : ', once the class is assigned') : waits ? ', after its running upgrade' : ''}`
    },
    techSummary({ open, done, total }) {
      const running = open.filter(({ status, paused }) => status === 'active' && !paused).length
      const paused = open.filter((item) => item.paused).length
      const queued = open.filter(({ status }) => status === 'queued').length

      return [`${this.count(done)} of ${this.count(total)} researched`, running ? `${this.count(running)} in progress` : '', paused ? `${this.count(paused)} paused` : '', queued ? `${this.count(queued)} queued` : ''].filter(Boolean).join(', ')
    },
    // The label, icon and one line of note of each state of a row.
    viewOf(row) {
      const { technology, components, refit, yard } = row.states
      const [first] = components.open
      const cost = valueOrNull(refit.cost)
      const notes = {
        technology: this.techSummary(technology),
        components: components.state === 'unneeded' || !first ? '' : `${first.name}${components.open.length > 1 ? ` and ${this.count(components.open.length - 1)} more` : ''}`,
        refit: refit.state === 'legal' ? `${this.count(cost, 1)} BP a ship` : refit.state === 'unknown' || !refit.reasons.length ? '' : refit.reasons[0].length <= SHORT_REASON ? refit.reasons[0] : 'Refused at every shipyard',
        yard: this.yardNote(yard),
      }

      return Object.fromEntries(PARTS.map((part) => [part, { ...VIEWS[part][row.states[part].state], note: notes[part], ...(part === 'components' && components.state === 'designed' && !row.target ? { label: 'Designed' } : {}), ...(part === 'refit' && refit.cost ? { result: refit.cost } : {}), ...(part === 'yard' && yard.state === 'dated' ? { label: this.dateIn(yard.start) } : {}), ...(part === 'yard' && yard.start ? { result: yard.start } : {}) }]))
    },
    // What the batch waits for next, as { title, note }.
    nextText(row) {
      const { next: { kind, item, more }, refit, yard } = row.states
      const others = (what) => (more ? `${this.count(more)} more ${more === 1 ? what[0] : what[1]} to go` : '')
      const target = row.target && this.classText(row.target)

      if (kind === 'review') return { title: 'Review the batch', note: this.issueText(row.issues[0]) }
      if (kind === 'technology') return { title: item.name, note: [item.status === 'locked' ? `Locked, needs ${item.missing[0]} first` : item.status === 'available' ? 'Research not started' : this.statusText(item), others(['technology', 'technologies'])].filter(Boolean).join(' · ') }
      if (kind === 'component') return { title: `${item.component.state === 'pending' ? 'A component with' : 'Development with'} ${item.name}`, note: [item.component.state === 'pending' ? 'None is designed' : this.listText(item.component.parts.map(({ name }) => name)), others(['technology', 'technologies'])].filter(Boolean).join(' · ') }
      if (kind === 'target') return { title: 'A target class', note: 'Choose the class to refit to' }
      if (kind === 'fit') return { title: `A component on ${target}`, note: [`${item.name} is not fitted`, others(['technology', 'technologies'])].filter(Boolean).join(' · ') }
      if (kind === 'refit') return { title: 'A refit the game allows', note: refit.reasons[0] || (refit.missing[0] ? `Not known: ${refit.missing[0]}` : '') }
      if (kind === 'ships') return { title: `Ships of ${this.classText(row.source)}`, note: 'None exists now' }
      if (kind === 'check') return { title: `Check ${item.name}`, note: 'The save does not say which components use it' }
      if (kind === 'yard' && yard.step) return { title: STEP_TITLES[yard.step](yard.yard.name), note: yard.state === 'dated' ? `The first slipway is ready on ${this.dateIn(yard.start)}, ${FROM_TODAY}` : 'Free and immediate' }
      if (kind === 'yard') return yard.state === 'dated' ? { title: `A slipway on ${this.dateIn(yard.start)}`, note: this.yardNote(yard) } : { title: 'A shipyard', note: this.yardLines(row).length ? this.yardLines(row)[0].text : '' }

      return { title: 'The refit order', note: `${yard.yard.name} has a free slipway` }
    },
  },
  asyncComputed: {
    batchData: {
      get: tracked('batchData', async function () {
        if (!this.database || !this.GameID || !this.RaceID) return null

        return await loadBatchData(this.database, { GameID: this.GameID, RaceID: this.RaceID })
      }),
      default: null,
    },
    records: {
      async get() {
        try {
          const records = await import('../../utilities/scenario-records')

          registerReleaseBatches(records.registerAdapter)
          registerResearchGoals(records.registerAdapter)

          return Object.freeze({ repository: records.openScenarioRecords(), error: null })
        } catch (error) {
          return Object.freeze({ repository: null, error: error.message })
        }
      },
      default: null,
    },
  },
}
</script>

<style lang="scss">
.batch-techs-menu {
  margin-top: -10px;
}

.release-batches {
  .batch-editor {
    border-bottom: 1px solid var(--ae-border);
  }

  .batch-name {
    min-width: 180px;
  }

  .batch-next {
    min-width: 200px;
  }

  .batch-detail {
    padding: 12px 16px !important;
  }

  // Every opened batch has its columns at the same places.
  .batch-techs table {
    table-layout: fixed;

    th:nth-child(1) {
      width: 36%;
    }

    th:nth-child(2) {
      width: 28%;
    }
  }

  .batch-editor .v-select input {
    text-overflow: ellipsis;
  }

  .batch-name,
  .batch-next,
  .batch-detail {
    overflow-wrap: anywhere;
  }
}
</style>
