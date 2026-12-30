<template>
  <span v-if="mark" class="provenance-mark" :class="`provenance-mark--${kind}`">
    <help-popover v-if="result || rule" :label="text" :tab-index="tabIndex" compact :title="mark.label">
      <template #activator><v-icon x-small class="provenance-mark__icon">{{ mark.icon }}</v-icon><span v-if="label" class="provenance-mark__label">{{ mark.label }}</span></template>
      <div class="provenance-mark__popover">
        <div v-if="description.note.length"><ui-prose :text="description.note" /></div>
        <div v-if="description.assumptions.length" class="provenance-mark__meta"><strong>Assumes:</strong> <ui-prose :text="description.assumptions" /></div>
        <div v-if="description.missing.length" class="provenance-mark__meta"><strong>Missing:</strong> <ui-prose :text="description.missing" /></div>
        <div v-if="description.hidden.length" class="provenance-mark__meta"><strong>Not learnt:</strong> <ui-prose :text="description.hidden" /></div>
      </div>
    </help-popover>
    <help-tooltip v-else :prose="mark.meaning" placement="bottom" dedicated><template #activator="{ on, attrs }"><span v-bind="attrs" role="img" :aria-label="mark.label" class="provenance-mark__status" :tabindex="tabIndex" v-on="on" @click.stop.prevent><v-icon x-small class="provenance-mark__icon">{{ mark.icon }}</v-icon><span v-if="label" class="provenance-mark__label">{{ mark.label }}</span></span></template></help-tooltip>
  </span>
</template>

<script>
import HelpPopover from '../help/HelpPopover.vue'
import HelpTooltip from '../help/HelpTooltip.vue'
import UiProse from '../help/UiProse.vue'
import { STATUS_MARKS, describeResult, describeRule, getRule, resultDescription, ruleDescription } from '../../utilities/provenance'

// A status legend uses the short surface; a result or rule opens its single provenance description on demand.
export default {
  name: 'ProvenanceMark',
  components: { HelpPopover, HelpTooltip, UiProse },
  props: {
    result: {
      type: Object,
      default: null,
    },
    rule: {
      type: String,
      default: '',
    },
    status: {
      type: String,
      default: '',
    },
    label: {
      type: Boolean,
      default: false,
    },
  },
  data() {
    return { inTableCell: false }
  },
  computed: {
    kind() {
      return this.result ? this.result.status : this.rule ? (getRule(this.rule) || {}).verification : this.status
    },
    mark() {
      return STATUS_MARKS[this.kind] || null
    },
    text() {
      return this.result ? describeResult(this.result) : describeRule(this.rule)
    },
    description() {
      return this.result ? resultDescription(this.result) : ruleDescription(this.rule)
    },
    // Keep repeated table marks out of the Tab order unless the result adds information the rule's help does not have.
    tabIndex() {
      if (!this.inTableCell) return 0
      if (!this.result) return -1
      if (this.result.inputs.missing.length || this.result.inputs.hidden.length) return 0
      if (!this.result.assumptions.length) return -1

      const standing = getRule(this.result.rule.id)?.assumptions
      return this.result.assumptions.some((assumption) => !standing?.includes(assumption)) ? 0 : -1
    },
  },
  mounted() {
    this.inTableCell = Boolean(this.$el.parentElement && this.$el.parentElement.closest('td'))
  },
}
</script>

<style lang="scss" scoped>
.provenance-mark {
  display: inline-flex;
  align-items: center;
  gap: 2px;
  margin-left: 4px;
  vertical-align: middle;
  cursor: help;
}

.provenance-mark:has(.provenance-mark__label) {
  white-space: nowrap;
}

// Secondary ink a step fainter, so the mark reads at 3:1 or more in every appearance and stays behind the figure beside it (scripts/check-contrast.js measures both).
.provenance-mark .provenance-mark__icon {
  color: var(--ae-muted);
  opacity: 0.85;
}

// A filled chip has a fill of its own, on which only the chip's text is sure to read.
.v-chip .provenance-mark .provenance-mark__icon,
.v-chip .provenance-mark ::v-deep .ae-help-popover__trigger {
  color: inherit;
}

td .provenance-mark--unlearnt .provenance-mark__label {
  color: var(--ae-muted);
  font-style: italic;
}

.provenance-mark__status:focus-visible {
  outline: 2px solid var(--ae-primary);
  outline-offset: 1px;
}

.provenance-mark__label {
  font-size: 0.75rem;
}

.provenance-mark__popover {
  display: grid;
  gap: 6px;
  white-space: normal;
}

.provenance-mark__meta {
  color: var(--ae-muted);
  font-size: calc(11px * var(--ae-font-scale));
}
</style>
