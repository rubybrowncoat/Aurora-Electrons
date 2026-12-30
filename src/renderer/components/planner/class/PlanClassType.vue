<template>
  <v-card is="page-section" section="class-planner.type" class="panel" data-summary="See what makes the fit military or commercial, and what follows for yards and maintenance." elevation="1">
    <div class="panel-head">
      <span>Military or commercial</span>
      <span class="body-2 text--secondary">{{ fit.name }}</span>
    </div>
    <section-guide topic="class-planner.type" />
    <template v-if="open">
      <div v-if="!classification" class="panel-body text--secondary">The type is not known until the hull can be worked out. Missing: {{ evaluation.missing.join('; ') }}.</div>
      <template v-else>
        <div v-guide-anchor="'class-planner.type.verdict'" class="panel-body" data-plan="type">
          <div class="subtitle-1"><strong>{{ word(classification.status) }}</strong><provenance-mark :result="classification.result" /><span v-if="baseline && baseline.saved" class="body-2 text--secondary ml-3">Saved class: {{ word(savedType) }}</span></div>
          <div v-if="classification.missing.length" class="warning--text mt-1">Not known: {{ classification.missing.join('; ') }}.</div>
          <div v-if="consequence" class="mt-1">{{ consequence }}</div>
          <v-btn v-if="baseId" small outlined class="mt-3" :to="refitLink" data-plan-action="refit"><v-icon small left>mdi-hammer-wrench</v-icon>Refits from the saved class</v-btn>
        </div>
        <v-simple-table v-if="classification.reasons.length" v-guide-anchor="'class-planner.type.reasons'" dense class="plan-type" data-plan="reasons">
          <thead>
            <tr>
              <th scope="col">Military because of</th>
              <th scope="col" class="text-right">Fit</th>
              <th scope="col" class="text-right">Commercial limit</th>
              <th scope="col">Parts</th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="reason in classification.reasons" :key="reason.clause" :data-reason="reason.clause">
              <td>{{ reason.label }}</td>
              <td class="text-right text-no-wrap">{{ count(reason.figure, 2) }} {{ reason.units }}</td>
              <td class="text-right text-no-wrap">{{ reason.bound === 'max' ? reason.limit === 0 ? 'none' : `${reason.limit} ${reason.units} or less` : `${reason.limit} ${reason.units} or more` }}</td>
              <td class="plan-type__parts">{{ countedNames(reason.entries, count) || '—' }}</td>
            </tr>
          </tbody>
        </v-simple-table>
      </template>
    </template>
  </v-card>
</template>

<script>
import { TYPE_WORDS, countedNames } from '../../../utilities/class-plan-view'
import { linkTo } from '../../../utilities/deep-links'
import SectionGuide from '../../guide/SectionGuide.vue'
import PageSection from '../../page/PageSection.vue'
import ProvenanceMark from '../../page/ProvenanceMark.vue'
import planSection from './plan-section'

export default {
  name: 'PlanClassType',
  components: { PageSection, ProvenanceMark, SectionGuide },
  mixins: [planSection('class-planner.type')],
  computed: {
    classification() {
      return this.evaluation.classification
    },
    baseId() {
      return this.plan.baseId
    },
    refitLink() {
      return linkTo.shipyards({ view: 'refits', from: this.baseId })
    },
    savedType() {
      const { classification } = this.baseline.evaluation

      return classification && classification.stored.value ? classification.stored.value : 'unavailable'
    },
    consequence() {
      const { commercial } = this.classification

      return commercial === null ? '' : commercial ? 'Commercial and naval yards can build it, and it has no maintenance failures.' : 'It needs a naval yard, and maintenance facilities or its own supplies.'
    },
  },
  methods: {
    countedNames,
    word(status) {
      return TYPE_WORDS[status]
    },
  },
}
</script>

<style lang="scss">
.plan-type td {
  padding-top: 6px !important;
  padding-bottom: 6px !important;
}

.plan-type__parts {
  min-width: 220px;
  overflow-wrap: anywhere;
}
</style>
