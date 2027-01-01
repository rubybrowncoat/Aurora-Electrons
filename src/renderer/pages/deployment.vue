<template>
  <div>
    <v-container fluid class="deployment-page">
      <load-state :failed="failedInputsText" :error="loadErrors[failedInputs[0]]" :loading="!ready && !matching" @retry="retryFailedInputs" />
      <campaign-wait v-if="matching" />

      <template v-if="ready && work">
        <div data-guide-host="toolbar" class="deployment-page__head">
          <mission-controls :key="opening" v-guide-anchor="'deployment.toolbar.mission'" :mission="work" :items="subjectItems" :places="missionPlaces" :groups="placeGroups" :fleet-start="fleetStart" :subject-note="subjectNote" :lost="Boolean(planLost)" :stoppable="Boolean(work.mode === 'route' && work.to) && !work.stops.length" @edit="change" @need="needPlaces" @keep="keepPlace" @add-stop="addStop" />

          <section-guide topic="deployment.toolbar" />

          <div v-guide-anchor="'deployment.toolbar.saved'" class="deployment-page__bar">
            <v-autocomplete :value="picked || (entry && entry.uuid)" :items="savedItems" label="Saved deployment" aria-label="Saved deployment" placeholder="None" persistent-placeholder no-data-text="No deployment saved for the race yet." dense outlined hide-details class="deployment-page__saved" data-mission="saved" @change="pickSaved" />
            <v-text-field :value="work.name" label="Deployment name" aria-label="Deployment name" :maxlength="nameLength" dense outlined hide-details class="deployment-page__name" data-mission="name" @input="(name) => edit({ name: name || '' })" />
            <v-btn color="primary" depressed :disabled="Boolean(saveProblem) || (Boolean(entry) && (!dirty || entry.ahead))" data-mission-action="save" @click="save()"><v-icon small left>mdi-content-save-outline</v-icon>Save</v-btn>
            <v-btn v-if="entry" outlined :disabled="Boolean(saveProblem) || unresolvedPlan" data-mission-action="save-new" @click="save({ asNew: true })">Save as new</v-btn>
            <v-btn v-if="entry" text data-mission-action="delete" @click="remove"><v-icon small left>mdi-delete-outline</v-icon>Delete</v-btn>
            <span class="body-2 text--secondary" role="status" data-mission="state">{{ stateText }}</span>
            <span v-if="linkNote" class="body-2 text--secondary" data-mission="link-note">{{ linkNote }}</span>
          </div>

          <v-alert v-if="pending" type="warning" outlined dense class="mb-0" data-mission="pending">
            This deployment has unsaved changes. Discard them to open {{ pending.name }}?
            <v-btn small text class="ml-2" data-mission-action="discard" @click="discard">Discard</v-btn>
            <v-btn small text data-mission-action="keep" @click="pending = null">Keep editing</v-btn>
          </v-alert>
          <v-alert v-if="conflict" type="warning" outlined dense class="mb-0" data-mission="conflict">
            The saved deployment changed since it was opened. Nothing was written.
            <v-btn small text class="ml-2" data-mission-action="overwrite" @click="save({ overwrite: true })">Save over the other change</v-btn>
            <v-btn small text data-mission-action="reopen" @click="reopen">Open the other version</v-btn>
          </v-alert>
          <v-alert v-if="aheadEntry" type="info" outlined dense class="mb-0" data-mission="ahead">
            {{ aheadEntry.name }} was saved at a later game time than this save.
            <v-btn small text class="ml-2" data-mission-action="move" @click="move">Use on this save</v-btn>
            <v-btn v-if="ahead" small text @click="ahead = null">Leave it</v-btn>
          </v-alert>
          <v-alert v-if="message" type="warning" outlined dense dismissible class="mb-0" data-mission="message" @input="message = ''">{{ message }}</v-alert>
          <v-alert v-if="recordNotice" type="warning" outlined dense class="mb-0" data-mission="notice">{{ recordNotice }}</v-alert>
          <v-alert v-if="planLostText" type="warning" outlined dense class="mb-0" data-mission="plan-lost">{{ planLostText }} Select an alternative to go on.</v-alert>
          <v-alert v-if="placeProblem" type="error" outlined dense class="mb-0" data-mission="places-unread">{{ placeProblem }}<v-btn small text class="ml-2" data-mission-action="retry-places" @click="retryPlaces">Retry</v-btn></v-alert>
          <load-state v-if="loadErrors.objectsRead" :failed="inputLabels.objectsRead" :error="loadErrors.objectsRead" class="mb-0" data-mission="links-unread" @retry="$asyncComputed.objectsRead.update()" />
          <v-alert v-if="entry && entry.issues.length" type="warning" outlined dense class="mb-0" data-mission="issues">
            <div v-for="issue in entry.issues" :key="`${issue.type}-${issue.id}`" :data-issue="issue.type" :data-issue-status="issue.status">{{ issueText(issue) }}</div>
            <div v-if="held.length || planLost" data-mission="held">{{ acceptable ? 'The figures wait until this is accepted or another one is selected.' : 'The figures wait until another one is selected or the class plan is fixed.' }}</div>
            <div v-if="unresolvedPlan && onRecord">Resolve the class plan link before saving a copy.</div>
            <v-btn v-if="acceptable" small text class="mt-1" :disabled="Boolean(saveProblem)" data-mission-action="accept" @click="save({ accept: true })">Keep the deployment with what this save holds</v-btn>
          </v-alert>
        </div>

        <fuel-reserve-reader v-if="stops.length" :key="`${GameID}-${RaceID}`" @reserves="reserveRead = $event" />
        <load-state v-if="stops.length && loadErrors.stopServices" :failed="inputLabels.stopServices" :error="loadErrors.stopServices" class="mt-3" data-mission="stops-unread" @retry="$asyncComputed.stopServices.update()" />
        <load-state v-if="stops.length && reserveRead && reserveRead.failed" failed="the reserves kept at the colonies" :error="reserveRead.error" class="mt-3" data-mission="reserves-unread" @retry="reserveRead.retry()" />
        <load-state v-if="loadErrors.basisRead" :failed="inputLabels.basisRead" :error="loadErrors.basisRead" class="mt-3" data-mission="ships-unread" @retry="$asyncComputed.basisRead.update()" />
        <div v-else-if="!subject" class="body-1 text--secondary mt-4" data-mission="no-subject"><ui-prose :text="subjectPrompt" /></div>
        <!-- A field commits on blur. Keep the start controls above the notices and totals that change between pressing and releasing the button. -->
        <deployment-start v-if="isOwn && !(evaluation && !evaluation.ships.length)" :key="opening" :state="work.state" @change="(state) => edit({ state })" />
        <stat-tiles v-if="reading" :tiles="readingTiles" fit compact class="deployment-page__tiles mt-1" data-mission="reading" />

        <template v-if="evaluation">
          <v-alert v-if="halt" type="error" outlined dense class="mt-3 mb-0" data-mission="stop"><strong>{{ stopText[0] }}</strong> {{ stopText[1] }}</v-alert>
          <v-alert v-if="statusText && !lostSubject && !lostPlace" :type="waiting ? 'info' : 'warning'" outlined dense class="mt-3 mb-0" data-mission="status" :data-status="evaluation.status">{{ statusText }}</v-alert>
          <v-alert v-if="doubtText" type="warning" outlined dense class="mt-3 mb-0" data-mission="doubt">{{ doubtText }}</v-alert>
          <v-alert v-if="blindText && !halt" type="warning" outlined dense class="mt-3 mb-0" data-mission="blind">{{ blindText }}</v-alert>
          <v-alert v-if="notesText" type="info" outlined dense class="mt-3 mb-0" data-mission="notes">{{ notesText }}</v-alert>

          <div v-if="evaluation.ships.length && (linkedText || saveDate || subject.type === 'plan')" class="deployment-page__source body-2 mt-3">
            <span v-if="linkedText" data-mission="ship" :data-ship-id="linkedShip"><v-icon small color="primary" class="mr-1">mdi-link-variant</v-icon>{{ linkedText }}</span>
            <span v-if="saveDate" class="text--secondary" data-mission="save-date">Ships as stored in the save at {{ saveDate }}.</span>
            <span v-if="subject.type === 'plan'" class="text--secondary" data-mission="proposed-class">Proposed class from a saved class plan, not a ship in service.</span>
          </div>

          <stat-tiles v-if="evaluation.ships.length" :tiles="tiles" fit compact class="deployment-page__tiles mt-1" />
        </template>

        <v-row v-if="subject && !(evaluation && !evaluation.ships.length)" class="deployment-page__sections my-0" :class="{ 'deployment-page__sections--reading': reading }">
          <v-col v-if="stops.length" cols="12"><deployment-stops :key="opening" :stops="stops" :places="missionPlaces.stops" :destination="missionPlaces.to" :groups="placeGroups" :max="maxStops" :evaluation="evaluation" @change="(list) => edit({ stops: list })" @need="needPlaces" @keep="keepPlace" /></v-col>
          <template v-if="evaluation">
            <v-col cols="12" xl="5"><deployment-checklist :key="opening" :evaluation="evaluation" :subject="subject" :subject-name="subjectName" :plan-name="planName" :limits="work.limits" @limits="(limits) => edit({ limits })" /></v-col>
            <v-col cols="12" xl="7"><deployment-timeline :evaluation="evaluation" :subject="subject" :subject-name="subjectName" :plan-name="planName" /></v-col>
            <v-col cols="12"><deployment-ships :evaluation="evaluation" :subject="subject" :plan-name="planName" :linked="linkedShip" /></v-col>
            <v-col cols="12"><deployment-carriers :basis="basis" :evaluation="evaluation" :plan-name="planName" /></v-col>
            <v-col cols="12" xl="7"><deployment-route :evaluation="evaluation" :names="placeNames" :order="routeOrder" :position-state="positionState" :route-link="routeLink" :settings="routeSettings" :support="support" @order="(value) => (order = value)" @retry="retryPosition" /></v-col>
            <v-col cols="12" xl="5"><deployment-gaps /></v-col>
          </template>
        </v-row>
      </template>
    </v-container>
  </div>
</template>

<script>
import { mapGetters } from 'vuex'

import SectionGuide from '../components/guide/SectionGuide.vue'
import UiProse from '../components/help/UiProse.vue'
import FuelReserveReader from '../components/page/FuelReserveReader.vue'
import CampaignWait from '../components/page/CampaignWait.vue'
import LoadState from '../components/page/LoadState.vue'
import StatTiles from '../components/page/StatTiles.vue'
import DeploymentCarriers from '../components/planner/deployment/DeploymentCarriers.vue'
import DeploymentChecklist from '../components/planner/deployment/DeploymentChecklist.vue'
import DeploymentGaps from '../components/planner/deployment/DeploymentGaps.vue'
import DeploymentRoute from '../components/planner/deployment/DeploymentRoute.vue'
import DeploymentShips from '../components/planner/deployment/DeploymentShips.vue'
import DeploymentStart from '../components/planner/deployment/DeploymentStart.vue'
import DeploymentStops from '../components/planner/deployment/DeploymentStops.vue'
import DeploymentTimeline from '../components/planner/deployment/DeploymentTimeline.vue'
import MissionControls from '../components/planner/deployment/MissionControls.vue'
import missionPlaces, { PLACE_LABELS } from '../components/planner/deployment/mission-places'
import countFormat from '../mixins/count-format'
import deepLink from '../mixins/deep-link'
import fleetStations, { STATION_LABELS } from '../mixins/fleet-stations'
import guideTopics from '../mixins/guide-topics'
import loadState from '../mixins/load-state'
import persistedView, { oneOf } from '../mixins/persisted-view'
import routePosition, { POSITION_LABELS } from '../mixins/route-position'
import classLabels from '../mixins/ship-class-label'
import { gameTime } from '../utilities/aurora'
import { PLAN_LINK, planLinkState } from '../utilities/class-links'
import { loadPlanContext } from '../utilities/class-plan'
import { readClassPlans, registerClassPlans } from '../utilities/class-plans'
import { linkTo, place, queryDeployment, queryPlace, sameQuery } from '../utilities/deep-links'
import { loadShipStanding, routeFinderLink } from '../utilities/deployment-links'
import { LIMIT_DEFAULTS, NO_STATE, evaluateDeployment, loadDeploymentBasis, missionRoute } from '../utilities/deployment-plan'
import { DEPLOYMENT_NAME_LENGTH, DEPLOYMENT_STOPS, deleteDeployment, deploymentProblems, loadDeploymentObjects, moveDeployment, readDeployments, registerDeployments, saveDeployment } from '../utilities/deployment-scenarios'
import { isOpenStay, withDestination, withStop } from '../utilities/deployment-stop-view'
import { loadMissionServices } from '../utilities/deployment-stops'
import { blankTiles, deploymentTiles, haltOf, isMost, isPending, nameList, sentence, shipFirst, withDoubt } from '../utilities/deployment-view'
import { DEPLOYMENT_TOPICS } from '../utilities/guide/deployment'
import { allLoaded, tracked } from '../utilities/load-tracking'
import { STANDING, beginRead, isCurrentRead } from '../utilities/planner-links'
import { ORBIT_FAMILIES, lagrangeEndpoint, placeEndpoint } from '../utilities/route-position'
import { AVOID_OPTIONS, avoidRules } from '../utilities/safe-routes'
import { NO_SHIPPING_LINE_DESIGNS, loadShippingLineDesigns, withoutShippingLines } from '../utilities/shipping-lines'
import { scopeOf } from '../utilities/tech-scenarios'

const CORE_LABELS = {
  ...PLACE_LABELS,
  loaded: 'the ship classes and components of the race',
  shippingLines: 'the classes of shipping lines',
}
const INPUT_LABELS = { ...CORE_LABELS, basisRead: 'the ships of the deployment', objectsRead: 'what the saved deployments name', stopServices: 'what the places of the stops give', ...POSITION_LABELS, ...STATION_LABELS }
const CORE_INPUTS = Object.keys(CORE_LABELS)

const NO_NAMES = Object.freeze({ subject: null, alternative: null, from: null, to: null, returnTo: null })
// A mission nobody has set yet. `alternativeName` is what the alternative of a class plan was called when it was last flown, because an alternative has no ID and its place in the plan can change, and `stopsTo` the destination the stops were set for once that is cleared. The ship of a class has no clock or stock until one is stated.
const BLANK = Object.freeze({ name: '', subject: null, cruise: 1, from: null, mode: 'route', to: null, days: null, returnTo: 'none', stops: Object.freeze([]), stopsTo: null, alternativeName: null, limits: LIMIT_DEFAULTS, state: NO_STATE, record: null })

const NOTHING_FLOWN = Object.freeze({ subject: null })

const isPlaceKey = (key) => key !== null && key !== 'none' && key !== 'origin'
const isOwnSubject = (subject) => subject !== null && subject.type !== 'fleet'
const sameSubject = (a, b) => JSON.stringify(a) === JSON.stringify(b)
// The same fleet, class or class plan, whichever alternative of the plan is meant.
const sameSource = (a, b) => a.type === b.type && a.id === b.id && a.uuid === b.uuid

// The inputs of a mission as a record keeps them. The mode decides which of the destination and the days counts, so that switching back and forth loses neither.
const payloadOf = ({ name, cruise, from, mode, to, days, returnTo, stops, limits, state }, subject) => ({ name: name.trim(), subject, cruise, from: isOwnSubject(subject) ? from : null, to: mode === 'route' ? to : null, days: mode === 'days' ? days : null, returnTo: mode === 'days' && isPlaceKey(returnTo) ? 'none' : returnTo, ...(mode === 'route' && to && stops.length ? { stops } : {}), limits, state: isOwnSubject(subject) ? state : null })
const textOf = (work) => JSON.stringify(payloadOf(work, work.subject))

const isText = (value) => typeof value === 'string'
const isObject = (value) => value !== null && typeof value === 'object'

// The work on the page as the settings keep it between visits: the fields of `BLANK` (one without a name for its alternative goes by position) with the campaign, branch, game and race it is of. `record` is { uuid, revision, subject } of the saved deployment it was opened from, and `opened` the text of the inputs as they were opened or last saved, which tells unsaved changes. Anything else that is stored is dropped.
const readWork = (value) => {
  const whole = isObject(value) && isText(value.name) && isText(value.opened) && ['route', 'days'].includes(value.mode) && Array.isArray(value.stops) && value.stops.every(isObject) && isObject(value.state) && isObject(value.limits) && (value.to === null || queryPlace(value.to)) && (value.days === null || value.days > 0) && isText(value.returnTo) && (value.record === null || (isObject(value.record) && isText(value.record.uuid) && isObject(value.record.subject)))

  if (!whole) return undefined
  const subject = value.subject === null ? { type: 'fleet', id: 1 } : value.subject

  // The days a stop still asks for are a figure not entered yet, which is no reason to drop the work.
  const payload = payloadOf({ ...value, name: value.name.trim() || 'x', stops: value.stops.map((stop) => ({ ...stop, days: stop.days === null ? 1 : stop.days })) }, subject)

  return isObject(subject) && !deploymentProblems({ ...payload, names: payload.stops ? { ...NO_NAMES, stops: payload.stops.map(() => null) } : NO_NAMES }).length ? Object.freeze(value) : undefined
}

// The settings of Route Finder, under its own keys. Its order by time and its stabilised points are read only to say that they are not used here.
const ROUTE_FIELDS = {
  order: { key: 'routesOrder', default: 'jumps', valid: oneOf(['jumps', 'km', 'time']) },
  useLagrange: { key: 'routesUseLagrange', default: true },
  gatesOnly: { key: 'routesGatesOnly', default: false },
  ...Object.fromEntries(AVOID_OPTIONS.map((option) => [option.key, { key: `routes${sentence(option.key)}`, default: option.default }])),
}

export default {
  name: 'DeploymentPage',
  components: { CampaignWait, DeploymentCarriers, DeploymentChecklist, DeploymentGaps, DeploymentRoute, DeploymentShips, DeploymentStart, DeploymentStops, DeploymentTimeline, FuelReserveReader, LoadState, MissionControls, SectionGuide, StatTiles, UiProse },
  mixins: [
    countFormat,
    classLabels,
    deepLink,
    guideTopics,
    loadState(INPUT_LABELS),
    routePosition,
    fleetStations,
    missionPlaces,
    persistedView({
      draft: { key: 'deploymentWork', default: null, scope: 'race', normalise: readWork },
      ...ROUTE_FIELDS,
    }),
  ],
  data() {
    return {
      guideTopics: DEPLOYMENT_TOPICS,
      inputLabels: INPUT_LABELS,
      nameLength: DEPLOYMENT_NAME_LENGTH,
      maxStops: DEPLOYMENT_STOPS,
      // What the reserve reader last reported (`FuelReserveReader`), null before its first report.
      reserveRead: null,
      // What is worked out, set only when an input of it changes, so that typing a name works nothing out again.
      flown: null,
      flight: null,
      // The places whose orbits are read, from `endpointsText`.
      endpoints: Object.freeze([]),
      // The mission a link names, until it is opened.
      linked: null,
      // The ship a link was made for, { id, fleet }, while its fleet is the subject. No record keeps it.
      ship: null,
      // What waits for the answer to discarding the unsaved changes: { name, mission, after }, `after` as `begin` takes it.
      pending: null,
      conflict: false,
      ahead: null,
      message: '',
      recordRevision: 0,
      // Raised whenever another mission is opened, so that no text of the one before stays in a field.
      opening: 0,
      // The saved deployment just picked: until its links are checked, else for one draw, so that one that could not be opened leaves the picker.
      picked: null,
    }
  },
  computed: {
    ...mapGetters(['config', 'database', 'GameID', 'RaceID', 'GameTime', 'StartYear', 'campaignId']),

    failedInputs() {
      return CORE_INPUTS.filter((key) => this.loadErrors[key])
    },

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

    // The first fleet and the places of a link are taken from the rows of the reads, so these have to be in place.
    ready() {
      return allLoaded(this.loadErrors, CORE_INPUTS) && this.placesHeld && Boolean(this.planContext) && !this.settling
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

    // ---- The mission -------------------------------------------------------------------------------------------------

    subject() {
      return this.work.subject
    },

    subjectPrompt() {
      const { fleet, class: classes, plan } = this.subjectItems
      if (fleet.length) return 'Select a fleet, a ship class or an alternative of a saved class plan.'
      if (classes.length && plan.length) return 'The race has no fleet with ships. Select a class under [[ui:Class]] or an alternative under [[ui:Class plan]].'
      if (classes.length) return 'The race has no fleet with ships. Select a ship class under [[ui:Class]].'
      if (plan.length) return 'Select a saved alternative under [[ui:Class plan]].'

      return 'The race has no ships, classes or saved class plans. Save a design in Class Planner to try a deployment.'
    },

    // The place the alternative of the open saved deployment has now, while the work still names it by the one it had, else null. A record that another window saved for something else is a conflict and is not followed.
    moved() {
      const entry = this.ready && this.work ? this.entry : null

      return entry && entry.checked && !entry.issues.some(({ type }) => type === 'plan') && sameSource(entry.subject, this.work.record.subject) && !sameSubject(entry.subject, this.work.record.subject) ? entry.subject : null
    },

    subjectKey() {
      return this.work ? JSON.stringify(this.work.subject) : ''
    },

    isOwn() {
      return isOwnSubject(this.subject)
    },

    fleet() {
      return this.subject && this.subject.type === 'fleet' ? this.fleetById.get(this.subject.id) || null : null
    },

    fleetStart() {
      return this.fleet ? `Where it is, in ${this.systemName(this.fleet.SystemID)}` : this.subject ? 'Unknown' : 'Where the fleet is'
    },

    subjectItems() {
      const { subject } = this
      const held = subject ? this.subjectName : ''
      const withHeld = (type, value, items) => (subject && subject.type === type && !items.some((item) => item.value === value) ? [{ value, text: held }, ...items] : items)
      const fleets = this.fleets.filter(({ FleetID, Ships, ShippingLine }) => (Ships > 0 && !(ShippingLine > 0)) || (subject && subject.type === 'fleet' && subject.id === FleetID))
      const classes = withoutShippingLines(this.planContext.classes.map(({ id, name }) => ({ value: id, text: this.shipClassLabel(name, id) })), this.shippingLines.classIds, { idOf: ({ value }) => value, held: subject && subject.type === 'class' ? [subject.id] : [] })
      const plans = this.plans.entries.filter(({ ahead }) => !ahead).flatMap(({ uuid, name, payload }) => payload.alternatives.map((plan, index) => ({ value: `${uuid}#${index + 1}`, text: `${name}: ${plan.name}` })))

      return {
        fleet: withHeld('fleet', subject && subject.id, fleets.map(({ FleetID, FleetName, Ships }) => ({ value: FleetID, text: `${FleetName} · ${this.count(Ships)} ${Ships === 1 ? 'ship' : 'ships'}` }))),
        class: withHeld('class', subject && subject.id, classes),
        plan: withHeld('plan', subject && `${subject.uuid}#${subject.alternative}`, plans),
      }
    },

    // What the mission is of, by the name it was saved under once it is gone from the save.
    subjectName() {
      const { subject, entry } = this
      const names = entry && this.onRecord ? entry.payload.names : NO_NAMES

      if (!subject) return ''
      if (subject.type === 'fleet') return this.fleet ? this.fleet.FleetName : names.subject || `Fleet ${subject.id}`
      if (subject.type === 'class') {
        const shipClass = this.planContext.classById.get(subject.id)

        return shipClass ? this.shipClassLabel(shipClass.name, shipClass.id) : names.subject || `Class ${subject.id}`
      }
      const { plan, alternative } = this.planned

      return alternative ? `${plan.name}: ${this.planLost ? this.work.alternativeName : alternative.name}` : `${names.subject || 'Class plan'}: ${names.alternative || `alternative ${subject.alternative}`}`
    },

    // The class plan and the alternative the subject names, each undefined when it is not saved any more.
    planned() {
      const { type, uuid, alternative } = this.subject
      const plan = type === 'plan' ? this.plans.entries.find((entry) => entry.uuid === uuid) : undefined

      return { plan, alternative: plan && plan.payload.alternatives[alternative - 1] }
    },

    planName() {
      return this.subject && this.subject.type === 'plan' && this.planned.alternative ? this.planned.alternative.name : ''
    },

    linkedShip() {
      const { ship, work } = this
      const subject = work && work.subject

      return ship && subject && subject.type === 'fleet' && subject.id === ship.fleet ? ship.id : null
    },

    linkedText() {
      if (this.linkedShip === null) return ''

      return shipFirst(this.evaluation, this.linkedShip, this.count) || 'The ship of the link is no longer in the fleet.'
    },

    // The date the ships of a fleet are from. A class or a plan has none.
    saveDate() {
      const { revision } = this.basis || {}

      return revision ? (revision.gameTime === null ? 'an unknown date' : gameTime(this.StartYear, revision.gameTime).format('YYYY-MM-DD')) : ''
    },

    // What became of the alternative the work was on, once its place in the plan has another name: `planLinkState`, or null while the work stands. `alternativeName` null is work that goes by position.
    planState() {
      const { ready, work, records, repository, scope, plans } = this

      if (!ready || !work || !work.subject || work.subject.type !== 'plan' || !records || !repository || !scope || !work.alternativeName || this.moved) return null
      const state = planLinkState({ uuid: work.subject.uuid, alternative: work.subject.alternative, name: work.alternativeName }, plans)

      return state.state === PLAN_LINK.HELD ? null : state
    },

    // Why no alternative is flown. The notice of a saved deployment says it already.
    planLost() {
      return this.planState && !this.planState.applies ? this.planState.text : ''
    },

    planLostText() {
      return this.openIssues.some(({ type }) => type === 'plan') ? '' : this.planLost
    },

    // The name to remember the alternative by.
    nameToKeep() {
      return this.ready && this.work && !this.work.alternativeName ? this.planName : ''
    },

    // What the field of the subject has no room for.
    subjectNote() {
      const { subject } = this

      if (!subject) return ''
      if (subject.type === 'plan') return this.planned.alternative ? '' : 'Not saved any more'

      return (subject.type === 'fleet' ? this.fleet : this.planContext.classById.has(subject.id)) ? '' : 'Not in this save'
    },

    // Whether the work still flies the subject of its record, and the record still has it.
    onRecord() {
      return Boolean(this.entry) && sameSubject(this.work.subject, this.work.record.subject) && sameSource(this.entry.subject, this.work.record.subject) && (this.work.subject.type !== 'plan' || !this.work.record.alternativeName || this.work.alternativeName === this.work.record.alternativeName)
    },

    // The notices of the record that the work as it is now still depends on.
    openIssues() {
      if (!this.entry || !this.entry.checked) return []
      const { from, to, returnTo, stops = [] } = payloadOf(this.work, this.subject)

      return this.entry.issues.filter(({ type, id }) => (type === 'place' ? [from, to, returnTo, ...stops.map((stop) => stop.place)].includes(id) : this.onRecord))
    },

    // A fleet, place or class plan alternative that is another one than the record means. Nothing is worked out for it until that is accepted or replaced.
    held() {
      return this.openIssues.filter(({ type, status }) => status === 'changed' && ['fleet', 'place', 'plan'].includes(type))
    },

    acceptable() {
      return this.openIssues.length > 0 && this.openIssues.every(({ status, reason }) => status === 'changed' && reason !== 'shared' && reason !== 'ahead')
    },

    // The notice of the record already says that its subject is gone.
    lostSubject() {
      return !this.evaluation.ships.length && this.openIssues.some(({ type, status }) => type !== 'place' && status === 'missing')
    },

    // The notice of the record already says that a place of the route is gone, which is why there is none.
    lostPlace() {
      return this.evaluation.status !== 'ok' && this.openIssues.some(({ type, status }) => type === 'place' && status === 'missing')
    },

    // The names the saved deployment has for the places it still names, for one that is gone from the save.
    keptNames() {
      const { entry, work } = this
      const kept = (part) => (entry && work[part] === entry.payload[part] ? entry.payload.names[part] : null)

      return { from: kept('from'), to: kept('to'), returnTo: kept('returnTo'), stops: Object.fromEntries(entry ? entry.stops.map(({ place: key }, index) => [key, entry.payload.names.stops[index]]) : []) }
    },

    missionPlaces() {
      const { from, to, returnTo } = this.work
      const { keptNames } = this

      return { from: this.namedPlace(from, keptNames.from), to: this.namedPlace(to, keptNames.to), returnTo: this.namedPlace(returnTo, keptNames.returnTo), stops: this.stops.map(({ place: key }) => this.namedPlace(key, keptNames.stops[key])) }
    },

    // The stops that count: a mission of a set duration, or one without a destination yet, has none.
    stops() {
      return this.work.mode === 'route' && this.work.to ? this.work.stops : BLANK.stops
    },

    placeNames() {
      const far = new Map(this.jumpPoints.map((point) => [point.WarpPointID, point]))

      return {
        system: this.systemName,
        beyond: ({ Explored, WPLink }) => (Explored && far.has(WPLink) ? this.systemName(far.get(WPLink).SystemID) : null),
      }
    },

    // The jump points a route passes through, by the names the notes on positions list them under.
    namedJumpPoints() {
      const { beyond } = this.placeNames

      return this.jumpPoints.map((point) => ({ ...point, name: beyond(point) ? `Jump point to ${beyond(point)}` : `Jump point in ${this.systemName(point.SystemID)}` }))
    },

    // The places to look up by key: the mission's and those of every saved deployment, whose links read as missing otherwise. `done` runs the watcher again when the places are read anew.
    placeKeys() {
      const { work } = this
      const kept = this.recordsRead.entries.flatMap(({ payload, stops }) => [payload.from, payload.to, payload.returnTo, ...stops.map((stop) => stop.place)])

      return { keys: this.ready ? [...new Set([...(work ? [work.from, work.to, work.returnTo, ...work.stops.map((stop) => stop.place)] : []), ...kept].filter((key) => key && isPlaceKey(key)))] : [], done: this.lookedUp }
    },

    // The subject of a saved deployment is flown once its links are checked, because an alternative can have moved in its plan, and never while it is another one than the record means.
    unchecked() {
      return Boolean(this.work && this.work.record) && (!this.records || Boolean(this.entry && !this.entry.checked) || Boolean(this.moved) || this.held.length > 0)
    },

    flownText() {
      return this.ready && this.work && this.subject && !this.unchecked && !this.planState ? JSON.stringify({ subject: this.subject, state: this.isOwn ? this.work.state : null }) : ''
    },

    flightText() {
      if (!this.ready || !this.work) return ''
      const { cruise, from, to, days, returnTo, stops = [], limits } = payloadOf(this.work, this.subject)

      return JSON.stringify({ mode: this.work.mode, cruise, from, to, days, returnTo, stops, limits, names: this.keptNames })
    },

    // The ships as last read, only while they are those of the subject and the clocks and stocks stated now, in the save now open.
    basis() {
      const { basisRead, flown } = this

      return this.loadErrors.basisRead === null && basisRead && flown && basisRead.key === JSON.stringify(flown) && basisRead.database === this.database && basisRead.race === this.RaceID ? basisRead.basis : null
    },

    routeOrder() {
      return this.order === 'km' ? 'km' : this.order === 'time' ? 'km' : 'jumps'
    },

    // A fleet keeps to its own movement settings, as it does in Route Finder, and a class to those set there.
    avoid() {
      const { subject } = this.flown || NOTHING_FLOWN
      const fleet = subject && subject.type === 'fleet' ? this.fleetById.get(subject.id) : null

      return avoidRules(this.systems, { avoidDanger: fleet ? Boolean(fleet.AvoidDanger) : this.avoidDanger, avoidAlien: fleet ? Boolean(fleet.AvoidAlienSystems) : this.avoidAlien, skipNoAutoRoute: this.skipNoAutoRoute }, this.count)
    },

    routeEnds() {
      const { from, to, returnTo, stops, names } = this.flight
      const elsewhere = isPlaceKey(returnTo)

      return { ...(from ? { origin: this.namedPlace(from, names.from) } : {}), destination: to ? this.namedPlace(to, names.to) : undefined, returnTo: elsewhere ? this.namedPlace(returnTo, names.returnTo) : returnTo, stops: stops.map((stop) => ({ ...stop, place: this.namedPlace(stop.place, names.stops[stop.place]) })) }
    },

    // The places of the route whose orbits tell whether they move, with the Lagrange points it can jump between. They are kept as a text, so that a change of the speed or the limits reads no orbit again.
    endpointsText() {
      if (!this.flight || this.flight.mode !== 'route' || !this.flight.to) return '[]'
      const ends = this.routePlaces.filter((item) => isObject(item) && !item.unavailable).map(placeEndpoint).filter(({ family }) => ORBIT_FAMILIES.includes(family))

      return JSON.stringify([...ends, ...(this.useLagrange ? this.lagrangePoints.map(lagrangeEndpoint) : [])])
    },

    orbitEndpoints() {
      return this.endpoints
    },

    // Whether it is still open where the places of the route will be. Figures on their saved positions would be replaced a moment later. A read that failed leaves those standing, with its reason in the note on positions.
    readingOrbits() {
      return this.endpoints.length > 0 && this.positionState.loading
    },

    // Every place the route starts at, stops at, goes to and returns to.
    routePlaces() {
      const { origin, destination, returnTo, stops } = this.routeEnds

      return [origin, ...stops.map((stop) => stop.place), destination, returnTo]
    },

    hasStops() {
      return Boolean(this.flight) && this.flight.stops.length > 0
    },

    readingPlaces() {
      return this.routePlaces.some((item) => item && item.reading)
    },

    // What the places of the stops give, only while it was read from the save and for the race now open.
    services() {
      const { stopServices } = this

      return this.loadErrors.stopServices === null && stopServices && stopServices.database === this.database && stopServices.race === this.RaceID ? stopServices.services : null
    },

    // Whether the stops still wait for a read. One that failed leaves them unknown and says so with a Retry of its own.
    readingStops() {
      return this.flight.stops.length > 0 && ((!this.services && !this.loadErrors.stopServices) || !this.reserveRead || this.reserveRead.loading)
    },

    route() {
      return this.basis && this.flight && this.flight.mode === 'route' && this.flight.to ? this.routeWith(this.avoid) : null
    },

    evaluation() {
      const { basis, flight, route } = this

      if (!basis || !flight || (flight.mode === 'route' && (this.readingPlaces || this.readingStops || this.readingOrbits))) return null
      const { cruise, days, returnTo, limits } = flight

      return Object.freeze(withDoubt(evaluateDeployment(basis, { cruise, route, days, returnTo: flight.mode === 'days' ? returnTo : 'none', limits, services: this.services, reserves: this.reserveRead && this.reserveRead.ready ? this.reserveRead.reader : null })))
    },

    // Whether the figures are on their way. A read that failed says so with a Retry of its own.
    reading() {
      return Boolean(this.subject) && !this.evaluation && !this.held.length && !this.planLost && ![this.loadErrors.basisRead, this.placeProblem, this.unchecked && this.loadErrors.objectsRead].some(Boolean)
    },

    readingTiles() {
      return blankTiles('Reading')
    },

    waiting() {
      return isPending(this.evaluation)
    },

    // Why there are no figures ahead. A route the avoid settings cut off exists, so it is told apart from one nobody has explored.
    statusText() {
      const { status, reasons } = this.evaluation

      if (status === 'ok') return ''
      if (status === 'incomplete' && !reasons.length) return this.flight.mode === 'days' ? 'Enter a duration to see the figures ahead.' : 'Select a destination to see the figures ahead, or switch to a duration.'
      if (status === 'noroute' && this.avoid.active) {
        const open = this.routeWith(null)
        const barred = open.status === 'ok' ? [...new Set(open.plan.systems)].filter((id) => this.avoid.details[id]).map((id) => `${this.systemName(id)} (${this.avoid.details[id].reason})`) : []

        if (barred.length) return `The avoid settings keep the route out of ${nameList(barred)}.`
      }

      return `${nameList(reasons.map((text) => sentence(text).replace(/\.$/, '')), 4)}.`
    },

    notesText() {
      const { notes } = this.evaluation

      return notes.length ? `${nameList(notes.map((text) => sentence(text).replace(/\.$/, '')), 3)}.` : ''
    },

    halt() {
      return this.evaluation && this.evaluation.ships.length ? haltOf(this.evaluation) : null
    },

    // Why nothing is known past a point of the mission. What came before it stands.
    blindText() {
      const { blind } = this.evaluation

      return blind ? `${sentence(blind.reason).replace(/\.$/, '')}. ${blind.seconds > 0 ? `The figures after day ${this.count(blind.seconds / 86400, 1)}` : 'The figures ahead'} are unknown.` : ''
    },

    // From when on only the fuel of a tanker that may not be done carries the fleet.
    doubtText() {
      const { doubt } = this.evaluation

      return doubt ? `${sentence(doubt.reason).replace(/\.$/, '')}. Without all of that fuel ${doubt.ship.name} runs dry on day ${this.count(doubt.days, 1)}. From then on the supplies, clocks and months are unknown, and the fuel is at most the figure shown.` : ''
    },

    // Where and when the fleet is stranded and by which ship, then what the figures still stand for.
    stopText() {
      const { mission } = this.evaluation

      return [`${sentence(this.halt.reason).replace(/\.$/, '')}.${isMost(this.evaluation, 'fuel', this.halt.days.value) ? ' That is the latest day.' : ''}`, mission.mode === 'route' ? 'The duration, the arrivals and what the checklist requires are those of the planned mission. Figures at a place it does not reach are unknown.' : 'Clocks, supplies and deployment run on to the end of the duration.']
    },

    tiles() {
      return deploymentTiles(this.evaluation, { count: this.count, duration: this.duration, stock: (value, unit) => (value >= 1e6 ? `${this.count(value / 1e6, 2)} M ${unit}` : `${this.count(value)} ${unit}`) })
    },

    // ---- Links out ---------------------------------------------------------------------------------------------------

    routeLink() {
      const { mode, from, to, returnTo, stops } = this.flight
      const start = this.fleet ? place.fleet(this.fleet.FleetID) : from

      return mode === 'route' ? routeFinderLink({ start, to, returnTo, stops }) : null
    },

    routeSettings() {
      if (this.flight.mode !== 'route') return ''
      const { fleet } = this
      const on = AVOID_OPTIONS.filter(({ key }) => (key === 'avoidDanger' && fleet ? fleet.AvoidDanger : key === 'avoidAlien' && fleet ? fleet.AvoidAlienSystems : this[key])).map(({ label }) => label.charAt(0).toLowerCase() + label.slice(1))
      const points = this.useLagrange ? 'Lagrange points are used' : 'Lagrange points are not used'

      return `${fleet ? 'Movement settings of the fleet' : 'Settings of Route Finder'}: ${on.length ? nameList(on) : 'nothing is avoided'}. ${points}.${fleet ? ' Route Finder takes the stored speed of the fleet and not the cruise speed set here.' : ''}${this.basis && !this.basis.canTransit ? ' The ships cannot open a jump point, so only stabilised ones are used.' : ''}${this.order === 'time' ? ' Route Finder is set to the fastest time and this page takes the shortest way, so the two can differ.' : ''}${this.gatesOnly && this.basis && this.basis.canTransit ? ' Route Finder is set to stabilised jump points only, which is not used here, so the two can differ.' : ''}`
    },

    // The preferred supply base noted for the fleet in Fuel & Maintenance.
    support() {
      const { fleet } = this

      if (!fleet) return null
      const { loading, failed, error } = this.stationState

      if (failed) return { state: 'failed', name: fleet.FleetName, text: `The supply base of the fleet could not be read: ${error}.` }
      if (loading || !this.stationView) return { state: 'loading', name: fleet.FleetName, text: 'Reading the supply base of the fleet.' }
      const row = this.stationView.rows.find(({ key }) => key === fleet.FleetID)
      const base = row && row.intent && row.intent.base

      if (row && row.flags.overlap) return { state: 'review', name: fleet.FleetName, text: 'Several station notes name this fleet, so its supply base cannot be told.' }
      if (!base) return { state: 'none', name: fleet.FleetName, text: 'No supply base is noted for the fleet.' }
      if (base.verdict.state === 'held') return { state: 'held', name: base.row.name, text: `Supply base: ${base.row.name}, ${base.row.systemName}` }

      return { state: base.verdict.state, name: base.name, text: `Supply base: ${base.name}, ${base.verdict.state === 'gone' ? 'which is no longer in the save' : 'which has to be confirmed again'}` }
    },

    linkQuery() {
      return this.ready && this.work && !this.linked ? this.queryOf(this.work) : null
    },

    linkLabel() {
      return this.ready && this.work ? [this.subjectName, this.subjectNote && `(${this.subjectNote.toLowerCase()})`].filter(Boolean).join(' ') : ''
    },

    linkReady() {
      return this.ready && Boolean(this.work) && Boolean(this.linked) && (['fleet', 'class', null].includes(this.linked.type) || this.recordsReady)
    },

    // ---- Saved deployments -------------------------------------------------------------------------------------------

    plans() {
      return { ...readClassPlans(this.repository, this.scope, this.planContext), revision: this.recordRevision }
    },

    repository() {
      return this.records ? this.records.repository : null
    },

    // The records without their links checked, for the places they name.
    recordsRead() {
      return { ...readDeployments(this.repository, this.scope, null), revision: this.recordRevision }
    },

    recordObjects() {
      const { objectsRead } = this

      return this.loadErrors.objectsRead === null && objectsRead && isCurrentRead(this, objectsRead.stamp) ? objectsRead.objects : null
    },

    recordsReady() {
      return Boolean(this.records) && (!this.repository || Boolean(this.recordObjects))
    },

    deployments() {
      return { ...readDeployments(this.repository, this.scope, this.recordObjects), revision: this.recordRevision }
    },

    savedItems() {
      return this.deployments.entries.map(({ uuid, name, ahead, payload }) => ({ value: uuid, text: `${name} · ${[payload.names.subject, payload.names.alternative].filter(Boolean).join(': ')}${ahead ? ' (later save)' : ''}` }))
    },

    // The saved deployment the work was opened from, at the revision it was opened at, null for new work or one that has been deleted.
    entry() {
      const { record } = this.work
      const listed = record && this.deployments.entries.find(({ uuid }) => uuid === record.uuid)

      return listed ? { ...listed, revision: record.revision } : null
    },

    aheadEntry() {
      return this.deployments.entries.find(({ uuid }) => uuid === this.ahead) || (this.entry && this.entry.ahead ? this.entry : null)
    },

    dirty() {
      return textOf(this.work) !== this.work.opened || (Boolean(this.entry) && this.work.subject?.type === 'plan' && Boolean(this.work.record.alternativeName) && this.work.alternativeName !== this.work.record.alternativeName)
    },

    // Whether opening another mission would lose something typed: a change of a saved deployment, or stops, limits, clocks and stocks that no link gives back.
    unsaved() {
      const { limits, state, name, stops } = this.work
      // Stops that a duration or a cleared destination hides are in no record.
      const hidden = stops.length > this.stops.length

      return this.entry ? this.dirty || (hidden && JSON.stringify(stops) !== JSON.stringify(this.entry.stops)) : name.trim() !== '' || stops.length > 0 || JSON.stringify([limits, state]) !== JSON.stringify([BLANK.limits, BLANK.state])
    },

    unresolvedPlan() {
      return Boolean(this.planLost) || this.openIssues.some(({ type }) => type === 'plan')
    },

    // Why the deployment cannot be kept now, empty when it can.
    saveProblem() {
      if (this.loadErrors.objectsRead) return 'Cannot be saved: what the saved deployments name is not read.'
      if (!this.recordsReady) return 'The local records are being opened.'
      if (!this.repository) return 'Cannot be saved: no local records.'
      if (!this.scope) return 'Cannot be saved: the campaign is not known.'
      if (this.deployments.error) return 'Cannot be saved: the saved deployments cannot be read.'
      if (!this.subject) return 'Select what to deploy to save.'
      if (this.unresolvedPlan && !this.onRecord) return 'Select an available class alternative before saving.'
      const open = this.stops.findIndex(isOpenStay)

      if (open >= 0) return `State the days of stop ${open + 1} to save.`

      return this.work.name.trim() === '' ? 'Enter a deployment name to save.' : ''
    },

    stateText() {
      return this.saveProblem ? this.saveProblem : this.entry && this.entry.ahead ? 'Saved at a later game time' : this.entry ? (this.dirty ? 'Unsaved changes' : 'Saved') : 'Not saved'
    },

    // Where a copied address would lose something.
    linkNote() {
      return this.stops.length ? 'A link to this mission does not carry its stops.' : ''
    },

    recordNotice() {
      const { records, deployments, plans } = this

      return [records && records.error ? `The local records are not available (${records.error}), so a deployment cannot be saved.` : '', deployments.error ? `The saved deployments cannot be read (${deployments.error}).` : '', plans.error ? `The saved class plans cannot be read (${plans.error}).` : '', ...deployments.notes].filter(Boolean).join(' ')
    },
  },
  watch: {
    needsWork: {
      immediate: true,
      handler(needed) {
        if (needed) this.begin({ subject: this.firstSubject() })
      },
    },
    moved: {
      immediate: true,
      handler(subject) {
        if (subject) this.followRecord(subject)
      },
    },
    // An alternative that moved in its plan since the work was remembered is followed, as a link by its name is.
    planState: {
      immediate: true,
      handler(state) {
        if (!state || !state.applies) return
        this.edit({ subject: { ...this.work.subject, alternative: state.position }, alternativeName: state.name })
        this.message = state.text
      },
    },
    nameToKeep: {
      immediate: true,
      handler(name) {
        if (name) this.edit({ alternativeName: name })
      },
    },
    // A saved deployment picked while its links were being checked.
    recordsReady(ready) {
      if (ready && this.picked) this.pickSaved(this.picked)
    },
    flownText: {
      immediate: true,
      handler(text) {
        this.flown = text ? Object.freeze(JSON.parse(text)) : null
      },
    },
    flightText: {
      immediate: true,
      handler(text) {
        this.flight = text ? Object.freeze(JSON.parse(text)) : null
      },
    },
    endpointsText: {
      immediate: true,
      handler(text) {
        this.endpoints = Object.freeze(JSON.parse(text))
      },
    },
    placeKeys: {
      immediate: true,
      handler({ keys }) {
        this.lookUp(keys)
      },
    },
    // Another campaign or branch can have another ship and fleet under the same IDs.
    owner(now, before) {
      this.settleQuestions()
      if (JSON.stringify(now) !== JSON.stringify(before)) this.ship = null
    },
    database() {
      this.settleQuestions()
    },
    // Another subject has nothing to do with the ship of the link before.
    subjectKey() {
      if (this.linkedShip === null) this.ship = null
    },
    // A link names things of the race it was opened for.
    RaceID() {
      this.linked = null
    },
    linkReady() {
      this.openLinked()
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
    alternativeNameOf(subject) {
      if (!subject || subject.type !== 'plan') return null
      const entry = this.plans.entries.find((item) => item.uuid === subject.uuid)

      return entry?.payload.alternatives[subject.alternative - 1]?.name ?? null
    },
    namedPlace(key, kept) {
      if (!key || !isPlaceKey(key)) return null
      const item = this.placeOf(key)

      return item.unavailable && kept ? { ...item, name: kept } : item
    },

    routeWith(avoid) {
      return missionRoute(this.basis, { ...this.routeEnds, jumpPoints: this.namedJumpPoints, facts: this.positionRead, options: { order: this.routeOrder, lagrangePoints: this.useLagrange ? this.lagrangePoints : [], ...(avoid ? { canEnter: avoid.canEnter } : {}) } })
    },

    // The largest fleet that moves, so that the page opens on ships and not on an empty form.
    firstSubject() {
      const fleets = this.fleets.filter(({ Ships, ShippingLine }) => Ships > 0 && !(ShippingLine > 0))
      const moving = fleets.filter(({ Speed }) => Speed > 1)
      const largest = (moving.length ? moving : fleets).reduce((most, fleet) => (!most || fleet.Ships > most.Ships ? fleet : most), null)

      return largest && { type: 'fleet', id: largest.FleetID }
    },

    // A part at its default is left out, as a link that leaves it out opens it at its default.
    queryOf(work) {
      const { subject, from, to, days, returnTo, cruise } = payloadOf(work, this.subject)

      if (!subject) return {}
      const { type, id, uuid, alternative } = subject

      return linkTo.deployment({ ...(type === 'plan' ? { plan: uuid, alternative, name: work.alternativeName || this.planName || null } : { [type]: id }), ship: this.linkedShip, from, to, days, returnTo: returnTo === 'none' ? null : returnTo, cruise: cruise === 1 ? null : cruise }).query
    },

    // ---- Opening -----------------------------------------------------------------------------------------------------

    applyLink(query) {
      const mission = queryDeployment(query)

      if (!mission) return
      if (mission.problems.length) {
        this.linked = null
        this.message = `The link is not applied: ${mission.problems.join('; ')}.`
      } else {
        this.linked = { mission, query, type: mission.subject ? mission.subject.type : null }
        this.openLinked()
      }
    },

    // Opens the mission a link names, whole or not at all, once everything it names can be checked. The page's own mission is not opened again, which would lose what a link does not carry.
    async openLinked() {
      const { linked } = this

      if (!linked || !this.linkReady) return
      const { mission, query } = linked
      // A link that names no alternative or no ship is still one to the mission shown.
      const own = this.queryOf(this.work)
      const shown = (given) => ({ ...given, name: mission.name === null ? null : given.name, ship: null })

      if (sameQuery(shown(query), shown(own)) && (mission.ship === null || mission.ship === this.linkedShip)) {
        this.linked = null
        if (mission.ship === null) this.ship = null
        return
      }
      const keys = [mission.from, mission.to, mission.returnTo].filter((key) => key && isPlaceKey(key))

      await this.lookUp(keys)
      // Places that could not be read are read again by Retry, and the link waits for that.
      if (this.linked !== linked || !this.linkReady || keys.some((key) => this.placeOf(key).reading)) return
      const { database, GameID, RaceID } = this
      const standing = mission.ship === null ? null : await loadShipStanding(database, { GameID, RaceID }, { ship: mission.ship, fleet: mission.subject.id })

      if (this.linked !== linked || !this.linkReady || database !== this.database) return
      this.linked = null
      const plan = mission.subject && mission.subject.type === 'plan' ? planLinkState({ uuid: mission.subject.uuid, alternative: mission.subject.alternative, name: mission.name }, this.plans) : null
      const problem = plan && !plan.applies ? plan.text : [this.linkProblem(mission), standing && standing.state !== STANDING.HELD ? standing.text : ''].filter(Boolean).slice(0, 1).map((text) => `${text}.`).join('')

      if (problem) {
        this.message = `The link is not applied: ${problem}`
        return
      }
      const { from, to, days, returnTo, cruise } = mission
      const subject = plan ? { ...mission.subject, alternative: plan.position } : mission.subject
      const after = { ship: standing && { id: mission.ship, fleet: subject.id }, note: plan ? plan.text : '' }

      if (standing && sameQuery(shown(query), shown(own))) {
        this.ship = after.ship
        return
      }

      if (subject && subject.type === 'scenario') {
        const entry = this.deployments.entries.find(({ uuid }) => uuid === subject.uuid)
        const given = Object.fromEntries(Object.entries({ from, to, days, returnTo, cruise, mode: to !== null ? 'route' : days !== null ? 'days' : null }).filter(([, value]) => value !== null))

        if (entry.ahead) this.ahead = entry.uuid
        else {
          const saved = this.missionOf(entry)

          this.request(entry.name, { ...saved, ...given, stops: given.to && saved.to ? withDestination(saved.stops, saved.to, given.to) : saved.stops })
        }
        return
      }
      const patch = { from, to, days, mode: days !== null ? 'days' : 'route', returnTo: returnTo || 'none', stops: BLANK.stops, cruise: cruise || 1 }

      // Without a subject the link sets the mission of the ships already chosen. It has no stops, so over some it opens as new work, and the saved deployment keeps its own.
      const same = Boolean(subject) && !this.planLost && sameSubject(subject, this.subject)
      const alternativeName = subject && subject.type === 'plan' ? (plan ? plan.name : this.planName || null) : null

      if (!subject || same) {
        const { entry, work } = this
        const next = { ...work, ...patch, stopsTo: null, ...(entry ? { name: '', record: null } : {}), ...(subject && subject.type === 'plan' ? { alternativeName } : {}) }
        const note = entry ? (work.stops.length ? `The link has no stops, so its mission is open as a new deployment. ${entry.name} is kept as it was saved.` : `The link opens as a new deployment. ${entry.name} is kept as it was saved.`) : ''

        this.request('the mission of the link', next, note ? { ...after, note: [after.note, note].filter(Boolean).join(' ') } : after)
      } else this.request('the mission of the link', { ...patch, subject, ...(subject.type === 'plan' ? { alternativeName } : {}) }, after)
    },

    // What a link names that this save does not hold, or an empty text.
    linkProblem({ subject, from, to, returnTo }) {
      const places = Object.entries({ start: from, destination: to, 'place to return to': returnTo }).filter(([, key]) => key && isPlaceKey(key))
      const lost = places.find(([, key]) => this.placeOf(key).unavailable)

      if (subject && subject.type === 'fleet' && !this.fleetById.has(subject.id)) return `fleet ${subject.id} is not a fleet of the race in this save`
      if (subject && subject.type === 'class' && !this.planContext.classById.has(subject.id)) return `class ${subject.id} is not a class of the race in this save`
      if (subject && subject.type === 'scenario' && !this.deployments.entries.some(({ uuid }) => uuid === subject.uuid)) return 'its saved deployment is not among those of the race on this branch'
      if (from && !(subject ? isOwnSubject(subject) : this.isOwn)) return 'it names a start for a fleet, which starts where it is'

      return lost ? `the ${lost[0]} is not a place the race knows in this save` : ''
    },

    missionOf({ uuid, revision, subject, stops, payload: { name, cruise, from, to, days, returnTo, limits, state, names } }) {
      const alternativeName = subject.type === 'plan' ? names.alternative : null

      return { name, subject, alternativeName, cruise, from, to, days, mode: days === null ? 'route' : 'days', returnTo, stops, limits, state: state || NO_STATE, record: { uuid, revision, subject, alternativeName } }
    },

    request(name, mission, after) {
      if (!this.unsaved) return this.begin(mission, after)
      this.message = ''
      this.pending = { name, mission, after }
    },

    discard() {
      const { mission, after } = this.pending
      const { subject, alternativeName, record } = mission
      if (!record && subject?.type !== 'plan') return this.begin(mission, after)

      // A local record can change while the question is open. Never discard work for a stale destination.
      this.refreshRecords()
      if (record) {
        const entry = this.deployments.entries.find(({ uuid }) => uuid === record.uuid)
        if (!entry || entry.ahead || entry.revision !== record.revision) {
          this.pending = null
          this.message = 'The saved deployment changed or is no longer available. The current mission is still open.'
          return
        }

        return this.begin(mission, after)
      }
      const plan = planLinkState({ uuid: subject.uuid, alternative: subject.alternative, name: alternativeName }, this.plans)
      if (!plan.applies) {
        this.pending = null
        this.message = `The link is not applied: ${plan.text}`
        return
      }
      this.begin({ ...mission, subject: { ...subject, alternative: plan.position } }, { ...after, note: plan.text || after?.note })
    },

    // What comes with a link once its mission is open: the ship it is about, and what to say of its alternative.
    arrive({ ship = null, note = '' } = {}) {
      this.ship = ship
      if (note) this.message = note
    },

    begin(given, after) {
      const work = { ...BLANK, ...this.owner, ...given }
      const saved = work.record && this.deployments.entries.find(({ uuid }) => uuid === work.record.uuid)

      this.settleQuestions()
      this.opening += 1
      // A link can change a part of the saved deployment it opens.
      this.draft = Object.freeze({ ...work, opened: textOf(saved ? { ...work, ...this.missionOf(saved) } : work) })
      this.arrive(after)
    },

    // Names the alternative of the record by the place it has now, in the record of the work, in its saved text and, while the work is still on it, in the work itself. From then on the work flies what is picked.
    followRecord(subject) {
      const { record, opened } = this.work

      this.edit({ ...(this.onRecord ? { subject } : {}), alternativeName: this.work.alternativeName, record: { ...record, subject }, opened: JSON.stringify({ ...JSON.parse(opened), subject }) })
    },

    async retryPlaces() {
      await this.retryPlaceReads()
      this.openLinked()
    },

    // A fleet or place that took the ID of another is named beside the one that was meant.
    issueText({ type, id, name, status, text }) {
      if (type === 'plan' && status === 'missing') return `${name} of the class plan ${this.entry.payload.names.subject} is no longer saved.`
      if (status !== 'changed' || !['fleet', 'place'].includes(type)) return text
      const now = type === 'fleet' ? (this.fleetById.get(id) || {}).FleetName : this.placeOf(id).name

      return `The deployment was saved for ${name}. In this save its ID belongs to ${now === name ? 'another one of that name' : now}.`
    },

    settleQuestions() {
      this.picked = null
      this.pending = null
      this.conflict = false
      this.ahead = null
      this.message = ''
    },

    addStop(item) {
      this.keepPlace(item)
      this.edit({ stops: withStop(this.stops, item.key, this.work.to) })
    },

    // A change of the mission by its own controls. A stay at the destination goes with it, and stops whose destination was cleared belong to no other one.
    change(patch) {
      const { to, stops, stopsTo } = this.work

      if (!('to' in patch) || !stops.length) this.edit(patch)
      else if (patch.to === null) this.edit({ ...patch, stopsTo: to })
      else {
        const dropped = to === null && Boolean(stopsTo) && stopsTo !== patch.to
        const kept = dropped ? BLANK.stops : to === null ? stops : withDestination(stops, to, patch.to)
        const { name } = this.placeOf(to || stopsTo || patch.to)

        this.edit({ ...patch, stops: kept, stopsTo: null })
        if (dropped) this.message = `The stops of the mission to ${name} are removed with their destination.`
        else if (kept.length < stops.length) this.message = `The stay at ${name} is removed, because it is no longer the destination.`
      }
    },

    // Another subject has another name to be known by.
    edit(patch) {
      this.draft = Object.freeze({ ...this.work, ...('subject' in patch && !('alternativeName' in patch) ? { alternativeName: this.alternativeNameOf(patch.subject) } : {}), ...patch })
    },

    pickSaved(uuid) {
      const entry = this.deployments.entries.find((listed) => listed.uuid === uuid)

      if (!entry) return
      this.picked = uuid
      if (!entry.checked) return
      this.$nextTick(() => {
        this.picked = null
      })
      if (entry.ahead) this.ahead = uuid
      else this.request(entry.name, this.missionOf(entry))
    },

    // ---- Saving ------------------------------------------------------------------------------------------------------

    // Runs a write of the records and takes its answer only while the page still holds the work it was made for.
    async answer(write) {
      const { owner, database, opening } = this
      const outcome = await write(this.repository, this.scope)

      // The list of saved deployments changed whatever is open by now.
      this.recordRevision += 1

      return !this._isDestroyed && owner === this.owner && database === this.database && opening === this.opening ? outcome : null
    },

    async save({ asNew = false, overwrite = false, accept = false } = {}) {
      const { work, subject } = this
      const entry = asNew ? null : this.entry
      const savedSubject = entry && subject.type === 'plan' && this.onRecord && !accept ? entry.subject : subject
      const acceptPlan = Boolean(entry && savedSubject.type === 'plan' && !this.onRecord)
      const alternativeName = savedSubject.type === 'plan' ? (accept ? this.planName : work.alternativeName || this.planName) : null
      const outcome = await this.answer((repository, scope) => saveDeployment(repository, scope, this.recordObjects, { entry, payload: payloadOf(work, savedSubject), alternativeName, accept, acceptPlan, overwrite }))

      if (!outcome) return
      this.conflict = !outcome.ok && outcome.code === 'revision-conflict'
      this.message = outcome.ok || this.conflict ? '' : outcome.message
      if (outcome.ok) {
        const { uuid, revision } = outcome.record

        this.edit({ subject: savedSubject, record: { uuid, revision, subject: savedSubject, alternativeName }, opened: textOf({ ...work, subject: savedSubject }), alternativeName })
      }
    },

    reopen() {
      this.recordRevision += 1
      this.conflict = false
      const entry = this.deployments.entries.find(({ uuid }) => uuid === this.work.record.uuid)

      if (entry) this.begin(this.missionOf(entry))
      else {
        this.edit({ record: null, opened: '' })
        this.message = 'The saved deployment is no longer available. Its inputs stay on the page as unsaved work.'
      }
    },

    // The mission stays on the page as unsaved work.
    async remove() {
      const outcome = await this.answer((repository, scope) => deleteDeployment(repository, scope, this.entry))

      if (!outcome) return
      if (outcome.ok) this.edit({ record: null, opened: '' })
      else this.message = outcome.message
    },

    async move() {
      const fromPicker = Boolean(this.ahead)
      const target = this.aheadEntry
      const outcome = await this.answer((repository, scope) => moveDeployment(repository, scope, target))

      if (!outcome) return
      this.ahead = null
      if (!outcome.ok) this.message = outcome.message
      else if (fromPicker) this.pickSaved(target.uuid)
      else this.edit({ record: { ...this.work.record, revision: outcome.record.revision } })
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
    shippingLines: {
      get: tracked('shippingLines', async function () {
        return this.database && this.GameID && this.RaceID ? await loadShippingLineDesigns(this.database, { GameID: this.GameID, RaceID: this.RaceID }) : NO_SHIPPING_LINE_DESIGNS
      }),
      default: NO_SHIPPING_LINE_DESIGNS,
    },
    basisRead: {
      get: tracked('basisRead', async function () {
        const { flown, database, GameID, RaceID } = this

        if (!flown || !database || !GameID || !RaceID) return null
        const { subject, state } = flown
        const { generation } = this.$store.state.freshness
        const planned = subject.type === 'fleet' ? {} : { planContext: this.planContext, planEntries: subject.type === 'plan' ? this.plans.entries : [], state }

        if (planned.planContext === null) return null

        return Object.freeze({ key: JSON.stringify(flown), database, race: RaceID, basis: await loadDeploymentBasis(database, { GameID, RaceID }, subject, { generation, ...planned }) })
      }),
      default: null,
    },
    // Read once a mission has stops, and again only for another save or race.
    stopServices: {
      get: tracked('stopServices', async function () {
        const { database, GameID, RaceID, hasStops } = this

        return hasStops && database && GameID && RaceID ? Object.freeze({ database, race: RaceID, services: await loadMissionServices(database, { GameID, RaceID }) }) : null
      }),
      default: null,
    },
    records: {
      async get() {
        try {
          const records = await import('../utilities/scenario-records')

          registerClassPlans(records.registerAdapter)
          registerDeployments(records.registerAdapter)

          return Object.freeze({ repository: records.openScenarioRecords(), error: null })
        } catch (error) {
          return Object.freeze({ repository: null, error: error.message })
        }
      },
      default: null,
    },
    // What the links of the saved deployments are checked against, once every place they name is looked up.
    objectsRead: {
      get: tracked('objectsRead', async function () {
        const { database, GameID, RaceID, places, extraPlaces, plans } = this

        if (!database || !this.ready || !this.repository || this.placeKeys.keys.some((key) => this.placeOf(key).reading)) return null
        const stamp = beginRead(this, 'objectsRead')

        return Object.freeze({ stamp, objects: await loadDeploymentObjects(database, { GameID, RaceID }, { planEntries: plans.entries, places: [...places, ...Object.values(extraPlaces)] }) })
      }),
      default: null,
    },
  },
}
</script>

<style lang="scss">
.deployment-page {
  --plan-control-height: max(40px, 2.5rem);

  .v-input.v-text-field--outlined.v-input--dense > .v-input__control > .v-input__slot {
    min-height: var(--plan-control-height);

    .v-input__prepend-inner,
    .v-input__append-inner {
      margin-top: calc((var(--plan-control-height) - 24px) / 2);
    }
  }

  .deployment-page__head {
    row-gap: 12px;
  }

  .deployment-stops__table,
  .deployment-carriers__table {
    thead th {
      white-space: normal !important;
    }
  }

  [data-guide-host="toolbar"]:has(> .section-guide) > .deployment-page__bar,
  [data-guide-host="toolbar"]:has(> .section-guide) > .v-alert {
    flex: 1 1 100%;
  }

  .deployment-page__bar {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 12px;

    > .v-btn {
      height: var(--plan-control-height) !important;
    }
  }

  .deployment-page__saved {
    flex: 2 1 16rem;
    max-width: 36rem;
  }

  .deployment-page__saved input,
  .deployment-page__name input {
    text-overflow: ellipsis;
  }

  .deployment-page__name {
    flex: 1 1 200px;
    max-width: 320px;
  }

  .deployment-page__source {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 2px 20px;
  }

  // The margin of a section is the whole gap to the next one, inside the grid as after it.
  .deployment-page__sections > [class*='col-'] {
    padding-top: 0;
    padding-bottom: 0;
  }

  // Keeps the page from growing short under the field that is being filled in.
  .deployment-page__sections--reading {
    min-height: 100vh;
  }

  // Six tiles on one line from 1280 px.
  .deployment-page__tiles.stat-tiles--fit {
    grid-template-columns: repeat(auto-fit, minmax(calc(160px * var(--ae-font-scale)), 1fr));
  }
}
</style>
