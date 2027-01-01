<template>
  <div class="assumed-defence" data-assumed-inputs>
    <div class="assumed-defence__fields mb-2">
      <label v-for="field in addedFields" :key="field.kind" class="assumed-defence__field"><span class="caption text--secondary">{{ field.label }}</span><v-text-field :value="assumed.added[field.kind]" type="number" min="0" :max="limit" step="1" dense outlined hide-details :data-assume-added="field.kind" @input="add(field.kind, $event)" /></label>
      <v-btn v-if="any" small text data-assume-clear @click="$emit('assume', nothing)">Clear the assumption</v-btn>
    </div>
    <div class="caption text--secondary">These changes are temporary. Only accepted changes carry over to a defence test. A group change replaces individual choices. All weapons on a control share its mode, including those left on it as saved.</div>
    <div v-for="control in mixed" :key="`mixed ${control.id}`" class="caption" :data-mixed="control.id">{{ control.name }} has different modes in the save. Group changes use #1.</div>
    <div v-for="group in groups" :key="group.id" class="mt-3">
      <div class="assumed-defence__grid mb-2">
        <span class="font-weight-medium">{{ count(group.working) }} × {{ group.name }}</span>
        <v-autocomplete v-if="group.working > 1" :ref="`group${group.id}`" :items="controlItems" label="All copies" :placeholder="group.summary" persistent-placeholder :aria-label="`Fire control for all copies of ${group.name}`" dense outlined hide-details :class="{ 'assumed-defence__chosen': group.shared }" :data-assume-weapon="group.id" @change="choose(group.id, $event)" />
        <v-select v-if="group.multiple" :value="group.mode" :items="modeItems" :label="group.mode === null ? 'Mixed or missing modes · set all' : 'Mode for all controls in use'" :aria-label="`Mode for all controls serving ${group.name}`" dense outlined hide-details :data-assume-modes="group.id" @change="setModes(group.copies, $event)" />
      </div>
      <div v-for="copy in group.copies" :key="copy.key" class="assumed-defence__grid assumed-defence__row" :data-copy="copy.key">
        <div><strong>#{{ copy.number }}</strong> · {{ copy.charging ? 'Recharging' : 'Charged' }}<div class="caption text--secondary">Saved: {{ copy.saved }}</div></div>
        <v-autocomplete :ref="`copy${copy.key}`" :items="copyItems" label="Fire control" :placeholder="copy.control ? `${copy.control.name} #${copy.control.number}` : 'Choose a fire control'" persistent-placeholder :aria-label="`Fire control for ${group.name} #${copy.number}`" dense outlined hide-details :class="{ 'assumed-defence__chosen': copy.control }" :data-assume-copy="copy.key" @change="choose(group.id, $event, copy.number)" />
        <v-select v-if="copy.control" :value="copy.control.mode" :items="modeItems" :label="modeLabel(copy.control)" :placeholder="copy.control.mode === null ? 'No saved mode' : ''" :aria-label="`Point defence mode of ${copy.control.name} #${copy.control.number} for ${group.name} #${copy.number}`" dense outlined hide-details :data-assume-mode="copy.control.key" @change="setModes([copy], $event)" />
        <span v-else class="text--secondary">{{ copy.state === 'unassigned' ? 'Unassigned' : 'Control not known or incompatible' }}</span>
        <div v-if="copy.refusal" role="alert" class="assumed-defence__message"><v-icon small color="warning" aria-hidden="true">mdi-alert-outline</v-icon> Assignment refused: {{ copy.refusal }}.</div>
      </div>
    </div>
  </div>
</template>

<script>
import countFormat from '../../mixins/count-format'
import { ADDED_LIMIT, MODE_ITEMS, MODE_NAMES, NOTHING_ASSUMED, assumesAnything, controlItems, editAssignments, mixedControls } from '../../utilities/defence-view'
import { ADDED_CONTROLS } from '../../utilities/pd-capacity'

const SAVED = 'saved'
const CLEAR = 'clear'
const BASE = [{ value: SAVED, text: 'As in the save' }, { value: CLEAR, text: 'Unassigned' }]
const ADDED_FIELDS = Object.freeze([{ kind: 'normal', label: 'Added fire controls' }, { kind: 'single', label: 'Added, single-weapon' }])

export default {
  name: 'AssumedDefence',
  mixins: [countFormat],
  props: {
    ship: { type: Object, required: true },
    assumed: { type: Object, required: true },
    outcome: { type: Object, default: null },
  },
  data() {
    return { addedFields: ADDED_FIELDS, limit: ADDED_LIMIT, modeItems: MODE_ITEMS, nothing: NOTHING_ASSUMED }
  },
  computed: {
    any() {
      return assumesAnything(this.assumed)
    },
    controlItems() {
      return [...BASE, ...controlItems(this.ship, this.assumed.added)]
    },
    controls() {
      return new Map((this.outcome || this.ship.stored).controls.map((control) => [control.key, control]))
    },
    copyItems() {
      return [...BASE, ...Array.from(this.controls.values(), ({ key, name, number, single }) => ({ value: key, text: `${name} #${number}${single ? ' (single)' : ''}` }))]
    },
    mixed() {
      return mixedControls(this.ship)
    },
    groups() {
      const saved = new Map(this.ship.slots.map((slot) => [`${slot.weaponId}:${slot.number}`, slot]))
      const groups = new Map(this.ship.weapons.map((weapon) => [weapon.id, { ...weapon, copies: [] }]))
      const slots = this.outcome ? this.outcome.effective : this.ship.slots

      slots.forEach(({ weaponId, number, slot: state, control }) => {
        const key = `${weaponId}:${number}`
        const original = saved.get(key)
        const prior = original.control
        const savedText = original.slot === 'assigned' ? `${prior.design.Name} #${prior.number} · ${MODE_NAMES[prior.row.PointDefenceMode] || 'No defensive mode'}` : original.slot === 'unassigned' ? 'Unassigned' : original.slot === 'incompatible' ? 'Incompatible' : 'Not known'
        const active = state === 'assigned' ? this.controls.get(`${control.id}:${control.number}`) : null
        const refusal = this.outcome?.refused.find((row) => row.weaponId === weaponId && row.numbers.includes(number))

        groups.get(weaponId).copies.push({ weaponId, number, key, saved: savedText, state, control: active, charging: this.ship.recharging.has(key), refusal: refusal?.text })
      })

      return Array.from(groups.values(), (group) => {
        const values = new Set(group.copies.map(({ control, state }) => control ? control.key : state))
        const assigned = group.copies.filter(({ control }) => control)
        const modes = new Set(assigned.map(({ control }) => control.mode))
        const shared = values.size === 1 && group.copies[0].control
        const summary = values.size > 1 ? 'Mixed assignments' : shared ? `${shared.name} #${shared.number}` : group.copies[0].state === 'unassigned' ? 'Unassigned' : 'Choose a fire control'

        return { ...group, summary, shared, multiple: assigned.length > 1, mode: modes.size === 1 ? [...modes][0] : null }
      })
    },
  },
  methods: {
    modeLabel({ weapons, mode }) {
      const label = weapons.value > 1 ? `Shared mode · ${weapons.atLeast ? 'at least ' : ''}${this.count(weapons.value)} weapons` : 'Point defence mode'

      return mode === null ? `${label} · not set` : label
    },
    add(kind, typed) {
      const number = Number(typed)
      const added = { ...this.assumed.added, [kind]: Number.isInteger(number) && number > 0 ? Math.min(number, ADDED_LIMIT) : 0 }
      const id = ADDED_CONTROLS[kind]
      const choices = { ...this.assumed.choices }
      const modes = Object.fromEntries(Object.entries(this.assumed.modes).filter(([key]) => !key.startsWith(`${id}:`) || Number(key.split(':')[1]) <= added[kind]))
      const refused = []

      if (added[kind] < this.assumed.added[kind]) {
        const occupied = new Set(this.outcome.controls.filter(({ single, weapons }) => single && weapons.value).map(({ key }) => key))

        this.ship.slots.forEach(({ weaponId, number, control }) => {
          const key = `${weaponId}:${number}`
          const target = choices[key]

          if (target?.controlId !== id || target.controlNumber <= added[kind]) return
          if (control && occupied.has(`${control.id}:${control.number}`)) {
            choices[key] = { controlId: null, controlNumber: null }
            refused.push({ weaponId, number, reason: 'restore-occupied' })
          } else delete choices[key]
        })
      }
      this.$emit('assume', { added, choices, modes, refused })
    },
    choose(weaponId, value, number) {
      const control = this.controls.get(value)
      const target = value === SAVED ? SAVED : value === CLEAR ? { controlId: null, controlNumber: null } : control ? { controlId: control.id, controlNumber: control.number } : { controlId: value }

      this.$refs[number === undefined ? `group${weaponId}` : `copy${weaponId}:${number}`][0].resetPick()
      this.$emit('assume', editAssignments(this.ship, this.assumed, this.outcome, { weaponId, number, target }))
    },
    setModes(copies, mode) {
      const modes = { ...this.assumed.modes }

      copies.forEach(({ control }) => {
        if (control) modes[control.key] = mode
      })
      this.$emit('assume', { added: this.assumed.added, choices: this.assumed.choices, modes })
    },
  },
}
</script>

<style lang="scss" scoped>
.assumed-defence {
  .assumed-defence__fields {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 8px 12px;
  }

  .assumed-defence__field {
    flex: 0 0 160px;
  }

  ::v-deep input::placeholder {
    color: var(--ae-muted);
    opacity: 1;
  }

  .assumed-defence__chosen ::v-deep input::placeholder {
    color: var(--ae-ink);
  }

  .assumed-defence__grid {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(min(100%, max(26%, 260px)), 1fr));
    align-items: center;
    gap: 8px 12px;
  }

  .assumed-defence__row {
    padding: 8px 0;
    border-top: 1px solid var(--ae-border);
  }

  .assumed-defence__message {
    grid-column: 1 / -1;
  }
}
</style>
