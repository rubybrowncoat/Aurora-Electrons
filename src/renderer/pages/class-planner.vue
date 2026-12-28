<template>
  <div>
    <v-container fluid class="class-planner-page">
      <load-state :failed="failedInputsText" :error="loadErrors[failedInputs[0]]" :loading="!ready" @retry="retryFailedInputs" />

      <template v-if="ready && work && fit">
        <div data-guide-host="toolbar" class="class-planner-page__head">
          <div v-guide-anchor="'class-planner.toolbar.plan'" class="class-planner-page__bar">
            <v-autocomplete :value="pending && pending.kind === 'class' ? pending.id : work.baseId" :items="pickItems" label="Ship class" aria-label="Ship class" placeholder="Blank hull" persistent-placeholder prepend-inner-icon="mdi-ferry" clearable dense outlined hide-details class="class-planner-page__class" data-planner="class" @change="(id) => request({ kind: 'class', id: id || null })" />
            <v-autocomplete :value="picked || (entry && entry.uuid)" :items="planItems" label="Saved plan" aria-label="Saved plan" placeholder="None" no-data-text="No plan saved for the race yet." dense outlined hide-details class="class-planner-page__saved" data-planner="saved" @change="pickPlan" />
            <v-text-field :value="work.name" label="Plan name" aria-label="Plan name" :maxlength="nameLength" dense outlined hide-details class="class-planner-page__name" data-planner="name" @input="(name) => edit({ name: name || '' })" />
            <v-btn color="primary" depressed :disabled="Boolean(saveProblem) || (Boolean(entry) && !dirty)" data-planner-action="save" @click="save()"><v-icon small left>mdi-content-save-outline</v-icon>Save</v-btn>
            <v-btn v-if="entry" outlined :disabled="Boolean(saveProblem)" data-planner-action="save-new" @click="save({ asNew: true })">Save as new</v-btn>
            <v-btn v-if="entry" text data-planner-action="delete" @click="remove"><v-icon small left>mdi-delete-outline</v-icon>Delete</v-btn>
            <span class="body-2 text--secondary" role="status" data-planner="state">{{ stateText }}</span>
          </div>

          <section-guide topic="class-planner.toolbar" />

          <v-alert v-if="pending" type="warning" outlined dense class="mb-0" data-planner="pending">
            The plan has unsaved changes. Discard them to open {{ pendingName }}?
            <v-btn small text class="ml-2" data-planner-action="discard" @click="discard">Discard</v-btn>
            <v-btn small text data-planner-action="keep" @click="pending = null">Keep editing</v-btn>
          </v-alert>
          <v-alert v-if="conflict" type="warning" outlined dense class="mb-0" data-planner="conflict">
            The saved plan changed since it was opened. Nothing was written.
            <v-btn small text class="ml-2" data-planner-action="overwrite" @click="save({ overwrite: true })">Save over the other change</v-btn>
            <v-btn small text data-planner-action="reopen" @click="reopen">Open the other version</v-btn>
          </v-alert>
          <v-alert v-if="aheadEntry" type="info" outlined dense class="mb-0" data-planner="ahead">
            {{ aheadEntry.name }} was saved at a later game time than this save.
            <v-btn small text class="ml-2" data-planner-action="move" @click="move">Use on this save</v-btn>
            <v-btn small text @click="ahead = null">Leave it</v-btn>
          </v-alert>
          <v-alert v-if="notice" type="info" outlined dense class="mb-0" data-planner="notice">{{ notice }}</v-alert>
          <v-alert v-if="entry && entry.issues.length" type="warning" outlined dense class="mb-0" data-planner="issues">
            <div v-for="issue in entry.issues" :key="`${issue.type}-${issue.id}`">{{ issue.text }}</div>
            <v-btn v-if="entry.issues.every((issue) => issue.status === 'changed')" small text class="mt-1" data-planner-action="accept" @click="save({ carry: [] })">Keep the plan with the parts of this save</v-btn>
          </v-alert>

          <plan-alternatives :key="opening" v-guide-anchor="'class-planner.toolbar.alternatives'" :fits="fits" :selected="fit.key" @select="(selected) => edit({ selected })" @copy="copyFit" @remove="removeFit" @rename="renameFit" />
        </div>

        <stat-tiles :tiles="tiles" fit compact class="class-planner-page__tiles mt-1" />

        <v-alert v-if="fit.evaluation.status !== 'resolved'" type="error" outlined dense class="mt-3" data-planner="unresolved">The figures of {{ fit.name }} cannot be worked out. Missing: {{ fit.evaluation.missing.join('; ') }}.</v-alert>
        <v-alert v-if="fit.evaluation.warnings.length" type="warning" outlined dense class="mt-3" data-planner="warnings">
          <div v-for="warning in fit.evaluation.warnings" :key="warning.key + warning.text" :data-warning="warning.key">{{ warning.text }}</div>
        </v-alert>

        <v-row :key="opening" class="class-planner-page__sections my-0">
          <v-col cols="12" xl="7"><plan-fittings :fit="fit" :baseline="other" :context="planContext" :filter="partFilter" :marks="marks" @change="changePlan" @filter="(text) => (partFilter = text)" /></v-col>
          <v-col cols="12" xl="5"><plan-figures :fit="fit" :baseline="first" :context="planContext" :fits="fits" :stored="storedOfBase" :scenario="exportScenario" /></v-col>
          <v-col cols="12" xl="6"><plan-armour :fit="fit" :baseline="other" :context="planContext" @change="changePlan" /></v-col>
          <v-col cols="12" xl="6"><plan-maintenance :fit="fit" :baseline="other" :context="planContext" :years="target.years" :parts="target.parts" @target="(given) => (target = { ...target, ...given })" @change="changePlan" /></v-col>
          <v-col cols="12" xl="6"><plan-crew :fit="fit" :baseline="other" :context="planContext" @change="changePlan" /></v-col>
          <v-col cols="12" xl="6"><plan-power :fit="fit" :baseline="other" :context="planContext" @change="changePlan" /></v-col>
          <v-col cols="12"><plan-sweeps :fit="fit" :context="planContext" :brief="briefDraft" @change="changePlan" /></v-col>
          <v-col cols="12"><plan-jump :fit="fit" :baseline="other" :context="planContext" :largest="largest" :tender-stays="tenderStays" :class-items="tenderItems" @tender="setTender" @change="changePlan" /></v-col>
          <v-col cols="12" xl="6"><plan-signatures :fit="fit" :baseline="other" :context="planContext" @change="changePlan" /></v-col>
          <v-col cols="12" xl="6"><plan-class-type :fit="fit" :baseline="first" :context="planContext" /></v-col>
          <v-col cols="12"><plan-minerals :fit="fit" :baseline="first" :context="planContext" :fits="fits" /></v-col>
        </v-row>

        <v-card is="page-section" section="class-planner.mission-brief" class="panel" data-summary="Judge the saved class and its alternatives against what the ship is for." elevation="1" data-brief="panel">
          <div class="panel-head">
            <span>Mission brief<mission-brief-chips :dirty="briefDirty" :preset="briefDraft.preset" /></span>
            <mission-brief-actions :presets="briefPresets" :selected="briefEntry !== null" v-on="briefListeners" />
          </div>
          <section-guide topic="class-planner.mission-brief" />
          <mission-brief-panel v-bind="briefPanel" :axis-labels="axisLabels" requirements-anchor="class-planner.mission-brief.requirements" preferences-anchor="class-planner.mission-brief.preferences" results-anchor="class-planner.mission-brief.results" v-on="briefListeners" />
        </v-card>

        <plan-ships :class-id="base && base.id" :label="baseLabel" :evaluation="basePlan && evaluationOf(basePlan)" />
      </template>
    </v-container>
  </div>
</template>

<script>
import { mapGetters } from 'vuex'

import SectionGuide from '../components/guide/SectionGuide.vue'
import LoadState from '../components/page/LoadState.vue'
import PageSection from '../components/page/PageSection.vue'
import StatTiles from '../components/page/StatTiles.vue'
import MissionBriefActions from '../components/planner/MissionBriefActions.vue'
import MissionBriefChips from '../components/planner/MissionBriefChips.vue'
import MissionBriefPanel from '../components/planner/MissionBriefPanel.vue'
import PlanAlternatives from '../components/planner/class/PlanAlternatives.vue'
import PlanArmour from '../components/planner/class/PlanArmour.vue'
import PlanClassType from '../components/planner/class/PlanClassType.vue'
import PlanCrew from '../components/planner/class/PlanCrew.vue'
import PlanFigures from '../components/planner/class/PlanFigures.vue'
import PlanFittings from '../components/planner/class/PlanFittings.vue'
import PlanJump from '../components/planner/class/PlanJump.vue'
import PlanMaintenance from '../components/planner/class/PlanMaintenance.vue'
import PlanMinerals from '../components/planner/class/PlanMinerals.vue'
import PlanPower from '../components/planner/class/PlanPower.vue'
import PlanShips from '../components/planner/class/PlanShips.vue'
import PlanSignatures from '../components/planner/class/PlanSignatures.vue'
import PlanSweeps from '../components/planner/class/PlanSweeps.vue'
import planFormat from '../components/planner/class/plan-format'
import deepLink from '../mixins/deep-link'
import guideTopics from '../mixins/guide-topics'
import loadState from '../mixins/load-state'
import missionBrief, { briefSelectedField, briefSizeUnitField } from '../mixins/mission-brief'
import persistedView from '../mixins/persisted-view'
import classLabels from '../mixins/ship-class-label'
import { blankPlan, briefAlternative, evaluatePlan, loadPlanContext, planOf } from '../utilities/class-plan'
import { FIGURES, TYPE_WORDS, changeOf, freeName, loadStoredFigures, planText, shownFigure } from '../utilities/class-plan-view'
import { MAX_PLANS, PLAN_NAME_LENGTH, classPlanProblems, deleteClassPlans, moveClassPlans, readClassPlans, registerClassPlans, saveClassPlans } from '../utilities/class-plans'
import { cutText, linkTo, queryId } from '../utilities/deep-links'
import { TONS_PER_HS } from '../utilities/design-rules'
import { CLASS_PLANNER_TOPICS } from '../utilities/guide/class-planner'
import { tracked } from '../utilities/load-tracking'
import { beginRead, isCurrentRead } from '../utilities/planner-links'
import { NO_SHIPPING_LINE_DESIGNS, loadShippingLineDesigns, withoutShippingLines } from '../utilities/shipping-lines'
import { scopeOf } from '../utilities/tech-scenarios'

const INPUT_LABELS = {
  loaded: 'the ship classes, components and technology of the race',
  stored: 'the stored figures of the ship classes',
  shippingLines: 'the classes of shipping lines',
}

const SAVED = 'saved'
const NO_FIGURES = Object.freeze({})
const payloadOf = ({ name, baseId, items }) => ({ name: name.trim(), baseId, alternatives: items.map(({ plan }) => plan) })
const textOf = ({ name, items }) => JSON.stringify([name.trim(), items.map(({ plan }) => planText(plan))])
const isText = (value) => typeof value === 'string'

// The work on the page as the settings keep it between visits: `{ campaign, branch, game, race, baseId, name, items: [{ key, plan }], selected, record: { uuid, revision, links } or null, opened }`. `opened` is the text of the plans as they were opened or last saved, which tells unsaved changes. Anything else that is stored is dropped.
const readWork = (value) => {
  const whole = value && typeof value === 'object' && Array.isArray(value.items) && value.items.every((item) => item && isText(item.key)) && isText(value.name) && isText(value.selected) && isText(value.opened) && (value.record === null || (value.record && isText(value.record.uuid) && Array.isArray(value.record.links)))

  return whole && !classPlanProblems({ ...payloadOf(value), name: value.name.trim() || 'x' }).length ? Object.freeze(value) : undefined
}

const target = (value) => (value && value.years > 0 && value.years <= 100 && Number.isInteger(value.parts) && value.parts >= 1 && value.parts <= 200 ? { years: value.years, parts: value.parts } : undefined)

const KEPT_EVALUATIONS = 40
// The brief's cost is that of the whole class here.
const AXIS_LABELS = Object.freeze({ costBP: 'BP of the class' })

export default {
  name: 'ClassPlannerPage',
  components: { LoadState, MissionBriefActions, MissionBriefChips, MissionBriefPanel, PageSection, PlanAlternatives, PlanArmour, PlanClassType, PlanCrew, PlanFigures, PlanFittings, PlanJump, PlanMaintenance, PlanMinerals, PlanPower, PlanShips, PlanSignatures, PlanSweeps, SectionGuide, StatTiles },
  mixins: [
    planFormat,
    classLabels,
    deepLink,
    guideTopics,
    loadState(INPUT_LABELS),
    persistedView({
      draft: { key: 'classPlannerWork', default: null, scope: 'race', normalise: readWork },
      target: { key: 'classPlannerTarget', default: { years: 4, parts: 40 }, normalise: target },
      partFilter: { key: 'classPlannerFilter', default: '', scope: 'race', valid: isText },
      largestId: { key: 'classPlannerLargest', default: null, scope: 'race', valid: (value) => value === null || Number.isInteger(value) },
      tenderStays: { key: 'classPlannerTenderStays', default: false, valid: (value) => typeof value === 'boolean' },
      briefSelected: briefSelectedField('classPlannerBrief'),
      briefSizeUnit: briefSizeUnitField('classPlannerBriefSizeUnit'),
    }),
    missionBrief,
  ],
  data() {
    return {
      guideTopics: CLASS_PLANNER_TOPICS,
      nameLength: PLAN_NAME_LENGTH,
      // The class a link names, until it is opened.
      linked: null,
      // What waits for the answer to discarding the unsaved changes.
      pending: null,
      conflict: false,
      ahead: null,
      message: '',
      recordRevision: 0,
      // Raised whenever another class or plan is opened, so that no text, row or search of the one before stays in a section.
      opening: 0,
      // The saved plan just picked, for one draw: one that could not be opened then leaves the picker.
      picked: null,
      axisLabels: AXIS_LABELS,
    }
  },
  computed: {
    ...mapGetters(['database', 'GameID', 'RaceID', 'GameTime', 'campaignId']),

    // The context of the race and save now open, null while the last one read belongs to another.
    planContext() {
      return this.loaded && isCurrentRead(this, this.loaded.stamp) ? this.loaded.context : null
    },

    // The campaign or branch of the save is not known yet, so the work remembered may be another one's.
    settling() {
      return !this.scope && !this.$store.state.history.failures.some(({ GameID }) => GameID === null || GameID === this.GameID)
    },

    ready() {
      return this.inputsLoaded && Boolean(this.planContext) && !this.settling
    },

    scope() {
      return scopeOf({ campaign: this.$store.getters['history/campaign'], RaceID: this.RaceID, gameTime: this.GameTime })
    },

    // Apart from the scope, which every game autosave makes new.
    branch() {
      return this.scope && this.scope.branchId
    },

    owner() {
      return { campaign: this.campaignId, branch: this.branch, game: this.GameID, race: this.RaceID }
    },

    work() {
      const { draft, owner } = this

      return draft && draft.campaign === owner.campaign && draft.branch === owner.branch && draft.game === owner.game && draft.race === owner.race ? draft : null
    },

    needsWork() {
      return this.ready && !this.work
    },

    base() {
      return this.work && this.planContext ? this.planContext.classById.get(this.work.baseId) || null : null
    },

    baseLabel() {
      return this.base ? this.shipClassLabel(this.base.name, this.base.id) : ''
    },

    basePlan() {
      return this.base ? Object.freeze(planOf(this.base)) : null
    },

    // The saved class first, then the alternatives, each worked out once (`evaluationOf`).
    fits() {
      if (!this.work || !this.planContext) return []
      const fits = this.work.items.map(({ key, plan }) => Object.freeze({ key, name: plan.name, saved: false, plan, evaluation: this.evaluationOf(plan) }))

      return this.basePlan ? [Object.freeze({ key: SAVED, name: this.baseLabel, saved: true, plan: this.basePlan, evaluation: this.evaluationOf(this.basePlan) }), ...fits] : fits
    },

    // The fit the sections show, and the one its changes are shown against: the saved class, or the first alternative of a blank hull.
    fit() {
      return this.fits.find(({ key }) => key === this.work.selected) || this.fits.find(({ saved }) => !saved) || null
    },

    first() {
      return this.fits[0] || null
    },

    other() {
      return this.first && this.first !== this.fit ? this.first : null
    },

    classItems() {
      const items = this.planContext.classes.map(({ id, name }) => {
        const text = this.shipClassLabel(name, id)

        return { value: id, text: this.stored[id] && this.stored[id].obsolete ? `${text} (obsolete)` : text }
      })

      return withoutShippingLines(items, this.shippingLines.classIds, { idOf: ({ value }) => value, held: [this.work.baseId] })
    },

    // The picker holds a base class that is not in this save too, so that it never reads as a blank hull.
    pickItems() {
      const { baseId } = this.work

      return baseId === null || this.base ? this.classItems : [{ value: baseId, text: `${this.lostName} (not in this save)` }, ...this.classItems]
    },

    lostName() {
      const issue = this.entry && this.entry.issues.find(({ type }) => type === 'class')

      return issue ? issue.name : `Class ${this.work.baseId}`
    },

    marks() {
      return !this.entry || this.fit.saved ? {} : Object.fromEntries(this.entry.issues.filter(({ type }) => type === 'component').map(({ id, name, status, text }) => [id, { name, text: status === 'changed' ? text : '' }]))
    },

    tenderItems() {
      return this.classItems.map(({ value, text }) => ({ value, text: `${text} · ${this.count(this.planContext.classById.get(value).sizeHS * TONS_PER_HS)} t` }))
    },

    largest() {
      return this.planContext.classById.get(this.largestId) || null
    },

    storedOfBase() {
      return this.base ? this.stored[this.base.id] || null : null
    },

    exportScenario() {
      return { GameID: this.GameID, RaceID: this.RaceID, gameTime: this.GameTime, baseId: this.work.baseId }
    },

    tiles() {
      const { evaluation } = this.fit
      const from = this.other && this.other.evaluation
      const against = this.other && this.other.saved ? 'saved' : 'first'
      const tile = (hook, column, extra = '') => {
        const value = shownFigure(evaluation, column)
        const change = from ? changeOf(value, shownFigure(from, column), column.digits) : null
        const note = change === null ? extra : `${this.signed(change, column.digits)} vs ${against}`

        return { hook, label: column.unit ? `${column.short} (${column.unit})` : column.short, value: this.padded(value, column.digits), note, result: evaluation.figures[column.key] }
      }
      const { classification } = evaluation
      const hull = shownFigure(evaluation, FIGURES.sizeHS)

      return [
        tile('size', FIGURES.tons, hull === null ? '' : `${this.count(hull, 2)} HS`),
        tile('cost', FIGURES.costBP),
        tile('speed', FIGURES.speedKmS),
        tile('range', FIGURES.rangeKm),
        classification && classification.commercial ? { hook: 'life', label: FIGURES.maintenanceLife.short, value: 'No failures', note: 'Commercial class' } : tile('life', FIGURES.maintenanceLife),
        tile('crew', FIGURES.crew),
        { hook: 'type', label: 'Type', value: TYPE_WORDS[classification ? classification.status : 'unavailable'], note: classification ? classification.reasons.map(({ label }) => label).join(', ') : '', result: classification ? classification.result : null },
      ]
    },

    briefReady() {
      return this.ready
    },

    briefAlternatives() {
      return this.fits.map(({ key, name, saved, evaluation }) => ({ ...briefAlternative(key, name, evaluation), pinned: saved }))
    },

    plans() {
      return { ...readClassPlans(this.records ? this.records.repository : null, this.scope, this.planContext), revision: this.recordRevision }
    },

    planItems() {
      return this.plans.entries.map(({ uuid, name, ahead, payload }) => {
        const base = payload.baseId === null ? null : this.planContext.classById.get(payload.baseId)

        return { value: uuid, text: `${name} · ${payload.baseId === null ? 'blank hull' : base ? base.name : 'class not in this save'}${ahead ? ' (later save)' : ''}` }
      })
    },

    // The saved plan the work was opened from, at the revision it was opened at, null for new work or a plan that has been deleted.
    entry() {
      const listed = this.work.record && this.plans.entries.find(({ uuid }) => uuid === this.work.record.uuid)

      return listed ? { ...listed, revision: this.work.record.revision } : null
    },

    aheadEntry() {
      return this.plans.entries.find(({ uuid }) => uuid === this.ahead) || null
    },

    dirty() {
      return Boolean(this.work) && textOf(this.work) !== this.work.opened
    },

    // Why the plan cannot be kept now, empty when it can.
    saveProblem() {
      if (!this.records) return 'The local records are being opened.'
      if (!this.records.repository) return 'Cannot be saved: no local records.'
      if (!this.scope) return 'Cannot be saved: the campaign is not known.'
      if (this.plans.error) return 'Cannot be saved: the saved plans cannot be read.'

      return this.work.name.trim() === '' ? 'Enter a plan name to save.' : ''
    },

    stateText() {
      return this.saveProblem ? this.saveProblem : this.dirty ? 'Unsaved changes' : this.entry ? 'Saved' : ''
    },

    notice() {
      // The issues of a saved plan name the class themselves.
      const lost = this.work.baseId !== null && !this.base && !this.entry ? 'The ship class of the plan is not in this save.' : ''
      const failed = this.records && this.records.error ? `The local records are not available (${this.records.error}), so a plan cannot be saved.` : ''

      return [this.message, lost, failed, this.plans.error ? `The saved plans cannot be read (${this.plans.error}).` : '', ...new Set(this.plans.notes)].filter(Boolean).join(' ')
    },

    pendingName() {
      if (this.pending.kind === 'plan') return (this.plans.entries.find(({ uuid }) => uuid === this.pending.uuid) || { name: 'the saved plan' }).name
      const shipClass = this.planContext.classById.get(this.pending.id)

      return shipClass ? this.shipClassLabel(shipClass.name, shipClass.id) : 'a blank hull'
    },

    linkQuery() {
      return this.ready && this.work && !this.linked ? linkTo.classPlanner({ class: this.work.baseId }).query : null
    },

    linkLabel() {
      return this.baseLabel
    },

  },
  watch: {
    needsWork: {
      immediate: true,
      handler(needed) {
        if (needed) this.enter({ kind: 'class', id: null })
      },
    },
    owner() {
      this.settleQuestions()
    },
    database() {
      this.settleQuestions()
    },
    ready() {
      this.openLinked()
    },
  },
  methods: {
    applyLink(query) {
      if (!query.class) return
      this.linked = { id: queryId(query.class), text: String(query.class) }
      this.openLinked()
    },

    // Opens the class a link names once the race's classes are read. Work on that class stays as it is.
    openLinked() {
      if (!this.linked || !this.ready || !this.work) return
      const { id, text } = this.linked

      this.linked = null
      if (!id || !this.planContext.classById.has(id)) this.message = `The link names the ship class ${cutText(text)}, which is not a class of the race in this save.`
      else if (this.work.baseId !== id) this.request({ kind: 'class', id })
    },

    // The evaluation of a plan, kept by everything of the plan but its name, so a new name or a step back works nothing out.
    evaluationOf(plan) {
      if (!this.$_kept || this.$_kept.context !== this.planContext) this.$_kept = { context: this.planContext, plans: new Map() }
      const { plans } = this.$_kept
      const key = JSON.stringify({ ...plan, name: undefined })
      const evaluation = plans.get(key) || evaluatePlan(plan, this.planContext)

      // Read last, dropped last: the fits on show are never the oldest.
      plans.delete(key)
      plans.set(key, evaluation)
      if (plans.size > KEPT_EVALUATIONS) plans.delete(plans.keys().next().value)

      return evaluation
    },

    settleQuestions() {
      this.pending = null
      this.conflict = false
      this.ahead = null
      this.message = ''
    },

    edit(patch) {
      this.draft = Object.freeze({ ...this.work, ...patch })
    },

    begin(given) {
      const work = { ...this.owner, record: null, ...given }

      this.settleQuestions()
      this.opening += 1
      this.draft = Object.freeze({ ...work, opened: textOf(work) })
    },

    pickPlan(uuid) {
      if (!uuid) return
      this.picked = uuid
      this.$nextTick(() => {
        this.picked = null
      })
      this.request({ kind: 'plan', uuid })
    },

    request(wanted) {
      if (this.dirty) this.pending = wanted
      else this.enter(wanted)
    },

    discard() {
      this.enter(this.pending)
    },

    enter(wanted) {
      if (wanted.kind === 'plan') {
        const entry = this.plans.entries.find(({ uuid }) => uuid === wanted.uuid)

        this.pending = null
        if (!entry) this.message = 'The saved plan is no longer available.'
        else if (entry.ahead) this.ahead = entry.uuid
        else this.begin({ baseId: entry.payload.baseId, name: entry.payload.name, items: entry.payload.alternatives.map((plan, index) => ({ key: `a${index + 1}`, plan })), selected: 'a1', record: { uuid: entry.uuid, revision: entry.revision, links: entry.links } })

        return
      }

      const shipClass = this.planContext.classById.get(wanted.id)
      const plan = shipClass ? { ...planOf(shipClass), name: 'Alternative 1' } : blankPlan(this.planContext)

      this.begin({ baseId: shipClass ? shipClass.id : null, name: shipClass ? shipClass.name : 'New class', items: [{ key: 'a1', plan }], selected: 'a1' })
    },

    // A section may give a plan worked out before the fit was renamed, so the name stays with the fit.
    changePlan(plan) {
      this.edit({ items: this.work.items.map((item) => (item.key === this.fit.key ? { key: item.key, plan: { ...plan, name: item.plan.name } } : item)) })
    },

    copyFit(key) {
      const { items } = this.work

      if (items.length >= MAX_PLANS) return
      const added = `a${Math.max(...items.map((item) => Number(item.key.slice(1)))) + 1}`

      this.edit({ items: [...items, { key: added, plan: { ...this.fits.find((fit) => fit.key === key).plan, name: freeName(items.map(({ plan }) => plan.name)) } }], selected: added })
    },

    removeFit(key) {
      const { items } = this.work

      if (items.length < 2) return
      const left = items.filter((item) => item.key !== key)

      this.edit({ items: left, selected: left[Math.max(0, items.findIndex((item) => item.key === key) - 1)].key })
    },

    renameFit({ key, name }) {
      this.edit({ items: this.work.items.map((item) => (item.key === key ? { key, plan: { ...item.plan, name } } : item)) })
    },

    setTender({ largestId = this.largestId, tenderStays = this.tenderStays }) {
      this.largestId = largestId
      this.tenderStays = tenderStays
    },

    // Runs a write of the records and takes its answer only while the page still holds the work it was made for.
    async answer(write) {
      const { owner, database, opening } = this
      const outcome = await write(this.records.repository, this.scope)

      // The list of saved plans changed whatever is open by now.
      this.recordRevision += 1

      return !this._isDestroyed && owner === this.owner && database === this.database && opening === this.opening ? outcome : null
    },

    async save({ asNew = false, overwrite = false, carry } = {}) {
      const { work } = this
      const entry = asNew ? null : this.entry
      const links = carry || (work.record ? work.record.links : [])
      const outcome = await this.answer((repository, scope) => saveClassPlans(repository, scope, this.planContext, { entry, payload: payloadOf(work), carry: links, overwrite }))

      if (!outcome) return
      this.conflict = !outcome.ok && outcome.code === 'revision-conflict'
      this.message = outcome.ok || this.conflict ? '' : outcome.message
      if (outcome.ok) {
        const { uuid, revision, links: kept } = outcome.record

        this.edit({ record: { uuid, revision, links: kept }, opened: textOf(work) })
      }
    },

    reopen() {
      this.recordRevision += 1
      this.enter({ kind: 'plan', uuid: this.work.record.uuid })
    },

    // The plan stays on the page as unsaved work.
    async remove() {
      const outcome = await this.answer((repository, scope) => deleteClassPlans(repository, scope, this.entry))

      if (!outcome) return
      this.message = outcome.ok ? 'The saved plan is deleted. Its alternatives stay on the page until another plan is opened.' : outcome.message
      if (outcome.ok) this.edit({ record: null, opened: '' })
    },

    async move() {
      const { uuid } = this.aheadEntry
      const outcome = await this.answer((repository, scope) => moveClassPlans(repository, scope, this.aheadEntry))

      if (!outcome) return
      this.ahead = null
      if (outcome.ok) this.request({ kind: 'plan', uuid })
      else this.message = outcome.message
    },
  },
  asyncComputed: {
    loaded: {
      get: tracked('loaded', async function () {
        if (!this.database || !this.GameID || !this.RaceID) return null
        const stamp = beginRead(this, 'loaded')

        return Object.freeze({ stamp, context: await loadPlanContext(this.database, { GameID: this.GameID, RaceID: this.RaceID }) })
      }),
      default: null,
    },
    stored: {
      get: tracked('stored', async function () {
        return this.database && this.GameID && this.RaceID ? await loadStoredFigures(this.database, { GameID: this.GameID, RaceID: this.RaceID }) : NO_FIGURES
      }),
      default: NO_FIGURES,
    },
    shippingLines: {
      get: tracked('shippingLines', async function () {
        return this.database && this.GameID && this.RaceID ? await loadShippingLineDesigns(this.database, { GameID: this.GameID, RaceID: this.RaceID }) : NO_SHIPPING_LINE_DESIGNS
      }),
      default: NO_SHIPPING_LINE_DESIGNS,
    },
    records: {
      async get() {
        try {
          const records = await import('../utilities/scenario-records')

          registerClassPlans(records.registerAdapter)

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
.class-planner-page {
  .class-planner-page__head {
    row-gap: 12px;
  }

  [data-guide-host="toolbar"]:has(> .section-guide) > .v-alert,
  [data-guide-host="toolbar"]:has(> .section-guide) > .plan-alternatives {
    flex: 1 1 100%;
  }

  .class-planner-page__bar {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 12px;

    > .v-btn {
      height: 40px !important;
    }
  }

  .class-planner-page__class {
    flex: 1 1 240px;
    max-width: 380px;
  }

  .class-planner-page__saved {
    flex: 1 1 200px;
    max-width: 320px;
  }

  .class-planner-page__name {
    flex: 1 1 160px;
    max-width: 280px;
  }

  // The margin of a section is the whole gap to the next one, inside the grid as after it.
  .class-planner-page__sections > [class*='col-'] {
    padding-top: 0;
    padding-bottom: 0;
  }

  // A selected row that starts with a row header, marked as styles/page-chrome.scss marks its cells.
  tr.is-selected-row > th:first-child {
    box-shadow: inset 3px 0 0 var(--ae-primary), inset 0 1px 0 var(--ae-primary), inset 0 -1px 0 var(--ae-primary);
  }

  // Seven tiles on one line from 1280 px.
  .class-planner-page__tiles.stat-tiles--fit {
    grid-template-columns: repeat(auto-fit, minmax(calc(140px * var(--ae-font-scale)), 1fr));
  }
}
</style>
