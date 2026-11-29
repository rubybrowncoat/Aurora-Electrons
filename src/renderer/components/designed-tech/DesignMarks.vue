<template>
  <span class="design-marks">
    <span v-for="mark in marks" :key="`${mark.key}-${stateOf(mark)}`" class="design-mark" :class="toneOf(mark)" :data-design-mark="mark.key" :data-design-mark-state="stateOf(mark)">
      <help-tooltip :text="titleOf(mark)" dedicated>
        <template #activator="{ on, attrs }">
          <span class="design-mark__body text-no-wrap" v-bind="attrs" v-on="on"><v-icon x-small class="design-mark__icon" :class="toneOf(mark)">{{ iconOf(mark) }}</v-icon>{{ labelOf(mark) }}</span>
        </template>
      </help-tooltip>
    </span>
  </span>
</template>

<script>
import HelpTooltip from '../help/HelpTooltip.vue'
import { PROTOTYPE_KINDS } from '../../utilities/designed-tech'

const ICONS = { unresearched: 'mdi-help-rhombus-outline', prototype: 'mdi-flask-outline', obsolete: 'mdi-archive-outline', crewQuarters: 'mdi-bed-outline' }
const TONES = { unresearched: 'error--text', prototype: 'info--text', obsolete: 'warning--text', crewQuarters: 'warning--text' }
const UNKNOWN_LABELS = { prototype: 'Prototype flag not stored', obsolete: 'Obsolete flag not stored', crewQuarters: 'Crew quarters test not settled' }
const PROTOTYPE_TITLES = {
  1: 'A prototype (P): a design made for class planning, not researched.',
  2: 'A future technology prototype (FP): a design made with technology the race has not researched.',
  3: 'A research prototype (RP): a prototype the race is to research; once researched at a population it is an ordinary design.',
}

const factor = (value) => String(Number(value.toFixed(2)))

// The marks of a design (utilities/designed-tech.js `marksOf`), each with an icon and its name, so none rests on colour alone: not researched by the race, a prototype by kind, obsolete, and the Crew Quarters warning of a class. A mark whose flag the save does not hold reads as not stored.
export default {
  name: 'DesignMarks',
  components: { HelpTooltip },
  props: {
    marks: {
      type: Array,
      required: true,
    },
  },
  methods: {
    stateOf(mark) {
      return mark.unknown ? 'unknown' : mark.kind ? String(mark.kind) : 'set'
    },
    toneOf(mark) {
      return mark.unknown ? 'text--secondary' : TONES[mark.key]
    },
    iconOf(mark) {
      return mark.unknown ? 'mdi-help-circle-outline' : ICONS[mark.key]
    },
    labelOf(mark) {
      if (mark.unknown) {
        return UNKNOWN_LABELS[mark.key]
      }

      return { unresearched: 'Not researched', prototype: PROTOTYPE_KINDS[mark.kind], obsolete: 'Obsolete', crewQuarters: 'Above racial crew design' }[mark.key]
    },
    titleOf(mark) {
      if (mark.key === 'crewQuarters') {
        return mark.unknown ? 'The class\'s crew design factor, the race\'s Crew Quarter Design technology or a flag of the design is not in the save, so whether the class design marks these crew quarters is not known.' : `The class keeps a crew design factor of ${factor(mark.classFactor)}, above the ${factor(mark.raceFactor)} of the race's most advanced Crew Quarter Design technology: its crew quarters are larger than a class designed now would need.`
      } else if (mark.unknown) {
        return mark.key === 'prototype' ? 'The save holds no prototype flag for this design.' : 'The save holds no obsolete flag of the race for this design.'
      }

      return { unresearched: 'The race holds no research of this design: the class design marks it as an alien component, as on a class taken from another race.', prototype: PROTOTYPE_TITLES[mark.kind], obsolete: 'The race has marked this design obsolete: the game hides it from its design lists, and classes that mount it keep it.' }[mark.key]
    },
  },
}
</script>

<style lang="scss">
.design-marks {
  display: inline-flex;
  flex-wrap: wrap;
  gap: 0 8px;
}

.design-mark {
  font-weight: 500;
}

.design-mark__icon {
  margin-right: 2px;
  vertical-align: baseline;
}
</style>
