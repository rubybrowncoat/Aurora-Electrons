<template>
  <div class="mission-controls">
    <div class="mission-controls__field mission-controls__field--subject">
      <div class="caption text--secondary">Deploy<span v-if="subjectNote" class="warning--text ml-2" data-mission="subject-note">{{ subjectNote }}</span></div>
      <div class="mission-controls__pair">
        <v-btn-toggle :value="kind" mandatory dense aria-label="What to deploy" data-mission="kind" @change="(value) => (chosen = value)">
          <v-btn v-for="option in kinds" :key="option.value" :value="option.value" small :data-kind="option.value">{{ option.text }}</v-btn>
        </v-btn-toggle>
        <v-autocomplete :key="kind" :value="kind === subject.type && !lost ? subjectId : null" :items="items[kind]" :aria-label="picker.label" :placeholder="picker.placeholder" :no-data-text="picker.none" :prepend-inner-icon="picker.icon" dense outlined hide-details class="mission-controls__subject" data-mission="subject" @change="pickSubject" />
      </div>
    </div>
    <div class="mission-controls__field mission-controls__field--place">
      <div class="caption text--secondary">Start</div>
      <place-field v-if="!isFleet" label="Start" :item="places.from" :groups="groups" data-mission="from" @need="need" @pick="(item) => pick('from', item)" @clear="$emit('edit', { from: null })" />
      <div v-else class="mission-controls__fixed" data-mission="fleet-start">{{ fleetStart }}</div>
    </div>
    <div class="mission-controls__field mission-controls__field--goal">
      <div class="caption text--secondary mission-controls__caption">Mission<stop-adder v-if="stoppable" :groups="groups" @need="need" @pick="(item) => $emit('add-stop', item)" /></div>
      <div class="mission-controls__pair">
        <v-btn-toggle :value="mission.mode" mandatory dense aria-label="Destination or duration" data-mission="mode" @change="setMode">
          <v-btn value="route" small data-mode="route">Destination</v-btn>
          <v-btn value="days" small data-mode="days">Duration</v-btn>
        </v-btn-toggle>
        <place-field v-if="mission.mode === 'route'" label="Destination" :item="places.to" :groups="groups" class="mission-controls__place" data-mission="to" @need="need" @pick="(item) => pick('to', item)" @clear="$emit('edit', { to: null })" />
        <mission-number v-else :value="mission.days" name="Duration in days" suffix="days" :min="0" above :max="36500" class="mission-controls__days" data-mission="days" @change="(days) => $emit('edit', { days })" />
      </div>
    </div>
    <div class="mission-controls__field mission-controls__field--return">
      <div class="caption text--secondary">Return</div>
      <div class="mission-controls__pair">
        <v-select :value="back" :items="returns" aria-label="Return" dense outlined hide-details class="mission-controls__return" data-mission="return" @change="setReturn" />
        <place-field v-if="back === 'place'" label="Return to" :item="places.returnTo" :groups="groups" class="mission-controls__place" data-mission="return-place" @need="need" @pick="(item) => pick('returnTo', item)" @clear="$emit('edit', { returnTo: 'none' })" />
      </div>
      <div v-if="back === 'place' && !places.returnTo" class="caption text--secondary">No return is counted until a place is selected.</div>
    </div>
    <div class="mission-controls__field mission-controls__field--cruise">
      <div class="caption text--secondary">Cruise speed</div>
      <plan-number :value="cruisePercent" name="Cruise speed in percent of the top speed" suffix="% of top speed" :min="0" above :max="100" data-mission="cruise" @change="setCruise" />
    </div>
  </div>
</template>

<script>
import PlanNumber from '../class/PlanNumber.vue'
import MissionNumber from './mission-number'
import PlaceField from './PlaceField.vue'
import StopAdder from './StopAdder.vue'

const KINDS = Object.freeze([{ value: 'fleet', text: 'Fleet' }, { value: 'class', text: 'Class' }, { value: 'plan', text: 'Class plan' }])
const PICKERS = Object.freeze({
  fleet: { label: 'Fleet', placeholder: 'Select a fleet', none: 'The race has no fleet with ships.', icon: 'mdi-rocket-outline' },
  class: { label: 'Ship class', placeholder: 'Select a ship class', none: 'The race has no ship class.', icon: 'mdi-ferry' },
  plan: { label: 'Alternative of a class plan', placeholder: 'Select an alternative', none: 'No class plan is saved for the race.', icon: 'mdi-ship-wheel' },
})

const NO_SUBJECT = Object.freeze({ type: null })

// What flies, from where to where or for how long, how it comes back and how fast. `mission` is the page's draft with `subject` as it is flown; `items` has the choices of each kind of subject, `places` the places of the mission or null. Everything picked is emitted as an `edit` of the draft. Another kind of subject only changes the list until one of it is picked.
export default {
  name: 'MissionControls',
  components: { MissionNumber, PlaceField, PlanNumber, StopAdder },
  props: {
    mission: { type: Object, required: true },
    items: { type: Object, required: true },
    places: { type: Object, required: true },
    groups: { type: Array, required: true },
    fleetStart: { type: String, default: '' },
    subjectNote: { type: String, default: '' },
    // Whether the alternative the mission was on is gone, so that whatever is in its place can be selected.
    lost: { type: Boolean, default: false },
    // Whether the first stop can be added here. Further ones are added beside those that are set.
    stoppable: { type: Boolean, default: false },
  },
  data: () => ({ kinds: KINDS, chosen: null, returnsElsewhere: false }),
  computed: {
    subject() {
      return this.mission.subject || NO_SUBJECT
    },
    kind() {
      return this.chosen || this.subject.type || 'fleet'
    },
    picker() {
      return PICKERS[this.kind]
    },
    isFleet() {
      return this.subject.type === null || this.subject.type === 'fleet'
    },
    subjectId() {
      const { type, id, uuid, alternative } = this.subject

      return type === 'plan' ? `${uuid}#${alternative}` : id
    },
    returns() {
      const returns = [{ value: 'none', text: 'No return' }, { value: 'origin', text: 'Back to the start' }]

      return this.mission.mode === 'route' ? [...returns, { value: 'place', text: 'To another place' }] : returns
    },
    back() {
      const { returnTo } = this.mission

      return returnTo === 'none' || returnTo === 'origin' ? (this.returnsElsewhere && this.mission.mode === 'route' ? 'place' : returnTo) : 'place'
    },
    cruisePercent() {
      return Number((this.mission.cruise * 100).toPrecision(12))
    },
  },
  watch: {
    'mission.subject'() {
      this.chosen = null
    },
  },
  methods: {
    need(group) {
      this.$emit('need', group)
    },
    pick(part, item) {
      this.$emit('keep', item)
      this.$emit('edit', { [part]: item.key })
    },
    pickSubject(value) {
      if (value === null || value === undefined) return
      const { kind } = this

      this.chosen = null
      if (kind !== 'plan') this.$emit('edit', { subject: { type: kind, id: value } })
      else {
        const [uuid, alternative] = value.split('#')

        this.$emit('edit', { subject: { type: 'plan', uuid, alternative: Number(alternative) } })
      }
    },
    setMode(mode) {
      // A return to a place needs a route to it.
      this.$emit('edit', { mode, ...(mode === 'days' && this.back === 'place' ? { returnTo: 'none' } : {}) })
      this.returnsElsewhere = false
    },
    setReturn(value) {
      this.returnsElsewhere = value === 'place'
      this.$emit('edit', { returnTo: value === 'place' ? 'none' : value })
    },
    setCruise(percent) {
      this.$emit('edit', { cruise: percent / 100 })
    },
  },
}
</script>

<style lang="scss">
.mission-controls {
  display: flex;
  flex-wrap: wrap;
  align-items: flex-start;
  gap: 8px 16px;

  .mission-controls__field {
    min-width: 0;
  }

  .mission-controls__field > .caption:first-child {
    height: calc(20px * var(--ae-font-scale));
  }

  .mission-controls__caption {
    display: flex;
    align-items: center;
    gap: 8px;
  }

  .mission-controls__pair {
    display: flex;
    align-items: flex-start;
    gap: 8px;
  }

  .v-btn-toggle .v-btn,
  .place-field__button {
    height: var(--plan-control-height) !important;
  }

  .mission-controls__field--subject {
    flex: 1 1 calc(580px * var(--ae-font-scale));
    max-width: calc(760px * var(--ae-font-scale));
  }

  .mission-controls__field--place {
    flex: 1 1 calc(190px * var(--ae-font-scale));
    max-width: 260px;
  }

  .mission-controls__field--goal {
    flex: 1 1 calc(408px * var(--ae-font-scale));
    max-width: 520px;
  }

  .place-field__button .v-btn__content {
    flex-shrink: 1;
  }

  .mission-controls__field--return {
    flex: 0 1 auto;
  }

  .mission-controls__field--cruise {
    flex: 0 0 calc(196px * var(--ae-font-scale));
  }

  .mission-controls__subject,
  .mission-controls__place {
    flex: 1 1 160px;
    min-width: 0;
  }

  .mission-controls__subject input {
    text-overflow: ellipsis;
  }

  .mission-controls__field--return .mission-controls__place {
    flex: 0 1 calc(200px * var(--ae-font-scale));
    width: calc(200px * var(--ae-font-scale));
  }

  @media (min-width: 1900px) {
    .mission-controls__field--subject {
      flex-basis: calc(490px * var(--ae-font-scale));
    }
  }

  .mission-controls__days {
    flex: 0 1 160px;
  }

  .mission-controls__return {
    flex: 0 0 calc(190px * var(--ae-font-scale));
  }

  .mission-controls__fixed {
    display: flex;
    align-items: center;
    min-height: var(--plan-control-height);
  }
}
</style>
