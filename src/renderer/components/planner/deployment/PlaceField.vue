<template>
  <div class="place-field">
    <place-picker :label="`Search for ${label.toLowerCase()}`" :groups="groups" @need="(group) => $emit('need', group)" @pick="(item) => $emit('pick', item)">
      <template #activator="{ on, attrs }">
        <v-btn outlined class="place-field__button text-none" :aria-label="`${label}: ${text}`" v-bind="attrs" v-on="on">
          <v-icon small left>{{ item && item.icon ? item.icon : 'mdi-map-marker-outline' }}</v-icon>
          <span class="place-field__name" :class="{ 'text--secondary': !item, 'warning--text': item && item.unavailable && !item.reading }">{{ text }}</span>
          <v-icon small right>mdi-menu-down</v-icon>
        </v-btn>
      </template>
    </place-picker>
    <v-btn v-if="item && clearable" icon small :aria-label="`Clear ${label.toLowerCase()}`" @click="$emit('clear')"><v-icon small>mdi-close</v-icon></v-btn>
  </div>
</template>

<script>
import PlacePicker from '../../routes/PlacePicker.vue'

// One place of the mission, picked with Route Finder's picker. `item` is a place, `{ key, name, unavailable, reading }` for one the save does not hold or that is still being read, or null for none.
export default {
  name: 'PlaceField',
  components: { PlacePicker },
  props: {
    label: { type: String, required: true },
    item: { type: Object, default: null },
    groups: { type: Array, required: true },
    clearable: { type: Boolean, default: true },
  },
  computed: {
    text() {
      const { item } = this

      if (!item) return 'Select a place'
      if (item.reading) return 'Reading the place…'

      return item.unavailable ? `${item.name} (not in this save)` : item.name
    },
  },
}
</script>

<style lang="scss">
.place-field {
  display: flex;
  align-items: center;
  gap: 4px;
  min-width: 0;

  .place-field__button {
    flex: 1 1 auto;
    min-width: 0 !important;
    height: 40px !important;
    border-color: var(--ae-border);
    font-weight: 400;
    letter-spacing: normal;

    .v-btn__content {
      min-width: 0;
      justify-content: flex-start;
    }
  }

  .place-field__name {
    flex: 1 1 auto;
    overflow: hidden;
    text-align: left;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
}
</style>
