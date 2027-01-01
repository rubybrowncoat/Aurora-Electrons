<template>
  <div class="panel-body attack-setup" data-attack-setup>
    <div v-if="defender || transferError" class="attack-toolbar pt-2 mb-4" data-readiness-defender>
      <span v-if="transferError" role="alert" class="body-2">{{ transferError }}</span>
      <template v-else>
        <div class="body-2" role="status">
          <strong>{{ target?.basis?.name || (sides.target.error ? 'Defender unavailable' : 'Loading defender') }}</strong> · From Weapon Readiness
          <div v-if="target?.basis" class="caption">Choose a firing ship or try two missiles with two warheads each at {{ count(10000) }} km. The example replaces the attacker and assumes a 3 million km missile fire control and external sensor. The defender gets a {{ count(200000) }} km external sensor. Jamming can still prevent a launch or break guidance.</div>
        </div>
        <v-btn v-if="target?.basis" small outlined data-defence-salvo @click="useSalvo">Use example salvo</v-btn>
      </template>
      <v-spacer />
      <v-btn v-if="defender" text small :to="backToShip" data-defence-return>Weapon Readiness<v-icon right small>mdi-arrow-right</v-icon></v-btn>
    </div>
    <div v-guide-anchor="'armour-replay.attack.examples'" class="attack-toolbar attack-examples mb-4">
      <v-select v-model="exampleId" :items="examples" dense outlined hide-details label="Worked example" data-attack-example />
      <v-btn small outlined data-attack-example-load @click="loadExample">Load example</v-btn>
      <span class="caption text--secondary">Replaces all ships and orders.</span>
      <v-spacer />
      <v-btn small text data-attack-go @click="$refs.run.focusControls()">Replay controls<v-icon small right>mdi-arrow-down</v-icon></v-btn>
    </div>
    <div v-guide-anchor="'armour-replay.attack.range'" class="attack-toolbar">
      <v-text-field ref="range" v-model="range" label="Assumed range (km)" inputmode="decimal" dense outlined hide-details clearable :error="scenario.invalidRange" data-attack-range />
      <div aria-live="polite" class="body-2">
        <div><strong>Range:</strong> {{ figure(scenario.geometry.rangeKm, 'km') }}<span v-if="scenario.geometry.rangeOrigin !== 'unknown'"> · {{ scenario.geometry.rangeOrigin === 'positions' ? 'From positions' : 'Assumed' }}</span></div>
        <div><strong>Relative speed:</strong> {{ figure(scenario.geometry.relativeSpeed, 'km/s') }}</div>
        <div v-if="assumedMotion" class="caption">The replay uses zero for missing velocity components.</div>
      </div>
      <v-spacer />
      <v-btn v-if="!sides.support" ref="addSupport" small outlined data-attack-support @click="addSupport">Add supporting ship</v-btn>
      <v-btn v-else small text @click="focusSupport">Supporting ship<v-icon small right>mdi-arrow-down</v-icon></v-btn>
      <v-btn small outlined :disabled="!scenario.canExport" data-attack-export @click="download">Export inputs</v-btn>
    </div>
    <div v-if="scenario.invalidRange" role="alert" class="error--text body-2">Enter a non-negative range or clear the field to use the positions.</div>
    <div v-else-if="scenario.geometry.differentSystems" class="warning--text body-2">The two positions are in different systems. Only an assumed range applies.</div>
    <div v-else-if="overridesPositions" class="caption">The replay uses the assumed range and bearing instead of the offset between the two positions.</div>
    <div v-else-if="scenario.geometry.dx !== null && scenario.geometry.dy !== null" class="caption">Target offset: X {{ figure(scenario.geometry.dx, 'km') }}, Y {{ figure(scenario.geometry.dy, 'km') }}</div>
    <p class="caption text--secondary mt-2 mb-0"><span v-if="example">Worked example · {{ example.name }}. </span>Blank values are unknown. This setup is separate from hits entered by hand.</p>
    <div v-guide-anchor="'armour-replay.attack.sides'" class="attack-pair">
      <section v-for="(draft, side) in sides" :key="`${side}:${scope.scopeGeneration}`" :data-attack-side="side" :aria-label="names[side]" class="attack-side">
        <div class="d-flex flex-wrap align-center mb-3">
          <h3 class="subtitle-1 font-weight-medium" :tabindex="side === 'support' ? -1 : null">{{ names[side] }}</h3>
          <v-spacer />
          <v-btn v-if="draft.mounts.length || Object.keys(draft.edits).length" small text @click="clearEdits(side)">Clear assumptions</v-btn>
          <v-btn v-if="side === 'support'" small text data-attack-remove-support @click="removeSupport">Remove support</v-btn>
        </div>
        <div class="attack-source">
          <v-select :value="draft.source" :items="side === 'support' ? supportSources : sources" label="Source" dense outlined hide-details data-attack-source @change="select(side, $event)" />
          <v-autocomplete v-if="draft.source !== 'manual'" :key="draft.source" :value="draft.id" :items="draft.choices" item-value="id" :item-text="itemLabel" :label="pickLabel(draft.source)" :loading="draft.loading" :disabled="draft.loading && !draft.choices.length" dense outlined hide-details clearable data-attack-pick @change="select(side, draft.source, $event)" />
          <span v-else class="caption text--secondary">All entries are assumptions.</span>
        </div>
        <div v-if="side === 'support'" class="caption mt-2">Defends the target from its own position. CIWS and ship decoys protect only the ship carrying them.</div>
        <div v-if="draft.error" role="alert" class="body-2">{{ draft.error }} <v-btn small text @click="select(side, draft.source, draft.id)">Retry</v-btn></div>
        <div v-else-if="draft.loading" role="status" class="body-2">Reading the selected source.</div>
        <div v-else-if="!scenario[side]" class="caption">{{ draft.choices.length ? 'Select an entry to load its details.' : 'No entries for the selected race.' }}</div>
        <template v-else>
          <div v-if="draft.basis" class="attack-record">
            <div class="caption text--secondary">Imported {{ date(scope.GameTime) }}</div>
            <template v-if="draft.basis.track">
              <div class="body-2" data-attack-track>{{ draft.basis.track.channel }} · {{ draft.basis.track.held ? 'Held' : 'Last known position only' }} · Acquired {{ date(draft.basis.track.established) }} · Last update {{ date(draft.basis.track.updated) }}</div>
              <div class="caption">System {{ draft.basis.track.systemId }} · X {{ figure(draft.basis.track.x, 'km') }} · Y {{ figure(draft.basis.track.y, 'km') }} · Reported speed {{ figure(draft.basis.track.speed, 'km/s') }}</div>
            </template>
            <template v-if="draft.basis.observed">
              <div class="body-2" data-attack-observed>{{ draft.basis.observed.name }} · First detected {{ date(draft.basis.observed.firstDetected) }}</div>
              <div class="caption">Reported top speed: {{ figure(draft.basis.observed.maxSpeed, 'km/s') }} · Shield strength: {{ figure(draft.basis.observed.shieldStrength) }} · Armour strength: {{ figure(draft.basis.observed.armourStrength) }}</div>
              <div v-for="(weapon, index) in draft.basis.observed.weapons" :key="index" class="attack-sighting caption">
                <strong>Weapon {{ index + 1 }}</strong> · Count: {{ figure(weapon.count) }} · Range: {{ figure(weapon.rangeKm, 'km') }} · Interval: {{ figure(weapon.intervalSeconds, 's') }}
                <div>Last fired: {{ date(weapon.lastFired) }}</div>
              </div>
            </template>
            <div v-if="!draft.basis.fit" class="caption text--secondary">Observations do not establish the full loadout, armour grid, current shields or internal damage.</div>
            <attack-equipment v-else :fit="draft.basis.fit" />
          </div>
          <div v-if="side === 'target' && defender" class="caption mt-2">The defender keeps its saved hull, damage and equipment. Select the ship again here to edit the fit outside the comparison.</div>
          <div class="attack-fields attack-hull">
            <div v-for="field in shipFields.filter(item => !item.armour || scenario[side].armour !== 'none')" :key="field.key" :class="{ 'attack-losses': field.key === 'damage' }">
              <template v-if="field.key === 'armour'">
                <v-select :value="scenario[side].armour" :items="armourChoices" :readonly="side === 'target' && Boolean(defender)" label="Armour" placeholder="Unknown" persistent-placeholder dense outlined hide-details :clearable="side !== 'target' || !defender" data-attack-armour @change="setArmour(draft, $event)" />
                <div v-if="draft.source !== 'manual' && scenario[side].armour" class="caption text--secondary">{{ origins[scenario[side].armourOrigin] }}</div>
              </template>
              <template v-else>
                <v-text-field :value="shown(draft, scenario[side], field.key)" :label="field.label" :readonly="side === 'target' && Boolean(defender)" :inputmode="field.key === 'damage' ? 'text' : 'decimal'" :error="scenario[side].errors.includes(field.key)" :data-attack-field="field.key" dense outlined hide-details @input="$set(draft.edits, field.key, $event)" />
                <div v-if="draft.source !== 'manual' && (scenario[side].values[field.key] !== null || scenario[side].original[field.key] !== null)" class="caption text--secondary">{{ origin(draft, scenario[side], field.key) }}</div>
              </template>
            </div>
          </div>
          <div v-if="scenario[side].errors.includes('damage')" class="body-2 error--text" role="alert">Give each damaged column once, with a depth inside the grid. Enter 0 for intact armour.</div>
          <details class="attack-motion" :open="side === 'support'">
            <summary>Position and velocity</summary>
            <div v-if="draft.basis?.fit?.fleet" class="caption">{{ draft.basis.fit.fleet.FleetName }} · System {{ scenario[side].systemId }} · Fleet speed {{ figure(draft.basis.fit.fleet.Speed, 'km/s') }}</div>
            <div class="attack-fields">
              <div v-for="field in motionFields" :key="field.key">
                <v-text-field :value="shown(draft, scenario[side], field.key)" :label="field.label" :error="scenario[side].errors.includes(field.key)" :data-attack-field="field.key" dense outlined hide-details @input="$set(draft.edits, field.key, $event)" />
                <div class="caption text--secondary">{{ origin(draft, scenario[side], field.key) }}</div>
              </div>
            </div>
          </details>
          <div v-for="(mount, index) in draft.mounts" :key="mount.key" class="attack-mount">
            <div class="d-flex align-center mb-3"><strong class="body-2 font-weight-medium">Assumed mount {{ index + 1 }}</strong><v-spacer /><v-btn small text @click="removeMount(side, index)">Remove mount</v-btn></div>
            <div class="attack-fields">
              <v-autocomplete :value="mount.kind" :items="weaponTypes" label="Weapon" dense outlined hide-details class="attack-wide" data-attack-mount @change="setMount(side, index, $event)" />
              <v-select v-if="launcher(mount.kind)" :value="mount.payload" :items="payloadTypes" label="Payload" dense outlined hide-details clearable class="attack-wide" data-attack-payload @change="setPayload(side, index, $event)" />
              <template v-if="mount.kind">
                <v-text-field v-for="field in editableFields(mount)" :key="field.key" :value="mount.values[field.key]" :label="field.label" :error="scenario[side].mounts[index].errors.includes(field.key)" :data-mount-field="field.key" dense outlined hide-details inputmode="decimal" @input="$set(mount.values, field.key, $event)" />
              </template>
            </div>
            <div v-if="mount.kind" class="caption text--secondary">{{ mountRole(mount) }}</div>
          </div>
          <v-btn v-if="side !== 'target' || !defender" small outlined data-attack-add @click="addMount(draft)"><v-icon small left>mdi-plus</v-icon>Add assumed mount</v-btn>
          <p v-if="scenario[side].errors.length || scenario[side].mounts.some(mount => mount.errors.length)" class="body-2 error--text mt-2 mb-0" role="alert">Correct the marked values before exporting. Counts must be whole numbers.</p>
          <p v-else class="caption mt-2 mb-0" data-attack-gaps>{{ gaps(scenario[side]) }}</p>
        </template>
      </section>
    </div>
    <attack-run ref="run" :key="scope.scopeGeneration" :scenario="scenario" :example="example" :orders="orders" :defender="defender" @orders="orders = $event" @edit="editSetup" />
  </div>
</template>

<script>
import countFormat from '../../mixins/count-format'
import { ATTACK_MOUNTS } from '../../utilities/attack-mounts'
import { ATTACK_PAYLOADS } from '../../utilities/attack-payloads'
import { ATTACK_EXAMPLES, attackExample, newAttackOrders, resetAttackMount } from '../../utilities/attack-plan'
import { attackInputFile, attackParticipant, attackScenario, editableFields, isLauncher, MOTION_FIELDS, SHIP_FIELDS } from '../../utilities/attack-scenario'
import { ATTACK_SOURCES, newAttackSide, readAttackSide } from '../../utilities/attack-sources'
import { linkTo } from '../../utilities/deep-links'
import { sameDefenceScope } from '../../utilities/defence-replay'
import { gameTime } from '../../utilities/aurora'
import { downloadText } from '../../utilities/download'
import { separatedNumber } from '../../utilities/math'
import AttackEquipment from './AttackEquipment.vue'
import AttackRun from './AttackRun.vue'

const newSides = () => ({ attacker: newAttackSide(), target: newAttackSide() })
const damageText = (values) => values.length ? values.map(({ column, depth }) => `${column}:${depth}`).join(', ') : '0'
const text = (value) => Array.isArray(value) ? damageText(value) : value ?? ''

export default {
  name: 'AttackSetup',
  components: { AttackEquipment, AttackRun },
  mixins: [countFormat],
  data() {
    return {
      sides: newSides(),
      defender: null,
      transferError: '',
      range: '',
      examples: ATTACK_EXAMPLES,
      exampleId: 'direct',
      example: null,
      orders: newAttackOrders(),
      scope: null,
      nextKey: 0,
      names: { attacker: 'Firing ship', target: 'Target ship', support: 'Supporting ship' },
      supportSources: ATTACK_SOURCES.filter(({ value }) => ['manual', 'ship', 'own'].includes(value)),
      origins: { saved: 'Saved', observed: 'Observed', assumed: 'Assumed', unknown: 'Unknown' },
      sources: ATTACK_SOURCES,
      weaponTypes: ATTACK_MOUNTS,
      payloadTypes: ATTACK_PAYLOADS,
      shipFields: [...SHIP_FIELDS.slice(0, 3), { key: 'armour' }, ...SHIP_FIELDS.slice(3)],
      motionFields: MOTION_FIELDS.filter(({ key }) => key !== 'contactSeconds'),
      armourChoices: [{ text: 'Armoured', value: 'grid' }, { text: 'No armour', value: 'none' }],
    }
  },
  computed: {
    backToShip() {
      return linkTo.weaponReadiness(this.defender)
    },
    attacker() { return attackParticipant(this.sides.attacker) },
    target() { return attackParticipant(this.sides.target) },
    support() { return this.sides.support && attackParticipant(this.sides.support) },
    scenario() { return attackScenario(this.scope, this.attacker, this.target, this.range, this.support) },
    overridesPositions() {
      const { dx, dy, rangeOrigin, rangeKm } = this.scenario.geometry

      return rangeOrigin === 'assumed' && dx !== null && dy !== null && Math.hypot(dx, dy) !== rangeKm
    },
    assumedMotion() {
      if (!this.scenario.canExport || this.scenario.geometry.relativeSpeed !== null) return false

      return ['attacker', 'target'].every((side) => this.orders[side].stationary || (this.scenario[side].values.vx != null && this.scenario[side].values.vy != null))
    },
  },
  created() {
    this.stopWatching = this.$store.watch(({ database, GameID, RaceID, GameTime, StartYear, config, freshness }, getters) => {
      const campaign = getters['history/campaign']

      return { database, GameID, RaceID, GameTime, StartYear, generation: freshness.generation, spy: config.get('spyNPR', false) === true, campaignId: campaign?.campaignId || null, branchId: campaign?.branchId || null }
    }, (scope) => {
      if (this.scope && Object.keys(scope).every((key) => scope[key] === this.scope[key])) return
      this.scope = Object.freeze({ ...scope, scopeGeneration: (this.scope?.scopeGeneration || 0) + 1 })
      this.sides = newSides()
      this.range = ''
      this.defender = null
      this.transferError = ''
      this.resetOrders()
    }, { immediate: true, sync: true })
    if (this.$route?.path === '/armour-replay' && this.$route.query.defender) this.takeDefender()
  },
  beforeDestroy() { this.stopWatching() },
  methods: {
    editableFields,
    launcher: isLauncher,
    async takeDefender() {
      const offer = this.$store.state.defenceTrial.pending
      if (!offer || String(offer.ship) !== this.$route.query.defender || !sameDefenceScope(offer, this.scope)) {
        this.transferError = 'This defence comparison has expired. Select the ship again in Weapon Readiness.'
        return
      }
      this.$store.commit('defenceTrial/clear')
      this.defender = offer
      const draft = newAttackSide('ship')
      this.sides.target = draft
      await readAttackSide(this.scope, draft)
      if (this.sides.target !== draft || draft.error) return
      draft.id = offer.ship
      await readAttackSide(this.scope, draft)
      if (this.sides.target !== draft || draft.error) return
      const { fit } = draft.basis
      if (fit.ship.FleetID !== offer.fleet || fit.rules?.GameTime !== offer.GameTime) {
        this.sides.target = newAttackSide()
        this.transferError = 'The ship or the save has changed. Check the fleet in Weapon Readiness.'
      }
    },
    useSalvo() {
      const { sides, orders, range } = attackExample('missile')
      delete sides.attacker.edits.x
      delete sides.attacker.edits.y
      sides.attacker.mounts[0].values.controlRangeKm = 3000000
      orders.attacker.sensor = 3000000
      this.sides.attacker = sides.attacker
      this.nextKey = Math.max(this.nextKey, sides.attacker.mounts[0].key)
      this.orders = { ...this.orders, attacker: orders.attacker, steps: orders.steps, seconds: orders.seconds, target: { ...this.orders.target, sensor: orders.target.sensor } }
      this.range = range
      this.$nextTick(() => this.$refs.run.focusControls())
    },
    focusSupport() {
      const heading = this.$el.querySelector('[data-attack-side="support"] h3')
      heading.focus()
      heading.scrollIntoView({ block: 'center' })
    },
    addSupport() {
      this.select('support', 'ship')
      this.$nextTick(this.focusSupport)
    },
    removeSupport() {
      this.$delete(this.sides, 'support')
      this.$delete(this.orders, 'support')
      this.example = null
      this.$nextTick(() => this.$refs.addSupport.$el.focus())
    },
    resetOrders(side) {
      const blank = newAttackOrders(side === 'support')
      this.orders = side ? { ...this.orders, [side]: blank[side] } : blank
      this.example = null
    },
    loadExample() {
      const { sides, range, orders, rolls, seed } = attackExample(this.exampleId)
      this.defender = null
      this.transferError = ''
      this.example = { name: this.examples.find((item) => item.value === this.exampleId).text, rolls, seed }
      this.orders = orders
      this.range = range
      this.sides = sides
      this.nextKey = Math.max(0, ...Object.values(sides).flatMap((side) => side.mounts.map((m) => m.key)))
    },
    editSetup() {
      this.$refs.range.focus()
      this.$refs.range.$el.scrollIntoView({ block: 'center' })
    },
    select(side, source, id = null) {
      const draft = newAttackSide(source)
      if (side === 'target') {
        this.defender = null
        this.transferError = ''
      }

      if (id !== null) {
        draft.choices = this.sides[side].choices
        draft.id = id
      }
      this.$set(this.sides, side, draft)
      if (side !== 'support') this.range = ''
      this.resetOrders(side)
      return readAttackSide(this.scope, draft)
    },
    clearEdits(side) {
      this.sides[side].edits = {}
      this.sides[side].mounts = []
      this.resetOrders(side)
    },
    pickLabel(source) { return source === 'ship' ? 'Ship' : source === 'contact' ? 'Contact' : 'Ship class' },
    itemLabel(item) { return `${item.name || 'Unnamed'} · ${item.id}${item.channel ? ` · ${item.channel}${item.held ? '' : ' (lost)'}` : ''}` },
    date(seconds) { return Number.isFinite(seconds) ? gameTime(this.scope.StartYear, seconds).format('YYYY-MM-DD HH:mm:ss') : 'Unknown' },
    figure(value, unit = '') { return Number.isFinite(value) ? `${separatedNumber(Number(value.toPrecision(10)), this.separator)}${unit ? ` ${unit}` : ''}` : 'Unknown' },
    shown(draft, actor, key) {
      if (Object.hasOwn(draft.edits, key)) return draft.edits[key]
      const value = actor.original[key]

      return key === 'sizeHS' && Number.isFinite(value) ? Number(value.toPrecision(7)) : text(value)
    },
    origin(draft, actor, key) {
      const previous = Object.hasOwn(draft.edits, key) && actor.original[key] !== null ? ` (was ${text(actor.original[key])})` : ''

      return this.origins[actor.origins[key]] + previous
    },
    setArmour(draft, value) {
      this.$set(draft.edits, 'armour', value)
      if (value === 'none') {
        for (const key of ['width', 'thickness', 'damage']) this.$delete(draft.edits, key)
      }
    },
    addMount(draft) {
      draft.mounts.push({ key: ++this.nextKey, kind: null, payload: null, values: {} })
    },
    removeMount(side, index) {
      this.sides[side].mounts.splice(index, 1)
      this.orders = resetAttackMount(this.orders, side, index, true)
    },
    setMount(side, index, kind) {
      const mount = this.sides[side].mounts[index]
      if (mount.kind === kind) return
      mount.kind = kind
      mount.payload = null
      mount.values = {}
      this.orders = resetAttackMount(this.orders, side, index)
    },
    setPayload(side, index, payload) {
      const mount = this.sides[side].mounts[index]
      if (mount.payload === payload) return
      mount.payload = payload
      this.orders = resetAttackMount(this.orders, side, index)
    },
    mountRole(mount) {
      const profile = this.weaponTypes.find((option) => option.value === mount.kind)
      const payload = this.payloadTypes.find((option) => option.value === mount.payload)

      return [profile?.role, payload?.role].filter(Boolean).join(' · ')
    },
    gaps(actor) {
      const { shields, width, thickness, damage } = actor.values
      const missing = []

      if (actor.mounts.some((item) => !item.kind)) return 'Choose a weapon for each assumed mount.'
      if (shields === null) missing.push('current shields')
      if (actor.armour !== 'none') {
        if (!width || !thickness) missing.push('grid dimensions')
        if (damage === null) missing.push('starting damage (0 for intact)')
      }
      if (missing.length) return `For shield and armour damage, enter ${missing.join(', ')}.`
      if (!actor.basis?.fit?.ship) return 'The hull can be examined separately. Internal damage needs the equipment still aboard.'

      return 'The starting hull and saved equipment are available.'
    },
    download() {
      const file = attackInputFile(this.scenario)

      if (file) downloadText(file, 'attack-inputs.json')
    },
  },
}
</script>

<style lang="scss">
.attack-setup {
  .attack-toolbar, .attack-source {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 12px 20px;
  }
  .attack-toolbar .v-input { flex: 0 1 calc(216px * var(--ae-font-scale)); }
  .attack-examples .v-input { flex-basis: 340px; }
  .attack-side h3:focus-visible { outline: 2px solid currentColor; outline-offset: 2px; }
  .attack-examples { gap: 12px; }
  .attack-source .v-input { flex: 1 1 180px; }
  .attack-source .v-autocomplete { flex: 2 1 220px; }
  .v-input { min-width: 0; }
  .attack-pair {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(min(100%, 430px), 1fr));
    gap: 20px 32px;
    margin-top: 16px;
  }
  .attack-side { min-width: 0; border-top: 1px solid var(--ae-border); padding-top: 12px; overflow-wrap: anywhere; }
  .attack-fields { display: grid; grid-template-columns: repeat(auto-fit, minmax(min(100%, 210px), 1fr)); gap: 12px; margin: 16px 0 8px; }
  .attack-hull { grid-template-columns: repeat(auto-fit, minmax(min(100%, calc(158px * var(--ae-font-scale))), 1fr)); }
  .attack-losses { grid-column: span 2; }
  @media (max-width: 720px) {
    .attack-hull { grid-template-columns: repeat(2, minmax(0, 1fr)); }
  }
  .attack-fields .caption { padding: 2px 0 0 4px; }
  .attack-wide { grid-column: 1 / -1; }
  .attack-record { margin-top: 8px; }
  .attack-mount { border-top: 1px solid var(--ae-border); padding: 12px 0; }
  .attack-motion { margin-bottom: 12px; }
  details .v-input__slot { box-sizing: border-box; min-width: 0; max-width: 100%; }
  .attack-equipment details[open] { padding-bottom: 4px; }
  summary { cursor: pointer; font-size: calc(14px * var(--ae-font-scale)); font-weight: 500; padding: 6px 0; }
  .attack-sighting { margin: 4px 0; }
  .attack-equipment {
    .armour-ledger { margin: 4px 0 12px; max-height: 220px; border-bottom: 1px solid var(--ae-border); }
    .armour-ledger :is(td, th):first-child { text-align: left; }
    .armour-ledger td:first-child { white-space: normal; min-width: 140px; }
    .attack-line, .attack-subhead { font-size: calc(13px * var(--ae-font-scale)); }
    .attack-subhead { font-weight: 500; margin: 12px 0 4px; }
  }
}
</style>
