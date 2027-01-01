<template>
  <div>
    <v-container fluid class="weapon-readiness-page">
      <load-state :failed="failedInputsText" :error="loadErrors[failedInputs[0]]" :loading="!ready && !matching" @retry="retryFailedInputs" />
      <campaign-wait v-if="matching" />

      <template v-if="ready">
        <div data-guide-host="toolbar">
          <div v-guide-anchor="'weapon-readiness.toolbar.subject'" class="weapon-readiness-page__fields">
            <div class="weapon-readiness-page__field">
              <div class="caption text--secondary">Fleet</div>
              <v-autocomplete :value="subject.fleet" :items="fleetItems" aria-label="Fleet" placeholder="Select a fleet" :no-data-text="fleetItems.length ? 'No matching fleet.' : noFleet" prepend-inner-icon="mdi-rocket-outline" dense outlined hide-details clearable data-readiness-input="fleet" @change="pickFleet" />
            </div>
            <div class="weapon-readiness-page__field">
              <div class="caption text--secondary">Ship</div>
              <v-autocomplete :value="subject.ship" :items="shipItems" :disabled="subject.fleet === null" aria-label="Ship" placeholder="All ships" :no-data-text="shipItems.length ? 'No matching ship.' : 'No ships in this fleet.'" prepend-inner-icon="mdi-ferry" dense outlined hide-details clearable data-readiness-input="ship" @change="pickShip" />
            </div>
          </div>
          <section-guide topic="weapon-readiness.toolbar" />
        </div>
        <v-alert v-if="problem" type="warning" outlined dense dismissible class="mt-3 mb-0" :data-refusal="problem.kind" data-readiness-message @input="problem = null">The link is not applied: {{ problem.text }}.</v-alert>
      </template>

      <v-row v-if="ready || hosted" class="weapon-readiness-page__sections my-0">
        <v-col cols="12">
          <v-card is="page-section" section="weapon-readiness.weapons" class="panel" data-summary="List which weapons of a fleet can fire and what stops the others." elevation="1">
            <div class="panel-head"><span>Weapons</span><subject-basis v-if="hosted" :chips="chips" :to="pageLink" :pinned="pinned" /></div>
            <section-guide topic="weapon-readiness.weapons" />
            <div v-guide-anchor="'weapon-readiness.weapons.list'" class="panel-body">
              <campaign-wait v-if="matching && !failedInputsText" />
              <load-state v-else-if="!ready" :failed="failedInputsText" :error="loadErrors[failedInputs[0]]" loading @retry="retryFailedInputs" />
              <div v-else-if="emptyText" class="text--secondary" data-readiness-empty><ui-prose :text="emptyText.weapons" /></div>
              <weapon-checklist v-else :fleet-id="subject.fleet" :ship-id="subject.ship" />
            </div>
          </v-card>
        </v-col>
        <v-col cols="12">
          <v-card is="page-section" section="weapon-readiness.defence" class="panel" data-summary="Compare the point defence shots of each ship with those its fire controls are assigned." elevation="1">
            <div class="panel-head"><span>Point defence</span><subject-basis v-if="hosted" :chips="chips" :to="pageLink" :pinned="pinned" /></div>
            <section-guide topic="weapon-readiness.defence" />
            <div v-guide-anchor="'weapon-readiness.defence.list'" class="panel-body">
              <campaign-wait v-if="matching && !failedInputsText" />
              <load-state v-else-if="!ready" :failed="failedInputsText" :error="loadErrors[failedInputs[0]]" loading @retry="retryFailedInputs" />
              <div v-else-if="emptyText" class="text--secondary" data-readiness-empty><ui-prose :text="emptyText.defence" /></div>
              <point-defence-capacity v-else :fleet-id="subject.fleet" :ship-id="subject.ship">
                <template #replay="{ ship: defender, assumed }">
                  <div class="mt-2">
                    <span v-if="attackHidden" class="caption">Show Attack setup in Armour Sandbox to test this ship.</span>
                    <v-btn v-else small outlined data-test-defence @click="testDefence(defender, assumed)">Test defence<v-icon small right>mdi-shield-outline</v-icon></v-btn>
                  </div>
                </template>
              </point-defence-capacity>
            </div>
          </v-card>
        </v-col>
      </v-row>
    </v-container>
  </div>
</template>

<script>
import { mapGetters } from 'vuex'

import SectionGuide from '../components/guide/SectionGuide.vue'
import UiProse from '../components/help/UiProse.vue'
import CampaignWait from '../components/page/CampaignWait.vue'
import LoadState from '../components/page/LoadState.vue'
import PageSection from '../components/page/PageSection.vue'
import PointDefenceCapacity from '../components/readiness/PointDefenceCapacity.vue'
import WeaponChecklist from '../components/readiness/WeaponChecklist.vue'
import SubjectBasis from '../components/weapon-readiness/SubjectBasis.vue'
import countFormat from '../mixins/count-format'
import deepLink from '../mixins/deep-link'
import guideTopics from '../mixins/guide-topics'
import loadState from '../mixins/load-state'
import persistedView from '../mixins/persisted-view'
import classLabels from '../mixins/ship-class-label'
import { linkTo, queryWeaponReadiness } from '../utilities/deep-links'
import { replayAssignments } from '../utilities/defence-view'
import { WEAPON_READINESS_TOPICS } from '../utilities/guide/weapon-readiness'
import { allLoaded, tracked } from '../utilities/load-tracking'
import { beginRead, isCurrentRead } from '../utilities/planner-links'
import { loadFleetList } from '../utilities/weapon-readiness'

const NO_SUBJECT = Object.freeze({ fleet: null, ship: null })

const isId = (value) => value === null || (Number.isInteger(value) && value > 0)

const INPUT_LABELS = { forces: 'the fleets' }

export default {
  name: 'WeaponReadinessPage',
  components: { CampaignWait, LoadState, PageSection, PointDefenceCapacity, SectionGuide, SubjectBasis, UiProse, WeaponChecklist },
  mixins: [
    countFormat,
    classLabels,
    deepLink,
    guideTopics,
    loadState(INPUT_LABELS),
    persistedView({
      // The fleet and its ship in one value, so that a ship picked after a link is never stored beside another fleet.
      subject: { key: 'weaponReadinessSubject', default: NO_SUBJECT, scope: 'race', valid: (value) => value !== null && typeof value === 'object' && isId(value.fleet) && isId(value.ship) && (value.fleet !== null || value.ship === null) },
    }),
  ],
  data() {
    return {
      guideTopics: WEAPON_READINESS_TOPICS,
      noFleet: 'The race has no fleet with ships outside the shipping lines.',
      // What a link names, { fleet, ship }, until it is checked against the save.
      linked: null,
      // Why the last link was not applied, null where it was: { kind, text }, `kind` one of malformed, fleet, ship and moved, `text` without its full stop.
      problem: null,
    }
  },
  computed: {
    ...mapGetters(['database', 'savePath', 'GameID', 'RaceID', 'campaignId']),

    // IDs repeat between saves, so the save's file is part of it.
    scope() {
      return [this.savePath, this.GameID, this.RaceID].join(':')
    },

    attackHidden() {
      return this.$store.getters['sections/isHidden']('armour-replay.attack')
    },

    hosted() {
      return Boolean(this.sectionHost)
    },

    // Whether a custom page gives the section a fleet of its own, which the choice on the page does not change.
    pinned() {
      return this.hosted && queryWeaponReadiness(this.sectionHost.pins) !== null
    },

    // The campaign of the save is not known yet, so the fleet remembered may be another one's.
    settling() {
      return !this.persistedViewPrefix && !this.$store.state.history.failures.some(({ GameID }) => GameID === null || GameID === this.GameID)
    },

    matching() {
      return this.settling && !this.campaignId
    },

    generation() {
      return this.$store && this.$store.state && this.$store.state.freshness ? this.$store.state.freshness.generation : null
    },

    held() {
      return this.forces && isCurrentRead(this, this.forces.stamp) && this.forces.savePath === this.savePath && this.forces.generation === this.generation ? this.forces : null
    },

    listed() {
      return allLoaded(this.loadErrors, Object.keys(INPUT_LABELS)) && Boolean(this.held) && !this.settling
    },

    ready() {
      return this.listed && !this.linked
    },

    fleet() {
      return this.held ? this.held.fleets.find(({ FleetID }) => FleetID === this.subject.fleet) || null : null
    },

    ship() {
      return this.held ? this.held.ships.find(({ ShipID, FleetID }) => ShipID === this.subject.ship && FleetID === this.subject.fleet) || null : null
    },

    // A fleet or ship that was picked and is gone stays in its field, named as gone.
    fleetName() {
      return this.fleet ? this.fleet.FleetName : `Fleet ${this.subject.fleet}, not in this save`
    },

    shipName() {
      return this.ship ? this.ship.ShipName : `Ship ${this.subject.ship}, not in this fleet`
    },

    fleetItems() {
      const { fleet } = this.subject
      const items = this.held.fleets.filter(({ FleetID, Ships, ShippingLine }) => FleetID === fleet || (Ships > 0 && !(ShippingLine > 0))).map(({ FleetID, FleetName, Ships }) => ({ value: FleetID, text: `${FleetName} · ${this.count(Ships)} ${Ships === 1 ? 'ship' : 'ships'}` }))

      return fleet === null || this.fleet ? items : [{ value: fleet, text: this.fleetName }, ...items]
    },

    shipItems() {
      const { fleet, ship } = this.subject
      const items = this.held.ships.filter(({ FleetID }) => FleetID === fleet).map(({ ShipID, ShipName, ShipClassID, ClassName }) => ({ value: ShipID, text: ClassName ? `${ShipName} · ${this.shipClassLabel(ClassName, ShipClassID)}` : ShipName }))

      return ship === null || this.ship ? items : [{ value: ship, text: this.shipName }, ...items]
    },

    // What each section says in place of its list, null with one: no fleet, or on a custom page a fleet or ship of its own that the save does not hold.
    emptyText() {
      const both = (text) => ({ weapons: text, defence: text })

      if (this.hosted && this.problem) return both(`The fleet or ship set for this section cannot be shown: ${this.problem.text}.`)
      if (this.subject.fleet !== null) return null
      if (!this.fleetItems.length) return both(this.noFleet)

      return this.hosted ? both('No fleet is picked. It is set in [[ui:Weapon Readiness]].') : { weapons: 'Pick a [[ui:Fleet]] to see which of its weapons can fire.', defence: 'Pick a [[ui:Fleet]] to see its point defence.' }
    },

    chips() {
      if (!this.ready || (this.hosted && this.problem)) return []
      const { fleet, ship } = this.subject

      return [
        { key: 'fleet', text: fleet === null ? 'No fleet' : this.fleetName, missing: !this.fleet },
        ...(fleet === null ? [] : [{ key: 'ship', text: ship === null ? 'All ships' : this.shipName, missing: ship !== null && !this.ship }]),
      ]
    },

    // The page on the fleet and ship of the section: those set for it on a custom page, if it has any, never the choice kept beside them. Null where the save does not have them.
    pageLink() {
      if (this.pinned) return this.problem ? null : linkTo.weaponReadiness(queryWeaponReadiness(this.sectionHost.pins))

      return linkTo.weaponReadiness(this.subject)
    },

    linkQuery() {
      return this.ready && !this.hosted ? this.pageLink.query : null
    },

    linkLabel() {
      return this.ready && this.subject.fleet !== null ? [this.fleetName, this.subject.ship !== null && this.shipName].filter(Boolean).join(', ') : ''
    },

    linkReady() {
      return this.listed && Boolean(this.linked)
    },
  },
  watch: {
    linkReady(ready) {
      if (ready) this.settleLink()
    },

    // A link is of the race and save it was opened in. A section's own fleet on a custom page is looked for in each.
    scope() {
      this.problem = null
      this.linked = null
      if (this.pinned) this.applyLink(this.sectionHost.pins)
    },
  },
  methods: {
    testDefence(ship, assumed) {
      return this.$store.dispatch('defenceTrial/open', { fleet: this.subject.fleet, ship: ship?.shipId ?? this.subject.ship, changes: ship ? replayAssignments(ship, assumed) : null })
    },

    pickFleet(fleet) {
      this.problem = null
      this.subject = { fleet: fleet || null, ship: null }
    },

    pickShip(ship) {
      this.problem = null
      this.subject = { fleet: this.subject.fleet, ship: ship || null }
    },

    applyLink(query) {
      const named = queryWeaponReadiness(query)

      // The page opened again from the navigation keeps the fleet it shows.
      if (!named) return
      this.problem = null
      this.linked = null
      if (named.problems.length) {
        this.problem = { kind: 'malformed', text: named.problems.join('; ') }
      } else {
        this.linked = { fleet: named.fleet, ship: named.ship }
        if (this.linkReady) this.settleLink()
      }
    },

    // Shows what a link names once the save can say whether the race has it, whole or not at all.
    settleLink() {
      const { fleet, ship } = this.linked

      this.linked = null
      this.problem = this.linkProblem(fleet, ship)
      if (!this.problem) this.setUnsaved('subject', { fleet, ship })
    },

    // Why the fleet and ship of a link cannot be shown, null where they can. A ship the save does not have and one of another race are told alike.
    linkProblem(fleet, ship) {
      const { fleets, ships } = this.held

      if (!fleets.some(({ FleetID }) => FleetID === fleet)) return { kind: 'fleet', text: `fleet ${fleet} is not a fleet of the race in this save` }
      if (ship === null) return null
      const own = ships.find(({ ShipID }) => ShipID === ship)

      if (!own) return { kind: 'ship', text: `ship ${ship} is not a ship of the race in this save` }

      return own.FleetID === fleet ? null : { kind: 'moved', text: `${own.ShipName} is not in the fleet of the link` }
    },
  },
  asyncComputed: {
    forces: {
      get: tracked('forces', async function () {
        const { database, savePath, generation, GameID, RaceID } = this

        if (!database || !GameID || !RaceID) return null
        const stamp = beginRead(this, 'forces')
        const { fleets, ships, dataVersion } = await loadFleetList(database, { GameID, RaceID })

        return Object.freeze({ stamp, savePath, generation, fleets, ships, dataVersion })
      }),
      default: null,
    },
  },
}
</script>

<style lang="scss">
.weapon-readiness-page {
  .weapon-readiness-page__sections > [class*='col-'] {
    padding-top: 0;
    padding-bottom: 0;
  }

  .weapon-readiness-page__fields {
    display: flex;
    flex-wrap: wrap;
    align-items: flex-start;
    gap: 8px 16px;
  }

  .weapon-readiness-page__field {
    flex: 1 1 260px;
    max-width: 28rem;
    min-width: 0;

    input:not(:focus) {
      text-overflow: ellipsis;
    }
  }
}
</style>
