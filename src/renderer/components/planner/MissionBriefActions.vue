<template>
  <span class="d-flex align-center flex-wrap">
    <v-menu offset-y>
      <template #activator="{ on, attrs }">
        <v-btn small text class="mr-1" v-bind="attrs" data-brief="preset-menu" v-on="on"><v-icon small left>mdi-playlist-plus</v-icon>Preset</v-btn>
      </template>
      <v-list dense>
        <v-list-item v-for="preset in presets" :key="preset.key" :data-brief="`preset-${preset.key}`" @click="$emit('preset', preset.key)">
          <v-list-item-content>
            <v-list-item-title>{{ preset.label }}</v-list-item-title>
            <v-list-item-subtitle>{{ preset.summary }}</v-list-item-subtitle>
          </v-list-item-content>
        </v-list-item>
      </v-list>
    </v-menu>
    <v-btn small text class="mr-1" data-brief="new" @click="$emit('new')"><v-icon small left>mdi-file-plus-outline</v-icon>New</v-btn>
    <v-btn small color="primary" class="mr-1" :disabled="!canSave" data-brief="save" @click="$emit('save')"><v-icon small left>mdi-content-save-outline</v-icon>{{ selected ? 'Save' : 'Save as new' }}</v-btn>
    <v-btn small text :disabled="!selected" data-brief="delete" @click="$emit('remove')"><v-icon small left>mdi-delete-outline</v-icon>Delete</v-btn>
  </span>
</template>

<script>
// The controls of a mission brief in the head of its section. `selected` says whether the draft was opened from a saved brief.
export default {
  name: 'MissionBriefActions',
  props: {
    presets: { type: Array, required: true },
    selected: { type: Boolean, default: false },
    canSave: { type: Boolean, default: false },
  },
}
</script>
