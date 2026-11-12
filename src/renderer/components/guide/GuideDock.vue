<template>
  <div class="guide-root">
    <div v-if="showMarkers" class="guide-markers" aria-hidden="true">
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

      <div v-if="!reference" class="topicbar" role="tablist" aria-label="Guide topics">
        <button v-for="topic in topics"
                :key="topic.id"
                type="button"
                role="tab"
                class="topic-tab"
                :class="{ 'topic-tab--active': topic.id === currentTopicId }"
                :aria-selected="topic.id === currentTopicId ? 'true' : 'false'"
                @click="pickTopic(topic.id)">
          {{ topic.title }}
        </button>
        <span class="view-count">{{ topicIndex + 1 }} / {{ topics.length || 1 }}</span>
      </div>

      <div class="guide-body" :role="reference ? null : 'tabpanel'" tabindex="0" @keydown.esc="close">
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
              <span v-if="card.anchor && !available[card.anchor]" class="guide-unavailable" title>Not on this screen</span>
              <button v-else-if="card.anchor" type="button" class="text-button" @click.stop="locate(card.anchor)">Locate</button>
            </div>
          </div>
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
          </section>
        </template>
      </div>

      <footer class="guide-bottom">
        <span class="guide-hint">Select a number to read its explanation. The page stays usable.</span>
        <button type="button" class="text-button" @click="reference = !reference">{{ reference ? 'Back to this topic' : 'Full reference' }}</button>
        <div class="guide-pager">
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

import { pushHelpSurface, removeHelpSurface, isTopHelpSurface } from '../../utilities/help-surfaces'

// The contextual guide: a docked, non-modal overlay of named topics, each a small group of explanations tied to
// numbered markers over the areas they describe. It is off until opened, closes and stays closed, minimizes to a
// restore chip, and never changes a selection or performs an application action: Locate only scrolls and outlines.
// Content comes from the `guide-topics` mixin's definitions, never a second copy.
export default {
  name: 'GuideDock',
  data () {
    return {
      detailOpen: null,
      reference: false,
      // The rect of each anchored area, refreshed on scroll and resize; empty while the guide is closed.
      rects: {},
    }
  },
  computed: {
    ...mapGetters('guide', ['open', 'collapsed', 'topics', 'cards', 'currentTopic', 'topicIndex', 'anchors']),
    currentTopicId () { return this.currentTopic ? this.currentTopic.id : null },
    activeCard () { return this.$store.state.guide.activeCard },
    showMarkers () { return this.open && !this.collapsed && !this.reference },
    // Whether each anchor of the current topic is actually mounted and visible.
    available () {
      const seen = {}

      this.cards.forEach(({ anchor }) => {
        if (anchor) {
          const el = this.anchors[anchor] && this.anchors[anchor].el

          seen[anchor] = Boolean(el) && document.contains(el) && el.offsetParent !== null
        }
      })

      return seen
    },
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
        this.stopTracking()
        this.stopDockObserver()
        this.rects = {}
        document.documentElement.style.setProperty('--guide-space', '0px')
      }
    },
    collapsed () { this.refreshRects(); this.measureDock() },
    // A topic or card change can bring new areas into the page; re-measure before painting markers.
    currentTopicId () { this.$nextTick(this.refreshRects) },
    activeCard () { this.$nextTick(this.refreshRects) },
    '$route.path' () { this.$nextTick(this.refreshRects) },
  },
  mounted () {
    // One document-level Escape arbiter: the guide yields to a surface it sits behind (a dialog, a menu, a
    // provenance popover), and closes itself when focus is elsewhere, keeping the close button's promise.
    document.addEventListener('keydown', this.onEscape)
    if (this.open) {
      pushHelpSurface(this)
      this.trackLayout()
    }
  },
  beforeDestroy () {
    document.removeEventListener('keydown', this.onEscape)
    removeHelpSurface(this)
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
    onEscape (event) {
      if (event.key !== 'Escape' || !this.open || this.collapsed) return

      // Another help surface opened after the guide (a popover, a menu): it owns the press.
      if (!isTopHelpSurface(this)) return

      const active = document.activeElement
      const insideDock = this.$refs.dock && active && this.$refs.dock.contains(active)
      const onToggle = active && active.closest && active.closest('[data-guide-toggle]')
      // A surface stacked above the guide (a dialog, a menu, a popover) owns the key; the guide must not
      // dismiss it, and must not close in the same press.
      const aboveOverlay = active && active.closest && active.closest('.v-dialog, .v-menu__content, .v-overflowed-activate')

      if (aboveOverlay) return
      if (insideDock || onToggle || !active || active === document.body) this.close()
    },
    measureDock () {
      const dock = this.$refs.dock

      if (!dock) return

      document.documentElement.style.setProperty('--guide-space', `${Math.round(dock.offsetHeight + 24)}px`)
      this.startDockObserver()
    },
    startDockObserver () {
      if (this._dockObserver || typeof ResizeObserver === 'undefined') return

      this._dockObserver = new ResizeObserver(() => this.measureDock())
      this._dockObserver.observe(this.$refs.dock)
    },
    stopDockObserver () {
      if (!this._dockObserver) return

      this._dockObserver.disconnect()
      this._dockObserver = null
    },
    pickTopic (id) { this.setTopicId(id); this.detailOpen = null },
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
      this.refreshRects()
    },
    trackLayout () {
      if (this._onReflow) return

      this._onReflow = () => this.scheduleRects()
      window.addEventListener('scroll', this._onReflow, true)
      window.addEventListener('resize', this._onReflow)
    },
    stopTracking () {
      if (!this._onReflow) return

      window.removeEventListener('scroll', this._onReflow, true)
      window.removeEventListener('resize', this._onReflow)
      this._onReflow = null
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

      const rects = {}

      this.cards.forEach(({ anchor }) => {
        const entry = anchor && this.anchors[anchor]
        const el = entry && entry.el

        if (!el || !document.contains(el) || el.offsetParent === null) return

        const { top, left, bottom } = el.getBoundingClientRect()

        if (bottom < 0 || top > window.innerHeight) return

        rects[anchor] = { top: Math.max(4, top) - 10, left: Math.max(4, left) - 10 }
      })

      // Markers follow the active card's anchor; the rest of the topic's anchors show their number as well.
      const activeAnchor = (this.cards[this.activeCard] || {}).anchor

      if (activeAnchor && !rects[activeAnchor]) this.rects = {}
      else this.rects = rects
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
.guide-pager { margin-left: auto; display: flex; gap: 6px; }

@media (max-height: 640px) {
  .guide-dock { max-height: 60vh; }
}

@media (prefers-reduced-motion: reduce) {
  .guide-marker, .guide-card { transition: none; }
}
</style>
