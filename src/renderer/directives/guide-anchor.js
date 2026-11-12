import Vue from 'vue'

import store from '../app/store'

// v-guide-anchor — registers an element as a guide anchor: the area a guide card's numbered explanation and its
// Locate button point at. The directive binds the element it is used on, so the anchor is the real area (a panel,
// a header, a table) instead of a wrapper span sitting inside flex and table layouts.
//
// The owner is the guide-context component that carries `guideOwner` (the `mixins/guide-topics` mixin), found up
// the component chain, so a page's anchors clear with that page and never with a replacement registered later.
// An anchor id belongs to one element at a time: a re-used id takes over the registration, so a highlight can
// never land on a stale neighbour instance.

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
    store.commit('guide/registerAnchor', { id: registration.id, el, owner: registration.owner })
  },
  componentUpdated (el, binding, vnode) {
    const current = el[REGISTRATION]

    if (binding.value && (!current || current.id !== binding.value)) {
      guideAnchor.unbind(el)
      guideAnchor.bind(el, binding, vnode)
    }
  },
  unbind (el) {
    const registration = el[REGISTRATION]

    if (!registration) return

    store.commit('guide/unregisterAnchor', { id: registration.id, owner: registration.owner })
    delete el[REGISTRATION]
  },
}

Vue.directive('guide-anchor', guideAnchor)
