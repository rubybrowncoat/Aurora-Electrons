// page-loader resolves components/* imports as .vue, so this plain module lives under utilities.
// DOM references stay outside serialized Vuex state; callers publish only the revision.
let revision = 0
let anchors = Object.freeze({})

export const readAnchors = () => anchors

export const registerAnchor = ({ id, el, owner }) => {
  anchors = Object.freeze({ ...anchors, [id]: Object.freeze({ el, owner }) })
  return ++revision
}

export const unregisterAnchor = ({ id, el, owner }) => {
  const current = anchors[id]
  if (!current || current.el !== el || current.owner !== owner) return null
  const next = { ...anchors }
  delete next[id]
  anchors = Object.freeze(next)
  return ++revision
}

export const clearAnchors = (owner) => {
  const next = Object.fromEntries(Object.entries(anchors).filter(([, entry]) => entry.owner !== owner))
  if (Object.keys(next).length === Object.keys(anchors).length) return null
  anchors = Object.freeze(next)
  return ++revision
}
