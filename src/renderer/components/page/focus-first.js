// Focus on the first control under `root` that the selectors name and that can take it: a control just pressed may have become disabled (an arrow at the end of a list, a reset once done) or gone (a row removed), and the focus then goes to the next one named rather than to the page.
export const focusFirst = (root, selectors) => {
  const target = selectors.map((selector) => root.querySelector(selector)).find((control) => control && !control.disabled)

  if (target) target.focus()
}
