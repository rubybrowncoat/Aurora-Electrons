<template>
  <div class="assumed-defence" data-assumed-inputs>
    <div class="caption text--secondary mb-2">These change the hypothetical column alone and are forgotten when the page closes. All weapons of a design go together; a single-weapon fire control takes the first.</div>
    <div v-for="control in mixed" :key="`mixed ${control.id}`" class="caption mb-2" :data-mixed="control.id">The copies of {{ control.name }} are in different modes in the save. Weapons assumed for it go on #1.</div>
    <div class="assumed-defence__fields">
      <label v-for="field in addedFields" :key="field.kind" class="assumed-defence__field"><span class="caption text--secondary">{{ field.label }}</span><v-text-field :value="assumed.added[field.kind]" type="number" min="0" :max="limit" step="1" dense outlined hide-details :data-assume-added="field.kind" @input="add(field.kind, $event)" /></label>
      <label v-for="weapon in ship.weapons" :key="weapon.id" class="assumed-defence__field assumed-defence__field--wide"><span class="caption text--secondary">{{ count(weapon.working) }} × {{ weapon.name }}</span><v-select :value="assumed.choices[weapon.id] || saved" :items="controlItems" :aria-label="`Fire control assumed for ${weapon.name}`" dense outlined hide-details :data-assume-weapon="weapon.id" @change="choose(weapon.id, $event)" /></label>
      <label v-for="control in used" :key="`mode ${control.id}`" class="assumed-defence__field assumed-defence__field--wide"><span class="caption text--secondary">Mode of {{ control.name }}</span><v-select :value="control.mode" :items="modeItems" placeholder="As in the save" :aria-label="`Point defence mode assumed for ${control.name}`" dense outlined hide-details :data-assume-mode="control.id" @change="setMode(control.id, $event)" /></label>
    </div>
    <v-btn v-if="any" small text data-assume-clear @click="$emit('assume', nothing)">Clear the assumption</v-btn>
  </div>
</template>

<script>
import countFormat from '../../mixins/count-format'
import { ADDED_LIMIT, MODE_ITEMS, NOTHING_ASSUMED, assumesAnything, controlItems, mixedControls } from '../../utilities/defence-view'
import { ADDED_CONTROLS } from '../../utilities/pd-capacity'

const SAVED = 'saved'
const ADDED_FIELDS = Object.freeze([Object.freeze({ kind: 'normal', label: 'Added fire controls' }), Object.freeze({ kind: 'single', label: 'Added, single-weapon' })])

// What is assumed of one ship (`assumed`, of utilities/defence-view.js): how many fire controls are added, the control each weapon design goes on, and the mode of the controls used. It holds nothing: a change comes as `assume` with the whole assumption.
export default {
  name: 'AssumedDefence',
  mixins: [countFormat],
  props: {
    ship: { type: Object, required: true },
    assumed: { type: Object, required: true },
    // What it gives (`assumedDefence`), null while nothing is assumed.
    outcome: { type: Object, default: null },
  },
  data() {
    return { addedFields: ADDED_FIELDS, limit: ADDED_LIMIT, modeItems: MODE_ITEMS, nothing: NOTHING_ASSUMED, saved: SAVED }
  },
  computed: {
    any() {
      return assumesAnything(this.assumed)
    },

    controlItems() {
      return [{ value: SAVED, text: 'As in the save' }, ...controlItems(this.ship, this.assumed.added)]
    },

    used() {
      return this.outcome ? this.outcome.used : []
    },

    mixed() {
      return mixedControls(this.ship)
    },
  },
  methods: {
    // `assumed` with other choices. The mode of a control no weapon goes on any more is forgotten.
    withChoices(choices, added = this.assumed.added) {
      const chosen = new Set(Object.values(choices).map(String))

      return { added, choices, modes: Object.fromEntries(Object.entries(this.assumed.modes).filter(([control]) => chosen.has(control))) }
    },

    // A field that holds no whole number adds none. Weapons on an added control go back to the save with the last of its kind.
    add(kind, typed) {
      const number = Number(typed)
      const added = { ...this.assumed.added, [kind]: Number.isInteger(number) && number > 0 ? Math.min(number, ADDED_LIMIT) : 0 }
      const gone = added[kind] ? null : ADDED_CONTROLS[kind]

      this.$emit('assume', this.withChoices(Object.fromEntries(Object.entries(this.assumed.choices).filter(([, control]) => control !== gone)), added))
    },

    choose(weaponId, controlId) {
      const choices = { ...this.assumed.choices, [weaponId]: controlId }

      if (controlId === SAVED) delete choices[weaponId]
      this.$emit('assume', this.withChoices(choices))
    },

    setMode(controlId, mode) {
      this.$emit('assume', { ...this.assumed, modes: { ...this.assumed.modes, [controlId]: mode } })
    },
  },
}
</script>

<style lang="scss" scoped>
.assumed-defence {
  .assumed-defence__fields {
    display: flex;
    flex-wrap: wrap;
    align-items: flex-end;
    gap: 8px 12px;
  }

  .assumed-defence__field {
    flex: 0 0 160px;
  }

  .assumed-defence__field--wide {
    flex: 1 1 340px;
    max-width: 460px;
  }
}
</style>
