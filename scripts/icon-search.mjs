// The icon picker's search list (src/renderer/utilities/icons.js), made when Vite builds or serves the renderer: `virtual:icon-search` is every icon of `@mdi/svg`'s meta.json, the same release as the icon font, cut to what the picker searches by, `[name, words]`, where `words` are its aliases (dashes as spaces) and its tags, in lower case. The full meta.json, with ids, authors and versions, is about 2 MB; the list is about a fifth of it, and the picker imports it on its first focus, so it is a chunk of its own.
import fs from 'fs'
import { createRequire } from 'module'

const require = createRequire(import.meta.url)

export const ICON_SEARCH_ID = 'virtual:icon-search'
const RESOLVED = `\0${ICON_SEARCH_ID}`

export const iconSearchRows = () => JSON.parse(fs.readFileSync(require.resolve('@mdi/svg/meta.json'), 'utf8')).map((one) => [one.name, [...one.aliases.map((alias) => alias.replace(/-/g, ' ')), ...one.tags].join(' ').toLowerCase()])

export const iconSearch = () => ({
  name: 'aurora:icon-search',
  resolveId: (id) => (id === ICON_SEARCH_ID ? RESOLVED : null),
  load: (id) => (id === RESOLVED ? `export default ${JSON.stringify(iconSearchRows())}` : null),
})
