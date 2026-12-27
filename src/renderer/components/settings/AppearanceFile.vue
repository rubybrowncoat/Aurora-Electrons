<template>
  <div class="appearance-file" :data-appearance-details="kept ? 'kept' : 'draft'">
    <div ref="contrast" class="contrast" tabindex="-1">
      <div v-if="$slots.default" class="review-actions"><slot /></div>
      <div v-if="report.blocking.length" role="alert" data-appearance-blocking>
        <strong>Application blocked.</strong> Page text must reach 3:1. Acknowledgement cannot override this limit.
        <div v-for="finding in report.blocking" :key="finding.path">{{ finding.label }}: {{ ratioText(finding.ratio) }}:1</div>
      </div>
      <div v-if="report.findings.length" data-appearance-findings>
        <div class="appearance-file__head">
          <span><span data-appearance-count>{{ count(report.findings.length) }}</span> of {{ count(report.checked) }} contrasts below target{{ report.blocking.length ? '' : ' · acknowledgement required before applying' }}</span>
          <button v-if="editable && repairable" type="button" class="adjust" :disabled="disabled" data-suggest-all @click="$emit('suggest', null)">Suggest repairs</button>
        </div>
        <ul class="appearance-file__list findings">
          <li v-for="group in shownGroups" :key="group.label">
            <div class="finding">
              <span><span data-appearance-finding>{{ group.label }}</span><template v-if="group.state && !group.label.includes(group.state)"> · {{ group.state }}</template></span>
              <span class="pair"><span class="sample" :style="{ backgroundColor: group.surface }"><span :style="{ backgroundColor: group.foreground }" /></span>{{ group.foreground }} on {{ group.surface }}</span>
              <span>{{ ratioText(group.ratio) }}:1 · needs {{ group.minimum }}:1</span>
              <button v-if="editable && group.suggest" type="button" class="adjust" :disabled="disabled" :data-suggest-ink="group.path" @click="$emit('suggest', group.path)">Suggest repair</button>
            </div>
            <contrast-sources :finding="group" :editable="editable" :disabled="disabled" @locate="$emit('locate', $event)" />
            <details v-if="group.more.length">
              <summary>{{ count(group.more.length) }} other {{ group.more.length === 1 ? 'use' : 'uses' }}</summary>
              <div v-for="(use, index) in group.more" :key="index" class="other-use">
                <span class="pair"><span class="sample" :style="{ backgroundColor: use.surface }"><span :style="{ backgroundColor: use.foreground }" /></span>{{ use.foreground }} on {{ use.surface }}</span>
                <template v-if="use.state">{{ use.state }} · </template>{{ ratioText(use.ratio) }}:1 · needs {{ use.minimum }}:1
                <contrast-sources :finding="use" :editable="editable" :disabled="disabled" @locate="$emit('locate', $event)" />
              </div>
            </details>
          </li>
        </ul>
        <button v-if="groups.length > limit" type="button" class="adjust" :aria-expanded="String(expanded)" @click="expanded = !expanded">{{ expanded ? 'Show summary' : `Show all ${count(groups.length)} groups` }}</button>
      </div>
      <div v-else data-appearance-pass>All {{ count(report.checked) }} measured contrasts pass.</div>
    </div>

    <details class="appearance-file__more" :open="!editable">
      <summary><span data-appearance-name>{{ appearance.name }}</span> · {{ appearance.mode === 'dark' ? 'Dark mode' : 'Light mode' }} · {{ kept ? 'kept in settings' : 'draft' }}</summary>
      <div v-if="file.description" class="caption" data-appearance-description>{{ file.description }}</div>
      <div v-if="file.author" class="caption text--secondary" data-appearance-author>Author: {{ file.author }}</div>
      <ul class="appearance-file__facts caption text--secondary">
        <li data-appearance-base>{{ baseText }}</li>
        <li v-if="originText" data-appearance-origin>{{ originText }}</li>
        <li v-if="referenceText" data-appearance-reference>{{ referenceText }}</li>
        <li data-appearance-font><ui-prose :text="fontText" /> <v-btn v-if="usable" x-small text color="primary" data-appearance-use-font @click="$emit('use-font', file.font.choice)">Preview {{ file.font.family }}</v-btn></li>
      </ul>
      <v-alert v-if="notice" type="warning" text dense class="mb-0" data-appearance-font-notice>{{ notice }}</v-alert>
      <div class="caption" data-appearance-defaults>
        <details v-if="file.defaults.length" class="appearance-file__more">
          <summary>{{ count(file.defaults.length) }} of {{ count(total) }} roles inherited from {{ baseName }}</summary>
          <ul class="appearance-file__list">
            <li v-for="item in file.defaults" :key="item.path">
              <span v-if="isColor(item.value)" class="appearance-file__swatch" :style="{ backgroundColor: item.value }" aria-hidden="true" />
              <span class="appearance-file__path">{{ item.path }}</span> {{ valueText(item.value) }}
            </li>
          </ul>
        </details>
        <template v-else>Every role is in the file; no default is used.</template>
      </div>
    </details>

    <div class="caption text--secondary" data-guide-notice><ui-prose text="Measured here: text, graphics, table row washes, filled chips and the nine chart slots, with the checks the built-in presets are held to. The colour-vision simulation, the [[ui:Galaxy Map]]'s menu and the stylesheet's own rules are not measured for a file." /></div>
  </div>
</template>

<script>
import UiProse from '../help/UiProse.vue'
import countFormat from '../../mixins/count-format'
import { ROLE_PATHS, fontNotice } from '../../utilities/appearance-file'
import { fontInForce } from '../../utilities/appearance-font'
import { resolveAppearance } from '../../utilities/appearance'
import { parseLabelRefs } from '../../utilities/label-ref'
import ContrastSources from './ContrastSources.vue'

const SHOWN_GROUPS = 12

// What the imported appearance file says besides its colours, and how its colours measure: the kind of base it fills omitted roles from, the roles it did fill in, where it says it came from, the font it names and the contrast findings. `entry` is `{ appearance, report }` of `importedAppearances()`; `kept` says it is the one kept in the settings and not a draft. Reads only; it changes nothing.
export default {
  name: 'AppearanceFile',
  components: { ContrastSources, UiProse },
  mixins: [countFormat],
  props: {
    entry: { type: Object, required: true },
    editable: Boolean,
    transferring: Boolean,
    disabled: Boolean,
    kept: { type: Boolean, default: false },
  },
  data() {
    return { expanded: false, limit: SHOWN_GROUPS }
  },
  computed: {
    appearance() {
      return this.entry.appearance
    },

    file() {
      return this.appearance.file
    },

    report() {
      return this.entry.report
    },

    // The roles an appearance has: every role of the file format, the optional link line only when it has one.
    total() {
      return ROLE_PATHS.filter((path) => path.split('.').reduce((value, key) => (value === undefined ? undefined : value[key]), this.appearance) !== undefined).length
    },

    baseName() {
      return resolveAppearance(this.file.base.id).name
    },

    baseText() {
      return this.file.base.explicit ? `Base: ${this.baseName}, named by the file; roles the file leaves out take its values.` : `Base: ${this.baseName}, the baseline of the ${this.appearance.mode} mode, since the file names none; roles the file leaves out take its values.`
    },

    originText() {
      const { provenance } = this.file

      if (!provenance) {
        return ''
      }

      const origin = provenance.origin ? `${provenance.origin.kind === 'built-in' ? 'the built-in appearance' : 'an imported appearance'} ${provenance.origin.name || provenance.origin.id || ''}${provenance.origin.version === undefined ? '' : `, version ${provenance.origin.version}`}` : ''
      const parts = [provenance.app ? `written by ${provenance.app}` : '', provenance.exportedAt ? `at ${provenance.exportedAt}` : '', origin ? `from ${origin}` : ''].filter(Boolean)

      return parts.length ? `Provenance: ${parts.join(' ')}.` : ''
    },

    referenceText() {
      const reference = this.file.provenance && this.file.provenance.reference

      if (!reference) {
        return ''
      }

      const { source = {} } = reference
      const parts = [source.name, source.author ? `by ${source.author}` : '', source.license, source.revision ? `revision ${source.revision}` : '', source.revisionDate].filter(Boolean)

      return `Reference carried by the file: ${[reference.title, parts.join(', ')].filter(Boolean).join(', ')}. This is a note of attribution; nothing is downloaded from it.`
    },

    fontText() {
      const { family, explicit, supported } = this.file.font

      if (!explicit) {
        return 'Font: none named, so the typeface in force is kept.'
      }

      return supported ? [{ text: `Font: ${family}, one of the typefaces offered under ` }, ...parseLabelRefs('[[ui:Typeface and text size]]. Applying the file does not change the typeface in force.')] : [{ text: `Font: ${family}.` }]
    },

    // A typeface the file names that is offered, and not the one in force already: the preview button.
    usable() {
      const { explicit, choice } = this.file.font

      return !this.transferring && explicit && choice !== null && choice !== fontInForce().family
    },

    notice() {
      return fontNotice(this.file.font)
    },

    // The measurements under their minimum, one entry per place (a label), the worst first.
    groups() {
      const found = new Map()

      for (const finding of this.report.findings) {
        if (!found.has(finding.label)) found.set(finding.label, [])
        found.get(finding.label).push(finding)
      }
      const worstFirst = (a, b) => a.ratio - b.ratio
      const offered = new Set()
      return [...found.values()].map((uses) => {
        const [first, ...more] = uses.sort(worstFirst)
        return { ...first, more }
      }).sort(worstFirst).map((group) => {
        group.suggest = group.path && !offered.has(group.path)
        offered.add(group.path)
        return group
      })
    },

    repairable() {
      return this.groups.some((group) => group.suggest)
    },

    shownGroups() {
      return this.expanded ? this.groups : this.groups.slice(0, SHOWN_GROUPS)
    },
  },
  methods: {
    reveal() {
      this.$refs.contrast.focus({ preventScroll: true })
      this.$refs.contrast.scrollIntoView({ block: 'center' })
    },
    isColor(value) {
      return typeof value === 'string' && /^(#|rgb)/i.test(value)
    },

    valueText(value) {
      return Array.isArray(value) ? value.join(' ') : String(value)
    },

    ratioText(value) {
      return (Math.floor(value * 100) / 100).toFixed(2)
    },
  },
}
</script>

<style lang="scss" scoped>
.contrast {
  color: #172635;
  background: #fff;
  border: 1px solid #536576;
  padding: 8px 12px;
  overflow-wrap: anywhere;
  font-size: .875rem;
  font-variant-numeric: tabular-nums;
  summary { cursor: pointer; min-height: 28px; }
  &:focus-visible, :focus-visible { outline: 2px solid #153f63; outline-offset: 2px; }
}
.appearance-file__list.findings { list-style: none; padding: 0 4px; max-height: 32vh; overflow: auto; }
.findings li { border-top: 1px solid #c6d1da; padding: 8px 0; }
.finding { display: flex; align-items: center; flex-wrap: wrap; gap: 4px 16px; }
.finding > :first-child { flex: 1 1 16em; font-weight: 500; }
.pair { display: inline-flex; gap: 8px; align-items: center; }
.sample { display: inline-flex; flex: none; padding: 4px; border: 1px solid #536576; }
.sample span { width: 16px; height: 12px; }
.adjust { color: #153f63; padding: 4px 8px; border: 1px solid #536576; border-radius: 3px; cursor: pointer; }
.adjust:hover { background: #e4eef8; }
.review-actions { display: flex; flex-wrap: wrap; align-items: center; gap: 8px 16px; margin-bottom: 8px; }
.review-actions label { display: flex; align-items: center; gap: 8px; cursor: pointer; }
.review-actions input { width: 18px; height: 18px; flex: none; accent-color: #153f63; }
.review-actions button { padding: 4px 8px; min-height: 32px; border: 1px solid #536576; border-radius: 3px; cursor: pointer; background: #153f63; color: #fff; }
.review-actions button:hover { background: #172635; }
.adjust:disabled, .review-actions button:disabled { cursor: not-allowed; background: #e7edf2; color: #475b6d; border-color: #778897; }
.other-use { margin-left: 16px; }
.appearance-file {
  display: flex;
  flex-direction: column;
  gap: 8px;
  min-width: 0;
  padding: 12px;
  border: 1px solid var(--ae-border);
  border-radius: 6px;
}

.appearance-file__head {
  display: flex;
  flex-wrap: wrap;
  align-items: baseline;
  gap: 4px 12px;
}

.appearance-file__facts {
  margin: 0;
  padding-left: 18px;
}

.appearance-file__list {
  margin: 4px 0 0;
  padding-left: 20px;
}

.appearance-file__more {
  margin-top: 4px;

  summary {
    cursor: pointer;
  }

  .appearance-file__list {
    max-height: 240px;
    overflow: auto;
  }
}

.appearance-file__path {
  font-family: monospace;
  word-break: break-all;
}

.appearance-file__swatch {
  display: inline-block;
  width: 12px;
  height: 12px;
  margin-right: 4px;
  vertical-align: -1px;
  border: 1px solid var(--ae-border);
  border-radius: 2px;
}
</style>
