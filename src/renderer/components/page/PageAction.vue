<script>
import Vue from 'vue'

// The page actions in the order the pages made them; the section navigation draws them (components/page/SectionNav.vue).
export const pageActions = Vue.observable({ list: [] })

// An icon button of the open page in the column under the help button, below the Sections button. The page writes it where it likes, `<page-action icon="mdi-pencil-outline" label="Edit the page" :pressed="editing" data-custom-edit @click="editing = !editing" />`, and draws nothing there: the section navigation draws the button, with the label as its accessible name and its tooltip, and the attributes given to this component on the button. A `pressed` of true or false makes the button a toggle. A page hosted by a custom page (pages/custom.vue) adds none.
export default {
  name: 'PageAction',
  inject: { sectionHost: { default: null } },
  inheritAttrs: false,
  props: {
    icon: { type: String, required: true },
    label: { type: String, required: true },
    pressed: { type: Boolean, default: null },
  },
  created () {
    if (!this.sectionHost) pageActions.list.push(this)
  },
  beforeDestroy () {
    const index = pageActions.list.indexOf(this)

    if (index >= 0) pageActions.list.splice(index, 1)
  },
  render (h) {
    return h()
  },
}
</script>
