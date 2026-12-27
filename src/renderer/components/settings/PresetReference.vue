<template>
  <section class="reference" :data-preset-reference="appearance.id" :aria-label="`${appearance.name}: reference and changes`">
    <div class="reference__head">
      <span class="body-2 font-weight-medium">{{ reference.sample ? reference.sample.name : appearance.name }}</span>
      <span class="caption text--secondary">{{ reference.sample ? reference.sample.caption : `version ${appearance.version}` }}</span>
    </div>
    <div class="body-2">{{ reference.title }}. {{ reference.summary }}</div>

    <div class="reference__label caption text--secondary">Reference values</div>
    <ul class="reference__roles">
      <li v-for="role in reference.roles" :key="role.role" class="reference__role">
        <span class="reference__swatch" :style="{ backgroundColor: role.value }" aria-hidden="true" />
        <span><span class="font-weight-medium">{{ role.role }}</span> <code>{{ role.value }}</code><span class="text--secondary"> · {{ role.maps }}</span></span>
      </li>
    </ul>

    <div class="reference__label caption text--secondary">What the adaptation changes</div>
    <ul class="reference__list">
      <li v-for="item in reference.modifications" :key="item">{{ item }}</li>
    </ul>

    <details v-if="reference.fields" class="reference__fields caption">
      <summary>Native colour fields and adjustments</summary>
      <ul class="reference__list">
        <li v-for="entry in reference.fields" :key="entry.field" class="reference__field">
          <strong>{{ entry.field }}</strong>
          <span><code>{{ entry.value }}</code><template v-if="entry.value !== entry.color"> → <code>{{ entry.color }}</code></template></span>
          <span>{{ entry.roles.length ? entry.roles.join(', ') : 'Not used' }}<span v-if="entry.why" class="text--secondary"> · {{ entry.why }}</span></span>
        </li>
      </ul>
      <details class="mt-2">
        <summary>Fields without a preset role ({{ reference.unsupported.length }})</summary>
        <p class="mb-1">Other native colours have no matching role. The preset leaves the typeface, button styles and event history unchanged.</p>
        <ul class="reference__list reference__unsupported text--secondary">
          <li v-for="field in reference.unsupported" :key="field">{{ field }}</li>
        </ul>
      </details>
    </details>

    <template v-if="reference.compatibility">
      <div class="reference__label caption text--secondary">{{ reference.compatibility.title }}</div>
      <div class="body-2" data-preset-compatibility><span class="font-weight-medium">{{ reference.compatibility.status }}.</span> {{ reference.compatibility.text }}</div>
    </template>

    <div class="reference__label caption text--secondary">Provenance</div>
    <div v-if="reference.sample" class="caption">
      <external-link :href="source.repository">{{ source.name }}</external-link> · {{ source.author }} · <code>{{ source.revision.slice(0, 7) }}</code>. {{ source.inspected }} {{ source.note }} {{ source.copied }} {{ source.license }}.
    </div>
    <div v-else class="caption">
      Inspired by the <external-link :href="source.repository">{{ source.name }}</external-link> by {{ source.author }}, revision <code>{{ source.revision.slice(0, 7) }}</code> of {{ source.revisionDate }}. License: {{ source.license }}. {{ source.inspected }} {{ source.copied }} {{ source.note }} <ui-prose text="The notice is in [[ui:About]], under [[ui:Credits]]." />
    </div>
  </section>
</template>

<script>
import ExternalLink from '../ExternalLink.vue'
import UiProse from '../help/UiProse.vue'

// The explanation of a preset that adapts a reference: what it looks like, which reference values it takes and where it puts them, what the adaptation changes and where the reference comes from. `appearance` is a resolved appearance with a `reference` (`resolveAppearance`); everything shown is that preset's own metadata, so nothing here is written twice.
export default {
  name: 'PresetReference',
  components: { ExternalLink, UiProse },
  props: {
    appearance: { type: Object, required: true },
  },
  computed: {
    reference() {
      return this.appearance.reference
    },

    source() {
      return this.appearance.reference.source
    },
  },
}
</script>

<style lang="scss" scoped>
.reference {
  display: flex;
  flex-direction: column;
  gap: 6px;
  padding: 12px;
  border: 1px solid var(--ae-border);
  border-radius: 6px;
}

.reference__head {
  display: flex;
  align-items: baseline;
  flex-wrap: wrap;
  gap: 4px 8px;
}

.reference__fields {
  overflow-wrap: anywhere;

  summary {
    color: var(--ae-primary);
    cursor: pointer;
    padding: 4px 0;
  }
}

.reference__field {
  display: grid;
  grid-template-columns: minmax(16em, 1fr) 12em 3fr;
  column-gap: 12px;

  @media (max-width: 900px) {
    grid-template-columns: 1fr;
  }
}

.reference__unsupported {
  column-width: 20em;

  li {
    break-inside: avoid;
  }
}

.reference__label {
  margin-top: 6px;
}

.reference__roles,
.reference__list {
  margin: 0;
  padding: 0;
  list-style: none;
}

.reference__roles {
  display: flex;
  flex-direction: column;
  gap: 4px;
}

.reference__role {
  display: flex;
  align-items: flex-start;
  gap: 8px;
  font-size: calc(13px * var(--ae-font-scale));
}

.reference__swatch {
  flex: none;
  width: 16px;
  height: 16px;
  margin-top: 2px;
  border: 1px solid var(--ae-ink);
  border-radius: 3px;
}

.reference__list {
  font-size: calc(13px * var(--ae-font-scale));

  li + li {
    margin-top: 4px;
  }
}
</style>
