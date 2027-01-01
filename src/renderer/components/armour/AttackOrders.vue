<template>
  <div class="attack-orders" data-attack-orders>
    <div class="attack-toolbar">
      <v-text-field :value="value.steps" label="Increments" inputmode="numeric" dense outlined hide-details data-order-steps @input="update('steps', $event)" />
      <v-text-field :value="value.seconds" label="Seconds per increment" inputmode="numeric" dense outlined hide-details data-order-seconds @input="update('seconds', $event)" />
      <v-text-field v-if="scenario.geometry.rangeOrigin === 'assumed'" :value="value.bearing" label="Fallback bearing (°)" inputmode="decimal" dense outlined hide-details data-order-bearing @input="update('bearing', $event)" />
      <span class="body-2">{{ horizon }} · Ready weapons can shorten an increment.</span>
    </div>
    <div class="attack-pair">
      <section v-for="(row, side) in rows" :key="side" :data-order-side="side" :aria-label="`${row.name} orders`" class="attack-side">
        <h4 class="subtitle-2">{{ row.name }}</h4>
        <div v-if="!scenario[side]" class="body-2 mt-2">Select a ship or class to set orders.</div>
        <div v-else-if="row.problem" class="body-2 warning--text mt-2">{{ row.problem }}</div>
        <template v-else>
          <template v-if="!row.fit?.ship">
            <v-checkbox :input-value="value[side].confirmed" label="Assume this fit for combat" dense hide-details class="mt-1" data-order-fit @change="set(side, 'confirmed', $event)" />
            <div class="caption">{{ row.fit ? 'All class components work and weapons start ready. Only entered stock is aboard.' : 'Only the listed components and mounts are fitted. Assumed mounts start intact with their own controls where needed.' }}</div>
          </template>
          <template v-if="side === 'attacker' && row.hasLaunchers">
            <v-checkbox :input-value="value.attacker.readyOrdnance" label="Launch ready ordnance" dense hide-details class="mt-2" data-order-ready @change="set(side, 'readyOrdnance', $event)" />
            <div class="caption">{{ value.attacker.readyOrdnance ? 'Ready launchers with missile controls launch without a target before normal fire, even under a hold order. A strike needs its own seeker and a detected ship.' : 'Leave off for normal fire orders. Switch on to launch without a target at the first movement step.' }}</div>
          </template>
          <div v-if="side === 'target' && comparing" class="body-2 mt-2">Defence trials use the saved and proposed assignments from Weapon Readiness. Choose another calculation to edit the target's orders here.</div>
          <div v-else-if="row.fit" class="order-installed">
            <div class="caption mt-2">Saved targets do not apply. Select a control to change its orders. Only weapons assigned to it can fire under those orders.</div>
            <div v-for="(automatic, index) in row.automatic" :key="`auto${index}`" class="body-2 mt-1">{{ automatic.name }} · {{ count(automatic.copies) }} · {{ automatic.kind === 'ciws' ? 'Automatic self-defence' : 'Unknown weapon' }}</div>
            <div v-if="row.slots.length" class="attack-fields">
              <v-autocomplete :value="row.slot.key" :items="row.slots" item-value="key" label="Installed weapon" dense outlined hide-details class="attack-wide" data-order-slot @change="selectSlot(side, $event)" />
              <v-checkbox v-if="row.slot.kind === 'decoy'" :input-value="row.slot.decoy" label="Launch decoys" dense hide-details class="mt-1" @change="patch(side, 'slots', row.slotIndex, { decoy: $event })" />
              <v-autocomplete v-else :value="row.slot.control || null" :items="row.slot.controls" label="Assigned control" :placeholder="row.slot.control === null ? 'Unknown' : 'Unassigned'" :error="row.slot.control === null" persistent-placeholder clearable dense outlined hide-details data-order-assignment @change="assign(side, row.slotIndex, $event)" />
              <v-autocomplete v-if="launcher(row.slot.kind)" :value="row.slot.missile || null" :items="row.missiles" label="Selected ordnance" :placeholder="row.slot.missile === null ? 'Unknown' : 'Unassigned'" :error="row.slot.missile === null" persistent-placeholder clearable dense outlined hide-details data-order-missile @change="patch(side, 'slots', row.slotIndex, { missile: $event || 0 })" />
              <div v-if="row.slot.control === null" class="attack-wide body-2">Saved control unavailable. <v-btn outlined small @click="assign(side, row.slotIndex, '')">Leave unassigned</v-btn></div>
              <div v-if="row.slot.missile === null" class="attack-wide body-2">Saved ordnance unknown. <v-btn outlined small @click="patch(side, 'slots', row.slotIndex, { missile: 0 })">Leave launcher empty</v-btn></div>
            </div>
            <div v-if="row.controls.length" class="attack-fields">
              <v-autocomplete :value="row.control.key" :items="row.controls" label="Fire control" dense outlined hide-details data-order-control @change="picks[side].control = $event" />
              <v-select :value="row.control.role" :items="row.control.items" label="Order" :placeholder="row.control.role == null ? 'Unknown' : ''" persistent-placeholder :error="row.control.role == null && row.assigned.length > 0" dense outlined hide-details data-order-role @change="role(side, 'controls', row.controlIndex, $event)" />
              <v-text-field v-for="field in row.control.fields" :key="field.key" :value="fieldValue(side, 'controls', row.controlIndex, field)" :label="field.label" inputmode="decimal" dense outlined hide-details @input="patch(side, 'controls', row.controlIndex, { [field.key]: $event })" />
              <div v-if="row.assigned.length" class="caption attack-wide">Assigned weapons: <span v-for="(weapon, index) in row.assigned" :key="weapon.key" class="d-inline-block mr-1">{{ weapon.text }}{{ index + 1 < row.assigned.length ? ',' : '' }}</span></div>
              <div v-else class="caption attack-wide">No working weapons assigned to this control.</div>
            </div>
            <div v-else class="caption mt-2">No working fire controls.</div>
            <details v-if="row.missiles.length && !row.fit.ship" data-order-stock>
              <summary>Assumed rounds aboard</summary>
              <div v-for="(missile, index) in row.missiles" :key="missile.value" class="order-line">
                <span class="body-2">{{ missile.text }}</span>
                <v-text-field :value="value[side].stock[index]?.amount" label="Rounds" inputmode="numeric" dense outlined hide-details @input="patch(side, 'stock', index, { amount: $event })" />
              </div>
            </details>
          </div>
          <template v-for="(mount, index) in row.mounts">
            <div v-if="mount" :key="`mount${index}`" :data-order-mount="index" class="order-manual">
              <div class="order-line">
                <span class="body-2">{{ index + 1 }}. {{ mount.label }}</span>
                <v-select v-if="mount.items.length" :value="mount.role" :items="mount.items" label="Order" dense outlined hide-details data-order-role @change="role(side, 'mounts', index, $event)" />
                <span v-else class="caption">Automatic self-defence</span>
              </div>
              <details>
                <summary>Mount {{ index + 1 }} assumptions</summary>
                <div v-if="scenario[side].mounts[index].kind === 'sto'" class="caption">A particle beam battery at the ship's starting position has an active hostile contact. Controlled ship defence must also be available for defensive fire.</div>
                <div v-else-if="launcher(scenario[side].mounts[index].kind)" class="caption">Each ready launcher fires one round. Each group has separate stock. Control range and resolution govern launch. Guidance needs contact during flight.</div>
                <div v-else-if="scenario[side].mounts[index].kind === 'ciws'" class="caption">CIWS uses the mount count, shots, tracking and ECCM. It fires at arrivals within 10,000 km without a separate control.</div>
                <v-checkbox v-if="mount.canSearch" :input-value="value[side].mounts[index]?.seeker" label="Active missile seeker" dense hide-details class="mt-2" data-order-seeker @change="seeker(side, index, $event)" />
                <div class="attack-fields">
                  <v-text-field v-for="field in mount.fields" :key="field.key" :value="fieldValue(side, 'mounts', index, field)" :label="field.label" :data-order-field="field.key" inputmode="decimal" dense outlined hide-details @input="patch(side, 'mounts', index, { [field.key]: $event })" />
                </div>
              </details>
            </div>
          </template>
          <details v-if="!row.fit" data-order-equipment>
            <summary>Internal equipment · {{ count(value[side].parts.length) }} {{ value[side].parts.length === 1 ? 'entry' : 'entries' }}</summary>
            <div class="caption">Ordinary and electronic chart points accumulate separately, in list order, before weapons and controls. If the entire electronic chart totals zero, even a component with no electronic points can take the hit.</div>
            <div v-for="(part, index) in value[side].parts" :key="`part${index}`" class="order-component">
              <div class="order-line">
                <v-select :value="part.type" :items="partTypes" :label="`Component ${index + 1}`" dense outlined hide-details data-order-part @change="replace(side, 'parts', index, { type: $event })" />
                <v-btn small text :aria-label="`Remove component ${index + 1}`" @click="remove(side, index)">Remove</v-btn>
              </div>
              <div class="attack-fields">
                <v-text-field v-for="field in partFields(part.type)" :key="field.key" :value="part[field.key] ?? field.initial" :label="field.label" :data-order-field="field.key" inputmode="decimal" dense outlined hide-details @input="patch(side, 'parts', index, { [field.key]: $event })" />
              </div>
            </div>
            <v-btn small outlined :disabled="value[side].parts.length >= 100" class="mt-2 mb-2" data-order-add @click="replace(side, 'parts', value[side].parts.length, { type: 31 })">Add component</v-btn>
          </details>
          <div v-if="!row.fit && !value[side].parts.length && !scenario[side].mounts.some(mount => mount.kind && mount.kind !== 'sto')" class="caption">No internal chart. An inward hit will stop the calculation.</div>
          <details class="mt-1" data-order-conditions>
            <summary>Movement, sensors and repairs</summary>
            <div class="caption">An external active sensor stays at the starting position with resolution 1 and no ECCM. A fixed effective speed overrides engine losses for targeting.</div>
            <v-checkbox v-if="scenario[side].values.vx == null || scenario[side].values.vy == null" :input-value="value[side].stationary" label="Assume zero for missing velocities" dense hide-details class="mt-2" @change="set(side, 'stationary', $event)" />
            <div class="attack-fields">
              <v-text-field :value="value[side].sensor" label="External sensor range (km)" inputmode="decimal" dense outlined hide-details data-order-sensor @input="set(side, 'sensor', $event)" />
              <v-text-field :value="value[side].speed" label="Fixed effective speed (km/s)" placeholder="From equipment" persistent-placeholder inputmode="decimal" dense outlined hide-details data-order-speed @input="set(side, 'speed', $event)" />
              <template v-if="!row.fit?.ship">
                <v-text-field v-for="field in conditions" :key="field.key" :value="value[side][field.key]" :label="field.label" inputmode="decimal" dense outlined hide-details @input="set(side, field.key, $event)" />
              </template>
            </div>
            <div v-if="!row.fit?.ship" class="caption">Undocked and operational, without delays, officers or a tow. No existing burns or repairs in progress.</div>
            <div class="attack-fields order-switches">
              <v-checkbox v-for="flag in row.flags" :key="flag.key" :input-value="value[side][flag.key]" :label="flag.label" :data-order-flag="flag.key" dense hide-details class="mt-1" @change="set(side, flag.key, $event)" />
            </div>
          </details>
          <div class="caption mt-1">{{ row.motion }} · {{ row.sensor }}<span v-if="value[side].speed !== ''"> · Fixed effective speed: {{ count(Number(value[side].speed)) }} km/s</span></div>
          <div v-if="side === 'support'" class="caption mt-1">Active sensor switch: {{ row.active }} · {{ row.position }}</div>
        </template>
      </section>
    </div>
  </div>
</template>

<script>
import countFormat from '../../mixins/count-format'
import { attackOrderRows, ORDER_PARTS, partFields } from '../../utilities/attack-plan'
import { isLauncher } from '../../utilities/attack-scenario'

const flags = [{ key: 'transfer', label: 'External ordnance transfer' }, { key: 'repair', label: 'Automatic repairs' }, { key: 'shields', label: 'Shields active' }, { key: 'active', label: 'Active sensors on' }, { key: 'maintenance', label: 'Maintenance failures' }]
const conditions = [{ key: 'grade', label: 'Grade points' }, { key: 'morale', label: 'Morale multiplier' }, { key: 'fuel', label: 'Fuel (L)' }, { key: 'decoyThreshold', label: 'Decoy threshold' }]
const selection = () => ({ slot: null, control: null })
const indexOf = (items, key) => Math.max(0, items.findIndex((row) => row.key === key))

export default {
  name: 'AttackOrders',
  mixins: [countFormat],
  props: {
    scenario: { type: Object, required: true },
    value: { type: Object, required: true },
    comparing: { type: Boolean, default: false },
  },
  data() {
    return { picks: { attacker: selection(), target: selection(), support: selection() }, partTypes: ORDER_PARTS, conditions }
  },
  computed: {
    horizon() {
      const seconds = this.value.steps * this.value.seconds

      return seconds > 0 && seconds <= 3600 ? `Up to ${this.count(seconds)} s` : 'One hour maximum'
    },
    rows() {
      const result = {}
      for (const side of this.scenario.support ? ['attacker', 'target', 'support'] : ['attacker', 'target']) {
        const actor = this.scenario[side]
        const orders = this.value[side]
        const row = attackOrderRows(actor, side, orders)
        row.hasLaunchers = actor.mounts.some(({ kind }) => isLauncher(kind) && kind !== 'decoy') || row.slots?.some(({ kind }) => isLauncher(kind) && kind !== 'decoy')
        row.flags = flags.slice(0, row.fit?.ship ? 1 : row.fit ? 4 : 5)
        row.motion = actor?.values.vx != null && actor.values.vy != null ? 'Entered velocity' : orders.stationary ? 'Missing velocity components assumed zero' : 'Velocity incomplete'
        row.sensor = Number(orders.sensor) ? `External sensor: ${this.count(Number(orders.sensor))} km` : 'No external sensors'
        if (side === 'support') {
          const active = row.fit?.ship ? row.fit.ship.ActiveSensorsOn : Number(orders.active)
          row.active = active === 1 ? 'On' : active === 0 ? 'Off' : 'Unknown'
          const { x, y } = actor.values
          row.position = x != null && y != null ? `Starting position: (${this.count(x, 2)}, ${this.count(y, 2)}) km` : 'Both starting coordinates are required.'
        }
        if (row.fit && !row.problem) {
          const pick = this.picks[side]
          row.slotIndex = indexOf(row.slots, pick.slot)
          row.slot = row.slots[row.slotIndex]
          row.controlIndex = indexOf(row.controls, pick.control || row.slot?.control)
          row.control = row.controls[row.controlIndex]
          row.assigned = row.slots.filter((slot) => slot.control === row.control?.key)
        }
        result[side] = row
      }

      return result
    },
  },
  methods: {
    partFields,
    launcher: isLauncher,
    update(key, value) { this.$emit('input', { ...this.value, [key]: value }) },
    set(side, key, value) { this.update(side, { ...this.value[side], [key]: value }) },
    fieldValue(side, list, index, field) { return this.value[side][list][index]?.[field.key] ?? field.initial },
    replace(side, list, index, record) {
      const rows = this.value[side][list].slice()
      while (rows.length < index) rows.push({})
      rows[index] = record
      this.set(side, list, rows)
    },
    patch(side, list, index, change) { this.replace(side, list, index, { ...this.value[side][list][index], ...change }) },
    selectSlot(side, key) {
      this.picks[side] = { slot: key, control: null }
    },
    assign(side, index, control) {
      this.picks[side].control = control
      this.patch(side, 'slots', index, { control: control || '' })
    },
    seeker(side, index, seeker) {
      const row = { ...this.value[side].mounts[index], seeker }
      if (!seeker) {
        for (const key of ['sensorRange', 'strength', 'seekerResolution', 'lurker']) delete row[key]
      }
      this.replace(side, 'mounts', index, row)
    },
    role(side, list, index, role) {
      const row = { ...this.value[side][list][index], role }
      if (role < 5) delete row.minimumAMM
      if (role <= 0 || role >= 5) {
        delete row.precedence
        delete row.concentration
      }
      this.replace(side, list, index, row)
    },
    remove(side, index) {
      const rows = this.value[side].parts.slice()
      rows.splice(index, 1)
      this.set(side, 'parts', rows)
    },
  },
}
</script>

<style lang="scss">
.attack-orders {
  font-variant-numeric: tabular-nums;
  .order-line { display: flex; flex-wrap: wrap; align-items: center; gap: 4px 12px; margin-top: 12px; }
  .order-line > .v-input { flex: 1 1 205px; }
  .order-line > span { flex: 1 1 150px; }
  .attack-fields.order-switches { margin-top: 4px; row-gap: 4px; }
  .order-component { border-top: 1px solid var(--ae-border); margin: 12px 0; }
  .v-input__slot { box-sizing: border-box; max-width: 100%; min-width: 0; }
  summary:focus-visible { outline: 2px solid currentColor; outline-offset: 2px; }
}
</style>
