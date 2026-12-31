<template>
  <div class="combat-source">
    <div class="combat-source__row">
      <v-select :value="origin" :items="origins" label="Class source" dense outlined hide-details data-combat-origin @change="changeOrigin" />
      <v-autocomplete :value="classId" :items="choices" item-value="id" :item-text="classLabel" :loading="loading" :disabled="waiting" :no-data-text="emptyText" label="Ship class" dense outlined hide-details clearable data-combat-class @change="selectClass" />
      <template v-if="source && !source.pending">
        <span v-if="origin === 'observed'" class="caption">First detected: {{ date(source.firstDetected) }}</span>
        <span class="caption">Imported: {{ date(source.importedAt) }}</span>
        <v-btn small text @click="download">Export class JSON</v-btn>
      </template>
    </div>
    <div v-if="failed" class="caption" role="alert">Class data unavailable. <v-btn small text @click="reload(source)">Retry</v-btn></div>
    <div v-else-if="waiting" class="caption" role="status">Checking the campaign and branch. <v-btn small text @click="reload(null)">Clear class</v-btn></div>
    <template v-else-if="source && !source.pending">
      <div class="combat-source__row">
        <div v-for="(field, key) in source.fields" :key="key" class="combat-source__field">
          <v-select v-if="key === 'noArmour'" :value="field.value" :items="armourOptions" :disabled="origin === 'observed'" :label="labels[key]" :data-combat-field="key" dense outlined hide-details @change="edit(key, $event)" />
          <v-text-field v-else :value="draft[key]" type="number" min="0" :step="key === 'width' || key === 'thickness' ? 1 : 'any'" :label="labels[key]" :error="field.value === null && !!draft[key]" :data-combat-field="key" dense outlined hide-details clearable @input="edit(key, $event)" />
          <div class="caption">{{ provenance[field.origin] }}<span v-if="field.edited && field.original !== null"> ({{ original(key, field.original) }})</span><span v-if="field.importedAt !== source.importedAt"> · Imported {{ date(field.importedAt) }}</span></div>
        </div>
      </div>
      <div v-if="purpose === 'armour'" class="caption">
        <span v-if="origin === 'observed'">Armour is assumed. Enter both grid dimensions.</span>
        Enter the current shield strength, or 0 for no shields.
      </div>
      <div v-else-if="purpose === 'missile' && source.values.jammer === null" class="caption">Enter a missile jammer strength, or 0 to assume none.</div>
    </template>
  </div>
</template>

<script>
import { mapGetters } from 'vuex'
import classLabels from '../../mixins/ship-class-label'
import { gameTime } from '../../utilities/aurora'
import { createClassInput } from '../../utilities/class-inputs'
import { combatChoices, editCombatClass, pendingClass, projectCombatClass, startCombatClass } from '../../utilities/combat-class-source'
import { downloadText } from '../../utilities/download'

export default {
  name: 'CombatClassInput',
  mixins: [classLabels],
  props: {
    purpose: { type: String, required: true, validator: (value) => ['armour', 'missile', 'sensor'].includes(value) },
    value: { type: Object, default: null },
  },
  data() {
    return {
      origins: [{ value: 'own', text: 'Own class' }, { value: 'observed', text: 'Observed alien class' }],
      armourOptions: [{ value: false, text: 'Armoured' }, { value: true, text: 'Unarmoured' }],
      labels: { width: 'Columns', thickness: 'Layers', noArmour: 'Armour', sizeHS: 'Size (HS)', shields: 'Current shields', speed: 'Speed (km/s)', jammer: 'Missile jammer', tons: 'Size (t)' },
      provenance: { own: 'Own class', observed: 'Observed', assumed: 'Assumed', unknown: 'Unknown' },
      origin: 'own',
      scopeGeneration: 0,
      classId: null,
      choices: [],
      draft: {},
      source: null,
      loading: false,
      waiting: false,
      failed: false,
    }
  },
  computed: {
    ...mapGetters(['database', 'GameID', 'RaceID', 'GameTime', 'StartYear']),
    emptyText() {
      return this.loading ? 'Reading classes' : this.origin === 'observed' ? 'No matching alien class observed.' : 'No matching class.'
    },
  },
  watch: {
    purpose() {
      this.reload(null)
    },
    value(value) {
      if (value !== this.source) this.reload(value)
    },
  },
  created() {
    this.side = createClassInput(this)
    this.stopWatching = this.$store.watch(({ database, GameID, RaceID, config, freshness }, getters) => {
      const campaign = getters['history/campaign']

      return { database, GameID, RaceID, spy: config.get('spyNPR', false) === true, generation: freshness.generation, campaignId: campaign?.campaignId || null, branchId: campaign?.branchId || null }
    }, (scope, previous) => {
      if (previous && Object.keys(scope).every((key) => scope[key] === previous[key])) return

      this.scope = scope
      this.reload(previous ? this.source : this.value)
    }, { immediate: true, sync: true })
  },
  beforeDestroy() {
    this.stopWatching()
    this.scopeGeneration++
    this.side.clear()
  },
  methods: {
    classLabel({ name, id }) {
      const label = this.origin === 'own' ? this.shipClassLabel(name, id) : this.alienClassLabel(name, id)

      return `${label || 'Class'} · ${id}`
    },
    date(seconds) {
      return Number.isFinite(seconds) ? gameTime(this.StartYear, seconds).format('YYYY-MM-DD') : 'Unknown'
    },
    original(key, value) {
      return key === 'noArmour' ? (value ? 'was unarmoured' : 'was armoured') : `was ${value}`
    },
    publish(source) {
      this.source = source
      this.$emit('input', source)
    },
    changeOrigin(origin) {
      this.origin = origin
      this.reload(null)
    },
    async reload(previous) {
      const generation = ++this.scopeGeneration
      const pending = pendingClass(previous, this.scope, this.purpose)

      this.side.clear()
      this.choices = []
      this.classId = pending?.classId ?? null
      this.origin = pending?.origin || this.origin
      this.waiting = !!pending && !this.scope.campaignId
      this.failed = false
      this.loading = !this.waiting
      this.publish(pending)
      if (this.waiting) return

      try {
        const choices = await combatChoices(this.scope, this.origin)

        if (generation !== this.scopeGeneration) return
        this.choices = choices
        this.loading = false
        if (pending) this.selectClass(pending.classId, pending)
      } catch (error) {
        if (generation === this.scopeGeneration) this.unavailable(error)
      }
    },
    async selectClass(id, pending = null) {
      const generation = ++this.scopeGeneration
      const choice = this.choices.find((item) => item.id === id)

      this.side.clear()
      this.failed = false
      this.loading = !!choice
      this.classId = choice ? id : null
      this.publish(choice ? pending || startCombatClass(this.purpose, this.scope, this.origin, id) : null)
      if (!choice) return

      try {
        const input = this.origin === 'own' ? await this.side.loadOwn(id) : await this.side.loadObserved(id)

        if (generation !== this.scopeGeneration) return
        const source = projectCombatClass(this.purpose, { ...this.scope, GameTime: this.GameTime }, input, choice, pending)

        this.loading = false
        this.failed = !source
        this.draft = { ...source?.values }
        this.publish(source)
      } catch (error) {
        if (generation === this.scopeGeneration) this.unavailable(error)
      }
    },
    unavailable(error) {
      console.warn('Could not read the class data', error)
      this.failed = true
      this.loading = false
    },
    edit(key, raw) {
      this.draft[key] = raw
      this.publish(editCombatClass(this.source, key, raw))
    },
    download() {
      downloadText(JSON.stringify(this.source, null, 2), `class-${this.purpose}-${this.origin}-${this.classId}.json`)
    },
  },
}
</script>

<style scoped>
.combat-source__row {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
  margin: 8px 0;
}
.combat-source__row > .v-select {
  flex: 0 1 224px;
  min-width: 0;
}
.combat-source__row > .v-autocomplete {
  flex: 1 1 256px;
}
.combat-source__field {
  flex: 1 1 152px;
  min-width: 0;
}
</style>
