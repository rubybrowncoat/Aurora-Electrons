<template>
  <v-card is="page-section" section="deployment.checklist" class="panel" data-summary="Compare what the mission needs with what the ships have, budget by budget." elevation="1">
    <div class="panel-head">
      <span>Checklist<provenance-mark status="estimated" label /></span>
    </div>
    <section-guide topic="deployment.checklist" />
    <div class="panel-body">
      <div v-guide-anchor="'deployment.checklist.limits'" class="deployment-checklist__limits">
        <plan-number v-for="field in fields" :key="field.key" :value="percent(limits[field.key])" :name="field.name" :label="field.label" suffix="%" :min="0" :above="field.above" :max="field.max" :data-limit="field.key" @change="(value) => $emit('limits', { ...limits, [field.key]: value / 100 })" />
      </div>
    </div>
    <div v-if="cause" class="panel-body pt-0 pb-2 body-2" :data-cause="cause.names.length">{{ causeText }}</div>
    <v-simple-table v-guide-anchor="'deployment.checklist.table'" dense class="deployment-checklist">
      <thead>
        <tr>
          <th scope="col">Budget</th>
          <th scope="col">Result</th>
          <th scope="col" class="text-no-wrap">Limiting ship</th>
          <th scope="col" class="text-right">{{ halted || evaluation.doubt ? 'Required as planned' : 'Required' }}</th>
          <th scope="col" class="text-right">Actual</th>
          <th scope="col" class="text-right deployment-checklist__last">Lasts (days)</th>
        </tr>
      </thead>
      <tbody>
        <template v-for="row in rows">
          <tr :key="row.key" :data-check="row.key" :data-status="row.status" :class="{ 'deployment-checklist__extra': row.hypothetical }">
            <th scope="row">{{ row.label }} ({{ row.units }})<span v-if="row.hypothetical" class="caption text--secondary d-block">Hypothetical, not counted</span></th>
            <td class="text-no-wrap"><v-icon small :color="row.color" class="mr-1">{{ row.icon }}</v-icon>{{ row.text }}</td>
            <td data-cell="limiter"><span v-if="row.limiter" class="text-no-wrap">{{ row.limiter.name }}<page-link v-if="classLink(row)" :to="classLink(row)" :name="planName || shipClassLabel(row.shipClass.className, row.shipClass.ShipClassID)" class="ml-1" data-limit-link="class" /><page-link v-if="supportOf(row)" :to="supportOf(row)" :name="`support of ${subjectName}`" data-limit-link="support" /></span><span v-else class="text--secondary" :data-unsure="row.unsure.length || null">{{ row.unsure.length ? 'Unknown' : 'None' }}</span></td>
            <td class="text-right" data-cell="required"><mission-figure v-if="row.figures" :result="row.required" :digits="row.digits" /></td>
            <td class="text-right" data-cell="actual"><mission-figure v-if="row.figures" :result="row.actual" :digits="row.digits" :bound="row.mostActual ? 'most' : null" /></td>
            <td class="text-right" data-cell="lasts"><mission-figure v-if="row.ship" :result="row.lasts" :digits="1" :bound="row.mostLasts ? 'most' : null" /></td>
          </tr>
          <tr v-if="row.failing.length > (row.limiter ? 1 : 0) || row.reasons.length || row.exempt" :key="`${row.key}-why`" class="deployment-checklist__why">
            <td colspan="6" class="body-2">
              <div v-if="row.failing.length > (row.limiter ? 1 : 0)">Not met by {{ nameList(row.failing, 5) }}.</div>
              <div v-if="row.exempt" class="text--secondary" data-exempt>{{ count(row.exempt) }} {{ row.exempt === 1 ? 'ship is exempt from maintenance, draws no upkeep and is not counted.' : 'ships are exempt from maintenance, draw no upkeep and are not counted.' }}</div>
              <div v-for="group in row.reasons" :key="group.reason" class="text--secondary">{{ single ? sentence(group.reason) : group.text }}</div>
            </td>
          </tr>
        </template>
      </tbody>
    </v-simple-table>
    <div v-if="evaluation.cycleNote" class="panel-body pt-3 pb-0 caption text--secondary" data-cycle-note>The months are {{ evaluation.cycleNote }}.</div>
    <div v-if="reach.length" class="panel-body pt-3 body-2" data-mission="reach">
      <div v-for="line in reach" :key="line.key" :data-reach="line.key" :data-answer="String(line.answer)">{{ line.text }}</div>
    </div>
  </v-card>
</template>

<script>
import classLabels from '../../../mixins/ship-class-label'
import { place } from '../../../utilities/deep-links'
import { shipClassLink, supportLink } from '../../../utilities/deployment-links'
import { checklistCause, checklistRows, haltOf, nameList, sentence } from '../../../utilities/deployment-view'
import SectionGuide from '../../guide/SectionGuide.vue'
import PageLink from '../../page/PageLink.vue'
import PageSection from '../../page/PageSection.vue'
import ProvenanceMark from '../../page/ProvenanceMark.vue'
import planFormat from '../class/plan-format'
import PlanNumber from '../class/PlanNumber.vue'
import MissionFigure from './MissionFigure.vue'

const FIELDS = Object.freeze([
  { key: 'fuelReserve', label: 'Fuel to keep', name: 'Fuel to keep in percent of the tanks', max: 100, above: false },
  { key: 'supplyReserve', label: 'Supplies to keep', name: 'Supplies to keep in percent of the stores', max: 100, above: false },
  { key: 'deploymentShare', label: 'Deployment limit', name: 'Deployment limit in percent of the planned months', max: 1000, above: true },
])

const ANSWERS = Object.freeze({ true: (fuel) => `${sentence(fuel)} takes every ship`, false: (fuel) => `${sentence(fuel)} does not take every ship`, null: (fuel) => `It is unknown whether ${fuel} takes every ship` })

// What the mission asks of each budget against what the ship that runs out first has, under the limits the player sets.
export default {
  name: 'DeploymentChecklist',
  components: { MissionFigure, PageLink, PageSection, PlanNumber, ProvenanceMark, SectionGuide },
  mixins: [planFormat, classLabels],
  props: {
    evaluation: { type: Object, required: true },
    limits: { type: Object, required: true },
    subject: { type: Object, required: true },
    subjectName: { type: String, required: true },
    // The alternative of a class plan that is flown, empty for a fleet or a class.
    planName: { type: String, default: '' },
  },
  data: () => ({ fields: FIELDS }),
  computed: {
    rows() {
      return Object.freeze(checklistRows(this.evaluation))
    },
    cause() {
      return checklistCause(this.evaluation)
    },
    causeText() {
      const { names, all, reason } = this.cause
      const of = this.single ? '' : all ? ` for all ${this.count(names.length)} ships` : ` for ${nameList(names, 5)}`

      return `Unknown${of}. ${sentence(reason).replace(/\.$/, '')}.`
    },
    halted() {
      return haltOf(this.evaluation) !== null
    },
    single() {
      return this.evaluation.ships.length === 1
    },
    // A set number of days has no place to reach.
    reach() {
      const { mission, reaches } = this.evaluation

      if (mission.mode !== 'route' || !mission.segments) return []

      const { segments, destinationLeg, returns } = mission
      const fuel = segments.some(({ kind }) => kind === 'stop') ? 'the fuel aboard with that of the stops' : 'the fuel aboard'
      const line = (key, answer, where) => ({ key, answer, text: `${ANSWERS[answer](fuel)} ${where}.` })
      const lines = [line('out', reaches.destination, `to ${segments[destinationLeg].to.name}`)]

      if (returns) {
        const { to } = segments[segments.length - 1]
        const start = this.subject.type === 'fleet' && to.key === place.fleet(this.subject.id)

        lines.push(line('back', reaches.home, start ? 'back to the start' : `to ${to.name} on the way back`))
      }

      return lines
    },
  },
  methods: {
    nameList,
    sentence,
    classLink({ shipClass }) {
      return shipClass && shipClassLink(this.subject, shipClass, this.planName || null)
    },
    supportOf({ key }) {
      return supportLink(this.subject, key)
    },
    percent(share) {
      return Number((share * 100).toPrecision(12))
    },
  },
}
</script>

<style lang="scss">
.deployment-checklist__limits {
  display: flex;
  flex-wrap: wrap;
  gap: 12px;
  padding-top: 6px;

  > .plan-number {
    flex: 1 1 130px;
    max-width: 200px;
  }
}

.deployment-checklist {
  tbody th {
    width: 26%;
    font-weight: 400;
  }

  tbody th,
  tbody td {
    height: auto !important;
    padding-top: 6px !important;
    padding-bottom: 6px !important;
  }

  th,
  td {
    padding-left: 8px !important;
    padding-right: 8px !important;
  }

  th:first-child,
  td:first-child {
    padding-left: 24px !important;
  }

  th:last-child,
  td:last-child {
    padding-right: 24px !important;
  }

  th {
    white-space: normal !important;
  }

  .deployment-checklist__last {
    white-space: nowrap !important;
  }

  .deployment-checklist__extra {
    color: var(--ae-muted);
  }

  .deployment-checklist__why > td {
    border-top: 0 !important;
    padding-top: 0 !important;
  }

  tr:hover {
    background: transparent !important;
  }
}
</style>
