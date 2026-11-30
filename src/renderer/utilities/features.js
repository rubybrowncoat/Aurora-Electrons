/* global __AE_POSITIONS_WRITE__ */
// The app's feature switches, one line each in `DEFAULTS` below.
//
// positionsAsSqlFile: the Galaxy Map's Save positions saves the moved systems' coordinates as an SQL file, which the player applies to the save with a SQLite editor, instead of writing them to the save. On by default: the app never writes to the save. Off, the map writes them to the save in one transaction; only the from-source build `bun run build:db-write` turns it off (AE_POSITIONS_WRITE=1, the define `__AE_POSITIONS_WRITE__` of scripts/build-variant.mjs). Where nothing defines it (a check), it is the default.
//
// To try a switch the other way without editing this file, a development build (`bun run dev`, `bun run web`) reads `features=<name>` (on) or `features=-<name>` (off), several separated by commas, from the query of the page's address, before the `#` (for example http://127.0.0.1:9080/?features=-positionsAsSqlFile#/map for the write to the save). A packaged build is a production build: `import.meta.env.DEV` is false there, the query is never read, and nothing a player does can flip a switch.
const POSITIONS_WRITE = typeof __AE_POSITIONS_WRITE__ !== 'undefined' && __AE_POSITIONS_WRITE__ === true

const DEFAULTS = {
  positionsAsSqlFile: !POSITIONS_WRITE,
}

// The switches the page's query sets, in a development build only; unknown names are ignored.
const requested = () => {
  const env = import.meta.env

  if (!env || env.DEV !== true || !globalThis.location) {
    return {}
  }

  const named = (new URLSearchParams(globalThis.location.search).get('features') || '').split(',').map((part) => part.trim()).filter(Boolean)

  return Object.fromEntries(named.map((part) => (part.startsWith('-') ? [part.slice(1), false] : [part, true])).filter(([name]) => Object.hasOwn(DEFAULTS, name)))
}

export const FEATURES = Object.freeze({ ...DEFAULTS, ...requested() })
