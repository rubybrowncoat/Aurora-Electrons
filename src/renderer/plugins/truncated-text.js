// Ordinary cut text keeps its full value in reach. Shared help triggers use their own surface, never a native reveal or an independent keyboard popup. Explanatory ancestor titles are not copied into a native reveal.
import { pushHelpSurface, removeHelpSurface } from '../utilities/help-surfaces'
const MARK = 'data-truncated-title'
const REACH = 8
const GAP = 6
const EDGE = 8
const POPUP = 'truncated-text-tip'
const COMPOSITE = '.v-input, .v-btn, .v-tab, .v-chip, .v-list-item'
// A control whose own menu or list is open: Vuetify's select, autocomplete, combobox and menu activator say so.
const OPEN = '[aria-haspopup]:not([aria-haspopup="false"])[aria-expanded="true"]'
const SHARED_HELP = '[data-help-trigger], .ae-help-marker, .ae-help-popover__trigger, .section-guide, .provenance-mark'

const normal = (text) => (text || '').replace(/\s+/g, ' ').trim()

// Whether the element can end in an ellipsis, cut or not: an ellipsis on one line, or a line clamp.
const capable = (element) => {
  const { textOverflow, webkitLineClamp } = getComputedStyle(element)

  return textOverflow === 'ellipsis' || webkitLineClamp !== 'none'
}

const isCut = (element) => {
  const { textOverflow, webkitLineClamp } = getComputedStyle(element)

  return (textOverflow === 'ellipsis' && element.scrollWidth > element.clientWidth + 1) || (webkitLineClamp !== 'none' && element.scrollHeight > element.clientHeight + 1)
}

// The text of a field is its value.
const textOf = (element) => normal(element.matches('input') ? element.value : element.textContent)

// A title that is not the one this plugin wrote belongs to the page, which a plugin never overwrites.
const owns = (element) => element.hasAttribute('title') && element.getAttribute('title') !== element.getAttribute(MARK)

// The element at or above `start` that is cut, else the nearest that could be, and the element whose text it is: the same one, or the label of a field's slot. One that fits is returned too, so it is followed and gets its title when it comes to be cut.
const lookup = (start) => {
  let found = null

  for (let element = start, step = 0; element && element.nodeType === 1 && element !== document.body && step < REACH; step++, element = element.parentElement) {
    const label = element.matches('.v-input__slot') ? element.querySelector('.v-label') : null
    const candidates = [{ host: element, source: element }, ...(label ? [{ host: element, source: label }] : [])].filter(({ source }) => capable(source))
    const cut = candidates.find(({ source }) => isCut(source))

    if (cut) {
      return cut
    }

    found = found || candidates[0] || null
  }

  return found
}

// An authored title on the cut element remains its owner's; ancestors never contribute explanatory prose.
const titleFor = (host, source) => owns(host) ? '' : textOf(source)

// Puts `text` on the element as its title, or takes a title of this plugin's off when there is none to show.
const apply = (host, text) => {
  if (owns(host)) {
    return
  }

  if (!text) {
    host.removeAttribute('title')
    host.removeAttribute(MARK)
  } else if (host.getAttribute('title') !== text) {
    host.setAttribute('title', text)
    host.setAttribute(MARK, text)
  }
}

// Watch the cut value and its geometry, not an unrelated ancestor explanation. Typing in a field changes neither its tree nor its box.
const watch = (host, source, run) => {
  const changes = new MutationObserver(run)
  const sizes = new ResizeObserver(run)

  changes.observe(source, { characterData: true, childList: true, subtree: true })

  sizes.observe(source)
  sizes.observe(host)
  source.addEventListener('input', run)

  return () => {
    changes.disconnect()
    sizes.disconnect()
    source.removeEventListener('input', run)
  }
}

let hover = null

const stopHover = () => {
  if (hover) {
    hover.stop()
    apply(hover.host, '')
    hover = null
  }
}

const overElement = (event) => {
  const found = event.target.nodeType === 1 && !event.target.closest(SHARED_HELP) ? lookup(event.target) : null

  if (hover && found && hover.host === found.host && hover.source === found.source) {
    return
  }

  stopHover()

  if (found) {
    const { host, source } = found
    const refresh = () => apply(host, isCut(source) ? titleFor(host, source) : '')

    refresh()
    hover = { host, source, stop: watch(host, source, refresh) }
  }
}

let keyed = null

// The elements in or under the control that has focus that can end in an ellipsis, cut or not.
const candidatesOf = (root) => [root, ...root.querySelectorAll('*')].filter(capable)

// The name a control has by itself, from the first of these that has any text, in the order of the accessible name: what aria-labelledby points at, aria-label, the native labels (a label for the control, or around it), its own text.
const nameOf = (control) => {
  const labelledby = (control.getAttribute('aria-labelledby') || '').split(/\s+/).map((id) => (document.getElementById(id) || {}).textContent || '').join(' ')
  const native = control.labels ? [...control.labels].map((label) => label.textContent).join(' ') : ''

  // A focusable table row does not inherit its cells' text as its accessible name.
  const content = control.tagName === 'TR' ? '' : control.textContent

  return normal([labelledby, control.getAttribute('aria-label'), native, content].find((source) => normal(source)) || '')
}

const place = ({ popup, root }) => {
  const box = root.getBoundingClientRect()
  const width = document.documentElement.clientWidth
  const height = document.documentElement.clientHeight

  popup.style.left = '0px'
  popup.style.top = '0px'

  const size = popup.getBoundingClientRect()
  const below = box.bottom + GAP

  popup.style.left = `${Math.max(EDGE, Math.min(box.left, width - size.width - EDGE))}px`
  popup.style.top = `${below + size.height + EDGE <= height ? below : Math.max(EDGE, box.top - GAP - size.height)}px`
}

// The control's description as the page wrote it.
const restore = ({ control, described }) => {
  if (described === null) {
    control.removeAttribute('aria-describedby')
  } else {
    control.setAttribute('aria-describedby', described)
  }
}

// Takes the popup out of the page, and with it the control's tie to it.
const hide = (state) => {
  state.popup.remove()
  removeHelpSurface(state)
  state.popupWasOpen = false
  restore(state)
}

const stopFocus = () => {
  if (keyed) {
    keyed.stop()
    hide(keyed)
    keyed = null
  }
}

const focused = (event) => {
  const control = event.target

  stopFocus()
  if (control.nodeType === 1 && control.closest(SHARED_HELP)) { stopHover(); return }
  // A link to a section focuses its head, whose fields each show their own text when they are reached.
  if (control.nodeType === 1 && control.matches('.panel-head')) return

  if (control.nodeType !== 1 || !document.querySelector('.v-application')) {
    return
  }

  const root = control.closest(COMPOSITE) || control
  const popup = document.createElement('div')
  const described = control.getAttribute('aria-describedby')
  const watched = new Set()
  const sizes = new ResizeObserver(() => refresh())
  const refresh = () => {
    const candidates = candidatesOf(root)
    const texts = [...new Set(candidates.filter(isCut).map(textOf))]

    // The geometry of every candidate is followed, so a text that comes to fit or to be cut inside a box of the same size is noticed.
    candidates.filter((element) => !watched.has(element)).forEach((element) => {
      watched.add(element)
      sizes.observe(element)
    })
    watched.forEach((element) => {
      if (!candidates.includes(element)) {
        watched.delete(element)
        sizes.unobserve(element)
      }
    })

    if (texts.length && !keyed.dismissed && !(root.matches(OPEN) || root.querySelector(OPEN))) {
      const name = nameOf(control)

      popup.textContent = texts.join('\n')
      document.querySelector('.v-application').appendChild(popup)
      if (!keyed.popupWasOpen) pushHelpSurface(keyed)
      keyed.popupWasOpen = true
      place(keyed)

      if (texts.every((text) => name.includes(text))) {
        restore(keyed)
      } else {
        control.setAttribute('aria-describedby', described ? `${described} ${popup.id}` : popup.id)
      }
    } else {
      hide(keyed)
    }
  }
  const changes = new MutationObserver(refresh)
  const reposition = () => keyed && popup.isConnected && place(keyed)

  popup.className = POPUP
  popup.id = `${POPUP}-${Date.now()}`
  popup.setAttribute('role', 'tooltip')
  changes.observe(root, { characterData: true, childList: true, subtree: true, attributes: true, attributeFilter: ['aria-expanded'] })
  root.addEventListener('input', refresh)
  window.addEventListener('scroll', reposition, true)
  window.addEventListener('resize', reposition)
  keyed = {
    control,
    root,
    popup,
    described,
    dismissed: false,
    onHelpEscape () { this.dismissed = true; hide(this); return true },
    stop: () => {
      changes.disconnect()
      sizes.disconnect()
      root.removeEventListener('input', refresh)
      window.removeEventListener('scroll', reposition, true)
      window.removeEventListener('resize', reposition)
    },
  }
  refresh()
}

document.addEventListener('mouseover', overElement, { passive: true })
document.addEventListener('mouseout', (event) => !event.relatedTarget && stopHover(), { passive: true })
document.addEventListener('focusin', focused, { passive: true })
document.addEventListener('focusout', stopFocus, { passive: true })
