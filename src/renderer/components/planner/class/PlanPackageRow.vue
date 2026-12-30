<template>
  <tr :class="{ 'is-selected-row': item.current }" :data-package="item.key" :data-recommended="item.recommended ? 'true' : null">
    <th scope="row"><template v-if="!item.picks.length">None</template><span v-for="(pick, index) in item.picks" :key="pick.component.id" class="plan-packages__pick">{{ countedNames([pick], count) }}{{ index < item.picks.length - 1 ? ',' : '' }}</span><div v-if="item.lightest" class="caption text--secondary" data-plan="lightest">Lightest package found</div></th>
    <td v-for="(column, index) in columns" :key="column.key" class="text-right" :data-figure="column.name">
      <span v-if="words(item, column)">{{ words(item, column) }}</span>
      <plan-figure v-else :value="shown(item.evaluation, column)" :from="item.current || words(fit, column) ? null : shown(fit.evaluation, column)" :digits="digits[index]" :result="item.evaluation.figures[column.key]" />
    </td>
    <td class="text-no-wrap" data-figure="type">{{ type }}<div v-if="!item.current && type !== typeOf(fit)" class="caption warning--text" data-plan="type-change">Changed from {{ typeOf(fit).toLowerCase() }}</div></td>
    <td v-if="verdicts" class="plan-packages__words"><brief-verdict :verdict="judged.verdict" /> {{ judged.text }}</td>
    <td v-if="warned" class="plan-packages__words"><warning-text :text="warning" /></td>
    <td v-if="editable" class="text-right plan-packages__action">
      <span v-if="item.current" class="caption text--secondary">In the fit</span>
      <v-btn v-else x-small :outlined="!item.recommended" :depressed="item.recommended" :color="item.recommended ? 'primary' : undefined" :aria-label="`Use the package ${countedNames(item.picks, count) || 'without parts'}`" data-plan-action="use-package" @click="$emit('use', item)">Use</v-btn>
    </td>
  </tr>
</template>

<script>
import { judgePackages, outlasts } from '../../../utilities/class-packages'
import { TYPE_WORDS, countedNames, shownFigure } from '../../../utilities/class-plan-view'
import { newWarnings } from '../../../utilities/class-sweeps'
import { MAINTENANCE_LIFE_YEARS } from '../../../utilities/design-rules'
import BriefVerdict from '../BriefVerdict.vue'
import PlanFigure from './PlanFigure.vue'
import WarningText from './WarningText.vue'
import planFormat from './plan-format'

// What a commercial class, which has no failures, shows in place of a figure.
const NO_FAILURES = Object.freeze({ failureRate: 'None', maintenanceLife: 'No failures' })

// One package of PlanPackages, or the one in the fit (`current`), against the fit. `verdicts` are those of `arrangePackages`, null without a requirement.
export default {
  name: 'PlanPackageRow',
  components: { BriefVerdict, PlanFigure, WarningText },
  mixins: [planFormat],
  props: {
    item: { type: Object, required: true },
    fit: { type: Object, required: true },
    columns: { type: Array, required: true },
    digits: { type: Array, required: true },
    verdicts: { type: Map, default: null },
    brief: { type: Object, required: true },
    warned: { type: Boolean, required: true },
    editable: { type: Boolean, required: true },
  },
  computed: {
    type() {
      return this.typeOf(this.item)
    },
    judged() {
      return this.verdicts.get(this.item.key) || judgePackages(this.brief, [this.item], this.count)[0]
    },
    warning() {
      return newWarnings(this.item.evaluation, this.fit.evaluation)
    },
  },
  methods: {
    countedNames,
    shown: shownFigure,
    typeOf({ evaluation }) {
      return TYPE_WORDS[evaluation.classification ? evaluation.classification.status : 'unavailable']
    },
    // What stands in place of a figure that is not a number, empty when it is one or is not known.
    words({ evaluation }, { key }) {
      if (evaluation.classification && evaluation.classification.commercial) return NO_FAILURES[key] || ''

      return key === 'maintenanceLife' && outlasts(evaluation) ? `Over ${MAINTENANCE_LIFE_YEARS} years` : ''
    },
  },
}
</script>
