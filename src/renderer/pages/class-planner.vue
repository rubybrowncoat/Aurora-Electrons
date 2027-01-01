<template>
  <div>
    <v-container fluid class="class-planner-page">
      <load-state :failed="failedInputsText" :error="loadErrors[failedInputs[0]]" :loading="!ready && !matching" @retry="retryFailedInputs" />
      <campaign-wait v-if="matching" />

      <template v-if="ready && work && fit">
        <div data-guide-host="toolbar" class="class-planner-page__head">
          <div v-guide-anchor="'class-planner.toolbar.plan'" class="class-planner-page__bar">
            <v-autocomplete :value="pending && pending.kind === 'class' ? pending.id : work.baseId" :items="pickItems" label="Ship class" aria-label="Ship class" placeholder="Blank hull" persistent-placeholder prepend-inner-icon="mdi-ferry" clearable dense outlined hide-details class="class-planner-page__class" data-planner="class" @change="(id) => request({ kind: 'class', id: id || null })" />
            <v-autocomplete :value="picked || (entry && entry.uuid)" :items="planItems" label="Saved plan" aria-label="Saved plan" placeholder="None" no-data-text="No plan saved for the race yet." dense outlined hide-details class="class-planner-page__saved" data-planner="saved" @change="pickPlan" />
            <v-text-field :value="work.name" label="Plan name" aria-label="Plan name" :maxlength="nameLength" dense outlined hide-details class="class-planner-page__name" data-planner="name" @input="(name) => edit({ name: name || '' })" />
            <div class="class-planner-page__actions">
              <v-btn color="primary" depressed :disabled="Boolean(saveProblem) || (Boolean(entry) && (!dirty || entry.ahead))" data-planner-action="save" @click="save()"><v-icon small left>mdi-content-save-outline</v-icon>Save</v-btn>
              <v-btn v-if="entry" outlined :disabled="Boolean(saveProblem)" data-planner-action="save-new" @click="save({ asNew: true })">Save as new</v-btn>
              <v-btn v-if="entry" text data-planner-action="delete" @click="remove"><v-icon small left>mdi-delete-outline</v-icon>Delete</v-btn>
              <span class="body-2 text--secondary" role="status" data-planner="state">{{ stateText }}</span>
            </div>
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
            <v-btn v-if="ahead" small text @click="leaveAhead">Leave it</v-btn>
          </v-alert>
          <v-alert v-if="notice" type="info" outlined dense class="mb-0" data-planner="notice">{{ notice }}</v-alert>
          <v-alert v-if="entry && entry.issues.length" type="warning" outlined dense class="mb-0" data-planner="issues">
            <div v-for="issue in entry.issues" :key="`${issue.type}-${issue.id}`">{{ issue.text }}</div>
            <v-btn v-if="entry.issues.every((issue) => issue.status === 'changed')" small text class="mt-1" data-planner-action="accept" @click="save({ carry: [] })">Keep the plan with the parts of this save</v-btn>
          </v-alert>

          <plan-alternatives :key="opening" v-guide-anchor="'class-planner.toolbar.alternatives'" :fits="fits" :selected="fit.key" @select="(selected) => edit({ selected })" @copy="copyFit" @remove="removeFit" @rename="renameFit" />
          <plan-shipyards v-guide-anchor="'class-planner.toolbar.shipyards'" :name="fit.name" :base-id="base && base.id" :base-name="baseLabel" :saved="fit.saved" :kept="keptFit" :changed="changedElsewhere" :ahead="Boolean(entry && entry.ahead)" :deployment="deployment && deployment.to" @reopen="request({ kind: 'plan', uuid: entry.uuid })" @move="move" />
        </div>

        <stat-tiles :tiles="tiles" fit compact class="class-planner-page__tiles mt-1" />

        <v-alert v-if="fit.evaluation.status !== 'resolved'" type="error" outlined dense class="mt-3" data-planner="unresolved">The figures of {{ fit.name }} cannot be worked out. Missing: {{ fit.evaluation.missing.join('; ') }}.</v-alert>
        <v-alert v-if="fit.evaluation.warnings.length" type="warning" outlined dense class="mt-3" data-planner="warnings">
          <div v-for="warning in fit.evaluation.warnings" :key="warning.key + warning.text" :data-warning="warning.key">{{ warning.text }}</div>
        </v-alert>
        <v-alert v-if="fit.evaluation.unchecked.length" type="info" outlined dense class="mt-2" data-planner="unchecked">
          <div v-for="item in fit.evaluation.unchecked" :key="item.key + item.text" :data-unchecked="item.key">{{ item.text }}</div>
        </v-alert>

        <v-row :key="opening" class="class-planner-page__sections my-0">
          <v-col cols="12" xl="7"><plan-fittings :fit="fit" :baseline="other" :context="planContext" :filter="partFilter" :marks="marks" @change="changePlan" @filter="(text) => (partFilter = text)" /></v-col>
          <v-col cols="12" xl="5"><plan-figures :fit="fit" :baseline="first" :context="planContext" :fits="fits" :stored="storedOfBase" :scenario="exportScenario" /></v-col>
          <v-col cols="12" xl="6"><plan-armour :fit="fit" :baseline="other" :context="planContext" @change="changePlan" /></v-col>
          <v-col cols="12" xl="6"><plan-maintenance :fit="fit" :baseline="other" :context="planContext" @change="changePlan" /></v-col>
          <v-col cols="12" xl="6"><plan-crew :fit="fit" :baseline="other" :context="planContext" @change="changePlan" /></v-col>
          <v-col cols="12" xl="6"><plan-power :fit="fit" :baseline="other" :context="planContext" @change="changePlan" /></v-col>
          <v-col cols="12"><plan-packages :fit="fit" :baseline="other" :context="planContext" :years="target.years" :parts="target.parts" :brief="briefDraft" :deployment="deployment" :changed="changedElsewhere" :ahead="Boolean(entry && entry.ahead)" @target="(given) => (target = { ...target, ...given })" @reopen="request({ kind: 'plan', uuid: entry.uuid })" @move="move" @change="changePlan" /></v-col>
          <v-col cols="12"><plan-sweeps :fit="fit" :context="planContext" :brief="briefDraft" @change="changePlan" /></v-col>
          <v-col cols="12"><plan-jump :fit="fit" :baseline="other" :context="planContext" :largest="largest" :tender-stays="tenderStays" :class-items="tenderItems" @tender="setTender" @change="changePlan" /></v-col>
          <v-col cols="12"><plan-bays :fit="fit" :context="planContext" :craft="craft" :items="craftItems" @roster="(roster) => edit({ roster })" @change="changePlan" /></v-col>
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

        <plan-ships :class-id="base && base.id" :label="baseLabel" :evaluation="basePlan && evaluationOf(basePlan)" :exempt="Boolean(base) && base.skipped" />
      </template>
    </v-container>
  </div>
</template>

<script>
import { mapGetters } from 'vuex'

import SectionGuide from '../components/guide/SectionGuide.vue'
import CampaignWait from '../components/page/CampaignWait.vue'
import LoadState from '../components/page/LoadState.vue'
import PageSection from '../components/page/PageSection.vue'
import StatTiles from '../components/page/StatTiles.vue'
import MissionBriefActions from '../components/planner/MissionBriefActions.vue'
import MissionBriefChips from '../components/planner/MissionBriefChips.vue'
import MissionBriefPanel from '../components/planner/MissionBriefPanel.vue'
import PlanAlternatives from '../components/planner/class/PlanAlternatives.vue'
import PlanArmour from '../components/planner/class/PlanArmour.vue'
import PlanBays from '../components/planner/class/PlanBays.vue'
import PlanClassType from '../components/planner/class/PlanClassType.vue'
import PlanCrew from '../components/planner/class/PlanCrew.vue'
import PlanFigures from '../components/planner/class/PlanFigures.vue'
import PlanFittings from '../components/planner/class/PlanFittings.vue'
import PlanJump from '../components/planner/class/PlanJump.vue'
import PlanMaintenance from '../components/planner/class/PlanMaintenance.vue'
import PlanMinerals from '../components/planner/class/PlanMinerals.vue'
import PlanPackages from '../components/planner/class/PlanPackages.vue'
import PlanPower from '../components/planner/class/PlanPower.vue'
import PlanShips from '../components/planner/class/PlanShips.vue'
import PlanShipyards from '../components/planner/class/PlanShipyards.vue'
import PlanSignatures from '../components/planner/class/PlanSignatures.vue'
import PlanSweeps from '../components/planner/class/PlanSweeps.vue'
import planFormat from '../components/planner/class/plan-format'
import deepLink from '../mixins/deep-link'
import guideTopics from '../mixins/guide-topics'
import loadState from '../mixins/load-state'
import missionBrief, { briefSelectedField, briefSizeUnitField } from '../mixins/mission-brief'
import persistedView from '../mixins/persisted-view'
import classLabels from '../mixins/ship-class-label'
import { ROSTER_VERSION, craftOf } from '../utilities/bay-packing'
import { blankPlan, briefAlternative, evaluatePlan, loadPlanContext, planOf } from '../utilities/class-plan'
import { FIGURES, TYPE_WORDS, changeOf, freeName, loadStoredFigures, planText, shownFigure } from '../utilities/class-plan-view'
import { MAX_PLANS, PLAN_NAME_LENGTH, classPlanProblems, deleteClassPlans, moveClassPlans, readClassPlans, registerClassPlans, saveClassPlans } from '../utilities/class-plans'
import { PLAN_LINK, loadClassStanding, planLinkState } from '../utilities/class-links'
import { cutText, linkTo, queryClassPlan, queryId } from '../utilities/deep-links'
import { TONS_PER_HS } from '../utilities/design-rules'
import { CLASS_PLANNER_TOPICS } from '../utilities/guide/class-planner'
import { tracked } from '../utilities/load-tracking'
import { pageByRoute } from '../utilities/navigation'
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
// The roster names an alternative by its key on the page and by its place, from 1, in a record.
const recordRoster = (roster, items) => (roster.length ? { roster: { version: ROSTER_VERSION, craft: roster.map((row) => (row.type === 'alternative' ? { ...row, id: items.findIndex(({ key }) => key === row.id) + 1 } : row)) } } : {})
const payloadOf = ({ name, baseId, items, roster = [] }) => ({ name: name.trim(), baseId, alternatives: items.map(({ plan }) => plan), ...recordRoster(roster, items) })
const textOf = ({ name, items, roster = [] }) => JSON.stringify([name.trim(), items.map(({ plan }) => planText(plan)), ...(roster.length ? [roster] : [])])
const isText = (value) => typeof value === 'string'

// The work on the page as the settings keep it between visits: `{ campaign, branch, game, race, baseId, name, items: [{ key, plan }], roster: [{ type, id, count }], selected, record: { uuid, revision, links, keys } or null, opened }`, without `roster` where it was kept before there was one. `keys` are the keys of the alternatives in the order the record has them. `opened` is the text of the plans as they were opened or last saved, which tells unsaved changes. Anything else that is stored is dropped.
const readWork = (value) => {
  const whole = value && typeof value === 'object' && Array.isArray(value.items) && value.items.every((item) => item && isText(item.key)) && isText(value.name) && isText(value.selected) && isText(value.opened) && (value.roster === undefined || (Array.isArray(value.roster) && value.roster.every(Boolean))) && (value.record === null || (value.record && isText(value.record.uuid) && Array.isArray(value.record.links)))

  return whole && !classPlanProblems({ ...payloadOf(value), name: value.name.trim() || 'x' }).length ? Object.freeze(value) : undefined
}

const target = (value) => (value && value.years > 0 && value.years <= 100 && Number.isInteger(value.parts) && value.parts >= 1 && value.parts <= 200 ? { years: value.years, parts: value.parts } : undefined)

const KEPT_EVALUATIONS = 40
// The brief's cost is that of the whole class here.
const AXIS_LABELS = Object.freeze({ costBP: 'BP of the class' })

export default {
  name: 'ClassPlannerPage',
  components: { CampaignWait, LoadState, MissionBriefActions, MissionBriefChips, MissionBriefPanel, PageSection, PlanAlternatives, PlanArmour, PlanBays, PlanClassType, PlanCrew, PlanFigures, PlanFittings, PlanJump, PlanMaintenance, PlanMinerals, PlanPackages, PlanPower, PlanShips, PlanShipyards, PlanSignatures, PlanSweeps, SectionGuide, StatTiles },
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
      // What a link names, until it is opened: { id, text } of a class or { plan, onSaved } of a class plan.
      linked: null,
      // The query of a link that is not opened, which stays in the address until the work moves on.
      refused: null,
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

    matching() {
      return this.settling && !this.campaignId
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
      return this.classNameOf(this.work.baseId)
    },

    craft() {
      return craftOf(this.work.roster || [], { classById: this.planContext.classById, fits: this.fits, carrier: this.fit.key, nameOf: this.classNameOf })
    },

    // The other alternatives first, then every class.
    craftItems() {
      const alternatives = this.fits.filter(({ key, saved }) => !saved && key !== this.fit.key).map(({ key, name, evaluation }) => ({ value: `alternative:${key}`, text: `${name}, of this plan · ${this.count(shownFigure(evaluation, FIGURES.tons))} t` }))

      return [...alternatives, ...this.tenderItems.map(({ value, text }) => ({ value: `class:${value}`, text }))]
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
      // The label of a table column is too long for a tile, so the note says what the life is.
      const life = tile('life', FIGURES.maintenanceLife)
      const hull = shownFigure(evaluation, FIGURES.sizeHS)

      return [
        tile('size', FIGURES.tons, hull === null ? '' : `${this.count(hull, 2)} HS`),
        tile('cost', FIGURES.costBP),
        tile('speed', FIGURES.speedKmS),
        tile('range', FIGURES.rangeKm),
        classification && classification.commercial ? { hook: 'life', label: 'Expected life', value: 'No failures', note: 'Commercial class' } : { ...life, label: 'Expected life (years)', note: life.note ? `${life.note}, supply series` : 'Supply series' },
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

      return listed ? { ...listed, revision: this.work.record.revision, stored: listed.revision } : null
    },

    aheadEntry() {
      return (this.ahead && this.plans.entries.find(({ uuid }) => uuid === this.ahead.uuid)) || (this.entry && this.entry.ahead ? this.entry : null)
    },

    changedElsewhere() {
      return this.entry !== null && this.entry.stored !== this.entry.revision
    },

    // The selected alternative as the record has it, { plan, alternative, name }, null for the saved class, for an alternative that was never saved and for a record that is no longer the one the page opened.
    recordedFit() {
      const position = this.entry && this.fit && !this.changedElsewhere && !this.entry.ahead ? (this.work.record.keys || []).indexOf(this.fit.key) + 1 : 0
      const kept = position && this.entry.payload.alternatives[position - 1]

      return kept ? { plan: this.entry.uuid, alternative: position, name: kept.name } : null
    },

    // The same while nothing on the page differs from the record, so that another page reads the fit that is shown.
    keptFit() {
      return this.dirty ? null : this.recordedFit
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
      return this.saveProblem ? this.saveProblem : this.entry && this.entry.ahead ? 'Saved at a later game time' : this.dirty ? 'Unsaved changes' : this.entry ? 'Saved' : ''
    },

    notice() {
      // The issues of a saved plan name the class themselves.
      const lost = this.work.baseId !== null && !this.base && !this.entry ? 'The ship class of the plan is not in this save.' : ''
      const failed = this.records && this.records.error ? `The local records are not available (${this.records.error}), so a plan cannot be saved.` : ''

      return [this.message, lost, failed, this.plans.error ? `The saved plans cannot be read (${this.plans.error}).` : '', ...new Set(this.plans.notes)].filter(Boolean).join(' ')
    },

    // The link to the selected fit in the Deployment Planner, which reads a saved class or a saved plan as it was last saved. Null while the app has no such page.
    deployment() {
      if (!pageByRoute['/deployment']) return null
      if (this.fit.saved) return { to: linkTo.deployment({ class: this.base.id }) }

      return { to: this.keptFit && linkTo.deployment(this.keptFit) }
    },

    pendingName() {
      if (this.pending.kind === 'plan') return (this.plans.entries.find(({ uuid }) => uuid === this.pending.uuid) || { name: 'the saved plan' }).name
      const shipClass = this.planContext.classById.get(this.pending.id)

      return shipClass ? this.shipClassLabel(shipClass.name, shipClass.id) : 'a blank hull'
    },

    // A saved plan is the focus as its record has it, so that an edit on the page does not move the link.
    linkQuery() {
      if (this.refused) return this.refused
      if (!this.ready || !this.work || this.linked || !this.records) return null
      const { baseId } = this.work

      if (!this.entry) return linkTo.classPlanner({ class: baseId }).query

      return linkTo.classPlanner(this.recordedFit || { class: this.fit && this.fit.saved ? baseId : null, plan: this.entry.uuid }).query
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
    records() {
      this.openLinked()
    },
    // A link names things of the race it was opened for.
    RaceID() {
      this.linked = null
      this.refused = null
    },
  },
  mounted() {
    window.addEventListener('focus', this.refreshRecords)
    window.addEventListener('storage', this.refreshRecords)
    document.addEventListener('visibilitychange', this.refreshRecords)
  },
  beforeDestroy() {
    window.removeEventListener('focus', this.refreshRecords)
    window.removeEventListener('storage', this.refreshRecords)
    document.removeEventListener('visibilitychange', this.refreshRecords)
  },
  methods: {
    refreshRecords() {
      if (document.visibilityState === 'hidden') return
      this.recordRevision += 1
    },
    leaveAhead() {
      this.ahead = null
      this.refused = null
    },
    applyLink(query) {
      const plan = queryClassPlan(query)

      this.refused = null
      if (plan && plan.problems.length) {
        this.linked = null
        this.refused = { ...query }
        this.message = `The link is not applied: ${plan.problems.join('; ')}.`
        return
      }
      if (!plan && !query.class) return
      this.linked = plan ? { plan, onSaved: Boolean(query.class), query: { ...query } } : { id: queryId(query.class), text: String(query.class) }
      this.openLinked()
    },

    // Opens what a link names once the race's classes are read, and for a plan the records. Work on that class or plan stays as it is.
    openLinked() {
      if (!this.linked || !this.ready || !this.work || (this.linked.plan && !this.records)) return
      const { plan, onSaved, query, id, text } = this.linked

      this.linked = null
      if (plan) this.openPlanLink(plan, onSaved, query)
      else if (!id) this.message = `The link names the ship class ${cutText(text)}, which is not a class ID.`
      else if (!this.planContext.classById.has(id)) this.tellMissingClass(id)
      else if (this.work.baseId !== id) this.request({ kind: 'class', id })
    },

    // The alternative of a saved plan a link names, or the reason it is not opened. The plan the page already works on is not opened again, which would lose its unsaved changes.
    openPlanLink(link, onSaved, query, discard = false) {
      const { state, applies, text, position, entry } = planLinkState(link, this.plans)
      const { record, items } = this.work

      this.refused = applies ? null : query
      if (state === PLAN_LINK.LATER) this.ahead = { uuid: entry.uuid, link, onSaved, query }
      else if (!applies) this.message = entry ? `${text} Open the plan under Saved plan to see the alternatives it has.` : text
      else if (!record || record.uuid !== entry.uuid || this.changedElsewhere) {
        if (this.dirty && !discard) this.pending = { kind: 'plan', uuid: entry.uuid, link, onSaved, query }
        else this.enter({ kind: 'plan', uuid: entry.uuid, position, onSaved, note: text })
      } else {
        const key = onSaved && this.base ? SAVED : position && (record.keys || [])[position - 1]

        if (key === SAVED || items.some((item) => item.key === key)) this.edit({ selected: key })
        else if (position) this.message = `The alternative ${cutText(link.name || position)} was removed on this page and the removal is not saved. Open the saved plan again to get it back.`
        if (text) this.message = text
      }
    },

    async tellMissingClass(id) {
      const stamp = beginRead(this, 'linkedClass')
      const { text } = await loadClassStanding(this.database, { GameID: this.GameID, RaceID: this.RaceID }, id)

      if (!this._isDestroyed && isCurrentRead(this, stamp)) this.message = text
    },

    // A class that is gone from the save goes by the name it had when the plan was saved.
    classNameOf(id) {
      const shipClass = this.planContext.classById.get(id)

      if (shipClass) return this.shipClassLabel(shipClass.name, id)
      const issue = this.entry && this.entry.issues.find((item) => item.type === 'class' && item.id === id)

      return issue ? issue.name : `Class ${id}`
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
      this.refused = null
      this.draft = Object.freeze({ ...this.work, ...patch })
    },

    begin(given) {
      const work = { ...this.owner, record: null, ...given }

      this.settleQuestions()
      this.refused = null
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
      const wanted = this.pending

      this.pending = null
      if (wanted.link) this.openPlanLink(wanted.link, wanted.onSaved, wanted.query, true)
      else this.enter(wanted)
    },

    enter(wanted) {
      if (wanted.kind === 'plan') {
        const entry = this.plans.entries.find(({ uuid }) => uuid === wanted.uuid)

        this.pending = null
        if (!entry) this.message = 'The saved plan is no longer available.'
        else if (entry.ahead) this.ahead = wanted
        else {
          const items = entry.payload.alternatives.map((plan, index) => ({ key: `a${index + 1}`, plan }))
          const position = wanted.position || 1

          this.begin({ baseId: entry.payload.baseId, name: entry.payload.name, items, roster: entry.payload.roster ? entry.payload.roster.craft.map((row) => (row.type === 'alternative' ? { ...row, id: `a${row.id}` } : row)) : [], selected: wanted.onSaved && this.planContext.classById.has(entry.payload.baseId) ? SAVED : `a${position}`, record: { uuid: entry.uuid, revision: entry.revision, links: entry.links, keys: items.map(({ key }) => key) } })
          if (wanted.note) this.message = wanted.note
        }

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

      this.edit({ items: [...items, { key: added, plan: { ...this.fits.find((fit) => fit.key === key).plan, name: freeName(items.map(({ plan }) => plan.name), this.fits.find((fit) => fit.key === key).name) } }], selected: added })
    },

    removeFit(key) {
      const { items } = this.work

      if (items.length < 2) return
      const left = items.filter((item) => item.key !== key)

      this.edit({ items: left, roster: (this.work.roster || []).filter(({ type, id }) => type !== 'alternative' || id !== key), selected: left[Math.max(0, items.findIndex((item) => item.key === key) - 1)].key })
    },

    renameFit({ key, name }) {
      this.edit({ items: this.work.items.map((item) => (item.key === key ? { key, plan: { ...item.plan, name } } : item)) })
    },

    setTender({ largestId = this.largestId, tenderStays = this.tenderStays }) {
      this.largestId = largestId
      this.tenderStays = tenderStays
    },

    // Runs a write of the records and gives its answer to `take`, only while the page still holds the work it was made for. The list of plans is read again in the same step, so that the page never sees its own write as one from elsewhere.
    async answer(write, take) {
      const { owner, database, opening } = this
      const outcome = await write(this.records.repository, this.scope)

      // The list of saved plans changed whatever is open by now.
      this.recordRevision += 1
      if (!this._isDestroyed && owner === this.owner && database === this.database && opening === this.opening) take(outcome)
    },

    async save({ asNew = false, overwrite = false, carry } = {}) {
      const { work } = this
      const entry = asNew ? null : this.entry
      const links = carry || (work.record ? work.record.links : [])

      await this.answer((repository, scope) => saveClassPlans(repository, scope, this.planContext, { entry, payload: payloadOf(work), carry: links, overwrite }), (outcome) => {
        this.conflict = !outcome.ok && outcome.code === 'revision-conflict'
        this.message = outcome.ok || this.conflict ? '' : outcome.message
        if (outcome.ok) {
          const { uuid, revision, links: kept } = outcome.record

          this.edit({ record: { uuid, revision, links: kept, keys: work.items.map(({ key }) => key) }, opened: textOf(work) })
          // The page stays on the same fit, so its history entry takes the plan, or the new name, in place.
          this.followFocus(this.linkQuery, false)
        }
      })
    },

    reopen() {
      this.recordRevision += 1
      this.enter({ kind: 'plan', uuid: this.work.record.uuid })
    },

    // The plan stays on the page as unsaved work.
    async remove() {
      await this.answer((repository, scope) => deleteClassPlans(repository, scope, this.entry), (outcome) => {
        this.message = outcome.ok ? 'The saved plan is deleted. Its alternatives stay on the page until another plan is opened.' : outcome.message
        if (outcome.ok) this.edit({ record: null, opened: '' })
      })
    },

    async move() {
      const wanted = this.ahead
      const target = this.aheadEntry

      await this.answer((repository, scope) => moveClassPlans(repository, scope, target), (outcome) => {
        this.ahead = null
        if (!outcome.ok) this.message = outcome.message
        else if (wanted && wanted.link) this.openPlanLink(wanted.link, wanted.onSaved, wanted.query)
        else if (wanted) this.request(wanted)
        else this.edit({ record: { ...this.work.record, revision: outcome.record.revision } })
      })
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

  --plan-control-height: max(40px, 2.5rem);

  .class-planner-page__bar,
  .class-planner-page__actions,
  .plan-alternatives__tools,
  [data-brief='panel'],
  .plan-fittings__fields,
  .plan-fittings__bar {
    .v-text-field--outlined.v-input--dense .v-input__slot {
      min-height: var(--plan-control-height);

      .v-input__prepend-inner,
      .v-input__append-inner {
        margin-top: calc((var(--plan-control-height) - 24px) / 2);
      }
    }

    > .v-btn {
      height: var(--plan-control-height) !important;
    }
  }

  [data-brief-detail] table {
    table-layout: fixed;

    th:first-child {
      width: 18%;
    }

    th:nth-child(2),
    th:nth-child(5) {
      width: 10%;
    }

    th:nth-child(3),
    th:nth-child(4) {
      width: 16%;
    }

    td {
      white-space: normal !important;
      overflow-wrap: anywhere;
    }
  }

  .class-planner-page__bar,
  .class-planner-page__actions {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 12px;
  }

  .class-planner-page__class {
    flex: 1 1 220px;
    max-width: 380px;
  }

  .class-planner-page__saved {
    flex: 2 1 16.75rem;
    max-width: 320px;
  }

  .class-planner-page__name {
    flex: 1 1 10rem;
    max-width: 280px;
  }

  .class-planner-page__class input,
  .class-planner-page__saved input,
  .class-planner-page__name input {
    text-overflow: ellipsis;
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
