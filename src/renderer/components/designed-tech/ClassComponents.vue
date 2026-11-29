<template>
  <div class="class-components" data-class-components>
    <div v-if="!groups.length" class="body-2 text--secondary">The class mounts no component.</div>
    <div v-for="group in groups" :key="group.name" class="class-components__group" :data-class-group="group.name" :data-class-group-marked="String(group.marked)">
      <div class="class-components__head subtitle-2">{{ group.name }}<v-icon v-if="group.marked" x-small class="ml-1" aria-label="A component of this group is marked">mdi-alert-circle-outline</v-icon></div>
      <div v-for="line in group.lines" :key="line.id" class="class-components__line body-2" :data-class-component="line.id">
        <span class="text-no-wrap">{{ line.text }}</span>
        <span class="caption text--secondary ml-1">{{ line.type }}</span>
        <design-marks v-if="line.marks.length" :marks="line.marks" class="ml-2 caption" />
      </div>
    </div>
  </div>
</template>

<script>
import DesignMarks from './DesignMarks.vue'

// A class's components as the class design lists them (utilities/designed-tech.js `classComponentTree`): each summary group by name, its components by name as `{count}x {name}`, with the marks each carries and a group marked where any of its components is.
export default {
  name: 'ClassComponents',
  components: { DesignMarks },
  props: {
    groups: {
      type: Array,
      required: true,
    },
  },
}
</script>

<style lang="scss">
.class-components {
  column-width: 380px;
  column-gap: 32px;
}

.class-components__group {
  break-inside: avoid;
  margin-bottom: 12px;
}

.class-components__head {
  margin-bottom: 2px;
}

.class-components__line {
  padding: 1px 0 1px 12px;
}
</style>
