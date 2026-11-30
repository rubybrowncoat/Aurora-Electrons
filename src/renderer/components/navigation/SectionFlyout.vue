<template>
  <flyout-panel class="section-flyout" :title="section.title" :meta="`${pages.filter(({ planned }) => !planned).length} pages${shortcut ? ` · Ctrl ${shortcut}` : ''}`">
    <div v-for="page in pages" :key="page.route" class="section-flyout__item" :class="{ 'section-flyout__item--active': page.route === activeRoute, 'section-flyout__item--disabled': page.disabled || page.planned }" role="link" :tabindex="page.disabled || page.planned ? -1 : 0" @click="page.disabled || page.planned || $emit('go', page.route)" @keydown.enter="page.disabled || page.planned || $emit('go', page.route)">
      <div class="section-flyout__icon">
        <v-icon size="20">{{ page.icon }}</v-icon>
      </div>
      <div class="section-flyout__name">{{ page.title }}</div>
      <div>
        <v-chip v-if="page.planned" x-small label>Planned</v-chip>
        <v-chip v-else-if="page.wip" x-small label color="warning" data-wip-chip>WIP</v-chip>
      </div>
      <div class="section-flyout__blurb">{{ page.blurb }}</div>
      <div v-if="page.peekable" class="section-flyout__peek">
        <transition name="peek-fade">
          <span v-if="peeks[page.route]">{{ peeks[page.route] }}</span>
        </transition>
      </div>
    </div>

    <template #foot><kbd>Ctrl K</kbd> search every page <kbd>Alt ←</kbd> back</template>
  </flyout-panel>
</template>

<script>
import FlyoutPanel from './FlyoutPanel.vue'

export default {
  components: {
    FlyoutPanel,
  },
  props: {
    section: {
      type: Object,
      required: true,
    },
    // The section's pages, each with a `disabled` flag; `planned` ones are listed but can't be opened.
    pages: {
      type: Array,
      required: true,
    },
    activeRoute: {
      type: String,
      required: true,
    },
    // The section's Ctrl+<n> key, null for a category past the ninth, which has none.
    shortcut: {
      type: Number,
      default: null,
    },
    // route -> the live line under a `peekable` page, once it has loaded.
    peeks: {
      type: Object,
      default: () => ({}),
    },
  },
}
</script>

<style lang="scss" scoped>
.section-flyout__item {
  display: grid;
  grid-template-columns: 36px 1fr auto;
  gap: 2px 12px;
  align-items: start;
  padding: 10px;
  border-radius: 8px;
  cursor: pointer;
  color: var(--ae-ink);

  &:not(.section-flyout__item--disabled):hover {
    background: var(--ae-hover);
  }
}

.section-flyout__item--active {
  background: var(--sc-soft);
}

.section-flyout__item--disabled {
  opacity: .55;
  cursor: default;
}

.section-flyout__icon {
  grid-row: span 2;
  width: 36px;
  height: 36px;
  border-radius: 9px;
  display: grid;
  place-items: center;
  background: var(--sc-tint);

  .v-icon {
    color: var(--sc) !important;
  }
}

.section-flyout__name {
  font-size: calc(14px * var(--ae-font-scale));
  font-weight: 500;
}

.section-flyout__blurb {
  grid-column: 2 / 4;
  font-size: calc(12px * var(--ae-font-scale));
  line-height: 1.4;
  color: var(--ae-muted);
}

.section-flyout__peek {
  grid-column: 2 / 4;
  min-height: 16px;
  padding-top: 4px;
  font-family: var(--ae-mono);
  font-size: calc(11px * var(--ae-font-scale));
  line-height: calc(12px * var(--ae-font-scale));
  color: var(--ae-ink);
  opacity: .8;
}

.peek-fade-enter-active {
  transition: opacity .25s ease;
}

.peek-fade-enter {
  opacity: 0;
}
</style>
