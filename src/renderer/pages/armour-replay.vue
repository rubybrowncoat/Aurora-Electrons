<template>
  <div>
    <v-container fluid class="armour-replay">
      <v-row class="my-0">
        <v-col cols="12" class="py-0">
          <v-card is="page-section" section="armour-replay.hits" class="panel" data-summary="Follow the damage each hit does to the shields and armour, and count the points that reach the interior." elevation="1">
            <div class="panel-head"><span>Armour and hits<provenance-mark rule="armourReplay.sequence" label /></span></div>
            <section-guide topic="armour-replay.hits" />
            <div class="panel-body">
              <div v-guide-anchor="'armour-replay.hits.target'">
                <div class="armour-line">
                  <v-select v-model="source" :items="['Manual', 'Saved ship', 'Class']" label="Target" class="armour-source" dense outlined hide-details />
                  <template v-if="source === 'Manual'">
                    <v-text-field v-model="manual.shields" label="Shields" placeholder="Unknown" persistent-placeholder inputmode="decimal" dense outlined hide-details />
                    <v-text-field v-model="manual.sizeHS" label="Size (HS)" placeholder="Unknown" persistent-placeholder inputmode="decimal" dense outlined hide-details />
                    <template v-if="!manual.noArmour">
                      <v-text-field v-model="manual.width" label="Columns" inputmode="numeric" dense outlined hide-details />
                      <v-text-field v-model="manual.thickness" label="Thickness" inputmode="numeric" dense outlined hide-details />
                      <v-text-field v-model="manual.damage" label="Existing damage (column:depth)" placeholder="Intact" persistent-placeholder class="armour-long" dense outlined hide-details />
                    </template>
                    <v-checkbox v-model="manual.noArmour" label="No armour" class="mt-0 pt-0" dense hide-details />
                  </template>
                  <template v-else-if="source === 'Saved ship'">
                    <v-autocomplete :value="shipId" :items="ships" :item-text="shipLabel" item-value="id" label="Saved ship" :loading="loading" :disabled="!ships.length" class="armour-long" dense outlined hide-details clearable @change="pickShip" />
                    <span v-if="ship">Shields {{ figure(ship.target.shields) }} · Size (HS) {{ figure(ship.target.sizeHS) }} · {{ ship.target.noArmour ? 'No armour' : `Armour ${figure(ship.target.width)} × ${figure(ship.target.thickness)}` }}</span>
                    <span v-else role="status">{{ shipStatus }}</span>
                    <v-btn v-if="readError" outlined small @click="shipId == null ? listShips() : pickShip(shipId)">Retry</v-btn>
                  </template>
                </div>
                <div v-if="source === 'Manual' && !manual.noArmour" class="caption text--secondary mt-1">Assumed starting values. List lost cells as 2:1, 5:3 for one cell in column 2 and three in column 5. All other columns start intact.</div>
                <div v-if="source === 'Class'" class="mt-3">
                  <combat-class-input v-model="classInput" purpose="armour" />
                  <div class="caption text--secondary mt-1">Assumes intact starting armour. A class does not establish a ship's current shields.</div>
                </div>
              </div>
              <v-divider class="my-3" />
              <div v-guide-anchor="'armour-replay.hits.shots'">
                <div class="armour-line mb-3">
                  <span class="subtitle-2">Assumed hits</span>
                  <span class="text--secondary caption">{{ shots.length }} of 100 · No recharge or repairs</span>
                  <v-spacer />
                  <v-btn small outlined :disabled="shots.length >= 100" @click="addHit"><v-icon small left>mdi-plus</v-icon>Add hit</v-btn>
                  <v-btn v-if="shot" small text @click="removeHit">Remove hit {{ selected + 1 }}</v-btn>
                </div>
                <div v-if="shot" class="armour-line">
                  <v-select v-model="selected" :items="hitNumbers" label="Hit" class="armour-hit" dense outlined hide-details />
                  <v-select v-model="shot.family" :items="profiles" label="Weapon" class="armour-weapon" dense outlined hide-details />
                  <v-text-field v-if="shot.family !== 'meson'" v-model="shot.damage" label="Damage" inputmode="decimal" dense outlined hide-details />
                  <span v-else>Damage 1</span>
                  <v-text-field v-if="shot.family !== 'hpm' && !unarmoured" v-model="shot.column" label="First column" inputmode="numeric" dense outlined hide-details />
                  <template v-if="shot.family === 'meson'">
                    <v-text-field v-model="shot.retardation" label="Retardation" placeholder="0 to 1" inputmode="decimal" dense outlined hide-details />
                    <v-text-field v-if="!unarmoured" v-model="shot.retardationRolls" label="Meson d1000" inputmode="numeric" dense outlined hide-details />
                  </template>
                  <v-text-field v-if="shot.family !== 'hpm'" v-model="shot.intensityRolls" label="Intensity rolls (optional)" class="armour-rolls" placeholder="e.g. 49, 50, 2" persistent-placeholder dense outlined hide-details />
                  <span v-else>Triple shield cost · Bypasses armour · Electronics only</span>
                </div>
                <div v-else class="text--secondary">No hits. The starting armour and shields are unchanged.</div>
              </div>
              <v-alert v-if="result && !result.ok" type="warning" dense outlined class="mt-4 mb-0">
                {{ result.hitIndex === null ? 'Target' : `Hit ${result.hitIndex + 1}` }}: {{ result.reason }}
                <v-btn v-if="result.hitIndex !== null && result.hitIndex !== selected" small text @click="selected = result.hitIndex">Edit hit {{ result.hitIndex + 1 }}</v-btn>
              </v-alert>
              <template v-if="result && result.ok">
                <div v-guide-anchor="'armour-replay.hits.grid'" class="mt-4">
                  <div class="armour-line" aria-live="polite">
                    <span class="subtitle-2">{{ shot ? `After hit ${selected + 1}` : 'Starting target' }}</span>
                    <span>Shields left: {{ figure(row ? row.shieldAfter : result.initial.shields) }}</span>
                    <span v-if="unarmoured">No armour</span>
                    <span v-else>Breached columns: {{ breaches }} of {{ result.initial.width }}</span>
                    <template v-if="row">
                      <span v-if="row.electronic">Electronic bypass: {{ row.bypass }}</span>
                      <span v-else-if="unarmoured">Unarmoured bypass: {{ row.bypass }}</span>
                      <span v-else>Penetration: {{ row.penetration }}</span>
                      <span>Intensity bonus: {{ figure(row.intensityBonus) }}</span>
                      <strong>Inward: {{ figure(row.inward) }}{{ row.electronic ? ' (electronics only)' : '' }}</strong>
                    </template>
                  </div>
                  <armour-grid v-if="!unarmoured" :initial="result.initial" :rows="result.rows" :selected="selected" />
                  <div v-if="row" class="armour-line my-1">
                    <span class="subtitle-2">Hit {{ selected + 1 }}</span>
                    <span>Shield cost: {{ row.shieldSpent }}</span>
                    <span>Overflow: {{ overflow }}</span>
                    <span>Whole points: {{ row.armourPoints }}</span>
                    <span>Absorbed: {{ row.absorbed }}</span>
                    <span>New breaches: {{ row.newBreaches }}</span>
                  </div>
                  <div v-if="row && row.visits.length" class="armour-visits" tabindex="0" role="region" aria-label="Column visits in order">
                    <span v-for="(visit, index) in row.visits" :key="index">Column {{ visit.column }}: {{ visit.points }} in, depth {{ visit.before }} → {{ visit.after }}, {{ visit.penetration }} through</span>
                  </div>
                </div>
                <div v-if="row" v-guide-anchor="'armour-replay.hits.results'" class="mt-4">
                  <div class="subtitle-2">Damage by hit</div>
                  <div class="armour-ledger" tabindex="0" role="region" aria-label="Damage by hit">
                    <table>
                      <thead><tr><th>Hit</th><th>Weapon</th><th>Damage</th><th>Shields left</th><th>Absorbed</th><th>New breaches</th><th>Penetration</th><th>Bypass</th><th>Electronic bypass</th><th>Intensity bonus</th><th>Inward</th></tr></thead>
                      <tbody>
                        <tr v-for="(hit, index) in result.rows" :key="index" :class="{ 'armour-active': index === selected }">
                          <td><v-btn text small :aria-label="`Edit hit ${index + 1}`" :aria-pressed="index === selected" @click="selected = index">{{ index + 1 }}</v-btn></td>
                          <td>{{ shortNames[hit.family] || families[hit.family] }}</td>
                          <td>{{ hit.damage }}</td><td>{{ figure(hit.shieldAfter) }}</td><td>{{ hit.absorbed }}</td><td>{{ hit.newBreaches }}</td><td>{{ hit.penetration }}</td><td>{{ hit.electronic ? 0 : hit.bypass }}</td><td>{{ hit.electronic ? hit.bypass : 0 }}</td><td>{{ figure(hit.intensityBonus) }}</td><td>{{ figure(hit.inward) }}</td>
                        </tr>
                      </tbody>
                    </table>
                  </div>
                  <div v-if="result.rows.some(hit => hit.inward === null)" class="mt-2">Where the intensity bonus is unknown, the total reaching the interior is unknown. Penetration and direct bypass still count separately.</div>
                </div>
              </template>
              <div class="caption text--secondary mt-2" data-armour-hull-boundary>This calculation stops at the hull and does not allocate component losses or predict ship survival. A breach opens a hole and is not itself internal damage. Penetration counts points that pass through armour; electronic bypass affects electronics only.</div>
            </div>
          </v-card>
          <v-card is="page-section" section="armour-replay.samples" class="panel" data-summary="Sample impact columns and compare the chances of a new breach and of damage penetrating the armour." elevation="1">
            <div class="panel-head"><span>Armour samples</span></div>
            <section-guide topic="armour-replay.samples" />
            <armour-samples :scope-key="`${campaignId}:${GameID}:${RaceID}:${$store.state.freshness.generation}`" :current="sampleInput" />
          </v-card>
          <v-card is="page-section" section="armour-replay.attack" class="panel" data-summary="Replay a ship attack from the first shot to the damage aboard, or compare two attacks over repeated trials." elevation="1">
            <div class="panel-head"><span>Attack setup</span></div>
            <section-guide topic="armour-replay.attack" />
            <attack-setup />
          </v-card>
        </v-col>
      </v-row>
    </v-container>
  </div>
</template>

<script>
import { mapGetters } from 'vuex'

import ArmourGrid from '../components/armour/ArmourGrid.vue'
import ArmourSamples from '../components/armour/ArmourSamples.vue'
import AttackSetup from '../components/armour/AttackSetup.vue'
import CombatClassInput from '../components/design/CombatClassInput.vue'
import SectionGuide from '../components/guide/SectionGuide.vue'
import PageSection from '../components/page/PageSection.vue'
import ProvenanceMark from '../components/page/ProvenanceMark.vue'
import guideTopics from '../mixins/guide-topics'
import { ARMOUR_FAMILIES, replayArmour } from '../utilities/armour-replay'
import { loadArmourShip, loadArmourShips } from '../utilities/armour-replay-data'
import { sampleScenario } from '../utilities/armour-report'
import { ARMOUR_REPLAY_TOPICS } from '../utilities/guide/armour-replay'
import { beginRead, isCurrentRead } from '../utilities/planner-links'

const profiles = Object.entries(ARMOUR_FAMILIES).map(([value, text]) => ({ value, text }))
const newHit = (family, damage, column) => ({ family, damage, column, intensityRolls: '', retardation: '', retardationRolls: '' })
const number = (text) => !text.trim() ? null : /^(?:\d+\.?\d*|\.\d+)$/.test(text.trim()) ? Number(text) : NaN
const rolls = (text) => text.trim() ? text.split(',').map(number) : []
const manualDamage = (text) => text.trim() ? text.split(',').map((pair) => {
  const fields = pair.split(':')

  return { column: number(fields[0]), depth: fields.length === 2 ? number(fields[1]) : null }
}) : []

export default {
  name: 'ArmourReplayPage',
  components: { ArmourGrid, ArmourSamples, AttackSetup, CombatClassInput, PageSection, ProvenanceMark, SectionGuide },
  mixins: [guideTopics],
  data() {
    return {
      guideTopics: ARMOUR_REPLAY_TOPICS,
      profiles,
      families: ARMOUR_FAMILIES,
      shortNames: { conventional: 'Conventional', laser: 'Laser', hpm: 'HPM (electronics)' },
      source: 'Manual',
      classInput: null,
      manual: { width: '20', thickness: '4', noArmour: false, shields: '0.5', sizeHS: '150', damage: '7:2, 9:1' },
      shots: [newHit('conventional', '7.5', '7'), newHit('laser', '6', '7')],
      selected: 1,
      ships: [],
      shipId: null,
      ship: null,
      loading: false,
      readError: '',
    }
  },
  computed: {
    ...mapGetters(['database', 'GameID', 'RaceID', 'campaignId', 'GameTime', 'config']),
    sampleInput() {
      if (!this.result?.ok) return null
      const provenance = { kind: this.source, GameID: this.GameID, RaceID: this.RaceID, gameTime: this.GameTime, campaignId: this.campaignId, spy: this.config.get('spyNPR', false) === true }
      if (this.source === 'Saved ship') Object.assign(provenance, { shipId: this.ship.id, name: this.ship.name })
      if (this.source === 'Class') provenance.classInput = this.classInput

      return sampleScenario(this.target, this.scenarioShots, provenance)
    },
    scope() {
      return this.source === 'Saved ship' && this.database && this.GameID && this.RaceID ? { GameID: this.GameID, RaceID: this.RaceID } : null
    },
    shipStatus() {
      if (!this.scope) return 'Select a game and race to load ships.'
      if (this.readError) return this.readError
      if (this.loading) return this.shipId === null ? 'Loading ships.' : 'Loading the starting armour and shields.'

      return this.ships.length ? 'Select a ship to use its saved armour and shields.' : 'No ships in this save for the selected race.'
    },
    shot() { return this.shots[this.selected] },
    hitNumbers() { return this.shots.map((_, value) => ({ value, text: String(value + 1) })) },
    target() {
      if (this.source === 'Class') return this.classInput && !this.classInput.pending ? { ...this.classInput.values, damage: [] } : null
      if (this.source !== 'Manual') return this.ship && this.ship.target
      const { width, thickness, noArmour, shields, sizeHS, damage } = this.manual

      return { width: noArmour ? null : number(width), thickness: noArmour ? null : number(thickness), noArmour, shields: number(shields), sizeHS: number(sizeHS), damage: noArmour ? [] : manualDamage(damage) }
    },
    unarmoured() { return this.target && this.target.noArmour },
    scenarioShots() {
      return this.shots.map(({ family, damage, column, intensityRolls, retardation, retardationRolls }) => ({
        family,
        damage: family === 'meson' ? 1 : number(damage),
        column: this.unarmoured || family === 'hpm' ? null : number(column),
        intensityRolls: family === 'hpm' ? [] : rolls(intensityRolls),
        retardation: family === 'meson' ? number(retardation) : null,
        retardationRolls: family === 'meson' && !this.unarmoured ? rolls(retardationRolls) : [],
      }))
    },
    result() {
      if (!this.target) return null
      return replayArmour({ target: this.target, shots: this.scenarioShots })
    },
    row() { return this.result.rows[this.selected] },
    overflow() {
      const { overflow, armourPoints } = this.row
      const rounded = Number(overflow.toPrecision(6))

      return rounded !== overflow && Math.floor(rounded) === armourPoints ? `≈ ${rounded}` : overflow
    },
    breaches() {
      let count = this.result.initial.breached

      for (let i = 0; i <= this.selected; i++) count += this.result.rows[i].newBreaches

      return count
    },
  },
  watch: {
    scope: 'listShips',
    source() { this.classInput = null },
    GameID() { this.classInput = null },
    RaceID() { this.classInput = null },
  },
  beforeDestroy() {
    beginRead(this, 'armour')
  },
  methods: {
    figure(value) { return value === null ? 'Unknown' : Number.isInteger(value) ? value : Number(value.toFixed(2)) || '< 0.01' },
    shipLabel({ name, id }) { return `${name} · ${id}` },
    addHit() {
      this.shots.push(newHit('laser', '1', '1'))
      this.selected = this.shots.length - 1
    },
    removeHit() {
      this.shots.splice(this.selected, 1)
      this.selected = Math.min(this.selected, this.shots.length - 1)
    },
    listShips() {
      this.ships = []
      this.pickShip(null, true)
    },
    async pickShip(id, list = false) {
      const stamp = beginRead(this, 'armour')

      this.ship = null
      this.shipId = id ?? null
      this.readError = ''
      this.loading = Boolean(this.scope && (list || this.shipId !== null))
      if (!this.loading) return
      try {
        const value = list ? await loadArmourShips(this.database, this.scope) : await loadArmourShip(this.database, this.scope, id)

        if (!isCurrentRead(this, stamp)) return
        if (list) this.ships = Object.freeze(value)
        else if (value) this.ship = Object.freeze(value)
        else this.readError = 'This ship is no longer available to the selected race.'
      } catch {
        if (isCurrentRead(this, stamp)) this.readError = list ? 'The ship list could not be read.' : 'The starting state of this ship could not be read.'
      } finally {
        if (isCurrentRead(this, stamp)) this.loading = false
      }
    },
  },
}
</script>

<style lang="scss">
.armour-replay {
  font-variant-numeric: tabular-nums;
  .armour-line { display: flex; flex-wrap: wrap; align-items: center; gap: 12px; }
  .armour-line .v-input { flex: 1 1 108px; min-width: 0; max-width: 148px; }
  .armour-line .armour-source { flex-basis: 152px; max-width: 176px; }
  .armour-line .armour-hit { flex: 0 0 84px; }
  .armour-line .armour-long { flex-basis: 268px; max-width: 480px; }
  .armour-line .armour-weapon { flex: 1 1 340px; max-width: 480px; }
  .armour-line .armour-rolls { flex-basis: 188px; max-width: 264px; }
  .armour-line .v-input--checkbox { flex-basis: 136px; }
  .armour-visits { display: flex; flex-wrap: wrap; gap: 4px 16px; max-height: 100px; overflow: auto; font-size: calc(14px * var(--ae-font-scale)); }
  .armour-ledger { overflow: auto; max-height: 288px; }
  .armour-ledger table { width: 100%; border-collapse: collapse; font-size: calc(13px * var(--ae-font-scale)); }
  .armour-ledger th, .armour-ledger td { padding: 4px 6px; border-bottom: 1px solid var(--ae-border); text-align: right; white-space: nowrap; }
  .armour-ledger :is(td, th):first-child { text-align: center; }
  .armour-ledger .v-btn { min-width: 36px; }
  .armour-ledger th { position: sticky; top: 0; z-index: 1; background: var(--ae-card); font-weight: 500; }
  .armour-ledger :is(td, th):nth-child(2) { text-align: left; }
  .armour-active { background: color-mix(in srgb, var(--ae-primary) 10%, transparent); box-shadow: inset 3px 0 var(--ae-primary); }
}
</style>
