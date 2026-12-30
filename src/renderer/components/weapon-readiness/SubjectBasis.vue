<template>
  <div class="subject-basis" data-subject-basis>
    <v-chip v-for="chip in chips" :key="chip.key" small outlined :data-subject-chip="chip.key" :data-missing="chip.missing ? '' : null">{{ chip.text }}</v-chip>
    <v-btn v-if="to" small text color="primary" :to="to" data-subject-link><v-icon small left>{{ icon }}</v-icon>{{ pinned ? 'Open in' : 'Set in' }} Weapon Readiness</v-btn>
  </div>
</template>

<script>
import { pageByRoute } from '../../utilities/navigation'

// Whose weapons a section of Weapon Readiness lists, in its heading on a custom page, where the pickers are not drawn: `chips` as `{ key, text, missing }`, and the way to the page (`to`), where the fleet and the ship are set unless the section has its own (`pinned`). `to` is null where the save does not have what the section is set to.
export default {
  name: 'SubjectBasis',
  props: {
    chips: { type: Array, required: true },
    to: { type: Object, default: null },
    pinned: { type: Boolean, default: false },
  },
  computed: {
    icon() {
      return pageByRoute[this.to.path].icon
    },
  },
}
</script>

<style lang="scss" scoped>
.subject-basis {
  display: flex;
  flex: 0 0 100%;
  flex-wrap: wrap;
  align-items: center;
  gap: 6px;
}
</style>
