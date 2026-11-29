// The app's feature switches. Each switch is one line of `DEFAULTS` below, so turning a feature on or off for a release is a one-line change there.
//
// positionsAsSqlFile: the Galaxy Map's Save positions saves the moved systems' coordinates as an SQL file, which the player applies to the save with a SQLite editor, instead of writing them to the save. Off, the map writes them to the save in one transaction.
//
// To try a switch the other way without editing this file, a development build (`bun run dev`, `bun run web`) reads `features=<name>` (on) or `features=-<name>` (off), several separated by commas, from the query of the page's address, before the `#` (for example http://127.0.0.1:9080/?features=positionsAsSqlFile#/map). A packaged build is a production build: `import.meta.env.DEV` is false there, the query is never read, and nothing a player does can flip a switch. Checks load this module from its text with the default line flipped, the very change a release makes.
const DEFAULTS = {
  positionsAsSqlFile: false,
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
