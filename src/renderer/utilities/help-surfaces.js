const stack = []
let listening = false

const onEscape = (event) => {
  if (event.key !== 'Escape' || event.defaultPrevented) return
  let surface = stack[stack.length - 1]

  if (surface && surface.containsHelpInteraction) {
    const focus = document.activeElement

    // Vuetify keeps its own persistent, dependent-menu and focus-return behaviour.
    for (const overlay of stack) {
      if (overlay.containsHelpInteraction && (overlay.containsHelpInteraction(event.target) || overlay.containsHelpInteraction(focus))) return
    }
    surface = null
    for (let i = stack.length - 1; i >= 0; i--) {
      if (typeof stack[i].onHelpEscape === 'function') { surface = stack[i]; break }
    }
  }

  if (!surface || typeof surface.onHelpEscape !== 'function') return
  if (surface.onHelpEscape(event) !== true) return
  event.preventDefault()
  event.stopImmediatePropagation()
}

export const pushHelpSurface = (surface) => {
  const index = stack.indexOf(surface)
  if (index !== -1) stack.splice(index, 1)
  stack.push(surface)
  if (!listening && typeof document !== 'undefined') { document.addEventListener('keydown', onEscape, true); listening = true }
}

export const removeHelpSurface = (surface) => {
  const index = stack.indexOf(surface)
  if (index !== -1) stack.splice(index, 1)
}

export const isTopHelpSurface = (surface) => stack.length === 0 || stack[stack.length - 1] === surface
