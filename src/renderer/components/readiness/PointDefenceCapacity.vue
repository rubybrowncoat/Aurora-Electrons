<template>
  <div class="defence-capacity" data-defence-capacity :data-revision="revisionKey" :aria-busy="String(loading)">
    <load-state :failed="failed ? 'the weapons of the fleet' : ''" :error="failed" :loading="loading" @retry="retry" />
    <template v-if="defence">
      <div v-if="notice" class="text--secondary" :data-notice="notice.key">{{ notice.text }}</div>
      <template v-else>
        <div v-if="ships.length" class="caption text--secondary mb-2">Shots in one pass, not missiles destroyed. Capacity assumes a full charge and counts every barrel of a turret.</div>
        <div v-for="ship in ships" :key="ship.shipId" class="defence-capacity__ship" :data-ship="ship.shipId">
          <ship-head :ship="ship" subject="point defence" :folds="many" :open="isOpen(ship)" @toggle="toggle(ship)">
            <span v-if="!ship.known" class="text--secondary">Not known</span>
            <template v-else>
              <span :class="{ 'defence-capacity__shots': many }" data-defending><defence-figure :figure="ship.stored.shots.defending" /><template v-if="ship.stored.possible.value !== null"> of <defence-figure inline :figure="ship.stored.possible" /></template> assigned to point defence</span>
              <span data-charged><defence-figure inline :figure="ship.stored.charged" /> charged</span>
              <span v-if="ship.hold" data-available>Available now: <defence-figure inline :figure="ship.stored.available" /></span>
              <span v-if="ship.stored.shots.noMode.value" class="text--secondary" data-no-mode><defence-figure inline :figure="ship.stored.shots.noMode" /> in no mode</span>
              <span v-if="ship.stored.loss.value" class="text-no-wrap" data-lost><v-icon small color="warning" class="mr-1" aria-hidden="true">mdi-alert-outline</v-icon><defence-figure inline :figure="ship.stored.loss" /> lost</span>
              <span v-if="ship.stored.possible.value === null" class="text--secondary">possible shots not known</span>
              <span v-if="ship.unresolvedDamaged && ship.stored.possible.value !== null" class="text--secondary" :data-unresolved-damaged="ship.unresolvedDamaged">{{ count(ship.unresolvedDamaged) }} destroyed {{ ship.unresolvedDamaged === 1 ? 'component' : 'components' }} not in the save</span>
            </template>
            <v-chip v-if="!isOpen(ship) && assumedDefence(ship, assumptionOf(ship))" x-small outlined color="warning" data-assumption-set>Assumption set</v-chip>
          </ship-head>
          <ship-defence v-if="isOpen(ship)" :ship="ship" :assumed="assumptionOf(ship)" class="mt-2" :class="{ 'defence-capacity__inset': many }" @assume="assume(ship, $event)" />
          <slot v-if="isOpen(ship)" name="replay" :ship="ship" :assumed="assumptionOf(ship)" />
        </div>
        <div v-if="defence.closeIn.length" class="caption text--secondary mt-2" data-close-in>CIWS alone, for the ship's own defence and without a fire control: <span v-for="(ship, index) in defence.closeIn" :key="ship.shipId" :data-close-in-ship="ship.shipId" :data-close-in-shots="ship.shots" :data-close-in-designed="ship.designed">{{ index ? ', ' : '' }}{{ ship.name }} ({{ ship.shots < ship.designed ? `${count(ship.shots)} of ${count(ship.designed)} shots` : `${count(ship.shots)} ${ship.shots === 1 ? 'shot' : 'shots'}` }})</span>.</div>
        <div v-if="defence.unarmed.length" class="caption text--secondary mt-2" data-unarmed>No beam weapons aboard: {{ defence.unarmed.join(', ') }}.</div>
      </template>
      <slot v-if="shipId && !ships.length && !defence.gone" name="replay" :ship="null" :assumed="null" />
    </template>
  </div>
</template>

<script>
import countFormat from '../../mixins/count-format'
import fleetWeapons from '../../mixins/fleet-weapons'
import { NOTHING_ASSUMED, assumedDefence, fleetDefence } from '../../utilities/defence-view'
import { listNotice } from '../../utilities/readiness-view'
import LoadState from '../page/LoadState.vue'
import DefenceFigure from './DefenceFigure.vue'
import ShipDefence from './ShipDefence.vue'
import ShipHead from './ShipHead.vue'

// How many point defence shots each ship of a fleet of the race could assign and how many the save assigns, or the one ship of `shipId`. It takes and reads what WeaponChecklist.vue does (mixins/fleet-weapons.js). What is assumed of a ship lives here alone, is kept while the fleet is, and never changes a stored figure.
export default {
  name: 'PointDefenceCapacity',
  components: { DefenceFigure, LoadState, ShipDefence, ShipHead },
  mixins: [countFormat, fleetWeapons],
  data() {
    return { assumptions: {} }
  },
  computed: {
    defence() {
      return this.current ? fleetDefence(this.current.loaded, { shipId: this.shipId }) : null
    },

    ships() {
      return this.defence ? this.defence.ships : []
    },

    notice() {
      return this.defence.closeIn.length ? null : listNotice(this.defence, 'No beam weapons aboard.')
    },
  },
  watch: {
    subject() {
      this.assumptions = {}
    },
    current() {
      this.assumptions = {}
    },
  },
  methods: {
    assumedDefence,

    assumptionOf({ shipId }) {
      return this.assumptions[shipId] || NOTHING_ASSUMED
    },

    assume({ shipId }, assumed) {
      this.$set(this.assumptions, shipId, assumed)
    },
  },
}
</script>

<style lang="scss" scoped>
.defence-capacity {
  .defence-capacity__ship + .defence-capacity__ship {
    margin-top: 8px;
    padding-top: 8px;
    border-top: 1px solid var(--ae-border);
  }

  .defence-capacity__shots {
    flex: 0 0 calc(270px * var(--ae-font-scale));
  }

  .defence-capacity__inset {
    margin-left: 40px;
  }
}
</style>
