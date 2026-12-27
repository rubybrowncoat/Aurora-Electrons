<template>
  <v-card is="page-section" section="logistics.harvester-sizing" class="panel harvester-sizing" data-summary="Size a fleet of one saved harvester class at one gas giant against a yearly fuel demand, with the storage its surplus fills." elevation="1" data-sizing-panel>
    <div class="panel-head">
      <span>Harvester fleet sizing<provenance-mark rule="logistics.harvesterSizing" label /></span>
      <v-chip v-if="sizing" small :color="sizing.conditions.length ? 'warning' : undefined" :outlined="Boolean(sizing.conditions.length)" data-sizing-chip>{{ sizing.status === 'infeasible' ? 'No output' : sizing.conditions.length ? 'Conditional' : 'Sized' }}</v-chip>
    </div>
    <section-guide topic="logistics.sizing" />
    <div v-guide-anchor="'logistics.sizing.inputs'" class="panel-body d-flex flex-wrap align-center sizing-controls">
      <v-autocomplete v-model="classId" :items="classChoices" item-text="text" item-value="value" label="Harvester class" dense outlined hide-details clearable class="sizing-pick" data-sizing-class />
      <v-autocomplete v-model="bodyId" :items="bodyChoices" item-text="text" item-value="value" label="Gas giant" dense outlined hide-details clearable class="sizing-pick" data-sizing-body />
      <v-text-field v-model="demandText" label="Demand (L/yr)" :placeholder="demandPlaceholder" type="number" min="0" dense outlined hide-details clearable class="sizing-number" data-sizing-demand />
      <v-text-field v-model="storageText" label="Storage room (L)" placeholder="0" type="number" min="0" dense outlined hide-details clearable class="sizing-number" data-sizing-storage />
      <v-text-field v-model="bonusText" label="Mining bonus" placeholder="1" type="number" min="0" step="0.05" dense outlined hide-details clearable class="sizing-small" data-sizing-bonus />
      <v-text-field v-model="countText" label="Harvesters" placeholder="Size" type="number" min="0" step="1" dense outlined hide-details clearable class="sizing-small" data-sizing-count />
      <v-text-field v-if="hidden" v-model="accessibilityText" label="Accessibility" placeholder="1" type="number" min="0" step="0.1" dense outlined hide-details clearable class="sizing-small" data-sizing-accessibility />
    </div>
    <div class="px-4">
      <load-state :failed="readState.failed" :error="readState.error" :loading="readState.loading" @retry="retryReads" />
    </div>
    <div v-if="readState.ready && !classChoices.length" class="px-4 pb-3 caption text--secondary" data-sizing-none>The race has no class with a harvester module.</div>
    <div v-else-if="readState.ready && !sizing" class="px-4 pb-3 caption text--secondary" data-sizing-empty>{{ cls && body && demandValue === null ? 'The fuel burn is not known: enter a demand to size a fleet.' : 'Pick a harvester class and a gas giant to size a fleet.' }}</div>
    <div v-else-if="sizing" v-guide-anchor="'logistics.sizing.results'" class="px-4 pb-3" :data-sizing-status="sizing.status">
      <div v-if="sizing.status === 'infeasible'" class="caption warning--text mb-2" data-sizing-infeasible>No fleet of this class meets any demand here: {{ reasonsText }}.</div>
      <v-simple-table dense class="sizing-figures">
        <tbody>
          <tr v-for="row in figures" :key="row.key" :data-sizing-figure="row.key">
            <td class="text--secondary">{{ row.label }}</td>
            <td class="text-no-wrap font-weight-medium" :data-sizing-value="row.key"><provenance-mark v-if="row.hidden" :result="row.hidden" class="unlearnt" label data-unlearnt /><template v-else>{{ row.value }}</template></td>
            <td class="caption text--secondary">{{ row.note }}</td>
          </tr>
        </tbody>
      </v-simple-table>
      <div v-for="code in sizing.conditions" :key="code" class="caption warning--text mt-1" :data-sizing-condition="code">{{ words[code] }}</div>
    </div>
  </v-card>
</template>

<script>
import { mapGetters } from 'vuex'
import classLabels from '../../mixins/ship-class-label'

import SectionGuide from '../guide/SectionGuide.vue'
import LoadState from '../page/LoadState.vue'
import ProvenanceMark from '../page/ProvenanceMark.vue'
import PageSection from '../page/PageSection.vue'
import persistedView from '../../mixins/persisted-view'
import { systemBodyName } from '../../utilities/aurora'
import { allLoaded, joinLabels, tracked } from '../../utilities/load-tracking'
import { LITRES_PER_TON, SIZING_WORDS, compact, harvesterSizing, loadSizingBodies, loadSizingClasses, loadSizingRates } from '../../utilities/logistics'
import { UNKNOWN_TEXT, isKnownNumber, roundToDecimal } from '../../utilities/math'

// The reads of the panel and the words that name each when it fails.
const LABELS = {
  sizingClasses: 'the harvester classes',
  sizingBodies: 'the gas giants',
  sizingRates: 'the racial fuel production rate and the construction cycle',
}
const INPUTS = Object.keys(LABELS)

// What holds one harvester's output, and the fuel over the horizon.
const HELD_WORDS = { rate: 'at its full rate', tanks: 'held to its tanks, emptied once per construction cycle', 'transfer rate': 'held to its class refuelling rate' }
const LIMIT_WORDS = { rate: 'the fleet\'s full output', storage: 'held to the storage room and the demand drawn from it', deposit: 'held to the Sorium left in the deposit' }

// A number typed in a field, null when blank or not a number of 0 or more.
const fieldNumber = (text) => {
  const value = text === null || text === undefined || String(text).trim() === '' ? null : Number(text)

  return isKnownNumber(value) && value >= 0 ? value : null
}

// The sizing of a harvester fleet against a fuel demand (utilities/logistics.js `harvesterSizing`), on the Fuel view of the Logistics page. `harvesters` are the rows of the page's harvester report for one year (their rate draws on the deposit of the body they are at), `totals` the fuel totals of the page's balance (the demand's default and what the race already makes), `horizon` the years of the harvesters' horizon.
export default {
  name: 'HarvesterSizing',
  components: { LoadState, PageSection, ProvenanceMark, SectionGuide },
  mixins: [
    classLabels,
    persistedView({
      classId: { key: 'logisticsSizingClass', default: null, scope: 'race', valid: (value) => value === null || Number.isInteger(value) },
      bodyId: { key: 'logisticsSizingBody', default: null, scope: 'race', valid: (value) => value === null || Number.isInteger(value) },
    }),
  ],
  props: {
    harvesters: { type: Array, default: () => [] },
    totals: { type: Object, required: true },
    horizon: { type: Number, default: 1 },
  },
  data() {
    return {
      loadErrors: {},
      words: SIZING_WORDS,
      demandText: null,
      storageText: null,
      bonusText: null,
      countText: null,
      accessibilityText: null,
    }
  },
  computed: {
    ...mapGetters(['database', 'GameID', 'RaceID']),

    readState() {
      const failed = INPUTS.filter((key) => this.loadErrors[key])
      const ready = allLoaded(this.loadErrors, INPUTS)

      return { ready, loading: failed.length === 0 && !ready, failed: joinLabels(failed.map((key) => LABELS[key])), error: failed.length ? this.loadErrors[failed[0]] : '' }
    },

    classChoices() {
      return (this.sizingClasses || []).map((cls) => ({ value: cls.ShipClassID, text: `${this.shipClassLabel(cls.ClassName, cls.ShipClassID)} (${cls.Modules} ${cls.Modules === 1 ? 'module' : 'modules'})${cls.Obsolete ? ', obsolete' : ''}` }))
    },

    bodyChoices() {
      return (this.sizingBodies || []).map((body) => ({ value: body.SystemBodyID, text: `${body.SystemName} · ${systemBodyName(body, { Name: body.SystemName })}${body.Surveyed ? (body.SoriumAmount > 0 ? ` · ${compact(body.SoriumAmount)} t at ${roundToDecimal(body.SoriumAccessibility, 2)}` : ' · no Sorium') : ' · Not learnt'}` }))
    },

    cls() {
      return (this.sizingClasses || []).find((cls) => cls.ShipClassID === this.classId) || null
    },

    body() {
      return (this.sizingBodies || []).find((body) => body.SystemBodyID === this.bodyId) || null
    },

    // A body the race has not surveyed hides its deposit from the race.
    hidden() {
      return Boolean(this.body) && !this.body.Surveyed
    },

    // What the race already makes in a year: the refineries and the harvesters' fuel that fits; unknown when a part is not counted.
    made() {
      const totals = this.totals

      return { litres: (isKnownNumber(totals.refineries) ? totals.refineries : 0) + (totals.harvestersKnown || 0), unknown: !isKnownNumber(totals.refineries) || totals.refineriesUnknown > 0 || totals.harvestersUnknown > 0 || Boolean(totals.productionAtLeast) }
    },

    // The lifetime-average burn of the fuel balance, null when it is not known.
    demandDefault() {
      return isKnownNumber(this.totals.lifetime) ? this.totals.lifetime : null
    },

    demandPlaceholder() {
      return this.demandDefault === null ? '' : String(Math.round(this.demandDefault))
    },

    // The demand sized against: the one entered, else the lifetime-average burn; null when neither is known.
    demandValue() {
      const entered = fieldNumber(this.demandText)

      return entered === null ? this.demandDefault : entered
    },

    // What the harvesters already at the body take from its deposit: `litres` a year from those whose rate is known, and `unknown` how many draw on it at a rate that is not known. A harvester draws when it works, or when its fleet drains it with full tanks.
    existing() {
      const here = this.harvesters.filter((row) => row.SystemBodyID === this.bodyId && (row.idle === null || row.drained || row.unknown))

      return { litres: here.filter((row) => !row.unknown && isKnownNumber(row.perYear)).reduce((sum, row) => sum + row.perYear, 0), unknown: here.filter((row) => row.unknown || !isKnownNumber(row.perYear)).length }
    },

    sizing() {
      if (!this.cls || !this.body || !this.sizingRates || this.demandValue === null) {
        return null
      }

      const bonus = fieldNumber(this.bonusText)
      const accessibility = fieldNumber(this.accessibilityText)

      return harvesterSizing({
        cls: this.cls,
        racialRate: this.sizingRates.FuelProduction,
        bonus: bonus === null ? 1 : bonus,
        deposit: this.body.Surveyed ? { litres: this.body.SoriumAmount * LITRES_PER_TON, accessibility: this.body.SoriumAccessibility } : { litres: null, accessibility: null },
        accessibility: accessibility === null ? 1 : accessibility,
        demand: this.demandValue,
        made: this.made,
        storage: fieldNumber(this.storageText) || 0,
        existing: this.existing.litres,
        existingUnknown: this.existing.unknown,
        cycleSeconds: this.sizingRates.CycleSeconds,
        horizon: this.horizon,
        count: fieldNumber(this.countText) === null ? null : Math.floor(fieldNumber(this.countText)),
      })
    },

    reasonsText() {
      return this.sizing.reasons.map((code) => SIZING_WORDS[code].toLowerCase()).join('; ')
    },

    figures() {
      const s = this.sizing
      const infeasible = s.status === 'infeasible'
      const counted = fieldNumber(this.countText) !== null

      return [
        { key: 'per-ship', label: 'One harvester', value: this.perYear(s.perShipHeld), note: infeasible ? '' : HELD_WORDS[s.heldBy] },
        { key: 'net', label: 'Net demand', value: this.perYear(s.net), note: `the demand less ${this.litres(this.made.litres)} a year the race already makes` },
        { key: 'count', label: counted ? 'Harvesters (set)' : 'Harvesters needed', value: infeasible ? 'None meets it' : String(s.count), note: counted && !infeasible ? `${s.required} needed` : '' },
        { key: 'gross', label: 'Fleet output', value: this.perYear(s.gross), note: '' },
        { key: 'surplus', label: s.surplus < 0 ? 'Shortfall' : 'Surplus', value: this.perYear(Math.abs(s.surplus)), note: '' },
        { key: 'fill', label: 'Storage fills in', value: s.fill.state === 'fills' ? this.yearsText(s.fill.years) : 'Never', note: s.fill.state === 'fills' ? '' : 'the output does not exceed the net demand' },
        { key: 'obtainable', label: `Fuel over ${this.yearsText(this.horizon)}`, value: this.litres(s.obtainable.litres), note: s.obtainable.limit ? LIMIT_WORDS[s.obtainable.limit] : '' },
        { key: 'runway', label: 'Deposit lasts', hidden: s.hiddenDeposit, value: s.hiddenDeposit ? null : s.runway === null ? UNKNOWN_TEXT : this.yearsText(s.runway), note: s.runway === null ? (this.hidden ? 'requires a geological survey' : this.existing.unknown ? 'a harvester already there has a rate that is not known' : 'nothing draws on it') : `with ${this.perYear(this.existing.litres)} taken by the harvesters already there` },
      ]
    },
  },
  methods: {
    litres(value) {
      return isKnownNumber(value) ? `${compact(value)} L` : UNKNOWN_TEXT
    },

    perYear(value) {
      return isKnownNumber(value) ? `${compact(value)} L/yr` : UNKNOWN_TEXT
    },

    // Years with their fraction kept: two decimals under ten years, one above.
    yearsText(value) {
      return !isKnownNumber(value) ? UNKNOWN_TEXT : value > 10000 ? '> 10,000 y' : `${roundToDecimal(value, value < 10 ? 2 : 1)} y`
    },

    retryReads() {
      INPUTS.filter((key) => this.loadErrors[key]).forEach((key) => this.$asyncComputed[key].update())
    },
  },
  asyncComputed: {
    // The race's classes with a harvester module (`loadSizingClasses`).
    sizingClasses: {
      get: tracked('sizingClasses', async function () {
        if (!this.database || !this.GameID || !this.RaceID) {
          return null
        }

        return await loadSizingClasses(this.database, { GameID: this.GameID, RaceID: this.RaceID })
      }),
      default: null,
    },
    // The gas giants and super-Jovians of the systems the race knows, with their Sorium where the race has surveyed them (`loadSizingBodies`).
    sizingBodies: {
      get: tracked('sizingBodies', async function () {
        if (!this.database || !this.GameID || !this.RaceID) {
          return null
        }

        return await loadSizingBodies(this.database, { GameID: this.GameID, RaceID: this.RaceID })
      }),
      default: null,
    },
    // The racial fuel production rate and the construction cycle (`loadSizingRates`).
    sizingRates: {
      get: tracked('sizingRates', async function () {
        if (!this.database || !this.GameID || !this.RaceID) {
          return null
        }

        return await loadSizingRates(this.database, { GameID: this.GameID, RaceID: this.RaceID })
      }),
      default: null,
    },
  },
}
</script>

<style scoped>
.sizing-controls {
  gap: 12px;
}

.sizing-pick {
  flex: 1 1 260px;
  max-width: 420px;
}

.sizing-number {
  flex: 0 1 180px;
}

.sizing-small {
  flex: 0 1 150px;
}

.sizing-figures {
  max-width: 1000px;
}
</style>
