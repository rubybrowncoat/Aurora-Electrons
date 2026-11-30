<template>
  <button type="button" class="section-fold" data-section-fold :aria-expanded="folded ? 'false' : 'true'" :aria-label="folded ? 'Unfold the section' : 'Fold the section'" @click.stop="toggle"><v-icon small>{{ folded ? 'mdi-chevron-right' : 'mdi-chevron-down' }}</v-icon></button>
</template>

<script>
// The fold toggle at the start of a section's title (components/page/PageSection.vue). It names no `aria-controls`: what it hides is every part of the section but the head it sits in, which has no single element to point at. A fold or unfold made here lasts for this session; it is kept past a restart only as the section's "starts folded" choice in the Sections drawer.
export default {
  name: 'SectionFold',
  props: {
    section: { type: String, required: true },
    folded: { type: Boolean, default: false },
  },
  methods: {
    toggle () {
      this.$store.dispatch('sections/fold', { key: this.section, folded: !this.folded })
    },
  },
}
</script>

<style lang="scss" scoped>
.section-fold {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 20px;
  height: 20px;
  margin-right: 4px;
  padding: 0;
  border: 0;
  border-radius: 50%;
  background: none;
  color: var(--ae-muted);
  vertical-align: middle;
  cursor: pointer;

  &:hover {
    color: var(--ae-ink);
  }

  &:focus-visible {
    outline: 2px solid var(--ae-primary);
    outline-offset: 1px;
  }
}
</style>
