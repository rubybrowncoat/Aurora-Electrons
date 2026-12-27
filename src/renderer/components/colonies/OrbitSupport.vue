<template>
  <v-row v-guide-anchor="'colony-outlook.colonies.orbit'" align="center" class="orbit-support mb-2">
    <v-col cols="12" md="5">
      <div class="chart-title">Orbital support<provenance-mark :result="colony.EnvironmentCost" label /></div>
      <template v-if="cost && cost.colonisable">
        <div>{{ peak }}</div>
        <div class="caption text--secondary">{{ colony.SpeciesName }}<span v-if="cost.lowGravity"> · Low gravity: ×2 infrastructure</span></div>
      </template>
      <div v-else-if="cost">Not colonisable: {{ cost.reason.toLowerCase() }}.</div>
      <div v-else-if="hidden">The race has not learnt the conditions on this body.</div>
      <div v-else>Support unavailable: missing {{ colony.EnvironmentCost.inputs.missing.join(', ') }}.</div>
    </v-col>
    <v-col v-if="cost && cost.colonisable" cols="12" md="7">
      <v-simple-table dense>
        <thead>
          <tr>
            <th scope="col">{{ moon ? 'Parent planet’s orbit' : 'Orbit point' }}</th>
            <th v-for="point in points" :key="point.key" scope="col" class="text-right">{{ point.label }}</th>
          </tr>
        </thead>
        <tbody>
          <tr>
            <th scope="row">Colony cost</th>
            <td v-for="point in points" :key="point.key" :data-point="point.label" class="text-right" :class="{ 'font-weight-medium': point.peak }">{{ point.price }}</td>
          </tr>
          <tr>
            <th scope="row">Infrastructure per million<provenance-mark rule="habitability.infraPerMillion" /></th>
            <td v-for="point in points" :key="point.key" :data-point="point.label" class="text-right" :class="{ 'font-weight-medium': point.peak }">{{ count(point.rate) }}</td>
          </tr>
        </tbody>
      </v-simple-table>
    </v-col>
  </v-row>
</template>

<script>
import ProvenanceMark from '../page/ProvenanceMark.vue'
import { BODY_CLASS, infrastructurePerMillion } from '../../utilities/habitability'
import { roundToDecimal, separatedNumber } from '../../utilities/math'
import { isUnlearnt, valueOrNull } from '../../utilities/provenance'

const POINTS = [
  { key: 'current', label: 'Now', when: 'now' },
  { key: 'periapsis', label: 'Periapsis', when: 'at periapsis' },
  { key: 'apoapsis', label: 'Apoapsis', when: 'at apoapsis' },
]

export default {
  name: 'OrbitSupport',
  components: { ProvenanceMark },
  props: {
    colony: { type: Object, required: true },
  },
  computed: {
    cost() {
      return valueOrNull(this.colony.EnvironmentCost)
    },
    hidden() {
      return isUnlearnt(this.colony.EnvironmentCost)
    },
    moon() {
      return this.colony.BodyClass === BODY_CLASS.MOON
    },
    points() {
      const cost = this.cost

      return POINTS.map(({ key, label, when }) => {
        const price = roundToDecimal(cost[key], 2)

        return { key, label, when, price: !price && cost[key] > 0 ? '<0.01' : price, rate: infrastructurePerMillion(cost[key], this.colony, cost.lowGravity), peak: cost[key] === cost.worst }
      })
    },
    peak() {
      const highest = this.points.filter((point) => point.peak)

      if (highest.length === POINTS.length) {
        return this.cost.worst === 0 ? 'No infrastructure needed at any of the three points.' : `${this.count(highest[0].rate)} infrastructure per million at all three points`
      }

      return `Highest cost ${highest.map((point) => point.when).join(' and ')}: ${this.count(highest[0].rate)} infrastructure per million`
    },
  },
  methods: {
    count: separatedNumber,
  },
}
</script>

<style lang="scss">
.colony-table .orbit-support {
  // Keep the comparison visible while the colony table scrolls sideways.
  position: sticky;
  inset-inline-start: 0;
  max-inline-size: 100cqi;

  @container (max-width: 520px) {
    table,
    thead,
    tbody,
    tr {
      display: block;
    }

    thead th:not(:first-child) {
      display: none;
    }

    tbody td[data-point] {
      display: flex;
      justify-content: space-between;
      align-items: center;
      gap: 8px;

      &::before {
        content: attr(data-point);
      }
    }
  }
}
</style>
