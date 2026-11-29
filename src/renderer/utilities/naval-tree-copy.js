// The name Ctrl-C copies from the command structure of the Commanders page, naval or ground: the selected row's stored name as the save holds it, as the game copies the name of the selected admin command, fleet or ship. The row's display decoration (the indent, the dash drawn for a name the save lacks) is never part of it, and a row without a stored name copies nothing: an invented name would put text on the clipboard the save never held.

// What the key press asks for: `none` when no listed row is selected, `unnamed` when the selected row has no stored name, otherwise `ready` with the name to copy.
export const copyRequest = (rows, key) => {
  const row = key === null ? undefined : rows.find((entry) => entry.key === key)

  if (!row) {
    return { state: 'none', text: null }
  }

  return typeof row.Name === 'string' && row.Name !== '' ? { state: 'ready', text: row.Name } : { state: 'unnamed', text: null }
}

// Whether a key event is the copy shortcut (Ctrl-C, or Cmd-C on a Mac) with no other modifier. A selection of text made by the reader in the table is theirs to copy, so the caller leaves it alone.
export const isCopyShortcut = (event) => (event.ctrlKey || event.metaKey) && !event.altKey && !event.shiftKey && String(event.key).toLowerCase() === 'c'
