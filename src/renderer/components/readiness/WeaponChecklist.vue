<template>
  <div class="weapon-checklist" data-weapon-checklist :data-revision="revisionKey" :aria-busy="String(loading)">
    <load-state :failed="failed ? 'the weapons of the fleet' : ''" :error="failed" :loading="loading" @retry="retry" />
    <template v-if="checklist">
      <div v-if="!checklist.gone" class="caption text--secondary mb-2" data-scope data-increment="5">Weapons aboard the fleet's ships, without surface-to-orbit weapons of ground units.<template v-if="ships.length"> Each state is for the end of the next increment of 5 seconds.</template></div>
      <div v-if="notice" class="text--secondary" :data-notice="notice.key">{{ notice.text }}</div>
      <template v-else>
        <div v-for="ship in ships" :key="ship.shipId" class="weapon-checklist__ship" :data-ship="ship.shipId">
          <ship-head :ship="ship" subject="weapons" :folds="many" :open="isOpen(ship)" @toggle="toggle(ship)">
            <span v-for="entry in countsOf(ship)" :key="entry.state" class="weapon-checklist__count" :class="{ 'weapon-checklist__count--listed': many }"><state-mark v-if="entry.count" :state="entry.state" :count="count(entry.count)" /></span>
            <template v-if="many && !isOpen(ship)">
              <span v-if="!ship.known" class="text--secondary" data-ship-unknown>Weapons not known</span>
              <span v-if="ship.causes.length || ship.unresolved || ship.unresolvedDamaged" class="text--secondary" data-ship-causes>{{ causesText(ship) }}</span>
              <span v-for="caution in ship.cautions" :key="caution.code" :data-ship-caution="caution.code" :data-count="caution.count"><v-icon small color="warning" class="mr-1" aria-hidden="true">mdi-alert-outline</v-icon>{{ cautionText(caution) }}</span>
              <span v-for="hold in ship.holds" :key="hold.code" class="text-no-wrap" :data-ship-hold="hold.code" :data-hold-scope="hold.scope"><v-icon small class="mr-1" aria-hidden="true">mdi-timer-sand</v-icon>{{ holdText(hold, span).title }}</span>
            </template>
          </ship-head>
          <ship-weapons v-if="isOpen(ship)" :ship="ship" :missiles="missiles" class="mt-2" :class="{ 'weapon-checklist__inset': many }" />
        </div>
        <div v-if="checklist.unarmed.length" class="caption text--secondary mt-2" data-unarmed>No weapons aboard: {{ checklist.unarmed.join(', ') }}.</div>
      </template>
    </template>
  </div>
</template>

<script>
import countFormat from '../../mixins/count-format'
import fleetWeapons from '../../mixins/fleet-weapons'
import { STATE_ORDER, fleetChecklist, holdText, listNotice } from '../../utilities/readiness-view'
import LoadState from '../page/LoadState.vue'
import ShipHead from './ShipHead.vue'
import ShipWeapons from './ShipWeapons.vue'
import StateMark from './StateMark.vue'

const SHOWN_CAUSES = 2

// Whether each weapon of a fleet of the race can fire, and what stops it: a row of its own for each ship, or the one of `shipId`. It reads the fleet itself (mixins/fleet-weapons.js) and needs nothing of the page, dialog or section around it. Nothing is drawn without a `fleetId`.
export default {
  name: 'WeaponChecklist',
  components: { LoadState, ShipHead, ShipWeapons, StateMark },
  mixins: [countFormat, fleetWeapons],
  computed: {
    checklist() {
      return this.current ? fleetChecklist(this.current.loaded, { shipId: this.shipId }) : null
    },

    ships() {
      return this.checklist ? this.checklist.ships : []
    },

    notice() {
      return listNotice(this.checklist, 'No weapons aboard.')
    },

    states() {
      return STATE_ORDER.filter((state) => this.ships.some(({ counts }) => counts.some((entry) => entry.state === state)))
    },

    // Whether a ship listed has weapons that take missiles, so that the tables of all of them have the same columns.
    missiles() {
      return this.ships.some(({ groups }) => groups.some(({ missile }) => missile))
    },
  },
  methods: {
    // In a list each state that a ship of it has a weapon in has its place on every ship.
    countsOf({ counts }) {
      return this.many ? this.states.map((state) => counts.find((entry) => entry.state === state) || { state, count: 0 }) : counts
    },

    holdText,

    // What limits weapons that are ready.
    cautionText({ code, count, aboard }) {
      return code === 'cannot-hit' ? `${this.count(count)} ready cannot hit` : `${this.count(count)} ready launchers share ${this.count(aboard)} ${aboard === 1 ? 'missile' : 'missiles'}`
    },

    // Why weapons are not ready, the most frequent reasons first.
    causesText({ causes, unresolved, unresolvedDamaged }) {
      const rest = causes.slice(SHOWN_CAUSES).reduce((sum, { count }) => sum + count, 0)

      return [...causes.slice(0, SHOWN_CAUSES).map(({ text, count }) => `${this.count(count)} ${text}`), rest ? `${this.count(rest)} for other reasons` : '', unresolved ? `${this.count(unresolved)} ${unresolved === 1 ? 'component' : 'components'} not in the save` : '', unresolvedDamaged ? `${this.count(unresolvedDamaged)} destroyed ${unresolvedDamaged === 1 ? 'component' : 'components'} not in the save` : ''].filter(Boolean).join(', ')
    },
  },
}
</script>

<style lang="scss" scoped>
.weapon-checklist {
  .weapon-checklist__ship + .weapon-checklist__ship {
    margin-top: 8px;
    padding-top: 8px;
    border-top: 1px solid var(--ae-border);
  }

  .weapon-checklist__count--listed {
    flex: 0 0 calc(92px * var(--ae-font-scale));
  }

  .weapon-checklist__inset {
    margin-left: 40px;
  }
}
</style>
