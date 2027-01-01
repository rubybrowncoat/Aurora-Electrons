<template>
  <div data-sensors="lead-mode">
    <div data-guide-host="toolbar">
      <div>
        <div v-guide-anchor="'sensors.lead-inputs.threat'" class="toolbar">
          <div v-if="missileItems.length" class="tool tool--class">
            <div class="tool__label caption text--secondary">Own missile as the threat</div>
            <v-autocomplete :value="missileId" :items="missileItems" item-text="text" item-value="value" placeholder="None" aria-label="Own missile design whose speed and size are entered" clearable dense outlined hide-details data-lead-input="missile" @change="takeMissile" />
          </div>
          <lead-field v-for="key in ['salvoSpeed', 'missileMsp']" :key="key" v-model="$data[key]" :name="key" />
          <div class="tool">
            <div class="tool__label caption text--secondary">Detected by</div>
            <v-btn-toggle v-model="detection" mandatory dense aria-label="What gives the detection distance" data-lead-input="detection">
              <v-btn value="sensor" small>Sensor</v-btn>
              <v-btn value="distance" small>Distance</v-btn>
            </v-btn-toggle>
          </div>
          <div v-if="detection === 'sensor'" class="tool tool--class">
            <div class="tool__label caption text--secondary">Sensor</div>
            <v-autocomplete :value="sensor ? sensor.id : null" :items="sensorItems" item-text="text" item-value="value" placeholder="None" no-data-text="No active sensor design" aria-label="Active sensor design that sees the salvo" clearable dense outlined hide-details data-lead-input="sensor" @change="sensorId = Number.isInteger($event) ? $event : null" />
          </div>
          <lead-field v-else v-model="detectionKm" name="detectionKm" />
          <lead-field v-model="shipSpeed" name="shipSpeed" />
          <div class="tool">
            <div class="tool__label caption text--secondary">Ship course</div>
            <v-btn-toggle v-model="course" mandatory dense aria-label="Whether the ship flies away from the salvo or towards it" data-lead-input="course">
              <v-btn value="away" small>Away</v-btn>
              <v-btn value="closing" small>Closing</v-btn>
            </v-btn-toggle>
          </div>
        </div>
        <div v-guide-anchor="'sensors.lead-inputs.defence'" class="toolbar mt-2">
          <div class="tool tool--defence">
            <div class="tool__label caption text--secondary">Defence</div>
            <v-select v-model="defence" :items="defences" aria-label="What answers the salvo" dense outlined hide-details data-lead-input="defence" />
          </div>
          <lead-field v-for="key in defenceFields" :key="key" v-model="$data[key]" :name="key" :disabled="key === 'recharge' && noRecharge" />
          <div v-if="recharges" class="tool tool--switch">
            <v-switch v-model="noRecharge" label="Never recharges" dense hide-details class="mt-0 pt-2" data-lead-input="noRecharge" />
          </div>
          <div v-if="defence === 'interceptor'" class="tool tool--class">
            <div class="tool__label caption text--secondary">Missile fire control</div>
            <v-autocomplete :value="control ? control.id : null" :items="controlItems" item-text="text" item-value="value" placeholder="None" no-data-text="No missile fire control design" aria-label="Missile fire control design that guides the interceptors" clearable dense outlined hide-details data-lead-input="control" @change="controlId = Number.isInteger($event) ? $event : null" />
          </div>
        </div>
        <div v-if="recharges" class="caption text--secondary mt-1" data-lead-recharge>{{ rechargeText }}</div>
        <div class="toolbar mt-1">
          <div v-guide-anchor="'sensors.lead-inputs.timing'" class="tool tool--timing"><v-btn text :aria-expanded="String(timing)" data-lead-input="timing" @click="timing = !timing"><v-icon small left>{{ timing ? 'mdi-chevron-up' : 'mdi-chevron-down' }}</v-icon>Timing</v-btn><span class="caption text--secondary">{{ timingText }}</span></div>
        </div>
        <div v-if="timing" class="toolbar mt-2" data-lead-timing>
          <lead-field v-for="key in ['increment', 'sensorDelay', 'startKm']" :key="key" v-model="$data[key]" :name="key" />
          <template v-if="started">
            <div class="tool">
              <div class="tool__label caption text--secondary">At the start distance</div>
              <v-btn-toggle v-model="phase" mandatory dense aria-label="Whether the salvo is launched at the start distance or already flying" data-lead-input="phase">
                <v-btn value="launched" small>Launched</v-btn>
                <v-btn value="in-flight" small>Already flying</v-btn>
              </v-btn-toggle>
            </div>
            <lead-field v-if="phase === 'in-flight'" v-model="trackedBefore" name="trackedBefore" />
            <lead-field v-model="endurance" name="endurance" />
          </template>
        </div>
      </div>
      <section-guide topic="sensors.lead-inputs" />
    </div>
    <load-state :failed="failed ? 'the game\'s settings' : ''" :error="failed" :loading="!settled && !failed" class="mt-3" @retry="$asyncComputed.gameSetting.update()" />
    <load-state :failed="loadErrors.missiles ? 'the race\'s own missiles' : ''" :error="loadErrors.missiles || ''" class="mt-3" data-lead-missiles @retry="$asyncComputed.missiles.update()" />
    <lead-time-answer :read="read" :basis="hosted ? basis : null" :empty-text="emptyText" class="mt-3" />
    <lead-time-sweep :read="read" :basis="basis" :hosted="hosted" :empty-text="emptyText" />
  </div>
</template>

<script>
import { mapGetters } from 'vuex'

import countFormat from '../../mixins/count-format'
import persistedView, { oneOf } from '../../mixins/persisted-view'
import { ownedMissiles } from '../../utilities/design-data'
import { ONE_SECOND_SUB_PULSES, loadGameOption } from '../../utilities/game-options'
import { parseLabelRefs } from '../../utilities/label-ref'
import { COURSES, DEFENCES, DETECTIONS, LEAD_FIELDS, fieldText, leadScenario, readLeadField } from '../../utilities/lead-time-view'
import { tracked } from '../../utilities/load-tracking'
import { DEFENCE_MODES, PHASES } from '../../utilities/pd-lead-time'
import SectionGuide from '../guide/SectionGuide.vue'
import LoadState from '../page/LoadState.vue'
import LeadField from './LeadField.vue'
import LeadTimeAnswer from './LeadTimeAnswer.vue'
import LeadTimeSweep from './LeadTimeSweep.vue'

const EMPTY_LIST = Object.freeze([])
const typed = (key, value = '') => ({ key, default: value, scope: 'race', valid: (stored) => typeof stored === 'string' })
const picked = (key) => ({ key, default: null, scope: 'race', valid: (value) => value === null || Number.isInteger(value) })
const DEFENCE_FIELDS = Object.freeze(Object.keys(LEAD_FIELDS).filter((key) => LEAD_FIELDS[key].defences))

// The Lead time mode of the Sensor Planner: how long before its arrival a missile salvo is seen, and how often one weapon can fire at it. `sensors` are the race's active sensors and missile fire controls as the page read them and `trackingLimit` the seconds of contact that still earn a tracking bonus, 0 for a race without the technology and null when not known; `trackingAssumption` names the hypothetical level they come from. The threat is typed or one of the race's own missiles: nothing here says what is known of another race's. The inputs stand above the sections, which name what they rest on (`basis`), on a custom page in their headings.
export default {
  name: 'LeadTime',
  components: { LeadField, LeadTimeAnswer, LeadTimeSweep, LoadState, SectionGuide },
  mixins: [
    countFormat,
    persistedView({
      missileId: picked('sensorsLeadMissile'),
      salvoSpeed: typed('sensorsLeadSalvoSpeed'),
      missileMsp: typed('sensorsLeadMissileSize'),
      detection: { key: 'sensorsLeadDetection', default: DETECTIONS.sensor, scope: 'race', valid: oneOf(Object.values(DETECTIONS)) },
      sensorId: picked('sensorsLeadSensor'),
      detectionKm: typed('sensorsLeadDistance'),
      shipSpeed: typed('sensorsLeadShipSpeed', '0'),
      course: { key: 'sensorsLeadCourse', default: COURSES.away, scope: 'race', valid: oneOf(Object.values(COURSES)) },
      defence: { key: 'sensorsLeadDefence', default: DEFENCE_MODES.arrival, scope: 'race', valid: oneOf(Object.values(DEFENCE_MODES)) },
      weaponKm: typed('sensorsLeadWeaponRange'),
      controlKm: typed('sensorsLeadControlRange'),
      interceptorSpeed: typed('sensorsLeadInterceptorSpeed'),
      missileKm: typed('sensorsLeadInterceptorRange'),
      minimumKm: typed('sensorsLeadMinimumRange', '0'),
      recharge: typed('sensorsLeadRecharge'),
      noRecharge: { key: 'sensorsLeadNoRecharge', default: false, scope: 'race', valid: (value) => typeof value === 'boolean' },
      controlId: picked('sensorsLeadControl'),
      increment: typed('sensorsLeadIncrement', '5'),
      sensorDelay: typed('sensorsLeadDelay', '0'),
      startKm: typed('sensorsLeadStart'),
      phase: { key: 'sensorsLeadPhase', default: PHASES.launched, scope: 'race', valid: oneOf(Object.values(PHASES)) },
      trackedBefore: typed('sensorsLeadContact', '0'),
      endurance: typed('sensorsLeadEndurance'),
    }),
  ],
  props: {
    sensors: { type: Array, required: true },
    trackingLimit: { type: Number, default: null },
    trackingAssumption: { type: String, default: '' },
  },
  data() {
    return { defences: DEFENCES, loadErrors: {}, timing: false }
  },
  computed: {
    ...mapGetters(['database', 'GameID', 'RaceID']),

    missileItems() {
      return this.missiles.filter(({ Speed, Size }) => Speed > 0 && Size > 0).map(({ MissileID, Name, Speed }) => ({ value: MissileID, text: `${Name} · ${this.count(Speed)} km/s` }))
    },

    sensorItems() {
      return this.itemsOf('search')
    },

    controlItems() {
      return this.itemsOf('fireControl')
    },

    sensor() {
      return this.designOf('search', this.sensorId)
    },

    control() {
      return this.designOf('fireControl', this.controlId)
    },

    defenceFields() {
      return DEFENCE_FIELDS.filter((key) => LEAD_FIELDS[key].defences.includes(this.defence))
    },

    recharges() {
      return this.defenceFields.includes('recharge')
    },

    // Where the recharge time comes from.
    rechargeText() {
      return this.defence === DEFENCE_MODES.interceptor ? 'Recharge time is the reload time of the launcher. A box launcher never recharges in flight.' : 'Recharge time is the rate of fire the game shows: 5 s × power ÷ recharge rate for a beam weapon, 5 s for Gauss. A beam weapon without reactor power never recharges.'
    },

    // Whether a start distance is stated, which the start and the fuel of the missile belong to.
    started() {
      return readLeadField('startKm', this.startKm).value !== null
    },

    timingText() {
      const part = (key, name) => {
        const { runs: value } = readLeadField(key, this[key])

        return value === null ? `${name} not entered` : `${name} ${fieldText(key, value, this.count)}`
      }

      return [part('increment', 'increment'), part('sensorDelay', 'sensor delay'), this.started ? part('startKm', 'start at') : 'no start distance'].join(', ').replace(/^./, (letter) => letter.toUpperCase())
    },

    failed() {
      return this.loadErrors.gameSetting || ''
    },

    settled() {
      return this.loadErrors.gameSetting === null
    },

    read() {
      if (!this.settled) return null
      const inputs = Object.fromEntries([...Object.keys(LEAD_FIELDS), 'defence', 'detection', 'course', 'phase', 'noRecharge'].map((key) => [key, this[key]]))

      return leadScenario({ inputs, sensor: this.sensor, missileControl: this.control, oneSecondSubpulses: this.gameSetting, trackingLimit: this.trackingLimit, trackingAssumption: this.trackingAssumption })
    },

    hosted() {
      return Boolean(this.sectionHost)
    },

    // What the sections rest on, as `{ key, text, missing }`.
    basis() {
      const figure = (key) => {
        const { label } = LEAD_FIELDS[key]
        const { runs: value } = readLeadField(key, this[key])

        return { key, text: value === null ? `No ${label.toLowerCase()}` : `${label} ${fieldText(key, value, this.count)}`, missing: value === null }
      }
      const design = (key, name, row) => ({ key, text: row ? row.name : `No ${name}`, missing: !row })
      const speed = figure('shipSpeed')

      return [
        figure('salvoSpeed'),
        ...(this.detection === DETECTIONS.sensor || this.defence === DEFENCE_MODES.interceptor ? [figure('missileMsp')] : []),
        this.detection === DETECTIONS.sensor ? design('sensor', 'sensor', this.sensor) : figure('detectionKm'),
        speed.missing || Number(this.shipSpeed) === 0 ? speed : { ...speed, text: `${speed.text} ${this.course}` },
        { key: 'defence', text: DEFENCES.find(({ value }) => value === this.defence).text, missing: false },
        ...this.defenceFields.map((key) => (key === 'recharge' && this.noRecharge ? { key, text: 'Never recharges', missing: false } : figure(key))),
        ...(this.defence === DEFENCE_MODES.interceptor ? [design('control', 'missile fire control', this.control)] : []),
        figure('increment'),
        ...(Number(this.sensorDelay) === 0 && this.sensorDelay !== '' ? [] : [figure('sensorDelay')]),
        ...(this.started ? [figure('startKm')] : []),
      ]
    },

    // Why the sections are empty, as runs of prose: the read of the game's setting failed or is out.
    emptyText() {
      if (this.failed) return [{ text: `Couldn't read the game's settings: ${this.failed}. ` }, ...parseLabelRefs(this.hosted ? 'Open the [[ui:Lead time]] mode of the [[ui:Sensor Planner]] to try again.' : 'Select [[ui:Retry]] to try again.')]

      return this.settled ? EMPTY_LIST : [{ text: 'The game\'s settings are being read.' }]
    },
  },
  watch: {
    // A speed or a size typed over is no longer the missile's.
    salvoSpeed: 'dropMissile',
    missileMsp: 'dropMissile',
  },
  methods: {
    itemsOf(kind) {
      return this.sensors.filter((row) => row.kind === kind).map((row) => ({ value: row.id, text: row.obsolete ? `${row.name} (obsolete)` : row.name })).sort((a, b) => a.text.localeCompare(b.text))
    },

    designOf(kind, id) {
      return this.sensors.find((row) => row.kind === kind && row.id === id) || null
    },

    takeMissile(id) {
      const missile = this.missiles.find(({ MissileID }) => MissileID === id)

      this.missileId = missile ? id : null
      if (missile) {
        this.salvoSpeed = String(missile.Speed)
        this.missileMsp = String(missile.Size)
      }
    },

    dropMissile() {
      const missile = this.missiles.find(({ MissileID }) => MissileID === this.missileId)

      if (missile && (Number(this.salvoSpeed) !== missile.Speed || Number(this.missileMsp) !== missile.Size)) this.missileId = null
    },
  },
  asyncComputed: {
    // Whether the game runs an increment of 5 seconds in steps of one: null where the save does not hold it.
    gameSetting: {
      get: tracked('gameSetting', async function () {
        return this.database && this.GameID ? await loadGameOption(this.database, { GameID: this.GameID }, ONE_SECOND_SUB_PULSES) : null
      }),
      default: null,
    },
    // The race's own missile designs. They only fill two inputs, so without them the mode works all the same.
    missiles: {
      get: tracked('missiles', async function () {
        return this.database && this.GameID && this.RaceID ? await ownedMissiles(this.database, this.GameID, this.RaceID) : EMPTY_LIST
      }),
      default: EMPTY_LIST,
    },
  },
}
</script>

<style lang="scss" scoped>
.tool--defence {
  flex: 0 0 270px;
}

.tool--timing {
  align-self: flex-end;
  margin-left: -12px;
}
</style>
