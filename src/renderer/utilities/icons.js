// The icons of a custom page or a custom category (utilities/sections.js): any icon of the Material Design Icons font the app ships (`@mdi/font`), by its class name (`mdi-*`).

// A stored icon is kept when it is spelled as a class name of the font; one the font lacks draws nothing.
const ICON = /^mdi-[a-z0-9]+(-[a-z0-9]+)*$/

export const isIcon = (icon) => typeof icon === 'string' && ICON.test(icon)

// An icon's name as a picker lists it: `mdi-truck-fast-outline` → "truck fast outline".
export const iconName = (icon) => icon.replace(/^mdi-/, '').replace(/-/g, ' ')

// The icons of the font, as `{ value, text }` for a picker, read once, on first use, from the font's own list of icons (its stylesheet variables, a separate chunk of about 200 KB that the app does not load at start).
let loading = null

export const loadIcons = () => {
  if (!loading) {
    loading = import('@mdi/font/scss/_variables.scss?raw').then(({ default: text }) => Object.freeze([...text.matchAll(/^\s+"([a-z0-9-]+)": F[0-9A-F]+,?$/gm)].map(([, name]) => Object.freeze({ value: `mdi-${name}`, text: name.replace(/-/g, ' ') }))))
  }

  return loading
}
