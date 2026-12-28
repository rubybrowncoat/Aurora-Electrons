<template>
  <v-dialog :value="true" max-width="800" scrollable aria-label="Manual component" @input="!$event && $emit('close')">
    <v-card class="manual-editor">
      <v-card-title>{{ existing ? 'Edit component' : 'Add component' }}</v-card-title>
      <v-card-text>
        <form ref="form" novalidate @submit.prevent="apply">
          <div class="manual-editor__fields">
            <v-text-field ref="name" v-model="draft.name" label="Component name" aria-label="Component name" class="manual-editor__wide" :error-messages="errors.name" autofocus dense outlined hide-details="auto" />
            <v-autocomplete :value="draft.typeId" :items="types" label="Component type" aria-label="Component type" placeholder="Unspecified" class="manual-editor__wide" :error-messages="errors.typeId" clearable dense outlined hide-details="auto" @change="setType" />
            <v-text-field v-model="draft.count" label="Count" aria-label="Count" inputmode="numeric" :error-messages="errors.count" dense outlined hide-details="auto" />
            <v-text-field v-model="draft.size" label="Size each" aria-label="Size each" inputmode="decimal" :error-messages="errors.size" dense outlined hide-details="auto" />
            <v-select v-model="draft.unit" label="Size unit" aria-label="Size unit" :items="units" :error-messages="errors.unit" dense outlined hide-details="auto" />
            <v-select v-model="draft.military" :items="classifications" label="Classification" aria-label="Classification" :error-messages="errors.military" dense outlined hide-details="auto" />
          </div>
          <div class="subtitle-2 mt-4 text--primary">Per component</div>
          <div class="caption mb-3">Leave unknown figures blank. Enter 0 for none.</div>
          <div class="manual-editor__fields">
            <v-text-field v-model="draft.cost" label="Cost" aria-label="Cost in BP" suffix="BP" inputmode="decimal" :error-messages="errors.cost" dense outlined hide-details="auto" />
            <v-text-field v-model="draft.crew" label="Crew" aria-label="Crew" inputmode="numeric" :error-messages="errors.crew" dense outlined hide-details="auto" />
            <v-text-field v-model="draft.powerDemand" label="Power per shot" aria-label="Power per shot" class="manual-editor__wide" inputmode="decimal" :error-messages="errors.powerDemand" dense outlined hide-details="auto" />
          </div>
          <div class="d-flex align-center flex-wrap mt-4 mb-3">
            <span class="subtitle-2 text--primary mr-3">Minerals per component</span>
            <v-btn small text type="button" @click="fillBlanks">Set blank minerals to 0</v-btn>
          </div>
          <div class="manual-editor__fields">
            <v-text-field v-for="mineral in minerals" :key="mineral" v-model="draft.minerals[mineral]" :label="mineral" :aria-label="mineral" inputmode="decimal" :error-messages="errors[mineral]" dense outlined hide-details="auto" />
          </div>
          <div v-if="problem" class="error--text mt-3" role="alert">{{ problem }}</div>
          <button type="submit" hidden>Apply</button>
        </form>
      </v-card-text>
      <v-divider />
      <v-card-actions class="px-6 py-3">
        <v-spacer />
        <v-btn text @click="$emit('close')">Cancel</v-btn>
        <v-btn color="primary" depressed @click="apply">{{ existing ? 'Apply changes' : 'Add component' }}</v-btn>
      </v-card-actions>
    </v-card>
  </v-dialog>
</template>

<script>
import { COMPONENT_TYPES } from '../../utilities/design-data'
import { MANUAL_MINERALS, blankManualRow, readManualRow } from '../../utilities/manual-components'

export default {
  props: {
    existing: { type: Object, default: null },
    types: { type: Array, required: true },
    problem: { type: String, default: '' },
  },
  data() {
    return {
      draft: this.existing ? { ...this.existing, minerals: { ...this.existing.minerals } } : blankManualRow(globalThis.crypto.randomUUID()),
      submitted: false,
      minerals: MANUAL_MINERALS,
      classifications: [{ text: 'Unspecified', value: null }, { text: 'Military', value: true }, { text: 'Commercial', value: false }],
      units: [{ text: 'HS', value: 'hs' }, { text: 'MSP', value: 'msp' }],
    }
  },
  computed: {
    validation() {
      return readManualRow(this.draft)
    },
    errors() {
      return this.submitted ? this.validation.errors : {}
    },
  },
  methods: {
    setType(id) {
      this.draft.typeId = id ?? null
      if (!this.draft.size) this.draft.unit = COMPONENT_TYPES[id]?.sizeFamily || 'hs'
    },
    fillBlanks() {
      for (const mineral of this.minerals) {
        if (!String(this.draft.minerals[mineral] ?? '').trim()) this.draft.minerals[mineral] = 0
      }
    },
    apply() {
      this.submitted = true
      if (!this.validation.row) {
        this.$nextTick(() => this.$refs.form.querySelector('.v-input.error--text input')?.focus())
        return
      }
      this.$emit('apply', this.validation.row)
    },
  },
}
</script>

<style scoped>
.manual-editor__fields {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: 16px;
  padding-top: 4px;
}
.manual-editor__wide {
  grid-column: span 2;
}
@media (max-width: 760px) {
  .manual-editor__fields {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
}
</style>
