<template>
  <div class="fleet-basis" data-fleet-basis>
    <v-chip v-for="chip in chips" :key="chip.key" small outlined :data-fleet-basis-chip="chip.key" :data-missing="chip.missing ? '' : null">{{ chip.text }}</v-chip>
    <v-btn small text color="primary" :to="to" data-fleet-basis-link><v-icon small left>{{ icon }}</v-icon>Set in the Sensor Planner</v-btn>
  </div>
</template>

<script>
import { linkTo } from '../../utilities/deep-links'
import { pageByRoute } from '../../utilities/navigation'

// What a section of the Fleet mode rests on, in its heading on a custom page, where the inputs of the mode are not drawn: `chips` as `{ key, text, missing }`, the parts not entered named as missing, and the way to the mode, where all of it is set.
export default {
  name: 'FleetBasis',
  props: {
    chips: { type: Array, required: true },
  },
  data() {
    const to = linkTo.sensors({ mode: 'fleet' })

    return { to, icon: pageByRoute[to.path].icon }
  },
}
</script>

<style lang="scss" scoped>
.fleet-basis {
  display: flex;
  flex: 0 0 100%;
  flex-wrap: wrap;
  align-items: center;
  gap: 6px;
}
</style>
