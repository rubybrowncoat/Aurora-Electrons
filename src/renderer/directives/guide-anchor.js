import Vue from 'vue'

import { registerAnchor, unregisterAnchor } from '../utilities/guide/anchor-registry'

// v-guide-anchor — registers an element as a guide anchor: the part a section guide's numbered explanation and its
// Locate button point at. The directive binds the element it is used on, so the anchor is the real area (a panel,
// a control, a table) instead of a wrapper span sitting inside flex and table layouts.
//
// The owner is the guide-context component that carries `guideOwner` (the `mixins/guide-topics` mixin), found up
// the component chain, so a page's anchors clear with that page and never with a replacement registered later.
// An id may name several elements, one per drawn copy of a templated section; a guide resolves it inside its own
// section (anchor-registry.js), so a highlight never lands on a sibling instance or on a stale element.

const REGISTRATION = Symbol('guide-anchor')

const ownerOf = (vnode) => {
  let instance = vnode && vnode.context

  while (instance && !instance.guideOwner) instance = instance.$parent

  return instance ? instance.guideOwner : null
}

const guideAnchor = {
  bind (el, binding, vnode) {
    if (!binding.value) return

    const registration = { id: binding.value, owner: ownerOf(vnode) }

    el[REGISTRATION] = registration
    el.setAttribute('data-guide-anchor', registration.id)
    vnode.context.$store.commit('guide/bumpRevision', registerAnchor({ id: registration.id, el, owner: registration.owner }))
  },
  componentUpdated (el, binding, vnode) {
    const current = el[REGISTRATION]

    if (!binding.value || !current || current.id !== binding.value || current.owner !== ownerOf(vnode)) {
      guideAnchor.unbind(el, binding, vnode)
      guideAnchor.bind(el, binding, vnode)
    }
  },
  unbind (el, _binding, vnode) {
    const registration = el[REGISTRATION]

    if (!registration) return

    const revision = unregisterAnchor({ id: registration.id, owner: registration.owner, el })

    if (revision !== null) vnode.context.$store.commit('guide/bumpRevision', revision)
    el.removeAttribute('data-guide-anchor')
    delete el[REGISTRATION]
  },
}

Vue.directive('guide-anchor', guideAnchor)
