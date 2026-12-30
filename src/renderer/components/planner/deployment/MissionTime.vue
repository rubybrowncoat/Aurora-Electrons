<template>
  <div class="mission-time panel-body body-2" data-mission="time">
    <dl class="mission-time__parts">
      <div v-for="part in times.parts" :key="part.key" :data-time="part.key" :class="{ 'mission-time__sum': part.key === 'total' }">
        <dt class="caption text--secondary">{{ part.label }}{{ part.key === 'total' && times.planned ? ', as planned' : '' }}</dt>
        <dd><template v-if="known(part.result)">{{ part.bound ? `at ${part.bound} ` : '' }}{{ count(part.result.value, 1) }} d</template><span v-else class="text--secondary" data-unknown>Unknown<provenance-mark :result="part.result" /></span></dd>
      </div>
    </dl>
    <div v-if="times.spare" class="caption text--secondary">Waits are taken at their longest. The mission can be up to {{ duration(times.spare) }} shorter.</div>
  </div>
</template>

<script>
import { isAvailable } from '../../../utilities/provenance'
import ProvenanceMark from '../../page/ProvenanceMark.vue'
import planFormat from '../class/plan-format'

// What the time of the mission is made of, beside the time its distance takes at the cruise speed. `times` is `missionTimes`.
export default {
  name: 'MissionTime',
  components: { ProvenanceMark },
  mixins: [planFormat],
  props: {
    times: { type: Object, required: true },
  },
  methods: {
    known: isAvailable,
  },
}
</script>

<style lang="scss">
.mission-time__parts {
  display: flex;
  flex-wrap: wrap;
  gap: 4px 28px;
  margin: 0;

  dd {
    margin: 0;
    font-variant-numeric: tabular-nums;
  }

  .mission-time__sum dd {
    font-weight: 500;
  }
}
</style>
