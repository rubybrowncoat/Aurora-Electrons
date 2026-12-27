<template>
  <v-menu v-model="open" offset-y max-height="70vh">
    <template #activator="{ on, attrs }">
      <v-btn v-bind="attrs" small outlined :disabled="disabled" data-theme-actions v-on="on">Theme actions<v-icon small right>mdi-menu-down</v-icon></v-btn>
    </template>
    <v-list dense class="theme-options" role="menu" aria-label="Theme actions">
      <v-list-item v-for="item in commands" :key="item.id" :disabled="item.disabled" role="menuitem" :data-theme-action="item.id" @click="$emit('command', item.id)">
        <v-list-item-title>{{ item.label }}</v-list-item-title>
      </v-list-item>
      <v-divider />
      <v-list-item role="menuitem" :disabled="!removable" data-theme-action="delete" @click="$emit('command', 'delete')">
        <v-list-item-title :class="{ 'error--text': removable }">{{ preset ? 'Delete XML preset…' : 'Delete library theme…' }}</v-list-item-title>
      </v-list-item>
    </v-list>
  </v-menu>
</template>

<script>
export default {
  props: {
    disabled: Boolean,
    removable: Boolean,
    preset: Boolean,
    connected: Boolean,
    writable: Boolean,
    missing: Boolean,
  },
  data () { return { open: false } },
  computed: {
    commands () {
      const entries = [
        { id: 'new', label: 'New theme…' },
        { id: 'duplicate', label: 'Duplicate draft…' },
        { id: 'portable', label: 'Import or export a complete theme…' },
        { id: 'xml', label: 'Load XML…' },
        { id: 'export', label: 'Export AuroraConfig.xml' },
      ]
      if (this.connected) {
        entries.push({ id: 'reload', label: 'Load from Aurora', disabled: this.missing }, { id: 'preset', label: 'Save XML preset…', disabled: !this.writable })
      }
      return entries
    },
  },
}
</script>

<style scoped>
.theme-options .v-list-item__title { white-space: normal; overflow-wrap: anywhere; line-height: 1.4; }
</style>
