const OBSERVER = Symbol('keyboard-rows')

const activate = (event) => {
  const row = event.target

  if (event.key !== 'Enter' && event.key !== ' ') return
  if (row.tagName !== 'TR' || row.tabIndex !== 0 || row.parentElement !== event.currentTarget) return

  event.preventDefault()
  if (!event.repeat) row.click()
}

const focusable = (row) => {
  if (row.nodeName === 'TR' && !row.matches('.v-data-table__expanded__content, .v-data-table__empty-wrapper, .v-row-group__header, .v-row-group__summary')) row.tabIndex = 0
}

// Vuetify paginates inside VData, without updating the component carrying the directive. Observe only direct children of the table body, never controls or tables in a detail row.
export const keyboardRows = {
  inserted (el, _binding, { componentInstance }) {
    if (!componentInstance.$listeners['click:row']) return

    const body = el.querySelector(':scope > .v-data-table__wrapper > table > tbody')
    const observer = new MutationObserver((changes) => {
      for (const change of changes) change.addedNodes.forEach(focusable)
    })

    for (const row of body.rows) focusable(row)
    body.addEventListener('keydown', activate)
    observer.observe(body, { childList: true })
    el[OBSERVER] = { body, observer }
  },
  unbind (el) {
    if (!el[OBSERVER]) return

    const { body, observer } = el[OBSERVER]
    observer.disconnect()
    body.removeEventListener('keydown', activate)
    delete el[OBSERVER]
  },
}

export const expandRow = (_item, { expand, isExpanded }, event) => {
  if (event.target.closest('a, button, input, select, textarea, [role="button"], [role="checkbox"]')) return

  expand(!isExpanded)
}
