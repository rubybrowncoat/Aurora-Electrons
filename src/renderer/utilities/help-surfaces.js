// Escape ordering between the help surfaces that can be open at once: the guide dock, a help/provenance popover,
// and anything else that registers. A surface asks whether it is the topmost one before it dismisses on Escape,
// so one press closes the surface the reader is working in, never the guide and a dialog together.
//
// Registration is by identity of the component instance; the stack is ordered by when each surface opened, so the
// last opened is topmost. A surface that unregisters while still open (destroyed mid-flight) leaves nothing
// behind, and closing restores focus where the surface asked it to.

const stack = []

export const pushHelpSurface = (surface) => {
  const index = stack.indexOf(surface)

  if (index !== -1) stack.splice(index, 1)
  stack.push(surface)
}

export const removeHelpSurface = (surface) => {
  const index = stack.indexOf(surface)

  if (index !== -1) stack.splice(index, 1)
}

// Whether this surface is the topmost help surface open. A surface that never registered is treated as topmost
// (it has nothing above it), so the guide still works before any popover has opened.
export const isTopHelpSurface = (surface) => stack.length === 0 || stack[stack.length - 1] === surface
