<template>
  <section class="config-conflict my-2" aria-label="Compare AuroraConfig.xml" data-config-conflict>
    <div class="config-actions">
      <strong>AuroraConfig.xml changed</strong>
      <v-spacer />
      <v-btn small outlined :disabled="locked" data-config-compare @click="compare">Compare again</v-btn>
      <v-btn small text :disabled="locked" data-config-save @click="$emit('save')">Save draft to library</v-btn>
      <v-btn v-if="review && !review.missing" small text :disabled="locked" data-config-reload @click="$emit('reload')">Reload disk</v-btn>
    </div>
    <div v-if="reading" role="status">Reading AuroraConfig.xml…</div>
    <div v-if="error" role="alert" class="error--text">{{ error }}</div>
    <template v-if="review">
      <div v-if="review.missing">AuroraConfig.xml is missing or empty. Keep the draft, then confirm file creation separately.</div>
      <div v-else-if="!rows.length">All settings match. The draft will use the comments and extensions on disk.</div>
      <template v-else>
        <div v-if="hasBase">Unopposed edits are selected. Choose between the draft and disk where both changed.</div>
        <div v-else class="config-actions">
          <span>No shared version. Choose which values to keep.</span>
          <v-btn small text :disabled="locked" data-config-all-draft @click="chooseAll('draft')">Use draft values</v-btn>
          <v-btn small text :disabled="locked" data-config-all-disk @click="chooseAll('disk')">Use disk values</v-btn>
        </div>
        <div class="config-scroll" tabindex="0" role="region" aria-label="Different Aurora settings">
          <table>
            <thead><tr><th>Setting</th><th v-if="hasBase">Last loaded</th><th>Draft</th><th>Disk</th><th>Keep</th></tr></thead>
            <tbody>
              <tr v-for="row in rows" :key="row.id" :data-config-field="row.id">
                <th scope="row">{{ row.label }}<span v-if="row.path[0] === 'colors' && row.key !== row.label" class="config-key">{{ row.key }}</span></th>
                <td v-for="side in columns" :key="side">
                  <span v-if="row.path[0] === 'colors' && row[side]" class="config-swatch" :style="{ backgroundColor: row[side] }" />
                  {{ row[side] === undefined ? 'Absent' : row[side] }}
                </td>
                <td>
                  <span v-if="row.draft === undefined">Disk extension</span>
                  <template v-else>
                    <label v-for="side in options" :key="side" class="config-choice">
                      <input v-model="row.choice" type="radio" :name="row.id" :value="side" :aria-label="row.label + ': ' + side" :disabled="locked">
                      {{ side === 'draft' ? 'Draft' : 'Disk' }}
                    </label>
                  </template>
                </td>
              </tr>
            </tbody>
          </table>
        </div>
      </template>
      <div class="config-actions">
        <span v-if="remaining" role="status">Choices remaining: {{ remaining }}</span>
        <span v-else>Only the draft will change. Applying to Aurora is separate.</span>
        <v-spacer />
        <v-btn small outlined :disabled="locked || !!remaining" data-config-preview @click="preview">Preview XML</v-btn>
        <v-btn small depressed color="primary" :disabled="locked || !result" data-config-accept @click="accept">Keep in draft</v-btn>
      </div>
      <pre v-if="result" class="config-scroll" tabindex="0" aria-label="Proposed AuroraConfig.xml" data-config-result>{{ result.xml }}</pre>
    </template>
  </section>
</template>

<script>
import { compareConfig, configBytes, equalTheme, parseConfig, resolveConfig, serializeConfig } from '../../utilities/atm/config'

export default {
  props: {
    files: { type: Object, required: true },
    theme: { type: Object, required: true },
    common: Boolean,
    busy: Boolean,
  },
  data() {
    return { review: null, reading: false, error: '', rows: [], result: null, hasBase: false, options: ['draft', 'disk'], revision: 0 }
  },
  computed: {
    locked() { return this.busy || this.reading },
    columns() { return this.hasBase ? ['base', ...this.options] : this.options },
    remaining() { return this.rows.filter((row) => !row.choice).length },
  },
  watch: {
    files: { immediate: true, handler: 'compare' },
    theme: 'prepare',
    common: 'prepare',
    rows: { deep: true, handler() { this.result = null } },
  },
  beforeDestroy() { this.revision++ },
  methods: {
    async compare() {
      const revision = ++this.revision
      this.review = this.result = null
      this.error = ''
      this.reading = true
      try {
        const review = await this.files.review()
        if (revision !== this.revision) return
        this.review = Object.freeze(review)
        this.prepare()
      } catch (error) {
        if (revision === this.revision) this.error = `Cannot compare AuroraConfig.xml. ${error.message} Check the file and try again.`
      } finally {
        if (revision === this.revision) this.reading = false
      }
    },
    prepare() {
      if (!this.review) return
      this.result = null
      const base = this.common && this.files.template?.theme
      this.hasBase = !!base
      this.rows = this.review.missing ? [] : compareConfig(this.theme, this.review.template.theme, base)
    },
    chooseAll(side) {
      for (const row of this.rows) if (row.draft !== undefined) row.choice = side
    },
    preview() {
      this.error = ''
      try {
        const { template, missing, bytes } = this.review
        const theme = missing ? this.theme : resolveConfig(template.theme, this.rows)
        const xml = !missing && equalTheme(theme, template.theme) ? new TextDecoder().decode(bytes) : serializeConfig(theme, template)
        parseConfig(configBytes(xml))
        this.result = { theme, xml }
      } catch (error) {
        this.error = error.message
      }
    },
    async accept() {
      const { review, result, revision, files } = this
      this.reading = true
      try {
        await files.recheck(review)
        if (revision !== this.revision || this.result !== result || this.busy || files !== this.files) return
        files.accept(review)
        this.$emit('resolved', { files, theme: result.theme, missing: review.missing })
      } catch (error) {
        if (revision !== this.revision) return
        this.review = this.result = null
        this.error = error.message
      } finally {
        if (revision === this.revision) this.reading = false
      }
    },
  },
}
</script>

<style scoped>
.config-conflict { font-size: calc(13px * var(--ae-font-scale)); border-block: 1px solid var(--ae-border); padding: 8px 0; display: grid; grid-template-columns: minmax(0, 1fr); gap: 8px; overflow-wrap: anywhere; }
.config-actions { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; }
.config-scroll { max-height: 32vh; overflow: auto; }
table { width: 100%; text-align: left; border-collapse: collapse; }
th, td { padding: 4px 8px; border-bottom: 1px solid var(--ae-border); }
th { font-weight: 500; }
thead th { position: sticky; top: 0; background: var(--ae-surface-alt); }
td, pre { font-family: var(--ae-mono); }
td { min-width: 10em; }
td:last-child { min-width: 12em; font-family: inherit; }
.config-key { display: block; font-weight: 400; }
.config-swatch { display: inline-block; vertical-align: middle; width: 1em; height: 1em; border: 1px solid var(--ae-border); }
.config-choice { display: inline-flex; gap: 4px; min-height: 28px; align-items: center; cursor: pointer; margin-right: 8px; }
.config-scroll:focus-visible, input:focus-visible { outline: 2px solid var(--ae-primary); }
.config-scroll:focus-visible { outline-offset: -2px; }
pre { white-space: pre-wrap; padding: 8px; background: var(--ae-surface-alt); }
</style>
