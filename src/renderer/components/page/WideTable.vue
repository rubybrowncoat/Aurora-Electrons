<template>
  <div class="wide-table">
    <div ref="scroller" class="wide-table__scroller" :tabindex="before || after ? 0 : null" :role="before || after ? 'region' : null" :aria-label="before || after ? label : null" data-wide-table @scroll.passive="measure"><slot /></div>
    <div v-if="before" class="wide-table__edge wide-table__edge--before" :style="{ bottom: `${bar}px` }" aria-hidden="true" data-edge="before" />
    <div v-if="after" class="wide-table__edge wide-table__edge--after" :style="{ bottom: `${bar}px` }" aria-hidden="true" data-edge="after" />
  </div>
</template>

<script>
// A table that scrolls sideways where the panel is narrower than it. The system's bar stands under the last row, which can lie below the window, so a shaded edge over the whole height says on which side columns are out of view. Only then can it be reached with the keyboard, under `label`, and scrolled with the arrow keys. The slot holds one table, the page's own or Vuetify's (`v-data-table`, `v-simple-table`), which then scrolls here and not in its own wrapper. A `v-data-table` with `fixed-header` or `height` does not belong inside, since it needs that wrapper to scroll.
export default {
  props: {
    label: { type: String, required: true },
  },
  data() {
    return { before: false, after: false, bar: 0 }
  },
  mounted() {
    this.observer = new ResizeObserver(() => this.measure())
    this.observer.observe(this.$refs.scroller)
    this.follow()
  },
  updated() {
    this.follow()
  },
  beforeDestroy() {
    this.observer.disconnect()
  },
  methods: {
    // Watches the table the slot holds now, which can come later or be replaced by another.
    follow() {
      const table = this.$refs.scroller.querySelector('table')

      if (table === this.table) {
        return
      }

      if (this.table) {
        this.observer.unobserve(this.table)
      }

      if (table) {
        this.observer.observe(table)
      }

      this.table = table
      this.measure()
    },

    // A pixel is left to rounding, since a scaled window scrolls by fractions.
    measure() {
      const { scrollLeft, scrollWidth, clientWidth, offsetHeight, clientHeight } = this.$refs.scroller

      this.before = scrollLeft > 1
      this.after = scrollWidth - clientWidth - scrollLeft > 1
      this.bar = offsetHeight - clientHeight
    },
  },
}
</script>

<style lang="scss" scoped>
.wide-table {
  position: relative;
}

.wide-table__scroller {
  container-type: inline-size;
  overflow-x: auto;

  &:focus-visible {
    outline: 2px solid var(--ae-primary);
    outline-offset: 2px;
  }
}

// Vuetify's table is as wide as its columns need, so its background goes with them, and its footer stays in view.
.wide-table__scroller ::v-deep {
  .v-data-table {
    min-width: min-content;
  }

  .v-data-table__wrapper {
    overflow: visible;
  }

  .v-data-footer {
    position: sticky;
    left: 0;
    max-width: 100cqi;
  }
}

// The line is soft beside a light panel, and with the shade under it still at least 3 to 1 against the panel in both themes.
.wide-table__edge {
  position: absolute;
  top: 0;
  width: 14px;
  pointer-events: none;
}

.wide-table__edge--before {
  left: 0;
  border-left: 1px solid color-mix(in srgb, var(--ae-muted) 60%, transparent);
  background: linear-gradient(to right, color-mix(in srgb, var(--ae-ink) 22%, transparent), transparent);
}

.wide-table__edge--after {
  right: 0;
  border-right: 1px solid color-mix(in srgb, var(--ae-muted) 60%, transparent);
  background: linear-gradient(to left, color-mix(in srgb, var(--ae-ink) 22%, transparent), transparent);
}
</style>
