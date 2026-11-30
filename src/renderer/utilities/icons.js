// The icons of a custom page or a custom category (utilities/sections.js): any icon of the Material Design Icons font the app ships (`@mdi/font`), by its class name (`mdi-*`).

// A stored icon is kept when it is spelled as a class name of the font; one the font lacks draws nothing.
const ICON = /^mdi-[a-z0-9]+(-[a-z0-9]+)*$/

export const isIcon = (icon) => typeof icon === 'string' && ICON.test(icon)

// An icon's name as a picker lists it: `mdi-truck-fast-outline` → "truck fast outline".
export const iconName = (icon) => icon.replace(/^mdi-/, '').replace(/-/g, ' ')

// The picker's items from the search list's rows (`[name, words]`, scripts/icon-search.mjs): `{ value, text, words }`, where `words` are the name, the aliases and the tags a search looks in.
export const iconsFrom = (rows) => Object.freeze(rows.map(([name, words]) => Object.freeze({ value: `mdi-${name}`, text: name.replace(/-/g, ' '), words: `${name.replace(/-/g, ' ')} ${words}` })))

// Whether an item answers a search: every word of the query is found in its name, aliases or tags ("ship" finds the ferry, an alias of which is "cargo ship").
export const iconMatches = (item, query) => {
  const words = String(query || '').toLowerCase().split(/[\s-]+/).filter(Boolean)

  return words.every((word) => item.words.includes(word))
}

// The icons, read once, on first use: the search list is a module of its own (`virtual:icon-search`, made by scripts/icon-search.mjs from @mdi/svg's meta.json), which the app does not load at start.
let loading = null

export const loadIcons = () => {
  if (!loading) loading = import('virtual:icon-search').then(({ default: rows }) => iconsFrom(rows))

  return loading
}
