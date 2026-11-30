<template>
  <div v-guide-anchor="'logistics.maintenance.clock'" class="pool-block maintenance-clock" data-pool-section="clock">
    <div class="pool-title">Ordinary upkeep against overhaul, {{ period }}<provenance-mark rule="logistics.clockScenarios" label /></div>
    <rule-notice v-if="location.noOverhauls === true" :text="words.notApplicable" data-clock-state="not-applicable" />
    <template v-else>
      <load-state :failed="readState.failed" :error="readState.error" :loading="readState.loading" @retry="retry" />
      <div v-if="scenarios && !scenarios.available" class="caption warning--text" data-clock-state="unavailable">Not worked out: the save lacks {{ scenarios.missing.join('; ') }}.</div>
      <template v-else-if="scenarios">
        <v-simple-table dense class="pool-table" data-clock-summary>
          <thead>
            <tr>
              <th />
              <th class="text-end">{{ words.ordinary }}<provenance-mark rule="design.maintenanceClock" /></th>
              <th class="text-end">{{ words.overhaul }}<provenance-mark rule="design.maintenanceClockRecovery" /></th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="row in summaryRows" :key="row.key" :data-clock-row="row.key">
              <td>{{ row.label }}</td>
              <td class="text-end text-no-wrap" data-cell="ordinary">{{ row.ordinary }}<provenance-mark v-if="row.ordinaryResult" :result="row.ordinaryResult" /></td>
              <td class="text-end text-no-wrap" data-cell="overhaul">{{ row.overhaul }}<provenance-mark v-if="row.overhaulResult" :result="row.overhaulResult" /></td>
            </tr>
          </tbody>
        </v-simple-table>
        <div class="pool-lines caption">
          <div data-clock-line="switch" :data-clock-switch="switchState.kind === 'day' ? switchState.day : switchState.kind">{{ switchText }}</div>
        </div>
        <v-data-table :headers="shipHeaders" :items="shipRows" item-key="key" :items-per-page="10" :footer-props="{ itemsPerPageOptions: [10, 30, -1] }" dense no-data-text="No ship here needs maintenance." class="pool-ships" data-clock-ships>
          <template #item="{ item }">
            <tr :data-clock-ship="item.key">
              <td><div class="text-no-wrap" data-cell="name">{{ item.name }}</div><div v-if="item.reason" class="caption text--secondary">{{ item.reason }}</div></td>
              <td class="text-end text-no-wrap" data-cell="age">{{ years(item.age) }}</td>
              <td class="text-end text-no-wrap" data-cell="ordinaryAge">{{ years(item.ordinaryAge) }}</td>
              <td class="text-end text-no-wrap" data-cell="overhaulAge">{{ years(item.overhaulAge) }}</td>
              <td class="text-end text-no-wrap" data-cell="completed">{{ shipDay(item, item.completedDay) }}</td>
              <td class="text-end text-no-wrap" data-cell="switch">{{ shipDay(item, item.switchDay) }}</td>
              <td class="text-end text-no-wrap" data-cell="ordinaryAllowance">{{ msp(item.ordinaryAllowance.value) }}<provenance-mark :result="item.ordinaryAllowance" /></td>
              <td class="text-end text-no-wrap" data-cell="overhaulAllowance">{{ msp(item.overhaulAllowance.value) }}<provenance-mark :result="item.overhaulAllowance" /></td>
              <td class="text-end text-no-wrap" data-cell="ordinaryChance">{{ chanceText(item.ordinaryChance) }}<provenance-mark v-if="item.ordinaryChance.result" :result="item.ordinaryChance.result" /></td>
              <td class="text-end text-no-wrap" data-cell="overhaulChance">{{ chanceText(item.overhaulChance) }}<provenance-mark v-if="item.overhaulChance.result" :result="item.overhaulChance.result" /></td>
            </tr>
          </template>
        </v-data-table>
      </template>
    </template>
  </div>
</template>

<script>
import { mapGetters } from 'vuex'

import LoadState from '../page/LoadState.vue'
import ProvenanceMark from '../page/ProvenanceMark.vue'
import RuleNotice from '../page/RuleNotice.vue'
import countFormat from '../../mixins/count-format'
import { incrementFailureChance } from '../../utilities/design-rules'
import { joinLabels, tracked } from '../../utilities/load-tracking'
import { CLOCK_WORDS, STEPPED_MODES, clockScenarios, serviceOrder } from '../../utilities/maintenance-pools'
import { UNKNOWN_TEXT, isKnownNumber } from '../../utilities/math'
import { combine, isAvailable, unavailable } from '../../utilities/provenance'
import { loadShipRuntime } from '../../utilities/ship-runtime'

// The length of one maintenance pass the runtime chance is given for: the game's production cycle of five days.
const INCREMENT_YEARS = 5 / 365
const LABELS = { runtime: 'the ships\' maintenance records' }

// Ordinary upkeep against overhaul at one maintenance location, over the chosen period: for each scenario the mean clock age after it, the MSP drawn (at the ordinary and at the overhaul rate), the ships short of stock, the failure allowance at the end clock and the highest runtime chance of a failure in one maintenance pass; then the day the overhaul run stops being ahead on clock age, and per ship the same figures with the day its overhaul ends. `location` is a row of `maintenanceLocations` (utilities/logistics.js) with a pool; `days` and `period` the period as the drill-down has it. With overhauls switched off nothing ages or overhauls, and the comparison says it does not apply.
export default {
  name: 'MaintenanceClock',
  components: { LoadState, ProvenanceMark, RuleNotice },
  mixins: [countFormat],
  props: {
    location: { type: Object, required: true },
    days: { type: Number, required: true },
    period: { type: String, required: true },
  },
  data() {
    return {
      loadErrors: {},
    }
  },
  computed: {
    ...mapGetters(['database', 'GameID', 'RaceID']),

    words() {
      return CLOCK_WORDS
    },

    readState() {
      const failed = Object.keys(LABELS).filter((key) => this.loadErrors[key])

      return { loading: failed.length === 0 && this.loadErrors.runtime !== null, failed: joinLabels(failed.map((key) => LABELS[key])), error: failed.length ? this.loadErrors[failed[0]] : '' }
    },

    // The runtime record of each ship of the location, by ShipID.
    records() {
      return new Map(this.runtime ? this.runtime.ships.map((ship) => [ship.ShipID, ship]) : [])
    },

    scenarios() {
      if (this.location.noOverhauls === true || !this.runtime || this.readState.loading || this.readState.failed) {
        return null
      }

      return clockScenarios(this.location.pool, { days: this.days, coverage: this.location.rate, gameTime: this.runtime.revision.gameTime, modes: new Map(this.runtime.ships.map((ship) => [ship.ShipID, ship.maintenance.clockMode])) })
    },

    shipRows() {
      const { scenarios } = this

      if (!scenarios || !scenarios.available) {
        return []
      }

      const ordinary = new Map(scenarios.ordinary.ships.map((row) => [row.ShipID, row]))
      const overhaul = new Map(scenarios.overhaul.ships.map((row) => [row.ShipID, row]))
      const switches = new Map(scenarios.ships.map((row) => [row.ShipID, row.switchDay]))

      return serviceOrder(this.location.pool.assigned).map((ship) => {
        const record = this.records.get(ship.ShipID) || null
        const mode = record ? record.maintenance.clockMode : 'unknown'
        const stepped = STEPPED_MODES.includes(mode)
        const reason = !record ? 'The ship\'s maintenance record is not read.' : stepped ? '' : record.maintenance.clockReason
        const ord = ordinary.get(ship.ShipID)
        const ovh = overhaul.get(ship.ShipID)
        const age = (row) => row.ageEnd

        return {
          key: ship.ShipID,
          name: ship.ShipName,
          reason,
          age: ord.ageStart,
          ordinaryAge: age(ord),
          overhaulAge: age(ovh),
          completedDay: ovh.completedDay,
          switchDay: switches.get(ship.ShipID),
          clockKnown: ord.ageEnd !== null && ovh.ageEnd !== null,
          ordinaryAllowance: this.allowance(record, age(ord), stepped, reason),
          overhaulAllowance: this.allowance(record, age(ovh), stepped, reason),
          ordinaryChance: this.chance(record, ord, stepped, reason),
          overhaulChance: this.chance(record, ovh, stepped, reason),
        }
      })
    },

    // The location's figures for each scenario, as rows of the summary table.
    summaryRows() {
      const { scenarios, shipRows } = this
      const run = (key) => scenarios[key]
      const drawn = (key, part) => run(key).ships.reduce((total, row) => total + row[part], 0)
      const knownAll = (values) => (values.some((value) => !isKnownNumber(value)) ? null : values)
      const mean = (key) => {
        const ages = knownAll(shipRows.map((row) => row[`${key}Age`]))

        return ages === null || !ages.length ? null : ages.reduce((total, value) => total + value, 0) / ages.length
      }
      const allowance = (key) => {
        const results = shipRows.map((row) => row[`${key}Allowance`])

        return results.every(isAvailable) ? this.msp(results.reduce((total, result) => total + result.value, 0)) : UNKNOWN_TEXT
      }
      const highest = (key) => {
        const chances = shipRows.map((row) => row[`${key}Chance`])

        return chances.some((chance) => chance.untested === false && !isAvailable(chance.result)) ? UNKNOWN_TEXT : chances.every((chance) => chance.untested) ? this.words.untested : `${this.count(Math.max(...chances.filter((chance) => !chance.untested).map((chance) => chance.result.value)), 4)}%`
      }
      const both = (read) => ({ ordinary: read('ordinary'), overhaul: read('overhaul') })

      return [
        { key: 'age', label: 'Mean clock age after (years)', ...both((key) => this.years(mean(key))) },
        { key: 'drawn', label: 'MSP drawn', ...both((key) => this.msp(run(key).totals.fromColonies + run(key).totals.fromSupply + run(key).totals.fromOwn)) },
        { key: 'drawnOrdinary', label: 'of it, at the ordinary upkeep rate', ...both((key) => this.msp(drawn(key, 'drawnOrdinary'))) },
        { key: 'drawnOverhaul', label: 'of it, at the overhaul rate', ...both((key) => this.msp(drawn(key, 'drawnOverhaul'))) },
        { key: 'short', label: 'Ships short of stock', ...both((key) => this.count(run(key).totals.short)) },
        { key: 'allowance', label: 'Failure allowance at the end clock (MSP a year)', ...both(allowance) },
        { key: 'chance', label: 'Highest failure chance in one maintenance pass at the end', ...both(highest) },
        { key: 'completed', label: 'Last overhaul complete', ordinary: '', overhaul: scenarios.unknownShips.length ? UNKNOWN_TEXT : this.dayText(scenarios.completedDay) },
      ]
    },

    // Where the location's switch stands: 'unknown' while a ship's clock is not known, 'none' when the overhaul run does not stop being ahead within the period, 'day' with the day otherwise.
    switchState() {
      const { scenarios } = this

      return scenarios.unknownShips.length ? { kind: 'unknown', day: null } : scenarios.switchDay === null ? { kind: 'none', day: null } : { kind: 'day', day: scenarios.switchDay }
    },

    switchText() {
      const { kind, day } = this.switchState
      const lost = this.scenarios.unknownShips.length

      return kind === 'unknown' ? `Not known: the clock of ${this.count(lost)} ${lost === 1 ? 'ship is' : 'ships are'} not known, so the day the overhaul run stops being ahead is not worked out for the location.` : kind === 'none' ? this.words.noSwitch : `The overhaul run stops being ahead on clock age on day ${this.count(day)}.`
    },

    shipHeaders() {
      return [
        { text: 'Ship', value: 'name' },
        { text: 'Clock now (yr)', value: 'age', align: 'end' },
        { text: `${this.words.ordinary}: clock after`, value: 'ordinaryAge', align: 'end' },
        { text: `${this.words.overhaul}: clock after`, value: 'overhaulAge', align: 'end' },
        { text: 'Overhaul complete', value: 'completedDay', align: 'end' },
        { text: 'Overhaul stops ahead', value: 'switchDay', align: 'end' },
        { text: `${this.words.ordinary}: allowance / yr`, value: 'ordinaryAllowance', align: 'end', sortable: false },
        { text: `${this.words.overhaul}: allowance / yr`, value: 'overhaulAllowance', align: 'end', sortable: false },
        { text: `${this.words.ordinary}: chance per pass`, value: 'ordinaryChance', align: 'end', sortable: false },
        { text: `${this.words.overhaul}: chance per pass`, value: 'overhaulChance', align: 'end', sortable: false },
      ]
    },
  },
  methods: {
    retry() {
      this.$asyncComputed.runtime.update()
    },
    years(value) {
      return isKnownNumber(value) ? this.count(value, 2) : UNKNOWN_TEXT
    },
    msp(value) {
      return isKnownNumber(value) ? this.count(value, 1) : UNKNOWN_TEXT
    },
    dayText(day) {
      return day === null ? this.words.notWithin : `day ${this.count(day)}`
    },
    // A day of a ship's row: unknown while the ship's clock is.
    shipDay(item, day) {
      return item.clockKnown ? this.dayText(day) : UNKNOWN_TEXT
    },
    // The MSP a year the ship's failures would draw at clock `age` (the class's average repair cost times its failure rate at that clock over 100), unavailable with the reason where the ship's clock does not follow its support (a ship in a shipyard task is out of failure testing, a set-to-now clock is never tested) or an input is not known.
    allowance(record, age, stepped, reason) {
      if (!record || !stepped || !isKnownNumber(age)) {
        return unavailable({ rule: 'shipRuntime.supplyDraw', missing: [reason || 'the ship\'s clock after the period'], units: 'MSP a year' })
      }

      return combine({ rule: 'shipRuntime.supplyDraw', parts: { repairCost: record.class.repairCost, failureRate: record.maintenance.failureRate }, compute: (values) => values.repairCost * values.failureRate * age / 100, units: 'MSP a year' })
    },
    // The chance of a failure in one maintenance pass at the end of a run: none is tested where the ship drew its whole need on the last day, or where its clock is 0; otherwise the game's increment chance, which needs the officers' engineering bonus and the fleet's command.
    chance(record, row, stepped, reason) {
      if (stepped && (row.lastSupport >= 1 || row.ageEnd === 0)) {
        return { untested: true, result: null }
      }

      if (!record || !stepped) {
        return { untested: false, result: unavailable({ rule: 'design.incrementFailureChance', missing: [reason] }) }
      }

      return { untested: false, result: incrementFailureChance({ baseFailureChance: record.maintenance.failureRate.value, clockYears: row.ageEnd, elapsedYears: INCREMENT_YEARS, uncoveredFraction: 1 - row.lastSupport, crewPerformance: record.crew.performance.value, engineeringBonus: null, training: null }) }
    },
    chanceText(chance) {
      return chance.untested ? this.words.untested : isAvailable(chance.result) ? `${this.count(chance.result.value, 4)}%` : UNKNOWN_TEXT
    },
  },
  asyncComputed: {
    // The runtime records of the location's ships (utilities/ship-runtime.js): the game time, each ship's clock mode, failure rate, crew and its class's repair cost.
    runtime: {
      get: tracked('runtime', async function () {
        const { database, GameID, RaceID } = this
        const classIds = [...new Set(this.location.pool ? this.location.pool.assigned.map((ship) => ship.ShipClassID) : [])]

        if (!database || !GameID || !RaceID || this.location.noOverhauls === true) {
          return null
        }

        return await loadShipRuntime(database, { GameID, RaceID, classIds })
      }),
      default: null,
    },
  },
}
</script>
