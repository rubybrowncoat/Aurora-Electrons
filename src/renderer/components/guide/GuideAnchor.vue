<template>
  <span v-guide-anchor="id">
    <slot />
  </span>
</template>

<script>
// An element-bound guide anchor for inline text (a column header, a label). The anchor is registered by the
// `v-guide-anchor` directive, which the page's own elements can carry directly: prefer the directive over this
// component wherever an existing element should be the anchor, because this wrapper sits inside its parent's
// layout. Registering under the composing page's owner (provided by `mixins/guide-topics`) means a departing
// page never unregisters a replacement's anchor, and a re-used id takes over the registration rather than
// leaving a detached highlight behind.
export default {
  name: 'GuideAnchor',
  inject: { guideOwner: { default: null } },
  props: { id: { type: String, required: true } },
}
</script>
