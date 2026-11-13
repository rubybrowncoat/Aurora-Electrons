// page-loader resolves components/* imports as .vue, so this plain module lives under utilities.
// DOM references stay outside serialized Vuex state; callers publish only the revision.
// One id may name several elements: a template that draws a section once per group carries a single literal anchor site, and every drawn copy registers. Lookup is by owner and, for a part of a section, by the section's own element, so a guide never reaches a sibling instance.
let revision = 0
let anchors = Object.freeze({})

export const readAnchors = () => anchors

export const registerAnchor = ({ id, el, owner }) => {
  const current = anchors[id] || []
  const entry = Object.freeze({ el, owner })
  anchors = Object.freeze({ ...anchors, [id]: Object.freeze([...current.filter((item) => item.el !== el), entry]) })
  return ++revision
}

export const unregisterAnchor = ({ id, el, owner }) => {
  const current = anchors[id]
  if (!current || !current.some((item) => item.el === el && item.owner === owner)) return null
  const left = current.filter((item) => item.el !== el || item.owner !== owner)
  const next = { ...anchors }
  if (left.length) next[id] = Object.freeze(left)
  else delete next[id]
  anchors = Object.freeze(next)
  return ++revision
}

export const clearAnchors = (owner) => {
  let changed = false
  const next = {}
  for (const [id, entries] of Object.entries(anchors)) {
    const left = entries.filter((entry) => entry.owner !== owner)
    if (left.length !== entries.length) changed = true
    if (left.length) next[id] = Object.freeze(left)
  }
  if (!changed) return null
  anchors = Object.freeze(next)
  return ++revision
}

const inDocumentOrder = (a, b) => (a === b ? 0 : a.compareDocumentPosition(b) & 4 ? -1 : 1)

// The elements registered for an id under one owner, in document order. With a host, only those inside the host: a part of a section resolves inside the section's own element, any other anchor under the same owner.
export const anchorElements = ({ id, owner = null, host = null }) => (anchors[id] || []).filter((entry) => entry.owner === owner && (!host || host.contains(entry.el))).map(({ el }) => el).sort(inDocumentOrder)

// What a guide item points at: the first drawn element, and whether any element is registered at all (a registered target that is not drawn is folded away or hosted elsewhere, an unregistered one is simply absent).
export const resolveAnchor = (query) => {
  const elements = anchorElements(query)

  return { el: elements.find((el) => document.contains(el) && el.getClientRects().length) || null, registered: elements.length > 0 }
}

export const UNAVAILABLE = Object.freeze({ absent: 'Not shown in this state', folded: 'Inside the folded section' })

// Why a card's target is not drawn, from what the ids, the registry and the section say: a part of the section while the section is folded; a target outside the section that is registered but not drawn while the section is hosted on another page; anything else.
export const unavailableReason = ({ part, folded, registered, hostedTitle }) => {
  if (part && folded) return UNAVAILABLE.folded
  if (!part && registered && hostedTitle) return `Shown on ${hostedTitle}`

  return UNAVAILABLE.absent
}
