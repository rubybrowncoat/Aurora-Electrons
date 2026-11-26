<script>
import Vue from 'vue'

// System IDs are numbers; Vuetify's general selection search scans every item for every selected system.
export default {
  name: 'SystemSelect',
  extends: Vue.component('VAutocomplete'),
  methods: {
    setSelectedItems() {
      const { allItems, internalValue } = this
      const byId = new Map(allItems.map((item) => [item.SystemID, item]))

      this.selectedItems = (Array.isArray(internalValue) ? internalValue : [internalValue]).filter((id) => byId.has(id)).map((id) => byId.get(id))

      if (!this.isFocused) {
        this.setSearch()
      }
    },
  },
}
</script>
