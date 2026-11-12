<template>
  <v-tooltip :bottom="bottom"
             :top="top"
             :left="left"
             :right="right"
             :max-width="maxWidth"
             :open-delay="openDelay"
             :close-delay="closeDelay"
             :disabled="disabled"
             content-class="ae-help-tooltip">
    <!-- The trigger stays the consumer's own control: `attrs` and `on` go onto whatever `#activator` renders, so
         a tooltip adds no wrapper element inside a flex row, a table cell or a button group. The explanation is
         the default slot, or `text` for a short string. -->
    <template #activator="{ on, attrs }">
      <slot name="activator" v-bind="{ on, attrs }" />
    </template>
    <span v-if="text">{{ text }}</span>
    <slot v-else />
  </v-tooltip>
</template>

<script>
// The one short tooltip of the app: a compact, themed explanation of a label, a figure or a control, opened by
// hover or focus and dismissed by Escape or focus leaving. It is non-interactive — longer, structured or linked
// material goes to the provenance popover (`HelpPopover.vue`) or to the guide (`components/guide/GuideDock.vue`),
// never into a hover bubble. Vuetify supplies the overlay, positioning and the `aria-describedby`/`aria-expanded`
// relationship; this component fixes the look and the delays so every tooltip opens the same way.
export default {
  name: 'HelpTooltip',
  props: {
    text: { type: String, default: null },
    bottom: { type: Boolean, default: false },
    top: { type: Boolean, default: false },
    left: { type: Boolean, default: false },
    right: { type: Boolean, default: false },
    maxWidth: { type: [Number, String], default: 320 },
    openDelay: { type: Number, default: 300 },
    closeDelay: { type: Number, default: 0 },
    disabled: { type: Boolean, default: false },
  },
}
</script>
