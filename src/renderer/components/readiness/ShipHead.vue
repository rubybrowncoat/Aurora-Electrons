<template>
  <div class="ship-head" :class="{ 'ship-head--listed': folds }">
    <v-btn v-if="folds" icon small :aria-label="`${open ? 'Close' : 'Open'} the ${subject} of ${ship.name}`" :aria-expanded="String(open)" data-ship-toggle @click="$emit('toggle')"><v-icon small>{{ open ? 'mdi-chevron-down' : 'mdi-chevron-right' }}</v-icon></v-btn>
    <div class="ship-head__name"><span class="font-weight-medium">{{ ship.name }}</span> <span class="caption text--secondary ml-2">{{ shipClassLabel(ship.className, ship.classId) || 'Class not in the save' }}</span></div>
    <div class="ship-head__facts"><slot /></div>
  </div>
</template>

<script>
import classLabels from '../../mixins/ship-class-label'

// The line that names a ship in a list of a fleet, with the button that opens it where there are several, and what the list says of it beside the name. In a list the names take one width, so that what is beside them lines up from ship to ship.
export default {
  name: 'ShipHead',
  mixins: [classLabels],
  props: {
    ship: { type: Object, required: true },
    // What opens under it, for the name of the button.
    subject: { type: String, required: true },
    folds: { type: Boolean, default: false },
    open: { type: Boolean, default: false },
  },
}
</script>

<style lang="scss" scoped>
.ship-head {
  display: flex;
  align-items: baseline;
  gap: 4px 12px;
}

.ship-head__facts {
  display: flex;
  flex: 1 1 0;
  flex-wrap: wrap;
  align-items: baseline;
  gap: 2px 12px;
  min-width: 0;
  font-size: calc(13px * var(--ae-font-scale));
  font-variant-numeric: tabular-nums;
}

.ship-head--listed .ship-head__name {
  flex: 0 0 min(300px, 40%);
}
</style>
