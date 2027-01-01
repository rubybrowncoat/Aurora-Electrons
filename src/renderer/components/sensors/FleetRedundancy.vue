<template>
  <div data-sensors="fleet-mode">
    <div data-guide-host="toolbar">
      <div v-guide-anchor="'sensors.fleet-target.inputs'" class="toolbar">
        <div class="tool tool--fleet">
          <div class="tool__label caption text--secondary">Fleet</div>
          <v-autocomplete :value="fleet ? fleet.FleetID : null" :items="fleetItems" item-text="text" item-value="value" placeholder="None" aria-label="Fleet whose sensors are held against the target" clearable dense outlined hide-details data-fleet-input="fleet" @change="fleetId = Number.isInteger($event) ? $event : null" />
        </div>
        <div v-for="field in fields" :key="field.key" class="tool tool--figure">
          <div class="tool__label caption text--secondary">{{ field.label }}</div>
          <v-text-field v-model="$data[field.key]" type="text" :suffix="field.suffix" :placeholder="field.placeholder" :error-messages="problemOf($data[field.key])" :aria-label="field.hint" dense outlined hide-details="auto" :data-fleet-input="field.key" />
        </div>
        <div v-if="target.results.length > 1" class="tool">
          <div class="tool__label caption text--secondary">Target's cloak</div>
          <v-btn-toggle v-model="cloak" mandatory dense aria-label="Whether the target's cloak works" data-fleet-input="cloak">
            <v-btn value="effective" small>Working</v-btn>
            <v-btn value="uncloaked" small>Damaged</v-btn>
          </v-btn-toggle>
        </div>
        <div v-guide-anchor="'sensors.fleet-target.switches'" class="tool">
          <div class="tool__label caption text--secondary">Active sensors</div>
          <v-btn-toggle v-model="switches" mandatory dense aria-label="How the fleet's active sensors are switched" data-fleet-input="switches">
            <v-btn value="saved" small>As saved</v-btn>
            <v-btn value="on" small>All on</v-btn>
          </v-btn-toggle>
        </div>
        <div v-if="companions.length" v-guide-anchor="'sensors.fleet-target.together'" class="tool tool--switch">
          <v-switch v-model="together" :label="`Count ${companions.length} ${companions.length === 1 ? 'fleet' : 'fleets'} at the same point`" dense hide-details class="mt-0 pt-2" data-fleet-input="together" />
        </div>
      </div>
      <section-guide topic="sensors.fleet-target" />
    </div>
    <load-state :failed="readState.failed" :error="readState.error" :loading="readState.loading" class="mt-3" @retry="retryReads" />
    <fleet-coverage :redundancy="redundancy" :fleet-name="fleet ? fleet.FleetName : ''" :target-label="scenario.label" :has-distance="distanceKm !== null" :basis="basis" :empty-text="emptyText" />
    <fleet-sensor-losses v-if="redundancy || hosted" :redundancy="redundancy" :basis="basis" :empty-text="emptyText" />
    <shared-sensor-sources v-if="redundancy || hosted" :sources="redundancy ? sources : null" :counted="counted" :system-name="fleet ? fleet.SystemName || '' : ''" :basis="basis" :empty-text="emptyText" />
  </div>
</template>

<script>
import { mapGetters } from 'vuex'

import countFormat from '../../mixins/count-format'
import persistedView, { oneOf } from '../../mixins/persisted-view'
import { parseLabelRefs } from '../../utilities/label-ref'
import { allLoaded, joinLabels, tracked } from '../../utilities/load-tracking'
import { entered } from '../../utilities/missile-hit'
import { isAvailable } from '../../utilities/provenance'
import { NO_SENSOR_SYSTEM, SWITCHES, fleetRedundancy, fleetsAtPoint, loadSensorFleets, loadSystemSensors, otherSources } from '../../utilities/sensor-redundancy'
import { typedFigure } from '../../utilities/sensor-view'
import SectionGuide from '../guide/SectionGuide.vue'
import LoadState from '../page/LoadState.vue'
import FleetCoverage from './FleetCoverage.vue'
import FleetSensorLosses from './FleetSensorLosses.vue'
import SharedSensorSources from './SharedSensorSources.vue'

// The reads of the mode and the words that name each when it fails.
const LABELS = Object.freeze({ sensorFleets: 'the race\'s fleets', systemSensors: 'the sensors in the fleet\'s system' })
const READS = Object.freeze(Object.keys(LABELS))

const FIELDS = Object.freeze([
  Object.freeze({ key: 'thermal', label: 'Thermal signature', placeholder: 'Unknown', suffix: '', hint: 'Thermal signature of the target, blank when unknown' }),
  Object.freeze({ key: 'em', label: 'EM signature', placeholder: 'Unknown', suffix: '', hint: 'EM signature of the target, blank when unknown' }),
  Object.freeze({ key: 'distance', label: 'Target distance', placeholder: 'Not stated', suffix: 'km', hint: 'Distance of the target from the fleet in km, blank when not stated' }),
])

const EMPTY_LIST = Object.freeze([])
const text = (value) => typeof value === 'string'

// The Fleet mode of the Sensor Planner: the sensors a saved fleet carries held against the target of the page's toolbar, what is left when one of them or one ship is lost, and what else of the race shares its contacts in the system. `target` is `targetOf` of utilities/sensor-planner.js and `jammer` the level typed; the target's signatures and distance are typed here. The inputs stand above the sections in a toolbar like the page's, so that no hidden or folded section takes them away. A custom page draws the sections alone: each then names in its heading what it rests on (`basis`) and says itself why it is empty.
export default {
  name: 'FleetRedundancy',
  components: { FleetCoverage, FleetSensorLosses, LoadState, SectionGuide, SharedSensorSources },
  mixins: [
    countFormat,
    persistedView({
      fleetId: { key: 'sensorsFleet', default: null, scope: 'race', valid: (value) => value === null || Number.isInteger(value) },
      thermal: { key: 'sensorsFleetThermal', default: '', scope: 'race', valid: text },
      em: { key: 'sensorsFleetEm', default: '', scope: 'race', valid: text },
      distance: { key: 'sensorsFleetDistance', default: '', scope: 'race', valid: text },
      cloak: { key: 'sensorsFleetCloak', default: 'effective', scope: 'race', valid: oneOf(['effective', 'uncloaked']) },
      together: { key: 'sensorsFleetTogether', default: false, scope: 'race', valid: (value) => typeof value === 'boolean' },
      switches: { key: 'sensorsFleetSwitches', default: SWITCHES.saved, scope: 'race', valid: oneOf(Object.values(SWITCHES)) },
    }),
  ],
  props: {
    target: { type: Object, required: true },
    jammer: { type: String, default: '' },
  },
  data() {
    return { fields: FIELDS, loadErrors: {} }
  },
  computed: {
    ...mapGetters(['database', 'GameID', 'RaceID']),

    fleetItems() {
      return this.sensorFleets.map((fleet) => ({ text: fleet.SystemName ? `${fleet.FleetName} · ${fleet.SystemName}` : fleet.FleetName, value: fleet.FleetID }))
    },

    // The fleet picked, null for none and for one that is not among the race's fleets in this save.
    fleet() {
      return this.sensorFleets.find((fleet) => fleet.FleetID === this.fleetId) || null
    },

    readState() {
      const failed = READS.filter((key) => this.loadErrors[key])

      return { loading: failed.length === 0 && !allLoaded(this.loadErrors, READS), failed: joinLabels(failed.map((key) => LABELS[key])), error: failed.length ? this.loadErrors[failed[0]] : '' }
    },

    // The one form of the target the fleet is held against: its cloak working, or damaged where it has one and that is picked.
    scenario() {
      const { results, label } = this.target
      const entry = results.find(({ key }) => key === this.cloak) || results[0]

      return { ...entry, label: results.length > 1 ? `${label}, ${entry.label.toLowerCase()}` : label }
    },

    distanceKm() {
      const distance = entered(this.distance)

      return distance !== null && distance > 0 ? distance : null
    },

    // The coverage of the fleet and what each loss leaves of it; null until a fleet is picked and its system is read.
    redundancy() {
      if (!this.fleet || !allLoaded(this.loadErrors, READS)) {
        return null
      }

      const jammer = entered(this.jammer)
      const companions = new Set(this.counted)

      return fleetRedundancy(this.systemSensors.ships.filter((row) => row.FleetID === this.fleet.FleetID), {
        target: this.scenario,
        jammer: jammer !== null && jammer > 0 ? jammer : 0,
        thermal: typedFigure(this.thermal, 'the target\'s thermal signature', ''),
        em: typedFigure(this.em, 'the target\'s EM signature', ''),
        distanceKm: this.distanceKm,
        switches: this.switches,
        backing: companions.size ? this.systemSensors.ships.filter((row) => companions.has(row.FleetID)) : [],
      })
    },

    sources() {
      return this.fleet && allLoaded(this.loadErrors, READS) ? otherSources({ system: this.systemSensors, fleets: this.sensorFleets, fleet: this.fleet }) : EMPTY_LIST
    },

    // The race's other fleets at the fleet's own point, whose contacts can be counted with its own.
    companions() {
      return fleetsAtPoint(this.sources)
    },

    counted() {
      return this.together ? this.companions : EMPTY_LIST
    },

    // Whether a custom page draws the sections, without the inputs and the read failure above them.
    hosted() {
      return Boolean(this.sectionHost)
    },

    // What the sections rest on, for their headings on a custom page: `{ key, text, missing }`; null on the planner, where the inputs show it. The fleet is left out while its name is not read, and the fleets counted while the system is not.
    basis() {
      if (!this.hosted) return null

      const jammer = entered(this.jammer)
      const figure = (key, name, unit = '') => {
        const value = entered(this[key])
        const known = value !== null && value > 0

        return { key, text: known ? `${name} ${this.count(value)}${unit}` : `No ${name.toLowerCase().replace(/^em/, 'EM')}`, missing: !known }
      }

      return [
        ...(this.fleet || this.fleetId === null || this.loadErrors.sensorFleets === null ? [{ key: 'fleet', text: this.fleet ? this.fleet.FleetName : 'No fleet', missing: !this.fleet }] : []),
        { key: 'target', text: this.scenario.label, missing: !isAvailable(this.scenario.signature) },
        ...(jammer !== null && jammer > 0 && this.scenario.searchJammer !== false ? [{ key: 'jammer', text: `Jammer ${this.count(jammer)}`, missing: false }] : []),
        figure('thermal', 'Thermal signature'),
        figure('em', 'EM signature'),
        figure('distance', 'Target distance', ' km'),
        { key: 'switches', text: this.switches === SWITCHES.on ? 'Active sensors all on' : 'Active sensors as saved', missing: false },
        ...(this.redundancy ? [{ key: 'counted', text: this.counted.length ? `${this.count(this.counted.length)} other ${this.counted.length === 1 ? 'fleet' : 'fleets'} counted` : 'No other fleet counted', missing: false }] : []),
      ]
    },

    // Why the sections are empty, as runs of prose: a read that failed, one that is out, or no fleet picked, and where each is dealt with.
    emptyText() {
      if (this.redundancy) return EMPTY_LIST

      const { failed, error, loading } = this.readState

      if (failed) return [{ text: `Couldn't read ${failed}: ${error}. ` }, ...parseLabelRefs(this.hosted ? 'Open the [[ui:Fleet]] mode of the [[ui:Sensor Planner]] to try again.' : 'Select [[ui:Retry]] to try again.')]
      if (loading) return [{ text: 'The fleet\'s sensors are being read.' }]

      return parseLabelRefs(this.hosted ? 'No fleet is picked. The fleet and the target are set in the [[ui:Fleet]] mode of the [[ui:Sensor Planner]].' : 'Pick a [[ui:Fleet]] to see what its sensors reach.')
    },
  },
  methods: {
    // Why a typed figure is not read; blank is unknown and no problem.
    problemOf(typed) {
      const number = entered(typed)

      return String(typed).trim() === '' || (number !== null && number > 0) ? '' : 'Enter a number above 0'
    },

    retryReads() {
      READS.filter((key) => this.loadErrors[key]).forEach((key) => this.$asyncComputed[key].update())
    },
  },
  asyncComputed: {
    // The race's fleets that hold a ship.
    sensorFleets: {
      get: tracked('sensorFleets', async function () {
        if (!this.database || !this.GameID || !this.RaceID) {
          return EMPTY_LIST
        }

        return await loadSensorFleets(this.database, { GameID: this.GameID, RaceID: this.RaceID })
      }),
      default: EMPTY_LIST,
    },
    // Everything of the race that searches in the system of the fleet picked: the ships of the fleet and what shares their contacts.
    systemSensors: {
      get: tracked('systemSensors', async function () {
        if (!this.fleet || !this.database || !this.GameID || !this.RaceID) {
          return NO_SENSOR_SYSTEM
        }

        return await loadSystemSensors(this.database, { GameID: this.GameID, RaceID: this.RaceID, SystemID: this.fleet.SystemID })
      }),
      default: NO_SENSOR_SYSTEM,
    },
  },
}
</script>

<style lang="scss" scoped>
// A fleet's name can be long, so the field takes what the row leaves; a name that is longer still ends in an ellipsis.
.tool--fleet {
  flex: 1 1 520px;
  max-width: 720px;

  ::v-deep input {
    text-overflow: ellipsis;
  }
}
</style>
