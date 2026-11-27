<template>
  <div v-if="definition" class="section-guide" :data-guide-topic="topic" @keydown.esc="onEscape">
    <help-tooltip :text="`Explain ${title}`" :prose="tooltipProse" placement="bottom">
      <template #activator="{ on, attrs }"><button ref="activator" type="button" class="section-guide__activator" :class="{ 'section-guide__activator--open': open }" :aria-label="`Explain ${title}`" :aria-expanded="open ? 'true' : 'false'" :aria-controls="open ? regionId : null" v-bind="attrs" v-on="on" @click="toggle"><v-icon small>{{ open ? 'mdi-help-circle' : 'mdi-help-circle-outline' }}</v-icon></button></template>
    </help-tooltip>

    <div v-if="open && (marks.length || frames.length)" class="section-guide__marks" aria-hidden="true">
      <span v-for="frame in frames" :key="`frame-${frame.key}`" class="section-guide__frame" :class="{ 'section-guide__frame--active': frame.key === highlightedKey, 'section-guide__frame--located': frame.key === locatedKey, 'section-guide__frame--dim': highlightedKey && frame.key !== highlightedKey }" :style="{ left: `${frame.x}px`, top: `${frame.y}px`, width: `${frame.width}px`, height: `${frame.height}px` }" />
      <span v-for="mark in marks" :key="mark.key" class="section-guide__mark" :class="{ 'section-guide__mark--active': mark.key === highlightedKey, 'section-guide__mark--leader': mark.leader, 'section-guide__mark--dim': highlightedKey && mark.key !== highlightedKey }" :style="markStyle(mark)" :data-guide-mark="mark.anchor">{{ mark.number }}</span>
    </div>

    <section v-if="open" :id="regionId" class="section-guide__region" :class="{ 'section-guide__region--compact': compact }" :aria-label="`Guide: ${title}`">
      <template v-if="compact">
        <div class="section-guide__top">
          <div v-if="items.length" class="section-guide__strip" role="group" aria-label="Guide items">
            <button v-for="item in items" :key="item.key" type="button" class="section-guide__chip" :class="{ 'section-guide__chip--active': item.key === current.key, 'section-guide__chip--highlighted': item.number && item.key === hoveredMarkKey }" :aria-pressed="item.key === current.key ? 'true' : 'false'" @click="selectCompact(item)"><span v-if="item.number" class="section-guide__number" aria-hidden="true">{{ item.number }}</span>{{ item.card.title }}</button>
          </div>
          <span v-if="showAllDetailToggle" class="section-guide__actions">
            <button type="button" class="section-guide__action" :aria-pressed="allDetail ? 'true' : 'false'" @click="allDetail = !allDetail">{{ allDetail ? 'First layer only' : 'All detail' }}</button>
          </span>
        </div>
        <div v-if="current" class="section-guide__item section-guide__item--lone" :class="{ 'section-guide__item--active': current.number && current.key === hoveredMarkKey, 'section-guide__item--clickable': Boolean(current.target) }" @click="onItemClick(current, $event)">
          <div class="section-guide__plain">
            <div class="section-guide__plain-copy">
              <p class="section-guide__body"><ui-prose :text="current.card.body" /></p>
              <p v-if="current.card.detail && detailShown(current)" :id="`${regionId}-detail-${current.key}`" class="section-guide__detail"><ui-prose :text="current.card.detail" /></p>
            </div>
            <div v-if="current.card.detail && !allDetail" class="section-guide__actions">
              <button type="button" class="section-guide__action" :aria-expanded="detailOpen[current.key] ? 'true' : 'false'" :aria-controls="`${regionId}-detail-${current.key}`" @click.stop="toggleDetail(current)">{{ detailOpen[current.key] ? 'Less' : 'More' }}</button>
            </div>
          </div>
        </div>
      </template>
      <div v-else-if="singlePlain" class="section-guide__item section-guide__plain">
        <div class="section-guide__plain-copy">
          <p class="section-guide__body"><ui-prose :text="items[0].card.body" /></p>
          <p v-if="items[0].card.detail && detailShown(items[0])" :id="`${regionId}-detail-${items[0].key}`" class="section-guide__detail"><ui-prose :text="items[0].card.detail" /></p>
        </div>
        <span v-if="items[0].card.detail && !allDetail" class="section-guide__actions">
          <button type="button" class="section-guide__action" :aria-expanded="detailOpen[items[0].key] ? 'true' : 'false'" :aria-controls="`${regionId}-detail-${items[0].key}`" @click="toggleDetail(items[0])">{{ detailOpen[items[0].key] ? 'Less' : 'More' }}</button>
        </span>
      </div>
      <template v-else>
        <div v-if="showAllDetailToggle" class="section-guide__bar">
          <span class="section-guide__actions">
            <button type="button" class="section-guide__action" :aria-pressed="allDetail ? 'true' : 'false'" @click="allDetail = !allDetail">{{ allDetail ? 'First layer only' : 'All detail' }}</button>
          </span>
        </div>
        <ol v-if="items.length" class="section-guide__items" role="list">
          <li v-for="item in items" :key="item.key" class="section-guide__item" :class="{ 'section-guide__item--active': item.number && item.key === highlightedKey, 'section-guide__item--clickable': Boolean(item.target) }" @click="onItemClick(item, $event)" @mouseenter="activeKey = item.number ? item.key : null" @mouseleave="activeKey = null" @focusin="activeKey = item.number ? item.key : null" @focusout="activeKey = null">
            <div class="section-guide__item-head">
              <button v-if="item.target" type="button" class="section-guide__item-trigger" :aria-label="`Locate ${item.card.title}`" @click.stop="locate(item)"><span v-if="item.number" class="section-guide__number" aria-hidden="true">{{ item.number }}</span><span class="section-guide__item-title">{{ item.card.title }}</span></button>
              <template v-else><span v-if="item.number" class="section-guide__number" aria-hidden="true">{{ item.number }}</span><span class="section-guide__item-title">{{ item.card.title }}</span></template>
              <span v-if="item.card.detail && !allDetail" class="section-guide__actions">
                <button type="button" class="section-guide__action" :aria-expanded="detailOpen[item.key] ? 'true' : 'false'" :aria-controls="`${regionId}-detail-${item.key}`" @click.stop="toggleDetail(item)">{{ detailOpen[item.key] ? 'Less' : 'More' }}</button>
              </span>
            </div>
            <p class="section-guide__body"><ui-prose :text="item.card.body" /></p>
            <p v-if="item.card.detail && detailShown(item)" :id="`${regionId}-detail-${item.key}`" class="section-guide__detail"><ui-prose :text="item.card.detail" /></p>
          </li>
        </ol>
      </template>

      <div v-if="unavailable.length" class="section-guide__unavailable">
        <button type="button" class="section-guide__action" :aria-expanded="unavailableOpen ? 'true' : 'false'" :aria-controls="`${regionId}-unavailable`" @click="unavailableOpen = !unavailableOpen">Not shown in this state ({{ unavailable.length }})</button>
        <ul v-if="unavailableOpen" :id="`${regionId}-unavailable`" class="section-guide__unavailable-list">
          <li v-for="item in unavailable" :key="item.key"><span class="section-guide__item-title">{{ item.card.title }}</span><span class="section-guide__reason">{{ item.reason }}</span></li>
        </ul>
      </div>

      <help-terms v-if="allDetail && terms.length" :ids="termIds" class="section-guide__terms-detail" />

      <div v-if="terms.length && !allDetail" class="section-guide__foot">
        <span class="section-guide__terms">
          <span class="section-guide__block-title">Terms</span>
          <help-popover v-for="term in terms" :key="term.id" compact :label="`Definition of ${term.term}`" :title="term.term"><template #activator><span class="section-guide__term">{{ term.term }}</span></template><ui-prose :text="term.definition" /></help-popover>
        </span>
      </div>
      <span class="section-guide__status" role="status" aria-live="polite">{{ announcement }}</span>
    </section>
  </div>
</template>

<script>
import HelpPopover from '../help/HelpPopover.vue'
import HelpTerms from '../help/HelpTerms.vue'
import HelpTooltip from '../help/HelpTooltip.vue'
import UiProse from '../help/UiProse.vue'
import { PAGES } from '../../utilities/navigation'
import { termById } from '../../utilities/glossary'
import { resolveAnchor, unavailableReason } from '../../utilities/guide/anchor-registry'

// The guide of one section: an `Explain` control pinned to the section's top-right corner and, once opened, an in-flow region between the section's head and body that lists the parts of the section worth explaining. It is a direct child of the section (a top-level panel, or a container marked `data-guide-host`) and shows one topic, named by a string literal.
// Nothing here floats: the control, the region and the numbered marks all live inside the section and move with it, and the marks are paint only (they take no pointer events), so a mark over a control never takes that control's click. A mark keeps clear of the text it points at: it sits on the target's corner while the corner is free, takes a free side when the corner holds a label, and is left out when no side is free, so the target's words always win over the number. Open state is local to the instance, so every guide starts closed and leaves with its section. Locate only scrolls and outlines; it changes no selection and performs no action.
// A topic is looked up under the owner that provides `guideOwner` (the route page), never under a route, and an anchor is resolved inside this section's own element when it is a part of the section (its id extends the topic's id), so a templated section never reaches a sibling instance.
const COMPACT = '(max-height: 560px)'
const LOCATE_MS = 1800

export default {
  name: 'SectionGuide',
  components: { HelpPopover, HelpTerms, HelpTooltip, UiProse },
  inject: { guideOwner: { default: null } },
  props: {
    topic: { type: String, required: true },
    // The title of a templated section, for the control's name; a static section takes the topic title.
    label: { type: String, default: '' },
    tooltipProse: { type: String, default: null },
  },
  data () {
    return { open: false, compact: false, activeKey: null, locatedKey: null, hoveredMarkKey: null, allDetail: false, detailOpen: {}, unavailableOpen: false, targets: {}, places: [], bounds: null, folded: false, marks: [], frames: [], announcement: '' }
  },
  computed: {
    definition () { return this.$store.getters['guide/topicOf'](this.guideOwner, this.topic) },
    highlightedKey () { return this.activeKey || this.hoveredMarkKey || this.locatedKey },
    title () { return this.label || (this.definition && this.definition.title) || '' },
    regionId () { return `section-guide-${this._uid}` },
    termIds () { return (this.definition && this.definition.terms) || [] },
    terms () { return this.termIds.map((id) => termById[id]).filter(Boolean) },
    hasDetail () { return this.entries.some(({ card }) => card.detail) || this.terms.length > 0 },
    singlePlain () { return this.items.length === 1 && !this.unavailable.length && !this.items[0].number && !this.items[0].target },
    showAllDetailToggle () { return this.entries.filter(({ card }) => card.detail).length > 1 },
    // A card with a part anchor (its id extends the topic's id) is numbered, in card order, whatever happens to be drawn; the numbers are decided by the ids alone.
    entries () {
      let number = 0

      return ((this.definition && this.definition.cards) || []).map((card, index) => {
        const part = Boolean(card.anchor) && card.anchor.startsWith(`${this.topic}.`)

        return { key: String(index), card, part, number: part ? ++number : 0 }
      })
    },
    hostedTitle () {
      const key = this.topic.split('.')[0]
      const route = key === 'empires' ? '/' : `/${key}`
      const page = PAGES.find((item) => item.route === route)

      return this.$route && this.$route.path !== route && page ? page.title : ''
    },
    // The cards without an anchor first, then the numbered parts, then the cards that point outside the section; a card whose target is not drawn leaves the list for the "not shown" group with its reason.
    groups () {
      const plain = []
      const parts = []
      const outside = []
      const absent = []

      for (const entry of this.entries) {
        const target = this.targets[entry.key]

        if (!entry.card.anchor) plain.push(entry)
        else if (target && target.el) (entry.part ? parts : outside).push({ ...entry, target })
        else absent.push({ ...entry, reason: unavailableReason({ part: entry.part, folded: this.folded, registered: Boolean(target && target.registered), hostedTitle: this.hostedTitle }) })
      }

      return { items: [...plain, ...parts, ...outside], absent }
    },
    items () { return this.groups.items },
    unavailable () { return this.groups.absent },
    current () { return this.items.find(({ key }) => key === this.activeKey) || this.items[0] || null },
  },
  watch: {
    open (open) {
      if (open) {
        this.startObserving()
        this.$nextTick(this.refresh)
      } else {
        this.stopObserving()
        this.clearOutline()
        this.marks = []
        this.frames = []
        this.activeKey = null
        this.locatedKey = null
        this.hoveredMarkKey = null
        this.announcement = ''
      }
    },
    '$store.state.guide.revision' () { this.schedule() },
    definition (definition) { if (!definition) this.open = false },
  },
  mounted () {
    this.query = window.matchMedia(COMPACT)
    this.compact = this.query.matches
    this.query.addEventListener('change', this.onCompact)
  },
  beforeDestroy () {
    this.query.removeEventListener('change', this.onCompact)
    this.stopObserving()
    this.clearOutline()
  },
  methods: {
    hostElement () { return this.$el.parentElement },
    onCompact (event) { this.compact = event.matches },
    // The part of the window a mark can be seen in: the app bar with its tab strip and the drawer are fixed over the page's own content, so a bubble level with them is cut in half. The section rail is transparent and the footer only covers the bottom of a section that has already left the window, so neither takes a mark away.
    visibleWindow () {
      const view = { left: 0, top: 0, right: window.innerWidth, bottom: window.innerHeight }

      for (const [selector, edge] of [['.v-app-bar', 'top'], ['.v-navigation-drawer', 'left']]) {
        const chrome = document.querySelector(selector)

        if (!chrome || getComputedStyle(chrome).position !== 'fixed') continue
        const rect = chrome.getBoundingClientRect()

        if (rect.width < 1 || rect.height < 1) continue
        if (edge === 'top' && rect.top <= view.top) view.top = Math.max(view.top, rect.bottom)
        if (edge === 'left' && rect.left <= view.left) view.left = Math.max(view.left, rect.right)
      }

      return view
    },
    toggle () {
      if (this.open) { this.close(false); return }
      Object.assign(this, this.measure())
      this.open = true
    },
    close (returnFocus) {
      this.open = false
      if (returnFocus) this.$nextTick(() => this.$refs.activator && this.$refs.activator.focus())
    },
    // Escape closes this guide when focus is on its control or inside its region, returns focus to the control, and is otherwise left alone, so a tooltip or popover opened inside it closes first (help-surfaces consumes that Escape before it reaches here) and an enclosing dialog closes next.
    onEscape (event) {
      if (!this.open || event.defaultPrevented) return
      event.preventDefault()
      event.stopPropagation()
      this.close(true)
    },
    detailShown (item) { return this.allDetail || Boolean(this.detailOpen[item.key]) },
    toggleDetail (item) { this.detailOpen = { ...this.detailOpen, [item.key]: !this.detailOpen[item.key] } },
    reducedMotion () { return window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches },
    // The first drawn element of the card's anchor: inside this section for a part of it, under the same owner for any other anchor.
    resolve (entry, host) {
      const id = entry.card.anchor

      return id ? resolveAnchor({ id, owner: this.guideOwner, host: entry.part ? host : null }) : { el: null, registered: false }
    },
    // The visible box of a target inside the section: the section's padding box narrowed by every scroller between the target and the section.
    sectionClip (el, host, hostRect) {
      const clip = { top: hostRect.top + host.clientTop, left: hostRect.left + host.clientLeft, right: hostRect.left + host.clientLeft + host.clientWidth, bottom: hostRect.top + host.clientTop + host.clientHeight }

      for (let parent = el; parent && parent !== host; parent = parent.parentElement) {
        const style = getComputedStyle(parent)

        if (!/(auto|scroll|hidden|clip)/.test(`${style.overflowX} ${style.overflowY}`)) continue
        const bounds = parent.getBoundingClientRect()
        clip.top = Math.max(clip.top, bounds.top)
        clip.left = Math.max(clip.left, bounds.left)
        clip.right = Math.min(clip.right, bounds.right)
        clip.bottom = Math.min(clip.bottom, bounds.bottom)
      }

      return clip
    },
    // The corner of a target counts as visible when it lies inside the section and inside every scroller between the two. Whether the window shows it, and whether the chrome covers it, is decided when the marks are placed, because that answer changes with a page scroll while this one does not.
    cornerVisible (el, host, hostRect) {
      const rect = el.getBoundingClientRect()
      const clip = this.sectionClip(el.parentElement, host, hostRect)

      return rect.left >= clip.left - 1 && rect.left < clip.right && rect.top >= clip.top - 1 && rect.top < clip.bottom
    },
    // The visible text of a target, in the viewport's coordinates: the union of its rendered text runs, each clipped by the section and by the scrollers above it. Marks must not cover it, because a mark that hides the words it points at is worse than a mark a little further away.
    textBox (el, host, hostRect) {
      const range = document.createRange()
      const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT)
      let box = null

      while (walker.nextNode()) {
        const node = walker.currentNode
        const style = node.parentElement ? getComputedStyle(node.parentElement) : null

        if (!style || style.visibility !== 'visible' || style.display === 'none' || !node.nodeValue || !node.nodeValue.trim()) continue
        const clip = this.sectionClip(node.parentElement, host, hostRect)
        range.selectNodeContents(node)
        for (const rect of range.getClientRects()) {
          const left = Math.max(rect.left, clip.left)
          const top = Math.max(rect.top, clip.top)
          const right = Math.min(rect.right, clip.right)
          const bottom = Math.min(rect.bottom, clip.bottom)

          if (right - left < 1 || bottom - top < 1) continue
          box = box ? { left: Math.min(box.left, left), top: Math.min(box.top, top), right: Math.max(box.right, right), bottom: Math.max(box.bottom, bottom) } : { left, top, right, bottom }
        }
      }

      return box
    },
    // Whether a bubble of 18 px at `box` covers the text, with a one-pixel gap so a mark never grazes a glyph.
    covers (box, text, gap = 1) {
      return Boolean(text) && box.left < text.right + gap && text.left - gap < box.left + 18 && box.top < text.bottom + gap && text.top - gap < box.top + 18
    },
    // A bubble sits on its target's corner unless that corner holds text: then it takes the first free side, above or below or beside, so the target's own words stay readable. It stays inside the section, and inside the part of the window the app bar leaves visible while its corner is there. When no side keeps it clear of the text, the text wins and the mark is not drawn.
    placeMark (corner, text, bounds, viewport, inWindow) {
      const size = 18
      const fit = (left, top) => ({
        left: Math.min(Math.max(left, bounds.left), Math.max(bounds.left, bounds.right - size)),
        top: Math.min(Math.max(top, bounds.top), Math.max(bounds.top, bounds.bottom - size)),
      })
      const inside = (box) => box.left >= bounds.left && box.top >= bounds.top && box.left + size <= bounds.right && box.top + size <= bounds.bottom
      const seen = (box) => box.left >= viewport.left && box.top >= viewport.top && box.left + size <= viewport.right && box.top + size <= viewport.bottom
      // A bubble that overlaps the visible window without fitting in it is cut by the chrome; the fallback below takes a hidden bubble rather than a cut one.
      const cut = (box) => !seen(box) && box.left < viewport.right && viewport.left < box.left + size && box.top < viewport.bottom && viewport.top < box.top + size
      const room = (box) => inside(box) && !this.covers(box, text) && (!inWindow || seen(box))
      const candidates = [
        fit(corner.x - size / 2, corner.y - size / 2),
        fit(corner.x - size / 2, text ? text.top - size - 1 : corner.y - size / 2),
        fit(corner.x - size / 2, text ? text.bottom + 1 : corner.y + size / 2),
        fit(text ? text.left - size - 1 : corner.x - size / 2, corner.y - size / 2),
        fit(text ? text.right + 1 : corner.x + size / 2, corner.y - size / 2),
      ]

      // The window edge is the one bound a mark may give up: the target's text stays readable even when the mark has to sit past it.
      return candidates.find(room) || candidates.find((box) => inside(box) && !this.covers(box, text) && !cut(box)) || null
    },
    // The leg of a mark that left its corner: a hairline from the corner to the nearest point of the bubble, omitted when the bubble still covers the corner or the leg would cross the text.
    leaderOf (box, corner, text) {
      const x = Math.min(Math.max(corner.x, box.left), box.left + 18)
      const y = Math.min(Math.max(corner.y, box.top), box.top + 18)
      const length = Math.sqrt((x - corner.x) ** 2 + (y - corner.y) ** 2)

      if (length < 1) return null
      if (text) {
        const span = { left: Math.min(corner.x, x), top: Math.min(corner.y, y), right: Math.max(corner.x, x), bottom: Math.max(corner.y, y) }

        if (span.left < text.right + 1 && text.left - 1 < span.right && span.top < text.bottom + 1 && text.top - 1 < span.bottom) return null
      }

      return { x: corner.x - box.left, y: corner.y - box.top, length, angle: Math.atan2(y - corner.y, x - corner.x) }
    },
    markStyle (mark) {
      const style = { left: `${mark.x}px`, top: `${mark.y}px` }

      if (mark.leader) Object.assign(style, { '--leader-x': `${mark.leader.x}px`, '--leader-y': `${mark.leader.y}px`, '--leader-length': `${mark.leader.length}px`, '--leader-angle': `${mark.leader.angle}rad` })

      return style
    },
    // The geometry of every mark in the section's own coordinates: the corner the mark sits on and the text it must not cover. It changes when the section reflows or a scroller inside it moves, and a walk of every text run costs more than a frame on a table section, so the page's own scroll only re-places these boxes.
    measure () {
      const host = this.hostElement()
      const hostRect = host.getBoundingClientRect()
      const origin = { left: hostRect.left + host.clientLeft, top: hostRect.top + host.clientTop }
      const targets = {}
      const places = []

      for (const entry of this.entries) {
        if (!entry.card.anchor) continue
        const { el, registered } = this.resolve(entry, host)

        targets[entry.key] = { el, registered }
        if (!el || !entry.part || !this.cornerVisible(el, host, hostRect)) continue
        const rect = el.getBoundingClientRect()
        const visible = this.textBox(el, host, hostRect)

        places.push({ key: entry.key, anchor: entry.card.anchor, number: entry.number, el, corner: { x: rect.left - origin.left, y: rect.top - origin.top }, box: { left: rect.left - origin.left, top: rect.top - origin.top, width: rect.width, height: rect.height }, text: visible && { left: visible.left - origin.left, top: visible.top - origin.top, right: visible.right - origin.left, bottom: visible.bottom - origin.top } })
      }

      return { targets, places, bounds: { left: 0, top: 0, right: host.clientWidth, bottom: host.clientHeight }, folded: host.hasAttribute('data-section-folded') }
    },
    // The marks of the measured boxes, bounded by the part of the window the app bar leaves: a page scroll moves those boxes through the window without changing them inside the section, so it re-places them from the cache. A corner the bar covers has nothing a mark could point at, so it loses its mark rather than gaining one under the bar; a corner the window does not show at all keeps the mark it had, which is drawn inside the section and out of sight.
    place () {
      if (!this.open || !this.bounds) return
      const host = this.hostElement()
      const isToolbar = (host.getAttribute('data-guide-host') || '').startsWith('toolbar')
      const hostRect = host.getBoundingClientRect()
      const origin = { left: hostRect.left + host.clientLeft, top: hostRect.top + host.clientTop }
      const view = this.visibleWindow()
      const viewport = { left: view.left - origin.left, top: view.top - origin.top, right: view.right - origin.left, bottom: view.bottom - origin.top }
      const marks = []
      const frames = []

      for (const spot of this.places) {
        const rect = spot.el.getBoundingClientRect()
        const onScreen = rect.left >= 0 && rect.left < window.innerWidth && rect.top >= 0 && rect.top < window.innerHeight
        const inView = rect.left >= view.left && rect.left < view.right && rect.top >= view.top && rect.top < view.bottom

        if (onScreen && !inView) continue
        const placed = this.placeMark(spot.corner, spot.text, this.bounds, viewport, inView)

        if (placed) {
          marks.push({ key: spot.key, anchor: spot.anchor, number: spot.number, x: placed.left, y: placed.top, leader: this.leaderOf(placed, spot.corner, spot.text) })
          const tight = spot.el.matches('.v-btn, .tool__btn-group') || this.places.some((other) => other !== spot && other.el.contains(spot.el))
          let pad = isToolbar ? 7 : 6

          if (tight) pad = 4
          const left = Math.max(1, spot.box.left - pad)
          const top = Math.max(1, spot.box.top - pad)
          const right = Math.min(this.bounds.right - 1, spot.box.left + spot.box.width + pad)
          const bottom = Math.min(this.bounds.bottom - 1, spot.box.top + spot.box.height + pad)

          if (right - left >= 4 && bottom - top >= 4) frames.push({ key: spot.key, anchor: spot.anchor, x: left, y: top, width: right - left, height: bottom - top })
        }
      }

      this.marks = marks
      this.frames = frames
    },
    refresh () {
      if (!this.open || !this.definition) return
      const measured = this.measure()

      Object.assign(this, measured)
      this.place()
      this.watchElements([this.hostElement(), ...Object.values(measured.targets).map(({ el }) => el).filter(Boolean)])
    },
    // Every scroll, resize and revision in a burst is coalesced into one frame, and that frame runs the burst's strongest request: a request that needs a measurement turns a pending placement into a measurement, and a placement request leaves a pending measurement alone. The choice cannot be made when the frame is booked, because a page scroll and a scroll inside the section can land in the same burst, and placing from boxes measured before the section's text moved leaves a mark on the words it must keep clear of.
    schedule (measure = true) {
      if (!this.open) return
      if (measure) this.pending = 'measure'
      else if (this.pending !== 'measure') this.pending = 'place'
      if (!this.frame) this.frame = requestAnimationFrame(this.runPending)
    },
    runPending () {
      const pending = this.pending

      this.frame = null
      this.pending = null
      if (pending === 'measure') this.refresh()
      else if (pending === 'place') this.place()
    },
    // A scroll inside the section moves its text against the marks, so it re-measures; a scroll of the page, or of a container above the section, moves the whole section through the window, so it re-places the measured boxes.
    onScroll (event) {
      this.schedule(this.hostElement().contains(event.target))
    },
    // Hovering a numbered mark highlights its matching description card without taking pointer events off the target.
    onHostPointerMove (event) {
      if (!this.open || !this.marks.length) { this.hoveredMarkKey = null; return }
      const host = this.pointerHost || this.hostElement()
      const rect = host.getBoundingClientRect()
      const x = event.clientX - (rect.left + host.clientLeft)
      const y = event.clientY - (rect.top + host.clientTop)
      const hit = this.marks.find((mark) => x >= mark.x - 2 && x <= mark.x + 20 && y >= mark.y - 2 && y <= mark.y + 20)

      this.hoveredMarkKey = hit ? hit.key : null
    },
    onHostPointerLeave () { this.hoveredMarkKey = null },
    selectCompact (item) {
      this.activeKey = item.key
      if (item.target) this.locate(item)
    },
    onItemClick (item, event) {
      if (!item || !item.target) return
      if (event && event.target && event.target.closest('button, a')) return
      if (window.getSelection && String(window.getSelection()).length > 0) return
      this.locate(item)
    },
    // The marks are watched while the guide is open: a resize anywhere in the section, a scroll anywhere in the page, or an anchor registering. A scroll is caught on the window in the capture phase because a scroller inside the section never bubbles its scroll out, while the page's own scroll moves a corner towards or behind the chrome. Each is coalesced to one frame.
    startObserving () {
      if (!this.pointerHost) {
        const host = this.hostElement()

        host.addEventListener('pointermove', this.onHostPointerMove, { passive: true })
        host.addEventListener('pointerleave', this.onHostPointerLeave)
        this.pointerHost = host
      }
      if (this.observer || typeof ResizeObserver === 'undefined') return
      this.observer = new ResizeObserver(this.schedule)
      this.observed = new Set()
      window.addEventListener('scroll', this.onScroll, { capture: true, passive: true })
      window.addEventListener('resize', this.schedule)
    },
    watchElements (elements) {
      if (!this.observer) return
      for (const el of this.observed) if (!elements.includes(el)) { this.observer.unobserve(el); this.observed.delete(el) }
      for (const el of elements) if (!this.observed.has(el)) { this.observer.observe(el); this.observed.add(el) }
    },
    stopObserving () {
      if (this.pointerHost) {
        this.pointerHost.removeEventListener('pointermove', this.onHostPointerMove)
        this.pointerHost.removeEventListener('pointerleave', this.onHostPointerLeave)
        this.pointerHost = null
      }
      if (!this.observer) return
      this.observer.disconnect()
      this.observer = null
      this.observed = null
      window.removeEventListener('scroll', this.onScroll, { capture: true })
      window.removeEventListener('resize', this.schedule)
      if (this.frame) cancelAnimationFrame(this.frame)
      this.frame = null
      this.pending = null
    },
    // Scrolling into view is the only action Locate takes.
    locate (item) {
      const el = item.target && item.target.el

      if (!el || !document.contains(el)) return
      el.scrollIntoView({ behavior: this.reducedMotion() ? 'auto' : 'smooth', block: 'center' })
      this.clearOutline()
      const framed = this.frames.some((frame) => frame.key === item.key)

      el.classList.add('guide-located')
      if (framed) el.classList.add('guide-located--framed')
      this.outlined = el
      this.locatedKey = item.key
      this.outlineTimer = setTimeout(this.clearOutline, LOCATE_MS)
      this.announcement = ''
      this.$nextTick(() => { this.announcement = `Located ${item.card.title}` })
    },
    clearOutline () {
      clearTimeout(this.outlineTimer)
      if (this.outlined) this.outlined.classList.remove('guide-located', 'guide-located--framed')
      this.outlined = null
      this.locatedKey = null
    },
  },
}
</script>

<style lang="scss">
// The host is the section: it positions the control and the marks, and is its own stacking context so nothing inside it can rise above the app bar, the section rail or a drawer, whatever its z-index.
.panel:has(> .section-guide),
[data-guide-host]:has(> .section-guide) {
  position: relative;
  isolation: isolate;
  anchor-scope: --guide-head;
}

// The control sits beside the heading; the head keeps clear of it. Toolbar hosts keep the button inline at the right edge so neither their controls nor their guides are pushed sideways.
.v-card.panel:has(> .section-guide) > .panel-head,
.panel:has(> .section-guide) > .panel-head { padding-right: 56px; anchor-name: --guide-head; }

[data-guide-host].v-card:has(> .section-guide) > .v-toolbar { anchor-name: --guide-head; }
[data-guide-host].v-card:has(> .section-guide) > .v-toolbar .v-toolbar__content { padding-right: 48px; }
[data-guide-host]:not(.panel):not(.v-card):not([data-guide-host^="toolbar"]):has(> .section-guide) > :first-child { padding-right: 40px; anchor-name: --guide-head; }

[data-guide-host^="toolbar"]:has(> .section-guide) {
  display: flex;
  flex-wrap: wrap;
  column-gap: 8px;
  align-items: flex-end;
  margin: -8px -8px 0;
  padding: 8px;
}

[data-guide-host="toolbar-center"]:has(> .section-guide) { align-items: center; }
[data-guide-host^="toolbar"]:has(> .section-guide) > :not(.section-guide) { flex: 1 1 0%; min-width: 0; }

.section-guide { display: contents; }

.section-guide__activator {
  position: absolute;
  top: 12px;
  right: 14px;
  z-index: 2;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 28px;
  height: 28px;
  padding: 0;
  border: 0;
  border-radius: 50%;
  background: none;
  color: var(--ae-muted);
  cursor: pointer;
}

@supports (anchor-name: --a) and (anchor-scope: --a) {
  .panel:has(> .section-guide) > .section-guide > .section-guide__activator,
  [data-guide-host].v-card:has(> .section-guide) > .section-guide > .section-guide__activator,
  [data-guide-host]:not(.panel):not(.v-card):not([data-guide-host^="toolbar"]):has(> .section-guide) > .section-guide > .section-guide__activator {
    position-anchor: --guide-head;
    top: anchor(top);
    bottom: anchor(bottom);
    margin-block: auto;
  }
}

[data-guide-host^="toolbar"]:has(> .section-guide) > .section-guide > .section-guide__activator { position: static; flex: 0 0 auto; margin-bottom: 6px; }
[data-guide-host="toolbar-center"]:has(> .section-guide) > .section-guide > .section-guide__activator { margin-bottom: 0; }
[data-guide-host]:not(.panel):not(.v-card):not([data-guide-host^="toolbar"]) > .section-guide > .section-guide__activator { top: 2px; right: 0; }
[data-guide-host].v-card > .section-guide > .section-guide__activator { top: 18px; right: 16px; color: rgba(255, 255, 255, 0.85); }

.section-guide__activator .v-icon { color: inherit; }
.section-guide__activator--open { color: var(--help-accent-text, var(--ae-primary)); }
.section-guide__activator:hover { color: var(--ae-ink); }
.section-guide__activator--open:hover { color: var(--help-accent-text, var(--ae-primary)); }
.section-guide__activator:focus-visible { outline: 2px solid var(--ae-primary); outline-offset: 1px; }

.section-guide__region {
  flex: 0 0 100%;
  width: 100%;
  min-width: 0;
  box-sizing: border-box;
  margin: 0;
  padding: 10px 16px;
  background: var(--ae-bg);
  color: var(--ae-ink);
  border-top: 1px solid var(--ae-border);
  border-bottom: 1px solid var(--ae-border);
  border-left: 3px solid var(--help-accent, var(--ae-primary));
  font-size: calc(12px * var(--ae-font-scale));
  line-height: calc(17px * var(--ae-font-scale));
}

[data-guide-host^="toolbar"] > .section-guide > .section-guide__region { margin-top: 10px; margin-bottom: 4px; }
[data-guide-host]:not(.panel):not(.v-card):not([data-guide-host^="toolbar"]) > .section-guide > .section-guide__region { margin-bottom: 10px; }

.section-guide__bar { display: flex; justify-content: flex-end; margin-bottom: 4px; }
.section-guide__top { display: flex; align-items: flex-start; justify-content: space-between; gap: 12px; margin-bottom: 4px; }
.section-guide__top .section-guide__strip { margin-bottom: 0; }

.section-guide__region .section-guide__items {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(min(260px, 100%), 1fr));
  gap: 8px 16px;
  margin: 0;
  padding: 0;
  list-style: none;
}

.section-guide__item { min-width: 0; padding: 8px 12px; border: 1.5px solid transparent; border-radius: 6px; transition: border-color 120ms ease, background-color 120ms ease; }
.section-guide__item--clickable { cursor: pointer; }
.section-guide__item--clickable:hover,
.section-guide__item--active { border-color: var(--help-accent, var(--ae-primary)); background: color-mix(in srgb, var(--help-accent, var(--ae-primary)) 5%, transparent); }
.section-guide__item-head { display: flex; align-items: center; gap: 8px; }
.section-guide__item-trigger { display: inline-flex; flex: 1 1 auto; align-items: center; gap: 8px; min-width: 0; padding: 0; border: 0; background: none; color: inherit; font: inherit; text-align: left; cursor: pointer; }
.section-guide__item-trigger:focus-visible { outline: 2px solid var(--ae-primary); outline-offset: 2px; border-radius: 3px; }
.section-guide__item-title { flex: 1 1 auto; min-width: 0; font-weight: 600; }
.section-guide__region p.section-guide__body { margin: 0; }
.section-guide__item-head + p.section-guide__body { margin-top: 4px; }
.section-guide__region p.section-guide__detail { margin: 6px 0 0; color: var(--ae-muted); font-size: calc(11px * var(--ae-font-scale)); line-height: calc(16px * var(--ae-font-scale)); }
.section-guide__actions { display: inline-flex; flex: 0 0 auto; gap: 12px; }
.section-guide__plain { display: flex; align-items: flex-start; gap: 16px; padding: 2px 0; border: 0; }
.section-guide__plain-copy { flex: 1 1 auto; min-width: 0; }

.section-guide__number,
.section-guide__mark {
  display: inline-grid;
  flex: 0 0 auto;
  place-items: center;
  width: 18px;
  height: 18px;
  border-radius: 50%;
  background: var(--help-accent-text, var(--ae-primary));
  color: var(--ae-on-fill);
  font-size: calc(11px * var(--ae-font-scale));
  font-weight: 700;
  line-height: 1;
}

// Marks are paint only: they take no pointer events and are hidden from assistive technology, so one over a control or a sortable head never takes that control's click.
.section-guide__marks { position: absolute; inset: 0; z-index: 3; overflow: hidden; pointer-events: none; }
.section-guide__frame { position: absolute; box-sizing: border-box; pointer-events: none; border: 1.5px dashed color-mix(in srgb, var(--help-accent, var(--ae-primary)) 42%, transparent); border-radius: 6px; }
.section-guide__frame--active { border: 2px solid var(--help-accent, var(--ae-primary)); border-radius: 6px; background: color-mix(in srgb, var(--help-accent, var(--ae-primary)) 6%, transparent); }
.section-guide__frame--located { box-shadow: 0 0 0 2px color-mix(in srgb, var(--help-accent, var(--ae-primary)) 24%, transparent); background: color-mix(in srgb, var(--help-accent, var(--ae-primary)) 9%, transparent); }
.section-guide__frame--dim,
.section-guide__mark--dim { opacity: 0.35; }
.section-guide__mark { position: absolute; pointer-events: none; box-shadow: 0 0 0 1px var(--ae-card); }
.section-guide__mark--active { box-shadow: 0 0 0 1px var(--ae-card), 0 0 0 3px var(--help-accent, var(--ae-primary)); }

// A mark that had to leave its target's corner for the label's sake keeps its connection with a hairline from the corner. It is paint only, like the mark, and is left out when it would cross the text.
.section-guide__mark--leader::before {
  content: '';
  position: absolute;
  left: var(--leader-x);
  top: var(--leader-y);
  width: var(--leader-length);
  height: 1px;
  background: var(--help-accent, var(--ae-primary));
  opacity: 0.55;
  transform: rotate(var(--leader-angle));
  transform-origin: 0 0;
}

.section-guide__action {
  padding: 0;
  border: 0;
  background: none;
  color: var(--help-accent-text, var(--ae-primary));
  font: inherit;
  font-size: calc(11px * var(--ae-font-scale));
  letter-spacing: normal;
  text-transform: none;
  white-space: nowrap;
  cursor: pointer;
}

.section-guide__action:hover { text-decoration: underline; }
.section-guide__action:focus-visible,
.section-guide__chip:focus-visible,
.section-guide__term:focus-visible { outline: 2px solid var(--ae-primary); outline-offset: 2px; }

.section-guide__unavailable { margin-top: 6px; }
.section-guide__region .section-guide__unavailable-list { margin: 4px 0 0; padding: 0; list-style: none; color: var(--ae-muted); }
.section-guide__unavailable-list li { display: flex; gap: 12px; }
.section-guide__reason { margin-left: auto; font-size: calc(11px * var(--ae-font-scale)); }

[data-guide-notice] { display: none !important; }

.panel:has(> .section-guide > .section-guide__region) [data-guide-notice],
[data-guide-host]:has(> .section-guide > .section-guide__region) [data-guide-notice] {
  display: block !important;
  margin: 8px 16px 12px !important;
  padding: 8px 12px !important;
  border: 1px solid color-mix(in srgb, var(--help-accent, var(--ae-primary)) 28%, var(--ae-border));
  border-left: 3px solid var(--help-accent, var(--ae-primary));
  border-radius: 0 5px 5px 0;
  background: var(--ae-bg);
  color: var(--ae-ink) !important;
  font-size: calc(12px * var(--ae-font-scale)) !important;
  line-height: calc(17px * var(--ae-font-scale)) !important;
}

.panel:has(> .section-guide > .section-guide__region) .panel-body [data-guide-notice],
[data-guide-host]:has(> .section-guide > .section-guide__region) .panel-body [data-guide-notice] { margin: 8px 0 4px !important; }

// A note that sits in the panel itself, not in its body, spans the panel like the guide's own insert.
.panel:has(> .section-guide > .section-guide__region) > [data-guide-notice],
[data-guide-host]:has(> .section-guide > .section-guide__region) > [data-guide-notice] {
  margin: 0 !important;
  padding: 10px 16px !important;
  border: 0;
  border-top: 1px solid var(--ae-border);
  border-bottom: 1px solid var(--ae-border);
  border-left: 3px solid var(--help-accent, var(--ae-primary));
  border-radius: 0;
}

.panel:has(> .section-guide > .section-guide__region) [data-guide-notice]::before,
[data-guide-host]:has(> .section-guide > .section-guide__region) [data-guide-notice]::before {
  content: 'Guide note';
  display: inline-block;
  margin-right: 8px;
  padding: 1px 6px;
  border-radius: 3px;
  background: color-mix(in srgb, var(--help-accent, var(--ae-primary)) 14%, transparent);
  color: var(--help-accent-text, var(--ae-primary));
  font-size: calc(10px * var(--ae-font-scale));
  font-weight: 700;
  letter-spacing: 0.04em;
  text-transform: uppercase;
  vertical-align: 1px;
}

.section-guide__foot { display: flex; flex-wrap: wrap; align-items: center; gap: 4px 16px; margin-top: 8px; padding-top: 6px; border-top: 1px solid var(--ae-border); }
.section-guide__terms { display: inline-flex; flex-wrap: wrap; align-items: center; gap: 4px 12px; }
.section-guide__block-title { color: var(--ae-muted); font-weight: 600; }
.section-guide__term { border-bottom: 1px dotted currentColor; cursor: help; }
.section-guide__terms-detail { margin: 6px 0 0; }

.section-guide__strip { display: flex; flex-wrap: wrap; gap: 4px 6px; margin-bottom: 4px; }

.section-guide__chip {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  padding: 2px 8px 2px 4px;
  border: 1px solid var(--ae-border);
  border-radius: 12px;
  background: none;
  color: var(--ae-ink);
  font: inherit;
  letter-spacing: normal;
  text-transform: none;
  cursor: pointer;
}

.section-guide__chip--active { border-color: var(--help-accent, var(--ae-primary)); box-shadow: inset 0 0 0 1px var(--help-accent, var(--ae-primary)); }
.section-guide__chip--highlighted { border-color: var(--help-accent, var(--ae-primary)); background: color-mix(in srgb, var(--help-accent, var(--ae-primary)) 8%, transparent); }
.section-guide__item--lone { padding: 4px 8px; }

.section-guide__status { position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); white-space: nowrap; }

// Where the window is short, a numbered strip of titles with the text of the selected one beneath it keeps a target and its explanation on screen together.
.section-guide__region--compact { padding-top: 6px; padding-bottom: 6px; }
</style>
