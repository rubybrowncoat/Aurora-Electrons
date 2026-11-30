<template>
  <v-autocomplete :value="value" :items="items" :filter="iconMatches" :loading="loading" label="Icon" dense outlined hide-details clearable :placeholder="iconName(fallback)" :prepend-inner-icon="value || fallback" :menu-props="{ maxHeight: 320 }" no-data-text="No icon matches" class="icon-picker" data-icon-picker v-bind="$attrs" @focus="load" @change="(icon) => $emit('change', icon || null)">
    <template #item="{ item }">
      <v-list-item-icon class="icon-picker__icon"><v-icon>{{ item.value }}</v-icon></v-list-item-icon>
      <v-list-item-content><v-list-item-title>{{ item.text }}</v-list-item-title></v-list-item-content>
    </template>
  </v-autocomplete>
</template>

<script>
import { iconMatches, iconName, loadIcons } from '../../utilities/icons'

// The icon of a custom page or a custom category (utilities/sections.js): a search by name, alias or tag over every icon of the font the app ships, each drawn beside its name. The list is read on the first focus of the field (utilities/icons.js `loadIcons`); until then the field offers the chosen icon alone. Attributes given to the picker land on its input, as on any field. `value` null stands for the default, `fallback`, which the field draws and names while nothing is chosen; clearing goes back to it. Emits `change` with the icon or null.
export default {
  name: 'IconPicker',
  // The attributes given (a `data-*` hook) go to the field's input, as they do on any other field.
  inheritAttrs: false,
  props: {
    value: { type: String, default: null },
    fallback: { type: String, required: true },
  },
  data: () => ({ all: null, loading: false }),
  computed: {
    items () { return this.all || (this.value ? [{ value: this.value, text: iconName(this.value), words: iconName(this.value) }] : []) },
  },
  methods: {
    iconName,
    // Vuetify's filter, `(item, query)`.
    iconMatches: (item, query) => iconMatches(item, query),
    async load () {
      if (this.all || this.loading) return

      this.loading = true
      try {
        this.all = await loadIcons()
      } finally {
        this.loading = false
      }
    },
  },
}
</script>

<style lang="scss" scoped>
.icon-picker__icon {
  margin-right: 12px !important;
}
</style>
