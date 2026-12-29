<template>
  <v-card is="page-section" section="shipyards.bridging" class="panel bridging" data-summary="Find a tooling class that covers every target and compare the cost of preparing a yard." elevation="1">
    <div class="panel-head">
      <span>Bridging<provenance-mark rule="refit.noRetool" label /></span>
      <v-autocomplete v-model="targetIds" v-guide-anchor="'shipyards.bridging.targets'" :items="classes" :item-text="classText" item-value="id" label="Target classes" multiple small-chips deletable-chips dense outlined hide-details clearable class="bridge-picker" />
    </div>
    <section-guide topic="shipyards.bridging" />
    <div v-if="!classes.length" class="panel-body">No ship classes are available.</div>
    <div v-else-if="!targets.length" class="panel-body">Select the classes a single yard should build without changing its tooling between them.</div>
    <div v-else v-guide-anchor="'shipyards.bridging.results'">
      <div class="px-4 pb-2" role="status">
        <template v-if="search.invalid.length">
          <div v-for="target in search.invalid" :key="target.id">{{ target.name }}: {{ classRestriction(target) }}. Remove this target to compare tooling.</div>
        </template>
        <template v-else>
          <div v-if="search.partial" class="font-weight-medium">Partial search: {{ count(search.checked) }} of {{ count(classes.length) }} classes checked. The limit is {{ count(limit) }} target and yard comparisons. Select fewer targets to check more classes.</div>
          <div v-if="search.rows.length" class="font-weight-medium">{{ count(search.rows.length) }} {{ search.rows.length === 1 ? 'bridge' : 'bridges' }} for {{ count(targets.length) }} {{ targets.length === 1 ? 'target' : 'targets' }} · {{ count(search.checked) }} classes checked</div>
          <div v-else class="font-weight-medium">{{ search.partial || search.rejected.unknown ? 'No confirmed bridge among the classes checked.' : 'No existing class covers every target.' }}</div>
          <div v-if="search.band" class="mt-1">
            <template v-if="search.band.empty">No whole-ton bridge fits the size window. The minimum of {{ count(search.band.low) }} t exceeds the maximum of {{ count(search.band.high) }} t.</template>
            <template v-else><strong>Hypothetical size: {{ bandText }}</strong>, based on unrounded target sizes. Component compatibility and refit costs are unproven.</template>
          </div>
          <div v-if="obsolete" class="caption">An obsolete target requires a yard already tooled for that class.</div>
          <div class="caption text--secondary">{{ exclusions }}</div>
          <div v-if="search.rows.length" class="caption">Fewest yard changes first, then lowest combined BP. Each target is 80% to 120% of the bridge size. Each refit costs at most 20% of the bridge cost.</div>
        </template>
        <div v-if="search.route === null" class="caption text--secondary">Travel distance is unknown without a starting location and does not affect the ranking.</div>
      </div>
      <v-data-table v-if="search.rows.length" :headers="headers" :items="search.rows" item-key="bridge.id" :items-per-page.sync="table.itemsPerPage" :footer-props="{ itemsPerPageOptions: pageSizes }" :hide-default-footer="search.rows.length <= pageSizes[0]" disable-sort show-expand dense>
        <template #[`item.bridge`]="{ item }">
          <div class="py-1 font-weight-medium"><span class="mr-1">{{ item.bridge.name }}</span><page-link :to="linkTo.propulsion({ class: item.bridge.id })" :name="item.bridge.name" /><page-link :to="linkTo.classPlanner({ class: item.bridge.id })" :name="item.bridge.name" /></div>
          <div class="caption">{{ count(item.bridge.sizeHS * 50, 1) }} t{{ item.bridge.obsolete ? ' · Obsolete' : '' }}</div>
          <div class="caption text--secondary">Limit {{ bp(item.limit) }}</div>
        </template>
        <template #[`item.transitions`]="{ item }">
          <div v-for="step in item.transitions" :key="step.target.id" class="bridge-step">
            <span>{{ step.target.name }}<page-link :to="step.same ? linkTo.propulsion({ class: step.target.id }) : linkTo.shipyards({ from: item.bridge.id, to: step.target.id })" :name="step.same ? step.target.name : `${item.bridge.name} to ${step.target.name}`" /><page-link v-if="!step.same" :to="linkTo.classPlanner({ class: step.target.id })" :name="step.target.name" /></span>
            <span class="text-no-wrap">{{ step.same ? 'Same class' : bp(step.cost) }}</span>
          </div>
        </template>
        <template #[`item.best`]="{ item }">
          <template v-if="item.best">
            <div class="font-weight-medium d-inline-flex align-center">{{ item.best.yard.name }}<page-link :to="linkTo.shipyards({ yard: item.best.yard.id })" :name="item.best.yard.name" /><page-link v-if="item.best.yard.populationId" :to="linkTo.production(item.best.yard.populationId)" :name="item.best.yard.colony || ''" /></div>
            <div class="caption">{{ yardNote(item.best) }}</div>
            <div v-if="item.gaps.length" class="caption">Priced yards only</div>
          </template>
          <span v-else>{{ item.gaps.length ? 'No confirmed yard' : 'No suitable yard' }}</span>
        </template>
        <template #[`item.changes`]="{ item }">
          <template v-if="item.best">
            <div>{{ toolingText(item.best) }}</div>
            <div class="caption">{{ growthText(item.best) }}</div>
          </template>
          <div v-else class="caption">{{ yardReasons(item) }}</div>
        </template>
        <template #[`item.total`]="{ item }">
          <strong v-if="item.best" class="text-no-wrap">{{ bp(item.best.total) }}</strong>
          <span v-else>—</span>
        </template>
        <template #expanded-item="{ headers: columns, item }">
          <td :colspan="columns.length" class="py-2">
            <div class="font-weight-medium">{{ item.bridge.name }} · {{ count(item.capacity) }} t required for the bridge and all targets</div>
            <div v-if="item.options.length" class="caption">Ties favour lower retool BP, then less added capacity, then a free slipway.</div>
            <v-simple-table v-if="item.options.length" dense>
              <thead><tr><th>Yard</th><th>Current tooling</th><th>Direct retool<provenance-mark rule="refit.retool" /></th><th>Continual growth<provenance-mark rule="shipyardGrowth.continualPrice" /></th><th class="text-right">Total</th></tr></thead>
              <tbody>
                <tr v-for="option in item.options" :key="option.yard.id">
                  <td><span class="d-inline-flex align-center">{{ option.yard.name }}<page-link :to="linkTo.shipyards({ yard: option.yard.id })" :name="option.yard.name" /><page-link v-if="option.yard.populationId" :to="linkTo.production(option.yard.populationId)" :name="option.yard.colony || ''" /></span><div class="caption">{{ yardNote(option) }}</div></td>
                  <td>{{ option.tooled ? option.tooled.name : option.light ? 'Light yard' : 'None' }}<span v-if="option.tooled && option.tooled.obsolete"> (obsolete)</span></td>
                  <td>{{ toolingText(option) }}</td>
                  <td>{{ growthText(option) }}<page-link v-if="option.add" :to="linkTo.shipyards({ view: 'growth', yard: option.yard.id, capacity: item.capacity })" :name="`Growth of ${option.yard.name} to ${count(item.capacity)} t`" /></td>
                  <td class="text-right text-no-wrap">{{ bp(option.total) }}</td>
                </tr>
              </tbody>
            </v-simple-table>
            <div v-if="item.options.length && (item.gaps.length || item.blocked.length)" class="caption text--secondary">{{ yardReasons(item) }}</div>
          </td>
        </template>
      </v-data-table>
    </div>
  </v-card>
</template>

<script>
import SectionGuide from '../guide/SectionGuide.vue'
import PageLink from '../page/PageLink.vue'
import PageSection from '../page/PageSection.vue'
import ProvenanceMark from '../page/ProvenanceMark.vue'
import countFormat from '../../mixins/count-format'
import persistedView, { tableView } from '../../mixins/persisted-view'
import { BRIDGE_LIMIT, classRestriction, findBridges } from '../../utilities/bridging'
import { linkTo } from '../../utilities/deep-links'
import { rangeFigure, rangeText } from '../../utilities/math'

const pageSizes = [10, 25, 50]

export default {
  components: { PageLink, PageSection, ProvenanceMark, SectionGuide },
  mixins: [countFormat, persistedView({
    targetIds: { key: 'shipyardsBridgeTargets', scope: 'race', default: [], valid: (ids) => Array.isArray(ids) && ids.every((id) => Number.isInteger(id) && id > 0) && new Set(ids).size === ids.length },
    table: tableView('shipyardsBridgeTable', { itemsPerPage: pageSizes[0], itemsPerPageOptions: pageSizes }),
  })],
  props: {
    classes: { type: Array, required: true },
    yards: { type: Array, required: true },
    context: { type: Object, required: true },
    operations: { type: Object, required: true },
  },
  data() {
    return {
      linkTo,
      limit: BRIDGE_LIMIT,
      pageSizes,
      headers: [
        { text: 'Bridge', value: 'bridge' },
        { text: 'Refit to each target', value: 'transitions' },
        { text: 'Best-priced yard', value: 'best' },
        { text: 'Yard changes', value: 'changes' },
        { text: 'Setup', value: 'total', align: 'end' },
      ],
    }
  },
  computed: {
    targets() {
      return this.targetIds.map((id) => this.context.classesById[id]).filter(Boolean)
    },
    obsolete() {
      return this.targets.some((target) => target.obsolete)
    },
    search() {
      return findBridges({ classes: this.classes, targets: this.targets, yards: this.yards, context: this.context, operations: this.operations })
    },
    exclusions() {
      const { size, cost, flags, unknown } = this.search.rejected

      return [size && `${this.count(size)} outside the size window`, cost && `${this.count(cost)} over the refit limit`, flags && `${this.count(flags)} excluded by class flags`, unknown && `${this.count(unknown)} with missing data`].filter(Boolean).join(' · ')
    },
    bandText() {
      const { low, high } = this.search.band

      return rangeText(low, high, { format: (value) => rangeFigure(this.count(value), { unit: ' t' }) })
    },
  },
  watch: {
    targets: {
      immediate: true,
      handler(targets) {
        if (targets.length !== this.targetIds.length) {
          this.targetIds = targets.map((target) => target.id)
        }
      },
    },
  },
  methods: {
    classRestriction,
    classText(cls) {
      return [cls.name, cls.sizeHS > 0 ? `${this.count(cls.sizeHS * 50, 1)} t` : '', cls.obsolete ? 'Obsolete' : '', classRestriction(cls)].filter(Boolean).join(' · ')
    },
    bp(value) {
      return value === null ? 'unknown' : `${this.count(value, 2)} BP`
    },
    yardNote(option) {
      const { yard, busy } = option

      return [yard.colony, busy ? 'All slipways busy' : '', yard.taskType === 7 ? 'Retool under way' : yard.taskType ? 'Upgrade under way' : ''].filter(Boolean).join(' · ')
    },
    yardReasons(item) {
      return [...item.blocked, item.gaps.length ? `Not known: ${item.gaps.join(', ')}` : ''].filter(Boolean).join('; ') || 'No shipyards recorded'
    },
    toolingText(option) {
      return option.light ? 'Light yard, no tooling' : !option.assign ? 'Already tooled' : !option.tooled ? 'Assign free' : `Retool: ${this.bp(option.retool)}`
    },
    growthText(option) {
      return option.add ? `+${this.count(option.add, 2)} t: ${this.bp(option.growth)}` : 'Capacity fits'
    },
  },
}
</script>

<style lang="scss">
.shipyards-page .bridging {
  .bridge-picker {
    flex: 1 1 340px;
    min-width: 0;
    max-width: 850px;
  }

  .bridge-picker.v-select.v-input--is-dirty .v-select__selections {
    padding-block: 10px 6px;
  }

  .bridge-step {
    display: flex;
    align-items: baseline;
    justify-content: space-between;
    gap: 12px;
  }

  @media (max-width: 959px) {
    .bridge-step {
      display: block;
      padding: 3px 0;

      > span {
        display: block;
      }
    }
  }
}
</style>
