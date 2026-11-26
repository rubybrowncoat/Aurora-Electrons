<template>
  <!-- Vuetify activates a row on Enter or a click, even from a child link; the link keeps both to itself. -->
  <help-tooltip :text="text" placement="bottom">
    <template #activator="{ on, attrs }">
      <v-btn icon x-small :to="to" :style="{ color: 'inherit' }" :aria-label="text" v-bind="{ ...attrs, ...$attrs }" v-on="on" @click.stop @keydown.native.stop>
        <v-icon small>{{ page.icon }}</v-icon>
      </v-btn>
    </template>
  </help-tooltip>
</template>

<script>
import HelpTooltip from '../help/HelpTooltip.vue'
import { pageByRoute } from '../../utilities/navigation'

// A small icon link to another page, `to` from utilities/deep-links.js `linkTo`, with that page's icon and a tooltip naming the page and what it opens on.
export default {
  components: { HelpTooltip },
  inheritAttrs: false,
  props: {
    to: {
      type: Object,
      required: true,
    },
    name: {
      type: String,
      default: '',
    },
  },
  computed: {
    page () {
      return pageByRoute[this.to.path]
    },
    text () {
      return this.name ? `${this.page.title}: ${this.name}` : this.page.title
    },
  },
}
</script>
