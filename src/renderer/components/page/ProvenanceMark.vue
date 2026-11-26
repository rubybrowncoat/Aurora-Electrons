<template>
  <span v-if="mark" class="provenance-mark" :class="`provenance-mark--${kind}`" role="img" :aria-label="text">
    <help-popover v-if="result || rule" :label="text" :tab-index="inTableCell ? -1 : 0" compact :title="mark.label"><template #activator><v-icon x-small class="provenance-mark__icon">{{ mark.icon }}</v-icon><span v-if="label" class="provenance-mark__label">{{ mark.label }}</span></template><div class="provenance-mark__popover"><div v-if="popoverNote">{{ popoverNote }}</div><div v-if="popoverAssumptions.length" class="provenance-mark__meta"><strong>Assumes:</strong> {{ popoverAssumptions.join('; ') }}</div><div v-if="popoverMissing.length" class="provenance-mark__meta"><strong>Missing:</strong> {{ popoverMissing.join(', ') }}</div></div></help-popover>
    <help-tooltip v-else :text="text" placement="bottom"><template #activator="{ on, attrs }"><span v-bind="attrs" v-on="on"><v-icon x-small class="provenance-mark__icon">{{ mark.icon }}</v-icon><span v-if="label" class="provenance-mark__label">{{ mark.label }}</span></span></template></help-tooltip>
  </span>
</template>

<script>
import HelpPopover from '../help/HelpPopover.vue'
import HelpTooltip from '../help/HelpTooltip.vue'
import { STATUS_MARKS, describeResult, describeRule, getRule } from '../../utilities/provenance'

// A status legend uses the short surface; a result or rule opens its single provenance description on demand.
export default {
  name: 'ProvenanceMark',
  components: { HelpPopover, HelpTooltip },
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
      return this.result ? describeResult(this.result) : this.rule ? describeRule(this.rule) : this.mark ? this.mark.meaning : ''
    },
    popoverNote() {
      return this.result ? this.result.rule.note : this.rule ? (getRule(this.rule) || {}).note || '' : ''
    },
    popoverAssumptions() {
      return this.result ? this.result.assumptions : this.rule ? (getRule(this.rule) || {}).assumptions || [] : []
    },
    popoverMissing() {
      return this.result ? this.result.inputs.missing : []
    },
  },
  mounted() {
    // Repeated cell rules stay on the column's keyboard help; the icon remains clickable.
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
  opacity: 0.75;
  cursor: help;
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
