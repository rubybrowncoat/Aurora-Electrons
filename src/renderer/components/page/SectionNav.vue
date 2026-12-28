<template>
  <div class="section-nav-root">
    <nav v-show="visible" ref="strip" class="section-nav" :style="frame" aria-label="Sections">
      <div class="section-nav__ticks" @mouseleave="show(null)">
        <button v-for="(section, index) in sections" :key="section.key" type="button" class="section-nav__tick" :class="{ 'section-nav__tick--active': index === active, 'section-nav__tick--shown': index === shown }" :aria-label="section.title" :aria-current="index === active ? 'location' : null" @mouseenter="show(index, $event)" @focus="show(index, $event)" @blur="show(null)" @click="go(index)" />
      </div>

      <div v-if="card" ref="card" class="section-nav__card" :style="{ top: `${cardTop}px` }" aria-hidden="true">
        <div class="section-nav__title">{{ card.title }}</div>
        <div v-if="card.meta" class="section-nav__meta">{{ card.meta }}</div>
        <div v-if="card.summary" class="section-nav__summary"><ui-prose :text="card.summary" /></div>
      </div>
    </nav>

    <help-popover v-if="pageIndex" class="section-nav__help" :style="helpStyle" :label="`About ${pageIndex.title}`" :title="pageIndex.title" :term-ids="pageIndex.terms || []" :max-width="480">
      <div class="page-index">
        <p class="page-index__overview"><ui-prose :text="overview" /></p>
        <template v-if="usage.length">
          <div class="page-index__title">Using this page</div>
          <ul class="page-index__usage"><li v-for="line in usage" :key="line"><ui-prose :text="line" /></li></ul>
        </template>
        <div v-if="legendShown" class="page-index__title page-index__title--legend">Help marks</div>
        <dl v-if="legendShown" class="page-index__legend">
          <div><dt><v-icon x-small>mdi-help-circle-outline</v-icon> Help button</dt><dd>Explains what it follows. In a section head it opens the guide of that section.</dd></div>
          <div><dt><span class="page-index__term">Dotted word</span></dt><dd>Has a definition. Point at it or focus it to read it.</dd></div>
          <div><dt>Status mark</dt><dd>Figure status: confirmed, estimated, assumed, not learnt or unavailable.</dd></div>
          <div><dt><span class="page-index__number">1</span></dt><dd>Marks the part that the matching item of an open guide explains.</dd></div>
        </dl>
      </div>
    </help-popover>

    <div v-if="actionCount" class="section-nav__actions" :style="actionsStyle" data-page-actions>
      <help-tooltip v-if="sectionCount" text="Sections of the page" placement="left"><template #activator="{ on, attrs }"><v-btn icon small class="section-nav__action" :aria-label="hiddenCount ? `Sections, ${hiddenCount} hidden` : 'Sections'" data-sections-button v-bind="attrs" v-on="on" @click="drawer = true"><v-badge :value="hiddenCount > 0" :content="hiddenCount" color="primary" overlap bordered><v-icon small>mdi-view-agenda-outline</v-icon></v-badge></v-btn></template></help-tooltip>
      <help-tooltip v-for="action in actions" :key="action._uid" :text="action.label" placement="left"><template #activator="{ on, attrs }"><v-btn icon small class="section-nav__action" :class="{ 'section-nav__action--pressed': action.pressed }" :aria-label="action.label" :aria-pressed="action.pressed === null ? null : String(action.pressed)" v-bind="{ ...action.$attrs, ...attrs }" v-on="on" @click="action.$emit('click', $event)"><v-icon small>{{ action.icon }}</v-icon></v-btn></template></help-tooltip>
    </div>
    <sections-drawer v-if="sectionPage" v-model="drawer" :page="sectionPage" />
  </div>
</template>

<script>
import HelpPopover from '../help/HelpPopover.vue'
import HelpTooltip from '../help/HelpTooltip.vue'
import UiProse from '../help/UiProse.vue'
import { publishOverview } from '../../utilities/guide/registration'
import { SECTION_PAGES, pageOfRoute, routeKeyOf, sectionsOf } from '../../utilities/sections'
import { pageActions } from './PageAction.vue'
import SectionsDrawer from './SectionsDrawer.vue'

// Section ticks scroll to existing panels. The help button opens the page index: what the page is for, how it is worked and what the help marks mean. The index reads the page overview from the store like any other guide copy, under an owner of its own; it never changes page state.
const OVERVIEW_OWNER = 'page-overview'

const SCAN_DELAY = 200

// How far below the app bar a section's head lands when its tick is clicked.
const SCROLL_MARGIN = 12

// What in a head is a figure rather than the title, and what is neither.
const FIGURES = '.v-chip, .caption, .text--secondary'
const CONTROLS = '.legend, .v-btn, .v-input'

// The column under the app bar at the right: the help button, then the Sections button and the page's own buttons, each 24 px with 8 px between them.
const COLUMN_TOP = 8
const COLUMN_BUTTON = 24
const COLUMN_GAP = 8

const squash = (text) => text.replace(/\s+/g, ' ').trim()

// Whether the element is in, or is, an element matching the selector below the root.
const within = (element, selector, root) => {
  const found = element.closest(selector)

  return Boolean(found) && found !== root && root.contains(found)
}

// The panel's own part, not that of a panel inside it.
const partOf = (panel, name) => [...panel.querySelectorAll(`.${name}`)].find((part) => part.closest('.panel') === panel)

const titleOf = (head) => {
  const holder = head.firstElementChild
  const texts = []

  if (holder && !holder.matches(CONTROLS)) {
    const walker = document.createTreeWalker(holder, NodeFilter.SHOW_TEXT)

    for (let node = walker.nextNode(); node; node = walker.nextNode()) {
      if (!within(node.parentElement, FIGURES, holder) && !within(node.parentElement, '[data-section-fold]', holder)) {
        texts.push(node.textContent)
      }
    }
  }

  return squash(texts.join(' '))
}

const figuresOf = (head) => [...head.querySelectorAll(FIGURES)].filter((figure) => figure !== head.firstElementChild && !within(figure.parentElement, FIGURES, head) && !within(figure, CONTROLS, head)).map((figure) => squash(figure.textContent)).filter(Boolean)

// The number of rows in the panel's table, unless a figure in the head already gives it.
const rowsOf = (panel, figures) => {
  const pagination = partOf(panel, 'v-data-footer__pagination')
  const total = pagination && /of\s+([\d'’,.]+)/.exec(pagination.textContent)

  if (!total || figures.some((figure) => figure.split(/[^\d'’,.]+/).includes(total[1]))) {
    return []
  }

  return [`${total[1]} ${total[1] === '1' ? 'row' : 'rows'}`]
}

const describe = (panel) => {
  const head = partOf(panel, 'panel-head')
  const figures = figuresOf(head)

  return {
    title: titleOf(head),
    meta: [...figures, ...rowsOf(panel, figures)].join(' · '),
    summary: (panel.dataset.summary || '').trim(),
  }
}

export default {
  components: { HelpPopover, HelpTooltip, SectionsDrawer, UiProse },
  data () {
    return {
      sections: [],
      scrolls: false,
      active: 0,
      shown: null,
      card: null,
      cardTop: 0,
      drawer: false,
    }
  },
  computed: {
    pageIndex () { return this.$store.getters['guide/topicsOf'](OVERVIEW_OWNER)[0] || null },
    overview () { return this.pageIndex.cards[0].body },
    usage () { return this.pageIndex.cards.slice(1).map(({ body }) => body) },
    // What the help marks mean is said once, in the index of the Empires page, where a save is opened.
    legendShown () { return this.$route.path === '/' },
    helpStyle () { const { bar, top, right } = this.$vuetify.application; return { top: `${bar + top + COLUMN_TOP}px`, right: `${right}px` } },
    // The page of the open route in the section registry (utilities/sections.js), whose Sections button sits below the help button.
    sectionPage () { return pageOfRoute(this.$route.path) },
    // The page shown: its route, and for a custom page the page it shows (each is a page of its own).
    routeKey () { return routeKeyOf(this.$route) },
    // A custom page arranges its sections in its own editor, so it has no Sections button.
    sectionCount () { return this.sectionPage && SECTION_PAGES[this.sectionPage].reason !== 'custom' ? sectionsOf(this.sectionPage).length : 0 },
    hiddenCount () { return this.sectionPage ? this.$store.getters['sections/hiddenCount'](this.sectionPage) : 0 },
    // The buttons of the open page (components/page/PageAction.vue), below the Sections button.
    actions () { return pageActions.list },
    actionCount () { return (this.sectionCount ? 1 : 0) + this.actions.length },
    actionsStyle () { const { bar, top, right } = this.$vuetify.application; return { top: `${bar + top + COLUMN_TOP + COLUMN_BUTTON + COLUMN_GAP}px`, right: `${right}px` } },
    visible () {
      return this.sections.length > 1 && this.scrolls
    },
    // The strip starts below the column of buttons, so no tick lies under one.
    frame () {
      const { bar, top, bottom, footer, insetFooter, right } = this.$vuetify.application

      return {
        top: `${bar + top + COLUMN_TOP + (1 + this.actionCount) * (COLUMN_BUTTON + COLUMN_GAP)}px`,
        bottom: `${footer + insetFooter + bottom}px`,
        right: `${right}px`,
      }
    },
  },
  watch: {
    '$route.query.find' () {
      this.findSection()
    },
    routeKey () {
      this.panels = []
      this.pin = null
      this.sections = []
      this.show(null)
      this.$nextTick(this.registerFallbackGuide)
      this.$nextTick(this.scan)
    },
  },
  created () {
    // The panels behind the ticks, in the same order, and the section last clicked with the scroll position the page came to rest at, null while it is still scrolling there. That section stays the active one until the page moves on.
    this.panels = []
    this.pin = null
  },
  mounted () {
    const root = this.$el.parentElement

    this.observer = new MutationObserver((records) => {
      if (records.some(({ target }) => !this.$el.contains(target))) {
        this.scanSoon()
      }
    })
    this.observer.observe(root, { childList: true, subtree: true, characterData: true, attributes: true, attributeFilter: ['class', 'style'] })

    this.resizeObserver = new ResizeObserver(this.scanSoon)
    this.resizeObserver.observe(root)

    window.addEventListener('scroll', this.track, { passive: true })
    window.addEventListener('scrollend', this.settle)
    window.addEventListener('resize', this.scanSoon)

    for (const type of ['wheel', 'touchstart', 'keydown']) {
      window.addEventListener(type, this.unpin, { passive: true })
    }

    this.findSection()
    this.scan()
    this.registerFallbackGuide()
  },
  beforeDestroy () {
    this.observer.disconnect()
    this.resizeObserver.disconnect()

    window.removeEventListener('scroll', this.track)
    window.removeEventListener('scrollend', this.settle)
    window.removeEventListener('resize', this.scanSoon)

    for (const type of ['wheel', 'touchstart', 'keydown']) {
      window.removeEventListener(type, this.unpin)
    }

    clearTimeout(this.scanTimer)
    cancelAnimationFrame(this.trackFrame)
  },
  methods: {
    // A task can arrive before the save finishes loading. Consume it once the regular panel scan sees its real host.
    findSection () {
      const key = this.$route.query.find

      this.pendingSection = null
      if (!key || !this.sectionPage || !sectionsOf(this.sectionPage).some((section) => section.key === key) || this.$store.getters['sections/isHidden'](key)) return

      this.pendingSection = key
      if (this.$store.getters['sections/isFolded'](key) || key === 'log.checklist') this.$store.dispatch('sections/fold', { key, folded: false })
      this.scanSoon()
    },
    registerFallbackGuide () {
      publishOverview(this.$store, { owner: OVERVIEW_OWNER, key: this.$route.path })
    },
    scanSoon () {
      if (!this.scanTimer) {
        this.scanTimer = setTimeout(this.scan, SCAN_DELAY)
      }
    },
    // Panels in reading order: by their top, then left to right for panels side by side. A panel nested in another panel, hidden, or without a title is not a section.
    scan () {
      this.scanTimer = null

      const root = this.$el.parentElement
      const scroller = document.scrollingElement
      const found = [...root.querySelectorAll('.panel')].filter((panel) => !panel.parentElement.closest('.panel') && panel.getClientRects().length).map((panel) => {
        const head = partOf(panel, 'panel-head')

        return { panel, title: head ? titleOf(head) : '', rect: panel.getBoundingClientRect() }
      }).filter(({ title }) => title).sort((a, b) => (Math.round(a.rect.top) - Math.round(b.rect.top)) || (a.rect.left - b.rect.left))

      this.panels = found.map(({ panel }) => panel)
      this.sections = found.map(({ panel, title }, index) => ({ key: panel.dataset.section || `${index}:${title}`, title }))
      this.scrolls = scroller.scrollHeight > scroller.clientHeight + 1

      if (this.shown !== null && this.shown >= this.sections.length) {
        this.show(null)
      }

      this.active = this.current()
      if (this.pendingSection) {
        const index = this.sections.findIndex(({ key }) => key === this.pendingSection)

        if (index >= 0) {
          this.pendingSection = null
          this.go(index, true)
          const head = partOf(this.panels[index], 'panel-head')

          head.tabIndex = -1
          head.focus({ preventScroll: true })
        }
      }
    },

    track () {
      if (!this.trackFrame) {
        this.trackFrame = requestAnimationFrame(() => {
          this.trackFrame = null
          this.active = this.current()
        })
      }
    },
    unpin (event) {
      this.pin = null
      if (!event.target.closest?.('.page-palette')) this.pendingSection = null
    },
    settle () {
      if (this.pin && this.pin.at === null) {
        this.pin.at = window.scrollY
      }
    },
    // The section being read: the one clicked, while the page goes to it and stays there; the last section once the page is scrolled to its end; otherwise the last whose top is above a line a third of the way down the window.
    current () {
      const { panels } = this
      const { bar, top, bottom, footer, insetFooter } = this.$vuetify.application
      const viewTop = bar + top
      const viewBottom = window.innerHeight - footer - insetFooter - bottom

      if (this.pin && panels[this.pin.index]) {
        if (this.pin.at === null || Math.abs(window.scrollY - this.pin.at) <= 2) {
          return this.pin.index
        }

        this.pin = null
      }

      const scroller = document.scrollingElement

      if (panels.length && scroller.scrollTop + scroller.clientHeight >= scroller.scrollHeight - 2) {
        return panels.length - 1
      }

      const line = viewTop + (viewBottom - viewTop) / 3

      return Math.max(0, panels.findLastIndex((panel) => panel.getBoundingClientRect().top <= line))
    },

    go (index, instant = false) {
      const scroller = document.scrollingElement
      const { bar, top } = this.$vuetify.application
      const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches
      const target = this.panels[index].getBoundingClientRect().top + window.scrollY - bar - top - SCROLL_MARGIN
      const destination = Math.round(Math.min(Math.max(0, target), scroller.scrollHeight - scroller.clientHeight))

      this.pin = { index, at: null }
      this.active = index
      window.scrollTo({ top: destination, behavior: instant || reduce ? 'auto' : 'smooth' })

      // Already there, or jumped there: no scroll is left to end.
      if (Math.abs(window.scrollY - destination) < 1) {
        this.settle()
      }
    },

    // The card beside a tick, read from the page as it is now, centred on the tick but kept inside the strip.
    show (index, event) {
      this.shown = index
      this.card = index === null ? null : describe(this.panels[index])

      if (this.card) {
        const tick = event.currentTarget.getBoundingClientRect()

        this.$nextTick(() => {
          const strip = this.$refs.strip.getBoundingClientRect()
          const height = this.$refs.card.offsetHeight
          const centre = tick.top + tick.height / 2 - strip.top

          this.cardTop = Math.min(Math.max(0, centre - height / 2), strip.height - height)
        })
      }
    },
  },
}
</script>

<style lang="scss" scoped>
.section-nav__help { position: fixed; z-index: 7; }
.section-nav__actions { position: fixed; z-index: 7; display: flex; flex-direction: column; align-items: flex-end; gap: 8px; }
// The buttons of the column take the help button's light round border.
.section-nav__action.v-btn.v-btn--icon { width: 24px; height: 24px; background: var(--ae-bg); color: var(--ae-muted); border: 1px solid var(--ae-border); }
.section-nav__action.v-btn.v-btn--icon:hover { color: var(--ae-ink); }
.section-nav__action ::v-deep .v-badge__badge { transform: translateX(-12px); }
.section-nav__action--pressed.v-btn.v-btn--icon { color: var(--help-accent-text, var(--ae-primary)); border-color: var(--help-accent, var(--ae-primary)); }
.section-nav__help ::v-deep .ae-help-popover__trigger { width: 24px; height: 24px; background: var(--ae-bg); color: var(--ae-muted); border: 1px solid var(--ae-border); border-radius: 50%; }
// A definite width keeps the popover from being squeezed against the right edge of the window; the popover itself scrolls when the index is taller than the window.
.page-index { width: min(440px, calc(100vw - 96px)); }
.page-index__overview { margin: 0 0 8px; white-space: normal; }
.page-index__title { margin: 8px 0 2px; font-weight: 600; }
.page-index__usage { margin: 0 0 8px; padding-left: 18px; white-space: normal; }
.page-index__usage li { margin-bottom: 4px; }
.page-index__title--legend { margin-top: 12px; padding-top: 8px; border-top: 1px solid var(--ae-border); }
.page-index__legend { display: grid; gap: 4px; margin: 4px 0 0; white-space: normal; }
.page-index__legend dt { font-weight: 600; }
.page-index__legend dd { margin: 0; color: var(--ae-muted); }
.page-index__term { border-bottom: 1px dotted currentColor; }
.page-index__number { display: inline-grid; place-items: center; width: 18px; height: 18px; border-radius: 50%; background: var(--help-accent-text, var(--ae-primary)); color: var(--ae-on-fill); font-size: calc(11px * var(--ae-font-scale)); font-weight: 700; }
.section-nav-root {
  display: contents;
}

.section-nav {
  position: fixed;
  z-index: 4;
  width: 28px;
  display: flex;
  flex-direction: column;
  justify-content: center;
  pointer-events: none;
}

.section-nav__ticks {
  max-height: 100%;
  display: flex;
  flex-direction: column;
  pointer-events: auto;
}

// The button is the whole width of the strip; the tick drawn in it grows leftwards from the right edge.
.section-nav__tick {
  flex: 0 1 12px;
  min-height: 4px;
  width: 28px;
  padding: 0 5px 0 0;
  display: flex;
  align-items: center;
  justify-content: flex-end;
  background: none;
  border: 0;
  cursor: pointer;

  &::after {
    content: '';
    width: 8px;
    height: 2px;
    border-radius: 1px;
    background: var(--ae-muted);
    opacity: .45;
    transition: width .12s ease-out, opacity .12s ease-out;
  }

  &:focus {
    outline: none;
  }

  &:focus-visible::after {
    width: 16px;
    background: var(--ae-ink);
    opacity: 1;
    outline: 2px solid var(--ae-primary);
    outline-offset: 2px;
  }
}

.section-nav__tick--active::after {
  width: 12px;
  background: var(--sc, var(--ae-ink));
  opacity: 1;
}

.section-nav__tick--shown::after {
  width: 16px;
  background: var(--ae-ink);
  opacity: 1;
}

.section-nav__card {
  position: absolute;
  right: calc(100% + 4px);
  width: 280px;
  padding: 10px 14px 12px;
  border: 1px solid var(--ae-border);
  border-radius: 12px;
  background: var(--ae-bg);
  box-shadow: 0 6px 24px rgba(0, 0, 0, .14);
  pointer-events: none;
}

.section-nav__title {
  overflow: hidden;
  font-size: calc(14px * var(--ae-font-scale));
  font-weight: 600;
  line-height: calc(20px * var(--ae-font-scale));
  color: var(--ae-ink);
  text-overflow: ellipsis;
  white-space: nowrap;
}

.section-nav__meta {
  display: -webkit-box;
  overflow: hidden;
  margin-top: 2px;
  font-size: calc(12px * var(--ae-font-scale));
  line-height: calc(17px * var(--ae-font-scale));
  color: var(--ae-ink);
  -webkit-box-orient: vertical;
  -webkit-line-clamp: 2;
}

.section-nav__summary {
  margin-top: 4px;
  font-size: calc(12px * var(--ae-font-scale));
  line-height: calc(17px * var(--ae-font-scale));
  color: var(--ae-muted);
}

@media (prefers-reduced-motion: reduce) {
  .section-nav__tick::after {
    transition: none;
  }
}
</style>
