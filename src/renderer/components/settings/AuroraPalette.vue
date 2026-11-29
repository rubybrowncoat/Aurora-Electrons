<template>
  <div class="aurora-palette" data-aurora-report :data-aurora-mode="report.mode">
    <div class="caption text--secondary" data-aurora-version>{{ versionText }}</div>

    <ul class="aurora-palette__counts caption" aria-label="Fields of the file by how they are taken">
      <li v-for="group in groups" :key="group.fit" :data-aurora-count="group.fit">{{ group.label }}: {{ count(group.entries.length) }}</li>
    </ul>

    <details v-for="group in shownGroups" :key="group.fit" class="aurora-palette__more" :open="group.open" :data-aurora-group="group.fit">
      <summary class="caption">{{ group.label }} ({{ count(group.entries.length) }}): {{ group.note }}</summary>
      <ul class="aurora-palette__list caption">
        <li v-for="entry in group.entries" :key="entry.field" :data-aurora-field="entry.field" :data-aurora-fit="entry.fit" :data-aurora-value="entry.value">
          <span v-if="isColor(entry.value)" class="aurora-palette__swatch" :style="{ backgroundColor: entry.value }" aria-hidden="true" />
          <span class="aurora-palette__path">{{ entry.field }}</span>
          <template v-if="entry.value"> {{ entry.value }}</template>
          <template v-if="entry.roles.length"> to <span class="aurora-palette__path">{{ entry.roles.join(', ') }}</span></template>
          <span v-if="entry.note" class="text--secondary">. {{ entry.note }}</span>
        </li>
      </ul>
    </details>

    <v-alert v-if="report.defaults.length" type="info" text dense class="mb-0" data-aurora-defaults>
      <div>{{ count(report.defaults.length) }} mapped {{ report.defaults.length === 1 ? 'colour is' : 'colours are' }} not read from the file and take the default the game draws without it.</div>
      <details class="aurora-palette__more">
        <summary>List the game's defaults used</summary>
        <ul class="aurora-palette__list">
          <li v-for="entry in report.defaults" :key="entry.field" :data-aurora-default="entry.field" :data-aurora-value="entry.value">
            <span class="aurora-palette__swatch" :style="{ backgroundColor: entry.value }" aria-hidden="true" />
            <span class="aurora-palette__path">{{ entry.field }}</span> {{ entry.value }} to <span class="aurora-palette__path">{{ entry.roles.join(', ') }}</span>
          </li>
        </ul>
      </details>
    </v-alert>
    <div v-if="report.omitted" class="caption">and {{ count(report.omitted) }} more fields not listed</div>
  </div>
</template>

<script>
import countFormat from '../../mixins/count-format'

// How each kind of field is listed: its label, what it means for the draft, and whether its list starts open.
const GROUPS = [
  { fit: 'imported', label: 'Taken as they are', note: 'the same meaning as the roles they fill.', open: true },
  { fit: 'lossy', label: 'Taken with a difference', note: 'the roles they fill draw a little more or less than the field does.', open: true },
  { fit: 'invalid', label: 'Unreadable', note: 'the game would refuse them too; a mapped one takes the game\'s default.', open: true },
  { fit: 'ignored', label: 'Not taken', note: 'another field gives the role, or the role draws more than the field.', open: false },
  { fit: 'unsupported', label: 'Unsupported', note: 'colours and settings of the game that nothing in the app draws.', open: false },
  { fit: 'unknown', label: 'Unknown', note: 'fields the game does not read either.', open: false },
  { fit: 'duplicate', label: 'Repeated', note: 'the game reads the first of a name only, and so does the import.', open: false },
]

// The fields of a chosen AuroraConfig.xml and what the import made of each (`report` of convertAuroraConfig in utilities/aurora-palette.js): the counts by kind, each kind's fields with the value read and the roles filled, and the game's defaults taken for the mapped colours the file lacks. Reads only; it changes nothing.
export default {
  name: 'AuroraPalette',
  mixins: [countFormat],
  props: {
    report: { type: Object, required: true },
  },
  computed: {
    groups() {
      return GROUPS.map((group) => ({ ...group, entries: this.report.fields.filter((entry) => entry.fit === group.fit) }))
    },

    shownGroups() {
      return this.groups.filter((group) => group.entries.length)
    },

    versionText() {
      return this.report.version === null ? 'The file declares no version, as the game writes none.' : `The file declares version ${this.report.version}.`
    },
  },
  methods: {
    isColor(value) {
      return typeof value === 'string' && /^#[0-9a-f]{6}$/i.test(value)
    },
  },
}
</script>

<style lang="scss" scoped>
.aurora-palette {
  display: flex;
  flex-direction: column;
  gap: 8px;
  min-width: 0;
  padding: 12px;
  border: 1px solid var(--ae-border);
  border-radius: 6px;
}

.aurora-palette__counts {
  display: flex;
  flex-wrap: wrap;
  gap: 4px 16px;
  margin: 0;
  padding: 0;
  list-style: none;
}

.aurora-palette__list {
  max-height: 240px;
  margin: 4px 0 0;
  padding-left: 20px;
  overflow: auto;
}

.aurora-palette__more summary {
  cursor: pointer;
}

.aurora-palette__path {
  font-family: monospace;
  word-break: break-all;
}

.aurora-palette__swatch {
  display: inline-block;
  width: 12px;
  height: 12px;
  margin-right: 4px;
  vertical-align: -1px;
  border: 1px solid var(--ae-border);
  border-radius: 2px;
}
</style>
