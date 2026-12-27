<template>
  <v-card is="page-section" section="mineral-outlook.investment" class="panel mining-investment" data-summary="Compare the first delivery and payback of new ground mines and an orbital platform on one deposit." elevation="1">
    <div class="panel-head">
      <span>Mining investment<provenance-mark rule="miningInvestment.payback" label /></span>
      <span class="caption">{{ mineral.name }} · {{ builder ? builder.colony.PopName : 'No builder' }} → {{ selected ? selected.name : 'No site' }} → {{ destination ? destination.PopName : 'No destination' }}</span>
    </div>
    <section-guide topic="mineral-outlook.investment" />
    <div v-if="!selected" class="panel-body caption">No unworked surveyed deposit of {{ mineral.name }} is available.</div>
    <template v-else>
      <div v-guide-anchor="'mineral-outlook.investment.setup'" class="px-4 pt-2 pb-3">
        <v-row dense>
          <v-col cols="12" sm="6" lg="3"><v-autocomplete :value="selected.key" :items="siteItems" item-text="text" item-value="key" label="Deposit" dense outlined hide-details @change="siteKey = $event" /></v-col>
          <v-col cols="12" sm="6" lg="4"><v-autocomplete :value="platform && platform.shipClass.id" :items="classItems" item-text="text" item-value="id" :disabled="!platform" :label="platform ? 'Platform class' : 'No mining platform class'" dense outlined hide-details @change="classId = $event" /></v-col>
          <v-col cols="12" sm="6" lg="3"><v-autocomplete :value="path && path.key" :items="paths" item-text="where" item-value="key" :disabled="!path" :label="path ? 'Build path' : 'No platform build path'" dense outlined hide-details @change="pathKey = $event" /></v-col>
          <v-col cols="12" sm="6" lg="2"><v-text-field v-model="speed" label="Deployment speed (km/s)" placeholder="Unknown" persistent-placeholder type="number" min="0" dense outlined hide-details :disabled="!platform" /></v-col>
        </v-row>
        <div class="caption mt-1">{{ count(selected.site.Amount) }} t at {{ count(selected.site.Accessibility, 2) }} accessibility · {{ count(countMines) }} ground mines or one platform · {{ basis.cargo ? `${count(basis.cargo / cargoPerMineral, 1)} t per load` : 'No cargo hold set' }} · {{ basis.speed ? `${count(basis.speed)} km/s carrier` : 'No carrier speed set' }}</div>
        <div v-if="!destination || !builder || !basis.cargo || !basis.speed || !countMines" class="caption"><ui-prose text="Set the builder, destination, mine count and carrier in [[ui:Sites for a deficit mineral]]." /></div>
        <div v-for="problem in sources.investment.problems" :key="problem" class="caption">Not read: {{ problem }}</div>
      </div>
      <div v-guide-anchor="'mineral-outlook.investment.prices'" class="px-4 pt-2 pb-3 mt-2">
        <div class="caption font-weight-medium mb-1">Scenario prices in {{ mineral.name }} equivalents · All mineral tonnes have equal value. A blank price is unknown.</div>
        <v-row dense>
          <v-col cols="12" sm="6" md="4" lg="2"><v-text-field v-model="prices.bp" label="Build (t/BP)" placeholder="Unknown" persistent-placeholder type="number" min="0" step="any" dense outlined hide-details /></v-col>
          <v-col cols="12" sm="6" md="4" lg="2"><v-text-field v-model="prices.labour" label="Labour (t/M worker-yr)" placeholder="Unknown" persistent-placeholder type="number" min="0" step="any" dense outlined hide-details /></v-col>
          <v-col cols="12" sm="6" md="4" lg="2"><v-text-field v-model="prices.freight" label="Freight (t/ship-day)" placeholder="Unknown" persistent-placeholder type="number" min="0" step="any" dense outlined hide-details /></v-col>
          <v-col cols="12" sm="6" md="4" lg="2"><v-select v-model="support" :items="supportItems" label="Support" dense outlined hide-details /></v-col>
          <v-col cols="12" sm="6" md="4" lg="2"><v-text-field v-model="cargo" label="Support cargo (points)" type="number" min="0" dense outlined hide-details /></v-col>
          <v-col cols="12" sm="6" md="4" lg="2"><v-text-field :value="supportCargo ? prices.support : priceOf(cargo) === 0 ? '0' : ''" label="Support cost (t)" placeholder="Unknown" persistent-placeholder type="number" min="0" step="any" dense outlined hide-details :disabled="!supportCargo" @input="prices.support = $event" /></v-col>
        </v-row>
        <div class="caption mt-1"><ui-prose :text="supportNote" /> Freight covers all flights, including support deliveries.</div>
      </div>
      <div v-guide-anchor="'mineral-outlook.investment.schedule'">
        <v-simple-table dense>
          <thead>
            <tr><th>Project</th><th>Build</th><th>Deployment</th><th>Extraction, t/yr</th><th>Dig first load</th><th>Round trip</th><th>First delivery</th><th>Payback from start</th></tr>
          </thead>
          <tbody>
            <tr v-for="plan in rows" :key="plan.kind">
              <th scope="row">{{ labels[plan.kind] }}</th>
              <td>{{ time(plan.build) }}</td>
              <td>{{ isUnlearnt(plan.row.deployment) ? 'Not learnt' : time(plan.carry) }}</td>
              <td>{{ figure(plan.row.extraction, 1) }}</td>
              <td>{{ spanOf(plan.row.firstLoad) }}</td>
              <td>{{ spanOf(plan.row.roundTrip) }}</td>
              <td class="font-weight-medium">
                {{ spanOf(plan.row.firstDelivery) }}
                <div v-if="plan.row.eta !== null && plan.stockState !== 'covered'" class="caption">{{ plan.stockState === 'short' ? 'After replenishment' : 'If stock covers the build' }}</div>
              </td>
              <td class="font-weight-medium">{{ outcome(plan.result) }}</td>
            </tr>
          </tbody>
        </v-simple-table>
        <div class="caption font-weight-medium px-4 pt-3">Construction and staffing</div>
        <v-simple-table dense>
          <thead>
            <tr><th>Project</th><th>BP</th><th>Minerals, t</th><th>Mine cargo, points</th><th>Builders, people</th><th>Miners or crew, people</th></tr>
          </thead>
          <tbody>
            <tr v-for="plan in rows" :key="plan.kind">
              <th scope="row">{{ labels[plan.kind] }}</th>
              <td>{{ count(plan.bp, 1) }}</td>
              <td class="recipe">{{ materials(plan) }}</td>
              <td>{{ plan.kind === 'orbital' ? 'Hull' : count(plan.points) }}</td>
              <td>{{ people(plan.builders) }}</td>
              <td>{{ people(plan.workers) }}</td>
            </tr>
          </tbody>
        </v-simple-table>
        <div class="caption px-4 pt-1">Labour costs apply per million worker-years. Builders count during construction. Miners count from deployment and crew from launch, both until payback.</div>
        <div class="caption font-weight-medium px-4 pt-3">Costs through payback in {{ mineral.name }} equivalents</div>
        <v-simple-table dense>
          <thead>
            <tr><th>Project</th><th>Materials, eq. t</th><th>Build, eq. t</th><th>Labour, eq. t</th><th>Support, eq. t</th><th>Freight, eq. t</th><th>Total, eq. t</th><th>Delivered, t</th></tr>
          </thead>
          <tbody>
            <tr v-for="plan in rows" :key="plan.kind">
              <th scope="row">{{ labels[plan.kind] }}</th>
              <td>{{ plan.result.state === 'paid' ? count(plan.tonnes, 2) : '—' }}</td>
              <td>{{ count(plan.result.buildCost, 2) }}</td>
              <td>{{ count(plan.result.labour, 2) }}</td>
              <td>{{ count(plan.result.supportCost, 2) }}</td>
              <td>{{ count(plan.result.freight, 2) }}</td>
              <td class="font-weight-medium">{{ count(plan.result.total, 2) }}</td>
              <td>{{ count(plan.result.delivered, 1) }}</td>
            </tr>
          </tbody>
        </v-simple-table>
      </div>
      <div class="caption px-4 py-2">
        <div v-if="oversized"><strong>Orbital</strong> · Not possible here: the body’s diameter of {{ count(selected.site.Diameter, 2) }} km exceeds the orbital mining limit of {{ count(sources.race.MaximumOrbitalMiningDiameter, 2) }} km.</div>
        <div v-for="entry in gaps" :key="entry.text"><strong>{{ entry.names.join(', ') }}</strong> · Missing: {{ entry.text }}.</div>
        <div v-if="camp">Forced labour requires at least {{ count(100000) }} people at the builder. Each completion batch removes {{ count(100000) }} surface residents and adds 5 unrest, regardless of batch size. Camp times exclude these effects.</div>
        <div>{{ selected.site.OwnColonies ? 'Existing colony.' : 'No colony yet. Founding time and cost excluded.' }} Estimates assume full staffing, neutral bonuses, available handling and separate deployment and delivery ships. No loading or refuelling time. Only full loads count.</div>
      </div>
    </template>
  </v-card>
</template>

<script>
import SectionGuide from '../guide/SectionGuide.vue'
import UiProse from '../help/UiProse.vue'
import PageSection from '../page/PageSection.vue'
import ProvenanceMark from '../page/ProvenanceMark.vue'
import countFormat from '../../mixins/count-format'
import classLabels from '../../mixins/ship-class-label'
import { CARGO_PER_MINERAL } from '../../utilities/deficit-sites'
import { investmentPlans, platformOptions, priceInvestment, priceOf } from '../../utilities/mining-investment'
import { isUnlearnt, valueOrNull } from '../../utilities/provenance'

export default {
  name: 'MiningInvestment',
  components: { PageSection, ProvenanceMark, SectionGuide, UiProse },
  mixins: [classLabels, countFormat],
  props: {
    sites: { type: Array, required: true },
    sources: { type: Object, required: true },
    mineral: { type: Object, required: true },
    destination: { type: Object, default: null },
    builder: { type: Object, default: null },
    basis: { type: Object, required: true },
    countMines: { type: Number, default: null },
  },
  data() {
    return {
      labels: { manned: 'Manned', automated: 'Automated', orbital: 'Orbital', camp: 'Labour camp' },
      supportItems: [{ text: 'Colony ready', value: 'colony' }, { text: 'Ark', value: 'ark' }, { text: 'Community prices', value: 'community' }],
      cargoPerMineral: CARGO_PER_MINERAL,
      siteKey: this.sites[0]?.key,
      classId: null,
      pathKey: null,
      support: 'colony',
      cargo: '0',
      speed: '',
      prices: { bp: '', labour: '', freight: '', support: '' },
    }
  },
  computed: {
    selected() {
      return this.sites.find((row) => row.key === this.siteKey) || this.sites[0]
    },
    siteItems() {
      return this.sites.map(({ name, system, key }) => ({ key, text: system ? `${name} · ${system}` : name }))
    },
    classItems() {
      return this.sources.investment.platforms.map(({ shipClass, miningModules }) => ({ id: shipClass.id, text: `${this.shipClassLabel(shipClass.name, shipClass.id)} · ${this.count(miningModules)} modules` }))
    },
    platform() {
      const { platforms } = this.sources.investment
      return platforms.find(({ shipClass }) => shipClass.id === this.classId) || platforms[0]
    },
    paths() {
      return platformOptions(this.sources.investment, this.builder, this.platform)
    },
    path() {
      return this.paths.find((option) => option.key === this.pathKey) || this.paths[0]
    },
    oversized() {
      return this.plans.some((plan) => plan.oversized)
    },
    supportNote() {
      if (this.support === 'ark') return '[[ui:Ark]] assumes orbital housing. Its cost is unknown even with a cargo price, so payback is unavailable.'
      if (this.support === 'community') return '[[ui:Community prices]] have no verified conversion to mineral tonnes, so payback is unavailable.'
      return '[[ui:Colony ready]] assumes a staffed colony at the site. [[ui:Support cost (t)]] covers the extra cargo once, not its transport.'
    },
    supportCargo() {
      return priceOf(this.cargo) > 0
    },
    plans() {
      return investmentPlans({ site: this.selected.site, sources: this.sources, builder: this.builder, destination: this.destination, basis: this.basis, count: this.countMines, platform: this.platform, path: this.path, speed: this.speed, cargo: this.cargo, support: this.support })
    },
    rows() {
      return this.plans.map((plan) => ({ ...plan, result: priceInvestment(plan, this.prices) }))
    },
    camp() {
      return this.plans.some((plan) => plan.kind === 'camp')
    },
    gaps() {
      const gaps = new Map()
      for (const { kind, result } of this.rows) {
        for (const gap of result.missing || []) {
          if (!gaps.has(gap)) gaps.set(gap, [])
          gaps.get(gap).push(this.labels[kind])
        }
      }
      const grouped = new Map()
      for (const [gap, names] of gaps) {
        const key = names.join(', ')
        if (!grouped.has(key)) grouped.set(key, { names, parts: [] })
        grouped.get(key).parts.push(gap)
      }
      return [...grouped.values()].map(({ names, parts }) => ({ names, text: parts.join('; ') }))
    },
  },
  watch: {
    sites(rows) {
      if (!rows.some((row) => row.key === this.siteKey)) this.siteKey = rows[0]?.key
    },
  },
  methods: {
    isUnlearnt,
    priceOf,
    figure(result, decimals) {
      return isUnlearnt(result) ? 'Not learnt' : this.count(valueOrNull(result), decimals)
    },
    time(days) {
      return days === 0 ? '0 d' : this.duration(days)
    },
    spanOf(result) {
      return isUnlearnt(result) ? 'Not learnt' : this.time(valueOrNull(result))
    },
    people(millions) {
      return millions === null ? '—' : this.count(millions * 1e6)
    },
    materials(plan) {
      if (!plan.recipe) return '—'
      return plan.recipe.map(({ name, tonnes }) => `${name} ${this.count(tonnes, 2)}`).join(' · ') || '0'
    },
    outcome(result) {
      if (result.state === 'paid') return `${this.time(result.days)}${result.days >= 60 ? ` (${this.count(result.days, 1)} d)` : ''} · ${this.count(result.trips)} ${result.trips === 1 ? 'load' : 'loads'}`
      if (result.state === 'unrecovered') return 'Not recovered'
      return result.state === 'unlearnt' ? 'Not learnt' : 'Unavailable'
    },
  },
}
</script>

<style scoped lang="scss">
.mining-investment {
  .v-data-table table td, .v-data-table table thead tr th:not(:first-child) {
    text-align: right;
    font-variant-numeric: tabular-nums;
    white-space: nowrap;
  }
  .v-data-table table th:first-child {
    text-align: left;
  }
  .v-data-table table td.recipe {
    white-space: normal;
    min-width: 140px;
    max-width: 420px;
    padding-block: 4px;
  }
}
</style>
