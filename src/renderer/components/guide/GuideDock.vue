<template>
  <div class="guide-root">
    <div v-if="showMarkers" class="guide-markers">
      <button v-for="marker in markers"
              :key="marker.card"
              type="button"
              class="guide-marker"
              :class="{ 'guide-marker--active': marker.card === activeCard }"
              :style="{ top: marker.top + 'px', left: marker.left + 'px' }"
              :aria-label="`Explanation ${marker.card + 1}: ${marker.title}`"
              @click="setActiveCard(marker.card)">
        {{ marker.card + 1 }}
      </button>
    </div>

    <section v-if="open && !collapsed" ref="dock" class="guide-dock" aria-label="Contextual page guide" aria-live="polite">
      <header class="guide-head">
        <span class="guide-mark"><v-icon small>mdi-help-circle-outline</v-icon></span>
        <div class="guide-heading">
          <h2 id="guide-title">{{ currentTopic ? currentTopic.title : 'Guide' }}</h2>
          <p>{{ currentTopic ? currentTopic.subtitle : '' }}</p>
        </div>
        <button type="button" class="guide-collapse" aria-label="Minimize guide" @click="setCollapsed(true)">
          <v-icon small>mdi-chevron-down</v-icon>
        </button>
        <button type="button" class="guide-close" aria-label="Close guide" @click="close">
          <span>Close</span><kbd>Esc</kbd>
        </button>
      </header>

      <div v-if="!reference && topics.length" class="topicbar" role="tablist" aria-label="Guide topics">
        <button v-for="topic in topics" :id="`guide-tab-${topic.id}`" :key="topic.id" type="button" role="tab" class="topic-tab" :class="{ 'topic-tab--active': topic.id === currentTopicId }" :aria-selected="topic.id === currentTopicId ? 'true' : 'false'" :tabindex="topic.id === currentTopicId ? 0 : -1" aria-controls="guide-topic-panel" @keydown="moveTopic($event, topic.id)" @click="pickTopic(topic.id)">
          {{ topic.title }}
        </button>
        <span class="view-count">{{ topicIndex + 1 }} / {{ topics.length || 1 }}</span>
      </div>

      <div id="guide-topic-panel" class="guide-body" :role="reference || !topics.length ? null : 'tabpanel'" :aria-labelledby="currentTopic ? `guide-tab-${currentTopic.id}` : null" tabindex="0">
        <p v-if="!topics.length" data-guide-empty>This page has no guidance yet.</p>
        <template v-if="!reference">
          <div v-for="(card, ci) in cards"
               :key="card.title"
               class="guide-card"
               :class="{ 'guide-card--active': ci === activeCard }"
               @click="setActiveCard(ci)">
            <div class="guide-card-head">
              <span class="guide-number">{{ ci + 1 }}</span>
              <span class="guide-card-title">{{ card.title }}</span>
            </div>
            <p>{{ card.body }}</p>
            <div v-if="card.detail && ci === detailOpen" class="guide-detail">{{ card.detail }}</div>
            <div class="guide-card-actions">
              <button v-if="card.detail" type="button" class="text-button" @click.stop="detailOpen = detailOpen === ci ? null : ci">
                {{ detailOpen === ci ? 'Less detail' : 'More detail' }}
              </button>
              <span v-if="card.anchor && !available[card.anchor]" class="guide-unavailable">Not on this screen</span>
              <button v-else-if="card.anchor" type="button" class="text-button" @click.stop="locate(card.anchor)">Locate</button>
            </div>
          </div>
          <help-terms v-if="currentTopic && currentTopic.terms && currentTopic.terms.length" :ids="currentTopic.terms" />
        </template>
        <template v-else>
          <section v-for="topic in topics" :key="`ref-${topic.id}`" class="guide-reference-topic">
            <h3>{{ topic.title }}</h3>
            <p class="guide-reference-sub">{{ topic.subtitle }}</p>
            <dl>
              <template v-for="card in topic.cards">
                <dt :key="`dt-${topic.id}-${card.title}`">{{ card.title }}</dt>
                <dd :key="`dd-${topic.id}-${card.title}`">{{ card.body }}<template v-if="card.detail"> {{ card.detail }}</template></dd>
              </template>
            </dl>
            <help-terms v-if="topic.terms && topic.terms.length" :ids="topic.terms" />
          </section>
        </template>
      </div>

      <footer class="guide-bottom">
        <span v-if="topics.length" class="guide-hint">Guidance does not change the page.</span>
        <button v-if="topics.length" type="button" class="text-button" @click="reference = !reference">{{ reference ? 'Back to this topic' : 'Full reference' }}</button>
        <div v-if="topics.length > 1" class="guide-pager">
          <button type="button" :disabled="topicIndex === 0" @click="step(-1)"><v-icon small>mdi-chevron-left</v-icon> Previous</button>
          <button type="button" :disabled="topicIndex >= topics.length - 1" @click="step(1)">Next <v-icon small>mdi-chevron-right</v-icon></button>
        </div>
      </footer>
    </section>

    <button v-else-if="open && collapsed" type="button" class="guide-restore" @click="setCollapsed(false)">
      <v-icon small>mdi-help-circle-outline</v-icon> Guide
    </button>
  </div>
</template>

<script>
import { mapGetters, mapMutations, mapActions } from 'vuex'

import HelpTerms from '../help/HelpTerms.vue'
import { pushHelpSurface, removeHelpSurface } from '../../utilities/help-surfaces'
import { readAnchors } from '../../utilities/guide/anchor-registry'

// The contextual guide: a docked, non-modal overlay of named topics, each a small group of explanations tied to
// numbered markers over the areas they describe. It is off until opened, closes and stays closed, minimizes to a
// restore chip, and never changes a selection or performs an application action: Locate only scrolls and outlines.
// Content comes from the `guide-topics` mixin's definitions, never a second copy.
export default {
  name: 'GuideDock',
  components: { HelpTerms },
  data () {
    return {
      anchors: readAnchors(),
      detailOpen: null,
      reference: false,
      // The rect of each anchored area, refreshed on scroll and resize; empty while the guide is closed.
      rects: {},
      available: {},
    }
  },
  computed: {
    ...mapGetters('guide', ['open', 'collapsed', 'topics', 'cards', 'currentTopic', 'topicIndex']),
    currentTopicId () { return this.currentTopic ? this.currentTopic.id : null },
    activeCard () { return this.$store.state.guide.activeCard },
    showMarkers () { return this.open && !this.collapsed && !this.reference },
    markers () {
      return this.cards
        .map((card, cardIndex) => ({ card: cardIndex, title: card.title, anchor: card.anchor }))
        .filter(({ anchor }) => anchor && this.rects[anchor])
        .map(({ card, title, anchor }) => ({ card, title, ...this.rects[anchor] }))
    },
  },
  watch: {
    open (open) {
      if (open) {
        pushHelpSurface(this)
        this.reference = false
        this.detailOpen = null
        this.trackLayout()
        this.$nextTick(() => { this.refreshRects(); this.measureDock() })
      } else {
        removeHelpSurface(this)
        this.clearOutline()
        this.stopTracking()
        this.stopDockObserver()
        this.rects = {}
        document.documentElement.style.removeProperty('--guide-space')
      }
    },
    collapsed () { this.refreshRects(); this.measureDock() },
    // A topic or card change can bring new areas into the page; re-measure before painting markers.
    currentTopicId () { this.detailOpen = null; this.clearOutline(); this.$nextTick(this.refreshRects) },
    activeCard () { this.$nextTick(this.refreshRects) },
    '$store.state.guide.revision' () { this.anchors = readAnchors() },
    anchors () { this.observeAnchors(); this.$nextTick(this.refreshRects) },
    '$route.path' () { this.clearOutline(); this.reference = false; this.detailOpen = null; this.$nextTick(this.refreshRects) },
  },
  mounted () {
    if (this.open) {
      pushHelpSurface(this)
      this.trackLayout()
    }
  },
  updated () {
    if (this.$refs.dock !== this.observedDock) {
      this.stopDockObserver()
      if (this.$refs.dock) this.measureDock()
      else document.documentElement.style.removeProperty('--guide-space')
    }
  },
  beforeDestroy () {
    removeHelpSurface(this)
    this.clearOutline()
    this.stopTracking()
    this.stopDockObserver()
    document.documentElement.style.removeProperty('--guide-space')
  },
  methods: {
    ...mapMutations('guide', ['setCollapsed', 'setActiveCard', 'setTopicId']),
    ...mapActions('guide', { closeGuide: 'close' }),
    // Closing the guide also hands focus back to whatever opened it, when the reader was inside the dock.
    close () {
      const focusWasInside = this.$refs.dock && this.$refs.dock.contains(document.activeElement)

      this.closeGuide()
      if (focusWasInside) {
        const trigger = document.querySelector('[data-guide-toggle]')

        this.$nextTick(() => trigger && trigger.focus())
      }
    },
    onHelpEscape () { this.close(); return true },
    measureDock () {
      const dock = this.$refs.dock

      if (!dock) return

      document.documentElement.style.setProperty('--guide-space', `${Math.round(dock.offsetHeight + 24)}px`)
      this.startDockObserver()
    },
    startDockObserver () {
      if (this._dockObserver || typeof ResizeObserver === 'undefined') return

      this._dockObserver = new ResizeObserver(() => this.measureDock())
      this.observedDock = this.$refs.dock
      this._dockObserver.observe(this.$refs.dock)
    },
    stopDockObserver () {
      if (!this._dockObserver) return

      this._dockObserver.disconnect()
      this._dockObserver = null
      this.observedDock = null
    },
    pickTopic (id) { this.setTopicId(id); this.detailOpen = null },
    moveTopic (event, id) {
      const index = this.topics.findIndex((topic) => topic.id === id)
      const next = event.key === 'Home' ? 0 : event.key === 'End' ? this.topics.length - 1 : event.key === 'ArrowRight' ? (index + 1) % this.topics.length : event.key === 'ArrowLeft' ? (index + this.topics.length - 1) % this.topics.length : null
      if (next === null) return
      event.preventDefault()
      this.pickTopic(this.topics[next].id)
      this.$nextTick(() => this.$refs.dock.querySelectorAll('[role="tab"]')[next].focus())
    },
    step (direction) {
      const next = this.topics[this.topicIndex + direction]

      if (next) this.pickTopic(next.id)
    },
    reducedMotion () {
      return window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches
    },
    // Scrolling into view is the only action Locate takes; the page's own state is untouched.
    locate (anchor) {
      const el = this.anchors[anchor] && this.anchors[anchor].el

      if (!el || !document.contains(el)) return

      el.scrollIntoView({ behavior: this.reducedMotion() ? 'auto' : 'smooth', block: 'center' })
      this.clearOutline()
      el.classList.add('guide-located')
      this.outlined = el
      this.outlineTimer = setTimeout(this.clearOutline, 1800)
      this.refreshRects()
    },
    clearOutline () {
      clearTimeout(this.outlineTimer)
      if (this.outlined) this.outlined.classList.remove('guide-located')
      this.outlined = null
    },
    trackLayout () {
      if (this._onReflow) return

      this._onReflow = () => this.scheduleRects()
      window.addEventListener('scroll', this._onReflow, true)
      window.addEventListener('resize', this._onReflow)
      this._anchorObserver = new ResizeObserver(this._onReflow)
      this.observeAnchors()
    },
    observeAnchors () {
      if (!this._anchorObserver) return
      this._anchorObserver.disconnect()
      Object.values(this.anchors).forEach(({ el }) => { if (document.contains(el)) this._anchorObserver.observe(el) })
    },
    stopTracking () {
      if (!this._onReflow) return

      window.removeEventListener('scroll', this._onReflow, true)
      window.removeEventListener('resize', this._onReflow)
      this._onReflow = null
      if (this._anchorObserver) this._anchorObserver.disconnect()
      this._anchorObserver = null
      if (this._rectFrame) cancelAnimationFrame(this._rectFrame)
      this._rectFrame = null
    },
    scheduleRects () {
      if (this._rectFrame) return

      this._rectFrame = requestAnimationFrame(() => {
        this._rectFrame = null
        this.refreshRects()
      })
    },
    refreshRects () {
      if (!this.showMarkers) { this.rects = {}; return }
      this.available = Object.fromEntries(this.cards.filter(({ anchor }) => anchor).map(({ anchor }) => {
        const entry = this.anchors[anchor]
        return [anchor, Boolean(entry && document.contains(entry.el) && entry.el.getClientRects().length)]
      }))

      const rects = {}

      this.cards.forEach(({ anchor }) => {
        const entry = anchor && this.anchors[anchor]
        const el = entry && entry.el

        if (!el || !document.contains(el) || el.offsetParent === null) return

        const rect = el.getBoundingClientRect()
        const clip = { top: 0, left: 0, right: window.innerWidth, bottom: window.innerHeight }
        for (let parent = el.parentElement; parent && parent !== document.body; parent = parent.parentElement) {
          const style = getComputedStyle(parent)
          if (!/(auto|scroll|hidden|clip)/.test(`${style.overflowX} ${style.overflowY}`)) continue
          const bounds = parent.getBoundingClientRect()
          clip.top = Math.max(clip.top, bounds.top)
          clip.left = Math.max(clip.left, bounds.left)
          clip.right = Math.min(clip.right, bounds.right)
          clip.bottom = Math.min(clip.bottom, bounds.bottom)
        }
        if (rect.bottom <= clip.top || rect.top >= clip.bottom || rect.right <= clip.left || rect.left >= clip.right) return
        rects[anchor] = { top: Math.max(14, rect.top, clip.top) - 10, left: Math.max(14, rect.left, clip.left) - 10 }
      })

      this.rects = rects
    },
  },
}
</script>

<style lang="scss" scoped>
.guide-root { position: relative; }

.guide-markers { position: fixed; inset: 0; z-index: 6; pointer-events: none; }

.guide-marker {
  position: absolute;
  width: 22px;
  height: 22px;
  padding: 0;
  display: grid;
  place-items: center;
  border-radius: 50%;
  border: 1px solid var(--ae-primary);
  background: var(--ae-card);
  color: var(--ae-on-fill);
  background: var(--ae-primary);
  font-size: calc(11px * var(--ae-font-scale));
  font-weight: 700;
  line-height: 1;
  cursor: pointer;
  pointer-events: auto;
  box-shadow: 0 1px 4px rgba(0, 0, 0, .25);
}

.guide-marker--active { outline: 2px solid var(--ae-primary); outline-offset: 2px; }

.guide-dock {
  position: fixed;
  right: 16px;
  bottom: calc(52px + var(--guide-space-offset, 0px));
  z-index: 7;
  width: min(360px, calc(100vw - 120px));
  max-height: min(46vh, 420px);
  display: flex;
  flex-direction: column;
  overflow: hidden;
  background: var(--ae-card);
  color: var(--ae-ink);
  border: 1px solid var(--ae-border);
  border-radius: 8px;
  box-shadow: 0 8px 28px rgba(0, 0, 0, .22);
}

.guide-restore {
  position: fixed;
  right: 16px;
  bottom: 52px;
  z-index: 7;
  display: inline-flex;
  align-items: center;
  gap: 6px;
  padding: 6px 10px;
  background: var(--ae-card);
  color: var(--ae-ink);
  border: 1px solid var(--ae-border);
  border-radius: 6px;
  cursor: pointer;
}

.guide-head,
.guide-bottom { display: flex; align-items: center; gap: 8px; padding: 8px 10px; }

.guide-head { border-bottom: 1px solid var(--ae-border); }
.guide-bottom { border-top: 1px solid var(--ae-border); font-size: calc(11px * var(--ae-font-scale)); }

.guide-heading { flex: 1; min-width: 0; }
.guide-heading h2 { margin: 0; font-size: calc(13px * var(--ae-font-scale)); font-weight: 600; }
.guide-heading p { margin: 0; color: var(--ae-muted); font-size: calc(11px * var(--ae-font-scale)); }

.guide-collapse,
.guide-close {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  padding: 2px 6px;
  background: none;
  border: 0;
  color: var(--ae-muted);
  cursor: pointer;
  font-size: calc(11px * var(--ae-font-scale));
}

.guide-collapse:hover, .guide-close:hover, .guide-collapse:focus-visible, .guide-close:focus-visible { color: var(--ae-ink); }

.topicbar { display: flex; flex-wrap: wrap; gap: 6px; padding: 6px 10px; border-bottom: 1px solid var(--ae-border); }

.topic-tab {
  padding: 3px 8px;
  font-size: calc(11px * var(--ae-font-scale));
  background: var(--ae-bg);
  color: var(--ae-muted);
  border: 1px solid var(--ae-border);
  border-radius: 4px;
  cursor: pointer;
}

.topic-tab--active { color: var(--ae-on-fill); background: var(--ae-primary); border-color: var(--ae-primary); }

.view-count { margin-left: auto; color: var(--ae-muted); font-size: calc(11px * var(--ae-font-scale)); }

.guide-body { flex: 1; overflow: auto; padding: 8px 10px; }

.guide-card { padding: 6px 8px; margin-bottom: 6px; border: 1px solid var(--ae-border); border-radius: 6px; cursor: pointer; }
.guide-card--active { border-color: var(--ae-primary); }
.guide-card-head { display: flex; align-items: center; gap: 8px; }
.guide-card-title { font-size: calc(12px * var(--ae-font-scale)); font-weight: 600; }
.guide-card p { margin: 4px 0 0; font-size: calc(12px * var(--ae-font-scale)); line-height: calc(17px * var(--ae-font-scale)); }
.guide-detail { margin-top: 4px; font-size: calc(11px * var(--ae-font-scale)); color: var(--ae-muted); }
.guide-card-actions { display: flex; gap: 8px; margin-top: 4px; }
.guide-unavailable { font-size: calc(11px * var(--ae-font-scale)); color: var(--ae-muted); }

.guide-reference-topic { margin-bottom: 10px; }
.guide-reference-topic h3 { margin: 0 0 2px; font-size: calc(12px * var(--ae-font-scale)); }
.guide-reference-sub { margin: 0 0 4px; color: var(--ae-muted); font-size: calc(11px * var(--ae-font-scale)); }
.guide-reference-topic dl { margin: 0; }
.guide-reference-topic dt { font-weight: 600; font-size: calc(11px * var(--ae-font-scale)); margin-top: 4px; }
.guide-reference-topic dd { margin: 0; font-size: calc(11px * var(--ae-font-scale)); line-height: calc(16px * var(--ae-font-scale)); }

.guide-hint { color: var(--ae-muted); }
.guide-bottom { flex-wrap: wrap; }
.guide-hint { flex-basis: 100%; }
.guide-root .text-button { background: none; border: 0; padding: 0; color: var(--ae-primary); font-size: calc(11px * var(--ae-font-scale)); text-transform: none; letter-spacing: normal; white-space: nowrap; }
.guide-pager button { display: inline-flex; align-items: center; white-space: nowrap; }
.guide-pager { margin-left: auto; display: flex; gap: 6px; }

@media (max-height: 640px) {
  .guide-dock { max-height: 60vh; }
}

@media (prefers-reduced-motion: reduce) {
  .guide-marker, .guide-card { transition: none; }
}
</style>
