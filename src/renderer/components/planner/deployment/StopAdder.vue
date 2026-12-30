<template>
  <place-picker label="Search for a place to stop at" :groups="groups" @need="(group) => $emit('need', group)" @pick="(place) => $emit('pick', place)">
    <template #activator="{ on, attrs }">
      <v-btn :small="outlined" :x-small="!outlined" :outlined="outlined" :text="!outlined" :disabled="disabled" data-stop-action="add" v-bind="attrs" v-on="on"><v-icon small left>mdi-plus</v-icon>Add a stop</v-btn>
    </template>
  </place-picker>
</template>

<script>
import PlacePicker from '../../routes/PlacePicker.vue'

// The button that adds a stop with the place it is at, so that no stop is ever without one.
export default {
  name: 'StopAdder',
  components: { PlacePicker },
  props: {
    groups: { type: Array, required: true },
    disabled: { type: Boolean, default: false },
    outlined: { type: Boolean, default: false },
  },
}
</script>
