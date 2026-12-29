<template>
  <div class="plan-alternatives">
    <div class="plan-alternatives__choices" role="group" aria-label="Fits to compare">
      <button v-for="fit in fits" :key="fit.key" type="button" class="plan-alternatives__choice" :aria-pressed="String(fit.key === selected)" :data-fit-choice="fit.key" @click="$emit('select', fit.key)">
        <span class="plan-alternatives__name">{{ fit.name }}</span>
        <span class="caption text--secondary"><template v-if="fit.saved"><v-icon x-small class="mr-1" aria-hidden="true">mdi-lock-outline</v-icon><span class="d-sr-only">Saved class, read-only. </span></template>{{ noteOf(fit) }}</span>
      </button>
    </div>
    <div class="plan-alternatives__tools">
      <v-text-field v-if="!current.saved" :key="current.key" :value="current.name" label="Name of the alternative" aria-label="Name of the alternative" :error-messages="nameError" :maxlength="nameLength" dense outlined hide-details="auto" class="plan-alternatives__rename" data-plan-field="name" @input="rename" />
      <v-btn outlined :disabled="full" :aria-label="`Copy ${current.name} as an alternative`" data-plan-action="copy" @click="edit('copy')"><v-icon small left>mdi-content-copy</v-icon>{{ current.saved ? 'Copy to edit' : 'Copy' }}</v-btn>
      <v-btn v-if="!current.saved" outlined :disabled="alone" :aria-label="`Remove ${current.name}`" data-plan-action="remove" @click="edit('remove')"><v-icon small left>mdi-close</v-icon>Remove</v-btn>
    </div>
  </div>
</template>

<script>
import countFormat from '../../../mixins/count-format'
import { FIGURES, shownFigure } from '../../../utilities/class-plan-view'
import { MAX_PLANS, PLAN_NAME_LENGTH } from '../../../utilities/class-plans'

// The saved class and its alternatives as one row of choices, with what can be done to the one selected.
export default {
  name: 'PlanAlternatives',
  mixins: [countFormat],
  props: {
    fits: { type: Array, required: true },
    selected: { type: String, required: true },
  },
  data: () => ({ nameLength: PLAN_NAME_LENGTH, nameError: '' }),
  computed: {
    current() {
      return this.fits.find(({ key }) => key === this.selected) || this.fits[0]
    },
    made() {
      return this.fits.filter(({ saved }) => !saved).length
    },
    full() {
      return this.made >= MAX_PLANS
    },
    alone() {
      return this.made < 2
    },
  },
  watch: {
    selected() {
      this.nameError = ''
    },
  },
  methods: {
    // The control used can be out of reach once the row has changed, so the focus goes to the fit now selected.
    edit(action) {
      this.$emit(action, this.current.key)
      this.$nextTick(() => this.$el.querySelector('[aria-pressed="true"]').focus())
    },
    noteOf({ evaluation }) {
      const tons = shownFigure(evaluation, FIGURES.tons)
      const speed = shownFigure(evaluation, FIGURES.speedKmS)

      return tons === null ? 'Not worked out' : `${this.count(tons)} t · ${this.count(speed)} km/s`
    },
    rename(text) {
      const name = String(text || '').trim()

      this.nameError = name ? '' : 'Enter a name.'
      if (name) this.$emit('rename', { key: this.current.key, name })
    },
  },
}
</script>

<style lang="scss">
.plan-alternatives {
  display: flex;
  flex-wrap: wrap;
  align-items: flex-start;
  gap: 12px 24px;
}

.plan-alternatives__choices {
  display: flex;
  flex: 1 1 600px;
  min-width: 0;
  flex-wrap: wrap;
  gap: 8px;
}

.plan-alternatives__choice {
  display: flex;
  flex: 1 1 0;
  flex-direction: column;
  min-width: 144px;
  max-width: 220px;
  padding: 6px 10px;
  border: 1px solid var(--ae-border);
  border-radius: 4px;
  background: transparent;
  color: inherit;
  font: inherit;
  text-align: left;

  &:hover {
    background: var(--ae-row-hover, transparent);
  }

  &[aria-pressed='true'] {
    border-color: var(--ae-primary);
    background: var(--ae-row-selected);
    box-shadow: inset 0 0 0 1px var(--ae-primary);
  }

  &:focus-visible {
    outline: 2px solid var(--ae-primary);
    outline-offset: 2px;
  }

  > span {
    overflow: hidden;
    max-width: 100%;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
}

.plan-alternatives__name {
  font-weight: 500;
}

.plan-alternatives__tools {
  display: flex;
  flex-wrap: wrap;
  align-items: flex-start;
  gap: 8px;

  .v-btn {
    height: 40px !important;
  }
}

.plan-alternatives__rename {
  flex: 1 1 280px;
  width: 280px;

  input {
    text-overflow: ellipsis;
  }
}
</style>
