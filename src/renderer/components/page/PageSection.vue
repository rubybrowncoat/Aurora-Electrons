<script>
import { isDefaultOrder, pageOfKey, pageOfRoute, sectionOf } from '../../utilities/sections'
import SectionFold from './SectionFold.vue'
import { registerSection, unregisterSection } from './section-registry'

// The placeholders this section stands in, innermost first: its own, then that of each component whose root it is (a panel component such as ArchivePanel, written `<archive-panel class="mb-3">` on its page). Their classes, styles, attributes and style scopes all land on the panel where the section is drawn in place, so the section grid gives them to the panel it draws as well.
const placeholdersOf = (vm) => {
  const found = [vm.$vnode]

  for (let child = vm; child.$parent && child.$parent._vnode === child.$vnode && child.$parent.$vnode; child = child.$parent) found.push(child.$parent.$vnode)

  return found.filter(Boolean)
}

// A node made anew in place of one of the page's: the style scope and owner it had, which `h` of another component would otherwise replace with its own.
const remade = (node, made) => {
  made.context = node.context
  made.fnContext = node.fnContext
  made.fnScopeId = node.fnScopeId

  return made
}

// What in a head takes a double-click as its own: its controls, links, tabs, chips and focusable marks.
const HEAD_CONTROLS = 'a, button, input, select, textarea, label, [role="button"], [role="tab"], [role="link"], [role="checkbox"], [role="switch"], [tabindex], .v-btn, .v-chip, .v-input, .v-tab'

// The toggle a section that folds itself keeps in its head (the Game Log's checklist, About's credits).
const OWN_TOGGLE = '[aria-expanded][aria-controls]'

// Whether the event happened in its head off every control there.
const offControl = (event) => {
  const control = event.target.closest(HEAD_CONTROLS)

  return !control || !event.currentTarget.contains(control)
}

// A double-click on a head, off its controls, folds or unfolds the section through the head's toggle: the fold toggle, or the own toggle of a section that folds itself. The second press of a double-click selects no text there.
const headListeners = (ownFold) => ({
  mousedown: (event) => {
    if (event.detail > 1 && offControl(event)) event.preventDefault()
  },
  dblclick: (event) => {
    if (!offControl(event)) return

    const toggle = event.currentTarget.querySelector(ownFold ? OWN_TOGGLE : '[data-section-fold]')

    if (toggle) toggle.click()
  },
})

// The listeners of a node's data with the given ones added after its own.
const withListeners = (on = {}, added) => ({ ...on, ...Object.fromEntries(Object.entries(added).map(([name, handler]) => [name, on[name] ? [].concat(on[name], handler) : handler])) })

// A top-level section of a page: the panel itself, drawn as a `v-card` with the attributes it is given and its key as `data-section`. Written `<v-card is="page-section" section="<page>.<slug>" class="panel" ...>` in place of the panel's `v-card`, so the panel's content is a slot the page can draw elsewhere. It draws nothing while the section is hidden, and only a hidden marker while the section grid draws the page in a chosen order (components/page/SectionGrid.vue calls `drawn` in its own render). A section that does not fold itself gets a fold toggle at the start of its title; a folded section keeps its head and hides the rest. A double-click on the head folds or unfolds any section. Without a `section` it is a plain panel.
export default {
  name: 'PageSection',
  // A custom page that hosts the page (pages/custom.vue): the section then draws only there, at the custom page's fold.
  inject: { sectionHost: { default: null } },
  inheritAttrs: false,
  props: {
    section: { type: String, default: null },
    tag: { type: String, default: 'v-card' },
  },
  // How many times the page has given this section new content while the section grid draws it: the grid's outlet reads it, so it draws the new content as well.
  data: () => ({ renders: 0 }),
  computed: {
    page () { return this.section ? pageOfKey(this.section) : null },
    definition () { return this.section ? sectionOf(this.section) : null },
    // The choices of the store's sections module; a section mounted where the app's store is not (a component mounted on its own) draws as designed.
    choices () { const getters = this.$store && this.$store.getters; return getters && getters['sections/isHidden'] ? getters : null },
    hidden () { return Boolean(this.section) && Boolean(this.choices) && this.choices['sections/isHidden'](this.section) },
    folded () { return Boolean(this.definition) && !this.definition.ownFold && Boolean(this.choices) && (this.sectionHost ? this.sectionHost.folded(this.section) : this.choices['sections/isFolded'](this.section)) },
    // The key a fold by hand is kept under: a custom page keeps its own apart from the page's.
    foldKey () { return this.sectionHost ? this.sectionHost.foldKey(this.section) : this.section },
    // Whether the section grid draws this section: a section of the open route's page while that page's order is not the default one (the grid's own `active` test), known before the first render so the section mounts once, in the grid.
    inGrid () { return !this.sectionHost && Boolean(this.definition) && Boolean(this.choices) && Boolean(this.$route) && pageOfRoute(this.$route.path) === this.page && !isDefaultOrder(this.page, this.choices['sections/choicesOf'](this.page).order) },
    regionId () { return this.section ? `section-${this.section.replace(/\./g, '-')}` : null },
  },
  watch: {
    section (key, previous) {
      if (previous) unregisterSection(previous, this)
      if (key) registerSection(key, this)
    },
  },
  created () {
    if (this.section) registerSection(this.section, this)
  },
  updated () {
    if (this.inGrid || this.sectionHost) this.renders += 1
  },
  beforeDestroy () {
    if (this.section) unregisterSection(this.section, this)
  },
  methods: {
    // The element the section is drawn as now, here or in the section grid; null while it is not drawn.
    element () {
      if (this.$el && this.$el.nodeType === 1 && !this.$el.hasAttribute('data-section-placed')) return this.$el

      return this.section ? document.querySelector(`[data-section="${this.section}"]`) : null
    },
    // The panel as drawn, made with `h` of whichever render calls it: this section's own, or, `elsewhere`, the section grid's, which also needs what the page gave the section and the components it is the root of (Vue puts those on a component's own root only): classes, styles, attributes and style scopes.
    drawn (h, elsewhere = false) {
      const slot = this.$scopedSlots.default ? this.$scopedSlots.default({}) || [] : []
      const children = this.definition ? this.withHead(h, slot) : slot
      const placeholders = elsewhere ? placeholdersOf(this) : []
      const attrs = {}

      placeholders.slice(1).reverse().forEach((node) => Object.assign(attrs, (node.data || {}).attrs))
      Object.assign(attrs, this.$attrs)
      placeholders.forEach((node) => {
        const scope = node.context && node.context.$options._scopeId

        if (scope) attrs[scope] = ''
      })

      if (this.section) {
        attrs['data-section'] = this.section
        attrs.id = attrs.id || this.regionId
        if (this.folded) attrs['data-folded'] = ''
      }

      const data = elsewhere ? { staticClass: placeholders.map((node) => (node.data || {}).staticClass).filter(Boolean).join(' ') || undefined, class: placeholders.map((node) => (node.data || {}).class), staticStyle: placeholders.map((node) => (node.data || {}).staticStyle).filter(Boolean).reduceRight((style, one) => ({ ...style, ...one }), {}), style: placeholders.map((node) => (node.data || {}).style) } : {}

      return h(this.tag, { attrs, on: this.$listeners, ...data }, children)
    },
    // The slot's nodes with the head made to fold the section on a double-click and, for a section that does not fold itself, with the toggle first in the title, the head's first element, so the head keeps its layout and the section navigation keeps reading the title. The head and title are made anew, never changed in place (a static part of a template is one node the page keeps between renders), with the owner and style scope of the page's own nodes.
    withHead (h, nodes) {
      const index = nodes.findIndex((node) => node.tag && node.data && /(^|\s)panel-head(\s|$)/.test(node.data.staticClass || ''))

      if (index < 0) return nodes

      const { ownFold } = this.definition
      const head = nodes[index]
      const inner = head.children || []
      const toggle = ownFold ? null : h(SectionFold, { key: 'section-fold', props: { section: this.foldKey, folded: this.folded } })
      const at = inner.findIndex((node) => node.tag && !node.componentOptions)
      const children = ownFold ? inner : at < 0 ? [toggle, ...inner] : inner.map((node, place) => (place === at ? remade(node, h(node.tag, node.data, [toggle, ...(node.children || [])])) : node))
      const data = { ...head.data, on: withListeners(head.data.on, headListeners(ownFold)) }

      return nodes.map((node, place) => (place === index ? remade(head, h(head.tag, data, children)) : node))
    },
  },
  render (h) {
    if (this.sectionHost) return h()
    if (this.inGrid) return h('span', { attrs: { 'data-section-placed': this.section, hidden: '' } })
    if (this.hidden) return h()

    return this.drawn(h)
  },
}
</script>

<style lang="scss">
// A folded section keeps its head and hides the rest; it takes its own height even where a row or column would stretch it.
.panel[data-folded] > :not(.panel-head) {
  display: none !important;
}

.panel[data-folded] {
  height: auto !important;
  flex-grow: 0 !important;
}
</style>
