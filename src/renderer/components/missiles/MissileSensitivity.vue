<template>
  <div v-if="report" class="missile-sensitivity mt-4" data-missile-sensitivity>
    <div class="missile-hit__focus-head">
      <div class="subtitle-2">ECM and decoys · {{ missile.name }}</div>
      <v-btn small outlined data-sensitivity-export @click="download">Download sensitivity JSON</v-btn>
    </div>
    <div v-if="report.unavailable" class="body-2" data-sensitivity-unavailable>Comparison unavailable. Requires {{ report.unavailable.join(' and ') }}.</div>
    <template v-else>
      <div class="caption text--secondary mb-2" data-sensitivity-baseline>
        Without ship decoys: {{ percent(report.baseline.capped.value) }} capped, {{ percent(report.baseline.roll.value) }} on the roll per warhead.<provenance-mark :result="report.baseline.roll" />
        Retargeting is unavailable without hit counts per missile before diversion.<provenance-mark :result="report.retargeting" />
      </div>
      <div class="body-2 font-weight-medium">Missile or on-board decoy after a successful defensive roll<provenance-mark :rule="rules.missileEcm" /></div>
      <div class="caption text--secondary">
        <template v-if="report.saved">Saved design: ECM {{ count(report.saved.ecm) }}, {{ count(report.saved.decoys) }} on-board decoys.</template>
        All settings are assumptions for one missile. Selecting it does not mean an interceptor destroys it.
      </div>
      <div class="missile-hit__fields">
        <div class="missile-hit__field">
          <div class="caption text--secondary">Defence</div>
          <v-select v-model="inputs.defence" :items="defences" aria-label="Assumed defence" dense outlined hide-details />
        </div>
        <div v-for="field in defensiveFields" :key="field.key" class="missile-hit__field">
          <div class="caption text--secondary">{{ field.label }}</div>
          <v-text-field :value="assumptions[field.key]" type="number" min="0" step="1" :aria-label="field.label" :data-sensitivity-input="field.key" :error-messages="error(field)" dense outlined hide-details="auto" @input="inputs[field.key] = $event" />
        </div>
      </div>
      <div v-if="!report.selection.value" class="caption mt-1">Current selection unavailable. Requires {{ report.selection.inputs.missing.join(' and ') }}.<provenance-mark :result="report.selection" /></div>
      <div class="missile-sensitivity__tables mt-2">
        <div v-for="curve in defensiveCurves" :key="curve.key">
          <div class="body-2 font-weight-medium">{{ curve.title }}<provenance-mark :rule="curve.rule" /></div>
          <v-simple-table dense class="missile-hit__curve" :data-sensitivity-curve="curve.key">
            <thead>
              <tr>
                <th>{{ curve.label }}</th>
                <th>Missile</th>
                <th>Decoy</th>
              </tr>
            </thead>
            <tbody>
              <tr v-for="row in report.curves[curve.key]" :key="row.step" :class="{ 'is-selected-row': row.current }" :aria-current="row.current ? 'true' : null">
                <td>{{ count(row.step) }}</td>
                <td>{{ share(row.result.value && row.result.value.realShare) }}</td>
                <td>{{ share(row.result.value && row.result.value.decoyShare) }}</td>
              </tr>
            </tbody>
          </v-simple-table>
        </div>
      </div>
      <div class="body-2 font-weight-medium mt-3">Ship decoys after a successful strike<provenance-mark :rule="rules.shipDecoy" /></div>
      <div class="caption text--secondary">
        Assume one group of identical decoys launched for this pass. Each point of striking ECCM over decoy ECM removes a fifth of their attraction.
        <template v-if="classInput">Target class tonnage: {{ count(report.assumptions.shipTons, 2) }} t.</template>
      </div>
      <div class="missile-hit__fields">
        <div v-for="field in shipFields" :key="field.key" class="missile-hit__field">
          <div class="caption text--secondary">{{ field.label }}</div>
          <v-text-field v-model="inputs[field.key]" type="number" min="0" :step="field.tons ? 'any' : '1'" :suffix="field.tons ? 't' : ''" :aria-label="field.label" :data-sensitivity-input="field.key" :error-messages="error(field)" dense outlined hide-details="auto" />
        </div>
      </div>
      <div class="missile-sensitivity__tables mt-2">
        <div>
          <div class="body-2 font-weight-medium">Ship hits by striking ECCM advantage</div>
          <v-simple-table v-if="report.curves.shipDecoys.length" dense class="missile-hit__curve" data-sensitivity-curve="shipDecoys">
            <thead>
              <tr>
                <th>Advantage</th>
                <th>Attraction (t)</th>
                <th>Diverted</th>
                <th>On ship</th>
              </tr>
            </thead>
            <tbody>
              <tr v-for="row in report.curves.shipDecoys" :key="row.advantage" :class="{ 'is-selected-row': row.current }" :aria-current="row.current ? 'true' : null">
                <td>{{ row.advantage }}</td>
                <td>{{ count(row.result.value && row.result.value.attractionTons, 2) }}</td>
                <td>{{ share(row.result.value && row.result.value.diversionShare) }}</td>
                <td>{{ share(row.shipShare) }}</td>
              </tr>
            </tbody>
          </v-simple-table>
          <div v-else-if="report.ship.result.value" class="body-2 mt-2">No ship decoys launched. All successful hits stay on the ship.</div>
          <div v-else class="body-2 mt-2">Diversion unavailable. Requires {{ report.ship.result.inputs.missing.join(' and ') }}.<provenance-mark :result="report.ship.result" /></div>
        </div>
        <div v-if="report.ship.result.value" class="body-2 mt-2" data-sensitivity-ship>
          At ECCM {{ count(report.ship.eccm) }}<template v-if="report.ship.advantage !== null"> (advantage {{ count(report.ship.advantage) }})</template>, {{ share(report.ship.shipShare) }} of successful hits stay on the ship.<provenance-mark :result="report.ship.result" />
          <div class="mt-2">Chance per warhead after diversion: {{ percent(report.ship.cappedPercentOnShip) }} capped, {{ percent(report.ship.rollPercentOnShip) }} on the roll. Neither includes losses to point defence.</div>
        </div>
      </div>
    </template>
  </div>
</template>

<script>
import countFormat from '../../mixins/count-format'
import { downloadText } from '../../utilities/download'
import { ADVANCED_RULES } from '../../utilities/missile-advanced'
import { entered } from '../../utilities/missile-hit'
import { missileSensitivity, sensitivityExport } from '../../utilities/missile-sensitivity'
import ProvenanceMark from '../page/ProvenanceMark.vue'

const shipFields = [
  { key: 'shipTons', label: 'Assumed ship tonnage', tons: true },
  { key: 'launched', label: 'Ship decoys launched' },
  { key: 'strengthTons', label: 'Signature per decoy', tons: true },
  { key: 'decoyEcm', label: 'Ship decoy ECM' },
]

export default {
  name: 'MissileSensitivity',
  components: { ProvenanceMark },
  mixins: [countFormat],
  props: {
    missile: { type: Object, default: null },
    design: { type: Object, default: null },
    scenario: { type: Object, required: true },
    classInput: { type: Object, default: null },
  },
  data() {
    return {
      rules: ADVANCED_RULES,
      defences: [
        { value: 'ship', text: 'Ship beams' },
        { value: 'ground', text: 'Ground fire' },
        { value: 'amm', text: 'Interceptor' },
        { value: 'ciws', text: 'CIWS' },
      ],
      defensiveFields: [
        { key: 'defensiveEccm', label: 'Defensive ECCM' },
        { key: 'ecm', label: 'Missile ECM' },
        { key: 'remaining', label: 'Decoys remaining' },
      ],
      defensiveCurves: [
        { key: 'missileEcm', title: 'By missile ECM', label: 'ECM', rule: ADVANCED_RULES.missileEcm },
        { key: 'remaining', title: 'By on-board decoys', label: 'Remaining', rule: ADVANCED_RULES.onboardDecoys },
      ],
      inputs: { defence: 'ship', defensiveEccm: '2', ecm: null, remaining: null, shipTons: '5000', launched: '2', strengthTons: '2500', decoyEcm: '3' },
    }
  },
  computed: {
    shipFields() {
      return this.classInput ? shipFields.slice(1) : shipFields
    },
    assumptions() {
      return { ...this.inputs, ecm: this.inputs.ecm ?? this.design?.ECM, remaining: this.inputs.remaining ?? this.design?.NumDecoys }
    },
    report() {
      return missileSensitivity({ missile: this.missile, design: this.design, scenario: this.scenario, classInput: this.classInput, assumptions: this.assumptions })
    },
  },
  watch: {
    'missile.key'() {
      this.inputs.ecm = null
      this.inputs.remaining = null
    },
  },
  methods: {
    error({ key, tons }) {
      if (['strengthTons', 'decoyEcm'].includes(key) && entered(this.inputs.launched) === 0) return ''
      const value = entered(this.assumptions[key])

      if (!tons) return Number.isSafeInteger(value) && value >= 0 ? '' : 'Enter a whole number of 0 or more'
      if (key === 'shipTons') return value > 0 ? '' : 'Enter a tonnage above 0'

      return value !== null && value >= 0 ? '' : 'Enter a signature of 0 or more'
    },
    percent(value) {
      return value === null ? '—' : `${this.count(value, 2)}%`
    },
    share(value) {
      return this.percent(value === null ? null : value * 100)
    },
    download() {
      downloadText(JSON.stringify(sensitivityExport(this.report), null, 2), 'Missile-sensitivity.json')
    },
  },
}
</script>

<style lang="scss">
.missile-sensitivity__tables {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(min(100%, 320px), 1fr));
  gap: 16px;

  > div {
    min-width: 0;
  }

  .missile-hit__curve th,
  .missile-hit__curve td {
    text-align: right !important;
    padding: 0 8px !important;
  }
}
</style>
