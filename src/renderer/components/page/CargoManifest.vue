<template>
  <div class="manifest px-4 py-3">
    <div class="manifest-controls">
      <v-select v-model="kind" :items="kinds" label="Cargo type" dense outlined hide-details @change="pick = null" />
      <v-autocomplete v-if="kind === 'installation'" v-model="pick" :items="installations" item-text="name" item-value="id" label="Installation" no-data-text="No matching installations" dense outlined hide-details clearable />
      <v-select v-else v-model="pick" :items="minerals" item-text="name" item-value="name" label="Mineral" dense outlined hide-details clearable />
      <v-btn small outlined :disabled="pick == null" @click="add">Add cargo</v-btn>
    </div>
    <v-simple-table v-if="entries.length" dense class="mt-3 manifest-table">
      <thead><tr><th scope="col">Cargo</th><th scope="col">Quantity</th><th scope="col">Whole installations</th><th scope="col">Fractional remainder</th><th scope="col">Points per unit</th><th scope="col">Payload points</th><th scope="col">Edit</th></tr></thead>
      <tbody>
        <tr v-for="(row, i) in entries" :key="keys[i]">
          <th scope="row" class="text-start">{{ cargoName(row) }}<div class="caption text--secondary">{{ typeName(row.kind) }}</div></th>
          <td class="py-2"><v-text-field :value="row.quantity" :aria-label="`${cargoName(row)} quantity, row ${i + 1}`" :suffix="row.kind === 'mineral' ? 't' : undefined" type="number" min="0" step="any" dense outlined hide-details class="quantity" @input="setQuantity(i, $event)" /></td>
          <td>{{ figure(manifest.lines[i] && manifest.lines[i].whole) }}</td>
          <td>{{ figure(manifest.lines[i] && manifest.lines[i].fraction) }}</td>
          <td>{{ figure(manifest.lines[i] && manifest.lines[i].unitPoints) }}</td>
          <td>{{ figure(manifest.lines[i] && manifest.lines[i].points) }}</td>
          <td><v-btn text small :aria-label="`Remove ${cargoName(row)}, row ${i + 1}`" @click="remove(i)">Remove</v-btn></td>
        </tr>
      </tbody>
    </v-simple-table>
    <div class="body-2 mt-3" aria-live="polite"><span class="font-weight-medium">Requested payload:</span> {{ figure(manifest.points) }} cargo points.<span v-if="manifest.status === 'empty'"> No holds required.</span><span v-else-if="manifest.status === 'unknown'"> The cargo type, quantity or unit points are unknown.</span></div>

    <h3 class="subtitle-1 mt-5">Holds for one trip</h3>
    <div class="caption text--secondary mb-2">Each package uses one researched hold type and fits the entire request, including fractional installations. Size and build cost cover the holds alone.</div>
    <v-simple-table v-if="packages.length" dense class="manifest-table">
      <thead><tr><th scope="col">Hold</th><th scope="col">Points per hold</th><th scope="col">Holds</th><th scope="col">Capacity (points)</th><th scope="col">Unused points</th><th scope="col">Size (HS)</th><th scope="col">Build (BP)</th></tr></thead>
      <tbody><tr v-for="row in packages" :key="row.id"><th scope="row" class="text-start">{{ row.name }}<div v-if="row.status === 'blocked'" class="caption text--secondary">No one-trip package within the capacity limit.</div></th><td>{{ figure(row.points) }}</td><td>{{ figure(row.count) }}</td><td>{{ figure(row.capacity) }}</td><td>{{ figure(row.unused) }}</td><td>{{ count(row.totalHS, 2) }}</td><td>{{ count(row.totalBP, 2) }}</td></tr></tbody>
    </v-simple-table>
    <div v-else class="body-2">No researched cargo holds available.</div>

    <h3 class="subtitle-1 mt-5">Saved hull on this run</h3>
    <div class="manifest-controls my-2"><v-autocomplete :value="classId" :items="classes" :item-text="classLabel" item-value="ShipClassID" label="Saved class" no-data-text="No matching class with cargo capacity" dense outlined hide-details clearable @change="$emit('update:classId', $event == null ? null : $event)" /><page-link v-if="selected" :to="classLink" :name="classLabel(selected)" /></div>
    <template v-if="selected">
      <div class="body-2 mb-2">Hold capacity: {{ figure(selected.CargoHoldPoints) }} cargo points per trip. Full hull build cost: {{ count(selected.Cost, 2) }} BP.</div>
      <v-simple-table dense class="comparison">
        <thead><tr><th scope="col">Shipment</th><th v-for="policy in policies" :key="policy.key" scope="col">{{ policy.label }}</th></tr></thead>
        <tbody>
          <tr><th scope="row">Load plan</th><td v-for="p in policies" :key="p.key">{{ p.plan ? planStates[p.plan.status] : 'Unknown' }}</td></tr>
          <tr v-for="metric in planMetrics" :key="metric.key"><th scope="row">{{ metric.label }}</th><td v-for="p in policies" :key="p.key">{{ figure(p.plan && p.plan[metric.key]) }}</td></tr>
          <tr v-for="(line, i) in manifest.lines" :key="`line-${i}`">
            <th scope="row">{{ cargoName(line) }}<div class="caption text--secondary">{{ typeName(line.kind) }}</div></th>
            <td v-for="p in policies" :key="p.key"><template v-if="p.plan && p.plan.lines[i]">{{ quantity(p.plan.lines[i].carried, line.kind) }} carried<br>{{ quantity(p.plan.lines[i].left, line.kind) }} outstanding</template><span v-else>Unknown</span></td>
          </tr>
          <tr>
            <th scope="row">Loads per trip</th>
            <td v-for="p in policies" :key="p.key">
              <div v-for="(group, g) in p.plan && p.plan.groups" :key="g" class="py-1">
                <div class="font-weight-medium">{{ figure(group.count) }} {{ group.count === 1 ? 'trip' : 'identical trips' }}</div>
                <div v-for="(load, l) in group.loads" :key="l">{{ cargoName(load) }} ({{ typeName(load.kind).toLowerCase() }}): {{ quantity(load.quantity, load.kind) }}</div>
                <div class="caption text--secondary">{{ figure(group.points) }} payload points; {{ figure(group.unused) }} unused per trip</div>
              </div>
              <span v-if="!p.plan || !p.plan.groups.length">{{ p.plan && p.plan.trips === 0 ? 'No trips' : '—' }}</span>
            </td>
          </tr>
          <tr><th scope="row">Route estimate</th><td v-for="p in policies" :key="p.key"><div>{{ p.run ? runStates[p.run.status] : 'Unavailable' }}</div><ui-prose v-if="p.run && p.run.note" class="caption" :text="p.run.note" /></td></tr>
          <tr v-for="metric in runMetrics" :key="metric.key"><th scope="row">{{ metric.label }}</th><td v-for="p in policies" :key="p.key">{{ runFigure(p, metric.key) }}</td></tr>
        </tbody>
      </v-simple-table>
      <div class="caption text--secondary mt-2">Route totals include the return leg of each trip. Each trip starts with full tanks; refuelling time and fuel availability are excluded.</div>
    </template>
    <div v-else class="body-2">Select a class to compare the two installation policies on this run.</div>
  </div>
</template>

<script>
import CountFormat from '../../mixins/count-format'
import { linkTo } from '../../utilities/deep-links'
import { rangeText, separatedNumber } from '../../utilities/math'
import { MINERALS } from '../../utilities/minerals'
import UiProse from '../help/UiProse.vue'
import PageLink from './PageLink.vue'

export default {
  components: { PageLink, UiProse },
  mixins: [CountFormat],
  props: {
    entries: { type: Array, required: true },
    installations: { type: Array, required: true },
    manifest: { type: Object, required: true },
    packages: { type: Array, required: true },
    classes: { type: Array, required: true },
    classId: { type: Number, default: null },
    plans: { type: Object, required: true },
    runs: { type: Object, required: true },
  },
  data: () => ({
    kind: 'installation',
    kinds: [{ text: 'Installation', value: 'installation' }, { text: 'Mineral', value: 'mineral' }],
    pick: null,
    minerals: MINERALS,
    keys: [],
    nextKey: 0,
    planStates: { ok: 'Complete', empty: 'Empty manifest', partial: 'Partly carried', blocked: 'No cargo fits', unknown: 'Unknown' },
    runStates: { ok: 'Feasible', empty: 'No cargo', partial: 'Incomplete shipment', blocked: 'Blocked', range: 'Out of range', immobile: 'Immobile hull', unknown: 'Unknown' },
    planMetrics: [{ key: 'trips', label: 'Trips' }, { key: 'points', label: 'Carried payload (points)' }, { key: 'unused', label: 'Unused capacity across trips (points)' }],
    runMetrics: [{ key: 'time', label: 'Elapsed time, all round trips' }, { key: 'handlingSeconds', label: 'Loading and unloading time' }, { key: 'fuel', label: 'Fuel consumed (L)' }, { key: 'pointsPerYearPerBP', label: 'Cargo points per year per hull BP' }],
  }),
  computed: {
    selected() { return this.classes.find((cls) => cls.ShipClassID === this.classId) },
    classLink() { return linkTo.propulsion({ class: this.classId }) },
    installationNames() { return new Map(this.installations.map((row) => [row.id, row.name])) },
    policies() {
      return [{ key: 'whole', label: 'Whole installations only', plan: this.plans.whole, run: this.runs.whole }, { key: 'fractional', label: 'Fractional installations (game rule)', plan: this.plans.fractional, run: this.runs.fractional }]
    },
  },
  watch: {
    'entries.length': {
      immediate: true,
      handler(length) {
        if (this.keys.length > length) this.keys.splice(length)
        while (this.keys.length < length) this.keys.push(this.nextKey++)
      },
    },
  },
  methods: {
    classLabel(cls) { return cls.label || cls.ClassName },
    typeName(kind) { return kind === 'mineral' ? 'Mineral' : 'Installation' },
    cargoName(row) { return row.name || (row.kind === 'mineral' ? row.id : this.installationNames.get(row.id)) || `${this.typeName(row.kind)} ${row.id}` },
    figure(value) { return separatedNumber(value, this.separator) },
    quantity(value, kind) { return Number.isFinite(value) && kind === 'mineral' ? `${this.figure(value)} t` : this.figure(value) },
    runFigure(policy, key) {
      const { plan, run } = policy
      if (!plan || plan.status !== 'ok' || !run || run.status !== 'ok') return '—'
      if (key === 'time') return rangeText(run.timeLow, run.time, { format: this.spanFigure })
      if (key === 'handlingSeconds') return this.span(run.handlingSeconds)
      return this.count(run[key], 2)
    },
    add() {
      if (this.pick == null) return
      this.$emit('update:entries', [...this.entries, { kind: this.kind, id: this.pick, quantity: 1 }])
    },
    setQuantity(index, quantity) {
      const entries = this.entries.slice()
      entries[index] = { ...entries[index], quantity }
      this.$emit('update:entries', entries)
    },
    remove(index) {
      this.keys.splice(index, 1)
      this.$emit('update:entries', this.entries.filter((_, i) => i !== index))
    },
  },
}
</script>

<style scoped>
.manifest { min-width: 0; }
.manifest-controls { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; }
.manifest-controls .v-input { flex: 0 1 18rem; min-width: 0; }
.manifest-table, .comparison { max-width: 100%; font-variant-numeric: tabular-nums; }
.manifest-table th:not(:first-child), .manifest-table td { text-align: right; }
.manifest-table th { white-space: nowrap; }
.quantity { width: 9rem; margin-left: auto; }
.comparison th, .comparison td { text-align: left; vertical-align: top; padding-top: 6px; padding-bottom: 6px; }
.comparison thead th { width: 33.333%; min-width: 11rem; }
@media (max-width: 600px) {
  .manifest-controls .v-input { flex: 1 1 100%; }
}
</style>
