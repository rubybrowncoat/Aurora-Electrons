<template>
  <v-card is="page-section" section="logistics.base-checklist" class="panel base-checklist" data-summary="Check what a prospective base gives a planned roster of ships and what it lacks, service by service." elevation="1" data-checklist-panel>
    <div class="panel-head">
      <span>Frontier base checklist<provenance-mark rule="baseChecklist.verdict" label /></span>
      <span v-if="checklist" class="d-flex align-center" data-checklist-shortfalls>
        <v-chip v-for="key in shortfallKeys" :key="key" x-small class="ml-1" :color="checklist.shortfalls[key] === true ? 'warning' : undefined" :text-color="checklist.shortfalls[key] === true ? 'white' : undefined" :data-checklist-shortfall="key" :data-state="shortfallState(key)">{{ shortfallWords[key] }}: {{ shortfallText(key) }}</v-chip>
      </span>
    </div>
    <section-guide topic="logistics.base-checklist" />
    <fuel-reserve-reader @reserves="reserveRead = $event" />
    <div v-if="readState.loading || readState.failed" class="px-4 py-2">
      <load-state :failed="readState.failed" :error="readState.error" :loading="readState.loading" @retry="retryReads" />
    </div>
    <template v-else>
      <div class="px-4 pt-2 base-checklist__form" data-checklist-pickers>
        <v-autocomplete v-model="recordId" :items="recordChoices" item-text="text" item-value="value" label="Kept checklist" dense outlined hide-details clearable class="base-checklist__wide" data-checklist-record />
        <v-autocomplete v-model="systemId" :items="systemChoices" item-text="text" item-value="value" label="System" dense outlined hide-details :disabled="Boolean(recordEntry)" class="base-checklist__wide" data-checklist-system />
        <v-autocomplete v-model="bodyId" :items="bodyChoices" item-text="text" item-value="value" label="Body" dense outlined hide-details :disabled="Boolean(recordEntry) || !systemId" :loading="bodiesLoading" class="base-checklist__wide" data-checklist-body />
      </div>
      <div v-if="recordEntry && !recordEntry.applied" class="px-4 pt-2 caption warning--text" data-checklist-not-applied>{{ recordEntry.ahead ? 'The checklist was kept at a later game time than this save.' : 'The body of this checklist is not shown to be the one it was kept for.' }}</div>

      <div class="px-4 pt-3 base-checklist__title">Roster</div>
      <div v-for="(line, index) in draft.roster" :key="line.id" class="px-4 pt-2 base-checklist__form" :data-checklist-line="index">
        <v-autocomplete v-model="line.classId" :items="classChoices" item-text="text" item-value="value" label="Ship class" dense outlined hide-details class="base-checklist__wide" />
        <v-text-field v-model.number="line.count" type="number" min="1" label="Ships" dense outlined hide-details class="base-checklist__narrow" />
        <v-btn x-small text color="error" @click="draft.roster.splice(index, 1)">Remove</v-btn>
      </div>
      <div v-for="line in droppedLines" :key="`dropped-${line.class.id}`" class="px-4 pt-1 caption warning--text" data-checklist-dropped>{{ line.count }} × {{ line.class.name }}: the class is not shown to be the one kept, so the line counts as not known; pick the class again to keep it.</div>
      <div class="px-4 pt-1">
        <v-btn x-small text color="primary" :disabled="draft.roster.length >= rosterLimit" data-checklist-add-line @click="draft.roster.push(lineOf(null, 1))">Add a class</v-btn>
      </div>

      <div class="px-4 pt-2 base-checklist__form" data-checklist-thresholds>
        <v-text-field v-model.number="draft.coveragePercent" type="number" label="Coverage asked (%)" dense outlined hide-details class="base-checklist__narrow" data-checklist-threshold="coverage" />
        <v-text-field v-model.number="draft.runwayYears" type="number" label="Supplies to last (years)" dense outlined hide-details class="base-checklist__narrow" data-checklist-threshold="runway" />
        <v-text-field v-model="draft.fuel" label="Fuel asked (L)" dense outlined hide-details clearable class="base-checklist__narrow" data-checklist-threshold="fuel" />
        <v-select v-model="draft.planned" :items="plannedItems" label="Planned services" multiple dense outlined hide-details class="base-checklist__wide" data-checklist-planned />
      </div>
      <div class="px-4 pt-2 base-checklist__form">
        <v-text-field v-model="draft.note" label="Note" :counter="noteLength" dense outlined hide-details class="base-checklist__note" data-checklist-note />
        <v-btn small depressed color="primary" :disabled="busy || !canSave" data-checklist-save @click="save(false)">{{ recordEntry ? 'Save changes' : 'Keep checklist' }}</v-btn>
        <v-btn v-if="recordEntry" small text color="error" :disabled="busy" data-checklist-delete @click="remove">Delete</v-btn>
      </div>
      <v-alert v-if="message" :type="messageType" outlined dense class="mx-4 mt-2" data-checklist-message>
        {{ message }}
        <v-btn v-if="conflict" x-small depressed color="warning" class="ml-2" :disabled="busy" data-checklist-overwrite @click="save(true)">Write over it</v-btn>
      </v-alert>
      <div v-if="checklistRecords && !records.repository" class="px-4 pt-2 caption text--secondary" data-checklist-no-repository>The scenario records are not available in this window, so a checklist is shown and not kept.</div>

      <div v-if="!body" class="px-4 py-3 caption text--secondary" data-checklist-empty>Pick a system and a body to check it as a base.</div>
      <div v-else-if="siteState.loading || siteState.failed" class="px-4 py-2">
        <load-state :failed="siteState.failed" :error="siteState.error" :loading="siteState.loading" @retry="retrySite" />
      </div>
      <template v-else-if="checklist">
        <div v-if="checklist.maintenance.noOverhauls" class="px-4 pt-3 caption warning--text" data-checklist-no-overhauls>Overhauls are switched off in this game: no ship draws upkeep or ages, so maintenance capacity is not needed for overhaul and the supplies are not drawn for upkeep. Damage repairs still draw supplies.</div>
        <v-simple-table dense class="mt-2" data-checklist-items>
          <thead>
            <tr><th>Item</th><th>State</th><th>Figures</th><th /></tr>
          </thead>
          <tbody>
            <tr v-for="item in itemRows" :key="item.key" :data-checklist-item="item.key" :data-state="item.state">
              <td class="font-weight-medium">{{ item.title }}</td>
              <td :class="stateClass(item.state)" data-checklist-cell="state">{{ stateWords[item.state] }}</td>
              <td class="caption" data-checklist-cell="figures">{{ item.figures }}</td>
              <td><page-link v-if="item.link" :to="item.link" :name="item.title" /></td>
            </tr>
          </tbody>
        </v-simple-table>
        <div class="px-4 pt-3 base-checklist__title">Services</div>
        <div class="px-4 pt-1" data-checklist-services>
          <span v-for="service in checklist.services" :key="service.key" class="mr-3 text-no-wrap" :data-checklist-service="service.key" :data-state="service.state">
            <v-chip x-small :color="service.state === 'present' ? 'success' : service.state === 'missing' ? 'warning' : undefined" :text-color="service.state === 'present' || service.state === 'missing' ? 'white' : undefined">{{ serviceWords[service.key] }}: {{ stateWords[service.state] }}</v-chip><page-link v-if="links[service.key]" :to="links[service.key]" :name="serviceWords[service.key]" class="ml-1" />
          </span>
        </div>
        <div class="px-4 pt-3 base-checklist__title">Minerals of maintenance supplies<page-link v-if="links.minerals" :to="links.minerals" name="Minerals" class="ml-1" /></div>
        <v-simple-table dense data-checklist-minerals>
          <thead>
            <tr><th>Mineral</th><th class="text-right">Deposit (t)</th><th class="text-right">Accessibility</th><th class="text-right">Stock at the base (t)</th></tr>
          </thead>
          <tbody>
            <tr v-for="mineral in checklist.minerals" :key="mineral.name" :data-checklist-mineral="mineral.name" :data-state="mineral.surveyed ? 'surveyed' : 'unsurveyed'">
              <td>{{ mineral.name }}</td>
              <td class="text-right" data-checklist-cell="deposit">{{ mineral.surveyed ? count(mineral.amount) : 'Not surveyed' }}</td>
              <td class="text-right">{{ mineral.surveyed ? share(mineral.accessibility) : unknownText }}</td>
              <td class="text-right">{{ checklist.located.length ? count(mineral.stock) : 'No colony' }}</td>
            </tr>
          </tbody>
        </v-simple-table>
        <div class="px-4 py-3 caption" data-checklist-dependencies>
          <div v-for="dependency in checklist.dependencies" :key="dependency.key" :data-checklist-dependency="dependency.key" :data-state="dependency.state">{{ dependencyWords[dependency.key][dependency.state] }}</div>
        </div>
      </template>
    </template>
  </v-card>
</template>

<script>
import { mapGetters } from 'vuex'

import LoadState from '../page/LoadState.vue'
import PageLink from '../page/PageLink.vue'
import ProvenanceMark from '../page/ProvenanceMark.vue'
import FuelReserveReader from '../page/FuelReserveReader.vue'
import SectionGuide from '../guide/SectionGuide.vue'
import PageSection from '../page/PageSection.vue'
import countFormat from '../../mixins/count-format'
import classLabels from '../../mixins/ship-class-label'
import { readRegistry } from '../../utilities/campaign'
import { campaignStorage } from '../../utilities/history'
import { branchLineage } from '../../utilities/history-milestones'
import { loadFormulaVersion } from '../../utilities/capabilities'
import { allLoaded, joinLabels, tracked } from '../../utilities/load-tracking'
import { compact } from '../../utilities/logistics'
import { UNKNOWN_TEXT, isKnownNumber } from '../../utilities/math'
import { loadYards } from '../../utilities/refits'
import { loadAvoidSystems } from '../../utilities/safe-routes'
import { loadStationBodies } from '../../utilities/fleet-stations'
import { MAX_COUNT, NOTE_LENGTH, ROSTER_LINES, SERVICE_KEYS, THRESHOLD_DEFAULTS, baseChecklist, baseColonies, deleteChecklist, itemLinks, loadBaseSite, loadChecklistClasses, readChecklists, registerBaseChecklists, rosterOf, saveChecklist, scopeOf } from '../../utilities/base-checklist'

// The reads of the panel and the words that name each when it fails.
const LABELS = {
  checklistClasses: 'the ship classes',
  checklistSystems: 'the systems with their danger and protection',
  checklistYards: 'the shipyards',
  checklistVersion: 'the save\'s schema',
}
const READ_KEYS = Object.keys(LABELS)
const SITE_LABELS = { checklistBodies: 'the bodies', checklistSite: 'the installations, deposits and recreational modules at the base' }
const SITE_KEYS = Object.keys(SITE_LABELS)

// The words of each state an item or a service can be in.
const STATE_WORDS = {
  met: 'Met',
  short: 'Short',
  unknown: 'Not known',
  'not-needed': 'Not needed',
  'not-set': 'No threshold set',
  'no-roster': 'No roster',
  fits: 'Fits',
  busy: 'Fits, every slipway working',
  'no-fit': 'Too large for every yard',
  none: 'No yard',
  present: 'Present',
  prospective: 'Prospective',
  missing: 'Missing',
  'no-danger': 'No danger known',
  outweighs: 'Protection outweighs the danger',
}

const SERVICE_WORDS = { maintenance: 'Maintenance', resupply: 'Resupply', refuel: 'Refuelling', ordnance: 'Ordnance transfer', repair: 'Repair yard', recreation: 'Shore leave' }

const SHORTFALL_WORDS = { maintenance: 'Maintenance', recreation: 'Shore leave', protection: 'Protection', supply: 'Supply' }

const DEPENDENCY_WORDS = {
  'msp-minerals': { none: 'No maintenance location here: maintenance supplies are made elsewhere and brought in.', local: 'Each mineral of maintenance supplies has a deposit on the body.', delivered: 'A mineral of maintenance supplies has no deposit on the body: its supplies depend on deliveries.', unknown: 'The race has not surveyed the body, so whether its supplies depend on deliveries is not known.' },
  fuel: { local: 'A colony at the base refines fuel.', delivered: 'No colony at the base refines fuel: its fuel depends on deliveries.' },
}

const blankDraft = () => ({ roster: [], coveragePercent: THRESHOLD_DEFAULTS.coverage * 100, runwayYears: THRESHOLD_DEFAULTS.runwayYears, fuel: null, planned: [], note: '' })

// A roster line of the form, with an id of its own that stays with it while lines before it are removed.
let lastLine = 0
const lineOf = (classId, count) => ({ id: ++lastLine, classId, count })

// A threshold field as a number, null when it is left blank: a blank field sets no threshold, never one of 0.
const fieldValue = (value) => (value === null || value === undefined || String(value).trim() === '' ? null : Number(value))

const messageOf = (error) => (error && error.message ? error.message : String(error))

// The frontier support checklist of a prospective base (utilities/base-checklist.js). The host passes what the Logistics page has read of the colonies, the maintenance locations and ships, the No Overhauls option and the supplied output under incoming minerals; the panel reads the classes, the systems, the yards and the site of the picked body itself, and keeps the roster and thresholds in the scenario repository.
export default {
  name: 'BaseChecklist',
  components: { FuelReserveReader, LoadState, PageLink, PageSection, ProvenanceMark, SectionGuide },
  mixins: [classLabels, countFormat],
  props: {
    colonies: { type: Array, required: true },
    locations: { type: Array, required: true },
    ships: { type: Array, required: true },
    noOverhauls: { type: Boolean, default: null },
    // The page's supplied output of the colonies under incoming minerals over `years`, null while it is not in.
    supplied: { type: Array, default: null },
    years: { type: Number, default: 1 },
  },
  data() {
    return {
      loadErrors: {},
      recordId: null,
      systemId: null,
      bodyId: null,
      draft: blankDraft(),
      reserveRead: null,
      revision: 0,
      busy: false,
      message: '',
      messageType: 'info',
      conflict: false,
      rosterLimit: ROSTER_LINES,
      noteLength: NOTE_LENGTH,
      unknownText: UNKNOWN_TEXT,
      stateWords: STATE_WORDS,
      serviceWords: SERVICE_WORDS,
      shortfallWords: SHORTFALL_WORDS,
      dependencyWords: DEPENDENCY_WORDS,
      shortfallKeys: Object.keys(SHORTFALL_WORDS),
      plannedItems: SERVICE_KEYS.map((key) => ({ value: key, text: SERVICE_WORDS[key] })),
    }
  },
  computed: {
    ...mapGetters(['config', 'database', 'GameID', 'GameTime', 'RaceID']),

    readState() {
      return this.stateOf(READ_KEYS, LABELS)
    },

    siteState() {
      return this.stateOf(SITE_KEYS, SITE_LABELS)
    },

    bodiesLoading() {
      return this.loadErrors.checklistBodies === undefined
    },

    resolved() {
      return this.$store.getters['history/campaign']
    },

    scope() {
      return scopeOf({ campaign: this.resolved, RaceID: this.RaceID, gameTime: this.GameTime })
    },

    // The branches of the open campaign as the registry holds them, for telling whether a link made on another branch names the same object here; null when the registry cannot be read.
    branches() {
      // eslint-disable-next-line no-unused-expressions
      this.$store.state.history.revision

      if (!this.resolved) {
        return null
      }

      try {
        return branchLineage(readRegistry(campaignStorage(this.config)).campaigns[this.resolved.campaignId])
      } catch (error) {
        return null
      }
    },

    // What the links are checked against: the bodies and classes of the open save for the race shown, with its campaign and branch; null while they are not read.
    context() {
      if (!this.checklistClasses || !this.checklistBodies || !this.resolved || !this.scope) {
        return null
      }

      return { objects: { body: this.checklistBodies, class: this.checklistClasses }, GameID: this.GameID, RaceID: this.RaceID, campaignId: this.resolved.campaignId, branchId: this.resolved.branchId, branches: this.branches }
    },

    records() {
      return this.checklistRecords || { repository: null, error: null }
    },

    read() {
      // eslint-disable-next-line no-unused-expressions
      this.revision + this.$store.state.history.revision

      return readChecklists(this.records.repository, this.scope, this.context)
    },

    recordChoices() {
      return this.read.entries.map((entry) => ({ value: entry.uuid, text: `${entry.base.name}${entry.base.systemName ? ` · ${entry.base.systemName}` : ''}` }))
    },

    recordEntry() {
      return this.read.entries.find((entry) => entry.uuid === this.recordId) || null
    },

    // The lines of the kept checklist whose class is not held: they stay unknown until the class is picked again.
    droppedLines() {
      return this.recordEntry ? this.recordEntry.roster.filter((line) => !line.class.row && !this.draft.roster.some((draft) => draft.classId === line.class.id)) : []
    },

    systemChoices() {
      return (this.checklistSystems || []).map((system) => ({ value: system.SystemID, text: system.Name })).sort((a, b) => a.text.localeCompare(b.text))
    },

    bodyChoices() {
      return this.checklistBodies ? [...this.checklistBodies.values()].filter((row) => row.systemId === this.systemId).sort((a, b) => a.name.localeCompare(b.name)).map((row) => ({ value: row.id, text: row.name })) : []
    },

    classChoices() {
      return this.checklistClasses ? [...this.checklistClasses.values()].map((row) => ({ value: row.id, text: `${this.shipClassLabel(row.name, row.id)}${isKnownNumber(row.sizeHS) ? ` · ${compact(row.sizeHS * 50)} t` : ''}` })) : []
    },

    body() {
      return this.checklistBodies && this.bodyId ? this.checklistBodies.get(this.bodyId) || null : null
    },

    // The roster as the checklist takes it: the draft's lines with a class, a line of a class that is not in the save unknown, and the kept lines whose class is not held, unknown.
    roster() {
      const classes = this.checklistClasses || new Map()
      const picked = this.draft.roster.filter((line) => line.classId !== null && Number.isInteger(line.count) && line.count >= 1 && line.count <= MAX_COUNT).map((line) => {
        const row = classes.get(line.classId) || null

        return { classId: line.classId, name: row ? row.name : '', count: line.count, cls: row }
      })
      const dropped = this.recordEntry ? rosterOf(this.recordEntry).filter((line) => !line.cls && this.droppedLines.some((old) => old.class.id === line.classId)) : []

      return [...picked, ...dropped]
    },

    thresholds() {
      const coverage = fieldValue(this.draft.coveragePercent)

      return { coverage: coverage === null ? null : coverage / 100, runwayYears: fieldValue(this.draft.runwayYears), fuel: fieldValue(this.draft.fuel) }
    },

    canSave() {
      return Boolean(this.records.repository && this.scope && this.context && this.body && (this.recordEntry || !this.read.entries.some((entry) => entry.base.id === this.body.id)))
    },

    checklist() {
      if (!this.body || this.readState.loading || this.readState.failed || this.siteState.loading || this.siteState.failed || !this.checklistSite || this.checklistSite.bodyId !== this.body.id) {
        return null
      }

      const reserves = this.reserveRead && this.reserveRead.ready ? this.reserveRead.reader : null
      const economicModifier = this.colonies.length ? this.colonies[0].EconomicProdModifier : null

      return baseChecklist({ body: this.body, roster: this.roster, thresholds: this.thresholds, planned: this.draft.planned, colonies: this.colonies, locations: this.locations, ships: this.ships, noOverhauls: this.noOverhauls, economicModifier, supplied: this.supplied, years: this.years, reserves, site: this.checklistSite.site, yards: this.checklistYards, system: (this.checklistSystems || []).find((system) => system.SystemID === this.body.systemId) || null, version: this.checklistVersion })
    },

    links() {
      const colonyId = this.checklist && this.checklist.located.length ? this.checklist.located[0] : null

      return itemLinks({ body: this.body, colonyId, largestId: this.checklist && this.checklist.repair.largest ? this.checklist.repair.largest.id : null })
    },

    itemRows() {
      const list = this.checklist
      const { maintenance, supplies, fuel, repair, recreation, protection } = list
      const percent = (value) => (isKnownNumber(value) ? `${Math.round(value * 100)}%` : UNKNOWN_TEXT)

      return [
        { key: 'maintenance', title: 'Maintenance capacity', state: maintenance.state, figures: `${this.tons(maintenance.capacity)} capacity for ${this.tons(maintenance.existing)} there and ${this.tons(maintenance.roster)} of roster (${this.count(list.roster.ships)} ships${list.roster.unknown ? `, ${list.roster.unknown} lines not known` : ''}); coverage ${percent(maintenance.coverage)}${maintenance.threshold === null ? '' : ` of ${percent(maintenance.threshold)} asked`}${maintenance.short > 0 ? `; ${this.tons(maintenance.short)} short` : ''}`, link: this.links.maintenance },
        { key: 'repair', title: 'Repair of the largest ship', state: repair.state, figures: repair.largest ? `${this.shipClassLabel(repair.largest.name, repair.largest.id)}, ${this.tons(repair.largest.sizeHS * 50)}; ${this.count(repair.yards.length)} ${repair.yards.length === 1 ? 'yard' : 'yards'} at the base` : repair.state === 'unknown' ? 'A class of the roster is not known' : '', link: this.links.repair },
        { key: 'supplies', title: 'Maintenance supplies', state: supplies.state, figures: `${this.msp(supplies.usable)} above reserves (${this.msp(supplies.kept)} kept back); made ${this.msp(supplies.production)}/yr ${supplies.basis === 'incoming' ? 'with incoming minerals' : 'from stocked minerals'}, used ${this.msp(supplies.upkeep)}/yr; lasts ${supplies.runway === Infinity ? 'without running out' : this.yearsText(supplies.runway)}${supplies.threshold === null ? '' : ` of ${this.yearsText(supplies.threshold)} asked`}`, link: this.links.supplies },
        { key: 'fuel', title: 'Fuel', state: fuel.state, figures: `${this.litres(fuel.usable)} above reserves (${this.litres(fuel.kept)} kept back)${fuel.threshold === null ? '' : ` of ${this.litres(fuel.threshold)} asked`}`, link: this.links.fuel },
        { key: 'recreation', title: 'Shore leave', state: recreation.needed === false ? 'not-needed' : recreation.state, figures: `${this.count(recreation.colonies.length)} populated ${recreation.colonies.length === 1 ? 'colony' : 'colonies'}, ${this.count(recreation.fleets.length)} ${recreation.fleets.length === 1 ? 'fleet' : 'fleets'} with a recreational module`, link: this.links.recreation },
        { key: 'protection', title: 'Known protection', state: protection.state, figures: `Danger rating ${isKnownNumber(protection.danger) ? this.count(protection.danger) : UNKNOWN_TEXT}; with the roster (prospective): ${STATE_WORDS[protection.withRoster]}`, link: this.links.protection },
      ]
    },
  },
  watch: {
    // A kept checklist picked: its body, roster, thresholds and plans go into the form.
    recordId() {
      const entry = this.recordEntry

      this.message = ''
      this.conflict = false

      if (!entry) {
        this.draft = blankDraft()

        return
      }

      this.systemId = entry.base.systemId
      this.bodyId = entry.base.id
      this.draft = { roster: entry.roster.filter((line) => line.class.row).map((line) => lineOf(line.class.id, line.count)), coveragePercent: entry.thresholds.coverage === null ? null : entry.thresholds.coverage * 100, runwayYears: entry.thresholds.runwayYears, fuel: entry.thresholds.fuel, planned: [...entry.planned], note: entry.note }
    },

    systemId(value, old) {
      if (old !== null && value !== old && !this.recordEntry) {
        this.bodyId = null
      }
    },
  },
  methods: {
    stateOf(keys, labels) {
      const failed = keys.filter((key) => this.loadErrors[key])

      return { loading: failed.length === 0 && !allLoaded(this.loadErrors, keys), failed: joinLabels(failed.map((key) => labels[key])), error: failed.length ? this.loadErrors[failed[0]] : '' }
    },

    retryReads() {
      READ_KEYS.filter((key) => this.loadErrors[key]).forEach((key) => this.$asyncComputed[key].update())
    },

    retrySite() {
      SITE_KEYS.filter((key) => this.loadErrors[key]).forEach((key) => this.$asyncComputed[key].update())
    },

    shortfallState(key) {
      const value = this.checklist.shortfalls[key]

      return value === true ? 'short' : value === false ? 'clear' : 'unknown'
    },

    shortfallText(key) {
      return { short: 'short', clear: 'clear', unknown: 'not known' }[this.shortfallState(key)]
    },

    stateClass(state) {
      return state === 'short' || state === 'no-fit' || state === 'none' || state === 'missing' ? 'warning--text' : state === 'unknown' ? 'text--secondary' : ''
    },

    tons(value) {
      return isKnownNumber(value) ? `${compact(value)} t` : UNKNOWN_TEXT
    },

    msp(value) {
      return isKnownNumber(value) ? `${this.count(value)} MSP` : UNKNOWN_TEXT
    },

    litres(value) {
      return isKnownNumber(value) ? `${compact(value)} L` : UNKNOWN_TEXT
    },

    // A share from 0 to 1 as a whole percent.
    share(value) {
      return isKnownNumber(value) ? `${Math.round(value * 100)}%` : UNKNOWN_TEXT
    },

    lineOf(classId, count) {
      return lineOf(classId, count)
    },

    yearsText(value) {
      return isKnownNumber(value) ? `${this.count(value, 1)} y` : UNKNOWN_TEXT
    },

    async save(overwrite) {
      this.busy = true

      try {
        const roster = this.draft.roster.filter((line) => line.classId !== null).map((line) => ({ classId: line.classId, count: Number(line.count) }))
        const common = { roster, thresholds: this.thresholds, planned: this.draft.planned, note: this.draft.note, context: this.context, overwrite }
        const result = await saveChecklist(this.records.repository, this.scope, this.recordEntry ? { ...common, entry: this.recordEntry } : { ...common, body: this.body })

        this.conflict = !result.ok && result.code === 'revision-conflict'
        this.message = result.ok ? 'The checklist is kept.' : this.conflict ? 'The checklist was changed elsewhere after it was opened here.' : result.message
        this.messageType = result.ok ? 'success' : 'warning'

        if (result.ok) {
          this.revision += 1
          this.recordId = result.record.uuid
        }
      } finally {
        this.busy = false
      }
    },

    async remove() {
      this.busy = true

      try {
        const result = await deleteChecklist(this.records.repository, this.scope, this.recordEntry)

        this.message = result.ok ? 'The checklist is deleted.' : result.message
        this.messageType = result.ok ? 'success' : 'warning'

        if (result.ok) {
          this.revision += 1
          this.recordId = null
        }
      } finally {
        this.busy = false
      }
    },
  },
  asyncComputed: {
    // The repository of scenario records, loaded with the panel: its module needs the app's settings store, so a page that is read without it still loads.
    checklistRecords: {
      async get() {
        try {
          const records = await import('../../utilities/scenario-records')

          registerBaseChecklists(records.registerAdapter)

          return Object.freeze({ repository: records.openScenarioRecords(), error: null })
        } catch (error) {
          return Object.freeze({ repository: null, error: messageOf(error) })
        }
      },
      default: null,
    },
    checklistClasses: {
      get: tracked('checklistClasses', async function () {
        if (!this.database || !this.GameID || !this.RaceID) {
          return null
        }

        return await loadChecklistClasses(this.database, { GameID: this.GameID, RaceID: this.RaceID })
      }),
      default: null,
    },
    // The known systems with their danger rating and the protection of the race's ships there.
    checklistSystems: {
      get: tracked('checklistSystems', async function () {
        if (!this.database || !this.GameID || !this.RaceID) {
          return null
        }

        return await loadAvoidSystems(this.database, { GameID: this.GameID, RaceID: this.RaceID })
      }),
      default: null,
    },
    checklistYards: {
      get: tracked('checklistYards', async function () {
        if (!this.database || !this.GameID || !this.RaceID) {
          return []
        }

        return await loadYards(this.database, { GameID: this.GameID, RaceID: this.RaceID })
      }),
      default: [],
    },
    checklistVersion: {
      get: tracked('checklistVersion', async function () {
        if (!this.database) {
          return null
        }

        return await loadFormulaVersion(this.database)
      }),
      default: null,
    },
    // The bodies of the picked system and those the kept checklists name.
    checklistBodies: {
      get: tracked('checklistBodies', async function () {
        const { database, GameID, RaceID, systemId } = this
        const bodyIds = this.checklistRecords && this.checklistRecords.repository && this.scope ? readChecklists(this.checklistRecords.repository, this.scope, null).entries.map((entry) => entry.base.id) : []

        if (!database || !GameID || !RaceID) {
          return null
        }

        return await loadStationBodies(database, { GameID, RaceID, bodyIds, systemId: Number.isInteger(systemId) ? systemId : null })
      }),
      default: null,
    },
    // The installations, queued installations, deposits and recreational modules at the picked body.
    checklistSite: {
      get: tracked('checklistSite', async function () {
        const { database, GameID, RaceID } = this
        const body = this.body

        if (!database || !GameID || !RaceID || !body) {
          return null
        }

        const colonyIds = baseColonies(body, this.colonies).map((colony) => colony.PopulationID)

        return Object.freeze({ bodyId: body.id, site: await loadBaseSite(database, { GameID, RaceID, bodyId: body.id, colonyIds }) })
      }),
      default: null,
    },
  },
}
</script>

<style lang="scss">
.base-checklist {
  .base-checklist__form {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 8px;
  }

  .base-checklist__wide {
    flex: 1 1 220px;
    max-width: 360px;
  }

  .base-checklist__narrow {
    flex: 0 1 160px;
  }

  .base-checklist__note {
    flex: 1 1 320px;
  }

  .base-checklist__title {
    font-weight: 500;
  }

  td {
    font-variant-numeric: tabular-nums;
  }
}
</style>
