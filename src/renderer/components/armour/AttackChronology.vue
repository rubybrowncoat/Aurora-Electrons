<template>
  <div class="attack-chronology" data-attack-chronology>
    <div class="armour-line">
      <h4>Attack sequence</h4>
      <span>{{ number(replay.now - book.start) }} s elapsed</span>
      <span>Events: {{ count(replay.events.length) }}</span>
      <span>Rolls: {{ count(replay.draws.length) }}</span>
    </div>
    <div v-if="stop" class="warning--text my-2" data-attack-stop>Stopped at {{ stop }}<div>Counts cover only the events recorded. Remaining outcomes are unknown.</div></div>
    <div v-if="book.sequence.length" class="armour-line my-2" data-attack-hit-counts>
      <span>Successful direct rolls against ships: {{ count(book.totals.direct) }}</span>
      <span>Warheads landed: {{ count(book.totals.warheads) }}</span>
      <span>Weapon hits resolved: {{ count(book.totals.resolved) }}</span>
      <span v-if="book.totals.burns">Acid records resolved: {{ count(book.totals.burns) }}</span>
    </div>
    <div v-if="book.totals.direct + book.totals.warheads > book.totals.resolved" class="caption mb-2">Some hits did not finish resolving. A hit left over when a ship is destroyed is not a miss.</div>
    <div v-if="hasOrdnance" class="mt-3" data-attack-spending>
      <h4>Missile defence and expenditure</h4>
      <div class="armour-ledger spending" tabindex="0" role="region" aria-label="Missile defence and expenditure">
        <table>
          <thead><tr><th>Ship</th><th>PD shots assigned</th><th>PD power spent</th><th>CIWS mounts used</th><th>Rounds spent</th><th>AMMs launched</th><th>Decoys launched</th><th>Missiles destroyed</th></tr></thead>
          <tbody>
            <tr v-for="ship in actors" :key="ship.id">
              <td>{{ ship.label }}</td>
              <template v-if="ship.state">
                <td>{{ count(ship.spending.assigned) }}</td><td>{{ number(ship.spending.power) }}</td><td>{{ count(ship.spending.ciws) }}</td><td>{{ count(ship.spending.rounds) }}</td><td>{{ count(ship.spending.interceptors) }}</td><td>{{ count(ship.spending.decoys) }}</td><td>{{ count(ship.spending.kills) }}</td>
              </template>
              <td v-else colspan="7">Unknown</td>
            </tr>
          </tbody>
        </table>
      </div>
      <div class="caption text--secondary">Rounds spent include offensive launches, interceptors and ship decoys. A round can be spent even if launch fails. Surface batteries appear separately in the sequence.</div>
    </div>
    <details data-attack-origins>
      <summary>Inputs and assumptions</summary>
      <div class="armour-line my-2">
        <span>Starting range: {{ number(plan.scenario.geometry.rangeKm) }} km ({{ rangeSource }})</span>
        <span>Game time: {{ number(book.start) }} s</span>
      </div>
      <div class="armour-ledger" tabindex="0" role="region" aria-label="Starting values and sources">
        <table>
          <thead><tr><th>Starting value</th><th v-for="ship in actors" :key="ship.id">{{ ship.label }} · {{ source(ship.side) }}</th></tr></thead>
          <tbody>
            <tr v-for="field in fields" :key="field.key">
              <td>{{ field.label }}</td>
              <td v-for="ship in actors" :key="ship.id">{{ input(ship.side, field.key) }}</td>
            </tr>
          </tbody>
        </table>
      </div>
      <div v-if="armament.length" class="mt-3" data-attack-armament>
        <h4>Assumed mounts and payloads</h4>
        <div class="armour-ledger armament" tabindex="0" role="region" aria-label="Assumed mounts and payloads">
          <table>
            <thead><tr><th>Ship and mount</th><th>Weapon and payload</th><th>Starting figures</th></tr></thead>
            <tbody>
              <tr v-for="(row, index) in armament" :key="index">
                <td>{{ row.ship }} · {{ row.number }}</td>
                <td>{{ row.weapon }}<div v-if="row.payload">{{ row.payload }}</div></td>
                <td><span v-for="field in row.fields" :key="field.label">{{ field.label }}: {{ number(field.value) }}</span></td>
              </tr>
            </tbody>
          </table>
        </div>
      </div>
      <template v-for="ship in actors">
        <details v-if="ship.side.basis?.fit" :key="ship.id">
          <summary>{{ ship.label }} · Saved fit</summary>
          <attack-equipment :fit="ship.side.basis.fit" />
        </details>
      </template>
      <div v-if="plan.assumptions.length" class="mt-3">
        <h4>Assumptions</h4>
        <ul><li v-for="(line, index) in assumptions" :key="index">{{ line }}</li></ul>
        <v-pagination v-if="assumptionPages > 1" v-model="assumptionPage" :length="assumptionPages" :total-visible="5" />
      </div>
    </details>
    <template v-if="book.sequence.length">
      <div v-if="pages > 1" class="armour-line my-3">
        <v-text-field :value="page" label="Event page" type="number" min="1" :max="pages" dense outlined hide-details @change="move($event)" />
        <span>of {{ count(pages) }}</span>
        <v-btn icon small aria-label="Previous event page" :disabled="page === 1" @click="move(page - 1)"><v-icon small>mdi-chevron-left</v-icon></v-btn>
        <v-btn icon small aria-label="Next event page" :disabled="page === pages" @click="move(page + 1)"><v-icon small>mdi-chevron-right</v-icon></v-btn>
        <span aria-live="polite">Rows {{ count(rows[0].i + 1) }} to {{ count(rows[rows.length - 1].i + 1) }} of {{ count(book.sequence.length) }}</span>
      </div>
      <div ref="events" class="armour-ledger sequence" tabindex="0" role="region" aria-label="Attack sequence" data-attack-events>
        <table>
          <thead><tr><th>Time (s)</th><th>Actor and weapon</th><th>Event or roll</th><th>Test or effect</th></tr></thead>
          <tbody>
            <tr v-for="row in rows" :key="row.i" :data-event="row.type" :data-roll="row.tag" :class="{ selected: row.hit === selected }">
              <td>{{ number(row.elapsed) }}</td>
              <td>{{ row.actor }}</td>
              <td>
                <v-btn v-if="row.hit" small text :aria-pressed="String(row.hit === selected)" :data-attack-inspect="row.hit" @click="inspect(row.hit)">Hit {{ count(row.hit) }}</v-btn>
                {{ row.action }}
              </td>
              <td>{{ row.result }}</td>
            </tr>
          </tbody>
        </table>
      </div>
    </template>
    <div v-else class="caption">The run stopped before the first event.</div>
    <div v-if="impact" class="inspection" data-attack-impact>
      <div class="armour-line">
        <template v-if="book.hits.length > 1">
          <v-text-field :value="selected" label="Inspect hit" type="number" min="1" :max="book.hits.length" dense outlined hide-details @change="inspect($event)" />
          <span>of {{ count(book.hits.length) }}</span>
          <v-btn icon small aria-label="Previous hit" :disabled="selected === 1" @click="inspect(selected - 1)"><v-icon small>mdi-chevron-left</v-icon></v-btn>
          <v-btn icon small aria-label="Next hit" :disabled="selected === book.hits.length" @click="inspect(selected + 1)"><v-icon small>mdi-chevron-right</v-icon></v-btn>
        </template>
        <h4 aria-live="polite">Hit {{ count(selected) }} at {{ number(impact.hit.time - book.start) }} s · {{ impactLabel }}</h4>
        <v-btn small text @click="inspect(selected, true)">Show in sequence</v-btn>
      </div>
      <div v-if="impact.hit.partial" class="warning--text my-2">The run stopped during this hit. Only recorded changes are shown.</div>
      <div class="armour-line mt-2">
        <span>Shields left: {{ number(impact.hit.shields) }}</span>
        <template v-if="hit">
          <span>Damage: {{ number(hit.damage) }}</span>
          <template v-if="hit.throughBreach == null">
            <span>Shields spent: {{ number(hit.shieldSpent) }}</span>
            <span>Overflow: {{ number(hit.overflow) }}</span>
            <span>Whole points: {{ number(hit.armourPoints) }}</span>
          </template>
          <span>Absorbed: {{ number(hit.absorbed) }}</span>
          <span>New breaches: {{ number(hit.newBreaches) }}</span>
        </template>
      </div>
      <armour-grid v-if="impact.initial" :initial="impact.initial" :rows="impact.rows" :selected="0" />
      <div v-else class="caption my-2">{{ impact.none ? 'No armour fitted.' : 'The starting armour grid is unknown.' }}</div>
      <div v-if="hit" class="armour-line">
        <template v-if="hit.throughBreach != null">
          <span>Through a breach: {{ number(hit.throughBreach) }}</span>
          <span>Already inside: {{ number(hit.alreadyInside) }}</span>
        </template>
        <template v-else>
          <span>Penetration: {{ number(hit.penetration) }}</span>
          <span>{{ hit.electronic ? 'Electronic bypass' : 'Bypass' }}: {{ number(hit.bypass) }}</span>
        </template>
        <span>Intensity bonus: {{ number(hit.intensityBonus) }}</span>
        <strong>{{ hit.electronic ? 'Electronic points inward' : 'Inward' }}: {{ number(hit.inward) }}</strong>
        <strong v-if="hit.destroyed" class="warning--text">Ship destroyed</strong>
      </div>
    </div>
    <div v-else-if="book.sequence.length" class="caption mt-2">No hull impact recorded.</div>
    <div class="inspection" data-attack-equipment>
      <div class="armour-line">
        <h4>Equipment at last event</h4>
        <v-autocomplete :value="current.id" :items="choices" item-value="id" item-text="text" label="Ship" class="armour-weapon" dense outlined hide-details @change="selectShip" />
      </div>
      <div v-if="!current.state" class="caption mt-2">The run stopped before this ship was ready. Equipment condition is unknown.</div>
      <div v-else-if="current.state.ship.Destroyed" class="warning--text mt-2">Ship destroyed. No equipment remains available.</div>
      <template v-else>
        <div class="armour-line my-2">
          <span>Shields: {{ number(current.state.ship.CurrentShieldStrength) }}</span>
          <span>Crew: {{ number(current.state.ship.CurrentCrew) }}</span>
          <span>MSP: {{ number(current.state.ship.CurrentMaintSupplies) }}</span>
          <span>Fuel: {{ number(current.state.ship.Fuel) }} L</span>
          <span>Pending burns: {{ count(current.state.acid.length) }}</span>
        </div>
        <div v-if="equipment.total" :key="`${current.id}-${equipmentPage}`" class="armour-ledger equipment" tabindex="0" role="region" aria-label="Equipment at last event">
          <table>
            <thead><tr><th>Component or stores</th><th>Fitted</th><th>At {{ number(replay.now - book.start) }} s</th></tr></thead>
            <tbody><tr v-for="(item, index) in equipment.rows" :key="index"><td>{{ item.name }}</td><td>{{ item.fitted === undefined ? '' : number(item.fitted) }}</td><td>{{ number(item.value) }} {{ item.unit }}</td></tr></tbody>
          </table>
        </div>
        <div v-else class="caption">No equipment or stores in this fit.</div>
        <v-pagination v-if="equipmentPages > 1" v-model="equipmentPage" :length="equipmentPages" :total-visible="5" />
      </template>
    </div>
  </div>
</template>

<script>
import countFormat from '../../mixins/count-format'
import { assumedArmament, attackChronology, attackEquipment, attackImpact } from '../../utilities/attack-chronology'
import { attackRows, attackSource, attackStopText } from '../../utilities/attack-chronology-text'
import { SHIP_FIELDS, MOTION_FIELDS } from '../../utilities/attack-scenario'
import { ATTACK_SOURCES } from '../../utilities/attack-sources'
import { separatedNumber } from '../../utilities/math'
import ArmourGrid from './ArmourGrid.vue'
import AttackEquipment from './AttackEquipment.vue'

const size = 16
const bound = (value, max) => Math.min(max, Math.max(1, Math.trunc(Number(value)) || 1))
const origins = { unknown: 'Unknown', saved: 'Saved', assumed: 'Assumed', observed: 'Observed', positions: 'From positions' }
const fields = [...SHIP_FIELDS.slice(0, 3), { key: 'armour', label: 'Armour' }, ...SHIP_FIELDS.slice(3, -1), { key: 'damage', label: 'Damaged columns' }, ...MOTION_FIELDS]

export default {
  name: 'AttackChronology',
  components: { ArmourGrid, AttackEquipment },
  mixins: [countFormat],
  props: {
    plan: { type: Object, required: true },
    replay: { type: Object, required: true },
  },
  data() {
    return { fields, page: 1, assumptionPage: 1, equipmentPage: 1, selected: 1, shipId: null }
  },
  computed: {
    book() { return attackChronology(this.plan, this.replay) },
    actors() { return Array.from(this.book.actors.values()) },
    armament() { return assumedArmament(this.actors) },
    hasOrdnance() { return this.plan.scenario.support || this.book.salvos.size || this.actors.some((ship) => ship.spending.rounds) },
    choices() { return this.actors.map(({ id, label }) => ({ id, text: label })) },
    rangeSource() { return origins[this.plan.scenario.geometry.rangeOrigin] },
    assumptions() { return this.plan.assumptions.slice((this.assumptionPage - 1) * size, this.assumptionPage * size) },
    assumptionPages() { return Math.ceil(this.plan.assumptions.length / size) },
    pages() { return Math.ceil(this.book.sequence.length / size) },
    rows() { return attackRows(this.book, (this.page - 1) * size, size, this.number) },
    stop() { return this.replay.stopped && attackStopText(this.book, this.replay.stopped, this.number) },
    impact() { return attackImpact(this.book, this.selected - 1) },
    hit() { return this.impact?.hit.event },
    impactLabel() {
      const ship = this.book.actors.get(this.impact.hit.actor)

      return this.hit ? `${attackSource(this.book, this.hit)} → ${ship.label}` : ship.label
    },
    current() { return this.book.actors.get(this.shipId) || this.actors[1] || this.actors[0] },
    equipment() { return attackEquipment(this.current, (this.equipmentPage - 1) * size, size) },
    equipmentPages() { return Math.ceil(this.equipment.total / size) },
  },
  methods: {
    number(value) { return Number.isFinite(value) ? separatedNumber(value, this.separator) : 'Unknown' },
    source(side) {
      const source = ATTACK_SOURCES.find((item) => item.value === side.source).text
      const { track, observed } = side.basis || {}
      if (track) return `${source}, last update ${this.number(track.updated)} s`
      if (observed) return `${source}: ${observed.name}, first detected ${this.number(observed.firstDetected)} s`

      return source
    },
    input(side, key) {
      if (key === 'armour') return side.armour ? `${side.armour === 'none' ? 'None' : 'Fitted'} · ${origins[side.armourOrigin]}` : 'Unknown'
      if (side.armour === 'none' && ['width', 'thickness', 'damage'].includes(key)) return 'Not fitted'
      const value = side.values[key]
      if (value == null) return 'Unknown'
      const text = key === 'damage' ? this.count(value.length) : this.number(value)

      return `${text} · ${origins[side.origins[key]]}`
    },
    move(value) {
      this.page = bound(value, this.pages)
      this.$refs.events.scrollTop = 0
    },
    inspect(value, focus = false) {
      this.selected = bound(value, this.book.hits.length)
      this.page = Math.floor(this.impact.hit.last / size) + 1
      this.$nextTick(() => {
        const ledger = this.$refs.events
        const active = ledger?.querySelector('tr.selected')
        if (active) ledger.scrollTop = active.offsetTop - ledger.clientHeight / 2
        if (focus) ledger.focus()
      })
    },
    selectShip(id) {
      this.shipId = id
      this.equipmentPage = 1
    },
  },
}
</script>

<style lang="scss" scoped>
.attack-chronology {
  min-width: 0;
  font-size: calc(14px * var(--ae-font-scale));
  font-variant-numeric: tabular-nums;
  overflow-wrap: anywhere;
  h4 { font-size: inherit; font-weight: 500; }
  .inspection { margin-top: 16px; border-top: 1px solid var(--ae-border); padding-top: 12px; }
  details { margin: 8px 0; }
  li { margin: 4px 0; }
  .armour-ledger { position: relative; }
  .armour-ledger :is(td, th) { white-space: normal; text-align: left; vertical-align: top; }
  .armour-ledger :is(td, th):first-child { text-align: left; }
  .sequence { scrollbar-gutter: stable; scrollbar-color: var(--ae-primary) var(--ae-border); }
  .sequence :is(td, th):first-child { width: 76px; text-align: right; white-space: nowrap; }
  .sequence :is(td, th):nth-child(2) { width: 28%; min-width: 152px; }
  .sequence :is(td, th):nth-child(3) { width: 22%; min-width: 132px; }
  .sequence :is(td, th):last-child { min-width: 184px; }
  .armament :is(td, th):not(:last-child) { width: 18%; min-width: 128px; }
  .armament td:last-child { min-width: 220px; }
  .armament td span { display: inline-block; margin-right: 16px; }
  .equipment :is(td, th):not(:first-child) { width: 24%; text-align: right; }
  .spending :is(td, th):not(:first-child) { min-width: 88px; text-align: right; }
  .selected { background: color-mix(in srgb, var(--ae-primary) 10%, transparent); box-shadow: inset 3px 0 var(--ae-primary); }
  :is(summary, .armour-ledger, .v-btn):focus-visible { outline: 2px solid currentColor; outline-offset: 2px; }
}
</style>
